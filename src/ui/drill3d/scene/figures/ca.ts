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

const CA_COLORS = {
  headBlue: FIGURE_COLORS.furFish, // #62bcdc
  finBlue: 0x3f93b8,
  belly: 0xb4dcec,
  lipCheek: 0xd98a7c,
  gile: 0x1f5368,
  shirt: 0xf1e8d8,
  hand: 0x82c8ee,
  sclera: 0xffffff,
  pupil: 0x102a36,
  bowl: 0xe9dcc4,
  seedDark: 0x3b3330,
  seedLight: 0xe8e0cf,
  canBlue: 0x6dc4e0,
} as const;

function buildCaHeadGeometry(lod: FigureLod): THREE.BufferGeometry {
  const sSeg = lod === 0 ? 16 : 10;
  const sRing = lod === 0 ? 12 : 8;
  const parts: THREE.BufferGeometry[] = [];

  // Fish neck
  const neckRaw = new THREE.CylinderGeometry(0.105, 0.125, 0.13, lod === 0 ? 10 : 7);
  parts.push(placePart(neckRaw, CA_COLORS.headBlue, { pos: [0, 0.02, 0] }));
  neckRaw.dispose();

  // Round cranium
  const craniumRaw = new THREE.SphereGeometry(0.24, sSeg, sRing);
  parts.push(
    placePart(craniumRaw, CA_COLORS.headBlue, {
      pos: [0, 0.21, 0.02],
      scale: [0.95, 1.04, 1.1],
    }),
  );
  craniumRaw.dispose();

  // Lower jaw / light belly chin
  const jawRaw = new THREE.SphereGeometry(0.2, lod === 0 ? 12 : 8, lod === 0 ? 9 : 6);
  parts.push(
    placePart(jawRaw, CA_COLORS.belly, {
      pos: [0, 0.125, 0.068],
      scale: [0.96, 0.66, 1.06],
    }),
  );
  jawRaw.dispose();

  // Rosy cheeks
  const blushRaw = new THREE.SphereGeometry(0.048, lod === 0 ? 7 : 5, 5);
  for (const sx of [-1, 1]) {
    parts.push(
      placePart(blushRaw, CA_COLORS.lipCheek, {
        pos: [sx * 0.17, 0.145, 0.16],
        scale: [0.55, 0.72, 0.9],
      }),
    );
  }
  blushRaw.dispose();

  // Prominent dorsal crest fin (peaks at local y ~0.57 -> world ~0.96 u)
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0, 0);
  dorsalShape.quadraticCurveTo(-0.07, 0.15, 0.02, 0.21);
  dorsalShape.quadraticCurveTo(0.13, 0.19, 0.21, 0.13);
  dorsalShape.quadraticCurveTo(0.26, 0.07, 0.23, -0.02);
  dorsalShape.quadraticCurveTo(0.11, -0.03, 0, 0);
  const dorsalRaw = new THREE.ExtrudeGeometry(dorsalShape, {
    depth: 0.032,
    bevelEnabled: lod === 0,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 1,
    curveSegments: lod === 0 ? 6 : 4,
  });
  dorsalRaw.rotateY(Math.PI / 2);
  parts.push(placePart(dorsalRaw, CA_COLORS.finBlue, { pos: [-0.016, 0.365, 0.065] }));
  dorsalRaw.dispose();

  // Big cartoon eyes (rim + sclera + pupil + glint)
  const eyeSeg = lod === 0 ? 10 : 7;
  const eyeRing = lod === 0 ? 8 : 5;
  const rimRaw = new THREE.SphereGeometry(0.07, eyeSeg, eyeRing);
  const scleraRaw = new THREE.SphereGeometry(0.064, eyeSeg, eyeRing);
  const pupilRaw = new THREE.SphereGeometry(0.033, lod === 0 ? 7 : 5, 5);
  const glintRaw = new THREE.SphereGeometry(0.012, 5, 4);

  for (const sx of [-1, 1]) {
    const ex = sx * 0.135;
    const ey = 0.255;
    const ez = 0.19;
    parts.push(placePart(rimRaw, CA_COLORS.finBlue, { pos: [ex, ey, ez - 0.012] }));
    parts.push(placePart(scleraRaw, CA_COLORS.sclera, { pos: [ex, ey, ez] }));
    parts.push(placePart(pupilRaw, CA_COLORS.pupil, { pos: [ex + sx * 0.006, ey, ez + 0.05] }));
    parts.push(
      placePart(glintRaw, CA_COLORS.sclera, {
        pos: [ex + sx * 0.016, ey + 0.016, ez + 0.071],
      }),
    );
  }
  rimRaw.dispose();
  scleraRaw.dispose();
  pupilRaw.dispose();
  glintRaw.dispose();

  return mergeParts(parts);
}

