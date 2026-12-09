import { ApiError, AuthRequiredError } from '../core/errors';

/** Turns a failure into a sentence that says what happened and what to do. */
export function describeError(error: unknown): string {
  if (error instanceof AuthRequiredError) {
    return error.platform === 'spotify'
      ? 'La sesión de Spotify venció. Conecta Spotify otra vez.'
      : 'La sesión de YouTube venció (dura una hora). Conecta YouTube otra vez.';
  }
  if (error instanceof ApiError) {
    switch (error.reason) {
      case 'playlistNotReadable':
        return 'Spotify no deja leer esta playlist. Una app en modo de desarrollo solo puede leer las playlists que creaste tú. Para copiar una ajena, crea una playlist propia en Spotify, agrégale esas canciones y elígela aquí.';
      case 'playlistOwnedBySpotify':
        return 'Spotify no entrega las canciones de esta playlist. Las playlists hechas por Spotify (editoriales o generadas, como Descubrimiento semanal) no están disponibles para apps en modo de desarrollo. Copia sus canciones a una playlist propia y elígela aquí.';
      case 'userNotRegistered':
        return 'Tu cuenta de Spotify no está registrada en tu app. En developer.spotify.com abre la app, entra en User Management y agrega el correo de tu cuenta de Spotify.';
      case 'spotifyForbidden':
        return 'Spotify rechazó el acceso. Revisa que la cuenta dueña de la app tenga Premium y que tu cuenta esté en User Management de la app.';
      case 'spotifyQuotaExceeded':
        return 'Tu cuenta de desarrollador de Spotify llegó a su límite de uso. Vuelve a intentarlo en unas horas.';
      case 'accessNotConfigured':
        return 'La YouTube Data API v3 no está habilitada en tu proyecto de Google. Habilítala (paso 2 de la guía) y vuelve a intentarlo.';
      case 'playlistNotFound':
        return 'La playlist de YouTube de esta copia ya no existe. Pulsa «Olvidar» en esta copia y empieza de nuevo.';
      case 'playlistItemsNotAccessible':
      case 'playlistForbidden':
        return 'YouTube no deja modificar esa playlist con esta cuenta. Conecta YouTube con la cuenta dueña de la playlist.';
      case 'playlistContainsMaximumNumberOfVideos':
        return 'La playlist de YouTube llegó al máximo de videos que permite YouTube.';
      case 'maxPlaylistExceeded':
        return 'Tu canal de YouTube llegó al máximo de playlists. Borra alguna y vuelve a intentarlo.';
      case 'youtubeSignupRequired':
        return 'Tu cuenta de Google no tiene un canal de YouTube. Crea uno en youtube.com y vuelve a intentarlo.';
      default:
        return `La API respondió con un error (${error.status}, ${error.reason}). Vuelve a intentarlo; si se repite, revisa la configuración en la guía.`;
    }
  }
  if (error instanceof TypeError) {
    return 'No hubo respuesta del servidor. Revisa tu conexión a internet y vuelve a intentarlo.';
  }
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'El navegador no tiene más espacio para guardar el progreso. Pulsa «Olvidar» en copias terminadas y vuelve a intentarlo.';
  }
  return 'Ocurrió un error inesperado. Recarga la página y vuelve a intentarlo; el progreso está guardado.';
}
