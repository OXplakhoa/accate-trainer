import { RIVAL_IDS, type RivalId } from '../../../engine';
import type { TableSeatId } from '../../sandbox/types';
import type { SceneTableSnapshot } from '../contract';
import { computeCameraPreset } from './cameraPresets';

// Kept in sync with HERO_ACTION_BUBBLE_CANVAS (300x92) and RIVAL_COMPACT_BUBBLE_CANVAS (276x76)
// so seatLayout.ts stays pure and Three.js-free.
const HERO_BUBBLE_MAX_ASPECT = 300 / 92;
const RIVAL_COMPACT_BUBBLE_HEIGHT = 76;
const RIVAL_COMPACT_BUBBLE_FLAT_CAP_PX = 46;
const RIVAL_COMPACT_BUBBLE_MAX_ASPECT = 276 / RIVAL_COMPACT_BUBBLE_HEIGHT;
const TARGET_RIVAL_FLAT_CAP_AT_320 = 9.22;
const MOBILE_SQUARE_CANVAS_PX = 306;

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
 * rival badge projects to a uniform ~9.22 CSS px flat-cap height at 320x700 (306x306 canvas)
 * regardless of depth from the decision camera, avoiding oversized foreground pills.
 * Uses the shared `computeCameraPreset('decision', seatCount)` helper.
 */
function computeRivalBubbleScaleY(
  pos: readonly [number, number, number],
  seatCount: number,
): number {
  const preset = computeCameraPreset('decision', seatCount);
  const [camX, camY, camZ] = preset.position;
  const [targetX, targetY, targetZ] = preset.target;
  const fx = targetX - camX;
  const fy = targetY - camY;
  const fz = targetZ - camZ;
  const fLen = Math.hypot(fx, fy, fz);
  const depth = ((pos[0] - camX) * fx + (pos[1] - camY) * fy + (pos[2] - camZ) * fz) / fLen;
  // On the 320x700 square canvas (aspect 1.0), vertical FOV equals max(baseFov, minHFov).
  const fovDeg = seatCount > 4 ? Math.max(preset.baseFov, preset.minHFov) : preset.baseFov;
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  const targetSpritePx =
    TARGET_RIVAL_FLAT_CAP_AT_320 / (RIVAL_COMPACT_BUBBLE_FLAT_CAP_PX / RIVAL_COMPACT_BUBBLE_HEIGHT);
  return (targetSpritePx / MOBILE_SQUARE_CANVAS_PX) * 2 * depth * tanHalf;
}

/**
 * Named per-seat-count rival badge anchor tables for 5–10 seat tables (4–9 rivals).
 *
 * Placement strategy:
 * - Back-arc rivals sit in two tight staggered rows directly above their own posed heads
 *   (y = 1.08..1.92), keeping 0% overlap with every seat's hole cards, bet stack, and personal
 *   stack while staying clear of rival faces, top HUD, and neighbouring badges (>= 2 px).
 * - Near flank rivals (left idx=0; and right idx=last at 8–10 seats) sit outside the wooden rail
 *   over their own torso/chair back (y = -0.50..0.12, rx >= 2.62), completely off the felt so
 *   hole cards, bet piles, and personal stacks remain 100% unobstructed and every badge stays
 *   nearest to its own rival.
 */