function buildCaCheekFinsGeometry(lod: FigureLod): THREE.BufferGeometry {
  const sideFinShape = new THREE.Shape();
  sideFinShape.moveTo(0, 0);
  sideFinShape.quadraticCurveTo(0.1, 0.075, 0.18, 0.045);
  sideFinShape.quadraticCurveTo(0.2, -0.04, 0.125, -0.1);
  sideFinShape.quadraticCurveTo(0.05, -0.09, 0, -0.03);

  const finRaw = new THREE.ExtrudeGeometry(sideFinShape, {
    depth: 0.018,
    bevelEnabled: lod === 0,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 1,
    curveSegments: lod === 0 ? 5 : 3,
  });

  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    parts.push(
      placePart(finRaw, CA_COLORS.finBlue, {
        pos: [sx * 0.205, 0.195, -0.005],
        rot: [0, sx * -0.42, sx * 0.15],
        scale: [sx, 1, 1],
      }),
    );
  }
  finRaw.dispose();
  return mergeParts(parts);
}

function buildCaTableProps(lod: FigureLod): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Sunflower seed bowl on character's right (-X local, matching SVG ca-front): lathe r 0.06, h 0.03
  const bowlProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.036, 0.002),
    new THREE.Vector2(0.054, 0.015),
    new THREE.Vector2(0.06, 0.03),
    new THREE.Vector2(0.052, 0.03),
    new THREE.Vector2(0.046, 0.014),
    new THREE.Vector2(0.0, 0.012),
  ];
  const bowlRaw = new THREE.LatheGeometry(bowlProfile, lod === 0 ? 12 : 8);
  const bowlPos: readonly [number, number, number] = [-0.34, 0.125, 0.36];
  parts.push(placePart(bowlRaw, CA_COLORS.bowl, { pos: bowlPos }));
  bowlRaw.dispose();

  const rimRaw = new THREE.TorusGeometry(0.058, 0.0045, 5, lod === 0 ? 12 : 8);
  rimRaw.rotateX(Math.PI / 2);
  parts.push(placePart(rimRaw, CA_COLORS.finBlue, { pos: [bowlPos[0], bowlPos[1] + 0.03, bowlPos[2]] }));
  rimRaw.dispose();

  // 8 sunflower seeds merged into bowl (ellipsoid 0.012 x 0.006)
  const seedRaw = new THREE.SphereGeometry(0.006, 4, 3);
  const seedOffsets: readonly [number, number, number, number, boolean][] = [
    [-0.022, 0.028, 0.008, 0.3, false],
    [-0.008, 0.031, -0.012, -0.4, false],
    [0.01, 0.029, 0.014, 0.7, true],
    [0.024, 0.027, -0.006, -0.2, false],
    [-0.014, 0.029, 0.022, 1.1, true],
    [0.004, 0.032, 0.002, 0.5, false],
    [0.018, 0.028, 0.016, -0.8, false],
    [-0.026, 0.027, -0.012, 0.9, true],
  ];
  for (const [sx, sy, sz, rotY, isLight] of seedOffsets) {
    parts.push(
      placePart(seedRaw, isLight ? CA_COLORS.seedLight : CA_COLORS.seedDark, {
        pos: [bowlPos[0] + sx, bowlPos[1] + sy, bowlPos[2] + sz],
        rot: [0, rotY, 0.15],
        scale: [2.0, 0.85, 1.0],
      }),
    );
  }
  seedRaw.dispose();

  // 2. Soda can on character's left (+X local): cylinder r 0.022, h 0.07
  const canPos: readonly [number, number, number] = [0.35, 0.125, 0.35];
  const canRaw = new THREE.CylinderGeometry(0.022, 0.022, 0.07, lod === 0 ? 10 : 8);
  parts.push(placePart(canRaw, CA_COLORS.canBlue, { pos: [canPos[0], canPos[1] + 0.035, canPos[2]] }));
  canRaw.dispose();

  const stripeRaw = new THREE.CylinderGeometry(0.0226, 0.0226, 0.016, lod === 0 ? 10 : 8, 1, true);
  parts.push(placePart(stripeRaw, CA_COLORS.shirt, { pos: [canPos[0], canPos[1] + 0.036, canPos[2]] }));
  stripeRaw.dispose();

  return mergeParts(parts);
}

