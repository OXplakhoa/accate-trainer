import { DENOMINATIONS, RIVAL_IDS, type ChipCounts, type RivalId } from '../../../engine';
import type { PublicTableSeat, TableSeatId } from '../../sandbox/types';
import type {
  LessonHighlight,
  LiveSceneDetails,
  ScenePhase,
  SceneRival,
  SceneTableSnapshot,
} from '../contract';
import {
  DEFAULT_SEAT_LAYOUTS,
  getTableSeatCount,
  type SeatLayoutMap,
} from './seatLayout';
import { getEffectiveHighlight } from './snapshot';

export interface RivalSeatPose {
  readonly headRotY: number;
  readonly headRotX: number;
  readonly lean: number;
}

export interface MutableRivalSeatPose {
  headRotY: number;
  headRotX: number;
  lean: number;
}

export interface CharacterPoseState {
  readonly caHeadRotY: number;
  readonly caHeadRotX: number;
  readonly caLean: number;
  readonly caLidOffset: number;
  readonly caoHeadRotY: number;
  readonly caoHeadRotX: number;
  readonly caoLean: number;
  readonly caoBrowLift: number;
  readonly nongHeadRotY: number;
  readonly nongHeadRotX: number;
  readonly nongLean: number;
  readonly nongLidTilt: number;
  readonly nongSteamScale: number;
  readonly nongBrowTilt: number;
  /** Generalized posture for all 9 rivals (optional for backwards compatibility with legacy fixtures). */
  readonly rivals?: Readonly<Record<RivalId, RivalSeatPose>>;
}

function makeRivalsMap(
  overrides: Partial<Record<RivalId, RivalSeatPose>> = {},
): Readonly<Record<RivalId, RivalSeatPose>> {
  const result = {} as Record<RivalId, RivalSeatPose>;
  for (const id of RIVAL_IDS) {
    result[id] = overrides[id] ?? { headRotY: 0, headRotX: 0.02, lean: 0 };
  }
  return result;
}

export const PHASE_CHARACTER_POSES: Record<ScenePhase, CharacterPoseState> = {
  arrival: {
    caHeadRotY: 0.06,
    caHeadRotX: -0.02,
    caLean: 0,
    caLidOffset: 0.0,
    caoHeadRotY: -0.05,
    caoHeadRotX: 0.03,
    caoLean: 0,
    caoBrowLift: 0.0,
    nongHeadRotY: -0.05,
    nongHeadRotX: 0.02,
    nongLean: 0,
    nongLidTilt: 0.02,
    nongSteamScale: 0.65,
    nongBrowTilt: 0.16,
    rivals: makeRivalsMap({
      ca: { headRotY: 0.06, headRotX: -0.02, lean: 0 },
      cao: { headRotY: -0.05, headRotX: 0.03, lean: 0 },
      nong: { headRotY: -0.05, headRotX: 0.02, lean: 0 },
    }),
  },
  decision: {
    caHeadRotY: 0.14,
    caHeadRotX: 0.08,
    caLean: 0,
    caLidOffset: -0.01,
    caoHeadRotY: 0.02,
    caoHeadRotX: 0.09,
    caoLean: 0,
    caoBrowLift: -0.012,
    nongHeadRotY: -0.1,
    nongHeadRotX: 0.08,
    nongLean: 0,
    nongLidTilt: 0.08,
    nongSteamScale: 1.0,
    nongBrowTilt: 0.3,
    rivals: makeRivalsMap({
      ca: { headRotY: 0.14, headRotX: 0.08, lean: 0 },
      cao: { headRotY: 0.02, headRotX: 0.09, lean: 0 },
      nong: { headRotY: -0.1, headRotX: 0.08, lean: 0 },
    }),
  },
  review: {
    caHeadRotY: 0.22,
    caHeadRotX: -0.05,
    caLean: 0,
    caLidOffset: 0.024,
    caoHeadRotY: -0.14,
    caoHeadRotX: -0.04,
    caoLean: 0,
    caoBrowLift: 0.026,
    nongHeadRotY: -0.16,
    nongHeadRotX: -0.06,
    nongLean: 0,
    nongLidTilt: 0.28,
    nongSteamScale: 1.45,
    nongBrowTilt: -0.12,
    rivals: makeRivalsMap({
      ca: { headRotY: 0.22, headRotX: -0.05, lean: 0 },
      cao: { headRotY: -0.14, headRotX: -0.04, lean: 0 },
      nong: { headRotY: -0.16, headRotX: -0.06, lean: 0 },
    }),
  },
};

