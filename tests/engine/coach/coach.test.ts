import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoachPanel } from '../../../src/ui/sandbox/coach/CoachPanel';
import {
  assertHandInvariants,
  betAction,
  buildFixtureDeck,
  callAction,
  mustApply,
  mustDeclare,
  mustStartHand,
  raiseAction,
} from '../handTestHelpers';
import {
  analyzeOutsAgainstRange,
  canonicalizeComboCards,
  classifyClearSpot,
  evaluateClearSpotDecision,
  evaluateOutsCount,
  evaluateOutsProbabilityError,
  evaluatePotOddsError,
  extractDecisionSnapshot,
} from '../../../src/engine/calculator';
import { formatCard, parseCard } from '../../../src/engine/cards';
import { addChips, CHIP_SET, emptyChips, subtractChips, type ChipCounts } from '../../../src/engine/chips';
import { buildDrillSpotSolution, extractPublicTimelineForState } from '../../../src/engine/drill/solver';
import type { HandState, Street } from '../../../src/engine/handTypes';
import { getRivalSeatMetadata, type RivalId } from '../../../src/engine/rivals';
import { createRng } from '../../../src/engine/rng';
import {
  buildCoachGradeSummary,
  buildCoachReport,
  createCoachEquityJob,
  createCoachReportJob,
  gradeSelfCalc,
} from '../../../src/engine/coach';
import type { CoachInput, CoachReport } from '../../../src/engine/coach/types';
import { createCoachWorkerPayload, createPayloadReportJob } from '../../../src/ui/sandbox/coach/payload';
import { handleCoachWorkerMessage, type CoachWorkerMessage } from '../../../src/ui/sandbox/coach/workerHandler';
import { appendSandboxGrade, readSandboxGrades } from '../../../src/ui/drill/progressStorage';

const HERO_ID = 'hero';
const DEFAULT_STACK: ChipCounts = Object.freeze({ 5: 10, 10: 10, 50: 0, 100: 0 });
const ROYAL_BOARD = 'As Ks Qs Js Ts';
const COACH_SEED = 'coach-tests';

afterEach(() => { vi.restoreAllMocks(); });

describe('public coach input', () => {
  it('reconstructs the worker RNG from a public-only payload', () => {
    const input = flushFixture();
    const { state } = input;
    const payload = createCoachWorkerPayload(state, {
      heroId: input.heroId, seatRivalIds: input.seatRivalIds, rivalSeats: input.rivalSeats,
      equitySamples: input.equitySamples, perRivalSamples: input.perRivalSamples,
      sessionSeed: COACH_SEED, handNumber: 1, decisionIndex: 0,
    });
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toMatch(/holeCards|deck|outcome/i);
    for (const seat of state.seats.filter((seat) => seat.playerId !== HERO_ID)) {
      for (const card of seat.holeCards ?? []) expect(serialized).not.toContain(JSON.stringify(card));
    }
    assertHandInvariants(state);
    const job = createPayloadReportJob(structuredClone(payload));
    while (!job.step(7).done) assertHandInvariants(state);
    assertHandInvariants(state);
    expect(job.result()).toEqual(buildCoachReport(input));
  });
  it('matches the state path without including hidden cards, deck or outcome', () => {
    const input = flushFixture();
    const { state, ...rest } = input;
    const publicInput = {
      ...rest,
      snapshot: extractDecisionSnapshot(state, input.heroId, { includePublicSeats: true }),
      publicTimeline: extractPublicTimelineForState(state),
    };
    const serialized = JSON.stringify(publicInput);
    expect(serialized).not.toMatch(/holeCards|deck|outcome/);
    const job = createCoachReportJob(publicInput);
    while (!job.step(7).done) assertHandInvariants(state);
    assertHandInvariants(state);
    expect(job.result()).toEqual(buildCoachReport(input));
  });
});

function startFixture(options: {
  readonly hero?: string;
  readonly board?: string;
  readonly playerCount?: number;
  readonly stackOverrides?: Readonly<Record<string, ChipCounts>>;
  readonly openerId?: string;
} = {}): HandState {
  const playerCount = options.playerCount ?? 4;
  const playerIds = [HERO_ID, ...Array.from({ length: playerCount - 1 }, (_, i) => `r${i + 1}`)];
  const seats = playerIds.map((playerId) => ({
    playerId,
    stack: options.stackOverrides?.[playerId] ?? DEFAULT_STACK,
  }));
  const bank = subtractChips(
    CHIP_SET,
    seats.reduce((sum, seat) => addChips(sum, seat.stack), emptyChips()),
  );

  return mustStartHand({
    seats,
    bank,
    rng: createRng(COACH_SEED).fork('engine'),
    config: { enablePreflopBetting: true, dealerIndex: 0, tieBreakMode: 'split' },
    fixtures: {
      openerId: options.openerId ?? 'r1',
      deck: buildFixtureDeck({
        playerIds,
        dealerIndex: 0,
        holeCardsByPlayer: { hero: options.hero ?? 'Ah Jh' },
        board: options.board ?? '2h 8h Jc 5d Td',
      }),
    },
  }).state;
}

