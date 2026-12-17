import { expect, test } from '@playwright/test';

const KEY = 'aos-mobile:game';
const BK = 'Blades of Khorne: Khornate Legion';
const SYLVANETH = 'Sylvaneth: Lords of the Clan';

// BK3: the new-game picker offers the Blades of Khorne list for either side, and a game
// starts with it (on each phone project and on desktop).
for (const side of [0, 1]) {
  test(`a game starts with Blades of Khorne as side ${side}`, async ({ page }) => {
    await page.goto('./?fast=1');
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('home-new-game').click();
    await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(0).click();
    const [first, second] = side === 0 ? [BK, SYLVANETH] : [SYLVANETH, BK];
    await page.getByTestId('pick-mine').selectOption({ label: first });
    await page.getByTestId('pick-theirs').selectOption({ label: second });
    await page.getByTestId('start-new-game').click();
    await expect(page.getByTestId('board')).toBeVisible();
    const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
    expect(rec.lists[side].id).toBe('blades-of-khorne-khornate-legion');
    expect(rec.lists[side].faction).toBe('blades-of-khorne');
    await page.screenshot({
      path: `test-results/bk-start-${side}-${test.info().project.name}.png`,
    });
  });
}
