import type { Card, Rank } from '../engine/cards';
import { compareHands, evaluateHand, isInstantSpecial } from './hand';
import type { HandEvaluation, PublicView, SeatId, XiDachRules } from './types';

/**
 * Win chances and expected value for the decisions of the viewer, from public information
 * only. Everything is counted from the cards the viewer cannot see, nothing is sampled.
 *
 * Assumption about hidden hands: a player draws below `playerMin` and stops from there on, and
 * the dealer draws below `dealerMin` and then checks everybody. People who keep drawing on 17 or
 * 18 are slightly stronger and bust slightly more often than these numbers say.
 *
 * EV is in units of one bet: +1 means winning the bet once, -2 means losing it double.
 */

export interface Chances {
  readonly win: number;
  readonly push: number;
  readonly lose: number;
  /** Expected result, in bets. */
  readonly ev: number;
}

export interface PlayerAdvice {
  /** Null while the hand is below the minimum and standing is not allowed. */
  readonly stand: Chances | null;
  /** Draw one card, keep drawing below the minimum, then stand. Null when drawing is not allowed. */
  readonly hit: Chances | null;
  readonly best: 'stand' | 'hit';
}

export interface DealerTargetAdvice {
  readonly seatId: SeatId;
  readonly bet: number;
  /** Chances for the dealer when checking this player right now. */
  readonly check: Chances;
  /** Chances for the dealer after drawing first. Null when drawing is not allowed. */
  readonly hit: Chances | null;
}

export interface DealerAdvice {
  readonly targets: readonly DealerTargetAdvice[];
  /** Sum over the unchecked players in chips. Null when the dealer may not check yet. */
  readonly checkAllChips: number | null;
  /** Same, for drawing first and checking everybody afterwards. */
  readonly hitChips: number | null;
  /** Players worth checking now: checking is good for the dealer and better than drawing first. */
  readonly checkFirst: readonly SeatId[];
}

/** Unseen cards by value: index 1 = ace, 2..9 = face value, 10 = 10/J/Q/K. */
type Counts = readonly number[];
type Draws = readonly number[];

interface Weighted {
  readonly evaluation: HandEvaluation;
  readonly weight: number;
}

const VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

function valueOf(card: Card): number {
  if (card.rank === 14) return 1;
  return card.rank >= 10 ? 10 : card.rank;
}

function cardOf(value: number): Card {
  const rank = (value === 1 ? 14 : value === 10 ? 13 : value) as Rank;
  return { rank, suit: 's' };
}

function unseenCounts(known: readonly Card[]): number[] {
  const counts = [0, 4, 4, 4, 4, 4, 4, 4, 4, 4, 16];
  for (const card of known) counts[valueOf(card)]! -= 1;
  return counts;
}

function without(counts: Counts, value: number): number[] {
  const next = [...counts];
  next[value]! -= 1;
  return next;
}

/** Evaluations depend only on the values held, so each combination is worked out once. */
function createEvaluator(rules: XiDachRules): (values: Draws) => HandEvaluation {
  const cache = new Map<string, HandEvaluation>();
  return (values) => {
    const key = [...values].sort((a, b) => a - b).join(',');
    let found = cache.get(key);
    if (!found) {
      found = evaluateHand(values.map(cardOf), rules);
      cache.set(key, found);
    }
    return found;
  };
}

type Evaluator = ReturnType<typeof createEvaluator>;

/** Merges equal hands so that each comparison is made once. */
function createBag(): { add(e: HandEvaluation, w: number): void; list(): Weighted[] } {
  const byKey = new Map<string, { evaluation: HandEvaluation; weight: number }>();
  return {
    add(evaluation, weight) {
      const key = `${evaluation.category}:${evaluation.total}`;
      const entry = byKey.get(key);
      if (entry) entry.weight += weight;
      else byKey.set(key, { evaluation, weight });
    },
    list: () => [...byKey.values()],
  };
}

function eachDraw(counts: Counts, visit: (value: number, probability: number) => void): void {
  let left = 0;
  for (const value of VALUES) left += counts[value]!;
  if (left === 0) return;
  for (const value of VALUES) {
    const n = counts[value]!;
    if (n > 0) visit(value, n / left);
  }
}

