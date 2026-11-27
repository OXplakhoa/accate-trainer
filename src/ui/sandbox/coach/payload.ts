import { createCoachReportJob, createRng, extractDecisionSnapshot } from '../../../engine';
import type { CoachPublicInput, HandState } from '../../../engine';
import { extractPublicTimelineForState } from '../../../engine/drill/solver';

/** Structured-cloneable decision data. No HandState crosses the worker boundary. */
export interface CoachWorkerPayload extends Omit<CoachPublicInput, 'rng'> {
  readonly sessionSeed: string;
  readonly handNumber: number;
  readonly decisionIndex: number;
}

export function createCoachWorkerPayload(
  state: HandState,
  input: Omit<CoachWorkerPayload, 'snapshot' | 'publicTimeline'>,
): CoachWorkerPayload {
  return {
    ...input,
    snapshot: extractDecisionSnapshot(state, input.heroId, { includePublicSeats: true }),
    publicTimeline: extractPublicTimelineForState(state),
  };
}

export function createPayloadReportJob(payload: CoachWorkerPayload) {
  const { sessionSeed, handNumber, decisionIndex, ...publicInput } = payload;
  return createCoachReportJob({
    ...publicInput,
    rng: createRng(sessionSeed).fork(`hand-${handNumber}`).fork(`coach-${decisionIndex}`),
  });
}
