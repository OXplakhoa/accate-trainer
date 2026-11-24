import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyChips, initialDistribution, RIVAL_IDS, type ChipCounts, type RivalId } from '../../../src/engine';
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
  };
  return {
    ...actual,
    createActionBubbleTexture: (
      spec: { label: string; tone: string },
      options?: { compact?: boolean },
    ) => {
      const tex = new three.Texture();
      tex.name = `bubble:${spec.label}`;
      if (options?.compact) {
        const measured =
          MEASURED_WIDTH_MAP[spec.label] ?? actual.HERO_ACTION_BUBBLE_CANVAS.maxWidth;
        const layout = actual.computeHeroActionBubbleLayout(measured);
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
}

const PROJECTION_VIEWPORTS: readonly ViewportSpec[] = [
  { label: '320x700', canvasWidth: 306, canvasHeight: 306 },
  { label: '390x844', canvasWidth: 370, canvasHeight: 308 },
  { label: '1280x800', canvasWidth: 870, canvasHeight: 652 },
];

const SEAT_SCENARIOS: readonly { readonly seatCount: number; readonly rivals: readonly RivalId[] }[] = [
  { seatCount: 4, rivals: ['ca', 'cao', 'nong'] },
  { seatCount: 7, rivals: ['da', 'ca', 'cao', 'soi', 'dien', 'nong'] },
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

  it('orders rivals clockwise from Hero and keeps every table element inside felt/rail for 4 to 10 seats', async () => {
    const { TABLE_METRICS } = await import('../../../src/ui/drill3d/scene/buildRoomAndTable');
    for (let seatCount = 4; seatCount <= 10; seatCount += 1) {
      const rivals = RIVAL_IDS.slice(0, seatCount - 1);
      const layouts = computeSeatLayouts(rivals);
      expect(layouts.hero.bubblePos).toEqual([1.32, 0.04, 0.78]);

      let prevAngle = -Infinity;
      for (let i = 0; i < rivals.length; i += 1) {
        const id = rivals[i]!;
        const layout = layouts[id]!;
        expect(layout).toBeDefined();
        expect(layout.seatOrderIndex).toBe(i + 1);
        // Angles increase strictly monotonically clockwise from left flank to right flank
        expect(layout.angle).toBeGreaterThan(prevAngle);
        prevAngle = layout.angle;

        // Cards, muck, dealOrigin, stack, bet, ring stay strictly inside oval felt
        for (const [x, z] of [
          [layout.cardPos[0], layout.cardPos[2]],
          [layout.muckPos[0], layout.muckPos[2]],
          [layout.dealOrigin[0], layout.dealOrigin[2]],
          layout.stackPos,
          layout.betPos,
          layout.actorRingPos,
        ] as const) {
          const feltNorm = Math.hypot(x / TABLE_METRICS.feltRx, z / TABLE_METRICS.feltRz);
          expect(feltNorm, `${seatCount} seats ${id} feltNorm`).toBeLessThan(1.0);
        }

        // Bubble stays inside outer rail
        const railNorm = Math.hypot(
          layout.bubblePos[0] / TABLE_METRICS.railOuterRx,
          layout.bubblePos[2] / TABLE_METRICS.railOuterRz,
        );
        expect(railNorm, `${seatCount} seats ${id} bubble railNorm`).toBeLessThan(1.0);

        // Character sits outside outer rail
        const charNorm = Math.hypot(
          layout.characterPos[0] / TABLE_METRICS.railOuterRx,
          layout.characterPos[2] / TABLE_METRICS.railOuterRz,
        );
        expect(charNorm, `${seatCount} seats ${id} charNorm`).toBeGreaterThan(1.0);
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

    expect(Object.keys(RIVAL_FIGURE_REGISTRY).sort()).toEqual(['ca', 'cao', 'nong']);

    const tenSeatLayouts = computeSeatLayouts(RIVAL_IDS);
    for (const rivalId of RIVAL_IDS) {
      const fig = buildRivalFigure(rivalId, tenSeatLayouts[rivalId]!);
      fig.group.updateMatrixWorld(true);
      expect(fig.group.position.x).toBeCloseTo(tenSeatLayouts[rivalId]!.characterPos[0], 4);
      expect(fig.group.position.z).toBeCloseTo(tenSeatLayouts[rivalId]!.characterPos[2], 4);
      expect(fig.group.rotation.y).toBeCloseTo(tenSeatLayouts[rivalId]!.characterRotY, 4);

      // Placeholder flag set only for the 6 non-custom rivals
      const isCustom = rivalId === 'ca' || rivalId === 'cao' || rivalId === 'nong';
      expect(Boolean(fig.group.userData.isPlaceholder)).toBe(!isCustom);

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

describe('multi-seat screen-space projection tests (4, 7, 10 seats × 320×700, 390×844, 1280×800)', () => {
  for (const scenario of SEAT_SCENARIOS) {
    for (const vp of PROJECTION_VIEWPORTS) {
      it(`${scenario.seatCount} seats at ${vp.label} (${vp.canvasWidth}×${vp.canvasHeight}): no bubble/bet overlap, all seats in frame, rival pill text >= 9px`, async () => {
        const three = await import('three');
        const { buildTabletop, TABLETOP_METRICS } = await import(
          '../../../src/ui/drill3d/scene/buildTabletop'
        );
        const { ACTION_BUBBLE_CANVAS, HERO_ACTION_BUBBLE_CANVAS } = await import(
          '../../../src/ui/drill3d/scene/actionBubble'
        );
        const { computeAdaptiveFov, computeCameraPreset } = await import(
          '../../../src/ui/drill3d/scene/sceneController'
        );

        const spot = makeMultiSeatSpot(scenario.rivals, { type: 'call', amount: 50 });
        const rig = buildTabletop(spot);
        rig.root.updateMatrixWorld(true);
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
          obj.traverse((child) => {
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

        const boardRects = [0, 1, 2, 3, 4].map((idx) =>
          projectObjectGeometry(rig.root.getObjectByName(`BoardCard-${idx}`)!),
        );
        const heroCardsRect = projectObjectGeometry(rig.root.getObjectByName('HeroCards')!);
        const potRect = projectWorldBox(
          TABLETOP_METRICS.potPos.x,
          0.11,
          TABLETOP_METRICS.potPos.z,
          0.32 + CHIP_RADIUS,
          0.11,
          0.08 + CHIP_RADIUS,
        );
        const heroBubbleSprite = rig.root.getObjectByName('SeatBubble-hero') as THREE.Sprite;
        const heroBubbleRect = projectSprite(heroBubbleSprite);

        const rivalBubbles = scenario.rivals.map((rivalId) => {
          const sprite = rig.root.getObjectByName(`SeatBubble-${rivalId}`) as THREE.Sprite;
          expect(sprite, `SeatBubble-${rivalId} must exist`).toBeDefined();
          const rect = projectSprite(sprite);
          return { rivalId, sprite, rect, layout: layouts[rivalId]! };
        });

        // 1. Every rival seat's face/head AND bubble project cleanly inside the viewport
        for (const { rivalId, rect, layout } of rivalBubbles) {
          const headPt = projectToScreen(
            new three.Vector3(layout.characterPos[0], 0.62, layout.characterPos[2]),
            camera,
            vp.canvasWidth,
            vp.canvasHeight,
          );
          expect(headPt.x, `${rivalId} head inside left`).toBeGreaterThan(0);
          expect(headPt.x, `${rivalId} head inside right`).toBeLessThan(vp.canvasWidth);
          expect(headPt.y, `${rivalId} head inside top`).toBeGreaterThan(0);
          expect(headPt.y, `${rivalId} head inside bottom`).toBeLessThan(vp.canvasHeight);

          expect(rect.minX, `${rivalId} bubble left`).toBeGreaterThanOrEqual(4);
          expect(vp.canvasWidth - rect.maxX, `${rivalId} bubble right`).toBeGreaterThanOrEqual(4);
          expect(rect.minY, `${rivalId} bubble top`).toBeGreaterThanOrEqual(4);
          expect(vp.canvasHeight - rect.maxY, `${rivalId} bubble bottom`).toBeGreaterThanOrEqual(4);

          // Readability floor: rival pill text >= 9 CSS px tall even at 320x700
          const spriteHeightPx = rect.maxY - rect.minY;
          if (layout.compactBubble) {
            const flatCapPx = spriteHeightPx * (46 / HERO_ACTION_BUBBLE_CANVAS.height);
            expect(
              flatCapPx,
              `${scenario.seatCount} seats ${vp.label} ${rivalId} flat-cap height ${flatCapPx.toFixed(2)}px`,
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

        // 2. No rival bubble overlaps another bubble (including Hero's), board, pot, or Hero's cards
        for (let i = 0; i < rivalBubbles.length; i += 1) {
          const a = rivalBubbles[i]!;
          for (let j = i + 1; j < rivalBubbles.length; j += 1) {
            const b = rivalBubbles[j]!;
            const gap = a.layout.compactBubble
              ? rectGapPx(a.rect, b.rect)
              : stadiumGapPx(a.rect, b.rect, 8 / 384, 6 / 112, 14 / 112);
            expect(
              gap,
              `${scenario.seatCount} seats ${vp.label}: bubble ${a.rivalId} vs ${b.rivalId} gap ${gap.toFixed(1)}px`,
            ).toBeGreaterThan(0);
          }
          expect(
            rectGapPx(a.rect, heroBubbleRect),
            `${scenario.seatCount} seats ${vp.label}: bubble ${a.rivalId} vs hero bubble`,
          ).toBeGreaterThan(0);
          for (let bIdx = 0; bIdx < boardRects.length; bIdx += 1) {
            expect(
              rectGapPx(a.rect, boardRects[bIdx]!),
              `${scenario.seatCount} seats ${vp.label}: bubble ${a.rivalId} vs BoardCard-${bIdx}`,
            ).toBeGreaterThan(0);
          }
          expect(
            rectGapPx(a.rect, potRect),
            `${scenario.seatCount} seats ${vp.label}: bubble ${a.rivalId} vs Pot`,
          ).toBeGreaterThan(0);
          expect(
            rectGapPx(a.rect, heroCardsRect),
            `${scenario.seatCount} seats ${vp.label}: bubble ${a.rivalId} vs HeroCards`,
          ).toBeGreaterThan(0);
        }

        // 3. Bet stacks do not overlap each other (all rivals + Hero)
        const allSeatIds: TableSeatId[] = ['hero', ...scenario.rivals];
        const betRects = allSeatIds.map((seatId) => {
          const layout = layouts[seatId]!;
          const hx = (0.08 + CHIP_RADIUS) * layout.betScale;
          const hz = (0.04 + CHIP_RADIUS) * layout.betScale;
          const hy = (0.022 * 5 * layout.betScale) / 2;
          return {
            seatId,
            rect: projectWorldBox(layout.betPos[0], hy, layout.betPos[1], hx, hy, hz),
          };
        });
        for (let i = 0; i < betRects.length; i += 1) {
          for (let j = i + 1; j < betRects.length; j += 1) {
            const gap = rectGapPx(betRects[i]!.rect, betRects[j]!.rect);
            expect(
              gap,
              `${scenario.seatCount} seats ${vp.label}: bet ${betRects[i]!.seatId} vs ${betRects[j]!.seatId} gap ${gap.toFixed(1)}px`,
            ).toBeGreaterThan(0);
          }
        }
      });
    }
  }
});
