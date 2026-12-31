/**
 * The episode page on a phone-sized touch screen: a one-line header, Settings with the full
 * title and no keyboard hints, a board that starts zoomed in at its top left, strings
 * without numbers, a two-row timeline, and a lightbox in one column. Held sideways: the
 * header and timeline in a column beside a board the screen's full height.
 */
import type { Page } from '@playwright/test';
import { boxOf, card, expect, openEpisode, test, visibleFlags } from './fixtures.ts';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

/**
 * Taps a string the way a finger would: the given one, or else the first with part of it on
 * screen. It taps the point nearest the string's middle that's on screen (not under the
 * header or the timeline).
 *
 * @param page The browser page.
 * @param which The string's place among the strings, to tap the same one again.
 * @returns The string's place among the strings.
 */
async function tapAString(page: Page, which?: number): Promise<number> {
  const found = await page.evaluate((wanted) => {
    const paths = [...document.querySelectorAll<SVGPathElement>('[data-testid="string-hit"]')];
    const inView = (point: DOMPoint) =>
      point.x > 0 &&
      point.y > 80 &&
      point.x < window.innerWidth &&
      point.y < window.innerHeight - 80;
    /* Points along the string, from its middle outward. */
    const onScreen = (path: SVGPathElement) => {
      const length = path.getTotalLength();
      const steps = [0, 0.05, -0.05, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.4, -0.4];

      return steps
        .map((step) =>
          path.getPointAtLength(length * (0.5 + step)).matrixTransform(path.getScreenCTM()!),
        )
        .find(inView);
    };

    const index = wanted ?? paths.findIndex((path) => onScreen(path) !== undefined);
    const path = paths[index];
    const point = path ? onScreen(path) : undefined;

    if (!point) {
      return null;
    }

    return { index, x: point.x, y: point.y };
  }, which);

  expect(found, 'a string with part of it on screen').not.toBeNull();
  await page.touchscreen.tap(found!.x, found!.y);

  return found!.index;
}

test.describe('Episode page on a phone', () => {
  test('keeps the header to one line, with the full title and date in Settings', async ({
    page,
  }) => {
    await openEpisode(page);
    const title = page.getByRole('heading', { level: 1 });
    const cutOff = await title.evaluate((element) => element.scrollWidth > element.clientWidth);

    expect(cutOff).toBe(true);
    await expect(page.getByRole('banner').locator('> [class*="meta"]')).toBeHidden();

    await page.getByRole('button', { name: 'Settings' }).tap();
    const panel = page.locator('[popover]');

    await expect(panel.getByText('SAMPLE: The Larkspur Point Light (fictional)')).toBeVisible();
    await expect(panel.getByText('January 1, 2026')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Show keyboard hints' })).toHaveCount(0);
  });

  test('starts zoomed in further than "Fit board"', async ({ page }) => {
    await openEpisode(page);
    const start = await boxOf(card(page, 'keeper'));

    await page.getByRole('button', { name: 'Fit board' }).tap();
    await expect
      .poll(async () => (await card(page, 'keeper').boundingBox())!.width)
      .toBeLessThan(start.width * 0.8);
  });

  test('puts the timeline in two rows that fit the screen', async ({ page }) => {
    await openEpisode(page);
    const slider = await boxOf(page.getByRole('slider', { name: 'Episode position' }));
    const play = await boxOf(page.getByRole('button', { name: 'Play' }));
    const copy = page.getByRole('button', { name: /^t = / });

    /* Most of the width, above the buttons. */
    expect(slider.width).toBeGreaterThan(390 * 0.9);
    expect(play.y).toBeGreaterThan(slider.y + slider.height);
    await expect(copy).toBeInViewport({ ratio: 1 });
  });

  test('starts at the top left, where the first card goes', async ({ page }) => {
    /* At the start: later, a focus cue would pan the board to its card. */
    await openEpisode(page, 0);
    const frame = (await page.locator('.react-transform-wrapper').boundingBox())!;
    const board = await boxOf(page.locator('.react-transform-component'));

    expect(board.x).toBeCloseTo(frame.x, 0);
    expect(board.y).toBeCloseTo(frame.y, 0);
  });

  test("picks a card with no string numbers; a string's label, then following it", async ({
    page,
  }) => {
    await openEpisode(page);
    /* The last focus cue panned the board away from the keeper: show it again. */
    await page.getByRole('button', { name: 'Fit board' }).tap();
    await card(page, 'keeper').tap();
    await expect(visibleFlags(page)).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^String \d/ })).toHaveCount(0);

    const string = await tapAString(page);
    const label = page.getByRole('button', { name: /^Follow to / });

    await expect(label).toBeVisible();
    const name = (await label.getAttribute('aria-label'))!;
    const to = name.replace(/^Follow to /, '').replace(/: .*$/, '');

    await tapAString(page, string);
    await expect(label).toBeHidden();
    /* The card at its other end is the picked one now. */
    const slot = page
      .getByRole('button', { name: to, exact: true })
      .locator('xpath=ancestor::*[contains(@class, "cardSlot")][1]');

    await expect(slot).toHaveClass(/selectedCard/);
  });

  test('opens the lightbox in one column, its strings as a list', async ({ page }) => {
    await openEpisode(page);
    await page.getByRole('button', { name: 'Fit board' }).tap();
    await card(page, 'keeper').tap();
    await card(page, 'keeper').tap();
    const dialog = page.getByRole('dialog');
    const strings = dialog.getByRole('region', { name: 'Strings' }).getByRole('button');

    await expect(dialog.getByText('Evidence 2', { exact: true })).toBeVisible();
    await expect(strings).toHaveCount(2);
    /* Only the list's two rows: no tags out around the item as well. The rows fit the screen. */
    await expect(dialog.getByRole('button', { name: /^String \d, to/ })).toHaveCount(2);
    expect((await boxOf(strings.first())).width).toBeLessThanOrEqual(390);

    await strings.first().tap();
    const follow = dialog.getByRole('button', { name: /^Follow string 1 to / });

    await expect(follow).toHaveAttribute('aria-expanded', 'true');
    const to = (await follow.getAttribute('aria-label'))!
      .replace(/^Follow string 1 to /, '')
      .replace(/: .*$/, '');

    await follow.tap();
    await expect(page.getByRole('dialog')).toHaveAccessibleName(to);
  });
});

test.describe('Episode page on a phone held sideways', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('puts the header and timeline in a column beside the full-height board', async ({
    page,
  }) => {
    await openEpisode(page);
    const frame = await boxOf(page.locator('.react-transform-wrapper'));
    const header = await boxOf(page.getByRole('banner'));
    const timeline = await boxOf(page.getByRole('contentinfo'));

    await expect(page.locator('[data-orientation="landscape"]')).toHaveCount(1);
    expect(frame.y).toBeCloseTo(0, 0);
    expect(frame.height).toBeCloseTo(390, 0);
    /* The column: right of the board, header at its top, timeline at its bottom. */
    expect(header.x).toBeGreaterThanOrEqual(frame.x + frame.width - 1);
    expect(timeline.x).toBeCloseTo(header.x, 0);
    expect(header.y).toBeCloseTo(0, 0);
    expect(timeline.y + timeline.height).toBeCloseTo(390, 0);
  });
});
