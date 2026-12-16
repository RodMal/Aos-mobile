/**
 * Ogor Mawtribes battle traits and the Mawpit (task OM4), from data/factions/ogor-mawtribes.json:
 *
 * - Eat 'Em Alive (9f51-0b9d-387e-f209), End of Any Turn: a friendly OGOR unit that used a Fight
 *   ability targeting a unit (not faction terrain or a manifestation) this turn may inflict D3
 *   mortal damage on an enemy unit in combat with it (each enemy once per turn), then picks 1 of 6
 *   meals for the rest of the battle (a new one replaces the old one).
 * - Bull Charge (af33-ad3b-ecfd-28aa), Once Per Turn (Army), Any Charge Phase: a unit that charged
 *   rolls a dice per model within 3" of an enemy unit in combat with it (+1 for GUTBUSTERS), 1
 *   mortal damage on each 3+, then piles in. The opponent's 3" move is not offered: the target
 *   stays where it is, which the designer's note allows (I301).
 * - Jaws of the Beast (f64a-7291-75dd-646d), Once Per Battle (Army), Deployment Phase: a BEASTCLAW
 *   HERO leading a regiment and a non-HERO unit of that regiment go into reserve tracking the prey.
 * - Closing the Jaws (9488-ba78-79fe-da9a), Your Movement Phase: the Hero is set up wholly within
 *   9" of a battlefield edge, more than 9" from all enemy units, then the other unit also wholly
 *   within 9" of the Hero (I302).
 * - Mawpit: Hungry Sinkhole (4afc-abf2-4777-fa14), Feed the Maw (0856-aeb1-2830-2553) and Step
 *   Away from the Maw (35cf-4d00-b749-7096). A Head Butcher is kept off the battlefield, in
 *   reserve, while it is on the Mawpit (I304, I305).
 *
 * Task OM5 adds the battle formations (Feast of Bloodshed, Smash and Grab, Prowling Predators,
 * Grub's Up, Mateys!) and the twelve enhancements: heroic traits, artefacts of power and
 * monstrous traits.
 *
 * The faction is a core `EngineExtension` (pack id `ogor-mawtribes`). Readings are I300 to I306
 * (OM4) and I307 onward (OM5) in docs/RULES-DECISIONS.md.
 */
import {
  abilitiesOf,
  addEffect,
  controlOf,
  effectsOnUnit,
  registerAbility,
} from '../../engine/abilities/effects.js';
import { battleDamaged } from '../../engine/abilities/sylvaneth.js';
import { useCommandOn } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal, rollD3, rollD6 } from '../../engine/ctx.js';
import { destroyUnit, healUnit, inflictMortalDamage, slayOneModel } from '../../engine/damage.js';
import {
  pushPackChoice,
  registerExtension,
  registerNpcHook,
  type EngineExtension,
  type NpcHook,
} from '../../engine/extensions.js';
import { commandBlocker } from '../../engine/eligibility.js';
import { registerModelWeapons } from '../../engine/modelWeapons.js';
import { edgeStrips, PILE_IN_DISTANCE } from '../../engine/movement.js';
import { terrainFeatures, type OvergrowthFeature } from '../../engine/overgrowth.js';
import {
  COMBAT_RANGE,
  currentPlacement,
  enemiesInCombat,
  hasKeyword,
  inCombat,
  modelsWithinRangeOf,
  opponent,
  profileOf,
  shiftPlacement,
  unitCentre,
  unitDistance,
  unitFootprints,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import { EMERGE_GAP } from '../../engine/relocate.js';
import { registerReserveDeploy, undeployed } from '../../engine/reserve.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { footprintDistanceToPolygon, footprintInsidePolygon } from '../../geom/index.js';
import { clampFury } from '../core/fury.js';
import { unitWhollyOutsideFriendlyTerritory } from '../core/tactics/shared.js';
import type { Modifier } from '../core/modifiers.js';
import type {
  Action,
  Decision,
  Engine,
  GameState,
  Placement,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import type { Weapon } from '../../data/profile.js';

export const OGOR_PACK_ID = 'ogor-mawtribes';
export const OGOR_FACTION = 'ogor-mawtribes';
export const EAT_EM_ALIVE_ID = '9f51-0b9d-387e-f209';
export const BULL_CHARGE_ID = 'af33-ad3b-ecfd-28aa';
export const JAWS_OF_THE_BEAST_ID = 'f64a-7291-75dd-646d';
export const CLOSING_THE_JAWS_ID = '9488-ba78-79fe-da9a';
export const HUNGRY_SINKHOLE_ID = '4afc-abf2-4777-fa14';
export const FEED_THE_MAW_ID = '0856-aeb1-2830-2553';
export const STEP_AWAY_ID = '35cf-4d00-b749-7096';
// OM5: battle formations.
export const FEAST_OF_BLOODSHED_ID = '3c5d-5de4-0320-8913';
export const SMASH_AND_GRAB_ID = 'c4de-f11d-f9ab-0f61';
export const PROWLING_PREDATORS_ID = 'd82f-10d6-702a-eadc';
export const GRUBS_UP_ID = 'eb4f-7ba2-6a2d-988d';
// OM5: heroic traits.
export const LEAVE_NOT_A_MORSEL_ID = 'aeac-1f3f-e463-c025';
export const DREADED_FAR_AND_WIDE_ID = 'ebcf-81b7-f136-b6db';
export const THE_CRUSHERGUTS_ID = '21b3-86a4-4748-bcd5';
export const A_CHOICE_CUT_ID = '7aab-3be9-e869-af49';
// OM5: artefacts of power.
export const RUSTY_GRATER_ID = 'd002-15f5-a3e3-2289';
export const KEY_TO_THE_LARDER_ID = '0b6b-1c8b-3b3b-dc36';
export const TROPHY_RACK_ID = 'f96f-c778-c701-56eb';
export const CARVALOX_HIDE_ID = '0137-ba57-4ee0-7ae0';
// OM5: monstrous traits.
export const MANTLE_OF_ENTRAILS_ID = '935a-8605-77e6-9a0f';
export const EXTREMELY_OBSTINATE_ID = '5722-6058-41d1-56e4';
export const HORN_TOSS_ID = 'a94b-92dc-954f-df41';
export const GRUMPY_ALPHA_ID = '0fd4-da4f-3493-2dc8';
// OM6: the warscrolls of the built-in list.
export const REDD_BATTLE_DAMAGED_ID = '2dc6-a7fb-47ce-0ae7';
export const SON_OF_THE_HUNGERING_ONE_ID = '8cd5-b947-674b-cb98';
export const FROM_THE_DEPTHS_ID = '16c4-b037-5dfa-bfd1';
export const THE_MAW_OPENS_ID = 'fe8a-8a18-cf2a-b806';
export const WALL_OF_MEAT_ID = '307f-20ab-84cb-abb5';
export const TROGLODYTIC_LURKERS_ID = '71b8-0bc3-1a5b-3b2f';
export const FRENZIED_HUNTERS_ID = '0502-a40a-ffe2-a55c';
export const HUSKARD_BATTLE_DAMAGED_ID = '94ff-35a9-27d3-a266';
export const EVERWINTERS_IRE_ID = '6fd0-a3a9-ef60-38d8';
export const COOL_TEMPERS_ID = '4e74-8448-fee5-141f';
export const THROUGH_THE_FROSTS_ID = 'd498-c36b-110c-d63b';
export const FEROCIOUS_SABREFANGS_ID = '96a7-2a08-f153-ec25';

/** The meals of Eat 'Em Alive, each an effect `${EAT_EM_ALIVE_ID}:<meal>` on the unit. */
export const MEALS = [
  { id: 'raw', name: 'Raw and Bloody Flesh', text: '-1 Rend for attacks that target it' },
  { id: 'giblets', name: 'Exotic Giblets', text: '-1 to ward rolls against its combat attacks' },
  { id: 'brains', name: 'Steaming Brains', text: '+2 Control' },
  { id: 'bones', name: 'Crunchy Bones', text: 'melee weapons have Crit (2 Hits)' },
  { id: 'innards', name: 'Slick Innards', text: 'can charge after a run' },
  { id: 'meat', name: 'Mystery Meat', text: '-1 power level for enemies in combat with it' },
] as const;
export type MealId = (typeof MEALS)[number]['id'];
export const mealEffectId = (meal: MealId): string => `${EAT_EM_ALIVE_ID}:${meal}`;

const OGOR = 'OGOR';
const MAWTRIBES = 'OGOR MAWTRIBES';
const BULL_RANGE = 3;
const BULL_TARGET = 3;
const JAWS_RANGE = 9;
const SINKHOLE_RANGE = 12;
const SINKHOLE_REACH = 3;
const MAW_RANGE = 3;
/** The NPC steps its Head Butcher off a Mawpit that has taken this much damage. */
const NPC_STEP_AWAY_DAMAGE = 6;

const EAT_UNIT_KEY = 'ogorEatUnit';
const EAT_TARGET_KEY = 'ogorEatTarget';
const EAT_MEAL_KEY = 'ogorEatMeal';
const CLOSE_KEY = 'ogorClosingTheJaws';
const SINK_KEY = 'ogorHungrySinkhole';

/** The army's pack state (plain JSON). */
interface OgorState {
  /** Units that used a Fight ability targeting a unit this turn (Eat 'Em Alive). */
  fed?: string[];
  /** Units that used Eat 'Em Alive this turn. */
  eaten?: string[];
  /** Enemy units picked as Eat 'Em Alive targets this turn. */
  eatenTargets?: string[];
  /** Once-per-battle abilities used. */
  once?: string[];
  /** Jaws of the Beast: the Hero, then the other unit tracking the prey. */
  tracking?: string[];
  /** Terrain features picked as a sinkhole this battle (other than the Mawpit). */
  sinkholes?: string[];
  /** The Head Butcher on the Mawpit, and the turn it was placed (`round:player`). */
  headButcher?: string;
  headButcherTurn?: string;
  /** The Head Butcher being set up again after the Mawpit was demolished. */
  leaving?: string;
  /** Units that have used Eat 'Em Alive this battle (Grub's Up, Mateys!). */
  ateEver?: string[];
  /** Units that used the Power Through command this turn (Feast of Bloodshed). */
  poweredThrough?: string[];
  /** The unmodified charge roll of each unit that rolled one this turn (Smash and Grab). */
  chargeRolls?: { [unit: string]: number };
  /** Grumpy Alpha: the Ogor Monster making its move. */
  alpha?: string;
}

const stateOf = (s: GameState, player: PlayerId): OgorState => {
  const p = s.players[player];
  p.ext ??= {};
  return (p.ext[OGOR_PACK_ID] ??= {}) as OgorState;
};

const readState = (s: GameState, player: PlayerId): OgorState =>
  (s.players[player].ext?.[OGOR_PACK_ID] ?? {}) as OgorState;

const isOgorArmy = (scenario: Scenario, player: PlayerId): boolean =>
  scenario.armies[player].faction === OGOR_FACTION;

const armyUsed = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(id);

function markArmyUsed(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
}

const turnKey = (s: GameState): string => `${s.round}:${s.active}`;

/** Every unit of `player`, wherever it is (`unitsOf` gives those on the battlefield). */
const armyOf = (state: GameState, player: PlayerId): UnitState[] =>
  state.unitOrder.map((id) => state.units[id]!).filter((u) => u.owner === player);

const typeOf = (scenario: Scenario, unit: UnitState): string => profileOf(scenario, unit).name;

const note = (ctx: Ctx, text: string): void => {
  ctx.events.push({ t: 'note', text });
};

/** The player's Mawpit (on the battlefield or not), if the army has one. */
export function mawpitOf(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  return armyOf(state, player).find(
    (u) => profileOf(scenario, u).isFactionTerrain && typeOf(scenario, u) === 'Mawpit',
  );
}

const usedThisPhase = (unit: UnitState, id: string): boolean =>
  (unit.abilitiesUsed ?? []).includes(id);

function markUsed(unit: UnitState, id: string): void {
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), id];
}

/** Your own main decision in `phase`, with nothing else waiting. */
const ownMain = (state: GameState, unit: UnitState, decision: Decision, phase: string): boolean =>
  decision.kind === 'main' &&
  decision.phase === phase &&
  state.active === unit.owner &&
  state.stack.length === 0;

// ─── Eat 'Em Alive ────────────────────────────────────────────────────────────────

registerAbility({
  id: EAT_EM_ALIVE_ID,
  name: "Eat 'Em Alive",
  kind: 'activated',
  bsdata: true,
  // Every Ogor Mawtribes army has this battle trait: it carries the Hinterland Hunters formation's
  // Prowling Predators (OM5), which the formation check limits to that formation.
  battleTraitModifiers: (sit, scenario, state) => prowlingPredators(sit.target, scenario, state),
});

const mealOf = (state: GameState, unit: UnitState): MealId | undefined => {
  const eff = effectsOnUnit(state, unit.id).find((e) => e.id.startsWith(`${EAT_EM_ALIVE_ID}:`));
  return eff ? (eff.id.slice(EAT_EM_ALIVE_ID.length + 1) as MealId) : undefined;
};

/** Notes the OGOR units of `player` that fought a unit (not terrain or a manifestation). */
function noteFed(ctx: Ctx, player: PlayerId): void {
  const ids = new Set<string>();
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'fight') continue;
    const attacker = ctx.s.units[ev.attacker];
    const target = ctx.s.units[ev.target];
    if (!attacker || !target || attacker.owner !== player) continue;
    if (!hasKeyword(ctx.scenario, attacker, OGOR)) continue;
    if (target.isManifestation || profileOf(ctx.scenario, target).isFactionTerrain) continue;
    ids.add(attacker.id);
  }
  if (ids.size === 0) return;
  const st = stateOf(ctx.s, player);
  const fed = st.fed ?? [];
  const added = [...ids].filter((id) => !fed.includes(id));
  if (added.length > 0) st.fed = [...fed, ...added];
}

