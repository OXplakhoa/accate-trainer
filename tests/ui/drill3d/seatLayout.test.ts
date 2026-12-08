import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng, emptyChips, initialDistribution, RIVAL_IDS, type ChipCounts, type RivalId } from '../../../src/engine';
import type { SceneTableSnapshot } from '../../../src/ui/drill3d/contract';
import { CHIP_RADIUS } from '../../../src/ui/drill3d/scene/outs';
import {
  ACTION_BUBBLE_SCALE,
  computeSeatLayouts,
  getTableRivalOrder,
  HERO_ACTION_BUBBLE_SCALE,
  HERO_SEAT_LAYOUT,
} from '../../../src/ui/drill3d/scene/seatLayout';
import type { PublicTableSeat, TableSeatId } from '../../../src/ui/sandbox/types';

vi.mock('../../../src/ui/drill3d/scene/textures', async () => {
  const three = await import('three');
  const makeTex = (name: string) => {
    const tex = new three.Texture();
    tex.name = name;
    return tex;
  };
  return {
    createCardBackTexture: () => makeTex('card-back'),
    createCardFaceTexture: (card: string) => makeTex(`card-face:${card}`),
    createChipEdgeTexture: () => makeTex('chip-edge'),
    createChipTopTexture: (_b: string, _s: string, _a: string, label: string) =>
      makeTex(`chip:${label}`),
    createRiverSlotTexture: () => makeTex('river-slot'),
    createWoodTexture: () => makeTex('wood'),
    createFeltTexture: () => makeTex('felt'),
    createWallArtTexture: () => makeTex('wall-art'),
  };
});

vi.mock('../../../src/ui/drill3d/scene/actionBubble', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('../../../src/ui/drill3d/scene/actionBubble')
  >();
  const three = await import('three');
  const MEASURED_WIDTH_MAP: Record<string, number> = {
    Bet: 102.13,
    Fold: 132.25,
    'Bet 5': 157.45,
    'All-in': 166.72,
    Check: 182.4,
    'Bet 50': 194.84,
    'Call 50': 205.19,
    'Bet 100': 232.23,
    'Call 100': 242.58,
    'Raise 50': 252.35,
    'Raise 100': 289.74,
    'Raise 500': 289.74,
    'All-in 495': 289.74,
  };
  return {
    ...actual,
    createActionBubbleTexture: (
      spec: { label: string; tone: string },
      options?: { compact?: boolean; compactVariant?: 'hero' | 'rival' },
    ) => {
      const tex = new three.Texture();
      tex.name = `bubble:${spec.label}`;
      if (options?.compact) {
        const isRival = options.compactVariant === 'rival';
        const fallbackWidth = isRival
          ? actual.RIVAL_COMPACT_BUBBLE_CANVAS.maxWidth
          : actual.HERO_ACTION_BUBBLE_CANVAS.maxWidth;
        const measured = MEASURED_WIDTH_MAP[spec.label] ?? fallbackWidth;
        const layout = isRival
          ? actual.computeRivalCompactBubbleLayout(measured)
          : actual.computeHeroActionBubbleLayout(measured);
        tex.image = { width: layout.canvasWidth, height: layout.canvasHeight };
        tex.userData.bubbleLayout = layout;
      } else {
        tex.image = {
          width: actual.ACTION_BUBBLE_CANVAS.width,
          height: actual.ACTION_BUBBLE_CANVAS.height,
        };
      }
      return tex;
    },
  };
});

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});

afterEach(() => {
  vi.restoreAllMocks();
});

interface ScreenRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

interface ViewportSpec {
  readonly label: string;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  /**
   * Conservative `.drill3d-metrics` (POT/CALL pill) rect relative to `.drill3d-canvas`,
   * sized to cover 4-digit POT (e.g. POT 5000) and 3-digit CALL (e.g. CALL 500)
   * (Brave measured right edge 148.8px at 320x700 for POT 245 / CALL 50; widened to 176px).
   */
  readonly hudMetrics: ScreenRect;
}

const PROJECTION_VIEWPORTS: readonly ViewportSpec[] = [
  {
    label: '320x700',
    canvasWidth: 306,
    canvasHeight: 306,
    hudMetrics: { minX: 6, maxX: 176, minY: 38.2, maxY: 72 },
  },
  {
    label: '390x844',
    canvasWidth: 370,
    canvasHeight: 308,
    hudMetrics: { minX: 192, maxX: 362, minY: 8, maxY: 42 },
  },
  {
    label: '1280x800',
    canvasWidth: 870,
    canvasHeight: 652,
    hudMetrics: { minX: 660, maxX: 855, minY: 10, maxY: 50 },
  },
];

const SEAT_SCENARIOS: readonly { readonly seatCount: number; readonly rivals: readonly RivalId[] }[] = [
  { seatCount: 4, rivals: ['ca', 'cao', 'nong'] },
  { seatCount: 5, rivals: RIVAL_IDS.slice(0, 4) },
  { seatCount: 6, rivals: RIVAL_IDS.slice(0, 5) },
  { seatCount: 7, rivals: ['da', 'ca', 'cao', 'soi', 'dien', 'nong'] },
  { seatCount: 8, rivals: RIVAL_IDS.slice(0, 7) },
  { seatCount: 9, rivals: RIVAL_IDS.slice(0, 8) },
  { seatCount: 10, rivals: [...RIVAL_IDS] },
];

function makeChips(partial: Partial<ChipCounts> = {}): ChipCounts {
  return { ...emptyChips(), ...partial };
}

function makeLiveSeat(
  id: TableSeatId,
  seatCount: number,
  action: { readonly type: 'check' | 'call' | 'bet' | 'raise'; readonly amount: number },
  isActor = false,
): PublicTableSeat {
  return {
    id,
    stackChips: initialDistribution(seatCount).perPlayer,
    streetChips: action.amount > 0 ? makeChips({ 10: Math.max(1, Math.floor(action.amount / 10)) }) : emptyChips(),
    status: 'active',
    lastAction: action,
    isActor,
    isWinner: false,
    revealedCards: id === 'hero' ? ['A♥', 'K♦'] : null,
  };
}

function makeMultiSeatSpot(
  rivals: readonly RivalId[],
  actionLabel: { readonly type: 'check' | 'call' | 'bet' | 'raise'; readonly amount: number } = {
    type: 'call',
    amount: 50,
  },
): SceneTableSnapshot {
  const seatCount = rivals.length + 1;
  const seats: PublicTableSeat[] = [
    makeLiveSeat('hero', seatCount, { type: 'bet', amount: 50 }, true),
    ...rivals.map((rivalId) => makeLiveSeat(rivalId, seatCount, actionLabel, false)),
  ];
  return {
    pot: seatCount * 50,
    call: 0,
    heroCards: ['A♥', 'K♦'],
    board: ['Q♥', '8♦', '5♣', '2♠', '10♣'],
    live: {
      potChips: makeChips({ 10: seatCount * 5 }),
      handNumber: 1,
      timelineLength: 12,
      dealerSeatId: 'hero',
      street: 'river',
      occupiedRivals: rivals,
      activeRival: null,
      activePlayerName: 'Hero',
      payoutTransfers: [],
      seats,
    },
  };
}

function projectToScreen(
  worldPoint: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): { readonly x: number; readonly y: number } {
  const ndc = worldPoint.clone().project(camera);
  return {
    x: (ndc.x * 0.5 + 0.5) * width,
    y: (-ndc.y * 0.5 + 0.5) * height,
  };
}

function rectFromPoints(points: readonly { readonly x: number; readonly y: number }[]): ScreenRect {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}

function rectGapPx(a: ScreenRect, b: ScreenRect): number {
  const dx = Math.max(a.minX - b.maxX, b.minX - a.maxX);
  const dy = Math.max(a.minY - b.maxY, b.minY - a.maxY);
  if (dx >= 0 && dy >= 0) return Math.hypot(dx, dy);
  if (dx >= 0) return dx;
  if (dy >= 0) return dy;
  return Math.max(dx, dy);
}

