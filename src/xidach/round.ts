import { createDeck, shuffledDeck, type Card } from '../engine/cards';
import { createRng } from '../engine/rng';
import { compareHands, evaluateHand, isInstantSpecial, resolveRules } from './hand';
import {
  MAX_SEATS,
  MIN_SEATS,
  type ApplyActionResult,
  type CardDelivery,
  type PublicSeatStatus,
  type PublicSeatView,
  type PublicView,
  type RoundConfig,
  type RoundSeatState,
  type RoundState,
  type SeatId,
  type SeatSettlement,
  type XiDachAction,
  type XiDachEvent,
  type XiDachRules,
} from './types';

function cardKey(card: Card): string {
  return `${card.rank}:${card.suit}`;
}

function validateDeckOverride(deck: readonly Card[]): readonly Card[] {
  const standardKeys = new Set(createDeck().map(cardKey));
  if (deck.length !== standardKeys.size) {
    throw new RangeError(
      `deckOverride must contain exactly ${standardKeys.size} cards, received ${deck.length}`,
    );
  }
  const seen = new Set<string>();
  for (const card of deck) {
    const key = cardKey(card);
    if (!standardKeys.has(key)) {
      throw new RangeError(`Invalid card in deckOverride: ${key}`);
    }
    if (seen.has(key)) {
      throw new RangeError(`Duplicate card in deckOverride: ${key}`);
    }
    seen.add(key);
  }
  return deck.map((c) => Object.freeze({ rank: c.rank, suit: c.suit }));
}

/**
 * Returns non-dealer seat IDs in clockwise turn order starting immediately after `dealerSeatId`.
 */
export function seatOrderAfterDealer(
  seats: readonly { readonly seatId: SeatId }[],
  dealerSeatId: SeatId,
): readonly SeatId[] {
  const dealerIdx = seats.findIndex((s) => s.seatId === dealerSeatId);
  if (dealerIdx === -1) {
    throw new RangeError(`Dealer seat "${dealerSeatId}" not found in seats`);
  }
  const ordered: SeatId[] = [];
  for (let offset = 1; offset < seats.length; offset++) {
    const seat = seats[(dealerIdx + offset) % seats.length]!;
    ordered.push(seat.seatId);
  }
  return ordered;
}

export function totalChips(state: Pick<RoundState, 'seats'>): number {
  let sum = 0;
  for (const seat of state.seats) {
    sum += seat.stack;
  }
  return sum;
}

function getSeat(seats: readonly RoundSeatState[], seatId: SeatId): RoundSeatState {
  const seat = seats.find((s) => s.seatId === seatId);
  if (!seat) {
    throw new RangeError(`Seat "${seatId}" not found`);
  }
  return seat;
}

function updateSeat(
  seats: readonly RoundSeatState[],
  seatId: SeatId,
  updater: (seat: RoundSeatState) => RoundSeatState,
): readonly RoundSeatState[] {
  return seats.map((s) => (s.seatId === seatId ? updater(s) : s));
}

function unsettledPlayerIdsInOrder(
  seats: readonly RoundSeatState[],
  dealerSeatId: SeatId,
): readonly SeatId[] {
  const order = seatOrderAfterDealer(seats, dealerSeatId);
  return order.filter((id) => getSeat(seats, id).turnState !== 'settled');
}

/**
 * Settles one or more players against the dealer's current hand.
 *
 * SHORTFALL / CHIP CONSERVATION RULE:
 * - Targets are settled in clockwise seat order starting after the dealer.
 * - Chip stacks are non-negative integers and total chips across all seats are strictly
 *   conserved on every settlement step.
 * - If the dealer wins a payout `owed = bet * multiplier`, the player pays
 *   `amount = Math.min(owed, player.stack)` and any unpaid remainder (`owed - amount`)
 *   is recorded as `shortfall`.
 * - If a player wins `owed = bet * multiplier` and the dealer cannot cover it, the dealer
 *   pays in seat order up to what it currently has (`amount = Math.min(owed, dealer.stack)`),
 *   bringing the dealer's stack to 0, and records the unpaid remainder in `shortfall`.
 */
