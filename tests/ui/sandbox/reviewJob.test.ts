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

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const settings = { playerCount: 5, enabledRivalIds: ['da', 'ca', 'cao', 'soi', 'nong'], enablePreflopBetting: false } as const;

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

const seatRivalIds = (s: SandboxSessionState) => Object.fromEntries(Object.values(s.seatProfiles)
  .filter((p) => p.rivalId !== null).map((p) => [p.playerId, p.rivalId!]));

describe('hand review deferral and fallback', () => {
  it('B1 keeps deferReview after a settings new-session', () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint32Array) => { a[0] = 1; a[1] = 2; return a; } });
    const s = { ...createSandboxSession({ seed: 'b1', settings: { ...settings } }), deferReview: true };
    expect(applySettingsUpdate(s, s.appliedSettings, 'new-session').deferReview).toBe(true);
    expect(applySettingsUpdate({ ...s, deferReview: false }, s.appliedSettings, 'new-session').deferReview).toBe(false);
  });

  it('B2 builds the same review with Worker undefined, after a yield', async () => {
    vi.stubGlobal('Worker', undefined);
    const sync = playHand('b2-seed', false);
    const deferred = playHand('b2-seed', true);
    expect(sync.lastHandReview).not.toBeNull();
    expect(deferred.lastHandReview).toBeNull();
    expect(deferred.pendingReview).not.toBeNull();
    const review = await new Promise((resolve, reject) => {
      startReviewJob(deferred.pendingReview!, resolve, () => reject(new Error('review failed')));
    });
    expect(review).toEqual(sync.lastHandReview);
  });

  it('B2 cancel prevents the fallback result, and a failing build reports an error', async () => {
    vi.stubGlobal('Worker', undefined);
    const deferred = playHand('b2-cancel', true);
    const done = vi.fn();
    startReviewJob(deferred.pendingReview!, done, () => {})();
    await new Promise((r) => setTimeout(r, 5));
    expect(done).not.toHaveBeenCalled();
    await new Promise<void>((resolve) => {
      startReviewJob({ ...deferred.pendingReview!, hand: null as never }, done, resolve);
    });
    expect(done).not.toHaveBeenCalled();
  });

  it('B2 falls back when the Worker constructor throws', async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('blocked'); } });
    const sync = playHand('b2-throw', false);
    const deferred = playHand('b2-throw', true);
    const review = await new Promise((resolve, reject) => {
      startReviewJob(deferred.pendingReview!, resolve, () => reject(new Error('review failed')));
    });
    expect(review).toEqual(sync.lastHandReview);
  });

  it('terminates the Worker when postMessage throws and completes inline', async () => {
    const terminate = vi.fn();
    vi.stubGlobal('Worker', class { terminate = terminate; postMessage() { throw new Error('cannot post'); } });
    const deferred = playHand('post-throw', true);
    const review = await new Promise((resolve, reject) => {
      startReviewJob(deferred.pendingReview!, resolve, () => reject(new Error('review failed')));
    });
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(review).toEqual(playHand('post-throw', false).lastHandReview);
  });

  it('review equals panel numbers on side-pot decisions (no-Worker path)', async () => {
    vi.stubGlobal('Worker', undefined);
    let multiPot = 0;
    for (const seed of ['sp-1', 'sp-2', 'sp-3', 'sp-4']) {
      const s = playHand(seed, true);
      const review = await new Promise<NonNullable<SandboxSessionState['lastHandReview']>>((resolve, reject) => {
        startReviewJob(s.pendingReview!, resolve, () => reject(new Error('review failed')));
      });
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
  }, 60_000);

  it('G6 fallback spreads the review over many timer ticks and matches the sync result', async () => {
    vi.stubGlobal('Worker', undefined);
    const sync = playHand('g6-chunks', false);
    const deferred = playHand('g6-chunks', true);
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const review = await new Promise((resolve, reject) => {
      startReviewJob(deferred.pendingReview!, resolve, () => reject(new Error('review failed')));
    });
    const ticks = timers.mock.calls.length;
    timers.mockRestore();
    expect(sync.lastHandReview!.decisions.length).toBeGreaterThan(0);
    expect(ticks).toBeGreaterThan(sync.lastHandReview!.decisions.length * 3);
    expect(review).toEqual(sync.lastHandReview);
  }, 60_000);
});
