/**
 * The core of the Flesh-eater Courts rules: the state of the army, the Delusions, and who is near a
 * Hero. The shared machinery (questions, activated abilities, fights followed, standing effects) is
 * `factionCore.ts`; the abilities are in `fleshEater.ts` (battle traits, Charnel Throne, formations
 * and enhancements), `fleshEaterHeroes.ts`, `fleshEaterUnits.ts` and `fleshEaterLores.ts`. Readings
 * are I1000 onward (`docs/factions/flesh-eater-courts.md`).
 */
import type { Weapon } from '../../data/profile.js';
import { abilitiesOf } from '../../engine/abilities/effects.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import type { Ctx } from '../../engine/ctx.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { armyHas, carriers, createFactionCore, type CoreState } from './factionCore.js';
import {
  has,
  isGeneral,
  lay,
  plusAttacks,
  returnModels,
  turnEventsFrom,
  turnKey,
} from './khazaliteCore.js';

export const FLESH_EATER_PACK_ID = 'flesh-eater-courts';
export const FLESH_EATER_FACTION = 'flesh-eater-courts';
export const FLESH_EATER_COURTS = 'FLESH-EATER COURTS';
export const ABHORRANT = 'ABHORRANT';
export const NOBLE = 'NOBLE';
export const SERFS = 'SERFS';
export const KNIGHTS = 'KNIGHTS';
export const MONSTER = 'MONSTER';
export const BEAST = 'BEAST';
export const HERO = 'HERO';
export const INFANTRY = 'INFANTRY';
export const THRONE_WARSCROLL = '766f-2e05-b46a-4aa';

export interface FleshEaterState extends CoreState {
  /** The Delusion believed, and the turn it was picked for. */
  delusion?: { id: string; turn: string };
  /** The deployment phase abilities have been asked about. */
  deployed?: boolean;
  /** The Steward of the Charnel Throne, and the turn it was placed there. */
  steward?: { unit: string; turn: string };
  /** A former Steward being set up beside the destroyed Throne. */
  leaving?: string;
  /** The turn (counted from 1) in which each unit last used a Fight ability. */
  fights?: Record<string, number>;
  /** The unmodified charge roll of each unit that charged in `turn`. */
  charges?: { turn: string; rolls: Record<string, number> };
  /** The units Muster Guard has returned models to in `turn`. */
  mustered?: { turn: string; units: string[] };
  /** Raise the Banners: the models each unit had when last counted. */
  models?: Record<string, number>;
  /** A unit that fights straight after another has, and the effect it gets for it. */
  follow?: { after: string; next: string; effect: string; name: string };
  /** The friendly units that had damage points allocated to them in `turn`. */
  wounded?: { turn: string; units: string[] };
  /** The prime cut points of each Skinnerkin unit. */
  cuts?: Record<string, number>;
  /** The units whose combat attacks slew enemy models in `turn`. */
  slayers?: { turn: string; units: string[] };
  /** A Royal Zombie Dragon on its Soaring Terror move, and the units it had passed across before. */
  soaring?: { unit: string; before: string[] };
  /** Miasma of Madness: the damage each unit's own hit rolls of 1 will do it after its fight. */
  miasma?: Record<string, number>;
  /** The Corpsemare Stampede: the round it was summoned in, and its stampede move being made. */
  stampede?: { round: number; moving?: number };
  /** The Gorewarden and the units patrolling the borders with it, itself first. */
  patrol?: string[];
}

const core = createFactionCore<FleshEaterState>({
  packId: FLESH_EATER_PACK_ID,
  faction: FLESH_EATER_FACTION,
  keyword: FLESH_EATER_COURTS,
});

export const {
  stateOf,
  readState,
  isOurs: isCourtier,
  ourUnits: courtUnits,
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
  extension: FLESH_EATER_EXTENSION,
} = core;

/** `record` with no entry for `key`. */
export const without = (record: Record<string, number>, key: string): Record<string, number> =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

// ─── Who is who ───────────────────────────────────────────────────────────────────

