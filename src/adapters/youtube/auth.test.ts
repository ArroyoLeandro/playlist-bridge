import { describe, expect, it } from 'vitest';
import { AuthRequiredError } from '../../core/errors';
import { createMemoryStore } from '../../test/memoryStore';
import { type GoogleOAuth2, YouTubeAuth } from './auth';

function fakeGis(reply: { access_token?: string; expires_in?: number; error?: string }) {
  const requests: (string | undefined)[] = [];
  const gis: GoogleOAuth2 = {
    initTokenClient: (config) => ({
      requestAccessToken: (overrides) => {
        requests.push(overrides?.prompt);
        queueMicrotask(() => config.callback(reply));
      },
    }),
  };
  return { gis, requests };
}

describe('YouTubeAuth', () => {
  it('stores the token from Google in session storage and reports connected', async () => {
    const session = createMemoryStore();
    const auth = new YouTubeAuth('id.apps.googleusercontent.com', session, () => 0);
    const { gis, requests } = fakeGis({ access_token: 'YT', expires_in: 3599 });
    auth.prepare(gis);

    await auth.connect();

    expect(requests).toEqual(['']);
    expect(auth.accessToken()).toBe('YT');
    expect(auth.state()).toBe('connected');
    expect(session.keys()).toEqual(['pb.youtube.token']);
  });

  it('reports expired after the token lifetime and asks to connect again', async () => {
    let now = 0;
    const auth = new YouTubeAuth('id', createMemoryStore(), () => now);
    auth.prepare(fakeGis({ access_token: 'YT', expires_in: 3600 }).gis);
    await auth.connect();

    now = 3_600_000;
    expect(auth.state()).toBe('expired');
    expect(() => auth.accessToken()).toThrow(AuthRequiredError);
  });

  it('rejects when the user denies access', async () => {
    const auth = new YouTubeAuth('id', createMemoryStore());
    auth.prepare(fakeGis({ error: 'access_denied' }).gis);
    await expect(auth.connect()).rejects.toThrow('access_denied');
    expect(auth.state()).toBe('disconnected');
  });

  it('says the token should be renewed when it expires within the given window', async () => {
    let now = 0;
    const auth = new YouTubeAuth('id', createMemoryStore(), () => now);
    expect(auth.expiresWithin(15 * 60_000)).toBe(true);

    auth.prepare(fakeGis({ access_token: 'YT', expires_in: 3600 }).gis);
    await auth.connect();
    expect(auth.expiresWithin(15 * 60_000)).toBe(false);

    now = 46 * 60_000;
    expect(auth.expiresWithin(15 * 60_000)).toBe(true);
  });
});
