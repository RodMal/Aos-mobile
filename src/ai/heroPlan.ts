/**
 * Hero phase, commands and reactions planning (M5j), behind the `heroPhase` switch.
 *
 * Uses forked-dice search (`forkChance`, `resolve`, `pickBest` from `search.ts`) and position
 * evaluation (`evaluate`, `features` from `evaluate.ts`) within the shared `StepMeter` /
 * `DECISION_NODES` / `TURN_NODES` budget (`budget.ts`), comparing CP spending against
 * `priors.cpValue` per CP kept:
 *
 * - Hero phase magic: spell and prayer targets, cast order (resolving a follow-up cast for
 *   combo setup spells like Celestial Doom), manifestation summons (Malevolent Maelstrom stays
 *   off per I130; casters avoid spells within 12" of an own Maelstrom per M5w2) and banishments.
 * - Command-point spending and kept CP: Rally (own and enemy hero phase), All-out Attack
 *   (shooting and combat, when the `targets` switch is off), All-out Defence, Counter-charge,
 *   Redeploy (objective or fragile-unit escape placement) and Power Through (own and enemy end
 *   phase, preserving objective control). Kept CP is valued by `priors.cpValue` (with a 1.5x
 *   reserve premium on the first 2 CP kept in turn 0 for the opponent's turn, tapering to 0 at
 *   the end of turn 1 when unused CP are lost, I5).
 * - Reactions: unbinds, cast reactions (Coatl Familiar, Celestial Conduit), start-of-combat
 *   abilities (Groundshaker, Rhythm of the Chase, Fury of The Forest, Venomite Swarm, Ark of
 *   Sotek, Armour Cruncher, Blood Frenzy, Thunderous Roar), Covering Fire, Magical Intervention,
 *   Fight Through the Pain, Glamourweave, Star-venom, Living Battering Ram, Huntmaster's Strike,
 *   Maim and Tear and Scything Blade.
 *
 * Pure: no DOM, React, clock or `Math.random`; never reads `state.rng` and never mutates `state`.
 */
import { activeObjectives } from '../rules/core/objectives.js';
import {
  ARK_OF_SOTEK_ID,
  ARMOUR_CRUNCHER_ID,
  CELESTIAL_CONDUIT_ID,
  COATL_FAMILIAR_ID,
  IllegalActionError,
  STAR_VENOM_ID,
  VENOMITE_SWARM_ID,
  aliveCount,
  currentPlacement,
  enemiesInCombat,
  expectedAttacks,
  expectedDamage,
  hasKeyword,
  inCombat,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitCentre,
  unitDistance,
  unitWhollyWithin,
  unitsOf,
  unitsWithin,
  type Action,
  type Decision,
  type Engine,
  type GameState,
  type PlayerId,
  type ReactionOption,
  type Scenario,
  type UnitId,
  type UnitOption,
  type UnitState,
} from '../engine/index.js';
import { getAbility, unitGrants } from '../engine/abilities/effects.js';
import { FURY_OF_THE_FOREST_ID } from '../engine/abilities/commands.js';
import { fitTargets, priestLevelOf, remainingPowerLevel } from '../engine/abilities/magic.js';
import {
  BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
  DETONATION_RANGE,
  MECHANISMS_OF_TIME_ID,
} from '../engine/abilities/manifestations.js';
import {
  BLOOD_FRENZY_ID,
  MAIM_AND_TEAR_ID,
  THUNDEROUS_ROAR_ID,
} from '../engine/abilities/seraphon.js';
import {
  GROUNDSHAKER_ID,
  HUNTMASTERS_STRIKE_ID,
  LIFEBLOOM_ID,
  LIVING_BATTERING_RAM_ID,
  RHYTHM_OF_THE_CHASE_ID,
  WYLDWOOD_REVENANTS_ID,
} from '../engine/abilities/sylvaneth.js';
import { canRally, commandBlocker, powerThroughTargets } from '../engine/eligibility.js';
import { POWER_UNLEASHED_ID, VENGEFUL_FOREST_SPIRITS_ID } from '../engine/factionTerrainActive.js';
import { npcOubliettePicks } from '../engine/manifestations.js';
import { inCreepingOvergrowth } from '../engine/overgrowth.js';
import { ARMOUR_CRUNCHER_ROLL_ID } from '../engine/seraphonActive.js';
import { SCYTHING_BLADE_ID } from '../engine/sweep.js';
import { ARCANE_VASSAL_ID, supremeUnbindBonus } from '../rules/factions/kroak.js';
import {
  MAELSTROM_SUMMON_ENABLED,
  bestAllocations,
  chooseAction,
  contesting,
  isRanged,
  maelstromSpotIsHostile,
  nearestEnemy,
} from './baseline.js';
import {
  DEFAULT_MIN_BANISH_CHANCE,
  behaviourOpts,
  interventionHasGoodOption,
  isLowOddsBanish,
  isTeleportThreat,
  supportHeroChargeUnsafe,
  type BehaviourOpts,
} from './heuristics.js';
import { nearOwnMaelstrom } from './maelstrom.js';
import { DECISION_NODES, type StepMeter } from './budget.js';
import { evaluate, features } from './evaluate.js';
import { opponentPolicy } from './opponent.js';
import type { NpcConfig } from './params/schema.js';
import { moveTowards, sweepPlacement } from './placement.js';
import {
  forkChance,
  pickBest,
  resolve,
  searchBudget,
  RESOLVE_MAX_ACTIONS,
  type SearchBudget,
} from './search.js';
import { CELESTIAL_DELIVERANCE_ID, CELESTIAL_DOOM_ID, COMETS_CALL_ID } from './seraphonMagic.js';
import { twoDiceChance } from './sylvaneth.js';

/** Bitmask bits in `priors.heroOff` for measuring or turning off individual sub-behaviours. */
export const HERO_OFF = {
  magic: 1,
  rally: 2,
  allOutAttack: 4,
  allOutDefence: 8,
  counterCharge: 16,
  redeploy: 32,
  powerThrough: 64,
  reactions: 128,
} as const;

const SALT = {
  magic: 501,
  rally: 502,
  allOutAttack: 503,
  allOutDefence: 504,
  counterCharge: 505,
  redeploy: 506,
  powerThrough: 507,
  reaction: 508,
} as const;

/** Malevolent Maelstrom stays disabled per owner ruling I130. */
const MALEVOLENT_MAELSTROM_SUMMON_ID = '1f2c-ca29-2c5b-24ba';
const MALEVOLENT_MAELSTROM_WARSCROLL_ID = 'e699-49b7-d2b8-d5fc';

/** Spell/prayer/effect IDs valued in `effectsBonus`. */
const JADE_THORNS_ID = '97df-e136-9fb4-5aca';
const ZEPHYRSPITE_RUSH_ID = '4ea1-b08a-3684-8d35';
const GRASPING_ROOTS_ID = '77cf-59bd-fc8e-f6c7';
const SONG_OF_THE_LOST_ID = 'a865-102f-ce95-480c';
const SONG_OF_DREAD_ID = '4c37-4bd5-f9d5-170a';
const SONG_OF_WAR_ID = '1b5b-a2e8-6dd3-17fb';
const MYSTICAL_UNFORGING_ID = 'e0c2-6f59-3b19-9e51';
const SPEED_OF_HUANCHI_ID = '6086-ce9b-38be-28b2';
const METAMORPHOSIS_ID = 'b4bf-ef71-9dfe-e837';
const ENRAGE_THE_SPITES_ID = 'a924-fd6e-9278-4d4c';

/** Manifestation warscroll IDs. */
const PURPLE_SUN_WS = 'e7a5-e611-4c13-22d0';
const SHACKLES_WS = 'dee3-92a0-27e7-252a';
const GRAVETIDE_WS = '1885-a1aa-bf5d-6d0d';
const PENDULUM_WS = 'fcb6-ae80-2e58-aadb';
const SWORDS_WS = '8cde-fafe-2b2a-ced5';
const COGS_WS = '1aba-bc38-e988-d79f';

/** Free hero-phase abilities that do not consume power level or CP: take immediately. */
const FREE_HERO_ABILITIES = new Set<string>([
  LIFEBLOOM_ID,
  BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
  MECHANISMS_OF_TIME_ID,
  POWER_UNLEASHED_ID,
  'awakened-wyldwood-setup',
  'place-of-power',
  '1f2e-c722-562b-d29b', // Scry the Stars
]);

/** Free reaction abilities that have no downside and should never be skipped due to roll variance. */
const FREE_BENEFICIAL_REACTIONS = new Set<string>([
  'arkOfSotek',
  'venomiteSwarm',
  'groundshaker',
  'rhythmOfTheChase',
  'vengefulForestSpirits',
  'armourCruncherRoll',
  'bloodFrenzy',
  'thunderousRoar',
  'maimAndTear',
  'livingBatteringRam',
  'lifebloom',
  'oubliette',
  'pack',
]);

/** Stack frames that mean an attack, damage allocation, spell or placement is still in progress. */
const IN_PROGRESS_FRAMES = new Set([
  'resolve',
  'allocate',
  'spell',
  'castReact',
  'chantReact',
  'place',
  'prayer',
  'magicalIntervention',
]);

function prior(config: NpcConfig, name: string, fallback: number): number {
  return config.priors[name] ?? fallback;
}

function isOff(config: NpcConfig, bit: number): boolean {
  return (Math.floor(prior(config, 'heroOff', 0)) & bit) !== 0;
}

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return h;
}

function actionKey(a: Action): string {
  return JSON.stringify(a);
}

