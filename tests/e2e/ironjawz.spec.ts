import { expect, test } from '@playwright/test';
import { openPosition } from './positions.js';

const KEY = 'aos-mobile:game';
const JAWZ = 'Ironjawz: Ironjawz Brawl';
const SYLVANETH = 'Sylvaneth: Lords of the Clan';

// IJ3: the new-game picker offers the Ironjawz list for either side, and a game starts with it
// (on each phone project and on desktop).
for (const side of [0, 1]) {
  test(`a game starts with Ironjawz as side ${side}`, async ({ page }) => {
    await page.goto('./?fast=1');
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('home-new-game').click();
    await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(0).click();
    const [first, second] = side === 0 ? [JAWZ, SYLVANETH] : [SYLVANETH, JAWZ];
    await page.getByTestId('pick-mine').selectOption({ label: first });
    await page.getByTestId('pick-theirs').selectOption({ label: second });
    await page.getByTestId('start-new-game').click();
    await expect(page.getByTestId('board')).toBeVisible();
    const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
    expect(rec.lists[side].id).toBe('ironjawz-ironjawz-brawl');
    expect(rec.lists[side].faction).toBe('ironjawz');
    await page.screenshot({
      path: `test-results/ij-start-${side}-${test.info().project.name}.png`,
    });
  });
}

type Stop = Parameters<typeof openPosition>[2];

const LISTS: [string, string] = ['ironjawz-ironjawz-brawl', 'sylvaneth-lords-of-the-clan'];
const stopAt = (source: string) => new Function(`return (${source})`)() as Stop;

// IJ4: Mighty Destroyers is a button on a unit in the hero phase, and opens its 3" move.
test('Mighty Destroyers moves a unit in the hero phase', async ({ page }, info) => {
  test.setTimeout(180_000);
  const ready = `(engine, s, d) =>
    d.kind === 'main' && d.phase === 'hero' && d.player === 0 && s.active === 0
      ? (Object.values(s.units).find(
          (u) =>
            u.owner === 0 &&
            engine.unitOptions(s, u.id).some((o) => o.abilityId === 'a85a-85d4-514a-44a3'),
        )?.id ?? null)
      : null`;
  const pos = await openPosition(page, 1, stopAt(ready), { lists: LISTS });
  await page.locator(`[data-ready-unit="${pos.note}"]`).first().click();
  const panel = page.getByTestId('unit-panel');
  await panel.locator('[data-ability="a85a-85d4-514a-44a3"]').click();
  await expect(page.getByTestId('ability-panel')).toBeVisible();
  await page.screenshot({ path: `test-results/ij-destroyers-${info.project.name}.png` });
  await page.getByTestId('ability-confirm').click();
  await expect(page.getByTestId('place-panel')).toBeVisible();
  await page.screenshot({ path: `test-results/ij-destroyers-move-${info.project.name}.png` });
});
