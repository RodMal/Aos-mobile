/**
 * The NPC's Nighthaunt (task NH8): it uses the abilities of its units whenever they do something,
 * and sets a unit up again at an objective that nobody holds when walking would not get it there.
 * What it leaves alone is in `LEFT_ALONE`. Its spells, its Nexuses and its answers to the pack's
 * questions are the core NPC's: rules of thumb for those lost games (`docs/NPC-HISTORY.md`).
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
import { isArmyUnit } from '../rules/factions/khazaliteCore.js';
import {
  ETHEREAL_TRANSLOCATION_ID,
  FETTERS_ID,
  HUNGRY_CRYPTS_ID,
  LIGHTSHARD_ID,
  TOME_ID,
  URN_ID,
  VANISH_ID,
} from '../rules/factions/nighthaunt.js';
import {
  ACTIVATED,
  AURA,
  inAura,
  nighthauntUnits,
  NIGHTHAUNT_EXTENSION,
  NIGHTHAUNT_FACTION,
  NIGHTHAUNT_PACK_ID,
} from '../rules/factions/nighthauntCore.js';
import {
  CORPSE_CANDLES_ID,
  DEATH_DEALERS_ID,
  GRIEF_STRICKEN_ID,
  INVOCATION_ID,
  isSentenced,
  NIGHTMARE_LANTERN_ID,
  NO_REST_ID,
  PASSAGE_ID,
  SENTENCED_ID,
  SPECTRAL_ALCHEMY_ID,
  WRAITHSTORM_ID,
} from '../rules/factions/nighthauntHeroes.js';
import {
  CHAINS_OF_DEATH_ID,
  FELL_BLADES_ID,
  SUMMONS,
  WRENCH_SOULS_ID,
} from '../rules/factions/nighthauntLores.js';
import {
  DISCORPORATION_ID,
  LINK_IN_THE_CHAIN_ID,
  NIMBUS_ID,
  SPECTRAL_CARRIAGE_ID,
  UNERRING_HUNTERS_ID,
} from '../rules/factions/nighthauntUnits.js';
import { contesting } from './baseline.js';
import { replacementPlacement, wantedObjectives } from './replacement.js';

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
const soonest = (scenario: Scenario, state: GameState, units: UnitState[]): UnitState[] => {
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

/** Abilities that take a unit off and set it up again more than 9" from all enemy units. */
const TRANSLOCATIONS: readonly string[] = [NIMBUS_ID, DISCORPORATION_ID, ETHEREAL_TRANSLOCATION_ID];
/** Command points kept for the fights of the turn. */
const SPARE_CP = 2;
/** The longest charge worth walking for instead. */
const CHARGE_HOPE = 8;

/**
 * Whether setting `unit` up again gets it somewhere it could not walk to: an objective its side
 * does not hold, while it holds none itself and has no enemy within reach of a move and a charge.
 */
