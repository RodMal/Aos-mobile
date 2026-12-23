/** The result screen says why the game was won or lost (UX13). */
import { expect, test } from '@playwright/test';
import type { Action, Engine, GameState } from '../../src/engine/index.js';
import { startGame } from './helpers.js';

interface Hooks {
  __aosTest: {
    engine: Engine;
    chooseAction: (engine: Engine, state: GameState) => Action;
    game: {
      getState: () => { session: Record<string, unknown> & { state: GameState } };
      setState: (s: object) => void;
    };
  };
}

test('the end screen gives the margin, where the points came from and the round table', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await startGame(page, 'e2e=1&seed=2&side=0&fast=1&new=1');
  // The computer plays the whole game for both sides at once.
  await page.evaluate(() => {
    const { engine, chooseAction, game } = (window as unknown as Hooks).__aosTest;
    let state = engine.newGame(2);
    const history: object[] = [];
    for (let d = engine.decision(state); d; d = engine.decision(state)) {
      const action = chooseAction(engine, state);
      const next = engine.apply(state, action);
      history.push({ action, actor: d.player, before: state, events: next.events });
      state = next.state;
    }
    const { session } = game.getState();
    game.setState({ session: { ...session, state, history } });
  });
  const end = page.getByTestId('game-end');
  await expect(end).toBeVisible();
  await expect(page.getByTestId('end-headline')).toHaveText(/^You (won|lost) by \d+ points?, /);
  const story = page.getByTestId('end-story');
  for (const label of ['Objectives', 'Battle tactics', 'decided it', 'Your best unit'])
    await expect(story).toContainText(label);
  await expect(end.locator('.vp-table tbody tr')).toHaveCount(2);
  // Nothing runs off the side of a phone.
  const box = (await end.boundingBox())!;
  const table = (await end.locator('.vp-table').boundingBox())!;
  expect(table.x + table.width).toBeLessThanOrEqual(box.x + box.width);
  await page.screenshot({ path: `test-results/game-end-${info.project.name}.png` });
});
