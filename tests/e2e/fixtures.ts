/**
 * Shared set-up for the end-to-end tests: opening the sample episode at a moment, finding its
 * cards, and pressing Tab in a way that works in every browser.
 *
 * Every test starts as a visitor who has seen the tours and the tips, so neither covers the
 * page; `test.use({ firstVisit: true })` starts as someone who hasn't.
 *
 * The tests use the made-up sample episode, so they need no network, and tagging a real
 * episode can't break them. Its cards, in reading order (the order Tab goes through them):
 *
 *   lighthouse-photo   keeper   logbook-page   coast-map
 *      newspaper-clipping   boat-theory   boathouse
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import evidence from '../../episodes/sample-case/evidence.json' with { type: 'json' };

export { expect };

/** The sample episode's page. */
export const EPISODE = '/episodes/sample-case';

/** Every card, in reading order. */
export const READING_ORDER = [
  'lighthouse-photo',
  'keeper',
  'logbook-page',
  'coast-map',
  'newspaper-clipping',
  'boat-theory',
  'boathouse',
];

/** What the tests can ask for, on top of Playwright's own `page` and the rest. */
interface Fixtures {
  /**
   * Presses Tab, or Shift+Tab with `back`.
   *
   * Safari's Tab skips buttons and links unless a setting is turned on; Option+Tab always
   * reaches them. So WebKit on a Mac gets Option+Tab.
   */
  tab: (back?: 'back') => Promise<void>;
  /** Start as a first-time visitor, who hasn't seen any tour or tip. Off unless a test file turns it on. */
  firstVisit: boolean;
}

/** Every tour, as the settings name them. */
const TOURS = ['home', 'episode'];

/** Every tip, as the settings name them. */
const HINTS = ['first-flip', 'first-pick', 'first-open', 'went-back'];

/** Playwright's `test`, with {@link Fixtures}. Fails any test whose page throws an error. */
export const test = base.extend<Fixtures>({
  firstVisit: [false, { option: true }],
  page: async ({ page, firstVisit }, use) => {
    const errors: string[] = [];

    if (!firstVisit) {
      /* Before any page script runs, on every load: add the tours and tips to whatever settings are saved. */
      await page.addInitScript(
        ({ tours, hints }) => {
          const key = 'redstring:settings';
          let saved: Record<string, unknown> = {};

          try {
            saved = JSON.parse(window.localStorage.getItem(key) ?? '{}') as Record<string, unknown>;
          } catch {
            /* Unreadable: start over. */
          }

          window.localStorage.setItem(
            key,
            JSON.stringify({ ...saved, toursSeen: tours, hintsSeen: hints }),
          );
        },
        { tours: TOURS, hints: HINTS },
      );
    }

    page.on('pageerror', (error) => errors.push(error.message));
    await use(page);
    expect(errors, 'errors thrown by the page').toEqual([]);
  },
  tab: async ({ page, browserName }, use) => {
    const option = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+' : '';

    await use((back) => page.keyboard.press(`${option}${back ? 'Shift+' : ''}Tab`));
  },
});

/**
 * Opens the sample episode with the timeline at a moment, once the board has its starting
 * layout.
 *
 * The pan-and-zoom library lays the board out when it first measures it, at the end of a
 * frame. Headless WebKit on Linux draws no frame until something asks for one, so a camera
 * move made straight away (a Tab, say) would land in that first frame and be undone by it.
 * Waiting for two frames lets the layout happen first, as it always has in a real browser.
 *
 * @param page The browser page.
 * @param t The time in seconds. Left out, the end, when every card is face up.
 */
export async function openEpisode(page: Page, t = 1800): Promise<void> {
  await page.goto(EPISODE);
  await page.getByRole('slider', { name: 'Episode position' }).fill(String(t));
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

/** An item's title, from its evidence ID. */
export function titleOf(id: string): string {
  const item = evidence.find((entry) => entry.id === id);

  if (!item) {
    throw new Error(`No evidence "${id}" in the sample episode`);
  }

  return item.title;
}

/** A face-up card on the board, from its evidence ID. */
export function card(page: Page, id: string): Locator {
  return page.getByRole('button', { name: titleOf(id), exact: true });
}

/** The purple page flags that can be seen: the picked or focused card's, so at most one. */
export function visibleFlags(page: Page): Locator {
  return page.locator('[class*="flagNumber"]:visible');
}

/**
 * Where something is on screen, once it has stopped moving.
 *
 * @param locator What to measure.
 */
export async function boxOf(locator: Locator) {
  let last = '';

  await expect
    .poll(async () => {
      const before = last;

      last = JSON.stringify(await locator.boundingBox());

      return last === before;
    })
    .toBe(true);

  return (await locator.boundingBox())!;
}

/**
 * Clicks bare cork just beside a card, near its bottom edge, where no string hangs.
 *
 * @param page The browser page.
 * @param id The card's evidence ID.
 */
export async function clickCorkRightOf(page: Page, id: string): Promise<void> {
  const box = await boxOf(card(page, id));

  await page.mouse.click(box.x + box.width + 20, box.y + box.height * 0.85);
}

/**
 * Checks that something comes to the middle of the board's frame (within 5 px). Waits for
 * it, since the board may center it a frame after the action (after a Tab, for one), and a
 * slow browser can look settled before then.
 *
 * @param page The browser page.
 * @param locator What should be in the middle.
 */
export async function expectCentered(page: Page, locator: Locator): Promise<void> {
  const frame = (await page.locator('.react-transform-wrapper').boundingBox())!;

  await expect
    .poll(async () => {
      const box = (await locator.boundingBox())!;
      const across = box.x + box.width / 2 - (frame.x + frame.width / 2);
      const down = box.y + box.height / 2 - (frame.y + frame.height / 2);

      return Math.max(Math.abs(across), Math.abs(down));
    })
    .toBeLessThan(5);
}

/**
 * Zooms in with the mouse wheel, over the middle of a card.
 *
 * @param page The browser page.
 * @param id The card's evidence ID.
 */
export async function zoomInOn(page: Page, id: string): Promise<void> {
  const before = await boxOf(card(page, id));

  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.wheel(0, -900);
  await expect
    .poll(async () => (await card(page, id).boundingBox())!.width)
    .toBeGreaterThan(before.width * 1.5);
}
