import { useEffect, useRef, useState, type ReactNode } from 'react';
import { mountXidachTable, type XidachTableMount } from './mount';

export interface XidachAppProps {
  readonly initialSeed?: string;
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

export function XidachApp({ initialSeed }: XidachAppProps): ReactNode {
  const hostRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<XidachTableMount | null>(null);
  const [reduced, setReduced] = useState<boolean>(detectSystemReducedMotion);
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const [webglError, setWebglError] = useState(false);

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
        seed: initialSeed,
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
    };
  }, [initialSeed, webglError]);

  useEffect(() => {
    tableRef.current?.setReduced(reduced);
  }, [reduced]);

  return (
    <div className="accate-xidach" data-mode="xidach">
      {webglError ? (
        <div className="accate-xidach__fallback" role="status">
          Trình duyệt không mở được WebGL cho bàn Xì dách 3D.
        </div>
      ) : (
        <div className="accate-xidach__host" ref={hostRef} />
      )}
    </div>
  );
}
