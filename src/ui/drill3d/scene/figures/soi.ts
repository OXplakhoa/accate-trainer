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

const SOI_COLORS = {
  fur: FIGURE_COLORS.furWolf, // #a9aec8
  furDark: 0x9ea3bd,
  earInner: 0x7d8199,
  muzzleLower: 0xd6d8e6,
  eyeAmber: 0xf0c451,
  ink: 0x1c1d29,
  jacket: 0x2b2c3a,
  collar: 0x3a3b4c,
  shirt: 0xb8b9d9,
  toothpick: 0xe8d2a6,
  chainSilver: 0xc9ccd6,
} as const;

function buildSoiHeadGeometry(lod: FigureLod): THREE.BufferGeometry {
  const sSeg = lod === 0 ? 16 : 12;
  const sRing = lod === 0 ? 12 : 8;
  const parts: THREE.BufferGeometry[] = [];

  // Neck
  const neckRaw = new THREE.CylinderGeometry(0.11, 0.135, 0.12, lod === 0 ? 10 : 8);
  parts.push(placePart(neckRaw, SOI_COLORS.fur, { pos: [0, 0.02, 0] }));
  neckRaw.dispose();

  // Neck ruff / mane: ring of 8 short flared cones around neck
  const maneConeRaw = new THREE.ConeGeometry(0.068, 0.145, 5);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const cx = Math.sin(a) * 0.155;
    const cz = Math.cos(a) * 0.135;
    parts.push(
      placePart(maneConeRaw, SOI_COLORS.fur, {
        pos: [cx, 0.075, cz],
        rot: [Math.cos(a) * 0.65, 0, -Math.sin(a) * 0.65],
      }),
    );
  }
  maneConeRaw.dispose();

  // Broad wolf cranium (slightly wider than Cáo)
  const craniumRaw = new THREE.SphereGeometry(0.225, sSeg, sRing);
  parts.push(
    placePart(craniumRaw, SOI_COLORS.fur, {
      pos: [0, 0.215, 0.01],
      scale: [1.14, 0.94, 1.02],
    }),
  );
  craniumRaw.dispose();

  // Longer wolf snout (0.32 u length vs Cáo's 0.28 u)
  const snoutUpperRaw = new THREE.ConeGeometry(0.125, 0.32, lod === 0 ? 12 : 8);
  parts.push(
    placePart(snoutUpperRaw, SOI_COLORS.furDark, {
      pos: [0, 0.175, 0.245],
      rot: [Math.PI / 2 + 0.06, 0, 0],
      scale: [1.08, 1.0, 0.78],
    }),
  );
  snoutUpperRaw.dispose();

  const snoutLowerRaw = new THREE.ConeGeometry(0.115, 0.285, lod === 0 ? 10 : 8);
  parts.push(
    placePart(snoutLowerRaw, SOI_COLORS.muzzleLower, {
      pos: [0, 0.138, 0.23],
      rot: [Math.PI / 2 + 0.02, 0, 0],
      scale: [1.06, 1.0, 0.64],
    }),
  );
  snoutLowerRaw.dispose();

  // Dark wolf nose
  const noseRaw = new THREE.SphereGeometry(0.044, 10, 8);
  parts.push(
    placePart(noseRaw, SOI_COLORS.ink, {
      pos: [0, 0.165, 0.398],
      scale: [1.18, 0.84, 0.86],
    }),
  );
  noseRaw.dispose();

  // Amber wolf eyes (#f0c451) + dark pupils (#1c1d29)
  const eyeRaw = new THREE.SphereGeometry(0.042, 10, 8);
  const pupilRaw = new THREE.SphereGeometry(0.021, 8, 6);
  for (const sx of [-1, 1]) {
    const ex = sx * 0.105;
    const ey = 0.242;
    const ez = 0.195;
    parts.push(
      placePart(eyeRaw, SOI_COLORS.eyeAmber, {
        pos: [ex, ey, ez],
        rot: [0, sx * 0.22, 0],
        scale: [1.18, 0.72, 0.7],
      }),
    );
    parts.push(
      placePart(pupilRaw, SOI_COLORS.ink, {
        pos: [ex + sx * 0.004, ey, ez + 0.024],
        scale: [0.85, 0.95, 0.7],
      }),
    );
  }
  eyeRaw.dispose();
  pupilRaw.dispose();

  return mergeParts(parts);
}

