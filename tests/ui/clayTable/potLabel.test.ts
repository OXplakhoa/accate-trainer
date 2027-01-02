import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* Three.js draws its object ids from Math.random, already while it loads */
vi.hoisted(() => vi.spyOn(Math, 'random').mockReturnValue(0.5));

import {
  addChips,
  CHIP_SET,
  createRng,
  emptyChips,
  subtractChips,
  type ChipCounts,
} from '../../../src/engine';
import type { HandState } from '../../../src/engine/handTypes';
import {
  betAction,
  buildFixtureDeck,
  mustApply,
  mustStartHand,
} from '../../engine/handTestHelpers';
import type { SceneTableSnapshot } from '../../../src/ui/drill3d/contract';
import { antesLandMs } from '../../../src/ui/drill3d/scene/tableMotion';
import { rate } from '../../../src/ui/drill3d/scene/flights';
import * as G from '../../../src/ui/sandbox/controller';
import { HERO_PLAYER_ID, type SandboxSessionState } from '../../../src/ui/sandbox/types';

/** Minimal DOM element sufficient for mountClayTable's shell queries and style/text checks. */
class FakeElement {
  readonly tagName: string;
  id = '';
  className = '';
  title = '';
  tabIndex = 0;
  hidden = false;
  disabled = false;
  offsetWidth = 64;
  offsetHeight = 28;
  clientWidth = 1280;
  clientHeight = 720;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  children: FakeElement[] = [];
  onclick: (() => void) | null = null;
  private attrs = new Map<string, string>();
  private _text = '';
  private _html = '';
  readonly classList = {
    add() {},
    remove() {},
  };

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  get textContent(): string {
    return this._text;
  }
  set textContent(v: string | null) {
    this._text = v ?? '';
  }

  get innerHTML(): string {
    return this._html;
  }
  set innerHTML(html: string) {
    this._html = html;
    this.children = [];
    this.parseShell(html);
  }

  private parseShell(html: string) {
    const tokenRe = /<\/([a-z][a-z0-9-]*)\s*>|<([a-z][a-z0-9-]*)([^>]*?)(\/?)>|([^<]+)/gi;
    const stack: FakeElement[] = [this];
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(html))) {
      const [, closeTag, openTag, attrStr, selfClose, text] = m;
      const parent = stack[stack.length - 1]!;
      if (closeTag) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      if (text) {
        parent._text += text;
        continue;
      }
      const el = new FakeElement(openTag!);
      const attrRe = /([a-z0-9-]+)="([^"]*)"/gi;
      let a: RegExpExecArray | null;
      while ((a = attrRe.exec(attrStr!))) {
        const [, k, v] = a;
        if (k === 'id') el.id = v!;
        else if (k === 'class') el.className = v!;
        else if (k!.startsWith('data-')) {
          const dk = k!.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
          el.dataset[dk] = v!;
        }
        el.attrs.set(k!, v!);
      }
      if (/\bhidden\b/.test(attrStr!)) el.hidden = true;
      parent.children.push(el);
      if (!selfClose && !/^(img|br|hr|input|path|rect|circle|ellipse)$/i.test(openTag!)) {
        stack.push(el);
      }
    }
  }

  append(...nodes: (FakeElement | string)[]) {
    for (const n of nodes) if (n instanceof FakeElement) this.children.push(n);
  }
  replaceChildren(...nodes: (FakeElement | string)[]) {
    this.children = [];
    this.append(...nodes);
  }
  remove() {}
  focus() {}
  contains(node: unknown): boolean {
    if (node === this) return true;
    return this.children.some((c) => c.contains(node));
  }
  closest() {
    return null;
  }
  setPointerCapture() {}
  addEventListener() {}
  removeEventListener() {}
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
  }
  hasAttribute(k: string) {
    return this.attrs.has(k);
  }
  toggleAttribute(k: string, force?: boolean) {
    const next = force ?? !this.attrs.has(k);
    if (next) this.attrs.set(k, '');
    else this.attrs.delete(k);
    return next;
  }
  getContext() {
    return {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
    };
  }
  toDataURL() {
    return 'data:image/png;base64,';
  }

  private allDescendants(): FakeElement[] {
    const out: FakeElement[] = [];
    for (const c of this.children) {
      out.push(c);
      out.push(...c.allDescendants());
    }
    return out;
  }

  private matches(sel: string): boolean {
    if (sel.startsWith('#')) return this.id === sel.slice(1);
    const eq = /^\[([a-z0-9-]+)=['"]?([^'"\]]+)['"]?\]$/i.exec(sel);
    if (eq) {
      const [, attr, val] = eq;
      if (attr!.startsWith('data-')) {
        const dk = attr!.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
        if (this.dataset[dk] === val) return true;
      }
      return this.attrs.get(attr!) === val;
    }
    const bare = /^\[([a-z0-9-]+)\]$/i.exec(sel);
    if (bare) return this.attrs.has(bare[1]!);
    return this.tagName === sel.toUpperCase();
  }

  querySelector(sel: string): FakeElement | null {
    return this.allDescendants().find((el) => el.matches(sel)) ?? null;
  }
  querySelectorAll(sel: string): FakeElement[] {
    return this.allDescendants().filter((el) => el.matches(sel));
  }
}

