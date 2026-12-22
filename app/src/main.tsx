/**
 * Browser entry point: mounts the React app into the `#root` element of app/index.html.
 * StrictMode runs extra development-only checks (for example, rendering components twice
 * to surface side effects); it has no effect in production builds.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App.tsx';
/*
 * Fonts, bundled with the site (no requests to a font service): Special Elite for typed
 * documents and labels (Apache 2.0), Kalam for handwriting on notes and photos (OFL 1.1),
 * and VT323 for the home page's computer screen (OFL 1.1).
 */
import '@fontsource/special-elite/latin-400.css';
import '@fontsource/kalam/latin-400.css';
import '@fontsource/kalam/latin-700.css';
import '@fontsource/vt323/latin-400.css';
import './index.css';

/* `#root` is defined in app/index.html, so it always exists. */
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The site may be served from a sub-path (e.g. /redstring/ on GitHub Pages). */}
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
