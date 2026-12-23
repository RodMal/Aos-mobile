/** The ability panel: spells, summons, prayers and reactions through the touch UI. */
import { expect, test, type Page } from '@playwright/test';
import { KROAK_MATCHUP, openPosition } from './positions.js';
import {
  isDesktop,
  modelCentre,
  selectFromRoster,
  startGame,
  takeReaction,
  tapAt,
} from './helpers.js';

const JADE_THORNS = '97df-e136-9fb4-5aca';
const PENDULUM = '678b-96e1-66bb-1de8';
const SONG_OF_WAR = '1b5b-a2e8-6dd3-17fb';

async function openAbility(page: Page, unit: string, abilityId: string) {
  await selectFromRoster(page, unit);
  await page.locator(`[data-ability="${abilityId}"]`).click();
  await expect(page.getByTestId('ability-panel')).toBeVisible();
}

async function logText(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Log' }).click();
  const text = (await page.getByTestId('log-list').textContent()) ?? '';
  await page.getByTestId('log').getByRole('button', { name: 'Close' }).click();
  return text;
}

test('a spell shows its printed text, needs a target, and casts at the chosen one', async ({
  page,
}) => {
  await startGame(page);
  await openAbility(page, '0:0', JADE_THORNS);
  const panel = page.getByTestId('ability-panel');
  await expect(panel).toContainText('Jade Thorns');
  await expect(panel).toContainText('Add 1 to the wound rolls');
  // Each unit in the list has its own name since the December 2026 points (I299), so the target
  // chips carry plain names; take the first legal target.
  const first = panel.locator('[data-target]').first();
  await expect(first).toHaveText(/^[A-Z][^0-9]*$/);
  const target = (await first.getAttribute('data-target'))!;
  // The legal targets are marked on the board, and nothing is chosen yet.
  await expect(page.locator(`[data-unit-id="${target}"]`)).toHaveClass(/target/);
  const confirm = page.getByTestId('ability-confirm');
  await expect(confirm).toBeDisabled();

  await first.click();
  await expect(confirm).toBeEnabled();
  await expect(page.locator(`[data-unit-id="${target}"]`)).toHaveClass(/assigned/);
  await confirm.click();
  await expect(page.getByTestId('ability-panel')).toHaveCount(0);
  expect(await logText(page)).toMatch(
    /Alarielle the Everqueen (casts|fails to cast|miscasts) Jade Thorns/,
  );
});

test('a target can be chosen by tapping it on the board, and Cancel closes the panel', async ({
  page,
}) => {
  await startGame(page);
  await openAbility(page, '0:0', JADE_THORNS);
  const confirm = page.getByTestId('ability-confirm');
  await expect(confirm).toBeDisabled();
  // Tap the highlighted Dryads on the table (the board is framed on the caster and targets).
  // On the phone the sheet covers the bottom of the board; on desktop it sits to the right.
  const sheetBox = (await page.locator('.sheet-body').boundingBox())!;
  const boardBox = (await page.getByTestId('board').boundingBox())!;
  const bottom = isDesktop() ? boardBox.y + boardBox.height : sheetBox.y;
  const right = isDesktop() ? sheetBox.x : boardBox.x + boardBox.width;
  // Any legal target will do: the first one with a model on screen beside the sheet.
  const ids = await page
    .getByTestId('ability-panel')
    .locator('[data-target]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-target')!));
  let at: { x: number; y: number } | null = null;
  let picked = '';
  for (const id of ids) {
    for (let m = 0; m < 10 && !at; m++) {
      const c = await modelCentre(page, id, m).catch(() => null);
      if (c && c.y < bottom - 20 && c.y > boardBox.y + 20 && c.x > 60 && c.x < right - 60) {
        at = c;
        picked = id;
      }
    }
    if (at) break;
  }
  expect(at, 'a target is on screen beside the sheet').not.toBeNull();
  await tapAt(page, at!);
  await expect(confirm).toBeEnabled();
  await expect(
    page.getByTestId('ability-panel').locator(`[data-target="${picked}"]`),
  ).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('ability-cancel').click();
  await expect(page.getByTestId('ability-panel')).toHaveCount(0);
});

test('a summon shows its text, needs no target and rolls the casting roll', async ({ page }) => {
  await startGame(page);
  await openAbility(page, '0:0', PENDULUM);
  const panel = page.getByTestId('ability-panel');
  await expect(panel).toContainText('Set up an Aethervoid Pendulum');
  await expect(panel.getByTestId('ability-targets')).toHaveCount(0);
  await expect(page.getByTestId('ability-confirm')).toBeEnabled();
  await page.getByTestId('ability-confirm').click();
  await expect(page.getByTestId('ability-panel')).toHaveCount(0);
  expect(await logText(page)).toMatch(
    /Alarielle the Everqueen (casts|fails to cast|miscasts) Summon/,
  );
});

test('a priest chants a prayer through the panel', async ({ page }) => {
  await startGame(page);
  await openAbility(page, '0:5', SONG_OF_WAR);
  const panel = page.getByTestId('ability-panel');
  await expect(panel).toContainText('Song Of War');
  await expect(panel).toContainText('Chanting roll');
  await expect(page.getByTestId('ability-confirm')).toBeDisabled();
  await panel.getByTestId('ability-targets').locator('.chip').first().click();
  await page.getByTestId('ability-confirm').click();
  await expect(page.getByTestId('ability-panel')).toHaveCount(0);
  // A roll that answers the prayer asks whether to use it now or bank the points.
  const answered = page.getByTestId('prayer-use');
  if (await answered.isVisible()) await answered.click();
  expect(await logText(page)).toMatch(/Warsong Revenant chants Song Of War/);
});

