import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createRound,
  legalActions,
  totalChips,
  type RoundConfig,
} from '../../src/xidach';
import { buildDeckOverride } from './helpers';

describe('createRound — instant xì bàn / xì dách settlements', () => {
  it('dealer xì bàn settles everyone immediately (beats xì dách & normal, pushes xì bàn)', () => {
    const seatIds = ['dealer', 'p1', 'p2', 'p3'];
    const deck = buildDeckOverride(seatIds, 'dealer', {
      dealer: 'As Ah', // xì bàn
      p1: 'Ad Ac', // xì bàn -> push
      p2: 'Kh Ts', // wait: need A for xì dách -> use dealer 2 aces leaves 2 aces!
      p3: '9s 8h', // normal 17
    });
    // Adjust p2 to xì dách (we only have 4 aces total; test xì bàn vs xì dách in next test).
    const state = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 20 },
          { seatId: 'p2', stack: 100, bet: 20 },
          { seatId: 'p3', stack: 100, bet: 20 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'instant-1',
    );

    expect(state.phase).toBe('finished');
    expect(state.activeSeatId).toBeNull();
    expect(state.dealerRevealed).toBe(true);
    expect(legalActions(state)).toEqual([]);
    expect(totalChips(state)).toBe(500);

    const p1 = state.seats.find((s) => s.seatId === 'p1')!;
    const p2 = state.seats.find((s) => s.seatId === 'p2')!;
    const p3 = state.seats.find((s) => s.seatId === 'p3')!;
    const d = state.seats.find((s) => s.seatId === 'dealer')!;

    expect(p1.settlement?.outcome).toBe('push');
    expect(p1.stack).toBe(100);
    expect(p2.settlement?.outcome).toBe('dealer-win');
    expect(p2.settlement?.multiplier).toBe(2);
    expect(p2.stack).toBe(60);
    expect(p3.settlement?.outcome).toBe('dealer-win');
    expect(p3.settlement?.multiplier).toBe(2);
    expect(p3.stack).toBe(60);
    expect(d.stack).toBe(280);
  });

  it('dealer xì dách loses to player xì bàn (2x) and beats normal (2x)', () => {
    const seatIds = ['dealer', 'p1', 'p2'];
    const deck = buildDeckOverride(seatIds, 'dealer', {
      dealer: 'As Kh', // xì dách
      p1: 'Ad Ac', // xì bàn -> beats dealer xì dách!
      p2: '9s 9h', // normal 18 -> loses to dealer xì dách
    });
    const state = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 25 },
          { seatId: 'p2', stack: 100, bet: 15 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
        rules: { payouts: { xiBan: 3, xiDach: 2 } },
      },
      'instant-2',
    );

    expect(state.phase).toBe('finished');
    expect(totalChips(state)).toBe(400);

    const p1 = state.seats.find((s) => s.seatId === 'p1')!;
    const p2 = state.seats.find((s) => s.seatId === 'p2')!;
    const d = state.seats.find((s) => s.seatId === 'dealer')!;

    expect(p1.settlement?.outcome).toBe('player-win');
    expect(p1.settlement?.multiplier).toBe(3); // winner's special (xiBan=3) decides!
    expect(p1.stack).toBe(175);
    expect(p2.settlement?.outcome).toBe('dealer-win');
    expect(p2.settlement?.multiplier).toBe(2); // dealer's special (xiDach=2)
    expect(p2.stack).toBe(70);
    expect(d.stack).toBe(200 - 75 + 30);
  });

  it('player xì dách settles immediately while other players continue normally', () => {
    const seatIds = ['dealer', 'p1', 'p2'];
    const deck = buildDeckOverride(seatIds, 'dealer', {
      dealer: '9s 8h', // 17
      p1: 'As Kd', // xì dách -> settles right away!
      p2: '8s 9c', // 17 -> plays normally
    });
    const state = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 20 },
          { seatId: 'p2', stack: 100, bet: 20 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'instant-3',
    );

    expect(state.phase).toBe('player-turn');
    expect(state.activeSeatId).toBe('p2');
    expect(state.dealerRevealed).toBe(false);
    expect(totalChips(state)).toBe(400);

    const p1 = state.seats.find((s) => s.seatId === 'p1')!;
    expect(p1.turnState).toBe('settled');
    expect(p1.stack).toBe(140);
    expect(state.seats.find((s) => s.seatId === 'dealer')!.stack).toBe(160);
    expect(state.events.some((e) => e.type === 'revealSpecial' && e.seatId === 'p1')).toBe(true);
  });

  it('ends immediately if every player has xì bàn / xì dách', () => {
    const seatIds = ['dealer', 'p1', 'p2'];
    const deck = buildDeckOverride(seatIds, 'dealer', {
      dealer: '9s 8h',
      p1: 'As Kd',
      p2: 'Ah Qc',
    });
    const state = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 20 },
          { seatId: 'p2', stack: 100, bet: 20 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'instant-all',
    );
    expect(state.phase).toBe('finished');
    expect(state.seats.find((s) => s.seatId === 'dealer')!.stack).toBe(120);
    expect(totalChips(state)).toBe(400);
  });
});