/**
 * Signed distance between two stadium (rounded-endcap pill) shapes drawn inside canvas rects.
 * Used for 4-seat fixed `384x112` pills whose transparent canvas corners clip AABBs despite clear pills.
 */
function stadiumGapPx(a: ScreenRect, b: ScreenRect, padXFrac: number, padTopFrac: number, padBotFrac: number): number {
  const toStadium = (r: ScreenRect) => {
    const w = r.maxX - r.minX;
    const h = r.maxY - r.minY;
    const left = r.minX + w * padXFrac;
    const right = r.maxX - w * padXFrac;
    const top = r.minY + h * padTopFrac;
    const bot = r.maxY - h * padBotFrac;
    const radius = (bot - top) / 2;
    const cy = (top + bot) / 2;
    const x0 = left + radius;
    const x1 = Math.max(x0, right - radius);
    return { x0, x1, cy, radius };
  };
  const sa = toStadium(a);
  const sb = toStadium(b);
  const dx = Math.max(0, sa.x0 - sb.x1, sb.x0 - sa.x1);
  const dy = Math.abs(sa.cy - sb.cy);
  return Math.hypot(dx, dy) - (sa.radius + sb.radius);
}

describe('computeSeatLayouts pure seat-layout generator', () => {
  it('reproduces the original 4-seat layout for Hero, Cá, Cáo, Nóng within 0.0001 units', () => {
    const layouts = computeSeatLayouts(['ca', 'cao', 'nong']);

    // Hero badge2 coordinates unchanged
    expect(layouts.hero).toEqual(HERO_SEAT_LAYOUT);
    expect(layouts.hero.bubblePos).toEqual([1.32, 0.04, 0.78]);
    expect(layouts.hero.bubbleScale).toEqual(HERO_ACTION_BUBBLE_SCALE);

    const expectedRivals = {
      ca: {
        characterPos: [-1.82, 0.0, -1.14],
        characterRotY: 0.92,
        cardPos: [-1.28, 0.005, -0.68],
        cardRotY: 0.92,
        muckPos: [-1.14, 0.005, -0.52],
        dealOrigin: [-1.02, 0.06, -0.44],
        stackPos: [-1.54, -0.22],
        betPos: [-1.14, 0.08],
        actorRingPos: [-1.28, -0.68],
        actorRingScale: [1.18, 0.88],
        bubblePos: [-1.24, 0.48, -0.62],
        bubbleScale: ACTION_BUBBLE_SCALE,
      },
      cao: {
        characterPos: [0.0, 0.0, -1.72],
        characterRotY: 0.0,
        cardPos: [0.0, 0.005, -0.96],
        cardRotY: 0.0,
        muckPos: [0.0, 0.005, -0.76],
        dealOrigin: [0.0, 0.06, -0.72],
        stackPos: [0.58, -0.94],
        betPos: [-0.46, -0.78],
        actorRingPos: [0.0, -0.96],
        actorRingScale: [1.18, 0.88],
        bubblePos: [0.0, 0.5, -0.9],
        bubbleScale: ACTION_BUBBLE_SCALE,
      },
      nong: {
        characterPos: [1.82, 0.0, -1.14],
        characterRotY: -0.92,
        cardPos: [1.28, 0.005, -0.68],
        cardRotY: -0.92,
        muckPos: [1.14, 0.005, -0.52],
        dealOrigin: [1.02, 0.06, -0.44],
        stackPos: [1.54, -0.22],
        betPos: [1.14, 0.08],
        actorRingPos: [1.28, -0.68],
        actorRingScale: [1.18, 0.88],
        bubblePos: [1.24, 0.48, -0.62],
        bubbleScale: ACTION_BUBBLE_SCALE,
      },
    } as const;

    for (const id of ['ca', 'cao', 'nong'] as const) {
      const actual = layouts[id]!;
      const exp = expectedRivals[id];
      expect(actual).toBeDefined();
      for (const i of [0, 1, 2] as const) {
        expect(actual.characterPos[i]).toBeCloseTo(exp.characterPos[i], 4);
        expect(actual.cardPos[i]).toBeCloseTo(exp.cardPos[i], 4);
        expect(actual.muckPos[i]).toBeCloseTo(exp.muckPos[i], 4);
        expect(actual.dealOrigin[i]).toBeCloseTo(exp.dealOrigin[i], 4);
        expect(actual.bubblePos[i]).toBeCloseTo(exp.bubblePos[i], 4);
      }
      for (const i of [0, 1] as const) {
        expect(actual.stackPos[i]).toBeCloseTo(exp.stackPos[i], 4);
        expect(actual.betPos[i]).toBeCloseTo(exp.betPos[i], 4);
        expect(actual.actorRingPos[i]).toBeCloseTo(exp.actorRingPos[i], 4);
        expect(actual.actorRingScale[i]).toBeCloseTo(exp.actorRingScale[i], 4);
      }
      expect(actual.characterRotY).toBeCloseTo(exp.characterRotY, 4);
      expect(actual.cardRotY).toBeCloseTo(exp.cardRotY, 4);
      expect(actual.bubbleScale.x).toBeCloseTo(exp.bubbleScale.x, 4);
      expect(actual.bubbleScale.y).toBeCloseTo(exp.bubbleScale.y, 4);
    }
  });

  it('orders rivals clockwise from Hero and keeps every real mesh vertex of cards, stacks, and bets within felt norm <= 0.97 for 5 to 10 seats', async () => {
    const three = await import('three');
    const { TABLE_METRICS } = await import('../../../src/ui/drill3d/scene/buildRoomAndTable');
    const { buildTabletop } = await import('../../../src/ui/drill3d/scene/buildTabletop');

    const maxVertexFeltNorm = (obj: THREE.Object3D): number => {
      let maxNorm = -Infinity;
      const v = new three.Vector3();
      const instMat = new three.Matrix4();
      const worldMat = new three.Matrix4();
      obj.traverseVisible((child) => {
        const mesh = child as THREE.Mesh;
        const pos = mesh.geometry?.attributes?.position;
        if (!mesh.isMesh || !pos) return;
        const inst = child as THREE.InstancedMesh;
        const count = inst.isInstancedMesh ? inst.count : 1;
        for (let k = 0; k < count; k += 1) {
          if (inst.isInstancedMesh) {
            inst.getMatrixAt(k, instMat);
            worldMat.multiplyMatrices(inst.matrixWorld, instMat);
          } else {
            worldMat.copy(mesh.matrixWorld);
          }
          for (let i = 0; i < pos.count; i += 1) {
            v.fromBufferAttribute(pos, i).applyMatrix4(worldMat);
            const norm = Math.hypot(v.x / TABLE_METRICS.feltRx, v.z / TABLE_METRICS.feltRz);
            if (norm > maxNorm) maxNorm = norm;
          }
        }
      });
      return maxNorm;
    };

    const tallStackChips: ChipCounts = { 5: 32, 10: 32, 50: 32, 100: 32 }; // 8 full 16-chip columns (128 chips)
    const threeDenomBet: ChipCounts = { 5: 6, 10: 5, 50: 2, 100: 0 };

    for (let seatCount = 4; seatCount <= 10; seatCount += 1) {
      const rivals = RIVAL_IDS.slice(0, seatCount - 1);
      const layouts = computeSeatLayouts(rivals);
      if (seatCount === 4) {
        expect(layouts.hero).toEqual(HERO_SEAT_LAYOUT);
      } else {
        expect(layouts.hero.bubbleScale.y).toBeGreaterThan(HERO_ACTION_BUBBLE_SCALE.y);
      }

      let prevAngle = -Infinity;
      for (let i = 0; i < rivals.length; i += 1) {
        const id = rivals[i]!;
        const layout = layouts[id]!;
        expect(layout).toBeDefined();
        expect(layout.seatOrderIndex).toBe(i + 1);
        // Angles increase strictly monotonically clockwise from left flank to right flank
        expect(layout.angle).toBeGreaterThan(prevAngle);
        prevAngle = layout.angle;

        // 4-seat legacy bubbles stay inside outer rail; 5–10 seat bubbles anchor above heads or over flank chairs (verified in screen-space tests)
        if (seatCount === 4) {
          const railNorm = Math.hypot(
            layout.bubblePos[0] / TABLE_METRICS.railOuterRx,
            layout.bubblePos[2] / TABLE_METRICS.railOuterRz,
          );
          expect(railNorm, `${seatCount} seats ${id} bubble railNorm`).toBeLessThan(1.0);
        }

        // Character sits outside outer rail
        const charNorm = Math.hypot(
          layout.characterPos[0] / TABLE_METRICS.railOuterRx,
          layout.characterPos[2] / TABLE_METRICS.railOuterRz,
        );
        expect(charNorm, `${seatCount} seats ${id} charNorm`).toBeGreaterThan(1.0);
      }

      if (seatCount === 4) {
        continue;
      }

      // Real mesh-vertex felt containment across face-down, folded, and revealed (showdown) states,
      // testing both standard starting stacks and tall 8-column stacks plus 3-denomination bets.
      const dist = initialDistribution(seatCount).perPlayer;
      for (const stackVariant of [
        { label: 'starting', chips: dist },
        { label: 'tall-8col', chips: tallStackChips },
      ] as const) {
        for (const cardState of ['face-down', 'folded', 'revealed'] as const) {
          const baseSpot = makeMultiSeatSpot(rivals, { type: 'raise', amount: 50 });
          const spot: SceneTableSnapshot = {
            ...baseSpot,
            live: {
              ...baseSpot.live!,
              potChips: makeChips({
                5: seatCount * threeDenomBet[5],
                10: seatCount * threeDenomBet[10],
                50: seatCount * threeDenomBet[50],
                100: 0,
              }),
              street: 'river',
              seats: baseSpot.live!.seats.map((s) => ({
                ...s,
                stackChips: stackVariant.chips,
                streetChips: threeDenomBet,
                status: cardState === 'folded' && s.id !== 'hero' ? 'folded' : 'active',
                revealedCards:
                  s.id === 'hero'
                    ? baseSpot.heroCards
                    : cardState === 'revealed'
                      ? ['A♠', 'K♠']
                      : null,
              })),
            },
          };
          const rig = buildTabletop(spot);
          rig.root.updateMatrixWorld(true);

          for (const rivalId of rivals) {
            const cardObj = rig.root.getObjectByName(`RivalCards-${rivalId}`)!;
            const cardMax = maxVertexFeltNorm(cardObj);
            expect(cardMax).toBeGreaterThan(0);
            expect(
              cardMax,
              `${seatCount} seats ${rivalId} ${cardState} cards max felt norm ${cardMax.toFixed(4)} > 0.97`,
            ).toBeLessThanOrEqual(0.97);

            const stackObj = rig.root.getObjectByName(`SeatStack-${rivalId}`)!;
            const stackMax = maxVertexFeltNorm(stackObj);
            expect(stackMax).toBeGreaterThan(0);
            expect(
              stackMax,
              `${seatCount} seats ${rivalId} ${stackVariant.label} stack max felt norm ${stackMax.toFixed(4)} > 0.97`,
            ).toBeLessThanOrEqual(0.97);

            const betObj = rig.root.getObjectByName(`SeatBet-${rivalId}`)!;
            const betMax = maxVertexFeltNorm(betObj);
            expect(betMax).toBeGreaterThan(0);
            expect(
              betMax,
              `${seatCount} seats ${rivalId} bet max felt norm ${betMax.toFixed(4)} > 0.97`,
            ).toBeLessThanOrEqual(0.97);
          }
        }
      }
    }
  });

  it('rotates seat order clockwise starting immediately after Hero even when Hero is not at seatIndex 0', () => {
    const spot = makeMultiSeatSpot(['da', 'ca', 'cao', 'soi', 'nong']);
    const reorderedSeats = [
      spot.live!.seats[2]!, // ca
      spot.live!.seats[3]!, // cao
      spot.live!.seats[0]!, // hero
      spot.live!.seats[4]!, // soi
      spot.live!.seats[5]!, // nong
      spot.live!.seats[1]!, // da
    ];
    const order = getTableRivalOrder({
      ...spot,
      live: { ...spot.live!, seats: reorderedSeats },
    });
    expect(order).toEqual(['soi', 'nong', 'da', 'ca', 'cao']);
  });
});

