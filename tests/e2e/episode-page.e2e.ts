/** The episode page around the board: the timeline, its ticks, and Settings. */
import { card, expect, openEpisode, test } from './fixtures.ts';

test.describe('Episode page', () => {
  test.describe('timeline', () => {
    test('the ticks are one Tab stop, moved through with the arrow keys', async ({ page, tab }) => {
      await openEpisode(page, 0);
      const slider = page.getByRole('slider', { name: 'Episode position' });
      const ticks = page.getByRole('toolbar', { name: 'Cards turning over' }).getByRole('button');

      await expect(ticks).toHaveCount(7);

      await slider.focus();
      await tab();
      await expect(ticks.first()).toBeFocused();
      await page.keyboard.press('ArrowRight');
      await expect(ticks.nth(1)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(slider).toHaveValue('120');
      await expect(card(page, 'keeper')).toBeVisible();
      await page.keyboard.press('End');
      await expect(ticks.last()).toBeFocused();

      await tab();
      await expect(page.getByTitle('Copy the current time in seconds')).toBeFocused();
      /* Coming back, Tab lands on the tick last used. */
      await tab('back');
      await expect(ticks.last()).toBeFocused();
    });
  });

  test.describe('Settings', () => {
    test('"Show whole board" shows every card until the timeline is used', async ({ page }) => {
      await openEpisode(page, 0);
      const hidden = page.getByTestId('hidden-card');

      await expect(hidden).toHaveCount(7);
      await page.getByRole('button', { name: 'Settings' }).click();
      const wholeBoard = page.getByRole('checkbox', { name: 'Show whole board' });

      await wholeBoard.check();
      await expect(hidden).toHaveCount(0);

      await page.keyboard.press('Escape');
      await expect(wholeBoard).toBeHidden();
      await page.getByRole('slider', { name: 'Episode position' }).fill('130');
      await expect(hidden).toHaveCount(5);
    });

    test('keyboard hints are off at first, and stay on once turned on', async ({ page }) => {
      await openEpisode(page);
      await card(page, 'keeper').click();
      const keyCap = page.locator('kbd', { hasText: /^O$/ });

      await expect(keyCap).toBeHidden();

      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('checkbox', { name: 'Show keyboard hints' }).check();
      await openEpisode(page);
      await card(page, 'keeper').click();
      await expect(keyCap).toBeVisible();
    });

    test('"Report a problem" opens a site issue in a new tab, with the page and time filled in', async ({
      page,
    }) => {
      await openEpisode(page, 130);
      await page.getByRole('button', { name: 'Settings' }).click();
      const report = page.getByRole('link', { name: 'Report a problem' });

      await expect(report).toBeVisible();
      await expect(report).toHaveAttribute('target', '_blank');
      const url = new URL((await report.getAttribute('href'))!);

      expect(url.searchParams.get('template')).toBe('site-problem.yml');
      expect(url.searchParams.get('page')).toBe(page.url());
      expect(url.searchParams.get('time')).toBe('2:10');
    });
  });
});
