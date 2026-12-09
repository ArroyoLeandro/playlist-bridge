import { ApiError } from './errors';
import type { Match, TransferJob } from './model';
import type { ProgressStore, TargetPort } from './ports';
import type { QuotaTracker } from './quota';
import type { RunLock } from './runLock';
import { ALREADY_IN_PLAYLIST, billable, Halt, type TransferResult } from './transfer';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);

/** The video id in a YouTube or YouTube Music link (watch, youtu.be, shorts), or a bare id. Null for anything else. */
export function parseVideoId(input: string): string | null {
  const text = input.trim();
  if (VIDEO_ID.test(text)) return text;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;
  const candidate =
    host === 'youtu.be'
      ? url.pathname.slice(1)
      : url.pathname.startsWith('/shorts/')
        ? url.pathname.split('/')[2]
        : url.searchParams.get('v');
  return candidate && VIDEO_ID.test(candidate) ? candidate : null;
}

/** Marks the chosen "Revisar" videos as approved. Costs no quota: the videos are already in the playlist. */
export function approveMatches(job: TransferJob, trackIds: Iterable<string>): TransferJob {
  const ids = new Set(trackIds);
  return {
    ...job,
    tracks: job.tracks.map((entry) =>
      ids.has(entry.track.id) && entry.match?.confidence === 'review'
        ? { ...entry, match: { ...entry.match, confidence: 'confirmed' } }
        : entry,
    ),
  };
}

export interface ReviewDeps {
  target: TargetPort;
  quota: QuotaTracker;
  progress: ProgressStore;
  /** The same lock as the copy, so a fix never runs while the copy of this playlist runs in another tab. */
  lock?: RunLock;
}

/** Why a billable call stopped: what billable() can raise, plus a busy lock. */
export type ReviewStop = Exclude<TransferResult, { status: 'completed' | 'stopped' }>;

export type ReviewResult =
  /** `oldVideoLeft`: the new video is in, but removing the previous one stopped for this reason. */
  { status: 'done'; oldVideoLeft?: ReviewStop } | ReviewStop;

/**
 * Puts the video the user chose in place of a song's match: inserts it (50 units, no search),
 * then removes the previous match from the playlist when no other song of the copy uses it.
 */
export async function useVideo(
  requested: TransferJob,
  trackId: string,
  videoId: string,
  deps: ReviewDeps,
): Promise<{ job: TransferJob } & ReviewResult> {
  const { target, quota, progress, lock } = deps;
  if (lock && !lock.acquire()) return { job: requested, status: 'busy' };
  // Saved progress wins over the caller's copy, which may be stale.
  let job = progress.load(requested.sourcePlaylistId) ?? requested;
  try {
    const index = job.tracks.findIndex((entry) => entry.track.id === trackId);
    const entry = job.tracks[index];
    const playlistId = job.targetPlaylistId;
    if (!entry || !playlistId) return { job, status: 'error', error: new Error('The song or its playlist is missing.') };
    const previous = entry.status === 'inserted' ? entry.match?.videoId : undefined;

    try {
      await billable(quota, 'insertItem', () => target.insert(playlistId, videoId));
    } catch (error) {
      if (!(error instanceof ApiError && error.reason === ALREADY_IN_PLAYLIST)) throw error;
    }
    const chosen: Match = { videoId, title: '', channelTitle: '', score: 1, confidence: 'confirmed' };
    const { error: _error, ...rest } = entry;
    job = { ...job, tracks: job.tracks.map((t, i) => (i === index ? { ...rest, status: 'inserted', match: chosen } : t)) };
    progress.save(job);

    const stillUsed = job.tracks.some((t) => t.status === 'inserted' && t.match?.videoId === previous);
    if (!previous || previous === videoId || stillUsed) return { job, status: 'done' };
    try {
      const listing = await billable(quota, 'listItems', () => target.listItems(playlistId));
      for (let page = 1; page < listing.pages; page++) quota.spend('listItems');
      const itemId = listing.videos.find((video) => video.videoId === previous)?.itemId;
      // Already gone (removed by hand on YouTube): nothing left to do.
      if (itemId) await billable(quota, 'deleteItem', () => target.deleteItem(itemId));
    } catch (error) {
      if (error instanceof Halt) return { job, status: 'done', oldVideoLeft: error.outcome as ReviewStop };
      return { job, status: 'done', oldVideoLeft: { status: 'error', error } };
    }
    return { job, status: 'done' };
  } catch (error) {
    if (error instanceof Halt) return { job, ...(error.outcome as ReviewStop) };
    return { job, status: 'error', error };
  } finally {
    lock?.release();
  }
}
