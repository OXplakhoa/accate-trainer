import {
  assumptionsContextFromSnapshot,
  calculateCallEv,
  calculateCheckEv,
  calculateFoldEv,
  calculateMultiPotCallEv,
  calculatePotOdds,
  classifyClearSpot,
} from '../calculator';
import { formatCard } from '../cards';
import { analyzeDrillRangeOuts, COUNTED_OUT_RULE_VI } from '../drill/solver';
import type { HandCategory } from '../handEval';
import { formatStreetCap } from '../handTypes';
import { prepareCoachDecision, type CoachDecision } from './decision';
import { createPreparedCoachEquityJob } from './equity';
import type { CoachEquity, CoachInput, CoachPublicInput, CoachReport, CoachReportJob } from './types';

const HAND_CATEGORY_LABELS_VI: Readonly<Record<HandCategory, string>> = {
  'high-card': 'mậu thầu',
  pair: 'một đôi',
  'two-pair': 'hai đôi',
  'three-of-a-kind': 'bộ ba',
  straight: 'sảnh',
  flush: 'thùng',
  'full-house': 'cù lũ',
  'four-of-a-kind': 'tứ quý',
  'straight-flush': 'thùng phá sảnh',
};

function describeDraw({ snapshot, primaryRival }: CoachDecision) {
  if (snapshot.street === 'preflop' || snapshot.street === 'river') {
    return {
      outs: null,
      hitPercent: null,
      outsReasonVi: snapshot.street === 'preflop'
        ? 'Preflop chưa có lá chung để đếm outs.'
        : 'Đã lật đủ năm lá chung ở river.',
    };
  }

  const analysis = analyzeDrillRangeOuts(snapshot, primaryRival.range);
  const counted = Object.freeze(analysis.countedOuts.map(({ card }) => card));
  const clean = Object.freeze(analysis.cleanOuts.map(({ card }) => card));
  const dirty = Object.freeze(analysis.dirtyOuts.map(({ card }) => card));
  const chop = Object.freeze(analysis.chopOuts.map(({ card }) => card));
  const draw = analysis.countedOutProbabilities;
  const targetCategories = new Set(analysis.countedOuts.map(
    ({ heroAfter }) => HAND_CATEGORY_LABELS_VI[heroAfter.category],
  ));
  return {
    outsReasonVi: null,
    outs: Object.freeze({
      count: counted.length,
      cards: counted,
      clean,
      dirty,
      chop,
      unseenCards: analysis.unseenCardCount,
      labelVi: `Outs trước range giả định (${counted.length} lá)`,
      assumptionsVi: Object.freeze([
        COUNTED_OUT_RULE_VI,
        ...(targetCategories.size > 0 ? [`Hạng bài khi trúng: ${[...targetCategories].join(', ')}.`] : []),
        primaryRival.rangeSummaryVi,
        `Blocker đã biết gồm ${[...snapshot.heroCards, ...snapshot.board].map(formatCard).join(', ')}. Mỗi lá ứng viên cũng loại các combo chứa lá đó.`,
        'Xác suất trúng tính trên số outs hiện tại và giả định tập này giữ nguyên tới river.',
      ]),
    }),
    hitPercent: Object.freeze({
      nextCardPercent: draw.nextCardExact * 100,
      toRiverPercent: snapshot.street === 'flop' ? draw.toRiverExact * 100 : null,
      ruleOf2Percent: draw.ruleOf2 === null ? null : draw.ruleOf2.probability * 100,
      ruleOf4Percent: draw.ruleOf4 === null ? null : draw.ruleOf4.probability * 100,
      ruleOf4AdjustedPercent: draw.ruleOf4Adjusted === null ? null : draw.ruleOf4Adjusted.probability * 100,
    }),
  };
}

