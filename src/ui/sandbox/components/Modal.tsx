import { useLayoutEffect, useRef, type ReactNode } from 'react';

export interface ModalProps {
  /** Id of the heading inside that names the dialog, or `label` when it has none. */
  readonly labelledBy?: string;
  readonly label?: string;
  readonly size?: 'wide' | 'xl';
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * What had focus before the first dialog opened. It lives out here because one dialog can replace
 * another (loading, then the review): the second one would only find <body> focused.
 */
let opener: HTMLElement | null = null;

/**
 * The one dialog shell. showModal() puts it in the browser's top layer, which keeps Tab inside
 * and turns Escape into a `cancel` event, so nothing here has to trap focus by hand.
 */
export function Modal({ labelledBy, label, size, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const closedByUs = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused !== document.body) opener = focused;
    closedByUs.current = false;
    dialog.showModal();
    return () => {
      closedByUs.current = true;
      dialog.close();
      // The 3D table stays `inert` until its own effect runs, so give focus back after that.
      setTimeout(() => {
        if (document.activeElement !== document.body) return;
        opener?.focus({ preventScroll: true });
        if (document.activeElement === opener) opener = null;
      });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="sb-modal-backdrop"
      aria-labelledby={labelledBy}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // The browser may close it without asking first, e.g. on a second quick Escape.
      onClose={(event) => {
        if (!closedByUs.current && !event.currentTarget.open) onClose();
      }}
    >
      <div className={`sb-modal${size ? ` sb-modal--${size}` : ''}`}>{children}</div>
    </dialog>
  );
}