const LIVE_NEUTRAL_EXPRESSION = {
  caLidOffset: 0.0,
  caoBrowLift: 0.0,
  nongLidTilt: 0.04,
  nongSteamScale: 0.78,
  nongBrowTilt: 0.18,
} as const;

const STREET_BOARD_PITCH: Record<NonNullable<LiveSceneDetails['street']>, number> = {
  preflop: 0,
  flop: 0.02,
  turn: 0.03,
  river: 0.04,
};

function normalizeAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function computeGazeYaw(
  viewerPos: readonly [number, number, number],
  viewerRotY: number,
  targetPos: readonly [number, number, number],
): number {
  const dx = targetPos[0] - viewerPos[0];
  const dz = targetPos[2] - viewerPos[2];
  if (Math.hypot(dx, dz) < 1e-4) {
    return 0;
  }
  const worldYaw = Math.atan2(dx, dz);
  const rel = normalizeAngleRad(worldYaw - viewerRotY);
  return clamp(rel * 0.55, -0.42, 0.42);
}

/**
 * Live-mode character posture based strictly on public turn order and street (no inferred tells).
 * The active rival leans subtly forward toward the table while other occupied rivals
 * turn their gaze toward the active seat. When Hero is deciding, posture is fixed and still.
 */
export function getLiveCharacterPose(
  activeRival: SceneRival | null,
  heroActive: boolean,
  street: LiveSceneDetails['street'] = null,
  seatLayouts?: SeatLayoutMap,
): CharacterPoseState {
  const boardPitch = street ? STREET_BOARD_PITCH[street] : 0;

  const getLayout = (id: RivalId) => seatLayouts?.[id] ?? DEFAULT_SEAT_LAYOUTS[id];
  const heroPos = seatLayouts?.hero.characterPos ?? DEFAULT_SEAT_LAYOUTS.hero.characterPos;
  const targetPos = activeRival
    ? getLayout(activeRival).characterPos
    : heroActive
      ? heroPos
      : ([0, 0, 0] as const);

  const rivals = {} as Record<RivalId, RivalSeatPose>;
  for (const id of RIVAL_IDS) {
    const layout = getLayout(id);
    if (activeRival === id) {
      rivals[id] = {
        headRotY: clamp(-Math.sin(layout.angle) * 0.08, -0.1, 0.1),
        headRotX: 0.1 + boardPitch,
        lean: 0.095,
      };
    } else if (activeRival !== null) {
      rivals[id] = {
        headRotY: computeGazeYaw(layout.characterPos, layout.characterRotY, targetPos),
        headRotX: 0.03 + boardPitch,
        lean: 0,
      };
    } else if (heroActive) {
      rivals[id] = {
        headRotY: computeGazeYaw(layout.characterPos, layout.characterRotY, heroPos),
        headRotX: 0.05,
        lean: 0,
      };
    } else {
      rivals[id] = {
        headRotY: clamp(-Math.sin(layout.angle) * 0.06, -0.08, 0.08),
        headRotX: 0.01,
        lean: 0,
      };
    }
  }

  // Preserve exact legacy 4-seat values for ca / cao / nong when no custom multi-seat layout overrides them
  const isClassic4Seat =
    !seatLayouts ||
    (seatLayouts.ca?.seatOrderIndex === 1 &&
      seatLayouts.cao?.seatOrderIndex === 2 &&
      seatLayouts.nong?.seatOrderIndex === 3 &&
      Object.keys(seatLayouts).length === 4);

  if (isClassic4Seat) {
    if (activeRival === 'ca') {
      rivals.ca = { headRotY: 0.08, headRotX: 0.1 + boardPitch, lean: 0.095 };
      rivals.cao = { headRotY: -0.34, headRotX: 0.03 + boardPitch, lean: 0 };
      rivals.nong = { headRotY: -0.26, headRotX: 0.03 + boardPitch, lean: 0 };
    } else if (activeRival === 'cao') {
      rivals.ca = { headRotY: 0.34, headRotX: 0.02 + boardPitch, lean: 0 };
      rivals.cao = { headRotY: 0.0, headRotX: 0.11 + boardPitch, lean: 0.095 };
      rivals.nong = { headRotY: -0.34, headRotX: 0.02 + boardPitch, lean: 0 };
    } else if (activeRival === 'nong') {
      rivals.ca = { headRotY: 0.26, headRotX: 0.03 + boardPitch, lean: 0 };
      rivals.cao = { headRotY: 0.34, headRotX: 0.03 + boardPitch, lean: 0 };
      rivals.nong = { headRotY: -0.08, headRotX: 0.1 + boardPitch, lean: 0.095 };
    } else if (heroActive) {
      rivals.ca = { headRotY: -0.18, headRotX: 0.05, lean: 0 };
      rivals.cao = { headRotY: 0.0, headRotX: 0.06, lean: 0 };
      rivals.nong = { headRotY: 0.18, headRotX: 0.05, lean: 0 };
    } else if (activeRival === null) {
      rivals.ca = { headRotY: 0.06, headRotX: 0.01, lean: 0 };
      rivals.cao = { headRotY: 0.0, headRotX: 0.02, lean: 0 };
      rivals.nong = { headRotY: -0.06, headRotX: 0.01, lean: 0 };
    }
  }

  return {
    ...LIVE_NEUTRAL_EXPRESSION,
    caHeadRotY: rivals.ca.headRotY,
    caHeadRotX: rivals.ca.headRotX,
    caLean: rivals.ca.lean,
    caoHeadRotY: rivals.cao.headRotY,
    caoHeadRotX: rivals.cao.headRotX,
    caoLean: rivals.cao.lean,
    nongHeadRotY: rivals.nong.headRotY,
    nongHeadRotX: rivals.nong.headRotX,
    nongLean: rivals.nong.lean,
    rivals,
  };
}

