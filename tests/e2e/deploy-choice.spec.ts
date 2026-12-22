/** Deployment (issue 224): the legal area is shaded, and the player picks what to deploy next. */
import { expect, test } from '@playwright/test';
import { startDeploy } from './helpers.js';

test('the legal area is shown and any regiment can be deployed next', async ({ page }, info) => {
  test.setTimeout(90_000);
  await startDeploy(page);
  const zone = page.getByTestId('deploy-zone');
  const title = page.getByTestId('place-panel').locator('.panel-title');
  // The Awakened Wyldwood goes first: it keeps 3" from enemy territory, and there is no choice.
  await expect(title).toHaveText('Deploy Awakened Wyldwood');
  await expect(zone).toHaveAttribute('data-gap', '3');
  const next = page.getByTestId('deploy-next');
  await expect(next).toHaveCount(0);
  await page.getByTestId('place-confirm').click();

  await expect(next).toBeVisible({ timeout: 20_000 });
  await expect(zone).toHaveAttribute('data-gap', '9');
  await expect(title).toHaveText('Deploy Alarielle the Everqueen');
  await expect(next.locator('optgroup')).not.toHaveCount(1);
  await next.selectOption({ label: 'Spirit of Durthu' });
  await expect(title).toHaveText('Deploy Spirit of Durthu');
  await expect(page.getByTestId('place-confirm')).toBeEnabled();
  await page.screenshot({ path: info.outputPath(`deploy-choice-${info.project.name}.png`) });
  await page.getByTestId('place-confirm').click();
  // Alarielle was not skipped: she is still there to pick on a later turn.
  await expect(next.locator('option', { hasText: 'Alarielle the Everqueen' })).toHaveCount(1, {
    timeout: 20_000,
  });
});
