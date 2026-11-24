import {
  CalculatorError,
  createEquitySimulation,
  type OpponentRangeInput,
} from '../calculator';
import type { Rng } from '../rng';
import { prepareCoachDecision, type CoachDecision } from './decision';
import { createPotEquitySimulation } from './potEquity';
import type { CoachEquity, CoachEquityEstimate, CoachEquityJob, CoachInput, CoachPublicInput } from './types';

export const DEFAULT_COACH_EQUITY_SAMPLES = 450;
export const DEFAULT_COACH_PER_RIVAL_SAMPLES = 100;
const ATTEMPTS_PER_STEP = 2_000;

interface EquityTask {
  readonly ranges: readonly OpponentRangeInput[];
  readonly rng: Rng;
  readonly samples: number;
  fallback?: OpponentRangeInput;
  simulation?: ReturnType<typeof createEquitySimulation> | ReturnType<typeof createPotEquitySimulation>;
  attempts: number;
  completedSamples: number;
  estimate?: CoachEquityEstimate;
  potEquities?: readonly number[];
}

function startTask(
  task: EquityTask,
  snapshot: CoachDecision['snapshot'],
): ReturnType<typeof createEquitySimulation> {
  return createEquitySimulation({
    heroCards: snapshot.heroCards,
    board: snapshot.board,
    opponentRanges: task.fallback === undefined ? task.ranges : [task.fallback],
    rng: task.fallback === undefined ? task.rng : task.rng.fork('fallback-hu'),
    samples: task.samples,
  });
}

function advanceTask(
  task: EquityTask,
  snapshot: CoachDecision['snapshot'],
  primaryPlayerId: string,
  maxSamples: number,
  maxAttempts: number,
): void {
  try {
    task.simulation ??= startTask(task, snapshot);
    const progress = task.simulation.step(maxSamples, maxAttempts);
    task.attempts = progress.attempts;
    task.completedSamples = progress.completedSamples;
    if (!progress.done) {
      return;
    }

    const result = task.simulation.result();
    if ('potEquities' in result) task.potEquities = result.potEquities;
    const notesVi: string[] = [];
    if (task.fallback !== undefined) {
      notesVi.push(
        `Các range xung đột hoặc không lấy được mẫu hợp lệ trong giới hạn thử. Equity này dùng riêng range của ${task.fallback.label} (ghế ${task.fallback.opponentId}).`,
      );
    }
    if (result.warning !== null) {
      notesVi.push(result.warning);
    }
    task.estimate = Object.freeze({
      equity: result.equity,
      method: 'monte-carlo',
      samples: result.completedSamples,
      requestedSamples: task.samples,
      seedLabel: 'seedLabel' in result ? result.seedLabel : result.assumptions.samples!.seed,
      opponentIds: Object.freeze(
        task.fallback === undefined
          ? task.ranges.map((range) => range.opponentId)
          : [task.fallback.opponentId],
      ),
      fallbackPlayerId: task.fallback?.opponentId ?? null,
      notesVi: Object.freeze(notesVi),
    });
  } catch (error) {
    const rangeConflict = error instanceof CalculatorError &&
      (error.code === 'impossible-range-combination' ||
        error.code === 'max-attempts-exceeded-no-samples');
    if (!rangeConflict || task.fallback !== undefined || task.ranges.length === 1) {
      throw error;
    }
    task.fallback = task.ranges.find((range) => range.opponentId === primaryPlayerId)
      ?? task.ranges[0]!;
    task.simulation = undefined;
    task.attempts = 0;
  }
}

function validateSampleCount(samples: number): void {
  if (!Number.isSafeInteger(samples) || samples <= 0) {
    throw new RangeError('Coach sample counts must be positive safe integers.');
  }
}

