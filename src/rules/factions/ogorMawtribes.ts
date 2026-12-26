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
 * Task OM6 adds the warscrolls of the owner's list, OM6b to OM6d the Gutbusters and the Beastclaw
 * Raiders, OM6e the 2026 range and the named characters (Kragnos, Morga, Grell Firefist, Gorlok
 * Blackpowder, the Hrothgorn Mantrapper, the Bloodpelt Hunter, the Tyrant on Glutthorn and the
 * Maulbeasts), and OM7 the Lore of Gut Magic and the Lore of the Everwinter.
 *
 * The faction is a core `EngineExtension` (pack id `ogor-mawtribes`). Readings are I300 to I306
 * (OM4) and I307 onward (OM5) in docs/RULES-DECISIONS.md.
 */
import {
  abilitiesOf,
  addEffect,
  controlOf,
  effectsOnUnit,
  getAbility,
  pileInPrevented,
  registerAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { priestLevelOf } from '../../engine/abilities/magic.js';
import { segmentCrossesFootprint } from '../../engine/abilities/manifestations.js';
import { battleDamaged } from '../../engine/abilities/sylvaneth.js';
import { useCommandOn } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal, rollD3, rollD6 } from '../../engine/ctx.js';
import {
  allocateDamage,
  destroyUnit,
  healUnit,
  inflictMortalDamage,
  slayOneModel,
} from '../../engine/damage.js';
import {
  pushPackChoice,
  registerExtension,
  registerNpcHook,
  type EngineExtension,
  type NpcHook,
} from '../../engine/extensions.js';
import { commandBlocker, rawEligibleFighters } from '../../engine/eligibility.js';
import { registerModelWeapons } from '../../engine/modelWeapons.js';
import { edgeStrips, pileInDistance } from '../../engine/movement.js';
import { terrainFeatures, type OvergrowthFeature } from '../../engine/overgrowth.js';
import {
  COMBAT_RANGE,
  currentPlacement,
  enemiesInCombat,
  enemiesWithin,
  hasKeyword,
  inCombat,
  isDamaged,
  isFactionTerrainUnit,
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
  combatTargets,
} from '../../engine/query.js';
import { rampageSwallowed } from '../../engine/rampage.js';
import { EMERGE_GAP } from '../../engine/relocate.js';
import { registerReserveDeploy, undeployed } from '../../engine/reserve.js';
import { isUnitVisible } from '../../engine/terrain.js';
import {
  footprintClosestPoints,
  footprintDistanceToPolygon,
  footprintInsidePolygon,
} from '../../geom/index.js';
import { COMMANDS } from '../core/commands.js';
import { clampFury } from '../core/fury.js';
import { activeObjectives, footprintToPoint } from '../core/objectives.js';
import { OBJECTIVE_MARKER_RADIUS } from '../../engine/wyldwood.js';
import { moveOf } from './seraphon.js';
import { unitWhollyOutsideFriendlyTerritory } from '../core/tactics/shared.js';
import { chargeDamage, type Modifier } from '../core/modifiers.js';
import type {
  Action,
  ActiveEffect,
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
  /** Units that have used Eat 'Em Alive this turn, From the Depths included (Grub's Up, Mateys!). */
  ate?: string[];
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
  // A unit destroyed since the question was asked (by another end-of-turn ability resolved
  // meanwhile, such as Bloodfury) cannot eat: its pick lapses and the others are asked (I473).
  if (unit.status !== 'battlefield' && (stateOf(ctx.s, player).fed ?? []).includes(unit.id)) {
    askEatUnit(ctx, player);
    return;
  }
  if (!eatEmAliveUnits(ctx.s, player).some((u) => u.id === unit.id)) {
    illegal("That unit cannot use Eat 'Em Alive now.");
  }
  const st = stateOf(ctx.s, player);
  st.eaten = [...(st.eaten ?? []), unit.id];
  if (!(st.ate ?? []).includes(unit.id)) st.ate = [...(st.ate ?? []), unit.id];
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
  // A target destroyed since the question was asked takes no damage; the meal follows (I473).
  const picked = ids[0] ? ctx.s.units[ids[0]] : undefined;
  const target = picked?.status === 'battlefield' ? picked : undefined;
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
  // An Ogor's Ogor: Morga keeps every meal, each once, so only the meals it has not eaten.
  const keeps = carries(ctx.scenario, unit, AN_OGORS_OGOR_ID);
  const eaten = mealsOf(ctx.s, unit);
  const options = keeps ? MEALS.filter((m) => !eaten.includes(m.id)) : [...MEALS];
  if (options.length === 0) {
    note(ctx, `An Ogor's Ogor: ${unit.name} has eaten every meal already.`);
    if (!depths) askEatUnit(ctx, player);
    return;
  }
  const current = keeps ? undefined : mealOf(ctx.s, unit);
  const fallback = options.some((m) => m.id === 'bones') ? 'bones' : options[0]!.id;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: EAT_MEAL_KEY,
    title: "Eat 'Em Alive",
    prompt: current
      ? `Pick a meal for ${unit.name} for the rest of the battle (it replaces ${MEALS.find((m) => m.id === current)!.name}).`
      : `Pick a meal for ${unit.name} for the rest of the battle.`,
    options: options.map((m) => ({ id: m.id, label: m.name, detail: m.text })),
    min: 1,
    max: 1,
    defaults: [current ?? fallback],
    data: depths ? { unit: unit.id, depths: true } : { unit: unit.id },
  });
}

/** The meals `unit` has eaten that still apply to it. */
export const mealsOf = (state: GameState, unit: UnitState): MealId[] =>
  effectsOnUnit(state, unit.id)
    .filter((e) => e.id.startsWith(`${EAT_EM_ALIVE_ID}:`))
    .map((e) => e.id.slice(EAT_EM_ALIVE_ID.length + 1) as MealId);

/**
 * Gives `unit` the meal (replacing its old one) for the rest of the battle. With An Ogor's Ogor
 * (Morga) the old meals stay, and a meal it has eaten already cannot be picked again.
 */
export function eatMeal(ctx: Ctx, unit: UnitState, meal: MealId): void {
  const def = MEALS.find((m) => m.id === meal);
  if (!def) illegal("That is not a meal of Eat 'Em Alive.");
  const keeps = carries(ctx.scenario, unit, AN_OGORS_OGOR_ID);
  if (keeps && mealsOf(ctx.s, unit).includes(meal)) {
    illegal(`An Ogor's Ogor: ${unit.name} has eaten ${def.name} already.`);
  }
  ctx.s.effects = (ctx.s.effects ?? []).filter(
    (e) =>
      !(
        e.targetUnit === unit.id &&
        e.id.startsWith(`${EAT_EM_ALIVE_ID}:`) &&
        (!keeps || e.id === mealEffectId(meal))
      ),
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
    // Gutless; Displays of Might (once Bull Charge has been used this turn).
    !bullChargeOpen(scenario, state, unit) ||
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
  if (armyUsed(ctx.s, unit.owner, BULL_CHARGE_ID)) {
    markArmyUsed(ctx.s, unit.owner, DISPLAYS_OF_MIGHT_ID);
    note(ctx, `Displays of Might: ${unit.name} can Bull Charge too.`);
  } else {
    markArmyUsed(ctx.s, unit.owner, BULL_CHARGE_ID);
  }
  // Earth-Shattering Charge and Stonehorn Avalanche need "has not used Bull Charge this turn".
  markUsed(unit, BULL_CHARGE_ID);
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
      allowance: pileInDistance(ctx.scenario, ctx.s, unit),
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
  // Masters of Ambush takes its place for an Icebrow Hunter and its Frost Sabres (I347).
  offeredTo: (scenario, state, unit) =>
    jawsPartner(scenario, state, unit) !== undefined &&
    mastersHunter(scenario, state, unit) === undefined,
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
      !inCombat(scenario, state, u) &&
      // Fetters of Blood: it cannot be removed to be set up elsewhere.
      !unitGrants(scenario, state, u).cannotBeSetUpElsewhere,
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

/** The enemies a combat phase ability can pick: those units, then enemy faction terrain (I833). */
const enemiesToPick = (scenario: Scenario, state: GameState, unit: UnitState) =>
  combatTargets(scenario, state, unit).filter(
    (e) => isArmyUnit(scenario, e) || isFactionTerrainUnit(scenario, e),
  );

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

// Grub's Up, Mateys! (Maw-Cult Fanatics), Once Per Turn (Army), End of Any Turn. Its targets ate
// this turn since the December 2026 battlescroll (I307; `src/data/rulesUpdate.ts`).

registerAbility({ id: GRUBS_UP_ID, name: "Grub's Up, Mateys!", kind: 'activated', bsdata: true });

/** Grub's Up's targets: the Ogor Mawtribes units that have used Eat 'Em Alive this turn. */
export function grubsTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return (readState(state, player).ate ?? [])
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
    prompt: "Heal (D3) each friendly unit that has used Eat 'Em Alive this turn?",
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
  return enemiesToPick(scenario, state, unit);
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
  if (!(st.ate ?? []).includes(target.id)) st.ate = [...(st.ate ?? []), target.id];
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
  if (rampageSwallowed(ctx, unit)) return;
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

// ─── OM6b and OM6c: the Gutbuster heroes, units and war machines ──────────────────

export const BIG_NAME_ID = '67ef-f6b2-a976-c2ce';
export const BRAWLERGUTS_ID = '26f2-641a-ecbf-c706';
export const TROGG_GUTS_ID = '5492-983a-0f0b-2bf2';
export const MORE_MEAT_ID = '24c7-8ca3-0d43-930a';
export const FILL_THE_POT_ID = '33e5-a60f-bd45-8223';
export const GREAT_CAULDRON_ID = '3b0e-b90f-3322-1c36';
export const TORRENT_OF_FLAME_ID = '8b2e-fc78-685-78b4';
export const BATTLEBROTH_ID = '5d44-3637-a984-d185';
export const VESSEL_ID = '21dc-31c8-ec8a-48aa';
export const THROW_EM_IN_ID = 'b0aa-620-8f45-ade0';
export const ARCANE_CONTORTIONS_ID = 'e3e6-35db-faaf-bc6c';
export const CONDUITS_ID = '1d0c-e5a8-4cf6-ff46';

export const PERSONAL_ENFORCERS_ID = '5cd8-db3f-7f9a-d865';
export const DISPLAYS_OF_MIGHT_ID = 'c910-44a2-7095-5a2b';
export const BEEN_THERE_ID = '250a-62aa-c07d-da93';
export const FIRING_FROM_THE_BELLY_ID = 'a8ab-ce71-ba62-3fc6';
export const POWDER_GNOBLARS_ID = '334f-de4c-6a85-bbd0';
export const TASTE_FOR_THE_ARCANE_ID = 'ed72-694d-b288-8152';
export const NASTY_TRAPS_ID = '7e21-a3f-d35e-eb57';
export const GUTLESS_ID = '8387-2820-2b5e-1c53';
export const OBLITERATING_BLAST_ID = 'ebd9-7cae-8ad0-9c6f';
export const RAIN_OF_SCRAP_ID = '4c55-c20f-acaa-0b12';

/** Big Name's three effects, in the order they are offered. */
export const BIG_NAMES = [
  {
    id: 'neck',
    name: 'Neck-wringer',
    text: 'Enemy Infantry units with Health 1 or 2 cannot contest objectives while in combat with this unit.',
  },
  {
    id: 'steed',
    name: 'Steed-eater',
    text: 'Enemy Cavalry units cannot use Retreat abilities while in combat with this unit.',
  },
  {
    id: 'giant',
    name: 'Giant-wrestler',
    text: 'Enemy Monsters cannot use Rampage abilities while in combat with this unit.',
  },
] as const;
export type BigNameId = (typeof BIG_NAMES)[number]['id'];
export const bigNameEffectId = (pick: BigNameId): string => `${BIG_NAME_ID}:${pick}`;

const BIG_NAME_KEY = 'ogorBigName';
const BRAWLER_KEY = 'ogorBrawlerguts';
const CAULDRON_KEY = 'ogorGreatCauldron';
const TROGG_RANGE = 12;
const TROGG_TARGET = 3;
const CAULDRON_RANGE = 12;
const VESSEL_RANGE = 3;
const BATTLEBROTH_RANGE = 18;
const THROW_RANGE = 12;
const CONTORTIONS_RANGE = 12;
const CONDUITS_RANGE = 12;
const BEEN_THERE_TARGET = 4;
const TASTE_RANGE = 6;
const TASTE_TARGET = 3;
const NASTY_TARGET = 2;
const BLAST_RANGE = 18;
const BLAST_TARGET = 3;
const RAIN_TARGET = 3;
/** Powder Gnoblars: 2 tokens for every 4 models. */
const POWDER_PER = 4;
const POWDER_TOKENS = 2;
const BRAWLER_HIT_ID = `${BRAWLERGUTS_ID}:hit`;
const TROGG_WARD_ID = `${TROGG_GUTS_ID}:ward`;
const BLOODGRUEL_ID = `${GREAT_CAULDRON_ID}:bloodgruel`;
const SPINEMARROW_ID = `${GREAT_CAULDRON_ID}:spinemarrow`;
const VESSEL_EFFECT_ID = `${VESSEL_ID}:cast`;
const CONTORT_ENEMY_ID = `${ARCANE_CONTORTIONS_ID}:enemy`;
const CONTORT_FRIEND_ID = `${ARCANE_CONTORTIONS_ID}:friend`;
const CONDUIT_EFFECT_ID = `${CONDUITS_ID}:relay`;
const FIRING_EFFECT_ID = `${FIRING_FROM_THE_BELLY_ID}:hit`;
const TASTE_EFFECT_ID = `${TASTE_FOR_THE_ARCANE_ID}:crit`;
const RAIN_SLOW_ID = `${RAIN_OF_SCRAP_ID}:slow`;
const RAIN_PIN_ID = `${RAIN_OF_SCRAP_ID}:pin`;

/** The pack state OM6b and OM6c add (under the army's `OgorState`, as plain JSON). */
interface GutState {
  /** Brawlerguts: Tyrants asked this turn, and the unit that fights after a Tyrant. */
  brawlerAsked?: string[];
  brawler?: { tyrant: string; target: string };
  /** More Meat for the Pot: enemy units each Butcher's combat attacks damaged this turn. */
  meat?: { [butcher: string]: string[] };
  /** Fill the Pot: Slaughtermasters whose cauldron is filled, and their foes this turn. */
  cauldrons?: string[];
  potFoes?: { [master: string]: string[] };
  /** Throw 'Em In: the Great Mawpot is empty; enemy units within 12" of it after the last action. */
  mawpotEmpty?: boolean;
  mawpotNear?: string[];
  /** Powder Gnoblars: tokens removed, and this Shoot ability's re-rolls so far. */
  powderLost?: { [unit: string]: number };
  powderShot?: { [unit: string]: { used: number; missed: number } };
  /** Rain of Scrap: damage this phase (`round:player:phase`) by each Scraplauncher's shooting. */
  scrapPhase?: string;
  scrap?: { [unit: string]: { [target: string]: number } };
}

const gutState = (s: GameState, player: PlayerId): GutState =>
  stateOf(s, player) as unknown as GutState;
const readGut = (s: GameState, player: PlayerId): GutState =>
  readState(s, player) as unknown as GutState;

const isWizardOrPriest = (scenario: Scenario, u: UnitState): boolean =>
  (profileOf(scenario, u).wizard ?? 0) > 0 || priestLevelOf(scenario, u) > 0;

const armyUnitsCarrying = (scenario: Scenario, state: GameState, player: PlayerId, id: string) =>
  unitsOf(state, player).filter((u) => carries(scenario, u, id));

const inCombatWith = (scenario: Scenario, a: UnitState, b: UnitState): boolean =>
  a.status === 'battlefield' &&
  b.status === 'battlefield' &&
  a.owner !== b.owner &&
  unitsWithin(scenario, a, b, COMBAT_RANGE);

/** The player's Great Mawpot on the battlefield, if the army has one. */
export function greatMawpotOf(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  return unitsOf(state, player).find(
    (u) => profileOf(scenario, u).isFactionTerrain && carries(scenario, u, THROW_EM_IN_ID),
  );
}

/** Whether the Great Mawpot is full (it starts the battle full). */
export const mawpotFull = (state: GameState, player: PlayerId): boolean =>
  !readGut(state, player).mawpotEmpty;

/** Whether `master`'s cauldron is filled with grisly remains (it starts the battle empty). */
export const cauldronFilled = (state: GameState, master: UnitState): boolean =>
  (readGut(state, master.owner).cauldrons ?? []).includes(master.id);

// Big Name, Deployment Phase: asked at the start of the first battle round, one Tyrant at a time
// so that no two pick the same effect (I327). The effect is on the Tyrant; its id names the pick.
registerAbility({ id: BIG_NAME_ID, name: 'Big Name', kind: 'activated', bsdata: true });

const bigNameTyrant = (state: GameState, eff: ActiveEffect): UnitState | undefined => {
  const t = state.units[eff.targetUnit];
  return t && t.status === 'battlefield' ? t : undefined;
};

registerAbility({
  id: bigNameEffectId('neck'),
  name: 'Big Name: Neck-wringer',
  kind: 'passive',
  // "Cannot contest objectives" is a control score of 0 (I327).
  effectAuraMaxControlScore: (eff, unit, scenario, state) => {
    const tyrant = bigNameTyrant(state, eff);
    return tyrant &&
      unit.owner !== eff.owner &&
      hasKeyword(scenario, unit, 'INFANTRY') &&
      profileOf(scenario, unit).health <= 2 &&
      inCombatWith(scenario, tyrant, unit)
      ? 0
      : undefined;
  },
});
registerAbility({
  id: bigNameEffectId('steed'),
  name: 'Big Name: Steed-eater',
  kind: 'passive',
  effectAuraGrants: (eff, unit, scenario, state) => {
    const tyrant = bigNameTyrant(state, eff);
    return tyrant &&
      unit.owner !== eff.owner &&
      hasKeyword(scenario, unit, 'CAVALRY') &&
      inCombatWith(scenario, tyrant, unit)
      ? { cannotRetreat: true }
      : {};
  },
});
registerAbility({
  id: bigNameEffectId('giant'),
  name: 'Big Name: Giant-wrestler',
  kind: 'passive',
  effectAuraPreventsRampage: (eff, unit, scenario, state) => {
    const tyrant = bigNameTyrant(state, eff);
    return (
      !!tyrant &&
      unit.owner !== eff.owner &&
      hasKeyword(scenario, unit, 'MONSTER') &&
      inCombatWith(scenario, tyrant, unit)
    );
  },
});

/** The Big Name effects already picked for the player's Tyrants. */
export function bigNamesTaken(state: GameState, player: PlayerId): BigNameId[] {
  return BIG_NAMES.filter((b) =>
    (state.effects ?? []).some((e) => e.id === bigNameEffectId(b.id) && e.owner === player),
  ).map((b) => b.id);
}

/** The NPC's pick: the effect that covers the most enemy points (Neck-wringer on a tie). */
function bestBigName(scenario: Scenario, state: GameState, player: PlayerId, left: BigNameId[]) {
  const points = (pick: BigNameId): number =>
    armyOf(state, opponent(player))
      .filter((u) => isArmyUnit(scenario, u))
      .filter((u) =>
        pick === 'neck'
          ? hasKeyword(scenario, u, 'INFANTRY') && profileOf(scenario, u).health <= 2
          : hasKeyword(scenario, u, pick === 'steed' ? 'CAVALRY' : 'MONSTER'),
      )
      .reduce((n, u) => n + profileOf(scenario, u).points, 0);
  return [...left].sort((a, b) => points(b) - points(a))[0]!;
}

function askBigName(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const tyrant = armyOf(s, player).find(
    (u) =>
      u.status !== 'destroyed' &&
      carries(scenario, u, BIG_NAME_ID) &&
      !deploymentAsked(s, player, BIG_NAME_ID, u),
  );
  if (!tyrant) return;
  const taken = bigNamesTaken(s, player);
  const left = BIG_NAMES.filter((b) => !taken.includes(b.id));
  if (left.length === 0) {
    markDeploymentAsked(ctx, player, BIG_NAME_ID, tyrant);
    return;
  }
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: BIG_NAME_KEY,
    title: 'Big Name',
    prompt: `Pick ${tyrant.name}'s Big Name for the rest of the battle.`,
    options: left.map((b) => ({ id: b.id, label: b.name, detail: b.text })),
    min: 1,
    max: 1,
    defaults: [
      bestBigName(
        scenario,
        s,
        player,
        left.map((b) => b.id),
      ),
    ],
    data: { unit: tyrant.id },
  });
}

export function useBigName(ctx: Ctx, player: PlayerId, tyrantId: string, pick: string): void {
  const { scenario, s } = ctx;
  const tyrant = s.units[tyrantId];
  if (!tyrant || !carries(scenario, tyrant, BIG_NAME_ID)) return;
  if (deploymentAsked(s, player, BIG_NAME_ID, tyrant)) return;
  const name = BIG_NAMES.find((b) => b.id === pick);
  if (!name) illegal('That is not an effect of Big Name.');
  if (bigNamesTaken(s, player).includes(name.id)) {
    illegal(`${name.name} has already been picked for another Tyrant.`);
  }
  markDeploymentAsked(ctx, player, BIG_NAME_ID, tyrant);
  addEffect(s, {
    id: bigNameEffectId(name.id),
    name: `Big Name: ${name.name}`,
    sourceUnit: tyrant.id,
    targetUnit: tyrant.id,
    owner: player,
    expires: 'battle',
  });
  note(ctx, `Big Name: ${tyrant.name} is the ${name.name} (${name.text})`);
}

// Brawlerguts, Reaction: you declared a Fight ability for the Tyrant. Asked as soon as the
// Tyrant is picked to fight; the target fights once nothing of the Tyrant's fight is left on the
// stack (I328).
registerAbility({ id: BRAWLERGUTS_ID, name: 'Brawlerguts', kind: 'activated', bsdata: true });
registerAbility({
  id: BRAWLER_HIT_ID,
  name: 'Brawlerguts',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.mode === 'fight'
      ? [{ stat: 'hit', value: 1, source: 'Brawlerguts' }]
      : [],
});

/** Brawlerguts' targets for `tyrant`. */
export function brawlerTargets(
  scenario: Scenario,
  state: GameState,
  tyrant: UnitState,
): UnitState[] {
  if (tyrant.status !== 'battlefield') return [];
  const fighters = rawEligibleFighters(scenario, state, tyrant.owner);
  return fighters.filter(
    (u) =>
      u.id !== tyrant.id &&
      !u.fought &&
      !hasKeyword(scenario, u, 'HERO') &&
      hasKeyword(scenario, u, MAWTRIBES) &&
      hasKeyword(scenario, u, 'INFANTRY') &&
      unitsWithin(scenario, tyrant, u, COMBAT_RANGE) &&
      isUnitVisible(scenario, state, tyrant, u),
  );
}

const frameMentions = (frame: unknown, id: string): boolean => {
  const f = frame as { unit?: unknown; attacker?: unknown };
  return f.unit === id || f.attacker === id;
};

