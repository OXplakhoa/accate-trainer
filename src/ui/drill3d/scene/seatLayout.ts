import { RIVAL_IDS, type RivalId } from '../../../engine';
import type { TableSeatId } from '../../sandbox/types';
import type { SceneTableSnapshot } from '../contract';
import { computeCameraPreset } from './cameraPresets';
import { skin } from './skin';

// Kept in sync with HERO_ACTION_BUBBLE_CANVAS (300x92) and RIVAL_COMPACT_BUBBLE_CANVAS (272x74)
// so seatLayout.ts stays pure and Three.js-free.
const HERO_BUBBLE_CANVAS_HEIGHT = 92;
const HERO_BUBBLE_FLAT_CAP_PX = 46;
const HERO_BUBBLE_MAX_ASPECT = 300 / HERO_BUBBLE_CANVAS_HEIGHT;
const RIVAL_COMPACT_BUBBLE_HEIGHT = 74;
const RIVAL_COMPACT_BUBBLE_FLAT_CAP_PX = 46;
const RIVAL_COMPACT_BUBBLE_MAX_ASPECT = 272 / RIVAL_COMPACT_BUBBLE_HEIGHT;
const TARGET_HERO_FLAT_CAP_AT_320 = 9.08;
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
  /** Personal chip stack layout style ('tower' for Đại gia per §6 Decision 3; omitted for legacy byte-identity). */
  readonly stackStyle?: 'standard' | 'tower';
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
const CLAY_FOLD_OFFSET = { x: 0, y: -0.062, z: -0.4 } as const;
export const heroFoldOffset = () => (skin.clay ? CLAY_FOLD_OFFSET : HERO_FOLD_OFFSET);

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
/** Clay table: the bet stands clear of the river card, and a fold is pushed further out. */
const CLAY_HERO_SEAT_LAYOUT: SeatLayout = {
  ...HERO_SEAT_LAYOUT,
  betPos: [0.56, 0.42],
  muckPos: [0.0, HERO_CARD_Y + CLAY_FOLD_OFFSET.y, 0.96 + CLAY_FOLD_OFFSET.z],
};
const heroSeatLayout = () => (skin.clay ? CLAY_HERO_SEAT_LAYOUT : HERO_SEAT_LAYOUT);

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

/** Clay table: chips stand beside the cards, clear of the pair once it is face up (almost twice as wide as the closed one). */
function stackBesideCards(
  cardPos: readonly [number, number, number],
  rotY: number,
  phi: number,
  rivalCount: number,
  stackScale: number,
): readonly [number, number] {
  const cardHalf = 0.313 * (rivalCount <= 5 ? 0.66 : 0.62);
  const pileHalf = 0.152 * stackScale;
  const gap = rivalCount === 7 || rivalCount === 8 ? 0.02 : 0.04;
  const beside = (phi > 0.1 ? -1 : 1) * (cardHalf + pileHalf + gap);
  return [cardPos[0] + Math.cos(rotY) * beside, cardPos[2] - Math.sin(rotY) * beside];
}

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

type MultiSeatRivalCount = 4 | 5 | 6 | 7 | 8 | 9;

interface BubbleTier {
  readonly y: number;
  readonly rx: number;
  readonly rz: number;
  readonly dPhi?: number;
}

interface MultiSeatArcParams {
  readonly maxAngle: number;
  readonly arcBlend: number;
  /** Optional symmetric explicit angles for crowded tables to counter oval shoulder foreshortening. */
  readonly explicitAngles?: readonly number[];
}

/**
 * Oval arc span and arc-length blend for 5–10 seat tables (4–9 rivals).
 * At 9–10 seats, widening the flank span and shoulder spacing gives inner-flank and back-arc
 * seats extra separation so every rival badge (including 10-seat idx = 7) stays cleanly attached
 * above its own head (ratio <= 0.8) without overlapping any neighbour torso or head.
 */
