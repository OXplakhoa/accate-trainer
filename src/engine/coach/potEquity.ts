import {
  buildUniqueCardMask,
  cardToIndex,
  getRemainingDeck,
  normalizeOpponentRange,
  type OpponentRangeInput,
} from '../calculator';
import { compareHands, evaluateHand } from '../handEval';
import type { Rng } from '../rng';
import type { CoachDecision } from './decision';

function createRangeSampler(range: OpponentRangeInput, knownCards: CoachDecision['snapshot']['board']) {
  const { combos } = normalizeOpponentRange(range, knownCards);
  const maxWeight = Math.max(...combos.map(({ weight }) => weight));
  let total = 0;
  const cumulative = combos.map(({ weight }) => (total += weight / maxWeight));

  return (random: number) => {
    const target = random * total;
    let low = 0;
    let high = cumulative.length - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (cumulative[middle]! <= target) low = middle + 1;
      else high = middle;
    }
    return combos[low]!;
  };
}

/** Uses one joint draw for overall equity and every hero-eligible pot. */
export function createPotEquitySimulation(
  { heroCards, board }: CoachDecision['snapshot'],
  ranges: readonly OpponentRangeInput[],
  opponentIndexesByPot: readonly (readonly number[] | null)[],
  rng: Rng,
  samples: number,
) {
  const knownCards = [...heroCards, ...board];
  const deck = getRemainingDeck(buildUniqueCardMask(knownCards).mask);
  const deckIndexes = deck.map(cardToIndex);
  const samplers = ranges.map((range) => createRangeSampler(range, knownCards));
  const comboRng = rng.fork('calculator:equity:combos');
  const boardRng = rng.fork('calculator:equity:board');
  const uniformRng = rng.fork('fallback-uniform');
  const maxAttempts = Math.max(10_000, Math.min(Number.MAX_SAFE_INTEGER, samples * 50));
  const missingBoard = 5 - board.length;
  const potSums = opponentIndexesByPot.map(() => 0);
  const allOpponentIndexes = ranges.map((_, index) => index);
  let attempts = 0;
  let completedSamples = 0;
  let equitySum = 0;
  let uniformFallback = false;

  function drawRanges() {
    let usedLo = 0;
    let usedHi = 0;
    const hands = [];
    // Reject the entire draw on a collision to preserve the conditional range weights.
    for (const sample of samplers) {
      const combo = sample(comboRng.next());
      if ((usedLo & combo.maskLo) !== 0 || (usedHi & combo.maskHi) !== 0) return null;
      usedLo |= combo.maskLo;
      usedHi |= combo.maskHi;
      hands.push(combo.cards);
    }

    const remaining = missingBoard === 0 ? [] : deck.filter((_, index) => {
      const id = deckIndexes[index]!;
      return id < 26 ? (usedLo & (1 << id)) === 0 : (usedHi & (1 << (id - 26))) === 0;
    });
    for (let i = 0; i < missingBoard; i++) {
      const pick = i + boardRng.int(remaining.length - i);
      [remaining[i], remaining[pick]] = [remaining[pick]!, remaining[i]!];
    }
    return { hands, runout: remaining.slice(0, missingBoard) };
  }

  function drawUniform() {
    const shuffled = uniformRng.shuffle(deck);
    return {
      hands: ranges.map((_, i) => [shuffled[2 * i]!, shuffled[2 * i + 1]!] as const),
      runout: shuffled.slice(2 * ranges.length, 2 * ranges.length + missingBoard),
    };
  }

  function isDone() {
    return completedSamples === samples || (!uniformFallback && attempts >= maxAttempts && completedSamples > 0);
  }

  function step(sampleBudget: number, attemptBudget: number) {
    const sampleLimit = completedSamples + sampleBudget;
    const attemptLimit = attempts + attemptBudget;
    while (!isDone() && completedSamples < sampleLimit && attempts < attemptLimit) {
      if (attempts >= maxAttempts) uniformFallback = true;
      attempts++;
      const deal = uniformFallback ? drawUniform() : drawRanges();
      if (deal === null) continue;

      const fullBoard = [...board, ...deal.runout];
      const heroHand = evaluateHand([...heroCards, ...fullBoard]);
      const comparisons = deal.hands.map((cards) => compareHands(heroHand, evaluateHand([...cards, ...fullBoard])));
      const share = (indexes: readonly number[]) => {
        let winners = 1;
        for (const index of indexes) {
          const comparison = comparisons[index];
          if (comparison === -1) return 0;
          if (comparison === 0) winners++;
        }
        return 1 / winners;
      };
      equitySum += share(allOpponentIndexes);
      opponentIndexesByPot.forEach((indexes, i) => {
        if (indexes !== null) potSums[i] = potSums[i]! + share(indexes);
      });
      completedSamples++;
    }
    return { done: isDone(), completedSamples, attempts };
  }

  function result() {
    if (!isDone()) throw new Error('Coach pot equity simulation has not finished.');
    return {
      equity: equitySum / completedSamples,
      potEquities: potSums.map((sum) => sum / completedSamples),
      completedSamples,
      warning: uniformFallback
        ? 'Không lấy được mẫu chung từ các range giả định. Equity chung và equity từng pot dùng range đồng đều cho tất cả ghế còn trong ván.'
        : completedSamples < samples
          ? `Không đạt đủ số mẫu yêu cầu (${completedSamples}/${samples}) sau ${attempts} lần thử.`
          : null,
      seedLabel: uniformFallback ? uniformRng.seed : rng.seed,
    };
  }

  return { step, result };
}