function askBrawlerguts(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'combat') return;
  for (const tyrant of armyUnitsCarrying(scenario, s, player, BRAWLERGUTS_ID)) {
    const st = readGut(s, player);
    if (!tyrant.fought || (st.brawlerAsked ?? []).includes(tyrant.id)) continue;
    // Just declared: its pile-in or its targets are still waiting.
    if (
      !s.stack.some((f) => (f.t === 'place' || f.t === 'targets') && frameMentions(f, tyrant.id))
    ) {
      continue;
    }
    const gut = gutState(s, player);
    gut.brawlerAsked = [...(gut.brawlerAsked ?? []), tyrant.id];
    const targets = brawlerTargets(scenario, s, tyrant);
    if (targets.length === 0) continue;
    pushPackChoice(ctx, {
      packId: OGOR_PACK_ID,
      player,
      key: BRAWLER_KEY,
      title: 'Brawlerguts',
      prompt: `Pick a friendly non-Hero Ogor Mawtribes Infantry unit within ${tyrant.name}'s combat range: it fights straight after ${tyrant.name}, adding 1 to its hit rolls for its combat attacks for the rest of the turn.`,
      options: targets.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [targets[0]!.id],
      data: { unit: tyrant.id },
    });
  }
}

export function answerBrawlerguts(
  ctx: Ctx,
  player: PlayerId,
  tyrantId: string,
  ids: readonly string[],
): void {
  const tyrant = ctx.s.units[tyrantId];
  const target = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (!tyrant || !target) return;
  if (!brawlerTargets(ctx.scenario, ctx.s, tyrant).some((u) => u.id === target.id)) {
    illegal('Pick a friendly non-Hero Ogor Mawtribes Infantry unit within combat range.');
  }
  gutState(ctx.s, player).brawler = { tyrant: tyrant.id, target: target.id };
  note(ctx, `Brawlerguts: ${target.name} will fight straight after ${tyrant.name}.`);
}

/** Once the Tyrant's Fight ability is resolved, the Brawlerguts target fights. */
function resolveBrawlerguts(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const pick = readGut(s, player).brawler;
  if (!pick) return;
  if (s.phase === 'combat' && s.stack.some((f) => frameMentions(f, pick.tyrant))) return;
  delete gutState(s, player).brawler;
  const target = s.units[pick.target];
  if (
    s.phase !== 'combat' ||
    !target ||
    target.fought ||
    !rawEligibleFighters(scenario, s, player).some((u) => u.id === target.id)
  ) {
    return;
  }
  target.fought = true;
  addEffect(s, {
    id: BRAWLER_HIT_ID,
    name: 'Brawlerguts',
    sourceUnit: pick.tyrant,
    targetUnit: target.id,
    owner: player,
    expires: 'turn',
  });
  note(ctx, `Brawlerguts: ${target.name} fights next (+1 to hit for its combat attacks).`);
  s.stack.push({ t: 'targets', unit: target.id, mode: 'fight' });
  if (pileInPrevented(s, target)) return;
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'pileIn',
    allowance: pileInDistance(ctx.scenario, ctx.s, target),
    dice: [],
  });
}

// Trogg-Guts, Once Per Turn (Army), Any Movement Phase.
registerAbility({ id: TROGG_GUTS_ID, name: 'Trogg-Guts', kind: 'activated', bsdata: true });
registerAbility({
  id: TROGG_WARD_ID,
  name: 'Trogg-Guts',
  kind: 'passive',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit && typeof eff.data?.ward === 'number' ? { ward: eff.data.ward } : {},
});

export function troggTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      isArmyUnit(scenario, u) &&
      hasKeyword(scenario, u, MAWTRIBES) &&
      whollyWithinAndVisible(scenario, state, unit, u, TROGG_RANGE),
  );
}

function useTroggGuts(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, TROGG_GUTS_ID);
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Trogg-Guts (3+)', dice: [die] });
  if (die < TROGG_TARGET) {
    note(ctx, `Trogg-Guts: ${unit.name}'s offering does not take.`);
    return;
  }
  const ward = hasKeyword(ctx.scenario, target, MAWSEEKERS) ? 5 : 6;
  addEffect(ctx.s, {
    id: TROGG_WARD_ID,
    name: `Trogg-Guts: Ward (${ward}+)`,
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
    data: { ward },
  });
  note(ctx, `Trogg-Guts: ${target.name} has Ward (${ward}+) until the start of your next turn.`);
}

// More Meat for the Pot..., Once Per Battle (Army), End of Any Turn: used as soon as it applies
// (I329).
registerAbility({
  id: MORE_MEAT_ID,
  name: 'More Meat for the Pot...',
  kind: 'activated',
  bsdata: true,
});

/** The Butcher whose combat attacks (or its manifestation's) made `attacker`'s attacks. */
function meatButcher(scenario: Scenario, state: GameState, attacker: UnitState) {
  const source =
    attacker.isManifestation && attacker.summonedBy ? state.units[attacker.summonedBy] : attacker;
  return source && carries(scenario, source, MORE_MEAT_ID) ? source : undefined;
}

function trackGutTurn(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.damage <= 0) continue;
    const attacker = s.units[ev.attacker];
    if (!attacker || attacker.owner !== player) continue;
    if (ev.mode === 'fight') {
      const butcher = meatButcher(scenario, s, attacker);
      if (butcher) {
        const gut = gutState(s, player);
        const hit = gut.meat?.[butcher.id] ?? [];
        if (!hit.includes(ev.target)) gut.meat = { ...gut.meat, [butcher.id]: [...hit, ev.target] };
      }
    } else if (carries(scenario, attacker, RAIN_OF_SCRAP_ID)) {
      const gut = gutState(s, player);
      const key = `${s.round}:${s.active}:${s.phase}`;
      if (gut.scrapPhase !== key) {
        gut.scrapPhase = key;
        gut.scrap = {};
      }
      const dealt = gut.scrap?.[attacker.id] ?? {};
      gut.scrap = {
        ...gut.scrap,
        [attacker.id]: { ...dealt, [ev.target]: (dealt[ev.target] ?? 0) + ev.damage },
      };
    }
  }
}

function useMoreMeat(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const st = readState(s, player);
  if ((st.once ?? []).includes(MORE_MEAT_ID)) return;
  const meat = readGut(s, player).meat ?? {};
  for (const butcher of armyOf(s, player)) {
    if (butcher.status === 'destroyed' || !carries(scenario, butcher, MORE_MEAT_ID)) continue;
    const destroyed = (meat[butcher.id] ?? []).some((id) => s.units[id]?.status === 'destroyed');
    if (!destroyed) continue;
    const state = stateOf(s, player);
    state.once = [...(state.once ?? []), MORE_MEAT_ID];
    butcher.powerLevelBonus = (butcher.powerLevelBonus ?? 0) + 1;
    note(ctx, `More Meat for the Pot...: ${butcher.name}'s power level goes up by 1.`);
    return;
  }
}

// Fill the Pot: the cauldron fills when an enemy unit that was in combat with the
// Slaughtermaster this turn is destroyed.
registerAbility({ id: FILL_THE_POT_ID, name: 'Fill the Pot', kind: 'passive', bsdata: true });

function updateCauldrons(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const masters = armyUnitsCarrying(scenario, s, player, FILL_THE_POT_ID);
  if (masters.length === 0 && !readGut(s, player).potFoes) return;
  for (const master of masters) {
    const gut = gutState(s, player);
    const foes = gut.potFoes?.[master.id] ?? [];
    if (!cauldronFilled(s, master) && foes.some((id) => s.units[id]?.status === 'destroyed')) {
      gut.cauldrons = [...(gut.cauldrons ?? []), master.id];
      note(ctx, `Fill the Pot: ${master.name}'s cauldron is filled with grisly remains.`);
    }
    const now = enemyUnitsInCombat(scenario, s, master).map((u) => u.id);
    const all = [...new Set([...foes, ...now])];
    if (all.length !== foes.length) gut.potFoes = { ...gut.potFoes, [master.id]: all };
  }
}

// Great Cauldron, Once Per Turn (Army), Any Hero Phase.
registerAbility({ id: GREAT_CAULDRON_ID, name: 'Great Cauldron', kind: 'activated', bsdata: true });
registerAbility({
  id: BLOODGRUEL_ID,
  name: 'Bloodgruel',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { ward: 5 } : {}),
});
registerAbility({
  id: SPINEMARROW_ID,
  name: 'Spinemarrow',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon): Weapon =>
    unit.id === eff.targetUnit && weapon.kind === 'melee'
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

export function cauldronTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  if (!cauldronFilled(state, unit)) return [];
  return unitsOf(state, unit.owner).filter(
    (u) =>
      isArmyUnit(scenario, u) &&
      hasKeyword(scenario, u, MAWSEEKERS) &&
      whollyWithinAndVisible(scenario, state, unit, u, CAULDRON_RANGE),
  );
}

function useGreatCauldron(ctx: Ctx, unit: UnitState, target: UnitState): void {
  const { scenario, s } = ctx;
  markArmyUsed(s, unit.owner, GREAT_CAULDRON_ID);
  const gut = gutState(s, unit.owner);
  gut.cauldrons = (gut.cauldrons ?? []).filter((id) => id !== unit.id);
  // The NPC's pick: Spinemarrow for a unit that will fight, else Bloodgruel.
  const fights =
    inCombat(scenario, s, target) ||
    (s.active === unit.owner &&
      (npcNearestEnemy(scenario, s, target)?.gap ?? Infinity) <= CAULDRON_RANGE);
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player: unit.owner,
    key: CAULDRON_KEY,
    title: 'Great Cauldron',
    prompt: `${unit.name}'s cauldron is now empty. Pick its effect on ${target.name} for the rest of the turn.`,
    options: [
      { id: 'bloodgruel', label: 'Bloodgruel', detail: 'Ward (5+).' },
      { id: 'spinemarrow', label: 'Spinemarrow', detail: '+1 Attacks for its melee weapons.' },
    ],
    min: 1,
    max: 1,
    defaults: [fights ? 'spinemarrow' : 'bloodgruel'],
    data: { unit: unit.id, target: target.id },
  });
}

export function useCauldronEffect(
  ctx: Ctx,
  player: PlayerId,
  unitId: string,
  targetId: string,
  pick: string,
): void {
  const target = ctx.s.units[targetId];
  if (!target || target.status !== 'battlefield') return;
  if (pick !== 'bloodgruel' && pick !== 'spinemarrow') illegal('Pick Bloodgruel or Spinemarrow.');
  const name = pick === 'bloodgruel' ? 'Bloodgruel' : 'Spinemarrow';
  addEffect(ctx.s, {
    id: pick === 'bloodgruel' ? BLOODGRUEL_ID : SPINEMARROW_ID,
    name,
    sourceUnit: unitId,
    targetUnit: target.id,
    owner: player,
    expires: 'turn',
  });
  note(
    ctx,
    pick === 'bloodgruel'
      ? `Great Cauldron (Bloodgruel): ${target.name} has Ward (5+) for the rest of the turn.`
      : `Great Cauldron (Spinemarrow): ${target.name}'s melee weapons get +1 Attacks this turn.`,
  );
}

// Torrent of Flame: +1 Damage for Fire Breath against Infantry.
registerAbility({
  id: TORRENT_OF_FLAME_ID,
  name: 'Torrent of Flame',
  kind: 'passive',
  bsdata: true,
  offenceModifiers: (_self, sit, scenario) =>
    sit.weapon.name.trim() === 'Fire Breath' && hasKeyword(scenario, sit.target, 'INFANTRY')
      ? [{ stat: 'damage', value: 1, source: 'Torrent of Flame' }]
      : [],
});

// Great Mawpot: Battlebroth, Vessel of the Gulping God (Your Hero Phase) and Throw 'Em In.
registerAbility({ id: BATTLEBROTH_ID, name: 'Battlebroth', kind: 'activated', bsdata: true });
registerAbility({
  id: VESSEL_ID,
  name: 'Vessel of the Gulping God',
  kind: 'activated',
  bsdata: true,
});
registerAbility({ id: THROW_EM_IN_ID, name: "Throw 'Em In", kind: 'passive', bsdata: true });
registerAbility({
  id: VESSEL_EFFECT_ID,
  name: 'Vessel of the Gulping God',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { castingBonus: 1 } : {}),
});

export function vesselTargets(scenario: Scenario, state: GameState, pot: UnitState) {
  if (!mawpotFull(state, pot.owner)) return [];
  return unitsOf(state, pot.owner).filter(
    (u) =>
      isArmyUnit(scenario, u) &&
      hasKeyword(scenario, u, MAWTRIBES) &&
      (profileOf(scenario, u).wizard ?? 0) > 0 &&
      whollyWithinAndVisible(scenario, state, pot, u, VESSEL_RANGE),
  );
}

export function battlebrothTargets(scenario: Scenario, state: GameState, pot: UnitState) {
  if (!mawpotFull(state, pot.owner)) return [];
  return unitsOf(state, pot.owner).filter(
    (u) =>
      isArmyUnit(scenario, u) && whollyWithinAndVisible(scenario, state, pot, u, BATTLEBROTH_RANGE),
  );
}

function useVessel(ctx: Ctx, pot: UnitState, target: UnitState): void {
  markUsed(pot, VESSEL_ID);
  addEffect(ctx.s, {
    id: VESSEL_EFFECT_ID,
    name: 'Vessel of the Gulping God',
    sourceUnit: pot.id,
    targetUnit: target.id,
    owner: pot.owner,
    expires: 'turn',
  });
  note(ctx, `Vessel of the Gulping God: +1 to ${target.name}'s casting rolls this turn.`);
}

function useBattlebroth(ctx: Ctx, pot: UnitState): void {
  const { scenario, s } = ctx;
  markUsed(pot, BATTLEBROTH_ID);
  for (const u of battlebrothTargets(scenario, s, pot)) {
    const heal = rollD3(ctx, pot.owner, `Battlebroth (${u.name})`);
    healUnit(ctx, u, heal, 'Battlebroth');
  }
  gutState(s, pot.owner).mawpotEmpty = true;
  note(ctx, 'Battlebroth: the Great Mawpot is now empty.');
}

/** Throw 'Em In: an enemy model slain within 12" of the empty Great Mawpot fills it (I331). */
function updateMawpot(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const pot = greatMawpotOf(scenario, s, player);
  if (!pot) return;
  const gut = gutState(s, player);
  if (gut.mawpotEmpty) {
    const near = new Set(gut.mawpotNear ?? []);
    const filled = ctx.events.some((ev) => {
      if (ev.t !== 'damage' || ev.slain <= 0) return false;
      const u = s.units[ev.unit];
      return (
        !!u &&
        u.owner !== player &&
        (near.has(u.id) ||
          (u.status === 'battlefield' && unitsWithin(scenario, pot, u, THROW_RANGE)))
      );
    });
    if (filled) {
      delete gut.mawpotEmpty;
      note(ctx, "Throw 'Em In: the Great Mawpot is full again.");
    }
  }
  const now = unitsOf(s, opponent(player))
    .filter((u) => unitsWithin(scenario, pot, u, THROW_RANGE))
    .map((u) => u.id);
  if ((gut.mawpotNear ?? []).join() !== now.join()) gut.mawpotNear = now;
}

// Arcane Contortions: kept up to date as effects on the units it covers, since visibility reads
// unit grants (I332).
registerAbility({
  id: ARCANE_CONTORTIONS_ID,
  name: 'Arcane Contortions',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: CONTORT_ENEMY_ID,
  name: 'Arcane Contortions',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { castingBonus: -1 } : {}),
});
registerAbility({
  id: CONTORT_FRIEND_ID,
  name: 'Arcane Contortions',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { castingBonus: 1 } : {}),
});

function updateContortions(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const seers = armyUnitsCarrying(scenario, s, player, ARCANE_CONTORTIONS_ID);
  const held = (s.effects ?? []).filter(
    (e) => (e.id === CONTORT_ENEMY_ID || e.id === CONTORT_FRIEND_ID) && e.owner === player,
  );
  if (seers.length === 0 && held.length === 0) return;
  const want = new Map<string, { id: string; source: string }>();
  for (const seer of seers) {
    for (const e of unitsOf(s, opponent(player))) {
      if (want.has(e.id) || !isWizardOrPriest(scenario, e)) continue;
      if (
        unitsWithin(scenario, seer, e, CONTORTIONS_RANGE) &&
        isUnitVisible(scenario, s, seer, e)
      ) {
        want.set(e.id, { id: CONTORT_ENEMY_ID, source: seer.id });
      }
    }
    for (const f of unitsOf(s, player)) {
      if (want.has(f.id) || (profileOf(scenario, f).wizard ?? 0) === 0) continue;
      if (!hasKeyword(scenario, f, MAWSEEKERS)) continue;
      if (whollyWithinAndVisible(scenario, s, seer, f, CONTORTIONS_RANGE)) {
        want.set(f.id, { id: CONTORT_FRIEND_ID, source: seer.id });
      }
    }
  }
  const stale = held.filter((e) => want.get(e.targetUnit)?.id !== e.id);
  if (stale.length > 0) s.effects = (s.effects ?? []).filter((e) => !stale.includes(e));
  for (const [target, w] of want) {
    if (held.some((e) => e.targetUnit === target && e.id === w.id)) continue;
    addEffect(s, {
      id: w.id,
      name: 'Arcane Contortions',
      sourceUnit: w.source,
      targetUnit: target,
      owner: player,
      expires: 'battle',
    });
  }
}

// Conduits of Gut Magic, Once Per Turn (Army), Any Hero Phase: the Wizard is picked when the
// ability is used, and its next non-Summon spell is measured from the Gutseers (I333).
registerAbility({
  id: CONDUITS_ID,
  name: 'Conduits of Gut Magic',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: CONDUIT_EFFECT_ID,
  name: 'Conduits of Gut Magic',
  kind: 'passive',
  effectSpellFrom: true,
});

export function conduitTargets(scenario: Scenario, state: GameState, seer: UnitState) {
  return unitsOf(state, seer.owner).filter(
    (u) =>
      u.id !== seer.id &&
      hasKeyword(scenario, u, MAWTRIBES) &&
      (profileOf(scenario, u).wizard ?? 0) > 0 &&
      !(state.effects ?? []).some((e) => e.id === CONDUIT_EFFECT_ID && e.targetUnit === u.id) &&
      whollyWithinAndVisible(scenario, state, seer, u, CONDUITS_RANGE),
  );
}

function useConduits(ctx: Ctx, seer: UnitState, wizard: UnitState): void {
  markArmyUsed(ctx.s, seer.owner, CONDUITS_ID);
  addEffect(ctx.s, {
    id: CONDUIT_EFFECT_ID,
    name: 'Conduits of Gut Magic',
    sourceUnit: seer.id,
    targetUnit: wizard.id,
    owner: seer.owner,
    expires: 'turn',
  });
  note(ctx, `Conduits of Gut Magic: ${wizard.name}'s next spell is measured from ${seer.name}.`);
}

// Personal Enforcers: Ward (5+) for the Ironguts and the Ogor Mawtribes Infantry Heroes within
// their combat range.
const enforcedHero = (scenario: Scenario, u: UnitState, owner: PlayerId): boolean =>
  u.owner === owner &&
  u.status === 'battlefield' &&
  hasKeyword(scenario, u, 'HERO') &&
  hasKeyword(scenario, u, 'INFANTRY') &&
  hasKeyword(scenario, u, MAWTRIBES);

registerAbility({
  id: PERSONAL_ENFORCERS_ID,
  name: 'Personal Enforcers',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario, state) => {
    if (unit.owner !== source.owner) return {};
    if (unit.id === source.id) {
      return unitsOf(state, source.owner).some(
        (h) =>
          h.id !== source.id &&
          enforcedHero(scenario, h, source.owner) &&
          unitsWithin(scenario, source, h, COMBAT_RANGE),
      )
        ? { ward: 5 }
        : {};
    }
    return enforcedHero(scenario, unit, source.owner) &&
      unitsWithin(scenario, source, unit, COMBAT_RANGE)
      ? { ward: 5 }
      : {};
  },
});

// Displays of Might and Gutless change who may use Bull Charge (`bullChargeTargets`).
registerAbility({
  id: DISPLAYS_OF_MIGHT_ID,
  name: 'Displays of Might',
  kind: 'activated',
  bsdata: true,
});
registerAbility({ id: GUTLESS_ID, name: 'Gutless', kind: 'passive', bsdata: true });

/** Whether `unit` may use Bull Charge now, given the army's uses this turn. */
function bullChargeOpen(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (carries(scenario, unit, GUTLESS_ID) || carries(scenario, unit, SABRES_GUTLESS_ID)) {
    return false;
  }
  if (!armyUsed(state, unit.owner, BULL_CHARGE_ID)) return true;
  return (
    carries(scenario, unit, DISPLAYS_OF_MIGHT_ID) &&
    !armyUsed(state, unit.owner, DISPLAYS_OF_MIGHT_ID)
  );
}

// Been There, Done That, Once Per Turn (Army): used against the first enemy spell or prayer that
// picks the Maneaters as a target each turn (I334).
registerAbility({
  id: BEEN_THERE_ID,
  name: 'Been There, Done That',
  kind: 'activated',
  bsdata: true,
  shrugsOffAbility: (ctx, self, source) => {
    if (source.owner === self.owner || armyUsed(ctx.s, self.owner, BEEN_THERE_ID)) return false;
    markArmyUsed(ctx.s, self.owner, BEEN_THERE_ID);
    const die = rollD6(ctx);
    ctx.events.push({
      t: 'roll',
      player: self.owner,
      label: 'Been There, Done That (4+)',
      dice: [die],
    });
    if (die < BEEN_THERE_TARGET) return false;
    note(ctx, `Been There, Done That: the ability has no effect on ${self.name}.`);
    return true;
  },
});

// Firing from the Belly, Once Per Turn (Army), Your Shooting Phase.
registerAbility({
  id: FIRING_FROM_THE_BELLY_ID,
  name: 'Firing from the Belly',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: FIRING_EFFECT_ID,
  name: 'Firing from the Belly',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.mode === 'shoot'
      ? [{ stat: 'hit', value: 1, source: 'Firing from the Belly' }]
      : [],
});

// Powder Gnoblars: tokens from the unit's starting models; each re-rolls 1 hit roll of 1 in a
// Shoot ability, and is removed after it if that attack misses (I335).
/** The unit's Powder Gnoblars left on the battlefield. */
export function powderGnoblars(scenario: Scenario, state: GameState, unit: UnitState): number {
  const start = POWDER_TOKENS * Math.floor(profileOf(scenario, unit).models.length / POWDER_PER);
  return Math.max(0, start - (readGut(state, unit.owner).powderLost?.[unit.id] ?? 0));
}

registerAbility({
  id: POWDER_GNOBLARS_ID,
  name: 'Powder Gnoblars',
  kind: 'passive',
  bsdata: true,
  hitOneRerolls: (self, scenario, state) =>
    Math.max(
      0,
      powderGnoblars(scenario, state, self) -
        (readGut(state, self.owner).powderShot?.[self.id]?.used ?? 0),
    ),
  afterHitOneRerolls: (ctx, self, rerolled, missed) => {
    const gut = gutState(ctx.s, self.owner);
    const so = gut.powderShot?.[self.id] ?? { used: 0, missed: 0 };
    gut.powderShot = {
      ...gut.powderShot,
      [self.id]: { used: so.used + rerolled, missed: so.missed + missed },
    };
  },
  afterShoot: (ctx, self) => {
    const shot = readGut(ctx.s, self.owner).powderShot?.[self.id];
    if (!shot) return;
    const gut = gutState(ctx.s, self.owner);
    gut.powderShot = Object.fromEntries(
      Object.entries(gut.powderShot ?? {}).filter(([id]) => id !== self.id),
    );
    if (shot.used > 0) {
      note(ctx, `Powder Gnoblars: ${self.name} re-rolled ${shot.used} hit roll(s) of 1.`);
    }
    if (shot.missed > 0) {
      gut.powderLost = {
        ...gut.powderLost,
        [self.id]: (gut.powderLost?.[self.id] ?? 0) + shot.missed,
      };
      note(ctx, `Powder Gnoblars: ${shot.missed} of ${self.name}'s Powder Gnoblars are removed.`);
    }
  },
});

