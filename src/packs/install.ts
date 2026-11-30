/**
 * Installs private faction packs (P1): validates a pack against the contract in `types.ts` and
 * registers it through the same registries the core uses (faction data in `catalog.ts`, lists
 * in `lists.ts`, abilities in `abilities/effects.ts`, hooks in `engine/extensions.ts`). Pure
 * and DOM-free, so tests, the worker and the app share it. Installing is idempotent for the
 * same pack object and throws on any collision with the core or another pack.
 */
import {
  packFactionInfo,
  registerPackFaction,
  type FactionSlug,
  type Lore,
} from '../data/catalog.js';
import { registerPackLists, type ArmyList } from '../data/lists.js';
import { FactionSchema, LoreContentSchema, type Faction } from '../data/schema/index.js';
import { getAbility, registerAbility } from '../engine/abilities/effects.js';
import { registerExtension, registerNpcHook } from '../engine/extensions.js';
import { checkList } from '../rules/army/legality.js';
import type { FactionPack, PackRef } from './types.js';

const PACK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const INSTALLED = new Map<string, { pack: FactionPack; slug: FactionSlug }>();

/** Every ability id and name in the pack's data, to check the behaviour modules against. */
function dataAbilities(faction: Faction, lores: Lore[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const a of faction.battleTraits) out.set(a.id, a.name);
  for (const f of faction.battleFormations) for (const a of f.abilities) out.set(a.id, a.name);
  for (const w of faction.warscrolls) for (const a of w.abilities) out.set(a.id, a.name);
  for (const t of faction.enhancements)
    for (const o of t.options) out.set(o.ability.id, o.ability.name);
  for (const l of lores) for (const a of l.abilities) out.set(a.id, a.name);
  return out;
}

export function installPack(pack: FactionPack): void {
  const have = INSTALLED.get(pack.id);
  if (have?.pack === pack) return;
  function fail(message: string): never {
    throw new Error(`pack ${pack.id}: ${message}`);
  }
  if (have) fail('another pack with this id is installed');
  if (!PACK_ID.test(pack.id)) fail('the id must be kebab-case');
  if (!Number.isInteger(pack.version) || pack.version < 1) fail('version must be an integer ≥ 1');
  if (!pack.label.trim()) fail('label is empty');

  const parsed = FactionSchema.safeParse(pack.faction);
  if (!parsed.success) fail(`faction data does not match the schema: ${parsed.error.message}`);
  const faction = parsed.data as Faction;
  const lores: Lore[] = [];
  for (const raw of pack.lores ?? []) {
    const lore = LoreContentSchema.safeParse(raw);
    if (!lore.success) fail(`lore does not match the schema: ${lore.error.message}`);
    lores.push(lore.data as unknown as Lore);
  }
  const known = dataAbilities(faction, lores);
  for (const def of pack.abilities ?? []) {
    if (getAbility(def.id)) fail(`ability id "${def.id}" is already registered`);
    const name = known.get(def.id);
    if (def.bsdata && name === undefined) fail(`ability "${def.id}" is not in the pack's data`);
    if (name !== undefined && name !== def.name) {
      fail(`ability "${def.id}" is named "${def.name}" but the data says "${name}"`);
    }
  }

  registerPackFaction(
    { slug: faction.slug, packId: pack.id, packVersion: pack.version, label: pack.label },
    faction,
    lores,
  );
  for (const def of pack.abilities ?? []) registerAbility(def);
  const factions = [faction.slug];
  if (pack.extension) registerExtension({ ...pack.extension, packId: pack.id, factions });
  if (pack.npc) registerNpcHook({ ...pack.npc, packId: pack.id, factions });
  const lists: ArmyList[] = pack.lists ?? [];
  for (const list of lists) {
    if (list.faction !== faction.slug) fail(`list "${list.id}" is not of the pack's faction`);
    const check = checkList(list);
    if (!check.legal) fail(`list "${list.id}" is not legal: ${check.problems[0]!.message}`);
  }
  registerPackLists(lists);
  INSTALLED.set(pack.id, { pack, slug: faction.slug });
}

/** Every installed pack, in install order. */
export function installedPacks(): PackRef[] {
  return [...INSTALLED.values()].map(({ pack }) => ({ id: pack.id, version: pack.version }));
}

/** The packs two lists play (for `GameRecord.packs`); [] for core factions only. */
export function packRefsFor(lists: readonly ArmyList[]): PackRef[] {
  const out: PackRef[] = [];
  for (const list of lists) {
    const info = packFactionInfo(list.faction);
    if (info && !out.some((r) => r.id === info.packId)) {
      out.push({ id: info.packId, version: info.packVersion });
    }
  }
  return out;
}

/**
 * Why a saved game cannot be replayed here, or null when it can: a pack it played is not
 * installed, or is installed at another version.
 */
export function packMismatch(refs: readonly PackRef[] | undefined): string | null {
  for (const ref of refs ?? []) {
    const have = INSTALLED.get(ref.id);
    if (!have) return `This saved game needs the private pack "${ref.id}", which is not installed.`;
    if (have.pack.version !== ref.version) {
      return `This saved game was played with version ${ref.version} of the private pack "${ref.id}"; version ${have.pack.version} is installed.`;
    }
  }
  return null;
}
