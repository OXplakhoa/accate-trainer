import type { ReactNode } from 'react';

export interface Table3dFailedProps {
  readonly onRetry: () => void;
  readonly children: ReactNode;
}

export function Table3dFailed({ onRetry, children }: Table3dFailedProps): ReactNode {
  return (
    <div className="accate-table3d-loading" role="alert">
      <p>{children}</p>
      <button type="button" onClick={onRetry}>
        Thử lại
      </button>
    </div>
  );
}
