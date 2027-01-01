import { expect, test, type Page } from '@playwright/test';
import { startGame } from './helpers.js';

const KEY = 'aos-mobile:game';

/** Loads the bare URL (no game named), which shows the home screen. */
async function openStart(page: Page): Promise<void> {
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();
}

/** Loads the home screen and opens the new-game screen. */
async function openNewGame(page: Page): Promise<void> {
  await openStart(page);
  await page.getByTestId('home-new-game').click();
  await expect(page.getByTestId('pick-mine')).toBeVisible();
}

test('no saved game: the home screen offers New game only', async ({ page }) => {
  await openStart(page);
  await expect(page.getByTestId('continue-game')).toHaveCount(0);
  await expect(page.getByTestId('home-new-game')).toBeVisible();
  await expect(page.getByTestId('open-lists')).toBeVisible();
  await expect(page.getByTestId('board')).toHaveCount(0);
  await page.screenshot({ path: `test-results/start-${test.info().project.name}.png` });
});

test('the new-game screen opens from home and goes back', async ({ page }) => {
  await openNewGame(page);
  await expect(page.getByTestId('start-new-game')).toBeVisible();
  await page.getByTestId('setup-back').click();
  await expect(page.getByTestId('home-new-game')).toBeVisible();
  await expect(page.getByTestId('pick-mine')).toHaveCount(0);
});

test('the opponent’s picker puts the tournament lists first, and a game starts with one', async ({
  page,
}, info) => {
  await openNewGame(page);
  const theirs = page.getByTestId('pick-theirs');
  await expect(theirs.locator('optgroup').first()).toHaveAttribute('label', /tournament lists/);
  await expect(theirs.locator('optgroup').first().locator('option')).toHaveCount(5);
  await expect(page.getByTestId('pick-mine').locator('optgroup')).toHaveCount(0);
  await theirs.selectOption('blades-of-khorne-murderhost');
  await page.screenshot({ path: `test-results/start-toughest-${info.project.name}.png` });
  await page.getByTestId('start-new-game').click();
  await expect(page.getByTestId('board')).toBeVisible();
  const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
  expect(rec.lists[1].id).toBe('blades-of-khorne-murderhost');
});

test('the bold opponent can be picked, and the standard one is the default', async ({
  page,
}, info) => {
  await openNewGame(page);
  const pick = page.getByRole('radiogroup', { name: 'Computer opponent' });
  await expect(pick.getByRole('radio', { name: 'Standard' })).toBeChecked();
  await expect(page.getByTestId('bold-note')).toHaveCount(0);
  await pick.getByRole('radio', { name: 'Bold' }).click();
  await expect(page.getByTestId('bold-note')).toBeVisible();
  await page.screenshot({ path: `test-results/start-bold-${info.project.name}.png` });
  await page.getByTestId('start-new-game').click();
  await expect(page.getByTestId('board')).toBeVisible();
  const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
  expect(rec.npc.style).toBe('bold');
});

test('Main menu in a game returns home, and Continue picks the game up', async ({ page }) => {
  await startGame(page);
  const saved = await page.evaluate((k) => localStorage.getItem(k), KEY);
  await page.getByTestId('menu-button').click();
  await page.getByTestId('go-home').click();
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await expect(page.getByTestId('board')).toHaveCount(0);
  await page.getByTestId('continue-game').click();
  await expect(page.getByTestId('board')).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(saved);
});

test('a saved game: Continue resumes it exactly', async ({ page }) => {
  await startGame(page);
  const saved = await page.evaluate((k) => localStorage.getItem(k), KEY);
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await page.screenshot({ path: `test-results/start-save-${test.info().project.name}.png` });
  await page.getByTestId('continue-game').click();
  await expect(page.getByTestId('board')).toBeVisible();
  await expect(page.locator('[data-unit-id] [data-model]').first()).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(saved);
});

test('a saved game from an older version shows the notice, without Continue', async ({ page }) => {
  await page.goto('./?fast=1');
  await page.evaluate(
    (k) => localStorage.setItem(k, JSON.stringify({ v: 1, seed: 5, humanPlayer: 0, actions: [] })),
    KEY,
  );
  await page.reload();
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await expect(page.getByTestId('outdated-notice')).toContainText('older version');
  await expect(page.getByTestId('continue-game')).toHaveCount(0);
  await page.screenshot({ path: `test-results/start-old-${test.info().project.name}.png` });
  await page.getByTestId('home-new-game').click();
  await page.getByTestId('start-new-game').click();
  await expect(page.getByTestId('board')).toBeVisible();
  const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
  expect(rec.rules).toBeGreaterThanOrEqual(2);
});

