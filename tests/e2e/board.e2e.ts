/**
 * The corkboard: moving between cards with the keyboard, clicks on bare cork, picking
 * strings, and the camera.
 */
import {
  READING_ORDER,
  boxOf,
  card,
  clickCorkRightOf,
  expect,
  openEpisode,
  test,
  visibleFlags,
  zoomInOn,
} from './fixtures.ts';

test.describe('Board', () => {
  test.describe('moving between cards with Tab', () => {
    test('Tab goes through the cards in reading order, and Shift+Tab back', async ({
      page,
      tab,
    }) => {
      await openEpisode(page);
      await page.getByRole('button', { name: 'Settings' }).focus();
      for (const id of READING_ORDER) {
        await tab();
        await expect(card(page, id)).toBeFocused();
        await expect(visibleFlags(page)).toHaveCount(1);
      }

      for (const id of READING_ORDER.slice(0, -1).reverse()) {
        await tab('back');
        await expect(card(page, id)).toBeFocused();
      }
    });

    test('Tab skips cards that are still face down', async ({ page, tab }) => {
      /* 320 s: the logbook page, between the keeper and the map, hasn't come up yet. */
      await openEpisode(page, 320);
      await expect(card(page, 'logbook-page')).toHaveCount(0);
      await card(page, 'keeper').focus();
      await tab();
      await expect(card(page, 'coast-map')).toBeFocused();
      await tab();
      await expect(page.getByRole('button', { name: 'Fit board' })).toBeFocused();
    });
  });

  test.describe('after a click on bare cork', () => {
    test('Tab goes to the next card', async ({ page, tab }) => {
      await openEpisode(page);
      await card(page, 'boathouse').click();
      await clickCorkRightOf(page, 'keeper');
      await expect(visibleFlags(page)).toHaveCount(0);
      await tab();
      await expect(card(page, 'logbook-page')).toBeFocused();
    });

    test('Shift+Tab goes to the card before', async ({ page, tab }) => {
      await openEpisode(page);
      await card(page, 'boathouse').click();
      await clickCorkRightOf(page, 'keeper');
      await expect(visibleFlags(page)).toHaveCount(0);
      await tab('back');
      await expect(card(page, 'keeper')).toBeFocused();
    });

    test('Tab past the last card goes to the board buttons', async ({ page, tab }) => {
      await openEpisode(page);
      await clickCorkRightOf(page, 'boathouse');
      await tab();
      await expect(page.getByRole('button', { name: 'Fit board' })).toBeFocused();
    });
  });

  test.describe('picking', () => {
    test('the flag shows where the item comes in the episode', async ({ page }) => {
      await openEpisode(page);
      await expect(visibleFlags(page)).toHaveCount(0);
      /* Third card on the board, but the fourth item to come up. */
      await card(page, 'logbook-page').click();
      await expect(visibleFlags(page)).toHaveText('4');
    });

    test('strings can be picked and followed from the keyboard', async ({ page, tab }) => {
      await openEpisode(page);
      await card(page, 'lighthouse-photo').focus();
      await tab();
      await expect(card(page, 'keeper')).toBeFocused();

      /* The keeper's strings, clockwise from the top: 1 to the logbook, 2 to the lighthouse. */
      const label = page.getByRole('button', { name: /^Follow to/ });
      /* The numbers are in the page but not shown: keyboard hints are off. The keys still work. */
      const numbers = page.getByRole('button', { name: /^String \d, to/, includeHidden: true });

      await expect(numbers).toHaveCount(2);
      await expect(label).toHaveCount(0);
      await page.keyboard.press('1');
      await expect(label).toContainText('his handwriting');
      await page.keyboard.press('2');
      await expect(label).toContainText('kept the light 11 years');

      /* Esc steps back one at a time: the string, then the card. */
      await page.keyboard.press('Escape');
      await expect(label).toHaveCount(0);
      await expect(numbers).toHaveCount(2);

      await page.keyboard.press('1');
      await page.keyboard.press('f');
      await expect(numbers).toHaveCount(2);
      await page.keyboard.press('o');
      await expect(page.getByRole('dialog')).toHaveAccessibleName(/logbook/);
    });
  });

  test.describe('the camera', () => {
    test('the board pans to a card reached with Tab, without zooming', async ({ page, tab }) => {
      await openEpisode(page);
      await card(page, 'logbook-page').focus();
      await zoomInOn(page, 'lighthouse-photo');
      const map = card(page, 'coast-map');

      await expect(map).not.toBeInViewport();
      /* Measured on a card that isn't focused before or after: focus lifts a card a little. */
      const before = await boxOf(card(page, 'keeper'));

      await tab();
      await expect(map).toBeFocused();
      /* All of it, give or take rounding. */
      await expect(map).toBeInViewport({ ratio: 0.99 });
      expect((await boxOf(card(page, 'keeper'))).width).toBeCloseTo(before.width, 0);
    });

    test("the board zooms out to show a picked string's label", async ({ page }) => {
      await openEpisode(page);
      await card(page, 'keeper').click();
      await zoomInOn(page, 'keeper');
      const before = await boxOf(card(page, 'keeper'));

      await page.keyboard.press('1');
      /* All of it, give or take rounding: scaled sizes land between pixels. */
      await expect(page.getByRole('button', { name: /^Follow to/ })).toBeInViewport({
        ratio: 0.99,
      });
      expect((await boxOf(card(page, 'keeper'))).width).toBeLessThan(before.width);
    });
  });

  test.describe('with animations on', () => {
    test.use({ contextOptions: { reducedMotion: 'no-preference' } });

    test('a card turns over when the episode reaches it', async ({ page }) => {
      await openEpisode(page, 44);
      await expect(page.getByTestId('hidden-card')).toHaveCount(7);
      await page.getByRole('button', { name: 'Play' }).click();
      await expect(card(page, 'lighthouse-photo')).toBeVisible();
      await expect(page.getByTestId('hidden-card')).toHaveCount(6);
      await card(page, 'lighthouse-photo').click();
      await expect(visibleFlags(page)).toHaveText('1');
    });
  });
});
