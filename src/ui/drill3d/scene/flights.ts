import * as THREE from 'three';
import type { ChipCounts } from '../../../engine';
import { share } from './palette';
import { skin } from './skin';

/** The clay table plays the planner's clock slower than the plain one. */
export const rate = () => (skin.clay ? 0.32 : 1);
const easeOutCubic = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
const PI = Math.PI,
  out = (k: number, p = 3) => 1 - (1 - k) ** p,
  c01 = (v: number) => Math.min(1, Math.max(0, v));
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};
/** A move tells the page when it touches the felt, so sound is tied to the picture and not to a guess.
 *  Timed on the first frame of each flight: a dropped frame cannot lose the event. `lead` is how long the sound itself needs before its own hit. */
export type Touch = {
  kind:
    'deal' | 'board' | 'turn' | 'push' | 'bet' | 'sweep' | 'payout' | 'fold' | 'reveal' | 'spread';
  x: number;
  ms: number;
  seat?: string;
  chips?: ChipCounts;
};
/** How a flying pile was launched; kept on `group.userData.fly`. `a` and `b` are its size at both ends. */
export type FlyTag = {
  kind: 'bet' | 'sweep' | 'payout';
  chips: ChipCounts;
  seat: string;
  a: number;
  b: number;
};
let hear: (t: Touch) => void = () => {};
export const onTouch = (f: (t: Touch) => void) => {
  hear = f;
};
const seen = new WeakSet<object>();
const say = (
  o: object,
  k: number,
  dur: number,
  list: [Touch['kind'], number, number][],
  x: number,
  more: object = {},
) => {
  if (seen.has(o)) return;
  seen.add(o);
  const real = dur / rate();
  for (const [kind, at, lead] of list)
    setTimeout(
      () => hear({ kind, x, ms: real * at, ...more }),
      Math.max(0, (at - k) * real - lead),
    );
};
export type P = readonly [number, number, number];
/** What the page knows and the game's planner does not: where the deck lies, where your picked chips stand, whether you sit in first person. */
export const stage = {
  deck: null as P | null,
  from: null as [number, number] | null,
  dealt: 0,
  fp: false,
};
/** Back to the plain table that Drill and Tournament use. */
export const resetFlights = () => {
  hear = () => {};
  Object.assign(stage, { deck: null, from: null, dealt: 0, fp: false });
};
export const tell = (kind: Touch['kind'], x: number) => hear({ kind, x, ms: 0 });
/** your hand has to arrive before cards or chips may move */
export const HOLD = 0.22;
export const betFrom = (seat: string, at: readonly [number, number]): readonly [number, number] =>
  seat === 'hero' && stage.from ? stage.from : at;
export const betSize = (seat: string, n: number) => (seat === 'hero' && stage.from ? 1.05 : n);
const mix = (a: P, b: P, u: number, y = 0): [number, number, number] => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u + y,
  a[2] + (b[2] - a[2]) * u,
];
const bounce = (k: number, at: number, h: number) =>
  k < at ? 0 : Math.abs(Math.sin(((k - at) / (1 - at)) * PI * 2)) * h * (1 - (k - at) / (1 - at));

/** first person keeps the flown card on the felt until the pair you can pick up takes over in the same frame */
export function keep(c: CardFlight) {
  if (!stage.fp || c.targetCardObj?.parent?.name !== 'HeroCards') return false;
  card(c, 1);
  return true;
}
interface CardFlight {
  mesh: THREE.Mesh;
  originPos: P;
  endPos: P;
  endRotY: number;
  cardSlotIdx: number;
  durationMs: number;
  targetCardObj?: THREE.Object3D | null;
}
export function card(c: CardFlight, k: number) {
  if (!skin.clay) return plainCard(c, k);
  const m = c.mesh;
  if (!seen.has(m)) stage.dealt++;
  const own = c.targetCardObj?.parent?.name === 'HeroCards' ? c.targetCardObj : null;
  let tilt = 0;
  if (own) {
    const side = c.cardSlotIdx ? 1 : -1,
      w = 0.92 + ((stage.fp ? 0.875 : 1.04) - 0.92) * k;
    tilt = stage.fp ? 0 : own.rotation.x * k;
    m.scale.set(w, 1, w);
    c = {
      ...c,
      endPos: stage.fp ? [side * 0.17, 0.036, 0.93] : c.endPos,
      endRotY: stage.fp ? 0 : own.rotation.y,
    };
  }
  if (stage.deck) c = { ...c, originPos: stage.deck };
  flyCard(m, c, k, tilt);
}
function flyCard(
  m: THREE.Mesh,
  c: { originPos: P; endPos: P; endRotY: number; cardSlotIdx: number; durationMs: number },
  k: number,
  tilt: number,
) {
  say(m, k, c.durationMs, [['deal', 0.8, 58]], c.endPos[0]);
  const fly = c01(k / 0.8),
    u = out(fly, 1.5);
  m.position.set(...mix(c.originPos, c.endPos, u, Math.sin(u * PI) * 0.42 + bounce(k, 0.8, 0.025)));
  m.rotation.set(
    tilt + Math.sin(u * PI) * 0.5,
    c.endRotY + (1 - u) * PI * 5,
    Math.sin(u * PI) * 0.35,
  );
}
interface BoardCard {
  holder: THREE.Group;
  originPos: P;
  targetX: number;
  durationMs: number;
  i: number;
  n: number;
  x0: number;
  gap: number;
  river: boolean;
}
const THICK = 0.0095,
  push2 = (t: number, a: number) => (t < a ? (t * t) / a : 1 - (1 - t) ** 2 / (1 - a)),
  sm = (v: number) => {
    const t = c01(v);
    return t * t * (3 - 2 * t);
  };
