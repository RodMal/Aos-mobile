/**
 * The other 2026 Seraphon warscroll abilities (task D1g), from data/factions/seraphon.json.
 * Registered by the Seraphon extension (`seraphonExtension.ts`).
 *
 * - Thick Scales (Kroxigor, Kroxigor Warspawned), passive: -1 to the Rend of ranged weapons used
 *   for shooting attacks that target the unit (I297).
 * - Enforcer of the Great Plan (Saurus Scar-Veteran, on foot and on Carnosaur), Once Per Turn
 *   (Army), Any Combat Phase: for the rest of the turn, the unit's Relic Celestite Weapon has
 *   Crit (2 Hits) and +X Attacks, X being the asterisms witnessed when it is used. Offered in the
 *   start-of-combat window of each combat phase, to a unit in combat (I298).
 * - Devour (Saurus Scar-Veteran on Carnosaur), Once Per Turn (Army), Any Combat Phase: pick an
 *   enemy unit in combat and roll a dice (3 dice if it has 10 or more models); each roll above
 *   its Health slays a model, then Heal (X), X the models slain. Offered in the same window (I600).
 * - Wings of Tepok (Skink Starpriest), Once Per Turn (Army), Your Hero Phase: a visible friendly
 *   Seraphon unit wholly within 12"; on a 2+ it has Fly until the start of the player's next turn
 *   (I601).
 * - Envenomed and Entangled (Hunters of Huanchi), Once Per Turn (Army), Any Shooting Phase: an
 *   enemy unit its Bolas or Dartpipe shot at this turn; on a 3+ the target rolls 1 dice fewer for
 *   charge rolls (to a minimum of 1) until the start of the player's next turn. Offered after the
 *   unit has shot, in the shooting phase (I602).
 * - Invigorated by Slaughter (Aggradon Lancers), passive: once the unit's Fight ability is
 *   resolved, Heal (D3) it (I606).
 * - Shredding Charge (Aggradon Lancers), Once Per Turn (Army), Any Charge Phase: if the unit
 *   charged this phase, an enemy unit within 1"; a dice for each of its models within 3" of the
 *   target, +1 against Infantry, and 1 mortal damage for each 4+. Offered after the charge (I607).
 * - Cunning Skirmishers (Skinks), Once Per Turn (Army), Any Combat Phase: an enemy non-Monster,
 *   non-War Machine unit in combat with the Skinks must pile in toward them for the rest of the
 *   turn while it is in combat with them. Offered in the start-of-combat window (I608).
 * - Scorching Splash (Spawn of Chotec), Once Per Turn (Army), Any Shooting Phase: the enemy unit
 *   all of its shooting attacks targeted this phase; a dice, +1 if it has 5 or more models, and on
 *   a 4+ it is Scorched for the battle: its attacks ignore positive modifiers to hit and wound
 *   rolls. Offered after the Spawn has shot, in the shooting phase (I609).
 * - Sun Acolytes (Spawn of Chotec), passive: 3 tokens, +1 control score each; with none, a
 *   maximum control score of 1. A token is removed for each unmodified save roll of 1 for the
 *   unit, once the action's attacks are resolved (I610).
 * - Fury of the Pack (Saurus Scar-Veteran on Aggradon), a command (1 CP), Once Per Turn (Army),
 *   Any Combat Phase: a visible friendly Aggradon Lancers unit wholly within 12"; for the rest of
 *   the turn its Companion weapons get +1 Attacks for each of its models that is slain, and it
 *   cannot use commands for the rest of the phase. Offered in the start-of-combat window (I611).
 * - Chargebreakers (Kroxigor), Once Per Turn (Army), Any Charge Phase: if the unit has not
 *   charged and is in combat with an enemy unit that charged this turn, it can move up to 3"
 *   ending in combat with such a unit; then +1 Damage for its melee weapons for the turn. Offered
 *   once the opponent has finished its charge phase (I612).
 * - Priestly Attendants (Slann Starmaster), Reaction: you declared a Spell for this unit in your
 *   turn: remove ritual points from a visible friendly Seraphon Priest within 12", +1 to the
 *   casting roll for each. A roll reaction, one option per number of points; the points come
 *   from the eligible Priest that has the most (I613).
 * - Dead for Innumerable Ages (Lord Kroak), passive: the first time the unit would be destroyed
 *   by damage points, it is not destroyed, the rest of the damage has no effect and it heals 12
 *   (it is destroyed if it cannot be healed). For the rest of the battle it can use only Spell,
 *   Unbind and Banish abilities, and enemy units can ignore its combat range for their moves and
 *   ignore it when they are set up (I614).
 * - Will of the Slann (Slann Starmaster), Spell, Your Hero Phase, casting value 6: until the start
 *   of your next turn, while the Slann contests an objective, other visible friendly Seraphon
 *   units wholly within 9" of it also count as contesting that objective (I615).
 * - Cupped Hands of the Old Ones (Saurus Astrolith Bearer), Once Per Turn (Army), Reaction: a
 *   visible friendly Seraphon unit wholly within 12" was picked as the target of a non-Core
 *   ability: roll a dice, +1 per asterism witnessed, on a 6+ that ability has no effect on it.
 *   Used on the first enemy Spell or Prayer that picks such a unit in a turn (I617).
 * - Might of the Old Ones (Lord Kroak), Spell, Your Hero Phase, casting value 7: a visible friendly
 *   Seraphon unit wholly within 12"; for each asterism witnessed, pick 1 of 4 effects until the
 *   start of your next turn (Terrifying Presence, Supreme Fortitude, Relentless Pursuit,
 *   Unwavering Vigilance). The effects are picked once the spell is cast (I618).
 * - Focused Realmshaping (Realmshaper Engine), Your Hero Phase: with a friendly Seraphon Wizard
 *   within 3" of the engine, another terrain feature within 24": on a 3+ it has the Obscuring
 *   terrain ability for the rest of the battle. One option per terrain feature (I619).
 * - Leaping Horror (Saurus Scar-Veteran on Aggradon), Once Per Turn (Army), Any Combat Phase: if
 *   the unit charged this turn, a visible enemy Hero within 12"; roll 2D6 and move up to that
 *   far, ending in combat with the target. Offered at the start of the combat phase (I620).
 * - Bloodroar (Saurus Oldblood on Carnosaur), passive: once the unit has charged this turn, -5 to
 *   the control scores of enemy non-Monster units in combat with it, checked after each action (I621).
 * - Crimson Frenzy (Saurus Oldblood on Carnosaur), Once Per Turn (Army), Any Combat Phase: +1 to
 *   hit for its Companion weapons for the rest of the turn while any enemy unit has been destroyed
 *   this turn. Offered at the start of the combat phase (I622).
 * - Troglodon Regeneration and Geomantic Divination (Skink Oracle on Troglodon), End of Any
 *   Turn, used for you: Heal (D3); 1 ritual point within 6" of the centre, once per turn (I623, I624).
 * - Noxious Roar (Skink Oracle on Troglodon), Once Per Turn (Army), Any Combat Phase: D6 (+1 vs 10+
 *   models), on 3+ critical hits on 5+ against the target this turn (I625).
 * - Dispersed Formation (Ripperdactyl and Terradon Riders): coherency range 2" (I626).
 * - Blot Toad (Ripperdactyl Riders), asked at the start of the first round; Scent of Blot Toad
 *   (Ripperdactyl Chief), your shooting phase; Toad Rage, +1 Attacks and Rend for the Jaws and
 *   Talons against a unit with a Blot Toad (I627, I628).
 * - Warspawned (Kroxigor Warspawned), start of the combat phase if it charged or holds an
 *   objective: +1 Attacks for its melee weapons this turn (I629). Beast (Terrawings): maximum
 *   control score 1 (I630). Wrath of the Seraphon (Saurus Scar-Veteran): saves of 6 nearby hit
 *   back (I631).
 * - Cosmic Engine (Engine of the Gods): an aura for each witnessed asterism over friendly Seraphon
 *   units wholly within 12" (I632).
 * - Deadly Cargo (Terradon Riders) and Chief's Deadly Cargo (Terradon Chief): after a Move
 *   ability, mortal damage on an enemy unit it passed across, once per phase each (I633).
 * - Commander of the Skies (Terradon Chief), once per battle in your movement phase: a Terradon
 *   or Ripperdactyl Riders unit set up again wholly within 6" of it, more than 9" from enemies (I634).
 * - Residual Shocks (Raptadon Chargers), once its Fight is resolved: -1 to hit for the combat
 *   attacks of an enemy unit it damaged, for the rest of the turn (I635).
 * - Enhancements: Arcane Determination, +10 control score near a friendly Manifestation (I636);
 *   Chameleonic Camouflage, hidden from enemies more than 12" away until it moves (I637);
 *   Golden Almanac, the bearer and a friendly unit set up again near a battlefield edge (I638);
 *   Lord of Space and Time, stored time points that halve enemy Move (I639);
 *   Chosen Hunter, a hunted enemy, +2" Move for nearby Infantry and an extra asterism target (I640);
 *   Starlight Summons, the Engine of the Gods' ritual points that return slain models (I641);
 *   Circling Terrawings, Ward (5+) for a friendly Monster, paid for by the Terrawings (I642);
 *   Deadly Cohesion and Swooping Assault, retreats with no mortal damage (I643, I644);
 *   Inspire Carnage, the Oldblood's nearby units pile in and deal mortal damage (I645);
 *   Concentrated Beam, solar focus points and +X Damage for the Solar Engine (I646);
 *   the Scourge of Aqshy Slann's Celestial Unmaking and Cometary Alignment (I647, I648);
 *   its Arcane Aureole, rage dice for a Manifestation's melee Damage (I649);
 *   the Scourge of Aqshy Scar-Veteran's The Hunt Begins and Saurian Ambush (I850, I851);
 *   its Reptilian Instincts, a reaction to an enemy Shoot ability (I852);
 *   the heroic trait Arcane Receptivity, a lasting spell and unbind focus (I853);
 *   Calm and Collected is in `seraphonExtension.ts` (I854);
 *   the artefact Crest of Chotec, which targets a point on the battlefield (I855).
 */
import {
  abilitiesOf,
  addEffect,
  effectsOnUnit,
  hasEffectiveKeyword,
  registerAbility,
  ritualPointsBarred,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import type { PlayerId } from '../../engine/types.js';
import { d6, d6s, illegal, rollD3 } from '../../engine/ctx.js';
import { commandBlocker } from '../../engine/eligibility.js';
import { useCommandOn } from '../../engine/commands.js';
import {
  healUnit,
  inflictMortalDamage,
  modelRoom,
  returnPosition,
  slayOneModel,
} from '../../engine/damage.js';
import { healingPrevented } from '../../engine/abilities/effects.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  enemiesInCombat,
  footprintsDistance,
  hasKeyword,
  isFactionTerrainUnit,
  modelsWithinRangeOf,
  opponent,
  profileOf,
  unitsOf,
  unitDistance,
  unitFootprints,
  pointInReach,
  unitsWithin,
  unitWhollyWithin,
  combatTargets,
} from '../../engine/query.js';
import { rampageSwallowed } from '../../engine/rampage.js';
import { isUnitVisible, segmentCrossesPolygon, unitWithinTerrain } from '../../engine/terrain.js';
import { priestLevelOf } from '../../engine/abilities/magic.js';
import type { Weapon } from '../../data/profile.js';
import type { Footprint } from '../../geom/index.js';
import { footprintClosestPoints, footprintPolygon, pointFootprint } from '../../geom/index.js';
import type { UnitGrants } from '../../engine/abilities/types.js';
import type {
  ActiveEffect,
  Decision,
  GameState,
  ReactionOption,
  Scenario,
  UnitId,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import { asterismCount, witnessedAsterisms, type Asterism } from './seraphon.js';
import { contestedObjective } from '../core/objectives.js';
import { pushPackChoice } from '../../engine/extensions.js';
import type { PackChoiceFrame, PackJson } from '../../engine/types.js';
import { pileInDistance } from '../../engine/movement.js';
import { clampFury } from '../core/fury.js';
import { registerReserveDeploy, undeployed } from '../../engine/reserve.js';
import { noteDeployed } from '../../engine/deployment.js';
import { startRound } from '../../engine/turns.js';
import { SERAPHON_PACK_ID, moveOf } from './seraphon.js';
import { CHOSEN_HUNTER_ID, chosenPrey } from './seraphonTraits.js';

export const THICK_SCALES_IDS = ['c452-58ba-e612-df07', '0570-cf1b-37ea-1473'] as const;
/** Enforcer of the Great Plan: the Saurus Scar-Veteran's, then the one on Carnosaur. */
export const ENFORCER_IDS = ['4a4c-b268-8ec0-3a38', '61ac-f0b3-3667-7b0f'] as const;
/** The army's once-per-turn mark for Enforcer of the Great Plan, whichever warscroll used it. */
export const ENFORCER_USED = 'enforcer-of-the-great-plan';
/** Enforcer of the Great Plan's effect on the user, for the rest of the turn. */
export const ENFORCER_EFFECT_ID = 'enforcer-of-the-great-plan:effect';
const RELIC_CELESTITE_WEAPON = 'Relic Celestite Weapon';

// ─── Thick Scales ─────────────────────────────────────────────────────────────

for (const id of THICK_SCALES_IDS) {
  registerAbility({
    id,
    name: 'Thick Scales',
    kind: 'passive',
    bsdata: true,
    defenceModifiers: (self, sit) =>
      sit.target.id === self.id && sit.mode === 'shoot' && sit.weapon.kind === 'ranged'
        ? [{ stat: 'rend', value: -1, source: 'Thick Scales' }]
        : [],
  });
}

// ─── Enforcer of the Great Plan ───────────────────────────────────────────────

const enforcerIdOf = (scenario: Scenario, unit: UnitState): string | undefined =>
  abilitiesOf(scenario, unit).find((a) => (ENFORCER_IDS as readonly string[]).includes(a.id))?.id;

/** Enforcer of the Great Plan, offered at the start of any combat phase to a unit in combat. */
export function enforcerOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  const id = enforcerIdOf(scenario, unit);
  if (
    !id ||
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    isFactionTerrainUnit(scenario, unit) ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(ENFORCER_USED) ||
    enemiesInCombat(scenario, state, unit).length === 0
  ) {
    return [];
  }
  return [
    {
      ability: 'pack',
      abilityId: id,
      name: 'Enforcer of the Great Plan',
      unit: unit.id,
      cost: 0,
      targets: [],
    },
  ];
}

export function useEnforcer(ctx: Ctx, unit: UnitState): void {
  if (enforcerOptions(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Enforcer of the Great Plan cannot be used now.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), ENFORCER_USED];
  const x = asterismCount(ctx.scenario, ctx.s, unit.owner);
  addEffect(ctx.s, {
    id: ENFORCER_EFFECT_ID,
    name: 'Enforcer of the Great Plan',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
    data: { attacks: x },
  });
  ctx.events.push({
    t: 'note',
    text:
      `Enforcer of the Great Plan: ${unit.name}'s ${RELIC_CELESTITE_WEAPON} has Crit (2 Hits)` +
      (x > 0 ? ` and +${x} Attacks` : '') +
      ' for the rest of the turn.',
  });
}

/** The Relic Celestite Weapon with Crit (2 Hits) and `x` more attacks. */
function enforced(weapon: Weapon, x: number): Weapon {
  if (weapon.name !== RELIC_CELESTITE_WEAPON) return weapon;
  const crit = weapon.abilities.some((a) => a.t === 'crit2Hits');
  return {
    ...weapon,
    attacks: { ...weapon.attacks, plus: weapon.attacks.plus + x },
    abilities: crit ? weapon.abilities : [...weapon.abilities, { t: 'crit2Hits' }],
    abilityText: crit ? weapon.abilityText : [...weapon.abilityText, 'Crit (2 Hits)'],
  };
}

for (const id of ENFORCER_IDS) {
  registerAbility({ id, name: 'Enforcer of the Great Plan', kind: 'activated', bsdata: true });
}
registerAbility({
  id: ENFORCER_EFFECT_ID,
  name: 'Enforcer of the Great Plan',
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id ? enforced(weapon, Number(eff.data?.attacks ?? 0)) : weapon,
});

// ─── Devour ───────────────────────────────────────────────────────────────────

export const DEVOUR_ID = '5c88-899a-7a7b-c3c1';

/** Enemy units in combat with `unit` that Devour can pick. */
export const devourTargets = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  combatTargets(scenario, state, unit);

/** Devour's dice against `target`: 3 if it has 10 or more models, else 1. */
export const devourDice = (target: UnitState): number =>
  aliveIndices(target).length >= 10 ? 3 : 1;

/** Devour, offered at the start of any combat phase to the bearer in combat. */
export function devourOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(DEVOUR_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === DEVOUR_ID)
  ) {
    return [];
  }
  const targets = devourTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          ability: 'pack',
          abilityId: DEVOUR_ID,
          name: 'Devour',
          unit: unit.id,
          cost: 0,
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useDevour(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const option = devourOptions(ctx.scenario, ctx.s, unit)[0];
  if (!option) illegal('Devour cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !(option.targets ?? []).includes(target.id)) {
    illegal('Devour: pick an enemy unit in combat with this unit.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), DEVOUR_ID];
  const health = profileOf(ctx.scenario, target).health;
  const dice = d6s(ctx, devourDice(target));
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Devour', dice });
  let slain = 0;
  for (const d of dice) {
    if (d <= health || target.status !== 'battlefield') continue;
    slayOneModel(ctx, target, 'Devour');
    slain++;
  }
  ctx.events.push({
    t: 'note',
    text:
      slain === 0
        ? `Devour: no roll above ${target.name}'s Health of ${health}.`
        : `Devour: ${slain} ${slain === 1 ? 'model' : 'models'} of ${target.name} slain.`,
  });
  if (slain > 0) healUnit(ctx, unit, slain, 'Devour');
}

registerAbility({ id: DEVOUR_ID, name: 'Devour', kind: 'activated', bsdata: true });

// ─── Wings of Tepok ───────────────────────────────────────────────────────────

export const WINGS_OF_TEPOK_ID = '6ae0-72fc-04af-4b7b';
/** Wings of Tepok's Fly on its target, until the start of the player's next turn. */
export const WINGS_OF_TEPOK_FLY_ID = '6ae0-72fc-04af-4b7b:fly';
const WINGS_RANGE = 12;

/** Visible friendly SERAPHON units wholly within 12" of `unit` that Wings of Tepok can pick. */
export const wingsTargets = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  unitsOf(state, unit.owner).filter(
    (t) =>
      t.status === 'battlefield' &&
      !t.isManifestation &&
      !isFactionTerrainUnit(scenario, t) &&
      hasKeyword(scenario, t, 'SERAPHON') &&
      unitWhollyWithin(scenario, unit, t, WINGS_RANGE) &&
      (t.id === unit.id || isUnitVisible(scenario, state, unit, t)),
  );

/** Wings of Tepok in the bearer's own hero phase, once a turn for the army. */
export function wingsOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'hero' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(WINGS_OF_TEPOK_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === WINGS_OF_TEPOK_ID)
  ) {
    return [];
  }
  const targets = wingsTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: WINGS_OF_TEPOK_ID,
          name: 'Wings of Tepok',
          kind: 'activated',
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useWings(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = wingsOptions(ctx.scenario, ctx.s, unit, decision)[0];
  if (!option || option.t !== 'ability') illegal('Wings of Tepok cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !option.targets.includes(target.id)) {
    illegal('Wings of Tepok: pick a visible friendly Seraphon unit wholly within 12".');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), WINGS_OF_TEPOK_ID];
  const [die = 1] = d6s(ctx, 1);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Wings of Tepok', dice: [die] });
  if (die < 2) {
    ctx.events.push({ t: 'note', text: `Wings of Tepok: ${die}, no effect.` });
    return;
  }
  addEffect(ctx.s, {
    id: WINGS_OF_TEPOK_FLY_ID,
    name: 'Wings of Tepok (Fly)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Wings of Tepok: ${die}. ${target.name} has Fly until the start of your next turn.`,
  });
}

/** Whether `unit` already has Fly, so Wings of Tepok would add nothing. */
export const flies = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  hasEffectiveKeyword(scenario, state, unit, 'FLY');

registerAbility({ id: WINGS_OF_TEPOK_ID, name: 'Wings of Tepok', kind: 'activated', bsdata: true });
registerAbility({
  id: WINGS_OF_TEPOK_FLY_ID,
  name: 'Wings of Tepok (Fly)',
  kind: 'activated',
  effectGrants: (eff, u) => (u.id === eff.targetUnit ? { keywords: ['FLY'] } : {}),
});

// ─── Envenomed and Entangled ──────────────────────────────────────────────────

export const ENVENOMED_ID = 'dc86-41e3-0076-73f1';
const BOLAS = 'Bolas or Dartpipe';
/** The mark on a unit whose Bolas or Dartpipe shot at `target` this turn (cleared each turn). */
const shotMark = (target: UnitId): string => `${ENVENOMED_ID}:shot:${target}`;

/** After each action: record the enemy units a Bolas or Dartpipe of `player`'s shot at. */
export function envenomedAfterAction(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t !== 'attacks' || e.mode !== 'shoot' || e.weapon !== BOLAS) continue;
    if (isFactionTerrainUnit(ctx.scenario, ctx.s.units[e.target]!)) continue;
    const unit = ctx.s.units[e.attacker];
    if (!unit || unit.owner !== player) continue;
    if (!abilitiesOf(ctx.scenario, unit).some((a) => a.id === ENVENOMED_ID)) continue;
    const mark = shotMark(e.target);
    if (!(unit.abilitiesUsed ?? []).includes(mark)) {
      unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), mark];
    }
  }
}

