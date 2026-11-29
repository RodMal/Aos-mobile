/**
 * M5p: a finished game is queued in the outbox and POSTed to the (mocked) game store; with the
 * service offline the record stays queued. No live service is ever called.
 */
import { expect, test, type Page } from '@playwright/test';
import { startGame } from './helpers.js';

interface GameHook {
  getState(): { session: { state: object } };
  setState(p: object): void;
}

const URL = 'https://games.test/games';

async function finishGame(page: Page): Promise<void> {
  await page.evaluate(() => {
    const game = (window as unknown as { __aosTest: { game: GameHook } }).__aosTest.game;
    const { session } = game.getState();
    game.setState({ session: { ...session, state: { ...session.state, winner: 0 } } });
  });
}

const outbox = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('aos.games.outbox') ?? '[]') as unknown[]);

test.beforeEach(async ({ page }) => {
  await page.addInitScript((u) => {
    (window as unknown as { __aosGamesUrl: string }).__aosGamesUrl = u;
  }, URL);
});

test('a finished game is posted and the outbox empties', async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  await page.route(URL, async (route) => {
    bodies.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({ status: 200, body: '{}' });
  });
  await startGame(page, 'e2e=1&seed=5&side=0&fast=1&new=1');
  await finishGame(page);
  await expect.poll(() => bodies.length).toBe(1);
  expect(Object.keys(bodies[0]!).sort()).toEqual(
    ['deviceId', 'npcVersion', 'record', 'rulesVersion', 'schemaVersion'].sort(),
  );
  await expect.poll(() => outbox(page)).toEqual([]);

  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByTestId('upload-note')).toContainText('sent anonymously');
  await page.screenshot({ path: `test-results/upload-${test.info().project.name}.png` });
});

test('with the service offline the record stays queued', async ({ page }) => {
  let calls = 0;
  await page.route(URL, async (route) => {
    calls++;
    await route.abort('connectionrefused');
  });
  await startGame(page, 'e2e=1&seed=5&side=0&fast=1&new=1');
  await finishGame(page);
  await expect.poll(() => calls).toBeGreaterThan(0);
  expect(await outbox(page)).toHaveLength(1);
});
