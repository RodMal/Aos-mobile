/**
 * The NPC's Lumineth Realm-lords (task LR8): it uses the abilities of its units whenever they do
 * something, sets a unit up again at an objective its side does not hold when walking would not get
 * it there, and picks the rune with a ward. Its spells and everything else are the core NPC's
 * (measured in `docs/NPC-HISTORY.md`).
 */
import { effectsOnUnit } from '../engine/abilities/effects.js';
import { weaponTargets } from '../engine/combat.js';
import { registerNpcHook } from '../engine/extensions.js';
import type { NpcHook } from '../engine/extensions.js';
import {
  aliveCount,
  enemiesInCombat,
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
  UnitState,
} from '../engine/types.js';
import { activeObjectives } from '../rules/core/objectives.js';
import { has, isArmyUnit } from '../rules/factions/khazaliteCore.js';
import {
  ANCIENT_SPIRITS_ID,
  ENTER_THE_SHRINE_ID,
  EXIT_THE_SHRINE_ID,
  PERFECT_FOOTWORK_ID,
  SHRINE_GUARDIAN_ID,
  WAYSTONE_ID,
} from '../rules/factions/lumineth.js';
import {
  LUMINETH_EXTENSION,
  LUMINETH_FACTION,
  LUMINETH_PACK_ID,
  type Rune,
} from '../rules/factions/luminethCore.js';
import {
  EQUAL_PRODIGIES_ID,
  PUREST_AETHERQUARTZ_ID,
  SEVIRETH_WIND_ID,
  STRENGTH_OF_STONE_ID,
  VALOROUS_INTERVENTION_ID,
  WINDLEAP_ID,
} from '../rules/factions/luminethHeroes.js';
import {
  LOFTED_SHOTS_ID,
  RELENTLESS_ID,
  SPIRIT_OF_THE_WIND_ID,
  WATERWAYS_ID,
} from '../rules/factions/luminethUnits.js';
import { contesting } from './baseline.js';
import { nearTargetPlacement, replacementPlacement, wantedObjectives } from './replacement.js';

const NEAR = 12;

const enemyGap = (scenario: Scenario, state: GameState, unit: UnitState): number =>
  unitsOf(state, opponent(unit.owner))
    .filter((e) => isArmyUnit(scenario, e))
    .reduce((best, e) => Math.min(best, unitDistance(scenario, unit, e)), Infinity);

/** A unit's points, for the part of it that still stands. */
const worth = (scenario: Scenario, unit: UnitState): number =>
  ((profileOf(scenario, unit).points ?? 0) * aliveCount(unit)) / unit.models.length;

const byWorth = (scenario: Scenario, units: readonly UnitState[]): UnitState[] =>
  [...units].sort((a, b) => worth(scenario, b) - worth(scenario, a));

/** Friendly units that fight soonest first: in combat, then near an enemy, then by worth. */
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

// ─── Setting a unit up again ──────────────────────────────────────────────────────

/** The longest charge worth walking for instead. */
const CHARGE_HOPE = 8;

/**
 * Whether setting `unit` up again gets it somewhere it could not walk to: an objective its side
 * does not hold, while it holds none itself and has no enemy within reach of a move and a charge.
 */
export function npcSetsUpAgain(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  id: string,
): boolean {
  const { scenario } = engine;
  const { move } = profileOf(scenario, unit);
  if (inCombat(scenario, state, unit) || contesting(engine, unit, state)) return false;
  if (enemyGap(scenario, state, unit) <= move + CHARGE_HOPE) return false;
  const at = unit.models.find((m) => m.alive)!;
  const goal = wantedObjectives(engine, state, unit.owner, unit)[0];
  if (!goal || Math.hypot(goal.x - at.x, goal.y - at.y) - goal.radius - 3 <= move) return false;
  const up = engine.apply(state, useOf(unit.id, id)).state;
  const d = engine.decision(up);
  return (
    d?.kind === 'place' &&
    d.unit === unit.id &&
    replacementPlacement(engine, up, up.units[unit.id]!) !== null
  );
}

