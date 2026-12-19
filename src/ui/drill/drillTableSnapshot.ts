import {
  addChips,
  chipValue,
  DENOMINATIONS,
  emptyChips,
  isRivalId,
  RIVAL_DISPLAY_INFO,
  RIVAL_IDS,
  subtractChips,
  type Card,
  type HandState,
  type RivalId,
} from '../../engine';
import type { DrillSpot } from '../../engine/drill';
import type { SceneTableSnapshot } from '../drill3d/contract';
import type { PublicTableSeat, TableSeatId } from '../sandbox/types';

const RANK_LABELS: Readonly<Record<number, string>> = Object.freeze({
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
});

const SUIT_SYMBOLS: Readonly<Record<Card['suit'], string>> = Object.freeze({
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣',
});

function formatCardShort(card: Card): string {
  return `${RANK_LABELS[card.rank] ?? String(card.rank)}${SUIT_SYMBOLS[card.suit]}`;
}

function stableSpotNumber(spotId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < spotId.length; i += 1) {
    hash ^= spotId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 900_000 + 1;
}

export interface BuildDrillTableSnapshotParams {
  readonly spot: DrillSpot;
  readonly handState: HandState;
  readonly showShowdownCards: boolean;
  readonly reducedMotion: boolean;
}

/**
 * Pure adapter from a Drill spot + displayed HandState to a 4–10 seat live 3D SceneTableSnapshot.
 * Preserves INV-1 per-denomination chip counts and never exposes hidden rival hole cards before showdown.
 */