// A Taste for the Arcane, Any Combat Phase: in the start-of-combat window (I336).
registerAbility({
  id: TASTE_FOR_THE_ARCANE_ID,
  name: 'A Taste for the Arcane',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: TASTE_EFFECT_ID,
  name: 'A Taste for the Arcane',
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
    return {
      ...weapon,
      abilities: [...weapon.abilities, { t: 'crit2Hits' }],
      abilityText: [...weapon.abilityText, 'Crit (2 Hits)'],
    };
  },
});

export function tasteAvailable(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    state.phase === 'combat' &&
    unit.status === 'battlefield' &&
    carries(scenario, unit, TASTE_FOR_THE_ARCANE_ID) &&
    !usedThisPhase(unit, TASTE_FOR_THE_ARCANE_ID) &&
    [...unitsOf(state, 0), ...unitsOf(state, 1)].some(
      (u) =>
        u.id !== unit.id &&
        isArmyUnit(scenario, u) &&
        isWizardOrPriest(scenario, u) &&
        unitsWithin(scenario, unit, u, TASTE_RANGE),
    )
  );
}

function useTaste(ctx: Ctx, unit: UnitState): void {
  markUsed(unit, TASTE_FOR_THE_ARCANE_ID);
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: 'A Taste for the Arcane (3+)',
    dice: [die],
  });
  if (die < TASTE_TARGET) return;
  addEffect(ctx.s, {
    id: TASTE_EFFECT_ID,
    name: 'A Taste for the Arcane',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `A Taste for the Arcane: ${unit.name}'s melee weapons have Crit (2 Hits) this turn.`);
}

// Nasty Traps and Tricks, Once Per Turn (Army), Any Charge Phase.
registerAbility({
  id: NASTY_TRAPS_ID,
  name: 'Nasty Traps and Tricks',
  kind: 'activated',
  bsdata: true,
});

function useNastyTraps(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, NASTY_TRAPS_ID);
  const roll = rollD3(ctx, unit.owner, 'Nasty Traps and Tricks (2+)');
  if (roll >= NASTY_TARGET) inflictMortalDamage(ctx, target, roll, 'Nasty Traps and Tricks');
}

// Obliterating Blast, Once Per Turn (Army), Your Shooting Phase: a Shoot ability, so the
// Ironblaster does not also shoot (I337).
registerAbility({
  id: OBLITERATING_BLAST_ID,
  name: 'Obliterating Blast',
  kind: 'activated',
  bsdata: true,
});

export function blastTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  if (unit.moved === 'run' || unit.moved === 'retreat' || unit.shot) return [];
  return unitsOf(state, opponent(unit.owner)).filter(
    (u) =>
      !profileOf(scenario, u).isFactionTerrain &&
      unitsWithin(scenario, unit, u, BLAST_RANGE) &&
      isUnitVisible(scenario, state, unit, u),
  );
}

/** The units the line between the closest points of `unit` and `target` passes across. */
export function collateralTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  target: UnitState,
): UnitState[] {
  let best: { gap: number; a: readonly [number, number]; b: readonly [number, number] } | null =
    null;
  for (const fa of unitFootprints(scenario, unit)) {
    for (const fb of unitFootprints(scenario, target)) {
      const c = footprintClosestPoints(fa, fb);
      if (!best || c.gap < best.gap) best = c;
    }
  }
  if (!best) return [];
  const { a, b } = best;
  return [...unitsOf(state, 0), ...unitsOf(state, 1)].filter(
    (u) =>
      u.id !== unit.id &&
      u.id !== target.id &&
      !profileOf(scenario, u).isFactionTerrain &&
      unitFootprints(scenario, u).some((fp) => segmentCrossesFootprint(fp, a, b)),
  );
}

function useBlast(ctx: Ctx, unit: UnitState, target: UnitState): void {
  const { scenario, s } = ctx;
  markArmyUsed(s, unit.owner, OBLITERATING_BLAST_ID);
  unit.shot = true;
  const collateral = collateralTargets(scenario, s, unit, target);
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: 'Obliterating Blast (3+)',
    dice: [die],
  });
  if (die < BLAST_TARGET) {
    note(ctx, `Obliterating Blast: ${unit.name}'s shot goes wide.`);
    return;
  }
  inflictMortalDamage(ctx, target, die, 'Obliterating Blast');
  for (const u of collateral) {
    const d3 = rollD3(ctx, unit.owner, `Obliterating Blast (${u.name})`);
    inflictMortalDamage(ctx, u, d3, 'Obliterating Blast');
  }
}

// Rain of Scrap, Once Per Turn (Army), Any Shooting Phase: offered in your shooting phase once
// the Scraplauncher has shot (I338).
registerAbility({ id: RAIN_OF_SCRAP_ID, name: 'Rain of Scrap', kind: 'activated', bsdata: true });
registerAbility({
  id: RAIN_SLOW_ID,
  name: 'Rain of Scrap',
  kind: 'passive',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit && typeof eff.data?.slow === 'number'
      ? { moveBonus: -eff.data.slow }
      : {},
});
registerAbility({
  id: RAIN_PIN_ID,
  name: 'Rain of Scrap',
  kind: 'passive',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit ? { cannotRun: true, cannotRetreat: true } : {},
});

/** Damage points the Scraplauncher's shooting attacks allocated to each target this phase. */
export function scrapDealt(state: GameState, unit: UnitState): { [target: string]: number } {
  const gut = readGut(state, unit.owner);
  if (gut.scrapPhase !== `${state.round}:${state.active}:${state.phase}`) return {};
  return gut.scrap?.[unit.id] ?? {};
}

export function rainTargets(state: GameState, unit: UnitState): UnitState[] {
  const dealt = scrapDealt(state, unit);
  return Object.keys(dealt)
    .map((id) => state.units[id])
    .filter((u): u is UnitState => !!u && u.status === 'battlefield' && (dealt[u.id] ?? 0) > 0);
}

function useRain(ctx: Ctx, unit: UnitState, target: UnitState): void {
  const { scenario, s } = ctx;
  markArmyUsed(s, unit.owner, RAIN_OF_SCRAP_ID);
  const x = scrapDealt(s, unit)[target.id] ?? 0;
  const slow = Math.min(x, Math.max(0, profileOf(scenario, target).move - 1));
  if (slow > 0) {
    addEffect(s, {
      id: RAIN_SLOW_ID,
      name: `Rain of Scrap: -${slow}" Move`,
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
      data: { slow },
    });
    note(ctx, `Rain of Scrap: ${target.name} has -${slow}" Move until your next turn.`);
  }
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Rain of Scrap (3+)', dice: [die] });
  if (die < RAIN_TARGET) return;
  addEffect(s, {
    id: RAIN_PIN_ID,
    name: 'Rain of Scrap: pinned',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  note(ctx, `Rain of Scrap: ${target.name} cannot Run or Retreat until your next turn.`);
}

/**
 * The activated OM6b and OM6c abilities: the phase they are used in, whether they are also
 * offered in the opponent's turn (after the active player finishes the phase), their targets
 * (null: not now; an empty list for an ability with no target) and what they do.
 */
interface GutActivated {
  id: string;
  name: string;
  phase: 'hero' | 'movement' | 'shooting' | 'charge' | 'combat';
  opponentsTurn?: boolean;
  needsTarget: boolean;
  targets: (scenario: Scenario, state: GameState, unit: UnitState) => UnitState[] | null;
  use: (ctx: Ctx, unit: UnitState, target: UnitState | undefined) => void;
}

const onceFree = (state: GameState, unit: UnitState, id: string): boolean =>
  !armyUsed(state, unit.owner, id);

const GUT_ACTIVATED: GutActivated[] = [
  {
    id: VESSEL_ID,
    name: 'Vessel of the Gulping God',
    phase: 'hero',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, VESSEL_ID) && !usedThisPhase(unit, VESSEL_ID)
        ? vesselTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useVessel(ctx, unit, target!),
  },
  {
    id: BATTLEBROTH_ID,
    name: 'Battlebroth',
    phase: 'hero',
    needsTarget: false,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, BATTLEBROTH_ID) &&
      !usedThisPhase(unit, BATTLEBROTH_ID) &&
      mawpotFull(state, unit.owner)
        ? []
        : null,
    use: (ctx, unit) => useBattlebroth(ctx, unit),
  },
  {
    id: CONDUITS_ID,
    name: 'Conduits of Gut Magic',
    phase: 'hero',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, CONDUITS_ID) && onceFree(state, unit, CONDUITS_ID)
        ? conduitTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useConduits(ctx, unit, target!),
  },
  {
    id: GREAT_CAULDRON_ID,
    name: 'Great Cauldron',
    phase: 'hero',
    opponentsTurn: true,
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, GREAT_CAULDRON_ID) && onceFree(state, unit, GREAT_CAULDRON_ID)
        ? cauldronTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useGreatCauldron(ctx, unit, target!),
  },
  {
    id: TROGG_GUTS_ID,
    name: 'Trogg-Guts',
    phase: 'movement',
    opponentsTurn: true,
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, TROGG_GUTS_ID) && onceFree(state, unit, TROGG_GUTS_ID)
        ? troggTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useTroggGuts(ctx, unit, target!),
  },
  {
    id: FIRING_FROM_THE_BELLY_ID,
    name: 'Firing from the Belly',
    phase: 'shooting',
    needsTarget: false,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, FIRING_FROM_THE_BELLY_ID) &&
      onceFree(state, unit, FIRING_FROM_THE_BELLY_ID) &&
      unit.moved === null &&
      !unit.setUpThisTurn &&
      !unit.shot
        ? []
        : null,
    use: (ctx, unit) => {
      markArmyUsed(ctx.s, unit.owner, FIRING_FROM_THE_BELLY_ID);
      addEffect(ctx.s, {
        id: FIRING_EFFECT_ID,
        name: 'Firing from the Belly',
        sourceUnit: unit.id,
        targetUnit: unit.id,
        owner: unit.owner,
        expires: 'turn',
      });
      note(ctx, `Firing from the Belly: +1 to hit for ${unit.name}'s shooting attacks this turn.`);
    },
  },
  {
    id: OBLITERATING_BLAST_ID,
    name: 'Obliterating Blast',
    phase: 'shooting',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, OBLITERATING_BLAST_ID) && onceFree(state, unit, OBLITERATING_BLAST_ID)
        ? blastTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useBlast(ctx, unit, target!),
  },
  {
    id: RAIN_OF_SCRAP_ID,
    name: 'Rain of Scrap',
    phase: 'shooting',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, RAIN_OF_SCRAP_ID) && onceFree(state, unit, RAIN_OF_SCRAP_ID)
        ? rainTargets(state, unit)
        : null,
    use: (ctx, unit, target) => useRain(ctx, unit, target!),
  },
  {
    id: NASTY_TRAPS_ID,
    name: 'Nasty Traps and Tricks',
    phase: 'charge',
    opponentsTurn: true,
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, NASTY_TRAPS_ID) && onceFree(state, unit, NASTY_TRAPS_ID)
        ? enemyUnitsInCombat(scenario, state, unit).filter((e) => e.charged)
        : null,
    use: (ctx, unit, target) => useNastyTraps(ctx, unit, target!),
  },
];

/** The targets of the activated ability `def` for `unit` now, or null when it cannot be used. */
function gutTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  def: GutActivated,
): UnitState[] | null {
  if (unit.status !== 'battlefield' || state.phase !== def.phase) return null;
  const targets = def.targets(scenario, state, unit);
  if (!targets || (def.needsTarget && targets.length === 0)) return null;
  return targets;
}

function gutUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || !ownMain(state, unit, decision, decision.phase)) return [];
  const out: UnitOption[] = [];
  for (const def of GUT_ACTIVATED) {
    const targets = gutTargets(scenario, state, unit, def);
    if (!targets) continue;
    out.push({
      t: 'ability',
      abilityId: def.id,
      name: def.name,
      kind: 'activated',
      targets: targets.map((u) => u.id),
    });
  }
  return out;
}

/** The activated abilities offered in the opponent's turn once it has finished `phase`. */
function gutReactions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player) return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    for (const def of GUT_ACTIVATED) {
      if (!def.opponentsTurn) continue;
      const targets = gutTargets(scenario, state, u, def);
      if (!targets) continue;
      out.push({
        ability: 'pack',
        abilityId: def.id,
        name: def.name,
        unit: u.id,
        cost: 0,
        targets: targets.map((t) => t.id),
      });
    }
  }
  return out;
}

/** The start-of-combat window: A Taste for the Arcane. */
function gutCombatWindowOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  return unitsOf(state, player)
    .filter((u) => tasteAvailable(scenario, state, u))
    .map((u) => ({
      ability: 'pack' as const,
      abilityId: TASTE_FOR_THE_ARCANE_ID,
      name: 'A Taste for the Arcane',
      unit: u.id,
      cost: 0,
    }));
}

/** Uses an OM6b or OM6c activated ability; false when `abilityId` is not one of them. */
function useGutAbility(ctx: Ctx, unitId: string, abilityId: string, targetId?: string): boolean {
  const { scenario, s } = ctx;
  if (abilityId === TASTE_FOR_THE_ARCANE_ID) {
    const unit = s.units[unitId];
    if (!unit || !tasteAvailable(scenario, s, unit)) {
      illegal('A Taste for the Arcane cannot be used now.');
    }
    useTaste(ctx, unit);
    return true;
  }
  const def =
    GUT_ACTIVATED.find((d) => d.id === abilityId) ?? BEAST_COMBAT.find((d) => d.id === abilityId);
  if (!def) return false;
  const unit = s.units[unitId];
  const targets = unit ? gutTargets(scenario, s, unit, def) : null;
  if (!unit || !targets) illegal(`${def.name} cannot be used now.`);
  let target: UnitState | undefined;
  if (def.needsTarget) {
    target = targets.find((u) => u.id === targetId);
    if (!target) illegal(`Pick a legal target for ${def.name}.`);
  }
  def.use(ctx, unit, target);
  return true;
}

/** OM6b and OM6c bookkeeping after every action and at the start of each phase. */
function updateGutbusters(ctx: Ctx, player: PlayerId): void {
  updateCauldrons(ctx, player);
  updateMawpot(ctx, player);
  updateContortions(ctx, player);
}

/** Clears OM6b's per-turn state. */
function resetGutTurn(ctx: Ctx, player: PlayerId): void {
  const g = readGut(ctx.s, player);
  if (!g.brawlerAsked && !g.brawler && !g.meat && !g.potFoes) return;
  const gut = gutState(ctx.s, player);
  delete gut.brawlerAsked;
  delete gut.brawler;
  delete gut.meat;
  delete gut.potFoes;
}

// ─── OM6d: the Beastclaw Raiders ──────────────────────────────────────────────────

export const FROSTLORD_STONEHORN_SKELETON_ID = '8fed-f7ce-eda5-ebd9';
export const FROSTLORD_STONEHORN_DAMAGED_ID = 'e18a-7ee6-3240-d7f4';
export const EARTH_SHATTERING_CHARGE_ID = 'ca37-732e-6739-65e5';
export const ENRAGED_ROAR_ID = '44bb-535d-e916-0b38';
export const HUSKARD_STONEHORN_DAMAGED_ID = 'f966-df5a-b463-5d8f';
export const HUSKARD_STONEHORN_SKELETON_ID = 'b772-aa70-7172-f460';
export const PRIMAL_BELLOW_ID = 'bccf-3dcb-8a3c-cb98';
export const FROSTLORD_THUNDERTUSK_DAMAGED_ID = '9513-e557-8a9d-8441';
export const BLESSED_OF_THE_OLD_ICE_ID = '296f-bf42-7edc-d487';
export const SWEEPING_TUSKS_ID = '62e8-c626-390a-f782';
export const SCOURGE_FROSTLORD_DAMAGED_ID = '2833-b219-8437-0f7f';
export const SNOW_PLOUGH_ID = '2ebd-54e4-9925-965e';
export const COLD_FURY_ID = '6837-849e-0bf3-6cc8';
export const HUSKARD_THUNDERTUSK_DAMAGED_ID = 'd449-a92a-160f-82f4';
export const WINTERS_CRUELTY_ID = '87f1-d976-66b3-8d04';
export const FREEZING_AURA_ID = 'c5e1-bb1c-3cf5-4ded';
export const STONEHORN_BEASTRIDERS_DAMAGED_ID = 'f460-f6d6-1391-ed7a';
export const STONEHORN_BEASTRIDERS_SKELETON_ID = '70ba-d81e-d125-6477';
export const STONEHORN_AVALANCHE_ID = '1750-b4b1-9817-221b';
export const THUNDERTUSK_BEASTRIDERS_DAMAGED_ID = '7e28-20b1-00ec-cb7e';
export const PLOUGH_THE_ICEPATH_ID = 'fb29-d25a-6e0a-a286';
export const CHILLING_ONSLAUGHT_ID = '6dbd-886e-7bcb-1579';
export const ALPHA_CAVALRY_ID = 'aedb-3fcf-b1c9-b703';
export const HUNTERS_OF_THE_FROZEN_WILDS_ID = '4659-aaed-5769-40f3';
export const SABRES_GUTLESS_ID = 'd1be-af8c-2a56-92e3';
export const BEAST_ID = '8e01-c681-8a44-8f44';
export const MASTERS_OF_AMBUSH_ID = 'b4f2-dae1-5bcb-a57a';
export const THE_HUNT_IS_ON_ID = '166-c7f0-b1cf-33e8';
export const BOUNDING_LEAPS_ID = '4725-1412-71e9-fefb';
export const ACCOMPLICES_ID = '0ea7-78e3-8719-5a26';
export const JUST_A_LITTLE_CLOSER_ID = '9700-5486-35bc-f5c9';
export const TRAPPED_ID = '39fe-f779-c3bb-b055';

const STONEHORN_WEAPON = "Stonehorn's Rock-hard Horns and Hooves";
const THUNDERTUSK_WEAPON = "Thundertusk's Colossal Tusks";
const ICE_BLAST = 'Ice Blast';
const FROST_SABRES = 'Frost Sabres';
const BLESSED_RANGE = 12;
const BLESSED_TARGET = 3;
const SWEEPING_TARGET = 5;
const AVALANCHE_TARGET = 3;
const AVALANCHE_UNIT_DAMAGE = 3;
const AVALANCHE_TERRAIN_DAMAGE = 6;
const BELLOW_TARGET = 4;
const BELLOW_CHARGED_BONUS = 2;
const FREEZING_TARGET = 3;
const CHILLING_TARGET = 4;
/** Snow Plough: a charge roll of this or less from combat does not count as a charge. */
const PLOUGH_CHARGE_MAX = 2;
const PLOUGH_RANGE = 6;
const HIDE_TERRAIN_RANGE = 3;
const HIDE_ENEMY_RANGE = 9;
const BEAST_MAX_CONTROL = 1;
const MASTERS_SABRES = 2;
const HUNT_EDGE_RANGE = 9;
const HUNT_SABRES_RANGE = 12;
const LEAP_DISTANCE = 3;
const ACCOMPLICE_TOKENS = 3;
const PLOUGH_KEY = 'ogorPloughTheIcepath';
const HUNT_KEY = 'ogorTheHuntIsOn';
const CLOSER_KEY = 'ogorJustALittleCloser';
const SNOW_PLOUGH_EFFECT_ID = `${SNOW_PLOUGH_ID}:plough`;
const BLESSED_EFFECT_ID = `${BLESSED_OF_THE_OLD_ICE_ID}:blessed`;
const PLOUGHED_EFFECT_ID = `${PLOUGH_THE_ICEPATH_ID}:ploughed`;
const BELLOW_CRIT_ID = `${PRIMAL_BELLOW_ID}:crit`;
const BELLOW_HIT_ID = `${PRIMAL_BELLOW_ID}:hit`;
const CHILLING_EFFECT_ID = `${CHILLING_ONSLAUGHT_ID}:hit`;
const FREEZING_EFFECT_ID = `${FREEZING_AURA_ID}:attacks`;
const CRUELTY_EFFECT_ID = `${WINTERS_CRUELTY_ID}:damage`;
const TRAPPED_EFFECT_ID = `${TRAPPED_ID}:trapped`;

/** The pack state OM6d adds (under the army's `OgorState`, as plain JSON). */
interface BeastState {
  /** Masters of Ambush: each Icebrow Hunter outflanking the prey, and the Frost Sabres with it. */
  outflank?: { [hunter: string]: string[] };
  /** Plough the Icepath: the Thundertusks asked this turn (`round:player`). */
  ploughTurn?: string;
  ploughAsked?: string[];
  /**
   * Plough the Icepath: the Thundertusk moving, the units it could carry (where it started) and
   * the move's kind; once asked, `asked`; once a unit is picked, the unit being set up again.
   */
  plough?: { by: string; candidates?: string[]; reason?: string; asked?: boolean; unit?: string };
  /** Winter's Cruelty: damage this phase (`round:player:phase`) by each unit's Ice Blast. */
  icePhase?: string;
  ice?: { [unit: string]: { [target: string]: number } };
  /** Trapped!: enemy units each Mantrapper's shooting attacks damaged this turn (`round:player`). */
  trapTurn?: string;
  trapped?: { [unit: string]: string[] };
  /** Mantrapper's Accomplices: tokens next to enemy units, and tokens removed, per Mantrapper. */
  accomplices?: { [mantrapper: string]: { on: { [enemy: string]: number }; lost: number } };
}

const beastState = (s: GameState, player: PlayerId): BeastState =>
  stateOf(s, player) as unknown as BeastState;
const readBeast = (s: GameState, player: PlayerId): BeastState =>
  readState(s, player) as unknown as BeastState;

const isCompanion = (weapon: Weapon): boolean => weapon.abilities.some((a) => a.t === 'companion');

/** The warscroll itself has the ability (a cheap check for the per-damage hooks). */
const onWarscroll = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  profileOf(scenario, unit).abilities.some((a) => a.id === id);

// Battle Damaged: Stonehorns are Attacks 4, Thundertusks Attacks 2, at 10+ damage points.
for (const id of [
  FROSTLORD_STONEHORN_DAMAGED_ID,
  HUSKARD_STONEHORN_DAMAGED_ID,
  STONEHORN_BEASTRIDERS_DAMAGED_ID,
]) {
  registerAbility(battleDamaged(id, STONEHORN_WEAPON, 4));
}
for (const id of [
  FROSTLORD_THUNDERTUSK_DAMAGED_ID,
  SCOURGE_FROSTLORD_DAMAGED_ID,
  HUSKARD_THUNDERTUSK_DAMAGED_ID,
  THUNDERTUSK_BEASTRIDERS_DAMAGED_ID,
]) {
  registerAbility(battleDamaged(id, THUNDERTUSK_WEAPON, 2));
}

// Stone Skeleton: the first damage point allocated to the unit in each phase is ignored.
for (const id of [
  FROSTLORD_STONEHORN_SKELETON_ID,
  HUSKARD_STONEHORN_SKELETON_ID,
  STONEHORN_BEASTRIDERS_SKELETON_ID,
]) {
  registerAbility({
    id,
    name: 'Stone Skeleton',
    kind: 'passive',
    bsdata: true,
    ignoresFirstDamage: (scenario, _state, unit) => onWarscroll(scenario, unit, id),
  });
}

// Enraged Roar: one effect for the army; +1 Attacks for the Companion weapons of other friendly
// Ogor Mawtribes units within the combat range of a damaged Frostlord on Stonehorn (once, I340).
registerAbility({
  id: ENRAGED_ROAR_ID,
  name: 'Enraged Roar',
  kind: 'passive',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon, scenario, state) => {
    if (unit.owner !== eff.owner || unit.status !== 'battlefield' || !isCompanion(weapon)) {
      return weapon;
    }
    if (!hasKeyword(scenario, unit, MAWTRIBES)) return weapon;
    const roaring = unitsOf(state, unit.owner).some(
      (f) =>
        f.id !== unit.id &&
        isDamaged(f) &&
        carries(scenario, f, ENRAGED_ROAR_ID) &&
        unitsWithin(scenario, f, unit, COMBAT_RANGE),
    );
    return roaring
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon;
  },
});

