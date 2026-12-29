/**
 * Blades of Khorne battle traits and the Skull Altar (task BK4), from
 * data/factions/blades-of-khorne.json:
 *
 * - Blood for the Blood God (394d-bccb-ffa4-118c), Passive: 1 blood tithe point each time a unit
 *   (friendly or enemy) is destroyed. The pool is pack state (`KhorneState.tithe`).
 * - Skulls for the Skull Throne (3c67-66e4-25ed-6b12), Once Per Turn (Army), Start of Any Turn:
 *   spend points to unlock a Blood Tithe ability for the rest of the battle. The costs come from
 *   the BSData catalogue: `BLOOD_TITHE_COSTS` (I401).
 * - Blood-drenched (eb7f-4967-8702-afca), Reaction to Skulls for the Skull Throne: a friendly unit
 *   gets Wild-eyed Brutality, Blood Haze, Weapons of Murder and Bloodlords Supreme (I403).
 * - The Blood Tithe abilities: Murderlust (6d28-b92b-4fb1-bb0e), Divine Scorn
 *   (4ad6-054b-9e41-1df8), Punish the Pacifist (9fd3-0eec-9806-d3c8), Murder the Mystic
 *   (8385-c7fa-9ff7-7b88), Glorious Combat or Naught (2b69-3316-d2c2-1441), Revel in Battle
 *   (83d6-6dad-ffeb-c430), Slaughter Triumphant (47d5-9e49-402b-b936) and Cleave Wide the Grin of
 *   Khorne (4ec0-1c53-d054-99f3).
 * - The Skull Altar: Words of Hate (99dd-dc65-dad4-130b), Ascend the Altar (514d-d4ea-c659-2b24),
 *   Hatred of Sorcery (ee81-bb7a-1748-2d4d) and Descend the Altar (e80d-c78e-1c20-8f9d). The
 *   Invoker stays where it stands, within 3" of the altar (I409, I410).
 *
 * BK5 adds the battle formations (Obliterating Charge, Butchers of Nations, Eager Killers,
 * Tireless Conquerors), the heroic traits, artefacts of power and Brazen Mutations (I412 to I417).
 *
 * BK6 adds the Bloodbound heroes' warscroll abilities: the Mighty Lord, the Lord on Juggernaut,
 * the Slaughterpriest, Bloodsecrator, Bloodstoker, Skullgrinder, Deathbringer and Realmgore
 * Ritualist (I418 to I422).
 *
 * BK6b adds the Bloodbound units' warscroll abilities: Bloodreavers, Blood Warriors, Skullreapers,
 * Wrathmongers, the Khorgorath and Mighty Skullcrushers (I423 to I426).
 *
 * BK6c adds the daemon heroes, the daemon units and the Skull Cannon: the Bloodmaster, the
 * Skullmaster, the Herald on Blood Throne, Bloodletters (both warscrolls), Bloodcrushers, Flesh
 * Hounds and the Skull Cannon (I427 to I436).
 *
 * BK6d adds the Bloodthirsters: the Wrath of Khorne Bloodthirster, the Bloodthirsters of
 * Unfettered Fury and Insensate Rage, and Skarbrand (I437 to I446).
 *
 * BK6e adds the named heroes: Karanak, Skulltaker, Valkia the Bloody, Skarr Bloodwrath, Khorgos
 * Khul, Khul Ascended and Scyla Anfingrimm (I447 to I457).
 *
 * BK6f adds the named warbands: Garrek's Reavers, Magore's Fiends, Kamandora's Blades, the
 * Gorechosen of Dromm and the Claws of Karanak (I458 to I462).
 *
 * BK7 adds the prayer lores Proclamations of Murder and Blood Blessings of Khorne (I463 to
 * I467).
 *
 * BK7b adds the manifestation lore Judgements of Khorne, chanted as prayers by Priests: the
 * Bleeding Icon, Hexgorger Skulls and the Wrath-axe (I468 to I470).
 *
 * The faction is a core `EngineExtension` (pack id `blades-of-khorne`). Readings are I401 to
 * I411 in docs/RULES-DECISIONS.md. The app has no place that shows a faction's own resource, so
 * the blood tithe pool is shown in the Skulls for the Skull Throne question and in the log (I411).
 */
import {
  abilitiesOf,
  addEffect,
  controlOf,
  critOnOf,
  effectiveWard,
  effectsOnUnit,
  healingPrevented,
  isRampageAbility,
  pileInPrevented,
  registerAbility,
  ritualPointsBarred,
  saveCannotFail,
  treatedAsCaster,
  unitGrants,
  wardRollModifier,
} from '../../engine/abilities/effects.js';
import type { UnitGrants } from '../../engine/abilities/types.js';
import { registerReserveDeploy } from '../../engine/reserve.js';
import {
  findSummonPlacement,
  isManifestationInPlayOrBanished,
  priestLevelOf,
  remainingPowerLevel,
  setUpManifestation,
} from '../../engine/abilities/magic.js';
import { hasManifestationAbility, WILD_FORM_ID } from '../../engine/abilities/manifestations.js';
import { rollAttackCount, rollAttackSequence, rollWard } from '../../engine/attack.js';
import {
  expectedWeaponDamage,
  usedWeapon,
  weaponMods,
  weaponTargets,
} from '../../engine/combat.js';
import { chargeReaches } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal, roll2D6, rollD3, rollD6 } from '../../engine/ctx.js';
import {
  allocateDamage,
  destroyUnit,
  healUnit,
  inflictMortalDamage,
  modelRoom,
  returnPosition,
  slayOneModel,
} from '../../engine/damage.js';
import { rawEligibleFighters } from '../../engine/eligibility.js';
import { pileInDistance } from '../../engine/movement.js';
import { BEAST_ID } from './ogorMawtribes.js';
import { battleDamaged } from '../../engine/abilities/sylvaneth.js';
import {
  pushPackChoice,
  registerExtension,
  registerNpcHook,
  type EngineExtension,
  type NpcHook,
} from '../../engine/extensions.js';
import {
  aliveCount,
  COMBAT_RANGE,
  currentPlacement,
  DIST_EPS,
  enemiesInCombat,
  facingTowards,
  footprintWhollyWithin,
  formPlacement,
  hasKeyword,
  inCombat,
  isFactionTerrainUnit,
  modelFootprint,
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
import { terrainFeatures } from '../../engine/overgrowth.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { OBJECTIVE_MARKER_RADIUS } from '../../engine/wyldwood.js';
import { footprintDistanceToPolygon, footprintGap, type Footprint } from '../../geom/index.js';
import type { Modifier } from '../core/modifiers.js';
import { activeObjectives, contestedObjective, footprintToPoint } from '../core/objectives.js';
import type {
  Action,
  ActiveEffect,
  Decision,
  Engine,
  Frame,
  GameEvent,
  GameState,
  PlayerId,
  PlayerState,
  ReactionOption,
  Placement,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import type { Weapon } from '../../data/profile.js';

export const KHORNE_PACK_ID = 'blades-of-khorne';
export const KHORNE_FACTION = 'blades-of-khorne';
export const BLOOD_DRENCHED_ID = 'eb7f-4967-8702-afca';
export const BLOOD_FOR_THE_BLOOD_GOD_ID = '394d-bccb-ffa4-118c';
export const SKULLS_FOR_THE_SKULL_THRONE_ID = '3c67-66e4-25ed-6b12';
export const MURDERLUST_ID = '6d28-b92b-4fb1-bb0e';
export const DIVINE_SCORN_ID = '4ad6-054b-9e41-1df8';
export const PUNISH_THE_PACIFIST_ID = '9fd3-0eec-9806-d3c8';
export const MURDER_THE_MYSTIC_ID = '8385-c7fa-9ff7-7b88';
export const GLORIOUS_COMBAT_ID = '2b69-3316-d2c2-1441';
export const REVEL_IN_BATTLE_ID = '83d6-6dad-ffeb-c430';
export const SLAUGHTER_TRIUMPHANT_ID = '47d5-9e49-402b-b936';
export const CLEAVE_WIDE_ID = '4ec0-1c53-d054-99f3';
export const WORDS_OF_HATE_ID = '99dd-dc65-dad4-130b';
export const ASCEND_THE_ALTAR_ID = '514d-d4ea-c659-2b24';
export const HATRED_OF_SORCERY_ID = 'ee81-bb7a-1748-2d4d';
export const DESCEND_THE_ALTAR_ID = 'e80d-c78e-1c20-8f9d';

/**
 * The blood tithe points each Blood Tithe ability costs to unlock, from the "Blood Tithe Points"
 * characteristic of each ability's profile in the BSData catalogue at the data pin. The curated data
 * drops that characteristic, so the costs are kept here, keyed by id (I401).
 */
export const BLOOD_TITHE_COSTS: Readonly<Record<string, number>> = {
  [MURDERLUST_ID]: 0,
  [DIVINE_SCORN_ID]: 1,
  [PUNISH_THE_PACIFIST_ID]: 1,
  [MURDER_THE_MYSTIC_ID]: 2,
  [GLORIOUS_COMBAT_ID]: 2,
  [REVEL_IN_BATTLE_ID]: 3,
  [SLAUGHTER_TRIUMPHANT_ID]: 4,
  [CLEAVE_WIDE_ID]: 4,
};

export const BLOOD_TITHE_NAMES: Readonly<Record<string, string>> = {
  [MURDERLUST_ID]: 'Murderlust',
  [DIVINE_SCORN_ID]: 'Divine Scorn',
  [PUNISH_THE_PACIFIST_ID]: 'Punish the Pacifist',
  [MURDER_THE_MYSTIC_ID]: 'Murder the Mystic',
  [GLORIOUS_COMBAT_ID]: 'Glorious Combat or Naught',
  [REVEL_IN_BATTLE_ID]: 'Revel in Battle',
  [SLAUGHTER_TRIUMPHANT_ID]: 'Slaughter Triumphant',
  [CLEAVE_WIDE_ID]: 'Cleave Wide the Grin of Khorne',
};

const BLOOD_TITHE_TEXT: Readonly<Record<string, string>> = {
  [MURDERLUST_ID]: 'replace a charge dice, then D3 mortal damage on the charger',
  [DIVINE_SCORN_ID]: '-1 power level for up to 3 enemy Wizards or Priests',
  [PUNISH_THE_PACIFIST_ID]: '1 mortal damage on units not in combat',
  [MURDER_THE_MYSTIC_ID]: 'banish up to 4 enemy manifestations',
  [GLORIOUS_COMBAT_ID]: '-1 to hit for shooting at your units',
  [REVEL_IN_BATTLE_ID]: 'chargers have no weapon abilities against your units',
  [SLAUGHTER_TRIUMPHANT_ID]: '+1 Attacks for your units that charged',
  [CLEAVE_WIDE_ID]: '+1 to hit for your combat attacks',
};

const KHORNE = 'BLADES OF KHORNE';
const SKULL_ALTAR = 'Skull Altar';
const SCORN_RANGE = 6;
const SCORN_TARGETS = 3;
const SCORN_ROLL = 3;
const MYSTIC_TARGETS = 4;
const MYSTIC_REACH = 3;
const ALTAR_REACH = 3;
const DESCEND_REACH = 6;
const HATRED_RANGE = 18;
/** The NPC's Invoker comes down from this battle round on. */
const NPC_DESCEND_ROUND = 4;
/** Beckon the Hunt: how far beyond its Move an enemy can be for the NPC to use it (a charge is 12"). */
const NPC_BECKON_REACH = 12;
/** Stalk the Prey: the NPC sets Karanak up again when it is further than this from its quarry. */
const NPC_STALK_GAP = 12;

const SKULLS_KEY = 'khorneSkulls';
const DRENCHED_KEY = 'khorneDrenched';
const SCORN_KEY = 'khorneDivineScorn';
const LUST_KEY = 'khorneMurderlust';
const LUST_DIE_KEY = 'khorneMurderlustDie';
const HATRED_KEY = 'khorneHatred';

/** The army's pack state (plain JSON). */
export interface KhorneState {
  /** Blood tithe points not yet spent. */
  tithe?: number;
  /** Blood Tithe abilities unlocked, by id. */
  unlocked?: string[];
  /** Units that are Blood-drenched. */
  drenched?: string[];
  /** Enemy units whose power level Divine Scorn lowered, until the start of the next turn. */
  scorned?: string[];
  /** Murderlust: the charger that suffers D3 mortal damage once its charge is resolved. */
  lustPending?: string;
  /** The Skull Altar's Invoker, and the turn it was placed (`round:player`). */
  invoker?: string;
  invokerTurn?: string;
  /** The Invoker being set up again after the Skull Altar was destroyed. */
  leaving?: string;
  /** The enemy units each unit's combat attacks allocated damage to, this turn (`round:player`). */
  dealt?: { turn: string; by: Record<string, string[]> };
  /** Frenzied Taskmaster: the unit moving, the bearer and the roll. */
  frenzied?: { unit: string; bearer: string; roll: number };
  /** The Blood Must Flow: the Bloodmasters asked this turn (`round:player`). */
  flowAsked?: { turn: string; ids: string[] };
  /** The Blood Must Flow: the Bloodletters unit that fights once the Bloodmaster's fight ends. */
  flow?: { master: string; target: string };
  /** Offering of Blood: the power level added to each Herald this turn. */
  offering?: { unit: string; bonus: number }[];
  /** Ceaseless Violence: the Bloodletters unit making its move. */
  ceaseless?: string;
  /** Crushing Onslaught: Bloodcrushers passing through enemy models this phase, and the enemy units they had passed across before. */
  crushing?: { unit: string; before: string[] }[];
  /** Grind Their Bones, Seize Their Skulls: the Skull Cannon fighting, and whether it slew an enemy model. */
  grind?: { unit: string; slew: boolean };
  /** Outrageous Carnage: the critical hits of each Bloodthirster's fight not yet resolved. */
  carnage?: { unit: string; crits: number }[];
  /** Skarbrand's Rage: the Skarbrands that used a Fight ability last turn. */
  rageFought?: string[];
  /** Prey of the Blood God: each Karanak's quarry. */
  quarry?: Record<string, string>;
  /** Borne on Wings of Blood: the units soaring above the battlefield. */
  soaring?: string[];
  /** The Red Angel of Slaughter: the unit swooping down, until it has been set up. */
  redAngel?: string;
  /** Grisly Trophies (Garrek's Reavers): the units whose attacks slew enemy models this turn. */
  slew?: { turn: string; ids: string[] };
  /** Khornate Hound: the units whose Kannat token has been removed, and those asked this turn. */
  kannatGone?: string[];
  kannatAsked?: { turn: string; ids: string[] };
}

const stateOf = (s: GameState, player: PlayerId): KhorneState => {
  const p = s.players[player];
  p.ext ??= {};
  return (p.ext[KHORNE_PACK_ID] ??= {}) as KhorneState;
};

const readState = (s: GameState, player: PlayerId): KhorneState =>
  (s.players[player].ext?.[KHORNE_PACK_ID] ?? {}) as KhorneState;

/** The player's blood tithe points. */
export const bloodTithe = (state: GameState, player: PlayerId): number =>
  readState(state, player).tithe ?? 0;

/** True when `player` has unlocked the Blood Tithe ability `id`. */
export const unlocked = (state: GameState, player: PlayerId, id: string): boolean =>
  (readState(state, player).unlocked ?? []).includes(id);

const armyUsed = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(id);

function markArmyUsed(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
}

const turnKey = (s: GameState): string => `${s.round}:${s.active}`;

const note = (ctx: Ctx, text: string): void => {
  ctx.events.push({ t: 'note', text });
};

const isKhorne = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, KHORNE);

/** A unit of an army: not faction terrain and not a manifestation. */
const isArmyUnit = (scenario: Scenario, unit: UnitState): boolean =>
  !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

const isCompanion = (weapon: Weapon): boolean => weapon.abilities.some((a) => a.t === 'companion');
const isBloodHungry = (weapon: Weapon): boolean =>
  weapon.abilities.some((a) => a.t === 'bloodHungry');

/** Your own main decision in `phase`, with nothing else waiting. */
const ownMain = (state: GameState, unit: UnitState, decision: Decision, phase: string): boolean =>
  decision.kind === 'main' &&
  decision.phase === phase &&
  state.active === unit.owner &&
  state.stack.length === 0;

/**
 * The unit that uses the army's own activated abilities (Murder the Mystic, Punish the
 * Pacifist): the general, else the first Blades of Khorne unit on the battlefield (I406).
 */
export function armyUser(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  const units = unitsOf(state, player).filter(
    (u) => isArmyUnit(scenario, u) && isKhorne(scenario, u),
  );
  return (
    units.find((u) => scenario.armies[player].units[u.armyIndex]?.general === true) ?? units[0]
  );
}

/** The player's Skull Altar (on the battlefield or not), if the army has one. */
export function skullAltarOf(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .find(
      (u) =>
        u.owner === player &&
        profileOf(scenario, u).isFactionTerrain &&
        profileOf(scenario, u).name === SKULL_ALTAR,
    );
}

/** The Skull Altar's Invoker, while it has one. */
export function invokerOf(state: GameState, player: PlayerId): UnitState | undefined {
  const st = readState(state, player);
  if (!st.invoker || st.leaving) return undefined;
  const unit = state.units[st.invoker];
  return unit?.status === 'battlefield' ? unit : undefined;
}

// ─── Blood for the Blood God, Skulls for the Skull Throne ─────────────────────────

registerAbility({
  id: BLOOD_FOR_THE_BLOOD_GOD_ID,
  name: 'Blood for the Blood God',
  kind: 'passive',
  bsdata: true,
  // The hit modifiers of the passive Blood Tithe abilities, once unlocked.
  battleTraitModifiers: (sit, _scenario, state) => titheModifiers(sit, _scenario, state),
  battleTraitGrants: (unit, scenario, state) => khorneTraitGrants(unit, scenario, state),
});
registerAbility({
  id: SKULLS_FOR_THE_SKULL_THRONE_ID,
  name: 'Skulls for the Skull Throne',
  kind: 'activated',
  bsdata: true,
});

/**
 * Blood for the Blood God: 1 point for each unit destroyed among `events` (either side's; not a
 * manifestation or faction terrain, I402).
 */
function earnTithe(ctx: Ctx, player: PlayerId, from = 0): void {
  const seen = new Set<string>();
  for (let i = from; i < ctx.events.length; i++) {
    const ev = ctx.events[i]!;
    if (ev.t !== 'damage' || !ev.destroyed || seen.has(ev.unit)) continue;
    const unit = ctx.s.units[ev.unit];
    if (!unit || !isArmyUnit(ctx.scenario, unit)) continue;
    seen.add(ev.unit);
  }
  if (seen.size === 0) return;
  gainTithe(ctx, player, seen.size, 'Blood for the Blood God');
}

function gainTithe(ctx: Ctx, player: PlayerId, n: number, source: string): void {
  const st = stateOf(ctx.s, player);
  st.tithe = (st.tithe ?? 0) + n;
  note(ctx, `${source}: +${n} blood tithe (${st.tithe} in all).`);
}

/** The Blood Tithe abilities `player` can unlock now. */
export function affordableTithes(state: GameState, player: PlayerId): string[] {
  const points = bloodTithe(state, player);
  return Object.keys(BLOOD_TITHE_COSTS).filter(
    (id) => !unlocked(state, player, id) && BLOOD_TITHE_COSTS[id]! <= points,
  );
}

function askSkulls(ctx: Ctx, player: PlayerId): void {
  if (armyUsed(ctx.s, player, SKULLS_FOR_THE_SKULL_THRONE_ID)) return;
  const options = affordableTithes(ctx.s, player);
  if (options.length === 0) return;
  const pick = npcTithePick(ctx.scenario, ctx.s, player, options);
  pushPackChoice(ctx, {
    packId: KHORNE_PACK_ID,
    player,
    key: SKULLS_KEY,
    title: 'Skulls for the Skull Throne',
    prompt: `You have ${bloodTithe(ctx.s, player)} blood tithe points. Pick a Blood Tithe ability to unlock for the rest of the battle, or none to keep the points.`,
    options: options.map((id) => ({
      id,
      label: `${BLOOD_TITHE_NAMES[id]} (${BLOOD_TITHE_COSTS[id]}): ${BLOOD_TITHE_TEXT[id]}`,
    })),
    min: 0,
    max: 1,
    defaults: pick ? [pick] : [],
  });
}

/** Skulls for the Skull Throne: spends the points and unlocks the ability. */
export function unlockTithe(ctx: Ctx, player: PlayerId, id: string): void {
  if (armyUsed(ctx.s, player, SKULLS_FOR_THE_SKULL_THRONE_ID)) {
    illegal('Skulls for the Skull Throne has been used this turn.');
  }
  if (!affordableTithes(ctx.s, player).includes(id)) {
    illegal('That Blood Tithe ability cannot be unlocked now.');
  }
  markArmyUsed(ctx.s, player, SKULLS_FOR_THE_SKULL_THRONE_ID);
  const st = stateOf(ctx.s, player);
  st.tithe = (st.tithe ?? 0) - BLOOD_TITHE_COSTS[id]!;
  st.unlocked = [...(st.unlocked ?? []), id];
  note(
    ctx,
    `Skulls for the Skull Throne: ${BLOOD_TITHE_NAMES[id]} is unlocked (${st.tithe} blood tithe left).`,
  );
  // The passive weapon abilities work through an army-wide effect.
  if (id === SLAUGHTER_TRIUMPHANT_ID || id === REVEL_IN_BATTLE_ID) {
    addEffect(ctx.s, {
      id,
      name: BLOOD_TITHE_NAMES[id]!,
      sourceUnit: titheTarget(player),
      targetUnit: titheTarget(player),
      owner: player,
      expires: 'battle',
    });
  }
}

/** The pseudo unit id army-wide Blood Tithe effects point at. */
const titheTarget = (player: PlayerId): string => `${player}:blood-tithe`;

// ─── Blood-drenched ───────────────────────────────────────────────────────────────

/**
 * A weapon as Blood-drenched leaves it (Blood Haze, Weapons of Murder and Bloodlords Supreme); also
 * used by Skarbrand's Rage.
 */
function drenchedWeapon(scenario: Scenario, unit: UnitState, weapon: Weapon): Weapon {
  if (!isBloodHungry(weapon)) return weapon;
  let out = weapon;
  const monster = hasKeyword(scenario, unit, 'MONSTER');
  // Blood Haze: Bloodbound units' Blood-hungry weapons have Crit (Mortal).
  if (
    hasKeyword(scenario, unit, 'BLOODBOUND') &&
    !out.abilities.some((a) => a.t === 'critMortal')
  ) {
    out = {
      ...out,
      abilities: [...out.abilities, { t: 'critMortal' }],
      abilityText: [...out.abilityText, 'Crit (Mortal)'],
    };
  }
  // Weapons of Murder: +1 Rend for a non-Monster Daemon, Companion weapons included.
  if (!monster && hasKeyword(scenario, unit, 'DAEMON')) out = { ...out, rend: out.rend + 1 };
  // Bloodlords Supreme: +1 Damage for a Monster; not Companion weapons (I9, I403).
  if (monster && !isCompanion(out)) {
    out = { ...out, damage: { ...out.damage, plus: out.damage.plus + 1 } };
  }
  return out;
}

registerAbility({
  id: BLOOD_DRENCHED_ID,
  name: 'Blood-drenched',
  kind: 'activated',
  bsdata: true,
  // Wild-eyed Brutality: positive modifiers to the target's save rolls are ignored.
  // Uncontrollable Rage on 8+ ignores it (I466).
  effectGrants: (eff, unit, _sc, state) =>
    unit.id === eff.targetUnit && !calmed(state, unit) ? { ignorePositiveSaveModifiers: true } : {},
  effectWeaponFor: (eff, unit, weapon, scenario) =>
    unit.id === eff.targetUnit ? drenchedWeapon(scenario, unit, weapon) : weapon,
});

/** The units Blood-drenched may pick: friendly army units not drenched yet (I403). */
export function drenchTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  const done = readState(state, player).drenched ?? [];
  return unitsOf(state, player).filter(
    (u) => isArmyUnit(scenario, u) && isKhorne(scenario, u) && !done.includes(u.id),
  );
}

function askDrenched(ctx: Ctx, player: PlayerId): void {
  if (armyUsed(ctx.s, player, BLOOD_DRENCHED_ID)) return;
  const units = drenchTargets(ctx.scenario, ctx.s, player);
  if (units.length === 0) return;
  const pick = npcDrenchPick(ctx.scenario, units);
  pushPackChoice(ctx, {
    packId: KHORNE_PACK_ID,
    player,
    key: DRENCHED_KEY,
    title: 'Blood-drenched',
    prompt:
      'Pick a unit to be Blood-drenched for the rest of the battle: positive modifiers to its save rolls are ignored; Bloodbound: its Blood-hungry weapons have Crit (Mortal); non-Monster Daemon: +1 Rend; Monster: +1 Damage.',
    options: units.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: pick ? [pick.id] : [],
  });
}

export function drench(ctx: Ctx, player: PlayerId, unitId: string): void {
  const unit = drenchTargets(ctx.scenario, ctx.s, player).find((u) => u.id === unitId);
  if (!unit) illegal('Pick a friendly Blades of Khorne unit that is not Blood-drenched.');
  markArmyUsed(ctx.s, player, BLOOD_DRENCHED_ID);
  const st = stateOf(ctx.s, player);
  st.drenched = [...(st.drenched ?? []), unit.id];
  addEffect(ctx.s, {
    id: BLOOD_DRENCHED_ID,
    name: 'Blood-drenched',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: player,
    expires: 'battle',
  });
  note(ctx, `Blood-drenched: ${unit.name} is drenched in blood for the rest of the battle.`);
}

// ─── Murderlust ───────────────────────────────────────────────────────────────────

registerAbility({ id: MURDERLUST_ID, name: 'Murderlust', kind: 'activated', bsdata: true });

/** The charge move waiting for `unitId`, if its charge roll reached. */
function chargeFrame(s: GameState, unitId: string): Extract<Frame, { t: 'place' }> | undefined {
  for (let i = s.stack.length - 1; i >= 0; i--) {
    const f = s.stack[i]!;
    if (f.t === 'place' && f.unit === unitId && f.reason === 'charge') return f;
  }
  return undefined;
}

/** The charge roll of `unit` now: its place frame's allowance, else its dice and modifier. */
function chargeTotal(ctx: Ctx, unit: UnitState, dice: number[]): number {
  const frame = chargeFrame(ctx.s, unit.id);
  if (frame) return frame.allowance;
  const mod = unitGrants(ctx.scenario, ctx.s, unit).chargeRollModifier;
  return Math.max(0, dice.reduce((a, b) => a + b, 0) + mod);
}

/** After a charge roll of a friendly unit: Murderlust (I404). */
function askMurderlust(ctx: Ctx, player: PlayerId): void {
  if (!unlocked(ctx.s, player, MURDERLUST_ID) || armyUsed(ctx.s, player, MURDERLUST_ID)) return;
  let roll: Extract<(typeof ctx.events)[number], { t: 'chargeRoll' }> | undefined;
  for (const ev of ctx.events) if (ev.t === 'chargeRoll') roll = ev;
  if (!roll) return;
  const unit = ctx.s.units[roll.unit];
  if (!unit || unit.owner !== player || unit.status !== 'battlefield' || unit.charged) return;
  if (!isKhorne(ctx.scenario, unit)) return;
  const dice = roll.oneDie ? [roll.dice[0]] : [...roll.dice];
  const total = chargeTotal(ctx, unit, dice);
  const reached = chargeReaches(ctx.scenario, ctx.s, unit, total);
  // The NPC uses it on a failed charge a 6 would turn into a success.
  const worth = !reached && chargeReaches(ctx.scenario, ctx.s, unit, total - Math.min(...dice) + 6);
  pushPackChoice(ctx, {
    packId: KHORNE_PACK_ID,
    player,
    key: LUST_KEY,
    title: 'Murderlust',
    prompt: `${unit.name} rolled ${dice.join(' and ')} to charge (${total}${reached ? ', it reaches' : ', too short'}). Roll a dice that can replace one of them? If you replace one, ${unit.name} suffers D3 mortal damage once the charge is resolved.`,
    options: [
      { id: 'yes', label: 'Roll for Murderlust' },
      { id: 'no', label: 'No' },
    ],
    min: 1,
    max: 1,
    defaults: [worth ? 'yes' : 'no'],
    data: { unit: unit.id, dice },
  });
}

function rollMurderlust(ctx: Ctx, player: PlayerId, unitId: string, dice: number[]): void {
  const unit = ctx.s.units[unitId];
  if (!unit || unit.status !== 'battlefield' || armyUsed(ctx.s, player, MURDERLUST_ID)) return;
  markArmyUsed(ctx.s, player, MURDERLUST_ID);
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player, label: 'Murderlust', dice: [die] });
  const total = chargeTotal(ctx, unit, dice);
  const reached = chargeReaches(ctx.scenario, ctx.s, unit, total);
  const low = dice.indexOf(Math.min(...dice));
  const better = total - dice[low]! + die;
  const take = !reached && die > dice[low]! && chargeReaches(ctx.scenario, ctx.s, unit, better);
  pushPackChoice(ctx, {
    packId: KHORNE_PACK_ID,
    player,
    key: LUST_DIE_KEY,
    title: 'Murderlust',
    prompt: `Murderlust rolled ${die}. Replace one of ${unit.name}'s charge dice with it (then D3 mortal damage on ${unit.name} once the charge is resolved), or keep the roll?`,
    options: [
      { id: 'keep', label: `Keep the charge roll (${total})` },
      ...dice.map((d, i) => ({
        id: `d${i}`,
        label: `Replace the ${d} (charge roll ${total - d + die})`,
      })),
    ],
    min: 1,
    max: 1,
    defaults: [take ? `d${low}` : 'keep'],
    data: { unit: unit.id, dice, die },
  });
}

/** Murderlust: dice `index` of the charge roll becomes `die`; the charge is checked again. */
export function replaceChargeDie(
  ctx: Ctx,
  player: PlayerId,
  unitId: string,
  dice: number[],
  index: number,
  die: number,
): void {
  const unit = ctx.s.units[unitId];
  if (!unit || unit.status !== 'battlefield' || index < 0 || index >= dice.length) return;
  const frame = chargeFrame(ctx.s, unit.id);
  const before = chargeTotal(ctx, unit, dice);
  const total = Math.max(0, before - dice[index]! + die);
  const reaches = chargeReaches(ctx.scenario, ctx.s, unit, total);
  if (frame) {
    if (reaches) {
      frame.allowance = total;
      frame.dice = frame.dice.map((d, i) => (i === index ? die : d));
    } else {
      ctx.s.stack = ctx.s.stack.filter((f) => f !== frame);
    }
  } else if (reaches) {
    ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'charge',
      allowance: total,
      dice: dice.map((d, i) => (i === index ? die : d)),
    });
  }
  stateOf(ctx.s, player).lustPending = unit.id;
  note(
    ctx,
    `Murderlust: ${unit.name}'s charge dice of ${dice[index]} becomes ${die}; the charge roll is ${total}${reaches ? '' : ', too short to reach'}.`,
  );
}

/** Murderlust's D3 mortal damage, once the charge is resolved (the charge move is done). */
function settleMurderlust(ctx: Ctx, player: PlayerId): void {
  const st = readState(ctx.s, player);
  if (!st.lustPending) return;
  if (chargeFrame(ctx.s, st.lustPending)) return;
  if (ctx.s.stack.some((f) => f.t === 'packChoice' && f.key === LUST_DIE_KEY)) return;
  const unit = ctx.s.units[st.lustPending];
  delete stateOf(ctx.s, player).lustPending;
  if (!unit || unit.status !== 'battlefield') return;
  const roll = rollD3(ctx, player, `Murderlust on ${unit.name}`);
  inflictMortalDamage(ctx, unit, roll, 'Murderlust', { immediate: true });
}

// ─── Divine Scorn ─────────────────────────────────────────────────────────────────

registerAbility({ id: DIVINE_SCORN_ID, name: 'Divine Scorn', kind: 'activated', bsdata: true });

const isWizardOrPriest = (scenario: Scenario, unit: UnitState): boolean => {
  const p = profileOf(scenario, unit);
  return (
    (p.wizard ?? 0) > 0 ||
    priestLevelOf(scenario, unit) > 0 ||
    hasKeyword(scenario, unit, 'WIZARD') ||
    hasKeyword(scenario, unit, 'PRIEST')
  );
};

/** Divine Scorn's targets: enemy Wizards or Priests within 6" of a friendly Khorne unit. */
export function scornTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  const friends = unitsOf(state, player).filter((u) => isKhorne(scenario, u));
  return unitsOf(state, opponent(player)).filter(
    (e) =>
      !isFactionTerrainUnit(scenario, e) &&
      isWizardOrPriest(scenario, e) &&
      friends.some((f) => unitsWithin(scenario, f, e, SCORN_RANGE)),
  );
}

/** The start of each turn: Divine Scorn's penalty ends. */
function endScorn(ctx: Ctx, player: PlayerId): void {
  const st = readState(ctx.s, player);
  if (!st.scorned?.length) return;
  for (const id of st.scorned) {
    const u = ctx.s.units[id];
    if (!u) continue;
    const left = (u.powerLevelPenalty ?? 0) - 1;
    if (left > 0) u.powerLevelPenalty = left;
    else delete u.powerLevelPenalty;
  }
  stateOf(ctx.s, player).scorned = [];
}

function askScorn(ctx: Ctx, player: PlayerId): void {
  if (!unlocked(ctx.s, player, DIVINE_SCORN_ID) || armyUsed(ctx.s, player, DIVINE_SCORN_ID)) return;
  if (ctx.s.stack.some((f) => f.t === 'packChoice' && f.key === SCORN_KEY)) return;
  const targets = scornTargets(ctx.scenario, ctx.s, player);
  if (targets.length === 0) return;
  const best = [...targets]
    .sort((a, b) => remainingPowerLevel(ctx.scenario, b) - remainingPowerLevel(ctx.scenario, a))
    .slice(0, SCORN_TARGETS)
    .filter((u) => remainingPowerLevel(ctx.scenario, u) > 0);
  pushPackChoice(ctx, {
    packId: KHORNE_PACK_ID,
    player,
    key: SCORN_KEY,
    title: 'Divine Scorn',
    prompt:
      'Pick up to 3 enemy Wizards or Priests within 6" of your Blades of Khorne units: on a 3+ each has -1 power level until the start of the next turn.',
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: Math.min(SCORN_TARGETS, targets.length),
    units: true,
    defaults: best.map((u) => u.id),
  });
}

export function useScorn(ctx: Ctx, player: PlayerId, ids: string[]): void {
  if (ids.length === 0 || armyUsed(ctx.s, player, DIVINE_SCORN_ID)) return;
  if (ids.length > SCORN_TARGETS) illegal('Divine Scorn: pick up to 3 enemy Wizards or Priests.');
  // One that was offered can be gone by now: a Place of Power that backfired slew it.
  const legal = scornTargets(ctx.scenario, ctx.s, player).map((u) => u.id);
  const picked = ids.filter((id) => legal.includes(id));
  if (picked.length === 0) return;
  markArmyUsed(ctx.s, player, DIVINE_SCORN_ID);
  const st = stateOf(ctx.s, player);
  for (const id of picked) {
    const target = ctx.s.units[id]!;
    const die = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: `Divine Scorn on ${target.name}`, dice: [die] });
    if (die < SCORN_ROLL) continue;
    target.powerLevelPenalty = (target.powerLevelPenalty ?? 0) + 1;
    st.scorned = [...(st.scorned ?? []), target.id];
    note(ctx, `Divine Scorn: ${target.name} has -1 power level until the start of the next turn.`);
  }
}

// ─── Punish the Pacifist ──────────────────────────────────────────────────────────

