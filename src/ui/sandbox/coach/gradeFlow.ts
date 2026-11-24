import {
  buildCoachGradeSummary,
  gradeSelfCalc,
  type CoachAnswers,
  type CoachGrade,
  type CoachGradeSummary,
  type CoachReport,
} from '../../../engine';
import { HERO_PLAYER_ID, type CoachLevel, type SandboxSessionState } from '../types';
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

interface GradeRequest {
  readonly type: HeroActionType;
  readonly generation: number;
  readonly before: SandboxSessionState;
  readonly ctx: ActionContext;
}

export interface GradeFlowDeps {
  /** Latest rendered session. */
  getSession: () => SandboxSessionState;
  buildPayload: (session: SandboxSessionState) => CoachWorkerPayload;
  save: (summary: CoachGradeSummary) => void;
  setFeedback: (update: (state: CoachFeedbackState) => CoachFeedbackState) => void;
  startJob?: typeof startReportJob;
}

/**
 * Grades Hero decisions. A grading job starts only for an action that actually committed (decision
 * identity = session generation + seed + hand + decisionIndex), at most once per decision. A grade
 * is always persisted while its session lives; only the on-screen display is gated by hand and turn.
 */
export function createGradeFlow(deps: GradeFlowDeps) {
  const registry = createGradeRegistry();
  const startJob = deps.startJob ?? startReportJob;
  const seen = new Set<string>();
  let queue: GradeRequest[] = [];

  const accept = (request: GradeRequest, report: CoachReport | null, isLatest: boolean) => {
    if (!report) return;
    const now = deps.getSession();
    if (now.sessionSeed !== request.before.sessionSeed) return;
    try {
      const grade = gradeSelfCalc({ report, answers: request.ctx.answers, action: request.type });
      if (request.ctx.level === 'self') deps.save(buildCoachGradeSummary({ report, grade }));
      if (!isLatest || now.handNumber !== request.before.handNumber) return;
      const feedback = { report, grade };
      const target = request.before.heroDecisionsCurrentHand.length + 1;
      const decisions = now.heroDecisionsCurrentHand.length;
      if (now.hand?.activePlayerId !== HERO_PLAYER_ID && decisions === target) {
        deps.setFeedback((state) => ({ ...state, shown: feedback }));
      } else if (decisions >= target) {
        deps.setFeedback((state) => ({ ...state, previous: feedback }));
      }
    } catch {
      deps.setFeedback(() => EMPTY_FEEDBACK);
    }
  };

  const start = (request: GradeRequest) => {
    const { before, ctx, type } = request;
    deps.setFeedback(() => EMPTY_FEEDBACK);
    try {
      if (ctx.level !== 'self' && ctx.visibleReport) {
        const grade = gradeSelfCalc({ report: ctx.visibleReport, answers: ctx.answers, action: type });
        const feedback = { report: ctx.visibleReport, grade };
        deps.setFeedback((state) => ({ ...state, shown: feedback }));
        return;
      }
      let cancel = () => {};
      const finish = registry.track(
        { session: request.generation, hand: before.handNumber, decisionIndex: before.heroDecisionsCurrentHand.length },
        () => cancel(),
        (report: CoachReport | null, isLatest) => accept(request, report, isLatest),
      );
      cancel = startJob(deps.buildPayload(before), { result: finish, error: () => finish(null) });
    } catch {
      deps.setFeedback(() => EMPTY_FEEDBACK);
    }
  };

  return {
    /**
     * Updater for `setSession`. Grading is queued only when this updater really committed the action,
     * and only once per decision even if the updater runs twice or two clicks land in one task.
     */
    heroActionUpdater(type: HeroActionType, turnKey: string | null, generation: number, ctx: ActionContext) {
      return (prev: SandboxSessionState): SandboxSessionState => {
        const next = applyGuardedHeroAction(prev, type, turnKey, generation);
        if (ctx.mode === 'sandbox' && ctx.level !== 'off' && next !== prev &&
            next.heroDecisionsCurrentHand.length > prev.heroDecisionsCurrentHand.length) {
          const key = `${generation}:${prev.sessionSeed}:${prev.handNumber}:${prev.heroDecisionsCurrentHand.length}`;
          if (!seen.has(key)) {
            seen.add(key);
            queue.push({ type, generation, before: prev, ctx });
          }
        }
        return next;
      };
    },
    /** Start queued jobs. Call after each commit (React effect), never inside an updater. */
    flush() {
      const batch = queue;
      queue = [];
      for (const request of batch) start(request);
    },
    replaceSession() {
      queue = [];
      registry.replaceSession();
    },
    dispose() {
      queue = [];
      registry.dispose();
    },
  };
}

export type GradeFlow = ReturnType<typeof createGradeFlow>;
