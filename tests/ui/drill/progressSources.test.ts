import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => { vi.spyOn(globalThis.performance, 'now').mockReturnValue(0); });
afterEach(() => { vi.restoreAllMocks(); });
import { ProgressSourceRows } from '../../../src/ui/drill/ProgressView';
import { createInitialDrillPersistedState, parseDrillPersistedState, buildDrillProgressReport, type DrillAttemptRecord } from '../../../src/engine/drill';
import type { CoachGradeSummary } from '../../../src/engine';
import { appendSandboxGrade, readSandboxGrades } from '../../../src/ui/drill/progressStorage';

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
});
