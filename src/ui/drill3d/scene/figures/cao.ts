import * as THREE from '../smoothGeometry';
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

const CAO_COLORS = {
  fur: FIGURE_COLORS.furFox, // #e5883e
  furDeep: 0xc26e2f,
  cream: 0xfaf5e8,
  earInner: 0xf0c7a2,
  tip: 0x3a2a23,
  vestBrown: 0x6b3c1c, // Changed from old olive per §3.3
  lapel: 0x4f2c14,
  shirt: 0xf7ecdb,
  tie: 0x8f3d32,
  paw: 0xe89b5a,
  sclera: 0xfaf5eb,
  pupil: 0x1f140d,
  brass: 0xc79e59,
  steel: 0xc9ccd1,
} as const;

function buildCaoHeadGeometry(lod: FigureLod): THREE.BufferGeometry {
  const sSeg = lod === 0 ? 18 : 12;
  const sRing = lod === 0 ? 14 : 10;
  const parts: THREE.BufferGeometry[] = [];

  // Fox neck
  const neckRaw = new THREE.CylinderGeometry(0.098, 0.118, 0.13, lod === 0 ? 12 : 8);
  parts.push(placePart(neckRaw, CAO_COLORS.fur, { pos: [0, 0.02, 0] }));
  neckRaw.dispose();

  // Cranium
  const craniumRaw = new THREE.SphereGeometry(0.22, sSeg, sRing);
  parts.push(
    placePart(craniumRaw, CAO_COLORS.fur, {
      pos: [0, 0.21, 0.01],
      scale: [1.06, 0.96, 1.0],
    }),
  );
  craniumRaw.dispose();

  // Fluffy cream cheek tufts
  const cheekRaw = new THREE.ConeGeometry(0.115, 0.21, lod === 0 ? 10 : 7);
  for (const sx of [-1, 1]) {
    parts.push(
      placePart(cheekRaw, CAO_COLORS.cream, {
        pos: [sx * 0.195, 0.145, 0.05],
        rot: [0, sx * 0.25, sx * -1.18],
        scale: [0.85, 1.0, 0.68],
      }),
    );
  }
  cheekRaw.dispose();

  // Pointed snout (0.28 u length)
  const snoutUpperRaw = new THREE.ConeGeometry(0.12, 0.28, lod === 0 ? 14 : 10);
  parts.push(
    placePart(snoutUpperRaw, CAO_COLORS.fur, {
      pos: [0, 0.175, 0.225],
      rot: [Math.PI / 2 + 0.08, 0, 0],
      scale: [1.02, 1.0, 0.76],
    }),
  );
  snoutUpperRaw.dispose();

  const snoutLowerRaw = new THREE.ConeGeometry(0.11, 0.245, lod === 0 ? 12 : 8);
  parts.push(
    placePart(snoutLowerRaw, CAO_COLORS.cream, {
      pos: [0, 0.14, 0.215],
      rot: [Math.PI / 2 + 0.03, 0, 0],
      scale: [1.02, 1.0, 0.62],
    }),
  );
  snoutLowerRaw.dispose();

  // Dark fox nose
  const noseRaw = new THREE.SphereGeometry(0.04, 10, 8);
  parts.push(
    placePart(noseRaw, CAO_COLORS.tip, {
      pos: [0, 0.165, 0.358],
      scale: [1.15, 0.85, 0.85],
    }),
  );
  noseRaw.dispose();

  // Upright triangular ears with peach inner and dark tips (peak local y ~0.59 -> world ~1.02 u)
  const earShape = new THREE.Shape();
  earShape.moveTo(-0.088, 0);
  earShape.quadraticCurveTo(-0.078, 0.15, 0, 0.27);
  earShape.quadraticCurveTo(0.078, 0.15, 0.088, 0);
  earShape.closePath();

  const earRaw = new THREE.ExtrudeGeometry(earShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 1,
    curveSegments: lod === 0 ? 6 : 4,
  });

  const innerEarRaw = new THREE.ConeGeometry(0.048, 0.17, 4);
  const tipRaw = new THREE.ConeGeometry(0.04, 0.095, 7);

  for (const sx of [-1, 1]) {
    const rot: readonly [number, number, number] = [0.06, sx * 0.16, sx * -0.2];
    const basePos: readonly [number, number, number] = [sx * 0.125, 0.34, -0.01];
    parts.push(placePart(earRaw, CAO_COLORS.fur, { pos: basePos, rot }));
    parts.push(
      placePart(innerEarRaw, CAO_COLORS.earInner, {
        pos: [basePos[0] + sx * 0.018, basePos[1] + 0.11, basePos[2] + 0.03],
        rot,
        scale: [1, 1, 0.35],
      }),
    );
    parts.push(
      placePart(tipRaw, CAO_COLORS.tip, {
        pos: [basePos[0] + sx * 0.048, basePos[1] + 0.235, basePos[2] + 0.012],
        rot,
        scale: [1, 1, 0.55],
      }),
    );
  }
  earRaw.dispose();
  innerEarRaw.dispose();
  tipRaw.dispose();

  // Sharp eyes
  const scleraRaw = new THREE.SphereGeometry(0.045, 10, 8);
  const pupilRaw = new THREE.SphereGeometry(0.025, 8, 6);
  const glintRaw = new THREE.SphereGeometry(0.008, 6, 5);
  for (const sx of [-1, 1]) {
    const ex = sx * 0.094;
    const ey = 0.242;
    const ez = 0.184;
    const eyeRot: readonly [number, number, number] = [0, sx * 0.24, 0];
    parts.push(
      placePart(scleraRaw, CAO_COLORS.sclera, {
        pos: [ex, ey, ez],
        rot: eyeRot,
        scale: [1.18, 0.78, 0.72],
      }),
    );
    parts.push(
      placePart(pupilRaw, CAO_COLORS.pupil, {
        pos: [ex + sx * 0.005, ey - 0.002, ez + 0.026],
        rot: eyeRot,
        scale: [0.82, 1.05, 0.7],
      }),
    );
    parts.push(
      placePart(glintRaw, CAO_COLORS.sclera, {
        pos: [ex + sx * 0.014, ey + 0.01, ez + 0.041],
      }),
    );
  }
  scleraRaw.dispose();
  pupilRaw.dispose();
  glintRaw.dispose();

  return mergeParts(parts);
}

