import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { DrillSceneProps } from '../drill3d/contract';

const LazyDrillScene = lazy(() =>
  import('../drill3d/scene/DrillScene').then((m) => ({ default: m.DrillScene })),
);

interface Table3dBoundaryProps {
  readonly onWebglFailed?: () => void;
  readonly children: ReactNode;
}

interface Table3dBoundaryState {
  readonly failed: boolean;
}

class Table3dErrorBoundary extends Component<Table3dBoundaryProps, Table3dBoundaryState> {
  public override state: Table3dBoundaryState = { failed: false };

  public static getDerivedStateFromError(): Table3dBoundaryState {
    return { failed: true };
  }

  public override componentDidCatch(): void {
    this.props.onWebglFailed?.();
  }

  public override render(): ReactNode {
    if (this.state.failed) {
      return null;
    }
    return this.props.children;
  }
}

export function LazyTable3d(props: DrillSceneProps): ReactNode {
  return (
    <Table3dErrorBoundary onWebglFailed={props.onWebglFailed}>
      <Suspense
        fallback={
          <div className="accate-table3d-loading" role="status" aria-live="polite">
            Đang tải bàn poker 3D…
          </div>
        }
      >
        <LazyDrillScene {...props} />
      </Suspense>
    </Table3dErrorBoundary>
  );
}

export default LazyTable3d;
