/**
 * The Sylvaneth abilities a player chooses to use in the hero, shooting and combat phases and at
 * the end of a turn (SY2), outside the built-in list. Hand-written from
 * data/factions/sylvaneth.json and keyed by BSData id; readings from I802 in
 * docs/RULES-DECISIONS.md. `sylvanethExtension.ts` hooks them into the engine.
 *
 * Most follow one pattern, a row of `POWERS`: a window, how often it may be used, its legal
 * targets now, and what it does. The others are questions (`pushPackChoice`): Memories Of The
 * Fallen at the start of a hero phase, Latching Paraspites, Wychwood Glaive and Amulet of
 * Resonance at the end of a turn, and Lash And Tangle after Covering Fire.
 */
import type { Weapon } from '../../data/profile.js';
import {
  abilitiesOf,
  addEffect,
  effectsOnUnit,
  registerAbility,
  ritualPointsBarred,
} from '../../engine/abilities/effects.js';
import { priestLevelOf } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6, d6s, illegal, rollD3 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage, slayOneModel } from '../../engine/damage.js';
import { pushPackChoice } from '../../engine/extensions.js';
import { inCreepingOvergrowth, isAwakenedWyldwood } from '../../engine/overgrowth.js';
import {
  COMBAT_RANGE,
  enemiesInCombat,
  enemiesOrTerrainWithin,
  hasKeyword,
  isFactionTerrainUnit,
  modelsWithinRangeOf,
  opponent,
  profileOf,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
  combatTargets,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type {
  Action,
  Decision,
  EffectExpiry,
  GameState,
  PackChoiceFrame,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitId,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import { unitDistanceFromFriendlyTerritory } from '../core/tactics/shared.js';

export const SYLVANETH_PACK_ID = 'sylvaneth';

export const SACRED_QUARRY_ID = 'c880-7052-a9f5-e4dd';
export const MEMORIES_ID = '5e1f-17c8-15aa-6e7f';
export const SOULSHRIEK_ID = '59a8-f26c-1cfe-79dc';
export const TANGLETHORN_ID = 'f8bc-87ef-48a3-3228';
export const CRASHING_IMPACT_ID = 'e345-a493-20a8-a099';
export const STEADY_AIM_ID = 'ff9f-8de9-ac4b-806f';
export const PARASPITES_ID = '2d25-2464-ce12-1c8a';
export const ELDEST_ID = 'e098-e999-62c9-9fdb';
export const DEAFENING_DRONE_ID = '5619-8dcb-deb0-fc9';
export const STRANGLING_GRASP_ID = '8fb-4487-5931-ee4';
export const LASH_AND_TANGLE_ID = '34c7-4f3e-b37f-8155';
export const SLAY_THE_TRESPASSERS_ID = 'b66d-c010-9494-b5b4';
export const ANGER_THE_HIVE_ID = '78bc-c21d-2d75-b7e7';
export const DARK_FOREST_ID = '36d8-51ba-515f-9e13';
export const SEED_OF_REBIRTH_ID = '903-c2e1-8982-3ae6';
export const NECTAR_ID = '95a9-63d1-425c-7b7e';
export const GLAIVE_ID = 'f04-8155-a9be-9320';
export const AMULET_ID = '36b2-9890-eb18-e9a1';
export const IRONBARK_ID = 'd760-0fd5-6026-bdfe';

const STRANGLEROOTS = 'Strangleroots';
/** Marks the Amulet's bearer in `abilitiesUsed` once it erupted, or rage dice were spent for it. */
const AMULET_READY = `${AMULET_ID}:ready`;
/** Marks the bearer of the Aspect of Ironbark for the battle once its re-rolls came to 10 or more. */
const IRONBARK_SPENT = `${IRONBARK_ID}:spent`;

// ─── Shared helpers ────────────────────────────────────────────────────────────

export const carries = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

/** A unit of an army: not faction terrain and not a manifestation. */
export const isArmyUnit = (scenario: Scenario, unit: UnitState): boolean =>
  !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

export const isSylvaneth = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, 'SYLVANETH');

export const note = (ctx: Ctx, text: string): void => {
  ctx.events.push({ t: 'note', text });
};

export const usedThisTurn = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(id);
export const usedThisBattle = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerBattle ?? []).includes(id);
export const usedByUnit = (unit: UnitState, id: string): boolean =>
  (unit.abilitiesUsed ?? []).includes(id);

export function markTurn(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
}
export function markBattle(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), id];
}
export function markUnit(unit: UnitState, id: string): void {
  if (!usedByUnit(unit, id)) unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), id];
}

export const formationHas = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].formation.abilities.some((a) => a.id === id);

/** Enemy units (not faction terrain) `unit` can see, within `range` when one is given. */
export const visibleEnemies = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range = Infinity,
): UnitState[] =>
  unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      e.status === 'battlefield' &&
      !isFactionTerrainUnit(scenario, e) &&
      (range === Infinity || unitsWithin(scenario, unit, e, range)) &&
      isUnitVisible(scenario, state, unit, e),
  );

export const engaged = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  enemiesInCombat(scenario, state, unit).filter((e) => !isFactionTerrainUnit(scenario, e));

const isCompanion = (weapon: Weapon): boolean => weapon.abilities.some((a) => a.t === 'companion');

