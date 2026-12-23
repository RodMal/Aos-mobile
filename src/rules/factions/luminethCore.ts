/**
 * The core of the Lumineth Realm-lords rules: the state of the army and its battle scripture. The
 * shared machinery (questions, activated abilities, fights followed, standing effects) is
 * `factionCore.ts`; the abilities are in `lumineth.ts` (Depict Rune, Shrine Luminor, formations and
 * enhancements), `luminethHeroes.ts`, `luminethUnits.ts` and `luminethLores.ts`.
 */
import { hasKeyword } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { createFactionCore, type CoreState } from './factionCore.js';
import { has, withAbility } from './khazaliteCore.js';

export const LUMINETH_PACK_ID = 'lumineth-realm-lords';
export const LUMINETH_FACTION = 'lumineth-realm-lords';
export const LUMINETH = 'LUMINETH REALM-LORDS';
export const SHRINE_WARSCROLL = 'dda1-f11e-f025-a2b7';

/** The five runes: Varinor, Alaithi, Ydriliqi, Oreali and Thalari. */
export type Rune = 'strength' | 'mountain' | 'river' | 'wind' | 'zenith';

export const RUNES: { id: Rune; name: string; short: string }[] = [
  { id: 'strength', name: 'Varinor, Rune of Strength', short: 'Strength' },
  { id: 'mountain', name: 'Alaithi, Rune of the Mountain', short: 'Mountain' },
  { id: 'river', name: 'Ydriliqi, Rune of the River', short: 'River' },
  { id: 'wind', name: 'Oreali, Rune of the Wind', short: 'Wind' },
  { id: 'zenith', name: 'Thalari, Rune of the Zenith', short: 'Zenith' },
];

export const runeName = (rune: Rune): string => RUNES.find((r) => r.id === rune)!.name;
const runeShort = (rune: Rune): string => RUNES.find((r) => r.id === rune)!.short;

export interface LuminethState extends CoreState {
  /** The runes depicted on the battle scripture, in order, with repeats. */
  scripture?: Rune[];
  /** The rune picked with 'Depict Rune' this battle round, and its targets. */
  depicted?: { round: number; rune: Rune; targets: string[] };
  /** Scholar of the Sigils: the rune that cannot be depicted, and the unit it works for. */
  scholar?: { rune: Rune; unit: string };
  /** Acolyte of the Runes: the Hero that is an additional target of the next 'Depict Rune'. */
  acolyte?: string;
  /** The deployment phase abilities have been asked about. */
  deployed?: boolean;
  /** The Shrine Guardian, and the battle turn in which it was placed on the Shrine Luminor. */
  guardian?: { unit: string; turn: string };
  /** The Guardian of a destroyed Shrine Luminor, being set up beside it. */
  leaving?: string;
  /** Two units that fight one after the other: `next` fights once `first` has. */
  striking?: { first: string; next: string };
  /** Rune of Enthlai: the spell it was used on, then the second cast it gives. */
  enthlai?: { unit: string; spell: string; roll?: number };
  /** Equal Prodigies: the unit whose power level is 1 higher until the army's next turn. */
  prodigy?: string;
  /** Drain Power: the enemy units whose power level is 1 lower until the army's next turn. */
  drained?: string[];
  /** Arcane Nullification: the enemy Hero whose artefact of power has no effect until then. */
  nullified?: string;
  /** Sudden Translocation: the units whose combat attacks slew enemy models, in `turn`. */
  slayers?: { turn: string; units: string[] };
  /** Blinding Bolts: the enemy units each Ballista shot at, in `turn`. */
  bolts?: { turn: string; at: Record<string, string[]> };
  /** The Living Gale: the Zephyrites that may move once `target` has been moved. */
  gale?: { unit: string; target: string };
  /** Elemental Push was declared for a unit in combat: -1 to its casting roll. */
  pushingFree?: boolean;
}

const core = createFactionCore<LuminethState>({
  packId: LUMINETH_PACK_ID,
  faction: LUMINETH_FACTION,
  keyword: LUMINETH,
});

export const {
  stateOf,
  readState,
  isOurs: isLumineth,
  ourUnits: luminethUnits,
  inAura,
  auraUnits,
  ANSWERS,
  ask,
  askUnits,
  activated,
  passive,
  usableNow,
  useActivated,
  damagedBy,
  FIGHT_DONE,
  FIGHT_DECLARED,
  standing,
  layStanding,
  HOOKS,
  extension: LUMINETH_EXTENSION,
} = core;

// ─── The battle scripture ─────────────────────────────────────────────────────────

/** How many instances of `rune` are depicted on `player`'s battle scripture. */
export const depictions = (state: GameState, player: PlayerId, rune: Rune): number =>
  (readState(state, player).scripture ?? []).filter((r) => r === rune).length;

/** How many unique runes are depicted on `player`'s battle scripture. */
export const uniqueRunes = (state: GameState, player: PlayerId): number =>
  new Set(readState(state, player).scripture ?? []).size;

/**
 * The Heroes that lend a rune to the units of one keyword near them (Champion of the Lord Phoenix,
 * Call of the Mountains, Call of the Winds).
 */
export const LENT_RUNES: { id: string; rune: Rune; keyword: string }[] = [];

/** Whether a friendly Hero near `unit` lends it an instance of `rune` now. */
export const lentRune = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  rune: Rune,
): boolean =>
  LENT_RUNES.some(
    (l) =>
      l.rune === rune &&
      has(scenario, unit, l.keyword) &&
      withAbility(scenario, state, unit.owner, l.id).some((h) => inAura(scenario, h, unit)),
  );

/** The instances of `rune` that count for the abilities on `unit`'s warscroll. */
export const runesFor = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  rune: Rune,
): number => depictions(state, unit.owner, rune) + (lentRune(scenario, state, unit, rune) ? 1 : 0);

/** "Strength ×2, Wind": the battle scripture in a few words, or an empty string. */
export function scriptureText(state: GameState, player: PlayerId): string {
  return RUNES.flatMap((r) => {
    const n = depictions(state, player, r.id);
    return n === 0 ? [] : [n === 1 ? runeShort(r.id) : `${runeShort(r.id)} ×${n}`];
  }).join(', ');
}

/** The battle scripture as `unit`'s panel shows it: for Lumineth units and their Shrine only. */
export const scriptureOf = (scenario: Scenario, state: GameState, unit: UnitState): string =>
  hasKeyword(scenario, unit, LUMINETH) ? scriptureText(state, unit.owner) : '';
