/**
 * The lightbox: where focus goes, its keys, its tabs, getting back to the board, and
 * following a string on a phone.
 */
import type { Page } from '@playwright/test';
import { card, expect, openEpisode, test, titleOf } from './fixtures.ts';

/** Opens the sample episode and then an item, with O, as a keyboard user would. */
async function openItem(page: Page, id: string) {
  await openEpisode(page);
  await card(page, id).click();
  await page.keyboard.press('o');
  const lightbox = page.getByRole('dialog');

  await expect(lightbox).toHaveAccessibleName(titleOf(id));

  return lightbox;
}

test.describe('Lightbox', () => {
  test.describe('keyboard', () => {
    test('Tab stays inside, wrapping around both ways', async ({ page, tab }) => {
      const lightbox = await openItem(page, 'lighthouse-photo');
      const close = lightbox.getByRole('button', { name: 'Close' });
      const string = lightbox.getByRole('button', { name: /^String 1, to/ });

      await expect(close).toBeFocused();

      await tab('back');
      await expect(string).toBeFocused();
      await tab();
      await expect(close).toBeFocused();

      /* On the About tab, the stops are Close, the tabs (one stop), and the only string. */
      await tab();
      await expect(lightbox.getByRole('tab', { name: 'About' })).toBeFocused();
      await tab();
      await expect(string).toBeFocused();
      await tab();
      await expect(close).toBeFocused();
    });

    test('arrow keys move between the tabs', async ({ page, tab }) => {
      const lightbox = await openItem(page, 'lighthouse-photo');
      const panel = lightbox.getByRole('tabpanel');

      await expect(panel).toContainText('The lamp was still burning');
      const height = (await panel.boundingBox())!.height;

      await tab();
      await page.keyboard.press('ArrowRight');
      await expect(lightbox.getByRole('tab', { name: 'Episode' })).toBeFocused();
      await expect(panel).toContainText('Evidence 1 · Comes up at 0:45');
      await tab();
      await expect(lightbox.getByRole('button', { name: 'Jump to 0:45' })).toBeFocused();

      await lightbox.getByRole('tab', { name: 'Episode' }).focus();
      await page.keyboard.press('End');
      await expect(panel.getByRole('link', { name: 'Report a problem' })).toBeVisible();
      /* The section stays the same height whichever tab is picked. */
      expect((await panel.boundingBox())!.height).toBeCloseTo(height, 0);
    });

    test('Esc drops the picked string first, then closes', async ({ page }) => {
      const lightbox = await openItem(page, 'keeper');

      await page.keyboard.press('1');
      await expect(lightbox.getByRole('button', { name: /^Follow string 1/ })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(lightbox).toBeVisible();
      await expect(lightbox.getByRole('button', { name: /^Follow string/ })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(lightbox).toBeHidden();
      await expect(card(page, 'keeper')).toBeFocused();
    });
  });

  test.describe('getting back to the board', () => {
    test('closing after following a string returns to the new card', async ({ page }) => {
      const lightbox = await openItem(page, 'keeper');

      await page.keyboard.press('1');
      await page.keyboard.press('f');
      await expect(lightbox).toHaveAccessibleName(titleOf('logbook-page'));
      await expect(lightbox.getByRole('button', { name: 'Close' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(lightbox).toBeHidden();
      await expect(card(page, 'logbook-page')).toBeFocused();
    });

    test('a click outside the item closes it', async ({ page }) => {
      const lightbox = await openItem(page, 'boat-theory');

      await page.mouse.click(8, 892);
      await expect(lightbox).toBeHidden();
    });

    test('the time jumps to just before the card turns over', async ({ page }) => {
      const lightbox = await openItem(page, 'logbook-page');
      const episodeTab = lightbox.getByRole('tab', { name: 'Episode' });

      await episodeTab.click();
      await lightbox.getByRole('button', { name: 'Jump to 9:00' }).click();
      await expect(lightbox).toBeHidden();
      await expect(page.getByRole('slider', { name: 'Episode position' })).toHaveValue('535');
      await expect(card(page, 'logbook-page')).toHaveCount(0);
    });
  });

  test.describe('on a phone', () => {
    /* A short phone, so every item and its strings need scrolling. */
    test.use({ viewport: { width: 390, height: 420 }, hasTouch: true });

    test('following a string starts the next item at the top', async ({ page }) => {
      await openEpisode(page);
      /* The last focus cue panned the board away from the photo: show it again. */
      await page.getByRole('button', { name: 'Fit board' }).tap();
      await card(page, 'lighthouse-photo').tap();
      await card(page, 'lighthouse-photo').tap();
      const lightbox = page.getByRole('dialog');
      const string = lightbox.getByRole('region', { name: 'Strings' }).getByRole('button').first();
      const scrolled = () => lightbox.evaluate((dialog) => dialog.scrollTop);

      await expect(lightbox).toHaveAccessibleName(titleOf('lighthouse-photo'));
      /* Down at the strings, under the photo. */
      await lightbox.evaluate((dialog) => dialog.scrollTo(0, dialog.scrollHeight));
      expect(await scrolled()).toBeGreaterThan(0);

      await string.tap();
      await lightbox.getByRole('button', { name: /^Follow string 1 to / }).tap();
      await expect(lightbox).not.toHaveAccessibleName(titleOf('lighthouse-photo'));
      expect(await scrolled()).toBe(0);
    });
  });
});