/** Envenomed and Entangled in a shooting phase, on the units this unit's Bolas shot at. */
export function envenomedOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'shooting' ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(ENVENOMED_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === ENVENOMED_ID)
  ) {
    return [];
  }
  const targets = (unit.abilitiesUsed ?? [])
    .filter((m) => m.startsWith(`${ENVENOMED_ID}:shot:`))
    .map((m) => state.units[m.slice(`${ENVENOMED_ID}:shot:`.length)])
    .filter((t): t is UnitState => !!t && t.status === 'battlefield');
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: ENVENOMED_ID,
          name: 'Envenomed and Entangled',
          kind: 'activated',
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useEnvenomed(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = envenomedOptions(ctx.scenario, ctx.s, unit, decision)[0];
  if (!option || option.t !== 'ability') illegal('Envenomed and Entangled cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !option.targets.includes(target.id)) {
    illegal('Envenomed and Entangled: pick an enemy unit this unit shot at this turn.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), ENVENOMED_ID];
  const [die = 1] = d6s(ctx, 1);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Envenomed and Entangled', dice: [die] });
  if (die < 3) {
    ctx.events.push({ t: 'note', text: `Envenomed and Entangled: ${die}, no effect.` });
    return;
  }
  addEffect(ctx.s, {
    id: ENVENOMED_ID,
    name: 'Envenomed and Entangled (1 charge die fewer)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Envenomed and Entangled: ${die}. ${target.name} rolls 1 dice fewer for charge rolls until the start of your next turn.`,
  });
}

registerAbility({
  id: ENVENOMED_ID,
  name: 'Envenomed and Entangled',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff, u) => (u.id === eff.targetUnit ? { chargeDiceFewer: 1 } : {}),
});

// ─── Scaled Protectors (Sunblood Pack) ────────────────────────────────────────

/** The Sunblood Pack's Scaled Protectors (The Jaws of Itzl's ability of that name is 28b6). */
export const SCALED_PROTECTORS_ID = '0c76-2101-7a61-c56c';
/** Its effect: save rolls for the unit ignore modifiers until the start of the player's next turn. */
export const SCALED_PROTECTORS_EFFECT_ID = '0c76-2101-7a61-c56c:effect';

/** Scaled Protectors in the unit's own hero phase, once a turn for the army, on itself. */
export function scaledProtectorsOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'hero' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(SCALED_PROTECTORS_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === SCALED_PROTECTORS_ID)
  ) {
    return [];
  }
  return [
    {
      t: 'ability',
      abilityId: SCALED_PROTECTORS_ID,
      name: 'Scaled Protectors',
      kind: 'activated',
      targets: [],
    },
  ];
}

export function useScaledProtectors(ctx: Ctx, unit: UnitState): void {
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (scaledProtectorsOptions(ctx.scenario, ctx.s, unit, decision).length === 0) {
    illegal('Scaled Protectors cannot be used now.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), SCALED_PROTECTORS_ID];
  addEffect(ctx.s, {
    id: SCALED_PROTECTORS_EFFECT_ID,
    name: 'Scaled Protectors (ignore save modifiers)',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Scaled Protectors: ${unit.name} ignores modifiers to save rolls until the start of your next turn.`,
  });
}

registerAbility({
  id: SCALED_PROTECTORS_ID,
  name: 'Scaled Protectors',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: SCALED_PROTECTORS_EFFECT_ID,
  name: 'Scaled Protectors (ignore save modifiers)',
  kind: 'activated',
  effectGrants: (eff, u) => (u.id === eff.targetUnit ? { ignoreSaveModifiers: true } : {}),
});

// ─── Venomites (Sunblood Pack) ────────────────────────────────────────────────

/** The Sunblood Pack's Venomites token: -1 to hit for combat attacks on the pack while it is there. */
export const VENOMITES_ID = '0c9a-83a3-310f-ca7b';
/** The Venomites have been removed (an unmodified save roll of 1), for the rest of the battle. */
export const VENOMITES_GONE_ID = '0c9a-83a3-310f-ca7b:gone';

/** Whether `unit` still has its Venomites token. */
export const hasVenomites = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === VENOMITES_ID) &&
  !effectsOnUnit(state, unit.id).some((e) => e.id === VENOMITES_GONE_ID);

/**
 * After an action: a unit of `player`'s that made an unmodified save roll of 1 loses its Venomites
 * token once the attacks are resolved (the damage point is still inflicted).
 */
export function venomitesAfterAction(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t !== 'attacks' || !e.dice.save.includes(1)) continue;
    const unit = ctx.s.units[e.target];
    if (!unit || unit.owner !== player || !hasVenomites(ctx.scenario, ctx.s, unit)) continue;
    addEffect(ctx.s, {
      id: VENOMITES_GONE_ID,
      name: 'Venomites removed',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'battle',
    });
    ctx.events.push({
      t: 'note',
      text: `Venomites: a save roll of 1 for ${unit.name}. Its Venomites are removed.`,
    });
  }
}

registerAbility({
  id: VENOMITES_ID,
  name: 'Venomites',
  kind: 'passive',
  bsdata: true,
  defenceModifiers: (self, sit, scenario, state) =>
    sit.target.id === self.id && sit.mode === 'fight' && hasVenomites(scenario, state, self)
      ? [{ stat: 'hit', value: -1, source: 'Venomites' }]
      : [],
});
registerAbility({ id: VENOMITES_GONE_ID, name: 'Venomites removed', kind: 'passive' });

// ─── Sacred Edifice (Realmshaper Engine) ──────────────────────────────────────

export const SACRED_EDIFICE_ID = 'a2c5-1d2c-f359-001d';
/** Sacred Edifice on one enemy unit: +1 to hit for friendly Seraphon combat attacks on it. */
export const SACRED_EDIFICE_EFFECT_ID = 'a2c5-1d2c-f359-001d:effect';
const SACRED_EDIFICE_RANGE = 9;

/** The enemy units within 9" of the Realmshaper Engine `terrain` (Sacred Edifice's targets). */
export const sacredEdificeTargets = (
  scenario: Scenario,
  state: GameState,
  terrain: UnitState,
): UnitState[] =>
  Object.values(state.units).filter(
    (e) =>
      e.owner !== terrain.owner &&
      e.status === 'battlefield' &&
      unitsWithin(scenario, terrain, e, SACRED_EDIFICE_RANGE),
  );

/** Sacred Edifice, offered in the start-of-combat window when an enemy unit is within 9". */
export function sacredEdificeOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    (unit.abilitiesUsed ?? []).includes(SACRED_EDIFICE_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === SACRED_EDIFICE_ID)
  ) {
    return [];
  }
  const targets = sacredEdificeTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          ability: 'pack',
          abilityId: SACRED_EDIFICE_ID,
          name: 'Sacred Edifice',
          unit: unit.id,
          cost: 0,
          targets: [],
        },
      ];
}

export function useSacredEdifice(ctx: Ctx, unit: UnitState): void {
  if (sacredEdificeOptions(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Sacred Edifice cannot be used now.');
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), SACRED_EDIFICE_ID];
  const targets = sacredEdificeTargets(ctx.scenario, ctx.s, unit);
  for (const t of targets) {
    addEffect(ctx.s, {
      id: SACRED_EDIFICE_EFFECT_ID,
      name: 'Sacred Edifice (+1 to hit for Seraphon combat attacks)',
      sourceUnit: unit.id,
      targetUnit: t.id,
      owner: unit.owner,
      expires: 'turn',
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Sacred Edifice: +1 to hit for Seraphon combat attacks on ${targets.map((t) => t.name).join(', ')} this turn.`,
  });
}

registerAbility({ id: SACRED_EDIFICE_ID, name: 'Sacred Edifice', kind: 'activated', bsdata: true });
registerAbility({
  id: SACRED_EDIFICE_EFFECT_ID,
  name: 'Sacred Edifice',
  kind: 'activated',
  effectModifiers: (eff, sit, scenario) =>
    sit.target.id === eff.targetUnit &&
    sit.mode === 'fight' &&
    sit.attacker.owner === eff.owner &&
    hasKeyword(scenario, sit.attacker, 'SERAPHON')
      ? [{ stat: 'hit', value: 1, source: 'Sacred Edifice' }]
      : [],
});

// ─── Invigorated by Slaughter (Aggradon Lancers) ─────────────────────────────

export const INVIGORATED_ID = '368b-40e7-fe7b-884f';
/** Marks a unit whose Fight ability this turn has already been followed by its Heal (D3). */
export const INVIGORATED_SEEN_ID = '368b-40e7-fe7b-884f:seen';

/** Stack frames that mean an ability, attack or move is still being resolved. */
const RESOLVING: ReadonlySet<string> = new Set([
  'resolve',
  'allocate',
  'targets',
  'place',
  'spell',
  'prayer',
  'castReact',
  'chantReact',
  'ability',
  'sweep',
  'vengeance',
]);

/**
 * Once a unit with Invigorated by Slaughter has fought and its Fight ability is resolved, Heal
 * (D3) it. Run after every action for the unit's owner.
 */
export function invigoratedAfterAction(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  for (const unit of unitsOf(s, player)) {
    if (!abilitiesOf(scenario, unit).some((a) => a.id === INVIGORATED_ID)) continue;
    const seen = effectsOnUnit(s, unit.id).some((e) => e.id === INVIGORATED_SEEN_ID);
    if (!unit.fought) {
      // A unit allowed to fight again this phase heals again after that fight.
      if (seen) {
        s.effects = (s.effects ?? []).filter(
          (e) => !(e.id === INVIGORATED_SEEN_ID && e.targetUnit === unit.id),
        );
      }
      continue;
    }
    if (seen || s.stack.some((f) => RESOLVING.has(f.t))) continue;
    addEffect(s, {
      id: INVIGORATED_SEEN_ID,
      name: 'Invigorated by Slaughter (used this turn)',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'turn',
    });
    if (unit.status !== 'battlefield') continue;
    const roll = rollD3(ctx, unit.owner, `Invigorated by Slaughter: Heal (D3) ${unit.name}`);
    if (healUnit(ctx, unit, roll, 'Invigorated by Slaughter') === 0 && unit.damage === 0) {
      ctx.events.push({
        t: 'note',
        text: `Invigorated by Slaughter: ${unit.name} has no damage to heal.`,
      });
    }
  }
}

registerAbility({
  id: INVIGORATED_ID,
  name: 'Invigorated by Slaughter',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: INVIGORATED_SEEN_ID,
  name: 'Invigorated by Slaughter (used this turn)',
  kind: 'passive',
});

// ─── Shredding Charge (Aggradon Lancers) ─────────────────────────────────────

export const SHREDDING_CHARGE_ID = 'e9ee-bb96-f756-7cce';
const SHREDDING_RANGE = 3;

/** Enemy units within 1" of `unit` that Shredding Charge can pick. */
export const shreddingChargeTargets = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] =>
  unitsOf(state, unit.owner === 0 ? 1 : 0).filter(
    (e) =>
      e.status === 'battlefield' &&
      !isFactionTerrainUnit(scenario, e) &&
      unitsWithin(scenario, unit, e, 1),
  );

/** Shredding Charge in any charge phase, once a turn for the army, by a unit that charged. */
export function shreddingChargeOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'charge' ||
    decision.player !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    !unit.charged ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(SHREDDING_CHARGE_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === SHREDDING_CHARGE_ID)
  ) {
    return [];
  }
  const targets = shreddingChargeTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: SHREDDING_CHARGE_ID,
          name: 'Shredding Charge',
          kind: 'activated',
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useShreddingCharge(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const decision: Decision = { kind: 'main', player: unit.owner, phase: ctx.s.phase };
  const option = shreddingChargeOptions(ctx.scenario, ctx.s, unit, decision)[0];
  if (!option || option.t !== 'ability') illegal('Shredding Charge cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !option.targets.includes(target.id)) {
    illegal('Shredding Charge: pick an enemy unit within 1" of this unit.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), SHREDDING_CHARGE_ID];
  const models = modelsWithinRangeOf(ctx.scenario, unit, target, SHREDDING_RANGE).length;
  const bonus = hasKeyword(ctx.scenario, target, 'INFANTRY') ? 1 : 0;
  const dice = d6s(ctx, models);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Shredding Charge', dice });
  const mortal = dice.filter((d) => d + bonus >= 4).length;
  if (mortal === 0) {
    ctx.events.push({ t: 'note', text: `Shredding Charge: no mortal damage on ${target.name}.` });
    return;
  }
  ctx.events.push({
    t: 'note',
    text: `Shredding Charge: ${mortal} mortal damage on ${target.name}.`,
  });
  inflictMortalDamage(ctx, target, mortal, 'Shredding Charge');
}

registerAbility({
  id: SHREDDING_CHARGE_ID,
  name: 'Shredding Charge',
  kind: 'activated',
  bsdata: true,
});

// ─── Cunning Skirmishers (Skinks) ────────────────────────────────────────────

export const CUNNING_SKIRMISHERS_ID = '28a3-27b7-edaf-4be2';
/** Its effect on the target: pile-in moves toward the Skinks while in combat with them. */
export const CUNNING_SKIRMISHERS_EFFECT_ID = '28a3-27b7-edaf-4be2:effect';

/** Enemy non-Monster, non-War Machine units in combat with `unit` that it can pick. */
export const cunningSkirmishersTargets = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] =>
  combatTargets(scenario, state, unit).filter(
    (e) =>
      e.status === 'battlefield' &&
      !hasKeyword(scenario, e, 'MONSTER') &&
      !hasKeyword(scenario, e, 'WAR MACHINE'),
  );

/** Cunning Skirmishers, offered at the start of any combat phase to the Skinks in combat. */
export function cunningSkirmishersOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(CUNNING_SKIRMISHERS_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === CUNNING_SKIRMISHERS_ID)
  ) {
    return [];
  }
  const targets = cunningSkirmishersTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          ability: 'pack',
          abilityId: CUNNING_SKIRMISHERS_ID,
          name: 'Cunning Skirmishers',
          unit: unit.id,
          cost: 0,
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useCunningSkirmishers(
  ctx: Ctx,
  unit: UnitState,
  targetId: UnitId | undefined,
): void {
  const option = cunningSkirmishersOptions(ctx.scenario, ctx.s, unit)[0];
  if (!option) illegal('Cunning Skirmishers cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !(option.targets ?? []).includes(target.id)) {
    illegal(
      'Cunning Skirmishers: pick an enemy non-Monster, non-War Machine unit in combat with this unit.',
    );
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), CUNNING_SKIRMISHERS_ID];
  addEffect(ctx.s, {
    id: CUNNING_SKIRMISHERS_EFFECT_ID,
    name: 'Cunning Skirmishers (piles in toward the Skinks)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Cunning Skirmishers: ${target.name} must pile in toward ${unit.name} this turn while in combat with it.`,
  });
}

registerAbility({
  id: CUNNING_SKIRMISHERS_ID,
  name: 'Cunning Skirmishers',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: CUNNING_SKIRMISHERS_EFFECT_ID,
  name: 'Cunning Skirmishers',
  kind: 'passive',
  // The movement check applies it only while the target is in combat with the Skinks.
  effectPileInTarget: (eff, unit, _scenario, state) =>
    unit.id === eff.targetUnit && state.units[eff.sourceUnit]?.status === 'battlefield'
      ? eff.sourceUnit
      : undefined,
});

// ─── Scorching Splash (Spawn of Chotec) ──────────────────────────────────────

export const SCORCHING_SPLASH_ID = '9764-2d50-41d4-3c55';
/** Its effect on the target: Scorched for the rest of the battle. */
export const SCORCHED_ID = '9764-2d50-41d4-3c55:scorched';
/** The mark on a unit whose shooting attacks targeted `target` this turn (cleared each turn). */
const splashMark = (target: UnitId): string => `${SCORCHING_SPLASH_ID}:shot:${target}`;

/** After each action: record the units that a Spawn of Chotec of `player`'s shot at. */
export function scorchingSplashAfterAction(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t !== 'attacks' || e.mode !== 'shoot') continue;
    const unit = ctx.s.units[e.attacker];
    if (!unit || unit.owner !== player) continue;
    if (!abilitiesOf(ctx.scenario, unit).some((a) => a.id === SCORCHING_SPLASH_ID)) continue;
    const mark = splashMark(e.target);
    if (!(unit.abilitiesUsed ?? []).includes(mark)) {
      unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), mark];
    }
  }
}

/** Scorching Splash in a shooting phase, on the one unit all of this unit's attacks targeted. */
export function scorchingSplashOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'shooting' ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(SCORCHING_SPLASH_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === SCORCHING_SPLASH_ID)
  ) {
    return [];
  }
  const prefix = `${SCORCHING_SPLASH_ID}:shot:`;
  const shotAt = (unit.abilitiesUsed ?? []).filter((m) => m.startsWith(prefix));
  // Attacks split between two units: no unit was targeted by all of them.
  if (shotAt.length !== 1) return [];
  const target = state.units[shotAt[0]!.slice(prefix.length)];
  if (!target || target.status !== 'battlefield' || isScorched(state, target)) return [];
  if (isFactionTerrainUnit(scenario, target)) return [];
  return [
    {
      t: 'ability',
      abilityId: SCORCHING_SPLASH_ID,
      name: 'Scorching Splash',
      kind: 'activated',
      targets: [target.id],
    },
  ];
}

/** Whether `unit` is Scorched. */
export const isScorched = (state: GameState, unit: UnitState): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === SCORCHED_ID);

export function useScorchingSplash(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = scorchingSplashOptions(ctx.scenario, ctx.s, unit, decision)[0];
  if (!option || option.t !== 'ability') illegal('Scorching Splash cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !option.targets.includes(target.id)) {
    illegal('Scorching Splash: pick the enemy unit all of this unit’s shooting attacks targeted.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), SCORCHING_SPLASH_ID];
  const [die = 1] = d6s(ctx, 1);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Scorching Splash', dice: [die] });
  const bonus = aliveIndices(target).length >= 5 ? 1 : 0;
  if (die + bonus < 4) {
    ctx.events.push({ t: 'note', text: `Scorching Splash: ${die + bonus}, no effect.` });
    return;
  }
  addEffect(ctx.s, {
    id: SCORCHED_ID,
    name: 'Scorched (no positive modifiers to hit or wound)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'battle',
  });
  ctx.events.push({
    t: 'note',
    text: `Scorching Splash: ${die + bonus}. ${target.name} is Scorched for the rest of the battle: its attacks ignore positive modifiers to hit and wound rolls.`,
  });
}

registerAbility({
  id: SCORCHING_SPLASH_ID,
  name: 'Scorching Splash',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: SCORCHED_ID,
  name: 'Scorched',
  kind: 'passive',
  // Lasts even if the Spawn of Chotec is destroyed.
  effectGrants: (eff, u) =>
    u.id === eff.targetUnit ? { keywords: ['SCORCHED'], ignorePositiveHitWound: true } : {},
});

// ─── Sun Acolytes (Spawn of Chotec) ──────────────────────────────────────────

export const SUN_ACOLYTES_ID = '5eb9-96c3-95d5-dd6e';
/** The Sun Acolytes removed from a unit so far (`data.lost`), for the rest of the battle. */
export const SUN_ACOLYTES_LOST_ID = '5eb9-96c3-95d5-dd6e:lost';
const SUN_ACOLYTES = 3;

/** How many Sun Acolytes `unit` still has. */
export function sunAcolytes(state: GameState, unit: UnitState): number {
  const lost = effectsOnUnit(state, unit.id).find((e) => e.id === SUN_ACOLYTES_LOST_ID);
  return Math.max(0, SUN_ACOLYTES - Number(lost?.data?.lost ?? 0));
}

/** After each action: a Sun Acolyte is removed for each unmodified save roll of 1 for the unit. */
export function sunAcolytesAfterAction(ctx: Ctx, player: PlayerId): void {
  const ones = new Map<UnitId, number>();
  for (const e of ctx.events) {
    if (e.t !== 'attacks') continue;
    const unit = ctx.s.units[e.target];
    if (!unit || unit.owner !== player) continue;
    if (!abilitiesOf(ctx.scenario, unit).some((a) => a.id === SUN_ACOLYTES_ID)) continue;
    const n = e.dice.save.filter((d) => d === 1).length;
    if (n > 0) ones.set(unit.id, (ones.get(unit.id) ?? 0) + n);
  }
  for (const [id, n] of ones) {
    const unit = ctx.s.units[id]!;
    const had = sunAcolytes(ctx.s, unit);
    if (had === 0) continue;
    const left = Math.max(0, had - n);
    ctx.s.effects = (ctx.s.effects ?? []).filter(
      (e) => !(e.id === SUN_ACOLYTES_LOST_ID && e.targetUnit === id),
    );
    addEffect(ctx.s, {
      id: SUN_ACOLYTES_LOST_ID,
      name: `Sun Acolytes: ${left} left`,
      sourceUnit: id,
      targetUnit: id,
      owner: unit.owner,
      expires: 'battle',
      data: { lost: SUN_ACOLYTES - left },
    });
    ctx.events.push({
      t: 'note',
      text: `Sun Acolytes: ${had - left} removed from ${unit.name}, ${left} left.`,
    });
  }
}

registerAbility({
  id: SUN_ACOLYTES_ID,
  name: 'Sun Acolytes',
  kind: 'passive',
  bsdata: true,
  controlScoreBonus: (unit, _scenario, state) => sunAcolytes(state, unit),
});
registerAbility({
  id: SUN_ACOLYTES_LOST_ID,
  name: 'Sun Acolytes removed',
  kind: 'passive',
  effectMaxControlScore: (eff) => (Number(eff.data?.lost ?? 0) >= SUN_ACOLYTES ? 1 : undefined),
});

// ─── Fury of the Pack (Saurus Scar-Veteran on Aggradon) ──────────────────────

export const FURY_OF_THE_PACK_ID = 'ef31-fded-f0c3-5994';
/** Its effect on the Lancers for the turn: +1 Attacks for Companion weapons per slain model. */
export const FURY_OF_THE_PACK_EFFECT_ID = 'ef31-fded-f0c3-5994:fury';
/** Its effect on the Lancers for the phase: no commands. */
export const FURY_OF_THE_PACK_NO_COMMANDS_ID = 'ef31-fded-f0c3-5994:nocommands';
const FURY_RANGE = 12;

/** Friendly Aggradon Lancers units Fury of the Pack can pick: visible and wholly within 12". */
export function furyOfThePackTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (t) =>
      t.id !== unit.id &&
      t.status === 'battlefield' &&
      profileOf(scenario, t).name === 'Aggradon Lancers' &&
      unitWhollyWithin(scenario, unit, t, FURY_RANGE) &&
      isUnitVisible(scenario, state, unit, t),
  );
}

