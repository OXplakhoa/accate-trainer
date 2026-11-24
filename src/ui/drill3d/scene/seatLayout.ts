import { RIVAL_IDS, type RivalId } from '../../../engine';
import type { TableSeatId } from '../../sandbox/types';
import type { SceneTableSnapshot } from '../contract';

// Kept in sync with HERO_ACTION_BUBBLE_CANVAS (300x92) and RIVAL_COMPACT_BUBBLE_CANVAS (276x76)
// so seatLayout.ts stays pure and Three.js-free.
const HERO_BUBBLE_MAX_ASPECT = 300 / 92;
const RIVAL_COMPACT_BUBBLE_HEIGHT = 76;
const RIVAL_COMPACT_BUBBLE_FLAT_CAP_PX = 46;
const RIVAL_COMPACT_BUBBLE_MAX_ASPECT = 276 / RIVAL_COMPACT_BUBBLE_HEIGHT;
const TARGET_RIVAL_FLAT_CAP_AT_320 = 9.22;

export interface SeatLayout {
  readonly id: TableSeatId;
  /** Clockwise seat order from Hero (0 = Hero, 1..N = rivals). */
  readonly seatOrderIndex: number;
  /** Parametric angle around the oval (radians; 0 = top-center, negative = left, positive = right, PI = Hero). */
  readonly angle: number;
  /** Seated character world position outside the wooden rail. */
  readonly characterPos: readonly [number, number, number];
  /** Seated character Y rotation facing inward toward the table. */
  readonly characterRotY: number;
  /** Parlor chair world position slightly behind the character. */
  readonly chairPos: readonly [number, number, number];
  /** Parlor chair Y rotation matching the character. */
  readonly chairRotY: number;
  /** Hole cards resting position on the felt. */
  readonly cardPos: readonly [number, number, number];
  readonly cardRotY: number;
  /** Folded/mucked card resting position on the felt. */
  readonly muckPos: readonly [number, number, number];
  /** Card deal animation origin in front of this seat when it holds the dealer button. */
  readonly dealOrigin: readonly [number, number, number];
  /** Personal chip stack position on the felt. */
  readonly stackPos: readonly [number, number];
  /** Current-street bet chip stack position on the felt. */
  readonly betPos: readonly [number, number];
  /** Scale factor for personal chip stacks (shrinks gracefully at crowded tables). */
  readonly stackScale: number;
  /** Scale factor for street bet stacks (shrinks gracefully at crowded tables). */
  readonly betScale: number;
  /** Active-turn / winner highlight ring center on the felt. */
  readonly actorRingPos: readonly [number, number];
  readonly actorRingScale: readonly [number, number];
  /** 3D billboard action bubble center in world space. */
  readonly bubblePos: readonly [number, number, number];
  readonly bubbleScale: { readonly x: number; readonly y: number };
  /** True when the seat uses the compact variable-width pill canvas (Hero always; rivals at > 4 seats). */
  readonly compactBubble: boolean;
}

export type SeatLayoutMap = { readonly hero: SeatLayout } & Readonly<Partial<Record<RivalId, SeatLayout>>>;

export const ACTION_BUBBLE_SCALE = { x: 1.28, y: 0.37 } as const;

const HERO_ACTION_BUBBLE_SCALE_Y = 0.246;
export const HERO_ACTION_BUBBLE_SCALE = {
  x: HERO_ACTION_BUBBLE_SCALE_Y * HERO_BUBBLE_MAX_ASPECT,
  y: HERO_ACTION_BUBBLE_SCALE_Y,
} as const;

export function computeCompactBubbleScale(
  targetHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  fallback: { readonly x: number; readonly y: number },
): { readonly x: number; readonly y: number } {
  if (canvasWidth > 0 && canvasHeight > 0 && targetHeight > 0) {
    return {
      x: targetHeight * (canvasWidth / canvasHeight),
      y: targetHeight,
    };
  }
  return fallback;
}

export function computeHeroBubbleScale(
  canvasWidth: number,
  canvasHeight: number,
): { readonly x: number; readonly y: number } {
  return computeCompactBubbleScale(
    HERO_ACTION_BUBBLE_SCALE_Y,
    canvasWidth,
    canvasHeight,
    HERO_ACTION_BUBBLE_SCALE,
  );
}

export const HERO_CARD_Y = 0.085;
export const HERO_FOLD_OFFSET = { x: 0, y: -0.062, z: -0.22 } as const;

