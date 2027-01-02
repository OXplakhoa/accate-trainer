import { loadClay, chipGeo, shX, shY } from './clay';
import { KNOCK, makeScene } from './scene';
import { cardBack } from './backs';
import { setSkin } from '../drill3d/scene/skin';
import { antesLandMs } from '../drill3d/scene/tableMotion';
import { rate, onTouch, resetFlights, stage, type Touch } from '../drill3d/scene/flights';
import type { LiveSceneDetails, SceneTableSnapshot } from '../drill3d/contract';
import { say, setVoices, speaks, stopVoices } from './voice';
import { setSound, setAmbRoom, stopSound, table as snd } from './sound';
import { closeAudio, setMuted } from './audio';
import { makeCoach, type CoachDeps } from './coach';
import { makeCoachUi, type Kind, type Level } from './coachUi';
import {
  keepOffer,
  planNext,
  planPay,
  sameHand,
  samePicture,
  words,
  type Next,
  type Pay,
} from './change';
import { SHELL } from './shell';
import { makeAnimals } from './protoAnimals'; // PROTOTYPE
import { uncalled, winLines } from './winReason';
import * as G from '../sandbox/controller';
import { buildSandboxTableView } from '../sandbox/tableView';
import { toLiveSceneSnapshot } from '../liveSandbox3d/snapshot';
import type { CoachLevel, SandboxSessionState } from '../sandbox/types';
import type { ChipCounts, CoachAction, Denomination, HandTimelineEvent } from '../../engine';
import { ROOMS, SEAT_NAMES_VI as NAME } from '../table3d/cast';
import { keepKeyboardFocus } from '../table3d/keyboardFocus';
import './clayTable.css';

/** the table always draws a live hand, never the drill's bare demo spot */
type Spot = SceneTableSnapshot & { readonly live: LiveSceneDetails };

export interface ClayTableOptions extends Pick<CoachDeps, 'payload' | 'graded'> {
  readonly session: SandboxSessionState;
  readonly reduced: boolean;
  /** the table moved the hand on: the owner stores it, and hands it back through `sync` */
  commit(next: SandboxSessionState): void;
  /** a whole new session with 500 for everyone, on the current settings */
  fresh(): SandboxSessionState;
  setLevel(level: CoachLevel): void;
  /** play without the 50 cap, from the next hand on; left out where the house rule is fixed */
  readonly setUncapped?: ((uncapped: boolean) => void) | undefined;
  webglFailed(): void;
  open(what: ClayDialog): void;
}
/** pages the owner keeps and the table only has a button for */
export type ClayDialog = 'review' | 'exchange' | 'ledger' | 'seats' | 'practice' | 'settings';
export interface ClayTable {
  /** the owner changed the session (settings, exchange, a player joined) */
  sync(next: SandboxSessionState): void;
  /** a dialog lies over the table: nobody acts, and the keys belong to the dialog */
  setPaused(v: boolean): void;
  dispose(): void;
}

const DENOMS = [5, 10, 50, 100] as const;
type ActionEvent = Extract<HandTimelineEvent, { type: 'player-action' }>;
const THUMB = import.meta.glob<string>('./assets/themes/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default',
});
const GROUPS: Record<string, [string, string][]> = {
  phong: ROOMS,
  so: [
    ['tat', 'Tắt'],
    ['tu', 'Tự tính'],
    ['hien', 'Hiện số'],
  ],
  bang: [
    ['thuoc', 'Thước'],
    ['phieu', 'Phiếu'],
  ],
  cap: [
    ['50', '50'],
    ['khong', 'Không cap'],
  ],
  xem: [
    ['tat', 'Tắt'],
    ['bat', 'Bật'],
  ],
};
const TITLE: Record<string, string> = {
  phong: 'Theme',
  so: 'Bảng số',
  bang: 'Kiểu bảng số',
  cap: 'Cap mỗi vòng',
  xem: 'Xem bài người khác sau khi fold',
};
/** these live in the session settings, so the browser must not remember a second copy */
const OWNED = new Set(['so', 'cap']);
const capOf = (x: SandboxSessionState) =>
  (x.pendingSettings ?? x.appliedSettings).uncapped ? 'khong' : '50';
/** each theme has the button material that suits it */
const SKIN: Record<string, string> = {
  lounge: 'gach',
  cellar: 'giay',
  train: 'gach',
  cafe: 'giay',
  mua: 'phan',
  living: 'gach',
  rooftop: 'phan',
  viahe: 'gach',
};
const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
const LEVEL: Record<CoachLevel, Level> = { off: 'tat', self: 'tu', show: 'hien' };
const COACH: Record<Level, CoachLevel> = { tat: 'off', tu: 'self', hien: 'show' };
const STORE = 'accate-ban';

