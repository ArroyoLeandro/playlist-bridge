import { ApiError, AuthRequiredError } from '../core/errors';

/** Turns a failure into a sentence that says what happened and what to do. */
export function describeError(error: unknown): string {
  if (error instanceof AuthRequiredError) {
    return error.platform === 'spotify'
      ? 'La sesión de Spotify venció. Conectá Spotify otra vez.'
      : 'La sesión de YouTube venció (dura una hora). Conectá YouTube otra vez.';
  }
  if (error instanceof ApiError) {
    switch (error.reason) {
      case 'playlistNotReadable':
        return 'Spotify no deja leer esta playlist. Una app en modo de desarrollo solo puede leer las playlists que creaste vos. Para copiar una ajena, creá una playlist propia en Spotify, agregale esas canciones y elegila acá.';
      case 'playlistOwnedBySpotify':
        return 'Spotify no entrega las canciones de esta playlist. Las playlists hechas por Spotify (editoriales o generadas, como Descubrimiento semanal) no están disponibles para apps en modo de desarrollo. Copiá sus canciones a una playlist propia y elegila acá.';
      case 'userNotRegistered':
        return 'Tu cuenta de Spotify no está registrada en tu app. En developer.spotify.com abrí la app, entrá en User Management y agregá el correo de tu cuenta de Spotify.';
      case 'spotifyForbidden':
        return 'Spotify rechazó el acceso. Revisá que la cuenta dueña de la app tenga Premium y que tu cuenta esté en User Management de la app.';
      case 'spotifyQuotaExceeded':
        return 'Tu cuenta de desarrollador de Spotify llegó a su límite de uso. Volvé a intentarlo en unas horas.';
      case 'accessNotConfigured':
        return 'La YouTube Data API v3 no está habilitada en tu proyecto de Google. Habilitala (paso 2 de la guía) y volvé a intentarlo.';
      case 'playlistNotFound':
        return 'La playlist de YouTube de esta copia ya no existe. Tocá «Olvidar» en esta copia y empezá de nuevo.';
      case 'playlistItemsNotAccessible':
      case 'playlistForbidden':
        return 'YouTube no deja modificar esa playlist con esta cuenta. Conectá YouTube con la cuenta dueña de la playlist.';
      case 'playlistContainsMaximumNumberOfVideos':
        return 'La playlist de YouTube llegó al máximo de videos que permite YouTube.';
      case 'maxPlaylistExceeded':
        return 'Tu canal de YouTube llegó al máximo de playlists. Borrá alguna y volvé a intentarlo.';
      // YouTube's own reasons for a backend failure; the adapter already retried them before giving up.
      case 'SERVICE_UNAVAILABLE':
      case 'backendError':
      case 'internalError':
        return 'YouTube rechazó el mismo pedido cuatro veces seguidas por una falla suya. El progreso quedó guardado: esperá unos minutos y tocá «Continuar donde quedó».';
      case 'youtubeSignupRequired':
        return 'Tu cuenta de Google no tiene un canal de YouTube. Creá uno en youtube.com y volvé a intentarlo.';
      default:
        return `La API respondió con un error (${error.status}, ${error.reason}). Volvé a intentarlo; si se repite, revisá la configuración en la guía.`;
    }
  }
  if (error instanceof TypeError) {
    return 'No hubo respuesta del servidor. Revisá tu conexión a internet y volvé a intentarlo.';
  }
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'El navegador no tiene más espacio para guardar el progreso. Tocá «Olvidar» en copias terminadas y volvé a intentarlo.';
  }
  return 'Ocurrió un error inesperado. Recargá la página y volvé a intentarlo; el progreso está guardado.';
}