/** Hero stays front and centre with badge2 coordinates unchanged. */
export const HERO_SEAT_LAYOUT: SeatLayout = {
  id: 'hero',
  seatOrderIndex: 0,
  angle: Math.PI,
  characterPos: [0.0, 0.0, 1.8],
  characterRotY: Math.PI,
  chairPos: [0.0, 0.0, 1.84],
  chairRotY: Math.PI,
  cardPos: [0.0, HERO_CARD_Y, 0.96],
  cardRotY: 0.0,
  muckPos: [0.0, HERO_CARD_Y + HERO_FOLD_OFFSET.y, 0.96 + HERO_FOLD_OFFSET.z],
  dealOrigin: [0.0, 0.06, 0.62],
  stackPos: [-0.94, 0.76],
  betPos: [0.38, 0.56],
  stackScale: 0.76,
  betScale: 0.88,
  actorRingPos: [0.0, 0.92],
  actorRingScale: [1.62, 0.92],
  bubblePos: [1.32, 0.04, 0.78],
  bubbleScale: HERO_ACTION_BUBBLE_SCALE,
  compactBubble: true,
};

/** Exact 3-rival templates preserving the original 4-seat Drill and Live layout. */
const FOUR_SEAT_RIVAL_SLOTS: readonly Omit<SeatLayout, 'id' | 'seatOrderIndex'>[] = [
  // Left-far (Cá slot)
  {
    angle: -0.92,
    characterPos: [-1.82, 0.0, -1.14],
    characterRotY: 0.92,
    chairPos: [-1.84, 0.0, -1.16],
    chairRotY: 0.92,
    cardPos: [-1.28, 0.005, -0.68],
    cardRotY: 0.92,
    muckPos: [-1.14, 0.005, -0.52],
    dealOrigin: [-1.02, 0.06, -0.44],
    stackPos: [-1.54, -0.22],
    betPos: [-1.14, 0.08],
    stackScale: 0.76,
    betScale: 0.88,
    actorRingPos: [-1.28, -0.68],
    actorRingScale: [1.18, 0.88],
    bubblePos: [-1.24, 0.48, -0.62],
    bubbleScale: ACTION_BUBBLE_SCALE,
    compactBubble: false,
  },
  // Center-far (Cáo slot)
  {
    angle: 0.0,
    characterPos: [0.0, 0.0, -1.72],
    characterRotY: 0.0,
    chairPos: [0.0, 0.0, -1.76],
    chairRotY: 0.0,
    cardPos: [0.0, 0.005, -0.96],
    cardRotY: 0.0,
    muckPos: [0.0, 0.005, -0.76],
    dealOrigin: [0.0, 0.06, -0.72],
    stackPos: [0.58, -0.94],
    betPos: [-0.46, -0.78],
    stackScale: 0.76,
    betScale: 0.88,
    actorRingPos: [0.0, -0.96],
    actorRingScale: [1.18, 0.88],
    bubblePos: [0.0, 0.5, -0.9],
    bubbleScale: ACTION_BUBBLE_SCALE,
    compactBubble: false,
  },
  // Right-far (Nóng slot)
  {
    angle: 0.92,
    characterPos: [1.82, 0.0, -1.14],
    characterRotY: -0.92,
    chairPos: [1.84, 0.0, -1.16],
    chairRotY: -0.92,
    cardPos: [1.28, 0.005, -0.68],
    cardRotY: -0.92,
    muckPos: [1.14, 0.005, -0.52],
    dealOrigin: [1.02, 0.06, -0.44],
    stackPos: [1.54, -0.22],
    betPos: [1.14, 0.08],
    stackScale: 0.76,
    betScale: 0.88,
    actorRingPos: [1.28, -0.68],
    actorRingScale: [1.18, 0.88],
    bubblePos: [1.24, 0.48, -0.62],
    bubbleScale: ACTION_BUBBLE_SCALE,
    compactBubble: false,
  },
];

const CHAR_RX = 2.5;
const CHAR_RZ = 1.72;
const CARD_RX = 1.66;
const CARD_RZ = 0.99;
const MUCK_RX = 1.5;
const MUCK_RZ = 0.89;
const DEAL_RX = 1.38;
const DEAL_RZ = 0.82;
const BET_RX = 1.7;
const BET_RZ = 0.98;
const STACK_RX = 1.72;
const STACK_RZ = 1.03;

