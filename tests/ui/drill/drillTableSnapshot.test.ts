import { describe, expect, it } from 'vitest';
import {
  checkHandInvariants,
  checkInv1,
  chipValue,
  DENOMINATIONS,
  getLegalActions,
  isRivalId,
  RIVAL_IDS,
  type BettingAction,
  type HandState,
} from '../../../src/engine';
import {
  buildFixtureDrillSpot,
  createDrillSession,
  createDrillSpotFromHandState,
  generateDrillSpot,
  selectPhysicalChipsForAmount,
  submitLevel3Decision,
} from '../../../src/engine/drill';
import { buildDrillTableSnapshot } from '../../../src/ui/drill/drillTableSnapshot';
import { createSandboxSession, stepOneBotTurn } from '../../../src/ui/sandbox/controller';
import { HERO_PLAYER_ID } from '../../../src/ui/sandbox/types';

function assertSnapshotChipInvariants(
  handState: HandState,
  snapshot: ReturnType<typeof buildDrillTableSnapshot>,
) {
  expect(snapshot.live).toBeDefined();
  const live = snapshot.live!;

  // Engine invariants INV-1 and INV-2 on source HandState
  const handInv = checkHandInvariants(handState);
  expect(handInv.ok).toBe(true);
  expect(handInv.inv1.ok).toBe(true);
  expect(handInv.inv2.ok).toBe(true);

  // Snapshot preserves exact per-denomination stacks & pot (INV-1)
  const snapshotStacks = live.seats.map((s) => s.stackChips);
  expect(checkInv1([...snapshotStacks, live.potChips, handState.bank]).ok).toBe(true);
  expect(chipValue(live.potChips)).toBe(snapshot.pot);
  for (const denom of DENOMINATIONS) {
    expect(live.potChips[denom]).toBe(handState.pot[denom]);
  }
}

function advanceSandboxToHeroTurn(playerCount: number, seed: string) {
  let session = createSandboxSession({
    seed,
    settings: {
      playerCount,
      enabledRivalIds: RIVAL_IDS.slice(0, playerCount - 1),
      allowOutOfTurn: false,
    },
  });
  let guard = 0;
  while (
    session.phase === 'in-hand' &&
    session.hand !== null &&
    session.hand.phase === 'betting' &&
    session.hand.activePlayerId !== HERO_PLAYER_ID &&
    guard < 200
  ) {
    session = stepOneBotTurn(session);
    guard += 1;
  }
  return session;
}

