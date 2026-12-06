/**
 * L4: paste a list in the GW AoS app share format, import it, verify it saves to `aos.lists`
 * at 1910 points with no legality problems, and verify unmatched lines are reported clearly.
 * Phone and desktop.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const LISTS_KEY = 'aos.lists';
const SERAPHON_FIXTURE = readFileSync(
  resolve(import.meta.dirname, '../fixtures/lists/seraphon-ottd.txt'),
  'utf8',
);

test('paste Seraphon list, import to a legal 1910-point saved list', async ({ page }) => {
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();

  await page.getByTestId('open-lists').click();
  await expect(page.getByTestId('army-lists')).toBeVisible();

  await page.getByTestId('open-import-list').click();
  await expect(page.getByTestId('import-modal')).toBeVisible();
  await page.getByTestId('import-text').fill(SERAPHON_FIXTURE);
  await page.getByTestId('import-submit').click();

  await expect(page.getByTestId('list-builder')).toBeVisible();
  await expect(page.getByTestId('import-report')).toHaveCount(0);
  await expect(page.getByTestId('list-points')).toHaveText('1910 / 2000 pts · legal');
  await expect(page.getByTestId('list-problems')).toContainText('The list is legal');

  const stored = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), LISTS_KEY))!);
  expect(stored.v).toBe(1);
  expect(stored.lists).toHaveLength(1);
  expect(stored.lists[0].title).toBe('Seraphon – Swiftfeather Warhost (Kroak)');
  expect(stored.lists[0].units).toHaveLength(10);

  await page.getByTestId('save-list').click();
  await expect(page.getByTestId('saved-list')).toHaveCount(1);
  await expect(page.getByTestId('saved-list')).toContainText(
    'Seraphon – Swiftfeather Warhost (Kroak)',
  );
  await expect(page.getByTestId('saved-list')).toContainText('1910 pts · legal');

  await page.getByTestId('close-lists').click();
  await page.goto('./?fast=1');
  await page.getByTestId('open-lists').click();
  await expect(page.getByTestId('saved-list')).toHaveCount(1);
  await expect(page.getByTestId('saved-list')).toContainText('1910 pts · legal');
});

test('unmatched lines are listed clearly on import', async ({ page }) => {
  await page.goto('./?fast=1');
  await page.getByTestId('open-lists').click();
  await page.getByTestId('open-import-list').click();
  await page
    .getByTestId('import-text')
    .fill(
      [
        'Seraphon Partial 470/2000 pts',
        '',
        'Seraphon',
        'Swiftfeather Warhost',
        'Battle Tactic Cards: Burning for Vengeance, Siege of Ashes',
        '',
        "General's Regiment",
        'Lord Kroak (330)',
        ' • General',
        ' • Imaginary Relic of Doom',
        'Mythical Sky-Lizard (300)',
        'Saurus Warriors (140)',
      ].join('\n'),
    );
  await page.getByTestId('import-submit').click();

  await expect(page.getByTestId('list-builder')).toBeVisible();
  await expect(page.getByTestId('import-report')).toBeVisible();
  await expect(page.getByTestId('import-unmatched')).toContainText('Imaginary Relic of Doom');
  await expect(page.getByTestId('import-unmatched')).toContainText('Mythical Sky-Lizard (300)');
});
