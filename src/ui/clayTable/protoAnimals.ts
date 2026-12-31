/* PROTOTYPE (branch proto/animals): throwaway code, in memory only.
   Stare at a rival, throw peanuts at it, show a bluff. It changes faces and looks only: never a decision,
   and it never reads a rival's hidden cards, so a reaction cannot give them away. */
import type * as THREE from 'three';
import type { Card } from '../../engine/cards';
import { evaluateHand } from '../../engine/handEval';
import { makeMarks } from './protoMarks';
import { makePanel } from './protoPanel';
import { makePeanuts } from './protoPeanuts';
import type { makeScene } from './scene';
import { TUNE, type Mark } from './protoTypes';

type Table = ReturnType<typeof makeScene>;
type Face = Parameters<Table['face']>[1];
interface Temper {
  /** × the stare time; × the heat of a hit */
  nerve: number;
  fuse: number;
  /** what it does when it cracks under a stare */
  crack: [Face, Mark, string];
  /** what it does when a bluff is shown */
  bluff: [Face, Mark];
}
const T0: Temper = {
  nerve: 1,
  fuse: 1,
  crack: ['annoyed', 'sweat', 'quay đi'],
  bluff: ['annoyed', 'anger'],
};
const TEMPER: Record<string, Temper> = {
  da: { nerve: 2, fuse: 0.45, crack: ['neutral', 'dots', 'chán, nhìn chỗ khác'], bluff: ['neutral', 'dots'] },
  ca: { nerve: 0.8, fuse: 0.7, crack: ['scared', 'question', 'ngơ ngác'], bluff: ['scared', 'question'] },
  cao: { nerve: 1.5, fuse: 0.8, crack: ['smug', 'laugh', 'cười khẩy'], bluff: ['smug', 'laugh'] },
  soi: { nerve: 1.6, fuse: 1.1, crack: ['angry', 'anger', 'gầm gừ'], bluff: ['angry', 'anger'] },
  dien: { nerve: 1, fuse: 0.5, crack: ['happy', 'laugh', 'phá lên cười'], bluff: ['happy', 'laugh'] },
  'dai-gia': { nerve: 1.2, fuse: 1, crack: ['annoyed', 'dots', 'khó chịu'], bluff: ['annoyed', 'dots'] },
  tho: { nerve: 0.45, fuse: 0.8, crack: ['scared', 'sweat', 'sợ, cúi mặt'], bluff: ['scared', 'sweat'] },
  bay: { nerve: 1.4, fuse: 0.9, crack: ['smug', 'question', 'nhướn mày'], bluff: ['annoyed', 'question'] },
  nong: { nerve: 0.7, fuse: 1.8, crack: ['angry', 'anger', 'nổi nóng'], bluff: ['angry', 'anger'] },
};
const temper = (id: string) => TEMPER[id] ?? T0;
/** how many quick hits in a row before it throws back */
const PATIENCE: Record<string, number> = { nong: 2, ca: 3, soi: 3, bay: 3, dien: 3, cao: 4, 'dai-gia': 4, tho: 5, da: 6 };

export interface AnimalsHost {
  readonly T: Table;
  readonly root: HTMLElement;
  readonly stage: HTMLElement;
  readonly reduced: boolean;
  readonly signal: AbortSignal;
  name(id: string): string;
  pan(id: string): number;
  /** the voice of the ones that have one */
  grumble(id: string): void;
  knock(pan: number, vol: number, rate: number): void;
  flip(): void;
  /** the player's own cards and the board, once everyone else has folded to the player; null otherwise */
  wonByFold(): { mine: readonly Card[]; board: readonly Card[]; folded: readonly string[] } | null;
}

