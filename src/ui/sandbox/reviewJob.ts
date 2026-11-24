import { createRng } from '../../engine';
import { buildHandReview } from './review';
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
    timer = setTimeout(() => {
      timer = null;
      if (cancelled) return;
      try {
        const { sessionSeed, ...input } = pending;
        const review = buildHandReview({ ...input, heroId: HERO_PLAYER_ID,
          reviewRng: createRng(sessionSeed).fork(`hand-${input.handNumber}`) });
        onDone(review);
      } catch {
        onError();
      }
    }, 0);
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