/** The units that may use Eat 'Em Alive now. */
export function eatEmAliveUnits(state: GameState, player: PlayerId): UnitState[] {
  const st = readState(state, player);
  return (st.fed ?? [])
    .filter((id) => !(st.eaten ?? []).includes(id))
    .map((id) => state.units[id]!)
    .filter((u) => u?.status === 'battlefield');
}

function askEatUnit(ctx: Ctx, player: PlayerId): void {
  const units = eatEmAliveUnits(ctx.s, player);
  if (units.length === 0) return;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: EAT_UNIT_KEY,
    title: "Eat 'Em Alive",
    prompt:
      'Pick a unit that fought this turn: it can inflict D3 mortal damage on an enemy unit in combat with it, then eats a meal for the rest of the battle.',
    options: units.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [units[0]!.id],
  });
}

function eatTargets(ctx: Ctx, player: PlayerId, unit: UnitState): UnitState[] {
  const taken = readState(ctx.s, player).eatenTargets ?? [];
  return enemiesInCombat(ctx.scenario, ctx.s, unit).filter((e) => !taken.includes(e.id));
}

function answerEatUnit(ctx: Ctx, player: PlayerId, ids: readonly string[]): void {
  const unit = ctx.s.units[ids[0] ?? ''];
  if (!unit) return;
  if (!eatEmAliveUnits(ctx.s, player).some((u) => u.id === unit.id)) {
    illegal("That unit cannot use Eat 'Em Alive now.");
  }
  const st = stateOf(ctx.s, player);
  st.eaten = [...(st.eaten ?? []), unit.id];
  if (!(st.ateEver ?? []).includes(unit.id)) st.ateEver = [...(st.ateEver ?? []), unit.id];
  const targets = eatTargets(ctx, player, unit);
  if (targets.length === 0) {
    askMeal(ctx, player, unit);
    return;
  }
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: EAT_TARGET_KEY,
    title: "Eat 'Em Alive",
    prompt: `Pick an enemy unit in combat with ${unit.name} to suffer D3 mortal damage, or none.`,
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [targets[0]!.id],
    data: { unit: unit.id },
  });
}

function answerEatTarget(
  ctx: Ctx,
  player: PlayerId,
  unitId: string,
  ids: readonly string[],
  depths = false,
): void {
  const unit = ctx.s.units[unitId];
  if (!unit) return;
  const target = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (target) {
    if (!eatTargets(ctx, player, unit).some((u) => u.id === target.id)) {
      illegal(`${target.name} cannot be eaten now.`);
    }
    const st = stateOf(ctx.s, player);
    st.eatenTargets = [...(st.eatenTargets ?? []), target.id];
    const roll = rollD3(ctx, player, `Eat 'Em Alive on ${target.name}`);
    inflictMortalDamage(ctx, target, roll, "Eat 'Em Alive");
  }
  if (unit.status === 'battlefield') askMeal(ctx, player, unit, depths);
}

/**
 * `depths`: the unit eats in the hero phase through From the Depths of the Cauldron, so no
 * end-of-turn Eat 'Em Alive is asked after its meal.
 */
function askMeal(ctx: Ctx, player: PlayerId, unit: UnitState, depths = false): void {
  const current = mealOf(ctx.s, unit);
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: EAT_MEAL_KEY,
    title: "Eat 'Em Alive",
    prompt: current
      ? `Pick a meal for ${unit.name} for the rest of the battle (it replaces ${MEALS.find((m) => m.id === current)!.name}).`
      : `Pick a meal for ${unit.name} for the rest of the battle.`,
    options: MEALS.map((m) => ({ id: m.id, label: m.name, detail: m.text })),
    min: 1,
    max: 1,
    defaults: [current ?? 'bones'],
    data: depths ? { unit: unit.id, depths: true } : { unit: unit.id },
  });
}

/** Gives `unit` the meal (replacing its old one) for the rest of the battle. */
export function eatMeal(ctx: Ctx, unit: UnitState, meal: MealId): void {
  const def = MEALS.find((m) => m.id === meal);
  if (!def) illegal("That is not a meal of Eat 'Em Alive.");
  ctx.s.effects = (ctx.s.effects ?? []).filter(
    (e) => !(e.targetUnit === unit.id && e.id.startsWith(`${EAT_EM_ALIVE_ID}:`)),
  );
  // Steaming Brains adds 2 to the Control characteristic the unit has when it eats (I300).
  const control = meal === 'brains' ? controlOf(ctx.scenario, ctx.s, unit) + 2 : undefined;
  addEffect(ctx.s, {
    id: mealEffectId(meal),
    name: def.name,
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'battle',
    ...(control !== undefined ? { data: { control } } : {}),
  });
  note(ctx, `Eat 'Em Alive: ${unit.name} eats ${def.name} (${def.text}).`);
}

function answerMeal(
  ctx: Ctx,
  player: PlayerId,
  unitId: string,
  ids: readonly string[],
  depths = false,
): void {
  const unit = ctx.s.units[unitId];
  if (unit && ids[0]) eatMeal(ctx, unit, ids[0] as MealId);
  if (!depths) askEatUnit(ctx, player);
}

registerAbility({
  id: mealEffectId('raw'),
  name: 'Raw and Bloody Flesh',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.target.id === eff.targetUnit
      ? [{ stat: 'rend', value: -1, source: 'Raw and Bloody Flesh' }]
      : [],
});

registerAbility({
  id: mealEffectId('giblets'),
  name: 'Exotic Giblets',
  kind: 'passive',
  effectGrants: (eff, unit, scenario) => {
    if (unit.id !== eff.targetUnit) return {};
    const penalty: Record<string, number> = {};
    for (const w of profileOf(scenario, unit).weapons) {
      if (w.kind === 'melee' && !w.abilities.some((a) => a.t === 'companion')) {
        penalty[w.name.trim()] = 1;
      }
    }
    return { weaponWardPenalty: penalty };
  },
});

registerAbility({
  id: mealEffectId('brains'),
  name: 'Steaming Brains',
  kind: 'passive',
  effectControl: (eff, unit) =>
    unit.id === eff.targetUnit && typeof eff.data?.control === 'number'
      ? eff.data.control
      : undefined,
});

registerAbility({
  id: mealEffectId('bones'),
  name: 'Crunchy Bones',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon): Weapon => {
    if (unit.id !== eff.targetUnit || weapon.kind !== 'melee') return weapon;
    if (weapon.abilities.some((a) => a.t === 'crit2Hits')) {
      return {
        ...weapon,
        abilities: [
          ...weapon.abilities.filter((a) => a.t !== 'crit2Hits' && a.t !== 'critMortal'),
          { t: 'critMortal' },
        ],
        abilityText: [
          ...weapon.abilityText.filter((t) => t !== 'Crit (2 Hits)' && t !== 'Crit (Mortal)'),
          'Crit (Mortal)',
        ],
      };
    }
    // A weapon with another Crit ability keeps it too; the better one is used (I300).
    return {
      ...weapon,
      abilities: [...weapon.abilities, { t: 'crit2Hits' }],
      abilityText: [...weapon.abilityText, 'Crit (2 Hits)'],
    };
  },
});

registerAbility({
  id: mealEffectId('innards'),
  name: 'Slick Innards',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { runAndCharge: true } : {}),
});

registerAbility({ id: mealEffectId('meat'), name: 'Mystery Meat', kind: 'passive' });

/**
 * Mystery Meat: the opponent's units in combat with a unit of `player` that ate it have 1 less
 * power level. Kept up to date after every action (`powerLevelAuraPenalty`).
 */
function updateMysteryMeat(ctx: Ctx, player: PlayerId): void {
  const eaters = (ctx.s.effects ?? [])
    .filter((e) => e.id === mealEffectId('meat') && e.owner === player)
    .map((e) => ctx.s.units[e.targetUnit])
    .filter((u): u is UnitState => u?.status === 'battlefield');
  for (const enemy of armyOf(ctx.s, opponent(player))) {
    const near =
      enemy.status === 'battlefield' &&
      eaters.some((u) => enemiesInCombat(ctx.scenario, ctx.s, u).some((e) => e.id === enemy.id));
    if (near && enemy.powerLevelAuraPenalty !== 1) enemy.powerLevelAuraPenalty = 1;
    else if (!near && enemy.powerLevelAuraPenalty !== undefined) delete enemy.powerLevelAuraPenalty;
  }
}

// ─── Bull Charge ──────────────────────────────────────────────────────────────────

registerAbility({ id: BULL_CHARGE_ID, name: 'Bull Charge', kind: 'activated', bsdata: true });

/** Whether `unit` used one of its RAMPAGE abilities (warscroll or monstrous trait) this turn. */
function usedRampage(scenario: Scenario, unit: UnitState): boolean {
  const used = unit.abilitiesUsed ?? [];
  if (used.includes(HORN_TOSS_ID) || used.includes(GRUMPY_ALPHA_ID)) return true;
  return profileOf(scenario, unit).abilities.some(
    (a) => (a.keywords ?? []).includes('RAMPAGE') && used.includes(a.id),
  );
}

/** Bull Charge's targets for `unit`: enemy units in combat with it, or none when it cannot. */
export function bullChargeTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (
    state.phase !== 'charge' ||
    unit.status !== 'battlefield' ||
    !unit.charged ||
    !hasKeyword(scenario, unit, MAWTRIBES) ||
    armyUsed(state, unit.owner, BULL_CHARGE_ID) ||
    usedRampage(scenario, unit)
  ) {
    return [];
  }
  return enemiesInCombat(scenario, state, unit);
}

function bullChargeOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'charge')) return [];
  const targets = bullChargeTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: BULL_CHARGE_ID,
          name: 'Bull Charge',
          kind: 'activated',
          targets: targets.map((u) => u.id),
        },
      ];
}

/** "Any Charge Phase": in the opponent's charge phase, for a unit that charged in it. */
function bullChargeReactions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (state.phase !== 'charge' || state.active === player) return [];
  return unitsOf(state, player).flatMap((u) => {
    const targets = bullChargeTargets(scenario, state, u);
    return targets.length === 0
      ? []
      : [
          {
            ability: 'pack' as const,
            abilityId: BULL_CHARGE_ID,
            name: 'Bull Charge',
            unit: u.id,
            cost: 0,
            targets: targets.map((t) => t.id),
          },
        ];
  });
}

function useBullCharge(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (!unit) illegal('Bull Charge cannot be used now.');
  const target = bullChargeTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId);
  if (!target) illegal('Pick an enemy unit in combat with the unit that charged.');
  markArmyUsed(ctx.s, unit.owner, BULL_CHARGE_ID);
  // The opponent's move of up to 3" is not offered: the target stays where it is (I301).
  note(ctx, `Bull Charge: ${unit.name} slams into ${target.name}, which holds its ground.`);
  const models = modelsWithinRangeOf(ctx.scenario, unit, target, BULL_RANGE).length;
  const bonus = hasKeyword(ctx.scenario, unit, 'GUTBUSTERS') ? 1 : 0;
  const dice = d6s(ctx, models);
  if (dice.length > 0) {
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Bull Charge', dice });
  }
  const mortal = dice.filter((d) => d + bonus >= BULL_TARGET).length;
  if (mortal > 0) inflictMortalDamage(ctx, target, mortal, 'Bull Charge');
  if (unit.status === 'battlefield') {
    ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'pileIn',
      allowance: PILE_IN_DISTANCE,
      dice: [],
    });
  }
}

// ─── Jaws of the Beast and Closing the Jaws ─────────────────────────────────────────

registerAbility({
  id: JAWS_OF_THE_BEAST_ID,
  name: 'Jaws of the Beast',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: CLOSING_THE_JAWS_ID,
  name: 'Closing the Jaws',
  kind: 'activated',
  bsdata: true,
});

const regimentOf = (scenario: Scenario, unit: UnitState): number | undefined =>
  scenario.armies[unit.owner].units[unit.armyIndex]?.regiment;

/** The Hero leading `unit`'s regiment: its first HERO unit in list order. */
function regimentLeader(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState | undefined {
  const reg = regimentOf(scenario, unit);
  if (reg === undefined) return undefined;
  return armyOf(state, unit.owner)
    .filter(
      (u) =>
        regimentOf(scenario, u) === reg &&
        hasKeyword(scenario, u, 'HERO') &&
        !profileOf(scenario, u).isFactionTerrain,
    )
    .sort((a, b) => a.armyIndex - b.armyIndex)[0];
}

const beastclawHero = (scenario: Scenario, u: UnitState): boolean =>
  hasKeyword(scenario, u, 'BEASTCLAW') && hasKeyword(scenario, u, 'HERO');

/**
 * The unit that goes into reserve with `unit` (whose deployment comes up now) for Jaws of the
 * Beast, or undefined: the first undeployed non-HERO unit of its regiment when `unit` is the
 * BEASTCLAW HERO leading it, or that Hero when `unit` is a non-HERO unit of its regiment (I302).
 */
export function jawsPartner(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState | undefined {
  if (!isOgorArmy(scenario, unit.owner)) return undefined;
  if ((readState(state, unit.owner).once ?? []).includes(JAWS_OF_THE_BEAST_ID)) return undefined;
  if (profileOf(scenario, unit).isFactionTerrain) return undefined;
  const leader = regimentLeader(scenario, state, unit);
  if (!leader || !beastclawHero(scenario, leader)) return undefined;
  const waiting = undeployed(state, unit);
  if (leader.id === unit.id) {
    return waiting.find(
      (u) =>
        regimentOf(scenario, u) === regimentOf(scenario, unit) &&
        !hasKeyword(scenario, u, 'HERO') &&
        !profileOf(scenario, u).isFactionTerrain,
    );
  }
  if (hasKeyword(scenario, unit, 'HERO')) return undefined;
  return waiting.some((u) => u.id === leader.id) ? leader : undefined;
}

registerReserveDeploy(JAWS_OF_THE_BEAST_ID, {
  label: 'Jaws of the Beast: set up in reserve tracking the prey',
  note: '{unit} are set up in reserve tracking the prey (Jaws of the Beast).',
  needsPartners: true,
  offeredTo: (scenario, state, unit) => jawsPartner(scenario, state, unit) !== undefined,
  partners: (scenario, state, unit) => {
    const p = jawsPartner(scenario, state, unit);
    return p ? [p] : [];
  },
  after: (ctx, unit, partners) => {
    const st = stateOf(ctx.s, unit.owner);
    st.once = [...(st.once ?? []), JAWS_OF_THE_BEAST_ID];
    const both = [unit, ...partners];
    const hero = both.find((u) => hasKeyword(ctx.scenario, u, 'HERO')) ?? unit;
    st.tracking = [hero.id, ...both.filter((u) => u.id !== hero.id).map((u) => u.id)];
  },
});

/** The Hero tracking the prey, while it is still in reserve. */
export function trackingHero(state: GameState, player: PlayerId): UnitState | undefined {
  const id = readState(state, player).tracking?.[0];
  const hero = id ? state.units[id] : undefined;
  return hero?.status === 'reserve' ? hero : undefined;
}

function askClosingTheJaws(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'movement' || ctx.s.active !== player) return;
  const hero = trackingHero(ctx.s, player);
  if (!hero) return;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: CLOSE_KEY,
    title: 'Closing the Jaws',
    prompt: `Set up ${hero.name} and the unit tracking the prey with it now?`,
    options: [
      { id: 'yes', label: 'Close the jaws' },
      { id: 'no', label: 'Keep tracking' },
    ],
    min: 1,
    max: 1,
    defaults: [ctx.s.round >= 2 ? 'yes' : 'no'],
    data: { unit: hero.id },
  });
}

