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

const THO_COLORS = {
  fur: FIGURE_COLORS.furRabbit, // #f3f5ef
  earOuter: FIGURE_COLORS.thoEarOuter, // #e8ece2
  earInner: FIGURE_COLORS.thoEarInner, // #e6b0b0
  eye: 0x29302a,
  brow: 0x9aa39a,
  mouth: 0x6e7870,
  hoodie: FIGURE_COLORS.thoHoodie, // #b7cba9 (light sage, NEVER dark sage)
  trim: FIGURE_COLORS.thoHoodieTrim, // #4e5c4c
  mug: FIGURE_COLORS.thoMug, // #c6d8b9
  milk: 0xf3f5ef,
  glint: 0xffffff,
} as const;

function buildThoHeadGeometry(lod: FigureLod): THREE.BufferGeometry {
  const sSeg = lod === 0 ? 16 : 12;
  const sRing = lod === 0 ? 12 : 8;
  const parts: THREE.BufferGeometry[] = [];

  // Slim neck
  const neckRaw = new THREE.CylinderGeometry(0.082, 0.098, 0.11, lod === 0 ? 10 : 8);
  parts.push(placePart(neckRaw, THO_COLORS.fur, { pos: [0, 0.01, 0] }));
  neckRaw.dispose();

  // Small round rabbit head (r = 0.20, centered at y = 0.155 -> top ~0.355 local -> world ~0.75 u)
  const headRaw = new THREE.SphereGeometry(0.2, sSeg, sRing);
  parts.push(
    placePart(headRaw, THO_COLORS.fur, {
      pos: [0, 0.155, 0.0],
      scale: [1.0, 0.96, 0.98],
    }),
  );
  headRaw.dispose();

  // Worried dark eyes + white glint
  const eyeRaw = new THREE.SphereGeometry(0.025, 8, 6);
  const glintRaw = new THREE.SphereGeometry(0.008, 5, 4);
  for (const sx of [-1, 1]) {
    parts.push(placePart(eyeRaw, THO_COLORS.eye, { pos: [sx * 0.072, 0.172, 0.178] }));
    parts.push(
      placePart(glintRaw, THO_COLORS.glint, {
        pos: [sx * 0.078, 0.181, 0.198],
      }),
    );
  }
  eyeRaw.dispose();
  glintRaw.dispose();

  // Pink triangular nose (#e6b0b0)
  const noseRaw = new THREE.ConeGeometry(0.022, 0.024, 3);
  noseRaw.rotateX(Math.PI);
  parts.push(
    placePart(noseRaw, THO_COLORS.earInner, {
      pos: [0, 0.132, 0.196],
      scale: [1.1, 0.85, 0.6],
    }),
  );
  noseRaw.dispose();

  // Rosy cheek blushes
  const blushRaw = new THREE.SphereGeometry(0.028, 6, 5);
  for (const sx of [-1, 1]) {
    parts.push(
      placePart(blushRaw, THO_COLORS.earInner, {
        pos: [sx * 0.115, 0.125, 0.152],
        scale: [1.1, 0.65, 0.55],
      }),
    );
  }
  blushRaw.dispose();

  return mergeParts(parts);
}

function buildThoEarsGeometry(lod: FigureLod): THREE.BufferGeometry {
  const seg = lod === 0 ? 10 : 7;
  const ring = lod === 0 ? 8 : 6;
  const parts: THREE.BufferGeometry[] = [];

  // 2 tall slim parallel rounded ears (0.06 x 0.34) rising to world ~1.11 u (1.12 +- 0.04 u)
  const outerRaw = new THREE.SphereGeometry(0.03, seg, ring);
  const innerRaw = new THREE.SphereGeometry(0.017, seg, ring);

  for (const sx of [-1, 1]) {
    parts.push(
      placePart(outerRaw, THO_COLORS.earOuter, {
        pos: [sx * 0.078, 0.23, 0.0],
        scale: [1.0, 5.9, 0.68],
      }),
    );
    parts.push(
      placePart(innerRaw, THO_COLORS.earInner, {
        pos: [sx * 0.078, 0.225, 0.014],
        scale: [0.95, 5.1, 0.38],
      }),
    );
  }
  outerRaw.dispose();
  innerRaw.dispose();

  return mergeParts(parts);
}

