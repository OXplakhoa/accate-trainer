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

const DIEN_COLORS = {
  skin: FIGURE_COLORS.skinPeach, // #f6c7a8
  hairCoral: 0xf07167,
  hairGold: 0xffd166,
  sclera: 0xffffff,
  pupil: 0x1d1115,
  mouthBorder: 0x6b1d28,
  brow: 0xb8323f,
  bomber: 0x7c2432,
  tee: 0xfff1e6,
} as const;

function buildDienHeadGeometry(lod: FigureLod): THREE.BufferGeometry {
  const sSeg = lod === 0 ? 18 : 12;
  const sRing = lod === 0 ? 14 : 10;
  const parts: THREE.BufferGeometry[] = [];

  // Neck (extends cleanly into bomber collar)
  const neckRaw = new THREE.CylinderGeometry(0.088, 0.105, 0.22, lod === 0 ? 10 : 8);
  parts.push(placePart(neckRaw, DIEN_COLORS.skin, { pos: [0, -0.015, 0] }));
  neckRaw.dispose();

  // Round human head
  const headRaw = new THREE.SphereGeometry(0.212, sSeg, sRing);
  parts.push(placePart(headRaw, DIEN_COLORS.skin, { pos: [0, 0.25, 0.01] }));
  headRaw.dispose();

  // 7 spiky hair cones fanned across crown (coral #f07167 with gold tips #ffd166)
  // Peak local y ~0.64 -> with hipsLift 0.14 world peak ~1.17 u (within §3 1.20 ± 0.04 u, tallest at table)
  const spikes: readonly {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly h: number;
    readonly rotZ: number;
    readonly rotX: number;
  }[] = [
    { x: 0.0, y: 0.552, z: -0.01, h: 0.21, rotZ: 0.0, rotX: -0.18 },
    { x: 0.09, y: 0.5, z: -0.01, h: 0.18, rotZ: -0.35, rotX: -0.16 },
    { x: -0.09, y: 0.5, z: -0.01, h: 0.18, rotZ: 0.35, rotX: -0.16 },
    { x: 0.22, y: 0.42, z: -0.02, h: 0.16, rotZ: -0.84, rotX: -0.1 },
    { x: -0.22, y: 0.42, z: -0.02, h: 0.16, rotZ: 0.84, rotX: -0.1 },
    { x: 0.055, y: 0.48, z: -0.085, h: 0.145, rotZ: -0.22, rotX: -0.45 },
    { x: -0.055, y: 0.48, z: -0.085, h: 0.145, rotZ: 0.22, rotX: -0.45 },
  ];

  const radial = lod === 0 ? 7 : 5;
  const goldCol = new THREE.Color(DIEN_COLORS.hairGold);

  for (const sp of spikes) {
    const coneRaw = new THREE.ConeGeometry(0.044, sp.h, radial);
    const cone = placePart(coneRaw, DIEN_COLORS.hairCoral);
    coneRaw.dispose();

    // Paint upper 35% of each spike tip gold (#ffd166)
    const pos = cone.attributes.position as THREE.BufferAttribute;
    const col = cone.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      if (pos.getY(i) > sp.h * 0.16) {
        col.setXYZ(i, goldCol.r, goldCol.g, goldCol.b);
      }
    }
    col.needsUpdate = true;

    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(sp.x, sp.y, sp.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(sp.rotX, 0, sp.rotZ)),
      new THREE.Vector3(1, 1, 1),
    );
    cone.applyMatrix4(m);
    parts.push(cone);
  }

  // Mismatched wide manic eyes: left (+X) r 0.030, right (-X) r 0.034 (matches §3.5 & 2D avatar)
  const eyeConfigs: readonly [number, number][] = [
    [0.078, 0.03], // character left (+X)
    [-0.078, 0.034], // character right (-X)
  ];
  for (const [ex, radius] of eyeConfigs) {
    const scleraRaw = new THREE.SphereGeometry(radius * 1.45, 10, 8);
    parts.push(
      placePart(scleraRaw, DIEN_COLORS.sclera, {
        pos: [ex, 0.272, 0.19],
        scale: [1, 1, 0.65],
      }),
    );
    scleraRaw.dispose();

    const pupilRaw = new THREE.SphereGeometry(radius * 0.62, 8, 6);
    parts.push(
      placePart(pupilRaw, DIEN_COLORS.pupil, {
        pos: [ex, 0.272, 0.214],
      }),
    );
    pupilRaw.dispose();
  }

  return mergeParts(parts);
}

function buildEnergyDrinkCan(lod: FigureLod): THREE.BufferGeometry {
  const segs = lod === 0 ? 10 : 8;
  const parts: THREE.BufferGeometry[] = [];
  const canRaw = new THREE.CylinderGeometry(0.024, 0.024, 0.085, segs);
  parts.push(placePart(canRaw, DIEN_COLORS.hairCoral, { pos: [0, 0.0425, 0] }));
  canRaw.dispose();

  const bandRaw = new THREE.CylinderGeometry(0.0246, 0.0246, 0.02, segs, 1, true);
  parts.push(placePart(bandRaw, DIEN_COLORS.hairGold, { pos: [0, 0.044, 0] }));
  bandRaw.dispose();

  return mergeParts(parts);
}

