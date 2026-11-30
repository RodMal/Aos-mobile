/**
 * The zod schema of an army list as it is saved, exported and stored in a game record. It
 * checks the shape only; whether the names exist and the list is legal is `checkList`'s job
 * (`src/rules/army/legality.ts`).
 */
import { z } from 'zod';
import type { ArmyList } from './lists.js';

const name = z.string().min(1).max(200);

export const ArmyListUnitSchema = z.object({
  name,
  regiment: z.number().int().min(0).max(20),
  reinforced: z.boolean().optional(),
  general: z.boolean().optional(),
  enhancements: z.array(name).max(10).optional(),
  weapons: z.record(z.string(), z.number().int().min(0)).optional(),
});

export const ArmyListSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().min(1).max(100),
  // A core faction or a private pack's (P1). Whether it is installed is checked where the list is
  // used (`checkList`, `pickableLists`), so a saved list of a missing pack is kept, not dropped.
  faction: z
    .string()
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  formation: name,
  spellLore: name.optional(),
  prayerLore: name.optional(),
  manifestationLore: name.optional(),
  tacticCards: z.tuple([name, name]),
  units: z.array(ArmyListUnitSchema).min(1).max(60),
  factionTerrain: name.optional(),
  placeholder: z.boolean().optional(),
});

/** Parses an unknown value as an army list; null when it does not have the shape. */
export function parseArmyList(value: unknown): ArmyList | null {
  const parsed = ArmyListSchema.safeParse(value);
  return parsed.success ? (parsed.data as ArmyList) : null;
}