function dedupe(actions: readonly Action[], max: number): Action[] {
  const seen = new Set<string>();
  const out: Action[] = [];
  for (const a of actions) {
    const k = actionKey(a);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
    if (out.length >= max) break;
  }
  return out;
}

// ─── Kept CP valuation (uses priors.cpValue) ────────────────────────────────────

/**
 * Share of a kept CP's value remaining in the battle round. In turn 0 (`turnIndex === 0`), unused
 * CP carry into the opponent's turn; in turn 1 (`turnIndex === 1`), unused CP are lost at the end
 * of the round (I5), so their marginal value tapers to 0 in the end phase.
 */
export function cpRoundFactor(state: GameState): number {
  if (state.turnIndex === 0) return 1;
  switch (state.phase) {
    case 'hero':
      return 0.75;
    case 'movement':
      return 0.65;
    case 'shooting':
      return 0.55;
    case 'charge':
      return 0.45;
    case 'combat':
      return 0.3;
    case 'end':
      return 0;
  }
}

/**
 * Value of `cp` held by one player: driven by `priors.cpValue` (fitted by `pnpm train`).
 * In turn 0 (`turnIndex === 0`), the first 2 CP kept for the opponent's turn (All-out Defence,
 * Fury of The Forest, etc.) carry a small reserve premium (1.5x `cpValue`) so low-leverage
 * own-turn spending does not drain defensive CP before the opponent acts.
 */
function cpStockValue(cpValue: number, factor: number, turnIndex: 0 | 1, cp: number): number {
  if (turnIndex === 0) {
    const reserve = Math.min(2, Math.max(0, cp));
    const excess = Math.max(0, cp - 2);
    return cpValue * factor * (1.5 * reserve + excess);
  }
  return cpValue * factor * cp;
}

/** Kept-CP value from `player`'s side, driven by `priors.cpValue` (fitted by `pnpm train`). */
export function keptCpScore(config: NpcConfig, state: GameState, player: PlayerId): number {
  const cpValue = prior(config, 'cpValue', 0.3);
  const them = opponent(player);
  const factor = cpRoundFactor(state);
  return (
    cpStockValue(cpValue, factor, state.turnIndex, state.players[player].cp) -
    cpStockValue(cpValue, factor, state.turnIndex, state.players[them].cp)
  );
}

// ─── Tactical evaluation helpers (active effects, manifestations, combat) ───────

function isLivingUnit(scenario: Scenario, u: UnitState): boolean {
  return (
    u.status === 'battlefield' &&
    !u.isManifestation &&
    !isFactionTerrainUnit(scenario, u) &&
    aliveCount(u) > 0
  );
}

function isFragileSupport(engine: Engine, u: UnitState): boolean {
  const p = profileOf(engine.scenario, u);
  if (hasKeyword(engine.scenario, u, 'MONSTER')) return false;
  return (
    isRanged(engine, u) || ((p.wizard ?? 0) > 0 && baselineMeleeOutput(engine.scenario, u) < 4)
  );
}

function totalArmyPoints(scenario: Scenario, state: GameState, player: PlayerId): number {
  let total = 0;
  for (const u of unitsOf(state, player)) {
    const p = profileOf(scenario, u);
    if (p.isFactionTerrain || p.isManifestation) continue;
    total += p.points;
  }
  return Math.max(1, total);
}

/** Approximate VP value of 1 wound on `u`, calibrated to `weights.aliveShare`. */
function woundVpWithTotal(
  scenario: Scenario,
  u: UnitState,
  armyTotal: number,
  aliveWeight: number,
): number {
  const p = profileOf(scenario, u);
  const full = u.models.length * p.health;
  if (full <= 0) return 0;
  return (p.points / armyTotal) * aliveWeight * (1 / full);
}

/** Expected melee damage of `u` against a standard 4+ save target (no ward). */
function baselineMeleeOutput(scenario: Scenario, u: UnitState): number {
  const n = aliveCount(u);
  if (n === 0) return 0;
  const p = profileOf(scenario, u);
  const champions = u.models.filter((m, i) => m.alive && p.models[i]?.champion).length;
  let total = 0;
  for (const w of p.weapons) {
    if (w.kind !== 'melee') continue;
    total += expectedDamage(w, expectedAttacks(w, n, champions), { save: 4, ward: null }).total;
  }
  return total;
}

/** Expected melee damage of `u`'s weapons that have Rend >= 1. */
function rendingMeleeOutput(scenario: Scenario, u: UnitState): number {
  const n = aliveCount(u);
  if (n === 0) return 0;
  const p = profileOf(scenario, u);
  const champions = u.models.filter((m, i) => m.alive && p.models[i]?.champion).length;
  let total = 0;
  for (const w of p.weapons) {
    if (w.kind !== 'melee' || w.rend <= 0) continue;
    total += expectedDamage(w, expectedAttacks(w, n, champions), { save: 4, ward: null }).total;
  }
  return total;
}

/** Expected melee damage `u` deals against a specific target `t`. */
function meleeInto(scenario: Scenario, u: UnitState, t: UnitState): number {
  const n = aliveCount(u);
  if (n === 0 || aliveCount(t) === 0) return 0;
  const p = profileOf(scenario, u);
  const tp = profileOf(scenario, t);
  const champions = u.models.filter((m, i) => m.alive && p.models[i]?.champion).length;
  let total = 0;
  for (const w of p.weapons) {
    if (w.kind !== 'melee') continue;
    total += expectedDamage(w, expectedAttacks(w, n, champions), {
      save: tp.save,
      ward: tp.ward,
    }).total;
  }
  return total;
}

/**
 * Value of active timed effects and All-out Attack save exposure for `side` (in VP).
 * Fast-exits in O(1) when `side` has no active effects and no unit used All-out Attack.
 */
