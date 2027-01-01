import type { Card, RivalId } from '../../engine';
import type {
  BotStyle,
  Chances,
  DealerMode,
  DealerTargetAdvice,
  HandEvaluation,
  PublicSeatStatus,
  SeatId,
  SeatSettlement,
  XiDachAction,
  XiDachRules,
} from '../../xidach';

export const HERO_SEAT_ID: SeatId = 'hero';
export const DEFAULT_STACK = 500;
export const DEFAULT_HERO_BET = 20;
export const BET_PRESETS = [5, 10, 20, 50, 100] as const;

/** Default rival seating order clockwise from hero (supports 2..10 seats). */
export const XIDACH_RIVAL_POOL: readonly RivalId[] = [
  'ca',
  'cao',
  'nong',
  'tho',
  'soi',
  'da',
  'dien',
  'dai-gia',
  'bay',
] as const;

export const SEAT_NAMES_VI: Readonly<Record<string, string>> = Object.freeze({
  hero: 'Bạn',
  da: 'Đá',
  ca: 'Cá',
  cao: 'Cáo',
  soi: 'Sói',
  dien: 'Điên',
  'dai-gia': 'Đại gia',
  tho: 'Thỏ',
  bay: 'Bẫy',
  nong: 'Nóng',
});

export function seatNameVi(seatId: string): string {
  return SEAT_NAMES_VI[seatId] ?? seatId;
}

export type ForcedHandKind =
  | 'none'
  | 'xi-ban'
  | 'xi-dach'
  | 'ngu-linh'
  | 'dealer-16'
  | 'dealer-18';

export interface XidachSettings {
  readonly seatCount: number;
  readonly dealerMode: DealerMode;
  readonly roundsPerDealer: number;
  readonly xiBanMultiplier: number;
  readonly xiDachMultiplier: number;
  readonly botStyle: BotStyle;
  readonly animSpeed: number;
  readonly forcedHand: ForcedHandKind;
}

export const DEFAULT_XIDACH_SETTINGS: XidachSettings = Object.freeze({
  seatCount: 6,
  dealerMode: 'rotate',
  roundsPerDealer: 3,
  xiBanMultiplier: 3,
  xiDachMultiplier: 2,
  botStyle: 'balanced',
  animSpeed: 1,
  forcedHand: 'none',
});

export type ControllerPhase = 'betting' | 'playing' | 'round-end';

export interface DisplayedSeat {
  readonly seatId: SeatId;
  readonly name: string;
  readonly isHero: boolean;
  readonly isDealer: boolean;
  readonly stack: number;
  readonly bet: number;
  readonly cardCount: number;
  /** Visible only for hero or once publicly revealed. Never holds hidden rival cards. */
  readonly cards: readonly Card[] | null;
  readonly evaluation: HandEvaluation | null;
  readonly revealed: boolean;
  /** Redacted public status; hidden rival busts collapse to 'done'. */
  readonly status: PublicSeatStatus;
  readonly settlement: SeatSettlement | null;
  /** Short Vietnamese status/result badge shown on the seat plate. */
  readonly badge: string;
  readonly badgeTone: '' | 'win' | 'lose' | 'push' | 'special' | 'active';
}

export interface PlayerAdviceSnapshot {
  readonly role: 'player';
  readonly stand: Chances | null;
  readonly hit: Chances | null;
  readonly bustProbability: number;
  readonly best: 'stand' | 'hit';
}

export interface DealerAdviceSnapshot {
  readonly role: 'dealer';
  readonly targets: readonly DealerTargetAdvice[];
  readonly checkAllChips: number | null;
  readonly hitChips: number | null;
  readonly checkFirst: readonly SeatId[];
  readonly bustProbability: number;
}

export type HeroAdviceSnapshot = PlayerAdviceSnapshot | DealerAdviceSnapshot;

export interface DecisionFeedback {
  readonly good: boolean;
  readonly text: string;
  readonly id: number;
}

export interface RoundSummary {
  readonly headline: string;
  readonly detail: string;
  readonly tone: 'win' | 'lose' | 'push';
}

/** Discrete playback steps queued from engine events, played one by one in order. */
export type PlaybackStep =
  | { readonly kind: 'deal-card'; readonly seatId: SeatId; readonly card: Card | null; readonly cardIndex: number }
  | {
      readonly kind: 'reveal-special';
      readonly seatId: SeatId;
      readonly category: 'xi-ban' | 'xi-dach';
      readonly cards: readonly Card[];
      readonly evaluation: HandEvaluation;
    }
  | { readonly kind: 'turn'; readonly seatId: SeatId; readonly role: 'player' | 'dealer' }
  | { readonly kind: 'hit'; readonly seatId: SeatId; readonly card: Card | null; readonly cardCount: number }
  | { readonly kind: 'seat-done'; readonly seatId: SeatId }
  | {
      readonly kind: 'dealer-reveal';
      readonly seatId: SeatId;
      readonly cards: readonly Card[];
      readonly evaluation: HandEvaluation;
    }
  | { readonly kind: 'check'; readonly dealerSeatId: SeatId; readonly targetSeatIds: readonly SeatId[] }
  | {
      readonly kind: 'settle';
      readonly seatId: SeatId;
      readonly dealerSeatId: SeatId;
      readonly settlement: SeatSettlement;
      readonly playerCards: readonly Card[];
      readonly playerEvaluation: HandEvaluation;
      /** Null while the dealer hand is still hidden (a natural is paid right after the deal). */
      readonly dealerCards: readonly Card[] | null;
      readonly dealerEvaluation: HandEvaluation | null;
    }
  | { readonly kind: 'round-end' }
  | {
      readonly kind: 'dealer-change';
      readonly dealerSeatId: SeatId;
      readonly roundsRemaining: number;
    };

export interface XidachDisplayState {
  readonly phase: ControllerPhase;
  readonly roundNumber: number;
  readonly dealerSeatId: SeatId;
  readonly dealerRoundIndex: number;
  readonly roundsPerDealer: number;
  readonly dealerMode: DealerMode;
  readonly dealerRevealed: boolean;
  readonly activeSeatId: SeatId | null;
  readonly remainingDeckCount: number;
  readonly seats: readonly DisplayedSeat[];
  readonly heroBet: number;
  readonly legalActions: readonly XiDachAction[];
  readonly canHeroAct: boolean;
  readonly checkableSeatIds: readonly SeatId[];
  readonly advice: HeroAdviceSnapshot | null;
  readonly feedback: DecisionFeedback | null;
  readonly summary: RoundSummary | null;
  readonly rebuyNotice: string | null;
  readonly rules: XiDachRules;
  readonly pendingSettings: XidachSettings;
  readonly appliedSettings: XidachSettings;
}
