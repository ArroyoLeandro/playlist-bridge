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

export type MatchConfidence = 'confident' | 'review';

export interface Match {
  videoId: string;
  title: string;
  channelTitle: string;
  score: number;
  confidence: MatchConfidence;
}