export function createPreparedCoachEquityJob(
  decision: CoachDecision,
  input: Pick<CoachInput, 'rng' | 'equitySamples' | 'perRivalSamples'>,
): CoachEquityJob {
  const { snapshot, rivals, primaryRival, pots } = decision;
  const overallSamples = input.equitySamples ?? DEFAULT_COACH_EQUITY_SAMPLES;
  const rivalSamples = input.perRivalSamples ?? DEFAULT_COACH_PER_RIVAL_SAMPLES;
  validateSampleCount(overallSamples);
  validateSampleCount(rivalSamples);

  const rng = input.rng.fork('equity');
  const tasks: EquityTask[] = [];
  const addTask = (ranges: readonly OpponentRangeInput[], samples: number, taskRng: Rng) => {
    const task: EquityTask = { ranges, samples, rng: taskRng, attempts: 0, completedSamples: 0 };
    tasks.push(task);
    return task;
  };
  const overall = addTask(rivals.map((rival) => rival.range), overallSamples, rng);
  const opponentIndexesByPot = pots.map((pot) => {
    if (!pot.heroEligible || pot.eligibleOpponentIds.length === rivals.length) {
      return null;
    }
    return rivals.flatMap((rival, index) => pot.eligibleOpponentIds.includes(rival.playerId) ? [index] : []);
  });
  if (opponentIndexesByPot.some((indexes) => indexes !== null)) {
    overall.simulation = createPotEquitySimulation(snapshot, overall.ranges, opponentIndexesByPot, rng, overallSamples);
  }
  const rivalTasks = rivals.map((rival) =>
    addTask([rival.range], rivalSamples, rng.fork(`rival:${rival.playerId}`)),
  );

  const samplesTotal = tasks.reduce((total, task) => total + task.samples, 0);
  validateSampleCount(samplesTotal);
  let taskIndex = 0;
  let samplesDone = 0;
  let equity: CoachEquity | undefined;

  function step(maxSamples: number) {
    if (maxSamples !== Infinity && (!Number.isSafeInteger(maxSamples) || maxSamples < 0)) {
      throw new RangeError('Coach step budget must be a non-negative safe integer or Infinity.');
    }

    const sampleTarget = samplesDone + maxSamples;
    let attemptsLeft = maxSamples === Infinity ? Infinity : ATTEMPTS_PER_STEP;
    while (taskIndex < tasks.length && samplesDone < sampleTarget && attemptsLeft > 0) {
      const task = tasks[taskIndex]!;
      const prevSamples = task.completedSamples;
      const prevAttempts = task.attempts;
      advanceTask(task, snapshot, primaryRival.playerId, sampleTarget - samplesDone, attemptsLeft);
      samplesDone += task.completedSamples - prevSamples;
      if (task.simulation === undefined) {
        // A failed multiway task moves to its deterministic heads-up fallback next step.
        if (maxSamples !== Infinity) {
          break;
        }
        continue;
      }

      attemptsLeft -= task.attempts - prevAttempts;
      if (task.estimate !== undefined) {
        taskIndex++;
      }
    }
    return { done: taskIndex === tasks.length, samplesDone, samplesTotal };
  }

  function result(): CoachEquity {
    if (taskIndex !== tasks.length) {
      throw new Error('Coach equity job has not finished.');
    }
    if (equity !== undefined) {
      return equity;
    }

    const overallEstimate = overall.estimate!;
    const potEquity = pots.map((pot, index) => {
      const estimate = !pot.heroEligible ? null : opponentIndexesByPot[index] === null ? overallEstimate :
        Object.freeze({
          ...overallEstimate,
          equity: overall.potEquities![index]!,
          opponentIds: pot.eligibleOpponentIds,
        });
      return Object.freeze({ ...pot, estimate });
    });
    let eligiblePotAfterCall = 0;
    let expectedReturn = 0;
    for (const pot of potEquity) {
      if (pot.estimate !== null) {
        const amount = pot.potBeforeCall + pot.heroAddedAmount;
        eligiblePotAfterCall += amount;
        expectedReturn += amount * pot.estimate.equity;
      }
    }
    equity = Object.freeze({
      overall: overallEstimate,
      perRival: Object.freeze(rivals.map(({ playerId, rivalId, rangeSummaryVi }, index) =>
        Object.freeze({ playerId, rivalId, rangeSummaryVi, ...rivalTasks[index]!.estimate! }),
      )),
      pots: Object.freeze(potEquity),
      effectiveEquity: eligiblePotAfterCall > 0
        ? expectedReturn / eligiblePotAfterCall
        : overallEstimate.equity,
    });
    return equity;
  }

  return Object.freeze({ step, result });
}

export function createCoachEquityJob(input: CoachInput | CoachPublicInput): CoachEquityJob {
  return createPreparedCoachEquityJob(prepareCoachDecision(input), input);
}
