/**
 * L3: build a list, save it, pick it, start a game with it, and reload with the list still
 * there; an illegal list shows why and can't be started. Phone and desktop.
 */
import { expect, test, type Page } from '@playwright/test';

const GAME_KEY = 'aos-mobile:game';
const LISTS_KEY = 'aos.lists';
const NAME = 'Seraphon – e2e Starseer';

async function buildList(page: Page, name: string): Promise<void> {
  await page.getByTestId('open-lists').click();
  await page.getByTestId('new-list-seraphon').click();
  const builder = page.getByTestId('list-builder');
  await expect(builder).toBeVisible();
  await page.getByTestId('list-name').fill(name);
  await builder.getByLabel('General', { exact: true }).selectOption('Lord Kroak');
  await page.getByTestId('add-unit-0').selectOption('Kroxigor');
  await page.getByTestId('add-regiment').selectOption('Skink Starseer');
  await page.getByTestId('add-unit-1').selectOption('Skinks');
}

test('build, save, pick and start a list; it is still there after a reload', async ({ page }) => {
  const project = test.info().project.name;
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await buildList(page, NAME);
  await expect(page.getByTestId('list-points')).toHaveText('750 / 2000 pts · legal');
  await expect(page.getByTestId('list-problems')).toContainText('The list is legal');
  await page.screenshot({ path: `test-results/list-builder-${project}.png` });
  await page.getByTestId('save-list').click();
  await expect(page.getByTestId('saved-list')).toHaveCount(1);
  await expect(page.getByTestId('saved-list')).toContainText(NAME);
  await page.getByTestId('close-lists').click();

  await page.getByTestId('home-new-game').click();
  await page.getByTestId('pick-mine').selectOption({ label: NAME });
  await page.getByTestId('pick-theirs').selectOption({ label: 'Sylvaneth: Lords of the Clan' });
  await page.getByRole('radio', { name: 'Quick start' }).click();
  await page.screenshot({ path: `test-results/list-picker-${project}.png` });
  await page.getByTestId('start-new-game').click();
  await expect(page.getByTestId('board')).toBeVisible();
  await expect(page.locator('[data-unit-id] [data-model]').first()).toBeVisible();
  const record = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), GAME_KEY))!);
  expect(record.lists.map((l: { title: string }) => l.title)).toEqual([
    NAME,
    'Sylvaneth: Lords of the Clan',
  ]);
  // Lord Kroak, the Kroxigor, the Starseer, the Skinks and the Realmshaper Engine.
  await expect(page.locator('[data-unit-id^="0:"]')).toHaveCount(5);

  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await expect(page.getByTestId('continue-game')).toBeVisible();
  await page.getByTestId('home-new-game').click();
  await expect(page.getByTestId('pick-mine')).toHaveValue(record.lists[0].id);
  const saved = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), LISTS_KEY))!);
  expect(saved.v).toBe(1);
  expect(saved.lists.map((l: { title: string }) => l.title)).toEqual([NAME]);
  await page.getByTestId('setup-back').click();
  await page.getByTestId('continue-game').click();
  await expect(page.locator('[data-unit-id^="0:"]')).toHaveCount(5);
});

test('an illegal list shows why and cannot be started', async ({ page }) => {
  await page.goto('./?fast=1');
  await buildList(page, 'Seraphon – e2e illegal');
  await page.getByLabel('Battle tactic card 2').selectOption('Blazing Onslaught');
  await expect(page.getByTestId('list-points')).toContainText('not legal');
  await expect(page.getByTestId('list-problems')).toContainText(
    'The two battle tactic cards must differ.',
  );
  await page.getByTestId('save-list').click();
  await page.getByTestId('close-lists').click();
  await page.getByTestId('home-new-game').click();
  await page.getByTestId('pick-mine').selectOption({ label: 'Seraphon – e2e illegal (not legal)' });
  await expect(page.getByTestId('pick-problems')).toContainText(
    'Your list: The two battle tactic cards must differ.',
  );
  await expect(page.getByTestId('start-new-game')).toBeDisabled();
});

test('a new list can start from a built-in list of its faction', async ({ page }) => {
  await page.goto('./?fast=1');
  await page.getByTestId('open-lists').click();
  await page.getByTestId('new-list-sylvaneth').click();
  await page.getByTestId('list-name').fill('My Clan');
  const start = page.getByTestId('start-from-built-in');
  await expect(start.locator('option', { hasText: 'Seraphon' })).toHaveCount(0);
  await start.selectOption({ label: 'Sylvaneth: Lords of the Clan' });
  await expect(page.getByTestId('list-name')).toHaveValue('My Clan');
  await expect(page.getByTestId('list-problems')).toContainText('The list is legal');
  await page.getByTestId('save-list').click();
  await expect(page.getByTestId('saved-list')).toContainText('My Clan');
});
