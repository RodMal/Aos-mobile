import { expect, test } from '@playwright/test';
import { openPosition } from './positions.js';

const KEY = 'aos-mobile:game';
const FEC = 'Flesh-eater Courts: The Royal Hunt';
const SYLVANETH = 'Sylvaneth: Lords of the Clan';

// FE3: the new-game picker offers the Flesh-eater Courts list for either side, and a game
// starts with it (on each phone project and on desktop).
for (const side of [0, 1]) {
  test(`a game starts with Flesh-eater Courts as side ${side}`, async ({ page }) => {
    await page.goto('./?fast=1');
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('home-new-game').click();
    await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(0).click();
    const [first, second] = side === 0 ? [FEC, SYLVANETH] : [SYLVANETH, FEC];
    await page.getByTestId('pick-mine').selectOption({ label: first });
    await page.getByTestId('pick-theirs').selectOption({ label: second });
    await page.getByTestId('start-new-game').click();
    await expect(page.getByTestId('board')).toBeVisible();
    const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
    expect(rec.lists[side].id).toBe('flesh-eater-courts-royal-hunt');
    expect(rec.lists[side].faction).toBe('flesh-eater-courts');
    await page.screenshot({
      path: `test-results/fec-start-${side}-${test.info().project.name}.png`,
    });
  });
}

type Stop = Parameters<typeof openPosition>[2];

const LISTS: [string, string] = ['flesh-eater-courts-royal-hunt', 'sylvaneth-lords-of-the-clan'];
const stopAt = (source: string) => new Function(`return (${source})`)() as Stop;

// FE4: the Delusion is asked for as the turn starts (round 2: the first turn has questions of its own), and a unit's panel then shows it.
test('A Kingdom Deluded asks for a Delusion, and the unit panel shows it', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const asked = `(engine, s, d) =>
    d.kind === 'packChoice' && d.key === 'feDelusion' && s.active === 0 && s.round === 2 &&
    d.options.some((o) => o.id === 'c124-d108-88cd-cc6f')
      ? (Object.values(s.units).find(
          (u) => u.owner === 0 && u.name === 'Abhorrant Cardinal' && u.status === 'battlefield',
        )?.id ?? null)
      : null`;
  const pos = await openPosition(page, 1, stopAt(asked), { lists: LISTS });
  const prompt = page.getByTestId('pack-choice');
  await expect(prompt).toBeVisible();
  await page.screenshot({ path: `test-results/fe-delusion-${info.project.name}.png` });
  // One Delusion out of several: the tap is the answer, with no Confirm button.
  await prompt.locator('[data-pack-option="c124-d108-88cd-cc6f"]').click();
  await expect(prompt).toHaveCount(0);
  await page.locator(`[data-ready-unit="${pos.note}"]`).first().click();
  await expect(page.getByTestId('delusion')).toHaveText('Delusion: A Glorious Banquet');
  await page.screenshot({ path: `test-results/fe-delusion-panel-${info.project.name}.png` });
});
