/**
 * Cities of Sigmar battle traits, formations and enhancements (task CS4), from
 * data/factions/cities-of-sigmar.json:
 *
 * - Form Up (ba11-eaf6-71e9-213), Start of Battle Round: a friendly CITIES OF SIGMAR unit and 2
 *   other visible friendly CITIES OF SIGMAR units wholly within 12" of it, none already under
 *   orders and each a different unit type (warscroll name), are under orders for the rest of the
 *   battle round. The ability has no once-per limit, so it is offered again while a legal trio
 *   remains (I221). Being under orders is an effect (`UNDER_ORDERS_ID`) the UI shows as a chip.
 * - Take Aim (11c5-c994-64df-350a), Once Per Turn (Army), Your Shooting Phase: a unit under
 *   orders picks 1 ranged weapon; +1 to hit with it for the rest of the turn.
 * - Hurl Them Back! (61f3-1539-8aa3-9e05), Once Per Turn (Army), Any Combat Phase: a unit under
 *   orders in combat with an enemy unit that charged this turn adds 1 to its melee Rend for the
 *   rest of the turn. Offered at the start of the combat phase (I222).
 * - To the Last (b49a-35fc-1cf5-7848, Stalwart Guardians): 3 more rally rolls for units under
 *   orders.
 * - Masters of the Arcane (df89-8c5c-57fa-fd29, Collegiate Exemplars): +1 to banishment rolls
 *   for Wizards under orders; arcane manipulation comes with the warscrolls that use it.
 * - Stentorian General (4959-5ede-1b79-3ce1): -1 to ward rolls for enemy units in combat with a
 *   visible friendly unit under orders wholly within 12" of the bearer.
 * - Grizzled Drillmaster (64bf-6ab8-2a48-192): other visible friendly units under orders wholly
 *   within 12" of the bearer have Ward (6+).
 * - Cosmopolitan Leader (f5f0-74f8-04db-e9f0), Your Hero Phase: up to 3 visible friendly
 *   non-War Machine SIGMARITE units wholly within 12"; 1 rage die each (the opponent's fury rises
 *   by 1 if it is lower), +1 to wound for their combat attacks until the start of your next turn.
 *
 * The faction is a core `EngineExtension` (pack id `cities-of-sigmar`). Readings are I221 to
 * I224 in docs/RULES-DECISIONS.md.
 */
import {
  addEffect,
  effectsOnUnit,
  hasEffectiveKeyword,
  abilitiesOf,
  getAbility,
  unitGrants,
  healingPrevented,
  legalTargetsForSpec,
  registerAbility,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { illegal, rollD3, rollD6 } from '../../engine/ctx.js';
import {
  allocateDamage,
  destroyUnit,
  healUnit,
  inflictMortalDamage,
  modelRoom,
  returnPosition,
} from '../../engine/damage.js';
import { BATTLE_DAMAGED_FROM, battleDamaged } from '../../engine/abilities/sylvaneth.js';
import {
  knownSpellAndSummonIds,
  manifestationUnitId,
  priestLevelOf,
  setUpManifestation,
} from '../../engine/abilities/magic.js';
import type { AttackSituation } from '../core/modifiers.js';
import {
  circlePolygon,
  footprintClosestPoints,
  footprintDistanceToPolygon,
  footprintGap,
  footprintInsidePolygon,
  footprintOuterRadius,
  polygonDistance,
} from '../../geom/index.js';
import { pileInDistance, cornerRegions } from '../../engine/movement.js';
import { mayShoot, weaponTargets } from '../../engine/combat.js';
import {
  pushPackChoice,
  registerExtension,
  registerNpcHook,
  type EngineExtension,
  type NpcHook,
} from '../../engine/extensions.js';
import {
  enemiesInCombat,
  hasKeyword,
  inCombat,
  isDamaged,
  isFactionTerrainUnit,
  modelFootprint,
  opponent,
  profileOf,
  unitsOf,
  unitsWithin,
  COMBAT_RANGE,
  unitDistance,
  unitWhollyWithin,
  aliveIndices,
  unitFootprints,
  combatTargets,
  enemiesOrTerrainWithin,
} from '../../engine/query.js';
import { rampageSwallowed } from '../../engine/rampage.js';
import { registerReserveDeploy, undeployed } from '../../engine/reserve.js';
import { EMERGE_GAP } from '../../engine/relocate.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { contestedObjective } from '../core/objectives.js';
import { canCharge } from '../../engine/eligibility.js';
import { declareCharge, startAttacks } from '../../engine/placing.js';
import { rollAndPushCharge } from '../../engine/commands.js';
import { moveOf } from './seraphon.js';
import {
  unitContestsTerrain,
  unitWhollyWithinRangeOfFriendlyTerritory,
} from '../core/tactics/shared.js';
import type {
  Action,
  Allocation,
  Decision,
  Engine,
  GameEvent,
  GameState,
  PackChoiceFrame,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import type { Weapon } from '../../data/profile.js';
import { clampFury } from '../core/fury.js';

export const COS_PACK_ID = 'cities-of-sigmar';
export const COS_FACTION = 'cities-of-sigmar';
export const FORM_UP_ID = 'ba11-eaf6-71e9-213';
export const UNDER_ORDERS_ID = 'cos-under-orders';
export const TAKE_AIM_ID = '11c5-c994-64df-350a';
export const HURL_THEM_BACK_ID = '61f3-1539-8aa3-9e05';
export const TO_THE_LAST_ID = 'b49a-35fc-1cf5-7848';
export const MASTERS_OF_THE_ARCANE_ID = 'df89-8c5c-57fa-fd29';
export const STENTORIAN_GENERAL_ID = '4959-5ede-1b79-3ce1';
export const GRIZZLED_DRILLMASTER_ID = '64bf-6ab8-2a48-192';
export const COSMOPOLITAN_LEADER_ID = 'f5f0-74f8-04db-e9f0';

const COS = 'CITIES OF SIGMAR';
const RANGE = 12;
const LEAD = 'formUpLead';
const PARTNERS = 'formUpPartners';

export const ATTENDANT_RELIC_ENVOY_ID = '2112-548a-2352-e516';

/** Under orders by its own orders (Form Up and the like), not through a Relic Envoy. */
const ordered = (state: GameState, unit: UnitState): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === UNDER_ORDERS_ID);

/**
 * Whether `unit` is under orders: by its own orders, or by a Relic Envoy token next to it while
 * the Marshal it belongs to is on the battlefield and under orders itself (I232).
 */
export const underOrders = (state: GameState, unit: UnitState): boolean =>
  ordered(state, unit) ||
  effectsOnUnit(state, unit.id).some((e) => {
    if (e.id !== ATTENDANT_RELIC_ENVOY_ID) return false;
    const marshal = state.units[e.sourceUnit];
    if (!marshal || marshal.status !== 'battlefield' || !ordered(state, marshal)) return false;
    const x = Number(e.data?.x);
    const y = Number(e.data?.y);
    const r = Number(e.data?.r ?? 0);
    return unit.models.some((m) => m.alive && Math.hypot(m.x - x, m.y - y) <= r + 1 + 1e-6);
  });

const inFormation = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].formation.abilities.some((a) => a.id === id);

const carries = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

const typeOf = (scenario: Scenario, unit: UnitState): string => profileOf(scenario, unit).name;

const armyUsed = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(id);

function markArmyUsed(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
}

/**
 * Wholly within 12" of `source` and on the battlefield. Visibility is checked by the abilities a
 * unit uses, but not by the heroic trait auras (I223): an aura is part of every unit's grants,
 * and visibility itself reads grants.
 */
const within = (scenario: Scenario, source: UnitState, t: UnitState): boolean =>
  t.id !== source.id && t.status === 'battlefield' && unitWhollyWithin(scenario, source, t, RANGE);

/** Visible, wholly within 12" of `source`, and on the battlefield. */
const near = (scenario: Scenario, state: GameState, source: UnitState, t: UnitState): boolean =>
  t.id !== source.id &&
  t.status === 'battlefield' &&
  unitWhollyWithin(scenario, source, t, RANGE) &&
  isUnitVisible(scenario, state, source, t);

// ─── Form Up ──────────────────────────────────────────────────────────────────────

/** The CITIES OF SIGMAR units of `player` that may take part in Form Up. */
function freeUnits(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return unitsOf(state, player).filter(
    (u) =>
      u.status === 'battlefield' &&
      !u.isManifestation &&
      hasKeyword(scenario, u, COS) &&
      !carries(scenario, u, LURKING_SPYMASTER_ID) &&
      !underOrders(state, u),
  );
}

/** The units `lead` may pick as Form Up targets: free, near and of another unit type. */
export function formUpPartners(scenario: Scenario, state: GameState, lead: UnitState): UnitState[] {
  const type = typeOf(scenario, lead);
  return freeUnits(scenario, state, lead.owner).filter(
    (u) => typeOf(scenario, u) !== type && near(scenario, state, lead, u),
  );
}

/** Two partners of different unit types, in unit order, or none. */
function partnerPair(scenario: Scenario, partners: UnitState[]): UnitState[] {
  const first = partners[0];
  if (!first) return [];
  const second = partners.find((u) => typeOf(scenario, u) !== typeOf(scenario, first));
  return second ? [first, second] : [];
}

/** The units that can use Form Up now: they have 2 partners of different types. */
export function formUpLeads(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return freeUnits(scenario, state, player).filter(
    (u) => partnerPair(scenario, formUpPartners(scenario, state, u)).length === 2,
  );
}

function askFormUp(ctx: Ctx, player: PlayerId): void {
  const leads = formUpLeads(ctx.scenario, ctx.s, player);
  if (leads.length === 0) return;
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: LEAD,
    title: 'Form Up',
    prompt:
      'Pick a unit to use Form Up: it and 2 other units of different types wholly within 12" are under orders this battle round.',
    options: leads.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [leads[0]!.id],
  });
}

function askPartners(ctx: Ctx, player: PlayerId, leadId: string): void {
  const lead = formUpLeads(ctx.scenario, ctx.s, player).find((u) => u.id === leadId);
  if (!lead) {
    // The question was asked before other start-of-round abilities were answered, and one of them
    // killed or moved a unit it counted on: ask again with the units that can use it now.
    askFormUp(ctx, player);
    return;
  }
  const partners = formUpPartners(ctx.scenario, ctx.s, lead);
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: PARTNERS,
    title: 'Form Up',
    prompt: `Pick 2 units of different types for ${lead.name} to give orders to.`,
    options: partners.map((u) => ({ id: u.id, label: u.name })),
    min: 2,
    max: 2,
    units: true,
    defaults: partnerPair(ctx.scenario, partners).map((u) => u.id),
    data: { lead: leadId },
  });
}

function giveOrders(ctx: Ctx, player: PlayerId, leadId: string, ids: string[]): void {
  const lead = ctx.s.units[leadId];
  if (!lead) illegal('That unit cannot use Form Up now.');
  const partners = formUpPartners(ctx.scenario, ctx.s, lead);
  const picked = ids.map((id) => partners.find((u) => u.id === id));
  if (picked.length !== 2 || picked.some((u) => !u)) {
    illegal('Pick 2 visible units wholly within 12" that are not under orders.');
  }
  if (typeOf(ctx.scenario, picked[0]!) === typeOf(ctx.scenario, picked[1]!)) {
    illegal('Each unit must be a different unit type.');
  }
  for (const u of [lead, ...picked.map((p) => p!)]) {
    addEffect(ctx.s, {
      id: UNDER_ORDERS_ID,
      name: 'Under orders',
      sourceUnit: lead.id,
      targetUnit: u.id,
      owner: player,
      expires: 'battle',
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Form Up: ${lead.name}, ${picked[0]!.name} and ${picked[1]!.name} are under orders this battle round.`,
  });
  askFormUp(ctx, player);
}

registerAbility({
  id: UNDER_ORDERS_ID,
  name: 'Under orders',
  kind: 'passive',
});

/**
 * Form Up's army-wide grants for units under orders: To the Last (Stalwart Guardians) and
 * Masters of the Arcane (Collegiate Exemplars). Every Cities of Sigmar army has the trait.
 */
registerAbility({
  id: FORM_UP_ID,
  name: 'Form Up',
  kind: 'activated',
  bsdata: true,
  battleTraitGrants: (unit, scenario, state) => {
    if (!underOrders(state, unit)) return {};
    return {
      ...(inFormation(scenario, unit.owner, TO_THE_LAST_ID) ? { extraRallyRolls: 3 } : {}),
      ...(inFormation(scenario, unit.owner, MASTERS_OF_THE_ARCANE_ID) &&
      hasKeyword(scenario, unit, 'WIZARD')
        ? { banishBonus: 1 }
        : {}),
    };
  },
});
registerAbility({ id: TO_THE_LAST_ID, name: 'To the Last', kind: 'passive', bsdata: true });
registerAbility({
  id: MASTERS_OF_THE_ARCANE_ID,
  name: 'Masters of the Arcane',
  kind: 'passive',
  bsdata: true,
});

// ─── Take Aim ─────────────────────────────────────────────────────────────────────

function takeAimOption(state: GameState, unit: UnitState, decision: Decision, scenario: Scenario) {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'shooting' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    !underOrders(state, unit) ||
    armyUsed(state, unit.owner, TAKE_AIM_ID)
  ) {
    return [];
  }
  return profileOf(scenario, unit)
    .weapons.filter((w) => w.kind === 'ranged')
    .map((w): UnitOption => ({
      t: 'ability',
      abilityId: TAKE_AIM_ID,
      name: `Take Aim: ${w.name}`,
      kind: 'activated',
      choice: w.name,
      targets: [],
    }));
}

function useTakeAim(ctx: Ctx, unitId: string, weapon: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const options = unit ? takeAimOption(ctx.s, unit, decision, ctx.scenario) : [];
  if (!unit || !options.some((o) => o.t === 'ability' && o.choice === weapon)) {
    illegal('Take Aim cannot be used now.');
  }
  markArmyUsed(ctx.s, unit.owner, TAKE_AIM_ID);
  addEffect(ctx.s, {
    id: TAKE_AIM_ID,
    name: `Take Aim (${weapon})`,
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
    data: { weapon: weapon! },
  });
  ctx.events.push({
    t: 'note',
    text: `Take Aim: +1 to hit for ${unit.name}'s ${weapon} this turn.`,
  });
}

registerAbility({
  id: TAKE_AIM_ID,
  name: 'Take Aim',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.mode === 'shoot' &&
    sit.attacker.id === eff.targetUnit &&
    sit.weapon.kind === 'ranged' &&
    sit.weapon.name === eff.data?.weapon
      ? [{ stat: 'hit', value: 1, source: 'Take Aim' }]
      : [],
});

// ─── Hurl Them Back! ──────────────────────────────────────────────────────────────

function hurlOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield' || !underOrders(state, unit)) {
    return [];
  }
  // Faction terrain can be under orders (it is a Cities of Sigmar unit) but has no melee weapons.
  if (profileOf(scenario, unit).isFactionTerrain) return [];
  if (armyUsed(state, unit.owner, HURL_THEM_BACK_ID)) return [];
  if (!enemiesInCombat(scenario, state, unit).some((e) => e.charged)) return [];
  return [
    {
      ability: 'pack',
      abilityId: HURL_THEM_BACK_ID,
      name: 'Hurl Them Back! (+1 Rend)',
      unit: unit.id,
      cost: 0,
      targets: [],
    },
  ];
}

function useHurl(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  if (!unit || hurlOption(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Hurl Them Back! cannot be used now.');
  }
  markArmyUsed(ctx.s, unit.owner, HURL_THEM_BACK_ID);
  addEffect(ctx.s, {
    id: HURL_THEM_BACK_ID,
    name: 'Hurl Them Back!',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Hurl Them Back!: +1 Rend for ${unit.name}'s melee weapons this turn.`,
  });
}

registerAbility({
  id: HURL_THEM_BACK_ID,
  name: 'Hurl Them Back!',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee'
      ? { ...weapon, rend: weapon.rend + 1 }
      : weapon,
});

// ─── Heroic traits ────────────────────────────────────────────────────────────────

registerAbility({
  id: STENTORIAN_GENERAL_ID,
  name: 'Stentorian General',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario, state) =>
    unit.owner !== source.owner &&
    unit.status === 'battlefield' &&
    enemiesInCombat(scenario, state, unit).some(
      (f) =>
        f.owner === source.owner &&
        underOrders(state, f) &&
        (f.id === source.id || within(scenario, source, f)),
    )
      ? { wardRollModifier: -1 }
      : {},
});

registerAbility({
  id: GRIZZLED_DRILLMASTER_ID,
  name: 'Grizzled Drillmaster',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario, state) =>
    unit.owner === source.owner && underOrders(state, unit) && within(scenario, source, unit)
      ? { ward: 6 }
      : {},
});

/** Cosmopolitan Leader's targets: visible friendly non-War Machine SIGMARITE units wholly within 12". */
export function cosmopolitanTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      !u.isManifestation &&
      hasEffectiveKeyword(scenario, state, u, 'SIGMARITE') &&
      !hasEffectiveKeyword(scenario, state, u, 'WAR MACHINE') &&
      near(scenario, state, unit, u),
  );
}

function cosmopolitanOption(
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
    !carries(scenario, unit, COSMOPOLITAN_LEADER_ID) ||
    (unit.abilitiesUsed ?? []).includes(COSMOPOLITAN_LEADER_ID)
  ) {
    return [];
  }
  const rage = state.players[unit.owner].rageDice ?? 0;
  const targets = cosmopolitanTargets(scenario, state, unit).map((u) => u.id);
  if (rage < 1 || targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: COSMOPOLITAN_LEADER_ID,
      name: 'Cosmopolitan Leader (1 rage die each)',
      kind: 'activated',
      targets,
      maxTargets: Math.min(3, rage),
    },
  ];
}

function useCosmopolitan(ctx: Ctx, unitId: string, ids: string[]): void {
  const unit = ctx.s.units[unitId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = unit ? cosmopolitanOption(ctx.scenario, ctx.s, unit, decision)[0] : undefined;
  if (!unit || option?.t !== 'ability') illegal('Cosmopolitan Leader cannot be used now.');
  const picked = [...new Set(ids)];
  if (
    picked.length === 0 ||
    picked.length > (option.maxTargets ?? 1) ||
    picked.some((id) => !option.targets.includes(id))
  ) {
    illegal(
      `Pick up to ${option.maxTargets} visible friendly non-War Machine Sigmarite units wholly within 12".`,
    );
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), COSMOPOLITAN_LEADER_ID];
  const me = ctx.s.players[unit.owner];
  const them = ctx.s.players[opponent(unit.owner)];
  me.rageDice = Math.max(0, (me.rageDice ?? 0) - picked.length);
  if ((them.furyLevel ?? 0) < (me.furyLevel ?? 0)) {
    them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
    ctx.events.push({
      t: 'note',
      text: `Cosmopolitan Leader raises the opponent's fury level to ${them.furyLevel}.`,
    });
  }
  for (const id of picked) {
    addEffect(ctx.s, {
      id: COSMOPOLITAN_LEADER_ID,
      name: 'Cosmopolitan Leader',
      sourceUnit: unit.id,
      targetUnit: id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Cosmopolitan Leader: +1 to wound for the combat attacks of ${picked.map((id) => ctx.s.units[id]!.name).join(', ')} until your next turn.`,
  });
}

registerAbility({
  id: COSMOPOLITAN_LEADER_ID,
  name: 'Cosmopolitan Leader',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'wound', value: 1, source: 'Cosmopolitan Leader' }]
      : [],
});

// ─── The extension ────────────────────────────────────────────────────────────────

export const CITIES_OF_SIGMAR_EXTENSION: EngineExtension = {
  packId: COS_PACK_ID,
  factions: [COS_FACTION],
  initArmy() {
    return {};
  },
  startOfRound(ctx, player) {
    // Orders last for the battle round: the old ones end before Form Up is used again.
    ctx.s.effects = (ctx.s.effects ?? []).filter(
      (e) => !((e.id === UNDER_ORDERS_ID || e.id === HAVE_NO_MERCY_ID) && e.owner === player),
    );
    // Pushed last, so asked first.
    askFormUp(ctx, player);
    askHaveNoMercy(ctx, player);
    askMark(ctx, player);
  },
  startOfPhase(ctx, player) {
    askCombatTactician(ctx, player);
    askEmerge(ctx, player);
    askPreparedArrival(ctx, player);
    askSallyForth(ctx, player);
    askRealmsphere(ctx, player);
  },
  startOfGame(ctx, player) {
    // The last question pushed is asked first: the Last Blade, then Protective Focus.
    askGrudge(ctx, player);
    askHunted(ctx, player);
    askProtectiveFocus(ctx, player);
    askLastBlade(ctx, player);
  },
  afterAction(ctx, player) {
    noteBombarded(ctx, player);
    grapeshot(ctx, player);
    cracklingWithFaith(ctx, player);
    greatWheelTurns(ctx, player);
    unquenchableFaith(ctx, player);
    followOnFights(ctx, player);
    intoThemFights(ctx, player);
    runDownDamage(ctx, player);
    noteForSigmar(ctx, player);
    noteHaul(ctx, player);
    sanctifiedGround(ctx, player);
  },
  afterActionChoices(ctx, player) {
    askSwiftShots(ctx, player);
    askFluidCombat(ctx, player);
    askForSigmar(ctx, player);
    askHaul(ctx, player);
  },
  turnEndChoices(ctx, player) {
    emergencyBellows(ctx, player);
    cs10aTurnEnd(ctx, player);
    sowHavoc(ctx, player);
    cindersAndAshes(ctx, player);
    flamewoodStakes(ctx, player);
    askFieldSurgery(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...arcoOption(scenario, state, unit, decision),
      ...takeAimOption(state, unit, decision, scenario),
      ...cosmopolitanOption(scenario, state, unit, decision),
      ...cs4cUnitOptions(scenario, state, unit, decision),
      ...cs5UnitOptions(scenario, state, unit, decision),
      ...cs5bUnitOptions(scenario, state, unit, decision),
      ...cs8aUnitOptions(scenario, state, unit, decision),
      ...cs8bUnitOptions(scenario, state, unit, decision),
      ...cs8cUnitOptions(scenario, state, unit, decision),
    ];
  },
  startOfCombatOptions(scenario, state, player) {
    return unitsOf(state, player).flatMap((u) => [
      ...hurlOption(scenario, state, u),
      ...intoThemOption(scenario, state, u),
      ...seenWorseOption(scenario, state, u),
      ...grappleOption(scenario, state, u),
      ...cs8aCombatOptions(scenario, state, u),
      ...cs10aCombatOptions(scenario, state, u),
    ]);
  },
  useAbility(ctx, action) {
    if (cs4cUseAbility(ctx, action)) return true;
    if (cs5UseAbility(ctx, action)) return true;
    if (cs5bUseAbility(ctx, action)) return true;
    if (cs8aUseAbility(ctx, action)) return true;
    if (cs8aUseCombat(ctx, action)) return true;
    if (cs8bUseAbility(ctx, action)) return true;
    if (cs8cUseAbility(ctx, action)) return true;
    if (cs10aUseCombat(ctx, action)) return true;
    if (action.abilityId === TAKE_AIM_ID) {
      useTakeAim(ctx, action.unit, action.choice);
      return true;
    }
    if (action.abilityId === SEEN_WORSE_ID) {
      useSeenWorse(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === GRAPPLE_NET_ID) {
      useGrapple(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === ARCO_COMBUSTOR_ID) {
      useArco(ctx, action.unit);
      return true;
    }
    if (action.abilityId === HURL_THEM_BACK_ID) {
      useHurl(ctx, action.unit);
      return true;
    }
    if (action.abilityId === INTO_THEM_ID) {
      useIntoThem(ctx, action.unit);
      return true;
    }
    if (action.abilityId === COSMOPOLITAN_LEADER_ID) {
      useCosmopolitan(ctx, action.unit, action.targets ?? (action.target ? [action.target] : []));
      return true;
    }
    return false;
  },
  onChoice(ctx, frame, ids) {
    if (frame.key === REALMSPHERE_KEY) {
      answerRealmsphere(ctx, frame, ids);
      return;
    }
    if (frame.key === REALMSPHERE_ASK_KEY) {
      answerRealmsphereAsk(ctx, frame, ids);
      return;
    }
    if (frame.key === HAUL_KEY) {
      answerHaul(ctx, frame, ids);
      return;
    }
    if (frame.key === SALLY_KEY) {
      answerSallyForth(ctx, ids);
      return;
    }
    if (frame.key === FOR_SIGMAR_KEY) {
      answerForSigmar(ctx, frame, ids);
      return;
    }
    if (frame.key === FLUID_KEY) {
      answerFluidCombat(ctx, frame, ids);
      return;
    }
    if (frame.key === SOW_KEY) {
      answerSowRetreat(ctx, frame, ids);
      return;
    }
    if (frame.key === SWIFT_KEY) {
      answerSwiftShots(ctx, frame, ids);
      return;
    }
    if (frame.key === ARRIVAL_KEY) {
      answerPreparedArrival(ctx, frame, ids);
      return;
    }
    if (frame.key === EMERGE_KEY) {
      answerEmerge(ctx, frame, ids);
      return;
    }
    if (frame.key === TACTICIAN_KEY) {
      answerCombatTactician(ctx, frame, ids);
      return;
    }
    if (frame.key === VESSEL_KEY) {
      answerVessel(ctx, frame, ids);
      return;
    }
    if (frame.key === MARK_KEY) {
      answerTarget(ctx, frame.player, RELENTLESS_HUNTERS_ID, 'The mark', frame, ids);
      return;
    }
    if (frame.key === HUNTED_KEY) {
      answerTarget(ctx, frame.player, HUNT_WITH_CONVICTION_ID, 'Hunted by the Order', frame, ids);
      return;
    }
    if (frame.key === GRUDGE_KEY) {
      answerGrudge(ctx, frame.player, String(frame.data?.unit ?? ''), ids);
      return;
    }
    if (frame.key === LEAD) {
      if (ids[0]) askPartners(ctx, frame.player, ids[0]);
      return;
    }
    if (frame.key === PARTNERS) {
      giveOrders(ctx, frame.player, String(frame.data?.lead ?? ''), ids);
      return;
    }
    if (frame.key === 'haveNoMercy' && ids[0]) {
      addEffect(ctx.s, {
        id: HAVE_NO_MERCY_ID,
        name: 'Have No Mercy',
        sourceUnit: ids[0],
        targetUnit: ids[0],
        owner: frame.player,
        expires: 'battle',
      });
      ctx.events.push({
        t: 'note',
        text: `Have No Mercy: ${ctx.s.units[ids[0]]?.name ?? ids[0]} is marked until the next battle round.`,
      });
      return;
    }
    if (frame.key === 'protectiveFocus') {
      if (ids[0]) answerProtectiveFocus(ctx, frame.player, String(frame.data?.unit ?? ''), ids[0]);
      return;
    }
    if (frame.key === HEAT_KEY) {
      answerHeat(ctx, String(frame.data?.unit ?? ''), String(frame.data?.ability ?? ''), ids);
      return;
    }
    if (frame.key === 'fieldSurgery') {
      if (ids[0]) answerFieldSurgery(ctx, frame.player, String(frame.data?.unit ?? ''), ids[0]);
      return;
    }
    if (frame.key === 'lastBlade' && ids[0]) {
      const unit = String(frame.data?.unit ?? '');
      addEffect(ctx.s, {
        id: LAST_BLADE_ID,
        name: `The Last Blade of Embergard (${ids[0]})`,
        sourceUnit: unit,
        targetUnit: unit,
        owner: frame.player,
        expires: 'battle',
        data: { weapon: ids[0] },
      });
    }
  },
};

registerExtension(CITIES_OF_SIGMAR_EXTENSION);

// ─── CS4b: more formations and enhancements ───────────────────────────────────────

export const BONES_OF_SAINT_IGNIFUS_ID = 'ff-fea1-9cae-7fdf';
export const LIVING_CITY_CROSS_ID = '15a0-434e-936f-4a6c';
export const TWIN_TAILED_COMET_ID = 'a8dc-1c3e-5c04-e9bf';
export const HAVE_NO_MERCY_ID = 'c28c-0093-550a-d7d0';
export const SEEN_WORSE_ID = 'f1d5-c4b2-abe2-7a7c';
export const GRAPPLE_NET_ID = '5926-de73-f84a-465b';
export const LAST_BLADE_ID = '96b7-38d0-c137-856';
export const ARCO_COMBUSTOR_ID = '052d-bf63-8151-b10d';

/** Whether any of `unit`'s champions is alive. */
export const hasChampion = (scenario: Scenario, unit: UnitState): boolean => {
  const models = profileOf(scenario, unit).models;
  return unit.models.some((m, i) => m.alive && models[i]?.champion);
};

/** Once per battle: marked on the player for the rest of the game. */
const usedOnce = (state: GameState, player: PlayerId, id: string): boolean =>
  (
    (state.players[player].ext?.[COS_PACK_ID] as { once?: string[] } | undefined)?.once ?? []
  ).includes(id);

function markOnce(state: GameState, player: PlayerId, id: string): void {
  const st = (state.players[player].ext![COS_PACK_ID] ??= {}) as { once?: string[] };
  st.once = [...(st.once ?? []), id];
}

/**
 * Bones of Saint Ignifus, Reaction: you declared a Spell or Prayer for a visible unit wholly within
 * 12" of the bearer and under orders: +1 to the casting or chanting roll. Once per phase (Core
 * 1.2); the bearer counts as within 12" of itself (I225).
 */
registerAbility({
  id: BONES_OF_SAINT_IGNIFUS_ID,
  name: 'Bones of Saint Ignifus',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast', 'chant'],
    offer: (scenario, state, holder, actor) =>
      !(holder.abilitiesUsed ?? []).includes(`${BONES_OF_SAINT_IGNIFUS_ID}:${state.phase}`) &&
      underOrders(state, actor) &&
      (holder.id === actor.id ||
        (unitWhollyWithin(scenario, holder, actor, RANGE) &&
          isUnitVisible(scenario, state, holder, actor))),
    use: (ctx, holder, actor) => {
      holder.abilitiesUsed = [
        ...(holder.abilitiesUsed ?? []),
        `${BONES_OF_SAINT_IGNIFUS_ID}:${ctx.s.phase}`,
      ];
      ctx.events.push({
        t: 'note',
        text: `Bones of Saint Ignifus (${holder.name}): +1 to ${actor.name}'s roll.`,
      });
      return 1;
    },
  },
});

/** The Living City Cross: -1 to hit for shooting attacks that target the bearer while it has a champion. */
registerAbility({
  id: LIVING_CITY_CROSS_ID,
  name: 'The Living City Cross',
  kind: 'passive',
  bsdata: true,
  defenceModifiers: (self, sit, scenario) =>
    sit.mode === 'shoot' && hasChampion(scenario, self)
      ? [{ stat: 'hit', value: -1, source: 'The Living City Cross' }]
      : [],
});

/** Twin-tailed Comet of Honour: +5 to the bearer's control score while it has a champion. */
registerAbility({
  id: TWIN_TAILED_COMET_ID,
  name: 'Twin-tailed Comet of Honour',
  kind: 'passive',
  bsdata: true,
  controlScoreBonus: (unit, scenario) => (hasChampion(scenario, unit) ? 5 : 0),
});

// Have No Mercy (Thrall Warhost), Once Per Turn (Army), Start of Battle Round.

function askHaveNoMercy(ctx: Ctx, player: PlayerId): void {
  if (!inFormation(ctx.scenario, player, HAVE_NO_MERCY_ID)) return;
  const friends = unitsOf(ctx.s, player).filter((u) => u.status === 'battlefield');
  const enemies = unitsOf(ctx.s, opponent(player)).filter(
    (e) =>
      e.status === 'battlefield' &&
      !profileOf(ctx.scenario, e).isFactionTerrain &&
      friends.some((f) => isUnitVisible(ctx.scenario, ctx.s, f, e)),
  );
  if (enemies.length === 0) return;
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: 'haveNoMercy',
    title: 'Have No Mercy',
    prompt:
      'Pick a visible enemy unit: until the next battle round, +1 to wound for your Aelf combat attacks on it while it is damaged.',
    options: enemies.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [enemies[0]!.id],
  });
}

registerAbility({
  id: HAVE_NO_MERCY_ID,
  name: 'Have No Mercy',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit, scenario) =>
    sit.mode === 'fight' &&
    sit.target.id === eff.targetUnit &&
    sit.attacker.owner === eff.owner &&
    hasKeyword(scenario, sit.attacker, COS) &&
    hasKeyword(scenario, sit.attacker, 'AELF') &&
    isDamaged(sit.target)
      ? [{ stat: 'wound', value: 1, source: 'Have No Mercy' }]
      : [],
});

// I've Seen Worse and Killed Better (Grudgebound War Throng), Enemy Combat Phase.

function seenWorseTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return unitsOf(state, opponent(player)).filter(
    (e) =>
      e.status === 'battlefield' &&
      e.charged &&
      enemiesInCombat(scenario, state, e).some(
        (f) => !f.charged && hasKeyword(scenario, f, COS) && hasKeyword(scenario, f, 'DUARDIN'),
      ),
  );
}

function seenWorseOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || state.active === unit.owner) return [];
  if (!inFormation(scenario, unit.owner, SEEN_WORSE_ID)) return [];
  if (armyUsed(state, unit.owner, SEEN_WORSE_ID)) return [];
  // One option for the army, on the first unit the targets are in combat with.
  const targets = seenWorseTargets(scenario, state, unit.owner);
  const first = targets
    .flatMap((e) => enemiesInCombat(scenario, state, e))
    .find((f) => f.owner === unit.owner);
  if (!first || first.id !== unit.id) return [];
  return [
    {
      ability: 'pack',
      abilityId: SEEN_WORSE_ID,
      name: "I've Seen Worse and Killed Better (4+: weapon abilities off)",
      unit: unit.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    },
  ];
}

