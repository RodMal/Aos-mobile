import {
  FACTIONS,
  factionLabel,
  factionOf,
  findEnhancement,
  findFormation,
  findLore,
  findTacticCard,
  findWarscroll,
  type BattleTacticCard,
  type FactionSlug,
  type Lore,
} from './catalog.js';
import { buildProfile, type UnitProfile } from './profile.js';
import type { Ability } from './schema/index.js';

/** One unit entry in an army list, written the way the GW app exports it. */
export interface ArmyListUnit {
  name: string;
  /** 0 is the general's regiment. */
  regiment: number;
  reinforced?: boolean;
  general?: boolean;
  /** Heroic trait, artefact or other enhancement names. */
  enhancements?: string[];
  /**
   * How many models carry each weapon, by weapon name, where the warscroll gives a choice
   * (e.g. 2 Moonstone Hammers in a unit of 6 Kroxigor; the rest carry the other weapon).
   * The engine applies it (`weaponCarriers` in `src/engine/combat.ts`).
   */
  weapons?: Record<string, number>;
}

export interface ArmyList {
  id: string;
  title: string;
  faction: FactionSlug;
  formation: string;
  spellLore?: string;
  prayerLore?: string;
  manifestationLore?: string;
  tacticCards: [string, string];
  units: ArmyListUnit[];
  factionTerrain?: string;
  /** True for a stand-in list that has not been supplied by the player. */
  placeholder?: boolean;
}

export interface ArmyUnit {
  /** Index in the list; stable across games. */
  index: number;
  profile: UnitProfile;
  regiment: number;
  general: boolean;
  enhancements: { group: string; ability: Ability }[];
}

/** An army list with every name resolved against the data. */
export interface Army {
  list: ArmyList;
  faction: FactionSlug;
  factionName: string;
  units: ArmyUnit[];
  battleTraits: Ability[];
  formation: { name: string; abilities: Ability[] };
  spellLore: Lore | null;
  prayerLore: Lore | null;
  manifestationLore: Lore | null;
  tacticCards: BattleTacticCard[];
  factionTerrain: UnitProfile | null;
  points: number;
}

export function resolveArmy(list: ArmyList): Army {
  const faction = factionOf(list.faction);
  const units = list.units.map((u, index): ArmyUnit => {
    const enhancements = (u.enhancements ?? []).map((name) => findEnhancement(list.faction, name));
    return {
      index,
      profile: buildProfile(findWarscroll(list.faction, u.name), u.reinforced ?? false),
      regiment: u.regiment,
      general: u.general ?? false,
      enhancements,
    };
  });
  const formation = findFormation(list.faction, list.formation);
  return {
    list,
    faction: list.faction,
    factionName: factionLabel(list.faction),
    units,
    battleTraits: faction.battleTraits,
    formation: { name: formation.name, abilities: formation.abilities },
    spellLore: list.spellLore ? findLore(list.faction, list.spellLore) : null,
    prayerLore: list.prayerLore ? findLore(list.faction, list.prayerLore) : null,
    manifestationLore: list.manifestationLore
      ? findLore(list.faction, list.manifestationLore)
      : null,
    tacticCards: list.tacticCards.map(findTacticCard),
    factionTerrain: list.factionTerrain
      ? buildProfile(findWarscroll(list.faction, list.factionTerrain))
      : null,
    points: listPoints(list).total,
  };
}

/**
 * Lore costs. The faction files price some lores (Forbidden Power and Morbid Conjuration 20,
 * Primal Energy 10; free lores have none), but `lores.json` has no points, and whether these
 * are the GHB 2026-27 costs is an open question for the owner (RULES-DECISIONS I124). True:
 * the faction files' prices are counted in the total. False: lore points are shown as unknown
 * and left out of the total.
 */
export const LORE_POINTS_COUNTED = true;

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** A unit's points from the data: the warscroll's cost, times the multiplier when reinforced. */
export function unitPoints(faction: FactionSlug, unit: ArmyListUnit): number {
  let warscroll;
  try {
    warscroll = findWarscroll(faction, unit.name);
  } catch {
    return 0;
  }
  const base = warscroll.points ?? 0;
  return unit.reinforced ? base * warscroll.reinforce.pointsMultiplier : base;
}

/** An enhancement's points from the data (0 when it has none, or is not found). */
export function enhancementPoints(faction: FactionSlug, name: string): number {
  const want = norm(name);
  for (const table of FACTIONS[faction]?.enhancements ?? []) {
    const option = table.options.find((o) => norm(o.name) === want);
    if (option) return option.points ?? 0;
  }
  return 0;
}

/** A lore's price in the faction file (0 when it has none, or is not found). */
export function lorePoints(faction: FactionSlug, name: string): number {
  const want = norm(name);
  return FACTIONS[faction]?.lores.find((l) => norm(l.name) === want)?.points ?? 0;
}

export interface ListPoints {
  units: number;
  enhancements: number;
  /** The lores' prices; in `total` only when `LORE_POINTS_COUNTED`. */
  lores: number;
  formation: number;
  /** The faction terrain's price, when its warscroll has one (core terrain has none). */
  terrain: number;
  total: number;
}

/** The list's points, from the data. Names the data does not have count 0. */
export function listPoints(list: ArmyList): ListPoints {
  const faction = list.faction;
  const units = list.units.reduce((n, u) => n + unitPoints(faction, u), 0);
  const enhancements = list.units
    .flatMap((u) => u.enhancements ?? [])
    .reduce((n, name) => n + enhancementPoints(faction, name), 0);
  const lores = [list.spellLore, list.prayerLore, list.manifestationLore]
    .map((name) => (name ? lorePoints(faction, name) : 0))
    .reduce((a, b) => a + b, 0);
  const want = norm(list.formation);
  const formation =
    FACTIONS[faction]?.battleFormations.find((f) => norm(f.name) === want)?.points ?? 0;
  const terrain = list.factionTerrain
    ? unitPoints(faction, { name: list.factionTerrain, regiment: 0 })
    : 0;
  const total = units + enhancements + formation + terrain + (LORE_POINTS_COUNTED ? lores : 0);
  return { units, enhancements, lores, formation, terrain, total };
}

/**
 * The owner's Sylvaneth list (GW app export, app 1.39.0, data 488): Lords of the Clan,
 * 2000 points, 5 drops. At the December 2026 points it came to 2090, so it drops one unit of
 * Dryads (owner, 2026-12-16): 1990 points.
 */
