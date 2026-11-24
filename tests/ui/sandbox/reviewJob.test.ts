import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCoachReport, createRng } from '../../../src/engine';
import {
  applySettingsUpdate,
  createSandboxSession,
  HERO_PLAYER_ID,
  getHeroActionValidation,
  performHeroAction,
  stepOneBotTurn,
  type SandboxSessionState,
} from '../../../src/ui/sandbox';
import { startReviewJob } from '../../../src/ui/sandbox/reviewJob';

afterEach(() => { vi.unstubAllGlobals(); });

const settings = { playerCount: 5, enabledRivalIds: ['da', 'ca', 'cao', 'soi', 'nong'], enablePreflopBetting: false } as const;
const fallbackSettings = { playerCount: 4, enabledRivalIds: ['da', 'ca', 'cao'], enablePreflopBetting: false } as const;

function playHand(seed: string, deferReview: boolean): SandboxSessionState {
  let s: SandboxSessionState = { ...createSandboxSession({ seed, settings: { ...settings } }), deferReview };
  let safety = 0;
  while (s.phase === 'in-hand' && s.hand?.phase === 'betting' && safety++ < 200) {
    if (s.hand.activePlayerId === HERO_PLAYER_ID) {
      s = performHeroAction(s, getHeroActionValidation(s).canCheck ? 'check' : 'fold');
    } else s = stepOneBotTurn(s);
  }
  return s;
}

/** Single-decision 4-seat hand for fast, deterministic Worker fallback tests. */
function playFallbackHand(seed: string, deferReview: boolean): SandboxSessionState {
  let s: SandboxSessionState = { ...createSandboxSession({ seed, settings: { ...fallbackSettings } }), deferReview };
  let safety = 0;
  while (s.phase === 'in-hand' && s.hand?.phase === 'betting' && safety++ < 200) {
    if (s.hand.activePlayerId === HERO_PLAYER_ID) {
      s = performHeroAction(s, 'fold');
    } else s = stepOneBotTurn(s);
  }
  return s;
}

let cachedFallbackFixture: { sync: SandboxSessionState; deferred: SandboxSessionState } | null = null;
function fallbackFixture() {
  if (!cachedFallbackFixture) {
    cachedFallbackFixture = {
      sync: playFallbackHand('b2-fallback', false),
      deferred: playFallbackHand('b2-fallback', true),
    };
  }
  return cachedFallbackFixture;
}

const seatRivalIds = (s: SandboxSessionState) => Object.fromEntries(Object.values(s.seatProfiles)
  .filter((p) => p.rivalId !== null).map((p) => [p.playerId, p.rivalId!]));

function installManualTimers() {
  let nextId = 1;
  let scheduled = 0;
  const tasks = new Map<number, () => void>();
  vi.stubGlobal('setTimeout', (fn: () => void) => {
    const id = nextId++;
    scheduled += 1;
    tasks.set(id, fn);
    return id;
  });
  vi.stubGlobal('clearTimeout', (id: number) => {
    tasks.delete(id);
  });
  return {
    get scheduled() { return scheduled; },
    flush() {
      while (tasks.size > 0) {
        const entry = tasks.entries().next().value;
        if (!entry) break;
        tasks.delete(entry[0]);
        entry[1]();
      }
    },
  };
}

function runFallbackReview(
  pending: NonNullable<SandboxSessionState['pendingReview']>,
  timers: ReturnType<typeof installManualTimers>,
) {
  let review: NonNullable<SandboxSessionState['lastHandReview']> | null = null;
  let errored = false;
  startReviewJob(
    pending,
    (done) => { review = done; },
    () => { errored = true; },
  );
  // Confirms the fallback yields before completing rather than finishing synchronously.
  expect(review).toBeNull();
  expect(errored).toBe(false);
  timers.flush();
  expect(errored).toBe(false);
  expect(review).not.toBeNull();
  return review!;
}

