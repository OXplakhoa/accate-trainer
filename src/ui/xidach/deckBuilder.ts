import { createDeck, parseCard, shuffledDeck, type Card, type Rng } from '../../engine';
import { seatOrderAfterDealer, type BotStyle, type SeatId, type TableSeatState } from '../../xidach';
import { BET_PRESETS, HERO_SEAT_ID, type ForcedHandKind } from './types';

function cardKey(c: Card): string {
  return `${c.rank}:${c.suit}`;
}

function isAceOrTen(c: Card): boolean {
  return c.rank === 14 || c.rank >= 10;
}

/**
 * Builds a valid 52-card deck permutation for a debug forced test hand.
 * Returns `undefined` when `kind === 'none'`.
 *
 * Deal order in `src/xidach/round.ts`:
 * - Round-robin 1 card per seat in `[...seatOrderAfterDealer, dealerSeatId]`, twice (`0..2N-1`).
 * - Hit cards are drawn sequentially starting at index `2N`.
 */
export function buildForcedDeck(params: {
  readonly kind: ForcedHandKind;
  readonly seats: readonly { readonly seatId: SeatId }[];
  readonly dealerSeatId: SeatId;
  readonly rng: Rng;
}): readonly Card[] | undefined {
  if (params.kind === 'none') return undefined;

  const base = shuffledDeck(params.rng);
  const playerOrder = seatOrderAfterDealer(params.seats, params.dealerSeatId);
  const dealOrder: SeatId[] = [...playerOrder, params.dealerSeatId];
  const n = dealOrder.length;
  const heroIdx = dealOrder.indexOf(HERO_SEAT_ID);
  if (heroIdx === -1) return undefined;

  const reserved = new Map<number, Card>();
  const usedKeys = new Set<string>();

  const claim = (slotIndex: number, card: Card): void => {
    const key = cardKey(card);
    if (usedKeys.has(key)) {
      throw new Error(`Duplicate card ${key} in forced deck builder`);
    }
    reserved.set(slotIndex, card);
    usedKeys.add(key);
  };

  const heroSlot1 = heroIdx;
  const heroSlot2 = heroIdx + n;

  if (params.kind === 'xi-ban') {
    claim(heroSlot1, parseCard('As'));
    claim(heroSlot2, parseCard('Ah'));
  } else if (params.kind === 'xi-dach') {
    claim(heroSlot1, parseCard('As'));
    claim(heroSlot2, parseCard('Kh'));
  } else if (params.kind === 'ngu-linh') {
    claim(heroSlot1, parseCard('2s'));
    claim(heroSlot2, parseCard('3h'));
    // Give non-hero seats safe standing hands (9+9, 8+9, etc.) so they don't eat the low draw cards,
    // and pack the top of the draw pile with 2s/3s/4s so Hero can draw to 5-card Ngũ linh.
    const fillerPairs = [
      ['9s', '9h'],
      ['9d', '8s'],
      ['8h', '9c'],
      ['8d', '8c'],
      ['7s', 'Kh'],
      ['7h', 'Kd'],
      ['7d', 'Kc'],
      ['7c', 'Qs'],
      ['6s', 'Qh'],
    ] as const;
    let pairIdx = 0;
    for (let i = 0; i < n; i += 1) {
      if (i === heroIdx) continue;
      const pair = fillerPairs[pairIdx % fillerPairs.length]!;
      pairIdx += 1;
      const c1 = parseCard(pair[0]);
      const c2 = parseCard(pair[1]);
      if (!usedKeys.has(cardKey(c1)) && !usedKeys.has(cardKey(c2))) {
        claim(i, c1);
        claim(i + n, c2);
      }
    }
    const lowDraws = ['2h', '3d', '4c', '2d', '3c', '4s', '2c', '3s', '4h', '4d'];
    let drawSlot = 2 * n;
    for (const code of lowDraws) {
      const c = parseCard(code);
      if (!usedKeys.has(cardKey(c)) && drawSlot < 52) {
        claim(drawSlot++, c);
      }
    }
  } else if (params.kind === 'dealer-16' || params.kind === 'dealer-18') {
    claim(heroSlot1, parseCard('Ts'));
    claim(heroSlot2, parseCard(params.kind === 'dealer-16' ? '6h' : '8h'));
    // Give every other seat a non-special pair so nobody triggers instant xì bàn / xì dách
    // and hero gets a full dealer turn with multiple unchecked players.
    const safePool = createDeck().filter((c) => !usedKeys.has(cardKey(c)) && !isAceOrTen(c));
    let safeCursor = 0;
    for (let i = 0; i < n; i += 1) {
      if (i === heroIdx) continue;
      const c1 = safePool[safeCursor++];
      const c2 = safePool[safeCursor++];
      if (c1 && c2) {
        claim(i, c1);
        claim(i + n, c2);
      }
    }
  }

  const remaining = base.filter((c) => !usedKeys.has(cardKey(c)));
  let remIdx = 0;
  const deck: Card[] = [];
  for (let i = 0; i < 52; i += 1) {
    const fixed = reserved.get(i);
    if (fixed) {
      deck.push(fixed);
    } else {
      deck.push(remaining[remIdx++]!);
    }
  }
  return deck;
}

const BOT_BET_WEIGHTS: Readonly<Record<BotStyle, readonly number[]>> = {
  cautious: [5, 10, 10, 15, 20, 20],
  balanced: [10, 15, 20, 20, 30, 50],
  bold: [20, 30, 50, 50, 75, 100],
};

/**
 * Chooses varied, sensible integer bets for every non-dealer bot seat, capped to their stack.
 */
export function chooseBotBets(params: {
  readonly seats: readonly TableSeatState[];
  readonly dealerSeatId: SeatId;
  readonly heroBet: number;
  readonly style: BotStyle;
  readonly rng: Rng;
}): Readonly<Record<SeatId, number>> {
  const bets: Record<SeatId, number> = {};
  const pool = BOT_BET_WEIGHTS[params.style];

  for (const seat of params.seats) {
    if (seat.seatId === params.dealerSeatId) {
      bets[seat.seatId] = 0;
      continue;
    }
    if (seat.seatId === HERO_SEAT_ID) {
      bets[seat.seatId] = clampHeroBet(params.heroBet, seat.stack);
      continue;
    }
    if (seat.stack <= 0) {
      bets[seat.seatId] = 0;
      continue;
    }
    const desired = params.rng.pick(pool);
    // Keep bets sensible relative to stack (avoid betting over half stack unless low on chips).
    const comfortableCap = seat.stack >= 20 ? Math.max(10, Math.floor(seat.stack / 2)) : seat.stack;
    const raw = Math.min(desired, comfortableCap, seat.stack);
    const snapped = raw >= 5 ? Math.floor(raw / 5) * 5 : raw;
    bets[seat.seatId] = Math.max(1, Math.min(seat.stack, snapped));
  }
  return bets;
}

export function clampHeroBet(desired: number, heroStack: number): number {
  if (heroStack <= 0) return 0;
  if (desired <= heroStack && desired >= 1) return Math.floor(desired);
  for (let i = BET_PRESETS.length - 1; i >= 0; i -= 1) {
    const preset = BET_PRESETS[i]!;
    if (preset <= heroStack) return preset;
  }
  return heroStack;
}