function useSeenWorse(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? seenWorseOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option) illegal("I've Seen Worse and Killed Better cannot be used now.");
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick an enemy unit that charged this turn and is in combat with your Duardin.');
  }
  markArmyUsed(ctx.s, unit.owner, SEEN_WORSE_ID);
  const roll = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: "I've Seen Worse and Killed Better (4+)",
    dice: [roll],
  });
  if (roll < 4) return;
  addEffect(ctx.s, {
    id: SEEN_WORSE_ID,
    name: "I've Seen Worse and Killed Better",
    sourceUnit: unit.id,
    targetUnit: targetId,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `I've Seen Worse and Killed Better: ${ctx.s.units[targetId]!.name}'s weapon abilities have no effect this turn, other than Companion.`,
  });
}

registerAbility({
  id: SEEN_WORSE_ID,
  name: "I've Seen Worse and Killed Better",
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ weaponAbilitiesOff: true }),
});

// Grapple-net Launcher (Ironweld Innovation), Once Per Battle, Enemy Combat Phase.

function grappleOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || state.active === unit.owner || unit.charged) return [];
  if (unit.status !== 'battlefield' || !carries(scenario, unit, GRAPPLE_NET_ID)) return [];
  if (usedOnce(state, unit.owner, GRAPPLE_NET_ID)) return [];
  const targets = enemiesInCombat(scenario, state, unit).filter((e) => e.charged);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: GRAPPLE_NET_ID,
      name: 'Grapple-net Launcher (-1 Attacks)',
      unit: unit.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    },
  ];
}

function useGrapple(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? grappleOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option) illegal('Grapple-net Launcher cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick an enemy unit in combat with this unit that charged this turn.');
  }
  markOnce(ctx.s, unit.owner, GRAPPLE_NET_ID);
  addEffect(ctx.s, {
    id: GRAPPLE_NET_ID,
    name: 'Grapple-net Launcher',
    sourceUnit: unit.id,
    targetUnit: targetId,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Grapple-net Launcher: -1 to the Attacks of ${ctx.s.units[targetId]!.name}'s melee weapons this turn.`,
  });
}

/** -1 Attacks; a fixed Attacks characteristic stays at 1 or more (I226). */
registerAbility({
  id: GRAPPLE_NET_ID,
  name: 'Grapple-net Launcher',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) => {
    if (unit.id !== eff.targetUnit || weapon.kind !== 'melee') return weapon;
    const { n, plus } = weapon.attacks;
    return {
      ...weapon,
      attacks: { ...weapon.attacks, plus: n === 0 ? Math.max(1, plus - 1) : plus - 1 },
    };
  },
});

// The Last Blade of Embergard (artefact), Deployment Phase: +2 Attacks and Rend for one weapon.

function askLastBlade(ctx: Ctx, player: PlayerId): void {
  for (const unit of unitsOf(ctx.s, player)) {
    if (!carries(ctx.scenario, unit, LAST_BLADE_ID)) continue;
    const weapons = profileOf(ctx.scenario, unit).weapons.filter(
      (w) => w.kind === 'melee' && !w.abilities.some((a) => a.t === 'companion'),
    );
    if (weapons.length === 0) continue;
    pushPackChoice(ctx, {
      packId: COS_PACK_ID,
      player,
      key: 'lastBlade',
      title: 'The Last Blade of Embergard',
      prompt: `Pick a melee weapon of ${unit.name}: +2 Attacks and +2 Rend for the rest of the battle.`,
      options: weapons.map((w) => ({ id: w.name, label: w.name })),
      min: 1,
      max: 1,
      defaults: [weapons[0]!.name],
      data: { unit: unit.id },
    });
  }
}

registerAbility({
  id: LAST_BLADE_ID,
  name: 'The Last Blade of Embergard',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee' && weapon.name === eff.data?.weapon
      ? {
          ...weapon,
          attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 2 },
          rend: weapon.rend + 2,
        }
      : weapon,
});

// Prototype Arco-Combustor Uninhibitor (Ironweld Innovation), Once Per Battle, Your Movement Phase.

function arcoOption(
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
    !carries(scenario, unit, ARCO_COMBUSTOR_ID) ||
    usedOnce(state, unit.owner, ARCO_COMBUSTOR_ID)
  ) {
    return [];
  }
  return [
    {
      t: 'ability',
      abilityId: ARCO_COMBUSTOR_ID,
      name: 'Prototype Arco-Combustor Uninhibitor',
      kind: 'activated',
      targets: [],
    },
  ];
}

function useArco(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (!unit || arcoOption(ctx.scenario, ctx.s, unit, decision).length === 0) {
    illegal('Prototype Arco-Combustor Uninhibitor cannot be used now.');
  }
  markOnce(ctx.s, unit.owner, ARCO_COMBUSTOR_ID);
  addEffect(ctx.s, {
    id: ARCO_COMBUSTOR_ID,
    name: 'Arco-Combustor Uninhibitor',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Prototype Arco-Combustor Uninhibitor: ${unit.name} has +3" Move, can shoot after retreating and takes no retreat damage this turn.`,
  });
}

registerAbility({
  id: ARCO_COMBUSTOR_ID,
  name: 'Prototype Arco-Combustor Uninhibitor',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ moveBonus: 3, retreatAndShoot: true, noRetreatDamage: true }),
});

// ─── CS4c: Sound the Attack, Throngs, Dawnbringer and three enhancements ─────────────

export const SOUND_THE_ATTACK_ID = '7b07-d086-b6a7-c4a0';
export const THRONGS_OF_THE_FAITHFUL_ID = 'f184-caa1-5d57-f9be';
export const DAWNBRINGER_CRUSADE_ID = 'f462-cd42-adfd-a4ac';
export const BELOVED_LEADER_ID = '50bc-2de2-fd14-7f25';
export const BRISTLING_ATTITUDE_ID = 'c6d2-baa2-0a6e-bbf3';
export const AQSHIAN_ORDER_ID = '153b-7b1e-a4e2-1d46';

const DAWNBRINGER_MOVE = 6;
const BRISTLING_RANGE = 12;

const hasTrait = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].battleTraits.some((t) => t.id === id);

// Sound the Attack, Once Per Turn (Army), Reaction: you declared a Charge for a unit under
// orders. Offered as its own charge option, "Charge (Sound the Attack)", which declares the
// charge and changes the lowest charge die to match the highest (I228). A Counter-charge is a
// command, so there it is a reaction asked before the roll (I1103).

const soundReady = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  hasTrait(scenario, unit.owner, SOUND_THE_ATTACK_ID) &&
  !armyUsed(state, unit.owner, SOUND_THE_ATTACK_ID) &&
  underOrders(state, unit);

/** Sound the Attack on the Counter-charge `charger` has declared. */
function soundReactions(
  scenario: Scenario,
  state: GameState,
  charger: UnitState,
): ReactionOption[] {
  if (state.active === charger.owner || !soundReady(scenario, state, charger)) return [];
  return [
    {
      ability: 'pack',
      abilityId: SOUND_THE_ATTACK_ID,
      name: 'Sound the Attack (lowest charge dice matches the highest)',
      unit: charger.id,
      cost: 0,
    },
  ];
}

function soundOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'charge' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    !soundReady(scenario, state, unit) ||
    !canCharge(scenario, state, unit)
  ) {
    return [];
  }
  return [
    {
      t: 'ability',
      abilityId: SOUND_THE_ATTACK_ID,
      name: 'Charge (Sound the Attack)',
      kind: 'activated',
      targets: [],
    },
  ];
}

function useSound(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  // On a Counter-charge the charge is already declared, and its roll waits under the question.
  const waiting = ctx.s.stack.some((f) => f.t === 'chargeRoll' && f.unit === unitId);
  const ready =
    !!unit &&
    (waiting
      ? soundReactions(ctx.scenario, ctx.s, unit)
      : soundOption(ctx.scenario, ctx.s, unit, decision)
    ).length > 0;
  if (!unit || !ready) {
    illegal('Sound the Attack cannot be used now.');
  }
  markArmyUsed(ctx.s, unit.owner, SOUND_THE_ATTACK_ID);
  addEffect(ctx.s, {
    id: SOUND_THE_ATTACK_ID,
    name: 'Sound the Attack',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
  });
  if (!waiting) declareCharge(ctx, unit.id);
}

registerAbility({
  id: SOUND_THE_ATTACK_ID,
  name: 'Sound the Attack',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ chargeMatchHighest: true }),
});

// Throngs of the Faithful (Zealous Hordes), Once Per Turn (Army), Reaction: your opponent
// declared a Fight ability. Offered when the enemy unit's attacks are declared (I229).

function throngsOptions(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  mode: string,
): ReactionOption[] {
  const player = opponent(attacker.owner);
  if (mode !== 'fight' || !inFormation(scenario, player, THRONGS_OF_THE_FAITHFUL_ID)) return [];
  if (armyUsed(state, player, THRONGS_OF_THE_FAITHFUL_ID)) return [];
  const user = unitsOf(state, player).find(
    (u) => u.status === 'battlefield' && hasKeyword(scenario, u, 'SIGMARITE'),
  );
  if (!user) return [];
  return [
    {
      ability: 'pack',
      abilityId: THRONGS_OF_THE_FAITHFUL_ID,
      name: `Throngs of the Faithful (+1 to wound ${attacker.name})`,
      unit: user.id,
      cost: 0,
      targets: [attacker.id],
    },
  ];
}

function useThrongs(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): void {
  const frame = [...ctx.s.stack].reverse().find((f) => f.t === 'resolve');
  const attacker = frame?.t === 'resolve' ? ctx.s.units[frame.unit] : undefined;
  const user = ctx.s.units[action.unit];
  if (
    !attacker ||
    !user ||
    !throngsOptions(ctx.scenario, ctx.s, attacker, frame?.t === 'resolve' ? frame.mode : '').some(
      (o) => o.unit === user.id,
    )
  ) {
    illegal('Throngs of the Faithful cannot be used now.');
  }
  markArmyUsed(ctx.s, user.owner, THRONGS_OF_THE_FAITHFUL_ID);
  addEffect(ctx.s, {
    id: THRONGS_OF_THE_FAITHFUL_ID,
    name: 'Throngs of the Faithful',
    sourceUnit: user.id,
    targetUnit: attacker.id,
    owner: user.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Throngs of the Faithful: +1 to wound for Sigmarite combat attacks against ${attacker.name} this turn.`,
  });
}

registerAbility({
  id: THRONGS_OF_THE_FAITHFUL_ID,
  name: 'Throngs of the Faithful',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit, scenario) =>
    sit.mode === 'fight' &&
    sit.target.id === eff.targetUnit &&
    sit.attacker.owner === eff.owner &&
    hasKeyword(scenario, sit.attacker, 'SIGMARITE')
      ? [{ stat: 'wound', value: 1, source: 'Throngs of the Faithful' }]
      : [],
});

// Dawnbringer Crusade (Swift Reinforcements), Once Per Turn (Army), Your Hero Phase: a non-HERO
// CITIES OF SIGMAR INFANTRY unit wholly within friendly territory moves 6". It is not the unit's
// Normal Move, so the unit can still move in the movement phase (I230).

function dawnbringerOption(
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
    !inFormation(scenario, unit.owner, DAWNBRINGER_CRUSADE_ID) ||
    armyUsed(state, unit.owner, DAWNBRINGER_CRUSADE_ID) ||
    !hasKeyword(scenario, unit, COS) ||
    !hasKeyword(scenario, unit, 'INFANTRY') ||
    hasKeyword(scenario, unit, 'HERO') ||
    !unitWhollyWithinRangeOfFriendlyTerritory(scenario, unit.owner, unit, 0)
  ) {
    return [];
  }
  return [
    {
      t: 'ability',
      abilityId: DAWNBRINGER_CRUSADE_ID,
      name: 'Dawnbringer Crusade (move 6")',
      kind: 'activated',
      targets: [],
    },
  ];
}

function useDawnbringer(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (!unit || dawnbringerOption(ctx.scenario, ctx.s, unit, decision).length === 0) {
    illegal('Dawnbringer Crusade cannot be used now.');
  }
  markArmyUsed(ctx.s, unit.owner, DAWNBRINGER_CRUSADE_ID);
  const engagedWith = enemiesInCombat(ctx.scenario, ctx.s, unit).map((e) => e.id);
  ctx.s.stack.push(
    engagedWith.length > 0
      ? {
          t: 'place',
          unit: unit.id,
          reason: 'powerThrough',
          allowance: DAWNBRINGER_MOVE,
          dice: [],
          engagedWith,
        }
      : {
          t: 'place',
          unit: unit.id,
          reason: 'normal',
          allowance: DAWNBRINGER_MOVE,
          dice: [],
          neverInCombat: true,
          extraMove: true,
        },
  );
}

// Beloved Leader: units under orders wholly within 12" of the bearer ignore negative hit and
// wound modifiers from enemy abilities (I228). An aura, so no visibility check (I223).

registerAbility({
  id: BELOVED_LEADER_ID,
  name: 'Beloved Leader',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario, state) =>
    unit.owner === source.owner && underOrders(state, unit) && within(scenario, source, unit)
      ? { ignoreEnemyHitWoundPenalties: true }
      : {},
});

// Aqshian Order of Merit: while the unit has a champion, the 6s of an enemy Eruption of Fury do
// it no mortal damage.

registerAbility({
  id: AQSHIAN_ORDER_ID,
  name: 'Aqshian Order of Merit',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    unit.id === source.id && hasChampion(scenario, unit) ? { eruptionSixesImmune: true } : {},
});

// Bristling Attitude, Reaction: your opponent declared a Charge for a visible unit within 12" of
// the bearer. Spend rage dice (all of them unless the action says how many); the opponent's
// fury rises by 1 if it is lower; each 3+ on that many dice is -1 to the charge roll.

function bristlingOptions(
  scenario: Scenario,
  state: GameState,
  charger: UnitState,
): ReactionOption[] {
  const player = opponent(charger.owner);
  if ((state.players[player].rageDice ?? 0) < 1) return [];
  return unitsOf(state, player)
    .filter(
      (u) =>
        u.status === 'battlefield' &&
        carries(scenario, u, BRISTLING_ATTITUDE_ID) &&
        unitsWithin(scenario, u, charger, BRISTLING_RANGE) &&
        isUnitVisible(scenario, state, u, charger),
    )
    .map((u) => ({
      ability: 'pack' as const,
      abilityId: BRISTLING_ATTITUDE_ID,
      name: `Bristling Attitude (rage dice against ${charger.name}'s charge)`,
      unit: u.id,
      cost: 0,
      targets: [charger.id],
    }));
}

function useBristling(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): void {
  const frame = [...ctx.s.stack].reverse().find((f) => f.t === 'chargeRoll');
  const charger = frame?.t === 'chargeRoll' ? ctx.s.units[frame.unit] : undefined;
  const holder = ctx.s.units[action.unit];
  if (
    !charger ||
    !holder ||
    !bristlingOptions(ctx.scenario, ctx.s, charger).some((o) => o.unit === holder.id)
  ) {
    illegal('Bristling Attitude cannot be used now.');
  }
  const me = ctx.s.players[holder.owner];
  const them = ctx.s.players[charger.owner];
  const have = me.rageDice ?? 0;
  const spend = action.rageDice ?? have;
  if (!Number.isInteger(spend) || spend < 1 || spend > have) {
    illegal(`Spend between 1 and ${have} rage dice on Bristling Attitude.`);
  }
  me.rageDice = have - spend;
  if ((them.furyLevel ?? 0) < (me.furyLevel ?? 0)) {
    them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
    ctx.events.push({
      t: 'note',
      text: `Bristling Attitude raises the opponent's fury level to ${them.furyLevel}.`,
    });
  }
  const dice = Array.from({ length: spend }, () => rollD6(ctx));
  ctx.events.push({ t: 'roll', player: holder.owner, label: 'Bristling Attitude', dice });
  const minus = dice.filter((d) => d >= 3).length;
  if (minus > 0) {
    addEffect(ctx.s, {
      id: BRISTLING_ATTITUDE_ID,
      name: `Bristling Attitude (-${minus} charge)`,
      sourceUnit: holder.id,
      targetUnit: charger.id,
      owner: holder.owner,
      expires: 'phase',
      data: { minus },
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Bristling Attitude: -${minus} to ${charger.name}'s charge roll.`,
  });
}

registerAbility({
  id: BRISTLING_ATTITUDE_ID,
  name: 'Bristling Attitude',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff) => ({ chargeRollModifier: -Number(eff.data?.minus ?? 0) }),
});

/** Hands the CS4c abilities to the extension. */
export function cs4cUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  return [
    ...soundOption(scenario, state, unit, decision),
    ...dawnbringerOption(scenario, state, unit, decision),
  ];
}

export function cs4cUseAbility(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  switch (action.abilityId) {
    case SOUND_THE_ATTACK_ID:
      useSound(ctx, action.unit);
      return true;
    case DAWNBRINGER_CRUSADE_ID:
      useDawnbringer(ctx, action.unit);
      return true;
    case THRONGS_OF_THE_FAITHFUL_ID:
      useThrongs(ctx, action);
      return true;
    case BRISTLING_ATTITUDE_ID:
      useBristling(ctx, action);
      return true;
    default:
      return false;
  }
}

CITIES_OF_SIGMAR_EXTENSION.ownChargeOptions = (scenario, state, charger) =>
  soundReactions(scenario, state, charger);
CITIES_OF_SIGMAR_EXTENSION.enemyChargeOptions = (scenario, state, charger) =>
  bristlingOptions(scenario, state, charger);
CITIES_OF_SIGMAR_EXTENSION.enemyAttackOptions = (scenario, state, attacker, mode) =>
  throngsOptions(scenario, state, attacker, mode);

// ─── CS5: the list's warscrolls (Fusil-Major, Adjutants, Auxiliaries) ───────────────────

export const COORDINATE_ATTACKS_ID = 'cd9f-99d3-f8e8-d966';
export const FREEGUILD_ADJUTANTS_ID = '88cf-5414-c11d-9bac';
export const SEIZE_THE_SOULS_ID = 'b071-044d-17c9-c221';
export const FIELD_SURGERY_ID = '3bae-2d21-ca5f-f064';

/** Auxiliaries models, in warscroll order (I231): the Soul Shepherd, then the War Surgeon. */
const SOUL_SHEPHERD = 0;
const WAR_SURGEON = 1;

const modelAlive = (unit: UnitState, i: number): boolean => unit.models[i]?.alive === true;

function yourPhase(state: GameState, unit: UnitState, decision: Decision, phase: string): boolean {
  return (
    decision.kind === 'main' &&
    decision.phase === phase &&
    state.active === unit.owner &&
    state.stack.length === 0 &&
    unit.status === 'battlefield'
  );
}

const visibleEnemiesWithin = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
): UnitState[] =>
  unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      e.status === 'battlefield' &&
      !e.isManifestation &&
      unitsWithin(scenario, unit, e, range) &&
      isUnitVisible(scenario, state, unit, e),
  );

function targetedOption(id: string, name: string, targets: UnitState[]): UnitOption[] {
  return targets.length === 0
    ? []
    : [{ t: 'ability', abilityId: id, name, kind: 'activated', targets: targets.map((u) => u.id) }];
}

// Coordinate Attacks (Fusil-Major on Ogor Warhulk), Once Per Turn (Army), Your Shooting Phase: a
// visible enemy within 24"; +1 to hit for attacks by friendly SIGMARITE units under orders that
// target it, for the rest of the turn.

function coordinateTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
) {
  if (
    !yourPhase(state, unit, decision, 'shooting') ||
    !carries(scenario, unit, COORDINATE_ATTACKS_ID) ||
    armyUsed(state, unit.owner, COORDINATE_ATTACKS_ID)
  ) {
    return [];
  }
  return visibleEnemiesWithin(scenario, state, unit, 24);
}

// Freeguild Adjutants, Once Per Turn (Army), Your Hero Phase: a friendly SIGMARITE unit under
// orders wholly within 12"; in combat, or on a 3+, +5 control score until your next turn.

function adjutantsTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
) {
  if (
    !yourPhase(state, unit, decision, 'hero') ||
    !carries(scenario, unit, FREEGUILD_ADJUTANTS_ID) ||
    armyUsed(state, unit.owner, FREEGUILD_ADJUTANTS_ID)
  ) {
    return [];
  }
  return unitsOf(state, unit.owner).filter(
    (t) =>
      (t.id === unit.id || within(scenario, unit, t)) &&
      t.status === 'battlefield' &&
      hasKeyword(scenario, t, 'SIGMARITE') &&
      underOrders(state, t),
  );
}

// Seize the Souls (Auxiliaries, Soul Shepherd), Once Per Turn (Army), Your Hero Phase: a visible
// enemy within 18"; on a 3+ it cannot be healed or have models returned until your next turn.

function seizeTargets(scenario: Scenario, state: GameState, unit: UnitState, decision: Decision) {
  if (
    !yourPhase(state, unit, decision, 'hero') ||
    !carries(scenario, unit, SEIZE_THE_SOULS_ID) ||
    !modelAlive(unit, SOUL_SHEPHERD) ||
    armyUsed(state, unit.owner, SEIZE_THE_SOULS_ID)
  ) {
    return [];
  }
  return visibleEnemiesWithin(scenario, state, unit, 18);
}

export function cs5UnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  return [
    ...targetedOption(
      COORDINATE_ATTACKS_ID,
      'Coordinate Attacks',
      coordinateTargets(scenario, state, unit, decision),
    ),
    ...targetedOption(
      FREEGUILD_ADJUTANTS_ID,
      'Freeguild Adjutants (+5 control score)',
      adjutantsTargets(scenario, state, unit, decision),
    ),
    ...targetedOption(
      SEIZE_THE_SOULS_ID,
      'Seize the Souls',
      seizeTargets(scenario, state, unit, decision),
    ),
  ];
}

function pickTarget(
  ctx: Ctx,
  action: Extract<Action, { t: 'ability' }>,
  targets: (s: Scenario, st: GameState, u: UnitState, d: Decision) => UnitState[],
  name: string,
): { unit: UnitState; target: UnitState } {
  const unit = ctx.s.units[action.unit];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const legal = unit ? targets(ctx.scenario, ctx.s, unit, decision) : [];
  const target = legal.find((t) => t.id === (action.target ?? legal[0]?.id));
  if (!unit || !target) illegal(`${name} cannot be used on that unit now.`);
  markArmyUsed(ctx.s, unit.owner, action.abilityId);
  return { unit, target };
}

function passes(ctx: Ctx, unit: UnitState, name: string): boolean {
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: name, dice: [die] });
  if (die < 3) ctx.events.push({ t: 'note', text: `${name} fails (${die}).` });
  return die >= 3;
}

export function cs5UseAbility(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  switch (action.abilityId) {
    case COORDINATE_ATTACKS_ID: {
      const { unit, target } = pickTarget(ctx, action, coordinateTargets, 'Coordinate Attacks');
      addEffect(ctx.s, {
        id: COORDINATE_ATTACKS_ID,
        name: 'Coordinate Attacks',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'turn',
      });
      ctx.events.push({
        t: 'note',
        text: `Coordinate Attacks: +1 to hit for Sigmarite units under orders attacking ${target.name} this turn.`,
      });
      return true;
    }
    case FREEGUILD_ADJUTANTS_ID: {
      const { unit, target } = pickTarget(ctx, action, adjutantsTargets, 'Freeguild Adjutants');
      if (!inCombat(ctx.scenario, ctx.s, unit) && !passes(ctx, unit, 'Freeguild Adjutants')) {
        return true;
      }
      addEffect(ctx.s, {
        id: FREEGUILD_ADJUTANTS_ID,
        name: 'Freeguild Adjutants (+5 control)',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
      ctx.events.push({
        t: 'note',
        text: `Freeguild Adjutants: +5 to ${target.name}'s control score until your next turn.`,
      });
      return true;
    }
    case SEIZE_THE_SOULS_ID: {
      const { unit, target } = pickTarget(ctx, action, seizeTargets, 'Seize the Souls');
      if (!passes(ctx, unit, 'Seize the Souls')) return true;
      addEffect(ctx.s, {
        id: SEIZE_THE_SOULS_ID,
        name: 'Seize the Souls',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
      ctx.events.push({
        t: 'note',
        text: `Seize the Souls: ${target.name} cannot be healed or have models returned until your next turn.`,
      });
      return true;
    }
    default:
      return false;
  }
}

registerAbility({
  id: COORDINATE_ATTACKS_ID,
  name: 'Coordinate Attacks',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit, scenario, state) =>
    sit.target.id === eff.targetUnit &&
    sit.attacker.owner === eff.owner &&
    hasKeyword(scenario, sit.attacker, 'SIGMARITE') &&
    underOrders(state, sit.attacker)
      ? [{ stat: 'hit', value: 1, source: 'Coordinate Attacks' }]
      : [],
});

registerAbility({
  id: FREEGUILD_ADJUTANTS_ID,
  name: 'Freeguild Adjutants',
  kind: 'activated',
  bsdata: true,
  effectControlScoreBonus: () => 5,
});

registerAbility({
  id: SEIZE_THE_SOULS_ID,
  name: 'Seize the Souls',
  kind: 'activated',
  bsdata: true,
  effectPreventsHealing: true,
});

// Field Surgery (Auxiliaries, War Surgeon), Once Per Turn (Army), End of Any Turn: if the unit is
// not in combat, a visible friendly non-WAR MACHINE SIGMARITE unit wholly within 12"; on a 3+,
// D3 slain models back to non-HERO INFANTRY, 1 to non-HERO CAVALRY, Heal (D3) for a HERO or
// MONSTER. Asked of the first Auxiliaries that can use it; only units it would help are offered.

function surgeryHelps(scenario: Scenario, state: GameState, t: UnitState): boolean {
  if (healingPrevented(state, t)) return false;
  const hero = hasKeyword(scenario, t, 'HERO');
  if (hero || hasKeyword(scenario, t, 'MONSTER')) return t.damage > 0;
  const slain = t.models.some((m) => !m.alive) && modelRoom(t) > 0;
  return slain && (hasKeyword(scenario, t, 'INFANTRY') || hasKeyword(scenario, t, 'CAVALRY'));
}

function surgeryTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (
    unit.status !== 'battlefield' ||
    !carries(scenario, unit, FIELD_SURGERY_ID) ||
    !modelAlive(unit, WAR_SURGEON) ||
    inCombat(scenario, state, unit)
  ) {
    return [];
  }
  return unitsOf(state, unit.owner).filter(
    (t) =>
      (t.id === unit.id || near(scenario, state, unit, t)) &&
      t.status === 'battlefield' &&
      hasKeyword(scenario, t, 'SIGMARITE') &&
      !hasKeyword(scenario, t, 'WAR MACHINE') &&
      surgeryHelps(scenario, state, t),
  );
}

export function askFieldSurgery(ctx: Ctx, player: PlayerId): void {
  if (armyUsed(ctx.s, player, FIELD_SURGERY_ID)) return;
  for (const unit of unitsOf(ctx.s, player)) {
    const targets = surgeryTargets(ctx.scenario, ctx.s, unit);
    if (targets.length === 0) continue;
    pushPackChoice(ctx, {
      packId: COS_PACK_ID,
      player,
      key: 'fieldSurgery',
      title: 'Field Surgery',
      prompt: `${unit.name}: pick a unit for Field Surgery (on a 3+, slain models return or a Hero or Monster heals).`,
      options: targets.map((t) => ({ id: t.id, label: t.name })),
      units: true,
      min: 0,
      max: 1,
      defaults: [targets[0]!.id],
      data: { unit: unit.id },
    });
    return;
  }
}

export function answerFieldSurgery(
  ctx: Ctx,
  player: PlayerId,
  unitId: string,
  targetId: string,
): void {
  const unit = ctx.s.units[unitId];
  const target = unit
    ? surgeryTargets(ctx.scenario, ctx.s, unit).find((t) => t.id === targetId)
    : undefined;
  // Another answer asked at the same time may have healed the pick or moved the surgeon away:
  // the question then lapses unused (I265).
  if (!unit || !target || armyUsed(ctx.s, player, FIELD_SURGERY_ID)) return;
  markArmyUsed(ctx.s, player, FIELD_SURGERY_ID);
  if (!passes(ctx, unit, 'Field Surgery')) return;
  const { scenario } = ctx;
  if (hasKeyword(scenario, target, 'HERO') || hasKeyword(scenario, target, 'MONSTER')) {
    healUnit(ctx, target, rollD3(ctx, player, 'Field Surgery (Heal D3)'), 'Field Surgery');
    return;
  }
  const n = hasKeyword(scenario, target, 'INFANTRY')
    ? rollD3(ctx, player, 'Field Surgery (D3 models)')
    : 1;
  const dead = target.models.flatMap((m, i) => (m.alive ? [] : [i])).slice(0, modelRoom(target));
  let back = 0;
  for (const i of dead.slice(0, n)) {
    const at = returnPosition(ctx.scenario, ctx.s, target, i);
    if (!at) break;
    Object.assign(target.models[i]!, at, { alive: true });
    back++;
  }
  ctx.events.push({
    t: 'note',
    text: `Field Surgery: ${back} slain model${back === 1 ? '' : 's'} return${back === 1 ? 's' : ''} to ${target.name}.`,
  });
}

// ─── CS5b: Whisperblade, Great Cannon, Marshal's Relic Envoy, Battlemage ───────────────

export const LURKING_SPYMASTER_ID = '9859-f9c6-1dc3-e6a0';
export const RELENTLESS_BOMBARDMENT_ID = '81a9-6f2b-e63b-d6df';
export const PROTECTIVE_FOCUS_ID = '6df7-9a6c-1b90-ddad';
/** Marks an enemy unit the Great Cannon's shooting attacks targeted this phase. */
const BOMBARDED_ID = 'cos-bombarded';

// Lurking Spymaster (Whisperblade), passive: never part of Form Up (see `freeUnits`); while within
// the combat range of a friendly SIGMARITE INFANTRY unit of 3+ models with no other friendly
// Whisperblade within that unit's combat range, enemies cannot pick it for shooting or combat
// attacks. The check is geometric only, like every grant (I223).

registerAbility({
  id: LURKING_SPYMASTER_ID,
  name: 'Lurking Spymaster',
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit, scenario, state) => {
    if (unit.status !== 'battlefield') return {};
    const friends = unitsOf(state, unit.owner).filter((u) => u.status === 'battlefield');
    const hidden = friends.some(
      (f) =>
        f.id !== unit.id &&
        hasKeyword(scenario, f, 'SIGMARITE') &&
        hasKeyword(scenario, f, 'INFANTRY') &&
        f.models.filter((m) => m.alive).length >= 3 &&
        unitsWithin(scenario, unit, f, 3) &&
        !friends.some(
          (o) =>
            o.id !== unit.id &&
            o.id !== f.id &&
            carries(scenario, o, LURKING_SPYMASTER_ID) &&
            unitsWithin(scenario, f, o, 3),
        ),
    );
    return hidden ? { notTargetableByEnemyAttacks: true } : {};
  },
});

// Relentless Bombardment (Ironweld Great Cannon), Once Per Turn (Army), Any Shooting Phase: an
// enemy the cannon's shooting attacks targeted this phase; D6 (+1 under orders), on a 3+ -2 to
// its charge and run rolls until the start of your next turn.

/** Notes the enemies each friendly Great Cannon shot at (for Relentless Bombardment). */
function noteBombarded(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t !== 'attacks' || e.mode !== 'shoot') continue;
    const cannon = ctx.s.units[e.attacker];
    if (!cannon || cannon.owner !== player) continue;
    if (!carries(ctx.scenario, cannon, RELENTLESS_BOMBARDMENT_ID)) continue;
    if (isFactionTerrainUnit(ctx.scenario, ctx.s.units[e.target]!)) continue;
    const known = (ctx.s.effects ?? []).some(
      (x) => x.id === BOMBARDED_ID && x.sourceUnit === cannon.id && x.targetUnit === e.target,
    );
    if (known) continue;
    addEffect(ctx.s, {
      id: BOMBARDED_ID,
      name: 'Shot by the Great Cannon',
      sourceUnit: cannon.id,
      targetUnit: e.target,
      owner: player,
      expires: 'phase',
    });
  }
}

function bombardTargets(scenario: Scenario, state: GameState, unit: UnitState, decision: Decision) {
  if (
    !yourPhase(state, unit, decision, 'shooting') ||
    !carries(scenario, unit, RELENTLESS_BOMBARDMENT_ID) ||
    armyUsed(state, unit.owner, RELENTLESS_BOMBARDMENT_ID)
  ) {
    return [];
  }
  const marked = new Set(
    (state.effects ?? [])
      .filter((e) => e.id === BOMBARDED_ID && e.sourceUnit === unit.id)
      .map((e) => e.targetUnit),
  );
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) => e.status === 'battlefield' && marked.has(e.id),
  );
}

registerAbility({
  id: RELENTLESS_BOMBARDMENT_ID,
  name: 'Relentless Bombardment',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ chargeRollModifier: -2, runRollModifier: -2 }),
});

// Attendant Relic Envoy (Freeguild Marshal), Once Per Turn (Army), Your Hero Phase: the Envoy
// token goes next to a visible friendly SIGMARITE unit wholly within 18" that is not under orders.
// While the Marshal is under orders (by its own orders) and on the battlefield and the token is
// next to the target, the target is under orders (see `underOrders`). The token stays where it was
// put: it is next to the target while a model of the target is within 1" of it (I232).