test('a saved game that no longer replays shows the notice, without Continue', async ({ page }) => {
  await page.goto('./?fast=1');
  await page.evaluate(
    (k) =>
      localStorage.setItem(
        k,
        JSON.stringify({ v: 1, rules: 2, seed: 5, humanPlayer: 0, actions: [{ t: 'nonsense' }] }),
      ),
    KEY,
  );
  await page.reload();
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await expect(page.getByTestId('outdated-notice')).toBeVisible();
  await expect(page.getByTestId('continue-game')).toHaveCount(0);
});

for (const side of [0, 1]) {
  for (const mode of ['Quick start', 'Alternating deploy']) {
    test(`New game as side ${side}, ${mode}`, async ({ page }) => {
      await openNewGame(page);
      await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(side).click();
      if (mode === 'Quick start') {
        // Quick start skips deployment only when neither army has reserve / deep-strike units.
        await page.getByTestId('pick-mine').selectOption({ label: 'Sylvaneth: Lords of the Clan' });
        await page
          .getByTestId('pick-theirs')
          .selectOption({ label: 'Sylvaneth: Lords of the Clan' });
      }
      await page.getByRole('radio', { name: mode }).click();
      await page.getByTestId('start-new-game').click();
      await expect(page.getByTestId('board')).toBeVisible();
      if (mode === 'Quick start') {
        await expect(page.locator('[data-unit-id] [data-model]').first()).toBeVisible();
      } else {
        await expect(page.locator('[data-unit-id] [data-model]')).toHaveCount(0);
      }
      const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
      expect(rec.humanPlayer).toBe(side);
      expect(rec.deploy).toBe(mode === 'Quick start' ? undefined : true);
    });
  }
}

test('Quick start with Hidden Hunters shows the note and runs deployment', async ({ page }) => {
  await openNewGame(page);
  // The Ogor list has a unit set up in reserve (the default Raptadon Hunters do not).
  await page
    .getByTestId('pick-theirs')
    .selectOption({ label: 'Ogor Mawtribes: Maw-Cult Fanatics' });
  await page.getByRole('radio', { name: 'Quick start' }).click();
  await expect(page.getByTestId('quick-start-deploy-note')).toBeVisible();
  await page.getByTestId('start-new-game').click();
  await expect(page.getByTestId('board')).toBeVisible();
  await expect(page.getByTestId('place-confirm')).toBeVisible();
  const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
  expect(rec.deploy).toBe(true);
});

test('a built-in list can be deleted from the picker and restored', async ({ page }) => {
  await openNewGame(page);
  const title = 'Disciples of Tzeentch: Malevolent Schemers';
  await expect(page.getByTestId('pick-mine').locator('option', { hasText: title })).toHaveCount(1);
  // The earlier Seraphon battletome's lists are no longer offered (owner, 2026-12-16).
  await expect(
    page.getByTestId('pick-mine').locator('option', { hasText: 'Thunderquake Warhost' }),
  ).toHaveCount(0);
  await page.getByTestId('open-lists').click();
  // The built-in lists are in a dropdown; picking one shows what is in it (issue 230).
  const builtIns = page.getByTestId('built-in-lists');
  await expect(page.getByTestId('built-in-list')).toHaveCount(0);
  await builtIns.selectOption({ label: title });
  await expect(page.getByTestId('list-contents')).toContainText("General's regiment");
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: `Delete ${title}` }).click();
  await expect(page.getByTestId('built-in-list')).toHaveCount(0);
  await expect(builtIns.locator('option', { hasText: title })).toHaveCount(0);
  await page.getByTestId('close-lists').click();
  await expect(page.getByTestId('pick-mine').locator('option', { hasText: title })).toHaveCount(0);
  // Still deleted after a reload.
  await page.reload();
  await page.getByTestId('home-new-game').click();
  await expect(page.getByTestId('pick-mine').locator('option', { hasText: title })).toHaveCount(0);
  await page.getByTestId('open-lists').click();
  await page.getByTestId('restore-built-in-lists').click();
  await expect(builtIns.locator('option', { hasText: title })).toHaveCount(1);
  await page.getByTestId('close-lists').click();
  await expect(page.getByTestId('pick-mine').locator('option', { hasText: title })).toHaveCount(1);
});