/** Fury of the Pack, offered at the start of any combat phase to the Scar-Veteran. */
export function furyOfThePackOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(FURY_OF_THE_PACK_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === FURY_OF_THE_PACK_ID) ||
    commandBlocker(scenario, state, unit.owner, 'furyOfThePack', unit)
  ) {
    return [];
  }
  const targets = furyOfThePackTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          ability: 'pack',
          abilityId: FURY_OF_THE_PACK_ID,
          name: 'Fury of the Pack (1 CP)',
          unit: unit.id,
          cost: 1,
          targets: targets.map((t) => t.id),
        },
      ];
}

/** Models of `unit` that are slain now (returned models are alive again, so do not count). */
const slainModels = (unit: UnitState): number => unit.models.filter((m) => !m.alive).length;

export function useFuryOfThePack(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const option = furyOfThePackOptions(ctx.scenario, ctx.s, unit)[0];
  if (!option) illegal('Fury of the Pack cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !(option.targets ?? []).includes(target.id)) {
    illegal('Fury of the Pack: pick a visible friendly Aggradon Lancers unit wholly within 12".');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), FURY_OF_THE_PACK_ID];
  if (!useCommandOn(ctx, 'furyOfThePack', unit)) return;
  addEffect(ctx.s, {
    id: FURY_OF_THE_PACK_EFFECT_ID,
    name: 'Fury of the Pack (+1 Attacks per slain model)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  addEffect(ctx.s, {
    id: FURY_OF_THE_PACK_NO_COMMANDS_ID,
    name: 'Fury of the Pack (no commands)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'phase',
  });
  ctx.events.push({
    t: 'note',
    text: `Fury of the Pack: ${target.name}'s Companion weapons get +1 Attacks for each of its slain models this turn (${slainModels(target)} now). It cannot use commands this phase.`,
  });
}

registerAbility({
  id: FURY_OF_THE_PACK_ID,
  name: 'Fury of the Pack',
  kind: 'command',
  bsdata: true,
});
registerAbility({
  id: FURY_OF_THE_PACK_EFFECT_ID,
  name: 'Fury of the Pack',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) => {
    if (unit.id !== eff.targetUnit) return weapon;
    if (!weapon.abilities.some((a) => a.t === 'companion')) return weapon;
    const slain = slainModels(unit);
    return slain === 0
      ? weapon
      : { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + slain } };
  },
});
registerAbility({
  id: FURY_OF_THE_PACK_NO_COMMANDS_ID,
  name: 'Fury of the Pack (no commands)',
  kind: 'passive',
  effectGrants: (eff, u) => (u.id === eff.targetUnit ? { cannotUseCommands: true } : {}),
});

// ─── Chargebreakers (Kroxigor) ───────────────────────────────────────────────

export const CHARGEBREAKERS_ID = 'ec7a-f8c3-9283-3c03';
/** Its effect on the Kroxigor for the turn: +1 Damage for its melee weapons. */
export const CHARGEBREAKERS_EFFECT_ID = 'ec7a-f8c3-9283-3c03:damage';
const CHARGEBREAKERS_MOVE = 3;

/** The enemy units that charged this turn and are in combat with `unit`. */
export function chargebreakersChargers(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return enemiesInCombat(scenario, state, unit).filter((e) => e.charged);
}

/**
 * Chargebreakers, offered in the opponent's charge phase once it has finished, to a Kroxigor unit
 * that has not charged and is in combat with an enemy unit that charged this turn.
 */
export function chargebreakersOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (
    state.phase !== 'charge' ||
    (state.players[player].usedOncePerTurn ?? []).includes(CHARGEBREAKERS_ID)
  ) {
    return [];
  }
  return unitsOf(state, player)
    .filter(
      (u) =>
        u.status === 'battlefield' &&
        !u.charged &&
        abilitiesOf(scenario, u).some((a) => a.id === CHARGEBREAKERS_ID) &&
        chargebreakersChargers(scenario, state, u).length > 0,
    )
    .map((u) => ({
      ability: 'pack' as const,
      abilityId: CHARGEBREAKERS_ID,
      name: 'Chargebreakers',
      unit: u.id,
      cost: 0,
      targets: [],
    }));
}

export function useChargebreakers(ctx: Ctx, unit: UnitState): void {
  if (!chargebreakersOptions(ctx.scenario, ctx.s, unit.owner).some((o) => o.unit === unit.id)) {
    illegal('Chargebreakers: pick a Kroxigor unit in combat with an enemy unit that charged.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), CHARGEBREAKERS_ID];
  const chargers = chargebreakersChargers(ctx.scenario, ctx.s, unit);
  // The move must end in combat with a unit that charged, and the unit starts in combat with
  // one: staying put meets the condition too, so the Damage bonus is given now (I612).
  addEffect(ctx.s, {
    id: CHARGEBREAKERS_EFFECT_ID,
    name: 'Chargebreakers (+1 Damage)',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Chargebreakers: ${unit.name} can move up to 3", ending in combat with ${chargers.map((c) => c.name).join(' or ')}, and its melee weapons get +1 Damage this turn.`,
  });
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: CHARGEBREAKERS_MOVE,
    dice: [],
    extraMove: true,
    throughCombat: true,
    endInCombatWith: chargers.map((c) => c.id),
  });
}

registerAbility({
  id: CHARGEBREAKERS_ID,
  name: 'Chargebreakers',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: CHARGEBREAKERS_EFFECT_ID,
  name: 'Chargebreakers',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee'
      ? { ...weapon, damage: { ...weapon.damage, plus: weapon.damage.plus + 1 } }
      : weapon,
});

// ─── Priestly Attendants (Slann Starmaster) ─────────────────────────────────────

export const PRIESTLY_ATTENDANTS_ID = 'c2fa-66b5-490a-2a7c';
const PRIESTLY_ATTENDANTS_RANGE = 12;

/** The visible friendly Seraphon Priests within 12" of `slann` that have ritual points, most first. */
export function priestlyAttendants(
  scenario: Scenario,
  state: GameState,
  slann: UnitState,
): UnitState[] {
  return Object.values(state.units)
    .filter(
      (u) =>
        u.id !== slann.id &&
        u.owner === slann.owner &&
        u.status === 'battlefield' &&
        (u.ritualPoints ?? 0) > 0 &&
        hasKeyword(scenario, u, 'SERAPHON') &&
        priestLevelOf(scenario, u) > 0 &&
        unitDistance(scenario, slann, u) <= PRIESTLY_ATTENDANTS_RANGE &&
        isUnitVisible(scenario, state, slann, u),
    )
    .sort((a, b) => (b.ritualPoints ?? 0) - (a.ritualPoints ?? 0) || (a.id < b.id ? -1 : 1));
}

registerAbility({
  id: PRIESTLY_ATTENDANTS_ID,
  name: 'Priestly Attendants',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, state, holder, actor) =>
      holder.id === actor.id &&
      state.active === actor.owner &&
      priestlyAttendants(scenario, state, holder).length > 0,
    amounts: (scenario, state, holder) => {
      const most = priestlyAttendants(scenario, state, holder)[0]?.ritualPoints ?? 0;
      return Array.from({ length: most }, (_, i) => i + 1);
    },
    amountLabel: (n) =>
      `Priestly Attendants: +${n} to the casting roll (${n} ritual point${n === 1 ? '' : 's'})`,
    use: (ctx, holder, actor, amount) => {
      const n = amount ?? 0;
      const priest = priestlyAttendants(ctx.scenario, ctx.s, holder)[0];
      if (!priest || (priest.ritualPoints ?? 0) < n)
        illegal('Priestly Attendants cannot be used now.');
      priest.ritualPoints = (priest.ritualPoints ?? 0) - n;
      ctx.events.push({
        t: 'note',
        text: `Priestly Attendants: ${priest.name} gives up ${n} ritual point${n === 1 ? '' : 's'}, +${n} to ${actor.name}'s casting roll.`,
      });
      return n;
    },
  },
});

// ─── Dead for Innumerable Ages (Lord Kroak) ────────────────────────────────────

export const DEAD_FOR_INNUMERABLE_AGES_ID = 'ce8a-f543-15c0-eea4';
/** The effect for the rest of the battle once Dead for Innumerable Ages has saved the unit. */
export const DEAD_FOR_INNUMERABLE_AGES_EFFECT_ID = 'ce8a-f543-15c0-eea4:risen';
const DEAD_FOR_INNUMERABLE_AGES_HEAL = 12;

registerAbility({
  id: DEAD_FOR_INNUMERABLE_AGES_ID,
  name: 'Dead for Innumerable Ages',
  kind: 'passive',
  bsdata: true,
  saveFromDestruction: (ctx, unit) => {
    if (!abilitiesOf(ctx.scenario, unit).some((a) => a.id === DEAD_FOR_INNUMERABLE_AGES_ID)) {
      return false;
    }
    if (effectsOnUnit(ctx.s, unit.id).some((e) => e.id === DEAD_FOR_INNUMERABLE_AGES_EFFECT_ID)) {
      return false;
    }
    // Designer's Note: a unit that cannot be healed is destroyed instead.
    if (healingPrevented(ctx.s, unit, ctx.scenario)) return false;
    const health = profileOf(ctx.scenario, unit).health;
    unit.damage = health;
    addEffect(ctx.s, {
      id: DEAD_FOR_INNUMERABLE_AGES_EFFECT_ID,
      name: 'Dead for Innumerable Ages',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'battle',
    });
    ctx.events.push({
      t: 'note',
      text: `Dead for Innumerable Ages: ${unit.name} is not destroyed. For the rest of the battle it can use only Spell, Unbind and Banish abilities, and enemy units can ignore it as they move and set up.`,
    });
    healUnit(ctx, unit, DEAD_FOR_INNUMERABLE_AGES_HEAL, 'Dead for Innumerable Ages');
    return true;
  },
});
registerAbility({
  id: DEAD_FOR_INNUMERABLE_AGES_EFFECT_ID,
  name: 'Dead for Innumerable Ages',
  kind: 'passive',
  effectGrants: () => ({
    onlyMagicAbilities: true,
    cannotUseCommands: true,
    cannotMove: true,
    cannotCharge: true,
    ignorableByEnemies: true,
  }),
});

// ─── Will of the Slann (Slann Starmaster) ───────────────────────────────────────

export const WILL_OF_THE_SLANN_ID = '3a3d-394c-07e9-3488';
const WILL_OF_THE_SLANN_RANGE = 9;

/** The objective the Slann contests (the nearest of those it contests), or null. */
export function slannObjective(
  scenario: Scenario,
  state: GameState,
  slann: UnitState,
): string | null {
  if (slann.status !== 'battlefield') return null;
  for (const i of aliveIndices(slann)) {
    const o = contestedObjective(scenario, slann, i, state);
    if (o) return o.id;
  }
  return null;
}

/** The units Will of the Slann lets count as contesting the Slann's objective, with it. */
export function willOfTheSlannProxies(
  scenario: Scenario,
  state: GameState,
  slann: UnitState,
): { objective: string; unit: UnitId }[] {
  const objective = slannObjective(scenario, state, slann);
  if (!objective) return [];
  return unitsOf(state, slann.owner)
    .filter(
      (u) =>
        u.id !== slann.id &&
        u.status === 'battlefield' &&
        hasKeyword(scenario, u, 'SERAPHON') &&
        !isFactionTerrainUnit(scenario, u) &&
        unitWhollyWithin(scenario, slann, u, WILL_OF_THE_SLANN_RANGE) &&
        isUnitVisible(scenario, state, slann, u),
    )
    .map((u) => ({ objective, unit: u.id }));
}

registerAbility({
  id: WILL_OF_THE_SLANN_ID,
  name: 'Will of the Slann',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  // The Slann itself: the spell has no other target.
  target: {
    side: 'friendly',
    range: 0,
    filter: (_scenario, _state, source, t) => t.id === source.id,
  },
  resolve: ({ ctx, unit }) => {
    addEffect(ctx.s, {
      id: WILL_OF_THE_SLANN_ID,
      name: 'Will of the Slann',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
    });
    ctx.events.push({
      t: 'note',
      text: `Will of the Slann: while ${unit.name} contests an objective, friendly Seraphon units wholly within 9" of it also contest it.`,
    });
  },
  effectContestProxies: (eff, scenario, state) => {
    const slann = state.units[eff.targetUnit];
    return slann ? willOfTheSlannProxies(scenario, state, slann) : [];
  },
});

// ─── Cupped Hands of the Old Ones (Saurus Astrolith Bearer) ─────────────────────

export const CUPPED_HANDS_ID = '2cad-29f2-e37d-1135';
const CUPPED_HANDS_RANGE = 12;

/** Whether Cupped Hands can answer `source`'s ability on `target` now (the bearer is `holder`). */
export function cuppedHandsApplies(
  scenario: Scenario,
  state: GameState,
  holder: UnitState,
  target: UnitState,
  source: UnitState,
): boolean {
  return (
    source.owner !== holder.owner &&
    target.owner === holder.owner &&
    target.status === 'battlefield' &&
    !(state.players[holder.owner].usedOncePerTurn ?? []).includes(CUPPED_HANDS_ID) &&
    hasKeyword(scenario, target, 'SERAPHON') &&
    (target.id === holder.id ||
      (unitWhollyWithin(scenario, holder, target, CUPPED_HANDS_RANGE) &&
        isUnitVisible(scenario, state, holder, target)))
  );
}

registerAbility({
  id: CUPPED_HANDS_ID,
  name: 'Cupped Hands of the Old Ones',
  kind: 'activated',
  bsdata: true,
  shrugsOffForFriend: (ctx, holder, target, source) => {
    if (!abilitiesOf(ctx.scenario, holder).some((a) => a.id === CUPPED_HANDS_ID)) return false;
    if (!cuppedHandsApplies(ctx.scenario, ctx.s, holder, target, source)) return false;
    const p = ctx.s.players[holder.owner];
    p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), CUPPED_HANDS_ID];
    const roll = d6(ctx);
    const bonus = asterismCount(ctx.scenario, ctx.s, holder.owner);
    ctx.events.push({
      t: 'roll',
      player: holder.owner,
      label: `Cupped Hands of the Old Ones (${holder.name})`,
      dice: [roll],
    });
    const saved = roll + bonus >= 6;
    ctx.events.push({
      t: 'note',
      text: saved
        ? `Cupped Hands of the Old Ones: ${roll} + ${bonus} asterisms, the ability has no effect on ${target.name}.`
        : `Cupped Hands of the Old Ones: ${roll} + ${bonus} asterisms, not enough.`,
    });
    return saved;
  },
});

// ─── Might of the Old Ones (Lord Kroak) ─────────────────────────────────────────

export const MIGHT_OF_THE_OLD_ONES_ID = '00d9-68ba-7b3f-cf5d';
export const MIGHT_KEY = 'mightOfTheOldOnes';
const MIGHT_RANGE = 12;
const VIGILANCE_RANGE = 6;
/** The four effects, in the order the computer prefers them; each is an effect id of its own. */
export const MIGHT_EFFECTS = [
  { id: `${MIGHT_OF_THE_OLD_ONES_ID}:fortitude`, label: 'Supreme Fortitude', detail: 'Ward (5+).' },
  {
    id: `${MIGHT_OF_THE_OLD_ONES_ID}:pursuit`,
    label: 'Relentless Pursuit',
    detail: '+1 to charge rolls.',
  },
  {
    id: `${MIGHT_OF_THE_OLD_ONES_ID}:terrifying`,
    label: 'Terrifying Presence',
    detail: 'Enemy units in combat with the target pay 1 more command point for commands.',
  },
  {
    id: `${MIGHT_OF_THE_OLD_ONES_ID}:vigilance`,
    label: 'Unwavering Vigilance',
    detail: '+3" to pile-in moves while wholly within 6" of a visible friendly Slann.',
  },
] as const;

registerAbility({
  id: MIGHT_OF_THE_OLD_ONES_ID,
  name: 'Might of the Old Ones',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'friendly',
    range: MIGHT_RANGE,
    whollyWithin: true,
    keywords: ['SERAPHON'],
    filter: (_scenario, _state, _source, t) => !t.isManifestation,
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    const n = Math.min(MIGHT_EFFECTS.length, asterismCount(ctx.scenario, ctx.s, unit.owner));
    if (n === 0) {
      ctx.events.push({
        t: 'note',
        text: 'Might of the Old Ones: no asterism has been witnessed, so no effect applies.',
      });
      return;
    }
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      key: MIGHT_KEY,
      player: unit.owner,
      title: 'Might of the Old Ones',
      prompt: `Pick ${n} effect${n === 1 ? '' : 's'} for ${target.name} until the start of your next turn (1 for each asterism witnessed).`,
      options: MIGHT_EFFECTS.map((e) => ({ id: e.id, label: e.label, detail: e.detail })),
      min: n,
      max: n,
      defaults: MIGHT_EFFECTS.slice(0, n).map((e) => e.id),
      data: { unit: unit.id, target: target.id },
    });
  },
});

