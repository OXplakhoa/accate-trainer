import { crease } from '../smoothGeometry';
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

const DA_COLORS = {
  headStone: FIGURE_COLORS.stoneGrey, // #7c8a85
  headEdge: 0xcdd8d3,
  ink: 0x1d2422,
  cardigan: 0x3e4a47,
  shirt: 0x9cb0aa,
  hand: 0x8d9a95,
  placket: 0x2f3836,
  glasses: 0xc9ccd1,
  glassCup: 0xd9ecef,
  tea: 0xb5651d,
  ice: 0xeef6f7,
} as const;

function buildDaStoneHead(lod: FigureLod): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Stone neck
  const neckRaw = new THREE.CylinderGeometry(0.1, 0.12, 0.13, lod === 0 ? 10 : 8);
  parts.push(placePart(neckRaw, 0x6e7b76, { pos: [0, 0.03, 0] }));
  neckRaw.dispose();

  // Faceted stone block: icosahedron detail 0, scaled (1.15, 1.0, 0.95), flat-cut top at local y <= 0.47
  const stoneRaw = new THREE.IcosahedronGeometry(0.245, 0);
  const stone = placePart(stoneRaw, DA_COLORS.headStone, {
    pos: [0, 0.255, 0.01],
    scale: [1.15, 1.0, 0.95],
  });
  stoneRaw.dispose();

  const pos = stone.attributes.position as THREE.BufferAttribute;
  const col = stone.attributes.color as THREE.BufferAttribute;
  const edgeCol = new THREE.Color(DA_COLORS.headEdge);
  const flatTopY = 0.468;

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > flatTopY) {
      y = flatTopY;
      pos.setY(i, y);
      // Bright bevel highlight on flat crown rim
      col.setXYZ(i, edgeCol.r, edgeCol.g, edgeCol.b);
    } else if (y > flatTopY - 0.055 && Math.hypot(x, z) > 0.14) {
      col.setXYZ(i, edgeCol.r, edgeCol.g, edgeCol.b);
    }
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  crease(stone, 40);
  parts.push(stone);

  // Eyes: two short horizontal dark bars matching 2D avatar
  const eyeBarRaw = new THREE.BoxGeometry(0.068, 0.018, 0.022);
  parts.push(placePart(eyeBarRaw, DA_COLORS.ink, { pos: [0.088, 0.275, 0.215] }));
  parts.push(placePart(eyeBarRaw, DA_COLORS.ink, { pos: [-0.088, 0.275, 0.215] }));
  eyeBarRaw.dispose();

  return mergeParts(parts);
}

function buildIcedTeaGlass(lod: FigureLod): THREE.BufferGeometry {
  const segs = lod === 0 ? 12 : 8;
  const parts: THREE.BufferGeometry[] = [];

  // Glass tumbler (r 0.035, h 0.09)
  const glassRaw = new THREE.CylinderGeometry(0.035, 0.03, 0.09, segs);
  parts.push(placePart(glassRaw, DA_COLORS.glassCup, { pos: [0, 0.045, 0] }));
  glassRaw.dispose();

  // Tea interior (r 0.031, h 0.07) — slightly proud at top surface
  const teaRaw = new THREE.CylinderGeometry(0.031, 0.028, 0.07, segs);
  parts.push(placePart(teaRaw, DA_COLORS.tea, { pos: [0, 0.044, 0] }));
  teaRaw.dispose();

  // 3 ice cubes (0.018^3) floating near top
  const cubeRaw = new THREE.BoxGeometry(0.018, 0.018, 0.018);
  parts.push(placePart(cubeRaw, DA_COLORS.ice, { pos: [-0.01, 0.078, 0.006], rot: [0.2, 0.4, 0.1] }));
  parts.push(placePart(cubeRaw, DA_COLORS.ice, { pos: [0.011, 0.08, -0.004], rot: [-0.15, 0.9, 0.2] }));
  parts.push(placePart(cubeRaw, DA_COLORS.ice, { pos: [0.0, 0.083, 0.012], rot: [0.3, -0.3, -0.1] }));
  cubeRaw.dispose();

  return mergeParts(parts);
}

