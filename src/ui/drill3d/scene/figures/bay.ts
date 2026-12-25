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

const BAY_COLORS = {
  skin: FIGURE_COLORS.skinCream, // #ecd2b8
  jacket: FIGURE_COLORS.bayJacket, // #2e2236
  jacketDark: 0x1d1524,
  scarf: FIGURE_COLORS.bayScarf, // #cfa6e8
  scarfShade: 0xb98fd4,
  cap: FIGURE_COLORS.bayCap, // #472c54
  capBrim: 0x3a2245,
  visor: FIGURE_COLORS.bayVisor, // #2c1738
  eyeGold: FIGURE_COLORS.bayEyeGold, // #edc28d
  coin: FIGURE_COLORS.brassCoin, // #c79e59
} as const;

function buildBayHeadGeometry(lod: FigureLod): THREE.BufferGeometry {
  const sSeg = lod === 0 ? 16 : 12;
  const sRing = lod === 0 ? 12 : 8;
  const parts: THREE.BufferGeometry[] = [];

  // Scarf turtleneck collar rising around neck
  const neckRaw = new THREE.CylinderGeometry(0.105, 0.125, 0.12, lod === 0 ? 12 : 8);
  parts.push(placePart(neckRaw, BAY_COLORS.scarf, { pos: [0, 0.02, 0] }));
  neckRaw.dispose();

  // Slim human head (#ecd2b8)
  const headRaw = new THREE.SphereGeometry(0.2, sSeg, sRing);
  parts.push(
    placePart(headRaw, BAY_COLORS.skin, {
      pos: [0, 0.21, 0.01],
      scale: [0.96, 1.02, 1.0],
    }),
  );
  headRaw.dispose();

  // 2 gold eyes (#edc28d) gleaming on visor front
  const eyeRaw = new THREE.SphereGeometry(0.02, 8, 6);
  for (const sx of [-1, 1]) {
    parts.push(
      placePart(eyeRaw, BAY_COLORS.eyeGold, {
        pos: [sx * 0.078, 0.228, 0.218],
        scale: [1.0, 1.0, 0.55],
      }),
    );
  }
  eyeRaw.dispose();

  return mergeParts(parts);
}

function buildBayCapGeometry(lod: FigureLod): THREE.BufferGeometry {
  const seg = lod === 0 ? 16 : 12;
  const ring = lod === 0 ? 10 : 7;
  const parts: THREE.BufferGeometry[] = [];

  // Newsboy cap crown (r 0.205, puffed flat dome peaking at local y ~0.47 -> world ~0.88 u)
  const domeRaw = new THREE.SphereGeometry(0.205, seg, ring);
  parts.push(
    placePart(domeRaw, BAY_COLORS.cap, {
      pos: [0, 0.378, 0.0],
      scale: [1.0, 0.43, 1.06],
    }),
  );
  domeRaw.dispose();

  // Top cap button
  const btnRaw = new THREE.SphereGeometry(0.018, 6, 5);
  parts.push(placePart(btnRaw, BAY_COLORS.capBrim, { pos: [0, 0.468, 0.0] }));
  btnRaw.dispose();

  // Forward visor (protruding 0.12 forward, pulled low over brow line)
  const visorRaw = new THREE.CylinderGeometry(0.185, 0.2, 0.018, lod === 0 ? 12 : 8);
  parts.push(
    placePart(visorRaw, BAY_COLORS.capBrim, {
      pos: [0, 0.328, 0.125],
      rot: [0.16, 0, 0],
      scale: [0.96, 1.0, 0.85],
    }),
  );
  visorRaw.dispose();

  return mergeParts(parts);
}

function buildBayVisorGeometry(lod: FigureLod): THREE.BufferGeometry {
  // Single continuous dark plum visor-band sunglasses (#2c1738, figureSheen)
  const bandRaw = new THREE.BoxGeometry(0.32, 0.062, 0.07);
  const seg = lod === 0 ? 10 : 8;
  const sideRaw = new THREE.CylinderGeometry(0.031, 0.031, 0.062, seg);
  const parts: THREE.BufferGeometry[] = [];

  parts.push(
    placePart(bandRaw, BAY_COLORS.visor, {
      pos: [0, 0.228, 0.182],
      scale: [1.0, 1.0, 0.72],
    }),
  );
  for (const sx of [-1, 1]) {
    parts.push(
      placePart(sideRaw, BAY_COLORS.visor, {
        pos: [sx * 0.155, 0.228, 0.175],
      }),
    );
  }
  bandRaw.dispose();
  sideRaw.dispose();

  return mergeParts(parts);
}

