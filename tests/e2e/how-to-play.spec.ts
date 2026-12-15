import { expect, test } from '@playwright/test';
import { startGame } from './helpers.js';

test('How to play opens from the start screen and closes with its button', async ({ page }) => {
  await page.goto('./?fast=1');
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await page.getByTestId('open-how-to-play').click();
  const help = page.getByTestId('how-to-play');
  await expect(help).toBeVisible();
  await expect(help).toContainText('Adjust single models');
  // The last section is reachable: the page scrolls on a small screen.
  await page.getByTestId('how-to-play-close').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('how-to-play-close')).toBeInViewport();
  await page.getByTestId('how-to-play-close').click();
  await expect(help).toHaveCount(0);
  await expect(page.getByTestId('start-screen')).toBeVisible();
});

test('How to play opens from the menu and closes with Escape', async ({ page }) => {
  await startGame(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByTestId('open-how-to-play').click();
  const help = page.getByTestId('how-to-play');
  await expect(help).toBeVisible();
  await expect(help).toContainText('The decision sheet');
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await expect(page.getByTestId('menu')).toBeVisible();
});
