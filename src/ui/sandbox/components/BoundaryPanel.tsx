import {
  checkReadyForNextHand,
  chipValue,
  MAX_PLAYERS,
  planRivalAnteExchanges,
  type TableBoundaryState,
} from '../../../engine';
import { formatChipBreakdown, formatNumberVi, getPlayerName } from '../format';
import { HERO_PLAYER_ID, type SeatProfileInfo } from '../types';

export interface BoundaryPanelProps {
  readonly boundary: TableBoundaryState;
  readonly seatProfiles: Readonly<Record<string, SeatProfileInfo>>;
  readonly hasPendingSettings: boolean;
  readonly onRebuyPlayer: (playerId: string) => void;
  readonly onCashOutPlayer: (playerId: string) => void;
  readonly onInviteRival: () => void;
  readonly onSeatHeroBack: () => void;
  readonly onOpenExchange: () => void;
  readonly onStartNextHand: () => void;
  readonly onOpenReview?: (() => void) | undefined;
  readonly onClose?: (() => void) | undefined;
}

export function BoundaryPanel({
  boundary,
  seatProfiles,
  hasPendingSettings,
  onRebuyPlayer,
  onCashOutPlayer,
  onInviteRival,
  onSeatHeroBack,
  onOpenExchange,
  onStartNextHand,
  onOpenReview,
  onClose,
}: BoundaryPanelProps) {
  const readiness = checkReadyForNextHand(boundary);
  // Rivals make their own change when the next hand is dealt; only list seats that need the user.
  const missingAnteIds = planRivalAnteExchanges(boundary, [HERO_PLAYER_ID]).unresolvedPlayerIds;
  const heroSeated = boundary.seats.some((s) => s.playerId === HERO_PLAYER_ID);
  const bankTotal = chipValue(boundary.bank);

  return (
    <section className="sb-boundary-panel" aria-label="Quản lý ghế">
      {onClose && (
        <button
          type="button"
          className="sb-boundary-panel__close"
          aria-label="Đóng"
          onClick={onClose}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}
      <div className="sb-boundary-panel__head">
        <div>
          <h3>Quản lý ghế</h3>
          <p className="sb-muted">
            Đang ngồi: <strong className="sb-num">{boundary.seats.length}</strong> người · Kho chip:{' '}
            <strong className="sb-num">{formatNumberVi(bankTotal)}</strong> ({formatChipBreakdown(boundary.bank)})
          </p>
        </div>
        <div className="sb-boundary-panel__primary">
          {onOpenReview && (
            <button type="button" className="sb-btn sb-btn--secondary" onClick={onOpenReview}>
              Xem lại ván trước
            </button>
          )}
          <button
            type="button"
            className="sb-btn sb-btn--primary"
            disabled={
              readiness.zeroStackPlayerIds.length > 0 ||
              missingAnteIds.length > 0
            }
            onClick={onStartNextHand}
          >
            Chia ván tiếp theo
          </button>
        </div>
      </div>

      {hasPendingSettings && (
        <div className="sb-inline-alert sb-inline-alert--info">
          Có thay đổi Cài đặt đang chờ — sẽ được áp dụng trước khi chia ván mới.
        </div>
      )}

      {!heroSeated && (
        <div className="sb-inline-alert sb-inline-alert--info">
          <span>Bạn đã rời bàn và cash out. Bạn có thể ngồi lại bàn với buy-in 500.</span>
          <button type="button" className="sb-btn sb-btn--accent sb-btn--sm" onClick={onSeatHeroBack}>
            Ngồi lại bàn (+500)
          </button>
        </div>
      )}

      {readiness.needsPlayers > 0 && (
        <div className="sb-inline-alert sb-inline-alert--warning" role="alert">
          <span>
            Bàn chỉ còn {readiness.playerCount} người, cần ít nhất 4. Bấm &quot;Chia ván tiếp
            theo&quot; để tự mời thêm {readiness.needsPlayers} rival từ ghế chờ (+500 từ kho), hoặc
            mời thủ công.
          </span>
          <button type="button" className="sb-btn sb-btn--accent sb-btn--sm" onClick={onInviteRival}>
            Mời rival mới (+500)
          </button>
        </div>
      )}

      {readiness.zeroStackPlayerIds.length > 0 && (
        <div className="sb-inline-alert sb-inline-alert--warning" role="alert">
          <div className="sb-boundary-list">
            <strong>Ghế hết chip, cần Rebuy hoặc Rời bàn trước khi chia:</strong>
            {readiness.zeroStackPlayerIds.map((pid) => (
              <div key={pid} className="sb-boundary-item">
                <span>{getPlayerName(pid, seatProfiles)}</span>
                <div className="sb-boundary-item__btns">
                  <button
                    type="button"
                    className="sb-btn sb-btn--accent sb-btn--xs"
                    onClick={() => onRebuyPlayer(pid)}
                  >
                    Rebuy 500
                  </button>
                  <button
                    type="button"
                    className="sb-btn sb-btn--ghost sb-btn--xs"
                    onClick={() => onCashOutPlayer(pid)}
                  >
                    Rời bàn
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {missingAnteIds.length > 0 && (
        <div className="sb-inline-alert sb-inline-alert--warning" role="alert">
          <span>
            Thiếu chip 5 để đóng ante:{' '}
            {missingAnteIds
              .map((pid) => getPlayerName(pid, seatProfiles))
              .join(', ')}
            . Hãy đổi chip với người chơi khác trên bàn.
          </span>
          <button type="button" className="sb-btn sb-btn--accent sb-btn--sm" onClick={onOpenExchange}>
            Đổi chip ngay
          </button>
        </div>
      )}

      <div className="sb-boundary-footer">
        {boundary.seats.length < MAX_PLAYERS && (
          <button type="button" className="sb-btn sb-btn--secondary sb-btn--sm" onClick={onInviteRival}>
            + Mời thêm rival
          </button>
        )}
        <button type="button" className="sb-btn sb-btn--secondary sb-btn--sm" onClick={onOpenExchange}>
          Đổi chip giữa các ghế
        </button>
      </div>
    </section>
  );
}