registerAbility({
  id: PUNISH_THE_PACIFIST_ID,
  name: 'Punish the Pacifist',
  kind: 'activated',
  bsdata: true,
});

/** Punish the Pacifist's targets: units and enemy manifestations not in combat (I406). */
export function pacifists(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.status === 'battlefield' &&
        // Friendly manifestations and terrain are never targets; the enemy's are (I406, I833).
        (u.owner !== player || (!u.isManifestation && !isFactionTerrainUnit(scenario, u))) &&
        !inCombat(scenario, state, u),
    );
}

function punishOptions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active !== player || state.phase !== 'combat') return [];
  if (!unlocked(state, player, PUNISH_THE_PACIFIST_ID)) return [];
  if (armyUsed(state, player, PUNISH_THE_PACIFIST_ID)) return [];
  const user = armyUser(scenario, state, player);
  if (!user || pacifists(scenario, state, player).length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: PUNISH_THE_PACIFIST_ID,
      name: 'Punish the Pacifist',
      unit: user.id,
      cost: 0,
    },
  ];
}

export function usePunish(ctx: Ctx, player: PlayerId): void {
  if (punishOptions(ctx.scenario, ctx.s, player).length === 0) {
    illegal('Punish the Pacifist cannot be used now.');
  }
  markArmyUsed(ctx.s, player, PUNISH_THE_PACIFIST_ID);
  const targets = pacifists(ctx.scenario, ctx.s, player);
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player, label: 'Punish the Pacifist', dice: [die] });
  const hit = die <= 2 ? targets : targets.filter((u) => u.owner !== player);
  note(
    ctx,
    die <= 2
      ? 'Punish the Pacifist: 1 mortal damage on each unit not in combat.'
      : 'Punish the Pacifist: 1 mortal damage on each enemy unit not in combat.',
  );
  for (const u of hit) {
    if (u.status === 'battlefield') inflictMortalDamage(ctx, u, 1, 'Punish the Pacifist');
  }
}

// ─── Murder the Mystic, Hatred of Sorcery ─────────────────────────────────────────

registerAbility({
  id: MURDER_THE_MYSTIC_ID,
  name: 'Murder the Mystic',
  kind: 'activated',
  bsdata: true,
});

/** Enemy manifestations that can be banished. */
const banishable = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, opponent(player)).filter(
    (e) =>
      profileOf(scenario, e).isManifestation && !unitGrants(scenario, state, e).cannotBeBanished,
  );

/** A banishment roll of 2D6 (no bonuses) against `target`'s banishment value. */
function banishmentRoll(ctx: Ctx, user: UnitState, target: UnitState): boolean {
  const targetValue = profileOf(ctx.scenario, target).banishment ?? 7;
  const dice = roll2D6(ctx);
  const total = dice[0] + dice[1];
  const banished = total >= targetValue;
  ctx.events.push({
    t: 'banish',
    unit: user.id,
    target: target.id,
    dice,
    total,
    targetValue,
    banished,
  });
  return banished;
}

/** Banishes `target` (Wild Form: 6 damage points with no ward rolls instead, I209). */
function banish(ctx: Ctx, target: UnitState, source: string): boolean {
  if (hasManifestationAbility(ctx.scenario, target, WILD_FORM_ID)) {
    note(ctx, `${target.name} is not banished (Wild Form).`);
    allocateDamage(ctx, target, 6, 'Wild Form');
    return false;
  }
  destroyUnit(ctx, target, source);
  return true;
}

function mysticOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  const player = unit.owner;
  if (!ownMain(state, unit, decision, 'hero')) return [];
  if (!unlocked(state, player, MURDER_THE_MYSTIC_ID)) return [];
  if (armyUsed(state, player, MURDER_THE_MYSTIC_ID)) return [];
  if (armyUser(scenario, state, player)?.id !== unit.id) return [];
  const targets = banishable(scenario, state, player);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: MURDER_THE_MYSTIC_ID,
      name: 'Murder the Mystic',
      kind: 'activated',
      targets: targets.map((u) => u.id),
      maxTargets: MYSTIC_TARGETS,
    },
  ];
}

export function useMurderTheMystic(ctx: Ctx, userId: string, ids: string[]): void {
  const user = ctx.s.units[userId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = user ? mysticOption(ctx.scenario, ctx.s, user, decision)[0] : undefined;
  if (!user || option?.t !== 'ability') illegal('Murder the Mystic cannot be used now.');
  if (ids.length === 0 || ids.length > MYSTIC_TARGETS || new Set(ids).size !== ids.length) {
    illegal('Murder the Mystic: pick 1 to 4 enemy manifestations.');
  }
  if (ids.some((id) => !option.targets.includes(id))) {
    illegal('Murder the Mystic: pick enemy manifestations.');
  }
  markArmyUsed(ctx.s, user.owner, MURDER_THE_MYSTIC_ID);
  for (const id of ids) {
    const target = ctx.s.units[id]!;
    if (target.status !== 'battlefield') continue;
    if (!banishmentRoll(ctx, user, target)) continue;
    // D3 mortal damage on each enemy unit within 3" of it, then it is banished (I407).
    for (const e of unitsOf(ctx.s, target.owner)) {
      if (e.id === target.id || isFactionTerrainUnit(ctx.scenario, e)) continue;
      if (!unitsWithin(ctx.scenario, target, e, MYSTIC_REACH)) continue;
      const roll = rollD3(ctx, user.owner, `Murder the Mystic on ${e.name}`);
      inflictMortalDamage(ctx, e, roll, 'Murder the Mystic');
    }
    if (target.status === 'battlefield') banish(ctx, target, 'Murder the Mystic');
  }
}

// ─── Glorious Combat or Naught, Cleave Wide, Slaughter Triumphant, Revel in Battle ─

registerAbility({
  id: GLORIOUS_COMBAT_ID,
  name: 'Glorious Combat or Naught',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: CLEAVE_WIDE_ID,
  name: 'Cleave Wide the Grin of Khorne',
  kind: 'passive',
  bsdata: true,
});

function titheModifiers(
  sit: { attacker: UnitState; target: UnitState; mode: string },
  scenario: Scenario,
  state: GameState,
): Modifier[] {
  const out: Modifier[] = [];
  if (
    sit.mode === 'fight' &&
    titheFor(state, sit.attacker, CLEAVE_WIDE_ID) &&
    isKhorne(scenario, sit.attacker)
  ) {
    out.push({ stat: 'hit', value: 1, source: 'Cleave Wide the Grin of Khorne' });
  }
  // Tireless Conquerors: Bloodbound combat attacks against a unit contesting an objective you do
  // not control.
  if (
    sit.mode === 'fight' &&
    hasFormation(scenario, sit.attacker.owner, TIRELESS_CONQUERORS_ID) &&
    hasKeyword(scenario, sit.attacker, 'BLOODBOUND') &&
    sit.target.owner !== sit.attacker.owner &&
    contestsUncontrolled(scenario, state, sit.target, sit.attacker.owner)
  ) {
    out.push({ stat: 'hit', value: 1, source: 'Tireless Conquerors' });
  }
  // Lord of the Bloodbound: +1 to wound for friendly Bloodbound Infantry wholly within 12".
  if (lordOfTheBloodbound(scenario, state, sit.attacker)) {
    out.push({ stat: 'wound', value: 1, source: 'Lord of the Bloodbound' });
  }
  // Desecrating Blood Runes: +1 to wound for Bloodbound combat attacks near the runes.
  if (sit.mode === 'fight' && underRunes(scenario, state, sit.attacker)) {
    out.push({ stat: 'wound', value: 1, source: 'Desecrating Blood Runes' });
  }
  if (
    sit.mode === 'shoot' &&
    sit.target.owner !== sit.attacker.owner &&
    titheFor(state, sit.target, GLORIOUS_COMBAT_ID) &&
    isKhorne(scenario, sit.target)
  ) {
    out.push({ stat: 'hit', value: -1, source: 'Glorious Combat or Naught' });
  }
  return out;
}

registerAbility({
  id: SLAUGHTER_TRIUMPHANT_ID,
  name: 'Slaughter Triumphant',
  kind: 'passive',
  bsdata: true,
  // +1 Attacks for units that charged this turn; not Companion weapons (I9, I408).
  effectWeaponFor: (eff, unit, weapon, scenario) =>
    unit.owner === eff.owner && unit.charged && isKhorne(scenario, unit) && !isCompanion(weapon)
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

registerAbility({
  id: REVEL_IN_BATTLE_ID,
  name: 'Revel in Battle',
  kind: 'passive',
  bsdata: true,
  // Combat attacks by enemy units that charged this turn lose every weapon ability but Companion.
  effectWeaponAgainst: (eff, sit, scenario) =>
    sit.mode === 'fight' &&
    sit.attacker.owner !== eff.owner &&
    sit.attacker.charged &&
    sit.target.owner === eff.owner &&
    isKhorne(scenario, sit.target) &&
    sit.weapon.abilities.some((a) => a.t !== 'companion')
      ? {
          ...sit.weapon,
          abilities: sit.weapon.abilities.filter((a) => a.t === 'companion'),
          abilityText: sit.weapon.abilityText.filter((t) => t.trim() === 'Companion'),
        }
      : undefined,
});

// ─── The Skull Altar ──────────────────────────────────────────────────────────────

registerAbility({
  id: WORDS_OF_HATE_ID,
  name: 'Words of Hate',
  kind: 'passive',
  bsdata: true,
  // The effect is on the Invoker while it is one (I409).
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit
      ? {
          chantingBonus: 1,
          cannotMove: true,
          cannotRun: true,
          cannotRetreat: true,
          cannotCharge: true,
          notTargetableByEnemyAttacks: true,
        }
      : {},
  effectPreventsPileIn: true,
});
registerAbility({
  id: ASCEND_THE_ALTAR_ID,
  name: 'Ascend the Altar',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: HATRED_OF_SORCERY_ID,
  name: 'Hatred of Sorcery',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: DESCEND_THE_ALTAR_ID,
  name: 'Descend the Altar',
  kind: 'activated',
  bsdata: true,
});

const isAltar = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).isFactionTerrain && profileOf(scenario, unit).name === SKULL_ALTAR;

/** Ascend the Altar's targets: Khorne Infantry Priests within 3" and not in combat. */
export function ascendTargets(scenario: Scenario, state: GameState, altar: UnitState): UnitState[] {
  if (altar.status !== 'battlefield' || readState(state, altar.owner).invoker) return [];
  return unitsOf(state, altar.owner).filter(
    (u) =>
      isArmyUnit(scenario, u) &&
      isKhorne(scenario, u) &&
      hasKeyword(scenario, u, 'INFANTRY') &&
      (hasKeyword(scenario, u, 'PRIEST') || priestLevelOf(scenario, u) > 0) &&
      unitsWithin(scenario, u, altar, ALTAR_REACH) &&
      !inCombat(scenario, state, u),
  );
}

/** Hatred of Sorcery's targets: enemy Endless Spells within 18" of the altar. */
export function hatredTargets(scenario: Scenario, state: GameState, altar: UnitState): UnitState[] {
  if (altar.status !== 'battlefield' || !invokerOf(state, altar.owner)) return [];
  return banishable(scenario, state, altar.owner).filter(
    (e) =>
      hasKeyword(scenario, e, 'ENDLESS SPELL') && unitsWithin(scenario, altar, e, HATRED_RANGE),
  );
}

function altarOptions(
  scenario: Scenario,
  state: GameState,
  altar: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!isAltar(scenario, altar) || altar.status !== 'battlefield') return [];
  const out: UnitOption[] = [];
  if (ownMain(state, altar, decision, 'hero')) {
    const priests = ascendTargets(scenario, state, altar);
    if (priests.length > 0) {
      out.push({
        t: 'ability',
        abilityId: ASCEND_THE_ALTAR_ID,
        name: 'Ascend the Altar',
        kind: 'activated',
        targets: priests.map((u) => u.id),
      });
    }
    if (
      !armyUsed(state, altar.owner, HATRED_OF_SORCERY_ID) &&
      hatredTargets(scenario, state, altar).length > 0
    ) {
      out.push({
        t: 'ability',
        abilityId: HATRED_OF_SORCERY_ID,
        name: 'Hatred of Sorcery',
        kind: 'activated',
        targets: [],
      });
    }
  }
  if (ownMain(state, altar, decision, 'movement')) {
    const st = readState(state, altar.owner);
    if (invokerOf(state, altar.owner) && st.invokerTurn !== turnKey(state)) {
      out.push({
        t: 'ability',
        abilityId: DESCEND_THE_ALTAR_ID,
        name: 'Descend the Altar',
        kind: 'activated',
        targets: [],
      });
    }
  }
  return out;
}

const altarOption = (ctx: Ctx, altarId: string, abilityId: string) => {
  const altar = ctx.s.units[altarId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = altar
    ? altarOptions(ctx.scenario, ctx.s, altar, decision).find(
        (o) => o.t === 'ability' && o.abilityId === abilityId,
      )
    : undefined;
  return option?.t === 'ability' ? { altar: altar!, option } : undefined;
};

/** Ascend the Altar: the Priest becomes the Invoker; it stays where it stands (I409). */
export function useAscend(ctx: Ctx, altarId: string, targetId: string | undefined): void {
  const found = altarOption(ctx, altarId, ASCEND_THE_ALTAR_ID);
  if (!found) illegal('Ascend the Altar cannot be used now.');
  const priest = targetId ? ctx.s.units[targetId] : undefined;
  if (!priest || !found.option.targets.includes(priest.id)) {
    illegal('Pick a friendly Blades of Khorne Infantry Priest within 3" and not in combat.');
  }
  const st = stateOf(ctx.s, found.altar.owner);
  st.invoker = priest.id;
  st.invokerTurn = turnKey(ctx.s);
  delete st.leaving;
  addEffect(ctx.s, {
    id: WORDS_OF_HATE_ID,
    name: 'Words of Hate (Invoker)',
    sourceUnit: found.altar.id,
    targetUnit: priest.id,
    owner: found.altar.owner,
    expires: 'battle',
  });
  note(ctx, `Ascend the Altar: ${priest.name} is the Skull Altar's Invoker.`);
}

/** The Invoker is no longer one: Words of Hate ends for it. */
function endInvoker(ctx: Ctx, player: PlayerId): UnitState | undefined {
  const st = stateOf(ctx.s, player);
  const unit = st.invoker ? ctx.s.units[st.invoker] : undefined;
  delete st.invoker;
  delete st.invokerTurn;
  if (unit) {
    ctx.s.effects = (ctx.s.effects ?? []).filter(
      (e) => !(e.id === WORDS_OF_HATE_ID && e.targetUnit === unit.id),
    );
  }
  return unit;
}

const altarFrame = (unit: UnitState, altar: UnitState, reach: number) => ({
  t: 'place' as const,
  unit: unit.id,
  reason: 'relocate' as const,
  allowance: 0,
  dice: [],
  minEnemyGap: COMBAT_RANGE,
  relocate: { kind: 'maw' as const, target: altar.id, reach },
});

/** Descend the Altar: set up wholly within 6" of the altar and not in combat (I410). */
export function useDescend(ctx: Ctx, altarId: string): void {
  const found = altarOption(ctx, altarId, DESCEND_THE_ALTAR_ID);
  if (!found) illegal('Descend the Altar cannot be used now.');
  const unit = endInvoker(ctx, found.altar.owner);
  if (!unit) return;
  note(ctx, `Descend the Altar: ${unit.name} is no longer the Invoker.`);
  ctx.s.stack.push(altarFrame(unit, found.altar, DESCEND_REACH));
}

/** Hatred of Sorcery: up to D3 enemy Endless Spells within 18" of the altar (I410). */
export function useHatred(ctx: Ctx, altarId: string): void {
  const found = altarOption(ctx, altarId, HATRED_OF_SORCERY_ID);
  if (!found) illegal('Hatred of Sorcery cannot be used now.');
  const { altar } = found;
  markArmyUsed(ctx.s, altar.owner, HATRED_OF_SORCERY_ID);
  const n = rollD3(ctx, altar.owner, 'Hatred of Sorcery');
  const targets = hatredTargets(ctx.scenario, ctx.s, altar).sort(
    (a, b) => unitDistance(ctx.scenario, altar, a) - unitDistance(ctx.scenario, altar, b),
  );
  const max = Math.min(n, targets.length);
  pushPackChoice(ctx, {
    packId: KHORNE_PACK_ID,
    player: altar.owner,
    key: HATRED_KEY,
    title: 'Hatred of Sorcery',
    prompt: `Pick up to ${max} enemy Endless Spells within 18" of the Skull Altar: a banishment roll of 2D6 is made for each.`,
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 1,
    max,
    units: true,
    defaults: targets.slice(0, max).map((u) => u.id),
    data: { unit: altar.id },
  });
}

export function resolveHatred(ctx: Ctx, altarId: string, ids: string[]): void {
  const altar = ctx.s.units[altarId];
  if (!altar) return;
  let any = false;
  for (const id of ids) {
    const target = ctx.s.units[id];
    if (!target || target.status !== 'battlefield') continue;
    if (banishmentRoll(ctx, altar, target) && banish(ctx, target, 'Hatred of Sorcery')) any = true;
  }
  if (any) gainTithe(ctx, altar.owner, 1, 'Hatred of Sorcery');
}

/**
 * The Skull Altar was destroyed with an Invoker: D3 mortal damage on it, then it is set up wholly
 * within 3" of where the altar stood and not in combat (I410).
 */
function altarDestroyed(ctx: Ctx, player: PlayerId): void {
  const st = readState(ctx.s, player);
  if (!st.invoker || st.leaving) return;
  const altar = skullAltarOf(ctx.scenario, ctx.s, player);
  if (!altar || altar.status === 'battlefield') return;
  const unit = endInvoker(ctx, player);
  if (!unit || unit.status !== 'battlefield') return;
  const roll = rollD3(ctx, player, `Words of Hate: ${unit.name} falls from the Skull Altar`);
  inflictMortalDamage(ctx, unit, roll, 'Words of Hate', { immediate: true });
  if (unit.status !== 'battlefield') return;
  stateOf(ctx.s, player).leaving = unit.id;
  ctx.s.stack.push(altarFrame(unit, altar, ALTAR_REACH));
}

/** Once the fallen Invoker's set-up is over: slain unless it stands where it could be set up. */
function settleLeaving(ctx: Ctx, player: PlayerId): void {
  const st = readState(ctx.s, player);
  if (!st.leaving) return;
  const unit = ctx.s.units[st.leaving];
  if (unit && ctx.s.stack.some((f) => f.t === 'place' && f.unit === unit.id)) return;
  delete stateOf(ctx.s, player).leaving;
  const altar = skullAltarOf(ctx.scenario, ctx.s, player);
  if (!unit || unit.status !== 'battlefield' || !altar) return;
  const altarFps = altar.models.map((_, i) => modelFootprint(ctx.scenario, altar, i));
  const near = unitFootprints(ctx.scenario, unit).every((fp) =>
    footprintWhollyWithin(fp, altarFps, ALTAR_REACH),
  );
  if (near && !inCombat(ctx.scenario, ctx.s, unit)) return;
  note(ctx, `${unit.name} could not be set up by the destroyed Skull Altar and is slain.`);
  destroyUnit(ctx, unit, 'Words of Hate');
}

// ─── BK5: battle formations ───────────────────────────────────────────────────────

export const OBLITERATING_CHARGE_ID = 'd6d0-b1cf-2231-15b9';
export const BUTCHERS_OF_NATIONS_ID = 'bc8a-d722-6a86-4161';
export const EAGER_KILLERS_ID = '989c-d958-d667-7b15';
export const TIRELESS_CONQUERORS_ID = '8dab-6df3-1e4-5b29';
export const MAGICAL_SCORN_ID = '5b7-2469-41a5-fdd6';
export const SKULL_COLLECTOR_ID = 'e2dc-52bb-fc82-1e9d';
export const FRENZIED_TASKMASTER_ID = '5f0a-7fd8-8235-9604';
export const COLLAR_OF_CONTEMPT_ID = 'defa-ab8a-3572-9d77';
export const BUTCHERS_BLADE_ID = '3a4f-9b6b-b406-e3da';
export const ARGATH_ID = '6511-6823-aee9-e30c';
export const BRASS_FLESH_ID = '09ea-8035-8a85-f939';
export const BLADE_LIMBS_ID = '0af5-0e0a-bee6-6995';
export const SCORPION_TAILS_ID = 'dc9d-3a49-8734-5f56';
/** Laid on a Bloodbound unit that fights straight after a Daemon: Strike-first until it fights (I251). */
const BUTCHERS_NEXT_ID = `${BUTCHERS_OF_NATIONS_ID}:next`;
const SCORPION_WOUND_ID = `${SCORPION_TAILS_ID}:wound`;

const STAMPEDE_RANGE = 12;
const BUTCHERS_RANGE = 12;
const MAGICAL_SCORN_RANGE = 12;
const SCORN_PENALTY = 1;
const BRASS_FLESH_SAVE = 5;

const hasFormation = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].formation?.abilities.some((a) => a.id === id) ?? false;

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

const usedByUnit = (unit: UnitState, id: string): boolean =>
  (unit.abilitiesUsed ?? []).includes(id);

function markUsed(unit: UnitState, id: string): void {
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), id];
}

const usedThisBattle = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerBattle ?? []).includes(id);

function markUsedThisBattle(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), id];
}

/** Whether `unit` contests an objective that `player` does not control. */
export function contestsUncontrolled(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  player: PlayerId,
): boolean {
  if (unit.status !== 'battlefield') return false;
  return unit.models.some((m, i) => {
    if (!m.alive) return false;
    const o = contestedObjective(scenario, unit, i, state);
    return !!o && state.objectives.find((x) => x.id === o.id)?.controller !== player;
  });
}

registerAbility({
  id: OBLITERATING_CHARGE_ID,
  name: 'Obliterating Charge',
  kind: 'passive',
  bsdata: true,
});

/**
 * Obliterating Charge: +X to charge rolls for a friendly Blades of Khorne unit, X being the
 * friendly Blades of Khorne Cavalry or Monster units that have charged this phase and are wholly
 * within 12" of it.
 */
export function obliteratingBonus(scenario: Scenario, state: GameState, unit: UnitState): number {
  if (state.phase !== 'charge' || unit.status !== 'battlefield') return 0;
  if (!hasFormation(scenario, unit.owner, OBLITERATING_CHARGE_ID) || !isKhorne(scenario, unit)) {
    return 0;
  }
  return unitsOf(state, unit.owner).filter(
    (u) =>
      u.id !== unit.id &&
      u.charged &&
      isKhorne(scenario, u) &&
      (hasKeyword(scenario, u, 'CAVALRY') || hasKeyword(scenario, u, 'MONSTER')) &&
      unitWhollyWithin(scenario, u, unit, STAMPEDE_RANGE),
  ).length;
}

/** The army-wide grants of Blood for the Blood God's army (the formations' passives). */
function khorneTraitGrants(
  unit: UnitState,
  scenario: Scenario,
  state: GameState,
): Partial<UnitGrants> {
  const bonus = obliteratingBonus(scenario, state, unit);
  return bonus > 0 ? { chargeRollModifier: bonus } : {};
}

registerAbility({
  id: BUTCHERS_OF_NATIONS_ID,
  name: 'Butchers of Nations',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: BUTCHERS_NEXT_ID,
  name: 'Butchers of Nations',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-FIRST'] } : {}),
});

/** The Bloodbound units Butchers of Nations can pick for `daemon`. */
export function butchersTargets(
  scenario: Scenario,
  state: GameState,
  daemon: UnitState,
): UnitState[] {
  return unitsOf(state, daemon.owner).filter(
    (u) =>
      u.id !== daemon.id &&
      !u.fought &&
      isArmyUnit(scenario, u) &&
      hasKeyword(scenario, u, 'BLOODBOUND') &&
      inCombat(scenario, state, u) &&
      unitWhollyWithin(scenario, daemon, u, BUTCHERS_RANGE),
  );
}

/**
 * Butchers of Nations, used for you once a friendly Blades of Khorne Daemon has fought: the
 * Bloodbound unit wholly within 12" of it that is in combat and has not fought (the most models
 * first) fights next, with Strike-first until it has fought (I251, I412).
 */
function butchersOfNations(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const fought = new Set<string>();
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t === 'attacks' && ev.mode === 'fight') fought.add(ev.attacker);
  }
  if (fought.size === 0) return;
  // The unit that was to fight next has fought: it no longer strikes first.
  if ((s.effects ?? []).some((e) => e.id === BUTCHERS_NEXT_ID && fought.has(e.targetUnit))) {
    s.effects = (s.effects ?? []).filter(
      (e) => !(e.id === BUTCHERS_NEXT_ID && fought.has(e.targetUnit)),
    );
  }
  if (!hasFormation(scenario, player, BUTCHERS_OF_NATIONS_ID)) return;
  if (armyUsed(s, player, BUTCHERS_OF_NATIONS_ID)) return;
  for (const id of fought) {
    const daemon = s.units[id];
    if (!daemon || daemon.owner !== player) continue;
    if (!isKhorne(scenario, daemon) || !hasKeyword(scenario, daemon, 'DAEMON')) continue;
    const alive = (u: UnitState) => u.models.filter((m) => m.alive).length;
    const t = butchersTargets(scenario, s, daemon).sort(
      (a, b) => alive(b) - alive(a) || (a.id < b.id ? -1 : 1),
    )[0];
    if (!t) continue;
    markArmyUsed(s, player, BUTCHERS_OF_NATIONS_ID);
    addEffect(s, {
      id: BUTCHERS_NEXT_ID,
      name: 'Butchers of Nations',
      sourceUnit: daemon.id,
      targetUnit: t.id,
      owner: player,
      expires: 'turn',
    });
    note(ctx, `Butchers of Nations: ${t.name} fights next.`);
    return;
  }
}

registerAbility({ id: EAGER_KILLERS_ID, name: 'Eager Killers', kind: 'activated', bsdata: true });

/** Eager Killers' units: friendly Blades of Khorne Daemons that fought and are not in combat. */
export function eagerKillers(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  if (!hasFormation(scenario, player, EAGER_KILLERS_ID)) return [];
  return unitsOf(state, player).filter(
    (u) =>
      u.fought &&
      isArmyUnit(scenario, u) &&
      isKhorne(scenario, u) &&
      hasKeyword(scenario, u, 'DAEMON') &&
      !inCombat(scenario, state, u),
  );
}

/**
 * Eager Killers, End of Your Turn: each unit rolls its D6 and may make that move (a Normal Move
 * that does not count as one, so it cannot end in combat; I413).
 */
function useEagerKillers(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.active !== player) return;
  const units = eagerKillers(ctx.scenario, ctx.s, player);
  for (const u of [...units].reverse()) {
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: `Eager Killers: ${u.name}`, dice: [roll] });
    ctx.s.stack.push({
      t: 'place',
      unit: u.id,
      reason: 'normal',
      allowance: roll,
      dice: [roll],
      extraMove: true,
    });
  }
  if (units.length > 0) note(ctx, `Eager Killers: ${units.length} Daemon unit(s) can move.`);
}

registerAbility({
  id: TIRELESS_CONQUERORS_ID,
  name: 'Tireless Conquerors',
  kind: 'passive',
  bsdata: true,
});

// ─── BK5: heroic traits ───────────────────────────────────────────────────────────

registerAbility({
  id: MAGICAL_SCORN_ID,
  name: 'Magical Scorn',
  kind: 'passive',
  bsdata: true,
  // -1 to casting rolls for Wizards and to chanting rolls for enemy Priests within 12" (I414).
  auraGrants: (source, unit, scenario) => {
    if (unit.status !== 'battlefield' || unit.id === source.id) return {};
    const p = profileOf(scenario, unit);
    const wizard = (p.wizard ?? 0) > 0;
    const enemyPriest = unit.owner !== source.owner && priestLevelOf(scenario, unit) > 0;
    if (!wizard && !enemyPriest) return {};
    return unitsWithin(scenario, source, unit, MAGICAL_SCORN_RANGE)
      ? { castingBonus: -SCORN_PENALTY }
      : {};
  },
});

registerAbility({
  id: SKULL_COLLECTOR_ID,
  name: 'Skull Collector',
  kind: 'activated',
  bsdata: true,
  // +1 Attacks to the melee weapons for each time it was used; not Companion weapons (I9).
  effectWeaponFor: (eff, unit, weapon) => {
    if (unit.id !== eff.targetUnit || weapon.kind !== 'melee' || isCompanion(weapon)) {
      return weapon;
    }
    const n = Number(eff.data?.n ?? 1);
    return { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + n } };
  },
});

/** The index of the first event of the current turn in `ctx.events` (0 if it began earlier). */
function turnEventsFrom(ctx: Ctx): number {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    if (ctx.events[i]!.t === 'turnStart') return i + 1;
  }
  return 0;
}

/**
 * Records the enemy units each of `player`'s units allocated damage to with combat attacks this
 * turn. Run after each action and at the end of the turn (the last fight of a turn and its end
 * can be one action), with only the events of the current turn.
 */
function recordDealt(ctx: Ctx, player: PlayerId): void {
  let st: KhorneState | undefined;
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t !== 'attacks' || ev.mode !== 'fight' || ev.damage <= 0) continue;
    const attacker = ctx.s.units[ev.attacker];
    const target = ctx.s.units[ev.target];
    if (!attacker || !target || attacker.owner !== player || target.owner === player) continue;
    st ??= stateOf(ctx.s, player);
    const key = turnKey(ctx.s);
    if (st.dealt?.turn !== key) st.dealt = { turn: key, by: {} };
    const list = st.dealt.by[attacker.id] ?? [];
    if (!list.includes(target.id)) st.dealt.by[attacker.id] = [...list, target.id];
  }
}

/** The enemy units `unit`'s combat attacks allocated damage to this turn. */
export function dealtThisTurn(state: GameState, unit: UnitState): string[] {
  const dealt = readState(state, unit.owner).dealt;
  return dealt?.turn === turnKey(state) ? (dealt.by[unit.id] ?? []) : [];
}

/** Skull Collector, End of Any Turn: used for you whenever it applies (I415). */
function useSkullCollector(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const unit of carriersOf(scenario, s, player, SKULL_COLLECTOR_ID)) {
    const slainHero = dealtThisTurn(s, unit).some((id) => {
      const e = s.units[id];
      return !!e && e.status === 'destroyed' && hasKeyword(scenario, e, 'HERO');
    });
    if (!slainHero) continue;
    const eff = effectsOnUnit(s, unit.id).find((e) => e.id === SKULL_COLLECTOR_ID);
    const n = Number(eff?.data?.n ?? 0) + 1;
    if (eff) eff.data = { ...eff.data, n };
    else {
      addEffect(s, {
        id: SKULL_COLLECTOR_ID,
        name: 'Skull Collector',
        sourceUnit: unit.id,
        targetUnit: unit.id,
        owner: player,
        expires: 'battle',
        data: { n },
      });
    }
    note(ctx, `Skull Collector: ${unit.name}'s melee weapons have ${n} more attack(s).`);
  }
}

registerAbility({
  id: FRENZIED_TASKMASTER_ID,
  name: 'Frenzied Taskmaster',
  kind: 'activated',
  bsdata: true,
});

/** Frenzied Taskmaster's targets: Blades of Khorne Infantry or Cavalry in its combat range. */
export function frenziedTargets(
  scenario: Scenario,
  state: GameState,
  bearer: UnitState,
): UnitState[] {
  return unitsOf(state, bearer.owner).filter(
    (u) =>
      u.id !== bearer.id &&
      isArmyUnit(scenario, u) &&
      isKhorne(scenario, u) &&
      (hasKeyword(scenario, u, 'INFANTRY') || hasKeyword(scenario, u, 'CAVALRY')) &&
      !inCombat(scenario, state, u) &&
      unitsWithin(scenario, bearer, u, COMBAT_RANGE),
  );
}

function frenziedOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'movement')) return [];
  if (!carries(scenario, unit, FRENZIED_TASKMASTER_ID) || usedByUnit(unit, FRENZIED_TASKMASTER_ID))
    return [];
  const targets = frenziedTargets(scenario, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: FRENZIED_TASKMASTER_ID,
      name: 'Frenzied Taskmaster',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useFrenzied(ctx: Ctx, bearerId: string, targetId: string | undefined): void {
  const bearer = ctx.s.units[bearerId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = bearer ? frenziedOption(ctx.scenario, ctx.s, bearer, decision)[0] : undefined;
  if (!bearer || option?.t !== 'ability') illegal('Frenzied Taskmaster cannot be used now.');
  if (!targetId || !option.targets.includes(targetId)) {
    illegal('Frenzied Taskmaster: pick a friendly Infantry or Cavalry unit in its combat range.');
  }
  const target = ctx.s.units[targetId]!;
  markUsed(bearer, FRENZIED_TASKMASTER_ID);
  const roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: bearer.owner, label: 'Frenzied Taskmaster', dice: [roll] });
  note(ctx, `Frenzied Taskmaster: ${target.name} can move up to ${roll}".`);
  stateOf(ctx.s, bearer.owner).frenzied = { unit: target.id, bearer: bearer.id, roll };
  ctx.s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'normal',
    allowance: roll,
    dice: [roll],
    extraMove: true,
  });
}

/**
 * Once Frenzied Taskmaster's move is over: a target that moved and ends within the bearer's
 * combat range suffers mortal damage equal to the roll (no move, no damage; I416).
 */
function settleFrenzied(ctx: Ctx, player: PlayerId): void {
  const pending = readState(ctx.s, player).frenzied;
  if (!pending) return;
  if (ctx.s.stack.some((f) => f.t === 'place' && f.unit === pending.unit)) return;
  delete stateOf(ctx.s, player).frenzied;
  const unit = ctx.s.units[pending.unit];
  const bearer = ctx.s.units[pending.bearer];
  const moved = ctx.events.some((e) => e.t === 'moved' && e.unit === pending.unit);
  if (!moved || !unit || unit.status !== 'battlefield' || bearer?.status !== 'battlefield') return;
  if (!unitsWithin(ctx.scenario, bearer, unit, COMBAT_RANGE)) return;
  inflictMortalDamage(ctx, unit, pending.roll, 'Frenzied Taskmaster');
}

// ─── BK5: artefacts of power ──────────────────────────────────────────────────────

registerAbility({
  id: COLLAR_OF_CONTEMPT_ID,
  name: 'Collar of Contempt',
  kind: 'passive',
  bsdata: true,
  unbindsAsWizard: true,
});

/** Collar of Contempt: D3 mortal damage on the caster of each spell its bearer unbinds. */
function collarDamage(ctx: Ctx, player: PlayerId): void {
  if (!armyCarries(ctx.scenario, player, COLLAR_OF_CONTEMPT_ID)) return;
  const unbinds = ctx.events.filter(
    (e): e is Extract<GameEvent, { t: 'unbind' }> => e.t === 'unbind' && e.unbound,
  );
  for (const ev of unbinds) {
    const bearer = ctx.s.units[ev.unit];
    const by = ctx.s.units[ev.caster];
    const caster = by && treatedAsCaster(ctx.s, by);
    if (!bearer || bearer.owner !== player || !carries(ctx.scenario, bearer, COLLAR_OF_CONTEMPT_ID))
      continue;
    if (!caster || caster.status !== 'battlefield') continue;
    const roll = rollD3(ctx, player, `Collar of Contempt on ${caster.name}`);
    inflictMortalDamage(ctx, caster, roll, 'Collar of Contempt');
  }
}

registerAbility({
  id: BUTCHERS_BLADE_ID,
  name: "Butcher's Blade",
  kind: 'activated',
  bsdata: true,
});

