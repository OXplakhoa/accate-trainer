export type TableViewMode = '3d' | '2d';
export type AppMode = 'drill' | 'sandbox' | 'tournament' | 'xidach';

export const DEFAULT_TABLE_VIEW_MODE: TableViewMode = '3d';
export const TABLE_VIEW_MODE_STORAGE_KEY = 'accate-trainer:table-view-mode:v1';
export const NAV_HIDDEN_STORAGE_KEY = 'accate-trainer:nav-hidden:v1';

export interface AppUrlParams {
  readonly mode: AppMode;
  readonly seed?: string;
  readonly tableOverride?: TableViewMode;
}

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    if (typeof globalThis !== 'undefined' && typeof globalThis.window !== 'undefined') {
      return globalThis.window.localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

export function isTableViewMode(value: unknown): value is TableViewMode {
  return value === '3d' || value === '2d';
}

export function isAppMode(value: unknown): value is AppMode {
  return value === 'drill' || value === 'sandbox' || value === 'tournament' || value === 'xidach';
}

export function loadTableViewMode(
  storage?: Pick<Storage, 'getItem'> | null,
): TableViewMode {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return DEFAULT_TABLE_VIEW_MODE;
  }
  try {
    const raw = target.getItem(TABLE_VIEW_MODE_STORAGE_KEY);
    if (raw === null) {
      return DEFAULT_TABLE_VIEW_MODE;
    }
    const trimmed = raw.trim().toLowerCase();
    return isTableViewMode(trimmed) ? trimmed : DEFAULT_TABLE_VIEW_MODE;
  } catch {
    return DEFAULT_TABLE_VIEW_MODE;
  }
}

export function saveTableViewMode(
  mode: TableViewMode,
  storage?: Pick<Storage, 'setItem'> | null,
): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return false;
  }
  try {
    target.setItem(TABLE_VIEW_MODE_STORAGE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

export function loadNavHidden(storage?: Pick<Storage, 'getItem'> | null): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  try {
    return target?.getItem(NAV_HIDDEN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveNavHidden(
  hidden: boolean,
  storage?: Pick<Storage, 'setItem'> | null,
): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return false;
  }
  try {
    target.setItem(NAV_HIDDEN_STORAGE_KEY, hidden ? '1' : '0');
    return true;
  } catch {
    return false;
  }
}

export function isWebGLAvailable(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const probeCanvas = document.createElement('canvas');
    if (typeof probeCanvas.getContext !== 'function') {
      return false;
    }
    const ctx =
      probeCanvas.getContext('webgl2') ??
      probeCanvas.getContext('webgl') ??
      probeCanvas.getContext('experimental-webgl');
    if (ctx === null) {
      return false;
    }
    try {
      const loseExt = (ctx as WebGLRenderingContext).getExtension?.('WEBGL_lose_context');
      loseExt?.loseContext?.();
    } catch {
      // Ignore cleanup errors on synthetic or restricted contexts
    }
    return true;
  } catch {
    return false;
  }
}

export function parseAppUrlParams(search?: string): AppUrlParams {
  let rawSearch = search;
  if (rawSearch === undefined) {
    try {
      rawSearch =
        typeof globalThis !== 'undefined' && typeof globalThis.window !== 'undefined'
          ? globalThis.window.location.search
          : '';
    } catch {
      rawSearch = '';
    }
  }

  const params = new URLSearchParams(rawSearch);
  const rawMode = params.get('mode')?.trim().toLowerCase();
  const mode: AppMode = isAppMode(rawMode) ? rawMode : 'drill';

  const rawSeed = params.get('seed');
  const seed = rawSeed !== null && rawSeed.trim().length > 0 ? rawSeed.trim() : undefined;

  const rawTable = params.get('table')?.trim().toLowerCase();
  const tableOverride: TableViewMode | undefined = isTableViewMode(rawTable)
    ? rawTable
    : undefined;

  return {
    mode,
    ...(seed !== undefined ? { seed } : {}),
    ...(tableOverride !== undefined ? { tableOverride } : {}),
  };
}

export function resolveEffectiveTableMode(params: {
  readonly preferredMode: TableViewMode;
  readonly webglAvailable: boolean;
  readonly runtimeWebglFailed?: boolean;
}): TableViewMode {
  if (!params.webglAvailable || params.runtimeWebglFailed) {
    return '2d';
  }
  return params.preferredMode;
}
