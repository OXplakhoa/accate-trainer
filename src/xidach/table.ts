import type { Card } from '../engine/cards';
import { createRng } from '../engine/rng';
import { resolveRules } from './hand';
import { applyAction, createRound } from './round';
import {
  MAX_SEATS,
  MIN_SEATS,
  type ApplyTableActionResult,
  type RoundState,
  type SeatConfig,
  type SeatId,
  type StartRoundResult,
  type TableConfig,
  type TableSeatState,
  type TableState,
  type XiDachAction,
  type XiDachEvent,
} from './types';

export function createTable(config: TableConfig, seed: string | number): TableState {
  const rules = resolveRules(config.rules);

  if (config.seats.length < MIN_SEATS || config.seats.length > MAX_SEATS) {
    throw new RangeError(
      `Table requires between ${MIN_SEATS} and ${MAX_SEATS} seats, received ${config.seats.length}`,
    );
  }

  const seenIds = new Set<SeatId>();
  const seats: TableSeatState[] = [];
  for (const seat of config.seats) {
    if (!seat.seatId || typeof seat.seatId !== 'string') {
      throw new RangeError('Every seat must have a non-empty string seatId');
    }
    if (seenIds.has(seat.seatId)) {
      throw new RangeError(`Duplicate seatId "${seat.seatId}"`);
    }
    if (!Number.isInteger(seat.stack) || seat.stack < 0) {
      throw new RangeError(
        `Seat "${seat.seatId}" stack must be a non-negative integer, received ${String(seat.stack)}`,
      );
    }
    seenIds.add(seat.seatId);
    seats.push(Object.freeze({ seatId: seat.seatId, stack: seat.stack }));
  }

  const dealerSeatId = config.initialDealerSeatId ?? seats[0]!.seatId;
  if (!seenIds.has(dealerSeatId)) {
    throw new RangeError(`initialDealerSeatId "${dealerSeatId}" is not in config.seats`);
  }

  const rng = createRng(seed);

  return Object.freeze({
    seed: rng.seed,
    rules,
    seats: Object.freeze(seats),
    dealerSeatId,
    roundsAsDealer: 0,
    roundNumber: 0,
    currentRound: null,
  });
}

export function totalTableChips(table: TableState): number {
  const seats = table.currentRound ? table.currentRound.seats : table.seats;
  let total = 0;
  for (const seat of seats) {
    total += seat.stack;
  }
  return total;
}

function nextSeatIdInRotation(seats: readonly TableSeatState[], currentDealerId: SeatId): SeatId {
  const idx = seats.findIndex((s) => s.seatId === currentDealerId);
  if (idx === -1) {
    throw new RangeError(`Current dealer "${currentDealerId}" not found in table seats`);
  }
  return seats[(idx + 1) % seats.length]!.seatId;
}

function syncRoundCompletion(
  table: TableState,
  round: RoundState,
  baseEvents: readonly XiDachEvent[],
): { readonly table: TableState; readonly events: readonly XiDachEvent[] } {
  if (round.phase !== 'finished') {
    return {
      table: Object.freeze({
        ...table,
        currentRound: round,
      }),
      events: baseEvents,
    };
  }

  const syncedSeats: TableSeatState[] = table.seats.map((seat) => {
    const roundSeat = round.seats.find((s) => s.seatId === seat.seatId);
    return Object.freeze({
      seatId: seat.seatId,
      stack: roundSeat ? roundSeat.stack : seat.stack,
    });
  });

  let nextDealerSeatId = table.dealerSeatId;
  let nextRoundsAsDealer = table.roundsAsDealer + 1;
  const events: XiDachEvent[] = [...baseEvents];

  if (
    table.rules.dealerMode === 'rotate' &&
    nextRoundsAsDealer >= table.rules.roundsPerDealer
  ) {
    nextDealerSeatId = nextSeatIdInRotation(syncedSeats, table.dealerSeatId);
    nextRoundsAsDealer = 0;
    events.push(
      Object.freeze({
        type: 'dealerChange',
        previousDealerSeatId: table.dealerSeatId,
        dealerSeatId: nextDealerSeatId,
        roundsRemaining: table.rules.roundsPerDealer,
      }),
    );
  }

  return {
    table: Object.freeze({
      ...table,
      seats: Object.freeze(syncedSeats),
      dealerSeatId: nextDealerSeatId,
      roundsAsDealer: nextRoundsAsDealer,
      currentRound: round,
    }),
    events: Object.freeze(events),
  };
}

/**
 * Starts the next round on the table with the current stacks and dealer.
 * Deterministic round seed is forked from `table.seed` and the incrementing `roundNumber`.
 */
export function startNextRound(
  table: TableState,
  bets: Readonly<Record<SeatId, number>>,
  options?: { readonly deckOverride?: readonly Card[] },
): StartRoundResult {
  if (table.currentRound !== null && table.currentRound.phase !== 'finished') {
    throw new Error('Cannot start a new round while the current round is still in progress');
  }

  const dealerBet = bets[table.dealerSeatId] ?? 0;
  if (dealerBet !== 0) {
    throw new RangeError(
      `Dealer "${table.dealerSeatId}" cannot place a bet (received ${dealerBet})`,
    );
  }

  const seatConfigs: SeatConfig[] = table.seats.map((seat) =>
    Object.freeze({
      seatId: seat.seatId,
      stack: seat.stack,
      bet: seat.seatId === table.dealerSeatId ? 0 : (bets[seat.seatId] ?? 0),
    }),
  );

  const nextRoundNumber = table.roundNumber + 1;
  const roundSeed = createRng(table.seed).fork(`round:${nextRoundNumber}`).seed;
  const round = createRound(
    {
      seats: seatConfigs,
      dealerSeatId: table.dealerSeatId,
      rules: table.rules,
      deckOverride: options?.deckOverride,
    },
    roundSeed,
  );

  const tableWithRoundNumber: TableState = Object.freeze({
    ...table,
    roundNumber: nextRoundNumber,
  });

  const synced = syncRoundCompletion(tableWithRoundNumber, round, round.events);
  return Object.freeze({
    table: synced.table,
    round,
    events: synced.events,
  });
}

/**
 * Applies an action to the active round on the table.
 * When the round finishes, stacks are synced back to `table.seats` and dealer rotation
 * advances according to `rules.dealerMode` and `rules.roundsPerDealer`.
 */
export function applyTableAction(
  table: TableState,
  action: XiDachAction,
): ApplyTableActionResult {
  if (table.currentRound === null || table.currentRound.phase === 'finished') {
    throw new Error('No active round on table');
  }

  const result = applyAction(table.currentRound, action);
  const synced = syncRoundCompletion(table, result.state, result.events);
  return Object.freeze({
    table: synced.table,
    events: synced.events,
  });
}