/** Closing the Jaws: the Hero is set up first (the top frame), then the other unit. */
export function closeTheJaws(ctx: Ctx, player: PlayerId): void {
  const hero = trackingHero(ctx.s, player);
  if (!hero) illegal('No Beastclaw Hero is tracking the prey.');
  const other = readState(ctx.s, player)
    .tracking?.slice(1)
    .map((id) => ctx.s.units[id]!)
    .find((u) => u?.status === 'reserve');
  if (other) {
    ctx.s.stack.push({
      t: 'place',
      unit: other.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: EMERGE_GAP,
      relocate: { kind: 'jaws', target: hero.id, reach: JAWS_RANGE },
    });
  }
  ctx.s.stack.push({
    t: 'place',
    unit: hero.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: EMERGE_GAP,
    relocate: { kind: 'edge', reach: JAWS_RANGE },
  });
}

// ─── The Mawpit ───────────────────────────────────────────────────────────────────

registerAbility({
  id: HUNGRY_SINKHOLE_ID,
  name: 'Hungry Sinkhole',
  kind: 'activated',
  bsdata: true,
});
registerAbility({ id: FEED_THE_MAW_ID, name: 'Feed the Maw', kind: 'activated', bsdata: true });
registerAbility({
  id: STEP_AWAY_ID,
  name: 'Step Away from the Maw',
  kind: 'activated',
  bsdata: true,
});

/** The Head Butcher on the player's Mawpit, while it is there. */
export function headButcherOf(state: GameState, player: PlayerId): UnitState | undefined {
  const st = readState(state, player);
  const unit = st.headButcher ? state.units[st.headButcher] : undefined;
  return unit?.status === 'reserve' ? unit : undefined;
}

/** True when `unit` is within `range` of the terrain feature (polygon or faction terrain). */
function nearFeature(
  scenario: Scenario,
  unit: UnitState,
  feature: OvergrowthFeature,
  range: number,
): boolean {
  if (feature.unit) {
    return feature.unit.id !== unit.id && unitsWithin(scenario, unit, feature.unit, range);
  }
  const poly = feature.polygon;
  return (
    !!poly &&
    unitFootprints(scenario, unit).some((fp) => footprintDistanceToPolygon(fp, poly) <= range)
  );
}

/** How far another terrain feature may be from the Mawpit to become a sinkhole this round. */
export function sinkholeRange(state: GameState, player: PlayerId): number {
  const per = headButcherOf(state, player) ? 6 : 3;
  return SINKHOLE_RANGE + Math.max(0, state.round - 1) * per;
}

/** Terrain features the Mawpit may pick as a second sinkhole now. */
export function sinkholeCandidates(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  maw: UnitState,
): OvergrowthFeature[] {
  const picked = readState(state, player).sinkholes ?? [];
  const range = sinkholeRange(state, player);
  return terrainFeatures(scenario, state).filter(
    (f) => f.id !== maw.id && !picked.includes(f.id) && nearFeature(scenario, maw, f, range),
  );
}

/** The enemy units within 3" of the Mawpit or of `extra` (not faction terrain). */
export function sinkholeTargets(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  maw: UnitState,
  extra: OvergrowthFeature | undefined,
): UnitState[] {
  const self: OvergrowthFeature = { id: maw.id, name: maw.name, unit: maw };
  return unitsOf(state, opponent(player)).filter(
    (e) =>
      e.status === 'battlefield' &&
      !profileOf(scenario, e).isFactionTerrain &&
      (nearFeature(scenario, e, self, SINKHOLE_REACH) ||
        (extra !== undefined && nearFeature(scenario, e, extra, SINKHOLE_REACH))),
  );
}

function askSinkhole(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const maw = mawpitOf(scenario, s, player);
  if (!maw || maw.status !== 'battlefield' || armyUsed(s, player, HUNGRY_SINKHOLE_ID)) return;
  const candidates = sinkholeCandidates(scenario, s, player, maw);
  if (candidates.length === 0) {
    resolveSinkhole(ctx, player, undefined);
    return;
  }
  const base = sinkholeTargets(scenario, s, player, maw, undefined).length;
  let best: OvergrowthFeature | undefined;
  let bestCount = base;
  for (const f of candidates) {
    const n = sinkholeTargets(scenario, s, player, maw, f).length;
    if (n > bestCount) {
      best = f;
      bestCount = n;
    }
  }
  if (bestCount === 0) return;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: SINK_KEY,
    title: 'Hungry Sinkhole',
    prompt: `Pick another terrain feature within ${sinkholeRange(s, player)}" of the Mawpit to be a sinkhole this turn, or none to use the Mawpit alone. Each enemy unit within 3" of a sinkhole suffers D3 mortal damage on a 2+.`,
    options: candidates.map((f) => ({ id: f.id, label: f.name })),
    min: 0,
    max: 1,
    defaults: best ? [best.id] : [],
  });
}

/** Hungry Sinkhole: D3 for each enemy unit within 3" of the sinkhole(s); 2+ is that much mortal damage. */
export function resolveSinkhole(ctx: Ctx, player: PlayerId, featureId: string | undefined): void {
  const { scenario, s } = ctx;
  const maw = mawpitOf(scenario, s, player);
  if (!maw || maw.status !== 'battlefield' || armyUsed(s, player, HUNGRY_SINKHOLE_ID)) return;
  let extra: OvergrowthFeature | undefined;
  if (featureId) {
    extra = sinkholeCandidates(scenario, s, player, maw).find((f) => f.id === featureId);
    if (!extra) illegal('That terrain feature cannot be a sinkhole now.');
  }
  const targets = sinkholeTargets(scenario, s, player, maw, extra);
  if (targets.length === 0 && !extra) return;
  markArmyUsed(s, player, HUNGRY_SINKHOLE_ID);
  if (extra) {
    const st = stateOf(s, player);
    st.sinkholes = [...(st.sinkholes ?? []), extra.id];
  }
  note(
    ctx,
    extra
      ? `Hungry Sinkhole: the Mawpit and ${extra.name} are sinkholes this turn.`
      : 'Hungry Sinkhole: the Mawpit is a sinkhole this turn.',
  );
  for (const t of targets) {
    if (t.status !== 'battlefield') continue;
    const roll = rollD3(ctx, player, `Hungry Sinkhole on ${t.name}`);
    if (roll >= 2) inflictMortalDamage(ctx, t, roll, 'Hungry Sinkhole');
  }
}

/** Feed the Maw's targets: friendly Butchers within 3" of the Mawpit and not in combat (I304). */
export function feedTheMawTargets(
  scenario: Scenario,
  state: GameState,
  maw: UnitState,
): UnitState[] {
  if (maw.status !== 'battlefield' || readState(state, maw.owner).headButcher) return [];
  return unitsOf(state, maw.owner).filter(
    (u) =>
      u.status === 'battlefield' &&
      typeOf(scenario, u) === 'Butcher' &&
      unitsWithin(scenario, u, maw, MAW_RANGE) &&
      !inCombat(scenario, state, u),
  );
}

function feedOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (typeOf(scenario, unit) !== 'Mawpit' || !profileOf(scenario, unit).isFactionTerrain) return [];
  if (!ownMain(state, unit, decision, 'hero') || usedThisPhase(unit, FEED_THE_MAW_ID)) return [];
  const targets = feedTheMawTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: FEED_THE_MAW_ID,
          name: 'Feed the Maw',
          kind: 'activated',
          targets: targets.map((u) => u.id),
        },
      ];
}

/** Feed the Maw: the Butcher goes onto the Mawpit, off the battlefield, as its Head Butcher. */
function useFeed(ctx: Ctx, mawId: string, targetId: string | undefined): void {
  const maw = ctx.s.units[mawId];
  if (!maw) illegal('Feed the Maw cannot be used now.');
  const butcher = feedTheMawTargets(ctx.scenario, ctx.s, maw).find((u) => u.id === targetId);
  if (!butcher) illegal('Pick a friendly Butcher within 3" of the Mawpit and not in combat.');
  markUsed(maw, FEED_THE_MAW_ID);
  butcher.status = 'reserve';
  delete butcher.inAmbush;
  const st = stateOf(ctx.s, maw.owner);
  st.headButcher = butcher.id;
  st.headButcherTurn = turnKey(ctx.s);
  delete st.leaving;
  note(ctx, `Feed the Maw: ${butcher.name} is placed on the Mawpit as its Head Butcher.`);
}

function stepAwayOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (typeOf(scenario, unit) !== 'Mawpit' || !profileOf(scenario, unit).isFactionTerrain) return [];
  if (!ownMain(state, unit, decision, 'movement') || usedThisPhase(unit, STEP_AWAY_ID)) return [];
  const st = readState(state, unit.owner);
  if (!headButcherOf(state, unit.owner) || st.leaving || st.headButcherTurn === turnKey(state)) {
    return [];
  }
  return [
    {
      t: 'ability',
      abilityId: STEP_AWAY_ID,
      name: 'Step Away from the Maw',
      kind: 'activated',
      targets: [],
    },
  ];
}

const mawFrame = (butcher: UnitState, maw: UnitState) => ({
  t: 'place' as const,
  unit: butcher.id,
  reason: 'relocate' as const,
  allowance: 0,
  dice: [],
  minEnemyGap: COMBAT_RANGE,
  relocate: { kind: 'maw' as const, target: maw.id, reach: MAW_RANGE },
});

function useStepAway(ctx: Ctx, mawId: string): void {
  const maw = ctx.s.units[mawId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (!maw || stepAwayOption(ctx.scenario, ctx.s, maw, decision).length === 0) {
    illegal('Step Away from the Maw cannot be used now.');
  }
  markUsed(maw, STEP_AWAY_ID);
  const butcher = headButcherOf(ctx.s, maw.owner)!;
  ctx.s.stack.push(mawFrame(butcher, maw));
}

/**
 * The Mawpit was demolished with a Head Butcher on it: D3 mortal damage on the Butcher, then it
 * is set up wholly within 3" of where the Mawpit stood and not in combat, or slain (I305).
 */
function demolishWithButcher(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const st = readState(s, player);
  if (!st.headButcher || st.leaving) return;
  const maw = mawpitOf(scenario, s, player);
  const butcher = headButcherOf(s, player);
  if (!maw || maw.status === 'battlefield') return;
  const state = stateOf(s, player);
  if (!butcher) {
    delete state.headButcher;
    delete state.headButcherTurn;
    return;
  }
  state.leaving = butcher.id;
  const roll = rollD3(ctx, player, `Feed the Maw: ${butcher.name} falls from the Mawpit`);
  // Damage is only allocated to a unit on the battlefield: the Butcher counts as there for it.
  butcher.status = 'battlefield';
  inflictMortalDamage(ctx, butcher, roll, 'Feed the Maw', { immediate: true });
  if (butcher.status !== 'battlefield') {
    delete state.headButcher;
    delete state.headButcherTurn;
    delete state.leaving;
    return;
  }
  butcher.status = 'reserve';
  s.stack.push(mawFrame(butcher, maw));
}

/** After every action: the Head Butcher has been set up again, or could not be and is slain. */
function settleHeadButcher(ctx: Ctx, player: PlayerId): void {
  const st = readState(ctx.s, player);
  if (!st.headButcher) return;
  const butcher = ctx.s.units[st.headButcher];
  const state = stateOf(ctx.s, player);
  const clear = (): void => {
    delete state.headButcher;
    delete state.headButcherTurn;
    delete state.leaving;
  };
  if (!butcher || butcher.status !== 'reserve') {
    clear();
    return;
  }
  if (!st.leaving) return;
  const waiting = ctx.s.stack.some((f) => f.t === 'place' && f.unit === butcher.id);
  if (waiting) return;
  note(ctx, `${butcher.name} could not be set up by the demolished Mawpit and is slain.`);
  butcher.inAmbush = true;
  destroyUnit(ctx, butcher, 'Feed the Maw');
  clear();
}

// ─── OM5: battle formations ───────────────────────────────────────────────────────

const FEAST_KEY = 'ogorFeast';
const FEAST_PICK_KEY = 'ogorFeastPick';
const GRUBS_KEY = 'ogorGrubsUp';
const HORN_KEY = 'ogorHornToss';
const LARDER_KEY = 'ogorKeyToTheLarder';
const TROPHY_KEY = 'ogorTrophyRack';

const FORMATION_MOVE = 3;
const SMASH_ROLL = 8;
const PROWLING_RANGE = 9;
const MORSEL_RANGE = 6;
const CHOICE_CUT_RANGE = 12;
const LARDER_RANGE = 12;
const TROPHY_RANGE = 6;
const MANTLE_RANGE = 12;
const MANTLE_TARGET = 3;
const HORN_TOSS_REACH = 1;
const ALPHA_RANGE = 12;
const MORSEL_EFFECT_ID = `${LEAVE_NOT_A_MORSEL_ID}:aura`;
const CRUSHED_EFFECT_ID = `${THE_CRUSHERGUTS_ID}:crushed`;

/** The trophies of Trophy Rack: the keyword of each Anti-X (+1 Rend) ability. */
export const TROPHIES = [
  { id: 'MONSTER', name: 'Squeezed Head', text: 'Anti-Monster (+1 Rend)' },
  { id: 'WAR MACHINE', name: 'Smashed City Rubble', text: 'Anti-War Machine (+1 Rend)' },
  { id: 'CAVALRY', name: 'Torn Appendages', text: 'Anti-Cavalry (+1 Rend)' },
] as const;

const hasFormation = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].formation.abilities.some((a) => a.id === id);