function envoyTargets(scenario: Scenario, state: GameState, unit: UnitState, decision: Decision) {
  if (
    !yourPhase(state, unit, decision, 'hero') ||
    !carries(scenario, unit, ATTENDANT_RELIC_ENVOY_ID) ||
    armyUsed(state, unit.owner, ATTENDANT_RELIC_ENVOY_ID)
  ) {
    return [];
  }
  return unitsOf(state, unit.owner).filter(
    (t) =>
      t.id !== unit.id &&
      t.status === 'battlefield' &&
      hasKeyword(scenario, t, 'SIGMARITE') &&
      unitWhollyWithin(scenario, unit, t, 18) &&
      isUnitVisible(scenario, state, unit, t) &&
      !underOrders(state, t),
  );
}

/** Puts the Envoy token next to the target's model nearest the Marshal. */
function placeEnvoy(ctx: Ctx, marshal: UnitState, target: UnitState): void {
  const from = marshal.models.find((m) => m.alive) ?? marshal.models[0]!;
  let best = -1;
  let bestD = Infinity;
  target.models.forEach((m, i) => {
    if (!m.alive) return;
    const d = Math.hypot(m.x - from.x, m.y - from.y);
    if (d < bestD) [best, bestD] = [i, d];
  });
  const m = target.models[best]!;
  const r = footprintOuterRadius(modelFootprint(ctx.scenario, target, best));
  const [dx, dy] = bestD > 1e-6 ? [(from.x - m.x) / bestD, (from.y - m.y) / bestD] : [1, 0];
  ctx.s.effects = (ctx.s.effects ?? []).filter(
    (e) => !(e.id === ATTENDANT_RELIC_ENVOY_ID && e.sourceUnit === marshal.id),
  );
  addEffect(ctx.s, {
    id: ATTENDANT_RELIC_ENVOY_ID,
    name: 'Relic Envoy',
    sourceUnit: marshal.id,
    targetUnit: target.id,
    owner: marshal.owner,
    expires: 'battle',
    data: { x: m.x + dx * (r + 0.5), y: m.y + dy * (r + 0.5), r },
  });
}

// Protective Focus (Battlemage), Once Per Battle (Army), Deployment Phase: pick one of its spells;
// it takes no miscast mortal damage for that spell for the rest of the battle. Asked at the start
// of the game, like the other deployment picks; Summon spells count, and spells the app does not
// cast yet are not offered (I232).

function askProtectiveFocus(ctx: Ctx, player: PlayerId): void {
  for (const unit of unitsOf(ctx.s, player)) {
    if (!carries(ctx.scenario, unit, PROTECTIVE_FOCUS_ID)) continue;
    const spells = knownSpellAndSummonIds(ctx.scenario, unit)
      .map((id) => getAbility(id))
      .filter((d): d is NonNullable<typeof d> => d?.kind === 'spell' || d?.kind === 'summon');
    if (spells.length === 0) continue;
    pushPackChoice(ctx, {
      packId: COS_PACK_ID,
      player,
      key: 'protectiveFocus',
      title: 'Protective Focus',
      prompt: `Pick a spell: ${unit.name} takes no mortal damage when it miscasts it, for the rest of the battle.`,
      options: spells.map((d) => ({ id: d.id, label: d.name })),
      min: 1,
      max: 1,
      defaults: [spells[0]!.id],
      data: { unit: unit.id },
    });
    return; // Once per battle for the army.
  }
}

registerAbility({
  id: PROTECTIVE_FOCUS_ID,
  name: 'Protective Focus',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff) => ({ noMiscastDamageFor: [String(eff.data?.spell ?? '')] }),
});

export function cs5bUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  return [
    ...targetedOption(
      RELENTLESS_BOMBARDMENT_ID,
      'Relentless Bombardment',
      bombardTargets(scenario, state, unit, decision),
    ),
    ...targetedOption(
      ATTENDANT_RELIC_ENVOY_ID,
      'Attendant Relic Envoy',
      envoyTargets(scenario, state, unit, decision),
    ),
  ];
}

export function cs5bUseAbility(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  switch (action.abilityId) {
    case RELENTLESS_BOMBARDMENT_ID: {
      const { unit, target } = pickTarget(ctx, action, bombardTargets, 'Relentless Bombardment');
      const die = rollD6(ctx);
      const bonus = underOrders(ctx.s, unit) ? 1 : 0;
      ctx.events.push({
        t: 'roll',
        player: unit.owner,
        label: 'Relentless Bombardment',
        dice: [die],
      });
      if (die + bonus < 3) {
        ctx.events.push({ t: 'note', text: `Relentless Bombardment fails (${die + bonus}).` });
        return true;
      }
      addEffect(ctx.s, {
        id: RELENTLESS_BOMBARDMENT_ID,
        name: 'Relentless Bombardment',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
      ctx.events.push({
        t: 'note',
        text: `Relentless Bombardment: -2 to ${target.name}'s charge and run rolls until your next turn.`,
      });
      return true;
    }
    case ATTENDANT_RELIC_ENVOY_ID: {
      const { unit, target } = pickTarget(ctx, action, envoyTargets, 'Attendant Relic Envoy');
      placeEnvoy(ctx, unit, target);
      ctx.events.push({
        t: 'note',
        text: `Relic Envoy: next to ${target.name}, which is under orders while ${unit.name} is.`,
      });
      return true;
    }
    default:
      return false;
  }
}

/** Records the spell the Battlemage picked for Protective Focus. */
export function answerProtectiveFocus(
  ctx: Ctx,
  player: PlayerId,
  unitId: string,
  spellId: string,
): void {
  const unit = ctx.s.units[unitId];
  const spell = getAbility(spellId);
  if (!unit || !spell || !knownSpellAndSummonIds(ctx.scenario, unit).includes(spellId)) {
    illegal('Protective Focus cannot pick that spell.');
  }
  addEffect(ctx.s, {
    id: PROTECTIVE_FOCUS_ID,
    name: `Protective Focus (${spell.name})`,
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: player,
    expires: 'battle',
    data: { spell: spellId },
  });
  ctx.events.push({
    t: 'note',
    text: `Protective Focus: ${unit.name} takes no miscast damage from ${spell.name}.`,
  });
}

registerAbility({
  id: ATTENDANT_RELIC_ENVOY_ID,
  name: 'Attendant Relic Envoy',
  kind: 'activated',
  bsdata: true,
});

// ─── CS6: Spells of the Collegiate Arcane and Scriptures of Sigmar ─────────────────────

export const CURSE_OF_SCORCHED_METAL_ID = '2e13-d3dd-9a26-e85';
export const HIGH_STARS_LIGHT_ID = 'f997-75c4-5486-233';
export const SPEED_OF_THE_COMET_ID = '1304-72b7-5ee2-2f3d';
export const HOLY_AEGIS_ID = 'e699-1a18-62bd-dafe';
export const BENEDICTION_ID = '23be-1f50-f64d-968d';
export const RECKONING_OF_SINNERS_ID = 'c46c-f2e-df0d-f8ec';

const FRIENDLY_COS = {
  side: 'friendly' as const,
  range: RANGE,
  whollyWithin: true,
  keywords: [COS],
  filter: (_scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
    !t.isManifestation,
};

function lay(
  ctx: Ctx,
  id: string,
  name: string,
  caster: UnitState,
  target: UnitState,
  expires: 'turn' | 'startOfNextTurn',
  data?: Record<string, number | string | boolean>,
): void {
  addEffect(ctx.s, {
    id,
    name,
    sourceUnit: caster.id,
    targetUnit: target.id,
    owner: caster.owner,
    expires,
    ...(data ? { data } : {}),
  });
}

export const PIOUS_VETERAN_ID = '8e0d-979a-de56-2489';

/**
 * Pious Veteran (heroic trait): a friendly bearer that the prayer could pick is an additional
 * target of the Scriptures of Sigmar, picked for you whenever it is eligible (I233).
 */
function withPious(ctx: Ctx, chanter: UnitState, picked: (UnitState | undefined)[]): UnitState[] {
  const out = picked.filter((t): t is UnitState => !!t);
  for (const t of legalTargetsForSpec(ctx.scenario, ctx.s, chanter, FRIENDLY_COS)) {
    if (out.some((o) => o.id === t.id) || !carries(ctx.scenario, t, PIOUS_VETERAN_ID)) continue;
    ctx.events.push({ t: 'note', text: `Pious Veteran: ${t.name} is an additional target.` });
    out.push(t);
  }
  return out;
}

registerAbility({ id: PIOUS_VETERAN_ID, name: 'Pious Veteran', kind: 'passive', bsdata: true });

/**
 * Curse of Scorched Metal, casting value 7: a visible enemy within 18"; until the start of your
 * next turn, after the first Attack ability it uses, 1 mortal damage on it for each unmodified
 * hit roll of 1 (I233).
 */
registerAbility({
  id: CURSE_OF_SCORCHED_METAL_ID,
  name: 'Curse of Scorched Metal',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: { side: 'enemy', range: 18 },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(
      ctx,
      CURSE_OF_SCORCHED_METAL_ID,
      'Curse of Scorched Metal',
      unit,
      target,
      'startOfNextTurn',
    );
  },
  effectHitOnesMortal: true,
});

/** High Star's Light, casting value 6: +1 Attacks on the target's melee weapons this turn. */
registerAbility({
  id: HIGH_STARS_LIGHT_ID,
  name: "High Star's Light",
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  target: FRIENDLY_COS,
  resolve: ({ ctx, unit, target }) => {
    if (target) lay(ctx, HIGH_STARS_LIGHT_ID, "High Star's Light", unit, target, 'turn');
  },
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && weapon.kind === 'melee'
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

/**
 * Speed of the Twin-tailed Comet, casting value 6, Unlimited: +3" Move this turn for friendly
 * non-WAR MACHINE CITIES OF SIGMAR units wholly within 12" of the caster. Distance alone, like
 * every aura (I223, I233).
 */
registerAbility({
  id: SPEED_OF_THE_COMET_ID,
  name: 'Speed of the Twin-tailed Comet',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  unlimited: true,
  resolve: ({ ctx, unit }) => {
    lay(ctx, SPEED_OF_THE_COMET_ID, 'Speed of the Twin-tailed Comet', unit, unit, 'turn');
    ctx.events.push({
      t: 'note',
      text: `Speed of the Twin-tailed Comet: +3" Move this turn for units wholly within 12" of ${unit.name}.`,
    });
  },
  effectAuraGrants: (eff, unit, scenario, state) => {
    const caster = state.units[eff.sourceUnit];
    if (!caster || caster.status !== 'battlefield' || unit.owner !== eff.owner) return {};
    if (!hasKeyword(scenario, unit, COS) || hasKeyword(scenario, unit, 'WAR MACHINE')) return {};
    const near = unit.id === caster.id || within(scenario, caster, unit);
    return near ? { moveBonus: 3 } : {};
  },
});

/**
 * Holy Aegis, chanting value 3, Unlimited: until the start of your next turn the first damage
 * point allocated to the target each phase is ignored; on 7+ a second target too.
 */
registerAbility({
  id: HOLY_AEGIS_ID,
  name: 'Holy Aegis',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  highChantThreshold: 7,
  highChantSecondTarget: true,
  unlimited: true,
  target: FRIENDLY_COS,
  resolve: ({ ctx, unit, target, secondTarget }) => {
    for (const t of withPious(ctx, unit, [target, secondTarget])) {
      lay(ctx, HOLY_AEGIS_ID, 'Holy Aegis', unit, t, 'startOfNextTurn', {
        ignoreFirstDamage: true,
      });
    }
  },
});

/**
 * Benediction of the High Heavens, chanting value 3: Heal (D3) the target and the chanter; on 7+
 * Heal (D3) the chanter and each visible friendly CITIES OF SIGMAR unit wholly within 12" of it
 * instead, each with its own roll (I233).
 */
registerAbility({
  id: BENEDICTION_ID,
  name: 'Benediction of the High Heavens',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  target: FRIENDLY_COS,
  resolve: ({ ctx, unit, target, roll }) => {
    const units =
      (roll ?? 0) >= 7
        ? [unit, ...unitsOf(ctx.s, unit.owner).filter((t) => near(ctx.scenario, ctx.s, unit, t))]
        : [...withPious(ctx, unit, [target]), unit];
    const seen = new Set<string>();
    for (const t of units) {
      if (!t || seen.has(t.id) || !hasKeyword(ctx.scenario, t, COS) || t.isManifestation) continue;
      seen.add(t.id);
      if (t.status !== 'battlefield' || t.damage <= 0) continue;
      healUnit(ctx, t, rollD3(ctx, unit.owner, `Benediction (${t.name})`), 'Benediction');
    }
  },
});

/**
 * Reckoning of Sinners, chanting value 5: until the start of your next turn, enemy units in combat
 * with the target have a control score of at most 1; on 10+ a second target too.
 */
registerAbility({
  id: RECKONING_OF_SINNERS_ID,
  name: 'Reckoning of Sinners',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 5,
  highChantThreshold: 10,
  highChantSecondTarget: true,
  target: FRIENDLY_COS,
  resolve: ({ ctx, unit, target, secondTarget }) => {
    for (const t of withPious(ctx, unit, [target, secondTarget])) {
      lay(ctx, RECKONING_OF_SINNERS_ID, 'Reckoning of Sinners', unit, t, 'startOfNextTurn');
    }
  },
  effectAuraMaxControlScore: (eff, unit, scenario, state) => {
    const target = state.units[eff.targetUnit];
    if (!target || target.status !== 'battlefield' || unit.owner === eff.owner) return undefined;
    return unitsWithin(scenario, unit, target, 3) ? 1 : undefined;
  },
});

// ─── CS8a: war machine and monster warscroll abilities, first batch ────────────────────

export const MARSHAL_GRIFFON_DAMAGED_ID = '644e-a351-447b-1552';
export const BATTLEMAGE_GRIFFON_DAMAGED_ID = 'e944-5a45-a99-3bce';
export const CONQUEROR_DAMAGED_ID = '5678-54a5-4957-02ea';
export const CANNONADE_DAMAGED_ID = '98a3-ec31-ff23-06ad';
export const STORM_OF_SHEMTEK_IDS = ['590e-ea03-6f45-eb7f', '3d36-c99d-6221-d9fd'];
export const PORTENTS_OF_BATTLE_IDS = ['3e84-9072-f8af-e91d', '2ad4-9e95-8cb8-a74c'];
export const AURA_OF_PROTECTION_IDS = ['e1f4-90e5-462c-541', '492a-3d01-ab36-6409'];
export const MORE_PRESSURE_IDS = ['6224-23ad-e7b2-152c', '321e-760e-c267-6548'];
export const RUNIC_CRUCIBLE_ID = '9494-ad55-d1f4-e146';
export const PIERCING_BLOODROAR_ID = 'fa49-a1dc-a44e-95c4';
export const GHURISH_FEROCITY_ID = '6eb1-8714-3982-1690';
export const DIVISION_COMMANDER_ID = '149d-21e8-ee37-ede';
export const DIRECT_THE_GYROCORPS_ID = 'eed6-7-7562-e58a';
export const INCANDESCENT_INCINERATION_ID = 'f726-3695-c3c0-458c';
export const FLAMES_OF_AQSHY_ID = '18a1-61b5-2577-80dd';
export const INCANDESCENT_ID = 'cos-incandescent';
export const TACTICAL_ACUMEN_ID = '2402-bae6-698b-bd1';
export const GUILD_BOMBS_ID = 'a4-12f1-9264-1ccb';
export const GRUDGEBUSTER_BOMBS_ID = '63ec-904c-b04d-116f';
export const CRUCIBLE_OF_RAGE_ID = '6456-4a7a-d0e4-b3c8';
const DROP_IT_ALL = 'cos-drop-it-all';
const TACTICAL_BOMBING = 'cos-tactical-bombing';
const SPEND_RAGE = 'cos-spend-rage';
const ROLL_FOR_RAGE = 'cos-roll-for-rage';
const MORE_PRESSURE_WHEELS = 'cos-more-pressure-wheels';
const MORE_PRESSURE_GUNS = 'cos-more-pressure-guns';
const TWIN_BEAKS = "Griffon's Razor Claws and Twin Beaks";

for (const [id, weapon] of [
  [MARSHAL_GRIFFON_DAMAGED_ID, "Griffon's Razor Claws and Deadly Beak"],
  [BATTLEMAGE_GRIFFON_DAMAGED_ID, TWIN_BEAKS],
] as const) {
  registerAbility(battleDamaged(id, weapon, 4));
}
for (const id of [CONQUEROR_DAMAGED_ID, CANNONADE_DAMAGED_ID]) {
  registerAbility({
    ...battleDamaged(id, 'Crushing Iron Feet', 3),
    controlFor: (unit) => (unit.damage >= BATTLE_DAMAGED_FROM ? 5 : undefined),
  });
}

/**
 * An arcane manipulation roll of D6, passed on a 3+; +1 for a WIZARD under orders in the
 * Collegiate Exemplars formation (Masters of the Arcane).
 */
function arcane(ctx: Ctx, unit: UnitState, name: string): boolean {
  const die = rollD6(ctx);
  const bonus =
    inFormation(ctx.scenario, unit.owner, MASTERS_OF_THE_ARCANE_ID) &&
    hasKeyword(ctx.scenario, unit, 'WIZARD') &&
    underOrders(ctx.s, unit)
      ? 1
      : 0;
  ctx.events.push({ t: 'roll', player: unit.owner, label: `${name} (3+)`, dice: [die] });
  if (die + bonus < 3) ctx.events.push({ t: 'note', text: `${name} fails (${die + bonus}).` });
  return die + bonus >= 3;
}

const named = (scenario: Scenario, unit: UnitState, ...names: string[]): boolean =>
  names.includes(typeOf(scenario, unit));

/** Visible friendly units wholly within `range` of `unit`, the unit itself included. */
function friendsNear(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
  ok: (t: UnitState) => boolean,
): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (t) =>
      t.status === 'battlefield' &&
      !t.isManifestation &&
      ok(t) &&
      (t.id === unit.id ||
        (unitWhollyWithin(scenario, unit, t, range) && isUnitVisible(scenario, state, unit, t))),
  );
}

interface Cs8Activated {
  ids: readonly string[];
  name: string;
  label: string;
  phase: 'hero' | 'shooting' | 'movement' | 'charge';
  /** Once Per Battle for the unit, not Once Per Turn (Army). */
  perBattle?: boolean;
  /** Up to this many targets, all picked for you (I234); otherwise one target you pick. */
  upTo?: number;
  /** The ability's own choices (More Pressure!), each a separate option. */
  choices?: readonly { choice: string; label: string }[];
  /** Whether a choice can be picked now (Crucible of Rage: a rage die to spend). */
  choiceOk?: (state: GameState, unit: UnitState, choice: string) => boolean;
  targets: (scenario: Scenario, state: GameState, unit: UnitState) => UnitState[];
  use: (ctx: Ctx, unit: UnitState, targets: UnitState[], choice?: string) => void;
}

/** Enemy units without FLY that this unit passed across this turn, after a MOVE this phase. */
function bombTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (unit.moved !== 'normal' && unit.moved !== 'run' && unit.moved !== 'retreat') return [];
  return (unit.passedAcross ?? [])
    .map((id) => state.units[id])
    .filter(
      (e): e is UnitState => !!e && e.status === 'battlefield' && !hasKeyword(scenario, e, 'FLY'),
    );
}

/** A D3 on `target`: on a 2+, that much mortal damage. */
function bomb(ctx: Ctx, unit: UnitState, target: UnitState, name: string): void {
  if (target.status !== 'battlefield') return;
  const d = rollD3(ctx, unit.owner, `${name} (${target.name}, 2+)`);
  if (d >= 2) inflictMortalDamage(ctx, target, d, name);
}

const dropUsedKey = (unit: UnitState): string => `${unit.id}:${DROP_IT_ALL}`;

const CS8_ACTIVATED: Cs8Activated[] = [
  {
    ids: [GUILD_BOMBS_ID],
    name: 'Guild Bombs',
    label: 'Guild Bombs',
    phase: 'movement',
    perBattle: true,
    targets: bombTargets,
    use: (ctx, unit, [target]) => bomb(ctx, unit, target!, 'Guild Bombs'),
  },
  {
    ids: [GRUDGEBUSTER_BOMBS_ID],
    name: 'Grudgebuster Bombs',
    label: 'Grudgebuster Bombs',
    phase: 'movement',
    choices: [
      { choice: TACTICAL_BOMBING, label: 'Grudgebuster Bombs: Tactical Bombing' },
      { choice: DROP_IT_ALL, label: 'Grudgebuster Bombs: Drop It All!' },
    ],
    targets: (scenario, state, unit) =>
      (state.players[unit.owner].usedOncePerBattle ?? []).includes(dropUsedKey(unit))
        ? []
        : bombTargets(scenario, state, unit),
    use: (ctx, unit, [target], choice) => {
      if (choice !== DROP_IT_ALL) {
        bomb(ctx, unit, target!, 'Tactical Bombing');
        return;
      }
      const p = ctx.s.players[unit.owner];
      p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), dropUsedKey(unit)];
      // The units around the target are found before any damage, so a slain model moves nothing.
      const around = ctx.s.unitOrder
        .map((id) => ctx.s.units[id]!)
        .filter(
          (u) =>
            u.id !== target!.id &&
            u.status === 'battlefield' &&
            !u.isManifestation &&
            !profileOf(ctx.scenario, u).isFactionTerrain &&
            !hasKeyword(ctx.scenario, u, 'FLY') &&
            unitsWithin(ctx.scenario, target!, u, 3),
        );
      bomb(ctx, unit, target!, 'Drop It All!');
      bomb(ctx, unit, target!, 'Drop It All!');
      for (const u of around) bomb(ctx, unit, u, 'Drop It All!');
    },
  },
  {
    ids: [CRUCIBLE_OF_RAGE_ID],
    name: 'Crucible of Rage',
    label: 'Crucible of Rage',
    phase: 'hero',
    choices: [
      { choice: SPEND_RAGE, label: 'Crucible of Rage: spend a rage die' },
      { choice: ROLL_FOR_RAGE, label: 'Crucible of Rage: roll (3+)' },
    ],
    choiceOk: (state, unit, choice) =>
      choice !== SPEND_RAGE || (state.players[unit.owner].rageDice ?? 0) > 0,
    targets: (_scenario, _state, unit) => [unit],
    use: (ctx, unit, _targets, choice) => {
      if (choice === SPEND_RAGE) {
        const me = ctx.s.players[unit.owner];
        const them = ctx.s.players[opponent(unit.owner)];
        me.rageDice = Math.max(0, (me.rageDice ?? 0) - 1);
        if ((them.furyLevel ?? 0) < (me.furyLevel ?? 0)) {
          them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
          ctx.events.push({
            t: 'note',
            text: `Crucible of Rage raises the opponent's fury level to ${them.furyLevel}.`,
          });
        }
      } else if (!passes(ctx, unit, 'Crucible of Rage')) {
        return;
      }
      lay(ctx, CRUCIBLE_OF_RAGE_ID, 'Crucible of Rage', unit, unit, 'startOfNextTurn');
      ctx.events.push({
        t: 'note',
        text: `Crucible of Rage: +1 to casting rolls for units wholly within 6" of ${unit.name}.`,
      });
    },
  },
  {
    ids: STORM_OF_SHEMTEK_IDS,
    name: 'Storm of Shemtek',
    label: 'Storm of Shemtek',
    phase: 'shooting',
    targets: (scenario, state, unit) => visibleEnemiesWithin(scenario, state, unit, 12),
    use: (ctx, unit, [target]) => {
      for (let i = 0; i < ctx.s.round && target!.status === 'battlefield'; i++) {
        const d = rollD3(ctx, unit.owner, 'Storm of Shemtek (2+)');
        if (d >= 2) inflictMortalDamage(ctx, target!, d, 'Storm of Shemtek');
      }
    },
  },
  {
    ids: PORTENTS_OF_BATTLE_IDS,
    name: 'Portents of Battle',
    label: 'Portents of Battle (+1 to hit in combat)',
    phase: 'hero',
    targets: (scenario, state, unit) =>
      friendsNear(scenario, state, unit, RANGE, (t) => hasKeyword(scenario, t, COS)),
    use: (ctx, unit, [target]) => {
      if (!passes(ctx, unit, 'Portents of Battle')) return;
      lay(ctx, PORTENTS_OF_BATTLE_IDS[0]!, 'Portents of Battle', unit, target!, 'startOfNextTurn');
    },
  },
  {
    ids: AURA_OF_PROTECTION_IDS,
    name: 'Aura of Protection',
    label: 'Aura of Protection (Ward 6+)',
    phase: 'hero',
    targets: (scenario, state, unit) =>
      friendsNear(scenario, state, unit, RANGE, (t) => hasKeyword(scenario, t, COS)),
    use: (ctx, unit, [target]) => {
      if (!passes(ctx, unit, 'Aura of Protection')) return;
      lay(ctx, AURA_OF_PROTECTION_IDS[0]!, 'Aura of Protection', unit, target!, 'startOfNextTurn');
    },
  },
  {
    ids: [RUNIC_CRUCIBLE_ID],
    name: 'Runic Crucible',
    label: 'Runic Crucible (Crit (Mortal))',
    phase: 'hero',
    targets: (scenario, state, unit) =>
      friendsNear(scenario, state, unit, RANGE, (t) => hasKeyword(scenario, t, 'SIGMARITE')),
    use: (ctx, unit, [target]) => {
      if (!arcane(ctx, unit, 'Runic Crucible')) return;
      lay(ctx, RUNIC_CRUCIBLE_ID, 'Runic Crucible', unit, target!, 'startOfNextTurn');
    },
  },
  {
    ids: [FLAMES_OF_AQSHY_ID],
    name: 'The Flames of Aqshy',
    label: 'The Flames of Aqshy (18" Incineration)',
    phase: 'hero',
    targets: (_scenario, _state, unit) => [unit],
    use: (ctx, unit) => {
      if (!arcane(ctx, unit, 'The Flames of Aqshy')) return;
      lay(ctx, FLAMES_OF_AQSHY_ID, 'The Flames of Aqshy', unit, unit, 'turn');
    },
  },
  {
    ids: [DIRECT_THE_GYROCORPS_ID],
    name: 'Direct the Gyrocorps',
    label: 'Direct the Gyrocorps',
    phase: 'hero',
    upTo: 3,
    targets: (scenario, state, unit) =>
      friendsNear(scenario, state, unit, 18, (t) =>
        named(scenario, t, 'Gyrocopter', 'Gyrobomber'),
      ).filter((t) => t.id !== unit.id),
    use: (ctx, unit, targets) => {
      for (const t of targets) {
        if (!passes(ctx, unit, `Direct the Gyrocorps (${t.name})`)) continue;
        lay(ctx, DIRECT_THE_GYROCORPS_ID, 'Direct the Gyrocorps', unit, t, 'startOfNextTurn');
      }
    },
  },
  {
    ids: [DIVISION_COMMANDER_ID],
    name: 'Division Commander',
    label: 'Division Commander (+1 to hit shooting)',
    phase: 'shooting',
    perBattle: true,
    upTo: 2,
    targets: (scenario, state, unit) =>
      unitsOf(state, unit.owner).filter(
        (t) => t.status === 'battlefield' && named(scenario, t, 'Steam Tank'),
      ),
    use: (ctx, unit, targets) => {
      for (const t of [unit, ...targets]) {
        lay(ctx, DIVISION_COMMANDER_ID, 'Division Commander', unit, t, 'turn');
      }
    },
  },
  {
    ids: MORE_PRESSURE_IDS,
    name: 'More Pressure!',
    label: 'More Pressure!',
    phase: 'hero',
    choices: [
      { choice: MORE_PRESSURE_WHEELS, label: 'More Pressure!: Power the Wheels' },
      { choice: MORE_PRESSURE_GUNS, label: 'More Pressure!: Power the Guns' },
    ],
    targets: (_scenario, _state, unit) => [unit],
    use: (ctx, unit, _targets, choice) => {
      const dice = [rollD6(ctx), rollD6(ctx)];
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'More Pressure!', dice });
      if (dice[0]! + dice[1]! < unit.damage) {
        const d = rollD3(ctx, unit.owner, 'More Pressure! (mortal damage)');
        inflictMortalDamage(ctx, unit, d, 'More Pressure!');
        return;
      }
      const wheels = choice === MORE_PRESSURE_WHEELS;
      const name = wheels ? 'Power the Wheels' : 'Power the Guns';
      lay(
        ctx,
        wheels ? MORE_PRESSURE_WHEELS : MORE_PRESSURE_GUNS,
        name,
        unit,
        unit,
        'startOfNextTurn',
      );
      ctx.events.push({ t: 'note', text: `More Pressure!: ${name} for ${unit.name}.` });
    },
  },
];

/** Once Per Turn (Army) is by ability, whichever warscroll carries it (I234). */
const cs8Key = (def: Cs8Activated, unit: UnitState): string =>
  def.perBattle ? `${unit.id}:${def.ids[0]}` : def.ids[0]!;

function cs8Used(state: GameState, def: Cs8Activated, unit: UnitState): boolean {
  return def.perBattle
    ? (state.players[unit.owner].usedOncePerBattle ?? []).includes(cs8Key(def, unit))
    : armyUsed(state, unit.owner, cs8Key(def, unit));
}

function cs8Targets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
  def: Cs8Activated,
  id: string,
): UnitState[] | null {
  if (!yourPhase(state, unit, decision, def.phase) || !carries(scenario, unit, id)) return null;
  if (cs8Used(state, def, unit)) return null;
  return def.targets(scenario, state, unit);
}

export function cs8aUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  return CS8_ACTIVATED.flatMap((def) =>
    def.ids.flatMap((id): UnitOption[] => {
      const targets = cs8Targets(scenario, state, unit, decision, def, id);
      // Division Commander helps the Commander itself even with no other Steam Tank.
      if (!targets || (targets.length === 0 && !def.perBattle)) return [];
      if (def.upTo) {
        return [{ t: 'ability', abilityId: id, name: def.label, kind: 'activated', targets: [] }];
      }
      if (def.choices) {
        const self = targets.length === 1 && targets[0]!.id === unit.id;
        return def.choices
          .filter((c) => def.choiceOk?.(state, unit, c.choice) ?? true)
          .map((c) => ({
            t: 'ability',
            abilityId: id,
            name: c.label,
            kind: 'activated',
            choice: c.choice,
            targets: self ? [] : targets.map((t) => t.id),
          }));
      }
      if (targets.length === 1 && targets[0]!.id === unit.id) {
        return [{ t: 'ability', abilityId: id, name: def.label, kind: 'activated', targets: [] }];
      }
      return targetedOption(id, def.label, targets);
    }),
  );
}

export function cs8aUseAbility(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  const def = CS8_ACTIVATED.find((d) => d.ids.includes(action.abilityId));
  if (!def) return false;
  const unit = ctx.s.units[action.unit];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const legal = unit
    ? cs8Targets(ctx.scenario, ctx.s, unit, decision, def, action.abilityId)
    : null;
  if (!unit || !legal || (legal.length === 0 && !def.perBattle)) {
    illegal(`${def.name} cannot be used now.`);
  }
  let targets: UnitState[];
  if (def.upTo) {
    targets = [...legal].sort((a, b) => a.id.localeCompare(b.id)).slice(0, def.upTo);
  } else {
    const t = legal.find((u) => u.id === (action.target ?? legal[0]?.id));
    if (!t) illegal(`${def.name} cannot be used on that unit now.`);
    targets = [t];
  }
  if (
    def.choices &&
    !def.choices.some(
      (c) => c.choice === action.choice && (def.choiceOk?.(ctx.s, unit, c.choice) ?? true),
    )
  ) {
    illegal(`Pick an effect for ${def.name}.`);
  }
  if (def.perBattle) {
    const p = ctx.s.players[unit.owner];
    p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), cs8Key(def, unit)];
  } else {
    markArmyUsed(ctx.s, unit.owner, cs8Key(def, unit));
  }
  def.use(ctx, unit, targets, action.choice);
  return true;
}

registerAbility({
  id: PORTENTS_OF_BATTLE_IDS[0]!,
  name: 'Portents of Battle',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.mode === 'fight'
      ? [{ stat: 'hit', value: 1, source: 'Portents of Battle' }]
      : [],
});
registerAbility({
  id: PORTENTS_OF_BATTLE_IDS[1]!,
  name: 'Portents of Battle',
  kind: 'activated',
  bsdata: true,
});

registerAbility({
  id: AURA_OF_PROTECTION_IDS[0]!,
  name: 'Aura of Protection',
  kind: 'activated',
  bsdata: true,
  // Wholly within 12" of the Luminark; distance alone, like every aura (I223, I234).
  effectGrants: (eff, unit, scenario, state) => {
    const source = state.units[eff.sourceUnit];
    if (!source || source.status !== 'battlefield' || unit.id !== eff.targetUnit) return {};
    return unit.id === source.id || within(scenario, source, unit) ? { ward: 6 } : {};
  },
});
registerAbility({
  id: AURA_OF_PROTECTION_IDS[1]!,
  name: 'Aura of Protection',
  kind: 'activated',
  bsdata: true,
});

registerAbility({
  id: RUNIC_CRUCIBLE_ID,
  name: 'Runic Crucible',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit !== unit.id ||
    weapon.kind !== 'melee' ||
    weapon.abilities.some((a) => a.t === 'critMortal')
      ? weapon
      : {
          ...weapon,
          abilities: [...weapon.abilities, { t: 'critMortal' }],
          abilityText: [...weapon.abilityText, 'Crit (Mortal)'],
        },
});

registerAbility({
  id: FLAMES_OF_AQSHY_ID,
  name: 'The Flames of Aqshy',
  kind: 'activated',
  bsdata: true,
});

