import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SandboxApp } from '../../../src/ui/sandbox/SandboxApp';
import { CoachPanel } from '../../../src/ui/sandbox/coach/CoachPanel';
import { DEFAULT_SANDBOX_SETTINGS, sanitizeSettings } from '../../../src/ui/sandbox/settings';
import type { CoachReport } from '../../../src/engine';

beforeEach(() => { vi.spyOn(globalThis.performance, 'now').mockReturnValue(0); });
afterEach(() => { vi.restoreAllMocks(); });

const base = { level: 'self' as const, onLevel: () => {}, pot: 100, call: 20, street: 'flop', active: true, answers: {}, onAnswers: () => {}, report: null, feedback: null };

describe('Sandbox Bảng số', () => {
  it('K1 defaults to Tự tính and remembers valid settings', () => {
    expect(DEFAULT_SANDBOX_SETTINGS.coachLevel).toBe('self');
    expect(sanitizeSettings({ coachLevel: 'show' }).settings.coachLevel).toBe('show');
    expect(sanitizeSettings({}).settings.coachLevel).toBe('self');
  });
  it('K2 displays empty fields without answers before an action', () => {
    const html = renderToStaticMarkup(createElement(CoachPanel, base));
    expect(html).toContain('% tới river');
    expect(html.match(/<input/g)).toHaveLength(4);
    expect(html).not.toContain('Đáp án');
    expect(html).not.toContain('Equity chung');
    expect(renderToStaticMarkup(createElement(CoachPanel, { ...base, street: 'turn' }))).not.toContain('% tới river');
  });
  it('K2 hides answer numbers across the Sandbox before Hero acts', () => {
    for (const coachLevel of ['self', 'off'] as const) {
      const html = renderToStaticMarkup(createElement(SandboxApp, {
        initialSeed: 'k2-before-action', storage: null, initialSettings: { coachLevel },
      }));
      expect(html).not.toContain('sb-odds-chip');
      expect(html).not.toMatch(/Pot odds:\s*[\d,.]+%/i);
      expect(html).not.toMatch(/equity/i);
    }
  });
  it('K6 displays engine assumptions, split, warnings and estimated EV', () => {
    const report = { potOdds: null, potOddsReasonVi: 'Không cần call', outs: null, outsReasonVi: 'Không có outs', hitPercent: null,
      equity: { overall: { equity: 0.5, samples: 100, notesVi: [] }, perRival: [], pots: [] }, ev: { fold: { ev: 0 }, call: null, check: null }, clearSpot: null,
      assumptionsVi: ['Range theo kiểu rival', 'Số đối thủ: 3. Cap: 50.', '100 mẫu, seed test', 'Cảnh báo mẫu một phần'] } as unknown as CoachReport;
    const html = renderToStaticMarkup(createElement(CoachPanel, { ...base, level: 'show', report }));
    for (const line of report.assumptionsVi) expect(html).toContain(line);
    expect(html).toContain('<summary>Giả định</summary>');
    expect(html).not.toContain('<details open');
    expect(html).toContain('Đối đầu riêng (heads-up)');
  });
  it('K9 omits the panel in Tournament', () => {
    const html = renderToStaticMarkup(createElement(SandboxApp, { initialSeed: 'k9-seed', storage: null, mode: 'tournament' }));
    expect(html).not.toContain('Bảng số');
  });
});