export const DA_CHARACTER_SPEC: RivalCharacterSpec = {
  rivalId: 'da',
  displayName: 'Đá',
  lightHead: false,
  expressiveness: 0.35,
  reactionScale: 0.55,
  body: {
    width: 1.12,
    height: 1.0,
    depth: 0.95,
    waist: 1.0,
    hipsLift: 0,
    restLean: 0,
    shoulderDrop: 0,
    neckLength: 0.24,
    armRest: 'folded',
  },
  outfit: {
    top: DA_COLORS.cardigan,
    shirt: DA_COLORS.shirt,
    sleeve: DA_COLORS.cardigan,
    cuff: DA_COLORS.shirt,
    hand: DA_COLORS.hand,
    button: DA_COLORS.placket,
  },
  face: {
    browColor: DA_COLORS.ink,
    mouthColor: DA_COLORS.ink,
    lidColor: DA_COLORS.headStone,
    neutralMouth: 'flat',
    neutralLids: 0.1,
    eyePosL: [0.088, 0.275, 0.212],
    eyePosR: [-0.088, 0.275, 0.212],
    browPosL: [0.088, 0.312, 0.22],
    browPosR: [-0.088, 0.312, 0.22],
    mouthPos: [0, 0.18, 0.215],
    eyeRadiusL: 0.032,
    eyeRadiusR: 0.032,
    browWidth: 0.064,
    browThickness: 0.01,
    mouthScale: 0.85,
  },
  idle: {
    breathBpm: 10,
    breathAmp: 0.008,
    blinkMinSec: 5,
    blinkMaxSec: 8,
    blinkDurationMs: 140,
    fidgetMinSec: 12,
    fidgetMaxSec: 18,
    gazeTurnSec: 0.6,
    gazeStyle: 'cards-pot',
  },
  reactionDurations: {
    check: 300,
    call: 650,
    bet: 700,
    raise: 700,
    fold: 500,
    'all-in': 800,
    win: 900,
    lose: 700,
    declare: 450,
  },
  buildExtraTorsoParts: (lod) => {
    // Reading glasses tucked into breast pocket (2 small torus rings, <= 120 tris)
    const parts: THREE.BufferGeometry[] = [];
    const ringRaw = new THREE.TorusGeometry(0.022, 0.0045, lod === 0 ? 6 : 4, lod === 0 ? 12 : 8);
    parts.push(placePart(ringRaw, DA_COLORS.glasses, { pos: [0.13, 0.09, 0.205] }));
    parts.push(placePart(ringRaw, DA_COLORS.glasses, { pos: [0.18, 0.09, 0.195] }));
    ringRaw.dispose();
    return parts;
  },
  buildHeadAndProps: ({ lod, shared, joints, ownedGeometries }) => {
    const headGeo = buildDaStoneHead(lod);
    ownedGeometries.add(headGeo);
    const headMesh = new THREE.Mesh(headGeo, shared.figureMatte);
    headMesh.name = 'HeadDa';
    joints.head.add(headMesh);

    // Iced tea glass on rail to character's right (-X local)
    const glassGeo = buildIcedTeaGlass(lod);
    ownedGeometries.add(glassGeo);
    const glassMesh = new THREE.Mesh(glassGeo, shared.figureMatte);
    glassMesh.name = 'PropIcedTea';
    const glassBasePos = new THREE.Vector3(-0.34, 0.125, 0.36);
    glassMesh.position.copy(glassBasePos);
    glassMesh.castShadow = false;
    glassMesh.receiveShadow = false;
    joints.props.table.add(glassMesh);

    return {
      headMesh,
      runtime: {
        onUpdate: (_dt, _frame, { fidgetPhase, reducedMotion }) => {
          if (reducedMotion || fidgetPhase <= 0) {
            glassMesh.position.copy(glassBasePos);
            glassMesh.rotation.set(0, 0, 0);
            return;
          }
          // Sip iced tea fidget: lift glass smoothly to mouth and set back down
          const lift = Math.sin(fidgetPhase * Math.PI);
          glassMesh.position.set(
            glassBasePos.x + 0.28 * lift,
            glassBasePos.y + 0.44 * lift,
            glassBasePos.z - 0.12 * lift,
          );
          glassMesh.rotation.z = -0.35 * lift;
        },
      },
    };
  },
  customizeReaction: (kind, tNorm, _tilt, out) => {
    const pulse = Math.sin(tNorm * Math.PI);
    if (kind === 'check') {
      // Single minimal finger tap on rail
      out.handROffset.set(-0.22 * pulse, 0.02 * Math.sin(tNorm * Math.PI), 0.02 * pulse);
      out.leanDelta = 0;
      out.headPitchDelta = 0.02 * pulse;
    } else if (kind === 'bet' || kind === 'raise') {
      out.leanDelta = 0.04 * pulse;
      out.expression = 'focused';
      out.expressionWeight = 0.6;
    } else if (kind === 'fold') {
      out.reachRPalm = 'push';
      out.leanDelta = 0;
      out.expression = null;
    } else if (kind === 'all-in') {
      out.leanDelta = 0.04 * pulse;
      out.expression = null;
    } else if (kind === 'win') {
      // Subtle single nod, flat mouth (never smiles)
      out.headPitchDelta = 0.08 * pulse;
      out.expression = null;
      out.mouthOverride = 'flat';
    } else if (kind === 'lose') {
      out.chestScaleDelta = -0.01 * pulse;
      out.expression = 'annoyed';
      out.expressionWeight = 0.4;
      out.leanDelta = 0;
    } else if (kind === 'declare') {
      out.handROffset.set(-0.22 * pulse, 0.09 * pulse, 0.02 * pulse);
      out.mouthOverride = 'flat';
    }
  },
};

export function buildDaFigure(
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  return buildRivalRig(DA_CHARACTER_SPEC, shared, lod);
}
