import { expect, test } from '@playwright/test';

const KEY = 'aos-mobile:game';
const KH = 'Khazalite Holds: Throng and Lodge';
const SYLVANETH = 'Sylvaneth: Lords of the Clan';

// KH3: the new-game picker offers the Khazalite Holds list for either side, and a game
// starts with it (on each phone project and on desktop).
for (const side of [0, 1]) {
  test(`a game starts with Khazalite Holds as side ${side}`, async ({ page }) => {
    await page.goto('./?fast=1');
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('home-new-game').click();
    await page.getByRole('radiogroup', { name: 'Play as' }).getByRole('radio').nth(0).click();
    const [first, second] = side === 0 ? [KH, SYLVANETH] : [SYLVANETH, KH];
    await page.getByTestId('pick-mine').selectOption({ label: first });
    await page.getByTestId('pick-theirs').selectOption({ label: second });
    await page.getByTestId('start-new-game').click();
    await expect(page.getByTestId('board')).toBeVisible();
    const rec = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!);
    expect(rec.lists[side].id).toBe('khazalite-holds-throng-and-lodge');
    expect(rec.lists[side].faction).toBe('khazalite-holds');
    await page.screenshot({
      path: `test-results/kh-start-${side}-${test.info().project.name}.png`,
    });
  });
}
