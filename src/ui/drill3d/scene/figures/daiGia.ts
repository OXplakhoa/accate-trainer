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

const DAIGIA_COLORS = {
  skin: FIGURE_COLORS.skinWarm, // #f0cba4
  skinShadow: 0xe8bf96,
  vest: FIGURE_COLORS.daiGiaVest, // #65501e
  lapel: 0x4b3a14,
  shirt: FIGURE_COLORS.daiGiaShirt, // #fdf6e3
  fedora: FIGURE_COLORS.daiGiaFedora, // #efe3c8
  fedoraShade: 0xd3c3a2,
  gold: FIGURE_COLORS.daiGiaGold, // #f3cf7a
  bandTrim: FIGURE_COLORS.daiGiaBandTrim, // #7d5c16
  glasses: FIGURE_COLORS.daiGiaGlasses, // #1b2421
  frame: FIGURE_COLORS.daiGiaFrame, // #c79e59
  moustache: 0x2c241d,
  eye: 0x1d2422,
  gemRed: FIGURE_COLORS.daiGiaGemRed, // #c73b3a
  cigar: FIGURE_COLORS.daiGiaCigar, // #6b4226
  ember: FIGURE_COLORS.daiGiaEmber, // #ff7a3d
  smoke: 0xeae5dc,
} as const;

function buildDaiGiaHeadGeometry(lod: FigureLod): THREE.BufferGeometry {
  const sSeg = lod === 0 ? 18 : 12;
  const sRing = lod === 0 ? 12 : 8;
  const hatSeg = lod === 0 ? 24 : 16;
  const parts: THREE.BufferGeometry[] = [];

  // Thick neck
  const neckRaw = new THREE.CylinderGeometry(0.115, 0.138, 0.13, lod === 0 ? 12 : 8);
  parts.push(placePart(neckRaw, DAIGIA_COLORS.skinShadow, { pos: [0, 0.025, 0] }));
  neckRaw.dispose();

  // Large round face
  const headRaw = new THREE.SphereGeometry(0.228, sSeg, sRing);
  parts.push(
    placePart(headRaw, DAIGIA_COLORS.skin, {
      pos: [0, 0.225, 0.01],
      scale: [1.06, 0.98, 1.02],
    }),
  );
  headRaw.dispose();

  // Ears
  const earRaw = new THREE.SphereGeometry(0.048, 8, 6);
  for (const sx of [-1, 1]) {
    parts.push(
      placePart(earRaw, DAIGIA_COLORS.skinShadow, {
        pos: [sx * 0.232, 0.225, 0.0],
        scale: [0.55, 1.0, 0.72],
      }),
    );
  }
  earRaw.dispose();

  // Subtle eyes behind sunglasses (visible when peeking over rims)
  const eyeRaw = new THREE.SphereGeometry(0.022, 6, 5);
  for (const sx of [-1, 1]) {
    parts.push(placePart(eyeRaw, DAIGIA_COLORS.eye, { pos: [sx * 0.086, 0.246, 0.214] }));
  }
  eyeRaw.dispose();

  // Short neat moustache (#2c241d)
  const stacheRaw = new THREE.CapsuleGeometry(0.016, 0.068, 3, lod === 0 ? 6 : 5);
  stacheRaw.rotateZ(Math.PI / 2);
  parts.push(
    placePart(stacheRaw, DAIGIA_COLORS.moustache, {
      pos: [0, 0.17, 0.236],
      scale: [1.2, 0.85, 0.8],
    }),
  );
  stacheRaw.dispose();

  // Wide-brim cream fedora (#efe3c8): brim r = 0.31 -> width 0.62 u
  const brimRaw = new THREE.CylinderGeometry(0.31, 0.31, 0.016, hatSeg);
  parts.push(
    placePart(brimRaw, DAIGIA_COLORS.fedora, {
      pos: [0, 0.398, 0.012],
      rot: [-0.04, 0, 0],
    }),
  );
  brimRaw.dispose();

  // Fedora crown: r 0.17 -> 0.15, h 0.155 -> top ~0.575 local -> world ~1.00 u
  const crownRaw = new THREE.CylinderGeometry(0.15, 0.172, 0.155, hatSeg);
  parts.push(
    placePart(crownRaw, DAIGIA_COLORS.fedora, {
      pos: [0, 0.495, 0.01],
      rot: [-0.04, 0, 0],
    }),
  );
  crownRaw.dispose();

  // Subtle crown crease accent on top
  const creaseRaw = new THREE.BoxGeometry(0.09, 0.01, 0.18);
  parts.push(
    placePart(creaseRaw, DAIGIA_COLORS.fedoraShade, {
      pos: [0, 0.573, 0.01],
      rot: [-0.04, 0, 0],
    }),
  );
  creaseRaw.dispose();

  // Gold band (#f3cf7a) + dark trim (#7d5c16)
  const bandRaw = new THREE.CylinderGeometry(0.172, 0.174, 0.036, hatSeg, 1, true);
  parts.push(
    placePart(bandRaw, DAIGIA_COLORS.gold, {
      pos: [0, 0.428, 0.012],
      rot: [-0.04, 0, 0],
    }),
  );
  bandRaw.dispose();

  const trimRaw = new THREE.TorusGeometry(0.173, 0.005, 4, hatSeg);
  trimRaw.rotateX(Math.PI / 2);
  parts.push(
    placePart(trimRaw, DAIGIA_COLORS.bandTrim, {
      pos: [0, 0.411, 0.012],
      rot: [-0.04, 0, 0],
    }),
  );
  parts.push(
    placePart(trimRaw, DAIGIA_COLORS.bandTrim, {
      pos: [0, 0.445, 0.012],
      rot: [-0.04, 0, 0],
    }),
  );
  trimRaw.dispose();

  // 3 low crown teeth on front face of gold band (§3.6, §6 Decision 2, h = 0.025)
  const toothRaw = new THREE.ConeGeometry(0.02, 0.025, 4);
  const toothTrimRaw = new THREE.ConeGeometry(0.023, 0.028, 4);
  for (const tx of [-0.052, 0.0, 0.052]) {
    const tz = Math.sqrt(Math.max(0.01, 0.172 * 0.172 - tx * tx)) + 0.012;
    parts.push(
      placePart(toothTrimRaw, DAIGIA_COLORS.bandTrim, {
        pos: [tx, 0.456, tz - 0.002],
        scale: [1, 1, 0.45],
      }),
    );
    parts.push(
      placePart(toothRaw, DAIGIA_COLORS.gold, {
        pos: [tx, 0.456, tz + 0.002],
        scale: [1, 1, 0.45],
      }),
    );
  }
  toothRaw.dispose();
  toothTrimRaw.dispose();

  return mergeParts(parts);
}

function buildDaiGiaGlassesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lensRaw = new THREE.BoxGeometry(0.094, 0.06, 0.018);
  const frameRaw = new THREE.BoxGeometry(0.106, 0.072, 0.012);
  for (const sx of [-1, 1]) {
    parts.push(placePart(frameRaw, DAIGIA_COLORS.frame, { pos: [sx * 0.086, 0.246, 0.224] }));
    parts.push(placePart(lensRaw, DAIGIA_COLORS.glasses, { pos: [sx * 0.086, 0.246, 0.23] }));
  }
  lensRaw.dispose();
  frameRaw.dispose();

  const bridgeRaw = new THREE.BoxGeometry(0.042, 0.012, 0.014);
  parts.push(placePart(bridgeRaw, DAIGIA_COLORS.frame, { pos: [0, 0.256, 0.228] }));
  bridgeRaw.dispose();

  const templeRaw = new THREE.BoxGeometry(0.01, 0.012, 0.15);
  for (const sx of [-1, 1]) {
    parts.push(placePart(templeRaw, DAIGIA_COLORS.frame, { pos: [sx * 0.145, 0.254, 0.15] }));
  }
  templeRaw.dispose();

  return mergeParts(parts);
}

function buildCigarGeometry(lod: FigureLod): THREE.BufferGeometry {
  const segs = lod === 0 ? 8 : 6;
  const parts: THREE.BufferGeometry[] = [];

  // Cigar barrel r 0.012, l 0.11 extending along +Z in hand/mouth space
  const bodyRaw = new THREE.CylinderGeometry(0.012, 0.011, 0.095, segs);
  bodyRaw.rotateX(Math.PI / 2);
  parts.push(placePart(bodyRaw, DAIGIA_COLORS.cigar, { pos: [0, 0, 0.048] }));
  bodyRaw.dispose();

  // Gold band
  const bandRaw = new THREE.CylinderGeometry(0.0126, 0.0126, 0.014, segs);
  bandRaw.rotateX(Math.PI / 2);
  parts.push(placePart(bandRaw, DAIGIA_COLORS.gold, { pos: [0, 0, 0.025] }));
  bandRaw.dispose();

  // Static ember tip (#ff7a3d) so cigar ember stays visible in reduced motion too
  const tipRaw = new THREE.SphereGeometry(0.0125, 6, 5);
  parts.push(placePart(tipRaw, DAIGIA_COLORS.ember, { pos: [0, 0, 0.098] }));
  tipRaw.dispose();

  return mergeParts(parts);
}

