import {
  evaluateClearSpotDecision,
  evaluateOutsCount,
  evaluateOutsProbabilityError,
  evaluatePotOddsError,
  percentToRatio,
} from '../calculator';
import type {
  CoachAction,
  CoachActionGrade,
  CoachAnswers,
  CoachField,
  CoachFieldGrade,
  CoachGrade,
  CoachGradeSummary,
  CoachReport,
} from './types';

function gradeField(
  field: CoachField,
  expected: number | null,
  given: number | undefined,
): CoachFieldGrade {
  if (given !== undefined && !Number.isFinite(given)) {
    throw new RangeError('Coach answers must be finite.');
  }
  if (expected === null) {
    return Object.freeze({
      status: 'not-applicable', expected, given: given ?? null, delta: null,
      noteVi: 'Không áp dụng ở lượt này.',
    });
  }
  if (given === undefined) {
    return Object.freeze({
      status: 'skipped', expected, given: null, delta: null, noteVi: 'Bạn đã bỏ qua ô này.',
    });
  }
  if (field === 'outs') {
    const metric = evaluateOutsCount(given, expected);
    return Object.freeze({
      status: metric.isCorrect ? 'correct' : 'wrong',
      expected,
      given,
      delta: metric.signedError,
      noteVi: metric.isCorrect ? 'Đúng số outs.' : `Lệch ${metric.absoluteError} outs.`,
    });
  }

  const evaluate = field === 'potOddsPercent' ? evaluatePotOddsError : evaluateOutsProbabilityError;
  const metric = evaluate(percentToRatio(given), percentToRatio(expected));
  const errorVi = metric.absoluteErrorPp.toFixed(field === 'potOddsPercent' ? 1 : 2).replace('.', ',');
  return Object.freeze({
    status: metric.absoluteErrorPp === 0 ? 'correct' : metric.withinTarget ? 'close' : 'wrong',
    expected,
    given,
    delta: metric.signedErrorPp,
    noteVi: metric.absoluteErrorPp === 0
      ? 'Đúng tỷ lệ.'
      : `Lệch ${errorVi} điểm %.`,
  });
}

function gradeAction(report: CoachReport, action: CoachAction): CoachActionGrade {
  const decision = action === 'all-in' && report.isCallAllIn ? 'call' : action;
  const { clearSpot } = report;
  if (clearSpot === null || (decision !== 'call' && decision !== 'fold')) {
    return Object.freeze({
      action, status: 'not-clear', countsTowardClearSpotMetric: false,
      noteVi: 'Lượt này không chấm theo quyết định call/fold rõ ràng.',
    });
  }

  const evaluation = evaluateClearSpotDecision({
    equity: clearSpot.equity,
    requiredEquity: clearSpot.requiredEquity,
    heroDecision: decision,
  });
  const status = evaluation.isCorrect === null ? 'marginal' : evaluation.isCorrect ? 'good' : 'mistake';
  return Object.freeze({
    action,
    status,
    countsTowardClearSpotMetric: evaluation.counted,
    noteVi: status === 'marginal'
      ? 'Equity sát ngưỡng hòa vốn.'
      : status === 'good'
        ? 'Quyết định đúng trong spot rõ ràng.'
        : `Spot rõ ràng nghiêng về ${evaluation.recommendedAction}.`,
  });
}

export function gradeSelfCalc(input: {
  readonly report: CoachReport;
  readonly answers: CoachAnswers;
  readonly action: CoachAction;
}): CoachGrade {
  const { report, answers, action } = input;
  return Object.freeze({
    fields: Object.freeze({
      outs: gradeField('outs', report.outs?.count ?? null, answers.outs),
      nextCardPercent: gradeField(
        'nextCardPercent', report.hitPercent?.nextCardPercent ?? null, answers.nextCardPercent,
      ),
      toRiverPercent: gradeField(
        'toRiverPercent', report.hitPercent?.toRiverPercent ?? null, answers.toRiverPercent,
      ),
      potOddsPercent: gradeField(
        'potOddsPercent', report.potOdds?.requiredEquityPercent ?? null, answers.potOddsPercent,
      ),
    }),
    action: gradeAction(report, action),
  });
}

export function buildCoachGradeSummary(input: {
  readonly report: CoachReport;
  readonly grade: CoachGrade;
}): CoachGradeSummary {
  const { report, grade } = input;
  const fields: Partial<Record<CoachField, CoachFieldGrade>> = {};
  for (const field of Object.keys(grade.fields) as CoachField[]) {
    const value = grade.fields[field];
    if (value.status !== 'skipped' && value.status !== 'not-applicable') {
      fields[field] = value;
    }
  }
  return Object.freeze({
    source: 'sandbox',
    street: report.street,
    seedLabel: report.equity.overall.seedLabel,
    fields: Object.freeze(fields),
    action: grade.action,
  });
}
