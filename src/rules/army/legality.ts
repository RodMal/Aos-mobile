/**
 * Army list legality under the GHB 2026-27 rules held in `data/ruleset.json` (L3): the points
 * limit, regiments (leaders, sizes, the units each leader may take), one general, unique units,
 * reinforcement, enhancement limits (heroic traits, artefacts, and at most one monstrous trait,
 * I122), the battle formation, lores, battle tactic cards and faction terrain. Every number
 * comes from the data; where the data has no rule the check does not invent one (see
 * RULES-DECISIONS I124-I126). Pure.
 *
 * Also the builder's helpers: which heroes may lead, which units a leader may take, and which
 * enhancements a unit may have.
 */
import rulesetJson from '../../../data/ruleset.json';
import { factionOf, isKnownFaction, TACTIC_CARDS, type FactionSlug } from '../../data/catalog.js';
import { listPoints, type ArmyList, type ArmyListUnit } from '../../data/lists.js';
import type { EnhancementTable, Faction, Ruleset, Warscroll } from '../../data/schema/index.js';

export const RULESET = rulesetJson as unknown as Ruleset;

/** I122: a list may take at most one monstrous trait. */
export const MONSTROUS_TRAITS_PER_ARMY = 1;

export interface ListProblem {
  /** Plain words for the builder. */
  message: string;
  /** Index in `list.units`, when the problem is about one unit. */
  unit?: number;
  /** Regiment number, when the problem is about one regiment. */
  regiment?: number;
}

export interface ListCheck {
  points: number;
  limit: number;
  legal: boolean;
  problems: ListProblem[];
}

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const bare = (k: string): string => k.replace(/\s*\(.*\)$/, '').toUpperCase();

/** A faction's own warscroll by name, or null (lists take only their faction's units). */
export function warscrollNamed(faction: FactionSlug, name: string): Warscroll | null {
  const want = norm(name);
  return factionOf(faction).warscrolls.find((w) => norm(w.name) === want) ?? null;
}

const hasKeyword = (w: Warscroll, keyword: string): boolean =>
  w.keywords.some((k) => bare(k) === keyword.toUpperCase());

const isFactionTerrain = (w: Warscroll): boolean => hasKeyword(w, 'FACTION TERRAIN');

/** Unique units and their Scourge variants are the same character. */
const uniqueKey = (w: Warscroll): string => w.variantOfId ?? w.id;

/**
 * The leader a no-points unit comes with: a unit of the same faction whose regiment options
 * require it by warscroll (`min`). The Shadow Queen comes with Morathi-Khaine (DK3). Else null.
 */
export function companionLeader(faction: FactionSlug, w: Warscroll): Warscroll | null {
  if (w.points !== null) return null;
  return (
    factionOf(faction).warscrolls.find((l) =>
      l.regimentOptions.some((o) => o.kind === 'warscroll' && o.value === w.id && !!o.min),
    ) ?? null
  );
}

/**
 * Units a list may field in a regiment: priced (or a no-points unit its leader requires, DK3),
 * matched play, not terrain or a manifestation.
 */
export function fieldable(w: Warscroll, faction: FactionSlug): boolean {
  return (
    (w.points !== null || companionLeader(faction, w) !== null) &&
    !w.isManifestation &&
    !isFactionTerrain(w) &&
    (RULESET.legendsAllowed || !w.legends) &&
    w.keywords.some((k) => RULESET.regiments.allowedKeywords.includes(bare(k)))
  );
}

/** Heroes that may lead a regiment; for the general's regiment, those that may be the general. */
export function leaderChoices(faction: FactionSlug, general: boolean): Warscroll[] {
  return factionOf(faction).warscrolls.filter(
    (w) =>
      fieldable(w, faction) &&
      w.isHero &&
      (!general || w.canBeGeneral) &&
      !companionLeader(faction, w),
  );
}

type RegimentOption = Warscroll['regimentOptions'][number];

