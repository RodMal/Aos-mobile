/**
 * Sylvaneth overgrown tokens and the creeping overgrowth (the one implementation every rule
 * uses: battle traits, spells, prayers and warscroll abilities).
 *
 * The Creeping Overgrowth (bf2f-f70a-be1e-4d63): "The creeping overgrowth is measured from
 * each terrain feature that has a friendly overgrown token. The range ... is based on the
 * number of friendly overgrown tokens on the battlefield: 0-2: 6", 3-5: 9", 6-8: 12", 9+:
 * whole battlefield."
 *
 * Terrain features are the battlefield's terrain plus faction terrain set up on it (Awakened
 * Wyldwoods, the Seraphon Realmshaper Engine). Tokens are kept per player in
 * `GameState.overgrown`. An Awakened Wyldwood gets its owner's token when it is set up
 * (Budding Forest, 3885-ae8f-a0ed-7b62); the engine treats every friendly Wyldwood on the
 * battlefield as carrying one, so the token goes when the Wyldwood does.
 *
 * This module imports only geometry and `query.ts`, so the ability framework can use it.
 */
import {
  distancePointToBoundary,
  footprintDistanceToPolygon,
  footprintOverlapsPolygon,
  footprintPolygon,
  pointInPolygon,
  type Footprint,
  type Polygon,
} from '../geom/index.js';
import {
  aliveIndices,
  DIST_EPS,
  footprintsDistance,
  modelFootprint,
  profileOf,
  unitFootprints,
  unitsOf,
} from './query.js';
import type { GameState, PlayerId, Scenario, UnitState } from './types.js';
import { controlOf, controlScoreCap } from './abilities/effects.js';

/** Terrain control range (Core Rules): models within 3" of a terrain feature contest it. */
const TERRAIN_CONTROL_RANGE = 3;

/** A terrain feature that can carry overgrown tokens. */
export interface OvergrowthFeature {
  id: string;
  name: string;
  /** Battlefield terrain: its footprint. */
  polygon?: Polygon;
  /** Faction terrain: the unit standing for it. */
  unit?: UnitState;
}

/** True for an Awakened Wyldwood (Sylvaneth faction terrain). */
export function isAwakenedWyldwood(scenario: Scenario, unit: UnitState): boolean {
  const p = profileOf(scenario, unit);
  return (
    p.isFactionTerrain &&
    (p.keywords.includes('AWAKENED WYLDWOOD') || p.name === 'Awakened Wyldwood')
  );
}

/** Every terrain feature on the battlefield: authored terrain, then faction terrain. */
export function terrainFeatures(scenario: Scenario, state: GameState): OvergrowthFeature[] {
  const out: OvergrowthFeature[] = scenario.battlefield.terrain.map((t) => ({
    id: t.id,
    name: t.name,
    polygon: t.polygon,
  }));
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (u.status === 'battlefield' && profileOf(scenario, u).isFactionTerrain) {
      out.push({ id: u.id, name: u.name, unit: u });
    }
  }
  return out;
}

/** IDs of the terrain features that have a friendly overgrown token for `player`. */
export function overgrownTokenIds(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): string[] {
  const features = terrainFeatures(scenario, state);
  const ids = new Set<string>();
  const bare = state.bareWyldwoods ?? [];
  for (const f of features) {
    if (!f.unit || f.unit.owner !== player || bare.includes(f.id)) continue;
    if (isAwakenedWyldwood(scenario, f.unit)) ids.add(f.id);
  }
  const stored = state.overgrown?.[player] ?? [];
  for (const id of stored) if (features.some((f) => f.id === id)) ids.add(id);
  return [...ids];
}

/** True when the feature has a friendly overgrown token for `player`. */
export function hasOvergrownToken(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  featureId: string,
): boolean {
  return overgrownTokenIds(scenario, state, player).includes(featureId);
}

/** Gives `featureId` a friendly overgrown token for `player`. Mutates `state`. */
export function giveOvergrownToken(state: GameState, player: PlayerId, featureId: string): void {
  const both: [string[], string[]] = [
    [...(state.overgrown?.[0] ?? [])],
    [...(state.overgrown?.[1] ?? [])],
  ];
  if (!both[player].includes(featureId)) both[player].push(featureId);
  state.overgrown = both;
}

