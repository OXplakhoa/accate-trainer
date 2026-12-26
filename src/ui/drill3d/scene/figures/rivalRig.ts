/**
 * Axis convention (locked per docs/06-character-bible.md §1.1):
 * - Figure local space: origin at seat position, y = 0 at table felt level, +Z faces forward
 *   into table center, +Y is up.
 * - Character's LEFT side is +X local (`L`); character's RIGHT side is -X local (`R`).
 *   (Legacy characterBuilders.ts named left/right from the viewer's perspective; this shared rig
 *   uses the character's anatomical left/right consistently throughout.)
 * - Nóng's teapot spout stays at +X local (character's left / viewer's right when facing Nóng).
 */

import { skin } from '../skin';
import * as THREE from '../smoothGeometry';
import type { RivalId } from '../../../../engine';
import {
  applyFabricFoldsAndAo,
  type FigureLod,
  mergeParts,
  placePart,
  type SharedFigureResources,
} from './sharedFigureResources';

export type FigureExpression =
  | 'neutral'
  | 'focused'
  | 'happy'
  | 'annoyed'
  | 'scared'
  | 'smug'
  | 'angry';

export type FigureReactionKind =
  | 'check'
  | 'call'
  | 'bet'
  | 'raise'
  | 'fold'
  | 'all-in'
  | 'win'
  | 'lose'
  | 'declare';

export type MouthShape = 'flat' | 'smile' | 'grin' | 'frown' | 'o' | 'smirk';

export interface RivalPropSlots {
  readonly head: THREE.Group;
  readonly mouth: THREE.Group;
  readonly handL: THREE.Group;
  readonly handR: THREE.Group;
  readonly wristL: THREE.Group;
  readonly chest: THREE.Group;
  readonly table: THREE.Group;
}

export interface RivalFigureJoints {
  readonly root: THREE.Group;
  readonly hips: THREE.Group;
  readonly spine: THREE.Group;
  readonly chest: THREE.Group;
  readonly neck: THREE.Group;
  readonly head: THREE.Group;
  readonly lids: THREE.Group;
  readonly browL: THREE.Group;
  readonly browR: THREE.Group;
  readonly mouth: THREE.Group;
  readonly upperArmL: THREE.Group;
  readonly foreArmL: THREE.Group;
  readonly handL: THREE.Group;
  readonly upperArmR: THREE.Group;
  readonly foreArmR: THREE.Group;
  readonly handR: THREE.Group;
  readonly props: RivalPropSlots;
}

export interface RivalBodySpec {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly waist: number;
  readonly hipsLift: number;
  readonly restLean: number;
  readonly shoulderDrop: number;
  readonly neckLength: number;
  readonly recessZ?: number;
  readonly armRest: 'rail' | 'folded' | 'elbows' | 'steeple' | 'mug' | 'one-hand-rail';
}

export interface FigureReach {
  readonly target: THREE.Vector3;
  readonly weight: number;
  readonly palm: 'down' | 'push' | 'flick' | 'up' | 'point' | 'steeple';
}

export interface FigurePoseTarget {
  readonly lean: number;
  readonly twist: number;
  readonly lookAt: THREE.Vector3 | null;
  readonly reachL: FigureReach | null;
  readonly reachR: FigureReach | null;
  readonly cardHold: 'none' | 'cover' | 'peek';
}

export interface FigureExpressionState {
  readonly expression: FigureExpression;
  readonly weight: number;
}

export interface FigureFrameContext {
  readonly timeSec: number;
  readonly activeSeatHead: THREE.Vector3 | null;
  readonly lastAggressorHead: THREE.Vector3 | null;
  readonly heroHead: THREE.Vector3;
  readonly potCenter: THREE.Vector3;
  readonly boardCenter: THREE.Vector3;
  readonly ownSeat: {
    readonly betPos: THREE.Vector3;
    readonly stackPos: THREE.Vector3;
    readonly cardPos: THREE.Vector3;
    readonly muckPos: THREE.Vector3;
  };
  readonly isHeroDecision: boolean;
  readonly seatCount: number;
  readonly reducedMotion: boolean;
}

export interface FigureReactionContext {
  readonly frame: FigureFrameContext;
  readonly amount?: number;
  readonly isAllInSized?: boolean;
}

export interface RivalFigure {
  readonly rivalId: RivalId;
  readonly joints: RivalFigureJoints;
  setPoseTarget(target: Partial<FigurePoseTarget>): void;
  setExpression(expression: FigureExpression, opts?: { weight?: number; holdMs?: number }): void;
  playReaction(kind: FigureReactionKind, ctx: FigureReactionContext): number;
  setMood(mood: { tilt: 0 | 1 }): void;
  setReducedMotion(on: boolean): void;
  update(dtSec: number, frame: FigureFrameContext): void;
  dispose(): void;
  /** Internal legacy Drill adapter hook (used only by Drill's 3-phase applyPose). */
  applyLegacyPose?: (opts: {
    lean: number;
    headRotY: number;
    headRotX: number;
    lidOffset?: number;
    browLift?: number;
    nongLidTilt?: number;
    nongSteamScale?: number;
    nongBrowTilt?: number;
  }) => void;
  /** Internal breathing helper for backwards compatibility with CharactersRig.applyBreathing. */
  applyExternalBreathing?: (timeSec: number | null, seatIndex: number) => void;
  /** Returns true while a reaction, expression blend, or tilt ramp is actively transitioning. */
  hasActiveTransition?: () => boolean;
}

export interface CharacterOutfitColors {
  readonly top: number;
  readonly shirt: number;
  readonly sleeve: number;
  readonly cuff: number;
  readonly hand: number;
  readonly tie?: number;
  readonly lapel?: number;
  readonly sleeveStripe?: number;
  readonly button?: number;
}

export interface CharacterIdleSpec {
  readonly breathBpm: number;
  readonly breathAmp: number;
  readonly blinkMinSec: number;
  readonly blinkMaxSec: number;
  readonly blinkDurationMs: number;
  readonly noBlink?: boolean;
  readonly doubleBlink?: boolean;
  readonly fidgetMinSec: number;
  readonly fidgetMaxSec: number;
  readonly getFidgetDurationSec?: (kind: number) => number;
  readonly gazeTurnSec: number;
  readonly basePitch?: number;
  readonly gazeStyle: 'cards-pot' | 'pot-board' | 'track-active' | 'stare-hero' | 'darting' | 'avoidant';
}

export interface ReactionTimingSpec {
  readonly check: number;
  readonly call: number;
  readonly bet: number;
  readonly raise: number;
  readonly fold: number;
  readonly 'all-in': number;
  readonly win: number;
  readonly lose: number;
  readonly declare: number;
}

export interface CharacterFaceSpec {
  readonly browColor: number;
  readonly mouthColor: number;
  readonly teethColor?: number;
  readonly lipColor?: number;
  readonly lidColor: number;
  readonly hasBrows?: boolean;
  readonly neutralMouth?: MouthShape;
  readonly neutralLids?: number;
  readonly eyePosL: readonly [number, number, number];
  readonly eyePosR: readonly [number, number, number];
  readonly browPosL: readonly [number, number, number];
  readonly browPosR: readonly [number, number, number];
  readonly mouthPos: readonly [number, number, number];
  readonly eyeRadiusL?: number;
  readonly eyeRadiusR?: number;
  readonly browWidth?: number;
  readonly browThickness?: number;
  readonly mouthScale?: number;
}

export interface CustomFigureRuntime {
  readonly onUpdate?: (
    dtSec: number,
    frame: FigureFrameContext,
    state: {
      readonly reaction: ActiveReactionState | null;
      readonly expression: FigureExpression;
      readonly expressionWeight: number;
      readonly fidgetPhase: number;
      readonly fidgetKind: number;
      readonly tiltAmount: number;
      readonly reducedMotion: boolean;
    },
  ) => void;
  readonly onMood?: (tilt: 0 | 1, reducedMotion: boolean) => void;
  readonly onReaction?: (
    kind: FigureReactionKind,
    ctx: FigureReactionContext,
    reducedMotion: boolean,
  ) => void;
  readonly onLegacyPose?: (opts: {
    nongLidTilt?: number;
    nongSteamScale?: number;
    nongBrowTilt?: number;
  }) => void;
  readonly getTiltState?: () => {
    readonly amount: number;
    readonly isRamping: boolean;
    readonly extraLean: number;
    readonly extraShoulderDrop: number;
    readonly breathBpm: number;
    readonly breathAmp: number;
    readonly reactionAmpScale: number;
  };
  readonly extraGeometries?: readonly THREE.BufferGeometry[];
}

export interface RivalCharacterSpec {
  readonly rivalId: RivalId;
  readonly displayName: string;
  readonly isPlaceholder?: boolean;
  readonly lightHead: boolean;
  readonly expressiveness: number;
  readonly body: RivalBodySpec;
  readonly outfit: CharacterOutfitColors;
  readonly face: CharacterFaceSpec;
  readonly idle: CharacterIdleSpec;
  readonly reactionDurations: ReactionTimingSpec;
  readonly reactionScale?: number;
  readonly armRestOverride?: {
    readonly left: readonly [number, number, number];
    readonly right: readonly [number, number, number];
  };
  /** Custom torso extra geometries merged into `torso` (e.g. pocket glasses, handkerchief, upturned collar). */
  readonly buildExtraTorsoParts?: (
    lod: FigureLod,
    shared: SharedFigureResources,
  ) => readonly THREE.BufferGeometry[];
  /** Custom wrist/forearm extra geometries merged into `foreArmL` (e.g. watch, wristband). */
  readonly buildExtraWristLParts?: (
    lod: FigureLod,
    shared: SharedFigureResources,
  ) => readonly THREE.BufferGeometry[];
  /** Custom forearm/hand extra geometries merged into `foreArmL` (+1) or `foreArmR` (-1) (e.g. rings). */
  readonly buildExtraForeArmParts?: (
    side: 1 | -1,
    lod: FigureLod,
    shared: SharedFigureResources,
  ) => readonly THREE.BufferGeometry[];
  /** Builds head mesh(es) and attaches props/extras to joints; returns optional primary outline geometry + runtime hooks. */
  readonly buildHeadAndProps: (ctx: {
    readonly lod: FigureLod;
    readonly shared: SharedFigureResources;
    readonly joints: RivalFigureJoints;
    readonly torsoBreathGroup: THREE.Group;
    readonly ownedGeometries: Set<THREE.BufferGeometry>;
  }) => {
    readonly headMesh: THREE.Mesh;
    readonly outlineSourceMesh?: THREE.Mesh;
    readonly runtime?: CustomFigureRuntime;
  };
  /** Per-character reaction overrides (lean delta, hand choreography, expression). */
  readonly customizeReaction?: (
    kind: FigureReactionKind,
    tNorm: number,
    tiltAmount: number,
    base: ReactionPoseOffset,
  ) => void;
}

export interface ReactionPoseOffset {
  leanDelta: number;
  twistDelta: number;
  hipsYDelta: number;
  headPitchDelta: number;
  headYawDelta: number;
  headRollDelta: number;
  shoulderDelta: number;
  chestScaleDelta: number;
  reachLTarget: THREE.Vector3 | null;
  reachLWeight: number;
  reachLPalm: FigureReach['palm'];
  reachRTarget: THREE.Vector3 | null;
  reachRWeight: number;
  reachRPalm: FigureReach['palm'];
  handLOffset: THREE.Vector3;
  handROffset: THREE.Vector3;
  expression: FigureExpression | null;
  expressionWeight: number;
  mouthOverride: MouthShape | null;
  lidsOverride: number | null;
}

interface ActiveReactionState {
  readonly kind: FigureReactionKind;
  readonly durationMs: number;
  elapsedMs: number;
  readonly ctx: FigureReactionContext;
  readonly prevLean: number;
  readonly prevHeadPitch: number;
}

