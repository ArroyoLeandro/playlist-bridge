import { useCallback } from 'react';
import { deleteAllData } from '../adapters/storage/browserStores';
import { navigate, routePath, useRoute } from '../app/router';
import { InternalLink, Layout } from './components/Layout';
import { CallbackPage } from './pages/CallbackPage';
import { GuidePage } from './pages/GuidePage';
import { TransferPage } from './pages/TransferPage';
import { LandingPage } from './pages/LandingPage';
import { PrivacyPage } from './pages/PrivacyPage';

export function App() {
  const route = useRoute();
  const onDeleteAll = useCallback(() => {
    const ok = window.confirm(
      'Se borrarán tus Client IDs, el progreso de las copias, las búsquedas guardadas y las sesiones de este navegador. Las playlists de YouTube no se tocan. ¿Continuar?',
    );
    if (!ok) return;
    deleteAllData(window.localStorage, window.sessionStorage);
    navigate(routePath.home, true);
    window.location.reload();
  }, []);

  return (
    <Layout onDeleteAll={onDeleteAll}>
      {route === 'home' && <LandingPage />}
      {route === 'copy' && <TransferPage />}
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