// Cold Fury, Reaction to the unit's Eruption of Fury: always used (it only helps), so the unit's
// Eruption of Fury deals 3 per 6 and 1 per 1 (I341).
registerAbility({
  id: COLD_FURY_ID,
  name: 'Cold Fury',
  kind: 'activated',
  bsdata: true,
  passiveGrants: () => ({ coldFury: true }),
});

// Alpha Cavalry: Charge (+1 Damage) has no effect on attacks that target the unit.
registerAbility({
  id: ALPHA_CAVALRY_ID,
  name: 'Alpha Cavalry',
  kind: 'passive',
  bsdata: true,
  defenceModifiers: (_self, sit) => {
    const charge = chargeDamage(sit.weapon, sit.attacker);
    return charge > 0
      ? [{ stat: 'damage', value: -charge, source: 'Alpha Cavalry', appliesToCompanion: true }]
      : [];
  },
});

// Hunters of the Frozen Wilds and Beast: an effect on each Frost Sabres unit (I342).
registerAbility({
  id: HUNTERS_OF_THE_FROZEN_WILDS_ID,
  name: 'Hunters of the Frozen Wilds',
  kind: 'passive',
  bsdata: true,
  effectHidesUnit: (eff, _attacker, target, scenario, state) =>
    target.id === eff.targetUnit && frozenWildsHidden(scenario, state, target),
});
registerAbility({
  id: BEAST_ID,
  name: 'Beast',
  kind: 'passive',
  bsdata: true,
  effectMaxControlScore: (eff, unit) =>
    unit.id === eff.targetUnit ? BEAST_MAX_CONTROL : undefined,
});
registerAbility({ id: SABRES_GUTLESS_ID, name: 'Gutless', kind: 'passive', bsdata: true });

/** Within 3" of a terrain feature and more than 9" from all enemy units. */
export function frozenWildsHidden(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  if (
    unitsOf(state, opponent(unit.owner)).some((e) =>
      unitsWithin(scenario, e, unit, HIDE_ENEMY_RANGE),
    )
  ) {
    return false;
  }
  return terrainFeatures(scenario, state).some((f) =>
    nearFeature(scenario, unit, f, HIDE_TERRAIN_RANGE),
  );
}

/** Lays the effects that carry the army's Beastclaw passives (Enraged Roar, Frost Sabres). */
function ensureBeastclawEffects(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const has = (unit: UnitState, id: string): boolean =>
    effectsOnUnit(s, unit.id).some((e) => e.id === id);
  const lay = (unit: UnitState, id: string, name: string): void => {
    if (has(unit, id)) return;
    addEffect(s, {
      id,
      name,
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: player,
      expires: 'battle',
    });
  };
  for (const u of armyOf(s, player)) {
    if (u.status === 'destroyed') continue;
    if (onWarscroll(scenario, u, HUNTERS_OF_THE_FROZEN_WILDS_ID)) {
      lay(u, HUNTERS_OF_THE_FROZEN_WILDS_ID, 'Hunters of the Frozen Wilds');
    }
    if (onWarscroll(scenario, u, BEAST_ID)) lay(u, BEAST_ID, 'Beast');
  }
  const roar = (s.effects ?? []).some((e) => e.id === ENRAGED_ROAR_ID && e.owner === player);
  if (!roar) {
    const frostlord = armyOf(s, player).find((u) => onWarscroll(scenario, u, ENRAGED_ROAR_ID));
    if (frostlord) lay(frostlord, ENRAGED_ROAR_ID, 'Enraged Roar');
  }
}

// ─── OM6d: activated abilities in a phase ───

registerAbility({
  id: EARTH_SHATTERING_CHARGE_ID,
  name: 'Earth-Shattering Charge',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: STONEHORN_AVALANCHE_ID,
  name: 'Stonehorn Avalanche',
  kind: 'activated',
  bsdata: true,
});
registerAbility({ id: SWEEPING_TUSKS_ID, name: 'Sweeping Tusks', kind: 'activated', bsdata: true });
registerAbility({
  id: BLESSED_OF_THE_OLD_ICE_ID,
  name: 'Blessed of the Old Ice',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: BLESSED_EFFECT_ID,
  name: 'Blessed of the Old Ice',
  kind: 'passive',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit
      ? { runAndShoot: true, runAndCharge: true, retreatAndShoot: true, retreatAndCharge: true }
      : {},
});
registerAbility({ id: SNOW_PLOUGH_ID, name: 'Snow Plough', kind: 'activated', bsdata: true });
registerAbility({
  id: SNOW_PLOUGH_EFFECT_ID,
  name: 'Snow Plough',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { chargeInCombat: true } : {}),
});
registerAbility({
  id: WINTERS_CRUELTY_ID,
  name: "Winter's Cruelty",
  kind: 'activated',
  bsdata: true,
});
// -1 Damage for the target's weapons; a fixed Damage characteristic stays at 1 or more (as I226).
registerAbility({
  id: CRUELTY_EFFECT_ID,
  name: "Winter's Cruelty",
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) => {
    if (unit.id !== eff.targetUnit) return weapon;
    const { n, plus } = weapon.damage;
    return {
      ...weapon,
      damage: { ...weapon.damage, plus: n === 0 ? Math.max(1, plus - 1) : plus - 1 },
    };
  },
});
registerAbility({ id: TRAPPED_ID, name: 'Trapped!', kind: 'activated', bsdata: true });
registerAbility({
  id: TRAPPED_EFFECT_ID,
  name: 'Trapped!',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { chargeDiceFewer: 1 } : {}),
  effectRemovesKeywords: ['FLY'],
});

/** Whether `unit` used Bull Charge this turn (Earth-Shattering Charge, Stonehorn Avalanche). */
const usedBullCharge = (unit: UnitState): boolean => usedThisPhase(unit, BULL_CHARGE_ID);

/** The targets of Earth-Shattering Charge: visible enemy units within 1" of a unit that charged. */
export function shatteringTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  if (!unit.charged || usedBullCharge(unit)) return [];
  return enemyUnitsInCombat(scenario, state, unit).filter((e) =>
    isUnitVisible(scenario, state, unit, e),
  );
}

function useShatteringCharge(ctx: Ctx, unit: UnitState, target: UnitState): void {
  const { scenario, s } = ctx;
  markArmyUsed(s, unit.owner, EARTH_SHATTERING_CHARGE_ID);
  markUsed(unit, EARTH_SHATTERING_CHARGE_ID);
  inflictMortalDamage(
    ctx,
    target,
    rollD3(ctx, unit.owner, 'Earth-Shattering Charge'),
    'Earth-Shattering Charge',
  );
  const dice = d6s(ctx, 2);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Earth-Shattering Charge (2D6)', dice });
  if (unit.status !== 'battlefield') return;
  // It must end the move in combat with the target, or, once the target is gone, with each enemy
  // unit it is still in combat with (I343).
  const stay =
    target.status === 'battlefield'
      ? [target.id]
      : enemyUnitsInCombat(scenario, s, unit).map((e) => e.id);
  if (stay.length === 0) {
    note(
      ctx,
      `Earth-Shattering Charge: ${unit.name} is in combat with no enemy unit and stays put.`,
    );
    return;
  }
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: dice[0]! + dice[1]!,
    dice: [],
    extraMove: true,
    throughCombat: true,
    stayInCombatWith: stay,
  });
}

/** Stonehorn Avalanche: enemy units (and enemy faction terrain) in combat with a unit that charged. */
export function avalancheTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  if (!unit.charged || usedBullCharge(unit)) return [];
  return enemiesWithin(scenario, state, unit, COMBAT_RANGE, true);
}

function useAvalanche(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, STONEHORN_AVALANCHE_ID);
  markUsed(unit, STONEHORN_AVALANCHE_ID);
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: 'Stonehorn Avalanche (3+)',
    dice: [die],
  });
  if (die < AVALANCHE_TARGET) return;
  const terrain = profileOf(ctx.scenario, target).isFactionTerrain;
  inflictMortalDamage(
    ctx,
    target,
    terrain ? AVALANCHE_TERRAIN_DAMAGE : AVALANCHE_UNIT_DAMAGE,
    'Stonehorn Avalanche',
  );
}

function useSweepingTusks(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, SWEEPING_TUSKS_ID);
  markUsed(unit, SWEEPING_TUSKS_ID);
  const dice = d6s(ctx, target.models.filter((m) => m.alive).length);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Sweeping Tusks (5+)', dice });
  const mortal = dice.filter((d) => d >= SWEEPING_TARGET).length;
  if (mortal > 0) inflictMortalDamage(ctx, target, mortal, 'Sweeping Tusks');
}

/** Blessed of the Old Ice: visible friendly Ogor Mawtribes units wholly within 12" (itself too). */
export function blessedTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      hasKeyword(scenario, u, MAWTRIBES) &&
      isArmyUnit(scenario, u) &&
      (u.id === unit.id || whollyWithinAndVisible(scenario, state, unit, u, BLESSED_RANGE)),
  );
}

function useBlessed(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, BLESSED_OF_THE_OLD_ICE_ID);
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: 'Blessed of the Old Ice (3+)',
    dice: [die],
  });
  if (die < BLESSED_TARGET) return;
  addEffect(ctx.s, {
    id: BLESSED_EFFECT_ID,
    name: 'Blessed of the Old Ice',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(
    ctx,
    `Blessed of the Old Ice: ${target.name} can shoot and charge after a run or retreat this turn.`,
  );
}

function useSnowPlough(ctx: Ctx, unit: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, SNOW_PLOUGH_ID);
  markUsed(unit, SNOW_PLOUGH_ID);
  addEffect(ctx.s, {
    id: SNOW_PLOUGH_EFFECT_ID,
    name: 'Snow Plough',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Snow Plough: ${unit.name} can charge this turn even though it is in combat.`);
}

/** After a charge from combat with Snow Plough: a charge roll of 2 or less is not a charge (I344). */
function settleSnowPlough(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const effects = (s.effects ?? []).filter(
    (e) => e.id === SNOW_PLOUGH_EFFECT_ID && e.owner === player,
  );
  for (const eff of effects) {
    const unit = s.units[eff.targetUnit];
    if (!unit?.chargeDeclared) continue;
    const pending = s.stack.some(
      (f) =>
        (f.t === 'place' && f.unit === unit.id && f.reason === 'charge') ||
        (f.t === 'chargeRoll' && f.unit === unit.id),
    );
    if (pending) continue;
    const roll = readState(s, player).chargeRolls?.[unit.id];
    if (unit.charged && roll !== undefined && roll <= PLOUGH_CHARGE_MAX) {
      unit.charged = false;
      note(
        ctx,
        `Snow Plough: a charge roll of ${roll}, so ${unit.name} does not count as having charged.`,
      );
    }
    s.effects = (s.effects ?? []).filter((e) => e !== eff);
  }
}

/** Winter's Cruelty: visible enemy units the unit's Ice Blast allocated damage points to this phase. */
export function crueltyDealt(state: GameState, unit: UnitState): { [target: string]: number } {
  const b = readBeast(state, unit.owner);
  if (b.icePhase !== `${state.round}:${state.active}:${state.phase}`) return {};
  return b.ice?.[unit.id] ?? {};
}

export function crueltyTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  const dealt = crueltyDealt(state, unit);
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) => (dealt[e.id] ?? 0) > 0 && isUnitVisible(scenario, state, unit, e),
  );
}

function useCruelty(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, WINTERS_CRUELTY_ID);
  const dealt = crueltyDealt(ctx.s, unit)[target.id] ?? 0;
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Winter's Cruelty (${dealt} or less)`,
    dice: [die],
  });
  if (die > dealt) return;
  addEffect(ctx.s, {
    id: CRUELTY_EFFECT_ID,
    name: "Winter's Cruelty",
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  note(ctx, `Winter's Cruelty: -1 Damage for ${target.name}'s weapons until your next turn.`);
}

/** Trapped!: enemy units on the battlefield that the Mantrapper's shooting damaged this turn. */
export function trappedTargets(state: GameState, unit: UnitState): UnitState[] {
  const b = readBeast(state, unit.owner);
  if (b.trapTurn !== turnKey(state)) return [];
  return (b.trapped?.[unit.id] ?? [])
    .map((id) => state.units[id])
    .filter((u): u is UnitState => u?.status === 'battlefield');
}

/** Friendly Mantrapper accomplices next to the enemy unit `target`. */
export function accomplicesOn(state: GameState, player: PlayerId, target: string): number {
  return Object.values(readBeast(state, player).accomplices ?? {}).reduce(
    (n, a) => n + (a.on[target] ?? 0),
    0,
  );
}

/** The accomplices next to the Mantrapper itself. */
export function accomplicesHome(state: GameState, mantrapper: UnitState): number {
  const a = readBeast(state, mantrapper.owner).accomplices?.[mantrapper.id];
  if (!a) return ACCOMPLICE_TOKENS;
  const placed = Object.values(a.on).reduce((n, k) => n + k, 0);
  return Math.max(0, ACCOMPLICE_TOKENS - placed - a.lost);
}

function useTrapped(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, TRAPPED_ID);
  const die = rollD6(ctx);
  const tokens = accomplicesOn(ctx.s, unit.owner, target.id);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Trapped! (-${tokens}, below Save ${profileOf(ctx.scenario, target).save}+)`,
    dice: [die],
  });
  if (die - tokens >= profileOf(ctx.scenario, target).save) return;
  addEffect(ctx.s, {
    id: TRAPPED_EFFECT_ID,
    name: 'Trapped!',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  note(
    ctx,
    `Trapped!: ${target.name} rolls 1 fewer charge dice and does not have Fly until your next turn.`,
  );
}

GUT_ACTIVATED.push(
  {
    id: EARTH_SHATTERING_CHARGE_ID,
    name: 'Earth-Shattering Charge',
    phase: 'charge',
    opponentsTurn: true,
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, EARTH_SHATTERING_CHARGE_ID) &&
      onceFree(state, unit, EARTH_SHATTERING_CHARGE_ID)
        ? shatteringTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useShatteringCharge(ctx, unit, target!),
  },
  {
    id: STONEHORN_AVALANCHE_ID,
    name: 'Stonehorn Avalanche',
    phase: 'charge',
    opponentsTurn: true,
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, STONEHORN_AVALANCHE_ID) &&
      onceFree(state, unit, STONEHORN_AVALANCHE_ID)
        ? avalancheTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useAvalanche(ctx, unit, target!),
  },
  {
    id: SWEEPING_TUSKS_ID,
    name: 'Sweeping Tusks',
    phase: 'movement',
    opponentsTurn: true,
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, SWEEPING_TUSKS_ID) && onceFree(state, unit, SWEEPING_TUSKS_ID)
        ? enemyUnitsInCombat(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useSweepingTusks(ctx, unit, target!),
  },
  {
    id: BLESSED_OF_THE_OLD_ICE_ID,
    name: 'Blessed of the Old Ice',
    phase: 'movement',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, BLESSED_OF_THE_OLD_ICE_ID) &&
      onceFree(state, unit, BLESSED_OF_THE_OLD_ICE_ID)
        ? blessedTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useBlessed(ctx, unit, target!),
  },
  {
    id: SNOW_PLOUGH_ID,
    name: 'Snow Plough',
    phase: 'charge',
    needsTarget: false,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, SNOW_PLOUGH_ID) &&
      onceFree(state, unit, SNOW_PLOUGH_ID) &&
      !unit.chargeDeclared &&
      inCombat(scenario, state, unit)
        ? []
        : null,
    use: (ctx, unit) => useSnowPlough(ctx, unit),
  },
  {
    id: WINTERS_CRUELTY_ID,
    name: "Winter's Cruelty",
    phase: 'shooting',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, WINTERS_CRUELTY_ID) && onceFree(state, unit, WINTERS_CRUELTY_ID)
        ? crueltyTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useCruelty(ctx, unit, target!),
  },
  {
    id: TRAPPED_ID,
    name: 'Trapped!',
    phase: 'shooting',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, TRAPPED_ID) && onceFree(state, unit, TRAPPED_ID)
        ? trappedTargets(state, unit)
        : null,
    use: (ctx, unit, target) => useTrapped(ctx, unit, target!),
  },
);

// ─── OM6d: the start-of-combat window (I114) ───

registerAbility({ id: PRIMAL_BELLOW_ID, name: 'Primal Bellow', kind: 'activated', bsdata: true });
registerAbility({
  id: BELLOW_CRIT_ID,
  name: 'Primal Bellow',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon): Weapon =>
    unit.id !== eff.targetUnit ||
    !isCompanion(weapon) ||
    weapon.abilities.some((a) => a.t === 'crit2Hits')
      ? weapon
      : {
          ...weapon,
          abilities: [...weapon.abilities, { t: 'crit2Hits' }],
          abilityText: [...weapon.abilityText, 'Crit (2 Hits)'],
        },
});
registerAbility({
  id: BELLOW_HIT_ID,
  name: 'Primal Bellow',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit ? [{ stat: 'hit', value: -1, source: 'Primal Bellow' }] : [],
});
registerAbility({
  id: CHILLING_ONSLAUGHT_ID,
  name: 'Chilling Onslaught',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: CHILLING_EFFECT_ID,
  name: 'Chilling Onslaught',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: -1, source: 'Chilling Onslaught' }]
      : [],
});
registerAbility({ id: FREEZING_AURA_ID, name: 'Freezing Aura', kind: 'activated', bsdata: true });
// -1 Attacks for the target's melee weapons; a fixed Attacks characteristic stays at 1 or more (I226).
registerAbility({
  id: FREEZING_EFFECT_ID,
  name: 'Freezing Aura',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) => {
    if (unit.id !== eff.targetUnit || weapon.kind !== 'melee') return weapon;
    const { n, plus } = weapon.attacks;
    return {
      ...weapon,
      attacks: { ...weapon.attacks, plus: n === 0 ? Math.max(1, plus - 1) : plus - 1 },
    };
  },
});
registerAbility({ id: BOUNDING_LEAPS_ID, name: 'Bounding Leaps', kind: 'activated', bsdata: true });

/** Primal Bellow: friendly Ogor Mawtribes units within combat range (itself first), enemies in combat. */
export function bellowTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  const friends = unitsOf(state, unit.owner).filter(
    (u) =>
      hasKeyword(scenario, u, MAWTRIBES) &&
      isArmyUnit(scenario, u) &&
      (u.id === unit.id || unitsWithin(scenario, unit, u, COMBAT_RANGE)),
  );
  friends.sort((a, b) => (a.id === unit.id ? -1 : b.id === unit.id ? 1 : 0));
  return [...friends, ...enemiesToPick(scenario, state, unit)];
}

function addTurnEffect(ctx: Ctx, id: string, name: string, unit: UnitState, target: UnitState) {
  addEffect(ctx.s, {
    id,
    name,
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
}

function useBellow(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, PRIMAL_BELLOW_ID);
  markUsed(unit, PRIMAL_BELLOW_ID);
  const die = rollD6(ctx);
  const bonus = unit.charged ? BELLOW_CHARGED_BONUS : 0;
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Primal Bellow (4+${bonus ? ', +2 charged' : ''})`,
    dice: [die],
  });
  if (die + bonus < BELLOW_TARGET) return;
  if (target.owner === unit.owner) {
    addTurnEffect(ctx, BELLOW_CRIT_ID, 'Primal Bellow', unit, target);
    note(ctx, `Primal Bellow: ${target.name}'s Companion weapons have Crit (2 Hits) this turn.`);
  } else {
    addTurnEffect(ctx, BELLOW_HIT_ID, 'Primal Bellow', unit, target);
    note(ctx, `Primal Bellow: -1 to hit for ${target.name}'s attacks this turn.`);
  }
}

function useRollEffect(
  ctx: Ctx,
  unit: UnitState,
  target: UnitState,
  id: string,
  name: string,
  needs: number,
  effectId: string,
  text: string,
): void {
  markArmyUsed(ctx.s, unit.owner, id);
  markUsed(unit, id);
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: `${name} (${needs}+)`, dice: [die] });
  if (die < needs) return;
  addTurnEffect(ctx, effectId, name, unit, target);
  note(ctx, `${name}: ${text.replace('{target}', target.name)}`);
}

function useBoundingLeaps(ctx: Ctx, unit: UnitState): void {
  const { scenario, s } = ctx;
  markArmyUsed(s, unit.owner, BOUNDING_LEAPS_ID);
  // As Smash and Grab: a unit in combat stays in combat with the units it is in combat with (I345).
  const engaged = enemiesInCombat(scenario, s, unit).map((e) => e.id);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: LEAP_DISTANCE,
    dice: [],
    extraMove: true,
    throughCombat: true,
    ...(engaged.length > 0 ? { stayInCombatWith: engaged } : {}),
  });
}

/** The start-of-combat abilities of OM6d ("Any Combat Phase"; Bounding Leaps: the enemy's). */
const BEAST_COMBAT: GutActivated[] = [
  {
    id: PRIMAL_BELLOW_ID,
    name: 'Primal Bellow',
    phase: 'combat',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, PRIMAL_BELLOW_ID) && onceFree(state, unit, PRIMAL_BELLOW_ID)
        ? bellowTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useBellow(ctx, unit, target!),
  },
  {
    id: FREEZING_AURA_ID,
    name: 'Freezing Aura',
    phase: 'combat',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, FREEZING_AURA_ID) &&
      onceFree(state, unit, FREEZING_AURA_ID) &&
      !unit.charged
        ? enemiesToPick(scenario, state, unit)
        : null,
    use: (ctx, unit, target) =>
      useRollEffect(
        ctx,
        unit,
        target!,
        FREEZING_AURA_ID,
        'Freezing Aura',
        FREEZING_TARGET,
        FREEZING_EFFECT_ID,
        "-1 Attacks for {target}'s melee weapons this turn.",
      ),
  },
  {
    id: CHILLING_ONSLAUGHT_ID,
    name: 'Chilling Onslaught',
    phase: 'combat',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, CHILLING_ONSLAUGHT_ID) &&
      onceFree(state, unit, CHILLING_ONSLAUGHT_ID) &&
      unit.charged
        ? enemiesToPick(scenario, state, unit)
        : null,
    use: (ctx, unit, target) =>
      useRollEffect(
        ctx,
        unit,
        target!,
        CHILLING_ONSLAUGHT_ID,
        'Chilling Onslaught',
        CHILLING_TARGET,
        CHILLING_EFFECT_ID,
        "-1 to hit for {target}'s attacks this turn.",
      ),
  },
  {
    id: BOUNDING_LEAPS_ID,
    name: 'Bounding Leaps',
    phase: 'combat',
    needsTarget: false,
    targets: (scenario, state, unit) =>
      state.active !== unit.owner &&
      carries(scenario, unit, BOUNDING_LEAPS_ID) &&
      onceFree(state, unit, BOUNDING_LEAPS_ID)
        ? []
        : null,
    use: (ctx, unit) => useBoundingLeaps(ctx, unit),
  },
];

function beastCombatWindowOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    for (const def of BEAST_COMBAT) {
      const targets = gutTargets(scenario, state, u, def);
      if (!targets) continue;
      out.push({
        ability: 'pack',
        abilityId: def.id,
        name: def.name,
        unit: u.id,
        cost: 0,
        targets: targets.map((t) => t.id),
      });
    }
  }
  return out;
}

// ─── OM6d: Plough the Icepath ───