interface ExpressionPreset {
  readonly browTiltL: number;
  readonly browTiltR: number;
  readonly browLiftL: number;
  readonly browLiftR: number;
  readonly lids: number;
  readonly mouth: MouthShape;
  readonly headPitch: number;
  readonly lean: number;
}

const EXPRESSION_TABLE: Readonly<Record<FigureExpression, ExpressionPreset>> = {
  neutral: {
    browTiltL: 0,
    browTiltR: 0,
    browLiftL: 0,
    browLiftR: 0,
    lids: 0.1,
    mouth: 'flat',
    headPitch: 0,
    lean: 0,
  },
  focused: {
    browTiltL: 0.12,
    browTiltR: 0.12,
    browLiftL: -0.006,
    browLiftR: -0.006,
    lids: 0.3,
    mouth: 'flat',
    headPitch: 0.06,
    lean: 0.04,
  },
  happy: {
    browTiltL: -0.1,
    browTiltR: -0.1,
    browLiftL: 0.01,
    browLiftR: 0.01,
    lids: 0.15,
    mouth: 'smile',
    headPitch: -0.04,
    lean: -0.02,
  },
  annoyed: {
    browTiltL: 0.18,
    browTiltR: 0.18,
    browLiftL: -0.004,
    browLiftR: -0.004,
    lids: 0.35,
    mouth: 'frown',
    headPitch: 0.03,
    lean: -0.04,
  },
  scared: {
    browTiltL: -0.28,
    browTiltR: -0.28,
    browLiftL: 0.016,
    browLiftR: 0.016,
    lids: 0.0,
    mouth: 'o',
    headPitch: -0.06,
    lean: -0.08,
  },
  smug: {
    browTiltL: 0.1,
    browTiltR: -0.18,
    browLiftL: 0,
    browLiftR: 0.012,
    lids: 0.4,
    mouth: 'smirk',
    headPitch: -0.05,
    lean: -0.05,
  },
  angry: {
    browTiltL: 0.42,
    browTiltR: 0.42,
    browLiftL: -0.012,
    browLiftR: -0.012,
    lids: 0.3,
    mouth: 'frown',
    headPitch: 0.08,
    lean: 0.08,
  },
};

export const MOUTH_SHAPES: readonly MouthShape[] = [
  'flat',
  'smile',
  'grin',
  'frown',
  'o',
  'smirk',
];

export const EXPRESSION_BLEND_MS = 180;
const REACTION_CROSSFADE_MS = 120;
const REDUCED_MOTION_HOLD_MS = 900;

/** Exact `'rail'` hand rest position in root local space (matches legacy ±0.005 u). */
export const RAIL_HAND_REST_L: readonly [number, number, number] = [0.21, 0.168, 0.39];
export const RAIL_HAND_REST_R: readonly [number, number, number] = [-0.21, 0.168, 0.39];
export const ARM_MIN_REST_Y = 0.125;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function toPascalCharacterName(rivalId: RivalId): string {
  const pascal = rivalId
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return `Character${pascal}`;
}

/** Deterministic pure hash in [0, 1) using integer bit-mixing. */
export function deterministicHash01(seedStr: string, index: number): number {
  let h = 2166136261 ^ index;
  for (let i = 0; i < seedStr.length; i += 1) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

interface SpringScalar {
  value: number;
  velocity: number;
}

/** Critically damped spring step (unconditionally stable for any positive dtSec). */
function stepCriticallyDamped(
  spring: SpringScalar,
  target: number,
  smoothTimeSec: number,
  dtSec: number,
): number {
  const dt = Math.max(0, Math.min(dtSec, 0.1));
  if (dt === 0) return spring.value;
  const omega = 2 / Math.max(0.02, smoothTimeSec);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = spring.value - target;
  const temp = (spring.velocity + omega * change) * dt;
  spring.velocity = (spring.velocity - omega * temp) * exp;
  spring.value = target + (change + temp) * exp;
  return spring.value;
}

export interface TwoBoneIkResult {
  readonly elbowLocal: THREE.Vector3;
  readonly wristLocal: THREE.Vector3;
  readonly clamped: boolean;
}

const IK_DIR = new THREE.Vector3();
const IK_POLE = new THREE.Vector3();
const IK_POLE_PERP = new THREE.Vector3();
const IK_Z = new THREE.Vector3();
const IK_X = new THREE.Vector3();
const IK_Y = new THREE.Vector3();
const IK_UP = new THREE.Vector3();
const IK_MAT = new THREE.Matrix4();
const IK_INV_UPPER = new THREE.Quaternion();
const IK_FORE_VEC = new THREE.Vector3();
const IK_CHEST_UP_IN_UPPER = new THREE.Vector3();

/**
 * Pure two-bone analytic IK solver (cosine rule in the arm plane) with outward-down pole
 * `(±1, -0.4, -0.3)`. Operates in `chest` local space where `upperArm` sits at `shoulderLocal`.
 * Ensures elbow stays outside the torso and above `minElbowLocalY` without ever flipping.
 */
export function solveTwoBoneArmIk(
  upperArm: THREE.Group,
  foreArm: THREE.Group,
  hand: THREE.Group,
  targetInChest: THREE.Vector3,
  l1: number,
  l2: number,
  side: 1 | -1,
  minElbowLocalY: number,
  torsoClearanceRadius: number,
  palm: FigureReach['palm'],
): TwoBoneIkResult {
  const shoulder = upperArm.position;
  IK_DIR.subVectors(targetInChest, shoulder);
  const rawDist = IK_DIR.length();
  const minDist = Math.abs(l1 - l2) + 0.025;
  const maxDist = (l1 + l2) * 0.992;
  const dist = clamp(rawDist, minDist, maxDist);
  const clamped = rawDist > maxDist;

  if (rawDist > 1e-5) {
    IK_DIR.divideScalar(rawDist);
  } else {
    IK_DIR.set(0, -0.2, 1).normalize();
  }

  const cosAlpha = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  // Pole direction per §1.2: (±1, -0.4, -0.3) pointing outward-down-back
  IK_POLE.set(side * 1.0, -0.4, -0.3).normalize();
  const dot = IK_POLE.dot(IK_DIR);
  IK_POLE_PERP.copy(IK_POLE).addScaledVector(IK_DIR, -dot);
  if (IK_POLE_PERP.lengthSq() < 1e-5) {
    IK_POLE_PERP.set(side, 0, -0.5).addScaledVector(IK_DIR, -IK_DIR.x * side);
  }
  IK_POLE_PERP.normalize();

  // Keep pole strictly outward on the character's arm side
  if (IK_POLE_PERP.x * side < 0.15) {
    IK_POLE_PERP.x = side * 0.85;
    const d2 = IK_POLE_PERP.dot(IK_DIR);
    IK_POLE_PERP.addScaledVector(IK_DIR, -d2);
    if (IK_POLE_PERP.lengthSq() > 1e-5) {
      IK_POLE_PERP.normalize();
    }
  }

  const elbowLocal = new THREE.Vector3()
    .copy(shoulder)
    .addScaledVector(IK_DIR, l1 * cosAlpha)
    .addScaledVector(IK_POLE_PERP, l1 * sinAlpha);

  // Rail clearance guard: keep elbow level-to-slightly-above rail so both actual vertices and rotated AABBs stay >= 0.125
  if (sinAlpha > 0.02 && (elbowLocal.y < minElbowLocalY || elbowLocal.y > minElbowLocalY + 0.035)) {
    const desiredY = clamp(elbowLocal.y, minElbowLocalY, minElbowLocalY + 0.025);
    const refPole =
      desiredY > elbowLocal.y
        ? new THREE.Vector3(side * 0.75, 0.95, -0.2).normalize()
        : new THREE.Vector3(side * 0.75, -0.95, -0.2).normalize();
    refPole.addScaledVector(IK_DIR, -refPole.dot(IK_DIR));
    if (refPole.lengthSq() > 1e-5) {
      refPole.normalize();
      const elbowAlt = new THREE.Vector3()
        .copy(shoulder)
        .addScaledVector(IK_DIR, l1 * cosAlpha)
        .addScaledVector(refPole, l1 * sinAlpha);
      const delta = elbowAlt.y - elbowLocal.y;
      if (Math.abs(delta) > 1e-4 && (desiredY - elbowLocal.y) * delta > 0) {
        const blend = clamp((desiredY - elbowLocal.y) / delta, 0, 1);
        IK_POLE_PERP.lerp(refPole, blend).normalize();
        elbowLocal
          .copy(shoulder)
          .addScaledVector(IK_DIR, l1 * cosAlpha)
          .addScaledVector(IK_POLE_PERP, l1 * sinAlpha);
      }
    }
  }

  // Torso clearance guard: keep elbow outside torso radius
  if (elbowLocal.x * side < torsoClearanceRadius && elbowLocal.z < 0.24) {
    const outPole = new THREE.Vector3(side, 0.05, -0.15).normalize();
    outPole.addScaledVector(IK_DIR, -outPole.dot(IK_DIR));
    if (outPole.lengthSq() > 1e-5) {
      outPole.normalize();
      elbowLocal
        .copy(shoulder)
        .addScaledVector(IK_DIR, l1 * cosAlpha)
        .addScaledVector(outPole, l1 * sinAlpha);
    }
  }

  const wristLocal = new THREE.Vector3().copy(shoulder).addScaledVector(IK_DIR, dist);

  // Orient upperArm: +Z from shoulder to elbow
  IK_Z.subVectors(elbowLocal, shoulder).normalize();
  IK_UP.set(0, 1, 0);
  if (Math.abs(IK_Z.dot(IK_UP)) > 0.96) {
    IK_UP.set(0, 0, -1);
  }
  IK_X.crossVectors(IK_UP, IK_Z).normalize();
  IK_Y.crossVectors(IK_Z, IK_X).normalize();
  IK_MAT.makeBasis(IK_X, IK_Y, IK_Z);
  upperArm.quaternion.setFromRotationMatrix(IK_MAT);

  // Place foreArm at end of upperArm and orient +Z from elbow to wrist
  foreArm.position.set(0, 0, l1);
  IK_INV_UPPER.copy(upperArm.quaternion).invert();
  IK_FORE_VEC.subVectors(wristLocal, elbowLocal).applyQuaternion(IK_INV_UPPER);
  const foreLen = IK_FORE_VEC.length();
  if (foreLen > 1e-5) {
    IK_Z.copy(IK_FORE_VEC).divideScalar(foreLen);
  } else {
    IK_Z.set(0, 0, 1);
  }
  IK_CHEST_UP_IN_UPPER.set(0, 1, 0).applyQuaternion(IK_INV_UPPER);
  if (Math.abs(IK_Z.dot(IK_CHEST_UP_IN_UPPER)) > 0.96) {
    IK_CHEST_UP_IN_UPPER.set(0, 0, -1).applyQuaternion(IK_INV_UPPER);
  }
  IK_X.crossVectors(IK_CHEST_UP_IN_UPPER, IK_Z).normalize();
  IK_Y.crossVectors(IK_Z, IK_X).normalize();
  IK_MAT.makeBasis(IK_X, IK_Y, IK_Z);
  foreArm.quaternion.setFromRotationMatrix(IK_MAT);

  // Place hand at end of foreArm; apply subtle pronation/supination per palm mode around bone Z axis
  hand.position.set(0, 0, l2);
  let rollZ = 0;
  let pitchX = 0;
  if (palm === 'up') {
    rollZ = side * 0.85;
  } else if (palm === 'push') {
    pitchX = -0.12;
  } else if (palm === 'flick') {
    pitchX = -0.14;
    rollZ = side * 0.25;
  } else if (palm === 'point') {
    rollZ = -side * 0.18;
    pitchX = -0.05;
  } else if (palm === 'steeple') {
    rollZ = -side * 0.72;
    pitchX = -0.35;
  }
  hand.rotation.set(pitchX, 0, rollZ);

  return { elbowLocal, wristLocal, clamped };
}

function getArmRestTargets(spec: RivalCharacterSpec): {
  readonly left: THREE.Vector3;
  readonly right: THREE.Vector3;
} {
  if (spec.armRestOverride) {
    return {
      left: new THREE.Vector3(...spec.armRestOverride.left),
      right: new THREE.Vector3(...spec.armRestOverride.right),
    };
  }
  switch (spec.body.armRest) {
    case 'rail':
      return {
        left: new THREE.Vector3(...RAIL_HAND_REST_L),
        right: new THREE.Vector3(...RAIL_HAND_REST_R),
      };
    case 'folded':
      return {
        left: new THREE.Vector3(-0.11, 0.195, 0.36),
        right: new THREE.Vector3(0.11, 0.175, 0.34),
      };
    case 'elbows':
      return {
        left: new THREE.Vector3(0.115, 0.172, 0.4),
        right: new THREE.Vector3(-0.115, 0.172, 0.4),
      };
    case 'steeple':
      return {
        left: new THREE.Vector3(0.055, 0.285, 0.31),
        right: new THREE.Vector3(-0.055, 0.285, 0.31),
      };
    case 'mug':
      return {
        left: new THREE.Vector3(0.07, 0.205, 0.35),
        right: new THREE.Vector3(-0.07, 0.205, 0.35),
      };
    case 'one-hand-rail':
      return {
        left: new THREE.Vector3(...RAIL_HAND_REST_L),
        right: new THREE.Vector3(-0.24, 0.195, 0.35),
      };
  }
}

/** Builds a tailored lathe torso + collar + shirt bib + shoulders + optional tie/buttons + fabric folds/AO. */
function buildTorsoGeometry(
  spec: RivalCharacterSpec,
  lod: FigureLod,
  shared: SharedFigureResources,
): THREE.BufferGeometry {
  const { width: w, height: h, depth: d, waist, shoulderDrop } = spec.body;
  const segs = lod === 0 ? 24 : 16;

  // Profile anchored so y = -0.34 is pelvis/base on cushion and y = +0.25*h is collar base
  // In chest local space (chest is at world y = +0.12 + hipsLift), y = -0.36 is world -0.24 (waist/seat cushion)
  const rHip = 0.235 * w;
  const rWaist = 0.245 * w * waist;
  const rChest = 0.275 * w;
  const rShoulder = 0.245 * w;
  const rCollar = 0.135 * Math.min(1.15, w);

  const profile = [
    new THREE.Vector2(0.0, -0.38),
    new THREE.Vector2(rHip * 0.96, -0.35),
    new THREE.Vector2(rWaist, -0.20),
    new THREE.Vector2(rChest, -0.02 * h),
    new THREE.Vector2(rShoulder, 0.16 * h - shoulderDrop * 0.5),
    new THREE.Vector2(rCollar, 0.24 * h),
    new THREE.Vector2(0.0, 0.25 * h),
  ];

  const latheRaw = new THREE.LatheGeometry(profile, segs);
  const torsoMain = placePart(latheRaw, spec.outfit.top, {
    scale: [1.0, 1.0, 0.76 * (d / w)],
  });
  latheRaw.dispose();

  applyFabricFoldsAndAo(torsoMain, {
    axis: 'y',
    creaseCoords: [-0.2, 0.08],
    seamCoords: [-0.34, 0.22 * h],
    foldAmplitude: 0.005,
    highlightCoord: 0.16 * h,
  });

  const parts: THREE.BufferGeometry[] = [torsoMain];

  // Collar ring
  const collarRaw = new THREE.CylinderGeometry(
    rCollar * 0.95,
    rCollar * 1.15,
    0.095,
    lod === 0 ? 14 : 10,
  );
  parts.push(
    placePart(collarRaw, spec.outfit.shirt, {
      pos: [0, 0.23 * h, 0.02],
    }),
  );
  collarRaw.dispose();

  // Front shirt bib
  const bibRaw = new THREE.BoxGeometry(0.13 * w, 0.23 * h, 0.055);
  parts.push(
    placePart(bibRaw, spec.outfit.shirt, {
      pos: [0, 0.10 * h, 0.175 * d],
      rot: [-0.08, 0, 0],
    }),
  );
  bibRaw.dispose();

  // Optional lapels
  if (spec.outfit.lapel !== undefined) {
    const lapelRaw = new THREE.BoxGeometry(0.048 * w, 0.21 * h, 0.035);
    for (const sx of [-1, 1]) {
      parts.push(
        placePart(lapelRaw, spec.outfit.lapel, {
          pos: [sx * 0.075 * w, 0.11 * h, 0.19 * d],
          rot: [-0.08, 0, sx * -0.22],
        }),
      );
    }
    lapelRaw.dispose();
  }

  // Tie or buttons
  if (spec.outfit.tie !== undefined) {
    const knotRaw = new THREE.SphereGeometry(0.032, 8, 6);
    parts.push(
      placePart(knotRaw, spec.outfit.tie, {
        pos: [0, 0.175 * h, 0.205 * d],
      }),
    );
    knotRaw.dispose();

    const bladeRaw = new THREE.ConeGeometry(0.036, 0.2 * h, 5);
    parts.push(
      placePart(bladeRaw, spec.outfit.tie, {
        pos: [0, 0.065 * h, 0.208 * d],
        rot: [Math.PI, 0, 0],
        scale: [1, 1, 0.45],
      }),
    );
    bladeRaw.dispose();
  } else {
    const btnColor = spec.outfit.button ?? 0x3b2c25;
    const btnRaw = new THREE.SphereGeometry(0.014, 6, 5);
    for (let i = 0; i < 3; i += 1) {
      parts.push(
        placePart(btnRaw, btnColor, {
          pos: [0, 0.11 * h - i * 0.075, 0.205 * d],
        }),
      );
    }
    btnRaw.dispose();
  }

  // Shoulder caps
  const shoulderCapRaw = shared.getTemplate(`shoulderCap:${lod}`, () =>
    new THREE.SphereGeometry(0.078, lod === 0 ? 10 : 8, lod === 0 ? 8 : 6),
  );
  for (const sx of [-1, 1]) {
    parts.push(
      placePart(shoulderCapRaw, spec.outfit.top, {
        pos: [sx * 0.25 * w, 0.12 - shoulderDrop, 0.01],
        scale: [1.0, 0.92, 0.96],
      }),
    );
  }

  if (spec.buildExtraTorsoParts) {
    parts.push(...spec.buildExtraTorsoParts(lod, shared));
  }

  return mergeParts(parts);
}

/** Builds upperArm lathe (along +Z from 0 to L1) + elbow cap sphere. */
function buildUpperArmGeometry(
  spec: RivalCharacterSpec,
  l1: number,
  lod: FigureLod,
  shared: SharedFigureResources,
): THREE.BufferGeometry {
  const segs = lod === 0 ? 10 : 8;
  const rStart = 0.042;
  const rEnd = 0.035;
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(rStart, 0.01),
    new THREE.Vector2(rStart * 0.96, l1 * 0.35),
    new THREE.Vector2((rStart + rEnd) * 0.5, l1 * 0.68),
    new THREE.Vector2(rEnd, l1),
    new THREE.Vector2(0.0, l1 + 0.005),
  ];
  const latheRaw = new THREE.LatheGeometry(profile, segs);
  latheRaw.rotateX(Math.PI / 2);

  const sleeve = placePart(latheRaw, spec.outfit.sleeve);
  latheRaw.dispose();

  applyFabricFoldsAndAo(sleeve, {
    axis: 'z',
    creaseCoords: [l1 * 0.85],
    foldAmplitude: 0.003,
  });

  const parts: THREE.BufferGeometry[] = [sleeve];

  // Optional bomber stripes (e.g. Điên)
  if (spec.outfit.sleeveStripe !== undefined) {
    const stripeRaw = new THREE.CylinderGeometry(rStart * 0.97, rStart * 0.95, 0.018, segs, 1, true);
    stripeRaw.rotateX(Math.PI / 2);
    parts.push(
      placePart(stripeRaw, spec.outfit.sleeveStripe, {
        pos: [0, 0, l1 * 0.42],
      }),
    );
    parts.push(
      placePart(stripeRaw, spec.outfit.sleeveStripe, {
        pos: [0, 0, l1 * 0.64],
      }),
    );
    stripeRaw.dispose();
  }

  // Elbow ball covering joint seam
  const elbowRaw = shared.getTemplate(`elbowBall:${lod}`, () =>
    new THREE.SphereGeometry(0.036, lod === 0 ? 8 : 6, lod === 0 ? 6 : 5),
  );
  parts.push(placePart(elbowRaw, spec.outfit.sleeve, { pos: [0, 0, l1] }));

  return mergeParts(parts);
}

