/** Units that have fought this combat phase are dimmed, badged and marked in the roster. */
import { expect, test } from '@playwright/test';
import { minimalPlayerStep, startGame } from './helpers.js';

test('units that have fought are dimmed and marked', async ({ page }, info) => {
  test.setTimeout(240_000);
  await startGame(page);
  // A label with no clear spot is left out (`placeLabels`), as on a phone where units stand together
  // round an objective: look at a unit that has fought and has its label.
  // The label can go again as units pile in, so its unit is read at once and looked at when the
  // board has settled.
  const labels = page.locator('.label-group', { hasText: /fighting|fought/ });
  const hasFought = (id: string) => page.locator(`.unit.fought[data-unit-id="${id}"]`);
  let id: string | null = null;
  for (let i = 0; i < 1500 && id === null; i++) {
    id = await labels.evaluateAll((els) => els[0]?.getAttribute('data-label-for') ?? null);
    if (id !== null) {
      await page.waitForTimeout(500);
      if ((await hasFought(id).count()) === 0) id = null;
    } else if ((await minimalPlayerStep(page)) === null) await page.waitForTimeout(100);
  }
  expect(id).not.toBeNull();
  const fought = hasFought(id!);
  await expect(fought.locator('.model').first()).toHaveCSS('opacity', '0.4');
  await page.screenshot({ path: info.outputPath(`fought-${info.project.name}.png`) });
  await page.getByRole('button', { name: 'Roster' }).dispatchEvent('click');
  await expect(page.locator(`[data-roster-unit="${id}"].fought`)).toContainText(/fighting|fought/);
});
