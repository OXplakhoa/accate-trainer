import * as THREE from './smoothGeometry';
import type { RivalId } from '../../../engine';
import type { SceneRival } from '../contract';
import { buildHeroPresence } from './characterBuilders';
import type {
  FigureFrameContext,
  FigureReactionContext,
  FigureReactionKind,
  RivalFigure,
} from './figures/rivalRig';
import {
  createSharedFigureResources,
  type FigureLod,
} from './figures/sharedFigureResources';
import {
  getLiveCharacterPose,
  lerpCharacterPose,
  PHASE_CHARACTER_POSES,
  resolveRivalPose,
  type CharacterPoseState,
} from './motion';
import { buildRivalFigure, selectFigureLod } from './rivalRegistry';
import {
  computeSeatLayouts,
  FOUR_SEAT_LAYOUTS,
  type SeatLayout,
  type SeatLayoutMap,
} from './seatLayout';

export {
  getLiveCharacterPose,
  lerpCharacterPose,
  PHASE_CHARACTER_POSES,
  type CharacterPoseState,
};

export interface CharactersRig {
  readonly root: THREE.Group;
  readonly applyPose: (pose: CharacterPoseState) => void;
  /** Applies gentle per-seat breathing while keeping rival hands planted on the rail. Pass `null` to reset (reducedMotion). */
  readonly applyBreathing: (timeSec: number | null) => void;
  readonly setOccupiedRivals: (occupiedRivals: readonly SceneRival[]) => void;
  readonly setSeatLayouts: (
    rivalIdsInTableOrder: readonly RivalId[],
    layouts: SeatLayoutMap,
  ) => void;
  // P4b shared rig API (§1.7)
  readonly figures: ReadonlyMap<RivalId, RivalFigure>;
  readonly react: (
    rivalId: RivalId,
    kind: FigureReactionKind,
    ctx?: Partial<FigureReactionContext>,
  ) => number;
  readonly setRivalMood: (rivalId: RivalId, mood: { tilt: 0 | 1 }) => void;
  readonly setReducedMotion: (on: boolean) => void;
  readonly update: (dtSec: number, frame: Omit<FigureFrameContext, 'ownSeat'>) => void;
  readonly hasActiveTransitions: () => boolean;
  readonly dispose: () => void;
}

const MAX_CONCURRENT_CROWD_REACTIONS = 3;

function makeOwnSeatVectors(layout: SeatLayout): FigureFrameContext['ownSeat'] {
  return {
    betPos: new THREE.Vector3(layout.betPos[0], 0.01, layout.betPos[1]),
    stackPos: new THREE.Vector3(layout.stackPos[0], 0.01, layout.stackPos[1]),
    cardPos: new THREE.Vector3(layout.cardPos[0], layout.cardPos[1], layout.cardPos[2]),
    muckPos: new THREE.Vector3(layout.muckPos[0], layout.muckPos[1], layout.muckPos[2]),
  };
}

