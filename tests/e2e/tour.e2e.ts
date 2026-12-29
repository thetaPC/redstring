/**
 * The home page's first-visit tour: it shows once, a moment after the page appears; Next,
 * Back, Skip and Esc work; seeing it is remembered; and "Take the tour" shows it again.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

test.use({ firstVisit: true });

/** The tour's note. */
const note = (page: Page) => page.getByRole('alertdialog');
/** The note's heading, which names the stop. */
const stop = (page: Page) => note(page).getByRole('heading');

test.describe('Home tour', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('shows on a first visit, stop by stop, with focus on Next', async ({ page }) => {
    await expect(stop(page)).toHaveText('Case files');
    await expect(note(page).getByRole('button', { name: 'Next' })).toBeFocused();
    await expect(note(page).getByRole('button', { name: 'Back' })).toHaveCount(0);
    await note(page).getByRole('button', { name: 'Next' }).click();
    await expect(stop(page)).toHaveText('Find a case');
    await note(page).getByRole('button', { name: 'Next' }).click();
    await expect(stop(page)).toHaveText('Pick one');
    await note(page).getByRole('button', { name: 'Back' }).click();
    await expect(stop(page)).toHaveText('Find a case');
    await note(page).getByRole('button', { name: 'Next' }).click();
    await note(page).getByRole('button', { name: 'Next' }).click();
    await expect(stop(page)).toHaveText('Hard to read?');
    await expect(note(page).getByRole('button', { name: 'Skip tour' })).toHaveCount(0);
    await note(page).getByRole('button', { name: 'Open the files' }).click();
    await expect(note(page)).toHaveCount(0);
  });

  test('shows only once, finished or skipped', async ({ page }) => {
    await note(page).getByRole('button', { name: 'Skip tour' }).click();
    await expect(note(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('slider', { name: 'Screen contrast' })).toBeVisible();
    /* Longer than the tour waits before it starts. */
    await page.waitForTimeout(1500);
    await expect(note(page)).toHaveCount(0);
  });

  test('closes with Esc, and "Take the tour" shows it again, giving focus back after', async ({
    page,
  }) => {
    const takeTour = page.getByRole('button', { name: 'Take the tour' });

    await expect(stop(page)).toHaveText('Case files');
    await page.keyboard.press('Escape');
    await expect(note(page)).toHaveCount(0);

    /* From the keyboard: Safari doesn't focus a button that's clicked, so there'd be no focus to give back. */
    await takeTour.focus();
    await page.keyboard.press('Enter');
    await expect(stop(page)).toHaveText('Case files');
    await page.keyboard.press('Escape');
    await expect(note(page)).toHaveCount(0);
    await expect(takeTour).toBeFocused();
  });

  test('leaves out the knobs on a window too small to show them', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 700 });
    await page.reload();
    await expect(stop(page)).toHaveText('Case files');
    await note(page).getByRole('button', { name: 'Next' }).click();
    await note(page).getByRole('button', { name: 'Next' }).click();
    await expect(stop(page)).toHaveText('Pick one');
    await expect(note(page).getByRole('button', { name: 'Open the files' })).toBeVisible();
  });
});
