import { expect, test } from '@playwright/test';
import { startGame } from './helpers.js';

const KEY = 'aos-mobile:game';

test('picking Bloodstained Coasts in the new-game form starts on its battlefield and persists', async ({
  page,
}) => {
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();

  await page.getByTestId('home-new-game').click();
  const picker = page.getByTestId('pick-battleplan');
  await expect(picker).toBeVisible();
  await expect(picker).toHaveValue('into-the-fire');
  await expect(picker.locator('option')).toHaveText([
    'Into the Fire',
    'Bloodstained Coasts',
    'Avalanche of Ash',
    'Caverns of Slaughter',
    "What's Yours Is Ours",
    'Hidden Under Ash-Clouds',
    'Warped Ruins',
    'Curse of the Gnaw',
    'Seize the Embers',
    'Treacherous Ground',
    'Escape from the Coast',
    'Power of the Realms',
  ]);

  await picker.selectOption('bloodstained-coasts');
  await page.getByTestId('pick-mine').selectOption({ label: 'Sylvaneth: Lords of the Clan' });
  await page.getByTestId('pick-theirs').selectOption({ label: 'Sylvaneth: Lords of the Clan' });
  await page.getByRole('radio', { name: 'Quick start' }).click();
  await page.getByTestId('start-new-game').click();

  await expect(page.getByTestId('board')).toBeVisible();
  // Bloodstained Coasts has 6 objectives (unlike Into the Fire's 5) and 8 terrain features.
  await expect(page.locator('[data-objective]')).toHaveCount(6);
  await expect(page.locator('[data-objective="sun-seekers-2"]')).toBeVisible();
  await expect(page.locator('[data-terrain]')).toHaveCount(8);

  const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
  expect(rec.battleplan).toBe('bloodstained-coasts');

  // Reloading keeps Bloodstained Coasts selected in the new-game form.
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await page.getByTestId('home-new-game').click();
  await expect(page.getByTestId('pick-battleplan')).toHaveValue('bloodstained-coasts');
});

test('picking Power of the Realms reaches its battlefield with primary objective and terrain', async ({
  page,
}) => {
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();

  await page.getByTestId('home-new-game').click();
  await page.getByTestId('pick-battleplan').selectOption('power-of-the-realms');
  await page.getByTestId('pick-mine').selectOption({ label: 'Sylvaneth: Lords of the Clan' });
  await page.getByTestId('pick-theirs').selectOption({ label: 'Sylvaneth: Lords of the Clan' });
  await page.getByRole('radio', { name: 'Quick start' }).click();
  await page.getByTestId('start-new-game').click();

  await expect(page.getByTestId('board')).toBeVisible();
  await expect(page.locator('[data-objective]')).toHaveCount(5);
  await expect(page.locator('[data-objective="sun-seekers"][data-primary="true"]')).toBeVisible();
  await expect(page.locator('[data-terrain]')).toHaveCount(8);
});

test('picking Hidden Under Ash-Clouds reaches its battlefield with objectives and terrain', async ({
  page,
}) => {
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();

  await page.getByTestId('home-new-game').click();
  await page.getByTestId('pick-battleplan').selectOption('hidden-under-ash-clouds');
  await page.getByTestId('pick-mine').selectOption({ label: 'Sylvaneth: Lords of the Clan' });
  await page.getByTestId('pick-theirs').selectOption({ label: 'Sylvaneth: Lords of the Clan' });
  await page.getByRole('radio', { name: 'Quick start' }).click();
  await page.getByTestId('start-new-game').click();

  await expect(page.getByTestId('board')).toBeVisible();
  await expect(page.locator('[data-objective]')).toHaveCount(5);
  await expect(page.locator('[data-objective="scions-of-the-comet"]')).toBeVisible();
  await expect(page.locator('[data-terrain]')).toHaveCount(8);
});

test('the battleplan rules and the type of every objective can be read in the game', async ({
  page,
}, info) => {
  await startGame(page, 'seed=5&side=0&fast=1&new=1&battleplan=curse-of-the-gnaw');
  // Each objective is named by its type on the board (issue 225).
  await expect(page.locator('[data-objective-name="golden-lions"] text')).toHaveText(
    'Golden Lions',
  );
  await expect(page.locator('[data-objective-name="heldenhain"] text')).toHaveText('Heldenhain');
  await page.screenshot({ path: info.outputPath(`objectives-${info.project.name}.png`) });
  await page.getByTestId('menu-button').click();
  await page.getByTestId('open-battleplan').click();
  const drawer = page.getByTestId('battleplan');
  await expect(drawer).toContainText('Curse of the Gnaw');
  await expect(drawer).toContainText('3 VP if you control the Golden Lions objective');
  await expect(drawer).toContainText('Echoes of Blight City');
  await expect(drawer.getByTestId('battleplan-now')).toContainText('Instability level: 1');
  await expect(drawer.getByTestId('objective-list').locator('li')).toHaveCount(4);
  await page.screenshot({ path: info.outputPath(`battleplan-${info.project.name}.png`) });
});