export const SYLVANETH_LORDS_OF_THE_CLAN: ArmyList = {
  id: 'sylvaneth-lords-of-the-clan',
  title: 'Sylvaneth: Lords of the Clan',
  faction: 'sylvaneth',
  formation: 'Lords of the Clan',
  spellLore: 'Lore of the Deepwood',
  prayerLore: 'Lore of the Spirit-Song',
  manifestationLore: 'Aetherwrought Machineries',
  tacticCards: ['Flanking Firestorm', 'Burning for Vengeance'],
  units: [
    { name: 'Alarielle the Everqueen', regiment: 0, general: true },
    { name: 'Belthanos, First Thorn of Kurnoth', regiment: 1 },
    { name: 'Spirit of Durthu', regiment: 2, enhancements: ['Glamourweave'] },
    { name: 'Drycha Hamadreth', regiment: 3 },
    { name: 'Spite-Revenants', regiment: 3 },
    { name: 'Warsong Revenant', regiment: 4, enhancements: ['Realmroot Guide'] },
    { name: 'Dryads', regiment: 4, enhancements: ['Aspect of Heartwood'] },
  ],
  factionTerrain: 'Awakened Wyldwood',
};

/**
 * The Sylvaneth list as it stood before the December 2026 points, with both Dryads units (2000
 * at the November points). Kept as a fixture for the engine's unit tests, whose unit ids
 * (`0:7` is the second Dryads) predate the cut; not offered in the game.
 */
export const SYLVANETH_FIXTURE: ArmyList = {
  ...SYLVANETH_LORDS_OF_THE_CLAN,
  units: [
    ...SYLVANETH_LORDS_OF_THE_CLAN.units.slice(0, 6),
    { name: 'Dryads', regiment: 4 },
    ...SYLVANETH_LORDS_OF_THE_CLAN.units.slice(6),
  ],
};

/**
 * A second legal Seraphon army, kept as a fixture for the engine's unit tests. The simulations
 * play `SIM_LISTS` (the owner's `SERAPHON_RAPTADON_HUNTERS`).
 */
export const SERAPHON_PLACEHOLDER: ArmyList = {
  id: 'seraphon-placeholder',
  title: 'Seraphon: Thunderquake Warhost (placeholder)',
  faction: 'seraphon',
  formation: 'Thunderquake Warhost',
  spellLore: 'Lore of Celestial Manipulation',
  tacticCards: ['Siege of Ashes', 'Blazing Onslaught'],
  units: [
    { name: 'Lord Kroak', regiment: 0, general: true },
    { name: 'Saurus Guard', regiment: 0 },
    { name: 'Kroxigor', regiment: 0, reinforced: true },
    { name: 'Saurus Scar-Veteran on Aggradon', regiment: 1 },
    { name: 'Aggradon Lancers', regiment: 1, reinforced: true },
    { name: 'Saurus Warriors', regiment: 1, reinforced: true },
    { name: 'Skink Starpriest', regiment: 2 },
    { name: 'Skinks', regiment: 2 },
    { name: 'Spawn of Chotec', regiment: 2 },
  ],
  factionTerrain: 'Realmshaper Engine',
  placeholder: true,
};

/**
 * The owner's earlier Seraphon list (Sigdex export, data v42), first built as a Sunclaw Starhost; the 2026
 * battletome has no Sunclaw Starhost, so it is a Thunderquake Warhost (D1a). 1950 points under
 * the 2026 data: units 1900, Armour Cruncher 10, Morbid Conjuration 20 and the Realmshaper Engine
 * 20 (Coatl Familiar is free now). 3 drops. A retired list (no longer offered) and the unit tests' fixture; the
 * simulations, the strength gate and `pnpm game-hashes` play `SIM_LISTS` instead (D1h).
 */
export const SERAPHON_SUNCLAW_STARHOST: ArmyList = {
  id: 'seraphon-sunclaw-starhost',
  title: 'Seraphon: Thunderquake Warhost',
  faction: 'seraphon',
  formation: 'Thunderquake Warhost',
  spellLore: 'Lore of Celestial Manipulation',
  manifestationLore: 'Morbid Conjuration',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: [
    { name: 'Lord Kroak', regiment: 0, general: true },
    { name: 'Kroxigor', regiment: 0, reinforced: true, weapons: { 'Moonstone Hammer': 2 } },
    { name: 'Sunblood Pack', regiment: 0 },
    { name: 'Saurus Guard', regiment: 0, reinforced: true },
    { name: 'Saurus Astrolith Bearer', regiment: 1 },
    { name: 'Saurus Warriors', regiment: 1 },
    { name: 'Skink Starseer', regiment: 2, enhancements: ['Coatl Familiar'] },
    { name: 'Bastiladon with Ark of Sotek', regiment: 2, enhancements: ['Armour Cruncher'] },
    { name: 'Hunters of Huanchi', regiment: 2 },
    { name: 'Hunters of Huanchi', regiment: 2 },
  ],
  factionTerrain: 'Realmshaper Engine',
};

/**
 * The owner's Seraphon list for the 2026 battletome (Sigdex export "Raptadon Hunters", data
 * v43, General's Handbook 2026-27, owner 2026-12-15): Thunderquake Warhost around Blessed
 * Tetaxi, eight Stegadons and a Stegadon Chief, 2000 points, 3 drops, 154 wounds. The app's
 * default Seraphon army. Coatl Familiar and Being of the Stars cost nothing; Titanic Slam is 10.
 */
export const SERAPHON_RAPTADON_HUNTERS: ArmyList = {
  id: 'seraphon-raptadon-hunters',
  title: 'Seraphon: Raptadon Hunters',
  faction: 'seraphon',
  formation: 'Thunderquake Warhost',
  spellLore: 'Lore of Celestial Manipulation',
  prayerLore: 'Prayers to the Old Ones',
  tacticCards: ['Blazing Onslaught', 'Burning for Vengeance'],
  units: [
    { name: 'Blessed Tetaxi, Prophet of Tepok', regiment: 0, general: true },
    { name: 'Bastiladon with Ark of Sotek', regiment: 0 },
    { name: 'Stegadon', regiment: 0 },
    { name: 'Stegadon', regiment: 0 },
    { name: 'Stegadon', regiment: 0 },
    { name: 'Skink Starseer', regiment: 1 },
    { name: 'Stegadon', regiment: 1 },
    { name: 'Stegadon', regiment: 1 },
    { name: 'Stegadon', regiment: 1 },
    {
      name: 'Stegadon Chief',
      regiment: 2,
      enhancements: ['Coatl Familiar', 'Being of the Stars', 'Titanic Slam'],
    },
    { name: 'Stegadon', regiment: 2 },
    { name: 'Stegadon', regiment: 2 },
  ],
};