function buildMilkMugGeometry(lod: FigureLod): THREE.BufferGeometry {
  const segs = lod === 0 ? 12 : 8;
  const parts: THREE.BufferGeometry[] = [];

  // Mug body r 0.035, h 0.07 (#c6d8b9)
  const mugRaw = new THREE.CylinderGeometry(0.035, 0.032, 0.07, segs);
  parts.push(placePart(mugRaw, THO_COLORS.mug, { pos: [0, 0.035, 0] }));
  mugRaw.dispose();

  // Warm milk surface inside top (#f3f5ef), NO steam
  const milkRaw = new THREE.CylinderGeometry(0.031, 0.031, 0.008, segs);
  parts.push(placePart(milkRaw, THO_COLORS.milk, { pos: [0, 0.067, 0] }));
  milkRaw.dispose();

  // Small mug handle
  const handleRaw = new THREE.TorusGeometry(0.017, 0.0045, 5, lod === 0 ? 8 : 6);
  parts.push(placePart(handleRaw, THO_COLORS.mug, { pos: [0.036, 0.036, 0] }));
  handleRaw.dispose();

  return mergeParts(parts);
}

export const THO_CHARACTER_SPEC: RivalCharacterSpec = {
  rivalId: 'tho',
  displayName: 'Thỏ',
  lightHead: true,
  expressiveness: 0.9,
  reactionScale: 0.72,
  body: {
    width: 0.84,
    height: 0.9,
    depth: 0.85,
    waist: 1.0,
    hipsLift: 0,
    restLean: -0.04,
    shoulderDrop: -0.03, // Hunched/raised shoulders
    neckLength: 0.24,
    recessZ: 0.05, // Recessed 0.05 u back from table (§3.7)
    armRest: 'mug',
  },
  armRestOverride: {
    left: [0.068, 0.205, 0.3],
    right: [-0.068, 0.205, 0.3],
  },
  outfit: {
    top: THO_COLORS.hoodie,
    shirt: THO_COLORS.trim,
    sleeve: THO_COLORS.hoodie,
    cuff: THO_COLORS.trim,
    hand: THO_COLORS.earOuter,
    button: THO_COLORS.trim,
  },
  face: {
    browColor: THO_COLORS.brow,
    mouthColor: THO_COLORS.mouth,
    lidColor: THO_COLORS.fur,
    neutralMouth: 'flat',
    neutralLids: 0.1,
    eyePosL: [0.072, 0.172, 0.178],
    eyePosR: [-0.072, 0.172, 0.178],
    browPosL: [0.072, 0.222, 0.184],
    browPosR: [-0.072, 0.222, 0.184],
    mouthPos: [0, 0.088, 0.19],
    eyeRadiusL: 0.028,
    eyeRadiusR: 0.028,
    browWidth: 0.054,
    browThickness: 0.009,
    mouthScale: 0.78,
  },
  idle: {
    breathBpm: 18,
    breathAmp: 0.01,
    blinkMinSec: 2.0,
    blinkMaxSec: 3.0,
    blinkDurationMs: 120,
    fidgetMinSec: 5.0,
    fidgetMaxSec: 8.0,
    getFidgetDurationSec: (kind) => (kind === 1 ? 0.9 : 0.32),
    gazeTurnSec: 0.45,
    gazeStyle: 'avoidant',
  },
  reactionDurations: {
    check: 350,
    call: 750,
    bet: 800,
    raise: 800,
    fold: 500,
    'all-in': 1000,
    win: 1000,
    lose: 900,
    declare: 450,
  },
  buildExtraTorsoParts: (lod) => {
    const parts: THREE.BufferGeometry[] = [];

    // Bunched lowered hood collar: torus r 0.15, tube 0.05 (§3.7)
    const hoodRaw = new THREE.TorusGeometry(0.15, 0.05, lod === 0 ? 8 : 6, lod === 0 ? 16 : 12);
    hoodRaw.rotateX(Math.PI / 2);
    parts.push(placePart(hoodRaw, THO_COLORS.hoodie, { pos: [0, 0.2, 0.01] }));
    hoodRaw.dispose();

    // Hood collar trim
    const trimRaw = new THREE.TorusGeometry(0.152, 0.012, 4, lod === 0 ? 14 : 10);
    trimRaw.rotateX(Math.PI / 2);
    parts.push(placePart(trimRaw, THO_COLORS.trim, { pos: [0, 0.23, 0.015] }));
    trimRaw.dispose();

    // 2 drawstrings (r 0.004, l 0.08, #f3f5ef)
    const stringRaw = new THREE.CylinderGeometry(0.004, 0.004, 0.08, 5);
    for (const sx of [-1, 1]) {
      parts.push(
        placePart(stringRaw, THO_COLORS.fur, {
          pos: [sx * 0.036, 0.135, 0.178],
          rot: [-0.08, 0, sx * 0.06],
        }),
      );
    }
    stringRaw.dispose();

    // Hoodie front pocket trim
    const pocketRaw = new THREE.BoxGeometry(0.19, 0.085, 0.02);
    parts.push(placePart(pocketRaw, THO_COLORS.trim, { pos: [0, -0.09, 0.168] }));
    pocketRaw.dispose();

    return parts;
  },
  buildHeadAndProps: ({ lod, shared, joints, ownedGeometries }) => {
    const headGeo = buildThoHeadGeometry(lod);
    ownedGeometries.add(headGeo);
    const headMesh = new THREE.Mesh(headGeo, shared.figureMatte);
    headMesh.name = 'HeadTho';
    joints.head.add(headMesh);

    // Tall slim ears pivoted at top of skull (upright ~1.11 u, folded back toward ~0.95 u)
    const earsGroup = new THREE.Group();
    earsGroup.name = 'ThoEars';
    earsGroup.position.set(0, 0.3, -0.02);
    const earsGeo = buildThoEarsGeometry(lod);
    ownedGeometries.add(earsGeo);
    const earsMesh = new THREE.Mesh(earsGeo, shared.figureMatte);
    earsMesh.castShadow = false;
    earsMesh.receiveShadow = false;
    earsGroup.add(earsMesh);
    joints.head.add(earsGroup);

    // Warm milk mug held by both hands at rest/sip, set cleanly on rail during chip/card reactions
    const mugGeo = buildMilkMugGeometry(lod);
    ownedGeometries.add(mugGeo);
    const mugMesh = new THREE.Mesh(mugGeo, shared.figureMatte);
    mugMesh.name = 'PropMilkMug';
    mugMesh.castShadow = false;
    mugMesh.receiveShadow = false;
    const mugRestPos = new THREE.Vector3(0, 0.165, 0.335);
    const mugRailPos = new THREE.Vector3(0, 0.125, 0.34);
    mugMesh.position.copy(mugRestPos);
    joints.root.add(mugMesh);

    const invRoot = new THREE.Matrix4();
    const posL = new THREE.Vector3();
    const posR = new THREE.Vector3();
    const mid = new THREE.Vector3();

    const syncMugBetweenHands = () => {
      joints.root.updateMatrixWorld(true);
      invRoot.copy(joints.root.matrixWorld).invert();
      joints.handL.getWorldPosition(posL).applyMatrix4(invRoot);
      joints.handR.getWorldPosition(posR).applyMatrix4(invRoot);
      mid.addVectors(posL, posR).multiplyScalar(0.5);
      mugMesh.position.set(mid.x, Math.max(0.125, mid.y - 0.032), mid.z + 0.032);
    };
    syncMugBetweenHands();

    return {
      headMesh,
      runtime: {
        onUpdate: (_dt, _frame, { reaction, expression, expressionWeight, fidgetPhase, fidgetKind, reducedMotion }) => {
          const scaredFold = expression === 'scared' ? -1.02 * expressionWeight : 0;
          if (reducedMotion) {
            // §3.7 Reduced motion: static ears per expression (folded back when scared)
            earsGroup.rotation.set(scaredFold, 0, 0);
            syncMugBetweenHands();
            return;
          }

          // Ears fold back toward ~0.95 u on scared / fold / all-in / lose; perk up on bet / win
          let earRotX = scaredFold;
          let earRotZ = 0;
          if (reaction) {
            const p = Math.sin((reaction.elapsedMs / reaction.durationMs) * Math.PI);
            if (
              reaction.kind === 'fold' ||
              reaction.kind === 'all-in' ||
              reaction.kind === 'lose'
            ) {
              earRotX = Math.min(earRotX, -1.05 * p);
            } else if (reaction.kind === 'bet' || reaction.kind === 'raise' || reaction.kind === 'win') {
              earRotX = 0.08 * p;
            }
          } else if (fidgetPhase > 0 && fidgetKind === 2) {
            // Subtle nervous ear twitch
            earRotZ = Math.sin(fidgetPhase * Math.PI * 2) * 0.1;
          }
          earsGroup.rotation.set(earRotX, 0, earRotZ);

          // Set mug on rail when reaching/tapping, otherwise cup between both hands
          if (reaction && reaction.kind !== 'declare') {
            mugMesh.position.copy(mugRailPos);
          } else if (!reaction && fidgetPhase > 0 && fidgetKind === 0) {
            mugMesh.position.copy(mugRailPos);
          } else {
            syncMugBetweenHands();
          }
        },
      },
    };
  },
  customizeReaction: (kind, tNorm, _tilt, out) => {
    const pulse = Math.sin(tNorm * Math.PI);
    if (kind === 'check') {
      // Very light single tap, looking down
      out.handROffset.set(0, 0.018 * pulse, 0.02 * pulse);
      out.headPitchDelta = 0.12 * pulse;
    } else if (kind === 'call') {
      // Timid slow push with slight mid-way hesitation
      if (tNorm > 0.2 && tNorm < 0.35) {
        out.reachRWeight *= 0.65;
      }
      out.expression = 'scared';
      out.expressionWeight = 0.3;
    } else if (kind === 'bet' || kind === 'raise') {
      // Quick retreat after pushing chips
      if (tNorm > 0.6) {
        out.reachRWeight *= 0.4;
      }
      out.expression = 'scared';
      out.expressionWeight = 0.25;
    } else if (kind === 'fold') {
      // Gentle slide toward muck (`push`), scared
      out.reachRPalm = 'push';
      out.leanDelta = -0.04 * pulse;
      out.expression = 'scared';
      out.expressionWeight = 0.5;
    } else if (kind === 'all-in') {
      // Both hands push, squeeze eyes shut for 400 ms
      if (tNorm < 0.4) {
        out.lidsOverride = 1.0;
      }
      out.expression = 'scared';
      out.expressionWeight = 0.85;
    } else if (kind === 'win') {
      out.expression = 'happy';
      out.expressionWeight = 0.75;
      out.mouthOverride = 'smile';
    } else if (kind === 'lose') {
      out.shoulderDelta = -0.02 * pulse;
      out.leanDelta = -0.06 * pulse;
      out.expression = 'scared';
      out.expressionWeight = 0.9;
    } else if (kind === 'declare') {
      // Timid half-raise
      out.handROffset.set(0, 0.04 * pulse, 0.02 * pulse);
    }
  },
};

export function buildThoFigure(
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  return buildRivalRig(THO_CHARACTER_SPEC, shared, lod);
}
