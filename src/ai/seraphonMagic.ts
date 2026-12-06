/**
 * The Seraphon wizards' plan (M5t, re-checked for the November 2026 battletome in D1): the
 * mortal-wound spell (Comet's Call `78d-5a7e-a6c9-7674`) goes on enemies that hold back; the
 * Slann's unbinds are kept for the enemy's combat spells. Celestial Deliverance, Celestial Doom
 * and Arcane Vassal are gone from the data since D1; their ids stay exported only until the inert
 * code that reads them is deleted (D1b). Keyed by ability id, so it plays any Seraphon list. Pure
 * and deterministic; it reads the options the engine offers and never rolls dice.
 */
import { isCoreSeraphonArmy } from '../rules/factions/seraphon.js';
import {
  aliveIndices,
  hasKeyword,
  inCombat,
  isFactionTerrainUnit,
  profileOf,
  unitDistance,
  unitsOf,
  type Action,
  type Engine,
  type GameState,
  type PlayerId,
  type ReactionOption,
  type Scenario,
  type UnitId,
  type UnitOption,
  type UnitState,
} from '../engine/index.js';
import { remainingPowerLevel } from '../engine/abilities/magic.js';
import { hasSupremeMaster } from '../rules/factions/kroak.js';
import { isTeleportThreat, type BehaviourOpts } from './heuristics.js';
import { nearOwnMaelstrom } from './maelstrom.js';

/** Gone since D1 (not in the data); kept until D1b deletes the code that reads it. */
export const CELESTIAL_DELIVERANCE_ID = 'f7bf-5a9-2828-a74';
export const COMETS_CALL_ID = '78d-5a7e-a6c9-7674';
/** Gone since D1 (not in the data); kept until D1b deletes the code that reads it. */
export const CELESTIAL_DOOM_ID = '2209-9b15-d3f-15ed';
/** The Seraphon mortal-wound spells, in the order they are cast. */
export const MORTAL_SPELL_IDS: readonly string[] = [COMETS_CALL_ID];

/**
 * Enemy spells that make a fight go their way: combat buffs (Jade Thorns +1 to wound, Zephyrspite
 * Rush run and charge, Empower Celestite's +1 Rend, Grasping Roots' -1 to charge) and damage
 * spells (Metamorphosis, Enrage The Spites, Comet's Call). The rest (summons and other utility)
 * are worth an unbind only when one is spare.
 */
export const COMBAT_SPELL_IDS: readonly string[] = [
  '97df-e136-9fb4-5aca',
  '4ea1-b08a-3684-8d35',
  '77cf-59bd-fc8e-f6c7',
  'e0c2-6f59-3b19-9e51',
  'b4bf-ef71-9dfe-e837',
  'a924-fd6e-9278-4d4c',
  COMETS_CALL_ID,
];

/** A friendly unit this close (edge to edge) means the enemy is not holding back. */
const HOLD_BACK_GAP = 12;

type AbilityOption = Extract<UnitOption, { t: 'ability' }>;

const onTable = (scenario: Scenario, u: UnitState) =>
  u.status === 'battlefield' &&
  !u.isManifestation &&
  !isFactionTerrainUnit(scenario, u) &&
  aliveIndices(u).length > 0;

/**
 * Holding back: an enemy unit out of combat with no unit of `player` within 12", so the army's
 * blocks cannot get at it and only spells can.
 */
export function holdingBack(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  enemy: UnitState,
): boolean {
  if (inCombat(scenario, state, enemy)) return false;
  return !unitsOf(state, player).some(
    (u) => onTable(scenario, u) && unitDistance(scenario, u, enemy) <= HOLD_BACK_GAP,
  );
}

