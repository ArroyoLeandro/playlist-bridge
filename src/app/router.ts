import { useEffect, useState } from 'react';

export type Route = 'home' | 'copy' | 'guide' | 'privacy' | 'callback' | 'notFound';

const PATHS: Record<string, Route> = {
  '/': 'home',
  '/copiar': 'copy',
  '/guia': 'guide',
  '/privacidad': 'privacy',
  '/callback': 'callback',
};

export const routePath: Record<Exclude<Route, 'notFound'>, string> = {
  home: '/',
  copy: '/copiar',
  guide: '/guia',
  privacy: '/privacidad',
  callback: '/callback',
};

export function navigate(path: string, replace = false): void {
  if (replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  if (!replace) window.scrollTo(0, 0);
}

export function useRoute(): Route {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onChange = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onChange);
    return () => window.removeEventListener('popstate', onChange);
  }, []);
  return PATHS[path.replace(/\/+$/, '') || '/'] ?? 'notFound';
}