/** Hands a player can hold after finishing a turn with exactly `cardCount` cards. */
function finishedPlayerHands(
  counts: Counts,
  cardCount: number,
  rules: XiDachRules,
  evaluate: Evaluator,
): Weighted[] {
  const bag = createBag();
  const walk = (left: Counts, held: number[], weight: number): void => {
    if (held.length >= 2) {
      const evaluation = evaluate(held);
      // Xì bàn and xì dách are shown right after the deal, so a hidden hand is neither.
      if (held.length === 2 && isInstantSpecial(evaluation)) return;
      const finished =
        evaluation.isBust ||
        evaluation.total >= rules.playerMin ||
        held.length >= rules.maxCards;
      if (held.length === cardCount) {
        if (finished) bag.add(evaluation, weight);
        return;
      }
      if (finished) return;
    }
    eachDraw(left, (value, p) => walk(without(left, value), [...held, value], weight * p));
  };
  walk(counts, [], 1);
  return bag.list();
}

/** The same cards make the same hand in any order. */
function sortedWith(cards: Draws, value: number): number[] {
  return [...cards, value].sort((a, b) => a - b);
}

/** One way the dealer can finish: the cards drawn, and in how many orders they can come. */
interface DealerEnding {
  readonly evaluation: HandEvaluation;
  readonly drawn: Draws;
  readonly orders: number;
}

/**
 * Every way the dealer can finish, starting from `held` (empty when nothing of it is known).
 * This depends on the rules only, not on which cards are left, so it is listed once per advice.
 */
function dealerEndings(
  held: Draws,
  rules: XiDachRules,
  evaluate: Evaluator,
  drawFirst = false,
): DealerEnding[] {
  const endings: DealerEnding[] = [];
  let open = new Map<string, { readonly drawn: Draws; orders: number }>([
    ['', { drawn: [], orders: 1 }],
  ]);
  while (open.size > 0) {
    const next: typeof open = new Map();
    for (const { drawn, orders } of open.values()) {
      const size = held.length + drawn.length;
      if (size >= 2 && !(drawFirst && drawn.length === 0)) {
        const evaluation = evaluate([...held, ...drawn]);
        if (held.length === 0 && size === 2 && isInstantSpecial(evaluation)) continue;
        if (evaluation.isBust || evaluation.total >= rules.dealerMin || size >= rules.maxCards) {
          endings.push({ evaluation, drawn, orders });
          continue;
        }
      }
      for (const value of VALUES) {
        const grown = sortedWith(drawn, value);
        const key = grown.join(',');
        const same = next.get(key);
        if (same) same.orders += orders;
        else next.set(key, { drawn: grown, orders });
      }
    }
    open = next;
  }
  return endings;
}

/** How likely each ending is when drawing from `counts`. */
function weighEndings(endings: readonly DealerEnding[], counts: Counts): Weighted[] {
  const bag = createBag();
  const cardsLeft = counts.reduce((sum, n) => sum + n, 0);
  for (const { evaluation, drawn, orders } of endings) {
    let weight = orders;
    let repeats = 0;
    for (let k = 0; k < drawn.length && weight > 0; k += 1) {
      // `drawn` is sorted, so copies of one value are next to each other.
      repeats = k > 0 && drawn[k] === drawn[k - 1] ? repeats + 1 : 0;
      weight *= Math.max(0, counts[drawn[k]!]! - repeats) / (cardsLeft - k);
    }
    if (weight > 0) bag.add(evaluation, weight);
  }
  return bag.list();
}

/** Chances for one side over every pairing of the two lists, each list normalised to 1. */
function chancesOf(
  players: readonly Weighted[],
  dealers: readonly Weighted[],
  rules: XiDachRules,
  side: 'player' | 'dealer',
): Chances {
  let win = 0;
  let push = 0;
  let lose = 0;
  let ev = 0;
  let all = 0;
  for (const player of players) {
    for (const dealer of dealers) {
      const weight = player.weight * dealer.weight;
      const result = compareHands(player.evaluation, dealer.evaluation, rules);
      all += weight;
      if (result.outcome === 'push') {
        push += weight;
      } else if ((result.outcome === 'player-win') === (side === 'player')) {
        win += weight;
        ev += weight * result.multiplier;
      } else {
        lose += weight;
        ev -= weight * result.multiplier;
      }
    }
  }
  if (all === 0) return Object.freeze({ win: 0, push: 0, lose: 0, ev: 0 });
  return Object.freeze({ win: win / all, push: push / all, lose: lose / all, ev: ev / all });
}

