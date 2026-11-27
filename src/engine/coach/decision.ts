import { extractDecisionSnapshot, type OpponentRangeInput } from '../calculator';
import { extractPublicTimelineForState, findPrimaryRivalSeat } from '../drill/solver';
import { calculatePots } from '../pots';
import { estimateRivalRange, inferPublicActionFromTimeline, type RivalRangeEstimate } from '../rivals';
import type { CoachInput, CoachPublicInput } from './types';

/** The only boundary at which Coach accesses a hand state. */
export function prepareCoachDecision(input: CoachInput | CoachPublicInput) {
  const { heroId, seatRivalIds, rivalSeats, nongTiltState } = input;
  const snapshot = 'state' in input
    ? extractDecisionSnapshot(input.state, heroId, { includePublicSeats: true })
    : input.snapshot;
  const publicTimeline = 'state' in input ? extractPublicTimelineForState(input.state) : input.publicTimeline;
  if (snapshot.heroId !== heroId) {
    throw new Error('Coach snapshot hero does not match the requested hero.');
  }
  if (snapshot.legalActions === null || snapshot.activeOpponentCount === 0) {
    throw new Error('Coach requires an active hero decision with a contesting opponent.');
  }

  const { playerId: primaryPlayerId } = findPrimaryRivalSeat(
    { street: snapshot.street, seats: snapshot.publicSeats },
    heroId,
    publicTimeline,
  );
  // A fold declared out of turn can still be cancelled. Only an executed fold
  // removes a rival from the pot. A declared fold would give the estimator an empty range.
  const rangeTimeline = publicTimeline.filter(
    (event) => event.type !== 'out-of-turn-declared' || event.action.type !== 'fold',
  );
  const declaredFolds = new Set(publicTimeline.flatMap((event) =>
    event.type === 'out-of-turn-declared' && event.action.type === 'fold' && event.street === snapshot.street
      ? [event.playerId]
      : [],
  ));
  const rangeByProfileAndAction = new Map<string, RivalRangeEstimate>();
  const rivals = snapshot.publicSeats
    .filter((seat) => seat.playerId !== heroId && seat.status !== 'folded')
    .map((seat) => {
      const { playerId } = seat;
      const metadata = Object.hasOwn(rivalSeats, playerId) ? rivalSeats[playerId] : undefined;
      const rivalId = (Object.hasOwn(seatRivalIds, playerId) ? seatRivalIds[playerId] : undefined)
        ?? metadata?.rivalId ?? 'cao';
      const action = inferPublicActionFromTimeline(rangeTimeline, playerId, snapshot.street);
      // The other estimator inputs are common to all seats in this decision.
      const rangeKey = JSON.stringify([rivalId, seat.stackValue, action]);
      let estimate = rangeByProfileAndAction.get(rangeKey);
      if (estimate === undefined) {
        estimate = estimateRivalRange({
          rivalId,
          action,
          board: snapshot.board,
          street: snapshot.street,
          streetCap: snapshot.streetCap,
          tiltState: rivalId === 'nong' ? nongTiltState : undefined,
          blockers: snapshot.heroCards,
          context: {
            opponentCount: snapshot.activeOpponentCount,
            stackValue: seat.stackValue,
            potValue: snapshot.potBeforeCall,
            positionLabelVi: snapshot.position.label,
          },
        });
        rangeByProfileAndAction.set(rangeKey, estimate);
      }
      const range: OpponentRangeInput = {
        opponentId: playerId,
        label: `${estimate.name} (${estimate.styleLabel})`,
        combos: estimate.combos,
      };
      const rangeSummaryVi = declaredFolds.has(playerId)
        ? `${estimate.descriptionVi} Ghế đã hô fold nhưng vẫn còn trong ván ở lượt này.`
        : estimate.descriptionVi;
      return { playerId, rivalId, range, rangeSummaryVi };
    });
  const primaryRival = rivals.find((rival) => rival.playerId === primaryPlayerId)!;

  const heroBeforeCall = snapshot.publicSeats.find((seat) => seat.playerId === heroId)!.totalContribution;
  const contributions = snapshot.publicSeats.map((seat) => ({
    playerId: seat.playerId,
    amount: seat.totalContribution + (seat.playerId === heroId ? snapshot.callAmount : 0),
    folded: seat.status === 'folded',
  }));
  const { pots: calledPots, uncalledRefund } = calculatePots(contributions);
  const contributionById = new Map(contributions.map(({ playerId, amount }) => [playerId, amount]));
  let heroAddedSoFar = 0;
  const pots = calledPots.map(({ index, amount, eligiblePlayerIds }) => {
    const heroEligible = eligiblePlayerIds.includes(heroId);
    // The smallest matched total among a pot's eligible players is its upper level.
    const heroAddedThroughPot = heroEligible
      ? Math.max(0, Math.min(...eligiblePlayerIds.map((id) => contributionById.get(id)!)) - heroBeforeCall)
      : heroAddedSoFar;
    const heroAddedAmount = heroAddedThroughPot - heroAddedSoFar;
    heroAddedSoFar = heroAddedThroughPot;
    return {
      potId: index === 0 ? 'main' : `side-${index}`,
      labelVi: index === 0 ? 'Pot chính' : `Pot phụ ${index}`,
      potBeforeCall: amount - heroAddedAmount,
      heroAddedAmount,
      heroEligible,
      eligibleOpponentIds: Object.freeze(eligiblePlayerIds.filter((id) => id !== heroId)),
    };
  });
  if (uncalledRefund !== null && uncalledRefund.playerId !== heroId) {
    pots.push({
      potId: 'uncalled-refund',
      labelVi: 'Chip hoàn lại do chưa được theo',
      potBeforeCall: uncalledRefund.amount,
      heroAddedAmount: 0,
      heroEligible: false,
      eligibleOpponentIds: Object.freeze([]),
    });
  }
  return { snapshot, rivals, primaryRival, pots };
}

export type CoachDecision = ReturnType<typeof prepareCoachDecision>;
