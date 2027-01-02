export type AppMode = 'drill' | 'sandbox' | 'tournament' | 'xidach';

export const NAV_HIDDEN_STORAGE_KEY = 'accate-trainer:nav-hidden:v1';

export interface AppUrlParams {
  readonly mode: AppMode;
  readonly seed?: string;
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

export function isAppMode(value: unknown): value is AppMode {
  return value === 'drill' || value === 'sandbox' || value === 'tournament' || value === 'xidach';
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

  return {
    mode,
    ...(seed !== undefined ? { seed } : {}),
  };
}
