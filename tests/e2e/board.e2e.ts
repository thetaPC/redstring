/**
 * The corkboard: moving between cards with the keyboard, clicks on bare cork, picking
 * strings, and the camera (centering, and scrolling sideways to pan).
 */
import {
  READING_ORDER,
  boxOf,
  card,
  clickCorkRightOf,
  expect,
  expectCentered,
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
      /* Picking the boathouse zooms in on it: show the keeper again. */
      await page.getByRole('button', { name: 'Fit board' }).click();
      await clickCorkRightOf(page, 'keeper');
      await expect(visibleFlags(page)).toHaveCount(0);
      await tab();
      await expect(card(page, 'logbook-page')).toBeFocused();
    });

    test('Shift+Tab goes to the card before', async ({ page, tab }) => {
      await openEpisode(page);
      await card(page, 'boathouse').click();
      /* Picking the boathouse zooms in on it: show the keeper again. */
      await page.getByRole('button', { name: 'Fit board' }).click();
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
    test('picking a card centers it, zoomed in so it can be read', async ({ page }) => {
      await openEpisode(page);
      const before = await boxOf(card(page, 'coast-map'));

      await card(page, 'coast-map').click();
      await expectCentered(page, card(page, 'coast-map'));
      /* Readable means actual size: the map card is 260 board units wide. */
      expect((await boxOf(card(page, 'coast-map'))).width).toBeGreaterThan(before.width);
      expect((await boxOf(card(page, 'coast-map'))).width).toBeGreaterThanOrEqual(259);
    });

    test('a card reached with Tab is centered too', async ({ page, tab }) => {
      await openEpisode(page);
      await card(page, 'logbook-page').focus();
      await tab();
      await expect(card(page, 'coast-map')).toBeFocused();
      await expectCentered(page, card(page, 'coast-map'));
    });

    test('zoomed in closer, picking a card zooms out only until it fits', async ({ page, tab }) => {
      /* The board's zoom, from the transform on its content. */
      const zoom = () =>
        page
          .locator('.react-transform-component')
          .evaluate((content) => new DOMMatrix(getComputedStyle(content).transform).a);

      await openEpisode(page);
      await card(page, 'keeper').click();
      await zoomInOn(page, 'keeper');
      const before = await zoom();

      await tab('back');
      await expect(card(page, 'lighthouse-photo')).toBeFocused();
      await expectCentered(page, card(page, 'lighthouse-photo'));
      /* Still closer than actual size, but the whole card fits now. */
      expect(await zoom()).toBeLessThan(before);
      expect(await zoom()).toBeGreaterThan(1);
      await expect(card(page, 'lighthouse-photo')).toBeInViewport({ ratio: 0.99 });
    });

    test('scrolling sideways pans the board without zooming', async ({ page }) => {
      await openEpisode(page);
      const frame = (await page.locator('.react-transform-wrapper').boundingBox())!;
      const start = await boxOf(card(page, 'keeper'));

      await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
      await page.mouse.wheel(200, 0);
      const swiped = await boxOf(card(page, 'keeper'));

      expect(swiped.x).toBeCloseTo(start.x - 200, 0);
      expect(swiped.y).toBeCloseTo(start.y, 0);
      expect(swiped.width).toBeCloseTo(start.width, 0);

      /* A mouse wheel with Shift held goes sideways too, back to where it started. */
      await page.keyboard.down('Shift');
      await page.mouse.wheel(0, -200);
      await page.keyboard.up('Shift');
      const shifted = await boxOf(card(page, 'keeper'));

      expect(shifted.x).toBeCloseTo(start.x, 0);
      expect(shifted.width).toBeCloseTo(start.width, 0);
    });

    test('picking a string centers its label', async ({ page }) => {
      await openEpisode(page);
      await card(page, 'keeper').click();
      await page.keyboard.press('1');
      await expectCentered(page, page.getByRole('button', { name: /^Follow to/ }));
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
