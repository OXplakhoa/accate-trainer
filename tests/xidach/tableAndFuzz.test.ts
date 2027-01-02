import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/engine/cards';
import { createRng } from '../../src/engine/rng';
import {
  DEFAULT_XIDACH_RULES,
  applyAction,
  applyTableAction,
  calculateNextCardOdds,
  calculatePlayerOdds,
  createRound,
  createTable,
  decide,
  evaluateHand,
  legalActions,
  publicView,
  resolveRules,
  startNextRound,
  totalChips,
  totalTableChips,
  type BotStyle,
  type SeatConfig,
  type XiDachAction,
} from '../../src/xidach';
import { buildDeckOverride } from './helpers';

describe('table session — dealer rotation & fixed mode', () => {
  it('rotates dealer after roundsPerDealer (default 3) consecutive rounds', () => {
    let table = createTable(
      {
        seats: [
          { seatId: 's0', stack: 500 },
          { seatId: 's1', stack: 500 },
          { seatId: 's2', stack: 500 },
        ],
      },
      'rotation-seed',
    );
    const initialTotal = totalTableChips(table);
    const dealersSeen: string[] = [];
    let rotationEvents = 0;

    const rng = createRng('rotation-play');
    for (let r = 0; r < 9; r++) {
      dealersSeen.push(table.dealerSeatId);
      const bets: Record<string, number> = {};
      for (const s of table.seats) {
        if (s.seatId !== table.dealerSeatId) {
          bets[s.seatId] = Math.min(10, s.stack);
        }
      }
      const started = startNextRound(table, bets);
      table = started.table;
      rotationEvents += started.events.filter((e) => e.type === 'dealerChange').length;

      while (table.currentRound && table.currentRound.phase !== 'finished') {
        const activeId = table.currentRound.activeSeatId!;
        const view = publicView(table.currentRound, activeId);
        const action = decide(view, table.rules, rng.fork(`r${r}`), 'balanced');
        const stepped = applyTableAction(table, action);
        table = stepped.table;
        rotationEvents += stepped.events.filter((e) => e.type === 'dealerChange').length;
      }
      expect(totalTableChips(table)).toBe(initialTotal);
    }

    expect(dealersSeen).toEqual(['s0', 's0', 's0', 's1', 's1', 's1', 's2', 's2', 's2']);
    expect(table.dealerSeatId).toBe('s0'); // wrapped back around after 9 rounds!
    expect(rotationEvents).toBe(3);
  });

  it('counts instant-finish rounds (dealer xì bàn) toward roundsPerDealer rotation', () => {
    const seatIds = ['s0', 's1'];
    const instantDeck = buildDeckOverride(seatIds, 's0', {
      s0: 'As Ah',
      s1: '9s 8h',
    });

    let table = createTable(
      {
        seats: [
          { seatId: 's0', stack: 200 },
          { seatId: 's1', stack: 200 },
        ],
        rules: { dealerMode: 'rotate', roundsPerDealer: 2 },
      },
      'instant-rot',
    );

    const r1 = startNextRound(table, { s1: 10 }, { deckOverride: instantDeck });
    table = r1.table;
    expect(r1.round.phase).toBe('finished');
    expect(table.dealerSeatId).toBe('s0');
    expect(table.roundsAsDealer).toBe(1);

    const r2 = startNextRound(table, { s1: 10 }, { deckOverride: instantDeck });
    table = r2.table;
    expect(r2.round.phase).toBe('finished');
    expect(table.dealerSeatId).toBe('s1');
    expect(table.roundsAsDealer).toBe(0);
    expect(r2.events.some((e) => e.type === 'dealerChange' && e.dealerSeatId === 's1')).toBe(true);
  });

  it('keeps the same dealer forever when dealerMode is fixed', () => {
    let table = createTable(
      {
        seats: [
          { seatId: 'boss', stack: 500 },
          { seatId: 'p1', stack: 500 },
          { seatId: 'p2', stack: 500 },
        ],
        initialDealerSeatId: 'boss',
        rules: { dealerMode: 'fixed', roundsPerDealer: 1 },
      },
      'fixed-seed',
    );

    const rng = createRng('fixed-play');
    for (let r = 0; r < 6; r++) {
      expect(table.dealerSeatId).toBe('boss');
      const started = startNextRound(table, { p1: 5, p2: 5 });
      table = started.table;
      expect(started.events.some((e) => e.type === 'dealerChange')).toBe(false);
      while (table.currentRound && table.currentRound.phase !== 'finished') {
        const activeId = table.currentRound.activeSeatId!;
        const action = decide(publicView(table.currentRound, activeId), table.rules, rng, 'cautious');
        const stepped = applyTableAction(table, action);
        table = stepped.table;
        expect(stepped.events.some((e) => e.type === 'dealerChange')).toBe(false);
      }
    }
    expect(table.dealerSeatId).toBe('boss');
  });
});

