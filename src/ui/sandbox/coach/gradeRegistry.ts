export type DecisionIdentity = {
  readonly sessionSeed?: string;
  readonly session: number;
  readonly hand: number;
  readonly decisionIndex: number;
};

function isAtLeastAsRecent(identity: DecisionIdentity, latest: DecisionIdentity | null): boolean {
  if (latest === null) return true;
  if ((identity.sessionSeed ?? '') !== (latest.sessionSeed ?? '') || identity.session !== latest.session) {
    return true;
  }
  if (identity.hand !== latest.hand) return identity.hand > latest.hand;
  return identity.decisionIndex >= latest.decisionIndex;
}

export function createGradeRegistry() {
  const pending = new Set<() => void>();
  let generation = 0;
  let latest: DecisionIdentity | null = null;
  const dispose = () => {
    generation += 1;
    for (const stop of pending) stop();
    pending.clear();
    latest = null;
  };
  const claimLatest = (identity: DecisionIdentity): boolean => {
    const isLatest = isAtLeastAsRecent(identity, latest);
    if (isLatest) latest = identity;
    return isLatest;
  };
  return {
    dispose,
    replaceSession: dispose,
    claimLatest,
    track<T>(identity: DecisionIdentity, stop: () => void, accept: (value: T, isLatest: boolean) => void) {
      const started = generation;
      let finished = false;
      pending.add(stop);
      return (value: T) => {
        if (finished || generation !== started) return;
        finished = true;
        pending.delete(stop);
        stop();
        accept(value, claimLatest(identity));
      };
    },
  };
}