/** The dealer's way: cards arrive face down as one packet beside the first empty place, turn over their long edge into it, then the upper ones are drawn off to the right. */
export function board(b: BoardCard, k: number, y: number, tilt: number, z: number) {
  if (!skin.clay) return plainBoard(b, k, y, tilt, z);
  const { holder: h, i, n, x0, gap } = b,
    packet = n >= 3,
    [inEnd, up, down, go, stop] = packet
      ? [0.27, 0.33, 0.63, 0.69, 0.98]
      : b.river
        ? [0.36, 0.56, 0.97, 1, 1]
        : [0.42, 0.5, 0.97, 1, 1];
  if (!seen.has(b)) stage.dealt++;
  say(
    b,
    k,
    b.durationMs,
    i
      ? []
      : packet
        ? [
            ['board', inEnd! * 0.8, 58],
            ['turn', down!, 72],
            ['spread', go!, 0],
          ]
        : [
            ['board', inEnd! * 0.8, 58],
            ['turn', down!, 72],
          ],
    x0,
  );
  const s = c01(k / inEnd!),
    u = out(s, 1.7),
    th = push2(c01((k - up!) / (down! - up!)), 0.56) * PI,
    sp = push2(c01((k - go!) / Math.max(0.001, stop! - go!)), 0.34);
  // turning: the packet pivots on the edge it shares with its place, so the edge never leaves the felt
  const hw = 0.155 * (h.children[0]?.scale.x ?? 1.24),
    far = sp * gap * (n - 1),
    at = (q: number) =>
      q === 0
        ? 0
        : q === n - 1
          ? far
          : -Math.log(Math.exp(-far * 44) + Math.exp(-q * gap * 44)) / 44;
  let lay = 0;
  for (let q = 1; q <= i; q++) lay += THICK * (1 - sm(((at(q) - at(q - 1)) / (2 * hw)) * 4 - 3)); // a card sinks to the felt only once it is clear of the one below
  const x = x0 + gap / 2 + (gap / 2) * Math.cos(th) + Math.sin(th) * i * THICK + at(i),
    lift =
      Math.sin(th) * (hw + 0.12) - Math.cos(th) * lay + ((n - 1) * THICK * (1 + Math.cos(th))) / 2;
  const from = stage.deck ?? b.originPos,
    hop = Math.sin(u * PI) * 0.4,
    t = tilt * u;
  h.position.set(...mix(from, [x, y + lift * Math.cos(tilt), z + lift * Math.sin(tilt)], u, hop));
  h.rotation.set(t, (1 - u) * PI * 2 - Math.sin(sp * PI) * 0.045 * i, PI + th);
}
interface Flight {
  group: THREE.Group;
  baseScale: number;
  startPos: P;
  endPos: P;
  arcHeight: number;
  shrinkAtEnd: boolean;
  durationMs: number;
}
const rest = new WeakMap<THREE.InstancedMesh, THREE.Matrix4[]>();
const mx = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  e3 = new THREE.Euler(),
  p3 = new THREE.Vector3(),
  one = new THREE.Vector3(1, 1, 1),
  bp = new THREE.Vector3();