function sideEffectsValue(
  engine: Engine,
  state: GameState,
  side: PlayerId,
  aliveWeight: number,
): number {
  const effects = state.effects;
  const hasOwnEffect = effects !== undefined && effects.some((e) => e.owner === side);
  const mineAll = unitsOf(state, side);
  const hasAoa = mineAll.some((u) => u.allOutAttack && u.status === 'battlefield');
  if (!hasOwnEffect && !hasAoa) return 0;

  const { scenario } = engine;
  const them = opponent(side);
  const mine = mineAll.filter((u) => isLivingUnit(scenario, u));
  const theirs = unitsOf(state, them).filter((u) => isLivingUnit(scenario, u));
  const ownTotal = totalArmyPoints(scenario, state, side);
  const theirTotal = totalArmyPoints(scenario, state, them);
  const ownTurn = state.active === side;
  const avgEnemyWoundVp =
    theirs.length > 0
      ? theirs.reduce((s, e) => s + woundVpWithTotal(scenario, e, theirTotal, aliveWeight), 0) /
        theirs.length
      : 0.1;
  const avgOwnWoundVp =
    mine.length > 0
      ? mine.reduce((s, u) => s + woundVpWithTotal(scenario, u, ownTotal, aliveWeight), 0) /
        mine.length
      : 0.1;

  const nearestGap = (u: UnitState, pool: readonly UnitState[]): number => {
    let best = Infinity;
    for (const o of pool) {
      const g = unitDistance(scenario, u, o);
      if (g < best) best = g;
    }
    return best;
  };

  let score = 0;
  if (hasOwnEffect && effects) {
    for (const eff of effects) {
      if (eff.owner !== side) continue;
      const t = state.units[eff.targetUnit];
      if (!t || !isLivingUnit(scenario, t)) continue;
      const tp = profileOf(scenario, t);

      if (eff.id === JADE_THORNS_ID || eff.id === SONG_OF_WAR_ID) {
        if (t.owner !== side) continue;
        const dmg = baselineMeleeOutput(scenario, t);
        if (dmg <= 0) continue;
        const engaged = inCombat(scenario, state, t);
        const gap = engaged ? 0 : nearestGap(t, theirs);
        const hasRunCharge = effects.some(
          (e) =>
            e.targetUnit === t.id && (e.id === ZEPHYRSPITE_RUSH_ID || e.id === SPEED_OF_HUANCHI_ID),
        );
        const reach = tp.move + (hasRunCharge ? 11.5 : 7.5);
        let prob = 0;
        if (engaged) prob = 1;
        else if (ownTurn && gap <= reach) prob = 0.7;
        else if (ownTurn && gap <= reach + 3) prob = 0.35;
        else if (eff.id === SONG_OF_WAR_ID && gap <= 14) prob = 0.35;
        score += dmg * 0.24 * prob * avgEnemyWoundVp;
      } else if (eff.id === ZEPHYRSPITE_RUSH_ID || eff.id === SPEED_OF_HUANCHI_ID) {
        if (t.owner !== side || inCombat(scenario, state, t)) continue;
        if (state.round === 1 && hasKeyword(scenario, t, 'MONSTER')) continue;
        const dmg = baselineMeleeOutput(scenario, t);
        if (dmg <= 0) continue;
        const gap = nearestGap(t, theirs);
        if (gap > tp.move + 5.5 && gap <= tp.move + 13.5) {
          score += dmg * 0.08 * avgEnemyWoundVp;
        }
      } else if (eff.id === SONG_OF_THE_LOST_ID) {
        if (t.owner !== side) continue;
        const gap = inCombat(scenario, state, t) ? 0 : nearestGap(t, theirs);
        if (gap > 14) continue;
        const threat = theirs
          .filter((e) => unitDistance(scenario, t, e) <= profileOf(scenario, e).move + 9)
          .reduce((s, e) => s + meleeInto(scenario, e, t), 0);
        const mult = eff.data?.ignoreSaveModifiers ? 0.35 : 0.24;
        score +=
          Math.min(tp.health * aliveCount(t), threat) *
          mult *
          woundVpWithTotal(scenario, t, ownTotal, aliveWeight);
      } else if (eff.id === GRASPING_ROOTS_ID) {
        if (t.owner === side || inCombat(scenario, state, t)) continue;
        const dmg = baselineMeleeOutput(scenario, t);
        if (dmg <= 0) continue;
        const gap = nearestGap(t, mine);
        if (gap <= tp.move + 12) {
          score += dmg * 0.16 * avgOwnWoundVp;
        }
      } else if (eff.id === MYSTICAL_UNFORGING_ID) {
        if (t.owner === side) continue;
        const dmg = rendingMeleeOutput(scenario, t);
        if (dmg <= 0) continue;
        const gap = inCombat(scenario, state, t) ? 0 : nearestGap(t, mine);
        if (gap <= 14) {
          score += dmg * 0.2 * avgOwnWoundVp;
        }
      } else if (eff.id === SONG_OF_DREAD_ID) {
        if (t.owner === side || inCombat(scenario, state, t)) continue;
        const inOver = inCreepingOvergrowth(scenario, state, t, side, false);
        const mult = inOver ? 1.5 : 0.4;
        score += mult * woundVpWithTotal(scenario, t, theirTotal, aliveWeight);
      } else if (eff.id === CELESTIAL_DOOM_ID) {
        if (t.owner === side) continue;
        const ward = tp.ward ?? unitGrants(scenario, state, t).ward;
        if (ward == null) continue;
        const wardSave = (7 - ward) / 6;
        const gap = nearestGap(t, mine);
        const reachFactor = gap <= 18 ? 1 : 0.3;
        score +=
          4 * wardSave * reachFactor * woundVpWithTotal(scenario, t, theirTotal, aliveWeight);
      } else if (eff.id === STAR_VENOM_ID) {
        if (t.owner === side) continue;
        const dmg = baselineMeleeOutput(scenario, t);
        const gap = inCombat(scenario, state, t) ? 0 : nearestGap(t, mine);
        if (dmg > 0 && gap <= 12) {
          score += dmg * 0.22 * avgOwnWoundVp;
        }
      } else if (eff.id === ARMOUR_CRUNCHER_ID) {
        if (t.owner === side) continue;
        const attackers = mine.filter((u) => !u.fought && unitDistance(scenario, u, t) <= 3.1);
        const incoming = attackers.reduce((s, u) => s + meleeInto(scenario, u, t), 0);
        score += incoming * 0.25 * woundVpWithTotal(scenario, t, theirTotal, aliveWeight);
      } else if (eff.id === GROUNDSHAKER_ID) {
        if (t.owner === side || t.fought) continue;
        const dmg = baselineMeleeOutput(scenario, t);
        if (dmg > 0 && inCombat(scenario, state, t)) {
          score += dmg * 0.35 * avgOwnWoundVp;
        }
      } else if (eff.id === FURY_OF_THE_FOREST_ID || eff.id === BLOOD_FRENZY_ID) {
        if (t.owner !== side || t.fought) continue;
        const dmg = baselineMeleeOutput(scenario, t);
        if (dmg > 0 && inCombat(scenario, state, t)) {
          score += dmg * 0.45 * avgEnemyWoundVp;
        }
      } else if (eff.id === THUNDEROUS_ROAR_ID) {
        if (t.owner === side) continue;
        if (state.players[them].cp > 0 && inCombat(scenario, state, t)) {
          score += 0.25;
        }
      } else if (eff.id === CELESTIAL_CONDUIT_ID) {
        const bearer = state.units[eff.sourceUnit];
        if (!bearer || bearer.status !== 'battlefield') continue;
        const helped = mine.some(
          (u) =>
            (u.id === bearer.id || unitWhollyWithin(scenario, bearer, u, 12)) &&
            activeObjectives(scenario, state).some((o) => {
              const c = unitCentre(u);
              return Math.hypot(o.x - c.x, o.y - c.y) <= 12 + o.radius;
            }),
        );
        if (helped) score += 0.35;
      }
    }
  }

  // All-out Attack imposes -1 to save until end of turn (I19): penalise when enemies can hit back.
  if (hasAoa) {
    for (const u of mine) {
      if (!u.allOutAttack) continue;
      const wv = woundVpWithTotal(scenario, u, ownTotal, aliveWeight);
      const unfought = enemiesInCombat(scenario, state, u).filter((e) => !e.fought);
      if (unfought.length > 0) {
        const back = unfought.reduce((s, e) => s + meleeInto(scenario, e, u), 0);
        score -= back * 0.22 * wv;
      } else if (state.phase === 'shooting') {
        const near = theirs.filter((e) => unitDistance(scenario, u, e) <= 12);
        if (near.length > 0) {
          const back = near.reduce((s, e) => s + meleeInto(scenario, e, u), 0);
          score -= back * 0.1 * wv;
        }
      }
    }
  }

  return score;
}

/** Value of battlefield manifestations owned by `side` (fast-exits in O(1) when none are on board). */
function sideManifestationsValue(engine: Engine, state: GameState, side: PlayerId): number {
  const mineAll = unitsOf(state, side);
  const manifs = mineAll.filter(
    (m) => m.status === 'battlefield' && m.isManifestation && aliveCount(m) > 0,
  );
  if (manifs.length === 0) return 0;

  const { scenario } = engine;
  const them = opponent(side);
  const mine = mineAll.filter((u) => isLivingUnit(scenario, u));
  const theirs = unitsOf(state, them).filter((u) => isLivingUnit(scenario, u));
  let total = 0;

  for (const m of manifs) {
    let nearestEnemyDist = Infinity;
    let enemiesWithin3 = 0;
    let multiModelNear = false;
    let wardedEnemyNear = false;
    for (const e of theirs) {
      const g = unitDistance(scenario, m, e);
      if (g < nearestEnemyDist) nearestEnemyDist = g;
      if (g <= 3.05) enemiesWithin3++;
      if (g <= 16 && aliveCount(e) >= 5) multiModelNear = true;
      if (g <= 16 && (profileOf(scenario, e).ward ?? unitGrants(scenario, state, e).ward) != null) {
        wardedEnemyNear = true;
      }
    }
    const ws = m.profileId;
    if (ws === PURPLE_SUN_WS) {
      total += 0.35 + (nearestEnemyDist <= 16 ? 0.2 : 0);
    } else if (ws === SHACKLES_WS) {
      total += 0.2 + 0.18 * Math.min(3, enemiesWithin3) + (nearestEnemyDist <= 10 ? 0.1 : 0);
    } else if (ws === GRAVETIDE_WS) {
      total += 0.25 + (multiModelNear ? 0.2 : nearestEnemyDist <= 16 ? 0.1 : 0);
    } else if (ws === PENDULUM_WS) {
      total += 0.35 + (nearestEnemyDist <= 16 ? 0.2 : 0);
    } else if (ws === SWORDS_WS) {
      total += 0.35 + (nearestEnemyDist <= 16 ? 0.15 : 0) + (wardedEnemyNear ? 0.1 : 0);
    } else if (ws === COGS_WS) {
      const friendNear = mine.some((u) => unitsWithin(scenario, m, u, 12));
      total += 0.25 + (friendNear ? 0.15 : 0);
    } else if (ws === MALEVOLENT_MAELSTROM_WARSCROLL_ID) {
      if (!MAELSTROM_SUMMON_ENABLED) {
        total -= 0.4;
      } else {
        const move = profileOf(scenario, m).move;
        let friendPts = 0;
        let foePts = 0;
        for (const u of mine) {
          if (unitDistance(scenario, m, u) <= DETONATION_RANGE) {
            friendPts += profileOf(scenario, u).points;
          }
        }
        for (const e of theirs) {
          if (unitDistance(scenario, m, e) <= DETONATION_RANGE + move) {
            foePts += profileOf(scenario, e).points;
          }
        }
        total += foePts > friendPts ? 0.35 : -0.4;
      }
    } else {
      total += 0.25 + (nearestEnemyDist <= 16 ? 0.15 : 0);
    }
  }
  return total;
}

/** Expected melee damage of engaged units on `side` (for scoring counter-charge engagements). */
function engagedMelee(engine: Engine, state: GameState, side: PlayerId): number {
  let total = 0;
  for (const u of unitsOf(state, side)) {
    if (u.status !== 'battlefield' || aliveCount(u) === 0) continue;
    let best = 0;
    for (const e of enemiesInCombat(engine.scenario, state, u)) {
      const d = meleeInto(engine.scenario, u, e);
      if (d > best) best = d;
    }
    total += best;
  }
  return total;
}

/** Expected incoming charge threat on `unit` from unengaged enemy melee units within 12.5". */
function incomingChargeThreat(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  aliveWeight: number,
): number {
  if (unit.status !== 'battlefield' || aliveCount(unit) === 0) return 0;
  const { scenario } = engine;
  const them = opponent(unit.owner);
  const wv = woundVpWithTotal(
    scenario,
    unit,
    totalArmyPoints(scenario, state, unit.owner),
    aliveWeight,
  );
  let threat = 0;
  for (const e of unitsOf(state, them)) {
    if (!isLivingUnit(scenario, e) || inCombat(scenario, state, e)) continue;
    const gap = unitDistance(scenario, unit, e);
    if (gap > 12.5) continue;
    const needed = Math.max(2, Math.ceil(gap - 0.5));
    const chance = twoDiceChance(needed);
    threat += chance * meleeInto(scenario, e, unit) * wv;
  }
  return threat;
}

interface ScoreOpts {
  counterCharge?: boolean;
  redeployUnit?: UnitId;
}

