import { createPayloadReportJob, type CoachWorkerPayload } from './payload';
import type { CoachEquityProgress, CoachReport } from '../../../engine';

export type CoachWorkerMessage =
  | { type: 'progress'; progress: CoachEquityProgress }
  | { type: 'result'; report: CoachReport }
  | { type: 'error'; message: string };

export function handleCoachWorkerMessage(payload: CoachWorkerPayload, post: (message: CoachWorkerMessage) => void, schedule: (run: () => void) => void = (run) => { setTimeout(run, 0); }): void {
  try {
    const job = createPayloadReportJob(payload);
    const run = () => {
      try {
        const progress = job.step(37);
        post({ type: 'progress', progress });
        if (progress.done) post({ type: 'result', report: job.result() });
        else schedule(run);
      } catch (error) { post({ type: 'error', message: String(error) }); }
    };
    run();
  } catch (error) { post({ type: 'error', message: String(error) }); }
}