/** Whether `unit` has the ability `id` (its warscroll's or an enhancement it carries). */
const carries = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

/** Whether a unit of `player`'s army list carries the enhancement `id` (a cheap first check). */
const armyCarries = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].units.some((u) => u.enhancements.some((e) => e.ability.id === id));

/** The units of `player` on the battlefield that carry the enhancement `id`. */
function carriersOf(scenario: Scenario, state: GameState, player: PlayerId, id: string) {
  if (!armyCarries(scenario, player, id)) return [];
  return unitsOf(state, player).filter((u) => carries(scenario, u, id));
}

/** Wholly within `range` of `source` and visible to it ("wholly within 12\" of and visible to"). */
const whollyWithinAndVisible = (
  scenario: Scenario,
  state: GameState,
  source: UnitState,
  unit: UnitState,
  range: number,
): boolean =>
  source.status === 'battlefield' &&
  unit.status === 'battlefield' &&
  unitWhollyWithin(scenario, source, unit, range) &&
  isUnitVisible(scenario, state, source, unit);

/** A unit of the army that is not faction terrain or a manifestation. */
const isArmyUnit = (scenario: Scenario, unit: UnitState): boolean =>
  !unit.isManifestation && !profileOf(scenario, unit).isFactionTerrain;

const enemyUnitsInCombat = (scenario: Scenario, state: GameState, unit: UnitState) =>
  enemiesInCombat(scenario, state, unit).filter((e) => isArmyUnit(scenario, e));

/** OM5's per-turn bookkeeping: Power Through and the charge rolls of the player's units. */
function trackTurn(ctx: Ctx, player: PlayerId): void {
  for (const ev of ctx.events) {
    if (ev.t === 'command' && ev.command === 'powerThrough' && ev.player === player) {
      const st = stateOf(ctx.s, player);
      if (!(st.poweredThrough ?? []).includes(ev.unit)) {
        st.poweredThrough = [...(st.poweredThrough ?? []), ev.unit];
      }
    } else if (ev.t === 'chargeRoll' && ctx.s.units[ev.unit]?.owner === player) {
      const st = stateOf(ctx.s, player);
      // The unmodified charge roll: the sum of its dice (the last roll counts after a re-roll).
      st.chargeRolls = { ...(st.chargeRolls ?? {}), [ev.unit]: ev.dice[0] + ev.dice[1] };
    }
  }
}

// Feast of Bloodshed (Hunger-Filled Tribe), Once Per Turn (Army), End of Any Turn.

registerAbility({
  id: FEAST_OF_BLOODSHED_ID,
  name: 'Feast of Bloodshed',
  kind: 'activated',
  bsdata: true,
});

/** How many enemy units were destroyed this turn. */
export const feastCount = (state: GameState, player: PlayerId): number =>
  (state.unitsDestroyedThisTurn ?? []).filter((d) => d.owner !== player).length;

/** Feast of Bloodshed's targets: Ogor Mawtribes units not in combat that did not Power Through. */
export function feastTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  const powered = readState(state, player).poweredThrough ?? [];
  return unitsOf(state, player).filter(
    (u) =>
      isArmyUnit(scenario, u) &&
      hasKeyword(scenario, u, MAWTRIBES) &&
      !inCombat(scenario, state, u) &&
      !powered.includes(u.id),
  );
}

const canFeast = (scenario: Scenario, state: GameState, player: PlayerId): boolean =>
  hasFormation(scenario, player, FEAST_OF_BLOODSHED_ID) &&
  !armyUsed(state, player, FEAST_OF_BLOODSHED_ID) &&
  feastTargets(scenario, state, player).length > 0;

/** Whether the player's Eat 'Em Alive or Hungry Sinkhole can still destroy a unit this turn end. */
function moreKillsPossible(ctx: Ctx, player: PlayerId): boolean {
  if (eatEmAliveUnits(ctx.s, player).length > 0) return true;
  const maw = mawpitOf(ctx.scenario, ctx.s, player);
  return maw?.status === 'battlefield' && !armyUsed(ctx.s, player, HUNGRY_SINKHOLE_ID);
}

/**
 * Asked after the player's other end-of-turn abilities (I307): straight away when nothing else can
 * destroy a unit first, else as a yes or no question, the units being picked once it is answered.
 */
function askFeast(ctx: Ctx, player: PlayerId): void {
  if (!canFeast(ctx.scenario, ctx.s, player)) return;
  if (!moreKillsPossible(ctx, player)) {
    askFeastUnits(ctx, player);
    return;
  }
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: FEAST_KEY,
    title: 'Feast of Bloodshed',
    prompt:
      'Use Feast of Bloodshed? For each enemy unit destroyed this turn, a friendly Ogor Mawtribes unit not in combat can move up to 3", through combat ranges and into combat.',
    options: [
      { id: 'yes', label: 'Feast' },
      { id: 'no', label: 'Not this turn' },
    ],
    min: 1,
    max: 1,
    defaults: ['yes'],
  });
}

function askFeastUnits(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const n = feastCount(s, player);
  if (n === 0 || !canFeast(scenario, s, player)) return;
  const targets = feastTargets(scenario, s, player);
  const max = Math.min(n, targets.length);
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: FEAST_PICK_KEY,
    title: 'Feast of Bloodshed',
    prompt: `${n} enemy unit${n === 1 ? ' was' : 's were'} destroyed this turn: pick up to ${max} unit${max === 1 ? '' : 's'} to move up to 3". They can move through combat ranges and end in combat.`,
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max,
    units: true,
    defaults: targets.slice(0, max).map((u) => u.id),
  });
}

/** Feast of Bloodshed: each picked unit can move up to 3", through combat ranges and into combat. */
export function useFeast(ctx: Ctx, player: PlayerId, ids: readonly string[]): void {
  if (ids.length === 0) return;
  const { scenario, s } = ctx;
  if (!canFeast(scenario, s, player)) illegal('Feast of Bloodshed cannot be used now.');
  const targets = feastTargets(scenario, s, player);
  if (new Set(ids).size !== ids.length || ids.length > feastCount(s, player)) {
    illegal('Pick one unit for each enemy unit destroyed this turn.');
  }
  if (!ids.every((id) => targets.some((u) => u.id === id))) {
    illegal('Pick friendly Ogor Mawtribes units that are not in combat.');
  }
  markArmyUsed(s, player, FEAST_OF_BLOODSHED_ID);
  note(ctx, `Feast of Bloodshed: ${ids.map((id) => s.units[id]!.name).join(', ')} can move 3".`);
  // The first unit picked moves first: its frame goes on top.
  for (const id of [...ids].reverse()) {
    s.stack.push({
      t: 'place',
      unit: id,
      reason: 'normal',
      allowance: FORMATION_MOVE,
      dice: [],
      extraMove: true,
      throughCombat: true,
    });
  }
}

// Smash and Grab (Vanguard of the Mawpath), Once Per Turn (Army), Any Charge Phase.

registerAbility({
  id: SMASH_AND_GRAB_ID,
  name: 'Smash and Grab',
  kind: 'activated',
  bsdata: true,
});

/** Smash and Grab's targets: each unit that charged this turn with an unmodified roll of 8+. */
export function smashTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  if (state.phase !== 'charge' || !hasFormation(scenario, player, SMASH_AND_GRAB_ID)) return [];
  if (armyUsed(state, player, SMASH_AND_GRAB_ID)) return [];
  const rolls = readState(state, player).chargeRolls ?? {};
  return unitsOf(state, player).filter(
    (u) => u.charged && hasKeyword(scenario, u, MAWTRIBES) && (rolls[u.id] ?? 0) >= SMASH_ROLL,
  );
}

function smashOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'charge')) return [];
  const targets = smashTargets(scenario, state, unit.owner);
  // Offered on the first target: the ability takes them all.
  if (targets[0]?.id !== unit.id) return [];
  return [
    {
      t: 'ability',
      abilityId: SMASH_AND_GRAB_ID,
      name: 'Smash and Grab',
      kind: 'activated',
      targets: [],
    },
  ];
}

function smashReactions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player) return [];
  const first = smashTargets(scenario, state, player)[0];
  return first
    ? [
        {
          ability: 'pack',
          abilityId: SMASH_AND_GRAB_ID,
          name: 'Smash and Grab',
          unit: first.id,
          cost: 0,
        },
      ]
    : [];
}

/** Each target can move 3", through combat ranges, ending in combat with the same enemy units. */
export function useSmash(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const targets = smashTargets(scenario, s, player);
  if (targets.length === 0) illegal('Smash and Grab cannot be used now.');
  markArmyUsed(s, player, SMASH_AND_GRAB_ID);
  note(ctx, `Smash and Grab: ${targets.map((u) => u.name).join(', ')} can move 3".`);
  for (const u of [...targets].reverse()) {
    const engaged = enemiesInCombat(scenario, s, u).map((e) => e.id);
    s.stack.push({
      t: 'place',
      unit: u.id,
      reason: 'normal',
      allowance: FORMATION_MOVE,
      dice: [],
      extraMove: true,
      throughCombat: true,
      ...(engaged.length > 0 ? { stayInCombatWith: engaged } : {}),
    });
  }
}

// Prowling Predators (Hinterland Hunters), passive.

registerAbility({
  id: PROWLING_PREDATORS_ID,
  name: 'Prowling Predators',
  kind: 'passive',
  bsdata: true,
});

/** Wholly within `range` of one battlefield edge (one edge strip, as I302 reads it). */
function whollyNearEdge(scenario: Scenario, unit: UnitState, range: number): boolean {
  const fps = unitFootprints(scenario, unit);
  return (
    fps.length > 0 &&
    edgeStrips(scenario, range).some((strip) =>
      fps.every((fp) => footprintInsidePolygon(fp, strip)),
    )
  );
}

/** -1 to hit for attacks on an Ogor Mawtribes unit wholly within 9" of an edge that has not charged. */
function prowlingPredators(target: UnitState, scenario: Scenario, _state: GameState): Modifier[] {
  if (target.charged || !hasFormation(scenario, target.owner, PROWLING_PREDATORS_ID)) return [];
  if (!hasKeyword(scenario, target, MAWTRIBES)) return [];
  return whollyNearEdge(scenario, target, PROWLING_RANGE)
    ? [{ stat: 'hit', value: -1, source: 'Prowling Predators' }]
    : [];
}

// Grub's Up, Mateys! (Maw-Cult Fanatics), Once Per Turn (Army), End of Any Turn.

registerAbility({ id: GRUBS_UP_ID, name: "Grub's Up, Mateys!", kind: 'activated', bsdata: true });

/** Grub's Up's targets: the Ogor Mawtribes units that have used Eat 'Em Alive this battle. */
export function grubsTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return (readState(state, player).ateEver ?? [])
    .map((id) => state.units[id])
    .filter(
      (u): u is UnitState => u?.status === 'battlefield' && hasKeyword(scenario, u, MAWTRIBES),
    );
}

/**
 * Asked after the player's Eat 'Em Alive (whose units become targets), when a unit that ate, or
 * can eat now, has damage to heal.
 */
function askGrubs(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!hasFormation(scenario, player, GRUBS_UP_ID) || armyUsed(s, player, GRUBS_UP_ID)) return;
  const may = [...grubsTargets(scenario, s, player), ...eatEmAliveUnits(s, player)];
  if (!may.some((u) => u.damage > 0 && hasKeyword(scenario, u, MAWTRIBES))) return;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: GRUBS_KEY,
    title: "Grub's Up, Mateys!",
    prompt: "Heal (D3) each friendly unit that has used Eat 'Em Alive this battle?",
    options: [
      { id: 'yes', label: 'Heal' },
      { id: 'no', label: 'Not this turn' },
    ],
    min: 1,
    max: 1,
    defaults: ['yes'],
  });
}

/** Heal (D3) each target. */
export function useGrubs(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!hasFormation(scenario, player, GRUBS_UP_ID) || armyUsed(s, player, GRUBS_UP_ID)) return;
  const targets = grubsTargets(scenario, s, player);
  if (targets.length === 0) return;
  markArmyUsed(s, player, GRUBS_UP_ID);
  for (const u of targets) {
    const roll = rollD3(ctx, player, `Grub's Up, Mateys! on ${u.name}`);
    healUnit(ctx, u, roll, "Grub's Up, Mateys!");
  }
}

// ─── OM5: heroic traits ───────────────────────────────────────────────────────────

