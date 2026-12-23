/** A question whose answer could cost the player a unit says so (UX12). */
import { expect, test } from '@playwright/test';
import { openPosition } from './positions.js';

test('rage dice: the question says when the damage destroys the unit, and what the dice do', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await openPosition(page, 1, (engine, s, d) => {
    if (d.kind !== 'reaction' || d.player !== 0) return null;
    const o = d.options.find((x) => x.ability === 'fightThroughThePain');
    const u = o && s.units[o.unit];
    if (!u) return null;
    const alive = u.models.filter((m) => m.alive).length;
    const left = alive * engine.scenario.profiles[u.profileId]!.health - u.damage;
    const over = (o.damage ?? 0) - left;
    return over >= 0 && over < (o.maxRageDice ?? 0) ? `${left}` : null;
  });
  const danger = page.getByTestId('danger').first();
  await expect(danger).toContainText('This destroys');
  await expect(danger).toContainText(/saves? it (under |over )?\d+% of the time/);
  // The dice are the answer that stands out, not the loss.
  await expect(page.getByTestId('pain-spend')).toHaveClass(/primary/);
  await expect(page.getByTestId('pain-skip')).not.toHaveClass(/primary/);
  await page.screenshot({ path: `test-results/danger-pain-${info.project.name}.png` });
});

test('an attack: the question gives the risk to the unit, with and without All-out Defence', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await openPosition(page, 1, (engine, s, d) => {
    if (d.kind !== 'reaction' || d.player !== 0) return null;
    const unit = d.options.find((o) => o.command === 'allOutDefence')?.unit;
    if (!unit || s.stack[s.stack.length - 2]?.t !== 'resolve') return null;
    let dead = 0;
    for (let k = 1; k <= 20; k++) {
      const after = engine.apply({ ...s, rng: s.rng + k * 7919 }, { t: 'pass' }).state;
      if (after.units[unit]!.status !== 'battlefield') dead++;
    }
    return dead >= 8 && dead <= 14 ? unit : null;
  });
  const danger = page.getByTestId('danger').first();
  await expect(danger).toContainText('health left');
  await expect(danger).toContainText(/destroys it about \d+% of the time/);
  await page.screenshot({ path: `test-results/danger-attack-${info.project.name}.png` });
});