/**
 * A tournament-style Seraphon list (an Old Town Throwdown 2026 list the owner supplied, see
 * the OTTD list in docs/research): built around Lord Kroak, the Kroxigor and three Saurus
 * Warriors blocks. Under the 2026 battletome (D1a) it is a Thunderquake Warhost (no Sunclaw
 * Starhost any more), and its Skink Starseer is dropped: Lord Kroak can't take one in his
 * regiment, and with it the list was 2030 points. 1910 points: units 1860, Armour Cruncher 10,
 * Morbid Conjuration 20 and the Realmshaper Engine 20. Named for the army, never a player (I123).
 */
export const SERAPHON_SUNCLAW_KROAK: ArmyList = {
  id: 'seraphon-sunclaw-kroak',
  title: 'Seraphon – Thunderquake Warhost (Kroak)',
  faction: 'seraphon',
  formation: 'Thunderquake Warhost',
  spellLore: 'Lore of Celestial Manipulation',
  manifestationLore: 'Morbid Conjuration',
  tacticCards: ['Burning for Vengeance', 'Siege of Ashes'],
  units: [
    { name: 'Lord Kroak', regiment: 0, general: true },
    { name: 'Hunters of Huanchi', regiment: 0 },
    { name: 'Hunters of Huanchi', regiment: 0 },
    { name: 'Kroxigor', regiment: 0, reinforced: true, weapons: { 'Moonstone Hammer': 2 } },
    {
      name: 'Saurus Scar-Veteran on Carnosaur',
      regiment: 1,
      enhancements: ['Armour Cruncher', 'Being of the Stars'],
    },
    { name: 'Saurus Warriors', regiment: 1 },
    { name: 'Saurus Warriors', regiment: 1 },
    { name: 'Sunblood Pack', regiment: 1 },
    { name: 'Saurus Astrolith Bearer', regiment: 2 },
    { name: 'Saurus Warriors', regiment: 2 },
  ],
  factionTerrain: 'Realmshaper Engine',
};

/**
 * A Daughters of Khaine army built from recent tournament results (owner, 2026-12-13: no GW
 * export; build one from recent results). Modelled on a Coven of Blood list from the AoS Madrid
 * Championship 2026 (Woehammer, "Top Three AoS Lists for the AoS Madrid Championship 2026"),
 * fitted to 2000 points at the pinned points: its Blood Hags are not reinforced, and since the
 * 2026 data costs the Khainite Shadowstalkers 130 (was 100) it takes the Scourge of Aqshy
 * Shadowstalkers (120) instead (D1a). The Shadow Queen has no points: she comes with
 * Morathi-Khaine, in her regiment. Task DK3. At the December 2026 points it came to 2040, so it
 * drops the Khinerai Lifetakers (owner, 2026-12-16): 1920 points.
 */
export const DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD: ArmyList = {
  id: 'daughters-of-khaine-coven-of-blood',
  title: 'Daughters of Khaine: Coven of Blood',
  faction: 'daughters-of-khaine',
  formation: 'Coven of Blood',
  spellLore: 'Lore of Shadows',
  prayerLore: 'Prayers of the Khainite Cult',
  manifestationLore: 'Manifestations of Khaine',
  tacticCards: ['Burning for Vengeance', 'Blazing Onslaught'],
  units: [
    { name: 'Morathi-Khaine', regiment: 0, general: true },
    { name: 'The Shadow Queen', regiment: 0 },
    { name: 'Blood Sisters', regiment: 0, reinforced: true },
    { name: 'Khinerai Heartrenders', regiment: 0 },
    { name: 'Hag Queen', regiment: 1, enhancements: ['Hand of Khaine'] },
    { name: 'Slaughter Queen', regiment: 2, enhancements: ['Witchbrew'] },
    { name: 'Blood Hags', regiment: 2 },
    { name: 'High Gladiatrix', regiment: 2 },
    { name: 'Khainite Shadowstalkers (Scourge of Aqshy)', regiment: 2 },
  ],
  factionTerrain: 'Shrine of Dark Tribute',
};

/**
 * The proposed Cities of Sigmar list (CS2, built in CS3): Collegiate Exemplars, 1920 points,
 * after the Cherokee Open 2026 winner. Each Freeguild Command Corps is the data's three
 * warscrolls together: Adjutants (200 points) with Auxiliaries and Whisperblade (0 points).
 */
export const CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS: ArmyList = {
  id: 'cities-of-sigmar-collegiate-exemplars',
  title: 'Cities of Sigmar: Collegiate Exemplars',
  faction: 'cities-of-sigmar',
  formation: 'Collegiate Exemplars',
  spellLore: 'Spells of the Collegiate Arcane',
  prayerLore: 'Scriptures of Sigmar',
  manifestationLore: 'Forbidden Power',
  tacticCards: ['Burning for Vengeance', 'Blazing Onslaught'],
  units: [
    {
      name: 'Fusil-Major on Ogor Warhulk',
      regiment: 0,
      general: true,
      enhancements: ['Cosmopolitan Leader'],
    },
    { name: 'Freeguild Cavaliers', regiment: 0, reinforced: true },
    { name: 'Freeguild Command Corps Adjutants', regiment: 0 },
    { name: 'Freeguild Command Corps Auxiliaries', regiment: 0 },
    { name: 'Freeguild Command Corps Whisperblade', regiment: 0 },
    { name: 'Ironweld Great Cannon', regiment: 0 },
    {
      name: 'Freeguild Marshal and Relic Envoy',
      regiment: 1,
      enhancements: ['Bones of Saint Ignifus'],
    },
    { name: 'Freeguild Command Corps Adjutants', regiment: 1 },
    { name: 'Freeguild Command Corps Auxiliaries', regiment: 1 },
    { name: 'Freeguild Command Corps Whisperblade', regiment: 1 },
    { name: 'Freeguild Command Corps Adjutants', regiment: 1 },
    { name: 'Freeguild Command Corps Auxiliaries', regiment: 1 },
    { name: 'Freeguild Command Corps Whisperblade', regiment: 1 },
    { name: 'Freeguild Marshal and Relic Envoy', regiment: 2 },
    { name: 'Freeguild Command Corps Adjutants', regiment: 2 },
    { name: 'Freeguild Command Corps Auxiliaries', regiment: 2 },
    { name: 'Freeguild Command Corps Whisperblade', regiment: 2 },
    { name: 'Ironweld Great Cannon', regiment: 2 },
    { name: 'Battlemage', regiment: 3 },
  ],
  // Free, and missing from the list as it came (issue 226).
  factionTerrain: "Dawner's Triumph",
};