/** Valorous Intervention: beside `target`, within 1" of an enemy unit; null with no such place. */
const intervene = (
  engine: Engine,
  state: GameState,
  unit: UnitState,
  target: string,
): Placement | null => nearTargetPlacement(engine, state, unit, state.units[target]!, 8);

/** The friend in combat with the dearest enemy that Eltharion can join. */
function interventionTarget(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  targets: readonly UnitState[],
): string | null {
  const { scenario } = engine;
  const prize = (u: UnitState): number =>
    Math.max(0, ...enemiesInCombat(scenario, state, u).map((e) => worth(scenario, e)));
  for (const t of [...targets].sort((a, b) => prize(b) - prize(a))) {
    const up = engine.apply(state, useOf(unit.id, VALOROUS_INTERVENTION_ID, t.id)).state;
    const d = engine.decision(up);
    if (d?.kind !== 'place' || d.unit !== unit.id) continue;
    if (intervene(engine, up, up.units[unit.id]!, t.id)) return t.id;
  }
  return null;
}

// ─── Abilities of its units ───────────────────────────────────────────────────────

/**
 * Abilities the hook never picks: they need a plan for a move or a place, which is the search's to
 * make, and leaving the Shrine Luminor.
 */
export const LEFT_ALONE: readonly string[] = [
  SHRINE_GUARDIAN_ID,
  EXIT_THE_SHRINE_ID,
  PERFECT_FOOTWORK_ID,
  RELENTLESS_ID,
];
/** Abilities that take a unit off and set it up again more than 9" from all enemy units. */
const TRANSLOCATIONS: readonly string[] = [WATERWAYS_ID, WAYSTONE_ID];
const SPIRIT_MOVES: readonly string[] = [SPIRIT_OF_THE_WIND_ID, SEVIRETH_WIND_ID];
/** A Hero worth less than this, or a Wizard with no fight in it, is safer on the Shrine. */
const SHRINE_WORTH = 160;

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
  if (TRANSLOCATIONS.includes(id)) {
    return npcSetsUpAgain(engine, state, user, id) ? undefined : null;
  }
  const units = unitsAt(state, targets ?? []);
  if (id === ENTER_THE_SHRINE_ID) {
    const hero = units.find(
      (u) => worth(scenario, u) <= SHRINE_WORTH && has(scenario, u, 'WIZARD (1)'),
    );
    return hero?.id ?? null;
  }
  if (id === VALOROUS_INTERVENTION_ID) {
    return interventionTarget(engine, state, user, units);
  }
  if (SPIRIT_MOVES.includes(id)) {
    return !contesting(engine, user, state) ? undefined : null;
  }
  switch (id) {
    case LOFTED_SHOTS_ID:
      return weaponTargets(scenario, state, user, 'shoot').length === 0 &&
        enemyGap(scenario, state, user) <= 24
        ? undefined
        : null;
    case PUREST_AETHERQUARTZ_ID:
      return enemyGap(scenario, state, user) <= NEAR || state.round >= 4 ? undefined : null;
    case WINDLEAP_ID:
      return state.round >= 2 ? undefined : null;
    case STRENGTH_OF_STONE_ID:
      return units.find((u) => inCombat(scenario, state, u))?.id ?? null;
    case ANCIENT_SPIRITS_ID:
      // Its targets come with the most friends near them first.
      return enemyGap(scenario, state, user) <= 24 ? (units[0]?.id ?? null) : null;
    default:
  }
  if (!targets || targets.length === 0) return undefined;
  if (units.some((u) => u.owner !== user.owner)) {
    const fresh = units.filter((u) => !under(state, u, id));
    return byWorth(scenario, fresh.length > 0 ? fresh : units)[0]?.id ?? null;
  }
  const fresh = units.filter((u) => !under(state, u, id));
  return soonest(scenario, state, fresh)[0]?.id ?? null;
}

