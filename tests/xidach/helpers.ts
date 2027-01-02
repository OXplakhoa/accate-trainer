import { createDeck, parseCards, type Card } from '../../src/engine/cards';
import { seatOrderAfterDealer } from '../../src/xidach';
import type { SeatId } from '../../src/xidach';

function cardKey(card: Card): string {
  return `${card.rank}:${card.suit}`;
}

/**
 * Builds a valid 52-card deck override where each seat receives the exact 2 initial cards
 * specified in `handsBySeat`, followed by `draws` in order, padded with the remaining cards
 * of a standard 52-card deck.
 */
export function buildDeckOverride(
  seatIds: readonly SeatId[],
  dealerSeatId: SeatId,
  handsBySeat: Readonly<Record<SeatId, string>>,
  draws = '',
): readonly Card[] {
  const playerOrder = seatOrderAfterDealer(
    seatIds.map((seatId) => ({ seatId })),
    dealerSeatId,
  );
  const dealOrder: SeatId[] = [...playerOrder, dealerSeatId];

  const parsedHands = new Map<SeatId, readonly Card[]>();
  for (const seatId of dealOrder) {
    const raw = handsBySeat[seatId];
    if (!raw) {
      throw new Error(`Missing initial hand for seat "${seatId}"`);
    }
    const cards = parseCards(raw);
    if (cards.length !== 2) {
      throw new Error(`Expected 2 initial cards for seat "${seatId}", got ${cards.length}`);
    }
    parsedHands.set(seatId, cards);
  }

  const prefix: Card[] = [];
  for (let cardIdx = 0; cardIdx < 2; cardIdx++) {
    for (const seatId of dealOrder) {
      prefix.push(parsedHands.get(seatId)![cardIdx]!);
    }
  }

  if (draws.trim().length > 0) {
    prefix.push(...parseCards(draws));
  }

  const used = new Set<string>();
  for (const card of prefix) {
    const key = cardKey(card);
    if (used.has(key)) {
      throw new Error(`Duplicate card in buildDeckOverride: ${key}`);
    }
    used.add(key);
  }

  const remaining = createDeck().filter((card) => !used.has(cardKey(card)));
  return [...prefix, ...remaining];
}
