/**
 * P1: with a private faction pack built in, the pack faction shows next to the core factions in
 * the list builder and the picker, and a game against a core faction starts and records the pack. Runs
 * only on a build with the fake test pack (`AOS_PACKS_DIR=tests/fixtures/packs`, see
 * docs/PRIVATE-PACKS.md); the public build has no pack, so the spec skips itself there.
 */
import { expect, test } from '@playwright/test';

const GAME_KEY = 'aos-mobile:game';

test('the pack faction is offered beside Seraphon and plays against a core faction', async ({
  page,
}) => {
  const project = test.info().project.name;
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await page.getByTestId('open-lists').click();
  await expect(page.getByTestId('army-lists')).toBeVisible();
  test.skip(
    (await page.getByTestId('new-list-testlings').count()) === 0,
    'this build has no fake test pack',
  );
  await expect(page.getByTestId('new-list-seraphon')).toHaveText('Seraphon');
  await expect(page.getByTestId('new-list-testlings')).toHaveText('Testlings (fake test pack)');
  await expect(page.getByTestId('army-lists')).toContainText('Testlings: Practice Formation');
  await page.getByTestId('new-list-testlings').click();
  const builder = page.getByTestId('list-builder');
  await expect(builder.getByRole('radio', { name: 'Seraphon', exact: true })).toBeVisible();
  await expect(builder.getByRole('radio', { name: 'Testlings (fake test pack)' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.screenshot({ path: `test-results/packs-builder-${project}.png` });
  await builder.getByRole('button', { name: 'Cancel' }).click();
  await page.getByTestId('close-lists').click();

  await page.getByTestId('home-new-game').click();
  await page.getByTestId('pick-mine').selectOption({ label: 'Testlings: Practice Formation' });
  await page
    .getByTestId('pick-theirs')
    .selectOption({ label: 'Ogor Mawtribes: Maw-Cult Fanatics' });
  await page.getByRole('radio', { name: 'Quick start' }).click();
  await expect(page.getByTestId('quick-start-deploy-note')).toBeVisible();
  await page.screenshot({ path: `test-results/packs-picker-${project}.png` });
  await page.getByTestId('start-new-game').click();
  await expect(page.getByTestId('board')).toBeVisible();
  // The pack's start-of-game question, in the generic pack prompt.
  const question = page.getByTestId('pack-choice');
  await expect(question).toContainText('Pretend Oath');
  await page.screenshot({ path: `test-results/packs-choice-${project}.png` });
  await question.locator('[data-pack-option="right"]').click();
  await expect(question).toHaveCount(0);
  // The Ogor list has a unit set up in reserve, so Quick start runs
  // deployment; place all three Testlings units (Grand Testmaster and two Dummy Squads).
  const confirm = page.getByTestId('place-confirm');
  for (let i = 0; i < 3; i++) {
    await expect(confirm).toBeVisible({ timeout: 20_000 });
    if (await confirm.isDisabled()) {
      await page.getByRole('button', { name: 'Auto' }).click();
    }
    await expect(confirm).toBeEnabled();
    await confirm.click();
  }
  // The Grand Testmaster and two Dummy Squads.
  await expect(page.locator('[data-unit-id^="0:"]')).toHaveCount(3);
  const record = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), GAME_KEY))!);
  expect(record.packs).toEqual([{ id: 'fake-pack', version: 1 }]);
});

test('a saved pack game without its pack says so and offers no Continue', async ({ page }) => {
  await page.goto('./?fast=1');
  await page.evaluate((k) => {
    const record = { v: 1, rules: 999, seed: 1, humanPlayer: 0, actions: [] };
    localStorage.setItem(
      k,
      JSON.stringify({ ...record, packs: [{ id: 'absent-pack', version: 1 }] }),
    );
  }, GAME_KEY);
  await page.goto('./?fast=1');
  await expect(page.getByTestId('pack-notice')).toContainText(
    'This saved game needs the private pack "absent-pack", which is not installed.',
  );
  await expect(page.getByTestId('continue-game')).toHaveCount(0);
});
