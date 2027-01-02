/* PROTOTYPE (branch proto/animals): throwaway code, in memory only.
   Anger you can read without a word: tension (the head reddens and trembles) → pressure (clay steam) →
   wind-up → outburst → sigh. Each animal has its own outburst. It is fed by the heat number only, which
   comes from what the player did to it, so it says nothing about hidden cards. */
import * as THREE from 'three';
import type { RivalFigure } from '../drill3d/scene/figures/rivalRig';

type Style = 'kettle' | 'howl' | 'puff' | 'thump' | 'stone' | 'spin' | 'slam' | 'cold' | 'shake';
const STYLE: Record<string, Style> = {
  nong: 'kettle',
  soi: 'howl',
  ca: 'puff',
  tho: 'thump',
  da: 'stone',
  dien: 'spin',
  'dai-gia': 'slam',
  cao: 'cold',
  bay: 'shake',
};
/** ms: wind-up, outburst, sigh */
const TIMES: Record<Style, readonly [number, number, number]> = {
  kettle: [520, 1150, 700],
  howl: [380, 1250, 600],
  puff: [620, 800, 900],
  thump: [220, 1050, 500],
  stone: [1100, 260, 900],
  spin: [320, 1000, 700],
  slam: [460, 520, 700],
  cold: [900, 420, 600],
  shake: [260, 900, 600],
};
const COUNT = 90;

export interface RageHost {
  readonly scene: THREE.Scene;
  readonly reduced: boolean;
  rivals(): readonly string[];
  fig(id: string): RivalFigure | null | undefined;
  headOf(id: string): THREE.Vector3;
  /** both fists meet the wood: force 0..1 */
  onSlam(id: string, force: number): void;
  hiss(id: string, ms: number, vol: number, whistle: boolean): void;
}

interface Burst {
  t0: number;
  style: Style;
  /** what has already happened in it: one slam, one hiss, ... */
  done: number;
  end: () => void;
  /** reduced motion: the pose it started from */
  rest?: { head: THREE.Object3D; h: THREE.Euler; s: THREE.Euler; y: number };
}
interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  heavy: boolean;
}
interface Skin {
  meshes: { mesh: THREE.Mesh; was: THREE.Material | THREE.Material[] }[];
  mat: THREE.MeshStandardMaterial;
  base: THREE.Color;
  head: THREE.Object3D;
}

const out = (x: number) => 1 - (1 - x) ** 3,
  sat = (x: number) => Math.max(0, Math.min(1, x)),
  smooth = (a: number, b: number, x: number) => {
    const u = sat((x - a) / (b - a));
    return u * u * (3 - 2 * u);
  };