export function makeAnimals(h: AnimalsHost) {
  const { T, root, stage, signal } = h,
    { proto } = T,
    tune = TUNE,
    clamp = (x: number) => Math.max(0, Math.min(1, x));
  interface Mood {
    heat: number;
    doing: string;
    until: number;
    /** head knocked back: angle, speed, and which way */
    kick: number;
    kv: number;
    side: number;
    sulk: number;
    /** quick hits in a row, when the last one landed, and until when it is busy throwing back */
    combo: number;
    comboAt: number;
    busy: number;
    /** times it has thrown back since it last cooled down: 1 nut, then 2, then 3 */
    rounds: number;
    /** the heat bar eases towards the real heat */
    bar: number;
  }
  const moods = new Map<string, Mood>();
  const mood = (id: string) => {
    let m = moods.get(id);
    if (!m)
      moods.set(id, (m = { heat: 0, doing: '', until: 0, kick: 0, kv: 0, side: 1, sulk: 0, combo: 0, comboAt: 0, busy: 0, rounds: 0, bar: 0 }));
    return m;
  };
  // clips what follows a head out of the frame: a transform still counts as scrollable overflow, even at opacity 0
  const over = document.createElement('div');
  over.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:6';
  root.append(over);
  const marks = makeMarks(root, tune, h.reduced);
  const does = (id: string, words: string, ms = 2200) => {
    const m = mood(id);
    m.doing = words;
    m.until = performance.now() + ms;
  };
  const other = (id: string) => {
    const l = T.rivals.filter((x) => x !== id);
    return l[Math.floor(Math.random() * l.length)] ?? 'hero';
  };

  /** out of patience: it winds up, then throws one back, or a few when it is really hot */
  const retaliate = (id: string) => {
    const m = mood(id),
      now = performance.now();
    if (!tune.throwBack || now < m.busy) return;
    const n = Math.min(3, ++m.rounds);
    m.combo = 0;
    m.busy = now + 1100 + n * 170;
    m.heat = Math.min(m.heat, 0.7);
    T.look(id, T.headOf('hero'), 2200);
    T.face(id, id === 'dien' ? 'happy' : 'angry', 2000, 1.5);
    marks.show(id, id === 'dien' ? 'laugh' : 'anger', 1200);
    does(id, n > 1 ? `ném trả ${n} hạt` : 'ném trả', 2200);
    if (!h.reduced) m.kv -= 4; // leans back before the throw
    for (let i = 0; i < n; i++)
      setTimeout(() => !signal.aborted && nuts.throwBack(id), 380 + i * 170);
  };

  // ── peanuts ──
  const nuts = makePeanuts({
    scene: proto.scene,
    camera: proto.camera,
    el: stage,
    tune,
    reduced: h.reduced,
    signal,
    rivals: () => T.rivals,
    headOf: (id) => T.headOf(id),
    onThrow: () => h.knock(0.1, 0.16, 1.7),
    onKnock: (f, x) => h.knock(x / 2, 0.12 + f * 0.4, 1.9),
    onHero(from) {
      h.knock(0, 0.7, 1.5);
      T.nudge();
      T.face(from, 'happy', 2200, 1.4);
      T.lookAll(T.headOf('hero'), 1500, from);
      marks.show(from, 'laugh', 1500);
      does(from, 'trả đũa xong, hả dạ');
    },
    onHit(id, force) {
      const m = mood(id),
        t = temper(id),
        hitAt = performance.now();
      m.combo = hitAt - m.comboAt < 4000 ? m.combo + 1 : 1;
      m.comboAt = hitAt;
      m.heat = clamp(m.heat + (0.14 + force * 0.24) * t.fuse * tune.heat);
      if (!h.reduced) {
        m.kv += 3.5 + force * 6;
        m.side = Math.random() < 0.5 ? -1 : 1;
      }
      h.knock(h.pan(id), 0.45 + force * 0.4, 1.45);
      if (hitAt < m.busy) return; // already throwing back: a new hit must not wipe that reaction
      const lvl = m.heat;
      if (id === 'dien') T.face(id, 'happy', 1800, 1.4);
      else T.face(id, lvl > 0.7 ? 'angry' : lvl > 0.34 ? 'annoyed' : 'scared', 1500 + lvl * 1800, 1.5);
      marks.show(
        id,
        id === 'dien' ? 'laugh' : lvl > 0.7 ? 'anger' : lvl > 0.34 ? 'dots' : 'question',
        1300,
      );
      T.look(id, T.headOf('hero'), 1500 + lvl * 1500, 260); // it feels it first, then finds out who
      does(id, lvl > 0.7 ? 'cáu rồi' : lvl > 0.34 ? 'bực' : 'giật mình');
      if (lvl > 0.34) h.grumble(id);
      const witness = other(id);
      if (witness !== 'hero' && Math.random() < 0.6) {
        T.look(witness, T.headOf(id), 1300, 200);
        T.face(witness, 'happy', 1300);
      }
      if (m.combo >= (PATIENCE[id] ?? 4) || lvl >= 0.98) retaliate(id);
      else if (m.combo === 3) T.lookAll(T.headOf(id), 1200, id, 120); // the table notices the bullying
    },
  });

  // ── stare: press on a head and stay still ──
  let press: { id: string; x: number; y: number; at: number } | null = null,
    stare: { id: string; k: number; told: number; auto: boolean } | null = null;
  let stared = false,
    overHead = '';
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ring.setAttribute('viewBox', '0 0 48 48');
  ring.setAttribute('aria-hidden', 'true');
  ring.style.cssText =
    'position:absolute;left:0;top:0;width:52px;height:52px;pointer-events:none;opacity:0;transition:opacity 140ms cubic-bezier(0.23,1,0.32,1);z-index:6';
  ring.innerHTML =
    '<circle cx="24" cy="24" r="20" fill="none" stroke="#0009" stroke-width="6"/><circle cx="24" cy="24" r="20" fill="none" stroke="#ffe3a6" stroke-width="3.5" stroke-linecap="round" pathLength="1" stroke-dasharray="0 1" transform="rotate(-90 24 24)"/>';
  over.append(ring);
  const arc = ring.lastElementChild as SVGCircleElement;
  const at = (ev: PointerEvent) => {
    const b = stage.getBoundingClientRect();
    return [ev.clientX - b.left, ev.clientY - b.top] as const;
  };
  const headAt = (x: number, y: number) => {
    let best = '',
      near = Infinity;
    for (const id of T.rivals) {
      const p = T.headOf(id),
        [hx, hy, ok] = T.project(p.x, p.y, p.z),
        [, ty] = T.project(p.x, p.y + 0.24, p.z),
        d = Math.hypot(x - hx, y - hy);
      if (ok && d < Math.max(34, Math.abs(ty - hy) * 1.15) && d < near) [best, near] = [id, d];
    }
    return best;
  };
  // leaning in moves the other seats off screen, and their labels would land on this one's face
  const plates = root.querySelector<HTMLElement>('#plates')!;
  plates.style.transition = 'opacity 160ms cubic-bezier(0.23,1,0.32,1)';
  const begin = (id: string, auto = false) => {
    plates.style.opacity = '0';
    stare = { id, k: 0, told: 0, auto };
    proto.stare(T.headOf(id), tune.lean);
  };
  const end = () => {
    if (stare && stare.k < 1 && stare.told > 0) {
      T.face(stare.id, 'neutral', 600);
      does(stare.id, 'thở phào', 1400);
    }
    stare = press = null;
    proto.stare(null, 0);
    plates.style.opacity = '';
    ring.style.opacity = '0';
  };
  stage.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.button || nuts.holding()) return;
      const [x, y] = at(ev),
        id = headAt(x, y);
      if (id) press = { id, x, y, at: performance.now() };
    },
    { signal },
  );
  stage.addEventListener(
    'pointermove',
    (ev) => {
      const [x, y] = at(ev);
      if (!press) {
        if (!stared) overHead = ev.buttons ? '' : headAt(x, y);
        return;
      }
      if (Math.hypot(x - press.x, y - press.y) > (stare ? 60 : 10)) end(); // that is a camera drag
    },
    { signal },
  );
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    stage.addEventListener(k, () => press && end(), { signal });

  const crack = (id: string) => {
    const t = temper(id),
      [face, mark, words] = t.crack,
      m = mood(id);
    T.face(id, face, 2600, 1.5);
    marks.show(id, mark, 2000);
    does(id, words, 2600);
    m.heat = clamp(m.heat + (face === 'angry' || face === 'annoyed' ? 0.2 : 0.08) * t.fuse * tune.heat);
    // the angry ones keep glaring; the rest look away first
    if (face !== 'angry')
      T.look(id, Math.random() < 0.5 ? T.cardsOf(id) : T.headOf(other(id)), 2200, 120);
    h.grumble(id);
  };
  const stepStare = (now: number, dt: number) => {
    if (press && !stare && now - press.at > 110) begin(press.id);
    if (!stare) return;
    const { id } = stare,
      was = stare.k;
    stare.k = Math.min(1, was + (dt * 1000) / (tune.stareMs * temper(id).nerve));
    // being stared at is annoying the whole time, and keeps being so if you do not stop
    const sm = mood(id);
    sm.heat = clamp(sm.heat + (0.14 * temper(id).fuse * tune.heat + tune.cool) * dt);
    if (sm.heat >= 0.98) retaliate(id);
    if (was < 1) {
      T.look(id, T.headOf('hero'), 260); // refreshed every frame, so the idle glances cannot take it
      if (stare.told < 1 && stare.k > 0.12) {
        stare.told = 1;
        T.face(id, 'focused', 9000, 1.2);
        does(id, 'nhìn lại bạn', 9000);
      }
      if (stare.told < 2 && stare.k > 0.6) {
        stare.told = 2;
        marks.show(id, id === 'da' ? 'dots' : 'sweat', 900);
        does(id, 'bắt đầu nao', 9000);
      }
      if (stare.k >= 1) {
        stared = true;
        crack(id);
        if (stare.auto) setTimeout(() => stare?.auto && end(), 700);
      }
    }
    const p = T.headOf(id),
      [x, y] = T.project(p.x, p.y + 0.02, p.z);
    ring.style.opacity = stare.k < 1 ? '1' : '0';
    ring.style.transform = `translate(${x - 26}px,${y - 92}px)`;
    arc.setAttribute('stroke-dasharray', `${stare.k} 1`);
  };

  // ── show the bluff ──
  const show = document.createElement('button');
  show.type = 'button';
  show.id = 'khoe';
  show.textContent = 'Khoe bài';
  show.hidden = true;
  const next = root.querySelector<HTMLElement>('#next')!;
  next.before(show);
  /** judged on the player's own cards only, after the player chose to show them */
  const isBluff = (mine: readonly Card[], board: readonly Card[]) => {
    const [a, b] = mine as [Card, Card];
    if (board.length < 3) return a.rank !== b.rank && Math.min(a.rank, b.rank) < 10;
    if (a.rank === b.rank) return false;
    const v = evaluateHand([...mine, ...board]);
    if (v.category === 'high-card') return true;
    const own = [a, b].some((c) => board.some((x) => x.rank === c.rank));
    return (v.category === 'pair' || v.category === 'two-pair' || v.category === 'three-of-a-kind') && !own;
  };
  const react = (folded: readonly string[], bluff: boolean) => {
    T.rivals.forEach((id, i) => {
      const paid = folded.includes(id),
        [face, mark] = temper(id).bluff;
      setTimeout(() => {
        if (signal.aborted) return;
        if (bluff && paid) {
          T.face(id, face, 3200, 1.5);
          marks.show(id, mark, 2200);
          T.look(id, T.headOf('hero'), 2400);
          mood(id).heat = clamp(mood(id).heat + 0.3 * temper(id).fuse * tune.heat);
          does(id, 'bị lừa', 3200);
        } else {
          T.face(id, bluff ? 'happy' : 'neutral', 2200);
          if (!bluff && paid) marks.show(id, 'dots', 1300);
          does(id, bluff ? 'xem trò vui' : 'fold là đúng', 2400);
        }
      }, i * 90);
    });
    const loud = bluff && folded.find((id) => id === 'nong' || id === 'ca' || id === 'da');
    if (loud) h.grumble(loud);
  };
  let shown = false;
  show.addEventListener(
    'click',
    () => {
      const w = h.wonByFold();
      if (!w || shown) return;
      shown = true;
      show.hidden = true;
      T.setOpen(true);
      h.flip();
      T.lookAll(T.cardsOf('hero'), 1500, '', 260);
      const bluff = isBluff(w.mine, w.board);
      setTimeout(() => !signal.aborted && react(w.folded, bluff), h.reduced ? 0 : 750);
    },
    { signal },
  );

  // ── tuning panel ──
  const panel = makePanel(root, tune, {
    throwAt: (id) => nuts.throwAt(id),
    stareAt: (id) => begin(id, true),
    bluff: () => react(T.rivals, true),
    calm() {
      for (const [id, m] of moods) {
        m.heat = 0;
        T.face(id, 'neutral', 300);
      }
    },
  });

  // ── heat bar beside each head, and one short hint at a time ──
  const bars = new Map<string, { box: HTMLElement; fill: HTMLElement }>();
  const makeBar = (id: string) => {
    const box = document.createElement('div'),
      fill = document.createElement('div');
    box.className = 'proto-heat';
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText =
      'position:absolute;left:0;top:0;width:9px;height:52px;padding:2px;box-sizing:border-box;border-radius:6px;background:#140d09d9;box-shadow:0 0 0 1px #ffffff2e,0 2px 6px #0006;pointer-events:none;opacity:0;transition:opacity 160ms cubic-bezier(0.23,1,0.32,1);z-index:5';
    fill.style.cssText = 'width:100%;height:100%;border-radius:4px;transform-origin:50% 100%;transform:scaleY(0)';
    box.append(fill);
    over.append(box);
    const b = { box, fill };
    bars.set(id, b);
    return b;
  };
  const hint = document.createElement('div');
  hint.className = 'proto-hint';
  hint.style.cssText =
    'position:absolute;left:0;top:0;padding:5px 10px;border-radius:9px;background:#140d09e0;color:#ffeecb;font-size:13px;line-height:1.3;font-weight:600;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity 160ms cubic-bezier(0.23,1,0.32,1);z-index:7';
  over.append(hint);
  let picked = false;
  const drawHint = (u: ReturnType<typeof nuts.hud>) => {
    let words = '',
      x = u.x,
      y = u.y - 16;
    if (stare || root.dataset.load) words = '';
    else if (u.hand) words = 'Click để ném, click tô để cất';
    else if (!stared && overHead) {
      const p = T.headOf(overHead);
      words = 'Giữ chuột để nhìn chằm';
      [x, y] = T.project(p.x, p.y + 0.3, p.z);
    } else if (u.hover || !picked) words = 'Click để cầm đậu';
    hint.style.opacity = words ? '1' : '0';
    if (!words) return;
    if (hint.textContent !== words) hint.textContent = words;
    hint.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-100%)`;
  };

  let last = performance.now(),
    drawAt = 0;
  proto.after((now) => {
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
    last = now;
    stepStare(now, dt);
    nuts.step(now, dt);
    const hud = nuts.hud();
    if (hud.hand) picked = true;
    drawHint(hud);
    for (const id of T.rivals) {
      const m = mood(id);
      m.heat = Math.max(0, m.heat - tune.cool * dt);
      if (m.heat < 0.15) m.rounds = 0;
      if (m.heat > 0.5 && now > m.sulk && stare?.id !== id) {
        m.sulk = now + 3200 + Math.random() * 2500;
        T.face(id, 'annoyed', 2600);
        T.look(id, T.headOf('hero'), 1200);
      }
      // a knocked head: spring, damping 0.55, response 0.32 s; added on top of the pose of this frame
      if (Math.abs(m.kick) + Math.abs(m.kv) > 0.002) {
        const w = (2 * Math.PI) / 0.32;
        for (let i = 0; i < 4; i++) {
          m.kv += (-w * w * m.kick - 2 * 0.55 * w * m.kv) * (dt / 4);
          m.kick += m.kv * (dt / 4);
        }
        const j = proto.fig(id)?.joints;
        if (j && !h.reduced) {
          j.head.rotation.x -= m.kick * 0.9;
          j.head.rotation.z += m.kick * 0.5 * m.side;
        }
      }
      const p: THREE.Vector3 = T.headOf(id),
        [x, y, ok] = T.project(p.x, p.y, p.z),
        r = Math.abs(T.project(p.x, p.y + 0.24, p.z)[1] - y);
      // beside the head, on the side facing the middle for the last seat: the top right has buttons
      const b = bars.get(id) ?? makeBar(id);
      m.bar += (m.heat - m.bar) * (h.reduced ? 1 : 1 - Math.exp(-dt * 12));
      b.box.style.opacity = ok && !stare && (m.bar > 0.03 || hud.aim === id) ? '1' : ok && stare?.id === id ? '1' : '0';
      b.box.style.transform = `translate3d(${x - 1.25 * r - 10}px,${y - 26}px,0)`;
      b.fill.style.transform = `scaleY(${m.bar.toFixed(3)})`;
      b.fill.style.backgroundColor = `hsl(${Math.round(46 - 42 * m.bar)} 92% 58%)`;
      marks.place(id, x + (x > stage.clientWidth * 0.8 ? -1.7 : 1.2) * r, y - r * 0.15, ok);
    }
    if (now > drawAt) {
      drawAt = now + 200;
      const w = h.wonByFold();
      if (!w) shown = false;
      show.hidden = !w || shown;
      if (w && !shown) show.textContent = isBluff(w.mine, w.board) ? 'Khoe bài bluff' : 'Khoe bài';
      panel.draw(
        T.rivals.map((id) => {
          const m = mood(id);
          return { id, name: h.name(id), heat: m.heat, doing: now < m.until ? m.doing : '' };
        }),
      );
    }
  });

  return {
    dispose() {
      panel.dispose();
      marks.dispose();
      nuts.dispose();
      over.remove();
      show.remove();
    },
  };
}