// Leave Not a Morsel: enemy units within 6" of and visible to the bearer cannot be healed or
// have slain models returned. Kept as an effect on each such enemy unit, brought up to date at
// the start of each phase and after every action (like Mystery Meat).
registerAbility({
  id: LEAVE_NOT_A_MORSEL_ID,
  name: 'Leave Not a Morsel',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: MORSEL_EFFECT_ID,
  name: 'Leave Not a Morsel',
  kind: 'passive',
  effectPreventsHealing: true,
});

function updateMorsel(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!armyCarries(scenario, player, LEAVE_NOT_A_MORSEL_ID)) return;
  const bearers = carriersOf(scenario, s, player, LEAVE_NOT_A_MORSEL_ID);
  const held = (s.effects ?? []).filter((e) => e.id === MORSEL_EFFECT_ID && e.owner === player);
  const near = new Set(
    unitsOf(s, opponent(player))
      .filter((e) =>
        bearers.some(
          (b) => unitsWithin(scenario, b, e, MORSEL_RANGE) && isUnitVisible(scenario, s, b, e),
        ),
      )
      .map((e) => e.id),
  );
  const stale = held.filter((e) => !near.has(e.targetUnit));
  if (stale.length > 0) s.effects = (s.effects ?? []).filter((e) => !stale.includes(e));
  for (const id of near) {
    if (held.some((e) => e.targetUnit === id)) continue;
    addEffect(s, {
      id: MORSEL_EFFECT_ID,
      name: 'Leave Not a Morsel',
      sourceUnit: bearers[0]!.id,
      targetUnit: id,
      owner: player,
      expires: 'battle',
    });
  }
}

// Dreaded Far and Wide: negative modifiers to its control score, its non-Companion hit and wound
// rolls, its charge rolls and the number of charge dice are ignored (I308).
registerAbility({
  id: DREADED_FAR_AND_WIDE_ID,
  name: 'Dreaded Far and Wide',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ ignoreNegativeHitWound: true, ignoreNegativeCharge: true }),
});

// The Crusherguts, Once Per Turn (Army), Any Combat Phase: the start-of-combat window (I114).
registerAbility({
  id: THE_CRUSHERGUTS_ID,
  name: 'The Crusherguts',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: CRUSHED_EFFECT_ID,
  name: 'The Crusherguts',
  kind: 'passive',
  effectPreventsPileIn: true,
});

/** The Crusherguts' targets for `unit`: enemy units in combat with it, if it charged this turn. */
export function crushergutsTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (state.phase !== 'combat' || !unit.charged || unit.status !== 'battlefield') return [];
  if (armyUsed(state, unit.owner, THE_CRUSHERGUTS_ID)) return [];
  if (!carries(scenario, unit, THE_CRUSHERGUTS_ID)) return [];
  return enemyUnitsInCombat(scenario, state, unit);
}

/** Roll a dice: above the target's Health, 1 model is slain and it cannot pile in this turn. */
export function useCrusherguts(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('The Crusherguts cannot be used now.');
  const target = crushergutsTargets(scenario, s, unit).find((u) => u.id === targetId);
  if (!target) illegal('Pick an enemy unit in combat with the unit, which charged this turn.');
  markArmyUsed(s, unit.owner, THE_CRUSHERGUTS_ID);
  const roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'The Crusherguts', dice: [roll] });
  const health = profileOf(scenario, target).health;
  if (roll <= health) {
    note(ctx, `The Crusherguts: ${roll} does not beat the Health of ${target.name} (${health}).`);
    return;
  }
  note(
    ctx,
    `The Crusherguts: ${unit.name} crushes a model of ${target.name}, which cannot pile in this turn.`,
  );
  slayOneModel(ctx, target, 'The Crusherguts');
  if (target.status !== 'battlefield') return;
  addEffect(s, {
    id: CRUSHED_EFFECT_ID,
    name: 'The Crusherguts',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
}

// A Choice Cut: the bearer cannot run; the first damage point allocated to each friendly Ogor
// Infantry unit each phase is ignored while it is wholly within 12" of and visible to the bearer.
registerAbility({
  id: A_CHOICE_CUT_ID,
  name: 'A Choice Cut',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ cannotRun: true }),
  ignoresFirstDamage: (scenario, state, unit) =>
    armyCarries(scenario, unit.owner, A_CHOICE_CUT_ID) &&
    hasKeyword(scenario, unit, OGOR) &&
    hasKeyword(scenario, unit, 'INFANTRY') &&
    carriersOf(scenario, state, unit.owner, A_CHOICE_CUT_ID).some((b) =>
      whollyWithinAndVisible(scenario, state, b, unit, CHOICE_CUT_RANGE),
    ),
});

// ─── OM5: artefacts of power ──────────────────────────────────────────────────────

// Rusty Grater: Heal (D3) the bearer once its Eruption of Fury has been resolved.
registerAbility({
  id: RUSTY_GRATER_ID,
  name: 'Rusty Grater',
  kind: 'passive',
  bsdata: true,
  afterEruptionOfFury: (ctx, unit) => {
    if (unit.status !== 'battlefield') return;
    const roll = rollD3(ctx, unit.owner, 'Rusty Grater');
    healUnit(ctx, unit, roll, 'Rusty Grater');
  },
});

// Key to the Larder, Deployment Phase: asked at the start of the first battle round, once the
// armies are on the battlefield (as Loyal Unto Death, I174; I309). The effect is on the target;
// its source is the bearer.
registerAbility({
  id: KEY_TO_THE_LARDER_ID,
  name: 'Key to the Larder',
  kind: 'activated',
  bsdata: true,
  // `data.active` is kept up to date by `updateBearerRanges` (visibility reads unit grants).
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit && eff.data?.active === true
      ? { ignoreNegativeCombatHitWound: true }
      : {},
});

/** Key to the Larder's targets: friendly Ogor Infantry units on the battlefield. */
export function larderTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return unitsOf(state, player).filter(
    (u) =>
      isArmyUnit(scenario, u) &&
      hasKeyword(scenario, u, OGOR) &&
      hasKeyword(scenario, u, 'INFANTRY'),
  );
}

const deploymentAsked = (state: GameState, player: PlayerId, id: string, unit: UnitState) =>
  (readState(state, player).once ?? []).includes(`${id}:${unit.id}`);

function markDeploymentAsked(ctx: Ctx, player: PlayerId, id: string, unit: UnitState): void {
  const st = stateOf(ctx.s, player);
  st.once = [...(st.once ?? []), `${id}:${unit.id}`];
}

function askLarder(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const bearer of carriersOf(scenario, s, player, KEY_TO_THE_LARDER_ID)) {
    if (deploymentAsked(s, player, KEY_TO_THE_LARDER_ID, bearer)) continue;
    const targets = larderTargets(scenario, s, player);
    if (targets.length === 0) continue;
    // The default: the most points among those wholly within 12" of the bearer, else overall.
    const near = targets.filter((u) =>
      whollyWithinAndVisible(scenario, s, bearer, u, LARDER_RANGE),
    );
    const best = [...(near.length > 0 ? near : targets)].sort(
      (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
    )[0]!;
    pushPackChoice(ctx, {
      packId: OGOR_PACK_ID,
      player,
      key: LARDER_KEY,
      title: 'Key to the Larder',
      prompt: `Pick a friendly Ogor Infantry unit: while it is wholly within 12" of and visible to ${bearer.name}, negative modifiers to hit and wound rolls for its combat attacks are ignored for the rest of the battle.`,
      options: targets.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [best.id],
      data: { unit: bearer.id },
    });
  }
}

export function useLarder(
  ctx: Ctx,
  player: PlayerId,
  bearerId: string,
  ids: readonly string[],
): void {
  const { scenario, s } = ctx;
  const bearer = s.units[bearerId];
  if (
    !bearer ||
    bearer.status !== 'battlefield' ||
    !carries(scenario, bearer, KEY_TO_THE_LARDER_ID)
  ) {
    return;
  }
  if (deploymentAsked(s, player, KEY_TO_THE_LARDER_ID, bearer)) return;
  markDeploymentAsked(ctx, player, KEY_TO_THE_LARDER_ID, bearer);
  const target = ids[0] ? s.units[ids[0]] : undefined;
  if (!target) return;
  if (!larderTargets(scenario, s, player).some((u) => u.id === target.id)) {
    illegal('Pick a friendly Ogor Infantry unit on the battlefield.');
  }
  addEffect(s, {
    id: KEY_TO_THE_LARDER_ID,
    name: 'Key to the Larder',
    sourceUnit: bearer.id,
    targetUnit: target.id,
    owner: player,
    expires: 'battle',
  });
  note(ctx, `Key to the Larder: ${bearer.name} opens the larder for ${target.name}.`);
  updateBearerRanges(ctx, player);
}

// Trophy Rack, Deployment Phase: asked at the start of the first battle round (I309). The effect
// is on the bearer; the trophy's keyword is in its data.
registerAbility({
  id: TROPHY_RACK_ID,
  name: 'Trophy Rack',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon): Weapon => {
    if (weapon.kind !== 'melee' || unit.owner !== eff.owner || unit.id === eff.sourceUnit) {
      return weapon;
    }
    // `data.units` (kept up to date by `updateBearerRanges`) lists the units in range.
    const trophy = TROPHIES.find((t) => t.id === eff.data?.keyword);
    if (
      !trophy ||
      !String(eff.data?.units ?? '')
        .split(',')
        .includes(unit.id)
    )
      return weapon;
    return {
      ...weapon,
      abilities: [...weapon.abilities, { t: 'anti', keyword: trophy.id, rend: 1 }],
      abilityText: [...weapon.abilityText, trophy.text],
    };
  },
});

/** The trophy the NPC picks: the keyword with the most enemy points (Squeezed Head on a tie). */
function bestTrophy(scenario: Scenario, state: GameState, player: PlayerId): string {
  let best: string = TROPHIES[0].id;
  let bestPoints = 0;
  for (const t of TROPHIES) {
    const points = armyOf(state, opponent(player))
      .filter((u) => isArmyUnit(scenario, u) && hasKeyword(scenario, u, t.id))
      .reduce((n, u) => n + profileOf(scenario, u).points, 0);
    if (points > bestPoints) {
      best = t.id;
      bestPoints = points;
    }
  }
  return best;
}

function askTrophy(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const bearer of carriersOf(scenario, s, player, TROPHY_RACK_ID)) {
    if (deploymentAsked(s, player, TROPHY_RACK_ID, bearer)) continue;
    pushPackChoice(ctx, {
      packId: OGOR_PACK_ID,
      player,
      key: TROPHY_KEY,
      title: 'Trophy Rack',
      prompt: `Pick a trophy for ${bearer.name}: for the rest of the battle, melee weapons of other friendly Ogor Mawtribes units wholly within 6" of and visible to it have its weapon ability.`,
      options: TROPHIES.map((t) => ({ id: t.id, label: t.name, detail: t.text })),
      min: 1,
      max: 1,
      defaults: [bestTrophy(scenario, s, player)],
      data: { unit: bearer.id },
    });
  }
}

export function useTrophy(ctx: Ctx, player: PlayerId, bearerId: string, keyword: string): void {
  const { scenario, s } = ctx;
  const bearer = s.units[bearerId];
  if (!bearer || bearer.status !== 'battlefield' || !carries(scenario, bearer, TROPHY_RACK_ID))
    return;
  if (deploymentAsked(s, player, TROPHY_RACK_ID, bearer)) return;
  const trophy = TROPHIES.find((t) => t.id === keyword);
  if (!trophy) illegal('That is not a trophy of Trophy Rack.');
  markDeploymentAsked(ctx, player, TROPHY_RACK_ID, bearer);
  addEffect(s, {
    id: TROPHY_RACK_ID,
    name: `Trophy Rack: ${trophy.name}`,
    sourceUnit: bearer.id,
    targetUnit: bearer.id,
    owner: player,
    expires: 'battle',
    data: { keyword: trophy.id },
  });
  note(ctx, `Trophy Rack: ${bearer.name} hangs up the ${trophy.name} (${trophy.text}).`);
  updateBearerRanges(ctx, player);
}

/**
 * Key to the Larder and Trophy Rack hold while units are wholly within range of and visible to
 * the bearer: worked out at the start of each phase and after every action, into the effects'
 * data, since visibility itself reads unit grants and weapons.
 */
function updateBearerRanges(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (
    !s.effects?.some(
      (e) => e.owner === player && (e.id === KEY_TO_THE_LARDER_ID || e.id === TROPHY_RACK_ID),
    )
  ) {
    return;
  }
  s.effects = s.effects.map((eff) => {
    if (eff.owner !== player) return eff;
    const bearer = s.units[eff.sourceUnit];
    if (eff.id === KEY_TO_THE_LARDER_ID) {
      const target = s.units[eff.targetUnit];
      const active =
        !!bearer && !!target && whollyWithinAndVisible(scenario, s, bearer, target, LARDER_RANGE);
      return eff.data?.active === active ? eff : { ...eff, data: { ...eff.data, active } };
    }
    if (eff.id === TROPHY_RACK_ID) {
      const units = !bearer
        ? ''
        : unitsOf(s, player)
            .filter(
              (u) =>
                u.id !== bearer.id &&
                hasKeyword(scenario, u, MAWTRIBES) &&
                whollyWithinAndVisible(scenario, s, bearer, u, TROPHY_RANGE),
            )
            .map((u) => u.id)
            .join(',');
      return eff.data?.units === units ? eff : { ...eff, data: { ...eff.data, units } };
    }
    return eff;
  });
}

// Carvalox Hide: Ward (6+), and Ward (4+) against spells, prayers and manifestations.
registerAbility({
  id: CARVALOX_HIDE_ID,
  name: 'Carvalox Hide',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ ward: 6, magicWard: 4 }),
});

// ─── OM5: monstrous traits ────────────────────────────────────────────────────────