registerAbility({
  id: DIRECT_THE_GYROCORPS_ID,
  name: 'Direct the Gyrocorps',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: 1, source: 'Direct the Gyrocorps' }]
      : [],
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { moveBonus: 2 } : {}),
});

registerAbility({
  id: DIVISION_COMMANDER_ID,
  name: 'Division Commander',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.mode === 'shoot'
      ? [{ stat: 'hit', value: 1, source: 'Division Commander' }]
      : [],
});

for (const [id, name] of [
  ...STORM_OF_SHEMTEK_IDS.map((id) => [id, 'Storm of Shemtek'] as const),
  ...MORE_PRESSURE_IDS.map((id) => [id, 'More Pressure!'] as const),
]) {
  registerAbility({ id, name, kind: 'activated', bsdata: true });
}
registerAbility({
  id: MORE_PRESSURE_WHEELS,
  name: 'Power the Wheels',
  kind: 'activated',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit ? { runAndShoot: true, runAndCharge: true } : {},
});
registerAbility({
  id: MORE_PRESSURE_GUNS,
  name: 'Power the Guns',
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && weapon.name.trim() === 'Steam Gun'
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 3 } }
      : weapon,
});

/**
 * Incandescent Incineration, casting value 6: a visible enemy within 12" (18" after The Flames of
 * Aqshy this turn). Not incandescent: D3 mortal damage and it becomes incandescent for the
 * battle. Incandescent: 3 damage points with no ward rolls, and it no longer is.
 */
registerAbility({
  id: INCANDESCENT_INCINERATION_ID,
  name: 'Incandescent Incineration',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  target: {
    side: 'enemy',
    range: 18,
    filter: (scenario, state, source, t) =>
      unitsWithin(scenario, source, t, 12) ||
      (state.effects ?? []).some((e) => e.id === FLAMES_OF_AQSHY_ID && e.targetUnit === source.id),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    const lit = (ctx.s.effects ?? []).find(
      (e) => e.id === INCANDESCENT_ID && e.targetUnit === target.id,
    );
    if (lit) {
      ctx.s.effects = (ctx.s.effects ?? []).filter((e) => e !== lit);
      inflictMortalDamage(ctx, target, 3, 'Incandescent Incineration', { noWard: true });
      return;
    }
    inflictMortalDamage(
      ctx,
      target,
      rollD3(ctx, unit.owner, 'Incandescent Incineration'),
      'Incandescent Incineration',
    );
    if (target.status === 'battlefield') {
      addEffect(ctx.s, {
        id: INCANDESCENT_ID,
        name: 'Incandescent',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'battle',
      });
    }
  },
});
registerAbility({ id: INCANDESCENT_ID, name: 'Incandescent', kind: 'activated' });

// Piercing Bloodroar (Marshal on Griffon) and Ghurish Ferocity (Battlemage on Griffon), Once Per
// Turn (Army), Any Combat Phase: offered at the start of the combat phase, like Hurl Them Back!.

function bloodroarOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, PIERCING_BLOODROAR_ID)) return [];
  if (armyUsed(state, unit.owner, PIERCING_BLOODROAR_ID)) return [];
  const foes = combatTargets(scenario, state, unit);
  if (foes.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: PIERCING_BLOODROAR_ID,
      name: 'Piercing Bloodroar (4+: no commands)',
      unit: unit.id,
      cost: 0,
      targets: [],
    },
  ];
}

function ghurishOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, GHURISH_FEROCITY_ID)) return [];
  if (armyUsed(state, unit.owner, GHURISH_FEROCITY_ID)) return [];
  if (!enemiesInCombat(scenario, state, unit).some((e) => hasKeyword(scenario, e, 'MONSTER'))) {
    return [];
  }
  return [
    {
      ability: 'pack',
      abilityId: GHURISH_FEROCITY_ID,
      name: 'Ghurish Ferocity (+1 Damage vs Monsters)',
      unit: unit.id,
      cost: 0,
      targets: [],
    },
  ];
}

export function cs8aCombatOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  return [...bloodroarOption(scenario, state, unit), ...ghurishOption(scenario, state, unit)];
}

export function cs8aUseCombat(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  const unit = ctx.s.units[action.unit];
  if (action.abilityId === PIERCING_BLOODROAR_ID) {
    if (!unit || bloodroarOption(ctx.scenario, ctx.s, unit).length === 0) {
      illegal('Piercing Bloodroar cannot be used now.');
    }
    markArmyUsed(ctx.s, unit.owner, PIERCING_BLOODROAR_ID);
    for (const foe of combatTargets(ctx.scenario, ctx.s, unit).slice(0, 3)) {
      const die = rollD6(ctx);
      ctx.events.push({
        t: 'roll',
        player: unit.owner,
        label: `Piercing Bloodroar (${foe.name}, 4+)`,
        dice: [die],
      });
      if (die < 4) continue;
      lay(ctx, PIERCING_BLOODROAR_ID, 'Piercing Bloodroar', unit, foe, 'turn');
      ctx.events.push({
        t: 'note',
        text: `Piercing Bloodroar: ${foe.name} cannot use commands this turn.`,
      });
    }
    return true;
  }
  if (action.abilityId === GHURISH_FEROCITY_ID) {
    if (!unit || ghurishOption(ctx.scenario, ctx.s, unit).length === 0) {
      illegal('Ghurish Ferocity cannot be used now.');
    }
    markArmyUsed(ctx.s, unit.owner, GHURISH_FEROCITY_ID);
    const die = rollD6(ctx);
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Ghurish Ferocity (2+)', dice: [die] });
    if (die >= 2) lay(ctx, GHURISH_FEROCITY_ID, 'Ghurish Ferocity', unit, unit, 'turn');
    return true;
  }
  return false;
}

registerAbility({
  id: PIERCING_BLOODROAR_ID,
  name: 'Piercing Bloodroar',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { cannotUseCommands: true } : {}),
});

registerAbility({
  id: GHURISH_FEROCITY_ID,
  name: 'Ghurish Ferocity',
  kind: 'activated',
  bsdata: true,
  // The ability names the weapon, so it applies to the Companion weapon too.
  effectModifiers: (eff, sit, scenario) =>
    sit.attacker.id === eff.targetUnit &&
    sit.weapon.name.trim() === TWIN_BEAKS &&
    hasKeyword(scenario, sit.target, 'MONSTER')
      ? [{ stat: 'damage', value: 1, source: 'Ghurish Ferocity', appliesToCompanion: true }]
      : [],
});

/** Tactical Acumen: a Redeploy roll of 1 to 3 counts as 4 for units wholly within 12" (I235). */
registerAbility({
  id: TACTICAL_ACUMEN_ID,
  name: 'Tactical Acumen',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    source.status === 'battlefield' &&
    unit.owner === source.owner &&
    hasKeyword(scenario, unit, COS) &&
    within(scenario, source, unit)
      ? { redeployMinimum: 4 }
      : {},
});

for (const [id, name] of [
  [GUILD_BOMBS_ID, 'Guild Bombs'],
  [GRUDGEBUSTER_BOMBS_ID, 'Grudgebuster Bombs'],
] as const) {
  registerAbility({ id, name, kind: 'activated', bsdata: true, tracksPassedAcross: true });
}

registerAbility({
  id: CRUCIBLE_OF_RAGE_ID,
  name: 'Crucible of Rage',
  kind: 'activated',
  bsdata: true,
  // Wholly within 6" of the Warforger, itself included; distance alone, like every aura (I223).
  effectAuraGrants: (eff, unit, scenario, state) => {
    const source = state.units[eff.sourceUnit];
    if (!source || source.status !== 'battlefield' || unit.owner !== eff.owner) return {};
    if (!hasKeyword(scenario, unit, COS)) return {};
    const near6 =
      unit.id === source.id ||
      (unit.status === 'battlefield' && unitWhollyWithin(scenario, source, unit, 6));
    return near6 ? { castingBonus: 1 } : {};
  },
});

// ─── CS8b: Cogfort heat tokens (Full Charge!, Full Power!, Overheating, Emergency Bellows) ──

export const FULL_CHARGE_ID = '4e71-1c15-438d-85b4';
export const FULL_POWER_ID = '88ee-cf5d-d383-f720';
export const CONQUEROR_OVERHEATING_ID = '9d85-fad5-328f-0e82';
export const CANNONADE_OVERHEATING_ID = 'aad1-f68c-09fc-a9ae';
export const EMERGENCY_BELLOWS_ID = 'db76-e7a6-9847-877d';
export const HEAT_ID = 'cos-heat';
const HEAT_KEY = 'cosHeat';
const CALCULATE_FIRING_ID = 'cos-calculate-firing-solution';
const BREACHING_ASSIST_ID = 'cos-breaching-assist';

interface HeatEffect {
  id: string;
  name: string;
  heat: number;
  expires: 'turn' | 'startOfNextTurn';
}

const FULL_THROTTLE: HeatEffect = {
  id: 'cos-full-throttle',
  name: 'Full Throttle',
  heat: 2,
  expires: 'turn',
};
const GET_US_OUT: HeatEffect = {
  id: 'cos-get-us-out',
  name: 'Get Us Out of Here!',
  heat: 6,
  expires: 'turn',
};

/**
 * The effects each Cogfort can pick (I236).
 */
const HEAT_EFFECTS: Record<string, HeatEffect[]> = {
  [FULL_CHARGE_ID]: [
    { id: BREACHING_ASSIST_ID, name: 'Breaching Assist!', heat: 1, expires: 'turn' },
    FULL_THROTTLE,
    { id: 'cos-repel-boarders', name: 'Repel Boarders!', heat: 3, expires: 'turn' },
    { id: 'cos-disengage-safeties', name: 'Disengage Safeties!', heat: 4, expires: 'turn' },
    GET_US_OUT,
  ],
  [FULL_POWER_ID]: [
    {
      id: 'cos-launch-countermeasures',
      name: 'Launch Countermeasures!',
      heat: 1,
      expires: 'startOfNextTurn',
    },
    FULL_THROTTLE,
    { id: CALCULATE_FIRING_ID, name: 'Calculate Firing Solution!', heat: 3, expires: 'turn' },
    GET_US_OUT,
  ],
};

export const heatOf = (state: GameState, unit: UnitState): number =>
  Number(
    (state.effects ?? []).find((e) => e.id === HEAT_ID && e.targetUnit === unit.id)?.data?.heat ??
      0,
  );

function setHeat(ctx: Ctx, unit: UnitState, heat: number): void {
  ctx.s.effects = (ctx.s.effects ?? []).filter(
    (e) => !(e.id === HEAT_ID && e.targetUnit === unit.id),
  );
  if (heat > 0) {
    addEffect(ctx.s, {
      id: HEAT_ID,
      name: `Heat tokens: ${heat}`,
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'battle',
      data: { heat },
    });
  }
}

function heatOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!yourPhase(state, unit, decision, 'hero')) return [];
  return [FULL_CHARGE_ID, FULL_POWER_ID]
    .filter((id) => carries(scenario, unit, id) && !armyUsed(state, unit.owner, id))
    .map((id) => ({
      t: 'ability',
      abilityId: id,
      name: id === FULL_CHARGE_ID ? 'Full Charge!' : 'Full Power!',
      kind: 'activated',
      targets: [],
    }));
}

export function cs8bUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  return heatOptions(scenario, state, unit, decision);
}

export function cs8bUseAbility(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  if (action.abilityId !== FULL_CHARGE_ID && action.abilityId !== FULL_POWER_ID) return false;
  const unit = ctx.s.units[action.unit];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (
    !unit ||
    !heatOptions(ctx.scenario, ctx.s, unit, decision).some(
      (o) => o.t === 'ability' && o.abilityId === action.abilityId,
    )
  ) {
    illegal('That ability cannot be used now.');
  }
  markArmyUsed(ctx.s, unit.owner, action.abilityId);
  const effects = HEAT_EFFECTS[action.abilityId]!;
  const name = action.abilityId === FULL_CHARGE_ID ? 'Full Charge!' : 'Full Power!';
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player: unit.owner,
    key: HEAT_KEY,
    title: name,
    prompt: `Pick 1 or more effects for ${unit.name}. Each gives it the heat tokens shown.`,
    options: effects.map((e) => ({ id: e.id, label: `${e.name} (${e.heat} heat)` })),
    min: 1,
    max: effects.length,
    defaults: [FULL_THROTTLE.id],
    data: { unit: unit.id, ability: action.abilityId },
  });
  return true;
}

/** Applies the picked effects, adds their heat tokens, then rolls for Overheating. */
export function answerHeat(ctx: Ctx, unitId: string, abilityId: string, ids: string[]): void {
  const unit = ctx.s.units[unitId];
  const effects = HEAT_EFFECTS[abilityId] ?? [];
  const picked = effects.filter((e) => ids.includes(e.id));
  if (!unit || picked.length === 0 || picked.length !== new Set(ids).size) {
    illegal('Pick 1 or more of the effects offered.');
  }
  let heat = heatOf(ctx.s, unit);
  for (const e of picked) {
    lay(ctx, e.id, e.name, unit, unit, e.expires);
    heat += e.heat;
  }
  ctx.events.push({
    t: 'note',
    text: `${unit.name}: ${picked.map((e) => e.name).join(', ')}; ${heat} heat tokens.`,
  });
  // Overheating: one dice per heat token; each 5+ is 1 damage point (no ward) and a token off.
  const overheats =
    carries(ctx.scenario, unit, CONQUEROR_OVERHEATING_ID) ||
    carries(ctx.scenario, unit, CANNONADE_OVERHEATING_ID);
  if (overheats && heat > 0) {
    const dice = Array.from({ length: heat }, () => rollD6(ctx));
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Overheating (5+)', dice });
    const hot = dice.filter((d) => d >= 5).length;
    heat -= hot;
    if (hot > 0)
      inflictMortalDamage(ctx, unit, hot, 'Overheating', { noWard: true, immediate: true });
  }
  setHeat(ctx, unit, heat);
}

/** Emergency Bellows, End of Any Turn: the bearer removes 1 heat token. */
function emergencyBellows(ctx: Ctx, player: PlayerId): void {
  for (const unit of unitsOf(ctx.s, player)) {
    if (unit.status !== 'battlefield' || !carries(ctx.scenario, unit, EMERGENCY_BELLOWS_ID)) {
      continue;
    }
    const heat = heatOf(ctx.s, unit);
    if (heat <= 0) continue;
    setHeat(ctx, unit, heat - 1);
    ctx.events.push({
      t: 'note',
      text: `Emergency Bellows: ${unit.name} removes a heat token (${heat - 1} left).`,
    });
  }
}

for (const [id, name] of [
  [FULL_CHARGE_ID, 'Full Charge!'],
  [FULL_POWER_ID, 'Full Power!'],
  [CONQUEROR_OVERHEATING_ID, 'Overheating'],
  [CANNONADE_OVERHEATING_ID, 'Overheating'],
  [EMERGENCY_BELLOWS_ID, 'Emergency Bellows'],
] as const) {
  registerAbility({ id, name, kind: 'activated', bsdata: true });
}
registerAbility({ id: HEAT_ID, name: 'Heat tokens', kind: 'activated' });

registerAbility({
  id: FULL_THROTTLE.id,
  name: 'Full Throttle',
  kind: 'activated',
  // The Move characteristic is 10" for the rest of the turn.
  effectGrants: (eff, unit, scenario) =>
    unit.id === eff.targetUnit ? { moveBonus: 10 - profileOf(scenario, unit).move } : {},
});
registerAbility({
  id: 'cos-repel-boarders',
  name: 'Repel Boarders!',
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id &&
    (weapon.name.trim() === "Crew's Leadshotters" || weapon.name.trim() === 'Crushing Iron Feet')
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 2 } }
      : weapon,
});
registerAbility({
  id: 'cos-disengage-safeties',
  name: 'Disengage Safeties!',
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && weapon.name.trim() === 'Realmscorcher Flame Cannon'
      ? { ...weapon, attacks: { n: 0, sides: 0, plus: 22 } }
      : weapon,
});
registerAbility({
  id: GET_US_OUT.id,
  name: 'Get Us Out of Here!',
  kind: 'activated',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { retreatAndShoot: true } : {}),
});
registerAbility({
  id: 'cos-launch-countermeasures',
  name: 'Launch Countermeasures!',
  kind: 'activated',
  // Other friendly SIGMARITE units under orders wholly within 12" of the Cogfort (I223).
  effectModifiers: (eff, sit, scenario, state) => {
    const fort = state.units[eff.sourceUnit];
    const t = sit.target;
    if (sit.mode !== 'shoot' || !fort || fort.status !== 'battlefield') return [];
    if (t.owner !== eff.owner || t.id === fort.id || !hasKeyword(scenario, t, 'SIGMARITE')) {
      return [];
    }
    return underOrders(state, t) && within(scenario, fort, t)
      ? [{ stat: 'hit', value: -1, source: 'Launch Countermeasures!' }]
      : [];
  },
});

// ─── CS8c: Special Ammunition, Searing Beam of Light ─────────────────────────────────────────

export const SPECIAL_AMMUNITION_ID = '40ea-2bd3-30ac-511e';
export const SEARING_BEAM_IDS = ['a7df-d760-56f5-6443', '3acd-4979-35ef-2dd9'] as const;
export const NULLSHOT_ID = 'cos-nullshot';
export const HEAVY_SHOT_ID = 'cos-heavy-shot';
export const GRAPESHOT_ID = 'cos-grapeshot';
const GODBREAKER = 'Godbreaker Cannon';
const AMMO: { id: string; name: string }[] = [
  { id: NULLSHOT_ID, name: 'Nullshot' },
  { id: HEAVY_SHOT_ID, name: 'Heavy Shot' },
  { id: GRAPESHOT_ID, name: 'Grapeshot' },
];

/**
 * Special Ammunition is asked for before the Cannonade shoots, in your shooting phase, as the
 * engine has no window right after a Shoot ability is declared (I237). The choice comes first,
 * then the roll, as for More Pressure! (I234).
 */
function ammoOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    !yourPhase(state, unit, decision, 'shooting') ||
    unit.shot ||
    !carries(scenario, unit, SPECIAL_AMMUNITION_ID) ||
    armyUsed(state, unit.owner, SPECIAL_AMMUNITION_ID) ||
    !underOrders(state, unit)
  ) {
    return [];
  }
  return AMMO.map((a) => ({
    t: 'ability',
    abilityId: SPECIAL_AMMUNITION_ID,
    name: `Special Ammunition: ${a.name}`,
    kind: 'activated',
    targets: [],
    choice: a.id,
  }));
}

function canBeam(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  const g = unitGrants(scenario, state, unit);
  return (
    SEARING_BEAM_IDS.some((id) => carries(scenario, unit, id)) &&
    mayShoot(unit, g.runAndShoot, g.retreatAndShoot) &&
    !inCombat(scenario, state, unit)
  );
}

function beamOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!yourPhase(state, unit, decision, 'shooting') || !canBeam(scenario, state, unit)) return [];
  return targetedOption(
    SEARING_BEAM_IDS[0],
    'Searing Beam of Light',
    visibleEnemiesWithin(scenario, state, unit, 24),
  );
}

export function cs8cUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  return [
    ...ammoOptions(scenario, state, unit, decision),
    ...beamOptions(scenario, state, unit, decision),
  ];
}

/**
 * The units the beam passes across, from the centre of the target's model nearest the
 * Luminark to the closest point on the Luminark's base (I237): every visible unit, friendly or
 * enemy, other than the Luminark, whose base the line touches.
 */
export function beamCrosses(
  scenario: Scenario,
  state: GameState,
  luminark: UnitState,
  target: UnitState,
): UnitState[] {
  const own = unitFootprints(scenario, luminark);
  let best: { from: [number, number]; to: [number, number]; gap: number } | null = null;
  for (const i of aliveIndices(target)) {
    const fp = modelFootprint(scenario, target, i);
    for (const o of own) {
      const c = footprintClosestPoints(fp, o);
      if (!best || c.gap < best.gap) {
        best = { from: [fp.cx, fp.cy], to: [c.b[0], c.b[1]], gap: c.gap };
      }
    }
  }
  if (!best) return [target];
  const { from, to } = best;
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.1));
  const points = Array.from({ length: steps + 1 }, (_, k) => ({
    kind: 'circle' as const,
    cx: from[0] + ((to[0] - from[0]) * k) / steps,
    cy: from[1] + ((to[1] - from[1]) * k) / steps,
    r: 0,
  }));
  return Object.values(state.units).filter(
    (u) =>
      u.status === 'battlefield' &&
      u.id !== luminark.id &&
      aliveIndices(u).length > 0 &&
      !profileOf(scenario, u).isFactionTerrain &&
      (u.id === target.id || isUnitVisible(scenario, state, luminark, u)) &&
      unitFootprints(scenario, u).some((fp) => points.some((p) => footprintGap(p, fp) <= 1e-6)),
  );
}

export function cs8cUseAbility(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  const unit = ctx.s.units[action.unit];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (action.abilityId === SPECIAL_AMMUNITION_ID) {
    const pick = AMMO.find((a) => a.id === action.choice);
    if (
      !unit ||
      !pick ||
      !ammoOptions(ctx.scenario, ctx.s, unit, decision).some(
        (o) => o.t === 'ability' && o.choice === pick.id,
      )
    ) {
      illegal('Special Ammunition cannot be used now.');
    }
    markArmyUsed(ctx.s, unit.owner, SPECIAL_AMMUNITION_ID);
    if (passes(ctx, unit, `Special Ammunition: ${pick.name} (3+)`)) {
      lay(ctx, pick.id, pick.name, unit, unit, 'turn');
    }
    return true;
  }
  if (action.abilityId !== SEARING_BEAM_IDS[0]) return false;
  const target = action.targets?.[0] ? ctx.s.units[action.targets[0]] : undefined;
  if (
    !unit ||
    !target ||
    !beamOptions(ctx.scenario, ctx.s, unit, decision).some(
      (o) => o.t === 'ability' && o.targets?.includes(target.id),
    )
  ) {
    illegal('Searing Beam of Light cannot be used now.');
  }
  unit.shot = true;
  const hit = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: 'Searing Beam of Light (2+)',
    dice: [hit],
  });
  if (hit < 2) return true;
  for (const u of beamCrosses(ctx.scenario, ctx.s, unit, target)) {
    inflictMortalDamage(
      ctx,
      u,
      rollD3(ctx, unit.owner, 'Searing Beam of Light'),
      'Searing Beam of Light',
      { immediate: true },
    );
  }
  return true;
}

/** Grapeshot: after the Shoot ability, if every Godbreaker attack targeted one enemy unit. */
function grapeshot(ctx: Ctx, player: PlayerId): void {
  const shots = ctx.events.filter(
    (e): e is Extract<GameEvent, { t: 'attacks' }> =>
      e.t === 'attacks' && e.mode === 'shoot' && e.weapon.trim() === GODBREAKER,
  );
  for (const attacker of new Set(shots.map((e) => e.attacker))) {
    const unit = ctx.s.units[attacker];
    if (!unit || unit.owner !== player) continue;
    const eff = (ctx.s.effects ?? []).find(
      (e) => e.id === GRAPESHOT_ID && e.targetUnit === unit.id,
    );
    if (!eff) continue;
    ctx.s.effects = (ctx.s.effects ?? []).filter((e) => e !== eff);
    const targets = new Set(shots.filter((e) => e.attacker === attacker).map((e) => e.target));
    if (targets.size !== 1) continue;
    const target = ctx.s.units[[...targets][0]!];
    if (!target || isFactionTerrainUnit(ctx.scenario, target)) continue;
    const near = unitsOf(ctx.s, opponent(player)).filter(
      (e) =>
        e.id !== target.id &&
        e.status === 'battlefield' &&
        aliveIndices(e).length > 0 &&
        unitsWithin(ctx.scenario, e, target, 3),
    );
    for (const e of near) {
      inflictMortalDamage(ctx, e, rollD3(ctx, player, 'Grapeshot'), 'Grapeshot', {
        immediate: true,
      });
    }
  }
}

registerAbility({
  id: SPECIAL_AMMUNITION_ID,
  name: 'Special Ammunition',
  kind: 'activated',
  bsdata: true,
});
for (const id of SEARING_BEAM_IDS) {
  registerAbility({ id, name: 'Searing Beam of Light', kind: 'activated', bsdata: true });
}
registerAbility({ id: GRAPESHOT_ID, name: 'Grapeshot', kind: 'activated' });
registerAbility({
  id: NULLSHOT_ID,
  name: 'Nullshot',
  kind: 'activated',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit ? { weaponWardPenalty: { [GODBREAKER]: 1 } } : {},
});
registerAbility({
  id: HEAVY_SHOT_ID,
  name: 'Heavy Shot',
  kind: 'activated',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.weapon.name.trim() === GODBREAKER
      ? [{ stat: 'rend', value: 1, source: 'Heavy Shot' }]
      : [],
});

// ─── CS10a: monsters, Tahlia Vedra and the Darkling Covens ───────────────────────────────────

export const DREADLORD_DAMAGED_ID = '650b-d27b-8a3a-6a9';
export const SORCERESS_DRAGON_DAMAGED_ID = 'a54a-5d5e-a32e-7921';
export const TAHLIA_DAMAGED_ID = '19b1-3b68-557a-23f0';
export const LEAD_FROM_THE_FRONT_ID = '537e-11a5-8592-b785';
export const PARALYSING_VENOM_ID = 'd0cd-c950-586e-dd44';
export const INDISCRIMINATE_SLAUGHTER_ID = '5ef-778e-b78-43b5';
export const SHADOW_OF_BLACK_WINGS_ID = 'b90a-83db-3f89-431d';
export const CRUEL_SACRIFICE_ID = 'ee9f-911b-b02f-dcbb';
export const WORD_OF_PAIN_ID = 'd5c4-3344-ed34-3a3f';
export const IMPOSSIBLE_TO_DESTROY_ID = '88c1-736c-9c99-3ec5';
export const SIX_HEADED_STRIKE_ID = 'f183-fbad-6a6e-27dd';
export const COMMAND_UNDERLINGS_ID = '34e3-2b10-ba1f-34d2';
export const FEED_ON_LIFE_FORCE_ID = 'dfe-3402-3fce-d63f';
export const DARK_SORCERY_ID = '7883-3890-cdaa-e2df';
export const GOADED_AND_WHIPPED_ID = '9fcb-40dd-c4b9-deed';
export const ABYSSAL_HOWL_ID = '0b9d-2620-aa0c-0e4f';
export const DARK_SORCERY_TOKENS_ID = 'cos-dark-sorcery-tokens';

registerAbility(battleDamaged(DREADLORD_DAMAGED_ID, "Black Dragon's Claws", 4));
registerAbility(battleDamaged(SORCERESS_DRAGON_DAMAGED_ID, "Black Dragon's Claws", 4));
registerAbility(battleDamaged(TAHLIA_DAMAGED_ID, "Infernadine's Leonine Jaws", 2));

const isAelf = (scenario: Scenario, u: UnitState): boolean =>
  hasKeyword(scenario, u, COS) && hasKeyword(scenario, u, 'AELF');

CS8_ACTIVATED.push(
  {
    ids: [CRUEL_SACRIFICE_ID],
    name: 'Cruel Sacrifice',
    label: 'Cruel Sacrifice',
    phase: 'hero',
    targets: (scenario, state, unit) =>
      friendsNear(scenario, state, unit, 6, (t) => t.id !== unit.id && isAelf(scenario, t)),
    use: (ctx, unit, [target]) => {
      lay(ctx, CRUEL_SACRIFICE_ID, 'Cruel Sacrifice', unit, unit, 'turn');
      const die = rollD6(ctx);
      ctx.events.push({
        t: 'roll',
        player: unit.owner,
        label: 'Cruel Sacrifice (4+)',
        dice: [die],
      });
      if (die >= 4 && target) {
        const health = profileOf(ctx.scenario, target).health;
        allocateDamage(ctx, target, Math.max(1, health - target.damage), 'Cruel Sacrifice');
      }
    },
  },
  {
    ids: [COMMAND_UNDERLINGS_ID],
    name: 'Command Underlings',
    label: 'Command Underlings',
    phase: 'hero',
    upTo: 3,
    targets: (scenario, state, unit) =>
      unitsOf(state, unit.owner).filter(
        (t) =>
          t.id !== unit.id &&
          !t.isManifestation &&
          isAelf(scenario, t) &&
          hasKeyword(scenario, t, 'INFANTRY') &&
          within(scenario, unit, t),
      ),
    use: (ctx, unit, targets) => {
      for (const t of targets)
        lay(ctx, COMMAND_UNDERLINGS_ID, 'Command Underlings', unit, t, 'turn');
    },
  },
);

interface CombatActivated {
  id: string;
  name: string;
  /** Once Per Battle for the unit. */
  perBattle?: boolean;
  /** No Once Per Turn (Army) limit: once per combat phase for the unit. */
  perUnit?: boolean;
  /** Enemy units to pick from; with none, the ability picks its own targets. */
  targets?: (scenario: Scenario, state: GameState, unit: UnitState) => UnitState[];
  ok?: (scenario: Scenario, state: GameState, unit: UnitState) => boolean;
  use: (ctx: Ctx, unit: UnitState, target?: UnitState) => void;
}

const combatKey = (def: CombatActivated, unit: UnitState): string =>
  def.perBattle || def.perUnit ? `${unit.id}:${def.id}` : def.id;

function combatUsed(state: GameState, unit: UnitState, def: CombatActivated): boolean {
  const p = state.players[unit.owner];
  return def.perBattle
    ? (p.usedOncePerBattle ?? []).includes(combatKey(def, unit))
    : (p.usedOncePerTurn ?? []).includes(combatKey(def, unit));
}

const COMBAT_ACTIVATED: CombatActivated[] = [
  {
    id: LEAD_FROM_THE_FRONT_ID,
    name: 'Lead from the Front',
    perBattle: true,
    ok: (scenario, state, unit) => inCombat(scenario, state, unit),
    use: (ctx, unit) => {
      const targets = friendsNear(
        ctx.scenario,
        ctx.s,
        unit,
        12,
        (t) => t.id !== unit.id && hasKeyword(ctx.scenario, t, 'SIGMARITE'),
      );
      for (const t of targets)
        lay(ctx, LEAD_FROM_THE_FRONT_ID, 'Lead from the Front', unit, t, 'turn');
    },
  },
  {
    id: PARALYSING_VENOM_ID,
    name: 'Paralysing Venom',
    perUnit: true,
    targets: combatTargets,
    use: (ctx, unit, target) => {
      const die = rollD6(ctx);
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Paralysing Venom', dice: [die] });
      if (target && die <= profileOf(ctx.scenario, target).health) {
        lay(ctx, PARALYSING_VENOM_ID, 'Paralysing Venom', unit, target, 'turn');
      }
    },
  },
  {
    id: INDISCRIMINATE_SLAUGHTER_ID,
    name: 'Indiscriminate Slaughter',
    ok: (scenario, state, unit) => slaughterTargets(scenario, state, unit).length > 0,
    use: (ctx, unit) => {
      for (const t of slaughterTargets(ctx.scenario, ctx.s, unit)) {
        const roll = rollD3(ctx, unit.owner, `Indiscriminate Slaughter (${t.name}, 2+)`);
        if (roll >= 2) {
          inflictMortalDamage(ctx, t, roll, 'Indiscriminate Slaughter', { immediate: true });
        }
      }
    },
  },
  {
    id: WORD_OF_PAIN_ID,
    name: 'Word of Pain',
    targets: combatTargets,
    use: (ctx, unit, target) => {
      if (target && passes(ctx, unit, 'Word of Pain (3+)')) {
        lay(ctx, WORD_OF_PAIN_ID, 'Word of Pain', unit, target, 'startOfNextTurn');
      }
    },
  },
  {
    id: SIX_HEADED_STRIKE_ID,
    name: 'Six-headed Strike',
    targets: combatTargets,
    use: (ctx, unit, target) => {
      const dice = Array.from({ length: 6 }, () => rollD6(ctx));
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Six-headed Strike (3+)', dice });
      const hits = dice.filter((d) => d >= 3).length;
      if (target && hits > 0) {
        inflictMortalDamage(ctx, target, hits, 'Six-headed Strike', { immediate: true });
      }
    },
  },
  {
    id: GOADED_AND_WHIPPED_ID,
    name: 'Goaded and Whipped',
    use: (ctx, unit) => lay(ctx, GOADED_AND_WHIPPED_ID, 'Goaded and Whipped', unit, unit, 'turn'),
  },
];

/** Each other unit, friendly or enemy, within this unit's combat range (3"). */
function slaughterTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return Object.values(state.units).filter(
    (u) =>
      u.id !== unit.id &&
      u.status === 'battlefield' &&
      !u.isManifestation &&
      aliveIndices(u).length > 0 &&
      (u.owner !== unit.owner || !profileOf(scenario, u).isFactionTerrain) &&
      unitsWithin(scenario, unit, u, 3),
  );
}

function cs10aCombatOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  def: CombatActivated,
): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, def.id) || combatUsed(state, unit, def)) return [];
  if (def.ok && !def.ok(scenario, state, unit)) return [];
  const targets = def.targets?.(scenario, state, unit);
  if (targets && targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: def.id,
      name: def.name,
      unit: unit.id,
      cost: 0,
      targets: (targets ?? []).map((t) => t.id),
    },
  ];
}

export function cs10aCombatOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  return COMBAT_ACTIVATED.flatMap((def) => cs10aCombatOption(scenario, state, unit, def));
}