function coachInput(state: HandState, rivalId: RivalId = 'cao', decision = 0): CoachInput {
  const rivals = state.seats.filter((seat) => seat.playerId !== HERO_ID);
  return {
    state,
    heroId: HERO_ID,
    seatRivalIds: Object.fromEntries(rivals.map((seat) => [seat.playerId, rivalId])),
    rivalSeats: Object.fromEntries(rivals.map((seat) => [seat.playerId, getRivalSeatMetadata(rivalId)])),
    rng: createRng(COACH_SEED).fork('hand-1').fork(`coach-${decision}`),
    equitySamples: 37,
    perRivalSamples: 11,
  };
}

function checkToStreet(state: HandState, street: Street): HandState {
  while (state.street !== street) {
    state = mustApply(state, state.activePlayerId!, { type: 'check' }).state;
  }
  return state;
}

function headsUpPreflop(state: HandState, bet = 0): HandState {
  const action = bet > 0 ? betAction(state, 'r1', bet) : { type: 'check' as const };
  state = mustApply(state, 'r1', action).state;
  state = mustApply(state, 'r2', { type: 'fold' }).state;
  state = mustApply(state, 'r3', { type: 'fold' }).state;
  return mustApply(state, HERO_ID, bet > 0 ? callAction(state, HERO_ID) : { type: 'check' }).state;
}

function flushFixture(): CoachInput {
  const flop = headsUpPreflop(startFixture(), 15);
  return coachInput(mustApply(flop, 'r1', betAction(flop, 'r1', 20)).state);
}

function tenWayFlop(): HandState {
  let state = checkToStreet(startFixture({ playerCount: 10 }), 'flop');
  for (let i = 1; i <= 9; i++) {
    const rival = `r${i}`;
    state = mustApply(state, rival, i === 1 ? betAction(state, rival, 20) : callAction(state, rival)).state;
  }
  return state;
}

function summarize(input: CoachInput): CoachReport {
  const report = buildCoachReport(input);
  assertHandInvariants(input.state);
  return report;
}

function assertReportBounds(report: CoachReport): void {
  const percentages = [
    ...Object.values(report.hitPercent ?? {}),
    report.potOdds?.requiredEquityPercent,
    100 * report.equity.overall.equity,
    100 * report.equity.effectiveEquity,
  ];
  for (const percent of percentages) {
    if (percent != null) {
      expect(percent).toBeGreaterThanOrEqual(0);
      expect(percent).toBeLessThanOrEqual(100);
    }
  }
  for (const rival of report.equity.perRival) {
    expect(rival.equity).toBeGreaterThanOrEqual(0);
    expect(rival.equity).toBeLessThanOrEqual(1);
  }
  if (report.outs !== null) {
    const { count, cards, unseenCards, clean, dirty, chop } = report.outs;
    expect(count).toBe(cards.length);
    expect(clean.every((card) => cards.includes(card))).toBe(true);
    expect(new Set([...cards, ...dirty, ...chop].map(formatCard)).size)
      .toBeLessThanOrEqual(unseenCards);
  }
  if (report.potOdds !== null) {
    expect(report.potOdds.requiredEquity).toBe(
      report.callAmount / (report.potOdds.potBeforeCall + report.callAmount),
    );
  }
}

