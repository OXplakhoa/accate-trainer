import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { betAction, buildFixtureDeck, mustApply, mustStartHand } from '../../engine/handTestHelpers';
import { buildCoachReport, createRng } from '../../../src/engine';
import { calculatePotOddsFromSnapshot, extractDecisionSnapshot } from '../../../src/engine/calculator';
import { addChips, CHIP_SET, emptyChips, subtractChips, type ChipCounts } from '../../../src/engine/chips';
import { getRivalSeatMetadata } from '../../../src/engine/rivals';
import type { HandState } from '../../../src/engine/handTypes';
import { calculateCallablePotOdds } from '../../../src/ui/sandbox/callablePot';
import { HeroControls } from '../../../src/ui/sandbox/components/HeroControls';
import {
  createSandboxSession, getHeroActionValidation, HERO_PLAYER_ID, performHeroAction, stageChip, stepOneBotTurn,
  type SandboxSessionState,
} from '../../../src/ui/sandbox';

beforeEach(() => { vi.spyOn(globalThis.performance, 'now').mockReturnValue(0); });
afterEach(() => { vi.restoreAllMocks(); });

const STACK: ChipCounts = Object.freeze({ 5: 10, 10: 10, 50: 0, 100: 0 });

/** Short all-in fixture from coach.test.ts: hero has 10 chips left, villain bets 40. */
function shortAllInRiver(): HandState {
  const ids = ['hero', 'r1', 'r2', 'r3'];
  const seats = ids.map((playerId) => ({
    playerId, stack: playerId === 'hero' ? ({ 5: 3, 10: 0, 50: 0, 100: 0 } as ChipCounts) : STACK,
  }));
  const bank = subtractChips(CHIP_SET, seats.reduce((sum, seat) => addChips(sum, seat.stack), emptyChips()));
  let state = mustStartHand({
    seats, bank, rng: createRng('g3').fork('engine'),
    config: { enablePreflopBetting: true, dealerIndex: 0, tieBreakMode: 'split' },
    fixtures: {
      openerId: 'r1',
      deck: buildFixtureDeck({ playerIds: ids, dealerIndex: 0, holeCardsByPlayer: { hero: 'Ah Jh' }, board: 'As Ks Qs Js Ts' }),
    },
  }).state;
  state = mustApply(state, 'r1', { type: 'check' }).state;
  state = mustApply(state, 'r2', { type: 'fold' }).state;
  state = mustApply(state, 'r3', { type: 'fold' }).state;
  state = mustApply(state, 'hero', { type: 'check' }).state;
  while (state.street !== 'river') state = mustApply(state, state.activePlayerId!, { type: 'check' }).state;
  return mustApply(state, 'r1', betAction(state, 'r1', 40)).state;
}

