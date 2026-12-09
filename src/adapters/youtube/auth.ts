import { AuthRequiredError } from '../../core/errors';
import type { KeyValueStore } from '../../core/ports';
import { type ConnectionState, TokenStore } from '../storage/tokenStore';

export const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
export const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube';
const TOKEN_KEY = 'pb.youtube.token';
const EXPIRY_MARGIN_MS = 60_000;

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}

/** The slice of Google Identity Services (google.accounts.oauth2) this app uses. */
export interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type: string; message?: string }) => void;
  }): TokenClient;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } };
  }
}

let gisPromise: Promise<GoogleOAuth2> | null = null;

/** Loads the Google Identity Services script once. It is the only third-party script. */
export function loadGis(): Promise<GoogleOAuth2> {
  gisPromise ??= new Promise<GoogleOAuth2>((resolve, reject) => {
    const ready = () => {
      const oauth2 = window.google?.accounts?.oauth2;
      if (oauth2) resolve(oauth2);
      else reject(new Error('Google Identity Services did not load'));
    };
    if (window.google?.accounts?.oauth2) return ready();
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.onload = ready;
    script.onerror = () => {
      gisPromise = null;
      reject(new Error('Google Identity Services did not load'));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
}

/**
 * Browser OAuth with the GIS token client. Google issues no refresh token in this model,
 * so an expired token means one more click on "Conectar YouTube".
 */
export class YouTubeAuth {
  private readonly tokens: TokenStore;
  private client: TokenClient | null = null;
  private pending: { resolve: () => void; reject: (error: Error) => void } | null = null;

  constructor(
    private readonly clientId: string,
    session: KeyValueStore,
    private readonly now: () => number = Date.now,
  ) {
    this.tokens = new TokenStore(session, TOKEN_KEY);
  }

  /** Prepares the token client ahead of time, so connect() can open the popup inside the click. */
  prepare(oauth2: GoogleOAuth2): void {
    this.client = oauth2.initTokenClient({
      client_id: this.clientId,
      scope: YOUTUBE_SCOPE,
      callback: (response) => this.handleToken(response),
      error_callback: (error) => this.settle(new Error(error.type)),
    });
  }

  get ready(): boolean {
    return this.client !== null;
  }

  /** Must run inside a user gesture (click), or the browser blocks the popup. */
  connect(): Promise<void> {
    if (!this.client) return Promise.reject(new Error('gis_not_ready'));
    const client = this.client;
    return new Promise<void>((resolve, reject) => {
      this.pending = { resolve, reject };
      client.requestAccessToken({ prompt: '' });
    });
  }

  state(): ConnectionState {
    const token = this.tokens.read();
    if (!token) return 'disconnected';
    return token.expiresAt - EXPIRY_MARGIN_MS > this.now() ? 'connected' : 'expired';
  }

  /** True when there is no token or it ends within `ms`: a run that starts now could lose it halfway. */
  expiresWithin(ms: number): boolean {
    const token = this.tokens.read();
    return !token || token.expiresAt - ms <= this.now();
  }

  accessToken(): string {
    const token = this.tokens.read();
    if (!token || token.expiresAt - EXPIRY_MARGIN_MS <= this.now()) throw new AuthRequiredError('youtube');
    return token.accessToken;
  }

  invalidate(): void {
    const token = this.tokens.read();
    if (token) this.tokens.write({ ...token, expiresAt: 0 });
  }

  disconnect(): void {
    this.tokens.clear();
  }

  private handleToken(response: TokenResponse): void {
    if (response.error || !response.access_token) {
      this.settle(new Error(response.error ?? 'no_token'));
      return;
    }
    const lifetimeSeconds = Number(response.expires_in ?? 3600);
    this.tokens.write({ accessToken: response.access_token, expiresAt: this.now() + lifetimeSeconds * 1000 });
    this.settle();
  }

  private settle(error?: Error): void {
    const pending = this.pending;
    this.pending = null;
    if (!pending) return;
    if (error) pending.reject(error);
    else pending.resolve();
  }
}
