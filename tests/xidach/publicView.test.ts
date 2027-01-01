import { describe, expect, it } from 'vitest';
import { applyAction, createRound, publicView } from '../../src/xidach';
import { buildDeckOverride } from './helpers';

describe('publicView — leaks zero hidden information', () => {
  it('busted unsettled player is indistinguishable from stood unsettled player (3 cards)', () => {
    const seatIds = ['dealer', 'p1', 'p2'];

    // State A: p1 has 10 + 6 = 16 -> hits 8 -> 24 (BUST, silent!)
    const deckBust = buildDeckOverride(
      seatIds,
      'dealer',
      {
        dealer: 'Ts 7h',
        p1: 'Kd 6c',
        p2: '9s 9h',
      },
      '8d', // p1 busts at 24
    );

    // State B: p1 has 6 + 5 = 11 -> hits 8 -> 19 -> STANDS!
    const deckStand = buildDeckOverride(
      seatIds,
      'dealer',
      {
        dealer: 'Ts 7h',
        p1: '6d 5c',
        p2: '9s 9h',
      },
      '8d', // p1 gets 19 and stands
    );

    let stateA = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 20 },
          { seatId: 'p2', stack: 100, bet: 20 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deckBust,
      },
      'leak-bust-stand',
    );
    stateA = applyAction(stateA, { type: 'hit' }).state; // p1 busts -> turn passes to p2

    let stateB = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 20 },
          { seatId: 'p2', stack: 100, bet: 20 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deckStand,
      },
      'leak-bust-stand',
    );
    stateB = applyAction(stateB, { type: 'hit' }).state; // p1 hits to 19
    stateB = applyAction(stateB, { type: 'stand' }).state; // p1 stands -> turn passes to p2

    // Verify internal states actually differ (busted vs stood)
    expect(stateA.seats.find((s) => s.seatId === 'p1')!.turnState).toBe('busted');
    expect(stateB.seats.find((s) => s.seatId === 'p1')!.turnState).toBe('stood');

    // Public views for dealer, p2, and spectator (null) MUST be 100% identical!
    expect(publicView(stateA, 'dealer')).toEqual(publicView(stateB, 'dealer'));
    expect(publicView(stateA, 'p2')).toEqual(publicView(stateB, 'p2'));
    expect(publicView(stateA, null)).toEqual(publicView(stateB, null));

    const p1FromDealer = publicView(stateA, 'dealer').seats.find((s) => s.seatId === 'p1')!;
    expect(p1FromDealer.status).toBe('done');
    expect(p1FromDealer.cardCount).toBe(3);
    expect(p1FromDealer.cards).toBeNull();
    expect(p1FromDealer.evaluation).toBeNull();

    // p1 still sees their own bust!
    const p1Self = publicView(stateA, 'p1').seats.find((s) => s.seatId === 'p1')!;
    expect(p1Self.cards).toHaveLength(3);
    expect(p1Self.evaluation?.isBust).toBe(true);
    expect(p1Self.evaluation?.total).toBe(24);
  });

  it('5-card ngũ linh is indistinguishable from 5-card bust until settled', () => {
    const seatIds = ['dealer', 'p1'];

    // State A: p1 draws to 5-card ngũ linh (2+3+4+5+6 = 20)
    const deckNguLinh = buildDeckOverride(
      seatIds,
      'dealer',
      { dealer: 'Ts 8h', p1: '2s 3h' },
      '4d 5c 6s',
    );
    // State B: p1 draws to 5-card bust (2+3+4+5+9 = 23)
    const deckFiveBust = buildDeckOverride(
      seatIds,
      'dealer',
      { dealer: 'Ts 8h', p1: '2s 3h' },
      '4d 5c 9s',
    );

    const runToDealerTurn = (deck: typeof deckNguLinh) => {
      let s = createRound(
        {
          seats: [
            { seatId: 'dealer', stack: 200, bet: 0 },
            { seatId: 'p1', stack: 100, bet: 20 },
          ],
          dealerSeatId: 'dealer',
          deckOverride: deck,
        },
        'leak-5card',
      );
      s = applyAction(s, { type: 'hit' }).state;
      s = applyAction(s, { type: 'hit' }).state;
      s = applyAction(s, { type: 'hit' }).state;
      return s;
    };

    const stateA = runToDealerTurn(deckNguLinh);
    const stateB = runToDealerTurn(deckFiveBust);

    expect(stateA.phase).toBe('dealer-turn');
    expect(stateB.phase).toBe('dealer-turn');
    expect(stateA.seats.find((s) => s.seatId === 'p1')!.turnState).toBe('five-card');
    expect(stateB.seats.find((s) => s.seatId === 'p1')!.turnState).toBe('busted');

    // Dealer cannot tell whether p1's 5 cards are ngũ linh or bust!
    expect(publicView(stateA, 'dealer')).toEqual(publicView(stateB, 'dealer'));
  });

  it('does not leak whether active player is below or above playerMin via legalActions', () => {
    const seatIds = ['dealer', 'p1', 'p2'];

    const deckLow = buildDeckOverride(seatIds, 'dealer', {
      dealer: 'Ts 7h',
      p1: '4s 5h', // 9 < 17 (legalActions = [hit])
      p2: '9s 8d',
    });
    const deckHigh = buildDeckOverride(seatIds, 'dealer', {
      dealer: 'Ts 7h',
      p1: 'Ks 9h', // 19 >= 17 (legalActions = [hit, stand])
      p2: '9s 8d',
    });

    const base = {
      seats: [
        { seatId: 'dealer', stack: 200, bet: 0 },
        { seatId: 'p1', stack: 100, bet: 10 },
        { seatId: 'p2', stack: 100, bet: 10 },
      ],
      dealerSeatId: 'dealer',
    };

    const stateLow = createRound({ ...base, deckOverride: deckLow }, 'leak-min');
    const stateHigh = createRound({ ...base, deckOverride: deckHigh }, 'leak-min');

    expect(publicView(stateLow, 'p2')).toEqual(publicView(stateHigh, 'p2'));
    expect(publicView(stateLow, 'dealer')).toEqual(publicView(stateHigh, 'dealer'));
    expect(publicView(stateLow, 'p2').legalActions).toEqual([]);
    expect(publicView(stateLow, 'p1').legalActions).toHaveLength(1);
    expect(publicView(stateHigh, 'p1').legalActions).toHaveLength(2);
  });

  it('shows the dealer hand to everyone after a selective check, and keeps unchecked players hidden', () => {
    const seatIds = ['dealer', 'p1', 'p2'];
    // Two dealer hands (16 vs 19) that BOTH beat busted p1; dealer checks p1 while p2 is unsettled.
    const makeState = (dealerHand: string) => {
      const deck = buildDeckOverride(
        seatIds,
        'dealer',
        {
          dealer: dealerHand,
          p1: 'Tc 6d', // 16 -> hits Kd -> 26 bust
          p2: '9s 9c', // 18 -> stands
        },
        'Kd',
      );
      let s = createRound(
        {
          seats: [
            { seatId: 'dealer', stack: 200, bet: 0 },
            { seatId: 'p1', stack: 100, bet: 10 },
            { seatId: 'p2', stack: 100, bet: 10 },
          ],
          dealerSeatId: 'dealer',
          deckOverride: deck,
        },
        'leak-dealer-selective',
      );
      s = applyAction(s, { type: 'hit' }).state; // p1 busts
      s = applyAction(s, { type: 'stand' }).state; // p2 stands
      s = applyAction(s, { type: 'check', targetSeatIds: ['p1'] }).state;
      return s;
    };

    const state16 = makeState('Ts 6h');
    const state19 = makeState('Ts 9h');

    for (const [state, total] of [[state16, 16], [state19, 19]] as const) {
      for (const viewer of ['p1', 'p2', null]) {
        const dealerSeat = publicView(state, viewer).seats.find((x) => x.seatId === 'dealer')!;
        expect(dealerSeat.cards).toHaveLength(2);
        expect(dealerSeat.evaluation?.total).toBe(total);
      }
      // p2 has not been checked yet, so the dealer still cannot see that hand.
      const p2FromDealer = publicView(state, 'dealer').seats.find((x) => x.seatId === 'p2')!;
      expect(p2FromDealer.cards).toBeNull();
      expect(p2FromDealer.evaluation).toBeNull();
    }
  });
});