const sceneCtrl = vi.hoisted(() => ({
  busy: true,
  peek: 0,
  glance: 0,
  onScreen: true,
  rivals: [] as string[],
  frames: [] as ((now: number) => void)[],
  shuffleDone: null as (() => void) | null,
  lastSpot: null as SceneTableSnapshot | null,
}));

vi.mock('../../../src/ui/clayTable/clay', () => ({
  loadClay: vi.fn(async () => {}),
  chipGeo: vi.fn(),
  shX: vi.fn(),
  shY: vi.fn(),
}));
vi.mock('../../../src/ui/clayTable/backs', () => ({ cardBack: vi.fn() }));
vi.mock('../../../src/ui/clayTable/voice', () => ({
  say: vi.fn(),
  setVoices: vi.fn(),
  speaks: vi.fn(() => false),
  stopVoices: vi.fn(),
}));
vi.mock('../../../src/ui/clayTable/sound', () => ({
  setSound: vi.fn(),
  setAmbRoom: vi.fn(),
  stopSound: vi.fn(),
  table: new Proxy({}, { get: () => vi.fn() }),
}));
vi.mock('../../../src/ui/clayTable/audio', () => ({
  closeAudio: vi.fn(),
  setMuted: vi.fn(),
}));
vi.mock('../../../src/ui/clayTable/coach', () => ({
  makeCoach: vi.fn(() => ({
    turn: null,
    begin: vi.fn(),
    answer: vi.fn(),
    act: vi.fn(),
    clear: vi.fn(),
  })),
}));
vi.mock('../../../src/ui/clayTable/coachUi', () => ({
  makeCoachUi: vi.fn(() => ({
    open: false,
    reading: false,
    setKind: vi.fn(),
    begin: vi.fn(),
    draw: vi.fn(),
  })),
}));
// The animal interactions need a real 3D scene and have nothing to do with the pot label.
vi.mock('../../../src/ui/clayTable/protoAnimals', () => ({
  makeAnimals: vi.fn(() => ({ dispose: vi.fn() })),
}));
vi.mock('../../../src/ui/clayTable/scene', () => ({
  KNOCK: [180, 315] as const,
  makeScene: vi.fn((_el: unknown, firstSpot: SceneTableSnapshot) => {
    sceneCtrl.lastSpot = firstSpot;
    sceneCtrl.frames = [];
    sceneCtrl.shuffleDone = null;
    const vec = () => ({ set: () => ({}) });
    return {
      start: vi.fn(),
      dispose: vi.fn(),
      onFrame: (f: (now: number) => void) => sceneCtrl.frames.push(f),
      get rivals() {
        return sceneCtrl.rivals;
      },
      get peek() {
        return sceneCtrl.peek;
      },
      get glance() {
        return sceneCtrl.glance;
      },
      setDealing: vi.fn(),
      setHeld: vi.fn(),
      setStaged: vi.fn(),
      setPeek: vi.fn(),
      setGlance: vi.fn(),
      setOpen: vi.fn(),
      setPush: vi.fn(),
      setShift: vi.fn(),
      setRoom: vi.fn(),
      setHush: vi.fn(),
      act: vi.fn(),
      face: vi.fn(),
      look: vi.fn(),
      lookAll: vi.fn(),
      nudge: vi.fn(),
      headOf: vec,
      cardsOf: vec,
      layout: () => null,
      stagedAt: () => [0, 0] as [number, number],
      project: () => [400, 300, sceneCtrl.onScreen] as [number, number, boolean],
      busy: () => sceneCtrl.busy,
      update: (spot: SceneTableSnapshot) => {
        sceneCtrl.lastSpot = spot;
      },
      shuffle: (done: () => void) => {
        sceneCtrl.shuffleDone = done;
      },
    };
  }),
}));