/** `weapon` with `n` added to its Attacks; Companion weapons gain nothing from a bonus (I9). */
function attacksBy(weapon: Weapon, n: number): Weapon {
  if (weapon.kind !== 'melee' || (n > 0 && isCompanion(weapon))) return weapon;
  // An Attacks characteristic is never less than 1.
  const plus =
    weapon.attacks.n === 0 ? Math.max(1, weapon.attacks.plus + n) : weapon.attacks.plus + n;
  return { ...weapon, attacks: { ...weapon.attacks, plus } };
}

export function layEffect(
  ctx: Ctx,
  id: string,
  name: string,
  source: UnitState,
  target: UnitState,
  expires: EffectExpiry,
  data?: Record<string, string | number | boolean>,
): void {
  addEffect(ctx.s, {
    id,
    name,
    sourceUnit: source.id,
    targetUnit: target.id,
    owner: source.owner,
    expires,
    ...(data ? { data } : {}),
  });
}

export function rollOne(ctx: Ctx, player: PlayerId, label: string): number {
  const roll = d6(ctx);
  ctx.events.push({ t: 'roll', player, label, dice: [roll] });
  return roll;
}

const affects = (state: GameState, unit: UnitState, id: string): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === id);

// ─── The abilities with one pattern ───────────────────────────────────────────

/** When an ability may be used. `combat` is the start-of-combat window of either player's turn. */
type PowerWindow =
  'yourHero' | 'enemyHero' | 'anyHero' | 'yourMovement' | 'yourShooting' | 'combat';

export interface Power {
  id: string;
  name: string;
  window: PowerWindow;
  once: 'turn' | 'battle' | 'unit';
  /** Its legal targets now, or `[]` when it cannot be used. With `self`, the unit itself. */
  targets: (scenario: Scenario, state: GameState, unit: UnitState) => UnitState[];
  /** The ability picks no target: it is offered while `targets` finds anything. */
  noTarget?: boolean;
  /** It is only used up once its questions are answered, so `use` records that itself. */
  asksFirst?: boolean;
  use: (ctx: Ctx, unit: UnitState, target: UnitState, targets: UnitState[]) => void;
}

/** Tanglethorn Thicket and Crashing Impact: a dice for each model in combat with the target. */
function impact(name: string): Power['use'] {
  return (ctx, unit, target) => {
    const models = modelsWithinRangeOf(ctx.scenario, unit, target, COMBAT_RANGE).length;
    const dice = d6s(ctx, models);
    ctx.events.push({ t: 'roll', player: unit.owner, label: name, dice });
    const mortal = dice.filter((d) => d >= 3).length;
    note(ctx, `${name}: ${mortal} mortal damage to ${target.name}.`);
    if (mortal > 0) inflictMortalDamage(ctx, target, mortal, name);
  };
}

