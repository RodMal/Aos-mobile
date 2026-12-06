/**
 * M5m: at game end the NPC worker learns from the game and the memory is stored on the device
 * under `aos.npc.memory`; the menu says so and offers no reset.
 */
import { expect, test, type Page } from '@playwright/test';
import { startGame } from './helpers.js';

interface GameHook {
  getState(): { session: { state: object } };
  setState(p: object): void;
}

async function finishGame(page: Page): Promise<void> {
  await page.evaluate(() => {
    const game = (window as unknown as { __aosTest: { game: GameHook } }).__aosTest.game;
    const { session } = game.getState();
    game.setState({ session: { ...session, state: { ...session.state, winner: 1 } } });
  });
}

const memory = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem('aos.npc.memory');
    return raw ? (JSON.parse(raw) as { games: unknown[]; npcVersion: number }) : null;
  });

test('a finished game leaves an NPC memory on the device', async ({ page }) => {
  await startGame(page, 'e2e=1&seed=5&side=0&fast=1&new=1');
  expect(await memory(page)).toBeNull();
  // The record of the game names the NPC and the memory it started with.
  const stamp = await page.evaluate(() => {
    const raw = localStorage.getItem('aos-mobile:game');
    return raw ? (JSON.parse(raw) as { npc?: { version: number; memoryHash: string } }).npc : null;
  });
  expect(stamp?.memoryHash).toMatch(/^[0-9a-f]{8}$/);

  await finishGame(page);
  await expect.poll(async () => (await memory(page))?.games.length ?? 0).toBe(1);

  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByTestId('npc-memory-note')).toContainText('1 remembered');
  // The memory is never reset: no control for it.
  await expect(page.getByRole('button', { name: /reset|forget|clear/i })).toHaveCount(0);
  await page.getByTestId('npc-memory-note').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('npc-memory-note')).toBeInViewport();
  await page.waitForTimeout(400); // the drawer's slide-in
  await page.screenshot({ path: `test-results/npc-memory-${test.info().project.name}.png` });
});
