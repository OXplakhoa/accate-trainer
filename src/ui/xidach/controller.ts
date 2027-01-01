import { createRng, type Rng } from '../../engine';
import {
  applyTableAction,
  createTable,
  decide,
  DEFAULT_XIDACH_RULES,
  evaluateHand,
  formatHandEvaluationVi,
  type HandEvaluation,
  publicView,
  startNextRound,
  type PublicView,
  type SeatId,
  type SeatSettlement,
  type TableSeatConfig,
  type TableState,
  type XiDachAction,
  type XiDachEvent,
  type XiDachRules,
} from '../../xidach';
import { computeHeroAdvice, evaluateDecisionFeedback } from './adviceHelper';
import { buildForcedDeck, chooseBotBets, clampHeroBet } from './deckBuilder';
import {
  DEFAULT_HERO_BET,
  DEFAULT_STACK,
  DEFAULT_XIDACH_SETTINGS,
  HERO_SEAT_ID,
  seatNameVi,
  XIDACH_RIVAL_POOL,
  type ControllerPhase,
  type DecisionFeedback,
  type DisplayedSeat,
  type ForcedHandKind,
  type HeroAdviceSnapshot,
  type PlaybackStep,
  type RoundSummary,
  type XidachDisplayState,
  type XidachSettings,
} from './types';

function rulesFromSettings(settings: XidachSettings): XiDachRules {
  return Object.freeze({
    ...DEFAULT_XIDACH_RULES,
    dealerMode: settings.dealerMode,
    roundsPerDealer: settings.roundsPerDealer,
    payouts: Object.freeze({
      ...DEFAULT_XIDACH_RULES.payouts,
      xiBan: settings.xiBanMultiplier,
      xiDach: settings.xiDachMultiplier,
    }),
  });
}

function buildSeatIds(seatCount: number): readonly SeatId[] {
  const clamped = Math.max(2, Math.min(10, Math.floor(seatCount)));
  return [HERO_SEAT_ID, ...XIDACH_RIVAL_POOL.slice(0, clamped - 1)];
}

function makeIdleSeats(
  table: TableState,
  dealerSeatId: SeatId,
): DisplayedSeat[] {
  return table.seats.map((seat) => ({
    seatId: seat.seatId,
    name: seatNameVi(seat.seatId),
    isHero: seat.seatId === HERO_SEAT_ID,
    isDealer: seat.seatId === dealerSeatId,
    stack: seat.stack,
    bet: 0,
    cardCount: 0,
    cards: null,
    evaluation: null,
    revealed: false,
    status: 'waiting',
    settlement: null,
    badge: '',
    badgeTone: '',
  }));
}

function formatSettleBadge(seatId: SeatId, settlement: SeatSettlement): {
  readonly badge: string;
  readonly badgeTone: DisplayedSeat['badgeTone'];
} {
  const name = seatNameVi(seatId);
  if (settlement.outcome === 'player-win') {
    return { badge: `${name} thắng ${settlement.amount}`, badgeTone: 'win' };
  }
  if (settlement.outcome === 'dealer-win') {
    return { badge: `${name} thua ${settlement.amount}`, badgeTone: 'lose' };
  }
  return { badge: `${name} hòa`, badgeTone: 'push' };
}

