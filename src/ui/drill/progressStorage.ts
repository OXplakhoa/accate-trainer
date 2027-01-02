import { DRILL_STORAGE_KEY, createInitialDrillPersistedState, type DrillPersistedState } from '../../engine/drill';
import type { CoachGradeSummary } from '../../engine';

/** localStorage is small and read whole on every save, so only recent grades are kept */
const MAX_SANDBOX_GRADES = 500;

type Store = Pick<Storage, 'getItem' | 'setItem'>;
function browserStore(): Store | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function isSandboxGrade(value: unknown): value is CoachGradeSummary {
  try {
    if (!isRecord(value) || value.source !== 'sandbox' ||
        typeof value.street !== 'string' || !['preflop', 'flop', 'turn', 'river'].includes(value.street) ||
        typeof value.seedLabel !== 'string' || !isRecord(value.fields) || !isRecord(value.action)) return false;
    const action = value.action;
    if (typeof action.action !== 'string' || !['fold', 'check', 'call', 'bet', 'raise', 'all-in'].includes(action.action) ||
        typeof action.status !== 'string' || !['good', 'mistake', 'marginal', 'not-clear'].includes(action.status) ||
        typeof action.countsTowardClearSpotMetric !== 'boolean' || typeof action.noteVi !== 'string') return false;
    return Object.entries(value.fields).every(([key, field]) =>
      ['outs', 'nextCardPercent', 'toRiverPercent', 'potOddsPercent'].includes(key) &&
      isRecord(field) && typeof field.status === 'string' && ['correct', 'close', 'wrong', 'skipped', 'not-applicable'].includes(field.status) &&
      [field.expected, field.given, field.delta].every((n) => n === null || (typeof n === 'number' && Number.isFinite(n))) &&
      typeof field.noteVi === 'string');
  } catch { return false; }
}
function gradesFromData(data: unknown): CoachGradeSummary[] | null {
  if (!isRecord(data)) return null;
  if (!Object.hasOwn(data, 'sandboxGrades')) return [];
  return Array.isArray(data.sandboxGrades) ? data.sandboxGrades.filter(isSandboxGrade) : null;
}
export function readSandboxGrades(store: Store | null = browserStore()): CoachGradeSummary[] {
  try {
    const raw = store?.getItem(DRILL_STORAGE_KEY);
    return raw ? gradesFromData(JSON.parse(raw)) ?? [] : [];
  } catch { return []; }
}
export function appendSandboxGrade(grade: CoachGradeSummary, store: Store | null = browserStore()): void {
  try {
    const raw = store?.getItem(DRILL_STORAGE_KEY);
    const existing = raw ? JSON.parse(raw) : createInitialDrillPersistedState();
    if (!existing || existing.version !== 1 || !Array.isArray(existing.attempts)) return;
    const sandboxGrades = gradesFromData(existing);
    if (sandboxGrades === null) return;
    store?.setItem(DRILL_STORAGE_KEY, JSON.stringify({ ...existing, sandboxGrades: [...sandboxGrades, grade].slice(-MAX_SANDBOX_GRADES) }));
  } catch { /* Storage may be unavailable. */ }
}
export function saveProgressState(state: DrillPersistedState, reset = false): boolean {
  try {
    const store = browserStore();
    if (!store) return false;
    const raw = reset ? null : store.getItem(DRILL_STORAGE_KEY);
    let data: unknown;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    const sandboxGrades = isRecord(data)
      ? gradesFromData(data) ?? data.sandboxGrades
      : [];
    store.setItem(DRILL_STORAGE_KEY, JSON.stringify({ ...state, sandboxGrades }));
    return true;
  } catch { return false; }
}
