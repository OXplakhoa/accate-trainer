import { describe, expect, it } from 'vitest';
import { parseCards, type Card } from '../../../src/engine/cards';
import { evaluateHand } from '../../../src/engine/handEval';
import type { HandOutcome } from '../../../src/engine/handTypes';
import { uncalled, winLines } from '../../../src/ui/clayTable/winReason';

type Pot = {
  hands: Record<string, string>;
  pays: Record<string, number>;
  tie?: 'bai-cao' | 'split';
};
/** only the fields winLines reads; the engine builds the rest */
function showdown(board: string, ...pots: Pot[]): HandOutcome {
  return showdownWith({}, board, ...pots);
}
/** `back`: uncalled chips the pot could not hand back before the showdown */
function showdownWith(back: Record<string, number>, board: string, ...pots: Pot[]): HandOutcome {
  const b: Card[] = parseCards(board);
  const totals: Record<string, number> = { ...back };
  for (const p of pots)
    for (const [id, n] of Object.entries(p.pays)) totals[id] = (totals[id] ?? 0) + n;
  const list = (r: Record<string, number>) =>
    Object.entries(r).map(([playerId, amount]) => ({ playerId, amount }));
  return {
    kind: 'showdown',
    resolution: {
      potAwards: pots.map((p) => ({
        evaluatedHands: Object.fromEntries(
          Object.entries(p.hands).map(([id, h]) => [id, evaluateHand([...parseCards(h), ...b])]),
        ),
        tieBreak: { kind: p.tie ?? 'none' },
        awards: list(p.pays),
      })),
      totalPayouts: list(totals),
    },
  } as unknown as HandOutcome;
}
const paid = (put: Record<string, number>) =>
  Object.entries(put).map(([playerId, totalContribution]) => ({ playerId, totalContribution }));
const why = (board: string, win: string, lose: string) =>
  winLines(showdown(board, { hands: { a: win, b: lose }, pays: { a: 480 } }), [])[0]!.why;

