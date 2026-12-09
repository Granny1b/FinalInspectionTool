import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadLastLog, LOG_TABS, saveLastLog } from './lastLog';

/** A stand-in for the browser's storage (the tests run without a DOM). */
function stubStorage(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  vi.stubGlobal('localStorage', storage);
}

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('the deviation log the menu opens', () => {
  it('is the quality checks’ the first time: the first tab', () => {
    stubStorage(memoryStorage());
    expect(loadLastLog()).toBe('quality');
    expect(LOG_TABS.map((tab) => tab.kind)).toEqual(['quality', 'final', 'spot']);
  });

  it('is the one that was open last', () => {
    stubStorage(memoryStorage());
    saveLastLog('final');
    expect(loadLastLog()).toBe('final');
    saveLastLog('quality');
    expect(loadLastLog()).toBe('quality');
    saveLastLog('spot');
    expect(loadLastLog()).toBe('spot');
  });

  it('ignores a value it does not know, and storage that is blocked', () => {
    stubStorage({ getItem: () => 'assembly', setItem: () => undefined });
    expect(loadLastLog()).toBe('quality');
    const blocked = () => {
      throw new Error('blocked');
    };
    stubStorage({ getItem: blocked, setItem: blocked });
    expect(loadLastLog()).toBe('quality');
    expect(() => saveLastLog('final')).not.toThrow();
  });
});
