import { useLayoutEffect, useRef, type ReactNode } from 'react';

export interface ModalProps {
  /** Id of the heading inside that names the dialog, or `label` when it has none. */
  readonly labelledBy?: string;
  readonly label?: string;
  readonly size?: 'wide' | 'xl';
  /** Also close on a press outside the box. */
  readonly closeOnBackdrop?: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * What had focus before the first dialog opened. It lives out here because one dialog can replace
 * another (loading, then the review), and the second one must not remember the first.
 */
let opener: HTMLElement | null = null;

/**
 * The one dialog shell. showModal() puts it in the browser's top layer, which keeps Tab inside
 * and turns Escape into a `cancel` event, so nothing here has to trap focus by hand.
 */
export function Modal({
  labelledBy,
  label,
  size,
  closeOnBackdrop,
  onClose,
  children,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const closedByUs = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const focused = document.activeElement;
    // A dialog being replaced still holds focus here, on a button that is about to be removed.
    if (focused instanceof HTMLElement && focused !== document.body && !focused.closest('dialog')) {
      opener = focused;
    }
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
      onPointerDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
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
