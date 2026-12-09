import { ApiError, AuthRequiredError, QuotaExceededError } from './errors';
import { pickBestMatch } from './match';
import type {
  PlaylistVideo,
  Privacy,
  SkippedItem,
  SourcePlaylist,
  Track,
  TrackProgress,
  TransferJob,
  VideoCandidate,
} from './model';
import type { ProgressStore, SearchCache, TargetPort } from './ports';
import type { QuotaOperation, QuotaTracker } from './quota';
import type { RunLock } from './runLock';

export interface TransferProgress {
  done: number;
  total: number;
  current?: Track;
}

export interface TransferDeps {
  target: TargetPort;
  quota: QuotaTracker;
  progress: ProgressStore;
  cache: SearchCache;
  /** Prevents two runs of the same job from overlapping. */
  lock?: RunLock;
  /** Puts failed tracks back in line before running. */
  retryFailed?: boolean;
  onProgress?: (progress: TransferProgress) => void;
  signal?: AbortSignal;
}

export type TransferResult =
  | { status: 'completed' }
  | { status: 'quotaExhausted'; resetsAt: Date }
  | { status: 'authRequired'; platform: 'spotify' | 'youtube' }
  | { status: 'stopped' }
  | { status: 'busy' }
  | { status: 'error'; error: unknown };

export type TransferOutcome = { job: TransferJob } & TransferResult;

/** YouTube's answer when the video is already there: the goal is met. */
export const ALREADY_IN_PLAYLIST = 'videoAlreadyInPlaylist';

const FINISHED: ReadonlySet<TrackProgress['status']> = new Set(['inserted', 'notFound', 'failed']);

/** The YouTube search query for a track: "<main artist> - <title>". */
export function searchQuery(track: Track): string {
  const artist = track.artists[0];
  return artist ? `${artist} - ${track.title}` : track.title;
}

export function isFinished(entry: TrackProgress): boolean {
  return FINISHED.has(entry.status);
}

export function createJob(
  source: SourcePlaylist,
  tracks: Track[],
  skipped: SkippedItem[],
  target: { title: string; privacy: Privacy },
): TransferJob {
  return {
    sourcePlaylistId: source.id,
    sourcePlaylistName: source.name,
    targetTitle: target.title,
    privacy: target.privacy,
    tracks: tracks.map((track) => ({ track, status: 'pending' })),
    skipped,
  };
}

/** Puts failed tracks back in line. A track that already had a match keeps it, so no search is repeated. */
export function retryFailed(job: TransferJob): TransferJob {
  return {
    ...job,
    tracks: job.tracks.map((entry) => {
      if (entry.status !== 'failed') return entry;
      const { error: _error, ...rest } = entry;
      return { ...rest, status: entry.match ? 'matched' : 'pending' };
    }),
  };
}

/** Signals that the run must stop; carries the outcome to return. */
export class Halt {
  constructor(readonly outcome: TransferResult) {}
}

/**
 * Runs one billable call: checks the local count first, then trusts the API's answer.
 * Errors about one item pass through; anything else becomes a Halt with the outcome to show.
 */
export async function billable<T>(quota: QuotaTracker, operation: QuotaOperation, run: () => Promise<T>): Promise<T> {
  if (!quota.canAfford(operation)) throw new Halt({ status: 'quotaExhausted', resetsAt: quota.nextReset() });
  quota.spend(operation);
  try {
    return await run();
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      quota.markExhausted(error.bucket);
      throw new Halt({ status: 'quotaExhausted', resetsAt: quota.nextReset() });
    }
    if (error instanceof AuthRequiredError) throw new Halt({ status: 'authRequired', platform: error.platform });
    if (error instanceof ApiError && (error.itemLevel || error.reason === ALREADY_IN_PLAYLIST)) throw error;
    // Configuration, server or network trouble: every other call would fail the same way.
    throw new Halt({ status: 'error', error });
  }
}

/**
 * Copies the job's tracks into the target playlist, one track at a time.
 * Progress is saved after every step, so the run can stop at any point
 * (quota, closed tab, expired token) and resume without inserting a video twice
 * or paying for the same search twice.
 */
