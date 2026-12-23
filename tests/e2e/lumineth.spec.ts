import { expect, test } from '@playwright/test';
import { openPosition } from './positions.js';

type Stop = Parameters<typeof openPosition>[2];

const KEY = 'aos-mobile:game';
const LR = 'Lumineth Realm-lords: Aelementor Guardians';
const SYLVANETH = 'Sylvaneth: Lords of the Clan';

// LR3: the new-game picker offers the Lumineth list for either side, and a game
// starts with it (on each phone project and on desktop).
for (const side of [0, 1]) {
  test(`a game starts with Lumineth Realm-lords as side ${side}`, async ({ page }) => {
    await page.goto('./?fast=1');
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('home-new-game').click();
    await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(0).click();
    const [first, second] = side === 0 ? [LR, SYLVANETH] : [SYLVANETH, LR];
    await page.getByTestId('pick-mine').selectOption({ label: first });
    await page.getByTestId('pick-theirs').selectOption({ label: second });
    await page.getByTestId('start-new-game').click();
    await expect(page.getByTestId('board')).toBeVisible();
    const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
    expect(rec.lists[side].id).toBe('lumineth-aelementor-guardians');
    expect(rec.lists[side].faction).toBe('lumineth-realm-lords');
    await page.screenshot({
      path: `test-results/lr-start-${side}-${test.info().project.name}.png`,
    });
  });
}

const LISTS: [string, string] = ['lumineth-aelementor-guardians', 'sylvaneth-lords-of-the-clan'];
const stopAt = (source: string) => new Function(`return (${source})`)() as Stop;

// LR4: at the start of a battle round the army picks a rune, then the units it is for.
test('Scripture of the Elements asks for a rune, then for its units', async ({ page }, info) => {
  test.setTimeout(180_000);
  const asked = `(engine, s, d) =>
    d.kind === 'packChoice' && d.key === 'lrRune' && d.player === 0 ? 'ask' : null`;
  await openPosition(page, 1, stopAt(asked), { lists: LISTS });
  const prompt = page.getByTestId('pack-choice');
  await expect(prompt).toBeVisible();
  await page.screenshot({ path: `test-results/lr-rune-${info.project.name}.png` });
  await prompt.locator('[data-pack-option="mountain"]').click();
  const units = prompt.locator('[data-pack-option]');
  await expect(prompt.getByTestId('pack-choice-confirm')).toBeDisabled();
  await units.first().click();
  await page.screenshot({ path: `test-results/lr-rune-units-${info.project.name}.png` });
  await prompt.getByTestId('pack-choice-confirm').click();
  await expect(prompt.getByTestId('pack-choice-confirm')).toHaveCount(0);
});

// LR4: a Hero beside the Shrine Luminor goes up on it.
test('a Hero enters the Shrine Luminor', async ({ page }, info) => {
  test.setTimeout(180_000);
  const offers = `(engine, s, d) => {
    if (d.kind !== 'main' || d.player !== 0) return null;
    const unit = Object.values(s.units).find((u) => u.owner === 0 && engine
      .unitOptions(s, u.id).some((o) => o.t === 'ability' && o.abilityId === 'a2ab-632-ce34-d7e2'));
    return unit ? unit.id : null;
  }`;
  const pos = await openPosition(page, 1, stopAt(offers), { lists: LISTS });
  await page.locator(`[data-ready-unit="${pos.note}"]`).first().click();
  await page.getByRole('button', { name: /Enter the Shrine/ }).click();
  const panel = page.getByTestId('ability-panel');
  await panel.getByTestId('ability-targets').locator('.chip').first().click();
  await panel.getByTestId('ability-confirm').click();
  await expect(panel).toHaveCount(0);
  await page.screenshot({ path: `test-results/lr-shrine-${info.project.name}.png` });
  const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
  expect(rec.actions.at(-1)).toMatchObject({ t: 'ability', abilityId: 'a2ab-632-ce34-d7e2' });
});