function buildLightningFxGeometry(): THREE.BufferGeometry {
  // 3 flat zig-zag sparks around/behind hair (-Z local so never overlaps table/board)
  const parts: THREE.BufferGeometry[] = [];
  const segRaw = new THREE.BoxGeometry(0.014, 0.052, 0.008);
  const boltOffsets: readonly [number, number, number, number][] = [
    [0.24, 0.5, -0.05, -0.35],
    [-0.24, 0.5, -0.05, 0.35],
    [0.0, 0.61, -0.09, 0.15],
  ];
  for (const [bx, by, bz, rz] of boltOffsets) {
    parts.push(placePart(segRaw, DIEN_COLORS.hairGold, { pos: [bx, by, bz], rot: [0, 0, rz] }));
    parts.push(
      placePart(segRaw, DIEN_COLORS.hairGold, {
        pos: [bx + (bx >= 0 ? 0.022 : -0.022), by - 0.036, bz],
        rot: [0, 0, -rz],
      }),
    );
  }
  segRaw.dispose();
  return mergeParts(parts);
}

export const DIEN_CHARACTER_SPEC: RivalCharacterSpec = {
  rivalId: 'dien',
  displayName: 'Điên',
  lightHead: false,
  expressiveness: 1.0,
  reactionScale: 1.35,
  body: {
    width: 0.95,
    height: 1.02,
    depth: 0.9,
    waist: 0.95,
    hipsLift: 0.14, // Always half-standing, including reduced motion (§2.4, §3.5)
    restLean: 0.28,
    shoulderDrop: 0,
    neckLength: 0.24,
    armRest: 'one-hand-rail',
  },
  armRestOverride: {
    left: [0.21, 0.168, 0.39],
    right: [-0.23, 0.215, 0.36],
  },
  outfit: {
    top: DIEN_COLORS.bomber,
    shirt: DIEN_COLORS.tee,
    sleeve: DIEN_COLORS.bomber,
    sleeveStripe: DIEN_COLORS.hairCoral,
    cuff: DIEN_COLORS.hairCoral,
    hand: DIEN_COLORS.skin,
  },
  face: {
    browColor: DIEN_COLORS.brow,
    mouthColor: DIEN_COLORS.mouthBorder,
    teethColor: DIEN_COLORS.sclera,
    lidColor: DIEN_COLORS.skin,
    neutralMouth: 'grin',
    neutralLids: 0.1,
    eyePosL: [0.078, 0.272, 0.192],
    eyePosR: [-0.078, 0.272, 0.192],
    browPosL: [0.078, 0.322, 0.202],
    browPosR: [-0.078, 0.328, 0.202],
    mouthPos: [0, 0.175, 0.208],
    eyeRadiusL: 0.044,
    eyeRadiusR: 0.048,
    browWidth: 0.068,
    browThickness: 0.012,
    mouthScale: 1.08,
  },
  idle: {
    breathBpm: 22,
    breathAmp: 0.018,
    blinkMinSec: 1.5,
    blinkMaxSec: 2.5,
    blinkDurationMs: 110,
    doubleBlink: true,
    fidgetMinSec: 2,
    fidgetMaxSec: 4,
    gazeTurnSec: 0.15,
    gazeStyle: 'darting',
  },
  reactionDurations: {
    check: 450,
    call: 700,
    bet: 1000,
    raise: 1000,
    fold: 700,
    'all-in': 1400,
    win: 1300,
    lose: 1100,
    declare: 700,
  },
  buildExtraWristLParts: (lod) => {
    // Gold wristband on left wrist (merged into foreArmL, fitted so all vertices >= 0.125, <= 64 tris)
    const bandRaw = new THREE.CylinderGeometry(0.036, 0.036, 0.028, lod === 0 ? 10 : 8, 1, true);
    bandRaw.rotateX(Math.PI / 2);
    const band = placePart(bandRaw, DIEN_COLORS.hairGold, {
      pos: [0, 0.002, -0.025],
      scale: [1.08, 0.72, 1.0],
    });
    bandRaw.dispose();
    return [band];
  },
  buildHeadAndProps: ({ lod, shared, joints, ownedGeometries }) => {
    const headGeo = buildDienHeadGeometry(lod);
    ownedGeometries.add(headGeo);
    const headMesh = new THREE.Mesh(headGeo, shared.figureMatte);
    headMesh.name = 'HeadDien';
    joints.head.add(headMesh);

    // Energy drink can on rail (character's right = -X local)
    const canGeo = buildEnergyDrinkCan(lod);
    ownedGeometries.add(canGeo);
    const canMesh = new THREE.Mesh(canGeo, shared.figureMatte);
    canMesh.name = 'PropEnergyCan';
    canMesh.position.set(-0.34, 0.125, 0.35);
    canMesh.castShadow = false;
    canMesh.receiveShadow = false;
    joints.props.table.add(canMesh);

    // Lightning sparks FX (hidden at rest, 300 ms burst on all-in / big raise)
    const fxGeo = buildLightningFxGeometry();
    ownedGeometries.add(fxGeo);
    const fxMesh = new THREE.Mesh(fxGeo, shared.figureFx);
    fxMesh.name = 'FxDienSparks';
    fxMesh.visible = false;
    fxMesh.castShadow = false;
    fxMesh.receiveShadow = false;
    joints.props.head.add(fxMesh);

    let sparkTimerMs = 0;

    return {
      headMesh,
      runtime: {
        onReaction: (kind, ctx, reducedMotion) => {
          if (reducedMotion) {
            sparkTimerMs = 0;
            fxMesh.visible = false;
            return;
          }
          if (kind === 'all-in' || (kind === 'raise' && ctx.isAllInSized)) {
            sparkTimerMs = 300;
          }
        },
        onUpdate: (dtSec, _frame, { fidgetPhase, fidgetKind, reducedMotion }) => {
          if (reducedMotion) {
            sparkTimerMs = 0;
            fxMesh.visible = false;
            canMesh.rotation.y = 0;
            return;
          }
          if (sparkTimerMs > 0) {
            sparkTimerMs = Math.max(0, sparkTimerMs - dtSec * 1000);
            fxMesh.visible = sparkTimerMs > 0;
            const pulse = 0.85 + Math.sin(sparkTimerMs * 0.08) * 0.25;
            fxMesh.scale.setScalar(pulse);
          } else {
            fxMesh.visible = false;
          }
          // Spin energy drink can on fidgetKind === 2
          if (fidgetPhase > 0 && fidgetKind === 2) {
            canMesh.rotation.y = fidgetPhase * Math.PI * 2;
          }
        },
      },
    };
  },
  customizeReaction: (kind, tNorm, _tilt, out) => {
    const pulse = Math.sin(tNorm * Math.PI);
    if (kind === 'check') {
      // Rare; drums both hands on rail + head shake + annoyed
      out.handLOffset.set(0, Math.abs(Math.sin(tNorm * Math.PI * 4)) * 0.03, 0);
      out.handROffset.set(0, Math.abs(Math.cos(tNorm * Math.PI * 4)) * 0.03, 0);
      out.headYawDelta = Math.sin(tNorm * Math.PI * 4) * 0.22;
      out.expression = 'annoyed';
      out.expressionWeight = 0.8;
    } else if (kind === 'call') {
      out.reachRPalm = 'flick';
      out.mouthOverride = 'grin';
    } else if (kind === 'bet' || kind === 'raise') {
      out.hipsYDelta = 0.04 * pulse;
      out.headPitchDelta = -0.1 * pulse;
      out.leanDelta = 0.02 * pulse;
      out.mouthOverride = 'grin';
    } else if (kind === 'fold') {
      // Big flick + lean back bounce
      out.reachRPalm = 'flick';
      out.leanDelta = -0.15 * Math.sin(Math.min(1, tNorm * 1.4) * Math.PI);
    } else if (kind === 'all-in') {
      // Largest reaction at the table: big windup + both hands sweep, rise +0.06, huge grin
      const windup = tNorm < 0.3 ? -Math.sin((tNorm / 0.3) * Math.PI) * 0.18 : 0.02 * pulse;
      out.hipsYDelta = 0.06 * pulse;
      out.leanDelta = windup;
      out.headPitchDelta = -0.14 * pulse;
      out.handLOffset.set(0.05 * pulse, 0.06 * pulse, 0.05 * pulse);
      out.handROffset.set(-0.05 * pulse, 0.06 * pulse, 0.05 * pulse);
      out.mouthOverride = 'grin';
      out.expression = 'happy';
      out.expressionWeight = 1.0;
    } else if (kind === 'win') {
      // Both fists pump to shoulder height (strictly <= hair top), double bounce, grin
      const bounce = Math.abs(Math.sin(tNorm * Math.PI * 2));
      out.hipsYDelta = 0.035 * bounce;
      out.reachLTarget = null;
      out.reachRTarget = null;
      out.handLOffset.set(0.04 * pulse, 0.22 * pulse, -0.12 * pulse);
      out.handROffset.set(-0.04 * pulse, 0.22 * pulse, -0.12 * pulse);
      out.mouthOverride = 'grin';
      out.expression = 'happy';
      out.expressionWeight = 1.0;
    } else if (kind === 'lose') {
      // Hands up to temples in despair, scared -> angry
      out.handLOffset.set(-0.06 * pulse, 0.28 * pulse, -0.18 * pulse);
      out.handROffset.set(0.06 * pulse, 0.28 * pulse, -0.18 * pulse);
      out.expression = tNorm < 0.45 ? 'scared' : 'angry';
      out.expressionWeight = 0.95;
    } else if (kind === 'declare') {
      out.hipsYDelta = 0.03 * pulse;
      out.handROffset.set(0.02 * pulse, 0.09 * pulse, 0.08 * pulse);
      out.reachRPalm = 'point';
      out.mouthOverride = 'o';
    }
  },
};

export function buildDienFigure(
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  return buildRivalRig(DIEN_CHARACTER_SPEC, shared, lod);
}
