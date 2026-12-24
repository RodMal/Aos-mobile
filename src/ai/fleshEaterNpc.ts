/**
 * The NPC's Flesh-eater Courts (task FE8): it picks the Delusion of each turn for what its army is
 * about to do, uses the abilities of its units whenever they do something, and aims its spells and
 * prayers at the fights to come. Everything else is the core NPC's (measured in
 * `docs/NPC-HISTORY.md`).
 */
import { abilitiesOf, effectsOnUnit } from '../engine/abilities/effects.js';

import { DEPLOY_CHOICE } from '../engine/deployment.js';
import { registerNpcHook } from '../engine/extensions.js';
import type { NpcHook } from '../engine/extensions.js';
import {
  aliveCount,
  enemiesInCombat,
  formPlacement,
  HORDE,
  inCombat,
  opponent,
  profileOf,
  unitDistance,
  unitsOf,
} from '../engine/query.js';
import type {
  Action,
  Decision,
  Engine,
  GameState,
  Placement,
  PlayerId,
  Scenario,
  UnitOption,
  UnitState,
} from '../engine/types.js';
import {
  CRUEL_TASKMASTER_ID,
  FEEDING_FRENZY_ID,
  GLORIOUS_BANQUET_ID,
  DELUSION_KEY,
  SUMMON_SUBJECTS_ID,
} from '../rules/factions/fleshEater.js';
import {
  courtUnits,
  FLESH_EATER_EXTENSION,
  FLESH_EATER_FACTION,
  FLESH_EATER_PACK_ID,
  inAura,
  isKnights,
  isMenagerie,
  isSerfs,
  MONSTER,
  nearHero,
} from '../rules/factions/fleshEaterCore.js';
import {
  BANISHING_LITURGY_ID,
  CODE_OF_HONOUR_ID,
  DEFENDERS_ID,
  EXECUTIONER_ID,
  FELGRYN_ABROAD_ID,
  FOR_THE_KINGDOM_ID,
  GLIMPSE_ID,
  LORD_OF_THE_MARCHES_ID,
  MENAGERIE_ID,
  MUSICIANS_PLAY_ID,
  ONE_TRUE_KING_ID,
  PATROL_KEY,
  REGICIDE_ID,
  TO_OUR_LIEGE_ID,
  TRESPASS_KEY,
} from '../rules/factions/fleshEaterHeroes.js';
import {
  CHARNEL_CONVICTION_ID,
  CHARNEL_FEAST_ID,
  DERANGED_TRANSFORMATION_ID,
  EXCOMMUNICATION_ID,
  MIASMA_ID,
  SUMMERKINGS_FAVOUR_ID,
  TRAMPLED_UNDERFOOT_ID,
} from '../rules/factions/fleshEaterLores.js';
import { ROTTEN_WINGS_ID } from '../rules/factions/fleshEaterUnits.js';
import { has, isArmyUnit } from '../rules/factions/khazaliteCore.js';
import { contesting } from './baseline.js';
import { npcSetsUpAgain } from './luminethNpc.js';
import { nearTargetPlacement, wantedObjectives } from './replacement.js';

/** Which parts of the plan are on, for measuring them. */
export const PARTS = {
  abilities: true,
  delusion: 'plan' as 'plan' | 'king' | 'first',
  magic: true,
  patrol: true,
};

const NEAR = 12;
/** Feeding Frenzy is used once it helps this many points of units (half as many from round 4). */
const WORTH_A_FRENZY = 300;
/** A charge roll most units can hope for. */
const CHARGE_HOPE = 8;
/** A unit this large can spare a model. */
const SPARE_MODELS = 5;

const foes = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, opponent(player)).filter((e) => isArmyUnit(scenario, e));

const enemyGap = (scenario: Scenario, state: GameState, unit: UnitState): number =>
  foes(scenario, state, unit.owner).reduce(
    (best, e) => Math.min(best, unitDistance(scenario, unit, e)),
    Infinity,
  );

/** A unit's points, for the part of it that still stands. */
const worth = (scenario: Scenario, unit: UnitState): number =>
  ((profileOf(scenario, unit).points ?? 0) * aliveCount(unit)) / unit.models.length;

