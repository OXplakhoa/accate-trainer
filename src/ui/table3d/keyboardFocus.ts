/**
 * Keeps a keyboard player's place at a 3D table.
 *
 * The buttons are hidden or made inert as soon as you act, and the browser then drops focus to
 * <body>, so the next Tab starts from the top of the page. Call the returned function after every
 * render: once one of `mainActions` can be used again, focus goes back to it.
 *
 * It waits while a key is down, because a held Enter repeats and would press the new button too.
 */
export function keepKeyboardFocus(
  root: HTMLElement,
  mainActions: readonly string[],
  signal: AbortSignal,
): () => void {
  let byKeyboard = false,
    wasInside = false;
  const down = new Set<string>();

  const restore = () => {
    if (!byKeyboard || !wasInside || down.size > 0) return;
    if (document.activeElement !== document.body) return;
    for (const id of mainActions) {
      const button = root.querySelector<HTMLButtonElement>(`#${id}`);
      if (!button || button.disabled || button.closest('[inert]')) continue;
      if (button.getClientRects().length === 0) continue; // hidden, or the whole table is
      button.focus({ preventScroll: true });
      return;
    }
  };

  const onWindow = { capture: true, signal };
  addEventListener(
    'keydown',
    (e) => {
      byKeyboard = true;
      down.add(e.code);
    },
    onWindow,
  );
  addEventListener(
    'keyup',
    (e) => {
      down.delete(e.code);
      restore();
    },
    onWindow,
  );
  addEventListener('blur', (e) => e.target === window && down.clear(), onWindow);
  addEventListener('pointerdown', () => (byKeyboard = false), onWindow);
  addEventListener(
    'focusin',
    (e) => {
      wasInside = root.contains(e.target as Node);
    },
    onWindow,
  );
  return restore;
}
