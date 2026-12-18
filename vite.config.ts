/**
 * Vite (dev server and build) and Vitest (tests) config, shared in one file.
 * Run `npm run dev` for the dev server, `npm run build` to build into dist/, `npm test` for
 * the tests.
 */
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * The app's source lives in `app/`; episode data lives in `episodes/` at the repo root.
 */
export default defineConfig({
  /** The app's folder: Vite looks for `index.html` here. */
  root: 'app',
  /** GitHub Pages serves the site from `/<repo>/`; the deploy workflow sets `BASE_PATH`. */
  base: process.env.BASE_PATH ?? '/',
  /** Where Vite keeps prepared dependencies. The end-to-end tests' server sets its own place. */
  cacheDir: process.env.VITE_CACHE_DIR,
  /** React support: JSX and fast refresh in the dev server. */
  plugins: [react()],
  /** Let the dev server read files outside `app/`, so it can load `episodes/`. */
  server: { fs: { allow: ['..'] } },
  /** Build into `dist/` at the repo root, clearing it first. */
  build: { outDir: '../dist', emptyOutDir: true },
  /** Vitest: run from the repo root and pick up tests from both the app and the tools. */
  test: {
    root: '.',
    include: ['app/src/**/*.test.{ts,tsx}', 'tools/**/*.test.ts'],
    /** Turns off Motion's animations, which the simulated browser can't run (see the file). */
    setupFiles: ['app/src/test/setup.ts'],
  },
});