function settleTargetsAgainstDealer(
  initialSeats: readonly RoundSeatState[],
  dealerSeatId: SeatId,
  targetSeatIds: readonly SeatId[],
  rules: XiDachRules,
  events: XiDachEvent[],
): readonly RoundSeatState[] {
  let seats = initialSeats;
  const order = seatOrderAfterDealer(seats, dealerSeatId);
  const targetSet = new Set(targetSeatIds);
  const orderedTargets = order.filter((id) => targetSet.has(id));

  for (const playerId of orderedTargets) {
    const dealer = getSeat(seats, dealerSeatId);
    const player = getSeat(seats, playerId);
    const dealerEval = evaluateHand(dealer.cards, rules);
    const playerEval = evaluateHand(player.cards, rules);
    const cmp = compareHands(playerEval, dealerEval, rules);

    const owed = cmp.outcome === 'push' ? 0 : player.bet * cmp.multiplier;
    let amount = 0;
    let shortfall = 0;
    let playerDelta = 0;
    let dealerDelta = 0;

    if (cmp.outcome === 'player-win') {
      amount = Math.min(owed, dealer.stack);
      shortfall = owed - amount;
      playerDelta = amount;
      dealerDelta = -amount;
    } else if (cmp.outcome === 'dealer-win') {
      amount = Math.min(owed, player.stack);
      shortfall = owed - amount;
      playerDelta = -amount;
      dealerDelta = amount;
    }

    const settlement: SeatSettlement = Object.freeze({
      outcome: cmp.outcome,
      reason: cmp.reason,
      bet: player.bet,
      multiplier: cmp.multiplier,
      owed,
      amount,
      shortfall,
      playerDelta,
      dealerDelta,
    });

    seats = updateSeat(seats, dealerSeatId, (d) =>
      Object.freeze({
        ...d,
        stack: d.stack + dealerDelta,
      }),
    );
    seats = updateSeat(seats, playerId, (p) =>
      Object.freeze({
        ...p,
        stack: p.stack + playerDelta,
        turnState: 'settled',
        revealed: true,
        settlement,
      }),
    );

    events.push(
      Object.freeze({
        type: 'settle',
        seatId: playerId,
        dealerSeatId,
        outcome: settlement.outcome,
        reason: settlement.reason,
        bet: settlement.bet,
        multiplier: settlement.multiplier,
        owed: settlement.owed,
        amount: settlement.amount,
        shortfall: settlement.shortfall,
        playerDelta: settlement.playerDelta,
        dealerDelta: settlement.dealerDelta,
        playerCards: player.cards,
        playerEvaluation: playerEval,
        dealerCards: dealer.cards,
        dealerEvaluation: dealerEval,
      }),
    );
  }

  return seats;
}

/**
 * Creates a new deterministic xì dách round, shuffles a single 52-card deck,
 * deals 2 cards per seat, and immediately resolves any xì bàn / xì dách specials.
 */
