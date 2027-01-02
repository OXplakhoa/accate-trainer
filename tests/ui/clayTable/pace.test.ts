import { describe, expect, it } from 'vitest';
import { createPace } from '../../../src/ui/clayTable/pace';

/** Runs two seconds of a screen and returns the gaps between drawn pictures over the last one. */
const gaps = (hz: number, fps: number) => {
  const due = createPace(),
    at: number[] = [];
  for (let i = 0; i < hz * 2; i++) {
    const now = (i * 1000) / hz;
    if (due(now, fps) && i >= hz) at.push(now);
  }
  return at.slice(1).map((t, i) => t - at[i]!);
};

describe('createPace', () => {
  it.each([
    [240, 120, 120],
    [240, 60, 60],
    [239, 60, 59.75],
    [144, 60, 72],
    [60, 120, 60],
    [60, 60, 60],
    [60, 30, 30],
  ])('on a %i Hz screen asked for %i draws an even %f a second', (hz, fps, want) => {
    const g = gaps(hz, fps);
    expect(Math.max(...g) - Math.min(...g)).toBeLessThan(0.01);
    expect(1000 / g[0]!).toBeCloseTo(want, 1);
  });

  it('never asks for more than every refresh', () => {
    expect(gaps(240, 1000)[0]).toBeCloseTo(1000 / 240, 3);
  });
});
