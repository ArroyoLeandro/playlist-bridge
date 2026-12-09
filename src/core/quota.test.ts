import { describe, expect, it } from 'vitest';
import { createMemoryStore } from '../test/memoryStore';
import { QuotaTracker } from './quota';

const at = (iso: string) => () => new Date(iso);

describe('QuotaTracker accounting', () => {
  it('starts each day with 10,000 units and 100 searches', () => {
    const quota = new QuotaTracker(createMemoryStore(), at('2026-12-09T15:00:00Z'));
    expect(quota.remaining('units')).toBe(10_000);
    expect(quota.remaining('search')).toBe(100);
  });

  it('charges searches to the search bucket and inserts to the units bucket', () => {
    const quota = new QuotaTracker(createMemoryStore(), at('2026-12-09T15:00:00Z'));
    quota.spend('search');
    quota.spend('insertItem');
    quota.spend('createPlaylist');
    quota.spend('listItems');
    expect(quota.remaining('search')).toBe(99);
    expect(quota.remaining('units')).toBe(10_000 - 50 - 50 - 1);
  });

  it('keeps the count across page reloads on the same device', () => {
    const store = createMemoryStore();
    new QuotaTracker(store, at('2026-12-09T15:00:00Z')).spend('insertItem');
    const reloaded = new QuotaTracker(store, at('2026-12-09T16:00:00Z'));
    expect(reloaded.remaining('units')).toBe(9_950);
  });

  it('reports whether an operation still fits in today\'s quota', () => {
    const quota = new QuotaTracker(createMemoryStore(), at('2026-12-09T15:00:00Z'));
    for (let i = 0; i < 199; i++) quota.spend('insertItem');
    expect(quota.remaining('units')).toBe(50);
    expect(quota.canAfford('insertItem')).toBe(true);
    quota.spend('listItems');
    expect(quota.canAfford('insertItem')).toBe(false);
    expect(quota.canAfford('search')).toBe(true);
  });

  it('treats a quotaExceeded answer as the truth, even if the local count says otherwise', () => {
    const quota = new QuotaTracker(createMemoryStore(), at('2026-12-09T15:00:00Z'));
    quota.markExhausted('units');
    expect(quota.remaining('units')).toBe(0);
    expect(quota.canAfford('insertItem')).toBe(false);
    expect(quota.remaining('search')).toBe(100);
  });
});

describe('QuotaTracker Pacific-midnight reset', () => {
  it('resets the counters at midnight Pacific Standard Time (08:00 UTC in winter)', () => {
    const store = createMemoryStore();
    // 23:59 PST on Dec 8.
    const late = new QuotaTracker(store, at('2026-12-09T07:59:00Z'));
    late.spend('insertItem');
    late.markExhausted('search');
    expect(late.remaining('units')).toBe(9_950);

    // 00:00 PST on Dec 9.
    const nextDay = new QuotaTracker(store, at('2026-12-09T08:00:00Z'));
    expect(nextDay.remaining('units')).toBe(10_000);
    expect(nextDay.remaining('search')).toBe(100);
  });

  it('resets at midnight Pacific Daylight Time (07:00 UTC in summer)', () => {
    const store = createMemoryStore();
    new QuotaTracker(store, at('2026-07-15T06:59:00Z')).spend('insertItem');
    expect(new QuotaTracker(store, at('2026-07-15T06:59:59Z')).remaining('units')).toBe(9_950);
    expect(new QuotaTracker(store, at('2026-07-15T07:00:00Z')).remaining('units')).toBe(10_000);
  });

  it.each([
    ['a winter evening', '2026-12-09T05:00:00Z', '2026-12-09T08:00:00.000Z'],
    ['a summer evening', '2026-07-15T05:00:00Z', '2026-07-15T07:00:00.000Z'],
    ['the night before DST starts', '2026-03-08T07:30:00Z', '2026-03-08T08:00:00.000Z'],
    ['the morning DST starts', '2026-03-08T12:00:00Z', '2026-03-09T07:00:00.000Z'],
    ['the morning DST ends', '2026-11-01T12:00:00Z', '2026-11-02T08:00:00.000Z'],
  ])('computes the next reset instant on %s', (_label, now, expected) => {
    const quota = new QuotaTracker(createMemoryStore(), at(now));
    expect(quota.nextReset().toISOString()).toBe(expected);
  });
});