test('an answered prayer offers to use it now or bank the ritual points', async ({ page }) => {
  test.setTimeout(90_000);
  await openPosition(page, 1, (_engine, _s, d) =>
    d.kind === 'prayer' && d.player === 0 ? 'prayer' : null,
  );
  const prompt = page.getByTestId('prayer');
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText('Prayer answered');
  await expect(prompt).toContainText('ritual points');
  await expect(prompt.getByTestId('prayer-use')).toBeVisible();
  await expect(prompt.getByTestId('prayer-bank')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('prayer.png') });
  await prompt.getByTestId('prayer-bank').click();
  await expect(prompt).toHaveCount(0);
  expect(await logText(page)).toMatch(/chants .* \(\d+ ritual points\)/);
});

test('the opponent casting offers an Unbind reaction that can be answered', async ({ page }) => {
  test.setTimeout(90_000);
  // The NPC plays both sides until the opponent casts within 30" of the player's wizards. The
  // Raptadon Hunters have no wizard, so the opponent is the Lord Kroak list.
  await openPosition(
    page,
    3,
    (_engine, _s, d) =>
      d.kind === 'reaction' && d.player === 0 && d.options.some((o) => o.ability === 'unbind')
        ? 'unbind'
        : null,
    { lists: KROAK_MATCHUP },
  );
  const reaction = page.getByTestId('reaction');
  await expect(reaction).toBeVisible();
  await expect(reaction).toContainText('Unbind?');
  await takeReaction(
    page,
    reaction.locator('.react-btn, .react-only', { hasText: /^Unbind/ }).first(),
  );
  // The unbind roll is made at once; any further prompt (a second wizard may try, another
  // spell, end of phase) is skipped before the log is read.
  for (let i = 0; i < 40; i++) {
    if (!(await reaction.isVisible())) {
      try {
        await page.getByRole('button', { name: 'Log' }).click({ timeout: 700 });
        break;
      } catch {
        /* a prompt came up in between: skip it and try again */
      }
    }
    const skip = reaction.getByRole('button', { name: 'Skip', exact: true });
    const takeIt = page.getByTestId('pain-skip');
    if (await skip.isVisible()) await skip.click();
    else if (await takeIt.isVisible()) await takeIt.click();
  }
  const text = (await page.getByTestId('log-list').textContent()) ?? '';
  expect(text).toMatch(/(unbinds|fails to unbind)/);
});

test('setting up a summoned manifestation is measured from the caster', async ({ page }, info) => {
  // Find a seed where the summon is cast (the casting roll is seeded).
  let placing = false;
  for (let seed = 5; seed < 25 && !placing; seed++) {
    await startGame(page, `seed=${seed}&side=0&fast=1&new=1`);
    await openAbility(page, '0:0', PENDULUM);
    await page.getByTestId('ability-confirm').click();
    await page.waitForTimeout(150);
    // An Unbind reaction may come first; the opponent answers it.
    placing = await page
      .getByTestId('place-panel')
      .waitFor({ timeout: 1500 })
      .then(() => true)
      .catch(() => false);
  }
  expect(placing).toBe(true);
  const panel = page.getByTestId('place-panel');
  await expect(panel).toContainText('Wholly within 12" of Alarielle the Everqueen');
  await expect(page.getByTestId('place-status')).toContainText(
    /from Alarielle the Everqueen \(max 12"\)/,
  );
  await expect(page.getByTestId('setup-range')).toHaveCount(1);
  await page.screenshot({ path: `test-results/summon-setup-${info.project.name}.png` });
});

test('Enrage The Spites: toggle up to 3 targets, the count shows, Cast needs one', async ({
  page,
}) => {
  const ENRAGE = 'a924-fd6e-9278-4d4c';
  const pos = await openPosition(page, 1, (engine, s, d) => {
    if (d.kind !== 'main' || d.phase !== 'hero' || d.player !== 0 || s.active !== 0) return null;
    for (const id of s.unitOrder) {
      const o = engine
        .unitOptions(s, id)
        .find((o) => o.t === 'ability' && o.abilityId === 'a924-fd6e-9278-4d4c');
      if (o && o.t === 'ability' && o.targets.length >= 2) return id;
    }
    return null;
  });
  await openAbility(page, pos.note, ENRAGE);
  const panel = page.getByTestId('ability-panel');
  const confirm = page.getByTestId('ability-confirm');
  const chips = panel.getByTestId('ability-targets').locator('.chip');
  const count = panel.getByTestId('ability-target-count');
  await expect(confirm).toBeDisabled();
  await expect(count).toHaveText('0 of up to 3 targets picked');
  await chips.nth(0).click();
  await chips.nth(1).click();
  await expect(count).toHaveText('2 of up to 3 targets picked');
  await expect(chips.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(confirm).toBeEnabled();
  await chips.nth(1).click();
  await expect(count).toHaveText('1 of up to 3 targets picked');
  await confirm.click();
  await expect(panel).toHaveCount(0);
  expect(await logText(page)).toMatch(/Enrage The Spites/);
});