function positionValue(
  config: NpcConfig,
  engine: Engine,
  state: GameState,
  player: PlayerId,
  opts: ScoreOpts = {},
): number {
  const them = opponent(player);
  const aliveWeight = config.weights.aliveShare ?? 15;
  const rageValue = prior(config, 'heroRageValue', 0.05);
  let v =
    evaluate(config.weights, features(engine, state, player)) +
    keptCpScore(config, state, player) +
    rageValue * ((state.players[player].rageDice ?? 0) - (state.players[them].rageDice ?? 0)) +
    (sideEffectsValue(engine, state, player, aliveWeight) -
      sideEffectsValue(engine, state, them, aliveWeight)) +
    (sideManifestationsValue(engine, state, player) - sideManifestationsValue(engine, state, them));
  if (opts.counterCharge) {
    const w = prior(config, 'engagedWeight', 0.3);
    v +=
      w * (1.25 * engagedMelee(engine, state, player) - 0.85 * engagedMelee(engine, state, them));
  }
  if (opts.redeployUnit) {
    const u = state.units[opts.redeployUnit];
    if (u && isFragileSupport(engine, u)) {
      v -= 0.7 * incomingChargeThreat(engine, state, u, aliveWeight);
    }
  }
  return v;
}

// ─── Rollout helpers (forked dice, bounded horizon, budgeted) ───────────────────

/**
 * Resolves `action` in `player`'s hero phase. When `playFollowUp` is true (combo setup like
 * Celestial Doom against a warded enemy), resolves up to 1 follow-up cast while budget allows,
 * counting every extra `resolve` against `budget`.
 */
function resolveHeroMagic(
  engine: Engine,
  fork: GameState,
  action: Action,
  player: PlayerId,
  isIntervention: boolean,
  playFollowUp: boolean,
  budget: SearchBudget,
  opts?: BehaviourOpts,
): GameState {
  if (isIntervention) {
    return resolveStep(engine, fork, action, player, opts);
  }
  const theirs = opponentPolicy();
  const policy = (e: Engine, st: GameState) =>
    engine.decision(st)?.player === player ? chooseAction(e, st, opts) : theirs(e, st);
  let s = resolve(engine, fork, action, player, policy);
  if (!playFollowUp || budget.used >= budget.nodes) return s;
  const d = engine.decision(s);
  if (!d || d.kind !== 'main' || d.phase !== 'hero' || d.player !== player) return s;
  const next = policy(engine, s);
  if (next.t === 'pass' || next.t === 'command') return s;
  budget.used++;
  s = resolve(engine, s, next, player, policy);
  return s;
}

/**
 * Resolves one reaction or attack step on `fork`: stops as soon as any in-progress attack,
 * damage allocation, spell or placement finishes and control returns to `main`, `fightPick`,
 * a phase-level reaction window, or the next phase (never playing out the opponent's full turn).
 */
function resolveStep(
  engine: Engine,
  fork: GameState,
  action: Action,
  player: PlayerId,
  opts?: BehaviourOpts,
): GameState {
  const startStack = fork.stack.length;
  const startPhase = fork.phase;
  const startActive = fork.active;
  let s = engine.apply(fork, action).state;
  for (let i = 0; i < RESOLVE_MAX_ACTIONS; i++) {
    const d = engine.decision(s);
    if (!d) return s;
    const inProgress = s.stack.some((f) => IN_PROGRESS_FRAMES.has(f.t));
    if (!inProgress) {
      if (d.kind === 'main' || d.kind === 'fightPick') return s;
      if (s.phase !== startPhase || s.active !== startActive) return s;
      if (d.kind === 'reaction' && s.stack.length <= startStack) return s;
    }
    let next: Action | null = null;
    if (
      d.kind === 'place' &&
      d.reason === 'normal' &&
      s.phase === 'movement' &&
      s.active !== d.player &&
      d.player === player
    ) {
      next = redeployPlacementAction(engine, s, d);
    } else if (d.kind === 'place' && d.reason === 'powerThrough' && d.player === player) {
      next = powerThroughPlacementAction(engine, s, d);
    }
    s = engine.apply(
      s,
      next ?? (d.player === player ? chooseAction(engine, s, opts) : opponentPolicy()(engine, s)),
    ).state;
  }
  return s;
}

/**
 * Runs `pickBest` over `candidates` on forked dice, counting every rollout/resolve step against
 * the shared `StepMeter` (`DECISION_NODES` / `TURN_NODES`) and `priors.nodes`.
 */
function searchBest(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
  candidates: readonly Action[],
  opts: {
    salt: number;
    samples: number;
    margin: number;
    rollout: (fork: GameState, action: Action, budget: SearchBudget) => GameState;
    scoreOpts?: (action: Action) => ScoreOpts;
  },
  meter: StepMeter | null,
): Action {
  const first = candidates[0]!;
  if (candidates.length < 2) return first;
  const cap = meter ? meter.cap - meter.used : DECISION_NODES;
  const maxNodes = Math.min(prior(config, 'nodes', 12), cap);
  if (maxNodes < 2) return first;
  const budget = searchBudget(maxNodes);
  // Reserve at least 1 step per candidate so every candidate gets evaluated before extra samples
  // consume the whole budget (e.g. under CI_SEARCH_NODES = 6).
  const perCandidateSamples = Math.max(
    1,
    Math.min(opts.samples, Math.floor(maxNodes / Math.min(candidates.length, maxNodes))),
  );
  const picked = pickBest(
    candidates,
    (action, b) => {
      let total = 0;
      let count = 0;
      const so = opts.scoreOpts ? opts.scoreOpts(action) : undefined;
      for (let k = 0; k < perCandidateSamples; k++) {
        // Sample 0 was already charged by `pickBest`; charge each additional rollout step.
        if (k > 0) {
          if (b.used >= b.nodes) break;
          b.used++;
        }
        try {
          const fork = forkChance(state, opts.salt, k);
          const after = opts.rollout(fork, action, b);
          const v = positionValue(config, engine, after, player, so);
          if (after === fork) {
            total = v;
            count = 1;
            break;
          }
          total += v;
          count++;
        } catch (e) {
          if (e instanceof IllegalActionError) return null;
          throw e;
        }
      }
      if (count === 0) return null;
      return total / count - (action === first ? 0 : opts.margin);
    },
    budget,
  );
  if (meter) meter.used += budget.used;
  return picked.best ?? first;
}

// ─── Candidate generators ───────────────────────────────────────────────────────

/** Static pre-ranker for magic targets so the top candidates fit inside a small candidate cap. */
function staticTargetScore(
  engine: Engine,
  state: GameState,
  abilityId: string,
  targetId: UnitId,
  focusTeleporters = false,
): number {
  const { scenario } = engine;
  const u = state.units[targetId];
  if (!u || u.status !== 'battlefield') return -Infinity;
  const p = profileOf(scenario, u);
  const n = aliveCount(u);
  const left = p.health * n - u.damage;
  const already = (state.effects ?? []).some(
    (e) => e.id === abilityId && e.targetUnit === targetId,
  );
  const dupPenalty = already ? -5000 : 0;
  const teleBonus = focusTeleporters && isTeleportThreat(scenario, u) ? 450 : 0;

  if (abilityId === COMETS_CALL_ID) {
    return dupPenalty + teleBonus + n * 120 + (n === 1 && left <= 2 ? 500 : 0) + p.points * 0.2;
  }
  if (
    abilityId === CELESTIAL_DELIVERANCE_ID ||
    abilityId === METAMORPHOSIS_ID ||
    abilityId === ENRAGE_THE_SPITES_ID
  ) {
    return dupPenalty + teleBonus + (n === 1 && left <= 3 ? 1000 : 0) + p.points;
  }
  if (abilityId === CELESTIAL_DOOM_ID) {
    const ward = p.ward ?? unitGrants(scenario, state, u).ward;
    return dupPenalty + teleBonus + (ward != null ? 1500 : -500) + p.points;
  }
  if (abilityId === JADE_THORNS_ID || abilityId === SONG_OF_WAR_ID) {
    const engaged = inCombat(scenario, state, u);
    const near = nearestEnemy(engine, state, u)?.gap ?? Infinity;
    const reachBonus = engaged ? 1000 : near <= p.move + 8.5 ? 600 : 0;
    return dupPenalty + reachBonus + baselineMeleeOutput(scenario, u) * 30;
  }
  if (abilityId === ZEPHYRSPITE_RUSH_ID || abilityId === SPEED_OF_HUANCHI_ID) {
    if (inCombat(scenario, state, u)) return dupPenalty - 1000;
    const near = nearestEnemy(engine, state, u)?.gap ?? Infinity;
    const bandBonus = near > p.move + 5.5 && near <= p.move + 13.5 ? 800 : 0;
    return dupPenalty + bandBonus + baselineMeleeOutput(scenario, u) * 20;
  }
  if (abilityId === GRASPING_ROOTS_ID) {
    if (inCombat(scenario, state, u)) return dupPenalty - 1000;
    return dupPenalty + teleBonus + baselineMeleeOutput(scenario, u) * 30 + p.points * 0.2;
  }
  if (abilityId === MYSTICAL_UNFORGING_ID) {
    return dupPenalty + teleBonus + rendingMeleeOutput(scenario, u) * 35 + p.points * 0.2;
  }
  if (abilityId === SONG_OF_THE_LOST_ID) {
    const near = nearestEnemy(engine, state, u)?.gap ?? Infinity;
    return dupPenalty + (near <= 14 ? 800 : 0) + (u.damage > 0 ? 300 : 0) + p.points;
  }
  return dupPenalty + p.points;
}

