import { describe, expect, it } from 'vitest';
import { createXidachController, translateEventsToSteps } from '../../../src/ui/xidach/controller';
import { formatHandEvaluationVi, type XiDachEvent } from '../../../src/xidach';

describe('xidach UI controller (publicView-only, event queue, dealer flow)', () => {
  it('redacts rival hidden cards and collapses unrevealed rival busts to identical seat-done steps', () => {
    const bustEvents: XiDachEvent[] = [
      { type: 'hit', seatId: 'ca', card: { rank: 10, suit: 's' }, cardCount: 3 },
      { type: 'bust', seatId: 'ca', total: 24, burned: false },
      { type: 'turn', seatId: 'cao', role: 'player' },
    ];
    const standEvents: XiDachEvent[] = [
      { type: 'hit', seatId: 'ca', card: { rank: 2, suit: 's' }, cardCount: 3 },
      { type: 'stand', seatId: 'ca' },
      { type: 'turn', seatId: 'cao', role: 'player' },
    ];

    const bustSteps = translateEventsToSteps(bustEvents, 'nong', false);
    const standSteps = translateEventsToSteps(standEvents, 'nong', false);

    // Every single playback step emitted for a busted rival must be byte-identical to a stood rival.
    expect(bustSteps).toEqual(standSteps);
    expect(bustSteps[0]).toEqual({ kind: 'hit', seatId: 'ca', card: null, cardCount: 3 });
    expect(bustSteps[1]).toEqual({ kind: 'seat-done', seatId: 'ca' });
  });

  it('gives a rival the same steps for ngũ linh and for a bust on the fifth card', () => {
    const hit: XiDachEvent = { type: 'hit', seatId: 'ca', card: { rank: 2, suit: 's' }, cardCount: 5 };
    const turn: XiDachEvent = { type: 'turn', seatId: 'cao', role: 'player' };
    const fiveCard = translateEventsToSteps([hit, turn], 'nong', false);
    const bust = translateEventsToSteps(
      [hit, { type: 'bust', seatId: 'ca', total: 24, burned: false }, turn],
      'nong',
      false,
    );
    expect(fiveCard).toEqual(bust);
    expect(fiveCard.map((s) => s.kind)).toEqual(['hit', 'seat-done', 'turn']);
  });

  it('plays a complete round as player, remembers bet, and rotates dealer after roundsPerDealer', () => {
    const ctrl = createXidachController({
      seed: 'player-flow-1',
      settings: { seatCount: 6, roundsPerDealer: 3 },
    });

    const initial = ctrl.getState();
    expect(initial.phase).toBe('betting');
    expect(initial.seats).toHaveLength(6);
    expect(initial.dealerSeatId).toBe('ca');
    expect(initial.dealerRoundIndex).toBe(1);

    ctrl.setHeroBet(50);
    expect(ctrl.getState().heroBet).toBe(50);

    ctrl.startRound();
    // Deal happens card by card (12 deal-card steps for 6 seats).
    let dealSteps = 0;
    while (ctrl.peekNextStep()?.kind === 'deal-card') {
      const step = ctrl.consumeNextStep()!;
      expect(step.kind).toBe('deal-card');
      if (step.kind === 'deal-card' && step.seatId !== 'hero') {
        expect(step.card).toBeNull();
      }
      dealSteps += 1;
    }
    expect(dealSteps).toBe(12);

    // Finish the round automatically (hero hits below 17, stands from 17).
    let guard = 0;
    while (ctrl.getState().phase !== 'round-end' && guard < 200) {
      guard += 1;
      if (ctrl.hasPendingSteps()) {
        ctrl.consumeNextStep();
        continue;
      }
      const st = ctrl.getState();
      if (st.canHeroAct) {
        const canStand = st.legalActions.some((a) => a.type === 'stand');
        ctrl.performHeroAction(canStand ? { type: 'stand' } : { type: 'hit' });
      } else {
        ctrl.stepBotTurn();
      }
    }

    const endState = ctrl.getState();
    expect(endState.phase).toBe('round-end');
    expect(endState.summary).not.toBeNull();
    // Chip conservation across all 6 seats (6 * 500 = 3000).
    expect(endState.seats.reduce((sum, s) => sum + s.stack, 0)).toBe(3000);

    ctrl.prepareNextRound();
    const round2 = ctrl.getState();
    expect(round2.phase).toBe('betting');
    expect(round2.heroBet).toBe(50);
    expect(round2.dealerSeatId).toBe('ca');
    expect(round2.dealerRoundIndex).toBe(2);
  });

  it('supports hero as dealer: check one player, reveal dealer hand, draw, then check the rest', () => {
    const ctrl = createXidachController({
      seed: 'dealer-flow-1',
      settings: { seatCount: 4, forcedHand: 'dealer-16' },
      initialDealerSeatId: 'hero',
    });

    ctrl.startRound();
    ctrl.drainAllSteps();

    // Let bots finish their player turns.
    let guard = 0;
    while (ctrl.getState().activeSeatId !== 'hero' && guard < 100) {
      guard += 1;
      if (ctrl.hasPendingSteps()) ctrl.drainAllSteps();
      else ctrl.stepBotTurn();
    }

    const dealerTurn = ctrl.getState();
    expect(dealerTurn.canHeroAct).toBe(true);
    expect(dealerTurn.dealerSeatId).toBe('hero');
    expect(dealerTurn.dealerRevealed).toBe(false);
    expect(dealerTurn.checkableSeatIds.length).toBeGreaterThanOrEqual(2);
    expect(dealerTurn.advice?.role).toBe('dealer');

    // Step 1: Check ONE player first.
    const firstTarget = dealerTurn.checkableSeatIds[0]!;
    ctrl.performHeroAction({ type: 'check', targetSeatIds: [firstTarget] });
    ctrl.drainAllSteps();

    const afterFirstCheck = ctrl.getState();
    expect(afterFirstCheck.phase).toBe('playing');
    expect(afterFirstCheck.dealerRevealed).toBe(true);
    expect(afterFirstCheck.seats.find((s) => s.seatId === firstTarget)?.status).toBe('settled');
    expect(afterFirstCheck.seats.find((s) => s.seatId === firstTarget)?.revealed).toBe(true);
    expect(afterFirstCheck.canHeroAct).toBe(true);

    // Step 2: Dealer still draws a card after revealing.
    ctrl.performHeroAction({ type: 'hit' });
    ctrl.drainAllSteps();

    // Step 3: If dealer did not bust on that draw, check all remaining players.
    if (ctrl.getState().phase === 'playing') {
      ctrl.performHeroAction({ type: 'checkAll' });
      ctrl.drainAllSteps();
    }

    const finished = ctrl.getState();
    expect(finished.phase).toBe('round-end');
    expect(finished.summary).not.toBeNull();
    expect(finished.seats.reduce((sum, s) => sum + s.stack, 0)).toBe(2000);
  });

  it('explains the result with the dealer hand that settled it, not cards drawn afterwards', () => {
    // In this seed 'ca' checks the hero on 16 or more, then draws again before checking the rest.
    const ctrl = createXidachController({
      seed: 'late-draw-11',
      settings: { seatCount: 6 },
      initialDealerSeatId: 'ca',
    });
    ctrl.startRound();
    let atCheck = '';
    for (let guard = 0; ctrl.getState().phase !== 'round-end' && guard < 300; guard += 1) {
      if (ctrl.hasPendingSteps()) {
        const step = ctrl.consumeNextStep();
        if (step?.kind === 'settle' && step.seatId === 'hero' && step.dealerEvaluation) {
          atCheck = formatHandEvaluationVi(step.dealerEvaluation);
        }
        continue;
      }
      const st = ctrl.getState();
      if (st.canHeroAct) {
        const canStand = st.legalActions.some((x) => x.type === 'stand');
        ctrl.performHeroAction(canStand ? { type: 'stand' } : { type: 'hit' });
      } else ctrl.stepBotTurn();
    }
    const end = ctrl.getState();
    const last = end.seats.find((x) => x.seatId === 'ca')!.evaluation!;
    expect(formatHandEvaluationVi(last)).not.toBe(atCheck);
    expect(end.summary?.detail).toContain(`Cái ${atCheck} lúc xét`);
  });

  it('tops up any 0-chip player to 500 before the next round with a Vietnamese notice', () => {
    const ctrl = createXidachController({
      seed: 'rebuy-1',
      settings: { seatCount: 2, forcedHand: 'xi-ban', xiBanMultiplier: 2 },
      initialDealerSeatId: 'ca',
    });

    // Hero bets entire 500 stack? We can only bet up to 500 via setHeroBet(500).
    // With xì bàn 2x, owed = 1000, dealer 'ca' (stack 500) pays 500 and hits 0!
    ctrl.setHeroBet(500);
    ctrl.startRound();
    ctrl.drainAllSteps();

    const ended = ctrl.getState();
    expect(ended.phase).toBe('round-end');
    expect(ended.seats.find((s) => s.seatId === 'ca')?.stack).toBe(0);

    const { reboughtSeatIds } = ctrl.prepareNextRound();
    expect(reboughtSeatIds).toEqual(['ca']);
    const next = ctrl.getState();
    expect(next.seats.find((s) => s.seatId === 'ca')?.stack).toBe(500);
    expect(next.rebuyNotice).toContain('Cá');
    expect(next.rebuyNotice).toContain('500');
  });

  it('keeps the dealer hand hidden while a rival natural is paid before anyone has acted', () => {
    let checked = 0;
    for (let n = 0; n < 60 && checked < 3; n += 1) {
      const ctrl = createXidachController({ seed: `natural-${n}`, settings: { seatCount: 6 } });
      ctrl.startRound();
      ctrl.drainAllSteps();
      const st = ctrl.getState();
      const paidEarly = st.seats.some((s) => !s.isDealer && s.settlement);
      if (!paidEarly || st.phase !== 'playing') continue;
      checked += 1;
      const dealer = st.seats.find((s) => s.isDealer);
      expect(dealer?.revealed).toBe(false);
      expect(dealer?.evaluation).toBeNull();
      expect((dealer?.cards ?? []).every((card) => card === null)).toBe(true);
    }
    expect(checked).toBe(3);
  });

  it('applies rule and seat count changes from the next round without mutating an active round', () => {
    const ctrl = createXidachController({
      seed: 'rules-pending-1',
      settings: { seatCount: 6, roundsPerDealer: 3 },
    });

    ctrl.startRound();
    ctrl.drainAllSteps();
    expect(ctrl.getState().seats).toHaveLength(6);

    ctrl.updateSettings({ seatCount: 4, xiBanMultiplier: 2, dealerMode: 'fixed' });
    // Still 6 seats during the active round.
    expect(ctrl.getState().seats).toHaveLength(6);
    expect(ctrl.getState().rules.payouts.xiBan).toBe(3);

    // Finish round and move to next round.
    let guard = 0;
    while (ctrl.getState().phase !== 'round-end' && guard < 200) {
      guard += 1;
      if (ctrl.hasPendingSteps()) ctrl.drainAllSteps();
      else if (ctrl.getState().canHeroAct) {
        const canStand = ctrl.getState().legalActions.some((a) => a.type === 'stand');
        ctrl.performHeroAction(canStand ? { type: 'stand' } : { type: 'hit' });
      } else {
        ctrl.stepBotTurn();
      }
    }

    ctrl.prepareNextRound();
    const next = ctrl.getState();
    expect(next.seats).toHaveLength(4);
    expect(next.rules.payouts.xiBan).toBe(2);
    expect(next.dealerMode).toBe('fixed');
  });
});
