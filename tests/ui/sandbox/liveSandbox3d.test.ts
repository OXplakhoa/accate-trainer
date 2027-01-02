import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toLiveSceneSnapshot } from '../../../src/ui/liveSandbox3d/snapshot';
import { buildSandboxTableView } from '../../../src/ui/sandbox/tableView';
import {
  createSandboxSession,
  enterHandBoundary,
  performHeroAction,
  stepOneBotTurn,
} from '../../../src/ui/sandbox/controller';
import { formatCardShort } from '../../../src/ui/sandbox/format';
import { HERO_PLAYER_ID, type SandboxTableView } from '../../../src/ui/sandbox/types';

describe('live Sandbox table integration', () => {
  beforeEach(() => { vi.spyOn(globalThis.performance, 'now').mockReturnValue(0); });
  afterEach(() => { vi.restoreAllMocks(); });
  it('builds the table view from the real seeded public table and Hero cards', () => {
    const session = createSandboxSession({
      seed: 'live-table-test',
      settings: { playerCount: 4, enabledRivalIds: ['ca', 'cao', 'nong'] },
    });
    const view = buildSandboxTableView(session, 0, true);
    expect(view.board).toEqual(session.hand?.board.map(formatCardShort));
    expect(view.heroCards).toHaveLength(2);
    expect(view.occupiedRivals.slice().sort()).toEqual(['ca', 'cao', 'nong']);
    expect(view.pot).toBeGreaterThan(0);
    expect(view.street).toBe(session.hand?.street);
    expect(Object.keys(view)).not.toContain('hand');
    expect(view.activePlayerName).toBeTruthy();
  });

  it('maps live values and all 9 rivals, including boundary state', () => {
    const view: SandboxTableView = {
      potChips: { 5: 0, 10: 3, 50: 0, 100: 2 }, handNumber: 1, timelineLength: 2, dealerSeatId: 'hero', seats: [], payoutTransfers: [],
      pot: 230, call: 25, heroCards: ['A♥', '10♠'],
      board: ['2♣', '3♦', '4♥', '5♠', '6♣'], street: 'river',
      occupiedRivals: ['ca', 'nong', 'da', 'soi', 'dien', 'dai-gia', 'tho', 'bay'], activeRival: 'da',
      activePlayerName: 'Đá', reducedMotion: true,
    };
    expect(toLiveSceneSnapshot(view)).toEqual({
      pot: 230, call: 25, heroCards: view.heroCards, board: view.board,
      live: { potChips: view.potChips, handNumber: 1, timelineLength: 2, dealerSeatId: 'hero', seats: [], payoutTransfers: [], street: 'river', occupiedRivals: ['ca', 'nong', 'da', 'soi', 'dien', 'dai-gia', 'tho', 'bay'], activeRival: 'da', activePlayerName: 'Đá' },
    });
    const boundary = toLiveSceneSnapshot({
      ...view, pot: 0, potChips: { 5: 0, 10: 0, 50: 0, 100: 0 }, call: 0, heroCards: [], board: [], street: null, dealerSeatId: null,
      occupiedRivals: ['cao'], activeRival: null, activePlayerName: null,
    });
    expect(boundary.live).toEqual({ potChips: { 5: 0, 10: 0, 50: 0, 100: 0 }, handNumber: 1, timelineLength: 2, dealerSeatId: null, seats: [], payoutTransfers: [], street: null, occupiedRivals: ['cao'], activeRival: null, activePlayerName: null });
    expect(boundary.board).toEqual([]);
  });

  it('shows an empty pot between hands', () => {
    let s = createSandboxSession({
      seed: 'pot-zero-boundary-test',
      settings: { playerCount: 4, enabledRivalIds: ['ca', 'cao', 'nong'] },
    });
    let guard = 0;
    while (s.phase === 'in-hand' && s.hand?.phase === 'betting' && guard < 100) {
      if (s.hand.activePlayerId === HERO_PLAYER_ID) {
        s = performHeroAction(s, 'fold');
      } else {
        s = stepOneBotTurn(s);
      }
      guard++;
    }
    const boundarySession = enterHandBoundary(s);
    expect(boundarySession.phase).toBe('between-hands');
    expect(boundarySession.boundary).not.toBeNull();

    expect(buildSandboxTableView(boundarySession, 0, true).pot).toBe(0);
  });
});