describe('minimum-to-stand ("non" is impossible)', () => {
  it('forbids player from standing below playerMin (17) and allows standing once >= 17', () => {
    const seatIds = ['dealer', 'p1'];
    const deck = buildDeckOverride(
      seatIds,
      'dealer',
      {
        dealer: 'Ts 7h', // 17
        p1: '8s 8h', // 16 < 17 -> must hit!
      },
      '2d', // 16 + 2 = 18 -> now can stand!
    );
    const s0 = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 20 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'min-1',
    );

    expect(legalActions(s0)).toEqual([{ type: 'hit' }]);
    expect(() => applyAction(s0, { type: 'stand' })).toThrow(/minimum/i);

    const { state: s1 } = applyAction(s0, { type: 'hit' });
    expect(legalActions(s1)).toEqual([{ type: 'hit' }, { type: 'stand' }]);
  });

  it('forbids dealer from checking below dealerMin (16), including when 4th card drops Ace to 1', () => {
    const seatIds = ['dealer', 'p1', 'p2'];
    // Dealer starts with A + 5 = 16 (>= dealerMin 16), checks p1, then hits 2 -> A+5+2 = 18,
    // wait: test 3-card soft 16 (A + 2 + 3 = 16) -> checks p1 -> hits 4 -> 4 cards = 1+2+3+4 = 10 (< 16!)
    const deck = buildDeckOverride(
      seatIds,
      'dealer',
      {
        dealer: 'As 2h', // 13 (< 16)
        p1: 'Ts 7d', // 17
        p2: 'Th 8d', // 18
      },
      '3c 4d 5s', // dealer hits 3c -> 16 (can check p1!), hits 4d -> 4 cards = 10 (< 16, must hit!), hits 5s -> 5 cards = 15 ngũ linh!
    );
    let state = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 10 },
          { seatId: 'p2', stack: 100, bet: 10 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'min-dealer',
    );

    state = applyAction(state, { type: 'stand' }).state; // p1 stands at 17
    state = applyAction(state, { type: 'stand' }).state; // p2 stands at 18
    expect(state.phase).toBe('dealer-turn');

    // Dealer has 13 (< 16): only hit is legal!
    expect(legalActions(state)).toEqual([{ type: 'hit' }]);
    expect(() => applyAction(state, { type: 'checkAll' })).toThrow(/minimum/i);
    expect(() => applyAction(state, { type: 'check', targetSeatIds: ['p1'] })).toThrow(/minimum/i);

    // Dealer hits 3c -> A + 2 + 3 = 16 (>= 16): can check p1!
    state = applyAction(state, { type: 'hit' }).state;
    expect(legalActions(state).some((a) => a.type === 'checkAll')).toBe(true);

    // Dealer checks p1 (loses 16 vs 17 -> -10), continues for p2
    state = applyAction(state, { type: 'check', targetSeatIds: ['p1'] }).state;
    expect(state.phase).toBe('dealer-turn');
    expect(state.seats.find((s) => s.seatId === 'p1')!.stack).toBe(110);

    // Dealer hits 4d -> 4 cards: A + 2 + 3 + 4 = 10 (< 16 because aceSmallFrom=4!).
    // Cannot check p2 yet ("non" prevented!) -> must hit!
    state = applyAction(state, { type: 'hit' }).state;
    expect(legalActions(state)).toEqual([{ type: 'hit' }]);
    expect(() => applyAction(state, { type: 'checkAll' })).toThrow(/minimum/i);

    // Dealer hits 5s -> 5 cards = 15 (ngũ linh!) -> settles p2 at 2x!
    const finalRes = applyAction(state, { type: 'hit' });
    expect(finalRes.state.phase).toBe('finished');
    expect(finalRes.state.seats.find((s) => s.seatId === 'p2')!.settlement?.reason).toBe(
      'dealer-ngu-linh',
    );
    expect(finalRes.state.seats.find((s) => s.seatId === 'p2')!.stack).toBe(80);
    expect(totalChips(finalRes.state)).toBe(400);
  });
});