export function createRound(config: RoundConfig, seed: string | number): RoundState {
  const rules = resolveRules(config.rules);

  if (config.seats.length < MIN_SEATS || config.seats.length > MAX_SEATS) {
    throw new RangeError(
      `Xi Dach requires between ${MIN_SEATS} and ${MAX_SEATS} seats, received ${config.seats.length}`,
    );
  }

  const seenIds = new Set<SeatId>();
  let dealerFound = false;
  for (const seat of config.seats) {
    if (!seat.seatId || typeof seat.seatId !== 'string') {
      throw new RangeError('Every seat must have a non-empty string seatId');
    }
    if (seenIds.has(seat.seatId)) {
      throw new RangeError(`Duplicate seatId "${seat.seatId}"`);
    }
    seenIds.add(seat.seatId);

    if (!Number.isInteger(seat.stack) || seat.stack < 0) {
      throw new RangeError(
        `Seat "${seat.seatId}" stack must be a non-negative integer, received ${String(seat.stack)}`,
      );
    }
    if (!Number.isInteger(seat.bet) || seat.bet < 0) {
      throw new RangeError(
        `Seat "${seat.seatId}" bet must be a non-negative integer, received ${String(seat.bet)}`,
      );
    }
    if (seat.seatId === config.dealerSeatId) {
      dealerFound = true;
      if (seat.bet !== 0) {
        throw new RangeError(
          `Dealer seat "${seat.seatId}" must have bet 0, received ${seat.bet}`,
        );
      }
    } else if (seat.bet > seat.stack) {
      throw new RangeError(
        `Seat "${seat.seatId}" bet (${seat.bet}) cannot exceed stack (${seat.stack})`,
      );
    }
  }

  if (!dealerFound) {
    throw new RangeError(`Dealer seat "${config.dealerSeatId}" is not in config.seats`);
  }

  const rng = createRng(seed);
  const deck = config.deckOverride
    ? validateDeckOverride(config.deckOverride)
    : shuffledDeck(rng.fork('deck'));

  const events: XiDachEvent[] = [
    Object.freeze({
      type: 'shuffle',
      seed: rng.seed,
      deckSize: deck.length,
    }),
  ];

  const playerOrder = seatOrderAfterDealer(config.seats, config.dealerSeatId);
  const dealOrder: SeatId[] = [...playerOrder, config.dealerSeatId];

  const dealtBySeat = new Map<SeatId, Card[]>();
  for (const seat of config.seats) {
    dealtBySeat.set(seat.seatId, []);
  }

  const deliveries: CardDelivery[] = [];
  let deckIndex = 0;
  for (let roundIdx = 0; roundIdx < 2; roundIdx++) {
    for (const seatId of dealOrder) {
      const card = deck[deckIndex++]!;
      dealtBySeat.get(seatId)!.push(card);
      deliveries.push(Object.freeze({ seatId, card }));
    }
  }

  events.push(Object.freeze({ type: 'deal', deliveries: Object.freeze(deliveries) }));

  let seats: readonly RoundSeatState[] = config.seats.map((seat) =>
    Object.freeze({
      seatId: seat.seatId,
      stack: seat.stack,
      bet: seat.bet,
      cards: Object.freeze([...dealtBySeat.get(seat.seatId)!]),
      turnState: 'waiting',
      revealed: false,
      settlement: null,
    }),
  );

  const dealer = getSeat(seats, config.dealerSeatId);
  const dealerEval = evaluateHand(dealer.cards, rules);

  // Instant settlement: if the dealer has xì bàn or xì dách, settle against everybody at once.
  if (isInstantSpecial(dealerEval)) {
    seats = updateSeat(seats, config.dealerSeatId, (d) =>
      Object.freeze({ ...d, revealed: true }),
    );
    events.push(
      Object.freeze({
        type: 'revealSpecial',
        seatId: config.dealerSeatId,
        category: dealerEval.category,
        cards: dealer.cards,
        evaluation: dealerEval,
      }),
    );

    for (const playerId of playerOrder) {
      const player = getSeat(seats, playerId);
      const playerEval = evaluateHand(player.cards, rules);
      if (isInstantSpecial(playerEval)) {
        events.push(
          Object.freeze({
            type: 'revealSpecial',
            seatId: playerId,
            category: playerEval.category,
            cards: player.cards,
            evaluation: playerEval,
          }),
        );
      }
    }

    events.push(
      Object.freeze({
        type: 'dealerReveal',
        seatId: config.dealerSeatId,
        cards: dealer.cards,
        evaluation: dealerEval,
      }),
    );

    seats = settleTargetsAgainstDealer(seats, config.dealerSeatId, playerOrder, rules, events);
    events.push(Object.freeze({ type: 'roundEnd' }));

    return Object.freeze({
      seed: rng.seed,
      rules,
      seats: Object.freeze(seats),
      dealerSeatId: config.dealerSeatId,
      phase: 'finished',
      activeSeatId: null,
      dealerRevealed: true,
      deck: Object.freeze(deck),
      deckIndex,
      events: Object.freeze(events),
    });
  }

  // Otherwise, any player with xì bàn or xì dách settles immediately against the dealer.
  for (const playerId of playerOrder) {
    const player = getSeat(seats, playerId);
    const playerEval = evaluateHand(player.cards, rules);
    if (isInstantSpecial(playerEval)) {
      events.push(
        Object.freeze({
          type: 'revealSpecial',
          seatId: playerId,
          category: playerEval.category,
          cards: player.cards,
          evaluation: playerEval,
        }),
      );
      seats = settleTargetsAgainstDealer(seats, config.dealerSeatId, [playerId], rules, events);
    }
  }

  const remaining = unsettledPlayerIdsInOrder(seats, config.dealerSeatId);
  if (remaining.length === 0) {
    // Every player had an instant special; reveal dealer and finish round.
    seats = updateSeat(seats, config.dealerSeatId, (d) =>
      Object.freeze({ ...d, revealed: true }),
    );
    events.push(
      Object.freeze({
        type: 'dealerReveal',
        seatId: config.dealerSeatId,
        cards: dealer.cards,
        evaluation: dealerEval,
      }),
    );
    events.push(Object.freeze({ type: 'roundEnd' }));

    return Object.freeze({
      seed: rng.seed,
      rules,
      seats: Object.freeze(seats),
      dealerSeatId: config.dealerSeatId,
      phase: 'finished',
      activeSeatId: null,
      dealerRevealed: true,
      deck: Object.freeze(deck),
      deckIndex,
      events: Object.freeze(events),
    });
  }

  const firstPlayerId = remaining[0]!;
  seats = updateSeat(seats, firstPlayerId, (p) => Object.freeze({ ...p, turnState: 'acting' }));
  events.push(
    Object.freeze({
      type: 'turn',
      seatId: firstPlayerId,
      role: 'player',
    }),
  );

  return Object.freeze({
    seed: rng.seed,
    rules,
    seats: Object.freeze(seats),
    dealerSeatId: config.dealerSeatId,
    phase: 'player-turn',
    activeSeatId: firstPlayerId,
    dealerRevealed: false,
    deck: Object.freeze(deck),
    deckIndex,
    events: Object.freeze(events),
  });
}

