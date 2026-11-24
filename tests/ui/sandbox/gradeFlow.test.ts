import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gradeSelfCalc, type CoachGradeSummary, type CoachReport } from '../../../src/engine';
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
  startNextHand,
  stepOneBotTurn,
} from '../../../src/ui/sandbox/controller';
import { HERO_PLAYER_ID, type SandboxSessionState } from '../../../src/ui/sandbox/types';

type Updater = (prev: SandboxSessionState) => SandboxSessionState;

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

let cachedReport: CoachReport | null = null;
function realReport(): CoachReport {
  if (!cachedReport) {
    const job = createPayloadReportJob(buildPayload(heroSession()));
    while (!job.step(500).done) { /* run to completion */ }
    cachedReport = job.result();
  }
  return cachedReport;
}

/** Mimics SandboxApp: queued updaters, a render that refreshes the session ref, then the flush effect. */
function mount(initial: SandboxSessionState, ctx: Partial<ActionContext> = {}) {
  let session = initial;
  let feedback: CoachFeedbackState = EMPTY_FEEDBACK;
  let pending: Updater[] = [];
  let lastTurn = getHeroTurnIdentity(session, 1);
  const workers: FakeWorker[] = [];
  const rows: CoachGradeSummary[] = [];
  const flow = createGradeFlow({
    getSession: () => session,
    buildPayload,
    save: (row) => rows.push(row),
    setFeedback: (update) => { feedback = update(feedback); },
    startJob: (payload, callbacks) => startReportJob(payload, callbacks, {
      createWorker: () => { const worker = new FakeWorker(); workers.push(worker); return worker as unknown as Worker; },
    }),
  });
  const context: ActionContext = { mode: 'sandbox', level: 'self', answers: { outs: 9 }, visibleReport: null, ...ctx };
  const commit = () => {
    for (const update of pending) session = update(session);
    pending = [];
    flow.flush();
    const turn = getHeroTurnIdentity(session, 1);
    if (turn !== null && turn !== lastTurn) feedback = feedbackAtHeroTurnStart(feedback);
    lastTurn = turn;
  };
  return {
    flow, workers, rows,
    get session() { return session; },
    get feedback() { return feedback; },
    click(type: HeroActionType) {
      pending.push(flow.heroActionUpdater(type, getHeroTurnIdentity(session, 1), 1, context));
    },
    apply(update: Updater) { pending.push(update); },
    commit,
    release(index: number) {
      workers[index]!.onmessage?.({ data: { type: 'result', report: realReport() } });
    },
    /** Let the bots play until Hero is to act again (or the hand ends). */
    botsToHero() {
      while (session.hand && session.hand.phase === 'betting' && session.hand.activePlayerId !== HERO_PLAYER_ID) {
        session = stepOneBotTurn(session);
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
