import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * Vite and Vitest config. The app lives in `app/`; episode data lives in `episodes/` at
 * the repo root, which is why the dev server may read one level up.
 */
export default defineConfig({
  root: 'app',
  /** GitHub Pages serves the site from `/<repo>/`; the deploy workflow sets `BASE_PATH`. */
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  server: { fs: { allow: ['..'] } },
  build: { outDir: '../dist', emptyOutDir: true },
  test: {
    root: '.',
    include: ['app/src/**/*.test.{ts,tsx}', 'tools/**/*.test.ts'],
  },
});
