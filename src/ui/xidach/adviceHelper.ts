import {
  adviseDealer,
  advisePlayer,
  calculatePlayerOdds,
  type PublicView,
  type XiDachAction,
  type XiDachRules,
} from '../../xidach';
import type { HeroAdviceSnapshot } from './types';
import { HERO_SEAT_ID, seatNameVi } from './types';

const EV_TIE_EPS = 0.005;

export function formatPct(probability: number): string {
  return `${Math.round(Math.max(0, Math.min(1, probability)) * 100)}%`;
}

export function formatEv(ev: number): string {
  const rounded = Math.abs(ev) < 0.005 ? 0 : ev;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(2)}`;
}

export function formatChipsEv(chips: number): string {
  const rounded = Math.abs(chips) < 0.05 ? 0 : chips;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)}`;
}

/**
 * Computes exact chance/EV advice once for the hero's current decision using ONLY `PublicView`.
 * Returns `null` if it is not the hero's turn or the hero's cards are not visible.
 */
export function computeHeroAdvice(
  view: PublicView,
  rules: XiDachRules,
): HeroAdviceSnapshot | null {
  if (view.viewerSeatId !== HERO_SEAT_ID || view.activeSeatId !== HERO_SEAT_ID) {
    return null;
  }
  const hero = view.seats.find((s) => s.seatId === HERO_SEAT_ID);
  if (!hero || hero.cards === null || view.legalActions.length === 0) {
    return null;
  }

  const nextOdds = calculatePlayerOdds(view, rules);

  if (!hero.isDealer) {
    const advice = advisePlayer(view, rules);
    return {
      role: 'player',
      stand: advice.stand,
      hit: advice.hit,
      bustProbability: nextOdds.bustProbability,
      best: advice.best,
    };
  }

  const advice = adviseDealer(view, rules);
  return {
    role: 'dealer',
    targets: advice.targets,
    checkAllChips: advice.checkAllChips,
    hitChips: advice.hitChips,
    checkFirst: advice.checkFirst,
    bustProbability: nextOdds.bustProbability,
  };
}

/**
 * Evaluates a hero decision against the precomputed EV advice and produces a single
 * concise Vietnamese line (e.g. "Tốt · Rút: EV -0.15, dằn: -0.32").
 * Returns `null` when the move was forced (only one legal choice).
 */
export function evaluateDecisionFeedback(
  advice: HeroAdviceSnapshot | null,
  action: XiDachAction,
): { readonly good: boolean; readonly text: string } | null {
  if (!advice) return null;

  if (advice.role === 'player') {
    if (!advice.stand || !advice.hit) {
      return null;
    }
    const chosen = action.type === 'hit' ? 'hit' : 'stand';
    const diff =
      chosen === 'hit'
        ? advice.hit.ev - advice.stand.ev
        : advice.stand.ev - advice.hit.ev;
    const good = diff >= -EV_TIE_EPS;
    const tag = good
      ? 'Đúng EV'
      : advice.best === 'hit'
        ? 'Nên rút'
        : 'Nên dằn';
    return {
      good,
      text: `${tag} · Rút: EV ${formatEv(advice.hit.ev)}, dằn: ${formatEv(advice.stand.ev)}`,
    };
  }

  // Dealer turn
  if (advice.checkAllChips === null || advice.hitChips === null) {
    return null;
  }

  if (action.type === 'check' && action.targetSeatIds.length === 1) {
    const targetId = action.targetSeatIds[0]!;
    const target = advice.targets.find((t) => t.seatId === targetId);
    if (!target || !target.hit) return null;
    const good = target.check.ev >= target.hit.ev - EV_TIE_EPS;
    const name = seatNameVi(targetId);
    const tag = good ? `Xét ${name} chuẩn EV` : `Nên rút trước ${name}`;
    return {
      good,
      text: `${tag} · Xét: EV ${formatEv(target.check.ev)}, rút: ${formatEv(target.hit.ev)}`,
    };
  }

  const bestIsHit = advice.hitChips > advice.checkAllChips + EV_TIE_EPS;
  const bestIsCheckAll = advice.checkAllChips > advice.hitChips + EV_TIE_EPS;

  if (action.type === 'hit') {
    const good = !bestIsCheckAll;
    const tag = good ? 'Đúng EV' : 'Nên xét hết';
    return {
      good,
      text: `${tag} · Rút: EV ${formatChipsEv(advice.hitChips)}, xét hết: ${formatChipsEv(advice.checkAllChips)}`,
    };
  }

  if (action.type === 'checkAll') {
    const good = !bestIsHit;
    const tag = good ? 'Đúng EV' : 'Nên rút';
    return {
      good,
      text: `${tag} · Xét hết: EV ${formatChipsEv(advice.checkAllChips)}, rút: ${formatChipsEv(advice.hitChips)}`,
    };
  }

  return null;
}
