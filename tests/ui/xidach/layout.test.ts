import { describe, expect, it } from 'vitest';
import {
  BASE_CARD_WIDTH,
  computeCardFan,
  computeXidachSeatGeometries,
  fanWidthMetres,
  XIDACH_DECK_POS,
} from '../../../src/ui/xidach/layout';
import { XIDACH_RIVAL_POOL } from '../../../src/ui/xidach/types';

describe('xidach 3D layout & 2-5 card fan math', () => {
  it('fans 2 to 5 cards with every top-left corner unobstructed and ascending Y', () => {
    for (const isHero of [true, false]) {
      for (const seatCount of [2, 6, 8, 10]) {
        for (const count of [2, 3, 4, 5]) {
          const slots = computeCardFan({ count, isHero, faceUp: true, seatCount });
          expect(slots).toHaveLength(count);

          for (let i = 1; i < slots.length; i += 1) {
            const prev = slots[i - 1]!;
            const curr = slots[i]!;
            const cardW = BASE_CARD_WIDTH * curr.scale;
            const exposedRatio = (curr.x - prev.x) / cardW;
            // Top-left jumbo rank & suit sit within the leftmost ~32% of the card texture.
            expect(exposedRatio).toBeGreaterThanOrEqual(0.38);
            expect(curr.y).toBeGreaterThan(prev.y);
            expect(curr.rotZ).toBe(0);
          }
        }
      }
    }
  });

  it('keeps rival 5-card fans separated between neighbouring seats across 2..10 seats', () => {
    for (let seatCount = 2; seatCount <= 10; seatCount += 1) {
      const rivals = XIDACH_RIVAL_POOL.slice(0, seatCount - 1);
      const geoms = computeXidachSeatGeometries(rivals);
      expect(geoms.hero).toBeDefined();

      const fanWidth = fanWidthMetres(
        computeCardFan({ count: 5, isHero: false, faceUp: true, seatCount }),
      );

      for (let i = 1; i < rivals.length; i += 1) {
        const a = geoms[rivals[i - 1]!]!;
        const b = geoms[rivals[i]!]!;
        const chord = Math.hypot(
          a.cardOrigin[0] - b.cardOrigin[0],
          a.cardOrigin[2] - b.cardOrigin[2],
        );
        expect(chord).toBeGreaterThan(fanWidth);
      }

      // Every rival's bet sits clear of the central deck.
      for (const r of rivals) {
        const g = geoms[r]!;
        const distToDeck = Math.hypot(
          g.betPos[0] - XIDACH_DECK_POS[0],
          g.betPos[1] - XIDACH_DECK_POS[2],
        );
        expect(distToDeck).toBeGreaterThan(0.35);
      }
    }
  });

  it('flips face-down cards by PI around Z and centers all fans around x = 0', () => {
    for (const count of [1, 2, 3, 4, 5]) {
      const slots = computeCardFan({ count, isHero: false, faceUp: false, seatCount: 6 });
      const avgX = slots.reduce((s, c) => s + c.x, 0) / slots.length;
      expect(Math.abs(avgX)).toBeLessThan(1e-9);
      for (const slot of slots) {
        expect(slot.rotZ).toBe(Math.PI);
      }
    }
  });
});
