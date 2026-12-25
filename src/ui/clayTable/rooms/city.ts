import { THREE, add, box, ball, glowMat, halo, mat, plane, rod, tex, type V3 } from './kit';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
/** collapse a finished prop into one mesh per material: a motorbike goes from ~60 draw calls to ~6 */
export function bake(g: THREE.Object3D): THREE.Group {
  g.updateMatrixWorld(true);
  const inv = g.matrixWorld.clone().invert();
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const out = new THREE.Group();
  const keep: THREE.Object3D[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if ((o as THREE.Sprite).isSprite) {
      keep.push(o);
      return;
    }
    if (!m.isMesh || Array.isArray(m.material)) return;
    const q = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(q.attributes))
      if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
    q.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const l = by.get(m.material) ?? [];
    l.push(q);
    by.set(m.material, l);
  });
  for (const [m, l] of by) {
    const mesh = new THREE.Mesh(mergeGeometries(l)!, m);
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  for (const s of keep) {
    const p = new THREE.Vector3();
    s.getWorldPosition(p);
    g.worldToLocal(p);
    s.position.copy(p);
    out.add(s);
  }
  return out;
}
const FONT = '"Arial Narrow","Roboto Condensed",Arial,sans-serif';
/** lit sign: box body, painted face, soft halo in its own colour */
export function sign(
  p: THREE.Object3D,
  text: string,
  o: {
    w: number;
    h: number;
    bg: string;
    fg: string;
    glow: number;
    vertical?: boolean;
    tubes?: boolean;
    k?: number;
  },
  at: V3,
  ry = 0,
) {
  const W = Math.round(o.w * 200),
    H = Math.round(o.h * 200);
  const chars = [...text];
  const t = tex(W, H, (c) => {
    c.fillStyle = o.bg;
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    const put = (s: string, x: number, y: number, size: number, max: number) => {
      c.font = `800 ${size}px ${FONT}`;
      if (o.tubes) {
        c.shadowColor = o.fg;
        c.shadowBlur = 26;
        c.strokeStyle = o.fg;
        c.lineWidth = size * 0.1;
        c.strokeText(s, x, y, max);
        c.shadowBlur = 8;
        c.fillStyle = '#fff6ea';
        c.globalAlpha = 0.85;
        c.fillText(s, x, y, max);
        c.globalAlpha = 1;
        c.shadowBlur = 0;
      } else {
        c.fillStyle = o.fg;
        c.fillText(s, x, y, max);
      }
    };
    if (o.vertical) {
      const step = (H - 16) / chars.length;
      chars.forEach((ch, i) =>
        put(ch, W / 2, 8 + step * (i + 0.56), Math.min(step * 0.88, W * 0.82), W * 0.86),
      );
    } else put(text, W / 2, H * 0.55, H * 0.72, W * 0.9);
    c.strokeStyle = o.fg;
    c.globalAlpha = 0.55;
    c.lineWidth = 6;
    c.strokeRect(6, 6, W - 12, H - 12);
  });
  const g = new THREE.Group();
  box(g, [o.w + 0.06, o.h + 0.06, 0.12], mat(0x20222a, 0.6), [0, -o.h / 2 - 0.03, -0.07]);
  const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false, fog: false });
  m.color.setScalar(o.k ?? 1);
  plane(g, o.w, o.h, m, [0, 0, 0.001]).receiveShadow = false;
  const h = halo(g, 1, o.glow, [0, 0, 0.15], 0.34);
  h.scale.set(o.w * 2.6 + 0.8, o.h * 2 + 0.8, 1);
  g.position.set(...at);
  g.rotation.y = ry;
  p.add(g);
  return { g, face: m, halo: h };
}
/** seated rider, built once per colour and baked with the bike */
export function rider(g: THREE.Group, shirt: number, helmet: number, pants = 0x2a3142) {
  const s = mat(shirt, 0.85),
    k = mat(0xc98f6b, 0.7),
    p = mat(pants, 0.85),
    h = mat(helmet, 0.3),
    b = mat(0x15171c, 0.4);
  ball(g, 0.19, s, [-0.2, 0.98, 0], [0.82, 1.5, 1.02]);
  ball(g, 0.15, p, [-0.26, 0.74, 0], [1.15, 0.8, 1.2]);
  ball(g, 0.115, k, [-0.1, 1.4, 0], [1, 1.1, 0.95]);
  ball(g, 0.145, h, [-0.115, 1.45, 0], [1.1, 0.88, 1.02]);
  box(g, [0.1, 0.02, 0.2], b, [0.03, 1.42, 0], 0, 0.008);
  for (const z of [-1, 1]) {
    rod(g, [-0.16, 1.18, z * 0.18], [0.12, 0.98, z * 0.27], 0.05, s);
    rod(g, [0.12, 0.98, z * 0.27], [0.37, 0.96, z * 0.25], 0.036, k);
    rod(g, [-0.24, 0.74, z * 0.12], [0.16, 0.66, z * 0.17], 0.076, p);
    rod(g, [0.16, 0.66, z * 0.17], [0.06, 0.28, z * 0.16], 0.056, p);
    box(g, [0.2, 0.06, 0.08], b, [0.1, 0.22, z * 0.16], 0, 0.02);
  }
}
void add;
void glowMat;
