import { describe, expect, it } from 'vitest';
import { ApiError, AuthRequiredError } from '../core/errors';
import { describeError } from './errors';

describe('describeError', () => {
  it('explains a network failure in Spanish instead of showing "Failed to fetch"', () => {
    expect(describeError(new TypeError('Failed to fetch'))).toBe(
      'No hubo respuesta del servidor. Revisa tu conexión a internet y vuelve a intentarlo.',
    );
  });

  it('never shows a raw English message from an unexpected error', () => {
    expect(describeError(new Error('YouTube quota exceeded (units)'))).not.toContain('quota');
  });

  it('tells the user to enable the YouTube API when the project lacks it', () => {
    expect(describeError(new ApiError(403, 'accessNotConfigured', 'Access Not Configured'))).toContain(
      'YouTube Data API v3 no está habilitada',
    );
  });

  it('distinguishes a refused account from a refused playlist on Spotify', () => {
    expect(describeError(new ApiError(403, 'spotifyForbidden', ''))).toContain('Premium');
    expect(describeError(new ApiError(403, 'playlistNotReadable', ''))).toContain('creaste tú');
  });

  it('asks to reconnect when a session expired', () => {
    expect(describeError(new AuthRequiredError('youtube'))).toContain('Conecta YouTube otra vez');
  });
});
