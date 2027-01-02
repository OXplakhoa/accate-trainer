/* PROTOTYPE (branch proto/animals): throwaway code.
   Chips you can fiddle with: lift part of a column, shake it, let it drip home; tap it again and again and it keeps splitting in two.
   Only the instance matrices move. The number of chips is the game's and is never touched. */
import * as THREE from 'three';

const CH = 0.022,
  LIFT = 0.17,
  /** two piles closer than this touch */
  GAP = 0.155,
  /** split piles nobody touches go home after this long */
  REST_MS = 9000,
  /** open felt around your stack, in its own space: in front of it, right of it, left of it, then behind */
  SPOTS: readonly (readonly [number, number])[] = [
    [-0.08, 0.19], [0.08, 0.19], [-0.24, 0.18], [0.24, 0.19], [0.33, 0.01], [-0.33, -0.01], [0.33, -0.17], [-0.31, -0.18], [0.16, -0.2], [0, -0.22],
  ];
export interface ChipHost {
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly el: HTMLElement;
  readonly reduced: boolean;
  readonly signal: AbortSignal;
  blocked(): boolean;
  project(x: number, y: number, z: number): readonly (number | boolean)[];
  clack(vol: number, x: number): void;
  riffle(n: number, x: number): void;
  floaty(): boolean;
}
interface Home {
  p: THREE.Vector3;
  r: number;
}
interface Chip {
  mesh: THREE.InstancedMesh;
  i: number;
  home: Home;
  /** where it belongs just now: home, or its place in a split pile */
  rest: Home;
  /** where it is now, in the space of its stack */
  p: THREE.Vector3;
  r: number;
  from: THREE.Vector3;
  r0: number;
  at: number;
  ms: number;
  arc: number;
  landed: boolean;
  /** the slot it ends in: another chip of the same colour, so the column looks unchanged */
  to: Home;
  mid: THREE.Vector3 | null;
  born: number;
}
type Column = Chip[];

const out = (x: number) => 1 - (1 - x) ** 3,
  inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

