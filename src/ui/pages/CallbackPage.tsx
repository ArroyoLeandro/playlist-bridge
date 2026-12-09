import { useEffect, useRef, useState } from 'react';
import { isValidSpotifyClientId } from '../../adapters/storage/browserStores';
import { createServices, credentialsStore } from '../../app/services';
import { navigate, routePath } from '../../app/router';
import { InternalLink } from '../components/Layout';

const MESSAGES: Record<string, string> = {
  access_denied: 'Cancelaste el permiso en Spotify. Podés volver a conectar cuando quieras.',
  state_mismatch: 'La respuesta de Spotify no corresponde a este navegador. Volvé a tocar «Conectar Spotify».',
  invalid_client: 'Spotify no reconoce el Client ID. Revisá que lo hayas copiado completo.',
  invalid_grant:
    'Spotify rechazó el código. Revisá que la Redirect URI de tu app sea exactamente la que muestra la guía y volvé a conectar.',
};

/** Spotify redirects here after the user grants access. */
export function CallbackPage() {
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const credentials = credentialsStore().load();
    if (!isValidSpotifyClientId(credentials.spotifyClientId)) {
      setError('No hay un Client ID de Spotify guardado en este navegador.');
      return;
    }
    createServices(credentials)
      .spotifyAuth.completeLogin(new URL(window.location.href))
      .then(() => navigate(routePath.copy, true))
      .catch((e: unknown) => {
        const code = e instanceof Error ? e.message : '';
        setError(MESSAGES[code] ?? `Spotify no completó la conexión (${code}).`);
      });
  }, []);

  return (
    <section className="page">
      <h1>Conectando con Spotify…</h1>
      {error && (
        <>
          <p className="error" role="alert">
            {error}
          </p>
          <InternalLink to={routePath.copy}>Volver a la copia</InternalLink>
        </>
      )}
    </section>
  );
}