function each(g: THREE.Group, fn: (base: THREE.Vector3, i: number) => void) {
  let n = 0;
  for (const o of g.children) {
    const im = o as THREE.InstancedMesh;
    if (!im.isInstancedMesh) continue;
    let r = rest.get(im);
    if (!r) {
      r = [];
      for (let i = 0; i < im.count; i++) {
        const m = new THREE.Matrix4();
        im.getMatrixAt(i, m);
        r.push(m);
      }
      rest.set(im, r);
      im.frustumCulled = false;
    }
    for (let i = 0; i < im.count; i++) {
      bp.setFromMatrixPosition(r[i]!);
      fn(bp, n++);
      mx.compose(p3, q.setFromEuler(e3), one);
      im.setMatrixAt(i, mx);
    }
    im.instanceMatrix.needsUpdate = true;
  }
}
const STOP = 0.76;
export function chip(f: Flight, k: number) {
  if (!skin.clay) return plainChip(f, k);
  const g = f.group,
    tag = (g.userData.fly ?? { kind: 'bet' }) as Partial<FlyTag> & Pick<FlyTag, 'kind'>,
    H = tag.seat === 'hero' && tag.kind === 'bet' ? HOLD : 0,
    real = k;
  k = c01((k - H) / (1 - H));
  const at = (v: number) => H + (1 - H) * v,
    grow = c01(k / STOP),
    sa = tag.a ?? f.baseScale,
    s = sa + ((tag.b ?? sa) - sa) * grow * grow * (3 - 2 * grow);
  /* a pile keeps its size when it leaves and takes the size of the pile it joins */ say(
    f,
    real,
    f.durationMs,
    [
      ['push', at(0), 0],
      [tag.kind, at(0.48), 0],
    ],
    tag.kind === 'payout' ? f.endPos[0] : f.startPos[0],
    { seat: tag.seat, chips: tag.chips },
  );
  const dx = f.endPos[0] - f.startPos[0],
    dz = f.endPos[2] - f.startPos[2];
  g.scale.setScalar(s);
  g.position.set(...f.endPos); // thrown one by one, they scatter, bounce, then gather
  each(g, (b, i) => {
    const d = (i % 9) * 0.035,
      fly = c01((k - d) / 0.48),
      a = hash(i) * PI * 2,
      r = 0.07 + hash(i + 40) * 0.13,
      sx = Math.cos(a) * r,
      sz = Math.sin(a) * r,
      gk = c01((k - 0.8) / 0.2),
      gather = gk * gk * (3 - 2 * gk),
      still = 1 - c01(fly * 4),
      tum = (1 - fly) * (1 - still);
    const hop = Math.sin(fly * PI) * 0.36 + bounce(c01((k - d) / 0.72), 0.67, 0.05),
      flat = 0.012 + (i % 3) * 0.006;
    p3.set(
      (-dx * (1 - fly)) / s + ((sx * (1 - gather)) / s) * fly + b.x * (gather + still),
      hop / s + flat * (1 - gather) * (1 - still) + b.y * (gather + still),
      (-dz * (1 - fly)) / s + ((sz * (1 - gather)) / s) * fly + b.z * (gather + still),
    );
    e3.set(tum * 7 * (hash(i + 9) - 0.2), i * 0.55 + tum * 6, tum * 5 * (hash(i + 3) - 0.5));
  });
}

/** Folding: the pair leaves the hand flat and spinning half a turn (backs look the same either way), then dies on the felt. */
export function fold(
  a: { durationMs: number; seatId: string },
  pair: THREE.Object3D,
  from: P,
  to: P,
  local: number,
) {
  if (!skin.clay) {
    pair.position.set(...mix(from, to, local <= 0 ? 0 : easeOutCubic(local / a.durationMs)));
    return;
  }
  const own = a.seatId === 'hero',
    H = own ? HOLD : 0,
    real = c01(local / a.durationMs),
    k = c01((real - H) / (1 - H));
  if (local < 0) return;
  say(a, real, a.durationMs, [['fold', H + (1 - H) * 0.72, 170]], to[0], { seat: a.seatId });
  const u = out(k, 2.6),
    base = (pair.userData.foldRy ??= pair.rotation.y) as number;
  pair.position.set(...mix(from, to, u, Math.sin(c01(k / 0.72) * PI) * 0.13));
  if (a.seatId !== 'hero') {
    pair.rotation.y = base + (k >= 1 ? 0 : u * PI * (to[0] > 0 ? -1 : 1));
    if (k >= 1) delete pair.userData.foldRy;
  }
}
/** Showdown: each card lifts, turns over its long edge and lands with a soft slap, the second a beat after the first. */
export function reveal(
  a: { durationMs: number; seatId: string },
  kids: THREE.Object3D[],
  shut: number,
  open: number,
  local: number,
  x: number,
) {
  if (!skin.clay) return plainReveal(a, kids, open, local);
  if (local >= 0)
    say(
      a,
      c01(local / a.durationMs),
      a.durationMs,
      [
        ['reveal', 0.74, 72],
        ['reveal', 0.96, 72],
      ],
      x,
      { seat: a.seatId },
    );
  kids.forEach((c, i) => {
    const f = c01((local / a.durationMs - i * 0.22) / 0.74),
      e = f < 0.5 ? 2 * f * f : 1 - (2 - 2 * f) ** 1.6 / 2 ** 0.6,
      sd = i ? 1 : -1;
    c.position.set(sd * (shut + (open - shut) * e), 0.025 + i * 0.003 + Math.sin(e * PI) * 0.2, 0);
    c.rotation.set(0.16 * e, -sd * 0.08, (1 - e) * PI);
  });
}