const total = (scenario: Scenario, units: readonly UnitState[]): number =>
  units.reduce((n, u) => n + worth(scenario, u), 0);

const byWorth = (scenario: Scenario, units: readonly UnitState[]): UnitState[] =>
  [...units].sort((a, b) => worth(scenario, b) - worth(scenario, a));

/** The units that fight soonest first: in combat, then near an enemy, then by worth. */
const soonest = (
  scenario: Scenario,
  state: GameState,
  units: readonly UnitState[],
): UnitState[] => {
  const rank = (u: UnitState): number =>
    inCombat(scenario, state, u) ? 0 : enemyGap(scenario, state, u) <= NEAR ? 1 : 2;
  return byWorth(scenario, units).sort((a, b) => rank(a) - rank(b));
};

const unitsAt = (state: GameState, ids: readonly string[]): UnitState[] =>
  ids.flatMap((id) => (state.units[id] ? [state.units[id]!] : []));

const under = (state: GameState, unit: UnitState, id: string): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === id);

const useOf = (unit: string, abilityId: string, target?: string): Action => ({
  t: 'ability',
  unit,
  abilityId,
  ...(target ? { target } : {}),
});

// ─── A Kingdom Deluded ────────────────────────────────────────────────────────────

/** Units of `player` that can hope to charge this turn: near an enemy, but not in combat. */
const chargers = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player).filter(
    (u) =>
      isArmyUnit(scenario, u) &&
      u.status === 'battlefield' &&
      profileOf(scenario, u).move > 0 &&
      !inCombat(scenario, state, u) &&
      enemyGap(scenario, state, u) <= profileOf(scenario, u).move + CHARGE_HOPE,
  );

/** What each Delusion is worth this turn, in points of the units it helps (weights by its effect). */
function delusionValue(scenario: Scenario, state: GameState, player: PlayerId, id: string): number {
  const mine = state.active === player;
  const court = courtUnits(scenario, state, player);
  const ready = mine ? chargers(scenario, state, player) : [];
  const fighting = court.filter((u) => inCombat(scenario, state, u));
  const led = (units: readonly UnitState[]): UnitState[] =>
    units.filter((u) => nearHero(scenario, state, u));
  const sum = (units: readonly UnitState[]): number => total(scenario, units);
  switch (id) {
    case ONE_TRUE_KING_ID:
      return 20 + 0.25 * sum(mine ? ready : chargers(scenario, state, opponent(player)));
    case DEFENDERS_ID:
      return 0.2 * sum(led(ready)) + (mine && state.round === 2 ? 40 : 0);
    case GLORIOUS_BANQUET_ID:
      return 0.24 * sum(led(ready));
    case FOR_THE_KINGDOM_ID:
      return (
        0.25 * sum(led(ready.filter((u) => isKnights(scenario, u) || has(scenario, u, MONSTER))))
      );
    case REGICIDE_ID:
      return 0.4 * sum(led(fighting.filter((u) => isSerfs(scenario, u) || isKnights(scenario, u))));
    case MENAGERIE_ID:
      return (
        0.25 *
        sum(
          led([...fighting, ...ready]).filter((u) =>
            profileOf(scenario, u).weapons.some((w) =>
              w.abilities.some((a) => a.t === 'companion'),
            ),
          ),
        )
      );
    case FELGRYN_ABROAD_ID: {
      const held = fighting.filter((u) => isSerfs(scenario, u) || isMenagerie(scenario, u));
      const enemies = new Set(held.flatMap((u) => enemiesInCombat(scenario, state, u)));
      return 0.35 * sum([...enemies]);
    }
    case CODE_OF_HONOUR_ID:
      return 15;
    case MUSICIANS_PLAY_ID:
      return mine
        ? 0
        : 0.15 *
            sum(
              foes(scenario, state, player).filter((e) =>
                profileOf(scenario, e).weapons.some((w) => w.kind === 'ranged'),
              ),
            );
    case BANISHING_LITURGY_ID:
      return (
        25 * unitsOf(state, opponent(player)).filter((e) => e.isManifestation).length +
        (mine ? 0 : 5)
      );
    default:
      return 1;
  }
}