/** The answer to Might of the Old Ones' question: one effect on the target for each pick. */
export function answerMight(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const caster = ctx.s.units[String(frame.data?.unit ?? '')];
  const target = ctx.s.units[String(frame.data?.target ?? '')];
  if (!caster || !target || target.status !== 'battlefield') return;
  const picked = MIGHT_EFFECTS.filter((e) => ids.includes(e.id)).slice(0, frame.max);
  for (const e of picked) {
    addEffect(ctx.s, {
      id: e.id,
      name: e.label,
      sourceUnit: caster.id,
      targetUnit: target.id,
      owner: caster.owner,
      expires: 'startOfNextTurn',
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Might of the Old Ones on ${target.name}: ${picked.map((e) => e.label).join(', ')}.`,
  });
}

registerAbility({
  id: MIGHT_EFFECTS[0].id,
  name: 'Supreme Fortitude',
  kind: 'passive',
  effectGrants: () => ({ ward: 5 }),
});
registerAbility({
  id: MIGHT_EFFECTS[1].id,
  name: 'Relentless Pursuit',
  kind: 'passive',
  effectGrants: () => ({ chargeRollModifier: 1 }),
});
registerAbility({
  id: MIGHT_EFFECTS[2].id,
  name: 'Terrifying Presence',
  kind: 'passive',
  effectCommandSurcharge: (eff, unit, scenario, state) => {
    const target = state.units[eff.targetUnit];
    if (!target || target.status !== 'battlefield' || unit.owner === eff.owner) return 0;
    return enemiesInCombat(scenario, state, unit).some((e) => e.id === target.id) ? 1 : 0;
  },
});
registerAbility({
  id: MIGHT_EFFECTS[3].id,
  name: 'Unwavering Vigilance',
  kind: 'passive',
  effectGrants: (eff, unit, scenario, state) =>
    unitsOf(state, unit.owner).some(
      (s) =>
        s.status === 'battlefield' &&
        hasKeyword(scenario, s, 'SLANN') &&
        // Visibility is not checked: it reads the unit's grants, which would ask this again.
        (s.id === unit.id || unitWhollyWithin(scenario, s, unit, VIGILANCE_RANGE)),
    )
      ? { pileInBonus: 3 }
      : {},
});

// ─── Focused Realmshaping (Realmshaper Engine) ──────────────────────────────────

export const FOCUSED_REALMSHAPING_ID = '83f4-174c-3046-e642';
const REALMSHAPING_WIZARD_RANGE = 3;
const REALMSHAPING_RANGE = 24;

/** The terrain features Focused Realmshaping can target from `engine` now, or none. */
export function realmshapingTargets(
  scenario: Scenario,
  state: GameState,
  engine: UnitState,
): { id: string; name: string }[] {
  const wizardNear = unitsOf(state, engine.owner).some(
    (u) =>
      u.id !== engine.id &&
      u.status === 'battlefield' &&
      hasKeyword(scenario, u, 'SERAPHON') &&
      (profileOf(scenario, u).wizard ?? 0) > 0 &&
      unitsWithin(scenario, u, engine, REALMSHAPING_WIZARD_RANGE),
  );
  if (!wizardNear) return [];
  return scenario.battlefield.terrain
    .filter(
      (t) =>
        !t.traits.includes('obscuring') &&
        !(state.obscuringAdded ?? []).includes(t.id) &&
        unitWithinTerrain(scenario, engine, t, REALMSHAPING_RANGE),
    )
    .map((t) => ({ id: t.id, name: t.name }));
}

/** Focused Realmshaping's options: one for each terrain feature it can target. */
export function realmshapingOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'hero' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (unit.abilitiesUsed ?? []).includes(FOCUSED_REALMSHAPING_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === FOCUSED_REALMSHAPING_ID)
  ) {
    return [];
  }
  return realmshapingTargets(scenario, state, unit).map((t) => ({
    t: 'ability',
    abilityId: FOCUSED_REALMSHAPING_ID,
    name: `Focused Realmshaping: ${t.name}`,
    kind: 'activated',
    choice: t.id,
    targets: [],
  }));
}

export function useRealmshaping(ctx: Ctx, unit: UnitState, terrainId: string | undefined): void {
  const target = realmshapingTargets(ctx.scenario, ctx.s, unit).find((t) => t.id === terrainId);
  if ((unit.abilitiesUsed ?? []).includes(FOCUSED_REALMSHAPING_ID) || !target) {
    illegal('Focused Realmshaping cannot be used now.');
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), FOCUSED_REALMSHAPING_ID];
  const roll = d6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Focused Realmshaping', dice: [roll] });
  if (roll < 3) {
    ctx.events.push({ t: 'note', text: `Focused Realmshaping: ${target.name} is unchanged.` });
    return;
  }
  ctx.s.obscuringAdded = [...(ctx.s.obscuringAdded ?? []), target.id];
  ctx.events.push({
    t: 'note',
    text: `Focused Realmshaping: ${target.name} has the Obscuring ability for the rest of the battle.`,
  });
}

registerAbility({
  id: FOCUSED_REALMSHAPING_ID,
  name: 'Focused Realmshaping',
  kind: 'activated',
  bsdata: true,
});

// ─── Leaping Horror (Saurus Scar-Veteran on Aggradon) ───────────────────────────

export const LEAPING_HORROR_ID = '26bd-f1e8-795f-dabf';
const LEAPING_HORROR_RANGE = 12;

/** The visible enemy Heroes within 12" of `unit`, which charged this turn. */
export function leapingHorrorTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (!unit.charged) return [];
  return unitsOf(state, unit.owner === 0 ? 1 : 0).filter(
    (e) =>
      e.status === 'battlefield' &&
      !isFactionTerrainUnit(scenario, e) &&
      hasKeyword(scenario, e, 'HERO') &&
      unitsWithin(scenario, unit, e, LEAPING_HORROR_RANGE) &&
      isUnitVisible(scenario, state, unit, e),
  );
}

export function leapingHorrorOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(LEAPING_HORROR_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === LEAPING_HORROR_ID)
  ) {
    return [];
  }
  const targets = leapingHorrorTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          ability: 'pack',
          abilityId: LEAPING_HORROR_ID,
          name: 'Leaping Horror',
          unit: unit.id,
          cost: 0,
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useLeapingHorror(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const target = leapingHorrorOptions(ctx.scenario, ctx.s, unit)[0]?.targets?.includes(
    targetId ?? '',
  )
    ? ctx.s.units[targetId!]
    : undefined;
  if (!target) illegal('Leaping Horror cannot be used now.');
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), LEAPING_HORROR_ID];
  const dice = d6s(ctx, 2);
  const total = dice[0]! + dice[1]!;
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Leaping Horror', dice });
  ctx.events.push({
    t: 'note',
    text: `Leaping Horror: ${unit.name} can move up to ${total}", ending in combat with ${target.name}.`,
  });
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: total,
    dice: [],
    extraMove: true,
    throughCombat: true,
    endInCombatWith: [target.id],
  });
}

registerAbility({ id: LEAPING_HORROR_ID, name: 'Leaping Horror', kind: 'activated', bsdata: true });

// ─── Saurus Oldblood on Carnosaur ─────────────────────────────────────────────

export const BLOODROAR_ID = 'ced0-83f5-fd69-0717';
/** Bloodroar's aura for the rest of the turn once the bearer has charged. */
export const BLOODROAR_EFFECT_ID = 'ced0-83f5-fd69-0717:roar';
const BLOODROAR_CONTROL = 5;

registerAbility({ id: BLOODROAR_ID, name: 'Bloodroar', kind: 'passive', bsdata: true });
registerAbility({
  id: BLOODROAR_EFFECT_ID,
  name: 'Bloodroar',
  kind: 'passive',
  // -5 to the control scores of enemy non-Monster units in combat with the bearer (I621).
  effectAuraControlScoreBonus: (eff, unit, scenario, state) => {
    const k = state.units[eff.sourceUnit];
    return k &&
      k.status === 'battlefield' &&
      k.charged &&
      unit.owner !== eff.owner &&
      !hasKeyword(scenario, unit, 'MONSTER') &&
      enemiesInCombat(scenario, state, k).some((e) => e.id === unit.id)
      ? -BLOODROAR_CONTROL
      : 0;
  },
});

/** After each action: a Bloodroar bearer that has charged this turn roars for the rest of it. */
export function bloodroarAfterAction(ctx: Ctx, player: PlayerId): void {
  for (const unit of unitsOf(ctx.s, player)) {
    if (!unit.charged || unit.status !== 'battlefield') continue;
    if (!abilitiesOf(ctx.scenario, unit).some((a) => a.id === BLOODROAR_ID)) continue;
    if (effectsOnUnit(ctx.s, unit.id).some((e) => e.id === BLOODROAR_EFFECT_ID)) continue;
    addEffect(ctx.s, {
      id: BLOODROAR_EFFECT_ID,
      name: 'Bloodroar',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'turn',
    });
    ctx.events.push({
      t: 'note',
      text: `Bloodroar: enemy non-Monster units in combat with ${unit.name} have -${BLOODROAR_CONTROL} to their control scores this turn.`,
    });
  }
}

export const CRIMSON_FRENZY_ID = '2fba-6486-7873-86a9';
/** Crimson Frenzy's +1 to hit for the bearer's Companion weapons, for the rest of the turn. */
export const CRIMSON_FRENZY_EFFECT_ID = '2fba-6486-7873-86a9:frenzy';

const hasCompanionWeapon = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).weapons.some((w) => w.abilities.some((a) => a.t === 'companion'));

/** Crimson Frenzy, offered at the start of any combat phase to a bearer on the battlefield. */
export function crimsonFrenzyOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(CRIMSON_FRENZY_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === CRIMSON_FRENZY_ID) ||
    !hasCompanionWeapon(scenario, unit)
  ) {
    return [];
  }
  return [
    {
      ability: 'pack',
      abilityId: CRIMSON_FRENZY_ID,
      name: 'Crimson Frenzy',
      unit: unit.id,
      cost: 0,
    },
  ];
}

export function useCrimsonFrenzy(ctx: Ctx, unit: UnitState): void {
  if (crimsonFrenzyOptions(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Crimson Frenzy cannot be used now.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), CRIMSON_FRENZY_ID];
  addEffect(ctx.s, {
    id: CRIMSON_FRENZY_EFFECT_ID,
    name: 'Crimson Frenzy',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Crimson Frenzy: +1 to hit this turn for ${unit.name}'s Companion weapons while any enemy unit has been destroyed this turn.`,
  });
}

/** Whether a unit of `player`'s opponent has been destroyed this turn. */
const enemyDestroyedThisTurn = (state: GameState, player: PlayerId): boolean =>
  (state.unitsDestroyedThisTurn ?? []).some((d) => d.owner !== player);

registerAbility({ id: CRIMSON_FRENZY_ID, name: 'Crimson Frenzy', kind: 'activated', bsdata: true });
registerAbility({
  id: CRIMSON_FRENZY_EFFECT_ID,
  name: 'Crimson Frenzy',
  kind: 'passive',
  // The ability names Companion weapons, so the Companion rule does not cancel it (I622).
  effectModifiers: (eff, sit, _scenario, state) =>
    sit.attacker.id === eff.targetUnit &&
    sit.weapon.abilities.some((a) => a.t === 'companion') &&
    enemyDestroyedThisTurn(state, eff.owner)
      ? [{ stat: 'hit', value: 1, source: 'Crimson Frenzy', appliesToCompanion: true }]
      : [],
});

// ─── Skink Oracle on Troglodon ────────────────────────────────────────────────

export const TROGLODON_REGENERATION_ID = 'd3ec-2018-cb91-2257';
export const GEOMANTIC_DIVINATION_ID = 'd88a-19dc-9425-6395';
export const NOXIOUS_ROAR_ID = 'b0fb-1c1d-b6db-22ff';
/** Noxious Roar's critical hits on 5+ against its target, for the rest of the turn. */
export const NOXIOUS_ROAR_EFFECT_ID = 'b0fb-1c1d-b6db-22ff:roar';
const GEOMANTIC_RANGE = 6;
const NOXIOUS_HORDE = 10;

const hasAbility = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

/**
 * End of any turn, used for you: Troglodon Regeneration heals each damaged bearer D3 (I623), and
 * Geomantic Divination gives the first bearer within 6" of the centre of the battlefield 1
 * ritual point, once per turn for the army (I624).
 */
export function troglodonEndOfTurn(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const unit of unitsOf(s, player)) {
    if (unit.status !== 'battlefield') continue;
    if (hasAbility(scenario, unit, TROGLODON_REGENERATION_ID) && (unit.damage ?? 0) > 0) {
      healUnit(
        ctx,
        unit,
        rollD3(ctx, unit.owner, 'Troglodon Regeneration'),
        'Troglodon Regeneration',
      );
    }
  }
  const p = s.players[player];
  if ((p.usedOncePerTurn ?? []).includes(GEOMANTIC_DIVINATION_ID)) return;
  const centre: Footprint[] = [
    {
      kind: 'circle',
      cx: scenario.battlefield.width / 2,
      cy: scenario.battlefield.height / 2,
      r: 0,
    },
  ];
  const oracle = unitsOf(s, player).find(
    (u) =>
      u.status === 'battlefield' &&
      hasAbility(scenario, u, GEOMANTIC_DIVINATION_ID) &&
      !ritualPointsBarred(s, u) &&
      footprintsDistance(unitFootprints(scenario, u), centre) <= GEOMANTIC_RANGE,
  );
  if (!oracle) return;
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), GEOMANTIC_DIVINATION_ID];
  oracle.ritualPoints = (oracle.ritualPoints ?? 0) + 1;
  ctx.events.push({
    t: 'note',
    text: `Geomantic Divination: ${oracle.name} gets 1 ritual point (${oracle.ritualPoints} now).`,
  });
}

registerAbility({
  id: TROGLODON_REGENERATION_ID,
  name: 'Troglodon Regeneration',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: GEOMANTIC_DIVINATION_ID,
  name: 'Geomantic Divination',
  kind: 'activated',
  bsdata: true,
});

/** Noxious Roar, offered at the start of any combat phase against enemies in combat. */
export function noxiousRoarOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(NOXIOUS_ROAR_ID) ||
    !hasAbility(scenario, unit, NOXIOUS_ROAR_ID)
  ) {
    return [];
  }
  const targets = devourTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          ability: 'pack',
          abilityId: NOXIOUS_ROAR_ID,
          name: 'Noxious Roar',
          unit: unit.id,
          cost: 0,
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useNoxiousRoar(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const option = noxiousRoarOptions(ctx.scenario, ctx.s, unit)[0];
  if (!option) illegal('Noxious Roar cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !(option.targets ?? []).includes(target.id)) {
    illegal('Noxious Roar: pick an enemy unit in combat with this unit.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), NOXIOUS_ROAR_ID];
  const roll = d6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Noxious Roar', dice: [roll] });
  const total = roll + (aliveIndices(target).length >= NOXIOUS_HORDE ? 1 : 0);
  if (total < 3) {
    ctx.events.push({ t: 'note', text: `Noxious Roar: ${total}, no effect.` });
    return;
  }
  addEffect(ctx.s, {
    id: NOXIOUS_ROAR_EFFECT_ID,
    name: 'Noxious Roar',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Noxious Roar: ${unit.name}'s attacks against ${target.name} score critical hits on 5+ this turn.`,
  });
}

registerAbility({ id: NOXIOUS_ROAR_ID, name: 'Noxious Roar', kind: 'activated', bsdata: true });
registerAbility({
  id: NOXIOUS_ROAR_EFFECT_ID,
  name: 'Noxious Roar',
  kind: 'passive',
  effectCritOn: (eff, sit) =>
    sit.attacker.id === eff.sourceUnit && sit.target.id === eff.targetUnit ? 5 : undefined,
});

// ─── Ripperdactyl and Terradon Riders, Ripperdactyl Chief ─────────────────────

/** Dispersed Formation (Ripperdactyl Riders, Terradon Riders): a coherency range of 2" (I626). */
export const DISPERSED_FORMATION_IDS = ['2a4a-fc23-c6f9-1c38', '69d8-ac46-c1c8-a464'] as const;
for (const id of DISPERSED_FORMATION_IDS) {
  registerAbility({
    id,
    name: 'Dispersed Formation',
    kind: 'passive',
    bsdata: true,
    coherencyRange: 2,
  });
}

export const BLOT_TOAD_ID = 'e96a-443-8349-b1cd';
export const SCENT_OF_BLOT_TOAD_ID = 'a789-4a3d-2c3e-c4eb';
/** A Blot Toad token on an enemy unit, for the rest of the battle. */
export const BLOT_TOAD_TOKEN_ID = 'e96a-443-8349-b1cd:token';
export const TOAD_RAGE_IDS = ['b5fb-c29c-1140-d1c5', '2432-1343-4a55-3210'] as const;
export const BLOT_TOAD_KEY = 'seraphon:blotToad';
const TOAD_RAGE_WEAPON = "Ripperdactyl's Jaws and Talons";
const SCENT_RANGE = 12;

/** Whether `unit` has a Blot Toad token. */
export const hasBlotToad = (state: GameState, unit: UnitState): boolean =>
  (state.effects ?? []).some((e) => e.id === BLOT_TOAD_TOKEN_ID && e.targetUnit === unit.id);

function giveBlotToad(ctx: Ctx, player: PlayerId, target: UnitState, source: UnitState): void {
  addEffect(ctx.s, {
    id: BLOT_TOAD_TOKEN_ID,
    name: 'Blot Toad',
    sourceUnit: source.id,
    targetUnit: target.id,
    owner: player,
    expires: 'battle',
  });
  ctx.events.push({ t: 'note', text: `Blot Toad: ${target.name} has a Blot Toad token.` });
}

const blotToadUsed = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerBattle ?? []).includes(id);

const markBlotToad = (state: GameState, player: PlayerId, id: string): void => {
  const p = state.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), id];
};

/**
 * Blot Toad (Ripperdactyl Riders), Once Per Battle (Army), Deployment Phase: asked at the start of
 * the first battle round, once the armies are set up (as Tempered by Fury, I420). The default is
 * the enemy unit worth the most points (I627).
 */
export function askBlotToad(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.round !== 1 || blotToadUsed(s, player, BLOT_TOAD_ID)) return;
  const riders = unitsOf(s, player).find(
    (u) => u.status === 'battlefield' && hasAbility(scenario, u, BLOT_TOAD_ID),
  );
  if (!riders) return;
  const enemies = unitsOf(s, player === 0 ? 1 : 0).filter(
    (u) => u.status === 'battlefield' && !isFactionTerrainUnit(scenario, u),
  );
  if (enemies.length === 0) return;
  const points = (u: UnitState): number => profileOf(scenario, u).points ?? 0;
  const best = [...enemies].sort((a, b) => points(b) - points(a))[0]!;
  markBlotToad(s, player, BLOT_TOAD_ID);
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    player,
    key: BLOT_TOAD_KEY,
    title: 'Blot Toad',
    prompt: 'Pick an enemy unit to get a Blot Toad token for the rest of the battle.',
    options: enemies.map((e) => ({ id: e.id, label: e.name })),
    min: 0,
    max: 1,
    defaults: [best.id],
    data: { unit: riders.id },
  });
}

export function answerBlotToad(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const riders = ctx.s.units[String(frame.data?.unit ?? '')];
  const target = ctx.s.units[ids[0] ?? ''];
  if (!riders || !target || target.status !== 'battlefield') return;
  giveBlotToad(ctx, frame.player, target, riders);
}

/** Scent of Blot Toad's options in your shooting phase: visible enemy units within 12". */
export function scentOfBlotToadOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'shooting' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    blotToadUsed(state, unit.owner, SCENT_OF_BLOT_TOAD_ID) ||
    !hasAbility(scenario, unit, SCENT_OF_BLOT_TOAD_ID)
  ) {
    return [];
  }
  const targets = unitsOf(state, unit.owner === 0 ? 1 : 0).filter(
    (e) =>
      e.status === 'battlefield' &&
      !isFactionTerrainUnit(scenario, e) &&
      unitsWithin(scenario, unit, e, SCENT_RANGE) &&
      isUnitVisible(scenario, state, unit, e),
  );
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: SCENT_OF_BLOT_TOAD_ID,
          name: 'Scent of Blot Toad',
          kind: 'activated',
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useScentOfBlotToad(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const option = scentOfBlotToadOptions(ctx.scenario, ctx.s, unit, {
    kind: 'main',
    player: unit.owner,
    phase: 'shooting',
  })[0];
  const target = ctx.s.units[targetId ?? ''];
  if (!option || option.t !== 'ability' || !target || !option.targets.includes(target.id)) {
    illegal('Scent of Blot Toad: pick a visible enemy unit within 12".');
  }
  markBlotToad(ctx.s, unit.owner, SCENT_OF_BLOT_TOAD_ID);
  giveBlotToad(ctx, unit.owner, target, unit);
}

registerAbility({ id: BLOT_TOAD_ID, name: 'Blot Toad', kind: 'activated', bsdata: true });
registerAbility({
  id: SCENT_OF_BLOT_TOAD_ID,
  name: 'Scent of Blot Toad',
  kind: 'activated',
  bsdata: true,
});
for (const id of TOAD_RAGE_IDS) {
  registerAbility({ id, name: 'Toad Rage', kind: 'passive', bsdata: true });
}
registerAbility({
  id: BLOT_TOAD_TOKEN_ID,
  name: 'Blot Toad',
  kind: 'passive',
  // Toad Rage: +1 Attacks and +1 Rend for the bearer's Jaws and Talons against the token's unit
  // (I628). It is the unit's own ability naming the weapon, so the Companion rule does not cancel it.
  effectWeaponAgainst: (eff, sit, scenario) =>
    sit.target.id === eff.targetUnit &&
    sit.weapon.name === TOAD_RAGE_WEAPON &&
    abilitiesOf(scenario, sit.attacker).some((a) =>
      (TOAD_RAGE_IDS as readonly string[]).includes(a.id),
    )
      ? {
          ...sit.weapon,
          attacks: { ...sit.weapon.attacks, plus: sit.weapon.attacks.plus + 1 },
          rend: sit.weapon.rend + 1,
        }
      : undefined,
});

// ─── Kroxigor Warspawned, Terrawings, Saurus Scar-Veteran ─────────────────────

export const WARSPAWNED_ID = '4b8d-5203-19d1-fb32';
/** Warspawned's +1 Attacks for the unit's melee weapons, for the rest of the turn. */
export const WARSPAWNED_EFFECT_ID = '4b8d-5203-19d1-fb32:attacks';
export const TERRAWINGS_BEAST_ID = '3961-babe-c5ae-12cc';
/** The Terrawings' Beast cap, laid on each such unit for the battle. */
export const TERRAWINGS_BEAST_EFFECT_ID = '3961-babe-c5ae-12cc:cap';
export const WRATH_OF_THE_SERAPHON_ID = 'cd82-656f-cde8-c931';
/** Wrath of the Seraphon's aura, laid on each Scar-Veteran with it for the battle. */
export const WRATH_EFFECT_ID = 'cd82-656f-cde8-c931:aura';
const WRATH_RANGE = 12;

/** Whether `unit` contests an objective that its own army controls. */
function contestsOwnObjective(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  for (const i of aliveIndices(unit)) {
    const o = contestedObjective(scenario, unit, i, state);
    if (o && state.objectives.find((x) => x.id === o.id)?.controller === unit.owner) return true;
  }
  return false;
}

/** Warspawned, offered at the start of any combat phase if the unit charged or holds an objective. */
export function warspawnedOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(WARSPAWNED_ID) ||
    !hasAbility(scenario, unit, WARSPAWNED_ID) ||
    !(unit.charged || contestsOwnObjective(scenario, state, unit))
  ) {
    return [];
  }
  return [
    { ability: 'pack', abilityId: WARSPAWNED_ID, name: 'Warspawned', unit: unit.id, cost: 0 },
  ];
}

export function useWarspawned(ctx: Ctx, unit: UnitState): void {
  if (warspawnedOptions(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Warspawned cannot be used now.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), WARSPAWNED_ID];
  addEffect(ctx.s, {
    id: WARSPAWNED_EFFECT_ID,
    name: 'Warspawned',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Warspawned: +1 Attacks for ${unit.name}'s melee weapons this turn.`,
  });
}