/**
 * Returns the legal actions for the currently active seat.
 *
 * Notes:
 * - Below `playerMin` (player) or `dealerMin` (dealer), only `{ type: 'hit' }` is legal,
 *   making "non" (standing or settling below the minimum) impossible.
 * - During `dealer-turn` when `total >= dealerMin`, returns `{ type: 'hit' }`, one
 *   `{ type: 'check', targetSeatIds: [id] }` per unsettled player, and `{ type: 'checkAll' }`.
 *   `applyAction` also accepts multi-seat `{ type: 'check', targetSeatIds: [...] }` for any
 *   non-empty subset of distinct unsettled players.
 */
export function legalActions(state: RoundState): readonly XiDachAction[] {
  if (state.phase === 'finished' || state.activeSeatId === null) {
    return Object.freeze([]);
  }

  const active = getSeat(state.seats, state.activeSeatId);
  const evaluation = evaluateHand(active.cards, state.rules);

  if (state.phase === 'player-turn') {
    const actions: XiDachAction[] = [];
    if (!evaluation.isBust && active.cards.length < state.rules.maxCards) {
      actions.push(Object.freeze({ type: 'hit' }));
    }
    if (!evaluation.isBust && evaluation.total >= state.rules.playerMin) {
      actions.push(Object.freeze({ type: 'stand' }));
    }
    return Object.freeze(actions);
  }

  // dealer-turn
  const unsettled = unsettledPlayerIdsInOrder(state.seats, state.dealerSeatId);
  if (unsettled.length === 0) {
    return Object.freeze([]);
  }

  const actions: XiDachAction[] = [];
  if (!evaluation.isBust && active.cards.length < state.rules.maxCards) {
    actions.push(Object.freeze({ type: 'hit' }));
  }
  if (!evaluation.isBust && evaluation.total >= state.rules.dealerMin) {
    for (const targetId of unsettled) {
      actions.push(
        Object.freeze({
          type: 'check',
          targetSeatIds: Object.freeze([targetId]),
        }),
      );
    }
    actions.push(Object.freeze({ type: 'checkAll' }));
  }
  return Object.freeze(actions);
}

