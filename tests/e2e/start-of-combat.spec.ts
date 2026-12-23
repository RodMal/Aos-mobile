/**
 * Groundshaker and Armour Cruncher are offered in the start-of-combat window (R14). Venomite Swarm
 * and Ark of Sotek went with the old Seraphon battletome (D1a).
 */
import { expect, test } from '@playwright/test';
import { openPosition } from './positions.js';
import { takeReaction } from './helpers.js';

test('the start-of-combat window offers Groundshaker or Armour Cruncher before any fighter is picked', async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  // The NPC reaches this in about one game in a hundred.
  await openPosition(page, 116, (_engine, _s, d) =>
    d.kind === 'reaction' &&
    d.player === 0 &&
    d.trigger === 'start:combat' &&
    d.options.some((o) => o.ability === 'groundshaker' || o.ability === 'armourCruncherRoll')
      ? 'window'
      : null,
  );
  const prompt = page.getByTestId('reaction');
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText('before any unit fights');
  await page.screenshot({ path: `test-results/start-of-combat-${info.project.name}.png` });
  const clicked = prompt.locator('.react-btn, .react-only', { hasText: /Free$/ }).first();
  const label = (await clicked.textContent()) ?? '';
  await takeReaction(page, clicked);
  // Resolved before any fighter is picked: that row is no longer in the window as it was.
  await expect(
    page.getByTestId('reaction').locator('.react-btn, .react-only', { hasText: label }),
  ).toHaveCount(0);
});
