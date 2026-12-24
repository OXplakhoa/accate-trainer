import { useId, useState } from 'react';
import type { CoachAnswers, CoachField, CoachGrade, CoachReport } from '../../../engine';
import type { CoachLevel } from '../types';
import { getRivalProfile } from '../../../engine';
import { coachAnswerError, parseCoachAnswer } from './parseAnswer';

const labels: Record<CoachField, string> = { outs: 'Outs', nextCardPercent: '% trúng 1 lá', toRiverPercent: '% tới river', potOddsPercent: 'Pot odds (%)' };
const fields: CoachField[] = ['outs', 'nextCardPercent', 'toRiverPercent', 'potOddsPercent'];
const numberVi = (n: number) => Number(n.toFixed(1)).toLocaleString('vi-VN');
const verdict = (report: CoachReport) => report.clearSpot === null ? 'Không phải spot rõ' : report.clearSpot.isClearSpot ? `Spot rõ: ${report.clearSpot.recommendedAction}` : 'Sát nút';
const actionStatusVi: Record<CoachGrade['action']['status'], string> = {
  good: 'Tốt',
  mistake: 'Sai',
  marginal: 'sát nút',
  'not-clear': 'không phải spot rõ',
};

/** "Sát nút" and "Không phải spot rõ" are both the verdict and the grade, so say them once. */
const verdictLine = ({ report, grade }: { report: CoachReport; grade: CoachGrade }) => {
  const { status } = grade.action;
  return status === 'marginal' || status === 'not-clear'
    ? verdict(report)
    : `${verdict(report)} · ${actionStatusVi[status]}`;
};
/** The engine label is '4.75-to-1'; the panel writes decimals the Vietnamese way. */
const ratioVi = (label: string) => label.replace('.', ',');

const fieldLine = (f: CoachField, g: CoachGrade['fields'][CoachField]) => [
  `${labels[f]}: ${g.status === 'skipped' ? 'Bỏ qua' : g.status === 'not-applicable' ? 'Không áp dụng' : g.status === 'wrong' ? '✗' : g.status === 'close' ? '✓ (sát)' : '✓'}`,
  g.given !== null ? ` · Bạn: ${numberVi(g.given)}` : '',
  g.expected !== null ? ` · Đáp án: ${numberVi(g.expected)}` : '',
  g.delta !== null ? ` · lệch ${numberVi(Math.abs(g.delta))} ${f === 'outs' ? 'outs' : 'điểm'}` : '',
].join('');

function CoachInputs({ street, answers, onAnswers }: {
  street: string | null; answers: CoachAnswers; onAnswers: (answers: CoachAnswers) => void;
}) {
  // Raw text stays local so an ungradable entry remains visible; only valid numbers reach `answers`.
  const [drafts, setDrafts] = useState<Partial<Record<CoachField, string>>>({});
  const baseId = useId();
  return <div className="sb-coach__inputs">{fields.filter((f) => f !== 'toRiverPercent' || street === 'flop').map((f) => {
    const errorText = coachAnswerError(f, drafts[f] ?? '');
    const errorId = `${baseId}-${f}-error`;
    return <div key={f} className="sb-coach__field">
      <label>{labels[f]}
        <input type="number" inputMode={f === 'outs' ? 'numeric' : 'decimal'} step={f === 'outs' ? 1 : 'any'} value={drafts[f] ?? answers[f] ?? ''}
          aria-invalid={errorText !== null || undefined} aria-describedby={errorText !== null ? errorId : undefined}
          onChange={(e) => {
            const text = e.target.value;
            setDrafts((prev) => ({ ...prev, [f]: text }));
            const next = { ...answers }; const value = parseCoachAnswer(f, text);
            if (value === undefined) delete next[f]; else next[f] = value;
            onAnswers(next);
          }} />
      </label>
      {errorText !== null && <small id={errorId} role="alert">{errorText}</small>}
    </div>;
  })}</div>;
}

