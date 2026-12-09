import { ApiError, AuthRequiredError, QuotaExceededError } from '../../core/errors';
import type { PlaylistVideo, Privacy, VideoCandidate } from '../../core/model';
import type { TargetPort } from '../../core/ports';
import type { QuotaBucket } from '../../core/quota';
import type { FetchFn } from '../http/fetchWithRetry';

export const YOUTUBE_API = 'https://www.googleapis.com/youtube/v3';
const SEARCH_RESULTS = 5;
/** Waits before retrying a transient failure (rate limits, server errors). */
const RETRY_BACKOFF_MS = [2000, 4000, 8000];
const TRANSIENT_REASONS = new Set([
  'rateLimitExceeded',
  'userRateLimitExceeded',
  'backendError',
  'internalError',
  // playlistItems.insert answers 409 SERVICE_UNAVAILABLE (status ABORTED) now and then in a sequence of inserts;
  // the same request goes through when sent again.
  'SERVICE_UNAVAILABLE',
]);
/** Google status names that mean "try again": the request conflicted or the backend was briefly unavailable. */
const TRANSIENT_STATUSES = new Set(['ABORTED', 'UNAVAILABLE']);
/** Insert failures that concern one video only: the run moves on to the next track. */
const ITEM_LEVEL_REASONS = new Set([
  'videoNotFound',
  'forbidden',
  'videoAlreadyInPlaylist',
  'videoAlreadyInAnotherSeriesPlaylist',
  'invalidResourceType',
]);

export interface YouTubeTokens {
  /** Throws AuthRequiredError when there is no valid token. */
  accessToken(): string;
  invalidate(): void;
}

interface YouTubeErrorBody {
  error?: { code?: number; message?: string; status?: string; errors?: { reason?: string }[] };
}

interface SearchResponse {
  items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } }[];
}

interface PlaylistItemsResponse {
  nextPageToken?: string;
  items?: {
    id?: string;
    snippet?: { title?: string; videoOwnerChannelTitle?: string; resourceId?: { videoId?: string } };
  }[];
}

export interface OwnPlaylist {
  id: string;
  title: string;
  itemCount: number;
}

/** Writes to YouTube through the Data API v3 (target port adapter). */
export class YouTubeTarget implements TargetPort {
  constructor(
    private readonly tokens: YouTubeTokens,
    private readonly fetchFn: FetchFn,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  async createPlaylist(title: string, privacy: Privacy): Promise<string> {
    const body = await this.request<{ id: string }>('units', 'POST', 'playlists', { part: 'snippet,status' }, {
      snippet: { title, description: 'Copiada desde Spotify con Cambalache.' },
      status: { privacyStatus: privacy },
    });
    return body.id;
  }

  async search(query: string): Promise<VideoCandidate[]> {
    const body = await this.request<SearchResponse>('search', 'GET', 'search', {
      part: 'snippet',
      type: 'video',
      maxResults: String(SEARCH_RESULTS),
      q: query,
    });
    return (body.items ?? []).flatMap((item) =>
      item.id?.videoId
        ? [
            {
              videoId: item.id.videoId,
              title: decodeEntities(item.snippet?.title ?? ''),
              channelTitle: decodeEntities(item.snippet?.channelTitle ?? ''),
            },
          ]
        : [],
    );
  }

  async insert(playlistId: string, videoId: string): Promise<void> {
    await this.request('units', 'POST', 'playlistItems', { part: 'snippet' }, {
      snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } },
    });
  }

  /** Removes one entry from a playlist. Costs 50 units; YouTube answers 204 with no body. */
  async deleteItem(itemId: string): Promise<void> {
    await this.request('units', 'DELETE', 'playlistItems', { id: itemId });
  }

  async listItems(playlistId: string): Promise<{ videos: PlaylistVideo[]; pages: number }> {
    const videos: PlaylistVideo[] = [];
    let pages = 0;
    let pageToken: string | undefined;
    do {
      const params: Record<string, string> = { part: 'snippet', maxResults: '50', playlistId };
      if (pageToken) params.pageToken = pageToken;
      const body = await this.request<PlaylistItemsResponse>('units', 'GET', 'playlistItems', params);
      pages += 1;
      for (const item of body.items ?? []) {
        const id = item.snippet?.resourceId?.videoId;
        if (id) {
          videos.push({
            videoId: id,
            title: decodeEntities(item.snippet?.title ?? ''),
            channelTitle: decodeEntities(item.snippet?.videoOwnerChannelTitle ?? ''),
            ...(item.id ? { itemId: item.id } : {}),
          });
        }
      }
      pageToken = body.nextPageToken;
    } while (pageToken);
    return { videos, pages };
  }

  /** The user's own playlists, to resume into an existing one. Costs 1 unit per page of 50. */
  async listOwnPlaylists(): Promise<{ playlists: OwnPlaylist[]; pages: number }> {
    const playlists: OwnPlaylist[] = [];
    let pages = 0;
    let pageToken: string | undefined;
    do {
      const params: Record<string, string> = { part: 'snippet,contentDetails', mine: 'true', maxResults: '50' };
      if (pageToken) params.pageToken = pageToken;
      const body = await this.request<{
        nextPageToken?: string;
        items?: { id: string; snippet?: { title?: string }; contentDetails?: { itemCount?: number } }[];
      }>('units', 'GET', 'playlists', params);
      pages += 1;
      for (const item of body.items ?? []) {
        playlists.push({
          id: item.id,
          title: decodeEntities(item.snippet?.title ?? ''),
          itemCount: item.contentDetails?.itemCount ?? 0,
        });
      }
      pageToken = body.nextPageToken;
    } while (pageToken);
    return { playlists, pages };
  }

  private async request<T>(
    bucket: QuotaBucket,
    method: 'GET' | 'POST' | 'DELETE',
    resource: string,
    params: Record<string, string>,
    body?: unknown,
  ): Promise<T> {
    const url = `${YOUTUBE_API}/${resource}?${new URLSearchParams(params)}`;
    for (let attempt = 0; ; attempt++) {
      const headers: Record<string, string> = { Authorization: `Bearer ${this.tokens.accessToken()}` };
      if (body) headers['Content-Type'] = 'application/json';
      const response = await this.fetchFn(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
      if (response.ok) return (await response.json().catch(() => ({}))) as T;

      const error = (await response.json().catch(() => ({}))) as YouTubeErrorBody;
      const reason = error.error?.errors?.[0]?.reason ?? `http${response.status}`;
      const backoff = RETRY_BACKOFF_MS[attempt];
      const transient =
        TRANSIENT_REASONS.has(reason) || TRANSIENT_STATUSES.has(error.error?.status ?? '') || response.status >= 500;
      if (transient && backoff !== undefined) {
        await this.sleep(backoff);
        continue;
      }
      if (response.status === 403 && (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded')) {
        throw new QuotaExceededError(bucket);
      }
      if (response.status === 401) {
        this.tokens.invalidate();
        throw new AuthRequiredError('youtube');
      }
      throw new ApiError(response.status, reason, error.error?.message ?? reason, ITEM_LEVEL_REASONS.has(reason));
    }
  }
}

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** YouTube returns titles with HTML entities (&amp;, &#39;). */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) return String.fromCodePoint(parseInt(code.slice(2), 16));
    if (code.startsWith('#')) return String.fromCodePoint(Number(code.slice(1)));
    return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
  });
}
