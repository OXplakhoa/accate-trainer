import type { SceneTableSnapshot } from '../drill3d/contract';
import type { SandboxTableView } from '../sandbox/types';

export function toLiveSceneSnapshot(view: SandboxTableView): SceneTableSnapshot {
  return {
    pot: view.pot,
    call: view.call,
    heroCards: view.heroCards,
    board: view.board,
    live: {
      potChips: view.potChips,
      handNumber: view.handNumber,
      timelineLength: view.timelineLength,
      dealerSeatId: view.dealerSeatId,
      seats: view.seats,
      payoutTransfers: view.payoutTransfers,
      street: view.street,
      occupiedRivals: view.occupiedRivals,
      activeRival: view.activeRival,
      activePlayerName: view.activePlayerName,
      nongTilted: view.nongTilted,
      lastDeclaredSeatId: view.lastDeclaredSeatId,
    },
  };
}