registerAbility({ id: WARSPAWNED_ID, name: 'Warspawned', kind: 'activated', bsdata: true });
registerAbility({
  id: WARSPAWNED_EFFECT_ID,
  name: 'Warspawned',
  kind: 'passive',
  // The unit's own ability, so the Companion rule does not cancel it (I629).
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee'
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

registerAbility({ id: TERRAWINGS_BEAST_ID, name: 'Beast', kind: 'passive', bsdata: true });
registerAbility({
  id: TERRAWINGS_BEAST_EFFECT_ID,
  name: 'Beast',
  kind: 'passive',
  effectMaxControlScore: (eff, unit) => (unit.id === eff.targetUnit ? 1 : undefined),
});

registerAbility({
  id: WRATH_OF_THE_SERAPHON_ID,
  name: 'Wrath of the Seraphon',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: WRATH_EFFECT_ID,
  name: 'Wrath of the Seraphon',
  kind: 'passive',
  // Each unmodified save roll of 6 for a combat attack on a friendly Kroxigor or non-Hero Saurus
  // Infantry unit wholly within 12" of and visible to the Scar-Veteran: 1 mortal damage on the
  // attacking unit once the attacks are resolved (I631).
  effectAuraSaveRollsHurt: (ctx, eff, unit, saveDice) => {
    const vet = ctx.s.units[eff.sourceUnit];
    const { scenario, s } = ctx;
    if (!vet || vet.status !== 'battlefield' || unit.owner !== eff.owner) return 0;
    const fits =
      hasKeyword(scenario, unit, 'KROXIGOR') ||
      (hasKeyword(scenario, unit, 'SAURUS') &&
        hasKeyword(scenario, unit, 'INFANTRY') &&
        !hasKeyword(scenario, unit, 'HERO'));
    if (
      !fits ||
      !unitWhollyWithin(scenario, vet, unit, WRATH_RANGE) ||
      !isUnitVisible(scenario, s, vet, unit)
    ) {
      return 0;
    }
    return saveDice.filter((d) => d === 6).length;
  },
});

/**
 * The battle-long effects of passive abilities that act on other units or need a cap: Terrawings'
 * Beast (a maximum control score of 1, I630) and Wrath of the Seraphon (I631). Laid at the start
 * of each battle round for units not destroyed.
 */
export function layBattleEffects(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const lay = (unit: UnitState, id: string, name: string): void => {
    if ((s.effects ?? []).some((e) => e.id === id && e.sourceUnit === unit.id)) return;
    addEffect(s, {
      id,
      name,
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: player,
      expires: 'battle',
    });
  };
  for (const unit of unitsOf(s, player)) {
    if (unit.status === 'destroyed') continue;
    if (hasAbility(scenario, unit, TERRAWINGS_BEAST_ID)) {
      lay(unit, TERRAWINGS_BEAST_EFFECT_ID, 'Beast');
    }
    if (hasAbility(scenario, unit, WRATH_OF_THE_SERAPHON_ID)) {
      lay(unit, WRATH_EFFECT_ID, 'Wrath of the Seraphon');
    }
    if (hasAbility(scenario, unit, COSMIC_ENGINE_ID)) {
      lay(unit, COSMIC_ENGINE_EFFECT_ID, 'Cosmic Engine');
    }
    if (hasAbility(scenario, unit, CHAMELEONIC_CAMOUFLAGE_ID)) {
      lay(unit, CAMOUFLAGE_EFFECT_ID, 'Chameleonic Camouflage');
    }
    if (hasAbility(scenario, unit, ARCANE_RECEPTIVITY_ID)) {
      lay(unit, RECEPTIVITY_EFFECT_ID, 'Arcane Receptivity');
    }
  }
}

// ─── Engine of the Gods ───────────────────────────────────────────────────────

export const COSMIC_ENGINE_ID = '69ed-2417-8e40-5d51';
/** Cosmic Engine's aura, laid on each Engine of the Gods for the battle. */
export const COSMIC_ENGINE_EFFECT_ID = '69ed-2417-8e40-5d51:aura';
const COSMIC_RANGE = 12;

/**
 * Whether Cosmic Engine's aura `eff` reaches `unit` with asterism `asterism` witnessed: a friendly
 * Seraphon unit wholly within 12" of the Engine, the Engine included (I632).
 */
function cosmicReaches(
  eff: ActiveEffect,
  unit: UnitState,
  scenario: Scenario,
  state: GameState,
  asterism: Asterism,
): boolean {
  const engine = state.units[eff.sourceUnit];
  return (
    !!engine &&
    engine.status === 'battlefield' &&
    unit.status === 'battlefield' &&
    unit.owner === eff.owner &&
    witnessedAsterisms(state, eff.owner).includes(asterism) &&
    hasKeyword(scenario, unit, 'SERAPHON') &&
    (unit.id === engine.id || unitWhollyWithin(scenario, engine, unit, COSMIC_RANGE))
  );
}

registerAbility({ id: COSMIC_ENGINE_ID, name: 'Cosmic Engine', kind: 'passive', bsdata: true });
registerAbility({
  id: COSMIC_ENGINE_EFFECT_ID,
  name: 'Cosmic Engine',
  kind: 'passive',
  // Coils of Sotek: +3 to the control scores of those units.
  effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
    cosmicReaches(eff, unit, scenario, state, 'Coils of Sotek') ? 3 : 0,
  // Rays of Chotec: +1 to run rolls. Eye of Tepok: +1 to unbinding rolls.
  effectAuraGrants: (eff, unit, scenario, state) => {
    const out: Partial<UnitGrants> = {};
    if (cosmicReaches(eff, unit, scenario, state, 'Rays of Chotec')) out.runRollModifier = 1;
    if (cosmicReaches(eff, unit, scenario, state, 'Eye of Tepok')) out.unbindBonus = 1;
    return out;
  },
  // Jaws of Itzl: +1 to wound rolls for combat attacks while the unit has not charged this turn.
  effectModifiers: (eff, sit, scenario, state) =>
    sit.mode === 'fight' &&
    !sit.attacker.charged &&
    cosmicReaches(eff, sit.attacker, scenario, state, 'Jaws of Itzl')
      ? [{ stat: 'wound', value: 1, source: 'Cosmic Engine' }]
      : [],
});

// ─── Terradon Riders and Terradon Chief: Deadly Cargo ─────────────────────────

export const DEADLY_CARGO_ID = 'f229-e28-bdb0-34f7';
export const CHIEFS_DEADLY_CARGO_ID = '23d3-573b-9a-2491';
/** Chief's Deadly Cargo: the target cannot use Run abilities until the start of your next turn. */
export const CHIEFS_CARGO_NO_RUN_ID = '23d3-573b-9a-2491:noRun';
export const DEADLY_CARGO_KEY = 'seraphon:deadlyCargo';
const MOVE_KINDS = new Set(['normal', 'run', 'retreat']);

/** "Once Per Phase (Army)": kept in usedOncePerTurn with the phase, since a turn has one of each. */
const cargoKey = (state: GameState, id: string): string => `${id}@${state.phase}`;

/**
 * After each action: a Terradon Riders unit or Terradon Chief whose Move ability (a Normal Move,
 * Run or Retreat) just ended asks for an enemy unit it passed across, once per phase for each of
 * the two abilities (I633). The units passed across are kept per move: the record is cleared
 * once it has been read.
 */
export function askDeadlyCargo(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'moved' || !MOVE_KINDS.has(ev.kind)) continue;
    const unit = s.units[ev.unit];
    if (!unit || unit.owner !== player || unit.status !== 'battlefield') continue;
    const id = [DEADLY_CARGO_ID, CHIEFS_DEADLY_CARGO_ID].find((a) => hasAbility(scenario, unit, a));
    if (!id) continue;
    const crossed = (unit.passedAcross ?? []).flatMap((u) =>
      s.units[u]?.status === 'battlefield' && s.units[u]!.owner !== player ? [s.units[u]!] : [],
    );
    unit.passedAcross = [];
    const p = s.players[player];
    if (crossed.length === 0 || (p.usedOncePerTurn ?? []).includes(cargoKey(s, id))) continue;
    const most = [...crossed].sort((a, b) => aliveIndices(b).length - aliveIndices(a).length)[0]!;
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player,
      key: DEADLY_CARGO_KEY,
      title: id === DEADLY_CARGO_ID ? 'Deadly Cargo' : "Chief's Deadly Cargo",
      prompt: `Pick an enemy unit that ${unit.name} passed across to drop its cargo on.`,
      options: crossed.map((e) => ({ id: e.id, label: e.name })),
      min: 0,
      max: 1,
      defaults: [most.id],
      data: { unit: unit.id, ability: id },
    });
    return;
  }
}

export function answerDeadlyCargo(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const unit = s.units[String(frame.data?.unit ?? '')];
  const id = String(frame.data?.ability ?? '');
  const target = s.units[ids[0] ?? ''];
  if (!unit || !target || target.status !== 'battlefield') return;
  const p = s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), cargoKey(s, id)];
  if (id === DEADLY_CARGO_ID) {
    const dice = d6s(ctx, 2 * aliveIndices(unit).length);
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Deadly Cargo', dice });
    const n = dice.filter((d) => d >= 5).length;
    if (n > 0) inflictMortalDamage(ctx, target, n, 'Deadly Cargo');
    else ctx.events.push({ t: 'note', text: 'Deadly Cargo: no 5+.' });
    return;
  }
  const near = unitsOf(s, unit.owner).some(
    (u) =>
      u.status === 'battlefield' &&
      hasAbility(scenario, u, DEADLY_CARGO_ID) &&
      unitsWithin(scenario, unit, u, COMBAT_RANGE),
  );
  const roll = d6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: "Chief's Deadly Cargo", dice: [roll] });
  if (roll + (near ? 2 : 0) < 5) {
    ctx.events.push({ t: 'note', text: "Chief's Deadly Cargo: no effect." });
    return;
  }
  const dealt = inflictMortalDamage(ctx, target, rollD3(ctx, unit.owner), "Chief's Deadly Cargo");
  if (dealt.taken > 0 && !hasKeyword(scenario, target, 'FLY')) {
    addEffect(s, {
      id: CHIEFS_CARGO_NO_RUN_ID,
      name: "Chief's Deadly Cargo",
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
    });
    ctx.events.push({
      t: 'note',
      text: `Chief's Deadly Cargo: ${target.name} cannot use Run abilities until the start of your next turn.`,
    });
  }
}

for (const [id, name] of [
  [DEADLY_CARGO_ID, 'Deadly Cargo'],
  [CHIEFS_DEADLY_CARGO_ID, "Chief's Deadly Cargo"],
] as const) {
  registerAbility({ id, name, kind: 'activated', bsdata: true, tracksPassedAcross: true });
}
registerAbility({
  id: CHIEFS_CARGO_NO_RUN_ID,
  name: "Chief's Deadly Cargo",
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { cannotRun: true } : {}),
});

// ─── Terradon Chief: Commander of the Skies ───────────────────────────────────

export const COMMANDER_OF_THE_SKIES_ID = 'bfbb-42c0-2e30-f694';
const COMMANDER_REACH = 6;
const COMMANDER_ENEMY_GAP = 9;

/** Friendly Terradon Riders and Ripperdactyl Riders units on the battlefield. */
const skyRiders = (scenario: Scenario, state: GameState, chief: UnitState): UnitState[] =>
  unitsOf(state, chief.owner).filter(
    (u) =>
      u.status === 'battlefield' &&
      (hasAbility(scenario, u, DEADLY_CARGO_ID) || hasAbility(scenario, u, BLOT_TOAD_ID)),
  );

/** Commander of the Skies, Once Per Battle (Army), your movement phase (I634). */
export function commanderOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'movement' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerBattle ?? []).includes(COMMANDER_OF_THE_SKIES_ID) ||
    !hasAbility(scenario, unit, COMMANDER_OF_THE_SKIES_ID)
  ) {
    return [];
  }
  const targets = skyRiders(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: COMMANDER_OF_THE_SKIES_ID,
          name: 'Commander of the Skies',
          kind: 'activated',
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useCommander(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const option = commanderOptions(ctx.scenario, ctx.s, unit, {
    kind: 'main',
    player: unit.owner,
    phase: 'movement',
  })[0];
  const target = ctx.s.units[targetId ?? ''];
  if (!option || option.t !== 'ability' || !target || !option.targets.includes(target.id)) {
    illegal('Commander of the Skies: pick a friendly Terradon Riders or Ripperdactyl Riders unit.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), COMMANDER_OF_THE_SKIES_ID];
  ctx.events.push({
    t: 'note',
    text: `Commander of the Skies: ${target.name} is set up again wholly within ${COMMANDER_REACH}" of ${unit.name}, more than ${COMMANDER_ENEMY_GAP}" from all enemy units.`,
  });
  ctx.s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: COMMANDER_ENEMY_GAP,
    relocate: { kind: 'emerge', target: unit.id, reach: COMMANDER_REACH },
  });
}

registerAbility({
  id: COMMANDER_OF_THE_SKIES_ID,
  name: 'Commander of the Skies',
  kind: 'activated',
  bsdata: true,
});

// ─── Raptadon Chargers: Residual Shocks ───────────────────────────────────────

export const RESIDUAL_SHOCKS_ID = '6160-1086-1c7c-31c0';
/** Residual Shocks: -1 to hit for the target's combat attacks for the rest of the turn. */
export const RESIDUAL_SHOCKS_EFFECT_ID = '6160-1086-1c7c-31c0:shock';
export const RESIDUAL_SHOCKS_KEY = 'seraphon:residualShocks';

/**
 * After each action: once a bearer's Fight has been resolved (its combat attacks are in the
 * action's events), it may pick an enemy unit those attacks inflicted damage on, once per turn
 * for the army (I635). Damage is counted after wards.
 */
export function askResidualShocks(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if ((s.players[player].usedOncePerTurn ?? []).includes(RESIDUAL_SHOCKS_ID)) return;
  const hurt = new Map<UnitId, UnitId[]>();
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'fight' || ev.damage <= 0) continue;
    const unit = s.units[ev.attacker];
    if (!unit || unit.owner !== player || !hasAbility(scenario, unit, RESIDUAL_SHOCKS_ID)) continue;
    const list = hurt.get(unit.id) ?? [];
    if (!list.includes(ev.target)) list.push(ev.target);
    hurt.set(unit.id, list);
  }
  for (const [unitId, ids] of hurt) {
    const targets = ids.flatMap((id) =>
      s.units[id]?.status === 'battlefield' ? [s.units[id]!] : [],
    );
    if (targets.length === 0) continue;
    const unit = s.units[unitId]!;
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player,
      key: RESIDUAL_SHOCKS_KEY,
      title: 'Residual Shocks',
      prompt: `Pick an enemy unit ${unit.name} damaged: -1 to hit for its combat attacks this turn.`,
      options: targets.map((e) => ({ id: e.id, label: e.name })),
      min: 0,
      max: 1,
      defaults: [targets[0]!.id],
      data: { unit: unit.id },
    });
    return;
  }
}

export function answerResidualShocks(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const unit = ctx.s.units[String(frame.data?.unit ?? '')];
  const target = ctx.s.units[ids[0] ?? ''];
  if (!unit || !target || target.status !== 'battlefield') return;
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), RESIDUAL_SHOCKS_ID];
  addEffect(ctx.s, {
    id: RESIDUAL_SHOCKS_EFFECT_ID,
    name: 'Residual Shocks',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Residual Shocks: -1 to hit for ${target.name}'s combat attacks this turn.`,
  });
}

registerAbility({
  id: RESIDUAL_SHOCKS_ID,
  name: 'Residual Shocks',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: RESIDUAL_SHOCKS_EFFECT_ID,
  name: 'Residual Shocks',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: -1, source: 'Residual Shocks' }]
      : [],
});

// ─── Enhancements: Arcane Determination, Chameleonic Camouflage ───────────────

export const ARCANE_DETERMINATION_ID = '2a28-4f56-456c-33b9';
export const CHAMELEONIC_CAMOUFLAGE_ID = '0bac-bb8e-5b6d-57be';
/** Chameleonic Camouflage, laid on its bearer for the battle. */
export const CAMOUFLAGE_EFFECT_ID = '0bac-bb8e-5b6d-57be:hide';
const ARCANE_DETERMINATION_RANGE = 12;
const CAMOUFLAGE_RANGE = 12;

registerAbility({
  id: ARCANE_DETERMINATION_ID,
  name: 'Arcane Determination',
  kind: 'passive',
  bsdata: true,
  // +10 to the bearer's control score while wholly within 12" of a friendly Manifestation (I636).
  controlScoreBonus: (unit, scenario, state) =>
    unitsOf(state, unit.owner).some(
      (m) =>
        m.status === 'battlefield' &&
        profileOf(scenario, m).isManifestation &&
        unitWhollyWithin(scenario, m, unit, ARCANE_DETERMINATION_RANGE),
    )
      ? 10
      : 0,
});

registerAbility({
  id: CHAMELEONIC_CAMOUFLAGE_ID,
  name: 'Chameleonic Camouflage',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: CAMOUFLAGE_EFFECT_ID,
  name: 'Chameleonic Camouflage',
  kind: 'passive',
  // Not visible to enemy units more than 12" away while the bearer has not used a Move ability
  // this turn (I637).
  effectHidesUnit: (eff, attacker, target, scenario) =>
    target.id === eff.targetUnit &&
    attacker.owner !== target.owner &&
    target.moved === null &&
    unitDistance(scenario, attacker, target) > CAMOUFLAGE_RANGE,
});

// ─── Enhancement: Golden Almanac ──────────────────────────────────────────────

export const GOLDEN_ALMANAC_ID = '44dc-e00b-4874-831a';
const ALMANAC_PICK_RANGE = 12;
const ALMANAC_EDGE = 9;
const ALMANAC_ESCORT = 6;
const ALMANAC_ENEMY_GAP = 9;

/** Visible friendly Seraphon units wholly within 12" of the bearer and not in combat. */
function almanacEscorts(scenario: Scenario, state: GameState, bearer: UnitState): UnitState[] {
  return unitsOf(state, bearer.owner).filter(
    (u) =>
      u.id !== bearer.id &&
      u.status === 'battlefield' &&
      !isFactionTerrainUnit(scenario, u) &&
      hasKeyword(scenario, u, 'SERAPHON') &&
      enemiesInCombat(scenario, state, u).length === 0 &&
      unitWhollyWithin(scenario, bearer, u, ALMANAC_PICK_RANGE) &&
      isUnitVisible(scenario, state, bearer, u),
  );
}

/**
 * Golden Almanac, Once Per Battle, your movement phase, while the bearer is not in combat: two
 * options, the bearer alone or with a friendly unit (I638).
 */
export function goldenAlmanacOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'movement' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (unit.abilitiesUsed ?? []).includes(GOLDEN_ALMANAC_ID) ||
    (state.players[unit.owner].usedOncePerBattle ?? []).includes(
      `${GOLDEN_ALMANAC_ID}:${unit.id}`,
    ) ||
    !hasAbility(scenario, unit, GOLDEN_ALMANAC_ID) ||
    enemiesInCombat(scenario, state, unit).length > 0
  ) {
    return [];
  }
  const escorts = almanacEscorts(scenario, state, unit);
  const alone: UnitOption = {
    t: 'ability',
    abilityId: GOLDEN_ALMANAC_ID,
    name: 'Golden Almanac',
    kind: 'activated',
    targets: [],
  };
  return escorts.length === 0
    ? [alone]
    : [
        alone,
        {
          t: 'ability',
          abilityId: GOLDEN_ALMANAC_ID,
          name: 'Golden Almanac, with a friendly unit',
          kind: 'activated',
          targets: escorts.map((e) => e.id),
        },
      ];
}

export function useGoldenAlmanac(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const { scenario, s } = ctx;
  const options = goldenAlmanacOptions(scenario, s, unit, {
    kind: 'main',
    player: unit.owner,
    phase: 'movement',
  });
  if (options.length === 0) illegal('Golden Almanac cannot be used now.');
  const escort = targetId ? s.units[targetId] : undefined;
  if (targetId && (!escort || !almanacEscorts(scenario, s, unit).some((e) => e.id === targetId))) {
    illegal(
      'Golden Almanac: pick a visible friendly Seraphon unit wholly within 12", not in combat.',
    );
  }
  const p = s.players[unit.owner];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), `${GOLDEN_ALMANAC_ID}:${unit.id}`];
  ctx.events.push({
    t: 'note',
    text: `Golden Almanac: ${unit.name}${escort ? ` and ${escort.name}` : ''} are set up again.`,
  });
  // The bearer is set up first (the top frame), then the friendly unit wholly within 6" of it.
  if (escort) {
    s.stack.push({
      t: 'place',
      unit: escort.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: ALMANAC_ENEMY_GAP,
      relocate: { kind: 'emerge', target: unit.id, reach: ALMANAC_ESCORT },
    });
  }
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: ALMANAC_ENEMY_GAP,
    relocate: { kind: 'edge', reach: ALMANAC_EDGE },
  });
}

registerAbility({ id: GOLDEN_ALMANAC_ID, name: 'Golden Almanac', kind: 'activated', bsdata: true });

// ─── Enhancement: Lord of Space and Time ──────────────────────────────────────