export const POWERS: Power[] = [
  {
    id: SLAY_THE_TRESPASSERS_ID,
    name: 'Slay The Trespassers!',
    window: 'yourHero',
    once: 'turn',
    targets: (scenario, state, unit) =>
      unitsOf(state, opponent(unit.owner)).filter(
        (e) =>
          e.status === 'battlefield' &&
          !isFactionTerrainUnit(scenario, e) &&
          (inCreepingOvergrowth(scenario, state, e, unit.owner) ||
            (unitDistanceFromFriendlyTerritory(scenario, unit.owner, e) <= 0 &&
              isUnitVisible(scenario, state, unit, e))),
      ),
    use: (ctx, unit, target) => {
      const roll = rollOne(ctx, unit.owner, 'Slay The Trespassers!');
      if (roll < 3) return note(ctx, 'Slay The Trespassers!: no effect.');
      layEffect(ctx, SLAY_THE_TRESPASSERS_ID, 'Slay The Trespassers!', unit, target, 'turn');
      note(
        ctx,
        `Slay The Trespassers!: +1 to wound for combat attacks on ${target.name} this turn.`,
      );
    },
  },
  {
    id: DARK_FOREST_ID,
    name: 'Spirit of The Dark Forest',
    window: 'enemyHero',
    once: 'battle',
    targets: (scenario, state, unit) =>
      visibleEnemies(scenario, state, unit).filter((e) => hasKeyword(scenario, e, 'HERO')),
    use: (ctx, unit, target) => {
      layEffect(ctx, DARK_FOREST_ID, 'Spirit of The Dark Forest', unit, target, 'turn');
      note(ctx, `Spirit of The Dark Forest: ${target.name}'s Move is halved this turn.`);
    },
  },
  {
    id: STEADY_AIM_ID,
    name: 'Steady Aim',
    window: 'yourShooting',
    once: 'turn',
    noTarget: true,
    // A Redeploy or a Power Through marks the unit as moved too.
    targets: (_scenario, _state, unit) =>
      unit.moved === null && !unit.setUpThisTurn && !unit.shot ? [unit] : [],
    use: (ctx, unit) => {
      layEffect(ctx, STEADY_AIM_ID, 'Steady Aim', unit, unit, 'turn');
      note(ctx, `Steady Aim: +1 to hit for ${unit.name}'s shooting attacks this turn.`);
    },
  },
  {
    id: ANGER_THE_HIVE_ID,
    name: 'Anger The Hive',
    window: 'yourShooting',
    once: 'unit',
    targets: (scenario, state, unit) =>
      unit.setUpThisTurn || unit.shot ? [] : visibleEnemies(scenario, state, unit, 9),
    use: (ctx, unit, target) => {
      layEffect(ctx, ANGER_THE_HIVE_ID, 'Anger The Hive', unit, unit, 'phase', {
        target: target.id,
      });
      note(ctx, `Anger The Hive: 10 more ranged attacks this phase, all at ${target.name}.`);
    },
  },
  {
    id: LASH_AND_TANGLE_ID,
    name: 'Lash And Tangle',
    window: 'yourShooting',
    once: 'turn',
    targets: (_scenario, state, unit) => lashed(state, unit),
    use: (ctx, unit, target) => {
      const bonus = inCreepingOvergrowth(ctx.scenario, ctx.s, target, unit.owner) ? 1 : 0;
      const roll = rollOne(ctx, unit.owner, 'Lash And Tangle');
      if (roll + bonus < 3) return note(ctx, 'Lash And Tangle: no effect.');
      layEffect(ctx, LASH_AND_TANGLE_ID, 'Lash And Tangle', unit, target, 'startOfNextTurn');
      note(ctx, `Lash And Tangle: -1 to hit for ${target.name}'s attacks until your next turn.`);
    },
  },
  {
    id: SOULSHRIEK_ID,
    name: 'Soulshriek',
    window: 'combat',
    once: 'turn',
    noTarget: true,
    targets: (scenario, state, unit) =>
      unitsOf(state, unit.owner).filter(
        (u) =>
          u.status === 'battlefield' &&
          hasKeyword(scenario, u, 'REVENANT') &&
          !hasKeyword(scenario, u, 'HERO') &&
          unitWhollyWithin(scenario, unit, u, 12) &&
          isUnitVisible(scenario, state, unit, u),
      ),
    use: (ctx, unit, _target, targets) => {
      for (const t of targets) layEffect(ctx, SOULSHRIEK_ID, 'Soulshriek', unit, t, 'phase');
      note(ctx, `Soulshriek: ${targets.map((t) => t.name).join(', ')} this phase.`);
    },
  },
  {
    id: TANGLETHORN_ID,
    name: 'Tanglethorn Thicket',
    window: 'combat',
    once: 'unit',
    targets: (scenario, state, unit) => engaged(scenario, state, unit).filter((e) => e.charged),
    use: impact('Tanglethorn Thicket'),
  },
  {
    id: CRASHING_IMPACT_ID,
    name: 'Crashing Impact',
    window: 'combat',
    once: 'unit',
    // Enemy faction terrain within combat range is a target too (owner, I831).
    targets: (scenario, state, unit) =>
      unit.charged ? enemiesOrTerrainWithin(scenario, state, unit, COMBAT_RANGE) : [],
    use: impact('Crashing Impact'),
  },
  {
    id: ELDEST_ID,
    name: 'Eldest Of Elders',
    window: 'combat',
    once: 'turn',
    noTarget: true,
    // The Treelord Ancient is a Forest Elder within its own combat range (as for War-horn, I91).
    targets: (scenario, state, unit) =>
      unitsOf(state, unit.owner).filter(
        (u) =>
          u.status === 'battlefield' &&
          hasKeyword(scenario, u, 'FOREST ELDER') &&
          (u.id === unit.id || unitsWithin(scenario, unit, u, COMBAT_RANGE)),
      ),
    use: (ctx, unit, _target, targets) => {
      const dice = d6s(ctx, targets.length);
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Eldest Of Elders', dice });
      const inspired = targets.filter((_, i) => dice[i]! >= 3);
      for (const t of inspired) {
        layEffect(ctx, ELDEST_ID, 'Eldest Of Elders', unit, t, 'startOfNextTurn');
      }
      note(
        ctx,
        inspired.length > 0
          ? `Eldest Of Elders: +1 to hit for combat attacks by ${inspired.map((t) => t.name).join(', ')} until your next turn.`
          : 'Eldest Of Elders: no effect.',
      );
    },
  },
  {
    id: DEAFENING_DRONE_ID,
    name: 'Deafening Drone',
    window: 'combat',
    once: 'turn',
    targets: (scenario, state, unit) => (unit.charged ? [] : combatTargets(scenario, state, unit)),
    use: (ctx, unit, target) => {
      layEffect(ctx, DEAFENING_DRONE_ID, 'Deafening Drone', unit, target, 'turn');
      note(ctx, `Deafening Drone: -1 Attacks for ${target.name}'s melee weapons this turn.`);
    },
  },
  {
    id: STRANGLING_GRASP_ID,
    name: 'Strangling Grasp',
    window: 'combat',
    once: 'turn',
    targets: (scenario, state, unit) => visibleEnemies(scenario, state, unit, 10),
    use: (ctx, unit, target) => {
      const roll = rollOne(ctx, unit.owner, 'Strangling Grasp');
      const health = profileOf(ctx.scenario, target).health;
      if (roll <= health) {
        return note(ctx, `Strangling Grasp: not above ${target.name}'s Health of ${health}.`);
      }
      note(ctx, `Strangling Grasp: 1 model in ${target.name} is slain.`);
      slayOneModel(ctx, target, 'Strangling Grasp');
    },
  },
  {
    id: NECTAR_ID,
    name: 'Amberglade Nectar',
    window: 'combat',
    once: 'battle',
    targets: (scenario, state, unit) =>
      enemiesOrTerrainWithin(scenario, state, unit, 6).filter((e) =>
        isUnitVisible(scenario, state, unit, e),
      ),
    use: (ctx, unit, target) => {
      layEffect(ctx, NECTAR_ID, 'Amberglade Nectar', unit, target, 'turn');
      note(
        ctx,
        `Amberglade Nectar: +1 Damage for Companion weapons of friendly Sylvaneth units attacking ${target.name} this turn.`,
      );
    },
  },
];