describe('odds.ts — exact one-card draw probabilities', () => {
  it('computes exact bust, burn, and total distribution for Kh 8d (total 18)', () => {
    const hand = parseCards('Kh 8d');
    const odds = calculateNextCardOdds(hand, hand, DEFAULT_XIDACH_RULES);

    expect(odds.unseenCount).toBe(50);
    // Safe cards: 4 Aces (19), 4 Twos (20), 4 Threes (21) = 12 -> 38 bust cards
    expect(odds.bustCount).toBe(38);
    expect(odds.bustProbability).toBeCloseTo(38 / 50, 12);
    // Burn (>= 28): need +10 -> 15 ten-value cards left (16 - Kh)
    expect(odds.burnCount).toBe(15);
    expect(odds.burnProbability).toBeCloseTo(15 / 50, 12);

    const probSum = Object.values(odds.totalDistribution).reduce((a, b) => a + b, 0);
    expect(probSum).toBeCloseTo(1, 12);
    expect(odds.totalCounts[19]).toBe(4);
    expect(odds.totalCounts[20]).toBe(4);
    expect(odds.totalCounts[21]).toBe(4);
    expect(odds.totalCounts[28]).toBe(15);
  });

  it('computes exact ngũ linh and bust odds on a 4-card hand (2h 3d 4c 5s = 14)', () => {
    const hand = parseCards('2h 3d 4c 5s');
    const odds = calculateNextCardOdds(hand, hand, DEFAULT_XIDACH_RULES);

    expect(odds.unseenCount).toBe(48);
    // Safe (<= 21, all ngũ linh): 4 As (15), 3 2s (16), 3 3s (17), 3 4s (18), 3 5s (19), 4 6s (20), 4 7s (21) = 24
    expect(odds.nguLinhCount).toBe(24);
    expect(odds.nguLinhProbability).toBeCloseTo(0.5, 12);
    expect(odds.bustCount).toBe(24);
    expect(odds.bustProbability).toBeCloseTo(0.5, 12);
  });

  it('handles 3-card soft hand transitioning to 4-card Ace=1 (zero bust chance!)', () => {
    // A + 5 + 5 = 21 with 3 cards; on 4th card Ace drops to 1 -> base is 11 -> max possible is 11+10=21!
    const hand = parseCards('As 5h 5d');
    const odds = calculateNextCardOdds(hand, hand, DEFAULT_XIDACH_RULES);
    expect(odds.unseenCount).toBe(49);
    expect(odds.bustCount).toBe(0);
    expect(odds.bustProbability).toBe(0);
    expect(odds.totalCounts[21]).toBe(16); // all 16 ten-value cards give 1+5+5+10=21
  });

  it('excludes revealed table cards (e.g., another player instant xì dách) from PublicView odds', () => {
    const seatIds = ['dealer', 'p1', 'p2'];
    const deck = buildDeckOverride(seatIds, 'dealer', {
      dealer: '9s 8h',
      p1: 'As Kd', // revealed immediately!
      p2: 'Kh 8d', // hero acting now, sees own 2 cards + p1's 2 revealed cards = 4 known cards
    });
    const state = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 10 },
          { seatId: 'p2', stack: 100, bet: 10 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'odds-view',
    );

    const view = publicView(state, 'p2');
    const odds = calculatePlayerOdds(view, state.rules);
    expect(odds.unseenCount).toBe(48);
    // As was revealed by p1, so only 3 Aces remain (for total 19)
    expect(odds.totalCounts[19]).toBe(3);
    // Kd and Kh are both known, so 14 ten-value cards remain (for burn 28)
    expect(odds.burnCount).toBe(14);
  });
});