export interface MutableCharacterPoseState {
  caHeadRotY: number;
  caHeadRotX: number;
  caLean: number;
  caLidOffset: number;
  caoHeadRotY: number;
  caoHeadRotX: number;
  caoLean: number;
  caoBrowLift: number;
  nongHeadRotY: number;
  nongHeadRotX: number;
  nongLean: number;
  nongLidTilt: number;
  nongSteamScale: number;
  nongBrowTilt: number;
  rivals: Record<RivalId, MutableRivalSeatPose>;
}

export function resolveRivalPose(pose: CharacterPoseState, id: RivalId): RivalSeatPose {
  if (id === 'ca') {
    return {
      headRotY: pose.caHeadRotY,
      headRotX: pose.caHeadRotX,
      lean: pose.caLean,
    };
  }
  if (id === 'cao') {
    return {
      headRotY: pose.caoHeadRotY,
      headRotX: pose.caoHeadRotX,
      lean: pose.caoLean,
    };
  }
  if (id === 'nong') {
    return {
      headRotY: pose.nongHeadRotY,
      headRotX: pose.nongHeadRotX,
      lean: pose.nongLean,
    };
  }
  return pose.rivals?.[id] ?? { headRotY: 0, headRotX: 0.02, lean: 0 };
}

export function createMutableCharacterPose(src: CharacterPoseState): MutableCharacterPoseState {
  const rivals = {} as Record<RivalId, MutableRivalSeatPose>;
  for (const id of RIVAL_IDS) {
    const rp = resolveRivalPose(src, id);
    rivals[id] = { headRotY: rp.headRotY, headRotX: rp.headRotX, lean: rp.lean };
  }
  return {
    caHeadRotY: src.caHeadRotY,
    caHeadRotX: src.caHeadRotX,
    caLean: src.caLean,
    caLidOffset: src.caLidOffset,
    caoHeadRotY: src.caoHeadRotY,
    caoHeadRotX: src.caoHeadRotX,
    caoLean: src.caoLean,
    caoBrowLift: src.caoBrowLift,
    nongHeadRotY: src.nongHeadRotY,
    nongHeadRotX: src.nongHeadRotX,
    nongLean: src.nongLean,
    nongLidTilt: src.nongLidTilt,
    nongSteamScale: src.nongSteamScale,
    nongBrowTilt: src.nongBrowTilt,
    rivals,
  };
}