/** Butcher's Blade, End of Your Turn: used for you on each target (I415). */
function useButchersBlade(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.active !== player) return;
  for (const unit of carriersOf(scenario, s, player, BUTCHERS_BLADE_ID)) {
    for (const id of dealtThisTurn(s, unit)) {
      const target = s.units[id];
      if (!target || target.status !== 'battlefield') continue;
      const roll = rollD3(ctx, player, `Butcher's Blade on ${target.name}`);
      if (roll >= 2) inflictMortalDamage(ctx, target, roll, "Butcher's Blade");
    }
  }
}

registerAbility({
  id: ARGATH_ID,
  name: "Ar'gath, the King of Blades",
  kind: 'passive',
  bsdata: true,
  // No ward rolls for enemy Heroes while they are in combat with the bearer.
  auraGrants: (source, unit, scenario) =>
    unit.owner !== source.owner &&
    unit.status === 'battlefield' &&
    hasKeyword(scenario, unit, 'HERO') &&
    unitsWithin(scenario, source, unit, COMBAT_RANGE)
      ? { disableWard: true }
      : {},
});

// ─── BK5: Brazen Mutations ────────────────────────────────────────────────────────

registerAbility({
  id: BRASS_FLESH_ID,
  name: 'Brass Flesh',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ saveCannotFailOn: BRASS_FLESH_SAVE }),
});
registerAbility({
  id: BLADE_LIMBS_ID,
  name: 'Blade-Limbs',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ eruptionSixesThree: true }),
});
registerAbility({
  id: SCORPION_TAILS_ID,
  name: 'Scorpion Tails',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: SCORPION_WOUND_ID,
  name: 'Scorpion Tails',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.mode === 'fight'
      ? [{ stat: 'wound', value: -1, source: 'Scorpion Tails' }]
      : [],
});

/** Scorpion Tails' targets for `unit`: enemy units in combat with it, once per phase. */
export function scorpionTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, SCORPION_TAILS_ID) || usedByUnit(unit, SCORPION_TAILS_ID)) return [];
  return combatTargets(scenario, state, unit);
}

export function useScorpionTails(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? scorpionTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target) illegal('Scorpion Tails: pick an enemy unit in combat with this unit.');
  markUsed(unit, SCORPION_TAILS_ID);
  const roll = rollD3(ctx, unit.owner, `Scorpion Tails on ${target.name}`);
  // A starting size of 1: its combat attacks have -1 to wound for the rest of the turn.
  if (target.models.length === 1) {
    addEffect(ctx.s, {
      id: SCORPION_WOUND_ID,
      name: 'Scorpion Tails',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'turn',
    });
  }
  inflictMortalDamage(ctx, target, roll, 'Scorpion Tails');
}

/** The army's "Any Combat Phase" abilities for the start-of-combat window (both players). */
function combatWindowOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  const out: ReactionOption[] = [];
  for (const u of carriersOf(scenario, state, player, SCORPION_TAILS_ID)) {
    const targets = scorpionTargets(scenario, state, u);
    if (targets.length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: SCORPION_TAILS_ID,
      name: 'Scorpion Tails',
      unit: u.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  return [
    ...out,
    ...bk6CombatOptions(scenario, state, player),
    ...bk6bCombatOptions(scenario, state, player),
    ...bk6cCombatOptions(scenario, state, player),
    ...bk6dCombatOptions(scenario, state, player),
  ];
}

// ─── BK6: Bloodbound heroes ───────────────────────────────────────────────────────

export const LORD_OF_THE_BLOODBOUND_ID = '7b84-c5e3-59f-7b48';
export const BRING_ME_THEIR_SKULL_ID = '82c7-f740-e2fd-74c';
export const LORD_OF_THE_BRASS_STAMPEDE_ID = '1b61-fb90-f68a-a754';
export const SLAUGHTEROUS_CHARGE_JUGGERNAUT_ID = 'd7c0-d49c-ff0c-f39d';
export const SCORN_OF_SORCERY_ID = '42b8-7de1-1fce-438c';
export const BLOOD_SACRIFICE_ID = '2f51-3ca9-a7cb-c3c3';
export const ICON_OF_THE_BLOOD_GOD_ID = '3d7e-fb75-4135-ce68';
export const RAGE_OF_KHORNE_ID = '515e-b04d-7594-7427';
export const WHIPPED_TO_FURY_ID = '657e-8fc-1908-9580';
export const BONE_CRUSHING_STRIKES_ID = 'e8b2-91c2-d917-3dcb';
export const TEMPERED_BY_FURY_ID = '89b8-b879-ca54-ec9b';
export const TROPHIES_ID = '46c3-b854-c929-9196';
export const KILLER_OF_KINGS_ID = '195b-e423-0ec6-28e6';
export const DESECRATING_BLOOD_RUNES_ID = '4e2a-cf22-f69d-892f';
const BRING_ME_EFFECT_ID = `${BRING_ME_THEIR_SKULL_ID}:first`;
const BONE_CRUSHING_EFFECT_ID = `${BONE_CRUSHING_STRIKES_ID}:last`;
const WHIPPED_EFFECT_ID = `${WHIPPED_TO_FURY_ID}:charge`;
const TROPHIES_WATCH_ID = `${TROPHIES_ID}:watch`;

const LORD_RANGE = 12;
const BRING_ME_RANGE = 12;
const BRASS_STAMPEDE_RANGE = 12;
const SLAUGHTEROUS_REACH = 1;
const ICON_RANGE = 12;
const ICON_ROLLS = 3;
const TEMPERED_RANGE = 8;
const TROPHIES_RANGE = 8;
const TROPHIES_ROLL = 5;
const RUNES_RANGE = 12;

const TEMPERED_KEY = 'khorneTempered';
const RUNES_KEY = 'khorneRunes';

/** The units of `player` on the battlefield whose warscroll has the ability `id`. */
const withAbility = (scenario: Scenario, state: GameState, player: PlayerId, id: string) =>
  unitsOf(state, player).filter((u) => profileOf(scenario, u).abilities.some((a) => a.id === id));

const isBloodbound = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, 'BLOODBOUND');

/** A Strike-first or Strike-last effect for the rest of the turn. */
function strikeEffect(
  s: GameState,
  id: string,
  name: string,
  source: UnitState,
  target: UnitState,
): void {
  addEffect(s, {
    id,
    name,
    sourceUnit: source.id,
    targetUnit: target.id,
    owner: source.owner,
    expires: 'turn',
  });
}

registerAbility({
  id: LORD_OF_THE_BLOODBOUND_ID,
  name: 'Lord of the Bloodbound',
  kind: 'passive',
  bsdata: true,
});

/** Lord of the Bloodbound: +1 to wound for a friendly Bloodbound Infantry unit wholly within 12". */
function lordOfTheBloodbound(scenario: Scenario, state: GameState, attacker: UnitState): boolean {
  if (!isBloodbound(scenario, attacker) || !hasKeyword(scenario, attacker, 'INFANTRY'))
    return false;
  return withAbility(scenario, state, attacker.owner, LORD_OF_THE_BLOODBOUND_ID).some((lord) =>
    unitWhollyWithin(scenario, lord, attacker, LORD_RANGE),
  );
}

registerAbility({
  id: BRING_ME_THEIR_SKULL_ID,
  name: "'Bring Me Their Skull!'",
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: BRING_ME_EFFECT_ID,
  name: "'Bring Me Their Skull!'",
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-FIRST'] } : {}),
});

/** 'Bring Me Their Skull!' targets: another Bloodbound Infantry Hero wholly within 12". */
export function bringMeTargets(scenario: Scenario, state: GameState, lord: UnitState): UnitState[] {
  return unitsOf(state, lord.owner).filter(
    (u) =>
      u.id !== lord.id &&
      isBloodbound(scenario, u) &&
      hasKeyword(scenario, u, 'INFANTRY') &&
      hasKeyword(scenario, u, 'HERO') &&
      unitWhollyWithin(scenario, lord, u, BRING_ME_RANGE),
  );
}

registerAbility({
  id: LORD_OF_THE_BRASS_STAMPEDE_ID,
  name: 'Lord of the Brass Stampede',
  kind: 'passive',
  bsdata: true,
  // Once it has charged: +1 to charge rolls for Blades of Khorne Cavalry wholly within 12".
  auraGrants: (source, unit, scenario) =>
    source.charged &&
    unit.id !== source.id &&
    unit.owner === source.owner &&
    unit.status === 'battlefield' &&
    isKhorne(scenario, unit) &&
    hasKeyword(scenario, unit, 'CAVALRY') &&
    unitWhollyWithin(scenario, source, unit, BRASS_STAMPEDE_RANGE)
      ? { chargeRollModifier: 1 }
      : {},
});

registerAbility({
  id: SLAUGHTEROUS_CHARGE_JUGGERNAUT_ID,
  name: 'Slaughterous Charge',
  kind: 'activated',
  bsdata: true,
});

/** Every Slaughterous Charge ability id (Lord of Khorne on Juggernaut; Mighty Skullcrushers). */
const SLAUGHTEROUS_IDS: string[] = [SLAUGHTEROUS_CHARGE_JUGGERNAUT_ID];

const slaughterousIdOf = (scenario: Scenario, unit: UnitState): string | undefined =>
  profileOf(scenario, unit).abilities.find((a) => SLAUGHTEROUS_IDS.includes(a.id))?.id;

/** Slaughterous Charge's targets: visible enemy units within 1" of a unit that charged. */
export function slaughterousTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  const id = slaughterousIdOf(scenario, unit);
  if (!id || state.phase !== 'charge' || !unit.charged || usedByUnit(unit, id)) return [];
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      !isFactionTerrainUnit(scenario, e) &&
      unitsWithin(scenario, unit, e, SLAUGHTEROUS_REACH) &&
      isUnitVisible(scenario, state, unit, e),
  );
}

function slaughterousOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'charge')) return [];
  const id = slaughterousIdOf(scenario, unit);
  const targets = slaughterousTargets(scenario, state, unit);
  if (!id || targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: id,
      name: 'Slaughterous Charge',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useSlaughterous(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const id = unit ? slaughterousIdOf(ctx.scenario, unit) : undefined;
  const target = unit
    ? slaughterousTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !id || !target) {
    illegal('Slaughterous Charge: pick a visible enemy unit within 1" of a unit that charged.');
  }
  markUsed(unit, id);
  const roll = rollD3(ctx, unit.owner, `Slaughterous Charge on ${target.name}`);
  if (roll >= 2) inflictMortalDamage(ctx, target, roll, 'Slaughterous Charge');
}

registerAbility({
  id: SCORN_OF_SORCERY_ID,
  name: 'Scorn of Sorcery',
  kind: 'passive',
  bsdata: true,
  unbindsAsWizard: true,
});

registerAbility({
  id: BLOOD_SACRIFICE_ID,
  name: 'Blood Sacrifice',
  kind: 'activated',
  bsdata: true,
});

/** Blood Sacrifice's targets: units (friendly or enemy) within the priest's combat range. */
export function sacrificeTargets(
  scenario: Scenario,
  state: GameState,
  priest: UnitState,
): UnitState[] {
  if (state.phase !== 'hero' || priest.status !== 'battlefield') return [];
  if (!profileOf(scenario, priest).abilities.some((a) => a.id === BLOOD_SACRIFICE_ID)) return [];
  if (usedByUnit(priest, BLOOD_SACRIFICE_ID)) return [];
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.id !== priest.id &&
        u.status === 'battlefield' &&
        !isFactionTerrainUnit(scenario, u) &&
        unitsWithin(scenario, priest, u, COMBAT_RANGE),
    );
}

function sacrificeOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'hero')) return [];
  const targets = sacrificeTargets(scenario, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: BLOOD_SACRIFICE_ID,
      name: 'Blood Sacrifice',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useSacrifice(ctx: Ctx, priestId: string, targetId: string | undefined): void {
  const priest = ctx.s.units[priestId];
  const target = priest
    ? sacrificeTargets(ctx.scenario, ctx.s, priest).find((u) => u.id === targetId)
    : undefined;
  if (!priest || !target) illegal('Blood Sacrifice: pick a unit within its combat range.');
  markUsed(priest, BLOOD_SACRIFICE_ID);
  const roll = rollD3(ctx, priest.owner, `Blood Sacrifice on ${target.name}`);
  if (roll < 2) return;
  // Hunters of Mystics: no ritual points can be given to the Priest this phase.
  if (!ritualPointsBarred(ctx.s, priest)) {
    priest.ritualPoints = (priest.ritualPoints ?? 0) + 1;
    note(ctx, `Blood Sacrifice: ${priest.name} gains 1 ritual point (${priest.ritualPoints}).`);
  }
  inflictMortalDamage(ctx, target, roll, 'Blood Sacrifice');
}

registerAbility({
  id: ICON_OF_THE_BLOOD_GOD_ID,
  name: 'Icon of the Blood God',
  kind: 'passive',
  bsdata: true,
  // 3 more rally rolls for a friendly Bloodbound unit wholly within 12".
  auraGrants: (source, unit, scenario) =>
    unit.owner === source.owner &&
    unit.status === 'battlefield' &&
    isBloodbound(scenario, unit) &&
    unitWhollyWithin(scenario, source, unit, ICON_RANGE)
      ? { extraRallyRolls: ICON_ROLLS }
      : {},
});

registerAbility({
  id: RAGE_OF_KHORNE_ID,
  name: 'Rage of Khorne',
  kind: 'activated',
  bsdata: true,
  // +1 Attacks to friendly Bloodbound melee weapons for the turn; not Companion weapons (I9).
  effectWeaponFor: (eff, unit, weapon, scenario) =>
    unit.owner === eff.owner &&
    weapon.kind === 'melee' &&
    !isCompanion(weapon) &&
    isBloodbound(scenario, unit)
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

export function useRage(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  if (
    !unit ||
    !combatWindowOptions(ctx.scenario, ctx.s, unit.owner).some(
      (o) => o.abilityId === RAGE_OF_KHORNE_ID && o.unit === unit.id,
    )
  ) {
    illegal('Rage of Khorne cannot be used now.');
  }
  markUsedThisBattle(ctx.s, unit.owner, RAGE_OF_KHORNE_ID);
  addEffect(ctx.s, {
    id: RAGE_OF_KHORNE_ID,
    name: 'Rage of Khorne',
    sourceUnit: unit.id,
    targetUnit: titheTarget(unit.owner),
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, 'Rage of Khorne: friendly Bloodbound melee weapons have 1 more attack this turn.');
}

registerAbility({
  id: WHIPPED_TO_FURY_ID,
  name: 'Whipped to Fury',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: WHIPPED_EFFECT_ID,
  name: 'Whipped to Fury',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { runAndCharge: true } : {}),
});

/** Whipped to Fury's targets: friendly non-Hero Bloodbound units in the Bloodstoker's range. */
export function whippedTargets(
  scenario: Scenario,
  state: GameState,
  stoker: UnitState,
): UnitState[] {
  return unitsOf(state, stoker.owner).filter(
    (u) =>
      u.id !== stoker.id &&
      isArmyUnit(scenario, u) &&
      isBloodbound(scenario, u) &&
      !hasKeyword(scenario, u, 'HERO') &&
      unitsWithin(scenario, stoker, u, COMBAT_RANGE),
  );
}

function whippedOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'movement')) return [];
  if (!profileOf(scenario, unit).abilities.some((a) => a.id === WHIPPED_TO_FURY_ID)) return [];
  if (armyUsed(state, unit.owner, WHIPPED_TO_FURY_ID)) return [];
  const targets = whippedTargets(scenario, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: WHIPPED_TO_FURY_ID,
      name: 'Whipped to Fury',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useWhipped(ctx: Ctx, stokerId: string, targetId: string | undefined): void {
  const stoker = ctx.s.units[stokerId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = stoker ? whippedOption(ctx.scenario, ctx.s, stoker, decision)[0] : undefined;
  if (!stoker || option?.t !== 'ability') illegal('Whipped to Fury cannot be used now.');
  if (!targetId || !option.targets.includes(targetId)) {
    illegal('Whipped to Fury: pick a friendly non-Hero Bloodbound unit in its combat range.');
  }
  const target = ctx.s.units[targetId]!;
  markArmyUsed(ctx.s, stoker.owner, WHIPPED_TO_FURY_ID);
  addEffect(ctx.s, {
    id: WHIPPED_EFFECT_ID,
    name: 'Whipped to Fury',
    sourceUnit: stoker.id,
    targetUnit: target.id,
    owner: stoker.owner,
    expires: 'turn',
  });
  note(ctx, `Whipped to Fury: ${target.name} can charge this turn even if it runs.`);
}

registerAbility({
  id: BONE_CRUSHING_STRIKES_ID,
  name: 'Bone-crushing Strikes',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: BONE_CRUSHING_EFFECT_ID,
  name: 'Bone-crushing Strikes',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-LAST'] } : {}),
});

export function useBoneCrushing(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit
    ? combatWindowOptions(ctx.scenario, ctx.s, unit.owner).find(
        (o) => o.abilityId === BONE_CRUSHING_STRIKES_ID && o.unit === unit.id,
      )
    : undefined;
  if (!unit || !option || !targetId || !option.targets?.includes(targetId)) {
    illegal('Bone-crushing Strikes: pick an enemy unit in combat with this unit.');
  }
  const target = ctx.s.units[targetId]!;
  markArmyUsed(ctx.s, unit.owner, BONE_CRUSHING_STRIKES_ID);
  const roll = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Bone-crushing Strikes on ${target.name}`,
    dice: [roll],
  });
  const control = controlOf(ctx.scenario, ctx.s, target);
  if (roll > control) {
    note(ctx, `Bone-crushing Strikes: ${roll} is more than ${target.name}'s Control (${control}).`);
    return;
  }
  strikeEffect(ctx.s, BONE_CRUSHING_EFFECT_ID, 'Bone-crushing Strikes', unit, target);
  note(ctx, `Bone-crushing Strikes: ${target.name} has Strike-last this turn.`);
}

registerAbility({
  id: TEMPERED_BY_FURY_ID,
  name: 'Tempered by Fury',
  kind: 'activated',
  bsdata: true,
  // +1 Rend to the weapon picked, for the rest of the battle.
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee' && weapon.name === eff.data?.weapon
      ? { ...weapon, rend: weapon.rend + 1 }
      : weapon,
});

/** Tempered by Fury's picks for `grinder`: another Bloodbound Hero within 8" and a melee weapon. */
export function temperedChoices(
  scenario: Scenario,
  state: GameState,
  grinder: UnitState,
): { unit: UnitState; weapon: Weapon }[] {
  return unitsOf(state, grinder.owner)
    .filter(
      (u) =>
        u.id !== grinder.id &&
        isBloodbound(scenario, u) &&
        hasKeyword(scenario, u, 'HERO') &&
        unitsWithin(scenario, grinder, u, TEMPERED_RANGE),
    )
    .flatMap((u) =>
      profileOf(scenario, u)
        .weapons.filter((w) => w.kind === 'melee' && !isCompanion(w))
        .map((weapon) => ({ unit: u, weapon })),
    );
}

/**
 * Tempered by Fury (Deployment Phase): asked once the armies are set up, at the start of the
 * first battle round (I309, I420). The default: the hero worth the most points, its first weapon.
 */
function askTempered(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.round !== 1 || usedThisBattle(s, player, TEMPERED_BY_FURY_ID)) return;
  for (const grinder of withAbility(scenario, s, player, TEMPERED_BY_FURY_ID)) {
    const choices = temperedChoices(scenario, s, grinder);
    if (choices.length === 0) continue;
    const points = (u: UnitState) => profileOf(scenario, u).points ?? 0;
    const best = [...choices].sort((a, b) => points(b.unit) - points(a.unit))[0]!;
    const id = (c: { unit: UnitState; weapon: Weapon }) => `${c.unit.id}|${c.weapon.name}`;
    markUsedThisBattle(s, player, TEMPERED_BY_FURY_ID);
    pushPackChoice(ctx, {
      packId: KHORNE_PACK_ID,
      player,
      key: TEMPERED_KEY,
      title: 'Tempered by Fury',
      prompt: `Pick another friendly Bloodbound Hero within 8" of ${grinder.name} and one of its melee weapons: +1 Rend for the rest of the battle.`,
      options: choices.map((c) => ({ id: id(c), label: `${c.unit.name}: ${c.weapon.name}` })),
      min: 0,
      max: 1,
      defaults: [id(best)],
      data: { unit: grinder.id },
    });
    return;
  }
}

export function useTempered(ctx: Ctx, player: PlayerId, grinderId: string, pick: string): void {
  const grinder = ctx.s.units[grinderId];
  const choice = grinder
    ? temperedChoices(ctx.scenario, ctx.s, grinder).find(
        (c) => `${c.unit.id}|${c.weapon.name}` === pick,
      )
    : undefined;
  if (!grinder || !choice) illegal('Tempered by Fury: pick a Bloodbound Hero within 8".');
  addEffect(ctx.s, {
    id: TEMPERED_BY_FURY_ID,
    name: 'Tempered by Fury',
    sourceUnit: grinder.id,
    targetUnit: choice.unit.id,
    owner: player,
    expires: 'battle',
    data: { weapon: choice.weapon.name },
  });
  note(ctx, `Tempered by Fury: ${choice.unit.name}'s ${choice.weapon.name} has +1 Rend.`);
}

registerAbility({
  id: TROPHIES_ID,
  name: 'Trophies of Glorious Deaths',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: TROPHIES_WATCH_ID,
  name: 'Trophies of Glorious Deaths',
  kind: 'passive',
  // The opponent used a command for a unit within 8" of a Deathbringer: on a 5+ it has no effect.
  effectNegatesCommand: (ctx, eff, unit) => {
    const { scenario, s } = ctx;
    if (unit.id !== eff.targetUnit || unit.owner === eff.owner) return false;
    const db = withAbility(scenario, s, eff.owner, TROPHIES_ID).find((d) =>
      unitsWithin(scenario, d, unit, TROPHIES_RANGE),
    );
    if (!db) return false;
    const roll = rollD6(ctx);
    ctx.events.push({
      t: 'roll',
      player: eff.owner,
      label: `Trophies of Glorious Deaths (${unit.name})`,
      dice: [roll],
    });
    if (roll < TROPHIES_ROLL) return false;
    note(ctx, `Trophies of Glorious Deaths: the command used for ${unit.name} has no effect.`);
    return true;
  },
});

/** Lays Trophies of Glorious Deaths' watch on each enemy unit while the army has a Deathbringer. */
function watchTrophies(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (withAbility(scenario, s, player, TROPHIES_ID).length === 0) return;
  const watched = new Set(
    (s.effects ?? []).filter((e) => e.id === TROPHIES_WATCH_ID).map((e) => e.targetUnit),
  );
  for (const id of s.unitOrder) {
    const u = s.units[id]!;
    if (u.owner === player || watched.has(u.id)) continue;
    addEffect(s, {
      id: TROPHIES_WATCH_ID,
      name: 'Trophies of Glorious Deaths',
      sourceUnit: titheTarget(player),
      targetUnit: u.id,
      owner: player,
      expires: 'battle',
    });
  }
}

registerAbility({
  id: KILLER_OF_KINGS_ID,
  name: 'Killer of Kings',
  kind: 'activated',
  bsdata: true,
});

/** Killer of Kings, End of Any Turn: used for you by the Deathbringer with the most targets (I421). */
function useKillerOfKings(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (armyUsed(s, player, KILLER_OF_KINGS_ID)) return;
  const targetsOf = (d: UnitState) =>
    enemiesInCombat(scenario, s, d).filter((e) => !isFactionTerrainUnit(scenario, e));
  const db = withAbility(scenario, s, player, KILLER_OF_KINGS_ID)
    .filter((d) => targetsOf(d).length > 0)
    .sort((a, b) => targetsOf(b).length - targetsOf(a).length)[0];
  if (!db) return;
  markArmyUsed(s, player, KILLER_OF_KINGS_ID);
  for (const target of targetsOf(db)) {
    if (target.status !== 'battlefield') continue;
    const dice = roll2D6(ctx);
    ctx.events.push({
      t: 'roll',
      player,
      label: `Killer of Kings on ${target.name}`,
      dice: [...dice],
    });
    const manifestation = target.isManifestation || profileOf(scenario, target).isManifestation;
    if (!manifestation && dice[0] + dice[1] <= profileOf(scenario, target).health) continue;
    if (manifestation) destroyUnit(ctx, target, 'Killer of Kings');
    else slayOneModel(ctx, target, 'Killer of Kings');
  }
}

registerAbility({
  id: DESECRATING_BLOOD_RUNES_ID,
  name: 'Desecrating Blood Runes',
  kind: 'activated',
  bsdata: true,
});

interface RunePlace {
  kind: 'objective' | 'terrain';
  id: string;
  name: string;
}

/** The objectives and terrain features within the Ritualist's combat range. */
export function runePlaces(scenario: Scenario, state: GameState, unit: UnitState): RunePlace[] {
  const fps = unitFootprints(scenario, unit);
  const out: RunePlace[] = [];
  activeObjectives(scenario, state).forEach((o, i) => {
    if (fps.some((fp) => footprintToPoint(fp, o.x, o.y) - OBJECTIVE_MARKER_RADIUS <= COMBAT_RANGE))
      out.push({ kind: 'objective', id: o.id, name: `Objective ${i + 1}` });
  });
  for (const f of terrainFeatures(scenario, state)) {
    const near = f.unit
      ? f.unit.id !== unit.id && unitsWithin(scenario, unit, f.unit, COMBAT_RANGE)
      : !!f.polygon && fps.some((fp) => footprintDistanceToPolygon(fp, f.polygon!) <= COMBAT_RANGE);
    if (near) out.push({ kind: 'terrain', id: f.id, name: f.name });
  }
  return out;
}

/** The footprints of a rune place, to measure "wholly within 12"" from. */
function runeFootprints(scenario: Scenario, state: GameState, place: RunePlace): Footprint[] {
  if (place.kind === 'objective') {
    const o = activeObjectives(scenario, state).find((x) => x.id === place.id);
    return o ? [{ kind: 'circle', cx: o.x, cy: o.y, r: OBJECTIVE_MARKER_RADIUS }] : [];
  }
  const f = terrainFeatures(scenario, state).find((x) => x.id === place.id);
  if (!f) return [];
  if (f.unit) return unitFootprints(scenario, f.unit);
  if (!f.polygon || f.polygon.length === 0) return [];
  const cx = f.polygon.reduce((a, p) => a + p[0], 0) / f.polygon.length;
  const cy = f.polygon.reduce((a, p) => a + p[1], 0) / f.polygon.length;
  return [{ kind: 'polygon', cx, cy, rotation: 0, outline: f.polygon }];
}

/** Desecrating Blood Runes: +1 to wound for Bloodbound combat attacks wholly within 12" of a rune. */
function underRunes(scenario: Scenario, state: GameState, attacker: UnitState): boolean {
  if (!isBloodbound(scenario, attacker)) return false;
  return (state.effects ?? []).some((e) => {
    if (e.id !== DESECRATING_BLOOD_RUNES_ID || e.owner !== attacker.owner) return false;
    const place = e.data as unknown as RunePlace | undefined;
    if (!place) return false;
    const fps = runeFootprints(scenario, state, place);
    return (
      fps.length > 0 &&
      unitFootprints(scenario, attacker).every((fp) => footprintWhollyWithin(fp, fps, RUNES_RANGE))
    );
  });
}

function runesOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'movement')) return [];
  if (!profileOf(scenario, unit).abilities.some((a) => a.id === DESECRATING_BLOOD_RUNES_ID)) {
    return [];
  }
  if (usedThisBattle(state, unit.owner, DESECRATING_BLOOD_RUNES_ID)) return [];
  if (runePlaces(scenario, state, unit).length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: DESECRATING_BLOOD_RUNES_ID,
      name: 'Desecrating Blood Runes',
      kind: 'activated',
      targets: [],
    },
  ];
}

export function useRunes(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (!unit || runesOption(ctx.scenario, ctx.s, unit, decision).length === 0) {
    illegal('Desecrating Blood Runes cannot be used now.');
  }
  markUsedThisBattle(ctx.s, unit.owner, DESECRATING_BLOOD_RUNES_ID);
  const places = runePlaces(ctx.scenario, ctx.s, unit);
  const best = places.find((p) => p.kind === 'objective') ?? places[0]!;
  pushPackChoice(ctx, {
    packId: KHORNE_PACK_ID,
    player: unit.owner,
    key: RUNES_KEY,
    title: 'Desecrating Blood Runes',
    prompt:
      'Pick an objective or terrain feature in combat range: for the rest of the battle, friendly Bloodbound units wholly within 12" of it have +1 to wound with their combat attacks.',
    options: places.map((p) => ({ id: `${p.kind}|${p.id}`, label: p.name })),
    min: 1,
    max: 1,
    defaults: [`${best.kind}|${best.id}`],
    data: { unit: unit.id },
  });
}

export function placeRunes(ctx: Ctx, unitId: string, pick: string): void {
  const unit = ctx.s.units[unitId];
  if (!unit) return;
  const place = runePlaces(ctx.scenario, ctx.s, unit).find((p) => `${p.kind}|${p.id}` === pick);
  if (!place) illegal('Desecrating Blood Runes: pick an objective or terrain feature in range.');
  addEffect(ctx.s, {
    id: DESECRATING_BLOOD_RUNES_ID,
    name: 'Desecrating Blood Runes',
    sourceUnit: unit.id,
    targetUnit: titheTarget(unit.owner),
    owner: unit.owner,
    expires: 'battle',
    data: { ...place },
  });
  note(ctx, `Desecrating Blood Runes: ${place.name} is desecrated for the rest of the battle.`);
}

/** The BK6 "Any Combat Phase" abilities for the start-of-combat window. */
function bk6CombatOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  const out: ReactionOption[] = [];
  if (state.phase !== 'combat') return out;
  if (state.active === player && !armyUsed(state, player, BRING_ME_THEIR_SKULL_ID)) {
    for (const lord of withAbility(scenario, state, player, BRING_ME_THEIR_SKULL_ID)) {
      const targets = bringMeTargets(scenario, state, lord);
      if (targets.length === 0) continue;
      out.push({
        ability: 'pack',
        abilityId: BRING_ME_THEIR_SKULL_ID,
        name: "'Bring Me Their Skull!'",
        unit: lord.id,
        cost: 0,
        targets: targets.map((t) => t.id),
      });
    }
  }
  if (!usedThisBattle(state, player, RAGE_OF_KHORNE_ID)) {
    const sec = withAbility(scenario, state, player, RAGE_OF_KHORNE_ID)[0];
    if (sec) {
      out.push({
        ability: 'pack',
        abilityId: RAGE_OF_KHORNE_ID,
        name: 'Rage of Khorne',
        unit: sec.id,
        cost: 0,
      });
    }
  }
  if (!armyUsed(state, player, BONE_CRUSHING_STRIKES_ID)) {
    for (const g of withAbility(scenario, state, player, BONE_CRUSHING_STRIKES_ID)) {
      const targets = combatTargets(scenario, state, g);
      if (targets.length === 0) continue;
      out.push({
        ability: 'pack',
        abilityId: BONE_CRUSHING_STRIKES_ID,
        name: 'Bone-crushing Strikes',
        unit: g.id,
        cost: 0,
        targets: targets.map((t) => t.id),
      });
    }
  }
  return out;
}

export function useBringMe(ctx: Ctx, lordId: string, targetId: string | undefined): void {
  const lord = ctx.s.units[lordId];
  const option = lord
    ? bk6CombatOptions(ctx.scenario, ctx.s, lord.owner).find(
        (o) => o.abilityId === BRING_ME_THEIR_SKULL_ID && o.unit === lord.id,
      )
    : undefined;
  if (!lord || !option || !targetId || !option.targets?.includes(targetId)) {
    illegal("'Bring Me Their Skull!': pick another Bloodbound Infantry Hero wholly within 12\".");
  }
  const target = ctx.s.units[targetId]!;
  markArmyUsed(ctx.s, lord.owner, BRING_ME_THEIR_SKULL_ID);
  strikeEffect(ctx.s, BRING_ME_EFFECT_ID, "'Bring Me Their Skull!'", lord, target);
  note(ctx, `'Bring Me Their Skull!': ${target.name} has Strike-first this turn.`);
}

/** The army's "Any Hero Phase" and "Any Charge Phase" abilities in the opponent's turn. */
function bk6EndOfPhaseOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (state.active === player) return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    const sacrifice = sacrificeTargets(scenario, state, u);
    if (sacrifice.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: BLOOD_SACRIFICE_ID,
        name: 'Blood Sacrifice',
        unit: u.id,
        cost: 0,
        targets: sacrifice.map((t) => t.id),
      });
    }
    const id = slaughterousIdOf(scenario, u);
    const charge = slaughterousTargets(scenario, state, u);
    if (id && charge.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: id,
        name: 'Slaughterous Charge',
        unit: u.id,
        cost: 0,
        targets: charge.map((t) => t.id),
      });
    }
  }
  return out;
}

// ─── BK6b: Bloodbound units ───────────────────────────────────────────────────────

export const BLOOD_FOR_THE_BLOOD_GOD_REAVERS_ID = 'c6f2-92f-f1cb-2771';
export const NO_RESPITE_ID = '17ba-6833-2266-6f7c';
export const ONLY_THE_WORTHY_ID = 'c5b1-5cf9-4359-0b23';
export const TRIAL_OF_SKULLS_ID = 'a9bf-ea6e-83aa-b00a';
export const BLOODFURY_ID = 'b2c9-c7f6-dea1-637f';
export const CRIMSON_HAZE_ID = '96b0-b748-91d7-118d';
export const HORRIFIC_PREDATORS_ID = '53b4-20b2-dde4-d0c9';
export const FEAST_UPON_THEIR_BONES_ID = '26-4c15-b65b-fdc';
export const SLAUGHTEROUS_CHARGE_SKULLCRUSHERS_ID = '4b5a-9b7e-b4db-9407';
const CRIMSON_HAZE_AURA_ID = `${CRIMSON_HAZE_ID}:aura`;
const HORRIFIC_EFFECT_ID = `${HORRIFIC_PREDATORS_ID}:commands`;
const FEAST_EFFECT_ID = `${FEAST_UPON_THEIR_BONES_ID}:control`;

const NO_RESPITE_WARD = 5;
const TRIAL_OF_SKULLS_BONUS = 8;
const CRIMSON_HAZE_RANGE = 12;
const HORRIFIC_ROLL = 3;
const FEAST_CONTROL = 3;
const BLOODFURY_RANGE = 3;
const BLOODFURY_KEY = 'khorneBloodfury';

SLAUGHTEROUS_IDS.push(SLAUGHTEROUS_CHARGE_SKULLCRUSHERS_ID);
registerAbility({
  id: SLAUGHTEROUS_CHARGE_SKULLCRUSHERS_ID,
  name: 'Slaughterous Charge',
  kind: 'activated',
  bsdata: true,
});

registerAbility({
  id: BLOOD_FOR_THE_BLOOD_GOD_REAVERS_ID,
  name: 'Blood for the Blood God!',
  kind: 'passive',
  bsdata: true,
  // +1 Rend to its melee weapons if it charged this turn.
  weaponFor: (unit, weapon) =>
    unit.charged && weapon.kind === 'melee' ? { ...weapon, rend: weapon.rend + 1 } : weapon,
});

registerAbility({
  id: NO_RESPITE_ID,
  name: 'No Respite',
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit, scenario, state) =>
    contestsUncontrolled(scenario, state, unit, unit.owner) ? { ward: NO_RESPITE_WARD } : {},
});

/** Only the Worthy: the number of models in the unit that are slain now (I423). */
export const slainModels = (unit: UnitState): number => unit.models.filter((m) => !m.alive).length;

