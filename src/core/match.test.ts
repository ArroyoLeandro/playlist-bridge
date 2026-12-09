import { describe, expect, it } from 'vitest';
import { pickBestMatch } from './match';
import type { Track, VideoCandidate } from './model';

const track: Track = { id: 't1', title: 'Clocks', artists: ['Coldplay'], durationMs: 307000 };

const video = (videoId: string, title: string, channelTitle: string): VideoCandidate => ({
  videoId,
  title,
  channelTitle,
});

describe('pickBestMatch', () => {
  it('prefers an auto-generated "- Topic" channel over a fan upload', () => {
    const best = pickBestMatch(track, [
      video('fan', 'Coldplay - Clocks', 'MusicLover99'),
      video('topic', 'Clocks', 'Coldplay - Topic'),
    ]);
    expect(best?.videoId).toBe('topic');
  });
});

describe('pickBestMatch: official uploads', () => {
  it.each(['Coldplay - Clocks (Official Audio)', 'Coldplay - Clocks [Official Video]'])(
    'prefers a title containing official audio or video: %s',
    (officialTitle) => {
      const best = pickBestMatch(track, [
        video('plain', 'Coldplay - Clocks', 'SomeChannel'),
        video('official', officialTitle, 'SomeChannel'),
      ]);
      expect(best?.videoId).toBe('official');
    },
  );
});

describe('pickBestMatch: unwanted versions', () => {
  it.each([
    'Coldplay - Clocks (Live in Paris)',
    'Coldplay - Clocks (Piano Cover)',
    'Coldplay - Clocks Karaoke',
    'Coldplay - Clocks (Remix)',
    'Coldplay - Clocks (Sped Up)',
  ])('penalizes "%s" when the Spotify title does not ask for it', (unwantedTitle) => {
    const best = pickBestMatch(track, [
      video('unwanted', unwantedTitle, 'Coldplay - Topic'),
      video('studio', 'Coldplay - Clocks', 'SomeChannel'),
    ]);
    expect(best?.videoId).toBe('studio');
  });

  it('does not penalize "live" when the Spotify title contains the same word', () => {
    const liveTrack: Track = { ...track, title: 'Clocks - Live in Buenos Aires' };
    const best = pickBestMatch(liveTrack, [
      video('studio', 'Coldplay - Clocks', 'SomeChannel'),
      video('live', 'Coldplay - Clocks (Live in Buenos Aires)', 'SomeChannel'),
    ]);
    expect(best?.videoId).toBe('live');
  });

  it('does not penalize "remix" when the Spotify title is a remix', () => {
    const remixTrack: Track = { ...track, title: 'Clocks - Remix' };
    const best = pickBestMatch(remixTrack, [
      video('remix', 'Coldplay - Clocks (Remix)', 'Coldplay - Topic'),
      video('studio', 'Coldplay - Clocks', 'SomeChannel'),
    ]);
    expect(best?.videoId).toBe('remix');
  });

  it('matches whole words only, so "Alive" is not treated as "live"', () => {
    const aliveTrack: Track = { id: 't2', title: 'Alive', artists: ['Pearl Jam'], durationMs: 340000 };
    const best = pickBestMatch(aliveTrack, [
      video('fan', 'Pearl Jam - Alive', 'MusicLover99'),
      video('topic', 'Alive', 'Pearl Jam - Topic'),
    ]);
    expect(best?.videoId).toBe('topic');
  });
});

describe('pickBestMatch: confidence', () => {
  it('marks a match as confident when it has the full title, the artist and no unwanted version', () => {
    const best = pickBestMatch(track, [video('topic', 'Clocks', 'Coldplay - Topic')]);
    expect(best?.confidence).toBe('confident');
  });

  it('marks a match "to review" when the artist is missing', () => {
    const best = pickBestMatch(track, [video('other', 'Clocks', 'Random Channel')]);
    expect(best?.confidence).toBe('review');
  });

  it('marks a match "to review" when the only result is an unwanted version', () => {
    const best = pickBestMatch(track, [video('live', 'Coldplay - Clocks (Live)', 'Coldplay')]);
    expect(best).toMatchObject({ videoId: 'live', confidence: 'review' });
  });

  it('returns null when the search found nothing', () => {
    expect(pickBestMatch(track, [])).toBeNull();
  });
});
