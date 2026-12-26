import { expect, test } from '@playwright/test';
import { openPosition } from './positions.js';

const KEY = 'aos-mobile:game';
const KRULE = 'Kruleboyz: Trophy Finga';
const SYLVANETH = 'Sylvaneth: Lords of the Clan';

// KB3: the new-game picker offers the Kruleboyz list for either side, and a game
// starts with it (on each phone project and on desktop).
for (const side of [0, 1]) {
  test(`a game starts with Kruleboyz as side ${side}`, async ({ page }) => {
    await page.goto('./?fast=1');
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('home-new-game').click();
    await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(0).click();
    const [first, second] = side === 0 ? [KRULE, SYLVANETH] : [SYLVANETH, KRULE];
    await page.getByTestId('pick-mine').selectOption({ label: first });
    await page.getByTestId('pick-theirs').selectOption({ label: second });
    await page.getByTestId('start-new-game').click();
    await expect(page.getByTestId('board')).toBeVisible();
    const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
    expect(rec.lists[side].id).toBe('kruleboyz-trophy-finga');
    expect(rec.lists[side].faction).toBe('kruleboyz');
    await page.screenshot({
      path: `test-results/kb-start-${side}-${test.info().project.name}.png`,
    });
  });
}

type Stop = Parameters<typeof openPosition>[2];

const LISTS: [string, string] = ['kruleboyz-trophy-finga', 'sylvaneth-lords-of-the-clan'];
const stopAt = (source: string) => new Function(`return (${source})`)() as Stop;

// KB3: a Dirty Trick is used through the general, whose panel says what the next one needs.
test('a Dirty Trick, and what the next one needs', async ({ page }, info) => {
  test.setTimeout(180_000);
  const offers = `(engine, s, d) => {
    if (d.kind !== 'main' || d.player !== 0) return null;
    const unit = Object.values(s.units).find((u) => u.owner === 0 && engine
      .unitOptions(s, u.id).some((o) => o.t === 'ability' && o.abilityId === 'd85b-8581-433c-efdf'));
    return unit ? unit.id : null;
  }`;
  const pos = await openPosition(page, 1, stopAt(offers), { lists: LISTS });
  await page.locator(`[data-ready-unit="${pos.note}"]`).first().click();
  await expect(page.getByTestId('orruk-mark').first()).toHaveText(/^Next dirty trick: [2-5]\+$/);
  await page.screenshot({ path: `test-results/kb-trick-panel-${info.project.name}.png` });
  await page.getByRole('button', { name: /Venom-encrusted Weapons/ }).click();
  const panel = page.getByTestId('ability-panel');
  await panel.getByTestId('ability-targets').locator('.chip').first().click();
  await panel.getByTestId('ability-confirm').click();
  await expect(panel).toHaveCount(0);
  await page.screenshot({ path: `test-results/kb-trick-${info.project.name}.png` });
  const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
  expect(rec.actions.at(-1)).toMatchObject({ t: 'ability', abilityId: 'd85b-8581-433c-efdf' });
});

// KB5: near enough for both, the Boltboyz shoot with one of the two shots of their crossbows, and the other lets go.
test('the Boltboyz pick Hasty Shot or Aimed Shot', async ({ page }, info) => {
  test.setTimeout(180_000);
  const offers = `(engine, s, d) => {
    if (d.kind !== 'main' || d.player !== 0 || s.phase !== 'shooting') return null;
    const unit = Object.values(s.units).find((u) => u.owner === 0 &&
      u.name === 'Man-skewer Boltboyz' && engine.unitOptions(s, u.id).some((o) => o.t === 'shoot') &&
      engine.targetOptions(s, u.id, 'shoot').filter((w) => w.targets.length > 0).length === 2);
    return unit ? unit.id : null;
  }`;
  const pos = await openPosition(page, 1, stopAt(offers), { lists: LISTS });
  await page.locator(`[data-ready-unit="${pos.note}"]`).first().click();
  await page
    .getByRole('button', { name: /^Shoot/ })
    .first()
    .click();
  const panel = page.getByTestId('attack-panel');
  const hasty = panel.getByLabel(/Target for .*Hasty/);
  const aimed = panel.getByLabel(/Target for .*Aimed/);
  await expect(panel).toBeVisible();
  await page.screenshot({ path: `test-results/kb-shots-${info.project.name}.png` });
  for (const [pick, other] of [
    [hasty, aimed],
    [aimed, hasty],
  ] as const) {
    await pick.selectOption({ index: 1 });
    await expect(other).toHaveValue('');
  }
  await panel.getByTestId('roll-attacks').click();
  await expect(panel).toHaveCount(0);
});