/** Adds the abilities of another file to the table (SY3). */
export function addPowers(powers: readonly Power[]): void {
  POWERS.push(...powers);
}

const inWindow = (state: GameState, unit: UnitState, window: PowerWindow): boolean => {
  switch (window) {
    case 'yourHero':
      return state.phase === 'hero' && state.active === unit.owner;
    case 'enemyHero':
      return state.phase === 'hero' && state.active !== unit.owner;
    case 'anyHero':
      return state.phase === 'hero';
    case 'yourMovement':
      return state.phase === 'movement' && state.active === unit.owner;
    case 'yourShooting':
      return state.phase === 'shooting' && state.active === unit.owner;
    case 'combat':
      return state.phase === 'combat';
  }
};

export const powerUsed = (state: GameState, unit: UnitState, p: Power): boolean =>
  p.once === 'turn'
    ? usedThisTurn(state, unit.owner, p.id)
    : p.once === 'battle'
      ? usedThisBattle(state, unit.owner, p.id)
      : usedByUnit(unit, p.id);

/** Records a use of `power` by `unit`. */
export function markPower(state: GameState, unit: UnitState, power: Power): void {
  if (power.once === 'turn') markTurn(state, unit.owner, power.id);
  else if (power.once === 'battle') markBattle(state, unit.owner, power.id);
  else markUnit(unit, power.id);
}

/** The powers `unit` could use now in `window`, with their targets. */
export function readyPowers(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  window: PowerWindow,
): { power: Power; targets: UnitState[] }[] {
  if (unit.status !== 'battlefield' || !inWindow(state, unit, window)) return [];
  return POWERS.flatMap((power) => {
    if (power.window !== window || !carries(scenario, unit, power.id)) return [];
    if (powerUsed(state, unit, power)) return [];
    const targets = power.targets(scenario, state, unit);
    return targets.length > 0 ? [{ power, targets }] : [];
  });
}

const optionOf = ({ power, targets }: { power: Power; targets: UnitState[] }): UnitOption => ({
  t: 'ability',
  abilityId: power.id,
  name: power.name,
  kind: 'activated',
  targets: power.noTarget ? [] : targets.map((t) => t.id),
});

const reactionOf = (
  unit: UnitState,
  { power, targets }: { power: Power; targets: UnitState[] },
): ReactionOption => ({
  ability: 'pack',
  abilityId: power.id,
  name: power.name,
  unit: unit.id,
  cost: 0,
  ...(power.noTarget ? {} : { targets: targets.map((t) => t.id) }),
});

// ─── Sacred Quarry (Followers Of Kurnoth) ─────────────────────────────────────

/** Sacred Quarry is offered on the unit it would be used for: the picked unit is the target. */
function quarryOption(scenario: Scenario, state: GameState, unit: UnitState): UnitOption[] {
  return formationHas(scenario, unit.owner, SACRED_QUARRY_ID) &&
    !usedThisTurn(state, unit.owner, SACRED_QUARRY_ID) &&
    isArmyUnit(scenario, unit) &&
    isSylvaneth(scenario, unit)
    ? [
        {
          t: 'ability',
          abilityId: SACRED_QUARRY_ID,
          name: 'Sacred Quarry',
          kind: 'activated',
          targets: [],
        },
      ]
    : [];
}

/** The enemy general and the enemy Warmasters on the battlefield. */
export const quarryOf = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, opponent(player)).filter(
    (e) =>
      e.status === 'battlefield' &&
      !e.isManifestation &&
      (scenario.armies[e.owner].units[e.armyIndex]?.general === true ||
        hasKeyword(scenario, e, 'WARMASTER')),
  );

registerAbility({
  id: SACRED_QUARRY_ID,
  name: 'Sacred Quarry',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit, scenario, state) =>
    sit.attacker.id === eff.targetUnit &&
    quarryOf(scenario, state, eff.owner).some((q) =>
      unitWhollyWithin(scenario, q, sit.attacker, 12),
    )
      ? [{ stat: 'hit', value: 1, source: 'Sacred Quarry' }]
      : [],
});

// ─── State kept for "this turn" and "the previous turn" ────────────────────────

/** The extension's army state, made only for an army that needs it. */
interface SylvanethState {
  /** Friendly Sylvaneth units and Wyldwoods seen destroyed (Memories Of The Fallen). */
  down?: UnitId[];
  /** How many were destroyed this turn, and how many in the previous turn. */
  fallen?: { now: number; before: number };
  /** Enemy units the Glaive's bearer damaged in combat this turn. */
  glaive?: { turn: string; targets: UnitId[] };
  /** Enemy units each unit's Strangleroots damaged this turn. */
  lash?: { turn: string; by: { [unit: string]: UnitId[] } };
}