function buildRoundSummary(
  seats: readonly DisplayedSeat[],
  dealerSeatId: SeatId,
  /** The dealer's hand when the hero was checked; the dealer may draw again after that. */
  dealerAtCheck: HandEvaluation | null,
): RoundSummary {
  const hero = seats.find((s) => s.isHero);
  const dealer = seats.find((s) => s.seatId === dealerSeatId);
  if (!hero) {
    return { headline: 'Hết ván', detail: '', tone: 'push' };
  }

  if (hero.isDealer) {
    let net = 0;
    let wins = 0;
    let losses = 0;
    let pushes = 0;
    for (const seat of seats) {
      if (seat.isDealer || !seat.settlement) continue;
      net += seat.settlement.dealerDelta;
      if (seat.settlement.outcome === 'dealer-win') wins += 1;
      else if (seat.settlement.outcome === 'player-win') losses += 1;
      else pushes += 1;
    }
    const headline =
      net > 0 ? `Bạn ăn ${net}` : net < 0 ? `Bạn thua ${Math.abs(net)}` : 'Hòa tiền';
    const parts: string[] = [];
    if (wins > 0) parts.push(`${wins} thắng`);
    if (losses > 0) parts.push(`${losses} thua`);
    if (pushes > 0) parts.push(`${pushes} hòa`);
    const handText = hero.evaluation ? formatHandEvaluationVi(hero.evaluation) : '';
    const detail = [handText, parts.join(' · ')].filter(Boolean).join(' · ');
    return {
      headline,
      detail,
      tone: net > 0 ? 'win' : net < 0 ? 'lose' : 'push',
    };
  }

  const s = hero.settlement;
  if (!s) {
    return { headline: 'Hết ván', detail: '', tone: 'push' };
  }
  const headline =
    s.outcome === 'player-win'
      ? `Bạn thắng ${s.amount}`
      : s.outcome === 'dealer-win'
        ? `Bạn thua ${s.amount}`
        : 'Hòa';
  const heroEval = hero.evaluation ? formatHandEvaluationVi(hero.evaluation) : '';
  const finalHand = dealer?.evaluation ? formatHandEvaluationVi(dealer.evaluation) : '';
  const checkedHand = dealerAtCheck ? formatHandEvaluationVi(dealerAtCheck) : finalHand;
  const dealerEval = checkedHand
    ? `Cái ${checkedHand}${checkedHand === finalHand ? '' : ' lúc xét'}`
    : '';
  const detail = [heroEval, dealerEval].filter(Boolean).join(' · ');
  return {
    headline,
    detail,
    tone: s.outcome === 'player-win' ? 'win' : s.outcome === 'dealer-win' ? 'lose' : 'push',
  };
}

/**
 * Translates engine `XiDachEvent`s into ordered visual `PlaybackStep`s strictly preserving
 * hidden-information rules:
 * - Hidden rival cards are stripped (`card: null`).
 * - Hidden rival `bust` events collapse to the exact same `seat-done` step as `stand`,
 *   so no label, pose, sound, or plate can ever leak that an unchecked player busted.
 */
export function translateEventsToSteps(
  events: readonly XiDachEvent[],
  dealerSeatId: SeatId,
  initialDealerRevealed: boolean,
): PlaybackStep[] {
  const steps: PlaybackStep[] = [];
  let dealerRevealed = initialDealerRevealed;
  const dealCounts = new Map<SeatId, number>();

  for (const event of events) {
    switch (event.type) {
      case 'shuffle':
        break;
      case 'deal':
        for (const delivery of event.deliveries) {
          const idx = dealCounts.get(delivery.seatId) ?? 0;
          dealCounts.set(delivery.seatId, idx + 1);
          steps.push({
            kind: 'deal-card',
            seatId: delivery.seatId,
            card: delivery.seatId === HERO_SEAT_ID ? delivery.card : null,
            cardIndex: idx,
          });
        }
        break;
      case 'revealSpecial':
        if (event.seatId === dealerSeatId) dealerRevealed = true;
        steps.push({
          kind: 'reveal-special',
          seatId: event.seatId,
          category: event.category,
          cards: event.cards,
          evaluation: event.evaluation,
        });
        break;
      case 'turn':
        steps.push({
          kind: 'turn',
          seatId: event.seatId,
          role: event.role,
        });
        break;
      case 'hit': {
        const visible =
          event.seatId === HERO_SEAT_ID ||
          (event.seatId === dealerSeatId && dealerRevealed);
        steps.push({
          kind: 'hit',
          seatId: event.seatId,
          card: visible ? event.card : null,
          cardCount: event.cardCount,
        });
        // The fifth card ends the turn, bust or not. The same pause for both, or the timing tells the table.
        if (event.seatId !== dealerSeatId && event.cardCount >= DEFAULT_XIDACH_RULES.maxCards) {
          steps.push({ kind: 'seat-done', seatId: event.seatId });
        }
        break;
      }
      case 'stand':
        steps.push({ kind: 'seat-done', seatId: event.seatId });
        break;
      case 'bust':
        // Non-dealer busts must stay indistinguishable from stand for unsettled players.
        // Dealer busts are immediately followed by dealerReveal + settle.
        if (event.seatId !== dealerSeatId && steps[steps.length - 1]?.kind !== 'seat-done') {
          steps.push({ kind: 'seat-done', seatId: event.seatId });
        }
        break;
      case 'dealerReveal':
        dealerRevealed = true;
        steps.push({
          kind: 'dealer-reveal',
          seatId: event.seatId,
          cards: event.cards,
          evaluation: event.evaluation,
        });
        break;
      case 'check':
        steps.push({
          kind: 'check',
          dealerSeatId: event.dealerSeatId,
          targetSeatIds: event.targetSeatIds,
        });
        break;
      case 'settle':
        steps.push({
          kind: 'settle',
          seatId: event.seatId,
          dealerSeatId: event.dealerSeatId,
          settlement: {
            outcome: event.outcome,
            reason: event.reason,
            bet: event.bet,
            multiplier: event.multiplier,
            owed: event.owed,
            amount: event.amount,
            shortfall: event.shortfall,
            playerDelta: event.playerDelta,
            dealerDelta: event.dealerDelta,
          },
          playerCards: event.playerCards,
          playerEvaluation: event.playerEvaluation,
          dealerCards: dealerRevealed ? event.dealerCards : null,
          dealerEvaluation: dealerRevealed ? event.dealerEvaluation : null,
        });
        break;
      case 'roundEnd':
        steps.push({ kind: 'round-end' });
        break;
      case 'dealerChange':
        steps.push({
          kind: 'dealer-change',
          dealerSeatId: event.dealerSeatId,
          roundsRemaining: event.roundsRemaining,
        });
        break;
    }
  }

  return steps;
}

