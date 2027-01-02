import { RIVAL_DISPLAY_INFO } from '../../engine';
import type { DrillSpot } from '../../engine/drill';

export function getDrillSeatName(spot: DrillSpot, playerId: string): string {
  if (playerId === spot.heroId) return 'Bạn (Hero)';
  const rivalMeta = spot.rivalSeats[playerId];
  if (rivalMeta !== undefined) return rivalMeta.name;
  const rivalId = spot.seatRivalIds[playerId];
  return rivalId === undefined ? playerId : RIVAL_DISPLAY_INFO[rivalId].name;
}
