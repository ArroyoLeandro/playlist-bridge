import type { KeyValueStore } from '../../core/ports';

export interface StoredToken {
  accessToken: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  refreshToken?: string;
}

export type ConnectionState = 'connected' | 'expired' | 'disconnected';

/** Access tokens live in sessionStorage only: they disappear when the tab closes. */
export class TokenStore {
  constructor(
    private readonly session: KeyValueStore,
    private readonly key: string,
  ) {}

  read(): StoredToken | null {
    const raw = this.session.get(this.key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredToken;
    } catch {
      return null;
    }
  }

  write(token: StoredToken): void {
    this.session.set(this.key, JSON.stringify(token));
  }

  clear(): void {
    this.session.remove(this.key);
  }
}
