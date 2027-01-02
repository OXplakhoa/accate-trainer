import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  buildCoachGradeSummary,
  calculatePots,
  type CoachAnswers,
  type CoachReport,
  chipValue,
  DENOMINATIONS,
  emptyChips,
  getLegalActions,
  type ChipCounts,
  type Denomination,
  type HandExchangeRequest,
  type SeatState,
  type TableSeat as BoundarySeat,
  formatStreetCap,
} from '../../engine';
import { createChangeGate } from './coach/changeGate';
import { CoachPanel } from './coach/CoachPanel';
import { createGradeFlow, EMPTY_FEEDBACK, feedbackAtHeroTurnStart, type CoachFeedbackState, type GradeFlow, type HeroActionType } from './coach/gradeFlow';
import { startReviewJob } from './reviewJob';
import { startReportJob } from './coach/reportJob';
import { appendSandboxGrade } from '../drill/progressStorage';
import { createCoachWorkerPayload } from './coach/payload';
import type { ClayTableViewProps } from '../clayTable/ClayTableView';
import { toLiveSceneSnapshot } from '../liveSandbox3d/snapshot';
import { buildSandboxTableView } from './tableView';
import { ChipSvg } from './assets/ChipSvg';
import { PlayingCard } from './assets/PlayingCard';
import { resolveHeroTurnCue, SANDBOX_SEAT_PAN, SandboxAudioEngine } from './audio';
import { BoundaryPanel } from './components/BoundaryPanel';
import { ExchangeModal } from './components/ExchangeModal';
import { HandReviewModal } from './components/HandReviewModal';
import { HeroControls } from './components/HeroControls';
import { LedgerDrawer } from './components/LedgerDrawer';
import { Modal } from './components/Modal';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TableSeat } from './components/TableSeat';
import {
  applySettingsUpdate,
  cashOutPlayerAtBoundary,
  clearStagedChips,
  createSandboxSession,
  enterHandBoundary,
  exchangeAtBoundary,
  exchangeInHand,
  getAvailableHeroStackAfterStaged,
  getHeroActionValidation,
  getHeroTurnIdentity,
  getPersistedSettingsForSession,
  getSeatRivalMetadata,
  inviteRivalAtBoundary,
  isSeatCardsRevealed,
  performHeroAutoTimeout,
  performHeroOutOfTurn,
  rebuyPlayerAtBoundary,
  requestHeroLeave,
  seatHeroAtBoundary,
  settleAwaitingPayout,
  stageChip,
  startNextHand,
  stepOneBotTurn,
  toggleAudioMute,
  unstageChip,
  unstageLastChip,
} from './controller';
import {
  syncDealAnimationLifecycle,
  type DealAnimState,
  type PendingDealDescriptor,
} from './dealAnimation';
import {
  formatNumberVi,
  formatStreetLabel,
  formatTimelineEventVi,
  getPlayerName,
  tTerm,
} from './format';
import {
  loadSandboxSettings,
  mergeChangedSettings,
  sanitizeSettings,
  saveSandboxSettings,
} from './settings';
import {
  HERO_PLAYER_ID,
  type SandboxAppProps,
  type SandboxSessionState,
  type SandboxSettings,
  type CoachLevel,
} from './types';
import { LazyTable3d } from '../table3d/lazyLoader';
import './sandbox.css';

const DEAL_ANIMATION_MS = 320;

/** opening the seat panel finishes the hand's review in the background: that is not a change to it */
const REVIEW_KEYS = ['lastHandReview', 'pendingReview', 'statusNotice'] as const;
function seatsUntouched(opened: SandboxSessionState, now: SandboxSessionState): boolean {
  const skip: readonly string[] = REVIEW_KEYS;
  return [...new Set([...Object.keys(opened), ...Object.keys(now)])].every(
    (key) =>
      skip.includes(key) ||
      opened[key as keyof SandboxSessionState] === now[key as keyof SandboxSessionState],
  );
}

const LazyClayTable = lazy(() =>
  import('../clayTable/ClayTableView')
    .then((m) => ({ default: m.ClayTableView }))
    .catch(() => ({ default: FailedClayTable })),
);

function FailedClayTable({ webglFailed }: ClayTableViewProps): ReactNode {
  useEffect(() => webglFailed(), [webglFailed]);
  return null;
}

