import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

function App() {
  return <h1>playlist-bridge</h1>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