const read = (state: GameState, player: PlayerId): SylvanethState =>
  (state.players[player].ext?.[SYLVANETH_PACK_ID] ?? {}) as SylvanethState;

function write(state: GameState, player: PlayerId, change: SylvanethState): void {
  const p = state.players[player];
  p.ext = { ...p.ext, [SYLVANETH_PACK_ID]: { ...read(state, player), ...change } } as typeof p.ext;
}

const turnKey = (state: GameState): string => `${state.round}:${state.turnIndex}`;

/** The events of the turn being played: an action can end one turn and start the next. */
function eventsThisTurn(ctx: Ctx): Ctx['events'] {
  const from = ctx.events.map((e) => e.t).lastIndexOf('turnStart');
  return from < 0 ? ctx.events : ctx.events.slice(from + 1);
}

const armyCarries = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].units.some(
    (u) =>
      u.profile.abilities.some((a) => a.id === id) ||
      u.enhancements.some((e) => e.ability.id === id),
  );

/** Notes whom the Glaive's bearer and each unit's Strangleroots damaged, from the attacks made. */
export function recordDamage(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const glaive = armyCarries(scenario, player, GLAIVE_ID);
  const lash = armyCarries(scenario, player, LASH_AND_TANGLE_ID);
  if (!glaive && !lash) return;
  const turn = turnKey(s);
  for (const e of eventsThisTurn(ctx)) {
    if (e.t !== 'attacks' || e.damage <= 0) continue;
    const attacker = s.units[e.attacker];
    const target = s.units[e.target];
    if (!attacker || !target || attacker.owner !== player || target.owner === player) continue;
    if (isFactionTerrainUnit(scenario, target)) continue;
    if (glaive && e.mode === 'fight' && carries(scenario, attacker, GLAIVE_ID)) {
      const old = read(s, player).glaive;
      const targets = old?.turn === turn ? old.targets : [];
      if (!targets.includes(target.id)) {
        write(s, player, { glaive: { turn, targets: [...targets, target.id] } });
      }
    }
    if (
      lash &&
      e.weapon.trim() === STRANGLEROOTS &&
      carries(scenario, attacker, LASH_AND_TANGLE_ID)
    ) {
      const old = read(s, player).lash;
      const by = old?.turn === turn ? old.by : {};
      const targets = by[attacker.id] ?? [];
      if (!targets.includes(target.id)) {
        write(s, player, { lash: { turn, by: { ...by, [attacker.id]: [...targets, target.id] } } });
      }
    }
  }
}

/** The enemy units on the battlefield `unit`'s Strangleroots damaged this turn. */
function lashed(state: GameState, unit: UnitState): UnitState[] {
  const lash = read(state, unit.owner).lash;
  if (lash?.turn !== turnKey(state)) return [];
  return (lash.by[unit.id] ?? [])
    .map((id) => state.units[id]!)
    .filter((t) => t.status === 'battlefield' && !affects(state, t, LASH_AND_TANGLE_ID));
}

// ─── Memories Of The Fallen (Glade Defenders) ─────────────────────────────────

/** Counts friendly Sylvaneth units and Wyldwoods destroyed since the last look. */
export function recordFallen(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!formationHas(scenario, player, MEMORIES_ID)) return;
  const st = read(s, player);
  const down = st.down ?? [];
  const mine = s.unitOrder
    .map((id) => s.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        ((isArmyUnit(scenario, u) && isSylvaneth(scenario, u)) || isAwakenedWyldwood(scenario, u)),
    );
  const now = mine.filter((u) => u.status === 'destroyed').map((u) => u.id);
  const fresh = now.filter((id) => !down.includes(id)).length;
  if (fresh === 0 && now.length === down.length) return;
  const fallen = st.fallen ?? { now: 0, before: 0 };
  write(s, player, { down: now, fallen: { ...fallen, now: fallen.now + fresh } });
}

/** The start of a turn: what fell this turn becomes "the previous turn", and the question is put. */
export function memoriesStartOfTurn(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!formationHas(scenario, player, MEMORIES_ID)) return;
  recordFallen(ctx, player);
  const before = read(s, player).fallen?.now ?? 0;
  if (before === 0 && (read(s, player).fallen?.before ?? 0) === 0) return;
  write(s, player, { fallen: { now: 0, before } });
  const units = unitsOf(s, player).filter(
    (u) => u.status === 'battlefield' && isArmyUnit(scenario, u) && isSylvaneth(scenario, u),
  );
  if (before === 0 || units.length === 0) return;
  const max = Math.min(before, units.length);
  // The default: units in combat first, then those with the most melee attacks.
  const reach = (u: UnitState) =>
    (engaged(scenario, s, u).length > 0 ? 1000 : 0) +
    profileOf(scenario, u)
      .weapons.filter((w) => w.kind === 'melee' && !isCompanion(w))
      .reduce((a, w) => a + (w.attacks.plus || 1), 0) +
    u.models.filter((m) => m.alive).length;
  const defaults = [...units].sort((a, b) => reach(b) - reach(a)).slice(0, max);
  pushPackChoice(ctx, {
    packId: SYLVANETH_PACK_ID,
    key: MEMORIES_ID,
    player,
    title: 'Memories Of The Fallen',
    prompt: `${before === 1 ? '1 friendly unit was' : `${before} friendly units were`} destroyed last turn: pick up to ${max} Sylvaneth unit${max === 1 ? '' : 's'} for +1 Attacks with melee weapons this turn.`,
    options: units.map((u) => ({ id: u.id, label: u.name })),
    units: true,
    min: 0,
    max,
    defaults: defaults.map((u) => u.id),
  });
}

