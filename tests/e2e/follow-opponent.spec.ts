/** Following the opponent (UX6): move trails, attack lines, the turn's recap and the speed setting. */
import { expect, test } from '@playwright/test';
import { minimalPlayerStep, startGame, usable } from './helpers.js';

test("the opponent's moves leave trails, and its turn ends with what it did", async ({
  page,
}, info) => {
  test.setTimeout(150_000);
  await startGame(page, 'seed=5&side=0&fast=1&new=1&summary=1');
  const trails = page.locator('[data-trail]');
  const strikes = page.locator('[data-strike]');
  const recap = page.getByTestId('turn-recap');
  const seen = { trail: false, strike: false, recap: false };
  for (let i = 0; i < 2500 && !(seen.trail && seen.strike && seen.recap); i++) {
    if (!seen.trail && (await trails.count()) > 1) {
      seen.trail = true;
      await page.screenshot({ path: `test-results/trails-${info.project.name}.png` });
    }
    if (!seen.strike && (await strikes.count()) > 0) {
      seen.strike = true;
      await page.screenshot({ path: `test-results/strike-${info.project.name}.png` });
    }
    if (await recap.isVisible()) {
      if (!seen.recap) {
        seen.recap = true;
        await expect(recap.locator('p').first()).not.toBeEmpty();
        await page.screenshot({ path: `test-results/recap-${info.project.name}.png` });
      }
    }
    if (await usable(page.getByTestId('turn-summary-close'))) {
      await page.getByTestId('turn-summary-close').click();
      continue;
    }
    if ((await minimalPlayerStep(page)) === null) await page.waitForTimeout(20);
  }
  expect(seen).toEqual({ trail: true, strike: true, recap: true });
});

test("the opponent's speed is set in the menu", async ({ page }) => {
  await startGame(page);
  await page.getByTestId('menu-button').click();
  await expect(page.getByTestId('pace-normal')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('pace-slow').click();
  await expect(page.getByTestId('pace-slow')).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => localStorage.getItem('aos.settings'))).toContain(
    '"pace":"slow"',
  );
});
