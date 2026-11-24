import { describe, expect, it } from 'vitest';
import { createSandboxSession, getHeroTurnIdentity, performHeroAutoTimeout } from '../../../src/ui/sandbox/controller';
import { HERO_PLAYER_ID } from '../../../src/ui/sandbox/types';
import { applyGuardedHeroAction } from '../../../src/ui/sandbox/coach/guardedAction';

describe('batched tournament actions', () => {
  it('preserves a timeout check queued before a manual fold', () => {
    const initial = createSandboxSession({ seed: 'review-1', settings: { playerCount: 4 }, fixtures: { openerId: HERO_PLAYER_ID } });
    const key = getHeroTurnIdentity(initial, 1);
    const timeout = performHeroAutoTimeout(initial, key ?? undefined, 1);
    expect(timeout.hand?.timeline.some((event) => event.type === 'player-action' && event.playerId === HERO_PLAYER_ID && event.action.type === 'check')).toBe(true);
    const result = applyGuardedHeroAction(timeout, 'fold', key, 1);
    expect(result).toBe(timeout);
    expect(result.hand?.timeline.some((event) => event.type === 'player-action' && event.playerId === HERO_PLAYER_ID && event.action.type === 'fold')).toBe(false);
  });
});