describe('hand review deferral and fallback', () => {
  it('B1 keeps deferReview after a settings new-session', () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint32Array) => { a[0] = 1; a[1] = 2; return a; } });
    const s = { ...createSandboxSession({ seed: 'b1', settings: { ...settings } }), deferReview: true };
    expect(applySettingsUpdate(s, s.appliedSettings, 'new-session').deferReview).toBe(true);
    expect(applySettingsUpdate({ ...s, deferReview: false }, s.appliedSettings, 'new-session').deferReview).toBe(false);
  });

  it('B2 builds the same review with Worker undefined, after a yield', () => {
    const timers = installManualTimers();
    vi.stubGlobal('Worker', undefined);
    const { sync, deferred } = fallbackFixture();
    expect(sync.lastHandReview?.decisions).toHaveLength(1);
    expect(deferred.lastHandReview).toBeNull();
    expect(deferred.pendingReview).not.toBeNull();
    const review = runFallbackReview(deferred.pendingReview!, timers);
    expect(review).toEqual(sync.lastHandReview);
  });

  it('B2 cancel prevents the fallback result, and a failing build reports an error', () => {
    const timers = installManualTimers();
    vi.stubGlobal('Worker', undefined);
    const { deferred } = fallbackFixture();
    const done = vi.fn();
    const onError = vi.fn();
    startReviewJob(deferred.pendingReview!, done, onError)();
    timers.flush();
    expect(done).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    startReviewJob({ ...deferred.pendingReview!, hand: null as never }, done, onError);
    timers.flush();
    expect(done).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('B2 falls back when the Worker constructor throws', () => {
    const timers = installManualTimers();
    vi.stubGlobal('Worker', class { constructor() { throw new Error('blocked'); } });
    const { sync, deferred } = fallbackFixture();
    expect(sync.lastHandReview?.decisions).toHaveLength(1);
    const review = runFallbackReview(deferred.pendingReview!, timers);
    expect(review).toEqual(sync.lastHandReview);
  });

  it('terminates the Worker when postMessage throws and completes inline', () => {
    const timers = installManualTimers();
    const terminate = vi.fn();
    vi.stubGlobal('Worker', class { terminate = terminate; postMessage() { throw new Error('cannot post'); } });
    const { sync, deferred } = fallbackFixture();
    expect(sync.lastHandReview?.decisions).toHaveLength(1);
    const review = runFallbackReview(deferred.pendingReview!, timers);
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(review).toEqual(sync.lastHandReview);
  });

  it('review equals panel numbers on side-pot decisions (no-Worker path)', () => {
    const timers = installManualTimers();
    vi.stubGlobal('Worker', undefined);
    let multiPot = 0;
    for (const seed of ['sp-1', 'sp-2', 'sp-3', 'sp-4']) {
      const s = playHand(seed, true);
      const review = runFallbackReview(s.pendingReview!, timers);
      for (const dec of review.decisions) {
        const type = dec.record.chosenAction.type;
        if (dec.record.fromOutOfTurn || !['fold', 'call', 'check'].includes(type)) continue;
        const coach = buildCoachReport({
          state: dec.record.handStateAtDecision, heroId: HERO_PLAYER_ID, seatRivalIds: seatRivalIds(s), rivalSeats: {},
          nongTiltState: s.nongTiltStateAtHandStart,
          rng: createRng(s.sessionSeed).fork(`hand-${s.handNumber}`).fork(`coach-${dec.record.decisionIndex}`),
        });
        if (coach.equity.pots.length > 1) multiPot++;
        expect(dec.estimatedEquity).toBe(coach.equity.effectiveEquity);
        expect(dec.chosenEv).toBe(type === 'fold' ? coach.ev.fold.ev : type === 'call' ? coach.ev.call!.ev : coach.ev.check!.ev);
      }
    }
    expect(multiPot).toBeGreaterThan(0);
  }, 30_000);

  it('G6 fallback spreads the review over many timer ticks and matches the sync result', () => {
    const timers = installManualTimers();
    vi.stubGlobal('Worker', undefined);
    const sync = playHand('g6-chunks', false);
    const deferred = playHand('g6-chunks', true);
    const review = runFallbackReview(deferred.pendingReview!, timers);
    expect(sync.lastHandReview!.decisions.length).toBeGreaterThan(0);
    expect(timers.scheduled).toBeGreaterThan(sync.lastHandReview!.decisions.length * 3);
    expect(review).toEqual(sync.lastHandReview);
  });
});
