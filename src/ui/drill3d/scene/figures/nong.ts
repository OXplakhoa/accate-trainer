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
  mergeShellParts,
  placePart,
  repaintInPlace,
  type SharedFigureResources,
} from './sharedFigureResources';

const NONG_COLORS = {
  shellNormal: FIGURE_COLORS.nongNormal, // #f0cba4 (cream normal per §6 Decision 1)
  shellTilt: FIGURE_COLORS.nongTilt, // #e26252 (red ONLY when tilted)
  band: 0x5a3a28,
  browNormal: 0x3c2618,
  browTilt: 0x2d0909,
  eye: 0x2b1b12,
  mouthNormal: 0x5c3926,
  mouthTilt: 0x2d0909,
  brass: 0xc19654,
  wood: 0x4b3328,
  steam: 0xfbf6ec,
  steamWarm: 0xff9f68,
  cardigan: 0x5a3a28,
  sweater: 0xc79045,
  handkerchief: 0xe8a87c,
  hand: 0xe8bf96,
  tiltGlow: 0x8f3a2c,
} as const;

const RAMP_IN_MS = 800;
const RAMP_OUT_MS = 2000;

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

/**
 * Teapot shell (`nongShellMat`, non-vertexColor) — body lathe + spout at +X local (locked §1.1).
 */
function buildNongShellGeometry(lod: FigureLod): THREE.BufferGeometry {
  const segs = lod === 0 ? 24 : 16;
  const kettleProfile = [
    new THREE.Vector2(0.0, 0.04),
    new THREE.Vector2(0.165, 0.04),
    new THREE.Vector2(0.245, 0.12),
    new THREE.Vector2(0.265, 0.22),
    new THREE.Vector2(0.238, 0.33),
    new THREE.Vector2(0.18, 0.41),
    new THREE.Vector2(0.162, 0.43),
    new THREE.Vector2(0.145, 0.43),
  ];
  const bodyRaw = new THREE.LatheGeometry(kettleProfile, segs);

  // Spout stays at +X local (character's left / viewer's right when facing Nóng)
  const spoutCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.21, 0.17, 0.02),
    new THREE.Vector3(0.31, 0.21, 0.03),
    new THREE.Vector3(0.37, 0.34, 0.03),
    new THREE.Vector3(0.44, 0.41, 0.03),
  ]);
  const spoutRaw = new THREE.TubeGeometry(spoutCurve, lod === 0 ? 14 : 10, 0.044, lod === 0 ? 10 : 7, false);

  return mergeShellParts([bodyRaw, spoutRaw]);
}

/** Non-shell head details merged into 1 `figureMatte` mesh: neck, dark band, brass rim, arch handle, grip, spout tip, eyes. */
function buildNongHeadDetailGeometry(lod: FigureLod): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const segs = lod === 0 ? 20 : 14;

  // Brass neck
  const neckRaw = new THREE.CylinderGeometry(0.11, 0.13, 0.11, lod === 0 ? 12 : 8);
  parts.push(placePart(neckRaw, NONG_COLORS.brass, { pos: [0, 0.015, 0] }));
  neckRaw.dispose();

  // Dark waist band around kettle belly
  const bandRaw = new THREE.CylinderGeometry(0.267, 0.258, 0.044, segs, 1, true);
  parts.push(placePart(bandRaw, NONG_COLORS.band, { pos: [0, 0.155, 0] }));
  bandRaw.dispose();

  // Brass rim collar at lid opening
  const rimRaw = new THREE.TorusGeometry(0.162, 0.014, 6, segs);
  rimRaw.rotateX(Math.PI / 2);
  parts.push(placePart(rimRaw, NONG_COLORS.brass, { pos: [0, 0.425, 0] }));
  rimRaw.dispose();

  // Brass spout tip ring
  const spoutTipRaw = new THREE.TorusGeometry(0.046, 0.011, 6, lod === 0 ? 12 : 8);
  parts.push(
    placePart(spoutTipRaw, NONG_COLORS.brass, {
      pos: [0.445, 0.412, 0.03],
      rot: [-0.6, Math.PI / 2, 0],
    }),
  );
  spoutTipRaw.dispose();

  // Overhead brass arch handle (peaks local y ~0.68 -> world ~1.10 u)
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.215, 0.33, 0),
    new THREE.Vector3(-0.235, 0.56, 0),
    new THREE.Vector3(0.0, 0.65, 0),
    new THREE.Vector3(0.235, 0.56, 0),
    new THREE.Vector3(0.215, 0.33, 0),
  ]);
  const handleRaw = new THREE.TubeGeometry(handleCurve, lod === 0 ? 18 : 12, 0.02, lod === 0 ? 8 : 6, false);
  parts.push(placePart(handleRaw, NONG_COLORS.brass));
  handleRaw.dispose();

  // Wood handle grip
  const gripRaw = new THREE.CapsuleGeometry(0.034, 0.17, 4, lod === 0 ? 8 : 6);
  gripRaw.rotateZ(Math.PI / 2);
  parts.push(placePart(gripRaw, NONG_COLORS.wood, { pos: [0, 0.648, 0] }));
  gripRaw.dispose();

  // Crisp dark round eyes directly on kettle front (matches 2D avatar & sheet SVG)
  const eyeRaw = new THREE.SphereGeometry(0.032, 10, 8);
  for (const sx of [-1, 1]) {
    parts.push(
      placePart(eyeRaw, NONG_COLORS.eye, {
        pos: [sx * 0.088, 0.255, 0.244],
        scale: [1.0, 1.0, 0.55],
      }),
    );
  }
  eyeRaw.dispose();

  return mergeParts(parts);
}