export function copyCharacterPose(src: CharacterPoseState, out: MutableCharacterPoseState): void {
  out.caHeadRotY = src.caHeadRotY;
  out.caHeadRotX = src.caHeadRotX;
  out.caLean = src.caLean;
  out.caLidOffset = src.caLidOffset;
  out.caoHeadRotY = src.caoHeadRotY;
  out.caoHeadRotX = src.caoHeadRotX;
  out.caoLean = src.caoLean;
  out.caoBrowLift = src.caoBrowLift;
  out.nongHeadRotY = src.nongHeadRotY;
  out.nongHeadRotX = src.nongHeadRotX;
  out.nongLean = src.nongLean;
  out.nongLidTilt = src.nongLidTilt;
  out.nongSteamScale = src.nongSteamScale;
  out.nongBrowTilt = src.nongBrowTilt;
  for (let i = 0; i < RIVAL_IDS.length; i += 1) {
    const id = RIVAL_IDS[i]!;
    const rp = resolveRivalPose(src, id);
    const dst = out.rivals[id];
    dst.headRotY = rp.headRotY;
    dst.headRotX = rp.headRotX;
    dst.lean = rp.lean;
  }
}

export function lerpCharacterPoseInto(
  from: CharacterPoseState,
  to: CharacterPoseState,
  t: number,
  out: MutableCharacterPoseState,
): void {
  out.caHeadRotY = from.caHeadRotY + (to.caHeadRotY - from.caHeadRotY) * t;
  out.caHeadRotX = from.caHeadRotX + (to.caHeadRotX - from.caHeadRotX) * t;
  out.caLean = from.caLean + (to.caLean - from.caLean) * t;
  out.caLidOffset = from.caLidOffset + (to.caLidOffset - from.caLidOffset) * t;
  out.caoHeadRotY = from.caoHeadRotY + (to.caoHeadRotY - from.caoHeadRotY) * t;
  out.caoHeadRotX = from.caoHeadRotX + (to.caoHeadRotX - from.caoHeadRotX) * t;
  out.caoLean = from.caoLean + (to.caoLean - from.caoLean) * t;
  out.caoBrowLift = from.caoBrowLift + (to.caoBrowLift - from.caoBrowLift) * t;
  out.nongHeadRotY = from.nongHeadRotY + (to.nongHeadRotY - from.nongHeadRotY) * t;
  out.nongHeadRotX = from.nongHeadRotX + (to.nongHeadRotX - from.nongHeadRotX) * t;
  out.nongLean = from.nongLean + (to.nongLean - from.nongLean) * t;
  out.nongLidTilt = from.nongLidTilt + (to.nongLidTilt - from.nongLidTilt) * t;
  out.nongSteamScale = from.nongSteamScale + (to.nongSteamScale - from.nongSteamScale) * t;
  out.nongBrowTilt = from.nongBrowTilt + (to.nongBrowTilt - from.nongBrowTilt) * t;
  for (let i = 0; i < RIVAL_IDS.length; i += 1) {
    const id = RIVAL_IDS[i]!;
    const a = resolveRivalPose(from, id);
    const b = resolveRivalPose(to, id);
    const dst = out.rivals[id];
    dst.headRotY = a.headRotY + (b.headRotY - a.headRotY) * t;
    dst.headRotX = a.headRotX + (b.headRotX - a.headRotX) * t;
    dst.lean = a.lean + (b.lean - a.lean) * t;
  }
}

