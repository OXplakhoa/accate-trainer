import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHIP_SET, emptyChips, initialDistribution, RIVAL_IDS, type ChipCounts } from '../../../src/engine';
import type { SceneTableSnapshot } from '../../../src/ui/drill3d/contract';
import { CHIP_RADIUS } from '../../../src/ui/drill3d/scene/outs';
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
  // Measured in headless Brave (HeadlessChrome/158) with exact Hero draw font:
  // `700 65px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
  const MEASURED_WIDTH_MAP: Record<string, number> = {
    Bet: 102.13,
    Fold: 132.25,
    'Bet 5': 157.45,
    'All-in': 166.72,
    Check: 182.4,
    'Bet 50': 194.84,
    'Call 50': 205.19,
    'Bet 100': 232.23,
    'Bet 500': 232.23,
    'Call 100': 242.58,
    'Call 500': 242.58,
    'Raise 50': 252.35,
    'Raise 100': 289.74,
    'Raise 500': 289.74,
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
  readonly windowLabel: string;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly hudBoardDock: ScreenRect;
  readonly hudHeroDock: ScreenRect;
}

/**
 * Actual .drill3d-stage / .drill3d-canvas CSS pixel dimensions and bottom HUD dock rects
 * ("Bài chung (River)" with 5 board cards, "Bài Hero" with 2 hole cards) measured in the
 * running Sandbox 3D app (/sandbox-3d.html?seed=sandbox3d-0, on River) via Playwright using
 * element.getBoundingClientRect() relative to .drill3d-canvas:
 * - 1440x900 window -> 999x678 canvas (desktop grid + max-height: 680px - 2px border)
 *   - Bài chung (River): x [12, 216], y [592.05, 668]
 *   - Bài Hero:          x [889, 987], y [588.05, 668]
 * - 390x844 window  -> 370x308 canvas (@media max-width: 480px, aspect-ratio: 6/5, min-height: 310px - 2px border)
 *   - Bài chung (River): x [8, 178], y [235.09, 300]
 *   - Bài Hero:          x [282, 362], y [232.09, 300]
 * - 320x700 window  -> 306x306 canvas (@media max-width: 350px, aspect-ratio: 1/1 - 2px border)
 *   - Bài chung (River): x [6, 157], y [238.09, 300]
 *   - Bài Hero:          x [229, 300], y [236.09, 300]
 */
const CANVAS_VIEWPORTS: readonly ViewportSpec[] = [
  {
    windowLabel: '1440x900',
    canvasWidth: 999,
    canvasHeight: 678,
    hudBoardDock: { minX: 12, maxX: 216, minY: 592.05, maxY: 668 },
    hudHeroDock: { minX: 889, maxX: 987, minY: 588.05, maxY: 668 },
  },
  {
    windowLabel: '390x844',
    canvasWidth: 370,
    canvasHeight: 308,
    hudBoardDock: { minX: 8, maxX: 178, minY: 235.09, maxY: 300 },
    hudHeroDock: { minX: 282, maxX: 362, minY: 232.09, maxY: 300 },
  },
  {
    windowLabel: '320x700',
    canvasWidth: 306,
    canvasHeight: 306,
    hudBoardDock: { minX: 6, maxX: 157, minY: 238.09, maxY: 300 },
    hudHeroDock: { minX: 229, maxX: 300, minY: 236.09, maxY: 300 },
  },
];

const MIN_CLEARANCE_PX = 4;
const MIN_NONG_EDGE_GAP_PX = 12;

/**
 * Measured flat-cap ascent in texture px (`ctx.measureText('H').actualBoundingBoxAscent`,
 * matching `'B'`, `'F'`, `'R'` and the full-label ink ascent of `'Bet'` / `'Bet 5'`)
 * captured in headless Brave (HeadlessChrome/158) using the exact Hero draw font
 * (`700 <fontSize>px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`)
 * with `ctx.textBaseline = 'alphabetic'`.
 */
const MEASURED_HERO_FLAT_CAP_PX: Readonly<Record<number, number>> = {
  64: 45,
  65: 46,
};

// Chip-stack bounding box dimensions derived from CHIP_RADIUS (0.072), column spacing (0.16),
// CHIP_HEIGHT (0.022), and maxPerColumn (10 -> 0.22 tall for pot/call/bet).
const CHIP_STACK_HEIGHT = 0.022 * 10;
const POT_PILE_HALF_EXTENTS = {
  x: 0.32 + CHIP_RADIUS,
  y: CHIP_STACK_HEIGHT / 2,
  z: 0.08 + CHIP_RADIUS,
};
const CALL_PILE_HALF_EXTENTS = {
  x: 0.16 + CHIP_RADIUS,
  y: CHIP_STACK_HEIGHT / 2,
  z: 0.08 + CHIP_RADIUS,
};
const HERO_BET_SCALE = 0.88;
const HERO_BET_HALF_EXTENTS = {
  x: (0.16 + CHIP_RADIUS) * HERO_BET_SCALE,
  y: (CHIP_STACK_HEIGHT * HERO_BET_SCALE) / 2,
  z: (0.08 + CHIP_RADIUS) * HERO_BET_SCALE,
};

// Seat stack builder uses createChipPile(chips, { maxPerColumn: 16, scale: 0.76 }).
const SEAT_STACK_MAX_PER_COLUMN = 16;
const SEAT_STACK_SCALE = 0.76;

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

function rectCenter(r: ScreenRect): { readonly x: number; readonly y: number } {
  return { x: (r.minX + r.maxX) / 2, y: (r.minY + r.maxY) / 2 };
}

function centerDistPx(a: ScreenRect, b: ScreenRect): number {
  const ca = rectCenter(a);
  const cb = rectCenter(b);
  return Math.hypot(ca.x - cb.x, ca.y - cb.y);
}

