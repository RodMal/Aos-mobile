/** A reaction is a panel beside the board; it can be put away, and points out units. */
import { expect, test } from '@playwright/test';
import { isDesktop, minimalPlayerStep, startGame, usable } from './helpers.js';

test('a reaction leaves the board in view, can be put away, and highlights the picked unit', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await startGame(page);
  const reaction = page.getByTestId('reaction');
  let offered = false;
  for (let i = 0; i < 600 && !offered; i++) {
    if (await usable(reaction.locator('[data-reaction-unit]').first())) {
      offered = true;
      break;
    }
    if ((await minimalPlayerStep(page)) === null) await page.waitForTimeout(100);
  }
  expect(offered).toBe(true);
  // F2: the top bar names whose decision it is when it is not the player whose turn it is.
  if ((await page.getByTestId('turn').textContent()) === 'Your turn') {
    await expect(page.getByTestId('decider')).toHaveCount(0);
  } else {
    await expect(page.getByTestId('decider')).toHaveText('Your choice');
  }
  // The text names units, never bare ids.
  await expect(page.getByTestId('reaction-text')).not.toHaveText(/^\d+ /);
  // The panel leaves the board free: it does not lie over the middle of the table.
  const board = (await page.getByTestId('board').boundingBox())!;
  const panel = (await reaction.boundingBox())!;
  if (isDesktop()) expect(panel.x).toBeGreaterThanOrEqual(board.x + board.width - 1);
  else expect(panel.y).toBeGreaterThan(board.y + board.height * 0.3);
  // A unit picked in the panel is pointed out on the board.
  const chip = reaction.locator('[data-reaction-unit]').last();
  const id = (await chip.getAttribute('data-reaction-unit'))!;
  await chip.click();
  await expect(page.locator(`[data-unit-id="${id}"].flagged`)).toHaveCount(1);
  await expect(page.getByTestId('reaction-use')).toBeVisible();
  await page.screenshot({ path: `test-results/reaction-panel-${info.project.name}.png` });
  await reaction.getByTestId('reaction-see-map').click();
  await expect(reaction).toBeHidden();
  await expect(page.getByTestId('reaction-bar')).toBeVisible();
  await expect(page.locator(`[data-unit-id="${id}"].flagged`)).toHaveCount(1);
  await page.screenshot({ path: `test-results/reaction-peek-${info.project.name}.png` });
  // R19: the log opened on top of a waiting reaction does not hide it.
  await page.getByRole('button', { name: 'Log' }).click();
  await expect(page.getByTestId('log-list')).toBeVisible();
  const bar = page.getByTestId('reaction-bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('waiting');
  await page.screenshot({ path: `test-results/reaction-log-${info.project.name}.png` });
  // It is on top: the tap lands on it, brings the reaction back and closes the log.
  await page.getByTestId('reaction-reopen').click();
  await expect(reaction).toBeVisible();
  await expect(page.getByTestId('log-list')).toBeHidden();
});
