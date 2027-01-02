import { lazy, useEffect, type ReactNode } from 'react';
import type { DrillSceneProps } from '../drill3d/contract';

function FailedTable3dLoader({ onWebglFailed }: DrillSceneProps): ReactNode {
  useEffect(() => {
    onWebglFailed?.();
  }, [onWebglFailed]);
  return null;
}

/** the 3D table in its own chunk; if the chunk cannot load, the owner falls back to 2D */
export const LazyTable3d = lazy(() =>
  import('./LazyTable3d')
    .then((m) => ({ default: m.LazyTable3d }))
    .catch(() => ({ default: FailedTable3dLoader })),
);
