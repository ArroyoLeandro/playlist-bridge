import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryStore } from '../test/memoryStore';
import { FakeYouTube } from '../test/fakeYouTube';
import type { KeyValueStore, ProgressStore, SearchCache } from './ports';
import type { Track, TransferJob, VideoCandidate } from './model';
import { QuotaTracker } from './quota';
import { ApiError } from './errors';
import { createRunLock } from './runLock';
import { createJob, runTransfer, searchQuery } from './transfer';

const tracks: Track[] = [
  { id: 'a', title: 'Clocks', artists: ['Coldplay'], durationMs: 1 },
  { id: 'b', title: 'Yellow', artists: ['Coldplay'], durationMs: 1 },
  { id: 'c', title: 'Fix You', artists: ['Coldplay'], durationMs: 1 },
  { id: 'd', title: 'Unknown Song', artists: ['Nobody'], durationMs: 1 },
];

const topic = (videoId: string, title: string): VideoCandidate => ({
  videoId,
  title,
  channelTitle: 'Coldplay - Topic',
});

const catalog: Record<string, VideoCandidate[]> = {
  'Coldplay - Clocks': [topic('vClocks', 'Clocks')],
  'Coldplay - Yellow': [topic('vYellow', 'Yellow')],
  'Coldplay - Fix You': [topic('vFixYou', 'Fix You')],
};

function memoryProgress(store: KeyValueStore): ProgressStore {
  return {
    load: (id) => {
      const raw = store.get(`job:${id}`);
      return raw ? (JSON.parse(raw) as TransferJob) : null;
    },
    save: (job) => store.set(`job:${job.sourcePlaylistId}`, JSON.stringify(job)),
  };
}

function memoryCache(store: KeyValueStore): SearchCache {
  return {
    get: (query) => {
      const raw = store.get(`search:${query}`);
      return raw ? (JSON.parse(raw) as VideoCandidate[]) : undefined;
    },
    set: (query, results) => store.set(`search:${query}`, JSON.stringify(results)),
  };
}

let device: KeyValueStore;
let youtube: FakeYouTube;
let clock: Date;

function deps() {
  return {
    target: youtube,
    quota: new QuotaTracker(device, () => clock),
    progress: memoryProgress(device),
    cache: memoryCache(device),
  };
}

function newJob(trackList: Track[] = tracks): TransferJob {
  return createJob(
    { id: 'sp1', name: 'Mix', trackCount: trackList.length, coverUrl: null, ownerName: 'me', ownedByUser: true },
    trackList,
    [],
    { title: 'Mix', privacy: 'private' },
  );
}

beforeEach(() => {
  device = createMemoryStore();
  youtube = new FakeYouTube(catalog);
  clock = new Date('2026-12-09T15:00:00Z');
});

describe('searchQuery', () => {
  it('builds "<artist> - <title>" from the main artist', () => {
    expect(searchQuery({ id: 'x', title: 'Under Pressure', artists: ['Queen', 'David Bowie'], durationMs: 1 })).toBe(
      'Queen - Under Pressure',
    );
  });
});

describe('runTransfer', () => {
  it('creates the playlist once and inserts the best match of every track in order', async () => {
    const outcome = await runTransfer(newJob(), deps());

    expect(outcome.status).toBe('completed');
    expect(youtube.createdPlaylists).toBe(1);
    expect(youtube.videoIdsIn('PL1')).toEqual(['vClocks', 'vYellow', 'vFixYou']);
    expect(outcome.job.tracks.map((t) => t.status)).toEqual(['inserted', 'inserted', 'inserted', 'notFound']);
    expect(deps().progress.load('sp1')?.targetPlaylistId).toBe('PL1');
  });

  it('charges every call to the local quota', async () => {
    await runTransfer(newJob(), deps());
    const quota = deps().quota;
    expect(quota.used('search')).toBe(4);
    // playlist creation 50 + 3 inserts x 50
    expect(quota.used('units')).toBe(200);
  });
});

