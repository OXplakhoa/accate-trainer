import { createDeck, type Card } from '../engine/cards';
import { evaluateHand } from './hand';
import { DEFAULT_XIDACH_RULES, type PublicView, type XiDachRules } from './types';

export interface NextCardOdds {
  readonly unseenCount: number;
  readonly bustCount: number;
  readonly bustProbability: number;
  readonly burnCount: number;
  readonly burnProbability: number;
  readonly nguLinhCount: number;
  readonly nguLinhProbability: number;
  /** Exact number of unseen cards that result in each hand total. */
  readonly totalCounts: Readonly<Record<number, number>>;
  /** Exact probability of each resulting hand total (sums to 1 when unseenCount > 0). */
  readonly totalDistribution: Readonly<Record<number, number>>;
}

const STANDARD_DECK: readonly Card[] = Object.freeze(createDeck());

function cardKey(card: Card): string {
  return `${card.rank}:${card.suit}`;
}

/**
 * Computes the exact probability of busting (and full distribution of resulting totals)
 * when drawing one more card onto `hand`, assuming all unseen cards in the 52-card deck
 * are uniformly distributed.
 *
 * `knownCards` includes all cards the hero can see (both `hand` and any revealed cards on
 * the table; `hand` cards are always excluded from the unseen pool even if omitted from
 * `knownCards`).
 */
export function calculateNextCardOdds(
  hand: readonly Card[],
  knownCards: readonly Card[] = hand,
  rules: XiDachRules = DEFAULT_XIDACH_RULES,
): NextCardOdds {
  const knownKeys = new Set<string>();
  for (const card of hand) {
    knownKeys.add(cardKey(card));
  }
  for (const card of knownCards) {
    knownKeys.add(cardKey(card));
  }

  const totalCounts: Record<number, number> = {};
  let unseenCount = 0;
  let bustCount = 0;
  let burnCount = 0;
  let nguLinhCount = 0;

  for (const candidate of STANDARD_DECK) {
    if (knownKeys.has(cardKey(candidate))) {
      continue;
    }
    unseenCount += 1;
    const nextEval = evaluateHand([...hand, candidate], rules);
    totalCounts[nextEval.total] = (totalCounts[nextEval.total] ?? 0) + 1;
    if (nextEval.isBust) {
      bustCount += 1;
    }
    if (nextEval.isBurned) {
      burnCount += 1;
    }
    if (nextEval.category === 'ngu-linh') {
      nguLinhCount += 1;
    }
  }

  const totalDistribution: Record<number, number> = {};
  if (unseenCount > 0) {
    for (const [totalKey, count] of Object.entries(totalCounts)) {
      totalDistribution[Number(totalKey)] = count / unseenCount;
    }
  }

  return Object.freeze({
    unseenCount,
    bustCount,
    bustProbability: unseenCount > 0 ? bustCount / unseenCount : 0,
    burnCount,
    burnProbability: unseenCount > 0 ? burnCount / unseenCount : 0,
    nguLinhCount,
    nguLinhProbability: unseenCount > 0 ? nguLinhCount / unseenCount : 0,
    totalCounts: Object.freeze(totalCounts),
    totalDistribution: Object.freeze(totalDistribution),
  });
}

/**
 * Convenience wrapper for the hero's `PublicView`: collects every card visible to
 * `view.viewerSeatId` (their own hand plus any revealed hands on the table) and computes
 * exact one-card draw odds.
 */
export function calculatePlayerOdds(
  view: PublicView,
  rules: XiDachRules = DEFAULT_XIDACH_RULES,
): NextCardOdds {
  if (view.viewerSeatId === null) {
    throw new Error('calculatePlayerOdds requires a non-null viewerSeatId');
  }
  const heroSeat = view.seats.find((s) => s.seatId === view.viewerSeatId);
  if (!heroSeat || heroSeat.cards === null) {
    throw new Error(`Viewer seat "${view.viewerSeatId}" hand is not visible in PublicView`);
  }

  const visibleCards: Card[] = [];
  for (const seat of view.seats) {
    if (seat.cards !== null) {
      visibleCards.push(...seat.cards);
    }
  }

  return calculateNextCardOdds(heroSeat.cards, visibleCards, rules);
}
