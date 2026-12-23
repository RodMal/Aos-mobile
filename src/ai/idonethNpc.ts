/**
 * The NPC's Idoneth Deepkin (task ID8): it uses the abilities of its units whenever they do
 * something, and picks the tide of each battle round. Its spells and everything else are the core
 * NPC's (measured in `docs/NPC-HISTORY.md`).
 */
import { effectsOnUnit } from '../engine/abilities/effects.js';
import { registerNpcHook } from '../engine/extensions.js';
import type { NpcHook } from '../engine/extensions.js';
import {
  aliveCount,
  inCombat,
  opponent,
  profileOf,
  unitDistance,
  unitsOf,
} from '../engine/query.js';
import type { Action, Engine, GameState, PlayerId, Scenario, UnitState } from '../engine/types.js';
import { activeObjectives, contestedObjective } from '../rules/core/objectives.js';
import {
  ABYSSAL_DWELLER_ID,
  CARRIED_KEY,
  CONCEALING_TIDE_ID,
  DWELLER_KEY,
  INEXORABLE_TIDE_ID,
  openTides,
  SEAS_EMBRACE_ID,
  SWIFT_TIDE_ID,
  TIDE_KEY,
  TIDES,
  TWIN_SHOT_KEY,
  UNPREDICTABLE_TIDE_ID,
} from '../rules/factions/idoneth.js';
import {
  IDONETH_EXTENSION,
  IDONETH_FACTION,
  IDONETH_PACK_ID,
} from '../rules/factions/idonethCore.js';
import { ETHERSEA_UNIT_ID } from '../rules/factions/idonethHeroes.js';
import { isArmyUnit } from '../rules/factions/khazaliteCore.js';
import { contesting } from './baseline.js';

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

const useOf = (unit: string, abilityId: string, target?: string): Action => ({
  t: 'ability',
  unit,
  abilityId,
  ...(target ? { target } : {}),
});

// ─── Tides of Death ───────────────────────────────────────────────────────────────

/** The tide of each battle round. */
const ORDER: readonly string[] = [
  CONCEALING_TIDE_ID,
  SWIFT_TIDE_ID,
  SEAS_EMBRACE_ID,
  UNPREDICTABLE_TIDE_ID,
  INEXORABLE_TIDE_ID,
];

/** The tide for this battle round: the one the order has for it, else the first that is open. */
function tideFor(open: readonly string[], round: number): string | undefined {
  const planned = ORDER[round - 1];
  return planned && open.includes(planned) ? planned : open[0];
}

// ─── Abilities of its units ───────────────────────────────────────────────────────

/** Worth of the enemy units contesting each objective. */
function heldBy(scenario: Scenario, state: GameState, player: PlayerId, objective: string): number {
  return unitsOf(state, opponent(player))
    .filter((u) => isArmyUnit(scenario, u))
    .filter((u) =>
      u.models.some(
        (m, i) => m.alive && contestedObjective(scenario, u, i, state)?.id === objective,
      ),
    )
    .reduce((n, u) => n + worth(scenario, u), 0);
}

/** The target the NPC gives an ability (undefined with none to give), or null not to use it. */
function npcTarget(
  engine: Engine,
  state: GameState,
  user: UnitState,
  id: string,
  targets: readonly string[] | undefined,
): string | undefined | null {
  const { scenario } = engine;
  if (TIDES.some((t) => t.id === id)) {
    // In the enemy hero phase, a tide for the whole battle round is best begun before their turn.
    if (state.active === user.owner) return null;
    const open = openTides(scenario, state, user.owner).map((t) => t.id);
    return id !== SWIFT_TIDE_ID && tideFor(open, state.round) === id ? undefined : null;
  }
  if (id === ABYSSAL_DWELLER_ID) {
    const held = activeObjectives(scenario, state).some(
      (o) =>
        heldBy(scenario, state, user.owner, o.id) > 0 &&
        Math.hypot(o.x - user.models[0]!.x, o.y - user.models[0]!.y) <= NEAR,
    );
    return held ? undefined : null;
  }
  if (!targets || targets.length === 0) return undefined;
  const units = unitsAt(state, targets);
  const fresh = units.filter((u) => !effectsOnUnit(state, u.id).some((e) => e.id === id));
  if (id === ETHERSEA_UNIT_ID) {
    return (
      soonest(
        scenario,
        state,
        fresh.filter((u) => u.id !== user.id),
      )[0]?.id ?? null
    );
  }
  // The rules offer the best target first.
  return fresh[0]?.id ?? null;
}

/** The first of the army's abilities in its own phase that is worth using. */
function npcAbility(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const d = engine.decision(state)!;
  for (const unit of byWorth(scenario, unitsOf(state, player))) {
    for (const o of IDONETH_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (o.t !== 'ability') continue;
      const target = npcTarget(engine, state, unit, o.abilityId, o.targets);
      if (target !== null) return useOf(unit.id, o.abilityId, target);
    }
  }
  return null;
}

// ─── Questions ────────────────────────────────────────────────────────────────────

function answer(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'packChoice' || top.packId !== IDONETH_PACK_ID) return null;
  const { scenario } = engine;
  const ids = top.options.map((o) => o.id);
  const choose = (value: string | undefined): Action | null =>
    value === undefined ? null : { t: 'choose', value };
  switch (top.key) {
    case TIDE_KEY:
      return choose(tideFor(ids, state.round));
    case CARRIED_KEY:
      // A unit that holds nothing where it stands.
      return choose(unitsAt(state, ids).find((u) => !contesting(engine, u, state))?.id);
    case TWIN_SHOT_KEY:
      return choose(ids[0]);
    case DWELLER_KEY:
      return choose(
        [...ids].sort(
          (a, b) => heldBy(scenario, state, player, b) - heldBy(scenario, state, player, a),
        )[0],
      );
    default:
      return null;
  }
}

// ─── The hook ─────────────────────────────────────────────────────────────────────

export const IDONETH_NPC: NpcHook = {
  packId: IDONETH_PACK_ID,
  factions: [IDONETH_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (d?.player !== player) return null;
    switch (d.kind) {
      case 'packChoice':
        return answer(engine, state, player);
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

registerNpcHook(IDONETH_NPC);
