import { describe, expect, it } from 'vitest';
import { createMemoryStore } from '../test/memoryStore';
import { readTheme, saveTheme } from './theme';

describe('theme preference', () => {
  it('defaults to dark and remembers an explicit light choice', () => {
    const storage = createMemoryStorage();
    expect(readTheme(storage)).toBe('dark');
    saveTheme(storage, 'light');
    expect(readTheme(storage)).toBe('light');
    saveTheme(storage, 'dark');
    expect(readTheme(storage)).toBe('dark');
  });

  it('falls back to dark when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readTheme(blocked)).toBe('dark');
  });
});

function createMemoryStorage() {
  const store = createMemoryStore();
  return {
    getItem: (key: string) => store.get(key),
    setItem: (key: string, value: string) => store.set(key, value),
  };
}