/**
 * Samples N symmetric oval angles in [-maxAngle, +maxAngle], blending parametric angle
 * with arc-length spacing so both far-top seats and flank seats keep comfortable spacing.
 */
function sampleOvalAngles(
  count: number,
  maxAngle: number,
  rx: number,
  rz: number,
  arcBlend = 0.34,
): readonly number[] {
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [0];
  }
  const samples = 400;
  const cum: number[] = [0];
  let prevX = rx * Math.sin(-maxAngle);
  let prevZ = -rz * Math.cos(-maxAngle);
  for (let i = 1; i <= samples; i += 1) {
    const phi = -maxAngle + (2 * maxAngle * i) / samples;
    const x = rx * Math.sin(phi);
    const z = -rz * Math.cos(phi);
    cum.push(cum[i - 1]! + Math.hypot(x - prevX, z - prevZ));
    prevX = x;
    prevZ = z;
  }
  const totalLen = cum[samples]!;
  const out: number[] = [];
  for (let k = 0; k < count; k += 1) {
    const u = k / (count - 1);
    const paramPhi = -maxAngle + 2 * maxAngle * u;
    const targetLen = totalLen * u;
    let lo = 0;
    let hi = samples;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid]! < targetLen) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    const arcPhi = -maxAngle + (2 * maxAngle * lo) / samples;
    out.push(paramPhi * (1 - arcBlend) + arcPhi * arcBlend);
  }
  return out;
}

interface BubbleTier {
  readonly y: number;
  readonly rx: number;
  readonly rz: number;
  readonly dPhi?: number;
}

/**
 * Distance-normalized world sprite height for 5–10 seat compact rival badges so every
 * rival badge projects to a uniform ~9.22 CSS px flat-cap height at 320x700 (aspect 1.0)
 * regardless of depth from the decision camera, avoiding oversized foreground pills.
 * Pure math matching `computeCameraPreset('decision', seatCount)` in sceneController.ts.
 */
function computeRivalBubbleScaleY(
  pos: readonly [number, number, number],
  seatCount: number,
  u: number,
): number {
  const pullback = 1 + 0.27 * u;
  const basePosX = -0.88;
  const basePosY = 2.22;
  const basePosZ = 3.48;
  const baseTargetX = -0.14;
  const baseTargetY = 0.12;
  const baseTargetZ = -0.18;
  const dx = basePosX - baseTargetX;
  const dy = basePosY - baseTargetY;
  const dz = basePosZ - baseTargetZ;
  const targetX = baseTargetX * (1 - 0.85 * u);
  const targetY = baseTargetY + 0.06 * u;
  const targetZ = baseTargetZ - 0.05 * u;
  const camX = targetX + dx * pullback * (1 - 0.38 * u);
  const camY = targetY + dy * (1 + 0.25 * u);
  const camZ = targetZ + dz * pullback;
  const fx = targetX - camX;
  const fy = targetY - camY;
  const fz = targetZ - camZ;
  const fLen = Math.hypot(fx, fy, fz);
  const depth = ((pos[0] - camX) * fx + (pos[1] - camY) * fy + (pos[2] - camZ) * fz) / fLen;
  const minHFov = 58 + 16.0 * u;
  const baseFov = 38 + 5.2 * u;
  const fovDeg = seatCount > 4 ? Math.max(baseFov, minHFov) : baseFov;
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  const targetSpritePx =
    TARGET_RIVAL_FLAT_CAP_AT_320 / (RIVAL_COMPACT_BUBBLE_FLAT_CAP_PX / RIVAL_COMPACT_BUBBLE_HEIGHT);
  return (targetSpritePx / 306) * 2 * depth * tanHalf;
}

/**
 * Head-clear staggered bubble heights & oval radii for 5–10 seat tables:
 * places every rival badge either cleanly above the posed rival heads or below the chin
 * over the chest/rail, keeping face visibility intact (<= 10% head coverage across all
 * figure types and streets), >= 2 CSS px badge-pair clearance for max-width labels,
 * clear of board/pot/Hero/HUD, and strictly inside the outer rail footprint.
 */
