import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addChips,
  applyAction,
  CHIP_SET,
  checkHandInvariants,
  chipValue,
  createDeck,
  createRng,
  emptyChips,
  formatCard,
  gradeSelfCalc,
  parseCards,
  startHand,
  subtractChips,
  type CoachGradeSummary,
  type CoachReport,
} from '../../../src/engine';
import { CoachPanel } from '../../../src/ui/sandbox/coach/CoachPanel';
import {
  createGradeFlow,
  EMPTY_FEEDBACK,
  feedbackAtHeroTurnStart,
  type ActionContext,
  type CoachFeedbackState,
  type HeroActionType,
} from '../../../src/ui/sandbox/coach/gradeFlow';
import { createCoachWorkerPayload, createPayloadReportJob } from '../../../src/ui/sandbox/coach/payload';
import { startReportJob } from '../../../src/ui/sandbox/coach/reportJob';
import {
  createSandboxSession,
  exchangeInHand,
  getHeroTurnIdentity,
  settleAwaitingPayout,
  stageChip,
  startNextHand,
  stepOneBotTurn,
  toggleAudioMute,
} from '../../../src/ui/sandbox/controller';
import { HERO_PLAYER_ID, type SandboxSessionState } from '../../../src/ui/sandbox/types';

type Updater = (prev: SandboxSessionState) => SandboxSessionState;
type StateUpdate = Updater | SandboxSessionState;

class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminated = 0;
  posted: unknown[] = [];
  postMessage(data: unknown) { this.posted.push(data); }
  terminate() { this.terminated += 1; }
}

function buildPayload(session: SandboxSessionState) {
  return createCoachWorkerPayload(session.hand!, {
    heroId: HERO_PLAYER_ID, seatRivalIds: {}, rivalSeats: {}, nongTiltState: session.nongTiltStateAtHandStart,
    sessionSeed: session.sessionSeed, handNumber: session.handNumber,
    decisionIndex: session.heroDecisionsCurrentHand.length,
  });
}

function heroSession(seed = 'review-1'): SandboxSessionState {
  let session = createSandboxSession({
    seed, settings: { playerCount: 4, coachLevel: 'self' }, fixtures: { openerId: HERO_PLAYER_ID },
  });
  while (session.hand!.activePlayerId !== HERO_PLAYER_ID) session = stepOneBotTurn(session);
  return session;
}

function reportFor(session: SandboxSessionState): CoachReport {
  const job = createPayloadReportJob(buildPayload(session));
  while (!job.step(500).done) { /* run to completion */ }
  return job.result();
}

/**
 * Deterministic flop fixture (seed `sol-r4-twice-hero`): Hero opens the flop with A♥ A♦ on A♠ A♣ 2♦.
 * After Hero checks (decision 0), the single active rival bets 5, giving Hero a Call 5 spot (decision 1)
 * that closes the flop and lets Hero open the turn in the same commit.
 */
