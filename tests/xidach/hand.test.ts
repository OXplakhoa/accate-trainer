import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/engine/cards';
import {
  DEFAULT_XIDACH_RULES,
  compareHands,
  evaluateHand,
  resolveRules,
  type HandCategory,
  type SettleOutcome,
} from '../../src/xidach';

describe('evaluateHand — valuation table & all Ace cases (2, 3, 4, 5 cards)', () => {
  const cases: ReadonlyArray<{
    readonly label: string;
    readonly cards: string;
    readonly expectedTotal: number;
    readonly expectedCategory: HandCategory;
    readonly isBust?: boolean;
    readonly isBurned?: boolean;
    readonly isSoft?: boolean;
  }> = [
    // 2 cards
    { label: '2 cards: xì bàn (A + A)', cards: 'As Ah', expectedTotal: 21, expectedCategory: 'xi-ban', isSoft: true },
    { label: '2 cards: xì dách (A + 10)', cards: 'As Td', expectedTotal: 21, expectedCategory: 'xi-dach', isSoft: true },
    { label: '2 cards: xì dách (A + J)', cards: 'As Jh', expectedTotal: 21, expectedCategory: 'xi-dach', isSoft: true },
    { label: '2 cards: xì dách (A + Q)', cards: 'As Qc', expectedTotal: 21, expectedCategory: 'xi-dach', isSoft: true },
    { label: '2 cards: xì dách (A + K)', cards: 'As Kd', expectedTotal: 21, expectedCategory: 'xi-dach', isSoft: true },
    { label: '2 cards: A + 9 = 20 (Ace=11)', cards: 'As 9h', expectedTotal: 20, expectedCategory: 'normal', isSoft: true },
    { label: '2 cards: A + 2 = 13 (Ace=11)', cards: 'As 2d', expectedTotal: 13, expectedCategory: 'normal', isSoft: true },
    { label: '2 cards: 10 + K = 20', cards: 'Ts Kh', expectedTotal: 20, expectedCategory: 'normal', isSoft: false },
    { label: '2 cards: 2 + 3 = 5', cards: '2s 3h', expectedTotal: 5, expectedCategory: 'normal', isSoft: false },

    // 3 cards — Ace can be 1, 10, or 11
    { label: '3 cards: A + 5 + 6 = 21 (Ace=10!)', cards: 'As 5h 6d', expectedTotal: 21, expectedCategory: 'normal', isSoft: true },
    { label: '3 cards: A + 5 + 5 = 21 (Ace=11)', cards: 'As 5h 5d', expectedTotal: 21, expectedCategory: 'normal', isSoft: true },
    { label: '3 cards: A + 6 + 6 = 13 (Ace=1)', cards: 'As 6h 6d', expectedTotal: 13, expectedCategory: 'normal', isSoft: false },
    { label: '3 cards: A + 10 + 10 = 21 (Ace=1)', cards: 'As Th Kd', expectedTotal: 21, expectedCategory: 'normal', isSoft: false },
    { label: '3 cards: A + 9 + 9 = 19 (Ace=1)', cards: 'As 9h 9d', expectedTotal: 19, expectedCategory: 'normal', isSoft: false },
    { label: '3 cards: A + 4 + 6 = 21 (Ace=11)', cards: 'As 4h 6d', expectedTotal: 21, expectedCategory: 'normal', isSoft: true },
    { label: '3 cards: A + 3 + 8 = 21 (Ace=10)', cards: 'As 3h 8d', expectedTotal: 21, expectedCategory: 'normal', isSoft: true },
    { label: '3 cards: A + A + 9 = 21 (11+1+9)', cards: 'As Ah 9d', expectedTotal: 21, expectedCategory: 'normal', isSoft: true },
    { label: '3 cards: A + A + 10 = 21 (10+1+10)', cards: 'As Ah Td', expectedTotal: 21, expectedCategory: 'normal', isSoft: true },
    { label: '3 cards: A + A + 8 = 20 (11+1+8)', cards: 'As Ah 8d', expectedTotal: 20, expectedCategory: 'normal', isSoft: true },
    { label: '3 cards: A + A + A = 21 (10+10+1)', cards: 'As Ah Ad', expectedTotal: 21, expectedCategory: 'normal', isSoft: true },
    { label: '3 cards: 10 + 9 + 5 = 24 (bust)', cards: 'Ts 9h 5d', expectedTotal: 24, expectedCategory: 'bust', isBust: true, isBurned: false, isSoft: false },
    { label: '3 cards: 10 + 9 + 9 = 28 (burned >= 28)', cards: 'Ts 9h 9d', expectedTotal: 28, expectedCategory: 'bust', isBust: true, isBurned: true, isSoft: false },
    { label: '3 cards: 10 + J + Q = 30 (burned)', cards: 'Ts Jh Qd', expectedTotal: 30, expectedCategory: 'bust', isBust: true, isBurned: true, isSoft: false },

    // 4 cards — aceSmallFrom = 4 so EVERY Ace counts strictly as 1
    { label: '4 cards: A + 2 + 3 + 4 = 10 (Ace=1)', cards: 'As 2h 3d 4c', expectedTotal: 10, expectedCategory: 'normal', isSoft: false },
    { label: '4 cards: A + A + A + A = 4 (all Aces=1)', cards: 'As Ah Ad Ac', expectedTotal: 4, expectedCategory: 'normal', isSoft: false },
    { label: '4 cards: A + 5 + 5 + 10 = 21 (Ace=1)', cards: 'As 5h 5d Tc', expectedTotal: 21, expectedCategory: 'normal', isSoft: false },
    { label: '4 cards: A + 10 + 10 + 2 = 23 (bust)', cards: 'As Th Kd 2c', expectedTotal: 23, expectedCategory: 'bust', isBust: true, isBurned: false, isSoft: false },
    { label: '4 cards: A + 10 + 10 + 7 = 28 (burned)', cards: 'As Th Kd 7c', expectedTotal: 28, expectedCategory: 'bust', isBust: true, isBurned: true, isSoft: false },

    // 5 cards — ngũ linh if <= 21, bust if > 21, every Ace = 1
    { label: '5 cards: A + A + A + A + 2 = 6 (ngũ linh)', cards: 'As Ah Ad Ac 2s', expectedTotal: 6, expectedCategory: 'ngu-linh', isSoft: false },
    { label: '5 cards: A + 2 + 3 + 4 + 5 = 15 (ngũ linh)', cards: 'As 2h 3d 4c 5s', expectedTotal: 15, expectedCategory: 'ngu-linh', isSoft: false },
    { label: '5 cards: A + 5 + 5 + 5 + 5 = 21 (ngũ linh)', cards: 'As 5h 5d 5c 5s', expectedTotal: 21, expectedCategory: 'ngu-linh', isSoft: false },
    { label: '5 cards: 2 + 3 + 4 + 5 + 7 = 21 (ngũ linh)', cards: '2s 3h 4d 5c 7s', expectedTotal: 21, expectedCategory: 'ngu-linh', isSoft: false },
    { label: '5 cards: A + 5 + 5 + 5 + 6 = 22 (bust, not ngũ linh)', cards: 'As 5h 5d 5c 6s', expectedTotal: 22, expectedCategory: 'bust', isBust: true, isBurned: false, isSoft: false },
    { label: '5 cards: 5 + 5 + 6 + 6 + 6 = 28 (5-card burned)', cards: '5s 5h 6d 6c 6s', expectedTotal: 28, expectedCategory: 'bust', isBust: true, isBurned: true, isSoft: false },
  ];

  for (const tc of cases) {
    it(tc.label, () => {
      const result = evaluateHand(parseCards(tc.cards), DEFAULT_XIDACH_RULES);
      expect(result.total).toBe(tc.expectedTotal);
      expect(result.category).toBe(tc.expectedCategory);
      expect(result.isBust).toBe(tc.isBust ?? false);
      expect(result.isBurned).toBe(tc.isBurned ?? false);
      if (tc.isSoft !== undefined) {
        expect(result.isSoft).toBe(tc.isSoft);
      }
    });
  }

  it('respects custom aceSmallFrom option', () => {
    const smallFrom3 = resolveRules({ aceSmallFrom: 3 });
    expect(evaluateHand(parseCards('As 5h 6d'), smallFrom3).total).toBe(12);

    const smallFrom5 = resolveRules({ aceSmallFrom: 5 });
    expect(evaluateHand(parseCards('As 2h 3d 4c'), smallFrom5).total).toBe(20);
  });

  it('disables burn when burnAt is null', () => {
    const noBurn = resolveRules({ burnAt: null });
    const eval30 = evaluateHand(parseCards('Ts Jh Qd'), noBurn);
    expect(eval30.isBust).toBe(true);
    expect(eval30.isBurned).toBe(false);
  });
});

