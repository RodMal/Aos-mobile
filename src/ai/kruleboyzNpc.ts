/**
 * The NPC's Kruleboyz (task KB8): it uses its Dirty Tricks where they matter and the
 * abilities of its units whenever they do something, aims its spells at the fights to come and
 * stamps the Foot of Gork beside the enemy. Everything else is the core NPC's (measured in
 * `docs/NPC-HISTORY.md`).
 */
import { effectsOnUnit } from '../engine/abilities/effects.js';
import { registerNpcHook, type NpcHook } from '../engine/extensions.js';
import {
  aliveCount,
  inCombat,
  opponent,
  profileOf,
  unitDistance,
  unitsOf,
} from '../engine/query.js';
import type {
  Action,
  Engine,
  GameState,
  Placement,
  PlayerId,
  Scenario,
  UnitOption,
  UnitState,
} from '../engine/types.js';
import { has, isArmyUnit } from '../rules/factions/khazaliteCore.js';
import {
  EYE_PEBBLE_ID,
  LETHAL_SURPRISE_ID,
  NOISY_RACKET_ID,
  SLIPPERY_SKUMBAG_ID,
  SLY_UN_ID,
  SNEAKY_SNEAKIN_ID,
  UP_WE_GO_ID,
  VENOM_WEAPONS_ID,
} from '../rules/factions/kruleboyz.js';
import {
  isKruleboy,
  KRULEBOYZ_EXTENSION,
  KRULEBOYZ_FACTION,
  KRULEBOYZ_PACK_ID,
  trickNeeds,
} from '../rules/factions/kruleboyzCore.js';
import {
  BREAKA_HARNESS_ID,
  DRAG_EM_OUT_ID,
  FOUL_ELIXIRS_ID,
  PART_OF_DA_PLAN_ID,
  PROWLING_ID,
  STRANGLE_HEX_ID,
} from '../rules/factions/kruleboyzHeroes.js';
import {
  BLACK_PIT_ID,
  CHOKING_MIST_ID,
  MORKS_KUNNIN_ID,
} from '../rules/factions/kruleboyzLores.js';
import { BELLOWING_ID, WANDERING_DESTRUCTION_ID } from '../rules/factions/warclans.js';
import { contesting } from './baseline.js';
import { npcSetsUpAgain } from './luminethNpc.js';
import { replacementPlacement, wantedObjectives } from './replacement.js';

/** Which parts of the plan are on, for measuring them. */
export const PARTS = {
  abilities: true,
  tricks: true,
  magic: true,
  foot: true,
  harness: true,
};

const NEAR = 12;
/** A charge roll most units can hope for. */
const CHARGE_HOPE = 8;
/** An enemy worth this many points is worth Strike-last or a once per battle ability. */
const WORTH_A_TRICK = 100;
const WORTH_THE_PEBBLE = 150;
/** The breaka-harness costs D3: it is worn by a Troggoth with at least this much health left. */
const HARNESS_HEALTH = 4;
/** Black Pit rolls a dice for each model: for units of at least this many. */
const PIT_MODELS = 8;
/** Strangle Hex rolls a dice for each point of Health. */
const HEX_HEALTH = 5;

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

const healthLeft = (scenario: Scenario, unit: UnitState): number =>
  aliveCount(unit) * profileOf(scenario, unit).health - unit.damage;

// ─── Dirty Tricks ─────────────────────────────────────────────────────────────────

/**
 * A unit that Sneaky Sneakin' gets to an objective it could not walk to: it holds nothing and is
 * near no enemy. Only the look of the table is used, never the roll.
 */
function sneaks(engine: Engine, state: GameState, unit: UnitState): boolean {
  const { scenario } = engine;
  const { move } = profileOf(scenario, unit);
  if (contesting(engine, unit, state)) return false;
  if (enemyGap(scenario, state, unit) <= move + CHARGE_HOPE) return false;
  const at = unit.models.find((m) => m.alive)!;
  const goal = wantedObjectives(engine, state, unit.owner, unit)[0];
  return !!goal && Math.hypot(goal.x - at.x, goal.y - at.y) - goal.radius - 3 > 2 * move;
}

