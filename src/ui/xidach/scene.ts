import type { RivalId } from '../../engine';
import { setBack } from '../clayTable/backs';
import {
  dress,
  dressInstanced,
  dressTable,
  railColor,
  stepFace,
  stepLids,
} from '../clayTable/clay';
import { createPace, PACE } from '../clayTable/pace';
import { tex, THREE, type Room } from '../clayTable/rooms/kit';
import { ROOMS } from '../clayTable/scene';
import { buildCharacters, type CharactersRig } from '../drill3d/scene/buildCharacters';
import { buildRoomAndTable } from '../drill3d/scene/buildRoomAndTable';
import type { RivalFigure } from '../drill3d/scene/figures/rivalRig';
import { disposeObject3DResources, releaseShared } from '../drill3d/scene/palette';
import { computeSeatLayouts } from '../drill3d/scene/seatLayout';
import { computeXidachSeatGeometries, type XidachSeatGeometry } from './layout';
import { createXidachTabletop, type XidachTabletop } from './tabletop';
import { HERO_SEAT_ID, type XidachDisplayState } from './types';

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
type Expression = Parameters<RivalFigure['setExpression']>[0];

const ENV_INTENSITY: Record<string, number> = {
  lounge: 0.5,
  cellar: 0.42,
  train: 0.45,
  cafe: 0.3,
  mua: 0.35,
  living: 0.35,
  rooftop: 0.35,
  viahe: 0.35,
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface XidachScene {
  readonly tabletop: XidachTabletop;
  setRoom(id: string): void;
  setRivals(rivals: readonly RivalId[]): void;
  syncState(state: XidachDisplayState, now: number): void;
  setCheckableSeats(seatIds: readonly string[]): void;
  setShift(x: number, y: number): void;
  setReduced(v: boolean): void;
  look(id: string, at: THREE.Vector3, ms: number, delay?: number): void;
  lookAll(at: THREE.Vector3, ms: number, except?: string): void;
  face(id: string, expr: Expression, ms: number, weight?: number): void;
  headOf(id: string): THREE.Vector3;
  cardsOf(id: string): THREE.Vector3;
  geometryOf(id: string): XidachSeatGeometry | undefined;
  project(x: number, y: number, z: number): [number, number, boolean];
  onFrame(fn: (now: number) => void): void;
  wake(ms?: number): void;
  start(): void;
  dispose(): void;
}

export function createXidachScene(options: {
  readonly el: HTMLElement;
  readonly initialRivals: readonly RivalId[];
  readonly reduced: boolean;
  readonly onSeatClick: (seatId: string) => void;
  readonly onGlState: (state: '' | 'lost' | 'dead') => void;
}): XidachScene {
  const { el, onSeatClick, onGlState } = options;
  let reduced = options.reduced;
  let lost = false;
  let gone = false;
  let deadTimer = 0;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const canvas = renderer.domElement;
  canvas.className = 'drill3d-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  el.appendChild(canvas);

  const onContextLost = (ev: Event) => {
    ev.preventDefault();
    lost = true;
    onGlState('lost');
    clearTimeout(deadTimer);
    deadTimer = window.setTimeout(() => onGlState('dead'), 8000);
  };
  canvas.addEventListener('webglcontextlost', onContextLost, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.04, 60);

  // Room + oval table (keep table + chairs, strip default sunlit room props)
  const roomAndTable = buildRoomAndTable();
  for (const ch of [...roomAndTable.children]) {
    if (!['OvalPokerTable', 'RivalChairs', 'HeroChair'].includes(ch.name)) {
      roomAndTable.remove(ch);
      disposeObject3DResources(ch);
    }
  }
  const oval = roomAndTable.getObjectByName('OvalPokerTable')!;
  const heroChair = roomAndTable.getObjectByName('HeroChair');
  if (heroChair) heroChair.visible = false;
  scene.add(roomAndTable);

  const plug = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 0.03, 64),
    new THREE.MeshStandardMaterial({ color: 0x1a100c }),
  );
  plug.scale.set(2.2, 1, 1.42);
  plug.position.y = -0.13;
  plug.castShadow = true;
  scene.add(plug);

  const ovalParts: Part[] = [];
  oval.traverse((o) => {
    if (o instanceof THREE.Mesh) ovalParts.push(o as Part);
  });
  const feltMat = ovalParts.find((m) => m.material.map)!.material;

  dressInstanced(roomAndTable, 'ghe', true);
  dressTable(oval, true);

  // Characters & clay dressing
  let rivalOrder: readonly RivalId[] = [...options.initialRivals];
  const characters: CharactersRig = buildCharacters(rivalOrder);
  characters.setReducedMotion(reduced);
  // Hide default poker HeroCards/arms from characters rig since Xì dách renders its own 2-5 card fan
  const pokerHeroArmL = characters.root.getObjectByName('HeroArmLeft');
  const pokerHeroArmR = characters.root.getObjectByName('HeroArmRight');
  if (pokerHeroArmL) pokerHeroArmL.visible = false;
  if (pokerHeroArmR) pokerHeroArmR.visible = false;
  scene.add(characters.root);

  const dressed = new Map<string, RivalFigure>();
  const dressAll = () => {
    for (const id of [...dressed.keys()])
      if (!characters.figures.has(id as RivalId)) dressed.delete(id);
    for (const [id, f] of characters.figures) {
      if (dressed.get(id) === f) continue;
      dressed.set(id, f);
      dress(f.joints.root, id, true);
    }
  };

  const tabletop = createXidachTabletop(reduced);
  scene.add(tabletop.root);

  let seatGeoms: Readonly<Record<string, XidachSeatGeometry>> = {};
  const syncRivalsInternal = (nextRivals: readonly RivalId[]) => {
    rivalOrder = [...nextRivals];
    const pokerLayouts = computeSeatLayouts(rivalOrder);
    characters.setSeatLayouts(rivalOrder, pokerLayouts);
    dressAll();

    const syncChairs = roomAndTable.userData.syncRivalChairs as
      | ((
          placements: readonly { readonly x: number; readonly z: number; readonly rotY: number }[],
        ) => void)
      | undefined;
    if (syncChairs) {
      syncChairs(
        rivalOrder.flatMap((id) => {
          const l = pokerLayouts[id];
          return l ? [{ x: l.chairPos[0], z: l.chairPos[2], rotY: l.chairRotY }] : [];
        }),
      );
    }

    seatGeoms = computeXidachSeatGeometries(rivalOrder);
    tabletop.setSeats(seatGeoms, rivalOrder.length + 1);
  };
  syncRivalsInternal(rivalOrder);

  // Room theme & PMREM environment
  let pm = new THREE.PMREMGenerator(renderer);
  let env: THREE.WebGLRenderTarget | null = null;
  let room: Room | null = null;
  let roomId = '';
  let shadeAt = -Infinity;

  const setRoom = (id: string) => {
    if (id === roomId) return;
    const factory = ROOMS[id] ?? ROOMS.lounge!;
    if (room) {
      scene.remove(room.root);
      disposeObject3DResources(room.root);
    }
    roomId = id;
    room = factory();
    setBack(id);
    room.root.traverse((o) => {
      const l = o as THREE.DirectionalLight;
      if (l.isLight && l.castShadow) {
        l.shadow.mapSize.set(2048, 2048);
        l.shadow.normalBias = 0.035;
      }
    });

    const probeScene = new THREE.Scene();
    probeScene.background = new THREE.Color(room.bg);
    probeScene.add(room.root);
    room.tick?.(0.5, 0.01);
    const oldEnv = env;
    renderer.shadowMap.needsUpdate = true;
    shadeAt = -Infinity;
    env = pm.fromScene(probeScene, 0.02, 0.1, 40);
    probeScene.remove(room.root);
    scene.environment = env.texture;
    scene.environmentIntensity = ENV_INTENSITY[id] ?? 0.4;
    oldEnv?.dispose();

    scene.add(room.root);
    scene.background = new THREE.Color(room.bg);
    scene.fog = new THREE.Fog(room.fog[0], room.fog[1], room.fog[2]);
    renderer.toneMappingExposure = room.exposure;
    railColor(oval, room.rail);

    const prevFelt = feltMat.map;
    feltMat.map = tex(1024, 1024, (ctx) => {
      const g = ctx.createRadialGradient(512, 512, 40, 512, 512, 600);
      g.addColorStop(0, room!.felt[0]!);
      g.addColorStop(0.6, room!.felt[1]!);
      g.addColorStop(1, room!.felt[2]!);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 18000; i += 1) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.025)' : 'rgba(0,0,0,.045)';
        ctx.fillRect((i * 197) % 1024, (i * 521) % 1024, 2, 1);
      }
      ctx.strokeStyle = 'rgba(255,244,230,.32)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(512, 512, 408, 392, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(512, 512, 394, 377, 0, 0, Math.PI * 2);
      ctx.stroke();
    });
    prevFelt?.dispose();
    feltMat.color.set(0xffffff);
    feltMat.needsUpdate = true;

    for (const m of ovalParts) {
      if (m.material === feltMat || m.userData.rail) continue;
      if (m.material.color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.3) {
        m.material.color.set(room.rail);
        m.material.roughness = 0.38;
      }
    }
  };

  const onContextRestored = () => {
    clearTimeout(deadTimer);
    if (gone) return;
    pm = new THREE.PMREMGenerator(renderer);
    const id = roomId || 'lounge';
    roomId = '';
    setRoom(id);
    lost = false;
    onGlState('');
  };
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  // Camera state & pointer drag / seat click
  let W = 1;
  let H = 1;
  let yaw = 0;
  let pitch = 0;
  let yT = 0;
  let pT = 0;
  let shiftX = 0;
  let shiftY = 0;
  let curX = 0;
  let curY = 0;
  const YUP = new THREE.Vector3(0, 1, 0);
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const projTmp = new THREE.Vector3();

  const baseCam = () =>
    W / Math.max(1, H) < 0.9
      ? { p: [0, 1.12, 1.92] as const, t: [0, 0.08, -0.42] as const, fov: 88 }
      : {
          p: [0, 1.14, 1.98] as const,
          t: [0, 0.02, -0.52] as const,
          fov: H < 520 && W > H ? 78 : 68,
        };

  const project = (x: number, y: number, z: number): [number, number, boolean] => {
    projTmp.set(x, y, z).project(camera);
    return [((projTmp.x + 1) / 2) * W, ((1 - projTmp.y) / 2) * H, projTmp.z < 1];
  };

  const headOf = (id: string) => {
    if (id === HERO_SEAT_ID) return new THREE.Vector3(0, 0.8, 1.9);
    const g = seatGeoms[id];
    return new THREE.Vector3(g?.characterPos[0] ?? 0, 0.72, g?.characterPos[2] ?? 0);
  };

  const cardsOf = (id: string) => {
    const g = seatGeoms[id];
    return g
      ? new THREE.Vector3(g.cardOrigin[0], 0.08, g.cardOrigin[2])
      : new THREE.Vector3(0, 0.08, 0);
  };

  let checkableSeats = new Set<string>();
  const hitCheckableRival = (clientX: number, clientY: number): string | null => {
    if (checkableSeats.size === 0) return null;
    const rect = el.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let bestId: string | null = null;
    let bestDist = Infinity;
    for (const id of checkableSeats) {
      const g = seatGeoms[id];
      if (!g) continue;
      // Check both character torso/head and card area so clicking either checks that player.
      const probes: [number, number, number, number][] = [
        [g.characterPos[0], 0.62, g.characterPos[2], 62],
        [g.cardOrigin[0], 0.06, g.cardOrigin[2], 54],
      ];
      for (const [wx, wy, wz, radius] of probes) {
        const [sx, sy, ok] = project(wx, wy, wz);
        if (!ok) continue;
        const d = Math.hypot(px - sx, py - sy);
        if (d <= radius && d < bestDist) {
          bestDist = d;
          bestId = id;
        }
      }
    }
    return bestId;
  };

  // Gaze & expressions
  const gaze = new Map<string, { at: THREE.Vector3; from: number; until: number }>();
  const look = (id: string, at: THREE.Vector3, ms: number, delay = 0) => {
    if (!characters.figures.has(id as RivalId)) return;
    const now = performance.now();
    gaze.set(id, { at: at.clone(), from: now + delay, until: now + delay + ms });
  };
  const lookAll = (at: THREE.Vector3, ms: number, except = '') => {
    for (const id of rivalOrder) {
      if (id !== except) look(id, at, ms, Math.random() * 260);
    }
  };
  const face = (id: string, expr: Expression, ms: number, weight = 1) => {
    characters.figures.get(id as RivalId)?.setExpression(expr, {
      weight: weight * 0.65,
      holdMs: ms,
    });
  };

  const heroHeadVec = new THREE.Vector3(0, 0.72, 1.85);
  const deckVec = new THREE.Vector3(0, 0.04, -0.06);
  const activeHeadVec = new THREE.Vector3();
  let activeSeatId: string | null = null;
  let isHeroTurn = false;

  const syncState = (state: XidachDisplayState, now: number) => {
    activeSeatId = state.activeSeatId;
    isHeroTurn = state.canHeroAct;
    tabletop.syncState(state, now);
  };

  // Pointer drag + click-to-check
  let drag: { id: number; x: number; y: number; downX: number; downY: number; moved: boolean } | null = null;
  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0 || drag) return; // one finger turns the view; a second one is ignored
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, downX: ev.clientX, downY: ev.clientY, moved: false };
    try {
      el.setPointerCapture(ev.pointerId);
    } catch {
      // Synthetic pointer events in tests may not support capture
    }
    wake();
  };
  const onPointerMove = (ev: PointerEvent) => {
    if (drag) {
      if (ev.pointerId !== drag.id) return;
      const dx = ev.clientX - drag.x;
      const dy = ev.clientY - drag.y;
      if (Math.hypot(ev.clientX - drag.downX, ev.clientY - drag.downY) > 6) {
        drag.moved = true;
      }
      if (drag.moved) {
        yT = clamp(yT + dx * 0.0022, -1.0, 1.0);
        pT = clamp(pT - dy * 0.0016, -0.4, 0.35);
      }
      drag.x = ev.clientX;
      drag.y = ev.clientY;
      wake();
      return;
    }
    const hoverTarget = hitCheckableRival(ev.clientX, ev.clientY);
    el.style.cursor = hoverTarget ? 'pointer' : '';
  };
  const onPointerUp = (ev: PointerEvent) => {
    if (ev.pointerId !== drag?.id) return;
    const wasClick = !drag.moved;
    drag = null;
    try {
      el.releasePointerCapture(ev.pointerId);
    } catch {
      // ignore
    }
    if (wasClick) {
      const target = hitCheckableRival(ev.clientX, ev.clientY);
      if (target) onSeatClick(target);
    }
  };
  const onPointerCancel = (ev: PointerEvent) => {
    if (ev.pointerId === drag?.id) drag = null;
  };

  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerup', onPointerUp);
  el.addEventListener('pointercancel', onPointerCancel);
  el.addEventListener('lostpointercapture', onPointerCancel);

  // Resize observer
  const resize = () => {
    W = Math.max(1, el.clientWidth);
    H = Math.max(1, el.clientHeight);
    // Browser zoom changes the ratio mid-game, and it also fires this resize.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    wake();
  };
  const watch = new ResizeObserver(resize);
  watch.observe(el);

  // On-demand frame loop reusing clayTable/pace.ts
  const due = createPace();
  const frameListeners: ((now: number) => void)[] = [];
  let awakeUntil = 0;
  let raf = 0;
  let lastNow = performance.now();
  const t0 = lastNow / 1000;

  const wake = (ms = 1200) => {
    awakeUntil = Math.max(awakeUntil, performance.now() + ms);
  };

  const stir = () => wake();
  window.addEventListener('pointermove', stir, { passive: true });
  window.addEventListener('pointerdown', stir, { passive: true });

  const isMoving = (now: number) =>
    now < awakeUntil ||
    Math.abs(yT - yaw) + Math.abs(pT - pitch) > 0.004 ||
    Math.abs(shiftX - curX) + Math.abs(shiftY - curY) > 0.5 ||
    tabletop.hasActiveAnimations();

  const draw = (now: number) => {
    const dt = clamp((now - lastNow) / 1000, 0.001, 0.1);
    const t = now / 1000 - t0;
    lastNow = now;
    const lerpK = (rate: number) => (reduced ? 1 : 1 - Math.exp(-dt * rate));

    yaw += (yT - yaw) * lerpK(6);
    pitch += (pT - pitch) * lerpK(6);
    curX += (shiftX - curX) * lerpK(7);
    curY += (shiftY - curY) * lerpK(7);

    for (const fn of frameListeners) fn(now);

    tabletop.step(now, dt);

    // Character animation + gaze
    for (const [id, g] of gaze) {
      if (now > g.until) gaze.delete(id);
    }
    for (const [id, g] of gaze) {
      if (now >= g.from) characters.figures.get(id as RivalId)?.setPoseTarget({ lookAt: g.at });
    }

    let activeHead: THREE.Vector3 | null = null;
    if (activeSeatId) {
      activeHead = activeHeadVec.copy(headOf(activeSeatId));
    }

    if (!reduced) {
      characters.update(dt, {
        timeSec: now / 1000,
        activeSeatHead: activeHead,
        lastAggressorHead: null,
        heroHead: heroHeadVec,
        potCenter: deckVec,
        boardCenter: deckVec,
        isHeroDecision: isHeroTurn,
        seatCount: rivalOrder.length + 1,
        reducedMotion: false,
      });
    }
    for (const [id, fig] of dressed) {
      stepFace(fig.joints, id);
      stepLids(fig.joints, id);
    }
    if (!reduced) room?.tick?.(t, dt);

    // Camera transform
    const g = baseCam();
    camPos.set(g.p[0], g.p[1], g.p[2]);
    camTarget.set(g.t[0], g.t[1], g.t[2]);
    dir.copy(camTarget).sub(camPos).applyAxisAngle(YUP, yaw);
    dir.y -= pitch * 1.25;
    camTarget.copy(camPos).add(dir);

    if (!reduced) {
      camPos.y += Math.sin(t * 1.1) * 0.005;
      camPos.x += Math.sin(t * 0.63) * 0.004;
    }

    camera.aspect = W / H;
    camera.fov = g.fov;
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    if (Math.abs(curX) + Math.abs(curY) > 0.5) {
      camera.setViewOffset(W, H, curX, curY, W, H);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
    room?.cam?.(camera);

    // As often as the poker table: any slower and a moving card drags its shadow along in steps.
    if (now - shadeAt > 12) {
      shadeAt = now;
      renderer.shadowMap.needsUpdate = true;
    }
    renderer.render(scene, camera);
  };

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (lost || W < 2) return;
    const fps = !document.hasFocus() ? PACE.away : isMoving(now) ? PACE.moving : PACE.still;
    if (due(now, fps)) draw(now);
  };

  return {
    tabletop,
    setRoom,
    setRivals: syncRivalsInternal,
    syncState,
    setCheckableSeats(seatIds: readonly string[]) {
      checkableSeats = new Set(seatIds);
      if (checkableSeats.size === 0) el.style.cursor = '';
    },
    setShift(x: number, y: number) {
      shiftX = x;
      shiftY = y;
      wake(600);
    },
    setReduced(v: boolean) {
      reduced = v;
      characters.setReducedMotion(v);
      tabletop.setReduced(v);
    },
    look,
    lookAll,
    face,
    headOf,
    cardsOf,
    geometryOf(id: string) {
      return seatGeoms[id];
    },
    project,
    onFrame(fn: (now: number) => void) {
      frameListeners.push(fn);
    },
    wake,
    start() {
      resize();
      raf = requestAnimationFrame(loop);
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      clearTimeout(deadTimer);
      watch.disconnect();
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerCancel);
      el.removeEventListener('lostpointercapture', onPointerCancel);
      window.removeEventListener('pointermove', stir);
      window.removeEventListener('pointerdown', stir);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      el.style.cursor = '';

      tabletop.dispose();
      disposeObject3DResources(characters.root);
      characters.dispose();
      if (room) disposeObject3DResources(room.root);
      disposeObject3DResources(roomAndTable);
      disposeObject3DResources(plug);
      env?.dispose();
      pm.dispose();
      feltMat.map?.dispose();
      releaseShared(); // shared shapes listen to every renderer that drew them, and would keep this one alive
      renderer.dispose();
      canvas.remove();
    },
  };
}