function getBubbleTier(rivalCount: number, idx: number): BubbleTier {
  if (rivalCount <= 4) {
    const tiers: readonly BubbleTier[] = [
      { y: 0.22, rx: 2.04, rz: 1.14 },
      { y: 1.32, rx: 2.24, rz: 1.21, dPhi: -0.16 },
      { y: 0.28, rx: 1.84, rz: 1.14 },
      { y: 1.48, rx: 2.12, rz: 1.32 },
    ];
    return tiers[idx] ?? tiers[0]!;
  }
  if (rivalCount === 5) {
    const tiers: readonly BubbleTier[] = [
      { y: 0.2, rx: 2.2, rz: 1.14 },
      { y: 1.36, rx: 1.94, rz: 1.36, dPhi: 0.036 },
      { y: 0.28, rx: 1.86, rz: 1.14 },
      { y: 1.57, rx: 2.18, rz: 1.46, dPhi: 0.056 },
      { y: 1.33, rx: 2.24, rz: 1.45, dPhi: 0.1 },
    ];
    return tiers[idx] ?? tiers[0]!;
  }
  if (rivalCount === 6) {
    const tiers: readonly BubbleTier[] = [
      { y: 0.16, rx: 2.22, rz: 0.98 },
      { y: 1.46, rx: 2.12, rz: 1.36 },
      { y: 0.26, rx: 1.84, rz: 1.14 },
      { y: 1.35, rx: 2.24, rz: 1.24, dPhi: 0.014 },
      { y: 1.78, rx: 2.2, rz: 1.24, dPhi: -0.112 },
      { y: 1.48, rx: 2.2, rz: 1.44, dPhi: -0.056 },
    ];
    return tiers[idx] ?? tiers[0]!;
  }
  if (rivalCount === 7) {
    const tiers: readonly BubbleTier[] = [
      { y: 0.14, rx: 2.18, rz: 1.14, dPhi: -0.076 },
      { y: 1.58, rx: 2.14, rz: 1.36 },
      { y: 0.24, rx: 1.76, rz: 1.26, dPhi: -0.028 },
      { y: 1.48, rx: 2.14, rz: 1.38 },
      { y: 0.24, rx: 1.84, rz: 1.14 },
      { y: 1.86, rx: 2.16, rz: 1.4 },
      { y: 1.56, rx: 2.1, rz: 1.24 },
    ];
    return tiers[idx] ?? tiers[0]!;
  }
  if (rivalCount === 8) {
    const tiers: readonly BubbleTier[] = [
      { y: 0.12, rx: 2.18, rz: 1.46, dPhi: -0.08 },
      { y: 1.52, rx: 2.24, rz: 1.04, dPhi: -0.112 },
      { y: 1.78, rx: 2.12, rz: 1.22, dPhi: -0.012 },
      { y: 0.24, rx: 2.0, rz: 1.03 },
      { y: 1.5, rx: 2.14, rz: 1.38 },
      { y: 0.28, rx: 1.84, rz: 1.04 },
      { y: 1.88, rx: 2.16, rz: 1.4, dPhi: -0.004 },
      { y: 1.66, rx: 2.18, rz: 1.32, dPhi: 0.128 },
    ];
    return tiers[idx] ?? tiers[0]!;
  }
  const tiers: readonly BubbleTier[] = [
    { y: 0.08, rx: 2.18, rz: 1.4, dPhi: -0.096 },
    { y: 1.58, rx: 2.24, rz: 1.46, dPhi: 0.004 },
    { y: 1.86, rx: 2.08, rz: 1.36 },
    { y: 0.24, rx: 1.72, rz: 1.15, dPhi: 0.06 },
    { y: 1.48, rx: 2.14, rz: 1.38 },
    { y: 0.2, rx: 2.09, rz: 1.04, dPhi: 0.136 },
    { y: 2.15, rx: 1.6, rz: 0.98, dPhi: 0.148 },
    { y: 1.38, rx: 2.24, rz: 0.96, dPhi: 0.16 },
    { y: 1.9, rx: 1.71, rz: 1.23 },
  ];
  return tiers[idx] ?? tiers[0]!;
}

/**
 * Pure seat-layout generator for 4–10 player tables (plus 1–3 player edge cases).
 *
 * - Hero stays front and centre with exact badge2 coordinates.
 * - Rivals are placed clockwise from Hero around the far arc of the oval felt/rail.
 * - Exactly 3 rivals (4 seats) reproduces the hand-tuned 4-seat layout identically.
 */
