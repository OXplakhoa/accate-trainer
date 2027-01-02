import {
  dress,
  dressInstanced,
  stepLids,
  stepFace,
  clayGroup,
  clayHands,
  swapGroup,
  dressTable,
  railColor,
} from './clay';
import { WRIST, type Hand } from './hands';
import { THREE, tex, type Room } from './rooms/kit';
import { disposeObject3DResources } from '../drill3d/scene/palette';
import { DrillSceneController, type SceneControllerState } from '../drill3d/scene/sceneController';
import type { CharactersRig } from '../drill3d/scene/buildCharacters';
import type { SeatLayout } from '../drill3d/scene/seatLayout';
import type { RivalFigure } from '../drill3d/scene/figures/rivalRig';
import type { SceneTableSnapshot } from '../drill3d/contract';
import { cardShape, stage, HOLD, rate } from '../drill3d/scene/flights';
import type { ChipCounts, RivalId } from '../../engine';
import { createChipPile, type TabletopRig } from '../drill3d/scene/buildTabletop';
import { createCardBackTexture, createCardFaceTexture } from '../drill3d/scene/textures';
import { cafe } from './rooms/cafe';
import { mua } from './rooms/mua';
import { lounge } from './rooms/lounge';
import { cellar } from './rooms/cellar';
import { train } from './rooms/train';
import { living } from './rooms/living';
import { rooftop } from './rooms/rooftop';
import { viahe } from './rooms/viahe';
import { PACE, createPace } from './pace';
import { setBack } from './backs';
export const ROOMS: Record<string, () => Room> = {
  lounge,
  cellar,
  train,
  cafe,
  mua,
  living,
  rooftop,
  viahe,
};
type P3 = [number, number, number];
interface Cam {
  p: P3;
  t: P3;
  fov: number;
}
type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
type Expression = Parameters<RivalFigure['setExpression']>[0];
/**
 * What this table takes over from the shared scene controller. The controller keeps the poker side (cards, chips, seats and what
 * changed since the last state); camera, frame loop, lights and room are run from here, so the controller's own versions are switched off.
 */