registerAbility({
  id: PLOUGH_THE_ICEPATH_ID,
  name: 'Plough the Icepath',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: PLOUGHED_EFFECT_ID,
  name: 'Plough the Icepath',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { cannotCharge: true } : {}),
});

/** Friendly Ogor Mawtribes Infantry units Plough the Icepath can carry with `tusk`. */
export function ploughTargets(scenario: Scenario, state: GameState, tusk: UnitState): UnitState[] {
  return unitsOf(state, tusk.owner).filter(
    (u) =>
      u.id !== tusk.id &&
      hasKeyword(scenario, u, MAWTRIBES) &&
      hasKeyword(scenario, u, 'INFANTRY') &&
      !profileOf(scenario, u).reinforced &&
      !u.setUpThisTurn &&
      unitWhollyWithin(scenario, tusk, u, PLOUGH_RANGE) &&
      // Fetters of Blood: it cannot be removed to be set up elsewhere.
      !unitGrants(scenario, state, u).cannotBeSetUpElsewhere,
  );
}

/**
 * When a Thundertusk Beastriders unit declares a move, run or retreat in your movement phase:
 * the units it could carry, measured where it starts (I346).
 */
function notePloughMove(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'movement' || s.active !== player) return;
  if (armyUsed(s, player, PLOUGH_THE_ICEPATH_ID) || readBeast(s, player).plough) return;
  const top = s.stack[s.stack.length - 1];
  if (top?.t !== 'place' || top.extraMove) return;
  if (top.reason !== 'normal' && top.reason !== 'run' && top.reason !== 'retreat') return;
  const tusk = s.units[top.unit];
  if (!tusk || tusk.owner !== player || !carries(scenario, tusk, PLOUGH_THE_ICEPATH_ID)) return;
  const b = readBeast(s, player);
  const asked = b.ploughTurn === turnKey(s) ? (b.ploughAsked ?? []) : [];
  if (asked.includes(tusk.id)) return;
  const beast = beastState(s, player);
  beast.ploughTurn = turnKey(s);
  beast.ploughAsked = [...asked, tusk.id];
  const candidates = ploughTargets(scenario, s, tusk).map((u) => u.id);
  if (candidates.length > 0) beast.plough = { by: tusk.id, candidates, reason: top.reason };
}

/** The units Plough the Icepath may still carry once the Thundertusk has moved. */
export function ploughCandidates(state: GameState, player: PlayerId): UnitState[] {
  const p = readBeast(state, player).plough;
  if (!p?.candidates) return [];
  return p.candidates
    .map((id) => state.units[id])
    .filter((u): u is UnitState => u?.status === 'battlefield' && !u.setUpThisTurn);
}

/**
 * After every action: once the Thundertusk's move has ended, ask which unit it carries; once the
 * carried unit's set-up is over, a unit that could not be set up is slain (I346).
 */
function settlePlough(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const p = readBeast(s, player).plough;
  if (!p) return;
  const beast = beastState(s, player);
  if (p.unit) {
    const unit = s.units[p.unit];
    if (!unit || unit.status !== 'reserve') {
      delete beast.plough;
      return;
    }
    if (s.stack.some((f) => f.t === 'place' && f.unit === unit.id)) return;
    note(ctx, `${unit.name} could not be set up by the Thundertusk and is slain.`);
    unit.inAmbush = true;
    destroyUnit(ctx, unit, 'Plough the Icepath');
    delete beast.plough;
    return;
  }
  if (s.stack.some((f) => f.t === 'place' && f.unit === p.by)) return;
  if (s.stack.some((f) => f.t === 'packChoice' && f.key === PLOUGH_KEY)) return;
  const tusk = s.units[p.by];
  const targets = ploughCandidates(s, player);
  if (!tusk || tusk.status !== 'battlefield' || targets.length === 0 || p.asked) {
    delete beast.plough;
    return;
  }
  beast.plough = { ...p, asked: true };
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: PLOUGH_KEY,
    title: 'Plough the Icepath',
    prompt: `Carry an Infantry unit with ${tusk.name}? It is set up again wholly within 6" of it, not in combat, and cannot charge this turn.`,
    options: [...targets.map((u) => ({ id: u.id, label: u.name })), { id: 'none', label: 'None' }],
    min: 1,
    max: 1,
    // On a normal move the first unit goes along; not on a run or a retreat (I346).
    defaults: [p.reason === 'normal' ? targets[0]!.id : 'none'],
    data: { unit: tusk.id },
  });
}

/** Plough the Icepath: the target is removed, then set up wholly within 6" of the Thundertusk. */
export function usePlough(ctx: Ctx, player: PlayerId, targetId: string | undefined): void {
  const { s } = ctx;
  const p = readBeast(s, player).plough;
  const beast = beastState(s, player);
  if (!targetId || targetId === 'none') {
    delete beast.plough;
    return;
  }
  const tusk = p ? s.units[p.by] : undefined;
  const target = ploughCandidates(s, player).find((u) => u.id === targetId);
  if (!p || !tusk || !target) illegal('Pick a unit the Thundertusk can carry.');
  markArmyUsed(s, player, PLOUGH_THE_ICEPATH_ID);
  target.status = 'reserve';
  beast.plough = { by: tusk.id, unit: target.id };
  addEffect(s, {
    id: PLOUGHED_EFFECT_ID,
    name: 'Plough the Icepath',
    sourceUnit: tusk.id,
    targetUnit: target.id,
    owner: player,
    expires: 'turn',
  });
  note(ctx, `Plough the Icepath: ${target.name} is carried along by ${tusk.name}.`);
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: COMBAT_RANGE,
    relocate: { kind: 'emerge', target: tusk.id, reach: PLOUGH_RANGE },
  });
}

// ─── OM6d: Masters of Ambush and The Hunt Is On ───

registerAbility({
  id: MASTERS_OF_AMBUSH_ID,
  name: 'Masters of Ambush',
  kind: 'activated',
  bsdata: true,
});
registerAbility({ id: THE_HUNT_IS_ON_ID, name: 'The Hunt Is On', kind: 'activated', bsdata: true });

/** Undeployed Frost Sabres units of `regiment` waiting to deploy (besides `unit`). */
function waitingSabres(scenario: Scenario, state: GameState, unit: UnitState, regiment: number) {
  return undeployed(state, unit).filter(
    (u) => typeOf(scenario, u) === FROST_SABRES && regimentOf(scenario, u) === regiment,
  );
}

/**
 * The Icebrow Hunter whose Masters of Ambush `unit` (whose deployment comes up now) can use:
 * the Hunter itself, or the undeployed Hunter of a Frost Sabres unit's regiment (I347).
 */
export function mastersHunter(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState | undefined {
  if (!isOgorArmy(scenario, unit.owner)) return undefined;
  if (carries(scenario, unit, MASTERS_OF_AMBUSH_ID)) return unit;
  if (typeOf(scenario, unit) !== FROST_SABRES) return undefined;
  const reg = regimentOf(scenario, unit);
  if (reg === undefined) return undefined;
  return undeployed(state, unit).find(
    (u) => regimentOf(scenario, u) === reg && carries(scenario, u, MASTERS_OF_AMBUSH_ID),
  );
}

/** The units that go into reserve with `unit` through Masters of Ambush. */
export function mastersPartners(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  const hunter = mastersHunter(scenario, state, unit);
  const reg = regimentOf(scenario, unit);
  if (!hunter || reg === undefined) return [];
  if (hunter.id === unit.id)
    return waitingSabres(scenario, state, unit, reg).slice(0, MASTERS_SABRES);
  return [hunter, ...waitingSabres(scenario, state, unit, reg).slice(0, MASTERS_SABRES - 1)];
}

registerReserveDeploy(MASTERS_OF_AMBUSH_ID, {
  label: 'Masters of Ambush: set up in reserve outflanking the prey',
  note: '{unit} are set up in reserve outflanking the prey (Masters of Ambush).',
  offeredTo: (scenario, state, unit) => mastersHunter(scenario, state, unit) !== undefined,
  partners: (scenario, state, unit) => mastersPartners(scenario, state, unit),
  after: (ctx, unit, partners) => {
    const all = [unit, ...partners];
    const hunter = all.find((u) => carries(ctx.scenario, u, MASTERS_OF_AMBUSH_ID)) ?? unit;
    const beast = beastState(ctx.s, unit.owner);
    beast.outflank = {
      ...beast.outflank,
      [hunter.id]: all.filter((u) => u.id !== hunter.id).map((u) => u.id),
    };
  },
});

/** The Icebrow Hunters of `player` outflanking the prey (still in reserve). */
export function outflankingHunters(state: GameState, player: PlayerId): UnitState[] {
  return Object.keys(readBeast(state, player).outflank ?? {})
    .map((id) => state.units[id])
    .filter((u): u is UnitState => u?.status === 'reserve');
}

function askHunt(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'movement' || ctx.s.active !== player) return;
  for (const hunter of outflankingHunters(ctx.s, player)) {
    pushPackChoice(ctx, {
      packId: OGOR_PACK_ID,
      player,
      key: HUNT_KEY,
      title: 'The Hunt Is On',
      prompt: `Set up ${hunter.name} wholly within 9" of a battlefield edge, and the Frost Sabres outflanking with it wholly within 12" of it, more than 9" from all enemy units?`,
      options: [
        { id: 'yes', label: 'The hunt is on' },
        { id: 'no', label: 'Keep outflanking' },
      ],
      min: 1,
      max: 1,
      defaults: [ctx.s.round >= 2 ? 'yes' : 'no'],
      data: { unit: hunter.id },
    });
  }
}

/** The Hunt Is On: the Hunter is set up first (the top frame), then its Frost Sabres. */
export function huntIsOn(ctx: Ctx, player: PlayerId, hunterId: string): void {
  const hunter = outflankingHunters(ctx.s, player).find((u) => u.id === hunterId);
  if (!hunter) illegal('That Icebrow Hunter is not outflanking the prey.');
  const sabres = (readBeast(ctx.s, player).outflank?.[hunter.id] ?? [])
    .map((id) => ctx.s.units[id])
    .filter((u): u is UnitState => u?.status === 'reserve');
  for (const u of [...sabres].reverse()) {
    ctx.s.stack.push({
      t: 'place',
      unit: u.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: EMERGE_GAP,
      relocate: { kind: 'emerge', target: hunter.id, reach: HUNT_SABRES_RANGE },
    });
  }
  ctx.s.stack.push({
    t: 'place',
    unit: hunter.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: EMERGE_GAP,
    relocate: { kind: 'edge', reach: HUNT_EDGE_RANGE },
  });
}

// ─── OM6d: the Mantrapper's accomplices ───

registerAbility({
  id: ACCOMPLICES_ID,
  name: "Mantrapper's Accomplices",
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: JUST_A_LITTLE_CLOSER_ID,
  name: 'Just a Little Closer...',
  kind: 'activated',
  bsdata: true,
});

/** Just a Little Closer...: visible enemy units, the nearest first. */
export function closerTargets(scenario: Scenario, state: GameState, mantrapper: UnitState) {
  return unitsOf(state, opponent(mantrapper.owner))
    .filter((e) => isArmyUnit(scenario, e) && isUnitVisible(scenario, state, mantrapper, e))
    .sort((a, b) => unitDistance(scenario, mantrapper, a) - unitDistance(scenario, mantrapper, b));
}

/** Start of the battle round: the first Mantrapper with an accomplice next to it may send one. */
function askCloser(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const mantrapper = unitsOf(s, player).find(
    (u) =>
      carries(scenario, u, JUST_A_LITTLE_CLOSER_ID) &&
      carries(scenario, u, ACCOMPLICES_ID) &&
      accomplicesHome(s, u) > 0,
  );
  if (!mantrapper) return;
  const targets = closerTargets(scenario, s, mantrapper);
  if (targets.length === 0) return;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: CLOSER_KEY,
    title: 'Just a Little Closer...',
    prompt: `Place one of ${mantrapper.name}'s accomplices next to which enemy unit?`,
    options: [...targets.map((u) => ({ id: u.id, label: u.name })), { id: 'none', label: 'None' }],
    min: 1,
    max: 1,
    defaults: [targets[0]!.id],
    data: { unit: mantrapper.id },
  });
}

export function useCloser(
  ctx: Ctx,
  player: PlayerId,
  mantrapperId: string,
  targetId: string,
): void {
  const { scenario, s } = ctx;
  const mantrapper = s.units[mantrapperId];
  if (!mantrapper || mantrapper.status !== 'battlefield' || accomplicesHome(s, mantrapper) === 0) {
    illegal('No accomplice is next to that Mantrapper.');
  }
  const target = closerTargets(scenario, s, mantrapper).find((u) => u.id === targetId);
  if (!target) illegal('Pick a visible enemy unit.');
  const beast = beastState(s, player);
  const a = beast.accomplices?.[mantrapper.id] ?? { on: {}, lost: 0 };
  beast.accomplices = {
    ...beast.accomplices,
    [mantrapper.id]: { ...a, on: { ...a.on, [target.id]: (a.on[target.id] ?? 0) + 1 } },
  };
  note(ctx, `Just a Little Closer...: a Mantrapper accomplice is placed next to ${target.name}.`);
}

/** Accomplices next to an enemy unit that left the battlefield are removed. */
function updateAccomplices(ctx: Ctx, player: PlayerId): void {
  const all = readBeast(ctx.s, player).accomplices;
  if (!all) return;
  for (const [id, a] of Object.entries(all)) {
    const here = (e: string): boolean => ctx.s.units[e]?.status === 'battlefield';
    const gone = Object.keys(a.on).filter((e) => !here(e));
    if (gone.length === 0) continue;
    const on = Object.fromEntries(Object.entries(a.on).filter(([e]) => here(e)));
    const lost = gone.reduce((n, e) => n + (a.on[e] ?? 0), a.lost);
    const beast = beastState(ctx.s, player);
    beast.accomplices = { ...beast.accomplices, [id]: { on, lost } };
  }
}

/** Winter's Cruelty and Trapped!: the damage this unit's Ice Blast and shooting attacks did. */
function trackBeastTurn(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.damage <= 0 || ev.mode !== 'shoot') continue;
    const attacker = s.units[ev.attacker];
    if (!attacker || attacker.owner !== player) continue;
    if (isFactionTerrainUnit(scenario, s.units[ev.target]!)) continue;
    if (ev.weapon === ICE_BLAST && carries(scenario, attacker, WINTERS_CRUELTY_ID)) {
      const beast = beastState(s, player);
      const key = `${s.round}:${s.active}:${s.phase}`;
      if (beast.icePhase !== key) {
        beast.icePhase = key;
        beast.ice = {};
      }
      const dealt = beast.ice?.[attacker.id] ?? {};
      beast.ice = {
        ...beast.ice,
        [attacker.id]: { ...dealt, [ev.target]: (dealt[ev.target] ?? 0) + ev.damage },
      };
    }
    if (carries(scenario, attacker, TRAPPED_ID)) {
      const beast = beastState(s, player);
      if (beast.trapTurn !== turnKey(s)) {
        beast.trapTurn = turnKey(s);
        beast.trapped = {};
      }
      const hit = beast.trapped?.[attacker.id] ?? [];
      if (!hit.includes(ev.target)) {
        beast.trapped = { ...beast.trapped, [attacker.id]: [...hit, ev.target] };
      }
    }
  }
}

/** OM6d bookkeeping after every action and at the start of each phase. */
function updateBeastclaw(ctx: Ctx, player: PlayerId): void {
  ensureBeastclawEffects(ctx, player);
  updateAccomplices(ctx, player);
}

// ─── OM6e: the 2026 range and the named characters ────────────────────────────────

export const RAVENOUS_COUNTER_ATTACK_ID = '9b43-27a2-c7c4-56cb';
export const SHOCK_AND_GORE_ID = 'cde5-e306-dca0-60f2';
export const RELENTLESS_PREDATORS_ID = 'b585-77e2-65aa-e2f2';
export const GLUTTHORN_DAMAGED_ID = '8502-c265-41c9-1aa4';
export const PITILESS_WARLORD_ID = '0292-9118-39da-278d';
export const GLUTTHORN_STAMPEDE_ID = '5c15-8eab-cce0-78cb';
export const AN_OGORS_OGOR_ID = '9336-7ae1-1aee-6b00';
export const MORGA_DAMAGED_ID = 'd1bc-32e6-3520-cf68';
export const A_LIGHT_SNACK_ID = 'c777-41c0-4c51-013f';
export const BEEN_THERE_ATE_THAT_ID = 'b8bf-beab-38f4-5eac';
export const THE_RIGHT_MOTIVATION_ID = 'c1c1-c7f4-8968-5372';
export const RAMPAGING_DESTRUCTION_ID = '342e-60c1-326e-b8ff';
export const THE_END_OF_EMPIRES_ID = '0046-d643-4257-2a49';
export const KRAGNOS_DAMAGED_ID = '3aa4-b1cd-41ed-e200';
export const THE_SHIELD_INVIOLATE_ID = '6fda-ed71-b85a-f97a';
export const AVATAR_OF_DESTRUCTION_ID = '2e13-c749-ccf0-13fa';
export const OGOR_MADE_AMMUNITION_ID = 'b721-73b9-89b1-a6ff';
export const THUNDEROUS_DIVERSION_ID = 'c3fc-3d83-0a08-6078';
export const OI_PAY_ATTENTION_ID = '2dae-8e36-552a-c380';
export const BLACKPOWDERS_BUCCANEERS_ID = '8c0a-b7d6-70d1-00b5';
export const TINY_BRAGGARTS_ID = 'a778-73a2-942e-533b';
export const HUNTING_BEAST_ID = 'ad57-3e8f-4e5d-f4be';
export const GNOBLAR_MINIONS_ID = 'f33d-5d4f-6a9c-d3d2';
export const BUSHWAKKAS_TRAP_ID = '5550-14f4-0259-018d';
export const HROTHGORNS_MANTRAPPERS_ID = 'd826-cefb-3ee6-6866';
export const BIGGEST_GAME_HUNTER_ID = 'd37a-109c-5d74-6f43';
export const THE_FIRST_SHOTS_MINE_ID = '4072-b571-9ad7-a26f';

/** Gorlok Blackpowder's tokens, in the order the NPC picks them for Tiny Braggarts. */
export const BUCCANEERS = ['Kagey', 'Mange', 'Shreek', 'Peggz'] as const;
export type Buccaneer = (typeof BUCCANEERS)[number];
/** Hrothgorn's gnoblar tokens that give Gnoblar Minions' re-rolls, in the order they are removed. */
export const MINIONS = ['Quiv', 'Luggit and Thwack', 'Bushwakka'] as const;
const THRAFNIR = 'Thrafnir';
const TRAP_TOKEN = "Bushwakka's Trap";

const GLUTTHORN_WEAPON = "Glutthorn's Horn and Hooves";
const GRUTTA_WEAPON = "Grutta's Horn and Hooves";
const DREAD_MACE = 'The Dread Mace';
const BLASTBELCH = 'Blastbelch';
const TRAP_LAUNCHER = 'Trap Launcher';
const BLOODPELT_WEAPON = 'Skullshatter Crossbow and Impaling Spear';
const SHOCK_TARGET = 3;
const STAMPEDE_TARGET = 4;
const PREDATORS_GAP = 9;
const PITILESS_RANGE = 12;
const MOTIVATION_RANGE = 12;
const EMPIRES_RANGE = 12;
const RAMPAGE_RANGE = 1;
const RAMPAGE_BLANK = 7;
const SHIELD_TARGET = 3;
const AVATAR_DAMAGE = 6;
const KRAGNOS_DAMAGED_FROM = 10;
const KRAGNOS_DAMAGED_CONTROL = 10;
const AMMO_RANGE = 6;
const OI_RANGE = 6;
const OI_FRIEND_RANGE = 3;
const BRAGGART_FAIL = 1;
const HUNTING_RANGE = 12;
const HUNTING_FAIL = 1;
const TRAP_RANGE = 1;
const TRAP_TARGET = 2;
const BIGGEST_DAMAGE = 4;
const SHOCK_EFFECT_ID = `${SHOCK_AND_GORE_ID}:wound`;
const STAMPEDE_EFFECT_ID = `${GLUTTHORN_STAMPEDE_ID}:last`;
const MOTIVATION_EFFECT_ID = `${THE_RIGHT_MOTIVATION_ID}:motivated`;
export const EMPIRES_EFFECT_ID = `${THE_END_OF_EMPIRES_ID}:dice`;
const AMMO_EFFECT_ID = `${OGOR_MADE_AMMUNITION_ID}:ammo`;
const DIVERSION_EFFECT_ID = `${THUNDEROUS_DIVERSION_ID}:retreat`;
const OI_EFFECT_ID = `${OI_PAY_ATTENTION_ID}:watched`;
const STALKED_EFFECT_ID = `${HUNTING_BEAST_ID}:stalked`;
const FIRST_SHOT_EFFECT_ID = `${THE_FIRST_SHOTS_MINE_ID}:hit`;
export const braggartEffectId = (token: Buccaneer): string => `${TINY_BRAGGARTS_ID}:${token}`;
const RAMPAGING_KEY = 'ogorRampagingDestruction';
const BRAGGART_KEY = 'ogorTinyBraggarts';
const TRAP_KEY = 'ogorBushwakkasTrap';

/** Where a Bushwakka's Trap is: next to an objective or a terrain feature, by id. */
export interface TrapPlace {
  kind: 'objective' | 'terrain';
  id: string;
}

/** The pack state OM6e adds (under the army's `OgorState`, as plain JSON). */
interface RangeState {
  /** Been There, Ate That: per Morga this turn, enemy non-Monster models slain and Monsters damaged. */
  feastTurn?: string;
  feast?: { [morga: string]: { slain?: boolean; monsters?: string[] } };
  /** Enemy units each unit's shooting attacks damaged this turn (`round:player`). */
  shotTurn?: string;
  shot?: { [unit: string]: string[] };
  /** Blackpowder's Buccaneers: each Gorlok's tokens removed from the battlefield. */
  buccaneersLost?: { [gorlok: string]: string[] };
  /** Hrothgorn's Mantrappers: each Hrothgorn's tokens removed, and its Bushwakka's Trap. */
  mantrappersLost?: { [hrothgorn: string]: string[] };
  traps?: { [hrothgorn: string]: TrapPlace };
  trapAsked?: string[];
}

const rangeState = (s: GameState, player: PlayerId): RangeState =>
  stateOf(s, player) as unknown as RangeState;
const readRange = (s: GameState, player: PlayerId): RangeState =>
  readState(s, player) as unknown as RangeState;

/** Whether `unit` has had damage points allocated to it in the current phase. */
const damagedThisPhase = (state: GameState, unit: UnitState): boolean =>
  (state.damagedInPhases?.[unit.id] ?? []).includes(state.phase);

/** A Dice characteristic that is always `n`. */
const fixed = (n: number) => ({ n: 0, sides: 0, plus: n });

// Battle Damaged: Tyrant on Glutthorn and Morga at Attacks 5 (Kragnos: `kragnosPassives`).
registerAbility(battleDamaged(GLUTTHORN_DAMAGED_ID, GLUTTHORN_WEAPON, 5));
registerAbility(battleDamaged(MORGA_DAMAGED_ID, GRUTTA_WEAPON, 5));
// Ravenous Counter-Attack: an enemy unit in combat with the Maulbeast Cavalry stops counting as
// having charged, as Snow Plough does (I351).
registerAbility({
  id: RAVENOUS_COUNTER_ATTACK_ID,
  name: 'Ravenous Counter-Attack',
  kind: 'passive',
  bsdata: true,
});

