import type { TransferJob, VideoCandidate } from '../../core/model';
import type { KeyValueStore, ProgressStore, SearchCache } from '../../core/ports';

/** Adapts window.localStorage or window.sessionStorage to the key-value port. */
export function webStorage(storage: Storage): KeyValueStore {
  return {
    get: (key) => storage.getItem(key),
    set: (key, value) => storage.setItem(key, value),
    remove: (key) => storage.removeItem(key),
    keys: () => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => k !== null),
  };
}

/** "Delete all my data": wipes everything this site keeps in the browser. */
export function deleteAllData(local: Storage, session: Storage): void {
  local.clear();
  session.clear();
}

const SPOTIFY_CLIENT_ID = /^[0-9a-f]{32}$/i;
const GOOGLE_CLIENT_ID = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/i;

export const isValidSpotifyClientId = (value: string) => SPOTIFY_CLIENT_ID.test(value.trim());
export const isValidGoogleClientId = (value: string) => GOOGLE_CLIENT_ID.test(value.trim());

export interface Credentials {
  spotifyClientId: string;
  googleClientId: string;
}

const CREDENTIALS_KEY = 'pb.credentials';

export class CredentialsStore {
  constructor(private readonly local: KeyValueStore) {}

  load(): Credentials {
    try {
      const saved = JSON.parse(this.local.get(CREDENTIALS_KEY) ?? '{}') as Partial<Credentials>;
      return { spotifyClientId: saved.spotifyClientId ?? '', googleClientId: saved.googleClientId ?? '' };
    } catch {
      return { spotifyClientId: '', googleClientId: '' };
    }
  }

  save(credentials: Credentials): void {
    this.local.set(
      CREDENTIALS_KEY,
      JSON.stringify({
        spotifyClientId: credentials.spotifyClientId.trim(),
        googleClientId: credentials.googleClientId.trim(),
      }),
    );
  }
}

const JOB_PREFIX = 'pb.job.';
const SEARCH_PREFIX = 'pb.search.';

export class LocalProgressStore implements ProgressStore {
  constructor(private readonly local: KeyValueStore) {}

  load(sourcePlaylistId: string): TransferJob | null {
    const raw = this.local.get(JOB_PREFIX + sourcePlaylistId);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as TransferJob;
    } catch {
      return null;
    }
  }

  save(job: TransferJob): void {
    const key = JOB_PREFIX + job.sourcePlaylistId;
    const value = JSON.stringify(job);
    try {
      this.local.set(key, value);
    } catch {
      // Storage full: progress matters more than cached searches, so drop those and try once more.
      for (const cached of this.local.keys().filter((k) => k.startsWith(SEARCH_PREFIX))) this.local.remove(cached);
      this.local.set(key, value);
    }
  }

  remove(sourcePlaylistId: string): void {
    this.local.remove(JOB_PREFIX + sourcePlaylistId);
  }

  list(): TransferJob[] {
    return this.local
      .keys()
      .filter((key) => key.startsWith(JOB_PREFIX))
      .map((key) => this.load(key.slice(JOB_PREFIX.length)))
      .filter((job): job is TransferJob => job !== null);
  }
}

export class LocalSearchCache implements SearchCache {
  constructor(private readonly local: KeyValueStore) {}

  get(query: string): VideoCandidate[] | undefined {
    const raw = this.local.get(SEARCH_PREFIX + query.toLowerCase());
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw) as VideoCandidate[];
    } catch {
      return undefined;
    }
  }

  set(query: string, results: VideoCandidate[]): void {
    try {
      this.local.set(SEARCH_PREFIX + query.toLowerCase(), JSON.stringify(results));
    } catch {
      // Storage full: the next run pays for this search again, nothing else breaks.
    }
  }
}
