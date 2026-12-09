import type {
  PlaylistVideo,
  Privacy,
  SkippedItem,
  SourcePlaylist,
  Track,
  TransferJob,
  VideoCandidate,
} from './model';

/** Minimal synchronous key-value storage (localStorage, sessionStorage or an in-memory fake). */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  keys(): string[];
}


/** Reads playlists from the source platform (Spotify). */
export interface SourcePort {
  listPlaylists(): Promise<SourcePlaylist[]>;
  listTracks(playlistId: string): Promise<{ tracks: Track[]; skipped: SkippedItem[] }>;
}

/**
 * Writes to the target platform (YouTube). Implementations throw QuotaExceededError,
 * AuthRequiredError or ApiError.
 */
export interface TargetPort {
  createPlaylist(title: string, privacy: Privacy): Promise<string>;
  search(query: string): Promise<VideoCandidate[]>;
  insert(playlistId: string, videoId: string): Promise<void>;
  /** All videos in the playlist, plus how many pages (requests) that took. */
  listItems(playlistId: string): Promise<{ videos: PlaylistVideo[]; pages: number }>;
  /** Removes one entry from a playlist, by its playlist item id. */
  deleteItem(itemId: string): Promise<void>;
}

/** Saves transfer progress so a run can resume after a reload or the next day. */
export interface ProgressStore {
  load(sourcePlaylistId: string): TransferJob | null;
  save(job: TransferJob): void;
}

/** Search results kept on this device, keyed by query. */
export interface SearchCache {
  get(query: string): VideoCandidate[] | undefined;
  set(query: string, results: VideoCandidate[]): void;
}