const MULTI_SEAT_ARC_PARAMS: Readonly<Record<MultiSeatRivalCount, MultiSeatArcParams>> = {
  4: { maxAngle: 0.92 + (0.92 * 1) / 6, arcBlend: 0.34 },
  5: { maxAngle: 0.92 + (0.92 * 2) / 6, arcBlend: 0.34 },
  6: { maxAngle: 0.92 + (0.92 * 3) / 6, arcBlend: 0.34 },
  7: { maxAngle: 0.92 + (0.92 * 4) / 6, arcBlend: 0.34 },
  8: { maxAngle: 1.85, arcBlend: 0.5 },
  9: {
    maxAngle: 2.32,
    arcBlend: 0.85,
    explicitAngles: [-2.32, -1.74, -0.96, -0.5, 0.0, 0.5, 0.96, 1.74, 2.32],
  },
};

/** Clay table, 10 seats: the two seats next to you sit further up the oval, so your chips and the deck stay off their cards. */
const CLAY_TEN_SEAT_ANGLES: readonly number[] = [
  -2.18, -1.56, -0.96, -0.5, 0.0, 0.5, 0.96, 1.56, 2.18,
];

/**
 * Multi-seat Hero action badge world anchors for 5–10 seat tables (4–9 rivals).
 *
 * Placement strategy (4-seat layout returns HERO_SEAT_LAYOUT untouched):
 * - 5–6 seats: stays on Hero's near-right rail beside Hero's right palm (no front-right rival).
 * - 7 seats: anchors beside Hero's near-left palm/rail, clear of HeroStack, HeroArmLeft, HudBoardDock,
 *   and all rival cards/bets/stacks while staying nearer to Hero's hands than any rival.
 * - 8–10 seats: anchors directly over Hero's chair/lap in the bottom foreground between Hero's
 *   forearms and the bottom HUD docks, keeping >= 60 px clearance from every rival's cards/bets/stacks
 *   and unmistakably belonging to Hero.
 */
const HERO_MULTI_SEAT_BUBBLE_ANCHORS: Readonly<
  Record<MultiSeatRivalCount, readonly [number, number, number]>
> = {
  4: [1.02, 0.2, 0.84],
  5: [1.14, 0.1, 0.8],
  6: [-1.36, -0.22, 0.94],
  7: [0.34, -0.45, 1.98],
  8: [0.38, -0.45, 2.04],
  9: [0.42, -0.48, 2.04],
};

/**
 * Distance-normalized world sprite height for 5–10 seat compact badges so each badge projects
 * to its target CSS flat-cap height at 320x700 (306x306 canvas) regardless of depth from the
 * decision camera, avoiding oversized foreground pills.
 * Uses the shared `computeCameraPreset('decision', seatCount)` helper.
 */
function computeDistanceNormalizedBubbleScaleY(
  pos: readonly [number, number, number],
  seatCount: number,
  targetFlatCapAt320: number,
  flatCapPx: number,
  canvasHeightPx: number,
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
  const targetSpritePx = targetFlatCapAt320 / (flatCapPx / canvasHeightPx);
  return (targetSpritePx / MOBILE_SQUARE_CANVAS_PX) * 2 * depth * tanHalf;
}

/**
 * Named per-seat-count rival badge anchor tables for 5–10 seat tables (4–9 rivals).
 *
 * Placement strategy:
 * - Back-arc rivals sit in two compact staggered rows directly within their own head columns
 *   (y = 1.04..1.66), keeping 0% overlap with hole cards, bet stacks, personal stacks, and faces
 *   while maintaining strict ownership ratio <= 0.8 across all seat permutations and >= 2 px gaps.
 * - Near flank rivals (left idx=0; right idx=last at 7–10 seats) sit outside the wooden rail
 *   over their own torso/chair back, completely off the felt so hole cards, bet piles, and
 *   personal stacks remain unobstructed and neighbour torsos stay completely clear.
 */