export function cs10aUseCombat(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  const def = COMBAT_ACTIVATED.find((d) => d.id === action.abilityId);
  if (!def) return false;
  const unit = ctx.s.units[action.unit];
  const option = unit ? cs10aCombatOption(ctx.scenario, ctx.s, unit, def)[0] : undefined;
  if (!unit || !option) illegal(`${def.name} cannot be used now.`);
  const targets = option.targets ?? [];
  const targetId = targets.length > 0 ? (action.target ?? targets[0]) : undefined;
  if (targetId !== undefined && !targets.includes(targetId)) illegal('Pick a target offered.');
  const p = ctx.s.players[unit.owner];
  if (def.perBattle) p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), combatKey(def, unit)];
  else markArmyUsed(ctx.s, unit.owner, combatKey(def, unit));
  def.use(ctx, unit, targetId ? ctx.s.units[targetId] : undefined);
  return true;
}

/**
 * End of Any Turn: Impossible To Destroy, Feed on Life Force and Abyssal Howl are used for you
 * when they can do something (I238). The first enemy unit in combat, by id, is the target.
 */
function cs10aTurnEnd(ctx: Ctx, player: PlayerId): void {
  for (const unit of unitsOf(ctx.s, player)) {
    if (unit.status !== 'battlefield') continue;
    if (
      carries(ctx.scenario, unit, IMPOSSIBLE_TO_DESTROY_ID) &&
      unit.damage > 0 &&
      !armyUsed(ctx.s, player, IMPOSSIBLE_TO_DESTROY_ID)
    ) {
      markArmyUsed(ctx.s, player, IMPOSSIBLE_TO_DESTROY_ID);
      healUnit(ctx, unit, 6, 'Impossible To Destroy');
    }
    const foe = enemiesInCombat(ctx.scenario, ctx.s, unit).sort((a, b) =>
      a.id < b.id ? -1 : 1,
    )[0];
    if (!foe) continue;
    if (
      carries(ctx.scenario, unit, FEED_ON_LIFE_FORCE_ID) &&
      !armyUsed(ctx.s, player, FEED_ON_LIFE_FORCE_ID)
    ) {
      markArmyUsed(ctx.s, player, FEED_ON_LIFE_FORCE_ID);
      if (rampageSwallowed(ctx, unit)) continue;
      const roll = rollD3(ctx, player, `Feed on Life Force (${foe.name}, 2+)`);
      if (roll >= 2) {
        const r = inflictMortalDamage(ctx, foe, roll, 'Feed on Life Force', { immediate: true });
        if (r.slain > 0) addDarkSorcery(ctx, unit);
      }
    }
    if (
      carries(ctx.scenario, unit, ABYSSAL_HOWL_ID) &&
      !armyUsed(ctx.s, player, ABYSSAL_HOWL_ID) &&
      foe.status === 'battlefield'
    ) {
      markArmyUsed(ctx.s, player, ABYSSAL_HOWL_ID);
      if (!rampageSwallowed(ctx, unit) && passes(ctx, unit, `Abyssal Howl (${foe.name}, 3+)`)) {
        lay(ctx, ABYSSAL_HOWL_ID, 'Abyssal Howl', unit, foe, 'turn');
      }
    }
  }
}

export const darkSorceryTokens = (state: GameState, unit: UnitState): number =>
  Number(
    (state.effects ?? []).find((e) => e.id === DARK_SORCERY_TOKENS_ID && e.targetUnit === unit.id)
      ?.data?.tokens ?? 0,
  );

function addDarkSorcery(ctx: Ctx, unit: UnitState): void {
  const tokens = Math.min(3, darkSorceryTokens(ctx.s, unit) + 1);
  ctx.s.effects = (ctx.s.effects ?? []).filter(
    (e) => !(e.id === DARK_SORCERY_TOKENS_ID && e.targetUnit === unit.id),
  );
  addEffect(ctx.s, {
    id: DARK_SORCERY_TOKENS_ID,
    name: `Dark sorcery tokens: ${tokens}`,
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'battle',
    data: { tokens },
  });
}

for (const [id, name] of [
  [LEAD_FROM_THE_FRONT_ID, 'Lead from the Front'],
  [PARALYSING_VENOM_ID, 'Paralysing Venom'],
  [INDISCRIMINATE_SLAUGHTER_ID, 'Indiscriminate Slaughter'],
  [WORD_OF_PAIN_ID, 'Word of Pain'],
  [SIX_HEADED_STRIKE_ID, 'Six-headed Strike'],
  [GOADED_AND_WHIPPED_ID, 'Goaded and Whipped'],
  [CRUEL_SACRIFICE_ID, 'Cruel Sacrifice'],
  [COMMAND_UNDERLINGS_ID, 'Command Underlings'],
  [IMPOSSIBLE_TO_DESTROY_ID, 'Impossible To Destroy'],
  [FEED_ON_LIFE_FORCE_ID, 'Feed on Life Force'],
  [ABYSSAL_HOWL_ID, 'Abyssal Howl'],
  [DARK_SORCERY_ID, 'Dark Sorcery'],
] as const) {
  if (getAbility(id)) continue;
  registerAbility({ id, name, kind: 'activated', bsdata: true });
}

// Effects of the abilities above, keyed by the ability id the effect carries.
const reg = (
  id: string,
  extra: Omit<Parameters<typeof registerAbility>[0], 'id' | 'name' | 'kind'>,
) => registerAbility({ ...getAbility(id)!, ...extra });

reg(LEAD_FROM_THE_FRONT_ID, {
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [
          { stat: 'hit', value: 1, source: 'Lead from the Front' },
          { stat: 'wound', value: 1, source: 'Lead from the Front' },
        ]
      : [],
});
reg(PARALYSING_VENOM_ID, {
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [{ stat: 'wound', value: -1, source: 'Paralysing Venom' }]
      : [],
});
reg(WORD_OF_PAIN_ID, {
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [
          { stat: 'hit', value: -1, source: 'Word of Pain' },
          { stat: 'wound', value: -1, source: 'Word of Pain' },
        ]
      : [],
});
reg(GOADED_AND_WHIPPED_ID, {
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id &&
    weapon.kind === 'melee' &&
    weapon.abilities.some((a) => a.t === 'companion')
      ? {
          ...weapon,
          attacks: {
            ...weapon.attacks,
            n: weapon.attacks.n * 2,
            plus: weapon.attacks.plus * 2,
          },
        }
      : weapon,
});
reg(CRUEL_SACRIFICE_ID, {
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { castingBonus: 1 } : {}),
});
reg(COMMAND_UNDERLINGS_ID, {
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { moveBonus: 3 } : {}),
});
reg(ABYSSAL_HOWL_ID, {
  effectMaxControlScore: (eff, unit) => (unit.id === eff.targetUnit ? 1 : undefined),
});
registerAbility({
  id: DARK_SORCERY_TOKENS_ID,
  name: 'Dark sorcery tokens',
  kind: 'activated',
  // Dark Sorcery: +1 to casting rolls for each token.
  effectGrants: (eff, unit, scenario) =>
    unit.id === eff.targetUnit && carries(scenario, unit, DARK_SORCERY_ID)
      ? { castingBonus: Number(eff.data?.tokens ?? 0) }
      : {},
});
registerAbility({
  id: SHADOW_OF_BLACK_WINGS_ID,
  name: 'Under the Shadow of Black Wings',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    source.status === 'battlefield' &&
    unit.owner === source.owner &&
    hasKeyword(scenario, unit, COS) &&
    hasKeyword(scenario, unit, 'AELF') &&
    hasKeyword(scenario, unit, 'CAVALRY') &&
    within(scenario, source, unit)
      ? { chargeRollModifier: 1 }
      : {},
});

// ─── CS10b: the rest of the Darkling Covens ──────────────────────────────────────────────────

export const STEEL_AND_SORCERY_ID = 'fc1c-a4bf-aef4-7514';
export const HIDDEN_MURDERER_ID = '6fb9-29a3-16c5-2851';
export const IN_FOR_THE_KILL_ID = '35d1-d1c0-3364-d5da';
export const IRON_TIPPED_BOLTS_ID = '6b8c-ca35-d898-5d86';
export const BESTIAL_INSTINCTS_ID = '1017-ea7d-e224-1a96';
export const MERCILESS_CONQUERORS_ID = '8df-c63e-2224-9798';
export const COVEN_GUARD_ID = 'd41d-3e44-4917-1095';
export const SOW_HAVOC_ID = '21b3-c72b-7455-2c76';
export const SEVERING_STRIKE_ID = 'e76c-cdd0-eb05-9ae1';
export const PRIZE_SPECIMENS_ID = 'e867-d4c3-7101-bc1d';

const selfIf = (ok: boolean, unit: UnitState): UnitState[] => (ok ? [unit] : []);

CS8_ACTIVATED.push(
  {
    ids: [IRON_TIPPED_BOLTS_ID],
    name: 'Storm of Iron-tipped Bolts',
    label: 'Storm of Iron-tipped Bolts',
    phase: 'shooting',
    targets: (_scenario, _state, unit) => selfIf(!unit.moved && !unit.setUpThisTurn, unit),
    use: (ctx, unit) =>
      lay(ctx, IRON_TIPPED_BOLTS_ID, 'Storm of Iron-tipped Bolts', unit, unit, 'turn'),
  },
  {
    ids: [PRIZE_SPECIMENS_ID],
    name: 'Prize Specimens',
    label: 'Prize Specimens',
    phase: 'shooting',
    targets: (_scenario, _state, unit) => [unit],
    use: (ctx, unit) => lay(ctx, PRIZE_SPECIMENS_ID, 'Prize Specimens', unit, unit, 'turn'),
  },
);

/** Enemy units in combat with `unit` that had damage points allocated this phase. */
const bloodied = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  enemiesInCombat(scenario, state, unit).some((e) =>
    (state.damagedInPhases?.[e.id] ?? []).includes(state.phase),
  );

/** Whether `unit` contests an objective its player does not control. */
function contestsUncontrolled(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return state.objectives.some(
    (o) =>
      o.controller !== unit.owner &&
      unit.models.some(
        (m, i) => m.alive && contestedObjective(scenario, unit, i, state)?.id === o.id,
      ),
  );
}

COMBAT_ACTIVATED.push(
  {
    id: IN_FOR_THE_KILL_ID,
    name: 'In for the Kill',
    ok: (_scenario, _state, unit) => unit.charged,
    use: (ctx, unit) => lay(ctx, IN_FOR_THE_KILL_ID, 'In for the Kill', unit, unit, 'turn'),
  },
  {
    id: BESTIAL_INSTINCTS_ID,
    name: 'Bestial Instincts',
    ok: bloodied,
    use: (ctx, unit) => lay(ctx, BESTIAL_INSTINCTS_ID, 'Bestial Instincts', unit, unit, 'turn'),
  },
  {
    id: MERCILESS_CONQUERORS_ID,
    name: 'Merciless Conquerors',
    ok: contestsUncontrolled,
    use: (ctx, unit) =>
      lay(ctx, MERCILESS_CONQUERORS_ID, 'Merciless Conquerors', unit, unit, 'turn'),
  },
  {
    id: COVEN_GUARD_ID,
    name: 'Coven Guard',
    ok: (_scenario, _state, unit) => !unit.charged,
    use: (ctx, unit) => lay(ctx, COVEN_GUARD_ID, 'Coven Guard', unit, unit, 'turn'),
  },
  {
    id: SEVERING_STRIKE_ID,
    name: 'Severing Strike',
    ok: (_scenario, _state, unit) => unit.charged,
    use: (ctx, unit) => lay(ctx, SEVERING_STRIKE_ID, 'Severing Strike', unit, unit, 'turn'),
  },
);

/** Sow Havoc, End of Any Turn: used for you on the first enemy unit in combat (I239). */
function sowHavoc(ctx: Ctx, player: PlayerId): void {
  for (const unit of unitsOf(ctx.s, player)) {
    if (unit.status !== 'battlefield' || !carries(ctx.scenario, unit, SOW_HAVOC_ID)) continue;
    if (armyUsed(ctx.s, player, SOW_HAVOC_ID)) return;
    const foe = enemiesInCombat(ctx.scenario, ctx.s, unit).sort((a, b) =>
      a.id < b.id ? -1 : 1,
    )[0];
    if (!foe) continue;
    markArmyUsed(ctx.s, player, SOW_HAVOC_ID);
    if (passes(ctx, unit, `Sow Havoc (${foe.name}, 3+)`)) {
      const dmg = rollD3(ctx, player, 'Sow Havoc');
      inflictMortalDamage(ctx, foe, dmg, 'Sow Havoc', { immediate: true });
      askSowRetreat(ctx, unit);
    }
  }
}

const selfEffect = (eff: { targetUnit?: string }, unit: UnitState): boolean =>
  unit.id === eff.targetUnit;

for (const [id, name] of [
  [IN_FOR_THE_KILL_ID, 'In for the Kill'],
  [BESTIAL_INSTINCTS_ID, 'Bestial Instincts'],
  [MERCILESS_CONQUERORS_ID, 'Merciless Conquerors'],
  [COVEN_GUARD_ID, 'Coven Guard'],
  [SEVERING_STRIKE_ID, 'Severing Strike'],
  [IRON_TIPPED_BOLTS_ID, 'Storm of Iron-tipped Bolts'],
  [PRIZE_SPECIMENS_ID, 'Prize Specimens'],
  [SOW_HAVOC_ID, 'Sow Havoc'],
] as const) {
  registerAbility({ id, name, kind: 'activated', bsdata: true });
}

reg(IN_FOR_THE_KILL_ID, {
  effectGrants: (eff, unit) => (selfEffect(eff, unit) ? { keywords: ['STRIKE-FIRST'] } : {}),
});
reg(COVEN_GUARD_ID, {
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit ? [{ stat: 'wound', value: 1, source: 'Coven Guard' }] : [],
});
reg(PRIZE_SPECIMENS_ID, {
  effectModifiers: (eff, sit, scenario) =>
    sit.attacker.id === eff.targetUnit &&
    sit.mode === 'shoot' &&
    hasKeyword(scenario, sit.target, 'MONSTER')
      ? [
          { stat: 'hit', value: 1, source: 'Prize Specimens' },
          { stat: 'wound', value: 1, source: 'Prize Specimens' },
        ]
      : [],
});
const plusAttacks = (weapon: Weapon, n: number): Weapon => ({
  ...weapon,
  attacks: { ...weapon.attacks, plus: weapon.attacks.plus + n },
});
reg(IRON_TIPPED_BOLTS_ID, {
  effectWeaponFor: (eff, unit, weapon) =>
    selfEffect(eff, unit) && weapon.name.trim().startsWith('Master-crafted Repeater Crossbow')
      ? plusAttacks(weapon, 1)
      : weapon,
});
reg(BESTIAL_INSTINCTS_ID, {
  effectWeaponFor: (eff, unit, weapon) =>
    selfEffect(eff, unit) && weapon.name.trim() === "Drakespawn's Ferocious Jaws"
      ? plusAttacks(weapon, 1)
      : weapon,
});
reg(MERCILESS_CONQUERORS_ID, {
  effectWeaponFor: (eff, unit, weapon) =>
    selfEffect(eff, unit) && weapon.kind === 'melee' ? plusAttacks(weapon, 1) : weapon,
});
reg(SEVERING_STRIKE_ID, {
  effectWeaponFor: (eff, unit, weapon) =>
    selfEffect(eff, unit) &&
    weapon.kind === 'melee' &&
    !weapon.abilities.some((a) => a.t === 'critMortal')
      ? { ...weapon, abilities: [...weapon.abilities, { t: 'critMortal' }] }
      : weapon,
});

registerAbility({
  id: STEEL_AND_SORCERY_ID,
  name: 'Steel and Sorcery',
  kind: 'passive',
  bsdata: true,
  // Geometry only, no visibility (I223).
  auraGrants: (source, unit, scenario, state) => {
    if (source.status !== 'battlefield' || unit.owner !== source.owner) return {};
    const guarded = (h: UnitState) =>
      h.status === 'battlefield' &&
      h.id !== source.id &&
      hasKeyword(scenario, h, COS) &&
      hasKeyword(scenario, h, 'AELF') &&
      hasKeyword(scenario, h, 'INFANTRY') &&
      hasKeyword(scenario, h, 'HERO') &&
      unitWhollyWithin(scenario, source, h, 3);
    if (unit.id === source.id) {
      return unitsOf(state, unit.owner).some(guarded) ? { ward: 5 } : {};
    }
    return guarded(unit) ? { ward: 5 } : {};
  },
});

registerAbility({
  id: HIDDEN_MURDERER_ID,
  name: 'Hidden Murderer',
  kind: 'passive',
  bsdata: true,
  // Not visible to enemy units: they cannot pick it to shoot, attack or for a spell (I239).
  passiveGrants: (unit, scenario, state) => {
    if (unit.status !== 'battlefield') return {};
    const screened = unitsOf(state, unit.owner).some(
      (f) =>
        f.id !== unit.id &&
        f.status === 'battlefield' &&
        hasKeyword(scenario, f, 'INFANTRY') &&
        f.models.filter((m) => m.alive).length >= 5 &&
        unitsWithin(scenario, unit, f, 3),
    );
    const exposed = unitsOf(state, opponent(unit.owner)).some(
      (e) => e.status === 'battlefield' && !e.isManifestation && unitsWithin(scenario, unit, e, 3),
    );
    return screened && !exposed
      ? { notTargetableByEnemyAttacks: true, notTargetableByEnemyShootingOrSpells: true }
      : {};
  },
});

// ─── CS9a: Freeguild and Devoted warscroll abilities ───────────────────────────────────

export const FORTIFIED_POSITION_ID = '9a99-6613-4950-9725';
export const BLACKPOWDER_SQUIRE_ID = '2214-ac5-b7da-48db';
export const GLORIOUS_MARTYRS_ID = 'e283-1b5c-f063-7bbe';
export const NOT_ONE_STEP_BACK_ID = '9995-6b0e-9171-90a3';
export const BREAK_THEM_ID = 'ccc8-16f8-f643-24bd';
export const AGGRESSIVE_DEFENDERS_ID = '9d6f-bfcc-2fcf-8f91';
export const OPEN_THE_GATES_ID = 'a0f1-03ef-6a56-5862';
export const CINDERS_AND_ASHES_ID = 'b8f0-9e29-abce-6515';
export const PATER_FILIUS_ID = '2288-e899-d70f-8856';
export const CRACKLING_WITH_FAITH_ID = 'cc19-4eab-a306-e92d';
export const BOLT_FROM_THE_BLUE_ID = 'e4fe-770f-7c25-5bc8';
export const STEEL_OF_HELM_ID = '39c2-986b-b2ea-3032';

/** Fortified Position (Fusiliers): under orders, Shoot in Combat and -1 Rend against it. */
registerAbility({
  id: FORTIFIED_POSITION_ID,
  name: 'Fortified Position',
  kind: 'passive',
  bsdata: true,
  weaponFor: (unit, weapon, _scenario, state) =>
    weapon.kind === 'ranged' &&
    underOrders(state, unit) &&
    !weapon.abilities.some((a) => a.t === 'shootInCombat')
      ? { ...weapon, abilities: [...weapon.abilities, { t: 'shootInCombat' }] }
      : weapon,
  defenceModifiers: (self, sit, _scenario, state) =>
    sit.target.id === self.id && underOrders(state, self)
      ? [{ stat: 'rend', value: -1, source: 'Fortified Position' }]
      : [],
});

/** Glorious Martyrs (Flagellants): +1 to wound in combat while a Sigmarite Priest is close. */
registerAbility({
  id: GLORIOUS_MARTYRS_ID,
  name: 'Glorious Martyrs',
  kind: 'passive',
  bsdata: true,
  offenceModifiers: (self, sit, scenario, state) =>
    sit.mode === 'fight' &&
    unitsOf(state, self.owner).some(
      (p) =>
        p.id !== self.id &&
        p.status === 'battlefield' &&
        hasKeyword(scenario, p, 'SIGMARITE') &&
        (hasKeyword(scenario, p, 'PRIEST') || priestLevelOf(scenario, p) > 0) &&
        unitWhollyWithin(scenario, self, p, 3),
    )
      ? [{ stat: 'wound', value: 1, source: 'Glorious Martyrs' }]
      : [],
});

/** Not One Step Back (Gallants): +1 Attacks and Damage in melee when it has not charged. */
registerAbility({
  id: NOT_ONE_STEP_BACK_ID,
  name: 'Not One Step Back',
  kind: 'passive',
  bsdata: true,
  weaponFor: (unit, weapon) =>
    weapon.kind === 'melee' && !unit.charged
      ? {
          ...weapon,
          attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 },
          damage: { ...weapon.damage, plus: weapon.damage.plus + 1 },
        }
      : weapon,
});

registerAbility({
  id: BREAK_THEM_ID,
  name: 'Break Them Upon the Walls',
  kind: 'passive',
  bsdata: true,
});

/**
 * Break Them Upon the Walls: melee attacks of other friendly Sigmarite units wholly within 12" of
 * a Freeguild Gallants unit under orders get +1 Rend against a target that charged (I240).
 */
function breakThemUponTheWalls(sit: AttackSituation, scenario: Scenario, state: GameState) {
  const { attacker, target } = sit;
  if (sit.mode !== 'fight' || !target.charged) return [];
  if (!hasKeyword(scenario, attacker, 'SIGMARITE') || !hasKeyword(scenario, attacker, COS))
    return [];
  if (carries(scenario, attacker, BREAK_THEM_ID)) return [];
  const walls = unitsOf(state, attacker.owner).some(
    (g) =>
      g.status === 'battlefield' &&
      carries(scenario, g, BREAK_THEM_ID) &&
      underOrders(state, g) &&
      unitWhollyWithin(scenario, g, attacker, RANGE),
  );
  return walls ? [{ stat: 'rend' as const, value: 1, source: 'Break Them Upon the Walls' }] : [];
}
reg(FORM_UP_ID, { battleTraitModifiers: breakThemUponTheWalls });

/** Pater Filius (Brethren of the Bolt): Priest (1) while Pater Filius, the champion, lives. */
const paterAlive = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' &&
  profileOf(scenario, unit).models.some((m, i) => m.champion && unit.models[i]?.alive);

registerAbility({
  id: PATER_FILIUS_ID,
  name: 'Pater Filius',
  kind: 'passive',
  bsdata: true,
  priestLevel: (unit, scenario) => (paterAlive(scenario, unit) ? 1 : 0),
  passiveGrants: (unit, scenario) => (paterAlive(scenario, unit) ? { keywords: ['PRIEST'] } : {}),
});

/**
 * Bolt from the Blue, chanting value 5: Ward (5+) for the rest of the turn, and D3 mortal damage
 * (3 on 10+) on the closest visible enemy unit within 12", picked for you (I240).
 */
registerAbility({
  id: BOLT_FROM_THE_BLUE_ID,
  name: 'Bolt from the Blue',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 5,
  resolve: ({ ctx, unit, roll }) => {
    lay(ctx, BOLT_FROM_THE_BLUE_ID, 'Bolt from the Blue', unit, unit, 'turn');
    const target = visibleEnemiesWithin(ctx.scenario, ctx.s, unit, 12)
      .map((e) => ({ e, gap: unitDistance(ctx.scenario, unit, e) }))
      .sort((a, b) => a.gap - b.gap || (a.e.id < b.e.id ? -1 : 1))[0]?.e;
    if (!target) return;
    const dmg = (roll ?? 0) >= 10 ? 3 : rollD3(ctx, unit.owner, 'Bolt from the Blue');
    inflictMortalDamage(ctx, target, dmg, 'Bolt from the Blue', { immediate: true });
  },
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { ward: 5 } : {}),
});

/**
 * Crackling with Faith: after this unit fights, each critical hit inflicts 1 mortal damage on
 * another enemy unit within 6" that was not that attack's target, the first by id (I240).
 */
function cracklingWithFaith(ctx: Ctx, player: PlayerId): void {
  const fights = ctx.events.filter(
    (e): e is Extract<GameEvent, { t: 'attacks' }> =>
      e.t === 'attacks' && e.mode === 'fight' && e.crits > 0,
  );
  for (const ev of fights) {
    const unit = ctx.s.units[ev.attacker];
    if (!unit || unit.owner !== player || !carries(ctx.scenario, unit, CRACKLING_WITH_FAITH_ID))
      continue;
    for (let i = 0; i < ev.crits; i++) {
      const other = unitsOf(ctx.s, opponent(player))
        .filter(
          (e) =>
            e.id !== ev.target &&
            e.status === 'battlefield' &&
            !e.isManifestation &&
            aliveIndices(e).length > 0 &&
            unitsWithin(ctx.scenario, unit, e, 6),
        )
        .sort((a, b) => (a.id < b.id ? -1 : 1))[0];
      if (!other) break;
      inflictMortalDamage(ctx, other, 1, 'Crackling with Faith', { immediate: true });
    }
  }
}

/** The Cindergout is the first model of a Freeguild Grenadiers unit (I240). */
const cindergoutAlive = (unit: UnitState): boolean => unit.models[0]?.alive === true;

/** Enemy units contesting objective `id`. */
const contesting = (scenario: Scenario, state: GameState, player: PlayerId, id: string) =>
  unitsOf(state, opponent(player)).filter(
    (e) =>
      e.status === 'battlefield' &&
      e.models.some((m, i) => m.alive && contestedObjective(scenario, e, i, state)?.id === id),
  );

/**
 * Cinders and Ashes, End of Any Turn: used for you on the objective this unit contests with the
 * most enemy units contesting it; terrain features are not picked (I240).
 */
function cindersAndAshes(ctx: Ctx, player: PlayerId): void {
  if (armyUsed(ctx.s, player, CINDERS_AND_ASHES_ID)) return;
  for (const unit of unitsOf(ctx.s, player)) {
    if (unit.status !== 'battlefield' || !carries(ctx.scenario, unit, CINDERS_AND_ASHES_ID))
      continue;
    if (!cindergoutAlive(unit)) continue;
    const ids = new Set(
      unit.models.flatMap((m, i) =>
        m.alive ? [contestedObjective(ctx.scenario, unit, i, ctx.s)?.id].filter(Boolean) : [],
      ) as string[],
    );
    // Terrain features the unit contests, each with the enemy units contesting it (I258).
    const terrains = ctx.scenario.battlefield.terrain
      .filter((t) => unitContestsTerrain(ctx.scenario, unit, t))
      .map((t) =>
        unitsOf(ctx.s, opponent(player)).filter((e) => unitContestsTerrain(ctx.scenario, e, t)),
      );
    const best = [
      ...[...ids].map((id) => contesting(ctx.scenario, ctx.s, player, id)),
      ...terrains,
    ].sort((a, b) => b.length - a.length)[0];
    if (!best || best.length === 0) continue;
    markArmyUsed(ctx.s, player, CINDERS_AND_ASHES_ID);
    for (const e of best) {
      const roll = rollD3(ctx, player, `Cinders and Ashes (${e.name}, 2+)`);
      if (roll >= 2) inflictMortalDamage(ctx, e, roll, 'Cinders and Ashes', { immediate: true });
    }
    return;
  }
}

const BLACKPOWDER_USED = (unit: UnitState): string => `${unit.id}:${BLACKPOWDER_SQUIRE_ID}`;

CS8_ACTIVATED.push(
  {
    ids: [BLACKPOWDER_SQUIRE_ID],
    name: 'Blackpowder Squire',
    label: 'Blackpowder Squire',
    phase: 'shooting',
    targets: (scenario, state, unit) =>
      selfIf(
        !unit.shot &&
          inCombat(scenario, state, unit) &&
          !(state.players[unit.owner].usedOncePerBattle ?? []).includes(BLACKPOWDER_USED(unit)),
        unit,
      ),
    use: (ctx, unit) => {
      const p = ctx.s.players[unit.owner];
      p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), BLACKPOWDER_USED(unit)];
      lay(ctx, BLACKPOWDER_SQUIRE_ID, 'Blackpowder Squire', unit, unit, 'turn');
    },
  },
  {
    ids: [AGGRESSIVE_DEFENDERS_ID],
    name: 'Aggressive Defenders',
    label: 'Aggressive Defenders',
    phase: 'movement',
    upTo: 3,
    targets: (scenario, state, unit) => {
      const foes = enemiesInCombat(scenario, state, unit);
      return unitsOf(state, unit.owner).filter(
        (t) =>
          t.id !== unit.id &&
          t.status === 'battlefield' &&
          !t.isManifestation &&
          hasKeyword(scenario, t, 'SIGMARITE') &&
          enemiesInCombat(scenario, state, t).some((e) => foes.some((f) => f.id === e.id)),
      );
    },
    use: (ctx, unit, targets) => {
      for (const t of targets)
        lay(ctx, AGGRESSIVE_DEFENDERS_ID, 'Aggressive Defenders', unit, t, 'turn');
    },
  },
  {
    ids: [OPEN_THE_GATES_ID],
    name: 'Open the Gates!',
    label: 'Open the Gates!',
    phase: 'charge',
    targets: (scenario, state, unit) =>
      unitsOf(state, unit.owner).filter(
        (t) =>
          !t.isManifestation &&
          !t.charged &&
          hasKeyword(scenario, t, COS) &&
          !hasKeyword(scenario, t, 'WAR MACHINE') &&
          within(scenario, unit, t) &&
          isUnitVisible(scenario, state, unit, t),
      ),
    use: (ctx, unit, [t]) => {
      if (t) lay(ctx, OPEN_THE_GATES_ID, 'Open the Gates!', unit, t, 'turn');
    },
  },
);

COMBAT_ACTIVATED.push({
  id: STEEL_OF_HELM_ID,
  name: 'Steel of Helm and Heart',
  ok: (_scenario, _state, unit) => aliveIndices(unit).length >= 5,
  targets: combatTargets,
  use: (ctx, unit, target) => {
    if (!target) return;
    let ok = underOrders(ctx.s, unit);
    if (!ok) {
      const die = rollD6(ctx);
      const monster = hasKeyword(ctx.scenario, target, 'MONSTER') ? 1 : 0;
      ctx.events.push({
        t: 'roll',
        player: unit.owner,
        label: `Steel of Helm and Heart (${target.name}, 4+)`,
        dice: [die],
      });
      ok = die - monster >= 4;
    }
    // The target is the unit forced to fight this one; the effect sits on it (I240).
    if (ok) lay(ctx, STEEL_OF_HELM_ID, 'Steel of Helm and Heart', unit, target, 'turn');
  },
});

for (const [id, name] of [
  [BLACKPOWDER_SQUIRE_ID, 'Blackpowder Squire'],
  [AGGRESSIVE_DEFENDERS_ID, 'Aggressive Defenders'],
  [OPEN_THE_GATES_ID, 'Open the Gates!'],
  [CINDERS_AND_ASHES_ID, 'Cinders and Ashes'],
  [CRACKLING_WITH_FAITH_ID, 'Crackling with Faith'],
  [STEEL_OF_HELM_ID, 'Steel of Helm and Heart'],
] as const) {
  registerAbility({ id, name, kind: 'activated', bsdata: true });
}
reg(BLACKPOWDER_SQUIRE_ID, {
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && weapon.kind === 'ranged'
      ? { ...weapon, rend: weapon.rend + 1 }
      : weapon,
});
reg(AGGRESSIVE_DEFENDERS_ID, {
  effectGrants: (eff, unit) =>
    selfEffect(eff, unit)
      ? { retreatAndShoot: true, retreatAndCharge: true, noRetreatDamage: true }
      : {},
});
reg(OPEN_THE_GATES_ID, {
  effectGrants: (eff, unit) => (selfEffect(eff, unit) ? { chargeRollModifier: 2 } : {}),
});
reg(STEEL_OF_HELM_ID, {
  effectForcedFightTarget: (eff, attacker, scenario, state) => {
    const helms = state.units[eff.sourceUnit];
    return eff.targetUnit === attacker.id &&
      helms?.status === 'battlefield' &&
      unitsWithin(scenario, attacker, helms, 3)
      ? helms.id
      : undefined;
  },
});

// ─── CS9b: Duardin and Devoted warscroll abilities ─────────────────────────────────────

export const OATHSWORN_ID = '113d-37a8-29ee-d117';
export const GROMRIL_SHIELDWALL_ID = 'b3cc-aaa3-2bbc-adb';
export const CINDERBLAST_BOMB_ID = '2459-ce75-84d5-99b6';
export const STERNER_STUFF_ID = 'd7bb-dcf-51b7-4ca3';
export const CONSECRATE_THE_LAND_ID = '8557-65b2-78d9-cb1b';
export const FORGEFIRE_ID = 'f804-1d1d-1d46-ace3';
export const SIGMARS_BLESSING_ID = '716c-d583-050d-5534';
export const ANCESTRAL_GRUDGEBEARER_ID = 'e357-61bc-2b75-d574';
const GRUDGE_KEY = 'cosGrudge';
const DUARDIN = 'DUARDIN';

const isCosDuardin = (scenario: Scenario, u: UnitState): boolean =>
  hasKeyword(scenario, u, COS) && hasKeyword(scenario, u, DUARDIN);

/** Oathsworn (Hammerers): Ward (5+) for it and any Warden King wholly within its 3" (I241). */
registerAbility({
  id: OATHSWORN_ID,
  name: 'Oathsworn',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario, state) => {
    if (source.status !== 'battlefield' || unit.owner !== source.owner) return {};
    const king = (k: UnitState) =>
      k.status === 'battlefield' &&
      typeOf(scenario, k) === 'Warden King' &&
      unitWhollyWithin(scenario, source, k, 3);
    if (unit.id === source.id) return unitsOf(state, unit.owner).some(king) ? { ward: 5 } : {};
    return king(unit) ? { ward: 5 } : {};
  },
});

/** Gromril Shieldwall (Ironbreakers): no critical hits against it when it has not moved. */
registerAbility({
  id: GROMRIL_SHIELDWALL_ID,
  name: 'Gromril Shieldwall',
  kind: 'passive',
  bsdata: true,
  noCritsAgainst: (self) => !self.moved && !self.setUpThisTurn,
});

