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
 * The faction is a core `EngineExtension` (pack id `blades-of-khorne`). Readings are I401 to
 * I411 in docs/RULES-DECISIONS.md. The app has no place that shows a faction's own resource, so
 * the blood tithe pool is shown in the Skulls for the Skull Throne question and in the log (I411).
 */
import {
  addEffect,
  effectsOnUnit,
  registerAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { priestLevelOf, remainingPowerLevel } from '../../engine/abilities/magic.js';
import { hasManifestationAbility, WILD_FORM_ID } from '../../engine/abilities/manifestations.js';
import { chargeReaches } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { illegal, roll2D6, rollD3, rollD6 } from '../../engine/ctx.js';
import { allocateDamage, destroyUnit, inflictMortalDamage } from '../../engine/damage.js';
import {
  pushPackChoice,
  registerExtension,
  registerNpcHook,
  type EngineExtension,
  type NpcHook,
} from '../../engine/extensions.js';
import {
  COMBAT_RANGE,
  footprintWhollyWithin,
  hasKeyword,
  inCombat,
  isFactionTerrainUnit,
  modelFootprint,
  opponent,
  profileOf,
  unitDistance,
  unitFootprints,
  unitsOf,
  unitsWithin,
} from '../../engine/query.js';
import type { Modifier } from '../core/modifiers.js';
import type {
  Action,
  Decision,
  Frame,
  GameState,
  PlayerId,
  ReactionOption,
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

registerAbility({
  id: BLOOD_DRENCHED_ID,
  name: 'Blood-drenched',
  kind: 'activated',
  bsdata: true,
  // Wild-eyed Brutality: positive modifiers to the target's save rolls are ignored.
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit ? { ignorePositiveSaveModifiers: true } : {},
  effectWeaponFor: (eff, unit, weapon, scenario) => {
    if (unit.id !== eff.targetUnit || !isBloodHungry(weapon)) return weapon;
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
  },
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
  const legal = scornTargets(ctx.scenario, ctx.s, player).map((u) => u.id);
  if (ids.length > SCORN_TARGETS || ids.some((id) => !legal.includes(id))) {
    illegal('Divine Scorn: pick up to 3 enemy Wizards or Priests within 6".');
  }
  markArmyUsed(ctx.s, player, DIVINE_SCORN_ID);
  const st = stateOf(ctx.s, player);
  for (const id of ids) {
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
        !isFactionTerrainUnit(scenario, u) &&
        (!u.isManifestation || u.owner !== player) &&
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
    unlocked(state, sit.attacker.owner, CLEAVE_WIDE_ID) &&
    isKhorne(scenario, sit.attacker)
  ) {
    out.push({ stat: 'hit', value: 1, source: 'Cleave Wide the Grin of Khorne' });
  }
  if (
    sit.mode === 'shoot' &&
    sit.target.owner !== sit.attacker.owner &&
    unlocked(state, sit.target.owner, GLORIOUS_COMBAT_ID) &&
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

// ─── The extension ────────────────────────────────────────────────────────────────

export const BLADES_OF_KHORNE_EXTENSION: EngineExtension = {
  packId: KHORNE_PACK_ID,
  factions: [KHORNE_FACTION],
  initArmy() {
    return { tithe: 0 };
  },
  startOfTurn(ctx, player) {
    endScorn(ctx, player);
    // The last question pushed is asked first: Skulls for the Skull Throne, then Divine Scorn.
    askScorn(ctx, player);
    askSkulls(ctx, player);
  },
  afterAction(ctx, player) {
    settleMurderlust(ctx, player);
    settleLeaving(ctx, player);
    earnTithe(ctx, player);
  },
  afterActionChoices(ctx, player) {
    const from = ctx.events.length;
    altarDestroyed(ctx, player);
    earnTithe(ctx, player, from);
    askMurderlust(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...mysticOption(scenario, state, unit, decision),
      ...altarOptions(scenario, state, unit, decision),
    ];
  },
  startOfCombatOptions(scenario, state, player) {
    return punishOptions(scenario, state, player);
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
      default:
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
 */
export const BLADES_OF_KHORNE_NPC: NpcHook = {
  packId: KHORNE_PACK_ID,
  factions: [KHORNE_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (!d) return null;
    const { scenario } = engine;
    if (d.kind === 'reaction' && d.player === player) {
      const punish = d.options.find(
        (o) => o.ability === 'pack' && o.abilityId === PUNISH_THE_PACIFIST_ID,
      );
      if (punish && npcPunishWorth(scenario, state, player)) {
        return { t: 'ability', unit: punish.unit, abilityId: PUNISH_THE_PACIFIST_ID };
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
    return null;
  },
};

function npcAbility(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  option: Extract<UnitOption, { t: 'ability' }>,
): Action | null {
  switch (option.abilityId) {
    case MURDER_THE_MYSTIC_ID: {
      const value = (id: string) => profileOf(scenario, state.units[id]!).banishment ?? 7;
      const targets = [...option.targets]
        .sort((a, b) => value(a) - value(b))
        .slice(0, MYSTIC_TARGETS);
      return { t: 'ability', unit: unit.id, abilityId: option.abilityId, targets };
    }
    case ASCEND_THE_ALTAR_ID:
      return option.targets[0]
        ? { t: 'ability', unit: unit.id, abilityId: option.abilityId, target: option.targets[0] }
        : null;
    case HATRED_OF_SORCERY_ID:
      return { t: 'ability', unit: unit.id, abilityId: option.abilityId };
    case DESCEND_THE_ALTAR_ID:
      return state.round >= NPC_DESCEND_ROUND
        ? { t: 'ability', unit: unit.id, abilityId: option.abilityId }
        : null;
    default:
      return null;
  }
}

registerNpcHook(BLADES_OF_KHORNE_NPC);

/** The Blood-drenched effect on `unit`, if it is drenched. */
export const drenchedEffect = (state: GameState, unit: UnitState) =>
  effectsOnUnit(state, unit.id).find((e) => e.id === BLOOD_DRENCHED_ID);
