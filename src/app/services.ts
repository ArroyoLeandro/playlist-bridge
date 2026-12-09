import { fetchWithRetry } from '../adapters/http/fetchWithRetry';
import { SpotifyAuth, spotifyRedirectUri } from '../adapters/spotify/auth';
import { SpotifySource } from '../adapters/spotify/source';
import {
  type Credentials,
  CredentialsStore,
  LocalProgressStore,
  LocalSearchCache,
  webStorage,
} from '../adapters/storage/browserStores';
import { YouTubeAuth } from '../adapters/youtube/auth';
import { YouTubeTarget } from '../adapters/youtube/target';
import { QuotaTracker } from '../core/quota';
import { createRunLock } from '../core/runLock';

/** Composition root: wires the browser adapters into the core. */
export function createServices(credentials: Credentials) {
  const local = webStorage(window.localStorage);
  const session = webStorage(window.sessionStorage);
  const http = fetchWithRetry();
  const spotifyAuth = new SpotifyAuth(
    credentials.spotifyClientId,
    spotifyRedirectUri(window.location.origin),
    session,
    http,
  );
  const youtubeAuth = new YouTubeAuth(credentials.googleClientId, session);
  return {
    spotifyAuth,
    spotify: new SpotifySource(spotifyAuth, http),
    youtubeAuth,
    youtube: new YouTubeTarget(youtubeAuth, http),
    quota: new QuotaTracker(local),
    progress: new LocalProgressStore(local),
    cache: new LocalSearchCache(local),
    lockFor: (jobId: string, owner: string) => createRunLock(local, jobId, owner),
  };
}

export type Services = ReturnType<typeof createServices>;

export function credentialsStore(): CredentialsStore {
  return new CredentialsStore(webStorage(window.localStorage));
}