describe('character registry, placeholders, breathing, looking, and active-ring for all 9 rivals', () => {
  it('builds all 9 rivals via buildRivalFigure, keeps hands above rail, and animates breathing, looking, and active ring', async () => {
    const THREE = await import('three');
    const { buildCharacters, getLiveCharacterPose } = await import(
      '../../../src/ui/drill3d/scene/buildCharacters'
    );
    const { buildTabletop } = await import('../../../src/ui/drill3d/scene/buildTabletop');
    const { buildRivalFigure, RIVAL_FIGURE_REGISTRY } = await import(
      '../../../src/ui/drill3d/scene/rivalRegistry'
    );

    expect(Object.keys(RIVAL_FIGURE_REGISTRY).sort()).toEqual([
      'bay',
      'ca',
      'cao',
      'da',
      'dai-gia',
      'dien',
      'nong',
      'soi',
      'tho',
    ]);

    const tenSeatLayouts = computeSeatLayouts(RIVAL_IDS);
    for (const rivalId of RIVAL_IDS) {
      const fig = buildRivalFigure(rivalId, tenSeatLayouts[rivalId]!);
      fig.group.updateMatrixWorld(true);
      expect(fig.group.position.x).toBeCloseTo(tenSeatLayouts[rivalId]!.characterPos[0], 4);
      expect(fig.group.position.z).toBeCloseTo(tenSeatLayouts[rivalId]!.characterPos[2], 4);
      expect(fig.group.rotation.y).toBeCloseTo(tenSeatLayouts[rivalId]!.characterRotY, 4);

      // All 9 rivals are real custom figures (0 placeholders)
      expect(Boolean(fig.group.userData.isPlaceholder)).toBe(false);

      // Every rival's sleeves and hands stay strictly above rail top (0.117)
      for (const partName of ['RivalSleeveLeft', 'RivalSleeveRight', 'RivalHandLeft', 'RivalHandRight']) {
        const part = fig.group.getObjectByName(partName);
        expect(part, `${rivalId} missing ${partName}`).toBeDefined();
        const box = new THREE.Box3().setFromObject(part!);
        expect(box.min.y, `${rivalId} ${partName} min.y`).toBeGreaterThan(0.117);
      }
    }

    // Characters rig with all 9 rivals: breathing, looking, and active-ring work for every rival
    const chars = buildCharacters(RIVAL_IDS);
    chars.setSeatLayouts(RIVAL_IDS, tenSeatLayouts);
    chars.applyBreathing(1.2);

    const chestScales = RIVAL_IDS.map((id) => {
      const pascal = id.split('-').map((p) => p[0]!.toUpperCase() + p.slice(1)).join('');
      const chest = chars.root.getObjectByName(`Character${pascal}`)!.getObjectByName('RivalChest')!;
      return chest.scale.y;
    });
    expect(chestScales.some((s) => Math.abs(s - 1) > 0.005)).toBe(true);

    // Reduced motion resets breathing cleanly to 1.0
    chars.applyBreathing(null);
    for (const id of RIVAL_IDS) {
      const pascal = id.split('-').map((p) => p[0]!.toUpperCase() + p.slice(1)).join('');
      const chest = chars.root.getObjectByName(`Character${pascal}`)!.getObjectByName('RivalChest')!;
      expect(chest.scale.y).toBe(1);
    }

    // Active rival leans forward and peers turn gaze toward active seat; active ring toggles on tabletop
    const spot = makeMultiSeatSpot(RIVAL_IDS);
    const tabletop = buildTabletop(spot);
    for (const activeRival of RIVAL_IDS) {
      const pose = getLiveCharacterPose(activeRival, false, 'flop', tenSeatLayouts);
      expect(pose.rivals![activeRival].lean).toBeGreaterThan(0.05);
      chars.applyPose(pose);

      const activeSpot: SceneTableSnapshot = {
        ...spot,
        live: {
          ...spot.live!,
          activeRival,
          seats: spot.live!.seats.map((s) => ({ ...s, isActor: s.id === activeRival })),
        },
      };
      tabletop.updateSpot(activeSpot);
      expect(tabletop.root.getObjectByName(`SeatActorRing-${activeRival}`)!.visible).toBe(true);
      expect(tabletop.root.getObjectByName('SeatActorRing-hero')!.visible).toBe(false);
    }
  });
});