export function makeRage(h: RageHost) {
  const bursts = new Map<string, Burst>(),
    skins = new Map<string, Skin>(),
    red = new Map<string, number>(),
    nextPuff = new Map<string, number>(),
    HOT = new THREE.Color(1, 0.34, 0.24),
    q = new THREE.Quaternion(),
    v = new THREE.Vector3(),
    s = new THREE.Vector3(),
    m4 = new THREE.Matrix4(),
    side = new THREE.Vector3();

  // ── steam: small balls of clay, not smoke sprites ──
  const geo = new THREE.IcosahedronGeometry(1, 2),
    steamMat = new THREE.MeshStandardMaterial({ color: 0xf6ebdd, roughness: 0.95 }),
    steam = new THREE.InstancedMesh(geo, steamMat, COUNT);
  steam.frustumCulled = false;
  steam.count = 0;
  steam.name = 'ProtoSteam';
  h.scene.add(steam);
  const puffs: Puff[] = [];
  const puff = (p: THREE.Vector3, dir: THREE.Vector3, speed: number, size: number, heavy = false) => {
    if (puffs.length >= COUNT) puffs.shift();
    const j = () => (Math.random() - 0.5) * speed * 0.35;
    puffs.push({
      x: p.x,
      y: p.y,
      z: p.z,
      vx: dir.x * speed + j(),
      vy: dir.y * speed + j() * 0.5,
      vz: dir.z * speed + j(),
      age: 0,
      life: heavy ? 0.7 : 0.75 + Math.random() * 0.5,
      size: size * (0.75 + Math.random() * 0.5),
      heavy,
    });
  };
  /** out of both sides of the head; a kettle lets it out of the top */
  const blowSteam = (id: string, speed: number, size: number) => {
    const j = h.fig(id)?.joints;
    if (!j) return;
    j.head.getWorldQuaternion(q);
    const c = h.headOf(id);
    if (id === 'nong') {
      side.set((Math.random() - 0.5) * 0.3, 1, 0).applyQuaternion(q);
      v.set(0, 0.24, 0).applyQuaternion(q).add(c);
      puff(v, side, speed, size);
      return;
    }
    for (const k of [-1, 1]) {
      side.set(k, 0.45, 0).applyQuaternion(q);
      v.set(k * 0.2, 0.04, 0).applyQuaternion(q).add(c);
      puff(v, side, speed, size);
    }
  };

  // ── a red face: the head's own material, copied once and only while it is needed ──
  const skin = (id: string) => {
    const j = h.fig(id)?.joints;
    if (!j) return null;
    let k = skins.get(id);
    if (k && k.head === j.head) return k;
    if (k) unskin(id);
    let main: THREE.Mesh | null = null;
    j.head.traverse((o) => {
      if (!main && (o as THREE.Mesh).isMesh && /^Head/.test(o.name)) main = o as THREE.Mesh;
    });
    const mesh = main as THREE.Mesh | null;
    if (!mesh || Array.isArray(mesh.material)) return null;
    const was = mesh.material as THREE.MeshStandardMaterial,
      mat = was.clone();
    // clone() leaves these two behind; with them the copy uses the same compiled shader, so no hitch
    mat.onBeforeCompile = was.onBeforeCompile;
    mat.customProgramCacheKey = was.customProgramCacheKey;
    k = { meshes: [], mat, base: was.color.clone(), head: j.head };
    j.head.traverse((o) => {
      const x = o as THREE.Mesh;
      if (x.isMesh && x.material === was) {
        k!.meshes.push({ mesh: x, was });
        x.material = mat;
      }
    });
    skins.set(id, k);
    return k;
  };
  const unskin = (id: string) => {
    const k = skins.get(id);
    if (!k) return;
    for (const { mesh, was } of k.meshes) if (mesh.material === k.mat) mesh.material = was;
    k.mat.dispose();
    k.head.scale.set(1, 1, 1);
    skins.delete(id);
  };

  /** fists on the table: up in the wind-up, down at `u` = 1 */
  const fists = (id: string, up: number, weight: number) => {
    const f = h.fig(id);
    if (!f) return;
    const c = h.headOf(id),
      r = Math.hypot(c.x, c.z) || 1,
      ix = -c.x / r,
      iz = -c.z / r; // towards the middle of the table
    const at = (k: number) =>
      new THREE.Vector3(c.x + ix * 0.42 - iz * 0.2 * k, 0.05 + up * 0.5, c.z + iz * 0.42 + ix * 0.2 * k);
    f.setPoseTarget({
      reachL: { target: at(-1), weight, palm: 'down' },
      reachR: { target: at(1), weight, palm: 'down' },
    });
  };
  const letGo = (id: string) => h.fig(id)?.setPoseTarget({ reachL: null, reachR: null });

  const blow = (id: string, end: () => void = () => {}) => {
    if (bursts.has(id)) return false;
    bursts.set(id, { t0: performance.now(), style: STYLE[id] ?? 'slam', done: 0, end });
    return true;
  };
  const once = (b: Burst, bit: number) => {
    if (b.done & bit) return false;
    b.done |= bit;
    return true;
  };

  /** adds the outburst of this frame on top of the pose; returns how red it must be at least */
  const act = (id: string, b: Burst, now: number) => {
    const j = h.fig(id)?.joints,
      [A, B, C] = TIMES[b.style],
      t = now - b.t0;
    if (h.reduced && j) {
      // nothing poses the figure again in reduced motion, so what is added below would pile up frame after frame
      if (b.rest?.head !== j.head)
        b.rest = { head: j.head, h: j.head.rotation.clone(), s: j.spine.rotation.clone(), y: j.hips.position.y };
      j.head.rotation.copy(b.rest.h);
      j.spine.rotation.copy(b.rest.s);
      j.hips.position.y = b.rest.y;
    }
    if (!j || t > A + B + C) {
      letGo(id);
      j?.head.scale.set(1, 1, 1);
      bursts.delete(id);
      return 0;
    }
    const a = out(sat(t / A)), // wind-up
      k = sat((t - A) / B), // outburst
      w = 1 - smooth(0, 1, (t - A - B) / C), // everything leaves with the sigh
      on = t >= A && k < 1,
      gentle = h.reduced ? 0.25 : 1,
      shiver = Math.sin(now * 0.075) * gentle;
    if (t >= A + B && once(b, 64)) {
      blowSteam(id, 0.35, 0.05); // the sigh
      letGo(id);
      b.end();
    }
    const head = j.head,
      spine = j.spine;
    const squash = (y: number) => head.scale.set(1 / Math.sqrt(y), y, 1 / Math.sqrt(y));
    const hit = (force: number, bit: number) => {
      if (once(b, bit)) h.onSlam(id, force);
    };
    switch (b.style) {
      case 'kettle': {
        // the pressure rises, the lid rattles, then it whistles
        squash(1 - 0.16 * a * (1 - out(sat(k * 6))) * gentle + 0.1 * (on ? 1 : 0) * w * gentle);
        head.rotation.z += shiver * (0.03 + 0.07 * (on ? 1 : a)) * w;
        head.position.y = 0.06 + (on ? Math.abs(Math.sin(now * 0.045)) * 0.025 * gentle : 0); // nothing else writes it
        if (on) {
          if (once(b, 1)) h.hiss(id, B, 0.5, true);
          if ((b.done >> 8) * 45 < t - A) {
            b.done += 256;
            blowSteam(id, 1.5, 0.065);
          }
        }
        break;
      }
      case 'howl': {
        spine.rotation.x += (0.12 * a - 0.34 * out(sat(k * 4))) * w * gentle;
        head.rotation.x += (0.3 * a - 1.05 * out(sat(k * 4))) * w * gentle;
        head.rotation.z += (on ? shiver * 0.03 : 0) * w;
        if (k > 0.86) hit(0.6, 1);
        if (k > 0.55) fists(id, 1 - sat((k - 0.76) / 0.1), 1);
        break;
      }
      case 'puff': {
        // a fish: takes a big breath, holds it, and lets it all go
        const full = a * (1 - out(sat(k * 1.4)));
        head.scale.setScalar(1 + 0.5 * full * (h.reduced ? 0.4 : 1));
        head.rotation.z += (on ? Math.sin(k * 26) * 0.3 * (1 - k) : shiver * 0.02 * a) * gentle * w;
        if (on) {
          if (once(b, 1)) h.hiss(id, B * 0.8, 0.45, false);
          if ((b.done >> 8) * 60 < t - A && k < 0.7) {
            b.done += 256;
            blowSteam(id, 1.2, 0.05);
          }
        }
        break;
      }
      case 'thump': {
        // a rabbit thumps: five quick ones, hopping on its chair
        const n = k * 5,
          up = Math.abs(Math.sin(n * Math.PI));
        if (on || k === 1) {
          j.hips.position.y += up * 0.07 * w * gentle;
          squash(1 + (up - 0.5) * 0.12 * w * gentle);
          const beat = Math.floor(n);
          if (beat > 0 && beat <= 5) hit(0.22, 1 << (beat - 1));
        } else squash(1 - 0.12 * a * gentle);
        break;
      }
      case 'stone': {
        // nothing... nothing... then one
        spine.rotation.x -= 0.1 * a * (1 - out(k)) * gentle;
        spine.rotation.x += 0.2 * out(k) * w * gentle;
        fists(id, 0.9 * a * (1 - sat(k * 3)), 0.6 + 0.4 * a);
        if (k > 0.33) hit(1, 1);
        break;
      }
      case 'spin': {
        // it finds it all very funny
        head.rotation.y += (-0.5 * a * (1 - sat(k * 4)) + out(k) * Math.PI * 4) * (h.reduced ? 0 : 1);
        head.rotation.z += Math.sin(now * 0.02) * 0.16 * w * gentle;
        j.hips.position.y += Math.abs(Math.sin(now * 0.016)) * 0.04 * w * gentle;
        break;
      }
      case 'slam': {
        spine.rotation.x += (-0.16 * a * (1 - sat(k * 3)) + 0.24 * out(sat(k * 3))) * w * gentle;
        fists(id, a * (1 - sat(k * 3.2)), 1);
        if (k > 0.31) hit(0.9, 1);
        break;
      }
      case 'cold': {
        // leans in slowly, says nothing, one short knock
        spine.rotation.x += 0.22 * smooth(0, 1, t / A) * w * gentle;
        head.rotation.z += 0.14 * a * w * gentle;
        fists(id, 0.28 * a * (1 - sat(k * 3)), 0.9);
        if (k > 0.33) hit(0.4, 1);
        break;
      }
      case 'shake': {
        head.rotation.y += Math.sin(k * 6 * Math.PI) * 0.6 * (1 - k * 0.6) * w * gentle;
        head.rotation.x += 0.14 * a * w * gentle;
        if (k > 0.9) hit(0.45, 1);
        break;
      }
    }
    return Math.max(a * 0.9, 0) * w;
  };

  return {
    blow,
    busy: (id: string) => bursts.has(id),
    /** after the pose of this frame */
    step(now: number, dt: number, heatOf: (id: string) => number) {
      const here = h.rivals();
      for (const id of [...skins.keys()])
        if (!here.includes(id)) {
          // it left the table
          unskin(id);
          bursts.delete(id);
          red.delete(id);
        }
      for (const id of here) {
        const heat = heatOf(id),
          b = bursts.get(id),
          least = b ? act(id, b, now) : 0,
          want = Math.max(smooth(0.42, 1, heat), least),
          is = (red.get(id) ?? 0) + (want - (red.get(id) ?? 0)) * (1 - Math.exp(-dt * (want ? 7 : 3)));
        red.set(id, is);
        if (is > 0.02) {
          const k = skin(id);
          if (k) {
            k.mat.color.copy(k.base).lerp(HOT, is * 0.62);
            k.mat.emissive.setRGB(0.5 * is, 0.03 * is, 0).multiplyScalar(0.42);
          }
        } else if (skins.has(id) && !b) unskin(id);
        const j = h.fig(id)?.joints;
        // pressure: a tremble that grows, and a puff now and then
        if (j && !b && heat > 0.62 && !h.reduced) {
          const p = smooth(0.62, 1, heat);
          j.head.rotation.z += Math.sin(now * 0.068 + id.length) * 0.032 * p;
          j.head.rotation.y += Math.sin(now * 0.083) * 0.02 * p;
        }
        if (!b && heat > 0.7 && now > (nextPuff.get(id) ?? 0)) {
          nextPuff.set(id, now + 1500 - 1100 * smooth(0.7, 1, heat));
          for (let i = 0; i < 3; i++) blowSteam(id, 0.7 + i * 0.25, 0.034);
          h.hiss(id, 220, 0.12, false);
        }
      }
      let n = 0;
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i]!;
        p.age += dt;
        if (p.age >= p.life) {
          puffs.splice(i, 1);
          continue;
        }
        const drag = Math.exp(-dt * (p.heavy ? 0.6 : 3.2));
        p.vx *= drag;
        p.vz *= drag;
        p.vy = p.vy * drag + (p.heavy ? -5 : 0.75) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const u = p.age / p.life,
          r = p.size * (0.45 + 0.55 * out(sat(u * 3))) * (1 - smooth(0.6, 1, u) * 0.92);
        m4.compose(v.set(p.x, p.y, p.z), q.identity(), s.setScalar(r));
        steam.setMatrixAt(n++, m4);
      }
      steam.count = n;
      steam.visible = n > 0;
      if (n) steam.instanceMatrix.needsUpdate = true;
    },
    /** crumbs of clay knocked off the table */
    crumbs(p: THREE.Vector3, force: number) {
      for (let i = 0; i < 5 + force * 6; i++) {
        const a = Math.random() * Math.PI * 2;
        puff(p, side.set(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6), 0.9 + force * 0.8, 0.012, true);
      }
    },
    calm() {
      for (const [id, b] of bursts) {
        letGo(id);
        h.fig(id)?.joints.head.scale.set(1, 1, 1);
        b.done |= 64;
      }
      bursts.clear();
    },
    dispose() {
      for (const id of [...skins.keys()]) unskin(id);
      h.scene.remove(steam);
      geo.dispose();
      steamMat.dispose();
      steam.dispose();
    },
  };
}