/**
 * Builds merged forearm sleeve + cuff + sculpted hand (palm + 4 fingers + thumb)
 * in `hand` local space (origin at wrist, forearm extends backward to z = -L2,
 * palm + fingers extend forward to z = +0.09).
 */
function buildForeArmAndHandGeometry(
  spec: RivalCharacterSpec,
  l2: number,
  side: 1 | -1,
  lod: FigureLod,
  shared: SharedFigureResources,
): THREE.BufferGeometry {
  const segs = lod === 0 ? 10 : 8;
  const rElbow = 0.035;
  const rWrist = 0.028;

  // Forearm lathe from z = -l2 to z = -0.025
  const foreLen = Math.max(0.08, l2 - 0.025);
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(rElbow, 0.008),
    new THREE.Vector2(rElbow * 0.92, foreLen * 0.48),
    new THREE.Vector2(rWrist, foreLen),
    new THREE.Vector2(0.0, foreLen + 0.004),
  ];
  const latheRaw = new THREE.LatheGeometry(profile, segs);
  latheRaw.rotateX(Math.PI / 2);

  const foreArmMeshGeo = placePart(latheRaw, spec.outfit.sleeve, {
    pos: [0, 0, -l2],
  });
  latheRaw.dispose();

  applyFabricFoldsAndAo(foreArmMeshGeo, {
    axis: 'z',
    creaseCoords: [-l2 + 0.03, -0.055],
    seamCoords: [-0.035],
    foldAmplitude: 0.003,
  });

  const parts: THREE.BufferGeometry[] = [foreArmMeshGeo];

  // Cuff ring right behind wrist
  const cuffRaw = shared.getTemplate(`cuff:${lod}`, () => {
    const g = new THREE.CylinderGeometry(0.032, 0.036, 0.038, lod === 0 ? 10 : 8);
    g.rotateX(Math.PI / 2);
    return g;
  });
  parts.push(
    placePart(cuffRaw, spec.outfit.cuff, {
      pos: [0, 0.002, -0.028],
      scale: [1.08, 0.66, 1.0],
    }),
  );

  // Merged sculpted hand (palm + 4 fingers + thumb) using legacy sculpted proportions
  const palmRaw = shared.getTemplate(`palm:${lod}`, () =>
    new THREE.SphereGeometry(0.056, lod === 0 ? 10 : 7, lod === 0 ? 8 : 5),
  );
  parts.push(
    placePart(palmRaw, spec.outfit.hand, {
      pos: [0, 0.0, 0.02],
      scale: [1.14, 0.42, 1.12],
    }),
  );

  const fingerRaw = shared.getTemplate(`finger:${lod}`, () => {
    const g = new THREE.CapsuleGeometry(0.013, 0.036, lod === 0 ? 3 : 2, lod === 0 ? 6 : 4);
    g.rotateX(Math.PI / 2 + 0.08);
    return g;
  });
  for (let i = 0; i < 4; i += 1) {
    const lateral = (-1.5 + i) * 0.025;
    const zExt = 0.072 - Math.abs(-1.5 + i) * 0.004;
    parts.push(
      placePart(fingerRaw, spec.outfit.hand, {
        pos: [lateral, -0.003, zExt],
        rot: [0, (-1.5 + i) * 0.06, 0],
      }),
    );
  }

  // Thumb on inner side of hand (character left hand +X has thumb on -X inner side; right hand -X has thumb on +X inner side)
  const thumbRaw = shared.getTemplate(`thumb:${lod}`, () => {
    const g = new THREE.CapsuleGeometry(0.014, 0.03, lod === 0 ? 3 : 2, lod === 0 ? 6 : 4);
    g.rotateX(Math.PI / 2 + 0.06);
    return g;
  });
  parts.push(
    placePart(thumbRaw, spec.outfit.hand, {
      pos: [-side * 0.056, -0.002, 0.026],
      rot: [0, -side * 0.45, 0],
    }),
  );

  // Optional wristL props (Cáo's watch, Điên's wristband) merged into foreArmL
  if (side === 1 && spec.buildExtraWristLParts) {
    parts.push(...spec.buildExtraWristLParts(lod, shared));
  }
  if (spec.buildExtraForeArmParts) {
    parts.push(...spec.buildExtraForeArmParts(side, lod, shared));
  }

  return mergeParts(parts);
}