/** Hinged kettle lid + brass stem + wooden knob on `lidPivot`. */
function buildNongLidGeometry(lod: FigureLod): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lidProfile = [
    new THREE.Vector2(0.0, 0.082),
    new THREE.Vector2(0.04, 0.078),
    new THREE.Vector2(0.11, 0.052),
    new THREE.Vector2(0.158, 0.012),
    new THREE.Vector2(0.158, 0.0),
  ];
  const lidRaw = new THREE.LatheGeometry(lidProfile, lod === 0 ? 16 : 12);
  parts.push(placePart(lidRaw, NONG_COLORS.brass, { pos: [0.15, 0, 0] }));
  lidRaw.dispose();

  const stemRaw = new THREE.CylinderGeometry(0.017, 0.021, 0.042, 8);
  parts.push(placePart(stemRaw, NONG_COLORS.brass, { pos: [0.15, 0.092, 0] }));
  stemRaw.dispose();

  const knobRaw = new THREE.SphereGeometry(0.038, lod === 0 ? 10 : 8, 8);
  parts.push(
    placePart(knobRaw, NONG_COLORS.wood, {
      pos: [0.15, 0.12, 0],
      scale: [1.12, 0.78, 1.12],
    }),
  );
  knobRaw.dispose();

  return mergeParts(parts);
}

/** Merged steam puffs (`figureFx`) drifting up and backward (-Z local) from spout tip. */
function buildNongSteamGeometry(puffCount: 2 | 4): THREE.BufferGeometry {
  const allPuffs: readonly { x: number; y: number; z: number; r: number; warm: boolean }[] = [
    { x: 0.025, y: 0.03, z: -0.01, r: 0.04, warm: true },
    { x: 0.075, y: 0.085, z: -0.025, r: 0.056, warm: false },
    { x: 0.045, y: 0.135, z: -0.04, r: 0.048, warm: false },
    { x: 0.115, y: 0.165, z: -0.055, r: 0.064, warm: false },
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < puffCount; i += 1) {
    const p = allPuffs[i]!;
    const sRaw = new THREE.SphereGeometry(p.r, 8, 6);
    parts.push(
      placePart(sRaw, p.warm ? NONG_COLORS.steamWarm : NONG_COLORS.steam, {
        pos: [p.x, p.y, p.z],
      }),
    );
    sRaw.dispose();
  }
  return mergeParts(parts);
}