describe('multi-seat screen-space projection tests (4–10 seats × 320×700, 390×844, 1280×800)', () => {
  for (const scenario of SEAT_SCENARIOS) {
    for (const vp of PROJECTION_VIEWPORTS) {
      it(`${scenario.seatCount} seats at ${vp.label} (${vp.canvasWidth}×${vp.canvasHeight}): >=2px badge & bet-board gaps (longest labels & tall bets), all seats in frame, rival pill text >= 9px`, async () => {
        const three = await import('three');
        const { buildTabletop, createChipPile, TABLETOP_METRICS } = await import(
          '../../../src/ui/drill3d/scene/buildTabletop'
        );
        const { ACTION_BUBBLE_CANVAS, RIVAL_COMPACT_BUBBLE_CANVAS } = await import(
          '../../../src/ui/drill3d/scene/actionBubble'
        );
        const { computeAdaptiveFov, computeCameraPreset } = await import(
          '../../../src/ui/drill3d/scene/sceneController'
        );

        const layouts = computeSeatLayouts(scenario.rivals);

        const preset = computeCameraPreset('decision', scenario.seatCount);
        const aspect = vp.canvasWidth / vp.canvasHeight;
        const fov = computeAdaptiveFov(preset.baseFov, preset.minHFov, aspect);
        const camera = new three.PerspectiveCamera(fov, aspect, 0.1, 32);
        camera.position.set(...preset.position);
        camera.lookAt(...preset.target);
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();

        const projectSprite = (sprite: THREE.Sprite): ScreenRect => {
          const camRight = new three.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
          const camUp = new three.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
          const center = sprite.getWorldPosition(new three.Vector3());
          const hw = sprite.scale.x / 2;
          const hh = sprite.scale.y / 2;
          return rectFromPoints(
            [
              center.clone().addScaledVector(camRight, -hw).addScaledVector(camUp, -hh),
              center.clone().addScaledVector(camRight, hw).addScaledVector(camUp, -hh),
              center.clone().addScaledVector(camRight, hw).addScaledVector(camUp, hh),
              center.clone().addScaledVector(camRight, -hw).addScaledVector(camUp, hh),
            ].map((c) => projectToScreen(c, camera, vp.canvasWidth, vp.canvasHeight)),
          );
        };

        const projectObjectGeometry = (obj: THREE.Object3D): ScreenRect => {
          const pts: { readonly x: number; readonly y: number }[] = [];
          const v = new three.Vector3();
          const instMat = new three.Matrix4();
          obj.traverse((child) => {
            const inst = child as THREE.InstancedMesh;
            if (inst.isInstancedMesh && inst.geometry?.attributes?.position) {
              const pos = inst.geometry.attributes.position;
              for (let m = 0; m < inst.count; m += 1) {
                inst.getMatrixAt(m, instMat);
                for (let i = 0; i < pos.count; i += 1) {
                  v.fromBufferAttribute(pos, i).applyMatrix4(instMat).applyMatrix4(inst.matrixWorld);
                  pts.push(projectToScreen(v, camera, vp.canvasWidth, vp.canvasHeight));
                }
              }
              return;
            }
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh || !mesh.geometry) return;
            const pos = mesh.geometry.attributes.position;
            if (!pos) return;
            for (let i = 0; i < pos.count; i += 1) {
              v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
              pts.push(projectToScreen(v, camera, vp.canvasWidth, vp.canvasHeight));
            }
          });
          expect(pts.length).toBeGreaterThan(0);
          return rectFromPoints(pts);
        };

        const projectWorldBox = (
          cx: number,
          cy: number,
          cz: number,
          hx: number,
          hy: number,
          hz: number,
        ): ScreenRect => {
          const pts: { readonly x: number; readonly y: number }[] = [];
          for (const x of [cx - hx, cx + hx]) {
            for (const y of [cy - hy, cy + hy]) {
              for (const z of [cz - hz, cz + hz]) {
                pts.push(projectToScreen(new three.Vector3(x, y, z), camera, vp.canvasWidth, vp.canvasHeight));
              }
            }
          }
          return rectFromPoints(pts);
        };

        // Check both longest realistic labels ('Raise 50' and max-width 'Raise 500' / 'All-in 495' at 300px)
        const labelVariants: readonly {
          readonly name: string;
          readonly action: { readonly type: 'raise'; readonly amount: number };
        }[] =
          scenario.seatCount > 4
            ? [
                { name: 'Raise 50', action: { type: 'raise', amount: 50 } },
                { name: 'All-in 495 / Raise 500 (max-width)', action: { type: 'raise', amount: 500 } },
              ]
            : [{ name: 'Raise 50', action: { type: 'raise', amount: 50 } }];

        let boardRects: ScreenRect[] = [];
        let heroCardsRect!: ScreenRect;

        for (const variant of labelVariants) {
          const baseSpot = makeMultiSeatSpot(scenario.rivals, variant.action);
          const spot: SceneTableSnapshot = {
            ...baseSpot,
            live: {
              ...baseSpot.live!,
              seats: baseSpot.live!.seats.map((s) =>
                s.id === 'hero' ? { ...s, lastAction: variant.action } : s,
              ),
            },
          };
          const rig = buildTabletop(spot);
          rig.root.updateMatrixWorld(true);

          boardRects = [0, 1, 2, 3, 4].map((idx) =>
            projectObjectGeometry(rig.root.getObjectByName(`BoardCard-${idx}`)!),
          );
          heroCardsRect = projectObjectGeometry(rig.root.getObjectByName('HeroCards')!);
          const potRect = projectWorldBox(
            TABLETOP_METRICS.potPos.x,
            0.11,
            TABLETOP_METRICS.potPos.z,
            0.32 + CHIP_RADIUS,
            0.11,
            0.08 + CHIP_RADIUS,
          );
          const heroStackPile = createChipPile(initialDistribution(scenario.seatCount).perPlayer, {
            maxPerColumn: 16,
            scale: layouts.hero.stackScale,
          });
          heroStackPile.position.set(layouts.hero.stackPos[0], 0, layouts.hero.stackPos[1]);
          heroStackPile.updateMatrixWorld(true);
          const heroStackRect = projectObjectGeometry(heroStackPile);

          const heroBubbleSprite = rig.root.getObjectByName('SeatBubble-hero') as THREE.Sprite;
          const heroBubbleRect = projectSprite(heroBubbleSprite);

          const rivalBubbles = scenario.rivals.map((rivalId) => {
            const sprite = rig.root.getObjectByName(`SeatBubble-${rivalId}`) as THREE.Sprite;
            expect(sprite, `SeatBubble-${rivalId} must exist`).toBeDefined();
            const rect = projectSprite(sprite);
            return { rivalId, sprite, rect, layout: layouts[rivalId]! };
          });

          // 1. Every rival bubble projects cleanly inside the viewport and stays >= 9 CSS px tall
          for (const { rivalId, rect, layout } of rivalBubbles) {
            expect(rect.minX, `${variant.name} ${rivalId} bubble left`).toBeGreaterThanOrEqual(4);
            expect(vp.canvasWidth - rect.maxX, `${variant.name} ${rivalId} bubble right`).toBeGreaterThanOrEqual(4);
            expect(rect.minY, `${variant.name} ${rivalId} bubble top`).toBeGreaterThanOrEqual(4);
            expect(vp.canvasHeight - rect.maxY, `${variant.name} ${rivalId} bubble bottom`).toBeGreaterThanOrEqual(4);

            const spriteHeightPx = rect.maxY - rect.minY;
            if (layout.compactBubble) {
              const flatCapPx = spriteHeightPx * (46 / RIVAL_COMPACT_BUBBLE_CANVAS.height);
              expect(
                flatCapPx,
                `${scenario.seatCount} seats ${vp.label} ${variant.name} ${rivalId} flat-cap height ${flatCapPx.toFixed(2)}px`,
              ).toBeGreaterThanOrEqual(9);
            } else {
              const fontPx =
                spriteHeightPx * (ACTION_BUBBLE_CANVAS.fontSizeNormal / ACTION_BUBBLE_CANVAS.height);
              expect(
                fontPx,
                `${scenario.seatCount} seats ${vp.label} ${rivalId} text height ${fontPx.toFixed(2)}px`,
              ).toBeGreaterThanOrEqual(9);
            }
          }

          // 2. Rival-to-rival and rival-to-Hero badge clearance (>= 2 CSS px at 5–10 seats) and obstacle clearance
          const minBadgeGap = scenario.seatCount > 4 ? 2 : 0;
          for (let i = 0; i < rivalBubbles.length; i += 1) {
            const a = rivalBubbles[i]!;
            for (let j = i + 1; j < rivalBubbles.length; j += 1) {
              const b = rivalBubbles[j]!;
              const gap = a.layout.compactBubble
                ? rectGapPx(a.rect, b.rect)
                : stadiumGapPx(a.rect, b.rect, 8 / 384, 6 / 112, 14 / 112);
              expect(
                gap,
                `${scenario.seatCount} seats ${vp.label} (${variant.name}): bubble ${a.rivalId} vs ${b.rivalId} gap ${gap.toFixed(2)}px`,
              ).toBeGreaterThanOrEqual(minBadgeGap);
            }
            const heroGap = rectGapPx(a.rect, heroBubbleRect);
            expect(
              heroGap,
              `${scenario.seatCount} seats ${vp.label} (${variant.name}): bubble ${a.rivalId} vs hero bubble gap ${heroGap.toFixed(2)}px`,
            ).toBeGreaterThanOrEqual(minBadgeGap);
            for (let bIdx = 0; bIdx < boardRects.length; bIdx += 1) {
              expect(
                rectGapPx(a.rect, boardRects[bIdx]!),
                `${scenario.seatCount} seats ${vp.label} (${variant.name}): bubble ${a.rivalId} vs BoardCard-${bIdx}`,
              ).toBeGreaterThan(0);
            }
            expect(
              rectGapPx(a.rect, potRect),
              `${scenario.seatCount} seats ${vp.label} (${variant.name}): bubble ${a.rivalId} vs Pot`,
            ).toBeGreaterThan(0);
            expect(
              rectGapPx(a.rect, heroCardsRect),
              `${scenario.seatCount} seats ${vp.label} (${variant.name}): bubble ${a.rivalId} vs HeroCards`,
            ).toBeGreaterThan(0);
            expect(
              rectGapPx(a.rect, heroStackRect),
              `${scenario.seatCount} seats ${vp.label} (${variant.name}): bubble ${a.rivalId} vs HeroStack`,
            ).toBeGreaterThan(0);
            expect(
              rectGapPx(a.rect, vp.hudMetrics),
              `${scenario.seatCount} seats ${vp.label} (${variant.name}): bubble ${a.rivalId} vs conservative POT/CALL pill`,
            ).toBeGreaterThan(0);
          }
        }

        // 3. Realistic multi-denomination & tall instanced chip piles clear each other, EVERY board card (>= 2px at 5–10 seats), and Hero's cards
        const betVariants: readonly { readonly label: string; readonly rivalChips: ChipCounts; readonly heroChips: ChipCounts }[] = [
          { label: 'tall 10-chip 50', rivalChips: makeChips({ 5: 10 }), heroChips: makeChips({ 5: 10 }) },
          ...(scenario.seatCount > 4
            ? [
                { label: 'multi-denom 50', rivalChips: makeChips({ 5: 6, 10: 2 }), heroChips: makeChips({ 5: 4, 10: 3 }) },
                { label: '3-denom tall', rivalChips: makeChips({ 5: 6, 10: 5, 50: 2 }), heroChips: makeChips({ 10: 5 }) },
              ]
            : []),
        ];
        const allSeatIds: TableSeatId[] = ['hero', ...scenario.rivals];
        for (const variant of betVariants) {
          const betRects = allSeatIds.map((seatId) => {
            const layout = layouts[seatId]!;
            const chips = seatId === 'hero' ? variant.heroChips : variant.rivalChips;
            const pile = createChipPile(chips, { scale: layout.betScale });
            pile.position.set(layout.betPos[0], 0, layout.betPos[1]);
            pile.updateMatrixWorld(true);
            return {
              seatId,
              rect: projectObjectGeometry(pile),
            };
          });
          for (let i = 0; i < betRects.length; i += 1) {
            const a = betRects[i]!;
            for (let j = i + 1; j < betRects.length; j += 1) {
              const b = betRects[j]!;
              const gap = rectGapPx(a.rect, b.rect);
              expect(
                gap,
                `${scenario.seatCount} seats ${vp.label} (${variant.label}): bet ${a.seatId} vs ${b.seatId} gap ${gap.toFixed(1)}px`,
              ).toBeGreaterThan(0);
            }
            if (scenario.seatCount > 4) {
              for (let bIdx = 0; bIdx < boardRects.length; bIdx += 1) {
                const gap = rectGapPx(a.rect, boardRects[bIdx]!);
                expect(
                  gap,
                  `${scenario.seatCount} seats ${vp.label} (${variant.label}): bet ${a.seatId} vs BoardCard-${bIdx} gap ${gap.toFixed(2)}px`,
                ).toBeGreaterThanOrEqual(2);
              }
            }
            if (a.seatId !== 'hero') {
              const heroCardGap = rectGapPx(a.rect, heroCardsRect);
              expect(
                heroCardGap,
                `${scenario.seatCount} seats ${vp.label} (${variant.label}): bet ${a.seatId} vs HeroCards gap ${heroCardGap.toFixed(1)}px`,
              ).toBeGreaterThan(0);
            }
          }
        }
      });
    }
  }

  it('frames the real posed head bounding box of Cá, Cáo, and Nóng permuted through both flanks at every seat count 4..10', async () => {
    const three = await import('three');
    const { buildCharacters, getLiveCharacterPose } = await import(
      '../../../src/ui/drill3d/scene/buildCharacters'
    );
    const { computeAdaptiveFov, computeCameraPreset } = await import(
      '../../../src/ui/drill3d/scene/sceneController'
    );

    const customFigures: readonly RivalId[] = ['ca', 'cao', 'nong'];
    const fillers: readonly RivalId[] = ['da', 'soi', 'dien', 'dai-gia', 'tho', 'bay'];

    const projectBox3 = (
      box: THREE.Box3,
      camera: THREE.PerspectiveCamera,
      width: number,
      height: number,
    ): ScreenRect => {
      const pts: { readonly x: number; readonly y: number }[] = [];
      for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z, box.max.z]) {
            pts.push(projectToScreen(new three.Vector3(x, y, z), camera, width, height));
          }
        }
      }
      return rectFromPoints(pts);
    };

    const chars = buildCharacters(RIVAL_IDS);

    for (let seatCount = 4; seatCount <= 10; seatCount += 1) {
      const rivalCount = seatCount - 1;
      // Permute Cá, Cáo, Nóng across both left flank (idx 0) and right flank (idx rivalCount - 1)
      const flankPairs: readonly [RivalId, RivalId][] = [
        ['cao', 'nong'],
        ['ca', 'cao'],
        ['nong', 'ca'],
      ];

      for (const [leftFlank, rightFlank] of flankPairs) {
        const remaining = [...customFigures, ...fillers].filter(
          (id) => id !== leftFlank && id !== rightFlank,
        );
        const middle = remaining.slice(0, rivalCount - 2);
        const rivals: readonly RivalId[] = [leftFlank, ...middle, rightFlank];
        const layouts = computeSeatLayouts(rivals);
        chars.setSeatLayouts(rivals, layouts);
        // Apply real Hero-decision live pose (as seen when Hero acts)
        chars.applyPose(getLiveCharacterPose(null, true, 'flop', layouts));
        chars.root.updateMatrixWorld(true);

        const preset = computeCameraPreset('decision', seatCount);
        for (const vp of PROJECTION_VIEWPORTS) {
          const aspect = vp.canvasWidth / vp.canvasHeight;
          const fov = computeAdaptiveFov(preset.baseFov, preset.minHFov, aspect);
          const camera = new three.PerspectiveCamera(fov, aspect, 0.1, 32);
          camera.position.set(...preset.position);
          camera.lookAt(...preset.target);
          camera.updateMatrixWorld(true);
          camera.updateProjectionMatrix();

          for (const rivalId of rivals) {
            const pascal = rivalId
              .split('-')
              .map((p) => p[0]!.toUpperCase() + p.slice(1))
              .join('');
            const charObj = chars.root.getObjectByName(`Character${pascal}`)!;
            const headPivot = charObj.getObjectByName('RivalHeadPivot')!;
            expect(headPivot, `${rivalId} must expose RivalHeadPivot`).toBeDefined();
            const headBox = new three.Box3().setFromObject(headPivot);
            const rect = projectBox3(headBox, camera, vp.canvasWidth, vp.canvasHeight);

            expect(
              rect.minX,
              `${seatCount} seats [${leftFlank}..${rightFlank}] ${vp.label} ${rivalId} head left ${rect.minX.toFixed(1)}px`,
            ).toBeGreaterThan(0);
            expect(
              vp.canvasWidth - rect.maxX,
              `${seatCount} seats [${leftFlank}..${rightFlank}] ${vp.label} ${rivalId} head right ${(vp.canvasWidth - rect.maxX).toFixed(1)}px`,
            ).toBeGreaterThan(0);
            expect(
              rect.minY,
              `${seatCount} seats [${leftFlank}..${rightFlank}] ${vp.label} ${rivalId} head top ${rect.minY.toFixed(1)}px`,
            ).toBeGreaterThan(0);
            expect(
              vp.canvasHeight - rect.maxY,
              `${seatCount} seats [${leftFlank}..${rightFlank}] ${vp.label} ${rivalId} head bottom ${(vp.canvasHeight - rect.maxY).toFixed(1)}px`,
            ).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it.each([5, 6, 7, 8, 9, 10])('keeps badges clear of rivals and attached to their owners at %i seats', async (seatCount) => {
    const three = await import('three');
    const { buildCharacters, getLiveCharacterPose } = await import(
      '../../../src/ui/drill3d/scene/buildCharacters'
    );
    const { buildTabletop } = await import('../../../src/ui/drill3d/scene/buildTabletop');
    const { disposeObject3DResources } = await import('../../../src/ui/drill3d/scene/palette');
    const { computeAdaptiveFov, computeCameraPreset } = await import(
      '../../../src/ui/drill3d/scene/sceneController'
    );

    const chars = buildCharacters(RIVAL_IDS);
    const streets = ['flop', 'turn', 'river', 'showdown'] as const;
    const longestAction = { type: 'raise', amount: 500 } as const;
    const threeDenomBet: ChipCounts = { 5: 6, 10: 5, 50: 2, 100: 0 };

    const projectSprite = (
      sprite: THREE.Sprite,
      camera: THREE.PerspectiveCamera,
      width: number,
      height: number,
    ): ScreenRect => {
      const camRight = new three.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const camUp = new three.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      const center = sprite.getWorldPosition(new three.Vector3());
      const hw = sprite.scale.x / 2;
      const hh = sprite.scale.y / 2;
      return rectFromPoints(
        [
          center.clone().addScaledVector(camRight, -hw).addScaledVector(camUp, -hh),
          center.clone().addScaledVector(camRight, hw).addScaledVector(camUp, -hh),
          center.clone().addScaledVector(camRight, hw).addScaledVector(camUp, hh),
          center.clone().addScaledVector(camRight, -hw).addScaledVector(camUp, hh),
        ].map((c) => projectToScreen(c, camera, width, height)),
      );
    };

    const projectToScreenFast = (
      worldPoint: THREE.Vector3,
      camera: THREE.PerspectiveCamera,
      width: number,
      height: number,
      scratch: THREE.Vector3,
    ): { readonly x: number; readonly y: number } => {
      scratch.copy(worldPoint).project(camera);
      return {
        x: (scratch.x * 0.5 + 0.5) * width,
        y: (-scratch.y * 0.5 + 0.5) * height,
      };
    };

    const projectMeshVertices = (
      obj: THREE.Object3D,
      camera: THREE.PerspectiveCamera,
      width: number,
      height: number,
    ): { readonly x: number; readonly y: number }[] => {
      const pts: { readonly x: number; readonly y: number }[] = [];
      const v = new three.Vector3();
      const scratch = new three.Vector3();
      const instMat = new three.Matrix4();
      obj.traverseVisible((child) => {
        const inst = child as THREE.InstancedMesh;
        if (inst.isInstancedMesh && inst.geometry?.attributes?.position) {
          const pos = inst.geometry.attributes.position;
          for (let m = 0; m < inst.count; m += 1) {
            inst.getMatrixAt(m, instMat);
            for (let i = 0; i < pos.count; i += 1) {
              v.fromBufferAttribute(pos, i).applyMatrix4(instMat).applyMatrix4(inst.matrixWorld);
              pts.push(projectToScreenFast(v, camera, width, height, scratch));
            }
          }
          return;
        }
        const mesh = child as THREE.Mesh;
        const pos = mesh.geometry?.attributes?.position;
        if (!mesh.isMesh || !pos) return;
        for (let i = 0; i < pos.count; i += 1) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          pts.push(projectToScreenFast(v, camera, width, height, scratch));
        }
      });
      return pts;
    };

    const rectOverlapShare = (box: ScreenRect, badge: ScreenRect): number => {
      const ix = Math.max(0, Math.min(box.maxX, badge.maxX) - Math.max(box.minX, badge.minX));
      const iy = Math.max(0, Math.min(box.maxY, badge.maxY) - Math.max(box.minY, badge.minY));
      const area = (box.maxX - box.minX) * (box.maxY - box.minY);
      return area > 0 ? (ix * iy) / area : 0;
    };

    const pointInRect = (p: { readonly x: number; readonly y: number }, r: ScreenRect): boolean =>
      p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY;

    const unionCoveredShare = (
      pts: readonly { readonly x: number; readonly y: number }[],
      rects: readonly ScreenRect[],
    ): number => {
      let covered = 0;
      for (const pt of pts) {
        if (rects.some((r) => pointInRect(pt, r))) {
          covered += 1;
        }
      }
      return pts.length > 0 ? covered / pts.length : 0;
    };

    const headOrdersBySeatCount: Readonly<Record<number, readonly (readonly RivalId[])[]>> = {
      5: [RIVAL_IDS.slice(0, 4), ['cao', 'nong', 'ca', 'da']],
      6: [RIVAL_IDS.slice(0, 5), ['ca', 'cao', 'nong', 'soi', 'dien']],
      7: [
        ['da', 'ca', 'cao', 'soi', 'tho', 'nong'], // sb-t-2 order
        ['da', 'ca', 'cao', 'soi', 'dien', 'dai-gia'],
        ['cao', 'da', 'nong', 'ca', 'soi', 'tho'],
      ],
      8: [RIVAL_IDS.slice(0, 7), ['nong', 'ca', 'cao', 'da', 'soi', 'dien', 'tho']],
      9: [RIVAL_IDS.slice(0, 8), ['ca', 'cao', 'nong', 'da', 'soi', 'dien', 'dai-gia', 'tho']],
      10: [
        [...RIVAL_IDS],
        ['soi', 'nong', 'dien', 'dai-gia', 'ca', 'bay', 'da', 'cao', 'tho'], // sb-4-2 order
      ],
    };

    const rng = createRng('p3-badge-attachment').fork(String(seatCount));
    const cyclicRotations = RIVAL_IDS.map((_, offset) =>
      Array.from(
        { length: seatCount - 1 },
        (__, slotIdx) => RIVAL_IDS[(offset + slotIdx) % RIVAL_IDS.length]!,
      ),
    );
    const orders = [
      ...headOrdersBySeatCount[seatCount]!,
      ...cyclicRotations,
      ...Array.from({ length: 24 }, () => rng.shuffle(RIVAL_IDS).slice(0, seatCount - 1)),
    ];
    const preset = computeCameraPreset('decision', seatCount);
    const center = (rect: ScreenRect) => ({
      x: (rect.minX + rect.maxX) / 2,
      y: (rect.minY + rect.maxY) / 2,
    });
    const distance = (a: ReturnType<typeof center>, b: ReturnType<typeof center>) =>
      Math.hypot(a.x - b.x, a.y - b.y);

    // Precompute decision cameras once per viewport for this seatCount
    const vpCameras = PROJECTION_VIEWPORTS.map((vp) => {
      const { canvasWidth: width, canvasHeight: height } = vp;
      const aspect = width / height;
      const fov = computeAdaptiveFov(preset.baseFov, preset.minHFov, aspect);
      const camera = new three.PerspectiveCamera(fov, aspect, 0.1, 32);
      camera.position.set(...preset.position);
      camera.lookAt(...preset.target);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();
      return { vp, width, height, camera };
    });

    // Hoist seat-order-independent tabletop geometry per street: card/bet/stack/bubble world
    // transforms depend only on (seatCount, street, slotIndex), not on which RivalId occupies a slot.
    const canonicalRivals = orders[0]!;
    const canonicalBaseSpot = makeMultiSeatSpot(canonicalRivals, longestAction);
    const potChips = makeChips({
      5: seatCount * threeDenomBet[5],
      10: seatCount * threeDenomBet[10],
      50: seatCount * threeDenomBet[50],
    });
    const scratchVec = new three.Vector3();
    const worldVec = new three.Vector3();

    const tabletopByStreet = streets.map((street) => {
      const showdown = street === 'showdown';
      const liveStreet = showdown ? 'river' : street;
      const boardSize = street === 'flop' ? 3 : street === 'turn' ? 4 : 5;
      const rig = buildTabletop({
        ...canonicalBaseSpot,
        board: canonicalBaseSpot.board.slice(0, boardSize),
        live: {
          ...canonicalBaseSpot.live!,
          street: liveStreet,
          activePlayerName: showdown ? null : 'Hero',
          potChips,
          seats: canonicalBaseSpot.live!.seats.map((seat, i) => ({
            ...seat,
            isActor: !showdown && i === 0,
            streetChips: threeDenomBet,
            lastAction: longestAction,
            revealedCards: showdown && i !== 0 ? canonicalBaseSpot.heroCards : seat.revealedCards,
          })),
        },
      });
      rig.root.updateMatrixWorld(true);

      const perViewport = vpCameras.map(({ vp, width, height, camera }) => {
        const heroSprite = rig.root.getObjectByName('SeatBubble-hero');
        expect(heroSprite).toBeInstanceOf(three.Sprite);
        const heroBadgeRect = projectSprite(heroSprite as THREE.Sprite, camera, width, height);
        const slotBadges = canonicalRivals.map((id) => {
          const sprite = rig.root.getObjectByName(`SeatBubble-${id}`);
          expect(sprite).toBeInstanceOf(three.Sprite);
          const rect = projectSprite(sprite as THREE.Sprite, camera, width, height);
          return { rect, center: center(rect) };
        });
        const allBadgeRects = [heroBadgeRect, ...slotBadges.map((b) => b.rect)];

        // Verify card/bet/stack coverage against all badges (including Hero) once per (street, vp)
        for (let slotIdx = 0; slotIdx < canonicalRivals.length; slotIdx += 1) {
          const id = canonicalRivals[slotIdx]!;
          for (const [name, limit] of [
            ['RivalCards', 0.1],
            ['SeatBet', 0.1],
            ['SeatStack', 0.25],
          ] as const) {
            const points = projectMeshVertices(
              rig.root.getObjectByName(`${name}-${id}`)!,
              camera,
              width,
              height,
            );
            const message = `${seatCount} seats ${vp.label} ${street} slot ${slotIdx} ${name} coverage`;
            expect(points.length, message).toBeGreaterThan(0);
            expect(unionCoveredShare(points, allBadgeRects), message).toBeLessThanOrEqual(limit);
          }
        }

        const heroCardsCenter = center(
          rectFromPoints(
            projectMeshVertices(rig.root.getObjectByName('HeroCards')!, camera, width, height),
          ),
        );
        const heroPalms = ['HeroArmLeft', 'HeroArmRight'].map((arm) => {
          chars.root.updateMatrixWorld(true);
          return projectToScreenFast(
            chars.root
              .getObjectByName(arm)!
              .getObjectByName('HeroPalm')!
              .getWorldPosition(worldVec),
            camera,
            width,
            height,
            scratchVec,
          );
        });
        const heroBadgeCenter = center(heroBadgeRect);
        const heroOwnDistance = Math.min(
          ...[heroCardsCenter, ...heroPalms].map((pt) => distance(heroBadgeCenter, pt)),
        );

        return {
          vp,
          width,
          height,
          camera,
          heroBadge: { rect: heroBadgeRect, center: heroBadgeCenter },
          slotBadges,
          allBadgeRects,
          heroOwnDistance,
        };
      });

      disposeObject3DResources(rig.root);
      return { street, showdown, liveStreet, perViewport };
    });

    // Cache projected per-(rivalId, slotIdx, street, vp) character meshes: when activeRival is null,
    // getLiveCharacterPose depends only on the rival's own slot angle/position and street.
    const charProjectionCache = new Map<
      string,
      {
        readonly headVerts: readonly { readonly x: number; readonly y: number }[];
        readonly head: ScreenRect;
        readonly headCenter: { readonly x: number; readonly y: number };
        readonly chestVerts: readonly { readonly x: number; readonly y: number }[];
        readonly chestBox: ScreenRect;
        readonly chest: { readonly x: number; readonly y: number };
      }
    >();

    for (const rivals of orders) {
      const layouts = computeSeatLayouts(rivals);
      const missingSlotKeys = new Set<string>();
      for (const { street } of tabletopByStreet) {
        for (let slotIdx = 0; slotIdx < rivals.length; slotIdx += 1) {
          const id = rivals[slotIdx]!;
          if (!charProjectionCache.has(`${id}:${slotIdx}:${street}:${PROJECTION_VIEWPORTS[0]!.label}`)) {
            missingSlotKeys.add(street);
          }
        }
      }
      if (missingSlotKeys.size > 0) {
        chars.setSeatLayouts(rivals, layouts);
      }

      for (const { street, showdown, liveStreet, perViewport } of tabletopByStreet) {
        if (missingSlotKeys.has(street)) {
          chars.applyPose(getLiveCharacterPose(null, !showdown, showdown ? null : liveStreet, layouts));
          chars.root.updateMatrixWorld(true);
        }

        for (const { vp, width, height, camera, heroBadge, slotBadges, allBadgeRects, heroOwnDistance } of perViewport) {
          const allBadges: {
            readonly id: TableSeatId;
            readonly rect: ScreenRect;
            readonly center: { readonly x: number; readonly y: number };
          }[] = [
            { id: 'hero', rect: heroBadge.rect, center: heroBadge.center },
            ...rivals.map((id, slotIdx) => ({
              id,
              rect: slotBadges[slotIdx]!.rect,
              center: slotBadges[slotIdx]!.center,
            })),
          ];
          const context = `${seatCount} seats ${vp.label} ${street} [${rivals.join(', ')}]`;
          const anchors = rivals.map((id, slotIdx) => {
            const cacheKey = `${id}:${slotIdx}:${street}:${vp.label}`;
            let cached = charProjectionCache.get(cacheKey);
            if (!cached) {
              const pascal = id.split('-').map((part) => part[0]!.toUpperCase() + part.slice(1)).join('');
              const figure = chars.root.getObjectByName(`Character${pascal}`)!;
              const headVerts = projectMeshVertices(figure.getObjectByName('RivalHeadPivot')!, camera, width, height);
              expect(headVerts.length).toBeGreaterThan(0);
              const head = rectFromPoints(headVerts);
              const chestObj = figure.getObjectByName('RivalChest')!;
              const chestVerts = projectMeshVertices(chestObj, camera, width, height);
              expect(chestVerts.length).toBeGreaterThan(0);
              const chestBox = rectFromPoints(chestVerts);
              const chest = projectToScreenFast(
                chestObj.getWorldPosition(worldVec),
                camera,
                width,
                height,
                scratchVec,
              );
              cached = { headVerts, head, headCenter: center(head), chestVerts, chestBox, chest };
              charProjectionCache.set(cacheKey, cached);
            }
            const { headVerts, head, headCenter, chestVerts, chestBox, chest } = cached;

            const overlappingHeadBadges = allBadgeRects.filter((r) => rectGapPx(head, r) <= 0);
            const headUnionShare =
              overlappingHeadBadges.length > 0 ? unionCoveredShare(headVerts, overlappingHeadBadges) : 0;
            expect(headUnionShare, `${context} ${id} head coverage`).toBeLessThanOrEqual(0.35);
            for (const badge of allBadges) {
              const headIntersects = rectGapPx(head, badge.rect) <= 0;
              if (badge.id === id) {
                if (headIntersects) {
                  expect(rectOverlapShare(head, badge.rect), `${context} ${id} own head box vs ${badge.id}`)
                    .toBeLessThanOrEqual(0.35);
                }
              } else {
                if (headIntersects) {
                  expect(unionCoveredShare(headVerts, [badge.rect]), `${context} ${id} head vs ${badge.id}`)
                    .toBeLessThanOrEqual(0.1);
                  expect(rectOverlapShare(head, badge.rect), `${context} ${id} head box vs ${badge.id}`)
                    .toBeLessThanOrEqual(0.1);
                }
                if (rectGapPx(chestBox, badge.rect) <= 0) {
                  expect(unionCoveredShare(chestVerts, [badge.rect]), `${context} ${id} RivalChest vs ${badge.id}`)
                    .toBeLessThanOrEqual(0.15);
                }
              }
            }

            return { id, head, headCenter, chest };
          });
          const anchorDistance = (point: ReturnType<typeof center>, anchor: (typeof anchors)[number]) =>
            Math.min(distance(point, anchor.headCenter), distance(point, anchor.chest));

          for (const badge of allBadges) {
            const nearestOther = Math.min(
              ...anchors
                .filter(({ id }) => id !== badge.id)
                .map((anchor) => anchorDistance(badge.center, anchor)),
            );
            if (badge.id === 'hero') {
              expect(heroOwnDistance, `${context} Hero badge attachment`).toBeLessThan(nearestOther);
              continue;
            }

            const own = anchors.find(({ id }) => id === badge.id)!;
            expect(
              anchorDistance(badge.center, own) / nearestOther,
              `${context} ${badge.id} badge attachment ratio`,
            ).toBeLessThanOrEqual(0.8);
            if (badge.center.y < own.headCenter.y) {
              expect(badge.center.x, `${context} ${badge.id} badge within head column`).toBeGreaterThanOrEqual(own.head.minX);
              expect(badge.center.x, `${context} ${badge.id} badge within head column`).toBeLessThanOrEqual(own.head.maxX);
            }
          }
        }
      }
    }
  }, 30000);

  it('uses instanced rival chairs, 2-group chip cylinders, and 1-material shadowless face-down rival cards', async () => {
    const three = await import('three');
    const { buildRoomAndTable } = await import('../../../src/ui/drill3d/scene/buildRoomAndTable');
    const { buildTabletop, createChipPile } = await import(
      '../../../src/ui/drill3d/scene/buildTabletop'
    );

    // 1. Rival chairs are 3 InstancedMeshes regardless of seat count
    const room = buildRoomAndTable();
    const rivalChairs = room.getObjectByName('RivalChairs')!;
    expect(rivalChairs.children).toHaveLength(3);
    for (const child of rivalChairs.children) {
      expect(child).toBeInstanceOf(three.InstancedMesh);
      expect((child as THREE.InstancedMesh).count).toBe(3);
    }
    const syncFn = room.userData.syncRivalChairs as (
      p: readonly { readonly x: number; readonly z: number; readonly rotY: number }[],
    ) => void;
    syncFn(Array.from({ length: 9 }, (_, i) => ({ x: i * 0.2, z: -1.5, rotY: 0 })));
    expect(rivalChairs.children).toHaveLength(3);
    for (const child of rivalChairs.children) {
      expect((child as THREE.InstancedMesh).count).toBe(9);
    }

    // 2. Chip pile cylinders have 2 groups & 2 materials
    const pile = createChipPile({ 5: 3, 10: 4, 50: 1, 100: 0 });
    expect(pile.children).toHaveLength(3);
    for (const child of pile.children) {
      const inst = child as THREE.InstancedMesh;
      expect(inst.geometry.groups).toHaveLength(2);
      expect(Array.isArray(inst.material) && inst.material.length).toBe(2);
    }

    // 3. Face-down rival cards use 1 material & castShadow=false; revealed showdown cards keep 6 materials & castShadow=true
    const spot = makeMultiSeatSpot(RIVAL_IDS);
    const revealedSpot: SceneTableSnapshot = {
      ...spot,
      live: {
        ...spot.live!,
        seats: spot.live!.seats.map((s) =>
          s.id === 'cao' ? { ...s, revealedCards: ['A♠', 'K♠'] } : s,
        ),
      },
    };
    const rig = buildTabletop(revealedSpot);
    const downCard = rig.root.getObjectByName('RivalCards-da')!.children[0] as THREE.Mesh;
    expect(Array.isArray(downCard.material)).toBe(false);
    expect(downCard.castShadow).toBe(false);

    const upCard = rig.root.getObjectByName('RivalCards-cao')!.children[0] as THREE.Mesh;
    expect(Array.isArray(upCard.material) && upCard.material.length).toBe(6);
    expect(upCard.castShadow).toBe(true);
  });
});