function mix(parts: readonly { readonly chances: Chances; readonly weight: number }[]): Chances {
  const sum = { win: 0, push: 0, lose: 0, ev: 0 };
  for (const { chances, weight } of parts) {
    sum.win += chances.win * weight;
    sum.push += chances.push * weight;
    sum.lose += chances.lose * weight;
    sum.ev += chances.ev * weight;
  }
  return Object.freeze(sum);
}

function visibleCards(view: PublicView): Card[] {
  return view.seats.flatMap((seat) => (seat.cards === null ? [] : [...seat.cards]));
}

/** Stand or draw, for a player whose turn it is. */
export function advisePlayer(view: PublicView, rules: XiDachRules): PlayerAdvice {
  const me = view.seats.find((seat) => seat.seatId === view.viewerSeatId);
  if (!me || me.isDealer || me.cards === null) {
    throw new Error('advisePlayer needs the view of a player');
  }
  const evaluate = createEvaluator(rules);
  const held = me.cards.map(valueOf);
  const counts = unseenCounts(visibleCards(view));

  const endings = dealerEndings([], rules, evaluate);
  const standWith = (values: Draws, left: Counts): Chances =>
    chancesOf(
      [{ evaluation: evaluate(values), weight: 1 }],
      weighEndings(endings, left),
      rules,
      'player',
    );
  const afterDraw = new Map<string, Chances>();
  const drawOne = (values: Draws, left: Counts): Chances => {
    const parts: { chances: Chances; weight: number }[] = [];
    eachDraw(left, (value, weight) => {
      const next = sortedWith(values, value);
      const key = next.join(',');
      const known = afterDraw.get(key);
      if (known) {
        parts.push({ chances: known, weight });
        return;
      }
      const rest = without(left, value);
      const evaluation = evaluate(next);
      const goesOn =
        !evaluation.isBust &&
        evaluation.total < rules.playerMin &&
        next.length < rules.maxCards;
      const chances = goesOn ? drawOne(next, rest) : standWith(next, rest);
      afterDraw.set(key, chances);
      parts.push({ chances, weight });
    });
    return mix(parts);
  };

  const now = evaluate(held);
  const stand = !now.isBust && now.total >= rules.playerMin ? standWith(held, counts) : null;
  const hit = !now.isBust && held.length < rules.maxCards ? drawOne(held, counts) : null;
  const best = stand === null || (hit !== null && hit.ev > stand.ev) ? 'hit' : 'stand';
  return Object.freeze({ stand, hit, best });
}

/** Whom to check now and whether to draw first, for the dealer's turn. */
export function adviseDealer(view: PublicView, rules: XiDachRules): DealerAdvice {
  const me = view.seats.find((seat) => seat.seatId === view.viewerSeatId);
  if (!me || !me.isDealer || me.cards === null) {
    throw new Error('adviseDealer needs the view of the dealer');
  }
  const evaluate = createEvaluator(rules);
  const held = me.cards.map(valueOf);
  const counts = unseenCounts(visibleCards(view));
  const now = evaluate(held);
  const mayCheck = !now.isBust && now.total >= rules.dealerMin;
  const mayHit = !now.isBust && held.length < rules.maxCards;

  const dealers = mayHit
    ? weighEndings(dealerEndings(held, rules, evaluate, true), counts)
    : null;

  const targets = view.seats
    .filter((seat) => !seat.isDealer && seat.status !== 'settled')
    .map((seat): DealerTargetAdvice => {
      const players = finishedPlayerHands(counts, seat.cardCount, rules, evaluate);
      const check = chancesOf(players, [{ evaluation: now, weight: 1 }], rules, 'dealer');
      // The dealer's next cards and the hidden hand are treated as independent.
      // They come from the same deck, so this one number is a close approximation, not exact.
      const hit = dealers ? chancesOf(players, dealers, rules, 'dealer') : null;
      return Object.freeze({ seatId: seat.seatId, bet: seat.bet, check, hit });
    });

  const chips = (pick: (t: DealerTargetAdvice) => Chances | null): number =>
    targets.reduce((sum, t) => sum + (pick(t)?.ev ?? 0) * t.bet, 0);
  return Object.freeze({
    targets: Object.freeze(targets),
    checkAllChips: mayCheck ? chips((t) => t.check) : null,
    hitChips: mayHit ? chips((t) => t.hit) : null,
    checkFirst: Object.freeze(
      mayCheck
        ? targets
            .filter((t) => t.hit === null || t.check.ev >= t.hit.ev)
            .map((t) => t.seatId)
        : [],
    ),
  });
}