registerAbility({
  id: ONLY_THE_WORTHY_ID,
  name: 'Only the Worthy',
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit) => (slainModels(unit) >= 1 ? { chargeRollModifier: 1 } : {}),
  offenceModifiers: (self, sit) => {
    if (sit.mode !== 'fight') return [];
    const slain = slainModels(self);
    const out: Modifier[] = [];
    if (slain >= 4) out.push({ stat: 'hit', value: 1, source: 'Only the Worthy' });
    if (slain >= 8) out.push({ stat: 'wound', value: 1, source: 'Only the Worthy' });
    return out;
  },
  weaponFor: (unit, weapon) =>
    slainModels(unit) >= 16 && weapon.kind === 'melee'
      ? {
          ...weapon,
          attacks: {
            ...weapon.attacks,
            n: weapon.attacks.n * 2,
            plus: weapon.attacks.plus * 2,
          },
        }
      : weapon,
  critOn: (self, sit) => (sit.mode === 'fight' && slainModels(self) >= 16 ? 5 : undefined),
});

registerAbility({
  id: TRIAL_OF_SKULLS_ID,
  name: 'Trial of Skulls',
  kind: 'passive',
  bsdata: true,
  controlScoreBonus: (unit, scenario, state) =>
    inCombat(scenario, state, unit) ? TRIAL_OF_SKULLS_BONUS : 0,
});

registerAbility({ id: CRIMSON_HAZE_ID, name: 'Crimson Haze', kind: 'passive', bsdata: true });
registerAbility({
  id: CRIMSON_HAZE_AURA_ID,
  name: 'Crimson Haze',
  kind: 'passive',
  // +1 Attacks once, however many Wrathmongers units qualify (I424); not Companion weapons (I9).
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner &&
    weapon.kind === 'melee' &&
    !isCompanion(weapon) &&
    crimsonHaze(scenario, state, unit)
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

/** Crimson Haze: a friendly Wrathmongers unit in combat has `unit` wholly within 12". */
export function crimsonHaze(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield' || !isBloodbound(scenario, unit)) return false;
  if (hasAbilityId(scenario, unit, CRIMSON_HAZE_ID)) return false;
  return withAbility(scenario, state, unit.owner, CRIMSON_HAZE_ID).some(
    (w) => inCombat(scenario, state, w) && unitWhollyWithin(scenario, w, unit, CRIMSON_HAZE_RANGE),
  );
}

const hasAbilityId = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  profileOf(scenario, unit).abilities.some((a) => a.id === id);

/** Lays Crimson Haze's army effect once the army has Wrathmongers (any unit can arrive later). */
function layCrimsonHaze(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (withAbility(scenario, s, player, CRIMSON_HAZE_ID).length === 0) return;
  if ((s.effects ?? []).some((e) => e.id === CRIMSON_HAZE_AURA_ID && e.owner === player)) return;
  addEffect(s, {
    id: CRIMSON_HAZE_AURA_ID,
    name: 'Crimson Haze',
    sourceUnit: titheTarget(player),
    targetUnit: titheTarget(player),
    owner: player,
    expires: 'battle',
  });
}

registerAbility({
  id: HORRIFIC_PREDATORS_ID,
  name: 'Horrific Predators',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: HORRIFIC_EFFECT_ID,
  name: 'Horrific Predators',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { cannotUseCommands: true } : {}),
});

/** The BK6b "Any Combat Phase" abilities for the start-of-combat window. */
function bk6bCombatOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (state.phase !== 'combat' || armyUsed(state, player, HORRIFIC_PREDATORS_ID)) return [];
  const out: ReactionOption[] = [];
  for (const k of withAbility(scenario, state, player, HORRIFIC_PREDATORS_ID)) {
    const targets = combatTargets(scenario, state, k);
    if (targets.length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: HORRIFIC_PREDATORS_ID,
      name: 'Horrific Predators',
      unit: k.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  return out;
}

export function useHorrificPredators(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit
    ? bk6bCombatOptions(ctx.scenario, ctx.s, unit.owner).find((o) => o.unit === unit.id)
    : undefined;
  if (!unit || !option || !targetId || !option.targets?.includes(targetId)) {
    illegal('Horrific Predators: pick an enemy unit in combat with this unit.');
  }
  const target = ctx.s.units[targetId]!;
  markArmyUsed(ctx.s, unit.owner, HORRIFIC_PREDATORS_ID);
  const roll = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Horrific Predators on ${target.name}`,
    dice: [roll],
  });
  if (roll < HORRIFIC_ROLL) return;
  addEffect(ctx.s, {
    id: HORRIFIC_EFFECT_ID,
    name: 'Horrific Predators',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Horrific Predators: ${target.name} cannot use commands for the rest of the turn.`);
}

registerAbility({
  id: FEAST_UPON_THEIR_BONES_ID,
  name: 'Feast Upon Their Bones',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: FEAST_EFFECT_ID,
  name: 'Feast Upon Their Bones',
  kind: 'passive',
  // -3 to the control scores of enemy non-Monster units in combat with the Khorgorath.
  effectAuraControlScoreBonus: (eff, unit, scenario, state) => {
    const k = state.units[eff.sourceUnit];
    return k &&
      k.status === 'battlefield' &&
      unit.owner !== eff.owner &&
      !hasKeyword(scenario, unit, 'MONSTER') &&
      enemiesInCombat(scenario, state, k).some((e) => e.id === unit.id)
      ? -FEAST_CONTROL
      : 0;
  },
});

/** Feast Upon Their Bones, End of Any Turn: used for you by each Khorgorath in combat (I425). */
function useFeast(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const k of withAbility(scenario, s, player, FEAST_UPON_THEIR_BONES_ID)) {
    if (!inCombat(scenario, s, k)) continue;
    addEffect(s, {
      id: FEAST_EFFECT_ID,
      name: 'Feast Upon Their Bones',
      sourceUnit: k.id,
      targetUnit: k.id,
      owner: player,
      expires: 'turn',
    });
    note(
      ctx,
      `Feast Upon Their Bones: enemy units in combat with ${k.name} have -3 control score.`,
    );
  }
}

registerAbility({ id: BLOODFURY_ID, name: 'Bloodfury', kind: 'activated', bsdata: true });

interface BloodfuryPick {
  wrath: UnitState;
  enemy: UnitState;
  model: number;
}

/** Bloodfury's targets: visible enemy models within 3" of a Wrathmongers unit. */
export function bloodfuryTargets(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): BloodfuryPick[] {
  const out: BloodfuryPick[] = [];
  for (const wrath of withAbility(scenario, state, player, BLOODFURY_ID)) {
    const fps = unitFootprints(scenario, wrath);
    for (const enemy of unitsOf(state, opponent(player))) {
      if (isFactionTerrainUnit(scenario, enemy) || !isUnitVisible(scenario, state, wrath, enemy)) {
        continue;
      }
      if (!profileOf(scenario, enemy).weapons.some((w) => w.kind === 'melee')) continue;
      enemy.models.forEach((m, i) => {
        if (!m.alive) return;
        const fp = modelFootprint(scenario, enemy, i);
        if (fps.some((f) => footprintGap(f, fp) <= BLOODFURY_RANGE + DIST_EPS)) {
          out.push({ wrath, enemy, model: i });
        }
      });
    }
  }
  return out;
}

/** The units the opponent can pick: visible units of their army within 3" of the target model. */
export function bloodfuryVictims(
  scenario: Scenario,
  state: GameState,
  enemy: UnitState,
  model: number,
): UnitState[] {
  const fp = modelFootprint(scenario, enemy, model);
  return unitsOf(state, enemy.owner).filter(
    (u) =>
      u.id === enemy.id ||
      (!isFactionTerrainUnit(scenario, u) &&
        isUnitVisible(scenario, state, enemy, u) &&
        unitFootprints(scenario, u).some((f) => footprintGap(f, fp) <= BLOODFURY_RANGE + DIST_EPS)),
  );
}

/** Expected damage of one model of `attacker` with `weapon` on `target`. */
const oneModelDamage = (
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  model: number,
  target: UnitState,
  weapon: Weapon,
): number =>
  expectedWeaponDamage(
    scenario,
    state,
    attacker,
    target,
    usedWeapon(scenario, state, attacker, weapon),
    'fight',
    [model],
  );

/**
 * Bloodfury, End of Any Turn: used for you (I426). The target model is the one whose best melee
 * weapon would do the most damage to its own unit; that weapon is picked if you win the roll-off.
 */
function useBloodfury(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (armyUsed(s, player, BLOODFURY_ID)) return;
  const picks = bloodfuryTargets(scenario, s, player);
  if (picks.length === 0) return;
  const scored = picks.map((p) => {
    const weapons = profileOf(scenario, p.enemy).weapons.filter((w) => w.kind === 'melee');
    const rated = weapons.map((w) => ({
      w,
      dmg: oneModelDamage(scenario, s, p.enemy, p.model, p.enemy, w),
    }));
    const best = [...rated].sort((a, b) => b.dmg - a.dmg)[0]!;
    return { ...p, weapon: best.w, dmg: best.dmg };
  });
  const pick = [...scored].sort((a, b) => b.dmg - a.dmg)[0]!;
  markArmyUsed(s, player, BLOODFURY_ID);
  // Both players roll off; a tie is rolled again (I426).
  let mine = 0;
  let theirs = 0;
  while (mine === theirs) {
    mine = rollD6(ctx);
    theirs = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: 'Bloodfury roll-off', dice: [mine, theirs] });
  }
  if (mine < theirs) {
    note(ctx, `Bloodfury: ${pick.wrath.name} lost the roll-off.`);
    return;
  }
  askBloodfury(ctx, player, pick.enemy, pick.model, pick.weapon);
}

/** The other player picks who `model` of `enemy` attacks; with one choice it attacks at once. */
function askBloodfury(
  ctx: Ctx,
  player: PlayerId,
  enemy: UnitState,
  model: number,
  weapon: Weapon,
): void {
  const { scenario, s } = ctx;
  const victims = bloodfuryVictims(scenario, s, enemy, model);
  if (victims.length === 0) return;
  const least = [...victims].sort(
    (a, b) =>
      oneModelDamage(scenario, s, enemy, model, a, weapon) -
      oneModelDamage(scenario, s, enemy, model, b, weapon),
  )[0]!;
  const data = { unit: enemy.id, model, weapon: weapon.id };
  if (victims.length === 1) {
    resolveBloodfury(ctx, data.unit, data.model, data.weapon, least.id);
    return;
  }
  pushPackChoice(ctx, {
    packId: KHORNE_PACK_ID,
    player: opponent(player),
    key: BLOODFURY_KEY,
    title: 'Bloodfury',
    prompt: `A model from ${enemy.name} must attack with its ${weapon.name}: pick a visible unit of your army within 3" of it to be attacked (it can be its own unit).`,
    options: victims.map((u) => ({ id: u.id, label: u.name })),
    min: 1,
    max: 1,
    defaults: [least.id],
    data,
  });
}

/** Resolves Bloodfury's combat attacks: one model of `unitId` with `weaponId` on `victimId`. */
export function resolveBloodfury(
  ctx: Ctx,
  unitId: string,
  model: number,
  weaponId: string,
  victimId: string,
): void {
  const { scenario, s } = ctx;
  const attacker = s.units[unitId];
  const victim = s.units[victimId];
  const base = attacker
    ? profileOf(scenario, attacker).weapons.find((w) => w.id === weaponId)
    : undefined;
  if (!attacker || !victim || !base || attacker.status !== 'battlefield') return;
  if (!attacker.models[model]?.alive) return;
  if (!bloodfuryVictims(scenario, s, attacker, model).some((u) => u.id === victim.id)) {
    // The question was asked before other end-of-turn abilities were answered, and one of them
    // destroyed or moved the unit: ask again with the units within 3" now.
    askBloodfury(ctx, opponent(attacker.owner), attacker, model, base);
    return;
  }
  const weapon = usedWeapon(scenario, s, attacker, base);
  const champion = profileOf(scenario, attacker).models[model]?.champion ? 1 : 0;
  const attacks = rollAttackCount(ctx.rng, weapon, 1, champion);
  const mods = weaponMods(scenario, s, attacker, victim, weapon, 'fight');
  const tp = profileOf(scenario, victim);
  const ward = effectiveWard(scenario, s, victim) ?? null;
  const roll = rollAttackSequence(ctx.rng, {
    weapon,
    attacks,
    mods,
    target: saveCannotFail({ save: tp.save, ward }, scenario, s, victim),
    critOn: critOnOf(scenario, s, { attacker, target: victim, weapon, mode: 'fight' }),
  });
  const warded = rollWard(
    ctx.rng,
    roll.damage + roll.mortal,
    ward,
    wardRollModifier(scenario, s, victim),
  );
  note(
    ctx,
    `Bloodfury: ${attacker.name} attacks ${victim.name} with its ${weapon.name} (${attacks} attacks, ${warded.taken} damage).`,
  );
  if (warded.taken > 0) allocateDamage(ctx, victim, warded.taken, 'Bloodfury');
}

// ─── BK6c: daemon heroes, daemon units and the Skull Cannon ──────────────────────

export const THE_BLOOD_MUST_FLOW_ID = 'c54d-2571-272f-79b3';
export const SLAUGHTEROUS_CHARGE_SKULLMASTER_ID = '15b3-5960-41e5-9a52';
export const HERALD_OF_TRAMPLING_DEATH_ID = 'ca97-fd3e-772d-e23b';
export const BLOOD_MARKED_ID = '12d0-7ad0-b5ee-4012';
export const OFFERING_OF_BLOOD_ID = 'de94-f06a-2944-2c47';
export const CEASELESS_VIOLENCE_ID = '387f-a46e-145c-3e6c';
export const DRAWN_TO_SLAUGHTER_ID = 'edf4-7ea0-4726-ad35';
export const CRUSHING_ONSLAUGHT_ID = 'a25a-83c-23a5-d4c9';
export const HUNTERS_OF_MYSTICS_ID = 'ad19-7141-651d-26b9';
/** Beast (Flesh Hounds) shares its BSData id, and its definition, with the Ogor Mawtribes' Beast. */
export const FLESH_HOUNDS_BEAST_ID = BEAST_ID;
export const GRUESOME_BOMBARDMENT_ID = '88b9-89a9-cb26-7e69';
export const GRIND_THEIR_BONES_ID = '186d-bc82-3631-6bba';
const FLOW_HIT_ID = `${THE_BLOOD_MUST_FLOW_ID}:hit`;
const HUNTERS_BAR_ID = `${HUNTERS_OF_MYSTICS_ID}:ritual`;
const CRUSHING_THROUGH_ID = `${CRUSHING_ONSLAUGHT_ID}:through`;
const CRUSHING_PILE_IN_ID = `${CRUSHING_ONSLAUGHT_ID}:pileIn`;
const GRUESOME_EFFECT_ID = `${GRUESOME_BOMBARDMENT_ID}:control`;

const FLOW_KEY = 'khorneBloodMustFlow';
const BLOOD_MARKED_WARD = 4;
const OFFERING_REACH = 3;
const OFFERING_DAMAGE = 3;
const OFFERING_MAX_POWER = 2;
const CEASELESS_MOVE = 3;
const DRAWN_RANGE = 12;
const DRAWN_IN_COMBAT = 3;
const CRUSHING_ROLL = 8;
const HUNTERS_RANGE = 12;
const GRUESOME_CONTROL = 3;

/** A unit of the warscroll `name` (its variants included: Bloodletters (Scourge of Aqshy)). */
const isNamed = (scenario: Scenario, unit: UnitState, name: string): boolean =>
  profileOf(scenario, unit).name.startsWith(name);

const frameMentions = (frame: unknown, id: string): boolean => {
  const f = frame as { unit?: unknown; attacker?: unknown };
  return f.unit === id || f.attacker === id;
};

/** Returns up to `n` slain models to `unit`; how many came back. */
function returnSlain(ctx: Ctx, unit: UnitState, n: number): number {
  if (unit.status !== 'battlefield' || healingPrevented(ctx.s, unit, ctx.scenario)) return 0;
  const dead = unit.models.flatMap((m, i) => (m.alive ? [] : [i])).slice(0, modelRoom(unit));
  let back = 0;
  for (const i of dead.slice(0, n)) {
    const at = returnPosition(ctx.scenario, ctx.s, unit, i);
    if (!at) break;
    Object.assign(unit.models[i]!, at, { alive: true });
    back++;
  }
  return back;
}

// The Blood Must Flow (Bloodmaster), Reaction: you declared a Fight ability for this unit. Asked
// as soon as the Bloodmaster is picked to fight; the Bloodletters fight once nothing of its fight
// is left on the stack (I427).

registerAbility({
  id: THE_BLOOD_MUST_FLOW_ID,
  name: 'The Blood Must Flow',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: FLOW_HIT_ID,
  name: 'The Blood Must Flow',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.mode === 'fight'
      ? [{ stat: 'hit', value: 1, source: 'The Blood Must Flow' }]
      : [],
});

/** The Blood Must Flow's targets: friendly Bloodletters within the Bloodmaster's combat range. */
export function flowTargets(scenario: Scenario, state: GameState, master: UnitState): UnitState[] {
  if (master.status !== 'battlefield') return [];
  return rawEligibleFighters(scenario, state, master.owner).filter(
    (u) =>
      u.id !== master.id &&
      !u.fought &&
      isNamed(scenario, u, 'Bloodletters') &&
      unitsWithin(scenario, master, u, COMBAT_RANGE),
  );
}

function askFlow(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'combat') return;
  for (const master of withAbility(scenario, s, player, THE_BLOOD_MUST_FLOW_ID)) {
    const asked = readState(s, player).flowAsked;
    const ids = asked?.turn === turnKey(s) ? asked.ids : [];
    if (!master.fought || ids.includes(master.id)) continue;
    // Just declared: its pile-in or its targets are still waiting.
    if (
      !s.stack.some((f) => (f.t === 'place' || f.t === 'targets') && frameMentions(f, master.id))
    ) {
      continue;
    }
    stateOf(s, player).flowAsked = { turn: turnKey(s), ids: [...ids, master.id] };
    const targets = flowTargets(scenario, s, master);
    if (targets.length === 0) continue;
    pushPackChoice(ctx, {
      packId: KHORNE_PACK_ID,
      player,
      key: FLOW_KEY,
      title: 'The Blood Must Flow',
      prompt: `Pick a friendly Bloodletters unit within ${master.name}'s combat range: it fights straight after ${master.name}, and both add 1 to hit rolls for their combat attacks for the rest of the turn.`,
      options: targets.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [targets[0]!.id],
      data: { unit: master.id },
    });
  }
}

export function answerFlow(ctx: Ctx, player: PlayerId, masterId: string, ids: string[]): void {
  const master = ctx.s.units[masterId];
  const target = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (!master || !target) return;
  if (!flowTargets(ctx.scenario, ctx.s, master).some((u) => u.id === target.id)) {
    illegal('The Blood Must Flow: pick a friendly Bloodletters unit within combat range.');
  }
  stateOf(ctx.s, player).flow = { master: master.id, target: target.id };
  for (const u of [master, target]) {
    addEffect(ctx.s, {
      id: FLOW_HIT_ID,
      name: 'The Blood Must Flow',
      sourceUnit: master.id,
      targetUnit: u.id,
      owner: player,
      expires: 'turn',
    });
  }
  note(ctx, `The Blood Must Flow: ${target.name} will fight straight after ${master.name}.`);
}

/** Once the Bloodmaster's Fight ability is resolved, the Bloodletters fight. */
function resolveFlow(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const pick = readState(s, player).flow;
  if (!pick) return;
  if (s.phase === 'combat' && s.stack.some((f) => frameMentions(f, pick.master))) return;
  delete stateOf(s, player).flow;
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
  note(ctx, `The Blood Must Flow: ${target.name} fights next.`);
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

// Slaughterous Charge (Skullmaster), Any Charge Phase: as the Lord on Juggernaut's.

registerAbility({
  id: SLAUGHTEROUS_CHARGE_SKULLMASTER_ID,
  name: 'Slaughterous Charge',
  kind: 'activated',
  bsdata: true,
});
SLAUGHTEROUS_IDS.push(SLAUGHTEROUS_CHARGE_SKULLMASTER_ID);

// Herald of Trampling Death (Skullmaster), Once Per Battle, Any Charge Phase.

registerAbility({
  id: HERALD_OF_TRAMPLING_DEATH_ID,
  name: 'Herald of Trampling Death',
  kind: 'activated',
  bsdata: true,
  // Charge (+1 Damage) on the weapons of the Skullmaster and the Bloodcrushers; not Companion
  // weapons (I9, I428).
  effectWeaponFor: (eff, unit, weapon) =>
    (unit.id === eff.sourceUnit || unit.id === eff.targetUnit) &&
    !isCompanion(weapon) &&
    !weapon.abilities.some((a) => a.t === 'chargeDamage')
      ? {
          ...weapon,
          abilities: [...weapon.abilities, { t: 'chargeDamage', value: 1 }],
          abilityText: [...weapon.abilityText, 'Charge (+1 Damage)'],
        }
      : weapon,
});

/** Herald of Trampling Death's targets: friendly Bloodcrushers within the Skullmaster's combat range. */
export function tramplingTargets(
  scenario: Scenario,
  state: GameState,
  herald: UnitState,
): UnitState[] {
  if (state.phase !== 'charge' || herald.status !== 'battlefield') return [];
  if (!hasAbilityId(scenario, herald, HERALD_OF_TRAMPLING_DEATH_ID)) return [];
  if (usedThisBattle(state, herald.owner, HERALD_OF_TRAMPLING_DEATH_ID)) return [];
  return unitsOf(state, herald.owner).filter(
    (u) =>
      u.id !== herald.id &&
      isNamed(scenario, u, 'Bloodcrushers') &&
      unitsWithin(scenario, herald, u, COMBAT_RANGE),
  );
}

export function useTrampling(ctx: Ctx, heraldId: string, targetId: string | undefined): void {
  const herald = ctx.s.units[heraldId];
  const target = herald
    ? tramplingTargets(ctx.scenario, ctx.s, herald).find((u) => u.id === targetId)
    : undefined;
  if (!herald || !target) {
    illegal('Herald of Trampling Death: pick a friendly Bloodcrushers unit within combat range.');
  }
  markUsedThisBattle(ctx.s, herald.owner, HERALD_OF_TRAMPLING_DEATH_ID);
  addEffect(ctx.s, {
    id: HERALD_OF_TRAMPLING_DEATH_ID,
    name: 'Herald of Trampling Death',
    sourceUnit: herald.id,
    targetUnit: target.id,
    owner: herald.owner,
    expires: 'turn',
  });
  note(
    ctx,
    `Herald of Trampling Death: the weapons of ${herald.name} and ${target.name} have Charge (+1 Damage) this turn.`,
  );
}

// Blood Marked (Herald on Blood Throne), Passive: Ward (4+) against spells and manifestations.

registerAbility({
  id: BLOOD_MARKED_ID,
  name: 'Blood Marked',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ spellWard: BLOOD_MARKED_WARD }),
});

// Offering of Blood (Herald on Blood Throne), Once Per Turn (Army), Your Hero Phase.

registerAbility({
  id: OFFERING_OF_BLOOD_ID,
  name: 'Offering of Blood',
  kind: 'activated',
  bsdata: true,
});

/** The power level Offering of Blood would add to `herald` now (0 at the maximum of 2). */
export function offeringBonus(scenario: Scenario, herald: UnitState): number {
  const p = profileOf(scenario, herald);
  const level =
    Math.max(p.wizard ?? 0, priestLevelOf(scenario, herald)) + (herald.powerLevelBonus ?? 0);
  return Math.max(0, Math.min(1, OFFERING_MAX_POWER - level));
}

/** Offering of Blood's targets: other friendly units within 3" of the Herald (I429). */
export function offeringTargets(
  scenario: Scenario,
  state: GameState,
  herald: UnitState,
): UnitState[] {
  if (state.phase !== 'hero' || state.active !== herald.owner) return [];
  if (herald.status !== 'battlefield' || !hasAbilityId(scenario, herald, OFFERING_OF_BLOOD_ID)) {
    return [];
  }
  if (armyUsed(state, herald.owner, OFFERING_OF_BLOOD_ID)) return [];
  return unitsOf(state, herald.owner).filter(
    (u) =>
      u.id !== herald.id &&
      isArmyUnit(scenario, u) &&
      unitsWithin(scenario, herald, u, OFFERING_REACH),
  );
}

function offeringOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'hero')) return [];
  const targets = offeringTargets(scenario, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: OFFERING_OF_BLOOD_ID,
      name: 'Offering of Blood',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useOffering(ctx: Ctx, heraldId: string, targetId: string | undefined): void {
  const herald = ctx.s.units[heraldId];
  const target = herald
    ? offeringTargets(ctx.scenario, ctx.s, herald).find((u) => u.id === targetId)
    : undefined;
  if (!herald || !target) illegal('Offering of Blood: pick another friendly unit within 3".');
  markArmyUsed(ctx.s, herald.owner, OFFERING_OF_BLOOD_ID);
  const bonus = offeringBonus(ctx.scenario, herald);
  // Damage points with no ward rolls.
  allocateDamage(ctx, target, OFFERING_DAMAGE, 'Offering of Blood');
  if (bonus <= 0) {
    note(ctx, `Offering of Blood: ${herald.name}'s power level is already 2.`);
    return;
  }
  herald.powerLevelBonus = (herald.powerLevelBonus ?? 0) + bonus;
  const st = stateOf(ctx.s, herald.owner);
  st.offering = [...(st.offering ?? []), { unit: herald.id, bonus }];
  note(ctx, `Offering of Blood: ${herald.name} has 1 more power level this turn.`);
}

/** The end of the turn: Offering of Blood's power level goes. */
function endOffering(ctx: Ctx, player: PlayerId): void {
  const st = readState(ctx.s, player);
  if (!st.offering?.length) return;
  for (const o of st.offering) {
    const u = ctx.s.units[o.unit];
    if (!u) continue;
    const left = (u.powerLevelBonus ?? 0) - o.bonus;
    if (left > 0) u.powerLevelBonus = left;
    else delete u.powerLevelBonus;
  }
  delete stateOf(ctx.s, player).offering;
}

// Ceaseless Violence (Bloodletters), Once Per Turn (Army), Any Combat Phase: in the
// start-of-combat window (I114, I430).

registerAbility({
  id: CEASELESS_VIOLENCE_ID,
  name: 'Ceaseless Violence',
  kind: 'activated',
  bsdata: true,
});

export function useCeaseless(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  if (
    !unit ||
    !combatWindowOptions(ctx.scenario, ctx.s, unit.owner).some(
      (o) => o.abilityId === CEASELESS_VIOLENCE_ID && o.unit === unit.id,
    )
  ) {
    illegal('Ceaseless Violence: pick a Bloodletters unit in combat.');
  }
  markArmyUsed(ctx.s, unit.owner, CEASELESS_VIOLENCE_ID);
  stateOf(ctx.s, unit.owner).ceaseless = unit.id;
  note(ctx, `Ceaseless Violence: ${unit.name} can move 3", ending in combat.`);
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: CEASELESS_MOVE,
    dice: [],
    extraMove: true,
    throughCombat: true,
    endInCombat: true,
  });
}

function settleCeaseless(ctx: Ctx, player: PlayerId): void {
  const id = readState(ctx.s, player).ceaseless;
  if (!id || ctx.s.stack.some((f) => f.t === 'place' && f.unit === id)) return;
  delete stateOf(ctx.s, player).ceaseless;
}

// Drawn to Slaughter (Bloodletters (Scourge of Aqshy)), Once Per Turn (Army), Reaction to an
// 'Eruption of Fury' declared for a unit within 12": used for you (I431).

registerAbility({
  id: DRAWN_TO_SLAUGHTER_ID,
  name: 'Drawn to Slaughter',
  kind: 'activated',
  bsdata: true,
  onEruptionDeclared: (ctx, erupting, self) => drawnToSlaughter(ctx, erupting, self),
});

function drawnToSlaughter(ctx: Ctx, erupting: UnitState, self: UnitState): void {
  const { scenario, s } = ctx;
  if (armyUsed(s, self.owner, DRAWN_TO_SLAUGHTER_ID) || !self.models.some((m) => !m.alive)) return;
  if (erupting.status !== 'battlefield' || !unitsWithin(scenario, self, erupting, DRAWN_RANGE)) {
    return;
  }
  const engaged =
    erupting.owner !== self.owner &&
    enemiesInCombat(scenario, s, self).some((e) => e.id === erupting.id);
  const back = returnSlain(ctx, self, engaged ? DRAWN_IN_COMBAT : 1);
  if (back === 0) return;
  markArmyUsed(s, self.owner, DRAWN_TO_SLAUGHTER_ID);
  note(
    ctx,
    `Drawn to Slaughter: ${back} slain model${back === 1 ? '' : 's'} return${back === 1 ? 's' : ''} to ${self.name}.`,
  );
}

// Crushing Onslaught (Bloodcrushers), Passive: an unmodified charge roll of 8+ (I432).

registerAbility({
  id: CRUSHING_ONSLAUGHT_ID,
  name: 'Crushing Onslaught',
  kind: 'passive',
  bsdata: true,
  tracksPassedAcross: true,
});
registerAbility({
  id: CRUSHING_THROUGH_ID,
  name: 'Crushing Onslaught',
  kind: 'passive',
  effectPassesThroughEnemyModels: true,
});
registerAbility({
  id: CRUSHING_PILE_IN_ID,
  name: 'Crushing Onslaught',
  kind: 'passive',
  effectPreventsPileIn: true,
});

/**
 * After each action in the charge phase: a Bloodcrushers unit whose charge dice add up to 8+ can
 * pass through enemy models for the rest of the phase, and enemy Cavalry units it passes through
 * cannot pile in for the rest of the turn.
 */
function settleCrushing(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'charge') {
    if (readState(s, player).crushing) delete stateOf(s, player).crushing;
    return;
  }
  for (const f of s.stack) {
    if (f.t !== 'place' || f.reason !== 'charge') continue;
    const unit = s.units[f.unit];
    if (!unit || unit.owner !== player || !hasAbilityId(scenario, unit, CRUSHING_ONSLAUGHT_ID)) {
      continue;
    }
    if ((readState(s, player).crushing ?? []).some((c) => c.unit === unit.id)) continue;
    if (f.dice.reduce((a, b) => a + b, 0) < CRUSHING_ROLL) continue;
    const st = stateOf(s, player);
    st.crushing = [...(st.crushing ?? []), { unit: unit.id, before: unit.passedAcross ?? [] }];
    addEffect(s, {
      id: CRUSHING_THROUGH_ID,
      name: 'Crushing Onslaught',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: player,
      expires: 'phase',
    });
    note(ctx, `Crushing Onslaught: ${unit.name} can pass through enemy models this phase.`);
  }
  const crushing = readState(s, player).crushing;
  if (!crushing) return;
  stateOf(s, player).crushing = crushing.map((c) => {
    const unit = s.units[c.unit];
    const now = unit?.passedAcross ?? [];
    for (const id of now) {
      const e = s.units[id];
      if (
        c.before.includes(id) ||
        !e ||
        e.owner === player ||
        !hasKeyword(scenario, e, 'CAVALRY')
      ) {
        continue;
      }
      if (effectsOnUnit(s, e.id).some((x) => x.id === CRUSHING_PILE_IN_ID)) continue;
      addEffect(s, {
        id: CRUSHING_PILE_IN_ID,
        name: 'Crushing Onslaught',
        sourceUnit: c.unit,
        targetUnit: e.id,
        owner: player,
        expires: 'turn',
      });
      note(ctx, `Crushing Onslaught: ${e.name} cannot make pile-in moves this turn.`);
    }
    return { unit: c.unit, before: [...now] };
  });
}

// Hunters of Mystics (Flesh Hounds), Passive: enemy Wizards and Priests within 12".

registerAbility({
  id: HUNTERS_OF_MYSTICS_ID,
  name: 'Hunters of Mystics',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    unit.owner !== source.owner &&
    unit.status === 'battlefield' &&
    unitsWithin(scenario, source, unit, HUNTERS_RANGE)
      ? {
          miscastOnLowPair: 'Hunters of Mystics',
          chantFailsOnTwo: { name: 'Hunters of Mystics', barEffect: HUNTERS_BAR_ID },
        }
      : {},
});
registerAbility({
  id: HUNTERS_BAR_ID,
  name: 'Hunters of Mystics',
  kind: 'passive',
  effectBarsRitualPoints: true,
});

/** Beast (Flesh Hounds): the shared definition reads an effect laid on each Flesh Hounds unit. */
function layBeasts(ctx: Ctx, player: PlayerId): void {
  for (const u of withAbility(ctx.scenario, ctx.s, player, FLESH_HOUNDS_BEAST_ID)) {
    const has = effectsOnUnit(ctx.s, u.id).some((e) => e.id === FLESH_HOUNDS_BEAST_ID);
    // First of the Pack: Flesh Hounds wholly within 12" of Karanak ignore Beast.
    if (packLeads(ctx.scenario, ctx.s, u)) {
      if (has) {
        ctx.s.effects = (ctx.s.effects ?? []).filter(
          (e) => !(e.id === FLESH_HOUNDS_BEAST_ID && e.targetUnit === u.id),
        );
      }
      continue;
    }
    if (has) continue;
    addEffect(ctx.s, {
      id: FLESH_HOUNDS_BEAST_ID,
      name: 'Beast',
      sourceUnit: u.id,
      targetUnit: u.id,
      owner: player,
      expires: 'battle',
    });
  }
}

// Gruesome Bombardment (Skull Cannon), Passive: -3 control score for the rest of the turn.

registerAbility({
  id: GRUESOME_BOMBARDMENT_ID,
  name: 'Gruesome Bombardment',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: GRUESOME_EFFECT_ID,
  name: 'Gruesome Bombardment',
  kind: 'passive',
  effectControlScoreBonus: (eff, unit) => (unit.id === eff.targetUnit ? -GRUESOME_CONTROL : 0),
});

/** After each action: enemy units the Skull Cannon's shooting attacks allocated damage to. */
function gruesomeBombardment(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'shoot' || ev.damage <= 0) continue;
    const cannon = s.units[ev.attacker];
    const target = s.units[ev.target];
    if (!cannon || !target || cannon.owner !== player || target.owner === player) continue;
    if (!hasAbilityId(scenario, cannon, GRUESOME_BOMBARDMENT_ID)) continue;
    if (isFactionTerrainUnit(scenario, target)) continue;
    if (effectsOnUnit(s, target.id).some((e) => e.id === GRUESOME_EFFECT_ID)) continue;
    addEffect(s, {
      id: GRUESOME_EFFECT_ID,
      name: 'Gruesome Bombardment',
      sourceUnit: cannon.id,
      targetUnit: target.id,
      owner: player,
      expires: 'turn',
    });
    note(ctx, `Gruesome Bombardment: ${target.name} has -3 control score this turn.`);
  }
}

// Grind Their Bones, Seize Their Skulls (Skull Cannon), Passive: it shoots after a Fight ability
// that slew an enemy model (I433).

registerAbility({
  id: GRIND_THEIR_BONES_ID,
  name: 'Grind Their Bones, Seize Their Skulls',
  kind: 'passive',
  bsdata: true,
});

/** After each action: the Skull Cannon fighting, and whether its attacks slew an enemy model. */
function trackGrind(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'fight') continue;
    const cannon = s.units[ev.attacker];
    if (!cannon || cannon.owner !== player) continue;
    if (!hasAbilityId(scenario, cannon, GRIND_THEIR_BONES_ID)) continue;
    if (readState(s, player).grind?.unit !== cannon.id) {
      stateOf(s, player).grind = { unit: cannon.id, slew: false };
    }
  }
  const grind = readState(s, player).grind;
  if (!grind || grind.slew) return;
  const source = `${s.units[grind.unit]?.name ?? ''} (fight)`;
  if (
    ctx.events.some(
      (ev) =>
        ev.t === 'damage' &&
        ev.slain > 0 &&
        ev.source === source &&
        s.units[ev.unit]?.owner !== player,
    )
  ) {
    stateOf(s, player).grind = { unit: grind.unit, slew: true };
  }
}

