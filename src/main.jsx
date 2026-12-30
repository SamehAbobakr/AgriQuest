import React from 'react'; import { createRoot } from 'react-dom/client'; import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext'; import App from './App'; import './styles.css';
import { recoverChunkError } from './lib/lazyRetry';
// Vite emits this when a dynamic import's chunk fails to preload (for example an old hashed chunk
// that is gone after a deploy). Reload once to fetch the new index.html and its current chunks.
window.addEventListener('vite:preloadError', (event) => {
  if (recoverChunkError()) event.preventDefault();
});
// Remove the cache-busting marker added by lazyRetry after a chunk reload (keep real query params).
try {
  const u = new URL(window.location.href);
  if (u.searchParams.has('_r')) {
    u.searchParams.delete('_r');
    window.history.replaceState(window.history.state, '', `${u.pathname}${u.search}${u.hash}`);
  }
} catch { /* ignore */ }
createRoot(document.getElementById('root')).render(<React.StrictMode><BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter></React.StrictMode>);
