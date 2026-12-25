/** Same names as `three`. On the clay table the meshes are finer; everywhere else they are three's own, untouched. */
export * from 'three';
import * as T from 'three';
import { skin } from './skin';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
const up = (n: number | undefined, d: number, min: number) =>
  skin.clay ? Math.max(n ?? d, min) : (n ?? d);
/** more sides for bigger parts, fewer for a button or a pupil */
const by = (r: number, a: number, b: number, c: number) => (r < 0.02 ? a : r < 0.06 ? b : c);
/** soft where faces nearly agree, still sharp at real edges */
export function crease(g: T.BufferGeometry, deg = 52): T.BufferGeometry {
  if (!skin.clay) {
    g.computeVertexNormals();
    return g;
  }
  const src = g.index ? g.toNonIndexed() : g,
    n = toCreasedNormals(src, (deg * Math.PI) / 180);
  g.setAttribute('normal', n.attributes.normal!);
  return g;
}
export class SphereGeometry extends T.SphereGeometry {
  constructor(r = 1, w?: number, h?: number, a?: number, b?: number, c?: number, d?: number) {
    super(r, up(w, 32, by(r, 14, 22, 40)), up(h, 16, by(r, 10, 16, 28)), a, b, c, d);
  }
}
export class CylinderGeometry extends T.CylinderGeometry {
  constructor(a = 1, b = 1, h = 1, s = 32, hs?: number, o?: boolean, t?: number, l?: number) {
    super(a, b, h, s <= 4 ? s : up(s, 32, by(Math.max(a, b), 14, 24, 48)), hs, o, t, l);
  }
}
export class ConeGeometry extends T.ConeGeometry {
  constructor(r = 1, h = 1, s = 32, hs?: number, o?: boolean, t?: number, l?: number) {
    super(r, h, s <= 4 ? s : up(s, 32, by(r, 14, 22, 36)), hs, o, t, l);
  }
}
export class CapsuleGeometry extends T.CapsuleGeometry {
  constructor(r = 1, l = 1, c?: number, s?: number) {
    super(r, l, up(c, 4, by(r, 5, 7, 10)), up(s, 8, by(r, 12, 18, 28)));
  }
}
export class LatheGeometry extends T.LatheGeometry {
  constructor(p: T.Vector2[] = [], s?: number, a?: number, b?: number) {
    const q =
      skin.clay && p.length > 3
        ? new T.CatmullRomCurve3(
            p.map((v) => new T.Vector3(v.x, v.y, 0)),
            false,
            'centripetal',
          )
            .getPoints((p.length - 1) * 4)
            .map((v) => new T.Vector2(Math.max(0, v.x), v.y))
        : p;
    super(q, up(s, 12, 40), a, b);
  }
}
export class TorusGeometry extends T.TorusGeometry {
  constructor(r = 1, t = 0.4, a?: number, b?: number, c?: number) {
    super(r, t, up(a, 12, 12), up(b, 48, by(r, 24, 32, 56)), c);
  }
}
export class TubeGeometry extends T.TubeGeometry {
  constructor(p?: T.Curve<T.Vector3>, a?: number, r = 1, b?: number, c?: boolean) {
    super(p, up(a, 64, 48), r, up(b, 8, 12), c);
  }
}
export class ExtrudeGeometry extends T.ExtrudeGeometry {
  constructor(s?: T.Shape | T.Shape[], o: T.ExtrudeGeometryOptions = {}) {
    super(s, {
      ...o,
      curveSegments: up(o.curveSegments, 12, 16),
      bevelSegments: o.bevelEnabled === false ? 0 : up(o.bevelSegments, 3, 5),
    });
    if (skin.clay) crease(this);
  }
}
/** the stone keeps its twenty faces; only the edges are worn round */
export class IcosahedronGeometry extends T.IcosahedronGeometry {
  constructor(r = 1, d = 0) {
    super(r, d || (skin.clay ? 14 : 0));
    if (d || !skin.clay) return;
    const ico = new T.IcosahedronGeometry(r, 0),
      ip = ico.attributes.position!,
      k = 0.74,
      tri: T.Triangle[] = [];
    const v = (i: number) => new T.Vector3().fromBufferAttribute(ip, i).multiplyScalar(k);
    for (let i = 0; i < ip.count; i += 3) tri.push(new T.Triangle(v(i), v(i + 1), v(i + 2)));
    const pos = this.attributes.position!,
      p = new T.Vector3(),
      q = new T.Vector3(),
      best = new T.Vector3(),
      R = r * 0.7947 * (1 - k) * 1.12;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      let m = 1e9;
      for (const t of tri) {
        t.closestPointToPoint(p, q);
        const e = q.distanceToSquared(p);
        if (e < m) {
          m = e;
          best.copy(q);
        }
      }
      p.sub(best).normalize().multiplyScalar(R).add(best);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
  }
}
/** box with eased edges; hair-thin ones (cards, trim) stay as they are */
class Soft extends RoundedBoxGeometry {
  constructor(w: number, h: number, d: number) {
    super(w, h, d, 3, Math.min(w, h, d) * 0.26);
  }
}
function softBox(w = 1, h = 1, d = 1, a?: number, b?: number, c?: number): T.BufferGeometry {
  const plain =
    !skin.clay || Math.min(w, h, d) < 0.012 || (a ?? 1) > 1 || (b ?? 1) > 1 || (c ?? 1) > 1;
  return plain ? new T.BoxGeometry(w, h, d, a, b, c) : new Soft(w, h, d);
}
// `new` on a function that returns an object gives that object, so callers keep writing `new THREE.BoxGeometry(...)`.
export const BoxGeometry = softBox as unknown as typeof T.BoxGeometry;
export type BoxGeometry = T.BoxGeometry;
