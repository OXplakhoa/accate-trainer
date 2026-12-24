/**
 * Tells an effect whether its key really changed.
 *
 * `<Activity mode="hidden">` keeps component state but re-runs every effect when the tab is shown
 * again. An effect that clears state must therefore ignore a re-run with the same key.
 */
export function createChangeGate<T>(initial: T): (next: T) => boolean {
  let last = initial;
  return (next) => {
    if (Object.is(last, next)) return false;
    last = next;
    return true;
  };
}