/** Removes `player`'s overgrown token from `featureId`, an Awakened Wyldwood's own included. */
export function removeOvergrownToken(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  featureId: string,
): void {
  const both: [string[], string[]] = [
    [...(state.overgrown?.[0] ?? [])],
    [...(state.overgrown?.[1] ?? [])],
  ];
  both[player] = both[player].filter((id) => id !== featureId);
  state.overgrown = both;
  const unit = state.units[featureId];
  if (unit && isAwakenedWyldwood(scenario, unit) && !state.bareWyldwoods?.includes(featureId)) {
    state.bareWyldwoods = [...(state.bareWyldwoods ?? []), featureId];
  }
}

/** Creeping overgrowth range for a number of friendly tokens (Infinity: whole battlefield). */
export function creepingOvergrowthRange(tokens: number): number {
  if (tokens >= 9) return Infinity;
  if (tokens >= 6) return 12;
  if (tokens >= 3) return 9;
  return 6;
}

/**
 * Where `player`'s creeping overgrowth reaches, for drawing: the range and the features it is
 * measured from (empty when the player has no token). Same range rule as `inCreepingOvergrowth`.
 */
export function overgrowthReach(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): { range: number; features: OvergrowthFeature[] } {
  const ids = overgrownTokenIds(scenario, state, player);
  if (ids.length === 0) return { range: 0, features: [] };
  return {
    range: creepingOvergrowthRange(ids.length),
    features: terrainFeatures(scenario, state).filter((f) => ids.includes(f.id)),
  };
}

/** Edge distance from a set of bases to a feature (0 when touching or overlapping it). */
export function featureDistance(
  scenario: Scenario,
  feature: OvergrowthFeature,
  fps: readonly Footprint[],
): number {
  if (fps.length === 0) return Infinity;
  if (feature.unit) return footprintsDistance(fps, unitFootprints(scenario, feature.unit));
  const poly = feature.polygon!;
  let best = Infinity;
  for (const fp of fps) {
    if (footprintOverlapsPolygon(fp, poly)) return 0;
    best = Math.min(best, footprintDistanceToPolygon(fp, poly));
  }
  return best;
}

/** Distance from a point to the feature (0 inside it). */
function pointToFeature(
  scenario: Scenario,
  feature: OvergrowthFeature,
  p: readonly [number, number],
): number {
  if (feature.polygon) {
    return pointInPolygon(p, feature.polygon) ? 0 : distancePointToBoundary(p, feature.polygon);
  }
  let best = Infinity;
  for (const fp of unitFootprints(scenario, feature.unit!)) {
    const poly = footprintPolygon(fp);
    best = Math.min(best, pointInPolygon(p, poly) ? 0 : distancePointToBoundary(p, poly));
  }
  return best;
}

/** Corners of the outline used when the usual 24 cannot settle it (0.001" outside any base). */
const FINE_OUTLINE = 192;

/**
 * The outline of a base for "wholly within". The usual outline has its corners up to 0.03" outside
 * a large round base, so a monster wholly within by a hair was refused (a real game, Alarielle
 * 8.99" out with a 9" reach). When a corner is out of reach by no more than that, use a finer outline.
 */
function outlineToMeasure(
  fp: Footprint,
  distance: (p: readonly [number, number]) => number,
  limit: number,
): ReturnType<typeof footprintPolygon> {
  const coarse = footprintPolygon(fp);
  if (fp.kind === 'rect' || fp.kind === 'polygon') return coarse;
  const radius = fp.kind === 'circle' ? fp.r : Math.max(fp.rx, fp.ry);
  const excess = radius * (1 / Math.cos(Math.PI / coarse.length) - 1) + DIST_EPS;
  let near = false;
  for (const p of coarse) {
    const d = distance(p);
    if (d > limit + excess) return coarse;
    near ||= d > limit;
  }
  return near ? footprintPolygon(fp, FINE_OUTLINE) : coarse;
}