/**
 * Builds up to `max` diverse magic candidates (spells, prayers, summons, banishes) for hero phase.
 * Only inspects active Wizards and Priests with remaining power level, skipping non-casters.
 */
function magicCandidates(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  baseline: Action,
  max: number,
  bopts?: BehaviourOpts,
  isIntervention = false,
): Action[] {
  const { scenario } = engine;
  type Ranked = { action: Action; score: number; kind: string; abilityId: string };
  const ranked: Ranked[] = [];
  const focusTele = Boolean(bopts?.focusTeleporters);
  const minBanish = bopts?.interventionMinBanishChance ?? DEFAULT_MIN_BANISH_CHANCE;

  for (const unit of unitsOf(state, player)) {
    if (unit.status !== 'battlefield') continue;
    const p = profileOf(scenario, unit);
    if ((p.wizard ?? 0) === 0 && priestLevelOf(scenario, unit) === 0) continue;
    if (remainingPowerLevel(scenario, unit) <= 0) continue;
    const avoidSpells = nearOwnMaelstrom(scenario, state, unit);
    const opts = engine
      .unitOptions(state, unit.id)
      .filter((o): o is Extract<UnitOption, { t: 'ability' }> => o.t === 'ability');
    for (const o of opts) {
      if (
        o.kind !== 'spell' &&
        o.kind !== 'prayer' &&
        o.kind !== 'summon' &&
        o.kind !== 'banish' &&
        o.abilityId !== ARCANE_VASSAL_ID
      ) {
        continue;
      }
      // M5w2 (I130): do not cast spells (summons included) within 12" of our own Maelstrom.
      if (avoidSpells && (o.kind === 'spell' || o.kind === 'summon')) continue;
      if (
        o.abilityId === MALEVOLENT_MAELSTROM_SUMMON_ID &&
        (!MAELSTROM_SUMMON_ENABLED || !maelstromSpotIsHostile(engine, state, unit))
      ) {
        continue;
      }

      if (o.kind === 'summon') {
        const def = getAbility(o.abilityId);
        const ws = def?.summonWarscrollId ?? '';
        const priority =
          ws === PURPLE_SUN_WS || ws === PENDULUM_WS || ws === SWORDS_WS || ws === SHACKLES_WS
            ? 900
            : 750;
        ranked.push({
          action: { t: 'ability', unit: unit.id, abilityId: o.abilityId },
          score: priority,
          kind: 'summon',
          abilityId: o.abilityId,
        });
        continue;
      }

      if (o.kind === 'banish') {
        for (const tid of o.targets) {
          if (bopts?.smartIntervention && isIntervention) {
            const tgt = state.units[tid];
            if (tgt && isLowOddsBanish(scenario, unit, tgt, minBanish)) continue;
          }
          ranked.push({
            action: { t: 'ability', unit: unit.id, abilityId: 'banish', target: tid },
            score: 850,
            kind: 'banish',
            abilityId: 'banish',
          });
        }
        continue;
      }

      if (o.abilityId === ARCANE_VASSAL_ID) {
        for (const tid of o.targets) {
          if (nearOwnMaelstrom(scenario, state, state.units[tid]!)) continue;
          ranked.push({
            action: { t: 'ability', unit: unit.id, abilityId: ARCANE_VASSAL_ID, target: tid },
            score: 800,
            kind: 'vassal',
            abilityId: ARCANE_VASSAL_ID,
          });
        }
        continue;
      }

      if (o.targets.length === 0) {
        ranked.push({
          action: { t: 'ability', unit: unit.id, abilityId: o.abilityId },
          score: 500,
          kind: o.kind,
          abilityId: o.abilityId,
        });
        continue;
      }

      const sortedTargets = [...o.targets].sort(
        (a, b) =>
          staticTargetScore(engine, state, o.abilityId, b, focusTele) -
            staticTargetScore(engine, state, o.abilityId, a, focusTele) || (a < b ? -1 : 1),
      );

      if ((o.maxTargets ?? 1) > 1) {
        const bestMulti = fitTargets(
          engine.scenario,
          state,
          unit,
          o.abilityId,
          sortedTargets,
          o.maxTargets ?? 1,
        );
        ranked.push({
          action: { t: 'ability', unit: unit.id, abilityId: o.abilityId, targets: bestMulti },
          score:
            950 + staticTargetScore(engine, state, o.abilityId, bestMulti[0]!, focusTele) * 0.2,
          kind: o.kind,
          abilityId: o.abilityId,
        });
      } else {
        for (const tid of sortedTargets.slice(0, 2)) {
          const s = staticTargetScore(engine, state, o.abilityId, tid, focusTele);
          const damageBoost =
            o.abilityId === CELESTIAL_DELIVERANCE_ID ||
            o.abilityId === COMETS_CALL_ID ||
            o.abilityId === METAMORPHOSIS_ID
              ? 600
              : o.abilityId === CELESTIAL_DOOM_ID
                ? 500
                : 0;
          ranked.push({
            action: { t: 'ability', unit: unit.id, abilityId: o.abilityId, target: tid },
            score: damageBoost + s,
            kind: o.kind,
            abilityId: o.abilityId,
          });
        }
      }
    }
  }

  if (ranked.length === 0) return [];
  ranked.sort((a, b) => b.score - a.score);

  const picked: Action[] = [baseline];
  const baseAbil = baseline.t === 'ability' ? baseline.abilityId : null;
  if (baseAbil) {
    const altTarget = ranked.find(
      (r) => r.abilityId === baseAbil && actionKey(r.action) !== actionKey(baseline),
    );
    if (altTarget) picked.push(altTarget.action);
  }
  const altSpell = ranked.find(
    (r) => (r.kind === 'spell' || r.kind === 'prayer') && r.abilityId !== baseAbil,
  );
  if (altSpell) picked.push(altSpell.action);
  const bestSummon = ranked.find((r) => r.kind === 'summon' && r.abilityId !== baseAbil);
  if (bestSummon) picked.push(bestSummon.action);
  const bestBanish = ranked.find((r) => r.kind === 'banish' && r.abilityId !== baseAbil);
  if (bestBanish) picked.push(bestBanish.action);
  for (const r of ranked) {
    if (picked.length >= max * 2) break;
    picked.push(r.action);
  }
  return dedupe(picked, max);
}

/** Rally candidates in own hero phase: uses direct `canRally` check instead of `unitOptions`. */
function ownRallyCandidates(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  baseline: Action,
  max: number,
): Action[] {
  if (state.players[player].cp < 1) return [];
  const { scenario } = engine;
  const eligible = unitsOf(state, player).filter((u) => canRally(scenario, state, u));
  if (eligible.length === 0) return [];
  const missingPts = (u: UnitState): number => {
    const p = profileOf(scenario, u);
    const full = u.models.length * p.health;
    const lost = u.damage + (u.models.length - aliveCount(u)) * p.health;
    return full > 0 ? p.points * (lost / full) : 0;
  };
  const top = [...eligible]
    .sort((a, b) => missingPts(b) - missingPts(a) || (a.id < b.id ? -1 : 1))
    .slice(0, Math.min(2, max))
    .map((u): Action => ({ t: 'command', command: 'rally', unit: u.id }));
  return dedupe([baseline, { t: 'pass' }, ...top], max);
}

/** Power Through candidates in own end phase: uses direct `powerThroughTargets` check. */
function ownPowerThroughCandidates(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  baseline: Action,
  max: number,
  tagShooters = false,
): Action[] {
  if (state.players[player].cp < 1) return [];
  const { scenario } = engine;
  const pairs: { action: Action; score: number }[] = [];
  for (const unit of unitsOf(state, player)) {
    if (!unit.charged) continue;
    const targets = powerThroughTargets(scenario, state, unit);
    for (const tid of targets) {
      const t = state.units[tid]!;
      const tp = profileOf(scenario, t);
      const left = tp.health * aliveCount(t) - t.damage;
      const score =
        (left <= 3 ? 1000 : 0) + (tagShooters && isRanged(engine, t) ? 500 : 0) + tp.points;
      pairs.push({
        action: { t: 'command', command: 'powerThrough', unit: unit.id, target: tid },
        score,
      });
    }
  }
  if (pairs.length === 0) return [];
  pairs.sort((a, b) => b.score - a.score);
  return dedupe([baseline, { t: 'pass' }, ...pairs.slice(0, 2).map((p) => p.action)], max);
}

// ─── Smart Redeploy & Power Through placement ───────────────────────────────────

/**
 * Picks a legal Redeploy placement: moves onto a reachable uncontrolled objective, or moves a
 * fragile support unit away from the nearest enemy charger; melee units avoid retreating off
 * objectives.
 */
