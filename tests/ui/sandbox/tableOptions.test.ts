import { describe, expect, it, vi } from 'vitest';
import {
  applySettingsUpdate,
  createSandboxSession,
  performHeroAction,
  stepOneBotTurn,
} from '../../../src/ui/sandbox/controller';
import {
  DEFAULT_SANDBOX_SETTINGS,
  hasTableRuleChanges,
  sanitizeSettings,
} from '../../../src/ui/sandbox/settings';
import { buildSandboxTableView } from '../../../src/ui/sandbox/tableView';

vi.mock('three', () => ({}));

const settings = { playerCount: 4, enabledRivalIds: ['ca', 'cao', 'nong'] as const };

function toHeroTurn() {
  let session = createSandboxSession({ seed: 'sandbox3d-1', settings });
  for (let i = 0; i < 20 && session.hand?.activePlayerId !== 'hero'; i++) {
    session = stepOneBotTurn(session);
  }
  expect(session.hand?.activePlayerId).toBe('hero');
  return session;
}

const shownRivals = (session: ReturnType<typeof toHeroTurn>, showRivals: boolean) =>
  buildSandboxTableView(session, 0, false, showRivals).seats.filter(
    (s) => s.id !== 'hero' && s.revealedCards !== null,
  ).length;

describe('sandbox table options', () => {
  it('shows rivals only when the option is on and hero has folded', () => {
    const playing = toHeroTurn();
    expect(shownRivals(playing, true)).toBe(0);

    const folded = performHeroAction(playing, 'fold');
    expect(folded.hand?.phase).toBe('betting');
    expect(shownRivals(folded, false)).toBe(0);
    expect(shownRivals(folded, true)).toBe(3);
  });

  it('keeps the 50 cap by default and repairs a broken stored value', () => {
    expect(DEFAULT_SANDBOX_SETTINGS.uncapped).toBe(false);
    expect(sanitizeSettings({ uncapped: true }).settings.uncapped).toBe(true);
    const broken = sanitizeSettings({ uncapped: 'yes' });
    expect(broken.settings.uncapped).toBe(false);
    expect(broken.recoveredFromCorrupt).toBe(true);
  });

  it('removes the cap from the next hand, never in the middle of one', () => {
    const session = toHeroTurn();
    const next = { ...session.appliedSettings, uncapped: true };
    expect(hasTableRuleChanges(session.appliedSettings, next)).toBe(true);
    const updated = applySettingsUpdate(session, next, 'apply-boundary');
    expect(updated.hand?.streetCap).toBe(50);
    expect(updated.appliedSettings.uncapped).toBe(false);
    expect(updated.pendingSettings?.uncapped).toBe(true);
  });
});