/** Friendly Flesh-eater Courts units with all of `keywords` on the battlefield. */
export const courtWith = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  ...keywords: string[]
): UnitState[] => courtUnits(scenario, state, player).filter((u) => has(scenario, u, ...keywords));

/** The first of `units` to use an ability of the army itself: its general when it is one of them. */
export const spokesman = (scenario: Scenario, units: readonly UnitState[]): UnitState[] => {
  const one = units.find((u) => isGeneral(scenario, u)) ?? units[0];
  return one ? [one] : [];
};

/** `unit` is wholly within 12" of a friendly Flesh-eater Courts Hero, itself included. */
export const nearHero = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  filter: (hero: UnitState) => boolean = () => true,
): boolean =>
  courtWith(scenario, state, unit.owner, HERO).some((h) => filter(h) && inAura(scenario, h, unit));

/** A non-Hero Flesh-eater Courts Monster or Beast. */
export const isMenagerie = (scenario: Scenario, unit: UnitState): boolean =>
  isCourtier(scenario, unit) &&
  !has(scenario, unit, HERO) &&
  (has(scenario, unit, MONSTER) || has(scenario, unit, BEAST));

export const isSerfs = (scenario: Scenario, unit: UnitState): boolean =>
  isCourtier(scenario, unit) && has(scenario, unit, SERFS);

export const isKnights = (scenario: Scenario, unit: UnitState): boolean =>
  isCourtier(scenario, unit) && has(scenario, unit, KNIGHTS);

/** `weapon` with `n` more Rend. */
export const plusRend = (weapon: Weapon, n: number): Weapon =>
  n === 0 ? weapon : { ...weapon, rend: weapon.rend + n };

/** The turns of the battle, counted from 1. */
export const turnNumber = (state: GameState): number => (state.round - 1) * 2 + state.turnIndex + 1;

/** The most Attacks a weapon can have, by its warscroll and name (Necromantic Limits). */
export const ATTACK_LIMITS = new Map<string, number>();

/** `unit`'s `weapon` with `n` more Attacks, within its limit. */
export function moreAttacks(
  scenario: Scenario,
  unit: UnitState,
  weapon: Weapon,
  n: number,
): Weapon {
  const { warscrollId } = scenario.profiles[unit.profileId]!;
  const most = ATTACK_LIMITS.get(`${warscrollId}:${weapon.name}`) ?? Infinity;
  return plusAttacks(weapon, Math.max(0, Math.min(n, most - weapon.attacks.plus)));
}

/** Returns up to `n` slain models to `unit`; how many came back. */
export const returnUpTo = (ctx: Ctx, unit: UnitState, n: number): number =>
  returnModels(ctx, unit, n * healthOf(ctx.scenario, unit));

const healthOf = (scenario: Scenario, unit: UnitState): number =>
  scenario.profiles[unit.profileId]!.health;

// ─── Delusions ────────────────────────────────────────────────────────────────────

export const UTTER_CONTEMPT_ID = '0bf6-04e5-5a8c-d2e8';

export interface Delusion {
  id: string;
  name: string;
  text: string;
  /** A Delusion of the battle traits; the others need a unit with them. */
  trait?: true;
  /** It can be picked while its unit is still in reserve (Defenders of the Kingdom). */
  inReserve?: true;
}

export const DELUSIONS: Delusion[] = [];

/** Whether `player` believes the Delusion `id` this turn. */
export const believes = (state: GameState, player: PlayerId, id: string): boolean => {
  const now = readState(state, player).delusion;
  return now?.id === id && now.turn === turnKey(state);
};

/** Nagash ignores the effects of Delusions. */
export const scorns = (scenario: Scenario, unit: UnitState): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === UTTER_CONTEMPT_ID);

/** `unit` is a friendly Flesh-eater Courts unit the Delusions of `player` affect. */
export const deluded = (scenario: Scenario, player: PlayerId, unit: UnitState): boolean =>
  unit.owner === player && isCourtier(scenario, unit) && !scorns(scenario, unit);

