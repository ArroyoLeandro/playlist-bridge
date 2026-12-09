import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { App } from './ui/App';
import { applyTheme, readTheme } from './ui/theme';
import './ui/styles.css';

applyTheme(readTheme(window.localStorage));

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