describe('Coach report', () => {
  it('finds a nine-out nut flush draw and 3.5-to-1 pot odds on the flop', () => {
    const report = summarize(flushFixture());
    // Four antes (20), a preflop bet/call (30), and the flop bet (20) make 70.
    // Hero needs 20 / (70 + 20) = 22.22%, for 70 / 20 = 3.5-to-1.
    expect(report).toMatchObject({ street: 'flop', potBeforeCall: 70, callAmount: 20 });
    expect(report.potOdds).toMatchObject({ requiredEquity: 20 / 90, potToCallLabel: '3.5-to-1' });
    // Four hearts are known. J♥ is already in hero's hand, so none of the
    // remaining nine hearts pair the board. None complete a rival straight flush.
    expect(report.outs?.cards.map(formatCard)).toEqual(['3h', '4h', '5h', '6h', '7h', '9h', 'Th', 'Qh', 'Kh']);
    expect(report.outs).toMatchObject({ count: 9, unseenCards: 47, chop: [] });
    expect(report.outs?.assumptionsVi).toContain('Hạng bài khi trúng: thùng.');
    expect(report.outs?.dirty.map(formatCard)).toEqual(['8s', 'Js', 'As', '8d', 'Jd', 'Ad', '8c', 'Ac']);
    expect(report.hitPercent?.nextCardPercent).toBeCloseTo(100 * 9 / 47, 10);
    // With two draws, subtract the chance of missing both, (38/47) × (37/46).
    expect(report.hitPercent?.toRiverPercent).toBeCloseTo(100 * (1 - (38 / 47) * (37 / 46)), 10);
    expect(report.hitPercent).toMatchObject({ ruleOf2Percent: 18, ruleOf4Percent: 36, ruleOf4AdjustedPercent: 35 });
    expect(report.ev.call?.ev).toBeCloseTo(report.equity.overall.equity * 90 - 20, 10);
    assertReportBounds(report);
  });

  it('finds all four sevens and four queens on an open-ended turn draw', () => {
    const flop = headsUpPreflop(startFixture({ hero: 'Tc Jd', board: '8s 9h 2c 5d Ad' }));
    const turn = checkToStreet(flop, 'turn');
    const report = summarize(coachInput(mustApply(turn, 'r1', betAction(turn, 'r1', 20)).state, 'da'));
    // Tc Jd + 8s 9h: any seven or queen completes the straight, clear against
    // this tight betting range. One card is left, so 8 / 46 = 17.39%, versus 2 × 8 = 16%.
    expect(report.outs?.cards.map(formatCard)).toEqual(['7s', 'Qs', '7h', 'Qh', '7d', 'Qd', '7c', 'Qc']);
    expect(report.outs?.count).toBe(8);
    expect(report.hitPercent?.nextCardPercent).toBeCloseTo(100 * 8 / 46, 10);
    expect(report.hitPercent).toMatchObject({
      toRiverPercent: null, ruleOf2Percent: 16, ruleOf4Percent: null, ruleOf4AdjustedPercent: null,
    });
    assertReportBounds(report);
  });

  it('gives preflop equity and pot/call without draw numbers', () => {
    let state = startFixture({ openerId: HERO_ID });
    const checkSpot = summarize(coachInput(state));
    // Only the four 5-chip antes are in the pot. All three players contest.
    expect(checkSpot).toMatchObject({ potBeforeCall: 20, callAmount: 0, outs: null, hitPercent: null });
    expect(checkSpot.outsReasonVi).toContain('Preflop');
    expect(checkSpot.equity.overall.samples).toBe(37);
    expect(checkSpot.equity.perRival.map(({ playerId }) => playerId)).toEqual(['r1', 'r2', 'r3']);
    assertReportBounds(checkSpot);

    state = startFixture();
    state = mustApply(state, 'r1', betAction(state, 'r1', 10)).state;
    state = mustApply(state, 'r2', callAction(state, 'r2')).state;
    state = mustApply(state, 'r3', callAction(state, 'r3')).state;
    const betSpot = summarize(coachInput(state));
    // The 20 antes plus 3 × 10 leave a call of 10 into 50, or 1/6.
    expect(betSpot.potOdds).toMatchObject({ potToCallLabel: '5-to-1', requiredEquity: 1 / 6 });
    expect(betSpot.ev.call?.precision).toBe('exact');
    assertReportBounds(betSpot);
  });

  it('continues to estimate live rivals who declare fold out of turn', () => {
    const state = startFixture({ openerId: HERO_ID });
    const declared = mustDeclare(state, 'r2', { type: 'fold' }).state;
    const report = summarize(coachInput(declared));
    const rival = report.equity.perRival.find(({ playerId }) => playerId === 'r2');
    expect(rival?.rangeSummaryVi).toContain('hô fold');
    expect(rival?.samples).toBe(11);
    expect(report.equity.overall.opponentIds).toContain('r2');
    assertReportBounds(report);
  });

  it('classifies a river call on a board that forces a heads-up split', () => {
    const flop = headsUpPreflop(startFixture({ board: ROYAL_BOARD }));
    const river = checkToStreet(flop, 'river');
    const report = summarize(coachInput(mustApply(river, 'r1', betAction(river, 'r1', 20)).state));
    // Royal flush on board: equity 1/2 for every range. Call needs 20/(40+20)
    // = 1/3, so the +16.67 pp margin is clear. EV = 60/2 − 20 = +10.
    expect(report).toMatchObject({ street: 'river', outs: null, hitPercent: null });
    expect(report.equity.overall.equity).toBe(1 / 2);
    expect(report.clearSpot).toMatchObject({ thresholdPp: 5, recommendedAction: 'call' });
    expect(report.clearSpot?.signedMarginPp).toBeCloseTo(100 * (1 / 2 - 1 / 3), 10);
    expect(report.ev.call?.ev).toBe(10);
    assertReportBounds(report);
  });

  it('weights a three-way main pot and heads-up side pot separately', () => {
    let state = startFixture({
      board: ROYAL_BOARD,
      stackOverrides: { r1: { 5: 4, 10: 0, 50: 0, 100: 0 } },
    });
    state = mustApply(state, 'r1', { type: 'check' }).state;
    state = mustApply(state, 'r2', { type: 'check' }).state;
    state = mustApply(state, 'r3', { type: 'fold' }).state;
    state = mustApply(state, HERO_ID, { type: 'check' }).state;
    state = mustApply(state, 'r1', betAction(state, 'r1', 15)).state;
    state = mustApply(state, 'r2', raiseAction(state, 'r2', 30)).state;
    state = mustApply(state, HERO_ID, callAction(state, HERO_ID)).state;
    state = checkToStreet(state, 'river');
    state = mustApply(state, 'r2', betAction(state, 'r2', 20)).state;
    const report = summarize(coachInput(state));
    // Contributions after call are 20/55/55 and 5 dead chips. The royal
    // flush ties all three for 65, and two for 70. EV = 65/3 + 70/2 − 20.
    expect(report).toMatchObject({ potBeforeCall: 115, callAmount: 20 });
    expect(report.equity.pots.map(({ potBeforeCall, heroAddedAmount, eligibleOpponentIds }) =>
      ({ potBeforeCall, heroAddedAmount, eligibleOpponentIds }),
    )).toEqual([
      { potBeforeCall: 65, heroAddedAmount: 0, eligibleOpponentIds: ['r1', 'r2'] },
      { potBeforeCall: 50, heroAddedAmount: 20, eligibleOpponentIds: ['r2'] },
    ]);
    expect(report.equity.overall.equity).toBeCloseTo(1 / 3, 10);
    expect(report.equity.effectiveEquity).toBeCloseTo((65 / 3 + 70 / 2) / 135, 10);
    expect(report.ev.call).toMatchObject({ totalEligiblePotAfterCall: 135, precision: 'exact' });
    expect(report.ev.call?.ev).toBeCloseTo(65 / 3 + 70 / 2 - 20, 10);
    assertReportBounds(report);
  });

  it('keeps live seats awaiting a river call eligible for the main pot', () => {
    const river = checkToStreet(startFixture({ board: ROYAL_BOARD, openerId: 'r3' }), 'river');
    const state = mustApply(river, 'r3', betAction(river, 'r3', 20)).state;
    const input = coachInput(state);
    const report = summarize(input);

    // The four 5-chip antes tie four ways. Only hero and r3 match the 20 bet,
    // so they split the 40 side pot. Return = 20/4 + 40/2 = 25. EV = 25 − 20.
    expect(report).toMatchObject({ potBeforeCall: 40, callAmount: 20 });
    expect(report.equity.pots).toMatchObject([
      { heroEligible: true, potBeforeCall: 20, heroAddedAmount: 0, eligibleOpponentIds: ['r1', 'r2', 'r3'] },
      { heroEligible: true, potBeforeCall: 20, heroAddedAmount: 20, eligibleOpponentIds: ['r3'] },
    ]);
    const [main, side] = report.equity.pots;
    expect(report.equity.overall).toMatchObject({ equity: 1 / 4, opponentIds: ['r1', 'r2', 'r3'] });
    expect(main?.estimate).toBe(report.equity.overall);
    expect(side?.estimate).toMatchObject({
      equity: 1 / 2, opponentIds: ['r3'], samples: 37, seedLabel: report.equity.overall.seedLabel,
    });
    expect(report.ev.call).toMatchObject({ totalEligiblePotAfterCall: 60, totalExpectedReturn: 25, ev: 5 });
    expect(report.equity.effectiveEquity).toBe(25 / 60);
    expect(report.potOdds?.requiredEquity).toBe(20 / 60);
    expect(report.clearSpot?.recommendedAction).toBe('call');
    expect(report.clearSpot?.signedMarginPp).toBeCloseTo(100 * 5 / 60, 10);
    expect(gradeSelfCalc({ report, answers: {}, action: 'call' }).action.status).toBe('good');
    expect(report.assumptionsVi).toContain(
      'Người chưa hành động (r1, r2) được tính là vẫn còn trong ván nhưng chưa bỏ thêm chip.',
    );

    const job = createCoachReportJob(input);
    while (!job.step(7).done) assertHandInvariants(state);
    assertHandInvariants(state);
    expect(job.result()).toEqual(report);
  });

  it('shows the effective equity that drives EV as the Hiện số headline in a side-pot spot', () => {
    const river = checkToStreet(startFixture({ board: ROYAL_BOARD, openerId: 'r3' }), 'river');
    const state = mustApply(river, 'r3', betAction(river, 'r3', 20)).state;
    const report = summarize(coachInput(state));
    const { effectiveEquity, overall } = report.equity;
    // overall (1/4, beats all three) differs from the pot-weighted equity (25/60) used for EV.
    expect(overall.equity).not.toBeCloseTo(effectiveEquity, 3);
    const eligible = report.equity.pots.reduce((sum, pot) => sum + (pot.heroEligible ? pot.potBeforeCall + pot.heroAddedAmount : 0), 0);
    expect(report.ev.call!.ev).toBeCloseTo(effectiveEquity * eligible - report.callAmount, 10);
    const fmt = (n: number) => Number((n * 100).toFixed(1)).toLocaleString('vi-VN');
    vi.spyOn(globalThis.performance, 'now').mockReturnValue(0);
    const html = renderToStaticMarkup(createElement(CoachPanel, {
      level: 'show', onLevel: () => {}, pot: 40, call: 20, street: 'river', active: true,
      answers: {}, onAnswers: () => {}, report, feedback: null,
    }));
    expect(html).toContain(`Equity dùng cho EV và kết luận: ${fmt(effectiveEquity)}%`);
    expect(html).toContain(`Equity pot chính trước ${overall.opponentIds.length} đối thủ: ${fmt(overall.equity)}%`);
    expect(html).not.toContain('Equity chung:');
    expect(html.indexOf('Người chưa hành động')).toBeGreaterThan(-1);
    expect(html.indexOf('Người chưa hành động')).toBeLessThan(html.indexOf('EV fold'));
  });

  it('shows one equity number in a single-pot spot, equal to overall', () => {
    const river = checkToStreet(headsUpPreflop(startFixture({ board: ROYAL_BOARD })), 'river');
    const report = summarize(coachInput(mustApply(river, 'r1', betAction(river, 'r1', 20)).state));
    {
      expect(report.equity.pots).toHaveLength(1);
      expect(report.equity.effectiveEquity).toBe(report.equity.overall.equity);
      vi.spyOn(globalThis.performance, 'now').mockReturnValue(0);
    const html = renderToStaticMarkup(createElement(CoachPanel, {
        level: 'show', onLevel: () => {}, pot: 40, call: 20, street: 'river', active: true,
        answers: {}, onAnswers: () => {}, report, feedback: null,
      }));
      expect(html).not.toContain('chỉ pot chính');
    }
  });

  it('grades a fold when the main pot is multiway even though the heads-up slice favors a call', () => {
    let state = startFixture({ hero: '3c Qd', board: '5c 2d Ts 2c Ac' });
    state = mustApply(state, 'r1', betAction(state, 'r1', 5)).state;
    for (const id of ['r2', 'r3', HERO_ID]) {
      state = mustApply(state, id, callAction(state, id)).state;
    }
    state = checkToStreet(state, 'river');
    state = mustApply(state, 'r1', { type: 'check' }).state;
    state = mustApply(state, 'r2', { type: 'check' }).state;
    state = mustApply(state, 'r3', betAction(state, 'r3', 25)).state;
    const input: CoachInput = {
      ...coachInput(state, 'dien'),
      seatRivalIds: { r1: 'ca', r2: 'ca', r3: 'dien' },
      rivalSeats: { r1: getRivalSeatMetadata('ca'), r2: getRivalSeatMetadata('ca'), r3: getRivalSeatMetadata('dien') },
      equitySamples: 240,
    };
    const report = summarize(input);

    // Main = 4 × (5 ante + 5 preflop) = 40, side = 2 × 25 = 50.
    // In the same 240 deals, hero earns 9 main shares and 83.5 side shares.
    // EV = 40 × 9/240 + 50 × 83.5/240 − 25 = −6.10417.
    // Extending the heads-up share to all 90 chips gives +6.3125 instead.
    expect(report.equity.pots).toMatchObject([
      { potBeforeCall: 40, heroAddedAmount: 0, eligibleOpponentIds: ['r1', 'r2', 'r3'] },
      { potBeforeCall: 25, heroAddedAmount: 25, eligibleOpponentIds: ['r3'] },
    ]);
    const [main, side] = report.equity.pots;
    expect(main?.estimate).toBe(report.equity.overall);
    expect(report.equity.overall.equity).toBe(9 / 240);
    expect(side?.estimate).toMatchObject({
      equity: 83.5 / 240, samples: 240, seedLabel: report.equity.overall.seedLabel,
    });
    const price = report.potOdds!.requiredEquity;
    const expectedReturn = 40 * (9 / 240) + 50 * (83.5 / 240);
    expect(price).toBe(25 / 90);
    expect(classifyClearSpot(side!.estimate!.equity, price).recommendedAction).toBe('call');
    expect(report.ev.call?.ev).toBeCloseTo(expectedReturn - 25, 10);
    expect(report.equity.effectiveEquity).toBeCloseTo(expectedReturn / 90, 10);
    expect(report.clearSpot?.recommendedAction).toBe('fold');
    expect(report.clearSpot?.signedMarginPp).toBeCloseTo(100 * (expectedReturn - 25) / 90, 10);
    expect(gradeSelfCalc({ report, answers: {}, action: 'fold' }).action.status).toBe('good');
    expect(gradeSelfCalc({ report, answers: {}, action: 'call' }).action.status).toBe('mistake');
    for (const chunk of [1, 7, 37, Infinity]) {
      const job = createCoachReportJob(input);
      while (!job.step(chunk).done) assertHandInvariants(state);
      assertHandInvariants(state);
      expect(job.result()).toEqual(report);
    }

    const payload = createCoachWorkerPayload(state, { heroId: input.heroId, seatRivalIds: input.seatRivalIds, rivalSeats: input.rivalSeats, equitySamples: input.equitySamples, perRivalSamples: input.perRivalSamples, sessionSeed: COACH_SEED, handNumber: 1, decisionIndex: 0 });
    const messages: CoachWorkerMessage[] = [];
    handleCoachWorkerMessage(payload, (message) => messages.push(message), (run) => run());
    expect(messages.at(-1)).toEqual({ type: 'result', report });
    assertHandInvariants(state);
    const { solution } = buildDrillSpotSolution({ ...input, conceptId: 'ev-comparison' });
    expect(solution.clearSpot.recommendedAction).toBe('call');
    assertHandInvariants(state);
  });

  it('prices a short all-in call using the winnable portion of the pot', () => {
    const flop = headsUpPreflop(startFixture({
      board: ROYAL_BOARD,
      stackOverrides: { hero: { 5: 3, 10: 0, 50: 0, 100: 0 } },
    }));
    const river = checkToStreet(flop, 'river');
    const report = summarize(coachInput(mustApply(river, 'r1', betAction(river, 'r1', 40)).state));
    // Total 20 antes + 40 bet; only 10 of that bet can be matched. Hero can
    // win 20 + 2×10, needs 10/40 = 25%, and nets 40/2 − 10 = +10.
    expect(report).toMatchObject({ potBeforeCall: 60, callAmount: 10, isCallAllIn: true });
    expect(report.potOdds).toMatchObject({ potBeforeCall: 30, requiredEquity: 1 / 4, potToCallLabel: '3-to-1' });
    expect(report.ev.call).toMatchObject({ excludedPotTotal: 30, ev: 10 });
    expect(gradeSelfCalc({ report, answers: {}, action: 'all-in' }).action.status).toBe('good');
    assertReportBounds(report);
  });

  it('shows the legal check EV and a no-call reason', () => {
    const flop = headsUpPreflop(startFixture({ board: ROYAL_BOARD }));
    const river = checkToStreet(flop, 'river');
    const report = summarize(coachInput(mustApply(river, 'r1', { type: 'check' }).state));
    // The 20 in antes are the entire pot. Checking returns 20 × 1/2 = 10 in expectation.
    expect(report).toMatchObject({ potBeforeCall: 20, callAmount: 0, potOdds: null, clearSpot: null });
    expect(report.potOddsReasonVi).toBe('Không có cược cần call.');
    expect(report.ev).toMatchObject({
      fold: { ev: 0, precision: 'exact' },
      call: null,
      check: { ev: 10, precision: 'estimated' },
    });
    assertReportBounds(report);
  });

  it('uses only the hero cards, public board and public decision state', () => {
    const input = flushFixture();
    const original = summarize(input);
    const alteredState: HandState = {
      ...input.state,
      deck: [...input.state.deck].reverse(),
      outcome: { kind: 'fold-win', winnerId: 'r2', potAmount: 500, revealedCards: false },
      seats: input.state.seats.map((seat) => seat.playerId === HERO_ID
        ? seat
        : { ...seat, holeCards: [parseCard('As'), parseCard('Ad')] }),
    };
    expect(summarize({ ...input, state: alteredState })).toEqual(original);

    const hidden = () => { throw new Error('Read a private field'); };
    Object.defineProperty(alteredState, 'deck', { get: hidden });
    Object.defineProperty(alteredState, 'outcome', { get: hidden });
    for (const seat of alteredState.seats) {
      if (seat.playerId !== HERO_ID) {
        Object.defineProperty(seat, 'holeCards', { get: hidden });
      }
    }
    expect(summarize({ ...input, state: alteredState })).toEqual(original);
    expect(JSON.parse(JSON.stringify(original))).toEqual(original);
    expect(Object.isFrozen(original)).toBe(true);
    expect(Object.isFrozen(original.outs?.cards)).toBe(true);
    expect(Object.isFrozen(original.equity.perRival[0])).toBe(true);
  });

  it('is repeatable and exposes a different seed label for a new decision index', () => {
    const input = flushFixture();
    const report = summarize(input);
    expect(summarize(coachInput(input.state))).toEqual(report);
    expect(summarize(coachInput(input.state, 'cao', 1)).equity.overall.seedLabel)
      .not.toBe(report.equity.overall.seedLabel);
  });

  it('assembles the full Worker report from the stepped equity result', () => {
    const input = flushFixture();
    const job = createCoachReportJob(input);
    for (let i = 0; i < 20; i++) {
      const { done } = job.step(7);
      assertHandInvariants(input.state);
      if (done) break;
    }
    expect(job.result()).toEqual(summarize(input));
    expect(job.result()).toBe(job.result());
  });

  it('runs all nine rival ranges with identical equity at every step size', () => {
    const state = tenWayFlop();
    const input = coachInput(state, 'dien');
    const report = summarize(input);
    expect(report.equity.perRival).toHaveLength(9);
    expect(report.equity.overall.opponentIds).toHaveLength(9);
    for (const chunk of [1, 7, 37, Infinity]) {
      const job = createCoachEquityJob(input);
      expect(() => job.result()).toThrow();
      let lastSamples = 0;
      for (let i = 0; i <= 1_000; i++) {
        const { done, samplesDone, samplesTotal } = job.step(chunk);
        assertHandInvariants(state);
        expect(samplesDone).toBeGreaterThanOrEqual(lastSamples);
        expect(samplesDone - lastSamples).toBeLessThanOrEqual(chunk);
        expect(samplesDone).toBeLessThanOrEqual(samplesTotal);
        lastSamples = samplesDone;
        if (done) break;
      }
      expect(job.result()).toEqual(report.equity);
      assertHandInvariants(state);
    }
    assertReportBounds(report);
  });

  it('reports a heads-up fallback when the shared range budget produces no joint sample', () => {
    const state = tenWayFlop();
    const input = coachInput(state);
    const report = summarize(input);
    // This seed and nine tight postflop ranges produce no disjoint tuple in
    // the attempt budget. The primary bettor is r1, so its range is the fallback.
    expect(report.equity.overall).toMatchObject({ fallbackPlayerId: 'r1', opponentIds: ['r1'], samples: 37 });
    expect(report.equity.overall.seedLabel).toContain('fallback-hu');
    expect(report.assumptionsVi.some((note) => note.includes('xung đột'))).toBe(true);
    expect(report.equity.perRival).toHaveLength(9);
    const job = createCoachEquityJob(input);
    for (let i = 0; i < 100; i++) {
      const { done } = job.step(7);
      assertHandInvariants(state);
      if (done) break;
    }
    expect(job.result()).toEqual(report.equity);
    assertReportBounds(report);
  });
});