describe('buildDrillTableSnapshot', () => {
  it('conserves per-denomination chips (INV-1) and maps unique seat IDs across 4 to 10 seats', () => {
    const counts = [4, 6, 7, 10] as const;

    for (const playerCount of counts) {
      let heroHand: HandState | null = null;
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const session = advanceSandboxToHeroTurn(playerCount, `p6-snap-${playerCount}-${attempt}`);
        if (
          session.hand !== null &&
          session.hand.phase === 'betting' &&
          session.hand.activePlayerId === HERO_PLAYER_ID
        ) {
          heroHand = session.hand;
          break;
        }
      }
      expect(heroHand).not.toBeNull();

      const spot = createDrillSpotFromHandState({
        hand: heroHand!,
        heroId: HERO_PLAYER_ID,
        seed: `p6-drill-spot-${playerCount}`,
        conceptId: 'pot-odds',
      });

      const snapshot = buildDrillTableSnapshot({
        spot,
        handState: spot.handState,
        showShowdownCards: false,
        reducedMotion: false,
      });

      assertSnapshotChipInvariants(spot.handState, snapshot);
      const live = snapshot.live!;
      expect(live.seats).toHaveLength(playerCount);
      expect(live.occupiedRivals).toHaveLength(playerCount - 1);

      // Unique seat IDs: exactly 1 hero + (N-1) unique valid RivalIds matching occupiedRivals
      const seatIds = live.seats.map((s) => s.id);
      expect(new Set(seatIds).size).toBe(playerCount);
      expect(seatIds).toContain('hero');
      for (const rivalId of live.occupiedRivals) {
        expect(isRivalId(rivalId)).toBe(true);
        expect(seatIds).toContain(rivalId);
      }

      // Zero hidden-card leaks while showShowdownCards === false
      for (const seat of live.seats) {
        if (seat.id === 'hero') {
          expect(seat.revealedCards).toHaveLength(2);
        } else {
          expect(seat.revealedCards).toBeNull();
        }
      }
      expect(snapshot.heroCards).toHaveLength(2);
    }
  });

  it('never leaks opponent hole cards during answering and reveals showdown rivals only when showShowdownCards is true', () => {
    const spot = buildFixtureDrillSpot('h1-step7');
    const answeringSnapshot = buildDrillTableSnapshot({
      spot,
      handState: spot.handState,
      showShowdownCards: false,
      reducedMotion: true,
    });
    assertSnapshotChipInvariants(spot.handState, answeringSnapshot);
    for (const seat of answeringSnapshot.live!.seats) {
      if (seat.id === 'hero') {
        expect(seat.revealedCards).toHaveLength(2);
      } else {
        expect(seat.revealedCards).toBeNull();
      }
    }

    // Complete a hand via Level 3 Call so it reaches showdown cleanly
    const session = createDrillSession(spot, 3);
    const legal = getLegalActions(spot.handState)!;
    let action: BettingAction;
    if (legal.canCall && legal.callAmount !== null) {
      const heroSeat = spot.handState.seats.find((s) => s.playerId === spot.heroId)!;
      const chips = selectPhysicalChipsForAmount(heroSeat.stack, legal.callAmount)!;
      action = { type: 'call', chips };
    } else {
      action = { type: 'check' };
    }

    const completed = submitLevel3Decision(session, {
      action,
      responseTimeMs: 3200,
      timedOut: false,
      sequenceIndex: 1,
      autoCompleteHand: true,
    });
    expect(completed.ok).toBe(true);
    if (!completed.ok) {
      return;
    }

    const completedHand = completed.session.postHandFeedback!.completedHandState;
    expect(completedHand.phase).toBe('complete');

    // Even with a completed HandState, showShowdownCards: false must still suppress opponent cards
    const hiddenCompleted = buildDrillTableSnapshot({
      spot,
      handState: completedHand,
      showShowdownCards: false,
      reducedMotion: false,
    });
    for (const seat of hiddenCompleted.live!.seats) {
      if (seat.id !== 'hero') {
        expect(seat.revealedCards).toBeNull();
      }
    }

    // With showShowdownCards: true, showdown-eligible non-folded rivals reveal their 2 hole cards
    const showdownSnapshot = buildDrillTableSnapshot({
      spot,
      handState: completedHand,
      showShowdownCards: true,
      reducedMotion: false,
    });
    assertSnapshotChipInvariants(completedHand, showdownSnapshot);
    expect(showdownSnapshot.board).toHaveLength(completedHand.board.length);

    if (completedHand.outcome?.kind === 'showdown') {
      const revealedNonHero = showdownSnapshot.live!.seats.filter(
        (s) => s.id !== 'hero' && s.revealedCards !== null,
      );
      expect(revealedNonHero.length).toBeGreaterThan(0);
      for (const seat of revealedNonHero) {
        expect(seat.revealedCards).toHaveLength(2);
      }
      for (const seat of showdownSnapshot.live!.seats) {
        if (seat.status === 'folded' && seat.id !== 'hero') {
          expect(seat.revealedCards).toBeNull();
        }
      }
    }
  });

  it('preserves Nong tilt state and handles deterministic generated spots', () => {
    const tiltSpot = buildFixtureDrillSpot('nong-tilt-spot');
    const tiltSnap = buildDrillTableSnapshot({
      spot: tiltSpot,
      handState: tiltSpot.handState,
      showShowdownCards: false,
      reducedMotion: false,
    });
    assertSnapshotChipInvariants(tiltSpot.handState, tiltSnap);
    expect(tiltSnap.live!.nongTilted).toBe(true);
    expect(tiltSnap.live!.occupiedRivals).toContain('nong');

    const generatedSpot = generateDrillSpot({
      seed: 'p6-deterministic-spot-42',
      conceptId: 'outs',
    });
    const genSnap = buildDrillTableSnapshot({
      spot: generatedSpot,
      handState: generatedSpot.handState,
      showShowdownCards: false,
      reducedMotion: false,
    });
    assertSnapshotChipInvariants(generatedSpot.handState, genSnap);
    expect(genSnap.live!.activePlayerName).toBe('Bạn (Hero)');
  });
});
