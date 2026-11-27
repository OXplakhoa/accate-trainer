import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => { vi.spyOn(globalThis.performance, 'now').mockReturnValue(0); });
afterEach(() => { vi.restoreAllMocks(); });
import { ProgressSourceRows } from '../../../src/ui/drill/ProgressView';
import { createInitialDrillPersistedState, parseDrillPersistedState, buildDrillProgressReport, type DrillAttemptRecord } from '../../../src/engine/drill';
import type { CoachGradeSummary } from '../../../src/engine';
import { appendSandboxGrade, readSandboxGrades, saveProgressState, isSandboxGrade } from '../../../src/ui/drill/progressStorage';

const grade: CoachGradeSummary = { source: 'sandbox', street: 'flop', seedLabel: 'fixed', fields: { potOddsPercent: { status: 'wrong', expected: 21.4, given: 25, delta: 3.6, noteVi: '' } }, action: { action: 'call', status: 'good', countsTowardClearSpotMetric: true, noteVi: '' } };
const attempt = { attemptId: 'old', conceptId: 'outs', level: 1 } as DrillAttemptRecord;

describe('progress sources', () => {
  it('filters Drill and Sandbox rows', () => {
    const render = (source: 'all' | 'drill' | 'sandbox') => renderToStaticMarkup(createElement(ProgressSourceRows, { source, attempts: [attempt], sandboxGrades: [grade] }));
    expect(render('all')).toContain('Drill');
    expect(render('all')).toContain('Sandbox');
    expect(render('drill')).not.toContain('Sandbox');
    expect(render('sandbox')).not.toContain('Drill');
    expect(render('sandbox')).toContain('3,6');
  });
  it('keeps legacy Drill metrics and level suggestions unchanged when Sandbox is added', () => {
    let raw = JSON.stringify(createInitialDrillPersistedState());
    const store = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } };
    const before = parseDrillPersistedState(raw).state;
    for (let i = 0; i < 25; i++) appendSandboxGrade(grade, store);
    const after = parseDrillPersistedState(raw).state;
    expect(after).toEqual(before);
    expect(buildDrillProgressReport(after)).toEqual(buildDrillProgressReport(before));
    expect(readSandboxGrades(store)).toHaveLength(25);
  });
  it('skips malformed Sandbox rows and renders valid history', () => {
    const raw = JSON.stringify({ sandboxGrades: [{ ...grade, fields: { outs: null } }, grade] });
    const rows = readSandboxGrades({ getItem: () => raw, setItem: () => {} });
    expect(rows).toEqual([grade]);
    expect(renderToStaticMarkup(createElement(ProgressSourceRows, { source: 'sandbox', attempts: [], sandboxGrades: rows }))).toContain('3,6');
  });
  it('renders Vietnamese concept titles in Drill history', () => {
    const html = renderToStaticMarkup(createElement(ProgressSourceRows, { source: 'drill', attempts: [{ ...attempt, conceptId: 'ev-comparison' }], sandboxGrades: [] }));
    expect(html).toContain('So sánh Equity vs Pot Odds &amp; EV');
    expect(html).not.toContain('ev-comparison');
  });
});

describe('Sandbox grade storage resilience', () => {
  function stored(rows: unknown) {
    let raw = JSON.stringify({ ...createInitialDrillPersistedState(), sandboxGrades: rows });
    return {
      getItem: () => raw,
      setItem: (_key: string, value: string) => { raw = value; },
      raw: () => raw,
    };
  }

  it('retains valid history when appending next to a non-coercible street', () => {
    const store = stored([grade, { ...grade, street: { toString: null } }]);
    const next = { ...grade, seedLabel: 'new' };
    appendSandboxGrade(next, store);
    expect(JSON.parse(store.raw()).sandboxGrades).toEqual([grade, next]);
  });

  it.each([
    ['street', { ...grade, street: { toString: null } }],
    ['action.action', { ...grade, action: { ...grade.action, action: { toString: null } } }],
    ['action.status', { ...grade, action: { ...grade.action, status: { toString: null } } }],
    ['fields.status', { ...grade, fields: { potOddsPercent: { ...grade.fields.potOddsPercent, status: { toString: null } } } }],
  ])('drops only the row with a non-coercible %s', (_name, bad) => {
    const store = stored([grade, bad, { ...grade, seedLabel: 'last' }]);
    expect(readSandboxGrades(store).map((row) => row.seedLabel)).toEqual(['fixed', 'last']);
  });

  it('rejects a row with a throwing getter without affecting other rows', () => {
    const bad = { ...grade };
    Object.defineProperty(bad, 'street', { get: () => { throw new Error('bad getter'); } });
    expect([grade, bad, grade].filter(isSandboxGrade)).toEqual([grade, grade]);
  });

  it('preserves non-array grades on append and save, but reset clears them', () => {
    const store = stored({ preserved: true });
    vi.stubGlobal('window', { localStorage: store });
    try {
      const before = store.raw();
      appendSandboxGrade(grade, store);
      expect(store.raw()).toBe(before);
      const state = { ...createInitialDrillPersistedState(), attempts: [attempt] };
      expect(saveProgressState(state, false)).toBe(true);
      expect(JSON.parse(store.raw())).toEqual({ ...state, sandboxGrades: { preserved: true } });
      expect(saveProgressState(createInitialDrillPersistedState(), true)).toBe(true);
      expect(JSON.parse(store.raw()).sandboxGrades).toEqual([]);
    } finally { vi.unstubAllGlobals(); }
  });

  it.each(['{invalid JSON', 'null', '[]', '42'])('saves progress with empty grades when stored data is unreadable: %s', (initial) => {
    let raw = initial;
    const store = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } };
    vi.stubGlobal('window', { localStorage: store });
    try {
      const state = { ...createInitialDrillPersistedState(), attempts: [attempt] };
      expect(saveProgressState(state, false)).toBe(true);
      expect(JSON.parse(raw)).toEqual({ ...state, sandboxGrades: [] });
    } finally { vi.unstubAllGlobals(); }
  });

  it('keeps valid rows when saving next to malformed rows', () => {
    const store = stored([grade, { ...grade, street: { toString: null } }]);
    vi.stubGlobal('window', { localStorage: store });
    try {
      expect(saveProgressState(createInitialDrillPersistedState(), false)).toBe(true);
      expect(JSON.parse(store.raw()).sandboxGrades).toEqual([grade]);
    } finally { vi.unstubAllGlobals(); }
  });
});