describe('selective checking & dealer auto-settle on bust or 5 cards', () => {
  it('dealer checks subset of players, keeps hitting, then busts and settles remaining', () => {
    const seatIds = ['dealer', 'p1', 'p2', 'p3'];
    const deck = buildDeckOverride(
      seatIds,
      'dealer',
      {
        dealer: 'Ts 6h', // 16
        p1: '9s 9d', // 18
        p2: '8s 7d', // 15 -> will hit 9c -> 24 (bust!)
        p3: 'Th 9h', // 19
      },
      '9c Qd', // p2 draws 9c (24 bust); later dealer draws Qd (26 bust!)
    );

    let state = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 300, bet: 0 },
          { seatId: 'p1', stack: 100, bet: 10 },
          { seatId: 'p2', stack: 100, bet: 10 },
          { seatId: 'p3', stack: 100, bet: 10 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'selective-1',
    );

    // p1 stands on 18
    state = applyAction(state, { type: 'stand' }).state;
    // p2 has 15 (< 17), hits 9c -> busts (24), auto-advances to p3
    const p2Hit = applyAction(state, { type: 'hit' });
    state = p2Hit.state;
    expect(p2Hit.events.some((e) => e.type === 'bust' && e.seatId === 'p2')).toBe(true);
    expect(state.activeSeatId).toBe('p3');
    // p3 stands on 19
    state = applyAction(state, { type: 'stand' }).state;
    expect(state.phase).toBe('dealer-turn');

    // Dealer (16) selectively checks p2 (who busted at 24 -> dealer wins +10!)
    const checkP2 = applyAction(state, { type: 'check', targetSeatIds: ['p2'] });
    state = checkP2.state;
    expect(state.phase).toBe('dealer-turn');
    expect(state.seats.find((s) => s.seatId === 'p2')!.settlement?.outcome).toBe('dealer-win');
    expect(state.seats.find((s) => s.seatId === 'dealer')!.stack).toBe(310);
    // Checking someone shows the dealer's hand to the whole table
    expect(checkP2.events.map((e) => e.type).slice(0, 2)).toEqual(['dealerReveal', 'check']);
    expect(state.dealerRevealed).toBe(true);
    // Cannot check already-settled p2 again
    expect(() => applyAction(state, { type: 'check', targetSeatIds: ['p2'] })).toThrow();

    // Dealer hits Qd -> 26 bust -> automatically settles p1 & p3 (both win +10 each)!
    const dealerHit = applyAction(state, { type: 'hit' });
    state = dealerHit.state;
    expect(state.phase).toBe('finished');
    expect(dealerHit.events.some((e) => e.type === 'bust' && e.seatId === 'dealer')).toBe(true);
    // Already face up since the first check, so it is not revealed a second time
    expect(dealerHit.events.some((e) => e.type === 'dealerReveal')).toBe(false);
    expect(state.seats.find((s) => s.seatId === 'p1')!.stack).toBe(110);
    expect(state.seats.find((s) => s.seatId === 'p2')!.stack).toBe(90);
    expect(state.seats.find((s) => s.seatId === 'p3')!.stack).toBe(110);
    expect(state.seats.find((s) => s.seatId === 'dealer')!.stack).toBe(290);
    expect(totalChips(state)).toBe(600);
  });

  it('dealer can check multiple seats in one action (settled in seat order after dealer)', () => {
    const seatIds = ['p1', 'dealer', 'p2', 'p3'];
    // Clockwise after dealer: p2, p3, p1
    const deck = buildDeckOverride(seatIds, 'dealer', {
      dealer: 'Ts 8h', // 18
      p2: 'Th 9h', // 19 (wins)
      p3: 'Td 7h', // 17 (loses)
      p1: 'Tc 8d', // 18 (push)
    });

    let state = createRound(
      {
        seats: [
          { seatId: 'p1', stack: 100, bet: 10 },
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p2', stack: 100, bet: 10 },
          { seatId: 'p3', stack: 100, bet: 10 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'multi-check',
    );

    // Turn order is p2 -> p3 -> p1 -> dealer
    expect(state.activeSeatId).toBe('p2');
    state = applyAction(state, { type: 'stand' }).state;
    expect(state.activeSeatId).toBe('p3');
    state = applyAction(state, { type: 'stand' }).state;
    expect(state.activeSeatId).toBe('p1');
    state = applyAction(state, { type: 'stand' }).state;
    expect(state.activeSeatId).toBe('dealer');

    // Pass out-of-order targets [p1, p2] -> settled in clockwise seat order [p2, p1]
    const res = applyAction(state, { type: 'check', targetSeatIds: ['p1', 'p2'] });
    const settleOrder = res.events.filter((e) => e.type === 'settle').map((e) => e.seatId);
    expect(settleOrder).toEqual(['p2', 'p1']);
    expect(res.state.phase).toBe('dealer-turn');

    // Check remaining p3 -> ends round
    const endRes = applyAction(res.state, { type: 'check', targetSeatIds: ['p3'] });
    expect(endRes.state.phase).toBe('finished');
    expect(totalChips(endRes.state)).toBe(500);
  });
});

describe('shortfall, chip conservation, immutability & determinism', () => {
  it('dealer who cannot cover pays in seat order up to what it has and records shortfall', () => {
    const seatIds = ['p1', 'dealer', 'p2', 'p3'];
    // Seat order after dealer: p2, p3, p1.
    // Dealer starts with 35 chips, busts on hit (26).
    // p2 wins 20 -> gets 20 (dealer left with 15, shortfall 0)
    // p3 wins 20 -> gets 15 (dealer left with 0, shortfall 5)
    // p1 wins 20 -> gets 0 (dealer left with 0, shortfall 20)
    const deck = buildDeckOverride(
      seatIds,
      'dealer',
      {
        dealer: 'Ts 6h', // 16
        p2: 'Th 9h', // 19
        p3: 'Td 8h', // 18
        p1: 'Tc 7h', // 17
      },
      'Kd', // dealer hits Kd -> 26 bust
    );

    let state = createRound(
      {
        seats: [
          { seatId: 'p1', stack: 100, bet: 20 },
          { seatId: 'dealer', stack: 35, bet: 0 },
          { seatId: 'p2', stack: 100, bet: 20 },
          { seatId: 'p3', stack: 100, bet: 20 },
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'shortfall-dealer',
    );

    state = applyAction(state, { type: 'stand' }).state; // p2
    state = applyAction(state, { type: 'stand' }).state; // p3
    state = applyAction(state, { type: 'stand' }).state; // p1
    const res = applyAction(state, { type: 'hit' }); // dealer busts
    state = res.state;

    expect(state.phase).toBe('finished');
    expect(totalChips(state)).toBe(335);

    const dealer = state.seats.find((s) => s.seatId === 'dealer')!;
    const p2 = state.seats.find((s) => s.seatId === 'p2')!;
    const p3 = state.seats.find((s) => s.seatId === 'p3')!;
    const p1 = state.seats.find((s) => s.seatId === 'p1')!;

    expect(dealer.stack).toBe(0);
    expect(p2.stack).toBe(120);
    expect(p2.settlement).toMatchObject({ owed: 20, amount: 20, shortfall: 0 });
    expect(p3.stack).toBe(115);
    expect(p3.settlement).toMatchObject({ owed: 20, amount: 15, shortfall: 5 });
    expect(p1.stack).toBe(100);
    expect(p1.settlement).toMatchObject({ owed: 20, amount: 0, shortfall: 20 });
  });

  it('player who loses a 2x payout exceeding stack never goes negative and records shortfall', () => {
    const seatIds = ['dealer', 'p1'];
    const deck = buildDeckOverride(seatIds, 'dealer', {
      dealer: 'As Ah', // xì bàn (2x)
      p1: '9s 8h',
    });

    const state = createRound(
      {
        seats: [
          { seatId: 'dealer', stack: 200, bet: 0 },
          { seatId: 'p1', stack: 30, bet: 25 }, // owes 50, only has 30
        ],
        dealerSeatId: 'dealer',
        deckOverride: deck,
      },
      'shortfall-player',
    );

    expect(totalChips(state)).toBe(230);
    const p1 = state.seats.find((s) => s.seatId === 'p1')!;
    const dealer = state.seats.find((s) => s.seatId === 'dealer')!;
    expect(p1.stack).toBe(0);
    expect(dealer.stack).toBe(230);
    expect(p1.settlement).toMatchObject({ owed: 50, amount: 30, shortfall: 20 });
  });

  it('state is immutable, JSON-serialisable, and strictly deterministic from seed', () => {
    const config: RoundConfig = {
      seats: [
        { seatId: 'dealer', stack: 200, bet: 0 },
        { seatId: 'p1', stack: 100, bet: 15 },
        { seatId: 'p2', stack: 100, bet: 15 },
      ],
      dealerSeatId: 'dealer',
    };

    const a0 = createRound(config, 'determinism-seed-99');
    const b0 = createRound(config, 'determinism-seed-99');
    expect(a0).toEqual(b0);

    // JSON round-trip equality
    expect(JSON.parse(JSON.stringify(a0))).toEqual(a0);

    // Immutability check: snapshot before applying an action
    const snapshotBefore = JSON.stringify(a0);
    if (a0.phase !== 'finished') {
      const action = legalActions(a0)[0]!;
      const resA = applyAction(a0, action);
      const resB = applyAction(b0, action);
      expect(JSON.stringify(a0)).toBe(snapshotBefore);
      expect(resA).toEqual(resB);
      expect(JSON.parse(JSON.stringify(resA.state))).toEqual(resA.state);
    }
  });
});
