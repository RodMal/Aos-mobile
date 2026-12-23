/** Units that have fought this combat phase are dimmed, badged and marked in the roster. */
import { expect, test } from '@playwright/test';
import { minimalPlayerStep, startGame } from './helpers.js';

test('units that have fought are dimmed and marked', async ({ page }, info) => {
  test.setTimeout(240_000);
  await startGame(page);
  // A label with no clear spot is left out (`placeLabels`), as on a phone where units stand together
  // round an objective: look at a unit that has fought and has its label.
  const label = page.locator('.label-group', { hasText: /fighting|fought/ }).first();
  let seen = false;
  for (let i = 0; i < 1500 && !seen; i++) {
    seen = (await label.count()) > 0;
    if (!seen && (await minimalPlayerStep(page)) === null) await page.waitForTimeout(100);
  }
  expect(seen).toBe(true);
  const id = (await label.getAttribute('data-label-for'))!;
  const fought = page.locator(`.unit.fought[data-unit-id="${id}"]`);
  await expect(fought.locator('.model').first()).toHaveCSS('opacity', '0.4');
  await page.screenshot({ path: info.outputPath(`fought-${info.project.name}.png`) });
  await page.getByRole('button', { name: 'Roster' }).dispatchEvent('click');
  await expect(page.locator(`[data-roster-unit="${id}"].fought`)).toContainText(/fighting|fought/);
});
