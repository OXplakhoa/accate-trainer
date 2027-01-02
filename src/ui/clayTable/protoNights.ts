/* PROTOTYPE (branch proto/animals): throwaway code.
   Strange nights: the same room and the same poker, but the evening goes odd for a hand or two.
   Nothing here touches the cards or the money. */
import * as THREE from 'three';

export type Night = '' | 'cup-dien' | 'suong' | 'bay' | 'trang-mau';
export const NIGHTS: readonly [Exclude<Night, ''>, string][] = [
  ['cup-dien', 'Cúp điện'],
  ['suong', 'Sương tràn vào'],
  ['bay', 'Nhẹ như trên mặt trăng'],
  ['trang-mau', 'Trăng máu'],
];
interface Look {
  /** the room's lights, the light from all around, exposure */
  light: number;
  env: number;
  exposure: number;
  tint: THREE.Color;
  /** 0 leaves the room's own fog, 1 is this one */
  fog: number;
  near: number;
  far: number;
  air: THREE.Color;
  candle: number;
}
const C = (x: number) => new THREE.Color(x);
const LOOKS: Record<Night, Look> = {
  '': { light: 1, env: 1, exposure: 1, tint: C(0xffffff), fog: 0, near: 6, far: 20, air: C(0x000000), candle: 0 },
  'cup-dien': { light: 0.05, env: 0.16, exposure: 1.05, tint: C(0x8fa8ff), fog: 0.9, near: 4, far: 11, air: C(0x05060c), candle: 1 },
  suong: { light: 0.6, env: 1, exposure: 1, tint: C(0xcfe0f2), fog: 1, near: 2.2, far: 7.5, air: C(0x7f8f9e), candle: 0 },
  bay: { light: 0.62, env: 0.8, exposure: 1.05, tint: C(0x9fb4ff), fog: 0.6, near: 5, far: 16, air: C(0x101a3c), candle: 0 },
  'trang-mau': { light: 0.6, env: 0.6, exposure: 1.05, tint: C(0xff9478), fog: 0.8, near: 4, far: 13, air: C(0x2a0805), candle: 0 },
};

/** Someone else also writes these values (a room change, a lamp that flickers). It remembers what it wrote
    itself, so anything different is a new original, and the effect never piles up on itself. */
class Knob {
  private base = 0;
  private wrote = NaN;
  set(now: number, f: (base: number) => number) {
    if (now !== this.wrote) this.base = now;
    return (this.wrote = f(this.base));
  }
  original(now: number) {
    return now === this.wrote ? this.base : now;
  }
}