function twiceHeroFlopFixture(): {
  session: SandboxSessionState;
  rivalBet5: (prev: SandboxSessionState) => SandboxSessionState;
} {
  const seed = 'sol-r4-twice-hero';
  const base = createSandboxSession({
    seed,
    settings: { playerCount: 4, enablePreflopBetting: true, tieBreakMode: 'split', coachLevel: 'show' },
  });
  const ids = base.hand!.seats.map((seat) => seat.playerId);
  const seats = ids.map((playerId) => ({ playerId, stack: { 5: 10, 10: 10, 50: 0, 100: 0 } }));
  const totalStacks = seats.reduce((acc, seat) => addChips(acc, seat.stack), emptyChips());
  const bank = subtractChips(CHIP_SET, totalStacks);
  const hero = parseCards('Ah Ad');
  const board = parseCards('As Ac 2d 3c 7d');
  const pool = createDeck().filter((card) => ![...hero, ...board].some((reserved) => formatCard(reserved) === formatCard(card)));
  const deck = [];
  for (let round = 0; round < 2; round += 1) {
    for (let j = 1; j <= ids.length; j += 1) {
      deck.push(ids[j % ids.length] === HERO_PLAYER_ID ? hero[round]! : pool.shift()!);
    }
  }
  deck.push(...board, ...pool);
  const started = startHand({
    seats,
    bank,
    rng: createRng(seed).fork('engine'),
    config: { enablePreflopBetting: true, dealerIndex: 0, tieBreakMode: 'split' },
    fixtures: { openerId: HERO_PLAYER_ID, deck },
  });
  if (!started.ok) throw new Error(started.message);
  let hand = started.state;
  expect(checkHandInvariants(hand).ok).toBe(true);
  for (const type of ['check', 'check', 'fold', 'fold'] as const) {
    const res = applyAction(hand, hand.activePlayerId!, { type });
    if (!res.ok) throw new Error(res.message);
    hand = res.state;
    expect(checkHandInvariants(hand).ok).toBe(true);
  }
  expect(hand.street).toBe('flop');
  expect(hand.activePlayerId).toBe(HERO_PLAYER_ID);
  const rivalBet5 = (prev: SandboxSessionState): SandboxSessionState => {
    const chips = { 5: 1, 10: 0, 50: 0, 100: 0 };
    const res = applyAction(prev.hand!, prev.hand!.activePlayerId!, { type: 'bet', chips, amount: chipValue(chips) });
    if (!res.ok) throw new Error(res.message);
    expect(checkHandInvariants(res.state).ok).toBe(true);
    return { ...prev, hand: res.state };
  };
  return { session: { ...base, hand, deferReview: true }, rivalBet5 };
}

let cachedTwiceHeroReports: { reportA: CoachReport; reportB: CoachReport } | null = null;
function twiceHeroReports(): { reportA: CoachReport; reportB: CoachReport } {
  if (!cachedTwiceHeroReports) {
    const { session, rivalBet5 } = twiceHeroFlopFixture();
    const reportA = reportFor(session);
    const app = mount(session, { level: 'show', answers: {}, visibleReport: reportA });
    app.click('check');
    app.commit();
    app.apply(rivalBet5);
    app.commit();
    const reportB = reportFor(app.session);
    cachedTwiceHeroReports = { reportA, reportB };
  }
  return cachedTwiceHeroReports;
}

let cachedReport: CoachReport | null = null;
function realReport(): CoachReport {
  if (!cachedReport) {
    cachedReport = reportFor(heroSession());
  }
  return cachedReport;
}

/**
 * Mimics SandboxApp's exact React render + effect order:
 * 1. Queued updaters and non-functional value replacements run in order (with optional StrictMode double-invoke).
 * 2. Render updates `sessionRef.current` before effects run.
 * 3. Hero-turn-start effect (`feedbackAtHeroTurnStart`) runs BEFORE the session-change `flush(session)` effect.
 */
