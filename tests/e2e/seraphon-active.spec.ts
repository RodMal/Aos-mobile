/**
 * Seraphon activated abilities (M4h) through the touch UI: Coatl Familiar (on the Skink Starseer)
 * is offered when Lord Kroak declares a spell (D1a: the Starseer is a Priest now, and Celestial
 * Conduit went with the old battletome), and the combat abilities are offered while a fighter is
 * picked without being listed under "Can fight".
 */
import { expect, test, type Page } from '@playwright/test';
import { RULES_VERSION } from '../../src/ui/game/rulesVersion.js';
import { selectFromRoster, takeReaction } from './helpers.js';
import { KROAK_MATCHUP } from './positions.js';

interface Found {
  seed: number;
  lists: unknown;
  actions: unknown[];
  unit: string;
  ability: string;
  target: string;
}

/**
 * The computer plays both sides of the Lord Kroak list's games (the default Raptadon Hunters have
 * no wizard) until the Seraphon player (side 1) may cast with Lord Kroak.
 */
async function findCast(page: Page): Promise<Found> {
  await page.goto('./?e2e=1&seed=5&side=1&fast=1&new=1');
  await page.waitForFunction(() => !!(window as unknown as { __aosTest?: unknown }).__aosTest);
  const found = await page.evaluate((ids) => {
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const hooks = (window as unknown as { __aosTest: any }).__aosTest;
    const lists = hooks.playBuiltIn(ids);
    const { engine, chooseAction } = hooks;
    for (let seed = 5; seed < 25; seed++) {
      let state = engine.newGame(seed);
      const actions: unknown[] = [];
      for (let i = 0; i < 4000; i++) {
        const d = engine.decision(state);
        if (!d) break;
        if (d.kind === 'main' && d.player === 1 && d.phase === 'hero') {
          const starseer = Object.values(state.units).find(
            (u: any) => u.owner === 1 && u.name === 'Lord Kroak' && u.status === 'battlefield',
          ) as any;
          const spell = starseer
            ? engine
                .unitOptions(state, starseer.id)
                .find((o: any) => o.t === 'ability' && o.kind === 'spell' && o.targets.length > 0)
            : null;
          if (spell) {
            const after = engine.apply(state, {
              t: 'ability',
              unit: starseer.id,
              abilityId: spell.abilityId,
              target: spell.targets[0],
            }).state;
            const next = engine.decision(after);
            if (
              next?.kind === 'reaction' &&
              next.options.some((o: any) => o.ability === 'coatlFamiliar')
            ) {
              return {
                seed,
                lists,
                actions,
                unit: starseer.id,
                ability: spell.abilityId,
                target: spell.targets[0],
              };
            }
          }
        }
        const action = chooseAction(engine, state);
        actions.push(action);
        state = engine.apply(state, action).state;
      }
    }
    return null;
  }, KROAK_MATCHUP);
  expect(found).not.toBeNull();
  return found as Found;
}

test('Coatl Familiar is offered when a spell is declared, before the casting roll', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const found = await findCast(page);
  const record = JSON.stringify({
    v: 1,
    rules: RULES_VERSION,
    seed: found.seed,
    humanPlayer: 1,
    lists: found.lists,
    actions: found.actions,
  });
  await page.addInitScript((r) => localStorage.setItem('aos-mobile:game', r), record);
  await page.goto(`./?seed=${found.seed}&side=1&fast=1`);

  await selectFromRoster(page, found.unit);
  await page.locator(`[data-ability="${found.ability}"]`).click();
  const panel = page.getByTestId('ability-panel');
  await expect(panel).toBeVisible();
  await panel.locator(`[data-target="${found.target}"]`).click();
  await page.getByTestId('ability-confirm').click();

  const prompt = page.getByTestId('reaction');
  await expect(prompt).toBeVisible();
  await expect(page.getByTestId('reaction-text')).toContainText('React before the casting roll');
  const coatl = page.getByTestId('coatl-familiar');
  await expect(coatl).toBeVisible();
  await page.screenshot({ path: info.outputPath(`coatl-${info.project.name}.png`) });
  await takeReaction(page, coatl);

  // Any other reaction still offered is skipped; that casts the spell.
  const skip = prompt.getByRole('button', { name: 'Skip', exact: true });
  for (let i = 0; i < 3 && (await prompt.isVisible().catch(() => false)); i++) {
    await skip.click();
    await page.waitForTimeout(300);
  }
  await expect(prompt).toBeHidden();
  await page.getByRole('button', { name: 'Log' }).click();
  const log = (await page.getByTestId('log-list').textContent()) ?? '';
  expect(log).toMatch(/Lord Kroak (casts|fails to cast|miscasts)/);
  expect(log).toContain('Coatl Familiar sets Lord Kroak');
});