/** The first of the army's abilities in its own phase that is worth using. */
function npcAbility(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const d = engine.decision(state)!;
  for (const unit of byWorth(scenario, unitsOf(state, player))) {
    for (const o of LUMINETH_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (o.t !== 'ability') continue;
      const target = npcTarget(engine, state, unit, o.abilityId, o.targets);
      if (target !== null) return useOf(unit.id, o.abilityId, target);
    }
  }
  return null;
}

// ─── Questions ────────────────────────────────────────────────────────────────────

/** The rune picked every battle round: a ward for the units that fight first. */
const RUNE: Rune = 'mountain';

function answer(engine: Engine, state: GameState): Action | null {
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'packChoice' || top.packId !== LUMINETH_PACK_ID) return null;
  const choose = (value: string): Action => ({ t: 'choose', value });
  if (top.key === 'lrRune') return top.options.some((o) => o.id === RUNE) ? choose(RUNE) : null;
  if (top.key === EQUAL_PRODIGIES_ID) {
    const unit = state.units[String(top.data?.['unit'])]!;
    return choose(enemyGap(engine.scenario, state, unit) <= NEAR ? 'ellathor' : 'ellania');
  }
  return null;
}

// ─── Places ───────────────────────────────────────────────────────────────────────

/** The Living Gale: the enemy unit goes as far as it can from the objective nearest to it. */
function blownAway(engine: Engine, state: GameState, unit: UnitState, reach: number): Action {
  const at = unit.models.find((m) => m.alive)!;
  const [near] = activeObjectives(engine.scenario, state)
    .map((o) => ({ o, gap: Math.hypot(o.x - at.x, o.y - at.y) }))
    .sort((a, b) => a.gap - b.gap);
  if (!near) return { t: 'pass' };
  const away = Math.atan2(at.y - near.o.y, at.x - near.o.x);
  for (const turn of [0, 30, -30, 60, -60]) {
    for (const part of [1, 0.5]) {
      const a = away + (turn * Math.PI) / 180;
      const far = reach * part - 0.05;
      const placement: Placement = {
        unit: unit.id,
        models: unit.models.flatMap((m, i) =>
          m.alive
            ? [{ i, x: m.x + Math.cos(a) * far, y: m.y + Math.sin(a) * far, rot: m.rot }]
            : [],
        ),
      };
      if (engine.checkPlacement(state, placement).length === 0) return { t: 'place', placement };
    }
  }
  return { t: 'pass' };
}

function placed(engine: Engine, state: GameState): Action | null {
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'place') return null;
  const unit = state.units[top.unit]!;
  if (top.by !== undefined) return blownAway(engine, state, unit, top.allowance);
  if (top.relocate?.kind !== 'wrath' || !top.relocate.target) return null;
  const placement = intervene(engine, state, unit, top.relocate.target);
  return placement ? { t: 'place', placement } : { t: 'pass' };
}

// ─── The hook ─────────────────────────────────────────────────────────────────────

export const LUMINETH_NPC: NpcHook = {
  packId: LUMINETH_PACK_ID,
  factions: [LUMINETH_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (d?.player !== player) return null;
    switch (d.kind) {
      case 'packChoice':
        return answer(engine, state);
      case 'place':
        return placed(engine, state);
      case 'reaction': {
        for (const o of d.options) {
          if (o.ability !== 'pack' || !o.abilityId) continue;
          const target = npcTarget(engine, state, state.units[o.unit]!, o.abilityId, o.targets);
          if (target !== null) return useOf(o.unit, o.abilityId, target);
        }
        return null;
      }
      case 'main':
        return state.active === player && state.stack.length === 0
          ? npcAbility(engine, state, player)
          : null;
      default:
        return null;
    }
  },
};

registerNpcHook(LUMINETH_NPC);