/** Once the Skull Cannon's Fight ability is resolved: it can shoot if it slew an enemy model. */
function resolveGrind(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const grind = readState(s, player).grind;
  if (!grind || s.stack.some((f) => frameMentions(f, grind.unit))) return;
  delete stateOf(s, player).grind;
  const cannon = s.units[grind.unit];
  if (!grind.slew || !cannon || cannon.status !== 'battlefield') return;
  if (weaponTargets(scenario, s, cannon, 'shoot').length === 0) return;
  note(ctx, `Grind Their Bones, Seize Their Skulls: ${cannon.name} can shoot.`);
  s.stack.push({ t: 'targets', unit: cannon.id, mode: 'shoot' });
}

/** The BK6c "Any Combat Phase" abilities for the start-of-combat window. */
function bk6cCombatOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (state.phase !== 'combat' || armyUsed(state, player, CEASELESS_VIOLENCE_ID)) return [];
  return withAbility(scenario, state, player, CEASELESS_VIOLENCE_ID)
    .filter((u) => inCombat(scenario, state, u))
    .map((u) => ({
      ability: 'pack' as const,
      abilityId: CEASELESS_VIOLENCE_ID,
      name: 'Ceaseless Violence',
      unit: u.id,
      cost: 0,
    }));
}

/** The BK6c "Any Charge Phase" abilities in the opponent's charge phase. */
function bk6cEndOfPhaseOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (state.active === player) return [];
  const out: ReactionOption[] = [];
  for (const u of withAbility(scenario, state, player, HERALD_OF_TRAMPLING_DEATH_ID)) {
    const targets = tramplingTargets(scenario, state, u);
    if (targets.length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: HERALD_OF_TRAMPLING_DEATH_ID,
      name: 'Herald of Trampling Death',
      unit: u.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  return out;
}

function tramplingOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'charge')) return [];
  const targets = tramplingTargets(scenario, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: HERALD_OF_TRAMPLING_DEATH_ID,
      name: 'Herald of Trampling Death',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

// ─── BK6d: the Bloodthirsters ─────────────────────────────────────────────────────

export const WRATH_BATTLE_DAMAGED_ID = '8813-1cbf-a200-a1e0';
export const VENGEANCE_OF_KHORNE_ID = '34e9-d6e7-8745-b045';
export const COMMANDER_OF_TYRANTS_ID = '7ab7-3451-fc0f-c995';
export const WRATHFUL_DOMINANCE_ID = 'c051-3a66-b8f3-94da';
export const FURY_BATTLE_DAMAGED_ID = 'ab73-a893-5f41-95bb';
export const ENSNARING_LASH_ID = '5dac-23eb-107b-660d';
export const BECKON_THE_HUNT_ID = '9105-a40c-f13-920c';
export const RAGE_BATTLE_DAMAGED_ID = '2de3-10bd-1c27-c445';
export const SHATTERING_CHARGE_ID = '7014-cac0-86da-e7a2';
export const OUTRAGEOUS_CARNAGE_ID = '7a75-67db-b858-1b30';
export const SKARBRANDS_RAGE_ID = '1da1-b47-89a6-db58';
export const ROAR_OF_TOTAL_RAGE_ID = '341e-7778-5a15-2647';
export const INESCAPABLE_WRATH_ID = 'f1c8-2850-58c0-ebc8';
const COMMANDER_EFFECT_ID = `${COMMANDER_OF_TYRANTS_ID}:attacks`;
const ENSNARING_EFFECT_ID = `${ENSNARING_LASH_ID}:lash`;
const BECKON_EFFECT_ID = `${BECKON_THE_HUNT_ID}:charge`;

const VENGEANCE_DICE = 8;
const MORTAL_ON = 4;
const SHATTERING_ROLL = 2;
const SHATTERING_INFANTRY = 3;
const SHATTERING_REACH = 1;
const CARNAGE_RANGE = 8;
const RAGE_DAMAGE = 10;
const ROAR_MIN_DICE = 3;

// Battle Damaged: the Bloodthirsters' axes at 10 or more damage points.
registerAbility(battleDamaged(WRATH_BATTLE_DAMAGED_ID, 'Mighty Axe of Khorne and Bloodflail', 4));
registerAbility(battleDamaged(FURY_BATTLE_DAMAGED_ID, 'Mighty Axe of Khorne', 4));
registerAbility(battleDamaged(RAGE_BATTLE_DAMAGED_ID, 'Great Axe of Khorne', 3));

/** Whether `unit` used one of its RAMPAGE abilities this turn (one each turn: I437). */
function usedRampage(scenario: Scenario, unit: UnitState): boolean {
  return (unit.abilitiesUsed ?? []).some((id) => isRampageAbility(scenario, unit, id));
}

/** Rolls `n` dice and inflicts 1 mortal damage on `target` for each 4+; returns that damage. */
function mortalPerFour(
  ctx: Ctx,
  unit: UnitState,
  target: UnitState,
  n: number,
  name: string,
): number {
  const dice = d6s(ctx, n);
  ctx.events.push({ t: 'roll', player: unit.owner, label: `${name} on ${target.name}`, dice });
  const hits = dice.filter((d) => d >= MORTAL_ON).length;
  if (hits > 0) inflictMortalDamage(ctx, target, hits, name);
  else note(ctx, `${name}: no 4+.`);
  return hits;
}

const isDaemonNonUnique = (scenario: Scenario, unit: UnitState): boolean =>
  isKhorne(scenario, unit) &&
  hasKeyword(scenario, unit, 'DAEMON') &&
  !hasKeyword(scenario, unit, 'UNIQUE') &&
  isArmyUnit(scenario, unit);

// Vengeance of Khorne (Wrath of Khorne Bloodthirster), RAMPAGE, Once Per Turn (Army), Any Combat
// Phase: in the start-of-combat window (I114).
registerAbility({
  id: VENGEANCE_OF_KHORNE_ID,
  name: 'Vengeance of Khorne',
  kind: 'activated',
  bsdata: true,
});

/** Vengeance of Khorne's targets: enemy Heroes in combat with the Bloodthirster. */
export function vengeanceTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (usedRampage(scenario, unit)) return [];
  return enemiesInCombat(scenario, state, unit).filter(
    (e) => hasKeyword(scenario, e, 'HERO') && !isFactionTerrainUnit(scenario, e),
  );
}

export function useVengeance(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? vengeanceTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target || armyUsed(ctx.s, unit.owner, VENGEANCE_OF_KHORNE_ID)) {
    illegal('Vengeance of Khorne: pick an enemy Hero in combat with this unit.');
  }
  markArmyUsed(ctx.s, unit.owner, VENGEANCE_OF_KHORNE_ID);
  markUsed(unit, VENGEANCE_OF_KHORNE_ID);
  mortalPerFour(ctx, unit, target, VENGEANCE_DICE, 'Vengeance of Khorne');
}

// Commander of Tyrants (Wrath of Khorne Bloodthirster), Once Per Turn (Army), Any Combat Phase:
// +1 Attacks to the target's melee weapons for the rest of the turn; not Companion weapons (I9,
// I438).
registerAbility({
  id: COMMANDER_OF_TYRANTS_ID,
  name: 'Commander of Tyrants',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: COMMANDER_EFFECT_ID,
  name: 'Commander of Tyrants',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee' && !isCompanion(weapon)
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

/** Commander of Tyrants' targets: other visible friendly non-Unique Blades of Khorne Daemons. */
export function commanderTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      u.id !== unit.id &&
      isDaemonNonUnique(scenario, u) &&
      !effectsOnUnit(state, u.id).some((e) => e.id === COMMANDER_EFFECT_ID) &&
      isUnitVisible(scenario, state, unit, u),
  );
}

export function useCommander(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? commanderTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target || armyUsed(ctx.s, unit.owner, COMMANDER_OF_TYRANTS_ID)) {
    illegal('Commander of Tyrants: pick another visible friendly non-Unique Daemon unit.');
  }
  markArmyUsed(ctx.s, unit.owner, COMMANDER_OF_TYRANTS_ID);
  addEffect(ctx.s, {
    id: COMMANDER_EFFECT_ID,
    name: 'Commander of Tyrants',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Commander of Tyrants: the melee weapons of ${target.name} have +1 Attacks this turn.`);
}

// Wrathful Dominance (Wrath of Khorne Bloodthirster), Passive: +1 to hit against enemy Heroes (I439).
registerAbility({
  id: WRATHFUL_DOMINANCE_ID,
  name: 'Wrathful Dominance',
  kind: 'passive',
  bsdata: true,
  offenceModifiers: (self, sit, scenario) =>
    sit.attacker.id === self.id &&
    sit.target.owner !== self.owner &&
    hasKeyword(scenario, sit.target, 'HERO')
      ? [{ stat: 'hit', value: 1, source: 'Wrathful Dominance' }]
      : [],
});

// Ensnaring Lash (Bloodthirster of Unfettered Fury), RAMPAGE, Once Per Turn (Army), Any Combat
// Phase: for the rest of the phase, the enemy Monster piles in toward the Bloodthirster and its
// attacks against it are -1 to hit and -1 to wound (I440).
registerAbility({
  id: ENSNARING_LASH_ID,
  name: 'Ensnaring Lash',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: ENSNARING_EFFECT_ID,
  name: 'Ensnaring Lash',
  kind: 'passive',
  effectPileInTarget: (eff, unit, _scenario, state) =>
    unit.id === eff.targetUnit && state.units[eff.sourceUnit]?.status === 'battlefield'
      ? eff.sourceUnit
      : undefined,
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.target.id === eff.sourceUnit && sit.mode === 'fight'
      ? [
          { stat: 'hit', value: -1, source: 'Ensnaring Lash' },
          { stat: 'wound', value: -1, source: 'Ensnaring Lash' },
        ]
      : [],
});

/** Ensnaring Lash's targets: enemy Monsters in combat with the Bloodthirster. */
export function lashTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (usedRampage(scenario, unit)) return [];
  return enemiesInCombat(scenario, state, unit).filter(
    (e) => hasKeyword(scenario, e, 'MONSTER') && !isFactionTerrainUnit(scenario, e),
  );
}

export function useLash(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? lashTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target || armyUsed(ctx.s, unit.owner, ENSNARING_LASH_ID)) {
    illegal('Ensnaring Lash: pick an enemy Monster in combat with this unit.');
  }
  markArmyUsed(ctx.s, unit.owner, ENSNARING_LASH_ID);
  markUsed(unit, ENSNARING_LASH_ID);
  addEffect(ctx.s, {
    id: ENSNARING_EFFECT_ID,
    name: 'Ensnaring Lash',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'phase',
  });
  note(
    ctx,
    `Ensnaring Lash: ${target.name} must pile in toward ${unit.name}, and its attacks against it are -1 to hit and -1 to wound this phase.`,
  );
}

// Beckon the Hunt (Bloodthirster of Unfettered Fury), Once Per Turn (Army), Your Movement Phase:
// one more charge die (to a maximum of 3) and one discarded; the lowest is discarded (I441).
registerAbility({
  id: BECKON_THE_HUNT_ID,
  name: 'Beckon the Hunt',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: BECKON_EFFECT_ID,
  name: 'Beckon the Hunt',
  kind: 'passive',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit ? { chargeDiscardDie: 'Beckon the Hunt' } : {},
});

/** Beckon the Hunt's targets: friendly non-Unique Blades of Khorne Daemons. */
export function beckonTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      isDaemonNonUnique(scenario, u) &&
      !effectsOnUnit(state, u.id).some((e) => e.id === BECKON_EFFECT_ID),
  );
}

function beckonOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'movement')) return [];
  if (!hasAbilityId(scenario, unit, BECKON_THE_HUNT_ID)) return [];
  if (armyUsed(state, unit.owner, BECKON_THE_HUNT_ID)) return [];
  const targets = beckonTargets(scenario, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: BECKON_THE_HUNT_ID,
      name: 'Beckon the Hunt',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useBeckon(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? beckonTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target || armyUsed(ctx.s, unit.owner, BECKON_THE_HUNT_ID)) {
    illegal('Beckon the Hunt: pick a friendly non-Unique Blades of Khorne Daemon unit.');
  }
  markArmyUsed(ctx.s, unit.owner, BECKON_THE_HUNT_ID);
  addEffect(ctx.s, {
    id: BECKON_EFFECT_ID,
    name: 'Beckon the Hunt',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Beckon the Hunt: ${target.name} rolls 1 more charge die this turn and discards 1.`);
}

// Shattering Charge (Bloodthirster of Insensate Rage), RAMPAGE, Once Per Turn (Army), Any Charge
// Phase: once it has charged (I442).
registerAbility({
  id: SHATTERING_CHARGE_ID,
  name: 'Shattering Charge',
  kind: 'activated',
  bsdata: true,
});

/** Shattering Charge's targets: visible enemy units within 1" of a Bloodthirster that charged. */
export function shatteringTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (
    state.phase !== 'charge' ||
    !unit.charged ||
    !hasAbilityId(scenario, unit, SHATTERING_CHARGE_ID) ||
    armyUsed(state, unit.owner, SHATTERING_CHARGE_ID) ||
    usedRampage(scenario, unit)
  ) {
    return [];
  }
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      !isFactionTerrainUnit(scenario, e) &&
      unitsWithin(scenario, unit, e, SHATTERING_REACH) &&
      isUnitVisible(scenario, state, unit, e),
  );
}

function shatteringOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'charge')) return [];
  const targets = shatteringTargets(scenario, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: SHATTERING_CHARGE_ID,
      name: 'Shattering Charge',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useShattering(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? shatteringTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target) {
    illegal(
      'Shattering Charge: pick a visible enemy unit within 1" of a Bloodthirster that charged.',
    );
  }
  markArmyUsed(ctx.s, unit.owner, SHATTERING_CHARGE_ID);
  markUsed(unit, SHATTERING_CHARGE_ID);
  const roll = rollD3(ctx, unit.owner, `Shattering Charge on ${target.name}`);
  let damage = roll >= SHATTERING_ROLL ? roll : 0;
  // The 3 more against Infantry do not hang on the 2+ (I442).
  if (hasKeyword(ctx.scenario, target, 'INFANTRY')) damage += SHATTERING_INFANTRY;
  if (damage > 0) inflictMortalDamage(ctx, target, damage, 'Shattering Charge');
  else note(ctx, 'Shattering Charge: no mortal damage.');
}

// Outrageous Carnage (Bloodthirster of Insensate Rage), Passive: for each critical hit of a Fight
// ability, D3 mortal damage on each enemy unit within 8" once the Fight ability is resolved (I443).
registerAbility({
  id: OUTRAGEOUS_CARNAGE_ID,
  name: 'Outrageous Carnage',
  kind: 'passive',
  bsdata: true,
});

/** After each action: the critical hits of each Bloodthirster's fight, and the resolved fights. */
function outrageousCarnage(ctx: Ctx, player: PlayerId): void {
  const { scenario: sc, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'fight' || ev.crits <= 0) continue;
    const unit = s.units[ev.attacker];
    if (!unit || unit.owner !== player || !hasAbilityId(sc, unit, OUTRAGEOUS_CARNAGE_ID)) continue;
    const st = stateOf(s, player);
    const prior = (st.carnage ?? []).find((c) => c.unit === unit.id);
    st.carnage = [
      ...(st.carnage ?? []).filter((c) => c.unit !== unit.id),
      { unit: unit.id, crits: (prior?.crits ?? 0) + ev.crits },
    ];
  }
  const carnage = readState(s, player).carnage;
  if (!carnage?.length) return;
  const done = carnage.filter((c) => !s.stack.some((f) => frameMentions(f, c.unit)));
  if (done.length === 0) return;
  const left = carnage.filter((c) => !done.includes(c));
  if (left.length > 0) stateOf(s, player).carnage = left;
  else delete stateOf(s, player).carnage;
  for (const c of done) {
    const unit = s.units[c.unit];
    if (!unit || unit.status !== 'battlefield') continue;
    const near = unitsOf(s, opponent(player)).filter(
      (e) => !isFactionTerrainUnit(sc, e) && unitsWithin(sc, unit, e, CARNAGE_RANGE),
    );
    note(ctx, `Outrageous Carnage: ${c.crits} critical hit(s) by ${unit.name}.`);
    for (const e of near) {
      if (e.status !== 'battlefield') continue;
      const dice = Array.from({ length: c.crits }, () => ctx.rng.int(1, 3));
      ctx.events.push({ t: 'roll', player, label: `Outrageous Carnage on ${e.name}`, dice });
      inflictMortalDamage(
        ctx,
        e,
        dice.reduce((a, b) => a + b, 0),
        'Outrageous Carnage',
      );
    }
  }
}

// Skarbrand's Rage (Skarbrand), Passive: Blood-drenched while it has 10+ damage points or did not
// use a Fight ability last turn (I444).
registerAbility({
  id: SKARBRANDS_RAGE_ID,
  name: "Skarbrand's Rage",
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit, sc, state) =>
    raging(sc, state, unit) && !calmed(state, unit) ? { ignorePositiveSaveModifiers: true } : {},
  weaponFor: (unit, weapon, sc, state) =>
    raging(sc, state, unit) && !drenchedEffect(state, unit)
      ? drenchedWeapon(sc, unit, weapon)
      : weapon,
});

/** Whether Skarbrand's Rage applies to `unit` now. */
export function raging(sc: Scenario, state: GameState, unit: UnitState): boolean {
  if (!hasAbilityId(sc, unit, SKARBRANDS_RAGE_ID)) return false;
  if (unit.damage >= RAGE_DAMAGE) return true;
  return !(readState(state, unit.owner).rageFought ?? []).includes(unit.id);
}

/** At the end of each turn: the Skarbrands that used a Fight ability in it. */
function recordRage(ctx: Ctx, player: PlayerId): void {
  const units = withAbility(ctx.scenario, ctx.s, player, SKARBRANDS_RAGE_ID);
  const had = readState(ctx.s, player).rageFought;
  if (units.length === 0 && !had) return;
  stateOf(ctx.s, player).rageFought = units.filter((u) => u.fought).map((u) => u.id);
}

// Roar of Total Rage (Skarbrand), RAMPAGE, Once Per Turn (Army), Any Combat Phase: 3 dice, or as
// many as its damage points (whichever is more: I445).
registerAbility({
  id: ROAR_OF_TOTAL_RAGE_ID,
  name: 'Roar of Total Rage',
  kind: 'activated',
  bsdata: true,
});

/** Roar of Total Rage's targets: enemy units in combat with Skarbrand. */
export function roarTargets(sc: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (usedRampage(sc, unit)) return [];
  return combatTargets(sc, state, unit);
}

export function useRoar(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? roarTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target || armyUsed(ctx.s, unit.owner, ROAR_OF_TOTAL_RAGE_ID)) {
    illegal('Roar of Total Rage: pick an enemy unit in combat with this unit.');
  }
  markArmyUsed(ctx.s, unit.owner, ROAR_OF_TOTAL_RAGE_ID);
  markUsed(unit, ROAR_OF_TOTAL_RAGE_ID);
  mortalPerFour(ctx, unit, target, Math.max(ROAR_MIN_DICE, unit.damage), 'Roar of Total Rage');
}

// Inescapable Wrath (Skarbrand), Passive: 1 more charge die, to a maximum of 3.
registerAbility({
  id: INESCAPABLE_WRATH_ID,
  name: 'Inescapable Wrath',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ chargeExtraDie: 'Inescapable Wrath' }),
});

/** The BK6d "Any Combat Phase" abilities for the start-of-combat window. */
function bk6dCombatOptions(sc: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.phase !== 'combat') return [];
  const out: ReactionOption[] = [];
  const offer = (
    id: string,
    name: string,
    targetsOf: (sc: Scenario, state: GameState, unit: UnitState) => UnitState[],
  ): void => {
    if (armyUsed(state, player, id)) return;
    for (const u of withAbility(sc, state, player, id)) {
      const targets = targetsOf(sc, state, u);
      if (targets.length === 0) continue;
      out.push({
        ability: 'pack',
        abilityId: id,
        name,
        unit: u.id,
        cost: 0,
        targets: targets.map((t) => t.id),
      });
    }
  };
  offer(VENGEANCE_OF_KHORNE_ID, 'Vengeance of Khorne', vengeanceTargets);
  offer(COMMANDER_OF_TYRANTS_ID, 'Commander of Tyrants', commanderTargets);
  offer(ENSNARING_LASH_ID, 'Ensnaring Lash', lashTargets);
  offer(ROAR_OF_TOTAL_RAGE_ID, 'Roar of Total Rage', roarTargets);
  return out;
}

// ─── BK6e: named heroes ───────────────────────────────────────────────────────────

export const PREY_OF_THE_BLOOD_GOD_ID = '3f27-b7c4-6efd-c774';
export const STALK_THE_PREY_ID = 'cc0b-7545-3f68-8cbd';
export const FIRST_OF_THE_PACK_ID = 'bdda-4c1a-3bc5-7824';
export const HEROES_BANE_ID = '2acf-4cab-11c6-caa3';
export const THE_ETERNAL_DUEL_ID = '7e2-dae2-3133-1640';
export const DRAWN_BY_BLOOD_ID = 'd6d5-c9c6-f562-8114';
export const BORNE_ON_WINGS_OF_BLOOD_ID = 'f15c-3565-7b54-5c3b';
export const RED_ANGEL_OF_SLAUGHTER_ID = '0015-1e5f-9e5b-d311';
export const GAZE_OF_KHORNE_ID = '902d-90cb-7d38-6c06';
export const THE_SLAUGHTERBORN_ID = 'e0eb-6e2d-e02f-b34';
export const MURDEROUS_PARAGON_ID = 'e872-86a9-d886-36d3';
export const RETINUE_OF_BLOOD_ID = 'e1e6-89d5-6e05-66da';
export const MASTER_OF_THE_GORETIDE_ID = '239e-10f4-182c-d82a';
export const REALITY_SPLITTING_AXE_ID = '95fd-aa4e-2236-ee2a';
export const LOATHE_THE_ARCANE_ID = 'd32c-d632-51a1-2a37';
export const ASCENDED_WARLORD_ID = 'c81d-d41d-2575-247e';
export const REALITY_SPLITTING_AXE_ASCENDED_ID = '4784-12e9-1097-166e';
export const BESTIAL_LEAP_ID = '5b6e-69a8-75f1-692b';
export const BRASS_COLLAR_OF_KHORNE_ID = 'e874-77bc-e831-8ab0';
const HEROES_BANE_EFFECT_ID = `${HEROES_BANE_ID}:duel`;
const PARAGON_AURA_ID = `${MURDEROUS_PARAGON_ID}:aura`;
const RETINUE_EFFECT_ID = `${RETINUE_OF_BLOOD_ID}:charge`;
const ASCENDED_EFFECT_ID = `${ASCENDED_WARLORD_ID}:attacks`;
const LEAP_FLY_ID = `${BESTIAL_LEAP_ID}:fly`;
const AXE_IDS = [REALITY_SPLITTING_AXE_ID, REALITY_SPLITTING_AXE_ASCENDED_ID];

const STALK_QUARRY_GAP = 6;
const SET_UP_GAP = 9;
const STALK_HOUNDS_RANGE = 12;
const PACK_RANGE = 12;
const PACK_CHARGE = 2;
const RED_ANGEL_RANGE = 10;
const RED_ANGEL_ROLL = 2;
const GAZE_RANGE = 12;
const GAZE_RALLY_ROLLS = 3;
const SLAUGHTERBORN_ROLL = 8;
const PARAGON_RANGE = 12;
const GORETIDE_COST = 3;
const GORETIDE_MODELS = 3;
const GORETIDE_EDGE = 6;
const AXE_ROLL = 5;
const LOATHE_MOVE = 3;
/** Loathe the Arcane: the move must end this much closer to the caster than it began. */
const LOATHE_CLOSER = 0.05;
const ASCENDED_ROLL = 3;
const LEAP_ROLL = 3;
const BRASS_COLLAR_LEVEL = 1;
const AXE_NAME = 'Axe of Khorne';

const DRAWN_KEY = 'khorneDrawnByBlood';
const RED_ANGEL_KEY = 'khorneRedAngel';
const RED_ANGEL_TARGET_KEY = 'khorneRedAngelTarget';
const SLAUGHTERBORN_KEY = 'khorneSlaughterborn';
const LOATHE_KEY = 'khorneLoathe';

/** A D6 rolled for `player`, logged under `label`. */
function khorneD6(ctx: Ctx, player: PlayerId, label: string): number {
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player, label, dice: [die] });
  return die;
}

const snapshotPlayer = (s: GameState, player: PlayerId): PlayerState =>
  JSON.parse(JSON.stringify(s.players[player])) as PlayerState;

// Prey of the Blood God (Karanak), Once Per Turn, Your Movement Phase: an enemy Hero, in reserve
// or not, becomes its quarry until another is picked.

registerAbility({
  id: PREY_OF_THE_BLOOD_GOD_ID,
  name: 'Prey of the Blood God',
  kind: 'activated',
  bsdata: true,
});

/** Prey of the Blood God's targets: enemy Heroes on the battlefield or in reserve. */
export function preyTargets(sc: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner !== unit.owner &&
        u.status !== 'destroyed' &&
        isArmyUnit(sc, u) &&
        hasKeyword(sc, u, 'HERO'),
    );
}

/** Karanak's quarry, if it has one. */
export function quarryOf(state: GameState, unit: UnitState): UnitState | undefined {
  const id = readState(state, unit.owner).quarry?.[unit.id];
  return id ? state.units[id] : undefined;
}

function preyOption(sc: Scenario, state: GameState, unit: UnitState, d: Decision): UnitOption[] {
  if (!ownMain(state, unit, d, 'movement') || !hasAbilityId(sc, unit, PREY_OF_THE_BLOOD_GOD_ID)) {
    return [];
  }
  if (usedByUnit(unit, PREY_OF_THE_BLOOD_GOD_ID)) return [];
  const targets = preyTargets(sc, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: PREY_OF_THE_BLOOD_GOD_ID,
      name: 'Prey of the Blood God',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function usePrey(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const d: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = unit ? preyOption(ctx.scenario, ctx.s, unit, d)[0] : undefined;
  if (!unit || option?.t !== 'ability' || !targetId || !option.targets.includes(targetId)) {
    illegal('Prey of the Blood God: pick an enemy Hero.');
  }
  markUsed(unit, PREY_OF_THE_BLOOD_GOD_ID);
  const target = ctx.s.units[targetId]!;
  const st = stateOf(ctx.s, unit.owner);
  st.quarry = { ...(st.quarry ?? {}), [unit.id]: target.id };
  note(ctx, `Prey of the Blood God: ${target.name} is ${unit.name}'s quarry.`);
}

// Stalk the Prey (Karanak), Your Movement Phase: Karanak, and up to 1 friendly Flesh Hounds unit,
// set up again more than 6" from the quarry and more than 9" from every other enemy unit; the
// Flesh Hounds wholly within 12" of Karanak (I447).

registerAbility({ id: STALK_THE_PREY_ID, name: 'Stalk the Prey', kind: 'activated', bsdata: true });

/** The Flesh Hounds units that can go with Karanak. */
export function stalkHounds(sc: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return unitsOf(state, unit.owner).filter((u) => isNamed(sc, u, 'Flesh Hounds'));
}

function stalkOption(sc: Scenario, state: GameState, unit: UnitState, d: Decision): UnitOption[] {
  if (!ownMain(state, unit, d, 'movement') || !hasAbilityId(sc, unit, STALK_THE_PREY_ID)) return [];
  if (usedByUnit(unit, STALK_THE_PREY_ID)) return [];
  if (quarryOf(state, unit)?.status !== 'battlefield') return [];
  const hounds = stalkHounds(sc, state, unit);
  const out: UnitOption[] = [];
  if (hounds.length > 0) {
    out.push({
      t: 'ability',
      abilityId: STALK_THE_PREY_ID,
      name: 'Stalk the Prey with Flesh Hounds',
      kind: 'activated',
      targets: hounds.map((u) => u.id),
    });
  }
  out.push({
    t: 'ability',
    abilityId: STALK_THE_PREY_ID,
    name: 'Stalk the Prey',
    kind: 'activated',
    targets: [],
  });
  return out;
}

export function useStalk(ctx: Ctx, unitId: string, houndsId: string | undefined): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  const d: Decision = { kind: 'main', player: s.active, phase: s.phase };
  if (!unit || stalkOption(scenario, s, unit, d).length === 0) {
    illegal("Stalk the Prey: Karanak's quarry must be on the battlefield.");
  }
  const hounds = houndsId
    ? stalkHounds(scenario, s, unit).find((u) => u.id === houndsId)
    : undefined;
  if (houndsId && !hounds) illegal('Stalk the Prey: pick a friendly Flesh Hounds unit.');
  const quarry = quarryOf(s, unit)!;
  markUsed(unit, STALK_THE_PREY_ID);
  const undo = snapshotPlayer(s, unit.owner);
  note(
    ctx,
    `Stalk the Prey: ${unit.name}${hounds ? ` and ${hounds.name}` : ''} are set up again, more than 6" from ${quarry.name}.`,
  );
  // Karanak is set up first (the top frame), then the Flesh Hounds within 12" of it.
  if (hounds) {
    s.stack.push({
      t: 'place',
      unit: hounds.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: SET_UP_GAP,
      nearerGap: { unit: quarry.id, gap: STALK_QUARRY_GAP },
      relocate: { kind: 'emerge', target: unit.id, reach: STALK_HOUNDS_RANGE },
    });
  }
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_GAP,
    nearerGap: { unit: quarry.id, gap: STALK_QUARRY_GAP },
    relocate: { kind: 'shadowLeap', undo },
  });
}

// First of the Pack (Karanak), Passive: +2 to its charge rolls while wholly within 12" of
// friendly Flesh Hounds; Flesh Hounds wholly within 12" of it ignore Beast.

registerAbility({
  id: FIRST_OF_THE_PACK_ID,
  name: 'First of the Pack',
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit, sc, state) =>
    unit.status === 'battlefield' &&
    unitsOf(state, unit.owner).some(
      (h) => isNamed(sc, h, 'Flesh Hounds') && unitWhollyWithin(sc, h, unit, PACK_RANGE),
    )
      ? { chargeRollModifier: PACK_CHARGE }
      : {},
});

/** First of the Pack: a friendly Karanak has these Flesh Hounds wholly within 12". */
export function packLeads(sc: Scenario, state: GameState, hounds: UnitState): boolean {
  return (
    hounds.status === 'battlefield' &&
    withAbility(sc, state, hounds.owner, FIRST_OF_THE_PACK_ID).some((k) =>
      unitWhollyWithin(sc, k, hounds, PACK_RANGE),
    )
  );
}

// Heroes' Bane (Skulltaker), Any Combat Phase: Strike-first against an enemy Hero in combat with it,
// and all its combat attacks must target that Hero, for the rest of the turn.

registerAbility({ id: HEROES_BANE_ID, name: "Heroes' Bane", kind: 'activated', bsdata: true });
registerAbility({
  id: HEROES_BANE_EFFECT_ID,
  name: "Heroes' Bane",
  kind: 'passive',
  effectGrants: (eff, unit, sc, state) =>
    unit.id === eff.targetUnit && baneEngaged(sc, state, eff, unit)
      ? { keywords: ['STRIKE-FIRST'] }
      : {},
  effectForcedFightTarget: (eff, attacker, sc, state) =>
    attacker.id === eff.targetUnit && baneEngaged(sc, state, eff, attacker)
      ? String(eff.data?.enemy)
      : undefined,
});

function baneEngaged(
  sc: Scenario,
  state: GameState,
  eff: { data?: Record<string, number | string | boolean> },
  unit: UnitState,
): boolean {
  const enemy = state.units[String(eff.data?.enemy ?? '')];
  return (
    !!enemy &&
    enemy.status === 'battlefield' &&
    unit.status === 'battlefield' &&
    unitsWithin(sc, unit, enemy, COMBAT_RANGE)
  );
}

/** Heroes' Bane's targets: enemy Heroes in combat with Skulltaker. */
export function baneTargets(sc: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (usedByUnit(unit, HEROES_BANE_ID)) return [];
  return enemiesInCombat(sc, state, unit).filter(
    (e) => isArmyUnit(sc, e) && hasKeyword(sc, e, 'HERO'),
  );
}

export function useBane(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? baneTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target) illegal("Heroes' Bane: pick an enemy Hero in combat with Skulltaker.");
  markUsed(unit, HEROES_BANE_ID);
  addEffect(ctx.s, {
    id: HEROES_BANE_EFFECT_ID,
    name: "Heroes' Bane",
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
    data: { enemy: target.id },
  });
  note(ctx, `Heroes' Bane: ${unit.name} strikes first, and only at ${target.name}, this turn.`);
}

// The Eternal Duel (Skulltaker), End of Any Turn: used for you (I448).

registerAbility({
  id: THE_ETERNAL_DUEL_ID,
  name: 'The Eternal Duel',
  kind: 'activated',
  bsdata: true,
});

function useEternalDuel(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const unit of withAbility(scenario, s, player, THE_ETERNAL_DUEL_ID)) {
    if (unit.damage <= 0) continue;
    const slew = dealtThisTurn(s, unit).some((id) => {
      const e = s.units[id];
      return !!e && e.status === 'destroyed' && hasKeyword(scenario, e, 'HERO');
    });
    if (!slew) continue;
    healUnit(ctx, unit, unit.damage, 'The Eternal Duel');
  }
}

// Drawn by Blood (Skulltaker), Once Per Battle (Army), End of Enemy Turn: set up again in combat
// with an enemy Hero that used a Fight ability this turn, and with no other enemy unit (I449).

registerAbility({ id: DRAWN_BY_BLOOD_ID, name: 'Drawn by Blood', kind: 'activated', bsdata: true });

/** Drawn by Blood's targets: enemy Heroes that fought this turn. */
export function drawnTargets(sc: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) => isArmyUnit(sc, e) && hasKeyword(sc, e, 'HERO') && e.fought,
  );
}

function askDrawn(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.active === player || usedThisBattle(s, player, DRAWN_BY_BLOOD_ID)) return;
  for (const unit of withAbility(scenario, s, player, DRAWN_BY_BLOOD_ID)) {
    const targets = drawnTargets(scenario, s, unit);
    if (targets.length === 0) continue;
    const points = (u: UnitState) => profileOf(scenario, u).points ?? 0;
    // The NPC goes when Skulltaker is not fighting already (I449).
    const pick = inCombat(scenario, s, unit)
      ? undefined
      : [...targets].sort((a, b) => points(b) - points(a))[0];
    pushPackChoice(ctx, {
      packId: KHORNE_PACK_ID,
      player,
      key: DRAWN_KEY,
      title: 'Drawn by Blood',
      prompt: `Set ${unit.name} up again in combat with an enemy Hero that fought this turn (once per battle)?`,
      options: targets.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: pick ? [pick.id] : [],
      data: { unit: unit.id },
    });
    return;
  }
}

export function useDrawn(ctx: Ctx, player: PlayerId, unitId: string, targetId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target = unit ? drawnTargets(scenario, s, unit).find((u) => u.id === targetId) : undefined;
  if (!unit || !target || usedThisBattle(s, player, DRAWN_BY_BLOOD_ID)) {
    // The question was asked before other end-of-turn abilities were answered, and one of them
    // destroyed or removed the Hero: ask again with those that can be picked now.
    askDrawn(ctx, player);
    return;
  }
  const undo = snapshotPlayer(s, player);
  markUsedThisBattle(s, player, DRAWN_BY_BLOOD_ID);
  note(ctx, `Drawn by Blood: ${unit.name} is set up again in combat with ${target.name}.`);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: 0,
    relocate: { kind: 'duel', target: target.id, undo },
  });
}