function advanceAfterPlayerEnds(
  seats: readonly RoundSeatState[],
  dealerSeatId: SeatId,
  finishedPlayerId: SeatId,
  events: XiDachEvent[],
): {
  readonly seats: readonly RoundSeatState[];
  readonly phase: 'player-turn' | 'dealer-turn';
  readonly activeSeatId: SeatId;
} {
  const playerOrder = seatOrderAfterDealer(seats, dealerSeatId);
  const currentIdx = playerOrder.indexOf(finishedPlayerId);

  for (let i = currentIdx + 1; i < playerOrder.length; i++) {
    const candidateId = playerOrder[i]!;
    const candidate = getSeat(seats, candidateId);
    if (candidate.turnState === 'waiting') {
      const nextSeats = updateSeat(seats, candidateId, (s) =>
        Object.freeze({ ...s, turnState: 'acting' }),
      );
      events.push(
        Object.freeze({
          type: 'turn',
          seatId: candidateId,
          role: 'player',
        }),
      );
      return { seats: nextSeats, phase: 'player-turn', activeSeatId: candidateId };
    }
  }

  // All players have finished acting; transition to dealer-turn.
  const nextSeats = updateSeat(seats, dealerSeatId, (d) =>
    Object.freeze({ ...d, turnState: 'acting' }),
  );
  events.push(
    Object.freeze({
      type: 'turn',
      seatId: dealerSeatId,
      role: 'dealer',
    }),
  );
  return { seats: nextSeats, phase: 'dealer-turn', activeSeatId: dealerSeatId };
}

function finishRoundBySettlingRemaining(
  state: RoundState,
  seats: readonly RoundSeatState[],
  deckIndex: number,
  events: XiDachEvent[],
  emitCheckEvent: boolean,
): ApplyActionResult {
  const remaining = unsettledPlayerIdsInOrder(seats, state.dealerSeatId);
  const dealer = getSeat(seats, state.dealerSeatId);
  const dealerEval = evaluateHand(dealer.cards, state.rules);

  let nextSeats = updateSeat(seats, state.dealerSeatId, (d) =>
    Object.freeze({ ...d, revealed: true, turnState: 'settled' }),
  );

  // After a selective check the dealer's hand is already face up, so it is not revealed twice.
  if (!state.dealerRevealed) {
    events.push(
      Object.freeze({
        type: 'dealerReveal',
        seatId: state.dealerSeatId,
        cards: dealer.cards,
        evaluation: dealerEval,
      }),
    );
  }

  if (emitCheckEvent && remaining.length > 0) {
    events.push(
      Object.freeze({
        type: 'check',
        dealerSeatId: state.dealerSeatId,
        targetSeatIds: Object.freeze([...remaining]),
      }),
    );
  }

  if (remaining.length > 0) {
    nextSeats = settleTargetsAgainstDealer(
      nextSeats,
      state.dealerSeatId,
      remaining,
      state.rules,
      events,
    );
  }

  events.push(Object.freeze({ type: 'roundEnd' }));

  const nextState: RoundState = Object.freeze({
    ...state,
    seats: Object.freeze(nextSeats),
    phase: 'finished',
    activeSeatId: null,
    dealerRevealed: true,
    deckIndex,
    events: Object.freeze([...state.events, ...events]),
  });

  return Object.freeze({
    state: nextState,
    events: Object.freeze(events),
  });
}