describe('Calculator outs cache regression', () => {
  it('returns identical results with cold and warm ranks, including reversed combo cards', () => {
    const { state } = flushFixture();
    const { heroCards, board } = extractDecisionSnapshot(state, HERO_ID);
    const [a, b, c] = ['As', 'Ad', 'Ac'].map(parseCard);
    const combos = [
      { cards: [a!, b!] as const, weight: 1 },
      { cards: [a!, c!] as const, weight: 2 },
      { cards: [b!, c!] as const, weight: 3 },
    ];
    const input = { heroCards, board, opponentRange: { opponentId: 'r1', label: 'r1', combos } };
    const get = Map.prototype.get;
    let useCache = false;
    let hits = 0;
    const cacheReads = vi.spyOn(Map.prototype, 'get').mockImplementation(function (this: Map<unknown, unknown>, key) {
      const value: unknown = get.call(this, key);
      // The cache is local to a single analysis. Force its numeric rank reads
      // to miss for the cold pass, while retaining every other map's behavior.
      if (typeof key !== 'number' || typeof value !== 'object' || value === null || !('category' in value)) {
        return value;
      }
      hits++;
      return useCache ? value : undefined;
    });
    let cold;
    let warm;
    let reversedWarm;
    let coldHits;
    let warmHits;
    const reversed = combos.map(({ cards: [first, second], weight }) => ({
      cards: [second, first] as const, weight,
    }));
    try {
      cold = analyzeOutsAgainstRange(input);
      coldHits = hits;
      useCache = true;
      warm = analyzeOutsAgainstRange(input);
      warmHits = hits - coldHits;
      reversedWarm = analyzeOutsAgainstRange({ ...input, opponentRange: { ...input.opponentRange, combos: reversed } });
    } finally {
      cacheReads.mockRestore();
    }
    // As/Ad/Ac can be assembled in three ways, so its second and third ranks
    // are cache hits. Raw card order is canonicalized before the key is built.
    expect(coldHits).toBe(2);
    expect(warmHits).toBe(2);
    expect(hits - coldHits - warmHits).toBe(2);
    for (const { cards } of reversed) {
      const { cardIds: [high, low] } = canonicalizeComboCards(cards);
      expect(high).toBeGreaterThan(low);
    }
    expect(warm).toEqual(cold);
    expect(reversedWarm).toEqual(cold);
    assertHandInvariants(state);
  });
});

