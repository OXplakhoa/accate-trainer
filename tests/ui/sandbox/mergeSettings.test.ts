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
});