export async function runTransfer(requested: TransferJob, deps: TransferDeps): Promise<TransferOutcome> {
  const { target, quota, progress, cache, lock, onProgress, signal } = deps;
  if (lock && !lock.acquire()) return { job: requested, status: 'busy' };

  // Saved progress wins over the caller's copy, which may be stale (another tab ran this job).
  const saved = progress.load(requested.sourcePlaylistId);
  let job = saved?.targetPlaylistId ? saved : requested;
  if (deps.retryFailed) job = retryFailed(job);

  const save = () => {
    progress.save(job);
    lock?.renew();
  };

  const report = (current?: Track) =>
    onProgress?.({ done: job.tracks.filter(isFinished).length, total: job.tracks.length, current });

  const call = <T,>(operation: QuotaOperation, run: () => Promise<T>) => billable(quota, operation, run);

  /** Search results for a track: from the cache, or a paid search. Null when the search bucket is spent. */
  async function candidatesFor(track: Track): Promise<VideoCandidate[] | null> {
    const query = searchQuery(track);
    const cached = cache.get(query);
    if (cached) return cached;
    if (!quota.canAfford('search')) return null;
    try {
      const results = await call('search', () => target.search(query));
      cache.set(query, results);
      return results;
    } catch (error) {
      // Searches have their own bucket: once it is spent, tracks already searched can still be inserted.
      if (error instanceof Halt && error.outcome.status === 'quotaExhausted' && !quota.canAfford('search')) return null;
      throw error;
    }
  }

  try {
    let existing: PlaylistVideo[] = [];
    if (job.targetPlaylistId) {
      const playlistId = job.targetPlaylistId;
      // Always re-read the playlist: it is cheap (1 unit per 50 videos) and it is the only
      // protection against a duplicate when the tab closed between an insert and its save.
      const listing = await call('listItems', () => target.listItems(playlistId));
      for (let page = 1; page < listing.pages; page++) quota.spend('listItems');
      existing = listing.videos;
    } else {
      job.targetPlaylistId = await call('createPlaylist', () => target.createPlaylist(job.targetTitle, job.privacy));
      save();
    }
    const playlistId = job.targetPlaylistId;
    const inPlaylist = new Set(existing.map((video) => video.videoId));
    let searchesRanOut = false;

    for (const entry of job.tracks) {
      if (isFinished(entry)) continue;
      if (signal?.aborted) {
        save();
        return { job, status: 'stopped' };
      }
      report(entry.track);

      if (!entry.match) {
        const alreadyThere = pickBestMatch(entry.track, existing);
        if (alreadyThere?.confidence === 'confident' && cache.get(searchQuery(entry.track)) === undefined) {
          // Lost local state: the playlist already has this track.
          entry.match = alreadyThere;
          entry.status = 'inserted';
          save();
          continue;
        }
        const candidates = await candidatesFor(entry.track);
        if (!candidates) {
          searchesRanOut = true;
          continue;
        }
        const match = pickBestMatch(entry.track, candidates);
        if (!match) {
          entry.status = 'notFound';
          save();
          continue;
        }
        entry.match = match;
        entry.status = 'matched';
        save();
      }

      const videoId = entry.match.videoId;
      if (!inPlaylist.has(videoId)) {
        try {
          await call('insertItem', () => target.insert(playlistId, videoId));
        } catch (error) {
          if (!(error instanceof ApiError)) throw error;
          if (error.reason !== ALREADY_IN_PLAYLIST) {
            entry.status = 'failed';
            entry.error = error.reason;
            save();
            continue;
          }
        }
        inPlaylist.add(videoId);
      }
      delete entry.error;
      entry.status = 'inserted';
      save();
    }

    report();
    if (searchesRanOut) return { job, status: 'quotaExhausted', resetsAt: quota.nextReset() };
    return { job, status: 'completed' };
  } catch (error) {
    try {
      save();
    } catch {
      // Storage is failing too; the outcome below still reaches the user.
    }
    if (error instanceof Halt) return { job, ...error.outcome };
    return { job, status: 'error', error };
  } finally {
    lock?.release();
  }
}
