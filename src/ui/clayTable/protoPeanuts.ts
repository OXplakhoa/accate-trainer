/* PROTOTYPE (branch proto/animals): throwaway code, in memory only. */
import * as THREE from 'three';
import { clayGeo } from './clay';
import type { PeanutHost, Peanuts } from './protoTypes';

/** Bowl position on the felt (metres, y = 0 tabletop); clear of staged chips, cards and hero stack. */
export const BOWL = { x: 0.94, y: 0, z: 0.86 };

const TABLE_RX = 2.22, TABLE_RZ = 1.44, FLOOR_Y = -0.82; // from TABLE_METRICS
const HEAD_R = 0.17, NUT_R = 0.019, GRAB_PX = 46, HOLD_DIST = 0.75;
const MIN_FLICK = 230, HIST_MS = 140, LOOSE_PX = 34, MAX_SUB = 1 / 120, MAX_LIVE = 14, SHRINK_S = 0.25, TOP_Y = 0.068;
const STOP_S = 0.05, SQUASH_S = 0.12; // the nut alone freezes ~3 frames on a head, then un-squashes
const ROCK_S = 0.09, STAGGER_S = 0.045;

type Kind = 'player' | 'back' | 'rival' | 'snack'; // thrown by you, at you, between two rivals, into its own mouth
interface Nut {
  mesh: THREE.Mesh;
  kind: Kind;
  from: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  wx: number; wy: number; wz: number;
  miss?: boolean;
  hit: boolean; rest: boolean; shrink: number; age: number;
  stop: number; sq: number; nx: number; ny: number; nz: number; // contact: freeze left, time since, normal
  home: 0 | 1 | 2 | 3; // 0 free, 1 waiting stagger, 2 rocking, 3 hopping to bowl
  ht: number; hdur: number; harc: number;
  hx0: number; hy0: number; hz0: number;
  hx1: number; hy1: number; hz1: number;
  hrx0: number; hrz0: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const flat = (a: number) => Math.round(a / Math.PI) * Math.PI;

export function makePeanuts(host: PeanutHost): Peanuts {
  // Modelled in Blender with the animals' clay kit; colour and soft shading are baked into the vertices
  const nutGeo = clayGeo('dau', 'Peanut'), bowlGeo = clayGeo('dau', 'Bowl');
  const clayMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });

  const root = new THREE.Group();
  root.name = 'ProtoPeanuts';
  host.scene.add(root);
  const bowl = new THREE.Group();
  bowl.position.set(BOWL.x, BOWL.y, BOWL.z);
  const bowlMesh = new THREE.Mesh(bowlGeo, clayMat);
  bowlMesh.castShadow = bowlMesh.receiveShadow = true;
  bowl.add(bowlMesh);
  bowlGeo.computeBoundingBox(); const bowlR = bowlGeo.boundingBox!.max.x;

  // 9 peanuts in the bowl; the top one lifts on hover
  let seed = 42;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  let topNut!: THREE.Mesh;
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(nutGeo, clayMat);
    m.castShadow = m.receiveShadow = true;
    if (i < 8) {
      const low = i < 5, a = ((low ? i : i - 5) / (low ? 5 : 3)) * Math.PI * 2 + (low ? 0.3 : 0.9);
      const r = (low ? 0.038 : 0.026) + rnd() * 0.014;
      m.position.set(Math.cos(a) * r, (low ? 0.03 : 0.05) + rnd() * 0.008, Math.sin(a) * r);
    } else { m.position.set(0.004, TOP_Y, 0.006); topNut = m; }
    m.rotation.set((rnd() - 0.5) * 0.35, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.35);
    bowl.add(m);
  }
  const heldMesh = new THREE.Mesh(nutGeo, clayMat), retMesh = new THREE.Mesh(nutGeo, clayMat);
  heldMesh.castShadow = retMesh.castShadow = true; heldMesh.visible = retMesh.visible = false;
  root.add(bowl, heldMesh, retMesh);

  // Scratch vectors & caches — zero Vector3 allocations per frame
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3();
  const heads: { id: string; x: number; y: number; z: number }[] = [];
  const live: Nut[] = [];
  const tidyBuf: Nut[] = [];
  const hist: { x: number; y: number; t: number }[] = [];
  const ret = { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0 };
  let heldId = -1, ptrX = 0, ptrY = 0, hovered = false, hoverLift = 0, refill = 1, cursorMine = false;
  // The nut is in the hand only while the button is down. It comes up from `grab` to the pointer in a blink.
  let aim = '', pop = 1, downX = 0, downY = 0, fromBowl = true, loose: Nut | null = null;
  const grab = new THREE.Vector3(), heldPos = new THREE.Vector3();
  // The held nut's place is the pointer, 1:1; only its tilt lags behind, on a spring.
  const tilt = { x: 0, z: 0, vx: 0, vz: 0, px: 0, py: 0, live: false };
  const mStretch = new THREE.Matrix4();

  const setCursor = (c: '' | 'grab' | 'grabbing') => {
    if (c) { host.el.style.cursor = c; cursorMine = true; }
    else if (cursorMine) { host.el.style.cursor = ''; cursorMine = false; }
  };
  const projectPx = (wx: number, wy: number, wz: number, w: number, h: number): [number, number, boolean] => {
    v0.set(wx, wy, wz).project(host.camera);
    return [(v0.x * 0.5 + 0.5) * w, (-v0.y * 0.5 + 0.5) * h, v0.z >= -1 && v0.z <= 1];
  };
  const nearBowl = (px: number, py: number, w: number, h: number) => {
    if (w < 2 || h < 2) return false;
    const [bx, by, vis] = projectPx(BOWL.x, BOWL.y + 0.045, BOWL.z, w, h);
    const [ex] = projectPx(BOWL.x + bowlR, BOWL.y + 0.045, BOWL.z, w, h); // the whole bowl counts, at any camera distance
    return vis && Math.hypot(px - bx, py - by) <= Math.max(GRAB_PX, Math.abs(ex - bx) + 12);
  };
  const headUnder = (px: number, py: number, w: number, h: number) => {
    let id = '', best = Math.max(46, 62 * (Math.min(w, h) / 720));
    for (const r of host.rivals()) {
      const hd = host.headOf(r), [hx, hy, vis] = projectPx(hd.x, hd.y, hd.z, w, h), d = Math.hypot(px - hx, py - hy);
      if (vis && d < best) { best = d; id = r; }
    }
    return id;
  };
  /** a nut that came to rest on the table can be picked up again */
  const looseUnder = (px: number, py: number, w: number, h: number) => {
    let hit: Nut | null = null, best = LOOSE_PX;
    for (const n of live) {
      if ((!n.rest && n !== loose) || n.shrink >= 0 || n.y < 0 || n.home >= 2) continue; // the one under the pointer is still rocking
      const [x, y, vis] = projectPx(n.x, n.y, n.z, w, h), d = Math.hypot(px - x, py - y);
      if (vis && d < best) { best = d; hit = n; }
    }
    return hit;
  };
  /** the fastest 40 ms of the last 120: people slow down just before they let go, and it is still a throw */
  const flick = (now: number): [number, number] => {
    let vx = 0, vy = 0, best = 0;
    for (let i = 0; i < hist.length; i++) {
      const a = hist[i]!;
      if (now - a.t > 120) continue;
      for (let j = i + 1; j < hist.length; j++) {
        const b = hist[j]!, dt = b.t - a.t;
        if (dt < 28 && j < hist.length - 1) continue;
        const s = Math.max(16, dt) / 1000, x = (b.x - a.x) / s, y = (b.y - a.y) / s, sp = Math.hypot(x, y);
        if (sp > best) { best = sp; vx = x; vy = y; }
        break;
      }
    }
    return [vx, vy];
  };
  const placeHeld = () => {
    const r = host.el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    v0.set((ptrX / r.width) * 2 - 1, -(ptrY / r.height) * 2 + 1, 0.5)
      .unproject(host.camera).sub(host.camera.position).normalize();
    heldMesh.position.copy(host.camera.position).addScaledVector(v0, HOLD_DIST);
    if (pop < 1) heldMesh.position.lerp(grab, (1 - pop) ** 3);
    heldMesh.lookAt(host.camera.position); heldMesh.rotateX(tilt.x); heldMesh.rotateZ(tilt.z); heldMesh.rotateY(0.5);
  };
  const swing = (dt: number) => {
    const on = heldId >= 0;
    if (!on || !tilt.live || host.reduced) {
      tilt.x = tilt.z = tilt.vx = tilt.vz = 0; tilt.px = ptrX; tilt.py = ptrY; tilt.live = on; return;
    }
    const k = 0.0009 * host.tune.juice, w = (Math.PI * 2) / 0.35; // damping 0.8, response 0.35
    const tz = clamp(((ptrX - tilt.px) / dt) * k, -0.8, 0.8), tx = clamp(((ptrY - tilt.py) / dt) * k, -0.8, 0.8);
    tilt.px = ptrX; tilt.py = ptrY;
    tilt.vx += ((tx - tilt.x) * w * w - tilt.vx * 1.6 * w) * dt; tilt.x += tilt.vx * dt;
    tilt.vz += ((tz - tilt.z) * w * w - tilt.vz * 1.6 * w) * dt; tilt.z += tilt.vz * dt;
  };
  /** Long along its path while fast, flat against the head on contact; volume stays the same. */
  const drawNut = (n: Nut, scale: number) => {
    const m = n.mesh; m.position.set(n.x, n.y, n.z); m.rotation.set(n.rx, n.ry, n.rz); m.scale.setScalar(scale); m.updateMatrix();
    m.matrixWorldNeedsUpdate = true;
    if (host.reduced || n.rest || n.home) return;
    const j = host.tune.juice, spd = Math.hypot(n.vx, n.vy, n.vz);
    let p = 1, x = n.nx, y = n.ny, z = n.nz;
    if (n.sq >= 0 && n.sq < SQUASH_S) p = 1 - 0.4 * j * (1 - n.sq / SQUASH_S) ** 2;
    else if (spd > 2.5) { p = 1 + Math.min(0.6, (spd - 2.5) * 0.1) * j; x = n.vx / spd; y = n.vy / spd; z = n.vz / spd; }
    if (p === 1) return;
    p = Math.max(0.35, p); const q = 1 / Math.sqrt(p), d = p - q;
    mStretch.set(q + d * x * x, d * x * y, d * x * z, 0, d * x * y, q + d * y * y, d * y * z, 0, d * x * z, d * y * z, q + d * z * z, 0, 0, 0, 0, 1);
    m.matrix.setPosition(0, 0, 0).premultiply(mStretch).setPosition(n.x, n.y, n.z);
  };
  const dropCapture = (id: number) => {
    if (id >= 0 && host.el.hasPointerCapture(id)) { try { host.el.releasePointerCapture(id); } catch { /* ignore */ } }
  };

  const spawnArc = (
    sx: number, sy: number, sz: number, tx: number, ty: number, tz: number,
    flightT: number, kind: Kind, from: string,
  ) => {
    let active = 0; let oldest: Nut | null = null;
    for (const n of live) if (n.shrink < 0 && !n.home) { active++; if (!oldest) oldest = n; }
    if (active >= MAX_LIVE && oldest) oldest.shrink = host.reduced ? 0 : SHRINK_S;
    const g = Math.max(0.5, host.tune.gravity), t = Math.max(0.14, flightT);
    const vx = (tx - sx) / t, vz = (tz - sz) / t, vy = (ty - sy + 0.5 * g * t * t) / t;
    const mesh = new THREE.Mesh(nutGeo, clayMat), yaw = Math.atan2(vx, vz), s = host.reduced ? 0 : 1;
    mesh.castShadow = mesh.receiveShadow = true; mesh.position.set(sx, sy, sz); mesh.rotation.set(0, yaw, 0);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    root.add(mesh);
    live.push({
      mesh, kind, from, x: sx, y: sy, z: sz, vx, vy, vz, rx: 0, ry: yaw, rz: 0,
      wx: s * (9 + Math.random() * 10) * (Math.random() < 0.5 ? 1 : -1),
      wy: s * (Math.random() - 0.5) * 12,
      wz: s * (6 + Math.random() * 8) * (Math.random() < 0.5 ? 1 : -1),
      hit: false, rest: false, shrink: -1, age: 0, stop: 0, sq: -1, nx: 0, ny: 1, nz: 0,
      home: 0, ht: 0, hdur: 0, harc: 0, hx0: 0, hy0: 0, hz0: 0, hx1: 0, hy1: 0, hz1: 0, hrx0: 0, hrz0: 0,
    });
  };
  const refillBowl = () => { refill = 0; topNut.visible = true; topNut.scale.setScalar(host.reduced ? 1 : 0.9); };

  const putBack = (hop = false) => {
    const id = heldId; heldId = -1; aim = ''; hist.length = 0; heldMesh.visible = false;
    if (!hop) hovered = false;
    setCursor(hovered ? 'grab' : ''); dropCapture(id);
    if (host.reduced) { topNut.visible = true; return; }
    ret.on = true; ret.t = 0; ret.vx = ret.vz = 0; ret.vy = hop ? 2.8 : 0;
    ret.x = heldMesh.position.x; ret.y = heldMesh.position.y; ret.z = heldMesh.position.z;
    retMesh.position.copy(heldMesh.position); retMesh.rotation.copy(heldMesh.rotation); retMesh.visible = true;
  };

  const launchTo = (tx: number, ty: number, tz: number, eff: number) => {
    const p = heldMesh.position, dist = Math.hypot(tx - p.x, ty - p.y, tz - p.z);
    spawnArc(p.x, p.y, p.z, tx, ty, tz, clamp(dist / (4.2 + eff * 4.5), 0.22, 0.95), 'player', '');
    if (fromBowl) refillBowl();
  };
  const throwPower = () => clamp(0.8 * Math.max(0.2, host.tune.power), 0.25, 2.2);
  const launchAtHead = (id: string) => { const hd = host.headOf(id); host.onThrow(); launchTo(hd.x, hd.y, hd.z, throwPower()); };
  /** Let go without a throw: it drops on the felt under the pointer, else off the table along its ray. */
  const launchAtSpot = (px: number, py: number, w: number, h: number) => {
    const o = host.camera.position;
    v1.set((px / w) * 2 - 1, -(py / h) * 2 + 1, 0.5).unproject(host.camera).sub(o).normalize();
    const k = v1.y < -0.01 ? (NUT_R - o.y) / v1.y : -1, fx = o.x + v1.x * k, fz = o.z + v1.z * k;
    if (k > 0 && (fx / TABLE_RX) ** 2 + (fz / TABLE_RZ) ** 2 <= 1) launchTo(fx, NUT_R, fz, 0.25);
    else launchTo(o.x + v1.x * 3.2, Math.max(0.08, o.y + v1.y * 3.2), o.z + v1.z * 3.2, 0.25);
  };

  const launchFlick = (px: number, py: number, vxPx: number, vyPx: number, w: number, h: number) => {
    const spd = Math.hypot(vxPx, vyPx), ux = vxPx / spd, uy = vyPx / spd;
    const assist = clamp(host.tune.assist, 0, 1);
    const reach = assist > 0 ? (18 + assist * 195) * (Math.min(w, h) / 720) : 0;
    let bestId = '', bestPerp = reach, btx = 0, bty = 0, btz = 0;
    if (reach > 0) {
      for (const id of host.rivals()) {
        const hd = host.headOf(id), [hx, hy, vis] = projectPx(hd.x, hd.y, hd.z, w, h);
        if (!vis) continue;
        const dx = hx - px, dy = hy - py, along = dx * ux + dy * uy, perp = Math.abs(dx * uy - dy * ux);
        if (along > 15 && perp <= bestPerp) { bestPerp = perp; bestId = id; btx = hd.x; bty = hd.y; btz = hd.z; }
      }
    }
    let tx: number, ty: number, tz: number;
    if (bestId) {
      const err = (1 - assist) * 0.22;
      tx = btx + (Math.random() - 0.5) * 2 * err; ty = bty + (Math.random() - 0.5) * 1.4 * err; tz = btz + (Math.random() - 0.5) * 0.8 * err;
    } else {
      const span = Math.min(w, h), lead = clamp(spd * 0.24 * Math.max(0.4, host.tune.power), span * 0.14, span * 0.62);
      const lx = clamp(px + ux * lead, w * 0.04, w * 0.96), ly = clamp(py + uy * lead, h * 0.04, h * 0.96);
      v1.set((lx / w) * 2 - 1, -(ly / h) * 2 + 1, 0.5).unproject(host.camera).sub(host.camera.position).normalize();
      v0.copy(host.camera.position).addScaledVector(v1, HOLD_DIST + 2.0);
      tx = v0.x; ty = Math.max(0.08, v0.y); tz = v0.z;
    }
    host.onThrow();
    launchTo(tx, ty, tz, clamp((spd / 1200) * Math.max(0.2, host.tune.power), 0.25, 2.2));
  };

  const onDown = (ev: PointerEvent) => {
    if (ev.button !== 0 || heldId >= 0) return;
    const r = host.el.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
    const nut = looseUnder(px, py, r.width, r.height);
    if (!nut && !nearBowl(px, py, r.width, r.height)) return;
    ev.stopImmediatePropagation(); ev.preventDefault();
    try { host.el.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    heldId = ev.pointerId; ptrX = downX = px; ptrY = downY = py; pop = host.reduced ? 1 : 0; ret.on = false; retMesh.visible = false;
    fromBowl = !nut; loose = null; topNut.visible = !fromBowl;
    if (nut) { grab.set(nut.x, nut.y, nut.z); root.remove(nut.mesh); live.splice(live.indexOf(nut), 1); }
    else grab.set(BOWL.x + topNut.position.x, BOWL.y + topNut.position.y, BOWL.z + topNut.position.z);
    host.onPick();
    hist.length = 0; hist.push({ x: px, y: py, t: performance.now() });
    placeHeld(); heldMesh.visible = true; setCursor('grabbing');
  };
  const onMove = (ev: PointerEvent) => {
    const r = host.el.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
    if (heldId >= 0) {
      if (ev.pointerId !== heldId) return;
      ev.stopImmediatePropagation(); ptrX = px; ptrY = py;
      const now = performance.now(); hist.push({ x: px, y: py, t: now });
      while (hist.length > 2 && now - hist[0]!.t > HIST_MS) hist.shift();
      aim = headUnder(px, py, r.width, r.height); placeHeld(); return;
    }
    if (ev.buttons !== 0) return;
    const nut = looseUnder(px, py, r.width, r.height), hit = !nut && nearBowl(px, py, r.width, r.height);
    if (nut && nut !== loose && !host.reduced && !nut.home) { nut.rest = false; nut.vy = 0.45; nut.wy = 5; } // it rocks once: it can be picked up
    if (hit !== hovered || !!nut !== !!loose) setCursor(hit || nut ? 'grab' : '');
    hovered = hit; loose = nut;
  };
  const onUp = (ev: PointerEvent) => {
    if (heldId < 0 || ev.pointerId !== heldId) return;
    ev.stopImmediatePropagation();
    const r = host.el.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top, now = performance.now();
    hist.push({ x: px, y: py, t: now });
    const [vx, vy] = flick(now);
    hovered = nearBowl(px, py, r.width, r.height);
    const id = heldId, tap = Math.hypot(px - downX, py - downY) < 10, slow = Math.hypot(vx, vy) < MIN_FLICK;
    const under = headUnder(px, py, r.width, r.height);
    if (slow && !under && (tap || hovered)) { putBack(true); return; } // it jumps out of the bowl: there is more to do with it
    heldId = -1; hist.length = 0; aim = ''; heldMesh.visible = false; setCursor(hovered ? 'grab' : ''); dropCapture(id);
    if (!slow) launchFlick(px, py, vx, vy, r.width, r.height);
    else if (under) launchAtHead(under);
    else launchAtSpot(px, py, r.width, r.height);
  };
  const onCancel = (ev: PointerEvent) => { if (heldId >= 0 && ev.pointerId === heldId) putBack(); };
  const onLeave = () => { if (heldId < 0 && (hovered || loose)) { hovered = false; loose = null; setCursor(''); } };
  const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && heldId >= 0) putBack(); };

  const opts: AddEventListenerOptions = { capture: true, signal: host.signal };
  const listeners: [EventTarget, string, EventListener][] = [
    [host.el, 'pointerdown', onDown as EventListener], [host.el, 'pointermove', onMove as EventListener],
    [host.el, 'pointerup', onUp as EventListener], [host.el, 'pointercancel', onCancel as EventListener],
    [host.el, 'lostpointercapture', onCancel as EventListener], [host.el, 'pointerleave', onLeave as EventListener],
    [window, 'keydown', onKey as EventListener],
  ];
  for (const [t, k, fn] of listeners) t.addEventListener(k, fn, opts);

  const settle = (n: Nut, h: number, bounce: number, fric: number, drag: number) => {
    const imp = -n.vy;
    if (host.reduced) { n.vx = n.vy = n.vz = 0; n.rx = n.rz = 0; n.rest = true; return; }
    if (imp * bounce >= 0.22) {
      n.vy = imp * bounce; n.vx *= fric; n.vz *= fric; n.wx *= 0.5; n.wy *= 0.5; n.wz *= 0.5; return;
    }
    n.vy = 0; const d = Math.exp(-h * drag), k = Math.min(1, h * 16);
    n.vx *= d; n.vz *= d; n.wx *= d; n.wy *= d; n.wz *= d;
    n.rx += (flat(n.rx) - n.rx) * k; n.rz += (flat(n.rz) - n.rz) * k;
    if (n.vx * n.vx + n.vz * n.vz < 0.002) { n.vx = n.vz = n.wx = n.wy = n.wz = 0; n.rx = flat(n.rx); n.rz = flat(n.rz); n.rest = true; }
  };

  const stepNut = (n: Nut, h: number, g: number, ex: number, ey: number, ez: number) => {
    if (n.rest || n.home) return;
    if (n.stop > 0) { n.stop -= h; return; }
    if (n.sq >= 0) n.sq += h;
    n.age += h; const prevY = n.y;
    n.vy -= g * h; n.x += n.vx * h; n.y += n.vy * h; n.z += n.vz * h;
    if (!host.reduced) { n.rx += n.wx * h; n.ry += n.wy * h; n.rz += n.wz * h; }
    if (n.kind === 'back') {
      if (!n.hit && (n.x - ex) ** 2 + (n.y - ey) ** 2 + (n.z - ez) ** 2 <= 0.35 * 0.35) {
        n.hit = true; host.onHero(n.from); n.vx *= 0.2; n.vz *= 0.12; n.vy = -2.4;
      } else if ((n.hit && (n.y < FLOOR_Y - 0.5 || n.age > 1.4)) || n.age > 1.8) { n.rest = true; if (n.shrink < 0) n.shrink = 0; }
      return;
    }
    if (!n.hit) {
      for (let i = 0; i < heads.length; i++) {
        const hd = heads[i]!;
        if (n.from === hd.id && n.kind === 'rival') continue; // it just left that hand
        const dx = n.x - hd.x, dy = n.y - hd.y, dz = n.z - hd.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= HEAD_R * HEAD_R) {
          if (n.kind === 'snack') {
            if (n.age < 0.2) continue;
            const miss = !!n.miss; n.hit = true; host.onSnack(hd.id, miss);
            if (!miss) { n.rest = true; n.shrink = 0.001; break; }
          } else { n.hit = true; host.onHit(hd.id, clamp((Math.hypot(n.vx, n.vy, n.vz) - 1.5) / 10, 0.1, 1), n.from); }
          if (host.reduced) { n.vx *= 0.15; n.vz *= 0.15; n.vy = -0.5; }
          else {
            const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d, nz = dz / d, vn = n.vx * nx + n.vy * ny + n.vz * nz;
            n.x = hd.x + nx * (HEAD_R + 0.005); n.y = hd.y + ny * (HEAD_R + 0.005); n.z = hd.z + nz * (HEAD_R + 0.005);
            if (vn < 0) {
              n.vx = (n.vx - vn * nx) * 0.45 - vn * nx * 0.28; n.vy = (n.vy - vn * ny) * 0.45 - vn * ny * 0.28 + 0.25;
              n.vz = (n.vz - vn * nz) * 0.45 - vn * nz * 0.28;
            }
            n.wx *= 0.6; n.wz *= 0.6;
            n.nx = nx; n.ny = ny; n.nz = nz; n.sq = 0; n.stop = STOP_S * host.tune.juice;
          }
          break;
        }
      }
    }
    if ((n.x / TABLE_RX) ** 2 + (n.z / TABLE_RZ) ** 2 <= 1 && prevY >= NUT_R - 0.04 && n.y <= NUT_R) {
      n.y = NUT_R; if (-n.vy > 0.35) host.onKnock(clamp((-n.vy - 0.35) / 6, 0.08, 1), n.x);
      settle(n, h, 0.35, 0.64, 9); return;
    }
    if (n.y <= FLOOR_Y + NUT_R) { n.y = FLOOR_Y + NUT_R; settle(n, h, 0.28, 0.6, 10); }
  };

  return {
    step(now: number, rawDt: number) {
      const dt = clamp(rawDt, 0.0001, 0.05), liftT = hovered && heldId < 0 && !ret.on ? 1 : 0;
      hoverLift = host.reduced ? liftT : hoverLift + (liftT - hoverLift) * (1 - Math.exp(-dt * 14));
      if (refill < 1) { refill = host.reduced ? 1 : Math.min(1, refill + dt / 0.18); topNut.scale.setScalar(0.9 + 0.1 * refill); }
      topNut.position.y = TOP_Y + hoverLift * (0.024 + (host.reduced ? 0 : Math.sin(now * 0.006) * 0.002));
      if (pop < 1) { pop = host.reduced ? 1 : Math.min(1, pop + dt / 0.12); }
      heldMesh.scale.setScalar(0.9 + 0.1 * pop);
      swing(dt);
      if (heldId >= 0) placeHeld();
      const ids = host.rivals(); heads.length = ids.length;
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i]!, p = host.headOf(id), e = (heads[i] ??= { id, x: 0, y: 0, z: 0 });
        e.id = id; e.x = p.x; e.y = p.y; e.z = p.z;
      }
      const eye = host.headOf('hero'), g = Math.max(0.5, host.tune.gravity);
      const sub = Math.max(1, Math.ceil(dt / MAX_SUB)), h = dt / sub;
      for (let s = 0; s < sub; s++) {
        if (ret.on) {
          ret.t += h;
          const tx = BOWL.x + 0.004, ty = BOWL.y + TOP_Y, tz = BOWL.z + 0.006;
          ret.vx += ((tx - ret.x) * 480 - ret.vx * 38) * h; ret.vy += ((ty - ret.y) * 480 - ret.vy * 38) * h;
          ret.vz += ((tz - ret.z) * 480 - ret.vz * 38) * h;
          ret.x += ret.vx * h; ret.y += ret.vy * h; ret.z += ret.vz * h;
          if (((tx - ret.x) ** 2 + (ty - ret.y) ** 2 + (tz - ret.z) ** 2 < 1e-4 && ret.vx ** 2 + ret.vy ** 2 + ret.vz ** 2 < 0.01) || ret.t > 0.75) {
            ret.on = false; retMesh.visible = false; topNut.visible = true;
          }
        }
        for (let i = 0; i < live.length; i++) stepNut(live[i]!, h, g, eye.x, eye.y, eye.z);
      }
      if (ret.on) retMesh.position.set(ret.x, ret.y, ret.z);
      for (let i = live.length - 1; i >= 0; i--) {
        const n = live[i]!;
        if (n.home) {
          if (n.home === 1) {
            n.ht -= dt;
            if (n.ht <= 0) {
              n.home = 2; n.ht = 0; n.hrx0 = n.rx; n.hrz0 = n.rz;
              if (loose === n) { loose = null; if (heldId < 0 && !hovered) setCursor(''); }
            }
          } else if (n.home === 2) {
            n.ht += dt;
            const u = Math.min(1, n.ht / ROCK_S), w = Math.sin(u * Math.PI * 2) * 0.35;
            n.rx = n.hrx0 + w; n.rz = n.hrz0 - w * 0.7;
            n.y = n.hy0 + Math.sin(u * Math.PI) * 0.012;
            if (n.ht >= ROCK_S) {
              n.home = 3; n.ht = 0; n.rest = false; n.y = n.hy0;
              n.wx = (6 + rnd() * 5) * (rnd() < 0.5 ? 1 : -1);
              n.wy = (rnd() - 0.5) * 8;
              n.wz = (4 + rnd() * 5) * (rnd() < 0.5 ? 1 : -1);
            }
          } else {
            n.ht += dt;
            const u = Math.min(1, n.ht / n.hdur);
            n.x = n.hx0 + (n.hx1 - n.hx0) * u;
            n.z = n.hz0 + (n.hz1 - n.hz0) * u;
            n.y = n.hy0 + (n.hy1 - n.hy0) * u + 4 * n.harc * u * (1 - u);
            n.rx += n.wx * dt; n.ry += n.wy * dt; n.rz += n.wz * dt;
            if (u >= 1) {
              host.onKnock(0.12 + rnd() * 0.08, BOWL.x);
              root.remove(n.mesh); live.splice(i, 1); continue;
            }
          }
          drawNut(n, 1);
          continue;
        }
        if (n.shrink >= 0) {
          n.shrink -= dt;
          if (n.shrink <= 0) { root.remove(n.mesh); live.splice(i, 1); continue; }
        }
        drawNut(n, n.shrink >= 0 ? n.shrink / SHRINK_S : 1);
      }
    },
    throwBack(id: string) {
      const hd = host.headOf(id), eye = host.headOf('hero');
      v0.set(eye.x - hd.x, eye.y - hd.y, eye.z - hd.z).normalize();
      spawnArc(hd.x + v0.x * 0.18, hd.y - 0.14, hd.z + v0.z * 0.18, eye.x, eye.y, eye.z, 0.65, 'back', id);
    },
    flickAt(from: string, to: string) {
      const a = host.headOf(from), b = host.headOf(to), d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      spawnArc(a.x + ((b.x - a.x) / d) * 0.2, a.y - 0.12, a.z + ((b.z - a.z) / d) * 0.2, b.x, b.y + 0.03, b.z, clamp(d / 3.2, 0.35, 0.8), 'rival', from);
    },
    snack(id: string) {
      const a = host.headOf(id), d = Math.hypot(a.x, a.z) || 1;
      spawnArc(a.x - (a.x / d) * 0.2, a.y - 0.16, a.z - (a.z / d) * 0.2, a.x, a.y, a.z, 0.62, 'snack', id);
      const n = live[live.length - 1]!; n.miss = Math.random() < 0.3;
    },
    holding() { return heldId >= 0; },
    over() { return heldId >= 0 || hovered || !!loose; },
    hud() {
      return heldId >= 0 ? { aim, at: heldPos.copy(heldMesh.position) } : null;
    },
    throwAt(id: string, power = 0.8) {
      const hd = host.headOf(id), sx = BOWL.x, sy = BOWL.y + 0.12, sz = BOWL.z;
      const dist = Math.hypot(hd.x - sx, hd.y - sy, hd.z - sz), eff = clamp(power * Math.max(0.2, host.tune.power), 0.25, 2.2);
      spawnArc(sx, sy, sz, hd.x, hd.y, hd.z, clamp(dist / (4.2 + eff * 4.5), 0.22, 0.95), 'player', '');
      refillBowl(); host.onThrow();
    },
    active: () => heldId >= 0 || ret.on || live.some((n) => !n.rest || n.home > 0),
    litter() {
      let n = 0;
      for (let i = 0; i < live.length; i++) {
        const x = live[i]!;
        if (x.rest && x.shrink < 0 && !x.home) n++;
      }
      return n;
    },
    tidy() {
      let count = 0;
      if (host.reduced) {
        for (let i = live.length - 1; i >= 0; i--) {
          const n = live[i]!;
          if (!n.rest || n.shrink >= 0 || n.home) continue;
          if (loose === n) { loose = null; if (heldId < 0 && !hovered) setCursor(''); }
          root.remove(n.mesh); live.splice(i, 1); count++;
        }
        return count;
      }
      tidyBuf.length = 0;
      for (let i = 0; i < live.length; i++) {
        const n = live[i]!;
        if (!n.rest || n.shrink >= 0 || n.home) continue;
        count++;
        if (n.y >= 0 && (n.x / TABLE_RX) ** 2 + (n.z / TABLE_RZ) ** 2 <= 1) tidyBuf.push(n);
        else n.shrink = SHRINK_S;
      }
      tidyBuf.sort((a, b) =>
        ((a.x - BOWL.x) ** 2 + (a.z - BOWL.z) ** 2) - ((b.x - BOWL.x) ** 2 + (b.z - BOWL.z) ** 2),
      );
      for (let i = 0; i < tidyBuf.length; i++) {
        const n = tidyBuf[i]!;
        const d = Math.hypot(n.x - BOWL.x, n.z - BOWL.z);
        const ang = rnd() * Math.PI * 2, rad = rnd() * bowlR * 0.35;
        n.hx0 = n.x; n.hy0 = n.y; n.hz0 = n.z;
        n.hx1 = BOWL.x + Math.cos(ang) * rad;
        n.hy1 = BOWL.y + TOP_Y - 0.01;
        n.hz1 = BOWL.z + Math.sin(ang) * rad;
        n.hdur = clamp(0.32 + (d / 3.2) * 0.16, 0.32, 0.48);
        n.harc = clamp(0.11 + d * 0.055, 0.11, 0.28);
        n.hrx0 = n.rx; n.hrz0 = n.rz;
        if (i === 0) {
          n.home = 2; n.ht = 0;
          if (loose === n) { loose = null; if (heldId < 0 && !hovered) setCursor(''); }
        } else {
          n.home = 1; n.ht = i * STAGGER_S;
        }
      }
      tidyBuf.length = 0;
      return count;
    },
    dispose() {
      for (const [t, k, fn] of listeners) t.removeEventListener(k, fn, true);
      setCursor(''); host.scene.remove(root); live.length = 0;
      clayMat.dispose(); // the geometries stay in the shared model bank
    },
  };
}
