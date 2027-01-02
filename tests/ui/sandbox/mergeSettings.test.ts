import { describe, expect, it } from 'vitest';
import { loadSandboxSettings, mergeChangedSettings } from '../../../src/ui/sandbox/settings';

describe('mergeChangedSettings', () => {
  it('writes only what changed and keeps what the other tab stored', () => {
    const before = loadSandboxSettings(null).settings;
    const stored = {
      ...before,
      reducedMotion: !before.reducedMotion,
      audio: { ...before.audio, music: 0.11 },
    };
    const after = { ...before, audio: { ...before.audio, muted: !before.audio.muted } };

    const merged = mergeChangedSettings(before, after, stored);

    expect(merged.reducedMotion).toBe(stored.reducedMotion);
    expect(merged.audio.music).toBe(0.11);
    expect(merged.audio.muted).toBe(after.audio.muted);
  });

  it('keeps the seats the other tab stored when the same rivals come back as a new array', () => {
    const before = loadSandboxSettings(null).settings;
    const stored = { ...before, playerCount: before.playerCount + 1 };
    const after = {
      ...before,
      enabledRivalIds: [...before.enabledRivalIds],
      tournamentTimerSeconds: 15 as const,
    };

    const merged = mergeChangedSettings(before, after, stored);

    expect(merged.playerCount).toBe(stored.playerCount);
    expect(merged.tournamentTimerSeconds).toBe(15);
  });
});
