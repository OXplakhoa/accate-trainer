import { useEffect, useRef, type ReactNode } from 'react';
import type { SandboxSessionState } from '../sandbox/types';
import { mountClayTable, type ClayTable, type ClayTableOptions } from './mount';

export interface ClayTableViewProps extends Omit<ClayTableOptions, 'session'> {
  readonly session: SandboxSessionState;
  /** a dialog lies over the table */
  readonly paused: boolean;
}

/** React owns the session, the table owns everything on screen: this only hands the session back and forth. */
export function ClayTableView(props: ClayTableViewProps): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  const table = useRef<ClayTable | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const { session, paused, reduced } = props;

  useEffect(() => {
    const cancel = new AbortController();
    let mine: ClayTable | null = null;
    const now = () => latest.current;
    mountClayTable(
      host.current!,
      {
        session: now().session,
        reduced,
        payload: (s) => now().payload(s),
        graded: (report, grade) => now().graded(report, grade),
        commit: (next) => now().commit(next),
        fresh: () => now().fresh(),
        setLevel: (level) => now().setLevel(level),
        setUncapped: now().setUncapped && ((uncapped) => now().setUncapped?.(uncapped)),
        webglFailed: () => now().webglFailed(),
        open: (what) => now().open(what),
      },
      cancel.signal,
    )
      .then((t) => {
        if (cancel.signal.aborted) return t?.dispose();
        mine = table.current = t;
        // the session may have moved on while the models were loading
        t?.sync(now().session);
        t?.setPaused(now().paused);
      })
      .catch((error: unknown) => {
        if (cancel.signal.aborted) return;
        console.error('Không mở được bàn 3D', error);
        now().webglFailed();
      });
    return () => {
      cancel.abort();
      mine?.dispose();
      table.current = null;
    };
  }, [reduced]);

  useEffect(() => table.current?.sync(session), [session]);
  useEffect(() => table.current?.setPaused(paused), [paused]);

  return <div className="clay-host" ref={host} />;
}