export function buildCharacters(
  initialRivals: readonly RivalId[] = ['ca', 'cao', 'nong'],
): CharactersRig {
  const root = new THREE.Group();
  root.name = 'Characters';

  const shared = createSharedFigureResources();
  const figureMap = new Map<RivalId, RivalFigure>();
  const figureLodMap = new Map<RivalId, FigureLod>();
  const seatLayoutsByRival = new Map<RivalId, SeatLayout>();
  const ownSeatVectors = new Map<RivalId, FigureFrameContext['ownSeat']>();
  const emptyOwnSeat: FigureFrameContext['ownSeat'] = {
    betPos: new THREE.Vector3(),
    stackPos: new THREE.Vector3(),
    cardPos: new THREE.Vector3(),
    muckPos: new THREE.Vector3(),
  };
  const scratchFrame: { -readonly [K in keyof FigureFrameContext]: FigureFrameContext[K] } = {
    timeSec: 0,
    activeSeatHead: null,
    lastAggressorHead: null,
    heroHead: new THREE.Vector3(0, 0.72, 1.8),
    potCenter: new THREE.Vector3(0, 0.04, 0.1),
    boardCenter: new THREE.Vector3(0, 0.02, -0.22),
    ownSeat: emptyOwnSeat,
    isHeroDecision: false,
    seatCount: initialRivals.length + 1,
    reducedMotion: false,
  };
  const activeReactionQueue: RivalId[] = [];
  const moodByRival = new Map<RivalId, 0 | 1>();

  let currentOrder: readonly RivalId[] = [];
  let currentLod: FigureLod = selectFigureLod(initialRivals.length + 1);
  let lastPose: CharacterPoseState = PHASE_CHARACTER_POSES.arrival;
  let reducedMotion = false;
  let lastFrameBase: Omit<FigureFrameContext, 'ownSeat'> | null = null;
  let disposed = false;

  const hero = buildHeroPresence();
  root.add(hero);

  const removeAndDisposeFigure = (rivalId: RivalId) => {
    const existing = figureMap.get(rivalId);
    if (!existing) return;
    root.remove(existing.joints.root);
    existing.dispose();
    figureMap.delete(rivalId);
    figureLodMap.delete(rivalId);
  };

  const ensureFigure = (rivalId: RivalId, layout: SeatLayout, lod: FigureLod): RivalFigure => {
    seatLayoutsByRival.set(rivalId, layout);
    ownSeatVectors.set(rivalId, makeOwnSeatVectors(layout));

    const existing = figureMap.get(rivalId);
    const existingLod = figureLodMap.get(rivalId);
    if (existing && existingLod === lod) {
      existing.joints.root.position.set(
        layout.characterPos[0],
        layout.characterPos[1],
        layout.characterPos[2],
      );
      existing.joints.root.rotation.y = layout.characterRotY;
      return existing;
    }

    if (existing) {
      removeAndDisposeFigure(rivalId);
    }

    const built = buildRivalFigure(rivalId, layout, shared, lod);
    figureMap.set(rivalId, built.figure);
    figureLodMap.set(rivalId, lod);
    root.add(built.group);

    built.figure.setReducedMotion(reducedMotion);
    const savedTilt = moodByRival.get(rivalId);
    if (savedTilt !== undefined) {
      built.figure.setMood({ tilt: savedTilt });
    }
    return built.figure;
  };

  const applyPoseToFigure = (figure: RivalFigure, pose: CharacterPoseState) => {
    const seatPose = resolveRivalPose(pose, figure.rivalId);
    figure.applyLegacyPose?.({
      lean: seatPose.lean,
      headRotY: seatPose.headRotY,
      headRotX: seatPose.headRotX,
      lidOffset: figure.rivalId === 'ca' ? pose.caLidOffset : undefined,
      browLift: figure.rivalId === 'cao' ? pose.caoBrowLift : undefined,
      nongLidTilt: figure.rivalId === 'nong' ? pose.nongLidTilt : undefined,
      nongSteamScale: figure.rivalId === 'nong' ? pose.nongSteamScale : undefined,
      nongBrowTilt: figure.rivalId === 'nong' ? pose.nongBrowTilt : undefined,
    });
  };

  const applyPose = (pose: CharacterPoseState) => {
    lastPose = pose;
    for (const fig of figureMap.values()) {
      applyPoseToFigure(fig, pose);
    }
  };

  const applyBreathing = (timeSec: number | null) => {
    for (let i = 0; i < currentOrder.length; i += 1) {
      const rivalId = currentOrder[i]!;
      const fig = figureMap.get(rivalId);
      if (!fig) continue;
      fig.applyExternalBreathing?.(timeSec, i);
    }
  };

  const setSeatLayouts = (
    rivalIdsInTableOrder: readonly RivalId[],
    layouts: SeatLayoutMap,
  ) => {
    currentOrder = [...rivalIdsInTableOrder];
    const occupied = new Set<RivalId>(rivalIdsInTableOrder);
    const nextLod = selectFigureLod(rivalIdsInTableOrder.length + 1);
    const lodChanged = nextLod !== currentLod;
    currentLod = nextLod;

    // Dispose any rivals no longer seated or built at a stale LOD so 4 -> 10 -> 4 leaks 0 geometries
    for (const id of [...figureMap.keys()]) {
      if (!occupied.has(id) || (lodChanged && figureLodMap.get(id) !== nextLod)) {
        removeAndDisposeFigure(id);
      }
    }

    for (const rivalId of rivalIdsInTableOrder) {
      const layout = layouts[rivalId];
      if (!layout) continue;
      const fig = ensureFigure(rivalId, layout, nextLod);
      fig.joints.root.visible = true;
      applyPoseToFigure(fig, lastPose);
    }
  };

  const setOccupiedRivals = (occupiedRivals: readonly SceneRival[]) => {
    const allClassic =
      occupiedRivals.length <= 3 &&
      occupiedRivals.every((r) => r === 'ca' || r === 'cao' || r === 'nong');
    if (allClassic) {
      setSeatLayouts(occupiedRivals, FOUR_SEAT_LAYOUTS);
      return;
    }
    const layouts = computeSeatLayouts(occupiedRivals);
    setSeatLayouts(occupiedRivals, layouts);
  };

  const react = (
    rivalId: RivalId,
    kind: FigureReactionKind,
    ctx?: Partial<FigureReactionContext>,
  ): number => {
    const fig = figureMap.get(rivalId);
    if (!fig) return 0;

    const ownSeat = ownSeatVectors.get(rivalId) ?? emptyOwnSeat;

    const baseFrame: Omit<FigureFrameContext, 'ownSeat'> = lastFrameBase ?? {
      timeSec: 0,
      activeSeatHead: null,
      lastAggressorHead: null,
      heroHead: new THREE.Vector3(0, 0.72, 1.8),
      potCenter: new THREE.Vector3(0, 0.04, 0.1),
      boardCenter: new THREE.Vector3(0, 0.02, -0.22),
      isHeroDecision: false,
      seatCount: currentOrder.length + 1,
      reducedMotion,
    };

    const frame: FigureFrameContext = ctx?.frame ?? {
      ...baseFrame,
      ownSeat,
    };

    // §4.3: at >= 8 seats, cap concurrent active reactions to 3 (oldest drops to static expression)
    if (frame.seatCount >= 8) {
      const existingIdx = activeReactionQueue.indexOf(rivalId);
      if (existingIdx >= 0) {
        activeReactionQueue.splice(existingIdx, 1);
      }
      activeReactionQueue.push(rivalId);
      while (activeReactionQueue.length > MAX_CONCURRENT_CROWD_REACTIONS) {
        const oldest = activeReactionQueue.shift()!;
        if (oldest !== rivalId) {
          const oldFig = figureMap.get(oldest);
          oldFig?.setExpression('neutral', { weight: 1 });
        }
      }
    }

    return fig.playReaction(kind, {
      frame,
      amount: ctx?.amount,
      isAllInSized: ctx?.isAllInSized,
    });
  };

  const setRivalMood = (rivalId: RivalId, mood: { tilt: 0 | 1 }) => {
    moodByRival.set(rivalId, mood.tilt);
    const fig = figureMap.get(rivalId);
    fig?.setMood(mood);
  };

  const setReducedMotion = (on: boolean) => {
    reducedMotion = on;
    for (const fig of figureMap.values()) {
      fig.setReducedMotion(on);
    }
  };

  const update = (dtSec: number, frame: Omit<FigureFrameContext, 'ownSeat'>) => {
    lastFrameBase = frame;
    if (frame.reducedMotion !== reducedMotion) {
      setReducedMotion(frame.reducedMotion);
    }
    scratchFrame.timeSec = frame.timeSec;
    scratchFrame.activeSeatHead = frame.activeSeatHead;
    scratchFrame.lastAggressorHead = frame.lastAggressorHead;
    scratchFrame.heroHead = frame.heroHead;
    scratchFrame.potCenter = frame.potCenter;
    scratchFrame.boardCenter = frame.boardCenter;
    scratchFrame.isHeroDecision = frame.isHeroDecision;
    scratchFrame.seatCount = frame.seatCount;
    scratchFrame.reducedMotion = frame.reducedMotion;
    for (const rivalId of currentOrder) {
      const fig = figureMap.get(rivalId);
      if (!fig) continue;
      scratchFrame.ownSeat = ownSeatVectors.get(rivalId) ?? emptyOwnSeat;
      fig.update(dtSec, scratchFrame);
    }
  };

  const hasActiveTransitions = (): boolean => {
    for (const fig of figureMap.values()) {
      if (fig.hasActiveTransition?.()) {
        return true;
      }
    }
    return false;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const id of [...figureMap.keys()]) {
      removeAndDisposeFigure(id);
    }
    shared.dispose();
  };

  const initialLayouts = computeSeatLayouts(initialRivals);
  setSeatLayouts(initialRivals, initialLayouts);
  applyPose(PHASE_CHARACTER_POSES.arrival);

  return {
    root,
    applyPose,
    applyBreathing,
    setOccupiedRivals,
    setSeatLayouts,
    figures: figureMap,
    react,
    setRivalMood,
    setReducedMotion,
    update,
    hasActiveTransitions,
    dispose,
  };
}