describe('Coach self-calc grading', () => {
  it('reports the K4 pot-odds miss as 3.6 percentage points', () => {
    const flop = headsUpPreflop(startFixture(), 10);
    const state = mustApply(flop, 'r1', betAction(flop, 'r1', 15)).state;
    const report = summarize(coachInput(state));
    // 20 ante + 2×10 preflop + 15 on the flop = 55. The price is 15/70
    // (21.43%), so a 25% answer misses by 3.57 pp, or 3.6 pp when displayed.
    const grade = gradeSelfCalc({ report, answers: { potOddsPercent: 25 }, action: 'call' });
    expect(grade.fields.potOddsPercent).toMatchObject({ status: 'wrong', noteVi: 'Lệch 3,6 điểm %.' });
    expect(grade.fields.potOddsPercent.delta).toBeCloseTo(25 - 100 * 15 / 70, 10);
    const summary = buildCoachGradeSummary({ report, grade });
    expect(summary.fields.potOddsPercent).toBe(grade.fields.potOddsPercent);
    let raw: string | null = null;
    const store = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } };
    appendSandboxGrade(summary, store);
    expect(readSandboxGrades(store)[0]).toEqual(summary);
    expect(readSandboxGrades(store)[0]?.source).toBe('sandbox');
    expect(Math.abs(readSandboxGrades(store)[0]!.fields.potOddsPercent!.delta!).toFixed(1)).toBe('3.6');
    expect(Object.keys(readSandboxGrades(store)[0]!.fields)).toEqual(['potOddsPercent']);
    assertHandInvariants(state);
  });

  it('matches the shared Drill counts, probabilities, tolerance and pot odds', () => {
    const input = flushFixture();
    const report = summarize(input);
    const { solution } = buildDrillSpotSolution({ ...input, conceptId: 'outs' });
    expect(report.outs?.count).toBe(solution.expectedOuts);
    expect(report.hitPercent?.nextCardPercent).toBe(solution.nextCardExactPercent);
    expect(report.hitPercent?.toRiverPercent).toBe(solution.toRiverExactPercent);
    expect(report.potOdds?.requiredEquity).toBe(solution.potOdds.requiredEquity);

    const grade = gradeSelfCalc({
      report,
      answers: { outs: 9, nextCardPercent: 22, potOddsPercent: 26 },
      action: 'call',
    });
    expect(evaluateOutsCount(9, solution.expectedOuts).isCorrect).toBe(true);
    expect(evaluateOutsProbabilityError(0.22, solution.nextCardExactProbability).withinTarget).toBe(true);
    expect(evaluatePotOddsError(0.26, solution.potOdds.requiredEquity).withinTarget).toBe(false);
    expect(grade.fields).toMatchObject({
      outs: { status: 'correct', delta: 0 },
      nextCardPercent: { status: 'close' },
      potOddsPercent: { status: 'wrong' },
      toRiverPercent: { status: 'skipped', given: null, delta: null },
    });
    expect(grade.fields.potOddsPercent.delta).toBeCloseTo(26 - 100 * 20 / 90, 10);
    expect(gradeSelfCalc({ report, answers: { outs: 8 }, action: 'raise' })).toMatchObject({
      fields: { outs: { status: 'wrong', delta: -1 } },
      action: { status: 'not-clear', countsTowardClearSpotMetric: false },
    });
    const summary = buildCoachGradeSummary({ report, grade });
    expect(Object.keys(summary.fields)).toEqual(['outs', 'nextCardPercent', 'potOddsPercent']);
    expect(summary.source).toBe('sandbox');
    expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
    assertHandInvariants(input.state);
  });

  it('grades actual call/fold actions and omits non-applicable fields from progress', () => {
    const flop = headsUpPreflop(startFixture({ board: ROYAL_BOARD }));
    const river = checkToStreet(flop, 'river');
    const input = coachInput(mustApply(river, 'r1', betAction(river, 'r1', 20)).state);
    const report = summarize(input);
    const spot = report.clearSpot!;
    for (const action of ['call', 'fold'] as const) {
      const grade = gradeSelfCalc({ report, answers: { outs: 9 }, action });
      const expected = evaluateClearSpotDecision({ ...spot, heroDecision: action });
      expect(grade.action.status).toBe(expected.isCorrect ? 'good' : 'mistake');
      expect(grade.fields.outs).toMatchObject({ status: 'not-applicable', expected: null, given: 9 });
      expect(buildCoachGradeSummary({ report, grade }).fields).toEqual({});
      assertHandInvariants(input.state);
    }
    let fourWay = checkToStreet(startFixture({ board: ROYAL_BOARD }), 'river');
    fourWay = mustApply(fourWay, 'r1', betAction(fourWay, 'r1', 20)).state;
    fourWay = mustApply(fourWay, 'r2', callAction(fourWay, 'r2')).state;
    fourWay = mustApply(fourWay, 'r3', callAction(fourWay, 'r3')).state;
    // Four shares of 1/4 and pot odds 20/100 = 20% give exactly 5 pp.
    const marginal = summarize(coachInput(fourWay));
    expect(gradeSelfCalc({ report: marginal, answers: {}, action: 'call' }).action.status).toBe('marginal');
  });
});

describe('K3 skipped Sandbox answers', () => {
  it('reveals expected values while recording no skipped fields', () => {
    const input = flushFixture();
    const report = summarize(input);
    const grade = gradeSelfCalc({ report, answers: {}, action: 'call' });
    expect(grade.fields.outs.expected).not.toBeNull();
    expect(grade.fields.potOddsPercent.expected).not.toBeNull();
    expect(buildCoachGradeSummary({ report, grade }).fields).toEqual({});
    assertHandInvariants(input.state);
  });
});
