/** Hero-phase Awakened Wyldwoods: tap the Wyldwood, Use, place the new piece. */
import { expect, test } from '@playwright/test';
import type { isFactionTerrainUnit, unitDistance } from '../../src/engine/index.js';
import { selectFromRoster, startGame, tapAt } from './helpers.js';
import { openPosition } from './positions.js';

interface Hooks {
  isFactionTerrainUnit: typeof isFactionTerrainUnit;
  unitDistance: typeof unitDistance;
}

test('a further Awakened Wyldwood is set up in the hero phase through the place flow', async ({
  page,
}, info) => {
  await startGame(page);
  await selectFromRoster(page, '0:terrain');
  // Pieces 2 and 3 are offered, each with its shape and size; the player picks piece 3.
  const options = page.locator('[data-ability="awakened-wyldwood-setup"]');
  await expect(options).toHaveCount(2);
  await expect(options.first()).toContainText('piece 2');
  await expect(options.first().getByTestId('piece-shape')).toBeVisible();
  await expect(options.last()).toContainText('piece 3');
  await options.last().click();
  const panel = page.getByTestId('ability-panel');
  await expect(panel).toContainText('Awakened Wyldwood');
  await expect(panel).toContainText('piece 3');
  await panel.getByTestId('ability-confirm').click();
  await expect(page.getByTestId('place-panel')).toBeVisible();
  await page.screenshot({ path: info.outputPath(`wyldwood-${info.project.name}.png`) });
  // Turning the piece in and out of legal spots never moves the buttons (issue 231).
  const turn = page.getByRole('button', { name: '+15°' });
  const turnBox = await turn.boundingBox();
  const confirmBox = await page.getByTestId('place-confirm').boundingBox();
  for (let k = 0; k < 24; k++) {
    await turn.click();
    expect(await turn.boundingBox()).toEqual(turnBox);
    expect(await page.getByTestId('place-confirm').boundingBox()).toEqual(confirmBox);
  }
  await page.getByTestId('place-confirm').click();
  await expect(page.locator('[data-unit-id="0:wyldwood2"]')).toHaveCount(1);
  // Once per hero phase: the option is gone.
  await selectFromRoster(page, '0:terrain');
  await expect(page.locator('[data-ability="awakened-wyldwood-setup"]')).toHaveCount(0);
});

test('a model standing on an Awakened Wyldwood is drawn above it and a tap picks the model', async ({
  page,
}, info) => {
  // A piece set up during the game comes after every unit in the game's own order.
  const position = await openPosition(page, 1, (engine, state, d) => {
    if (d.kind !== 'main' || d.player !== 0) return null;
    const { isFactionTerrainUnit, unitDistance } = (window as unknown as { __aosTest: Hooks })
      .__aosTest;
    const units = state.unitOrder
      .map((id) => state.units[id]!)
      .filter((u) => u.status === 'battlefield');
    for (const [i, wood] of units.entries()) {
      if (!isFactionTerrainUnit(engine.scenario, wood)) continue;
      const on = units
        .slice(0, i)
        .find(
          (u) =>
            u.models.length === 1 &&
            !isFactionTerrainUnit(engine.scenario, u) &&
            unitDistance(engine.scenario, wood, u) === 0,
        );
      if (on) return `${wood.id} ${on.id}`;
    }
    return null;
  });
  const [wood, model] = position.note.split(' ') as [string, string];
  const base = page.locator(`[data-unit-id="${model}"]`);
  await expect(base).toHaveCount(1);
  const above = await base.evaluate((el, woodId) => {
    const under = document.querySelector(`[data-unit-id="${woodId}"]`)!;
    return Boolean(under.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  }, wood);
  expect(above).toBe(true);
  await page.screenshot({ path: info.outputPath(`on-wyldwood-${info.project.name}.png`) });
  const box = (await base.locator('.model').boundingBox())!;
  await tapAt(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await expect(base).toHaveClass(/selected/);
});