// ─── The end of a turn, and Lash And Tangle after Covering Fire ────────────────

/** The enemy units Wychwood Glaive can pick now (the bearer may be destroyed). */
function glaiveTargets(state: GameState, player: PlayerId): UnitState[] {
  const g = read(state, player).glaive;
  if (g?.turn !== turnKey(state)) return [];
  return g.targets
    .map((id) => state.units[id]!)
    .filter((t) => t.status === 'battlefield' && !affects(state, t, GLAIVE_ID));
}

const points = (scenario: Scenario, u: UnitState): number => profileOf(scenario, u).points;

const dearest = (scenario: Scenario, units: readonly UnitState[]): UnitId =>
  [...units].sort((a, b) => points(scenario, b) - points(scenario, a))[0]!.id;

/** Asks one enemy pick; `defaults` (the NPC's answer) is the unit worth the most points. */
function askEnemy(
  ctx: Ctx,
  key: string,
  title: string,
  prompt: string,
  unit: UnitState,
  targets: UnitState[],
): void {
  pushPackChoice(ctx, {
    packId: SYLVANETH_PACK_ID,
    key,
    player: unit.owner,
    title,
    prompt,
    options: targets.map((t) => ({ id: t.id, label: t.name })),
    units: true,
    min: 0,
    max: 1,
    defaults: [dearest(ctx.scenario, targets)],
    data: { unit: unit.id },
  });
}

/** The end of any turn: Amulet of Resonance (used for you), Wychwood Glaive, Latching Paraspites. */
export function activatedTurnEnd(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  recordDamage(ctx, player);
  const mine = unitsOf(s, player);
  for (const u of mine) {
    if (u.status === 'battlefield' && usedByUnit(u, AMULET_READY)) resonate(ctx, u);
  }
  const struck = glaiveTargets(s, player);
  const bearer = s.unitOrder
    .map((id) => s.units[id]!)
    .find((u) => u.owner === player && carries(scenario, u, GLAIVE_ID));
  if (bearer && struck.length > 0) {
    askEnemy(
      ctx,
      GLAIVE_ID,
      'Wychwood Glaive',
      `Pick an enemy unit ${bearer.name} damaged in combat this turn: -1 to its save rolls for the rest of the battle.`,
      bearer,
      struck,
    );
  }
  const swarm = mine.find(
    (u) =>
      u.status === 'battlefield' &&
      carries(scenario, u, PARASPITES_ID) &&
      paraspiteTargets(scenario, s, u).length > 0,
  );
  if (swarm && !usedThisTurn(s, player, PARASPITES_ID)) {
    askEnemy(
      ctx,
      PARASPITES_ID,
      'Latching Paraspites',
      `Pick an enemy unit in combat with ${swarm.name}: for the rest of the battle it cannot move more than 6" except to charge.`,
      swarm,
      paraspiteTargets(scenario, s, swarm),
    );
  }
}

const paraspiteTargets = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  engaged(scenario, state, unit).filter((e) => !affects(state, e, PARASPITES_ID));

/** Amulet of Resonance: 1 ritual point to each visible friendly Sylvaneth Priest wholly within 12". */
function resonate(ctx: Ctx, unit: UnitState): void {
  const { scenario, s } = ctx;
  const priests = unitsOf(s, unit.owner).filter(
    (p) =>
      p.status === 'battlefield' &&
      isSylvaneth(scenario, p) &&
      priestLevelOf(scenario, p) > 0 &&
      !ritualPointsBarred(s, p) &&
      (p.id === unit.id ||
        (unitWhollyWithin(scenario, unit, p, 12) && isUnitVisible(scenario, s, unit, p))),
  );
  if (priests.length === 0) return;
  for (const p of priests) p.ritualPoints = (p.ritualPoints ?? 0) + 1;
  note(ctx, `Amulet of Resonance: 1 ritual point to ${priests.map((p) => p.name).join(', ')}.`);
}

/** "Any Shooting Phase": in the opponent's, asked right after Strangleroots used for Covering Fire. */
export function askLashAfterCoveringFire(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'shooting' || s.active === player) return;
  if (usedThisTurn(s, player, LASH_AND_TANGLE_ID)) return;
  // Only for the action that made the attacks: declining is not asked about again.
  const shot = new Set(ctx.events.flatMap((e) => (e.t === 'attacks' ? [e.attacker] : [])));
  const unit = unitsOf(s, player).find(
    (u) => shot.has(u.id) && carries(scenario, u, LASH_AND_TANGLE_ID) && lashed(s, u).length > 0,
  );
  if (!unit) return;
  askEnemy(
    ctx,
    LASH_AND_TANGLE_ID,
    'Lash And Tangle',
    `Pick an enemy unit ${unit.name}'s Strangleroots damaged: on a 3+, -1 to its hit rolls until your next turn.`,
    unit,
    lashed(s, unit),
  );
}

