import { useEffect, useState } from 'react';
import type { CoachField, CoachGradeSummary } from '../../engine';
import type { DrillAttemptRecord } from '../../engine/drill';
import { RIVAL_IDS } from '../../engine';
import {
  DRILL_CONCEPT_IDS,
  DRILL_CONCEPT_TITLES_VI,
  type ActiveDrillLevel,
  type DrillConceptId,
  type DrillLevel,
  type DrillProgressReport,
} from '../../engine/drill';
import { RivalAvatar } from './VisualComponents';

function formatMetricPct(value: number | null, decimals = 1): string {
  if (value === null) {
    return 'Chưa đo';
  }
  return `${value.toFixed(decimals).replace(/\.0$/, '').replace('.', ',')}%`;
}

function formatMetricPp(value: number | null, decimals = 2): string {
  if (value === null) {
    return 'Chưa đo';
  }
  return `±${value.toFixed(decimals).replace(/\.00$/, '').replace('.', ',')} điểm %`;
}

function formatChipEv(value: number | null): string {
  if (value === null) {
    return 'Chưa đo';
  }
  return `${value.toFixed(1).replace('.', ',')} chip`;
}

const coachFieldLabels: Record<CoachField, string> = { outs: 'Outs', nextCardPercent: '% trúng 1 lá', toRiverPercent: '% tới river', potOddsPercent: 'Pot odds (%)' };

/** the newest rows, newest first */
const SHOWN_ROWS = 50;

export function ProgressSourceRows({ source, attempts, sandboxGrades }: { source: 'all' | 'drill' | 'sandbox'; attempts: readonly DrillAttemptRecord[]; sandboxGrades: readonly CoachGradeSummary[] }) {
  return <section aria-label="Lịch sử theo nguồn">
    {source !== 'sandbox' && attempts.slice(-SHOWN_ROWS).reverse().map((attempt) => <p key={attempt.attemptId}>Drill · {DRILL_CONCEPT_TITLES_VI[attempt.conceptId] ?? 'Khái niệm không xác định'} · Cấp {attempt.level}</p>)}
    {source !== 'drill' && sandboxGrades.slice(-SHOWN_ROWS).reverse().map((grade, index) => <div key={index}>Sandbox · {grade.street} {Object.entries(grade.fields).map(([field, value]) => <span key={field}> · {coachFieldLabels[field as CoachField]}: {value.given === null ? 'Bỏ qua' : `${value.given} / ${value.expected} · lệch ${Math.abs(value.delta ?? 0).toFixed(1).replace('.', ',')}`}</span>)}</div>)}
  </section>;
}