export function buildDrillTableSnapshot(
  params: BuildDrillTableSnapshotParams,
): SceneTableSnapshot {
  const { spot, handState, showShowdownCards } = params;
  const sortedSeats = [...handState.seats].sort((a, b) => a.seatIndex - b.seatIndex);

  // Deterministically assign each non-hero seat a unique RivalId
  const playerToSeatId = new Map<string, TableSeatId>();
  const usedRivals = new Set<RivalId>();

  for (const seat of sortedSeats) {
    if (seat.playerId === spot.heroId) {
      playerToSeatId.set(seat.playerId, 'hero');
      continue;
    }
    const candidate = spot.seatRivalIds[seat.playerId] ?? spot.rivalSeats[seat.playerId]?.rivalId;
    if (candidate !== undefined && isRivalId(candidate) && !usedRivals.has(candidate)) {
      usedRivals.add(candidate);
      playerToSeatId.set(seat.playerId, candidate);
    }
  }

  for (const seat of sortedSeats) {
    if (playerToSeatId.has(seat.playerId)) {
      continue;
    }
    const fallback = RIVAL_IDS.find((id) => !usedRivals.has(id));
    if (fallback !== undefined) {
      usedRivals.add(fallback);
      playerToSeatId.set(seat.playerId, fallback);
    }
  }

  const dealerPlayerId =
    handState.seats.find((s) => s.seatIndex === handState.dealerSeatIndex)?.playerId ?? null;
  const dealerSeatId: TableSeatId | null =
    dealerPlayerId !== null ? (playerToSeatId.get(dealerPlayerId) ?? null) : null;

  const revealedOpponentIds = new Set<string>();
  if (showShowdownCards && handState.outcome?.kind === 'showdown') {
    for (const potAward of handState.outcome.resolution.potAwards) {
      for (const pid of potAward.eligiblePlayerIds) {
        revealedOpponentIds.add(pid);
      }
    }
  }

  const winnerIds = new Set<string>();
  if (showShowdownCards && handState.outcome) {
    if (handState.outcome.kind === 'fold-win') {
      winnerIds.add(handState.outcome.winnerId);
    } else {
      for (const payout of handState.outcome.resolution.totalPayouts) {
        if (payout.amount > 0) {
          winnerIds.add(payout.playerId);
        }
      }
    }
  }

  let lastDeclaredSeatId: TableSeatId | null = null;
  for (const event of handState.timeline) {
    if (event.type === 'out-of-turn-declared') {
      const mapped = playerToSeatId.get(event.playerId);
      if (mapped !== undefined) {
        lastDeclaredSeatId = mapped;
      }
    }
  }

  const actorPlayerId =
    !showShowdownCards && handState.phase === 'betting' ? handState.activePlayerId : null;
  const actorSeatId = actorPlayerId !== null ? (playerToSeatId.get(actorPlayerId) ?? null) : null;
  const activeRival: RivalId | null =
    actorSeatId !== null && actorSeatId !== 'hero' ? actorSeatId : null;

  let activePlayerName: string | null = null;
  if (actorPlayerId !== null) {
    if (actorPlayerId === spot.heroId) {
      activePlayerName = 'Bạn (Hero)';
    } else {
      activePlayerName =
        spot.rivalSeats[actorPlayerId]?.name ??
        (activeRival !== null ? RIVAL_DISPLAY_INFO[activeRival].name : actorPlayerId);
    }
  }

  const nongTilted =
    Object.values(spot.rivalSeats).some((meta) => meta.rivalId === 'nong' && meta.isTilted) ||
    spot.nongTiltState.isTilted;

  const occupiedRivals: RivalId[] = [];
  const seats: PublicTableSeat[] = [];

  for (const seat of sortedSeats) {
    const mappedId = playerToSeatId.get(seat.playerId);
    if (mappedId === undefined) {
      continue;
    }
    if (mappedId !== 'hero') {
      occupiedRivals.push(mappedId);
    }

    let streetChips = emptyChips();
    let lastAction: PublicTableSeat['lastAction'] = null;
    for (const event of handState.timeline) {
      if (
        event.type === 'player-action' &&
        event.street === handState.street &&
        event.playerId === seat.playerId
      ) {
        if ('chips' in event.action) {
          streetChips = addChips(streetChips, event.action.chips);
        }
        lastAction = {
          type: event.action.type,
          amount: event.addedAmount,
        };
      }
      if (
        event.type === 'uncalled-refund' &&
        event.street === handState.street &&
        event.playerId === seat.playerId &&
        DENOMINATIONS.every((d) => streetChips[d] >= event.chips[d])
      ) {
        streetChips = subtractChips(streetChips, event.chips);
      }
    }

    const isHero = seat.playerId === spot.heroId;
    const canRevealCards =
      isHero ||
      (showShowdownCards && seat.status !== 'folded' && revealedOpponentIds.has(seat.playerId));

    seats.push({
      id: mappedId,
      stackChips: seat.stack,
      streetChips,
      status: seat.status,
      lastAction,
      isActor: actorPlayerId === seat.playerId,
      isWinner: winnerIds.has(seat.playerId),
      revealedCards: canRevealCards ? seat.holeCards.map(formatCardShort) : null,
    });
  }

  const heroSeat = handState.seats.find((s) => s.playerId === spot.heroId);
  const heroCards = heroSeat
    ? heroSeat.holeCards.map(formatCardShort)
    : spot.snapshot.heroCards.map(formatCardShort);

  const visibleBoard = showShowdownCards ? handState.board : spot.snapshot.board;
  const board = visibleBoard.map(formatCardShort);

  const payoutTransfers = showShowdownCards
    ? (handState.settledTransfers ?? []).flatMap((transfer) => {
        const mapped = playerToSeatId.get(transfer.playerId);
        return mapped !== undefined ? [{ seatId: mapped, chips: transfer.chips }] : [];
      })
    : [];

  const callAmount =
    !showShowdownCards && handState.phase === 'betting' && handState.activePlayerId === spot.heroId
      ? spot.snapshot.callAmount
      : 0;

  return {
    pot: chipValue(handState.pot),
    call: callAmount,
    heroCards,
    board,
    live: {
      potChips: handState.pot,
      handNumber: stableSpotNumber(spot.spotId),
      timelineLength: handState.timeline.length,
      dealerSeatId,
      seats,
      payoutTransfers,
      street: handState.street,
      occupiedRivals,
      activeRival,
      activePlayerName,
      nongTilted,
      lastDeclaredSeatId,
    },
  };
}
