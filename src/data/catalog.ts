import { EXTRA_TACTIC_CARDS } from './extraTactics.js';
import loresJson from '../../data/lores.json';
import rulesetJson from '../../data/ruleset.json';
import citiesOfSigmarJson from '../../data/factions/cities-of-sigmar.json';
import ogorMawtribesJson from '../../data/factions/ogor-mawtribes.json';
import bladesOfKhorneJson from '../../data/factions/blades-of-khorne.json';
import disciplesOfTzeentchJson from '../../data/factions/disciples-of-tzeentch.json';
import fleshEaterCourtsJson from '../../data/factions/flesh-eater-courts.json';
import idonethDeepkinJson from '../../data/factions/idoneth-deepkin.json';
import ironjawzJson from '../../data/factions/ironjawz.json';
import khazaliteHoldsJson from '../../data/factions/khazalite-holds.json';
import kruleboyzJson from '../../data/factions/kruleboyz.json';
import luminethRealmLordsJson from '../../data/factions/lumineth-realm-lords.json';
import nighthauntJson from '../../data/factions/nighthaunt.json';
import daughtersOfKhaineJson from '../../data/factions/daughters-of-khaine.json';
import seraphonJson from '../../data/factions/seraphon.json';
import sylvanethJson from '../../data/factions/sylvaneth.json';
import universalJson from '../../data/factions/universal.json';
import { withPointsUpdate } from './pointsUpdate.js';
import { withRulesUpdate } from './rulesUpdate.js';
import type { Ability, Faction, Warscroll } from './schema/index.js';

/**
 * The BSData-derived game data (see data/SOURCE.md). The JSON was validated against the zod
 * schemas when BSData-parser generated it; `catalog.test.ts` re-validates the copies here.
 */
export type CoreFactionSlug =
  | 'sylvaneth'
  | 'seraphon'
  | 'daughters-of-khaine'
  | 'cities-of-sigmar'
  | 'ogor-mawtribes'
  | 'blades-of-khorne'
  | 'disciples-of-tzeentch'
  | 'khazalite-holds'
  | 'nighthaunt'
  | 'lumineth-realm-lords'
  | 'idoneth-deepkin'
  | 'flesh-eater-courts'
  | 'ironjawz'
  | 'kruleboyz';

/**
 * A faction's slug: a core faction, or one a private faction pack installed (P1,
 * `docs/PRIVATE-PACKS.md`). Use `factionOf` to look one up; it throws on an unknown slug.
 */
export type FactionSlug = string;

/** The core factions, in picker order. */
export const CORE_FACTION_SLUGS: readonly CoreFactionSlug[] = [
  'sylvaneth',
  'seraphon',
  'daughters-of-khaine',
  'cities-of-sigmar',
  'ogor-mawtribes',
  'blades-of-khorne',
  'disciples-of-tzeentch',
  'khazalite-holds',
  'nighthaunt',
  'lumineth-realm-lords',
  'idoneth-deepkin',
  'flesh-eater-courts',
  'ironjawz',
  'kruleboyz',
];

export interface Lore {
  id: string;
  name: string;
  kind: 'spell' | 'prayer' | 'manifestation';
  abilities: Ability[];
  summons?: { abilityId: string; warscrollId: string }[];
}

export interface BattleTacticCard {
  id: string;
  name: string;
  sections: { name: string; text: string }[];
}

/**
 * Every installed faction by slug: the core ones (with the latest battlescroll's points over
 * the data, `pointsUpdate.ts`), plus any a pack registered with
 * `registerPackFaction`. Index it with a core slug, or use `factionOf` for any slug.
 */
export const FACTIONS: Record<CoreFactionSlug, Faction> & Partial<Record<string, Faction>> = {
  sylvaneth: withPointsUpdate('sylvaneth', sylvanethJson as unknown as Faction),
  seraphon: withPointsUpdate('seraphon', seraphonJson as unknown as Faction),
  'daughters-of-khaine': withPointsUpdate(
    'daughters-of-khaine',
    daughtersOfKhaineJson as unknown as Faction,
  ),
  'cities-of-sigmar': withPointsUpdate('cities-of-sigmar', citiesOfSigmarJson as unknown as Faction),
  'ogor-mawtribes': withRulesUpdate(withPointsUpdate('ogor-mawtribes', ogorMawtribesJson as unknown as Faction)),
  'blades-of-khorne': withPointsUpdate('blades-of-khorne', bladesOfKhorneJson as unknown as Faction),
  'disciples-of-tzeentch': withRulesUpdate(withPointsUpdate('disciples-of-tzeentch', disciplesOfTzeentchJson as unknown as Faction)),
  'khazalite-holds': withPointsUpdate('khazalite-holds', khazaliteHoldsJson as unknown as Faction),
  nighthaunt: withPointsUpdate('nighthaunt', nighthauntJson as unknown as Faction),
  'lumineth-realm-lords': withPointsUpdate('lumineth-realm-lords', luminethRealmLordsJson as unknown as Faction),
  'idoneth-deepkin': withPointsUpdate('idoneth-deepkin', idonethDeepkinJson as unknown as Faction),
  'flesh-eater-courts': withPointsUpdate(
    'flesh-eater-courts',
    fleshEaterCourtsJson as unknown as Faction,
  ),
  ironjawz: withPointsUpdate('ironjawz', ironjawzJson as unknown as Faction),
  kruleboyz: withPointsUpdate('kruleboyz', kruleboyzJson as unknown as Faction),
};