const RIVAL_BUBBLE_TIERS_BY_COUNT: Readonly<Record<MultiSeatRivalCount, readonly BubbleTier[]>> = {
  // 5 seats (4 rivals)
  4: [
    { y: -0.18, rx: 2.66, rz: 1.88 },
    { y: 1.17, rx: 2.52, rz: 1.66 },
    { y: 1.08, rx: 2.52, rz: 1.78 },
    { y: 1.09, rx: 2.52, rz: 1.78 },
  ],
  // 6 seats (5 rivals)
  5: [
    { y: -0.18, rx: 2.66, rz: 1.88 },
    { y: 1.17, rx: 2.52, rz: 1.78 },
    { y: 1.13, rx: 2.4, rz: 1.78 },
    { y: 1.09, rx: 2.54, rz: 1.78, dPhi: -0.004 },
    { y: 1.34, rx: 2.52, rz: 1.78 },
  ],
  // 7 seats (6 rivals)
  6: [
    { y: -0.18, rx: 2.66, rz: 1.88 },
    { y: 1.19, rx: 2.52, rz: 1.78 },
    { y: 1.58, rx: 2.55, rz: 1.15, dPhi: -0.038 },
    { y: 1.08, rx: 2.76, rz: 1.9, dPhi: 0.018 },
    { y: 1.62, rx: 2.52, rz: 1.78 },
    { y: 0.0, rx: 2.78, rz: 1.86 },
  ],
  // 8 seats (7 rivals)
  7: [
    { y: 0.04, rx: 2.62, rz: 1.8, dPhi: 0.08 },
    { y: 1.32, rx: 2.58, rz: 1.92, dPhi: 0.06 },
    { y: 1.63, rx: 2.38, rz: 1.76 },
    { y: 1.1, rx: 2.52, rz: 1.75, dPhi: 0.06 },
    { y: 1.56, rx: 2.38, rz: 1.92, dPhi: 0.06 },
    { y: 1.2, rx: 2.5, rz: 1.92, dPhi: 0.03 },
    { y: 0.04, rx: 2.72, rz: 1.8, dPhi: -0.08 },
  ],
  // 9 seats (8 rivals)
  8: [
    { y: -0.06, rx: 2.62, rz: 1.92, dPhi: -0.06 },
    { y: 1.08, rx: 2.68, rz: 1.94, dPhi: 0.1 },
    { y: 1.32, rx: 2.42, rz: 1.76, dPhi: 0.02 },
    { y: 1.68, rx: 2.54, rz: 1.76, dPhi: 0.02 },
    { y: 1.08, rx: 2.68, rz: 1.88, dPhi: 0.06 },
    { y: 1.62, rx: 2.68, rz: 1.88, dPhi: -0.02 },
    { y: 1.2, rx: 2.68, rz: 1.94, dPhi: -0.06 },
    { y: -0.06, rx: 2.62, rz: 1.78, dPhi: 0.06 },
  ],
  // 10 seats (9 rivals): idx=0 & idx=8 on outer flanks; idx=1..7 symmetrically above their own heads
  9: [
    { y: -0.12, rx: 2.62, rz: 1.78, dPhi: -0.08 },
    { y: 1.22, rx: 2.5, rz: 1.78, dPhi: -0.06 },
    { y: 1.22, rx: 2.36, rz: 1.66, dPhi: -0.1 },
    { y: 1.7, rx: 2.78, rz: 1.66, dPhi: 0.1 },
    { y: 1.1, rx: 2.64, rz: 1.78, dPhi: 0.06 },
    { y: 1.64, rx: 2.64, rz: 1.78, dPhi: -0.03 },
    { y: 1.22, rx: 2.5, rz: 1.92, dPhi: 0.06 },
    { y: 1.16, rx: 2.5, rz: 1.66, dPhi: 0.1 },
    { y: -0.12, rx: 2.62, rz: 1.78, dPhi: 0.08 },
  ],
};

function assertMultiSeatRivalCount(rivalCount: number): MultiSeatRivalCount {
  if (rivalCount < 4 || rivalCount > 9 || !Number.isInteger(rivalCount)) {
    throw new RangeError(`Expected multi-seat rival count in 4..9, received ${rivalCount}`);
  }
  return rivalCount as MultiSeatRivalCount;
}