export function makeNights(h: {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer | null;
  reduced: boolean;
  onStart(n: Exclude<Night, ''>): void;
  onEnd(n: Night): void;
}) {
  let kind: Night = '',
    /** 0 the normal evening, 1 the strange one */
    k = 0,
    shown: Night = '',
    scan = 0,
    blink = 0;
  const lights = new Map<THREE.Light, { i: Knob; c: THREE.Color }>(),
    glows = new Map<THREE.MeshStandardMaterial, Knob>(),
    env = new Knob(),
    expo = new Knob(),
    fog = { near: new Knob(), far: new Knob() },
    air = new Map<THREE.Color, THREE.Color>(),
    own = new Set<THREE.Object3D>();

  // ── a candle on the table for the power cut ──
  const candle = new THREE.Group(),
    wax = new THREE.MeshStandardMaterial({ color: 0xf3e3c3, roughness: 0.8, emissive: 0xff9a3c, emissiveIntensity: 0.35 }),
    dish = new THREE.MeshStandardMaterial({ color: 0x8a4b32, roughness: 0.9 }),
    fire = new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }),
    geos = [
      new THREE.CylinderGeometry(0.12, 0.09, 0.025, 28),
      new THREE.CylinderGeometry(0.045, 0.05, 0.16, 20),
      new THREE.SphereGeometry(0.022, 14, 12),
    ] as const,
    flame = new THREE.Mesh(geos[2], fire),
    glow = new THREE.PointLight(0xffa04d, 0, 7, 1.5);
  const a = new THREE.Mesh(geos[0], dish),
    b = new THREE.Mesh(geos[1], wax);
  a.position.y = 0.0125;
  b.position.y = 0.105;
  flame.position.y = 0.222;
  glow.position.y = 0.42;
  a.receiveShadow = b.castShadow = true;
  candle.add(a, b, flame, glow);
  candle.position.set(-0.5, 0, 0.95);
  candle.visible = false;
  own.add(glow);
  h.scene.add(candle);

  const look = () => {
    const live = new Set<THREE.Light>();
    h.scene.traverse((o) => {
      const l = o as THREE.Light;
      if (l.isLight && !own.has(o)) {
        live.add(l);
        if (!lights.has(l)) lights.set(l, { i: new Knob(), c: l.color.clone() });
        return;
      }
      // only the lamps: big soft highlights of the game keep their glow
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && !Array.isArray(m) && m !== wax && m.emissive && m.emissiveIntensity > 0.9 && m.emissive.getHex() && !/Ring|Head/.test(o.name) && !glows.has(m))
        glows.set(m, new Knob());
    });
    for (const l of lights.keys()) if (!live.has(l)) lights.delete(l);
  };
  const mix = (x: number, y: number) => x + (y - x) * k;
  const tint = new THREE.Color();

  const apply = (now: number) => {
    const L = LOOKS[shown],
      s = h.scene;
    // the bulbs stutter once before they die
    const dead = shown === 'cup-dien' && now < blink && !h.reduced ? (Math.sin(now * 0.05) > 0 ? 0.35 : 1) : 1;
    for (const [l, was] of lights) {
      l.intensity = was.i.set(l.intensity, (x) => x * mix(1, L.light) * dead);
      l.color.copy(was.c).multiply(tint.setRGB(1, 1, 1).lerp(L.tint, k));
    }
    for (const [m, n] of glows) m.emissiveIntensity = n.set(m.emissiveIntensity, (x) => x * mix(1, Math.min(1, L.light)) * dead);
    s.environmentIntensity = env.set(s.environmentIntensity, (x) => x * mix(1, L.env));
    if (h.renderer) h.renderer.toneMappingExposure = expo.set(h.renderer.toneMappingExposure, (x) => x * mix(1, L.exposure));
    const f = s.fog as THREE.Fog | null,
      w = k * L.fog;
    if (f && 'near' in f) {
      f.near = fog.near.set(f.near, (x) => x + (L.near - x) * w);
      f.far = fog.far.set(f.far, (x) => x + (L.far - x) * w);
    }
    for (const c of [f?.color, s.background as THREE.Color | null]) {
      if (!c || !(c as THREE.Color).isColor) continue;
      if (!air.has(c)) air.set(c, c.clone());
      c.copy(air.get(c)!).lerp(L.air, w);
    }
    const lit = L.candle * k;
    candle.visible = lit > 0.02;
    if (candle.visible) {
      const fl = h.reduced ? 1 : 0.88 + 0.07 * Math.sin(now * 0.011) + 0.05 * Math.sin(now * 0.027 + 1);
      glow.intensity = 5.2 * lit * fl;
      flame.scale.set(1, 1.7 * fl, 1);
      flame.position.x = h.reduced ? 0 : 0.004 * Math.sin(now * 0.008);
    }
  };

  return {
    kind: () => kind,
    start(n: Night) {
      if (n === kind) return;
      const was = kind;
      kind = n;
      if (n) {
        shown = n;
        k = Math.min(k, 0.2);
        blink = performance.now() + 420;
        scan = 0;
        h.onStart(n);
      } else h.onEnd(was);
    },
    step(now: number, dt: number) {
      const goal = kind ? 1 : 0;
      if (!goal && k === 0) return;
      if (now > scan) {
        scan = now + 1000;
        look();
      }
      const d = goal - k;
      k = Math.abs(d) < 0.004 ? goal : k + d * (1 - Math.exp(-dt * (h.reduced ? 20 : 3.2)));
      apply(now);
      if (k === 0) {
        shown = '';
        lights.clear();
        glows.clear();
        air.clear();
      }
    },
    dispose() {
      k = 0;
      shown = shown || '';
      apply(0);
      h.scene.remove(candle);
      geos.forEach((g) => g.dispose());
      wax.dispose();
      dish.dispose();
      fire.dispose();
    },
  };
}
