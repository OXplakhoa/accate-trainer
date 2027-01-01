import type { Card } from '../engine/cards';
import {
  DEFAULT_XIDACH_PAYOUTS,
  DEFAULT_XIDACH_RULES,
  TARGET_POINTS,
  type HandCategory,
  type HandEvaluation,
  type PartialXiDachRules,
  type SettleOutcome,
  type SettleReason,
  type XiDachRules,
} from './types';

function assertIntegerInRange(
  value: number,
  min: number,
  max: number,
  name: string,
): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer in [${min}, ${max}], received ${String(value)}`);
  }
}

export function resolveRules(partial?: PartialXiDachRules): XiDachRules {
  const payouts = Object.freeze({
    ...DEFAULT_XIDACH_PAYOUTS,
    ...(partial?.payouts ?? {}),
  });

  const rules: XiDachRules = Object.freeze({
    dealerMode: partial?.dealerMode ?? DEFAULT_XIDACH_RULES.dealerMode,
    roundsPerDealer: partial?.roundsPerDealer ?? DEFAULT_XIDACH_RULES.roundsPerDealer,
    playerMin: partial?.playerMin ?? DEFAULT_XIDACH_RULES.playerMin,
    dealerMin: partial?.dealerMin ?? DEFAULT_XIDACH_RULES.dealerMin,
    maxCards: partial?.maxCards ?? DEFAULT_XIDACH_RULES.maxCards,
    aceSmallFrom: partial?.aceSmallFrom ?? DEFAULT_XIDACH_RULES.aceSmallFrom,
    payouts,
    bothBustPush: partial?.bothBustPush ?? DEFAULT_XIDACH_RULES.bothBustPush,
    burnAt: partial?.burnAt !== undefined ? partial.burnAt : DEFAULT_XIDACH_RULES.burnAt,
    burnMultiplier: partial?.burnMultiplier ?? DEFAULT_XIDACH_RULES.burnMultiplier,
  });

  validateRules(rules);
  return rules;
}

export function validateRules(rules: XiDachRules): void {
  if (rules.dealerMode !== 'rotate' && rules.dealerMode !== 'fixed') {
    throw new RangeError(`Invalid dealerMode: ${String(rules.dealerMode)}`);
  }
  assertIntegerInRange(rules.roundsPerDealer, 1, 1000, 'roundsPerDealer');
  assertIntegerInRange(rules.playerMin, 2, TARGET_POINTS, 'playerMin');
  assertIntegerInRange(rules.dealerMin, 2, TARGET_POINTS, 'dealerMin');
  assertIntegerInRange(rules.maxCards, 2, 5, 'maxCards');
  assertIntegerInRange(rules.aceSmallFrom, 2, 10, 'aceSmallFrom');
  assertIntegerInRange(rules.payouts.xiBan, 0, 100, 'payouts.xiBan');
  assertIntegerInRange(rules.payouts.xiDach, 0, 100, 'payouts.xiDach');
  assertIntegerInRange(rules.payouts.nguLinh, 0, 100, 'payouts.nguLinh');
  assertIntegerInRange(rules.payouts.normal, 0, 100, 'payouts.normal');
  assertIntegerInRange(rules.burnMultiplier, 0, 100, 'burnMultiplier');
  if (rules.burnAt !== null) {
    assertIntegerInRange(rules.burnAt, TARGET_POINTS + 1, 50, 'burnAt');
  }
}

export function isAce(card: Card): boolean {
  return card.rank === 14;
}

export function isTenValue(card: Card): boolean {
  return card.rank >= 10 && card.rank <= 13;
}

/** Non-ace face value (2..9 = rank, 10/J/Q/K = 10; Ace returns 1 as minimum base value). */
export function cardMinValue(card: Card): number {
  if (card.rank === 14) return 1;
  if (card.rank >= 10) return 10;
  return card.rank;
}

/**
 * Evaluates a xì dách hand according to `rules`:
 * - 2..9 = face value; 10/J/Q/K = 10.
 * - Ace: when `cards.length < rules.aceSmallFrom` (default 4, so 2 or 3 cards), each Ace
 *   independently counts as 1, 10, or 11 to produce the highest total <= 21 (or minimum
 *   total if every combination exceeds 21). From `aceSmallFrom` cards onward, every Ace = 1.
 * - Special hands:
 *   - `xi-ban`: exactly 2 cards, both Aces.
 *   - `xi-dach`: exactly 2 cards, one Ace + one ten-value card.
 *   - `ngu-linh`: `rules.maxCards` (5) cards with total <= 21.
 */
export function evaluateHand(
  cards: readonly Card[],
  rules: XiDachRules = DEFAULT_XIDACH_RULES,
): HandEvaluation {
  let nonAceSum = 0;
  let aceCount = 0;

  for (const card of cards) {
    if (isAce(card)) {
      aceCount += 1;
    } else {
      nonAceSum += cardMinValue(card);
    }
  }

  let total: number;
  let isSoft = false;

  if (aceCount === 0 || cards.length >= rules.aceSmallFrom) {
    total = nonAceSum + aceCount;
  } else {
    // Enumerate all combinations of {1, 10, 11} for up to 4 Aces (at most 3^4 = 81).
    let bestValid = -1;
    let bestValidSoft = false;
    let minTotal = nonAceSum + aceCount;

    const search = (index: number, sum: number, soft: boolean): void => {
      if (index === aceCount) {
        if (sum <= TARGET_POINTS && sum > bestValid) {
          bestValid = sum;
          bestValidSoft = soft;
        }
        if (sum < minTotal) {
          minTotal = sum;
        }
        return;
      }
      search(index + 1, sum + 1, soft);
      search(index + 1, sum + 10, true);
      search(index + 1, sum + 11, true);
    };

    search(0, nonAceSum, false);

    if (bestValid !== -1) {
      total = bestValid;
      isSoft = bestValidSoft;
    } else {
      total = minTotal;
      isSoft = false;
    }
  }

  const isBust = total > TARGET_POINTS;
  const isBurned = isBust && rules.burnAt !== null && total >= rules.burnAt;

  let category: HandCategory;
  if (cards.length === 2 && aceCount === 2) {
    category = 'xi-ban';
  } else if (
    cards.length === 2 &&
    aceCount === 1 &&
    cards.some(isTenValue)
  ) {
    category = 'xi-dach';
  } else if (isBust) {
    category = 'bust';
  } else if (cards.length >= rules.maxCards) {
    category = 'ngu-linh';
  } else {
    category = 'normal';
  }

  return Object.freeze({
    category,
    total,
    cardCount: cards.length,
    isBust,
    isBurned,
    isSoft,
  });
}

export function isInstantSpecial(evaluation: HandEvaluation): evaluation is HandEvaluation & {
  readonly category: 'xi-ban' | 'xi-dach';
} {
  return evaluation.category === 'xi-ban' || evaluation.category === 'xi-dach';
}

const CATEGORY_RANK: Readonly<Record<HandCategory, number>> = {
  bust: 0,
  normal: 1,
  'ngu-linh': 2,
  'xi-dach': 3,
  'xi-ban': 4,
};

function categoryMultiplier(category: HandCategory, rules: XiDachRules): number {
  switch (category) {
    case 'xi-ban':
      return rules.payouts.xiBan;
    case 'xi-dach':
      return rules.payouts.xiDach;
    case 'ngu-linh':
      return rules.payouts.nguLinh;
    case 'normal':
    case 'bust':
      return rules.payouts.normal;
  }
}

export interface HandComparison {
  readonly outcome: SettleOutcome;
  readonly reason: SettleReason;
  readonly multiplier: number;
}

/**
 * Compares a player hand against a dealer hand and determines the winner,
 * reason, and payout multiplier.
 *
 * Ranking order: `xi-ban > xi-dach > ngu-linh > normal > bust`.
 * - Two `ngu-linh`: lower total wins; equal total = push.
 * - Same special (`xi-ban` vs `xi-ban`, `xi-dach` vs `xi-dach`): push.
 * - Both `bust`: push when `rules.bothBustPush` is true, else dealer wins.
 * - Winner's special decides the base multiplier; if the loser's hand is burned
 *   (`total >= rules.burnAt`), the multiplier is at least `rules.burnMultiplier`.
 */
export function compareHands(
  playerEval: HandEvaluation,
  dealerEval: HandEvaluation,
  rules: XiDachRules = DEFAULT_XIDACH_RULES,
): HandComparison {
  const pRank = CATEGORY_RANK[playerEval.category];
  const dRank = CATEGORY_RANK[dealerEval.category];

  // Different categories: higher rank wins.
  if (pRank !== dRank) {
    const playerWins = pRank > dRank;
    const winnerEval = playerWins ? playerEval : dealerEval;
    const loserEval = playerWins ? dealerEval : playerEval;
    const baseMult = categoryMultiplier(winnerEval.category, rules);
    const multiplier = loserEval.isBurned
      ? Math.max(baseMult, rules.burnMultiplier)
      : baseMult;

    let reason: SettleReason;
    if (winnerEval.category === 'xi-ban') {
      reason = playerWins ? 'player-xi-ban' : 'dealer-xi-ban';
    } else if (winnerEval.category === 'xi-dach') {
      reason = playerWins ? 'player-xi-dach' : 'dealer-xi-dach';
    } else if (winnerEval.category === 'ngu-linh') {
      reason = playerWins ? 'player-ngu-linh' : 'dealer-ngu-linh';
    } else if (loserEval.isBurned) {
      reason = playerWins ? 'dealer-burned' : 'player-burned';
    } else {
      reason = playerWins ? 'dealer-bust' : 'player-bust';
    }

    return Object.freeze({
      outcome: playerWins ? 'player-win' : 'dealer-win',
      reason,
      multiplier,
    });
  }

  // Same category.
  switch (playerEval.category) {
    case 'xi-ban':
      return Object.freeze({ outcome: 'push', reason: 'both-xi-ban', multiplier: 0 });

    case 'xi-dach':
      return Object.freeze({ outcome: 'push', reason: 'both-xi-dach', multiplier: 0 });

    case 'ngu-linh':
      if (playerEval.total === dealerEval.total) {
        return Object.freeze({ outcome: 'push', reason: 'both-ngu-linh-tie', multiplier: 0 });
      }
      // Two ngũ linh: LOWER total wins.
      return Object.freeze({
        outcome: playerEval.total < dealerEval.total ? 'player-win' : 'dealer-win',
        reason: 'both-ngu-linh-lower',
        multiplier: rules.payouts.nguLinh,
      });

    case 'normal':
      if (playerEval.total === dealerEval.total) {
        return Object.freeze({ outcome: 'push', reason: 'equal-points', multiplier: 0 });
      }
      return Object.freeze({
        outcome: playerEval.total > dealerEval.total ? 'player-win' : 'dealer-win',
        reason: playerEval.total > dealerEval.total ? 'player-higher-points' : 'dealer-higher-points',
        multiplier: rules.payouts.normal,
      });

    case 'bust':
      if (rules.bothBustPush) {
        return Object.freeze({ outcome: 'push', reason: 'both-bust-push', multiplier: 0 });
      }
      return Object.freeze({
        outcome: 'dealer-win',
        reason: playerEval.isBurned ? 'player-burned' : 'both-bust-dealer-win',
        multiplier: playerEval.isBurned
          ? Math.max(rules.payouts.normal, rules.burnMultiplier)
          : rules.payouts.normal,
      });
  }
}