export const CA_CHARACTER_SPEC: RivalCharacterSpec = {
  rivalId: 'ca',
  displayName: 'Cá',
  lightHead: false,
  expressiveness: 0.9,
  reactionScale: 1.0,
  body: {
    width: 1.1,
    height: 0.94,
    depth: 1.08,
    waist: 1.12,
    hipsLift: 0,
    restLean: -0.1,
    shoulderDrop: 0.03,
    neckLength: 0.22,
    armRest: 'one-hand-rail',
  },
  armRestOverride: {
    left: [0.21, 0.168, 0.39],
    right: [-0.25, 0.175, 0.38],
  },
  outfit: {
    top: CA_COLORS.gile,
    shirt: CA_COLORS.shirt,
    sleeve: CA_COLORS.shirt,
    cuff: CA_COLORS.finBlue,
    hand: CA_COLORS.hand,
  },
  face: {
    browColor: CA_COLORS.finBlue,
    mouthColor: CA_COLORS.lipCheek,
    lipColor: CA_COLORS.lipCheek,
    lidColor: CA_COLORS.headBlue,
    hasBrows: false,
    neutralMouth: 'o',
    neutralLids: 0.1,
    eyePosL: [0.135, 0.255, 0.19],
    eyePosR: [-0.135, 0.255, 0.19],
    browPosL: [0.135, 0.32, 0.19],
    browPosR: [-0.135, 0.32, 0.19],
    mouthPos: [0, 0.125, 0.26],
    eyeRadiusL: 0.068,
    eyeRadiusR: 0.068,
    mouthScale: 1.25,
  },
  idle: {
    breathBpm: 14,
    breathAmp: 0.014,
    blinkMinSec: 3,
    blinkMaxSec: 4,
    blinkDurationMs: 130,
    fidgetMinSec: 5,
    fidgetMaxSec: 8,
    gazeTurnSec: 0.4,
    gazeStyle: 'pot-board',
  },
  reactionDurations: {
    check: 400,
    call: 700,
    bet: 800,
    raise: 800,
    fold: 600,
    'all-in': 1000,
    win: 1100,
    lose: 900,
    declare: 500,
  },
  buildHeadAndProps: ({ lod, shared, joints, ownedGeometries }) => {
    const headGeo = buildCaHeadGeometry(lod);
    ownedGeometries.add(headGeo);
    const headMesh = new THREE.Mesh(headGeo, shared.figureMatte);
    headMesh.name = 'HeadCa';
    joints.head.add(headMesh);

    const cheekFinsGroup = new THREE.Group();
    cheekFinsGroup.name = 'CaCheekFins';
    const cheekFinsGeo = buildCaCheekFinsGeometry(lod);
    ownedGeometries.add(cheekFinsGeo);
    const cheekFinsMesh = new THREE.Mesh(cheekFinsGeo, shared.figureMatte);
    cheekFinsMesh.castShadow = false;
    cheekFinsMesh.receiveShadow = false;
    cheekFinsGroup.add(cheekFinsMesh);
    joints.head.add(cheekFinsGroup);

    const propsGeo = buildCaTableProps(lod);
    ownedGeometries.add(propsGeo);
    const propsMesh = new THREE.Mesh(propsGeo, shared.figureMatte);
    propsMesh.name = 'PropsCaTable';
    propsMesh.castShadow = false;
    propsMesh.receiveShadow = false;
    joints.props.table.add(propsMesh);

    return {
      headMesh,
      runtime: {
        onUpdate: (_dt, _frame, { reaction, reducedMotion }) => {
          if (reducedMotion || !reaction || reaction.kind !== 'win') {
            cheekFinsGroup.rotation.y = 0;
            cheekFinsGroup.rotation.z = 0;
            return;
          }
          // Cheek fins flutter +-0.15 rad over 3 cycles on win
          const t = reaction.elapsedMs / reaction.durationMs;
          cheekFinsGroup.rotation.z = Math.sin(t * Math.PI * 6) * 0.15 * Math.sin(t * Math.PI);
        },
      },
    };
  },
  customizeReaction: (kind, tNorm, _tilt, out) => {
    const pulse = Math.sin(tNorm * Math.PI);
    if (kind === 'check') {
      out.expression = 'happy';
      out.expressionWeight = 0.5;
    } else if (kind === 'call') {
      // Big cheerful "ok!" nod + casual push + smile
      out.headPitchDelta = 0.12 * pulse;
      out.expression = 'happy';
      out.expressionWeight = 0.7;
      out.mouthOverride = 'smile';
    } else if (kind === 'bet' || kind === 'raise') {
      // Slight hesitation halfway
      if (tNorm > 0.25 && tNorm < 0.4) {
        out.reachRWeight *= 0.65;
      }
    } else if (kind === 'fold') {
      out.leanDelta = -0.06 * pulse;
      out.expression = 'annoyed';
      out.expressionWeight = 0.5;
    } else if (kind === 'all-in') {
      out.expression = tNorm < 0.45 ? 'scared' : 'happy';
      out.expressionWeight = tNorm < 0.45 ? 0.6 : 0.85;
    } else if (kind === 'win') {
      out.expression = 'happy';
      out.expressionWeight = 1.0;
      out.mouthOverride = 'grin';
      out.reachLTarget = out.reachRTarget;
      out.reachLWeight = out.reachRWeight;
    } else if (kind === 'lose') {
      out.leanDelta = -0.06 * pulse;
      out.headPitchDelta = 0.1 * pulse;
      out.expression = tNorm < 0.4 ? 'scared' : 'annoyed';
      out.expressionWeight = 0.8;
    } else if (kind === 'declare') {
      out.handROffset.set(0, 0.12 * pulse, 0.03 * pulse);
      out.mouthOverride = 'o';
    }
  },
};

export function buildCaFigure(
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  return buildRivalRig(CA_CHARACTER_SPEC, shared, lod);
}
