import {
  Component,
  useCallback,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { Table3dFailed } from './Table3dFailed';

interface BoundaryProps {
  readonly onFailed: () => void;
  readonly children: ReactNode;
}

class Table3dErrorBoundary extends Component<BoundaryProps, { readonly failed: boolean }> {
  public override state = { failed: false };

  public static getDerivedStateFromError() {
    return { failed: true };
  }

  public override componentDidCatch(): void {
    this.props.onFailed();
  }

  public override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export interface Table3dSlotProps<P> {
  /** brings in the table's own chunk; must be the same function on every render */
  readonly load: () => Promise<ComponentType<P>>;
  readonly children: (Table: ComponentType<P>, onFailed: () => void) => ReactNode;
}

/**
 * Where a 3D table lives: loads it, and if it cannot load, start or keep its WebGL context,
 * says so in the same place with a way to try again. The hand lives outside, so it survives a retry.
 */
export function Table3dSlot<P>({ load, children }: Table3dSlotProps<P>): ReactNode {
  const [loaded, setLoaded] = useState<{ readonly Table: ComponentType<P> } | null>(null);
  const [failed, setFailed] = useState(false);
  const onFailed = useCallback(() => setFailed(true), []);

  // not React.lazy: that remembers a failed download, so a retry could never work
  useEffect(() => {
    if (loaded || failed) return;
    let stale = false;
    load().then(
      (Table) => {
        if (!stale) setLoaded({ Table });
      },
      (error: unknown) => {
        if (stale) return;
        console.error('Không tải được bàn 3D', error);
        setFailed(true);
      },
    );
    return () => {
      stale = true;
    };
  }, [load, loaded, failed]);

  if (failed) {
    return <Table3dFailed onRetry={() => setFailed(false)}>Không mở được bàn 3D.</Table3dFailed>;
  }
  if (!loaded) {
    return (
      <div className="accate-table3d-loading" role="status">
        Đang tải bàn poker 3D…
      </div>
    );
  }
  return (
    <Table3dErrorBoundary onFailed={onFailed}>
      {children(loaded.Table, onFailed)}
    </Table3dErrorBoundary>
  );
}
