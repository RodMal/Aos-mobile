/**
 * What the game store accepts: the app's upload envelope (`UploadBody` in
 * `src/ui/game/upload.ts`) around a saved game (`GameRecord` in `src/ui/game/session.ts`).
 *
 * Only the shape is checked here. Whether the game replays legally is checked when training
 * reads it, with the code of its own rules version (docs/NPC-LEARNING.md), so the service does
 * not change when the rules do. It imports nothing from the app for the same reason.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';

const name = z.string().min(1).max(200);
const slug = z
  .string()
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const ListSchema = z.strictObject({
  id: z.string().min(1).max(100),
  title: z.string().min(1).max(100),
  faction: slug,
  formation: name,
  spellLore: name.optional(),
  prayerLore: name.optional(),
  manifestationLore: name.optional(),
  tacticCards: z.tuple([name, name]),
  units: z
    .array(
      z.strictObject({
        name,
        regiment: z.number().int().min(0).max(20),
        reinforced: z.boolean().optional(),
        general: z.boolean().optional(),
        enhancements: z.array(name).max(10).optional(),
        weapons: z.record(z.string().max(200), z.number().int().min(0)).optional(),
      }),
    )
    .min(1)
    .max(60),
  factionTerrain: name.optional(),
  placeholder: z.boolean().optional(),
});

/** A finished game. Private packs never leave the device, so a record with `packs` is refused. */
const RecordSchema = z.strictObject({
  v: z.literal(1),
  rules: z.number().int().min(1).max(1_000_000),
  seed: z.number().int(),
  humanPlayer: z.union([z.literal(0), z.literal(1)]),
  deploy: z.literal(true).optional(),
  battleplan: slug,
  lists: z.tuple([ListSchema, ListSchema]),
  npc: z
    .strictObject({
      version: z.number().int().min(0),
      memoryHash: z.string().max(64),
      style: z.literal('bold').optional(),
    })
    .optional(),
  actions: z
    .array(z.looseObject({ t: z.string().max(60) }))
    .min(1)
    .max(20_000),
});

export const UploadSchema = z.strictObject({
  schemaVersion: z.string().min(1).max(20),
  rulesVersion: z.number().int().min(1).max(1_000_000),
  npcVersion: z.number().int().min(0).max(1_000_000),
  deviceId: z.uuid(),
  record: RecordSchema,
});

export type Upload = z.infer<typeof UploadSchema>;

/** JSON with every object's keys in order, so the same game always gives the same text. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** The game's id: a hash of what was played, whoever sends it and whatever its lists are titled. */
export function gameHash(record: Upload['record']): string {
  const { rules, seed, humanPlayer, deploy, battleplan, lists, actions } = record;
  const played = lists.map(({ id: _id, title: _title, ...list }) => list);
  return createHash('sha256')
    .update(stable({ rules, seed, humanPlayer, deploy, battleplan, played, actions }))
    .digest('hex');
}
