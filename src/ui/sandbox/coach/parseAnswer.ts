import type { CoachField } from '../../../engine';

export function parseCoachAnswer(field: CoachField, value: string): number | undefined {
  const number = Number(value);
  if (value === '' || !Number.isFinite(number) || number < 0 || number > (field === 'outs' ? 52 : 100) || (field === 'outs' && !Number.isInteger(number))) return undefined;
  return number;
}
