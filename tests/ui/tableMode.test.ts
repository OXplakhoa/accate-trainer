import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TABLE_VIEW_MODE,
  isAppMode,
  isTableViewMode,
  isWebGLAvailable,
  loadNavHidden,
  loadTableViewMode,
  parseAppUrlParams,
  resolveEffectiveTableMode,
  saveNavHidden,
  saveTableViewMode,
  TABLE_VIEW_MODE_STORAGE_KEY,
} from '../../src/ui/tableMode';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    snapshot(): Record<string, string> {
      return Object.fromEntries(store.entries());
    },
  };
}

describe('tableMode preference, URL routing & WebGL fallback', () => {
  it('defaults to 3d when storage is empty or unavailable', () => {
    expect(DEFAULT_TABLE_VIEW_MODE).toBe('3d');
    expect(loadTableViewMode(null)).toBe('3d');
    expect(loadTableViewMode(createMemoryStorage())).toBe('3d');
  });

  it('persists and reloads 2d/3d preference cleanly', () => {
    const storage = createMemoryStorage();
    expect(saveTableViewMode('2d', storage)).toBe(true);
    expect(storage.getItem(TABLE_VIEW_MODE_STORAGE_KEY)).toBe('2d');
    expect(loadTableViewMode(storage)).toBe('2d');

    expect(saveTableViewMode('3d', storage)).toBe(true);
    expect(loadTableViewMode(storage)).toBe('3d');
  });

  it('keeps the top bar visible by default and remembers when it is hidden', () => {
    const storage = createMemoryStorage();
    expect(loadNavHidden(null)).toBe(false);
    expect(loadNavHidden(storage)).toBe(false);
    expect(saveNavHidden(true, storage)).toBe(true);
    expect(loadNavHidden(storage)).toBe(true);
    saveNavHidden(false, storage);
    expect(loadNavHidden(storage)).toBe(false);
  });

  it('normalizes whitespace/case and recovers safely from corrupt or blocked storage', () => {
    const padded = createMemoryStorage({ [TABLE_VIEW_MODE_STORAGE_KEY]: '  2D ' });
    expect(loadTableViewMode(padded)).toBe('2d');

    const corrupt = createMemoryStorage({ [TABLE_VIEW_MODE_STORAGE_KEY]: 'invalid-mode' });
    expect(loadTableViewMode(corrupt)).toBe('3d');

    const empty = createMemoryStorage({ [TABLE_VIEW_MODE_STORAGE_KEY]: '' });
    expect(loadTableViewMode(empty)).toBe('3d');

    const blocked = {
      getItem(): string | null {
        throw new Error('SecurityError: storage blocked');
      },
      setItem(): void {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadTableViewMode(blocked)).toBe('3d');
    expect(saveTableViewMode('2d', blocked)).toBe(false);
    expect(saveTableViewMode('2d', null)).toBe(false);
  });

  it('parses ?mode, ?seed, and ?table query params safely', () => {
    expect(parseAppUrlParams('')).toEqual({ mode: 'drill' });
    expect(parseAppUrlParams('?mode=sandbox&seed=v8check&table=2d')).toEqual({
      mode: 'sandbox',
      seed: 'v8check',
      tableOverride: '2d',
    });
    expect(parseAppUrlParams('?mode=TOURNAMENT&table=3D&seed=%20tour-7%20')).toEqual({
      mode: 'tournament',
      seed: 'tour-7',
      tableOverride: '3d',
    });
    expect(parseAppUrlParams('?mode=bogus&table=nope&seed=%20%20')).toEqual({
      mode: 'drill',
    });
  });

  it('resolves effective table mode with WebGL and runtime failure overrides', () => {
    expect(
      resolveEffectiveTableMode({
        preferredMode: '3d',
        webglAvailable: true,
        runtimeWebglFailed: false,
      }),
    ).toBe('3d');
    expect(
      resolveEffectiveTableMode({
        preferredMode: '2d',
        webglAvailable: true,
        runtimeWebglFailed: false,
      }),
    ).toBe('2d');
    expect(
      resolveEffectiveTableMode({
        preferredMode: '3d',
        webglAvailable: false,
        runtimeWebglFailed: false,
      }),
    ).toBe('2d');
    expect(
      resolveEffectiveTableMode({
        preferredMode: '3d',
        webglAvailable: true,
        runtimeWebglFailed: true,
      }),
    ).toBe('2d');
  });

  it('validates mode guards and returns false for WebGL in Node without document', () => {
    expect(isTableViewMode('3d')).toBe(true);
    expect(isTableViewMode('2d')).toBe(true);
    expect(isTableViewMode('other')).toBe(false);
    expect(isAppMode('drill')).toBe(true);
    expect(isAppMode('sandbox')).toBe(true);
    expect(isAppMode('tournament')).toBe(true);
    expect(isAppMode('xidach')).toBe(true);
    expect(isAppMode('legacy')).toBe(false);
    expect(isWebGLAvailable()).toBe(false);
  });
});
