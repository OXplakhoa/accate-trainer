/** Small change: what has to happen before the next hand, and how a call gets paid when the chips do not fit.
 *  Pure: it only ever returns an offer. Nothing is swapped, bought or restarted until the player presses the button. */
import {
  chipValue,
  DENOMINATIONS,
  emptyChips,
  type ChipCounts,
  type ExchangeTarget,
} from '../../engine';
import * as G from '../sandbox/controller';
import { HERO_PLAYER_ID, type SandboxSessionState } from '../sandbox/types';

type Chips = ChipCounts;
const sum = (c: Chips | undefined) => (c ? chipValue(c) : 0);
const count = (c: Chips) => DENOMINATIONS.reduce((n, d) => n + c[d], 0);
const HIGH_FIRST = [...DENOMINATIONS].reverse();
export const words = (c: Chips) =>
  HIGH_FIRST.filter((d) => c[d])
    .map((d) => `${c[d]}×${d}`)
    .join(' + ');
const one = (d: 10 | 50 | 100): Chips => ({ ...emptyChips(), [d]: 1 });

/** every way to break one big chip into smaller ones, fewest chips first */
function breaks(d: 10 | 50 | 100): Chips[] {
  const out: Chips[] = [];
  for (let h = 0; h * 50 <= (d === 100 ? d : 0); h++)
    for (let t = 0; h * 50 + t * 10 <= (d > 10 ? d : 0); t++)
      out.push({ 5: (d - h * 50 - t * 10) / 5, 10: t, 50: h, 100: 0 });
  return out.sort((a, b) => count(a) - count(b));
}
const BREAKS = { 10: breaks(10), 50: breaks(50), 100: breaks(100) } as const;

// ── a session handed back by the owner ──
export const sameHand = (a: SandboxSessionState, b: SandboxSessionState) =>
  a.sessionSeed === b.sessionSeed && a.handNumber === b.handNumber;
/** nothing on the table changed: the engine makes a new `hand` for every move, so the same object means no move */
export const samePicture = (a: SandboxSessionState, b: SandboxSessionState) =>
  sameHand(a, b) &&
  a.hand === b.hand &&
  a.phase === b.phase &&
  a.boundary === b.boundary &&
  a.stagedChips === b.stagedChips;
/** the table between hands after an offer was taken, with the owner's newer settings and review */
export const keepOffer = (
  gate: SandboxSessionState,
  owner: SandboxSessionState,
): SandboxSessionState => ({
  ...gate,
  appliedSettings: owner.appliedSettings,
  pendingSettings: owner.pendingSettings,
  lastHandReview: owner.lastHandReview,
  pendingReview: owner.pendingReview,
});

// ── the next hand ──
export type Next =
  | { kind: 'go'; next: SandboxSessionState; paidFor: string | null }
  | { kind: 'rebuy'; apply: () => SandboxSessionState }
  | {
      kind: 'swap';
      who: string;
      give: Chips;
      get: Chips;
      hero: boolean;
      apply: () => SandboxSessionState;
    }
  | { kind: 'stuck' };

/** `at` is the finished hand, or the table between two hands after an earlier offer was taken */
export function planNext(at: SandboxSessionState): Next {
  let b = at.phase === 'between-hands' ? at : G.enterHandBoundary(at);
  // only an empty stack may buy in again; a rival with 45 left plays on with 45.
  // Rule C5: when the bank is out of chips the richest player cashes out 500 for it. If that is you, `paidFor` says for whom.
  const mine = () => sum(b.boundary?.seats.find((q) => q.playerId === HERO_PLAYER_ID)?.stack);
  let paidFor: string | null = null;
  for (const q of b.boundary?.seats ?? [])
    if (q.playerId !== HERO_PLAYER_ID && sum(q.stack) === 0) {
      const had = mine();
      b = G.rebuyPlayerAtBoundary(b, q.playerId);
      if (mine() < had) paidFor = q.playerId;
    }
  const hero = b.boundary?.seats.find((q) => q.playerId === HERO_PLAYER_ID);
  if (hero && sum(hero.stack) === 0)
    return { kind: 'rebuy', apply: () => G.rebuyPlayerAtBoundary(b, HERO_PLAYER_ID) };
  const n = G.startNextHand(b);
  if (n.phase === 'in-hand') return { kind: 'go', next: n, paidFor };
  if (!hero || !b.boundary) return { kind: 'stuck' };

  const short = (x: SandboxSessionState) =>
      (x.boundary?.seats ?? []).filter((q) => sum(q.stack) > 0 && q.stack[5] < 1).length,
    was = short(b),
    poor = hero.stack[5] < 1;
  let better: Next | null = null;
  for (const d of [10, 50, 100] as const)
    for (const small of BREAKS[d])
      for (const q of b.boundary.seats) {
        if (q.playerId === HERO_PLAYER_ID || small[5] < 1) continue;
        const give = poor ? one(d) : small,
          get = poor ? small : one(d);
        if (DENOMINATIONS.some((k) => give[k] > hero.stack[k] || get[k] > q.stack[k])) continue;
        const x = G.exchangeAtBoundary(b, HERO_PLAYER_ID, q.playerId, give, get);
        if (x.boundary === b.boundary) continue;
        const offer: Next = {
          kind: 'swap',
          who: q.playerId,
          give,
          get,
          hero: poor,
          apply: () => x,
        };
        if (G.startNextHand(x).phase === 'in-hand') return offer;
        if (!better && short(x) < was) better = offer; // one step closer; the next offer follows
      }
  return better ?? { kind: 'stuck' };
}

// ── paying a call ──
export interface Pay {
  next: SandboxSessionState;
  swap: { who: string; give: Chips; get: Chips } | null;
}
/** pays `need` with the chips you own; breaks one big chip when it has to, and says so in `swap` */
export function planPay(s: SandboxSessionState, need: number): Pay | null {
  const pay = (x: SandboxSessionState) => {
    const st = x.hand?.seats.find((q) => q.playerId === HERO_PLAYER_ID)?.stack;
    if (!st) return null;
    let left = need,
      o = G.clearStagedChips(x);
    for (const d of HIGH_FIRST)
      for (let i = 0; i < st[d] && left >= d; i++) {
        o = G.stageChip(o, d);
        left -= d;
      }
    return left === 0 ? o : null;
  };
  const direct = pay(s);
  if (direct) return { next: direct, swap: null };
  const base = G.clearStagedChips(s);
  if (!base.hand) return null;
  const targets: ExchangeTarget[] = [
    ...base.hand.seats
      .filter((q) => q.playerId !== HERO_PLAYER_ID)
      .map((q) => ({ kind: 'player' as const, playerId: q.playerId })),
    { kind: 'pot' },
  ];
  for (const d of [10, 50, 100] as const)
    for (const get of BREAKS[d])
      for (const target of targets) {
        const n = G.exchangeInHand(base, {
          fromPlayerId: HERO_PLAYER_ID,
          target,
          give: one(d),
          receive: get,
        });
        if (n.hand === base.hand) continue;
        const ok = pay(n);
        if (ok)
          return {
            next: ok,
            swap: {
              who: target.kind === 'pot' ? 'pot' : target.playerId,
              give: one(d),
              get,
            },
          };
      }
  return null;
}
