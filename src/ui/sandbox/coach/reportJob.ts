import type { CoachReport } from '../../../engine';
import { createPayloadReportJob, type CoachWorkerPayload } from './payload';
import { startCoachWorker } from './startWorker';
import type { CoachWorkerMessage } from './workerHandler';

type Progress = { done: boolean; samplesDone: number; samplesTotal: number };
type InlineJob = { step: (count: number) => Progress; result: () => CoachReport };
type Callbacks = { result: (report: CoachReport) => void; error: () => void; progress?: (done: number, total: number) => void };
type Options = { fallback?: boolean; createWorker?: () => Worker; createInline?: () => InlineJob };

export function startReportJob(payload: CoachWorkerPayload, callbacks: Callbacks, options: Options = {}): () => void {
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelled = false;
  let inlineStarted = false;
  const stopWorker = () => {
    if (worker) { worker.onmessage = null; worker.onerror = null; worker.terminate(); worker = null; }
  };
  const cancel = () => { cancelled = true; stopWorker(); clearTimeout(timer); };
  const inline = () => {
    if (cancelled || inlineStarted) return;
    inlineStarted = true;
    stopWorker();
    try {
      const job = options.createInline?.() ?? createPayloadReportJob(payload);
      const run = () => {
        if (cancelled) return;
        try {
          const progress = job.step(1);
          if (progress.done) { const result = job.result(); cancel(); callbacks.result(result); }
          else { callbacks.progress?.(progress.samplesDone, progress.samplesTotal); timer = setTimeout(run, 0); }
        } catch { cancel(); callbacks.error(); }
      };
      timer = setTimeout(run, 0);
    } catch { cancel(); callbacks.error(); }
  };
  const failed = () => {
    if (cancelled) return;
    if (options.fallback === false) { cancel(); callbacks.error(); }
    else inline();
  };
  try {
    if (!options.createWorker && typeof Worker === 'undefined') inline();
    else {
      worker = (options.createWorker ?? startCoachWorker)();
      worker.onmessage = (event: MessageEvent<CoachWorkerMessage>) => {
        const message = event.data;
        if (message.type === 'progress') callbacks.progress?.(message.progress.samplesDone, message.progress.samplesTotal);
        else if (message.type === 'result') { cancel(); callbacks.result(message.report); }
        else failed();
      };
      worker.onerror = failed;
      worker.postMessage(payload);
    }
  } catch { failed(); }
  return cancel;
}