function evaluateActions(
  snapshot: CoachDecision['snapshot'],
  equity: CoachEquity,
  waitingSeatsNote: string | null,
) {
  const assumptionsContext = assumptionsContextFromSnapshot(snapshot, Object.freeze([
    'EV dùng equity trước các range ước lượng từ kiểu chơi và hành động công khai.',
    ...(waitingSeatsNote === null ? [] : [waitingSeatsNote]),
  ]));
  const eligiblePot = equity.pots.reduce(
    (sum, pot) => sum + (pot.heroEligible ? pot.potBeforeCall : 0), 0,
  );
  const potOdds = snapshot.callAmount > 0
    ? calculatePotOdds({ potBeforeCall: eligiblePot, callAmount: snapshot.callAmount })
    : null;

  const fold = calculateFoldEv(assumptionsContext);
  const check = snapshot.legalActions?.canCheck
    ? calculateCheckEv({
      potBeforeAction: snapshot.potBeforeCall,
      equity: equity.effectiveEquity,
      currentBet: snapshot.currentBet,
      heroStreetContribution: snapshot.heroStreetContribution,
      assumptionsContext,
    })
    : null;

  let call: CoachReport['ev']['call'] = null;
  if (potOdds !== null) {
    const callInput = {
      callAmount: snapshot.callAmount,
      heroStack: snapshot.heroStack,
      heroStreetContribution: snapshot.heroStreetContribution,
      streetCap: snapshot.streetCap,
      assumptionsContext,
    };
    call = equity.pots.length > 1
      ? calculateMultiPotCallEv({
        ...callInput,
        pots: equity.pots.map((pot) => ({
          potId: pot.potId,
          label: pot.labelVi,
          potBeforeCall: pot.potBeforeCall,
          heroAddedAmount: pot.heroAddedAmount,
          heroEligible: pot.heroEligible,
          heroEquity: pot.estimate?.equity,
        })),
      })
      : calculateCallEv({
        ...callInput,
        potBeforeCall: eligiblePot,
        equity: equity.effectiveEquity,
      });
  }

  return {
    potOdds,
    potOddsReasonVi: potOdds === null ? 'Không có cược cần call.' : null,
    ev: Object.freeze({ fold, call, check }),
    clearSpot: potOdds === null
      ? null
      : classifyClearSpot(equity.effectiveEquity, potOdds.requiredEquity),
  };
}

function assembleReport(decision: CoachDecision, equity: CoachEquity): CoachReport {
  const { snapshot, rivals } = decision;
  const waitingSeatIds = snapshot.publicSeats.filter((seat) =>
    seat.playerId !== snapshot.heroId && seat.status === 'active' &&
    seat.streetContribution < snapshot.currentBet,
  ).map((seat) => seat.playerId);
  const waitingSeatsNote = waitingSeatIds.length === 0 ? null :
    `Người chưa hành động (${waitingSeatIds.join(', ')}) được tính là vẫn còn trong ván nhưng chưa bỏ thêm chip.`;
  const assumptionsVi = [
    `Số đối thủ còn trong ván: ${snapshot.activeOpponentCount}. Cap street: ${formatStreetCap(snapshot.streetCap)}.`,
    ...(waitingSeatsNote === null ? [] : [waitingSeatsNote]),
    ...rivals.map((rival) => rival.rangeSummaryVi),
    `Mẫu mô phỏng equity: ${equity.overall.samples} mẫu, seed «${equity.overall.seedLabel}».`,
    ...equity.overall.notesVi,
    'Equity tính phần pot được chia khi hòa. EV dựa trên equity từ các range giả định.',
  ];
  return Object.freeze({
    heroCards: Object.freeze([
      Object.freeze({ ...snapshot.heroCards[0] }),
      Object.freeze({ ...snapshot.heroCards[1] }),
    ] as const),
    board: Object.freeze(snapshot.board.map((card) => Object.freeze({ ...card }))),
    street: snapshot.street,
    potBeforeCall: snapshot.potBeforeCall,
    callAmount: snapshot.callAmount,
    isCallAllIn: snapshot.isCallAllIn,
    ...describeDraw(decision),
    equity,
    ...evaluateActions(snapshot, equity, waitingSeatsNote),
    assumptionsVi: Object.freeze(assumptionsVi),
  });
}

/** Shares the prepared public decision between equity and the full report. */
export function createCoachReportJob(input: CoachInput | CoachPublicInput): CoachReportJob {
  const decision = prepareCoachDecision(input);
  const job = createPreparedCoachEquityJob(decision, input);
  let report: CoachReport | undefined;
  return Object.freeze({
    step: job.step,
    result: () => {
      report ??= assembleReport(decision, job.result());
      return report;
    },
  });
}

export function buildCoachReport(input: CoachInput): CoachReport {
  const job = createCoachReportJob(input);
  job.step(Infinity);
  return job.result();
}