function delusionFor(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  ids: readonly string[],
): string | undefined {
  if (PARTS.delusion === 'first') return undefined;
  if (PARTS.delusion === 'king' && ids.includes(ONE_TRUE_KING_ID)) return ONE_TRUE_KING_ID;
  const value = new Map(ids.map((id) => [id, delusionValue(scenario, state, player, id)]));
  return [...ids].sort((a, b) => value.get(b)! - value.get(a)!)[0];
}

// ─── Abilities of its units ───────────────────────────────────────────────────────

/** The friendly units still to fight that Feeding Frenzy on `hero` helps. */
const frenzied = (scenario: Scenario, state: GameState, hero: UnitState): UnitState[] =>
  courtUnits(scenario, state, hero.owner).filter(
    (u) => !u.fought && inCombat(scenario, state, u) && inAura(scenario, hero, u),
  );

/** The target the NPC gives an ability (undefined with none to give), or null not to use it. */
function npcTarget(
  engine: Engine,
  state: GameState,
  user: UnitState,
  id: string,
  targets: readonly string[] | undefined,
): string | undefined | null {
  const { scenario } = engine;
  switch (id) {
    case FEEDING_FRENZY_ID: {
      const helped = total(scenario, frenzied(scenario, state, user));
      return helped >= (state.round >= 4 ? WORTH_A_FRENZY / 2 : WORTH_A_FRENZY) ? undefined : null;
    }
    case TRAMPLED_UNDERFOOT_ID:
      return enemyGap(scenario, state, user) <= NEAR ? undefined : null;
    case ROTTEN_WINGS_ID:
      return npcSetsUpAgain(engine, state, user, id) ? undefined : null;
  }
  if (!targets || targets.length === 0) return undefined;
  const units = unitsAt(state, targets);
  const fresh = units.filter((u) => !under(state, u, id));
  switch (id) {
    case SUMMON_SUBJECTS_ID:
      return [...units].sort((a, b) => full(scenario, b) - full(scenario, a))[0]!.id;
    case EXECUTIONER_ID:
      // A model is slain for it: the cheapest one, once the enemy is close enough to hurt.
      return enemyGap(scenario, state, user) <= 2 * NEAR
        ? (units
            .filter((u) => aliveCount(u) >= SPARE_MODELS)
            .sort((a, b) => perModel(scenario, a) - perModel(scenario, b))[0]?.id ?? null)
        : null;
    case CRUEL_TASKMASTER_ID:
      return (
        byWorth(
          scenario,
          fresh.filter(
            (u) =>
              !u.charged &&
              u.moved !== 'run' &&
              u.moved !== 'retreat' &&
              !inCombat(scenario, state, u) &&
              enemyGap(scenario, state, u) <= NEAR,
          ),
        )[0]?.id ?? null
      );
    case TO_OUR_LIEGE_ID: {
      // To a Hero well ahead of it, when it holds nothing and is far from any fight.
      const gap = enemyGap(scenario, state, user);
      if (contesting(engine, user, state)) return null;
      if (gap <= profileOf(scenario, user).move + CHARGE_HOPE) return null;
      const ahead = units.filter((u) => enemyGap(scenario, state, u) <= gap - NEAR);
      return (
        ahead.sort((a, b) => enemyGap(scenario, state, a) - enemyGap(scenario, state, b))[0]?.id ??
        null
      );
    }
    default:
      // The rules offer the best target first.
      return fresh[0]?.id ?? null;
  }
}
const full = (scenario: Scenario, unit: UnitState): number => profileOf(scenario, unit).points ?? 0;
const perModel = (scenario: Scenario, unit: UnitState): number =>
  full(scenario, unit) / unit.models.length;

