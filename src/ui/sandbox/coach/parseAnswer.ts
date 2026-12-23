import type { CoachField } from '../../../engine';

export function parseCoachAnswer(field: CoachField, value: string): number | undefined {
  const number = Number(value);
  if (value === '' || !Number.isFinite(number) || number < 0 || number > (field === 'outs' ? 52 : 100) || (field === 'outs' && !Number.isInteger(number))) return undefined;
  return number;
}

/** Message for text that cannot be graded; an empty field is a skipped answer, not an error. */
export function coachAnswerError(field: CoachField, value: string): string | null {
  if (value === '' || parseCoachAnswer(field, value) !== undefined) return null;
  return field === 'outs' ? 'Outs phải là số nguyên từ 0 đến 52.' : 'Nhập số từ 0 đến 100.';
}