/**
 * Pure, immutable state transition for a single action.
 * Returns the next `RoundState` and the ordered list of `XiDachEvent`s caused by this action.
 */
export function applyAction(state: RoundState, action: XiDachAction): ApplyActionResult {
  if (state.phase === 'finished' || state.activeSeatId === null) {
    throw new Error('Cannot apply action to a finished round');
  }

  const events: XiDachEvent[] = [];
  const activeSeatId = state.activeSeatId;
  const active = getSeat(state.seats, activeSeatId);
  const activeEval = evaluateHand(active.cards, state.rules);

  if (state.phase === 'player-turn') {
    if (action.type === 'hit') {
      if (activeEval.isBust || active.cards.length >= state.rules.maxCards) {
        throw new Error(`Player "${activeSeatId}" cannot hit`);
      }
      if (state.deckIndex >= state.deck.length) {
        throw new Error('Deck exhausted unexpectedly');
      }
      const drawn = state.deck[state.deckIndex]!;
      const nextDeckIndex = state.deckIndex + 1;
      const nextCards = Object.freeze([...active.cards, drawn]);
      const nextEval = evaluateHand(nextCards, state.rules);

      events.push(
        Object.freeze({
          type: 'hit',
          seatId: activeSeatId,
          card: drawn,
          cardCount: nextCards.length,
        }),
      );

      if (nextEval.isBust) {
        events.push(
          Object.freeze({
            type: 'bust',
            seatId: activeSeatId,
            total: nextEval.total,
            burned: nextEval.isBurned,
          }),
        );
        const seatsWithCard = updateSeat(state.seats, activeSeatId, (s) =>
          Object.freeze({ ...s, cards: nextCards, turnState: 'busted' }),
        );
        const advanced = advanceAfterPlayerEnds(
          seatsWithCard,
          state.dealerSeatId,
          activeSeatId,
          events,
        );
        const nextState: RoundState = Object.freeze({
          ...state,
          seats: Object.freeze(advanced.seats),
          phase: advanced.phase,
          activeSeatId: advanced.activeSeatId,
          deckIndex: nextDeckIndex,
          events: Object.freeze([...state.events, ...events]),
        });
        return Object.freeze({ state: nextState, events: Object.freeze(events) });
      }

      if (nextCards.length >= state.rules.maxCards) {
        // Reached 5 cards without busting (ngũ linh); turn automatically ends, stays hidden until checked.
        const seatsWithCard = updateSeat(state.seats, activeSeatId, (s) =>
          Object.freeze({ ...s, cards: nextCards, turnState: 'five-card' }),
        );
        const advanced = advanceAfterPlayerEnds(
          seatsWithCard,
          state.dealerSeatId,
          activeSeatId,
          events,
        );
        const nextState: RoundState = Object.freeze({
          ...state,
          seats: Object.freeze(advanced.seats),
          phase: advanced.phase,
          activeSeatId: advanced.activeSeatId,
          deckIndex: nextDeckIndex,
          events: Object.freeze([...state.events, ...events]),
        });
        return Object.freeze({ state: nextState, events: Object.freeze(events) });
      }

      const nextSeats = updateSeat(state.seats, activeSeatId, (s) =>
        Object.freeze({ ...s, cards: nextCards }),
      );
      const nextState: RoundState = Object.freeze({
        ...state,
        seats: Object.freeze(nextSeats),
        deckIndex: nextDeckIndex,
        events: Object.freeze([...state.events, ...events]),
      });
      return Object.freeze({ state: nextState, events: Object.freeze(events) });
    }

    if (action.type === 'stand') {
      if (activeEval.isBust || activeEval.total < state.rules.playerMin) {
        throw new Error(
          `Player "${activeSeatId}" cannot stand below minimum ${state.rules.playerMin} (current total: ${activeEval.total})`,
        );
      }
      events.push(Object.freeze({ type: 'stand', seatId: activeSeatId }));
      const seatsStood = updateSeat(state.seats, activeSeatId, (s) =>
        Object.freeze({ ...s, turnState: 'stood' }),
      );
      const advanced = advanceAfterPlayerEnds(
        seatsStood,
        state.dealerSeatId,
        activeSeatId,
        events,
      );
      const nextState: RoundState = Object.freeze({
        ...state,
        seats: Object.freeze(advanced.seats),
        phase: advanced.phase,
        activeSeatId: advanced.activeSeatId,
        events: Object.freeze([...state.events, ...events]),
      });
      return Object.freeze({ state: nextState, events: Object.freeze(events) });
    }

    throw new Error(`Action "${action.type}" is not legal during player-turn`);
  }

  // phase === 'dealer-turn'
  if (action.type === 'hit') {
    if (activeEval.isBust || active.cards.length >= state.rules.maxCards) {
      throw new Error('Dealer cannot hit');
    }
    if (state.deckIndex >= state.deck.length) {
      throw new Error('Deck exhausted unexpectedly');
    }
    const drawn = state.deck[state.deckIndex]!;
    const nextDeckIndex = state.deckIndex + 1;
    const nextCards = Object.freeze([...active.cards, drawn]);
    const nextEval = evaluateHand(nextCards, state.rules);

    events.push(
      Object.freeze({
        type: 'hit',
        seatId: state.dealerSeatId,
        card: drawn,
        cardCount: nextCards.length,
      }),
    );

    const seatsWithCard = updateSeat(state.seats, state.dealerSeatId, (d) =>
      Object.freeze({ ...d, cards: nextCards }),
    );

    if (nextEval.isBust) {
      events.push(
        Object.freeze({
          type: 'bust',
          seatId: state.dealerSeatId,
          total: nextEval.total,
          burned: nextEval.isBurned,
        }),
      );
      return finishRoundBySettlingRemaining(state, seatsWithCard, nextDeckIndex, events, false);
    }

    if (nextCards.length >= state.rules.maxCards) {
      // Dealer reached 5 cards (ngũ linh); settles everybody left at once.
      return finishRoundBySettlingRemaining(state, seatsWithCard, nextDeckIndex, events, false);
    }

    const nextState: RoundState = Object.freeze({
      ...state,
      seats: Object.freeze(seatsWithCard),
      deckIndex: nextDeckIndex,
      events: Object.freeze([...state.events, ...events]),
    });
    return Object.freeze({ state: nextState, events: Object.freeze(events) });
  }

  if (action.type === 'checkAll') {
    if (activeEval.total < state.rules.dealerMin) {
      throw new Error(
        `Dealer cannot checkAll below minimum ${state.rules.dealerMin} (current total: ${activeEval.total})`,
      );
    }
    return finishRoundBySettlingRemaining(state, state.seats, state.deckIndex, events, true);
  }

  if (action.type === 'check') {
    if (activeEval.total < state.rules.dealerMin) {
      throw new Error(
        `Dealer cannot check below minimum ${state.rules.dealerMin} (current total: ${activeEval.total})`,
      );
    }
    if (action.targetSeatIds.length === 0) {
      throw new Error('check action requires at least one targetSeatId');
    }

    const unsettled = unsettledPlayerIdsInOrder(state.seats, state.dealerSeatId);
    const unsettledSet = new Set(unsettled);
    const seenTargets = new Set<SeatId>();

    for (const targetId of action.targetSeatIds) {
      if (targetId === state.dealerSeatId) {
        throw new Error('Dealer cannot check itself');
      }
      if (!unsettledSet.has(targetId)) {
        throw new Error(`Seat "${targetId}" is not an unsettled player`);
      }
      if (seenTargets.has(targetId)) {
        throw new Error(`Duplicate targetSeatId "${targetId}" in check action`);
      }
      seenTargets.add(targetId);
    }

    // If checking all remaining unsettled players, finish the round cleanly with dealerReveal.
    if (seenTargets.size === unsettled.length) {
      return finishRoundBySettlingRemaining(state, state.seats, state.deckIndex, events, true);
    }

    // Comparing hands turns the dealer's cards face up for the whole table. They stay face up
    // (later draws included) while the dealer keeps drawing for the players still unchecked.
    const seatsWithDealerUp = updateSeat(state.seats, state.dealerSeatId, (d) =>
      Object.freeze({ ...d, revealed: true }),
    );
    if (!state.dealerRevealed) {
      events.push(
        Object.freeze({
          type: 'dealerReveal',
          seatId: state.dealerSeatId,
          cards: active.cards,
          evaluation: activeEval,
        }),
      );
    }

    const orderedTargets = unsettled.filter((id) => seenTargets.has(id));
    events.push(
      Object.freeze({
        type: 'check',
        dealerSeatId: state.dealerSeatId,
        targetSeatIds: Object.freeze(orderedTargets),
      }),
    );

    const nextSeats = settleTargetsAgainstDealer(
      seatsWithDealerUp,
      state.dealerSeatId,
      orderedTargets,
      state.rules,
      events,
    );

    const nextState: RoundState = Object.freeze({
      ...state,
      seats: Object.freeze(nextSeats),
      dealerRevealed: true,
      events: Object.freeze([...state.events, ...events]),
    });
    return Object.freeze({ state: nextState, events: Object.freeze(events) });
  }

  throw new Error(`Action "${action.type}" is not legal during dealer-turn`);
}