/** The target of a trick, or null to save the army's tricks for later in the round. */
function trickTarget(
  engine: Engine,
  state: GameState,
  user: UnitState,
  id: string,
  targets: readonly UnitState[],
): string | null {
  const { scenario } = engine;
  if (!PARTS.tricks) return null;
  switch (id) {
    case NOISY_RACKET_ID:
      // Strike-last does the most to a dear unit that has not fought yet.
      return (
        byWorth(
          scenario,
          targets.filter((t) => !t.fought && worth(scenario, t) >= WORTH_A_TRICK),
        )[0]?.id ?? null
      );
    case SNEAKY_SNEAKIN_ID:
      return targets.find((t) => sneaks(engine, state, t))?.id ?? null;
    case VENOM_WEAPONS_ID: {
      // Each trick makes the next one of the round harder, the Noisy Racket of its combat phase too.
      if (trickNeeds(state, user.owner) > 4) return null;
      const near = soonest(scenario, state, targets).filter((t) => {
        const shoots = profileOf(scenario, t).weapons.some((w) => w.kind === 'ranged');
        return enemyGap(scenario, state, t) <= (shoots ? 2 * NEAR : NEAR);
      });
      return near[0]?.id ?? null;
    }
    default:
      return targets[0]?.id ?? null;
  }
}
const TRICKS: readonly string[] = [
  VENOM_WEAPONS_ID,
  LETHAL_SURPRISE_ID,
  SNEAKY_SNEAKIN_ID,
  NOISY_RACKET_ID,
];

// ─── Abilities of its units ───────────────────────────────────────────────────────

/** Left to the player: each moves a unit out of a fight, or off the table, that it wants. */
const LEFT_ALONE: readonly string[] = [SLIPPERY_SKUMBAG_ID, DRAG_EM_OUT_ID, UP_WE_GO_ID];

/** The target the NPC gives an ability (undefined with none to give), or null not to use it. */
function npcTarget(
  engine: Engine,
  state: GameState,
  user: UnitState,
  id: string,
  targets: readonly string[] | undefined,
): string | undefined | null {
  const { scenario } = engine;
  if (LEFT_ALONE.includes(id)) return null;
  const units = unitsAt(state, targets ?? []);
  if (TRICKS.includes(id)) return trickTarget(engine, state, user, id, units);
  switch (id) {
    case BREAKA_HARNESS_ID:
      return PARTS.harness &&
        !user.fought &&
        inCombat(scenario, state, user) &&
        healthLeft(scenario, user) >= HARNESS_HEALTH
        ? undefined
        : null;
    case SLY_UN_ID:
    case PROWLING_ID:
      return npcSetsUpAgain(engine, state, user, id) ? undefined : null;
    case EYE_PEBBLE_ID: {
      // Once a battle: for a strong unit's attacks on a dear unit near the bearer.
      const attack = state.stack.find((f) => f.t === 'resolve');
      if (attack?.t !== 'resolve') return null;
      const hit = unitsAt(
        state,
        attack.allocations.map((x) => x.target),
      ).filter((u) => isKruleboy(scenario, u) && unitDistance(scenario, user, u) <= NEAR);
      return worth(scenario, state.units[attack.unit]!) >= WORTH_THE_PEBBLE &&
        hit.some((u) => worth(scenario, u) >= WORTH_THE_PEBBLE)
        ? undefined
        : null;
    }
    case WANDERING_DESTRUCTION_ID:
      return PARTS.foot && stamp(engine, engine.apply(state, useOf(user.id, id)).state)
        ? undefined
        : null;
  }
  if (!targets || targets.length === 0) return undefined;
  const fresh = units.filter((u) => !under(state, u, id));
  switch (id) {
    case FOUL_ELIXIRS_ID:
      return (
        soonest(scenario, state, fresh).find((u) => enemyGap(scenario, state, u) <= NEAR)?.id ??
        null
      );
    case PART_OF_DA_PLAN_ID:
      return fresh.find((u) => contesting(engine, u, state))?.id ?? null;
    case BELLOWING_ID:
      return fresh.find((u) => healthLeft(scenario, u) >= HEX_HEALTH)?.id ?? null;
    default:
      // The rules offer the best target first.
      return fresh[0]?.id ?? null;
  }
}

/** The first of the army's abilities in its own phase that is worth using. */
function npcAbility(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const d = engine.decision(state)!;
  for (const unit of byWorth(scenario, unitsOf(state, player))) {
    for (const o of KRULEBOYZ_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (o.t !== 'ability') continue;
      const target = npcTarget(engine, state, unit, o.abilityId, o.targets);
      if (target !== null) return useOf(unit.id, o.abilityId, target);
    }
  }
  return null;
}

// ─── The Foot of Gork ─────────────────────────────────────────────────────────────

const STOMP_RANGE = 3;