export function CoachPanel({ level, onLevel, pot, call, street, active, answers, onAnswers, report, feedback, previousFeedback = null, progress, error = false, playerNames = {}, turnKey, handInProgress = true }: {
  level: CoachLevel; onLevel: (level: CoachLevel) => void; pot: number; call: number; street: string | null; active: boolean;
  answers: CoachAnswers; onAnswers: (answers: CoachAnswers) => void; report: CoachReport | null;
  feedback: { report: CoachReport; grade: CoachGrade } | null;
  previousFeedback?: { report: CoachReport; grade: CoachGrade } | null;
  progress?: { done: number; total: number } | null;
  error?: boolean;
  playerNames?: Readonly<Record<string, string>>;
  /** Changes with every Hero turn so unfinished text never carries into the next one. */
  turnKey?: string;
  /** Between hands there is no pot and no decision, so only the level picker stays. */
  handInProgress?: boolean;
}) {
  const result = feedback?.report;
  const displayLine = (line: string) => Object.entries(playerNames).reduce((value, [id, name]) => {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return value.replace(new RegExp(`(?<![\\p{L}\\p{N}_-])${escaped}(?![\\p{L}\\p{N}_-])`, 'gu'), () => name);
  }, line);
  const shortSeed = (line: string) => line.replace(/seed «([^»]+)»/g, (_, seed: string) => `seed «…${seed.slice(-18)}»`);
  const showPreviousLine = level === 'show' && !feedback && previousFeedback
    ? `Lượt trước: ${verdictLine(previousFeedback)}`
    : null;
  return <section className="sb-coach" aria-label="Bảng số">
    <div className="sb-coach__head">
      <h2>Bảng số</h2>
      <label>Mức <select aria-label="Mức bảng số" value={level} onChange={(e) => onLevel(e.target.value as CoachLevel)}>
        <option value="off">Tắt</option><option value="self">Tự tính</option><option value="show">Hiện số</option>
      </select></label>
    </div>
    {handInProgress && <>
    {/* The pot is empty once a hand is paid out; the grade below still matters then. */}
    {pot > 0 && <p>Pot: {pot} · Call: {call}</p>}
    {level === 'self' && previousFeedback && <details aria-label="Lượt trước"><summary>Lượt trước: {verdictLine(previousFeedback)}</summary>
      {fields.filter((f) => f !== 'toRiverPercent' || previousFeedback.report.street === 'flop').map((f) => {
        return <p key={f}>{fieldLine(f, previousFeedback.grade.fields[f])}</p>;
      })}</details>}
    {level === 'self' && active && <CoachInputs key={turnKey} street={street} answers={answers} onAnswers={onAnswers} />}
    {level === 'self' && feedback && result && <div aria-label="Kết quả tự tính"><strong>Kết quả sau hành động</strong>
      {fields.filter((f) => f !== 'toRiverPercent' || result.street === 'flop').map((f) => {
        return <p key={f}>{fieldLine(f, feedback.grade.fields[f])}</p>;
      })}
      <p>{verdictLine(feedback)}</p>
    </div>}
    {showPreviousLine && <p className="sb-coach__prev" title={showPreviousLine}>{showPreviousLine}</p>}
    {level === 'show' && feedback && <p>{verdictLine(feedback)}</p>}
    {level === 'show' && error && <p role="alert">Không thể tính bảng số.</p>}
    {level === 'show' && progress && <p role="status">đang tính… {progress.done}/{progress.total}</p>}
    {level === 'show' && report && <div aria-label="Các con số" className="sb-coach__summary">
      <p>Pot odds: {report.potOdds ? `${numberVi(report.potOdds.requiredEquityPercent)}% · ${ratioVi(report.potOdds.potToCallLabel)}` : report.potOddsReasonVi}</p>
      <p>Outs: {report.outs ? `${report.outs.count} · không tính ${report.outs.dirty.length} outs bẩn, ${report.outs.chop.length} chia pot` : report.outsReasonVi}</p>
      {report.hitPercent && <p>Trúng lá kế: {numberVi(report.hitPercent.nextCardPercent)}% · tới river: {report.hitPercent.toRiverPercent === null ? '—' : `${numberVi(report.hitPercent.toRiverPercent)}%`} · Rule of 2: {report.hitPercent.ruleOf2Percent === null ? '—' : `${numberVi(report.hitPercent.ruleOf2Percent)}%`} · Rule of 4: {report.hitPercent.ruleOf4Percent === null ? '—' : `${numberVi(report.hitPercent.ruleOf4Percent)}%`}{report.hitPercent.ruleOf4AdjustedPercent !== null && ` · Rule of 4 điều chỉnh: ${numberVi(report.hitPercent.ruleOf4AdjustedPercent)}%`}</p>}
      <p>Equity dùng cho EV và kết luận: {numberVi(report.equity.effectiveEquity * 100)}% · {report.equity.overall.samples} mẫu</p>
      {report.equity.pots.length > 1 && <details><summary>Equity pot chính trước {report.equity.overall.opponentIds.length} đối thủ: {numberVi(report.equity.overall.equity * 100)}%</summary><p>Equity dùng cho EV là trung bình có trọng số theo từng pot ({report.equity.pots.filter((p) => p.estimate !== null).map((p) => `${p.labelVi} ${numberVi(p.estimate!.equity * 100)}%`).join(' · ')}).</p></details>}
      {report.equity.pots.length > 1 && report.assumptionsVi.filter((l) => l.startsWith('Người chưa hành động')).map((l) => <p key={l}>{displayLine(l)}</p>)}
      <p>EV fold: {numberVi(report.ev.fold.ev)} · call: {report.ev.call ? `${numberVi(report.ev.call.ev)} (ước tính)` : 'không áp dụng'} · check: {report.ev.check ? `${numberVi(report.ev.check.ev)} (ước tính)` : 'không áp dụng'}</p>
      <p>{verdict(report)}</p>
      {[...report.equity.overall.notesVi, ...report.equity.perRival.flatMap((r) => r.notesVi), ...report.equity.pots.flatMap((p) => p.estimate?.notesVi ?? [])].filter((line, i, all) => all.indexOf(line) === i).map((line, i) => <p key={i}>{displayLine(line)}</p>)}
      <details><summary>Đối đầu riêng (heads-up)</summary>
        {report.equity.perRival.map((r) => <p key={r.playerId}>{playerNames[r.playerId] ?? getRivalProfile(r.rivalId).display.name}: {numberVi(r.equity * 100)}% · {r.samples} mẫu</p>)}
      </details>
      <details><summary>Giả định</summary>
        {[...(report.outs?.assumptionsVi ?? []), ...report.assumptionsVi].filter((line, i, all) => all.indexOf(line) === i).map((line, i) => <p key={i}>{shortSeed(displayLine(line))}</p>)}
      </details>
    </div>}
    </>}
  </section>;
}