describe('G5 pot odds use the callable pot', () => {
  it('records callable pot odds in the shared Tournament hand review', () => {
    const hand = shortAllInRiver();
    let session: SandboxSessionState = { ...createSandboxSession({ seed: 'g3', settings: { playerCount: 4 } }), hand };
    session = stageChip(stageChip(session, 5), 5);
    session = performHeroAction(session, 'call');
    const decision = session.lastHandReview?.decisions[0];
    expect(decision).toBeDefined();
    expect(decision!.record.potOdds.requiredEquity).toBe(0.25);
    expect(decision!.record.potOdds.potToCallLabel).toBe('3-to-1');
  });
  it('matches the coach on a short all-in call (25%, not 14.3%)', () => {
    const state = shortAllInRiver();
    const snapshot = extractDecisionSnapshot(state, 'hero');
    expect(calculatePotOddsFromSnapshot(snapshot).requiredEquity).toBeCloseTo(1 / 7, 5);
    const rivals = ['r1', 'r2', 'r3'];
    const coach = buildCoachReport({
      state, heroId: 'hero',
      seatRivalIds: Object.fromEntries(rivals.map((id) => [id, 'cao' as const])),
      rivalSeats: Object.fromEntries(rivals.map((id) => [id, getRivalSeatMetadata('cao')])),
      rng: createRng('g3').fork('coach'), equitySamples: 37, perRivalSamples: 11,
    });
    const odds = calculateCallablePotOdds(state.seats, 'hero', snapshot.potBeforeCall, snapshot.callAmount);
    expect(odds.requiredEquity).toBe(0.25);
    expect(odds.potToCallLabel).toBe('3-to-1');
    expect(odds.requiredEquity).toBe(coach.potOdds!.requiredEquity);
    expect(odds.potToCallLabel).toBe(coach.potOdds!.potToCallLabel);
  });

  it('shows the callable-pot percentage in the Hiện số pill', () => {
    const heroSeat = createSandboxSession({ seed: 'g5-pill', settings: { playerCount: 4 } }).hand!.seats[0]!;
    const render = (callablePot?: number) => renderToStaticMarkup(createElement(HeroControls, {
      heroCards: heroSeat.holeCards, availableStack: heroSeat.stack, stagedChips: emptyChips(),
      validation: {
        isHeroTurn: true, canDeclareOutOfTurn: false, hasBindingDeclaration: false, stagedValue: 0,
        legalActions: {
          canCall: true, callAmount: 10, canFold: true, canCheck: false, canBet: false, canRaise: false,
          betRange: null, raiseRange: null, isCallAllIn: true, streetCap: 50,
        },
        canFold: true, foldNeedsConfirm: false, canCheck: false, canConfirmCall: false, callAmount: 10,
        isCallAllIn: true, canConfirmBet: false, betAmount: null, canConfirmRaise: false, raiseToAmount: null,
        raiseAddedAmount: null, validationHintVi: null, callablePot,
      } as never,
      potValue: 60, streetCap: 50, terminology: 'en-standard', pendingHeroLeave: false, isAwaitingPayout: false,
      isHandComplete: false, canPracticeSpot: false,
      onStageChip: () => undefined, onUnstageChip: () => undefined, onUndoLastChip: () => undefined,
      onClearStaged: () => undefined, onAction: () => undefined, onDeclareOutOfTurn: () => undefined,
      onOpenExchange: () => undefined, onRequestLeave: () => undefined,
    }));
    expect(render(30)).toContain('Pot odds: 25,0%');
    expect(render(undefined)).toContain('Pot odds: 14,3%');
  });
});

describe('G7 panel-vs-review parity covers the Call branch', () => {
  it('review Call EV and pot odds equal the coach report', () => {
    const settings = { playerCount: 5, enabledRivalIds: ['da', 'ca', 'cao', 'soi', 'nong'], enablePreflopBetting: false } as const;
    let calls = 0;
    for (let seed = 0; seed < 12 && calls === 0; seed++) {
      let s: SandboxSessionState = createSandboxSession({ seed: `g7-call-${seed}`, settings: { ...settings } });
      for (let guard = 0; s.phase === 'in-hand' && s.hand?.phase === 'betting' && guard < 200; guard++) {
        if (s.hand.activePlayerId !== HERO_PLAYER_ID) { s = stepOneBotTurn(s); continue; }
        const val = getHeroActionValidation(s);
        if (val.canCheck) { s = performHeroAction(s, 'check'); continue; }
        let staged = s;
        let rem = val.callAmount ?? 0;
        const heroSeat = s.hand.seats.find((x) => x.playerId === HERO_PLAYER_ID)!;
        for (const d of [100, 50, 10, 5] as const) {
          const take = Math.min(heroSeat.stack[d], Math.floor(rem / d));
          for (let k = 0; k < take; k++) staged = stageChip(staged, d);
          rem -= take * d;
        }
        s = rem === 0 && getHeroActionValidation(staged).canConfirmCall
          ? performHeroAction(staged, 'call')
          : performHeroAction(s, 'fold');
      }
      for (const dec of s.lastHandReview?.decisions ?? []) {
        if (dec.record.fromOutOfTurn || dec.record.chosenAction.type !== 'call') continue;
        calls++;
        const seatRivalIds = Object.fromEntries(Object.values(s.seatProfiles)
          .filter((p) => p.rivalId !== null).map((p) => [p.playerId, p.rivalId!]));
        const coach = buildCoachReport({
          state: dec.record.handStateAtDecision, heroId: HERO_PLAYER_ID, seatRivalIds, rivalSeats: {},
          nongTiltState: s.nongTiltStateAtHandStart,
          rng: createRng(s.sessionSeed).fork(`hand-${s.handNumber}`).fork(`coach-${dec.record.decisionIndex}`),
        });
        expect(dec.chosenEv).toBe(coach.ev.call!.ev);
        expect(dec.record.potOdds.requiredEquity).toBe(coach.potOdds!.requiredEquity);
        expect(dec.record.potOdds.potToCallLabel).toBe(coach.potOdds!.potToCallLabel);
      }
    }
    expect(calls).toBeGreaterThan(0);
  });
});