export function computeSeatLayouts(rivalIdsInTableOrder: readonly RivalId[]): SeatLayoutMap {
  const uniqueRivals: RivalId[] = [];
  const seen = new Set<RivalId>();
  for (const id of rivalIdsInTableOrder) {
    if (!seen.has(id)) {
      seen.add(id);
      uniqueRivals.push(id);
    }
  }

  const result: Partial<Record<RivalId, SeatLayout>> & { hero: SeatLayout } = {
    hero: HERO_SEAT_LAYOUT,
  };

  const rivalCount = uniqueRivals.length;
  if (rivalCount === 0) {
    return result;
  }

  // Exact 4-seat layout (3 rivals): preserves Drill & 4-seat Live layout identically
  if (rivalCount === 3) {
    for (let i = 0; i < 3; i += 1) {
      const rivalId = uniqueRivals[i]!;
      const slot = FOUR_SEAT_RIVAL_SLOTS[i]!;
      result[rivalId] = {
        ...slot,
        id: rivalId,
        seatOrderIndex: i + 1,
      };
    }
    return result;
  }

  // 1 or 2 rivals (e.g. after bustouts): reuse the exact center / left+right 4-seat slots
  if (rivalCount === 1) {
    const rivalId = uniqueRivals[0]!;
    result[rivalId] = {
      ...FOUR_SEAT_RIVAL_SLOTS[1]!,
      id: rivalId,
      seatOrderIndex: 1,
    };
    return result;
  }
  if (rivalCount === 2) {
    result[uniqueRivals[0]!] = {
      ...FOUR_SEAT_RIVAL_SLOTS[0]!,
      id: uniqueRivals[0]!,
      seatOrderIndex: 1,
    };
    result[uniqueRivals[1]!] = {
      ...FOUR_SEAT_RIVAL_SLOTS[2]!,
      id: uniqueRivals[1]!,
      seatOrderIndex: 2,
    };
    return result;
  }

  // General 5–10 seat parametric oval layout (4–9 rivals)
  const seatCount = rivalCount + 1;
  const t = Math.min(1, Math.max(0, (seatCount - 4) / 6));
  const u = Math.pow(t, 0.52);
  const maxAngle = 0.92 + 0.92 * t;
  const angles = sampleOvalAngles(rivalCount, maxAngle, CHAR_RX, CHAR_RZ, 0.34);

  // Compensate Hero badge world scale & position for the pulled-back multi-seat camera
  // so flat-cap stays >= 9 CSS px at 320x700 while keeping >= 4px clearance from HeroArmRight, BoardCard-4 & HUD.
  // (4-seat layout returns HERO_SEAT_LAYOUT untouched above.)
  const heroBubbleY = HERO_ACTION_BUBBLE_SCALE_Y * (1 + 0.72 * u);
  result.hero = {
    ...HERO_SEAT_LAYOUT,
    bubblePos: [
      HERO_SEAT_LAYOUT.bubblePos[0] + 0.3 * u,
      HERO_SEAT_LAYOUT.bubblePos[1] + 0.17 * u,
      HERO_SEAT_LAYOUT.bubblePos[2] - 0.05 * u,
    ],
    bubbleScale: {
      x: heroBubbleY * HERO_BUBBLE_MAX_ASPECT,
      y: heroBubbleY,
    },
  };

  const stackScale = seatCount <= 6 ? 0.54 : seatCount <= 8 ? 0.48 : 0.44;
  const betScale = seatCount <= 6 ? 0.58 : seatCount <= 8 ? 0.52 : 0.48;
  const ringFactor = seatCount <= 6 ? 0.92 : seatCount <= 8 ? 0.84 : 0.76;

  for (let i = 0; i < rivalCount; i += 1) {
    const rivalId = uniqueRivals[i]!;
    const phi = angles[i]!;
    const s = Math.sin(phi);
    const c = Math.cos(phi);

    // Character sits ~0.22 units outside the outer rail, facing inward toward table center
    const charX = CHAR_RX * s;
    const charZ = -CHAR_RZ * c;
    const rotY = Math.atan2(-s * 2.15, c * 1.72);
    const fwdX = Math.sin(rotY);
    const fwdZ = Math.cos(rotY);

    const chairPos: readonly [number, number, number] = [charX - fwdX * 0.04, 0.0, charZ - fwdZ * 0.04];
    const cardPos: readonly [number, number, number] = [CARD_RX * s, 0.005, -CARD_RZ * c];
    const muckPos: readonly [number, number, number] = [MUCK_RX * s, 0.005, -MUCK_RZ * c];
    const dealOrigin: readonly [number, number, number] = [DEAL_RX * s, 0.06, -DEAL_RZ * c];

    const stackAngle = phi + (s < -0.1 ? 0.14 : s > 0.1 ? -0.14 : 0.18);
    const stackPos: readonly [number, number] = [
      STACK_RX * Math.sin(stackAngle),
      -STACK_RZ * Math.cos(stackAngle),
    ];

    const betAngle = phi + (s < -0.1 ? -0.07 : s > 0.1 ? 0.07 : -0.1);
    const betPos: readonly [number, number] = [
      BET_RX * Math.sin(betAngle),
      -BET_RZ * Math.cos(betAngle),
    ];

    const tier = getBubbleTier(rivalCount, i);
    const bubblePhi = phi + (tier.dPhi ?? 0);
    const bubblePos: readonly [number, number, number] = [
      tier.rx * Math.sin(bubblePhi),
      tier.y,
      -tier.rz * Math.cos(bubblePhi),
    ];
    const bubbleY = computeRivalBubbleScaleY(bubblePos, seatCount, u);
    const defaultCompactWidth = bubbleY * RIVAL_COMPACT_BUBBLE_MAX_ASPECT;

    result[rivalId] = {
      id: rivalId,
      seatOrderIndex: i + 1,
      angle: phi,
      characterPos: [charX, 0.0, charZ],
      characterRotY: rotY,
      chairPos,
      chairRotY: rotY,
      cardPos,
      cardRotY: rotY,
      muckPos,
      dealOrigin,
      stackPos,
      betPos,
      stackScale,
      betScale,
      actorRingPos: [cardPos[0], cardPos[2]],
      actorRingScale: [1.18 * ringFactor, 0.88 * ringFactor],
      bubblePos,
      bubbleScale: { x: defaultCompactWidth, y: bubbleY },
      compactBubble: true,
    };
  }

  return result;
}

