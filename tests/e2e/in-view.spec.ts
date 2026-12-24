/** The second creative review's fixes 4 to 6: units in view, a charge's odds, no pop-ups. */
import { expect, test, type Page } from '@playwright/test';
import { drag, isDesktop, startGame, tapAt } from './helpers.js';
import { openPosition } from './positions.js';

/** How many of the player's models lie on the part of the board that nothing covers. */
async function ownModelsInView(page: Page): Promise<{ seen: number; all: number }> {
  return page.evaluate((desktop) => {
    const board = document.querySelector('[data-testid="board"]')!.getBoundingClientRect();
    const sheet = document.querySelector('.sheet-body')!.getBoundingClientRect();
    const bottom = desktop ? board.bottom : sheet.top;
    const models = Array.from(
      document.querySelectorAll('.layer-units:not(.layer-scenery) [data-unit-id^="0:"] .model'),
    );
    const seen = models.filter((m) => {
      const r = m.getBoundingClientRect();
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
      return x >= board.left && x <= board.right && y >= board.top && y <= bottom;
    });
    return { seen: seen.length, all: models.length };
  }, isDesktop());
}

test('a phase opens with the units that can act in view', async ({ page }, info) => {
  await startGame(page);
  // Go and look at an enemy unit up close.
  await page.getByRole('button', { name: 'Roster' }).click();
  await page.locator('[data-roster-unit^="1:"]:not([disabled])').last().click();
  await page.getByTestId('unit-panel').getByRole('button', { name: 'Close' }).click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  const away = await ownModelsInView(page);
  expect(away.seen).toBeLessThan(away.all);
  await page.getByTestId('end-phase').click();
  await expect(page.getByTestId('phase').locator('[aria-current="step"]')).toHaveText('Movement');
  await expect
    .poll(async () => {
      const { seen, all } = await ownModelsInView(page);
      return all - seen;
    })
    .toBe(0);
  await page.screenshot({ path: `test-results/phase-opens-${info.project.name}.png` });
});

test('a charge shows the roll it needs and its chance before the dice', async ({ page }, info) => {
  const { note } = await openPosition(page, 5, (engine, s, d) => {
    if (d.kind !== 'main' || d.player !== 0 || d.phase !== 'charge') return null;
    const unit = Object.values(s.units).find(
      (u) => u.owner === 0 && engine.unitOptions(s, u.id).some((o) => o.t === 'charge'),
    );
    return unit?.id ?? null;
  });
  await page.locator(`[data-ready-unit="${note}"]`).click();
  const charge = page.locator('[data-action="charge"]');
  await expect(charge.getByTestId('charge-odds')).toHaveText(
    /^(Needs \d+ or more, (over |under )?\d+%|Out of reach)$/,
  );
  await expect(page.getByTestId('charge-reach')).toContainText(/D6\. (Reaches|No enemy)/);
  await page.screenshot({ path: `test-results/charge-odds-${info.project.name}.png` });
});

test('the choices before the first turn leave the board in view and usable', async ({
  page,
}, info) => {
  await page.goto('./?seed=5&side=0&fast=1&new=1');
  const clear = async (testId: string) => {
    const panel = page.getByTestId(testId);
    await expect(panel).toBeVisible();
    await expect(page.locator('.modal-wrap')).toHaveCount(0);
    const board = (await page.getByTestId('board').boundingBox())!;
    const box = (await panel.boundingBox())!;
    if (isDesktop()) expect(box.x).toBeGreaterThanOrEqual(board.x + board.width - 1);
    else expect(box.y).toBeGreaterThan(board.y + board.height * 0.4);
    await page.screenshot({ path: `test-results/panel-${testId}-${info.project.name}.png` });
    return board;
  };
  const board = await clear('alarielle-season');
  // The board still moves under a finger while the question waits.
  const from = { x: board.x + board.width / 2, y: board.y + board.height * 0.3 };
  await drag(page, from, { x: from.x + 30, y: from.y + 30 });
  await expect(page.getByTestId('alarielle-season')).toBeVisible();
  await page.locator('[data-season="reaping"]').click();

  // A tap on an outlined Hero picks it out, and is asked about before it counts.
  await clear('fugitive');
  const hero = page.locator('.unit.flagged .model, [data-unit-id].flagged .model').first();
  const at = (await hero.boundingBox())!;
  await tapAt(page, { x: at.x + at.width / 2, y: at.y + at.height / 2 });
  await page.getByTestId('fugitive-confirm').click();
  await expect(page.getByTestId('fugitive')).toHaveCount(0);

  await clear('priority');
  await page.getByRole('button', { name: 'Take first turn' }).click();
  await expect(page.getByTestId('priority')).toHaveCount(0);
});
