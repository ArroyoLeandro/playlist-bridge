import { describe, expect, it } from 'vitest';
import { ApiError, AuthRequiredError, QuotaExceededError } from '../../core/errors';
import { YouTubeTarget } from './target';

const API = 'https://www.googleapis.com/youtube/v3';

interface Call {
  method: string;
  url: string;
  body: unknown;
  auth: string | null;
}

function fakeApi(handler: (call: Call) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      method: init?.method ?? 'GET',
      url: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      auth: new Headers(init?.headers).get('Authorization'),
    };
    calls.push(call);
    const { status = 200, body } = handler(call);
    // A 204 (what YouTube answers to a delete) cannot carry a body.
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  };
  return { fetchFn, calls };
}

const youtubeError = (code: number, reason: string) => ({
  error: { code, message: reason, errors: [{ message: reason, domain: 'youtube.quota', reason }] },
});

const tokens = { accessToken: () => 'YT', invalidate: () => {} };
const noWait = async () => {};

describe('YouTubeTarget', () => {
  it('creates a playlist with the chosen title and privacy', async () => {
    const { fetchFn, calls } = fakeApi(() => ({ body: { id: 'PL9' } }));
    const id = await new YouTubeTarget(tokens, fetchFn, noWait).createPlaylist('Mix', 'private');
    expect(id).toBe('PL9');
    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: `${API}/playlists?part=snippet%2Cstatus`,
      body: { snippet: { title: 'Mix' }, status: { privacyStatus: 'private' } },
      auth: 'Bearer YT',
    });
  });

  it('searches videos only and decodes HTML entities in titles', async () => {
    const { fetchFn, calls } = fakeApi(() => ({
      body: {
        items: [
          { id: { videoId: 'v1' }, snippet: { title: 'Guns N&#39; Roses - Patience', channelTitle: 'Guns N&amp; Roses - Topic' } },
        ],
      },
    }));
    const results = await new YouTubeTarget(tokens, fetchFn, noWait).search('Guns N\' Roses - Patience');
    expect(results).toEqual([{ videoId: 'v1', title: "Guns N' Roses - Patience", channelTitle: 'Guns N& Roses - Topic' }]);
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get('type')).toBe('video');
    expect(url.searchParams.get('q')).toBe("Guns N' Roses - Patience");
  });

  it('inserts a video into the playlist', async () => {
    const { fetchFn, calls } = fakeApi(() => ({ body: {} }));
    await new YouTubeTarget(tokens, fetchFn, noWait).insert('PL9', 'v1');
    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: `${API}/playlistItems?part=snippet`,
      body: { snippet: { playlistId: 'PL9', resourceId: { kind: 'youtube#video', videoId: 'v1' } } },
    });
  });

  it('reads every page of playlist items and counts the pages', async () => {
    const { fetchFn } = fakeApi((call) =>
      new URL(call.url).searchParams.get('pageToken') === 'p2'
        ? { body: { items: [{ id: 'iB', snippet: { title: 'B', videoOwnerChannelTitle: 'X', resourceId: { videoId: 'vB' } } }] } }
        : {
            body: {
              nextPageToken: 'p2',
              items: [{ id: 'iA', snippet: { title: 'A', videoOwnerChannelTitle: 'X - Topic', resourceId: { videoId: 'vA' } } }],
            },
          },
    );
    const listing = await new YouTubeTarget(tokens, fetchFn, noWait).listItems('PL9');
    expect(listing.pages).toBe(2);
    expect(listing.videos).toEqual([
      { videoId: 'vA', title: 'A', channelTitle: 'X - Topic', itemId: 'iA' },
      { videoId: 'vB', title: 'B', channelTitle: 'X', itemId: 'iB' },
    ]);
  });

  it('removes a playlist item by its id', async () => {
    const { fetchFn, calls } = fakeApi(() => ({ status: 204, body: null }));
    await new YouTubeTarget(tokens, fetchFn, noWait).deleteItem('iA');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe('DELETE');
    expect(calls[0]?.url).toBe(`${API}/playlistItems?id=iA`);
  });

  it('maps 403 quotaExceeded on search to the search bucket', async () => {
    const { fetchFn } = fakeApi(() => ({ status: 403, body: youtubeError(403, 'quotaExceeded') }));
    const error = await new YouTubeTarget(tokens, fetchFn, noWait).search('x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(QuotaExceededError);
    expect(error).toMatchObject({ bucket: 'search' });
  });

  it('maps 403 quotaExceeded on insert to the units bucket', async () => {
    const { fetchFn } = fakeApi(() => ({ status: 403, body: youtubeError(403, 'quotaExceeded') }));
    const error = await new YouTubeTarget(tokens, fetchFn, noWait).insert('PL9', 'v1').catch((e: unknown) => e);
    expect(error).toMatchObject({ bucket: 'units' });
  });

  it('asks to connect again on 401', async () => {
    const { fetchFn } = fakeApi(() => ({ status: 401, body: youtubeError(401, 'authError') }));
    await expect(new YouTubeTarget(tokens, fetchFn, noWait).search('x')).rejects.toBeInstanceOf(AuthRequiredError);
  });

  it('retries a short-term rateLimitExceeded and then succeeds', async () => {
    let attempts = 0;
    const { fetchFn } = fakeApi(() =>
      ++attempts === 1 ? { status: 403, body: youtubeError(403, 'rateLimitExceeded') } : { body: {} },
    );
    await new YouTubeTarget(tokens, fetchFn, noWait).insert('PL9', 'v1');
    expect(attempts).toBe(2);
  });

  it('reports other failures with the API reason', async () => {
    const { fetchFn } = fakeApi(() => ({ status: 404, body: youtubeError(404, 'videoNotFound') }));
    const error = await new YouTubeTarget(tokens, fetchFn, noWait).insert('PL9', 'v1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, reason: 'videoNotFound' });
  });
});

