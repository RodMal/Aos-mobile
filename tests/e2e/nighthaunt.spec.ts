import { expect, test } from '@playwright/test';
import { openPosition } from './positions.js';

type Stop = Parameters<typeof openPosition>[2];

const KEY = 'aos-mobile:game';
const NH = 'Nighthaunt: Quicksilver Gheists';
const SYLVANETH = 'Sylvaneth: Lords of the Clan';

// NH3: the new-game picker offers the Nighthaunt list for either side, and a game
// starts with it (on each phone project and on desktop).
for (const side of [0, 1]) {
  test(`a game starts with Nighthaunt as side ${side}`, async ({ page }) => {
    await page.goto('./?fast=1');
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('home-new-game').click();
    await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(0).click();
    const [first, second] = side === 0 ? [NH, SYLVANETH] : [SYLVANETH, NH];
    await page.getByTestId('pick-mine').selectOption({ label: first });
    await page.getByTestId('pick-theirs').selectOption({ label: second });
    await page.getByTestId('start-new-game').click();
    await expect(page.getByTestId('board')).toBeVisible();
    const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
    expect(rec.lists[side].id).toBe('nighthaunt-quicksilver-gheists');
    expect(rec.lists[side].faction).toBe('nighthaunt');
    await page.screenshot({
      path: `test-results/nh-start-${side}-${test.info().project.name}.png`,
    });
  });
}

// NH4: a relocation asks where the unit goes, with the limits its ability prints.
test('Ethereal Translocation and Hungry Crypts say where the unit can be set up again', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const lists: [string, string] = ['nighthaunt-quicksilver-gheists', 'sylvaneth-lords-of-the-clan'];
  const offers = (id: string) =>
    `(engine, s, d) => {
      if (d.kind !== 'main' || d.player !== 0 || d.phase !== 'movement') return null;
      const unit = Object.values(s.units).find((u) => u.owner === 0 && engine
        .unitOptions(s, u.id).some((o) => o.t === 'ability' && o.abilityId === '${id}'));
      return unit ? unit.id : null;
    }`;
  const stop = (source: string) => new Function(`return (${source})`)() as Stop;
  const use = async (id: string, name: RegExp, shot: string) => {
    const pos = await openPosition(page, 1, stop(offers(id)), { lists });
    await page.locator(`[data-ready-unit="${pos.note}"]`).first().click();
    await page.getByRole('button', { name }).click();
    await page.getByRole('button', { name: 'Use', exact: true }).click();
    const panel = page.getByTestId('place-panel');
    await expect(panel).toBeVisible();
    await page.screenshot({ path: `test-results/${shot}-${info.project.name}.png` });
    return panel;
  };
  const unit = await use('c6d2-2b92-5367-7b43', /Ethereal Translocation/, 'nh-translocation');
  await expect(unit).toContainText('More than 9" from all enemy units');
  const nexus = await use('53a0-0c1a-5694-33a3', /Hungry Crypts/, 'nh-crypts');
  await expect(nexus).toContainText('Within 3" of one of your units');
  await expect(nexus).toContainText('More than 3" from all objectives');
});

// SE1: Set Ablaze numbers what can be burned on the board, then marks it for the rest of the game.
test('Scorched Earth sets things ablaze and marks them on the board', async ({ page }, info) => {
  test.setTimeout(180_000);
  const lists: [string, string] = ['nighthaunt-quicksilver-gheists', 'sylvaneth-lords-of-the-clan'];
  const asked = `(engine, s, d) =>
    d.kind === 'packChoice' && d.key === 'setAblaze' && d.player === 0 && d.max >= 2 ? 'ask' : null`;
  const stop = new Function(`return (${asked})`)() as Stop;
  await openPosition(page, 1, stop, { lists });
  const prompt = page.getByTestId('pack-choice');
  await expect(prompt).toContainText('Set Ablaze');
  const options = prompt.locator('[data-pack-option]');
  await expect(page.getByTestId('option-mark')).toHaveCount(await options.count());
  await options.first().click();
  const id = await options.first().getAttribute('data-pack-option');
  await expect(page.locator(`[data-option="${id}"]`)).toHaveClass(/picked/);
  await page.screenshot({ path: `test-results/se1-ask-${info.project.name}.png` });
  await prompt.getByTestId('pack-choice-confirm').click();
  await expect(page.getByTestId('option-mark')).toHaveCount(0);
  await expect(page.locator(`[data-ablaze="${id}"]`)).toHaveCount(1);
  await page.screenshot({ path: `test-results/se1-ablaze-${info.project.name}.png` });
});