export function ProgressView(props: {
  readonly report: DrillProgressReport;
  readonly attempts?: readonly DrillAttemptRecord[];
  readonly sandboxGrades?: readonly CoachGradeSummary[];
  readonly storageAvailable: boolean;
  readonly storageWarningVi: string | null;
  readonly onStartPractice: (level: DrillLevel, conceptId?: DrillConceptId) => void;
  readonly onResetProgress: () => void;
}) {
  const { report, storageAvailable, storageWarningVi, onStartPractice, onResetProgress } = props;
  const { metrics } = report;
  const [source, setSource] = useState<'all' | 'drill' | 'sandbox'>('all');
  const attempts = props.attempts ?? [];
  const sandboxGrades = props.sandboxGrades ?? [];
  const hasHistory =
    !report.isEmpty || report.completedLessons.length > 0 || sandboxGrades.length > 0;
  const [confirmingReset, setConfirmingReset] = useState(false);
  // cleanup also runs when another screen takes over, so the question is not left open
  useEffect(() => () => setConfirmingReset(false), []);

  const rivalWithMostData = RIVAL_IDS.map((id) => metrics.byRival[id]).sort(
    (a, b) => b.measuredCount - a.measuredCount,
  )[0]!;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="drill-nav-group" style={{ justifyContent: 'space-between' }}>
      <label>Nguồn <select aria-label="Nguồn tiến bộ" value={source} onChange={(event) => setSource(event.target.value as typeof source)}><option value="all">Tất cả</option><option value="drill">Drill</option><option value="sandbox">Sandbox</option></select></label>
        {hasHistory && !confirmingReset && (
          <button type="button" className="drill-btn drill-btn-danger" onClick={() => setConfirmingReset(true)}>
            Xoá lịch sử luyện tập
          </button>
        )}
        {confirmingReset && (
          <div className="drill-nav-group" role="group" aria-label="Xác nhận xoá lịch sử">
            <span>Xoá hết lượt Drill, bài học và điểm Sandbox?</span>
            <button type="button" className="drill-btn" autoFocus onClick={() => setConfirmingReset(false)}>
              Giữ lại
            </button>
            <button
              type="button"
              className="drill-btn drill-btn-danger"
              onClick={() => {
                setConfirmingReset(false);
                onResetProgress();
              }}
            >
              Xoá hết
            </button>
          </div>
        )}
      </div>
      <ProgressSourceRows source={source} attempts={attempts} sandboxGrades={sandboxGrades} />
      {source !== 'sandbox' && <>
      {!storageAvailable || storageWarningVi !== null ? (
        <div className="drill-banner drill-banner-warn" role="status">
          <span>
            ⚠️{' '}
            {storageWarningVi ??
              'Trình duyệt đang chặn lưu trữ cục bộ (localStorage); tiến bộ vẫn được giữ trong phiên hiện tại.'}
          </span>
        </div>
      ) : null}

      {report.overallLevelUpSuggestion.shouldSuggestLevelUp &&
      report.overallLevelUpSuggestion.messageVi !== null ? (
        <div className="drill-banner drill-banner-good" role="status">
          <span>🏆 {report.overallLevelUpSuggestion.messageVi}</span>
          {report.overallLevelUpSuggestion.suggestedNextLevel !== null ? (
            <button
              type="button"
              className="drill-btn drill-btn-primary"
              onClick={() =>
                onStartPractice(report.overallLevelUpSuggestion.suggestedNextLevel!)
              }
            >
              Chuyển sang Cấp {report.overallLevelUpSuggestion.suggestedNextLevel} →
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Header & Empty State */}
      <div className="drill-controls-bar">
        <div>
          <h2 style={{ margin: 0, color: 'var(--drill-accent)', fontSize: '1.15rem' }}>
            Tiến bộ
          </h2>
          <div style={{ fontSize: '0.84rem', color: 'var(--drill-text-muted)' }}>
            <strong>{report.totalAttempts}</strong> lượt · Bài học:{' '}
            <strong>{report.completedLessons.length}/7</strong>
          </div>
        </div>
        <div className="drill-nav-group">
          <button
            type="button"
            className="drill-btn drill-btn-primary"
            onClick={() => onStartPractice(1)}
          >
            Luyện tiếp
          </button>
        </div>
      </div>

      {report.isEmpty ? (
        <div className="drill-action-panel" role="status" aria-label="Trạng thái trống màn Tiến bộ">
          <h3 style={{ margin: 0, color: 'var(--drill-accent)' }}>
            Chưa có lượt luyện tập nào
          </h3>
          <div className="drill-nav-group">
            <button
              type="button"
              className="drill-btn drill-btn-primary"
              onClick={() => onStartPractice(1, 'outs')}
            >
              Luyện Cấp 1
            </button>
            <button
              type="button"
              className="drill-btn"
              onClick={() => onStartPractice(0, 'outs')}
            >
              Bài học Cấp 0
            </button>
          </div>
        </div>
      ) : null}

      {/* 8 Core Metrics Grid */}
      <section aria-label="8 chỉ số cốt lõi">
        <div className="drill-progress-grid">
          {/* #1: Đếm outs đúng */}
          <div className="drill-metric-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--drill-text-muted)' }}>#1 · Đếm outs đúng</span>
              <span className="drill-badge">Mục tiêu ≥ 90%</span>
            </div>
            <div className="drill-metric-value">
              {formatMetricPct(metrics.outsAccuracy.accuracyPercent)}
            </div>
            {metrics.outsAccuracy.measuredCount > 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--drill-text-muted)' }}>
                {metrics.outsAccuracy.correctCount}/{metrics.outsAccuracy.measuredCount}
                {metrics.outsAccuracy.meanAbsoluteError !== null
                  ? ` · sai số TB ${metrics.outsAccuracy.meanAbsoluteError.toFixed(2).replace('.', ',')} lá`
                  : ''}
              </div>
            ) : null}
          </div>

          {/* #2: Sai số outs -> % */}
          <div className="drill-metric-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--drill-text-muted)' }}>#2 · Sai số quy outs → %</span>
              <span className="drill-badge">Mục tiêu ≤ 3 điểm %</span>
            </div>
            <div className="drill-metric-value">
              {formatMetricPp(metrics.outsPercentError.meanAbsoluteErrorPp)}
            </div>
            {metrics.outsPercentError.measuredCount > 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--drill-text-muted)' }}>
                {metrics.outsPercentError.withinTargetCount}/{metrics.outsPercentError.measuredCount} đạt ≤ 3%
              </div>
            ) : null}
          </div>

          {/* #3: Sai số pot odds */}
          <div className="drill-metric-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--drill-text-muted)' }}>#3 · Sai số Pot Odds</span>
              <span className="drill-badge">Mục tiêu ≤ 3 điểm %</span>
            </div>
            <div className="drill-metric-value">
              {formatMetricPp(metrics.potOddsError.meanAbsoluteErrorPp)}
            </div>
            {metrics.potOddsError.measuredCount > 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--drill-text-muted)' }}>
                {metrics.potOddsError.withinTargetCount}/{metrics.potOddsError.measuredCount} đạt ≤ 3%
              </div>
            ) : null}
          </div>

          {/* #4: Quyết định đúng ở spot rõ */}
          <div className="drill-metric-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--drill-text-muted)' }}>#4 · Quyết định đúng ở Spot rõ</span>
              <span className="drill-badge">Mục tiêu ≥ 90%</span>
            </div>
            <div className="drill-metric-value">
              {formatMetricPct(metrics.clearSpotAccuracy.accuracyPercent)}
            </div>
            {metrics.clearSpotAccuracy.measuredCount > 0 ||
            metrics.clearSpotAccuracy.excludedMarginalCount > 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--drill-text-muted)' }}>
                {metrics.clearSpotAccuracy.measuredCount} spot rõ
                {metrics.clearSpotAccuracy.excludedMarginalCount > 0
                  ? ` · bỏ qua ${metrics.clearSpotAccuracy.excludedMarginalCount} sát nút`
                  : ''}
              </div>
            ) : null}
          </div>

          {/* #5: EV mất / quyết định */}
          <div className="drill-metric-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--drill-text-muted)' }}>#5 · EV mất / quyết định</span>
              <span className="drill-badge">Mục tiêu: giảm dần</span>
            </div>
            <div className="drill-metric-value">
              {formatChipEv(metrics.evLossPerDecision.meanEvLoss)}
            </div>
            {metrics.evLossPerDecision.measuredCount > 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--drill-text-muted)' }}>
                {metrics.evLossPerDecision.measuredCount} lượt
                {metrics.evLossPerDecision.isDecreasingTrend !== null
                  ? metrics.evLossPerDecision.isDecreasingTrend
                    ? ' · ✓ Đang giảm'
                    : ' · ⚠️ Cần giảm'
                  : ''}
              </div>
            ) : null}
          </div>

          {/* #6: Tốc độ trung vị câu đúng */}
          <div className="drill-metric-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--drill-text-muted)' }}>#6 · Tốc độ trung vị câu đúng</span>
              <span className="drill-badge">
                Mục tiêu &lt; {metrics.medianSpeedCorrect.targetClockSeconds}s
              </span>
            </div>
            <div className="drill-metric-value">
              {metrics.medianSpeedCorrect.medianSeconds !== null
                ? `${metrics.medianSpeedCorrect.medianSeconds.toFixed(1).replace('.', ',')}s`
                : 'Chưa đo'}
            </div>
            {metrics.medianSpeedCorrect.measuredCount > 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--drill-text-muted)' }}>
                {metrics.medianSpeedCorrect.measuredCount} câu đúng
              </div>
            ) : null}
          </div>

          {/* #7: Đọc board texture */}
          <div className="drill-metric-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--drill-text-muted)' }}>#7 · Đọc Board Texture</span>
              <span className="drill-badge">Mục tiêu ≥ 85%</span>
            </div>
            <div className="drill-metric-value">
              {formatMetricPct(metrics.boardTextureAccuracy.accuracyPercent)}
            </div>
            {metrics.boardTextureAccuracy.measuredCount > 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--drill-text-muted)' }}>
                {metrics.boardTextureAccuracy.correctCount}/{metrics.boardTextureAccuracy.measuredCount}
              </div>
            ) : null}
          </div>

          {/* #8: Đọc theo kiểu rival */}
          <div className="drill-metric-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--drill-text-muted)' }}>#8 · Đọc theo kiểu Rival</span>
              <span className="drill-badge">9 nhân vật</span>
            </div>
            <div className="drill-metric-value" style={{ fontSize: '1.1rem' }}>
              {rivalWithMostData.measuredCount > 0
                ? `${rivalWithMostData.name}: ${formatMetricPct(rivalWithMostData.accuracyPercent)}`
                : 'Chưa đo'}
            </div>
            {rivalWithMostData.measuredCount > 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--drill-text-muted)' }}>
                {rivalWithMostData.insightVi}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Breakdown 1: Theo Cấp độ (Level 1, 2, 3) */}
      <section className="drill-action-panel" aria-label="Tiến bộ theo cấp độ">
        <h3 style={{ margin: 0, color: 'var(--drill-accent)', fontSize: '1.02rem' }}>
          Theo cấp độ
        </h3>
        <div className="drill-progress-grid">
          {([1, 2, 3] as const).map((lvl: ActiveDrillLevel) => {
            const item = report.byLevel[lvl];
            return (
              <div key={lvl} className="drill-feedback-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{item.titleVi}</strong>
                  <span className="drill-badge">{item.measuredCount} lượt</span>
                </div>
                <div>
                  Độ chính xác: <strong>{formatMetricPct(item.accuracyPercent)}</strong> ({item.correctDecisions}/{item.measuredCount})
                </div>
                <div>
                  EV mất TB: <strong>{formatChipEv(item.meanEvLoss)}</strong> · Dùng hint:{' '}
                  <strong>{item.hintUsedCount}</strong>
                </div>
                <div>
                  Tốc độ trung vị (câu đúng):{' '}
                  <strong>
                    {item.medianCorrectTimeMs !== null
                      ? `${(item.medianCorrectTimeMs / 1000).toFixed(1).replace('.', ',')}s`
                      : 'Chưa đo'}
                  </strong>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--drill-text-muted)' }}>
                  20 lượt gần nhất: {item.levelUpSuggestion.recentCorrectCount}/
                  {item.levelUpSuggestion.recentAttemptCount}
                </div>
                <button
                  type="button"
                  className="drill-btn"
                  onClick={() => onStartPractice(lvl)}
                >
                  Luyện ở {item.titleVi}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Breakdown 2: Theo Khái niệm (7 concepts) */}
      <section className="drill-action-panel" aria-label="Tiến bộ theo khái niệm">
        <h3 style={{ margin: 0, color: 'var(--drill-accent)', fontSize: '1.02rem' }}>
          Theo khái niệm
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="drill-table">
            <thead>
              <tr>
                <th>Khái niệm</th>
                <th>Bài Cấp 0</th>
                <th>Số lượt</th>
                <th>Quyết định đúng</th>
                <th>EV mất TB</th>
                <th>Đếm Outs đúng</th>
                <th>Sai số Pot Odds</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {DRILL_CONCEPT_IDS.map((cid) => {
                const c = report.byConcept[cid];
                return (
                  <tr key={cid}>
                    <td>
                      <strong>{c.titleVi}</strong>
                    </td>
                    <td>{c.lessonCompleted ? '✓ Đã học' : 'Chưa học'}</td>
                    <td>{c.measuredCount}</td>
                    <td>{formatMetricPct(c.accuracyPercent)}</td>
                    <td>{formatChipEv(c.meanEvLoss)}</td>
                    <td>{formatMetricPct(c.outsAccuracyPercent)}</td>
                    <td>{formatMetricPp(c.potOddsMeanErrorPp)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="drill-btn"
                          style={{ padding: '4px 8px', minHeight: 30, fontSize: '0.78rem' }}
                          onClick={() => onStartPractice(0, cid)}
                        >
                          Học Cấp 0
                        </button>
                        <button
                          type="button"
                          className="drill-btn drill-btn-primary"
                          style={{ padding: '4px 8px', minHeight: 30, fontSize: '0.78rem' }}
                          onClick={() => onStartPractice(1, cid)}
                        >
                          Luyện
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Breakdown 3: Theo từng Rival (9 characters) */}
      <section className="drill-action-panel" aria-label="Tiến bộ theo từng nhân vật Rival">
        <h3 style={{ margin: 0, color: 'var(--drill-accent)', fontSize: '1.02rem' }}>
          Theo từng Rival
        </h3>
        <div className="drill-progress-grid">
          {RIVAL_IDS.map((rid) => {
            const r = report.byRival[rid];
            return (
              <div key={rid} className="drill-feedback-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <RivalAvatar
                    rivalId={rid}
                    isTilted={rid === 'nong' && r.tiltedEncounterCount > 0}
                    size={34}
                  />
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {r.name}{' '}
                      <span style={{ fontSize: '0.76rem', color: 'var(--drill-accent)' }}>
                        ({r.styleLabel})
                      </span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--drill-text-muted)' }}>
                      Số lần đối đầu: {r.measuredCount}
                      {rid === 'nong' ? ` (khi tilt: ${r.tiltedEncounterCount})` : ''}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                  <span>Chính xác: <strong>{formatMetricPct(r.accuracyPercent)}</strong></span>
                  <span>Spot rõ: <strong>{formatMetricPct(r.clearSpotAccuracyPercent)}</strong></span>
                  <span>EV mất: <strong>{formatChipEv(r.meanEvLoss)}</strong></span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--drill-text-muted)' }}>
                  Call sai: {r.wrongCallCount} · Fold sai: {r.wrongFoldCount}
                </div>
                <div
                  style={{
                    fontSize: '0.8rem',
                    color:
                      r.wrongCallCount > 0 || r.wrongFoldCount > 0
                        ? 'var(--drill-warn)'
                        : 'var(--drill-good)',
                  }}
                >
                  {r.insightVi}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Breakdown 4: Xu hướng theo Thời gian (byTime) */}
      <section className="drill-action-panel" aria-label="Xu hướng theo thời gian">
        <h3 style={{ margin: 0, color: 'var(--drill-accent)', fontSize: '1.02rem' }}>
          Theo thời gian
        </h3>
        {report.byTime.length === 0 ? (
          <div style={{ color: 'var(--drill-text-muted)', fontSize: '0.86rem' }}>
            Chưa có dữ liệu theo thời gian.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="drill-table">
              <thead>
                <tr>
                  <th>Lần</th>
                  <th>Cấp</th>
                  <th>Khái niệm</th>
                  <th>Rival chính</th>
                  <th>Kết quả quyết định</th>
                  <th>Chính xác trượt (5 lần)</th>
                  <th>EV mất</th>
                  <th>EV mất trượt</th>
                  <th>Tốc độ</th>
                </tr>
              </thead>
              <tbody>
                {[...report.byTime]
                  .slice(-15)
                  .reverse()
                  .map((pt) => (
                    <tr key={pt.sequenceIndex}>
                      <td>{pt.labelVi}</td>
                      <td>Cấp {pt.level}</td>
                      <td>{ report.byConcept[pt.conceptId].titleVi }</td>
                      <td>{report.byRival[pt.primaryRivalId].name}</td>
                      <td
                        style={{
                          color: pt.isDecisionCorrect ? 'var(--drill-good)' : 'var(--drill-bad)',
                          fontWeight: 700,
                        }}
                      >
                        {pt.isDecisionCorrect ? '✓ Đúng (+EV)' : '✗ Chưa tối ưu'}
                      </td>
                      <td>{formatMetricPct(pt.rollingAccuracyPercent)}</td>
                      <td>{formatChipEv(pt.evLoss)}</td>
                      <td>{formatChipEv(pt.rollingMeanEvLoss)}</td>
                      <td>
                        {pt.responseTimeMs !== null
                          ? `${(pt.responseTimeMs / 1000).toFixed(1).replace('.', ',')}s`
                          : '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </>}
    </div>
  );
}
