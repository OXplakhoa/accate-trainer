import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createXidachController, type XidachController } from './controller';
import { Table3dFailed } from '../table3d/Table3dFailed';
import { mountXidachTable, type XidachTableMount } from './mount';

export interface XidachAppProps {
  readonly initialSeed?: string;
  /** lives as long as the app, so the round is still there when the tab is opened again */
  readonly gameRef: RefObject<XidachController | null>;
}

function detectSystemReducedMotion(): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  } catch {
    // ignore
  }
  return false;
}

export function XidachApp({ initialSeed, gameRef }: XidachAppProps): ReactNode {
  const hostRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<XidachTableMount | null>(null);
  const [reduced, setReduced] = useState<boolean>(detectSystemReducedMotion);
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const [webglError, setWebglError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (webglError || !hostRef.current) return;
    const cancel = new AbortController();
    let mounted: XidachTableMount | null = null;

    mountXidachTable(
      hostRef.current,
      {
        controller: (gameRef.current ??= createXidachController({
          seed: initialSeed ?? `xidach-${Math.floor(Date.now() / 1000)}`,
        })),
        reduced: reducedRef.current,
        onWebglFailed: () => setWebglError(true),
      },
      cancel.signal,
    )
      .then((t) => {
        if (cancel.signal.aborted) {
          t?.dispose();
          return;
        }
        mounted = tableRef.current = t;
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancel.signal.aborted) return;
        console.error('Không mở được bàn Xì dách 3D', error);
        setWebglError(true);
      });

    return () => {
      cancel.abort();
      mounted?.dispose();
      tableRef.current = null;
      setLoading(true);
    };
  }, [gameRef, initialSeed, webglError]);

  useEffect(() => {
    tableRef.current?.setReduced(reduced);
  }, [reduced]);

  return (
    <div className="accate-xidach" data-mode="xidach">
      {webglError ? (
        <Table3dFailed onRetry={() => setWebglError(false)}>Không mở được bàn Xì dách 3D.</Table3dFailed>
      ) : (
        <>
          <div className="accate-xidach__host" ref={hostRef} />
          {loading && (
            <div className="accate-table3d-loading" role="status">
              <p>Đang tải bàn Xì dách 3D…</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
