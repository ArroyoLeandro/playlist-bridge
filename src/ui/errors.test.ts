import { describe, expect, it } from 'vitest';
import { ApiError, AuthRequiredError } from '../core/errors';
import { describeError } from './errors';

describe('describeError', () => {
  it('explains a network failure in Spanish instead of showing "Failed to fetch"', () => {
    expect(describeError(new TypeError('Failed to fetch'))).toBe(
      'No hubo respuesta del servidor. Revisá tu conexión a internet y volvé a intentarlo.',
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
    expect(describeError(new ApiError(403, 'playlistNotReadable', ''))).toContain('creaste vos');
  });

  it('asks to reconnect when a session expired', () => {
    expect(describeError(new AuthRequiredError('youtube'))).toContain('Conectá YouTube otra vez');
  });

  it('says the progress is kept when YouTube is unstable, instead of pointing at the setup', () => {
    const message = describeError(new ApiError(409, 'SERVICE_UNAVAILABLE', 'The operation was aborted.'));
    expect(message).toBe(
      'YouTube rechazó el mismo pedido cuatro veces seguidas por una falla suya. El progreso quedó guardado: esperá unos minutos y tocá «Continuar donde quedó».',
    );
    expect(describeError(new ApiError(503, 'backendError', 'Backend Error'))).toBe(message);
  });

  it('uses voseo in the generic API message', () => {
    expect(describeError(new ApiError(400, 'invalidValue', 'Invalid value'))).toBe(
      'La API respondió con un error (400, invalidValue). Volvé a intentarlo; si se repite, revisá la configuración en la guía.',
    );
  });
});
