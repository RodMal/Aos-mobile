/** Kairos Fateweaver's question before an attack (DT6g) and the Horrors' two kinds of model (DT6f). */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { selectFromRoster } from './helpers.js';
import { openPosition } from './positions.js';

const LISTS: [string, string] = [
  'disciples-of-tzeentch-malevolent-schemers',
  'sylvaneth-lords-of-the-clan',
];

/** On CI the picture goes with the pull request's other pictures of the UI. */
async function shot(page: Page, name: string, project: string): Promise<void> {
  const dir = process.env.CI ? 'ui-shots' : 'test-results';
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}-${project}.png` });
}

test('Master of Destiny is asked before your own attack is rolled', async ({ page }, info) => {
  test.setTimeout(120_000);
  const position = await openPosition(
    page,
    1,
    (_engine, _s, d) =>
      d.kind === 'reaction' && d.player === 0 && d.trigger.startsWith('ownAttack:') ? 'own' : null,
    {
      lists: LISTS,
      army: {
        units: [
          { name: 'Kairos Fateweaver', regiment: 0, general: true },
          { name: 'Flamers of Tzeentch', regiment: 0 },
          { name: 'Pink Horrors', regiment: 0, reinforced: true },
          { name: 'Blue Horrors and Brimstone Horrors', regiment: 0, reinforced: true },
          { name: 'Exalted Flamer of Tzeentch', regiment: 0 },
        ],
      },
    },
  );
  const prompt = page.getByTestId('reaction');
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText('about to attack');
  const rows = prompt.getByRole('button', { name: /Master of Destiny/ });
  await expect(rows.first()).toBeVisible();
  // Nothing runs off the side of the screen.
  const width = page.viewportSize()!.width;
  for (const box of await Promise.all((await rows.all()).map((r) => r.boundingBox()))) {
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
  }
  await shot(page, 'tzeentch-destiny', info.project.name);
  await prompt.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        (n) => JSON.parse(localStorage.getItem('aos-mobile:game')!).actions[n],
        position.actions.length,
      ),
    )
    .toEqual({ t: 'pass' });
});

test('the unit card counts Blue Horrors and Brimstone Horrors', async ({ page }, info) => {
  test.setTimeout(120_000);
  const position = await openPosition(
    page,
    1,
    (_engine, s, d) => {
      if (d.kind !== 'main' || d.player !== 0) return null;
      const unit = Object.values(s.units).find(
        (u) => u.owner === 0 && u.addedFrom !== undefined && u.status === 'battlefield',
      );
      return unit?.models.some((m, i) => m.alive && i >= unit.addedFrom!) ? unit.id : null;
    },
    { lists: LISTS },
  );
  await selectFromRoster(page, position.note);
  await expect(page.getByTestId('stat-line').first()).toContainText(/\d+ Blue, \d+ Brimstone/);
  await shot(page, 'tzeentch-horrors', info.project.name);
});
