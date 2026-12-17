import { expect, test } from '@playwright/test';

const KEY = 'aos-mobile:game';
const COS = 'Cities of Sigmar: Collegiate Exemplars';
const SYLVANETH = 'Sylvaneth: Lords of the Clan';

// CS3: the new-game picker offers the Cities of Sigmar list for either side, and a game
// starts with it (on each phone project and on desktop).
for (const side of [0, 1]) {
  test(`a game starts with Cities of Sigmar as side ${side}`, async ({ page }) => {
    await page.goto('./?fast=1');
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('home-new-game').click();
    await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(0).click();
    const [first, second] = side === 0 ? [COS, SYLVANETH] : [SYLVANETH, COS];
    await page.getByTestId('pick-mine').selectOption({ label: first });
    await page.getByTestId('pick-theirs').selectOption({ label: second });
    await page.getByTestId('start-new-game').click();
    await expect(page.getByTestId('board')).toBeVisible();
    const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
    expect(rec.lists[side].id).toBe('cities-of-sigmar-collegiate-exemplars');
    expect(rec.lists[side].faction).toBe('cities-of-sigmar');
    await page.screenshot({
      path: `test-results/cos-start-${side}-${test.info().project.name}.png`,
    });
  });
}
