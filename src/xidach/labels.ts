import type { BotStyle, HandCategory, HandEvaluation, SettleReason, XiDachAction } from './types';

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

export const BOT_STYLE_LABELS_VI: Readonly<Record<BotStyle, string>> = Object.freeze({
  cautious: 'Nhát',
  balanced: 'Thường',
  bold: 'Liều',
});

export const ACTION_LABELS_VI: Readonly<Record<XiDachAction['type'], string>> = Object.freeze({
  hit: 'Rút bài',
  stand: 'Dằn bài',
  check: 'Xét bài',
  checkAll: 'Xét tất cả',
});

export const SETTLE_REASON_LABELS_VI: Readonly<Record<SettleReason, string>> = Object.freeze({
  'player-xi-ban': 'Người chơi ăn Xì bàn',
  'dealer-xi-ban': 'Nhà cái ăn Xì bàn',
  'both-xi-ban': 'Cùng Xì bàn — hòa',
  'player-xi-dach': 'Người chơi ăn Xì dách',
  'dealer-xi-dach': 'Nhà cái ăn Xì dách',
  'both-xi-dach': 'Cùng Xì dách — hòa',
  'player-ngu-linh': 'Người chơi ăn Ngũ linh',
  'dealer-ngu-linh': 'Nhà cái ăn Ngũ linh',
  'both-ngu-linh-lower': 'Cùng Ngũ linh — ít điểm hơn thắng',
  'both-ngu-linh-tie': 'Cùng Ngũ linh bằng điểm — hòa',
  'player-higher-points': 'Người chơi hơn điểm',
  'dealer-higher-points': 'Nhà cái hơn điểm',
  'equal-points': 'Bằng điểm — hòa',
  'dealer-bust': 'Nhà cái quắc',
  'dealer-burned': 'Nhà cái cháy bài',
  'player-bust': 'Người chơi quắc',
  'player-burned': 'Người chơi cháy bài',
  'both-bust-push': 'Cùng quắc — hòa',
  'both-bust-dealer-win': 'Cùng quắc — nhà cái ăn',
});
