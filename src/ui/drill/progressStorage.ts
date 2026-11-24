import { DRILL_STORAGE_KEY, createInitialDrillPersistedState, type DrillPersistedState } from '../../engine/drill';
import type { CoachGradeSummary } from '../../engine';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
function browserStore(): Store | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isSandboxGrade(value: unknown): value is CoachGradeSummary {
  if (!isRecord(value) || value.source !== 'sandbox' ||
      !['preflop', 'flop', 'turn', 'river'].includes(String(value.street)) ||
      typeof value.seedLabel !== 'string' || !isRecord(value.fields) || !isRecord(value.action)) return false;
  const action = value.action;
  if (!['fold', 'check', 'call', 'bet', 'raise', 'all-in'].includes(String(action.action)) ||
      !['good', 'mistake', 'marginal', 'not-clear'].includes(String(action.status)) ||
      typeof action.countsTowardClearSpotMetric !== 'boolean' || typeof action.noteVi !== 'string') return false;
  return Object.entries(value.fields).every(([key, field]) =>
    ['outs', 'nextCardPercent', 'toRiverPercent', 'potOddsPercent'].includes(key) &&
    isRecord(field) && ['correct', 'close', 'wrong', 'skipped', 'not-applicable'].includes(String(field.status)) &&
    [field.expected, field.given, field.delta].every((n) => n === null || (typeof n === 'number' && Number.isFinite(n))) &&
    typeof field.noteVi === 'string');
}
export function readSandboxGrades(store: Store | null = browserStore()): CoachGradeSummary[] {
  try {
    const data = JSON.parse(store?.getItem(DRILL_STORAGE_KEY) ?? 'null');
    return Array.isArray(data?.sandboxGrades) ? data.sandboxGrades.filter(isSandboxGrade) : [];
  } catch { return []; }
}
export function appendSandboxGrade(grade: CoachGradeSummary, store: Store | null = browserStore()): void {
  try {
    const raw = store?.getItem(DRILL_STORAGE_KEY);
    const existing = raw ? JSON.parse(raw) : createInitialDrillPersistedState();
    if (!existing || existing.version !== 1 || !Array.isArray(existing.attempts)) return;
    store?.setItem(DRILL_STORAGE_KEY, JSON.stringify({ ...existing, sandboxGrades: [...readSandboxGrades(store), grade] }));
  } catch { /* Storage may be unavailable. */ }
}
export function saveProgressState(state: DrillPersistedState, reset = false): boolean {
  try {
    const store = browserStore();
    if (!store) return false;
    const sandboxGrades = reset ? [] : readSandboxGrades(store);
    store.setItem(DRILL_STORAGE_KEY, JSON.stringify({ ...state, sandboxGrades }));
    return true;
  } catch { return false; }
}