function getBubbleTier(rivalCount: MultiSeatRivalCount, idx: number): BubbleTier {
  const tiers = RIVAL_BUBBLE_TIERS_BY_COUNT[rivalCount];
  const tier = tiers[idx];
  if (!tier) {
    throw new RangeError(`Bubble tier index ${idx} out of range for ${rivalCount} rivals`);
  }
  return tier;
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
    hero: heroSeatLayout(),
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
        ...(rivalId === 'dai-gia' ? { stackStyle: 'tower' as const } : {}),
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
      ...(rivalId === 'dai-gia' ? { stackStyle: 'tower' as const } : {}),
    };
    return result;
  }
  if (rivalCount === 2) {
    result[uniqueRivals[0]!] = {
      ...FOUR_SEAT_RIVAL_SLOTS[0]!,
      id: uniqueRivals[0]!,
      seatOrderIndex: 1,
      ...(uniqueRivals[0]! === 'dai-gia' ? { stackStyle: 'tower' as const } : {}),
    };
    result[uniqueRivals[1]!] = {
      ...FOUR_SEAT_RIVAL_SLOTS[2]!,
      id: uniqueRivals[1]!,
      seatOrderIndex: 2,
      ...(uniqueRivals[1]! === 'dai-gia' ? { stackStyle: 'tower' as const } : {}),
    };
    return result;
  }

  // General 5–10 seat parametric oval layout (4–9 rivals)
  const multiRivalCount = assertMultiSeatRivalCount(rivalCount);
  const seatCount = multiRivalCount + 1;
  const arcParams = MULTI_SEAT_ARC_PARAMS[multiRivalCount];
  const angles =
    (skin.clay && multiRivalCount === 9 ? CLAY_TEN_SEAT_ANGLES : arcParams.explicitAngles) ??
    sampleOvalAngles(
      multiRivalCount,
      arcParams.maxAngle,
      CHAR_RX,
      CHAR_RZ,
      arcParams.arcBlend,
    );

  // Anchor Hero's multi-seat badge close to Hero's hands/chair and distance-normalize its scale
  // so flat-cap stays >= 9 CSS px at 320x700 while clearing every rival's cards/bets/stacks,
  // HeroArmLeft/Right, BoardCard-4, HeroCards, Pot, and bottom HUD docks.
  // (4-seat layout returns HERO_SEAT_LAYOUT untouched above.)
  const heroBubblePos = HERO_MULTI_SEAT_BUBBLE_ANCHORS[multiRivalCount];
  const heroBubbleY = computeDistanceNormalizedBubbleScaleY(
    heroBubblePos,
    seatCount,
    TARGET_HERO_FLAT_CAP_AT_320,
    HERO_BUBBLE_FLAT_CAP_PX,
    HERO_BUBBLE_CANVAS_HEIGHT,
  );
  result.hero = {
    ...heroSeatLayout(),
    bubblePos: heroBubblePos,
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
    const stackPos: readonly [number, number] = skin.clay
      ? stackBesideCards(cardPos, rotY, phi, rivalCount, stackScale)
      : [STACK_RX * Math.sin(stackAngle), -STACK_RZ * Math.cos(stackAngle)];

    const betAngle = phi + (s < -0.1 ? -0.07 : s > 0.1 ? 0.07 : -0.1);
    const betPos: readonly [number, number] = [
      BET_RX * Math.sin(betAngle),
      -BET_RZ * Math.cos(betAngle),
    ];

    const tier = getBubbleTier(multiRivalCount, i);
    const bubblePhi = phi + (tier.dPhi ?? 0);
    const bubblePos: readonly [number, number, number] = [
      tier.rx * Math.sin(bubblePhi),
      tier.y,
      -tier.rz * Math.cos(bubblePhi),
    ];
    const bubbleY = computeDistanceNormalizedBubbleScaleY(
      bubblePos,
      seatCount,
      TARGET_RIVAL_FLAT_CAP_AT_320,
      RIVAL_COMPACT_BUBBLE_FLAT_CAP_PX,
      RIVAL_COMPACT_BUBBLE_HEIGHT,
    );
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
      ...(rivalId === 'dai-gia' ? { stackStyle: 'tower' as const } : {}),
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
