import type * as THREE from 'three';
import type { RivalId } from '../../../engine';
import { buildCaFigure } from './figures/ca';
import { buildCaoFigure } from './figures/cao';
import { buildDaFigure } from './figures/da';
import { buildDienFigure } from './figures/dien';
import { buildNongFigure } from './figures/nong';
import { buildPlaceholderFigure } from './figures/placeholder';
import type { RivalFigure } from './figures/rivalRig';
import {
  createSharedFigureResources,
  type FigureLod,
  type SharedFigureResources,
} from './figures/sharedFigureResources';
import { buildSoiFigure } from './figures/soi';
import type { SeatLayout } from './seatLayout';

export type RivalFigureBuilder = (
  shared: SharedFigureResources,
  lod: FigureLod,
  seatLayout?: SeatLayout,
) => RivalFigure;

export interface BuiltRivalFigure {
  readonly rivalId: RivalId;
  readonly figure: RivalFigure;
  /** Alias of `figure.joints.root` preserved for P3 test compatibility. */
  readonly group: THREE.Group;
}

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
 * and `docs/06-character-bible.md`. Used by placeholder figures (`dai-gia`, `tho`, `bay`)
 * until P4c replaces them.
 */
export const RIVAL_PLACEHOLDER_COLORS: Readonly<Record<RivalId, PlaceholderRivalPalette>> = {
  da: {
    vest: 0x3e4a47,
    shirt: 0xcdd8d3,
    sleeve: 0x3e4a47,
    cuff: 0x9cb0aa,
    hand: 0x8d9a95,
    head: 0x7c8a85,
  },
  ca: {
    vest: 0x1f5368,
    shirt: 0xf1e8d8,
    sleeve: 0xf1e8d8,
    cuff: 0x3f93b8,
    hand: 0x82c8ee,
    head: 0x62bcdc,
  },
  cao: {
    vest: 0x6b3c1c,
    shirt: 0xf7ecdb,
    sleeve: 0x6b3c1c,
    cuff: 0xf7ecdb,
    hand: 0xe89b5a,
    head: 0xe5883e,
  },
  soi: {
    vest: 0x2b2c3a,
    shirt: 0xb8b9d9,
    sleeve: 0x2b2c3a,
    cuff: 0x3a3b4c,
    hand: 0xa9aec8,
    head: 0xa9aec8,
  },
  dien: {
    vest: 0x7c2432,
    shirt: 0xfff1e6,
    sleeve: 0x7c2432,
    cuff: 0xf07167,
    hand: 0xf6c7a8,
    head: 0xf6c7a8,
  },
  'dai-gia': {
    vest: 0x65501e,
    shirt: 0xfdf6e3,
    sleeve: 0x65501e,
    cuff: 0xf3cf7a,
    hand: 0xf0cba4,
    head: 0xf0cba4,
  },
  tho: {
    vest: 0xb7cba9,
    shirt: 0xf3f5ef,
    sleeve: 0xb7cba9,
    cuff: 0x4e5c4c,
    hand: 0xe8ece2,
    head: 0xf3f5ef,
  },
  bay: {
    vest: 0x2e2236,
    shirt: 0xcfa6e8,
    sleeve: 0x2e2236,
    cuff: 0x472c54,
    hand: 0xecd2b8,
    head: 0xecd2b8,
  },
  nong: {
    vest: 0x5a3a28,
    shirt: 0xc79045,
    sleeve: 0xc79045,
    cuff: 0x5a3a28,
    hand: 0xe8bf96,
    head: 0xf0cba4,
  },
};

/**
 * Character builder registry (P4b: `da`, `ca`, `cao`, `soi`, `dien`, `nong`).
 * P4c registers `dai-gia`, `tho`, `bay` here; until then they use `buildPlaceholderFigure`
 * sharing `figureMatte` + `figureOutline`.
 */
export const RIVAL_FIGURE_REGISTRY: Readonly<Partial<Record<RivalId, RivalFigureBuilder>>> = {
  da: (shared, lod) => buildDaFigure(shared, lod),
  ca: (shared, lod) => buildCaFigure(shared, lod),
  cao: (shared, lod) => buildCaoFigure(shared, lod),
  soi: (shared, lod) => buildSoiFigure(shared, lod),
  dien: (shared, lod) => buildDienFigure(shared, lod),
  nong: (shared, lod) => buildNongFigure(shared, lod),
};

export function selectFigureLod(seatCount: number): FigureLod {
  return seatCount >= 7 ? 1 : 0;
}

/**
 * Builds and places a rival figure at `seatLayout.characterPos` / `seatLayout.characterRotY`.
 * Uses a custom builder from `RIVAL_FIGURE_REGISTRY` when registered, otherwise falls back
 * to the shared-material placeholder built on `buildRivalRig`.
 */
export function buildRivalFigure(
  rivalId: RivalId,
  seatLayout: SeatLayout,
  shared: SharedFigureResources = createSharedFigureResources(),
  lod: FigureLod = 0,
): BuiltRivalFigure {
  const builder = RIVAL_FIGURE_REGISTRY[rivalId];
  const figure = builder
    ? builder(shared, lod, seatLayout)
    : buildPlaceholderFigure(rivalId, shared, lod);

  figure.joints.root.position.set(
    seatLayout.characterPos[0],
    seatLayout.characterPos[1],
    seatLayout.characterPos[2],
  );
  figure.joints.root.rotation.y = seatLayout.characterRotY;

  return {
    rivalId,
    figure,
    group: figure.joints.root,
  };
}