export function lerpCharacterPose(
  from: CharacterPoseState,
  to: CharacterPoseState,
  t: number,
): CharacterPoseState {
  const rivals = {} as Record<RivalId, RivalSeatPose>;
  for (const id of RIVAL_IDS) {
    const a = resolveRivalPose(from, id);
    const b = resolveRivalPose(to, id);
    rivals[id] = {
      headRotY: a.headRotY + (b.headRotY - a.headRotY) * t,
      headRotX: a.headRotX + (b.headRotX - a.headRotX) * t,
      lean: a.lean + (b.lean - a.lean) * t,
    };
  }
  return {
    caHeadRotY: from.caHeadRotY + (to.caHeadRotY - from.caHeadRotY) * t,
    caHeadRotX: from.caHeadRotX + (to.caHeadRotX - from.caHeadRotX) * t,
    caLean: from.caLean + (to.caLean - from.caLean) * t,
    caLidOffset: from.caLidOffset + (to.caLidOffset - from.caLidOffset) * t,
    caoHeadRotY: from.caoHeadRotY + (to.caoHeadRotY - from.caoHeadRotY) * t,
    caoHeadRotX: from.caoHeadRotX + (to.caoHeadRotX - from.caoHeadRotX) * t,
    caoLean: from.caoLean + (to.caoLean - from.caoLean) * t,
    caoBrowLift: from.caoBrowLift + (to.caoBrowLift - from.caoBrowLift) * t,
    nongHeadRotY: from.nongHeadRotY + (to.nongHeadRotY - from.nongHeadRotY) * t,
    nongHeadRotX: from.nongHeadRotX + (to.nongHeadRotX - from.nongHeadRotX) * t,
    nongLean: from.nongLean + (to.nongLean - from.nongLean) * t,
    nongLidTilt: from.nongLidTilt + (to.nongLidTilt - from.nongLidTilt) * t,
    nongSteamScale: from.nongSteamScale + (to.nongSteamScale - from.nongSteamScale) * t,
    nongBrowTilt: from.nongBrowTilt + (to.nongBrowTilt - from.nongBrowTilt) * t,
    rivals,
  };
}

export interface SceneMotionState {
  readonly phase: ScenePhase;
  readonly highlight: LessonHighlight;
  readonly spot: SceneTableSnapshot;
  readonly reducedMotion: boolean;
}

export type SceneMotionKind = 'none' | 'snap' | 'animate-phase' | 'animate-pose';

export interface SceneMotionPlan {
  readonly kind: SceneMotionKind;
  readonly shouldAnimate: boolean;
  readonly cameraChanges: boolean;
  readonly poseChanges: boolean;
  readonly needsRender: boolean;
  readonly poseKey: string;
  readonly visualKey: string;
}

/**
 * True when the live table is waiting on Hero's decision (no rival is active,
 * and a public active turn belongs to Hero).
 */
export function isHeroDecisionTurn(spot: SceneTableSnapshot): boolean {
  return (
    spot.live !== undefined &&
    spot.live.activeRival === null &&
    spot.live.activePlayerName !== null
  );
}

/**
 * Deterministic key identifying the target character pose.
 * - Live + reducedMotion: locked to neutral pose (zero turn-driven movement).
 * - Live + Hero deciding: locked to Hero-watching pose regardless of street.
 * - Live + active rival: keyed by public activeRival and street.
 * - Drill: keyed by Drill phase.
 */