export const LORD_OF_SPACE_AND_TIME_ID = '0fce-6b65-a981-2c08';
/** Lord of Space and Time's halved Move, laid on each enemy target. */
export const LORD_HALVE_EFFECT_ID = '0fce-6b65-a981-2c08:halve';
const LORD_TARGETS_KEY = 'lordOfSpaceAndTime';
const LORD_HALVE_KEY = 'lordOfSpaceAndTimeHalve';
const LORD_PICK_RANGE = 12;
const LORD_HALVE_RANGE = 18;
const LORD_POINTS_NEEDED = 5;
const LORD_HALVE_TARGETS = 3;

/** The bearer's stored time points. */
export function storedTimePoints(unit: UnitState): number {
  const v = unit.ext?.[SERAPHON_PACK_ID]?.timePoints;
  return typeof v === 'number' ? v : 0;
}

function lordUsedUp(state: GameState, unit: UnitState): boolean {
  return (state.players[unit.owner].usedOncePerBattle ?? []).includes(
    `${LORD_OF_SPACE_AND_TIME_ID}:${unit.id}`,
  );
}

/** Other friendly Seraphon units wholly within 12" of the bearer that have not moved this turn. */
function lordTargets(scenario: Scenario, state: GameState, bearer: UnitState): UnitState[] {
  return unitsOf(state, bearer.owner).filter(
    (u) =>
      u.id !== bearer.id &&
      u.status === 'battlefield' &&
      !isFactionTerrainUnit(scenario, u) &&
      hasKeyword(scenario, u, 'SERAPHON') &&
      u.moved === null &&
      !u.charged &&
      unitWhollyWithin(scenario, bearer, u, LORD_PICK_RANGE),
  );
}

function lordHalveTargets(scenario: Scenario, state: GameState, bearer: UnitState): UnitState[] {
  return unitsOf(state, opponent(bearer.owner)).filter(
    (u) =>
      u.status === 'battlefield' &&
      !isFactionTerrainUnit(scenario, u) &&
      unitsWithin(scenario, bearer, u, LORD_HALVE_RANGE) &&
      isUnitVisible(scenario, state, bearer, u),
  );
}

function askLordHalve(ctx: Ctx, bearer: UnitState): void {
  const enemies = lordHalveTargets(ctx.scenario, ctx.s, bearer);
  if (storedTimePoints(bearer) < LORD_POINTS_NEEDED || enemies.length === 0) return;
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    player: bearer.owner,
    key: LORD_HALVE_KEY,
    title: 'Lord of Space and Time',
    prompt: `${bearer.name} has ${storedTimePoints(bearer)} stored time points. Pick up to 3 visible enemy units within 18" to halve their Move in your opponent's next turn. If you do, it cannot use this ability again.`,
    options: enemies.map((e) => ({ id: e.id, label: e.name })),
    min: 0,
    max: Math.min(LORD_HALVE_TARGETS, enemies.length),
    units: true,
    defaults: [],
    data: { unit: bearer.id },
  });
}

/**
 * The end of each turn: ends the halved Move laid by `player` once the opponent's turn is over, and
 * at the end of `player`'s own turn asks each bearer of Lord of Space and Time for its targets
 * (I639).
 */
export function askLordOfSpaceAndTime(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.active !== player) {
    s.effects = (s.effects ?? []).filter(
      (e) => !(e.id === LORD_HALVE_EFFECT_ID && e.owner === player),
    );
    return;
  }
  for (const bearer of unitsOf(s, player)) {
    if (
      bearer.status !== 'battlefield' ||
      !hasAbility(scenario, bearer, LORD_OF_SPACE_AND_TIME_ID) ||
      lordUsedUp(s, bearer)
    ) {
      continue;
    }
    const targets = lordTargets(scenario, s, bearer);
    if (targets.length === 0) {
      askLordHalve(ctx, bearer);
      continue;
    }
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player,
      key: LORD_TARGETS_KEY,
      title: 'Lord of Space and Time',
      prompt: `Pick any number of friendly Seraphon units wholly within 12" of ${bearer.name} that have not used a Move ability this turn. It gains 1 stored time point for each.`,
      options: targets.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: targets.length,
      units: true,
      defaults: targets.map((u) => u.id),
      data: { unit: bearer.id },
    });
  }
}

export function answerLordOfSpaceAndTime(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const bearer = s.units[String(frame.data?.unit ?? '')];
  if (!bearer || bearer.status !== 'battlefield') return;
  const allowed = new Set(lordTargets(scenario, s, bearer).map((u) => u.id));
  if (ids.some((id) => !allowed.has(id))) {
    illegal(
      'Lord of Space and Time: pick friendly Seraphon units wholly within 12" that have not moved.',
    );
  }
  const points = storedTimePoints(bearer) + ids.length;
  bearer.ext = {
    ...bearer.ext,
    [SERAPHON_PACK_ID]: { ...bearer.ext?.[SERAPHON_PACK_ID], timePoints: points },
  };
  ctx.events.push({
    t: 'note',
    text: `Lord of Space and Time: ${bearer.name} gains ${ids.length} stored time point${ids.length === 1 ? '' : 's'} (${points} in all).`,
  });
  askLordHalve(ctx, bearer);
}

export function answerLordHalve(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const bearer = s.units[String(frame.data?.unit ?? '')];
  if (!bearer || ids.length === 0) return;
  const allowed = new Set(lordHalveTargets(scenario, s, bearer).map((u) => u.id));
  if (ids.length > LORD_HALVE_TARGETS || ids.some((id) => !allowed.has(id))) {
    illegal('Lord of Space and Time: pick up to 3 visible enemy units within 18".');
  }
  const p = s.players[bearer.owner];
  p.usedOncePerBattle = [
    ...(p.usedOncePerBattle ?? []),
    `${LORD_OF_SPACE_AND_TIME_ID}:${bearer.id}`,
  ];
  for (const id of ids) {
    (s.effects ??= []).push({
      id: LORD_HALVE_EFFECT_ID,
      name: 'Lord of Space and Time',
      sourceUnit: bearer.id,
      targetUnit: id,
      owner: bearer.owner,
      expires: 'battle',
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Lord of Space and Time: ${ids.map((id) => s.units[id]!.name).join(', ')} have their Move halved in the next turn.`,
  });
}

registerAbility({
  id: LORD_OF_SPACE_AND_TIME_ID,
  name: 'Lord of Space and Time',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: LORD_HALVE_EFFECT_ID,
  name: 'Lord of Space and Time',
  kind: 'passive',
  // Halved, rounding up, in the opponent's turn only; removed at the end of it (I639).
  effectGrants: (eff, unit, scenario, state) =>
    unit.id === eff.targetUnit && state.active !== eff.owner
      ? { moveBonus: -Math.floor(profileOf(scenario, unit).move / 2) }
      : {},
});

// ─── Enhancement: Chosen Hunter ───────────────────────────────────────────────

const CHOSEN_HUNTER_KEY = 'chosenHunter';
const CHOSEN_HUNTER_RANGE = 12;
const CHOSEN_HUNTER_MOVE = 2;

/** Enemy units whose Health equals or exceeds the bearer's. */
function chosenHunterPrey(scenario: Scenario, state: GameState, bearer: UnitState): UnitState[] {
  const health = profileOf(scenario, bearer).health;
  return unitsOf(state, opponent(bearer.owner)).filter(
    (u) =>
      u.status !== 'destroyed' &&
      !isFactionTerrainUnit(scenario, u) &&
      !u.isManifestation &&
      profileOf(scenario, u).health >= health,
  );
}

/**
 * Chosen Hunter (Deployment Phase): asked once the armies are set up, at the start of the first
 * battle round (I640). The default: the enemy unit with the most Health.
 */
export function askChosenHunter(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.round !== 1) return;
  for (const bearer of unitsOf(s, player)) {
    const usedKey = `${CHOSEN_HUNTER_ID}:${bearer.id}`;
    if (
      bearer.status === 'destroyed' ||
      !hasAbility(scenario, bearer, CHOSEN_HUNTER_ID) ||
      (s.players[player].usedOncePerBattle ?? []).includes(usedKey)
    ) {
      continue;
    }
    const prey = chosenHunterPrey(scenario, s, bearer);
    if (prey.length === 0) continue;
    const p = s.players[player];
    p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), usedKey];
    const best = [...prey].sort(
      (a, b) => profileOf(scenario, b).health - profileOf(scenario, a).health,
    )[0]!;
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player,
      key: CHOSEN_HUNTER_KEY,
      title: 'Chosen Hunter',
      prompt: `Pick an enemy unit with a Health characteristic equal to or higher than ${bearer.name}'s. While it lives, friendly Seraphon Infantry wholly within 12" of ${bearer.name} get +2" Move; once it is destroyed, ${bearer.name} can be an additional target of your asterism abilities.`,
      options: prey.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [best.id],
      data: { unit: bearer.id },
    });
  }
}

export function answerChosenHunter(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const bearer = s.units[String(frame.data?.unit ?? '')];
  const pick = ids[0];
  if (!bearer || !pick) return;
  if (!chosenHunterPrey(scenario, s, bearer).some((u) => u.id === pick)) {
    illegal("Chosen Hunter: pick an enemy unit whose Health equals or exceeds the bearer's.");
  }
  bearer.ext = {
    ...bearer.ext,
    [SERAPHON_PACK_ID]: { ...bearer.ext?.[SERAPHON_PACK_ID], chosenPrey: pick },
  };
  ctx.events.push({
    t: 'note',
    text: `Chosen Hunter: ${bearer.name} hunts ${s.units[pick]!.name}.`,
  });
}

registerAbility({
  id: CHOSEN_HUNTER_ID,
  name: 'Chosen Hunter',
  kind: 'activated',
  bsdata: true,
  // +2" Move for friendly Seraphon Infantry wholly within 12" of the bearer (the bearer too) while
  // its target is alive (I640).
  auraGrants: (source, unit, scenario, state) => {
    const prey = chosenPrey(source);
    return prey !== undefined &&
      state.units[prey]?.status !== 'destroyed' &&
      source.status === 'battlefield' &&
      unit.owner === source.owner &&
      hasKeyword(scenario, unit, 'SERAPHON') &&
      hasKeyword(scenario, unit, 'INFANTRY') &&
      unitWhollyWithin(scenario, source, unit, CHOSEN_HUNTER_RANGE)
      ? { moveBonus: CHOSEN_HUNTER_MOVE }
      : {};
  },
});

// ─── Engine of the Gods: Starlight Summons ────────────────────────────────────

export const STARLIGHT_SUMMONS_ID = '02a4-dfb7-e8e0-6f26';
const STARLIGHT_PRIESTS_KEY = 'starlightSummonsPriests';
const STARLIGHT_RETURN_KEY = 'starlightSummonsReturn';
const STARLIGHT_RANGE = 12;
const STARLIGHT_PRIESTS = 3;
const STARLIGHT_MAX_POINTS = 6;

function starlightPriests(scenario: Scenario, state: GameState, engine: UnitState): UnitState[] {
  return unitsOf(state, engine.owner).filter(
    (u) =>
      u.id !== engine.id &&
      u.status === 'battlefield' &&
      (u.ritualPoints ?? 0) > 0 &&
      hasKeyword(scenario, u, 'SERAPHON') &&
      priestLevelOf(scenario, u) > 0 &&
      unitWhollyWithin(scenario, engine, u, STARLIGHT_RANGE) &&
      isUnitVisible(scenario, state, engine, u),
  );
}

/** Friendly Seraphon units wholly within 12" that could have a slain model returned now. */
function starlightReturnTargets(
  scenario: Scenario,
  state: GameState,
  engine: UnitState,
): UnitState[] {
  const points = engine.ritualPoints ?? 0;
  return unitsOf(state, engine.owner).filter(
    (u) =>
      u.status === 'battlefield' &&
      hasKeyword(scenario, u, 'SERAPHON') &&
      !isFactionTerrainUnit(scenario, u) &&
      u.models.some((m) => !m.alive) &&
      modelRoom(u) > 0 &&
      profileOf(scenario, u).health <= points &&
      !healingPrevented(state, u, scenario) &&
      unitWhollyWithin(scenario, engine, u, STARLIGHT_RANGE),
  );
}

const starlightUsed = (state: GameState, player: PlayerId): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(STARLIGHT_SUMMONS_ID);

function askStarlightReturn(ctx: Ctx, engine: UnitState): void {
  const targets = starlightReturnTargets(ctx.scenario, ctx.s, engine);
  if (targets.length === 0) return;
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    player: engine.owner,
    key: STARLIGHT_RETURN_KEY,
    title: 'Starlight Summons',
    prompt: `${engine.name} has ${engine.ritualPoints ?? 0} ritual points. Pick a friendly Seraphon unit wholly within 12" to return slain models to; each ritual point pays for 1 Health.`,
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [targets[0]!.id],
    data: { unit: engine.id },
  });
}

/**
 * Starlight Summons (End of Any Turn, once per turn for the army): ritual points move from up to
 * 3 Seraphon Priests to the Engine of the Gods (6 at most), then pay for slain models returned to
 * a friendly Seraphon unit (I641).
 */
export function askStarlightSummons(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (starlightUsed(s, player)) return;
  for (const engine of unitsOf(s, player)) {
    if (
      engine.status !== 'battlefield' ||
      !hasAbility(scenario, engine, STARLIGHT_SUMMONS_ID) ||
      ritualPointsBarred(s, engine)
    ) {
      continue;
    }
    const priests = starlightPriests(scenario, s, engine);
    const room = STARLIGHT_MAX_POINTS - (engine.ritualPoints ?? 0);
    if (priests.length > 0 && room > 0) {
      pushPackChoice(ctx, {
        packId: SERAPHON_PACK_ID,
        player,
        key: STARLIGHT_PRIESTS_KEY,
        title: 'Starlight Summons',
        prompt: `Pick up to 3 friendly Seraphon Priests wholly within 12" of ${engine.name}: their ritual points go to it (6 at most). Then it can return slain models to a friendly Seraphon unit.`,
        options: priests.map((u) => ({
          id: u.id,
          label: u.name,
          detail: `${u.ritualPoints ?? 0} ritual point${u.ritualPoints === 1 ? '' : 's'}`,
        })),
        min: 0,
        max: Math.min(STARLIGHT_PRIESTS, priests.length),
        units: true,
        defaults: [],
        data: { unit: engine.id },
      });
      return;
    }
    if (starlightReturnTargets(scenario, s, engine).length > 0) {
      askStarlightReturn(ctx, engine);
      return;
    }
  }
}

export function answerStarlightPriests(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const engine = s.units[String(frame.data?.unit ?? '')];
  if (!engine) return;
  const allowed = new Set(starlightPriests(scenario, s, engine).map((u) => u.id));
  if (ids.length > STARLIGHT_PRIESTS || ids.some((id) => !allowed.has(id))) {
    illegal('Starlight Summons: pick up to 3 visible friendly Seraphon Priests wholly within 12".');
  }
  const p = s.players[engine.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), STARLIGHT_SUMMONS_ID];
  if (rampageSwallowed(ctx, engine)) return;
  for (const id of ids) {
    const priest = s.units[id]!;
    const n = Math.min(priest.ritualPoints ?? 0, STARLIGHT_MAX_POINTS - (engine.ritualPoints ?? 0));
    if (n <= 0) break;
    priest.ritualPoints = (priest.ritualPoints ?? 0) - n;
    engine.ritualPoints = (engine.ritualPoints ?? 0) + n;
    ctx.events.push({
      t: 'note',
      text: `Starlight Summons: ${priest.name} gives ${n} ritual point${n === 1 ? '' : 's'} to ${engine.name} (${engine.ritualPoints} now).`,
    });
  }
  askStarlightReturn(ctx, engine);
}

export function answerStarlightReturn(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const engine = s.units[String(frame.data?.unit ?? '')];
  const target = s.units[ids[0] ?? ''];
  if (!engine || !target) return;
  if (!starlightReturnTargets(scenario, s, engine).some((u) => u.id === target.id)) {
    illegal(
      'Starlight Summons: pick a friendly Seraphon unit wholly within 12" with slain models.',
    );
  }
  const p = s.players[engine.owner];
  if (!starlightUsed(s, engine.owner)) {
    p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), STARLIGHT_SUMMONS_ID];
    if (rampageSwallowed(ctx, engine)) return;
  }
  const health = profileOf(scenario, target).health;
  const slain = target.models.flatMap((m, i) => (m.alive ? [] : [i])).slice(0, modelRoom(target));
  const can = Math.floor((engine.ritualPoints ?? 0) / health);
  let back = 0;
  for (const i of slain.slice(0, can)) {
    const at = returnPosition(scenario, s, target, i);
    if (!at) break;
    Object.assign(target.models[i]!, at, { alive: true });
    back++;
  }
  engine.ritualPoints = (engine.ritualPoints ?? 0) - back * health;
  ctx.events.push({
    t: 'note',
    text: `Starlight Summons: ${back} slain model${back === 1 ? '' : 's'} return${back === 1 ? 's' : ''} to ${target.name}; ${engine.name} has ${engine.ritualPoints} ritual point${engine.ritualPoints === 1 ? '' : 's'} left.`,
  });
}

registerAbility({
  id: STARLIGHT_SUMMONS_ID,
  name: 'Starlight Summons',
  kind: 'activated',
  bsdata: true,
});

// ─── Terrawings: Circling Terrawings ──────────────────────────────────────────

export const CIRCLING_TERRAWINGS_ID = 'c081-ba54-782e-47e2';
const TERRAWINGS_WARD = 5;

/** Whether the Terrawings unit `wings` is wholly within the combat range of the friendly Monster. */
function circling(scenario: Scenario, wings: UnitState, monster: UnitState): boolean {
  return (
    wings.status === 'battlefield' &&
    monster.status === 'battlefield' &&
    wings.id !== monster.id &&
    wings.owner === monster.owner &&
    hasKeyword(scenario, monster, 'SERAPHON') &&
    hasKeyword(scenario, monster, 'MONSTER') &&
    unitWhollyWithin(scenario, monster, wings, COMBAT_RANGE)
  );
}

/** The friendly Terrawings units circling `monster`, in unit order. */
function circlingWings(scenario: Scenario, state: GameState, monster: UnitState): UnitState[] {
  return unitsOf(state, monster.owner).filter(
    (u) => hasAbility(scenario, u, CIRCLING_TERRAWINGS_ID) && circling(scenario, u, monster),
  );
}

registerAbility({
  id: CIRCLING_TERRAWINGS_ID,
  name: 'Circling Terrawings',
  kind: 'passive',
  bsdata: true,
  // Ward (5+) for a friendly Seraphon Monster while the Terrawings are wholly within its combat
  // range (I642).
  auraGrants: (source, unit, scenario) =>
    circling(scenario, source, unit) ? { ward: TERRAWINGS_WARD } : {},
  // Each successful ward roll for that Monster: 1 damage point on 1 of those Terrawings units (the
  // first in unit order), allocated once the action is over (`settleTerrawings`).
  onFriendWardsSaved: (ctx, holder, unit, saved) => {
    const wings = circlingWings(ctx.scenario, ctx.s, unit);
    if (wings[0]?.id !== holder.id) return;
    const pending = holder.ext?.[SERAPHON_PACK_ID]?.terrawingsDamage;
    holder.ext = {
      ...holder.ext,
      [SERAPHON_PACK_ID]: {
        ...holder.ext?.[SERAPHON_PACK_ID],
        terrawingsDamage: (typeof pending === 'number' ? pending : 0) + saved,
      },
    };
  },
});

/** After each action: the damage points Circling Terrawings owes, no ward rolls allowed (I642). */
export function settleTerrawings(ctx: Ctx, player: PlayerId): void {
  for (const wings of unitsOf(ctx.s, player)) {
    const pending = wings.ext?.[SERAPHON_PACK_ID]?.terrawingsDamage;
    if (typeof pending !== 'number' || pending <= 0) continue;
    const rest = { ...wings.ext?.[SERAPHON_PACK_ID] };
    delete rest.terrawingsDamage;
    wings.ext = { ...wings.ext, [SERAPHON_PACK_ID]: rest };
    if (wings.status !== 'battlefield') continue;
    ctx.events.push({
      t: 'note',
      text: `Circling Terrawings: ${pending} damage point${pending === 1 ? '' : 's'} on ${wings.name}.`,
    });
    inflictMortalDamage(ctx, wings, pending, 'Circling Terrawings', {
      immediate: true,
      noWard: true,
    });
  }
}

// ─── Raptadon Hunters: Deadly Cohesion; Terradon Riders: Swooping Assault ─────

export const DEADLY_COHESION_ID = 'cb9f-f073-e67b-14ec';
/** Deadly Cohesion: the Raptadon Chargers can still charge this turn after retreating. */
export const COHESION_CHARGE_EFFECT_ID = 'cb9f-f073-e67b-14ec:charge';
export const SWOOPING_ASSAULT_ID = '0e8d-b516-5b79-1eab';
const DEADLY_COHESION_KEY = 'deadlyCohesion';
const SWOOPING_ASSAULT_KEY = 'swoopingAssault';
const SWOOPING_GAP = 3;