export function redeployPlacementAction(
  engine: Engine,
  state: GameState,
  d: Extract<Decision, { kind: 'place' }>,
): Action | null {
  const unit = state.units[d.unit];
  if (!unit || unit.status !== 'battlefield') return null;
  const { scenario } = engine;
  const c = unitCentre(unit);
  const candidates: Action[] = [];

  const wantedObj = activeObjectives(scenario, state)
    .filter((o) => {
      const os = state.objectives.find((x) => x.id === o.id);
      return os?.stable !== false && os?.controller !== d.player;
    })
    .sort(
      (a, b) =>
        Number(state.objectives.find((x) => x.id === b.id)?.primary === true) -
          Number(state.objectives.find((x) => x.id === a.id)?.primary === true) ||
        Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y),
    )[0];
  if (wantedObj) {
    const dist = Math.hypot(wantedObj.x - c.x, wantedObj.y - c.y);
    if (dist <= d.allowance + wantedObj.radius + 3.8) {
      const p = moveTowards(engine, state, unit.id, wantedObj, Math.min(d.allowance, dist));
      if (p) candidates.push({ t: 'place', placement: p });
    }
  }

  if (isFragileSupport(engine, unit)) {
    const near = nearestEnemy(engine, state, unit);
    if (near) {
      const ec = unitCentre(near.enemy);
      const dx = c.x - ec.x;
      const dy = c.y - ec.y;
      const len = Math.hypot(dx, dy) || 1;
      const away = {
        x: c.x + (dx / len) * (d.allowance + 2),
        y: c.y + (dy / len) * (d.allowance + 2),
      };
      const p = moveTowards(engine, state, unit.id, away, d.allowance);
      if (p) candidates.push({ t: 'place', placement: p });
    }
  }

  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0]!;
  const aliveWeight = 15;
  let best = candidates[0]!;
  let bestScore = -Infinity;
  for (const a of candidates) {
    try {
      const after = engine.apply(state, a).state;
      const uAfter = after.units[unit.id]!;
      let s = evaluate(
        { vpDiff: 1, objectiveVpToCome: 0.8, aliveShare: aliveWeight },
        features(engine, after, d.player),
      );
      if (isFragileSupport(engine, uAfter)) {
        s -= 0.7 * incomingChargeThreat(engine, after, uAfter, aliveWeight);
      }
      if (s > bestScore) {
        bestScore = s;
        best = a;
      }
    } catch {
      // skip illegal
    }
  }
  return best;
}

/**
 * Placement after Power Through: never walk off an objective the unit is contesting right before
 * end-of-turn scoring; otherwise try moving onto an uncontrolled objective, else baseline away.
 */
function powerThroughPlacementAction(
  engine: Engine,
  state: GameState,
  d: Extract<Decision, { kind: 'place' }>,
): Action | null {
  const unit = state.units[d.unit];
  if (!unit || unit.status !== 'battlefield') return null;
  if (contesting(engine, unit, state)) {
    const cur = currentPlacement(unit);
    if (engine.checkPlacement(state, cur).length === 0) {
      return { t: 'place', placement: cur };
    }
    return { t: 'pass' };
  }
  const c = unitCentre(unit);
  const wantedObj = activeObjectives(engine.scenario, state)
    .filter((o) => {
      const os = state.objectives.find((x) => x.id === o.id);
      return os?.stable !== false && os?.controller !== d.player;
    })
    .sort(
      (a, b) =>
        Number(state.objectives.find((x) => x.id === b.id)?.primary === true) -
          Number(state.objectives.find((x) => x.id === a.id)?.primary === true) ||
        Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y),
    )[0];
  if (wantedObj) {
    const dist = Math.hypot(wantedObj.x - c.x, wantedObj.y - c.y);
    if (dist <= d.allowance + wantedObj.radius + 3.8) {
      const p = moveTowards(engine, state, unit.id, wantedObj, Math.min(d.allowance, dist));
      if (p) return { t: 'place', placement: p };
    }
  }
  return null;
}

// ─── Reaction candidate builder ─────────────────────────────────────────────────

function reactionActionForOption(engine: Engine, state: GameState, o: ReactionOption): Action[] {
  const { scenario } = engine;
  if (o.command) {
    if (o.command === 'powerThrough') {
      const unit = state.units[o.unit]!;
      const myHealth = profileOf(scenario, unit).health;
      const targets = enemiesInCombat(scenario, state, unit)
        .filter((e) => profileOf(scenario, e).health < myHealth)
        .sort(
          (a, b) =>
            profileOf(scenario, b).points - profileOf(scenario, a).points || (a.id < b.id ? -1 : 1),
        );
      if (targets.length === 0) return [{ t: 'command', command: 'powerThrough', unit: o.unit }];
      return targets.slice(0, 2).map((t) => ({
        t: 'command',
        command: 'powerThrough',
        unit: o.unit,
        target: t.id,
      }));
    }
    return [{ t: 'command', command: o.command, unit: o.unit }];
  }
  switch (o.ability) {
    case 'unbind':
      return [{ t: 'ability', unit: o.unit, abilityId: 'unbind' }];
    case 'celestialConduit':
      return [{ t: 'ability', unit: o.unit, abilityId: CELESTIAL_CONDUIT_ID }];
    case 'coatlFamiliar':
      return [{ t: 'ability', unit: o.unit, abilityId: COATL_FAMILIAR_ID }];
    case 'wyldwoodRevenants':
      return [{ t: 'ability', unit: o.unit, abilityId: WYLDWOOD_REVENANTS_ID }];
    case 'glamourweave':
      return [{ t: 'ability', unit: o.unit, abilityId: 'glamourweave' }];
    case 'fightThroughThePain': {
      const max = o.maxRageDice ?? 0;
      if (max < 1) return [];
      const dmg = o.damage ?? 0;
      const out: Action[] = [];
      const full = Math.min(max, Math.max(1, dmg));
      out.push({ t: 'ability', unit: o.unit, abilityId: 'fight-through-the-pain', rageDice: full });
      if (full > 1) {
        out.push({ t: 'ability', unit: o.unit, abilityId: 'fight-through-the-pain', rageDice: 1 });
      }
      return out;
    }
    case 'lifebloom':
      return [{ t: 'ability', unit: o.unit, abilityId: LIFEBLOOM_ID }];
    case 'vengefulForestSpirits':
      return [{ t: 'ability', unit: o.unit, abilityId: VENGEFUL_FOREST_SPIRITS_ID }];
    case 'scythingBlade': {
      const use: Action = { t: 'ability', unit: o.unit, abilityId: SCYTHING_BLADE_ID };
      try {
        const declared = engine.apply(state, use).state;
        return sweepPlacement(engine, declared, o.unit) ? [use] : [];
      } catch {
        return [];
      }
    }
    case 'oubliette': {
      const ranked = [...(o.targets ?? [])].sort(
        (a, b) =>
          profileOf(scenario, state.units[b]!).points - profileOf(scenario, state.units[a]!).points,
      );
      const picks = npcOubliettePicks(scenario, state, state.units[o.unit]!, ranked);
      return picks.length > 0
        ? [
            {
              t: 'ability',
              unit: o.unit,
              abilityId: BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
              targets: picks,
            },
          ]
        : [];
    }
    case 'arkOfSotek': {
      const ranked = [...(o.targets ?? [])].sort(
        (a, b) =>
          profileOf(scenario, state.units[b]!).points - profileOf(scenario, state.units[a]!).points,
      );
      return ranked.length > 0
        ? [
            {
              t: 'ability',
              unit: o.unit,
              abilityId: ARK_OF_SOTEK_ID,
              targets: ranked.slice(0, o.maxTargets ?? 1),
            },
          ]
        : [];
    }
    case 'groundshaker':
    case 'rhythmOfTheChase':
    case 'venomiteSwarm':
    case 'armourCruncher':
    case 'armourCruncherRoll':
    case 'livingBatteringRam':
    case 'starVenom':
    case 'thunderousRoar':
    case 'maimAndTear': {
      const idMap: Record<string, string> = {
        groundshaker: GROUNDSHAKER_ID,
        rhythmOfTheChase: RHYTHM_OF_THE_CHASE_ID,
        venomiteSwarm: VENOMITE_SWARM_ID,
        armourCruncher: ARMOUR_CRUNCHER_ID,
        armourCruncherRoll: ARMOUR_CRUNCHER_ROLL_ID,
        livingBatteringRam: LIVING_BATTERING_RAM_ID,
        starVenom: STAR_VENOM_ID,
        thunderousRoar: THUNDEROUS_ROAR_ID,
        maimAndTear: MAIM_AND_TEAR_ID,
      };
      const abilityId = idMap[o.ability]!;
      const targets = [...(o.targets ?? [])].sort(
        (a, b) =>
          profileOf(scenario, state.units[b]!).points - profileOf(scenario, state.units[a]!).points,
      );
      return targets
        .slice(0, 2)
        .map((target): Action => ({ t: 'ability', unit: o.unit, abilityId, target }));
    }
    case 'pack': {
      if (!o.abilityId) return [];
      const abilityId = o.abilityId;
      if (!o.targets || o.targets.length === 0) return [{ t: 'ability', unit: o.unit, abilityId }];
      const targets = [...o.targets].sort(
        (a, b) =>
          profileOf(scenario, state.units[b]!).points - profileOf(scenario, state.units[a]!).points,
      );
      return targets
        .slice(0, 2)
        .map((target): Action => ({ t: 'ability', unit: o.unit, abilityId, target }));
    }
    case 'bloodFrenzy':
      return [{ t: 'ability', unit: o.unit, abilityId: BLOOD_FRENZY_ID }];
    case 'huntmastersStrike':
      return [{ t: 'ability', unit: o.unit, abilityId: HUNTMASTERS_STRIKE_ID }];
    default:
      return [];
  }
}