export function getCharacterPoseKey(state: SceneMotionState): string {
  const live = state.spot.live;
  if (!live) {
    return `drill:${state.phase}`;
  }
  if (state.reducedMotion) {
    return 'live:reduced-neutral';
  }
  if (isHeroDecisionTurn(state.spot)) {
    return 'live:hero';
  }
  if (live.activeRival !== null) {
    return `live:rival:${live.activeRival}:${live.street ?? 'idle'}`;
  }
  return 'live:idle';
}

function serializeChips(chips: ChipCounts): string {
  return DENOMINATIONS.map((d) => chips[d]).join(',');
}

function serializeSeats(seats: LiveSceneDetails['seats']): string {
  return seats
    .map((seat) =>
      [
        seat.id,
        serializeChips(seat.stackChips),
        serializeChips(seat.streetChips),
        seat.status,
        seat.lastAction ? `${seat.lastAction.type}:${seat.lastAction.amount}` : '-',
        seat.isActor ? 'A' : '0',
        seat.isWinner ? 'W' : '0',
        seat.revealedCards ? seat.revealedCards.join('.') : '-',
      ].join('~'),
    )
    .join(';');
}

function serializePayoutTransfers(transfers: LiveSceneDetails['payoutTransfers']): string {
  return transfers.map((t) => `${t.seatId}:${serializeChips(t.chips)}`).join(';');
}

/**
 * Deterministic visual key used for on-demand rendering.
 * When unchanged and no transition is running, the renderer does not need a frame.
 */
export function getSceneVisualKey(state: SceneMotionState): string {
  const effectiveHighlight = getEffectiveHighlight(state.spot, state.highlight) ?? 'none';
  const base = [
    state.phase,
    effectiveHighlight,
    String(state.spot.pot),
    String(state.spot.call),
    state.spot.heroCards.join(','),
    state.spot.board.join(','),
  ];

  const live = state.spot.live;
  if (!live) {
    return `drill|${base.join('|')}`;
  }

  return [
    'live',
    ...base,
    serializeChips(live.potChips),
    String(live.handNumber),
    String(live.timelineLength),
    live.dealerSeatId ?? 'none',
    live.street ?? 'idle',
    live.occupiedRivals.join(','),
    live.activeRival ?? 'none',
    live.activePlayerName ?? 'none',
    serializeSeats(live.seats),
    serializePayoutTransfers(live.payoutTransfers),
    live.nongTilted ? 'tilt' : 'calm',
    state.reducedMotion ? 'rm' : 'motion',
  ].join('|');
}

export interface LiveFigurePoseTarget {
  readonly lean: number;
  readonly twist: number;
  readonly lookAtPos: readonly [number, number, number] | null;
  readonly cardHold: 'none' | 'cover' | 'peek';
}

/**
 * Generalized N-seat live posture target calculator for the P4b shared rig (§1.7 & §4.4).
 * Uses strictly public turn order, street, and seat layouts — zero hidden card/range info,
 * and stays pure/Three.js-free so deterministic unit tests never trigger Three UUID generation.
 */