/** Friendly Raptadon Chargers units in combat with `enemy`. */
function cohesionChargers(
  scenario: Scenario,
  state: GameState,
  hunters: UnitState,
  enemy: UnitState,
): UnitState[] {
  return unitsOf(state, hunters.owner).filter(
    (u) =>
      u.status === 'battlefield' &&
      profileOf(scenario, u).name === 'Raptadon Chargers' &&
      enemiesInCombat(scenario, state, u).some((e) => e.id === enemy.id),
  );
}

/**
 * Deadly Cohesion (Once Per Turn (Army), Any Shooting Phase): asked right after a Raptadon Hunters
 * unit has shot, when all its shooting attacks targeted one enemy unit and a friendly Raptadon
 * Chargers unit is in combat with it (I643).
 */
export function askDeadlyCohesion(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (
    s.phase !== 'shooting' ||
    (s.players[player].usedOncePerTurn ?? []).includes(DEADLY_COHESION_ID)
  ) {
    return;
  }
  const targets = new Map<UnitId, Set<UnitId>>();
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'shoot') continue;
    const set = targets.get(ev.attacker) ?? new Set<UnitId>();
    set.add(ev.target);
    targets.set(ev.attacker, set);
  }
  for (const [attackerId, set] of targets) {
    const hunters = s.units[attackerId];
    if (!hunters || hunters.owner !== player || set.size !== 1) continue;
    if (!hasAbility(scenario, hunters, DEADLY_COHESION_ID)) continue;
    const enemy = s.units[[...set][0]!];
    if (!enemy || enemy.status !== 'battlefield') continue;
    const chargers = cohesionChargers(scenario, s, hunters, enemy);
    if (chargers.length === 0) continue;
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player,
      key: DEADLY_COHESION_KEY,
      title: 'Deadly Cohesion',
      prompt: `All of ${hunters.name}'s shooting attacks targeted ${enemy.name}. Pick a friendly Raptadon Chargers unit in combat with it: it can Retreat now without taking mortal damage, and can still charge this turn.`,
      options: chargers.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [],
      data: { hunters: hunters.id, enemy: enemy.id },
    });
    return;
  }
}

export function answerDeadlyCohesion(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const hunters = s.units[String(frame.data?.hunters ?? '')];
  const enemy = s.units[String(frame.data?.enemy ?? '')];
  const target = s.units[ids[0] ?? ''];
  if (!hunters || !enemy || !target) return;
  if (!cohesionChargers(scenario, s, hunters, enemy).some((u) => u.id === target.id)) {
    illegal(
      'Deadly Cohesion: pick a friendly Raptadon Chargers unit in combat with that enemy unit.',
    );
  }
  const p = s.players[hunters.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), DEADLY_COHESION_ID];
  (s.effects ??= []).push({
    id: COHESION_CHARGE_EFFECT_ID,
    name: 'Deadly Cohesion',
    sourceUnit: hunters.id,
    targetUnit: target.id,
    owner: hunters.owner,
    expires: 'turn',
  });
  ctx.events.push({ t: 'note', text: `Deadly Cohesion: ${target.name} can Retreat.` });
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'retreat',
    allowance: moveOf(scenario, s, target),
    dice: [],
    noRetreatDamage: true,
  });
}

registerAbility({
  id: DEADLY_COHESION_ID,
  name: 'Deadly Cohesion',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: COHESION_CHARGE_EFFECT_ID,
  name: 'Deadly Cohesion',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { retreatAndCharge: true } : {}),
});

/** The Terradon Chiefs that can retreat with `riders`: friendly, in combat. */
function swoopingChiefs(scenario: Scenario, state: GameState, riders: UnitState): UnitState[] {
  return unitsOf(state, riders.owner).filter(
    (u) =>
      u.status === 'battlefield' &&
      profileOf(scenario, u).name === 'Terradon Chief' &&
      enemiesInCombat(scenario, state, u).length > 0,
  );
}

/**
 * Swooping Assault (Once Per Turn (Army), End of Any Turn): the Terradon Riders and up to 1
 * friendly Terradon Chief, those in combat, can Retreat without taking mortal damage; the second
 * to move ends within 3" of the other (I644).
 */
export function askSwoopingAssault(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if ((s.players[player].usedOncePerTurn ?? []).includes(SWOOPING_ASSAULT_ID)) return;
  for (const riders of unitsOf(s, player)) {
    if (riders.status !== 'battlefield' || !hasAbility(scenario, riders, SWOOPING_ASSAULT_ID))
      continue;
    const ridersIn = enemiesInCombat(scenario, s, riders).length > 0;
    const chiefs = swoopingChiefs(scenario, s, riders);
    if (!ridersIn && chiefs.length === 0) continue;
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player,
      key: SWOOPING_ASSAULT_KEY,
      title: 'Swooping Assault',
      prompt: `Pick which of ${riders.name} and up to 1 friendly Terradon Chief in combat Retreat, without taking mortal damage. The second to move must end within 3" of the other.`,
      options: [
        ...(ridersIn ? [{ id: riders.id, label: riders.name }] : []),
        ...chiefs.map((u) => ({ id: u.id, label: u.name })),
      ],
      min: 0,
      max: (ridersIn ? 1 : 0) + Math.min(1, chiefs.length),
      units: true,
      defaults: [],
      data: { unit: riders.id },
    });
    return;
  }
}

export function answerSwoopingAssault(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const riders = s.units[String(frame.data?.unit ?? '')];
  if (!riders || ids.length === 0) return;
  const chiefs = new Set(swoopingChiefs(scenario, s, riders).map((u) => u.id));
  const picked = ids.filter((id) => chiefs.has(id));
  const ridersPicked = ids.includes(riders.id);
  if (
    picked.length > 1 ||
    ids.length !== picked.length + (ridersPicked ? 1 : 0) ||
    (ridersPicked && enemiesInCombat(scenario, s, riders).length === 0)
  ) {
    illegal(
      'Swooping Assault: pick the Terradon Riders and up to 1 friendly Terradon Chief in combat.',
    );
  }
  const p = s.players[riders.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), SWOOPING_ASSAULT_ID];
  const chief = picked[0];
  ctx.events.push({ t: 'note', text: 'Swooping Assault: the targets Retreat.' });
  const frameFor = (unit: UnitId, near?: UnitId): void => {
    s.stack.push({
      t: 'place',
      unit,
      reason: 'retreat',
      allowance: moveOf(scenario, s, s.units[unit]!),
      dice: [],
      noRetreatDamage: true,
      ...(near ? { noFurtherFrom: { unit: near, gap: SWOOPING_GAP } } : {}),
    });
  };
  // The stack resolves from the top: the Riders move first, then the Chief within 3" of them.
  if (chief) frameFor(chief, riders.id);
  if (ridersPicked) frameFor(riders.id);
}

registerAbility({
  id: SWOOPING_ASSAULT_ID,
  name: 'Swooping Assault',
  kind: 'activated',
  bsdata: true,
});

// ─── Saurus Oldblood on Carnosaur: Inspire Carnage ────────────────────────────

export const INSPIRE_CARNAGE_ID = '27f7-5ca3-66c9-15d6';
const CARNAGE_TARGETS_KEY = 'inspireCarnage';
const CARNAGE_ENEMY_KEY = 'inspireCarnageEnemy';
const CARNAGE_RANGE = 12;
const CARNAGE_TARGETS = 3;

/** Where Inspire Carnage stands for `player`: the Oldblood fighting, then the targets in turn. */
interface CarnageState {
  fighting?: string;
  queue?: string[];
  piling?: string;
}

function carnageOf(state: GameState, player: PlayerId): CarnageState {
  const v = state.players[player].ext?.[SERAPHON_PACK_ID]?.carnage;
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as CarnageState) : {};
}

function setCarnage(state: GameState, player: PlayerId, next: CarnageState | undefined): void {
  const p = state.players[player];
  const rest: Record<string, PackJson> = { ...p.ext?.[SERAPHON_PACK_ID] };
  if (next && (next.fighting || next.piling || (next.queue?.length ?? 0) > 0)) {
    rest.carnage = { ...next } as PackJson;
  } else {
    delete rest.carnage;
  }
  p.ext = { ...p.ext, [SERAPHON_PACK_ID]: rest };
}

const aboutUnit = (state: GameState, id: string): boolean =>
  state.stack.some((f) => {
    const g = f as { unit?: unknown; attacker?: unknown };
    return g.unit === id || g.attacker === id;
  });

/** Other visible friendly Seraphon units in combat and wholly within 12" of the Oldblood. */
function carnageTargets(scenario: Scenario, state: GameState, oldblood: UnitState): UnitState[] {
  return unitsOf(state, oldblood.owner).filter(
    (u) =>
      u.id !== oldblood.id &&
      u.status === 'battlefield' &&
      hasKeyword(scenario, u, 'SERAPHON') &&
      enemiesInCombat(scenario, state, u).length > 0 &&
      unitWhollyWithin(scenario, oldblood, u, CARNAGE_RANGE) &&
      isUnitVisible(scenario, state, oldblood, u),
  );
}

/** The next Inspire Carnage target piles in; the enemy pick follows once the pile-in is done. */
function nextCarnage(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const st = carnageOf(s, player);
  const queue = [...(st.queue ?? [])];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const unit = s.units[id];
    if (!unit || unit.status !== 'battlefield') continue;
    setCarnage(s, player, { queue, piling: id });
    s.stack.push({
      t: 'place',
      unit: id,
      reason: 'pileIn',
      allowance: pileInDistance(scenario, s, unit),
      dice: [],
    });
    return;
  }
  setCarnage(s, player, undefined);
}

/**
 * Inspire Carnage (Once Per Turn (Army), a reaction to the Oldblood's Fight ability): followed
 * after each action. Once the Oldblood's fight has resolved, up to 3 other friendly Seraphon units
 * in combat and wholly within 12" are picked; each can pile in, then picks an enemy unit in combat
 * with it for D3 mortal damage on a 2+ (I645).
 */
export function watchInspireCarnage(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const st = carnageOf(s, player);
  if (st.piling) {
    if (aboutUnit(s, st.piling)) return;
    const unit = s.units[st.piling];
    const enemies = unit ? enemiesInCombat(scenario, s, unit) : [];
    if (!unit || enemies.length === 0) {
      setCarnage(s, player, { queue: st.queue ?? [] });
      nextCarnage(ctx, player);
      return;
    }
    setCarnage(s, player, { queue: st.queue ?? [] });
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player,
      key: CARNAGE_ENEMY_KEY,
      title: 'Inspire Carnage',
      prompt: `Pick an enemy unit in combat with ${unit.name}: roll a D3, and on a 2+ it suffers that much mortal damage.`,
      options: enemies.map((e) => ({ id: e.id, label: e.name })),
      min: 1,
      max: 1,
      units: true,
      defaults: [enemies[0]!.id],
      data: { unit: unit.id },
    });
    return;
  }
  if (st.fighting) {
    if (aboutUnit(s, st.fighting)) return;
    const oldblood = s.units[st.fighting];
    setCarnage(s, player, undefined);
    if (!oldblood || oldblood.status !== 'battlefield') return;
    const targets = carnageTargets(scenario, s, oldblood);
    if (targets.length === 0) return;
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player,
      key: CARNAGE_TARGETS_KEY,
      title: 'Inspire Carnage',
      prompt: `Pick up to 3 other friendly Seraphon units in combat and wholly within 12" of ${oldblood.name}. Each can pile in, then deals D3 mortal damage on a 2+ to an enemy unit in combat with it.`,
      options: targets.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: Math.min(CARNAGE_TARGETS, targets.length),
      units: true,
      defaults: targets.slice(0, CARNAGE_TARGETS).map((u) => u.id),
      data: { unit: oldblood.id },
    });
    return;
  }
  if ((s.players[player].usedOncePerTurn ?? []).includes(INSPIRE_CARNAGE_ID)) return;
  const fight = s.stack.findLast(
    (f) =>
      f.t === 'targets' &&
      f.mode === 'fight' &&
      s.units[f.unit]?.owner === player &&
      hasAbility(scenario, s.units[f.unit]!, INSPIRE_CARNAGE_ID),
  );
  if (fight?.t === 'targets') setCarnage(s, player, { fighting: fight.unit });
}

export function answerInspireCarnage(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const oldblood = s.units[String(frame.data?.unit ?? '')];
  if (!oldblood) return;
  const allowed = new Set(carnageTargets(scenario, s, oldblood).map((u) => u.id));
  if (ids.length > CARNAGE_TARGETS || ids.some((id) => !allowed.has(id))) {
    illegal(
      'Inspire Carnage: pick up to 3 other friendly Seraphon units in combat wholly within 12".',
    );
  }
  if (ids.length === 0) return;
  const p = s.players[frame.player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), INSPIRE_CARNAGE_ID];
  setCarnage(s, frame.player, { queue: ids });
  nextCarnage(ctx, frame.player);
}

export function answerInspireCarnageEnemy(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const unit = s.units[String(frame.data?.unit ?? '')];
  const enemy = s.units[ids[0] ?? ''];
  if (unit && enemy && enemiesInCombat(scenario, s, unit).some((e) => e.id === enemy.id)) {
    const roll = rollD3(ctx, frame.player, `Inspire Carnage on ${enemy.name}`);
    if (roll >= 2) inflictMortalDamage(ctx, enemy, roll, 'Inspire Carnage');
  }
  nextCarnage(ctx, frame.player);
}

registerAbility({
  id: INSPIRE_CARNAGE_ID,
  name: 'Inspire Carnage',
  kind: 'activated',
  bsdata: true,
});

// ─── Bastiladon with Solar Engine: Concentrated Beam ──────────────────────────

export const CONCENTRATED_BEAM_ID = '8320-79b1-186e-4945';
/** Concentrated Beam: +X Damage for the Solar Engine for the rest of the phase. */
export const BEAM_EFFECT_ID = '8320-79b1-186e-4945:damage';
const SOLAR_ENGINE = 'Solar Engine';

/** The solar focus points on `unit` (an enemy unit). */
export function solarFocus(unit: UnitState): number {
  const v = unit.ext?.[SERAPHON_PACK_ID]?.solarFocus;
  return typeof v === 'number' ? v : 0;
}

function setSolarFocus(unit: UnitState, n: number): void {
  const rest: Record<string, PackJson> = { ...unit.ext?.[SERAPHON_PACK_ID] };
  if (n > 0) rest.solarFocus = n;
  else delete rest.solarFocus;
  unit.ext = { ...unit.ext, [SERAPHON_PACK_ID]: rest };
}

registerAbility({
  id: CONCENTRATED_BEAM_ID,
  name: 'Concentrated Beam',
  kind: 'activated',
  bsdata: true,
  // Once Per Turn (Army), a reaction to declaring Shoot for this unit with its Solar Engine: used
  // whenever it can be (I646).
  onShootDeclared: (ctx, unit, allocations) => {
    const { scenario, s } = ctx;
    const p = s.players[unit.owner];
    if ((p.usedOncePerTurn ?? []).includes(CONCENTRATED_BEAM_ID)) return;
    const weapons = profileOf(scenario, unit).weapons;
    const beam = allocations.find(
      (a) => weapons.find((w) => w.id === a.weaponId)?.name.trim() === SOLAR_ENGINE,
    );
    const target = beam ? s.units[beam.target] : undefined;
    if (!target) return;
    p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), CONCENTRATED_BEAM_ID];
    const shotAt = new Set(allocations.map((a) => a.target));
    for (const e of unitsOf(s, opponent(unit.owner))) {
      if (!shotAt.has(e.id) && solarFocus(e) > 0) setSolarFocus(e, 0);
    }
    const x = solarFocus(target) + 1;
    setSolarFocus(target, x);
    (s.effects ??= []).push({
      id: BEAM_EFFECT_ID,
      name: 'Concentrated Beam',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'phase',
      data: { x },
    });
    ctx.events.push({
      t: 'note',
      text: `Concentrated Beam: ${target.name} has ${x} solar focus point${x === 1 ? '' : 's'}; +${x} Damage for ${unit.name}'s Solar Engine this phase.`,
    });
  },
});
registerAbility({
  id: BEAM_EFFECT_ID,
  name: 'Concentrated Beam',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.name.trim() === SOLAR_ENGINE
      ? {
          ...weapon,
          damage: { ...weapon.damage, plus: weapon.damage.plus + Number(eff.data?.x ?? 0) },
        }
      : weapon,
});

// ─── Slann Starmaster (Scourge of Aqshy) ──────────────────────────────────────

export const CELESTIAL_UNMAKING_ID = 'fa9b-a700-0af2-c065';
export const COMETARY_ALIGNMENT_ID = '97b2-78aa-57e5-54e4';
const COMETARY_KEY = 'cometaryAlignment';
const UNMAKING_RANGE = 12;
const LAST_ROUND = 5;

registerAbility({
  id: CELESTIAL_UNMAKING_ID,
  name: 'Celestial Unmaking',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'enemy',
    range: UNMAKING_RANGE,
    filter: (scenario, state, source, t) => isUnitVisible(scenario, state, source, t),
  },
  // Until the start of the caster's next turn, the target's weapons keep only Companion (I647).
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    addEffect(ctx.s, {
      id: CELESTIAL_UNMAKING_ID,
      name: 'Celestial Unmaking',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
    });
  },
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.abilities.some((a) => a.t !== 'companion')
      ? { ...weapon, abilities: weapon.abilities.filter((a) => a.t === 'companion') }
      : weapon,
});

/** The battle round Cometary Alignment picked for `player`, if any. */
function cometaryRound(state: GameState, player: PlayerId): number | undefined {
  const v = state.players[player].ext?.[SERAPHON_PACK_ID]?.cometaryRound;
  return typeof v === 'number' ? v : undefined;
}

/**
 * Cometary Alignment (Once Per Battle (Army), Deployment Phase): asked at the start of the first
 * battle round, as the other Deployment Phase steps; then, at the start of the picked round, both
 * fury levels become 7, and at the start of the next round 1 (I648).
 */
export function cometaryAlignment(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const round = cometaryRound(s, player);
  if (round !== undefined) {
    if (s.round !== round && s.round !== round + 1) return;
    const level = s.round === round ? 7 : 1;
    for (const p of [0, 1] as const) s.players[p].furyLevel = level;
    ctx.events.push({
      t: 'note',
      text: `Cometary Alignment: both fury levels are set to ${level}.`,
    });
    return;
  }
  if (s.round !== 1) return;
  const usedKey = `${COMETARY_ALIGNMENT_ID}:asked`;
  const p = s.players[player];
  if ((p.usedOncePerBattle ?? []).includes(usedKey)) return;
  const slann = unitsOf(s, player).find(
    (u) => u.status !== 'destroyed' && hasAbility(scenario, u, COMETARY_ALIGNMENT_ID),
  );
  if (!slann) return;
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), usedKey];
  const rounds = Array.from({ length: LAST_ROUND }, (_, i) => i + 1);
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    player,
    key: COMETARY_KEY,
    title: 'Cometary Alignment',
    prompt: `Pick a battle round. At its start, both players' fury levels are set to 7; at the start of the round after, both are set to 1.`,
    options: rounds.map((r) => ({ id: String(r), label: `Battle round ${r}` })),
    min: 0,
    max: 1,
    defaults: [],
    data: { unit: slann.id },
  });
}

export function answerCometaryAlignment(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const round = Number(ids[0]);
  if (!Number.isInteger(round) || round < 1 || round > LAST_ROUND) return;
  const p = ctx.s.players[frame.player];
  p.ext = {
    ...p.ext,
    [SERAPHON_PACK_ID]: { ...p.ext?.[SERAPHON_PACK_ID], cometaryRound: round },
  };
  ctx.events.push({
    t: 'note',
    text: `Cometary Alignment: fury levels go to 7 at the start of battle round ${round}.`,
  });
  // Battle round 1 has already started: its levels change now.
  if (round === ctx.s.round) {
    for (const q of [0, 1] as const) ctx.s.players[q].furyLevel = 7;
  }
}

registerAbility({
  id: COMETARY_ALIGNMENT_ID,
  name: 'Cometary Alignment',
  kind: 'activated',
  bsdata: true,
});

// ─── Slann Starmaster (Scourge of Aqshy): Arcane Aureole ──────────────────────

export const ARCANE_AUREOLE_ID = '7322-d7fb-285d-0535';
/** Arcane Aureole: +X Damage for the Manifestation's melee weapons this turn. */
export const AUREOLE_EFFECT_ID = '7322-d7fb-285d-0535:damage';
const AUREOLE_DICE_KEY = 'arcaneAureoleDice';
const AUREOLE_RANGE = 18;
const AUREOLE_MAX_DICE = 3;

function aureoleTargets(scenario: Scenario, state: GameState, slann: UnitState): UnitState[] {
  return unitsOf(state, slann.owner).filter(
    (u) =>
      u.status === 'battlefield' &&
      profileOf(scenario, u).isManifestation &&
      unitWhollyWithin(scenario, slann, u, AUREOLE_RANGE),
  );
}