// Mantle of Entrails, Once Per Battle (Army), Any Hero Phase. The effect is on the target until
// the start of the Ogor player's next turn: each command it uses has no effect on a 3+ (I312).
registerAbility({
  id: MANTLE_OF_ENTRAILS_ID,
  name: 'Mantle of Entrails',
  kind: 'activated',
  bsdata: true,
  effectNegatesCommand: (ctx, eff, unit) => {
    if (unit.id !== eff.targetUnit) return false;
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player: eff.owner, label: 'Mantle of Entrails', dice: [roll] });
    if (roll < MANTLE_TARGET) return false;
    note(ctx, `Mantle of Entrails: the command ${unit.name} used has no effect.`);
    return true;
  },
});

/** Mantle of Entrails' targets for `unit`: visible enemy units within 12". */
export function mantleTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'hero' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, MANTLE_OF_ENTRAILS_ID)) return [];
  if ((readState(state, unit.owner).once ?? []).includes(MANTLE_OF_ENTRAILS_ID)) return [];
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      isArmyUnit(scenario, e) &&
      unitsWithin(scenario, unit, e, MANTLE_RANGE) &&
      isUnitVisible(scenario, state, unit, e),
  );
}

function mantleOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'hero')) return [];
  const targets = mantleTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: MANTLE_OF_ENTRAILS_ID,
          name: 'Mantle of Entrails',
          kind: 'activated',
          targets: targets.map((u) => u.id),
        },
      ];
}

export function useMantle(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('Mantle of Entrails cannot be used now.');
  const target = mantleTargets(scenario, s, unit).find((u) => u.id === targetId);
  if (!target) illegal('Pick a visible enemy unit within 12".');
  const st = stateOf(s, unit.owner);
  st.once = [...(st.once ?? []), MANTLE_OF_ENTRAILS_ID];
  addEffect(s, {
    id: MANTLE_OF_ENTRAILS_ID,
    name: 'Mantle of Entrails',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  note(
    ctx,
    `Mantle of Entrails: until ${unit.name}'s next turn, each command ${target.name} uses has no effect on a 3+.`,
  );
}

// Extremely Obstinate: a Control characteristic of 15.
registerAbility({
  id: EXTREMELY_OBSTINATE_ID,
  name: 'Extremely Obstinate',
  kind: 'passive',
  bsdata: true,
  controlFor: () => 15,
});

// Horn Toss, RAMPAGE, Any Combat Phase: the start-of-combat window (I114).
registerAbility({ id: HORN_TOSS_ID, name: 'Horn Toss', kind: 'activated', bsdata: true });

/** Horn Toss's targets: enemy units of at most 1 model in combat with `unit` that charged. */
export function hornTossTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, HORN_TOSS_ID) || usedRampage(scenario, unit)) return [];
  return enemyUnitsInCombat(scenario, state, unit).filter(
    (e) => e.charged && e.models.filter((m) => m.alive).length <= 1,
  );
}

/**
 * The target is set up again within 1" of the unit by its owner (as Shadow Lariat, I179), then
 * the D3 is rolled: a question under the set-up, asked once it is done (I313).
 */
export function useHornToss(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('Horn Toss cannot be used now.');
  const target = hornTossTargets(scenario, s, unit).find((u) => u.id === targetId);
  if (!target) illegal('Pick an enemy unit of 1 model in combat with the unit that charged.');
  markUsed(unit, HORN_TOSS_ID);
  note(ctx, `Horn Toss: ${unit.name} tosses ${target.name}, which is set up again within 1".`);
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player: unit.owner,
    key: HORN_KEY,
    title: 'Horn Toss',
    prompt: `Roll a D3 for ${target.name}: on a 2+, it suffers that much mortal damage.`,
    options: [{ id: 'roll', label: 'Roll the D3' }],
    min: 1,
    max: 1,
    defaults: ['roll'],
    data: { unit: unit.id, target: target.id },
  });
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: 0,
    relocate: { kind: 'lariat', target: unit.id, reach: HORN_TOSS_REACH },
  });
}

function hornTossDamage(ctx: Ctx, player: PlayerId, targetId: string): void {
  const target = ctx.s.units[targetId];
  if (!target || target.status !== 'battlefield') return;
  const roll = rollD3(ctx, player, `Horn Toss on ${target.name}`);
  if (roll >= 2) inflictMortalDamage(ctx, target, roll, 'Horn Toss');
}

// Grumpy Alpha, RAMPAGE, Enemy Charge Phase: offered once the opponent has finished the phase.
registerAbility({ id: GRUMPY_ALPHA_ID, name: 'Grumpy Alpha', kind: 'activated', bsdata: true });

/** Grumpy Alpha's targets for `unit`: another visible Ogor Monster wholly within 12" not in combat. */
export function grumpyAlphaTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (state.phase !== 'charge' || state.active === unit.owner || unit.status !== 'battlefield') {
    return [];
  }
  if (!carries(scenario, unit, GRUMPY_ALPHA_ID) || usedRampage(scenario, unit)) return [];
  if ((state.players[unit.owner].rageDice ?? 0) < 1 || !inCombat(scenario, state, unit)) return [];
  return unitsOf(state, unit.owner).filter(
    (u) =>
      u.id !== unit.id &&
      isArmyUnit(scenario, u) &&
      hasKeyword(scenario, u, OGOR) &&
      hasKeyword(scenario, u, 'MONSTER') &&
      !inCombat(scenario, state, u) &&
      whollyWithinAndVisible(scenario, state, unit, u, ALPHA_RANGE),
  );
}

/**
 * Spend 1 rage dice, raise the opponent's fury level if it is below the player's, then the target
 * moves up to a dice roll; ending in combat, it has charged (set once the move is made).
 */
export function useGrumpyAlpha(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('Grumpy Alpha cannot be used now.');
  const target = grumpyAlphaTargets(scenario, s, unit).find((u) => u.id === targetId);
  if (!target)
    illegal('Pick another visible friendly Ogor Monster wholly within 12", not in combat.');
  markUsed(unit, GRUMPY_ALPHA_ID);
  const me = s.players[unit.owner];
  const them = s.players[opponent(unit.owner)];
  me.rageDice = (me.rageDice ?? 0) - 1;
  if ((them.furyLevel ?? 0) < (me.furyLevel ?? 0)) {
    them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
    note(ctx, `Grumpy Alpha: the opponent's fury level rises to ${them.furyLevel}.`);
  }
  const roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Grumpy Alpha', dice: [roll] });
  note(ctx, `Grumpy Alpha: ${target.name} can move up to ${roll}".`);
  stateOf(s, unit.owner).alpha = target.id;
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'normal',
    allowance: roll,
    dice: [roll],
    extraMove: true,
    throughCombat: true,
  });
}

/** Grumpy Alpha's target has made (or passed) its move: in combat, it has charged. */
function settleAlpha(ctx: Ctx, player: PlayerId): void {
  const id = readState(ctx.s, player).alpha;
  if (!id) return;
  const unit = ctx.s.units[id];
  const moved = ctx.events.some((e) => e.t === 'moved' && e.unit === id && e.kind === 'normal');
  if (moved && unit?.status === 'battlefield' && inCombat(ctx.scenario, ctx.s, unit)) {
    unit.charged = true;
    note(ctx, `Grumpy Alpha: ${unit.name} ends its move in combat and has charged.`);
  }
  if (ctx.s.stack.some((f) => f.t === 'place' && f.unit === id)) return;
  delete stateOf(ctx.s, player).alpha;
}

/** The army's "Any Combat Phase" abilities for the start-of-combat window. */
function combatWindowOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    const crush = crushergutsTargets(scenario, state, u);
    if (crush.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: THE_CRUSHERGUTS_ID,
        name: 'The Crusherguts',
        unit: u.id,
        cost: 0,
        targets: crush.map((t) => t.id),
      });
    }
    const toss = hornTossTargets(scenario, state, u);
    if (toss.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: HORN_TOSS_ID,
        name: 'Horn Toss',
        unit: u.id,
        cost: 0,
        targets: toss.map((t) => t.id),
      });
    }
  }
  return out;
}

/** The army's "Any Hero Phase", "Any Charge Phase" and "Enemy Charge Phase" abilities. */
function om5EndOfPhaseOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (state.active === player) return [];
  const out: ReactionOption[] = [];
  if (state.phase === 'charge') out.push(...smashReactions(scenario, state, player));
  for (const u of unitsOf(state, player)) {
    const mantle = mantleTargets(scenario, state, u);
    if (mantle.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: MANTLE_OF_ENTRAILS_ID,
        name: 'Mantle of Entrails',
        unit: u.id,
        cost: 0,
        targets: mantle.map((t) => t.id),
      });
    }
    const alpha = grumpyAlphaTargets(scenario, state, u);
    if (alpha.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: GRUMPY_ALPHA_ID,
        name: 'Grumpy Alpha',
        unit: u.id,
        cost: 0,
        targets: alpha.map((t) => t.id),
      });
    }
  }
  return out;
}

// ─── OM6: the warscrolls of the built-in list ─────────────────────────────────────

const REDD_RANGE = 12;
const MAW_OPENS_MOVE = 3;
const MAWSEEKERS_DAMAGE = 3;
const FRENZIED_RANGE = 9;
const FROSTS_RANGE = 3;
const SABREFANG_TARGET = 3;
const FRENZIED_KEY = 'ogorFrenziedHunters';
const FROSTS_KEY = 'ogorThroughTheFrosts';
const MAWSEEKERS = 'MAWSEEKERS';
const HUNTERS_WARSCROLL_ID = 'cdfc-5bdb-a479-48fa';
const SABREFANG_WEAPON = "Sabrefang's Tusks and Claws";

// Battle Damaged (Redd the Maw; Huskard on Thundertusk, Scourge of Aqshy).
registerAbility(
  battleDamaged(REDD_BATTLE_DAMAGED_ID, "Mawseeker Acolytes' Blades and Gorger's Claws", 5),
);
registerAbility(battleDamaged(HUSKARD_BATTLE_DAMAGED_ID, "Thundertusk's Colossal Tusks", 2));

// Son of the Hungering One: Ward (6+) for friendly non-Mawseekers Ogor Mawtribes Infantry and
// Ward (5+) for friendly Mawseekers units, wholly within 12" of Redd (I320).
registerAbility({
  id: SON_OF_THE_HUNGERING_ONE_ID,
  name: 'Son of the Hungering One',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) => {
    if (unit.owner !== source.owner || unit.status !== 'battlefield') return {};
    if (!isArmyUnit(scenario, unit)) return {};
    const maw = hasKeyword(scenario, unit, MAWSEEKERS);
    if (
      !maw &&
      !(hasKeyword(scenario, unit, MAWTRIBES) && hasKeyword(scenario, unit, 'INFANTRY'))
    ) {
      return {};
    }
    return unitWhollyWithin(scenario, source, unit, REDD_RANGE) ? { ward: maw ? 5 : 6 } : {};
  },
});

// From the Depths of the Cauldron, a command (1 CP), Your Hero Phase (I318).
registerAbility({
  id: FROM_THE_DEPTHS_ID,
  name: 'From the Depths of the Cauldron',
  kind: 'command',
  bsdata: true,
});

/** From the Depths' targets for `unit`: visible friendly non-Hero Ogor Mawtribes units wholly within 12". */
export function depthsTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'hero' || state.active !== unit.owner || unit.status !== 'battlefield') {
    return [];
  }
  if (!carries(scenario, unit, FROM_THE_DEPTHS_ID)) return [];
  if (commandBlocker(scenario, state, unit.owner, 'fromTheDepths', unit)) return [];
  return unitsOf(state, unit.owner).filter(
    (u) =>
      u.id !== unit.id &&
      isArmyUnit(scenario, u) &&
      hasKeyword(scenario, u, MAWTRIBES) &&
      !hasKeyword(scenario, u, 'HERO') &&
      whollyWithinAndVisible(scenario, state, unit, u, REDD_RANGE),
  );
}

function depthsOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'hero')) return [];
  const targets = depthsTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: FROM_THE_DEPTHS_ID,
          name: 'From the Depths of the Cauldron (1 CP)',
          kind: 'activated',
          targets: targets.map((u) => u.id),
        },
      ];
}

/**
 * Pays the command, then the target uses Eat 'Em Alive at once: an optional enemy unit in combat
 * with it suffers D3 mortal damage, then it eats a meal. It can still eat at the end of the turn.
 */
export function useFromTheDepths(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('From the Depths of the Cauldron cannot be used now.');
  const target = depthsTargets(scenario, s, unit).find((u) => u.id === targetId);
  if (!target) {
    illegal('Pick a visible friendly non-Hero Ogor Mawtribes unit wholly within 12".');
  }
  if (!useCommandOn(ctx, 'fromTheDepths', unit)) return;
  const player = unit.owner;
  note(ctx, `From the Depths of the Cauldron: ${target.name} can use Eat 'Em Alive now.`);
  const st = stateOf(s, player);
  if (!(st.ateEver ?? []).includes(target.id)) st.ateEver = [...(st.ateEver ?? []), target.id];
  const enemies = eatTargets(ctx, player, target);
  if (enemies.length === 0) {
    askMeal(ctx, player, target, true);
    return;
  }
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: EAT_TARGET_KEY,
    title: "Eat 'Em Alive",
    prompt: `Pick an enemy unit in combat with ${target.name} to suffer D3 mortal damage, or none.`,
    options: enemies.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [enemies[0]!.id],
    data: { unit: target.id, depths: true },
  });
}

// The Maw Opens, casting value 7, Your Hero Phase (I319).
registerAbility({
  id: THE_MAW_OPENS_ID,
  name: 'The Maw Opens',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'friendly',
    range: REDD_RANGE,
    whollyWithin: true,
    keywords: [MAWTRIBES],
    filter: (scenario, _state, _source, t) => isArmyUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (target) mawOpens(ctx, unit, target);
  },
});