function detectSystemReducedMotion(): boolean {
  try {
    if (
      typeof globalThis !== 'undefined' &&
      typeof globalThis.window !== 'undefined' &&
      typeof globalThis.window.matchMedia === 'function'
    ) {
      return globalThis.window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  } catch {
    // Ignore in non-browser environments
  }
  return false;
}

export function SandboxApp({
  initialSeed,
  initialSettings,
  onPracticeSpot,
  mode = 'sandbox',
  timerSlot,
  onDealAnimationEnd,
  onHeroTurnChange,
  onControllerReady,
  disableMidHandFeedback = false,
  storage,
  renderTableView,
  hideTableSettings = false,
  active = true,
  tableMode = '2d',
  webglAvailable = true,
  onTableModeChange,
  onWebglFailed,
}: SandboxAppProps) {
  const [session, setSession] = useState<SandboxSessionState>(() => {
    const loaded = loadSandboxSettings(storage);
    const mergedSettings: Partial<SandboxSettings> = {
      ...loaded.settings,
      ...initialSettings,
      audio: {
        ...loaded.settings.audio,
        ...initialSettings?.audio,
      },
      // no cap is a Sandbox option only: a tournament always plays the house rule
      ...(mode === 'tournament' ? { uncapped: false } : {}),
    };
    const created = { ...createSandboxSession({
      seed: initialSeed,
      settings: mergedSettings,
    }), deferReview: true };
    if (loaded.recoveredFromCorrupt) {
      return {
        ...created,
        statusNotice: {
          tone: 'warning',
          message: 'Dữ liệu cài đặt lưu cục bộ bị lỗi — đã tự khôi phục về mặc định an toàn.',
        },
      };
    }
    return created;
  });

  const [coachAnswers, setCoachAnswers] = useState<CoachAnswers>({});
  const [coachFeedbackState, setCoachFeedbackState] = useState<CoachFeedbackState>(EMPTY_FEEDBACK);
  const coachFeedback = coachFeedbackState.shown;
  const previousCoachFeedback = coachFeedbackState.previous;
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewError, setReviewError] = useState(false);
  const [botsPaused, setBotsPaused] = useState(false);
  const [expandAllSeatDetails, setExpandAllSeatDetails] = useState(false);
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(() =>
    detectSystemReducedMotion(),
  );

  /** The clay table steps the bots, plays the sounds and runs the coach itself, so none of that runs here with it. */
  const clay = mode === 'sandbox' && renderTableView === undefined && tableMode === '3d';
  const effectiveReducedMotion = session.appliedSettings.reducedMotion || systemReducedMotion;
  const lang = session.appliedSettings.terminology;

  useEffect(() => {
    const pending = session.pendingReview;
    if (!pending) return;
    setReviewError(false);
    return startReviewJob(
      pending,
      (review) => setSession((prev) => prev.pendingReview === pending
        ? { ...prev, lastHandReview: review, pendingReview: null } : prev),
      () => setReviewError(true),
    );
  }, [session.pendingReview]);

  const dealGenerationRef = useRef(1);
  const activeDealKey =
    session.phase === 'in-hand' && session.hand !== null
      ? `${session.sessionSeed}:${session.handNumber}:${session.hand.street}:${session.hand.board.length}`
      : null;
  const dealKey = activeDealKey !== null ? `${activeDealKey}:g${dealGenerationRef.current}` : null;

  const [dealAnimState, setDealAnimState] = useState<DealAnimState>(() => {
    if (dealKey === null) {
      return 'idle';
    }
    return effectiveReducedMotion ? 'ready' : 'animating';
  });

  const sessionRef = useRef<SandboxSessionState>(session);
  sessionRef.current = session;

  const effectiveReducedMotionRef = useRef<boolean>(effectiveReducedMotion);
  effectiveReducedMotionRef.current = effectiveReducedMotion;

  const onDealAnimationEndRef = useRef<SandboxAppProps['onDealAnimationEnd']>(onDealAnimationEnd);
  onDealAnimationEndRef.current = onDealAnimationEnd;

  const audioRef = useRef<SandboxAudioEngine | null>(null);
  if (audioRef.current === null) {
    audioRef.current = new SandboxAudioEngine(session.appliedSettings.audio);
    audioRef.current.setSeatPan(SANDBOX_SEAT_PAN);
  }

  const processedTurnKeyRef = useRef<string | null>(null);
  const heroTurnCueKeyRef = useRef<string | null>(null);
  const pendingDealRef = useRef<PendingDealDescriptor | null>(null);
  const completedDealKeyRef = useRef<string | null>(null);
  const lastAudioSessionSeedRef = useRef<string>(session.sessionSeed);

  // Listen to OS prefers-reduced-motion changes
  useEffect(() => {
    if (
      typeof globalThis === 'undefined' ||
      typeof globalThis.window === 'undefined' ||
      typeof globalThis.window.matchMedia !== 'function'
    ) {
      return;
    }
    const mq = globalThis.window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (ev: MediaQueryListEvent) => setSystemReducedMotion(ev.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Sync audio settings, persist committed settings changes, & dispose on unmount
  const persistedSettings = getPersistedSettingsForSession(session);
  const lastPersistedSettingsRef = useRef<SandboxSettings>(persistedSettings);

  useEffect(() => {
    audioRef.current?.updateSettings(session.appliedSettings.audio);
  }, [session.appliedSettings.audio]);

  useEffect(() => {
    const before = lastPersistedSettingsRef.current;
    if (before === persistedSettings) {
      return;
    }
    lastPersistedSettingsRef.current = persistedSettings;
    const stored = loadSandboxSettings(storage).settings;
    const merged = mergeChangedSettings(before, persistedSettings, stored);
    saveSandboxSettings(
      mode === 'tournament' ? { ...merged, uncapped: stored.uncapped } : merged,
      storage,
    );
  }, [mode, persistedSettings, storage]);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
    };
  }, []);

  // Unlock audio only on user gesture
  const unlockAudio = useCallback(() => {
    audioRef.current?.unlockFromUserGesture();
  }, []);

  // Play deduplicated timeline event sounds (resetting dedup when starting a new session)
  useEffect(() => {
    const engine = audioRef.current;
    if (!engine) {
      return;
    }
    if (lastAudioSessionSeedRef.current !== session.sessionSeed) {
      engine.clearPlayedHistory();
      lastAudioSessionSeedRef.current = session.sessionSeed;
    }
    const hand = session.hand;
    if (session.phase !== 'in-hand' || hand === null) {
      return;
    }
    hand.timeline.forEach((ev, idx) => {
      const key = `${session.handNumber}:${idx}`;
      if (clay) engine.skipTimelineEvent(key);
      else engine.playTimelineEventOnce(key, ev);
    });
  }, [clay, session.sessionSeed, session.phase, session.handNumber, session.hand]);

  // Expose external controller API for P5 Tournament timeout (O1/O2) and timer audio channel (O5).
  // Registered before deal animation lifecycle so controller.getState() is ready on reduced-motion mount.
  useEffect(() => {
    if (!onControllerReady) {
      return;
    }
    onControllerReady({
      autoTimeoutHeroAction: (expectedTurnKey?: string) => {
        const capturedGeneration = dealGenerationRef.current;
        const capturedTurnKey =
          expectedTurnKey ??
          getHeroTurnIdentity(sessionRef.current, capturedGeneration) ??
          undefined;
        setSession((prev) => {
          if (dealGenerationRef.current !== capturedGeneration) {
            return prev;
          }
          return performHeroAutoTimeout(prev, capturedTurnKey, dealGenerationRef.current);
        });
      },
      getState: () => sessionRef.current,
      getDealGeneration: () => dealGenerationRef.current,
      isEffectiveReducedMotion: () => effectiveReducedMotionRef.current,
      unlockAudio: () => audioRef.current?.unlockFromUserGesture() ?? false,
      playTimerTick: (urgent?: boolean) => {
        audioRef.current?.playTimerTick(urgent);
      },
    });
  }, [onControllerReady]);

  // Observable deal / reveal animation lifecycle (O3 readiness for P5 Tournament)
  useEffect(() => {
    return syncDealAnimationLifecycle({
      dealKey,
      effectiveReducedMotion,
      durationMs: DEAL_ANIMATION_MS,
      getDealInfo: () => {
        const currentSession = sessionRef.current;
        const currentHand = currentSession.hand;
        if (currentSession.phase !== 'in-hand' || currentHand === null) {
          return null;
        }
        return {
          handNumber: currentSession.handNumber,
          street: currentHand.street,
          eventCount: currentHand.timeline.length,
          sessionSeed: currentSession.sessionSeed,
          dealKey: `${currentSession.sessionSeed}:${currentSession.handNumber}:${currentHand.street}:${currentHand.board.length}`,
          dealGeneration: dealGenerationRef.current,
        };
      },
      pendingDealRef,
      completedDealKeyRef,
      onDealAnimationEndRef,
      setDealAnimState,
    });
  }, [dealKey, effectiveReducedMotion]);

  // Notify parent when Hero turn state changes
  const activeHand = session.phase === 'in-hand' ? session.hand : null;
  const isHeroTurn =
    activeHand !== null &&
    activeHand.phase === 'betting' &&
    activeHand.activePlayerId === HERO_PLAYER_ID;
  const heroTurnKey =
    activeHand !== null
      ? `${session.sessionSeed}:${session.handNumber}:${activeHand.phase}:${activeHand.activePlayerId}:${activeHand.timeline.length}:${dealGenerationRef.current}`
      : 'between';

  // Controller turn identity: unchanged by chip exchanges inside the same Hero turn.
  const heroTurnIdentity = getHeroTurnIdentity(session, dealGenerationRef.current);
  const [isNewHeroTurn] = useState(() => createChangeGate<string | null>(null));
  useEffect(() => {
    if (heroTurnIdentity === null || !isNewHeroTurn(heroTurnIdentity)) return;
    setCoachAnswers({});
    setCoachFeedbackState(feedbackAtHeroTurnStart);
  }, [heroTurnIdentity, isNewHeroTurn]);

  const buildPayload = useCallback((current: SandboxSessionState) => {
    const hand = current.hand!;
    const seatRivalIds: Record<string, NonNullable<(typeof current.seatProfiles)[string]['rivalId']>> = {};
    const rivalSeats: Record<string, NonNullable<ReturnType<typeof getSeatRivalMetadata>>> = {};
    for (const profile of Object.values(current.seatProfiles)) {
      if (profile.rivalId !== null) {
        seatRivalIds[profile.playerId] = profile.rivalId;
        const metadata = getSeatRivalMetadata(current, profile.playerId);
        if (metadata) rivalSeats[profile.playerId] = metadata;
      }
    }
    return createCoachWorkerPayload(hand, {
      heroId: HERO_PLAYER_ID, seatRivalIds, rivalSeats, nongTiltState: current.nongTiltStateAtHandStart,
      sessionSeed: current.sessionSeed, handNumber: current.handNumber,
      decisionIndex: current.heroDecisionsCurrentHand.length,
    });
  }, []);
  const gradeFlowRef = useRef<GradeFlow | null>(null);
  if (gradeFlowRef.current === null) {
    gradeFlowRef.current = createGradeFlow({
      getSession: () => sessionRef.current,
      getGeneration: () => dealGenerationRef.current,
      buildPayload: (before) => buildPayload(before),
      save: (summary) => appendSandboxGrade(summary),
      setFeedback: setCoachFeedbackState,
    });
  }
  // No cleanup here on purpose: hiding the tab must not cancel a grading job. Each job is one finite
  // report whose worker stops itself, so an old job is only cancelled when the session is replaced.
  const [isNewSession] = useState(() => createChangeGate(session.sessionSeed));
  useEffect(() => {
    if (!isNewSession(session.sessionSeed)) return;
    gradeFlowRef.current?.dispose();
    setCoachFeedbackState(EMPTY_FEEDBACK);
  }, [session.sessionSeed, isNewSession]);
  useEffect(() => { gradeFlowRef.current?.flush(session); }, [session]);
  const [coachResult, setCoachResult] = useState<{ key: string; report: CoachReport | null; done: number; total: number; error?: boolean } | null>(null);
  const showCoach = mode === 'sandbox' && !clay && session.appliedSettings.coachLevel === 'show' && isHeroTurn;
  useEffect(() => {
    if (!showCoach || heroTurnIdentity === null) return;
    const key = heroTurnIdentity;
    const payload = buildPayload(sessionRef.current);
    setCoachResult({ key, report: null, done: 0, total: 0 });
    return startReportJob(payload, {
      result: (report) => setCoachResult({ key, report, done: 0, total: 0 }),
      progress: (done, total) => setCoachResult({ key, report: null, done, total }),
      error: () => setCoachResult({ key, report: null, done: 0, total: 0, error: true }),
    }, { fallback: false });
  }, [showCoach, heroTurnIdentity, buildPayload]);
  const visibleCoachReport = showCoach && coachResult?.key === heroTurnIdentity ? coachResult.report : null;
  const coachProgress = showCoach && !visibleCoachReport && !(coachResult?.key === heroTurnIdentity && coachResult.error) ? coachResult?.key === heroTurnIdentity ? coachResult : { done: 0, total: 0 } : null;

  // Soft cue once per Hero turn identity (AudioCore stays silent until a user gesture unlocks it).
  useEffect(() => {
    const decision = resolveHeroTurnCue(heroTurnCueKeyRef.current, isHeroTurn, heroTurnKey);
    heroTurnCueKeyRef.current = decision.nextKey;
    if (decision.play && !clay) {
      audioRef.current?.playHeroTurnCue();
    }
  }, [clay, heroTurnKey, isHeroTurn]);

  const appliedTimerSeconds = session.appliedSettings.tournamentTimerSeconds;
  const pendingTimerSeconds = session.pendingSettings?.tournamentTimerSeconds ?? null;

  useEffect(() => {
    if (!onHeroTurnChange) {
      return;
    }
    const legal = activeHand !== null && isHeroTurn ? getLegalActions(activeHand) : null;
    onHeroTurnChange({
      active: isHeroTurn,
      hand: activeHand,
      legalActions: legal,
      hadCancelledDeclaration: activeHand?.awaitingDecision?.hadCancelledDeclaration ?? false,
    });
  }, [
    heroTurnKey,
    isHeroTurn,
    activeHand,
    appliedTimerSeconds,
    pendingTimerSeconds,
    effectiveReducedMotion,
    onHeroTurnChange,
  ]);

  // Pause bot auto-stepping while modals are open or while hero is staging an out-of-turn bet
  const heroStagingOutOfTurn =
    activeHand !== null &&
    activeHand.phase === 'betting' &&
    activeHand.activePlayerId !== HERO_PLAYER_ID &&
    chipValue(session.stagedChips) > 0;

  const isBotStepDue =
    activeHand !== null &&
    activeHand.phase === 'betting' &&
    activeHand.activePlayerId !== null &&
    (activeHand.activePlayerId !== HERO_PLAYER_ID || session.pendingHeroLeave);

  const botTurnKey = isBotStepDue
    ? `${session.handNumber}:${session.stepCounter}:${activeHand.timeline.length}:${activeHand.activePlayerId}`
    : null;

  const botExecutionPaused =
    botsPaused || exchangeOpen || settingsOpen || ledgerOpen || reviewOpen || heroStagingOutOfTurn;

  useEffect(() => {
    if (clay || botTurnKey === null || botExecutionPaused) {
      return;
    }
    if (processedTurnKeyRef.current === botTurnKey) {
      return;
    }

    const delay = session.appliedSettings.botSpeedMs;
    const timer = globalThis.setTimeout(() => {
      if (processedTurnKeyRef.current === botTurnKey) {
        return;
      }
      processedTurnKeyRef.current = botTurnKey;
      setSession((prev) => stepOneBotTurn(prev));
    }, delay);

    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [clay, botTurnKey, botExecutionPaused, session.appliedSettings.botSpeedMs]);

  const validation = useMemo(() => getHeroActionValidation(session), [session]);
  const availableHeroStack = useMemo(() => getAvailableHeroStackAfterStaged(session), [session]);

  // Keyboard shortcuts (1-4 stage chips; Backspace undoes last chip)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      unlockAudio();
      if (clay || exchangeOpen || settingsOpen || ledgerOpen || reviewOpen) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (!validation.isHeroTurn && !validation.canDeclareOutOfTurn) {
        return;
      }

      const denomIndexMap: Record<string, Denomination> = {
        '1': 5,
        '2': 10,
        '3': 50,
        '4': 100,
      };
      const mapped = denomIndexMap[event.key];
      if (mapped !== undefined) {
        event.preventDefault();
        audioRef.current?.playChip(mapped);
        setSession((prev) => stageChip(prev, mapped));
      } else if (event.key === 'Backspace' && validation.stagedValue > 0) {
        event.preventDefault();
        setSession((prev) => unstageLastChip(prev));
      }
    };

    if (typeof globalThis !== 'undefined' && typeof globalThis.window !== 'undefined') {
      globalThis.window.addEventListener('keydown', handleKeyDown);
      return () => globalThis.window.removeEventListener('keydown', handleKeyDown);
    }
    return undefined;
  }, [
    clay,
    exchangeOpen,
    settingsOpen,
    ledgerOpen,
    reviewOpen,
    unlockAudio,
    validation.isHeroTurn,
    validation.canDeclareOutOfTurn,
    validation.stagedValue,
  ]);

  const handleStageChip = useCallback(
    (denom: Denomination) => {
      unlockAudio();
      audioRef.current?.playChip(denom);
      setSession((prev) => stageChip(prev, denom));
    },
    [unlockAudio],
  );

  const handleUnstageChip = useCallback(
    (denom: Denomination) => {
      unlockAudio();
      setSession((prev) => unstageChip(prev, denom));
    },
    [unlockAudio],
  );

  const handleUndoLastChip = useCallback(() => {
    unlockAudio();
    setSession((prev) => unstageLastChip(prev));
  }, [unlockAudio]);

  const handleClearStaged = useCallback(() => {
    unlockAudio();
    setSession((prev) => clearStagedChips(prev));
  }, [unlockAudio]);

  const handleHeroAction = useCallback(
    (type: HeroActionType) => {
      unlockAudio();
      const current = sessionRef.current;
      const generation = dealGenerationRef.current;
      const updater = gradeFlowRef.current!.heroActionUpdater(
        type,
        getHeroTurnIdentity(current, generation),
        generation,
        { mode, level: current.appliedSettings.coachLevel, answers: coachAnswers, visibleReport: visibleCoachReport },
      );
      setSession(updater);
    },
    [unlockAudio, mode, coachAnswers, visibleCoachReport],
  );

  const handleHeroOutOfTurn = useCallback(
    (type: 'check' | 'call' | 'bet' | 'raise') => {
      unlockAudio();
      setSession((prev) => performHeroOutOfTurn(prev, type));
    },
    [unlockAudio],
  );

  // Bots are paused while the exchange modal is open, so the committed session is still current here.
  // A rejected swap keeps the modal open; a successful one closes it so the notice is visible.
  const commitExchange = useCallback(
    (exchange: (current: SandboxSessionState) => SandboxSessionState) => {
      unlockAudio();
      const next = exchange(sessionRef.current);
      setSession(next);
      if (next.statusNotice?.tone !== 'success') return;
      audioRef.current?.playChip(10);
      setExchangeOpen(false);
    },
    [unlockAudio],
  );

  const handleExchangeInHand = useCallback(
    (request: HandExchangeRequest) => commitExchange((current) => exchangeInHand(current, request)),
    [commitExchange],
  );

  const handleExchangeAtBoundary = useCallback(
    (fromPlayerId: string, toPlayerId: string, give: ChipCounts, receive: ChipCounts) =>
      commitExchange((current) => exchangeAtBoundary(current, fromPlayerId, toPlayerId, give, receive)),
    [commitExchange],
  );

  const handleSettlePayout = useCallback(() => {
    unlockAudio();
    setSession((prev) => settleAwaitingPayout(prev));
  }, [unlockAudio]);

  const leaveSession = useCallback(() => {
    gradeFlowRef.current?.replaceSession();
    audioRef.current?.clearPlayedHistory();
    completedDealKeyRef.current = null;
    dealGenerationRef.current += 1;
  }, []);

  const handleApplySettings = useCallback(
    (next: SandboxSettings, applyMode: 'apply-boundary' | 'new-session') => {
      unlockAudio();
      const { settings: sanitized } = sanitizeSettings(
        mode === 'tournament' ? { ...next, uncapped: false } : next,
      );
      if (applyMode === 'new-session') leaveSession();
      processedTurnKeyRef.current = null;
      setSession((prev) => applySettingsUpdate(prev, sanitized, applyMode));
    },
    [unlockAudio, leaveSession, mode],
  );

  const handleUncapped = useCallback((uncapped: boolean) => {
    // the row itself says "Đổi từ ván sau", so a notice over the players' heads would only repeat it
    setSession((prev) => ({
      ...applySettingsUpdate(
        prev,
        { ...(prev.pendingSettings ?? prev.appliedSettings), uncapped },
        'apply-boundary',
      ),
      statusNotice: prev.statusNotice,
    }));
  }, []);

  const handleCoachLevel = useCallback((level: CoachLevel) => {
    setSession((prev) => ({
      ...prev,
      appliedSettings: { ...prev.appliedSettings, coachLevel: level },
      pendingSettings: prev.pendingSettings ? { ...prev.pendingSettings, coachLevel: level } : null,
    }));
    setCoachFeedbackState(EMPTY_FEEDBACK);
    setCoachAnswers({});
  }, []);

  const handleToggleMute = useCallback(() => {
    unlockAudio();
    setSession((prev) => toggleAudioMute(prev));
  }, [unlockAudio]);

  const handleTestAudio = useCallback(
    (channel: 'chips' | 'cards' | 'timer', draft: SandboxSettings) => {
      unlockAudio();
      audioRef.current?.updateSettings(draft.audio);
      if (channel === 'chips') {
        audioRef.current?.playChip(50);
      } else if (channel === 'cards') {
        audioRef.current?.playCardDeal(2);
      } else {
        audioRef.current?.playTimerTick(true);
      }
    },
    [unlockAudio],
  );

  const handleNextHand = useCallback(() => {
    unlockAudio();
    setReviewOpen(false);
    processedTurnKeyRef.current = null;
    setSession((prev) => startNextHand(prev));
  }, [unlockAudio]);

  // The seat panel over the 3D table can be closed again. If nothing was changed in it, the finished
  // hand comes back exactly as it was; if something was, the change stays and only the panel goes away.
  const [seatsClosed, setSeatsClosed] = useState(false);
  const seatsVisitRef = useRef<{ before: SandboxSessionState; opened: SandboxSessionState } | null>(
    null,
  );
  const seatsOpen = session.phase === 'between-hands' && !seatsClosed;

  const handleOpenBoundary = useCallback(() => {
    unlockAudio();
    setReviewOpen(false);
    setSeatsClosed(false);
    const before = sessionRef.current;
    if (before.phase === 'between-hands') return;
    const opened = enterHandBoundary(before);
    seatsVisitRef.current = { before, opened };
    setSession(opened);
  }, [unlockAudio]);

  const handleCloseBoundary = useCallback(() => {
    const visit = seatsVisitRef.current;
    seatsVisitRef.current = null;
    const now = sessionRef.current;
    if (visit && seatsUntouched(visit.opened, now)) {
      setSession({
        ...visit.before,
        lastHandReview: now.lastHandReview,
        pendingReview: now.pendingReview,
        statusNotice: now.statusNotice,
      });
    } else setSeatsClosed(true);
  }, []);

  useEffect(() => {
    if (session.phase !== 'between-hands') setSeatsClosed(false);
  }, [session.phase]);

  useEffect(() => {
    if (!clay || !seatsOpen || exchangeOpen || settingsOpen || ledgerOpen || reviewOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleCloseBoundary();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clay, seatsOpen, exchangeOpen, settingsOpen, ledgerOpen, reviewOpen, handleCloseBoundary]);

  // Derived table view values
  const heroSeat = activeHand?.seats.find((s) => s.playerId === HERO_PLAYER_ID) ?? null;
  const potChips = activeHand?.pot ?? emptyChips();
  const potValue = chipValue(potChips);
  const potSlices = useMemo(() => {
    if (!activeHand || potValue === 0) {
      return [];
    }
    try {
      return calculatePots(
        activeHand.seats.map((s) => ({
          playerId: s.playerId,
          amount: s.unsettledContribution,
          folded: s.status === 'folded',
        })),
      ).pots;
    } catch {
      return [];
    }
  }, [activeHand, potValue]);

  const winnerIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeHand?.outcome) {
      return set;
    }
    if (activeHand.outcome.kind === 'fold-win') {
      set.add(activeHand.outcome.winnerId);
    } else {
      for (const p of activeHand.outcome.resolution.totalPayouts) {
        if (p.amount > 0) {
          set.add(p.playerId);
        }
      }
    }
    return set;
  }, [activeHand]);

  const latestEventText = useMemo(() => {
    if (!activeHand || activeHand.timeline.length === 0) {
      return null;
    }
    const last = activeHand.timeline[activeHand.timeline.length - 1]!;
    return formatTimelineEventVi(last, session.seatProfiles, lang);
  }, [activeHand, session.seatProfiles, lang]);

  const seatsToRender: readonly (SeatState | BoundarySeat)[] =
    session.phase === 'in-hand' && activeHand !== null
      ? activeHand.seats
      : (session.boundary?.seats ?? []);

  const use3dTable = renderTableView === undefined && tableMode === '3d';
  const hasExternalOr3dTable = renderTableView !== undefined || use3dTable;
  const tableView =
    renderTableView !== undefined
      ? renderTableView(
          buildSandboxTableView(session, validation.callAmount ?? 0, effectiveReducedMotion),
        )
      : use3dTable && active
        ? (
          <Suspense
            fallback={
              <div className="accate-table3d-loading" role="status">
                Đang tải bàn poker 3D…
              </div>
            }
          >
            <LazyTable3d
              phase="decision"
              highlight={null}
              spot={toLiveSceneSnapshot(
                buildSandboxTableView(session, validation.callAmount ?? 0, effectiveReducedMotion),
              )}
              reducedMotion={effectiveReducedMotion}
              onWebglFailed={onWebglFailed}
            />
          </Suspense>
        )
        : null;

  const canPracticeCurrentSpot =
    onPracticeSpot !== undefined &&
    !disableMidHandFeedback &&
    activeHand !== null &&
    activeHand.phase === 'betting' &&
    heroSeat !== null &&
    activeHand.activePlayerId === HERO_PLAYER_ID &&
    getLegalActions(activeHand) !== null;

  const importantSpotBanner =
    !disableMidHandFeedback &&
    session.appliedSettings.pauseOnImportantSpot &&
    canPracticeCurrentSpot &&
    activeHand !== null &&
    activeHand.currentBet > 0;

  const notice = session.statusNotice !== null && (
    <div
      className={`sb-notice sb-notice--${session.statusNotice.tone}`}
      role={session.statusNotice.tone === 'error' ? 'alert' : 'status'}
    >
      <div className="sb-notice__text">
        <strong>{session.statusNotice.message}</strong>
        {session.statusNotice.guidance && <span> {session.statusNotice.guidance}</span>}
      </div>
      <button
        type="button"
        className="sb-btn sb-btn--ghost sb-btn--xs"
        onClick={() => setSession((prev) => ({ ...prev, statusNotice: null }))}
        aria-label="Ẩn thông báo"
      >
        ×
      </button>
    </div>
  );

  const boundaryPanel = session.boundary !== null && (
    <BoundaryPanel
      boundary={session.boundary}
      seatProfiles={session.seatProfiles}
      hasPendingSettings={session.pendingSettings !== null}
      onRebuyPlayer={(pid) => setSession((prev) => rebuyPlayerAtBoundary(prev, pid))}
      onCashOutPlayer={(pid) => setSession((prev) => cashOutPlayerAtBoundary(prev, pid))}
      onInviteRival={() => setSession((prev) => inviteRivalAtBoundary(prev))}
      onSeatHeroBack={() => setSession((prev) => seatHeroAtBoundary(prev))}
      onOpenExchange={() => setExchangeOpen(true)}
      onStartNextHand={handleNextHand}
      onOpenReview={
        session.lastHandReview || session.pendingReview ? () => setReviewOpen(true) : undefined
      }
      onClose={clay ? handleCloseBoundary : undefined}
    />
  );

  const modals = (
    <>
      {exchangeOpen && (
        <ExchangeModal
          mode={session.phase}
          hand={session.hand}
          boundary={session.boundary}
          seatProfiles={session.seatProfiles}
          onExchangeInHand={handleExchangeInHand}
          onExchangeAtBoundary={handleExchangeAtBoundary}
          onSettlePayout={
            session.hand?.phase === 'awaiting-payout' ? handleSettlePayout : undefined
          }
          onClose={() => setExchangeOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsDrawer
          appliedSettings={session.appliedSettings}
          pendingSettings={session.pendingSettings}
          isInHand={session.phase === 'in-hand' && session.hand?.phase === 'betting'}
          canUncap={mode === 'sandbox'}
          hasPracticeSpotCallback={onPracticeSpot !== undefined && !disableMidHandFeedback}
          tableMode={tableMode}
          webglAvailable={webglAvailable}
          onTableModeChange={onTableModeChange}
          onApply={handleApplySettings}
          onTestAudio={handleTestAudio}
          onClose={() => {
            audioRef.current?.updateSettings(sessionRef.current.appliedSettings.audio);
            setSettingsOpen(false);
          }}
        />
      )}

      {ledgerOpen && (
        <LedgerDrawer
          ledgerEvents={session.ledgerEvents}
          phase={session.phase}
          hand={session.hand}
          boundary={session.boundary}
          seatProfiles={session.seatProfiles}
          onClose={() => setLedgerOpen(false)}
        />
      )}

      {reviewOpen && session.lastHandReview !== null && (
        <HandReviewModal
          review={session.lastHandReview}
          seatProfiles={session.seatProfiles}
          terminology={lang}
          onPracticeSpot={onPracticeSpot}
          onNextHand={handleNextHand}
          onClose={() => setReviewOpen(false)}
        />
      )}
      {reviewOpen && session.lastHandReview === null && session.pendingReview && (
        <Modal label="Xem lại ván" onClose={() => setReviewOpen(false)}>
          <p role="status">{reviewError ? 'Không thể tính phân tích ván.' : 'Đang tính…'}</p>
          <button type="button" className="sb-btn sb-btn--ghost sb-btn--sm" onClick={() => setReviewOpen(false)}>Đóng</button>
        </Modal>
      )}
    </>
  );

  if (clay) {
    return (
      <div
        className={`accate-sandbox${active ? ' accate-sandbox--clay' : ''}`}
        data-mode={mode}
        data-phase={session.phase}
        data-table-mode="3d"
      >
        {active && (
          <Suspense
            fallback={
              <div className="accate-table3d-loading" role="status">
                Đang tải bàn poker 3D…
              </div>
            }
          >
            <LazyClayTable
              session={session}
              reduced={effectiveReducedMotion}
              paused={exchangeOpen || settingsOpen || ledgerOpen || reviewOpen || seatsOpen}
              payload={buildPayload}
              graded={(report, grade) => {
                appendSandboxGrade(buildCoachGradeSummary({ report, grade }));
              }}
              commit={(next) => {
                // the table can commit and open "Quản lý ghế" in one click, before React renders again
                sessionRef.current = next;
                setSession(next);
              }}
              fresh={() => {
                leaveSession();
                const { appliedSettings, pendingSettings } = sessionRef.current;
                return applySettingsUpdate(sessionRef.current, pendingSettings ?? appliedSettings, 'new-session');
              }}
              setLevel={handleCoachLevel}
              setUncapped={mode === 'sandbox' ? handleUncapped : undefined}
              webglFailed={() => onWebglFailed?.()}
              open={(what) => {
                if (what === 'exchange') setExchangeOpen(true);
                else if (what === 'ledger') setLedgerOpen(true);
                else if (what === 'settings') setSettingsOpen(true);
                else if (what === 'review') setReviewOpen(true);
                else if (what === 'seats') handleOpenBoundary();
                else if (canPracticeCurrentSpot && activeHand) onPracticeSpot(activeHand, HERO_PLAYER_ID);
              }}
            />
          </Suspense>
        )}
        {notice}
        {seatsOpen && (
          <div
            className="sb-clay-boundary"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) handleCloseBoundary();
            }}
          >
            {boundaryPanel}
          </div>
        )}
        {modals}
      </div>
    );
  }

  return (
    <div
      className={`accate-sandbox${hasExternalOr3dTable ? ' accate-sandbox--3d' : ''}${effectiveReducedMotion ? ' is-reduced-motion' : ''}`}
      onPointerDown={unlockAudio}
      data-mode={mode}
      data-phase={session.phase}
      data-table-mode={hasExternalOr3dTable ? '3d' : '2d'}
    >
      <header className="sb-topbar">
        <div className="sb-topbar__title">
          <h1>{mode === 'tournament' ? 'Accate Tournament' : 'Bàn Sandbox Accate'}</h1>
          <span className="sb-pill sb-pill--street sb-num">
            Ván #{session.handNumber}
            {activeHand
              ? ` · ${formatStreetLabel(activeHand.street, lang)} · ${tTerm('cap', lang)} ${formatStreetCap(activeHand.streetCap)}`
              : ' · Giữa hai ván'}
          </span>
          {session.pendingSettings !== null && (
            <span className="sb-pill sb-pill--pending">Cài đặt mới áp dụng ván sau</span>
          )}
        </div>

        <nav className="sb-topbar__actions" aria-label="Điều khiển phụ của bàn">
          {session.phase === 'in-hand' && activeHand?.phase === 'betting' && (
            <button
              type="button"
              className="sb-btn sb-btn--ghost sb-btn--sm"
              onClick={() => setBotsPaused((p) => !p)}
              aria-pressed={botsPaused}
            >
              {botsPaused ? 'Tiếp tục bot' : 'Tạm dừng'}
            </button>
          )}
          <button
            type="button"
            className="sb-btn sb-btn--ghost sb-btn--sm"
            onClick={handleToggleMute}
            aria-pressed={session.appliedSettings.audio.muted}
          >
            {session.appliedSettings.audio.muted ? 'Đã tắt âm' : 'Âm thanh: Bật'}
          </button>
          <button
            type="button"
            className="sb-btn sb-btn--secondary sb-btn--sm"
            onClick={() => setLedgerOpen(true)}
          >
            Sổ phiên
          </button>
          {!hideTableSettings && <button
            type="button"
            className="sb-btn sb-btn--secondary sb-btn--sm"
            onClick={() => setSettingsOpen(true)}
          >
            Cài đặt
          </button>}
        </nav>
      </header>

      {notice}

      {importantSpotBanner && onPracticeSpot && activeHand && (
        <div className="sb-notice sb-notice--info" role="status">
          <span>Spot đối mặt cược {activeHand.currentBet} điểm — muốn chuyển nhanh sang Drill?</span>
          <button
            type="button"
            className="sb-btn sb-btn--accent sb-btn--xs"
            onClick={() => onPracticeSpot(activeHand, HERO_PLAYER_ID)}
          >
            Luyện spot này
          </button>
        </div>
      )}

      <main className="sb-main">
        <div className="sb-primary-stage">
          <div className="sb-table-rail">
            <div className="sb-table-felt">
              <section
                className="sb-felt-center"
                aria-label="Khu vực bài chung và Pot"
                data-deal-state={dealAnimState}
              >
                {hasExternalOr3dTable && tableView}
                {(!hasExternalOr3dTable || potValue > 0 || potSlices.length > 1) && (
                <div className="sb-pot-display">
                  {!hasExternalOr3dTable && (
                  <div className="sb-pot-display__main">
                    <span className="sb-label">{tTerm('pot', lang)}</span>
                    <strong className="sb-pot-value sb-num">{formatNumberVi(potValue)}</strong>
                  </div>
                  )}
                  {potValue > 0 && (
                    <div className="sb-pot-display__chips">
                      {DENOMINATIONS.map((d) =>
                        potChips[d] > 0 ? (
                          <span key={d} className="sb-chip-pill sb-num">
                            <ChipSvg denomination={d} size={16} decorative />
                            <span>×{potChips[d]}</span>
                          </span>
                        ) : null,
                      )}
                    </div>
                  )}
                  {potSlices.length > 1 && (
                    <div className="sb-side-pots sb-num">
                      {potSlices.map((slice) => (
                        <span key={slice.index} className="sb-pill sb-pill--bet">
                          {slice.index === 0 ? 'Main' : `Side ${slice.index}`}: {slice.amount}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                )}

                {!hasExternalOr3dTable && <div className="sb-board" aria-label="5 lá bài chung">
                  {[0, 1, 2, 3, 4].map((slotIdx) => {
                    const card = activeHand?.board[slotIdx] ?? null;
                    return card !== null ? (
                      <PlayingCard
                        key={`${session.handNumber}-${slotIdx}-${card.rank}-${card.suit}`}
                        card={card}
                        size="lg"
                        animated={!effectiveReducedMotion}
                      />
                    ) : (
                      <div key={slotIdx} className="sb-board-slot" aria-hidden="true" />
                    );
                  })}
                </div>}

                {((activeHand !== null &&
                  activeHand.phase === 'betting' &&
                  activeHand.activePlayerId &&
                  (!hasExternalOr3dTable || activeHand.currentBet > 0 || heroStagingOutOfTurn)) ||
                  (activeHand !== null && activeHand.phase === 'complete') ||
                  latestEventText !== null) && (
                <div className="sb-turn-status" aria-live="polite">
                  {activeHand !== null &&
                    activeHand.phase === 'betting' &&
                    activeHand.activePlayerId &&
                    (!hasExternalOr3dTable || activeHand.currentBet > 0 || heroStagingOutOfTurn) && (
                      <p className="sb-turn-status__primary">
                        {!hasExternalOr3dTable && (
                          <>
                            Lượt:{' '}
                            <strong>
                              {getPlayerName(activeHand.activePlayerId, session.seatProfiles)}
                            </strong>
                          </>
                        )}
                        {activeHand.currentBet > 0 && (
                          <span className="sb-num">
                            {!hasExternalOr3dTable ? ' · ' : ''}
                            Cược: <strong>{activeHand.currentBet}</strong>
                          </span>
                        )}
                        {heroStagingOutOfTurn && (
                          <span className="sb-pill sb-pill--pending">
                            Đang ghép chip hô sớm
                          </span>
                        )}
                      </p>
                    )}

                  {activeHand !== null && activeHand.phase === 'complete' && (
                    <div className="sb-turn-status__complete">
                      <p>
                        {activeHand.outcome?.kind === 'fold-win'
                          ? `${getPlayerName(activeHand.outcome.winnerId, session.seatProfiles)} thắng pot ${activeHand.outcome.potAmount} điểm (mọi người fold).`
                          : activeHand.outcome?.kind === 'showdown'
                            ? `Showdown: ${activeHand.outcome.resolution.totalPayouts
                                .map((p) => `${getPlayerName(p.playerId, session.seatProfiles)} +${p.amount}`)
                                .join(' · ')}`
                            : 'Ván đã hoàn tất.'}
                      </p>
                      <div className="sb-turn-status__btns">
                        {(session.lastHandReview || session.pendingReview) && (
                          <button
                            type="button"
                            className="sb-btn sb-btn--secondary sb-btn--sm"
                            onClick={() => setReviewOpen(true)}
                          >
                            Xem lại & Phân tích
                          </button>
                        )}
                        <button
                          type="button"
                          className="sb-btn sb-btn--ghost sb-btn--sm"
                          onClick={handleOpenBoundary}
                        >
                          Quản lý ghế / Rebuy
                        </button>
                        <button
                          type="button"
                          className="sb-btn sb-btn--primary sb-btn--sm"
                          onClick={handleNextHand}
                        >
                          Chia ván mới
                        </button>
                      </div>
                    </div>
                  )}

                  {latestEventText && (
                    <p className="sb-turn-status__log">{latestEventText}</p>
                  )}
                </div>
                )}
              </section>
            </div>
          </div>

          {mode === 'sandbox' && <CoachPanel turnKey={heroTurnIdentity ?? undefined} level={session.appliedSettings.coachLevel}
            onLevel={handleCoachLevel} pot={potValue} call={validation.callAmount ?? 0} street={activeHand?.street ?? null}
            handInProgress={session.phase === 'in-hand'} active={isHeroTurn} answers={coachAnswers} onAnswers={setCoachAnswers}
            report={visibleCoachReport} feedback={coachFeedback} previousFeedback={previousCoachFeedback} progress={coachProgress} error={showCoach && coachResult?.key === heroTurnIdentity && !!coachResult.error}
            playerNames={Object.fromEntries(Object.values(session.seatProfiles).map((profile) => [profile.playerId, profile.displayName]))} />}

          {session.phase === 'in-hand' && activeHand !== null ? (
            <HeroControls
              heroCards={heroSeat?.holeCards ?? null}
              availableStack={availableHeroStack}
              stagedChips={session.stagedChips}
              validation={validation}
              potValue={potValue}
              streetCap={activeHand.streetCap}
              terminology={lang}
              opportunityKey={`${session.sessionSeed}:${session.handNumber}:${activeHand.phase}:${activeHand.street}:${activeHand.activePlayerId ?? 'none'}:${activeHand.currentBet}:${activeHand.timeline.length}:${session.stepCounter}`}
              isHeroSeated={heroSeat !== null}
              pendingHeroLeave={session.pendingHeroLeave}
              isAwaitingPayout={activeHand.phase === 'awaiting-payout'}
              isHandComplete={activeHand.phase === 'complete'}
              disableMidHandFeedback={disableMidHandFeedback || (mode === 'sandbox' && session.appliedSettings.coachLevel !== 'show')}
              timerSlot={timerSlot}
              canPracticeSpot={canPracticeCurrentSpot}
              onStageChip={handleStageChip}
              onUnstageChip={handleUnstageChip}
              onUndoLastChip={handleUndoLastChip}
              onClearStaged={handleClearStaged}
              onAction={handleHeroAction}
              onDeclareOutOfTurn={handleHeroOutOfTurn}
              onOpenExchange={() => setExchangeOpen(true)}
              onRequestLeave={() => setSession((prev) => requestHeroLeave(prev))}
              onPracticeSpot={
                onPracticeSpot && activeHand
                  ? () => onPracticeSpot(activeHand, HERO_PLAYER_ID)
                  : undefined
              }
              onSettlePayout={handleSettlePayout}
              onOpenReview={session.lastHandReview || session.pendingReview ? () => setReviewOpen(true) : undefined}
              onNextHand={handleNextHand}
            />
          ) : session.boundary !== null ? (
            boundaryPanel
          ) : null}
        </div>

        <section
          className="sb-seats-panel"
          aria-label={`Danh sách ${seatsToRender.length} ghế trên bàn`}
        >
          <div className="sb-seats-panel__head">
            <div className="sb-seats-panel__title">
              <h2>Ghế trên bàn</h2>
              <span className="sb-pill sb-pill--street sb-num">{seatsToRender.length} ghế</span>
            </div>
            <button
              type="button"
              className="sb-btn sb-btn--ghost sb-btn--xs sb-seats-panel__expand-all"
              onClick={() => setExpandAllSeatDetails((prev) => !prev)}
              aria-pressed={expandAllSeatDetails}
            >
              {expandAllSeatDetails ? 'Thu gọn chip' : 'Hiện chip tất cả'}
            </button>
          </div>

          <div className="sb-seats-grid">
            {seatsToRender.map((seat) => {
              const inHandSeat = 'holeCards' in seat ? seat : null;
              const isHero = seat.playerId === HERO_PLAYER_ID;
              const metadata = getSeatRivalMetadata(session, seat.playerId);
              const revealed =
                inHandSeat !== null && activeHand !== null
                  ? isSeatCardsRevealed(activeHand, seat.playerId)
                  : false;

              return (
                <TableSeat
                  key={seat.playerId}
                  seatIndex={seat.seatIndex}
                  playerId={seat.playerId}
                  displayName={getPlayerName(seat.playerId, session.seatProfiles)}
                  isHero={isHero}
                  rivalMetadata={metadata}
                  stack={seat.stack}
                  holeCards={inHandSeat !== null ? inHandSeat.holeCards : null}
                  cardsRevealed={revealed}
                  status={inHandSeat !== null ? inHandSeat.status : 'active'}
                  streetContribution={inHandSeat !== null ? inHandSeat.streetContribution : 0}
                  isActiveTurn={
                    activeHand !== null &&
                    activeHand.phase === 'betting' &&
                    activeHand.activePlayerId === seat.playerId
                  }
                  isDealer={
                    activeHand !== null
                      ? activeHand.dealerSeatIndex === seat.seatIndex
                      : session.boundary?.lastDealerSeatIndex === seat.seatIndex
                  }
                  isOpener={
                    activeHand !== null && activeHand.openerPlayerId === seat.playerId
                  }
                  declaration={inHandSeat !== null ? inHandSeat.declaration : null}
                  isWinner={winnerIds.has(seat.playerId)}
                  isBetweenHands={session.phase === 'between-hands'}
                  terminology={lang}
                  forceExpandDetails={expandAllSeatDetails}
                  onBoundaryRebuy={
                    session.phase === 'between-hands'
                      ? (pid) => setSession((prev) => rebuyPlayerAtBoundary(prev, pid))
                      : undefined
                  }
                  onBoundaryCashOut={
                    session.phase === 'between-hands'
                      ? (pid) => setSession((prev) => cashOutPlayerAtBoundary(prev, pid))
                      : undefined
                  }
                />
              );
            })}
          </div>
        </section>
      </main>

      {modals}
    </div>
  );
}
