import { expect, test } from '@playwright/test';
import { openPosition } from './positions.js';

const KEY = 'aos-mobile:game';
const ID = 'Idoneth Deepkin: Akhelian Beastmasters';
const SYLVANETH = 'Sylvaneth: Lords of the Clan';

// ID3: the new-game picker offers the Idoneth list for either side, and a game
// starts with it (on each phone project and on desktop).
for (const side of [0, 1]) {
  test(`a game starts with Idoneth Deepkin as side ${side}`, async ({ page }) => {
    await page.goto('./?fast=1');
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('home-new-game').click();
    await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(0).click();
    const [first, second] = side === 0 ? [ID, SYLVANETH] : [SYLVANETH, ID];
    await page.getByTestId('pick-mine').selectOption({ label: first });
    await page.getByTestId('pick-theirs').selectOption({ label: second });
    await page.getByTestId('start-new-game').click();
    await expect(page.getByTestId('board')).toBeVisible();
    const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
    expect(rec.lists[side].id).toBe('idoneth-akhelian-beastmasters');
    expect(rec.lists[side].faction).toBe('idoneth-deepkin');
    await page.screenshot({
      path: `test-results/id-start-${side}-${test.info().project.name}.png`,
    });
  });
}

type Stop = Parameters<typeof openPosition>[2];

const LISTS: [string, string] = ['idoneth-akhelian-beastmasters', 'sylvaneth-lords-of-the-clan'];
const stopAt = (source: string) => new Function(`return (${source})`)() as Stop;

// ID4: the Gloomtide Shipwreck is set up as two pieces, one after the other.
test('both pieces of the Gloomtide Shipwreck are deployed', async ({ page }, info) => {
  test.setTimeout(180_000);
  const first = `(engine, s, d) => (d.kind === 'place' && d.unit === '0:terrain' ? 'first' : null)`;
  await openPosition(page, 1, stopAt(first), { lists: LISTS, deploy: true });
  const title = page.getByTestId('place-panel').locator('.panel-title');
  await expect(title).toHaveText('Deploy Gloomtide Shipwreck');
  await page.getByTestId('place-confirm').click();
  await expect(title).toHaveText('Deploy Gloomtide Shipwreck (second piece)', { timeout: 20_000 });
  await expect(page.getByTestId('place-confirm')).toBeEnabled();
  await page.screenshot({ path: `test-results/id-shipwreck-${info.project.name}.png` });
  await page.getByTestId('place-confirm').click();
  await expect(title).not.toHaveText(/Shipwreck/, { timeout: 20_000 });
});

// ID4: the tide is asked for as the hero phase starts, and a unit's panel then shows it.
test('Tides of Death asks for a tide, and the unit panel shows it', async ({ page }, info) => {
  test.setTimeout(180_000);
  const asked = `(engine, s, d) =>
    d.kind === 'packChoice' && d.key === 'idTide' && d.player === 0
      ? Object.values(s.units).find((u) => u.owner === 0 && u.name === 'Isharann Tidecaster').id
      : null`;
  const pos = await openPosition(page, 1, stopAt(asked), { lists: LISTS });
  const prompt = page.getByTestId('pack-choice');
  await expect(prompt).toBeVisible();
  await page.screenshot({ path: `test-results/id-tide-${info.project.name}.png` });
  await prompt.locator('[data-pack-option="be04-5479-f37e-a203"]').click();
  await prompt.getByTestId('pack-choice-confirm').click();
  await expect(prompt).toHaveCount(0);
  await page.locator(`[data-ready-unit="${pos.note}"]`).first().click();
  await expect(page.getByTestId('tides')).toHaveText('Concealing Tide');
  await page.screenshot({ path: `test-results/id-tide-panel-${info.project.name}.png` });
});
