import * as THREE from 'three';
import { RIVAL_DISPLAY_INFO, type RivalId } from '../../../../engine';
import { FIGURE_COLORS } from '../palette';
import {
  buildRivalRig,
  type RivalCharacterSpec,
  type RivalFigure,
} from './rivalRig';
import {
  type FigureLod,
  mergeParts,
  placePart,
  type SharedFigureResources,
} from './sharedFigureResources';

interface PlaceholderPreset {
  readonly headColor: number;
  readonly topColor: number;
  readonly shirtColor: number;
  readonly sleeveColor: number;
  readonly cuffColor: number;
  readonly handColor: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly waist: number;
  readonly restLean: number;
  readonly shoulderDrop: number;
  readonly headScale: readonly [number, number, number];
}

const PLACEHOLDER_PRESETS: Readonly<Record<RivalId, PlaceholderPreset>> = {
  da: {
    headColor: FIGURE_COLORS.stoneGrey,
    topColor: 0x3e4a47,
    shirtColor: 0xcdd8d3,
    sleeveColor: 0x566460,
    cuffColor: 0x9cb0aa,
    handColor: 0x7c8a85,
    width: 1.0,
    height: 1.0,
    depth: 1.0,
    waist: 1.0,
    restLean: 0,
    shoulderDrop: 0,
    headScale: [1, 1, 1],
  },
  ca: {
    headColor: FIGURE_COLORS.furFish,
    topColor: 0x1f5368,
    shirtColor: 0xf1e8d8,
    sleeveColor: 0x2f5069,
    cuffColor: 0x6dc4e0,
    handColor: 0x82c8ee,
    width: 1.0,
    height: 1.0,
    depth: 1.0,
    waist: 1.0,
    restLean: 0,
    shoulderDrop: 0,
    headScale: [1, 1, 1],
  },
  cao: {
    headColor: FIGURE_COLORS.furFox,
    topColor: 0x6b3c1c,
    shirtColor: 0xf7ecdb,
    sleeveColor: 0x6b3c1c,
    cuffColor: 0xf0a65d,
    handColor: 0xe89b5a,
    width: 1.0,
    height: 1.0,
    depth: 1.0,
    waist: 1.0,
    restLean: 0,
    shoulderDrop: 0,
    headScale: [1, 1, 1],
  },
  soi: {
    headColor: FIGURE_COLORS.furWolf,
    topColor: 0x2b2c3a,
    shirtColor: 0xb8b9d9,
    sleeveColor: 0x2b2c3a,
    cuffColor: 0x3a3b4c,
    handColor: 0xa9aec8,
    width: 1.0,
    height: 1.0,
    depth: 1.0,
    waist: 1.0,
    restLean: 0,
    shoulderDrop: 0,
    headScale: [1, 1, 1],
  },
  dien: {
    headColor: FIGURE_COLORS.skinPeach,
    topColor: 0x7c2432,
    shirtColor: 0xfff1e6,
    sleeveColor: 0x7c2432,
    cuffColor: 0xf07167,
    handColor: 0xf6c7a8,
    width: 1.0,
    height: 1.0,
    depth: 1.0,
    waist: 1.0,
    restLean: 0,
    shoulderDrop: 0,
    headScale: [1, 1, 1],
  },
  'dai-gia': {
    headColor: FIGURE_COLORS.skinWarm,
    topColor: 0x65501e,
    shirtColor: 0xfdf6e3,
    sleeveColor: 0x65501e,
    cuffColor: 0xf3cf7a,
    handColor: FIGURE_COLORS.skinWarm,
    width: 1.18,
    height: 1.0,
    depth: 1.15,
    waist: 1.15,
    restLean: -0.04,
    shoulderDrop: 0,
    headScale: [1.08, 1.04, 1.05],
  },
  tho: {
    headColor: FIGURE_COLORS.furRabbit,
    topColor: 0xb7cba9,
    shirtColor: 0xf3f5ef,
    sleeveColor: 0xb7cba9,
    cuffColor: 0x4e5c4c,
    handColor: 0xe8ece2,
    width: 0.88,
    height: 0.92,
    depth: 0.88,
    waist: 1.0,
    restLean: -0.04,
    shoulderDrop: -0.02,
    headScale: [0.92, 0.94, 0.92],
  },
  bay: {
    headColor: FIGURE_COLORS.skinCream,
    topColor: 0x2e2236,
    shirtColor: 0xcfa6e8,
    sleeveColor: 0x2e2236,
    cuffColor: 0x472c54,
    handColor: FIGURE_COLORS.skinCream,
    width: 0.95,
    height: 1.0,
    depth: 0.92,
    waist: 0.95,
    restLean: -0.08,
    shoulderDrop: 0,
    headScale: [0.98, 0.98, 0.98],
  },
  nong: {
    headColor: FIGURE_COLORS.nongNormal,
    topColor: 0x5a3a28,
    shirtColor: 0xc79045,
    sleeveColor: 0xc79045,
    cuffColor: 0xe8a87c,
    handColor: 0xe8bf96,
    width: 1.0,
    height: 1.0,
    depth: 1.0,
    waist: 1.0,
    restLean: 0,
    shoulderDrop: 0,
    headScale: [1, 1, 1],
  },
};