describe('compareHands — every ranking pair & payout multiplier', () => {
  const xiBan = evaluateHand(parseCards('As Ah'));
  const xiDach = evaluateHand(parseCards('As Kh'));
  const nguLinhLow = evaluateHand(parseCards('2s 2h 3d 3c 4s')); // 14
  const nguLinhHigh = evaluateHand(parseCards('3s 4h 4d 5c 5s')); // 21
  const normalHigh = evaluateHand(parseCards('Ts Kh')); // 20
  const normalLow = evaluateHand(parseCards('Ts 7h')); // 17
  const bust24 = evaluateHand(parseCards('Ts 9h 5d')); // 24
  const burned28 = evaluateHand(parseCards('Ts 9h 9d')); // 28

  const customRules = resolveRules({
    payouts: { xiBan: 4, xiDach: 3, nguLinh: 2, normal: 1 },
    burnAt: 28,
    burnMultiplier: 2,
  });

  const pairs: ReadonlyArray<{
    readonly label: string;
    readonly player: ReturnType<typeof evaluateHand>;
    readonly dealer: ReturnType<typeof evaluateHand>;
    readonly outcome: SettleOutcome;
    readonly defaultMult: number;
    readonly customMult: number;
  }> = [
    // xi-ban vs all
    { label: 'xi-ban vs xi-ban -> push', player: xiBan, dealer: xiBan, outcome: 'push', defaultMult: 0, customMult: 0 },
    { label: 'xi-ban vs xi-dach -> player wins (xiBan)', player: xiBan, dealer: xiDach, outcome: 'player-win', defaultMult: 2, customMult: 4 },
    { label: 'xi-ban vs ngu-linh -> player wins (xiBan)', player: xiBan, dealer: nguLinhLow, outcome: 'player-win', defaultMult: 2, customMult: 4 },
    { label: 'xi-ban vs normal -> player wins (xiBan)', player: xiBan, dealer: normalHigh, outcome: 'player-win', defaultMult: 2, customMult: 4 },
    { label: 'xi-ban vs bust -> player wins (xiBan)', player: xiBan, dealer: bust24, outcome: 'player-win', defaultMult: 2, customMult: 4 },

    // xi-dach vs all
    { label: 'xi-dach vs xi-ban -> dealer wins (xiBan)', player: xiDach, dealer: xiBan, outcome: 'dealer-win', defaultMult: 2, customMult: 4 },
    { label: 'xi-dach vs xi-dach -> push', player: xiDach, dealer: xiDach, outcome: 'push', defaultMult: 0, customMult: 0 },
    { label: 'xi-dach vs ngu-linh -> player wins (xiDach)', player: xiDach, dealer: nguLinhLow, outcome: 'player-win', defaultMult: 2, customMult: 3 },
    { label: 'xi-dach vs normal -> player wins (xiDach)', player: xiDach, dealer: normalHigh, outcome: 'player-win', defaultMult: 2, customMult: 3 },
    { label: 'xi-dach vs bust -> player wins (xiDach)', player: xiDach, dealer: bust24, outcome: 'player-win', defaultMult: 2, customMult: 3 },

    // ngu-linh vs all
    { label: 'ngu-linh vs xi-ban -> dealer wins (xiBan)', player: nguLinhLow, dealer: xiBan, outcome: 'dealer-win', defaultMult: 2, customMult: 4 },
    { label: 'ngu-linh vs xi-dach -> dealer wins (xiDach)', player: nguLinhLow, dealer: xiDach, outcome: 'dealer-win', defaultMult: 2, customMult: 3 },
    { label: 'ngu-linh (14) vs ngu-linh (21) -> player wins (lower wins!)', player: nguLinhLow, dealer: nguLinhHigh, outcome: 'player-win', defaultMult: 2, customMult: 2 },
    { label: 'ngu-linh (21) vs ngu-linh (14) -> dealer wins (lower wins!)', player: nguLinhHigh, dealer: nguLinhLow, outcome: 'dealer-win', defaultMult: 2, customMult: 2 },
    { label: 'ngu-linh (14) vs ngu-linh (14) -> push', player: nguLinhLow, dealer: nguLinhLow, outcome: 'push', defaultMult: 0, customMult: 0 },
    { label: 'ngu-linh vs normal -> player wins (nguLinh)', player: nguLinhHigh, dealer: normalHigh, outcome: 'player-win', defaultMult: 2, customMult: 2 },
    { label: 'ngu-linh vs bust -> player wins (nguLinh)', player: nguLinhHigh, dealer: bust24, outcome: 'player-win', defaultMult: 2, customMult: 2 },

    // normal vs all
    { label: 'normal vs xi-ban -> dealer wins (xiBan)', player: normalHigh, dealer: xiBan, outcome: 'dealer-win', defaultMult: 2, customMult: 4 },
    { label: 'normal vs xi-dach -> dealer wins (xiDach)', player: normalHigh, dealer: xiDach, outcome: 'dealer-win', defaultMult: 2, customMult: 3 },
    { label: 'normal vs ngu-linh -> dealer wins (nguLinh)', player: normalHigh, dealer: nguLinhHigh, outcome: 'dealer-win', defaultMult: 2, customMult: 2 },
    { label: 'normal (20) vs normal (17) -> player wins', player: normalHigh, dealer: normalLow, outcome: 'player-win', defaultMult: 1, customMult: 1 },
    { label: 'normal (17) vs normal (20) -> dealer wins', player: normalLow, dealer: normalHigh, outcome: 'dealer-win', defaultMult: 1, customMult: 1 },
    { label: 'normal (20) vs normal (20) -> push', player: normalHigh, dealer: normalHigh, outcome: 'push', defaultMult: 0, customMult: 0 },
    { label: 'normal vs bust -> player wins (1x)', player: normalLow, dealer: bust24, outcome: 'player-win', defaultMult: 1, customMult: 1 },
    { label: 'normal vs burned28 -> player wins (burn 2x)', player: normalLow, dealer: burned28, outcome: 'player-win', defaultMult: 2, customMult: 2 },

    // bust vs all
    { label: 'bust vs xi-ban -> dealer wins (xiBan)', player: bust24, dealer: xiBan, outcome: 'dealer-win', defaultMult: 2, customMult: 4 },
    { label: 'bust vs xi-dach -> dealer wins (xiDach)', player: bust24, dealer: xiDach, outcome: 'dealer-win', defaultMult: 2, customMult: 3 },
    { label: 'bust vs ngu-linh -> dealer wins (nguLinh)', player: bust24, dealer: nguLinhHigh, outcome: 'dealer-win', defaultMult: 2, customMult: 2 },
    { label: 'bust vs normal -> dealer wins (1x)', player: bust24, dealer: normalLow, outcome: 'dealer-win', defaultMult: 1, customMult: 1 },
    { label: 'burned28 vs normal -> dealer wins (burn 2x)', player: burned28, dealer: normalLow, outcome: 'dealer-win', defaultMult: 2, customMult: 2 },
    { label: 'bust vs bust (bothBustPush=true) -> push', player: bust24, dealer: bust24, outcome: 'push', defaultMult: 0, customMult: 0 },
  ];

  for (const tc of pairs) {
    it(tc.label, () => {
      const def = compareHands(tc.player, tc.dealer, DEFAULT_XIDACH_RULES);
      expect(def.outcome).toBe(tc.outcome);
      expect(def.multiplier).toBe(tc.defaultMult);

      const cust = compareHands(tc.player, tc.dealer, customRules);
      expect(cust.outcome).toBe(tc.outcome);
      expect(cust.multiplier).toBe(tc.customMult);
    });
  }

  it('bothBustPush=false awards win to dealer (and honors burnMultiplier)', () => {
    const houseWins = resolveRules({ bothBustPush: false, burnAt: 28, burnMultiplier: 2 });
    const normalBust = compareHands(bust24, bust24, houseWins);
    expect(normalBust.outcome).toBe('dealer-win');
    expect(normalBust.multiplier).toBe(1);

    const playerBurned = compareHands(burned28, bust24, houseWins);
    expect(playerBurned.outcome).toBe('dealer-win');
    expect(playerBurned.multiplier).toBe(2);
    expect(playerBurned.reason).toBe('player-burned');
  });

  it('burnAt=null removes 2x penalty on >=28 hands', () => {
    const noBurn = resolveRules({ burnAt: null });
    const eval28 = evaluateHand(parseCards('Ts 9h 9d'), noBurn);
    const res = compareHands(eval28, normalLow, noBurn);
    expect(res.outcome).toBe('dealer-win');
    expect(res.multiplier).toBe(1);
    expect(res.reason).toBe('player-bust');
  });
});
