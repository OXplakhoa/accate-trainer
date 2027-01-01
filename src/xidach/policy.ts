import type { Rng } from '../engine/rng';
import { calculatePlayerOdds } from './odds';
import type { BotStyle, PublicView, XiDachAction, XiDachRules } from './types';

function hasAction(actions: readonly XiDachAction[], type: XiDachAction['type']): boolean {
  return actions.some((a) => a.type === type);
}

/**
 * Decides a legal action for the active seat using ONLY `PublicView` (zero hidden-card access).
 *
 * Styles:
 * - `'cautious'` (Nhát): stands early, avoids bust risk, dealer checks early.
 * - `'balanced'` (Thường): hits soft 17 and selectively checks 3-5 card players as dealer.
 * - `'bold'` (Liều): chases higher totals / ngũ linh and presses 2-card players as dealer.
 */
export function decide(
  view: PublicView,
  rules: XiDachRules,
  rng: Rng,
  style: BotStyle,
): XiDachAction {
  if (view.viewerSeatId === null || view.viewerSeatId !== view.activeSeatId) {
    throw new Error('decide called when viewerSeatId is not the activeSeatId');
  }
  if (view.legalActions.length === 0) {
    throw new Error('decide called with no legal actions');
  }
  if (view.legalActions.length === 1) {
    return view.legalActions[0]!;
  }

  const actor = view.seats.find((s) => s.seatId === view.viewerSeatId);
  if (!actor || actor.evaluation === null || actor.cards === null) {
    throw new Error(`Active seat "${view.viewerSeatId}" is missing from PublicView`);
  }

  const { total } = actor.evaluation;
  const canHit = hasAction(view.legalActions, 'hit');
  const oneFromNguLinh = actor.cardCount === rules.maxCards - 1;
  const isZeroBust = (): boolean =>
    canHit && calculatePlayerOdds(view, rules).bustProbability === 0;

  if (!actor.isDealer) {
    const canStand = hasAction(view.legalActions, 'stand');
    if (!canStand) {
      return Object.freeze({ type: 'hit' });
    }
    if (!canHit) {
      return Object.freeze({ type: 'stand' });
    }

    if (total >= 20) {
      return Object.freeze({ type: 'stand' });
    }

    if (style === 'cautious') {
      if (total < 17) {
        return Object.freeze({ type: 'hit' });
      }
      // Stand as soon as allowed, only occasionally taking a zero-bust soft draw at 17.
      if (total === 17 && isZeroBust() && rng.next() < 0.25) {
        return Object.freeze({ type: 'hit' });
      }
      return Object.freeze({ type: 'stand' });
    }

    if (style === 'balanced') {
      if (total < 17) {
        return Object.freeze({ type: 'hit' });
      }
      if (total === 17) {
        if (isZeroBust()) return Object.freeze({ type: 'hit' });
        const hitChance = oneFromNguLinh ? 0.3 : 0.2;
        return Object.freeze({ type: rng.next() < hitChance ? 'hit' : 'stand' });
      }
      if (total === 18) {
        if (isZeroBust() && rng.next() < 0.2) {
          return Object.freeze({ type: 'hit' });
        }
        return Object.freeze({ type: 'stand' });
      }
      return Object.freeze({ type: 'stand' });
    }

    // style === 'bold'
    if (total < 17) {
      return Object.freeze({ type: 'hit' });
    }
    if (total === 17) {
      if (isZeroBust() || rng.next() < 0.85) {
        return Object.freeze({ type: 'hit' });
      }
      return Object.freeze({ type: 'stand' });
    }
    if (total === 18) {
      const hitChance = oneFromNguLinh || isZeroBust() ? 0.6 : 0.4;
      return Object.freeze({ type: rng.next() < hitChance ? 'hit' : 'stand' });
    }
    if (total === 19 && oneFromNguLinh && rng.next() < 0.25) {
      return Object.freeze({ type: 'hit' });
    }
    return Object.freeze({ type: 'stand' });
  }

  // Dealer decision logic using ONLY public cardCount of unsettled players.
  const canCheckAll = hasAction(view.legalActions, 'checkAll');
  if (!canCheckAll) {
    return Object.freeze({ type: 'hit' });
  }

  const unsettledPlayers = view.seats.filter((s) => !s.isDealer && s.status !== 'settled');
  const riskyTargets = unsettledPlayers.filter((s) => s.cardCount >= 4).map((s) => s.seatId);
  const mediumTargets = unsettledPlayers.filter((s) => s.cardCount >= 3).map((s) => s.seatId);

  if (style === 'cautious') {
    if (total >= 17) {
      return Object.freeze({ type: 'checkAll' });
    }
    if (riskyTargets.length > 0 && riskyTargets.length < unsettledPlayers.length) {
      return Object.freeze({ type: 'check', targetSeatIds: Object.freeze(riskyTargets) });
    }
    if (riskyTargets.length === unsettledPlayers.length) {
      return Object.freeze({ type: 'checkAll' });
    }
    if (canHit && (isZeroBust() || rng.next() < 0.35)) {
      return Object.freeze({ type: 'hit' });
    }
    return Object.freeze({ type: 'checkAll' });
  }

  if (style === 'balanced') {
    if (total >= 18) {
      return Object.freeze({ type: 'checkAll' });
    }
    if (total === 17) {
      if (mediumTargets.length > 0 && mediumTargets.length < unsettledPlayers.length) {
        return Object.freeze({ type: 'check', targetSeatIds: Object.freeze(mediumTargets) });
      }
      const allTwoCards = unsettledPlayers.every((s) => s.cardCount === 2);
      if (canHit && allTwoCards && (isZeroBust() || rng.next() < 0.35)) {
        return Object.freeze({ type: 'hit' });
      }
      return Object.freeze({ type: 'checkAll' });
    }
    // total <= 16
    if (riskyTargets.length > 0 && riskyTargets.length < unsettledPlayers.length) {
      return Object.freeze({ type: 'check', targetSeatIds: Object.freeze(riskyTargets) });
    }
    if (riskyTargets.length === unsettledPlayers.length) {
      return Object.freeze({ type: 'checkAll' });
    }
    return canHit ? Object.freeze({ type: 'hit' }) : Object.freeze({ type: 'checkAll' });
  }

  // style === 'bold'
  if (total >= 19) {
    return Object.freeze({ type: 'checkAll' });
  }
  if (total === 18) {
    if (mediumTargets.length > 0 && mediumTargets.length < unsettledPlayers.length) {
      return Object.freeze({ type: 'check', targetSeatIds: Object.freeze(mediumTargets) });
    }
    const allTwoCards = unsettledPlayers.every((s) => s.cardCount === 2);
    if (canHit && allTwoCards && (isZeroBust() || rng.next() < 0.35)) {
      return Object.freeze({ type: 'hit' });
    }
    return Object.freeze({ type: 'checkAll' });
  }
  // total <= 17
  if (riskyTargets.length > 0 && riskyTargets.length < unsettledPlayers.length) {
    return Object.freeze({ type: 'check', targetSeatIds: Object.freeze(riskyTargets) });
  }
  if (riskyTargets.length === unsettledPlayers.length) {
    return Object.freeze({ type: 'checkAll' });
  }
  return canHit ? Object.freeze({ type: 'hit' }) : Object.freeze({ type: 'checkAll' });
}