export const CAO_CHARACTER_SPEC: RivalCharacterSpec = {
  rivalId: 'cao',
  displayName: 'Cáo',
  lightHead: false,
  expressiveness: 0.6,
  reactionScale: 0.9,
  body: {
    width: 0.92,
    height: 1.04,
    depth: 0.9,
    waist: 0.92,
    hipsLift: 0,
    restLean: 0.06,
    shoulderDrop: 0,
    neckLength: 0.24,
    armRest: 'rail',
  },
  outfit: {
    top: CAO_COLORS.vestBrown,
    shirt: CAO_COLORS.shirt,
    sleeve: CAO_COLORS.vestBrown,
    cuff: CAO_COLORS.shirt,
    hand: CAO_COLORS.paw,
    tie: CAO_COLORS.tie,
    lapel: CAO_COLORS.lapel,
  },
  face: {
    browColor: CAO_COLORS.furDeep,
    mouthColor: CAO_COLORS.tip,
    lidColor: CAO_COLORS.fur,
    neutralMouth: 'flat',
    neutralLids: 0.1,
    eyePosL: [0.094, 0.242, 0.184],
    eyePosR: [-0.094, 0.242, 0.184],
    browPosL: [0.094, 0.294, 0.205],
    browPosR: [-0.094, 0.294, 0.205],
    mouthPos: [0, 0.12, 0.275],
    eyeRadiusL: 0.046,
    eyeRadiusR: 0.046,
    browWidth: 0.072,
    browThickness: 0.012,
    mouthScale: 0.9,
  },
  idle: {
    breathBpm: 12,
    breathAmp: 0.01,
    blinkMinSec: 4,
    blinkMaxSec: 5,
    blinkDurationMs: 110,
    fidgetMinSec: 9,
    fidgetMaxSec: 14,
    gazeTurnSec: 0.25,
    gazeStyle: 'track-active',
  },
  reactionDurations: {
    check: 350,
    call: 650,
    bet: 750,
    raise: 750,
    fold: 550,
    'all-in': 1000,
    win: 900,
    lose: 800,
    declare: 450,
  },
  buildExtraWristLParts: (lod) => {
    // Steel watch on left wrist (merged into foreArmL, fitted tightly so all vertices >= 0.125, <= 140 tris)
    const parts: THREE.BufferGeometry[] = [];
    const bandRaw = new THREE.TorusGeometry(0.031, 0.0055, lod === 0 ? 6 : 4, lod === 0 ? 12 : 8);
    parts.push(
      placePart(bandRaw, CAO_COLORS.steel, {
        pos: [0, 0.002, -0.022],
        scale: [1.1, 0.72, 1.0],
      }),
    );
    bandRaw.dispose();

    const dialRaw = new THREE.CylinderGeometry(0.019, 0.019, 0.008, lod === 0 ? 10 : 6);
    parts.push(placePart(dialRaw, CAO_COLORS.cream, { pos: [0, 0.028, -0.022] }));
    dialRaw.dispose();
    return parts;
  },
  buildHeadAndProps: ({ lod, shared, joints, ownedGeometries }) => {
    const headGeo = buildCaoHeadGeometry(lod);
    ownedGeometries.add(headGeo);
    const headMesh = new THREE.Mesh(headGeo, shared.figureMatte);
    headMesh.name = 'HeadCao';
    joints.head.add(headMesh);

    // Brass card protector disc (plain, no edge stripes so never mistaken for chip, <= 60 tris)
    const discRaw = new THREE.CylinderGeometry(0.03, 0.03, 0.006, lod === 0 ? 12 : 8);
    const discGeo = placePart(discRaw, CAO_COLORS.brass);
    discRaw.dispose();
    ownedGeometries.add(discGeo);
    const protectorMesh = new THREE.Mesh(discGeo, shared.figureSheen);
    protectorMesh.name = 'PropCardProtector';
    protectorMesh.position.set(0.0, 0.126, 0.42);
    protectorMesh.castShadow = false;
    protectorMesh.receiveShadow = false;
    joints.props.table.add(protectorMesh);

    return { headMesh };
  },
  customizeReaction: (kind, tNorm, _tilt, out) => {
    const pulse = Math.sin(tNorm * Math.PI);
    if (kind === 'check') {
      // Crisp single knuckle rap
      out.handROffset.set(0, 0.025 * Math.sin(tNorm * Math.PI), 0.01 * pulse);
    } else if (kind === 'bet' || kind === 'raise') {
      // Crisp push with sharp stop + focused brow
      out.expression = 'focused';
      out.expressionWeight = 0.9;
      out.leanDelta = 0.07 * pulse;
    } else if (kind === 'all-in') {
      out.leanDelta = 0.12 * pulse;
      out.expression = 'focused';
      out.expressionWeight = 1.0;
    } else if (kind === 'win') {
      out.headPitchDelta = 0.06 * pulse;
      out.expression = 'smug';
      out.expressionWeight = 0.5;
    } else if (kind === 'lose') {
      // Close eyes 300 ms, brief annoyance
      if (tNorm < 0.38) {
        out.lidsOverride = 1.0;
      }
      out.expression = 'annoyed';
      out.expressionWeight = 0.4;
    } else if (kind === 'declare') {
      out.handROffset.set(0, 0.035 * pulse, 0.06 * pulse);
      out.reachRPalm = 'point';
    }
  },
};

export function buildCaoFigure(
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  return buildRivalRig(CAO_CHARACTER_SPEC, shared, lod);
}