function mount(
  initial: SandboxSessionState,
  opts: Partial<ActionContext> & { strictMode?: boolean } = {},
) {
  const { strictMode = false, ...ctx } = opts;
  let session = initial;
  const sessionRef = { current: initial };
  let generation = 1;
  let feedback: CoachFeedbackState = EMPTY_FEEDBACK;
  let pending: StateUpdate[] = [];
  let lastTurn = getHeroTurnIdentity(session, generation);
  const workers: FakeWorker[] = [];
  const rows: CoachGradeSummary[] = [];
  const flow = createGradeFlow({
    getSession: () => sessionRef.current,
    getGeneration: () => generation,
    buildPayload,
    save: (row) => rows.push(row),
    setFeedback: (update) => { feedback = update(feedback); },
    startJob: (payload, callbacks) => startReportJob(payload, callbacks, {
      createWorker: () => { const worker = new FakeWorker(); workers.push(worker); return worker as unknown as Worker; },
    }),
  });
  const baseContext: ActionContext = { mode: 'sandbox', level: 'self', answers: { outs: 9 }, visibleReport: null, ...ctx };
  const commit = () => {
    let next = session;
    const updates = pending;
    pending = [];
    for (const update of updates) {
      if (typeof update === 'function') {
        if (strictMode) update(next);
        next = update(next);
      } else {
        next = update;
      }
    }
    if (Object.is(next, session)) return;
    const prevSeed = session.sessionSeed;
    session = next;
    // Render phase: refresh sessionRef before effects execute.
    sessionRef.current = session;
    // Previous [session.sessionSeed] cleanup runs before new effects on seed change.
    if (session.sessionSeed !== prevSeed) flow.dispose();
    // Effect 1 (SandboxApp.tsx): Hero-turn-start runs BEFORE session-change flush.
    const turn = getHeroTurnIdentity(session, generation);
    if (turn !== lastTurn) {
      lastTurn = turn;
      if (turn !== null) feedback = feedbackAtHeroTurnStart(feedback);
    }
    // Effect 2 (SandboxApp.tsx): reset feedback when sessionSeed changes.
    if (session.sessionSeed !== prevSeed) feedback = EMPTY_FEEDBACK;
    // Effect 3 (SandboxApp.tsx): flush committed session.
    flow.flush(session);
  };
  return {
    flow, workers, rows,
    get session() { return session; },
    get feedback() { return feedback; },
    click(type: HeroActionType, override?: Partial<ActionContext>) {
      pending.push(
        flow.heroActionUpdater(type, getHeroTurnIdentity(sessionRef.current, generation), generation, {
          ...baseContext,
          ...override,
        }),
      );
    },
    apply(update: Updater) { pending.push(update); },
    /** Simulates a non-functional `setSession(value)` that overwrites earlier queued updaters. */
    replace(value: SandboxSessionState) { pending.push(value); },
    bumpGeneration() { generation += 1; },
    commit,
    release(index: number, report: CoachReport = realReport()) {
      workers[index]!.onmessage?.({ data: { type: 'result', report } });
    },
    /** Let the bots play until Hero is to act again (or the hand ends). */
    botsToHero() {
      while (session.hand && session.hand.phase === 'betting' && session.hand.activePlayerId !== HERO_PLAYER_ID) {
        pending.push(stepOneBotTurn);
        commit();
      }
    },
  };
}

