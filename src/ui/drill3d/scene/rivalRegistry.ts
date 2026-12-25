import type * as THREE from 'three';
import { skin } from './skin';
import type { RivalId } from '../../../engine';
import { buildBayFigure } from './figures/bay';
import { buildCaFigure } from './figures/ca';
import { buildCaoFigure } from './figures/cao';
import { buildDaFigure } from './figures/da';
import { buildDaiGiaFigure } from './figures/daiGia';
import { buildDienFigure } from './figures/dien';
import { buildNongFigure } from './figures/nong';
import type { RivalFigure } from './figures/rivalRig';
import {
  createSharedFigureResources,
  type FigureLod,
  type SharedFigureResources,
} from './figures/sharedFigureResources';
import { buildSoiFigure } from './figures/soi';
import { buildThoFigure } from './figures/tho';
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

/**
 * Complete 9-rival character builder registry (P4b + P4c).
 * Every rival shares the single 5-material pool from `createSharedFigureResources`.
 */
export const RIVAL_FIGURE_REGISTRY: Readonly<Record<RivalId, RivalFigureBuilder>> = {
  da: (shared, lod) => buildDaFigure(shared, lod),
  ca: (shared, lod) => buildCaFigure(shared, lod),
  cao: (shared, lod) => buildCaoFigure(shared, lod),
  soi: (shared, lod) => buildSoiFigure(shared, lod),
  dien: (shared, lod) => buildDienFigure(shared, lod),
  'dai-gia': (shared, lod) => buildDaiGiaFigure(shared, lod),
  tho: (shared, lod) => buildThoFigure(shared, lod),
  bay: (shared, lod) => buildBayFigure(shared, lod),
  nong: (shared, lod) => buildNongFigure(shared, lod),
};

export function selectFigureLod(seatCount: number): FigureLod {
  return seatCount >= 7 && !skin.clay ? 1 : 0;
}

/**
 * Builds and places a rival figure at `seatLayout.characterPos` / `seatLayout.characterRotY`.
 */
export function buildRivalFigure(
  rivalId: RivalId,
  seatLayout: SeatLayout,
  shared: SharedFigureResources = createSharedFigureResources(),
  lod: FigureLod = 0,
): BuiltRivalFigure {
  const builder = RIVAL_FIGURE_REGISTRY[rivalId];
  const figure = builder(shared, lod, seatLayout);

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