function unionRects(rects: readonly ScreenRect[]): ScreenRect {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    if (r.minX < minX) minX = r.minX;
    if (r.maxX > maxX) maxX = r.maxX;
    if (r.minY < minY) minY = r.minY;
    if (r.maxY > maxY) maxY = r.maxY;
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Signed Euclidean clearance between two axis-aligned screen rectangles:
 * positive when separated, zero when touching, negative when overlapping.
 */
function rectGapPx(a: ScreenRect, b: ScreenRect): number {
  const dx = Math.max(a.minX - b.maxX, b.minX - a.maxX);
  const dy = Math.max(a.minY - b.maxY, b.minY - a.maxY);
  if (dx >= 0 && dy >= 0) {
    return Math.hypot(dx, dy);
  }
  if (dx >= 0) {
    return dx;
  }
  if (dy >= 0) {
    return dy;
  }
  return Math.max(dx, dy);
}

function makeChips(partial: Partial<ChipCounts> = {}): ChipCounts {
  return { ...emptyChips(), ...partial };
}

function makeSeatWithAction(
  id: TableSeatId,
  actionType: 'check' | 'call' | 'bet' | 'raise',
  amount: number,
): PublicTableSeat {
  return {
    id,
    stackChips: initialDistribution(4).perPlayer,
    streetChips:
      amount > 0 ? makeChips({ 10: Math.max(1, Math.floor(amount / 10)) }) : emptyChips(),
    status: 'active',
    lastAction: { type: actionType, amount },
    isActor: false,
    isWinner: false,
    revealedCards: id === 'hero' ? ['7♥', '10♥'] : null,
  };
}

function makeRiverLiveSpot(
  heroAction: { readonly type: 'check' | 'call' | 'bet' | 'raise'; readonly amount: number } = {
    type: 'raise',
    amount: 500,
  },
): SceneTableSnapshot {
  return {
    pot: 120,
    call: 20,
    heroCards: ['7♥', '10♥'],
    board: ['10♣', '3♥', '6♣', '2♥', 'Q♠'],
    live: {
      potChips: makeChips({ 5: 4, 10: 5, 50: 1 }),
      handNumber: 1,
      timelineLength: 14,
      street: 'river',
      occupiedRivals: ['ca', 'cao', 'nong'],
      activeRival: null,
      activePlayerName: null,
      payoutTransfers: [],
      seats: [
        makeSeatWithAction('hero', heroAction.type, heroAction.amount),
        makeSeatWithAction('ca', 'check', 0),
        makeSeatWithAction('cao', 'check', 0),
        makeSeatWithAction('nong', 'check', 0),
      ],
    },
  };
}

describe('Hero and rival action badge screen-space placement (decision camera)', () => {
  it('keeps Hero badge clear of board, Hero cards, pot/call/bet, Hero chip stack, hands/forearms, HUD dock, and canvas edges', async () => {
    const three = await import('three');
    const {
      ACTION_BUBBLE_SCALE,
      buildTabletop,
      createChipPile,
      SEAT_LAYOUTS,
      TABLETOP_METRICS,
    } = await import('../../../src/ui/drill3d/scene/buildTabletop');
    const { HERO_ACTION_BUBBLE_CANVAS } = await import(
      '../../../src/ui/drill3d/scene/actionBubble'
    );
    const { buildCharacters } = await import(
      '../../../src/ui/drill3d/scene/buildCharacters'
    );
    const { CAMERA_PRESETS, computeAdaptiveFov } = await import(
      '../../../src/ui/drill3d/scene/sceneController'
    );

    const makeDecisionCamera = (width: number, height: number): THREE.PerspectiveCamera => {
      const preset = CAMERA_PRESETS.decision;
      const aspect = width / height;
      const fov = computeAdaptiveFov(preset.baseFov, preset.minHFov, aspect);
      const camera = new three.PerspectiveCamera(fov, aspect, 0.1, 32);
      camera.position.set(preset.position[0], preset.position[1], preset.position[2]);
      camera.lookAt(preset.target[0], preset.target[1], preset.target[2]);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();
      return camera;
    };

    const projectSpriteBillboard = (
      sprite: THREE.Sprite,
      camera: THREE.PerspectiveCamera,
      width: number,
      height: number,
    ): ScreenRect => {
      const camRight = new three.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const camUp = new three.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      const center = sprite.getWorldPosition(new three.Vector3());
      const halfW = sprite.scale.x / 2;
      const halfH = sprite.scale.y / 2;

      const corners = [
        center.clone().addScaledVector(camRight, -halfW).addScaledVector(camUp, -halfH),
        center.clone().addScaledVector(camRight, halfW).addScaledVector(camUp, -halfH),
        center.clone().addScaledVector(camRight, halfW).addScaledVector(camUp, halfH),
        center.clone().addScaledVector(camRight, -halfW).addScaledVector(camUp, halfH),
      ];

      return rectFromPoints(corners.map((corner) => projectToScreen(corner, camera, width, height)));
    };

    const projectObjectGeometry = (
      object: THREE.Object3D,
      camera: THREE.PerspectiveCamera,
      width: number,
      height: number,
    ): ScreenRect => {
      const points: { readonly x: number; readonly y: number }[] = [];
      const vertex = new three.Vector3();

      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) {
          return;
        }
        const pos = mesh.geometry.attributes.position;
        if (!pos) {
          return;
        }
        for (let i = 0; i < pos.count; i += 1) {
          vertex.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          points.push(projectToScreen(vertex, camera, width, height));
        }
      });

      expect(points.length).toBeGreaterThan(0);
      return rectFromPoints(points);
    };

    const projectBox3Corners = (
      box: THREE.Box3,
      camera: THREE.PerspectiveCamera,
      width: number,
      height: number,
    ): ScreenRect => {
      const points: { readonly x: number; readonly y: number }[] = [];
      for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z, box.max.z]) {
            points.push(projectToScreen(new three.Vector3(x, y, z), camera, width, height));
          }
        }
      }
      return rectFromPoints(points);
    };

    const projectWorldBox = (
      centerX: number,
      centerY: number,
      centerZ: number,
      halfExtents: { readonly x: number; readonly y: number; readonly z: number },
      camera: THREE.PerspectiveCamera,
      width: number,
      height: number,
    ): ScreenRect =>
      projectBox3Corners(
        new three.Box3(
          new three.Vector3(
            centerX - halfExtents.x,
            centerY - halfExtents.y,
            centerZ - halfExtents.z,
          ),
          new three.Vector3(
            centerX + halfExtents.x,
            centerY + halfExtents.y,
            centerZ + halfExtents.z,
          ),
        ),
        camera,
        width,
        height,
      );

    // Start with short label ("Check") then update to widest label ("Raise 500") so we
    // verify dynamic variable-width sprite scaling and test clearance on the widest pill.
    const rig = buildTabletop(makeRiverLiveSpot({ type: 'check', amount: 0 }));
    rig.root.updateMatrixWorld(true);
    const heroBubbleCheck = rig.root.getObjectByName('SeatBubble-hero') as THREE.Sprite;
    expect(heroBubbleCheck).toBeDefined();
    const checkScaleX = heroBubbleCheck.scale.x;

    rig.updateSpot(makeRiverLiveSpot({ type: 'raise', amount: 500 }));
    rig.root.updateMatrixWorld(true);

    const heroBubble = rig.root.getObjectByName('SeatBubble-hero') as THREE.Sprite;
    expect(heroBubble).toBeDefined();
    expect(heroBubble.scale.x).toBeGreaterThan(checkScaleX);
    expect(heroBubble.scale.x / heroBubble.scale.y).toBeCloseTo(
      HERO_ACTION_BUBBLE_CANVAS.maxWidth / HERO_ACTION_BUBBLE_CANVAS.height,
      2,
    );

    // Hero badge must read as Hero's: on the near (Hero) half of the table and closer
    // to Hero's cards than any rival badge.
    expect(heroBubble.position.z).toBeGreaterThan(0);
    const heroCardsPos = SEAT_LAYOUTS.hero.cardPos;
    const heroBubbleDist = Math.hypot(
      heroBubble.position.x - heroCardsPos[0],
      heroBubble.position.z - heroCardsPos[2],
    );
    for (const seatId of ['ca', 'cao', 'nong'] as const) {
      const rivalPos = SEAT_LAYOUTS[seatId].bubblePos;
      const rivalDist = Math.hypot(
        rivalPos[0] - heroCardsPos[0],
        rivalPos[2] - heroCardsPos[2],
      );
      expect(heroBubbleDist).toBeLessThan(rivalDist);
    }

    const boardHolders = [0, 1, 2, 3, 4].map((idx) => {
      const holder = rig.root.getObjectByName(`BoardCard-${idx}`);
      expect(holder, `BoardCard-${idx} must exist`).toBeDefined();
      return holder!;
    });

    const heroCardsGroup = rig.root.getObjectByName('HeroCards');
    expect(heroCardsGroup).toBeDefined();
    expect(heroCardsGroup!.children).toHaveLength(2);

    // Real Hero chip stack bounding boxes at SEAT_LAYOUTS.hero.stackPos:
    // - full 500-point 4-player starting stack (5 cols x 1 row, up to 16 chips high, scale 0.76)
    // - largest stack the entire 6,500-point CHIP_SET allows (20 cols = 4 rows x 5 cols, 16 high, scale 0.76)
    const heroStack500 = createChipPile(initialDistribution(4).perPlayer, {
      maxPerColumn: SEAT_STACK_MAX_PER_COLUMN,
      scale: SEAT_STACK_SCALE,
    });
    heroStack500.position.set(SEAT_LAYOUTS.hero.stackPos[0], 0, SEAT_LAYOUTS.hero.stackPos[1]);
    heroStack500.updateMatrixWorld(true);
    const heroStack500Box = new three.Box3().setFromObject(heroStack500);

    const heroStackMax = createChipPile(CHIP_SET, {
      maxPerColumn: SEAT_STACK_MAX_PER_COLUMN,
      scale: SEAT_STACK_SCALE,
    });
    heroStackMax.position.set(SEAT_LAYOUTS.hero.stackPos[0], 0, SEAT_LAYOUTS.hero.stackPos[1]);
    heroStackMax.updateMatrixWorld(true);
    const heroStackMaxBox = new three.Box3().setFromObject(heroStackMax);
    expect(heroStackMaxBox.max.y).toBeCloseTo(SEAT_STACK_MAX_PER_COLUMN * 0.022 * SEAT_STACK_SCALE, 3);
    expect(heroStackMaxBox.containsBox(heroStack500Box)).toBe(true);

    // Real Hero hands and forearms from buildCharacters.ts
    const characters = buildCharacters();
    characters.root.updateMatrixWorld(true);
    const heroArmLeft = characters.root.getObjectByName('HeroArmLeft');
    const heroArmRight = characters.root.getObjectByName('HeroArmRight');
    expect(heroArmLeft).toBeDefined();
    expect(heroArmRight).toBeDefined();
    const heroArmLeftBox = new three.Box3().setFromObject(heroArmLeft!);
    const heroArmRightBox = new three.Box3().setFromObject(heroArmRight!);

    const rivalBubbles = (['ca', 'cao', 'nong'] as const).map((seatId) => {
      const sprite = rig.root.getObjectByName(`SeatBubble-${seatId}`) as THREE.Sprite;
      expect(sprite, `SeatBubble-${seatId} must exist`).toBeDefined();
      expect(sprite.scale.x).toBeCloseTo(ACTION_BUBBLE_SCALE.x, 4);
      expect(sprite.scale.y).toBeCloseTo(ACTION_BUBBLE_SCALE.y, 4);
      return { seatId, sprite };
    });

    for (const vp of CANVAS_VIEWPORTS) {
      const camera = makeDecisionCamera(vp.canvasWidth, vp.canvasHeight);
      const heroRect = projectSpriteBillboard(heroBubble, camera, vp.canvasWidth, vp.canvasHeight);

      // 1. Widest Hero badge keeps >= 4px margin from all 4 canvas edges
      expect(
        heroRect.minX,
        `${vp.windowLabel}: Hero badge left edge margin is ${heroRect.minX.toFixed(1)}px (need >= ${MIN_CLEARANCE_PX}px)`,
      ).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);
      expect(
        vp.canvasWidth - heroRect.maxX,
        `${vp.windowLabel}: Hero badge right edge margin is ${(vp.canvasWidth - heroRect.maxX).toFixed(1)}px (need >= ${MIN_CLEARANCE_PX}px)`,
      ).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);
      expect(
        heroRect.minY,
        `${vp.windowLabel}: Hero badge top edge margin is ${heroRect.minY.toFixed(1)}px (need >= ${MIN_CLEARANCE_PX}px)`,
      ).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);
      expect(
        vp.canvasHeight - heroRect.maxY,
        `${vp.windowLabel}: Hero badge bottom edge margin is ${(vp.canvasHeight - heroRect.maxY).toFixed(1)}px (need >= ${MIN_CLEARANCE_PX}px)`,
      ).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);

      // 1b. Readability floor: measured flat-cap height >= 9 CSS px even at 320x700 (306x306)
      const heroHeightPx = heroRect.maxY - heroRect.minY;
      const measuredFlatCapPx = MEASURED_HERO_FLAT_CAP_PX[HERO_ACTION_BUBBLE_CANVAS.fontSize];
      expect(
        measuredFlatCapPx,
        `No Brave-measured flat-cap height recorded for Hero fontSize ${HERO_ACTION_BUBBLE_CANVAS.fontSize}px`,
      ).toBeDefined();
      const capHeightPx =
        heroHeightPx * (measuredFlatCapPx! / HERO_ACTION_BUBBLE_CANVAS.height);
      expect(
        capHeightPx,
        `${vp.windowLabel}: Hero badge measured flat-cap height is ${capHeightPx.toFixed(2)}px (need >= 9px)`,
      ).toBeGreaterThanOrEqual(9);

      // 2. Project all 5 board cards (including River) and both Hero hole cards from real geometry
      const boardRects = boardHolders.map((holder, idx) => ({
        label: `BoardCard-${idx}`,
        rect: projectObjectGeometry(holder, camera, vp.canvasWidth, vp.canvasHeight),
      }));
      const heroCardRects = heroCardsGroup!.children.map((card, idx) => ({
        label: `HeroCard-${idx}`,
        rect: projectObjectGeometry(card, camera, vp.canvasWidth, vp.canvasHeight),
      }));

      // 3. Project pot pile, call pile, Hero's bet pile, and Hero's personal chip stack
      const chipRects = [
        {
          label: 'PotPile',
          rect: projectWorldBox(
            TABLETOP_METRICS.potPos.x,
            POT_PILE_HALF_EXTENTS.y,
            TABLETOP_METRICS.potPos.z,
            POT_PILE_HALF_EXTENTS,
            camera,
            vp.canvasWidth,
            vp.canvasHeight,
          ),
        },
        {
          label: 'CallPile',
          rect: projectWorldBox(
            TABLETOP_METRICS.callPos.x,
            CALL_PILE_HALF_EXTENTS.y,
            TABLETOP_METRICS.callPos.z,
            CALL_PILE_HALF_EXTENTS,
            camera,
            vp.canvasWidth,
            vp.canvasHeight,
          ),
        },
        {
          label: 'HeroBetPile',
          rect: projectWorldBox(
            SEAT_LAYOUTS.hero.betPos[0],
            HERO_BET_HALF_EXTENTS.y,
            SEAT_LAYOUTS.hero.betPos[1],
            HERO_BET_HALF_EXTENTS,
            camera,
            vp.canvasWidth,
            vp.canvasHeight,
          ),
        },
        {
          label: 'HeroStackPile',
          rect: projectBox3Corners(heroStackMaxBox, camera, vp.canvasWidth, vp.canvasHeight),
        },
      ];

      // 4. Project Hero's real hands & forearms bounding-box corners
      const handRects = [
        {
          label: 'HeroArmLeft',
          rect: projectBox3Corners(heroArmLeftBox, camera, vp.canvasWidth, vp.canvasHeight),
        },
        {
          label: 'HeroArmRight',
          rect: projectBox3Corners(heroArmRightBox, camera, vp.canvasWidth, vp.canvasHeight),
        },
      ];

      // 5. Bottom HUD dock overlays ("Bài chung", "Bài Hero")
      const hudRects = [
        { label: 'HudBoardDock', rect: vp.hudBoardDock },
        { label: 'HudHeroDock', rect: vp.hudHeroDock },
      ];

      for (const obstacle of [
        ...boardRects,
        ...heroCardRects,
        ...chipRects,
        ...handRects,
        ...hudRects,
      ]) {
        const gap = rectGapPx(heroRect, obstacle.rect);
        expect(
          gap,
          `${vp.windowLabel} (${vp.canvasWidth}x${vp.canvasHeight}): Hero badge gap to ${obstacle.label} is ${gap.toFixed(1)}px (need >= ${MIN_CLEARANCE_PX}px)`,
        ).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);
      }

      // 6. Rival badges must not touch any board card slot or Hero's hole cards
      for (const { seatId, sprite } of rivalBubbles) {
        const rivalRect = projectSpriteBillboard(sprite, camera, vp.canvasWidth, vp.canvasHeight);
        for (const obstacle of [...boardRects, ...heroCardRects]) {
          const gap = rectGapPx(rivalRect, obstacle.rect);
          expect(
            gap,
            `${vp.windowLabel} (${vp.canvasWidth}x${vp.canvasHeight}): Rival ${seatId} badge gap to ${obstacle.label} is ${gap.toFixed(1)}px (need >= ${MIN_CLEARANCE_PX}px)`,
          ).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);
        }
      }
    }
  });

  it.each(CANVAS_VIEWPORTS)(
    'establishes Hero ownership over Nóng at $windowLabel ($canvasWidth×$canvasHeight)',
    async (vp) => {
      const three = await import('three');
      const { buildTabletop, createChipPile, SEAT_LAYOUTS } = await import(
        '../../../src/ui/drill3d/scene/buildTabletop'
      );
      const { buildCharacters } = await import(
        '../../../src/ui/drill3d/scene/buildCharacters'
      );
      const { CAMERA_PRESETS, computeAdaptiveFov } = await import(
        '../../../src/ui/drill3d/scene/sceneController'
      );

      const preset = CAMERA_PRESETS.decision;
      const aspect = vp.canvasWidth / vp.canvasHeight;
      const fov = computeAdaptiveFov(preset.baseFov, preset.minHFov, aspect);
      const camera = new three.PerspectiveCamera(fov, aspect, 0.1, 32);
      camera.position.set(preset.position[0], preset.position[1], preset.position[2]);
      camera.lookAt(preset.target[0], preset.target[1], preset.target[2]);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();

      const projectSpriteBillboard = (sprite: THREE.Sprite): ScreenRect => {
        const camRight = new three.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const camUp = new three.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        const center = sprite.getWorldPosition(new three.Vector3());
        const halfW = sprite.scale.x / 2;
        const halfH = sprite.scale.y / 2;
        const corners = [
          center.clone().addScaledVector(camRight, -halfW).addScaledVector(camUp, -halfH),
          center.clone().addScaledVector(camRight, halfW).addScaledVector(camUp, -halfH),
          center.clone().addScaledVector(camRight, halfW).addScaledVector(camUp, halfH),
          center.clone().addScaledVector(camRight, -halfW).addScaledVector(camUp, halfH),
        ];
        return rectFromPoints(
          corners.map((corner) => projectToScreen(corner, camera, vp.canvasWidth, vp.canvasHeight)),
        );
      };

      const projectObjectGeometry = (object: THREE.Object3D): ScreenRect => {
        const points: { readonly x: number; readonly y: number }[] = [];
        const vertex = new three.Vector3();
        object.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          const pos = mesh.geometry.attributes.position;
          if (!pos) return;
          for (let i = 0; i < pos.count; i += 1) {
            vertex.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            points.push(projectToScreen(vertex, camera, vp.canvasWidth, vp.canvasHeight));
          }
        });
        expect(points.length).toBeGreaterThan(0);
        return rectFromPoints(points);
      };

      const projectBox3Corners = (box: THREE.Box3): ScreenRect => {
        const points: { readonly x: number; readonly y: number }[] = [];
        for (const x of [box.min.x, box.max.x]) {
          for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {
              points.push(
                projectToScreen(new three.Vector3(x, y, z), camera, vp.canvasWidth, vp.canvasHeight),
              );
            }
          }
        }
        return rectFromPoints(points);
      };

      const spot = makeRiverLiveSpot();
      const rig = buildTabletop(spot);
      rig.root.updateMatrixWorld(true);
      const revealedRig = buildTabletop({
        ...spot,
        live: {
          ...spot.live!,
          seats: spot.live!.seats.map((s) =>
            s.id === 'nong' ? { ...s, revealedCards: ['A♦', 'K♠'] } : s,
          ),
        },
      });
      revealedRig.root.updateMatrixWorld(true);

      const heroBubble = rig.root.getObjectByName('SeatBubble-hero') as THREE.Sprite;
      expect(heroBubble).toBeDefined();
      const heroRect = projectSpriteBillboard(heroBubble);

      const heroCardsGroup = rig.root.getObjectByName('HeroCards')!;
      const heroCardsRect = projectObjectGeometry(heroCardsGroup);

      const characters = buildCharacters();
      characters.root.updateMatrixWorld(true);
      const heroArmRight = characters.root.getObjectByName('HeroArmRight')!;
      const heroRightHandRect = unionRects(
        ['HeroPalm', 'HeroFinger0', 'HeroFinger1', 'HeroFinger2', 'HeroFinger3', 'HeroThumb'].map(
          (name) => projectObjectGeometry(heroArmRight.getObjectByName(name)!),
        ),
      );

      const nongStack500 = createChipPile(initialDistribution(4).perPlayer, {
        maxPerColumn: SEAT_STACK_MAX_PER_COLUMN,
        scale: SEAT_STACK_SCALE,
      });
      nongStack500.position.set(SEAT_LAYOUTS.nong.stackPos[0], 0, SEAT_LAYOUTS.nong.stackPos[1]);
      nongStack500.updateMatrixWorld(true);
      const nongStack500Rect = projectBox3Corners(new three.Box3().setFromObject(nongStack500));

      const nongCardsDownRect = projectObjectGeometry(rig.root.getObjectByName('RivalCards-nong')!);
      const nongCardsRevealedRect = projectObjectGeometry(
        revealedRig.root.getObjectByName('RivalCards-nong')!,
      );
      const characterNong = characters.root.getObjectByName('CharacterNong')!;
      const nongHandLeftRect = projectObjectGeometry(
        characterNong.getObjectByName('RivalHandLeft')!,
      );
      const nongHandRightRect = projectObjectGeometry(
        characterNong.getObjectByName('RivalHandRight')!,
      );

      for (const nongObstacle of [
        { label: 'NongStack500', rect: nongStack500Rect },
        { label: 'NongCardsDown', rect: nongCardsDownRect },
        { label: 'NongCardsRevealed', rect: nongCardsRevealedRect },
      ]) {
        const edgeGap = rectGapPx(heroRect, nongObstacle.rect);
        expect(
          edgeGap,
          `${vp.windowLabel} (${vp.canvasWidth}x${vp.canvasHeight}): Hero badge edge gap to ${nongObstacle.label} is ${edgeGap.toFixed(1)}px (need >= ${MIN_NONG_EDGE_GAP_PX}px)`,
        ).toBeGreaterThanOrEqual(MIN_NONG_EDGE_GAP_PX);
      }

      const heroItems = [
        { label: 'HeroRightHand', dist: centerDistPx(heroRect, heroRightHandRect) },
        { label: 'HeroCards', dist: centerDistPx(heroRect, heroCardsRect) },
      ];
      const nongItems = [
        { label: 'NongStack500', dist: centerDistPx(heroRect, nongStack500Rect) },
        { label: 'NongCardsDown', dist: centerDistPx(heroRect, nongCardsDownRect) },
        { label: 'NongCardsRevealed', dist: centerDistPx(heroRect, nongCardsRevealedRect) },
        { label: 'NongHandLeft', dist: centerDistPx(heroRect, nongHandLeftRect) },
        { label: 'NongHandRight', dist: centerDistPx(heroRect, nongHandRightRect) },
      ];
      const nearestHero = heroItems.reduce((a, b) => (a.dist <= b.dist ? a : b));
      const nearestNong = nongItems.reduce((a, b) => (a.dist <= b.dist ? a : b));
      expect(
        nearestHero.dist,
        `${vp.windowLabel} (${vp.canvasWidth}x${vp.canvasHeight}): Hero badge centre is farther from nearest Hero item (${nearestHero.label}: ${nearestHero.dist.toFixed(1)}px) than nearest Nóng item (${nearestNong.label}: ${nearestNong.dist.toFixed(1)}px)`,
      ).toBeLessThan(nearestNong.dist);
    },
  );

  it('sizes Hero compact pills monotonically by measured text width with >= 95% horizontal scale and keeps rival pills unchanged', async () => {
    const {
      ACTION_BUBBLE_CANVAS,
      computeHeroActionBubbleLayout,
      HERO_ACTION_BUBBLE_CANVAS,
    } = await import('../../../src/ui/drill3d/scene/actionBubble');

    // Rival canvas dimensions stay unchanged (pixel-identical)
    expect(ACTION_BUBBLE_CANVAS).toEqual({
      width: 384,
      height: 112,
      fontSizeNormal: 64,
      fontSizeLong: 58,
    });

    // Measured Brave 700 65px widths ordered monotonically from Bet through Raise 500
    const samples: readonly { readonly label: string; readonly measuredWidth: number }[] = [
      { label: 'Bet', measuredWidth: 102.13 },
      { label: 'Fold', measuredWidth: 132.25 },
      { label: 'Bet 5', measuredWidth: 157.45 },
      { label: 'All-in', measuredWidth: 166.72 },
      { label: 'Check', measuredWidth: 182.4 },
      { label: 'Bet 50', measuredWidth: 194.84 },
      { label: 'Call 50', measuredWidth: 205.19 },
      { label: 'Bet 100', measuredWidth: 232.23 },
      { label: 'Bet 500', measuredWidth: 232.23 },
      { label: 'Call 100', measuredWidth: 242.58 },
      { label: 'Call 500', measuredWidth: 242.58 },
      { label: 'Raise 50', measuredWidth: 252.35 },
      { label: 'Raise 100', measuredWidth: 289.74 },
      { label: 'Raise 500', measuredWidth: 289.74 },
    ];

    let prevWidth = 0;
    let prevScale = 1;
    for (const sample of samples) {
      const layout = computeHeroActionBubbleLayout(sample.measuredWidth);
      expect(layout.canvasHeight).toBe(HERO_ACTION_BUBBLE_CANVAS.height);
      expect(layout.fontSize).toBe(HERO_ACTION_BUBBLE_CANVAS.fontSize);
      expect(layout.canvasWidth).toBeGreaterThanOrEqual(prevWidth);
      expect(layout.horizontalScale).toBeLessThanOrEqual(prevScale);
      expect(
        layout.horizontalScale,
        `${sample.label} horizontalScale ${layout.horizontalScale.toFixed(4)} fell below 0.95`,
      ).toBeGreaterThanOrEqual(0.95);
      if (sample.measuredWidth <= HERO_ACTION_BUBBLE_CANVAS.maxWidth - HERO_ACTION_BUBBLE_CANVAS.minHorizontalPadding) {
        expect(layout.horizontalScale).toBe(1);
      }
      prevWidth = layout.canvasWidth;
      prevScale = layout.horizontalScale;
    }
  });

  it('keeps RIVAL_COMPACT_BUBBLE_CANVAS border, shadow, and text geometry cleanly padded inside the canvas', async () => {
    const {
      COMPACT_DRAW_SPECS,
      computeRivalCompactBubbleLayout,
      RIVAL_COMPACT_BUBBLE_CANVAS,
    } = await import('../../../src/ui/drill3d/scene/actionBubble');

    const draw = COMPACT_DRAW_SPECS.rival;
    const halfStroke = draw.lineWidth / 2;

    // Outer border stroke stays strictly inside canvas bounds (>= 1px transparent edge margin on all 4 sides)
    expect(draw.bodyX - halfStroke).toBeGreaterThanOrEqual(1);
    expect(draw.bodyY - halfStroke).toBeGreaterThanOrEqual(1);
    expect(draw.bodyInsetW - draw.bodyX - halfStroke).toBeGreaterThanOrEqual(1);
    expect(draw.bodyY + draw.pillHeight + halfStroke).toBeLessThanOrEqual(
      RIVAL_COMPACT_BUBBLE_CANVAS.height - 1,
    );

    // Grounded drop shadow stays strictly inside canvas bounds
    expect(draw.shadowX).toBeGreaterThanOrEqual(1);
    expect(draw.shadowY).toBeGreaterThanOrEqual(1);
    expect(draw.shadowInsetW - draw.shadowX).toBeGreaterThanOrEqual(1);
    expect(draw.shadowY + draw.pillHeight).toBeLessThanOrEqual(
      RIVAL_COMPACT_BUBBLE_CANVAS.height - 1,
    );

    // Brave-measured 700 65px middle-baseline ink bounds (ascent = 30.08px, descent = 18.92px)
    // keep >= 3px visible inner background padding from both inner top and bottom pill borders
    const innerTop = draw.bodyY + halfStroke;
    const innerBottom = draw.bodyY + draw.pillHeight - halfStroke;
    const inkTop = draw.textY - 30.08;
    const inkBottom = draw.textY + 18.92;
    expect(inkTop - innerTop).toBeGreaterThanOrEqual(3);
    expect(innerBottom - inkBottom).toBeGreaterThanOrEqual(3);

    // Horizontal text box stays cleanly inside inner pill borders across short..longest labels
    const innerLeft = draw.bodyX + halfStroke;
    for (const measuredWidth of [132.25, 166.72, 182.4, 205.19, 289.74]) {
      const layout = computeRivalCompactBubbleLayout(measuredWidth);
      expect(layout.canvasHeight).toBe(RIVAL_COMPACT_BUBBLE_CANVAS.height);
      const innerRight = layout.canvasWidth - (draw.bodyInsetW - draw.bodyX) - halfStroke;
      const innerSpan = innerRight - innerLeft;
      expect(innerSpan - layout.textMaxWidth).toBeGreaterThanOrEqual(6);
    }
  });

  it.each([7, 10] as const)(
    'scales Hero badge at %i seats to stay >= 9 CSS px flat-cap at 320×700 while clearing all obstacles across viewports',
    async (seatCount) => {
      const three = await import('three');
      const { buildTabletop, createChipPile, TABLETOP_METRICS } = await import(
        '../../../src/ui/drill3d/scene/buildTabletop'
      );
      const { HERO_ACTION_BUBBLE_CANVAS } = await import(
        '../../../src/ui/drill3d/scene/actionBubble'
      );
      const { buildCharacters } = await import(
        '../../../src/ui/drill3d/scene/buildCharacters'
      );
      const { computeSeatLayouts } = await import('../../../src/ui/drill3d/scene/seatLayout');
      const { computeAdaptiveFov, computeCameraPreset } = await import(
        '../../../src/ui/drill3d/scene/sceneController'
      );

      const rivals = RIVAL_IDS.slice(0, seatCount - 1);
      const layouts = computeSeatLayouts(rivals);
      const dist = initialDistribution(seatCount).perPlayer;

      const seats: PublicTableSeat[] = [
        {
          id: 'hero',
          stackChips: dist,
          streetChips: makeChips({ 10: 5 }),
          status: 'active',
          lastAction: { type: 'raise', amount: 500 },
          isActor: false,
          isWinner: false,
          revealedCards: ['7♥', '10♥'],
        },
        ...rivals.map((id) => ({
          id,
          stackChips: dist,
          streetChips: makeChips({ 10: 5 }),
          status: 'active' as const,
          lastAction: { type: 'call' as const, amount: 50 },
          isActor: false,
          isWinner: false,
          revealedCards: null,
        })),
      ];

      const spot: SceneTableSnapshot = {
        pot: seatCount * 50,
        call: 0,
        heroCards: ['7♥', '10♥'],
        board: ['10♣', '3♥', '6♣', '2♥', 'Q♠'],
        live: {
          potChips: makeChips({ 5: 4, 10: seatCount * 5, 50: 2 }),
          handNumber: 1,
          timelineLength: 14,
          street: 'river',
          occupiedRivals: rivals,
          activeRival: null,
          activePlayerName: null,
          payoutTransfers: [],
          seats,
        },
      };

      const rig = buildTabletop(spot);
      rig.root.updateMatrixWorld(true);
      const heroBubble = rig.root.getObjectByName('SeatBubble-hero') as THREE.Sprite;
      expect(heroBubble).toBeDefined();

      const boardHolders = [0, 1, 2, 3, 4].map((idx) => rig.root.getObjectByName(`BoardCard-${idx}`)!);
      const heroCardsGroup = rig.root.getObjectByName('HeroCards')!;

      const heroStack = createChipPile(dist, {
        maxPerColumn: SEAT_STACK_MAX_PER_COLUMN,
        scale: layouts.hero.stackScale,
      });
      heroStack.position.set(layouts.hero.stackPos[0], 0, layouts.hero.stackPos[1]);
      heroStack.updateMatrixWorld(true);
      const heroStackBox = new three.Box3().setFromObject(heroStack);

      const characters = buildCharacters(rivals);
      characters.setSeatLayouts(rivals, layouts);
      characters.root.updateMatrixWorld(true);
      const heroArmLeftBox = new three.Box3().setFromObject(
        characters.root.getObjectByName('HeroArmLeft')!,
      );
      const heroArmRightBox = new three.Box3().setFromObject(
        characters.root.getObjectByName('HeroArmRight')!,
      );

      const projectSpriteBillboard = (
        sprite: THREE.Sprite,
        camera: THREE.PerspectiveCamera,
        width: number,
        height: number,
      ): ScreenRect => {
        const camRight = new three.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const camUp = new three.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        const center = sprite.getWorldPosition(new three.Vector3());
        const halfW = sprite.scale.x / 2;
        const halfH = sprite.scale.y / 2;
        return rectFromPoints(
          [
            center.clone().addScaledVector(camRight, -halfW).addScaledVector(camUp, -halfH),
            center.clone().addScaledVector(camRight, halfW).addScaledVector(camUp, -halfH),
            center.clone().addScaledVector(camRight, halfW).addScaledVector(camUp, halfH),
            center.clone().addScaledVector(camRight, -halfW).addScaledVector(camUp, halfH),
          ].map((c) => projectToScreen(c, camera, width, height)),
        );
      };

      const projectObjectGeometry = (
        object: THREE.Object3D,
        camera: THREE.PerspectiveCamera,
        width: number,
        height: number,
      ): ScreenRect => {
        const points: { readonly x: number; readonly y: number }[] = [];
        const vertex = new three.Vector3();
        const instanceMat = new three.Matrix4();
        object.traverse((child) => {
          const inst = child as THREE.InstancedMesh;
          if (inst.isInstancedMesh && inst.geometry?.attributes?.position) {
            const pos = inst.geometry.attributes.position;
            for (let m = 0; m < inst.count; m += 1) {
              inst.getMatrixAt(m, instanceMat);
              for (let i = 0; i < pos.count; i += 1) {
                vertex.fromBufferAttribute(pos, i).applyMatrix4(instanceMat).applyMatrix4(inst.matrixWorld);
                points.push(projectToScreen(vertex, camera, width, height));
              }
            }
            return;
          }
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
          const pos = mesh.geometry.attributes.position;
          for (let i = 0; i < pos.count; i += 1) {
            vertex.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            points.push(projectToScreen(vertex, camera, width, height));
          }
        });
        expect(points.length).toBeGreaterThan(0);
        return rectFromPoints(points);
      };

      const projectBox3Corners = (
        box: THREE.Box3,
        camera: THREE.PerspectiveCamera,
        width: number,
        height: number,
      ): ScreenRect => {
        const points: { readonly x: number; readonly y: number }[] = [];
        for (const x of [box.min.x, box.max.x]) {
          for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {
              points.push(projectToScreen(new three.Vector3(x, y, z), camera, width, height));
            }
          }
        }
        return rectFromPoints(points);
      };

      for (const vp of CANVAS_VIEWPORTS) {
        const preset = computeCameraPreset('decision', seatCount);
        const aspect = vp.canvasWidth / vp.canvasHeight;
        const fov = computeAdaptiveFov(preset.baseFov, preset.minHFov, aspect);
        const camera = new three.PerspectiveCamera(fov, aspect, 0.1, 32);
        camera.position.set(...preset.position);
        camera.lookAt(...preset.target);
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();

        const heroRect = projectSpriteBillboard(heroBubble, camera, vp.canvasWidth, vp.canvasHeight);

        const heroAnchors = ['HeroArmLeft', 'HeroArmRight'].map((arm) =>
          projectToScreen(
            characters.root.getObjectByName(arm)!.getObjectByName('HeroPalm')!
              .getWorldPosition(new three.Vector3()),
            camera,
            vp.canvasWidth,
            vp.canvasHeight,
          ),
        );
        const heroCenter = rectCenter(heroRect);
        const distanceToBadge = (point: typeof heroCenter) =>
          Math.hypot(point.x - heroCenter.x, point.y - heroCenter.y);
        const rivalDistances = characters.root.children
          .filter((figure) => figure.visible && figure.name !== 'HeroPresence')
          .flatMap((figure) => [
            rectCenter(projectObjectGeometry(figure.getObjectByName('RivalHeadPivot')!, camera, vp.canvasWidth, vp.canvasHeight)),
            projectToScreen(figure.getObjectByName('RivalChest')!.getWorldPosition(new three.Vector3()), camera, vp.canvasWidth, vp.canvasHeight),
          ])
          .map(distanceToBadge);
        expect(
          Math.min(...heroAnchors.map(distanceToBadge)),
          `${seatCount} seats ${vp.windowLabel}: Hero badge must stay nearer to Hero's hands`,
        ).toBeLessThan(Math.min(...rivalDistances));

        // Edge margins >= 4px
        expect(heroRect.minX, `${seatCount} seats ${vp.windowLabel} left`).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);
        expect(vp.canvasWidth - heroRect.maxX, `${seatCount} seats ${vp.windowLabel} right`).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);
        expect(heroRect.minY, `${seatCount} seats ${vp.windowLabel} top`).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);
        expect(vp.canvasHeight - heroRect.maxY, `${seatCount} seats ${vp.windowLabel} bottom`).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);

        // Measured flat-cap height >= 9 CSS px (especially at 320x700)
        const heroHeightPx = heroRect.maxY - heroRect.minY;
        const flatCapPx = heroHeightPx * (MEASURED_HERO_FLAT_CAP_PX[HERO_ACTION_BUBBLE_CANVAS.fontSize]! / HERO_ACTION_BUBBLE_CANVAS.height);
        expect(
          flatCapPx,
          `${seatCount} seats ${vp.windowLabel}: Hero badge flat-cap height is ${flatCapPx.toFixed(2)}px (need >= 9px)`,
        ).toBeGreaterThanOrEqual(9);

        // Obstacles: board, Hero cards, pot, Hero bet, Hero stack, Hero arms, HUD docks, all rival bubbles & bets
        const obstacles: { readonly label: string; readonly rect: ScreenRect }[] = [
          ...boardHolders.map((h, idx) => ({
            label: `BoardCard-${idx}`,
            rect: projectObjectGeometry(h, camera, vp.canvasWidth, vp.canvasHeight),
          })),
          ...heroCardsGroup.children.map((c, idx) => ({
            label: `HeroCard-${idx}`,
            rect: projectObjectGeometry(c, camera, vp.canvasWidth, vp.canvasHeight),
          })),
          {
            label: 'PotPile',
            rect: projectBox3Corners(
              new three.Box3(
                new three.Vector3(
                  TABLETOP_METRICS.potPos.x - POT_PILE_HALF_EXTENTS.x,
                  0,
                  TABLETOP_METRICS.potPos.z - POT_PILE_HALF_EXTENTS.z,
                ),
                new three.Vector3(
                  TABLETOP_METRICS.potPos.x + POT_PILE_HALF_EXTENTS.x,
                  CHIP_STACK_HEIGHT,
                  TABLETOP_METRICS.potPos.z + POT_PILE_HALF_EXTENTS.z,
                ),
              ),
              camera,
              vp.canvasWidth,
              vp.canvasHeight,
            ),
          },
          {
            label: 'HeroBetPile',
            rect: projectObjectGeometry(
              rig.root.getObjectByName('SeatBet-hero')!,
              camera,
              vp.canvasWidth,
              vp.canvasHeight,
            ),
          },
          {
            label: 'HeroStackPile',
            rect: projectBox3Corners(heroStackBox, camera, vp.canvasWidth, vp.canvasHeight),
          },
          {
            label: 'HeroArmLeft',
            rect: projectBox3Corners(heroArmLeftBox, camera, vp.canvasWidth, vp.canvasHeight),
          },
          {
            label: 'HeroArmRight',
            rect: projectBox3Corners(heroArmRightBox, camera, vp.canvasWidth, vp.canvasHeight),
          },
          { label: 'HudBoardDock', rect: vp.hudBoardDock },
          { label: 'HudHeroDock', rect: vp.hudHeroDock },
          ...rivals.map((id) => ({
            label: `RivalBubble-${id}`,
            rect: projectSpriteBillboard(
              rig.root.getObjectByName(`SeatBubble-${id}`) as THREE.Sprite,
              camera,
              vp.canvasWidth,
              vp.canvasHeight,
            ),
          })),
          ...rivals.flatMap((id) => [
            {
              label: `RivalCards-${id}`,
              rect: projectObjectGeometry(
                rig.root.getObjectByName(`RivalCards-${id}`)!,
                camera,
                vp.canvasWidth,
                vp.canvasHeight,
              ),
            },
            {
              label: `SeatBet-${id}`,
              rect: projectObjectGeometry(
                rig.root.getObjectByName(`SeatBet-${id}`)!,
                camera,
                vp.canvasWidth,
                vp.canvasHeight,
              ),
            },
            {
              label: `SeatStack-${id}`,
              rect: projectObjectGeometry(
                rig.root.getObjectByName(`SeatStack-${id}`)!,
                camera,
                vp.canvasWidth,
                vp.canvasHeight,
              ),
            },
          ]),
        ];

        for (const obstacle of obstacles) {
          const gap = rectGapPx(heroRect, obstacle.rect);
          expect(
            gap,
            `${seatCount} seats ${vp.windowLabel}: Hero badge gap to ${obstacle.label} is ${gap.toFixed(1)}px (need >= ${MIN_CLEARANCE_PX}px)`,
          ).toBeGreaterThanOrEqual(MIN_CLEARANCE_PX);
        }
      }
    },
  );
});
