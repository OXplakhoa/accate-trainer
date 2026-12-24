import { takeExactLargeFirst } from '../bank';
import {
  chipValue,
  emptyChips,
  type ChipCounts,
  type Denomination,
} from '../chips';
import { defaultBreakdown, exchangeChips } from '../exchange';
import { exchangeHandChips } from '../hand';
import type { HandExchangeRequest, HandState } from '../handTypes';
import type { TableBoundaryState } from '../tableBoundary';

/**
 * Lets rivals make change for themselves (D20/D21): always equal value, always with another
 * rival or the pot, never with the bank and never with a protected seat (the human player).
 * Pure and deterministic, so it consumes no randomness.
 */

/** Most 5-chips a rival asks for at once: ten antes' worth. */
const MAX_FIVES_PER_ANTE_EXCHANGE = 10;
/** Direct swap, or at most this many "break a big chip first" swaps before it. */
const MAX_BREAK_STEPS = 2;

const LARGE_TO_SMALL: readonly Denomination[] = [100, 50, 10];
const SMALL_TO_LARGE: readonly Denomination[] = [10, 50, 100];

export interface BoundaryChipExchange {
  readonly fromPlayerId: string;
  readonly toPlayerId: string;
  readonly give: ChipCounts;
  readonly receive: ChipCounts;
}

export interface BoundaryAnteExchangePlan {
  readonly boundary: TableBoundaryState;
  readonly exchanges: readonly BoundaryChipExchange[];
  /** Seats that still hold chips but no 5-chip: protected seats, plus rivals nobody can help. */
  readonly unresolvedPlayerIds: readonly string[];
}

interface Counterparty {
  readonly target: HandExchangeRequest['target'];
  readonly stack: ChipCounts;
}

interface Swap {
  readonly target: HandExchangeRequest['target'];
  readonly give: ChipCounts;
  readonly receive: ChipCounts;
}

function single(denom: Denomination): ChipCounts {
  return { ...emptyChips(), [denom]: 1 };
}

/** Breaks `chip` into exactly `fives` 5-chips plus the largest smaller chips `source` can cover. */
export function breakdownWithFives(
  chip: Denomination,
  source: ChipCounts,
  fives: number,
): ChipCounts | null {
  if (chip === 5 || fives < 0 || fives > source[5] || fives * 5 > chip) {
    return null;
  }
  const rest = takeExactLargeFirst(
    { 5: 0, 10: chip > 10 ? source[10] : 0, 50: chip > 50 ? source[50] : 0, 100: 0 },
    chip - fives * 5,
  );
  return rest === null ? null : { ...rest, 5: fives };
}

/**
 * Best single swap that brings 5-chips to a stack without any. The giver keeps at least half of
 * their own 5-chips, so solving one seat's ante does not create the same problem in another seat.
 */
export function planFiveChipSwap(
  stack: ChipCounts,
  giver: ChipCounts,
): { readonly give: ChipCounts; readonly receive: ChipCounts } | null {
  const spare = Math.min(MAX_FIVES_PER_ANTE_EXCHANGE, Math.floor(giver[5] / 2));
  // A stack without 5s can only give multiples of 10, so it always receives an even count.
  const start = giver[5] >= 3 ? Math.max(2, spare - (spare % 2)) : 0;
  for (let fives = start; fives >= 2; fives -= 2) {
    for (const denom of SMALL_TO_LARGE) {
      if (stack[denom] < 1) {
        continue;
      }
      const receive = breakdownWithFives(denom, giver, fives);
      if (receive !== null) {
        return { give: single(denom), receive };
      }
    }
  }
  return null;
}

/** Swaps one big chip for smaller ones, so a later swap has something small enough to give. */
function planBreakSwap(
  stack: ChipCounts,
  counterparties: readonly Counterparty[],
): Swap | null {
  for (const denom of LARGE_TO_SMALL) {
    if (denom === 10 || stack[denom] < 1) {
      continue;
    }
    for (const { target, stack: source } of counterparties) {
      const receive = defaultBreakdown(denom, { ...source, 5: 0 });
      if (receive !== null) {
        return { target, give: single(denom), receive };
      }
    }
  }
  return null;
}

/**
 * Gives every unprotected seat that lacks a 5-chip enough change to post its ante (QUESTIONS.md P1c #2).
 */