/** True when `a` ranks above `b`, comparing the first differing entry. */
function lexGreater(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

/** Wounds left, to finish the unit D3 or a few dice could kill. */
function woundsLeft(scenario: Scenario, u: UnitState): number {
  return profileOf(scenario, u).health * aliveIndices(u).length - u.damage;
}

/**
 * The target of a mortal-wound spell: an enemy that holds back first, then the one with the
 * fewest wounds left on its last model, then (when `focusTeleporters` is on) a teleport-away
 * threat, then the most points (ties: unit id).
 */
export function mortalSpellTarget(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  targets: readonly UnitId[],
  focusTeleporters = false,
): UnitId | null {
  const rank = (id: UnitId): number[] => {
    const u = state.units[id]!;
    const last = aliveIndices(u).length === 1 && woundsLeft(scenario, u) <= 2 ? 1 : 0;
    const tele = focusTeleporters && isTeleportThreat(scenario, u) ? 1 : 0;
    return [
      holdingBack(scenario, state, player, u) ? 1 : 0,
      last,
      tele,
      profileOf(scenario, u).points,
    ];
  };
  let best: UnitId | null = null;
  let bestRank: number[] = [];
  for (const id of [...targets].sort()) {
    const r = rank(id);
    if (best === null || lexGreater(r, bestRank)) {
      best = id;
      bestRank = r;
    }
  }
  return best;
}

function abilityOptions(engine: Engine, state: GameState, unit: UnitState): AbilityOption[] {
  return engine.unitOptions(state, unit.id).filter((o): o is AbilityOption => o.t === 'ability');
}

/** The first mortal-wound spell a friendly unit may cast now, the Slann's first. */
function mortalCast(
  engine: Engine,
  state: GameState,
  player: PlayerId,
): { unit: UnitState; option: AbilityOption } | null {
  const units = [...unitsOf(state, player)].sort(
    (a, b) =>
      Number(hasKeyword(engine.scenario, b, 'SLANN')) -
        Number(hasKeyword(engine.scenario, a, 'SLANN')) || (a.id < b.id ? -1 : 1),
  );
  for (const id of MORTAL_SPELL_IDS) {
    for (const unit of units) {
      if (unit.status !== 'battlefield') continue;
      if (nearOwnMaelstrom(engine.scenario, state, unit)) continue;
      const option = abilityOptions(engine, state, unit).find(
        (o) => o.abilityId === id && o.targets.length > 0,
      );
      if (option) return { unit, option };
    }
  }
  return null;
}

/**
 * The wizards' hero-phase plan, before the baseline's: the mortal-wound spell at an enemy holding
 * back. Null when none applies (the baseline goes on).
 */
export function seraphonMagicAction(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  opts?: BehaviourOpts,
): Action | null {
  const { scenario } = engine;
  if (!isCoreSeraphonArmy(scenario, player)) return null;
  // Only Seraphon wizards know these spells and abilities.
  const wizards = unitsOf(state, player).filter(
    (u) =>
      u.status === 'battlefield' &&
      hasKeyword(scenario, u, 'SERAPHON') &&
      (profileOf(scenario, u).wizard ?? 0) > 0,
  );
  if (wizards.length === 0) return null;
  const cast = mortalCast(engine, state, player);
  if (!cast) return null;
  const target = mortalSpellTarget(
    scenario,
    state,
    player,
    cast.option.targets,
    Boolean(opts?.focusTeleporters),
  );
  if (!target) return null;
  return { t: 'ability', unit: cast.unit.id, abilityId: cast.option.abilityId, target };
}

/** The spell an unbind would stop: the `spell` frame under the reaction. */
function spellBeingCast(state: GameState): string | null {
  for (let i = state.stack.length - 1; i >= 0; i--) {
    const f = state.stack[i]!;
    if (f.t === 'spell') return f.abilityId;
  }
  return null;
}

/**
 * Which unbind to try (the Slann with Supreme Master of Order): on a combat spell, the Slann
 * first; on a utility spell, another wizard first, and the Slann only while he has more
 * than one attempt left, so he keeps one for the enemy's combat spells. Returns the action, or a
 * pass when no unbind is worth it; null when the options hold no unbind.
 */
export function seraphonUnbind(
  engine: Engine,
  state: GameState,
  options: readonly ReactionOption[],
): Action | null {
  const unbinds = options.filter((o) => o.ability === 'unbind');
  if (unbinds.length === 0) return null;
  const { scenario } = engine;
  const isSlann = (o: ReactionOption) => hasSupremeMaster(scenario, state.units[o.unit]!);
  if (!unbinds.some(isSlann)) return null;
  const spell = spellBeingCast(state);
  const combat = spell !== null && COMBAT_SPELL_IDS.includes(spell);
  const ordered = [...unbinds].sort((a, b) =>
    combat ? Number(isSlann(b)) - Number(isSlann(a)) : Number(isSlann(a)) - Number(isSlann(b)),
  );
  for (const o of ordered) {
    const u = state.units[o.unit]!;
    if (!combat && isSlann(o) && remainingPowerLevel(scenario, u) <= 1) continue;
    return { t: 'ability', unit: o.unit, abilityId: 'unbind' };
  }
  return { t: 'pass' };
}