/** Classifies a reaction decision to apply the right sub-switch, rollout and candidate priority. */
function reactionChoice(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  d: Extract<Decision, { kind: 'reaction' }>,
  baseline: Action,
  meter: StepMeter | null,
): Action {
  if (d.options.length === 0) return baseline;
  if (d.trigger.startsWith('ambush:')) return baseline;

  const { scenario } = engine;
  const opts = behaviourOpts(config);
  const maxCands = Math.max(2, Math.min(Math.floor(prior(config, 'maxCandidates', 8)), 4));
  const samples = Math.max(
    1,
    Math.floor(prior(config, 'heroSamples', prior(config, 'fightSamples', 2))),
  );
  const margin = prior(config, 'heroMargin', 0.15);

  const hasCmd = (cmd: string) => d.options.some((o) => o.command === cmd);

  // 1. All-out Defence (resolve frame under reaction): resolve the exact incoming attacks.
  if (hasCmd('allOutDefence')) {
    if (isOff(config, HERO_OFF.allOutDefence)) return baseline;
    const cmds = d.options
      .filter(
        (o) =>
          o.command === 'allOutDefence' && profileOf(scenario, state.units[o.unit]!).save !== null,
      )
      .map((o): Action => ({ t: 'command', command: 'allOutDefence', unit: o.unit }));
    const candidates = dedupe([baseline, { t: 'pass' }, ...cmds], maxCands);
    if (candidates.length < 2) return baseline;
    const aodSamples = Math.max(2, Math.floor(prior(config, 'heroDefenseSamples', 3)));
    return searchBest(
      engine,
      state,
      config,
      d.player,
      candidates,
      {
        salt: SALT.allOutDefence + hashId(d.trigger),
        samples: aodSamples,
        margin: prior(config, 'heroCommandMargin', 0.05),
        rollout: (fork, a) => resolveStep(engine, fork, a, d.player, opts),
      },
      meter,
    );
  }

  // 2. Counter-charge (2 CP, enemy charge phase): only consider melee units within realistic range.
  if (hasCmd('counterCharge')) {
    if (isOff(config, HERO_OFF.counterCharge)) return baseline;
    const ranked = d.options
      .filter((o) => o.command === 'counterCharge')
      .map((o) => {
        const u = state.units[o.unit]!;
        const near = nearestEnemy(engine, state, u, Boolean(opts.deprioritiseTerrain));
        const gap = near?.gap ?? Infinity;
        const dmg = baselineMeleeOutput(scenario, u);
        const unsafeHero =
          Boolean(opts.safeHeroes) &&
          near !== null &&
          supportHeroChargeUnsafe(scenario, state, u, near.enemy);
        return { o, gap, dmg, ranged: isRanged(engine, u) && !u.isManifestation, unsafeHero };
      })
      .filter(
        (x) =>
          !x.ranged && !x.unsafeHero && x.dmg > 0 && x.gap <= (opts.tempoCounterCharge ? 10 : 8.5),
      )
      .sort((a, b) => b.dmg / Math.max(2, b.gap) - a.dmg / Math.max(2, a.gap));
    // Skip search when no melee unit is in realistic range and baseline already passes.
    if (ranked.length === 0 && baseline.t === 'pass') return baseline;
    const maxCc = Math.min(3, Math.floor(prior(config, 'chargeCandidates', 5)));
    const cmds = ranked
      .slice(0, 2)
      .map((x): Action => ({ t: 'command', command: 'counterCharge', unit: x.o.unit }));
    const candidates = dedupe([baseline, { t: 'pass' }, ...cmds], maxCc);
    if (candidates.length < 2) return baseline;
    const ccSamples = Math.max(2, Math.floor(prior(config, 'heroChargeSamples', 2)));
    return searchBest(
      engine,
      state,
      config,
      d.player,
      candidates,
      {
        salt: SALT.counterCharge,
        samples: ccSamples,
        margin: prior(config, 'heroCommandMargin', 0.05),
        rollout: (fork, a) => resolveStep(engine, fork, a, d.player, opts),
        scoreOpts: () => ({ counterCharge: true }),
      },
      meter,
    );
  }

  // 3. Redeploy (1 CP, enemy movement phase; may share window with free Scything Blade).
  if (hasCmd('redeploy')) {
    if (isOff(config, HERO_OFF.redeploy)) return baseline;
    if (baseline.t === 'ability' && baseline.abilityId === SCYTHING_BLADE_ID) return baseline;
    const ranked = d.options
      .filter((o) => o.command === 'redeploy')
      .map((o) => {
        const u = state.units[o.unit]!;
        const gap = nearestEnemy(engine, state, u)?.gap ?? Infinity;
        const c = unitCentre(u);
        const nearUnheldObj = activeObjectives(scenario, state).some(
          (obj) =>
            state.objectives.find((x) => x.id === obj.id)?.controller !== d.player &&
            Math.hypot(obj.x - c.x, obj.y - c.y) <= 9.5 + obj.radius,
        );
        const fragile = isFragileSupport(engine, u) && gap <= 10.5;
        return { o, gap, pts: profileOf(scenario, u).points, useful: nearUnheldObj || fragile };
      })
      .filter((x) => x.useful)
      .sort((a, b) => b.pts - a.pts || a.gap - b.gap);
    if (ranked.length === 0 && baseline.t === 'pass') return baseline;
    const cmds = ranked
      .slice(0, 2)
      .map((x): Action => ({ t: 'command', command: 'redeploy', unit: x.o.unit }));
    const candidates = dedupe([baseline, { t: 'pass' }, ...cmds], 3);
    if (candidates.length < 2) return baseline;
    const trackedUnit = cmds[0]?.t === 'command' ? cmds[0].unit : undefined;
    return searchBest(
      engine,
      state,
      config,
      d.player,
      candidates,
      {
        salt: SALT.redeploy,
        samples,
        margin: prior(config, 'heroCommandMargin', 0.05),
        rollout: (fork, a) => resolveStep(engine, fork, a, d.player),
        scoreOpts: (a) => {
          const unit = a.t === 'command' ? a.unit : trackedUnit;
          return unit ? { redeployUnit: unit } : {};
        },
      },
      meter,
    );
  }

  // 4. Power Through reaction (1 CP, enemy end phase).
  if (hasCmd('powerThrough')) {
    if (isOff(config, HERO_OFF.powerThrough)) return baseline;
    const cmds = d.options
      .filter((o) => o.command === 'powerThrough')
      .flatMap((o) => reactionActionForOption(engine, state, o));
    const candidates = dedupe([baseline, { t: 'pass' }, ...cmds], 3);
    if (candidates.length < 2) return baseline;
    return searchBest(
      engine,
      state,
      config,
      d.player,
      candidates,
      {
        salt: SALT.powerThrough + 1,
        samples,
        margin: prior(config, 'heroCommandMargin', 0.05),
        rollout: (fork, a) => resolveStep(engine, fork, a, d.player),
      },
      meter,
    );
  }

  // 5. Enemy hero phase reaction: Rally / Magical Intervention / free Lifebloom / Oubliette.
  if (d.trigger === 'phase:hero') {
    if (
      baseline.t === 'ability' &&
      (baseline.abilityId === LIFEBLOOM_ID ||
        baseline.abilityId === BOUND_FOR_THE_GREAT_OUBLIETTE_ID)
    ) {
      return baseline;
    }
    const acts: Action[] = [baseline, { t: 'pass' }];
    if (!isOff(config, HERO_OFF.rally)) {
      const rallies = d.options
        .filter((o) => o.command === 'rally')
        .sort((a, b) => {
          const ua = state.units[a.unit]!;
          const ub = state.units[b.unit]!;
          const pa = profileOf(scenario, ua);
          const pb = profileOf(scenario, ub);
          const la =
            (ua.damage + (ua.models.length - aliveCount(ua)) * pa.health) /
            (ua.models.length * pa.health);
          const lb =
            (ub.damage + (ub.models.length - aliveCount(ub)) * pb.health) /
            (ub.models.length * pb.health);
          return lb * pb.points - la * pa.points;
        })
        .slice(0, 1)
        .map((o): Action => ({ t: 'command', command: 'rally', unit: o.unit }));
      acts.push(...rallies);
    }
    if (!isOff(config, HERO_OFF.reactions)) {
      const minBanish = opts.interventionMinBanishChance ?? DEFAULT_MIN_BANISH_CHANCE;
      const miOpts = d.options.filter((o) => {
        if (o.command !== 'magicalIntervention') return false;
        if (!opts.smartIntervention) return true;
        return interventionHasGoodOption(engine, state, state.units[o.unit]!, minBanish);
      });
      if (opts.smartIntervention && miOpts.length > 1) {
        miOpts.sort((a, b) => {
          const ua = state.units[a.unit]!;
          const ub = state.units[b.unit]!;
          const ba = supremeUnbindBonus(scenario, ua);
          const bb = supremeUnbindBonus(scenario, ub);
          const pa = profileOf(scenario, ua);
          const pb = profileOf(scenario, ub);
          return (
            bb - ba ||
            Math.max(pb.wizard ?? 0, pb.priest ?? 0) - Math.max(pa.wizard ?? 0, pa.priest ?? 0) ||
            pb.points - pa.points
          );
        });
      }
      const interventions = miOpts
        .slice(0, 1)
        .map((o): Action => ({ t: 'command', command: 'magicalIntervention', unit: o.unit }));
      acts.push(...interventions);
    }
    const candidates = dedupe(acts, 3);
    if (candidates.length < 2) return baseline;
    return searchBest(
      engine,
      state,
      config,
      d.player,
      candidates,
      {
        salt: SALT.rally + 1,
        samples,
        margin: prior(config, 'heroCommandMargin', 0.05),
        rollout: (fork, a) => resolveStep(engine, fork, a, d.player, opts),
      },
      meter,
    );
  }

  // 6. All other reactions (unbind, castReact, start:combat, coveringFire, fightThroughThePain,
  //    glamourweave, wyldwoodRevenants, starVenom, livingBatteringRam, huntmastersStrike, maimAndTear).
  if (isOff(config, HERO_OFF.reactions)) return baseline;
  if (d.options.every((o) => o.ability === 'wyldwoodRevenants')) return baseline;

  const isUnbind = d.options.every((o) => o.ability === 'unbind');
  // Single unbinder with baseline already unbinding: only one sensible option.
  if (isUnbind && d.options.length === 1 && baseline.t === 'ability') return baseline;

  const hasFreeBeneficial = d.options.some(
    (o) => o.ability !== undefined && FREE_BENEFICIAL_REACTIONS.has(o.ability),
  );

  const allActions: Action[] = [baseline];
  const rankedOpts = [...d.options].sort(
    (a, b) =>
      a.cost - b.cost ||
      profileOf(scenario, state.units[b.unit]!).points -
        profileOf(scenario, state.units[a.unit]!).points,
  );
  for (const o of rankedOpts) {
    allActions.push(...reactionActionForOption(engine, state, o));
  }
  if (!isUnbind && !hasFreeBeneficial) {
    allActions.push({ t: 'pass' });
  }
  const candidates = dedupe(allActions, maxCands);
  if (candidates.length < 2) return baseline;

  return searchBest(
    engine,
    state,
    config,
    d.player,
    candidates,
    {
      salt: SALT.reaction + hashId(d.trigger),
      samples,
      margin,
      rollout: (fork, a) => resolveStep(engine, fork, a, d.player),
    },
    meter,
  );
}