function settleRavenous(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const cavalry = unitsOf(s, player).filter((u) =>
    onWarscroll(scenario, u, RAVENOUS_COUNTER_ATTACK_ID),
  );
  if (cavalry.length === 0) return;
  // A reaction already offered keeps the charge it was offered for; settled after it (I351).
  if (s.stack.some((f) => f.t === 'reaction')) return;
  for (const enemy of unitsOf(s, opponent(player))) {
    if (!enemy.charged) continue;
    const maul = cavalry.find((c) => inCombatWith(scenario, c, enemy));
    if (!maul) continue;
    enemy.charged = false;
    // The charge is over: its roll cannot be re-rolled (Forward to Victory) into a second move.
    enemy.chargeRerolled = true;
    note(
      ctx,
      `Ravenous Counter-Attack: ${enemy.name} does not count as having charged while in combat with ${maul.name}.`,
    );
  }
}

registerAbility({ id: SHOCK_AND_GORE_ID, name: 'Shock and Gore', kind: 'activated', bsdata: true });
registerAbility({
  id: SHOCK_EFFECT_ID,
  name: 'Shock and Gore',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [{ stat: 'wound', value: -1, source: 'Shock and Gore' }]
      : [],
});

registerAbility({
  id: RELENTLESS_PREDATORS_ID,
  name: 'Relentless Predators',
  kind: 'activated',
  bsdata: true,
});

/** Relentless Predators: more than 9" from all enemy units (faction terrain aside). */
export function relentlessOpen(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return !unitsOf(state, opponent(unit.owner)).some(
    (e) =>
      !profileOf(scenario, e).isFactionTerrain && unitsWithin(scenario, e, unit, PREDATORS_GAP),
  );
}

function useRelentless(ctx: Ctx, unit: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, RELENTLESS_PREDATORS_ID);
  markUsed(unit, RELENTLESS_PREDATORS_ID);
  const roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Relentless Predators', dice: [roll] });
  note(ctx, `Relentless Predators: ${unit.name} can move up to ${roll}", never into combat.`);
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: roll,
    dice: [roll],
    extraMove: true,
    neverInCombat: true,
  });
}

// Pitiless Warlord, Reaction to a declared charge: always used on a failed charge roll of a
// friendly Ogor Mawtribes unit wholly within 12" (it only helps), re-rolling its lowest dice (I352).
registerAbility({
  id: PITILESS_WARLORD_ID,
  name: 'Pitiless Warlord',
  kind: 'activated',
  bsdata: true,
  auraGrants: (source, unit, scenario, state) =>
    unit.owner === source.owner &&
    unit.status === 'battlefield' &&
    source.status === 'battlefield' &&
    !armyUsed(state, source.owner, PITILESS_WARLORD_ID) &&
    isArmyUnit(scenario, unit) &&
    hasKeyword(scenario, unit, MAWTRIBES) &&
    unitWhollyWithin(scenario, source, unit, PITILESS_RANGE)
      ? { chargeDieReroll: 'Pitiless Warlord' }
      : {},
});

/** Pitiless Warlord is used once per turn: a unit that re-rolled a charge dice used it. */
function settlePitiless(ctx: Ctx, player: PlayerId): void {
  if (armyUsed(ctx.s, player, PITILESS_WARLORD_ID)) return;
  if (unitsOf(ctx.s, player).some((u) => u.chargeDieRerolled)) {
    markArmyUsed(ctx.s, player, PITILESS_WARLORD_ID);
  }
}

registerAbility({
  id: GLUTTHORN_STAMPEDE_ID,
  name: 'Glutthorn Stampede',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: STAMPEDE_EFFECT_ID,
  name: 'Glutthorn Stampede',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-LAST'] } : {}),
});

function useStampede(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, GLUTTHORN_STAMPEDE_ID);
  markUsed(unit, GLUTTHORN_STAMPEDE_ID);
  const die = rollD6(ctx);
  const bonus = hasKeyword(ctx.scenario, target, 'INFANTRY') ? 1 : 0;
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Glutthorn Stampede (4+${bonus ? ', +1 Infantry' : ''})`,
    dice: [die],
  });
  if (die + bonus < STAMPEDE_TARGET) return;
  addTurnEffect(ctx, STAMPEDE_EFFECT_ID, 'Glutthorn Stampede', unit, target);
  note(ctx, `Glutthorn Stampede: ${target.name} has Strike-last for the rest of the turn.`);
}

registerAbility({ id: AN_OGORS_OGOR_ID, name: "An Ogor's Ogor", kind: 'passive', bsdata: true });
registerAbility({ id: A_LIGHT_SNACK_ID, name: 'A Light Snack', kind: 'activated', bsdata: true });

function useLightSnack(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, unit.owner, A_LIGHT_SNACK_ID);
  markUsed(unit, A_LIGHT_SNACK_ID);
  const die = rollD6(ctx);
  const health = profileOf(ctx.scenario, target).health;
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `A Light Snack (above Health ${health})`,
    dice: [die],
  });
  if (die <= health) return;
  note(ctx, `A Light Snack: ${unit.name} eats a model of ${target.name}.`);
  slayOneModel(ctx, target, 'A Light Snack');
}

// Been There, Ate That, End of Any Turn: used for the player, with the better heal it can (I353).
registerAbility({
  id: BEEN_THERE_ATE_THAT_ID,
  name: 'Been There, Ate That',
  kind: 'activated',
  bsdata: true,
});

/** Been There, Ate That: what each Morga's combat attacks did this turn. */
function trackFeast(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const morgas = unitsOf(s, player).filter((u) => onWarscroll(scenario, u, BEEN_THERE_ATE_THAT_ID));
  if (morgas.length === 0) return;
  for (const ev of ctx.events) {
    if (ev.t !== 'damage') continue;
    const morga = morgas.find((m) => ev.source === `${m.name} (fight)`);
    const victim = s.units[ev.unit];
    if (!morga || !victim || victim.owner === player) continue;
    const monster = hasKeyword(scenario, victim, 'MONSTER');
    if (monster ? ev.amount <= 0 : ev.slain <= 0) continue;
    const range = rangeState(s, player);
    if (range.feastTurn !== turnKey(s)) {
      range.feastTurn = turnKey(s);
      range.feast = {};
    }
    const mine = range.feast?.[morga.id] ?? {};
    const monsters = mine.monsters ?? [];
    range.feast = {
      ...range.feast,
      [morga.id]: monster
        ? { ...mine, monsters: monsters.includes(victim.id) ? monsters : [...monsters, victim.id] }
        : { ...mine, slain: true },
    };
  }
}

/** The heal Been There, Ate That gives `morga` now: 'monster' (D3+3), 'slain' (D3) or none. */
export function ateThat(state: GameState, morga: UnitState): 'monster' | 'slain' | undefined {
  const range = readRange(state, morga.owner);
  if (range.feastTurn !== turnKey(state)) return undefined;
  const mine = range.feast?.[morga.id];
  if (!mine) return undefined;
  if ((mine.monsters ?? []).some((id) => state.units[id]?.status === 'destroyed')) return 'monster';
  return mine.slain ? 'slain' : undefined;
}

function useAteThat(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const morga of unitsOf(s, player)) {
    if (!onWarscroll(scenario, morga, BEEN_THERE_ATE_THAT_ID) || morga.damage <= 0) continue;
    const pick = ateThat(s, morga);
    if (!pick) continue;
    const roll = rollD3(ctx, player, 'Been There, Ate That');
    healUnit(ctx, morga, pick === 'monster' ? roll + 3 : roll, 'Been There, Ate That');
  }
}

// The Right Motivation, a command (1 CP), Any Combat Phase: offered in the start-of-combat window.
registerAbility({
  id: THE_RIGHT_MOTIVATION_ID,
  name: 'The Right Motivation',
  kind: 'command',
  bsdata: true,
});
registerAbility({
  id: MOTIVATION_EFFECT_ID,
  name: 'The Right Motivation',
  kind: 'passive',
  effectHitRetaliation: (eff, target, _attacker, mode, hitDice, _scenario, state) =>
    mode === 'fight' && target.id === eff.targetUnit && !damagedThisPhase(state, target)
      ? hitDice.filter((d) => d === 1).length
      : 0,
  effectWeaponFor: (eff, unit, weapon, _scenario, state) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee' && damagedThisPhase(state, unit)
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

/** The Right Motivation's targets: visible friendly Ogor Mawtribes Infantry wholly within 12". */
export function motivationTargets(scenario: Scenario, state: GameState, morga: UnitState) {
  if (state.phase !== 'combat' || morga.status !== 'battlefield') return [];
  if (!carries(scenario, morga, THE_RIGHT_MOTIVATION_ID)) return [];
  if (commandBlocker(scenario, state, morga.owner, 'rightMotivation', morga)) return [];
  const fighting = (u: UnitState) => (enemyUnitsInCombat(scenario, state, u).length > 0 ? 0 : 1);
  return unitsOf(state, morga.owner)
    .filter(
      (u) =>
        u.id !== morga.id &&
        isArmyUnit(scenario, u) &&
        hasKeyword(scenario, u, MAWTRIBES) &&
        hasKeyword(scenario, u, 'INFANTRY') &&
        whollyWithinAndVisible(scenario, state, morga, u, MOTIVATION_RANGE),
    )
    .sort((a, b) => fighting(a) - fighting(b));
}

function useRightMotivation(ctx: Ctx, morga: UnitState, target: UnitState): void {
  if (!useCommandOn(ctx, 'rightMotivation', morga)) return;
  addTurnEffect(ctx, MOTIVATION_EFFECT_ID, 'The Right Motivation', morga, target);
  note(
    ctx,
    `The Right Motivation: until ${target.name} is damaged in a phase, combat hit rolls of 1 against it are mortal damage on the attacker; once damaged, +1 Attacks for its melee weapons.`,
  );
}

registerAbility({
  id: RAMPAGING_DESTRUCTION_ID,
  name: 'Rampaging Destruction',
  kind: 'activated',
  bsdata: true,
});

/** Rampaging Destruction: enemy units within 1", and the enemy Monsters in combat with Kragnos. */
export function rampagingTargets(scenario: Scenario, state: GameState, kragnos: UnitState) {
  return {
    near: enemiesWithin(scenario, state, kragnos, RAMPAGE_RANGE),
    monsters: enemyUnitsInCombat(scenario, state, kragnos).filter((e) =>
      hasKeyword(scenario, e, 'MONSTER'),
    ),
  };
}

function useRampaging(ctx: Ctx, kragnos: UnitState): void {
  const { scenario, s } = ctx;
  markArmyUsed(s, kragnos.owner, RAMPAGING_DESTRUCTION_ID);
  markUsed(kragnos, RAMPAGING_DESTRUCTION_ID);
  const { near, monsters } = rampagingTargets(scenario, s, kragnos);
  if (monsters.length === 0) {
    rampageNear(ctx, kragnos);
    return;
  }
  // The NPC goes for a Monster: 2D6 multiplied is 12 on average against about 3 a unit (I354).
  const best = [...monsters].sort(
    (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
  )[0]!;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player: kragnos.owner,
    key: RAMPAGING_KEY,
    title: 'Rampaging Destruction',
    prompt: `Pick how ${kragnos.name} rampages.`,
    options: [
      {
        id: 'near',
        label: `Each enemy unit within 1" (${near.length})`,
        detail: 'A dice for each: on a 2+, that much mortal damage.',
      },
      ...monsters.map((m) => ({
        id: m.id,
        label: m.name,
        detail: '2D6: on a 7 nothing; else the two dice multiplied as mortal damage.',
      })),
    ],
    min: 1,
    max: 1,
    defaults: [best.id],
    data: { unit: kragnos.id },
  });
}

function rampageNear(ctx: Ctx, kragnos: UnitState): void {
  for (const enemy of enemiesWithin(ctx.scenario, ctx.s, kragnos, RAMPAGE_RANGE)) {
    const die = rollD6(ctx);
    ctx.events.push({
      t: 'roll',
      player: kragnos.owner,
      label: `Rampaging Destruction on ${enemy.name}`,
      dice: [die],
    });
    if (die >= 2) inflictMortalDamage(ctx, enemy, die, 'Rampaging Destruction');
  }
}

export function answerRampaging(ctx: Ctx, kragnosId: string, pick: string | undefined): void {
  const kragnos = ctx.s.units[kragnosId];
  if (!kragnos || kragnos.status !== 'battlefield' || !pick) return;
  if (pick === 'near') {
    rampageNear(ctx, kragnos);
    return;
  }
  const monster = rampagingTargets(ctx.scenario, ctx.s, kragnos).monsters.find(
    (m) => m.id === pick,
  );
  if (!monster) illegal('Pick an enemy Monster in combat with Kragnos.');
  const dice = d6s(ctx, 2);
  ctx.events.push({
    t: 'roll',
    player: kragnos.owner,
    label: `Rampaging Destruction on ${monster.name} (2D6)`,
    dice,
  });
  if (dice[0]! + dice[1]! === RAMPAGE_BLANK) {
    note(ctx, 'Rampaging Destruction: a 7, so it has no effect.');
    return;
  }
  inflictMortalDamage(ctx, monster, dice[0]! * dice[1]!, 'Rampaging Destruction');
}

registerAbility({
  id: THE_END_OF_EMPIRES_ID,
  name: 'The End of Empires',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: EMPIRES_EFFECT_ID,
  name: 'The End of Empires',
  kind: 'passive',
  effectAuraGrants: (eff, unit, scenario, state) => {
    const kragnos = state.units[eff.targetUnit];
    return kragnos?.status === 'battlefield' &&
      unit.owner === eff.owner &&
      unit.status === 'battlefield' &&
      hasKeyword(scenario, unit, 'DESTRUCTION') &&
      unitWhollyWithin(scenario, kragnos, unit, EMPIRES_RANGE)
      ? { chargeExtraDie: 'The End of Empires' }
      : {};
  },
});

function useEndOfEmpires(ctx: Ctx, kragnos: UnitState): void {
  markUsed(kragnos, THE_END_OF_EMPIRES_ID);
  addTurnEffect(ctx, EMPIRES_EFFECT_ID, 'The End of Empires', kragnos, kragnos);
  note(
    ctx,
    `The End of Empires: friendly Destruction units wholly within 12" of ${kragnos.name} roll 1 more charge dice this turn (3 at most).`,
  );
}

/**
 * Kragnos's passive abilities, by the ids of the warscroll that prints them (each army that can
 * take him has its own copy): Battle Damaged; The Shield Inviolate, a Reaction to an enemy spell
 * that picks him, always used (I355); and Avatar of Destruction, where an automatic destruction
 * (and the last model automatically slain) is 6 damage points instead, with no ward rolls (I356).
 */
export function kragnosPassives(ids: { damaged: string; shield: string; avatar: string }): void {
  registerAbility({
    ...battleDamaged(ids.damaged, DREAD_MACE, 4),
    controlFor: (unit) =>
      unit.damage >= KRAGNOS_DAMAGED_FROM ? KRAGNOS_DAMAGED_CONTROL : undefined,
  });
  registerAbility({
    id: ids.shield,
    name: 'The Shield Inviolate',
    kind: 'activated',
    bsdata: true,
    shrugsOffAbility: (ctx, self, source, abilityId) => {
      if (source.owner === self.owner || getAbility(abilityId)?.kind !== 'spell') return false;
      if (!onWarscroll(ctx.scenario, self, ids.shield)) return false;
      const die = rollD6(ctx);
      ctx.events.push({
        t: 'roll',
        player: self.owner,
        label: 'The Shield Inviolate (3+)',
        dice: [die],
      });
      if (die < SHIELD_TARGET) return false;
      note(ctx, `The Shield Inviolate: the spell has no effect on ${self.name}.`);
      return true;
    },
  });
  registerAbility({
    id: ids.avatar,
    name: 'Avatar of Destruction',
    kind: 'passive',
    bsdata: true,
    avoidsAutoDestroy: (ctx, unit, source) => {
      if (!onWarscroll(ctx.scenario, unit, ids.avatar)) return false;
      note(
        ctx,
        `Avatar of Destruction: ${unit.name} is not destroyed by ${source}; it takes ${AVATAR_DAMAGE} damage points instead.`,
      );
      allocateDamage(ctx, unit, AVATAR_DAMAGE, 'Avatar of Destruction');
      return true;
    },
  });
}
kragnosPassives({
  damaged: KRAGNOS_DAMAGED_ID,
  shield: THE_SHIELD_INVIOLATE_ID,
  avatar: AVATAR_OF_DESTRUCTION_ID,
});

registerAbility({
  id: OGOR_MADE_AMMUNITION_ID,
  name: 'Ogor-Made Ammunition',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: AMMO_EFFECT_ID,
  name: 'Ogor-Made Ammunition',
  kind: 'passive',
  effectForcedShootTarget: (eff, attacker) =>
    attacker.id === eff.targetUnit && typeof eff.data?.target === 'string'
      ? eff.data.target
      : undefined,
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.name.trim() === BLASTBELCH
      ? { ...weapon, attacks: { n: 1, sides: 6, plus: 2 } }
      : weapon,
});

/** Ogor-Made Ammunition: visible enemy units within 6" (in Grell's own shooting phase, I357). */
export function ammoTargets(scenario: Scenario, state: GameState, grell: UnitState): UnitState[] {
  if (grell.shot) return [];
  return unitsOf(state, opponent(grell.owner)).filter(
    (e) =>
      !profileOf(scenario, e).isFactionTerrain &&
      unitsWithin(scenario, grell, e, AMMO_RANGE) &&
      isUnitVisible(scenario, state, grell, e),
  );
}

function useAmmo(ctx: Ctx, grell: UnitState, target: UnitState): void {
  markUsed(grell, OGOR_MADE_AMMUNITION_ID);
  addEffect(ctx.s, {
    id: AMMO_EFFECT_ID,
    name: 'Ogor-Made Ammunition',
    sourceUnit: grell.id,
    targetUnit: grell.id,
    owner: grell.owner,
    expires: 'phase',
    data: { target: target.id },
  });
  note(
    ctx,
    `Ogor-Made Ammunition: ${grell.name}'s shooting attacks must target ${target.name} this phase; Blastbelch is Attacks D6+2.`,
  );
}

registerAbility({
  id: THUNDEROUS_DIVERSION_ID,
  name: 'Thunderous Diversion',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: DIVERSION_EFFECT_ID,
  name: 'Thunderous Diversion',
  kind: 'passive',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit ? { retreatAndCharge: true, noRetreatDamage: true } : {},
});

/** Enemy units on the battlefield that `unit`'s shooting attacks damaged this turn. */
export function shotBy(state: GameState, unit: UnitState): UnitState[] {
  const range = readRange(state, unit.owner);
  if (range.shotTurn !== turnKey(state)) return [];
  return (range.shot?.[unit.id] ?? [])
    .map((id) => state.units[id])
    .filter((u): u is UnitState => u?.status === 'battlefield');
}

/** Thunderous Diversion: friendly Ogor Mawtribes units in combat with an enemy unit Grell shot. */
export function diversionTargets(scenario: Scenario, state: GameState, grell: UnitState) {
  const shot = shotBy(state, grell);
  if (shot.length === 0) return [];
  return unitsOf(state, grell.owner).filter(
    (u) =>
      isArmyUnit(scenario, u) &&
      hasKeyword(scenario, u, MAWTRIBES) &&
      shot.some((e) => inCombatWith(scenario, u, e)),
  );
}

function useDiversion(ctx: Ctx, grell: UnitState, target: UnitState): void {
  markUsed(grell, THUNDEROUS_DIVERSION_ID);
  addTurnEffect(ctx, DIVERSION_EFFECT_ID, 'Thunderous Diversion', grell, target);
  note(ctx, `Thunderous Diversion: ${target.name} retreats unharmed and can still charge.`);
  ctx.s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'retreat',
    allowance: moveOf(ctx.scenario, ctx.s, target),
    dice: [],
  });
}

/** Thunderous Diversion and The First Shot's Mine!: the enemy units each unit's shooting damaged. */
function trackShots(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'shoot' || ev.damage <= 0) continue;
    const attacker = s.units[ev.attacker];
    if (!attacker || attacker.owner !== player) continue;
    if (isFactionTerrainUnit(scenario, s.units[ev.target]!)) continue;
    if (
      !onWarscroll(scenario, attacker, THUNDEROUS_DIVERSION_ID) &&
      !onWarscroll(scenario, attacker, THE_FIRST_SHOTS_MINE_ID)
    ) {
      continue;
    }
    const range = rangeState(s, player);
    if (range.shotTurn !== turnKey(s)) {
      range.shotTurn = turnKey(s);
      range.shot = {};
    }
    const hit = range.shot?.[attacker.id] ?? [];
    if (!hit.includes(ev.target))
      range.shot = { ...range.shot, [attacker.id]: [...hit, ev.target] };
  }
}

// Oi! Pay Attention, Slobs!, Reaction to an enemy command: always used while another friendly
// Ogor Mawtribes unit can take the damage; an effect on each enemy unit within 6" of Grell (I358).
registerAbility({
  id: OI_PAY_ATTENTION_ID,
  name: 'Oi! Pay Attention, Slobs!',
  kind: 'activated',
  bsdata: true,
});

/** The friendly unit that takes Oi!'s damage: the one with the most wounds left. */
export function oiVictim(scenario: Scenario, state: GameState, grell: UnitState) {
  const left = (u: UnitState) =>
    u.models.filter((m) => m.alive).length * profileOf(scenario, u).health - u.damage;
  return unitsOf(state, grell.owner)
    .filter(
      (u) =>
        u.id !== grell.id &&
        isArmyUnit(scenario, u) &&
        hasKeyword(scenario, u, MAWTRIBES) &&
        unitsWithin(scenario, grell, u, OI_FRIEND_RANGE) &&
        isUnitVisible(scenario, state, grell, u),
    )
    .sort((a, b) => left(b) - left(a))[0];
}

const oiWatches = (scenario: Scenario, state: GameState, grell: UnitState, enemy: UnitState) =>
  grell.status === 'battlefield' &&
  enemy.status === 'battlefield' &&
  unitsWithin(scenario, grell, enemy, OI_RANGE) &&
  isUnitVisible(scenario, state, grell, enemy);

registerAbility({
  id: OI_EFFECT_ID,
  name: 'Oi! Pay Attention, Slobs!',
  kind: 'passive',
  effectNegatesCommand: (ctx, eff, unit) => {
    const { scenario, s } = ctx;
    const grell = s.units[eff.sourceUnit];
    if (!grell || unit.id !== eff.targetUnit || unit.owner === grell.owner) return false;
    if (armyUsed(s, grell.owner, OI_PAY_ATTENTION_ID) || !oiWatches(scenario, s, grell, unit)) {
      return false;
    }
    const victim = oiVictim(scenario, s, grell);
    if (!victim) return false;
    markArmyUsed(s, grell.owner, OI_PAY_ATTENTION_ID);
    const used = [...ctx.events]
      .reverse()
      .find((e) => e.t === 'command' && e.unit === unit.id && e.player === unit.owner);
    const command = used?.t === 'command' ? used.command : undefined;
    const roll = rollD3(ctx, grell.owner, 'Oi! Pay Attention, Slobs!');
    allocateDamage(ctx, victim, roll, 'Oi! Pay Attention, Slobs!');
    const refund = command ? COMMANDS[command].cost : 0;
    s.players[unit.owner].cp += refund;
    note(
      ctx,
      `Oi! Pay Attention, Slobs!: ${unit.name}'s command has no effect${refund ? `; the ${refund} CP spent are regained` : ''}.`,
    );
    return true;
  },
});

