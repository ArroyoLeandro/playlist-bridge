/** A track read from the source platform (Spotify). */
export interface Track {
  id: string;
  title: string;
  artists: string[];
  durationMs: number;
}

/** A video returned by the target platform's search (YouTube). */
export interface VideoCandidate {
  videoId: string;
  title: string;
  channelTitle: string;
}

/** 'confirmed': the user approved the video or pasted it, so the report no longer lists it. */
export type MatchConfidence = 'confident' | 'review' | 'confirmed';

export interface Match {
  videoId: string;
  title: string;
  channelTitle: string;
  score: number;
  confidence: MatchConfidence;
}

export type Privacy = 'private' | 'unlisted' | 'public';

export interface SourcePlaylist {
  id: string;
  name: string;
  trackCount: number;
  coverUrl: string | null;
  ownerName: string;
  /** False when the platform will only return metadata (for example, playlists owned by others). */
  ownedByUser: boolean;
}

/** An entry of the source playlist that cannot be copied (local file, podcast episode, unavailable). */
export interface SkippedItem {
  title: string;
  reason: 'local' | 'episode' | 'unavailable';
}

/** A video already present in the target playlist. */
export interface PlaylistVideo extends VideoCandidate {
  /** The playlist item's own id, which removing it from the playlist requires. */
  itemId?: string;
}

export type TrackStatus = 'pending' | 'matched' | 'inserted' | 'notFound' | 'failed';

export interface TrackProgress {
  track: Track;
  status: TrackStatus;
  match?: Match;
  error?: string;
}

/** Everything needed to resume copying one source playlist. */
export interface TransferJob {
  sourcePlaylistId: string;
  sourcePlaylistName: string;
  targetTitle: string;
  privacy: Privacy;
  targetPlaylistId?: string;
  tracks: TrackProgress[];
  skipped: SkippedItem[];
}
