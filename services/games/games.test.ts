/** The game store against a local Postgres (PGlite). The live service is never called. */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD, BUILT_IN_LISTS } from '../../src/data/lists.js';
import type { ArmyList } from '../../src/data/lists.js';
import type { GameRecord } from '../../src/ui/game/session.js';
import { fetchGames } from './src/client.js';
import { handle, MAX_BYTES, PER_DEVICE, type Settings } from './src/handler.js';
import { gameHash, UploadSchema, type Upload } from './src/record.js';

/**
 * Every field the app records must be one the service knows: a field added to `GameRecord` or
 * `ArmyList` alone fails the type check here, before the service starts refusing games.
 */
type Knows<App, Service> = [Exclude<keyof App, keyof Service>] extends [never] ? true : false;
const knowsRecord: Knows<Omit<GameRecord, 'packs'>, Upload['record']> = true;
const knowsList: Knows<ArmyList, Upload['record']['lists'][0]> = true;
const knowsUnit: Knows<ArmyList['units'][number], Upload['record']['lists'][0]['units'][number]> =
  true;

const URL = 'https://games.test/api/games';
const SITE = 'https://rodmal.github.io';
const DEVICE = '3f0c2f5e-6a53-4b7e-9d55-0a7b8f1c2d3e';
const OTHER = '9b1f6a34-2c1d-4e8f-8a7b-5c6d7e8f9a0b';

let db: PGlite;
let settings: Settings;

beforeAll(async () => {
  db = new PGlite();
  const schema = readFileSync(new globalThis.URL('./schema.sql', import.meta.url), 'utf8');
  await db.exec(schema);
  await db.exec(schema); // Safe to run again.
  settings = {
    query: async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows,
    readSecret: 'read-me',
    rateSalt: 'salt',
    origins: [SITE],
  };
}, 60_000);
afterAll(() => db.close());
beforeEach(() => db.exec('TRUNCATE games, upload_counts RESTART IDENTITY'));

function upload(seed = 1, deviceId = DEVICE): Upload {
  const [a, b] = JSON.parse(
    JSON.stringify([BUILT_IN_LISTS[0], DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD]),
  ) as Upload['record']['lists'];
  return {
    schemaVersion: '1.2.0',
    rulesVersion: 93,
    npcVersion: 4,
    deviceId,
    record: {
      v: 1,
      rules: 93,
      seed,
      humanPlayer: 0,
      deploy: true,
      battleplan: 'into-the-fire',
      lists: [a, b],
      npc: { version: 4, memoryHash: '0badc0de' },
      actions: [{ t: 'move', unit: 'a', to: [1.5, 2] }, { t: 'pass' }],
    },
  };
}