/**
 * Consecrate the Land: Ward (5+) for friendly non-War Machine Sigmarite units (6+ for War
 * Machines) under orders and wholly within 6" of the consecrated objective, for the rest of the
 * battle (I241).
 */
function whollyNearPoint(scenario: Scenario, u: UnitState, x: number, y: number, r: number) {
  const alive = u.models.map((m, i) => ({ m, i })).filter(({ m }) => m.alive);
  return (
    alive.length > 0 &&
    alive.every(
      ({ m, i }) =>
        Math.hypot(m.x - x, m.y - y) + footprintOuterRadius(modelFootprint(scenario, u, i)) <=
        r + 1e-6,
    )
  );
}

function consecrateTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  return state.objectives.filter(
    (o) =>
      o.controller === unit.owner &&
      !(state.effects ?? []).some(
        (e) =>
          e.id === CONSECRATE_THE_LAND_ID && e.owner === unit.owner && e.data?.objective === o.id,
      ) &&
      unit.models.some(
        (m, i) => m.alive && contestedObjective(scenario, unit, i, state)?.id === o.id,
      ),
  );
}

/** The objective's place on the battlefield. */
const objectiveSpot = (scenario: Scenario, id: string) =>
  scenario.battlefield.objectives.find((o) => o.id === id);

const ENEMY_GRUDGE = (scenario: Scenario, state: GameState, player: PlayerId) =>
  unitsOf(state, opponent(player)).filter(
    (e) =>
      !e.isManifestation && !profileOf(scenario, e).isFactionTerrain && e.status !== 'destroyed',
  );

/** Ancestral Grudgebearer: asked at the start of the battle when your army has a Warden King. */
function askGrudge(ctx: Ctx, player: PlayerId): void {
  const king = unitsOf(ctx.s, player).find((u) =>
    carries(ctx.scenario, u, ANCESTRAL_GRUDGEBEARER_ID),
  );
  if (!king || (ctx.s.players[player].usedOncePerBattle ?? []).includes(ANCESTRAL_GRUDGEBEARER_ID))
    return;
  const foes = ENEMY_GRUDGE(ctx.scenario, ctx.s, player);
  if (foes.length === 0) return;
  const top = [...foes].sort(
    (a, b) => profileOf(ctx.scenario, b).points - profileOf(ctx.scenario, a).points,
  )[0]!;
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: GRUDGE_KEY,
    title: 'Ancestral Grudgebearer',
    prompt:
      'Pick an enemy unit to bear a grudge against: +1 to wound for combat attacks by your Duardin units that target it, for the rest of the battle.',
    options: foes.map((f) => ({ id: f.id, label: f.name })),
    min: 1,
    max: 1,
    defaults: [top.id],
    data: { unit: king.id },
  });
}

function answerGrudge(ctx: Ctx, player: PlayerId, kingId: string, ids: readonly string[]): void {
  const target = ids[0] ? ctx.s.units[ids[0]] : undefined;
  const king = ctx.s.units[kingId];
  if (!target || !king) return;
  const p = ctx.s.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), ANCESTRAL_GRUDGEBEARER_ID];
  addEffect(ctx.s, {
    id: ANCESTRAL_GRUDGEBEARER_ID,
    name: 'Ancestral Grudgebearer',
    sourceUnit: king.id,
    targetUnit: target.id,
    owner: player,
    expires: 'battle',
  });
}

CS8_ACTIVATED.push(
  {
    ids: [CINDERBLAST_BOMB_ID],
    name: 'Cinderblast Bomb',
    label: 'Cinderblast Bomb',
    phase: 'shooting',
    targets: (scenario, state, unit) =>
      inCombat(scenario, state, unit) ? [] : visibleEnemiesWithin(scenario, state, unit, 6),
    use: (ctx, unit, [t]) => {
      if (!t) return;
      const die = rollD6(ctx);
      ctx.events.push({
        t: 'roll',
        player: unit.owner,
        label: `Cinderblast Bomb (${t.name}, 3+)`,
        dice: [die],
      });
      if (die >= 3) inflictMortalDamage(ctx, t, die, 'Cinderblast Bomb', { immediate: true });
    },
  },
  {
    ids: [CONSECRATE_THE_LAND_ID],
    name: 'Consecrate the Land',
    label: 'Consecrate the Land',
    phase: 'movement',
    targets: (scenario, state, unit) =>
      selfIf(consecrateTargets(scenario, state, unit).length > 0, unit),
    use: (ctx, unit) => {
      const o = consecrateTargets(ctx.scenario, ctx.s, unit)[0];
      if (!o) return;
      const contested = contesting(ctx.scenario, ctx.s, unit.owner, o.id).length > 0;
      if (contested && !passes(ctx, unit, 'Consecrate the Land (3+)')) return;
      addEffect(ctx.s, {
        id: CONSECRATE_THE_LAND_ID,
        name: 'Consecrated objective',
        sourceUnit: unit.id,
        targetUnit: unit.id,
        owner: unit.owner,
        expires: 'battle',
        data: { objective: o.id },
      });
    },
  },
);

COMBAT_ACTIVATED.push({
  id: STERNER_STUFF_ID,
  name: "'I Thought Duardin Were Made of Sterner Stuff!'",
  targets: (scenario, state, unit) =>
    unitsOf(state, unit.owner).filter(
      (t) =>
        isCosDuardin(scenario, t) &&
        typeOf(scenario, t) !== 'Longbeards' &&
        within(scenario, unit, t),
    ),
  use: (ctx, unit, target) => {
    if (target && passes(ctx, unit, `Sterner Stuff (${target.name}, 3+)`))
      lay(ctx, STERNER_STUFF_ID, 'Sterner Stuff', unit, target, 'turn');
  },
});

for (const [id, name] of [
  [CINDERBLAST_BOMB_ID, 'Cinderblast Bomb'],
  [CONSECRATE_THE_LAND_ID, 'Consecrate the Land'],
  [STERNER_STUFF_ID, "'I Thought Duardin Were Made of Sterner Stuff!'"],
  [ANCESTRAL_GRUDGEBEARER_ID, 'Ancestral Grudgebearer'],
] as const) {
  registerAbility({ id, name, kind: 'activated', bsdata: true });
}
reg(STERNER_STUFF_ID, {
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'wound', value: 1, source: 'Sterner Stuff' }]
      : [],
});
reg(ANCESTRAL_GRUDGEBEARER_ID, {
  effectModifiers: (eff, sit, scenario) =>
    sit.mode === 'fight' &&
    sit.target.id === eff.targetUnit &&
    sit.attacker.owner === eff.owner &&
    isCosDuardin(scenario, sit.attacker)
      ? [{ stat: 'wound', value: 1, source: 'Ancestral Grudgebearer' }]
      : [],
});
reg(CONSECRATE_THE_LAND_ID, {
  effectAuraGrants: (eff, unit, scenario, state) => {
    if (unit.owner !== eff.owner || unit.status !== 'battlefield') return {};
    if (!hasKeyword(scenario, unit, 'SIGMARITE') || !underOrders(state, unit)) return {};
    const spot = objectiveSpot(scenario, String(eff.data?.objective ?? ''));
    if (!spot || !whollyNearPoint(scenario, unit, spot.x, spot.y, 6)) return {};
    return { ward: hasKeyword(scenario, unit, 'WAR MACHINE') ? 6 : 5 };
  },
});

/** Forgefire, chanting value 5: +1 Rend for a friendly Duardin unit's melee weapons; two on 10+. */
registerAbility({
  id: FORGEFIRE_ID,
  name: 'Forgefire',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 5,
  highChantThreshold: 10,
  highChantSecondTarget: true,
  target: { ...FRIENDLY_COS, keywords: [COS, DUARDIN] },
  resolve: ({ ctx, unit, target, secondTarget, roll }) => {
    for (const t of [target, (roll ?? 0) >= 10 ? secondTarget : undefined]) {
      if (t) lay(ctx, FORGEFIRE_ID, 'Forgefire', unit, t, 'startOfNextTurn');
    }
  },
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && weapon.kind === 'melee'
      ? { ...weapon, rend: weapon.rend + 1 }
      : weapon,
});

/**
 * Sigmar's Blessing, chanting value 5: Charge (+1 Damage) for a friendly Sigmarite unit's melee
 * weapons, and on 10+ Ward (5+) while it charged this turn, until the start of your next turn.
 */
registerAbility({
  id: SIGMARS_BLESSING_ID,
  name: "Sigmar's Blessing",
  kind: 'prayer',
  bsdata: true,
  chantingValue: 5,
  target: { ...FRIENDLY_COS, keywords: ['SIGMARITE'] },
  resolve: ({ ctx, unit, target, roll }) => {
    if (target)
      lay(ctx, SIGMARS_BLESSING_ID, "Sigmar's Blessing", unit, target, 'startOfNextTurn', {
        high: (roll ?? 0) >= 10,
      });
  },
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && weapon.kind === 'melee'
      ? { ...weapon, abilities: [...weapon.abilities, { t: 'chargeDamage', value: 1 }] }
      : weapon,
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit && eff.data?.high === true && unit.charged ? { ward: 5 } : {},
});

// ─── CS11a: named heroes and the rest, first batch ─────────────────────────────────────

export const DEATHLY_CANDLELIGHT_ID = '352b-b850-4fd5-eca5';
export const OMINOUS_PRESENCE_ID = '0cda-e71a-a2a1-dd6e';
export const RELENTLESS_HUNTERS_ID = 'ad1e-dc0e-d0d4-9016';
export const RIGHT_TOOLS_ID = '913d-a159-a223-9eb9';
export const SAVIOURS_OF_CINDERFALL_ID = '8d00-d4df-22fd-5950';
export const GUARDIAN_AND_MENTOR_ID = '554-45f7-4ec0-53e2';
export const WEAPONS_OF_BANISHMENT_ID = '79d9-79cb-1fab-684e';
export const FLAMEWOOD_STAKES_ID = '5305-45e1-e7dc-2500';
export const HUNT_WITH_CONVICTION_ID = '89c2-f7db-3ae0-9e44';
export const HARRYING_ATTACKS_ID = '0758-9662-bc46-755e';
export const PROWLING_ASH_PANTHER_ID = 'ebde-a75b-562f-c7fb';
export const SCYTHED_RUNNERS_ID = 'e7e-9463-722-f0b9';
export const RUN_DOWN_THE_FOE_ID = 'b1f7-272d-c217-cb7c';
const MARK_KEY = 'cosMark';
const HUNTED_KEY = 'cosHunted';

/** Deathly Candlelight, casting value 7: the target cannot use commands this turn. */
registerAbility({
  id: DEATHLY_CANDLELIGHT_ID,
  name: 'Deathly Candlelight',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'enemy',
    range: 18,
    // Ominous Presence: 18" instead of 12" for the rest of the turn.
    filter: (scenario, state, source, t) =>
      unitsWithin(scenario, source, t, 12) ||
      effectsOnUnit(state, source.id).some((e) => e.id === OMINOUS_PRESENCE_ID),
  },
  resolve: ({ ctx, unit, target }) => {
    if (target) lay(ctx, DEATHLY_CANDLELIGHT_ID, 'Deathly Candlelight', unit, target, 'turn');
  },
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { cannotUseCommands: true } : {}),
});

/** The enemy unit that is the mark, if any (Relentless Hunters). */
export const markOf = (state: GameState, player: PlayerId): UnitState | undefined => {
  const eff = (state.effects ?? []).find(
    (e) => e.id === RELENTLESS_HUNTERS_ID && e.owner === player,
  );
  return eff ? state.units[eff.targetUnit] : undefined;
};

/**
 * Relentless Hunters, Start of Battle Round: with no mark yet, pick an enemy Hero on the
 * battlefield (any enemy unit when there is none). The default answer is the costliest (I242).
 */
function askMark(ctx: Ctx, player: PlayerId): void {
  const hunters = unitsOf(ctx.s, player).find(
    (u) => u.status !== 'destroyed' && carries(ctx.scenario, u, RELENTLESS_HUNTERS_ID),
  );
  if (!hunters || markOf(ctx.s, player)) return;
  const onField = unitsOf(ctx.s, opponent(player)).filter(
    (e) =>
      e.status === 'battlefield' &&
      !e.isManifestation &&
      !profileOf(ctx.scenario, e).isFactionTerrain,
  );
  const heroes = onField.filter((e) => hasKeyword(ctx.scenario, e, 'HERO'));
  const pool = heroes.length > 0 ? heroes : onField;
  if (pool.length === 0) return;
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: MARK_KEY,
    title: 'Relentless Hunters',
    prompt: `Pick the mark for ${hunters.name}: its melee weapons do double damage against it.`,
    options: pool.map((f) => ({ id: f.id, label: f.name })),
    min: 1,
    max: 1,
    defaults: [costliest(ctx.scenario, pool).id],
    data: { unit: hunters.id },
  });
}

const costliest = (scenario: Scenario, units: UnitState[]): UnitState =>
  [...units].sort(
    (a, b) =>
      profileOf(scenario, b).points - profileOf(scenario, a).points || (a.id < b.id ? -1 : 1),
  )[0]!;

/** Hunt with Conviction: asked at the start of the battle; a Wizard Hero if there is one (I242). */
function askHunted(ctx: Ctx, player: PlayerId): void {
  const hunters = unitsOf(ctx.s, player).find((u) =>
    carries(ctx.scenario, u, HUNT_WITH_CONVICTION_ID),
  );
  if (!hunters) return;
  const foes = unitsOf(ctx.s, opponent(player)).filter(
    (e) => !e.isManifestation && !profileOf(ctx.scenario, e).isFactionTerrain,
  );
  const kw = (e: UnitState, k: string) => hasKeyword(ctx.scenario, e, k);
  const wizardHeroes = foes.filter((e) => kw(e, 'WIZARD') && kw(e, 'HERO'));
  const pool =
    wizardHeroes.length > 0 ? wizardHeroes : foes.filter((e) => kw(e, 'WIZARD') || kw(e, 'HERO'));
  if (pool.length === 0) return;
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: HUNTED_KEY,
    title: 'Hunt with Conviction',
    prompt: `Pick the unit hunted by the Order: +1 damage for ${hunters.name}'s attacks against it.`,
    options: pool.map((f) => ({ id: f.id, label: f.name })),
    min: 1,
    max: 1,
    defaults: [costliest(ctx.scenario, pool).id],
    data: { unit: hunters.id },
  });
}

function answerTarget(
  ctx: Ctx,
  player: PlayerId,
  id: string,
  name: string,
  frame: { data?: Record<string, unknown> },
  ids: readonly string[],
): void {
  const target = ids[0] ? ctx.s.units[ids[0]] : undefined;
  const source = ctx.s.units[String(frame.data?.unit ?? '')];
  if (!target || !source) return;
  addEffect(ctx.s, {
    id,
    name,
    sourceUnit: source.id,
    targetUnit: target.id,
    owner: player,
    expires: 'battle',
  });
}

/** Right Tools for the Job: melee Damage doubled against the mark (fixed values only). */
registerAbility({
  id: RIGHT_TOOLS_ID,
  name: 'Right Tools for the Job',
  kind: 'passive',
  bsdata: true,
  offenceModifiers: (self, sit, _scenario, state) => {
    const d = sit.weapon.damage;
    return sit.mode === 'fight' &&
      sit.weapon.kind === 'melee' &&
      d.n === 0 &&
      markOf(state, self.owner)?.id === sit.target.id
      ? [{ stat: 'damage', value: d.plus, source: 'Right Tools for the Job' }]
      : [];
  },
});

/** Ward (5+) for `source` and a friendly unit named `partner` wholly within its 3" (I242). */
function pairWard(
  scenario: Scenario,
  state: GameState,
  source: UnitState,
  unit: UnitState,
  partner: string,
) {
  if (source.status !== 'battlefield' || unit.owner !== source.owner) return {};
  const near = (k: UnitState) =>
    k.status === 'battlefield' &&
    typeOf(scenario, k) === partner &&
    unitWhollyWithin(scenario, source, k, 3);
  if (unit.id === source.id) return unitsOf(state, unit.owner).some(near) ? { ward: 5 } : {};
  return near(unit) ? { ward: 5 } : {};
}

registerAbility({
  id: SAVIOURS_OF_CINDERFALL_ID,
  name: 'Saviours of Cinderfall',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario, state) =>
    pairWard(scenario, state, source, unit, 'Callis and Toll'),
});

registerAbility({
  id: GUARDIAN_AND_MENTOR_ID,
  name: 'Guardian and Mentor',
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit) => (aliveIndices(unit).length >= 2 ? { ward: 5 } : {}),
});

/** Harrying Attacks: the enemy unit Thexa is next to cannot score critical hits. */
registerAbility({
  id: HARRYING_ATTACKS_ID,
  name: 'Harrying Attacks',
  kind: 'passive',
  bsdata: true,
});

const thexaOn = (state: GameState, unit: UnitState) =>
  (state.effects ?? []).find(
    (e) =>
      e.id === PROWLING_ASH_PANTHER_ID &&
      e.sourceUnit === unit.id &&
      state.units[e.targetUnit]?.status === 'battlefield',
  );

COMBAT_ACTIVATED.push({
  id: PROWLING_ASH_PANTHER_ID,
  name: 'Prowling Ash Panther',
  perUnit: true,
  ok: (_scenario, state, unit) => !thexaOn(state, unit),
  targets: combatTargets,
  use: (ctx, unit, target) => {
    if (!target) return;
    ctx.s.effects = (ctx.s.effects ?? []).filter(
      (e) => !(e.id === PROWLING_ASH_PANTHER_ID && e.sourceUnit === unit.id),
    );
    addEffect(ctx.s, {
      id: PROWLING_ASH_PANTHER_ID,
      name: 'Thexa',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'battle',
    });
    const roll = rollD3(ctx, unit.owner, `Prowling Ash Panther (${target.name}, 2+)`);
    if (roll >= 2)
      inflictMortalDamage(ctx, target, roll, 'Prowling Ash Panther', { immediate: true });
  },
});

CS8_ACTIVATED.push(
  {
    ids: [OMINOUS_PRESENCE_ID],
    name: 'Ominous Presence',
    label: 'Ominous Presence',
    phase: 'hero',
    targets: (_scenario, state, unit) =>
      selfIf(!effectsOnUnit(state, unit.id).some((e) => e.id === OMINOUS_PRESENCE_ID), unit),
    use: (ctx, unit) => {
      if (passes(ctx, unit, 'Ominous Presence (3+)'))
        lay(ctx, OMINOUS_PRESENCE_ID, 'Ominous Presence', unit, unit, 'turn');
    },
  },
  {
    ids: [WEAPONS_OF_BANISHMENT_ID],
    name: 'Weapons of Banishment',
    label: 'Weapons of Banishment',
    phase: 'hero',
    targets: (scenario, state, unit) =>
      unitsOf(state, unit.owner).filter(
        (t) =>
          !t.isManifestation &&
          hasKeyword(scenario, t, 'SIGMARITE') &&
          underOrders(state, t) &&
          (t.id === unit.id || near(scenario, state, unit, t)),
      ),
    use: (ctx, unit, [t]) => {
      if (t)
        lay(ctx, WEAPONS_OF_BANISHMENT_ID, 'Weapons of Banishment', unit, t, 'startOfNextTurn');
    },
  },
  {
    ids: [SCYTHED_RUNNERS_ID],
    name: 'Scythed Runners',
    label: 'Scythed Runners',
    phase: 'charge',
    targets: (scenario, state, unit) =>
      unit.charged
        ? unitsOf(state, opponent(unit.owner)).filter(
            (e) =>
              e.status === 'battlefield' && !e.isManifestation && unitsWithin(scenario, unit, e, 1),
          )
        : [],
    use: (ctx, unit, [t]) => {
      if (!t) return;
      const roll = rollD3(ctx, unit.owner, `Scythed Runners (${t.name}, 2+)`);
      if (roll >= 2) inflictMortalDamage(ctx, t, roll, 'Scythed Runners', { immediate: true });
    },
  },
  {
    ids: [RUN_DOWN_THE_FOE_ID],
    name: 'Run Down the Foe',
    label: 'Run Down the Foe',
    phase: 'charge',
    targets: (_scenario, _state, unit) => selfIf(unit.charged, unit),
    use: (ctx, unit) => {
      const others = unitsOf(ctx.s, unit.owner)
        .filter(
          (t) =>
            t.charged &&
            hasKeyword(ctx.scenario, t, 'SIGMARITE') &&
            hasKeyword(ctx.scenario, t, 'CAVALRY') &&
            !hasKeyword(ctx.scenario, t, 'HERO') &&
            within(ctx.scenario, unit, t),
        )
        .slice(0, 2);
      // Each target piles in first; its D3 comes once its pile-in is done (I257).
      for (const t of [unit, ...others]) {
        lay(ctx, RUN_DOWN_PENDING_ID, 'Run Down the Foe', unit, t, 'turn');
        ctx.s.stack.push({
          t: 'place',
          unit: t.id,
          reason: 'pileIn',
          allowance: pileInDistance(ctx.scenario, ctx.s, t),
          dice: [],
        });
      }
    },
  },
);

/** Flamewood Stakes, End of Any Turn: used for you on the first enemy unit in combat (I242). */
function flamewoodStakes(ctx: Ctx, player: PlayerId): void {
  for (const unit of unitsOf(ctx.s, player)) {
    if (unit.status !== 'battlefield' || !carries(ctx.scenario, unit, FLAMEWOOD_STAKES_ID))
      continue;
    const foe = enemiesInCombat(ctx.scenario, ctx.s, unit).sort((a, b) =>
      a.id < b.id ? -1 : 1,
    )[0];
    if (!foe) continue;
    const roll = rollD3(ctx, player, `Flamewood Stakes (${foe.name}, 2+)`);
    if (roll < 2) continue;
    const bonus = ['DEATH', 'DAEMON', 'WIZARD'].some((k) => hasKeyword(ctx.scenario, foe, k))
      ? 1
      : 0;
    inflictMortalDamage(ctx, foe, roll + bonus, 'Flamewood Stakes', { immediate: true });
  }
}

for (const [id, name] of [
  [OMINOUS_PRESENCE_ID, 'Ominous Presence'],
  [RELENTLESS_HUNTERS_ID, 'Relentless Hunters'],
  [WEAPONS_OF_BANISHMENT_ID, 'Weapons of Banishment'],
  [FLAMEWOOD_STAKES_ID, 'Flamewood Stakes'],
  [HUNT_WITH_CONVICTION_ID, 'Hunt with Conviction'],
  [PROWLING_ASH_PANTHER_ID, 'Prowling Ash Panther'],
  [SCYTHED_RUNNERS_ID, 'Scythed Runners'],
  [RUN_DOWN_THE_FOE_ID, 'Run Down the Foe'],
] as const) {
  registerAbility({ id, name, kind: 'activated', bsdata: true });
}
reg(PROWLING_ASH_PANTHER_ID, {
  // Harrying Attacks: while Thexa is next to the unit, its attacks cannot score critical hits.
  effectNoCrits: (eff, sit, scenario, state) => {
    const kreel = state.units[eff.sourceUnit];
    return (
      sit.attacker.id === eff.targetUnit &&
      kreel?.status === 'battlefield' &&
      carries(scenario, kreel, HARRYING_ATTACKS_ID)
    );
  },
});
reg(HUNT_WITH_CONVICTION_ID, {
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.sourceUnit && sit.target.id === eff.targetUnit
      ? [{ stat: 'damage', value: 1, source: 'Hunt with Conviction' }]
      : [],
});
reg(WEAPONS_OF_BANISHMENT_ID, {
  effectModifiers: (eff, sit, scenario, state) => {
    if (sit.mode !== 'fight' || sit.attacker.id !== eff.targetUnit) return [];
    const galen = state.units[eff.sourceUnit];
    const t = sit.target;
    const foeOk =
      t.isManifestation || hasKeyword(scenario, t, 'WIZARD') || hasKeyword(scenario, t, 'PRIEST');
    const stillNear =
      !!galen &&
      galen.status === 'battlefield' &&
      underOrders(state, sit.attacker) &&
      (galen.id === sit.attacker.id || unitWhollyWithin(scenario, galen, sit.attacker, RANGE));
    return foeOk && stillNear
      ? [{ stat: 'damage', value: 1, source: 'Weapons of Banishment' }]
      : [];
  },
});

// ─── CS11b: Runelord and Pontifex Zenestra ────────────────────────────────────────────

export const RUNES_OF_SPELLBREAKING_ID = '2b08-4cd-6cbe-7479';
export const GREAT_WHEEL_TURNS_ID = 'c3e7-338c-f601-da40';
export const VESSEL_OF_SIGMAR_ID = 'ff25-d46d-a55f-3561';
const VESSEL_KEY = 'cosVessel';
const SANCTIFIED_GROUND = 'sanctified';
const ARDENT_PRAYERS = 'ardent';
const CAST_OUT_EVIL = 'castOut';
const SANCTIFIED_STRIKE_LAST_ID = `${VESSEL_OF_SIGMAR_ID}:strike-last`;

registerAbility({
  id: RUNES_OF_SPELLBREAKING_ID,
  name: 'Runes of Spellbreaking',
  kind: 'passive',
  bsdata: true,
  unbindsAsWizard: true,
});

const vesselOn = (state: GameState, unit: UnitState, effect: string): boolean =>
  (state.effects ?? []).some(
    (e) =>
      e.id === VESSEL_OF_SIGMAR_ID && e.sourceUnit === unit.id && e.data?.['effect'] === effect,
  );

/**
 * The Great Wheel Turns: for each model of a friendly Sigmarite unit wholly within 12" of
 * Zenestra slain by a combat attack, zealotry rolls of D6 equal to its Health; each 6+ (5+ with
 * Ardent Prayers) is 1 mortal damage on the attacker (I243).
 */
function greatWheelTurns(ctx: Ctx, player: PlayerId): void {
  const wheels = unitsOf(ctx.s, player).filter(
    (u) => u.status === 'battlefield' && carries(ctx.scenario, u, GREAT_WHEEL_TURNS_ID),
  );
  if (wheels.length === 0) return;
  const owed = new Map<string, number>();
  let last: Extract<GameEvent, { t: 'attacks' }> | undefined;
  for (const ev of ctx.events) {
    if (ev.t === 'attacks') last = ev.mode === 'fight' ? ev : undefined;
    if (ev.t !== 'damage' || ev.slain <= 0 || !last || ev.unit !== last.target) continue;
    const target = ctx.s.units[ev.unit];
    const attacker = ctx.s.units[last.attacker];
    if (!target || !attacker || target.owner !== player || attacker.owner === player) continue;
    if (!hasKeyword(ctx.scenario, target, 'SIGMARITE')) continue;
    const wheel = wheels.find(
      (z) =>
        z.id === target.id ||
        (unitWhollyWithin(ctx.scenario, z, target, RANGE) &&
          isUnitVisible(ctx.scenario, ctx.s, z, target)),
    );
    if (!wheel) continue;
    const need = vesselOn(ctx.s, wheel, ARDENT_PRAYERS) ? 5 : 6;
    const health = profileOf(ctx.scenario, target).health;
    let hits = 0;
    for (let i = 0; i < ev.slain * health; i++) if (rollD6(ctx) >= need) hits++;
    if (hits > 0) owed.set(attacker.id, (owed.get(attacker.id) ?? 0) + hits);
  }
  for (const [id, amount] of owed) {
    const attacker = ctx.s.units[id];
    if (attacker?.status === 'battlefield')
      inflictMortalDamage(ctx, attacker, amount, 'The Great Wheel Turns', { immediate: true });
  }
}

/** Sanctified Ground: an enemy unit that makes a charge roll within 9" of Zenestra strikes last. */
function sanctifiedGround(ctx: Ctx, player: PlayerId): void {
  for (const ev of ctx.events) {
    if (ev.t !== 'chargeRoll') continue;
    const charger = ctx.s.units[ev.unit];
    if (!charger || charger.owner === player) continue;
    const zen = unitsOf(ctx.s, player).find(
      (z) =>
        z.status === 'battlefield' &&
        vesselOn(ctx.s, z, SANCTIFIED_GROUND) &&
        unitsWithin(ctx.scenario, z, charger, 9) &&
        isUnitVisible(ctx.scenario, ctx.s, z, charger),
    );
    if (zen) lay(ctx, SANCTIFIED_STRIKE_LAST_ID, 'Sanctified Ground', zen, charger, 'turn');
  }
}

registerAbility({
  id: SANCTIFIED_STRIKE_LAST_ID,
  name: 'Sanctified Ground',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-LAST'] } : {}),
});

const wizardsAndPriests = (scenario: Scenario, state: GameState, zen: UnitState) =>
  unitsOf(state, opponent(zen.owner)).filter(
    (e) =>
      e.status === 'battlefield' &&
      (hasKeyword(scenario, e, 'PRIEST') || (profileOf(scenario, e).wizard ?? 0) > 0) &&
      isUnitVisible(scenario, state, zen, e),
  );

/** Vessel of Sigmar, chanting value 5: one effect, or two different ones on 10+ (I243). */
registerAbility({
  id: VESSEL_OF_SIGMAR_ID,
  name: 'Vessel of Sigmar',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 5,
  resolve: ({ ctx, unit, roll }) => {
    const options = [
      { id: SANCTIFIED_GROUND, label: 'Sanctified Ground: chargers within 9" strike last' },
      { id: ARDENT_PRAYERS, label: 'Ardent Prayers: +1 to zealotry rolls' },
      {
        id: CAST_OUT_EVIL,
        label: 'Cast Out Evil: D3 mortal damage to each enemy Wizard and Priest',
      },
    ];
    const max = (roll ?? 0) >= 10 ? 2 : 1;
    const defaults =
      wizardsAndPriests(ctx.scenario, ctx.s, unit).length > 0
        ? [CAST_OUT_EVIL, SANCTIFIED_GROUND].slice(0, max)
        : [SANCTIFIED_GROUND, ARDENT_PRAYERS].slice(0, max);
    pushPackChoice(ctx, {
      packId: COS_PACK_ID,
      player: unit.owner,
      key: VESSEL_KEY,
      title: 'Vessel of Sigmar',
      prompt: max === 2 ? 'Pick up to 2 different effects.' : 'Pick 1 effect.',
      options,
      min: 1,
      max,
      defaults,
      data: { unit: unit.id },
    });
  },
});

function answerVessel(
  ctx: Ctx,
  frame: { data?: Record<string, unknown> },
  ids: readonly string[],
): void {
  const zen = ctx.s.units[String(frame.data?.unit ?? '')];
  if (!zen) return;
  for (const id of new Set(ids)) {
    if (id === CAST_OUT_EVIL) {
      for (const e of wizardsAndPriests(ctx.scenario, ctx.s, zen)) {
        const roll = rollD3(ctx, zen.owner, `Cast Out Evil (${e.name}, 2+)`);
        if (roll >= 2) inflictMortalDamage(ctx, e, roll, 'Cast Out Evil', { immediate: true });
      }
    } else {
      lay(ctx, VESSEL_OF_SIGMAR_ID, 'Vessel of Sigmar', zen, zen, 'startOfNextTurn', {
        effect: id,
      });
    }
  }
}

// ─── CS11c: Tahlia Vedra's Combat Tactician ────────────────────────────────────────────

export const COMBAT_TACTICIAN_ID = 'b2eb-5ea1-28d9-2b4e';
const TACTICIAN_KEY = 'cosCombatTactician';

registerAbility({
  id: COMBAT_TACTICIAN_ID,
  name: 'Combat Tactician',
  kind: 'activated',
  bsdata: true,
});

/** Friendly Sigmarite Infantry not in combat, wholly within 18" of and visible to Tahlia. */
function tacticianTargets(scenario: Scenario, state: GameState, tahlia: UnitState): UnitState[] {
  return unitsOf(state, tahlia.owner).filter(
    (t) =>
      t.status === 'battlefield' &&
      !t.isManifestation &&
      hasKeyword(scenario, t, 'SIGMARITE') &&
      hasKeyword(scenario, t, 'INFANTRY') &&
      enemiesInCombat(scenario, state, t).length === 0 &&
      unitWhollyWithin(scenario, tahlia, t, 18) &&
      isUnitVisible(scenario, state, tahlia, t),
  );
}

/**
 * Combat Tactician, enemy hero phase: asked at its start while Tahlia is not in combat. The
 * target makes a Normal Move and is under orders for the rest of the battle round (I244).
 */
function askCombatTactician(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'hero' || ctx.s.active === player) return;
  const tahlia = unitsOf(ctx.s, player).find(
    (u) =>
      u.status === 'battlefield' &&
      carries(ctx.scenario, u, COMBAT_TACTICIAN_ID) &&
      enemiesInCombat(ctx.scenario, ctx.s, u).length === 0,
  );
  if (!tahlia) return;
  const targets = tacticianTargets(ctx.scenario, ctx.s, tahlia);
  if (targets.length === 0) return;
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: TACTICIAN_KEY,
    title: 'Combat Tactician',
    prompt: `Pick a unit for ${tahlia.name}'s Combat Tactician: it makes a Normal Move and is under orders this battle round.`,
    options: [
      ...targets.map((t) => ({ id: t.id, label: t.name })),
      { id: 'none', label: 'Do not use it' },
    ],
    min: 1,
    max: 1,
    defaults: ['none'],
    data: { unit: tahlia.id },
  });
}

