import { ApiError, QuotaExceededError } from '../core/errors';
import type { PlaylistVideo, Privacy, VideoCandidate } from '../core/model';
import type { TargetPort } from '../core/ports';

/**
 * In-memory YouTube. `catalog` maps a search query to its results.
 * `searchBudget` / `insertBudget` simulate the server-side quota: once spent,
 * calls throw QuotaExceededError, like a 403 quotaExceeded.
 */
export class FakeYouTube implements TargetPort {
  readonly playlists = new Map<string, { title: string; privacy: Privacy; videos: PlaylistVideo[] }>();
  readonly searches: string[] = [];
  readonly inserts: { playlistId: string; videoId: string }[] = [];
  readonly deletes: string[] = [];
  private items = 0;
  readonly unavailableVideos = new Set<string>();
  createdPlaylists = 0;
  searchBudget = Infinity;
  insertBudget = Infinity;

  constructor(private readonly catalog: Record<string, VideoCandidate[]>) {}

  async createPlaylist(title: string, privacy: Privacy): Promise<string> {
    this.createdPlaylists += 1;
    const id = `PL${this.createdPlaylists}`;
    this.playlists.set(id, { title, privacy, videos: [] });
    return id;
  }

  async search(query: string): Promise<VideoCandidate[]> {
    if (this.searchBudget <= 0) throw new QuotaExceededError('search');
    this.searchBudget -= 1;
    this.searches.push(query);
    return this.catalog[query] ?? [];
  }

  async insert(playlistId: string, videoId: string): Promise<void> {
    if (this.insertBudget <= 0) throw new QuotaExceededError('units');
    if (this.unavailableVideos.has(videoId)) throw new ApiError(404, 'videoNotFound', 'Video not found', true);
    this.insertBudget -= 1;
    const playlist = this.playlists.get(playlistId);
    if (!playlist) throw new ApiError(404, 'playlistNotFound', 'Playlist not found');
    const video = Object.values(this.catalog)
      .flat()
      .find((candidate) => candidate.videoId === videoId);
    this.items += 1;
    playlist.videos.push({ ...(video ?? { videoId, title: videoId, channelTitle: '' }), itemId: `item${this.items}` });
    this.inserts.push({ playlistId, videoId });
  }

  async listItems(playlistId: string): Promise<{ videos: PlaylistVideo[]; pages: number }> {
    const videos = this.playlists.get(playlistId)?.videos ?? [];
    return { videos: [...videos], pages: Math.max(1, Math.ceil(videos.length / 50)) };
  }

  async deleteItem(itemId: string): Promise<void> {
    for (const playlist of this.playlists.values()) {
      const index = playlist.videos.findIndex((video) => video.itemId === itemId);
      if (index >= 0) {
        playlist.videos.splice(index, 1);
        this.deletes.push(itemId);
        return;
      }
    }
    throw new ApiError(404, 'playlistItemNotFound', 'Playlist item not found', true);
  }

  videoIdsIn(playlistId: string): string[] {
    return (this.playlists.get(playlistId)?.videos ?? []).map((video) => video.videoId);
  }
}