function optionMatches(option: RegimentOption, unit: Warscroll): boolean {
  if (!!option.heroes !== unit.isHero) return false;
  if (option.excludeWarscrollIds?.includes(unit.id)) return false;
  if (option.excludeKeywords?.some((k) => hasKeyword(unit, k))) return false;
  if (option.kind === 'keyword') return hasKeyword(unit, option.value);
  if (option.kind === 'warscroll') return unit.id === option.value;
  return option.warscrollIds?.includes(unit.id) ?? false;
}

/**
 * An option without a cap. The data prints "any number" of a hero group (Kromdron Nobles,
 * Bloodbound Warmongers) as a cap of 0 that the leader lifts, and the parser keeps the 0 (I701).
 */
const isUncapped = (o: RegimentOption): boolean => !o.max;

/** The units (heroes and others) this leader's regiment options allow. */
export function regimentUnitChoices(faction: FactionSlug, leader: Warscroll): Warscroll[] {
  return factionOf(faction).warscrolls.filter(
    (w) => fieldable(w, faction) && leader.regimentOptions.some((o) => optionMatches(o, w)),
  );
}

/**
 * Whether the leader's options take all these units, the capped options (`max`) each taking at
 * most that many: units matching an uncapped option are free; the rest are matched to capped
 * options by augmenting paths (regiments are small).
 */
function regimentFits(leader: Warscroll, units: Warscroll[]): number[] {
  const options = leader.regimentOptions;
  const unmatched: number[] = [];
  const capped: number[] = [];
  units.forEach((u, i) => {
    const any = options.filter((o) => optionMatches(o, u));
    if (any.length === 0) unmatched.push(i);
    else if (!any.some(isUncapped)) capped.push(i);
  });
  const slots: number[] = [];
  options.forEach((o, k) => {
    for (let n = 0; n < (isUncapped(o) ? 0 : o.max!); n++) slots.push(k);
  });
  const owner = new Array<number>(slots.length).fill(-1);
  const assign = (i: number, seen: boolean[]): boolean => {
    for (let s = 0; s < slots.length; s++) {
      if (seen[s] || !optionMatches(options[slots[s]!]!, units[i]!)) continue;
      seen[s] = true;
      if (owner[s] === -1 || assign(owner[s]!, seen)) {
        owner[s] = i;
        return true;
      }
    }
    return false;
  };
  for (const i of capped)
    if (!assign(i, new Array<boolean>(slots.length).fill(false))) unmatched.push(i);
  return unmatched.sort((a, b) => a - b);
}

/** How many units, the leader included, this regiment may have. */
export function regimentSize(units: Warscroll[], general: boolean): number {
  const r = RULESET.regiments;
  const bonus = units.reduce(
    (n, u) => n + (r.slotBonuses.find((b) => b.warscrollId === u.id)?.plus ?? 0),
    0,
  );
  return (general ? r.maxUnitsWithGeneral : r.maxUnits) + bonus;
}

const isMonstrousTable = (t: EnhancementTable): boolean => /monstrous trait/i.test(t.name);

/** How many enhancements of this table a list may take. */
export function tableLimit(table: EnhancementTable): number {
  const e = RULESET.enhancements;
  if (table.kind === 'heroicTrait') return Math.min(table.max, e.heroicTraits);
  if (table.kind === 'artefact') return Math.min(table.max, e.artefacts);
  if (isMonstrousTable(table)) return Math.min(table.max, MONSTROUS_TRAITS_PER_ARMY);
  return table.max;
}

/** The enhancement tables with the options this unit may have (empty tables left out). */
export function enhancementChoices(
  faction: FactionSlug,
  unit: Warscroll,
): { table: EnhancementTable; options: EnhancementTable['options'] }[] {
  return factionOf(faction)
    .enhancements.map((table) => ({
      table,
      options: table.options.filter((o) => o.restrictions.eligibleWarscrollIds.includes(unit.id)),
    }))
    .filter((c) => c.options.length > 0 && tableLimit(c.table) > 0);
}

function findOption(f: Faction, name: string) {
  const want = norm(name);
  for (const table of f.enhancements) {
    const option = table.options.find((o) => norm(o.name) === want);
    if (option) return { table, option };
  }
  return null;
}