function buildBrassCoinGeometry(lod: FigureLod): THREE.BufferGeometry {
  // Plain brass coin (r 0.016, h 0.004, NO chip stripes)
  const raw = new THREE.CylinderGeometry(0.016, 0.016, 0.004, lod === 0 ? 12 : 8);
  const geo = placePart(raw, BAY_COLORS.coin);
  raw.dispose();
  return geo;
}

export const BAY_CHARACTER_SPEC: RivalCharacterSpec = {
  rivalId: 'bay',
  displayName: 'Bẫy',
  lightHead: true,
  expressiveness: 0.5,
  reactionScale: 0.78,
  body: {
    width: 0.94,
    height: 1.0,
    depth: 0.92,
    waist: 0.95,
    hipsLift: 0,
    restLean: -0.14, // Leaned back calmly
    shoulderDrop: 0,
    neckLength: 0.24,
    armRest: 'steeple',
  },
  outfit: {
    top: BAY_COLORS.jacket,
    shirt: BAY_COLORS.scarf,
    sleeve: BAY_COLORS.jacket,
    cuff: BAY_COLORS.cap,
    hand: BAY_COLORS.skin,
    lapel: BAY_COLORS.jacketDark,
  },
  face: {
    browColor: BAY_COLORS.cap,
    mouthColor: BAY_COLORS.cap,
    lidColor: BAY_COLORS.visor,
    hasBrows: false, // Newsboy visor pulled low over brows; keeps rest meshes <= 12
    neutralMouth: 'smirk',
    neutralLids: 0.35, // Heavy-lidded calm stare
    eyePosL: [0.078, 0.228, 0.214],
    eyePosR: [-0.078, 0.228, 0.214],
    browPosL: [0.078, 0.275, 0.214],
    browPosR: [-0.078, 0.275, 0.214],
    mouthPos: [0, 0.125, 0.198],
    eyeRadiusL: 0.022,
    eyeRadiusR: 0.022,
    mouthScale: 0.95,
  },
  idle: {
    breathBpm: 9, // Slowest breath at the table (§3.8)
    breathAmp: 0.008,
    blinkMinSec: 6.0,
    blinkMaxSec: 8.0,
    blinkDurationMs: 200,
    fidgetMinSec: 7.0,
    fidgetMaxSec: 12.0,
    getFidgetDurationSec: () => 1.2,
    gazeTurnSec: 0.8,
    gazeStyle: 'track-active',
  },
  reactionDurations: {
    check: 450,
    call: 700,
    bet: 900,
    raise: 900,
    fold: 550,
    'all-in': 1000,
    win: 1000,
    lose: 800,
    declare: 500,
  },
  buildExtraTorsoParts: () => {
    const parts: THREE.BufferGeometry[] = [];
    // Two slender lavender scarf tails hanging down chest
    const tailRaw = new THREE.BoxGeometry(0.044, 0.19, 0.016);
    parts.push(
      placePart(tailRaw, BAY_COLORS.scarf, {
        pos: [0.048, 0.035, 0.195],
        rot: [-0.08, 0, -0.06],
      }),
    );
    parts.push(
      placePart(tailRaw, BAY_COLORS.scarfShade, {
        pos: [-0.048, 0.035, 0.195],
        rot: [-0.08, 0, 0.06],
      }),
    );
    tailRaw.dispose();
    return parts;
  },
  buildHeadAndProps: ({ lod, shared, joints, ownedGeometries }) => {
    const headGeo = buildBayHeadGeometry(lod);
    ownedGeometries.add(headGeo);
    const headMesh = new THREE.Mesh(headGeo, shared.figureMatte);
    headMesh.name = 'HeadBay';
    joints.head.add(headMesh);

    // Newsboy cap in movable group (nudges up on bet/raise, pulls lower on lose)
    const capGroup = new THREE.Group();
    capGroup.name = 'BayCapGroup';
    const capGeo = buildBayCapGeometry(lod);
    ownedGeometries.add(capGeo);
    const capMesh = new THREE.Mesh(capGeo, shared.figureMatte);
    capMesh.name = 'BayCap';
    capMesh.castShadow = false;
    capMesh.receiveShadow = false;
    capGroup.add(capMesh);
    joints.head.add(capGroup);

    // Dark plum visor-band sunglasses (figureSheen)
    const visorGeo = buildBayVisorGeometry(lod);
    ownedGeometries.add(visorGeo);
    const visorMesh = new THREE.Mesh(visorGeo, shared.figureSheen);
    visorMesh.name = 'HeadBayVisor';
    visorMesh.castShadow = false;
    visorMesh.receiveShadow = false;
    joints.props.head.add(visorMesh);

    // Lucky brass coin in right hand (rolls across fingers during fidget, still in reducedMotion)
    const coinGeo = buildBrassCoinGeometry(lod);
    ownedGeometries.add(coinGeo);
    const coinMesh = new THREE.Mesh(coinGeo, shared.figureSheen);
    coinMesh.name = 'PropBrassCoin';
    coinMesh.position.set(-0.01, 0.012, 0.056);
    coinMesh.rotation.set(Math.PI / 2, 0, 0);
    coinMesh.castShadow = false;
    coinMesh.receiveShadow = false;
    joints.props.handR.add(coinMesh);

    return {
      headMesh,
      runtime: {
        onUpdate: (_dt, _frame, { reaction, fidgetPhase, fidgetKind, reducedMotion }) => {
          if (reducedMotion) {
            capGroup.rotation.set(0, 0, 0);
            coinMesh.position.set(-0.01, 0.012, 0.056);
            coinMesh.rotation.set(Math.PI / 2, 0, 0);
            return;
          }

          // Cap visor lift on bet/raise (-0.05 rad), pull low on lose (+0.08 rad)
          let capRotX = 0;
          if (reaction) {
            const p = Math.sin((reaction.elapsedMs / reaction.durationMs) * Math.PI);
            if (reaction.kind === 'bet' || reaction.kind === 'raise') {
              capRotX = -0.05 * p;
            } else if (reaction.kind === 'lose') {
              capRotX = 0.08 * p;
            }
          }
          capGroup.rotation.x = capRotX;

          // Coin roll across fingers during fidgetKind !== 2
          if (!reaction && fidgetPhase > 0 && fidgetKind !== 2) {
            const wave = Math.sin(fidgetPhase * Math.PI);
            coinMesh.position.set(-0.036 + wave * 0.072, 0.014 + Math.sin(fidgetPhase * Math.PI * 3) * 0.005, 0.062);
            coinMesh.rotation.set(Math.PI / 2, 0, fidgetPhase * Math.PI * 4);
          } else {
            coinMesh.position.set(-0.01, 0.012, 0.056);
            coinMesh.rotation.set(Math.PI / 2, 0, 0);
          }
        },
      },
    };
  },
  customizeReaction: (kind, tNorm, _tilt, out) => {
    const pulse = Math.sin(tNorm * Math.PI);
    if (kind === 'check') {
      // §4.4 HARD RULE: Bẫy ALWAYS shows smirk on every check, never conditioned on hole cards
      out.handROffset.set(0, 0.018 * pulse, 0.015 * pulse);
      out.mouthOverride = 'smirk';
      out.expression = null;
    } else if (kind === 'call') {
      out.mouthOverride = 'smirk';
    } else if (kind === 'bet' || kind === 'raise') {
      // Slow 2-finger push, calm lean forward, smug
      out.leanDelta = 0.06 * pulse;
      out.expression = 'smug';
      out.expressionWeight = 0.85;
      out.mouthOverride = 'smirk';
    } else if (kind === 'fold') {
      // Neat expressionless fold
      out.expression = null;
      out.mouthOverride = 'smirk';
      out.leanDelta = 0;
    } else if (kind === 'all-in') {
      out.expression = 'smug';
      out.expressionWeight = 0.9;
      out.mouthOverride = 'smirk';
      out.leanDelta = 0.04 * pulse;
    } else if (kind === 'win') {
      // Re-steeple hands, single calm nod, smug + smirk
      out.reachLTarget = null;
      out.reachRTarget = null;
      out.reachLPalm = 'steeple';
      out.reachRPalm = 'steeple';
      out.headPitchDelta = 0.07 * pulse;
      out.expression = 'smug';
      out.expressionWeight = 0.9;
      out.mouthOverride = 'smirk';
    } else if (kind === 'lose') {
      // Tilt head, pull visor low, calm neutral
      out.headRollDelta = 0.08 * pulse;
      out.expression = 'neutral';
      out.expressionWeight = 1.0;
    } else if (kind === 'declare') {
      // Subtle 2-finger signal, smirk
      out.handROffset.set(0, 0.045 * pulse, 0.03 * pulse);
      out.reachRPalm = 'point';
      out.mouthOverride = 'smirk';
    }
  },
};

export function buildBayFigure(
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  return buildRivalRig(BAY_CHARACTER_SPEC, shared, lod);
}
