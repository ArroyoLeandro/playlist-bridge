import { useCallback, useState } from 'react';
import { deleteAllData } from '../adapters/storage/browserStores';
import { navigate, routePath, useRoute } from '../app/router';
import { ConfirmDialog } from './components/ConfirmDialog';
import { InternalLink, Layout } from './components/Layout';
import { CallbackPage } from './pages/CallbackPage';
import { GuidePage } from './pages/GuidePage';
import { TransferPage } from './pages/TransferPage';
import { LandingPage } from './pages/LandingPage';
import { PrivacyPage } from './pages/PrivacyPage';

export function App() {
  const route = useRoute();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const onDeleteAll = useCallback(() => setConfirmingDelete(true), []);
  const deleteAll = () => {
    deleteAllData(window.localStorage, window.sessionStorage);
    navigate(routePath.home, true);
    window.location.reload();
  };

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
      <ConfirmDialog
        open={confirmingDelete}
        title="¿Borrar todos tus datos?"
        confirmLabel="Borrar todo"
        onConfirm={deleteAll}
        onCancel={() => setConfirmingDelete(false)}
      >
        <p>Se borra todo lo que esta página guardó en este navegador:</p>
        <ul>
          <li>tus Client IDs de Spotify y de Google,</li>
          <li>el progreso de las copias y las búsquedas guardadas,</li>
          <li>las sesiones abiertas de Spotify y de YouTube.</li>
        </ul>
        <p>Las playlists que ya están en YouTube no se tocan.</p>
      </ConfirmDialog>
    </Layout>
  );
}