/** A card with really round corners; the texture is cropped past its transparent margin. Groups: 0 edge, 4 face, 5 back. */
export function cardShape(w: number, h: number, d: number, r: number) {
  const x = w / 2,
    y = h / 2,
    ring: number[][] = [];
  for (const [cx, cy, a0] of [
    [x - r, y - r, 0],
    [r - x, y - r, 1],
    [r - x, r - y, 2],
    [x - r, r - y, 3],
  ] as const)
    for (let i = 0; i <= 6; i++) {
      const t = ((a0 + i / 6) * Math.PI) / 2;
      ring.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r, Math.cos(t), Math.sin(t)]);
    }
  const P: number[] = [],
    N: number[] = [],
    U: number[] = [],
    g = new THREE.BufferGeometry(),
    n = ring.length;
  const put = (
    a: number,
    b: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    back = false,
  ) => {
    P.push(a, b, z);
    N.push(nx, ny, nz);
    const u = 0.5 + (a / w) * 0.94;
    U.push(back ? 1 - u : u, 0.5 + (b / h) * 0.955);
  };
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = ring[i]!,
      [a2, b2, c2, e2] = ring[(i + 1) % n]!;
    put(a!, b!, -d / 2, c!, e!, 0);
    put(a2!, b2!, -d / 2, c2!, e2!, 0);
    put(a2!, b2!, d / 2, c2!, e2!, 0);
    put(a!, b!, -d / 2, c!, e!, 0);
    put(a2!, b2!, d / 2, c2!, e2!, 0);
    put(a!, b!, d / 2, c!, e!, 0);
  }
  g.addGroup(0, n * 6, 0);
  for (const s of [1, -1]) {
    const at = P.length / 3;
    for (let i = 0; i < n; i++) {
      const p = ring[i]!,
        q = ring[(i + 1) % n]!,
        [m, k] = s > 0 ? [p, q] : [q, p];
      put(0, 0, (s * d) / 2, 0, 0, s, s < 0);
      put(m![0]!, m![1]!, (s * d) / 2, 0, 0, s, s < 0);
      put(k![0]!, k![1]!, (s * d) / 2, 0, 0, s, s < 0);
    }
    g.addGroup(at, n * 3, s > 0 ? 4 : 5);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}
/** The same card lying flat, in the slot order of the box it replaces (0 edge, 2 face, 3 back). */
const flat: Record<string, THREE.BufferGeometry> = {};
export function flatCard(w: number, t: number, h: number, oneMat = false) {
  return (flat[oneMat ? 'a' : 'b'] ??= (() => {
    const g = cardShape(w, h, t, w * 0.075);
    g.rotateX(-Math.PI / 2);
    if (oneMat) g.clearGroups();
    else for (const p of g.groups) if (p.materialIndex! > 3) p.materialIndex! -= 2;
    return share(g);
  })());
}

/* The plain table (Drill, Tournament): short arcs that finish inside the planner's 450 ms. */
function plainCard(c: CardFlight, k: number) {
  const u = easeOutCubic(k);
  c.mesh.position.set(...mix(c.originPos, c.endPos, u, Math.sin(u * PI) * 0.14));
  c.mesh.rotation.y = c.endRotY * u;
}
function plainBoard(b: BoardCard, k: number, y: number, tilt: number, z: number) {
  const u = easeOutCubic(k);
  b.holder.position.set(...mix(b.originPos, [b.targetX, y, z], u, Math.sin(u * PI) * 0.2));
  b.holder.rotation.set(tilt * u, 0, (1 - u) * PI);
}
function plainChip(f: Flight, k: number) {
  const u = easeOutCubic(k);
  f.group.position.set(...mix(f.startPos, f.endPos, u, Math.sin(u * PI) * f.arcHeight));
  const fade = f.shrinkAtEnd && u > 0.82 ? Math.max(0.2, 1 - (u - 0.82) / 0.18) : 1;
  f.group.scale.setScalar(f.baseScale * fade);
}
function plainReveal(
  a: { durationMs: number },
  kids: THREE.Object3D[],
  open: number,
  local: number,
) {
  const u = local <= 0 ? 0 : easeOutCubic(local / a.durationMs);
  kids.forEach((c, i) => {
    c.position.set(i === 0 ? -open : open, 0.025 + i * 0.003 + Math.sin(u * PI) * 0.16, 0);
    c.rotation.set(0.16 * u, i === 0 ? 0.08 : -0.08, (1 - u) * PI);
  });
}