/** Registers a Delusion: its hooks, which must ask `believes`, are laid on the whole army. */
export function delusion(def: Delusion, hooks: Partial<AbilityDefinition>): void {
  DELUSIONS.push(def);
  standing(def.id, def.name, hooks);
}

/** The Delusions `player` can pick now. */
export const openDelusions = (scenario: Scenario, state: GameState, player: PlayerId): Delusion[] =>
  DELUSIONS.filter(
    (d) =>
      d.trait ||
      carriers(scenario, state, player, d.id).length > 0 ||
      (d.inReserve &&
        Object.values(state.units).some(
          (u) =>
            u.owner === player &&
            u.status === 'reserve' &&
            abilitiesOf(scenario, u).some((a) => a.id === d.id),
        )),
  );

export const delusionNow = (state: GameState, player: PlayerId): Delusion | undefined => {
  const now = readState(state, player).delusion;
  return now?.turn === turnKey(state) ? DELUSIONS.find((d) => d.id === now.id) : undefined;
};

/** The name of the Delusion that affects `unit` now, for its panel: the turn's. */
export const delusionsOf = (scenario: Scenario, state: GameState, unit: UnitState): string[] => {
  const now = delusionNow(state, unit.owner);
  return now && deluded(scenario, unit.owner, unit) ? [now.name] : [];
};

// ─── What happened this turn ──────────────────────────────────────────────────────

HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'chargeRoll' || s.units[ev.unit]?.owner !== player) continue;
    const st = stateOf(s, player);
    const turn = turnKey(s);
    if (st.charges?.turn !== turn) st.charges = { turn, rolls: {} };
    st.charges.rolls[ev.unit] = ev.dice[0] + ev.dice[1];
  }
});

/** The unmodified charge roll `unit` charged with this turn, 0 when it has not charged. */
export const chargeRollOf = (state: GameState, unit: UnitState): number => {
  const now = readState(state, unit.owner).charges;
  return unit.charged && now?.turn === turnKey(state) ? (now.rolls[unit.id] ?? 0) : 0;
};

HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  const turn = turnKey(s);
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t !== 'damage' || ev.amount <= 0 || s.units[ev.unit]?.owner !== player) continue;
    const st = stateOf(s, player);
    if (st.wounded?.turn !== turn) st.wounded = { turn, units: [] };
    if (!st.wounded.units.includes(ev.unit)) st.wounded.units.push(ev.unit);
  }
});

/** Whether `unit` had any damage points allocated to it this turn. */
export const isWounded = (state: GameState, unit: UnitState): boolean => {
  const now = readState(state, unit.owner).wounded;
  return now?.turn === turnKey(state) && now.units.includes(unit.id);
};

FIGHT_DONE.push((ctx, player, unit) => {
  const st = stateOf(ctx.s, player);
  st.fights = { ...st.fights, [unit.id]: turnNumber(ctx.s) };
});

/** The effects of an ability with a power level taken away until its owner's next turn. */
export function dullPower(
  ctx: Ctx,
  source: UnitState,
  target: UnitState,
  id: string,
  name: string,
) {
  target.powerLevelPenalty = (target.powerLevelPenalty ?? 0) + 1;
  lay(ctx, source, target.id, id, name, 'battle', { dulled: true });
}
HOOKS.startOfTurn.push((ctx, player) => {
  const { s } = ctx;
  if (s.active !== player) return;
  const over = (s.effects ?? []).filter((e) => e.owner === player && e.data?.['dulled'] === true);
  if (over.length === 0) return;
  for (const e of over) {
    const unit = s.units[e.targetUnit];
    if (!unit?.powerLevelPenalty) continue;
    if (unit.powerLevelPenalty > 1) unit.powerLevelPenalty -= 1;
    else delete unit.powerLevelPenalty;
  }
  s.effects = s.effects!.filter((e) => !over.includes(e));
});

/** Whether `player`'s army has the ability `id` (see `armyHas`). */
export const courtHas = armyHas;
