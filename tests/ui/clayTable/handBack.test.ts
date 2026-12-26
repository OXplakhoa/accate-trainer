import { describe, expect, it } from 'vitest';
import { keepOffer, planNext, sameHand, samePicture } from '../../../src/ui/clayTable/change';
import { SandboxAudioEngine } from '../../../src/ui/sandbox/audio';
import * as G from '../../../src/ui/sandbox/controller';
import { HERO_PLAYER_ID, type SandboxSessionState } from '../../../src/ui/sandbox/types';

const start = (seed: string) => ({
  ...G.createSandboxSession({ seed, settings: { playerCount: 4, coachLevel: 'off' } }),
  deferReview: true,
});

/** hero checks or folds until the hand is over */
function finish(from: SandboxSessionState) {
  let s = from;
  for (let i = 0; i < 400 && s.hand?.phase !== 'complete'; i++) {
    if (s.hand?.phase === 'awaiting-payout') s = G.settleAwaitingPayout(s);
    else if (s.hand?.activePlayerId !== HERO_PLAYER_ID) s = G.stepOneBotTurn(s);
    else {
      const v = G.getHeroActionValidation(s);
      s = G.performHeroAction(s, v.canCheck ? 'check' : 'fold');
    }
  }
  expect(s.hand?.phase).toBe('complete');
  return s;
}

/** a finished hand where the hero has nothing left, as the seat panel would see it */
function broke(): SandboxSessionState {
  const at = G.enterHandBoundary(finish(start('hand-back-1')));
  const b = at.boundary!;
  const seats = b.seats.map((q) =>
    q.playerId === HERO_PLAYER_ID ? { ...q, stack: { 5: 0, 10: 0, 50: 0, 100: 0 } } : q,
  );
  return { ...at, boundary: { ...b, seats } };
}

describe('clay table: a session handed back by the owner', () => {
  it('keeps the all-in playing when only the review or a setting came back', () => {
    const done = finish(start('hand-back-1'));
    expect(done.pendingReview).not.toBeNull();
    expect(samePicture(done, { ...done, pendingReview: null })).toBe(true);
    expect(samePicture(done, G.toggleAudioMute(done))).toBe(true);
  });

  it('sees every move and the seat panel as a change of the table', () => {
    const s = start('hand-back-1');
    const moved =
      s.hand?.activePlayerId === HERO_PLAYER_ID
        ? G.performHeroAction(s, 'fold')
        : G.stepOneBotTurn(s);
    expect(samePicture(s, moved)).toBe(false);
    const done = finish(s);
    expect(samePicture(done, G.enterHandBoundary(done))).toBe(false);
  });

  it('tells hand 1 of a new session from hand 1 of the old one', () => {
    const a = start('hand-back-1'),
      b = start('hand-back-2');
    expect(a.handNumber).toBe(b.handNumber);
    expect(sameHand(a, b)).toBe(false);
  });

  it('keeps a rebuy already taken, with the settings changed after it', () => {
    const at = broke();
    const offer = planNext(at);
    expect(offer.kind).toBe('rebuy');
    if (offer.kind !== 'rebuy') return;
    const gate = offer.apply();
    const kept = keepOffer(gate, { ...G.toggleAudioMute(at), pendingReview: null });
    expect(kept.boundary).toBe(gate.boundary);
    expect(kept.appliedSettings.audio.muted).toBe(!gate.appliedSettings.audio.muted);
    expect(kept.pendingReview).toBeNull();
    // the seat panel starts from the same table, so the rebuy is not offered twice
    expect(G.enterHandBoundary(gate).boundary).toBe(gate.boundary);
    expect(planNext(kept).kind).not.toBe('rebuy');
  });
});

describe('2D table after a stretch on the clay table', () => {
  it('stays silent about events the clay table already played', () => {
    const s = start('hand-back-1');
    const audio = new SandboxAudioEngine(s.appliedSettings.audio);
    s.hand!.timeline.forEach((_, i) => audio.skipTimelineEvent(`1:${i}`));
    const replayed = s.hand!.timeline.filter((e, i) => audio.playTimelineEventOnce(`1:${i}`, e));
    expect(replayed).toEqual([]);
  });
});
