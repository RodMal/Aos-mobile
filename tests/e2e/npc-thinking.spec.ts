/**
 * While the NPC thinks (the test-only `think=` makes its worker busy for a while) the page
 * stays alive: the top bar says "Thinking…", frames keep advancing and a pan moves the board.
 */
import { expect, test } from '@playwright/test';
import { boardPoint, drag, minimalPlayerStep, modelCentre, startGame } from './helpers.js';

test('the board stays responsive while the NPC thinks', async ({ page }) => {
  await startGame(page, 'seed=5&side=0&new=1&e2e&npc=champion&think=1500');
  const thinking = page.getByTestId('thinking');
  await expect
    .poll(
      async () => {
        if (await thinking.isVisible()) return true;
        await minimalPlayerStep(page);
        return false;
      },
      { timeout: 60_000, intervals: [50] },
    )
    .toBe(true);

  // Frames keep advancing on the main thread.
  const frames = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let n = 0;
        const tick = (): void => {
          n++;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        setTimeout(() => resolve(n), 400);
      }),
  );
  expect(frames).toBeGreaterThan(10);

  // A pan moves the board while the NPC is still thinking.
  const anchor = await modelCentre(page, '0:0', 0);
  const p = await boardPoint(page);
  await drag(page, p, { x: p.x + 60, y: p.y + 40 });
  const moved = await modelCentre(page, '0:0', 0);
  expect(Math.abs(moved.x - anchor.x) + Math.abs(moved.y - anchor.y)).toBeGreaterThan(20);

  await expect(thinking).toBeHidden({ timeout: 10_000 });
});
