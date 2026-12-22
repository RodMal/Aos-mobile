/**
 * A new version of the app waits until no game is on (src/ui/update.ts). The test serves the build
 * itself, so that it can put a "new version" live: the same app with another service worker.
 */
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json',
};

let server: Server;
let live = 1;

test.beforeEach(async () => {
  live = 1;
  server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    const file = path === '/' ? '/index.html' : path;
    try {
      let body: string | Buffer = readFileSync(join('dist', file));
      if (file === '/sw.js') {
        body = `${body.toString()}\nself.addEventListener('message', (e) => e.ports[0]?.postMessage(${live}));\n`;
      }
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, 'localhost', done));
});

test.afterEach(() => {
  server.closeAllConnections();
  server.close();
});

const origin = () => `http://localhost:${(server.address() as AddressInfo).port}/`;

/** The version of the service worker in use. */
const inUse = (page: Page) =>
  page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const channel = new MessageChannel();
    const answer = new Promise((done) => (channel.port1.onmessage = (e) => done(e.data)));
    reg.active!.postMessage('version', [channel.port2]);
    return answer;
  });

test('a new version waits for an unfinished game, also when the app is reopened', async ({
  context,
  page: first,
}) => {
  await first.goto(origin());
  await expect.poll(() => inUse(first)).toBe(1);
  await first.goto(`${origin()}?seed=5&side=0&fast=1&new=1`);
  await expect(first.getByTestId('board')).toBeVisible();

  live = 2;
  await first.goto(`${origin()}?fast=1`);
  await expect(first.getByTestId('update-notice')).toBeVisible();
  await first.screenshot({ path: `test-results/update-notice-${test.info().project.name}.png` });

  // Closing every page is when a waiting service worker would take over.
  const page = await context.newPage();
  await first.close();
  await page.goto(`${origin()}?fast=1`);
  await expect(page.getByTestId('update-notice')).toBeVisible();
  expect(await inUse(page)).toBe(1);
  await page.getByTestId('continue-game').click();
  await expect(page.getByTestId('board')).toBeVisible();

  // The player may still choose the new version.
  await page.goto(`${origin()}?fast=1`);
  await page.getByTestId('update-now').click();
  await expect(page.getByTestId('continue-game')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('update-notice')).toHaveCount(0);
  await expect.poll(() => inUse(page)).toBe(2);
});

test('with no game on, a new version goes in from the home screen', async ({ page }) => {
  await page.goto(origin());
  await expect.poll(() => inUse(page)).toBe(1);
  live = 2;
  await page.reload();
  await expect(async () => expect(await inUse(page)).toBe(2)).toPass({ timeout: 30_000 });
  await expect(page.getByTestId('home-new-game')).toBeVisible();
  await expect(page.getByTestId('update-notice')).toHaveCount(0);
});