/** True when every part of every base in `fps` is within `range` of the feature. */
export function whollyWithinFeature(
  scenario: Scenario,
  feature: OvergrowthFeature,
  fps: readonly Footprint[],
  range: number,
): boolean {
  if (fps.length === 0) return false;
  const limit = range + DIST_EPS;
  const distance = (p: readonly [number, number]): number => pointToFeature(scenario, feature, p);
  return fps.every(
    (fp) =>
      footprintPolygon(fp).every((p) => distance(p) <= limit) ||
      outlineToMeasure(fp, distance, limit).every((p) => distance(p) <= limit),
  );
}

/** Pieces of a base smaller than this (inches) are judged by their centre alone. */
const AREA_STEP = 0.02;

/**
 * True when every part of the base `fp` is within `range` of at least one of the features, which
 * need not be the same one for every part (owner ruling I829: the reaches are one joined area).
 * The base is cut into triangles around its centre. A triangle is covered when its middle is at
 * least its own radius inside a reach, and is cut in four when that cannot be told yet.
 */
function whollyWithinArea(
  scenario: Scenario,
  features: readonly OvergrowthFeature[],
  fp: Footprint,
  range: number,
): boolean {
  const limit = range + DIST_EPS;
  const reach = (p: readonly [number, number]): number =>
    Math.min(...features.map((f) => pointToFeature(scenario, f, p)));
  let outline = footprintPolygon(fp);
  // The outline first, starting from the feature that covered the last corner: most bases are
  // settled here, wholly in one reach or with a corner in none.
  let last: OvergrowthFeature | undefined;
  let several = false;
  for (const p of outline) {
    if (last && pointToFeature(scenario, last, p) <= limit) continue;
    const next = features.find((f) => f !== last && pointToFeature(scenario, f, p) <= limit);
    if (!next) {
      outline = outlineToMeasure(fp, reach, limit);
      if (!outline.every((q) => reach(q) <= limit)) return false;
      several = true;
      break;
    }
    several ||= last !== undefined;
    last = next;
  }
  if (!several) return last !== undefined;
  if (features.some((f) => whollyWithinFeature(scenario, f, [fp], range))) return true;
  type P = readonly [number, number];
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const covered = (a: P, b: P, c: P): boolean => {
    const m: P = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
    const radius = Math.max(...[a, b, c].map((p) => Math.hypot(p[0] - m[0], p[1] - m[1])));
    const d = reach(m);
    if (d > limit) return false;
    if (d + radius <= limit || radius < AREA_STEP) return true;
    const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)];
    return covered(a, ab, ca) && covered(ab, b, bc) && covered(ca, bc, c) && covered(ab, bc, ca);
  };
  const n = outline.length;
  const centre: P = [
    outline.reduce((sum, p) => sum + p[0], 0) / n,
    outline.reduce((sum, p) => sum + p[1], 0) / n,
  ];
  return outline.every((p, i) => covered(centre, p, outline[(i + 1) % n]!));
}

/**
 * True when `unit` is within (or, with `wholly`, wholly within) `player`'s creeping
 * overgrowth: the reaches of all the features with a friendly token, as one area (I829).
 */
export function inCreepingOvergrowth(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  player: PlayerId,
  wholly = false,
): boolean {
  if (unit.status !== 'battlefield') return false;
  const ids = overgrownTokenIds(scenario, state, player);
  if (ids.length === 0) return false;
  const range = creepingOvergrowthRange(ids.length);
  if (range === Infinity) return true;
  const fps = unitFootprints(scenario, unit);
  const features = terrainFeatures(scenario, state).filter(
    (f) => ids.includes(f.id) && f.unit?.id !== unit.id,
  );
  if (wholly) {
    return fps.length > 0 && fps.every((fp) => whollyWithinArea(scenario, features, fp, range));
  }
  return features.some((f) => featureDistance(scenario, f, fps) <= range + DIST_EPS);
}

/** True when a unit standing on `fps` would be within `player`'s creeping overgrowth. */
export function footprintsInOvergrowth(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  fps: readonly Footprint[],
): boolean {
  const ids = overgrownTokenIds(scenario, state, player);
  if (ids.length === 0) return false;
  const range = creepingOvergrowthRange(ids.length);
  return (
    range === Infinity ||
    terrainFeatures(scenario, state).some(
      (f) => ids.includes(f.id) && featureDistance(scenario, f, fps) <= range + DIST_EPS,
    )
  );
}

