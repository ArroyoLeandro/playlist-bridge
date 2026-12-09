import type { KeyValueStore } from './ports';

/** A run that stops renewing its lock for this long is treated as gone (closed tab, crash). */
export const LOCK_STALE_MS = 120_000;

export interface RunLock {
  /** True when this tab now holds the lock. */
  acquire(): boolean;
  renew(): void;
  release(): void;
}

interface LockRecord {
  owner: string;
  heartbeat: number;
}

/**
 * Keeps two runs of the same job from overlapping (two tabs, or a run still
 * finishing after the user left the page). localStorage is shared by every tab.
 */
export function createRunLock(
  store: KeyValueStore,
  jobId: string,
  owner: string,
  now: () => number = Date.now,
): RunLock {
  const key = `pb.lock.${jobId}`;

  const read = (): LockRecord | null => {
    try {
      return JSON.parse(store.get(key) ?? 'null') as LockRecord | null;
    } catch {
      return null;
    }
  };
  const write = () => store.set(key, JSON.stringify({ owner, heartbeat: now() }));

  return {
    acquire() {
      const current = read();
      if (current && current.owner !== owner && now() - current.heartbeat < LOCK_STALE_MS) return false;
      write();
      return read()?.owner === owner;
    },
    renew() {
      if (read()?.owner === owner) write();
    },
    release() {
      if (read()?.owner === owner) store.remove(key);
    },
  };
}
