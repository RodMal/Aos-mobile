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
  registerAbility,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { illegal } from '../../engine/ctx.js';
import {
  pushPackChoice,
  registerExtension,
  type EngineExtension,
} from '../../engine/extensions.js';
import {
  enemiesInCombat,
  hasKeyword,
  opponent,
  profileOf,
  unitsOf,
  unitWhollyWithin,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type {
  Decision,
  GameState,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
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

/** Whether `unit` is under orders this battle round (Form Up). */
export const underOrders = (state: GameState, unit: UnitState): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === UNDER_ORDERS_ID);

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
  const lead = ctx.s.units[leadId];
  if (!lead || !formUpLeads(ctx.scenario, ctx.s, player).some((u) => u.id === leadId)) {
    illegal('That unit cannot use Form Up now.');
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
      (e) => !(e.id === UNDER_ORDERS_ID && e.owner === player),
    );
    askFormUp(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...takeAimOption(state, unit, decision, scenario),
      ...cosmopolitanOption(scenario, state, unit, decision),
    ];
  },
  startOfCombatOptions(scenario, state, player) {
    return unitsOf(state, player).flatMap((u) => hurlOption(scenario, state, u));
  },
  useAbility(ctx, action) {
    if (action.abilityId === TAKE_AIM_ID) {
      useTakeAim(ctx, action.unit, action.choice);
      return true;
    }
    if (action.abilityId === HURL_THEM_BACK_ID) {
      useHurl(ctx, action.unit);
      return true;
    }
    if (action.abilityId === COSMOPOLITAN_LEADER_ID) {
      useCosmopolitan(ctx, action.unit, action.targets ?? (action.target ? [action.target] : []));
      return true;
    }
    return false;
  },
  onChoice(ctx, frame, ids) {
    if (frame.key === LEAD) {
      if (ids[0]) askPartners(ctx, frame.player, ids[0]);
      return;
    }
    if (frame.key === PARTNERS) {
      giveOrders(ctx, frame.player, String(frame.data?.lead ?? ''), ids);
    }
  },
};

registerExtension(CITIES_OF_SIGMAR_EXTENSION);