/** Builds merged eyelids mesh (both left and right lids in 1 mesh on `joints.lids`). */
function buildLidsGeometry(
  face: CharacterFaceSpec,
  lod: FigureLod,
): THREE.BufferGeometry {
  const segs = lod === 0 ? 10 : 7;
  const rL = (face.eyeRadiusL ?? 0.044) * 1.12;
  const rR = (face.eyeRadiusR ?? 0.044) * 1.12;
  const capL = new THREE.SphereGeometry(rL, segs, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const capR = new THREE.SphereGeometry(rR, segs, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);

  const partL = placePart(capL, face.lidColor, {
    pos: [face.eyePosL[0], face.eyePosL[1] + 0.006, face.eyePosL[2] + 0.004],
    rot: [-0.25, 0, 0],
  });
  const partR = placePart(capR, face.lidColor, {
    pos: [face.eyePosR[0], face.eyePosR[1] + 0.006, face.eyePosR[2] + 0.004],
    rot: [-0.25, 0, 0],
  });
  capL.dispose();
  capR.dispose();

  return mergeParts([partL, partR]);
}

/** Builds a single brow geometry centered at origin for `joints.browL` / `joints.browR`. */
function buildBrowGeometry(face: CharacterFaceSpec, lod: FigureLod): THREE.BufferGeometry {
  const radius = face.browThickness ?? 0.013;
  const len = face.browWidth ?? 0.072;
  const raw = new THREE.CapsuleGeometry(radius, len, 3, lod === 0 ? 6 : 5);
  raw.rotateZ(Math.PI / 2);
  const geo = placePart(raw, face.browColor);
  raw.dispose();
  return geo;
}

/** Builds the 6 MouthShape meshes on `joints.mouth` (strictly 1 visible at any time). */
function buildMouthMeshes(
  face: CharacterFaceSpec,
  lod: FigureLod,
  shared: SharedFigureResources,
  ownedGeometries: Set<THREE.BufferGeometry>,
): Record<MouthShape, THREE.Mesh> {
  const s = face.mouthScale ?? 1.0;
  const segs = lod === 0 ? 10 : 7;
  const radial = lod === 0 ? 6 : 5;
  const mouthCol = face.mouthColor;
  const lipCol = face.lipColor ?? mouthCol;
  const teethCol = face.teethColor ?? 0xffffff;

  const makeTube = (pts: readonly THREE.Vector3[], r: number, col: number): THREE.BufferGeometry => {
    const curve = new THREE.CatmullRomCurve3([...pts]);
    const raw = new THREE.TubeGeometry(curve, segs, r * s, radial, false);
    const geo = placePart(raw, col);
    raw.dispose();
    return geo;
  };

  // 1. flat
  const flatGeo = makeTube(
    [
      new THREE.Vector3(-0.048 * s, 0, -0.008 * s),
      new THREE.Vector3(0, 0, 0.006 * s),
      new THREE.Vector3(0.048 * s, 0, -0.008 * s),
    ],
    0.009,
    mouthCol,
  );

  // 2. smile
  const smileGeo = makeTube(
    [
      new THREE.Vector3(-0.052 * s, 0.014 * s, -0.01 * s),
      new THREE.Vector3(0, -0.01 * s, 0.008 * s),
      new THREE.Vector3(0.052 * s, 0.014 * s, -0.01 * s),
    ],
    0.009,
    mouthCol,
  );

  // 3. grin (wide smile with white teeth + dark border, especially expressive on Điên/Cá)
  const grinBackRaw = new THREE.BoxGeometry(0.115 * s, 0.044 * s, 0.02 * s);
  const grinBack = placePart(grinBackRaw, mouthCol, { pos: [0, -0.002 * s, -0.003 * s] });
  grinBackRaw.dispose();
  const grinTeethRaw = new THREE.BoxGeometry(0.098 * s, 0.028 * s, 0.022 * s);
  const grinTeeth = placePart(grinTeethRaw, teethCol, { pos: [0, 0.0, 0.003 * s] });
  grinTeethRaw.dispose();
  const grinGeo = mergeParts([grinBack, grinTeeth]);

  // 4. frown
  const frownGeo = makeTube(
    [
      new THREE.Vector3(-0.052 * s, -0.014 * s, -0.01 * s),
      new THREE.Vector3(0, 0.012 * s, 0.008 * s),
      new THREE.Vector3(0.052 * s, -0.014 * s, -0.01 * s),
    ],
    0.0095,
    mouthCol,
  );

  // 5. o (torus lip + dark inner sphere — matches Cá's O-mouth and scared/declare 'o')
  const oRingRaw = new THREE.TorusGeometry(0.032 * s, 0.013 * s, lod === 0 ? 8 : 6, lod === 0 ? 14 : 10);
  const oRing = placePart(oRingRaw, lipCol, { scale: [1.12, 0.84, 0.85] });
  oRingRaw.dispose();
  const oInnerRaw = new THREE.SphereGeometry(0.024 * s, 8, 6);
  const oInner = placePart(oInnerRaw, 0x2a181c, { pos: [0, 0, -0.006 * s], scale: [1, 0.72, 0.5] });
  oInnerRaw.dispose();
  const oGeo = mergeParts([oRing, oInner]);

  // 6. smirk (asymmetric crooked smile)
  const smirkGeo = makeTube(
    [
      new THREE.Vector3(-0.048 * s, -0.004 * s, -0.008 * s),
      new THREE.Vector3(0.005 * s, -0.002 * s, 0.008 * s),
      new THREE.Vector3(0.055 * s, 0.018 * s, -0.008 * s),
    ],
    0.009,
    mouthCol,
  );

  const geos: Record<MouthShape, THREE.BufferGeometry> = {
    flat: flatGeo,
    smile: smileGeo,
    grin: grinGeo,
    frown: frownGeo,
    o: oGeo,
    smirk: smirkGeo,
  };

  const meshes = {} as Record<MouthShape, THREE.Mesh>;
  for (const shape of MOUTH_SHAPES) {
    const geo = geos[shape];
    ownedGeometries.add(geo);
    const mesh = new THREE.Mesh(geo, shared.figureMatte);
    mesh.name = `Mouth_${shape}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.visible = false;
    meshes[shape] = mesh;
  }
  return meshes;
}

/**
 * Shared rig factory used by every rival character (P4b & P4c).
 * Builds the rigid joint hierarchy, custom-proportioned lathe torso, two-bone analytic IK arms,
 * merged sculpted hands, 7 expressions, 6 mouth meshes, inverted-hull head outline, idle cycles,
 * and non-blocking reaction choreography.
 */
export function buildRivalRig(
  spec: RivalCharacterSpec,
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  const ownedGeometries = new Set<THREE.BufferGeometry>();

  const root = new THREE.Group();
  root.name = toPascalCharacterName(spec.rivalId);
  root.userData.rivalDisplayName = spec.displayName;
  root.userData.rivalId = spec.rivalId;
  root.userData.lod = lod;
  if (spec.isPlaceholder) {
    root.userData.isPlaceholder = true;
  }

  const baseHipsY = -0.3 + spec.body.hipsLift;
  // Counter-balance seat hips Z for forward restLean so head stays centered in its seat column (§4.2)
  const baseHipsZ =
    (spec.body.restLean > 0 ? -Math.sin(spec.body.restLean) * 0.64 : 0) -
    (spec.body.recessZ ?? 0);
  const hips = new THREE.Group();
  hips.name = 'JointHips';
  hips.position.set(0, baseHipsY, baseHipsZ);
  root.add(hips);

  const spine = new THREE.Group();
  spine.name = 'JointSpine';
  spine.position.set(0, 0.18, 0);
  spine.rotation.x = spec.body.restLean;
  hips.add(spine);

  const chest = new THREE.Group();
  chest.name = 'JointChest';
  chest.position.set(0, 0.24, 0);
  spine.add(chest);

  // Separate breathing child group named `RivalChest` so chest scale never distorts head/arms
  // and `seatLayout.test.ts` projects strictly the torso vertices.
  const torsoBreathGroup = new THREE.Group();
  torsoBreathGroup.name = 'RivalChest';
  chest.add(torsoBreathGroup);

  const torsoGeo = buildTorsoGeometry(spec, lod, shared);
  ownedGeometries.add(torsoGeo);
  const torsoMesh = new THREE.Mesh(torsoGeo, shared.figureMatte);
  torsoMesh.name = 'TorsoMesh';
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoBreathGroup.add(torsoMesh);

  const baseNeckY = spec.body.neckLength * spec.body.height;
  const neck = new THREE.Group();
  neck.name = 'JointNeck';
  neck.position.set(0, baseNeckY, 0.03);
  chest.add(neck);

  const head = new THREE.Group();
  head.name = 'RivalHeadPivot';
  head.position.set(0, 0.06, 0);
  neck.add(head);

  const lids = new THREE.Group();
  lids.name = 'JointLids';
  head.add(lids);

  const browL = new THREE.Group();
  browL.name = 'JointBrowL';
  browL.position.set(...spec.face.browPosL);
  head.add(browL);

  const browR = new THREE.Group();
  browR.name = 'JointBrowR';
  browR.position.set(...spec.face.browPosR);
  head.add(browR);

  const mouth = new THREE.Group();
  mouth.name = 'JointMouth';
  mouth.position.set(...spec.face.mouthPos);
  head.add(mouth);

  // Two-bone arms in anatomical left (+X) / right (-X) space
  const armLenBase = 0.215 * Math.min(1.04, Math.max(1.0, spec.body.width));
  const l1 = armLenBase;
  const l2 = armLenBase;
  const shoulderX = 0.27 * spec.body.width;
  const baseShoulderY = Math.max(0.105, 0.12 - spec.body.shoulderDrop);

  const upperArmL = new THREE.Group();
  upperArmL.name = 'RivalSleeveLeft';
  const armX = skin.shoulderX(spec.rivalId, shoulderX);
  const armY = skin.shoulderY(spec.rivalId, baseShoulderY);
  upperArmL.position.set(armX, armY, 0.01);
  chest.add(upperArmL);

  const foreArmL = new THREE.Group();
  foreArmL.name = 'JointForeArmL';
  foreArmL.position.set(0, 0, l1);
  upperArmL.add(foreArmL);

  const handL = new THREE.Group();
  handL.name = 'RivalHandLeft';
  handL.position.set(0, 0, l2);
  foreArmL.add(handL);

  const upperArmR = new THREE.Group();
  upperArmR.name = 'RivalSleeveRight';
  upperArmR.position.set(-armX, armY, 0.01);
  chest.add(upperArmR);

  const foreArmR = new THREE.Group();
  foreArmR.name = 'JointForeArmR';
  foreArmR.position.set(0, 0, l1);
  upperArmR.add(foreArmR);

  const handR = new THREE.Group();
  handR.name = 'RivalHandRight';
  handR.position.set(0, 0, l2);
  foreArmR.add(handR);

  // Arm meshes
  const upperArmGeoL = buildUpperArmGeometry(spec, l1, lod, shared);
  const upperArmGeoR = buildUpperArmGeometry(spec, l1, lod, shared);
  ownedGeometries.add(upperArmGeoL);
  ownedGeometries.add(upperArmGeoR);

  const upperArmMeshL = new THREE.Mesh(upperArmGeoL, shared.figureMatte);
  upperArmMeshL.name = 'UpperArmMeshL';
  upperArmMeshL.castShadow = false;
  upperArmMeshL.receiveShadow = false;
  upperArmL.add(upperArmMeshL);

  const upperArmMeshR = new THREE.Mesh(upperArmGeoR, shared.figureMatte);
  upperArmMeshR.name = 'UpperArmMeshR';
  upperArmMeshR.castShadow = false;
  upperArmMeshR.receiveShadow = false;
  upperArmR.add(upperArmMeshR);

  const foreArmGeoL = buildForeArmAndHandGeometry(spec, l2, 1, lod, shared);
  const foreArmGeoR = buildForeArmAndHandGeometry(spec, l2, -1, lod, shared);
  ownedGeometries.add(foreArmGeoL);
  ownedGeometries.add(foreArmGeoR);

  const foreArmMeshL = new THREE.Mesh(foreArmGeoL, shared.figureMatte);
  foreArmMeshL.name = 'ForeArmMeshL';
  foreArmMeshL.castShadow = lod === 0;
  foreArmMeshL.receiveShadow = false;
  handL.add(foreArmMeshL);

  const foreArmMeshR = new THREE.Mesh(foreArmGeoR, shared.figureMatte);
  foreArmMeshR.name = 'ForeArmMeshR';
  foreArmMeshR.castShadow = lod === 0;
  foreArmMeshR.receiveShadow = false;
  handR.add(foreArmMeshR);

  // Prop slots (§1.1)
  const propHead = new THREE.Group();
  propHead.name = 'PropSlotHead';
  head.add(propHead);

  const propMouth = new THREE.Group();
  propMouth.name = 'PropSlotMouth';
  propMouth.position.set(-0.045, spec.face.mouthPos[1], spec.face.mouthPos[2]);
  head.add(propMouth);

  const propHandL = new THREE.Group();
  propHandL.name = 'PropSlotHandL';
  handL.add(propHandL);

  const propHandR = new THREE.Group();
  propHandR.name = 'PropSlotHandR';
  handR.add(propHandR);

  const propWristL = new THREE.Group();
  propWristL.name = 'PropSlotWristL';
  propWristL.position.set(0, 0, -0.025);
  handL.add(propWristL);

  const propChest = new THREE.Group();
  propChest.name = 'PropSlotChest';
  torsoBreathGroup.add(propChest);

  const propTable = new THREE.Group();
  propTable.name = 'PropSlotTable';
  root.add(propTable);

  const props: RivalPropSlots = {
    head: propHead,
    mouth: propMouth,
    handL: propHandL,
    handR: propHandR,
    wristL: propWristL,
    chest: propChest,
    table: propTable,
  };

  const joints: RivalFigureJoints = {
    root,
    hips,
    spine,
    chest,
    neck,
    head,
    lids,
    browL,
    browR,
    mouth,
    upperArmL,
    foreArmL,
    handL,
    upperArmR,
    foreArmR,
    handR,
    props,
  };

  // Lids, brows, and 6 mouth shapes
  const lidsGeo = buildLidsGeometry(spec.face, lod);
  ownedGeometries.add(lidsGeo);
  const lidsMesh = new THREE.Mesh(lidsGeo, shared.figureMatte);
  lidsMesh.name = 'LidsMesh';
  lidsMesh.castShadow = false;
  lidsMesh.receiveShadow = false;
  lids.add(lidsMesh);

  let browMeshL: THREE.Mesh | null = null;
  let browMeshR: THREE.Mesh | null = null;
  if (spec.face.hasBrows !== false) {
    const browGeoL = buildBrowGeometry(spec.face, lod);
    const browGeoR = buildBrowGeometry(spec.face, lod);
    ownedGeometries.add(browGeoL);
    ownedGeometries.add(browGeoR);
    browMeshL = new THREE.Mesh(browGeoL, shared.figureMatte);
    browMeshL.name = 'BrowMeshL';
    browMeshL.castShadow = false;
    browMeshL.receiveShadow = false;
    browL.add(browMeshL);

    browMeshR = new THREE.Mesh(browGeoR, shared.figureMatte);
    browMeshR.name = 'BrowMeshR';
    browMeshR.castShadow = false;
    browMeshR.receiveShadow = false;
    browR.add(browMeshR);
  }

  const mouthMeshes = buildMouthMeshes(spec.face, lod, shared, ownedGeometries);
  for (const shape of MOUTH_SHAPES) {
    mouth.add(mouthMeshes[shape]);
  }

  // Character-specific head and props
  const builtHead = spec.buildHeadAndProps({
    lod,
    shared,
    joints,
    torsoBreathGroup,
    ownedGeometries,
  });
  builtHead.headMesh.castShadow = true;
  builtHead.headMesh.receiveShadow = false;
  if (builtHead.runtime?.extraGeometries) {
    for (const g of builtHead.runtime.extraGeometries) {
      ownedGeometries.add(g);
    }
  }

  // Inverted-hull head outline (§1.5): shares geometry buffer (zero buffer duplication), scale 1.035 around head center
  const outlineSrc = builtHead.outlineSourceMesh ?? builtHead.headMesh;
  outlineSrc.geometry.computeBoundingBox();
  const headCenter = new THREE.Vector3();
  if (outlineSrc.geometry.boundingBox) {
    outlineSrc.geometry.boundingBox.getCenter(headCenter);
  }
  const outlineMesh = new THREE.Mesh(outlineSrc.geometry, shared.figureOutline);
  outlineMesh.name = 'HeadOutline';
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  const outlineScale = 1.035;
  outlineMesh.scale.setScalar(outlineScale);
  outlineMesh.position
    .copy(outlineSrc.position)
    .addScaledVector(headCenter, 1 - outlineScale);
  outlineMesh.visible = spec.lightHead || lod === 1;
  head.add(outlineMesh);

  // ---- Runtime animation & pose state ----
  const neutralMouth: MouthShape = spec.face.neutralMouth ?? 'flat';
  const neutralLids = spec.face.neutralLids ?? 0.1;
  const restHands = getArmRestTargets(spec);
  const torsoClearanceRadius = 0.23 * spec.body.width;

  let reducedMotion = false;
  let legacyDirectMode = false;
  let legacyDirectHeadYaw = 0;
  let legacyDirectHeadPitch = 0;
  let legacyLidOffset = 0;
  let legacyBrowLift = 0;

  let poseTarget: FigurePoseTarget = {
    lean: 0,
    twist: 0,
    lookAt: null,
    reachL: null,
    reachR: null,
    cardHold: 'none',
  };

  // Expression state with 180 ms smooth blend and optional hold timer
  let prevExpression: FigureExpression = 'neutral';
  let prevExprWeight = 1;
  let targetExpression: FigureExpression = 'neutral';
  let targetExprWeight = 1;
  let exprBlendMs = EXPRESSION_BLEND_MS;
  let exprHoldRemainingMs: number | null = null;
  let activeMouth: MouthShape = neutralMouth;

  const setVisibleMouth = (shape: MouthShape) => {
    activeMouth = shape;
    for (const s of MOUTH_SHAPES) {
      mouthMeshes[s].visible = s === shape;
    }
  };
  setVisibleMouth(neutralMouth);

  // Springs for smooth non-linear easing (§1.3)
  const headYawSpring: SpringScalar = { value: 0, velocity: 0 };
  const headPitchSpring: SpringScalar = { value: spec.idle.basePitch ?? 0, velocity: 0 };
  const headRollSpring: SpringScalar = { value: 0, velocity: 0 };
  const leanSpring: SpringScalar = { value: spec.body.restLean, velocity: 0 };
  const twistSpring: SpringScalar = { value: 0, velocity: 0 };

  let activeReaction: ActiveReactionState | null = null;
  let idleClockSec = 0;
  let blinkCycle = 0;
  let nextBlinkAtSec =
    spec.idle.blinkMinSec +
    deterministicHash01(`${spec.rivalId}:blink`, 0) * (spec.idle.blinkMaxSec - spec.idle.blinkMinSec);
  let blinkElapsedSec = -1;
  let doubleBlinkQueued = false;

  let fidgetCycle = 0;
  let nextFidgetAtSec =
    spec.idle.fidgetMinSec +
    deterministicHash01(`${spec.rivalId}:fidget`, 0) * (spec.idle.fidgetMaxSec - spec.idle.fidgetMinSec);
  let fidgetElapsedSec = -1;
  let fidgetDurationSec = 0.9;
  let fidgetKind = 0;

  // Scratch vectors (zero per-frame heap churn)
  const scratchTargetWorld = new THREE.Vector3();
  const scratchTargetLocal = new THREE.Vector3();
  const scratchChestInv = new THREE.Matrix4();
  const scratchRootInv = new THREE.Matrix4();
  const scratchHandLChest = new THREE.Vector3();
  const scratchHandRChest = new THREE.Vector3();
  const scratchHandLRoot = new THREE.Vector3();
  const scratchHandRRoot = new THREE.Vector3();
  const scratchHeadWorld = new THREE.Vector3();

  const applyExpressionTransforms = (
    browTiltL: number,
    browTiltR: number,
    browLiftL: number,
    browLiftR: number,
    lidsAmount: number,
    mouthShape: MouthShape,
  ) => {
    const clampedLids = clamp(lidsAmount, 0, 1);
    lids.position.y = (0.1 - clampedLids) * 0.022;
    lids.scale.y = 0.75 + clampedLids * 0.9;
    // Hide thin open-eye lid cap at neutral rest (<= 0.11) to stay cleanly <= 12 visible meshes at rest
    lidsMesh.visible = clampedLids > 0.11;

    // Character left (+X): positive browTilt tilts inner end (-X) DOWN => rotation.z = +tilt
    // Character right (-X): positive browTilt tilts inner end (+X) DOWN => rotation.z = -tilt
    browL.position.set(
      spec.face.browPosL[0],
      spec.face.browPosL[1] + browLiftL,
      spec.face.browPosL[2],
    );
    browL.rotation.z = browTiltL;

    browR.position.set(
      spec.face.browPosR[0],
      spec.face.browPosR[1] + browLiftR,
      spec.face.browPosR[2],
    );
    browR.rotation.z = -browTiltR;

    if (activeMouth !== mouthShape) {
      setVisibleMouth(mouthShape);
    }
  };

  const resolveExpressionValues = (
    expr: FigureExpression,
    weight: number,
    expScale: number,
  ): {
    browTiltL: number;
    browTiltR: number;
    browLiftL: number;
    browLiftR: number;
    lids: number;
    mouth: MouthShape;
    headPitch: number;
    lean: number;
  } => {
    const p = EXPRESSION_TABLE[expr];
    const w = clamp(weight, 0, 1);
    const scale = w * expScale;
    const baseLids = neutralLids;
    const exprLids = expr === 'neutral' ? baseLids : p.lids;
    return {
      browTiltL: p.browTiltL * scale,
      browTiltR: p.browTiltR * scale,
      browLiftL: p.browLiftL * scale,
      browLiftR: p.browLiftR * scale,
      lids: baseLids + (exprLids - baseLids) * w,
      mouth: expr === 'neutral' ? neutralMouth : w >= 0.25 ? p.mouth : neutralMouth,
      headPitch: p.headPitch * scale,
      lean: p.lean * scale,
    };
  };

  const solveArmsForCurrentBody = (
    handLRoot: THREE.Vector3,
    handRRoot: THREE.Vector3,
    palmL: FigureReach['palm'],
    palmR: FigureReach['palm'],
  ) => {
    // Update local chain hips -> spine -> chest so we can transform root-space hand targets into chest space
    hips.updateMatrix();
    spine.updateMatrix();
    chest.updateMatrix();
    const chestInRoot = new THREE.Matrix4()
      .multiplyMatrices(hips.matrix, spine.matrix)
      .multiply(chest.matrix);
    scratchChestInv.copy(chestInRoot).invert();

    scratchHandLChest.copy(handLRoot).applyMatrix4(scratchChestInv);
    scratchHandRChest.copy(handRRoot).applyMatrix4(scratchChestInv);

    // Target elbow height in chest space corresponding to root y ~0.175 (nearly level with rail wrist 0.168)
    const midRefRoot = new THREE.Vector3(0, 0.175, 0.2).applyMatrix4(scratchChestInv);
    const minElbowLocalY = midRefRoot.y;

    solveTwoBoneArmIk(
      upperArmL,
      foreArmL,
      handL,
      scratchHandLChest,
      l1,
      l2,
      1,
      minElbowLocalY,
      torsoClearanceRadius,
      palmL,
    );
    solveTwoBoneArmIk(
      upperArmR,
      foreArmR,
      handR,
      scratchHandRChest,
      l1,
      l2,
      -1,
      minElbowLocalY,
      torsoClearanceRadius,
      palmR,
    );
  };

  const restPalm: FigureReach['palm'] = spec.body.armRest === 'steeple' ? 'steeple' : 'down';

  // Initialize rest pose immediately so hands are planted on rail from frame 0
  const applyRestPoseNow = () => {
    const tiltInfo = builtHead.runtime?.getTiltState?.();
    const tiltLean = tiltInfo?.extraLean ?? 0;
    const tiltShoulder = tiltInfo?.extraShoulderDrop ?? 0;

    hips.position.set(0, baseHipsY, baseHipsZ);
    spine.rotation.set(clamp(spec.body.restLean + tiltLean, -0.18, 0.3), 0, 0);
    torsoBreathGroup.scale.set(1, 1, 1);
    neck.position.set(0, baseNeckY, 0.03);
    upperArmL.position.set(armX, armY - tiltShoulder, 0.01);
    upperArmR.position.set(-armX, armY - tiltShoulder, 0.01);
    head.rotation.set(spec.idle.basePitch ?? 0, 0, 0);
    solveArmsForCurrentBody(restHands.left, restHands.right, restPalm, restPalm);
    applyExpressionTransforms(0, 0, 0, 0, neutralLids, neutralMouth);
  };
  applyRestPoseNow();

  const buildBaseReactionOffset = (
    kind: FigureReactionKind,
    tNorm: number,
    ctx: FigureReactionContext,
    ampScale: number,
  ): ReactionPoseOffset => {
    const reachCurve =
      tNorm < 0.35
        ? Math.sin((tNorm / 0.35) * (Math.PI / 2))
        : tNorm < 0.65
          ? 1.0
          : Math.max(0, Math.cos(((tNorm - 0.65) / 0.35) * (Math.PI / 2)));
    const pulse = Math.sin(tNorm * Math.PI);
    const out: ReactionPoseOffset = {
      leanDelta: 0,
      twistDelta: 0,
      hipsYDelta: 0,
      headPitchDelta: 0,
      headYawDelta: 0,
      headRollDelta: 0,
      shoulderDelta: 0,
      chestScaleDelta: 0,
      reachLTarget: null,
      reachLWeight: 0,
      reachLPalm: 'down',
      reachRTarget: null,
      reachRWeight: 0,
      reachRPalm: 'down',
      handLOffset: new THREE.Vector3(),
      handROffset: new THREE.Vector3(),
      expression: null,
      expressionWeight: 0.8,
      mouthOverride: null,
      lidsOverride: null,
    };

    const own = ctx.frame.ownSeat;
    switch (kind) {
      case 'check': {
        // Tap right hand on rail (2 taps or 1 crisp tap)
        const tap = Math.abs(Math.sin(tNorm * Math.PI * 2)) * 0.028 * ampScale;
        out.handROffset.set(0, tap, 0.015 * pulse * ampScale);
        out.headPitchDelta = 0.04 * pulse * ampScale;
        break;
      }
      case 'call': {
        out.reachRTarget = own.betPos;
        out.reachRWeight = reachCurve * ampScale;
        out.reachRPalm = 'push';
        out.leanDelta = 0.05 * pulse * ampScale;
        break;
      }
      case 'bet':
      case 'raise': {
        out.reachRTarget = own.betPos;
        out.reachRWeight = reachCurve * ampScale;
        out.reachRPalm = 'push';
        out.leanDelta = 0.08 * pulse * ampScale;
        out.expression = 'focused';
        out.expressionWeight = 0.85;
        break;
      }
      case 'fold': {
        const foldCurve = tNorm < 0.5 ? Math.sin((tNorm / 0.5) * Math.PI) : 0;
        out.reachRTarget = own.muckPos;
        out.reachRWeight = foldCurve * ampScale;
        out.reachRPalm = 'flick';
        out.leanDelta = -0.05 * pulse * ampScale;
        out.expression = 'annoyed';
        out.expressionWeight = 0.6;
        break;
      }
      case 'all-in': {
        out.reachLTarget = own.betPos;
        out.reachLWeight = reachCurve * ampScale;
        out.reachLPalm = 'push';
        out.reachRTarget = own.betPos;
        out.reachRWeight = reachCurve * ampScale;
        out.reachRPalm = 'push';
        out.leanDelta = 0.11 * pulse * ampScale;
        out.expression = 'focused';
        out.expressionWeight = 1.0;
        break;
      }
      case 'win': {
        out.reachRTarget = own.stackPos;
        out.reachRWeight = reachCurve * 0.8 * ampScale;
        out.reachRPalm = 'up';
        out.headPitchDelta = -0.05 * pulse * ampScale;
        out.expression = 'happy';
        out.expressionWeight = 0.9;
        break;
      }
      case 'lose': {
        out.leanDelta = -0.06 * pulse * ampScale;
        out.headPitchDelta = 0.08 * pulse * ampScale;
        out.chestScaleDelta = -0.012 * pulse * ampScale;
        out.expression = 'annoyed';
        out.expressionWeight = 0.75;
        break;
      }
      case 'declare': {
        out.handROffset.set(-0.02, 0.065 * pulse * ampScale, 0.04 * pulse * ampScale);
        out.reachRPalm = 'point';
        out.leanDelta = 0.04 * pulse * ampScale;
        out.mouthOverride = 'o';
        break;
      }
    }
    return out;
  };

  /** Projects a world reach target into a safe, corridor-clamped root-local wrist target (§4.2). */
  const worldReachToRootTarget = (
    worldTarget: THREE.Vector3,
    restHand: THREE.Vector3,
    weight: number,
    seatCount: number,
    out: THREE.Vector3,
  ): void => {
    root.updateMatrixWorld(false);
    scratchRootInv.copy(root.matrixWorld).invert();
    scratchTargetLocal.copy(worldTarget).applyMatrix4(scratchRootInv);

    // Clamp lateral corridor (§4.2): narrower at crowded 8–10 seat tables so arms never cross into neighbours
    const maxLateral = seatCount >= 8 ? 0.28 : 0.36;
    scratchTargetLocal.x = clamp(scratchTargetLocal.x, -maxLateral, maxLateral);
    // Lift max 0.06 above felt and never dip below rail height when near rail
    const overRail = scratchTargetLocal.z < 0.56;
    const targetY = overRail
      ? Math.max(0.168, clamp(scratchTargetLocal.y + 0.05, 0.168, 0.24))
      : clamp(scratchTargetLocal.y + 0.055, 0.055, 0.22);
    scratchTargetLocal.y = targetY;
    // Clamp forward corridor so hands stay in own seat's corridor without ever touching board/pot
    const maxForwardZ = seatCount >= 8 ? 0.56 : 0.64;
    scratchTargetLocal.z = clamp(scratchTargetLocal.z, 0.22, maxForwardZ);

    out.lerpVectors(restHand, scratchTargetLocal, clamp(weight, 0, 1));
    // Guarantee wrist never dips into rail
    if (out.z < 0.52 && out.y < 0.168) {
      out.y = 0.168;
    }
  };

  const figure: RivalFigure = {
    rivalId: spec.rivalId,
    joints,

    setPoseTarget(target: Partial<FigurePoseTarget>): void {
      legacyDirectMode = false;
      poseTarget = {
        lean: target.lean !== undefined ? clamp(target.lean, -0.18, 0.3) : poseTarget.lean,
        twist: target.twist !== undefined ? clamp(target.twist, -0.35, 0.35) : poseTarget.twist,
        lookAt: target.lookAt !== undefined ? target.lookAt : poseTarget.lookAt,
        reachL: target.reachL !== undefined ? target.reachL : poseTarget.reachL,
        reachR: target.reachR !== undefined ? target.reachR : poseTarget.reachR,
        cardHold: target.cardHold !== undefined ? target.cardHold : poseTarget.cardHold,
      };
    },

    setExpression(
      expression: FigureExpression,
      opts?: { weight?: number; holdMs?: number },
    ): void {
      const nextWeight = clamp(opts?.weight ?? 1, 0, 1);
      if (reducedMotion) {
        prevExpression = expression;
        prevExprWeight = nextWeight;
        targetExpression = expression;
        targetExprWeight = nextWeight;
        exprBlendMs = EXPRESSION_BLEND_MS;
        exprHoldRemainingMs =
          expression === 'neutral' ? null : (opts?.holdMs ?? REDUCED_MOTION_HOLD_MS);
        const vals = resolveExpressionValues(expression, nextWeight, spec.expressiveness);
        applyExpressionTransforms(
          vals.browTiltL,
          vals.browTiltR,
          vals.browLiftL,
          vals.browLiftR,
          vals.lids,
          vals.mouth,
        );
        return;
      }

      if (expression !== targetExpression || Math.abs(nextWeight - targetExprWeight) > 1e-3) {
        prevExpression = targetExpression;
        prevExprWeight = targetExprWeight;
        targetExpression = expression;
        targetExprWeight = nextWeight;
        exprBlendMs = 0;
      }
      exprHoldRemainingMs = opts?.holdMs ?? null;
    },

    playReaction(kind: FigureReactionKind, ctx: FigureReactionContext): number {
      const baseDur = spec.reactionDurations[kind];
      builtHead.runtime?.onReaction?.(kind, ctx, reducedMotion);

      if (reducedMotion || ctx.frame.reducedMotion) {
        // §2.4: no motion, swap expression immediately for 900 ms then return to neutral
        const staticOffset = buildBaseReactionOffset(kind, 0.5, ctx, 1);
        spec.customizeReaction?.(kind, 0.5, builtHead.runtime?.getTiltState?.().amount ?? 0, staticOffset);
        const expr = staticOffset.expression ?? 'focused';
        figure.setExpression(expr, { weight: staticOffset.expressionWeight, holdMs: REDUCED_MOTION_HOLD_MS });
        if (staticOffset.mouthOverride) {
          setVisibleMouth(staticOffset.mouthOverride);
        }
        return baseDur;
      }

      activeReaction = {
        kind,
        durationMs: baseDur,
        elapsedMs: 0,
        ctx,
        prevLean: leanSpring.value,
        prevHeadPitch: headPitchSpring.value,
      };
      return baseDur;
    },

    setMood(mood: { tilt: 0 | 1 }): void {
      builtHead.runtime?.onMood?.(mood.tilt, reducedMotion);
      if (reducedMotion) {
        applyRestPoseNow();
        if (mood.tilt === 1 && spec.rivalId === 'nong') {
          const vals = resolveExpressionValues('angry', 1, 1);
          applyExpressionTransforms(0.45, 0.45, -0.012, -0.012, 0.3, 'frown');
          void vals;
        }
      }
    },

    setReducedMotion(on: boolean): void {
      reducedMotion = on;
      if (on) {
        activeReaction = null;
        blinkElapsedSec = -1;
        fidgetElapsedSec = -1;
        headYawSpring.value = 0;
        headYawSpring.velocity = 0;
        headPitchSpring.value = spec.idle.basePitch ?? 0;
        headPitchSpring.velocity = 0;
        headRollSpring.value = 0;
        headRollSpring.velocity = 0;
        const tiltInfo = builtHead.runtime?.getTiltState?.();
        leanSpring.value = clamp(spec.body.restLean + (tiltInfo?.extraLean ?? 0), -0.18, 0.3);
        leanSpring.velocity = 0;
        twistSpring.value = 0;
        twistSpring.velocity = 0;
        applyRestPoseNow();
        builtHead.runtime?.onMood?.((tiltInfo?.amount ?? 0) >= 0.5 ? 1 : 0, true);
      }
    },

    update(dtSec: number, frame: FigureFrameContext): void {
      const dt = Math.max(0, Math.min(dtSec, 0.1));
      const dtMs = dt * 1000;

      if (frame.reducedMotion && !reducedMotion) {
        figure.setReducedMotion(true);
      } else if (!frame.reducedMotion && reducedMotion) {
        figure.setReducedMotion(false);
      }

      // Outline mandatory for light heads at all seat counts, and for ALL rivals at 7–10 seats
      outlineMesh.visible = spec.lightHead || frame.seatCount >= 7;

      // In reduced motion: keep silhouette/rest pose completely invariant; only tick expression hold timer
      if (reducedMotion || frame.reducedMotion) {
        builtHead.runtime?.onUpdate?.(dt, frame, {
          reaction: null,
          expression: targetExpression,
          expressionWeight: targetExprWeight,
          fidgetPhase: 0,
          fidgetKind: 0,
          tiltAmount: builtHead.runtime?.getTiltState?.().amount ?? 0,
          reducedMotion: true,
        });
        if (exprHoldRemainingMs !== null) {
          exprHoldRemainingMs -= dtMs;
          if (exprHoldRemainingMs <= 0) {
            exprHoldRemainingMs = null;
            figure.setExpression('neutral', { weight: 1 });
          }
        }
        return;
      }

      idleClockSec += dt;

      // Update Nóng tilt or custom runtime first
      const tiltInfo = builtHead.runtime?.getTiltState?.();
      const tiltAmount = tiltInfo?.amount ?? 0;

      // 1. Reaction state
      let reactionOffset: ReactionPoseOffset | null = null;
      if (activeReaction) {
        activeReaction.elapsedMs += dtMs;
        if (activeReaction.elapsedMs >= activeReaction.durationMs) {
          activeReaction = null;
        } else {
          const tNorm = clamp(activeReaction.elapsedMs / activeReaction.durationMs, 0, 1);
          const crowdScale = frame.seatCount >= 8 ? 0.75 : 1.0;
          const charScale = spec.reactionScale ?? 1.0;
          const tiltScale = tiltInfo?.reactionAmpScale ?? 1.0;
          const fadeIn = clamp(activeReaction.elapsedMs / REACTION_CROSSFADE_MS, 0, 1);
          const totalAmp = crowdScale * charScale * tiltScale * fadeIn;
          reactionOffset = buildBaseReactionOffset(
            activeReaction.kind,
            tNorm,
            activeReaction.ctx,
            totalAmp,
          );
          spec.customizeReaction?.(activeReaction.kind, tNorm, tiltAmount, reactionOffset);
        }
      }

      // 2. Idle breathing (§3 per-character BPM & amplitude)
      const breathBpm = tiltInfo?.breathBpm ?? spec.idle.breathBpm;
      const breathAmp = tiltInfo?.breathAmp ?? spec.idle.breathAmp;
      const breathWave = Math.sin(frame.timeSec * (breathBpm / 60) * Math.PI * 2);

      // 3. Idle blinking (deterministic; skipped when spec.idle.noBlink is set)
      let blinkFactor = 0;
      const blinkDurSec = spec.idle.blinkDurationMs / 1000;
      if (spec.idle.noBlink) {
        blinkFactor = 0;
      } else if (blinkElapsedSec >= 0) {
        blinkElapsedSec += dt;
        if (blinkElapsedSec >= blinkDurSec) {
          if (doubleBlinkQueued) {
            doubleBlinkQueued = false;
            blinkElapsedSec = -0.06; // short gap before second blink
          } else {
            blinkElapsedSec = -1;
            blinkCycle += 1;
            const span = spec.idle.blinkMaxSec - spec.idle.blinkMinSec;
            nextBlinkAtSec =
              idleClockSec +
              spec.idle.blinkMinSec +
              deterministicHash01(`${spec.rivalId}:blink`, blinkCycle) * span;
          }
        } else {
          blinkFactor = Math.sin((blinkElapsedSec / blinkDurSec) * Math.PI);
        }
      } else if (blinkElapsedSec < -0.001 && blinkElapsedSec > -0.5) {
        blinkElapsedSec += dt;
        if (blinkElapsedSec >= 0) {
          blinkElapsedSec = 0;
        }
      } else if (idleClockSec >= nextBlinkAtSec) {
        blinkElapsedSec = 0;
        doubleBlinkQueued =
          Boolean(spec.idle.doubleBlink) &&
          deterministicHash01(`${spec.rivalId}:dblink`, blinkCycle) > 0.45;
      }

      // 4. Idle fidget (suppressed on non-active seats at >= 8 seats during Hero decision per §4.3)
      const suppressFidget = frame.seatCount >= 8 && frame.isHeroDecision;
      let fidgetPhase = 0;
      if (!suppressFidget && !activeReaction) {
        if (fidgetElapsedSec >= 0) {
          fidgetElapsedSec += dt;
          if (fidgetElapsedSec >= fidgetDurationSec) {
            fidgetElapsedSec = -1;
            fidgetCycle += 1;
            const span = spec.idle.fidgetMaxSec - spec.idle.fidgetMinSec;
            nextFidgetAtSec =
              idleClockSec +
              spec.idle.fidgetMinSec +
              deterministicHash01(`${spec.rivalId}:fidget`, fidgetCycle) * span;
          } else {
            fidgetPhase = clamp(fidgetElapsedSec / fidgetDurationSec, 0, 1);
          }
        } else if (idleClockSec >= nextFidgetAtSec) {
          fidgetElapsedSec = 0;
          fidgetKind = Math.floor(deterministicHash01(`${spec.rivalId}:fkind`, fidgetCycle) * 3);
          fidgetDurationSec =
            spec.idle.getFidgetDurationSec?.(fidgetKind) ??
            (spec.rivalId === 'da' ? 1.6 : spec.rivalId === 'dien' ? 0.55 : 0.9);
        }
      } else if (suppressFidget) {
        fidgetElapsedSec = -1;
      }

      // 5. Expression blending (180 ms, mouth swaps at 50%)
      if (exprHoldRemainingMs !== null) {
        exprHoldRemainingMs -= dtMs;
        if (exprHoldRemainingMs <= 0) {
          exprHoldRemainingMs = null;
          prevExpression = targetExpression;
          prevExprWeight = targetExprWeight;
          targetExpression = 'neutral';
          targetExprWeight = 1;
          exprBlendMs = 0;
        }
      }
      if (exprBlendMs < EXPRESSION_BLEND_MS) {
        exprBlendMs = Math.min(EXPRESSION_BLEND_MS, exprBlendMs + dtMs);
      }
      const blendT = clamp(exprBlendMs / EXPRESSION_BLEND_MS, 0, 1);
      const expScale = spec.expressiveness + (spec.rivalId === 'nong' ? tiltAmount * 0.2 : 0);

      const effectiveTargetExpr = reactionOffset?.expression ?? targetExpression;
      const effectiveTargetWeight = reactionOffset?.expression
        ? reactionOffset.expressionWeight
        : targetExprWeight;

      const fromVals = resolveExpressionValues(prevExpression, prevExprWeight, expScale);
      const toVals = resolveExpressionValues(effectiveTargetExpr, effectiveTargetWeight, expScale);

      const curBrowTiltL =
        fromVals.browTiltL + (toVals.browTiltL - fromVals.browTiltL) * blendT + tiltAmount * 0.45;
      const curBrowTiltR =
        fromVals.browTiltR + (toVals.browTiltR - fromVals.browTiltR) * blendT + tiltAmount * 0.45;
      const curBrowLiftL =
        fromVals.browLiftL +
        (toVals.browLiftL - fromVals.browLiftL) * blendT +
        legacyBrowLift -
        tiltAmount * 0.012;
      const curBrowLiftR =
        fromVals.browLiftR +
        (toVals.browLiftR - fromVals.browLiftR) * blendT +
        legacyBrowLift -
        tiltAmount * 0.012;
      const baseLids =
        fromVals.lids +
        (toVals.lids - fromVals.lids) * blendT +
        tiltAmount * 0.2 +
        legacyLidOffset;
      const curLids = reactionOffset?.lidsOverride ?? Math.max(baseLids, blinkFactor);
      const blendedMouth: MouthShape =
        reactionOffset?.mouthOverride ??
        (tiltAmount >= 0.5 && effectiveTargetExpr === 'neutral'
          ? 'frown'
          : blendT < 0.5
            ? fromVals.mouth
            : toVals.mouth);
      const exprHeadPitch = fromVals.headPitch + (toVals.headPitch - fromVals.headPitch) * blendT;
      const exprLean = fromVals.lean + (toVals.lean - fromVals.lean) * blendT;

      applyExpressionTransforms(
        curBrowTiltL,
        curBrowTiltR,
        curBrowLiftL,
        curBrowLiftR,
        curLids,
        blendedMouth,
      );

      // 6. Look-at & gaze calculation (§1.3)
      let desiredHeadYaw = legacyDirectHeadYaw;
      let desiredHeadPitch = legacyDirectHeadPitch;
      let desiredTwist = poseTarget.twist;
      let desiredHeadRoll = 0;

      let gazeTurnOverrideSec: number | null = null;
      if (!legacyDirectMode) {
        // Choose gaze world point from poseTarget.lookAt or character's gaze habit
        let lookWorld: THREE.Vector3 | null = poseTarget.lookAt;
        if (!lookWorld) {
          switch (spec.idle.gazeStyle) {
            case 'cards-pot':
              lookWorld = frame.lastAggressorHead ?? frame.potCenter;
              break;
            case 'pot-board':
              lookWorld = frame.boardCenter;
              desiredHeadRoll = Math.sin(frame.timeSec * 0.65) * 0.06;
              break;
            case 'track-active':
              lookWorld = frame.isHeroDecision
                ? frame.heroHead
                : (frame.activeSeatHead ?? frame.boardCenter);
              if (spec.rivalId === 'bay') {
                desiredHeadRoll = 0.06;
              }
              break;
            case 'stare-hero':
              lookWorld = frame.isHeroDecision
                ? frame.heroHead
                : (frame.lastAggressorHead ?? frame.activeSeatHead ?? frame.potCenter);
              break;
            case 'avoidant': {
              // Thỏ avoids eye contact: mostly looks down at own cards, glancing briefly (<= 0.4 s) at aggressor / Hero
              const aggWindow = (frame.timeSec % 4.5) < 0.4;
              const heroWindow = frame.isHeroDecision && (frame.timeSec % 6.0) < 0.45;
              if (aggWindow && (frame.lastAggressorHead || frame.activeSeatHead)) {
                lookWorld = frame.lastAggressorHead ?? frame.activeSeatHead;
                gazeTurnOverrideSec = 0.2;
              } else if (heroWindow) {
                lookWorld = frame.heroHead;
                gazeTurnOverrideSec = 0.2;
              } else {
                lookWorld = frame.ownSeat.cardPos;
                gazeTurnOverrideSec = 0.5;
              }
              break;
            }
            case 'darting': {
              const slot = Math.floor(frame.timeSec / 0.65) % 4;
              lookWorld =
                slot === 0
                  ? (frame.activeSeatHead ?? frame.potCenter)
                  : slot === 1
                    ? frame.potCenter
                    : slot === 2
                      ? frame.heroHead
                      : frame.boardCenter;
              break;
            }
          }
        }

        if (lookWorld) {
          root.updateMatrixWorld(false);
          scratchRootInv.copy(root.matrixWorld).invert();
          scratchTargetLocal.copy(lookWorld).applyMatrix4(scratchRootInv);
          scratchHeadWorld.set(0, baseHipsY + 0.18 + 0.24 + baseNeckY + 0.06, 0.03);
          const dx = scratchTargetLocal.x - scratchHeadWorld.x;
          const dy = scratchTargetLocal.y - scratchHeadWorld.y;
          const dz = scratchTargetLocal.z - scratchHeadWorld.z;
          const horiz = Math.hypot(dx, dz);
          const rawYaw = horiz > 1e-4 ? Math.atan2(dx, dz) : 0;
          const rawPitch = horiz > 1e-4 ? -Math.atan2(dy, horiz) : 0;

          const clampedYaw = clamp(rawYaw, -0.9, 0.9);
          const spillTwist = clamp(rawYaw - clampedYaw, -0.35, 0.35);
          desiredHeadYaw = clampedYaw;
          desiredHeadPitch = clamp(rawPitch + (spec.idle.basePitch ?? 0), -0.35, 0.45);
          desiredTwist = clamp(poseTarget.twist + spillTwist, -0.35, 0.35);
        } else {
          desiredHeadYaw = 0;
          desiredHeadPitch = spec.idle.basePitch ?? 0;
        }
      }

      // Apply springs
      const gazeTime = gazeTurnOverrideSec ?? spec.idle.gazeTurnSec;
      const targetLean = clamp(
        spec.body.restLean +
          (tiltInfo?.extraLean ?? 0) +
          poseTarget.lean +
          exprLean +
          (reactionOffset?.leanDelta ?? 0),
        -0.18,
        0.3,
      );
      const targetTwist = clamp(desiredTwist + (reactionOffset?.twistDelta ?? 0), -0.35, 0.35);

      const curLean = stepCriticallyDamped(leanSpring, targetLean, 0.14, dt);
      const curTwist = stepCriticallyDamped(twistSpring, targetTwist, gazeTime, dt);
      const curHeadYaw = stepCriticallyDamped(
        headYawSpring,
        clamp(desiredHeadYaw + (reactionOffset?.headYawDelta ?? 0), -0.9, 0.9),
        gazeTime,
        dt,
      );
      const curHeadPitch = stepCriticallyDamped(
        headPitchSpring,
        clamp(desiredHeadPitch + exprHeadPitch + (reactionOffset?.headPitchDelta ?? 0), -0.35, 0.45),
        gazeTime,
        dt,
      );
      const curHeadRoll = stepCriticallyDamped(
        headRollSpring,
        desiredHeadRoll + (reactionOffset?.headRollDelta ?? 0),
        gazeTime,
        dt,
      );

      // Idle knee bounce fidget for Điên
      const dienBounce =
        spec.rivalId === 'dien' && fidgetPhase > 0 && fidgetKind === 0
          ? Math.sin(fidgetPhase * Math.PI * 2) * 0.02
          : 0;

      // Apply body joint transforms
      hips.position.set(0, baseHipsY + (reactionOffset?.hipsYDelta ?? 0) + dienBounce, baseHipsZ);
      spine.rotation.set(curLean, curTwist, 0);

      const chestYScale = 1 + breathWave * breathAmp + (reactionOffset?.chestScaleDelta ?? 0);
      torsoBreathGroup.scale.set(1 + breathWave * breathAmp * 0.45, chestYScale, 1);
      neck.position.set(0, baseNeckY + breathWave * breathAmp * 0.45, 0.03);
      head.rotation.set(curHeadPitch, curHeadYaw, curHeadRoll);

      const shDrop = (tiltInfo?.extraShoulderDrop ?? 0) + (reactionOffset?.shoulderDelta ?? 0);
      upperArmL.position.set(armX, armY - shDrop, 0.01);
      upperArmR.position.set(-armX, armY - shDrop, 0.01);

      // 7. Two-bone arm IK targets (rest + cardHold + poseTarget.reach + reaction + fidget)
      scratchHandLRoot.copy(restHands.left);
      scratchHandRRoot.copy(restHands.right);
      let palmL: FigureReach['palm'] = restPalm;
      let palmR: FigureReach['palm'] = restPalm;

      // Card hold cover/peek
      if (poseTarget.cardHold === 'cover' || poseTarget.cardHold === 'peek') {
        scratchTargetWorld.copy(frame.ownSeat.cardPos);
        scratchTargetWorld.y += 0.035;
        worldReachToRootTarget(scratchTargetWorld, restHands.left, 0.65, frame.seatCount, scratchHandLRoot);
      }

      // Explicit poseTarget reaches
      if (poseTarget.reachL && poseTarget.reachL.weight > 0.001) {
        worldReachToRootTarget(
          poseTarget.reachL.target,
          restHands.left,
          poseTarget.reachL.weight,
          frame.seatCount,
          scratchHandLRoot,
        );
        palmL = poseTarget.reachL.palm;
      }
      if (poseTarget.reachR && poseTarget.reachR.weight > 0.001) {
        worldReachToRootTarget(
          poseTarget.reachR.target,
          restHands.right,
          poseTarget.reachR.weight,
          frame.seatCount,
          scratchHandRRoot,
        );
        palmR = poseTarget.reachR.palm;
      }

      // Reaction reaches & hand offsets
      if (reactionOffset) {
        if (reactionOffset.reachLTarget && reactionOffset.reachLWeight > 0.001) {
          worldReachToRootTarget(
            reactionOffset.reachLTarget,
            restHands.left,
            reactionOffset.reachLWeight,
            frame.seatCount,
            scratchHandLRoot,
          );
          palmL = reactionOffset.reachLPalm;
        }
        if (reactionOffset.reachRTarget && reactionOffset.reachRWeight > 0.001) {
          worldReachToRootTarget(
            reactionOffset.reachRTarget,
            restHands.right,
            reactionOffset.reachRWeight,
            frame.seatCount,
            scratchHandRRoot,
          );
          palmR = reactionOffset.reachRPalm;
        }
        scratchHandLRoot.add(reactionOffset.handLOffset);
        scratchHandRRoot.add(reactionOffset.handROffset);
      } else if (fidgetPhase > 0) {
        // Subtle idle hand fidgets per character
        const fp = Math.sin(fidgetPhase * Math.PI);
        if (spec.rivalId === 'ca') {
          // Pick sunflower seed toward mouth
          scratchHandRRoot.x += 0.14 * fp;
          scratchHandRRoot.y += 0.22 * fp;
          scratchHandRRoot.z -= 0.08 * fp;
        } else if (spec.rivalId === 'cao') {
          // Glance at left wrist watch
          scratchHandLRoot.y += 0.06 * fp;
          scratchHandLRoot.z -= 0.04 * fp;
        } else if (spec.rivalId === 'dien' && fidgetKind === 1) {
          // Drum right fingers on rail
          scratchHandRRoot.y += Math.abs(Math.sin(fidgetPhase * Math.PI * 4)) * 0.02;
        } else if (spec.rivalId === 'nong') {
          // Tap fingers impatiently
          const taps = tiltAmount > 0.5 ? 6 : 3;
          scratchHandRRoot.y += Math.abs(Math.sin(fidgetPhase * Math.PI * taps)) * 0.018;
        } else if (spec.rivalId === 'dai-gia') {
          if (fidgetKind !== 2) {
            // Cigar puff: bring cigar hand toward mouth
            scratchHandRRoot.x += 0.14 * fp;
            scratchHandRRoot.y += 0.25 * fp;
            scratchHandRRoot.z -= 0.14 * fp;
          } else {
            // Ring spin / admire hand
            scratchHandRRoot.y += 0.03 * fp;
            palmR = 'up';
          }
        } else if (spec.rivalId === 'tho') {
          if (fidgetKind === 0) {
            // Pull hoodie drawstring briefly
            scratchHandRRoot.x += 0.04 * fp;
            scratchHandRRoot.y += 0.11 * fp;
            scratchHandRRoot.z -= 0.09 * fp;
          } else if (fidgetKind === 1) {
            // Sip warm milk mug with both hands
            scratchHandLRoot.y += 0.16 * fp;
            scratchHandLRoot.z -= 0.12 * fp;
            scratchHandRRoot.y += 0.16 * fp;
            scratchHandRRoot.z -= 0.12 * fp;
          }
        } else if (spec.rivalId === 'bay' && fidgetKind === 2) {
          // Subtle steeple fingertip tap
          scratchHandLRoot.y += Math.abs(Math.sin(fidgetPhase * Math.PI * 2)) * 0.012;
          scratchHandRRoot.y += Math.abs(Math.sin(fidgetPhase * Math.PI * 2)) * 0.012;
        }
      }

      solveArmsForCurrentBody(scratchHandLRoot, scratchHandRRoot, palmL, palmR);

      // 8. Character-specific per-frame runtime (Nóng lid/steam/color, Cá fins, Sói ears/toothpick, Điên sparks)
      builtHead.runtime?.onUpdate?.(dt, frame, {
        reaction: activeReaction,
        expression: effectiveTargetExpr,
        expressionWeight: effectiveTargetWeight,
        fidgetPhase,
        fidgetKind,
        tiltAmount,
        reducedMotion: false,
      });
    },

    applyLegacyPose(opts): void {
      legacyDirectMode = true;
      legacyDirectHeadYaw = opts.headRotY;
      legacyDirectHeadPitch = opts.headRotX;
      legacyLidOffset = opts.lidOffset ?? 0;
      legacyBrowLift = opts.browLift ?? 0;

      const tiltInfo = builtHead.runtime?.getTiltState?.();
      const totalLean = clamp(spec.body.restLean + (tiltInfo?.extraLean ?? 0) + opts.lean, -0.18, 0.3);
      spine.rotation.set(totalLean, 0, 0);
      head.rotation.set(opts.headRotX, opts.headRotY, 0);

      // Keep hands planted on rail when leaning in Drill / legacy mode
      solveArmsForCurrentBody(restHands.left, restHands.right, restPalm, restPalm);

      const browTilt = opts.nongBrowTilt ?? 0;
      applyExpressionTransforms(
        browTilt,
        browTilt,
        legacyBrowLift,
        legacyBrowLift,
        clamp(neutralLids + legacyLidOffset * 4, 0, 1),
        neutralMouth,
      );

      builtHead.runtime?.onLegacyPose?.({
        nongLidTilt: opts.nongLidTilt,
        nongSteamScale: opts.nongSteamScale,
        nongBrowTilt: opts.nongBrowTilt,
      });
    },

    applyExternalBreathing(timeSec: number | null, seatIndex: number): void {
      if (timeSec === null || reducedMotion) {
        torsoBreathGroup.scale.set(1, 1, 1);
        neck.position.y = baseNeckY;
        return;
      }
      const wave = Math.sin(timeSec * 1.9 + seatIndex * 1.15);
      const amp = Math.max(spec.idle.breathAmp, 0.014);
      torsoBreathGroup.scale.set(1 + wave * amp * 0.5, 1 + wave * amp, 1);
      neck.position.y = baseNeckY + wave * amp * 0.5;
    },

    hasActiveTransition(): boolean {
      return (
        activeReaction !== null ||
        exprBlendMs < EXPRESSION_BLEND_MS ||
        Boolean(builtHead.runtime?.getTiltState?.().isRamping)
      );
    },

    dispose(): void {
      for (const geo of ownedGeometries) {
        geo.dispose();
      }
      ownedGeometries.clear();
    },
  };

  return figure;
}