// ─── Main entry point for champion.ts ───────────────────────────────────────────

/**
 * Hero-phase, command and reaction decision behind `config.features.heroPhase`.
 * Returns an `Action` when this module governs the decision, or `null` to let `champion.ts`
 * fall through to `movement` / `searchPlan` / `baseline`.
 */
export function plannedHeroAction(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  baseline: Action,
  meter: StepMeter | null = null,
): Action | null {
  const d = engine.decision(state);
  if (!d) return null;

  const opts = behaviourOpts(config);
  const maxCands = Math.max(2, Math.min(Math.floor(prior(config, 'maxCandidates', 8)), 4));
  const samples = Math.max(
    1,
    Math.floor(prior(config, 'heroSamples', prior(config, 'fightSamples', 2))),
  );

  // 1. Hero phase (own hero phase OR Magical Intervention in enemy hero phase).
  if (d.kind === 'main' && d.phase === 'hero') {
    if (baseline.t === 'ability' && FREE_HERO_ABILITIES.has(baseline.abilityId)) {
      return baseline;
    }

    const isIntervention = state.stack[state.stack.length - 1]?.t === 'magicalIntervention';

    // 1a. Magic: spells, prayers, manifestation summons, banishments, Arcane Vassal.
    if (!isOff(config, HERO_OFF.magic)) {
      // Preserve the Seraphon magic plan (M5t, I127) for Arcane Vassal and unwarded Celestial
      // Deliverance so dice noise never overrides Kroak's mortal-wound plan (like I132).
      if (baseline.t === 'ability' && baseline.abilityId === ARCANE_VASSAL_ID) {
        return baseline;
      }
      if (baseline.t === 'ability' && baseline.abilityId === CELESTIAL_DELIVERANCE_ID) {
        const tgt = baseline.target ? state.units[baseline.target] : undefined;
        const tgtWard =
          tgt &&
          (profileOf(engine.scenario, tgt).ward ?? unitGrants(engine.scenario, state, tgt).ward) !=
            null;
        const doomed =
          tgt &&
          (state.effects ?? []).some((e) => e.id === CELESTIAL_DOOM_ID && e.targetUnit === tgt.id);
        if (!tgtWard || doomed) return baseline;
      }

      const magicCap = Math.min(maxCands, Math.floor(prior(config, 'heroCandidates', 3)));
      const cands = magicCandidates(
        engine,
        state,
        d.player,
        baseline,
        magicCap,
        opts,
        isIntervention,
      );
      if (cands.length >= 2) {
        const magicSamples = Math.max(1, Math.floor(prior(config, 'heroMagicSamples', samples)));
        return searchBest(
          engine,
          state,
          config,
          d.player,
          cands,
          {
            salt: SALT.magic + state.round * 17 + (isIntervention ? 99 : 0),
            samples: magicSamples,
            margin: prior(config, 'heroMagicMargin', 0.25),
            rollout: (fork, a, b) => {
              const followUp =
                a.t === 'ability' &&
                (a.abilityId === CELESTIAL_DOOM_ID || a.abilityId === ARCANE_VASSAL_ID);
              return resolveHeroMagic(engine, fork, a, d.player, isIntervention, followUp, b, opts);
            },
          },
          meter,
        );
      }
      if (cands.length === 1) return cands[0]!;
    }

    // 1b. Own hero phase Rally vs keeping CP (once magic is done).
    if (!isIntervention && !isOff(config, HERO_OFF.rally)) {
      const cands = ownRallyCandidates(engine, state, d.player, baseline, 3);
      if (cands.length >= 2) {
        return searchBest(
          engine,
          state,
          config,
          d.player,
          cands,
          {
            salt: SALT.rally,
            samples,
            margin: prior(config, 'heroCommandMargin', 0.05),
            rollout: (fork, a) =>
              a.t === 'pass'
                ? fork
                : resolve(engine, fork, a, d.player, opponentPolicy(), chooseAction),
          },
          meter,
        );
      }
    }

    return baseline;
  }

  // 2. All-out Attack in shooting (when `targets` switch is off).
  if (
    d.kind === 'main' &&
    d.phase === 'shooting' &&
    !config.features.targets &&
    !isOff(config, HERO_OFF.allOutAttack) &&
    baseline.t === 'shoot'
  ) {
    const unit = state.units[baseline.unit]!;
    if (!commandBlocker(engine.scenario, state, d.player, 'allOutAttack', unit)) {
      const baseAoa = baseline.allOutAttack === true;
      // Skip search for trivial shooting attacks (< 2 expected damage) when baseline skips AoA.
      if (!baseAoa && bestAllocations(engine, state, unit, 'shoot', opts).value < 2) {
        return baseline;
      }
      const alt: Action = {
        t: 'shoot',
        unit: baseline.unit,
        allocations: baseline.allocations,
        ...(!baseAoa ? { allOutAttack: true } : {}),
      };
      const aoaSamples = Math.max(2, Math.floor(prior(config, 'heroAttackSamples', 3)));
      return searchBest(
        engine,
        state,
        config,
        d.player,
        [baseline, alt],
        {
          salt: SALT.allOutAttack + hashId(unit.id),
          samples: aoaSamples,
          margin: prior(config, 'heroAoaMargin', 0.25),
          rollout: (fork, a) => resolveStep(engine, fork, a, d.player),
        },
        meter,
      );
    }
    return baseline;
  }

  // 3. All-out Attack in combat (`targets` decision, when `targets` switch is off).
  if (
    d.kind === 'targets' &&
    !config.features.targets &&
    !isOff(config, HERO_OFF.allOutAttack) &&
    baseline.t === 'targets' &&
    baseline.allocations.length > 0
  ) {
    const unit = state.units[d.unit]!;
    if (!commandBlocker(engine.scenario, state, d.player, 'allOutAttack', unit)) {
      const baseAoa = baseline.allOutAttack === true;
      if (!baseAoa && bestAllocations(engine, state, unit, d.mode, opts).value < 2) {
        return baseline;
      }
      const alt: Action = {
        t: 'targets',
        allocations: baseline.allocations,
        ...(!baseAoa ? { allOutAttack: true } : {}),
      };
      const aoaSamples = Math.max(2, Math.floor(prior(config, 'heroAttackSamples', 3)));
      return searchBest(
        engine,
        state,
        config,
        d.player,
        [baseline, alt],
        {
          salt: SALT.allOutAttack + hashId(unit.id),
          samples: aoaSamples,
          margin: prior(config, 'heroAoaMargin', 0.25),
          rollout: (fork, a) => resolveStep(engine, fork, a, d.player),
        },
        meter,
      );
    }
    return baseline;
  }

  // 4. Own end phase: Power Through vs keeping CP (after free abilities like Eruption / Land Awakens).
  if (d.kind === 'main' && d.phase === 'end' && !isOff(config, HERO_OFF.powerThrough)) {
    if (
      baseline.t === 'ability' ||
      (baseline.t === 'command' && baseline.command !== 'powerThrough')
    ) {
      return baseline;
    }
    const cands = ownPowerThroughCandidates(
      engine,
      state,
      d.player,
      baseline,
      3,
      Boolean(opts.powerThroughTag),
    );
    if (cands.length >= 2) {
      return searchBest(
        engine,
        state,
        config,
        d.player,
        cands,
        {
          salt: SALT.powerThrough,
          samples,
          margin: prior(config, 'heroCommandMargin', 0.05),
          rollout: (fork, a) =>
            a.t === 'pass'
              ? fork
              : resolve(engine, fork, a, d.player, opponentPolicy(), chooseAction),
        },
        meter,
      );
    }
    return baseline;
  }

  // 5. Reactions (All-out Defence, Counter-charge, Redeploy, Rally, Power Through, Unbind, etc.).
  if (d.kind === 'reaction') {
    return reactionChoice(engine, state, config, d, baseline, meter);
  }

  // 6. Smart placement after Redeploy (enemy movement phase).
  if (
    d.kind === 'place' &&
    d.reason === 'normal' &&
    state.phase === 'movement' &&
    state.active !== d.player &&
    !isOff(config, HERO_OFF.redeploy)
  ) {
    return redeployPlacementAction(engine, state, d);
  }

  // 7. Smart placement after Power Through (never walk off an objective).
  if (d.kind === 'place' && d.reason === 'powerThrough' && !isOff(config, HERO_OFF.powerThrough)) {
    return powerThroughPlacementAction(engine, state, d);
  }

  return null;
}
