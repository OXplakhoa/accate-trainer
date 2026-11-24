import { createRng } from '../../engine';
import { createHandReviewJob } from './review';
import { HERO_PLAYER_ID, type HandReviewSummary, type SandboxSessionState } from './types';

export type PendingReview = NonNullable<SandboxSessionState['pendingReview']>;

/** Computes the hand review off the main thread; falls back to a yielded main-thread run. Returns a cancel function. */
export function startReviewJob(
  pending: PendingReview,
  onDone: (review: HandReviewSummary) => void,
  onError: () => void,
): () => void {
  let cancelled = false;
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const runInline = () => {
    let job: ReturnType<typeof createHandReviewJob>;
    try {
      const { sessionSeed, ...input } = pending;
      job = createHandReviewJob({ ...input, heroId: HERO_PLAYER_ID,
        reviewRng: createRng(sessionSeed).fork(`hand-${input.handNumber}`) });
    } catch {
      onError();
      return;
    }
    // One bounded slice per timer task so the main thread can paint and handle input between slices.
    const tick = () => {
      timer = null;
      if (cancelled) return;
      try {
        if (job.step()) onDone(job.result());
        else timer = setTimeout(tick, 0);
      } catch {
        onError();
      }
    };
    timer = setTimeout(tick, 0);
  };

  if (typeof Worker === 'undefined') {
    runInline();
  } else {
    try {
      worker = new Worker(new URL('./reviewWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event) => {
        if (cancelled) return;
        if (event.data.error) runInline();
        else onDone(event.data.review);
      };
      worker.onerror = () => { if (!cancelled) { worker?.terminate(); worker = null; runInline(); } };
      worker.postMessage(pending);
    } catch {
      worker?.terminate();
      worker = null;
      runInline();
    }
  }

  return () => {
    cancelled = true;
    if (timer !== null) clearTimeout(timer);
    worker?.terminate();
  };
}
