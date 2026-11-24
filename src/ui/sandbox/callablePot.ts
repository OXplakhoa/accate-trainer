import { calculatePots, calculatePotOdds, type PotOddsResult } from '../../engine';
import type { HandState } from '../../engine/handTypes';

/**
 * Pot hero can actually win when calling (before the call is added): chips in
 * pot slices hero is eligible for, ignoring uncalled excess that is returned.
 * Same definition the coach uses (`engine/coach/decision.ts`).
 */
export function callablePotBeforeCall(
  seats: HandState['seats'],
  heroId: string,
  callAmount: number,
): number {
  const contributions = seats.map((seat) => ({
    playerId: seat.playerId,
    amount: seat.totalContribution + (seat.playerId === heroId ? callAmount : 0),
    folded: seat.status === 'folded',
  }));
  const eligible = calculatePots(contributions).pots
    .filter((pot) => pot.eligiblePlayerIds.includes(heroId))
    .reduce((sum, pot) => sum + pot.amount, 0);
  return Math.max(0, eligible - callAmount);
}

export function calculateCallablePotOdds(
  seats: HandState['seats'],
  heroId: string,
  potBeforeCall: number,
  callAmount: number,
): PotOddsResult {
  const pot = callAmount > 0 ? callablePotBeforeCall(seats, heroId, callAmount) : potBeforeCall;
  return calculatePotOdds({ potBeforeCall: pot, callAmount });
}
