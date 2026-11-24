type DecisionIdentity = { session: number; hand: number; decisionIndex: number };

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
  return {
    dispose,
    replaceSession: dispose,
    track<T>(identity: DecisionIdentity, stop: () => void, accept: (value: T, isLatest: boolean) => void) {
      const started = generation;
      let finished = false;
      pending.add(stop);
      return (value: T) => {
        if (finished || generation !== started) return;
        finished = true;
        pending.delete(stop);
        stop();
        const isLatest = latest === null || identity.session !== latest.session || identity.hand > latest.hand ||
          (identity.hand === latest.hand && identity.decisionIndex > latest.decisionIndex);
        if (isLatest) latest = identity;
        accept(value, isLatest);
      };
    },
  };
}
