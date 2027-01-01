import type { Card } from '../engine/cards';

export type SeatId = string;

export const MIN_SEATS = 2;
export const MAX_SEATS = 10;
export const TARGET_POINTS = 21;

export type DealerMode = 'rotate' | 'fixed';

export interface XiDachPayouts {
  readonly xiBan: number;
  readonly xiDach: number;
  readonly nguLinh: number;
  readonly normal: number;
}

export interface XiDachRules {
  /** Number of seats allowed is 2..10; 1 deck of 52 cards is reshuffled each round. */
  readonly dealerMode: DealerMode;
  /** In 'rotate' mode, how many consecutive rounds each seat deals before rotating. */
  readonly roundsPerDealer: number;
  /** Minimum point total required for a player to stand (below this, must hit). */
  readonly playerMin: number;
  /** Minimum point total required for the dealer to check/checkAll (below this, must hit). */
  readonly dealerMin: number;
  /** Maximum number of cards any hand may hold (default 5; reaching 5 cards <= 21 is ngũ linh). */
  readonly maxCards: number;
  /** Hand size from which every Ace counts strictly as 1 (default 4: 2-3 cards allow 1/10/11). */
  readonly aceSmallFrom: number;
  /** Payout multipliers by winning hand category (winner's special decides multiplier). */
  readonly payouts: XiDachPayouts;
  /** Whether a busted player vs busted dealer results in a push (true) or dealer win (false). */
  readonly bothBustPush: boolean;
  /**
   * Optional burn threshold ("cháy" / "quá 27"): a losing hand with total >= burnAt pays
   * `burnMultiplier` instead of normal. Set to `null` to disable.
   * NOTE: Unconfirmed house-rule option — user has not finalized burnAt / burnMultiplier yet.
   */
  readonly burnAt: number | null;
  /** Payout multiplier applied when a losing hand meets or exceeds `burnAt`. */
  readonly burnMultiplier: number;
}

export interface PartialXiDachRules
  extends Omit<Partial<XiDachRules>, 'payouts'> {
  readonly payouts?: Partial<XiDachPayouts>;
}

export const DEFAULT_XIDACH_PAYOUTS: XiDachPayouts = Object.freeze({
  xiBan: 3,
  xiDach: 2,
  nguLinh: 2,
  normal: 1,
});

export const DEFAULT_XIDACH_RULES: XiDachRules = Object.freeze({
  dealerMode: 'rotate',
  roundsPerDealer: 3,
  playerMin: 17,
  dealerMin: 16,
  maxCards: 5,
  aceSmallFrom: 4,
  payouts: DEFAULT_XIDACH_PAYOUTS,
  bothBustPush: true,
  burnAt: 28,
  burnMultiplier: 2,
});

export type HandCategory = 'xi-ban' | 'xi-dach' | 'ngu-linh' | 'normal' | 'bust';

export interface HandEvaluation {
  readonly category: HandCategory;
  readonly total: number;
  readonly cardCount: number;
  readonly isBust: boolean;
  readonly isBurned: boolean;
  /** True when at least one Ace is currently valued at 10 or 11. */
  readonly isSoft: boolean;
}

export type SettleOutcome = 'player-win' | 'dealer-win' | 'push';

export type SettleReason =
  | 'player-xi-ban'
  | 'dealer-xi-ban'
  | 'both-xi-ban'
  | 'player-xi-dach'
  | 'dealer-xi-dach'
  | 'both-xi-dach'
  | 'player-ngu-linh'
  | 'dealer-ngu-linh'
  | 'both-ngu-linh-lower'
  | 'both-ngu-linh-tie'
  | 'player-higher-points'
  | 'dealer-higher-points'
  | 'equal-points'
  | 'dealer-bust'
  | 'dealer-burned'
  | 'player-bust'
  | 'player-burned'
  | 'both-bust-push'
  | 'both-bust-dealer-win';

export interface SeatSettlement {
  readonly outcome: SettleOutcome;
  readonly reason: SettleReason;
  readonly bet: number;
  readonly multiplier: number;
  /** Gross chips owed from loser to winner before stack cap (0 on push). */
  readonly owed: number;
  /** Actual integer chips transferred after capping at payer's available stack. */
  readonly amount: number;
  /** Unpaid remainder (`owed - amount`) when the payer's stack cannot cover `owed`. */
  readonly shortfall: number;
  /** Net stack change for this player seat (`+amount`, `-amount`, or `0`). */
  readonly playerDelta: number;
  /** Net stack change for the dealer seat (`-playerDelta`). */
  readonly dealerDelta: number;
}

export interface SeatConfig {
  readonly seatId: SeatId;
  /** Non-negative integer chip stack at the start of the round. */
  readonly stack: number;
  /** Non-negative integer wager against the dealer (0 for dealer). */
  readonly bet: number;
}

export interface RoundConfig {
  readonly seats: readonly SeatConfig[];
  readonly dealerSeatId: SeatId;
  readonly rules?: PartialXiDachRules;
  /**
   * Optional 52-card deck permutation for deterministic tests.
   * Deal order: round-robin 1 card per seat (players clockwise after dealer, then dealer),
   * repeated for 2 cards each; subsequent cards are drawn in order starting at index `2 * seats.length`.
   */
  readonly deckOverride?: readonly Card[];
}

export type RoundPhase = 'player-turn' | 'dealer-turn' | 'finished';

/** Internal per-seat turn state (contains private bust info; redacted in `PublicView`). */
export type SeatTurnState =
  | 'waiting'
  | 'acting'
  | 'stood'
  | 'busted'
  | 'five-card'
  | 'settled';

