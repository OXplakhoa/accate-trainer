import { compareHands, type HandValue } from '../../engine/handEval';
import type { HandOutcome, SeatState } from '../../engine/handTypes';
import type { PotAward } from '../../engine/showdown';
import { formatCardRank } from '../sandbox/format';

export interface WinLine {
  /** more than one only when they split the same pot */
  readonly playerIds: readonly string[];
  readonly amount: number;
  readonly why: string;
  /** the start of `why` that names the winning hand, for the table to print stronger */
  readonly key: string;
}
const rank = (n: number | undefined) =>
  n ? formatCardRank(n as Parameters<typeof formatCardRank>[0]) : '';

/** the hand by the cards that make it; `made` is how many of `ranks` the name already says */
function named(v: HandValue): { text: string; made: number } {
  const [a, b] = [rank(v.ranks[0]), rank(v.ranks[1])];
  switch (v.category) {
    case 'high-card':
      return { text: `High card ${a}`, made: 1 };
    case 'pair':
      return { text: `Pair ${a}`, made: 1 };
    case 'two-pair':
      return { text: `Two pair ${a} và ${b}`, made: 2 };
    case 'three-of-a-kind':
      return { text: `Three of a kind ${a}`, made: 1 };
    case 'straight':
      return { text: `Straight tới ${a}`, made: 1 };
    case 'flush':
      return { text: `Flush cao nhất ${a}`, made: 1 };
    case 'full-house':
      return { text: `Full house ${a} và ${b}`, made: 2 };
    case 'four-of-a-kind':
      return { text: `Four of a kind ${a}`, made: 1 };
    case 'straight-flush':
      return { text: `Straight flush tới ${a}`, made: 1 };
  }
}

type Why = Pick<WinLine, 'why' | 'key'>;
const say = (key: string, rest = ''): Why => ({ key, why: key + rest });

function whyIn(pot: PotAward, id: string): Why {
  const mine = pot.evaluatedHands[id];
  if (!mine) return say('');
  const me = named(mine);
  if (pot.tieBreak.kind === 'bai-cao') return say(me.text, ', bài bằng nhau nên thắng nhờ bài cào');
  if (pot.tieBreak.kind === 'split') return say(me.text, ', bài bằng nhau');
  // the best hand it had to beat
  const next = Object.entries(pot.evaluatedHands)
    .filter(([other]) => other !== id)
    .map(([, v]) => v)
    .sort((x, y) => compareHands(y, x))[0];
  if (!next) return say('', 'Side pot không còn ai tranh');
  const at =
    mine.category === next.category ? mine.ranks.findIndex((r, i) => r !== next.ranks[i]) : 0;
  if (at < me.made) return say(me.text, ` thắng ${named(next).text}`);
  const word = mine.category === 'flush' ? 'lá tiếp theo' : 'kicker';
  return say(`${me.text}, ${word} ${rank(mine.ranks[at])}`, ` thắng ${rank(next.ranks[at])}`);
}

type Paid = Pick<SeatState, 'playerId' | 'totalContribution'>;

/**
 * The part of a bet nobody called: its owner gets it back, so it is not won.
 * The engine names it at a showdown. When everyone folds it hands over the whole pot,
 * and what no other seat matched has to be worked out here.
 */
export function uncalled(
  o: HandOutcome | null | undefined,
  seats: readonly Paid[],
): { readonly playerId: string; readonly amount: number } | null {
  if (!o) return null;
  if (o.kind === 'showdown') return o.resolution.uncalledRefund;
  const put = (own: boolean) =>
    Math.max(
      0,
      ...seats.filter((s) => (s.playerId === o.winnerId) === own).map((s) => s.totalContribution),
    );
  const amount = put(true) - put(false);
  return amount > 0 ? { playerId: o.winnerId, amount } : null;
}

/** Who won, how much, and what beat the next best hand. Main pot winner first. */
export function winLines(o: HandOutcome | null | undefined, seats: readonly Paid[]): WinLine[] {
  if (!o) return [];
  if (o.kind === 'fold-win')
    return [
      {
        playerIds: [o.winnerId],
        amount: o.potAmount - (uncalled(o, seats)?.amount ?? 0),
        ...say('', 'Mọi người đã fold'),
      },
    ];
  const lines = new Map<string, WinLine>();
  // from the pots, not totalPayouts: those also hold uncalled chips a player only got back
  for (const pot of o.resolution.potAwards) {
    const paid = pot.awards.filter((a) => a.amount > 0);
    const even = paid.every((a) => a.amount === paid[0]!.amount);
    const groups = even ? [paid] : paid.map((a) => [a]);
    for (const g of groups) {
      if (!g.length) continue;
      const playerIds = g.map((a) => a.playerId);
      // the same winners in the same way: one line, with the reason from the biggest field
      const key = [pot.tieBreak.kind, ...playerIds].join();
      const before = lines.get(key);
      lines.set(key, {
        ...(before ?? { playerIds, ...whyIn(pot, playerIds[0]!) }),
        amount: (before?.amount ?? 0) + g[0]!.amount,
      });
    }
  }
  return [...lines.values()];
}
