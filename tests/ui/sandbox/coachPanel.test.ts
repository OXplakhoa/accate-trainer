import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SandboxApp } from '../../../src/ui/sandbox/SandboxApp';
import { CoachPanel } from '../../../src/ui/sandbox/coach/CoachPanel';
import { coachAnswerError, parseCoachAnswer } from '../../../src/ui/sandbox/coach/parseAnswer';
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
  it('requires whole-number outs and explains the constraint only after an invalid entry', () => {
    const html = renderToStaticMarkup(createElement(CoachPanel, base));
    expect(html).not.toContain('Outs phải là số nguyên');
    expect(html).not.toContain('aria-invalid');
    expect(coachAnswerError('outs', '')).toBeNull();
    expect(coachAnswerError('outs', '9')).toBeNull();
    expect(coachAnswerError('outs', '9.5')).toContain('Outs phải là số nguyên');
    expect(coachAnswerError('outs', '60')).toContain('Outs phải là số nguyên');
    expect(coachAnswerError('potOddsPercent', '9.5')).toBeNull();
    expect(coachAnswerError('potOddsPercent', '101')).toBe('Nhập số từ 0 đến 100.');
    expect(html).toMatch(/input[^>]*step="1"/);
    expect(parseCoachAnswer('outs', '9.5')).toBeUndefined();
    expect(parseCoachAnswer('outs', '9')).toBe(9);
    expect(parseCoachAnswer('nextCardPercent', '9.5')).toBe(9.5);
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
      equity: { overall: { equity: 0.5, samples: 100, notesVi: [] }, effectiveEquity: 0.5, perRival: [], pots: [] }, ev: { fold: { ev: 0 }, call: null, check: null }, clearSpot: null,
      assumptionsVi: ['Range theo kiểu rival', 'Số đối thủ: 3. Cap: 50.', '100 mẫu, seed test', 'Cảnh báo mẫu một phần'] } as unknown as CoachReport;
    const html = renderToStaticMarkup(createElement(CoachPanel, { ...base, level: 'show', report }));
    for (const line of report.assumptionsVi) expect(html).toContain(line);
    expect(html).toContain('<summary>Giả định</summary>');
    expect(html).not.toContain('<details open');
    expect(html).toContain('Đối đầu riêng (heads-up)');
  });
  it('E2 shows a late previous-turn grade collapsed without current-turn numbers', () => {
    const prev = { street: 'turn', clearSpot: { isClearSpot: true, recommendedAction: 'call' } } as unknown as CoachReport;
    const grade = { fields: {
      outs: { status: 'correct', given: 9, expected: 9, delta: 0 }, nextCardPercent: { status: 'wrong', given: 30, expected: 19.6, delta: 10 },
      toRiverPercent: { status: 'not-applicable', given: null, expected: null, delta: null }, potOddsPercent: { status: 'skipped', given: null, expected: 25, delta: null },
    }, action: { status: 'good' } } as never;
    const html = renderToStaticMarkup(createElement(CoachPanel, { ...base, street: 'river', previousFeedback: { report: prev, grade } }));
    expect(html).toContain('<summary>Lượt trước: Spot rõ: call · Tốt</summary>');
    expect(html).not.toContain('<details open');
    expect(html).toContain('Đáp án: 19,6');
    expect(html.indexOf('Lượt trước')).toBeLessThan(html.indexOf('sb-coach__inputs'));
    expect(html).not.toContain('% tới river');
    expect(renderToStaticMarkup(createElement(CoachPanel, { ...base, previousFeedback: null }))).not.toContain('Lượt trước');
  });
  it('shows a delayed verdict in show mode on the next turn as a compact single-line item with full title', () => {
    const report = { clearSpot: { isClearSpot: true, recommendedAction: 'call' } } as unknown as CoachReport;
    const grade = { action: { status: 'good' } } as never;
    const html = renderToStaticMarkup(createElement(CoachPanel, { ...base, level: 'show', previousFeedback: { report, grade } }));
    expect(html).toContain('class="sb-coach__prev" title="Lượt trước: Spot rõ: call · Tốt">Lượt trước: Spot rõ: call · Tốt</p>');
    expect(html).toContain('class="sb-coach__head"');
  });
  it('states a verdict once when the grade only repeats it', () => {
    const fields = Object.fromEntries(['outs', 'nextCardPercent', 'toRiverPercent', 'potOddsPercent']
      .map((f) => [f, { status: 'skipped', given: null, expected: null, delta: null }]));
    const cases = [
      { clearSpot: { isClearSpot: false }, status: 'marginal', text: 'Sát nút' },
      { clearSpot: null, status: 'not-clear', text: 'Không phải spot rõ' },
    ];
    for (const { clearSpot, status, text } of cases) {
      const feedback = { report: { street: 'turn', clearSpot } as unknown as CoachReport, grade: { fields, action: { status } } as never };
      for (const level of ['self', 'show'] as const) {
        const html = renderToStaticMarkup(createElement(CoachPanel, { ...base, level, active: false, feedback }));
        expect(html).toContain(`<p>${text}</p>`);
        expect(html).not.toContain(`${text} ·`);
      }
    }
  });
  it('writes the pot-odds ratio with a decimal comma', () => {
    const report = { potOdds: { requiredEquityPercent: 17.4, potToCallLabel: '4.75-to-1' }, outs: null, outsReasonVi: '', hitPercent: null,
      equity: { overall: { equity: 0.5, samples: 100, notesVi: [] }, effectiveEquity: 0.5, perRival: [], pots: [] }, ev: { fold: { ev: 0 }, call: null, check: null }, clearSpot: null,
      assumptionsVi: [] } as unknown as CoachReport;
    expect(renderToStaticMarkup(createElement(CoachPanel, { ...base, level: 'show', report }))).toContain('17,4% · 4,75-to-1');
  });
  it('drops the pot line once the hand is paid out but keeps the grade', () => {
    const feedback = { report: { street: 'turn', clearSpot: null } as unknown as CoachReport, grade: { action: { status: 'good' } } as never };
    const html = renderToStaticMarkup(createElement(CoachPanel, { ...base, level: 'show', active: false, feedback, pot: 0, call: 0 }));
    expect(html).not.toContain('Pot:');
    expect(html).toContain('Tốt');
  });
  it('keeps only the level picker between hands', () => {
    const feedback = { report: { street: 'turn', clearSpot: null } as unknown as CoachReport, grade: { action: { status: 'good' } } as never };
    const html = renderToStaticMarkup(createElement(CoachPanel, { ...base, level: 'show', active: false, feedback, handInProgress: false }));
    expect(html).toContain('Mức bảng số');
    expect(html).not.toContain('Pot:');
    expect(html).not.toContain('Tốt');
  });
  it('shows a short error when the calculation fails', () => {
    const html = renderToStaticMarkup(createElement(CoachPanel, { ...base, level: 'show', error: true }));
    expect(html).toContain('Không thể tính bảng số.');
    expect(html).not.toContain('?ang t?nh');
  });
  it('K9 omits the panel in Tournament', () => {
    const html = renderToStaticMarkup(createElement(SandboxApp, { initialSeed: 'k9-seed', storage: null, mode: 'tournament' }));
    expect(html).not.toContain('Bảng số');
  });
});