/**
 * Clean shared-material placeholder figure built on `buildRivalRig` for rivals not yet
 * implemented (`dai-gia`, `tho`, `bay` until P4c). Uses strictly `figureMatte` + `figureOutline`
 * so the 9-rival unique material UUID count remains <= 5.
 */
export function buildPlaceholderFigure(
  rivalId: RivalId,
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  const preset = PLACEHOLDER_PRESETS[rivalId];
  const spec: RivalCharacterSpec = {
    rivalId,
    displayName: RIVAL_DISPLAY_INFO[rivalId].name,
    isPlaceholder: true,
    lightHead: true,
    expressiveness: 0.6,
    body: {
      width: preset.width,
      height: preset.height,
      depth: preset.depth,
      waist: preset.waist,
      hipsLift: 0,
      restLean: preset.restLean,
      shoulderDrop: preset.shoulderDrop,
      neckLength: 0.24,
      armRest: 'rail',
    },
    outfit: {
      top: preset.topColor,
      shirt: preset.shirtColor,
      sleeve: preset.sleeveColor,
      cuff: preset.cuffColor,
      hand: preset.handColor,
    },
    face: {
      browColor: 0x261f1c,
      mouthColor: 0x261f1c,
      lidColor: preset.headColor,
      neutralMouth: rivalId === 'bay' ? 'smirk' : 'flat',
      neutralLids: 0.1,
      eyePosL: [0.082, 0.23, 0.195],
      eyePosR: [-0.082, 0.23, 0.195],
      browPosL: [0.082, 0.28, 0.2],
      browPosR: [-0.082, 0.28, 0.2],
      mouthPos: [0, 0.15, 0.2],
      eyeRadiusL: 0.032,
      eyeRadiusR: 0.032,
    },
    idle: {
      breathBpm: 12,
      breathAmp: 0.011,
      blinkMinSec: 4,
      blinkMaxSec: 6,
      blinkDurationMs: 130,
      fidgetMinSec: 8,
      fidgetMaxSec: 12,
      gazeTurnSec: 0.45,
      gazeStyle: 'track-active',
    },
    reactionDurations: {
      check: 350,
      call: 650,
      bet: 750,
      raise: 750,
      fold: 550,
      'all-in': 1000,
      win: 950,
      lose: 800,
      declare: 500,
    },
    buildHeadAndProps: ({ lod: curLod, shared: s, joints, ownedGeometries }) => {
      const parts: THREE.BufferGeometry[] = [];
      const neckRaw = new THREE.CylinderGeometry(0.095, 0.115, 0.12, curLod === 0 ? 12 : 8);
      parts.push(placePart(neckRaw, preset.headColor, { pos: [0, 0.02, 0] }));
      neckRaw.dispose();

      const headRaw = new THREE.SphereGeometry(0.215, curLod === 0 ? 16 : 12, curLod === 0 ? 12 : 8);
      parts.push(
        placePart(headRaw, preset.headColor, {
          pos: [0, 0.21, 0.01],
          scale: preset.headScale,
        }),
      );
      headRaw.dispose();

      const eyeRaw = new THREE.SphereGeometry(0.028, 8, 6);
      for (const sx of [-1, 1]) {
        parts.push(placePart(eyeRaw, 0x261f1c, { pos: [sx * 0.082, 0.23, 0.195] }));
      }
      eyeRaw.dispose();

      const headGeo = mergeParts(parts);
      ownedGeometries.add(headGeo);
      const headMesh = new THREE.Mesh(headGeo, s.figureMatte);
      headMesh.name = `HeadPlaceholder_${rivalId}`;
      joints.head.add(headMesh);
      return { headMesh };
    },
  };

  return buildRivalRig(spec, shared, lod);
}