export function npcTranslocates(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  id: string,
): boolean {
  const { scenario } = engine;
  const { move } = profileOf(scenario, unit);
  if (id === ETHEREAL_TRANSLOCATION_ID && state.players[unit.owner].cp < SPARE_CP) return false;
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

// ─── Abilities of its units ───────────────────────────────────────────────────────

/**
 * Abilities the hook never picks: they need a plan for a move, which is the search's to make.
 * Moving the Nexus to the fighting (Hungry Crypts) lost games in self-play.
 */
export const LEFT_ALONE: readonly string[] = [
  PASSAGE_ID,
  VANISH_ID,
  URN_ID,
  FETTERS_ID,
  HUNGRY_CRYPTS_ID,
];

const SPELLS: readonly string[] = [
  WRAITHSTORM_ID,
  INVOCATION_ID,
  GRIEF_STRICKEN_ID,
  WRENCH_SOULS_ID,
  CHAINS_OF_DEATH_ID,
  FELL_BLADES_ID,
  ...SUMMONS.map(([id]) => id),
];
/** Whether `wizard` still has a spell of the faction to cast now. */
const canCast = (engine: Engine, state: GameState, wizard: UnitState): boolean =>
  engine
    .unitOptions(state, wizard.id)
    .some((o) => o.t === 'ability' && SPELLS.includes(o.abilityId));

const fighting = (scenario: Scenario, state: GameState, units: UnitState[]): UnitState[] =>
  units.filter((u) => inCombat(scenario, state, u));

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
    return npcTranslocates(engine, state, user, id) ? undefined : null;
  }
  const friends = nighthauntUnits(scenario, state, user.owner);
  const nearby = friends.filter((u) => inAura(scenario, user, u));
  const units = unitsAt(state, targets ?? []);
  switch (id) {
    case TOME_ID:
      return enemyGap(scenario, state, user) > AURA ? undefined : null;
    case LIGHTSHARD_ID: {
      const now = fighting(scenario, state, nearby).length;
      return now >= 2 || (now > 0 && state.round >= 3) ? undefined : null;
    }
    case LINK_IN_THE_CHAIN_ID:
      return fighting(scenario, state, nearby).length > 0 ? undefined : null;
    case UNERRING_HUNTERS_ID:
      return enemyGap(scenario, state, user) <= 6 ? undefined : null;
    case SPECTRAL_CARRIAGE_ID:
      return enemyGap(scenario, state, user) <= 18 && !inCombat(scenario, state, user)
        ? undefined
        : null;
    case NO_REST_ID: {
      const lost = friends.filter((u) => u.models.some((m) => !m.alive)).length;
      return lost >= 2 || state.round >= 3 ? undefined : null;
    }
    case SPECTRAL_ALCHEMY_ID: {
      // After its shot: damage dealt by it makes the ability certain.
      const canShoot = engine.unitOptions(state, user.id).some((o) => o.t === 'shoot');
      return canShoot ? null : (units[0]?.id ?? null);
    }
    case NIGHTMARE_LANTERN_ID:
    case DEATH_DEALERS_ID: {
      const fresh = fighting(scenario, state, units).filter((u) => !under(state, u, id));
      return byWorth(scenario, fresh)[0]?.id ?? null;
    }
    case SENTENCED_ID: {
      const fresh = units.filter((u) => !isSentenced(state, u));
      return byWorth(scenario, fresh.length > 0 ? fresh : units)[0]?.id ?? null;
    }
    case CORPSE_CANDLES_ID: {
      const foe = byWorth(
        scenario,
        units.filter((u) => u.owner !== user.owner),
      )[0];
      if (foe) return foe.id;
      return state.active === user.owner && user.damage <= 2 && canCast(engine, state, user)
        ? user.id
        : null;
    }
    default:
  }
  if (!targets || targets.length === 0) return undefined;
  if (units.some((u) => u.owner !== user.owner)) return byWorth(scenario, units)[0]?.id ?? null;
  const fresh = units.filter((u) => !under(state, u, id));
  return soonest(scenario, state, fresh)[0]?.id ?? null;
}

/** The first of the army's abilities in its own phase that is worth using. */
function npcAbility(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const d = engine.decision(state)!;
  for (const unit of byWorth(scenario, unitsOf(state, player))) {
    for (const o of NIGHTHAUNT_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (o.t !== 'ability') continue;
      const target = npcTarget(engine, state, unit, o.abilityId, o.targets);
      if (target !== null) return useOf(unit.id, o.abilityId, target);
    }
  }
  return null;
}

// ─── The hook ─────────────────────────────────────────────────────────────────────

export const NIGHTHAUNT_NPC: NpcHook = {
  packId: NIGHTHAUNT_PACK_ID,
  factions: [NIGHTHAUNT_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (!d) return null;
    if (d.kind === 'reaction' && d.player === player) {
      for (const o of d.options) {
        if (o.ability !== 'pack' || !o.abilityId) continue;
        if (!ACTIVATED.some((a) => a.id === o.abilityId)) continue;
        const target = npcTarget(engine, state, state.units[o.unit]!, o.abilityId, o.targets);
        if (target !== null) return useOf(o.unit, o.abilityId, target);
      }
      return null;
    }
    if (d.kind !== 'main' || state.active !== player || state.stack.length !== 0) return null;
    return npcAbility(engine, state, player);
  },
};

registerNpcHook(NIGHTHAUNT_NPC);
