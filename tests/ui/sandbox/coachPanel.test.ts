import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SandboxApp } from '../../../src/ui/sandbox/SandboxApp';
import { coachAnswerError, parseCoachAnswer } from '../../../src/ui/sandbox/coach/parseAnswer';
import { DEFAULT_SANDBOX_SETTINGS, sanitizeSettings } from '../../../src/ui/sandbox/settings';

beforeEach(() => { vi.spyOn(globalThis.performance, 'now').mockReturnValue(0); });
afterEach(() => { vi.restoreAllMocks(); });

describe('Sandbox Bảng số', () => {
  it('K1 defaults to Tự tính and remembers valid settings', () => {
    expect(DEFAULT_SANDBOX_SETTINGS.coachLevel).toBe('self');
    expect(sanitizeSettings({ coachLevel: 'show' }).settings.coachLevel).toBe('show');
    expect(sanitizeSettings({}).settings.coachLevel).toBe('self');
  });
  it('requires whole-number outs and explains the constraint only after an invalid entry', () => {
    expect(coachAnswerError('outs', '')).toBeNull();
    expect(coachAnswerError('outs', '9')).toBeNull();
    expect(coachAnswerError('outs', '9.5')).toContain('Outs phải là số nguyên');
    expect(coachAnswerError('outs', '60')).toContain('Outs phải là số nguyên');
    expect(coachAnswerError('potOddsPercent', '9.5')).toBeNull();
    expect(coachAnswerError('potOddsPercent', '101')).toBe('Nhập số từ 0 đến 100.');
    expect(parseCoachAnswer('outs', '9.5')).toBeUndefined();
    expect(parseCoachAnswer('outs', '9')).toBe(9);
    expect(parseCoachAnswer('nextCardPercent', '9.5')).toBe(9.5);
  });
  it('K9 omits the panel in Tournament', () => {
    const html = renderToStaticMarkup(createElement(SandboxApp, { initialSeed: 'k9-seed', storage: null, mode: 'tournament' }));
    expect(html).not.toContain('Bảng số');
  });
});