/** A pack faction's registration (P1): which pack it came from and how pickers name it. */
export interface PackFactionInfo {
  slug: string;
  packId: string;
  packVersion: number;
  /** The picker's name for it, e.g. "Seraphon (new battletome)". */
  label: string;
}

const PACK_FACTIONS = new Map<string, PackFactionInfo>();
const PACK_LORES: Lore[] = [];

export const UNIVERSAL = universalJson as unknown as Faction;

export const LORES: Lore[] = (loresJson as unknown as { lores: Lore[] }).lores;

const POOL = (rulesetJson as unknown as { battleTacticCards: { pool: BattleTacticCard[] } })
  .battleTacticCards.pool;
/** The season's cards: the pinned data's, then those printed since (`extraTactics.ts`). */
export const TACTIC_CARDS: BattleTacticCard[] = [
  ...POOL,
  ...EXTRA_TACTIC_CARDS.filter((x) => !POOL.some((c) => c.name === x.name)),
];

/** The BSData commit the data was generated from. */
export const DATA_VERSION: string = (sylvanethJson as { dataVersion: string }).dataVersion;

/** The faction with this slug; throws when no core faction or installed pack has it. */
export function factionOf(slug: FactionSlug): Faction {
  const f = FACTIONS[slug];
  if (!f) throw new Error(`faction "${slug}" is not installed`);
  return f;
}

/** True when a core faction or an installed pack has this slug. */
export function isKnownFaction(slug: string): boolean {
  return Object.hasOwn(FACTIONS, slug);
}

/** Every installed faction slug, the core ones first, then packs in install order. */
export function factionSlugs(): FactionSlug[] {
  return [...CORE_FACTION_SLUGS, ...PACK_FACTIONS.keys()];
}

/** What pickers and the top bar call a faction: a pack's label, else the faction's name. */
export function factionLabel(slug: FactionSlug): string {
  return PACK_FACTIONS.get(slug)?.label ?? factionOf(slug).name;
}

/** The pack a faction came from, or undefined for a core faction. */
export function packFactionInfo(slug: FactionSlug): PackFactionInfo | undefined {
  return PACK_FACTIONS.get(slug);
}

/** Every lore's content: `lores.json`, then the lores packs registered. */
export function allLores(): Lore[] {
  return PACK_LORES.length === 0 ? LORES : [...LORES, ...PACK_LORES];
}

/** Every warscroll of every installed faction and the universal file. */
function allWarscrollSources(): Faction[] {
  return [...factionSlugs().map(factionOf), UNIVERSAL];
}

/**
 * Registers a pack's faction and lore content (P1). Throws if the slug, the faction id, a
 * warscroll id or a lore id is already taken, so a pack can never shadow core data.
 */
export function registerPackFaction(info: PackFactionInfo, faction: Faction, lores: Lore[]): void {
  checkPackFaction(info, faction, lores);
  FACTIONS[info.slug] = faction;
  PACK_FACTIONS.set(info.slug, info);
  PACK_LORES.push(...lores);
}

/** Undoes `registerPackFaction` (a pack whose later checks failed is never half-installed). */
export function unregisterPackFaction(slug: string, lores: Lore[]): void {
  if (!PACK_FACTIONS.has(slug)) return;
  Reflect.deleteProperty(FACTIONS, slug);
  PACK_FACTIONS.delete(slug);
  for (const l of lores) {
    const i = PACK_LORES.indexOf(l);
    if (i >= 0) PACK_LORES.splice(i, 1);
  }
}

/** Throws if a pack faction's slug, faction id, warscroll ids or lore ids are taken. */
export function checkPackFaction(info: PackFactionInfo, faction: Faction, lores: Lore[]): void {
  if (isKnownFaction(info.slug) || faction.slug !== info.slug) {
    throw new Error(`pack ${info.packId}: faction slug "${faction.slug}" is taken or mismatched`);
  }
  const sources = allWarscrollSources();
  if (sources.some((f) => f.id === faction.id)) {
    throw new Error(`pack ${info.packId}: faction id "${faction.id}" is taken`);
  }
  const taken = new Set(sources.flatMap((f) => f.warscrolls.map((w) => w.id)));
  for (const w of faction.warscrolls) {
    if (taken.has(w.id)) throw new Error(`pack ${info.packId}: warscroll id "${w.id}" is taken`);
  }
  const loreIds = new Set(allLores().map((l) => l.id));
  for (const l of lores) {
    if (loreIds.has(l.id)) throw new Error(`pack ${info.packId}: lore id "${l.id}" is taken`);
  }
}

