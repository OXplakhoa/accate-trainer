import { THREE } from './rooms/kit';
/** Your two hands, with bones. One mesh from start to finish: it rests on the rail, opens, takes the cards and puts them back. Nothing is swapped on the way. */
export type Hand = Omit<THREE.SkinnedMesh, 'pose'> &
  THREE.Object3D & { pose(open: number, grip: number): void };
export const WRIST = new THREE.Vector3(0, 0.033, -0.03);
const LEN = [0.05, 0.06, 0.056, 0.044],
  v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z),
  ss = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
/** how far each joint bends: [base, tip] of a finger, then the thumb's base (x, y, z) and tip */
export const POSE = {
  open: { f: [-0.1, 0.05], t: [0.25, 0.35, 0], tt: 0 },
  grip: { f: [0.22, 0.3], t: [0.75, -0.25, 0], tt: -0.35 },
};
/** sx: which side the thumb is on, as in tay.py (1 = thumb at -x) */
export function rigHand(src: THREE.BufferGeometry, mat: THREE.Material, sx: number): Hand {
  const g = src.clone(),
    P = g.attributes.position!,
    n = P.count,
    ix = new Uint16Array(n * 4),
    wt = new Float32Array(n * 4);
  const F = LEN.map((ln, i) => {
    const u = (-1.5 + i) * sx,
      x = u * 0.0225,
      a = u * 0.1;
    return {
      a: v(x * 0.92, 0.031, 0.085),
      b: v(x + Math.sin(a) * ln * 0.45, 0.031, 0.098 + Math.cos(a) * ln * 0.45),
      c: v(x + Math.sin(a) * ln * 1.1, 0.0135, 0.096 + Math.cos(a) * ln * 1.12),
    };
  });
  const T = {
    a: v(-sx * 0.032, 0.024, 0.038),
    b: v(-sx * 0.057, 0.021, 0.076),
    c: v(-sx * 0.054, 0.015, 0.108),
  };
  const bones: THREE.Bone[] = [];
  const bone = (p: THREE.Vector3, up?: THREE.Bone, upAt?: THREE.Vector3) => {
    const b = new THREE.Bone();
    b.position.copy(p);
    if (upAt) b.position.sub(upAt);
    up?.add(b);
    bones.push(b);
    return b;
  };
  const root = bone(v(0, 0, 0));
  const fb = F.map((f) => {
    const a = bone(f.a, root),
      b = bone(f.b, a, f.a);
    return [a, b] as const;
  });
  const ta = bone(T.a, root),
    tb = bone(T.b, ta, T.a);
  const seg = new THREE.Line3(),
    near = v(0, 0, 0),
    p = v(0, 0, 0),
    dist = (a: THREE.Vector3, b: THREE.Vector3) => {
      seg.set(a, b).closestPointToPoint(p, true, near);
      return near.distanceTo(p);
    };
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(P, i);
    const d = F.map((f) => Math.min(dist(f.a, f.b), dist(f.b, f.c))),
      j = d.indexOf(Math.min(...d)),
      dt = Math.min(dist(T.a, T.b), dist(T.b, T.c)),
      f = F[j]!;
    const side = -sx * p.x,
      tw =
        ss(0.0, 0.012, d[j]! - dt) *
        ss(0.026, 0.042, side) *
        ss(0.026, 0.058, p.z + (side - 0.03) * 0.6);
    const [bi, w1, w2] =
      tw > 0.5 || (tw > 0 && p.z < 0.085)
        ? [9, tw, tw * ss(0.066, 0.086, p.z)]
        : [1 + j * 2, ss(f.a.z - 0.014, f.a.z + 0.012, p.z), ss(f.b.z - 0.01, f.b.z + 0.01, p.z)];
    ix.set([0, bi, bi + 1, 0], i * 4);
    wt.set([1 - w1, w1 - w2, w2, 0], i * 4);
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(ix, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(wt, 4));
  const m = new THREE.SkinnedMesh(g, mat) as unknown as Hand;
  m.add(root);
  m.updateMatrixWorld(true);
  m.bind(new THREE.Skeleton(bones));
  m.frustumCulled = false;
  m.castShadow = m.receiveShadow = true;
  m.pose = (open, grip) => {
    const mix = (a: number, b: number) => a * open * (1 - grip) + b * grip,
      O = POSE.open,
      G = POSE.grip;
    fb.forEach(([a, b], i) => {
      a.rotation.x = mix(O.f[0]!, G.f[0]! + i * 0.05);
      b.rotation.x = mix(O.f[1]!, G.f[1]! + i * 0.05);
    });
    ta.rotation.set(mix(O.t[0]!, G.t[0]!), -sx * mix(O.t[1]!, G.t[1]!), sx * mix(O.t[2]!, G.t[2]!));
    tb.rotation.x = mix(O.tt, G.tt);
  };
  return m;
}