export function planRivalAnteExchanges(
  boundary: TableBoundaryState,
  protectedPlayerIds: readonly string[],
): BoundaryAnteExchangePlan {
  const isProtected = new Set(protectedPlayerIds);
  const stacks = new Map(boundary.seats.map((s) => [s.playerId, s.stack]));
  const exchanges: BoundaryChipExchange[] = [];
  const unresolvedPlayerIds: string[] = [];

  const lacksFive = (id: string): boolean => {
    const stack = stacks.get(id)!;
    return chipValue(stack) > 0 && stack[5] < 1;
  };

  for (const { playerId } of boundary.seats) {
    if (!lacksFive(playerId)) {
      continue;
    }
    if (isProtected.has(playerId)) {
      unresolvedPlayerIds.push(playerId);
      continue;
    }

    const stacksBefore = new Map(stacks);
    const exchangeCountBefore = exchanges.length;
    for (let step = 0; step <= MAX_BREAK_STEPS && lacksFive(playerId); step++) {
      const stack = stacks.get(playerId)!;
      const others: Counterparty[] = boundary.seats
        .filter((s) => s.playerId !== playerId && !isProtected.has(s.playerId))
        .map((s) => ({
          target: { kind: 'player' as const, playerId: s.playerId },
          stack: stacks.get(s.playerId)!,
        }))
        .sort((a, b) => b.stack[5] - a.stack[5]);

      let swap: Swap | null = null;
      for (const other of others) {
        const direct = planFiveChipSwap(stack, other.stack);
        if (direct !== null) {
          swap = { target: other.target, ...direct };
          break;
        }
      }
      swap ??= planBreakSwap(stack, others);
      if (swap === null || swap.target.kind !== 'player') {
        break;
      }

      const toPlayerId = swap.target.playerId;
      const swapped = exchangeChips(stack, stacks.get(toPlayerId)!, swap.give, swap.receive);
      stacks.set(playerId, swapped.a);
      stacks.set(toPlayerId, swapped.b);
      exchanges.push({ fromPlayerId: playerId, toPlayerId, give: swap.give, receive: swap.receive });
    }

    if (lacksFive(playerId)) {
      // Breaking a big chip did not lead to a 5: undo it, so no pointless swap reaches the table.
      stacksBefore.forEach((stack, id) => stacks.set(id, stack));
      exchanges.length = exchangeCountBefore;
      unresolvedPlayerIds.push(playerId);
    }
  }

  return {
    boundary:
      exchanges.length === 0
        ? boundary
        : {
            ...boundary,
            seats: boundary.seats.map((s) => ({ ...s, stack: stacks.get(s.playerId)! })),
          },
    exchanges,
    unresolvedPlayerIds,
  };
}

function planExactAmountSwap(
  stack: ChipCounts,
  amount: number,
  counterparties: readonly Counterparty[],
): Swap | null {
  // First pass leaves every giver at least one 5-chip for their next ante.
  for (const keepOneFive of [true, false]) {
    for (const { target, stack: source } of counterparties) {
      const maxFives = keepOneFive ? source[5] - 1 : source[5];
      for (const denom of SMALL_TO_LARGE) {
        if (stack[denom] < 1) {
          continue;
        }
        for (let fives = 0; fives <= Math.min(maxFives, denom / 5); fives += 2) {
          const receive = breakdownWithFives(denom, source, fives);
          if (receive === null) {
            continue;
          }
          const after = exchangeChips(stack, source, single(denom), receive).a;
          if (takeExactLargeFirst(after, amount) !== null) {
            return { target, give: single(denom), receive };
          }
        }
      }
    }
  }
  return null;
}

/**
 * Makes `amount` payable from `playerId`'s stack through real `exchangeHandChips` steps, asking
 * other rivals first and the pot last (big chips in the pot can stall the payout at showdown).
 * Returns the updated hand, or `null` when no exchange helps.
 */
export function exchangeForExactAmount(
  hand: HandState,
  playerId: string,
  amount: number,
  protectedPlayerIds: readonly string[],
): HandState | null {
  let current = hand;

  for (let step = 0; step <= MAX_BREAK_STEPS; step++) {
    const stack = current.seats.find((s) => s.playerId === playerId)?.stack;
    if (stack === undefined || chipValue(stack) < amount) {
      return null;
    }
    if (takeExactLargeFirst(stack, amount) !== null) {
      return current;
    }

    const rivals: Counterparty[] = current.seats
      .filter((s) => s.playerId !== playerId && !protectedPlayerIds.includes(s.playerId))
      .map((s) => ({
        target: { kind: 'player' as const, playerId: s.playerId },
        stack: s.stack,
      }))
      .sort((a, b) => b.stack[5] - a.stack[5]);
    const counterparties: Counterparty[] = [
      ...rivals,
      { target: { kind: 'pot' }, stack: current.pot },
    ];

    const swap =
      planExactAmountSwap(stack, amount, counterparties) ?? planBreakSwap(stack, counterparties);
    if (swap === null) {
      return null;
    }
    const exchanged = exchangeHandChips(current, { fromPlayerId: playerId, ...swap });
    if (!exchanged.ok) {
      return null;
    }
    current = exchanged.state;
  }

  const finalStack = current.seats.find((s) => s.playerId === playerId)!.stack;
  return takeExactLargeFirst(finalStack, amount) !== null ? current : null;
}
