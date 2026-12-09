/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

/**
 * `npm run preview` serves the build with the same security headers as Vercel,
 * so the CSP can be checked locally. `npm run dev` skips them: Vite's dev server
 * needs inline scripts and a WebSocket that the CSP would block.
 */
function productionHeaders(): Record<string, string> {
  const config = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as VercelConfig;
  const global = config.headers.find((rule) => rule.source === '/(.*)');
  const headers = Object.fromEntries((global?.headers ?? []).map(({ key, value }) => [key, value]));
  // Local preview runs over plain HTTP.
  delete headers['Strict-Transport-Security'];
  if (headers['Content-Security-Policy']) {
    headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace('; upgrade-insecure-requests', '');
  }
  return headers;
}

export default defineConfig({
  plugins: [react()],
  // Spotify rejects "localhost" redirect URIs; 127.0.0.1 is allowed.
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true, headers: productionHeaders() },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
