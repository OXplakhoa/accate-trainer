import { afterEach, describe, expect, it } from 'vitest';
import { RIVAL_IDS } from '../../../src/engine';
import { computeSeatLayouts } from '../../../src/ui/drill3d/scene/seatLayout';
import { setSkin, skin } from '../../../src/ui/drill3d/scene/skin';

const plain = skin;
afterEach(() => setSkin(null));
const layouts = (count: number, clay: boolean) => {
  setSkin(clay ? { ...plain, clay: true } : null);
  return computeSeatLayouts(RIVAL_IDS.slice(0, count - 1));
};

describe('clay table seat layout', () => {
  it('is off unless the clay table turns it on', () => {
    expect(plain.clay).toBe(false);
  });

  it.each([4, 5, 6, 7, 8, 9, 10])('stands each stack beside its own cards at %i players', (n) => {
    const seats = layouts(n, true);
    for (const id of RIVAL_IDS.slice(0, n - 1)) {
      const seat = seats[id]!;
      const own = Math.hypot(
        seat.stackPos[0] - seat.cardPos[0],
        seat.stackPos[1] - seat.cardPos[2],
      );
      // four players sit on a fixed template with more room
      if (n > 4) expect(own).toBeLessThan(0.45);
      for (const other of RIVAL_IDS.slice(0, n - 1)) {
        if (other === id) continue;
        const o = seats[other]!;
        expect(
          Math.hypot(seat.stackPos[0] - o.cardPos[0], seat.stackPos[1] - o.cardPos[2]),
        ).toBeGreaterThan(own);
      }
    }
  });

  it('leaves the plain table as it was after the clay table has been used', () => {
    const before = layouts(6, false);
    layouts(6, true);
    expect(layouts(6, false)).toEqual(before);
  });
});