const RIVAL_BUBBLE_TIERS_BY_COUNT: Readonly<Record<number, readonly BubbleTier[]>> = {
  // 5 seats (4 rivals)
  4: [
    { y: -0.22, rx: 2.7, rz: 2.1 },
    { y: 1.14, rx: 2.67, rz: 1.9, dPhi: -0.018 },
    { y: 1.44, rx: 2.21, rz: 1.38, dPhi: 0.24 },
    { y: 1.08, rx: 2.8, rz: 1.91, dPhi: 0.004 },
  ],
  // 6 seats (5 rivals)
  5: [
    { y: -0.24, rx: 2.72, rz: 1.7, dPhi: 0.06 },
    { y: 1.34, rx: 2.38, rz: 1.53, dPhi: 0.021 },
    { y: 1.26, rx: 2.78, rz: 1.71, dPhi: 0.021 },
    { y: 1.48, rx: 2.62, rz: 1.82 },
    { y: 1.26, rx: 2.34, rz: 1.92, dPhi: 0.065 },
  ],
  // 7 seats (6 rivals — all above head)
  6: [
    { y: 1.36, rx: 2.34, rz: 1.92, dPhi: 0.015 },
    { y: 1.52, rx: 2.42, rz: 1.92, dPhi: -0.08 },
    { y: 1.39, rx: 2.15, rz: 1.38 },
    { y: 1.17, rx: 2.66, rz: 1.86, dPhi: 0.12 },
    { y: 1.7, rx: 2.34, rz: 1.77 },
    { y: 1.32, rx: 2.48, rz: 1.78, dPhi: -0.08 },
  ],
  // 8 seats (7 rivals — flanks outside rail over chair/torso, 5 back-arc seats above head)
  7: [
    { y: -0.21, rx: 2.62, rz: 1.87, dPhi: -0.02 },
    { y: 1.26, rx: 2.33, rz: 1.92 },
    { y: 1.62, rx: 2.5, rz: 1.52, dPhi: -0.105 },
    { y: 1.36, rx: 2.6, rz: 1.45, dPhi: 0.015 },
    { y: 1.78, rx: 2.5, rz: 1.61, dPhi: 0.16 },
    { y: 1.33, rx: 2.36, rz: 1.65 },
    { y: 0.12, rx: 2.68, rz: 1.77, dPhi: -0.02 },
  ],
  // 9 seats (8 rivals — flanks outside rail over chair/torso, 6 back-arc seats above head)
  8: [
    { y: -0.2, rx: 2.62, rz: 1.9, dPhi: -0.015 },
    { y: 1.46, rx: 2.24, rz: 1.98, dPhi: -0.06 },
    { y: 1.76, rx: 2.15, rz: 1.56, dPhi: -0.045 },
    { y: 1.15, rx: 2.76, rz: 1.8, dPhi: -0.035 },
    { y: 1.68, rx: 2.15, rz: 1.4, dPhi: 0.21 },
    { y: 1.19, rx: 2.37, rz: 1.65, dPhi: 0.168 },
    { y: 1.82, rx: 2.45, rz: 1.55, dPhi: -0.06 },
    { y: -0.5, rx: 2.65, rz: 1.95, dPhi: 0.24 },
  ],
  // 10 seats (9 rivals — flanks outside rail over chair/torso, 7 back-arc seats above head)
  9: [
    { y: 0.02, rx: 2.62, rz: 1.87, dPhi: -0.16 },
    { y: 1.45, rx: 2.48, rz: 1.98, dPhi: 0.095 },
    { y: 1.8, rx: 2.21, rz: 1.84, dPhi: -0.01 },
    { y: 1.14, rx: 2.68, rz: 1.98, dPhi: 0.02 },
    { y: 1.76, rx: 2.73, rz: 1.38, dPhi: -0.08 },
    { y: 1.17, rx: 2.8, rz: 1.85, dPhi: 0.105 },
    { y: 1.92, rx: 2.55, rz: 1.66, dPhi: -0.04 },
    { y: 1.44, rx: 2.62, rz: 1.94, dPhi: 0.09 },
    { y: -0.42, rx: 2.69, rz: 1.89, dPhi: 0.22 },
  ],
};

function getBubbleTier(rivalCount: number, idx: number): BubbleTier {
  const clamped = Math.min(9, Math.max(4, rivalCount));
  const tiers = RIVAL_BUBBLE_TIERS_BY_COUNT[clamped] ?? RIVAL_BUBBLE_TIERS_BY_COUNT[9]!;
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
    const bubbleY = computeRivalBubbleScaleY(bubblePos, seatCount);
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
