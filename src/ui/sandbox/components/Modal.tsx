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
 * The one dialog shell. showModal() puts it in the browser's top layer, which keeps Tab inside
 * and turns Escape into a `cancel` event, so nothing here has to trap focus by hand.
 */
export function Modal({ labelledBy, label, size, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      // The 3D table stays `inert` until its own effect runs, so give focus back after that.
      setTimeout(() => {
        if (document.activeElement === document.body) opener?.focus({ preventScroll: true });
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
    >
      <div className={`sb-modal${size ? ` sb-modal--${size}` : ''}`}>{children}</div>
    </dialog>
  );
}
