/**
 * M5p, RG4: a finished game is queued on the device and POSTed to the (mocked) game store only once
 * the player agrees; with the service offline it stays queued. No live service is ever called.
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
    game.setState({
      session: { ...session, state: { ...session.state, winner: 0, status: 'ended' } },
    });
  });
}

const outbox = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('aos.games.outbox') ?? '[]') as unknown[]);

test.beforeEach(async ({ page }) => {
  await page.addInitScript((u) => {
    (window as unknown as { __aosGamesUrl: string }).__aosGamesUrl = u;
  }, URL);
});

const agree = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('aos.games.share', 'on'));

test('nothing is sent until the player agrees; then the game is, and the outbox empties', async ({
  page,
}) => {
  const bodies: Record<string, unknown>[] = [];
  await page.route(URL, async (route) => {
    bodies.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({ status: 200, body: '{}' });
  });
  await startGame(page, 'e2e=1&seed=5&side=0&fast=1&new=1');
  await finishGame(page);
  const question = page.getByTestId('share-question');
  await expect(question).toBeVisible();
  await expect(question.getByTestId('share-yes')).toBeInViewport();
  await page.screenshot({ path: `test-results/share-${test.info().project.name}.png` });
  expect(await outbox(page)).toHaveLength(1);
  expect(bodies).toEqual([]);

  await question.getByTestId('share-yes').click();
  await expect(question).toBeHidden();
  await expect.poll(() => bodies.length).toBe(1);
  expect(Object.keys(bodies[0]!).sort()).toEqual(
    ['deviceId', 'npcVersion', 'record', 'rulesVersion', 'schemaVersion'].sort(),
  );
  await expect.poll(() => outbox(page)).toEqual([]);
});

test('the menu has the switch and the delete button, and sends nothing by itself', async ({
  page,
}) => {
  const methods: string[] = [];
  await page.route(URL, async (route) => {
    methods.push(route.request().method());
    await route.fulfill({ status: 200, body: '{}' });
  });
  await startGame(page, 'e2e=1&seed=5&side=0&fast=1&new=1');
  await page.getByRole('button', { name: 'Menu' }).click();
  const section = page.getByTestId('shared-games');
  await expect(section.getByTestId('share-switch')).not.toBeChecked();
  await expect(section.getByTestId('save-games')).toBeDisabled();
  await section.getByTestId('share-switch').check();
  await section.getByTestId('share-switch').uncheck();
  await section.getByTestId('delete-shared').click();
  await expect.poll(() => methods).toEqual(['DELETE']);
  await page.screenshot({ path: `test-results/upload-${test.info().project.name}.png` });
  await page.getByTestId('resume').click();

  await finishGame(page);
  // Already answered in the menu, so not asked again; the game stays here.
  await expect(page.getByTestId('game-end')).toBeVisible();
  await expect(page.getByTestId('share-question')).toBeHidden();
  expect(await outbox(page)).toHaveLength(1);
  expect(methods).toEqual(['DELETE']);
});

test('with the service offline the record stays queued', async ({ page }) => {
  let calls = 0;
  await agree(page);
  await page.route(URL, async (route) => {
    calls++;
    await route.abort('connectionrefused');
  });
  await startGame(page, 'e2e=1&seed=5&side=0&fast=1&new=1');
  await finishGame(page);
  await expect.poll(() => calls).toBeGreaterThan(0);
  expect(await outbox(page)).toHaveLength(1);
});