/**
 * The models of a placement that are not wholly within `player`'s creeping overgrowth: every
 * model if there is no token, none under a whole-battlefield range, otherwise those with a part of
 * their base outside every reach (as `inCreepingOvergrowth` does).
 */
export function modelsOutsideOvergrowth(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  models: readonly { i: number; fp: Footprint }[],
): number[] {
  const ids = overgrownTokenIds(scenario, state, player);
  if (ids.length === 0) return models.map((m) => m.i);
  const range = creepingOvergrowthRange(ids.length);
  if (range === Infinity) return [];
  const features = terrainFeatures(scenario, state).filter((f) => ids.includes(f.id));
  return models.filter((m) => !whollyWithinArea(scenario, features, m.fp, range)).map((m) => m.i);
}

/**
 * Player who controls the feature: the higher total Control of models within 3" of it
 * (manifestations and faction terrain do not count), or null when tied.
 */
export function featureController(
  scenario: Scenario,
  state: GameState,
  feature: OvergrowthFeature,
): PlayerId | null {
  const scores: [number, number] = [0, 0];
  for (const id of state.unitOrder) {
    const unit = state.units[id]!;
    if (unit.status !== 'battlefield' || unit.isManifestation) continue;
    const p = profileOf(scenario, unit);
    const control = controlOf(scenario, state, unit);
    if (control <= 0 || p.isFactionTerrain || p.isManifestation) continue;
    let own = 0;
    for (const i of aliveIndices(unit)) {
      const fp = modelFootprint(scenario, unit, i);
      if (featureDistance(scenario, feature, [fp]) <= TERRAIN_CONTROL_RANGE + DIST_EPS) {
        own += control;
      }
    }
    scores[unit.owner] += Math.min(own, controlScoreCap(state, unit, scenario));
  }
  if (scores[0] > scores[1]) return 0;
  if (scores[1] > scores[0]) return 1;
  return null;
}

/**
 * Owner's ruling I73 (2026-11-18, awaiting confirmation of its scope): faction terrain set up by
 * the opponent is as valid a target to spread overgrowth to as any other feature, the usual rule
 * that the opponent must not control it still applying. `use` says where the target is being
 * picked: Ever Growing's closest feature, or The Burgeoning's named one. To narrow the ruling to
 * The Burgeoning only, return `use === 'burgeoning'`.
 */
export function enemyFactionTerrainIsTarget(_use: 'everGrowing' | 'burgeoning'): boolean {
  return true;
}

/** True when `feature` is faction terrain that `player`'s opponent set up. */
function isEnemyFactionTerrain(feature: OvergrowthFeature, player: PlayerId): boolean {
  return feature.unit !== undefined && feature.unit.owner !== player;
}

/** True when `player` may name `feature` as the target of overgrowth for `use` (see I73). */
export function mayTargetForOvergrowth(
  player: PlayerId,
  feature: OvergrowthFeature,
  use: 'everGrowing' | 'burgeoning',
): boolean {
  return !isEnemyFactionTerrain(feature, player) || enemyFactionTerrainIsTarget(use);
}

/**
 * The terrain feature closest to `fps` that has no friendly overgrown token for `player`
 * (ties go to the first in battlefield order), or null when every feature has one.
 * `excludeId` leaves out the feature measured from.
 */
export function closestFeatureWithoutToken(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  fps: readonly Footprint[],
  excludeId?: string,
): OvergrowthFeature | null {
  const tokens = overgrownTokenIds(scenario, state, player);
  let best: OvergrowthFeature | null = null;
  let bestD = Infinity;
  for (const f of terrainFeatures(scenario, state)) {
    if (f.id === excludeId || tokens.includes(f.id)) continue;
    if (!mayTargetForOvergrowth(player, f, 'everGrowing')) continue;
    const d = featureDistance(scenario, f, fps);
    if (d < bestD - DIST_EPS) {
      best = f;
      bestD = d;
    }
  }
  return best;
}

/** Awakened Wyldwoods `player` has on the battlefield. */
export function friendlyWyldwoods(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] {
  return unitsOf(state, player).filter((u) => isAwakenedWyldwood(scenario, u));
}