/** Where a part of the Foot comes down: beside the most points of enemies, or null for no enemy. */
function stamp(engine: Engine, state: GameState): Placement | null {
  const { scenario } = engine;
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'place' || top.relocate?.kind !== 'translocation') return null;
  const foot = state.units[top.unit]!;
  const enemies = foes(scenario, state, foot.owner).filter(
    (e) => unitDistance(scenario, foot, e) <= 2 * NEAR,
  );
  const stay = foot.models.map((m, i) => ({ i, x: m.x, y: m.y, rot: m.rot }));
  let best: { placement: Placement; value: number } | null = null;
  for (const enemy of enemies) {
    for (const model of enemy.models.filter((m) => m.alive).slice(0, 5)) {
      for (let a = 0; a < 360; a += 45) {
        for (const r of [3, 4.5]) {
          const x = model.x + Math.cos((a * Math.PI) / 180) * r;
          const y = model.y + Math.sin((a * Math.PI) / 180) * r;
          for (const i of stay.keys()) {
            const models = stay.map((m) => (m.i === i ? { ...m, x, y } : m));
            const placement: Placement = { unit: foot.id, models };
            const lands = { ...foot, models: [{ ...foot.models[i]!, x, y }] };
            const value = enemies
              .filter((e) => unitDistance(scenario, lands, e) <= STOMP_RANGE)
              .reduce((n, e) => n + 50 + worth(scenario, e), 0);
            if (value <= (best?.value ?? 0)) continue;
            if (engine.checkPlacement(state, placement).length === 0) best = { placement, value };
          }
        }
      }
    }
  }
  return best?.placement ?? null;
}

// ─── Spells ───────────────────────────────────────────────────────────────────────

type AbilityOption = Extract<UnitOption, { t: 'ability' }>;

/** The army's own spells, the most useful first, each with the units it is for. */
const CASTS: readonly [string, (scenario: Scenario, unit: UnitState) => boolean][] = [
  [STRANGLE_HEX_ID, (scenario, u) => profileOf(scenario, u).health >= HEX_HEALTH],
  [MORKS_KUNNIN_ID, () => true],
  [BLACK_PIT_ID, (_scenario, u) => aliveCount(u) >= PIT_MODELS],
  [CHOKING_MIST_ID, () => true],
  [STRANGLE_HEX_ID, () => true],
];
const DAMAGE_SPELLS: readonly string[] = [STRANGLE_HEX_ID, BLACK_PIT_ID];

/** A spell of `unit` for a fight to come, or null to leave its magic to the core NPC. */
function npcCast(engine: Engine, state: GameState, unit: UnitState): Action | null {
  const { scenario } = engine;
  const options = engine
    .unitOptions(state, unit.id)
    .filter((o): o is AbilityOption => o.t === 'ability');
  // Banishing and summoning come first: the core NPC's.
  if (options.some((o) => o.kind === 'banish' || o.kind === 'summon')) return null;
  for (const [id, suits] of CASTS) {
    const option = options.find((o) => o.abilityId === id);
    if (!option) continue;
    const targets = soonest(
      scenario,
      state,
      unitsAt(state, option.targets).filter((u) => !under(state, u, id) && suits(scenario, u)),
    ).filter(
      (u) =>
        DAMAGE_SPELLS.includes(id) ||
        (enemyGap(scenario, state, u.owner === unit.owner ? u : unit) <= 2 * NEAR &&
          !has(scenario, u, 'FACTION TERRAIN')),
    );
    if (targets[0]) return useOf(unit.id, id, targets[0].id);
  }
  return null;
}

// ─── The hook ─────────────────────────────────────────────────────────────────────

export const KRULEBOYZ_NPC: NpcHook = {
  packId: KRULEBOYZ_PACK_ID,
  factions: [KRULEBOYZ_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (d?.player !== player) return null;
    switch (d.kind) {
      case 'place': {
        if (d.reason !== 'relocate') return null;
        const top = state.stack[state.stack.length - 1];
        if (top?.t !== 'place') return null;
        const placement =
          top.relocate?.kind === 'translocation'
            ? stamp(engine, state)
            : top.relocate?.kind === 'frosts'
              ? replacementPlacement(engine, state, state.units[d.unit]!)
              : null;
        return placement ? { t: 'place', placement } : null;
      }
      case 'reaction': {
        if (!PARTS.abilities) return null;
        for (const o of d.options) {
          if (o.ability !== 'pack' || !o.abilityId) continue;
          const target = npcTarget(engine, state, state.units[o.unit]!, o.abilityId, o.targets);
          if (target !== null) return useOf(o.unit, o.abilityId, target);
        }
        // Nothing but the Pebble, saved for a better moment: the core NPC would use it at once.
        return d.options.every((o) => o.abilityId === EYE_PEBBLE_ID) ? { t: 'pass' } : null;
      }
      case 'main': {
        if (state.active !== player || state.stack.length > 0) return null;
        const ability = PARTS.abilities ? npcAbility(engine, state, player) : null;
        if (ability || !PARTS.magic || state.phase !== 'hero') return ability;
        for (const unit of byWorth(engine.scenario, unitsOf(state, player))) {
          if (unit.status !== 'battlefield') continue;
          if (profileOf(engine.scenario, unit).wizard === 0) continue;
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

registerNpcHook(KRULEBOYZ_NPC);
