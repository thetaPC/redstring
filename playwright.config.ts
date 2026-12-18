/**
 * Playwright config: tests that drive the real app in real browsers.
 *
 *   npm run test:e2e                          all three browsers
 *   npm run test:e2e -- --project=webkit      one browser
 *   npm run test:e2e -- --ui                  pick tests and watch them run
 *
 * The unit tests (Vitest) run in a simulated browser, which has no layout, no Tab key and no
 * real focus. These cover what that leaves out: moving around with the keyboard, clicks at
 * a place on the cork, the camera, and the differences between browsers.
 */
import { defineConfig } from '@playwright/test';

/** The tests' own dev server, on a port of its own so it never gets in the way of `npm run dev`. */
const PORT = 5190;

/** True on GitHub Actions. */
const onCi = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'tests/e2e',
  /** Test files end in `.e2e.ts`. Playwright's own default, `.spec.ts`, isn't picked up. */
  testMatch: '**/*.e2e.ts',
  /** Screenshots and traces of failed tests (git-ignored; cleared at the start of every run). */
  outputDir: 'tests/e2e/results',
  /** The HTML report is git-ignored too. CI uploads it after every run. */
  reporter: [
    [onCi ? 'github' : 'list'],
    ['html', { outputFolder: 'tests/e2e/report', open: 'on-failure' }],
  ],
  fullyParallel: true,
  /** A `test.only` left in by mistake would quietly skip every other test. */
  forbidOnly: onCi,
  /** One retry on CI, which records a trace. A test that passes on retry is reported as flaky. */
  retries: onCi ? 1 : 0,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    trace: onCi ? 'on-first-retry' : 'retain-on-failure',
    screenshot: 'only-on-failure',
    /** No animations, so tests are quick and steady. A test about an animation turns them on. */
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    /** The engine behind Safari. */
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    /** The dev server, not the built site: the timeline's ticks exist only there. */
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    /** Its own cache too, so it can't replace files a running `npm run dev` is using (path from `app/`). */
    env: { VITE_CACHE_DIR: '../node_modules/.vite-e2e' },
  },
});