/** Lays Oi!'s effect on the enemy units within 6" of and visible to a Grell, and lifts it from the rest. */
function updateOi(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const grells = unitsOf(s, player).filter((u) => onWarscroll(scenario, u, OI_PAY_ATTENTION_ID));
  const had = (s.effects ?? []).filter((e) => e.id === OI_EFFECT_ID && e.owner === player);
  if (grells.length === 0 && had.length === 0) return;
  const want: { grell: UnitState; enemy: UnitState }[] = [];
  for (const enemy of unitsOf(s, opponent(player))) {
    const grell = grells.find((g) => oiWatches(scenario, s, g, enemy));
    if (grell) want.push({ grell, enemy });
  }
  const keep = (e: ActiveEffect) =>
    want.some((w) => w.enemy.id === e.targetUnit && w.grell.id === e.sourceUnit);
  if (had.some((e) => !keep(e))) {
    s.effects = (s.effects ?? []).filter(
      (e) => !(e.id === OI_EFFECT_ID && e.owner === player && !keep(e)),
    );
  }
  for (const { grell, enemy } of want) {
    if (had.some((e) => e.targetUnit === enemy.id && e.sourceUnit === grell.id)) continue;
    addEffect(s, {
      id: OI_EFFECT_ID,
      name: 'Oi! Pay Attention, Slobs!',
      sourceUnit: grell.id,
      targetUnit: enemy.id,
      owner: player,
      expires: 'battle',
    });
  }
}

// Blackpowder's Buccaneers and Tiny Braggarts: Gorlok's tokens are pack state.
registerAbility({
  id: BLACKPOWDERS_BUCCANEERS_ID,
  name: "Blackpowder's Buccaneers",
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: TINY_BRAGGARTS_ID,
  name: 'Tiny Braggarts',
  kind: 'activated',
  bsdata: true,
  // Peggz: an enemy artefact of power's ability that targets Gorlok has no effect (I359).
  shrugsOffArtefact: (ctx, self) => {
    if (!effectsOnUnit(ctx.s, self.id).some((e) => e.id === braggartEffectId('Peggz'))) {
      return false;
    }
    note(ctx, `Tiny Braggarts (Peggz): the artefact's ability has no effect on ${self.name}.`);
    return true;
  },
});
registerAbility({
  id: braggartEffectId('Kagey'),
  name: 'Tiny Braggarts: Kagey',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-FIRST'] } : {}),
});
registerAbility({
  id: braggartEffectId('Mange'),
  name: 'Tiny Braggarts: Mange',
  kind: 'passive',
  effectHitRetaliation: (eff, target, _attacker, mode, hitDice) =>
    mode === 'fight' && target.id === eff.targetUnit ? hitDice.filter((d) => d === 1).length : 0,
});
registerAbility({
  id: braggartEffectId('Shreek'),
  name: 'Tiny Braggarts: Shreek',
  kind: 'passive',
  effectWeaponAgainst: (eff, sit) =>
    sit.target.id === eff.targetUnit && sit.weapon.abilities.some((a) => a.t !== 'companion')
      ? {
          ...sit.weapon,
          abilities: sit.weapon.abilities.filter((a) => a.t === 'companion'),
          abilityText: sit.weapon.abilityText.filter((t) => t.trim() === 'Companion'),
        }
      : undefined,
});
registerAbility({ id: braggartEffectId('Peggz'), name: 'Tiny Braggarts: Peggz', kind: 'passive' });

/** Gorlok's tokens still on the battlefield. */
export function buccaneersLeft(state: GameState, gorlok: UnitState): Buccaneer[] {
  if (gorlok.status !== 'battlefield') return [];
  const lost = readRange(state, gorlok.owner).buccaneersLost?.[gorlok.id] ?? [];
  return BUCCANEERS.filter((t) => !lost.includes(t));
}

export const braggartsOpen = (scenario: Scenario, state: GameState, gorlok: UnitState): boolean =>
  state.phase === 'combat' &&
  carries(scenario, gorlok, TINY_BRAGGARTS_ID) &&
  !usedThisPhase(gorlok, TINY_BRAGGARTS_ID) &&
  buccaneersLeft(state, gorlok).length > 0;

function useBraggarts(ctx: Ctx, gorlok: UnitState): void {
  markUsed(gorlok, TINY_BRAGGARTS_ID);
  const left = buccaneersLeft(ctx.s, gorlok);
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player: gorlok.owner,
    key: BRAGGART_KEY,
    title: 'Tiny Braggarts',
    prompt: `Pick one of ${gorlok.name}'s tokens: on a 2+ its effect applies for the rest of the turn; on a 1 it is removed.`,
    options: left.map((t) => ({ id: t, label: t, detail: BRAGGART_TEXT[t] })),
    min: 1,
    max: 1,
    defaults: [left[0]!],
    data: { unit: gorlok.id },
  });
}

const BRAGGART_TEXT: Record<Buccaneer, string> = {
  Peggz: 'Abilities of enemy artefacts of power that target this unit have no effect on it.',
  Kagey: 'This unit has Strike-first.',
  Mange:
    'Each unmodified hit roll of 1 for a combat attack that targets it: 1 mortal damage on the attacker.',
  Shreek: 'Weapon abilities (other than Companion) for attacks that target it have no effect.',
};

export function answerBraggarts(ctx: Ctx, gorlokId: string, token: string | undefined): void {
  const gorlok = ctx.s.units[gorlokId];
  if (!gorlok || !token) return;
  const pick = BUCCANEERS.find((t) => t === token);
  if (!pick || !buccaneersLeft(ctx.s, gorlok).includes(pick)) {
    illegal('Pick one of the tokens on the battlefield.');
  }
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: gorlok.owner,
    label: `Tiny Braggarts: ${pick} (2+)`,
    dice: [die],
  });
  if (die <= BRAGGART_FAIL) {
    const range = rangeState(ctx.s, gorlok.owner);
    const lost = range.buccaneersLost?.[gorlok.id] ?? [];
    range.buccaneersLost = { ...range.buccaneersLost, [gorlok.id]: [...lost, pick] };
    note(ctx, `Tiny Braggarts: ${pick} is removed from the battlefield.`);
    return;
  }
  addTurnEffect(ctx, braggartEffectId(pick), `Tiny Braggarts: ${pick}`, gorlok, gorlok);
  note(ctx, `Tiny Braggarts: ${pick} for the rest of the turn (${BRAGGART_TEXT[pick]})`);
}

// Hrothgorn Mantrapper: its tokens (Bushwakka, Quiv, Luggit and Thwack, Thrafnir and the
// Bushwakka's Trap) are pack state.
registerAbility({
  id: HROTHGORNS_MANTRAPPERS_ID,
  name: "Hrothgorn's Mantrappers",
  kind: 'passive',
  bsdata: true,
});
registerAbility({ id: HUNTING_BEAST_ID, name: 'Hunting Beast', kind: 'activated', bsdata: true });
registerAbility({
  id: STALKED_EFFECT_ID,
  name: 'Stalked by Thrafnir',
  kind: 'passive',
  effectWeaponAgainst: (eff, sit) =>
    sit.attacker.id === eff.sourceUnit &&
    sit.target.id === eff.targetUnit &&
    sit.weapon.name.trim() === TRAP_LAUNCHER
      ? { ...sit.weapon, damage: { ...sit.weapon.damage, plus: sit.weapon.damage.plus + 1 } }
      : undefined,
});
registerAbility({
  id: GNOBLAR_MINIONS_ID,
  name: 'Gnoblar Minions',
  kind: 'passive',
  bsdata: true,
  rerollsHits: (self, sit, _scenario, state) =>
    sit.weapon.name.trim() === TRAP_LAUNCHER && minionsLeft(state, self).length > 0,
});
registerAbility({
  id: BUSHWAKKAS_TRAP_ID,
  name: "Bushwakka's Trap",
  kind: 'passive',
  bsdata: true,
});

/** Hrothgorn's tokens removed from the battlefield. */
const mantrappersLost = (state: GameState, hrothgorn: UnitState): string[] =>
  readRange(state, hrothgorn.owner).mantrappersLost?.[hrothgorn.id] ?? [];

/** Bushwakka, Quiv and Luggit and Thwack, while on the battlefield. */
export function minionsLeft(state: GameState, hrothgorn: UnitState): string[] {
  if (hrothgorn.status !== 'battlefield') return [];
  const lost = mantrappersLost(state, hrothgorn);
  return MINIONS.filter((t) => !lost.includes(t));
}

export const thrafnirLeft = (state: GameState, hrothgorn: UnitState): boolean =>
  hrothgorn.status === 'battlefield' && !mantrappersLost(state, hrothgorn).includes(THRAFNIR);

function loseMantrapper(ctx: Ctx, hrothgorn: UnitState, token: string): void {
  const range = rangeState(ctx.s, hrothgorn.owner);
  const lost = range.mantrappersLost?.[hrothgorn.id] ?? [];
  if (lost.includes(token)) return;
  range.mantrappersLost = { ...range.mantrappersLost, [hrothgorn.id]: [...lost, token] };
  note(ctx, `${hrothgorn.name}: ${token} is removed from the battlefield.`);
}

/** Hunting Beast: enemy units within 12" while Thrafnir is on the battlefield. */
export function huntingTargets(scenario: Scenario, state: GameState, hrothgorn: UnitState) {
  if (!thrafnirLeft(state, hrothgorn)) return [];
  return unitsOf(state, opponent(hrothgorn.owner)).filter(
    (e) => isArmyUnit(scenario, e) && unitsWithin(scenario, hrothgorn, e, HUNTING_RANGE),
  );
}

function useHuntingBeast(ctx: Ctx, hrothgorn: UnitState, target: UnitState): void {
  const { s } = ctx;
  markUsed(hrothgorn, HUNTING_BEAST_ID);
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: hrothgorn.owner, label: 'Hunting Beast (2+)', dice: [die] });
  // Thrafnir is next to one unit at a time: an earlier stalking ends.
  s.effects = (s.effects ?? []).filter(
    (e) => !(e.id === STALKED_EFFECT_ID && e.sourceUnit === hrothgorn.id),
  );
  if (die <= HUNTING_FAIL) {
    loseMantrapper(ctx, hrothgorn, THRAFNIR);
    return;
  }
  addEffect(s, {
    id: STALKED_EFFECT_ID,
    name: 'Stalked by Thrafnir',
    sourceUnit: hrothgorn.id,
    targetUnit: target.id,
    owner: hrothgorn.owner,
    expires: 'startOfNextTurn',
  });
  note(
    ctx,
    `Hunting Beast: ${target.name} is stalked by Thrafnir (+1 Damage for the Trap Launcher).`,
  );
}

/** Gnoblar Minions: each unmodified save roll of 1 for the Hrothgorn removes a gnoblar token. */
function trackMinions(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks') continue;
    const target = s.units[ev.target];
    if (!target || target.owner !== player || !onWarscroll(scenario, target, GNOBLAR_MINIONS_ID)) {
      continue;
    }
    const ones = ev.dice.save.filter((d) => d === 1).length;
    for (let i = 0; i < ones; i++) {
      const left = minionsLeft(s, target);
      if (left.length === 0) break;
      loseMantrapper(ctx, target, left[0]!);
    }
  }
}

/** The objectives and terrain features a Bushwakka's Trap can be placed next to. */
export function trapPlaces(scenario: Scenario, state: GameState): (TrapPlace & { name: string })[] {
  return [
    ...activeObjectives(scenario, state).map((o, i) => ({
      kind: 'objective' as const,
      id: o.id,
      name: `Objective ${i + 1}`,
    })),
    ...terrainFeatures(scenario, state).map((f) => ({
      kind: 'terrain' as const,
      id: f.id,
      name: f.name,
    })),
  ];
}

/** Whether `unit` is within 1" of the objective or terrain feature `place`. */
export function nearTrap(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  place: TrapPlace,
): boolean {
  if (place.kind === 'objective') {
    const o = activeObjectives(scenario, state).find((x) => x.id === place.id);
    return (
      !!o &&
      unitFootprints(scenario, unit).some(
        (fp) => footprintToPoint(fp, o.x, o.y) - OBJECTIVE_MARKER_RADIUS <= TRAP_RANGE + 1e-6,
      )
    );
  }
  const f = terrainFeatures(scenario, state).find((x) => x.id === place.id);
  return !!f && nearFeature(scenario, unit, f, TRAP_RANGE);
}

/**
 * Hrothgorn's Mantrappers: the Bushwakka's Trap is placed at the start of the first battle round
 * the Hrothgorn is on the battlefield (I360). The NPC picks the objective nearest an enemy unit.
 */
function askTrap(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const asked = readRange(s, player).trapAsked ?? [];
  const hrothgorn = unitsOf(s, player).find(
    (u) => onWarscroll(scenario, u, HROTHGORNS_MANTRAPPERS_ID) && !asked.includes(u.id),
  );
  if (!hrothgorn) return;
  const range = rangeState(s, player);
  range.trapAsked = [...asked, hrothgorn.id];
  const places = trapPlaces(scenario, s);
  if (places.length === 0) return;
  const enemies = unitsOf(s, opponent(player)).filter((e) => isArmyUnit(scenario, e));
  const gap = (p: TrapPlace): number => {
    const o = activeObjectives(scenario, s).find((x) => x.id === p.id);
    if (!o) return Infinity;
    return Math.min(
      Infinity,
      ...enemies.map((e) => Math.hypot(unitCentre(e).x - o.x, unitCentre(e).y - o.y)),
    );
  };
  const best = [...places].sort((a, b) => gap(a) - gap(b))[0]!;
  pushPackChoice(ctx, {
    packId: OGOR_PACK_ID,
    player,
    key: TRAP_KEY,
    title: "Bushwakka's Trap",
    prompt: `Pick the objective or terrain feature to place ${hrothgorn.name}'s Bushwakka's Trap next to.`,
    options: places.map((p) => ({ id: `${p.kind}:${p.id}`, label: p.name })),
    min: 1,
    max: 1,
    defaults: [`${best.kind}:${best.id}`],
    data: { unit: hrothgorn.id },
  });
}

export function placeTrap(ctx: Ctx, player: PlayerId, hrothgornId: string, pick: string): void {
  const hrothgorn = ctx.s.units[hrothgornId];
  const place = trapPlaces(ctx.scenario, ctx.s).find((p) => `${p.kind}:${p.id}` === pick);
  if (!hrothgorn || !place) illegal('Pick an objective or terrain feature.');
  const range = rangeState(ctx.s, player);
  range.traps = { ...range.traps, [hrothgorn.id]: { kind: place.kind, id: place.id } };
  note(ctx, `Bushwakka's Trap is placed next to ${place.name}.`);
}

/** Bushwakka's Trap: the first enemy unit to finish a move within 1" of it sets it off. */
function springTraps(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const traps = readRange(s, player).traps;
  if (!traps || Object.keys(traps).length === 0) return;
  for (const ev of ctx.events) {
    if (ev.t !== 'moved' || !TRAP_MOVES.includes(ev.kind)) continue;
    const enemy = s.units[ev.unit];
    if (!enemy || enemy.owner === player || enemy.status !== 'battlefield') continue;
    const now = readRange(s, player).traps ?? {};
    for (const [owner, place] of Object.entries(now)) {
      if (!nearTrap(scenario, s, enemy, place)) continue;
      const range = rangeState(s, player);
      range.traps = Object.fromEntries(
        Object.entries(range.traps ?? {}).filter(([id]) => id !== owner),
      );
      const lost = range.mantrappersLost?.[owner] ?? [];
      range.mantrappersLost = { ...range.mantrappersLost, [owner]: [...lost, TRAP_TOKEN] };
      const roll = rollD3(ctx, player, `Bushwakka's Trap on ${enemy.name}`);
      if (roll >= TRAP_TARGET) {
        inflictMortalDamage(ctx, enemy, roll, "Bushwakka's Trap", { immediate: true });
      }
      if (enemy.status !== 'battlefield') break;
    }
  }
}

/** The moves that finish next to a trap (not set-ups). */
const TRAP_MOVES: readonly string[] = [
  'normal',
  'run',
  'retreat',
  'charge',
  'pileIn',
  'powerThrough',
];

// Biggest-Game Hunter: an effect on each Bloodpelt Hunter (Damage 4 against a Monster).
registerAbility({
  id: BIGGEST_GAME_HUNTER_ID,
  name: 'Biggest-Game Hunter',
  kind: 'passive',
  bsdata: true,
  effectWeaponAgainst: (eff, sit, scenario) =>
    sit.attacker.id === eff.targetUnit &&
    sit.weapon.name.trim() === BLOODPELT_WEAPON &&
    hasKeyword(scenario, sit.target, 'MONSTER')
      ? { ...sit.weapon, damage: fixed(BIGGEST_DAMAGE) }
      : undefined,
});
registerAbility({
  id: THE_FIRST_SHOTS_MINE_ID,
  name: "The First Shot's Mine!",
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: FIRST_SHOT_EFFECT_ID,
  name: "The First Shot's Mine!",
  kind: 'passive',
  effectModifiers: (eff, sit, scenario) =>
    sit.mode === 'shoot' &&
    sit.target.id === eff.targetUnit &&
    sit.attacker.owner === eff.owner &&
    hasKeyword(scenario, sit.attacker, 'BEASTCLAW')
      ? [{ stat: 'hit', value: 1, source: "The First Shot's Mine!" }]
      : [],
});

function useFirstShot(ctx: Ctx, hunter: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, hunter.owner, THE_FIRST_SHOTS_MINE_ID);
  markUsed(hunter, THE_FIRST_SHOTS_MINE_ID);
  addEffect(ctx.s, {
    id: FIRST_SHOT_EFFECT_ID,
    name: "The First Shot's Mine!",
    sourceUnit: hunter.id,
    targetUnit: target.id,
    owner: hunter.owner,
    expires: 'phase',
  });
  note(
    ctx,
    `The First Shot's Mine!: +1 to hit for friendly Beastclaw shooting attacks that target ${target.name} this phase.`,
  );
}

/** Lays the effects that carry OM6e's passives (Biggest-Game Hunter). */
function ensureRangeEffects(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const u of armyOf(s, player)) {
    if (u.status === 'destroyed' || !onWarscroll(scenario, u, BIGGEST_GAME_HUNTER_ID)) continue;
    if (effectsOnUnit(s, u.id).some((e) => e.id === BIGGEST_GAME_HUNTER_ID)) continue;
    addEffect(s, {
      id: BIGGEST_GAME_HUNTER_ID,
      name: 'Biggest-Game Hunter',
      sourceUnit: u.id,
      targetUnit: u.id,
      owner: player,
      expires: 'battle',
    });
  }
}

GUT_ACTIVATED.push(
  {
    id: RELENTLESS_PREDATORS_ID,
    name: 'Relentless Predators',
    phase: 'movement',
    opponentsTurn: true,
    needsTarget: false,
    targets: (scenario, state, unit) =>
      state.active !== unit.owner &&
      carries(scenario, unit, RELENTLESS_PREDATORS_ID) &&
      onceFree(state, unit, RELENTLESS_PREDATORS_ID) &&
      relentlessOpen(scenario, state, unit)
        ? []
        : null,
    use: (ctx, unit) => useRelentless(ctx, unit),
  },
  {
    id: RAMPAGING_DESTRUCTION_ID,
    name: 'Rampaging Destruction',
    phase: 'charge',
    opponentsTurn: true,
    needsTarget: false,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, RAMPAGING_DESTRUCTION_ID) &&
      onceFree(state, unit, RAMPAGING_DESTRUCTION_ID) &&
      unit.charged &&
      enemiesWithin(scenario, state, unit, RAMPAGE_RANGE).length > 0
        ? []
        : null,
    use: (ctx, unit) => useRampaging(ctx, unit),
  },
  {
    id: THE_END_OF_EMPIRES_ID,
    name: 'The End of Empires',
    phase: 'charge',
    needsTarget: false,
    targets: (scenario, state, unit) =>
      state.active === unit.owner &&
      carries(scenario, unit, THE_END_OF_EMPIRES_ID) &&
      !usedThisPhase(unit, THE_END_OF_EMPIRES_ID)
        ? []
        : null,
    use: (ctx, unit) => useEndOfEmpires(ctx, unit),
  },
  {
    id: OGOR_MADE_AMMUNITION_ID,
    name: 'Ogor-Made Ammunition',
    phase: 'shooting',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, OGOR_MADE_AMMUNITION_ID) &&
      !usedThisPhase(unit, OGOR_MADE_AMMUNITION_ID)
        ? ammoTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useAmmo(ctx, unit, target!),
  },
  {
    id: THUNDEROUS_DIVERSION_ID,
    name: 'Thunderous Diversion',
    phase: 'shooting',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      state.active === unit.owner &&
      carries(scenario, unit, THUNDEROUS_DIVERSION_ID) &&
      !usedThisPhase(unit, THUNDEROUS_DIVERSION_ID)
        ? diversionTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useDiversion(ctx, unit, target!),
  },
  {
    id: THE_FIRST_SHOTS_MINE_ID,
    name: "The First Shot's Mine!",
    phase: 'shooting',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      state.active === unit.owner &&
      carries(scenario, unit, THE_FIRST_SHOTS_MINE_ID) &&
      onceFree(state, unit, THE_FIRST_SHOTS_MINE_ID)
        ? shotBy(state, unit)
        : null,
    use: (ctx, unit, target) => useFirstShot(ctx, unit, target!),
  },
  {
    id: HUNTING_BEAST_ID,
    name: 'Hunting Beast',
    phase: 'movement',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      state.active === unit.owner &&
      carries(scenario, unit, HUNTING_BEAST_ID) &&
      !usedThisPhase(unit, HUNTING_BEAST_ID)
        ? huntingTargets(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useHuntingBeast(ctx, unit, target!),
  },
);

BEAST_COMBAT.push(
  {
    id: SHOCK_AND_GORE_ID,
    name: 'Shock and Gore',
    phase: 'combat',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, SHOCK_AND_GORE_ID) &&
      onceFree(state, unit, SHOCK_AND_GORE_ID) &&
      unit.charged
        ? enemiesToPick(scenario, state, unit)
        : null,
    use: (ctx, unit, target) =>
      useRollEffect(
        ctx,
        unit,
        target!,
        SHOCK_AND_GORE_ID,
        'Shock and Gore',
        SHOCK_TARGET,
        SHOCK_EFFECT_ID,
        "-1 to wound for {target}'s attacks this turn.",
      ),
  },
  {
    id: GLUTTHORN_STAMPEDE_ID,
    name: 'Glutthorn Stampede',
    phase: 'combat',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, GLUTTHORN_STAMPEDE_ID) &&
      onceFree(state, unit, GLUTTHORN_STAMPEDE_ID) &&
      unit.charged
        ? enemiesToPick(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useStampede(ctx, unit, target!),
  },
  {
    id: A_LIGHT_SNACK_ID,
    name: 'A Light Snack',
    phase: 'combat',
    needsTarget: true,
    targets: (scenario, state, unit) =>
      carries(scenario, unit, A_LIGHT_SNACK_ID) && onceFree(state, unit, A_LIGHT_SNACK_ID)
        ? enemiesToPick(scenario, state, unit)
        : null,
    use: (ctx, unit, target) => useLightSnack(ctx, unit, target!),
  },
  {
    id: THE_RIGHT_MOTIVATION_ID,
    name: 'The Right Motivation (1 CP)',
    phase: 'combat',
    needsTarget: true,
    targets: (scenario, state, unit) => motivationTargets(scenario, state, unit),
    use: (ctx, unit, target) => useRightMotivation(ctx, unit, target!),
  },
  {
    id: TINY_BRAGGARTS_ID,
    name: 'Tiny Braggarts',
    phase: 'combat',
    needsTarget: false,
    targets: (scenario, state, unit) => (braggartsOpen(scenario, state, unit) ? [] : null),
    use: (ctx, unit) => useBraggarts(ctx, unit),
  },
);