describe('policy.ts — 3 styles behave distinctly using only PublicView', () => {
  it('bold hits on hard 17 far more often than cautious', () => {
    const seatIds = ['dealer', 'p1'];
    const deck = buildDeckOverride(seatIds, 'dealer', {
      dealer: 'Ts 7d',
      p1: 'Kh 7s', // hard 17
    });
    const state = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 10 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'policy-style-check',
    );
    const view = publicView(state, 'p1');
    const rng = createRng('policy-trials');

    let cautiousHits = 0;
    let balancedHits = 0;
    let boldHits = 0;
    for (let i = 0; i < 200; i++) {
      if (decide(view, state.rules, rng, 'cautious').type === 'hit') cautiousHits += 1;
      if (decide(view, state.rules, rng, 'balanced').type === 'hit') balancedHits += 1;
      if (decide(view, state.rules, rng, 'bold').type === 'hit') boldHits += 1;
    }

    expect(cautiousHits).toBe(0);
    expect(balancedHits).toBeGreaterThan(10);
    expect(boldHits).toBeGreaterThan(130);
    expect(boldHits).toBeGreaterThan(balancedHits);
  });
});

describe('2,000 seeded random rounds — chip conservation, no "non", termination & determinism', () => {
  it('plays 2,000 seeded rounds across 2..10 seats conserving chips and always terminating', () => {
    const masterRng = createRng('xidach-fuzz-2000');
    const styles: readonly BotStyle[] = ['cautious', 'balanced', 'bold'];

    let totalActionsExecuted = 0;
    let totalSelectiveChecks = 0;
    let totalShortfalls = 0;
    let totalBurns = 0;

    for (let roundIdx = 0; roundIdx < 2000; roundIdx++) {
      const roundRng = masterRng.fork(`round-${roundIdx}`);
      const seatCount = 2 + roundRng.int(9); // 2..10 seats
      const dealerIdx = roundRng.int(seatCount);
      const dealerSeatId = `seat-${dealerIdx}`;

      const seats: SeatConfig[] = [];
      for (let s = 0; s < seatCount; s++) {
        const seatId = `seat-${s}`;
        // Occasionally give a tight dealer stack to exercise shortfall paths too
        const stack =
          s === dealerIdx && roundIdx % 17 === 0
            ? 5 + roundRng.int(40)
            : 20 + roundRng.int(200);
        const bet = s === dealerIdx ? 0 : 1 + roundRng.int(Math.min(30, stack));
        seats.push({ seatId, stack, bet });
      }

      const rules = resolveRules({
        bothBustPush: roundIdx % 5 !== 0,
        burnAt: roundIdx % 7 === 0 ? null : 28,
        playerMin: 17,
        dealerMin: 16,
      });

      let state = createRound({ seats, dealerSeatId, rules }, roundRng.seed);
      const expectedTotalChips = totalChips(state);

      let steps = 0;
      const maxSteps = 4 * seatCount + 5;

      while (state.phase !== 'finished') {
        steps += 1;
        if (steps > maxSteps) {
          throw new Error(`Round ${roundIdx} exceeded maxSteps (${maxSteps})`);
        }

        const activeId = state.activeSeatId!;
        const actions = legalActions(state);
        if (actions.length === 0) {
          throw new Error(`Round ${roundIdx} has no legal actions while phase=${state.phase}`);
        }

        const view = publicView(state, activeId);
        if (view.legalActions.length !== actions.length) {
          throw new Error(`Round ${roundIdx} publicView.legalActions mismatch`);
        }

        // Mix bot policy (75%) and uniform random legal action (25%) for broad state-space coverage
        let action: XiDachAction;
        if (roundRng.next() < 0.75) {
          const style = roundRng.pick(styles);
          action = decide(view, rules, roundRng, style);
        } else {
          action = roundRng.pick(actions);
        }

        // Verify no "non" action is ever chosen or legal
        const activeSeat = state.seats.find((s) => s.seatId === activeId)!;
        const activeEval = evaluateHand(activeSeat.cards, rules);
        if (action.type === 'stand' && activeEval.total < rules.playerMin) {
          throw new Error(`Round ${roundIdx}: illegal stand below playerMin`);
        }
        if (
          (action.type === 'check' || action.type === 'checkAll') &&
          activeEval.total < rules.dealerMin
        ) {
          throw new Error(`Round ${roundIdx}: illegal dealer check below dealerMin`);
        }
        if (action.type === 'check') {
          totalSelectiveChecks += 1;
        }

        const result = applyAction(state, action);
        state = result.state;
        totalActionsExecuted += 1;

        // Every single step conserves total chips and keeps stacks non-negative integers
        if (totalChips(state) !== expectedTotalChips) {
          throw new Error(
            `Round ${roundIdx}: chip conservation violated (${totalChips(state)} !== ${expectedTotalChips})`,
          );
        }
        for (const seat of state.seats) {
          if (!Number.isInteger(seat.stack) || seat.stack < 0) {
            throw new Error(`Round ${roundIdx}: invalid stack ${seat.stack} for ${seat.seatId}`);
          }
          if (seat.cards.length > rules.maxCards) {
            throw new Error(`Round ${roundIdx}: seat ${seat.seatId} exceeded maxCards`);
          }
        }
      }

      // At round end: every non-dealer seat is settled, revealed, and valid
      if (state.activeSeatId !== null || legalActions(state).length !== 0) {
        throw new Error(`Round ${roundIdx}: finished round still active`);
      }
      if (totalChips(state) !== expectedTotalChips) {
        throw new Error(`Round ${roundIdx}: final chip total mismatch`);
      }

      const dealerSeat = state.seats.find((s) => s.seatId === dealerSeatId)!;
      const dealerEval = evaluateHand(dealerSeat.cards, rules);
      const dealerInstantSpecial =
        dealerEval.category === 'xi-ban' || dealerEval.category === 'xi-dach';

      for (const seat of state.seats) {
        if (seat.seatId === dealerSeatId) continue;
        if (seat.turnState !== 'settled' || seat.settlement === null) {
          throw new Error(`Round ${roundIdx}: player ${seat.seatId} not settled at round end`);
        }
        if (seat.settlement.shortfall > 0) {
          totalShortfalls += 1;
        }
        const playerEval = evaluateHand(seat.cards, rules);
        if (playerEval.isBurned) {
          totalBurns += 1;
        }
        // Unless dealer had instant xì bàn / xì dách, no player was ever settled "non"
        if (!dealerInstantSpecial) {
          const validFinish =
            playerEval.category === 'xi-ban' ||
            playerEval.category === 'xi-dach' ||
            playerEval.category === 'ngu-linh' ||
            playerEval.isBust ||
            playerEval.total >= rules.playerMin;
          if (!validFinish) {
            throw new Error(
              `Round ${roundIdx}: player ${seat.seatId} settled "non" with total ${playerEval.total}`,
            );
          }
        }
      }
    }

    expect(totalActionsExecuted).toBeGreaterThan(5000);
    expect(totalSelectiveChecks).toBeGreaterThan(100);
    expect(totalShortfalls).toBeGreaterThan(0);
    expect(totalBurns).toBeGreaterThan(0);
  });

  it('replays deterministically from the same seed across full multi-step rounds', () => {
    const playOnce = (seed: string) => {
      const rng = createRng(`${seed}:policy`);
      let state = createRound(
        {
          seats: [
            { seatId: 'dealer', stack: 300, bet: 0 },
            { seatId: 'p1', stack: 100, bet: 15 },
            { seatId: 'p2', stack: 100, bet: 20 },
            { seatId: 'p3', stack: 100, bet: 10 },
          ],
          dealerSeatId: 'dealer',
        },
        seed,
      );
      while (state.phase !== 'finished') {
        const view = publicView(state, state.activeSeatId!);
        const action = decide(view, state.rules, rng, 'balanced');
        state = applyAction(state, action).state;
      }
      return state;
    };

    for (const seed of ['det-1', 'det-2', 'det-3', 'det-4', 'det-5']) {
      expect(playOnce(seed)).toEqual(playOnce(seed));
    }
  });
});
