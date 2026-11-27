import { createRng } from '../../engine';
import { buildHandReview } from './review';
import { HERO_PLAYER_ID, type SandboxSessionState } from './types';

self.onmessage = (event: MessageEvent<NonNullable<SandboxSessionState['pendingReview']>>) => {
  const { sessionSeed, ...input } = event.data;
  try {
    const review = buildHandReview({ ...input, heroId: HERO_PLAYER_ID,
      reviewRng: createRng(sessionSeed).fork(`hand-${input.handNumber}`) });
    self.postMessage({ review });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