describe('runTransfer: quotaExceeded', () => {
  it('stops cleanly on quotaExceeded, saves progress and reports the next Pacific midnight', async () => {
    youtube.insertBudget = 1;

    const outcome = await runTransfer(newJob(), deps());

    expect(outcome.status).toBe('quotaExhausted');
    expect(outcome.status === 'quotaExhausted' && outcome.resetsAt.toISOString()).toBe('2026-12-10T08:00:00.000Z');
    expect(deps().quota.remaining('units')).toBe(0);
    const saved = deps().progress.load('sp1');
    expect(saved?.tracks.map((t) => t.status)).toEqual(['inserted', 'matched', 'pending', 'pending']);
  });

  it('does not call YouTube when the local count says the quota is spent', async () => {
    const quota = deps().quota;
    for (let i = 0; i < 100; i++) quota.spend('search');

    const outcome = await runTransfer(newJob(), deps());

    expect(outcome.status).toBe('quotaExhausted');
    expect(youtube.searches).toEqual([]);
    // The playlist itself is still created (it uses the units bucket).
    expect(youtube.createdPlaylists).toBe(1);
  });

  it('stops when the search bucket runs out and treats the 403 as the truth', async () => {
    youtube.searchBudget = 2;
    const outcome = await runTransfer(newJob(), deps());
    expect(outcome.status).toBe('quotaExhausted');
    expect(deps().quota.remaining('search')).toBe(0);
    expect(youtube.videoIdsIn('PL1')).toEqual(['vClocks', 'vYellow']);
  });
});

describe('runTransfer: resume', () => {
  it('resumes the next day from the next pending track without duplicates or repeated searches', async () => {
    youtube.insertBudget = 1;
    await runTransfer(newJob(), deps());
    expect(youtube.searches).toEqual(['Coldplay - Clocks', 'Coldplay - Yellow']);

    clock = new Date('2026-12-10T09:00:00Z');
    youtube.insertBudget = Infinity;
    const saved = deps().progress.load('sp1');
    if (!saved) throw new Error('progress was not saved');
    const outcome = await runTransfer(saved, deps());

    expect(outcome.status).toBe('completed');
    expect(youtube.createdPlaylists).toBe(1);
    expect(youtube.videoIdsIn('PL1')).toEqual(['vClocks', 'vYellow', 'vFixYou']);
    // "Yellow" was searched on day one, so day two does not pay for it again.
    expect(youtube.searches).toEqual([
      'Coldplay - Clocks',
      'Coldplay - Yellow',
      'Coldplay - Fix You',
      'Nobody - Unknown Song',
    ]);
  });

  it('reuses cached search results when the same query appears in a new job', async () => {
    await runTransfer(newJob(), deps());
    const searchesBefore = youtube.searches.length;

    const again = createJob(
      { id: 'sp2', name: 'Other', trackCount: 1, coverUrl: null, ownerName: 'me', ownedByUser: true },
      [tracks[0]!],
      [],
      { title: 'Other', privacy: 'private' },
    );
    await runTransfer(again, deps());

    expect(youtube.searches).toHaveLength(searchesBefore);
    expect(youtube.videoIdsIn('PL2')).toEqual(['vClocks']);
  });

  it('does not insert again when the page closed after an insert but before saving', async () => {
    await runTransfer(newJob(tracks.slice(0, 1)), deps());
    // Simulate the lost save: the track is back to "matched" while YouTube already has it.
    const saved = deps().progress.load('sp1')!;
    saved.tracks[0]!.status = 'matched';
    deps().progress.save(saved);

    await runTransfer(deps().progress.load('sp1')!, deps());

    expect(youtube.inserts).toHaveLength(1);
    expect(deps().progress.load('sp1')?.tracks[0]?.status).toBe('inserted');
  });

  it('reconciles against the YouTube playlist when local state and cache are lost', async () => {
    youtube.insertBudget = 2;
    await runTransfer(newJob(), deps());
    expect(youtube.videoIdsIn('PL1')).toEqual(['vClocks', 'vYellow']);

    // New browser: nothing local, but the user points at the existing YouTube playlist.
    device = createMemoryStore();
    youtube.insertBudget = Infinity;
    const fresh = { ...newJob(), targetPlaylistId: 'PL1' };
    const searchesBefore = youtube.searches.length;
    const outcome = await runTransfer(fresh, deps());

    expect(outcome.status).toBe('completed');
    expect(youtube.videoIdsIn('PL1')).toEqual(['vClocks', 'vYellow', 'vFixYou']);
    expect(youtube.searches.slice(searchesBefore)).toEqual(['Coldplay - Fix You', 'Nobody - Unknown Song']);
    // Reconciling read one page of playlist items (1 unit).
    expect(deps().quota.used('units')).toBe(1 + 50);
  });
});

describe('runTransfer: per-track failures', () => {
  it('records a failed insert and continues with the next track', async () => {
    youtube.unavailableVideos.add('vYellow');
    const outcome = await runTransfer(newJob(), deps());
    expect(outcome.status).toBe('completed');
    expect(outcome.job.tracks[1]).toMatchObject({ status: 'failed', error: 'videoNotFound' });
    expect(youtube.videoIdsIn('PL1')).toEqual(['vClocks', 'vFixYou']);
  });

  it('reports progress for each track', async () => {
    const seen: string[] = [];
    await runTransfer(newJob(), { ...deps(), onProgress: (p) => seen.push(`${p.done}/${p.total} ${p.current?.title ?? '-'}`) });
    expect(seen).toContain('0/4 Clocks');
    expect(seen.at(-1)).toBe('4/4 -');
  });
});