/** OM6e bookkeeping after every action. */
function updateRange(ctx: Ctx, player: PlayerId): void {
  ensureRangeEffects(ctx, player);
  trackFeast(ctx, player);
  trackShots(ctx, player);
  trackMinions(ctx, player);
  springTraps(ctx, player);
  settleRavenous(ctx, player);
  settlePitiless(ctx, player);
  updateOi(ctx, player);
  crunchShins(ctx, player);
}

// ─── OM7: Lore of Gut Magic and Lore of the Everwinter ────────────────────────────

export const BLOOD_FEAST_ID = 'aea6-b194-048f-9118';
export const SHINCRUNCHER_ID = '30f0-cbdc-6471-88e4';
export const TALLOWFLAGE_ID = '5edd-65a7-c6c5-918d';
export const FREEZING_TAILWINDS_ID = '3806-cf14-6e21-031e';
export const PULVERISING_HAILSTORM_ID = '6a91-c703-5deb-4785';
export const FORTIFYING_HOARFROST_ID = 'd373-2edb-e803-7270';

const LORE_RANGE = 12;
const TALLOWFLAGE_RANGE = 12;
const TAILWINDS_HIGH = 6;
const HAILSTORM_HIGH = 8;
const HAILSTORM_DAMAGE = 3;
const HOARFROST_HIGH = 8;

/** Lore targets: a visible friendly Ogor Mawtribes unit wholly within 12" of the caster. */
const FRIENDLY_MAWTRIBES = {
  side: 'friendly' as const,
  range: LORE_RANGE,
  whollyWithin: true,
  keywords: [MAWTRIBES],
  filter: (scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
    isArmyUnit(scenario, t),
};
const ENEMY_IN_RANGE = {
  side: 'enemy' as const,
  range: LORE_RANGE,
  filter: (scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
    isArmyUnit(scenario, t),
};

/** Lays a lore effect on `target` until the start of the caster's next turn. */
function loreEffect(
  ctx: Ctx,
  id: string,
  name: string,
  caster: UnitState,
  target: UnitState,
  data?: ActiveEffect['data'],
): void {
  addEffect(ctx.s, {
    id,
    name,
    sourceUnit: caster.id,
    targetUnit: target.id,
    owner: caster.owner,
    expires: 'startOfNextTurn',
    ...(data ? { data } : {}),
  });
}

registerAbility({
  id: BLOOD_FEAST_ID,
  name: 'Blood Feast',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  unlimited: true,
  target: FRIENDLY_MAWTRIBES,
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    loreEffect(ctx, BLOOD_FEAST_ID, 'Blood Feast', unit, target);
    note(ctx, `Blood Feast: +1 to hit for ${target.name}'s combat attacks until your next turn.`);
  },
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: 1, source: 'Blood Feast' }]
      : [],
});

registerAbility({
  id: SHINCRUNCHER_ID,
  name: 'Shincruncher',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: ENEMY_IN_RANGE,
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    loreEffect(ctx, SHINCRUNCHER_ID, 'Shincruncher', unit, target);
    note(
      ctx,
      `Shincruncher: until your next turn, ${target.name} takes D3 mortal damage each time it ends a move or is set up.`,
    );
  },
});

/** Shincruncher: D3 mortal damage on each move a target of `player`'s spell ended this action. */
function crunchShins(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  if (!(s.effects ?? []).some((e) => e.id === SHINCRUNCHER_ID && e.owner === player)) return;
  for (const ev of [...ctx.events]) {
    if (ev.t !== 'moved' || ev.kind === 'deploy') continue;
    const unit = s.units[ev.unit];
    if (!unit || unit.status !== 'battlefield') continue;
    const crunched = effectsOnUnit(s, unit.id).some(
      (e) => e.id === SHINCRUNCHER_ID && e.owner === player,
    );
    if (!crunched) continue;
    const roll = rollD3(ctx, player, `Shincruncher on ${unit.name}`);
    inflictMortalDamage(ctx, unit, roll, 'Shincruncher', { immediate: true });
  }
}

registerAbility({
  id: TALLOWFLAGE_ID,
  name: 'Tallowflage',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: FRIENDLY_MAWTRIBES,
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    loreEffect(ctx, TALLOWFLAGE_ID, 'Tallowflage', unit, target);
    note(
      ctx,
      `Tallowflage: ${target.name} is not visible to enemy units more than 12" away until your next turn.`,
    );
  },
  effectHidesUnit: (eff, attacker, target, scenario) =>
    target.id === eff.targetUnit &&
    attacker.owner !== eff.owner &&
    unitDistance(scenario, attacker, target) > TALLOWFLAGE_RANGE,
});

registerAbility({
  id: FREEZING_TAILWINDS_ID,
  name: 'Freezing Tailwinds',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  highChantThreshold: TAILWINDS_HIGH,
  unlimited: true,
  target: FRIENDLY_MAWTRIBES,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const bonus = (roll ?? 0) >= TAILWINDS_HIGH ? 2 : 1;
    loreEffect(ctx, FREEZING_TAILWINDS_ID, 'Freezing Tailwinds', unit, target, { bonus });
    note(ctx, `Freezing Tailwinds: +${bonus} to ${target.name}'s run and charge rolls.`);
  },
  effectGrants: (eff, unit) => {
    if (unit.id !== eff.targetUnit) return {};
    const bonus = typeof eff.data?.bonus === 'number' ? eff.data.bonus : 1;
    return { runRollModifier: bonus, chargeRollModifier: bonus };
  },
});

registerAbility({
  id: PULVERISING_HAILSTORM_ID,
  name: 'Pulverising Hailstorm',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: HAILSTORM_HIGH,
  highChantSecondTarget: true,
  target: ENEMY_IN_RANGE,
  resolve: ({ ctx, target, secondTarget, roll }) => {
    if (target) inflictMortalDamage(ctx, target, HAILSTORM_DAMAGE, 'Pulverising Hailstorm');
    if (secondTarget && secondTarget.id !== target?.id && (roll ?? 0) >= HAILSTORM_HIGH) {
      inflictMortalDamage(ctx, secondTarget, HAILSTORM_DAMAGE, 'Pulverising Hailstorm');
    }
  },
});

registerAbility({
  id: FORTIFYING_HOARFROST_ID,
  name: 'Fortifying Hoarfrost',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: HOARFROST_HIGH,
  target: FRIENDLY_MAWTRIBES,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const high = (roll ?? 0) >= HOARFROST_HIGH;
    loreEffect(ctx, FORTIFYING_HOARFROST_ID, 'Fortifying Hoarfrost', unit, target, { high });
    note(
      ctx,
      `Fortifying Hoarfrost: -1 to wound${high ? ' and -1 Rend' : ''} for attacks that target ${target.name} until your next turn.`,
    );
  },
  effectModifiers: (eff, sit) =>
    sit.target.id === eff.targetUnit
      ? [
          { stat: 'wound', value: -1, source: 'Fortifying Hoarfrost' },
          ...(eff.data?.high === true
            ? [{ stat: 'rend' as const, value: -1, source: 'Fortifying Hoarfrost' }]
            : []),
        ]
      : [],
});

// ─── The extension ────────────────────────────────────────────────────────────────

export const OGOR_MAWTRIBES_EXTENSION: EngineExtension = {
  packId: OGOR_PACK_ID,
  factions: [OGOR_FACTION],
  initArmy() {
    return {};
  },
  startOfRound(ctx, player) {
    // Just a Little Closer... (Start of Battle Round), asked after the round-1 questions.
    askCloser(ctx, player);
    // Hrothgorn's Mantrappers: the Bushwakka's Trap, once the Hrothgorn is on the battlefield.
    askTrap(ctx, player);
    // Key to the Larder and Trophy Rack (Deployment Phase), once the armies are set up (I309).
    if (ctx.s.round !== 1) return;
    askFrosts(ctx, player);
    askTrophy(ctx, player);
    askLarder(ctx, player);
    askBigName(ctx, player);
  },
  startOfTurn(ctx, player) {
    useIre(ctx, player);
    resetGutTurn(ctx, player);
    const st = readState(ctx.s, player);
    if (
      !st.fed &&
      !st.eaten &&
      !st.ate &&
      !st.eatenTargets &&
      !st.poweredThrough &&
      !st.chargeRolls
    ) {
      return;
    }
    const state = stateOf(ctx.s, player);
    delete state.fed;
    delete state.eaten;
    delete state.ate;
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
    askHunt(ctx, player);
    updateGutbusters(ctx, player);
    updateBeastclaw(ctx, player);
    ensureRangeEffects(ctx, player);
    updateOi(ctx, player);
  },
  afterAction(ctx, player) {
    noteFed(ctx, player);
    trackTurn(ctx, player);
    trackGutTurn(ctx, player);
    trackBeastTurn(ctx, player);
    updateGutbusters(ctx, player);
    updateBeastclaw(ctx, player);
    settleSnowPlough(ctx, player);
    notePloughMove(ctx, player);
    settleHeadButcher(ctx, player);
    settleAlpha(ctx, player);
    updateMysteryMeat(ctx, player);
    updateMorsel(ctx, player);
    updateBearerRanges(ctx, player);
    updateRange(ctx, player);
  },
  afterActionChoices(ctx, player) {
    demolishWithButcher(ctx, player);
    resolveBrawlerguts(ctx, player);
    askBrawlerguts(ctx, player);
    settlePlough(ctx, player);
  },
  turnEndChoices(ctx, player) {
    useCoolTempers(ctx, player);
    useMoreMeat(ctx, player);
    useAteThat(ctx, player);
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
      ...gutUnitOptions(scenario, state, unit, decision),
    ];
  },
  startOfCombatOptions(scenario, state, player) {
    return [
      ...combatWindowOptions(scenario, state, player),
      ...om6CombatWindowOptions(scenario, state, player),
      ...gutCombatWindowOptions(scenario, state, player),
      ...beastCombatWindowOptions(scenario, state, player),
    ];
  },
  endOfPhaseOptions(scenario, state, player) {
    return [
      ...bullChargeReactions(scenario, state, player),
      ...om5EndOfPhaseOptions(scenario, state, player),
      ...gutReactions(scenario, state, player),
    ];
  },
  endOfMovementOptions(scenario, state, player) {
    return gutReactions(scenario, state, player);
  },
  useAbility(ctx, action) {
    if (useGutAbility(ctx, action.unit, action.abilityId, action.target)) return true;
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
      case BIG_NAME_KEY:
        if (ids[0]) useBigName(ctx, frame.player, unit, ids[0]);
        askBigName(ctx, frame.player);
        return;
      case BRAWLER_KEY:
        answerBrawlerguts(ctx, frame.player, unit, ids);
        return;
      case PLOUGH_KEY:
        usePlough(ctx, frame.player, ids[0]);
        return;
      case HUNT_KEY:
        if (ids[0] === 'yes') huntIsOn(ctx, frame.player, unit);
        return;
      case CLOSER_KEY:
        if (ids[0] && ids[0] !== 'none') useCloser(ctx, frame.player, unit, ids[0]);
        return;
      case RAMPAGING_KEY:
        answerRampaging(ctx, unit, ids[0]);
        return;
      case BRAGGART_KEY:
        answerBraggarts(ctx, unit, ids[0]);
        return;
      case TRAP_KEY:
        if (ids[0]) placeTrap(ctx, frame.player, unit, ids[0]);
        return;
      case CAULDRON_KEY:
        if (ids[0]) {
          useCauldronEffect(ctx, frame.player, unit, String(frame.data?.target ?? ''), ids[0]);
        }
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
  GREAT_CAULDRON_ID,
  TROGG_GUTS_ID,
  NASTY_TRAPS_ID,
  TASTE_FOR_THE_ARCANE_ID,
  EARTH_SHATTERING_CHARGE_ID,
  STONEHORN_AVALANCHE_ID,
  SWEEPING_TUSKS_ID,
  PRIMAL_BELLOW_ID,
  FREEZING_AURA_ID,
  CHILLING_ONSLAUGHT_ID,
  BOUNDING_LEAPS_ID,
  SHOCK_AND_GORE_ID,
  GLUTTHORN_STAMPEDE_ID,
  A_LIGHT_SNACK_ID,
  THE_RIGHT_MOTIVATION_ID,
  TINY_BRAGGARTS_ID,
  RELENTLESS_PREDATORS_ID,
  RAMPAGING_DESTRUCTION_ID,
];

/** The charge-phase abilities the NPC uses before Bull Charge. */
const NPC_CHARGE_FIRST: readonly string[] = [
  EARTH_SHATTERING_CHARGE_ID,
  STONEHORN_AVALANCHE_ID,
  THE_END_OF_EMPIRES_ID,
];

/** Conduits of Gut Magic: worth it when the Gutseers are at least this much nearer the foe. */
const NPC_CONDUIT_GAIN = 3;
/** Battlebroth: only once the units it would heal have taken this much damage. */
const NPC_BROTH_DAMAGE = 2;

/** The unit nearest to an enemy unit (the first on a tie). */
function npcFrontline(scenario: Scenario, state: GameState, units: UnitState[]) {
  const gap = (u: UnitState) => npcNearestEnemy(scenario, state, u)?.gap ?? Infinity;
  return [...units].sort((a, b) => gap(a) - gap(b))[0];
}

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
    case TROGG_GUTS_ID:
    case GREAT_CAULDRON_ID:
      return npcFrontline(scenario, state, units)?.id;
    case CONDUITS_ID: {
      // The Wizard whose spells reach further from the Gutseers.
      const seerGap = npcNearestEnemy(scenario, state, unit)?.gap ?? Infinity;
      return units.find(
        (w) => seerGap + NPC_CONDUIT_GAIN < (npcNearestEnemy(scenario, state, w)?.gap ?? Infinity),
      )?.id;
    }
    case OBLITERATING_BLAST_ID: {
      // No friendly unit in the line of fire; the most points.
      const safe = units.filter(
        (t) => !collateralTargets(scenario, state, unit, t).some((c) => c.owner === unit.owner),
      );
      return safe.sort((a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points)[0]
        ?.id;
    }
    case RAIN_OF_SCRAP_ID: {
      const dealt = scrapDealt(state, unit);
      return [...units].sort((a, b) => (dealt[b.id] ?? 0) - (dealt[a.id] ?? 0))[0]?.id;
    }
    case STONEHORN_AVALANCHE_ID:
      // Faction terrain takes 6 mortal damage.
      return (units.find((u) => profileOf(scenario, u).isFactionTerrain) ?? units[0])?.id;
    case SWEEPING_TUSKS_ID: {
      const alive = (u: UnitState) => u.models.filter((m) => m.alive).length;
      return [...units].sort((a, b) => alive(b) - alive(a))[0]?.id;
    }
    case FREEZING_AURA_ID:
    case CHILLING_ONSLAUGHT_ID:
      return [...units].sort(
        (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
      )[0]?.id;
    case WINTERS_CRUELTY_ID: {
      const dealt = crueltyDealt(state, unit);
      return [...units].sort((a, b) => (dealt[b.id] ?? 0) - (dealt[a.id] ?? 0))[0]?.id;
    }
    case TRAPPED_ID: {
      const tokens = (u: UnitState) => accomplicesOn(state, unit.owner, u.id);
      return [...units].sort((a, b) => tokens(b) - tokens(a))[0]?.id;
    }
    case BLESSED_OF_THE_OLD_ICE_ID:
      // The unit nearest the foe that is not yet in combat (it can run, then still charge).
      return npcFrontline(
        scenario,
        state,
        units.filter((u) => !inCombat(scenario, state, u)),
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

/**
 * OM7: the Lore of Gut Magic and the Lore of the Everwinter before the baseline NPC's summons.
 * Priests chant Fortifying Hoarfrost on a unit in combat, else Pulverising Hailstorm on the
 * enemy unit worth the most points, else Freezing Tailwinds on the unit nearest the foe that is not
 * in combat. Wizards cast Blood Feast on a unit in combat, else Shincruncher on the enemy unit
 * worth the most points, else Tallowflage on a unit with no enemy unit within 12"; a unit that
 * already has the effect is left out.
 */
function npcLore(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const worth = (id: string) => profileOf(scenario, state.units[id]!).points;
  const has = (id: string, abilityId: string) =>
    effectsOnUnit(state, id).some((e) => e.id === abilityId);
  const fighting = (id: string) => enemyUnitsInCombat(scenario, state, state.units[id]!).length > 0;
  const gap = (id: string) => npcNearestEnemy(scenario, state, state.units[id]!)?.gap ?? Infinity;
  const picks: [string, (ids: string[]) => string | undefined][] = [
    [FORTIFYING_HOARFROST_ID, (ids) => ids.filter(fighting).sort((a, b) => worth(b) - worth(a))[0]],
    [PULVERISING_HAILSTORM_ID, (ids) => [...ids].sort((a, b) => worth(b) - worth(a))[0]],
    [
      FREEZING_TAILWINDS_ID,
      (ids) => ids.filter((id) => !fighting(id)).sort((a, b) => gap(a) - gap(b))[0],
    ],
    [BLOOD_FEAST_ID, (ids) => ids.filter(fighting).sort((a, b) => worth(b) - worth(a))[0]],
    [SHINCRUNCHER_ID, (ids) => [...ids].sort((a, b) => worth(b) - worth(a))[0]],
    [
      TALLOWFLAGE_ID,
      (ids) =>
        ids.filter((id) => gap(id) > TALLOWFLAGE_RANGE).sort((a, b) => worth(b) - worth(a))[0],
    ],
  ];
  for (const unit of unitsOf(state, player)) {
    const options = engine.unitOptions(state, unit.id);
    for (const [abilityId, pick] of picks) {
      const option = options.find((o) => o.t === 'ability' && o.abilityId === abilityId);
      if (option?.t !== 'ability') continue;
      const target = pick(option.targets.filter((id) => !has(id, abilityId)));
      if (!target) continue;
      const action: Action = { t: 'ability', unit: unit.id, abilityId, target };
      try {
        engine.apply(state, action);
      } catch {
        continue;
      }
      return action;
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

/** Masters of Ambush: the Icebrow Hunter's party outflanks while 3 other units are set up. */
function npcOutflank(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  d: Extract<Decision, { kind: 'place' }>,
): Action | null {
  if (d.player !== player || !d.canAmbush || d.ambushAbilityId !== MASTERS_OF_AMBUSH_ID) {
    return null;
  }
  if (readBeast(state, player).outflank) return null;
  const partners = mastersPartners(engine.scenario, state, state.units[d.unit]!);
  const party = new Set([d.unit, ...partners.map((u) => u.id)]);
  const others = armyOf(state, player).filter(
    (u) => !party.has(u.id) && isArmyUnit(engine.scenario, u) && !u.inAmbush,
  );
  if (others.length < NPC_LURK_MIN_UNITS) return null;
  return { t: 'ability', unit: d.unit, abilityId: MASTERS_OF_AMBUSH_ID };
}

/** Bounding Leaps: the Yhetees are out of combat and an enemy unit is within 4". */
function npcLeaps(engine: Engine, state: GameState, unit: UnitState): boolean {
  if (inCombat(engine.scenario, state, unit)) return false;
  const near = npcNearestEnemy(engine.scenario, state, unit);
  return !!near && near.gap <= LEAP_DISTANCE + COMBAT_RANGE;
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
 *
 * OM6d: it uses every Beastclaw ability as soon as it can: Earth-Shattering Charge (its move goes
 * toward the nearest enemy unit), Stonehorn Avalanche on faction terrain first, Sweeping Tusks on
 * the unit with the most models, Primal Bellow on the Huskard itself, Freezing Aura and Chilling
 * Onslaught on the enemy unit worth the most points, Winter's Cruelty on the unit its Ice Blast
 * hurt most, Trapped! on the unit with the most accomplices, Blessed of the Old Ice on its unit
 * nearest the foe that is not in combat, Snow Plough whenever it is in combat, and Bounding Leaps
 * when an enemy unit is within 4"; Earth-Shattering Charge and Stonehorn Avalanche come before
 * Bull Charge. Masters of Ambush outflanks once 3 other units are set up. Plough the Icepath
 * carries the first unit on a normal move;
 * The Hunt Is On (from round 2) and Just a Little Closer... (the nearest enemy unit) keep their
 * defaults.
 *
 * OM6e: it uses every 2026-range ability as soon as it can: Shock and Gore, Glutthorn Stampede,
 * A Light Snack, Tiny Braggarts (the token defaults to Kagey) and The Right Motivation (a unit in
 * combat first) at the start of combat; Relentless Predators after the enemy's movement phase;
 * The End of Empires before any charge; Rampaging Destruction after a charge (a Monster in combat
 * first); Ogor-Made Ammunition, Thunderous Diversion, The First Shot's Mine! and Hunting Beast on
 * the first target. The rest are used automatically (I351 to I362).
 *
 * OM7: in the hero phase, after the army's own abilities, it casts the Lore of Gut Magic and
 * chants the Lore of the Everwinter before the baseline NPC summons manifestations (`npcLore`,
 * I363).
 */
export const OGOR_MAWTRIBES_NPC: NpcHook = {
  packId: OGOR_PACK_ID,
  factions: [OGOR_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (!d) return null;
    if (d.kind === 'reaction' && d.player === player) {
      // Earth-Shattering Charge and Stonehorn Avalanche before Bull Charge, which would end them.
      const first = (o: (typeof d.options)[number]) =>
        NPC_CHARGE_FIRST.includes(o.abilityId ?? '') ? 0 : 1;
      for (const option of [...d.options].sort((a, b) => first(a) - first(b))) {
        if (option.ability !== 'pack' || !NPC_REACTIONS.includes(option.abilityId ?? '')) continue;
        const unit = state.units[option.unit];
        if (!unit) continue;
        // Bounding Leaps: only out of combat with an enemy unit a 3" leap can reach.
        if (option.abilityId === BOUNDING_LEAPS_ID && !npcLeaps(engine, state, unit)) continue;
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
    if (d.kind === 'place' && d.reason === 'deploy') {
      return npcLurk(engine, state, player, d) ?? npcOutflank(engine, state, player, d);
    }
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
      // Conduits of Gut Magic and Vessel of the Gulping God before any spell is cast.
      const prep = npcUnitAbility(engine, state, player, d, [CONDUITS_ID, VESSEL_ID]);
      if (prep) return prep;
      const maw = npcMawOpens(engine, state, player);
      if (maw) return maw;
      // The army's own hero-phase abilities, then the lores before the baseline's summons.
      const own = npcUnitAbility(engine, state, player, d);
      if (own) return own;
      return npcLore(engine, state, player);
    }
    if (d.phase === 'charge') {
      const first = npcUnitAbility(engine, state, player, d, NPC_CHARGE_FIRST);
      if (first) return first;
    }
    return npcUnitAbility(engine, state, player, d);
  },
};

/** The first of the army's own abilities (of `only`, if given) the NPC uses now. */
function npcUnitAbility(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  d: Decision,
  only?: readonly string[],
): Action | null {
  const { scenario } = engine;
  for (const unit of unitsOf(state, player)) {
    if (unit.status !== 'battlefield') continue;
    for (const option of OGOR_MAWTRIBES_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (option.t !== 'ability') continue;
      if (only && !only.includes(option.abilityId)) continue;
      if (option.abilityId === STEP_AWAY_ID && unit.damage < NPC_STEP_AWAY_DAMAGE) continue;
      // Smash and Grab once every unit that can still charge has done so.
      if (option.abilityId === SMASH_AND_GRAB_ID && npcChargesLeft(engine, state, player)) continue;
      // Battlebroth once its units have taken some damage.
      if (
        option.abilityId === BATTLEBROTH_ID &&
        battlebrothTargets(scenario, state, unit).reduce((n, u) => n + u.damage, 0) <
          NPC_BROTH_DAMAGE
      ) {
        continue;
      }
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
}
registerNpcHook(OGOR_MAWTRIBES_NPC);