// Borne on Wings of Blood and The Red Angel of Slaughter (Valkia the Bloody): set up in reserve
// at deployment; asked at the start of your movement phase whether she comes down (I450).

registerAbility({
  id: BORNE_ON_WINGS_OF_BLOOD_ID,
  name: 'Borne on Wings of Blood',
  kind: 'activated',
  bsdata: true,
});
registerReserveDeploy(BORNE_ON_WINGS_OF_BLOOD_ID, {
  label: 'Borne on Wings of Blood: set up in reserve soaring above the battlefield',
  note: '{unit} soars above the battlefield in reserve (Borne on Wings of Blood).',
  after: (ctx, unit) => {
    const st = stateOf(ctx.s, unit.owner);
    st.soaring = [...(st.soaring ?? []), unit.id];
  },
});
registerAbility({
  id: RED_ANGEL_OF_SLAUGHTER_ID,
  name: 'The Red Angel of Slaughter',
  kind: 'activated',
  bsdata: true,
});

/** The units of `player` soaring above the battlefield. */
export function soaringUnits(state: GameState, player: PlayerId): UnitState[] {
  return (readState(state, player).soaring ?? [])
    .map((id) => state.units[id]!)
    .filter((u) => u?.status === 'reserve');
}

function askRedAngel(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'movement' || ctx.s.active !== player) return;
  for (const unit of soaringUnits(ctx.s, player)) {
    if (!hasAbilityId(ctx.scenario, unit, RED_ANGEL_OF_SLAUGHTER_ID)) continue;
    pushPackChoice(ctx, {
      packId: KHORNE_PACK_ID,
      player,
      key: RED_ANGEL_KEY,
      title: 'The Red Angel of Slaughter',
      prompt: `Set ${unit.name} up anywhere more than 9" from all enemy units, then roll for mortal damage on a visible enemy unit within 10"?`,
      options: [
        { id: 'yes', label: 'Swoop down' },
        { id: 'no', label: 'Keep soaring' },
      ],
      min: 1,
      max: 1,
      defaults: ['yes'],
      data: { unit: unit.id },
    });
  }
}

export function useRedAngel(ctx: Ctx, player: PlayerId, unitId: string): void {
  const { s } = ctx;
  const unit = soaringUnits(s, player).find((u) => u.id === unitId);
  if (!unit || s.phase !== 'movement' || s.active !== player) {
    illegal('The Red Angel of Slaughter: Valkia must be soaring, in your movement phase.');
  }
  stateOf(s, player).redAngel = unit.id;
  const undo = snapshotPlayer(s, player);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_GAP,
    relocate: { kind: 'shadowLeap', undo },
  });
}

/** The Red Angel of Slaughter's targets: visible enemy units within 10". */
export function redAngelTargets(sc: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      !isFactionTerrainUnit(sc, e) &&
      unitsWithin(sc, unit, e, RED_ANGEL_RANGE) &&
      isUnitVisible(sc, state, unit, e),
  );
}

/** Once Valkia is set up, the mortal damage; a pass leaves her soaring. */
function askRedAngelTarget(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const id = readState(s, player).redAngel;
  if (!id || s.stack.some((f) => f.t === 'place' && f.unit === id)) return;
  delete stateOf(s, player).redAngel;
  const unit = s.units[id];
  if (!unit || unit.status !== 'battlefield') return;
  stateOf(s, player).soaring = (readState(s, player).soaring ?? []).filter((u) => u !== id);
  const targets = redAngelTargets(scenario, s, unit);
  if (targets.length === 0) return;
  const army = targets.filter((u) => isArmyUnit(scenario, u)).map((u) => u.id);
  const pick = npcWeakest(scenario, s, army.length > 0 ? army : targets.map((u) => u.id));
  pushPackChoice(ctx, {
    packId: KHORNE_PACK_ID,
    player,
    key: RED_ANGEL_TARGET_KEY,
    title: 'The Red Angel of Slaughter',
    prompt:
      'Pick a visible enemy unit within 10" and roll a dice: on a 2+, that much mortal damage.',
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 1,
    max: 1,
    units: true,
    defaults: [pick ?? targets[0]!.id],
    data: { unit: unit.id },
  });
}

export function redAngelStrike(ctx: Ctx, unitId: string, targetId: string): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? redAngelTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target)
    illegal('The Red Angel of Slaughter: pick a visible enemy unit within 10".');
  const roll = khorneD6(ctx, unit.owner, `The Red Angel of Slaughter on ${target.name}`);
  if (roll >= RED_ANGEL_ROLL) inflictMortalDamage(ctx, target, roll, 'The Red Angel of Slaughter');
  else note(ctx, 'The Red Angel of Slaughter: no mortal damage.');
}

// The Gaze of Khorne (Valkia the Bloody), Passive: 3 more rally rolls for friendly Bloodbound
// units wholly within 12"; friendly Bloodbound units within 12" cannot Retreat (Valkia included).

registerAbility({
  id: GAZE_OF_KHORNE_ID,
  name: 'The Gaze of Khorne',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, sc) => {
    if (unit.owner !== source.owner || unit.status !== 'battlefield' || !isBloodbound(sc, unit)) {
      return {};
    }
    const out: Partial<UnitGrants> = {};
    if (unitWhollyWithin(sc, source, unit, GAZE_RANGE)) out.extraRallyRolls = GAZE_RALLY_ROLLS;
    if (unitsWithin(sc, source, unit, GAZE_RANGE)) out.cannotRetreat = true;
    return out;
  },
});

// The Slaughterborn (Skarr Bloodwrath), Any Movement Phase, once destroyed: 2D6, on an 8+ a
// replacement unit more than 9" from all enemy units. Asked at the start of each movement phase.

registerAbility({
  id: THE_SLAUGHTERBORN_ID,
  name: 'The Slaughterborn',
  kind: 'activated',
  bsdata: true,
});

/** The destroyed units of `player` that can use The Slaughterborn. */
export function slaughterbornUnits(sc: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        u.status === 'destroyed' &&
        !u.replaced &&
        hasAbilityId(sc, u, THE_SLAUGHTERBORN_ID),
    );
}

function askSlaughterborn(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'movement') return;
  for (const unit of slaughterbornUnits(ctx.scenario, ctx.s, player)) {
    pushPackChoice(ctx, {
      packId: KHORNE_PACK_ID,
      player,
      key: SLAUGHTERBORN_KEY,
      title: 'The Slaughterborn',
      prompt: `Roll 2D6 for ${unit.name}: on an 8+, a replacement unit is set up more than 9" from all enemy units.`,
      options: [
        { id: 'yes', label: 'Roll' },
        { id: 'no', label: 'Not now' },
      ],
      min: 1,
      max: 1,
      defaults: ['yes'],
      data: { unit: unit.id },
    });
  }
}

export function useSlaughterborn(ctx: Ctx, player: PlayerId, unitId: string): void {
  const unit = slaughterbornUnits(ctx.scenario, ctx.s, player).find((u) => u.id === unitId);
  if (!unit || ctx.s.phase !== 'movement') {
    illegal('The Slaughterborn: only in a movement phase, once the unit is destroyed.');
  }
  const dice = roll2D6(ctx);
  ctx.events.push({ t: 'roll', player, label: 'The Slaughterborn', dice: [...dice] });
  if (dice[0] + dice[1] < SLAUGHTERBORN_ROLL) {
    note(ctx, `The Slaughterborn: ${unit.name} does not return.`);
    return;
  }
  const undo = {
    unit: JSON.parse(JSON.stringify(unit)) as UnitState,
    player: snapshotPlayer(ctx.s, player),
  };
  pushReplacement(ctx, unit, unit.models.length, undo, { anywhere: true });
}

/**
 * Sets up a replacement unit with `keep` models more than 9" from all enemy units, wholly within
 * `edge` of a battlefield edge or anywhere. Passing the set-up undoes it.
 */
function pushReplacement(
  ctx: Ctx,
  unit: UnitState,
  keep: number,
  undo: { unit: UnitState; player: PlayerState },
  where: { edge: number } | { anywhere: true },
): void {
  unit.models.forEach((m, i) => {
    m.alive = i < keep;
  });
  unit.damage = 0;
  unit.maxModels = keep;
  // Core 24.2: a replacement unit cannot be replaced again.
  unit.replaced = true;
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_GAP,
    replacement: { undo, ...where },
  });
}

// Murderous Paragon (Skarr Bloodwrath), Passive: while it is in combat, +1 Attacks for the melee
// weapons of friendly Wrathmongers wholly within 12" of it.

registerAbility({
  id: MURDEROUS_PARAGON_ID,
  name: 'Murderous Paragon',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: PARAGON_AURA_ID,
  name: 'Murderous Paragon',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon, sc, state) =>
    unit.owner === eff.owner && weapon.kind === 'melee' && paragonLeads(sc, state, unit)
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

/** Murderous Paragon: a friendly Skarr in combat has these Wrathmongers wholly within 12". */
export function paragonLeads(sc: Scenario, state: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield' || !isNamed(sc, unit, 'Wrathmongers')) return false;
  return withAbility(sc, state, unit.owner, MURDEROUS_PARAGON_ID).some(
    (skarr) => inCombat(sc, state, skarr) && unitWhollyWithin(sc, skarr, unit, PARAGON_RANGE),
  );
}

/** Lays Murderous Paragon's army effect once the army has Skarr Bloodwrath on the battlefield. */
function layParagon(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const has = s.unitOrder.some(
    (id) =>
      s.units[id]!.owner === player && hasAbilityId(scenario, s.units[id]!, MURDEROUS_PARAGON_ID),
  );
  if (!has) return;
  if ((s.effects ?? []).some((e) => e.id === PARAGON_AURA_ID && e.owner === player)) return;
  addEffect(s, {
    id: PARAGON_AURA_ID,
    name: 'Murderous Paragon',
    sourceUnit: titheTarget(player),
    targetUnit: titheTarget(player),
    owner: player,
    expires: 'battle',
  });
}

// Retinue of Blood (Khorgos Khul), Once Per Battle, Any Charge Phase: each friendly Bloodbound Hero
// within its combat range (Khorgos included) has Charge (+1 Damage) melee weapons this turn (I451).

registerAbility({
  id: RETINUE_OF_BLOOD_ID,
  name: 'Retinue of Blood',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: RETINUE_EFFECT_ID,
  name: 'Retinue of Blood',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit &&
    weapon.kind === 'melee' &&
    !weapon.abilities.some((a) => a.t === 'chargeDamage')
      ? {
          ...weapon,
          abilities: [...weapon.abilities, { t: 'chargeDamage', value: 1 }],
          abilityText: [...weapon.abilityText, 'Charge (+1 Damage)'],
        }
      : weapon,
});

const retinueKey = (unit: UnitState): string => `${unit.id}:${RETINUE_OF_BLOOD_ID}`;

/** Retinue of Blood's targets: friendly Bloodbound Heroes within Khorgos's combat range. */
export function retinueTargets(sc: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'charge' || !hasAbilityId(sc, unit, RETINUE_OF_BLOOD_ID)) return [];
  if (unit.status !== 'battlefield' || usedThisBattle(state, unit.owner, retinueKey(unit))) {
    return [];
  }
  return unitsOf(state, unit.owner).filter(
    (u) =>
      isBloodbound(sc, u) &&
      hasKeyword(sc, u, 'HERO') &&
      (u.id === unit.id || unitsWithin(sc, unit, u, COMBAT_RANGE)),
  );
}

function retinueOption(sc: Scenario, state: GameState, unit: UnitState, d: Decision): UnitOption[] {
  if (!ownMain(state, unit, d, 'charge')) return [];
  const targets = retinueTargets(sc, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: RETINUE_OF_BLOOD_ID,
      name: 'Retinue of Blood',
      kind: 'activated',
      targets: [],
    },
  ];
}

export function useRetinue(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  const targets = unit ? retinueTargets(ctx.scenario, ctx.s, unit) : [];
  if (!unit || targets.length === 0) illegal('Retinue of Blood cannot be used now.');
  markUsedThisBattle(ctx.s, unit.owner, retinueKey(unit));
  for (const t of targets) {
    addEffect(ctx.s, {
      id: RETINUE_EFFECT_ID,
      name: 'Retinue of Blood',
      sourceUnit: unit.id,
      targetUnit: t.id,
      owner: unit.owner,
      expires: 'turn',
    });
  }
  note(
    ctx,
    `Retinue of Blood: ${targets.map((t) => t.name).join(', ')} have Charge (+1 Damage) melee weapons this turn.`,
  );
}

// Master of the Goretide (Khorgos Khul), Once Per Turn (Army), Your Movement Phase: spend 3 blood
// tithe points; a destroyed Bloodbound unit that started with 3+ models returns with half its
// models, wholly within 6" of a battlefield edge and more than 9" from all enemy units.

registerAbility({
  id: MASTER_OF_THE_GORETIDE_ID,
  name: 'Master of the Goretide',
  kind: 'activated',
  bsdata: true,
});

/** Master of the Goretide's targets. */
export function goretideTargets(sc: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        u.status === 'destroyed' &&
        !u.replaced &&
        isArmyUnit(sc, u) &&
        isBloodbound(sc, u) &&
        u.models.length >= GORETIDE_MODELS,
    );
}

function goretideOption(
  sc: Scenario,
  state: GameState,
  unit: UnitState,
  d: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, d, 'movement') || !hasAbilityId(sc, unit, MASTER_OF_THE_GORETIDE_ID)) {
    return [];
  }
  if (armyUsed(state, unit.owner, MASTER_OF_THE_GORETIDE_ID)) return [];
  if (bloodTithe(state, unit.owner) < GORETIDE_COST) return [];
  const targets = goretideTargets(sc, state, unit.owner);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: MASTER_OF_THE_GORETIDE_ID,
      name: 'Master of the Goretide',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useGoretide(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  const d: Decision = { kind: 'main', player: s.active, phase: s.phase };
  const option = unit ? goretideOption(scenario, s, unit, d)[0] : undefined;
  if (!unit || option?.t !== 'ability' || !targetId || !option.targets.includes(targetId)) {
    illegal('Master of the Goretide: pick a destroyed Bloodbound unit (3 blood tithe points).');
  }
  const target = s.units[targetId]!;
  const undo = {
    unit: JSON.parse(JSON.stringify(target)) as UnitState,
    player: snapshotPlayer(s, unit.owner),
  };
  markArmyUsed(s, unit.owner, MASTER_OF_THE_GORETIDE_ID);
  const st = stateOf(s, unit.owner);
  st.tithe = (st.tithe ?? 0) - GORETIDE_COST;
  const keep = Math.ceil(target.models.length / 2);
  note(
    ctx,
    `Master of the Goretide: ${target.name} returns with ${keep} models (${st.tithe} blood tithe left).`,
  );
  pushReplacement(ctx, target, keep, undo, { edge: GORETIDE_EDGE });
}

// Reality-Splitting Axe (Khorgos Khul, Khul Ascended), End of Any Turn: used for you on the enemy
// unit its combat attacks damaged this turn whose models are worth the most points (I452).

registerAbility({
  id: REALITY_SPLITTING_AXE_ID,
  name: 'Reality-Splitting Axe',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: REALITY_SPLITTING_AXE_ASCENDED_ID,
  name: 'Reality-Splitting Axe',
  kind: 'activated',
  bsdata: true,
});

function useRealityAxe(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const id of AXE_IDS) {
    for (const unit of withAbility(scenario, s, player, id)) {
      const perModel = (u: UnitState) => (profileOf(scenario, u).points ?? 0) / u.models.length;
      const target = dealtThisTurn(s, unit)
        .map((t) => s.units[t]!)
        .filter((t) => t?.status === 'battlefield')
        .sort((a, b) => perModel(b) - perModel(a))[0];
      if (!target) continue;
      const roll = khorneD6(ctx, player, `Reality-Splitting Axe on ${target.name}`);
      if (roll >= AXE_ROLL) slayOneModel(ctx, target, 'Reality-Splitting Axe');
    }
  }
}

// Loathe the Arcane (Khul Ascended), Reaction: opponent declared a Spell ability. Asked once the
// spell's casting roll is made; a 3" move ending closer to the caster, never into combat (I453).

registerAbility({
  id: LOATHE_THE_ARCANE_ID,
  name: 'Loathe the Arcane',
  kind: 'activated',
  bsdata: true,
});

function askLoathe(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const casts = ctx.events.filter(
    (e): e is Extract<GameEvent, { t: 'cast' }> =>
      e.t === 'cast' && s.units[e.unit]?.owner === opponent(player),
  );
  if (casts.length === 0) return;
  const caster = treatedAsCaster(s, s.units[casts[casts.length - 1]!.unit]!);
  if (caster.status !== 'battlefield') return;
  for (const unit of withAbility(scenario, s, player, LOATHE_THE_ARCANE_ID)) {
    if (inCombat(scenario, s, unit) || usedByUnit(unit, LOATHE_THE_ARCANE_ID)) continue;
    pushPackChoice(ctx, {
      packId: KHORNE_PACK_ID,
      player,
      key: LOATHE_KEY,
      title: 'Loathe the Arcane',
      prompt: `${caster.name} declared a spell: move ${unit.name} 3", ending closer to it and not in combat?`,
      options: [
        { id: 'yes', label: 'Move' },
        { id: 'no', label: 'Stay' },
      ],
      min: 1,
      max: 1,
      defaults: ['yes'],
      data: { unit: unit.id, caster: caster.id },
    });
  }
}

export function useLoathe(ctx: Ctx, unitId: string, casterId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const caster = s.units[casterId];
  if (!unit || !caster || unit.status !== 'battlefield' || caster.status !== 'battlefield') return;
  if (inCombat(scenario, s, unit) || usedByUnit(unit, LOATHE_THE_ARCANE_ID)) return;
  markUsed(unit, LOATHE_THE_ARCANE_ID);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: LOATHE_MOVE,
    dice: [],
    extraMove: true,
    neverInCombat: true,
    noFurtherFrom: {
      unit: caster.id,
      gap: unitDistance(scenario, unit, caster) - LOATHE_CLOSER,
    },
  });
}

// Ascended Warlord (Khul Ascended), RAMPAGE, Once Per Turn (Army), Any Combat Phase: on a 3+, +1
// Attacks for its Axe of Khorne for each other friendly Blades of Khorne unit within its combat
// range and in combat, for the rest of the phase (I454).

registerAbility({
  id: ASCENDED_WARLORD_ID,
  name: 'Ascended Warlord',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: ASCENDED_EFFECT_ID,
  name: 'Ascended Warlord',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.name === AXE_NAME
      ? {
          ...weapon,
          attacks: { ...weapon.attacks, plus: weapon.attacks.plus + Number(eff.data?.n ?? 0) },
        }
      : weapon,
});

/** The other friendly Blades of Khorne units within Khul's combat range and in combat. */
export function warlordCount(sc: Scenario, state: GameState, unit: UnitState): number {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      u.id !== unit.id &&
      isArmyUnit(sc, u) &&
      isKhorne(sc, u) &&
      unitsWithin(sc, unit, u, COMBAT_RANGE) &&
      inCombat(sc, state, u),
  ).length;
}

export function useWarlord(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  if (
    !unit ||
    ctx.s.phase !== 'combat' ||
    !hasAbilityId(ctx.scenario, unit, ASCENDED_WARLORD_ID) ||
    usedRampage(ctx.scenario, unit) ||
    armyUsed(ctx.s, unit.owner, ASCENDED_WARLORD_ID)
  ) {
    illegal('Ascended Warlord cannot be used now.');
  }
  markArmyUsed(ctx.s, unit.owner, ASCENDED_WARLORD_ID);
  markUsed(unit, ASCENDED_WARLORD_ID);
  const roll = khorneD6(ctx, unit.owner, 'Ascended Warlord');
  if (roll < ASCENDED_ROLL) {
    note(ctx, 'Ascended Warlord: no effect.');
    return;
  }
  const n = warlordCount(ctx.scenario, ctx.s, unit);
  if (n === 0) {
    note(ctx, 'Ascended Warlord: no other unit within its combat range is in combat.');
    return;
  }
  addEffect(ctx.s, {
    id: ASCENDED_EFFECT_ID,
    name: 'Ascended Warlord',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
    data: { n },
  });
  note(ctx, `Ascended Warlord: +${n} Attacks for ${unit.name}'s ${AXE_NAME} this phase.`);
}

// Bestial Leap (Scyla Anfingrimm), Any Charge Phase: once it has charged, on a 3+ a 2D6" move as
// if it had Fly, ending in combat.

registerAbility({ id: BESTIAL_LEAP_ID, name: 'Bestial Leap', kind: 'activated', bsdata: true });
registerAbility({
  id: LEAP_FLY_ID,
  name: 'Bestial Leap',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['FLY'] } : {}),
});

/** Bestial Leap can be used now: the unit charged this phase and has not leapt. */
export function canLeap(sc: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    state.phase === 'charge' &&
    unit.status === 'battlefield' &&
    !!unit.charged &&
    hasAbilityId(sc, unit, BESTIAL_LEAP_ID) &&
    !usedByUnit(unit, BESTIAL_LEAP_ID)
  );
}

function leapOption(sc: Scenario, state: GameState, unit: UnitState, d: Decision): UnitOption[] {
  if (!ownMain(state, unit, d, 'charge') || !canLeap(sc, state, unit)) return [];
  return [
    {
      t: 'ability',
      abilityId: BESTIAL_LEAP_ID,
      name: 'Bestial Leap',
      kind: 'activated',
      targets: [],
    },
  ];
}

export function useLeap(ctx: Ctx, unitId: string): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canLeap(scenario, s, unit)) {
    illegal('Bestial Leap: the unit must have charged this phase.');
  }
  markUsed(unit, BESTIAL_LEAP_ID);
  const roll = khorneD6(ctx, unit.owner, 'Bestial Leap');
  if (roll < LEAP_ROLL) {
    note(ctx, 'Bestial Leap: no leap.');
    return;
  }
  const dice = roll2D6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Bestial Leap move', dice: [...dice] });
  addEffect(s, {
    id: LEAP_FLY_ID,
    name: 'Bestial Leap',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
  });
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: dice[0] + dice[1],
    dice: [...dice],
    extraMove: true,
    throughCombat: true,
    endInCombat: true,
  });
}

// Brass Collar of Khorne (Scyla Anfingrimm), Passive: unbinds as if it had Wizard (1).

registerAbility({
  id: BRASS_COLLAR_OF_KHORNE_ID,
  name: 'Brass Collar of Khorne',
  kind: 'passive',
  bsdata: true,
  unbindLevel: BRASS_COLLAR_LEVEL,
});

/** The army's BK6e abilities for the start-of-combat window. */
function bk6eCombatOptions(sc: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.phase !== 'combat') return [];
  const out: ReactionOption[] = [];
  for (const u of withAbility(sc, state, player, HEROES_BANE_ID)) {
    const targets = baneTargets(sc, state, u);
    if (targets.length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: HEROES_BANE_ID,
      name: "Heroes' Bane",
      unit: u.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  if (!armyUsed(state, player, ASCENDED_WARLORD_ID)) {
    for (const u of withAbility(sc, state, player, ASCENDED_WARLORD_ID)) {
      // Offered only when it can add Attacks (I454).
      if (usedRampage(sc, u) || warlordCount(sc, state, u) === 0) continue;
      out.push({
        ability: 'pack',
        abilityId: ASCENDED_WARLORD_ID,
        name: 'Ascended Warlord',
        unit: u.id,
        cost: 0,
      });
    }
  }
  return out;
}

/** The army's BK6e abilities at the end of the opponent's charge phase (Retinue of Blood). */
function bk6eEndOfPhaseOptions(sc: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player || state.phase !== 'charge') return [];
  const out: ReactionOption[] = [];
  // Bestial Leap after a Counter-charge.
  for (const u of withAbility(sc, state, player, BESTIAL_LEAP_ID)) {
    if (!canLeap(sc, state, u)) continue;
    out.push({
      ability: 'pack',
      abilityId: BESTIAL_LEAP_ID,
      name: 'Bestial Leap',
      unit: u.id,
      cost: 0,
    });
  }
  for (const u of withAbility(sc, state, player, RETINUE_OF_BLOOD_ID)) {
    if (retinueTargets(sc, state, u).length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: RETINUE_OF_BLOOD_ID,
      name: 'Retinue of Blood',
      unit: u.id,
      cost: 0,
    });
  }
  return out;
}

function bk6eUnitOptions(
  sc: Scenario,
  state: GameState,
  unit: UnitState,
  d: Decision,
): UnitOption[] {
  return [
    ...preyOption(sc, state, unit, d),
    ...stalkOption(sc, state, unit, d),
    ...retinueOption(sc, state, unit, d),
    ...goretideOption(sc, state, unit, d),
    ...leapOption(sc, state, unit, d),
  ];
}

// ─── BK6f: named warbands ─────────────────────────────────────────────────────────

export const GARREK_BLOOD_ID = '98ee-ea2c-89bf-997e';
export const GARREK_TROPHIES_ID = '7dd3-5e7f-47bd-9b86';
export const MAGORE_NO_RESPITE_ID = 'c8d1-4ea0-87f7-3e14';
export const KHORNATE_HOUND_ID = 'dc77-8585-a55d-1374';
export const GATHER_THE_SKULLS_ID = '2047-b9b2-3dfc-ca0f';
export const DROMM_TROPHIES_ID = '77b1-3c62-b7ff-83f5';
export const SCENT_OF_BLOOD_ID = 'c5fc-a58e-9094-31d9';
export const PACK_HUNTERS_ID = 'af0-a85e-2565-c69f';
const NO_RESPITE_EFFECT_ID = `${MAGORE_NO_RESPITE_ID}:slain`;
const HOUND_EFFECT_ID = `${KHORNATE_HOUND_ID}:rend`;

const NO_RESPITE_DICE = 2;
const PACK_HUNTERS_RANGE = 12;
const PACK_HUNTERS_CRIT = 5;
const BLOODIED_WEAPONS = 'Bloodied Weapons';
const DROMM_LEVEL = 1;

const KANNAT_KEY = 'khorneKannat';
const SCENT_KEY = 'khorneScent';

// Blood for the Blood God! (Garrek's Reavers), Passive: +1 Rend to its melee weapons if it charged.

registerAbility({
  id: GARREK_BLOOD_ID,
  name: 'Blood for the Blood God!',
  kind: 'passive',
  bsdata: true,
  weaponFor: (unit, weapon) =>
    unit.charged && weapon.kind === 'melee' ? { ...weapon, rend: weapon.rend + 1 } : weapon,
});

// Grisly Trophies (Garrek's Reavers), End of Any Turn: 1 blood tithe point when its attacks slew
// an enemy model this turn. Used for you (I458).

registerAbility({
  id: GARREK_TROPHIES_ID,
  name: 'Grisly Trophies',
  kind: 'activated',
  bsdata: true,
});

/** Records the units with Grisly Trophies whose attacks slew enemy models this turn. */
function recordSlew(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const units = s.unitOrder
    .map((id) => s.units[id]!)
    .filter((u) => u.owner === player && hasAbilityId(scenario, u, GARREK_TROPHIES_ID));
  if (units.length === 0) return;
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t !== 'damage' || ev.slain <= 0) continue;
    if (s.units[ev.unit]?.owner === player) continue;
    const by = units.find(
      (u) => ev.source === `${u.name} (fight)` || ev.source === `${u.name} (shoot)`,
    );
    if (!by) continue;
    const st = stateOf(s, player);
    const key = turnKey(s);
    const ids = st.slew?.turn === key ? st.slew.ids : [];
    if (!ids.includes(by.id)) st.slew = { turn: key, ids: [...ids, by.id] };
  }
}

function useGrislyTrophies(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  recordSlew(ctx, player);
  const slew = readState(s, player).slew;
  if (slew?.turn !== turnKey(s)) return;
  for (const id of slew.ids) {
    const unit = s.units[id];
    if (!unit || !hasAbilityId(scenario, unit, GARREK_TROPHIES_ID)) continue;
    gainTithe(ctx, player, 1, `Grisly Trophies (${unit.name})`);
  }
  delete stateOf(s, player).slew;
}

// No Respite (Magore's Fiends), Passive: 2 dice for each of its models slain by a combat attack,
// 1 mortal damage on the attacker for each 5+ (I459).

registerAbility({
  id: MAGORE_NO_RESPITE_ID,
  name: 'No Respite',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: NO_RESPITE_EFFECT_ID,
  name: 'No Respite',
  kind: 'passive',
  effectSlainDice: (eff, target) => (eff.targetUnit === target.id ? NO_RESPITE_DICE : 0),
});

/** Lays No Respite's effect on each of the army's units with it. */
function layNoRespite(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const id of s.unitOrder) {
    const u = s.units[id]!;
    if (u.owner !== player || !hasAbilityId(scenario, u, MAGORE_NO_RESPITE_ID)) continue;
    if (effectsOnUnit(s, u.id).some((e) => e.id === NO_RESPITE_EFFECT_ID)) continue;
    addEffect(s, {
      id: NO_RESPITE_EFFECT_ID,
      name: 'No Respite',
      sourceUnit: u.id,
      targetUnit: u.id,
      owner: player,
      expires: 'battle',
    });
  }
}

// Khornate Hound (Kamandora's Blades), Passive: when it fights while its Kannat token is on the
// battlefield, remove the Kannat for +1 Rend to its Bloodied Weapons for the rest of the phase.

registerAbility({
  id: KHORNATE_HOUND_ID,
  name: 'Khornate Hound',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: HOUND_EFFECT_ID,
  name: 'Khornate Hound',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.name === BLOODIED_WEAPONS
      ? { ...weapon, rend: weapon.rend + 1 }
      : weapon,
});

/** The unit's Kannat token is still on the battlefield. */
export function hasKannat(state: GameState, unit: UnitState): boolean {
  return (
    unit.status === 'battlefield' &&
    !(readState(state, unit.owner).kannatGone ?? []).includes(unit.id)
  );
}

/** Asked as the Kamandora's Blades declare a fight while their Kannat is on the battlefield. */
function askKannat(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'combat') return;
  for (const unit of withAbility(scenario, s, player, KHORNATE_HOUND_ID)) {
    const asked = readState(s, player).kannatAsked;
    const ids = asked?.turn === turnKey(s) ? asked.ids : [];
    if (!unit.fought || ids.includes(unit.id) || !hasKannat(s, unit)) continue;
    if (!s.stack.some((f) => (f.t === 'place' || f.t === 'targets') && frameMentions(f, unit.id))) {
      continue;
    }
    stateOf(s, player).kannatAsked = { turn: turnKey(s), ids: [...ids, unit.id] };
    pushPackChoice(ctx, {
      packId: KHORNE_PACK_ID,
      player,
      key: KANNAT_KEY,
      title: 'Khornate Hound',
      prompt: `Remove ${unit.name}'s Kannat from the battlefield: +1 Rend to their Bloodied Weapons for the rest of the phase?`,
      options: [
        { id: 'yes', label: 'Remove the Kannat' },
        { id: 'no', label: 'Keep it' },
      ],
      min: 1,
      max: 1,
      defaults: ['yes'],
      data: { unit: unit.id },
    });
  }
}

export function useKannat(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  if (!unit || !hasKannat(ctx.s, unit)) return;
  const st = stateOf(ctx.s, unit.owner);
  st.kannatGone = [...(st.kannatGone ?? []), unit.id];
  addEffect(ctx.s, {
    id: HOUND_EFFECT_ID,
    name: 'Khornate Hound',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
  });
  note(
    ctx,
    `Khornate Hound: ${unit.name}'s Kannat is removed; +1 Rend to their Bloodied Weapons this phase.`,
  );
}

// Gather the Skulls (Kamandora's Blades), Once Per Turn (Army), End of Any Turn: used for you on
// the enemy unit in combat with it with the lowest Health, when a D3 can exceed it (I460).

registerAbility({
  id: GATHER_THE_SKULLS_ID,
  name: 'Gather the Skulls',
  kind: 'activated',
  bsdata: true,
});

/** Gather the Skulls' target: the enemy unit in combat with the lowest Health, below 3. */
export function gatherTarget(
  sc: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState | undefined {
  const health = (u: UnitState) => profileOf(sc, u).health;
  return enemiesInCombat(sc, state, unit)
    .filter((e) => isArmyUnit(sc, e) && health(e) < 3)
    .sort((a, b) => health(a) - health(b))[0];
}

function useGatherSkulls(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (armyUsed(s, player, GATHER_THE_SKULLS_ID)) return;
  for (const unit of withAbility(scenario, s, player, GATHER_THE_SKULLS_ID)) {
    const target = gatherTarget(scenario, s, unit);
    if (!target) continue;
    markArmyUsed(s, player, GATHER_THE_SKULLS_ID);
    const roll = rollD3(ctx, player, `Gather the Skulls on ${target.name}`);
    if (roll > profileOf(scenario, target).health) {
      slayOneModel(ctx, target, 'Gather the Skulls');
      gainTithe(ctx, player, 1, 'Gather the Skulls');
    } else note(ctx, 'Gather the Skulls: no model slain.');
    return;
  }
}

// Grisly Trophies (Gorechosen of Dromm), Passive: while Dromm is on the battlefield, the unit has
// Priest (1) and unbinds as if it had Wizard (1).

/** Dromm, Wounder of Worlds (the champion) is alive. */
function drommAlive(sc: Scenario, unit: UnitState): boolean {
  const models = profileOf(sc, unit).models;
  return (
    unit.status === 'battlefield' && unit.models.some((m, i) => m.alive && models[i]?.champion)
  );
}

registerAbility({
  id: DROMM_TROPHIES_ID,
  name: 'Grisly Trophies',
  kind: 'passive',
  bsdata: true,
  priestLevel: (unit, sc) => (drommAlive(sc, unit) ? DROMM_LEVEL : 0),
  unbindLevel: (unit, sc) => (drommAlive(sc, unit) ? DROMM_LEVEL : 0),
});

// The Scent of Blood (Claws of Karanak), Deployment Phase: a Normal Move as if it were your
// movement phase, asked once the armies are set up at the start of the first round (I461).

registerAbility({
  id: SCENT_OF_BLOOD_ID,
  name: 'The Scent of Blood',
  kind: 'activated',
  bsdata: true,
});

function askScent(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.round !== 1) return;
  for (const unit of withAbility(scenario, s, player, SCENT_OF_BLOOD_ID)) {
    const key = `${unit.id}:${SCENT_OF_BLOOD_ID}`;
    if (usedThisBattle(s, player, key)) continue;
    markUsedThisBattle(s, player, key);
    pushPackChoice(ctx, {
      packId: KHORNE_PACK_ID,
      player,
      key: SCENT_KEY,
      title: 'The Scent of Blood',
      prompt: `Make a Normal Move with ${unit.name} before the first turn?`,
      options: [
        { id: 'yes', label: 'Move' },
        { id: 'no', label: 'Stay' },
      ],
      min: 1,
      max: 1,
      defaults: ['yes'],
      data: { unit: unit.id },
    });
  }
}

export function useScent(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  if (!unit || unit.status !== 'battlefield' || inCombat(ctx.scenario, ctx.s, unit)) return;
  note(ctx, `The Scent of Blood: ${unit.name} makes a Normal Move.`);
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: profileOf(ctx.scenario, unit).move,
    dice: [],
    extraMove: true,
  });
}

// Pack Hunters (Claws of Karanak), Passive: combat attacks crit on 5+ while wholly within 12" of a
// friendly Flesh Hounds unit or Karanak.