function redactSeatStatus(seat: RoundSeatState, activeSeatId: SeatId | null): PublicSeatStatus {
  if (seat.turnState === 'settled') return 'settled';
  if (seat.seatId === activeSeatId) return 'acting';
  if (
    seat.turnState === 'stood' ||
    seat.turnState === 'busted' ||
    seat.turnState === 'five-card'
  ) {
    return 'done';
  }
  return 'waiting';
}

/**
 * Projects `RoundState` into the exact information `viewerSeatId` is legally allowed to see:
 * - Other unsettled seats' hole cards, totals, and bust status are completely hidden.
 * - `'stood'`, `'busted'`, and `'five-card'` all collapse to `'done'` so busted players
 *   remain indistinguishable from stood players until settled.
 * - `legalActions` is populated only when `viewerSeatId === state.activeSeatId` so another
 *   seat's `< playerMin` / `>= playerMin` status cannot leak via action availability.
 */
export function publicView(state: RoundState, viewerSeatId: SeatId | null): PublicView {
  const seats: PublicSeatView[] = state.seats.map((seat) => {
    const canSeeCards =
      seat.revealed || (viewerSeatId !== null && seat.seatId === viewerSeatId);
    const cards = canSeeCards ? seat.cards : null;
    const evaluation = canSeeCards ? evaluateHand(seat.cards, state.rules) : null;

    return Object.freeze({
      seatId: seat.seatId,
      isDealer: seat.seatId === state.dealerSeatId,
      stack: seat.stack,
      bet: seat.bet,
      cardCount: seat.cards.length,
      status: redactSeatStatus(seat, state.activeSeatId),
      revealed: seat.revealed,
      cards,
      evaluation,
      settlement: seat.settlement,
    });
  });

  const viewerLegalActions =
    viewerSeatId !== null && viewerSeatId === state.activeSeatId
      ? legalActions(state)
      : Object.freeze([]);

  return Object.freeze({
    viewerSeatId,
    dealerSeatId: state.dealerSeatId,
    phase: state.phase,
    activeSeatId: state.activeSeatId,
    dealerRevealed: state.dealerRevealed,
    remainingDeckCount: state.deck.length - state.deckIndex,
    seats: Object.freeze(seats),
    legalActions: viewerLegalActions,
  });
}
