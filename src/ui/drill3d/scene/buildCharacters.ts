import * as THREE from 'three';
import type { RivalId } from '../../../engine';
import type { SceneRival } from '../contract';
import {
  buildHeroPresence,
  createSharedRivalResources,
  type RivalFigureRig,
} from './characterBuilders';
import {
  getLiveCharacterPose,
  lerpCharacterPose,
  PHASE_CHARACTER_POSES,
  resolveRivalPose,
  type CharacterPoseState,
} from './motion';
import { buildRivalFigure } from './rivalRegistry';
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
}

export function buildCharacters(
  initialRivals: readonly RivalId[] = ['ca', 'cao', 'nong'],
): CharactersRig {
  const root = new THREE.Group();
  root.name = 'Characters';

  const shared = createSharedRivalResources();
  const rigs = new Map<RivalId, RivalFigureRig>();
  let currentOrder: readonly RivalId[] = [];
  let lastPose: CharacterPoseState = PHASE_CHARACTER_POSES.arrival;

  const hero = buildHeroPresence();
  root.add(hero);

  const ensureFigure = (rivalId: RivalId, layout: SeatLayout): RivalFigureRig => {
    const existing = rigs.get(rivalId);
    if (existing) {
      existing.group.position.set(
        layout.characterPos[0],
        layout.characterPos[1],
        layout.characterPos[2],
      );
      existing.group.rotation.y = layout.characterRotY;
      return existing;
    }
    const created = buildRivalFigure(rivalId, layout, shared);
    rigs.set(rivalId, created);
    root.add(created.group);
    return created;
  };

  const applyPoseToRig = (rig: RivalFigureRig, pose: CharacterPoseState) => {
    const seatPose = resolveRivalPose(pose, rig.rivalId);
    rig.leanPivot.rotation.x = seatPose.lean;
    rig.headPivot.rotation.y = seatPose.headRotY;
    rig.headPivot.rotation.x = seatPose.headRotX;
    rig.applyExpression?.(pose);
  };

  const applyPose = (pose: CharacterPoseState) => {
    lastPose = pose;
    for (const rig of rigs.values()) {
      applyPoseToRig(rig, pose);
    }
  };

  const applyBreathing = (timeSec: number | null) => {
    for (let i = 0; i < currentOrder.length; i += 1) {
      const rivalId = currentOrder[i]!;
      const rig = rigs.get(rivalId);
      if (!rig) {
        continue;
      }
      if (timeSec === null) {
        rig.chestGroup.scale.set(1, 1, 1);
        rig.headPivot.position.y = rig.baseHeadY;
      } else {
        const wave = Math.sin(timeSec * 1.9 + i * 1.15);
        rig.chestGroup.scale.set(1 + wave * 0.008, 1 + wave * 0.018, 1);
        rig.headPivot.position.y = rig.baseHeadY + wave * 0.009;
      }
    }
  };

  const setSeatLayouts = (
    rivalIdsInTableOrder: readonly RivalId[],
    layouts: SeatLayoutMap,
  ) => {
    currentOrder = [...rivalIdsInTableOrder];
    const occupied = new Set<RivalId>(rivalIdsInTableOrder);

    for (const rivalId of rivalIdsInTableOrder) {
      const layout = layouts[rivalId];
      if (!layout) {
        continue;
      }
      const rig = ensureFigure(rivalId, layout);
      rig.group.visible = true;
      applyPoseToRig(rig, lastPose);
    }

    for (const [id, rig] of rigs.entries()) {
      if (!occupied.has(id)) {
        rig.group.visible = false;
      }
    }
  };

  const setOccupiedRivals = (occupiedRivals: readonly SceneRival[]) => {
    // Keep 4-seat classic subset positions if subset of ['ca', 'cao', 'nong'] and <= 3 rivals
    const allClassic =
      occupiedRivals.length <= 3 &&
      occupiedRivals.every((r) => r === 'ca' || r === 'cao' || r === 'nong');
    if (allClassic) {
      currentOrder = [...occupiedRivals];
      const occupied = new Set<RivalId>(occupiedRivals);
      for (const rivalId of occupiedRivals) {
        const layout = FOUR_SEAT_LAYOUTS[rivalId]!;
        const rig = ensureFigure(rivalId, layout);
        rig.group.visible = true;
        applyPoseToRig(rig, lastPose);
      }
      for (const [id, rig] of rigs.entries()) {
        if (!occupied.has(id)) {
          rig.group.visible = false;
        }
      }
      return;
    }
    const layouts = computeSeatLayouts(occupiedRivals);
    setSeatLayouts(occupiedRivals, layouts);
  };

  const initialLayouts = computeSeatLayouts(initialRivals);
  setSeatLayouts(initialRivals, initialLayouts);
  applyPose(PHASE_CHARACTER_POSES.arrival);

  return { root, applyPose, applyBreathing, setOccupiedRivals, setSeatLayouts };
}
