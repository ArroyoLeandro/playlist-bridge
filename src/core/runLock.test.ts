import { describe, expect, it } from 'vitest';
import { createMemoryStore } from '../test/memoryStore';
import { createRunLock } from './runLock';

describe('createRunLock', () => {
  it('lets only one tab hold the lock for a job', () => {
    const store = createMemoryStore();
    const tabA = createRunLock(store, 'sp1', 'A', () => 0);
    const tabB = createRunLock(store, 'sp1', 'B', () => 0);
    expect(tabA.acquire()).toBe(true);
    expect(tabB.acquire()).toBe(false);
    tabA.release();
    expect(tabB.acquire()).toBe(true);
  });

  it('takes over a lock whose holder stopped renewing it (closed tab)', () => {
    const store = createMemoryStore();
    let now = 0;
    createRunLock(store, 'sp1', 'A', () => now).acquire();
    now = 119_000;
    expect(createRunLock(store, 'sp1', 'B', () => now).acquire()).toBe(false);
    now = 121_000;
    expect(createRunLock(store, 'sp1', 'B', () => now).acquire()).toBe(true);
  });

  it('keeps the lock alive while the holder renews it', () => {
    const store = createMemoryStore();
    let now = 0;
    const tabA = createRunLock(store, 'sp1', 'A', () => now);
    tabA.acquire();
    now = 100_000;
    tabA.renew();
    now = 200_000;
    expect(createRunLock(store, 'sp1', 'B', () => now).acquire()).toBe(false);
  });

  it('locks jobs independently', () => {
    const store = createMemoryStore();
    expect(createRunLock(store, 'sp1', 'A', () => 0).acquire()).toBe(true);
    expect(createRunLock(store, 'sp2', 'B', () => 0).acquire()).toBe(true);
  });
});