describe('runTransfer: overlapping runs', () => {
  it('refuses a second run of the same job while the first holds the lock, so nothing is inserted twice', async () => {
    const many: Track[] = Array.from({ length: 20 }, (_, i) => ({
      id: `t${i}`,
      title: `Song ${i}`,
      artists: ['Coldplay'],
      durationMs: 1,
    }));
    const bigCatalog: Record<string, VideoCandidate[]> = Object.fromEntries(
      many.map((t, i) => [`Coldplay - ${t.title}`, [topic(`v${i}`, t.title)]]),
    );
    youtube = new FakeYouTube(bigCatalog);
    deps().progress.save(newJob(many));

    const first = runTransfer(deps().progress.load('sp1')!, { ...deps(), lock: createRunLock(device, 'sp1', 'tabA', () => clock.getTime()) });
    const second = runTransfer(deps().progress.load('sp1')!, { ...deps(), lock: createRunLock(device, 'sp1', 'tabB', () => clock.getTime()) });
    const [a, b] = await Promise.all([first, second]);

    expect(a.status).toBe('completed');
    expect(b.status).toBe('busy');
    const ids = youtube.videoIdsIn('PL1');
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
    expect(new Set(youtube.searches).size).toBe(youtube.searches.length);
  });
});

describe('runTransfer: errors that are not about one track', () => {
  it('stops the run on a configuration error instead of failing every track', async () => {
    youtube.search = async () => {
      throw new ApiError(403, 'accessNotConfigured', 'YouTube Data API has not been used in project');
    };
    const outcome = await runTransfer(newJob(), deps());

    expect(outcome.status).toBe('error');
    expect(outcome.status === 'error' && outcome.error).toBeInstanceOf(ApiError);
    expect(outcome.job.tracks.map((t) => t.status)).toEqual(['pending', 'pending', 'pending', 'pending']);
  });

  it('counts a video that is already in the playlist as inserted', async () => {
    youtube.insert = async () => {
      throw new ApiError(409, 'videoAlreadyInPlaylist', 'already there');
    };
    const outcome = await runTransfer(newJob(tracks.slice(0, 1)), deps());
    expect(outcome.job.tracks[0]?.status).toBe('inserted');
  });

  it('lets the user retry failed tracks in a later run', async () => {
    youtube.unavailableVideos.add('vYellow');
    const first = await runTransfer(newJob(), deps());
    expect(first.job.tracks[1]?.status).toBe('failed');

    youtube.unavailableVideos.clear();
    const retried = await runTransfer(first.job, { ...deps(), retryFailed: true });

    expect(retried.job.tracks[1]?.status).toBe('inserted');
    expect(youtube.videoIdsIn('PL1')).toEqual(['vClocks', 'vFixYou', 'vYellow']);
    // The match was kept, so the retry did not search again.
    expect(youtube.searches.filter((q) => q === 'Coldplay - Yellow')).toHaveLength(1);
  });
});

describe('runTransfer: search bucket spent', () => {
  it('still inserts later tracks whose search is cached, then reports the quota', async () => {
    deps().cache.set('Coldplay - Fix You', catalog['Coldplay - Fix You']!);
    youtube.searchBudget = 1;

    const outcome = await runTransfer(newJob(), deps());

    expect(outcome.status).toBe('quotaExhausted');
    expect(youtube.videoIdsIn('PL1')).toEqual(['vClocks', 'vFixYou']);
    expect(outcome.job.tracks.map((t) => t.status)).toEqual(['inserted', 'pending', 'inserted', 'pending']);
  });
});

describe('runTransfer: storage failures', () => {
  it('returns an error outcome instead of throwing when progress cannot be saved', async () => {
    const outcome = await runTransfer(newJob(), {
      ...deps(),
      progress: {
        load: () => null,
        save: () => {
          throw new DOMException('full', 'QuotaExceededError');
        },
      },
    });
    expect(outcome.status).toBe('error');
  });
});

describe('runTransfer: stale copies of a job', () => {
  it('continues from the saved progress when another tab already ran the job, instead of creating a second playlist', async () => {
    const tabA = newJob();
    const tabB = newJob(); // same draft, opened in another tab before tab A started

    await runTransfer(tabA, deps());
    const outcome = await runTransfer(tabB, deps());

    expect(outcome.status).toBe('completed');
    expect(youtube.createdPlaylists).toBe(1);
    expect(youtube.videoIdsIn('PL1')).toEqual(['vClocks', 'vYellow', 'vFixYou']);
  });
});
