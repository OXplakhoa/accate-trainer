import type { HandCategory, HandEvaluation } from './types';

export const HAND_CATEGORY_LABELS_VI: Readonly<Record<HandCategory, string>> = Object.freeze({
  'xi-ban': 'Xì bàn',
  'xi-dach': 'Xì dách',
  'ngu-linh': 'Ngũ linh',
  normal: 'Bình thường',
  bust: 'Quắc',
});

export function formatHandEvaluationVi(evaluation: HandEvaluation): string {
  if (evaluation.category === 'xi-ban') return 'Xì bàn';
  if (evaluation.category === 'xi-dach') return 'Xì dách';
  if (evaluation.category === 'ngu-linh') return `Ngũ linh (${evaluation.total} điểm)`;
  if (evaluation.isBurned) return `Cháy (${evaluation.total} điểm)`;
  if (evaluation.isBust) return `Quắc (${evaluation.total} điểm)`;
  return `${evaluation.total} điểm`;
}