/**
 * The owner's Ogor Mawtribes list (2026-12-16, OM3), a list from the Las Vegas Open 2026 Age of
 * Sigmar Championships as the owner sent it from the GW app, named for its army (I123). At the
 * December 2026 points it came to 2050, so Gnoblars replace its Hunters with Sabrefangs: 2000
 * (owner, 2026-12-25, I1251).
 */
export const OGOR_MAWTRIBES_LVO_2026: ArmyList = {
  id: 'ogor-mawtribes-lvo-2026',
  title: 'Ogor Mawtribes: Maw-Cult Fanatics',
  faction: 'ogor-mawtribes',
  formation: 'Maw-Cult Fanatics',
  spellLore: 'Lore of Gut Magic',
  prayerLore: 'Lore of the Everwinter',
  manifestationLore: 'Aetherwrought Machineries',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Redd the Maw, High Slaughtermaster', regiment: 0, general: true },
    { name: 'Gluttons', regiment: 0, reinforced: true },
    { name: 'Gorger Mawpack', regiment: 0 },
    { name: 'Gorger Mawpack', regiment: 0 },
    { name: 'Gorger Mawpack', regiment: 0 },
    {
      name: 'Huskard on Thundertusk (Scourge of Aqshy)',
      regiment: 1,
      enhancements: ['The Crusherguts', 'A Choice Cut'],
      weapons: { Chaintrap: 1 },
    },
    { name: 'Gnoblars', regiment: 1 },
  ],
  factionTerrain: 'Mawpit',
};

/**
 * The Ogor Mawtribes list as the owner sent it, before the December 2026 points. Kept as a fixture
 * for the unit tests of the Hunters with Sabrefangs; not offered in the game.
 */
export const OGOR_MAWTRIBES_FIXTURE: ArmyList = {
  ...OGOR_MAWTRIBES_LVO_2026,
  units: OGOR_MAWTRIBES_LVO_2026.units.map((u) =>
    u.name === 'Gnoblars' ? { ...u, name: 'Hunters with Sabrefangs' } : u,
  ),
};

/**
 * The owner's Blades of Khorne list (2026-12-16, BK3), a tournament list as the owner sent it
 * from the GW app, named for its army (I123). 2000 points at the December 2026 points: 1980 for the
 * units, 10 for Scorpion Tails and 10 for Ar'gath. Proclamations of Murder is the GW app's "(Scourge of Aqshy)"
 * lore, the only version in the data (I471).
 */
export const BLADES_OF_KHORNE_KHORNATE_LEGION: ArmyList = {
  id: 'blades-of-khorne-khornate-legion',
  title: 'Blades of Khorne: Khornate Legion',
  faction: 'blades-of-khorne',
  formation: 'Khornate Legion',
  prayerLore: 'Proclamations of Murder',
  manifestationLore: 'Judgements of Khorne',
  tacticCards: ['Burning for Vengeance', 'Siege of Ashes'],
  units: [
    {
      name: 'Bloodsecrator',
      regiment: 0,
      general: true,
      enhancements: ["Ar'gath, the King of Blades", 'Frenzied Taskmaster'],
    },
    {
      name: 'Blood Warriors (Scourge of Aqshy)',
      regiment: 0,
      reinforced: true,
      enhancements: ['Scorpion Tails'],
    },
    { name: 'Blood Warriors (Scourge of Aqshy)', regiment: 0, reinforced: true },
    { name: 'Blood Warriors (Scourge of Aqshy)', regiment: 0, reinforced: true },
    { name: 'Realmgore Ritualist', regiment: 1 },
    { name: 'Wrathmongers', regiment: 1 },
    { name: 'Wrathmongers', regiment: 1 },
    { name: 'Skulltaker', regiment: 2 },
    { name: 'Bloodcrushers', regiment: 2 },
    { name: 'Karanak', regiment: 3 },
  ],
  factionTerrain: 'Skull Altar',
};

/**
 * The owner's Disciples of Tzeentch list (2026-12-16, DT3), a tournament list as the owner sent
 * it from the GW app, named for its army (I123), less the Regiment 1 Chaos Spawn of Tzeentch: the
 * export was over 2000 points, and the owner ruled to drop a Chaos Spawn (I500). At the December
 * 2026 points it came to 2070, so it drops its Kairic Acolytes too (owner, 2026-12-25, I1251). 1980 points: 1930 for
 * the units and 50 for Fate Slicer, Silver Summoner and Vision of Arcane Sacrifice.
 */
export const DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS: ArmyList = {
  id: 'disciples-of-tzeentch-malevolent-schemers',
  title: 'Disciples of Tzeentch: Malevolent Schemers',
  faction: 'disciples-of-tzeentch',
  formation: 'Malevolent Schemers',
  spellLore: 'Lore of Fate',
  manifestationLore: 'Manifestations of Tzeentch',
  tacticCards: ['Burning for Vengeance', 'Flanking Firestorm'],
  units: [
    { name: 'Lord of Change', regiment: 0, general: true, enhancements: ['Fate Slicer'] },
    { name: 'Blue Horrors and Brimstone Horrors', regiment: 0, reinforced: true },
    { name: 'Chaos Spawn of Tzeentch', regiment: 0 },
    { name: 'Fatemaster', regiment: 0 },
    { name: 'Tzaangors', regiment: 0, reinforced: true },
    { name: 'Curseling, Eye of Tzeentch', regiment: 1 },
    {
      name: 'Fateskimmer, Herald of Tzeentch on Burning Chariot',
      regiment: 2,
      enhancements: ['Silver Summoner'],
    },
    {
      name: 'Burning Chariot of Tzeentch',
      regiment: 2,
      enhancements: ['Vision of Arcane Sacrifice'],
    },
    { name: 'Screamers of Tzeentch (Scourge of Aqshy)', regiment: 2 },
    { name: 'Screamers of Tzeentch (Scourge of Aqshy)', regiment: 2 },
  ],
  factionTerrain: 'Argent Shard',
};