/** Answers this file's questions; true when `frame` was one of them. */
export function activatedOnChoice(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): boolean {
  const { s } = ctx;
  if (frame.key === MEMORIES_ID) {
    if (ids.length === 0) return true;
    markTurn(s, frame.player, MEMORIES_ID);
    const targets = ids.map((id) => s.units[id]!);
    for (const t of targets) layEffect(ctx, MEMORIES_ID, 'Memories Of The Fallen', t, t, 'turn');
    note(ctx, `Memories Of The Fallen: +1 Attacks for ${targets.map((t) => t.name).join(', ')}.`);
    return true;
  }
  if (![GLAIVE_ID, PARASPITES_ID, LASH_AND_TANGLE_ID].includes(frame.key)) return false;
  const unit = s.units[String(frame.data?.unit ?? '')];
  const target = ids[0] ? s.units[ids[0]] : undefined;
  if (!unit || !target || target.status !== 'battlefield') return true;
  if (frame.key === GLAIVE_ID) {
    layEffect(ctx, GLAIVE_ID, 'Wychwood Glaive', unit, target, 'battle');
    note(ctx, `Wychwood Glaive: -1 to save rolls for ${target.name} for the rest of the battle.`);
  } else if (frame.key === PARASPITES_ID) {
    markTurn(s, frame.player, PARASPITES_ID);
    layEffect(ctx, PARASPITES_ID, 'Infested', unit, target, 'battle');
    note(ctx, `Latching Paraspites: ${target.name} is Infested for the rest of the battle.`);
  } else {
    markTurn(s, frame.player, LASH_AND_TANGLE_ID);
    POWERS.find((p) => p.id === LASH_AND_TANGLE_ID)!.use(ctx, unit, target, [target]);
  }
  return true;
}

// ─── What the extension calls ──────────────────────────────────────────────────

export function activatedUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || state.stack.length > 0 || state.active !== unit.owner) return [];
  if (state.phase === 'hero') {
    return [
      ...readyPowers(scenario, state, unit, 'yourHero').map(optionOf),
      ...readyPowers(scenario, state, unit, 'anyHero').map(optionOf),
      ...quarryOption(scenario, state, unit),
    ];
  }
  if (state.phase === 'movement') {
    return readyPowers(scenario, state, unit, 'yourMovement').map(optionOf);
  }
  return state.phase === 'shooting'
    ? readyPowers(scenario, state, unit, 'yourShooting').map(optionOf)
    : [];
}

export const activatedCombatOptions = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] =>
  unitsOf(state, player).flatMap((u) =>
    readyPowers(scenario, state, u, 'combat').map((r) => reactionOf(u, r)),
  );

export const activatedEndOfPhaseOptions = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] =>
  unitsOf(state, player).flatMap((u) =>
    [
      ...readyPowers(scenario, state, u, 'enemyHero'),
      ...(state.active === player ? [] : readyPowers(scenario, state, u, 'anyHero')),
    ].map((r) => reactionOf(u, r)),
  );

/** An `ability` action: true when it is one of this file's. */
export function useActivated(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  const { scenario, s } = ctx;
  const unit = s.units[action.unit];
  if (!unit) return false;
  if (action.abilityId === SACRED_QUARRY_ID) {
    if (
      s.phase !== 'hero' ||
      s.active !== unit.owner ||
      unit.status !== 'battlefield' ||
      quarryOption(scenario, s, unit).length === 0
    ) {
      illegal('Sacred Quarry cannot be used now.');
    }
    markTurn(s, unit.owner, SACRED_QUARRY_ID);
    layEffect(ctx, SACRED_QUARRY_ID, 'Sacred Quarry', unit, unit, 'startOfNextTurn');
    note(
      ctx,
      `Sacred Quarry: +1 to hit for ${unit.name} while wholly within 12" of the enemy general or a Warmaster, until your next turn.`,
    );
    return true;
  }
  const power = POWERS.find((p) => p.id === action.abilityId);
  if (!power) return false;
  const ready = readyPowers(scenario, s, unit, power.window).find((r) => r.power === power);
  if (!ready) illegal(`${power.name} cannot be used now.`);
  const target = power.noTarget
    ? ready.targets[0]!
    : ready.targets.find((t) => t.id === action.target);
  if (!target) illegal(`${power.name}: pick one of the legal targets.`);
  if (!power.asksFirst) markPower(s, unit, power);
  power.use(ctx, unit, target, ready.targets);
  return true;
}

// ─── What the effects do ───────────────────────────────────────────────────────

registerAbility({
  id: MEMORIES_ID,
  name: 'Memories Of The Fallen',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit ? attacksBy(weapon, 1) : weapon,
});

registerAbility({
  id: SLAY_THE_TRESPASSERS_ID,
  name: 'Slay The Trespassers!',
  kind: 'activated',
  bsdata: true,
  // "Combat attacks that target that enemy unit": the attacks of its enemies.
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.target.id === eff.targetUnit
      ? [{ stat: 'wound', value: 1, source: 'Slay The Trespassers!' }]
      : [],
});

registerAbility({
  id: DARK_FOREST_ID,
  name: 'Spirit of The Dark Forest',
  kind: 'activated',
  bsdata: true,
  // Half the unmodified Move, as for Leaden Limbs (I552).
  effectGrants: (_eff, unit, scenario) => {
    const move = profileOf(scenario, unit).move;
    return move > 0 ? { moveBonus: -move / 2 } : {};
  },
});

