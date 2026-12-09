import { AuthRequiredError } from '../../core/errors';
import type { KeyValueStore } from '../../core/ports';
import type { FetchFn } from '../http/fetchWithRetry';
import { type ConnectionState, TokenStore } from '../storage/tokenStore';
import { codeChallenge, randomString } from './pkce';

export const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
export const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
export const SPOTIFY_SCOPES = ['playlist-read-private', 'playlist-read-collaborative'];
export const SPOTIFY_CALLBACK_PATH = '/callback';

const TOKEN_KEY = 'pb.spotify.token';
const PENDING_KEY = 'pb.spotify.pending';
/** Refresh a minute early so a request never starts with a token about to expire. */
const EXPIRY_MARGIN_MS = 60_000;

export function spotifyRedirectUri(origin: string): string {
  return `${origin}${SPOTIFY_CALLBACK_PATH}`;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
}

export class SpotifyAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpotifyAuthError';
  }
}

/** Authorization Code with PKCE: no client secret, everything in the browser. */
export class SpotifyAuth {
  private readonly tokens: TokenStore;

  constructor(
    private readonly clientId: string,
    private readonly redirectUri: string,
    private readonly session: KeyValueStore,
    private readonly fetchFn: FetchFn,
    private readonly now: () => number = Date.now,
  ) {
    this.tokens = new TokenStore(session, TOKEN_KEY);
  }

  /** Builds the authorize URL and remembers the verifier and state for the callback. */
  async authorizeUrl(): Promise<string> {
    const verifier = randomString(64);
    const state = randomString(16);
    this.session.set(PENDING_KEY, JSON.stringify({ verifier, state }));
    const params = new URLSearchParams({
      client_id: this.clientId,
      response_type: 'code',
      redirect_uri: this.redirectUri,
      state,
      scope: SPOTIFY_SCOPES.join(' '),
      code_challenge_method: 'S256',
      code_challenge: await codeChallenge(verifier),
    });
    return `${SPOTIFY_AUTHORIZE_URL}?${params}`;
  }

  /** Handles the redirect back from Spotify: checks state and swaps the code for tokens. */
  async completeLogin(callbackUrl: URL): Promise<void> {
    const pendingRaw = this.session.get(PENDING_KEY);
    this.session.remove(PENDING_KEY);
    const error = callbackUrl.searchParams.get('error');
    if (error) throw new SpotifyAuthError(error);
    const code = callbackUrl.searchParams.get('code');
    const pending = pendingRaw ? (JSON.parse(pendingRaw) as { verifier: string; state: string }) : null;
    if (!code || !pending || callbackUrl.searchParams.get('state') !== pending.state) {
      throw new SpotifyAuthError('state_mismatch');
    }
    await this.requestToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirectUri,
      code_verifier: pending.verifier,
    });
  }

  state(): ConnectionState {
    const token = this.tokens.read();
    if (!token) return 'disconnected';
    if (token.expiresAt - EXPIRY_MARGIN_MS > this.now() || token.refreshToken) return 'connected';
    return 'expired';
  }

  /** A valid access token, refreshed when needed. Throws AuthRequiredError when the user must log in again. */
  async accessToken(): Promise<string> {
    const token = this.tokens.read();
    if (!token) throw new AuthRequiredError('spotify');
    if (token.expiresAt - EXPIRY_MARGIN_MS > this.now()) return token.accessToken;
    if (!token.refreshToken) throw new AuthRequiredError('spotify');
    try {
      await this.requestToken({ grant_type: 'refresh_token', refresh_token: token.refreshToken }, token.refreshToken);
    } catch (error) {
      // Only drop the refresh token when Spotify rejected it; a network failure can be retried.
      if (!(error instanceof SpotifyAuthError)) throw error;
      this.tokens.write({ accessToken: '', expiresAt: 0 });
      throw new AuthRequiredError('spotify');
    }
    return this.tokens.read()?.accessToken ?? '';
  }

  /** Forces the next call to log in again (for example after a 401). */
  invalidate(): void {
    const token = this.tokens.read();
    if (token) this.tokens.write({ ...token, expiresAt: 0 });
  }

  disconnect(): void {
    this.tokens.clear();
    this.session.remove(PENDING_KEY);
  }

  private async requestToken(params: Record<string, string>, previousRefreshToken?: string): Promise<void> {
    const response = await this.fetchFn(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.clientId, ...params }),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      throw new SpotifyAuthError(body.error ?? `token_${response.status}`);
    }
    const body = (await response.json()) as TokenResponse;
    this.tokens.write({
      accessToken: body.access_token,
      expiresAt: this.now() + body.expires_in * 1000,
      // Spotify may not return a new refresh token; keep the old one then.
      refreshToken: body.refresh_token ?? previousRefreshToken,
    });
  }
}
