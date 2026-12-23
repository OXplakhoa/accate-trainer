import { describe, expect, it } from 'vitest';
import {
  addChips,
  applyAction,
  buildRivalDecisionInput,
  checkHandInvariants,
  checkInv1,
  CHIP_SET,
  chipValue,
  createRng,
  decideRivalAction,
  emptyChips,
  exchangeForExactAmount,
  initialDistribution,
  planFiveChipSwap,
  planRivalAnteExchanges,
  startHand,
  subtractChips,
  takeExactLargeFirst,
  type ChipCounts,
  type HandState,
  type TableBoundaryState,
} from '../../../src/engine';

function boundaryOf(stacks: Readonly<Record<string, ChipCounts>>): TableBoundaryState {
  const used = Object.values(stacks).reduce((acc, s) => addChips(acc, s), emptyChips());
  return {
    seats: Object.entries(stacks).map(([playerId, stack], seatIndex) => ({
      playerId,
      seatIndex,
      stack,
    })),
    bank: subtractChips(CHIP_SET, used),
    lastDealerSeatIndex: 0,
    lastOpenerSeatIndex: 0,
  };
}

function expectConserved(before: TableBoundaryState, after: TableBoundaryState): void {
  expect(checkInv1([after.bank, ...after.seats.map((s) => s.stack)])).toEqual({ ok: true });
  expect(after.bank).toEqual(before.bank);
  // Equal-value swaps only: nobody gets richer or poorer.
  expect(after.seats.map((s) => chipValue(s.stack))).toEqual(
    before.seats.map((s) => chipValue(s.stack)),
  );
}

describe('rivals make their own change (D20/D21)', () => {
  it('takes 5s from the richest rival, never from the protected seat, and leaves the giver enough', () => {
    const before = boundaryOf({
      hero: { 5: 40, 10: 10, 50: 2, 100: 0 },
      soi: { 5: 0, 10: 4, 50: 2, 100: 1 },
      ca: { 5: 6, 10: 10, 50: 2, 100: 1 },
      da: { 5: 20, 10: 10, 50: 2, 100: 1 },
    });
    const plan = planRivalAnteExchanges(before, ['hero']);

    expect(plan.unresolvedPlayerIds).toEqual([]);
    expect(plan.exchanges).toHaveLength(1);
    expect(plan.exchanges[0]!.toPlayerId).toBe('da');
    expectConserved(before, plan.boundary);
    const five = (id: string) => plan.boundary.seats.find((s) => s.playerId === id)!.stack[5];
    expect(five('soi')).toBe(10);
    expect(five('da')).toBe(10);
    expect(five('hero')).toBe(40);
  });

  it('breaks a 100 first when nobody can change it straight into 5s', () => {
    const before = boundaryOf({
      soi: { 5: 0, 10: 0, 50: 0, 100: 3 },
      ca: { 5: 6, 10: 0, 50: 0, 100: 1 },
      da: { 5: 1, 10: 20, 50: 2, 100: 0 },
      hero: { 5: 5, 10: 5, 50: 2, 100: 1 },
    });
    const plan = planRivalAnteExchanges(before, ['hero']);

    expect(plan.unresolvedPlayerIds).toEqual([]);
    expect(plan.exchanges.length).toBeGreaterThan(1);
    expectConserved(before, plan.boundary);
    expect(plan.boundary.seats.every((s) => s.stack[5] >= 1)).toBe(true);
  });

  it('leaves the protected seat to choose for itself, and reports rivals nobody can help', () => {
    const before = boundaryOf({
      hero: { 5: 0, 10: 10, 50: 2, 100: 1 },
      soi: { 5: 10, 10: 10, 50: 2, 100: 1 },
      ca: { 5: 10, 10: 10, 50: 2, 100: 1 },
      da: { 5: 10, 10: 10, 50: 2, 100: 1 },
    });
    const heroOnly = planRivalAnteExchanges(before, ['hero']);
    expect(heroOnly.exchanges).toEqual([]);
    expect(heroOnly.unresolvedPlayerIds).toEqual(['hero']);
    expect(heroOnly.boundary).toBe(before);

    const heroHoldsAllFives = boundaryOf({
      hero: { 5: 60, 10: 10, 50: 2, 100: 0 },
      soi: { 5: 0, 10: 10, 50: 2, 100: 1 },
      ca: { 5: 1, 10: 10, 50: 2, 100: 1 },
      da: { 5: 2, 10: 10, 50: 2, 100: 1 },
    });
    const stuck = planRivalAnteExchanges(heroHoldsAllFives, ['hero']);
    expect(stuck.exchanges).toEqual([]);
    expect(stuck.unresolvedPlayerIds).toEqual(['soi']);
  });

  it('never plans a swap that empties the giver of 5s', () => {
    const stack: ChipCounts = { 5: 0, 10: 5, 50: 5, 100: 5 };
    for (let fives = 0; fives <= 30; fives++) {
      const swap = planFiveChipSwap(stack, { 5: fives, 10: 10, 50: 5, 100: 0 });
      if (fives < 3) {
        expect(swap, `giver has ${fives}`).toBeNull();
      } else {
        expect(chipValue(swap!.give)).toBe(chipValue(swap!.receive));
        expect(fives - swap!.receive[5], `giver has ${fives}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('turns a call blocked by denominations into that exact call', () => {
    const init = initialDistribution(4);
    // After the ante this seat holds only 50s, so it cannot form 20.
    const fiftyOnly: ChipCounts = { 5: 1, 10: 0, 50: 9, 100: 0 };
    const seats = [
      { playerId: 'soi', stack: init.perPlayer },
      { playerId: 'ca', stack: fiftyOnly },
      { playerId: 'hero', stack: init.perPlayer },
      { playerId: 'da', stack: init.perPlayer },
    ];
    const used = seats.reduce((acc, s) => addChips(acc, s.stack), emptyChips());

    let blockedSeen = 0;
    for (let i = 0; i < 40; i++) {
      const started = startHand({
        seats,
        bank: subtractChips(CHIP_SET, used),
        rng: createRng(`blocked-call-${i}`),
        config: { dealerIndex: 3 },
        fixtures: { openerId: 'soi' },
      });
      if (!started.ok) throw new Error(started.message);
      const soiStack = started.state.seats.find((s) => s.playerId === 'soi')!.stack;
      const bet = applyAction(started.state, 'soi', {
        type: 'bet',
        amount: 20,
        chips: takeExactLargeFirst(soiStack, 20)!,
      });
      if (!bet.ok) throw new Error(bet.message);
      const hand: HandState = bet.state;

      const decision = decideRivalAction(buildRivalDecisionInput(hand, 'ca'), createRng(`d-${i}`));
      if (!decision.callBlockedByDenominations) continue;
      blockedSeen++;
      expect(['raise', 'fold']).toContain(decision.action.type);

      const exchanged = exchangeForExactAmount(hand, 'ca', 20, ['hero']);
      expect(exchanged).not.toBeNull();
      const heroStack = (h: HandState) => h.seats.find((s) => s.playerId === 'hero')!.stack;
      expect(heroStack(exchanged!)).toEqual(heroStack(hand));
      const inv = checkHandInvariants(exchanged!);
      expect(inv.ok).toBe(true);

      const caStack = exchanged!.seats.find((s) => s.playerId === 'ca')!.stack;
      const called = applyAction(exchanged!, 'ca', {
        type: 'call',
        chips: takeExactLargeFirst(caStack, 20)!,
      });
      expect(called.ok).toBe(true);
      expect(checkHandInvariants(called.state).ok).toBe(true);
    }
    expect(blockedSeen).toBeGreaterThan(0);
  });
});
