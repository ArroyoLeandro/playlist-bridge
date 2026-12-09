import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryStore } from '../test/memoryStore';
import { FakeYouTube } from '../test/fakeYouTube';
import type { KeyValueStore, ProgressStore } from './ports';
import type { TrackProgress, TransferJob } from './model';
import { QuotaTracker } from './quota';
import { buildReport } from './report';
import { approveMatches, parseVideoId, useVideo } from './review';

const VIDEO = 'dQw4w9WgXcQ';

describe('parseVideoId', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${VIDEO}`],
    [`https://youtube.com/watch?list=PL1&v=${VIDEO}&t=42s`],
    [`https://m.youtube.com/watch?v=${VIDEO}`],
    [`https://music.youtube.com/watch?v=${VIDEO}&si=abc`],
    [`https://youtu.be/${VIDEO}?si=abc`],
    [`https://www.youtube.com/shorts/${VIDEO}`],
    [`  youtube.com/watch?v=${VIDEO}  `],
    [VIDEO],
  ])('reads the video id from %s', (input) => {
    expect(parseVideoId(input)).toBe(VIDEO);
  });

  it.each([['https://www.youtube.com/playlist?list=PL1'], ['https://example.com/watch?v=' + VIDEO], ['hola'], ['']])(
    'refuses %s',
    (input) => {
      expect(parseVideoId(input)).toBeNull();
    },
  );
});

const entry = (id: string, rest: Partial<TrackProgress>): TrackProgress => ({
  track: { id, title: `Song ${id}`, artists: ['Band'], durationMs: 1 },
  status: 'inserted',
  ...rest,
});

const reviewMatch = (videoId: string) => ({
  videoId,
  title: `${videoId} live`,
  channelTitle: 'Someone',
  score: 0.4,
  confidence: 'review' as const,
});

function memoryProgress(store: KeyValueStore): ProgressStore {
  return {
    load: (id) => {
      const raw = store.get(`job:${id}`);
      return raw ? (JSON.parse(raw) as TransferJob) : null;
    },
    save: (job) => store.set(`job:${job.sourcePlaylistId}`, JSON.stringify(job)),
  };
}

let device: KeyValueStore;
let youtube: FakeYouTube;
let job: TransferJob;

function deps() {
  return {
    target: youtube,
    quota: new QuotaTracker(device, () => new Date('2026-12-09T15:00:00Z')),
    progress: memoryProgress(device),
  };
}

beforeEach(async () => {
  device = createMemoryStore();
  youtube = new FakeYouTube({});
  const playlistId = await youtube.createPlaylist('Mix', 'private');
  await youtube.insert(playlistId, 'vOld');
  await youtube.insert(playlistId, 'vShared');
  job = {
    sourcePlaylistId: 'sp1',
    sourcePlaylistName: 'Mix',
    targetTitle: 'Mix',
    privacy: 'private',
    targetPlaylistId: playlistId,
    skipped: [],
    tracks: [
      entry('a', { match: reviewMatch('vOld') }),
      entry('b', { status: 'notFound' }),
      entry('c', { status: 'failed', error: 'forbidden', match: reviewMatch('vBlocked') }),
      entry('d', { match: reviewMatch('vShared') }),
      entry('e', { match: { ...reviewMatch('vShared'), confidence: 'confident' } }),
    ],
  };
});

describe('approveMatches', () => {
  it('takes the approved "Revisar" rows out of the report and leaves the others', () => {
    const approved = approveMatches(job, ['a', 'b']);
    expect(buildReport(approved).map((row) => row.trackId)).toEqual(['b', 'c', 'd']);
    expect(approved.tracks[0]?.match?.videoId).toBe('vOld');
    expect(buildReport(job)).toHaveLength(4);
  });
});

describe('useVideo', () => {
  it('adds the pasted video for a song that was not found, for 50 units and no search', async () => {
    const d = deps();
    const outcome = await useVideo(job, 'b', 'vNew', d);
    expect(outcome.status).toBe('done');
    expect(youtube.videoIdsIn(job.targetPlaylistId!)).toEqual(['vOld', 'vShared', 'vNew']);
    expect(youtube.searches).toEqual([]);
    expect(d.quota.remaining('units')).toBe(10_000 - 50);
    expect(buildReport(outcome.job).map((row) => row.trackId)).toEqual(['a', 'c', 'd']);
    expect(d.progress.load('sp1')?.tracks[1]).toMatchObject({ status: 'inserted', match: { videoId: 'vNew' } });
  });

  it('replaces a "Revisar" video: adds the new one, then removes the old one from the playlist', async () => {
    const d = deps();
    const outcome = await useVideo(job, 'a', 'vNew', d);
    expect(outcome.status).toBe('done');
    expect(youtube.videoIdsIn(job.targetPlaylistId!)).toEqual(['vShared', 'vNew']);
    expect(d.quota.remaining('units')).toBe(10_000 - 50 - 1 - 50);
  });

  it('keeps the old video when another song of the copy uses it too', async () => {
    const outcome = await useVideo(job, 'd', 'vNew', deps());
    expect(outcome.status).toBe('done');
    expect(youtube.videoIdsIn(job.targetPlaylistId!)).toEqual(['vOld', 'vShared', 'vNew']);
  });

  it('retries a failed song with the pasted video and clears its error', async () => {
    const outcome = await useVideo(job, 'c', 'vNew', deps());
    expect(outcome.job.tracks[2]).toMatchObject({ status: 'inserted', match: { videoId: 'vNew' } });
    expect(outcome.job.tracks[2]?.error).toBeUndefined();
  });

  it('reports a video YouTube cannot add and leaves the song as it was', async () => {
    youtube.unavailableVideos.add('vGone');
    const outcome = await useVideo(job, 'b', 'vGone', deps());
    expect(outcome.status).toBe('error');
    expect(outcome.job.tracks[1]?.status).toBe('notFound');
    expect(youtube.videoIdsIn(job.targetPlaylistId!)).toEqual(['vOld', 'vShared']);
  });

  it('calls nothing when the units for the insert are already spent', async () => {
    const d = deps();
    for (let i = 0; i < 200; i++) d.quota.spend('insertItem');
    const outcome = await useVideo(job, 'b', 'vNew', d);
    expect(outcome.status).toBe('quotaExhausted');
    expect(youtube.videoIdsIn(job.targetPlaylistId!)).toEqual(['vOld', 'vShared']);
  });
});
