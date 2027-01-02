import { describe, expect, it } from 'vitest';
import { createRng, parseCard } from '../../../src/engine';
import {
  createRound,
  DEFAULT_XIDACH_RULES,
  evaluateHand,
  publicView,
} from '../../../src/xidach';
import {
  computeHeroAdvice,
  evaluateDecisionFeedback,
} from '../../../src/ui/xidach/adviceHelper';
import { buildForcedDeck } from '../../../src/ui/xidach/deckBuilder';

describe('xidach advice helper & forced deck builder', () => {
  it('computes player advice with stand/hit EV and bust %, and grades hero decisions', () => {
    const seats = [
      { seatId: 'hero', stack: 500, bet: 20 },
      { seatId: 'ca', stack: 500, bet: 0 },
    ];
    const deck = buildForcedDeck({
      kind: 'none',
      seats,
      dealerSeatId: 'ca',
      rng: createRng('adv-1'),
    });
    expect(deck).toBeUndefined();

    // Build a hand where hero has 17 (10 + 7) so both hit and stand are legal.
    const rng = createRng('adv-player-17');
    const customDeck = buildForcedDeck({
      kind: 'dealer-18',
      seats: [{ seatId: 'ca' }, { seatId: 'hero' }],
      dealerSeatId: 'hero',
      rng,
    })!;
    expect(customDeck).toHaveLength(52);

    // Direct 2-seat round with hero holding Ts + 7h (17) vs dealer ca.
    const standard = createRound(
      {
        seats,
        dealerSeatId: 'ca',
        deckOverride: [
          parseCard('Ts'),
          parseCard('9s'),
          parseCard('7h'),
          parseCard('8d'),
          ...buildForcedDeck({
            kind: 'xi-ban',
            seats,
            dealerSeatId: 'ca',
            rng: createRng('rest'),
          })!.filter((c) => !['10:s', '9:s', '7:h', '8:d'].includes(`${c.rank}:${c.suit}`)),
        ],
      },
      'adv-round',
    );
    const view = publicView(standard, 'hero');
    const advice = computeHeroAdvice(view, DEFAULT_XIDACH_RULES);
    expect(advice?.role).toBe('player');
    if (advice?.role === 'player') {
      expect(advice.stand).not.toBeNull();
      expect(advice.hit).not.toBeNull();
      expect(advice.bustProbability).toBeGreaterThan(0.5);
      const fbStand = evaluateDecisionFeedback(advice, { type: 'stand' });
      const fbHit = evaluateDecisionFeedback(advice, { type: 'hit' });
      expect(fbStand?.text).toContain('EV');
      expect(fbHit?.text).toContain('EV');
      expect(fbStand?.good).toBe(advice.best === 'stand');
      expect(fbHit?.good).toBe(advice.best === 'hit');
    }
  });

  it('builds valid 52-card forced decks for all 5 debug presets', () => {
    const seats = [
      { seatId: 'hero', stack: 500, bet: 20 },
      { seatId: 'ca', stack: 500, bet: 20 },
      { seatId: 'cao', stack: 500, bet: 0 },
    ];
    for (const kind of ['xi-ban', 'xi-dach', 'ngu-linh'] as const) {
      const deck = buildForcedDeck({
        kind,
        seats,
        dealerSeatId: 'cao',
        rng: createRng(`forced-${kind}`),
      })!;
      expect(deck).toHaveLength(52);
      const round = createRound({ seats, dealerSeatId: 'cao', deckOverride: deck }, `r-${kind}`);
      const hero = round.seats.find((s) => s.seatId === 'hero')!;
      const ev = evaluateHand(hero.cards, DEFAULT_XIDACH_RULES);
      if (kind === 'xi-ban') expect(ev.category).toBe('xi-ban');
      if (kind === 'xi-dach') expect(ev.category).toBe('xi-dach');
      if (kind === 'ngu-linh') expect(ev.total).toBe(5);
    }

    const dealerSeats = [
      { seatId: 'hero', stack: 500, bet: 0 },
      { seatId: 'ca', stack: 500, bet: 20 },
      { seatId: 'cao', stack: 500, bet: 20 },
    ];
    for (const [kind, total] of [
      ['dealer-16', 16],
      ['dealer-18', 18],
    ] as const) {
      const deck = buildForcedDeck({
        kind,
        seats: dealerSeats,
        dealerSeatId: 'hero',
        rng: createRng(`forced-${kind}`),
      })!;
      const round = createRound(
        { seats: dealerSeats, dealerSeatId: 'hero', deckOverride: deck },
        `r-${kind}`,
      );
      expect(round.phase).toBe('player-turn');
      const hero = round.seats.find((s) => s.seatId === 'hero')!;
      expect(evaluateHand(hero.cards, DEFAULT_XIDACH_RULES).total).toBe(total);
    }
  });
});