import { mountClayTable } from '../../../src/ui/clayTable/mount';

let clockNow = 10_000;
let nextTimerId = 1;
const pendingTimers = new Map<number, { at: number; fn: () => void }>();

function advanceClock(ms: number) {
  clockNow += ms;
  for (;;) {
    let earliestId: number | null = null;
    let earliestAt = Infinity;
    for (const [id, t] of pendingTimers) {
      if (t.at <= clockNow && t.at < earliestAt) {
        earliestAt = t.at;
        earliestId = id;
      }
    }
    if (earliestId === null) break;
    const t = pendingTimers.get(earliestId)!;
    pendingTimers.delete(earliestId);
    t.fn();
  }
}

function installFakeBrowser() {
  const doc = {
    hidden: false,
    body: new FakeElement('body'),
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const win = {
    setTimeout: (fn: () => void, ms = 0) => {
      const id = nextTimerId++;
      pendingTimers.set(id, { at: clockNow + ms, fn });
      return id;
    },
    clearTimeout: (id: number) => {
      pendingTimers.delete(id);
    },
  };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  vi.stubGlobal('clearTimeout', win.clearTimeout);
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('removeEventListener', vi.fn());
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(performance, 'now').mockImplementation(() => clockNow);
}

function makeSession(seed: string, playerCount = 4): SandboxSessionState {
  return {
    ...G.createSandboxSession({ seed, settings: { playerCount, coachLevel: 'off' } }),
    deferReview: true,
  };
}

function runFrame() {
  const now = performance.now();
  for (const f of sceneCtrl.frames) f(now);
}

function assertNeverVisibleZero(root: FakeElement) {
  const pot = root.querySelector('#pot')!;
  const potN = root.querySelector('#pot-n')!;
  if (pot.style.visibility !== 'hidden') {
    expect(potN.textContent).not.toBe('0');
  }
}

describe('clayTable pot label never shows "Pot 0"', () => {
  beforeEach(() => {
    clockNow = 10_000;
    nextTimerId = 1;
    pendingTimers.clear();
    sceneCtrl.busy = true;
    sceneCtrl.peek = 0;
    sceneCtrl.glance = 0;
    sceneCtrl.onScreen = true;
    sceneCtrl.rivals = [];
    installFakeBrowser();
  });

  afterEach(() => {
    pendingTimers.clear();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('never shows "Pot 0" on the frame when ante chips land before the delayed paint timer fires', async () => {
    const host = new FakeElement('div');
    const session = makeSession('pot-label-ante', 4);
    const ac = new AbortController();
    const table = await mountClayTable(
      host as unknown as HTMLElement,
      {
        session,
        reduced: false,
        commit: vi.fn(),
        fresh: () => makeSession('pot-label-ante-2', 4),
        setLevel: vi.fn(),
        webglFailed: vi.fn(),
        open: vi.fn(),
        payload: vi.fn() as never,
        graded: vi.fn(),
      },
      ac.signal,
    );
    expect(table).not.toBeNull();
    const root = host.children[0]!;
    const pot = root.querySelector('#pot')!;
    const potN = root.querySelector('#pot-n')!;

    // During ante flight, pot label is hidden
    runFrame();
    expect(pot.style.visibility).toBe('hidden');
    assertNeverVisibleZero(root);

    // Advance past potUntil (antesLandMs / rate), but BEFORE wait(paint, down + 10) fires.
    // Cards are still dealing so sceneCtrl.busy remains true.
    const down = antesLandMs(4) / rate();
    advanceClock(Math.ceil(down) + 2);
    runFrame();

    // Antes have landed: pot label should show the real pot (20), NEVER "Pot 0"
    expect(pot.style.visibility).toBe('visible');
    expect(potN.textContent).toBe('20');

    table!.dispose();
  });

  it('never shows "Pot 0" across payout and starting a new hand via Ván mới', async () => {
    let session = makeSession('pot-label-next-hand', 4);
    // Advance until Hero's fold ends the hand in one step (or finish the hand and drain queue)
    while (session.hand?.phase === 'betting' && session.hand.activePlayerId !== HERO_PLAYER_ID) {
      session = G.stepOneBotTurn(session);
    }
    sceneCtrl.busy = false;
    const host = new FakeElement('div');
    const ac = new AbortController();
    const table = await mountClayTable(
      host as unknown as HTMLElement,
      {
        session,
        reduced: false,
        commit: vi.fn(),
        fresh: () => makeSession('pot-label-next-hand-fresh', 4),
        setLevel: vi.fn(),
        webglFailed: vi.fn(),
        open: vi.fn(),
        payload: vi.fn() as never,
        graded: vi.fn(),
      },
      ac.signal,
    );
    const root = host.children[0]!;
    const pot = root.querySelector('#pot')!;
    const potN = root.querySelector('#pot-n')!;

    // Clear initial opening queue/dealing so live pot is visible
    for (let i = 0; i < 60; i++) {
      advanceClock(50);
      runFrame();
    }
    expect(pot.style.visibility).toBe('visible');
    assertNeverVisibleZero(root);

    // Finish hand 1 cleanly and sync it, draining any run-out streets
    let done = session;
    while (done.hand && done.hand.phase !== 'complete') {
      if (done.hand.phase === 'awaiting-payout') done = G.settleAwaitingPayout(done);
      else if (done.hand.activePlayerId !== HERO_PLAYER_ID) done = G.stepOneBotTurn(done);
      else done = G.performHeroAction(G.clearStagedChips(done), 'fold');
    }
    table!.sync(done);

    // Drain any queued run-out streets and step across payout hold
    for (let i = 0; i < 300; i++) {
      advanceClock(25);
      assertNeverVisibleZero(root);
      runFrame();
      assertNeverVisibleZero(root);
    }
    expect(pot.style.visibility).toBe('hidden');

    // Start hand 2 via #next button -> shuffle callback -> ante-collected
    root.querySelector('#next')!.onclick?.();
    expect(sceneCtrl.shuffleDone).not.toBeNull();
    sceneCtrl.busy = true;
    sceneCtrl.shuffleDone!();

    // Step frames every 5 ms through the entire ante flight and landing (land(antesLandMs(4)) ≈ 937.5 ms)
    let sawVisible = false;
    for (let i = 0; i < 240; i++) {
      advanceClock(5);
      assertNeverVisibleZero(root);
      runFrame();
      assertNeverVisibleZero(root);
      if (pot.style.visibility === 'visible') {
        sawVisible = true;
        expect(potN.textContent).toBe('20');
      }
    }
    expect(sawVisible).toBe(true);

    table!.dispose();
  });

  it('hides the pot label immediately when payout zeros the pot before the next frame', async () => {
    // Build a 2-active-player spot so Hero folding triggers immediate same-street fold-win (pot -> 0)
    const ids = ['hero', 'da', 'ca', 'cao'];
    const stack: ChipCounts = { 5: 10, 10: 10, 50: 0, 100: 0 };
    const seats = ids.map((playerId) => ({ playerId, stack }));
    const bank = subtractChips(
      CHIP_SET,
      seats.reduce((sum, seat) => addChips(sum, seat.stack), emptyChips()),
    );
    let hand: HandState = mustStartHand({
      seats,
      bank,
      rng: createRng('pot-fold-win').fork('engine'),
      config: { enablePreflopBetting: true, dealerIndex: 0, tieBreakMode: 'split' },
      fixtures: {
        openerId: 'da',
        deck: buildFixtureDeck({
          playerIds: ids,
          dealerIndex: 0,
          holeCardsByPlayer: { hero: 'Ah Jh' },
          board: 'As Ks Qs Js Ts',
        }),
      },
    }).state;
    hand = mustApply(hand, 'da', betAction(hand, 'da', 10)).state;
    hand = mustApply(hand, 'ca', { type: 'fold' }).state;
    hand = mustApply(hand, 'cao', { type: 'fold' }).state;
    expect(hand.activePlayerId).toBe('hero');

    const session: SandboxSessionState = { ...makeSession('pot-fold-win', 4), hand };

    sceneCtrl.busy = false;
    const host = new FakeElement('div');
    const ac = new AbortController();
    const table = await mountClayTable(
      host as unknown as HTMLElement,
      {
        session,
        reduced: true,
        commit: vi.fn(),
        fresh: () => makeSession('pot-fold-win-2', 4),
        setLevel: vi.fn(),
        webglFailed: vi.fn(),
        open: vi.fn(),
        payload: vi.fn() as never,
        graded: vi.fn(),
      },
      ac.signal,
    );
    const root = host.children[0]!;
    const pot = root.querySelector('#pot')!;
    const potN = root.querySelector('#pot-n')!;

    // Show the live pot first
    runFrame();
    expect(pot.style.visibility).toBe('visible');
    expect(Number(potN.textContent)).toBeGreaterThan(0);

    // Sync a completed fold-win hand (same street, pot = 0) and inspect DOM BEFORE next rAF runs
    const done = G.performHeroAction(G.clearStagedChips(session), 'fold');
    expect(done.hand?.phase).toBe('complete');
    table!.sync(done);

    assertNeverVisibleZero(root);
    expect(pot.style.visibility).toBe('hidden');

    table!.dispose();
  });

  it('keeps showing callablePot on Hero turn even across animation frames', async () => {
    // Short all-in river spot: pot is 60, hero has 10 left, villain bet 40 -> callablePot is 30
    const ids = ['hero', 'da', 'ca', 'cao'];
    const stack: ChipCounts = { 5: 10, 10: 10, 50: 0, 100: 0 };
    const seats = ids.map((playerId) => ({
      playerId,
      stack: playerId === 'hero' ? ({ 5: 3, 10: 0, 50: 0, 100: 0 } as ChipCounts) : stack,
    }));
    const bank = subtractChips(
      CHIP_SET,
      seats.reduce((sum, seat) => addChips(sum, seat.stack), emptyChips()),
    );
    let hand: HandState = mustStartHand({
      seats,
      bank,
      rng: createRng('pot-callable').fork('engine'),
      config: { enablePreflopBetting: true, dealerIndex: 0, tieBreakMode: 'split' },
      fixtures: {
        openerId: 'da',
        deck: buildFixtureDeck({
          playerIds: ids,
          dealerIndex: 0,
          holeCardsByPlayer: { hero: 'Ah Jh' },
          board: 'As Ks Qs Js Ts',
        }),
      },
    }).state;
    hand = mustApply(hand, 'da', { type: 'check' }).state;
    hand = mustApply(hand, 'ca', { type: 'fold' }).state;
    hand = mustApply(hand, 'cao', { type: 'fold' }).state;
    hand = mustApply(hand, 'hero', { type: 'check' }).state;
    while (hand.street !== 'river') {
      hand = mustApply(hand, hand.activePlayerId!, { type: 'check' }).state;
    }
    hand = mustApply(hand, 'da', betAction(hand, 'da', 40)).state;

    const session: SandboxSessionState = { ...makeSession('pot-callable', 4), hand };
    const v = G.getHeroActionValidation(session);
    expect(v.callAmount).toBe(10);
    expect(v.callablePot).toBe(30);

    sceneCtrl.busy = false;
    const host = new FakeElement('div');
    const ac = new AbortController();
    const table = await mountClayTable(
      host as unknown as HTMLElement,
      {
        session,
        reduced: true,
        commit: vi.fn(),
        fresh: () => makeSession('pot-callable-fresh', 4),
        setLevel: vi.fn(),
        webglFailed: vi.fn(),
        open: vi.fn(),
        payload: vi.fn() as never,
        graded: vi.fn(),
      },
      ac.signal,
    );
    const root = host.children[0]!;
    const pot = root.querySelector('#pot')!;
    const potN = root.querySelector('#pot-n')!;

    // Run several frames on Hero's turn: pot must show callablePot (30), NOT full spot.pot (60)
    runFrame();
    runFrame();
    expect(pot.style.visibility).toBe('visible');
    expect(potN.textContent).toBe('30');

    table!.dispose();
  });
});