/** The clay table. It owns its page, sounds and listeners; `dispose` gives all of them back. */
export async function mountClayTable(
  host: HTMLElement,
  opts: ClayTableOptions,
  cancelled: AbortSignal,
): Promise<ClayTable | null> {
  await loadClay();
  if (cancelled.aborted) return null;
  const root = document.createElement('div');
  root.className = 'clay-table';
  root.dataset.panel = 'shut';
  root.dataset.turn = 'no';
  root.dataset.load = '1';
  root.innerHTML = SHELL;
  host.append(root);
  const $ = <E extends HTMLElement = HTMLElement>(id: string) => root.querySelector<E>(`#${id}`)!;
  /** every listener and timer hangs on these two, so leaving the table leaves nothing behind */
  const life = new AbortController(),
    signal = life.signal;
  const timers = new Set<number>();
  let gone = false,
    paused = false;
  const wait = (f: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      f();
    }, ms);
    timers.add(id);
    return id;
  };
  const pick: Record<string, string> = {
    phong: 'lounge',
    am: 'phong',
    so: LEVEL[opts.session.appliedSettings.coachLevel],
    bang: 'thuoc',
    cap: capOf(opts.session),
    xem: 'tat',
  };
  try {
    const old = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, unknown>;
    for (const k in GROUPS) {
      const v = old[k];
      if (!OWNED.has(k) && typeof v === 'string' && GROUPS[k]!.some(([x]) => x === v)) pick[k] = v;
    }
    if (old.am === 'ban') pick.am = 'ban';
  } catch {
    /* private mode, or a broken entry: the defaults stand */
  }
  const label = (k: string) => GROUPS[k]!.find(([v]) => v === pick[k])![1];
  const reduced = opts.reduced;

  // ── the hand ─────────────────────────────────────────────────
  let s = opts.session;
  setMuted(s.appliedSettings.audio.muted);
  /** sessions this table made itself: when the owner hands one back late, it is old news */
  const sent = new WeakSet<SandboxSessionState>([s]);
  /** coming back to a hand already under way: its past makes no sound */
  const underWay = !!s.hand?.timeline.some((e) => e.type === 'player-action');
  let prevSpot: Spot | null = null,
    spot: Spot | null = null,
    heard = underWay ? s.hand!.timeline.length : 0,
    heardHand = underWay ? s.handNumber : -1,
    waitUntil = 0,
    dealing = !underWay,
    foldAsk = false,
    allinAsk = false,
    shuffling = false;
  const viewOf = (x: SandboxSessionState) =>
    toLiveSceneSnapshot(
      buildSandboxTableView(
        x,
        G.getHeroActionValidation(x).callAmount ?? 0,
        reduced,
        pick.xem === 'bat',
      ),
    ) as Spot;
  const sum = (c?: Partial<ChipCounts> | null) => DENOMS.reduce((n, d) => n + d * (c?.[d] ?? 0), 0);
  const seatOf = (id: string) => s.hand?.seats.find((x) => x.playerId === id);
  const pan = (id: string) =>
    id === 'hero' ? 0 : Math.max(-0.8, Math.min(0.8, (T.layout(id)?.characterPos[0] ?? 0) / 2.6));
  /* the shared builders read the skin while they build, so it goes on first */
  setSkin({ clay: true, cardBack, chip: chipGeo, shoulderX: shX, shoulderY: shY });
  const T = makeScene($('stage'), opening(viewOf(s)) ?? viewOf(s), reduced, (st) => {
    root.dataset.gl = st;
    if (st === 'dead') opts.webglFailed();
    $('loading').textContent =
      st === 'lost' ? 'Card đồ họa vừa ngắt, đang bày lại bàn' : 'Đang bày bàn';
  });

  /** everyone is all-in: the engine jumps straight to the end, the table still turns one street at a time */
  let queue: Spot[] = [];
  // ── Bảng số ──
  const coach = makeCoach({
    payload: opts.payload,
    graded: (r, g) => {
      if (pick.so === 'tu') opts.graded(r, g);
    },
    changed: () => coachUi?.draw(),
  });
  const coachUi = makeCoachUi({
    root: $('coach'),
    name: (id) => NAME[id] ?? id,
    turn: () => coach.turn,
    answer: (a) => coach.answer(a),
    layout: () => {
      paint();
      shift();
    },
    tick: () => snd.playTick(),
    playing: () => s.hand?.phase === 'betting' || s.hand?.phase === 'awaiting-payout',
  });
  function act(next: SandboxSessionState, a: CoachAction) {
    if (next === s) return;
    coach.act(a);
    set(next);
  }
  /** house rule D4: the engine deals and turns the flop in one step; the table shows the deal first, then the flop, then the betting */
  function opening(v: Spot): Spot | null {
    const t = s.hand?.timeline ?? [],
      i = t.findIndex((e) => e.type === 'street-dealt');
    if (i < 0 || t.length !== i + 1 || s.hand?.board.length !== 3) return null;
    return {
      ...v,
      board: [],
      live: {
        ...v.live,
        street: 'preflop',
        timelineLength: i,
        seats: v.live.seats.map((q) => ({ ...q, isActor: false })),
      },
    };
  }
  function runOut(was: SandboxSessionState, next: SandboxSessionState): Spot[] | null {
    const a = was.hand,
      b = next.hand,
      P = spot;
    if (!a || !b || !P?.live || was.handNumber !== next.handNumber || queue.length) return null;
    const from = a.board.length,
      to = b.board.length,
      F = viewOf(next);
    if (to <= from || (to === (from || 2) + 1 && !F.live.payoutTransfers.length)) return null;
    const who = a.activePlayerId,
      L = P.live,
      zero = { 5: 0, 10: 0, 50: 0, 100: 0 };
    let n = L.timelineLength;
    const act = b.timeline.slice(n).find((e): e is ActionEvent => e.type === 'player-action'),
      chips: ChipCounts = act && 'chips' in act.action ? act.action.chips : zero;
    const plus = (x: ChipCounts | undefined, y: ChipCounts, k: number): ChipCounts => ({
      5: (x?.[5] ?? 0) + k * y[5],
      10: (x?.[10] ?? 0) + k * y[10],
      50: (x?.[50] ?? 0) + k * y[50],
      100: (x?.[100] ?? 0) + k * y[100],
    });
    const seats = L.seats.map((q) =>
      q.id !== who
        ? q
        : {
            ...q,
            status: act?.action.type === 'fold' ? 'folded' : q.status,
            streetChips: plus(q.streetChips, chips, 1),
            stackChips: plus(q.stackChips, chips, -1),
          },
    );
    if (seats.some((q) => DENOMS.some((d) => (q.stackChips?.[d] ?? 0) < 0))) return null;
    const pot = P.pot + sum(chips),
      potChips = plus(L.potChips, chips, 1),
      still = seats.map((q) => ({ ...q, streetChips: zero }));
    const out: Spot[] = [{ ...P, pot, live: { ...L, seats, potChips, timelineLength: ++n } }];
    for (const [len, street] of [
      [3, 'flop'],
      [4, 'turn'],
      [5, 'river'],
    ] as const)
      if (len > from && len <= to)
        out.push({
          ...P,
          pot,
          board: F.board.slice(0, len),
          live: { ...L, street, seats: still, potChips, timelineLength: ++n },
        });
    return out;
  }
  function show(v: Spot, had = false) {
    prevSpot = spot;
    spot = v;
    stage.from = had ? T.stagedAt() : null;
    T.update(v);
    hear(queue.length ? v.live.timelineLength : Infinity);
    stage.from = null;
    paint();
  }
  function set(next: SandboxSessionState, mine = true) {
    if (next === s) return;
    sent.add(next);
    const had = sum(s.stagedChips) > 0 && sum(next.stagedChips) === 0;
    const fresh = !s.hand || !sameHand(s, next),
      run = fresh ? null : runOut(s, next);
    if (fresh) tellAt = potUntil = 0; // an all-in that was cut off must not keep the next result waiting
    s = next;
    const v = viewOf(s),
      first = fresh ? opening(v) : null;
    if (run) {
      tellAt = Infinity;
      queue = [...run, v];
    } else queue = first ? [first, v] : [];
    show(queue.shift() ?? v, had);
    T.setStaged(s.stagedChips, sum(s.stagedChips));
    T.setHeld(v.heroCards);
    if (mine) opts.commit(next);
  }
  /** landing time of a chip or card in the current motion style, so sound meets picture */
  const land = (ms: number) => ms / rate();
  const later = (ms: number, f: () => void) => wait(f, reduced ? 0 : ms);
  function hear(upTo = Infinity) {
    const h = s.hand;
    if (!h) return;
    if (heardHand !== s.handNumber) {
      heardHand = s.handNumber;
      heard = 0;
    }
    for (; heard < Math.min(upTo, h.timeline.length); heard++) react(h.timeline[heard]!);
  }
  /** every sound of cards and chips hangs on the move itself; `quiet` = nothing is moving (reduced motion, or the game snapped), so play at once */
  let allIn = '';
  let batch: (Touch & { pan: number })[] = [];
  onTouch((t) => {
    const at = Math.max(-0.8, Math.min(0.8, t.x / 2.6)),
      big = !!t.seat && t.seat === allIn;
    if (t.kind === 'deal') snd.playCardDeal(1, at);
    else if (t.kind === 'board') snd.playCardDeal(1, at);
    else if (t.kind === 'turn' || t.kind === 'reveal') snd.playCardFlip(at);
    else if (t.kind === 'spread') snd.playShowdown();
    else if (t.kind === 'fold') snd.playMuck(at);
    else if (t.kind === 'push') {
      if (big) snd.playAllInPush(at);
    } else if (t.kind === 'bet') {
      if (big) {
        snd.playAllIn(t.chips, at);
        T.nudge();
        allIn = '';
      } else snd.playChips(t.chips, { pan: at });
    } else {
      if (!batch.length)
        queueMicrotask(() =>
          wait(() => {
            const l = batch;
            batch = [];
            if (l[0]!.kind === 'payout') {
              snd.playPotPush(l.map((x) => ({ chips: x.chips, pan: x.pan })));
              if (l.some((x) => x.seat === 'hero')) later(160, () => snd.playPayoutFanfare());
            } else snd.playChipStack(Math.min(8, 2 + l.length), 0);
          }, 12),
        );
      batch.push({ ...t, pan: at });
    }
  });
  function react(e: HandTimelineEvent) {
    const now = performance.now(),
      quiet = !T.busy(),
      hold = (ms: number) => {
        waitUntil = Math.max(waitUntil, now + ms);
      };
    switch (e.type) {
      case 'ante-collected':
        if (quiet) snd.playChip(5);
        else {
          potWas = 0;
          const down = land(antesLandMs(e.playerIds.length));
          potUntil = now + down;
          wait(paint, down + 10);
        }
        hold(500);
        break;
      case 'cards-dealt':
        dealing = true;
        if (quiet) snd.playCardDeal(1);
        hold(900);
        break;
      case 'street-dealt':
        if (quiet) snd.playCardFlip();
        T.lookAll(T.cardsOf('hero').set(0, 0.05, -0.26), 1500);
        T.setPush(0.5);
        later(land(560) + 500, () => T.setPush(0));
        hold(Math.max(1000, land(560) + 200));
        break;
      case 'player-action': {
        const p = e.playerId,
          a = e.action.type,
          big = e.isAllIn || e.addedAmount >= 40,
          at = pan(p);
        if (p === 'hero') T.act(a, !!stage.from);
        if (a === 'check') later(KNOCK[0] - 15, () => snd.playCheck(at));
        else if (a === 'fold') {
          if (quiet) snd.playMuck(at);
          T.face(p, 'annoyed', 1300);
        } else {
          const chips = 'chips' in e.action ? e.action.chips : undefined;
          if (e.isAllIn) {
            allIn = p;
            T.setPush(1);
            say(p, 'allin', at, quiet ? 250 : 520);
          } else if (big && a === 'raise' && Math.random() < 0.4)
            say(p, 'raise', at, quiet ? 200 : 450);
          if (quiet) {
            allIn = '';
            if (e.isAllIn) snd.playAllIn(chips, at);
            else snd.playChips(chips, { pan: at });
          }
        }
        if (a === 'bet' || a === 'raise') {
          T.lookAll(T.headOf(p), big ? 2200 : 1300, p, 420);
          if (p !== 'hero') {
            T.look(p, T.headOf('hero'), 1600, 500);
            T.face(p, big ? 'smug' : 'focused', 2000);
          }
          if (big) {
            for (const id of T.rivals)
              if (id !== p && seatOf(id)?.status === 'active')
                later(300 + Math.random() * 500, () =>
                  T.face(id, Math.random() > 0.5 ? 'scared' : 'focused', 1800),
                );
            T.setPush(1);
            hold(700);
          }
        }
        if (big) later(1700, () => T.setPush(0));
        break;
      }
      case 'showdown':
        T.setOpen(true);
        {
          const w = reduced ? 0 : quiet ? 300 : land(270) + land(340) * 0.8 + 120;
          tellAt = now + w;
          wait(paint, w + 10);
          potWas = prevSpot?.pot ?? 0;
          potUntil = now + (reduced || quiet ? 0 : land(270));
        }
        if (quiet) snd.playShowdown();
        hold(1500);
        break;
      case 'fold-win':
        if (!quiet && !reduced) {
          potWas = prevSpot?.pot ?? 0;
          potUntil = now + land(270);
          wait(paint, land(270) + 10);
        }
        break;
      case 'payout-settled': {
        if (quiet)
          snd.playPotPush(e.transfers.map((t) => ({ chips: t.chips, pan: pan(t.playerId) })));
        const win = new Set(e.transfers.map((t) => t.playerId));
        const first = [...win][0] as string;
        T.lookAll(T.headOf(first), 2400, first);
        later(
          quiet ? 0 : land(e.transfers.length && s.hand?.outcome?.kind !== 'fold-win' ? 300 : 330),
          () => {
            for (const id of T.rivals) {
              if (win.has(id)) T.face(id, 'happy', 3200);
              else if (seatOf(id)?.status !== 'folded') T.face(id, 'annoyed', 2400);
            }
          },
        );
        /* faces answer the cards, not the other way round */ {
          const l = [...win] as string[],
            w = l.find(speaks),
            sad = (T.rivals as readonly string[]).filter(
              (id) =>
                speaks(id) &&
                !win.has(id) &&
                ['active', 'all-in'].includes(seatOf(id)?.status ?? ''),
            );
          if (w) say(w, 'win', pan(w), quiet ? 300 : 650);
          else if (sad.length && s.hand?.outcome?.kind !== 'fold-win' && Math.random() < 0.5) {
            const id = sad[Math.floor(Math.random() * sad.length)]!;
            say(id, 'lose', pan(id), l.includes('hero') ? 1500 : 800);
          }
        }
        hold(900);
        break;
      }
    }
  }
  let turnKey = '',
    thinkUntil = 0;
  function step(now: number) {
    if (paused || shuffling || root.dataset.gl || document.hidden || coachUi.reading) return;
    const h = s.hand; // the table waits while you read the answer
    if (dealing && !T.busy()) {
      dealing = false;
      if (peekWaits) lift();
      paint();
    }
    if (!h || T.busy() || now < waitUntil) return;
    if (queue.length) {
      show(queue.shift()!);
      if (!reduced) waitUntil = Math.max(waitUntil, now + Math.max(1600, land(560) + 350));
      return;
    }
    if (h.phase === 'awaiting-payout') {
      waitUntil = now + 500;
      set(G.settleAwaitingPayout(s));
      return;
    }
    if (h.phase !== 'betting') return;
    const key = `${s.handNumber}:${h.timeline.length}`;
    if (key !== turnKey) {
      turnKey = key;
      const who = h.activePlayerId;
      thinkUntil = now + 520 + Math.random() * 620;
      if (who === 'hero') {
        if (pick.so !== 'tat') {
          coachTurn(h);
          coach.begin(s, key);
        }
        T.lookAll(T.headOf('hero'), 1500);
        snd.playHeroTurn();
      } else if (who) T.look(who, T.cardsOf(who), 620);
      paint();
    }
    if (h.activePlayerId !== 'hero' && now > thinkUntil) set(G.stepOneBotTurn(s));
  }
  /** the coach asks about the pot a call can win (D52), the same number the table shows and the grading uses */
  function coachTurn(h: NonNullable<SandboxSessionState['hand']>) {
    const v = G.getHeroActionValidation(s);
    coachUi.begin(h, v.callAmount ?? 0, v.callablePot ?? potNow());
  }
  /** what the button under the result does: deal, rebuy, or swap for a 5 chip. `gate` is the table between hands once you took an offer */
  let gate: SandboxSessionState | null = null,
    nextFor: SandboxSessionState | null = null,
    nextPlan: Next | null = null;
  function upNext(): Next {
    const at = gate ?? s;
    if (nextFor !== at || !nextPlan) {
      nextFor = at;
      nextPlan = planNext(at);
    }
    return nextPlan;
  }
  /**
   * `make` runs after the shuffle, so a setting changed meanwhile is not undone by the new hand.
   * If the owner loaded another hand or session during the shuffle, there is nothing left to deal.
   */
  function deal(make: () => SandboxSessionState | null) {
    const from = s;
    shuffling = true;
    coach.clear();
    paint();
    spaceUp(); // Space still held down from the last hand must not count as held in the next one
    T.setPeek(false);
    snd.playMuck(0);
    T.shuffle(
      () => {
        shuffling = false;
        if (!sameHand(from, s)) return paint();
        const next = make();
        if (!next) return paint();
        gate = nextFor = nextPlan = null;
        heardHand = -1;
        turnKey = '';
        set(next);
      },
      () => snd.playShuffle(),
    );
  }
  function nextHand() {
    if (shuffling || s.hand?.phase !== 'complete') return;
    let p = upNext();
    if (p.kind === 'rebuy' || p.kind === 'swap') {
      if (p.kind === 'swap') snd.playChipStack(3, 0);
      gate = p.apply();
      p = upNext();
    }
    if (p.kind === 'go')
      deal(() => {
        const q = upNext();
        return q.kind === 'go' ? q.next : null;
      });
    else paint();
  }
  /** a new table is a new 500 for everyone, so it only ever comes from its own button */
  function newTable() {
    if (!shuffling && s.hand?.phase === 'complete') deal(opts.fresh);
  }

  // ── your turn ────────────────────────────────────────────────
  let payFor: SandboxSessionState | null = null,
    payPlan: Pay | null = null;
  const payNow = (need: number) => {
    if (payFor !== s) {
      payFor = s;
      payPlan = planPay(s, need);
    }
    return payPlan;
  };
  function doMain() {
    const v = G.getHeroActionValidation(s);
    foldAsk = allinAsk = false;
    if (v.canCheck) return act(G.performHeroAction(G.clearStagedChips(s), 'check'), 'check');
    const n = v.canConfirmCall ? s : payNow(v.callAmount ?? 0)?.next;
    if (n) act(G.performHeroAction(n, 'call'), 'call');
  }
  function doRaise() {
    const v = G.getHeroActionValidation(s);
    foldAsk = allinAsk = false;
    if (v.canConfirmBet) act(G.performHeroAction(s, 'bet'), 'bet');
    else if (v.canConfirmRaise) act(G.performHeroAction(s, 'raise'), 'raise');
  }
  /** the whole stack, if the rules let it go in now: as a call when it is short, else as a bet or raise */
  const wholeStack = () => {
    const v = G.getHeroActionValidation(s),
      st = seatOf('hero'),
      ra = v.legalActions;
    if (!st || !ra) return null;
    if (v.isCallAllIn) return { how: 'call' as const, chips: sum(st.stack) };
    const top = (st.streetContribution ?? 0) + sum(st.stack),
      max = ra.canBet ? ra.betRange?.max : ra.canRaise ? ra.raiseRange?.max : null;
    return max === top
      ? { how: ra.canBet ? ('bet' as const) : ('raise' as const), chips: sum(st.stack) }
      : null;
  };
  function doAllIn() {
    const a = wholeStack();
    if (!a) return;
    if (a.how === 'call') return doMain();
    if (!allinAsk) {
      snd.playTick(0.45);
      allinAsk = true;
      foldAsk = false;
      paint();
      return;
    }
    foldAsk = allinAsk = false;
    const stack = seatOf('hero')!.stack;
    let n = G.clearStagedChips(s);
    for (const d of DENOMS) for (let i = 0; i < stack[d]; i++) n = G.stageChip(n, d);
    // the chips have to lie on the felt before they are pushed in, or the scene has nothing to move
    set(n);
    act(G.performHeroAction(n, a.how), a.how);
  }
  function doFold() {
    const v = G.getHeroActionValidation(s);
    if (v.foldNeedsConfirm && !foldAsk) {
      snd.playTick(0.45);
      foldAsk = true;
      allinAsk = false;
      paint();
      return;
    }
    foldAsk = allinAsk = false;
    act(G.performHeroAction(G.clearStagedChips(s), 'fold'), 'fold');
  }

  /** the wheel adds the chip you used last; it only ever touches the bet you are still preparing */
  let wheelChip: Denomination = 10;
  function addChip(d: Denomination) {
    foldAsk = allinAsk = false;
    const before = sum(s.stagedChips);
    set(G.stageChip(s, d));
    if (sum(s.stagedChips) > before) snd.playChip(d);
    paint();
    return sum(s.stagedChips) > before;
  }
  const chipBtns = new Map<Denomination, HTMLButtonElement>();
  /** hold to repeat: a click is one step; after 380 ms the step repeats and speeds up until you let go or it says there is nothing left */
  let pressed: HTMLElement | null = null,
    letGo = () => {};
  function repeat(el: HTMLButtonElement, act: (held: boolean) => boolean) {
    let held = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || el.disabled) return;
      letGo();
      held = false;
      pressed = el;
      let gap = 170,
        t = 0;
      const tick = () => {
        held = true;
        el.dataset.rep = '1';
        if (root.dataset.turn !== 'yes' || !act(true)) {
          clearTimeout(t);
          return;
        }
        gap = Math.max(70, gap * 0.88);
        t = window.setTimeout(tick, gap);
      };
      const off = (e?: Event) => {
        if (e?.type === 'blur' && e.target !== window) return;
        clearTimeout(t);
        delete el.dataset.rep;
        for (const k of ENDS) removeEventListener(k, off, true);
        letGo = () => {};
        if (pressed === el) {
          pressed = null;
          paint();
        }
      };
      letGo = off;
      for (const k of ENDS) addEventListener(k, off, { capture: true, signal });
      t = window.setTimeout(tick, 380);
    });
    el.addEventListener('click', (e) => {
      const was = held;
      held = false;
      if (was && e.detail) return;
      act(false);
    }); // the click that ends a hold is not one more chip; Enter (detail 0) always is
  }
  const ENDS = ['pointerup', 'mouseup', 'pointercancel', 'blur', 'visibilitychange'];
  /** holding a chip: keep laying it, then the next bigger one you still have, and never past the most you may put in */
  function addMore(d: Denomination) {
    const st = seatOf('hero'),
      left = (x: Denomination) => (st?.stack[x] ?? 0) - s.stagedChips[x],
      x = DENOMS.find((y) => y >= d && left(y) > 0);
    if (!x) return false;
    const ra = G.getHeroActionValidation(s).legalActions,
      max = ra?.canBet ? ra.betRange?.max : ra?.canRaise ? ra.raiseRange?.max : null;
    if (max != null && (st?.streetContribution ?? 0) + sum(s.stagedChips) + x > max) return false;
    return addChip(x);
  }
  for (const d of DENOMS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `chip c${d}`;
    b.id = `chip-${d}`;
    b.innerHTML = `<i><b>${d}</b></i><small></small>`;
    repeat(b, (held) => {
      wheelChip = d;
      return held ? addMore(d) : addChip(d);
    });
    $('chips').append(b);
    chipBtns.set(d, b);
  }
  const undo = () => {
    if (!sum(s.stagedChips)) return false;
    foldAsk = allinAsk = false;
    snd.playUndo();
    set(G.unstageLastChip(s));
    return sum(s.stagedChips) > 0;
  };
  repeat($<HTMLButtonElement>('undo'), undo);
  $('main').onclick = doMain;
  $('raise').onclick = doRaise;
  $('allin').onclick = doAllIn;
  $('fold').onclick = doFold;
  $('next').onclick = nextHand;
  $('new').onclick = newTable;

  let resultFor = '',
    live = false;
  const keepFocus = keepKeyboardFocus(root, ['next', 'main'], signal);
  function paint() {
    const h = s.hand,
      v = G.getHeroActionValidation(s),
      mine =
        !!h &&
        h.phase === 'betting' &&
        h.activePlayerId === 'hero' &&
        !queue.length &&
        !shuffling &&
        !dealing &&
        !coachUi.reading,
      st = seatOf('hero'),
      over = h?.phase === 'complete' && !shuffling;
    if (!h || h.phase === 'betting') T.setOpen(false);
    root.dataset.turn = mine ? 'yes' : 'no';
    cover();
    for (const [d, b] of chipBtns) {
      const left = (st?.stack[d] ?? 0) - (s.stagedChips[d] ?? 0);
      b.querySelector('small')!.textContent = String(left);
      b.disabled = !mine || (left < 1 && b !== pressed);
      b.toggleAttribute('data-wheel', d === wheelChip);
      b.setAttribute('aria-label', `Chip ${d}, còn ${left}`);
    }
    const staged = v.stagedValue;
    $<HTMLButtonElement>('undo').disabled = !mine || (staged === 0 && pressed !== $('undo'));
    $('undo-n').textContent = String(staged);
    if (mine) {
      /* off turn the dock is fading out: its words must not change on the way */
      const pay = v.canCheck || v.canConfirmCall ? null : payNow(v.callAmount ?? 0),
        blocked = !v.canCheck && !v.canConfirmCall && !pay,
        sw = pay?.swap;
      $<HTMLButtonElement>('main').disabled = blocked;
      $('swap').hidden = !sw && !blocked;
      $('swap').textContent = sw
        ? `Đổi ${words(sw.give)} với ${sw.who === 'pot' ? 'pot' : NAME[sw.who]} lấy ${words(sw.get)}, rồi call`
        : blocked
          ? 'Không ai đủ chip lẻ để đổi cho bạn call'
          : '';
      $('main-t').textContent = v.canCheck
        ? 'Check'
        : v.isCallAllIn
          ? 'Call all-in'
          : sw
            ? 'Đổi + Call'
            : 'Call';
      $('main-n').textContent = v.canCheck || !v.callAmount ? '' : String(v.callAmount);
      const ra = v.legalActions,
        can = v.canConfirmBet || v.canConfirmRaise,
        min = ra?.canBet ? ra.betRange?.min : ra?.canRaise ? ra.raiseRange?.min : null,
        max = ra?.canBet ? ra.betRange?.max : ra?.canRaise ? ra.raiseRange?.max : null,
        over2 = max != null && (st?.streetContribution ?? 0) + staged > max,
        capped = !ra?.canBet && !ra?.canRaise && h.currentBet >= h.streetCap;
      $<HTMLButtonElement>('raise').disabled = !can;
      $('raise-t').textContent = ra?.canRaise || !ra?.canBet ? 'Raise' : 'Bet';
      $('raise-n').textContent = can
        ? String(v.canConfirmRaise ? v.raiseToAmount : v.betAmount)
        : over2
          ? `max ${max}`
          : min
            ? `min ${min}`
            : capped
              ? `cap ${h.streetCap}`
              : '';
      const all = wholeStack();
      $<HTMLButtonElement>('allin').disabled = !all;
      $('allin').hidden = v.isCallAllIn; // the main button already says it
      $('allin-t').textContent = allinAsk && all ? 'All-in thật?' : 'All-in';
      $('allin-n').textContent = all
        ? String(all.chips)
        : (st?.streetContribution ?? 0) + sum(st?.stack) > h.streetCap
          ? `cap ${h.streetCap}`
          : '';
      $('fold-t').textContent = foldAsk ? 'Fold thật?' : 'Fold';
      $<HTMLButtonElement>('fold').disabled = !v.canFold;
    }
    // your turn: the pot you can win by calling, without the chips that go back to the bettor (D52)
    potCallable = mine && v.callAmount && v.callablePot != null ? v.callablePot : null;
    syncPotText();
    root.toggleAttribute('data-shuffling', shuffling);
    const open = {
      exchange: h?.phase === 'betting' && !shuffling,
      seats: over,
      practice: h?.phase === 'betting' && h.activePlayerId === 'hero' && !queue.length,
    };
    for (const k in open)
      root.querySelector<HTMLButtonElement>(`[data-open='${k}']`)!.disabled =
        !open[k as keyof typeof open];
    $('review').hidden = !s.lastHandReview && !s.pendingReview;
    $('peek').style.visibility =
      shuffling || (h?.phase === 'complete' && st?.status !== 'folded') ? 'hidden' : '';
    $('result').hidden = !over || performance.now() < tellAt;
    const handKey = `${s.sessionSeed}:${s.handNumber}`; // a new session starts at hand 1 again
    if (over && resultFor !== handKey) {
      resultFor = handKey;
      $('result-t').replaceChildren(
        ...winLines(h.outcome, h.seats).map((w) => {
          const line = document.createElement('p'),
            who = document.createElement('b'),
            won = document.createElement('span'),
            why = document.createElement('small'),
            amount = document.createElement('i'),
            hand = document.createElement('strong');
          who.textContent = w.playerIds.map((id) => NAME[id] ?? id).join(', ');
          amount.textContent = String(w.amount);
          won.append(w.playerIds.length > 1 ? 'mỗi người ' : 'thắng ', amount);
          hand.textContent = w.key;
          why.append(hand, w.why.slice(w.key.length));
          // the spaces are for the screen reader, which reads the line as one text
          line.append(who, ' ', won, ' ', why);
          return line;
        }),
      );
    }
    if (over && !$('result').hidden) {
      const p = upNext();
      $('why').textContent =
        p.kind === 'rebuy'
          ? 'Bạn hết chip'
          : p.kind === 'swap'
            ? p.hero
              ? `Bạn thiếu chip 5 để ante. ${NAME[p.who]} đổi được`
              : `${NAME[p.who]} thiếu chip 5 để ante`
            : p.kind === 'stuck'
              ? 'Bàn không đủ chip 5 để ante'
              : p.paidFor
                ? `Kho hết chip, bạn cash out 500 để ${NAME[p.paidFor]} rebuy`
                : '';
      $('why').hidden = !$('why').textContent;
      $('next').hidden = p.kind === 'stuck';
      $('new').hidden = p.kind === 'go' || p.kind === 'swap';
      $('next').textContent =
        p.kind === 'rebuy'
          ? 'Rebuy 500'
          : p.kind === 'swap'
            ? `Đổi ${words(p.give)} lấy ${words(p.get)}`
            : 'Ván mới';
    }
    for (const [id, el] of plates) plate(id, el);
    $('peek').hidden = !st || !h;
    $('peek').querySelector('span')!.textContent =
      st?.status === 'folded' ? 'Giữ để xem lại bài' : 'Giữ để hé bài';
    const own = spot?.live?.seats.find((x) => x.id === 'hero');
    $('mine').hidden = !own;
    $('mine-n').textContent = String(sum(own?.stackChips));
    keepFocus();
  }
  // ── action labels over heads ─────────────────────────────────────────
  const plates = new Map<string, HTMLElement>();
  const VERB: Record<string, string> = {
    fold: 'Fold',
    check: 'Check',
    call: 'Call',
    bet: 'Bet',
    raise: 'Raise',
  };
  function plate(id: string, el: HTMLElement) {
    const l = spot?.live?.seats.find((x) => x.id === id),
      q = seatOf(id);
    if (!spot || !l || !q) return;
    el.dataset.on = l.isActor && s.hand?.phase === 'betting' ? '1' : '0';
    const quiet = performance.now() < tellAt;
    el.dataset.st = l.isWinner && !quiet ? 'win' : l.status;
    const a = q.status === 'folded' ? { type: 'fold', amount: 0 } : l.lastAction;
    const back = uncalled(s.hand?.outcome, s.hand?.seats ?? []); // their own chips, not won
    const won =
        l.isWinner && !quiet
          ? sum(spot.live.payoutTransfers.find((x) => x.seatId === id)?.chips) -
            (back?.playerId === id ? back.amount : 0)
          : 0,
      over = s.hand?.phase === 'complete' && q.status !== 'folded';
    el.dataset.act = won ? 'win' : q.status === 'all-in' ? 'allin' : (a?.type ?? '');
    const t = won
      ? `Thắng ${won}`
      : over
        ? ''
        : q.status === 'all-in'
          ? 'All-in'
          : a
            ? VERB[a.type]!
            : '';
    const tot = String(sum(l.stackChips));
    if (el.children[1]!.textContent !== tot) el.children[1]!.textContent = tot;
    const act = el.children[0] as HTMLElement;
    if (act.dataset.t !== t) {
      act.dataset.t = t;
      const c = t.lastIndexOf(' '),
        num = c > 0 && /^\d+$/.test(t.slice(c + 1));
      act.replaceChildren(num ? t.slice(0, c) + ' ' : t);
      if (num) {
        const i = document.createElement('i');
        i.textContent = t.slice(c + 1);
        act.append(i);
      }
      act.classList.remove('pop');
      void act.offsetWidth;
      if (t) act.classList.add('pop');
    }
  }
  /** what each player has put in on this street, written at their own pile. A new number waits for the chips to land; a swept pile takes its number along at once */
  const bets = new Map<string, { el: HTMLElement; v: number; next: number; at: number }>();
  function drawBets(now: number) {
    const seats = spot?.live.seats ?? [],
      /* once the result is told the chips are gone, and the numbers would cover the shown cards */
      told = s.hand?.phase === 'complete' && now >= tellAt,
      hide = told || shuffling || T.peek > 0.05 || T.glance > 0.05,
      W = host.clientWidth,
      H = host.clientHeight;
    let top = 0;
    for (const q of seats) {
      let b = bets.get(q.id);
      if (!b) {
        const el = document.createElement('b');
        el.className = 'bet';
        $('bets').append(el);
        bets.set(q.id, (b = { el, v: 0, next: 0, at: 0 }));
      }
      const n = sum(q.streetChips);
      if (n !== b.next) {
        b.next = n;
        b.at = n > b.v && !reduced ? now + land(430) : now;
      }
      if (now >= b.at) b.v = b.next;
      top = Math.max(top, b.v);
    }
    for (const [id, b] of bets) {
      const at = T.layout(id)?.betPos,
        on = b.v > 0 && !!at && !hide && seats.some((q) => q.id === id);
      if (!on) {
        b.el.style.visibility = 'hidden';
        continue;
      }
      const t = String(b.v);
      if (b.el.textContent !== t) b.el.textContent = t;
      b.el.dataset.top = b.v === top ? '1' : '0';
      const far = at[1] < -0.45,
        [x0, y, ok] = far
          ? T.project(at[0] - 0.1, 0.02, at[1])
          : T.project(at[0], 0, at[1] + 0.085),
        w = b.el.offsetWidth / 2 + 8,
        x = far
          ? x0 - w + 8
          : x0; /* across the table the board lies in front of the pile, so the number goes beside it */
      b.el.style.visibility = ok && x > 0 && x < W && y < H ? 'visible' : 'hidden';
      b.el.style.transform = `translate(${Math.round(Math.max(w, Math.min(W - w, x)))}px,${Math.round(y)}px) translate(-50%,${far ? '-50%' : '0'})`;
    }
  }
  function syncPlates() {
    const ids: readonly string[] = T.rivals;
    for (const [id, el] of plates)
      if (!ids.includes(id)) {
        el.remove();
        plates.delete(id);
      }
    for (const id of ids)
      if (!plates.has(id)) {
        const el = document.createElement('div');
        el.className = 'plate';
        el.innerHTML = '<em></em><b></b>';
        $('plates').append(el);
        plates.set(id, el);
        plate(id, el);
      }
  }
  /* PROTOTYPE: stare, peanuts, showing a bluff */
  const animals = makeAnimals({
    T,
    root,
    stage: $('stage'),
    reduced,
    signal,
    name: (id) => NAME[id] ?? id,
    pan,
    grumble: (id) => say(id, 'spied', pan(id), 200),
    knock: (p, vol, r) => snd.playNut(p, vol, r),
    flip: () => snd.playPeek(),
    hiss: (p, ms, vol, whistle) => snd.playHiss(p, ms, vol, whistle),
    clack: (vol, p) => snd.playChip(vol, p),
    riffle: (n, p) => snd.playChipStack(n, p),
    hand: () => (s.hand ? `${s.sessionSeed}:${s.handNumber}` : ''),
    wonByFold() {
      const o = s.hand?.outcome,
        me = seatOf('hero');
      if (o?.kind !== 'fold-win' || o.winnerId !== 'hero' || !me || $('result').hidden) return null;
      return {
        mine: me.holeCards,
        board: s.hand!.board,
        folded: s.hand!.seats.filter((x) => x.status === 'folded').map((x) => x.playerId),
      };
    },
  });
  T.onFrame((now) => {
    step(now);
    syncPlates();
    drawBets(now);
    const W = host.clientWidth,
      H = host.clientHeight;
    // the two round buttons in the top right corner; nothing else sits there once the panel is open
    const corner = panelOpen() ? 0 : W < 761 ? 132 : 218,
      cornerBottom = 64;
    const put: { el: HTMLElement; x: number; y: number; w: number; h: number; ok: boolean }[] = [];
    for (const [id, el] of plates) {
      const l = T.layout(id);
      if (!l) continue;
      const at = T.project(l.characterPos[0], 1.17, l.characterPos[2]);
      const ok = at[2];
      let [x, y] = at;
      const w = el.offsetWidth ? el.offsetWidth / 2 + 6 : 0;
      if (ok && (x < -30 || x > W + 30)) {
        y = T.project(l.characterPos[0], 0.62, l.characterPos[2])[1];
        x = x < 0 ? 0 : W;
      }
      const right = panelOpen()
        ? W > 900
          ? 316
          : 0
        : H < 520 && x + w > W - corner
          ? corner
          : 0;
      put.push({
        el,
        w,
        h: el.offsetHeight + 4,
        x: Math.max(w, Math.min(W - w - right, x)),
        y: Math.max(
          corner && H >= 520 && x + w > W - corner
            ? cornerBottom + el.offsetHeight + 6
            : Math.max(44, el.offsetHeight + 6),
          y,
        ),
        ok: ok && x > -30 && x < W + 30 && y < H,
      });
    }
    // no name may cover another: the one nearer its own seat keeps its place, the next slides sideways, or down when squeezed
    put.sort((a, b) => a.x - b.x);
    const done: typeof put = [];
    for (const p of put) {
      if (!p.ok || !p.w) continue;
      for (let n = 0; n < 6; n++) {
        const hit = done.find(
          (o) => Math.abs(o.x - p.x) < o.w + p.w - 8 && Math.abs(o.y - p.y) < Math.max(o.h, p.h),
        );
        if (!hit) break;
        const nx = hit.x + hit.w + p.w - 7,
          lim =
            W -
            p.w -
            (panelOpen() && W > 900 ? 316 : p.y - p.h < cornerBottom ? corner : 0);
        if (nx <= lim && nx - p.x < 70) p.x = nx;
        else p.y = hit.y + Math.max(hit.h, p.h);
      }
      done.push(p);
    }
    for (const p of put) {
      p.el.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px) translate(-50%,-100%)`;
      p.el.style.visibility = p.ok ? 'visible' : 'hidden';
    }
    // just right of the pot's chips
    const [px, py, pk] = T.project(-0.5 + 0.19, 0.04, 0.44);
    const potAmount = syncPotText();
    $('pot').style.transform =
      `translate(${Math.round(Math.max(14, Math.min(W - $('pot').offsetWidth - 14, px)))}px,${Math.round(py)}px) translate(0,-50%)`;
    $('pot').style.visibility =
      pk && potAmount > 0 && T.peek < 0.05 && T.glance < 0.05 ? 'visible' : 'hidden';
    T.setDealing(dealing);
  });

  // ── hold to peek ────────────────────────────────
  function hold(el: HTMLElement, down: () => void, up: () => void) {
    let on = false;
    const d = () => {
        if (!on) {
          on = true;
          el.dataset.held = '1';
          down();
        }
      },
      u = () => {
        if (on) {
          on = false;
          el.dataset.held = '0';
          up();
        }
      };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      d();
    });
    el.addEventListener('pointerup', u);
    el.addEventListener('pointercancel', u);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        d();
      }
    });
    el.addEventListener('keyup', u);
    el.addEventListener('blur', u);
    return { d, u };
  }
  /** pressed while the cards are still flying: they are lifted once they have landed */
  let peekWaits = false;
  function lift() {
    peekWaits = false;
    T.setPeek(true);
    snd.playPeek();
    const o = T.rivals;
    T.look(o[Math.floor(Math.random() * o.length)]!, T.cardsOf('hero'), 1100, 250);
  }
  const peek = hold(
    $('peek'),
    () => {
      if (dealing) peekWaits = true;
      else lift();
    },
    () => {
      if (peekWaits) {
        peekWaits = false;
        return;
      }
      T.setPeek(false);
      snd.playPutBack();
    },
  );
  /* Space always looks at your cards. A button you clicked keeps the browser's focus, and the browser presses a focused button on Space, so the key is taken before it gets there.
   Enter still presses. In the panel and the coach, Space presses only when you got there by keyboard */
  let spaced = false,
    byMouse = false;
  const spaceUp = () => {
    if (spaced) peek.u();
    spaced = false;
  };
  addEventListener(
    'pointerdown',
    () => {
      byMouse = true;
    },
    { capture: true, signal },
  );
  addEventListener(
    'keydown',
    (e) => {
      if (paused) return;
      if (e.code !== 'Space') {
        if (e.key === 'Tab' || e.key.startsWith('Arrow')) byMouse = false;
        return;
      }
      const el = e.target as HTMLElement,
        st = seatOf('hero')?.status;
      if (!spaced && el !== document.body && !root.contains(el)) return; // a dialog or the page around the table has the key
      if (spaced) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (
        el.closest?.('input, textarea') ||
        (!byMouse && el.closest?.('#panel, #coach, #toggle')) ||
        !st ||
        shuffling ||
        (s.hand?.phase === 'complete' && st !== 'folded')
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      spaced = true;
      peek.d();
    },
    { capture: true, signal },
  );
  addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space' && spaced) {
        e.preventDefault();
        e.stopPropagation();
        spaceUp();
      }
    },
    { capture: true, signal },
  );
  addEventListener('blur', spaceUp, { signal });
  document.addEventListener('visibilitychange', spaceUp, { signal });

  // ── mouse: left plays, right looks at your cards, wheel sets the bet, wheel button looks at the board ──
  const onTable = (e: Event) =>
    !(e.target as HTMLElement).closest?.('#panel, #coach, textarea, input');
  let held: 0 | 1 | 2 = 0;
  const lookUp = () => {
    if (!held) return;
    if (held === 2) peek.u();
    T.setGlance(null);
    held = 0;
  };
  root.addEventListener('mousedown', (e) => {
    if (!onTable(e) || (e.button !== 1 && e.button !== 2)) return;
    e.preventDefault();
    lookUp();
    const st = seatOf('hero')?.status,
      own = st && !shuffling;
    if (e.button === 1) {
      held = 1;
      T.setGlance('board');
    } else if (own && !$('peek').hidden && $('peek').style.visibility !== 'hidden') {
      held = 2;
      peek.d();
    }
  });
  addEventListener(
    'mouseup',
    (e) => {
      if (e.button === held) lookUp();
    },
    { signal },
  );
  addEventListener(
    'mousemove',
    (e) => {
      if (held && !(e.buttons & (held === 1 ? 4 : 2))) lookUp();
    },
    { signal },
  );
  addEventListener('blur', lookUp, { signal });
  document.addEventListener('visibilitychange', lookUp, { signal });
  root.addEventListener('contextmenu', (e) => {
    if (onTable(e)) e.preventDefault();
  });
  root.addEventListener('auxclick', (e) => {
    if (onTable(e)) e.preventDefault();
  });
  let rolled = 0,
    lastRoll = 0,
    lastNotch = 0;
  root.addEventListener(
    'wheel',
    (e) => {
      // a trackpad sends dozens of small steps, a wheel sends one big one: both count as notches here
      if (!onTable(e) || e.ctrlKey) return;
      e.preventDefault();
      const now = performance.now(),
        dy = e.deltaY * (e.deltaMode === 1 ? 34 : e.deltaMode === 2 ? 100 : 1);
      if (now - lastRoll > 200 || dy * rolled < 0) rolled = 0;
      lastRoll = now;
      rolled += dy;
      if (Math.abs(rolled) < 50) return;
      if (now - lastNotch < 85) {
        rolled = Math.sign(rolled) * 50;
        return;
      }
      const more = rolled < 0;
      rolled = 0;
      lastNotch = now;
      if (root.dataset.turn !== 'yes' || $('actions').hasAttribute('inert')) return;
      if (!more) {
        undo();
        return;
      }
      const st = seatOf('hero')?.stack,
        can = (d: Denomination) => (st?.[d] ?? 0) - s.stagedChips[d] > 0,
        d = can(wheelChip)
          ? wheelChip
          : ([...DENOMS].reverse().find((x) => x < wheelChip && can(x)) ?? DENOMS.find(can));
      if (d) addChip(d);
    },
    { passive: false },
  );

  // ── the choosing panel ───────────────────────────────────────
  const panelOpen = () => root.dataset.panel === 'open';
  function shift() {
    const wide = host.clientWidth > 900;
    const tall = host.clientWidth < 761 && host.clientHeight > host.clientWidth;
    const kind = pick.so === 'tat' ? '' : pick.bang,
      lift = kind === 'thuoc' ? 50 : 0;
    /* fixed per style, so the camera does not bob as the strip grows */ T.setShift(
      (wide && panelOpen() ? 158 : 0) -
        (wide && kind === 'phieu' && coachUi.open && !$('coach').hidden ? 160 : 0),
      lift * (host.clientHeight < 520 ? 0.4 : 1) +
        (tall
          ? Math.round(host.clientHeight * 0.18)
          : Math.min(86, Math.round(host.clientHeight * (host.clientHeight < 520 ? 0.12 : 0.17)))),
    );
  }
  function openPanel(v: boolean) {
    root.dataset.panel = v ? 'open' : 'shut';
    $('toggle').setAttribute('aria-expanded', String(v));
    $('panel').toggleAttribute('inert', !v);
    cover();
    shift();
  }
  /* a phone panel lies over the dock, so the dock must not take focus from behind it */
  function cover() {
    const over = panelOpen() && host.clientWidth <= 900;
    for (const id of ['actions', 'result', 'peek', 'coach'])
      $(id).toggleAttribute('inert', over || (id === 'actions' && root.dataset.turn === 'no'));
  }
  $('toggle').onclick = () => {
    snd.playTick();
    openPanel(!panelOpen());
    if (panelOpen()) $('panel').focus({ preventScroll: true }); // the button just left, and Escape needs somewhere to land
  };
  if (!opts.setUncapped) root.querySelector('[data-row=cap]')?.remove(); // Tournament keeps cap 50
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-open]'))
    b.onclick = () => {
      const what = b.dataset.open as ClayDialog;
      // the seat panel goes on from here, so it has to know about the rebuy or swap you already took
      if (what === 'seats' && gate) opts.commit(gate);
      opts.open(what);
    };
  $('review').onclick = () => opts.open('review');
  const shutPanel = () => {
    snd.playTick();
    openPanel(false);
    $('toggle').focus();
  };
  $('close').onclick = shutPanel;
  $('panel').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') shutPanel();
  });
  addEventListener(
    'resize',
    () => {
      cover();
      shift();
    },
    { signal },
  );
  /** lifts the cover only once the new room's shaders are built and frames come quickly again */
  let potWas = 0,
    potUntil = 0,
    potCallable: number | null = null;
  const potNow = () =>
    performance.now() < potUntil
      ? potWas
      : (spot?.pot ?? 0); /* the number stays on the pile until the pile leaves */
  function syncPotText(): number {
    const amount = potCallable ?? potNow();
    if (amount > 0) {
      const text = String(amount);
      if ($('pot-n').textContent !== text) $('pot-n').textContent = text;
    } else {
      $('pot').style.visibility = 'hidden';
    }
    return amount;
  }
  let tellAt = 0;
  T.setHush(() => performance.now() < tellAt); // the cards speak first, then the ring and the result line
  function settle() {
    let ok = 0,
      last = performance.now();
    const end = last + 9000;
    const f = (n: number) => {
      ok = n - last < 60 ? ok + 1 : 0;
      last = n;
      if (ok >= 4 || n > end) root.dataset.load = '';
      else if (!gone) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }
  function choose(k: string, v: string, user = true) {
    pick[k] = v;
    for (const b of root.querySelectorAll<HTMLElement>(`[data-k="${k}"]`)) {
      b.setAttribute('aria-checked', String(b.dataset.v === v));
      b.tabIndex = b.dataset.v === v ? 0 : -1;
    }
    if (k === 'phong') {
      $('theme-t').textContent = label(k);
      root.dataset.ui = SKIN[v]!;
      const go = () => {
        T.setRoom(v);
        setAmbRoom(v);
        settle();
      };
      if (user) {
        root.dataset.load = '1';
        wait(go, 60);
      } else go();
    }
    if (k === 'so' || k === 'bang') {
      coachUi.setKind(pick.bang as Kind, pick.so as Level);
      const h = s.hand;
      shift();
      if (k === 'so' && v === 'tat') coach.clear();
      else if (
        k === 'so' &&
        live &&
        !coach.turn &&
        !queue.length &&
        h?.phase === 'betting' &&
        h.activePlayerId === 'hero'
      ) {
        coachTurn(h);
        coach.begin(s, turnKey);
      }
      if (k === 'so' && user) opts.setLevel(COACH[v as Level]);
    }
    if (k === 'cap' && user) opts.setUncapped?.(v === 'khong');
    if (k === 'xem' && user && !queue.length && spot?.live) {
      spot = viewOf(s);
      T.update(spot);
    }
    if (k === 'am') {
      setSound(v === 'phong' ? 'phong' : 'ban');
      setVoices(true);
      $('room-snd').setAttribute('aria-pressed', String(v === 'phong'));
      $('room-snd').title = v === 'phong' ? 'Tắt âm thanh phòng' : 'Bật âm thanh phòng';
    }
    if (user) {
      try {
        const { phong, bang, am, xem } = pick;
        localStorage.setItem(STORE, JSON.stringify({ phong, bang, am, xem }));
      } catch {
        /* private mode */
      }
    }
    paint();
  }
  for (const box of root.querySelectorAll<HTMLElement>('[data-group]')) {
    const k = box.dataset.group!;
    box.setAttribute('role', 'radiogroup');
    box.setAttribute('aria-label', TITLE[k]!);
    for (const [v, t] of GROUPS[k]!) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.k = k;
      b.dataset.v = v;
      b.id = `${k}-${v}`;
      b.setAttribute('role', 'radio');
      b.innerHTML =
        k === 'phong'
          ? `<img src="${THUMB[`./assets/themes/${v}.jpg`]}" alt="${t}" width="160" height="120">`
          : `<span>${t}</span>`;
      b.onclick = () => choose(k, v);
      if (k === 'phong') b.title = t;
      box.append(b);
    }
    box.addEventListener('keydown', (e) => {
      const d = STEP[e.key];
      if (!d) return;
      e.preventDefault();
      const l = GROUPS[k]!,
        i = l.findIndex(([v]) => v === pick[k]);
      const n = l[(i + d + l.length) % l.length]![0];
      choose(k, n);
      $(`${k}-${n}`).focus();
    });
  }

  // ── room sound: the one switch in the game; the table itself is always heard ──
  $('room-snd').onclick = () => {
    choose('am', pick.am === 'phong' ? 'ban' : 'phong');
    snd.playTick();
  };
  /* a page may not make a sound before you touch it, so the first touch starts what was already chosen */
  for (const k of ['pointerdown', 'keydown'])
    addEventListener(
      k,
      () => {
        setSound(pick.am === 'phong' ? 'phong' : 'ban');
        setVoices(true);
      },
      { once: true, capture: true, signal },
    );

  // ── liquid glass: a picture whose red and green say how far each pixel is bent; only the rim bends, the middle is flat ──
  const NS = 'http://www.w3.org/2000/svg',
    lensSvg = document.createElementNS(NS, 'svg');
  lensSvg.setAttribute('width', '0');
  lensSvg.setAttribute('height', '0');
  lensSvg.style.position = 'absolute';
  lensSvg.setAttribute('aria-hidden', 'true');
  root.append(lensSvg);
  let lensAt = '';
  function lens() {
    const bar = $('actions'),
      W = bar.offsetWidth,
      H = bar.offsetHeight,
      key = `${W}x${H}`;
    if (!W || key === lensAt) return;
    lensAt = key;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    /* kept in main memory: reading it back from the graphics card would hold up the frame */
    const x = c.getContext('2d', { willReadFrequently: true })!,
      im = x.createImageData(W, H),
      R = Math.min(28, H / 2),
      rim = 26;
    const far = (px: number, py: number) => {
      const qx = Math.abs(px - W / 2) - W / 2 + R,
        qy = Math.abs(py - H / 2) - H / 2 + R;
      return R - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
    };
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const d = far(i + 0.5, j + 0.5),
          k = Math.max(0, Math.min(1, 1 - d / rim)) ** 2,
          gx = far(i + 1.5, j + 0.5) - d,
          gy = far(i + 0.5, j + 1.5) - d,
          o = (j * W + i) * 4;
        im.data[o] = 128 + gx * k * 127;
        im.data[o + 1] = 128 + gy * k * 127;
        im.data[o + 2] = 128;
        im.data[o + 3] = 255;
      }
    x.putImageData(im, 0, 0);
    lensSvg.innerHTML = `<filter id="lens" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" x="0" y="0" width="${W}" height="${H}" result="m" preserveAspectRatio="none"/><feGaussianBlur in="SourceGraphic" stdDeviation="2" result="b"/><feDisplacementMap in="b" in2="m" scale="70" xChannelSelector="R" yChannelSelector="G"/></filter>`;
  }
  const lensWatch = new ResizeObserver(lens);
  lensWatch.observe($('actions'));

  root.dataset.kinh = 'long';
  root.dataset.tien = 'chip';
  for (const k in pick) choose(k, pick[k]!, false);
  live = true;
  openPanel(false);
  spot = viewOf(s);
  {
    const o = opening(spot);
    if (o) {
      queue = [spot];
      spot = o;
    }
  }
  T.setHeld(spot.heroCards);
  T.start();
  T.update(spot);
  hear(queue.length ? spot.live.timelineLength : Infinity);
  paint();
  settle();
  return {
    sync(next) {
      if (gone || next === s || sent.has(next)) return;
      if (samePicture(s, next)) {
        // settings or the hand review came back: whatever is still playing on the table plays on
        if (gate) gate = keepOffer(gate, next);
        s = next;
        paint();
      } else {
        if (!sameHand(s, next)) {
          foldAsk = allinAsk = false; // a "Fold thật?" from the old hand must not confirm a fold in this one
          coach.clear();
          heardHand = -1;
          turnKey = '';
        }
        // the owner moved the table on, so an offer taken before that is history
        gate = nextFor = nextPlan = null;
        set(next, false);
      }
      setMuted(next.appliedSettings.audio.muted);
      const level = LEVEL[next.appliedSettings.coachLevel];
      if (level !== pick.so) choose('so', level, false);
      if (capOf(next) !== pick.cap) choose('cap', capOf(next), false);
    },
    setPaused(v) {
      paused = v;
      root.toggleAttribute('inert', v);
      if (!v) return;
      letGo();
      spaceUp();
      lookUp();
    },
    dispose() {
      if (gone) return;
      gone = true;
      letGo();
      life.abort();
      for (const id of timers) clearTimeout(id);
      lensWatch.disconnect();
      coach.clear();
      onTouch(() => {});
      animals.dispose();
      T.dispose();
      stopVoices();
      stopSound();
      closeAudio();
      resetFlights();
      setSkin(null);
      root.remove();
    },
  };
}