/**
 * The Disciples of Tzeentch list as it stood before the December 2026 points, with its Kairic
 * Acolytes. Kept as a fixture for the unit tests, whose unit ids (`0:6` is the Kairic Acolytes)
 * predate the cut; not offered in the game.
 */
export const DISCIPLES_OF_TZEENTCH_FIXTURE: ArmyList = {
  ...DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  units: [
    ...DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS.units.slice(0, 6),
    { name: 'Kairic Acolytes', regiment: 1 },
    ...DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS.units.slice(6),
  ],
};

/**
 * The owner's default Khazalite Holds list (2026-12-22): 1980 points of units and enhancements
 * (Thrynn's 350 includes Innate Resonance) and 10 for Primal Energy. As sent, it named no
 * faction terrain; it takes the free Magmic Battleforge (issue 226, I720).
 */
export const KHAZALITE_HOLDS_BOATS_AND_HOES: ArmyList = {
  id: 'khazalite-holds-boats-and-hoes',
  title: 'Khazalite Holds: Boats and Hoes',
  faction: 'khazalite-holds',
  formation: 'War Callers',
  spellLore: 'Resonance of the Runes',
  prayerLore: 'Ancestor God Recitations',
  manifestationLore: 'Primal Energy',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: [
    { name: 'High Kyng Valankrom', regiment: 0, general: true },
    { name: 'Clanshields', regiment: 0, reinforced: true },
    { name: 'Stonebreaker Mortar', regiment: 0 },
    { name: 'Valayan Guardians with Rune Axes and Shields', regiment: 0 },
    { name: 'Valayan Guardians with Runic Halberds', regiment: 0, reinforced: true },
    { name: 'Gotrek Gurnisson', regiment: 1 },
    {
      name: 'Thrynn on War Throne',
      regiment: 2,
      enhancements: ['Flamescale Rune Cloak', 'Innate Resonance'],
    },
    { name: 'Valayan Guardians with Rune Axes and Shields', regiment: 2 },
    { name: 'Auric Runesmiter', regiment: 3 },
    { name: 'Runewright', regiment: 4 },
  ],
  // Free, and missing from the list as it came (issue 226).
  factionTerrain: 'Magmic Battleforge',
};

/**
 * The matchup the simulations, the strength gate, `pnpm selfplay`, `pnpm train` and
 * `pnpm game-hashes` play (D1h): the owner's Sylvaneth list (player 0, the attacker) against
 * the owner's Seraphon list.
 */
export const SIM_LISTS: [ArmyList, ArmyList] = [
  SYLVANETH_LORDS_OF_THE_CLAN,
  SERAPHON_RAPTADON_HUNTERS,
];

/**
 * The owner's default Nighthaunt list (2026-12-22), as their list builder exports it: 1960 points,
 * 1930 for the units, 20 for the formation and 10 for Cowards and Deserters. The list as sent names
 * no faction terrain; it takes the free Nexus of Grief (as I720). Its second tactic card, Scorched
 * Earth, is newer than the game data and comes from `extraTactics.ts` (I902, SE1).
 */
export const NIGHTHAUNT_QUICKSILVER_GHEISTS: ArmyList = {
  id: 'nighthaunt-quicksilver-gheists',
  title: 'Nighthaunt: Quicksilver Gheists',
  faction: 'nighthaunt',
  formation: 'Quicksilver Gheists',
  spellLore: 'Lore of the Underworlds',
  manifestationLore: 'Krondspine Incarnate',
  tacticCards: ['Siege of Ashes', 'Scorched Earth'],
  units: [
    {
      name: 'Krulghast Cruciator',
      regiment: 0,
      general: true,
      enhancements: ['Lightshard of the Harvest Moon', 'Ruler of the Spectral Hosts'],
    },
    { name: 'Chainrasps', regiment: 0, reinforced: true },
    { name: 'Chainrasps', regiment: 0 },
    { name: 'Chainrasps', regiment: 0 },
    { name: 'Awlrach the Drowner', regiment: 1 },
    { name: 'Bladegheist Revenants', regiment: 1 },
    { name: 'Reikenor the Grimhailer', regiment: 2 },
    {
      name: 'Dreadscythe Harridans',
      regiment: 2,
      reinforced: true,
      enhancements: ['Cowards and Deserters'],
    },
    { name: 'Guardian of Souls', regiment: 2 },
    { name: 'Scriptor Mortis', regiment: 3 },
    { name: 'Spirit Hosts (Scourge of Aqshy)', regiment: 3 },
    { name: 'Spirit Hosts (Scourge of Aqshy)', regiment: 3 },
    { name: 'Lord Vitriolic', regiment: 4 },
  ],
  factionTerrain: 'Nexus of Grief',
};

/**
 * The default Lumineth Realm-lords list (LR2). The owner has none and asked for a strong tournament
 * list (2026-12-23): this one won a 34-player, five-game event undefeated in late October 2026. It
 * is 2000 points in the pinned data: 1980 for the units, 10 for the formation and 10 for Perfect Footwork.
 */
export const LUMINETH_AELEMENTOR_GUARDIANS: ArmyList = {
  id: 'lumineth-aelementor-guardians',
  title: 'Lumineth Realm-lords: Aelementor Guardians',
  faction: 'lumineth-realm-lords',
  formation: 'Aelementor Guardians',
  spellLore: 'Lore of the Awakened Realms',
  manifestationLore: 'Manifestations of Hysh',
  tacticCards: ['Siege of Ashes', 'Burning for Vengeance'],
  units: [
    { name: 'Sevireth, Lord of the Seventh Wind', regiment: 0, general: true },
    { name: 'The Light of Eltharion', regiment: 0 },
    { name: 'Hurakan Spirit of the Wind', regiment: 0 },
    { name: 'Hurakan Windchargers', regiment: 0, enhancements: ['Perfect Footwork'] },
    { name: 'Vanari Auralan Wardens', regiment: 0 },
    { name: 'Ellania and Ellathor, Eclipsian Warsages', regiment: 1 },
    {
      name: 'Scinari Calligrave',
      regiment: 1,
      enhancements: ['Silver Wand', 'Acolyte of the Runes'],
    },
    { name: 'Ydrilan Riverblades', regiment: 1 },
    { name: 'Ydrilan Riverblades', regiment: 1 },
  ],
  factionTerrain: 'Shrine Luminor',
};

