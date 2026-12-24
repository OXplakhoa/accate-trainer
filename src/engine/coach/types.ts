import type {
  CallEvResult,
  CheckEvResult,
  ClearSpotClassification,
  FoldEvResult,
  MultiPotCallEvResult,
  PotOddsResult,
  DecisionSnapshotWithSeats,
} from '../calculator';
import type { Card } from '../cards';
import type { BettingAction, HandState, Street } from '../handTypes';
import type { RivalId, RivalSeatMetadata, NongTiltState, PublicTimelineEvent } from '../rivals';
import type { Rng } from '../rng';

export interface CoachInput {
  readonly state: HandState;
  readonly heroId: string;
  readonly seatRivalIds: Readonly<Record<string, RivalId>>;
  readonly rivalSeats: Readonly<Record<string, RivalSeatMetadata>>;
  readonly nongTiltState?: NongTiltState;
  readonly rng: Rng;
  readonly equitySamples?: number;
  readonly perRivalSamples?: number;
}

/** Serializable public information at the decision boundary. */
export interface CoachPublicInput extends Omit<CoachInput, 'state'> {
  readonly snapshot: DecisionSnapshotWithSeats;
  readonly publicTimeline: readonly PublicTimelineEvent[];
}

export interface CoachEquityEstimate {
  /** Fraction of the showdown pot won, including split-pot shares. */
  readonly equity: number;
  readonly method: 'exact' | 'monte-carlo';
  readonly samples: number;
  readonly requestedSamples: number | null;
  readonly seedLabel: string;
  /** Opponents actually included in this estimate, after any fallback. */
  readonly opponentIds: readonly string[];
  readonly fallbackPlayerId: string | null;
  readonly notesVi: readonly string[];
}

export interface CoachRivalEquity extends CoachEquityEstimate {
  readonly playerId: string;
  readonly rivalId: RivalId;
  readonly rangeSummaryVi: string;
}

export interface CoachPotEquity {
  readonly potId: string;
  readonly labelVi: string;
  readonly potBeforeCall: number;
  readonly heroAddedAmount: number;
  readonly heroEligible: boolean;
  readonly eligibleOpponentIds: readonly string[];
  readonly estimate: CoachEquityEstimate | null;
}

export interface CoachEquity {
  readonly overall: CoachEquityEstimate;
  readonly perRival: readonly CoachRivalEquity[];
  readonly pots: readonly CoachPotEquity[];
  /** Pot-size-weighted equity for EV and the clear-spot metric. */
  readonly effectiveEquity: number;
}

export interface CoachEquityProgress {
  readonly done: boolean;
  /** Completed samples. Can finish below target if the attempt budget runs out. */
  readonly samplesDone: number;
  readonly samplesTotal: number;
}

export interface CoachEquityJob {
  step(maxSamples: number): CoachEquityProgress;
  /** Available after a step returns done. */
  result(): CoachEquity;
}

export interface CoachReportJob {
  step(maxSamples: number): CoachEquityProgress;
  /** Builds and returns the report after equity has finished. */
  result(): CoachReport;
}

export interface CoachOuts {
  /** Outs to count: `cards.length`. */
  readonly count: number;
  readonly cards: readonly Card[];
  /** Subset of `cards` that beats the whole assumed range. */
  readonly clean: readonly Card[];
  /** Cards that win some combos but too few to count. Disjoint from `cards`. */
  readonly dirty: readonly Card[];
  readonly chop: readonly Card[];
  readonly unseenCards: number;
  readonly labelVi: string;
  readonly assumptionsVi: readonly string[];
}

export interface CoachHitPercent {
  readonly nextCardPercent: number;
  readonly toRiverPercent: number | null;
  readonly ruleOf2Percent: number | null;
  readonly ruleOf4Percent: number | null;
  readonly ruleOf4AdjustedPercent: number | null;
}

export interface CoachReport {
  readonly heroCards: readonly [Card, Card];
  readonly board: readonly Card[];
  readonly street: Street;
  /** Full public pot currently on the table. Pot odds use the hero-eligible portion. */
  readonly potBeforeCall: number;
  readonly callAmount: number;
  readonly isCallAllIn: boolean;
  readonly potOdds: PotOddsResult | null;
  readonly potOddsReasonVi: string | null;
  readonly outs: CoachOuts | null;
  readonly outsReasonVi: string | null;
  readonly hitPercent: CoachHitPercent | null;
  readonly equity: CoachEquity;
  readonly ev: {
    readonly fold: FoldEvResult;
    readonly call: CallEvResult | MultiPotCallEvResult | null;
    readonly check: CheckEvResult | null;
  };
  readonly clearSpot: ClearSpotClassification | null;
  readonly assumptionsVi: readonly string[];
}

export interface CoachAnswers {
  readonly outs?: number;
  readonly nextCardPercent?: number;
  readonly toRiverPercent?: number;
  readonly potOddsPercent?: number;
}

export type CoachAction = BettingAction['type'] | 'all-in';
export type CoachField = keyof CoachAnswers;
export type CoachFieldStatus = 'correct' | 'close' | 'wrong' | 'skipped' | 'not-applicable';

export interface CoachFieldGrade {
  readonly status: CoachFieldStatus;
  readonly expected: number | null;
  readonly given: number | null;
  /** Given minus expected, in outs or percentage points. */
  readonly delta: number | null;
  readonly noteVi: string;
}

export interface CoachActionGrade {
  readonly action: CoachAction;
  readonly status: 'good' | 'mistake' | 'marginal' | 'not-clear';
  readonly countsTowardClearSpotMetric: boolean;
  readonly noteVi: string;
}

export interface CoachGrade {
  readonly fields: Readonly<Record<CoachField, CoachFieldGrade>>;
  readonly action: CoachActionGrade;
}

export interface CoachGradeSummary {
  readonly source: 'sandbox';
  readonly street: Street;
  readonly seedLabel: string;
  readonly fields: Readonly<Partial<Record<CoachField, CoachFieldGrade>>>;
  readonly action: CoachActionGrade;
}
