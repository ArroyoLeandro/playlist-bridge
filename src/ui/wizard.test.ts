import { describe, expect, it } from 'vitest';
import { firstStep, reachableSteps } from './wizard';

describe('copy wizard steps', () => {
  it('opens on credentials until both Client IDs are saved', () => {
    const state = { credentialsSaved: false, spotifyConnected: false, hasJob: false };
    expect(firstStep(state)).toBe(1);
    expect(reachableSteps(state)).toEqual([1]);
  });

  it('opens on the connections step until Spotify is connected', () => {
    const state = { credentialsSaved: true, spotifyConnected: false, hasJob: false };
    expect(firstStep(state)).toBe(2);
    expect(reachableSteps(state)).toEqual([1, 2]);
  });

  it('opens on the playlist step once Spotify is connected, and reaches the copy step only with a playlist', () => {
    const state = { credentialsSaved: true, spotifyConnected: true, hasJob: false };
    expect(firstStep(state)).toBe(3);
    expect(reachableSteps(state)).toEqual([1, 2, 3]);
    expect(reachableSteps({ ...state, hasJob: true })).toEqual([1, 2, 3, 4]);
  });
});
