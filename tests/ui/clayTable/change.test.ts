import { describe, expect, it } from 'vitest';
import { chipValue, DENOMINATIONS, emptyChips, type ChipCounts } from '../../../src/engine';
import { planNext, planPay, type Next } from '../../../src/ui/clayTable/change';
import * as G from '../../../src/ui/sandbox/controller';
import { HERO_PLAYER_ID, type SandboxSessionState } from '../../../src/ui/sandbox/types';

type Boundary = NonNullable<SandboxSessionState['boundary']>;
type Seat = Boundary['seats'][number];

const start = (seed: string, playerCount = 4) =>
  G.createSandboxSession({ seed, settings: { playerCount, coachLevel: 'off' } });

/** chips of each denomination in the bank and on every seat */
const totals = (b: Boundary) =>
  DENOMINATIONS.map((d) => b.bank[d] + b.seats.reduce((n, q) => n + q.stack[d], 0));

/** plays hero as check, else call through planPay */
function playHand(from: SandboxSessionState) {
  let s = from;
  let calls = 0;
  for (let i = 0; i < 400 && s.hand && s.hand.phase !== 'complete'; i++) {
    if (s.hand.phase === 'awaiting-payout') {
      s = G.settleAwaitingPayout(s);
      continue;
    }
    if (s.hand.activePlayerId !== HERO_PLAYER_ID) {
      s = G.stepOneBotTurn(s);
      continue;
    }
    const v = G.getHeroActionValidation(s);
    if (v.canCheck) {
      s = G.performHeroAction(G.clearStagedChips(s), 'check');
      continue;
    }
    const need = v.callAmount ?? 0;
    const pay = planPay(s, need);
    if (!pay) {
      s = G.performHeroAction(G.clearStagedChips(s), 'fold');
      continue;
    }
    expect(chipValue(pay.next.stagedChips)).toBe(need);
    if (pay.swap) expect(chipValue(pay.swap.give)).toBe(chipValue(pay.swap.get));
    const after = G.performHeroAction(pay.next, 'call');
    expect(after.hand).not.toBe(pay.next.hand);
    calls++;
    s = after;
  }
  expect(s.hand?.phase).toBe('complete');
  return { s, calls };
}

/** the table between two hands, with the stacks replaced and the bank balanced to match */
function withStacks(stack: (q: Seat) => ChipCounts): SandboxSessionState {
  const at = G.enterHandBoundary(playHand(start('clay-change-1')).s);
  const b = at.boundary!;
  const all = totals(b);
  const seats = b.seats.map((q) => ({ ...q, stack: stack(q) }));
  const bank = { ...b.bank };
  DENOMINATIONS.forEach((d, i) => {
    bank[d] = all[i]! - seats.reduce((n, q) => n + q.stack[d], 0);
    expect(bank[d]).toBeGreaterThanOrEqual(0);
  });
  return { ...at, boundary: { ...b, seats, bank } };
}
const chips = (c: Partial<ChipCounts>): ChipCounts => ({ ...emptyChips(), ...c });
const heroOnly = (c: Partial<ChipCounts>) =>
  withStacks((q) => (q.playerId === HERO_PLAYER_ID ? chips(c) : q.stack));

/** takes every offer until the hand starts or nothing is left to offer */
function settle(at: SandboxSessionState) {
  const kinds: Next['kind'][] = [];
  let s = at;
  let p = planNext(s);
  while ((p.kind === 'swap' || p.kind === 'rebuy') && kinds.length < 12) {
    kinds.push(p.kind);
    if (p.kind === 'swap') expect(chipValue(p.give)).toBe(chipValue(p.get));
    const after = p.apply();
    expect(totals(after.boundary!)).toEqual(
      totals((s.phase === 'between-hands' ? s : G.enterHandBoundary(s)).boundary!),
    );
    s = after;
    p = planNext(s);
  }
  return { kinds, last: p };
}

describe('clay table: between two hands', () => {
  it('goes straight on when every seat can pay the ante', () => {
    const p = planNext(playHand(start('clay-change-1')).s);
    expect(p.kind).toBe('go');
    if (p.kind === 'go') expect(p.next.phase).toBe('in-hand');
  });

  it('offers a rebuy only when the hero has nothing left', () => {
    expect(planNext(heroOnly({})).kind).toBe('rebuy');
    expect(settle(heroOnly({})).last.kind).toBe('go');
    expect(planNext(heroOnly({ 5: 9 })).kind).toBe('go');
  });

  it('offers the hero a swap when no 5 is left for the ante, without touching the session', () => {
    const at = heroOnly({ 10: 1, 100: 2 });
    const before = totals(at.boundary!);
    const p = planNext(at);
    expect(p).toMatchObject({ kind: 'swap', hero: true });
    expect(totals(at.boundary!)).toEqual(before);
    expect(settle(at).last.kind).toBe('go');
  });

  it('lets the hero break chips for rivals who have no 5', () => {
    const at = withStacks((q) =>
      q.playerId === HERO_PLAYER_ID ? chips({ 5: 40, 10: 10, 50: 2 }) : chips({ 50: 3, 10: 2 }),
    );
    expect(planNext(at)).toMatchObject({ kind: 'swap', hero: false });
    expect(settle(at).last.kind).toBe('go');
  });

  it('says it is stuck when nobody holds a 5, instead of looping', () => {
    expect(planNext(withStacks(() => chips({ 100: 2 }))).kind).toBe('stuck');
  });
});

describe('clay table: paying a call', () => {
  it('breaks a big chip only when the exact amount does not fit', () => {
    let s = start('clay-pay-1');
    for (let i = 0; i < 100 && s.hand?.activePlayerId !== HERO_PLAYER_ID; i++)
      s = G.stepOneBotTurn(s);
    const hand = s.hand!;
    const hold = (c: Partial<ChipCounts>): SandboxSessionState => ({
      ...s,
      hand: {
        ...hand,
        seats: hand.seats.map((q) =>
          q.playerId === HERO_PLAYER_ID ? { ...q, stack: chips(c) } : q,
        ),
      },
    });
    expect(planPay(hold({ 5: 1, 10: 2 }), 25)).toMatchObject({ swap: null });
    const broken = planPay(hold({ 50: 1 }), 20);
    expect(broken?.swap?.give).toEqual(chips({ 50: 1 }));
    expect(chipValue(broken!.swap!.get)).toBe(50);
    expect(chipValue(broken!.next.stagedChips)).toBe(20);
    expect(planPay(hold({ 5: 1 }), 20)).toBeNull();
  });

  it('pays every call over many seeded hands and always reaches the next one', () => {
    let calls = 0;
    for (const [seed, players] of [
      ['clay-many-1', 4],
      ['clay-many-2', 6],
    ] as const) {
      let s = start(seed, players);
      for (let h = 0; h < 4; h++) {
        const played = playHand(s);
        calls += played.calls;
        const { last } = settle(played.s);
        expect(last.kind).toBe('go');
        if (last.kind !== 'go') return;
        s = last.next;
      }
    }
    expect(calls).toBeGreaterThan(0);
  }, 20_000);
});
