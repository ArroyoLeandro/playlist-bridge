import type { KeyValueStore } from './ports';

/**
 * YouTube Data API quota, as published on 2026-06-01:
 * search.list has its own bucket of 100 calls per day (1 per call);
 * every other method shares 10,000 units per day.
 */
export type QuotaBucket = 'search' | 'units';

export const DAILY_LIMITS: Record<QuotaBucket, number> = { search: 100, units: 10_000 };

export type QuotaOperation = 'search' | 'insertItem' | 'createPlaylist' | 'listItems' | 'deleteItem';

export const OPERATION_COST: Record<QuotaOperation, { bucket: QuotaBucket; amount: number }> = {
  search: { bucket: 'search', amount: 1 },
  insertItem: { bucket: 'units', amount: 50 },
  createPlaylist: { bucket: 'units', amount: 50 },
  listItems: { bucket: 'units', amount: 1 },
  deleteItem: { bucket: 'units', amount: 50 },
};

const STORAGE_KEY = 'pb.quota';

interface QuotaState {
  /** Pacific Time calendar day the counters belong to, as YYYY-MM-DD. */
  day: string;
  used: Record<QuotaBucket, number>;
  exhausted: Record<QuotaBucket, boolean>;
}

const freshState = (day: string): QuotaState => ({
  day,
  used: { search: 0, units: 0 },
  exhausted: { search: false, units: false },
});

/** Tracks YouTube quota spent on this device. The API never reports the remaining quota. */
export class QuotaTracker {
  constructor(
    private readonly store: KeyValueStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  remaining(bucket: QuotaBucket): number {
    const state = this.load();
    if (state.exhausted[bucket]) return 0;
    return Math.max(0, DAILY_LIMITS[bucket] - state.used[bucket]);
  }

  used(bucket: QuotaBucket): number {
    return this.load().used[bucket];
  }

  canAfford(operation: QuotaOperation): boolean {
    const { bucket, amount } = OPERATION_COST[operation];
    return this.remaining(bucket) >= amount;
  }

  spend(operation: QuotaOperation): void {
    const { bucket, amount } = OPERATION_COST[operation];
    const state = this.load();
    state.used[bucket] += amount;
    this.save(state);
  }

  /** The instant the daily quota resets: the next midnight in Pacific Time. */
  nextReset(): Date {
    return nextPacificMidnight(this.now());
  }

  markExhausted(bucket: QuotaBucket): void {
    const state = this.load();
    state.exhausted[bucket] = true;
    this.save(state);
  }

  private load(): QuotaState {
    const today = pacificDay(this.now());
    const raw = this.store.get(STORAGE_KEY);
    if (raw) {
      try {
        const state = JSON.parse(raw) as QuotaState;
        if (state.day === today) return state;
      } catch {
        // Corrupt state: start the day over.
      }
    }
    return freshState(today);
  }

  private save(state: QuotaState): void {
    this.store.set(STORAGE_KEY, JSON.stringify(state));
  }
}

const PACIFIC = 'America/Los_Angeles';

const pacificDateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: PACIFIC,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The Pacific Time calendar day of an instant, as YYYY-MM-DD. */
export function pacificDay(instant: Date): string {
  return pacificDateFormat.format(instant);
}

const pacificWallClockFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: PACIFIC,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

/** Milliseconds to add to UTC to get Pacific wall-clock time at an instant (negative). */
function pacificOffset(instant: Date): number {
  const parts = Object.fromEntries(
    pacificWallClockFormat.formatToParts(instant).map((part) => [part.type, Number(part.value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
  const wallClockAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return wallClockAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

function nextPacificMidnight(now: Date): Date {
  const [year, month, day] = pacificDay(now).split('-').map(Number) as [number, number, number];
  const midnightAsUtc = Date.UTC(year, month - 1, day + 1);
  // The offset can differ between now and midnight (DST change), so correct once more.
  const guess = midnightAsUtc - pacificOffset(now);
  return new Date(midnightAsUtc - pacificOffset(new Date(guess)));
}