/** Normalises a BSData or user-pasted name (case, apostrophe and dash insensitive). */
export const normalizeName = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const norm = normalizeName;

/** Matches an installed faction by slug, faction name or picker label. */
export function matchFaction(name: string): FactionSlug | null {
  const want = normalizeName(name);
  if (!want) return null;
  for (const slug of factionSlugs()) {
    if (
      normalizeName(slug) === want ||
      normalizeName(factionOf(slug).name) === want ||
      normalizeName(factionLabel(slug)) === want
    ) {
      return slug;
    }
  }
  return null;
}

/** A normalised name with the plural "s" of each word dropped. */
const singular = (name: string): string => name.replace(/s\b/g, '');

/** Finds a warscroll in one faction by name, or null when not present. */
export function matchWarscroll(faction: FactionSlug, name: string): Warscroll | null {
  const want = normalizeName(name);
  if (!want) return null;
  const { warscrolls } = factionOf(faction);
  const exact = warscrolls.find((w) => normalizeName(w.name) === want);
  if (exact) return exact;
  // The app and the data can differ by a plural ("Rune Axe and Shields", "Rune Axes and Shields").
  const loose = warscrolls.filter((w) => singular(normalizeName(w.name)) === singular(want));
  return loose.length === 1 ? loose[0]! : null;
}

/** Finds a battle formation in one faction by name, or null when not present. */
export function matchFormation(
  faction: FactionSlug,
  name: string,
): Faction['battleFormations'][number] | null {
  const want = normalizeName(name);
  if (!want) return null;
  return factionOf(faction).battleFormations.find((f) => normalizeName(f.name) === want) ?? null;
}

/** Finds a lore entry in one faction by name, or null when not present. */
export function matchLoreRef(
  faction: FactionSlug,
  name: string,
): Faction['lores'][number] | null {
  const want = normalizeName(name);
  if (!want) return null;
  return factionOf(faction).lores.find((l) => normalizeName(l.name) === want) ?? null;
}

/** Finds an enhancement table and option in one faction by name, or null when not present. */
export function matchEnhancement(
  faction: FactionSlug,
  name: string,
): {
  table: Faction['enhancements'][number];
  option: Faction['enhancements'][number]['options'][number];
} | null {
  const want = normalizeName(name);
  if (!want) return null;
  for (const table of factionOf(faction).enhancements) {
    const option = table.options.find((o) => normalizeName(o.name) === want);
    if (option) return { table, option };
  }
  return null;
}

/** Finds a battle tactic card by name, or null when not present. */
export function matchTacticCard(name: string): BattleTacticCard | null {
  const want = normalizeName(name);
  if (!want) return null;
  return TACTIC_CARDS.find((c) => normalizeName(c.name) === want) ?? null;
}

/** Finds a warscroll by exact name (case and punctuation insensitive) in a faction or universal. */
export function findWarscroll(faction: FactionSlug, name: string): Warscroll {
  const want = norm(name);
  for (const source of [factionOf(faction), UNIVERSAL]) {
    const hit = source.warscrolls.find((w) => norm(w.name) === want);
    if (hit) return hit;
  }
  throw new Error(`warscroll "${name}" not found in ${faction}`);
}

export function warscrollById(id: string): Warscroll {
  for (const source of allWarscrollSources()) {
    const hit = source.warscrolls.find((w) => w.id === id);
    if (hit) return hit;
  }
  throw new Error(`warscroll id "${id}" not found`);
}

export function findLore(faction: FactionSlug, name: string): Lore {
  const want = norm(name);
  const ref = factionOf(faction).lores.find((l) => norm(l.name) === want);
  if (!ref) throw new Error(`lore "${name}" not found in ${faction}`);
  const lore = allLores().find((l) => l.id === ref.loreRef);
  if (!lore) throw new Error(`lore "${name}" (${ref.loreRef}) missing from lores.json`);
  return lore;
}

export function findTacticCard(name: string): BattleTacticCard {
  const want = norm(name);
  const card = TACTIC_CARDS.find((c) => norm(c.name) === want);
  if (!card) throw new Error(`battle tactic card "${name}" not found`);
  return card;
}

/** Finds an enhancement option (heroic trait, artefact, ...) by name. */
export function findEnhancement(
  faction: FactionSlug,
  name: string,
): { group: string; ability: Ability } {
  const want = norm(name);
  for (const group of factionOf(faction).enhancements) {
    for (const option of group.options) {
      if (norm(option.name) === want) return { group: group.name, ability: option.ability };
    }
  }
  throw new Error(`enhancement "${name}" not found in ${faction}`);
}

export function findFormation(faction: FactionSlug, name: string): Faction['battleFormations'][number] {
  const want = norm(name);
  const hit = factionOf(faction).battleFormations.find((f) => norm(f.name) === want);
  if (!hit) throw new Error(`battle formation "${name}" not found in ${faction}`);
  return hit;
}