const send = (method: string, body?: unknown, headers: Record<string, string> = {}, query = '') =>
  handle(
    new Request(URL + query, {
      method,
      headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.7', ...headers },
      ...(body === undefined
        ? {}
        : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }),
    settings,
  );
const count = async (): Promise<number> =>
  (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM games')).rows[0]!.n;

describe('the game store (RG3)', () => {
  it('knows every field the app records, and takes every built-in list', () => {
    expect([knowsRecord, knowsList, knowsUnit]).toEqual([true, true, true]);
    for (const list of BUILT_IN_LISTS) {
      const u = upload();
      u.record.lists[0] = JSON.parse(JSON.stringify(list)) as (typeof u.record.lists)[0];
      expect(UploadSchema.safeParse(u).error).toBeUndefined();
    }
  });

  it('takes the style the computer played, and no other word for it (RG13)', () => {
    const npc = { version: 6, memoryHash: '0badc0de' };
    const withStyle = (style: string) => {
      const u = upload();
      return { ...u, record: { ...u.record, npc: { ...npc, style } } };
    };
    expect(UploadSchema.safeParse(withStyle('bold')).success).toBe(true);
    expect(UploadSchema.safeParse(withStyle('my name')).success).toBe(false);
  });

  it('stores a game once, whoever sends it and whatever the lists are called', async () => {
    expect((await send('POST', upload())).status).toBe(201);
    expect((await send('POST', upload())).status).toBe(409);
    const renamed = upload(1, OTHER);
    renamed.record.lists[0] = { ...renamed.record.lists[0], id: 'mine', title: 'My list' };
    expect((await send('POST', renamed)).status).toBe(409);
    expect((await send('POST', upload(2))).status).toBe(201);
    expect(await count()).toBe(2);
    expect(gameHash(upload(1).record)).not.toBe(gameHash(upload(2).record));
  });

  it('refuses what is not a finished game the app could send', async () => {
    const u = upload();
    for (const bad of [
      'not json',
      {},
      { ...u, deviceId: 'rodrigo' },
      { ...u, email: 'someone@example.com' },
      { ...u, rulesVersion: 92 },
      { ...u, record: { ...u.record, packs: [{ id: 'secret', version: 1 }] } },
      { ...u, record: { ...u.record, actions: [] } },
      { ...u, record: { ...u.record, lists: [u.record.lists[0]] } },
    ]) {
      expect((await send('POST', bad)).status).toBe(400);
    }
    const huge = upload();
    huge.record.actions = [{ t: 'pass', note: 'x'.repeat(MAX_BYTES) }];
    expect((await send('POST', huge)).status).toBe(413);
    expect(await count()).toBe(0);
  });

  it('limits a device for the day, and keeps no internet address', async () => {
    await send('POST', upload());
    await db.query("UPDATE upload_counts SET n = $1 WHERE who LIKE 'device:%'", [PER_DEVICE]);
    expect((await send('POST', upload(2))).status).toBe(429);
    expect((await send('POST', upload(2, OTHER))).status).toBe(201);
    const { rows } = await db.query<{ who: string }>('SELECT who FROM upload_counts');
    expect(rows.map((r) => r.who.split(':')[0]).sort()).toEqual([
      'address',
      'all',
      'device',
      'device',
    ]);
    expect(JSON.stringify(rows)).not.toContain('203.0.113.7');
    // Counts older than a day go with the next upload.
    await db.query('UPDATE upload_counts SET day = current_date - 5', []);
    await send('POST', upload(3));
    expect((await db.query('SELECT 1 FROM upload_counts WHERE day < current_date')).rows).toEqual(
      [],
    );
  });

  it('gives games only to the holder of the read secret, in pages', async () => {
    for (let seed = 1; seed <= 3; seed++) await send('POST', upload(seed));
    expect((await send('GET')).status).toBe(401);
    expect((await send('GET', undefined, { authorization: 'Bearer read-mo' })).status).toBe(401);
    const auth = { authorization: 'Bearer read-me' };
    expect((await send('GET', undefined, auth, '?after=x')).status).toBe(400);
    const page = (await (await send('GET', undefined, auth, '?limit=2')).json()) as {
      games: { record: unknown }[];
      next: number;
    };
    expect(page.games).toHaveLength(2);
    expect(page.next).toBe(2);
    // The record comes back as it was sent.
    expect(page.games[0]!.record).toEqual(upload(1).record);

    const all = await fetchGames(URL, 'read-me', 0, (r) => handle(r, settings));
    expect(all.last).toBe(3);
    expect(all.games).toHaveLength(3);
    const later = await fetchGames(URL, 'read-me', 2, (r) => handle(r, settings));
    expect(later.games).toHaveLength(1);
    await expect(fetchGames(URL, 'wrong', 0, (r) => handle(r, settings))).rejects.toThrow('401');
  });

  it('refuses every read when no secret is set', async () => {
    const res = await handle(new Request(URL, { headers: { authorization: 'Bearer ' } }), {
      ...settings,
      readSecret: '',
    });
    expect(res.status).toBe(401);
  });

  it("deletes a device's games and nobody else's", async () => {
    await send('POST', upload(1));
    await send('POST', upload(2));
    await send('POST', upload(3, OTHER));
    expect((await send('DELETE', {})).status).toBe(400);
    const res = await send('DELETE', { deviceId: DEVICE });
    expect(await res.json()).toEqual({ deleted: 2 });
    expect(await count()).toBe(1);
  });

  it('answers only the app’s own site across origins', async () => {
    const ours = await send('OPTIONS', undefined, { origin: SITE });
    expect(ours.status).toBe(204);
    expect(ours.headers.get('access-control-allow-origin')).toBe(SITE);
    const theirs = await send('OPTIONS', undefined, { origin: 'https://elsewhere.example' });
    expect(theirs.headers.get('access-control-allow-origin')).toBeNull();
    // A refusal carries the header too, or the page could not read it.
    const refused = await send('POST', {}, { origin: SITE });
    expect(refused.headers.get('access-control-allow-origin')).toBe(SITE);
    expect((await send('PUT', {})).status).toBe(405);
  });

  it('asks the app to try again when the database is down', async () => {
    const down: Settings = { ...settings, query: () => Promise.reject(new Error('down')) };
    const res = await handle(
      new Request(URL, { method: 'POST', body: JSON.stringify(upload()) }),
      down,
    );
    expect(res.status).toBe(503);
  });
});