registerAbility({
  id: STEADY_AIM_ID,
  name: 'Steady Aim',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.mode === 'shoot' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: 1, source: 'Steady Aim' }]
      : [],
});

registerAbility({
  id: ANGER_THE_HIVE_ID,
  name: 'Anger The Hive',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'ranged'
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 10 } }
      : weapon,
  effectForcedShootTarget: (eff, attacker) =>
    attacker.id === eff.targetUnit && typeof eff.data?.target === 'string'
      ? eff.data.target
      : undefined,
});

registerAbility({
  id: LASH_AND_TANGLE_ID,
  name: 'Lash And Tangle',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: -1, source: 'Lash And Tangle' }]
      : [],
});

registerAbility({
  id: SOULSHRIEK_ID,
  name: 'Soulshriek',
  kind: 'activated',
  bsdata: true,
  effectSlainDice: () => 1,
});

for (const [id, name] of [
  [TANGLETHORN_ID, 'Tanglethorn Thicket'],
  [CRASHING_IMPACT_ID, 'Crashing Impact'],
  [STRANGLING_GRASP_ID, 'Strangling Grasp'],
] as const) {
  registerAbility({ id, name, kind: 'activated', bsdata: true });
}

registerAbility({
  id: ELDEST_ID,
  name: 'Eldest Of Elders',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: 1, source: 'Eldest Of Elders' }]
      : [],
});

registerAbility({
  id: DEAFENING_DRONE_ID,
  name: 'Deafening Drone',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit ? attacksBy(weapon, -1) : weapon,
});

registerAbility({
  id: NECTAR_ID,
  name: 'Amberglade Nectar',
  kind: 'activated',
  bsdata: true,
  // It names Companion weapons, so the Companion rule does not cancel it (as I268).
  effectModifiers: (eff, sit, scenario) =>
    sit.target.id === eff.targetUnit &&
    sit.attacker.owner === eff.owner &&
    isCompanion(sit.weapon) &&
    isSylvaneth(scenario, sit.attacker)
      ? [{ stat: 'damage', value: 1, source: 'Amberglade Nectar', appliesToCompanion: true }]
      : [],
});

registerAbility({
  id: GLAIVE_ID,
  name: 'Wychwood Glaive',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.target.id === eff.targetUnit
      ? [{ stat: 'save', value: -1, source: 'Wychwood Glaive' }]
      : [],
});

registerAbility({
  id: PARASPITES_ID,
  name: 'Latching Paraspites',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ keywords: ['INFESTED'], maxMove: 6 }),
});

registerAbility({
  id: AMULET_ID,
  name: 'Amulet of Resonance',
  kind: 'activated',
  bsdata: true,
  afterEruptionOfFury: (_ctx, unit) => markUnit(unit, AMULET_READY),
  afterFightThroughThePain: (_ctx, unit) => markUnit(unit, AMULET_READY),
});

const ironbarkKey = (unit: UnitState): string => `${unit.id}:${IRONBARK_SPENT}`;

registerAbility({
  id: IRONBARK_ID,
  name: 'Aspect of Ironbark',
  kind: 'passive',
  bsdata: true,
  rerollsPainDice: (unit, _scenario, state) =>
    !usedThisBattle(state, unit.owner, ironbarkKey(unit)),
  afterPainRerolls: (ctx, unit, total) => {
    if (total < 10) return;
    markBattle(ctx.s, unit.owner, ironbarkKey(unit));
    note(
      ctx,
      `Aspect of Ironbark: the re-rolls came to ${total}, so it has no effect for the rest of the battle.`,
    );
  },
});

registerAbility({
  id: SEED_OF_REBIRTH_ID,
  name: 'Seed of Rebirth',
  kind: 'passive',
  bsdata: true,
  saveFromDestruction: (ctx, unit) => rebirth(ctx, unit),
  avoidsAutoDestroy: (ctx, unit) => rebirth(ctx, unit),
});

/** Seed of Rebirth: the first time its bearer would be destroyed, 3+ keeps it and heals D3. */
function rebirth(ctx: Ctx, unit: UnitState): boolean {
  if (!carries(ctx.scenario, unit, SEED_OF_REBIRTH_ID)) return false;
  if (usedThisBattle(ctx.s, unit.owner, SEED_OF_REBIRTH_ID)) return false;
  markBattle(ctx.s, unit.owner, SEED_OF_REBIRTH_ID);
  const roll = rollOne(ctx, unit.owner, 'Seed of Rebirth');
  if (roll < 3) {
    note(ctx, `Seed of Rebirth: ${unit.name} is not saved.`);
    return false;
  }
  const health = profileOf(ctx.scenario, unit).health;
  unit.damage = health;
  note(ctx, `Seed of Rebirth: ${unit.name} is not destroyed.`);
  healUnit(ctx, unit, rollD3(ctx, unit.owner, 'Seed of Rebirth: Heal (D3)'), 'Seed of Rebirth');
  // A unit that cannot be healed stays with its last point of Health (as Loyal Unto Death).
  if (unit.damage >= health) unit.damage = health - 1;
  return true;
}