function buildCigarEmberFxGeometry(): THREE.BufferGeometry {
  const raw = new THREE.SphereGeometry(0.016, 6, 5);
  const geo = placePart(raw, DAIGIA_COLORS.ember, { pos: [0, 0, 0.1] });
  raw.dispose();
  return geo;
}

function buildCigarSmokeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const p1 = new THREE.SphereGeometry(0.028, 6, 5);
  const p2 = new THREE.SphereGeometry(0.036, 6, 5);
  parts.push(placePart(p1, DAIGIA_COLORS.smoke, { pos: [-0.01, 0.05, -0.02] }));
  parts.push(placePart(p2, DAIGIA_COLORS.smoke, { pos: [-0.02, 0.11, -0.06] }));
  p1.dispose();
  p2.dispose();
  return mergeParts(parts);
}

export const DAI_GIA_CHARACTER_SPEC: RivalCharacterSpec = {
  rivalId: 'dai-gia',
  displayName: 'Đại gia',
  lightHead: true,
  expressiveness: 0.7,
  reactionScale: 0.9,
  body: {
    width: 1.3,
    height: 1.0,
    depth: 1.3,
    waist: 1.25,
    hipsLift: 0,
    restLean: -0.06,
    shoulderDrop: 0,
    neckLength: 0.24,
    armRest: 'rail',
  },
  outfit: {
    top: DAIGIA_COLORS.vest,
    shirt: DAIGIA_COLORS.shirt,
    sleeve: DAIGIA_COLORS.vest,
    cuff: DAIGIA_COLORS.gold,
    hand: DAIGIA_COLORS.skin,
    lapel: DAIGIA_COLORS.lapel,
    button: DAIGIA_COLORS.gold,
  },
  face: {
    browColor: DAIGIA_COLORS.moustache,
    mouthColor: DAIGIA_COLORS.moustache,
    lidColor: DAIGIA_COLORS.glasses,
    neutralMouth: 'flat',
    neutralLids: 0.1,
    eyePosL: [0.086, 0.246, 0.194],
    eyePosR: [-0.086, 0.246, 0.194],
    browPosL: [0.086, 0.302, 0.222],
    browPosR: [-0.086, 0.302, 0.222],
    mouthPos: [0, 0.142, 0.228],
    eyeRadiusL: 0.02,
    eyeRadiusR: 0.02,
    browWidth: 0.072,
    browThickness: 0.012,
    mouthScale: 0.95,
  },
  idle: {
    breathBpm: 11,
    breathAmp: 0.016,
    blinkMinSec: 20,
    blinkMaxSec: 30,
    blinkDurationMs: 140,
    noBlink: true,
    fidgetMinSec: 6,
    fidgetMaxSec: 10,
    getFidgetDurationSec: () => 1.0,
    gazeTurnSec: 0.7,
    gazeStyle: 'cards-pot',
  },
  reactionDurations: {
    check: 400,
    call: 800,
    bet: 850,
    raise: 850,
    fold: 600,
    'all-in': 1100,
    win: 1200,
    lose: 900,
    declare: 550,
  },
  buildExtraTorsoParts: (lod) => {
    const parts: THREE.BufferGeometry[] = [];
    // Gold chain draped across open shirt collar
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i += 1) {
      const t = -1 + (2 * i) / 8;
      pts.push(
        new THREE.Vector3(
          t * 0.125,
          0.185 - (1 - t * t) * 0.068,
          0.228 + (1 - t * t) * 0.032,
        ),
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const chainRaw = new THREE.TubeGeometry(curve, lod === 0 ? 16 : 10, 0.008, lod === 0 ? 6 : 5, false);
    parts.push(placePart(chainRaw, DAIGIA_COLORS.gold));
    chainRaw.dispose();

    // Gold pocket square
    const sqRaw = new THREE.BoxGeometry(0.056, 0.032, 0.01);
    parts.push(
      placePart(sqRaw, DAIGIA_COLORS.gold, {
        pos: [0.185, 0.085, 0.255],
        rot: [0, -0.25, -0.12],
      }),
    );
    sqRaw.dispose();

    return parts;
  },
  buildExtraForeArmParts: (side, lod) => {
    // 3 rings across both hands (<= 3 * 48 tris): 2 gold on right hand (-1), 1 gold + red stone on left (+1)
    const parts: THREE.BufferGeometry[] = [];
    const ringRaw = new THREE.TorusGeometry(0.014, 0.005, lod === 0 ? 4 : 3, 6);
    ringRaw.rotateX(Math.PI / 2);

    if (side === -1) {
      parts.push(placePart(ringRaw, DAIGIA_COLORS.gold, { pos: [-0.0125, 0.004, 0.066] }));
      parts.push(placePart(ringRaw, DAIGIA_COLORS.gold, { pos: [0.0125, 0.004, 0.068] }));
    } else {
      parts.push(placePart(ringRaw, DAIGIA_COLORS.gold, { pos: [-0.0125, 0.004, 0.066] }));
      const gemRaw = new THREE.SphereGeometry(0.0075, 5, 4);
      parts.push(placePart(gemRaw, DAIGIA_COLORS.gemRed, { pos: [-0.0125, 0.014, 0.066] }));
      gemRaw.dispose();
    }
    ringRaw.dispose();
    return parts;
  },
  buildHeadAndProps: ({ lod, shared, joints, ownedGeometries }) => {
    const headGeo = buildDaiGiaHeadGeometry(lod);
    ownedGeometries.add(headGeo);
    const headMesh = new THREE.Mesh(headGeo, shared.figureMatte);
    headMesh.name = 'HeadDaiGia';
    joints.head.add(headMesh);

    // Sunglasses in movable group for periodic 20-30 s rim-peek fidget
    const glassesGroup = new THREE.Group();
    glassesGroup.name = 'DaiGiaGlassesGroup';
    const glassesGeo = buildDaiGiaGlassesGeometry();
    ownedGeometries.add(glassesGeo);
    const glassesMesh = new THREE.Mesh(glassesGeo, shared.figureSheen);
    glassesMesh.name = 'PropSunglasses';
    glassesMesh.castShadow = false;
    glassesMesh.receiveShadow = false;
    glassesGroup.add(glassesMesh);
    joints.props.head.add(glassesGroup);

    // Cigar group moves between handR (idle) and mouth (win / puff peak)
    const cigarGroup = new THREE.Group();
    cigarGroup.name = 'DaiGiaCigarGroup';
    const cigarGeo = buildCigarGeometry(lod);
    ownedGeometries.add(cigarGeo);
    const cigarMesh = new THREE.Mesh(cigarGeo, shared.figureMatte);
    cigarMesh.name = 'PropCigar';
    cigarMesh.castShadow = false;
    cigarMesh.receiveShadow = false;
    cigarGroup.add(cigarMesh);

    const emberFxGeo = buildCigarEmberFxGeometry();
    ownedGeometries.add(emberFxGeo);
    const emberFxMesh = new THREE.Mesh(emberFxGeo, shared.figureFx);
    emberFxMesh.name = 'FxCigarEmber';
    emberFxMesh.visible = false;
    emberFxMesh.castShadow = false;
    emberFxMesh.receiveShadow = false;
    cigarGroup.add(emberFxMesh);

    const setCigarInHand = () => {
      if (cigarGroup.parent !== joints.props.handR) {
        joints.props.handR.add(cigarGroup);
      }
      cigarGroup.position.set(-0.022, 0.022, 0.056);
      cigarGroup.rotation.set(0.16, -0.45, 0.18);
    };

    const setCigarInMouth = () => {
      if (cigarGroup.parent !== joints.props.mouth) {
        joints.props.mouth.add(cigarGroup);
      }
      cigarGroup.position.set(-0.01, -0.008, 0.01);
      cigarGroup.rotation.set(0.18, -0.25, 0);
    };
    setCigarInHand();

    // Single brief 600 ms win smoke puff drifting UP and BACK (-Z local)
    const smokeGeo = buildCigarSmokeGeometry();
    ownedGeometries.add(smokeGeo);
    const smokeMesh = new THREE.Mesh(smokeGeo, shared.figureFx);
    smokeMesh.name = 'FxCigarSmoke';
    smokeMesh.visible = false;
    smokeMesh.castShadow = false;
    smokeMesh.receiveShadow = false;
    joints.props.mouth.add(smokeMesh);

    return {
      headMesh,
      runtime: {
        onUpdate: (_dt, frame, { reaction, fidgetPhase, fidgetKind, reducedMotion }) => {
          if (reducedMotion) {
            glassesGroup.position.set(0, 0, 0);
            glassesGroup.rotation.set(0, 0, 0);
            setCigarInHand();
            emberFxMesh.visible = false;
            smokeMesh.visible = false;
            return;
          }

          // Periodic glass-lower peek once every 24 s (window 20.0 -> 21.2 s)
          const cycleSec = frame.timeSec % 24;
          if (cycleSec >= 20.0 && cycleSec <= 21.2 && !reaction) {
            const p = Math.sin(((cycleSec - 20.0) / 1.2) * Math.PI);
            glassesGroup.position.set(0, -0.02 * p, 0.012 * p);
            glassesGroup.rotation.x = 0.08 * p;
          } else {
            glassesGroup.position.set(0, 0, 0);
            glassesGroup.rotation.x = 0;
          }

          // Cigar placement + win 600 ms puff going UP (+Y) and BACK (-Z local)
          if (reaction && reaction.kind === 'win') {
            setCigarInMouth();
            emberFxMesh.visible = true;
            emberFxMesh.scale.setScalar(1.0 + Math.sin(reaction.elapsedMs * 0.02) * 0.25);

            if (reaction.elapsedMs <= 600) {
              const u = reaction.elapsedMs / 600;
              smokeMesh.visible = true;
              smokeMesh.position.set(-0.02, 0.04 + u * 0.18, -0.04 - u * 0.22);
              smokeMesh.scale.setScalar(0.6 + Math.sin(u * Math.PI) * 0.7);
            } else {
              smokeMesh.visible = false;
            }
          } else {
            setCigarInHand();
            smokeMesh.visible = false;
            const puffing = !reaction && fidgetPhase > 0 && fidgetKind !== 2;
            emberFxMesh.visible = puffing;
            if (puffing) {
              emberFxMesh.scale.setScalar(0.9 + Math.sin(fidgetPhase * Math.PI) * 0.45);
            }
          }
        },
      },
    };
  },
  customizeReaction: (kind, tNorm, _tilt, out) => {
    const pulse = Math.sin(tNorm * Math.PI);
    if (kind === 'check') {
      // Casual ring-hand wave, not even glancing at board
      out.handROffset.set(-0.03 * pulse, 0.045 * pulse, 0.015 * pulse);
      out.reachRPalm = 'up';
      out.headPitchDelta = -0.04 * pulse;
    } else if (kind === 'call') {
      // Slow backhand push + smug
      out.reachRPalm = 'up';
      out.expression = 'smug';
      out.expressionWeight = 0.4;
      out.leanDelta = 0.02 * pulse;
    } else if (kind === 'bet' || kind === 'raise') {
      // Place chips then lean back and tip fedora brim
      out.leanDelta = -0.05 * pulse;
      out.handLOffset.set(0.02 * pulse, 0.16 * pulse, -0.1 * pulse);
      out.expression = 'smug';
      out.expressionWeight = 0.5;
    } else if (kind === 'fold') {
      // Shrug + gentle 2-finger push
      out.shoulderDelta = -0.025 * pulse;
      out.chestScaleDelta = 0.015 * pulse;
      out.expression = null;
    } else if (kind === 'all-in') {
      // Push tower stack with both hands while leaning back smugly
      out.leanDelta = -0.08 * pulse;
      out.expression = 'smug';
      out.expressionWeight = 0.9;
    } else if (kind === 'win') {
      // Cigar in mouth + both arms sweep pot
      out.reachLTarget = out.reachRTarget;
      out.reachLWeight = out.reachRWeight * 0.85;
      out.reachLPalm = 'up';
      out.expression = 'smug';
      out.expressionWeight = 0.85;
      out.mouthOverride = 'smile';
    } else if (kind === 'lose') {
      // Shrug + flick ash
      out.shoulderDelta = -0.02 * pulse;
      out.handROffset.set(-0.04 * pulse, 0.03 * pulse, 0);
      out.reachRPalm = 'flick';
      out.expression = 'annoyed';
      out.expressionWeight = 0.3;
    } else if (kind === 'declare') {
      out.handROffset.set(-0.02 * pulse, 0.095 * pulse, 0.06 * pulse);
      out.reachRPalm = 'point';
      out.mouthOverride = 'o';
    }
  },
};

export function buildDaiGiaFigure(
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  return buildRivalRig(DAI_GIA_CHARACTER_SPEC, shared, lod);
}
