/** The home page: the computer's search box and list of episodes. */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

/** The search box. */
const search = (page: Page) => page.getByRole('textbox', { name: 'Find a case' });
/** Every episode in the list. */
const links = (page: Page) => page.getByRole('main').getByRole('link');

test.describe('Home page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    /* Keys pressed before the list is drawn would go nowhere. */
    await expect(links(page).first()).toBeVisible();
  });

  test('nothing is highlighted until pointed at or focused', async ({ page }) => {
    const lit = (place: number) =>
      links(page)
        .nth(place)
        .evaluate((link) => getComputedStyle(link).backgroundColor);
    const unlit = await lit(1);
    expect(await lit(0)).toBe(unlit);
    await expect(page.getByText('2 cases on file')).toBeVisible();
    await links(page).first().hover();
    expect(await lit(0)).not.toBe(unlit);
    await expect(page.getByText('January 01, 2026')).toBeVisible();
  });

  test('a click opens an episode', async ({ page }) => {
    await page.getByRole('link', { name: /Larkspur Point Light/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Larkspur Point Light');
  });

  test.describe('keyboard', () => {
    test('the list is one Tab stop, with arrow keys inside it', async ({ page, tab }) => {
      await expect(search(page)).not.toBeFocused();
      await search(page).focus();
      await tab();
      await expect(links(page).first()).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(links(page).first()).toBeFocused();
      await page.keyboard.press('End');
      await expect(links(page).last()).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(links(page).last()).toBeFocused();
      await page.keyboard.press('Home');
      await expect(links(page).first()).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(links(page).nth(1)).toBeFocused();
      /* The next Tab leaves the list, for the link under the computer. */
      await tab();
      await expect(page.getByRole('contentinfo').getByRole('link')).toBeFocused();
      /* Back in, it returns to the episode last focused. */
      await tab('back');
      await expect(links(page).nth(1)).toBeFocused();
    });

    test('the block cursor shows only while searching, and follows the text', async ({ page }) => {
      const cursor = search(page).locator('+ span');
      await expect(cursor).toBeHidden();
      await search(page).focus();
      const start = await cursor.boundingBox();
      await page.keyboard.type('lark');
      await expect
        .poll(async () => ((await cursor.boundingBox())!.x - start!.x) / start!.width)
        .toBeCloseTo(4, 1);
      await page.keyboard.press('ArrowLeft');
      await expect(cursor).toHaveText('k');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.type(' point light a very long search that has to scroll');
      const box = await search(page).boundingBox();
      await expect
        .poll(async () => {
          const block = (await cursor.boundingBox())!;
          return block.x + block.width - (box!.x + box!.width);
        })
        .toBeLessThanOrEqual(1);
      await page.keyboard.press('Escape');
      await search(page).blur();
      await expect(cursor).toBeHidden();
    });

    test('Enter on an episode opens it', async ({ page, tab }) => {
      await search(page).focus();
      await tab();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/episodes\//);
    });

    test('typing a name and pressing Enter opens it', async ({ page }) => {
      await search(page).fill('larkspur');
      await expect(links(page)).toHaveCount(1);
      await search(page).press('Enter');
      await expect(page).toHaveURL(/\/episodes\/sample-case$/);
    });
  });

  test.describe('window sizes', () => {
    for (const [width, height] of [
      [1440, 900],
      [1920, 1080],
      [1024, 600],
      [900, 1200],
      [390, 844],
      [320, 568],
      [844, 390],
    ] as const) {
      test(`everything fits at ${width} by ${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        /* Not 1: scaled sizes land between pixels, and Safari rounds them. */
        await expect(search(page)).toBeInViewport({ ratio: 0.99 });
        await expect(links(page).first()).toBeInViewport({ ratio: 0.99 });
        /* Nothing hangs off the side, and the text stays readable. */
        const sizes = await search(page).evaluate((input) => ({
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          text: parseFloat(getComputedStyle(input).fontSize),
        }));
        expect(sizes.overflow).toBeLessThanOrEqual(0);
        expect(sizes.text).toBeGreaterThanOrEqual(17);
      });
    }
  });
});