/** The nearest enemy unit `unit` can see, and the gap to it, if any. */
function nearestVisibleEnemy(scenario: Scenario, state: GameState, unit: UnitState) {
  let best: { enemy: UnitState; gap: number } | undefined;
  for (const e of unitsOf(state, opponent(unit.owner))) {
    if (profileOf(scenario, e).isFactionTerrain || !isUnitVisible(scenario, state, unit, e)) {
      continue;
    }
    const gap = unitDistance(scenario, unit, e);
    if (!best || gap < best.gap) best = { enemy: e, gap };
  }
  return best;
}

export function mawOpens(ctx: Ctx, caster: UnitState, target: UnitState): void {
  const { scenario, s } = ctx;
  if (target.status !== 'battlefield') return;
  const player = caster.owner;
  const enemies = enemyUnitsInCombat(scenario, s, target);
  if (enemies.length === 0) {
    const roll = rollD3(ctx, player, 'The Maw Opens');
    const near = nearestVisibleEnemy(scenario, s, target);
    note(ctx, `The Maw Opens: ${target.name} can move up to ${roll + MAW_OPENS_MOVE}".`);
    s.stack.push({
      t: 'place',
      unit: target.id,
      reason: 'normal',
      allowance: roll + MAW_OPENS_MOVE,
      dice: [roll],
      extraMove: true,
      neverInCombat: true,
      ...(near ? { noFurtherFrom: { unit: near.enemy.id, gap: near.gap } } : {}),
    });
    return;
  }
  const mawseekers = hasKeyword(scenario, target, MAWSEEKERS);
  for (const e of enemies) {
    if (e.status !== 'battlefield') continue;
    const amount = mawseekers
      ? MAWSEEKERS_DAMAGE
      : rollD3(ctx, player, `The Maw Opens on ${e.name}`);
    inflictMortalDamage(ctx, e, amount, 'The Maw Opens');
  }
  if (target.status !== 'battlefield') return;
  const heal = mawseekers ? MAWSEEKERS_DAMAGE : rollD3(ctx, player, 'The Maw Opens: Heal');
  healUnit(ctx, target, heal, 'The Maw Opens');
}

// Wall of Meat: +1 to save rolls for the unit if it has not charged this turn.
registerAbility({
  id: WALL_OF_MEAT_ID,
  name: 'Wall of Meat',
  kind: 'passive',
  bsdata: true,
  defenceModifiers: (self) =>
    self.charged ? [] : [{ stat: 'save', value: 1, source: 'Wall of Meat' }],
});

// Troglodytic Lurkers, Deployment Phase: set up in reserve lurking on the fringes; Frenzied
// Hunters, Your Movement Phase: set up wholly within 9" of an edge, more than 9" from enemies
// (I321).
registerAbility({
  id: TROGLODYTIC_LURKERS_ID,
  name: 'Troglodytic Lurkers',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: FRENZIED_HUNTERS_ID,
  name: 'Frenzied Hunters',
  kind: 'activated',
  bsdata: true,
});

registerReserveDeploy(TROGLODYTIC_LURKERS_ID, {
  label: 'Troglodytic Lurkers: set up in reserve lurking on the fringes',
  note: '{unit} are set up in reserve lurking on the fringes (Troglodytic Lurkers).',
});

/** The player's units lurking on the fringes (in reserve through Troglodytic Lurkers). */
export function lurkingUnits(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  const tracking = readState(state, player).tracking ?? [];
  return armyOf(state, player).filter(
    (u) =>
      u.status === 'reserve' &&
      u.inAmbush === true &&
      !tracking.includes(u.id) &&
      carries(scenario, u, TROGLODYTIC_LURKERS_ID),
  );
}

function askFrenzied(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'movement' || ctx.s.active !== player) return;
  const units = lurkingUnits(ctx.scenario, ctx.s, player);
  if (units.length === 0) return;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: FRENZIED_KEY,
    title: 'Frenzied Hunters',
    prompt:
      'Pick the units lurking on the fringes to set up now, each wholly within 9" of a battlefield edge and more than 9" from all enemy units.',
    options: units.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: units.length,
    units: true,
    defaults: ctx.s.round >= 2 ? units.map((u) => u.id) : [],
  });
}

/** Frenzied Hunters: each picked unit is set up (the first picked first). */
export function useFrenzied(ctx: Ctx, player: PlayerId, ids: readonly string[]): void {
  const lurking = lurkingUnits(ctx.scenario, ctx.s, player);
  if (new Set(ids).size !== ids.length || !ids.every((id) => lurking.some((u) => u.id === id))) {
    illegal('Pick units that are lurking on the fringes.');
  }
  for (const id of [...ids].reverse()) {
    ctx.s.stack.push({
      t: 'place',
      unit: id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: EMERGE_GAP,
      relocate: { kind: 'edge', reach: FRENZIED_RANGE },
    });
  }
}

// Everwinter's Ire, Once Per Turn (Army), Start of Any Turn: used for the player (I323).
registerAbility({
  id: EVERWINTERS_IRE_ID,
  name: "Everwinter's Ire",
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff, unit, _scenario, state) => {
    if (unit.id !== eff.targetUnit) return {};
    const bonus = ireBonus(state, eff.owner);
    return bonus > 0 ? { castingBonus: bonus } : {};
  },
});

/** What Everwinter's Ire adds to chanting rolls now, from the two fury levels. */
export function ireBonus(state: GameState, player: PlayerId): number {
  const mine = state.players[player].furyLevel ?? 0;
  const theirs = state.players[opponent(player)].furyLevel ?? 0;
  if (theirs > mine) return 0;
  return mine - theirs >= 3 ? 2 : 1;
}

function useIre(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (armyUsed(s, player, EVERWINTERS_IRE_ID)) return;
  const unit = unitsOf(s, player).find((u) => carries(scenario, u, EVERWINTERS_IRE_ID));
  if (!unit) return;
  markArmyUsed(s, player, EVERWINTERS_IRE_ID);
  addEffect(s, {
    id: EVERWINTERS_IRE_ID,
    name: "Everwinter's Ire",
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: player,
    expires: 'turn',
  });
}

// Cool Tempers, RAMPAGE, Once Per Turn (Army), End of Your Turn: used for the player (I323).
registerAbility({ id: COOL_TEMPERS_ID, name: 'Cool Tempers', kind: 'activated', bsdata: true });

/** The unit that can use Cool Tempers now, if any. */
export function coolTempersUnit(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  if (state.active !== player || armyUsed(state, player, COOL_TEMPERS_ID)) return undefined;
  if ((state.players[opponent(player)].furyLevel ?? 0) <= 0) return undefined;
  return unitsOf(state, player).find(
    (u) =>
      carries(scenario, u, COOL_TEMPERS_ID) &&
      !inCombat(scenario, state, u) &&
      unitWhollyOutsideFriendlyTerritory(scenario, player, u),
  );
}

function useCoolTempers(ctx: Ctx, player: PlayerId): void {
  const unit = coolTempersUnit(ctx.scenario, ctx.s, player);
  if (!unit) return;
  markArmyUsed(ctx.s, player, COOL_TEMPERS_ID);
  markUsed(unit, COOL_TEMPERS_ID);
  const them = ctx.s.players[opponent(player)];
  them.furyLevel = clampFury(Math.max(0, (them.furyLevel ?? 0) - 1));
  note(ctx, `Cool Tempers: the opponent's fury level falls to ${them.furyLevel}.`);
}

// Through the Frosts, Once Per Battle (Army), Deployment Phase: asked at the start of the first
// battle round, once the armies are set up (I322).
registerAbility({
  id: THROUGH_THE_FROSTS_ID,
  name: 'Through the Frosts',
  kind: 'activated',
  bsdata: true,
});

function askFrosts(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if ((readState(s, player).once ?? []).includes(THROUGH_THE_FROSTS_ID)) return;
  const unit = unitsOf(s, player).find((u) => carries(scenario, u, THROUGH_THE_FROSTS_ID));
  if (!unit) return;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: FROSTS_KEY,
    title: 'Through the Frosts',
    prompt: `Set up ${unit.name} again wholly within 3" of a terrain feature and more than 9" from all enemy units? It cannot use Move abilities in the first turn.`,
    options: [
      { id: 'yes', label: 'Set up again' },
      { id: 'no', label: 'Stay' },
    ],
    min: 1,
    max: 1,
    defaults: ['yes'],
    data: { unit: unit.id },
  });
}

/** Through the Frosts: the unit is set up again; set up this turn, it cannot use Move abilities. */
export function useFrosts(ctx: Ctx, player: PlayerId, unitId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const st = stateOf(s, player);
  if (!unit || unit.status !== 'battlefield' || !carries(scenario, unit, THROUGH_THE_FROSTS_ID)) {
    return;
  }
  if ((st.once ?? []).includes(THROUGH_THE_FROSTS_ID)) return;
  // Left where it is (a pass), the use is given back.
  const undo = JSON.parse(JSON.stringify(s.players[player])) as GameState['players'][number];
  st.once = [...(st.once ?? []), THROUGH_THE_FROSTS_ID];
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: EMERGE_GAP,
    relocate: { kind: 'frosts', reach: FROSTS_RANGE, undo },
  });
}

// Ferocious Sabrefangs, Once Per Turn (Army), Any Combat Phase: the start-of-combat window (I324).
registerAbility({
  id: FEROCIOUS_SABREFANGS_ID,
  name: 'Ferocious Sabrefangs',
  kind: 'activated',
  bsdata: true,
});

/** A Sabrefang of Hunters with Sabrefangs: a model on an oval base (the Hunters' are round). */
const isSabrefang = (scenario: Scenario, unit: UnitState, i: number): boolean =>
  profileOf(scenario, unit).models[i]?.base.kind === 'oval';

/** The living Sabrefangs of `unit`. */
export const sabrefangCount = (scenario: Scenario, unit: UnitState): number =>
  unit.models.filter((m, i) => m.alive && isSabrefang(scenario, unit, i)).length;

// The Hunters carry the crossbows and blades, the Sabrefangs their tusks and claws (I325).
registerModelWeapons(HUNTERS_WARSCROLL_ID, (scenario, unit, weapon) => {
  const sabre = weapon.name.trim() === SABREFANG_WEAPON;
  const out = new Set<number>();
  profileOf(scenario, unit).models.forEach((_, i) => {
    if (isSabrefang(scenario, unit, i) === sabre) out.add(i);
  });
  return out;
});

/** Ferocious Sabrefangs' targets for `unit`: enemy units in combat with it that charged this turn. */
export function sabrefangTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, FEROCIOUS_SABREFANGS_ID)) return [];
  if (armyUsed(state, unit.owner, FEROCIOUS_SABREFANGS_ID)) return [];
  if (sabrefangCount(scenario, unit) === 0) return [];
  return enemyUnitsInCombat(scenario, state, unit).filter((e) => e.charged);
}

/** 2 dice for each Sabrefang: 1 mortal damage on the target for each 3+. */
export function useSabrefangs(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('Ferocious Sabrefangs cannot be used now.');
  const target = sabrefangTargets(scenario, s, unit).find((u) => u.id === targetId);
  if (!target) illegal('Pick an enemy unit in combat with the unit that charged this turn.');
  markArmyUsed(s, unit.owner, FEROCIOUS_SABREFANGS_ID);
  const dice = d6s(ctx, 2 * sabrefangCount(scenario, unit));
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Ferocious Sabrefangs', dice });
  const mortal = dice.filter((d) => d >= SABREFANG_TARGET).length;
  if (mortal > 0) inflictMortalDamage(ctx, target, mortal, 'Ferocious Sabrefangs');
}

/** The army's OM6 options in the start-of-combat window. */
function om6CombatWindowOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    const targets = sabrefangTargets(scenario, state, u);
    if (targets.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: FEROCIOUS_SABREFANGS_ID,
        name: 'Ferocious Sabrefangs',
        unit: u.id,
        cost: 0,
        targets: targets.map((t) => t.id),
      });
    }
  }
  return out;
}

// ─── The extension ────────────────────────────────────────────────────────────────