export interface XidachController {
  getState(): XidachDisplayState;
  getHeroPublicView(): PublicView | null;
  hasPendingSteps(): boolean;
  peekNextStep(): PlaybackStep | null;
  /** Pops and applies the next queued playback step, returning it so the 3D scene can animate it. */
  consumeNextStep(): PlaybackStep | null;
  /** Drains all remaining queued playback steps immediately (useful for reduced motion / tests). */
  drainAllSteps(): readonly PlaybackStep[];
  setHeroBet(amount: number): void;
  startRound(): void;
  performHeroAction(action: XiDachAction): void;
  stepBotTurn(): XiDachAction | null;
  prepareNextRound(): { readonly reboughtSeatIds: readonly SeatId[] };
  updateSettings(patch: Partial<XidachSettings>): void;
  clearFeedback(): void;
}

/**
 * Pure, deterministic state machine driving a Xì dách table session.
 * All bot decisions use `decide(publicView(round, botId), ...)`, and display state
 * never exposes hidden cards or unrevealed bust status.
 */
export function createXidachController(options: {
  readonly seed?: string;
  readonly settings?: Partial<XidachSettings>;
  readonly initialDealerSeatId?: SeatId;
} = {}): XidachController {
  const baseSeed = options.seed ?? 'xidach-1';
  const rootRng = createRng(baseSeed);
  let decisionCount = 0;
  let feedbackSeq = 0;

  let appliedSettings: XidachSettings = Object.freeze({
    ...DEFAULT_XIDACH_SETTINGS,
    ...options.settings,
  });
  let pendingSettings: XidachSettings = appliedSettings;

  const initialSeatIds = buildSeatIds(appliedSettings.seatCount);
  const initialDealer =
    options.initialDealerSeatId && initialSeatIds.includes(options.initialDealerSeatId)
      ? options.initialDealerSeatId
      : (initialSeatIds[1] ?? HERO_SEAT_ID);

  let table: TableState = createTable(
    {
      seats: initialSeatIds.map((seatId) => ({ seatId, stack: DEFAULT_STACK })),
      initialDealerSeatId: initialDealer,
      rules: rulesFromSettings(appliedSettings),
    },
    rootRng.fork('table').seed,
  );

  let phase: ControllerPhase = 'betting';
  let roundDealerSeatId: SeatId = table.dealerSeatId;
  let roundDealerIndex = 1;
  let dealerRevealed = false;
  let activeSeatId: SeatId | null = null;
  let remainingDeckCount = 52;
  let displayedSeats: DisplayedSeat[] = makeIdleSeats(table, roundDealerSeatId);
  let lastHeroBet = DEFAULT_HERO_BET;
  let queue: PlaybackStep[] = [];
  let cachedAdviceKey = '';
  let cachedAdvice: HeroAdviceSnapshot | null = null;
  let feedback: DecisionFeedback | null = null;
  let summary: RoundSummary | null = null;
  let dealerAtHeroCheck: HandEvaluation | null = null;
  let rebuyNotice: string | null = null;

  const forkRng = (label: string): Rng => rootRng.fork(`${label}:${++decisionCount}`);

  const currentHeroPublicView = (): PublicView | null => {
    if (!table.currentRound) return null;
    return publicView(table.currentRound, HERO_SEAT_ID);
  };

  const syncAdviceIfNeeded = (): void => {
    if (phase !== 'playing' || queue.length > 0 || activeSeatId !== HERO_SEAT_ID) {
      cachedAdviceKey = '';
      cachedAdvice = null;
      return;
    }
    const view = currentHeroPublicView();
    if (!view || view.activeSeatId !== HERO_SEAT_ID) {
      cachedAdviceKey = '';
      cachedAdvice = null;
      return;
    }
    const hero = view.seats.find((s) => s.seatId === HERO_SEAT_ID);
    const unsettledSig = view.seats
      .filter((s) => !s.isDealer && s.status !== 'settled')
      .map((s) => `${s.seatId}:${s.cardCount}`)
      .join(',');
    const key = `${table.roundNumber}:${hero?.cards?.length ?? 0}:${view.dealerRevealed ? 1 : 0}:${unsettledSig}`;
    if (key === cachedAdviceKey) return;
    cachedAdviceKey = key;
    cachedAdvice = computeHeroAdvice(view, table.rules);
  };

  const rebuildTableForPendingSettings = (
    topUpZeroStacks: boolean,
  ): readonly SeatId[] => {
    const prevStacks = new Map<SeatId, number>(
      table.seats.map((s) => [s.seatId, s.stack]),
    );
    const nextSeatIds = buildSeatIds(pendingSettings.seatCount);
    const rebought: SeatId[] = [];
    const nextSeats: TableSeatConfig[] = nextSeatIds.map((seatId) => {
      const old = prevStacks.get(seatId);
      if (old === undefined) {
        return { seatId, stack: DEFAULT_STACK };
      }
      if (topUpZeroStacks && old <= 0) {
        rebought.push(seatId);
        return { seatId, stack: DEFAULT_STACK };
      }
      return { seatId, stack: old };
    });

    const forceHeroDealer =
      pendingSettings.forcedHand === 'dealer-16' ||
      pendingSettings.forcedHand === 'dealer-18';
    const nextDealer: SeatId = forceHeroDealer
      ? HERO_SEAT_ID
      : nextSeatIds.includes(table.dealerSeatId)
        ? table.dealerSeatId
        : nextSeatIds[0]!;

    const keptDealer = nextDealer === table.dealerSeatId && !forceHeroDealer;
    const nextRoundsAsDealer = keptDealer
      ? Math.min(table.roundsAsDealer, Math.max(0, pendingSettings.roundsPerDealer - 1))
      : 0;

    const nextRules = rulesFromSettings(pendingSettings);
    const freshTable = createTable(
      {
        seats: nextSeats,
        initialDealerSeatId: nextDealer,
        rules: nextRules,
      },
      forkRng('rebuild').seed,
    );
    table = Object.freeze({
      ...freshTable,
      roundsAsDealer: nextRoundsAsDealer,
      roundNumber: table.roundNumber,
    });
    appliedSettings = pendingSettings;
    roundDealerSeatId = table.dealerSeatId;
    roundDealerIndex = table.roundsAsDealer + 1;
    displayedSeats = makeIdleSeats(table, roundDealerSeatId);
    const heroStack = table.seats.find((s) => s.seatId === HERO_SEAT_ID)?.stack ?? 0;
    lastHeroBet = clampHeroBet(lastHeroBet, heroStack);
    return rebought;
  };

  const applyStep = (step: PlaybackStep): void => {
    switch (step.kind) {
      case 'deal-card': {
        remainingDeckCount = Math.max(0, remainingDeckCount - 1);
        displayedSeats = displayedSeats.map((seat) => {
          if (seat.seatId !== step.seatId) return seat;
          const nextCards = step.card ? [...(seat.cards ?? []), step.card] : seat.cards;
          const nextEval = nextCards ? evaluateHand(nextCards, table.rules) : seat.evaluation;
          return {
            ...seat,
            cardCount: seat.cardCount + 1,
            cards: nextCards,
            evaluation: nextEval,
          };
        });
        break;
      }
      case 'reveal-special': {
        const label = step.category === 'xi-ban' ? 'Xì bàn' : 'Xì dách';
        displayedSeats = displayedSeats.map((seat) =>
          seat.seatId === step.seatId
            ? {
                ...seat,
                revealed: true,
                cards: step.cards,
                evaluation: step.evaluation,
                badge: label,
                badgeTone: 'special',
              }
            : seat,
        );
        break;
      }
      case 'turn': {
        activeSeatId = step.seatId;
        displayedSeats = displayedSeats.map((seat) => {
          if (seat.seatId === step.seatId) {
            return { ...seat, status: 'acting' };
          }
          if (seat.status === 'acting') {
            return { ...seat, status: 'done' };
          }
          return seat;
        });
        break;
      }
      case 'hit': {
        remainingDeckCount = Math.max(0, remainingDeckCount - 1);
        displayedSeats = displayedSeats.map((seat) => {
          if (seat.seatId !== step.seatId) return seat;
          const nextCards = step.card ? [...(seat.cards ?? []), step.card] : seat.cards;
          const nextEval = nextCards ? evaluateHand(nextCards, table.rules) : seat.evaluation;
          return {
            ...seat,
            cardCount: step.cardCount,
            cards: nextCards,
            evaluation: nextEval,
          };
        });
        break;
      }
      case 'seat-done': {
        displayedSeats = displayedSeats.map((seat) =>
          seat.seatId === step.seatId && seat.status !== 'settled'
            ? { ...seat, status: 'done' }
            : seat,
        );
        break;
      }
      case 'dealer-reveal': {
        dealerRevealed = true;
        displayedSeats = displayedSeats.map((seat) =>
          seat.seatId === step.seatId
            ? {
                ...seat,
                revealed: true,
                cards: step.cards,
                evaluation: step.evaluation,
              }
            : seat,
        );
        break;
      }
      case 'check':
        break;
      case 'settle': {
        const badgeInfo = formatSettleBadge(step.seatId, step.settlement);
        if (step.seatId === 'hero') dealerAtHeroCheck = step.dealerEvaluation;
        displayedSeats = displayedSeats.map((seat) => {
          if (seat.seatId === step.seatId) {
            return {
              ...seat,
              stack: seat.stack + step.settlement.playerDelta,
              bet: 0,
              revealed: true,
              cards: step.playerCards,
              evaluation: step.playerEvaluation,
              status: 'settled',
              settlement: step.settlement,
              badge: badgeInfo.badge,
              badgeTone: badgeInfo.badgeTone,
            };
          }
          if (seat.seatId === step.dealerSeatId) {
            return {
              ...seat,
              stack: seat.stack + step.settlement.dealerDelta,
              ...(step.dealerCards && {
                revealed: true,
                cards: step.dealerCards,
                evaluation: step.dealerEvaluation,
              }),
            };
          }
          return seat;
        });
        break;
      }
      case 'round-end': {
        phase = 'round-end';
        activeSeatId = null;
        summary = buildRoundSummary(displayedSeats, roundDealerSeatId, dealerAtHeroCheck);
        break;
      }
      case 'dealer-change':
        // Next dealer takes effect when entering 'betting' via prepareNextRound().
        break;
    }
    syncAdviceIfNeeded();
  };

  return {
    getState(): XidachDisplayState {
      syncAdviceIfNeeded();
      const view = currentHeroPublicView();
      const canHeroAct =
        phase === 'playing' &&
        queue.length === 0 &&
        activeSeatId === HERO_SEAT_ID &&
        view !== null &&
        view.activeSeatId === HERO_SEAT_ID;
      const legal = canHeroAct && view ? view.legalActions : [];
      const checkableSeatIds: SeatId[] = [];
      if (canHeroAct) {
        for (const a of legal) {
          if (a.type === 'check' && a.targetSeatIds.length === 1) {
            checkableSeatIds.push(a.targetSeatIds[0]!);
          }
        }
      }

      const heroSeat = displayedSeats.find((s) => s.isHero);
      const heroBet =
        roundDealerSeatId === HERO_SEAT_ID
          ? 0
          : clampHeroBet(lastHeroBet, heroSeat?.stack ?? 0);

      return {
        phase,
        roundNumber: table.roundNumber,
        dealerSeatId: roundDealerSeatId,
        dealerRoundIndex: roundDealerIndex,
        roundsPerDealer: table.rules.roundsPerDealer,
        dealerMode: table.rules.dealerMode,
        dealerRevealed,
        activeSeatId,
        remainingDeckCount,
        seats: displayedSeats,
        heroBet,
        legalActions: legal,
        canHeroAct,
        checkableSeatIds,
        advice: cachedAdvice,
        feedback,
        summary,
        rebuyNotice,
        rules: table.rules,
        pendingSettings,
        appliedSettings,
      };
    },

    getHeroPublicView: currentHeroPublicView,

    hasPendingSteps(): boolean {
      return queue.length > 0;
    },

    peekNextStep(): PlaybackStep | null {
      return queue[0] ?? null;
    },

    consumeNextStep(): PlaybackStep | null {
      const next = queue.shift() ?? null;
      if (next) {
        applyStep(next);
      }
      return next;
    },

    drainAllSteps(): readonly PlaybackStep[] {
      const drained: PlaybackStep[] = [];
      while (queue.length > 0) {
        const next = queue.shift()!;
        applyStep(next);
        drained.push(next);
      }
      return drained;
    },

    setHeroBet(amount: number): void {
      if (phase !== 'betting') return;
      const heroStack =
        table.seats.find((s) => s.seatId === HERO_SEAT_ID)?.stack ?? 0;
      lastHeroBet = clampHeroBet(amount, heroStack);
    },

    startRound(): void {
      if (phase !== 'betting') return;

      // Apply any pending rule/seat/forced-dealer updates before dealing this round.
      const forcedKind: ForcedHandKind = pendingSettings.forcedHand;
      const needsRebuild =
        pendingSettings.seatCount !== appliedSettings.seatCount ||
        pendingSettings.dealerMode !== appliedSettings.dealerMode ||
        pendingSettings.roundsPerDealer !== appliedSettings.roundsPerDealer ||
        pendingSettings.xiBanMultiplier !== appliedSettings.xiBanMultiplier ||
        pendingSettings.xiDachMultiplier !== appliedSettings.xiDachMultiplier ||
        ((forcedKind === 'dealer-16' || forcedKind === 'dealer-18') &&
          table.dealerSeatId !== HERO_SEAT_ID);

      if (needsRebuild) {
        rebuildTableForPendingSettings(false);
      }

      roundDealerSeatId = table.dealerSeatId;
      roundDealerIndex = table.roundsAsDealer + 1;
      dealerRevealed = false;
      activeSeatId = null;
      remainingDeckCount = 52;
      summary = null;
      dealerAtHeroCheck = null;
      feedback = null;
      rebuyNotice = null;
      cachedAdviceKey = '';
      cachedAdvice = null;

      const bets = chooseBotBets({
        seats: table.seats,
        dealerSeatId: table.dealerSeatId,
        heroBet: lastHeroBet,
        style: appliedSettings.botStyle,
        rng: forkRng('bets'),
      });

      const deckOverride = buildForcedDeck({
        kind: forcedKind,
        seats: table.seats,
        dealerSeatId: table.dealerSeatId,
        rng: forkRng('forced-deck'),
      });

      // Reset one-shot forced hand after arming this round so subsequent rounds are random.
      if (forcedKind !== 'none') {
        pendingSettings = Object.freeze({ ...pendingSettings, forcedHand: 'none' });
        appliedSettings = Object.freeze({ ...appliedSettings, forcedHand: 'none' });
      }

      // Initialize visible pre-deal seats with chosen bets before card-by-card deal steps run.
      displayedSeats = table.seats.map((seat) => ({
        seatId: seat.seatId,
        name: seatNameVi(seat.seatId),
        isHero: seat.seatId === HERO_SEAT_ID,
        isDealer: seat.seatId === roundDealerSeatId,
        stack: seat.stack,
        bet: bets[seat.seatId] ?? 0,
        cardCount: 0,
        cards: null,
        evaluation: null,
        revealed: false,
        status: 'waiting',
        settlement: null,
        badge: '',
        badgeTone: '',
      }));

      const started = startNextRound(table, bets, { deckOverride });
      table = started.table;
      phase = 'playing';
      queue = translateEventsToSteps(started.events, roundDealerSeatId, false);
      syncAdviceIfNeeded();
    },

    performHeroAction(action: XiDachAction): void {
      if (phase !== 'playing' || queue.length > 0 || activeSeatId !== HERO_SEAT_ID) {
        return;
      }
      syncAdviceIfNeeded();
      const evaluated = evaluateDecisionFeedback(cachedAdvice, action);
      if (evaluated) {
        feedback = { ...evaluated, id: ++feedbackSeq };
      }

      const wasDealerRevealed = dealerRevealed;
      const result = applyTableAction(table, action);
      table = result.table;
      queue = translateEventsToSteps(result.events, roundDealerSeatId, wasDealerRevealed);
      cachedAdviceKey = '';
      cachedAdvice = null;
    },

    stepBotTurn(): XiDachAction | null {
      if (
        phase !== 'playing' ||
        queue.length > 0 ||
        !table.currentRound ||
        table.currentRound.phase === 'finished' ||
        activeSeatId === null ||
        activeSeatId === HERO_SEAT_ID
      ) {
        return null;
      }

      const botId = activeSeatId;
      const botView = publicView(table.currentRound, botId);
      const action = decide(botView, table.rules, forkRng(`bot:${botId}`), appliedSettings.botStyle);
      const wasDealerRevealed = dealerRevealed;
      const result = applyTableAction(table, action);
      table = result.table;
      queue = translateEventsToSteps(result.events, roundDealerSeatId, wasDealerRevealed);
      return action;
    },

    prepareNextRound(): { readonly reboughtSeatIds: readonly SeatId[] } {
      if (phase !== 'round-end') {
        return { reboughtSeatIds: [] };
      }
      const rebought = rebuildTableForPendingSettings(true);
      phase = 'betting';
      dealerRevealed = false;
      activeSeatId = null;
      remainingDeckCount = 52;
      queue = [];
      summary = null;
      dealerAtHeroCheck = null;
      feedback = null;
      cachedAdviceKey = '';
      cachedAdvice = null;
      rebuyNotice =
        rebought.length > 0
          ? `${rebought.map(seatNameVi).join(', ')} hết chip · đã nạp lại ${DEFAULT_STACK}`
          : null;
      return { reboughtSeatIds: rebought };
    },

    updateSettings(patch: Partial<XidachSettings>): void {
      const next: XidachSettings = Object.freeze({
        ...pendingSettings,
        ...patch,
        seatCount: Math.max(
          2,
          Math.min(10, Math.floor(patch.seatCount ?? pendingSettings.seatCount)),
        ),
        roundsPerDealer: Math.max(
          1,
          Math.min(10, Math.floor(patch.roundsPerDealer ?? pendingSettings.roundsPerDealer)),
        ),
        xiBanMultiplier: Math.max(
          1,
          Math.min(5, Math.floor(patch.xiBanMultiplier ?? pendingSettings.xiBanMultiplier)),
        ),
        xiDachMultiplier: Math.max(
          1,
          Math.min(5, Math.floor(patch.xiDachMultiplier ?? pendingSettings.xiDachMultiplier)),
        ),
        animSpeed: Math.max(0.25, Math.min(4, patch.animSpeed ?? pendingSettings.animSpeed)),
      });
      pendingSettings = next;

      // Immediate non-rule preferences update right away; rule/seat changes wait for next round
      // unless we are already between rounds in 'betting'.
      appliedSettings = Object.freeze({
        ...appliedSettings,
        botStyle: next.botStyle,
        animSpeed: next.animSpeed,
      });

      if (phase === 'betting') {
        rebuildTableForPendingSettings(false);
      }
    },

    clearFeedback(): void {
      feedback = null;
    },
  };
}
