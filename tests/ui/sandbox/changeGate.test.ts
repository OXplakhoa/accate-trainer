import { describe, expect, it } from 'vitest';
import { createChangeGate } from '../../../src/ui/sandbox/coach/changeGate';

describe('createChangeGate', () => {
  it('ignores the effect re-run that happens when a hidden tab is shown again', () => {
    const isNewSession = createChangeGate('seed-a');
    expect(isNewSession('seed-a')).toBe(false);
    expect(isNewSession('seed-a')).toBe(false);
    expect(isNewSession('seed-b')).toBe(true);
    expect(isNewSession('seed-b')).toBe(false);
  });
  it('lets the first Hero turn through when it starts empty', () => {
    const isNewHeroTurn = createChangeGate<string | null>(null);
    expect(isNewHeroTurn('turn-1')).toBe(true);
    expect(isNewHeroTurn('turn-1')).toBe(false);
    expect(isNewHeroTurn('turn-2')).toBe(true);
  });
});