export const NONG_CHARACTER_SPEC: RivalCharacterSpec = {
  rivalId: 'nong',
  displayName: 'Nóng',
  lightHead: true, // Cream normal shell #f0cba4 is light against cream wall -> outline mandatory (§1.5)
  expressiveness: 0.8,
  reactionScale: 1.0,
  body: {
    width: 1.02,
    height: 1.0,
    depth: 1.0,
    waist: 1.0,
    hipsLift: 0,
    restLean: 0.08,
    shoulderDrop: 0,
    neckLength: 0.24,
    armRest: 'rail',
  },
  outfit: {
    top: NONG_COLORS.cardigan,
    shirt: NONG_COLORS.sweater,
    sleeve: NONG_COLORS.sweater,
    cuff: NONG_COLORS.band,
    hand: NONG_COLORS.hand,
  },
  face: {
    browColor: NONG_COLORS.browNormal,
    mouthColor: NONG_COLORS.mouthNormal,
    lidColor: NONG_COLORS.band,
    neutralMouth: 'flat',
    neutralLids: 0.1,
    eyePosL: [0.088, 0.255, 0.244],
    eyePosR: [-0.088, 0.255, 0.244],
    browPosL: [0.09, 0.312, 0.246],
    browPosR: [-0.09, 0.312, 0.246],
    mouthPos: [0, 0.19, 0.258],
    eyeRadiusL: 0.036,
    eyeRadiusR: 0.036,
    browWidth: 0.082,
    browThickness: 0.015,
    mouthScale: 0.92,
  },
  idle: {
    breathBpm: 14,
    breathAmp: 0.012,
    blinkMinSec: 3.5,
    blinkMaxSec: 4.5,
    blinkDurationMs: 120,
    fidgetMinSec: 6,
    fidgetMaxSec: 9,
    gazeTurnSec: 0.35,
    gazeStyle: 'track-active',
  },
  reactionDurations: {
    check: 350,
    call: 650,
    bet: 800,
    raise: 800,
    fold: 550,
    'all-in': 1100,
    win: 1000,
    lose: 900,
    declare: 500,
  },
  buildExtraTorsoParts: () => {
    // Folded handkerchief peeking from breast pocket (0.06 x 0.03 x 0.008, <= 40 tris)
    const hkRaw = new THREE.BoxGeometry(0.06, 0.03, 0.008);
    const hk = placePart(hkRaw, NONG_COLORS.handkerchief, {
      pos: [0.14, 0.095, 0.21],
      rot: [0, 0, -0.14],
    });
    hkRaw.dispose();
    return [hk];
  },
  buildHeadAndProps: ({ lod, shared, joints, ownedGeometries }) => {
    // 1. Kettle shell using shared `nongShellMat` (smooth color lerp cream <-> red)
    const shellGeo = buildNongShellGeometry(lod);
    ownedGeometries.add(shellGeo);
    const shellMesh = new THREE.Mesh(shellGeo, shared.nongShellMat);
    shellMesh.name = 'HeadNongShell';
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = false;
    joints.head.add(shellMesh);

    // 2. Non-shell head details (brass, band, handle, eyes) on figureMatte
    const detailGeo = buildNongHeadDetailGeometry(lod);
    ownedGeometries.add(detailGeo);
    const detailMesh = new THREE.Mesh(detailGeo, shared.figureMatte);
    detailMesh.name = 'HeadNongDetail';
    detailMesh.castShadow = false;
    detailMesh.receiveShadow = false;
    joints.head.add(detailMesh);

    // 3. Hinged lid pivot (rattles when tilted, tilts in Drill review)
    const lidPivot = new THREE.Group();
    lidPivot.name = 'NongLidPivot';
    lidPivot.position.set(-0.15, 0.43, 0);
    const lidGeo = buildNongLidGeometry(lod);
    ownedGeometries.add(lidGeo);
    const lidMesh = new THREE.Mesh(lidGeo, shared.figureMatte);
    lidMesh.name = 'NongLidMesh';
    lidMesh.castShadow = false;
    lidMesh.receiveShadow = false;
    lidPivot.add(lidMesh);
    joints.head.add(lidPivot);

    // 4. Steam puffs (`figureFx`) — dynamic 4-puff mesh + 2-puff static reduced-motion geometry
    const steamGroup = new THREE.Group();
    steamGroup.name = 'NongSteamGroup';
    steamGroup.position.set(0.46, 0.445, 0.02);
    const steamFullGeo = buildNongSteamGeometry(4);
    const steamStaticGeo = buildNongSteamGeometry(2);
    ownedGeometries.add(steamFullGeo);
    ownedGeometries.add(steamStaticGeo);
    const steamMesh = new THREE.Mesh(steamFullGeo, shared.figureFx);
    steamMesh.name = 'FxNongSteam';
    steamMesh.visible = false;
    steamMesh.castShadow = false;
    steamMesh.receiveShadow = false;
    steamGroup.add(steamMesh);
    joints.head.add(steamGroup);

    // 5. Subtle floor tilt aura under chair (strictly outside felt, hidden when normal)
    const glowRaw = new THREE.RingGeometry(0.18, 0.34, 16);
    glowRaw.rotateX(-Math.PI / 2);
    const glowGeo = placePart(glowRaw, NONG_COLORS.tiltGlow);
    glowRaw.dispose();
    ownedGeometries.add(glowGeo);
    const tiltGlowMesh = new THREE.Mesh(glowGeo, shared.figureFx);
    tiltGlowMesh.name = 'FxNongTiltGlow';
    tiltGlowMesh.position.set(0, -0.79, -0.14);
    tiltGlowMesh.visible = false;
    tiltGlowMesh.castShadow = false;
    tiltGlowMesh.receiveShadow = false;
    joints.root.add(tiltGlowMesh);

    // Tilt ramp state (800 ms ramp-in easeOutCubic, 2000 ms ramp-out easeInOutSine, instant in reducedMotion)
    const normalColor = new THREE.Color(NONG_COLORS.shellNormal);
    const tiltColor = new THREE.Color(NONG_COLORS.shellTilt);
    shared.nongShellMat.color.copy(normalColor);

    let targetTilt: 0 | 1 = 0;
    let rampStartTilt = 0;
    let rampElapsedMs = 0;
    let rampDurationMs = 0;
    let currentTilt = 0;
    let darkBrowApplied = false;
    let legacySteamOverride: number | null = null;
    let legacyLidOverride: number | null = null;
    let puffBurstSec = 0;

    const syncTiltVisuals = (t: number, reducedMotion: boolean) => {
      shared.nongShellMat.color.lerpColors(normalColor, tiltColor, t);

      // Repaint brows & mouth once when crossing t = 0.5 (§3.9)
      const wantDark = t >= 0.5;
      if (wantDark !== darkBrowApplied) {
        darkBrowApplied = wantDark;
        const nextBrow = wantDark ? NONG_COLORS.browTilt : NONG_COLORS.browNormal;
        const nextMouth = wantDark ? NONG_COLORS.mouthTilt : NONG_COLORS.mouthNormal;
        for (const grp of [joints.browL, joints.browR]) {
          grp.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (m.isMesh && m.geometry) repaintInPlace(m.geometry, nextBrow);
          });
        }
        joints.mouth.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh && m.geometry) repaintInPlace(m.geometry, nextMouth);
        });
      }

      tiltGlowMesh.visible = t > 0.05;

      if (legacySteamOverride !== null) {
        steamMesh.geometry = steamFullGeo;
        steamMesh.visible = legacySteamOverride > 0.05;
        steamGroup.scale.setScalar(Math.max(0.001, legacySteamOverride));
      } else if (reducedMotion) {
        // §2.4 & §3.9: 2 static steam puffs when tilted in reduced motion
        steamMesh.geometry = steamStaticGeo;
        steamMesh.visible = t >= 0.5;
        steamGroup.scale.setScalar(1.0);
      } else if (t < 0.05) {
        steamMesh.visible = false;
        steamGroup.scale.setScalar(0.001);
      } else {
        steamMesh.geometry = steamFullGeo;
      }

      // During tilt, keep Nóng <= 14 visible meshes by letting thick angry brows convey squint
      if (t >= 0.5) {
        joints.lids.visible = false;
      } else {
        joints.lids.visible = true;
      }
    };

    return {
      headMesh: shellMesh,
      outlineSourceMesh: shellMesh,
      runtime: {
        onMood: (tilt, reducedMotion) => {
          legacySteamOverride = null;
          legacyLidOverride = null;
          if (reducedMotion) {
            targetTilt = tilt;
            currentTilt = tilt;
            rampDurationMs = 0;
            rampElapsedMs = 0;
            lidPivot.rotation.z = 0.02;
            syncTiltVisuals(currentTilt, true);
            return;
          }
          if (tilt !== targetTilt) {
            targetTilt = tilt;
            rampStartTilt = currentTilt;
            rampElapsedMs = 0;
            rampDurationMs = tilt === 1 ? RAMP_IN_MS : RAMP_OUT_MS;
          }
        },
        onReaction: (kind, _ctx, reducedMotion) => {
          if (!reducedMotion && currentTilt >= 0.5) {
            if (kind === 'fold' || kind === 'all-in' || kind === 'declare') {
              puffBurstSec = 0.9;
            }
          }
        },
        onLegacyPose: ({ nongLidTilt, nongSteamScale }) => {
          if (nongLidTilt !== undefined) {
            legacyLidOverride = nongLidTilt;
            lidPivot.rotation.z = nongLidTilt;
          }
          if (nongSteamScale !== undefined) {
            legacySteamOverride = nongSteamScale;
            steamMesh.geometry = steamFullGeo;
            steamMesh.visible = nongSteamScale > 0.05;
            steamGroup.scale.setScalar(Math.max(0.001, nongSteamScale));
          }
        },
        getTiltState: () => ({
          amount: currentTilt,
          isRamping: rampDurationMs > 0 && rampElapsedMs < rampDurationMs,
          extraLean: currentTilt * 0.08,
          extraShoulderDrop: currentTilt * -0.02,
          breathBpm: 14 + currentTilt * 10,
          breathAmp: 0.012 + currentTilt * 0.008,
          reactionAmpScale: 1 + currentTilt * 0.3,
        }),
        onUpdate: (dtSec, frame, { reaction, reducedMotion }) => {
          if (reducedMotion) {
            if (currentTilt !== targetTilt) {
              currentTilt = targetTilt;
              rampDurationMs = 0;
            }
            lidPivot.rotation.z = legacyLidOverride ?? 0.02;
            syncTiltVisuals(currentTilt, true);
            return;
          }

          if (rampDurationMs > 0 && rampElapsedMs < rampDurationMs) {
            rampElapsedMs = Math.min(rampDurationMs, rampElapsedMs + dtSec * 1000);
            const raw = rampElapsedMs / rampDurationMs;
            const eased = targetTilt === 1 ? easeOutCubic(raw) : easeInOutSine(raw);
            currentTilt = rampStartTilt + (targetTilt - rampStartTilt) * eased;
            if (rampElapsedMs >= rampDurationMs) {
              currentTilt = targetTilt;
              rampDurationMs = 0;
              if (targetTilt === 1) {
                puffBurstSec = 0.9; // First big steam burst on reaching t = 1
              }
            }
          }

          syncTiltVisuals(currentTilt, false);

          if (legacyLidOverride !== null) {
            lidPivot.rotation.z = legacyLidOverride;
            return;
          }

          // Lid rattle when tilted: 9 Hz, 0.12 rad amplitude in 300 ms bursts every 2.4 s
          let lidAngle = 0.02;
          if (currentTilt >= 0.5 && targetTilt === 1) {
            const cycle = frame.timeSec % 2.4;
            if (cycle < 0.3) {
              lidAngle = 0.02 + Math.abs(Math.sin(frame.timeSec * 9 * Math.PI * 2)) * 0.12 * currentTilt;
            }
            if (
              reaction &&
              (reaction.kind === 'fold' || reaction.kind === 'bet' || reaction.kind === 'raise' || reaction.kind === 'win')
            ) {
              const t = reaction.elapsedMs / reaction.durationMs;
              lidAngle = Math.max(lidAngle, 0.02 + Math.sin(t * Math.PI) * 0.2);
            }
          }
          lidPivot.rotation.z = lidAngle;

          // Steam puffs every 1.5 s (0 -> 1.0 -> fade over 900 ms) when tilted
          if (legacySteamOverride === null && currentTilt >= 0.05) {
            if (puffBurstSec > 0) {
              puffBurstSec = Math.max(0, puffBurstSec - dtSec);
              const u = 1 - puffBurstSec / 0.9;
              const s = Math.sin(u * Math.PI) * 1.15;
              steamMesh.visible = s > 0.04;
              steamGroup.scale.setScalar(Math.max(0.001, s));
            } else {
              const cycle = frame.timeSec % 1.5;
              if (cycle < 0.9) {
                const u = cycle / 0.9;
                const s = Math.sin(u * Math.PI) * currentTilt;
                steamMesh.visible = s > 0.04;
                steamGroup.scale.setScalar(Math.max(0.001, s));
              } else {
                steamMesh.visible = false;
              }
            }
          }
        },
      },
    };
  },
  customizeReaction: (kind, tNorm, tiltAmount, out) => {
    const tilted = tiltAmount >= 0.5;
    const pulse = Math.sin(tNorm * Math.PI);
    if (kind === 'check') {
      if (tilted) {
        out.headYawDelta = Math.sin(tNorm * Math.PI * 4) * 0.16;
        out.handROffset.y *= 1.35;
      }
    } else if (kind === 'call') {
      if (tilted) {
        out.reachRPalm = 'flick';
      }
    } else if (kind === 'fold') {
      if (tilted) {
        out.reachRPalm = 'flick';
        out.expression = 'angry';
        out.expressionWeight = 1.0;
      }
    } else if (kind === 'win') {
      out.expression = tilted ? 'smug' : 'happy';
      out.expressionWeight = tilted ? 0.9 : 0.6;
    } else if (kind === 'lose') {
      out.expression = tilted ? 'angry' : 'annoyed';
      out.expressionWeight = tilted ? 1.0 : 0.75;
      if (tilted) {
        // Light fist tap on rail without leaving rail
        out.handROffset.set(0, 0.03 * Math.abs(Math.sin(tNorm * Math.PI * 2)), 0);
        out.leanDelta = 0.04 * pulse;
      }
    }
  },
};

export function buildNongFigure(
  shared: SharedFigureResources,
  lod: FigureLod = 0,
): RivalFigure {
  return buildRivalRig(NONG_CHARACTER_SPEC, shared, lod);
}
