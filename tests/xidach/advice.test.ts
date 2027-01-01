import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/engine/rng';
import {
  adviseDealer,
  advisePlayer,
  applyAction,
  createRound,
  DEFAULT_XIDACH_RULES as RULES,
  evaluateHand,
  publicView,
} from '../../src/xidach';
import type { RoundState } from '../../src/xidach';
import { buildDeckOverride } from './helpers';

const SEATS = ['dealer', 'p1', 'p2'];

function round(hands: Record<string, string>, draws = ''): RoundState {
  return createRound(
    {
      seats: SEATS.map((seatId) => ({ seatId, stack: 200, bet: seatId === 'dealer' ? 0 : 10 })),
      dealerSeatId: 'dealer',
      deckOverride: buildDeckOverride(SEATS, 'dealer', hands, draws),
    },
    'advice',
  );
}

/** Both players stand, so the dealer is next. */
function dealerToAct(dealer: string): RoundState {
  let s = round({ dealer, p1: 'Tc 7d', p2: '9s 9c' });
  s = applyAction(s, { type: 'stand' }).state;
  return applyAction(s, { type: 'stand' }).state;
}

const sum = (c: { win: number; push: number; lose: number }): number => c.win + c.push + c.lose;

describe('advisePlayer', () => {
  it('offers only a draw below 17 and both choices from 17 on', () => {
    const low = advisePlayer(publicView(round({ dealer: 'Ts 6h', p1: 'Tc 5d', p2: '9s 9c' }), 'p1'), RULES);
    expect(low.stand).toBeNull();
    expect(low.best).toBe('hit');
    const ok = advisePlayer(publicView(round({ dealer: 'Ts 6h', p1: 'Tc 7d', p2: '9s 9c' }), 'p1'), RULES);
    expect(sum(ok.stand!)).toBeCloseTo(1, 10);
    expect(sum(ok.hit!)).toBeCloseTo(1, 10);
  });

  it('stands on a hard 20 and never depends on hidden cards', () => {
    const a = advisePlayer(publicView(round({ dealer: 'Ts 6h', p1: 'Tc Qd', p2: '9s 9c' }), 'p1'), RULES);
    const b = advisePlayer(publicView(round({ dealer: '2s 3h', p1: 'Tc Qd', p2: '8s 9c' }), 'p1'), RULES);
    expect(a.best).toBe('stand');
    expect(a).toEqual(b);
  });

  it('agrees with playing the same spot out many times', () => {
    const exact = advisePlayer(publicView(round({ dealer: 'Ts 6h', p1: 'Tc 8d', p2: '9s 9c' }), 'p1'), RULES);
    const rng = createRng('advice-check');
    const pool: number[] = [];
    for (let rank = 2; rank <= 14; rank += 1) {
      const left = rank === 10 || rank === 8 ? 3 : 4;
      for (let i = 0; i < left; i += 1) pool.push(rank);
    }
    let wins = 0;
    let games = 0;
    while (games < 40000) {
      const deck = [...pool];
      const draw = () => ({
        rank: deck.splice(Math.floor(rng.next() * deck.length), 1)[0]! as 2,
        suit: 's' as const,
      });
      const hand = [draw(), draw()];
      const first = evaluateHand(hand).category;
      if (first === 'xi-ban' || first === 'xi-dach') continue;
      while (evaluateHand(hand).total < 16 && hand.length < 5) hand.push(draw());
      const end = evaluateHand(hand);
      games += 1;
      if (end.isBust || (end.category === 'normal' && end.total < 18)) wins += 1;
    }
    expect(exact.stand!.win).toBeCloseTo(wins / games, 1.7);
  });
});

describe('adviseDealer', () => {
  it('rates checking per player and adds the chips up', () => {
    const advice = adviseDealer(publicView(dealerToAct('Ts 9h'), 'dealer'), RULES);
    expect(advice.targets.map((t) => t.seatId).sort()).toEqual(['p1', 'p2']);
    for (const t of advice.targets) {
      expect(sum(t.check)).toBeCloseTo(1, 10);
      expect(sum(t.hit!)).toBeCloseTo(1, 10);
    }
    expect(advice.checkAllChips).toBeCloseTo(
      advice.targets.reduce((s, t) => s + t.check.ev * t.bet, 0),
      10,
    );
  });

  it('a stronger dealer hand has better checks, and 20 checks everybody', () => {
    const at16 = adviseDealer(publicView(dealerToAct('Ts 6h'), 'dealer'), RULES);
    const at20 = adviseDealer(publicView(dealerToAct('Ts Kh'), 'dealer'), RULES);
    expect(at20.checkAllChips!).toBeGreaterThan(at16.checkAllChips!);
    expect([...at20.checkFirst].sort()).toEqual(['p1', 'p2']);
  });

  it('cannot check below 16', () => {
    const advice = adviseDealer(publicView(dealerToAct('Ts 5h'), 'dealer'), RULES);
    expect(advice.checkAllChips).toBeNull();
    expect(advice.checkFirst).toEqual([]);
    expect(advice.hitChips).not.toBeNull();
  });
});