describe('Tự tính grade flow (app wiring with a controllable Worker)', () => {
  beforeEach(() => { vi.spyOn(globalThis.performance, 'now').mockReturnValue(0); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('fix 1: persists a grade released after the next hand began, without displaying it', () => {
    const app = mount(heroSession());
    app.click('fold');
    app.commit();
    expect(app.workers).toHaveLength(1);
    app.botsToHero();
    app.apply((prev) => {
      let next = prev;
      while (next.hand?.phase === 'betting') next = stepOneBotTurn(next);
      return startNextHand(settleAwaitingPayout(next));
    });
    app.commit();
    expect(app.session.handNumber).toBe(2);
    app.release(0);
    expect(app.rows).toHaveLength(1);
    expect(app.feedback).toEqual(EMPTY_FEEDBACK);
  });

  it('fix 2: two clicks in one task start one job and save one row', () => {
    const app = mount(heroSession());
    app.click('fold');
    app.click('fold');
    app.commit();
    expect(app.workers).toHaveLength(1);
    app.release(0);
    app.workers[1]?.onmessage?.({ data: { type: 'result', report: realReport() } });
    expect(app.rows).toHaveLength(1);
  });

  it('fix 2: a rejected action (stale turn) starts no job', () => {
    const app = mount(heroSession());
    const stale = app.flow.heroActionUpdater('fold', 'stale-turn-key', 1, { mode: 'sandbox', level: 'self', answers: {}, visibleReport: null });
    app.apply(stale);
    app.commit();
    expect(app.workers).toHaveLength(0);
    expect(app.rows).toHaveLength(0);
  });

  it('fix 3: a grade released during bot play stays as "Lượt trước" when Hero regains the turn, until the next action', () => {
    const app = mount(heroSession());
    const action = (['call', 'check'] as const).find((type) => {
      const trial = mount(heroSession());
      trial.click(type);
      trial.commit();
      return trial.session.hand!.activePlayerId !== HERO_PLAYER_ID && trial.session.hand!.phase === 'betting';
    })!;
    app.click(action);
    app.commit();
    expect(app.session.hand!.activePlayerId).not.toBe(HERO_PLAYER_ID);
    app.release(0);
    expect(app.feedback.shown).not.toBeNull();
    app.botsToHero();
    expect(app.session.hand!.activePlayerId).toBe(HERO_PLAYER_ID);
    expect(app.feedback.shown).toBeNull();
    expect(app.feedback.previous).not.toBeNull();
    app.click('fold');
    app.commit();
    expect(app.feedback.previous).toBeNull();
  });

  it('fix 3: feedback never exposes the current turn (previous holds the earlier decision only)', () => {
    const app = mount(heroSession());
    app.click('fold');
    app.commit();
    app.release(0);
    expect(app.feedback.shown?.report.street).toBe(realReport().street);
    expect(feedbackAtHeroTurnStart(app.feedback)).toEqual({ shown: null, previous: app.feedback.shown });
    expect(feedbackAtHeroTurnStart(EMPTY_FEEDBACK)).toBe(EMPTY_FEEDBACK);
  });

  it('terminates pending jobs on dispose and drops their results', () => {
    const app = mount(heroSession());
    app.click('fold');
    app.commit();
    app.flow.dispose();
    app.release(0);
    expect(app.workers[0]!.terminated).toBeGreaterThan(0);
    expect(app.rows).toHaveLength(0);
  });

  it('check then non-functional mute replacement in one batch starts 0 jobs, then real Check (Outs 8) grades once', () => {
    const app = mount(heroSession());
    const staleMuted = toggleAudioMute(app.session);
    app.click('check', { answers: { outs: 9 } });
    app.replace(staleMuted);
    app.commit();
    expect(app.session.heroDecisionsCurrentHand).toHaveLength(0);
    expect(app.session.appliedSettings.audio.muted).toBe(true);
    expect(app.workers).toHaveLength(0);
    expect(app.rows).toHaveLength(0);

    app.click('check', { answers: { outs: 8 } });
    app.commit();
    expect(app.session.heroDecisionsCurrentHand).toHaveLength(1);
    expect(app.workers).toHaveLength(1);
    app.release(0);
    expect(app.rows).toHaveLength(1);
    expect(app.rows[0]!.fields.outs?.given).toBe(8);
  });

  it('functional toggleAudioMute in the same batch as Check commits both Check and mute', () => {
    const app = mount(heroSession());
    app.click('check', { answers: { outs: 9 } });
    app.apply((prev) => toggleAudioMute(prev));
    app.commit();
    expect(app.session.appliedSettings.audio.muted).toBe(true);
    expect(app.session.heroDecisionsCurrentHand).toHaveLength(1);
    expect(app.workers).toHaveLength(1);
    app.release(0);
    expect(app.rows).toHaveLength(1);
    expect(app.rows[0]!.fields.outs?.given).toBe(9);
  });

  it('StrictMode double-invoke of the updater still starts only 1 job and grades once', () => {
    const app = mount(heroSession(), { strictMode: true });
    app.click('check', { answers: { outs: 9 } });
    app.commit();
    expect(app.workers).toHaveLength(1);
    app.release(0);
    expect(app.rows).toHaveLength(1);
  });

  it('StrictMode double-invoke followed by a discarded batch still allows the real Check to be graded', () => {
    const app = mount(heroSession(), { strictMode: true });
    const staleMuted = toggleAudioMute(app.session);
    app.click('check', { answers: { outs: 9 } });
    app.replace(staleMuted);
    app.commit();
    expect(app.workers).toHaveLength(0);
    expect(app.rows).toHaveLength(0);

    app.click('check', { answers: { outs: 8 } });
    app.commit();
    expect(app.workers).toHaveLength(1);
    app.release(0);
    expect(app.rows).toHaveLength(1);
    expect(app.rows[0]!.fields.outs?.given).toBe(8);
  });

  it('grades once when the hand ends and moves to the next hand within the same batch (deferReview true and false)', () => {
    for (const deferReview of [true, false]) {
      const app = mount({ ...heroSession(), deferReview });
      app.click('fold', { answers: { outs: 7 } });
      app.apply((prev) => {
        let next = prev;
        while (next.hand?.phase === 'betting') next = stepOneBotTurn(next);
        return startNextHand(settleAwaitingPayout(next));
      });
      app.commit();
      expect(app.session.handNumber).toBe(2);
      expect(app.workers).toHaveLength(1);
      app.release(0);
      expect(app.rows).toHaveLength(1);
      expect(app.rows[0]!.fields.outs?.given).toBe(7);
      expect(app.feedback).toEqual(EMPTY_FEEDBACK);
    }
  });

  it('grades once when the hand completes within the same batch without advancing handNumber', () => {
    const app = mount({ ...heroSession(), deferReview: true });
    app.click('fold', { answers: { outs: 6 } });
    app.apply((prev) => {
      let next = prev;
      while (next.hand?.phase === 'betting') next = stepOneBotTurn(next);
      return settleAwaitingPayout(next);
    });
    app.commit();
    expect(app.session.handNumber).toBe(1);
    expect(app.session.hand?.phase).toBe('complete');
    expect(app.workers).toHaveLength(1);
    app.release(0);
    expect(app.rows).toHaveLength(1);
    expect(app.rows[0]!.fields.outs?.given).toBe(6);
    expect(app.feedback.shown).not.toBeNull();
  });

  it('discards a candidate if the updater bailed out with an identical session reference before a later real Check', () => {
    const app = mount(heroSession());
    const original = app.session;
    app.click('check', { answers: { outs: 9 } });
    app.replace(original);
    app.commit();
    expect(app.workers).toHaveLength(0);

    app.click('check', { answers: { outs: 8 } });
    app.commit();
    expect(app.workers).toHaveLength(1);
    app.release(0);
    expect(app.rows).toHaveLength(1);
    expect(app.rows[0]!.fields.outs?.given).toBe(8);
  });

  it('drops a staged candidate if deal generation advanced before commit', () => {
    const app = mount(heroSession());
    app.click('check', { answers: { outs: 9 } });
    app.bumpGeneration();
    app.commit();
    expect(app.workers).toHaveLength(0);
    expect(app.rows).toHaveLength(0);
  });

  it('routes Hiện số visibleReport feedback to Lượt trước when Hero regains the turn in the same batch (hero-turn-start before flush)', () => {
    const app = mount(heroSession(), { level: 'show', visibleReport: realReport() });
    app.click('check');
    app.apply((prev) => {
      let next = prev;
      while (next.hand && next.hand.phase === 'betting' && next.hand.activePlayerId !== HERO_PLAYER_ID) {
        next = stepOneBotTurn(next);
      }
      return next;
    });
    app.commit();
    expect(app.session.hand?.activePlayerId).toBe(HERO_PLAYER_ID);
    expect(app.workers).toHaveLength(0);
    expect(app.feedback.shown).toBeNull();
    expect(app.feedback.previous?.report).toBe(realReport());
  });

  it('Hiện số: older async A released after newer sync B keeps B as Lượt trước (Sol r4 B1)', () => {
    const { session, rivalBet5 } = twiceHeroFlopFixture();
    const { reportA, reportB } = twiceHeroReports();
    const app = mount(session, { level: 'show', answers: {}, visibleReport: null });

    // Decision A (index 0): Check before live report is ready -> graded asynchronously.
    app.click('check', { visibleReport: null });
    app.commit();
    expect(app.workers).toHaveLength(1);
    expect(app.session.heroDecisionsCurrentHand).toHaveLength(1);

    // Rival bets 5 -> Hero faces Call 5 on flop.
    app.apply(rivalBet5);
    app.commit();
    expect(app.session.hand?.activePlayerId).toBe(HERO_PLAYER_ID);
    expect(reportB.clearSpot?.isClearSpot).toBe(true);
    expect(reportB.clearSpot?.recommendedAction).toBe('call');

    // Decision B (index 1): live report ready, Hero calls 5 -> closes flop and Hero opens turn in same commit.
    app.apply((prev) => stageChip(prev, 5));
    app.click('call', { visibleReport: reportB });
    app.commit();
    expect(app.session.hand?.street).toBe('turn');
    expect(app.session.hand?.activePlayerId).toBe(HERO_PLAYER_ID);
    expect(app.session.heroDecisionsCurrentHand).toHaveLength(2);
    expect(app.workers).toHaveLength(1);
    expect(app.feedback.shown).toBeNull();
    expect(app.feedback.previous?.report).toBe(reportB);
    expect(app.feedback.previous?.grade.action.status).toBe('good');

    // Late release of older Worker A must NOT replace B's Lượt trước verdict.
    app.release(0, reportA);
    expect(app.feedback.shown).toBeNull();
    expect(app.feedback.previous?.report).toBe(reportB);
    expect(app.feedback.previous?.grade.action.action).toBe('call');
    expect(app.rows).toHaveLength(0);
  });

  it('Hiện số: newer async B replaces older sync A when B finishes (reverse order)', () => {
    const { session, rivalBet5 } = twiceHeroFlopFixture();
    const { reportA, reportB } = twiceHeroReports();
    const app = mount(session, { level: 'show', answers: {}, visibleReport: null });

    // Decision A (index 0): live report ready -> sync publish.
    app.click('check', { visibleReport: reportA });
    app.commit();
    expect(app.workers).toHaveLength(0);
    expect(app.feedback.shown?.report).toBe(reportA);

    // Rival bets 5 -> Hero turn 2 moves A to Lượt trước.
    app.apply(rivalBet5);
    app.commit();
    expect(app.feedback.shown).toBeNull();
    expect(app.feedback.previous?.report).toBe(reportA);

    // Decision B (index 1): live report not ready -> async grading.
    app.apply((prev) => stageChip(prev, 5));
    app.click('call', { visibleReport: null });
    app.commit();
    expect(app.workers).toHaveLength(1);
    expect(app.feedback).toEqual(EMPTY_FEEDBACK);

    // Release newer B -> displays B as Lượt trước on turn.
    app.release(0, reportB);
    expect(app.feedback.shown).toBeNull();
    expect(app.feedback.previous?.report).toBe(reportB);
    expect(app.feedback.previous?.grade.action.action).toBe('call');
    expect(app.rows).toHaveLength(0);
  });

  it('Tự tính: older async A released after newer async B still persists A without overwriting B display', () => {
    const { session, rivalBet5 } = twiceHeroFlopFixture();
    const { reportA, reportB } = twiceHeroReports();
    const selfSession: SandboxSessionState = {
      ...session,
      appliedSettings: { ...session.appliedSettings, coachLevel: 'self' },
    };
    const app = mount(selfSession, { level: 'self', visibleReport: null });

    app.click('check', { answers: { outs: 9 } });
    app.commit();
    app.apply(rivalBet5);
    app.commit();

    app.apply((prev) => stageChip(prev, 5));
    app.click('call', { answers: { outs: 0, potOddsPercent: 16.7 } });
    app.commit();
    expect(app.workers).toHaveLength(2);

    // Newer B finishes first.
    app.release(1, reportB);
    expect(app.rows).toHaveLength(1);
    expect(app.rows[0]!.action.action).toBe('call');
    expect(app.feedback.previous?.report).toBe(reportB);

    // Older A finishes second: persisted to progress, but display keeps B.
    app.release(0, reportA);
    expect(app.rows).toHaveLength(2);
    expect(app.rows[1]!.fields.outs?.given).toBe(9);
    expect(app.feedback.shown).toBeNull();
    expect(app.feedback.previous?.report).toBe(reportB);
  });

  it('Tự tính: older async A finishing before newer async B shows A as Lượt trước, then newer B wins display', () => {
    const { session, rivalBet5 } = twiceHeroFlopFixture();
    const { reportA, reportB } = twiceHeroReports();
    const selfSession: SandboxSessionState = {
      ...session,
      appliedSettings: { ...session.appliedSettings, coachLevel: 'self' },
    };
    const app = mount(selfSession, { level: 'self', visibleReport: null });

    app.click('check', { answers: { outs: 9 } });
    app.commit();
    app.apply(rivalBet5);
    app.commit();

    app.apply((prev) => stageChip(prev, 5));
    app.click('call', { answers: { outs: 0 } });
    app.commit();
    expect(app.workers).toHaveLength(2);

    // Older A finishes while B is still pending -> A displays as Lượt trước and persists.
    app.release(0, reportA);
    expect(app.rows).toHaveLength(1);
    expect(app.feedback.previous?.report).toBe(reportA);

    // Newer B finishes -> B persists and replaces display.
    app.release(1, reportB);
    expect(app.rows).toHaveLength(2);
    expect(app.feedback.shown).toBeNull();
    expect(app.feedback.previous?.report).toBe(reportB);
  });

  it('mixed levels: older Tự tính async A late after newer Hiện số sync B still persists A without replacing B display', () => {
    const { session, rivalBet5 } = twiceHeroFlopFixture();
    const { reportA, reportB } = twiceHeroReports();
    const app = mount(session, { level: 'self', visibleReport: null });

    // Decision A in Tự tính -> async Worker 0 held.
    app.click('check', { level: 'self', answers: { outs: 9 }, visibleReport: null });
    app.commit();
    expect(app.workers).toHaveLength(1);

    app.apply(rivalBet5);
    app.commit();

    // Hero switches to Hiện số and takes Decision B with visibleReport ready -> sync publish.
    app.apply((prev) => stageChip(prev, 5));
    app.click('call', { level: 'show', answers: {}, visibleReport: reportB });
    app.commit();
    expect(app.workers).toHaveLength(1);
    expect(app.feedback.previous?.report).toBe(reportB);

    // Older Tự tính Worker A completes -> persists A's row, but keeps B displayed.
    app.release(0, reportA);
    expect(app.rows).toHaveLength(1);
    expect(app.rows[0]!.fields.outs?.given).toBe(9);
    expect(app.feedback.shown).toBeNull();
    expect(app.feedback.previous?.report).toBe(reportB);
  });
});

describe('Lượt trước display and turn identity', () => {
  beforeEach(() => { vi.spyOn(globalThis.performance, 'now').mockReturnValue(0); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('fix 4: the delayed "Lượt trước" line shows the error magnitude like the immediate result', () => {
    const report = realReport();
    const grade = gradeSelfCalc({ report, answers: { outs: 0, nextCardPercent: 99, potOddsPercent: 1 }, action: 'fold' });
    const props = {
      level: 'self' as const, onLevel: () => {}, pot: 0, call: 0, street: null, active: false, answers: {}, onAnswers: () => {}, report: null,
    };
    const immediate = renderToStaticMarkup(createElement(CoachPanel, { ...props, feedback: { report, grade } }));
    const late = renderToStaticMarkup(createElement(CoachPanel, { ...props, feedback: null, previousFeedback: { report, grade } }));
    expect(immediate).toContain('lệch');
    expect(late).toContain('lệch');
    expect(late.match(/lệch [^<·]*/g)).toEqual(immediate.match(/lệch [^<·]*/g));
  });

  it('fix 5: a chip exchange inside the same Hero turn keeps the turn identity (so the answer inputs are kept)', () => {
    const before = heroSession('p4-c3-exchange');
    const rivalId = before.hand!.seats.find((seat) => seat.playerId !== HERO_PLAYER_ID)!.playerId;
    const after = exchangeInHand(before, {
      fromPlayerId: HERO_PLAYER_ID,
      target: { kind: 'player', playerId: rivalId },
      give: { 5: 0, 10: 0, 50: 1, 100: 0 },
      receive: { 5: 0, 10: 5, 50: 0, 100: 0 },
    });
    expect(after.hand!.timeline.length).toBeGreaterThan(before.hand!.timeline.length);
    expect(getHeroTurnIdentity(after, 1)).not.toBeNull();
    expect(getHeroTurnIdentity(after, 1)).toBe(getHeroTurnIdentity(before, 1));
  });
});