/** Checks a list against the data and the GHB 2026-27 rules. */
export function checkList(list: ArmyList): ListCheck {
  const problems: ListProblem[] = [];
  const add = (message: string, where: Omit<ListProblem, 'message'> = {}): void => {
    problems.push({ message, ...where });
  };
  const limit = RULESET.points.default;
  const points = listPoints(list).total;
  // A saved list of a private faction pack that is not installed here (P1).
  if (!isKnownFaction(list.faction)) {
    add(`The faction "${list.faction}" is not installed.`);
    return { points, limit, legal: false, problems };
  }
  const faction = factionOf(list.faction);
  if (points > limit) add(`${points} points is over the ${limit}-point limit.`);

  // Units.
  const scrolls: (Warscroll | null)[] = list.units.map((u, i) => {
    const w = warscrollNamed(list.faction, u.name);
    if (!w) add(`${u.name} is not a ${faction.name} unit.`, { unit: i });
    else if (!fieldable(w, list.faction)) add(`${u.name} can't be taken in a list.`, { unit: i });
    return w;
  });
  if (list.units.length === 0) add('The list has no units.');
  list.units.forEach((u, i) => {
    const w = scrolls[i];
    if (w && u.reinforced && !w.reinforce.allowed)
      add(`${w.name} can't be reinforced.`, { unit: i });
  });
  const uniques = new Map<string, number>();
  scrolls.forEach((w, i) => {
    if (!w?.isUnique) return;
    const key = uniqueKey(w);
    if (uniques.has(key)) add(`${w.name} is unique: the list may take it only once.`, { unit: i });
    else uniques.set(key, i);
  });

  // General.
  const generals = list.units.flatMap((u, i) => (u.general ? [i] : []));
  if (generals.length !== 1) add(`The list needs exactly one general (it has ${generals.length}).`);

  // Regiments.
  const regimentIds = [...new Set(list.units.map((u) => u.regiment))].sort((a, b) => a - b);
  const r = RULESET.regiments;
  if (regimentIds.length < r.min) add(`The list needs at least ${r.min} regiment.`);
  if (regimentIds.length > r.max)
    add(`The list has ${regimentIds.length} regiments; at most ${r.max}.`);
  if (list.units.length > 0 && !regimentIds.includes(0)) add("The list has no general's regiment.");
  for (const id of regimentIds) {
    const members = list.units.flatMap((u, i) => (u.regiment === id ? [i] : []));
    const leaderIndex = members[0]!;
    const leader = scrolls[leaderIndex];
    const label = id === 0 ? "The general's regiment" : `Regiment ${id}`;
    if (!leader) continue;
    if (!leader.isHero) {
      add(`${label} is led by ${leader.name}, which is not a hero.`, {
        regiment: id,
        unit: leaderIndex,
      });
      continue;
    }
    if (id === 0 && !list.units[leaderIndex]!.general) {
      add(`${label} must be led by the general.`, { regiment: id, unit: leaderIndex });
    }
    const rest = members.slice(1);
    const known = rest.filter((i) => scrolls[i]);
    const size = regimentSize(
      members.flatMap((i) => scrolls[i] ?? []),
      id === 0,
    );
    if (members.length > size) {
      add(`${label} has ${members.length} units; at most ${size}.`, { regiment: id });
    }
    for (const k of regimentFits(
      leader,
      known.map((i) => scrolls[i]!),
    )) {
      const i = known[k]!;
      add(`${leader.name} can't take ${scrolls[i]!.name} in its regiment.`, {
        regiment: id,
        unit: i,
      });
    }
    for (const o of leader.regimentOptions) {
      if (!o.min) continue;
      const n = known.filter((i) => optionMatches(o, scrolls[i]!)).length;
      if (n >= o.min) continue;
      const what =
        o.kind === 'warscroll'
          ? (faction.warscrolls.find((w) => w.id === o.value)?.name ?? o.value)
          : o.value;
      add(`${label} needs at least ${o.min} ${what}.`, { regiment: id });
    }
  }
  // A no-points unit is fielded only in the regiment of the leader it comes with (DK3).
  scrolls.forEach((w, i) => {
    const leader = w && companionLeader(list.faction, w);
    if (!leader) return;
    const regiment = list.units[i]!.regiment;
    const first = list.units.findIndex((u) => u.regiment === regiment);
    if (scrolls[first]?.id !== leader.id)
      add(`${w.name} comes with ${leader.name} and must be in its regiment.`, { unit: i });
  });
  generals.forEach((i) => {
    const w = scrolls[i];
    if (w && !w.canBeGeneral) add(`${w.name} can't be the general.`, { unit: i });
    if (list.units[i]!.regiment !== 0) add('The general must lead regiment 0.', { unit: i });
  });

  // Enhancements.
  const perTable = new Map<string, number>();
  const seen = new Set<string>();
  list.units.forEach((u: ArmyListUnit, i) => {
    const w = scrolls[i];
    const tablesOnUnit = new Set<string>();
    for (const name of u.enhancements ?? []) {
      const hit = findOption(faction, name);
      if (!hit) {
        add(`${name} is not a ${faction.name} enhancement.`, { unit: i });
        continue;
      }
      const { table, option } = hit;
      if (seen.has(option.id)) add(`${option.name} is taken more than once.`, { unit: i });
      seen.add(option.id);
      if (w && !option.restrictions.eligibleWarscrollIds.includes(w.id)) {
        add(`${w.name} can't have ${option.name}.`, { unit: i });
      }
      if (tablesOnUnit.has(table.id)) add(`${u.name} has two ${table.name}.`, { unit: i });
      tablesOnUnit.add(table.id);
      perTable.set(table.id, (perTable.get(table.id) ?? 0) + 1);
    }
  });
  for (const table of faction.enhancements) {
    const n = perTable.get(table.id) ?? 0;
    const max = tableLimit(table);
    if (n > max) add(`The list has ${n} ${table.name}; at most ${max}.`);
  }

  // Formation, lores, battle tactics, faction terrain.
  if (!faction.battleFormations.some((f) => norm(f.name) === norm(list.formation))) {
    add(`${list.formation} is not a ${faction.name} battle formation.`);
  }
  const lore = (name: string | undefined, kind: 'spell' | 'prayer' | 'manifestation') => {
    if (!name) return;
    const hit = faction.lores.find((l) => norm(l.name) === norm(name));
    if (!hit || hit.kind !== kind) add(`${name} is not a ${faction.name} ${kind} lore.`);
  };
  lore(list.spellLore, 'spell');
  lore(list.prayerLore, 'prayer');
  lore(list.manifestationLore, 'manifestation');
  const cards = list.tacticCards;
  const exactly = RULESET.battleTacticCards.exactly;
  if (cards.length !== exactly) add(`The list needs exactly ${exactly} battle tactic cards.`);
  for (const c of cards) {
    if (!TACTIC_CARDS.some((t) => norm(t.name) === norm(c)))
      add(`${c} is not a battle tactic card.`);
  }
  if (new Set(cards.map(norm)).size !== cards.length)
    add('The two battle tactic cards must differ.');
  if (list.factionTerrain) {
    const t = warscrollNamed(list.faction, list.factionTerrain);
    if (!t || !isFactionTerrain(t))
      add(`${list.factionTerrain} is not ${faction.name} faction terrain.`);
  }

  return { points, limit, legal: problems.length === 0, problems };
}

/** The faction's terrain pieces: a list takes one of them (Ogor Mawtribes have two). */
export function factionTerrainsOf(faction: FactionSlug): Warscroll[] {
  return factionOf(faction).warscrolls.filter(isFactionTerrain);
}

/** The piece a new list starts with, if the faction has one: a free one before one with points. */
export function factionTerrainOf(faction: FactionSlug): Warscroll | null {
  const pieces = factionTerrainsOf(faction);
  return pieces.find((w) => !w.points) ?? pieces[0] ?? null;
}
