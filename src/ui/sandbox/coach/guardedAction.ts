import { getHeroTurnIdentity, performHeroAction } from '../controller';
import type { SandboxSessionState } from '../types';

export type HeroActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise';

export function applyGuardedHeroAction(previous: SandboxSessionState, action: HeroActionType, turnKey: string | null, generation: number): SandboxSessionState {
  return getHeroTurnIdentity(previous, generation) === turnKey ? performHeroAction(previous, action) : previous;
}
