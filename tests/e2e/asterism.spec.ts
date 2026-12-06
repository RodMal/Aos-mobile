/**
 * Seraphon: Will of the Old Ones (D1; the old book's The Great Plan) is asked before round 1, and
 * asks once: the picked asterism is witnessed for the battle.
 */
import { expect, test } from '@playwright/test';

const EYE_OF_TEPOK = 'a880-a12a-f46f-2823';

test('Will of the Old Ones: pick the asterism to witness, once per battle', async ({
  page,
}, info) => {
  await page.goto('./?e2e=1&seed=5&side=1&fast=1&new=1');
  const prompt = page.getByTestId('asterism');
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText('Will of the Old Ones');
  await expect(prompt.locator('[data-asterism]')).toHaveCount(4);
  await page.screenshot({ path: info.outputPath(`will-of-the-old-ones-${info.project.name}.png`) });
  await prompt.locator(`[data-asterism="${EYE_OF_TEPOK}"]`).click();
  await expect(prompt).toBeHidden();
  const witnessed = await page.evaluate(
    () =>
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      (window as any).__aosTest.game.getState().session.state.asterisms?.[1]?.prophesied ?? [],
  );
  expect(witnessed).toEqual([EYE_OF_TEPOK]);
  // The fugitive, the first turn and the rest of the start may follow; the asterism is not
  // asked again.
  const popup = page.locator('.modal-wrap');
  await page.waitForTimeout(800);
  for (let i = 0; i < 30 && (await popup.isVisible().catch(() => false)); i++) {
    await expect(prompt).toHaveCount(0);
    if (
      await page
        .locator('[data-fugitive]')
        .first()
        .isVisible()
        .catch(() => false)
    ) {
      await page.locator('[data-fugitive]').first().click();
    } else if (
      await page
        .getByTestId('priority')
        .isVisible()
        .catch(() => false)
    ) {
      await page.getByTestId('priority').getByRole('button', { name: 'Take first turn' }).click();
    } else {
      await popup
        .getByRole('button', { name: /^(Pass|Skip)$/ })
        .first()
        .click();
    }
    await page.waitForTimeout(500);
  }
  await expect(prompt).toHaveCount(0);
});