describe('winLines', () => {
  it('names the pair and the hand it beat', () => {
    expect(why('4d Th Qs 8h As', 'Ad 6h', 'Qd 2s')).toBe('Pair A thắng Pair Q');
  });
  it('names the kicker when both have the same pair', () => {
    expect(why('Ad 9h 7s 4c 2d', 'Ah Ks', 'Ac Qs')).toBe('Pair A, kicker K thắng Q');
  });
  it('compares by the second pair when the first is the same', () => {
    expect(why('Ad 9h 7s 4c 2d', 'Ah 9s', 'Ac 7d')).toBe('Two pair A và 9 thắng Two pair A và 7');
  });
  it('names the hand when the kind is different', () => {
    expect(why('5d 6h 7s Kc 2d', '8h 9s', 'Kd Ks')).toBe('Straight tới 9 thắng Three of a kind K');
  });
  it('names the first different card of two flushes with the same top card', () => {
    expect(why('Ah 9h 4h 2c 7s', 'Kh 3h', 'Qh Jh')).toBe(
      'Flush cao nhất A, lá tiếp theo K thắng Q',
    );
  });
  it('marks the kicker as part of the winning hand, not what it beat', () => {
    const o = showdown('Ad 9h 7s 4c 2d', { hands: { a: 'Ah Ks', b: 'Ac Qs' }, pays: { a: 480 } });
    expect(winLines(o, [])[0]!.key).toBe('Pair A, kicker K');
  });
  it('says bài cào settled a tie', () => {
    const o = showdown('Ad Kh Qs Jc Td', {
      hands: { a: '2h 3s', b: '4h 5s' },
      pays: { a: 90 },
      tie: 'bai-cao',
    });
    expect(winLines(o, [])).toEqual([
      {
        playerIds: ['a'],
        key: 'Straight tới A',
        amount: 90,
        why: 'Straight tới A, bài bằng nhau nên thắng nhờ bài cào',
      },
    ]);
  });
  it('puts an even split on one line', () => {
    const o = showdown('Ad Kh Qs Jc Td', {
      hands: { a: '2h 3s', b: '4h 5s' },
      pays: { a: 45, b: 45 },
      tie: 'split',
    });
    expect(winLines(o, [])).toEqual([
      {
        playerIds: ['a', 'b'],
        key: 'Straight tới A',
        amount: 45,
        why: 'Straight tới A, bài bằng nhau',
      },
    ]);
  });
  it('gives each side pot winner a line and a reason from the pot they won', () => {
    const b = 'As',
      c = 'Kc';
    const o = showdown(
      '9d 7h 5s 3c 2d',
      { hands: { a: '9h 9s', b: `${b} Ah`, c: `${c} Kd` }, pays: { a: 90 } },
      { hands: { b: `${b} Ah`, c: `${c} Kd` }, pays: { b: 200 } },
    );
    expect(winLines(o, [])).toEqual([
      {
        playerIds: ['a'],
        key: 'Three of a kind 9',
        amount: 90,
        why: 'Three of a kind 9 thắng Pair A',
      },
      { playerIds: ['b'], key: 'Pair A', amount: 200, why: 'Pair A thắng Pair K' },
    ]);
  });
  it('leaves out uncalled chips the winner only got back', () => {
    const board = 'Ad Kh Qs Jc Td';
    const one = {
      hands: { a: '2h 3s', b: '4h 5s' },
      pays: { a: 15, b: 15 },
      tie: 'split' as const,
    };
    const lines = winLines(showdownWith({ a: 40 }, board, one), []);
    expect(lines.map((l) => [l.playerIds, l.amount])).toEqual([[['a', 'b'], 15]]);
  });
  it('keeps a tied main pot apart from the side pot one of them won outright', () => {
    const board = 'Ad 9h 7s 4c 2d';
    const [a, b, c] = ['Ah Ks', 'Ac Kd', 'Qc Qs'];
    const o = showdown(
      board,
      { hands: { a, b, c }, pays: { a: 45, b: 45 }, tie: 'split' },
      { hands: { b, c }, pays: { b: 200 } },
    );
    expect(winLines(o, []).map((l) => [l.playerIds, l.amount, l.why])).toEqual([
      [['a', 'b'], 45, 'Pair A, bài bằng nhau'],
      [['b'], 200, 'Pair A thắng Pair Q'],
    ]);
  });
  it('adds up the pots one player won outright', () => {
    const [a, b, c] = ['Ah Ks', 'Kc Kd', 'Qc Qs'];
    const o = showdown(
      'Ad 9h 7s 4c 2d',
      { hands: { a, b, c }, pays: { a: 90 } },
      { hands: { a, c }, pays: { a: 200 } },
    );
    expect(winLines(o, []).map((l) => [l.amount, l.why])).toEqual([[290, 'Pair A thắng Pair K']]);
  });
  it('says nobody was left in a side pot instead of naming the losing hand', () => {
    const o = showdown(
      'Ad 9h 7s 4c 2d',
      { hands: { a: 'Ah Ks', c: '7c Qs' }, pays: { a: 60 } },
      { hands: { c: '7c Qs' }, pays: { c: 60 } },
    );
    expect(winLines(o, [])[1]).toEqual({
      playerIds: ['c'],
      key: '',
      amount: 60,
      why: 'Side pot không còn ai tranh',
    });
  });
  it('says everyone folded, and nothing before the hand ends', () => {
    const o = { kind: 'fold-win', winnerId: 'a', potAmount: 60 } as HandOutcome;
    expect(winLines(o, paid({ a: 20, b: 20, c: 20 }))).toEqual([
      { playerIds: ['a'], key: '', amount: 60, why: 'Mọi người đã fold' },
    ]);
    expect(winLines(null, [])).toEqual([]);
  });
  it('leaves out the bet nobody called when everyone folds', () => {
    // all-in for 500, and the biggest other seat had put in 10: 490 was never matched
    const o = { kind: 'fold-win', winnerId: 'a', potAmount: 525 } as HandOutcome;
    const seats = paid({ a: 500, b: 5, c: 5, d: 5, e: 10 });
    expect(uncalled(o, seats)).toEqual({ playerId: 'a', amount: 490 });
    expect(winLines(o, seats)[0]!.amount).toBe(35);
  });
  it('gives nothing back when a folded player had put in as much', () => {
    const o = { kind: 'fold-win', winnerId: 'a', potAmount: 60 } as HandOutcome;
    expect(uncalled(o, paid({ a: 20, b: 40 }))).toBeNull();
  });
});