function answerCombatTactician(
  ctx: Ctx,
  frame: { data?: Record<string, unknown> },
  ids: readonly string[],
): void {
  const tahlia = ctx.s.units[String(frame.data?.unit ?? '')];
  const target = ids[0] && ids[0] !== 'none' ? ctx.s.units[ids[0]] : undefined;
  if (!tahlia || !target) return;
  if (!tacticianTargets(ctx.scenario, ctx.s, tahlia).some((t) => t.id === target.id)) {
    illegal('Pick a friendly Sigmarite Infantry unit wholly within 18" and not in combat.');
  }
  if (!underOrders(ctx.s, target)) {
    addEffect(ctx.s, {
      id: UNDER_ORDERS_ID,
      name: 'Under orders',
      sourceUnit: tahlia.id,
      targetUnit: target.id,
      owner: tahlia.owner,
      expires: 'battle',
    });
  }
  ctx.s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'normal',
    allowance: profileOf(ctx.scenario, target).move,
    dice: [],
    neverInCombat: true,
    extraMove: true,
  });
}

// ─── CS11d: Toll's Companions in the shadows ───────────────────────────────────────────

export const HIDDEN_AGENTS_ID = 'ec0d-61fe-e091-53c8';
export const EMERGE_FROM_SHADOWS_ID = 'cae9-c53e-5937-cec3';
const EMERGE_KEY = 'cosEmerge';
/** The enemy mark only needs to be more than 6" away when Toll's Companions emerge (I245). */
const EMERGE_MARK_GAP = 6;

registerAbility({ id: HIDDEN_AGENTS_ID, name: 'Hidden Agents', kind: 'activated', bsdata: true });
registerAbility({
  id: EMERGE_FROM_SHADOWS_ID,
  name: 'Emerge from the Shadows',
  kind: 'activated',
  bsdata: true,
});

/** Hidden Agents: Toll's Companions take an undeployed Callis and Toll into the shadows (I245). */
registerReserveDeploy(HIDDEN_AGENTS_ID, {
  label: 'Hidden Agents: set up in reserve in the shadows with Callis and Toll',
  note: '{unit} are set up in reserve in the shadows (Hidden Agents).',
  needsPartners: true,
  partners: (scenario, state, unit) =>
    undeployed(state, unit)
      .filter((u) => typeOf(scenario, u) === 'Callis and Toll')
      .slice(0, 1),
});

/**
 * Emerge from the Shadows, asked at the start of your movement phase while Toll's Companions
 * are in the shadows: they are set up more than 9" from all enemy units, then Callis and Toll
 * wholly within 6" of them and more than 9" from all enemy units (I245).
 */
/** `player`'s units waiting in reserve. */
const reserveOf = (state: GameState, player: PlayerId): UnitState[] =>
  state.unitOrder
    .map((id) => state.units[id]!)
    .filter((u) => u.owner === player && u.status === 'reserve');

function askEmerge(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'movement' || ctx.s.active !== player) return;
  const comp = reserveOf(ctx.s, player).find(
    (u) =>
      u.status === 'reserve' &&
      u.inAmbush === true &&
      carries(ctx.scenario, u, EMERGE_FROM_SHADOWS_ID),
  );
  if (!comp) return;
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: EMERGE_KEY,
    title: 'Emerge from the Shadows',
    prompt: `Set up ${comp.name} and Callis and Toll from the shadows now?`,
    options: [
      { id: 'yes', label: 'Emerge now' },
      { id: 'no', label: 'Stay in the shadows' },
    ],
    min: 1,
    max: 1,
    defaults: [ctx.s.round >= 2 ? 'yes' : 'no'],
    data: { unit: comp.id },
  });
}

function answerEmerge(
  ctx: Ctx,
  frame: { data?: Record<string, unknown> },
  ids: readonly string[],
): void {
  const comp = ctx.s.units[String(frame.data?.unit ?? '')];
  if (!comp || ids[0] !== 'yes' || comp.status !== 'reserve') return;
  const mark = markOf(ctx.s, comp.owner);
  const callis = reserveOf(ctx.s, comp.owner).find(
    (u) =>
      u.status === 'reserve' &&
      u.inAmbush === true &&
      typeOf(ctx.scenario, u) === 'Callis and Toll',
  );
  if (callis) {
    ctx.s.stack.push({
      t: 'place',
      unit: callis.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: EMERGE_GAP,
      ...(mark ? { nearerGap: { unit: mark.id, gap: EMERGE_MARK_GAP } } : {}),
      relocate: { kind: 'emerge', target: comp.id },
    });
  }
  ctx.s.stack.push({
    t: 'place',
    unit: comp.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: EMERGE_GAP,
    ...(mark ? { nearerGap: { unit: mark.id, gap: EMERGE_MARK_GAP } } : {}),
    relocate: { kind: 'chameleon' },
  });
}

// ─── CS11e: Wildercorps Hunters scouting ahead ─────────────────────────────────────────

export const EXPERT_PATHFINDERS_ID = '4493-25a0-a260-4032';
export const PREPARED_ARRIVAL_ID = '999-bad3-ee40-5bca';
const SCOUTING_ID = `${EXPERT_PATHFINDERS_ID}:scouting`;
const ARRIVAL_KEY = 'cosPreparedArrival';
const PATHFINDER_COMPANIONS = 2;

registerAbility({
  id: EXPERT_PATHFINDERS_ID,
  name: 'Expert Pathfinders',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: PREPARED_ARRIVAL_ID,
  name: 'Prepared Arrival',
  kind: 'activated',
  bsdata: true,
});
registerAbility({ id: SCOUTING_ID, name: 'Scouting ahead', kind: 'passive' });

/** Units scouting ahead with the Wildercorps Hunters `hunters` (the Hunters not included). */
const scoutsWith = (state: GameState, hunters: UnitState): UnitState[] =>
  (state.effects ?? [])
    .filter(
      (e) => e.id === SCOUTING_ID && e.sourceUnit === hunters.id && e.targetUnit !== hunters.id,
    )
    .map((e) => state.units[e.targetUnit]!)
    .filter((u) => u?.status === 'reserve');

/** Hunters of `player` scouting ahead, still in reserve. */
const scoutingHunters = (state: GameState, player: PlayerId): UnitState[] =>
  reserveOf(state, player).filter((u) =>
    (state.effects ?? []).some(
      (e) => e.id === SCOUTING_ID && e.sourceUnit === u.id && e.targetUnit === u.id,
    ),
  );

const pathfinderOk = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, 'SIGMARITE') &&
  !hasKeyword(scenario, unit, 'MONSTER') &&
  !hasKeyword(scenario, unit, 'WAR MACHINE') &&
  !profileOf(scenario, unit).isFactionTerrain;

/**
 * Expert Pathfinders: the Hunters go into reserve scouting ahead when they deploy; then up to
 * two other undeployed eligible units may join them, each in place of deploying (I246).
 */
registerReserveDeploy(EXPERT_PATHFINDERS_ID, {
  label: 'Expert Pathfinders: set up in reserve scouting ahead',
  note: '{unit} set up in reserve scouting ahead (Expert Pathfinders).',
  offeredTo: (scenario, state, unit) => {
    if (carries(scenario, unit, EXPERT_PATHFINDERS_ID))
      return scoutingHunters(state, unit.owner).length === 0;
    if (!pathfinderOk(scenario, unit)) return false;
    return scoutingHunters(state, unit.owner).some(
      (h) => scoutsWith(state, h).length < PATHFINDER_COMPANIONS,
    );
  },
  after: (ctx, unit) => {
    const hunters = carries(ctx.scenario, unit, EXPERT_PATHFINDERS_ID)
      ? unit
      : scoutingHunters(ctx.s, unit.owner).find(
          (h) => scoutsWith(ctx.s, h).length < PATHFINDER_COMPANIONS,
        );
    if (!hunters) return;
    addEffect(ctx.s, {
      id: SCOUTING_ID,
      name: 'Scouting ahead',
      sourceUnit: hunters.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'battle',
    });
  },
});

/**
 * Prepared Arrival, asked at the start of your movement phase while the Hunters scout ahead:
 * they are set up wholly within 9" of a battlefield edge and more than 9" from all enemy units,
 * then each unit scouting with them wholly within 12" of them (I246).
 */
function askPreparedArrival(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'movement' || ctx.s.active !== player) return;
  const hunters = scoutingHunters(ctx.s, player)[0];
  if (!hunters) return;
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: ARRIVAL_KEY,
    title: 'Prepared Arrival',
    prompt: `Set up ${hunters.name} and the units scouting with them now?`,
    options: [
      { id: 'yes', label: 'Arrive now' },
      { id: 'no', label: 'Keep scouting' },
    ],
    min: 1,
    max: 1,
    defaults: [ctx.s.round >= 2 ? 'yes' : 'no'],
    data: { unit: hunters.id },
  });
}

function answerPreparedArrival(
  ctx: Ctx,
  frame: { data?: Record<string, unknown> },
  ids: readonly string[],
): void {
  const hunters = ctx.s.units[String(frame.data?.unit ?? '')];
  if (!hunters || ids[0] !== 'yes' || hunters.status !== 'reserve') return;
  for (const u of [...scoutsWith(ctx.s, hunters)].reverse()) {
    ctx.s.stack.push({
      t: 'place',
      unit: u.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: EMERGE_GAP,
      relocate: { kind: 'emerge', target: hunters.id, reach: 12 },
    });
  }
  ctx.s.stack.push({
    t: 'place',
    unit: hunters.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: EMERGE_GAP,
    relocate: { kind: 'edge', reach: 9 },
  });
}

// ─── CS11f: Dawner's Triumph, Fury of the Faithful ──────────────────────────────────────

export const FURY_OF_THE_FAITHFUL_ID = '2eca-8671-d0bf-9d12';
const FURY_RANGE = 6;

registerAbility({
  id: FURY_OF_THE_FAITHFUL_ID,
  name: 'Fury of the Faithful',
  kind: 'activated',
  bsdata: true,
  effectWeaponAgainst: (eff, sit, scenario) => {
    if (eff.targetUnit !== sit.target.id || sit.weapon.kind !== 'melee') return undefined;
    if (sit.attacker.owner !== eff.owner || !hasKeyword(scenario, sit.attacker, 'CITIES OF SIGMAR'))
      return undefined;
    if (
      !hasKeyword(scenario, sit.attacker, 'INFANTRY') &&
      !hasKeyword(scenario, sit.attacker, 'CAVALRY')
    )
      return undefined;
    if (sit.weapon.abilities.some((a) => a.t === 'critAutoWound')) return undefined;
    return {
      ...sit.weapon,
      abilities: [...sit.weapon.abilities, { t: 'critAutoWound' }],
      abilityText: [...sit.weapon.abilityText, 'Crit (Auto-wound)'],
    };
  },
});

/**
 * Fury of the Faithful, any combat phase: a visible enemy unit within 6" of the terrain feature;
 * in combat it always works, otherwise on a 3+ (I247).
 */
COMBAT_ACTIVATED.push({
  id: FURY_OF_THE_FAITHFUL_ID,
  name: 'Fury of the Faithful',
  perUnit: true,
  targets: (scenario, state, unit) =>
    enemiesOrTerrainWithin(scenario, state, unit, FURY_RANGE).filter((e) =>
      isUnitVisible(scenario, state, unit, e),
    ),
  use: (ctx, unit, target) => {
    if (!target) return;
    const works =
      inCombat(ctx.scenario, ctx.s, unit) || passes(ctx, unit, 'Fury of the Faithful (3+)');
    if (works) lay(ctx, FURY_OF_THE_FAITHFUL_ID, 'Fury of the Faithful', unit, target, 'turn');
  },
});

// ─── CS11g: Erasmus Zonn ─────────────────────────────────────────────────────────────

export const FOUR_CORNERS_ID = 'a5c0-28d2-cb52-6395';
export const LANTERN_ID = '9d71-50e8-f139-29c7';
const CORNER_REACH = 9;

/** Whether `unit` is wholly within 9" of a battlefield corner. */
export function nearCorner(scenario: Scenario, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  const fps = unitFootprints(scenario, unit);
  return cornerRegions(scenario, CORNER_REACH).some((r) =>
    fps.every((fp) => footprintInsidePolygon(fp, r)),
  );
}

/** The Four Corners of the Realms, casting value 6: set up again by a corner (I248). */
registerAbility({
  id: FOUR_CORNERS_ID,
  name: 'The Four Corners of the Realms',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  resolve: ({ ctx, unit }) => {
    ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 3,
      relocate: { kind: 'corner', reach: CORNER_REACH },
    });
  },
});

// ─── CS11h: Unquenchable Faith ───────────────────────────────────────────────────────

export const UNQUENCHABLE_FAITH_ID = 'b319-9e7a-b5c1-48a6';
registerAbility({
  id: UNQUENCHABLE_FAITH_ID,
  name: 'Unquenchable Faith',
  kind: 'passive',
  bsdata: true,
});

/**
 * Unquenchable Faith: when Zenestra is destroyed, she chants Sigmar's Blessing with a fixed 10,
 * for the rest of the battle, on the friendly Sigmarite unit with the most models whose models
 * are all within 12" of where she stood (I249).
 */
function unquenchableFaith(ctx: Ctx, player: PlayerId): void {
  for (const ev of ctx.events) {
    if (ev.t !== 'damage' || !ev.destroyed) continue;
    const z = ctx.s.units[ev.unit];
    if (!z || z.owner !== player || !carries(ctx.scenario, z, UNQUENCHABLE_FAITH_ID)) continue;
    const key = `${UNQUENCHABLE_FAITH_ID}:${z.id}`;
    const p = ctx.s.players[player];
    if (p.usedOncePerBattle?.includes(key)) continue;
    p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), key];
    const at = z.models[0]!;
    const target = unitsOf(ctx.s, player)
      .filter(
        (u) =>
          u.status === 'battlefield' &&
          !u.isManifestation &&
          hasKeyword(ctx.scenario, u, COS) &&
          hasKeyword(ctx.scenario, u, 'SIGMARITE') &&
          u.models.every((m) => !m.alive || Math.hypot(m.x - at.x, m.y - at.y) <= RANGE),
      )
      .sort((a, b) => aliveCount(b) - aliveCount(a) || (a.id < b.id ? -1 : 1))[0];
    if (!target) continue;
    ctx.events.push({
      t: 'note',
      text: `Unquenchable Faith: ${z.name} chants Sigmar's Blessing (10) on ${target.name} for the rest of the battle.`,
    });
    addEffect(ctx.s, {
      id: SIGMARS_BLESSING_ID,
      name: "Sigmar's Blessing",
      sourceUnit: z.id,
      targetUnit: target.id,
      owner: player,
      expires: 'battle',
      data: { high: true },
    });
  }
}
const aliveCount = (u: UnitState): number => u.models.filter((m) => m.alive).length;

// ─── CS11g: Lantern of All-Knowledge ──────────────────────────────────────────────────

const SEARING_ID = `${LANTERN_ID}:searing`;
const PRISMATIC_ID = `${LANTERN_ID}:prismatic`;
const LUMINOUS_ID = `${LANTERN_ID}:luminous`;
registerAbility({ id: LUMINOUS_ID, name: 'Luminous Authority', kind: 'passive' });
const SEARING_RANGE = 6;

registerAbility({
  id: LANTERN_ID,
  name: 'Lantern of All-Knowledge',
  kind: 'activated',
  bsdata: true,
});

/** Searing Brilliance: laid on each friendly Sigmarite unit; hides it while near Zonn (I250). */
registerAbility({
  id: SEARING_ID,
  name: 'Searing Brilliance',
  kind: 'passive',
  effectHidesUnit: (eff, attacker, target, scenario, state) => {
    const zonn = state.units[eff.sourceUnit];
    if (!zonn || zonn.status !== 'battlefield' || attacker.owner === target.owner) return false;
    if (target.id !== zonn.id && !unitWhollyWithin(scenario, zonn, target, SEARING_RANGE))
      return false;
    return !unitsWithin(scenario, attacker, target, SEARING_RANGE);
  },
});

/** Prismatic Diffusion: the Rod of Radiance gets 3 more attacks and Damage 3. */
registerAbility({
  id: PRISMATIC_ID,
  name: 'Prismatic Diffusion',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && /rod of radiance/i.test(weapon.name)
      ? {
          ...weapon,
          attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 3 },
          damage: { n: 0, sides: 0, plus: 3 },
        }
      : weapon,
});

CS8_ACTIVATED.push({
  ids: [LANTERN_ID],
  name: 'Lantern of All-Knowledge',
  label: 'Lantern of All-Knowledge',
  phase: 'hero',
  choices: [
    { choice: 'searing', label: 'Searing Brilliance' },
    { choice: 'lambent', label: 'Lambent Aura' },
    { choice: 'luminous', label: 'Luminous Authority' },
    { choice: 'prismatic', label: 'Prismatic Diffusion' },
  ],
  targets: (scenario, _state, unit) => selfIf(nearCorner(scenario, unit), unit),
  use: (ctx, unit, _targets, choice) => {
    if (choice === 'lambent') {
      // One more spell this turn (I250).
      unit.castsUsed = (unit.castsUsed ?? 0) - 1;
      ctx.events.push({
        t: 'note',
        text: `${unit.name} can cast one more spell this turn (Lambent Aura).`,
      });
    } else if (choice === 'luminous') {
      lay(ctx, LUMINOUS_ID, 'Luminous Authority', unit, unit, 'startOfNextTurn');
    } else if (choice === 'prismatic') {
      lay(ctx, PRISMATIC_ID, 'Prismatic Diffusion', unit, unit, 'startOfNextTurn');
    } else {
      for (const t of unitsOf(ctx.s, unit.owner)) {
        if (t.status === 'battlefield' && hasKeyword(ctx.scenario, t, 'SIGMARITE'))
          lay(ctx, SEARING_ID, 'Searing Brilliance', unit, t, 'startOfNextTurn');
      }
    }
  },
});

// ─── CS11i: fighting straight after another unit ──────────────────────────────────────

export const FEARLESS_LEADER_ID = 'd11f-d74d-dcf7-d97e';
export const AT_THEM_YOU_CURS_ID = '2fd4-93a5-1c52-261d';
/** Laid on a unit that may fight straight after another: Strike-first until it fights (I251). */
const FIGHT_NEXT_ID = `${FEARLESS_LEADER_ID}:next`;
const CURS_ATTACKS_ID = `${AT_THEM_YOU_CURS_ID}:attacks`;
export const FRONT_LINE_COMMANDER_ID = '3bce-aa90-96d2-acc9';
registerAbility({
  id: FRONT_LINE_COMMANDER_ID,
  name: 'Front-line Commander',
  kind: 'activated',
  bsdata: true,
});
const FRONT_LINE_TWICE_ID = `${FRONT_LINE_COMMANDER_ID}:twice`;
const FRONT_LINE_LAST_ID = `${FRONT_LINE_COMMANDER_ID}:last`;
registerAbility({ id: FRONT_LINE_TWICE_ID, name: 'Front-line Commander', kind: 'passive' });
registerAbility({
  id: FRONT_LINE_LAST_ID,
  name: 'Front-line Commander (Strike-last)',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-LAST'] } : {}),
});

registerAbility({
  id: FEARLESS_LEADER_ID,
  name: 'Fearless Leader',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: AT_THEM_YOU_CURS_ID,
  name: "'At Them, You Curs!'",
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: FIGHT_NEXT_ID,
  name: 'Fights next',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-FIRST'] } : {}),
});
registerAbility({
  id: CURS_ATTACKS_ID,
  name: "'At Them, You Curs!'",
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && weapon.kind === 'melee'
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

interface FollowOn {
  id: string;
  name: string;
  /** Whether `t` may be picked to fight straight after `leader`. */
  fits: (scenario: Scenario, leader: UnitState, t: UnitState, state: GameState) => boolean;
  /** Whether the leader may use it now (Front-line Commander: under orders). */
  ok?: (state: GameState, leader: UnitState) => boolean;
  /** Once Per Battle (Army), not once each time the unit fights. */
  perBattle?: boolean;
  then?: (ctx: Ctx, leader: UnitState, t: UnitState) => void;
}

const FOLLOW_ONS: FollowOn[] = [
  {
    id: FEARLESS_LEADER_ID,
    name: 'Fearless Leader',
    fits: (scenario, _leader, t) =>
      hasKeyword(scenario, t, COS) && hasKeyword(scenario, t, 'DUARDIN'),
  },
  {
    id: AT_THEM_YOU_CURS_ID,
    name: "'At Them, You Curs!'",
    fits: (_scenario, _leader, t) => t.name === 'Black Ark Corsairs',
    then: (ctx, leader, t) => lay(ctx, CURS_ATTACKS_ID, "'At Them, You Curs!'", leader, t, 'turn'),
  },
  {
    id: FRONT_LINE_COMMANDER_ID,
    name: 'Front-line Commander',
    perBattle: true,
    ok: (state, leader) => underOrders(state, leader),
    fits: (scenario, leader, t) =>
      hasKeyword(scenario, t, 'SIGMARITE') &&
      (hasKeyword(scenario, t, 'INFANTRY') || hasKeyword(scenario, t, 'MONSTER')) &&
      unitWhollyWithin(scenario, leader, t, RANGE),
    then: (ctx, leader, t) =>
      lay(ctx, FRONT_LINE_TWICE_ID, 'Front-line Commander', leader, t, 'turn'),
  },
];

/**
 * Fearless Leader, 'At Them, You Curs!' and Front-line Commander, used for you when the unit
 * fights: the friendly unit within its combat range (Front-line Commander: wholly within 12") that
 * fits, has not fought and is in combat (the most models first)
 * fights next: it has Strike-first until it has fought (I251).
 */
function followOnFights(ctx: Ctx, player: PlayerId): void {
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'fight') continue;
    const fought = ctx.s.units[ev.attacker];
    if (!fought || fought.owner !== player) continue;
    // The unit that was to fight next has fought: it no longer strikes first.
    ctx.s.effects = (ctx.s.effects ?? []).filter(
      (e) => !(e.id === FIGHT_NEXT_ID && e.targetUnit === fought.id),
    );
    // Front-line Commander: a second fight this phase, with Strike-last.
    const twice = effectsOnUnit(ctx.s, fought.id).find((e) => e.id === FRONT_LINE_TWICE_ID);
    if (twice && fought.status === 'battlefield' && twice.data?.used !== true) {
      twice.data = { ...twice.data, used: true };
      fought.fought = false;
      lay(ctx, FRONT_LINE_LAST_ID, 'Front-line Commander (Strike-last)', fought, fought, 'turn');
      ctx.events.push({
        t: 'note',
        text: `Front-line Commander: ${fought.name} can fight again this phase, with Strike-last.`,
      });
    }
  }
  const leaders = new Set<string>();
  for (const ev of ctx.events) {
    if (ev.t === 'attacks' && ev.mode === 'fight') leaders.add(ev.attacker);
  }
  for (const id of leaders) {
    const leader = ctx.s.units[id];
    if (!leader || leader.owner !== player) continue;
    for (const f of FOLLOW_ONS) {
      if (!carries(ctx.scenario, leader, f.id)) continue;
      if (f.ok && !f.ok(ctx.s, leader)) continue;
      const key = f.perBattle ? f.id : `${f.id}:${leader.id}`;
      const p = ctx.s.players[player];
      if (f.perBattle ? p.usedOncePerBattle?.includes(key) : armyUsed(ctx.s, player, key)) continue;
      const t = unitsOf(ctx.s, player)
        .filter(
          (u) =>
            u.id !== leader.id &&
            u.status === 'battlefield' &&
            !u.fought &&
            f.fits(ctx.scenario, leader, u, ctx.s) &&
            (f.id === FRONT_LINE_COMMANDER_ID ||
              unitsWithin(ctx.scenario, leader, u, COMBAT_RANGE)) &&
            enemiesInCombat(ctx.scenario, ctx.s, u).length > 0,
        )
        .sort((a, b) => aliveCount(b) - aliveCount(a) || (a.id < b.id ? -1 : 1))[0];
      if (!t) continue;
      if (f.perBattle) p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), key];
      else markArmyUsed(ctx.s, player, key);
      lay(ctx, FIGHT_NEXT_ID, f.name, leader, t, 'turn');
      f.then?.(ctx, leader, t);
      ctx.events.push({ t: 'note', text: `${f.name}: ${t.name} fights next.` });
    }
  }
}

// ─── CS11j: Into Them, You Dogs! ──────────────────────────────────────────────────────

export const INTO_THEM_ID = 'c8e5-fb20-1bc4-bb45';
/** On the field officer: its first fight this turn lets the inspirited target fight next. */
const INTO_OFFICER_ID = `${INTO_THEM_ID}:officer`;
/** On the inspirited target: once it has fought, the emboldened target fights next. */
const INTO_INSPIRITED_ID = `${INTO_THEM_ID}:inspirited`;
registerAbility({
  id: INTO_THEM_ID,
  name: 'Into Them, You Dogs!',
  kind: 'activated',
  bsdata: true,
});
registerAbility({ id: INTO_OFFICER_ID, name: 'Field officer', kind: 'passive' });
registerAbility({ id: INTO_INSPIRITED_ID, name: 'Inspirited', kind: 'passive' });

/**
 * Into Them, You Dogs!'s 2 targets, picked for you: visible non-Hero units under orders wholly
 * within 12" of the field officer that have not fought, those in combat first, then the most
 * models (I252).
 */
export function intoThemTargets(
  scenario: Scenario,
  state: GameState,
  officer: UnitState,
): UnitState[] {
  return unitsOf(state, officer.owner)
    .filter(
      (u) =>
        !u.isManifestation &&
        !u.fought &&
        !hasKeyword(scenario, u, 'HERO') &&
        underOrders(state, u) &&
        near(scenario, state, officer, u),
    )
    .sort(
      (a, b) =>
        Number(enemiesInCombat(scenario, state, b).length > 0) -
          Number(enemiesInCombat(scenario, state, a).length > 0) ||
        aliveCount(b) - aliveCount(a) ||
        (a.id < b.id ? -1 : 1),
    )
    .slice(0, 2);
}

function intoThemOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield' || unit.fought) return [];
  if (!hasTrait(scenario, unit.owner, INTO_THEM_ID) || armyUsed(state, unit.owner, INTO_THEM_ID)) {
    return [];
  }
  if (!hasKeyword(scenario, unit, 'HERO') || !underOrders(state, unit)) return [];
  const targets = intoThemTargets(scenario, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: INTO_THEM_ID,
      name: 'Into Them, You Dogs!',
      unit: unit.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    },
  ];
}

function useIntoThem(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? intoThemOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option) illegal('Into Them, You Dogs! cannot be used now.');
  markArmyUsed(ctx.s, unit.owner, INTO_THEM_ID);
  lay(ctx, INTO_OFFICER_ID, 'Field officer', unit, unit, 'turn', {
    targets: (option.targets ?? []).join(','),
  });
  const names = (option.targets ?? []).map((id) => ctx.s.units[id]?.name).join(' and ');
  ctx.events.push({
    t: 'note',
    text: `Into Them, You Dogs!: ${unit.name} is the field officer; ${names} can follow its first fight.`,
  });
}

/** The unit `id` may fight next: alive, on the battlefield, has not fought and is in combat. */
function readyToFight(ctx: Ctx, id: string | undefined): UnitState | undefined {
  const u = id ? ctx.s.units[id] : undefined;
  return u &&
    u.status === 'battlefield' &&
    !u.fought &&
    aliveCount(u) > 0 &&
    enemiesInCombat(ctx.scenario, ctx.s, u).length > 0
    ? u
    : undefined;
}

/**
 * Into Them, You Dogs!: the first time the field officer fights, the target that can fight (the
 * most models first) is inspirited and fights next; once it has fought, the emboldened target
 * fights next (I252).
 */
function intoThemFights(ctx: Ctx, player: PlayerId): void {
  for (const ev of [...ctx.events]) {
    if (ev.t !== 'attacks' || ev.mode !== 'fight') continue;
    const fought = ctx.s.units[ev.attacker];
    if (!fought || fought.owner !== player) continue;
    const officer = effectsOnUnit(ctx.s, fought.id).find(
      (e) => e.id === INTO_OFFICER_ID && e.data?.used !== true,
    );
    if (officer) {
      officer.data = { ...officer.data, used: true };
      const ids = String(officer.data?.targets ?? '')
        .split(',')
        .filter(Boolean);
      const inspirited = ids
        .map((id) => readyToFight(ctx, id))
        .filter((u): u is UnitState => !!u)
        .sort((a, b) => aliveCount(b) - aliveCount(a))[0];
      if (inspirited) {
        const emboldened = ids.find((id) => id !== inspirited.id);
        lay(ctx, FIGHT_NEXT_ID, 'Into Them, You Dogs!', fought, inspirited, 'turn');
        lay(ctx, INTO_INSPIRITED_ID, 'Inspirited', fought, inspirited, 'turn', {
          next: emboldened ?? '',
        });
        ctx.events.push({
          t: 'note',
          text: `Into Them, You Dogs!: ${inspirited.name} is inspirited and fights next.`,
        });
      }
    }
    const inspired = effectsOnUnit(ctx.s, fought.id).find(
      (e) => e.id === INTO_INSPIRITED_ID && e.data?.used !== true,
    );
    if (inspired) {
      inspired.data = { ...inspired.data, used: true };
      const next = readyToFight(ctx, inspired.data?.next as string | undefined);
      if (next) {
        lay(ctx, FIGHT_NEXT_ID, 'Into Them, You Dogs!', fought, next, 'turn');
        ctx.events.push({
          t: 'note',
          text: `Into Them, You Dogs!: ${next.name} is emboldened and fights next.`,
        });
      }
    }
  }
}

// ─── CS11k: Storm of Steel ────────────────────────────────────────────────────────────

export const STORM_OF_STEEL_ID = 'c70-e671-f193-3c85';
const STORM_CHARGE_ID = `${STORM_OF_STEEL_ID}:charge`;
registerAbility({ id: STORM_OF_STEEL_ID, name: 'Storm of Steel', kind: 'activated', bsdata: true });
registerAbility({ id: STORM_CHARGE_ID, name: 'Storm of Steel', kind: 'passive' });

/**
 * Storm of Steel, your charge phase: the Cavaliers, in combat and not having charged, and a
 * Cavalier-Marshal within their combat range, charge although in combat; each charge must end in
 * combat with the enemy target (I253). Not offered in the enemy's charge phase yet.
 */
CS8_ACTIVATED.push({
  ids: [STORM_OF_STEEL_ID],
  name: 'Storm of Steel',
  label: 'Storm of Steel',
  phase: 'charge',
  targets: (scenario, state, unit) =>
    unit.charged || unit.chargeDeclared
      ? []
      : enemiesInCombat(scenario, state, unit).filter(
          (e) => !profileOf(scenario, e).isFactionTerrain,
        ),
  use: (ctx, unit, [enemy]) => {
    if (!enemy) return;
    if (!underOrders(ctx.s, unit) && !passes(ctx, unit, 'Storm of Steel')) return;
    const marshal = unitsOf(ctx.s, unit.owner).find(
      (u) =>
        u.status === 'battlefield' &&
        u.name === 'Freeguild Cavalier-Marshal' &&
        !u.chargeDeclared &&
        !u.charged &&
        unitsWithin(ctx.scenario, unit, u, COMBAT_RANGE),
    );
    for (const u of marshal ? [marshal, unit] : [unit]) {
      lay(ctx, STORM_CHARGE_ID, 'Storm of Steel', unit, u, 'turn', { chargeOnly: enemy.id });
      u.chargeDeclared = true;
      ctx.events.push({ t: 'note', text: `Storm of Steel: ${u.name} charges ${enemy.name}.` });
      rollAndPushCharge(ctx, u);
    }
  },
});

// ─── CS11l: Swift Shots ───────────────────────────────────────────────────────────────

export const SWIFT_SHOTS_ID = '489-b25-9937-e4e9';
const SWIFT_KEY = 'cosSwiftShots';
registerAbility({ id: SWIFT_SHOTS_ID, name: 'Swift Shots', kind: 'activated', bsdata: true });

/** Enemy units in combat with `unit` that charged this phase (I254). */
function swiftTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'charge' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, SWIFT_SHOTS_ID) || armyUsed(state, unit.owner, SWIFT_SHOTS_ID)) {
    return [];
  }
  return enemiesInCombat(scenario, state, unit).filter(
    (e) => e.charged && !profileOf(scenario, e).isFactionTerrain,
  );
}

/** Swift Shots' attacks: each ranged weapon that may shoot `target` now. */
function swiftAllocations(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  target: UnitState,
): Allocation[] {
  return weaponTargets(scenario, state, unit, 'shoot')
    .filter((wt) => wt.targets.some((t) => t.unit === target.id))
    .map((wt) => ({ weaponId: wt.weaponId, target: target.id }));
}

/**
 * Swift Shots, Any Charge Phase: once an enemy unit has charged into this unit, you are asked
 * whether it shoots that unit (once for each unit that charged it) (I254).
 */
