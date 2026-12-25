import { resolveWarscrollModels } from './base-size/warscroll-models.js';
import type { ModelBase } from '../geom/footprint.js';
import type { Ability, Warscroll, WeaponProfile } from './schema/index.js';
import { WYLDWOOD_PIECES } from './wyldwood.js';

/** A dice expression such as "3", "D6", "2D6" or "D3+3": roll `n` dice of `sides`, add `plus`. */
export interface Dice {
  n: number;
  sides: number;
  plus: number;
}

export type WeaponAbility =
  | { t: 'crit2Hits' }
  | { t: 'critAutoWound' }
  | { t: 'critMortal' }
  | { t: 'companion' }
  | { t: 'shootInCombat' }
  | { t: 'chargeDamage'; value: number }
  /**
   * Blades of Khorne's "Blood-hungry": a tag with no effect of its own, which faction
   * abilities (Blood-drenched) refer to (BK1, I400).
   */
  | { t: 'bloodHungry' }
  /** `keyword` is upper case; "CHARGE" means the target charged this turn. */
  | { t: 'anti'; keyword: string; rend: number };

/** A weapon with every characteristic parsed to numbers. */
export interface Weapon {
  id: string;
  name: string;
  kind: 'melee' | 'ranged';
  /** Inches; 0 for melee weapons. */
  range: number;
  attacks: Dice;
  /** Target numbers: a roll of this or more succeeds. */
  hit: number;
  wound: number;
  rend: number;
  damage: Dice;
  abilities: WeaponAbility[];
  /** The ability strings as printed, for display. */
  abilityText: string[];
}

export interface ModelProfile {
  base: ModelBase;
  champion: boolean;
}

/** A unit as fielded: a warscroll at a chosen size, with characteristics parsed. */
export interface UnitProfile {
  /** Unique per (warscroll, size): `<warscrollId>` or `<warscrollId>:r` when reinforced. */
  id: string;
  warscrollId: string;
  name: string;
  /** Upper case, with any "(...)" suffix removed: "WARD (5+)" is listed as "WARD". */
  keywords: string[];
  /** Inches. 0 for units that cannot move. */
  move: number;
  /** Set when Move is a dice expression such as 3D6". */
  moveDice: Dice | null;
  health: number;
  /** Save target number; 7 means no save. */
  save: number;
  control: number;
  /** Ward target number from a WARD (n+) keyword, or null. */
  ward: number | null;
  wizard: number;
  priest: number;
  banishment: number | null;
  weapons: Weapon[];
  /** Warscroll abilities with their printed text. Their effects live in src/rules. */
  abilities: Ability[];
  models: ModelProfile[];
  points: number;
  reinforced: boolean;
  isHero: boolean;
  isManifestation: boolean;
  isFactionTerrain: boolean;
}

const DICE_RE = /^(\d*)D(\d+)(?:\+(\d+))?$/i;

