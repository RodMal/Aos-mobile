/**
 * The game store (RG3): stores finished games for training. Plain request in, response out, with
 * the database passed in, so the tests run it against a local Postgres.
 *
 * - `POST` stores one game: 201, or 409 when it is stored already (the app drops both from its
 *   queue). 400 or 413: refused for good. 429: over a daily limit, the app tries again later.
 * - `GET ?after=<id>&limit=<n>` returns stored games in order; needs the read secret.
 * - `DELETE` with `{ deviceId }` removes every game that device sent. The id is random and known
 *   only to the device, so knowing it is the permission.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { gameHash, UploadSchema } from './record.js';

/** Runs one statement; `$1`, `$2`... are filled from `params`. */
export type Query = (text: string, params: unknown[]) => Promise<Record<string, unknown>[]>;

export interface Settings {
  query: Query;
  /** The bearer token `GET` needs. */
  readSecret: string;
  /** Keys the hash of internet addresses. */
  rateSalt: string;
  /** Sites whose pages may call the service. */
  origins: readonly string[];
}

/** A game is 40 to 60 KB; the largest accepted is well above that. */
export const MAX_BYTES = 400_000;
export const PER_DEVICE = 250;
export const PER_ADDRESS = 500;
export const PER_DAY = 2_000;
/** Most games in one `GET`: under Vercel's 4.5 MB for a response at the usual size. */
export const PAGE = 50;
/** `GET` stops a page before it grows past this, so large games cannot break it. */
const PAGE_BYTES = 4_000_000;

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

function cors(request: Request, origins: readonly string[]): Record<string, string> {
  const origin = request.headers.get('origin');
  const base = { vary: 'origin' };
  if (!origin || !origins.includes(origin)) return base;
  return {
    ...base,
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, DELETE',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
  };
}

/** The body as text, or null when it is larger than `max` bytes. */
async function readBody(request: Request, max: number): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > max) return null;
  const bytes = new Uint8Array(await request.arrayBuffer());
  return bytes.byteLength > max ? null : new TextDecoder().decode(bytes);
}

function parse<T>(schema: z.ZodType<T>, text: string): T | null {
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Counts this upload; false when the device, the address or the whole service is over its limit. */
async function withinLimits(s: Settings, deviceId: string, address: string): Promise<boolean> {
  const hashed = createHmac('sha256', s.rateSalt).update(address).digest('hex').slice(0, 32);
  await s.query('DELETE FROM upload_counts WHERE day < current_date - 1', []);
  for (const [who, limit] of [
    [`device:${deviceId}`, PER_DEVICE],
    [`address:${hashed}`, PER_ADDRESS],
    ['all', PER_DAY],
  ] as const) {
    const [row] = await s.query(
      `INSERT INTO upload_counts (day, who, n) VALUES (current_date, $1, 1)
       ON CONFLICT (day, who) DO UPDATE SET n = upload_counts.n + 1 RETURNING n`,
      [who],
    );
    if (Number(row?.n) > limit) return false;
  }
  return true;
}

async function store(request: Request, s: Settings): Promise<[number, unknown]> {
  const text = await readBody(request, MAX_BYTES);
  if (text === null) return [413, { error: 'too large' }];
  const upload = parse(UploadSchema, text);
  if (!upload || upload.rulesVersion !== upload.record.rules) {
    return [400, { error: 'not a finished game' }];
  }
  // Vercel sets this header itself, so a caller cannot choose it.
  const address = request.headers.get('x-real-ip') ?? 'unknown';
  if (!(await withinLimits(s, upload.deviceId, address))) return [429, { error: 'try later' }];
  const rows = await s.query(
    `INSERT INTO games (hash, device_id, schema_version, rules_version, npc_version, record)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb) ON CONFLICT (hash) DO NOTHING RETURNING id`,
    [
      gameHash(upload.record),
      upload.deviceId,
      upload.schemaVersion,
      upload.rulesVersion,
      upload.npcVersion,
      JSON.stringify(upload.record),
    ],
  );
  return rows.length > 0 ? [201, { stored: true }] : [409, { stored: false }];
}

function mayRead(request: Request, secret: string): boolean {
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const wanted = Buffer.from(`Bearer ${secret}`);
  return secret !== '' && given.length === wanted.length && timingSafeEqual(given, wanted);
}

async function list(request: Request, s: Settings): Promise<[number, unknown]> {
  if (!mayRead(request, s.readSecret)) return [401, { error: 'not allowed' }];
  const q = new URL(request.url).searchParams;
  const after = Number(q.get('after') ?? 0);
  const limit = Number(q.get('limit') ?? PAGE);
  if (!Number.isSafeInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1) {
    return [400, { error: 'after and limit must be whole numbers' }];
  }
  const rows = await s.query(
    `SELECT id, received_at, device_id, schema_version, rules_version, npc_version, record
     FROM games WHERE id > $1 ORDER BY id LIMIT $2`,
    [after, Math.min(limit, PAGE)],
  );
  const games: unknown[] = [];
  let next: number | null = null;
  let bytes = 0;
  for (const r of rows) {
    const game = {
      id: Number(r.id),
      receivedAt: r.received_at,
      schemaVersion: r.schema_version,
      rulesVersion: r.rules_version,
      npcVersion: r.npc_version,
      deviceId: r.device_id,
      record: r.record,
    };
    bytes += JSON.stringify(game).length;
    if (games.length > 0 && bytes > PAGE_BYTES) break;
    games.push(game);
    next = game.id;
  }
  return [200, { games, next }];
}

async function forget(request: Request, s: Settings): Promise<[number, unknown]> {
  const text = await readBody(request, 1_000);
  const body = text === null ? null : parse(z.strictObject({ deviceId: z.uuid() }), text);
  if (!body) return [400, { error: 'deviceId is required' }];
  const rows = await s.query('DELETE FROM games WHERE device_id = $1 RETURNING id', [
    body.deviceId,
  ]);
  return [200, { deleted: rows.length }];
}

export async function handle(request: Request, s: Settings): Promise<Response> {
  const headers = cors(request, s.origins);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  const run = { POST: store, GET: list, DELETE: forget }[request.method];
  if (!run) return json(405, { error: 'method not allowed' }, headers);
  try {
    const [status, body] = await run(request, s);
    return json(status, body, headers);
  } catch (e) {
    // The database is unreachable or full: the app keeps the game and tries again.
    console.error('game store:', e instanceof Error ? e.message : e);
    return json(503, { error: 'try later' }, headers);
  }
}
