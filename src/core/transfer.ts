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
} from './model';
import type { ProgressStore, SearchCache, TargetPort } from './ports';
import type { QuotaOperation, QuotaTracker } from './quota';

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
  onProgress?: (progress: TransferProgress) => void;
  signal?: AbortSignal;
}

export type TransferResult =
  | { status: 'completed' }
  | { status: 'quotaExhausted'; resetsAt: Date }
  | { status: 'authRequired'; platform: 'spotify' | 'youtube' }
  | { status: 'stopped' }
  | { status: 'error'; message: string };

export type TransferOutcome = { job: TransferJob } & TransferResult;

const FINISHED: ReadonlySet<TrackProgress['status']> = new Set(['inserted', 'notFound', 'failed']);

/** The YouTube search query for a track: "<main artist> - <title>". */
export function searchQuery(track: Track): string {
  const artist = track.artists[0];
  return artist ? `${artist} - ${track.title}` : track.title;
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

/** Signals that the run must stop; carries the outcome to return. */
class Halt {
  constructor(readonly outcome: TransferResult) {}
}

/**
 * Copies the job's tracks into the target playlist, one track at a time.
 * Progress is saved after every step, so the run can stop at any point
 * (quota, closed tab, expired token) and resume without inserting a video twice
 * or paying for the same search twice.
 */
export async function runTransfer(job: TransferJob, deps: TransferDeps): Promise<TransferOutcome> {
  const { target, quota, progress, cache, onProgress, signal } = deps;
  const save = () => progress.save(job);

  const report = (current?: Track) =>
    onProgress?.({
      done: job.tracks.filter((t) => FINISHED.has(t.status)).length,
      total: job.tracks.length,
      current,
    });

  /** Runs one billable call: checks the local count first, then trusts the API's answer. */
  async function call<T>(operation: QuotaOperation, run: () => Promise<T>): Promise<T> {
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

    for (const entry of job.tracks) {
      if (FINISHED.has(entry.status)) continue;
      if (signal?.aborted) return { job, status: 'stopped' };
      report(entry.track);

      if (!entry.match) {
        const query = searchQuery(entry.track);
        let candidates = cache.get(query);
        if (!candidates) {
          const alreadyThere = pickBestMatch(entry.track, existing);
          if (alreadyThere?.confidence === 'confident') {
            entry.match = alreadyThere;
            entry.status = 'inserted';
            save();
            continue;
          }
          try {
            candidates = await call('search', () => target.search(query));
          } catch (error) {
            if (!(error instanceof ApiError)) throw error;
            entry.status = 'failed';
            entry.error = error.reason;
            save();
            continue;
          }
          cache.set(query, candidates);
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
          entry.status = 'failed';
          entry.error = error.reason;
          save();
          continue;
        }
        inPlaylist.add(videoId);
      }
      entry.status = 'inserted';
      save();
    }

    report();
    return { job, status: 'completed' };
  } catch (error) {
    save();
    if (error instanceof Halt) return { job, ...error.outcome };
    return { job, status: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}