function askSwiftShots(ctx: Ctx, player: PlayerId): void {
  for (const unit of unitsOf(ctx.s, player)) {
    const targets = swiftTargets(ctx.scenario, ctx.s, unit).filter(
      (e) =>
        !armyUsed(ctx.s, player, `${SWIFT_SHOTS_ID}:${unit.id}:${e.id}`) &&
        swiftAllocations(ctx.scenario, ctx.s, unit, e).length > 0,
    );
    if (targets.length === 0) continue;
    for (const e of targets) markArmyUsed(ctx.s, player, `${SWIFT_SHOTS_ID}:${unit.id}:${e.id}`);
    pushPackChoice(ctx, {
      packId: COS_PACK_ID,
      player,
      key: SWIFT_KEY,
      title: 'Swift Shots',
      prompt: `${unit.name} can shoot a unit that charged it this phase (once per turn).`,
      options: targets.map((e) => ({ id: e.id, label: e.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [targets[0]!.id],
      data: { unit: unit.id },
    });
    return;
  }
}

function answerSwiftShots(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const unit = ctx.s.units[String(frame.data?.unit ?? '')];
  const target = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (!unit || !target) return;
  if (!swiftTargets(ctx.scenario, ctx.s, unit).some((e) => e.id === target.id)) {
    illegal('Swift Shots cannot target that unit now.');
  }
  const allocations = swiftAllocations(ctx.scenario, ctx.s, unit, target);
  if (allocations.length === 0) illegal('Swift Shots: no weapon can shoot that unit.');
  markArmyUsed(ctx.s, unit.owner, SWIFT_SHOTS_ID);
  ctx.events.push({ t: 'note', text: `Swift Shots: ${unit.name} shoots ${target.name}.` });
  startAttacks(ctx, unit, 'shoot', allocations, false);
}

// ─── CS11m: Sow Havoc's Retreat ───────────────────────────────────────────────────────

const SOW_KEY = 'cosSowHavoc';
const SOW_RETREAT_ID = `${SOW_HAVOC_ID}:retreat`;
registerAbility({
  id: SOW_RETREAT_ID,
  name: 'Sow Havoc (Retreat)',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { noRetreatDamage: true } : {}),
});

/** Sow Havoc on a 3+: you are asked whether the unit Retreats, with no mortal damage (I255). */
function askSowRetreat(ctx: Ctx, unit: UnitState): void {
  if (unit.status !== 'battlefield' || enemiesInCombat(ctx.scenario, ctx.s, unit).length === 0) {
    return;
  }
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player: unit.owner,
    key: SOW_KEY,
    title: 'Sow Havoc',
    prompt: `${unit.name} can Retreat now, with no mortal damage.`,
    options: [{ id: 'retreat', label: 'Retreat' }],
    min: 0,
    max: 1,
    defaults: ['retreat'],
    data: { unit: unit.id },
  });
}

function answerSowRetreat(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const unit = ctx.s.units[String(frame.data?.unit ?? '')];
  if (!unit || !ids.includes('retreat') || unit.status !== 'battlefield') return;
  lay(ctx, SOW_RETREAT_ID, 'Sow Havoc (Retreat)', unit, unit, 'startOfNextTurn');
  ctx.events.push({ t: 'note', text: `Sow Havoc: ${unit.name} Retreats.` });
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'retreat',
    allowance: moveOf(ctx.scenario, ctx.s, unit),
    dice: [],
  });
}

// ─── CS11n: Fluid Combat Style ────────────────────────────────────────────────────────

export const FLUID_COMBAT_STYLE_ID = '109d-d64b-fe8b-49e0';
const FLUID_KEY = 'cosFluidCombat';
const FLUID_REACH = 12;
registerAbility({
  id: FLUID_COMBAT_STYLE_ID,
  name: 'Fluid Combat Style',
  kind: 'activated',
  bsdata: true,
});

const FLUID_RESOLVING: ReadonlySet<string> = new Set([
  'resolve',
  'allocate',
  'targets',
  'place',
  'ability',
]);

/** The Jorvan Kreel whose Fluid Combat Style can move `unit` after it has fought. */
function fluidKreel(scenario: Scenario, state: GameState, unit: UnitState): UnitState | undefined {
  return unitsOf(state, unit.owner).find(
    (k) =>
      k.status === 'battlefield' &&
      carries(scenario, k, FLUID_COMBAT_STYLE_ID) &&
      (k.id === unit.id ||
        (hasKeyword(scenario, unit, 'SIGMARITE') &&
          hasKeyword(scenario, unit, 'INFANTRY') &&
          !hasKeyword(scenario, unit, 'HERO') &&
          unitWhollyWithin(scenario, k, unit, RANGE))),
  );
}

/**
 * Fluid Combat Style: once Jorvan Kreel, or a non-Hero Sigmarite Infantry unit wholly within 12"
 * of him, has fought, you are asked whether it is set up again wholly within 12" of Kreel and not
 * in combat (I256).
 */
function askFluidCombat(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (s.phase !== 'combat' || s.stack.some((f) => FLUID_RESOLVING.has(f.t))) return;
  for (const unit of unitsOf(s, player)) {
    if (unit.status !== 'battlefield' || !unit.fought) continue;
    const key = `${FLUID_COMBAT_STYLE_ID}:${unit.id}`;
    if (armyUsed(s, player, key)) continue;
    const kreel = fluidKreel(scenario, s, unit);
    if (!kreel) continue;
    markArmyUsed(s, player, key);
    pushPackChoice(ctx, {
      packId: COS_PACK_ID,
      player,
      key: FLUID_KEY,
      title: 'Fluid Combat Style',
      prompt: `${unit.name} has fought: set it up again wholly within 12" of ${kreel.name}, out of combat?`,
      options: [{ id: 'move', label: 'Set it up again' }],
      min: 0,
      max: 1,
      defaults: [],
      data: { unit: unit.id, kreel: kreel.id },
    });
    return;
  }
}

function answerFluidCombat(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const unit = ctx.s.units[String(frame.data?.unit ?? '')];
  const kreel = ctx.s.units[String(frame.data?.kreel ?? '')];
  if (!unit || !kreel || !ids.includes('move') || unit.status !== 'battlefield') return;
  ctx.events.push({ t: 'note', text: `Fluid Combat Style: ${unit.name} is set up again.` });
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: COMBAT_RANGE,
    relocate: { kind: 'emerge', target: kreel.id, reach: FLUID_REACH },
  });
}

// ─── CS11o: Run Down the Foe's pile-in ────────────────────────────────────────────────

const RUN_DOWN_PENDING_ID = `${RUN_DOWN_THE_FOE_ID}:pending`;
registerAbility({ id: RUN_DOWN_PENDING_ID, name: 'Run Down the Foe', kind: 'passive' });

/** Run Down the Foe: once a target's pile-in is done, a D3 on an enemy unit in combat (I257). */
function runDownDamage(ctx: Ctx, player: PlayerId): void {
  for (const eff of [...(ctx.s.effects ?? [])]) {
    if (eff.id !== RUN_DOWN_PENDING_ID || eff.owner !== player) continue;
    const t = eff.targetUnit ? ctx.s.units[eff.targetUnit] : undefined;
    if (t && ctx.s.stack.some((f) => f.t === 'place' && f.unit === t.id)) continue;
    ctx.s.effects = (ctx.s.effects ?? []).filter((e) => e !== eff);
    if (!t || t.status !== 'battlefield') continue;
    const foe = enemiesInCombat(ctx.scenario, ctx.s, t).sort((a, b) => (a.id < b.id ? -1 : 1))[0];
    if (!foe) continue;
    const roll = rollD3(ctx, player, `Run Down the Foe (${foe.name}, 2+)`);
    if (roll >= 2) inflictMortalDamage(ctx, foe, roll, 'Run Down the Foe', { immediate: true });
  }
}

// ─── CS11q: Calculate Firing Solution! ────────────────────────────────────────────────

/** Calculate Firing Solution!: 1 hit and 1 wound re-roll for the Godbreaker Cannon's shots (I259). */
registerAbility({
  id: CALCULATE_FIRING_ID,
  name: 'Calculate Firing Solution!',
  kind: 'activated',
  effectOneRerolls: (eff, sit) =>
    sit.attacker.id === eff.targetUnit &&
    sit.mode === 'shoot' &&
    /godbreaker cannon/i.test(sit.weapon.name)
      ? (['hit', 'wound'] as const)
      : [],
});

// ─── CS11r: 'For Sigmar, For Glory!' ──────────────────────────────────────────────────

export const FOR_SIGMAR_ID = '9d2f-f3d6-2668-108c';
const FOR_SIGMAR_PENDING_ID = `${FOR_SIGMAR_ID}:pending`;
const FOR_SIGMAR_CHARGE_ID = `${FOR_SIGMAR_ID}:charge`;
const FOR_SIGMAR_KEY = 'cosForSigmar';
registerAbility({
  id: FOR_SIGMAR_ID,
  name: "'For Sigmar, For Glory!'",
  kind: 'activated',
  bsdata: true,
});
registerAbility({ id: FOR_SIGMAR_PENDING_ID, name: "'For Sigmar, For Glory!'", kind: 'passive' });
registerAbility({
  id: FOR_SIGMAR_CHARGE_ID,
  name: "'For Sigmar, For Glory!'",
  kind: 'passive',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit ? { chargeReroll: "'For Sigmar, For Glory!'" } : {},
});

/** Units the Cavalier-Marshal can send in: visible, wholly within 12", out of combat, not run. */
function forSigmarTargets(scenario: Scenario, state: GameState, marshal: UnitState): UnitState[] {
  return unitsOf(state, marshal.owner).filter(
    (u) =>
      u.id !== marshal.id &&
      u.status === 'battlefield' &&
      hasKeyword(scenario, u, 'SIGMARITE') &&
      hasKeyword(scenario, u, 'CAVALRY') &&
      !hasKeyword(scenario, u, 'HERO') &&
      u.moved !== 'run' &&
      !u.chargeDeclared &&
      enemiesInCombat(scenario, state, u).length === 0 &&
      near(scenario, state, marshal, u),
  );
}

/** A Counter-charge by the Cavalier-Marshal notes the units it could send in (I260). */
function noteForSigmar(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t !== 'command' || e.command !== 'counterCharge' || e.player !== player) continue;
    const marshal = ctx.s.units[e.unit];
    if (!marshal || !carries(ctx.scenario, marshal, FOR_SIGMAR_ID)) continue;
    const targets = forSigmarTargets(ctx.scenario, ctx.s, marshal);
    if (targets.length === 0) continue;
    lay(ctx, FOR_SIGMAR_PENDING_ID, "'For Sigmar, For Glory!'", marshal, marshal, 'turn', {
      targets: targets.map((u) => u.id).join(','),
    });
  }
}

/** Once the Marshal's counter-charge is done, and it is in combat, a target may charge. */
function askForSigmar(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  // Also while the counter-charge waits for its roll, under a reaction to it.
  if (s.stack.some((f) => FLUID_RESOLVING.has(f.t) || f.t === 'chargeRoll')) return;
  for (const eff of [...(s.effects ?? [])]) {
    if (eff.id !== FOR_SIGMAR_PENDING_ID || eff.owner !== player) continue;
    s.effects = (s.effects ?? []).filter((e) => e !== eff);
    const marshal = eff.targetUnit ? s.units[eff.targetUnit] : undefined;
    if (!marshal || marshal.status !== 'battlefield') continue;
    if (enemiesInCombat(scenario, s, marshal).length === 0) continue;
    const noted = String(eff.data?.targets ?? '').split(',');
    const targets = forSigmarTargets(scenario, s, marshal).filter((u) => noted.includes(u.id));
    if (targets.length === 0) continue;
    pushPackChoice(ctx, {
      packId: COS_PACK_ID,
      player,
      key: FOR_SIGMAR_KEY,
      title: "'For Sigmar, For Glory!'",
      prompt: `${marshal.name} is in combat: pick a unit to charge now, with charge re-rolls.`,
      options: targets.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      defaults: [targets[0]!.id],
      data: { marshal: marshal.id },
    });
    return;
  }
}

function answerForSigmar(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const marshal = ctx.s.units[String(frame.data?.marshal ?? '')];
  const target = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (!marshal || !target || target.status !== 'battlefield') return;
  lay(ctx, FOR_SIGMAR_CHARGE_ID, "'For Sigmar, For Glory!'", marshal, target, 'turn');
  target.chargeDeclared = true;
  ctx.events.push({ t: 'note', text: `'For Sigmar, For Glory!': ${target.name} charges.` });
  rollAndPushCharge(ctx, target);
}

// ─── CS11s: The Sphere Celestial ──────────────────────────────────────────────────────

export const SPHERE_CELESTIAL_ID = 'd4cf-cc63-c61c-4f4d';
const SPHERE_GAP = 3;
const SPHERE_REACH = 18;

/** The target point: the bearer's own spot, if more than 3" from other units and terrain (I261). */
function spherePoint(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): { x: number; y: number } | null {
  const m = unit.models.find((x) => x.alive !== false) ?? unit.models[0];
  if (!m) return null;
  const dot = circlePolygon(m.x, m.y, 0.01);
  const otherUnits = Object.values(state.units).filter(
    (u) => u.id !== unit.id && u.status === 'battlefield',
  );
  for (const u of otherUnits) {
    if (unitFootprints(scenario, u).some((fp) => footprintDistanceToPolygon(fp, dot) <= SPHERE_GAP))
      return null;
  }
  for (const t of scenario.battlefield.terrain ?? []) {
    if (polygonDistance(t.polygon, dot) <= SPHERE_GAP) return null;
  }
  return { x: m.x, y: m.y };
}

/**
 * The Sphere Celestial, your hero phase: the bearer and another Cities of Sigmar INFANTRY unit or
 * CAVALRY HERO wholly within 18" swap places; both can still move this turn (I261).
 */
CS8_ACTIVATED.push({
  ids: [SPHERE_CELESTIAL_ID],
  name: 'The Sphere Celestial',
  label: 'The Sphere Celestial',
  phase: 'hero',
  targets: (scenario, state, unit) => {
    if (enemiesInCombat(scenario, state, unit).length > 0) return [];
    if (!spherePoint(scenario, state, unit)) return [];
    return unitsOf(state, unit.owner).filter(
      (u) =>
        u.id !== unit.id &&
        u.status === 'battlefield' &&
        hasKeyword(scenario, u, COS) &&
        (hasKeyword(scenario, u, 'INFANTRY') ||
          (hasKeyword(scenario, u, 'CAVALRY') && hasKeyword(scenario, u, 'HERO'))) &&
        enemiesInCombat(scenario, state, u).length === 0 &&
        unitWhollyWithin(scenario, unit, u, SPHERE_REACH) &&
        isUnitVisible(scenario, state, unit, u),
    );
  },
  use: (ctx, unit, [target]) => {
    const point = target && spherePoint(ctx.scenario, ctx.s, unit);
    if (!target || !point) return;
    ctx.events.push({
      t: 'note',
      text: `The Sphere Celestial: ${unit.name} and ${target.name} swap places.`,
    });
    // The bearer is set up first (top of the stack), then the target near the point.
    for (const [u, relocate] of [
      [target, { kind: 'sphere' as const, point }],
      [unit, { kind: 'sphere' as const, target: target.id }],
    ] as const) {
      ctx.s.stack.push({
        t: 'place',
        unit: u.id,
        reason: 'relocate',
        allowance: 0,
        dice: [],
        minEnemyGap: COMBAT_RANGE,
        relocate,
      });
    }
  },
});

// ─── CS11t: All Aboard! and Sally Forth ───────────────────────────────────────────────

export const ALL_ABOARD_ID = 'a24a-0a0a-4abf-6c6b';
export const SALLY_FORTH_ID = '7e00-4344-45b2-25cf';
const PASSENGER_ID = 'cos-passenger';
const BREACHING_ID = 'cos-breaching';
const SALLY_KEY = 'cosSallyForth';
registerAbility({ id: ALL_ABOARD_ID, name: 'All Aboard!', kind: 'activated', bsdata: true });
registerAbility({ id: SALLY_FORTH_ID, name: 'Sally Forth', kind: 'activated', bsdata: true });
registerAbility({ id: PASSENGER_ID, name: 'Passenger', kind: 'passive' });
registerAbility({ id: BREACHING_ASSIST_ID, name: 'Breaching Assist!', kind: 'activated' });
registerAbility({
  id: BREACHING_ID,
  name: 'Breaching Assist!',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && weapon.kind === 'melee'
      ? { ...weapon, abilities: [...weapon.abilities, { t: 'chargeDamage', value: 1 }] }
      : weapon,
});

const passengersOf = (state: GameState, fort: UnitState): UnitState[] =>
  (state.effects ?? [])
    .filter((e) => e.id === PASSENGER_ID && e.sourceUnit === fort.id)
    .map((e) => state.units[e.targetUnit])
    .filter((u): u is UnitState => !!u && u.status === 'reserve');

const passengerHero = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, 'HERO');

const passengerOk = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, 'SIGMARITE') &&
  hasKeyword(scenario, unit, 'INFANTRY') &&
  !profileOf(scenario, unit).isFactionTerrain;

/** A Conqueror Cogfort with room for `unit`: up to 1 HERO and up to 1 other passenger. */
function fortWithRoom(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState | undefined {
  if (!passengerOk(scenario, unit)) return undefined;
  const hero = passengerHero(scenario, unit);
  return unitsOf(state, unit.owner).find(
    (f) =>
      f.status !== 'destroyed' &&
      carries(scenario, f, ALL_ABOARD_ID) &&
      !(state.effects ?? []).some(
        (e) =>
          e.id === PASSENGER_ID &&
          e.sourceUnit === f.id &&
          !!state.units[e.targetUnit] &&
          passengerHero(scenario, state.units[e.targetUnit]!) === hero,
      ),
  );
}

/** All Aboard!: an undeployed SIGMARITE INFANTRY unit goes into reserve as a passenger (I262). */
registerReserveDeploy(ALL_ABOARD_ID, {
  label: 'All Aboard!: set up in reserve as a Conqueror Cogfort passenger',
  note: '{unit} set up in reserve as a passenger (All Aboard!).',
  offeredTo: (scenario, state, unit) => !!fortWithRoom(scenario, state, unit),
  after: (ctx, unit) => {
    const fort = fortWithRoom(ctx.scenario, ctx.s, unit);
    if (!fort) return;
    addEffect(ctx.s, {
      id: PASSENGER_ID,
      name: 'Passenger',
      sourceUnit: fort.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'battle',
    });
  },
});

const sallyKey = (fort: UnitState): string => `${fort.id}:${SALLY_FORTH_ID}`;

/** Passengers the Cogfort can let out now: once per battle, and not after it ran. */
function sallyTargets(state: GameState, fort: UnitState): UnitState[] {
  if (fort.status !== 'battlefield' || fort.moved === 'run') return [];
  if ((state.players[fort.owner].usedOncePerBattle ?? []).includes(sallyKey(fort))) return [];
  return passengersOf(state, fort);
}

/**
 * Sally Forth: each passenger set up wholly within 6" of the Cogfort; then, if the Cogfort is
 * not under orders, it and the passengers are under orders for the battle round (I262).
 */
function sallyForth(ctx: Ctx, fort: UnitState): void {
  const targets = sallyTargets(ctx.s, fort);
  if (targets.length === 0) return;
  const p = ctx.s.players[fort.owner];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), sallyKey(fort)];
  const breaching = effectsOnUnit(ctx.s, fort.id).some((e) => e.id === BREACHING_ASSIST_ID);
  const orders = !underOrders(ctx.s, fort);
  for (const u of [...(orders ? [fort] : []), ...(orders ? targets : [])]) {
    if (underOrders(ctx.s, u)) continue;
    addEffect(ctx.s, {
      id: UNDER_ORDERS_ID,
      name: 'Under orders',
      sourceUnit: fort.id,
      targetUnit: u.id,
      owner: fort.owner,
      expires: 'battle',
    });
  }
  for (const u of targets) {
    if (breaching) lay(ctx, BREACHING_ID, 'Breaching Assist!', fort, u, 'turn');
    ctx.s.stack.push({
      t: 'place',
      unit: u.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 0,
      relocate: { kind: 'sally', target: fort.id },
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Sally Forth: ${targets.map((u) => u.name).join(' and ')} leave ${fort.name}.`,
  });
}

/** Sally Forth in your own charge phase, any time. */
CS8_ACTIVATED.push({
  ids: [SALLY_FORTH_ID],
  name: 'Sally Forth',
  label: 'Sally Forth',
  phase: 'charge',
  targets: (_scenario, state, fort) => (sallyTargets(state, fort).length > 0 ? [fort] : []),
  use: (ctx, fort) => sallyForth(ctx, fort),
});

/** Sally Forth in the enemy's charge phase: asked at its start (I262). */
function askSallyForth(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  if (s.phase !== 'charge' || s.active === player) return;
  const forts = unitsOf(s, player).filter((f) => sallyTargets(s, f).length > 0);
  if (forts.length === 0) return;
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player,
    key: SALLY_KEY,
    title: 'Sally Forth',
    prompt: 'Let the passengers out now, in the enemy charge phase? (Once per battle.)',
    options: forts.map((f) => ({ id: f.id, label: f.name })),
    min: 0,
    max: forts.length,
    defaults: [],
  });
}

function answerSallyForth(ctx: Ctx, ids: string[]): void {
  for (const id of ids) {
    const fort = ctx.s.units[id];
    if (fort) sallyForth(ctx, fort);
  }
}

// ─── CS11u: Hauled to War ─────────────────────────────────────────────────────────────

export const HAULED_TO_WAR_ID = '9233-1d25-f3ba-22b7';
const HAUL_PENDING_ID = `${HAULED_TO_WAR_ID}:pending`;
const HAUL_KEY = 'cosHauledToWar';
const HAUL_DECLARE_RANGE = 3;
const HAUL_ENEMY_GAP = 3;
registerAbility({ id: HAULED_TO_WAR_ID, name: 'Hauled to War', kind: 'activated', bsdata: true });
registerAbility({ id: HAUL_PENDING_ID, name: 'Hauled to War', kind: 'passive' });

/** The Dawner's Triumph of `player` that can be hauled along by `unit`, if any. */
function haulTerrain(scenario: Scenario, state: GameState, unit: UnitState): UnitState | undefined {
  if (!hasKeyword(scenario, unit, COS) || !hasKeyword(scenario, unit, 'INFANTRY')) return undefined;
  if (armyUsed(state, unit.owner, HAULED_TO_WAR_ID)) return undefined;
  return unitsOf(state, unit.owner).find(
    (t) =>
      t.status === 'battlefield' &&
      carries(scenario, t, HAULED_TO_WAR_ID) &&
      unitsWithin(scenario, unit, t, HAUL_DECLARE_RANGE),
  );
}

/** A Normal Move declared within 3" of the terrain feature notes it, to ask once it is done. */
function noteHaul(ctx: Ctx, player: PlayerId): void {
  const top = ctx.s.stack[ctx.s.stack.length - 1];
  if (top?.t !== 'place' || top.reason !== 'normal') return;
  const unit = ctx.s.units[top.unit];
  if (!unit || unit.owner !== player || unit.moved !== null) return;
  if (effectsOnUnit(ctx.s, unit.id).some((e) => e.id === HAUL_PENDING_ID)) return;
  const terrain = haulTerrain(ctx.scenario, ctx.s, unit);
  if (terrain) lay(ctx, HAUL_PENDING_ID, 'Hauled to War', terrain, unit, 'turn');
}

/** After that Normal Move: set the terrain feature up again near the unit? (I263) */
function askHaul(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  for (const eff of [...(s.effects ?? [])]) {
    if (eff.id !== HAUL_PENDING_ID || eff.owner !== player) continue;
    const unit = s.units[eff.targetUnit];
    if (unit && s.stack.some((f) => f.t === 'place' && f.unit === unit.id)) continue;
    s.effects = (s.effects ?? []).filter((e) => e !== eff);
    const terrain = s.units[eff.sourceUnit];
    if (!unit || unit.moved !== 'normal' || !terrain || terrain.status !== 'battlefield') continue;
    if (armyUsed(s, player, HAULED_TO_WAR_ID)) continue;
    pushPackChoice(ctx, {
      packId: COS_PACK_ID,
      player,
      key: HAUL_KEY,
      title: 'Hauled to War',
      prompt: `Set ${terrain.name} up again next to ${unit.name}?`,
      options: [{ id: 'haul', label: 'Haul it along' }],
      min: 0,
      max: 1,
      defaults: [],
      data: { unit: unit.id, terrain: terrain.id },
    });
    return;
  }
}

function answerHaul(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const unit = ctx.s.units[String(frame.data?.unit ?? '')];
  const terrain = ctx.s.units[String(frame.data?.terrain ?? '')];
  if (!ids.includes('haul') || !unit || !terrain || terrain.status !== 'battlefield') return;
  const m = terrain.models[0];
  if (!m) return;
  markArmyUsed(ctx.s, unit.owner, HAULED_TO_WAR_ID);
  ctx.events.push({ t: 'note', text: `Hauled to War: ${terrain.name} follows ${unit.name}.` });
  ctx.s.stack.push({
    t: 'place',
    unit: terrain.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: HAUL_ENEMY_GAP,
    relocate: { kind: 'haul', target: unit.id, point: { x: m.x, y: m.y } },
  });
}

// ─── CS11v: Realmsphere Mastery ───────────────────────────────────────────────────────

export const REALMSPHERE_ID = 'c1b4-a293-388c-ac8e';
const REALMSPHERE_KEY = 'cosRealmsphere';
const REALMSPHERE_ASK_KEY = 'cosRealmsphereAsk';
const REALMSPHERE_RANGE = 12;
const REALMSPHERE_GAP = 3;
registerAbility({
  id: REALMSPHERE_ID,
  name: 'Realmsphere Mastery',
  kind: 'activated',
  bsdata: true,
});

/** Visible enemy manifestations within 12" that were not set up this turn. */
function realmsphereTargets(scenario: Scenario, state: GameState, zonn: UnitState): UnitState[] {
  return Object.values(state.units).filter(
    (m) =>
      m.owner !== zonn.owner &&
      m.isManifestation === true &&
      m.status === 'battlefield' &&
      !m.setUpThisTurn &&
      unitsWithin(scenario, zonn, m, REALMSPHERE_RANGE) &&
      isUnitVisible(scenario, state, zonn, m),
  );
}

/** The Endless Spells `zonn` can summon: the army's manifestation lore. */
function realmsphereSpells(scenario: Scenario, zonn: UnitState): { id: string; name: string }[] {
  return (scenario.armies[zonn.owner]?.manifestationLore?.summons ?? []).flatMap((x) => {
    const profile = scenario.profiles[x.warscrollId];
    return profile && profile.keywords.includes('ENDLESS SPELL')
      ? [{ id: x.warscrollId, name: profile.name }]
      : [];
  });
}

/**
 * Realmsphere Mastery: an arcane manipulation roll of 2D6 (+2 with Luminous Authority) against
 * the target's banishment value; on a success, pick the Endless Spell to set up (I264).
 */
function realmsphere(ctx: Ctx, zonn: UnitState, target: UnitState): void {
  markArmyUsed(ctx.s, zonn.owner, `${zonn.id}:${REALMSPHERE_ID}`);
  const dice = [rollD6(ctx), rollD6(ctx)];
  const bonus = effectsOnUnit(ctx.s, zonn.id).some((e) => e.id === LUMINOUS_ID) ? 2 : 0;
  const need = profileOf(ctx.scenario, target).banishment ?? 7;
  ctx.events.push({
    t: 'roll',
    player: zonn.owner,
    label: `Realmsphere Mastery (${target.name}, ${need}+${bonus ? ', +2' : ''})`,
    dice,
  });
  if (dice[0]! + dice[1]! + bonus < need) return;
  const spells = realmsphereSpells(ctx.scenario, zonn);
  if (spells.length === 0) {
    destroyUnit(ctx, target, 'Realmsphere Mastery');
    return;
  }
  pushPackChoice(ctx, {
    packId: COS_PACK_ID,
    player: zonn.owner,
    key: REALMSPHERE_KEY,
    title: 'Realmsphere Mastery',
    prompt: `Which Endless Spell does ${zonn.name} set up next to ${target.name}?`,
    options: spells.map((x) => ({ id: x.id, label: x.name })),
    min: 1,
    max: 1,
    defaults: [spells[0]!.id],
    data: { zonn: zonn.id, target: target.id },
  });
}

function answerRealmsphere(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const zonn = ctx.s.units[String(frame.data?.zonn ?? '')];
  const target = ctx.s.units[String(frame.data?.target ?? '')];
  const warscrollId = ids[0];
  if (!zonn || !target || !warscrollId || target.status !== 'battlefield') return;
  const m = target.models.find((x) => x.alive !== false) ?? target.models[0]!;
  const point = { x: m.x, y: m.y };
  const reach =
    1 + Math.max(...unitFootprints(ctx.scenario, target).map((fp) => footprintOuterRadius(fp)));
  // A friendly Endless Spell of the same type is banished first; then the target.
  const old = ctx.s.units[manifestationUnitId(zonn.owner, warscrollId)];
  if (old && old.status === 'battlefield') destroyUnit(ctx, old, 'Realmsphere Mastery');
  destroyUnit(ctx, target, 'Realmsphere Mastery');
  if (!setUpManifestation(ctx, zonn, warscrollId, 99, 0)) return;
  // Set it up near where the target was, in place of near Zonn.
  const summon = ctx.s.stack.pop();
  if (summon?.t !== 'place') return;
  ctx.s.stack.push({
    t: 'place',
    unit: summon.unit,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: REALMSPHERE_GAP,
    relocate: { kind: 'sphere', point, reach },
  });
}

/** Any hero phase: your own through the unit's options, the enemy's asked at its start. */
CS8_ACTIVATED.push({
  ids: [REALMSPHERE_ID],
  name: 'Realmsphere Mastery',
  label: 'Realmsphere Mastery',
  phase: 'hero',
  targets: (scenario, state, unit) => realmsphereTargets(scenario, state, unit),
  use: (ctx, unit, [target]) => {
    if (target) realmsphere(ctx, unit, target);
  },
});

function askRealmsphere(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (s.phase !== 'hero' || s.active === player) return;
  for (const zonn of unitsOf(s, player)) {
    if (zonn.status !== 'battlefield' || !carries(scenario, zonn, REALMSPHERE_ID)) continue;
    if (armyUsed(s, player, `${zonn.id}:${REALMSPHERE_ID}`)) continue;
    const targets = realmsphereTargets(scenario, s, zonn);
    if (targets.length === 0) continue;
    pushPackChoice(ctx, {
      packId: COS_PACK_ID,
      player,
      key: REALMSPHERE_ASK_KEY,
      title: 'Realmsphere Mastery',
      prompt: `Use ${zonn.name}'s Realmsphere Mastery on an enemy manifestation?`,
      options: targets.map((t) => ({ id: t.id, label: t.name })),
      min: 0,
      max: 1,
      defaults: [],
      data: { zonn: zonn.id },
    });
    return;
  }
}

function answerRealmsphereAsk(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const zonn = ctx.s.units[String(frame.data?.zonn ?? '')];
  const target = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (zonn && target) realmsphere(ctx, zonn, target);
}

// ─── CS12: the NPC plays Cities of Sigmar ───────────────────────────────────────────────

/** How much the NPC wants `target` as the target of one of its abilities (I265). */
function npcTargetScore(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  id: string,
): number {
  const target = state.units[id];
  if (!target) return 0;
  const pts = profileOf(scenario, target).points;
  if (target.owner !== player) return pts;
  return (inCombat(scenario, state, target) ? 100000 : 0) + pts;
}

function npcBest(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  ids: readonly string[],
): string {
  return [...ids].sort(
    (a, b) =>
      npcTargetScore(scenario, state, player, b) - npcTargetScore(scenario, state, player, a) ||
      (a < b ? -1 : 1),
  )[0]!;
}

/** The pack's option as an action against its best targets. */
function npcOptionAction(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  unit: string,
  option: Extract<UnitOption, { t: 'ability' }>,
): Action {
  const base = {
    t: 'ability' as const,
    unit,
    abilityId: option.abilityId,
    ...(option.choice !== undefined ? { choice: option.choice } : {}),
  };
  if (option.targets.length === 0) return base;
  if ((option.maxTargets ?? 1) > 1) {
    const ranked = [...option.targets].sort(
      (a, b) =>
        npcTargetScore(scenario, state, player, b) - npcTargetScore(scenario, state, player, a) ||
        (a < b ? -1 : 1),
    );
    return { ...base, targets: ranked.slice(0, option.maxTargets) };
  }
  return { ...base, target: npcBest(scenario, state, player, option.targets) };
}

/** True when the action is legal and the unit is not offered the same option again after it. */
function npcTakes(engine: Engine, state: GameState, action: Action): boolean {
  if (action.t !== 'ability') return false;
  try {
    const next = engine.apply(state, action).state;
    const again = engine
      .unitOptions(next, action.unit)
      .some(
        (o) =>
          o.t === 'ability' &&
          o.abilityId === action.abilityId &&
          (o.choice ?? '') === (action.choice ?? ''),
      );
    return !again;
  } catch {
    return false;
  }
}

/**
 * The NPC uses every Cities of Sigmar activated ability it is offered in its own turn, and every
 * start-of-combat ability, against the target worth the most points (friendly targets in combat
 * first). Pack questions keep their defaults (I265).
 */
export const CITIES_OF_SIGMAR_NPC: NpcHook = {
  packId: COS_PACK_ID,
  factions: [COS_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (!d) return null;
    const { scenario } = engine;
    if (d.kind === 'reaction' && d.player === player) {
      for (const option of d.options) {
        if (option.ability !== 'pack' || !option.unit || !option.abilityId) continue;
        const targets = option.targets ?? [];
        const action: Action =
          targets.length === 0
            ? { t: 'ability', unit: option.unit, abilityId: option.abilityId }
            : {
                t: 'ability',
                unit: option.unit,
                abilityId: option.abilityId,
                target: npcBest(scenario, state, player, targets),
              };
        if (npcTakes(engine, state, action)) return action;
      }
      return null;
    }
    if (d.kind !== 'main' || state.active !== player) return null;
    for (const unit of unitsOf(state, player)) {
      if (unit.status !== 'battlefield') continue;
      for (const option of CITIES_OF_SIGMAR_EXTENSION.unitOptions!(scenario, state, unit, d)) {
        if (option.t !== 'ability') continue;
        const action = npcOptionAction(scenario, state, player, unit.id, option);
        if (npcTakes(engine, state, action)) return action;
      }
    }
    return null;
  },
};
registerNpcHook(CITIES_OF_SIGMAR_NPC);
