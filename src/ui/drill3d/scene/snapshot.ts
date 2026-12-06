import { RIVAL_IDS } from '../../../engine';
import type {
  LessonHighlight,
  LiveSceneDetails,
  SceneRival,
  SceneTableSnapshot,
} from '../contract';

/** Default 3 rivals shown in the fixed 4-seat Drill scene. */
export const ALL_SCENE_RIVALS: readonly SceneRival[] = ['ca', 'cao', 'nong'];

/** All 9 rivals supported by the 4–10 seat 3D table. */
export const ALL_RIVAL_IDS: readonly SceneRival[] = RIVAL_IDS;

export const RIVAL_LABELS_VI: Record<SceneRival, string> = {
  da: 'Đá',
  ca: 'Cá',
  cao: 'Cáo',
  soi: 'Sói',
  dien: 'Điên',
  'dai-gia': 'Đại gia',
  tho: 'Thỏ',
  bay: 'Bẫy',
  nong: 'Nóng',
};

export const LIVE_STREET_LABELS_VI: Record<NonNullable<LiveSceneDetails['street']>, string> = {
  preflop: 'Preflop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
};

export function isLiveSnapshot(spot: SceneTableSnapshot): boolean {
  return spot.live !== undefined;
}

export function getOccupiedRivals(spot: SceneTableSnapshot): readonly SceneRival[] {
  return spot.live ? spot.live.occupiedRivals : ALL_SCENE_RIVALS;
}

export function getLiveStreetLabel(street: LiveSceneDetails['street']): string {
  return street ? LIVE_STREET_LABELS_VI[street] : 'Chờ ván mới';
}

export function getEffectiveHighlight(
  spot: SceneTableSnapshot,
  highlight: LessonHighlight,
): LessonHighlight {
  if (spot.live && highlight === 'outs') {
    return null;
  }
  return highlight;
}

export function shouldShowOuts(spot: SceneTableSnapshot, highlight: LessonHighlight): boolean {
  return !spot.live && highlight === 'outs';
}

export function shouldShowRiverPlaceholder(spot: SceneTableSnapshot): boolean {
  if (spot.board.length >= 5) {
    return false;
  }
  if (!spot.live) {
    return true;
  }
  return spot.board.length === 4 && spot.live.street === 'turn';
}

export function isRivalCardsVisible(spot: SceneTableSnapshot, rival: SceneRival): boolean {
  if (!spot.live) {
    return true;
  }
  return spot.live.street !== null && spot.live.occupiedRivals.includes(rival);
}
