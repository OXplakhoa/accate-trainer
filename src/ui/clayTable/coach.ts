// The numbers behind the figures sheet: the game's own engine and grading, one hero turn at a time.
import type { CoachWorkerPayload } from '../sandbox/coach/payload';
import { startReportJob } from '../sandbox/coach/reportJob';
import type { SandboxSessionState } from '../sandbox/types';
import {
  gradeSelfCalc,
  type CoachAction,
  type CoachAnswers,
  type CoachGrade,
  type CoachReport,
} from '../../engine';

export type Turn = {
  key: string;
  report: CoachReport | null;
  failed: boolean;
  answers: CoachAnswers;
  action: CoachAction | null;
  grade: CoachGrade | null;
};
export interface CoachDeps {
  payload(session: SandboxSessionState): CoachWorkerPayload;
  changed(): void;
  graded(report: CoachReport, grade: CoachGrade): void;
  start?: typeof startReportJob;
}

export function makeCoach({ payload, changed, graded, start = startReportJob }: CoachDeps) {
  let turn: Turn | null = null,
    cancel = () => {};
  const finish = (t: Turn) => {
    if (!t.report || !t.action || t.grade) return;
    t.grade = gradeSelfCalc({ report: t.report, answers: t.answers, action: t.action });
    graded(t.report, t.grade);
  };
  return {
    get turn() {
      return turn;
    },
    begin(session: SandboxSessionState, key: string) {
      if (turn?.key === key) return;
      cancel();
      cancel = () => {};
      const t: Turn = {
        key,
        report: null,
        failed: false,
        answers: {},
        action: null,
        grade: null,
      };
      turn = t;
      const failed = () => {
        t.failed = true;
        if (turn === t) changed();
      };
      changed();
      try {
        cancel = start(payload(session), {
          result: (report) => {
            t.report = report;
            finish(t);
            if (turn === t) changed();
          },
          error: failed,
        });
      } catch {
        failed();
      }
    },
    answer(answers: CoachAnswers) {
      if (turn && !turn.action) turn.answers = answers;
    },
    act(action: CoachAction) {
      if (!turn || turn.action) return;
      turn.action = action;
      finish(turn);
      changed();
    },
    clear() {
      cancel();
      cancel = () => {};
      if (!turn) return;
      turn = null;
      changed();
    },
  };
}
export type Coach = ReturnType<typeof makeCoach>;
