import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The Vite app lives in app/. Episode data lives in episodes/ at the repo root.
export default defineConfig({
  root: 'app',
  // GitHub Pages serves the site from /<repo>/; set BASE_PATH in the deploy workflow.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  server: { fs: { allow: ['..'] } },
  build: { outDir: '../dist', emptyOutDir: true },
  test: {
    root: '.',
    include: ['app/src/**/*.test.{ts,tsx}', 'tools/**/*.test.ts'],
  },
});
