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
 * The faction is a core `EngineExtension` (pack id `ogor-mawtribes`). Readings are I300 to I306
 * in docs/RULES-DECISIONS.md.
 */
import {
  addEffect,
  controlOf,
  effectsOnUnit,
  registerAbility,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal, rollD3 } from '../../engine/ctx.js';
import { destroyUnit, inflictMortalDamage } from '../../engine/damage.js';
import {
  pushPackChoice,
  registerExtension,
  registerNpcHook,
  type EngineExtension,
  type NpcHook,
} from '../../engine/extensions.js';
import { PILE_IN_DISTANCE } from '../../engine/movement.js';
import { terrainFeatures, type OvergrowthFeature } from '../../engine/overgrowth.js';
import {
  COMBAT_RANGE,
  enemiesInCombat,
  hasKeyword,
  inCombat,
  modelsWithinRangeOf,
  opponent,
  profileOf,
  unitFootprints,
  unitsOf,
  unitsWithin,
} from '../../engine/query.js';
import { EMERGE_GAP } from '../../engine/relocate.js';
import { registerReserveDeploy, undeployed } from '../../engine/reserve.js';
import { footprintDistanceToPolygon } from '../../geom/index.js';
import type {
  Action,
  Decision,
  Engine,
  GameState,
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

function answerEatTarget(ctx: Ctx, player: PlayerId, unitId: string, ids: readonly string[]): void {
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
  if (unit.status === 'battlefield') askMeal(ctx, player, unit);
}

function askMeal(ctx: Ctx, player: PlayerId, unit: UnitState): void {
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
    data: { unit: unit.id },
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

function answerMeal(ctx: Ctx, player: PlayerId, unitId: string, ids: readonly string[]): void {
  const unit = ctx.s.units[unitId];
  if (unit && ids[0]) eatMeal(ctx, unit, ids[0] as MealId);
  askEatUnit(ctx, player);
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

/** Whether `unit` used one of its RAMPAGE abilities this turn. */
function usedRampage(scenario: Scenario, unit: UnitState): boolean {
  const used = unit.abilitiesUsed ?? [];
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

// ─── The extension ────────────────────────────────────────────────────────────────

export const OGOR_MAWTRIBES_EXTENSION: EngineExtension = {
  packId: OGOR_PACK_ID,
  factions: [OGOR_FACTION],
  initArmy() {
    return {};
  },
  startOfTurn(ctx, player) {
    const st = readState(ctx.s, player);
    if (!st.fed && !st.eaten && !st.eatenTargets) return;
    const state = stateOf(ctx.s, player);
    delete state.fed;
    delete state.eaten;
    delete state.eatenTargets;
  },
  startOfPhase(ctx, player) {
    updateMysteryMeat(ctx, player);
    askClosingTheJaws(ctx, player);
  },
  afterAction(ctx, player) {
    noteFed(ctx, player);
    settleHeadButcher(ctx, player);
    updateMysteryMeat(ctx, player);
  },
  afterActionChoices(ctx, player) {
    demolishWithButcher(ctx, player);
  },
  turnEndChoices(ctx, player) {
    // The last question pushed is asked first: Eat 'Em Alive, then Hungry Sinkhole.
    askSinkhole(ctx, player);
    askEatUnit(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...bullChargeOption(scenario, state, unit, decision),
      ...feedOption(scenario, state, unit, decision),
      ...stepAwayOption(scenario, state, unit, decision),
    ];
  },
  endOfPhaseOptions(scenario, state, player) {
    return bullChargeReactions(scenario, state, player);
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
        answerEatTarget(ctx, frame.player, unit, ids);
        return;
      case EAT_MEAL_KEY:
        answerMeal(ctx, frame.player, unit, ids);
        return;
      case CLOSE_KEY:
        if (ids[0] === 'yes' && trackingHero(ctx.s, frame.player)) closeTheJaws(ctx, frame.player);
        return;
      case SINK_KEY:
        resolveSinkhole(ctx, frame.player, ids[0]);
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
        if (option.ability !== 'pack' || option.abilityId !== BULL_CHARGE_ID) continue;
        const unit = state.units[option.unit];
        if (!unit) continue;
        const action: Action = {
          t: 'ability',
          unit: option.unit,
          abilityId: BULL_CHARGE_ID,
          target: npcBullTarget(engine, state, unit, option.targets ?? []),
        };
        if (npcTakes(engine, state, action)) return action;
      }
      return null;
    }
    if (d.kind !== 'main' || state.active !== player || state.stack.length !== 0) return null;
    for (const unit of unitsOf(state, player)) {
      if (unit.status !== 'battlefield') continue;
      for (const option of OGOR_MAWTRIBES_EXTENSION.unitOptions!(scenario, state, unit, d)) {
        if (option.t !== 'ability') continue;
        if (option.abilityId === STEP_AWAY_ID && unit.damage < NPC_STEP_AWAY_DAMAGE) continue;
        const action: Action =
          option.targets.length === 0
            ? { t: 'ability', unit: unit.id, abilityId: option.abilityId }
            : {
                t: 'ability',
                unit: unit.id,
                abilityId: option.abilityId,
                target:
                  option.abilityId === BULL_CHARGE_ID
                    ? npcBullTarget(engine, state, unit, option.targets)
                    : option.targets[0]!,
              };
        if (npcTakes(engine, state, action)) return action;
      }
    }
    return null;
  },
};
registerNpcHook(OGOR_MAWTRIBES_NPC);