export function parseDice(raw: string): Dice {
  const s = raw.replace(/["\s]/g, '');
  if (s === '' || s === '-') return { n: 0, sides: 0, plus: 0 };
  const m = DICE_RE.exec(s);
  if (m) return { n: m[1] ? Number(m[1]) : 1, sides: Number(m[2]), plus: m[3] ? Number(m[3]) : 0 };
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`cannot parse dice expression "${raw}"`);
  return { n: 0, sides: 0, plus: n };
}

export function diceMean(d: Dice): number {
  return d.plus + (d.n * (d.sides + 1)) / 2;
}

export function diceMax(d: Dice): number {
  return d.plus + d.n * d.sides;
}

export function diceText(d: Dice): string {
  if (d.n === 0) return String(d.plus);
  return `${d.n === 1 ? '' : d.n}D${d.sides}${d.plus ? `+${d.plus}` : ''}`;
}

/** "3+" -> 3. "-" or "" -> `none`. */
function parseTarget(raw: string, none: number): number {
  const s = raw.trim();
  if (s === '' || s === '-') return none;
  const n = Number(s.replace('+', ''));
  if (!Number.isFinite(n)) throw new Error(`cannot parse target number "${raw}"`);
  return n;
}

function parseInches(raw: string | undefined): number {
  if (!raw) return 0;
  const s = raw.replace(/["\s]/g, '');
  if (s === '' || s === '-') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function parseWeaponAbility(raw: string): WeaponAbility | null {
  // BSData uses both a normal and a non-breaking hyphen.
  const s = raw.replace(/[‐‑]/g, '-').trim();
  const lower = s.toLowerCase();
  if (lower === 'crit (2 hits)') return { t: 'crit2Hits' };
  if (lower === 'crit (auto-wound)') return { t: 'critAutoWound' };
  if (lower === 'crit (mortal)') return { t: 'critMortal' };
  if (lower === 'companion') return { t: 'companion' };
  if (lower === 'shoot in combat') return { t: 'shootInCombat' };
  if (lower === 'blood-hungry') return { t: 'bloodHungry' };
  const charge = /^charge \(\+(\d+) damage\)$/i.exec(s);
  if (charge) return { t: 'chargeDamage', value: Number(charge[1]) };
  // The opening bracket is optional: the data prints "Anti-Cavalry +1 Rend)" once (I400).
  const anti = /^anti-(.+?)\s*\(?\+(\d+) rend\)$/i.exec(s);
  if (anti) return { t: 'anti', keyword: anti[1]!.trim().toUpperCase(), rend: Number(anti[2]) };
  return null;
}

/**
 * Whether a weapon's characteristics point to an ability ("See 'Searing Beam of Light'
 * ability"): such a weapon is left out of the profile, and its ability resolves it (CS1, I170).
 */
function refersToAbility(w: WeaponProfile): boolean {
  return [w.attacks, w.hit, w.wound, w.rend, w.damage].some((v) => /^\W*See '/.test(String(v)));
}

function buildWeapon(w: WeaponProfile): Weapon {
  const abilities: WeaponAbility[] = [];
  for (const raw of w.abilities) {
    const parsed = parseWeaponAbility(raw);
    if (!parsed) throw new Error(`unknown weapon ability "${raw}" on ${w.name}`);
    abilities.push(parsed);
  }
  return {
    id: w.id,
    name: w.name,
    kind: w.kind,
    range: w.kind === 'ranged' ? parseInches(w.range) : 0,
    attacks: parseDice(w.attacks),
    hit: parseTarget(w.hit, 7),
    wound: parseTarget(w.wound, 7),
    rend: parseTarget(w.rend, 0),
    damage: parseDice(w.damage),
    abilities,
    abilityText: w.abilities,
  };
}

function keywordLevel(keywords: readonly string[], name: string): number | null {
  for (const k of keywords) {
    const m = new RegExp(`^${name} \\((\\d+)\\+?\\)$`, 'i').exec(k);
    if (m) return Number(m[1]);
  }
  return null;
}

/** Builds the playable profile of a warscroll at normal or reinforced size. */
export function buildProfile(warscroll: Warscroll, reinforced = false): UnitProfile {
  const move = warscroll.stats.move.replace(/["\s]/g, '');
  const moveIsDice = /D/i.test(move);
  const resolved = resolveWarscrollModels(warscroll, reinforced);
  const bareKeywords = warscroll.keywords.map((k) => k.replace(/\s*\(.*\)$/, '').toUpperCase());
  return {
    id: reinforced ? `${warscroll.id}:r` : warscroll.id,
    warscrollId: warscroll.id,
    name: warscroll.name,
    keywords: [...new Set(bareKeywords)],
    move: moveIsDice ? 0 : parseInches(move),
    moveDice: moveIsDice ? parseDice(move) : null,
    health: warscroll.stats.health ?? 1,
    save: parseTarget(warscroll.stats.save, 7),
    control: warscroll.stats.control ?? 0,
    ward: keywordLevel(warscroll.keywords, 'WARD'),
    wizard: keywordLevel(warscroll.keywords, 'WIZARD') ?? 0,
    priest: keywordLevel(warscroll.keywords, 'PRIEST') ?? 0,
    banishment: warscroll.stats.banishment ? parseTarget(warscroll.stats.banishment, 7) : null,
    weapons: warscroll.weapons.filter((w) => !refersToAbility(w)).map(buildWeapon),
    abilities: warscroll.abilities,
    // Faction terrain is one piece with its own footprint, not the 32mm fallback base its
    // "Use model" entry resolves to.
    models: factionTerrainBase(warscroll, bareKeywords) ??
      manifestationBase(warscroll) ??
      resolved.models.map((m) => ({
        base: m.base,
        champion: m.champion,
      })),
    points: (warscroll.points ?? 0) * (reinforced ? warscroll.reinforce.pointsMultiplier : 1),
    reinforced,
    isHero: warscroll.isHero,
    isManifestation: warscroll.isManifestation,
    isFactionTerrain: bareKeywords.includes('FACTION TERRAIN'),
  };
}

/** The radii of the Sanctum of Amyntok's ring, in inches: its inside and its outside. */
export const SANCTUM_INNER = 2.75;
export const SANCTUM_OUTER = 3.5;

const RING_STEPS = 24;

/**
 * The three parts of the Sanctum of Amyntok form a ring, which is one piece here: an outline that
 * goes round the outside and back round the inside. Its size is a guess (I957).
 */
const SANCTUM_RING: ModelBase = {
  kind: 'outline',
  points: [
    ...ringPoints(SANCTUM_OUTER, (k) => k),
    ...ringPoints(SANCTUM_INNER, (k) => RING_STEPS - k),
  ],
};
function ringPoints(r: number, step: (k: number) => number): [number, number][] {
  return Array.from({ length: RING_STEPS + 1 }, (_, k) => {
    const a = (2 * Math.PI * step(k)) / RING_STEPS;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
}

const WALL_MANIFESTATIONS = ['Prismatic Palisade', 'Runic Fyrewall'];

/**
 * Base of a manifestation whose data gives none ("Use model"), from the owner's figures: the
 * Prismatic Palisade is a wall about 7" long and 1.5" wide (owner, 2026-12-14, I212). The Runic
 * Fyrewall, also a wall, uses the same figure until the owner measures one (I700). The Cadaverous
 * Barricade is about 165 x 45mm (owner, 2026-12-24, I1000). A part of the Foot of Gork and the
 * Morkspit Marsh are guesses (I1150).
 */
const GORKAMORKA_SIZES: Record<string, ModelBase> = {
  'Foot of Gork': { kind: 'oval', lengthMm: 90, widthMm: 60 },
  'Morkspit Marsh': { kind: 'oval', lengthMm: 105, widthMm: 70 },
};
function manifestationBase(warscroll: Warscroll): ModelProfile[] | null {
  if (warscroll.isManifestation && warscroll.name === 'Sanctum of Amyntok') {
    return [{ base: SANCTUM_RING, champion: false }];
  }
  if (warscroll.isManifestation && WALL_MANIFESTATIONS.includes(warscroll.name)) {
    return [{ base: { kind: 'rect', lengthMm: 177.8, widthMm: 38.1 }, champion: false }];
  }
  if (warscroll.isManifestation && warscroll.name === 'Cadaverous Barricade') {
    return [{ base: { kind: 'rect', lengthMm: 165, widthMm: 45 }, champion: false }];
  }
  const size = warscroll.isManifestation ? GORKAMORKA_SIZES[warscroll.name] : undefined;
  if (size) return [{ base: size, champion: false }];
  return null;
}

const inches = (length: number, width: number): ModelBase => ({
  kind: 'rect',
  lengthMm: length * 25.4,
  widthMm: width * 25.4,
});
/**
 * The three pieces of the Nexus of Grief kit, one for each Nexus an army can have (approximate
 * sizes from the owner, 2026-12-22, I900): the elevated chapel, the broken-open mausoleum and the
 * chapel low to the ground.
 */
export const NEXUS_PIECES: readonly ModelBase[] = [
  inches(5.5, 3.5),
  inches(4.5, 3.5),
  inches(3.5, 2.5),
];

/** The owner's approximate sizes (2026-12-22, I653) for pieces whose data says "Use model". */
const OWNER_TERRAIN_SIZES: Record<string, ModelBase> = {
  // An 80mm octagon with a staircase of about 55mm out of the back, taken as one rectangle.
  'Skull Altar': { kind: 'rect', lengthMm: 135, widthMm: 80 },
  Mawpit: { kind: 'oval', lengthMm: 240, widthMm: 145 },
  'Great Mawpot': { kind: 'oval', lengthMm: 175, widthMm: 100 },
  'Nexus of Grief': NEXUS_PIECES[0]!,
  // At its widest: it narrows by about half an inch a side towards the stairs (2026-12-24, I1000).
  'Charnel Throne': inches(4.5, 2.5),
};

/**
 * Footprint of a faction terrain piece (owner's figures, 2026-11-11, approximate): the
 * Awakened Wyldwood is the first crescent traced from the owner's template, the Realmshaper
 * Engine a 6" square. A piece whose data gives a base size (the Shrine of Dark Tribute's 130mm,
 * Dawner's Triumph's 100mm, the Argent Shard's 80mm) uses it (issue 226, I653). The rest, whose
 * data says "Use model", have the owner's approximate sizes (I653), and one without those the
 * data's 6" x 4" `terrainFootprint`.
 */
function factionTerrainBase(warscroll: Warscroll, keywords: string[]): ModelProfile[] | null {
  if (!keywords.includes('FACTION TERRAIN')) return null;
  let base: ModelBase | undefined;
  if (warscroll.name === 'Awakened Wyldwood') {
    base = WYLDWOOD_PIECES[0]!;
  } else if (warscroll.name === 'Realmshaper Engine') {
    base = { kind: 'rect', lengthMm: 152.4, widthMm: 152.4 };
  } else if (warscroll.models.some((m) => m.base.parts.some((b) => b.shape.kind === 'useModel'))) {
    base = OWNER_TERRAIN_SIZES[warscroll.name] ?? warscroll.terrainFootprint?.shape;
  }
  return base ? [{ base, champion: false }] : null;
}