/** Arcane Aureole, Once Per Turn (Army), your combat phase: offered with the start-of-combat abilities. */
export function arcaneAureoleOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    state.active !== unit.owner ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].rageDice ?? 0) < 1 ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(ARCANE_AUREOLE_ID) ||
    !hasAbility(scenario, unit, ARCANE_AUREOLE_ID)
  ) {
    return [];
  }
  const targets = aureoleTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          ability: 'pack',
          abilityId: ARCANE_AUREOLE_ID,
          name: 'Arcane Aureole',
          unit: unit.id,
          cost: 0,
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useArcaneAureole(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const option = arcaneAureoleOptions(ctx.scenario, ctx.s, unit)[0];
  if (!option) illegal('Arcane Aureole cannot be used now.');
  const target = ctx.s.units[targetId ?? option.targets?.[0] ?? ''];
  if (!target || !(option.targets ?? []).includes(target.id)) {
    illegal('Arcane Aureole: pick a friendly Manifestation wholly within 18".');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), ARCANE_AUREOLE_ID];
  const most = Math.min(AUREOLE_MAX_DICE, p.rageDice ?? 0);
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    player: unit.owner,
    key: AUREOLE_DICE_KEY,
    title: 'Arcane Aureole',
    prompt: `Spend up to ${most} rage dice: ${target.name}'s melee weapons get +1 Damage for each, for the rest of the turn.`,
    options: Array.from({ length: most }, (_, i) => ({
      id: String(i + 1),
      label: `${i + 1} rage dice`,
    })),
    min: 1,
    max: 1,
    defaults: [String(most)],
    data: { unit: unit.id, target: target.id },
  });
}

/**
 * Arcane Aureole (I649): the rage dice are spent; if the opponent's fury level is lower, it rises
 * by 1 (to 7 at most); the Manifestation's melee weapons get +X Damage for the rest of the turn.
 */
export function answerArcaneAureole(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { s } = ctx;
  const unit = s.units[String(frame.data?.unit ?? '')];
  const target = s.units[String(frame.data?.target ?? '')];
  const me = s.players[frame.player];
  const n = Math.min(Number(ids[0] ?? 0), AUREOLE_MAX_DICE, me.rageDice ?? 0);
  if (!unit || !target || !Number.isInteger(n) || n < 1) return;
  me.rageDice = (me.rageDice ?? 0) - n;
  const them = s.players[opponent(frame.player)];
  if ((them.furyLevel ?? 0) < (me.furyLevel ?? 0)) {
    them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
  }
  (s.effects ??= []).push({
    id: AUREOLE_EFFECT_ID,
    name: 'Arcane Aureole',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: frame.player,
    expires: 'turn',
    data: { x: n },
  });
  ctx.events.push({
    t: 'note',
    text: `Arcane Aureole: ${n} rage dice spent; +${n} Damage for ${target.name}'s melee weapons this turn.`,
  });
}

registerAbility({ id: ARCANE_AUREOLE_ID, name: 'Arcane Aureole', kind: 'activated', bsdata: true });
registerAbility({
  id: AUREOLE_EFFECT_ID,
  name: 'Arcane Aureole',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee'
      ? {
          ...weapon,
          damage: { ...weapon.damage, plus: weapon.damage.plus + Number(eff.data?.x ?? 0) },
        }
      : weapon,
});

// ─── Saurus Scar-Veteran on Aggradon (Scourge of Aqshy) ───────────────────────

export const THE_HUNT_BEGINS_ID = '77b9-e70d-a6b1-f446';
export const SAURIAN_AMBUSH_ID = 'e1ca-8b7b-1cb1-a517';
const HUNT_PARTNER_KEY = 'theHuntBegins';
const SAURIAN_EDGE = 7;
const SAURIAN_ENEMY_GAP = 9;

/** All of `player`'s units, in reserve too. */
const armyUnits = (state: GameState, player: PlayerId): UnitState[] =>
  state.unitOrder.map((id) => state.units[id]!).filter((u) => u.owner === player);

/** Whether `unit` is in reserve stalking the prey. */
export function stalkingThePrey(unit: UnitState): boolean {
  return unit.status === 'reserve' && unit.ext?.[SERAPHON_PACK_ID]?.stalking === true;
}

function markStalking(unit: UnitState, on: boolean): void {
  const rest: Record<string, PackJson> = { ...unit.ext?.[SERAPHON_PACK_ID] };
  if (on) rest.stalking = true;
  else delete rest.stalking;
  unit.ext = { ...unit.ext, [SERAPHON_PACK_ID]: rest };
}

/** Undeployed friendly Seraphon Cavalry units that can stalk the prey with the Scar-Veteran. */
function huntPartners(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return undeployed(state, unit).filter(
    (u) => hasKeyword(scenario, u, 'SERAPHON') && hasKeyword(scenario, u, 'CAVALRY'),
  );
}

registerAbility({
  id: THE_HUNT_BEGINS_ID,
  name: 'The Hunt Begins',
  kind: 'activated',
  bsdata: true,
});
/**
 * The Hunt Begins (Once Per Battle (Army), Deployment Phase): in place of being deployed, the
 * Scar-Veteran goes into reserve stalking the prey, and up to 1 undeployed friendly Seraphon
 * Cavalry unit can go with it (I850).
 */
registerReserveDeploy(THE_HUNT_BEGINS_ID, {
  label: 'The Hunt Begins: set up in reserve stalking the prey',
  note: '{unit} is set up in reserve stalking the prey (The Hunt Begins).',
  after: (ctx, unit) => {
    markStalking(unit, true);
    const partners = huntPartners(ctx.scenario, ctx.s, unit);
    if (partners.length === 0) return;
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player: unit.owner,
      key: HUNT_PARTNER_KEY,
      title: 'The Hunt Begins',
      prompt: `Pick up to 1 friendly Seraphon Cavalry unit that has not been deployed to stalk the prey with ${unit.name}.`,
      options: partners.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [],
      data: { unit: unit.id },
    });
  },
});

export function answerTheHuntBegins(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const hero = s.units[String(frame.data?.unit ?? '')];
  const pick = s.units[ids[0] ?? ''];
  if (hero && pick) {
    if (!huntPartners(scenario, s, hero).some((u) => u.id === pick.id)) {
      illegal('The Hunt Begins: pick an undeployed friendly Seraphon Cavalry unit.');
    }
    pick.inAmbush = true;
    markStalking(pick, true);
    s.stack = s.stack.filter(
      (f) => !(f.t === 'place' && f.reason === 'deploy' && f.unit === pick.id),
    );
    noteDeployed(scenario, s, pick);
    ctx.events.push({ t: 'note', text: `${pick.name} stalks the prey too (The Hunt Begins).` });
  }
  const more = s.stack.some(
    (f) => f.t === 'place' && f.reason === 'deploy' && s.units[f.unit]?.owner === frame.player,
  );
  if (!more && s.deploymentFinishedFirst == null) s.deploymentFinishedFirst = frame.player;
  if (s.stack.length === 0) startRound(ctx);
}

/** Saurian Ambush, your movement phase: the Scar-Veteran, on the battlefield or in reserve. */
export function saurianAmbushOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'movement' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status === 'destroyed' ||
    (unit.abilitiesUsed ?? []).includes(SAURIAN_AMBUSH_ID) ||
    !hasAbility(scenario, unit, SAURIAN_AMBUSH_ID) ||
    !armyUnits(state, unit.owner).some(stalkingThePrey)
  ) {
    return [];
  }
  return [
    {
      t: 'ability',
      abilityId: SAURIAN_AMBUSH_ID,
      name: 'Saurian Ambush',
      kind: 'activated',
      targets: [],
    },
  ];
}

/**
 * Saurian Ambush (I851): each friendly unit stalking the prey is set up wholly within 7" of a
 * battlefield edge and more than 9" from all enemy units.
 */
export function useSaurianAmbush(ctx: Ctx, unit: UnitState): void {
  const { scenario, s } = ctx;
  if (
    saurianAmbushOptions(scenario, s, unit, { kind: 'main', player: unit.owner, phase: 'movement' })
      .length === 0
  ) {
    illegal('Saurian Ambush cannot be used now.');
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), SAURIAN_AMBUSH_ID];
  pushSaurianFrames(ctx, armyUnits(s, unit.owner).filter(stalkingThePrey));
}

const SAURIAN_KEY = 'saurianAmbush';

/**
 * A Scar-Veteran in reserve has no unit options, so Saurian Ambush is also asked at the start of
 * the player's movement phase while a unit stalks the prey (I851).
 */
export function askSaurianAmbush(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'movement' || s.active !== player) return;
  if (!armyUnits(s, player).some(stalkingThePrey)) return;
  const hero = armyUnits(s, player).find(
    (u) =>
      u.status !== 'destroyed' &&
      hasAbility(scenario, u, SAURIAN_AMBUSH_ID) &&
      !(u.abilitiesUsed ?? []).includes(SAURIAN_AMBUSH_ID),
  );
  if (!hero) return;
  const names = armyUnits(s, player)
    .filter(stalkingThePrey)
    .map((u) => u.name)
    .join(' and ');
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    player,
    key: SAURIAN_KEY,
    title: 'Saurian Ambush',
    prompt: `Set up ${names} now, wholly within 7" of a battlefield edge and more than 9" from all enemy units?`,
    options: [{ id: 'yes', label: 'Set them up' }],
    min: 0,
    max: 1,
    defaults: [],
    data: { unit: hero.id },
  });
}

export function answerSaurianAmbush(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const hero = ctx.s.units[String(frame.data?.unit ?? '')];
  if (!hero || ids[0] !== 'yes') return;
  hero.abilitiesUsed = [...(hero.abilitiesUsed ?? []), SAURIAN_AMBUSH_ID];
  const targets = armyUnits(ctx.s, hero.owner).filter(stalkingThePrey);
  pushSaurianFrames(ctx, targets);
}

function pushSaurianFrames(ctx: Ctx, targets: UnitState[]): void {
  ctx.events.push({
    t: 'note',
    text: `Saurian Ambush: ${targets.map((u) => u.name).join(' and ')} strike from ambush.`,
  });
  for (let i = targets.length - 1; i >= 0; i--) {
    const t = targets[i]!;
    markStalking(t, false);
    ctx.s.stack.push({
      t: 'place',
      unit: t.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: SAURIAN_ENEMY_GAP,
      relocate: { kind: 'edge', reach: SAURIAN_EDGE },
    });
  }
}

registerAbility({ id: SAURIAN_AMBUSH_ID, name: 'Saurian Ambush', kind: 'activated', bsdata: true });

// ─── Saurus Scar-Veteran on Aggradon (Scourge of Aqshy): Reptilian Instincts ──

export const REPTILIAN_INSTINCTS_ID = 'c670-c497-9b7f-c7ef';
const REPTILIAN_KEY = 'reptilianInstincts';
const REPTILIAN_RAGE_KEY = 'reptilianRage';
const REPTILIAN_REACH = 18;
const REPTILIAN_ENEMY_GAP = 9;
const REPTILIAN_MAX_DICE = 3;

/** Where Reptilian Instincts stands for `player`. */
interface ReptilianState {
  hero: string;
  shooter: string;
  stage: 'shooting' | 'placing';
  targets?: string[];
}

function reptilianOf(state: GameState, player: PlayerId): ReptilianState | undefined {
  const v = state.players[player].ext?.[SERAPHON_PACK_ID]?.reptilian;
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as unknown as ReptilianState)
    : undefined;
}

function setReptilian(state: GameState, player: PlayerId, next: ReptilianState | undefined): void {
  const p = state.players[player];
  const rest: Record<string, PackJson> = { ...p.ext?.[SERAPHON_PACK_ID] };
  if (next) rest.reptilian = { ...next } as unknown as PackJson;
  else delete rest.reptilian;
  p.ext = { ...p.ext, [SERAPHON_PACK_ID]: rest };
}

registerAbility({
  id: REPTILIAN_INSTINCTS_ID,
  name: 'Reptilian Instincts',
  kind: 'activated',
  bsdata: true,
  // A reaction to an enemy Shoot ability, usable in reserve: remembered, and asked once that Shoot
  // ability has been resolved (I852).
  onEnemyShootDeclared: (ctx, holder, shooter) => {
    const { scenario, s } = ctx;
    if (
      !hasAbility(scenario, holder, REPTILIAN_INSTINCTS_ID) ||
      (holder.abilitiesUsed ?? []).includes(REPTILIAN_INSTINCTS_ID) ||
      reptilianOf(s, holder.owner) ||
      !armyUnits(s, holder.owner).some(stalkingThePrey)
    ) {
      return;
    }
    setReptilian(s, holder.owner, { hero: holder.id, shooter: shooter.id, stage: 'shooting' });
  },
});

/** Followed after each action: the question once the Shoot ability is over, then the rage dice. */
export function watchReptilianInstincts(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const st = reptilianOf(s, player);
  if (!st) return;
  const shooter = s.units[st.shooter];
  if (st.stage === 'shooting') {
    if (aboutUnit(s, st.shooter)) return;
    const stalking = armyUnits(s, player).filter(stalkingThePrey);
    if (!shooter || shooter.status !== 'battlefield' || stalking.length === 0) {
      setReptilian(s, player, undefined);
      return;
    }
    // Asked once: a pass ends it.
    setReptilian(s, player, { ...st, stage: 'placing', targets: [] });
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      player,
      key: REPTILIAN_KEY,
      title: 'Reptilian Instincts',
      prompt: `${shooter.name} has shot. Set up ${stalking.map((u) => u.name).join(' and ')} now, wholly within 18" of it and more than 9" from all enemy units?`,
      options: [{ id: 'yes', label: 'Set them up' }],
      min: 0,
      max: 1,
      defaults: [],
      data: { unit: st.hero },
    });
    return;
  }
  const targets = st.targets ?? [];
  if (targets.length === 0 || targets.some((id) => aboutUnit(s, id))) return;
  setReptilian(s, player, undefined);
  const rage = s.players[player].rageDice ?? 0;
  const placed = targets.filter((id) => s.units[id]?.status === 'battlefield');
  if (rage < 1 || placed.length === 0 || !shooter || shooter.status !== 'battlefield') return;
  const most = Math.min(REPTILIAN_MAX_DICE, rage);
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    player,
    key: REPTILIAN_RAGE_KEY,
    title: 'Reptilian Instincts',
    prompt: `Spend up to ${most} rage dice: each unit just set up can move that many inches, ending no further from ${shooter.name}.`,
    options: Array.from({ length: most }, (_, i) => ({
      id: String(i + 1),
      label: `${i + 1} rage dice`,
    })),
    min: 0,
    max: 1,
    defaults: [],
    data: { shooter: shooter.id, targets: placed.join(',') },
  });
}

export function answerReptilianInstincts(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { s } = ctx;
  const st = reptilianOf(s, frame.player);
  const hero = s.units[String(frame.data?.unit ?? '')];
  if (!st || !hero || ids[0] !== 'yes') {
    setReptilian(s, frame.player, undefined);
    return;
  }
  hero.abilitiesUsed = [...(hero.abilitiesUsed ?? []), REPTILIAN_INSTINCTS_ID];
  const targets = armyUnits(s, frame.player).filter(stalkingThePrey);
  setReptilian(s, frame.player, { ...st, targets: targets.map((u) => u.id) });
  ctx.events.push({
    t: 'note',
    text: `Reptilian Instincts: ${targets.map((u) => u.name).join(' and ')} strike back.`,
  });
  for (let i = targets.length - 1; i >= 0; i--) {
    const t = targets[i]!;
    markStalking(t, false);
    s.stack.push({
      t: 'place',
      unit: t.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: REPTILIAN_ENEMY_GAP,
      relocate: { kind: 'emerge', target: st.shooter, reach: REPTILIAN_REACH },
    });
  }
}

export function answerReptilianRage(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { scenario, s } = ctx;
  const me = s.players[frame.player];
  const n = Math.min(Number(ids[0] ?? 0), REPTILIAN_MAX_DICE, me.rageDice ?? 0);
  const shooter = s.units[String(frame.data?.shooter ?? '')];
  if (!Number.isInteger(n) || n < 1 || !shooter) return;
  me.rageDice = (me.rageDice ?? 0) - n;
  const them = s.players[opponent(frame.player)];
  if ((them.furyLevel ?? 0) < (me.furyLevel ?? 0)) {
    them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
  }
  const targets = String(frame.data?.targets ?? '')
    .split(',')
    .map((id) => s.units[id])
    .filter((u): u is UnitState => u !== undefined && u.status === 'battlefield');
  for (let i = targets.length - 1; i >= 0; i--) {
    const t = targets[i]!;
    s.stack.push({
      t: 'place',
      unit: t.id,
      reason: 'normal',
      allowance: n,
      dice: [],
      extraMove: true,
      noFurtherFrom: { unit: shooter.id, gap: unitDistance(scenario, t, shooter) },
    });
  }
}

// ─── Heroic trait: Arcane Receptivity ─────────────────────────────────────────

export const ARCANE_RECEPTIVITY_ID = '5e50-d938-39d2-19a6';
const RECEPTIVITY_EFFECT_ID = '5e50-d938-39d2-19a6:focus';
const RECEPTIVITY_RANGE = 18;

/** Whether `unit` may measure its magic from the Arcane Receptivity hero of `effect` (I853). */
function receptive(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  effect: ActiveEffect,
): boolean {
  const hero = state.units[effect.sourceUnit];
  return (
    !!hero &&
    hero.status === 'battlefield' &&
    unit.id !== hero.id &&
    hasKeyword(scenario, unit, 'SERAPHON') &&
    unitWhollyWithin(scenario, hero, unit, RECEPTIVITY_RANGE)
  );
}

registerAbility({
  id: ARCANE_RECEPTIVITY_ID,
  name: 'Arcane Receptivity',
  kind: 'passive',
  bsdata: true,
});

/**
 * Laid on the hero for the battle: friendly Seraphon units wholly within 18" may measure their
 * spells, unbinds and banishes from it, and the opponent may measure to it to unbind (I853).
 */
registerAbility({
  id: RECEPTIVITY_EFFECT_ID,
  name: 'Arcane Receptivity',
  kind: 'passive',
  effectSpellFocus: (scenario, state, caster, effect) => receptive(scenario, state, caster, effect),
  effectSpellFocusLasts: true,
  effectUnbindFocus: (scenario, state, unit, effect) => receptive(scenario, state, unit, effect),
});

// ─── Artefact: Crest of Chotec ────────────────────────────────────────────────

export const CREST_OF_CHOTEC_ID = '9326-d3d7-11ca-be2c';
const CREST_RANGE = 6;
const CREST_PER_ASTERISM = 2;

/** How far from the bearer the Crest's point may be: 6", +2" per asterism witnessed (I855). */
export function crestRange(scenario: Scenario, state: GameState, bearer: UnitState): number {
  return CREST_RANGE + CREST_PER_ASTERISM * asterismCount(scenario, state, bearer.owner);
}

/**
 * Crest of Chotec, the bearer's shooting phase: a point on the battlefield within its range
 * (`UnitOption.pointRange`). Once per turn, like any ability without a printed limit (I104).
 */
export function crestOfChotecOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'shooting' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (unit.abilitiesUsed ?? []).includes(CREST_OF_CHOTEC_ID) ||
    !hasAbility(scenario, unit, CREST_OF_CHOTEC_ID)
  ) {
    return [];
  }
  return [
    {
      t: 'ability',
      abilityId: CREST_OF_CHOTEC_ID,
      name: 'Crest of Chotec',
      kind: 'activated',
      targets: [],
      pointRange: crestRange(scenario, state, unit),
    },
  ];
}

/**
 * The units the Crest's line crosses: the line runs from `point` to the closest part of the
 * bearer's base, and each other unit (friendly or enemy) with a model base it touches is crossed.
 */
export function crestLineUnits(
  scenario: Scenario,
  state: GameState,
  bearer: UnitState,
  point: { x: number; y: number },
): UnitState[] {
  const p = pointFootprint(point.x, point.y);
  let best: { gap: number; at: readonly [number, number] } | null = null;
  for (const fp of unitFootprints(scenario, bearer)) {
    const c = footprintClosestPoints(p, fp);
    if (!best || c.gap < best.gap) best = { gap: c.gap, at: c.b };
  }
  if (!best) return [];
  const a: readonly [number, number] = [point.x, point.y];
  const b = best.at;
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.id !== bearer.id &&
        u.status === 'battlefield' &&
        unitFootprints(scenario, u).some((fp) => segmentCrossesPolygon(a, b, footprintPolygon(fp))),
    );
}

export function useCrestOfChotec(
  ctx: Ctx,
  unit: UnitState,
  point: { x: number; y: number } | undefined,
): void {
  const { scenario, s } = ctx;
  const options = crestOfChotecOptions(scenario, s, unit, {
    kind: 'main',
    player: unit.owner,
    phase: 'shooting',
  });
  if (options.length === 0) illegal('Crest of Chotec cannot be used now.');
  const range = crestRange(scenario, s, unit);
  if (!point || !pointInReach(scenario, unit, point.x, point.y, range)) {
    illegal(`Crest of Chotec: pick a point on the battlefield within ${range}" of ${unit.name}.`);
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), CREST_OF_CHOTEC_ID];
  const crossed = crestLineUnits(scenario, s, unit, point);
  ctx.events.push({
    t: 'note',
    text:
      crossed.length === 0
        ? `Crest of Chotec: ${unit.name}'s line crosses no unit.`
        : `Crest of Chotec: ${unit.name}'s line crosses ${crossed.map((u) => u.name).join(', ')}.`,
  });
  for (const target of crossed) {
    const roll = rollD3(ctx, unit.owner, `Crest of Chotec: ${target.name}`);
    if (roll >= 2 && target.status === 'battlefield') {
      inflictMortalDamage(ctx, target, roll, 'Crest of Chotec');
    }
  }
}

registerAbility({
  id: CREST_OF_CHOTEC_ID,
  name: 'Crest of Chotec',
  kind: 'activated',
  bsdata: true,
});
