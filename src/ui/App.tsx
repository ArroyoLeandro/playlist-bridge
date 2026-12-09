import { useCallback } from 'react';
import { deleteAllData } from '../adapters/storage/browserStores';
import { loadGis } from '../adapters/youtube/auth';
import { navigate, routePath, useRoute } from '../app/router';
import { InternalLink, Layout } from './components/Layout';
import { CallbackPage } from './pages/CallbackPage';
import { GuidePage } from './pages/GuidePage';
import { HomePage } from './pages/HomePage';
import { PrivacyPage } from './pages/PrivacyPage';

function revokeYouTubeToken(): void {
  try {
    const raw = window.sessionStorage.getItem('pb.youtube.token');
    const token = raw ? (JSON.parse(raw) as { accessToken?: string }).accessToken : undefined;
    // Only revoke when Google's script is already loaded; never load it just for this.
    if (token && window.google?.accounts?.oauth2) void loadGis().then((oauth2) => oauth2.revoke(token));
  } catch {
    // Nothing to revoke.
  }
}

export function App() {
  const route = useRoute();
  const onDeleteAll = useCallback(() => {
    const ok = window.confirm(
      'Se borrarán tus Client IDs, el progreso de las copias, las búsquedas guardadas y las sesiones de este navegador. Las playlists de YouTube no se tocan. ¿Continuar?',
    );
    if (!ok) return;
    revokeYouTubeToken();
    deleteAllData(window.localStorage, window.sessionStorage);
    navigate(routePath.home, true);
    window.location.reload();
  }, []);

  return (
    <Layout onDeleteAll={onDeleteAll}>
      {route === 'home' && <HomePage />}
      {route === 'guide' && <GuidePage />}
      {route === 'privacy' && <PrivacyPage onDeleteAll={onDeleteAll} />}
      {route === 'callback' && <CallbackPage />}
      {route === 'notFound' && (
        <section className="page">
          <h1>Esta página no existe</h1>
          <InternalLink to={routePath.home}>Ir al inicio</InternalLink>
        </section>
      )}
    </Layout>
  );
}