/** Exact 4-seat layout map (Hero + Cá, Cáo, Nóng). */
export const FOUR_SEAT_LAYOUTS = computeSeatLayouts(['ca', 'cao', 'nong']);

const TEN_SEAT_FALLBACK_LAYOUTS = computeSeatLayouts(RIVAL_IDS);

/**
 * Full fallback lookup table across all 10 TableSeatIds:
 * - Hero, Cá, Cáo, Nóng keep their exact 4-seat layouts (Drill / 4-seat backwards compatibility).
 * - The other 6 rivals carry valid 10-seat layouts so static lookups never return undefined.
 */
export const DEFAULT_SEAT_LAYOUTS: Readonly<Record<TableSeatId, SeatLayout>> = {
  hero: HERO_SEAT_LAYOUT,
  da: TEN_SEAT_FALLBACK_LAYOUTS.da!,
  ca: FOUR_SEAT_LAYOUTS.ca!,
  cao: FOUR_SEAT_LAYOUTS.cao!,
  soi: TEN_SEAT_FALLBACK_LAYOUTS.soi!,
  dien: TEN_SEAT_FALLBACK_LAYOUTS.dien!,
  'dai-gia': TEN_SEAT_FALLBACK_LAYOUTS['dai-gia']!,
  tho: TEN_SEAT_FALLBACK_LAYOUTS.tho!,
  bay: TEN_SEAT_FALLBACK_LAYOUTS.bay!,
  nong: FOUR_SEAT_LAYOUTS.nong!,
};

/**
 * Extracts seated rivals in clockwise table order starting immediately clockwise from Hero.
 * Falls back to `occupiedRivals` when `seats` is empty, and `['ca', 'cao', 'nong']` in Drill mode.
 */
export function getTableRivalOrder(spot: SceneTableSnapshot): readonly RivalId[] {
  const live = spot.live;
  if (!live) {
    return ['ca', 'cao', 'nong'];
  }
  if (live.seats.length > 0) {
    const heroIdx = live.seats.findIndex((s) => s.id === 'hero');
    const ordered =
      heroIdx >= 0
        ? [...live.seats.slice(heroIdx + 1), ...live.seats.slice(0, heroIdx)]
        : live.seats;
    const rivals: RivalId[] = [];
    for (const seat of ordered) {
      if (seat.id !== 'hero') {
        rivals.push(seat.id);
      }
    }
    return rivals;
  }
  return live.occupiedRivals;
}

export function getTableSeatCount(spot: SceneTableSnapshot): number {
  const live = spot.live;
  if (!live) {
    return 4;
  }
  if (live.seats.length > 0) {
    return live.seats.length;
  }
  return live.occupiedRivals.length + 1;
}
