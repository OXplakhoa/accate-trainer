import { Activity, lazy, Suspense, useCallback, useRef, useState } from 'react';
import type { HandState } from '../engine';
import {
  isWebGLAvailable,
  loadTableViewMode,
  parseAppUrlParams,
  resolveEffectiveTableMode,
  saveTableViewMode,
  type AppMode,
  type TableViewMode,
} from './tableMode';
import './app.css';

const DrillApp = lazy(async () => ({ default: (await import('./drill')).DrillApp }));
const SandboxApp = lazy(async () => ({ default: (await import('./sandbox')).SandboxApp }));
const TournamentApp = lazy(async () => ({
  default: (await import('./tournament')).TournamentApp,
}));

type PracticeSource = 'sandbox' | 'tournament';
type PracticeSpot = { hand: HandState; heroId: string; source: PracticeSource };

export function App() {
  const [urlParams] = useState(() => parseAppUrlParams());
  const [mode, setMode] = useState<AppMode>(() => urlParams.mode);
  const [openedDrill, setOpenedDrill] = useState(() => urlParams.mode === 'drill');
  const [openedSandbox, setOpenedSandbox] = useState(() => urlParams.mode === 'sandbox');
  const [openedTournament, setOpenedTournament] = useState(() => urlParams.mode === 'tournament');
  const [practiceSpot, setPracticeSpot] = useState<PracticeSpot>();
  const tournamentAudioUnlockRef = useRef<(() => boolean) | null>(null);

  const [webglAvailable] = useState<boolean>(() => isWebGLAvailable());
  const [runtimeWebglFailed, setRuntimeWebglFailed] = useState(false);
  const [preferredTableMode, setPreferredTableMode] = useState<TableViewMode>(
    () => urlParams.tableOverride ?? loadTableViewMode(),
  );

  const webglSupported = webglAvailable && !runtimeWebglFailed;
  const effectiveTableMode = resolveEffectiveTableMode({
    preferredMode: preferredTableMode,
    webglAvailable,
    runtimeWebglFailed,
  });

  const handleTableModeChange = useCallback(
    (next: TableViewMode) => {
      if (!webglSupported && next === '3d') {
        return;
      }
      setPreferredTableMode(next);
      saveTableViewMode(next);
    },
    [webglSupported],
  );

  const handleWebglFailed = useCallback(() => {
    setRuntimeWebglFailed(true);
  }, []);

  const openDrill = useCallback(() => {
    setOpenedDrill(true);
    setMode('drill');
  }, []);

  const openPracticeFromSandbox = useCallback((hand: HandState, heroId: string) => {
    setPracticeSpot({ hand, heroId, source: 'sandbox' });
    setOpenedDrill(true);
    setMode('drill');
  }, []);

  const openPracticeFromTournament = useCallback((hand: HandState, heroId: string) => {
    setPracticeSpot({ hand, heroId, source: 'tournament' });
    setOpenedDrill(true);
    setMode('drill');
  }, []);

  const openSandbox = useCallback(() => {
    setOpenedSandbox(true);
    setMode('sandbox');
  }, []);

  const openTournament = useCallback(() => {
    if (openedTournament) {
      tournamentAudioUnlockRef.current?.();
    }
    setOpenedTournament(true);
    setMode('tournament');
  }, [openedTournament]);

  const backToTable =
    practiceSpot === undefined
      ? undefined
      : practiceSpot.source === 'tournament'
        ? openTournament
        : openSandbox;

  const backToTableLabel =
    practiceSpot?.source === 'tournament' ? '← Quay lại Tournament' : undefined;

  return (
    <>
      <nav
        className="accate-mode-nav"
        aria-label="Chế độ chơi"
        data-table-mode={effectiveTableMode}
      >
        <div className="accate-mode-nav__tabs">
          <button type="button" aria-pressed={mode === 'drill'} onClick={openDrill}>
            Luyện tập
          </button>
          <button type="button" aria-pressed={mode === 'sandbox'} onClick={openSandbox}>
            Bàn Sandbox
          </button>
          <button type="button" aria-pressed={mode === 'tournament'} onClick={openTournament}>
            Tournament
          </button>
        </div>

        <div className="accate-mode-nav__table">
          <div className="accate-table-toggle" role="group" aria-label="Kiểu bàn hiển thị">
            <button
              type="button"
              data-table-toggle="3d"
              aria-pressed={effectiveTableMode === '3d'}
              disabled={!webglSupported}
              onClick={() => handleTableModeChange('3d')}
            >
              Bàn 3D
            </button>
            <button
              type="button"
              data-table-toggle="2d"
              aria-pressed={effectiveTableMode === '2d'}
              onClick={() => handleTableModeChange('2d')}
            >
              Bàn 2D (nhẹ máy)
            </button>
          </div>
          {!webglSupported && (
            <span className="accate-webgl-note" role="status">
              Trình duyệt không hỗ trợ WebGL — đang dùng bàn 2D nhẹ máy
            </span>
          )}
        </div>
      </nav>

      <Suspense fallback={<p className="accate-app-status" role="status">Đang mở chế độ chơi…</p>}>
        {openedDrill && (
          <Activity mode={mode === 'drill' ? 'visible' : 'hidden'}>
            <DrillApp
              active={mode === 'drill'}
              tableMode={effectiveTableMode}
              onWebglFailed={handleWebglFailed}
              initialSpot={practiceSpot}
              onBackToSandbox={backToTable}
              backToTableLabel={backToTableLabel}
            />
          </Activity>
        )}
        {openedSandbox && (
          <Activity mode={mode === 'sandbox' ? 'visible' : 'hidden'}>
            <SandboxApp
              initialSeed={urlParams.seed}
              active={mode === 'sandbox'}
              tableMode={effectiveTableMode}
              webglAvailable={webglSupported}
              onTableModeChange={handleTableModeChange}
              onWebglFailed={handleWebglFailed}
              onPracticeSpot={openPracticeFromSandbox}
            />
          </Activity>
        )}
        {openedTournament && (
          <Activity mode={mode === 'tournament' ? 'visible' : 'hidden'}>
            <TournamentApp
              initialSeed={urlParams.seed}
              active={mode === 'tournament'}
              tableMode={effectiveTableMode}
              webglAvailable={webglSupported}
              onTableModeChange={handleTableModeChange}
              onWebglFailed={handleWebglFailed}
              audioUnlockRef={tournamentAudioUnlockRef}
              onPracticeSpot={openPracticeFromTournament}
            />
          </Activity>
        )}
      </Suspense>
    </>
  );
}

export default App;