describe('YouTubeTarget: error scope and retries', () => {
  it('marks a removed video as a per-track failure', async () => {
    const { fetchFn } = fakeApi(() => ({ status: 404, body: youtubeError(404, 'videoNotFound') }));
    const error = await new YouTubeTarget(tokens, fetchFn, noWait).insert('PL9', 'v1').catch((e: unknown) => e);
    expect(error).toMatchObject({ reason: 'videoNotFound', itemLevel: true });
  });

  it('marks a configuration error as a run-level failure', async () => {
    const { fetchFn } = fakeApi(() => ({ status: 403, body: youtubeError(403, 'accessNotConfigured') }));
    const error = await new YouTubeTarget(tokens, fetchFn, noWait).search('x').catch((e: unknown) => e);
    expect(error).toMatchObject({ reason: 'accessNotConfigured', itemLevel: false });
  });

  it.each([
    [503, 'backendError'],
    [403, 'userRateLimitExceeded'],
  ])('retries a transient %i %s', async (status, reason) => {
    let attempts = 0;
    const { fetchFn } = fakeApi(() => (++attempts === 1 ? { status, body: youtubeError(status, reason) } : { body: {} }));
    await new YouTubeTarget(tokens, fetchFn, noWait).insert('PL9', 'v1');
    expect(attempts).toBe(2);
  });

  // Captured from a real run: YouTube aborted one insert out of a sequence and the whole copy stopped.
  const aborted = {
    error: {
      code: 409,
      message: 'The operation was aborted.',
      errors: [{ domain: 'youtube.CoreErrorDomain', reason: 'SERVICE_UNAVAILABLE' }],
      status: 'ABORTED',
    },
  };

  it('retries an insert that YouTube aborted with 409 SERVICE_UNAVAILABLE', async () => {
    let attempts = 0;
    const { fetchFn } = fakeApi(() => (++attempts === 1 ? { status: 409, body: aborted } : { body: {} }));
    await new YouTubeTarget(tokens, fetchFn, noWait).insert('PL9', 'v1');
    expect(attempts).toBe(2);
  });

  it('stops the run when YouTube keeps aborting, after waiting longer each time', async () => {
    const waits: number[] = [];
    const { fetchFn, calls } = fakeApi(() => ({ status: 409, body: aborted }));
    const error = await new YouTubeTarget(tokens, fetchFn, async (ms) => {
      waits.push(ms);
    })
      .insert('PL9', 'v1')
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 409, reason: 'SERVICE_UNAVAILABLE', itemLevel: false });
    expect(calls).toHaveLength(4);
    expect(waits).toEqual([2000, 4000, 8000]);
  });

  it('lists every page of the user playlists', async () => {
    const { fetchFn } = fakeApi((call) =>
      new URL(call.url).searchParams.get('pageToken') === 'n2'
        ? { body: { items: [{ id: 'P2', snippet: { title: 'Two' }, contentDetails: { itemCount: 3 } }] } }
        : { body: { nextPageToken: 'n2', items: [{ id: 'P1', snippet: { title: 'One' }, contentDetails: { itemCount: 1 } }] } },
    );
    const result = await new YouTubeTarget(tokens, fetchFn, noWait).listOwnPlaylists();
    expect(result.pages).toBe(2);
    expect(result.playlists.map((p) => p.id)).toEqual(['P1', 'P2']);
  });
});
