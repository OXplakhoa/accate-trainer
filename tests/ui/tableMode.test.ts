import { describe, expect, it } from 'vitest';
import {
  isAppMode,
  loadNavHidden,
  parseAppUrlParams,
  saveNavHidden,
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

describe('app mode, URL routing and the hidden top bar', () => {
  it('keeps the top bar visible by default and remembers when it is hidden', () => {
    const storage = createMemoryStorage();
    expect(loadNavHidden(null)).toBe(false);
    expect(loadNavHidden(storage)).toBe(false);
    expect(saveNavHidden(true, storage)).toBe(true);
    expect(loadNavHidden(storage)).toBe(true);
    saveNavHidden(false, storage);
    expect(loadNavHidden(storage)).toBe(false);
  });

  it('falls back to a visible top bar when storage is blocked', () => {
    const blocked = {
      getItem(): string | null {
        throw new Error('SecurityError: storage blocked');
      },
      setItem(): void {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadNavHidden(blocked)).toBe(false);
    expect(saveNavHidden(true, blocked)).toBe(false);
  });

  it('parses ?mode and ?seed, and ignores the old ?table', () => {
    expect(parseAppUrlParams('')).toEqual({ mode: 'drill' });
    expect(parseAppUrlParams('?mode=sandbox&seed=v8check&table=2d')).toEqual({
      mode: 'sandbox',
      seed: 'v8check',
    });
    expect(parseAppUrlParams('?mode=TOURNAMENT&table=3D&seed=%20tour-7%20')).toEqual({
      mode: 'tournament',
      seed: 'tour-7',
    });
    expect(parseAppUrlParams('?mode=bogus&table=nope&seed=%20%20')).toEqual({
      mode: 'drill',
    });
  });

  it('validates app modes', () => {
    expect(isAppMode('drill')).toBe(true);
    expect(isAppMode('sandbox')).toBe(true);
    expect(isAppMode('tournament')).toBe(true);
    expect(isAppMode('xidach')).toBe(true);
    expect(isAppMode('legacy')).toBe(false);
  });
});
