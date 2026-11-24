import { getHeroTurnIdentity, performHeroAction } from '../controller';
import type { SandboxSessionState } from '../types';

export function applyGuardedHeroAction(previous: SandboxSessionState, action: 'fold' | 'check' | 'call' | 'bet' | 'raise', turnKey: string | null, generation: number): SandboxSessionState {
  return getHeroTurnIdentity(previous, generation) === turnKey ? performHeroAction(previous, action) : previous;
}
