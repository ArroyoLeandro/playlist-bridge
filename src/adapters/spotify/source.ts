import { ApiError, AuthRequiredError } from '../../core/errors';
import type { SkippedItem, SourcePlaylist, Track } from '../../core/model';
import type { SourcePort } from '../../core/ports';
import type { FetchFn } from '../http/fetchWithRetry';

export const SPOTIFY_API = 'https://api.spotify.com/v1';

export interface SpotifyTokens {
  accessToken(): Promise<string>;
  invalidate(): void;
}

interface Page<T> {
  items: T[];
  next: string | null;
}

interface RawPlaylist {
  id: string;
  name: string;
  images?: { url: string }[] | null;
  /** Renamed from "tracks" in the February 2026 API changes; read both. */
  items?: { total: number } | null;
  tracks?: { total: number } | null;
  owner?: { id: string; display_name?: string | null };
  collaborative?: boolean;
}

interface RawTrack {
  type?: string;
  id?: string | null;
  name?: string;
  artists?: { name: string }[];
  duration_ms?: number;
}

interface RawPlaylistItem {
  is_local?: boolean;
  /** Renamed from "track" in the February 2026 API changes; read both. */
  item?: RawTrack | null;
  track?: RawTrack | null;
}

/** Reads the user's playlists through the Spotify Web API (source port adapter). */
export class SpotifySource implements SourcePort {
  constructor(
    private readonly tokens: SpotifyTokens,
    private readonly fetchFn: FetchFn,
  ) {}

  async listPlaylists(): Promise<SourcePlaylist[]> {
    const me = await this.get<{ id: string }>(`${SPOTIFY_API}/me`, 'account');
    const raw = await this.getAllPages<RawPlaylist>(`${SPOTIFY_API}/me/playlists?limit=50`, 'account');
    return raw.map((playlist) => ({
      id: playlist.id,
      name: playlist.name,
      trackCount: (playlist.items ?? playlist.tracks)?.total ?? 0,
      coverUrl: playlist.images?.[0]?.url ?? null,
      ownerName: playlist.owner?.display_name ?? playlist.owner?.id ?? '',
      ownedByUser: playlist.owner?.id === me.id || playlist.collaborative === true,
    }));
  }

  async listTracks(playlistId: string): Promise<{ tracks: Track[]; skipped: SkippedItem[] }> {
    const rows = await this.getAllPages<RawPlaylistItem>(
      `${SPOTIFY_API}/playlists/${encodeURIComponent(playlistId)}/items?limit=100&additional_types=track`,
      'playlist',
    );
    const tracks: Track[] = [];
    const skipped: SkippedItem[] = [];
    for (const row of rows) {
      const item = row.item ?? row.track;
      if (!item) {
        skipped.push({ title: '(sin datos)', reason: 'unavailable' });
      } else if (row.is_local) {
        skipped.push({ title: item.name ?? '', reason: 'local' });
      } else if (item.type === 'episode') {
        skipped.push({ title: item.name ?? '', reason: 'episode' });
      } else if (!item.id || !item.name) {
        skipped.push({ title: item.name ?? '(sin datos)', reason: 'unavailable' });
      } else {
        tracks.push({
          id: item.id,
          title: item.name,
          artists: (item.artists ?? []).map((artist) => artist.name),
          durationMs: item.duration_ms ?? 0,
        });
      }
    }
    return { tracks, skipped };
  }

  private async getAllPages<T>(firstUrl: string, context: RequestContext): Promise<T[]> {
    const all: T[] = [];
    let url: string | null = firstUrl;
    while (url) {
      const page: Page<T> = await this.get<Page<T>>(url, context);
      all.push(...page.items);
      url = page.next;
    }
    return all;
  }

  private async get<T>(url: string, context: RequestContext): Promise<T> {
    const token = await this.tokens.accessToken();
    const response = await this.fetchFn(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.ok) return (await response.json()) as T;
    throw await toError(response, context, () => this.tokens.invalidate());
  }
}

/** Whether a request reads account data or one playlist: a 403 means different things. */
type RequestContext = 'account' | 'playlist';

async function toError(response: Response, context: RequestContext, invalidate: () => void): Promise<Error> {
  const text = await response.text().catch(() => '');
  if (response.status === 401) {
    invalidate();
    return new AuthRequiredError('spotify');
  }
  if (response.status === 403 && text.includes('may not be registered')) {
    return new ApiError(403, 'userNotRegistered', text);
  }
  if (response.status === 403) {
    return new ApiError(403, context === 'playlist' ? 'playlistNotReadable' : 'spotifyForbidden', text);
  }
  if (response.status === 404) return new ApiError(404, 'playlistOwnedBySpotify', text);
  if (response.status === 429 && text.includes('QUOTA_EXCEEDED')) {
    return new ApiError(429, 'spotifyQuotaExceeded', text);
  }
  return new ApiError(response.status, `http${response.status}`, text);
}
