/**
 * Position evaluation for the NPC's search (M5d onwards). `features` turns a state into a
 * named list of numbers seen from one player's side; `evaluate` is a weighted sum of them.
 * Weights are a plain record by feature name, the shape of `NpcConfig.weights`, so self-play
 * training (M5h) can fit them; a name missing from the record weighs 0.
 *
 * Pure: reads the state, never `state.rng`, and changes nothing. Every feature is a difference
 * (this player minus the opponent), so the features for player 0 are the negation of player 1's.
 */
import {
  aliveCount,
  expectedAttacks,
  expectedDamage,
  opponent,
  profileOf,
  unitCentre,
  unitsOf,
  type Engine,
  type GameState,
  type PlayerId,
  type Scenario,
} from '../engine/index.js';
import { battleplanRules } from '../rules/battleplans/index.js';
import { BLAZING_ONSLAUGHT_ID, liveTacticCheck } from '../rules/core/battleTactics.js';

/** The feature names, in the order `features` returns them. */
export const FEATURE_NAMES = [
  /** Own VP minus the opponent's. */
  'vpDiff',
  /** Objective VP each side would score from the objectives held now, over its turns left. */
  'objectiveVpToCome',
  /** Points-weighted share of each army still alive (0..1 each), own minus opponent's. */
  'aliveShare',
  /** Battle Tactic steps completed, plus tiers that would be met if the turn ended now. */
  'tacticProgress',
  /** Expected damage per turn the own units could deal, minus what the opponent's could deal. */
  'threatBalance',
  /** Battle Tactics whoever's turn it is would score if it ended now (RG9). */
  'tacticMet',
  /** `aliveShare` with the destroyed units counted in the army (RG10). */
  'armyShare',
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];

/** Weights by feature name: the shape of `NpcConfig.weights`. */
export type Weights = Readonly<Record<string, number>>;

/** Turns `player` still has to take, counting a turn in progress. */
function turnsLeft(scenario: Scenario, state: GameState, player: PlayerId): number {
  const own = player === state.firstPlayer ? 0 : 1;
  return Math.max(0, scenario.rounds - state.round + (own >= state.turnIndex ? 1 : 0));
}

function objectiveVp(state: GameState, player: PlayerId, scenario: Scenario): number {
  const bp = battleplanRules(scenario.battlefield.id);
  let vp = 0;
  for (const line of bp.endOfTurnScore(state, player, scenario)) vp += line.vp;
  return vp * turnsLeft(scenario, state, player);
}

/**
 * Share of the points of the units on the battlefield still alive: each unit counts by the
 * health it has left. With `whole`, the share of the whole army: destroyed units count 0 and
 * units in reserve count in full.
 */
function aliveShare(scenario: Scenario, state: GameState, player: PlayerId, whole = false): number {
  let total = 0;
  let alive = 0;
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (u.owner !== player || (!whole && u.status !== 'battlefield')) continue;
    const p = profileOf(scenario, u);
    if (p.isFactionTerrain || p.isManifestation) continue;
    total += p.points;
    if (u.status === 'destroyed') continue;
    const full = u.models.length * p.health;
    const left = Math.max(0, aliveCount(u) * p.health - u.damage);
    alive += full > 0 ? p.points * (left / full) : 0;
  }
  return total === 0 ? 0 : alive / total;
}

const tierSteps = { affray: 0, strike: 1, domination: 2, completed: 3 } as const;

function tacticProgress(scenario: Scenario, state: GameState, player: PlayerId): number {
  let n = 0;
  for (const card of scenario.armies[player].tacticCards) {
    n += tierSteps[state.players[player].tacticProgress?.[card.id] ?? 'affray'];
    if (liveTacticCheck(scenario, state, player, card.id)?.met) n += 1;
  }
  return n;
}

/** Of Master of Arms (damage in 3 phases of a turn): what one or two phases are worth so far. */
const PHASES_SHARE = [0, 0.1, 0.35] as const;
/** Phases after which an attack may still add to it. */
const BEFORE_COMBAT = ['hero', 'movement', 'shooting', 'charge'];

