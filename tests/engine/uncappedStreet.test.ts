import { describe, expect, it } from 'vitest';
import { initialDistribution } from '../../src/engine/bank';
import { addChips, chipValue, subtractChips } from '../../src/engine/chips';
import { getLegalActions, startHand } from '../../src/engine/hand';
import { UNCAPPED_STREET_LIMIT, formatStreetCap } from '../../src/engine/handTypes';
import { RIVAL_IDS, buildRivalDecisionInput, decideRivalAction } from '../../src/engine/rivals';
import { createRng } from '../../src/engine/rng';
import {
  assertHandInvariants,
  betAction,
  buildFixtureDeck,
  callAction,
  mustApply,
  mustRejectAction,
  mustStartHand,
  pickChips,
  raiseAction,
  stackValueOf,
} from './handTestHelpers';

const IDS = ['A', 'B', 'C', 'D'];

function table(options: { uncapped?: boolean; preflop?: boolean; shortB?: number } = {}) {
  const init = initialDistribution(4);
  const givenUp = options.shortB ? pickChips(init.perPlayer, options.shortB) : null;
  return mustStartHand({
    seats: IDS.map((playerId) => ({
      playerId,
      stack: playerId === 'B' && givenUp ? subtractChips(init.perPlayer, givenUp) : init.perPlayer,
    })),
    bank: givenUp ? addChips(init.bank, givenUp) : init.bank,
    rng: createRng('uncapped-seed'),
    config: {
      dealerIndex: 3,
      enablePreflopBetting: options.preflop ?? false,
      preflopCap: 20,
      ...(options.uncapped === undefined ? {} : { uncapped: options.uncapped }),
    },
    fixtures: {
      deck: buildFixtureDeck({
        playerIds: IDS,
        dealerIndex: 3,
        holeCardsByPlayer: { A: 'As Ad', B: 'Kh Kd', C: 'Jh Td', D: '8c 7c' },
        board: '2s 5h 9c 3d Js',
      }),
      openerId: 'A',
    },
  }).state;
}

describe('uncapped street option (D53)', () => {
  it('stays off by default, so the cap is 50 and a deep stack cannot go all-in', () => {
    const state = table();
    expect(getLegalActions(state)?.betRange?.max).toBe(50);
    mustRejectAction(state, 'A', betAction(state, 'A', 495), 'invalid-amount');
  });

  it('rejects a config whose uncapped flag is not a boolean', () => {
    const init = initialDistribution(4);
    const res = startHand({
      seats: IDS.map((playerId) => ({ playerId, stack: init.perPlayer })),
      bank: init.bank,
      rng: createRng('x'),
      config: { dealerIndex: 3, uncapped: 'yes' as unknown as boolean },
    });
    expect(res.ok ? null : res.code).toBe('invalid-config');
  });

  it('lets a full stack go in on the flop and pays the whole pot', () => {
    let state = table({ uncapped: true });
    expect(state.streetCap).toBe(UNCAPPED_STREET_LIMIT);
    expect(getLegalActions(state)?.betRange?.max).toBe(495);

    state = mustApply(state, 'A', betAction(state, 'A', 495)).state;
    expect(stackValueOf(state, 'A')).toBe(0);
    state = mustApply(state, 'B', callAction(state, 'B')).state;
    state = mustApply(state, 'C', { type: 'fold' }).state;
    state = mustApply(state, 'D', { type: 'fold' }).state;

    expect(state.phase).toBe('complete');
    expect(stackValueOf(state, 'A')).toBe(20 + 495 * 2);
    expect(stackValueOf(state, 'B')).toBe(0);
  });

  it('raises past 50 and gives back what a shorter stack cannot match', () => {
    let state = table({ uncapped: true, shortB: 300 });
    state = mustApply(state, 'A', betAction(state, 'A', 100)).state;
    state = mustApply(state, 'B', raiseAction(state, 'B', 195)).state;
    state = mustApply(state, 'C', { type: 'fold' }).state;
    state = mustApply(state, 'D', { type: 'fold' }).state;
    state = mustApply(state, 'A', callAction(state, 'A')).state;

    expect(state.phase).toBe('complete');
    expect(stackValueOf(state, 'A')).toBe(495 - 195 + 20 + 195 * 2);
    expect(stackValueOf(state, 'B')).toBe(0);
  });

  it('also lifts the preflop cap', () => {
    const state = table({ uncapped: true, preflop: true });
    expect(state.street).toBe('preflop');
    expect(getLegalActions(state)?.betRange?.max).toBe(495);
  });

  it('shows words instead of the internal limit', () => {
    expect(formatStreetCap(50)).toBe('50');
    expect(formatStreetCap(UNCAPPED_STREET_LIMIT)).not.toContain('6500');
  });

  it('rivals finish every uncapped hand legally and do not shove at random', () => {
    const init = initialDistribution(4);
    let decisions = 0;
    let shoves = 0;
    for (let h = 0; h < 150; h++) {
      const rivalOf = new Map(IDS.map((id, i) => [id, RIVAL_IDS[(h + i) % RIVAL_IDS.length]!]));
      let state = mustStartHand({
        seats: IDS.map((playerId) => ({ playerId, stack: init.perPlayer })),
        bank: init.bank,
        rng: createRng(`uncapped-deal-${h}`),
        config: { dealerIndex: h % 4, uncapped: true },
      }).state;
      for (let step = 0; state.phase === 'betting' && state.activePlayerId !== null; step++) {
        expect(step).toBeLessThan(200);
        const id = state.activePlayerId;
        const dto = buildRivalDecisionInput(state, id, { rivalId: rivalOf.get(id)! });
        const { action } = decideRivalAction(dto, createRng(`uncapped-act-${h}-${step}`));
        const before = stackValueOf(state, id);
        state = mustApply(state, id, action).state;
        decisions += 1;
        const opened = action.type === 'bet' || action.type === 'raise';
        if (opened && before > 200 && chipValue(action.chips) === before) shoves += 1;
      }
      expect(state.phase).toBe('complete');
      assertHandInvariants(state);
    }
    expect(shoves / decisions).toBeLessThan(0.03);
  });
});