export function makeChips(h: ChipHost) {
  const homes = new WeakMap<THREE.InstancedMesh, Home[]>(),
    m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    one = new THREE.Vector3(1, 1, 1),
    v = new THREE.Vector3(),
    UP = new THREE.Vector3(0, 1, 0),
    e = new THREE.Euler(),
    ray = new THREE.Raycaster(),
    ndc = new THREE.Vector2(),
    plane = new THREE.Plane(UP, -LIFT);
  let moving: Chip[] = [];
  /** the one column of yours that is split, and its piles, bottom chip first */
  let split: { col: Column; piles: Column[]; touched: number } | null = null;
  const same = (a: Chip, b: Chip) => a.mesh === b.mesh && a.i === b.i,
    has = (l: readonly Chip[] | undefined, c: Chip) => !!l?.some((o) => same(o, c)),
    busy = (col: Column) => col.some((c) => has(moving, c) || has(held?.chips, c) || has(split?.col, c));

  const group = (seat: string) => h.scene.getObjectByName(`SeatStack-${seat}`);
  const columns = (seat: string): Column[] => {
    const g = group(seat),
      by = new Map<string, Column>();
    if (!g || !g.visible) return [];
    g.traverse((o) => {
      const mesh = o as THREE.InstancedMesh;
      if (!mesh.isInstancedMesh) return;
      let l = homes.get(mesh);
      if (!l) {
        l = [];
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m4);
          const p = new THREE.Vector3();
          m4.decompose(p, q, v);
          l.push({ p, r: e.setFromQuaternion(q, 'YXZ').y });
        }
        homes.set(mesh, l);
        mesh.frustumCulled = false; // its bounds were measured with every chip at home
      }
      l.forEach((home, i) => {
        const k = `${home.p.x.toFixed(2)},${home.p.z.toFixed(2)}`,
          c: Chip = {
            mesh, i, home, rest: home, p: home.p.clone(), r: home.r, from: home.p.clone(), r0: home.r,
            at: 0, ms: 0, arc: 0, landed: false, to: home, mid: null, born: 0,
          };
        by.set(k, [...(by.get(k) ?? []), c]);
      });
    });
    return [...by.values()].map((c) => c.sort((a, b) => a.home.p.y - b.home.p.y));
  };
  const write = (c: Chip) => {
    m4.compose(c.p, q.setFromAxisAngle(UP, c.r), one);
    c.mesh.setMatrixAt(c.i, m4);
    c.mesh.instanceMatrix.needsUpdate = true;
  };
  const alive = (c: Chip) => {
    for (let o: THREE.Object3D | null = c.mesh; o; o = o.parent) if (o === h.scene) return true;
    return false;
  };
  const worldX = (c: Chip) => c.mesh.getWorldPosition(v).x + c.home.p.x;

  // ── in the hand ──
  let held: {
    chips: Chip[];
    id: number;
    x: number;
    y: number;
    downX: number;
    downY: number;
    /** from the pointer's point on the lift plane to the column */
    off: THREE.Vector3;
    at: number;
    vx: number;
    turn: number;
    rattle: number;
    column: Column;
  } | null = null;
  const onPlane = (x: number, y: number, into: THREE.Vector3) => {
    const b = h.el.getBoundingClientRect();
    ndc.set((x / b.width) * 2 - 1, 1 - (y / b.height) * 2);
    ray.setFromCamera(ndc, h.camera);
    return ray.ray.intersectPlane(plane, into);
  };
  /** the column under the pointer, and which chip of it */
  const under = (x: number, y: number) => {
    const g = group('hero');
    if (!g) return null;
    let best: { col: Column; k: number } | null = null,
      near = Infinity;
    // split piles can be tapped while they are still on their way, so quick clicks all count
    for (const col of [...columns('hero').filter((c) => !busy(c)), ...(split?.piles ?? [])]) {
      const low = col[0]!.mesh.localToWorld(v.copy(col[0]!.rest.p)).clone(),
        high = col[0]!.mesh.localToWorld(v.copy(col[col.length - 1]!.rest.p)).clone(),
        [ax, ay, ok] = h.project(low.x, low.y, low.z) as [number, number, boolean],
        [bx, by] = h.project(high.x, high.y + CH / 2, high.z) as [number, number],
        [ex] = h.project(low.x + 0.072, low.y, low.z) as [number],
        r = Math.max(20, Math.abs(ex - ax) + 6);
      if (!ok || y > ay + r * 0.8 || y < by - r * 0.8) continue;
      const d = Math.abs(x - (ax + bx) / 2);
      if (d > r || d >= near) continue;
      near = d;
      const u = Math.max(0, Math.min(1, (ay - y) / Math.max(1, ay - by)));
      best = { col, k: Math.min(col.length - 1, Math.floor(u * col.length * 0.85)) };
    }
    return best;
  };
  const drop = (tap: boolean) => {
    if (!held) return;
    const { chips, column, id } = held,
      now = performance.now();
    held = null;
    h.el.style.cursor = '';
    try {
      h.el.releasePointerCapture(id);
    } catch {
      /* it was already gone */
    }
    if (tap && (has(split?.col, column[0]!) || column.length > 1)) return divide(column, now);
    // they drip back one by one
    chips.forEach((c, k) => fly(c, c.rest, now + (h.reduced ? 0 : k * 34), h.reduced ? 1 : 190, 0));
  };
  /** puts a pile down at x, z */
  const send = (pile: Column, x: number, z: number, at: number, arc: number) =>
    pile.forEach((c, k) => {
      c.rest = { p: new THREE.Vector3(x, CH * (k + 0.5), z), r: c.home.r };
      if (c.p.distanceTo(c.rest.p) < 1e-4) return;
      fly(c, c.rest, h.reduced ? at : at + k * 9, h.reduced ? 1 : 170, h.reduced ? 0 : arc);
    });
  const gather = (now: number) => {
    const s = split!;
    // pile after pile onto the first, so it grows back from the bottom
    s.piles.forEach((pile, n) =>
      pile.forEach((c, k) => {
        c.rest = c.home;
        fly(c, c.home, h.reduced ? now : now + n * 45 + k * 7, h.reduced ? 1 : 190, h.reduced || !n ? 0 : 0.05);
      }),
    );
    s.piles = [s.col];
    s.touched = now;
  };
  /** one tap: every pile becomes two; when there is no more to halve they all come back together */
  const divide = (col: Column, now: number) => {
    if (!has(split?.col, col[0]!)) {
      if (split) gather(now);
      split = { col, piles: [col], touched: now };
    }
    const s = split!,
      others = columns('hero').filter((c) => !has(s.col, c[0]!)).map((c) => c[0]!.home.p),
      free = SPOTS.filter(([x, z]) => others.every((o) => Math.hypot(o.x - x, o.z - z) > GAP)).slice(),
      next: Column[] = [],
      spot = (c: Chip) => [c.rest.p.x, c.rest.p.z] as const;
    for (const pile of s.piles) {
      const [x, z] = spot(pile[0]!),
        i = free.findIndex(([a, b]) => Math.hypot(a - x, b - z) < 0.01);
      if (i >= 0) free.splice(i, 1);
    }
    h.clack(0.4, worldX(col[0]!));
    s.touched = now;
    if (s.piles.length >= 8 || s.piles.every((p) => p.length < 2)) return gather(now);
    s.piles.forEach((pile, n) => {
      const [x, z] = spot(pile[0]!),
        half = Math.ceil(pile.length / 2),
        low = pile.slice(0, half),
        top = pile.slice(half);
      free.sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z));
      const to = top.length ? free.shift() : undefined;
      if (!to) return void (next.push(pile), send(pile, x, z, now, 0));
      send(low, x, z, now, 0);
      send(top, to[0], to[1], now + n * 16, 0.045);
      next.push(low, top);
    });
    // nowhere left to put a half
    if (next.length === s.piles.length) return gather(now);
    s.piles = next;
  };
  const fly = (c: Chip, to: Home, at: number, ms: number, arc: number) => {
    c.from.copy(c.p);
    c.r0 = c.r;
    c.to = to;
    c.at = at;
    c.ms = ms;
    c.arc = arc;
    c.landed = false;
    c.mid = null;
    c.born = performance.now();
    if (!moving.includes(c)) moving.push(c);
  };
  /** halves side by side, then into each other */
  const riffleColumn = (col: Column, now: number) => {
    const half = Math.ceil(col.length / 2),
      x = worldX(col[0]!);
    if (h.reduced) return;
    col.forEach((c, k) => {
      const top = k >= half,
        lvl = top ? k - half : k,
        slot = Math.min(col.length - 1, top ? lvl * 2 + 1 : lvl * 2);
      fly(c, col[slot]!.home, now + 250 + slot * 30, 170, 0.03);
      c.mid = new THREE.Vector3(c.home.p.x, CH * (lvl + 0.5), c.home.p.z + (top ? -0.085 : 0.085));
    });
    h.clack(0.35, x);
    setTimeout(() => !h.signal.aborted && h.riffle(col.length, x), 250);
  };

  const pos = (ev: PointerEvent) => {
    const b = h.el.getBoundingClientRect();
    return [ev.clientX - b.left, ev.clientY - b.top] as const;
  };
  const on = (t: string, f: (ev: PointerEvent) => void) =>
    h.el.addEventListener(t, f as EventListener, { capture: true, signal: h.signal });
  on('pointerdown', (ev) => {
    if (ev.button || held || h.blocked()) return;
    const [x, y] = pos(ev),
      hit = under(x, y);
    if (!hit) return;
    ev.stopImmediatePropagation(); // or the camera would turn with it
    ev.preventDefault();
    try {
      h.el.setPointerCapture(ev.pointerId);
    } catch {
      /* a test's pointer */
    }
    const chips = hit.col.slice(hit.k),
      p = onPlane(x, y, new THREE.Vector3()),
      off = new THREE.Vector3();
    if (p) off.copy(chips[0]!.rest.p).sub(chips[0]!.mesh.worldToLocal(p)).setY(0);
    moving = moving.filter((c) => !has(chips, c)); // caught in the air
    held = {
      chips, column: hit.col, id: ev.pointerId, x, y, downX: x, downY: y, off,
      at: performance.now(), vx: 0, turn: 0, rattle: 0,
    };
    h.el.style.cursor = 'grabbing';
    h.clack(0.4, worldX(chips[0]!));
  });
  on('pointermove', (ev) => {
    if (held && ev.pointerId === held.id) {
      ev.stopImmediatePropagation();
      [held.x, held.y] = pos(ev);
      return;
    }
    if (ev.buttons || held) return;
    if (!h.blocked()) {
      const hit = !!under(...pos(ev));
      if (hit !== hot) h.el.style.cursor = hit ? 'grab' : '';
      hot = hit;
    }
  });
  let hot = false;
  const up = (ev: PointerEvent) => {
    if (!held || ev.pointerId !== held.id) return;
    ev.stopImmediatePropagation();
    const [x, y] = pos(ev);
    drop(ev.type === 'pointerup' && Math.hypot(x - held.downX, y - held.downY) < 8 && performance.now() - held.at < 280);
  };
  on('pointerup', up);
  on('pointercancel', up);
  on('lostpointercapture', up);

  const want = new THREE.Vector3();
  return {
    holding: () => !!held,
    active: () => !!held || moving.length > 0,
    /** any seat can riffle; its chips are in front of it anyway */
    riffle(seat: string) {
      const l = columns(seat).filter((c) => c.length >= 4 && !busy(c));
      if (l.length) riffleColumn(l.sort((a, b) => b.length - a.length)[0]!, performance.now());
      return l.length > 0;
    },
    /** something hit the table: every stack jumps, the near ones higher */
    hop(force: number, seats: readonly string[], near: string) {
      if (h.reduced) return;
      const now = performance.now(),
        slow = h.floaty() ? 2.4 : 1;
      for (const seat of seats)
        for (const col of columns(seat)) {
          if (busy(col)) continue;
          const k = force * (seat === near ? 1 : 0.4 + Math.random() * 0.2);
          col.forEach((c, i) => {
            const u = (i + 1) / col.length;
            fly(c, c.home, now, (150 + 170 * u * k) * slow, 0.02 + 0.13 * u * k * slow);
          });
        }
    },
    step(now: number, dt: number) {
      if (held && !held.chips.every(alive)) {
        held = null; // the game dealt this stack again: its new chips are already in place
        h.el.style.cursor = '';
      }
      if (split && !split.col.every(alive)) split = null;
      else if (split && !held) {
        if (split.piles.length > 1) {
          if (now - split.touched > REST_MS) gather(now);
        } else if (!split.col.some((c) => moving.includes(c))) split = null;
      }
      if (held) {
        const s = held,
          p = onPlane(s.x, s.y, want);
        if (p) {
          s.chips[0]!.mesh.worldToLocal(p).add(s.off);
          // it stays in your own corner: the further out, the less it follows
          const hx = s.chips[0]!.rest.p.x,
            hz = s.chips[0]!.rest.p.z,
            dx = p.x - hx,
            dz = p.z - hz,
            d = Math.hypot(dx, dz),
            k = d > 0.35 ? (0.35 + (d - 0.35) / (1 + (d - 0.35) * 2.2)) / d : 1;
          const px = s.chips[0]!.p.x;
          s.chips.forEach((c, i) => {
            const f = 1 - Math.exp(-dt * (i ? Math.max(14, 60 - i * 5) : 90));
            c.p.x += (hx + dx * k - c.p.x) * f;
            c.p.z += (hz + dz * k - c.p.z) * f;
            const loose = s.rattle * (h.reduced ? 0 : 0.012) * (0.5 + 0.5 * Math.sin(now * 0.05 + i * 2.1));
            c.p.y += (LIFT + CH * (i + 0.5) + loose * i - c.p.y) * f;
            c.r = c.home.r + s.rattle * 0.3 * Math.sin(now * 0.04 + i);
            write(c);
          });
          // shaking is a change of direction at speed
          const vx = (s.chips[0]!.p.x - px) / dt;
          s.rattle *= Math.exp(-dt * 6);
          if (Math.abs(vx) > 0.35) {
            if (s.vx && Math.sign(vx) !== Math.sign(s.vx) && now > s.turn) {
              s.turn = now + 45;
              s.rattle = Math.min(1, s.rattle + 0.5);
              h.clack(0.25 + 0.3 * s.rattle, worldX(s.chips[0]!));
            }
            s.vx = vx;
          }
        }
      }
      if (!moving.length) return;
      const next: Chip[] = [];
      let clacks = 0;
      for (const c of moving) {
        if (!alive(c)) continue;
        if (c.mid && now < c.at) {
          // first half of a riffle: over to its own pile
          const u = inOut(Math.max(0, Math.min(1, (now - c.born) / 200)));
          c.p.lerpVectors(c.from, c.mid, u);
          write(c);
          next.push(c);
          continue;
        }
        if (now < c.at) {
          next.push(c);
          continue;
        }
        if (c.mid) {
          c.from.copy(c.mid);
          c.mid = null;
        }
        const u = Math.min(1, (now - c.at) / c.ms);
        c.p.lerpVectors(c.from, c.to.p, c.arc ? u : out(u));
        if (c.arc) c.p.y += c.arc * 4 * u * (1 - u);
        else c.p.y = c.from.y + (c.to.p.y - c.from.y) * u * u; // falling
        c.r = c.r0 + (c.to.r - c.r0) * u;
        write(c);
        if (u < 1) next.push(c);
        else if (clacks++ < 2) h.clack(0.22 + Math.random() * 0.12, worldX(c));
      }
      moving = next;
    },
    dispose() {
      for (const c of [...moving, ...(held?.chips ?? []), ...(split?.col ?? [])]) {
        c.p.copy(c.home.p);
        c.r = c.home.r;
        write(c);
      }
      moving = [];
      held = split = null;
    },
  };
}
