/** Fewer questions (UX4): one for all rage dice, "Don't ask again this phase" and the setting. */
import { expect, test, type Page } from '@playwright/test';
import { startGame } from './helpers.js';
import { openPosition } from './positions.js';

/** The actions of the saved game from `from` on. */
async function played(page: Page, from: number): Promise<unknown[]> {
  return page.evaluate(
    (n) => JSON.parse(localStorage.getItem('aos-mobile:game')!).actions.slice(n),
    from,
  );
}

test('damage on several units is one question about rage dice', async ({ page }, info) => {
  test.setTimeout(120_000);
  // Two of the player's units take damage at once: the engine asks about each in turn.
  const position = await openPosition(page, 1, (engine, s, d) => {
    const asks = (st: typeof s) => {
      const x = engine.decision(st);
      return x?.kind === 'reaction' && x.player === 0
        ? x.options.find((o) => o.ability === 'fightThroughThePain')?.unit
        : undefined;
    };
    if (d.kind !== 'reaction' || d.player !== 0 || !asks(s)) return null;
    return asks(engine.apply(s, { t: 'pass' }).state) ? 'several' : null;
  });
  const prompt = page.getByTestId('reaction');
  await expect(prompt).toBeVisible();
  expect(await page.getByTestId('pain-damage').count()).toBeGreaterThan(1);
  await page.screenshot({ path: `test-results/rage-dice-${info.project.name}.png` });
  await page.getByTestId('pain-skip').click();
  await expect
    .poll(async () => (await played(page, position.actions.length)).slice(0, 2))
    .toEqual([{ t: 'pass' }, { t: 'pass' }]);
});

test('a reaction can be turned down for the whole phase', async ({ page }) => {
  test.setTimeout(120_000);
  // All-out Defence is offered again in the same phase once it has been turned down.
  const position = await openPosition(page, 1, (engine, s, d) => {
    const offered = (x: typeof d | null) =>
      x?.kind === 'reaction' &&
      x.player === 0 &&
      x.options.every((o) => o.command === 'allOutDefence');
    if (!offered(d) || s.phase !== 'combat') return null;
    return offered(engine.decision(engine.apply(s, { t: 'pass' }).state)) ? 'again' : 'once';
  });
  expect(position.state.phase).toBe('combat');
  await page.getByTestId('reaction-mute').click();
  await expect
    .poll(async () => (await played(page, position.actions.length))[0])
    .toEqual({ t: 'pass' });
  // Whatever is asked next, it is not that again.
  await page.waitForTimeout(500);
  const next = page.getByTestId('reaction').getByRole('button', { name: /^All-out Defence/ });
  const other = page.getByTestId('reaction').locator('.react-btn');
  if (await next.isVisible()) expect(await other.count()).toBeGreaterThan(1);
});

test('the menu can ask about every reaction, and remembers it', async ({ page }) => {
  await startGame(page);
  await page.getByTestId('menu-button').click();
  const every = page.getByTestId('ask-every');
  await expect(every).not.toBeChecked();
  await every.check();
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem('aos.settings'))).toContain(
    '"askEvery":true',
  );
});
