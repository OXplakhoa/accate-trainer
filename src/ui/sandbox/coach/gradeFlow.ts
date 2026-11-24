import {
  buildCoachGradeSummary,
  gradeSelfCalc,
  type CoachAnswers,
  type CoachGrade,
  type CoachGradeSummary,
  type CoachReport,
} from '../../../engine';
import { HERO_PLAYER_ID, type CoachLevel, type HeroDecisionRecord, type SandboxSessionState } from '../types';
import { createGradeRegistry } from './gradeRegistry';
import { applyGuardedHeroAction } from './guardedAction';
import type { CoachWorkerPayload } from './payload';
import { startReportJob } from './reportJob';

export type HeroActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise';
export type CoachFeedback = { report: CoachReport; grade: CoachGrade };
/** `shown` is the result of the action just taken; `previous` feeds the "Lượt trước" block. */
export type CoachFeedbackState = { shown: CoachFeedback | null; previous: CoachFeedback | null };
export const EMPTY_FEEDBACK: CoachFeedbackState = { shown: null, previous: null };

/** Hero has the turn again: keep the last completed feedback as "Lượt trước" instead of dropping it. */
export function feedbackAtHeroTurnStart(state: CoachFeedbackState): CoachFeedbackState {
  const last = state.shown ?? state.previous;
  return last === null || (state.shown === null && state.previous === last) ? state : { shown: null, previous: last };
}

export interface ActionContext {
  readonly mode: 'sandbox' | 'tournament';
  readonly level: CoachLevel;
  readonly answers: CoachAnswers;
  /** Report already on screen (Hiện số) when the action was taken. */
  readonly visibleReport: CoachReport | null;
}

interface GradeCandidate {
  readonly type: HeroActionType;
  readonly generation: number;
  readonly decisionIndex: number;
  readonly before: SandboxSessionState;
  readonly record: HeroDecisionRecord;
  readonly ctx: ActionContext;
}

export interface GradeFlowDeps {
  /** Latest rendered session. */
  getSession: () => SandboxSessionState;
  /** Latest deal generation, used to validate committed decisions and late callbacks. */
  getGeneration?: () => number;
  buildPayload: (session: SandboxSessionState) => CoachWorkerPayload;
  save: (summary: CoachGradeSummary) => void;
  setFeedback: (update: (state: CoachFeedbackState) => CoachFeedbackState) => void;
  startJob?: typeof startReportJob;
}

function findCommittedRecord(
  committed: SandboxSessionState,
  handNumber: number,
  decisionIndex: number,
): HeroDecisionRecord | undefined {
  if (committed.handNumber === handNumber) {
    return committed.heroDecisionsCurrentHand[decisionIndex];
  }
  if (committed.handNumber > handNumber) {
    if (committed.pendingReview?.handNumber === handNumber) {
      return committed.pendingReview.decisions[decisionIndex];
    }
    if (committed.lastHandReview?.handNumber === handNumber) {
      return committed.lastHandReview.decisions[decisionIndex]?.record;
    }
  }
  return undefined;
}

function isCommittedDecision(
  committed: SandboxSessionState,
  activeGeneration: number | undefined,
  candidate: GradeCandidate,
): boolean {
  if (committed.sessionSeed !== candidate.before.sessionSeed) return false;
  if (activeGeneration !== undefined && activeGeneration !== candidate.generation) return false;
  const record = findCommittedRecord(committed, candidate.before.handNumber, candidate.decisionIndex);
  return (
    record !== undefined &&
    record === candidate.record &&
    record.decisionIndex === candidate.decisionIndex &&
    record.chosenAction.type === candidate.type
  );
}

/**
 * Grades Hero decisions. Updaters stage candidates only and never mutate dedup state.
 * `flush(committedSession)` validates each candidate against the committed state (including hands
 * that ended or moved on within the same batch), reserves the dedup key only on commit, and starts
 * at most one grading job per committed decision.
 */
