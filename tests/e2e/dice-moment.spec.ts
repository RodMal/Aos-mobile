/** The dice moment (UX8): shown for a charge or a big spell, gone by itself or with a tap. */
import { expect, test } from '@playwright/test';
import { minimalPlayerStep, startGame } from './helpers.js';

test('a charge or a big spell rolls dice on screen, and a tap ends it', async ({ page }, info) => {
  test.setTimeout(120_000);
  // `dice=1` shows the dice although `fast=1` (tests) leaves them out.
  await startGame(page, 'seed=3&side=0&fast=1&new=1&dice=1');
  const moment = page.getByTestId('dice-moment');
  for (let i = 0; i < 1500 && !(await moment.isVisible()); i++) {
    if ((await minimalPlayerStep(page)) === null) await page.waitForTimeout(30);
  }
  await expect(moment).toBeVisible();
  await page.screenshot({ path: `test-results/dice-${info.project.name}.png` });
  // Gone by itself, or with the tap: the board takes the tap as usual.
  await page.mouse.move(5, 5);
  await page.mouse.down();
  await page.mouse.up();
  await expect(moment).toHaveCount(0, { timeout: 4000 });
});

test('the menu turns the dice off', async ({ page }) => {
  await startGame(page);
  await page.getByTestId('menu-button').click();
  await expect(page.getByTestId('dice-switch')).toBeChecked();
  await page.getByTestId('dice-switch').uncheck();
  expect(await page.evaluate(() => localStorage.getItem('aos.settings'))).toContain('"dice":false');
});