interface Inner {
  readonly roomAndTable: THREE.Group;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly tabletop: TabletopRig;
  readonly characters: CharactersRig;
  readonly currentSeatLayouts: Readonly<Record<string, SeatLayout | undefined>>;
  readonly currentRivalOrder: readonly RivalId[];
  lastState: SceneControllerState;
  applyCameraState(): void;
  ensureAnimationLoop(): void;
  renderOnce(): void;
  applyLiveTargets(state: SceneControllerState): void;
  buildLiveFrameContext(
    timeSec: number,
    state: SceneControllerState,
  ): Parameters<CharactersRig['update']>[1];
  measureAndResize(force: boolean): void;
  update(state: SceneControllerState): void;
  dispose(): void;
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
  ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
const ENV: Record<string, number> = {
  lounge: 0.5,
  cellar: 0.42,
  train: 0.45,
  cafe: 0.3,
  mua: 0.35,
  living: 0.35,
  rooftop: 0.35,
  viahe: 0.35,
};

/** ms after a check when your knuckles touch the felt, first and second time. The gap is the one inside the knock recordings (135 ms) */
export const KNOCK = [180, 315] as const;
export function makeScene(
  el: HTMLElement,
  firstSpot: SceneTableSnapshot,
  reduced: boolean,
  onGl: (state: '' | 'lost' | 'dead') => void = () => {},
) {
  const base: SceneControllerState = {
    phase: 'decision',
    highlight: null,
    spot: firstSpot,
    reducedMotion: true,
  };
  let lost = false,
    gone = false,
    dead = 0;
  const c = new DrillSceneController(el, base, () => {
    lost = true;
    onGl('lost');
    clearTimeout(dead);
    dead = window.setTimeout(() => onGl('dead'), 8000);
  }) as unknown as Inner;
  for (const ch of [...c.roomAndTable.children])
    if (!['OvalPokerTable', 'RivalChairs', 'HeroChair'].includes(ch.name))
      c.roomAndTable.remove(ch);
  for (const l of [...c.scene.children]) if (l instanceof THREE.Light) c.scene.remove(l);
  const plug = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 0.03, 64),
    new THREE.MeshStandardMaterial({ color: 0x1a100c }),
  );
  plug.scale.set(2.2, 1, 1.42);
  plug.position.y = -0.13;
  plug.castShadow = true;
  c.scene.add(plug);
  c.camera.far = 60;
  c.camera.near = 0.04;
  const sharpen = () => c.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  sharpen();
  const oval = c.roomAndTable.getObjectByName('OvalPokerTable')!,
    heroChair = c.roomAndTable.getObjectByName('HeroChair');
  if (heroChair) heroChair.visible = false; /* you sit in it, so it is never seen */
  const parts: Part[] = [];
  oval.traverse((o) => {
    if (o instanceof THREE.Mesh) parts.push(o as Part);
  });
  const feltMat = parts.find((m) => m.material.map)!.material;
  c.scene.traverse((o) => {
    const m = o as Part,
      g = m.geometry;
    if (g instanceof THREE.RingGeometry) {
      const o = g.parameters.outerRadius,
        n = new THREE.RingGeometry(o * 0.955, o, 72);
      n.rotateX(-Math.PI / 2);
      m.geometry = n;
      g.dispose();
      m.material.opacity = 0.75;
    }
  });
  const heroCards = c.scene.getObjectByName('HeroCards')!,
    armL = c.scene.getObjectByName('HeroArmLeft')!,
    armR = c.scene.getObjectByName('HeroArmRight')!,
    homeL = armL.position.clone(),
    homeR = armR.position.clone();
  let pm = new THREE.PMREMGenerator(c.renderer);
  let env: THREE.WebGLRenderTarget | null = null,
    room: Room | null = null,
    roomId = '';
  const free = (o: THREE.Object3D) =>
    o.traverse((x) => {
      const m = x as Part;
      m.geometry?.dispose();
      if (x instanceof THREE.InstancedMesh) x.dispose(); // its per-copy buffers are not in the geometry
      for (const q of [m.material].flat() as (THREE.MeshStandardMaterial | undefined)[]) {
        q?.map?.dispose();
        q?.dispose();
      }
    });

  c.renderer.shadowMap.autoUpdate = false; /* draw() asks for shadows when they are due */
  let shadeAt = -Infinity;

  function setRoom(id: string) {
    if (id === roomId) return;
    if (room) {
      c.scene.remove(room.root);
      disposeObject3DResources(room.root); /* lamps too: each owns a shadow map */
    }
    roomId = id;
    room = ROOMS[id]!();
    const r = room;
    setBack(id);
    r.root.traverse((o) => {
      const l = o as THREE.DirectionalLight;
      if (l.isLight && l.castShadow) {
        l.shadow.mapSize.set(2048, 2048);
        l.shadow.normalBias = 0.035;
      }
    });
    // the room lights and photographs itself once; chips, lacquer and glass then reflect it
    const s2 = new THREE.Scene();
    s2.background = new THREE.Color(r.bg);
    s2.add(r.root);
    r.tick?.(0.5, 0.01);
    const old = env;
    c.renderer.shadowMap.needsUpdate = true; /* the photograph wants this room's shadows */
    shadeAt = -Infinity; /* and so does the next picture, which has the table in it */
    env = pm.fromScene(s2, 0.02, 0.1, 40);
    s2.remove(r.root);
    c.scene.environment = env.texture;
    c.scene.environmentIntensity = ENV[id] ?? 0.4;
    old?.dispose();
    faded.visible = true;
    c.scene.add(r.root);
    c.scene.background = new THREE.Color(r.bg);
    c.scene.fog = new THREE.Fog(r.fog[0], r.fog[1], r.fog[2]);
    c.renderer.toneMappingExposure = r.exposure;
    railColor(oval, r.rail);
    const prev = feltMat.map;
    feltMat.map = tex(1024, 1024, (x) => {
      const g = x.createRadialGradient(512, 512, 40, 512, 512, 600);
      g.addColorStop(0, r.felt[0]!);
      g.addColorStop(0.6, r.felt[1]!);
      g.addColorStop(1, r.felt[2]!);
      x.fillStyle = g;
      x.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 26000; i++) {
        x.fillStyle = i % 2 ? 'rgba(255,255,255,.028)' : 'rgba(0,0,0,.05)';
        x.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 1);
      }
      x.strokeStyle = 'rgba(255,244,230,.34)';
      x.lineWidth = 5;
      x.beginPath();
      x.ellipse(512, 512, 408, 392, 0, 0, 7);
      x.stroke();
      x.lineWidth = 1.5;
      x.beginPath();
      x.ellipse(512, 512, 394, 377, 0, 0, 7);
      x.stroke();
    });
    prev?.dispose();
    feltMat.color.set(0xffffff);
    feltMat.needsUpdate = true;
    for (const m of parts) {
      if (m.material === feltMat || m.userData.rail) continue;
      if (m.material.color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.3) {
        m.material.color.set(r.rail);
        m.material.roughness = 0.38;
      }
    }
  }

  /* the browser can take the graphics card away (sleep, driver update). Three uploads meshes and pictures again by itself, but the room's
     reflection was drawn on the card and is gone, so the room is set up once more */
  c.renderer.domElement.addEventListener('webglcontextrestored', () => {
    clearTimeout(dead);
    if (gone) return;
    pm = new THREE.PMREMGenerator(c.renderer);
    const id = roomId;
    roomId = '';
    setRoom(id);
    lost = false;
    onGl('');
  });

  // cards you hold in first person
  const back = createCardBackTexture(),
    geo = cardShape(0.155, 0.215, 0.0044, 0.0125),
    edge = new THREE.MeshStandardMaterial({ color: 0xe9e2d6, roughness: 0.8 });
  const cardMesh = (face: string) => {
    const f = new THREE.MeshStandardMaterial({ map: createCardFaceTexture(face), roughness: 0.55 }),
      b = new THREE.MeshStandardMaterial({ map: back, roughness: 0.6 });
    const m = new THREE.Mesh(geo, [edge, edge, edge, edge, f, b]);
    m.castShadow = true;
    return m;
  };
  /* the back's picture, the shape and the edge are shared by every card; only the face is this card's own */
  const drop = (g: THREE.Object3D) => {
    for (const m of [...g.children] as ReturnType<typeof cardMesh>[]) {
      g.remove(m);
      const [face, rear] = m.material.slice(4);
      face?.map?.dispose();
      face?.dispose();
      rear?.dispose();
    }
  };
  /* The graphics card needs one more program for a see-through folded card, and another for the ring around whoever is to act. Building one
     the first time it was needed stopped the game for 45 to 170 ms, so each new room draws both, fully clear, while the cover is still up.
     The materials stay, and so do their programs. */
  const faded = new THREE.Group();
  for (const look of [{ map: back }, { side: THREE.DoubleSide }]) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.01, 0.01),
      new THREE.MeshStandardMaterial({ ...look, transparent: true, opacity: 0, depthWrite: false }),
    );
    m.frustumCulled = false;
    faded.add(m);
  }
  c.scene.add(faded);
  const held = new THREE.Group(),
    pair = [new THREE.Group(), new THREE.Group()];
  pair.forEach((g) => held.add(g));
  c.scene.add(held);
  held.visible = false;
  let heldKey = '';
  const setHeld = (cards: readonly string[]) => {
    const k = cards.join();
    if (k === heldKey) return;
    heldKey = k;
    pair.forEach((g, i) => {
      drop(g);
      if (cards[i]) g.add(cardMesh(cards[i]!));
    });
  };

  // chips you have picked, standing on the felt before you commit
  const staged = new THREE.Group();
  staged.position.set(0.62, 0.012, 0.72);
  c.scene.add(staged);
  let stagedAt = -1,
    stagedN = 0;
  const setStaged = (chips: ChipCounts, n: number) => {
    for (const o of [...staged.children]) {
      staged.remove(o);
      free(o);
    }
    if (n > 0)
      staged.add(createChipPile(chips, { maxPerColumn: 8, compactGrid: true, scale: 1.05 }));
    if (n > stagedN) stagedAt = performance.now();
    stagedN = n;
  };
  // riffle shuffle: two packets bend, interleave, square up
  const N = 44,
    deck = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.25, 0.0042, 0.35),
      [edge, edge, new THREE.MeshStandardMaterial({ map: back, roughness: 0.6 }), edge, edge, edge],
      N,
    );
  deck.castShadow = true;
  deck.frustumCulled = false;
  deck.visible = false;
  c.scene.add(deck);
  let shufAt = -1,
    shufDone: (() => void) | null = null;
  const o3 = new THREE.Object3D();
  const SH = 1700;
  // clear the table first: every card of the last hand turns over and slides into the deck, then the riffle starts
  interface Fly {
    o: THREE.Object3D;
    p: THREE.Vector3;
    q: THREE.Quaternion;
    to: THREE.Quaternion;
    at: number;
  }
  let flies: Fly[] = [],
    hid: THREE.Object3D[] = [],
    gatherAt = -1,
    onRiffle: (() => void) | null = null;
  const GA = 340,
    STEP = 22,
    yUp = new THREE.Vector3(0, 1, 0),
    dq = new THREE.Quaternion(),
    spin = new THREE.Quaternion();
  const gather = () => {
    c.scene.updateMatrixWorld();
    const groups: THREE.Object3D[] = [];
    c.scene.traverse((o) => {
      if (/^(BoardCards|HeroCards|RivalCards-.*)$/.test(o.name)) groups.push(o);
    });
    if (held.visible) groups.push(held);
    const ref = yUp
      .clone()
      .applyQuaternion(
        heroCards.children[0]?.getWorldQuaternion(dq).clone().invert() ?? dq.identity(),
      );
    for (const g of groups) {
      let on = true;
      for (let o: THREE.Object3D | null = g; o; o = o.parent) on = on && o.visible;
      if (!on) continue;
      for (const k of g.children) {
        if (!k.visible) continue;
        const o = k.clone(),
          p = new THREE.Vector3(),
          q = new THREE.Quaternion(),
          sc = new THREE.Vector3();
        k.matrixWorld.decompose(p, q, sc);
        o.position.copy(p);
        o.quaternion.copy(q);
        o.scale.copy(sc);
        c.scene.add(o);
        const faceUp = g === held ? open > 0.5 : ref.clone().applyQuaternion(q).y > 0.5,
          to = q.clone();
        if (faceUp) to.premultiply(spin.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI));
        flies.push({ o, p, q, to, at: 0 });
      }
      hid.push(g);
    }
    flies.sort((a, b) => b.p.distanceTo(o3.position.set(0, 0, 0.3)) - a.p.distanceTo(o3.position));
    flies.forEach((f, i) => {
      f.at = i * STEP;
    });
  };
  // the deck itself: dealt from the middle, then it lies by the dealer, getting thinner, until the next shuffle
  let rest: {
      x: number;
      z: number;
      at: number;
      dealing: boolean;
      id: string;
      fx?: number;
      fz?: number;
    } | null = null,
    left = 0;
  const deckSpot = (id: string): [number, number] => {
    // a nearly full table has someone's cards at the usual spot
    if (id === 'hero')
      return Object.keys(c.currentSeatLayouts).length > 8 ? DECK_ASIDE : [1.0, 0.5];
    const o = c.currentSeatLayouts[id]?.dealOrigin;
    return o ? [o[0], o[2]] : [0, 0.3];
  };
  // once hands are turned over the deck gets out of the way: this spot, right of your own cards, hides no card at 4 to 10 seats from any of the three cameras
  const DECK_ASIDE: [number, number] = [0.68, 0.7];
  const pileUp = (n: number, x: number, z: number, lift = 0) => {
    deck.visible = n > 0;
    for (let i = 0; i < N; i++) {
      o3.position.set(x, i < n ? 0.02 + lift + i * 0.0044 : -9, z);
      o3.rotation.set(0, 0, 0);
      o3.scale.setScalar(1);
      o3.updateMatrix();
      deck.setMatrixAt(i, o3.matrix);
    }
    deck.instanceMatrix.needsUpdate = true;
  };
  const stepRest = (now: number) => {
    const live = c.lastState.spot.live;
    if (!live?.dealerSeatId) return;
    const aside = live.seats.some((q) => q.id !== 'hero' && q.revealedCards?.length),
      id = `${live.dealerSeatId}${aside ? ':aside' : ''}`,
      moving = !!c.tabletop.hasActiveAnimations?.();
    rest ??= { x: 0, z: 0.3, at: -1e9, dealing: false, id: '' };
    let lift = 0;
    if (rest.dealing) {
      left = Math.max(1, N - Math.round((stage.dealt * N) / 52));
      if (stage.dealt > 0 && !moving) rest = { ...rest, dealing: false };
    } else {
      left = Math.max(
        1,
        N - Math.round(((live.seats.length * 2 + c.lastState.spot.board.length) * N) / 52),
      );
      if (rest.id !== id)
        rest = {
          ...rest,
          id,
          fx: rest.x,
          fz: rest.z,
          at: rest.id || rest.at !== -1e9 ? now : -1e9,
        };
      const [x, z] = aside ? DECK_ASIDE : deckSpot(live.dealerSeatId as string),
        u = ease(clamp((now - rest.at) / 460, 0, 1));
      rest.x = (rest.fx ?? x) + (x - (rest.fx ?? x)) * u;
      rest.z = (rest.fz ?? z) + (z - (rest.fz ?? z)) * u;
      if (aside && !reduced) lift = Math.sin(u * Math.PI) * 0.24;
    }
    pileUp(left, rest.x, rest.z, lift);
    stage.deck = [rest.x, 0.02 + left * 0.0044, rest.z];
  };
  const stepGather = (now: number) => {
    if (gatherAt < 0) return;
    for (const g of hid) g.visible = false;
    let landed = 0;
    const t = now - gatherAt;
    for (const f of flies) {
      const k = clamp((t - f.at) / GA, 0, 1),
        e = ease(k);
      f.o.position.set(
        f.p.x * (1 - e),
        f.p.y + (0.2 - f.p.y) * e + Math.sin(k * Math.PI) * 0.12,
        f.p.z + (0.3 - f.p.z) * e,
      );
      f.o.quaternion.slerpQuaternions(f.q, f.to, ease(clamp(k / 0.8, 0, 1)));
      if (k >= 1) {
        landed++;
        f.o.visible = false;
      }
    }
    const back = rest ? ease(clamp(t / 320, 0, 1)) : 1,
      base = rest ? left : 0,
      n = flies.length ? base + Math.round((landed / flies.length) * (N - base)) : N;
    pileUp(n, (rest?.x ?? 0) * (1 - back), 0.3 + ((rest?.z ?? 0.3) - 0.3) * (1 - back));
    if (landed === flies.length) {
      for (const f of flies) c.scene.remove(f.o);
      flies = [];
      gatherAt = -1;
      shufAt = now;
      onRiffle?.();
    }
  };
  const stepDeck = (now: number) => {
    stepGather(now);
    if (shufAt < 0) {
      if (gatherAt < 0) stepRest(now);
      return;
    }
    for (const g of hid) g.visible = false;
    const k = (now - shufAt) / SH;
    if (k >= 1) {
      shufAt = -1;
      rest = { x: 0, z: 0.3, at: -1, dealing: true, id: '' };
      stage.dealt = 0;
      stage.deck = [0, 0.02 + N * 0.0044, 0.3];
      for (const g of hid) g.visible = true;
      hid = [];
      const f = shufDone;
      shufDone = null;
      f?.();
      return;
    }
    deck.visible = true;
    const split = ease(clamp(k / 0.2, 0, 1)),
      sq = ease(clamp((k - 0.7) / 0.16, 0, 1));
    for (let i = 0; i < N; i++) {
      const side = i % 2 ? 1 : -1,
        lv = Math.floor(i / 2),
        f = clamp((k - 0.2 - (lv / (N / 2)) * 0.36) / 0.13, 0, 1),
        fe = ease(f),
        y0 = lv * 0.0044,
        y1 = i * 0.0044,
        wait = split * (1 - fe);
      o3.position.set(
        side * (0.17 * wait + 0.05 * split * fe * (1 - sq)),
        0.02 +
          (split < 1 && k < 0.2 ? y1 * (1 - split) + y0 * split : y0 + (y1 - y0) * fe) +
          wait * (0.03 + lv * 0.0035),
        0.3,
      );
      o3.rotation.set(
        0,
        side * 0.12 * split * (1 - sq),
        side * -0.24 * wait - side * Math.sin(f * Math.PI) * 0.12,
      );
      o3.scale.setScalar(1);
      o3.updateMatrix();
      deck.setMatrixAt(i, o3.matrix);
    }
    deck.instanceMatrix.needsUpdate = true;
  };

  /* the winner's ring waits for the cards: the game lights it when the hand is settled, which is before the flip is on screen */
  let hush = () => false;
  const rings = new Map<string, THREE.Object3D>();
  const stepRings = () => {
    const live = c.lastState.spot.live;
    if (!live) return;
    if (!rings.size)
      c.scene.traverse((o) => {
        if (o.name.startsWith('SeatWinnerRing-')) rings.set(o.name.slice(15), o);
      });
    const wait = hush();
    for (const q of live.seats) {
      const r = rings.get(q.id);
      if (r) r.visible = !!q.isWinner && !wait;
    }
  };

  // camera
  const seat = (): Cam =>
    W / Math.max(1, H) < 0.9
      ? { p: [0, 1.06, 1.86], t: [0, 0.1, -0.5], fov: 88 }
      : { p: [0, 1.1, 1.96], t: [0, 0.0, -0.6], fov: H < 520 && W > H ? 78 : 68 };
  let W = 0,
    H = 0,
    shiftX = 0,
    shiftY = 0,
    curX = 0,
    curY = 0,
    yaw = 0,
    pitch = 0,
    yT = 0,
    pT = 0,
    push = 0,
    pushT = 0,
    peek = 0,
    peekT = 0;
  const now_ = { p: V(), t: V(), fov: 68 },
    a = V(),
    b = V(),
    fw = V(),
    rt = V(),
    up = V(),
    q = new THREE.Quaternion(),
    q2 = new THREE.Quaternion(),
    e = new THREE.Euler(),
    YUP = V(0, 1, 0);
  const goal = () => {
    const g = seat(),
      p = V(...g.p),
      t = V(...g.t),
      d = t.clone().sub(p);
    d.applyAxisAngle(YUP, yaw);
    d.y -= pitch * 1.3;
    p.z -= push * 0.18;
    t.copy(p).add(d);
    let fov = g.fov;
    if (gl > 0.001) {
      const n = GLANCE[glOn],
        wide = W / Math.max(1, H) < 0.9,
        u = ease(gl);
      p.lerp(b.set(...n.p), u);
      t.lerp(b.set(...n.t), u);
      fov += ((wide ? 74 : n.fov) - fov) * u;
    }
    if (starU > 0.001) {
      t.lerp(starAt, starU * 0.85);
      p.lerp(b.copy(starAt), starU * starLean * 0.3);
      fov *= 1 - starU * starLean * 0.42;
    }
    return { p, t, fov };
  };
  /* PROTOTYPE: the camera leans towards the one you stare at */
  const starAt = V();
  let starU = 0,
    starT = 0,
    starLean = 0;
  const after: ((now: number) => void)[] = [];
  /** hold to look closer: at your own two cards, or at the board */
  const GLANCE: Record<'own' | 'board', Cam> = {
    own: { p: [0, 0.98, 1.72], t: [0, 0.1, 0.9], fov: 44 },
    board: { p: [0, 1.25, 0.86], t: [0, 0.04, -0.2], fov: 52 },
  };
  let gl = 0,
    glT = 0,
    glOn: 'own' | 'board' = 'board';

  c.applyCameraState = () => {
    const cam = c.camera;
    cam.aspect = W / Math.max(1, H);
    cam.fov = now_.fov;
    cam.position.copy(now_.p);

    cam.lookAt(now_.t);
    if (Math.abs(curX) + Math.abs(curY) > 0.5) cam.setViewOffset(W, H, curX, curY, W, H);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
  };
  c.ensureAnimationLoop = () => {};
  const rawRender = c.renderOnce.bind(c);
  c.renderOnce = () => {};
  c.lastState = { ...base, reducedMotion: reduced };
  c.characters.setReducedMotion(reduced);

  // gaze
  const gaze = new Map<string, { at: THREE.Vector3; from: number; until: number }>();
  let nextIdle = 0;
  const layout = (id: string) => c.currentSeatLayouts[id];
  const headOf = (id: string) =>
    id === 'hero'
      ? V(0, 0.8, 1.9)
      : V(layout(id)?.characterPos[0] ?? 0, 0.72, layout(id)?.characterPos[2] ?? 0);
  const cardsOf = (id: string) =>
    id === 'hero' ? V(0, 0.1, 0.96) : V(...(layout(id)?.cardPos ?? [0, 0, 0]));
  const fig = (id: string) => c.characters.figures.get(id as RivalId);
  const look = (id: string, at: THREE.Vector3, ms: number, delay = 0) => {
    if (!fig(id)) return;
    const n = performance.now();
    gaze.set(id, { at, from: n + delay, until: n + delay + ms });
  };
  const lookAll = (at: THREE.Vector3, ms: number, except = '', spread = 380) => {
    for (const id of c.currentRivalOrder)
      if (id !== except) look(id, at, ms * (0.8 + Math.random() * 0.5), Math.random() * spread);
  };
  const face = (id: string, x: Expression, ms: number, w = 1) =>
    fig(id)?.setExpression(x, { weight: w * 0.65, holdMs: ms });
  const stepGaze = (now: number) => {
    const ids: readonly string[] = c.currentRivalOrder;
    if (now > nextIdle && ids.length) {
      nextIdle = now + 1500 * (0.6 + Math.random());
      const id = ids[Math.floor(Math.random() * ids.length)]!;
      if (!gaze.has(id)) {
        const i = ids.indexOf(id),
          near = [ids[i - 1] ?? 'hero', ids[i + 1] ?? 'hero'][Math.random() > 0.5 ? 1 : 0]!,
          r = Math.random();
        if (r < 0.34) look(id, cardsOf(near), 900 + Math.random() * 600);
        else if (r < 0.62) look(id, headOf(near), 800 + Math.random() * 900);
        else if (r < 0.8) look(id, cardsOf(id), 1000);
        else look(id, headOf('hero'), 900 + Math.random() * 700);
      }
    }
    let restored = false;
    for (const [id, g] of gaze) {
      if (now > g.until) {
        gaze.delete(id);
        restored = true;
      }
    }
    if (restored) c.applyLiveTargets(c.lastState);
    for (const [id, g] of gaze) if (now >= g.from) fig(id)?.setPoseTarget({ lookAt: g.at });
  };

  // your own arms: a push for chips, a double knock for check, a flick for fold
  let act: { k: string; at: number; own: boolean } | null = null;
  let open = 0,
    openT = 0;
  const elbow = new THREE.Vector3(),
    reach = new THREE.Vector3(),
    arms = [
      { o: armL, h: homeL, q: armL.quaternion.clone(), n: 'ClayArm_L', sx: -1 },
      { o: armR, h: homeR, q: armR.quaternion.clone(), n: 'ClayArm_R', sx: 1 },
    ];
  /** where the palm goes, as steps away from its resting place: first touch, then follow the cards or chips, then home */
  const REACH: Record<string, [number, number[], number[]]> = {
    own: [1, [0.09, 0.0, -0.36], [0.04, 0.0, -0.56]],
    stack: [0, [-0.34, 0.03, -0.3], [-0.08, 0.02, -0.5]],
    fold: [1, [-0.4, 0.07, -0.2], [-0.38, 0.02, -0.5]],
  };
  let peekP = 0;
  const REACHED = 0.4,
    qh = new THREE.Quaternion(),
    qa = new THREE.Quaternion(),
    qb = new THREE.Quaternion(),
    mx = new THREE.Matrix4(),
    ax = V(),
    ay = V(),
    az = V(),
    pw = V(),
    tv = V();
  const soft = [clayGroup('tay', ['Arm_L']), clayGroup('tay', ['Arm_R'])],
    hands: Hand[] = clayHands();
  hands.forEach((h, i) => soft[i]!.add(h));
  swapGroup(armL, soft[0]!, true);
  swapGroup(armR, soft[1]!, true);
  /* for the left hand; the right one mirrors it. [fingers point x y z, back of the hand x y z]: flat in table space, hold in card space */
  const GRIP = {
    flat: [0.25, 0.05, -1, -0.45, 0.85, 0],
    hold: [0.6, 0.75, -0.25, -0.6, 0, -0.8],
    edgeFlat: [0.178, 0.1, 0],
    edgeHold: [0.112, -0.05, 0],
    palm: [0.04, 0, 0.075],
  };
  const stepArms = (now: number) => {
    const off = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    if (act) {
      const t = now - act.at;
      if (act.k === 'check') {
        const [a, b] = KNOCK;
        if (t >= b) act = null;
        else
          off[1]![1] =
            t < a
              ? Math.sin((t / a) * Math.PI) * 0.08
              : Math.sin(((t - a) / (b - a)) * Math.PI) * 0.04;
      } else {
        const [side, A, B] = REACH[act.k === 'fold' ? 'fold' : act.own ? 'own' : 'stack']!,
          real = 220 / rate(),
          t1 = Math.max(90, real * HOLD),
          t2 = Math.max(t1 + 160, real * 0.8),
          t3 = t2 + 340;
        if (t >= t3) act = null;
        else {
          const u = ease(clamp(t / t1, 0, 1)),
            v = ease(clamp((t - t1) / (t2 - t1), 0, 1)),
            w = 1 - ease(clamp((t - t2) / (t3 - t2), 0, 1));
          off[side] = [0, 1, 2].map((i) => (A[i]! * u + (B[i]! - A[i]!) * v) * w);
          off[side]![1]! +=
            Math.sin(clamp(t / t1, 0, 1) * Math.PI) * 0.05 + Math.sin((1 - w) * Math.PI) * 0.06;
        }
      }
    }
    arms.forEach((m, i) => {
      const [x, y, z] = off[i] as [number, number, number];
      m.o.position.set(m.h.x + x, m.h.y + y, m.h.z + z);
      /* the elbow stays put, the forearm swings and stretches */ elbow
        .set(0, -0.26, -0.66)
        .applyQuaternion(m.q);
      reach.set(elbow.x - x, elbow.y - y, elbow.z - z);
      const long = reach.length() / elbow.length();
      m.o.quaternion.setFromUnitVectors(elbow.normalize(), reach.normalize()).multiply(m.q);
      const sl = soft[i]!.getObjectByName(m.n);
      sl?.scale.set(1, long, long);
      sl?.position.set(0, 0, 0);
      const hd = hands[i];
      if (hd) {
        hd.position.set(0, 0, 0);
        hd.quaternion.identity();
        hd.pose(0, 0);
      }
    });
  };
  /** both hands leave the rail, take the pair by its outer edges and bring it up. The elbow never moves; wrist, forearm and fingers do the rest. */
  const stepHold = (k: number, turn: number) => {
    const u = ease(clamp(peekP / (REACHED * 1.15), 0, 1));
    held.updateMatrixWorld();
    arms.forEach((m, i) => {
      const sx = m.sx,
        hd = hands[i];
      const at = (o: number[], g: THREE.Quaternion) =>
        g.setFromRotationMatrix(
          mx.makeBasis(
            ax
              .crossVectors(
                ay.set(o[3]! * -sx, o[4]!, o[5]!).normalize(),
                az.set(o[0]! * -sx, o[1]!, o[2]!).normalize(),
              )
              .normalize(),
            ay.crossVectors(az, ax).normalize(),
            az,
          ),
        );
      at(GRIP.flat, qa);
      at(GRIP.hold, qb).premultiply(held.quaternion);
      qa.slerp(qb, turn); /* card's own frame decides the grip once it is up */
      const f = GRIP.edgeFlat,
        h = GRIP.edgeHold;
      pw.set(
        sx * (f[0]! + (h[0]! - f[0]!) * k),
        f[1]! + (h[1]! - f[1]!) * k,
        f[2]! + (h[2]! - f[2]!) * k,
      ).applyMatrix4(held.matrixWorld);
      const c0 = GRIP.palm;
      pw.sub(
        tv.set(sx * c0[0]!, c0[1]!, c0[2]!).applyQuaternion(qa),
      ); /* sx * x: the thumb side of either hand */
      tv.copy(m.h);
      tv.y += Math.sin(u * Math.PI) * 0.05;
      pw.lerpVectors(tv, pw, u);
      qb.copy(m.q).slerp(qa, u);
      qa.copy(qb);
      const wrist = tv.copy(WRIST).applyQuaternion(qa).add(pw);
      elbow.set(0, -0.26, -0.66).applyQuaternion(m.q).add(m.h);

      ax.set(0, -0.293, -0.63).applyQuaternion(m.q);
      reach.copy(elbow).sub(wrist);
      const long = reach.length() / ax.length();
      qb.setFromUnitVectors(ax.normalize(), reach.normalize()).multiply(m.q);
      m.o.quaternion.copy(qb);
      m.o.position.copy(wrist).sub(ay.copy(WRIST).applyQuaternion(qb));
      const sl = soft[i]!.getObjectByName(m.n);
      if (sl) {
        sl.scale.set(1, long, long);
        sl.position.copy(WRIST).multiply(ay.set(0, 1 - long, 1 - long));
      }
      if (hd) {
        hd.quaternion.copy(qb.invert().multiply(qa));
        hd.position.copy(WRIST).sub(ay.copy(WRIST).applyQuaternion(hd.quaternion));
        hd.pose(u, ease(clamp((peekP - REACHED * 0.75) / 0.4, 0, 1)));
      }
    });
  };
  // your two cards on the felt: face down while they are dealt; folded, they go face down into the middle
  const stepOwn = (dealt: boolean, folded: boolean) => {
    const down = dealt || folded ? 1 : 0;
    if (dealt) open = openT = 0;
    heroCards.children.forEach((h, i) => {
      const m = h.children[0];
      if (!m || i > 1) return;
      if (folded) {
        /* same size and height as the pair you were holding */
        h.scale.set(0.875 / 1.04, 1, 0.875 / 1.04);
        h.rotation.x = 0;
        h.position.set((i ? 1 : -1) * 0.17, 0.036 - heroCards.position.y, 0.93);
      }
      m.rotation.z = (i ? 1 : -1) * down * Math.PI;
      m.position.y = 0;
    });
  };

  let nudgeAt = -1;
  let raf = 0,
    last = performance.now();
  const t0 = last / 1000,
    frame: ((now: number) => void)[] = [];
  const draw = (now: number) => {
    const dt = clamp((now - last) / 1000, 0.001, 0.1),
      t = now / 1000 - t0;
    last = now;
    const s = (r: number) => (reduced ? 1 : 1 - Math.exp(-dt * r));
    yaw += (yT - yaw) * s(6);
    pitch += (pT - pitch) * s(6);
    push += (pushT - push) * s(1.6);

    gl = reduced ? glT : clamp(gl + (glT ? dt / 0.34 : -dt / 0.28), 0, 1);
    starU += (starT - starU) * s(10);
    curX += (shiftX - curX) * s(7);
    curY += (shiftY - curY) * s(7);
    peekP = reduced ? peekT : clamp(peekP + (peekT ? dt / 0.62 : -dt / 0.5), 0, 1);
    {
      const l = clamp((peekP - REACHED) / (1 - REACHED), 0, 1);
      peek = l * l * (3 - 2 * l);
    }

    for (const f of frame) f(now);
    c.tabletop.stepAnimations?.(now);
    stepRings();
    stepGaze(now);
    if (!reduced) c.characters.update(dt, c.buildLiveFrameContext(now / 1000, c.lastState));
    for (const [id, f] of dressed) {
      stepFace(f.joints, id);
      stepLids(f.joints, id);
    }
    stepArms(now);
    stepDeck(now);
    if (!reduced) room?.tick?.(t, dt);
    const g = goal();

    now_.p.copy(g.p);
    now_.t.copy(g.t);
    now_.fov = g.fov;
    if (!reduced) {
      now_.p.y += Math.sin(t * 1.1) * 0.006;
      now_.p.x += Math.sin(t * 0.63) * 0.005;
    }
    if (nudgeAt >= 0) {
      const n = (now - nudgeAt) / 420;
      if (n >= 1) nudgeAt = -1;
      else {
        const d = Math.sin(n * Math.PI * 2) * (1 - n) ** 2 * 0.014;
        now_.p.y -= d;
        now_.t.y -= d;
      }
    } // one small dip when a whole stack lands
    c.applyCameraState();
    room?.cam?.(c.camera);
    for (const f of after) f(now); // PROTOTYPE
    const folded = c.lastState.spot.live?.seats.find((x) => x.id === 'hero')?.status === 'folded',
      dealt = !!c.scene.userData.dealing && !!c.tabletop.hasActiveAnimations?.();
    const mine =
      heldKey !== '' && c.lastState.spot.heroCards.length > 0 && !dealt && (!folded || peekP > 0);
    held.visible = mine && !hid.length;
    if (!folded || mine || hid.length) heroCards.visible = false;
    else if (heldKey !== '') heroCards.visible = c.lastState.spot.heroCards.length > 0;
    stepOwn(dealt, folded);
    stage.fp = true;
    staged.position.x = W / H < 0.9 ? 0.5 : 0.62;
    if (mine) {
      const k = peek;
      c.camera.matrixWorld.extractBasis(rt, up, fw);
      const tall = W / H < 0.9;
      a.copy(now_.p)
        .addScaledVector(fw, -0.8)
        .addScaledVector(up, tall ? -0.24 : -0.2);
      b.set(0, 0.034, 0.93);
      held.position.lerpVectors(b, a, k);
      open += (openT - open) * s(9);
      if (Math.abs(openT - open) < 0.002) open = openT;
      held.position.y += Math.sin(k * Math.PI) * 0.05 + Math.sin(open * Math.PI) * 0.13 * (1 - k);
      const lay = 1 - k,
        big = 1.33 + lay * 0.42,
        turn = clamp(k * 1.5, 0, 1);
      q.setFromEuler(e.set(Math.PI / 2 - open * Math.PI, 0, 0));
      q2.setFromRotationMatrix(c.camera.matrixWorld).multiply(
        qh.setFromEuler(e.set(-0.1, 0.08, -0.05)),
      );
      held.quaternion.slerpQuaternions(q, q2, turn);
      held.scale.setScalar(big);
      pair[0]!.position.set(-0.042 - lay * 0.055, 0, 0);
      pair[0]!.rotation.z = 0.13 * k;
      pair[1]!.position.set(0.042 + lay * 0.055, -0.006 * k, 0.006 * k);
      pair[1]!.rotation.z = -0.13 * k;
      if (peekP > 0) stepHold(k, turn);
    }

    if (stagedAt >= 0) {
      const k = clamp((now - stagedAt) / 230, 0, 1);
      staged.position.y = 0.012 + (reduced ? 0 : (1 - k * k) * 0.1);
      if (k >= 1) stagedAt = -1;
    }
    if (now - shadeAt > 12) {
      shadeAt = now;
      c.renderer.shadowMap.needsUpdate = true;
    } // shadows are the whole scene drawn once more: 60 to 80 a second is plenty
    rawRender();
    faded.visible = false;
  };
  const due = createPace();
  let awake = 0; /* drawn at the quick pace until then */
  const wake = (ms = 1200) => {
    awake = Math.max(awake, performance.now() + ms);
  };
  const moving = (now: number) =>
    now < awake ||
    Math.abs(yT - yaw) + Math.abs(pT - pitch) + Math.abs(pushT - push) > 0.004 ||
    gl !== glT ||
    peekP !== peekT ||
    (held.visible && open !== openT) || // only steps while you hold cards: a fold in the middle leaves it short
    shufAt >= 0 ||
    gatherAt >= 0 ||
    stagedAt >= 0 ||
    !!c.tabletop.hasActiveAnimations?.();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (lost || W < 2) return;
    if (due(now, !document.hasFocus() ? PACE.away : moving(now) ? PACE.moving : PACE.still)) draw(now);
  };
  const stir = () => wake();
  addEventListener('pointermove', stir, { passive: true });
  addEventListener('pointerdown', stir, { passive: true });
  const size = () => {
    W = el.clientWidth;
    H = el.clientHeight;
    sharpen(); // browser zoom changes the ratio in the middle of a game
    c.measureAndResize(true);
  };
  const watch = new ResizeObserver(size);
  watch.observe(el);
  let drag: { id: number; x: number; y: number } | null = null;
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button || drag) return; // one finger turns the view; a second one is ignored
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
    el.setPointerCapture(ev.pointerId);
  });
  el.addEventListener('pointermove', (ev) => {
    if (ev.pointerId !== drag?.id) return;
    if (starT) {
      // a hand is never quite still while it holds a stare
      drag = { id: drag.id, x: ev.clientX, y: ev.clientY };
      return;
    }
    /* what you see follows your hand, in every view */ yT = clamp(
      yT + (ev.clientX - drag.x) * 0.0024,
      -1.1,
      1.1,
    );
    pT = clamp(pT - (ev.clientY - drag.y) * 0.0018, -0.45, 0.4);
    drag = { id: drag.id, x: ev.clientX, y: ev.clientY };
  });
  const off = (ev: PointerEvent) => {
    if (ev.pointerId === drag?.id) drag = null;
  };
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  const tmp = V();
  // soft Blender meshes in place of the code-built ones
  const dressed = new Map<string, RivalFigure>();
  const dressAll = () => {
    for (const id of [...dressed.keys()]) if (!c.characters.figures.has(id as RivalId)) dressed.delete(id);
    for (const [id, f] of c.characters.figures) {
      if (dressed.get(id) === f) continue;
      dressed.set(id, f);
      dress(f.joints.root, id, true);
    }
  };
  dressAll();
  dressInstanced(c.roomAndTable, 'ghe', true);
  dressTable(oval, true);
  return {
    setRoom,
    setHeld,
    setStaged,
    look,
    lookAll,
    face,
    headOf,
    cardsOf,
    layout,
    start() {
      size();
      raf = requestAnimationFrame(loop);
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', stir);
      removeEventListener('pointerdown', stir);
      clearTimeout(dead);
      watch.disconnect();
      if (room) disposeObject3DResources(room.root);
      env?.dispose();
      pm.dispose();
      pair.forEach(drop);
      free(staged);
      free(plug);
      deck.dispose();
      deck.geometry.dispose();
      geo.dispose();
      edge.dispose();
      feltMat.map?.dispose();
      c.dispose();
    },
    onFrame: (f: (n: number) => void) => frame.push(f),
    /* PROTOTYPE */
    proto: {
      scene: c.scene,
      camera: c.camera,
      renderer: c.renderer,
      fig,
      /** something of yours is moving: keep the quick pace this long */
      wake,
      /** after the pose and the camera of this frame, before it is drawn */
      after: (f: (n: number) => void) => after.push(f),
      stare(at: THREE.Vector3 | null, lean: number) {
        starT = at ? 1 : 0;
        if (!at) return;
        starAt.copy(at);
        starLean = lean;
      },
    },

    get rivals() {
      return c.currentRivalOrder;
    },
    /** cards still on their way: hands stay off the table until they land */
    setDealing(v: boolean) {
      c.scene.userData.dealing = v;
    },

    setHush(f: () => boolean) {
      hush = f;
    },

    get peek() {
      return peek;
    },
    setPeek(v: boolean) {
      peekT = v ? 1 : 0;
    },

    setGlance(k: 'own' | 'board' | null) {
      if (k) {
        if (gl > 0.5 && k !== glOn) gl = 0.5;
        glOn = k;
      }
      glT = k ? 1 : 0;
    },
    get glance() {
      return gl;
    },
    setOpen(v: boolean) {
      openT = v ? 1 : 0;
      if (reduced) open = openT;
    },
    setPush(v: number) {
      pushT = v;
    },
    setShift(x: number, y: number) {
      shiftX = x;
      shiftY = y;
    },
    nudge() {
      if (!reduced) nudgeAt = performance.now();
    },
    act(k: string, own = false) {
      if (!reduced) act = { k, own, at: performance.now() };
    },
    stagedAt: (): [number, number] => [staged.position.x, staged.position.z],
    shuffle(done: () => void, riffle?: () => void) {
      if (reduced) {
        riffle?.();
        return done();
      }
      shufDone = done;
      onRiffle = riffle ?? null;
      gather();
      gatherAt = performance.now();
    },
    busy: () => shufAt >= 0 || gatherAt >= 0 || !!c.tabletop.hasActiveAnimations?.(),
    update(spot: SceneTableSnapshot) {
      c.update({ ...base, spot, reducedMotion: reduced });
      dressAll();
      c.scene.traverse((o) => {
        if (o.name.startsWith('SeatBubble')) o.visible = false;
      });
    },
    setReduced(v: boolean) {
      reduced = v;
      c.characters.setReducedMotion(v);
    },
    project(x: number, y: number, z: number): [number, number, boolean] {
      tmp.set(x, y, z).project(c.camera);
      return [((tmp.x + 1) / 2) * W, ((1 - tmp.y) / 2) * H, tmp.z < 1];
    },
  };
}
