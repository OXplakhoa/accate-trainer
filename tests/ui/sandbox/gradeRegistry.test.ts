import { describe, expect, it, vi } from 'vitest';
import { createGradeRegistry } from '../../../src/ui/sandbox/coach/gradeRegistry';
import { createSandboxSession, performHeroAction } from '../../../src/ui/sandbox/controller';
import { HERO_PLAYER_ID } from '../../../src/ui/sandbox/types';

describe('grading job identity', () => {
  it('drops callbacks after session replacement and terminates pending jobs on disposal', () => {
    const registry = createGradeRegistry();
    const stop = vi.fn();
    const result = vi.fn();
    const finish = registry.track({ session: 1, hand: 1, decisionIndex: 0 }, stop, result);
    registry.replaceSession();
    finish('stale');
    expect(stop).toHaveBeenCalledOnce();
    expect(result).not.toHaveBeenCalled();
    const stopOnUnmount = vi.fn();
    registry.track({ session: 2, hand: 1, decisionIndex: 0 }, stopOnUnmount, result);
    registry.dispose();
    expect(stopOnUnmount).toHaveBeenCalledOnce();
  });

  it('keeps the latest decision when results finish out of order', () => {
    const registry = createGradeRegistry();
    const accepted: string[] = [];
    const first = registry.track({ session: 1, hand: 1, decisionIndex: 0 }, () => {}, (value: string, latest: boolean) => { if (latest) accepted.push(value); });
    const second = registry.track({ session: 1, hand: 1, decisionIndex: 1 }, () => {}, (value: string, latest: boolean) => { if (latest) accepted.push(value); });
    second('second');
    first('first');
    expect(accepted).toEqual(['second']);
  });

  it('cleans up even if grading throws after an action', () => {
    const initial = createSandboxSession({ seed: 'grading-exception', settings: { playerCount: 4 }, fixtures: { openerId: HERO_PLAYER_ID } });
    const afterAction = performHeroAction(initial, 'check');
    const registry = createGradeRegistry();
    const stop = vi.fn();
    const finish = registry.track({ session: 1, hand: 1, decisionIndex: 0 }, stop, () => { throw new Error('grading failed'); });
    expect(() => finish('report')).toThrow('grading failed');
    expect(stop).toHaveBeenCalledOnce();
    expect(afterAction.hand?.timeline.some((event) => event.type === 'player-action' && event.playerId === HERO_PLAYER_ID && event.action.type === 'check')).toBe(true);
    registry.dispose();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('shares the recency rule between synchronous claimLatest and tracked async callbacks', () => {
    const registry = createGradeRegistry();
    const accepted: string[] = [];
    const first = registry.track(
      { sessionSeed: 'seed-a', session: 1, hand: 1, decisionIndex: 0 },
      () => {},
      (value: string, latest: boolean) => { if (latest) accepted.push(value); },
    );
    expect(registry.claimLatest({ sessionSeed: 'seed-a', session: 1, hand: 1, decisionIndex: 1 })).toBe(true);
    accepted.push('sync-second');
    first('late-first');
    expect(accepted).toEqual(['sync-second']);
  });
});
