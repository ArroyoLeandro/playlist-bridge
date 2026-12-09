import { useState, type ReactNode } from 'react';
import { REPO_URL } from '../../app/config';
import { navigate, routePath } from '../../app/router';
import { applyTheme, readTheme, saveTheme, type Theme } from '../theme';

function InternalLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={to}
      className={className}
      aria-current={window.location.pathname === to ? 'page' : undefined}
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

function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>(() => readTheme(window.localStorage));
  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    saveTheme(window.localStorage, next);
  };
  return (
    <button type="button" role="switch" aria-checked={theme === 'dark'} aria-label="Tema oscuro" className="theme-switch" onClick={toggle}>
      <span className="theme-knob" aria-hidden="true">
        {theme === 'dark' ? (
          <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
            <path d="M12.1 22c-5.5 0-10-4.5-10-10 0-4.6 3.1-8.6 7.6-9.7.4-.1.8.1 1 .4.2.3.2.8 0 1.1-.6 1-1 2.2-1 3.4 0 3.9 3.1 7 7 7 1.2 0 2.4-.3 3.4-1 .3-.2.8-.2 1.1 0 .3.2.5.6.4 1C20.6 18.9 16.7 22 12.1 22z" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
            <circle cx="12" cy="12" r="5" />
            <path d="M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        )}
      </span>
    </button>
  );
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.4 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.6.2 2.9.1 3.2.8.8 1.3 1.9 1.3 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3" />
    </svg>
  );
}

export function Layout({ children, onDeleteAll }: { children: ReactNode; onDeleteAll: () => void }) {
  return (
    <>
      <header className="nav">
        <div className="nav-inner">
          <InternalLink to={routePath.home} className="nav-title">
            <img src="/favicon.svg" alt="" width="24" height="24" />
            <span>playlist-bridge</span>
          </InternalLink>
          <nav className="nav-links" aria-label="Secciones">
            <InternalLink to={routePath.copy}>Pasar a YouTube</InternalLink>
            <InternalLink to={routePath.guide}>Guía</InternalLink>
            <InternalLink to={routePath.privacy}>Privacidad</InternalLink>
          </nav>
          <div className="nav-tools">
            <ThemeSwitch />
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-github"
              aria-label="Código abierto · Ver en GitHub"
              title="Código abierto · Ver en GitHub"
            >
              <GitHubIcon />
            </a>
          </div>
        </div>
      </header>
      <main id="contenido" className="main">
        {children}
      </main>
      <footer className="footer">
        <div className="footer-inner">
          <p>
            Todo ocurre en tu navegador: esta página habla solo con Spotify y con Google. Código abierto en{' '}
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>{' '}
            con licencia MIT.
          </p>
          <button type="button" className="button danger small" onClick={onDeleteAll}>
            Borrar todos mis datos
          </button>
        </div>
      </footer>
    </>
  );
}
