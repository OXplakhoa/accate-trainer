import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { share } from '../../drill3d/scene/palette';
export { THREE };
export const F = -0.82;
export type V3 = [number, number, number];
export interface Room {
  view?: { p?: [number, number, number]; t?: [number, number, number]; fov?: number };
  root: THREE.Group;
  bg: number;
  fog: [number, number, number];
  exposure: number;
  tick?: (t: number, dt: number) => void;
  cam?: (c: THREE.Camera) => void;
  felt: string[];
  rail: number;
}
/** small deterministic PRNG so every render of a room is identical */
export function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const cache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: number, rough = 0.85, metal = 0.02): THREE.MeshStandardMaterial {
  const k = `${color}|${rough}|${metal}`;
  let m = cache.get(k);
  if (!m) {
    m = share(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
    cache.set(k, m);
  }
  return m;
}
export function glowMat(color: number, k = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(k),
    toneMapped: false,
    fog: false,
  });
}
type M = THREE.Material;
export function add<T extends THREE.Object3D>(
  p: THREE.Object3D,
  o: T,
  at: V3,
  ry = 0,
  shadow = true,
): T {
  o.position.set(...at);
  o.rotation.y = ry;
  if (shadow)
    o.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.receiveShadow = true;
      }
    });
  p.add(o);
  return o;
}
/** rounded box, positioned by the middle of its BOTTOM face */
export function box(p: THREE.Object3D, s: V3, m: M, at: V3, ry = 0, r = 0.014): THREE.Mesh {
  const rad = Math.min(r, Math.min(...s) * 0.45);
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(s[0], s[1], s[2], 2, rad), m);
  return add(p, mesh, [at[0], at[1] + s[1] / 2, at[2]], ry);
}
export function cyl(
  p: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  m: M,
  at: V3,
  seg = 24,
): THREE.Mesh {
  return add(p, new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m), [
    at[0],
    at[1] + h / 2,
    at[2],
  ]);
}
export function ball(p: THREE.Object3D, r: number, m: M, at: V3, sc: V3 = [1, 1, 1]): THREE.Mesh {
  const b = add(p, new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), m), at);
  b.scale.set(...sc);
  return b;
}
export function lathe(
  p: THREE.Object3D,
  pts: [number, number][],
  m: M,
  at: V3,
  seg = 32,
): THREE.Mesh {
  return add(
    p,
    new THREE.Mesh(
      new THREE.LatheGeometry(
        pts.map(([x, y]) => new THREE.Vector2(x, y)),
        seg,
      ),
      m,
    ),
    at,
  );
}
export function tube(
  p: THREE.Object3D,
  pts: V3[],
  r: number,
  m: M,
  seg = 24,
  closed = false,
): THREE.Mesh {
  const c = new THREE.CatmullRomCurve3(
    pts.map((q) => new THREE.Vector3(...q)),
    closed,
    'catmullrom',
    0.5,
  );
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, 8, closed), m);
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}
/** straight rod between two points */
export function rod(p: THREE.Object3D, a: V3, b: V3, r: number, m: M): THREE.Mesh {
  const A = new THREE.Vector3(...a),
    B = new THREE.Vector3(...b),
    d = B.clone().sub(A);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 10), m);
  mesh.position.copy(A).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}
