/**
 * Following the battle: the opponent's move trails, attack lines and kills on both sides, the turn's
 * recap and the speed setting (UX6, UX11).
 */
import { expect, test } from '@playwright/test';
import { minimalPlayerStep, startGame, usable } from './helpers.js';
import { openPosition } from './positions.js';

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

test("the player's own attack has an arrow, and what it destroyed is marked", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  // Just after an attack of the player's destroyed a unit, with the player to act again.
  await openPosition(page, 1, (_engine, state, d) => {
    const w = globalThis as { __dead?: number };
    const dead = Object.values(state.units).filter(
      (u) => u.owner === 1 && u.status === 'destroyed',
    ).length;
    const before = w.__dead ?? 0;
    w.__dead = dead;
    const mine = state.active === 0 && d.player === 0 && d.kind !== 'place';
    return dead > before && mine && /shooting|combat/.test(state.phase) ? 'kill' : null;
  });
  await expect(page.getByTestId('board')).toBeVisible();
  await expect(page.getByTestId('fall-label').first()).toContainText('destroyed');
  await expect(page.locator('[data-fall]').first()).toBeAttached();
  await expect(page.locator('[data-strike] .arrow.friendly').first()).toBeAttached();
  await page.screenshot({ path: `test-results/own-kill-${info.project.name}.png` });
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