/** The tactics `player` would score if their turn ended now: each card counts 1. */
function tacticMet(scenario: Scenario, state: GameState, player: PlayerId): number {
  if (state.active !== player) return 0;
  if (state.seizedThisRound === player && state.turnIndex === 0) return 0;
  let n = 0;
  for (const card of scenario.armies[player].tacticCards) {
    const check = liveTacticCheck(scenario, state, player, card.id);
    if (check?.met) n += 1;
    else if (
      card.id === BLAZING_ONSLAUGHT_ID &&
      check?.tier === 'affray' &&
      BEFORE_COMBAT.includes(state.phase)
    ) {
      const phases = Object.entries(state.damagedInPhases ?? {})
        .filter(
          ([id]) => state.units[id]?.owner !== player && state.units[id]?.status === 'battlefield',
        )
        .map(([, p]) => new Set(p).size);
      n += PHASES_SHARE[Math.min(2, Math.max(0, ...phases)) as 0 | 1 | 2];
    }
  }
  return n;
}

/** Inches a melee unit is assumed to cover beyond its Move: an average charge. */
const MELEE_REACH = 7;

/**
 * Expected damage `player`'s units could deal in one turn: each unit picks the enemy it hurts
 * most among those within its Move plus weapon range (melee: plus an average charge).
 * Distances are centre to centre, so this is an estimate, not a legal-move check.
 */
function threat(scenario: Scenario, state: GameState, player: PlayerId): number {
  const mine = unitsOf(state, player).filter((u) => u.status === 'battlefield');
  const theirs = unitsOf(state, opponent(player)).filter((u) => u.status === 'battlefield');
  let total = 0;
  for (const u of mine) {
    const p = profileOf(scenario, u);
    if (p.isFactionTerrain || p.isManifestation) continue;
    const n = aliveCount(u);
    if (n === 0) continue;
    const champions = u.models.filter((m, i) => m.alive && p.models[i]?.champion).length;
    const c = unitCentre(u);
    let best = 0;
    for (const e of theirs) {
      const ep = profileOf(scenario, e);
      if (ep.isFactionTerrain || ep.isManifestation || aliveCount(e) === 0) continue;
      const ec = unitCentre(e);
      const dist = Math.hypot(c.x - ec.x, c.y - ec.y);
      let sum = 0;
      for (const w of p.weapons) {
        const reach = p.move + (w.kind === 'melee' ? MELEE_REACH : w.range);
        if (dist > reach) continue;
        sum += expectedDamage(w, expectedAttacks(w, n, champions), {
          save: ep.save,
          ward: ep.ward,
        }).total;
      }
      if (sum > best) best = sum;
    }
    total += best;
  }
  return total;
}

/** The features of `state` for `player`, in `FEATURE_NAMES` order. */
export function features(engine: Engine, state: GameState, player: PlayerId): number[] {
  const sc = engine.scenario;
  const them = opponent(player);
  return [
    state.players[player].vp - state.players[them].vp,
    objectiveVp(state, player, sc) - objectiveVp(state, them, sc),
    aliveShare(sc, state, player) - aliveShare(sc, state, them),
    tacticProgress(sc, state, player) - tacticProgress(sc, state, them),
    threat(sc, state, player) - threat(sc, state, them),
    tacticMet(sc, state, player) - tacticMet(sc, state, them),
    aliveShare(sc, state, player, true) - aliveShare(sc, state, them, true),
  ];
}

/** VP the whole army's health is worth to the NPC, by whichever feature counts it. */
export function healthWeight(weights: Weights): number {
  return (weights.aliveShare ?? 0) + (weights.armyShare ?? 0) || 15;
}

/** The weighted sum of a feature list; a feature with no weight counts 0. */
export function evaluate(weights: Weights, feats: readonly number[]): number {
  let score = 0;
  for (let i = 0; i < FEATURE_NAMES.length; i++) {
    score += (weights[FEATURE_NAMES[i]!] ?? 0) * (feats[i] ?? 0);
  }
  return score;
}