export interface RoundSeatState {
  readonly seatId: SeatId;
  readonly stack: number;
  readonly bet: number;
  readonly cards: readonly Card[];
  readonly turnState: SeatTurnState;
  readonly revealed: boolean;
  readonly settlement: SeatSettlement | null;
}

export type XiDachAction =
  | { readonly type: 'hit' }
  | { readonly type: 'stand' }
  | { readonly type: 'check'; readonly targetSeatIds: readonly SeatId[] }
  | { readonly type: 'checkAll' };

export interface CardDelivery {
  readonly seatId: SeatId;
  readonly card: Card;
}

export type XiDachEvent =
  | {
      readonly type: 'shuffle';
      readonly seed: string;
      readonly deckSize: number;
    }
  | {
      readonly type: 'dealerChange';
      readonly previousDealerSeatId: SeatId | null;
      readonly dealerSeatId: SeatId;
      readonly roundsRemaining: number;
    }
  | {
      readonly type: 'deal';
      readonly deliveries: readonly CardDelivery[];
    }
  | {
      readonly type: 'revealSpecial';
      readonly seatId: SeatId;
      readonly category: 'xi-ban' | 'xi-dach';
      readonly cards: readonly Card[];
      readonly evaluation: HandEvaluation;
    }
  | {
      readonly type: 'turn';
      readonly seatId: SeatId;
      readonly role: 'player' | 'dealer';
    }
  | {
      readonly type: 'hit';
      readonly seatId: SeatId;
      readonly card: Card;
      readonly cardCount: number;
    }
  | {
      readonly type: 'stand';
      readonly seatId: SeatId;
    }
  | {
      readonly type: 'bust';
      readonly seatId: SeatId;
      readonly total: number;
      readonly burned: boolean;
    }
  | {
      readonly type: 'dealerReveal';
      readonly seatId: SeatId;
      readonly cards: readonly Card[];
      readonly evaluation: HandEvaluation;
    }
  | {
      readonly type: 'check';
      readonly dealerSeatId: SeatId;
      readonly targetSeatIds: readonly SeatId[];
    }
  | {
      readonly type: 'settle';
      readonly seatId: SeatId;
      readonly dealerSeatId: SeatId;
      readonly outcome: SettleOutcome;
      readonly reason: SettleReason;
      readonly bet: number;
      readonly multiplier: number;
      readonly owed: number;
      readonly amount: number;
      readonly shortfall: number;
      readonly playerDelta: number;
      readonly dealerDelta: number;
      readonly playerCards: readonly Card[];
      readonly playerEvaluation: HandEvaluation;
      readonly dealerCards: readonly Card[];
      readonly dealerEvaluation: HandEvaluation;
    }
  | {
      readonly type: 'roundEnd';
    };

export interface RoundState {
  readonly seed: string;
  readonly rules: XiDachRules;
  readonly seats: readonly RoundSeatState[];
  readonly dealerSeatId: SeatId;
  readonly phase: RoundPhase;
  readonly activeSeatId: SeatId | null;
  readonly dealerRevealed: boolean;
  readonly deck: readonly Card[];
  readonly deckIndex: number;
  /** Initial events emitted during `createRound` (and all events emitted in the round). */
  readonly events: readonly XiDachEvent[];
}

export interface ApplyActionResult {
  readonly state: RoundState;
  readonly events: readonly XiDachEvent[];
}

/**
 * Redacted status visible to other seats.
 * Crucially, `'stood'`, `'busted'`, and `'five-card'` all collapse to `'done'` for
 * unsettled other seats so a busted player stays silent until settled.
 */
export type PublicSeatStatus = 'waiting' | 'acting' | 'done' | 'settled';

export interface PublicSeatView {
  readonly seatId: SeatId;
  readonly isDealer: boolean;
  readonly stack: number;
  readonly bet: number;
  readonly cardCount: number;
  readonly status: PublicSeatStatus;
  readonly revealed: boolean;
  /** Visible only if this seat is the viewer OR the seat has revealed its cards. */
  readonly cards: readonly Card[] | null;
  /** Visible only when `cards` is non-null. */
  readonly evaluation: HandEvaluation | null;
  readonly settlement: SeatSettlement | null;
}

export interface PublicView {
  readonly viewerSeatId: SeatId | null;
  readonly dealerSeatId: SeatId;
  readonly phase: RoundPhase;
  readonly activeSeatId: SeatId | null;
  readonly dealerRevealed: boolean;
  readonly remainingDeckCount: number;
  readonly seats: readonly PublicSeatView[];
  /** Non-empty only when `viewerSeatId !== null && viewerSeatId === activeSeatId`. */
  readonly legalActions: readonly XiDachAction[];
}

export type BotStyle = 'cautious' | 'balanced' | 'bold';

export interface TableSeatConfig {
  readonly seatId: SeatId;
  readonly stack: number;
}

export interface TableConfig {
  readonly seats: readonly TableSeatConfig[];
  readonly initialDealerSeatId?: SeatId;
  readonly rules?: PartialXiDachRules;
}

export interface TableSeatState {
  readonly seatId: SeatId;
  readonly stack: number;
}

export interface TableState {
  readonly seed: string;
  readonly rules: XiDachRules;
  readonly seats: readonly TableSeatState[];
  readonly dealerSeatId: SeatId;
  /** Consecutive completed rounds dealt by the current dealer (resets on rotation). */
  readonly roundsAsDealer: number;
  /** Total rounds started in this table session. */
  readonly roundNumber: number;
  readonly currentRound: RoundState | null;
}

export interface StartRoundResult {
  readonly table: TableState;
  readonly round: RoundState;
  readonly events: readonly XiDachEvent[];
}

export interface ApplyTableActionResult {
  readonly table: TableState;
  readonly events: readonly XiDachEvent[];
}
