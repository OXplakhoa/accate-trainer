import * as THREE from 'three';
import { RIVAL_DISPLAY_INFO, type RivalId } from '../../../engine';
import {
  buildCaCharacter,
  buildCaoCharacter,
  buildNongCharacter,
  buildSeatedTorso,
  createLeanWrapper,
  createSharedRivalResources,
  type RivalFigureRig,
  type SharedRivalResources,
} from './characterBuilders';
import { createMatteMaterial } from './palette';
import type { SeatLayout } from './seatLayout';

export type RivalFigureBuilder = (
  shared: SharedRivalResources,
  seatLayout: SeatLayout,
) => RivalFigureRig;

export interface PlaceholderRivalPalette {
  readonly vest: number;
  readonly shirt: number;
  readonly sleeve: number;
  readonly cuff: number;
  readonly hand: number;
  readonly head: number;
}

/**
 * Tinted palette per rival aligned with `src/ui/sandbox/assets/RivalAvatar.tsx`
 * and `src/engine/rivals/profiles.ts`. Used by the clean placeholder figure for any
 * rival not yet registered with a full character builder.
 */
export const RIVAL_PLACEHOLDER_COLORS: Readonly<Record<RivalId, PlaceholderRivalPalette>> = {
  da: {
    vest: 0x3e4a47,
    shirt: 0xcdd8d3,
    sleeve: 0x566460,
    cuff: 0x9cb0aa,
    hand: 0x7c8a85,
    head: 0x7c8a85,
  },
  ca: {
    vest: 0x1f5368,
    shirt: 0xf1e8d8,
    sleeve: 0x2f5069,
    cuff: 0x6dc4e0,
    hand: 0x82c8ee,
    head: 0x4f9dd3,
  },
  cao: {
    vest: 0x7a4520,
    shirt: 0xf7ecdb,
    sleeve: 0x495e4c,
    cuff: 0xf0a65d,
    hand: 0xe89b5a,
    head: 0xe18a46,
  },
  soi: {
    vest: 0x3b3c4f,
    shirt: 0xdbe0ee,
    sleeve: 0x4e5068,
    cuff: 0xb8b9d9,
    hand: 0xb4b9d1,
    head: 0x9ea3bd,
  },
  dien: {
    vest: 0x7c2432,
    shirt: 0xf7e6dc,
    sleeve: 0x9b3141,
    cuff: 0xf07167,
    hand: 0xf6c7a8,
    head: 0xf07167,
  },
  'dai-gia': {
    vest: 0x65501e,
    shirt: 0xf8edd2,
    sleeve: 0x7d6326,
    cuff: 0xf3cf7a,
    hand: 0xf0cba4,
    head: 0xdab458,
  },
  tho: {
    vest: 0x4e5c4c,
    shirt: 0xf3f5ef,
    sleeve: 0x62735f,
    cuff: 0xc6d8b9,
    hand: 0xe8ece2,
    head: 0xdce4d4,
  },
  bay: {
    vest: 0x472c54,
    shirt: 0xf0e4f6,
    sleeve: 0x5d3b6e,
    cuff: 0xcfa6e8,
    hand: 0xecd2b8,
    head: 0x976cb3,
  },
  nong: {
    vest: 0x5a3a28,
    shirt: 0xc79045,
    sleeve: 0x3f3938,
    cuff: 0xe8a87c,
    hand: 0xd96e5c,
    head: 0xc95849,
  },
};

function toPascalCharacterName(rivalId: RivalId): string {
  const pascal = rivalId
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return `Character${pascal}`;
}

/**
 * Clean prop-free placeholder figure built from `buildSeatedTorso`, tinted with the
 * rival's avatar colour and a simple shared matte head so gaze and breathing work uniformly.
 */
export function buildPlaceholderRival(
  rivalId: RivalId,
  shared: SharedRivalResources,
): RivalFigureRig {
  const colors = RIVAL_PLACEHOLDER_COLORS[rivalId];
  const group = new THREE.Group();
  group.name = toPascalCharacterName(rivalId);
  group.userData.rivalDisplayName = RIVAL_DISPLAY_INFO[rivalId].name;
  group.userData.isPlaceholder = true;

  const { leanPivot, bodyContainer } = createLeanWrapper(group);

  const body = buildSeatedTorso(
    {
      vestColor: colors.vest,
      shirtColor: colors.shirt,
      sleeveColor: colors.sleeve,
      cuffColor: colors.cuff,
      handColor: colors.hand,
    },
    shared,
  );
  bodyContainer.add(body);
  const chestGroup = body.getObjectByName('RivalChest') as THREE.Group;

  const headPivot = new THREE.Group();
  headPivot.name = 'RivalHeadPivot';
  const baseHeadY = 0.42;
  headPivot.position.set(0, baseHeadY, 0.03);
  bodyContainer.add(headPivot);

  const headMat = createMatteMaterial(colors.head, { roughness: 0.84 });

  const neck = new THREE.Mesh(shared.placeholderNeckGeo, headMat);
  neck.position.y = 0.02;
  headPivot.add(neck);

  const head = new THREE.Mesh(shared.placeholderHeadGeo, headMat);
  head.position.set(0, 0.21, 0.01);
  head.castShadow = true;
  head.receiveShadow = true;
  headPivot.add(head);

  // Subtle dark eyes so head-turn gaze direction reads cleanly on every placeholder seat
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(shared.placeholderEyeGeo, shared.inkMat);
    eye.position.set(sx * 0.082, 0.23, 0.195);
    headPivot.add(eye);
  }

  return {
    rivalId,
    group,
    leanPivot,
    headPivot,
    chestGroup,
    baseHeadY,
  };
}

/**
 * Character builder registry.
 * P4b and P4c only need to register builders for `da`, `soi`, `dien`, `dai-gia`, `tho`, `bay`
 * here — seat placement, breathing, looking, and active rings are handled automatically.
 */
export const RIVAL_FIGURE_REGISTRY: Readonly<Partial<Record<RivalId, RivalFigureBuilder>>> = {
  ca: (shared) => buildCaCharacter(shared),
  cao: (shared) => buildCaoCharacter(shared),
  nong: (shared) => buildNongCharacter(shared),
};

/**
 * Builds and places a rival figure at `seatLayout.characterPos` / `seatLayout.characterRotY`.
 * Uses a custom builder from `RIVAL_FIGURE_REGISTRY` when available, otherwise falls back
 * to the tinted `buildSeatedTorso` placeholder.
 */
export function buildRivalFigure(
  rivalId: RivalId,
  seatLayout: SeatLayout,
  shared: SharedRivalResources = createSharedRivalResources(),
): RivalFigureRig {
  const builder = RIVAL_FIGURE_REGISTRY[rivalId];
  const rig = builder ? builder(shared, seatLayout) : buildPlaceholderRival(rivalId, shared);
  rig.group.position.set(
    seatLayout.characterPos[0],
    seatLayout.characterPos[1],
    seatLayout.characterPos[2],
  );
  rig.group.rotation.y = seatLayout.characterRotY;
  return rig;
}
