import { Activity, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { HandState } from '../engine';
import type { XidachController } from './xidach/controller';
import {
  isWebGLAvailable,
  loadNavHidden,
  loadTableViewMode,
  parseAppUrlParams,
  resolveEffectiveTableMode,
  saveNavHidden,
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
const XidachApp = lazy(async () => ({
  default: (await import('./xidach')).XidachApp,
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

  const xidachGameRef = useRef<XidachController | null>(null);

  const [webglAvailable] = useState<boolean>(() => isWebGLAvailable());
  const [runtimeWebglFailed, setRuntimeWebglFailed] = useState(false);
  const [preferredTableMode, setPreferredTableMode] = useState<TableViewMode>(
    () => urlParams.tableOverride ?? loadTableViewMode(),
  );

  const [navHidden, setNavHidden] = useState(() => loadNavHidden());
  const navToggleRef = useRef<HTMLButtonElement>(null);
  const navToggledRef = useRef(false);

  const toggleNav = (hidden: boolean) => {
    navToggledRef.current = true;
    setNavHidden(hidden);
    saveNavHidden(hidden);
  };

  // the pressed button is gone after a toggle, so keyboard focus moves to the one that undoes it
  useEffect(() => {
    if (navToggledRef.current) {
      navToggleRef.current?.focus();
    }
  }, [navHidden]);

  // "quay lại" hides the drill together with the button that was pressed
  const backPressedRef = useRef(false);
  const currentTabRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!backPressedRef.current) return;
    backPressedRef.current = false;
    (currentTabRef.current ?? navToggleRef.current)?.focus();
  }, [mode]);

  const webglSupported = webglAvailable && !runtimeWebglFailed;
  const effectiveTableMode = resolveEffectiveTableMode({
    preferredMode: preferredTableMode,
    webglAvailable,
    runtimeWebglFailed,
  });

  const handleTableModeChange = useCallback(
    (next: TableViewMode) => {
      if (next === '3d') {
        if (!webglAvailable) return;
        setRuntimeWebglFailed(false); // one failed start must not rule 3D out until a reload
      }
      setPreferredTableMode(next);
      saveTableViewMode(next);
    },
    [webglAvailable],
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

  const openXidach = useCallback(() => {
    setMode('xidach');
  }, []);

  const backToTable =
    practiceSpot === undefined
      ? undefined
      : () => {
          backPressedRef.current = true;
          if (practiceSpot.source === 'tournament') openTournament();
          else openSandbox();
        };

  const backToTableLabel =
    practiceSpot?.source === 'tournament' ? '← Quay lại Tournament' : undefined;

  return (
    <>
      {navHidden ? (
        <button
          ref={navToggleRef}
          type="button"
          className="accate-nav-show"
          aria-label="Hiện thanh chọn chế độ"
          title="Hiện thanh chọn chế độ"
          onClick={() => toggleNav(false)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      ) : (
        <nav
          className="accate-mode-nav"
          aria-label="Chế độ chơi"
          data-table-mode={effectiveTableMode}
        >
          <div className="accate-mode-nav__tabs">
            <button type="button" aria-pressed={mode === 'drill'} onClick={openDrill}>
              Luyện tập
            </button>
            <button
              ref={mode === 'sandbox' ? currentTabRef : undefined}
              type="button"
              aria-pressed={mode === 'sandbox'}
              onClick={openSandbox}
            >
              Bàn Sandbox
            </button>
            <button
              ref={mode === 'tournament' ? currentTabRef : undefined}
              type="button"
              aria-pressed={mode === 'tournament'}
              onClick={openTournament}
            >
              Tournament
            </button>
            <button type="button" aria-pressed={mode === 'xidach'} onClick={openXidach}>
              Xì dách
            </button>
          </div>

          <div className="accate-mode-nav__table">
            {/* xì dách only has a 3D table */}
            {mode !== 'xidach' && (
              <>
                <div className="accate-table-toggle" role="group" aria-label="Kiểu bàn hiển thị">
                  <button
                    type="button"
                    data-table-toggle="3d"
                    aria-pressed={effectiveTableMode === '3d'}
                    disabled={!webglAvailable}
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
                    {webglAvailable
                      ? 'Bàn 3D không mở được. Bấm Bàn 3D để thử lại.'
                      : 'Trình duyệt không hỗ trợ WebGL, đang dùng bàn 2D'}
                  </span>
                )}
              </>
            )}
            <button
              ref={navToggleRef}
              type="button"
              className="accate-nav-hide"
              aria-label="Ẩn thanh này"
              title="Ẩn thanh này"
              onClick={() => toggleNav(true)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 15l6-6 6 6" />
              </svg>
            </button>
          </div>
        </nav>
      )}

      <Suspense
        fallback={
          <p className="accate-app-status" role="status">
            Đang mở chế độ chơi…
          </p>
        }
      >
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
              webglAvailable={webglAvailable}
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
              webglAvailable={webglAvailable}
              onTableModeChange={handleTableModeChange}
              onWebglFailed={handleWebglFailed}
              audioUnlockRef={tournamentAudioUnlockRef}
              onPracticeSpot={openPracticeFromTournament}
            />
          </Activity>
        )}
        {mode === 'xidach' && <XidachApp initialSeed={urlParams.seed} gameRef={xidachGameRef} />}
      </Suspense>
    </>
  );
}

export default App;