registerAbility({
  id: PACK_HUNTERS_ID,
  name: 'Pack Hunters',
  kind: 'passive',
  bsdata: true,
  critOn: (self, sit, sc, state) =>
    sit.attacker.id === self.id && sit.mode === 'fight' && packHunting(sc, state, self)
      ? PACK_HUNTERS_CRIT
      : undefined,
});

/** Pack Hunters: wholly within 12" of a friendly Flesh Hounds unit or Karanak. */
export function packHunting(sc: Scenario, state: GameState, unit: UnitState): boolean {
  return unitsOf(state, unit.owner).some(
    (u) =>
      (isNamed(sc, u, 'Flesh Hounds') || hasAbilityId(sc, u, FIRST_OF_THE_PACK_ID)) &&
      unitWhollyWithin(sc, u, unit, PACK_HUNTERS_RANGE),
  );
}

// ─── BK7: Proclamations of Murder and Blood Blessings of Khorne ───────────────────

export const STOKE_THE_FLAMES_ID = '6abc-c075-8a94-29fe';
export const GIFT_OF_APOPLEXY_ID = '77dd-c510-4ce8-092b';
export const FETTERS_OF_BLOOD_ID = '5418-a7a1-8d56-2f4b';
export const BLOOD_BOIL_ID = '7110-35e0-803b-2487';
export const UNCONTROLLABLE_RAGE_ID = 'ce16-4ab0-2908-305f';
export const FINAL_ACT_ID = '3951-df2c-1c3a-2943';

const PRAYER_RANGE = 12;
const ENEMY_PRAYER_RANGE = 18;
const STOKE_HIGH = 6;
const STOKE_RAGE = 1;
const STOKE_HIGH_RAGE = 2;
const APOPLEXY_HIGH = 8;
const APOPLEXY_HIGH_DAMAGE = 3;
const FETTERS_HIGH = 8;
const BLOOD_BOIL_HIGH = 8;
const BLOOD_BOIL_ROLL = 5;
const RAGE_HIGH = 8;
const FINAL_ACT_HIGH = 8;

/** Prayer targets: a visible friendly Blades of Khorne unit wholly within 12" of the chanter. */
const FRIENDLY_KHORNE_TARGET = {
  side: 'friendly' as const,
  range: PRAYER_RANGE,
  whollyWithin: true,
  keywords: [KHORNE],
  filter: (scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
    isArmyUnit(scenario, t),
};
/** Uncontrollable Rage: a visible friendly unit wholly within 12" of the chanter. */
const FRIENDLY_UNIT_TARGET = {
  side: 'friendly' as const,
  range: PRAYER_RANGE,
  whollyWithin: true,
  filter: (scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
    isArmyUnit(scenario, t),
};
/** A visible enemy unit within 18" of the chanter. */
const ENEMY_TARGET = {
  side: 'enemy' as const,
  range: ENEMY_PRAYER_RANGE,
  filter: (scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
    isArmyUnit(scenario, t),
};
/** The chanter is a Blades of Khorne Priest. */
const khornePriest = (scenario: Scenario, _state: GameState, unit: UnitState): boolean =>
  isKhorne(scenario, unit);

/** Lays a prayer's effect on `target` until the start of the chanter's next turn. */
function prayerEffect(
  ctx: Ctx,
  id: string,
  name: string,
  chanter: UnitState,
  target: UnitState,
  data?: { [key: string]: boolean | number },
): void {
  addEffect(ctx.s, {
    id,
    name,
    sourceUnit: chanter.id,
    targetUnit: target.id,
    owner: chanter.owner,
    expires: 'startOfNextTurn',
    ...(data ? { data } : {}),
  });
}

const highRoll = (roll: number | undefined, at: number): boolean => (roll ?? 0) >= at;

// Stoke the Flames, chanting value 3, Unlimited: until your next turn, no rage dice for enemy
// units in combat with the target; 1 rage dice (2 on 6+) if the target is destroyed (I463).

registerAbility({
  id: STOKE_THE_FLAMES_ID,
  name: 'Stoke the Flames',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  unlimited: true,
  target: FRIENDLY_KHORNE_TARGET,
  canUse: khornePriest,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const rage = highRoll(roll, STOKE_HIGH) ? STOKE_HIGH_RAGE : STOKE_RAGE;
    prayerEffect(ctx, STOKE_THE_FLAMES_ID, 'Stoke the Flames', unit, target, { rage });
    note(
      ctx,
      `Stoke the Flames: until your next turn, enemy units in combat with ${target.name} cannot use Fight Through the Pain; ${rage} rage dice if it is destroyed.`,
    );
  },
  effectAuraGrants: (eff, unit, sc, state) => {
    const target = state.units[eff.targetUnit];
    if (!target || target.status !== 'battlefield' || unit.status !== 'battlefield') return {};
    if (unit.owner === eff.owner || unitDistance(sc, unit, target) > COMBAT_RANGE) return {};
    return { noFightThroughThePain: true };
  },
});

/** Stoke the Flames: rage dice for each target destroyed; its effect then ends. */
function stokeDestroyed(ctx: Ctx, player: PlayerId): void {
  const done = (ctx.s.effects ?? []).filter(
    (e) =>
      e.id === STOKE_THE_FLAMES_ID &&
      e.owner === player &&
      ctx.s.units[e.targetUnit]?.status === 'destroyed',
  );
  if (done.length === 0) return;
  ctx.s.effects = (ctx.s.effects ?? []).filter((e) => !done.includes(e));
  const me = ctx.s.players[player];
  for (const eff of done) {
    const rage = typeof eff.data?.rage === 'number' ? eff.data.rage : STOKE_RAGE;
    me.rageDice = (me.rageDice ?? 0) + rage;
    note(
      ctx,
      `Stoke the Flames: ${ctx.s.units[eff.targetUnit]!.name} was destroyed; you gain ${rage} rage dice.`,
    );
  }
}

// Gift of Apoplexy, chanting value 3: until your next turn, D3 mortal damage (3 on 8+) on the
// target after each ability it uses that is not a Move or Fight ability (I464).

registerAbility({
  id: GIFT_OF_APOPLEXY_ID,
  name: 'Gift of Apoplexy',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  target: ENEMY_TARGET,
  canUse: khornePriest,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const high = highRoll(roll, APOPLEXY_HIGH);
    prayerEffect(ctx, GIFT_OF_APOPLEXY_ID, 'Gift of Apoplexy', unit, target, { high });
    note(
      ctx,
      `Gift of Apoplexy: until your next turn, ${target.name} takes ${high ? APOPLEXY_HIGH_DAMAGE : 'D3'} mortal damage after each ability it uses that is not a Move or Fight ability.`,
    );
  },
});

/** Commands that are Move abilities (I49, I64): they do not set off Gift of Apoplexy. */
const MOVE_COMMANDS: readonly string[] = ['redeploy', 'powerThrough'];

/** The abilities `unitId` used in these events that are not Move or Fight abilities (I464). */
export function apoplexyUses(events: readonly GameEvent[], unitId: string): number {
  let uses = 0;
  let shot = false;
  for (const ev of events) {
    if (ev.t === 'command' && ev.unit === unitId && !MOVE_COMMANDS.includes(ev.command)) uses++;
    else if (
      (ev.t === 'cast' || ev.t === 'chant' || ev.t === 'unbind' || ev.t === 'banish') &&
      ev.unit === unitId
    ) {
      uses++;
    } else if (ev.t === 'attacks' && ev.mode === 'shoot' && ev.attacker === unitId) shot = true;
  }
  return uses + (shot ? 1 : 0);
}

/** Gift of Apoplexy: the mortal damage for each ability a target used in this action. */
function apoplexy(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const gifts = (s.effects ?? []).filter((e) => e.id === GIFT_OF_APOPLEXY_ID && e.owner === player);
  if (gifts.length === 0) return;
  const events = [...ctx.events];
  for (const eff of gifts) {
    const unit = s.units[eff.targetUnit];
    if (!unit || unit.status !== 'battlefield') continue;
    const uses = apoplexyUses(events, unit.id);
    for (let i = 0; i < uses && unit.status === 'battlefield'; i++) {
      const amount =
        eff.data?.high === true
          ? APOPLEXY_HIGH_DAMAGE
          : rollD3(ctx, player, `Gift of Apoplexy on ${unit.name}`);
      inflictMortalDamage(ctx, unit, amount, 'Gift of Apoplexy', { immediate: true });
    }
  }
}

// Fetters of Blood, chanting value 4: until your next turn the target (and a second one on 8+)
// cannot Retreat or Run, or be removed to be set up elsewhere or in reserve (I465).

registerAbility({
  id: FETTERS_OF_BLOOD_ID,
  name: 'Fetters of Blood',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: FETTERS_HIGH,
  highChantSecondTarget: true,
  target: ENEMY_TARGET,
  canUse: khornePriest,
  resolve: ({ ctx, unit, target, secondTarget, roll }) => {
    const targets = [target];
    if (secondTarget && secondTarget.id !== target?.id && highRoll(roll, FETTERS_HIGH)) {
      targets.push(secondTarget);
    }
    for (const t of targets) {
      if (!t) continue;
      prayerEffect(ctx, FETTERS_OF_BLOOD_ID, 'Fetters of Blood', unit, t);
      note(
        ctx,
        `Fetters of Blood: until your next turn, ${t.name} cannot Retreat or Run, or be set up elsewhere.`,
      );
    }
  },
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit
      ? { cannotRun: true, cannotRetreat: true, cannotBeSetUpElsewhere: true }
      : {},
});

/**
 * Fetters of Blood: a set-up elsewhere waiting for a fettered unit is dropped; the unit stays where
 * it is and the ability that set it up is still used (I465).
 */
function holdFettered(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  if (!(s.effects ?? []).some((e) => e.id === FETTERS_OF_BLOOD_ID && e.owner === player)) return;
  const held = s.stack.filter(
    (f) =>
      f.t === 'place' &&
      f.reason === 'relocate' &&
      effectsOnUnit(s, f.unit).some((e) => e.id === FETTERS_OF_BLOOD_ID && e.owner === player),
  );
  if (held.length === 0) return;
  s.stack = s.stack.filter((f) => !held.includes(f));
  for (const f of held) {
    if (f.t !== 'place') continue;
    note(ctx, `Fetters of Blood: ${s.units[f.unit]!.name} cannot be set up elsewhere.`);
  }
}

// Blood Boil, chanting value 4: a dice per model in the target, 1 mortal damage per 5+; on 8+ -1 to
// the target's wound rolls until your next turn.

registerAbility({
  id: BLOOD_BOIL_ID,
  name: 'Blood Boil',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  target: ENEMY_TARGET,
  canUse: khornePriest,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const dice = d6s(ctx, aliveCount(target));
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Blood Boil', dice });
    const amount = dice.filter((d) => d >= BLOOD_BOIL_ROLL).length;
    if (highRoll(roll, BLOOD_BOIL_HIGH)) {
      prayerEffect(ctx, BLOOD_BOIL_ID, 'Blood Boil', unit, target);
      note(ctx, `Blood Boil: -1 to ${target.name}'s wound rolls until your next turn.`);
    }
    if (amount > 0) inflictMortalDamage(ctx, target, amount, 'Blood Boil');
  },
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit ? [{ stat: 'wound', value: -1, source: 'Blood Boil' }] : [],
});

// Uncontrollable Rage, chanting value 4, Unlimited: Blood-drenched until your next turn; on 8+ the
// target ignores Wild-eyed Brutality (I466).

registerAbility({
  id: UNCONTROLLABLE_RAGE_ID,
  name: 'Uncontrollable Rage',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  unlimited: true,
  target: FRIENDLY_UNIT_TARGET,
  canUse: khornePriest,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const high = highRoll(roll, RAGE_HIGH);
    prayerEffect(ctx, UNCONTROLLABLE_RAGE_ID, 'Uncontrollable Rage', unit, target, { high });
    note(
      ctx,
      `Uncontrollable Rage: ${target.name} is Blood-drenched until your next turn${high ? ', without Wild-eyed Brutality' : ''}.`,
    );
  },
  effectGrants: (eff, unit, _sc, state) =>
    unit.id === eff.targetUnit && !calmed(state, unit) ? { ignorePositiveSaveModifiers: true } : {},
  effectWeaponFor: (eff, unit, weapon, sc, state) =>
    unit.id === eff.targetUnit &&
    rageEffect(state, unit) === eff &&
    !drenchedEffect(state, unit) &&
    !raging(sc, state, unit)
      ? drenchedWeapon(sc, unit, weapon)
      : weapon,
});

/** The first Uncontrollable Rage effect on `unit` (more than one does not stack). */
const rageEffect = (state: GameState, unit: UnitState) =>
  effectsOnUnit(state, unit.id).find((e) => e.id === UNCONTROLLABLE_RAGE_ID);

/** Uncontrollable Rage on 8+: the effect of Wild-eyed Brutality on `unit` is ignored. */
export const calmed = (state: GameState, unit: UnitState): boolean =>
  effectsOnUnit(state, unit.id).some(
    (e) => e.id === UNCONTROLLABLE_RAGE_ID && e.data?.high === true,
  );

// Final Act of Violence, chanting value 4: until your next turn, a dice (2 on 8+) for each model of
// the target slain by a combat attack; each 5+ is 1 mortal damage on the attacking unit (I467).

registerAbility({
  id: FINAL_ACT_ID,
  name: 'Final Act of Violence',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  target: FRIENDLY_KHORNE_TARGET,
  canUse: khornePriest,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const dice = highRoll(roll, FINAL_ACT_HIGH) ? 2 : 1;
    prayerEffect(ctx, FINAL_ACT_ID, 'Final Act of Violence', unit, target, { dice });
    note(
      ctx,
      `Final Act of Violence: until your next turn, ${dice} dice for each model of ${target.name} slain in combat; each 5+ is 1 mortal damage on the attacker.`,
    );
  },
  // Only the strongest of several on one unit counts: they do not stack.
  effectSlainDice: (eff, target, _sc, state) => {
    if (target.id !== eff.targetUnit) return 0;
    const dice = (e: ActiveEffect): number => (typeof e.data?.dice === 'number' ? e.data.dice : 1);
    const all = effectsOnUnit(state, target.id).filter((e) => e.id === FINAL_ACT_ID);
    const best = all.reduce((a, b) => (dice(b) > dice(a) ? b : a));
    return best === eff ? dice(eff) : 0;
  },
});

// ─── BK7b: Judgements of Khorne ───────────────────────────────────────────────────

export const SUMMON_BLEEDING_ICON_ID = 'bb76-cde-8439-1002';
export const SUMMON_HEXGORGER_SKULLS_ID = 'b6a5-476a-e7d5-9ceb';
export const SUMMON_WRATH_AXE_ID = 'fd45-a955-74b-78f';
export const HATREDS_EDGE_ID = '6e6c-3b92-d121-14c8';
export const HEXGORGERS_ID = 'fa7b-78ca-975e-58d3';
export const HEXGORGER_PARTS_ID = '2885-e482-ada4-9ce2';
export const SIGIL_OF_DOOM_ID = 'ad16-c968-9563-c280';
export const BLEEDING_ICON_WARSCROLL = '9cf2-1402-85ab-c410';
export const HEXGORGER_SKULLS_WARSCROLL = '8499-3fb6-56fa-7b71';
export const WRATH_AXE_WARSCROLL = '2186-5d86-2a34-1f6e';

const JUDGEMENT_CHANT = 4;
const BLEEDING_ICON_RANGE = 18;
const INVOCATION_RANGE = 12;
const INVOCATION_GAP = 9;
const HATREDS_EDGE_ROLL = 8;
const HEXGORGER_RANGE = 8;
const SIGIL_RANGE = 8;
/** The passive Blood Tithe abilities Sigil of Doom can lend. */
const SIGIL_TITHES: readonly string[] = [
  GLORIOUS_COMBAT_ID,
  REVEL_IN_BATTLE_ID,
  SLAUGHTER_TRIUMPHANT_ID,
  CLEAVE_WIDE_ID,
];

/**
 * A Judgements of Khorne summon, chanted by a Blades of Khorne Priest (chanting value 4) while
 * there is no friendly manifestation of that warscroll on the battlefield (I468).
 */
function registerJudgement(
  id: string,
  name: string,
  warscroll: string,
  range: number,
  gap: number,
): void {
  registerAbility({
    id,
    name,
    kind: 'prayer',
    bsdata: true,
    chantingValue: JUDGEMENT_CHANT,
    canUse: (sc, state, unit) =>
      isKhorne(sc, unit) &&
      !isManifestationInPlayOrBanished(state, unit.owner, warscroll) &&
      findSummonPlacement(sc, state, unit, warscroll, range, gap) !== null,
    resolve: ({ ctx, unit }) => {
      if (!setUpManifestation(ctx, unit, warscroll, range, gap)) {
        note(ctx, `${name}: there is no room to set it up.`);
      }
    },
  });
}

// The Bleeding Icon: wholly within 18" and visible; the text sets no distance from enemy units.
registerJudgement(
  SUMMON_BLEEDING_ICON_ID,
  'Summon Bleeding Icon',
  BLEEDING_ICON_WARSCROLL,
  BLEEDING_ICON_RANGE,
  0,
);
registerJudgement(
  SUMMON_HEXGORGER_SKULLS_ID,
  'Summon Hexgorger Skulls',
  HEXGORGER_SKULLS_WARSCROLL,
  INVOCATION_RANGE,
  INVOCATION_GAP,
);
registerJudgement(
  SUMMON_WRATH_AXE_ID,
  'Summon Wrath-axe',
  WRATH_AXE_WARSCROLL,
  INVOCATION_RANGE,
  INVOCATION_GAP,
);

// Multiple Parts (Hexgorger Skulls): two parts within 8" of each other that stand and fall
// together, each armed with a Stream of Molten Blood (the shared rules, `MULTIPLE_PARTS`).
registerAbility({ id: HEXGORGER_PARTS_ID, name: 'Multiple Parts', kind: 'passive', bsdata: true });

const isWizard = (sc: Scenario, unit: UnitState): boolean =>
  (profileOf(sc, unit).wizard ?? 0) > 0 || hasKeyword(sc, unit, 'WIZARD');

// Hexgorgers (Hexgorger Skulls), Passive: -1 to a Wizard's casting rolls (friendly or enemy) for
// each part within 8"; casting rolls only, not chanting or unbinding rolls (I470).
registerAbility({
  id: HEXGORGERS_ID,
  name: 'Hexgorgers',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, sc) => {
    if (unit.status !== 'battlefield' || unit.id === source.id || !isWizard(sc, unit)) return {};
    const parts = modelsWithinRangeOf(sc, source, unit, HEXGORGER_RANGE).length;
    return parts > 0 ? { castingRollBonus: -parts } : {};
  },
});

// Hatred's Edge (Wrath-axe), Any Combat Phase: if it charged this turn, 2D6 against an enemy unit
// in combat with it whose starting size is above 1; on 8+ 1 model is slain.
registerAbility({ id: HATREDS_EDGE_ID, name: "Hatred's Edge", kind: 'activated', bsdata: true });

/** Hatred's Edge's targets: enemy units in combat with the Wrath-axe that started with 2+ models. */
export function hatredsEdgeTargets(sc: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (!unit.charged || usedByUnit(unit, HATREDS_EDGE_ID)) return [];
  return enemiesInCombat(sc, state, unit).filter(
    (e) => !isFactionTerrainUnit(sc, e) && e.models.length > 1,
  );
}

export function useHatredsEdge(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? hatredsEdgeTargets(ctx.scenario, ctx.s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target) {
    illegal("Hatred's Edge: pick an enemy unit of more than 1 model in combat with the Wrath-axe.");
  }
  markUsed(unit, HATREDS_EDGE_ID);
  const dice = roll2D6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: "Hatred's Edge", dice: [...dice] });
  const total = dice[0] + dice[1];
  if (total < HATREDS_EDGE_ROLL) {
    note(ctx, `Hatred's Edge: ${total}, no model is slain.`);
    return;
  }
  note(ctx, `Hatred's Edge: ${total}, a model of ${target.name} is slain.`);
  slayOneModel(ctx, target, "Hatred's Edge");
}

function bk7bCombatOptions(sc: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.phase !== 'combat') return [];
  const out: ReactionOption[] = [];
  for (const u of withAbility(sc, state, player, HATREDS_EDGE_ID)) {
    const targets = hatredsEdgeTargets(sc, state, u);
    if (targets.length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: HATREDS_EDGE_ID,
      name: "Hatred's Edge",
      unit: u.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  return out;
}

// Sigil of Doom (Bleeding Icon), Your Hero Phase: a visible friendly Blades of Khorne unit wholly
// within 8" and a passive Blood Tithe ability not unlocked; a dice equal to or above its cost
// lends the ability to that unit until the start of your next turn (I469).
registerAbility({
  id: SIGIL_OF_DOOM_ID,
  name: 'Sigil of Doom',
  kind: 'activated',
  bsdata: true,
  // Slaughter Triumphant: +1 Attacks if the unit charged this turn; not Companion weapons (I408).
  effectWeaponFor: (eff, unit, weapon, sc, state) =>
    eff.targetUnit === unit.id &&
    eff.data?.tithe === SLAUGHTER_TRIUMPHANT_ID &&
    !unlocked(state, unit.owner, SLAUGHTER_TRIUMPHANT_ID) &&
    unit.charged &&
    isKhorne(sc, unit) &&
    !isCompanion(weapon)
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
  // Revel in Battle: combat attacks against the unit by enemy units that charged this turn lose
  // every weapon ability but Companion.
  effectWeaponAgainst: (eff, sit, sc, state) =>
    eff.targetUnit === sit.target.id &&
    eff.data?.tithe === REVEL_IN_BATTLE_ID &&
    !unlocked(state, sit.target.owner, REVEL_IN_BATTLE_ID) &&
    sit.mode === 'fight' &&
    sit.attacker.owner !== sit.target.owner &&
    sit.attacker.charged &&
    isKhorne(sc, sit.target) &&
    sit.weapon.abilities.some((a) => a.t !== 'companion')
      ? {
          ...sit.weapon,
          abilities: sit.weapon.abilities.filter((a) => a.t === 'companion'),
          abilityText: sit.weapon.abilityText.filter((t) => t.trim() === 'Companion'),
        }
      : undefined,
});

/** Whether the passive Blood Tithe ability `tithe` applies to `unit`: unlocked, or lent to it. */
function titheFor(state: GameState, unit: UnitState, tithe: string): boolean {
  return (
    unlocked(state, unit.owner, tithe) ||
    effectsOnUnit(state, unit.id).some((e) => e.id === SIGIL_OF_DOOM_ID && e.data?.tithe === tithe)
  );
}

/** Sigil of Doom's targets: visible friendly Blades of Khorne units wholly within 8" of the Icon. */
export function sigilTargets(sc: Scenario, state: GameState, icon: UnitState): UnitState[] {
  return unitsOf(state, icon.owner).filter(
    (u) =>
      u.id !== icon.id &&
      isArmyUnit(sc, u) &&
      isKhorne(sc, u) &&
      unitWhollyWithin(sc, icon, u, SIGIL_RANGE) &&
      isUnitVisible(sc, state, icon, u),
  );
}

function sigilOptions(
  sc: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit, decision, 'hero') || !hasAbilityId(sc, unit, SIGIL_OF_DOOM_ID)) {
    return [];
  }
  if (usedByUnit(unit, SIGIL_OF_DOOM_ID)) return [];
  const targets = sigilTargets(sc, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return SIGIL_TITHES.filter((id) => !unlocked(state, unit.owner, id)).map((id) => ({
    t: 'ability',
    abilityId: SIGIL_OF_DOOM_ID,
    name: `Sigil of Doom: ${BLOOD_TITHE_NAMES[id]} (${BLOOD_TITHE_COSTS[id]}+)`,
    kind: 'activated',
    choice: id,
    targets,
  }));
}

export function useSigil(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): void {
  const icon = ctx.s.units[action.unit];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = icon
    ? sigilOptions(ctx.scenario, ctx.s, icon, decision).find(
        (o) => o.t === 'ability' && o.choice === action.choice,
      )
    : undefined;
  if (!icon || option?.t !== 'ability') {
    illegal('Sigil of Doom: pick a passive Blood Tithe ability you have not unlocked.');
  }
  if (!action.target || !option.targets.includes(action.target)) {
    illegal('Sigil of Doom: pick a friendly Blades of Khorne unit wholly within 8" of the Icon.');
  }
  const tithe = action.choice!;
  const target = ctx.s.units[action.target]!;
  markUsed(icon, SIGIL_OF_DOOM_ID);
  const roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: icon.owner, label: 'Sigil of Doom', dice: [roll] });
  const name = BLOOD_TITHE_NAMES[tithe]!;
  if (roll < BLOOD_TITHE_COSTS[tithe]!) {
    note(ctx, `Sigil of Doom: ${roll}, ${name} does not apply to ${target.name}.`);
    return;
  }
  addEffect(ctx.s, {
    id: SIGIL_OF_DOOM_ID,
    name: `Sigil of Doom (${name})`,
    sourceUnit: icon.id,
    targetUnit: target.id,
    owner: icon.owner,
    expires: 'startOfNextTurn',
    data: { tithe },
  });
  note(ctx, `Sigil of Doom: ${roll}, ${name} applies to ${target.name} until your next turn.`);
}

// ─── The extension ────────────────────────────────────────────────────────────────

export const BLADES_OF_KHORNE_EXTENSION: EngineExtension = {
  packId: KHORNE_PACK_ID,
  factions: [KHORNE_FACTION],
  initArmy() {
    return { tithe: 0 };
  },
  startOfRound(ctx, player) {
    // Tempered by Fury (Deployment Phase), once the armies are set up (I420).
    askTempered(ctx, player);
    askScent(ctx, player);
  },
  startOfTurn(ctx, player) {
    endOffering(ctx, player);
    layBeasts(ctx, player);
    watchTrophies(ctx, player);
    layCrimsonHaze(ctx, player);
    layParagon(ctx, player);
    layNoRespite(ctx, player);
    endScorn(ctx, player);
    // The last question pushed is asked first: Skulls for the Skull Throne, then Divine Scorn.
    askScorn(ctx, player);
    askSkulls(ctx, player);
  },
  startOfPhase(ctx, player) {
    askSlaughterborn(ctx, player);
    askRedAngel(ctx, player);
  },
  afterAction(ctx, player) {
    layBeasts(ctx, player);
    settleMurderlust(ctx, player);
    settleLeaving(ctx, player);
    settleFrenzied(ctx, player);
    recordDealt(ctx, player);
    recordSlew(ctx, player);
    collarDamage(ctx, player);
    butchersOfNations(ctx, player);
    settleCeaseless(ctx, player);
    settleCrushing(ctx, player);
    gruesomeBombardment(ctx, player);
    trackGrind(ctx, player);
    outrageousCarnage(ctx, player);
    stokeDestroyed(ctx, player);
    apoplexy(ctx, player);
    holdFettered(ctx, player);
    earnTithe(ctx, player);
  },
  afterActionChoices(ctx, player) {
    const from = ctx.events.length;
    altarDestroyed(ctx, player);
    earnTithe(ctx, player, from);
    askMurderlust(ctx, player);
    resolveGrind(ctx, player);
    resolveFlow(ctx, player);
    askFlow(ctx, player);
    askRedAngelTarget(ctx, player);
    askLoathe(ctx, player);
    askKannat(ctx, player);
  },
  turnEndChoices(ctx, player) {
    endOffering(ctx, player);
    recordRage(ctx, player);
    recordDealt(ctx, player);
    useButchersBlade(ctx, player);
    useKillerOfKings(ctx, player);
    useFeast(ctx, player);
    useBloodfury(ctx, player);
    useSkullCollector(ctx, player);
    useEagerKillers(ctx, player);
    useEternalDuel(ctx, player);
    useRealityAxe(ctx, player);
    useGrislyTrophies(ctx, player);
    useGatherSkulls(ctx, player);
    askDrawn(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...mysticOption(scenario, state, unit, decision),
      ...altarOptions(scenario, state, unit, decision),
      ...frenziedOption(scenario, state, unit, decision),
      ...sacrificeOption(scenario, state, unit, decision),
      ...whippedOption(scenario, state, unit, decision),
      ...runesOption(scenario, state, unit, decision),
      ...slaughterousOption(scenario, state, unit, decision),
      ...tramplingOption(scenario, state, unit, decision),
      ...offeringOption(scenario, state, unit, decision),
      ...beckonOption(scenario, state, unit, decision),
      ...shatteringOption(scenario, state, unit, decision),
      ...bk6eUnitOptions(scenario, state, unit, decision),
      ...sigilOptions(scenario, state, unit, decision),
    ];
  },
  endOfPhaseOptions(scenario, state, player) {
    return [
      ...bk6EndOfPhaseOptions(scenario, state, player),
      ...bk6cEndOfPhaseOptions(scenario, state, player),
      ...bk6eEndOfPhaseOptions(scenario, state, player),
    ];
  },
  startOfCombatOptions(scenario, state, player) {
    return [
      ...punishOptions(scenario, state, player),
      ...combatWindowOptions(scenario, state, player),
      ...bk6eCombatOptions(scenario, state, player),
      ...bk7bCombatOptions(scenario, state, player),
    ];
  },
  useAbility(ctx, action) {
    const owner = ctx.s.units[action.unit]?.owner ?? ctx.s.active;
    switch (action.abilityId) {
      case PUNISH_THE_PACIFIST_ID:
        usePunish(ctx, owner);
        return true;
      case MURDER_THE_MYSTIC_ID:
        useMurderTheMystic(
          ctx,
          action.unit,
          action.targets ?? (action.target ? [action.target] : []),
        );
        return true;
      case ASCEND_THE_ALTAR_ID:
        useAscend(ctx, action.unit, action.target);
        return true;
      case HATRED_OF_SORCERY_ID:
        useHatred(ctx, action.unit);
        return true;
      case DESCEND_THE_ALTAR_ID:
        useDescend(ctx, action.unit);
        return true;
      case FRENZIED_TASKMASTER_ID:
        useFrenzied(ctx, action.unit, action.target);
        return true;
      case SCORPION_TAILS_ID:
        useScorpionTails(ctx, action.unit, action.target);
        return true;
      case BRING_ME_THEIR_SKULL_ID:
        useBringMe(ctx, action.unit, action.target);
        return true;
      case BLOOD_SACRIFICE_ID:
        useSacrifice(ctx, action.unit, action.target);
        return true;
      case RAGE_OF_KHORNE_ID:
        useRage(ctx, action.unit);
        return true;
      case WHIPPED_TO_FURY_ID:
        useWhipped(ctx, action.unit, action.target);
        return true;
      case BONE_CRUSHING_STRIKES_ID:
        useBoneCrushing(ctx, action.unit, action.target);
        return true;
      case DESECRATING_BLOOD_RUNES_ID:
        useRunes(ctx, action.unit);
        return true;
      case HORRIFIC_PREDATORS_ID:
        useHorrificPredators(ctx, action.unit, action.target);
        return true;
      case HERALD_OF_TRAMPLING_DEATH_ID:
        useTrampling(ctx, action.unit, action.target);
        return true;
      case OFFERING_OF_BLOOD_ID:
        useOffering(ctx, action.unit, action.target);
        return true;
      case CEASELESS_VIOLENCE_ID:
        useCeaseless(ctx, action.unit);
        return true;
      case VENGEANCE_OF_KHORNE_ID:
        useVengeance(ctx, action.unit, action.target);
        return true;
      case COMMANDER_OF_TYRANTS_ID:
        useCommander(ctx, action.unit, action.target);
        return true;
      case ENSNARING_LASH_ID:
        useLash(ctx, action.unit, action.target);
        return true;
      case BECKON_THE_HUNT_ID:
        useBeckon(ctx, action.unit, action.target);
        return true;
      case SHATTERING_CHARGE_ID:
        useShattering(ctx, action.unit, action.target);
        return true;
      case ROAR_OF_TOTAL_RAGE_ID:
        useRoar(ctx, action.unit, action.target);
        return true;
      case PREY_OF_THE_BLOOD_GOD_ID:
        usePrey(ctx, action.unit, action.target);
        return true;
      case STALK_THE_PREY_ID:
        useStalk(ctx, action.unit, action.target);
        return true;
      case HEROES_BANE_ID:
        useBane(ctx, action.unit, action.target);
        return true;
      case RETINUE_OF_BLOOD_ID:
        useRetinue(ctx, action.unit);
        return true;
      case MASTER_OF_THE_GORETIDE_ID:
        useGoretide(ctx, action.unit, action.target);
        return true;
      case ASCENDED_WARLORD_ID:
        useWarlord(ctx, action.unit);
        return true;
      case BESTIAL_LEAP_ID:
        useLeap(ctx, action.unit);
        return true;
      case HATREDS_EDGE_ID:
        useHatredsEdge(ctx, action.unit, action.target);
        return true;
      case SIGIL_OF_DOOM_ID:
        useSigil(ctx, action);
        return true;
      default:
        if (SLAUGHTEROUS_IDS.includes(action.abilityId)) {
          useSlaughterous(ctx, action.unit, action.target);
          return true;
        }
        return false;
    }
  },
  onChoice(ctx, frame, ids) {
    const unit = String(frame.data?.unit ?? '');
    const dice = Array.isArray(frame.data?.dice) ? (frame.data.dice as number[]) : [];
    switch (frame.key) {
      case SKULLS_KEY:
        if (!ids[0]) return;
        unlockTithe(ctx, frame.player, ids[0]);
        // Divine Scorn can be used at the start of this turn once unlocked.
        if (ids[0] === DIVINE_SCORN_ID) askScorn(ctx, frame.player);
        // Blood-drenched reacts to Skulls for the Skull Throne: it is asked first.
        askDrenched(ctx, frame.player);
        return;
      case DRENCHED_KEY:
        if (ids[0]) drench(ctx, frame.player, ids[0]);
        return;
      case SCORN_KEY:
        useScorn(ctx, frame.player, ids);
        return;
      case LUST_KEY:
        if (ids[0] === 'yes') rollMurderlust(ctx, frame.player, unit, dice);
        return;
      case LUST_DIE_KEY: {
        const pick = ids[0] ?? 'keep';
        if (pick === 'keep') return;
        replaceChargeDie(
          ctx,
          frame.player,
          unit,
          dice,
          Number(pick.slice(1)),
          Number(frame.data?.die ?? 0),
        );
        return;
      }
      case HATRED_KEY:
        resolveHatred(ctx, unit, ids);
        return;
      case TEMPERED_KEY:
        if (ids[0]) useTempered(ctx, frame.player, unit, ids[0]);
        return;
      case RUNES_KEY:
        if (ids[0]) placeRunes(ctx, unit, ids[0]);
        return;
      case FLOW_KEY:
        answerFlow(ctx, frame.player, unit, ids);
        return;
      case DRAWN_KEY:
        if (ids[0]) useDrawn(ctx, frame.player, unit, ids[0]);
        return;
      case RED_ANGEL_KEY:
        if (ids[0] === 'yes') useRedAngel(ctx, frame.player, unit);
        return;
      case RED_ANGEL_TARGET_KEY:
        if (ids[0]) redAngelStrike(ctx, unit, ids[0]);
        return;
      case SLAUGHTERBORN_KEY:
        if (ids[0] === 'yes') useSlaughterborn(ctx, frame.player, unit);
        return;
      case KANNAT_KEY:
        if (ids[0] === 'yes') useKannat(ctx, unit);
        return;
      case SCENT_KEY:
        if (ids[0] === 'yes') useScent(ctx, unit);
        return;
      case LOATHE_KEY:
        if (ids[0] === 'yes') useLoathe(ctx, unit, String(frame.data?.caster ?? ''));
        return;
      case BLOODFURY_KEY:
        if (ids[0]) {
          resolveBloodfury(
            ctx,
            unit,
            Number(frame.data?.model ?? 0),
            String(frame.data?.weapon ?? ''),
            ids[0],
          );
        }
        return;
    }
  },
};