export function computeLiveFigureTargets(
  seats: readonly PublicTableSeat[],
  activeSeat: TableSeatId | null,
  heroActive: boolean,
  street: LiveSceneDetails['street'],
  seatLayouts?: SeatLayoutMap,
): Map<RivalId, LiveFigurePoseTarget> {
  const result = new Map<RivalId, LiveFigurePoseTarget>();
  const getLayout = (id: TableSeatId) =>
    id === 'hero'
      ? (seatLayouts?.hero ?? DEFAULT_SEAT_LAYOUTS.hero)
      : (seatLayouts?.[id] ?? DEFAULT_SEAT_LAYOUTS[id]);

  const activeHead: readonly [number, number, number] | null =
    activeSeat !== null
      ? (() => {
          const pos = getLayout(activeSeat).characterPos;
          return [pos[0], 0.72, pos[2]] as const;
        })()
      : null;

  const heroPos = getLayout('hero').characterPos;
  const heroHead: readonly [number, number, number] = [heroPos[0], 0.72, heroPos[2]];
  const boardCenter: readonly [number, number, number] = [0, 0.04, -0.22];

  for (const seat of seats) {
    if (seat.id === 'hero') continue;
    const rivalId = seat.id;
    if (activeSeat === rivalId) {
      result.set(rivalId, {
        lean: 0.085,
        twist: 0,
        lookAtPos: street ? boardCenter : null,
        cardHold: seat.status === 'active' ? 'cover' : 'none',
      });
    } else if (activeHead !== null) {
      result.set(rivalId, {
        lean: 0,
        twist: 0,
        lookAtPos: activeHead,
        cardHold: 'none',
      });
    } else if (heroActive) {
      result.set(rivalId, {
        lean: 0,
        twist: 0,
        lookAtPos: heroHead,
        cardHold: 'none',
      });
    } else {
      result.set(rivalId, {
        lean: 0,
        twist: 0,
        lookAtPos: null,
        cardHold: 'none',
      });
    }
  }
  return result;
}

/**
 * Pure transition planner deciding camera movement, character pose motion,
 * and whether a WebGL frame render is needed.
 */
export function planSceneMotion(
  prev: SceneMotionState,
  next: SceneMotionState,
  isAnimating = false,
): SceneMotionPlan {
  const prevVisualKey = getSceneVisualKey(prev);
  const nextVisualKey = getSceneVisualKey(next);
  const visualChanged = prevVisualKey !== nextVisualKey;

  const prevPoseKey = getCharacterPoseKey(prev);
  const nextPoseKey = getCharacterPoseKey(next);
  const seatCountChanged = getTableSeatCount(prev.spot) !== getTableSeatCount(next.spot);
  const cameraChanges = prev.phase !== next.phase || seatCountChanged;
  const poseChanges = prevPoseKey !== nextPoseKey;

  if (cameraChanges) {
    // Instantaneous cut when entering decision OR when reducedMotion is enabled OR when seat count changes
    if (next.reducedMotion || next.phase === 'decision' || seatCountChanged) {
      return {
        kind: 'snap',
        shouldAnimate: false,
        cameraChanges: true,
        poseChanges: true,
        needsRender: true,
        poseKey: nextPoseKey,
        visualKey: nextVisualKey,
      };
    }
    return {
      kind: 'animate-phase',
      shouldAnimate: true,
      cameraChanges: true,
      poseChanges: true,
      needsRender: true,
      poseKey: nextPoseKey,
      visualKey: nextVisualKey,
    };
  }

  if (poseChanges) {
    // Reduced motion has no animation; entering Hero's decision snaps immediately so
    // camera and characters remain completely still while Hero decides.
    if (next.reducedMotion || isHeroDecisionTurn(next.spot)) {
      return {
        kind: 'snap',
        shouldAnimate: false,
        cameraChanges: false,
        poseChanges: true,
        needsRender: true,
        poseKey: nextPoseKey,
        visualKey: nextVisualKey,
      };
    }
    return {
      kind: 'animate-pose',
      shouldAnimate: true,
      cameraChanges: false,
      poseChanges: true,
      needsRender: true,
      poseKey: nextPoseKey,
      visualKey: nextVisualKey,
    };
  }

  // If reducedMotion turned on mid-transition, cancel immediately and snap to target
  if (next.reducedMotion && isAnimating) {
    return {
      kind: 'snap',
      shouldAnimate: false,
      cameraChanges: false,
      poseChanges: false,
      needsRender: true,
      poseKey: nextPoseKey,
      visualKey: nextVisualKey,
    };
  }

  return {
    kind: 'none',
    shouldAnimate: false,
    cameraChanges: false,
    poseChanges: false,
    needsRender: visualChanged,
    poseKey: nextPoseKey,
    visualKey: nextVisualKey,
  };
}