export function tex(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void,
  rep?: [number, number],
): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (rep) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...rep);
  }
  return t;
}
export function texMat(t: THREE.Texture, rough = 0.85): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ map: t, roughness: rough, metalness: 0.02 });
}
export function plane(
  p: THREE.Object3D,
  w: number,
  h: number,
  m: M,
  at: V3,
  rot: V3 = [0, 0, 0],
): THREE.Mesh {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  o.position.set(...at);
  o.rotation.set(...rot);
  o.receiveShadow = true;
  p.add(o);
  return o;
}
let glowTex: THREE.CanvasTexture | null = null;
/** soft additive halo: a cheap stand-in for bloom, no post-processing pass */
export function halo(
  p: THREE.Object3D,
  size: number,
  color: number,
  at: V3,
  opacity = 0.6,
): THREE.Sprite {
  glowTex ??= share(
    tex(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.18, 'rgba(255,255,255,.55)');
      g.addColorStop(0.45, 'rgba(255,255,255,.16)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }),
  );
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  s.scale.setScalar(size);
  s.position.set(...at);
  p.add(s);
  return s;
}
let aoTex: THREE.CanvasTexture | null = null;
/** painted contact shadow on the floor, since only one light may cast real shadows */
export function contact(
  p: THREE.Object3D,
  w: number,
  d: number,
  at: V3,
  opacity = 0.55,
  rot: V3 = [-Math.PI / 2, 0, 0],
): THREE.Mesh {
  aoTex ??= share(
    tex(128, 128, (c) => {
      c.clearRect(0, 0, 128, 128);
      const im = c.createImageData(128, 128);
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 128; x++) {
          const f = (v: number) => {
            const u = Math.min(v, 127 - v) / 34;
            const k = Math.min(1, u);
            return k * k * (3 - 2 * k);
          };
          im.data[(y * 128 + x) * 4 + 3] = 255 * f(x) * f(y);
        }
      c.putImageData(im, 0, 0);
    }),
  );
  const o = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({
      map: aoTex,
      color: 0x000000,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  o.position.set(...at);
  o.rotation.set(...rot);
  o.renderOrder = 1;
  p.add(o);
  return o;
}
export function point(
  p: THREE.Object3D,
  color: number,
  power: number,
  dist: number,
  at: V3,
  decay = 1.6,
): THREE.PointLight {
  const l = new THREE.PointLight(color, power, dist, decay);
  l.position.set(...at);
  p.add(l);
  return l;
}
/** wall panel with one rectangular hole, so a view behind it has true parallax */
export function wallWithHole(
  p: THREE.Object3D,
  w: [number, number],
  h: [number, number],
  hole: [number, number, number, number],
  m: M,
  z: number,
): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(w[0], h[0]);
  s.lineTo(w[1], h[0]);
  s.lineTo(w[1], h[1]);
  s.lineTo(w[0], h[1]);
  s.closePath();
  const o = new THREE.Path();
  const [x0, y0, x1, y1] = hole;
  o.moveTo(x0, y0);
  o.lineTo(x0, y1);
  o.lineTo(x1, y1);
  o.lineTo(x1, y0);
  o.closePath();
  s.holes.push(o);
  const g = new THREE.ShapeGeometry(s);
  const uv = g.attributes.uv!;
  const pos = g.attributes.position!;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (pos.getX(i) - w[0]) / (w[1] - w[0]), (pos.getY(i) - h[0]) / (h[1] - h[0]));
  const mesh = new THREE.Mesh(g, m);
  mesh.position.z = z;
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}
/** painted plaster: base colour with soft blotches and fine grain */
export function plaster(base: string, dark: string, light: string, seed = 3): THREE.CanvasTexture {
  return tex(1024, 512, (c) => {
    const r = prng(seed);
    c.fillStyle = base;
    c.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 90; i++) {
      const x = r() * 1024,
        y = r() * 512,
        R = 40 + r() * 140;
      const g = c.createRadialGradient(x, y, 0, x, y, R);
      const col = r() > 0.5 ? dark : light;
      g.addColorStop(0, col + '2a');
      g.addColorStop(1, col + '00');
      c.fillStyle = g;
      c.fillRect(x - R, y - R, 2 * R, 2 * R);
    }
    for (let i = 0; i < 5000; i++) {
      c.fillStyle = (r() > 0.5 ? dark : light) + '16';
      c.fillRect(r() * 1024, r() * 512, 1 + r() * 2, 1 + r() * 2);
    }
  });
}
/** one bent leaf blade */
export function leaf(len: number, wid: number, bend: number, m: M): THREE.Mesh {
  const g = new THREE.PlaneGeometry(wid, len, 4, 10);
  const a = g.attributes.position!;
  for (let i = 0; i < a.count; i++) {
    const t = (a.getY(i) + len / 2) / len;
    const w = Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) ** 0.8;
    const x = a.getX(i) * w;
    const ang = bend * t;
    a.setXYZ(
      i,
      x,
      len * t * Math.cos(ang * 0.6),
      len * t * Math.sin(ang * 0.6) + Math.abs(x) * 0.35,
    );
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, m);
}
export function leafMat(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.62, side: THREE.DoubleSide });
}
/** pot + fan of leaves; returns a group so it can sway */
export function plant(
  p: THREE.Object3D,
  at: V3,
  o: {
    pot: number;
    leaf: number[];
    n: number;
    len: number;
    wid: number;
    bend: number;
    potR?: number;
    potH?: number;
    seed?: number;
    spread?: number;
  },
): THREE.Group {
  const g = new THREE.Group();
  const r = prng(o.seed ?? 5);
  const R = o.potR ?? 0.24,
    H = o.potH ?? 0.42;
  lathe(
    g,
    [
      [0, 0],
      [R * 0.68, 0],
      [R * 0.95, H * 0.85],
      [R * 1.06, H * 0.86],
      [R * 1.06, H],
      [R * 0.9, H],
      [R * 0.86, H * 0.9],
      [0, H * 0.9],
    ],
    mat(o.pot, 0.7),
    [0, 0, 0],
  );
  const top = new THREE.Group();
  top.position.y = H * 0.88;
  g.add(top);
  for (let i = 0; i < o.n; i++) {
    const l = leaf(
      o.len * (0.65 + r() * 0.45),
      o.wid * (0.8 + r() * 0.4),
      o.bend * (0.6 + r() * 0.7),
      leafMat(o.leaf[i % o.leaf.length]!),
    );
    l.rotation.order = 'YXZ';
    l.rotation.y = (i / o.n) * Math.PI * 2 * 2.4 + r();
    l.rotation.x = (o.spread ?? 0.35) * (0.3 + r());
    top.add(l);
  }
  g.position.set(...at);
  p.add(g);
  g.userData.top = top;
  contact(p, R * 4, R * 4, [at[0], at[1] + 0.012, at[2]], 0.6);
  return g;
}
