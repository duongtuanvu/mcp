import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// After a new deploy, an already-open tab may ask for a lazy chunk that no longer exists.
// Reload once to pick up the new build instead of leaving the child on a blank screen.
window.addEventListener('vite:preloadError', () => {
  try {
    if (window.sessionStorage.getItem('mm-chunk-reload') === '1') return;
    window.sessionStorage.setItem('mm-chunk-reload', '1');
  } catch {
    /* storage unavailable: still reload once per event */
  }
  window.location.reload();
});

// Installable + offline: cache the shell, AI models and question banks (see public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* the game works without it; only offline support is lost */
    });
  });
}
