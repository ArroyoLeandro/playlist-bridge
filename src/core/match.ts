import type { Match, Track, VideoCandidate } from './model';

const TOPIC_BONUS = 3;
const OFFICIAL_BONUS = 2;
const TITLE_WEIGHT = 2;
const ARTIST_BONUS = 2;
const UNWANTED_PENALTY = 5;
/** Share of the Spotify title words a candidate title must contain to count as a title match. */
const TITLE_MATCH_THRESHOLD = 0.8;

const OFFICIAL_PATTERN = /\bofficial (music )?(audio|video)\b/;
const UNWANTED_VERSIONS = ['live', 'cover', 'karaoke', 'remix', 'sped up'];

/** Lowercases, strips accents and turns punctuation into single spaces. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function containsPhrase(normalizedText: string, phrase: string): boolean {
  return ` ${normalizedText} `.includes(` ${phrase} `);
}

function titleCoverage(trackTitle: string, candidateTitle: string): number {
  const words = normalize(trackTitle).split(' ').filter(Boolean);
  if (words.length === 0) return 0;
  const found = words.filter((word) => containsPhrase(candidateTitle, word)).length;
  return found / words.length;
}

interface Evaluation {
  score: number;
  confident: boolean;
}

function evaluate(track: Track, candidate: VideoCandidate): Evaluation {
  const title = normalize(candidate.title);
  const channel = normalize(candidate.channelTitle);
  const trackTitle = normalize(track.title);

  const isTopic = /-\s*topic$/i.test(candidate.channelTitle.trim());
  const isOfficial = OFFICIAL_PATTERN.test(title);
  const coverage = titleCoverage(track.title, title);
  const mainArtist = normalize(track.artists[0] ?? '');
  const hasArtist =
    mainArtist !== '' && (containsPhrase(title, mainArtist) || containsPhrase(channel, mainArtist));
  const unwanted = UNWANTED_VERSIONS.filter(
    (word) => containsPhrase(title, word) && !containsPhrase(trackTitle, word),
  );

  let score = coverage * TITLE_WEIGHT;
  if (isTopic) score += TOPIC_BONUS;
  if (isOfficial) score += OFFICIAL_BONUS;
  if (hasArtist) score += ARTIST_BONUS;
  score -= unwanted.length * UNWANTED_PENALTY;

  const confident = coverage >= TITLE_MATCH_THRESHOLD && hasArtist && unwanted.length === 0;
  return { score, confident };
}

/**
 * Picks the candidate that most likely is the same recording as the track.
 * Returns null when there are no candidates (the track counts as not found).
 */
export function pickBestMatch(track: Track, candidates: VideoCandidate[]): Match | null {
  let best: Match | null = null;
  for (const candidate of candidates) {
    const { score, confident } = evaluate(track, candidate);
    if (!best || score > best.score) {
      best = {
        videoId: candidate.videoId,
        title: candidate.title,
        channelTitle: candidate.channelTitle,
        score,
        confidence: confident ? 'confident' : 'review',
      };
    }
  }
  return best;
}