/** The first of the army's abilities in its own phase that is worth using. */
function npcAbility(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const d = engine.decision(state)!;
  for (const unit of byWorth(scenario, unitsOf(state, player))) {
    for (const o of FLESH_EATER_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (o.t !== 'ability') continue;
      const target = npcTarget(engine, state, unit, o.abilityId, o.targets);
      if (target !== null) return useOf(unit.id, o.abilityId, target);
    }
  }
  return null;
}

// ─── Spells and prayers ───────────────────────────────────────────────────────────

/** The army's own spells and prayers, the most useful first. */
const CASTS: readonly string[] = [
  SUMMERKINGS_FAVOUR_ID,
  EXCOMMUNICATION_ID,
  CHARNEL_CONVICTION_ID,
  DERANGED_TRANSFORMATION_ID,
  CHARNEL_FEAST_ID,
  GLIMPSE_ID,
  MIASMA_ID,
];
const ATTACK_CASTS: readonly string[] = [SUMMERKINGS_FAVOUR_ID, DERANGED_TRANSFORMATION_ID];
type AbilityOption = Extract<UnitOption, { t: 'ability' }>;

/** More Damage is worth a prayer on a Hero with this many attacks. */
const MANY_ATTACKS = 5;
const strikesOften = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit)
    .weapons.filter((w) => w.kind === 'melee')
    .reduce((n, w) => n + w.attacks.plus, 0) >= MANY_ATTACKS;

/** A spell or prayer of `unit` for a fight to come, or null to leave its magic to the core NPC. */
function npcCast(engine: Engine, state: GameState, unit: UnitState): Action | null {
  const { scenario } = engine;
  const options = engine
    .unitOptions(state, unit.id)
    .filter((o): o is AbilityOption => o.t === 'ability');
  // Banishing and summoning come first: the core NPC's.
  if (options.some((o) => o.kind === 'banish')) return null;
  if (options.some((o) => o.kind === 'summon')) return null;
  for (const id of CASTS) {
    const option = options.find((o) => o.abilityId === id);
    if (!option) continue;
    // One that helps a unit's own attacks is for a unit that can fight this turn.
    const reach = (u: UnitState): number =>
      ATTACK_CASTS.includes(id) ? profileOf(scenario, u).move + CHARGE_HOPE : 2 * NEAR;
    const near = soonest(
      scenario,
      state,
      unitsAt(state, option.targets).filter(
        (u) => !under(state, u, id) && (id !== SUMMERKINGS_FAVOUR_ID || strikesOften(scenario, u)),
      ),
    ).filter((u) => inCombat(scenario, state, u) || enemyGap(scenario, state, u) <= reach(u));
    if (near[0]) return useOf(unit.id, id, near[0].id);
  }
  return null;
}

// ─── Deployment ───────────────────────────────────────────────────────────────────

/** The Gorewarden is deployed before the hordes of its regiment, to patrol the borders with one. */
function npcDeploy(
  engine: Engine,
  state: GameState,
  d: Extract<Decision, { kind: 'place' }>,
): Action | null {
  if (d.reason !== 'deploy') return null;
  const isWarden = (id: string): boolean =>
    abilitiesOf(engine.scenario, state.units[id]!).some((a) => a.id === LORD_OF_THE_MARCHES_ID);
  const waiting = d.deployChoices?.find((r) => r.units.includes(d.unit))?.units ?? [];
  if (!waiting.some((id) => state.units[id]!.models.length >= HORDE)) return null;
  if (isWarden(d.unit)) return useOf(d.unit, LORD_OF_THE_MARCHES_ID);
  const warden = waiting.find(isWarden);
  return warden ? { t: 'choose', value: `${DEPLOY_CHOICE}${warden}` } : null;
}

// ─── Trespassers! ─────────────────────────────────────────────────────────────────

/** Rings round an objective, in inches, where the Gorewarden looks for a place to arrive. */
const ARRIVAL_RINGS = [0, 3, 6, 9, 12, 15];

/**
 * Where the Gorewarden arrives: the nearest spot to an objective the army wants that leaves its
 * patrol room to arrive beside it. Null when there is none.
 */
