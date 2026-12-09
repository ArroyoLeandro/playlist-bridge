import { describe, expect, it } from 'vitest';
import type { TransferJob } from '../../core/model';
import { createMemoryStore } from '../../test/memoryStore';
import {
  CredentialsStore,
  LocalProgressStore,
  LocalSearchCache,
  deleteAllData,
  isValidGoogleClientId,
  isValidSpotifyClientId,
  webStorage,
} from './browserStores';

describe('client ID formats', () => {
  it.each([
    ['0123456789abcdef0123456789abcdef', true],
    ['0123456789ABCDEF0123456789ABCDEF', true],
    [' 0123456789abcdef0123456789abcdef ', true],
    ['0123456789abcdef', false],
    ['zz23456789abcdef0123456789abcdef', false],
  ])('Spotify %j is valid: %s', (value, valid) => {
    expect(isValidSpotifyClientId(value)).toBe(valid);
  });

  it.each([
    ['123456789012-abc123def456ghi789.apps.googleusercontent.com', true],
    ['123456789012-abc123def456ghi789.apps.googleusercontent.com.evil.com', false],
    ['abc.apps.googleusercontent.com', false],
    ['0123456789abcdef0123456789abcdef', false],
  ])('Google %j is valid: %s', (value, valid) => {
    expect(isValidGoogleClientId(value)).toBe(valid);
  });
});

describe('CredentialsStore', () => {
  it('saves trimmed client IDs and reads them back', () => {
    const store = new CredentialsStore(createMemoryStore());
    store.save({ spotifyClientId: ' 0123456789abcdef0123456789abcdef ', googleClientId: 'g' });
    expect(store.load()).toEqual({ spotifyClientId: '0123456789abcdef0123456789abcdef', googleClientId: 'g' });
  });
});

describe('LocalProgressStore', () => {
  it('saves a job per source playlist and lists saved jobs', () => {
    const store = new LocalProgressStore(createMemoryStore());
    const job: TransferJob = {
      sourcePlaylistId: 'sp1',
      sourcePlaylistName: 'Mix',
      targetTitle: 'Mix',
      privacy: 'private',
      tracks: [],
      skipped: [],
    };
    store.save(job);
    expect(store.load('sp1')).toEqual(job);
    expect(store.load('other')).toBeNull();
    expect(store.list().map((j) => j.sourcePlaylistId)).toEqual(['sp1']);
    store.remove('sp1');
    expect(store.list()).toEqual([]);
  });
});

describe('LocalSearchCache', () => {
  it('returns cached results, including empty ones, and undefined for unknown queries', () => {
    const cache = new LocalSearchCache(createMemoryStore());
    cache.set('a - b', [{ videoId: 'v', title: 't', channelTitle: 'c' }]);
    cache.set('nothing', []);
    expect(cache.get('a - b')).toEqual([{ videoId: 'v', title: 't', channelTitle: 'c' }]);
    expect(cache.get('nothing')).toEqual([]);
    expect(cache.get('unknown')).toBeUndefined();
  });

  it('keeps working when storage is full (the cache only saves money)', () => {
    const full = { ...createMemoryStore(), set: () => { throw new DOMException('full', 'QuotaExceededError'); } };
    const cache = new LocalSearchCache(full);
    expect(() => cache.set('q', [])).not.toThrow();
  });
});

describe('deleteAllData', () => {
  it('clears local and session storage', () => {
    const local = fakeStorage({ 'pb.credentials': '{}', 'pb.job.sp1': '{}' });
    const session = fakeStorage({ 'pb.spotify.token': '{}' });
    deleteAllData(local, session);
    expect(local.length).toBe(0);
    expect(session.length).toBe(0);
  });

  it('adapts a web Storage to the key-value port', () => {
    const storage = fakeStorage({});
    const store = webStorage(storage);
    store.set('k', 'v');
    expect(store.get('k')).toBe('v');
    store.remove('k');
    expect(store.get('k')).toBeNull();
  });
});

function fakeStorage(initial: Record<string, string>): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
  };
}

describe('LocalProgressStore when storage is full', () => {
  it('drops cached searches to make room for progress, which matters more', () => {
    const base = createMemoryStore();
    base.set('pb.search.a - b', '[]');
    let full = true;
    const store = {
      ...base,
      set: (key: string, value: string) => {
        if (full && key.startsWith('pb.job.')) throw new DOMException('full', 'QuotaExceededError');
        base.set(key, value);
      },
      remove: (key: string) => {
        base.remove(key);
        full = false;
      },
    };
    const progress = new LocalProgressStore(store);
    progress.save({ sourcePlaylistId: 'sp1', sourcePlaylistName: 'Mix', targetTitle: 'Mix', privacy: 'private', tracks: [], skipped: [] });
    expect(progress.load('sp1')?.sourcePlaylistName).toBe('Mix');
    expect(base.get('pb.search.a - b')).toBeNull();
  });
});