function buildSoiEarsGeometry(lod: FigureLod): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const outerRaw = new THREE.ConeGeometry(0.072, 0.21, lod === 0 ? 8 : 6);
  const innerRaw = new THREE.ConeGeometry(0.045, 0.15, 5);

  // Laid back 35 deg (0.61 rad) and flared outward 20 deg (0.35 rad)
  for (const sx of [-1, 1]) {
    const basePos: readonly [number, number, number] = [sx * 0.165, 0.07, -0.02];
    const rot: readonly [number, number, number] = [-0.61, sx * 0.22, sx * -0.45];
    parts.push(placePart(outerRaw, SOI_COLORS.furDark, { pos: basePos, rot, scale: [1, 1, 0.65] }));
    parts.push(
      placePart(innerRaw, SOI_COLORS.earInner, {
        pos: [basePos[0] - sx * 0.004, basePos[1] - 0.01, basePos[2] + 0.024],
        rot,
        scale: [1, 1, 0.45],
      }),
    );
  }
  outerRaw.dispose();
  innerRaw.dispose();
  return mergeParts(parts);
}

function buildSilverChainGeometry(lod: FigureLod): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i += 1) {
    const t = -1 + (2 * i) / 8;
    const x = t * 0.11;
    const y = 0.18 - (1 - t * t) * 0.075;
    const z = 0.185 + (1 - t * t) * 0.032;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeRaw = new THREE.TubeGeometry(curve, lod === 0 ? 18 : 12, 0.006, lod === 0 ? 6 : 5, false);
  const geo = placePart(tubeRaw, SOI_COLORS.chainSilver);
  tubeRaw.dispose();
  return geo;
}