function arrival(engine: Engine, state: GameState): Placement | null {
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'place' || !top.nearerGap) return null;
  const warden = state.units[top.unit]!;
  const patrol = state.stack.some(
    (f) => f.t === 'place' && f.relocate?.kind === 'emerge' && f.relocate.target === warden.id,
  );
  for (const o of wantedObjectives(engine, state, warden.owner, warden)) {
    for (const r of ARRIVAL_RINGS) {
      for (let a = 0; a < (r === 0 ? 1 : 360); a += 45) {
        const at = {
          x: o.x + Math.cos((a * Math.PI) / 180) * r,
          y: o.y + Math.sin((a * Math.PI) / 180) * r,
        };
        const placement = formPlacement(engine.scenario, warden, at, a + 180);
        if (engine.checkPlacement(state, placement).length > 0) continue;
        if (!patrol) return placement;
        const after = engine.apply(state, { t: 'place', placement }).state;
        const next = after.stack[after.stack.length - 1];
        if (next?.t !== 'place') return placement;
        if (joinPatrol(engine, after, after.units[next.unit]!, warden.id)) return placement;
      }
    }
  }
  return null;
}
const joinPatrol = (
  engine: Engine,
  state: GameState,
  unit: UnitState,
  warden: string,
): Placement | null => nearTargetPlacement(engine, state, unit, state.units[warden]!, NEAR);

/** The patrol arrives as soon as there is room for all of it, and at the latest in round 4. */
function npcTrespass(engine: Engine, state: GameState, foes: readonly string[]): Action {
  if (state.round < 2) return { t: 'pass' };
  const come: Action = { t: 'choose', value: foes[0]! };
  const ready = state.round >= 4 || arrival(engine, engine.apply(state, come).state) !== null;
  return ready ? come : { t: 'pass' };
}

// ─── The hook ─────────────────────────────────────────────────────────────────────

export const FLESH_EATER_NPC: NpcHook = {
  packId: FLESH_EATER_PACK_ID,
  factions: [FLESH_EATER_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (d?.player !== player) return null;
    switch (d.kind) {
      case 'place':
        if (!PARTS.patrol) return null;
        if (d.reason === 'relocate') {
          const placement = arrival(engine, state);
          return placement ? { t: 'place', placement } : null;
        }
        return npcDeploy(engine, state, d);
      case 'packChoice': {
        const top = state.stack[state.stack.length - 1];
        if (top?.t !== 'packChoice') return null;
        if (top.key === TRESPASS_KEY && PARTS.patrol) {
          return npcTrespass(
            engine,
            state,
            top.options.map((o) => o.id),
          );
        }
        if (top.key === PATROL_KEY) {
          // The biggest unit, which is the hardest to find room for at home.
          const units = unitsAt(
            state,
            top.options.map((o) => o.id),
          ).sort((a, b) => b.models.length - a.models.length);
          return units[0] ? { t: 'choose', value: units[0].id } : null;
        }
        if (top.key !== DELUSION_KEY) return null;
        const value = delusionFor(
          engine.scenario,
          state,
          player,
          top.options.map((o) => o.id),
        );
        return value ? { t: 'choose', value } : null;
      }
      case 'reaction': {
        if (!PARTS.abilities) return null;
        for (const o of d.options) {
          if (o.ability !== 'pack' || !o.abilityId) continue;
          const target = npcTarget(engine, state, state.units[o.unit]!, o.abilityId, o.targets);
          if (target !== null) return useOf(o.unit, o.abilityId, target);
        }
        return null;
      }
      case 'main': {
        if (state.active !== player || state.stack.length > 0) return null;
        const ability = PARTS.abilities ? npcAbility(engine, state, player) : null;
        if (ability || !PARTS.magic || state.phase !== 'hero') return ability;
        for (const unit of byWorth(engine.scenario, unitsOf(state, player))) {
          const p = unit.status === 'battlefield' ? profileOf(engine.scenario, unit) : undefined;
          if (!p || (p.wizard === 0 && p.priest === 0)) continue;
          const cast = npcCast(engine, state, unit);
          if (cast) return cast;
        }
        return null;
      }
      default:
        return null;
    }
  },
};

registerNpcHook(FLESH_EATER_NPC);
