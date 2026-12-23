/** The score's story as it happens (UX14): what the turn is worth, what it missed, double turns. */
import { expect, test } from '@playwright/test';
import { minimalPlayerStep, startGame } from './helpers.js';
import { openPosition } from './positions.js';

test('the end phase says what ending the turn scores', async ({ page }, info) => {
  test.setTimeout(120_000);
  const position = await openPosition(page, 1, (_engine, s, d) =>
    d.kind === 'main' && d.player === 0 && d.phase === 'end' && s.round === 2 ? 'end' : null,
  );
  const line = page.getByTestId('score-now');
  await expect(line).toContainText(/Ending your turn scores \d+ points?/);
  const points = Number(/(\d+) points?/.exec((await line.textContent())!)![1]);
  await page.screenshot({ path: `test-results/score-now-${info.project.name}.png` });
  await page.getByTestId('end-phase').click();
  const before = position.state.players[0].vp;
  await expect(page.getByTestId('vp-you')).toHaveText(String(before + points));
});

test("the player's own summary names the battle tactics not scored", async ({ page }, info) => {
  test.setTimeout(120_000);
  await startGame(page, 'seed=5&side=0&fast=1&new=1&summary=1');
  const summary = page.getByTestId('turn-summary');
  for (let i = 0; i < 800 && !(await summary.isVisible()); i++) {
    if ((await minimalPlayerStep(page, { keepSummary: true })) === null)
      await page.waitForTimeout(50);
  }
  await expect(summary).toContainText('your turn');
  await expect(page.getByTestId('turn-missed')).toContainText('Not scored: ');
  await page.screenshot({ path: `test-results/turn-missed-${info.project.name}.png` });
});

test('two turns in a row are announced, and marked in the top bar', async ({ page }, info) => {
  test.setTimeout(120_000);
  await openPosition(page, 8, (_engine, s, d) =>
    s.seizedThisRound === 1 && s.turnIndex === 0 && s.active === 1 && d.player === 0
      ? 'double'
      : null,
  );
  await expect(page.getByTestId('double-turn')).toContainText('take two turns in a row');
  await expect(page.getByTestId('turn')).toHaveAttribute('data-double', 'true');
  const mark = await page
    .getByTestId('turn')
    .evaluate((el) => getComputedStyle(el, '::after').content);
  expect(mark).toBe('" ×2"');
  await page.screenshot({ path: `test-results/double-turn-${info.project.name}.png` });
  // It goes by itself; the mark in the top bar stays for the turn.
  await expect(page.getByTestId('double-turn')).toHaveCount(0, { timeout: 8000 });
});