/**
 * The default Idoneth Deepkin list (ID2). The owner has none and asked for a strong tournament
 * list (2026-12-23): this one won its group 4-0 and finished 17th of 325, with 6 wins of 8, at the World
 * Championships of early December 2026. At the December 2026 points it would be 130 over, so it is
 * without its unit of ten Namarti Reavers (the owner's pick, 2026-12-23), and exactly 2000.
 */
export const IDONETH_AKHELIAN_BEASTMASTERS: ArmyList = {
  id: 'idoneth-akhelian-beastmasters',
  title: 'Idoneth Deepkin: Akhelian Beastmasters',
  faction: 'idoneth-deepkin',
  formation: 'Akhelian Beastmasters',
  spellLore: 'Lore of the Deeps',
  manifestationLore: 'Lore of the Abyss',
  tacticCards: ['Blazing Onslaught', 'Burning for Vengeance'],
  units: [
    { name: 'Mathaela, Oracle of the Abyss', regiment: 0, general: true },
    {
      name: 'Akhelian Ishlaen Guard',
      regiment: 0,
      reinforced: true,
      enhancements: ['Ironshell Barnacles'],
    },
    { name: 'Akhelian Leviadon', regiment: 0 },
    { name: 'Akhelian Morrsarr Guard', regiment: 0, reinforced: true },
    { name: 'Isharann Tidecaster', regiment: 0 },
    {
      name: 'Ikon of the Storm',
      regiment: 1,
      enhancements: ['Abyssal Dweller', 'Dritchleech'],
    },
    { name: 'Akhelian Allopex', regiment: 1, weapons: { 'Razorshell Harpoon': 1 } },
    { name: 'Namarti Reavers (Scourge of Aqshy)', regiment: 1, reinforced: true },
  ],
  factionTerrain: 'Gloomtide Shipwreck',
};

/**
 * The default Flesh-eater Courts list (FE2). The owner has none, so it is a strong tournament list,
 * as for Lumineth and Idoneth: it won its group 4-0 and finished 18th of 325, with 6 wins of 8,
 * at the World Championships of early December 2026. It is 2000 points in the pinned data: 1960
 * for the units, 20 for the Charnel Vestments, 10 for Homage and Fealty, 10 for the Charnel Throne.
 */
export const FLESH_EATER_COURTS_ROYAL_HUNT: ArmyList = {
  id: 'flesh-eater-courts-royal-hunt',
  title: 'Flesh-eater Courts: The Royal Hunt',
  faction: 'flesh-eater-courts',
  formation: 'The Royal Hunt',
  spellLore: 'Lore of Madness',
  prayerLore: 'Rites of Delusion',
  manifestationLore: 'Manifested Insanity',
  tacticCards: ['Siege of Ashes', 'Burning for Vengeance'],
  units: [
    { name: 'Ushoran, Mortarch of Delusion', regiment: 0, general: true },
    { name: 'Crypt Ghouls', regiment: 0, reinforced: true, enhancements: ['Homage and Fealty'] },
    { name: 'Morbheg Knights', regiment: 0 },
    { name: 'Morbheg Knights', regiment: 0 },
    {
      name: 'Royal Decapitator (Scourge of Aqshy)',
      regiment: 0,
      enhancements: ['Charnel Vestments'],
    },
    { name: 'Abhorrant Cardinal', regiment: 1 },
    { name: 'Abhorrant Gorewarden', regiment: 1, enhancements: ['Cruel Taskmaster'] },
    { name: 'Crypt Ghouls', regiment: 1, reinforced: true },
    { name: 'Crypt Ghouls', regiment: 1, reinforced: true },
  ],
  factionTerrain: 'Charnel Throne',
};

/**
 * The default Ironjawz list (IJ2). The owner has none, so it is a strong tournament list, as for
 * Flesh-eater Courts: it won its group 3-1 and finished 40th of 325, with 6 wins of 8, at the World
 * Championships of early December 2026, the best Ironjawz there. It is 2000 points, all for units,
 * in the pinned data and in the December 2026 points alike.
 */
export const IRONJAWZ_BRAWL: ArmyList = {
  id: 'ironjawz-ironjawz-brawl',
  title: 'Ironjawz: Ironjawz Brawl',
  faction: 'ironjawz',
  formation: 'Ironjawz Brawl',
  spellLore: 'Lore of the Weird',
  prayerLore: 'Warbeats',
  manifestationLore: 'Manifestations of Gorkamorka',
  tacticCards: ['Burning for Vengeance', 'Siege of Ashes'],
  units: [
    { name: 'Kragnos, the End of Empires', regiment: 0, general: true },
    {
      name: 'Brutes (Scourge of Aqshy)',
      regiment: 0,
      reinforced: true,
      weapons: { 'Gore-choppa': 2 },
    },
    {
      name: 'Brutes (Scourge of Aqshy)',
      regiment: 0,
      reinforced: true,
      weapons: { 'Gore-choppa': 2 },
    },
    { name: 'Zoggrok Anvilsmasha', regiment: 0, weapons: { 'Grunta-tongs': 1 } },
    { name: 'Weirdnob Shaman', regiment: 1 },
    { name: 'Warchanter', regiment: 2, enhancements: ['An Eye for da Fight', 'Trophy Skulls'] },
    { name: 'Weirdbrute Wrekkaz', regiment: 2, reinforced: true },
    { name: 'Weirdbrute Wrekkaz', regiment: 2 },
    { name: 'Weirdbrute Wrekkaz', regiment: 2 },
  ],
  factionTerrain: 'Bossrokk Tower',
};

/**
 * The default Kruleboyz list (KB2). The owner has none, so it is a strong tournament list, as for
 * Lumineth, Idoneth and Flesh-eater Courts: 5 wins of 8 at the World Championships of early December
 * 2026, all five of them major, against the hardest opponents of the event's Kruleboyz. It is exactly
 * 2000 points at the December 2026 prices (Sly 'Un went from 10 to 20).
 */