export const OGOR_MAWTRIBES_EXTENSION: EngineExtension = {
  packId: OGOR_PACK_ID,
  factions: [OGOR_FACTION],
  initArmy() {
    return {};
  },
  startOfRound(ctx, player) {
    // Key to the Larder and Trophy Rack (Deployment Phase), once the armies are set up (I309).
    if (ctx.s.round !== 1) return;
    askFrosts(ctx, player);
    askTrophy(ctx, player);
    askLarder(ctx, player);
  },
  startOfTurn(ctx, player) {
    useIre(ctx, player);
    const st = readState(ctx.s, player);
    if (!st.fed && !st.eaten && !st.eatenTargets && !st.poweredThrough && !st.chargeRolls) return;
    const state = stateOf(ctx.s, player);
    delete state.fed;
    delete state.eaten;
    delete state.eatenTargets;
    delete state.poweredThrough;
    delete state.chargeRolls;
  },
  startOfPhase(ctx, player) {
    updateMysteryMeat(ctx, player);
    updateMorsel(ctx, player);
    updateBearerRanges(ctx, player);
    askFrenzied(ctx, player);
    askClosingTheJaws(ctx, player);
  },
  afterAction(ctx, player) {
    noteFed(ctx, player);
    trackTurn(ctx, player);
    settleHeadButcher(ctx, player);
    settleAlpha(ctx, player);
    updateMysteryMeat(ctx, player);
    updateMorsel(ctx, player);
    updateBearerRanges(ctx, player);
  },
  afterActionChoices(ctx, player) {
    demolishWithButcher(ctx, player);
  },
  turnEndChoices(ctx, player) {
    useCoolTempers(ctx, player);
    // The last question pushed is asked first: Eat 'Em Alive, then Hungry Sinkhole, then Grub's
    // Up, Mateys! and Feast of Bloodshed, which may use what the others did (I307).
    askFeast(ctx, player);
    askGrubs(ctx, player);
    askSinkhole(ctx, player);
    askEatUnit(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...bullChargeOption(scenario, state, unit, decision),
      ...feedOption(scenario, state, unit, decision),
      ...stepAwayOption(scenario, state, unit, decision),
      ...smashOption(scenario, state, unit, decision),
      ...mantleOption(scenario, state, unit, decision),
      ...depthsOption(scenario, state, unit, decision),
    ];
  },
  startOfCombatOptions(scenario, state, player) {
    return [
      ...combatWindowOptions(scenario, state, player),
      ...om6CombatWindowOptions(scenario, state, player),
    ];
  },
  endOfPhaseOptions(scenario, state, player) {
    return [
      ...bullChargeReactions(scenario, state, player),
      ...om5EndOfPhaseOptions(scenario, state, player),
    ];
  },
  useAbility(ctx, action) {
    switch (action.abilityId) {
      case BULL_CHARGE_ID:
        useBullCharge(ctx, action.unit, action.target);
        return true;
      case FEED_THE_MAW_ID:
        useFeed(ctx, action.unit, action.target);
        return true;
      case STEP_AWAY_ID:
        useStepAway(ctx, action.unit);
        return true;
      case SMASH_AND_GRAB_ID:
        useSmash(ctx, ctx.s.units[action.unit]?.owner ?? ctx.s.active);
        return true;
      case THE_CRUSHERGUTS_ID:
        useCrusherguts(ctx, action.unit, action.target);
        return true;
      case MANTLE_OF_ENTRAILS_ID:
        useMantle(ctx, action.unit, action.target);
        return true;
      case HORN_TOSS_ID:
        useHornToss(ctx, action.unit, action.target);
        return true;
      case GRUMPY_ALPHA_ID:
        useGrumpyAlpha(ctx, action.unit, action.target);
        return true;
      case FROM_THE_DEPTHS_ID:
        useFromTheDepths(ctx, action.unit, action.target);
        return true;
      case FEROCIOUS_SABREFANGS_ID:
        useSabrefangs(ctx, action.unit, action.target);
        return true;
      default:
        return false;
    }
  },
  onChoice(ctx, frame, ids) {
    const unit = String(frame.data?.unit ?? '');
    switch (frame.key) {
      case EAT_UNIT_KEY:
        answerEatUnit(ctx, frame.player, ids);
        return;
      case EAT_TARGET_KEY:
        answerEatTarget(ctx, frame.player, unit, ids, frame.data?.depths === true);
        return;
      case EAT_MEAL_KEY:
        answerMeal(ctx, frame.player, unit, ids, frame.data?.depths === true);
        return;
      case CLOSE_KEY:
        if (ids[0] === 'yes' && trackingHero(ctx.s, frame.player)) closeTheJaws(ctx, frame.player);
        return;
      case SINK_KEY:
        resolveSinkhole(ctx, frame.player, ids[0]);
        return;
      case FEAST_KEY:
        if (ids[0] === 'yes') askFeastUnits(ctx, frame.player);
        return;
      case FEAST_PICK_KEY:
        useFeast(ctx, frame.player, ids);
        return;
      case GRUBS_KEY:
        if (ids[0] === 'yes') useGrubs(ctx, frame.player);
        return;
      case HORN_KEY:
        hornTossDamage(ctx, frame.player, String(frame.data?.target ?? ''));
        return;
      case LARDER_KEY:
        useLarder(ctx, frame.player, unit, ids);
        return;
      case TROPHY_KEY:
        if (ids[0]) useTrophy(ctx, frame.player, unit, ids[0]);
        return;
      case FRENZIED_KEY:
        useFrenzied(ctx, frame.player, ids);
        return;
      case FROSTS_KEY:
        if (ids[0] === 'yes') useFrosts(ctx, frame.player, unit);
        return;
    }
  },
};

registerExtension(OGOR_MAWTRIBES_EXTENSION);

// ─── NPC ──────────────────────────────────────────────────────────────────────────

/** The Bull Charge target the NPC picks: the one most of the unit's models are within 3" of. */
function npcBullTarget(engine: Engine, state: GameState, unit: UnitState, ids: readonly string[]) {
  let best = ids[0];
  let bestN = -1;
  for (const id of ids) {
    const t = state.units[id];
    if (!t) continue;
    const n = modelsWithinRangeOf(engine.scenario, unit, t, BULL_RANGE).length;
    if (n > bestN) {
      best = id;
      bestN = n;
    }
  }
  return best;
}

/** The reactions the NPC answers: Bull Charge and the OM5 abilities. */
const NPC_REACTIONS: readonly string[] = [
  BULL_CHARGE_ID,
  SMASH_AND_GRAB_ID,
  THE_CRUSHERGUTS_ID,
  HORN_TOSS_ID,
  MANTLE_OF_ENTRAILS_ID,
  GRUMPY_ALPHA_ID,
  FEROCIOUS_SABREFANGS_ID,
];

/** Units the NPC keeps on the battlefield before it sends a unit lurking on the fringes. */
const NPC_LURK_MIN_UNITS = 3;

const NPC_ALPHA_REACH = 6;

/** The nearest enemy unit (not faction terrain or a manifestation) to `unit`. */
function npcNearestEnemy(scenario: Scenario, state: GameState, unit: UnitState) {
  let best: { enemy: UnitState; gap: number } | undefined;
  for (const e of unitsOf(state, opponent(unit.owner))) {
    if (!isArmyUnit(scenario, e)) continue;
    const gap = unitDistance(scenario, unit, e);
    if (!best || gap < best.gap) best = { enemy: e, gap };
  }
  return best;
}

/**
 * The NPC's target for an ability, or undefined to leave it: Bull Charge the enemy most models
 * are next to; The Crusherguts the lowest Health it can beat; Mantle of Entrails the enemy unit
 * worth the most points; Grumpy Alpha a Monster with an enemy unit within 6"; else the first.
 */
function npcTarget(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  abilityId: string,
  ids: readonly string[],
): string | undefined {
  const { scenario } = engine;
  const units = ids.map((id) => state.units[id]).filter((u): u is UnitState => !!u);
  switch (abilityId) {
    case BULL_CHARGE_ID:
      return npcBullTarget(engine, state, unit, ids);
    case THE_CRUSHERGUTS_ID: {
      const health = (u: UnitState) => profileOf(scenario, u).health;
      const best = [...units].sort((a, b) => health(a) - health(b))[0];
      return best && health(best) < 6 ? best.id : undefined;
    }
    case MANTLE_OF_ENTRAILS_ID:
      return [...units].sort(
        (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
      )[0]?.id;
    case GRUMPY_ALPHA_ID:
      return units.find(
        (u) => (npcNearestEnemy(scenario, state, u)?.gap ?? Infinity) <= NPC_ALPHA_REACH,
      )?.id;
    case FROM_THE_DEPTHS_ID:
      // Only for the D3 mortal damage: a unit in combat that has not eaten this turn.
      return units.find(
        (u) =>
          enemyUnitsInCombat(scenario, state, u).length > 0 &&
          !(readState(state, u.owner).eaten ?? []).includes(u.id),
      )?.id;
    default:
      return ids[0];
  }
}

/** Whether a unit of the NPC can still declare a charge this phase. */
function npcChargesLeft(engine: Engine, state: GameState, player: PlayerId): boolean {
  return unitsOf(state, player).some((u) =>
    engine.unitOptions(state, u.id).some((o) => o.t === 'charge'),
  );
}

/** The longest legal move toward the nearest enemy unit, turning up to 45 degrees; null if none. */
function npcTowardPlacement(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  allowance: number,
): Placement | null {
  const near = npcNearestEnemy(engine.scenario, state, unit);
  if (!near) return null;
  const c = unitCentre(unit);
  const e = unitCentre(near.enemy);
  const toward = Math.atan2(e.y - c.y, e.x - c.x);
  for (let dist = Math.min(allowance, near.gap); dist >= 0.5; dist -= 0.5) {
    for (const turn of [0, 15, -15, 30, -30, 45, -45]) {
      const a = toward + (turn * Math.PI) / 180;
      const p = shiftPlacement(currentPlacement(unit), Math.cos(a) * dist, Math.sin(a) * dist);
      if (engine.checkPlacement(state, p).length === 0) return p;
    }
  }
  return null;
}

/**
 * The Maw Opens on a unit in combat: Mawseekers first, then the unit in combat with the most
 * enemy units; undefined (the baseline NPC casts it) when no unit it can target is in combat.
 */
function npcMawOpens(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  for (const unit of unitsOf(state, player)) {
    const option = engine
      .unitOptions(state, unit.id)
      .find((o) => o.t === 'ability' && o.abilityId === THE_MAW_OPENS_ID);
    if (option?.t !== 'ability') continue;
    const score = (id: string): number => {
      const t = state.units[id]!;
      const n = enemyUnitsInCombat(scenario, state, t).length;
      return n === 0 ? 0 : n + (hasKeyword(scenario, t, MAWSEEKERS) ? 10 : 0);
    };
    const best = [...option.targets].sort((a, b) => score(b) - score(a))[0];
    if (best && score(best) > 0) {
      return { t: 'ability', unit: unit.id, abilityId: THE_MAW_OPENS_ID, target: best };
    }
  }
  return null;
}

/** Troglodytic Lurkers: one unit lurks on the fringes while 3 other units are set up. */
function npcLurk(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  d: Extract<Decision, { kind: 'place' }>,
): Action | null {
  if (d.player !== player || !d.canAmbush || d.ambushAbilityId !== TROGLODYTIC_LURKERS_ID) {
    return null;
  }
  if (lurkingUnits(engine.scenario, state, player).length > 0) return null;
  const others = armyOf(state, player).filter(
    (u) => u.id !== d.unit && isArmyUnit(engine.scenario, u) && !u.inAmbush,
  );
  if (others.length < NPC_LURK_MIN_UNITS) return null;
  return { t: 'ability', unit: d.unit, abilityId: TROGLODYTIC_LURKERS_ID };
}

/** True when the action is legal and the same option is not offered again after it. */
function npcTakes(engine: Engine, state: GameState, action: Action): boolean {
  if (action.t !== 'ability') return false;
  try {
    const next = engine.apply(state, action).state;
    return !engine
      .unitOptions(next, action.unit)
      .some((o) => o.t === 'ability' && o.abilityId === action.abilityId);
  } catch {
    return false;
  }
}

/**
 * The NPC uses Bull Charge whenever a unit that charged can (against the enemy unit most of its
 * models are next to), feeds a Butcher to the Mawpit whenever it can, and steps the Head Butcher
 * away once the Mawpit has taken 6 damage. Questions keep their defaults: Eat 'Em Alive on the
 * first unit and enemy, Crunchy Bones (or the meal it has), the sinkhole that reaches the most
 * enemy units, and Closing the Jaws from the second battle round. Jaws of the Beast is used
 * through the baseline NPC's reserve set-up (I306).
 *
 * OM5: it uses Smash and Grab once no unit can still charge (or in the enemy's charge phase),
 * The Crusherguts on the lowest Health below 6, Horn Toss, Mantle of Entrails on the enemy unit
 * worth the most points, and Grumpy Alpha on a Monster with an enemy unit within 6"; the moves of
 * Feast of Bloodshed, Smash and Grab and Grumpy Alpha go toward the nearest enemy unit, or are
 * passed. Feast of Bloodshed, Grub's Up, Key to the Larder and Trophy Rack keep their defaults.
 */
export const OGOR_MAWTRIBES_NPC: NpcHook = {
  packId: OGOR_PACK_ID,
  factions: [OGOR_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (!d) return null;
    const { scenario } = engine;
    if (d.kind === 'reaction' && d.player === player) {
      for (const option of d.options) {
        if (option.ability !== 'pack' || !NPC_REACTIONS.includes(option.abilityId ?? '')) continue;
        const unit = state.units[option.unit];
        if (!unit) continue;
        const targets = option.targets ?? [];
        const target = npcTarget(engine, state, unit, option.abilityId!, targets);
        if (targets.length > 0 && !target) continue;
        const action: Action = {
          t: 'ability',
          unit: option.unit,
          abilityId: option.abilityId!,
          ...(target ? { target } : {}),
        };
        if (npcTakes(engine, state, action)) return action;
      }
      return null;
    }
    if (d.kind === 'place' && d.reason === 'deploy') return npcLurk(engine, state, player, d);
    // Feast of Bloodshed, Smash and Grab, Grumpy Alpha and The Maw Opens: toward the nearest
    // enemy unit.
    const top = state.stack[state.stack.length - 1];
    if (
      d.kind === 'place' &&
      top?.t === 'place' &&
      top.unit === d.unit &&
      (top.throughCombat || top.noFurtherFrom)
    ) {
      const unit = state.units[d.unit]!;
      if (unit.owner !== player) return null;
      const p = npcTowardPlacement(engine, state, unit, top.allowance);
      return p ? { t: 'place', placement: p } : { t: 'pass' };
    }
    if (d.kind !== 'main' || state.active !== player || state.stack.length !== 0) return null;
    if (d.phase === 'hero') {
      const maw = npcMawOpens(engine, state, player);
      if (maw) return maw;
    }
    for (const unit of unitsOf(state, player)) {
      if (unit.status !== 'battlefield') continue;
      for (const option of OGOR_MAWTRIBES_EXTENSION.unitOptions!(scenario, state, unit, d)) {
        if (option.t !== 'ability') continue;
        if (option.abilityId === STEP_AWAY_ID && unit.damage < NPC_STEP_AWAY_DAMAGE) continue;
        // Smash and Grab once every unit that can still charge has done so.
        if (option.abilityId === SMASH_AND_GRAB_ID && npcChargesLeft(engine, state, player))
          continue;
        const target =
          option.targets.length === 0
            ? undefined
            : npcTarget(engine, state, unit, option.abilityId, option.targets);
        if (option.targets.length > 0 && !target) continue;
        const action: Action = {
          t: 'ability',
          unit: unit.id,
          abilityId: option.abilityId,
          ...(target ? { target } : {}),
        };
        if (npcTakes(engine, state, action)) return action;
      }
    }
    return null;
  },
};
registerNpcHook(OGOR_MAWTRIBES_NPC);
