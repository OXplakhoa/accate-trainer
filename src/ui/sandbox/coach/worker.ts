import { createPayloadReportJob, type CoachWorkerPayload } from './payload';

self.onmessage = (event: MessageEvent<CoachWorkerPayload>) => {
  try {
    const job = createPayloadReportJob(event.data);
    const run = () => {
      try {
        const progress = job.step(37);
        self.postMessage({ type: 'progress', progress });
        if (progress.done) self.postMessage({ type: 'result', report: job.result() });
        else setTimeout(run, 0);
      } catch (error) {
        self.postMessage({ type: 'error', message: String(error) });
      }
    };
    run();
  } catch (error) {
    self.postMessage({ type: 'error', message: String(error) });
  }
};
