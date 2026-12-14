/**
 * Browser entry point: mounts the React app into the `#root` element of app/index.html.
 * StrictMode runs extra development-only checks (for example, rendering components twice
 * to surface side effects); it has no effect in production builds.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './index.css';

/* `#root` is defined in app/index.html, so it always exists. */
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