export function createGradeFlow(deps: GradeFlowDeps) {
  const registry = createGradeRegistry();
  const startJob = deps.startJob ?? startReportJob;
  const seen = new Map<string, number>();
  let seenSessionKey = '';
  let candidates: GradeCandidate[] = [];

  const applyFeedback = (request: GradeCandidate, now: SandboxSessionState, feedback: CoachFeedback) => {
    if (now.handNumber !== request.before.handNumber) return;
    const target = request.decisionIndex + 1;
    const decisions = now.heroDecisionsCurrentHand.length;
    if (now.hand?.activePlayerId !== HERO_PLAYER_ID && decisions === target) {
      deps.setFeedback((state) => ({ ...state, shown: feedback }));
    } else if (decisions >= target) {
      deps.setFeedback((state) => ({ ...state, previous: feedback }));
    }
  };

  const accept = (request: GradeCandidate, report: CoachReport | null, isLatest: boolean) => {
    if (!report) return;
    const now = deps.getSession();
    const activeGeneration = deps.getGeneration?.();
    if (now.sessionSeed !== request.before.sessionSeed) return;
    if (activeGeneration !== undefined && activeGeneration !== request.generation) return;
    try {
      const grade = gradeSelfCalc({ report, answers: request.ctx.answers, action: request.type });
      if (request.ctx.level === 'self') deps.save(buildCoachGradeSummary({ report, grade }));
      if (!isLatest) return;
      applyFeedback(request, now, { report, grade });
    } catch {
      deps.setFeedback(() => EMPTY_FEEDBACK);
    }
  };

  const start = (request: GradeCandidate, committed: SandboxSessionState) => {
    const { before, ctx, type } = request;
    deps.setFeedback(() => EMPTY_FEEDBACK);
    try {
      if (ctx.level !== 'self' && ctx.visibleReport) {
        const grade = gradeSelfCalc({ report: ctx.visibleReport, answers: ctx.answers, action: type });
        applyFeedback(request, committed, { report: ctx.visibleReport, grade });
        return;
      }
      let cancel = () => {};
      const finish = registry.track(
        { session: request.generation, hand: before.handNumber, decisionIndex: request.decisionIndex },
        () => cancel(),
        (report: CoachReport | null, isLatest) => accept(request, report, isLatest),
      );
      cancel = startJob(deps.buildPayload(before), { result: finish, error: () => finish(null) });
    } catch {
      deps.setFeedback(() => EMPTY_FEEDBACK);
    }
  };

  const clearPending = () => {
    candidates = [];
    seen.clear();
    seenSessionKey = '';
  };

  return {
    /**
     * Updater for `setSession`. Stages a candidate without reserving dedup keys or starting jobs;
     * discarded updaters have no lasting effect.
     */
    heroActionUpdater(type: HeroActionType, turnKey: string | null, generation: number, ctx: ActionContext) {
      return (prev: SandboxSessionState): SandboxSessionState => {
        const next = applyGuardedHeroAction(prev, type, turnKey, generation);
        if (
          ctx.mode === 'sandbox' &&
          ctx.level !== 'off' &&
          next !== prev &&
          next.heroDecisionsCurrentHand.length > prev.heroDecisionsCurrentHand.length
        ) {
          const decisionIndex = prev.heroDecisionsCurrentHand.length;
          const record = next.heroDecisionsCurrentHand[decisionIndex];
          if (record !== undefined) {
            candidates.push({ type, generation, decisionIndex, before: prev, record, ctx });
          }
        }
        return next;
      };
    },
    /** Validate staged candidates against the committed session and start jobs for committed ones only. */
    flush(committedSession: SandboxSessionState = deps.getSession(), currentGeneration?: number) {
      const batch = candidates;
      candidates = [];
      const activeGeneration = currentGeneration ?? deps.getGeneration?.();
      const sessionKey = `${activeGeneration ?? ''}:${committedSession.sessionSeed}`;
      if (seenSessionKey !== sessionKey) {
        seen.clear();
        seenSessionKey = sessionKey;
      } else {
        for (const [key, hand] of seen) {
          if (hand < committedSession.handNumber - 1) seen.delete(key);
        }
      }
      for (const candidate of batch) {
        if (!isCommittedDecision(committedSession, activeGeneration, candidate)) continue;
        const key = `${candidate.generation}:${candidate.before.sessionSeed}:${candidate.before.handNumber}:${candidate.decisionIndex}`;
        if (seen.has(key)) continue;
        seen.set(key, candidate.before.handNumber);
        start(candidate, committedSession);
      }
    },
    replaceSession() {
      clearPending();
      registry.replaceSession();
    },
    dispose() {
      clearPending();
      registry.dispose();
    },
  };
}

export type GradeFlow = ReturnType<typeof createGradeFlow>;