export const KRULEBOYZ_TROPHY_FINGA: ArmyList = {
  id: 'kruleboyz-trophy-finga',
  title: 'Kruleboyz: Trophy Finga',
  faction: 'kruleboyz',
  formation: 'Trophy Finga',
  spellLore: 'Lore of the Swamp',
  manifestationLore: 'Manifestations of Gorkamorka',
  tacticCards: ['Blazing Onslaught', 'Burning for Vengeance'],
  units: [
    { name: 'Kragnos, the End of Empires', regiment: 0, general: true },
    {
      name: 'Breaka-boss on Mirebrute Troggoth',
      regiment: 0,
      enhancements: ["Sly 'Un", "Mork's Eye Pebble"],
    },
    { name: 'Hobgrot Slittaboss', regiment: 0 },
    { name: 'Hobgrot Slittaz', regiment: 0 },
    { name: 'Man-skewer Boltboyz', regiment: 0 },
    { name: 'Gobsprakk, the Mouth of Mork', regiment: 1 },
    { name: 'Breaka-boss on Mirebrute Troggoth', regiment: 1 },
    {
      name: 'Killaboss on Corpse-rippa Vulcha',
      regiment: 2,
      enhancements: ['Slippery Skumbag'],
    },
    { name: 'Breaka-boss on Mirebrute Troggoth', regiment: 3 },
    { name: 'Killaboss on Great Gnashtoof (Scourge of Aqshy)', regiment: 4 },
  ],
  factionTerrain: 'Skaregob Totem',
};

/** The lists the picker offers before any saved list: every one must stay legal (I121). */
export const BUILT_IN_LISTS: ArmyList[] = [
  SYLVANETH_LORDS_OF_THE_CLAN,
  SERAPHON_RAPTADON_HUNTERS,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  OGOR_MAWTRIBES_LVO_2026,
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  KHAZALITE_HOLDS_BOATS_AND_HOES,
  NIGHTHAUNT_QUICKSILVER_GHEISTS,
  LUMINETH_AELEMENTOR_GUARDIANS,
  IDONETH_AKHELIAN_BEASTMASTERS,
  FLESH_EATER_COURTS_ROYAL_HUNT,
  IRONJAWZ_BRAWL,
  KRULEBOYZ_TROPHY_FINGA,
];

/**
 * Tournament lists the computer plays better than the army's list above (GH227c), each fitted to
 * the December 2026 points and to the units in the data. They are offered in both pickers; the
 * opponent's picker puts them first (`TOUGHEST_LIST_IDS`). `BUILT_IN_LISTS`
 * keeps one list for each army, because the strength gate plays every pair of them.
 *
 * Allen Johns, second at the Battle of the Bend (42 players, October 24-25, 2026), as Woehammer
 * printed it on 2026-11-06, less Honoured Among Sects (10 points).
 */
export const DAUGHTERS_OF_KHAINE_FERVENT_RITUALISTS: ArmyList = {
  id: 'daughters-of-khaine-fervent-ritualists',
  title: 'Daughters of Khaine: Fervent Ritualists',
  faction: 'daughters-of-khaine',
  formation: 'Fervent Ritualists',
  spellLore: 'Lore of Shadows',
  prayerLore: 'Prayers of the Khainite Cult',
  manifestationLore: 'Manifestations of Khaine',
  tacticCards: ['Legend of the Parch', 'Siege of Ashes'],
  units: [
    { name: 'Bloodwrack Medusa', regiment: 0, general: true },
    { name: 'Blood Sisters', regiment: 0, reinforced: true },
    { name: 'Blood Sisters', regiment: 0, reinforced: true },
    { name: 'Blood Sisters', regiment: 0, reinforced: true },
    { name: 'Blood Stalkers', regiment: 0, reinforced: true },
    { name: 'Slaughter Queen', regiment: 1, enhancements: ['Witchbrew'] },
    { name: 'High Gladiatrix', regiment: 1 },
    { name: 'Doomfire Warlocks', regiment: 1 },
    { name: 'Sisters of Slaughter', regiment: 1 },
  ],
  factionTerrain: 'Shrine of Dark Tribute',
};

/**
 * After Kevin Wardrop's five Bloodthirsters, 3-1 in the group stage of the World Championships of
 * Warhammer 2026 in Barcelona, December 3-6 (list: The Generals Hub; record: Listhammer). Theirs is
 * The Baleful Lords, an Army of Renown that is not in the data, so its units march as a Murderhost
 * with that army's own enhancements: Butcher's Blade, as Ar'gath costs 10 points since the December
 * 2026 battlescroll and the five Bloodthirsters are 2000 alone (I1251).
 */
export const BLADES_OF_KHORNE_MURDERHOST: ArmyList = {
  id: 'blades-of-khorne-murderhost',
  title: 'Blades of Khorne: Five Bloodthirsters',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  manifestationLore: 'Judgements of Khorne',
  tacticCards: ['Blazing Onslaught', 'Legend of the Parch'],
  units: [
    {
      name: 'Bloodthirster of Insensate Rage',
      regiment: 0,
      general: true,
      enhancements: ['Skull Collector'],
    },
    { name: 'Bloodthirster of Insensate Rage', regiment: 1 },
    { name: 'Bloodthirster of Unfettered Fury', regiment: 2 },
    { name: 'Bloodthirster of Unfettered Fury', regiment: 3 },
    {
      name: 'Wrath of Khorne Bloodthirster',
      regiment: 4,
      enhancements: ["Butcher's Blade"],
    },
  ],
  factionTerrain: 'Skull Altar',
};

/**
 * Gavin Grigar's Nighthaunt from the World Championships of Warhammer 2026 in Barcelona, December
 * 3-6 (list: The Generals Hub; their result there was not found), less Cowards and Deserters (10
 * points).
 */
export const NIGHTHAUNT_DEATH_STALKERS: ArmyList = {
  id: 'nighthaunt-death-stalkers',
  title: 'Nighthaunt: Death Stalkers',
  faction: 'nighthaunt',
  formation: 'Death Stalkers',
  spellLore: 'Lore of the Underworlds',
  manifestationLore: 'Infernal Sorceries',
  tacticCards: ['Flanking Firestorm', 'Burning for Vengeance'],
  units: [
    { name: 'Kurdoss Valentian, the Craven King', regiment: 0, general: true },
    { name: 'Chainrasps', regiment: 0, reinforced: true },
    { name: 'Dreadscythe Harridans', regiment: 0, reinforced: true },
    { name: 'Krulghast Cruciator', regiment: 0, enhancements: ['Shadowy Aura'] },
    {
      name: 'Knight of Shrouds',
      regiment: 1,
      enhancements: ['Lightshard of the Harvest Moon'],
    },
    { name: 'Spirit Hosts (Scourge of Aqshy)', regiment: 1 },
    { name: 'Spirit Hosts (Scourge of Aqshy)', regiment: 1 },
    { name: 'Awlrach the Drowner', regiment: 2 },
    { name: 'Chainrasps', regiment: 2 },
    { name: 'Chainrasps', regiment: 2 },
    { name: 'Scriptor Mortis', regiment: 2 },
    { name: 'Reikenor the Grimhailer', regiment: 3 },
    { name: 'Lord Vitriolic', regiment: 3 },
    { name: 'Guardian of Souls', regiment: 4 },
  ],
  factionTerrain: 'Nexus of Grief',
};