registerExtension(BLADES_OF_KHORNE_EXTENSION);

// ─── NPC ──────────────────────────────────────────────────────────────────────────

/** The Blood Tithe ability the NPC unlocks: the first useful one it can afford in this order. */
const NPC_TITHE_ORDER: readonly string[] = [
  CLEAVE_WIDE_ID,
  SLAUGHTER_TRIUMPHANT_ID,
  GLORIOUS_COMBAT_ID,
  REVEL_IN_BATTLE_ID,
  PUNISH_THE_PACIFIST_ID,
  MURDERLUST_ID,
  MURDER_THE_MYSTIC_ID,
  DIVINE_SCORN_ID,
];

export function npcTithePick(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  affordable: readonly string[],
): string | undefined {
  const foe = opponent(player);
  const foes = state.unitOrder.map((id) => state.units[id]!).filter((u) => u.owner === foe);
  const useful = (id: string): boolean => {
    switch (id) {
      case GLORIOUS_COMBAT_ID:
        return foes.some((u) => profileOf(scenario, u).weapons.some((w) => w.kind === 'ranged'));
      case MURDER_THE_MYSTIC_ID:
        return (
          scenario.armies[foe].manifestationLore !== null || foes.some((u) => u.isManifestation)
        );
      case DIVINE_SCORN_ID:
        return foes.some((u) => isWizardOrPriest(scenario, u));
      default:
        return true;
    }
  };
  return NPC_TITHE_ORDER.find((id) => affordable.includes(id) && useful(id));
}

/** Blood-drenched: a Monster first, then a non-Monster Daemon, then the rest, by points. */
function npcDrenchPick(scenario: Scenario, units: UnitState[]): UnitState | undefined {
  const rank = (u: UnitState): number =>
    hasKeyword(scenario, u, 'MONSTER') ? 0 : hasKeyword(scenario, u, 'DAEMON') ? 1 : 2;
  const points = (u: UnitState): number => profileOf(scenario, u).points ?? 0;
  return [...units].sort((a, b) => rank(a) - rank(b) || points(b) - points(a))[0];
}

/** Punish the Pacifist is worth it when the enemy loses at least a third as much as the army. */
function npcPunishWorth(scenario: Scenario, state: GameState, player: PlayerId): boolean {
  const targets = pacifists(scenario, state, player);
  const enemies = targets.filter((u) => u.owner !== player).length;
  const own = targets.length - enemies;
  return enemies > 0 && enemies * 3 >= own;
}

/**
 * The NPC unlocks the first useful Blood Tithe ability it can afford (Cleave Wide the Grin of
 * Khorne, Slaughter Triumphant, Glorious Combat or Naught against shooting, Revel in Battle,
 * Punish the Pacifist, Murderlust, Murder the Mystic against manifestations, Divine Scorn against
 * Wizards and Priests), drenches its Monster (else a Daemon, else its unit worth the most
 * points), uses Murderlust on a failed charge a 6 would save, Divine Scorn on the highest power
 * levels, Punish the Pacifist when the enemy loses at least a third as much as the army, Murder
 * the Mystic on every enemy manifestation it can, puts a Priest on the Skull Altar as soon as it
 * can, uses Hatred of Sorcery whenever it can, and brings the Invoker down from round 4 (I411).
 * Before round 4 it walks a Priest that can reach the altar this movement phase to within 3" of
 * it, and keeps it there, so that it ascends in the next hero phase (BK8, I472).
 */
export const BLADES_OF_KHORNE_NPC: NpcHook = {
  packId: KHORNE_PACK_ID,
  factions: [KHORNE_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (!d) return null;
    const { scenario } = engine;
    if (d.kind === 'place' && d.player === player) return npcPlace(engine, state, player, d.unit);
    if (d.kind === 'reaction' && d.player === player) {
      const punish = d.options.find(
        (o) => o.ability === 'pack' && o.abilityId === PUNISH_THE_PACIFIST_ID,
      );
      if (punish && npcPunishWorth(scenario, state, player)) {
        return { t: 'ability', unit: punish.unit, abilityId: PUNISH_THE_PACIFIST_ID };
      }
      for (const o of d.options) {
        if (o.ability !== 'pack' || !o.abilityId) continue;
        const action = npcReaction(scenario, state, o);
        if (action) return action;
      }
      return null;
    }
    if (d.kind !== 'main' || state.active !== player || state.stack.length !== 0) return null;
    for (const unit of unitsOf(state, player)) {
      for (const option of BLADES_OF_KHORNE_EXTENSION.unitOptions!(scenario, state, unit, d)) {
        if (option.t !== 'ability') continue;
        const action = npcAbility(scenario, state, unit, option);
        if (action) return action;
      }
    }
    if (d.phase === 'movement') return npcAltarWalk(engine, state, player);
    return npcPrayer(engine, state, player);
  },
};

// ─── NPC: the Skull Altar (BK8) ───────────────────────────────────────────────────

/**
 * The Priest the NPC puts on the Skull Altar, while the altar has no Invoker and the battle is
 * before round 4: a Blades of Khorne Infantry Priest on the battlefield and not in combat, the
 * general last (its Icon and its fighting are wanted at the front), then the nearest (I472).
 */
function npcAltarPriest(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): { priest: UnitState; altar: UnitState } | null {
  if (state.round >= NPC_DESCEND_ROUND || readState(state, player).invoker) return null;
  const altar = skullAltarOf(scenario, state, player);
  if (!altar || altar.status !== 'battlefield') return null;
  const general = (u: UnitState) => scenario.armies[player].units[u.armyIndex]?.general === true;
  const priest = unitsOf(state, player)
    .filter(
      (u) =>
        isArmyUnit(scenario, u) &&
        isKhorne(scenario, u) &&
        hasKeyword(scenario, u, 'INFANTRY') &&
        (hasKeyword(scenario, u, 'PRIEST') || priestLevelOf(scenario, u) > 0) &&
        !inCombat(scenario, state, u),
    )
    .sort(
      (a, b) =>
        Number(general(a)) - Number(general(b)) ||
        unitDistance(scenario, a, altar) - unitDistance(scenario, b, altar),
    )[0];
  return priest ? { priest, altar } : null;
}

/**
 * The altar Priest's Normal Move in the movement phase, when it can end the move within 3" of
 * the altar (so that it ascends in the next hero phase); null to leave the phase to the baseline.
 */
function npcAltarWalk(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const pick = npcAltarPriest(engine.scenario, state, player);
  if (!pick) return null;
  const { priest, altar } = pick;
  const move = engine
    .unitOptions(state, priest.id)
    .find((o) => o.t === 'move' && o.kind === 'normal');
  if (move?.t !== 'move') return null;
  const gap = unitDistance(engine.scenario, priest, altar);
  if (gap <= ALTAR_REACH || gap - ALTAR_REACH > move.allowance) return null;
  // Only when the move can end within 3" of the altar (tried on the move's own set-up).
  const action: Action = { t: 'move', unit: priest.id, kind: 'normal' };
  const after = engine.apply(state, action).state;
  const d = engine.decision(after);
  if (d?.kind !== 'place' || d.unit !== priest.id) return null;
  const spot = npcAltarSpot(engine, after, after.units[priest.id]!, altar, d.allowance);
  return spot?.t === 'place' ? action : null;
}

/**
 * The shortest legal move (in 0.5" steps, turning up to 70 degrees) toward the altar that ends
 * within 3" of it, else null; staying put when the Priest is within 3" already.
 */
function npcAltarSpot(
  engine: Engine,
  state: GameState,
  priest: UnitState,
  altar: UnitState,
  allowance: number,
): Action | null {
  const { scenario } = engine;
  const reach = ALTAR_REACH - 0.25;
  if (unitDistance(scenario, priest, altar) <= reach) return { t: 'pass' };
  const c = unitCentre(priest);
  const a0 = unitCentre(altar);
  const toward = Math.atan2(a0.y - c.y, a0.x - c.x);
  for (let dist = 0.5; dist <= allowance + DIST_EPS; dist += 0.5) {
    for (const turn of [0, 20, -20, 45, -45, 70, -70]) {
      const a = toward + (turn * Math.PI) / 180;
      const p = shiftPlacement(currentPlacement(priest), Math.cos(a) * dist, Math.sin(a) * dist);
      if (!unitsWithin(scenario, movedTo(priest, p), altar, reach)) continue;
      if (engine.checkPlacement(state, p).length === 0) return { t: 'place', placement: p };
    }
  }
  return null;
}

// ─── NPC: prayers (BK7) ───────────────────────────────────────────────────────────

/** The Khorne prayers the NPC picks for itself; the others are left to the baseline NPC. */
const NPC_PRAYERS: readonly string[] = [
  FETTERS_OF_BLOOD_ID,
  GIFT_OF_APOPLEXY_ID,
  FINAL_ACT_ID,
  UNCONTROLLABLE_RAGE_ID,
  // Last: nothing better to chant (BK8).
  STOKE_THE_FLAMES_ID,
];
/** Uncontrollable Rage: on a unit this close to an enemy unit. */
const NPC_RAGE_GAP = 12;
/** Final Act of Violence: on a unit in combat with at least this many models. */
const NPC_FINAL_ACT_MODELS = 3;

/** The Judgements of Khorne the NPC chants first, while it has none of them on the battlefield. */
const NPC_SUMMONS: readonly string[] = [
  SUMMON_WRATH_AXE_ID,
  SUMMON_BLEEDING_ICON_ID,
  SUMMON_HEXGORGER_SKULLS_ID,
];

/** A hero-phase prayer for one of the NPC's Priests, or null to leave it to the baseline NPC. */
function npcPrayer(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  if (state.phase !== 'hero') return null;
  for (const unit of unitsOf(state, player)) {
    if (unit.status !== 'battlefield' || priestLevelOf(scenario, unit) === 0) continue;
    const options = engine
      .unitOptions(state, unit.id)
      .filter(
        (o): o is Extract<UnitOption, { t: 'ability' }> =>
          o.t === 'ability' &&
          o.kind === 'prayer' &&
          (NPC_PRAYERS.includes(o.abilityId) || NPC_SUMMONS.includes(o.abilityId)),
      );
    // A summon has no target; the engine sets the manifestation up.
    const summon = NPC_SUMMONS.find((id) => options.some((o) => o.abilityId === id));
    if (summon) return { t: 'ability', unit: unit.id, abilityId: summon };
    for (const id of NPC_PRAYERS) {
      const option = options.find((o) => o.abilityId === id);
      if (!option) continue;
      const target = npcPrayerTarget(scenario, state, id, option.targets);
      if (target) return { t: 'ability', unit: unit.id, abilityId: id, target };
    }
  }
  return null;
}

/** Sigil of Doom's lent abilities, best first: in combat, about to charge, or out of reach. */
const NPC_SIGIL_IN_COMBAT: readonly string[] = [CLEAVE_WIDE_ID, REVEL_IN_BATTLE_ID];
const NPC_SIGIL_CHARGING: readonly string[] = [SLAUGHTER_TRIUMPHANT_ID, CLEAVE_WIDE_ID];
const NPC_SIGIL_AWAY: readonly string[] = [GLORIOUS_COMBAT_ID, REVEL_IN_BATTLE_ID];
/** Sigil of Doom: a unit this close to an enemy unit is about to charge. */
const NPC_SIGIL_CHARGE_GAP = 12;

/** The unit and Blood Tithe ability the NPC picks for Sigil of Doom, or null for none. */
function npcSigil(
  scenario: Scenario,
  state: GameState,
  targets: readonly string[],
): { target: string; tithe: string } | null {
  const target = npcMostPoints(scenario, state, [...targets]);
  if (!target) return null;
  const unit = state.units[target]!;
  const order = inCombat(scenario, state, unit)
    ? NPC_SIGIL_IN_COMBAT
    : npcEnemyGap(scenario, state, unit) <= NPC_SIGIL_CHARGE_GAP
      ? NPC_SIGIL_CHARGING
      : NPC_SIGIL_AWAY;
  const offered = SIGIL_TITHES.filter((id) => !unlocked(state, unit.owner, id));
  const tithe = order.find((id) => offered.includes(id)) ?? offered[0];
  return tithe ? { target, tithe } : null;
}

/** The target the NPC picks for the prayer `id`, or undefined to skip it. */
function npcPrayerTarget(
  scenario: Scenario,
  state: GameState,
  id: string,
  targets: readonly string[],
): string | undefined {
  const units = targets
    .map((t) => state.units[t]!)
    .filter((u) => !effectsOnUnit(state, u.id).some((e) => e.id === id));
  const pick = (list: UnitState[]) =>
    npcMostPoints(
      scenario,
      state,
      list.map((u) => u.id),
    );
  switch (id) {
    // An enemy unit in combat, so that it cannot Retreat.
    case FETTERS_OF_BLOOD_ID:
      return pick(units.filter((u) => inCombat(scenario, state, u)));
    // An enemy Wizard or Priest, or a unit that can shoot.
    case GIFT_OF_APOPLEXY_ID:
      return pick(
        units.filter(
          (u) =>
            (profileOf(scenario, u).wizard ?? 0) > 0 ||
            priestLevelOf(scenario, u) > 0 ||
            profileOf(scenario, u).weapons.some((w) => w.kind === 'ranged'),
        ),
      );
    // A friendly unit of several models in combat.
    case FINAL_ACT_ID:
      return pick(
        units.filter((u) => inCombat(scenario, state, u) && aliveCount(u) >= NPC_FINAL_ACT_MODELS),
      );
    // A friendly unit near the enemy that is not drenched already.
    case UNCONTROLLABLE_RAGE_ID:
      return pick(
        units.filter(
          (u) =>
            !drenchedEffect(state, u) &&
            !raging(scenario, state, u) &&
            unitsOf(state, opponent(u.owner)).some(
              (e) => isArmyUnit(scenario, e) && unitsWithin(scenario, u, e, NPC_RAGE_GAP),
            ),
        ),
      );
    // A friendly unit in combat, the one worth the most points (BK8).
    case STOKE_THE_FLAMES_ID:
      return pick(units.filter((u) => inCombat(scenario, state, u)));
    default:
      return undefined;
  }
}

function npcAbility(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  option: Extract<UnitOption, { t: 'ability' }>,
): Action | null {
  switch (option.abilityId) {
    case SIGIL_OF_DOOM_ID: {
      const pick = npcSigil(scenario, state, option.targets);
      return pick && pick.tithe === option.choice
        ? {
            t: 'ability',
            unit: unit.id,
            abilityId: option.abilityId,
            target: pick.target,
            choice: pick.tithe,
          }
        : null;
    }
    case MURDER_THE_MYSTIC_ID: {
      const value = (id: string) => profileOf(scenario, state.units[id]!).banishment ?? 7;
      const targets = [...option.targets]
        .sort((a, b) => value(a) - value(b))
        .slice(0, MYSTIC_TARGETS);
      return { t: 'ability', unit: unit.id, abilityId: option.abilityId, targets };
    }
    case ASCEND_THE_ALTAR_ID: {
      // The altar Priest (the general last, I472), else the first Priest that can.
      const chosen = npcAltarPriest(scenario, state, unit.owner)?.priest.id;
      const target = chosen && option.targets.includes(chosen) ? chosen : option.targets[0];
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case HATRED_OF_SORCERY_ID:
      return { t: 'ability', unit: unit.id, abilityId: option.abilityId };
    case DESCEND_THE_ALTAR_ID:
      return state.round >= NPC_DESCEND_ROUND
        ? { t: 'ability', unit: unit.id, abilityId: option.abilityId }
        : null;
    case BLOOD_SACRIFICE_ID: {
      const target = npcSacrificeTarget(scenario, state, unit, option.targets);
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case WHIPPED_TO_FURY_ID: {
      // The target nearest an enemy unit, not in combat: it can run and still charge.
      const free = option.targets.filter((id) => !inCombat(scenario, state, state.units[id]!));
      const gap = (id: string) => npcEnemyGap(scenario, state, state.units[id]!);
      const target = [...free].sort((a, b) => gap(a) - gap(b))[0];
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case DESECRATING_BLOOD_RUNES_ID:
      // Only on an objective (the default answer picks one first).
      return runePlaces(scenario, state, unit).some((p) => p.kind === 'objective')
        ? { t: 'ability', unit: unit.id, abilityId: option.abilityId }
        : null;
    case FRENZIED_TASKMASTER_ID: {
      // The target nearest an enemy unit: it moves on toward it.
      const gap = (id: string) => npcEnemyGap(scenario, state, state.units[id]!);
      const target = [...option.targets].sort((a, b) => gap(a) - gap(b))[0];
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case HERALD_OF_TRAMPLING_DEATH_ID: {
      const target = npcTrampling(state, unit, option.targets);
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case OFFERING_OF_BLOOD_ID: {
      const target = npcOffering(scenario, state, unit, option.targets);
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case BECKON_THE_HUNT_ID: {
      const target = npcBeckon(scenario, state, option.targets);
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case SHATTERING_CHARGE_ID: {
      // Infantry first (3 more mortal damage), then the weakest.
      const infantry = option.targets.filter((id) =>
        hasKeyword(scenario, state.units[id]!, 'INFANTRY'),
      );
      const target = npcWeakest(scenario, state, infantry.length > 0 ? infantry : option.targets);
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case PREY_OF_THE_BLOOD_GOD_ID: {
      // The enemy Hero on the battlefield worth the most points; a new one once the quarry is gone.
      const quarry = quarryOf(state, unit);
      if (quarry && quarry.status !== 'destroyed') return null;
      const target = npcMostPoints(scenario, state, option.targets);
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case STALK_THE_PREY_ID: {
      // Out of combat and more than 12" from the quarry: set up just out of its reach (I447).
      const quarry = quarryOf(state, unit);
      if (!quarry || inCombat(scenario, state, unit)) return null;
      if (unitDistance(scenario, unit, quarry) <= NPC_STALK_GAP) return null;
      const hounds = option.targets.find((id) => !inCombat(scenario, state, state.units[id]!));
      if (option.targets.length > 0 && !hounds) return null;
      return hounds
        ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target: hounds }
        : { t: 'ability', unit: unit.id, abilityId: option.abilityId };
    }
    case RETINUE_OF_BLOOD_ID:
      return npcRetinue(scenario, state, unit)
        ? { t: 'ability', unit: unit.id, abilityId: option.abilityId }
        : null;
    case MASTER_OF_THE_GORETIDE_ID: {
      const target = npcMostPoints(scenario, state, option.targets);
      return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
    }
    case BESTIAL_LEAP_ID:
      return { t: 'ability', unit: unit.id, abilityId: option.abilityId };
    default:
      if (SLAUGHTEROUS_IDS.includes(option.abilityId)) {
        const target = npcWeakest(scenario, state, option.targets);
        return target ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target } : null;
      }
      return null;
  }
}

/**
 * Beckon the Hunt: the friendly unit not in combat that is nearest an enemy unit, when that enemy
 * is close enough to charge after a move (I446).
 */
function npcBeckon(
  scenario: Scenario,
  state: GameState,
  ids: readonly string[],
): string | undefined {
  const gap = (id: string) => npcEnemyGap(scenario, state, state.units[id]!);
  const reach = (id: string) => profileOf(scenario, state.units[id]!).move + NPC_BECKON_REACH;
  return ids
    .filter((id) => !inCombat(scenario, state, state.units[id]!) && gap(id) <= reach(id))
    .sort((a, b) => gap(a) - gap(b))[0];
}

/** Commander of Tyrants: the unit in combat that has not fought, with the most models (I446). */
function npcCommander(
  state: GameState,
  scenario: Scenario,
  ids: readonly string[],
): string | undefined {
  const alive = (id: string) => state.units[id]!.models.filter((m) => m.alive).length;
  return ids
    .filter((id) => !state.units[id]!.fought && inCombat(scenario, state, state.units[id]!))
    .sort((a, b) => alive(b) - alive(a))[0];
}

/** Herald of Trampling Death: once the Skullmaster or the Bloodcrushers charged this turn. */
function npcTrampling(
  state: GameState,
  herald: UnitState,
  ids: readonly string[],
): string | undefined {
  const charged = ids.filter((id) => state.units[id]!.charged);
  return charged[0] ?? (herald.charged ? ids[0] : undefined);
}

/**
 * Offering of Blood: only for a power level the army's prayer lore can use, on the friendly unit
 * that loses no model to the 3 damage points and has the most wounds left (never a Hero).
 */
function npcOffering(
  scenario: Scenario,
  state: GameState,
  herald: UnitState,
  ids: readonly string[],
): string | undefined {
  if (offeringBonus(scenario, herald) <= 0) return undefined;
  if (!scenario.armies[herald.owner].prayerLore) return undefined;
  const left = (u: UnitState) =>
    u.models.filter((m) => m.alive).length * profileOf(scenario, u).health - u.damage;
  const safe = ids
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        !hasKeyword(scenario, u, 'HERO') &&
        u.damage + OFFERING_DAMAGE < profileOf(scenario, u).health,
    );
  return safe.sort((a, b) => left(b) - left(a))[0]?.id;
}

/** Ceaseless Violence: when some of the Bloodletters' models are not within an enemy's combat range. */
function npcCeaseless(scenario: Scenario, state: GameState, unitId: string): boolean {
  const unit = state.units[unitId];
  if (!unit) return false;
  const enemies = enemiesInCombat(scenario, state, unit).flatMap((e) =>
    unitFootprints(scenario, e),
  );
  return unit.models.some(
    (m, i) =>
      m.alive &&
      !enemies.some(
        (e) => footprintGap(modelFootprint(scenario, unit, i), e) <= COMBAT_RANGE + DIST_EPS,
      ),
  );
}

/** The unit among `ids` worth the most points. */
function npcMostPoints(
  scenario: Scenario,
  state: GameState,
  ids: readonly string[],
): string | undefined {
  const points = (id: string) => profileOf(scenario, state.units[id]!).points ?? 0;
  return [...ids].sort((a, b) => points(b) - points(a))[0];
}

/** Retinue of Blood: once one of its targets is in combat. */
function npcRetinue(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return retinueTargets(scenario, state, unit).some((u) => inCombat(scenario, state, u));
}

/** The unit among `ids` with the fewest wounds left. */
function npcWeakest(
  scenario: Scenario,
  state: GameState,
  ids: readonly string[],
): string | undefined {
  const left = (u: UnitState) =>
    u.models.filter((m) => m.alive).length * profileOf(scenario, u).health - u.damage;
  return ids.map((id) => state.units[id]!).sort((a, b) => left(a) - left(b))[0]?.id;
}

/** Blood Sacrifice: on the enemy unit with the fewest wounds left; never on a friendly unit. */
function npcSacrificeTarget(
  scenario: Scenario,
  state: GameState,
  priest: UnitState,
  ids: readonly string[],
): string | undefined {
  const enemies = ids.filter((id) => state.units[id]!.owner !== priest.owner);
  return npcWeakest(scenario, state, enemies);
}

/** The NPC's pack reactions: each is used when it has a target. */
function npcReaction(scenario: Scenario, state: GameState, o: ReactionOption): Action | null {
  if (o.abilityId === CEASELESS_VIOLENCE_ID) {
    return npcCeaseless(scenario, state, o.unit)
      ? { t: 'ability', unit: o.unit, abilityId: o.abilityId }
      : null;
  }
  if (o.abilityId === ASCENDED_WARLORD_ID || o.abilityId === BESTIAL_LEAP_ID) {
    return { t: 'ability', unit: o.unit, abilityId: o.abilityId };
  }
  if (o.abilityId === RETINUE_OF_BLOOD_ID) {
    return npcRetinue(scenario, state, state.units[o.unit]!)
      ? { t: 'ability', unit: o.unit, abilityId: o.abilityId }
      : null;
  }
  if (o.abilityId === RAGE_OF_KHORNE_ID) {
    // Once per battle: kept for a combat phase with 2 or more Bloodbound units in combat.
    const engaged = unitsOf(state, state.units[o.unit]!.owner).filter(
      (u) => isBloodbound(scenario, u) && inCombat(scenario, state, u),
    );
    return engaged.length >= 2 ? { t: 'ability', unit: o.unit, abilityId: o.abilityId } : null;
  }
  const targets = (o.targets ?? []).map((id) => state.units[id]!).filter(Boolean);
  if (targets.length === 0) return null;
  const health = (u: UnitState) => profileOf(scenario, u).health;
  switch (o.abilityId) {
    case BRING_ME_THEIR_SKULL_ID: {
      // A hero in combat, the one worth the most points.
      const engaged = targets.filter((u) => inCombat(scenario, state, u));
      const points = (u: UnitState) => profileOf(scenario, u).points ?? 0;
      const best = [...engaged].sort((a, b) => points(b) - points(a))[0];
      return best ? { t: 'ability', unit: o.unit, abilityId: o.abilityId, target: best.id } : null;
    }
    case HORRIFIC_PREDATORS_ID: {
      // The enemy unit worth the most points.
      const points = (u: UnitState) => profileOf(scenario, u).points ?? 0;
      const best = [...targets].sort((a, b) => points(b) - points(a))[0]!;
      return { t: 'ability', unit: o.unit, abilityId: o.abilityId, target: best.id };
    }
    case BONE_CRUSHING_STRIKES_ID: {
      // The enemy unit with the highest Control: the best chance of Strike-last.
      const control = (u: UnitState) => controlOf(scenario, state, u);
      const best = [...targets].sort((a, b) => control(b) - control(a))[0]!;
      return { t: 'ability', unit: o.unit, abilityId: o.abilityId, target: best.id };
    }
    case BLOOD_SACRIFICE_ID: {
      const priest = state.units[o.unit]!;
      const target = npcSacrificeTarget(scenario, state, priest, o.targets ?? []);
      return target ? { t: 'ability', unit: o.unit, abilityId: o.abilityId, target } : null;
    }
    case HERALD_OF_TRAMPLING_DEATH_ID: {
      const target = npcTrampling(state, state.units[o.unit]!, o.targets ?? []);
      return target ? { t: 'ability', unit: o.unit, abilityId: o.abilityId, target } : null;
    }
    case VENGEANCE_OF_KHORNE_ID:
    case ROAR_OF_TOTAL_RAGE_ID: {
      // An army unit (not a manifestation) first, the one with the fewest wounds left.
      const army = targets.filter((u) => isArmyUnit(scenario, u)).map((u) => u.id);
      const target = npcWeakest(scenario, state, army.length > 0 ? army : (o.targets ?? []));
      return target ? { t: 'ability', unit: o.unit, abilityId: o.abilityId, target } : null;
    }
    case HEROES_BANE_ID:
    case HATREDS_EDGE_ID: {
      const target = npcMostPoints(scenario, state, o.targets ?? []);
      return target ? { t: 'ability', unit: o.unit, abilityId: o.abilityId, target } : null;
    }
    case ENSNARING_LASH_ID: {
      // The enemy Monster worth the most points.
      const points = (u: UnitState) => profileOf(scenario, u).points ?? 0;
      const best = [...targets].sort((a, b) => points(b) - points(a))[0]!;
      return { t: 'ability', unit: o.unit, abilityId: o.abilityId, target: best.id };
    }
    case COMMANDER_OF_TYRANTS_ID: {
      const target = npcCommander(state, scenario, o.targets ?? []);
      return target ? { t: 'ability', unit: o.unit, abilityId: o.abilityId, target } : null;
    }
    case SCORPION_TAILS_ID: {
      // A single-model unit first (its wound rolls suffer), then the toughest.
      const best = [...targets].sort(
        (a, b) => a.models.length - b.models.length || health(b) - health(a),
      )[0]!;
      return { t: 'ability', unit: o.unit, abilityId: o.abilityId, target: best.id };
    }
    default:
      if (SLAUGHTEROUS_IDS.includes(o.abilityId ?? '')) {
        const target = npcWeakest(scenario, state, o.targets ?? []);
        return target ? { t: 'ability', unit: o.unit, abilityId: o.abilityId!, target } : null;
      }
      return null;
  }
}

/** The gap from `unit` to the nearest enemy army unit on the battlefield. */
function npcEnemyGap(scenario: Scenario, state: GameState, unit: UnitState): number {
  let best = Infinity;
  for (const e of unitsOf(state, opponent(unit.owner))) {
    if (!isArmyUnit(scenario, e)) continue;
    best = Math.min(best, unitDistance(scenario, unit, e));
  }
  return best;
}

/** `unit` as it would stand after `placement`. */
function movedTo(unit: UnitState, placement: Placement): UnitState {
  return {
    ...unit,
    models: unit.models.map((m, i) => {
      const p = placement.models.find((x) => x.i === i);
      return p ? { ...m, x: p.x, y: p.y, rot: p.rot } : m;
    }),
  };
}

/**
 * Frenzied Taskmaster's move: the longest legal move toward the nearest enemy unit (turning up to
 * 90 degrees) that ends out of the bearer's combat range; the NPC passes when there is none.
 */
function npcPlace(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  unitId: string,
): Action | null {
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'place' || top.unit !== unitId) return null;
  const { scenario } = engine;
  const khorne = npcKhornePlace(engine, state, state.units[unitId]!, top);
  if (khorne) return khorne;
  // The altar Priest's Normal Move or run: to the Skull Altar, or staying by it (BK8).
  const altarPick = npcAltarPriest(scenario, state, player);
  const pack = readState(state, player);
  if (
    altarPick?.priest.id === unitId &&
    (top.reason === 'normal' || top.reason === 'run') &&
    !top.relocate &&
    !top.endInCombat &&
    !top.noFurtherFrom &&
    pack.ceaseless !== unitId &&
    pack.frenzied?.unit !== unitId
  ) {
    const spot = npcAltarSpot(engine, state, altarPick.priest, altarPick.altar, top.allowance);
    const d = engine.decision(state);
    if (spot && (spot.t !== 'pass' || (d?.kind === 'place' && d.canPass))) return spot;
  }
  if (readState(state, player).ceaseless === unitId) {
    return npcToward(engine, state, state.units[unitId]!, top.allowance);
  }
  const pending = readState(state, player).frenzied;
  if (!pending || pending.unit !== unitId) return null;
  const unit = state.units[unitId]!;
  const bearer = state.units[pending.bearer];
  if (!bearer) return null;
  const c = unitCentre(unit);
  let toward = Math.atan2(c.y - unitCentre(bearer).y, c.x - unitCentre(bearer).x);
  let nearest: UnitState | undefined;
  for (const e of unitsOf(state, opponent(player))) {
    if (!isArmyUnit(scenario, e)) continue;
    if (!nearest || unitDistance(scenario, unit, e) < unitDistance(scenario, unit, nearest)) {
      nearest = e;
    }
  }
  if (nearest) {
    const e = unitCentre(nearest);
    toward = Math.atan2(e.y - c.y, e.x - c.x);
  }
  for (let dist = top.allowance; dist >= 0.5; dist -= 0.5) {
    for (const turn of [0, 20, -20, 45, -45, 70, -70, 90, -90]) {
      const a = toward + (turn * Math.PI) / 180;
      const p = shiftPlacement(currentPlacement(unit), Math.cos(a) * dist, Math.sin(a) * dist);
      if (unitsWithin(scenario, bearer, movedTo(unit, p), COMBAT_RANGE)) continue;
      if (engine.checkPlacement(state, p).length === 0) return { t: 'place', placement: p };
    }
  }
  return { t: 'pass' };
}

/**
 * Ceaseless Violence's move: the longest legal move (in 0.5" steps, turning up to 90 degrees)
 * toward the nearest enemy unit in combat with it; the NPC passes when there is none.
 */
function npcToward(engine: Engine, state: GameState, unit: UnitState, allowance: number): Action {
  const { scenario } = engine;
  const c = unitCentre(unit);
  const foes = enemiesInCombat(scenario, state, unit);
  const nearest = [...(foes.length > 0 ? foes : unitsOf(state, opponent(unit.owner)))]
    .filter((e) => isArmyUnit(scenario, e))
    .sort((a, b) => unitDistance(scenario, unit, a) - unitDistance(scenario, unit, b))[0];
  if (!nearest) return { t: 'pass' };
  const e = unitCentre(nearest);
  const toward = Math.atan2(e.y - c.y, e.x - c.x);
  for (let dist = allowance; dist >= 0.5; dist -= 0.5) {
    for (const turn of [0, 20, -20, 45, -45, 70, -70, 90, -90]) {
      const a = toward + (turn * Math.PI) / 180;
      const p = shiftPlacement(currentPlacement(unit), Math.cos(a) * dist, Math.sin(a) * dist);
      if (engine.checkPlacement(state, p).length === 0) return { t: 'place', placement: p };
    }
  }
  return { t: 'pass' };
}

/** The NPC's set-ups for the named characters' abilities, or null for the usual ones. */
function npcKhornePlace(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  top: Extract<Frame, { t: 'place' }>,
): Action | null {
  const { scenario } = engine;
  const target = top.relocate?.target ? state.units[top.relocate.target] : undefined;
  if (top.relocate?.kind === 'duel' && target) {
    // Drawn by Blood: the nearest spot in combat with the target.
    return npcRing(engine, state, unit, target, 0.5, COMBAT_RANGE + 1.5) ?? { t: 'pass' };
  }
  const quarry = top.nearerGap ? state.units[top.nearerGap.unit] : undefined;
  if (top.relocate?.kind === 'shadowLeap' && quarry) {
    // Stalk the Prey: just out of the quarry's reach, ready to charge it.
    return npcRing(engine, state, unit, quarry, top.nearerGap!.gap + 0.5, top.nearerGap!.gap + 8);
  }
  if (top.reason === 'normal' && top.endInCombat && hasAbilityId(scenario, unit, BESTIAL_LEAP_ID)) {
    return npcToward(engine, state, unit, top.allowance);
  }
  const caster = top.noFurtherFrom ? state.units[top.noFurtherFrom.unit] : undefined;
  if (top.reason === 'normal' && caster && hasAbilityId(scenario, unit, LOATHE_THE_ARCANE_ID)) {
    return npcTowardPoint(engine, state, unit, unitCentre(caster), top.allowance);
  }
  return null;
}

/** The first legal spot ringed round `around`, from `from` to `to` inches from its centre. */
function npcRing(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  around: UnitState,
  from: number,
  to: number,
): Action | null {
  const c = unitCentre(around);
  const here = unitCentre(unit);
  const start = Math.atan2(here.y - c.y, here.x - c.x);
  for (let r = from; r <= to + DIST_EPS; r += 0.5) {
    for (let k = 0; k < 16; k++) {
      const a = start + (k * Math.PI) / 8;
      const centre = { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
      const p = formPlacement(engine.scenario, unit, centre, facingTowards(centre, c));
      if (engine.checkPlacement(state, p).length === 0) return { t: 'place', placement: p };
    }
  }
  return null;
}

/** The longest legal move toward `point` (turning up to 45 degrees), else a pass. */
function npcTowardPoint(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  point: { x: number; y: number },
  allowance: number,
): Action {
  const c = unitCentre(unit);
  const toward = Math.atan2(point.y - c.y, point.x - c.x);
  for (let dist = allowance; dist >= 0.5; dist -= 0.5) {
    for (const turn of [0, 20, -20, 45, -45]) {
      const a = toward + (turn * Math.PI) / 180;
      const p = shiftPlacement(currentPlacement(unit), Math.cos(a) * dist, Math.sin(a) * dist);
      if (engine.checkPlacement(state, p).length === 0) return { t: 'place', placement: p };
    }
  }
  return { t: 'pass' };
}

registerNpcHook(BLADES_OF_KHORNE_NPC);

/** The Blood-drenched effect on `unit`, if it is drenched. */
export const drenchedEffect = (state: GameState, unit: UnitState) =>
  effectsOnUnit(state, unit.id).find((e) => e.id === BLOOD_DRENCHED_ID);
