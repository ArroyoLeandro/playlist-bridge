import { describe, expect, it } from 'vitest';
import { AuthRequiredError } from '../../core/errors';
import { createMemoryStore } from '../../test/memoryStore';
import { SpotifyAuth, SpotifyAuthError } from './auth';
import { codeChallenge } from './pkce';

const REDIRECT = 'http://127.0.0.1:5173/callback';

function tokenEndpoint(responses: object[]) {
  const bodies: URLSearchParams[] = [];
  const fetchFn = async (_input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(new URLSearchParams(String(init?.body)));
    const next = responses.shift();
    return new Response(JSON.stringify(next ?? { error: 'invalid_grant' }), { status: next ? 200 : 400 });
  };
  return { fetchFn, bodies };
}

describe('PKCE', () => {
  it('computes the RFC 7636 example challenge', async () => {
    expect(await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });
});

describe('SpotifyAuth', () => {
  it('sends the user to Spotify with PKCE parameters and the read scopes', async () => {
    const auth = new SpotifyAuth('client123', REDIRECT, createMemoryStore(), tokenEndpoint([]).fetchFn);
    const url = new URL(await auth.authorizeUrl());
    expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(url.searchParams.get('client_id')).toBe('client123');
    expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe('playlist-read-private playlist-read-collaborative');
  });

  it('exchanges the code with the verifier and stores the token in session storage', async () => {
    const session = createMemoryStore();
    const { fetchFn, bodies } = tokenEndpoint([{ access_token: 'AT', expires_in: 3600, refresh_token: 'RT' }]);
    const auth = new SpotifyAuth('client123', REDIRECT, session, fetchFn, () => 0);
    const state = new URL(await auth.authorizeUrl()).searchParams.get('state');

    await auth.completeLogin(new URL(`${REDIRECT}?code=abc&state=${state}`));

    expect(bodies[0]?.get('grant_type')).toBe('authorization_code');
    expect(bodies[0]?.get('code_verifier')).toHaveLength(64);
    expect(bodies[0]?.has('client_secret')).toBe(false);
    expect(await auth.accessToken()).toBe('AT');
    expect(auth.state()).toBe('connected');
    expect(session.keys()).toEqual(['pb.spotify.token']);
  });

  it('rejects a callback whose state does not match', async () => {
    const auth = new SpotifyAuth('client123', REDIRECT, createMemoryStore(), tokenEndpoint([]).fetchFn);
    await auth.authorizeUrl();
    await expect(auth.completeLogin(new URL(`${REDIRECT}?code=abc&state=forged`))).rejects.toBeInstanceOf(
      SpotifyAuthError,
    );
  });

  it('refreshes an expired token and keeps the old refresh token when none comes back', async () => {
    let now = 0;
    const { fetchFn, bodies } = tokenEndpoint([
      { access_token: 'AT1', expires_in: 3600, refresh_token: 'RT' },
      { access_token: 'AT2', expires_in: 3600 },
      { access_token: 'AT3', expires_in: 3600 },
    ]);
    const auth = new SpotifyAuth('client123', REDIRECT, createMemoryStore(), fetchFn, () => now);
    const state = new URL(await auth.authorizeUrl()).searchParams.get('state');
    await auth.completeLogin(new URL(`${REDIRECT}?code=abc&state=${state}`));

    now = 3_600_000;
    expect(await auth.accessToken()).toBe('AT2');
    now = 7_200_000;
    expect(await auth.accessToken()).toBe('AT3');
    expect(bodies[2]?.get('refresh_token')).toBe('RT');
  });

  it('asks the user to connect again when the refresh fails', async () => {
    let now = 0;
    const { fetchFn } = tokenEndpoint([{ access_token: 'AT1', expires_in: 3600, refresh_token: 'RT' }]);
    const auth = new SpotifyAuth('client123', REDIRECT, createMemoryStore(), fetchFn, () => now);
    const state = new URL(await auth.authorizeUrl()).searchParams.get('state');
    await auth.completeLogin(new URL(`${REDIRECT}?code=abc&state=${state}`));

    now = 3_600_000;
    await expect(auth.accessToken()).rejects.toBeInstanceOf(AuthRequiredError);
    expect(auth.state()).toBe('expired');
  });
});

describe('SpotifyAuth refresh on network trouble', () => {
  it('keeps the refresh token when the network fails, so the next try can still refresh', async () => {
    let now = 0;
    let offline = false;
    const responses = [
      { access_token: 'AT1', expires_in: 3600, refresh_token: 'RT' },
      { access_token: 'AT2', expires_in: 3600 },
    ];
    const fetchFn = async () => {
      if (offline) throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify(responses.shift()), { status: 200 });
    };
    const auth = new SpotifyAuth('client123', REDIRECT, createMemoryStore(), fetchFn, () => now);
    const state = new URL(await auth.authorizeUrl()).searchParams.get('state');
    await auth.completeLogin(new URL(`${REDIRECT}?code=abc&state=${state}`));

    now = 3_600_000;
    offline = true;
    await expect(auth.accessToken()).rejects.toBeInstanceOf(TypeError);
    expect(auth.state()).toBe('connected');
    offline = false;
    expect(await auth.accessToken()).toBe('AT2');
  });
});