/**
 * Sean Weatherstone's Daughters of Khaine from the World Championships of Warhammer 2026 in
 * Barcelona, December 3-6, as registered (list: The Generals Hub). It suits summoning first: the two
 * together win half their games where the list above won three in eight (GH227d).
 */
export const DAUGHTERS_OF_KHAINE_BLOODWRACK_SHRINES: ArmyList = {
  id: 'daughters-of-khaine-bloodwrack-shrines',
  title: 'Daughters of Khaine: Twin Bloodwrack Shrines',
  faction: 'daughters-of-khaine',
  formation: 'Fervent Ritualists',
  spellLore: 'Lore of Shadows',
  manifestationLore: 'Manifestations of Khaine',
  tacticCards: ['Flanking Firestorm', 'Burning for Vengeance'],
  units: [
    { name: 'Bloodwrack Shrine', regiment: 0, general: true, enhancements: ['Witchbrew'] },
    { name: 'Blood Sisters', regiment: 0, reinforced: true },
    { name: 'Blood Stalkers', regiment: 0 },
    { name: 'Bloodwrack Shrine', regiment: 1 },
    { name: 'Blood Sisters', regiment: 1, reinforced: true },
    { name: 'Bloodwrack Medusa', regiment: 2 },
    { name: 'Khinerai Heartrenders', regiment: 2 },
    { name: 'Khinerai Heartrenders', regiment: 2 },
    { name: 'Khinerai Lifetakers', regiment: 2 },
    { name: 'Melusai Ironscale', regiment: 3, enhancements: ['Honoured Among Sects'] },
  ],
  factionTerrain: 'Shrine of Dark Tribute',
};

/**
 * Konrad Opravel's Disciples of Tzeentch, winner of the London GT, September 2026 (list: The
 * Generals Hub), less a unit of Screamers of Tzeentch: at the December 2026 points it came to 2060
 * (I1251). As played, the computer won 58% with it and 32% with the other list (GH227d).
 */
export const DISCIPLES_OF_TZEENTCH_MUTANTS_AND_MAD_THINGS: ArmyList = {
  id: 'disciples-of-tzeentch-mutants-and-mad-things',
  title: 'Disciples of Tzeentch: Mutants and Mad Things',
  faction: 'disciples-of-tzeentch',
  formation: 'Mutants and Mad Things',
  spellLore: 'Lore of Change',
  manifestationLore: 'Manifestations of Tzeentch',
  tacticCards: ['Burning for Vengeance', 'Siege of Ashes'],
  units: [
    {
      name: 'Lord of Change',
      regiment: 0,
      general: true,
      enhancements: ['Silver Summoner', 'Cloaked in Wyrdflame'],
    },
    {
      name: 'Exalted Flamer of Tzeentch',
      regiment: 0,
      enhancements: ['Vision of Arcane Sacrifice'],
    },
    { name: 'Flamers of Tzeentch', regiment: 0 },
    { name: 'Flamers of Tzeentch', regiment: 0 },
    { name: 'Curseling, Eye of Tzeentch', regiment: 1 },
    { name: 'Chaos Spawn of Tzeentch', regiment: 1 },
    { name: 'Tzaangor Enlightened', regiment: 1, reinforced: true },
    { name: 'The Changeling', regiment: 2 },
    { name: 'Blue Horrors and Brimstone Horrors', regiment: 2, reinforced: true },
    { name: 'Burning Chariot of Tzeentch', regiment: 2 },
  ],
  factionTerrain: 'Argent Shard',
};

export const TOURNAMENT_LISTS: ArmyList[] = [
  DAUGHTERS_OF_KHAINE_BLOODWRACK_SHRINES,
  DAUGHTERS_OF_KHAINE_FERVENT_RITUALISTS,
  BLADES_OF_KHORNE_MURDERHOST,
  NIGHTHAUNT_DEATH_STALKERS,
  DISCIPLES_OF_TZEENTCH_MUTANTS_AND_MAD_THINGS,
];

/** The lists the computer plays better than its army's other list (`docs/NPC-HISTORY.md`). */
export const TOUGHEST_LIST_IDS: ReadonlySet<string> = new Set(TOURNAMENT_LISTS.map((l) => l.id));

/**
 * The owner's two lists from the earlier Seraphon battletome. Owner, 2026-12-16: no longer offered
 * in the picker (the 2026 book replaced them); kept as fixtures for unit tests and for e2e tests of
 * units only they have (Lord Kroak, Hunters of Huanchi, the Starseer with Coatl Familiar).
 */
export const RETIRED_LISTS: ArmyList[] = [SERAPHON_SUNCLAW_STARHOST, SERAPHON_SUNCLAW_KROAK];

export const ARMY_LISTS: ArmyList[] = [
  ...BUILT_IN_LISTS,
  ...TOURNAMENT_LISTS,
  ...RETIRED_LISTS,
  SERAPHON_PLACEHOLDER,
];

const PACK_LISTS: ArmyList[] = [];

/** Adds a pack's built-in lists (P1); their faction must already be registered. */
export function registerPackLists(lists: readonly ArmyList[]): void {
  checkPackListIds(lists);
  for (const list of lists) factionOf(list.faction);
  PACK_LISTS.push(...lists);
}

/** Throws if a list id is a built-in list's already, or repeated among `lists`. */
export function checkPackListIds(lists: readonly ArmyList[]): void {
  const ids = new Set(builtInLists().map((l) => l.id));
  for (const list of lists) {
    if (ids.has(list.id)) throw new Error(`built-in list id "${list.id}" is taken`);
    ids.add(list.id);
  }
}

/** The lists the picker offers before any saved list: the core ones, then the packs'. */
export function builtInLists(): ArmyList[] {
  return [...BUILT_IN_LISTS, ...TOURNAMENT_LISTS, ...PACK_LISTS];
}