export const SOI_CHARACTER_SPEC: RivalCharacterSpec = {
  rivalId: 'soi',
  displayName: 'Sói',
  lightHead: false,
  expressiveness: 0.8,
  reactionScale: 1.12,
  body: {
    width: 1.18,
    height: 1.0,
    depth: 0.95,
    waist: 0.85,
    hipsLift: 0,
    restLean: 0.18,
    shoulderDrop: 0.01,
    neckLength: 0.23,
    armRest: 'elbows',
  },
  outfit: {
    top: SOI_COLORS.jacket,
    shirt: SOI_COLORS.shirt,
    sleeve: SOI_COLORS.jacket,
    cuff: SOI_COLORS.collar,
    hand: SOI_COLORS.fur,
    lapel: SOI_COLORS.collar,
  },
  face: {
    browColor: SOI_COLORS.ink,
    mouthColor: SOI_COLORS.ink,
    lidColor: SOI_COLORS.fur,
    neutralMouth: 'flat',
    neutralLids: 0.1,
    eyePosL: [0.105, 0.242, 0.195],
    eyePosR: [-0.105, 0.242, 0.195],
    browPosL: [0.105, 0.285, 0.215],
    browPosR: [-0.105, 0.285, 0.215],
    mouthPos: [0, 0.112, 0.33],
    eyeRadiusL: 0.044,
    eyeRadiusR: 0.044,
    browWidth: 0.076,
    browThickness: 0.014,
    mouthScale: 0.95,
  },
  idle: {
    breathBpm: 13,
    breathAmp: 0.012,
    blinkMinSec: 5,
    blinkMaxSec: 7,
    blinkDurationMs: 120,
    fidgetMinSec: 4,
    fidgetMaxSec: 7,
    gazeTurnSec: 0.3,
    basePitch: 0.08,
    gazeStyle: 'stare-hero',
  },
  reactionDurations: {
    check: 300,
    call: 650,
    bet: 850,
    raise: 850,
    fold: 550,
    'all-in': 1200,
    win: 1100,
    lose: 900,
    declare: 600,
  },
  buildExtraTorsoParts: (lod) => {
    const parts: THREE.BufferGeometry[] = [];
    // Upturned leather jacket collar wings
    const wingRaw = new THREE.BoxGeometry(0.055, 0.11, 0.025);
    for (const sx of [-1, 1]) {
      parts.push(
        placePart(wingRaw, SOI_COLORS.collar, {
          pos: [sx * 0.14, 0.24, 0.02],
          rot: [0.1, sx * -0.4, sx * -0.35],
        }),
      );
    }
    wingRaw.dispose();

    // At LOD1 (7-10 seats), merge the silver chain into torso so visible mesh count stays <= 12 with outline
    if (lod === 1) {
      parts.push(buildSilverChainGeometry(lod));
    }
    return parts;
  },
  buildHeadAndProps: ({ lod, shared, joints, ownedGeometries }) => {
    const headGeo = buildSoiHeadGeometry(lod);
    ownedGeometries.add(headGeo);
    const headMesh = new THREE.Mesh(headGeo, shared.figureMatte);
    headMesh.name = 'HeadSoi';
    joints.head.add(headMesh);

    // Animated wolf ears group (perks on all-in, pins back on lose)
    const earsGroup = new THREE.Group();
    earsGroup.name = 'SoiEars';
    earsGroup.position.set(0, 0.31, -0.02);
    const earsGeo = buildSoiEarsGeometry(lod);
    ownedGeometries.add(earsGeo);
    const earsMesh = new THREE.Mesh(earsGeo, shared.figureMatte);
    earsMesh.castShadow = false;
    earsMesh.receiveShadow = false;
    earsGroup.add(earsMesh);
    joints.head.add(earsGroup);

    // Toothpick at right mouth corner (-X local, r 0.004, l 0.07, tilted down 0.3 rad, <= 24 tris)
    const pickRaw = new THREE.CylinderGeometry(0.004, 0.003, 0.07, 5);
    pickRaw.rotateZ(Math.PI / 2);
    const pickGeo = placePart(pickRaw, SOI_COLORS.toothpick, { pos: [-0.032, 0, 0.018] });
    pickRaw.dispose();
    ownedGeometries.add(pickGeo);
    const pickMesh = new THREE.Mesh(pickGeo, shared.figureMatte);
    pickMesh.name = 'PropToothpick';
    pickMesh.rotation.set(0, -0.35, 0.3);
    pickMesh.castShadow = false;
    pickMesh.receiveShadow = false;
    joints.props.mouth.add(pickMesh);

    // At LOD0 (4-6 seats), mount silver chain as figureSheen in props.chest
    if (lod === 0) {
      const chainGeo = buildSilverChainGeometry(lod);
      ownedGeometries.add(chainGeo);
      const chainMesh = new THREE.Mesh(chainGeo, shared.figureSheen);
      chainMesh.name = 'PropSilverChain';
      chainMesh.castShadow = false;
      chainMesh.receiveShadow = false;
      joints.props.chest.add(chainMesh);
    }

    let toothpickSide = -1;
    let lastFidgetActive = false;

    return {
      headMesh,
      runtime: {
        onUpdate: (_dt, _frame, { reaction, fidgetPhase, reducedMotion }) => {
          if (reducedMotion) {
            earsGroup.rotation.x = 0;
            pickMesh.position.x = 0;
            pickMesh.rotation.set(0, -0.35, 0.3);
            return;
          }

          // Ears perk upright on all-in (+0.52 rad forward), pin back on lose (-0.42 rad)
          let earRotX = 0;
          if (reaction) {
            const t = reaction.elapsedMs / reaction.durationMs;
            const p = Math.sin(t * Math.PI);
            if (reaction.kind === 'all-in') {
              earRotX = 0.55 * (t < 0.25 ? t / 0.25 : Math.max(0, 1 - (t - 0.25) / 0.75));
            } else if (reaction.kind === 'lose') {
              earRotX = -0.45 * p;
            }
          }
          earsGroup.rotation.x = earRotX;

          // Toothpick flip fidget across mouth
          if (fidgetPhase > 0) {
            lastFidgetActive = true;
            const slide = Math.sin(fidgetPhase * Math.PI);
            pickMesh.position.x = toothpickSide < 0 ? slide * 0.08 : (1 - slide) * 0.08;
            pickMesh.rotation.z = 0.3 * (1 - 2 * slide);
          } else {
            if (lastFidgetActive) {
              lastFidgetActive = false;
              toothpickSide = -toothpickSide;
            }
            pickMesh.position.x = toothpickSide < 0 ? 0 : 0.08;
            pickMesh.rotation.z = toothpickSide < 0 ? 0.3 : -0.3;
          }
        },
      },
    };
  },
  customizeReaction: (kind, tNorm, _tilt, out) => {
    const pulse = Math.sin(tNorm * Math.PI);
    if (kind === 'check') {
      // Single decisive palm slap on rail
      out.handROffset.set(0, 0.045 * Math.sin(Math.min(1, tNorm * 1.6) * Math.PI), 0.02 * pulse);
    } else if (kind === 'call') {
      out.reachRPalm = 'flick';
    } else if (kind === 'bet' || kind === 'raise') {
      out.leanDelta = 0.08 * pulse;
      out.expression = 'smug';
      out.expressionWeight = 0.6;
    } else if (kind === 'fold') {
      out.reachRPalm = 'flick';
      out.leanDelta = -0.09 * pulse;
      out.expression = 'annoyed';
      out.expressionWeight = 0.6;
    } else if (kind === 'all-in') {
      out.leanDelta = 0.1 * pulse;
      out.expression = 'angry';
      out.expressionWeight = 0.5;
    } else if (kind === 'win') {
      out.leanDelta = -0.08 * pulse;
      out.expression = 'smug';
      out.expressionWeight = 0.9;
    } else if (kind === 'lose') {
      out.expression = 'annoyed';
      out.expressionWeight = 0.85;
    } else if (kind === 'declare') {
      out.handROffset.set(0.03 * pulse, 0.08 * pulse, 0.08 * pulse);
      out.reachRPalm = 'point';
      out.mouthOverride = 'o';
    }
  },
};

export function buildSoiFigure(
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  return buildRivalRig(SOI_CHARACTER_SPEC, shared, lod);
}
