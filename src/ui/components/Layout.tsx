import type { ReactNode } from 'react';
import { REPO_URL } from '../../app/config';
import { navigate, routePath } from '../../app/router';

function InternalLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a
      href={to}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

export { InternalLink };

export function Layout({ children, onDeleteAll }: { children: ReactNode; onDeleteAll: () => void }) {
  return (
    <div className="shell">
      <header className="site-header">
        <InternalLink to={routePath.home}>
          <span className="brand">playlist-bridge</span>
        </InternalLink>
        <nav aria-label="Secciones">
          <InternalLink to={routePath.guide}>Guía de configuración</InternalLink>
          <InternalLink to={routePath.privacy}>Privacidad</InternalLink>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            Código abierto · Ver en GitHub
          </a>
        </nav>
        <button type="button" className="button danger small" onClick={onDeleteAll}>
          Borrar todos mis datos
        </button>
      </header>
      <main id="contenido">{children}</main>
      <footer className="site-footer">
        <p>
          Todo ocurre en tu navegador: esta página habla solo con Spotify y con Google. El código está en{' '}
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          .
        </p>
      </footer>
    </div>
  );
}
