import { describe, expect, it } from 'vitest';
import { ApiError, AuthRequiredError } from '../../core/errors';
import { SpotifySource } from './source';

type Route = Record<string, { status?: number; body: unknown }>;

function fakeApi(routes: Route) {
  const calls: { url: string; auth: string | null }[] = [];
  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, auth: new Headers(init?.headers).get('Authorization') });
    const route = routes[url];
    if (!route) return new Response('{}', { status: 500 });
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200 });
  };
  return { fetchFn, calls };
}

const tokens = { accessToken: async () => 'AT', invalidate: () => {} };
const API = 'https://api.spotify.com/v1';

describe('SpotifySource.listPlaylists', () => {
  it('lists every page of the user playlists with name, track count, cover and ownership', async () => {
    const { fetchFn, calls } = fakeApi({
      [`${API}/me`]: { body: { id: 'me1' } },
      [`${API}/me/playlists?limit=50`]: {
        body: {
          items: [
            {
              id: 'p1',
              name: 'Mine',
              images: [{ url: 'https://i.scdn.co/image/a' }],
              items: { total: 320 },
              owner: { id: 'me1', display_name: 'Me' },
              collaborative: false,
            },
          ],
          next: `${API}/me/playlists?offset=50&limit=50`,
        },
      },
      [`${API}/me/playlists?offset=50&limit=50`]: {
        body: {
          items: [
            // Older shape: "tracks" instead of "items", no images.
            { id: 'p2', name: 'Followed', images: null, tracks: { total: 12 }, owner: { id: 'other', display_name: 'Ana' } },
          ],
          next: null,
        },
      },
    });

    const playlists = await new SpotifySource(tokens, fetchFn).listPlaylists();

    expect(playlists).toEqual([
      { id: 'p1', name: 'Mine', trackCount: 320, coverUrl: 'https://i.scdn.co/image/a', ownerName: 'Me', ownedByUser: true },
      { id: 'p2', name: 'Followed', trackCount: 12, coverUrl: null, ownerName: 'Ana', ownedByUser: false },
    ]);
    expect(calls.every((call) => call.auth === 'Bearer AT')).toBe(true);
  });
});

describe('SpotifySource.listTracks', () => {
  it('reads tracks from every page and sets aside local files, episodes and unavailable items', async () => {
    const { fetchFn } = fakeApi({
      [`${API}/playlists/p1/items?limit=100&additional_types=track`]: {
        body: {
          items: [
            { item: { type: 'track', id: 't1', name: 'Clocks', artists: [{ name: 'Coldplay' }], duration_ms: 307000 } },
            { track: { type: 'track', id: 't2', name: 'Yellow', artists: [{ name: 'Coldplay' }], duration_ms: 269000 } },
            { is_local: true, item: { type: 'track', id: null, name: 'Demo', artists: [{ name: 'Me' }], duration_ms: 1 } },
          ],
          next: `${API}/playlists/p1/items?offset=100&limit=100&additional_types=track`,
        },
      },
      [`${API}/playlists/p1/items?offset=100&limit=100&additional_types=track`]: {
        body: {
          items: [
            { item: { type: 'episode', id: 'e1', name: 'Podcast', duration_ms: 1 } },
            { item: null },
          ],
          next: null,
        },
      },
    });

    const result = await new SpotifySource(tokens, fetchFn).listTracks('p1');

    expect(result.tracks).toEqual([
      { id: 't1', title: 'Clocks', artists: ['Coldplay'], durationMs: 307000 },
      { id: 't2', title: 'Yellow', artists: ['Coldplay'], durationMs: 269000 },
    ]);
    expect(result.skipped).toEqual([
      { title: 'Demo', reason: 'local' },
      { title: 'Podcast', reason: 'episode' },
      { title: '(sin datos)', reason: 'unavailable' },
    ]);
  });

  it.each([
    [403, 'playlistNotReadable'],
    [404, 'playlistOwnedBySpotify'],
  ])('reports a refused playlist (%i) with reason %s', async (status, reason) => {
    const { fetchFn } = fakeApi({
      [`${API}/playlists/p9/items?limit=100&additional_types=track`]: {
        status,
        body: { error: { status, message: 'Forbidden' } },
      },
    });
    const error = await new SpotifySource(tokens, fetchFn).listTracks('p9').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status, reason });
  });

  it('asks to connect again on 401', async () => {
    let invalidated = false;
    const { fetchFn } = fakeApi({ [`${API}/me`]: { status: 401, body: { error: { status: 401 } } } });
    const source = new SpotifySource({ accessToken: async () => 'AT', invalidate: () => (invalidated = true) }, fetchFn);
    await expect(source.listPlaylists()).rejects.toBeInstanceOf(AuthRequiredError);
    expect(invalidated).toBe(true);
  });

  it('explains when the Spotify account is not registered in the app', async () => {
    const { fetchFn } = fakeApi({
      [`${API}/me`]: {
        status: 403,
        body: 'Check settings on https://developer.spotify.com/dashboard, the user may not be registered.',
      },
    });
    await expect(new SpotifySource(tokens, fetchFn).listPlaylists()).rejects.toMatchObject({
      reason: 'userNotRegistered',
    });
  });

  it('reports the per-developer quota as its own reason', async () => {
    const { fetchFn } = fakeApi({
      [`${API}/me`]: { status: 429, body: { error: { status: 429, reason: 'QUOTA_EXCEEDED' } } },
    });
    await expect(new SpotifySource(tokens, fetchFn).listPlaylists()).rejects.toMatchObject({
      reason: 'spotifyQuotaExceeded',
    });
  });
});

describe('SpotifySource: account-level refusals', () => {
  it('does not blame a playlist when Spotify refuses the account itself', async () => {
    const { fetchFn } = fakeApi({ [`${API}/me`]: { status: 403, body: { error: { status: 403, message: 'Forbidden' } } } });
    await expect(new SpotifySource(tokens, fetchFn).listPlaylists()).rejects.toMatchObject({ reason: 'spotifyForbidden' });
  });
});
