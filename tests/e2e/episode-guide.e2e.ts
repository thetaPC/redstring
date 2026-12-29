/**
 * The episode page's guide: its first-visit tour, and the one-time tips that explain the
 * board as things first happen (a card turning over, picking a card, opening it, going back),
 * each shown once until "Take the tour again" brings them back.
 */
import type { Page } from '@playwright/test';
import { card, EPISODE, expect, test } from './fixtures.ts';

test.use({ firstVisit: true });

/** The tour's note. */
const note = (page: Page) => page.getByRole('alertdialog');
/** The note's heading, which names the stop. */
const stop = (page: Page) => note(page).getByRole('heading');
/** A tip, by its name in the settings. */
const tip = (page: Page, name: string) => page.locator(`[data-hint="${name}"]`);
/** Our timeline's scrubber. */
const position = (page: Page) => page.getByRole('slider', { name: 'Episode position' });

/** Opens the sample episode as someone who has seen the tour but no tips yet. */
async function openWithoutTour(page: Page): Promise<void> {
  /* Only on the first load, so what a test changes lasts through a reload. */
  await page.addInitScript(() => {
    const key = 'redstring:settings';
    const saved = window.localStorage.getItem(key);

    if (!saved) {
      window.localStorage.setItem(key, JSON.stringify({ toursSeen: ['home', 'episode'] }));
    }
  });
  await page.goto(EPISODE);
}

test.describe('Episode tour', () => {
  test('shows the first time an episode opens, and again from Settings, tips and all', async ({
    page,
  }) => {
    await page.goto(EPISODE);
    await expect(stop(page)).toHaveText('This is the case board');
    for (const next of ['Press play here', 'Move around', 'Just want to look?']) {
      await note(page).getByRole('button', { name: 'Next' }).click();
      await expect(stop(page)).toHaveText(next);
    }

    await note(page).getByRole('button', { name: 'Start the case' }).click();
    await expect(note(page)).toHaveCount(0);

    await page.reload();
    await expect(position(page)).toBeVisible();
    /* Longer than the tour waits before it starts. */
    await page.waitForTimeout(1500);
    await expect(note(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Take the tour again' }).click();
    await expect(stop(page)).toHaveText('This is the case board');
    await page.keyboard.press('Escape');
    /* The tips come back with it. */
    await position(page).fill('50');
    await expect(tip(page, 'first-flip')).toBeVisible();
  });
});

test.describe('Tips', () => {
  test.beforeEach(async ({ page }) => {
    await openWithoutTour(page);
  });

  test('explain turning over, picking and opening a card, one at a time', async ({ page }) => {
    await position(page).fill('50');
    await expect(tip(page, 'first-flip')).toContainText('A card just turned over');

    /* Picking the card is what the first tip asks for: the next tip takes its place. */
    await position(page).fill('200');
    await card(page, 'lighthouse-photo').click();
    await expect(tip(page, 'first-flip')).toHaveCount(0);
    await expect(tip(page, 'first-pick')).toContainText('These are its strings');

    await card(page, 'lighthouse-photo').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(tip(page, 'first-pick')).toHaveCount(0);
    await expect(tip(page, 'first-open')).toContainText('The tabs say');

    /* Esc closes the lightbox, and the tip with it. */
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(tip(page, 'first-open')).toHaveCount(0);

    /* Seen: picking and opening again shows nothing. */
    await page.reload();
    await position(page).fill('200');
    await card(page, 'lighthouse-photo').click();
    await card(page, 'lighthouse-photo').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-hint]')).toHaveCount(0);
  });

  test('says why cards turn face down after going back, until "Got it"', async ({ page }) => {
    await position(page).fill('200');
    await page.getByRole('button', { name: 'Got it' }).click();
    await position(page).fill('60');
    await expect(tip(page, 'went-back')).toContainText('Went back?');
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(tip(page, 'went-back')).toHaveCount(0);
    await position(page).fill('200');
    await position(page).fill('60');
    await page.waitForTimeout(300);
    await expect(tip(page, 'went-back')).toHaveCount(0);
  });

  test('puts the first card-turning tip on the first card with "Show whole board"', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('checkbox', { name: 'Show whole board' }).check();
    await page.keyboard.press('Escape');
    await expect(tip(page, 'first-flip')).toContainText('Every card is face up now');
  });
});
