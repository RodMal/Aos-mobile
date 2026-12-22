/**
 * Deployment placement, reserve/ambush comparison and the first-turn / priority choice (M5k),
 * behind the `deployment` feature switch.
 *
 * 1. **Deploy placement & ambush (`plannedDeployAction`)**:
 *    - Generates legal candidate deploy slots across the player's territory (stratified by depth
 *      and lane, plus the baseline slot, home-objective slots, and the safest slots outside enemy
 *      turn-1 charge reach) and, when `d.canAmbush` is true (Hidden Hunters), the reserve/ambush
 *      option.
 *    - Scores each candidate on a `forkChance` copy using `evaluate` (`src/ai/evaluate.ts`) plus a
 *      turn-1 threat term (any deployed melee enemy within `move + MAX_CHARGE_REACH`), positional
 *      terms (home objective control, forward readiness / hero shelter, spacing) and an ambush
 *      value term. Any slot inside enemy turn-1 charge threat pays a heavy floor penalty so no
 *      unit lands inside enemy charge threat when a safe slot exists.
 * 2. **First-turn / priority choice (`plannedPriorityAction`)**:
 *    - Replaces the baseline's "go second when behind on VP" rule (I120) when `deployment` is on.
 *    - Compares `'first'` and `'second'` by simulating one full battle round (one turn each way)
 *      on shared forked dice (`forkChance`, never reading `state.rng`) with `chooseAction` as the
 *      rollout policy, scoring the post-round state with `evaluate`, and counting every candidate
 *      step against the shared `StepMeter` / `DECISION_NODES` / `TURN_NODES` budget.
 *
 * Pure: no DOM, React, clock, or `Math.random`; never reads `state.rng` and never mutates `state`.
 */
import {
  IllegalActionError,
  aliveCount,
  expectedAttacks,
  expectedDamage,
  facingTowards,
  formPlacement,
  hasKeyword,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitBounds,
  unitCentre,
  unitDistance,
  unitFootprints,
  unitGrants,
  unitsOf,
  type Action,
  type Decision,
  type Engine,
  type GameState,
  type Placement,
  type PlayerId,
  type Scenario,
  type UnitState,
} from '../engine/index.js';
import { HIDDEN_HUNTERS_ID, SELFLESS_PROTECTORS_ID } from '../engine/abilities/seraphon.js';
import { abilitiesOf } from '../engine/abilities/effects.js';
import { checkDeployPlacement, npcDeployPlacement } from '../engine/deployment.js';
import { ambushUnits } from '../engine/reserve.js';
import {
  baseFootprint,
  footprintDistanceToPolygon,
  footprintGap,
  pointInPolygon,
  type Footprint,
  type Polygon,
} from '../geom/index.js';
import { contestedObjective } from '../rules/core/objectives.js';
import { CHARGE_GAP, chooseAction, isRanged } from './baseline.js';
import { opponentPolicy } from './opponent.js';
import { DECISION_NODES, type StepMeter } from './budget.js';
import { evaluate, features } from './evaluate.js';
import { enemyListMonsterCount, hammerExposureAt, isMainHammer } from './heuristics.js';
import type { NpcConfig } from './params/schema.js';
import { forkChance, pickBest, RESOLVE_MAX_ACTIONS, searchBudget } from './search.js';
import { twoDiceChance } from './sylvaneth.js';

const SALT = { deploy: 505, priority: 606 } as const;
const DIST_EPS = 1e-6;
/** Spacing of the coarse territory scan for candidate deploy slots, in inches. */
const SLOT_GRID = 2;
/** Minimum centre-to-centre distance between distinct candidate slots, in inches. */
const SLOT_DEDUP = 1.5;
/** Win/loss bonus when a priority rollout reaches the end of the game (round 5). */
const END_GAME_WIN_BONUS = 100;

interface DeployPriors {
  /** Maximum on-table candidate slots scored per deploy decision. */
  slots: number;
  /** Weight on the turn-1 threat term (charge threat floor + expected loss). */
  threatWeight: number;
  /** Floor penalty applied whenever a unit lands inside any deployed enemy's turn-1 charge reach. */
  chargeThreatFloor: number;
  /** Weight on turn-1 enemy shooting threat. */
  rangedThreatWeight: number;
  /** Bonus for the baseline's own safe placement (keeps regiment cohesion unless a slot is clearly better). */
  keepBonus: number;
  /** Bonus for starting on an unheld home objective. */
  objBonus: number;
  /** Positional preference per inch towards desired forward/safe depth. */
  posWeight: number;
  /** Small preference for leaving at least 1" air around friendly units. */
  airBonus: number;
  /** Base value of holding a unit in ambush/reserve (VP-equivalents). */
  ambushValue: number;
  /** Extra ambush value when the enemy army has an isolated-able non-Monster Hero. */
  ambushPreyBonus: number;
  /** Penalty per unit already held in ambush (prevents putting too many units off-table). */
  ambushRepeatPenalty: number;
  /** Minimum non-terrain army units before ambush is preferred over on-table presence. */
  ambushMinUnits: number;
  /** Forked dice samples per side for the first-turn / priority rollout. */
  prioritySamples: number;
  /** Small bias added to 'second' when comparing priority (0 = neutral). */
  prioritySecondBias: number;
  /** Search node cap from config.priors.nodes. */
  nodes: number;
  /** Faction terrain goes to the back, out of the army's way, instead of forward (GH227b). */
  terrainBack: boolean;
}

function deployPriors(config: NpcConfig): DeployPriors {
  const p = config.priors;
  return {
    slots: Math.max(2, Math.floor(p.deploySlots ?? 10)),
    threatWeight: p.deployThreatWeight ?? 1,
    chargeThreatFloor: p.deployChargeThreatFloor ?? 50,
    rangedThreatWeight: p.deployRangedThreatWeight ?? 0.3,
    keepBonus: p.deployKeepBonus ?? 3.0,
    objBonus: p.deployObjBonus ?? 2.5,
    posWeight: p.deployPosWeight ?? 0.08,
    airBonus: p.deployAirBonus ?? 0.25,
    ambushValue: p.deployAmbushValue ?? 2.0,
    ambushPreyBonus: p.deployAmbushPreyBonus ?? 1.0,
    ambushRepeatPenalty: p.deployAmbushRepeatPenalty ?? 4.0,
    ambushMinUnits: Math.max(1, Math.floor(p.deployAmbushMinUnits ?? 4)),
    prioritySamples: Math.max(1, Math.floor(p.prioritySamples ?? 1)),
    prioritySecondBias: p.prioritySecondBias ?? 3,
    nodes: Math.max(1, Math.floor(p.nodes ?? 12)),
    terrainBack: Boolean(config.features.deployTerrainBack),
  };
}

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return h;
}

function polygonCentroid(polys: readonly Polygon[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let n = 0;
  for (const poly of polys) {
    for (const pt of poly) {
      x += pt[0];
      y += pt[1];
      n++;
    }
  }
  return n === 0 ? { x: 0, y: 0 } : { x: x / n, y: y / n };
}

function footprintToPoint(fp: Footprint, x: number, y: number): number {
  return footprintGap(fp, { kind: 'circle', cx: x, cy: y, r: 0 });
}

function gapBelow(a: Footprint, b: Footprint, gap: number): boolean {
  if (a.kind === 'polygon' || b.kind === 'polygon') return footprintGap(a, b) < gap;
  const d = Math.hypot(a.cx - b.cx, a.cy - b.cy);
  const ra =
    a.kind === 'circle'
      ? a.r
      : a.kind === 'ellipse'
        ? Math.max(a.rx, a.ry)
        : Math.hypot(a.hw, a.hh);
  const rb =
    b.kind === 'circle'
      ? b.r
      : b.kind === 'ellipse'
        ? Math.max(b.rx, b.ry)
        : Math.hypot(b.hw, b.hh);
  return d - ra - rb < gap;
}

function placementCentre(p: Placement): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const m of p.models) {
    x += m.x;
    y += m.y;
  }
  const n = Math.max(1, p.models.length);
  return { x: x / n, y: y / n };
}

function expectedWeaponDamage(
  scenario: Scenario,
  attacker: UnitState,
  target: UnitState,
  kind: 'melee' | 'ranged',
): { damage: number; range: number } {
  const ap = profileOf(scenario, attacker);
  const tp = profileOf(scenario, target);
  const n = aliveCount(attacker);
  if (n === 0) return { damage: 0, range: 0 };
  const champions = attacker.models.filter((m, i) => m.alive && ap.models[i]?.champion).length;
  let damage = 0;
  let range = 0;
  for (const w of ap.weapons) {
    if (w.kind !== kind) continue;
    damage += expectedDamage(w, expectedAttacks(w, n, champions), {
      save: tp.save,
      ward: tp.ward,
    }).total;
    if (kind === 'ranged') range = Math.max(range, w.range);
  }
  return { damage, range };
}

/** Charge reach beyond enemy Move used for turn-1 threat (2D6 average 7 + 0.5" engagement = 7.5"). */
export const DEPLOY_CHARGE_REACH = CHARGE_GAP;

/**
 * Enemy units currently on the battlefield that can threaten a turn-1 melee charge:
 * live non-terrain units with at least one melee weapon.
 */
export function enemyChargeThreats(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): { unit: UnitState; move: number; reach: number; centre: { x: number; y: number }; r: number }[] {
  const out: {
    unit: UnitState;
    move: number;
    reach: number;
    centre: { x: number; y: number };
    r: number;
  }[] = [];
  for (const e of unitsOf(state, opponent(player))) {
    if (e.status !== 'battlefield' || aliveCount(e) === 0) continue;
    const ep = profileOf(scenario, e);
    if (ep.isFactionTerrain) continue;
    if (!ep.weapons.some((w) => w.kind === 'melee')) continue;
    const move = ep.move + (unitGrants(scenario, state, e).moveBonus ?? 0);
    const b = unitBounds(scenario, e);
    out.push({
      unit: e,
      move,
      reach: move + DEPLOY_CHARGE_REACH,
      centre: { x: b.x, y: b.y },
      r: b.r,
    });
  }
  return out;
}

/**
 * Turn-1 threat to `unit` at its placed position in `state`:
 * - `inChargeThreat` is true if any deployed melee enemy's edge-to-edge gap is within
 *   `enemyMove + DEPLOY_CHARGE_REACH` (move + 7.5", an average 2D6 charge).
 * - `chargeLoss` estimates the VP-scaled points lost to turn-1 charges.
 * - `rangedLoss` estimates the VP-scaled points lost to turn-1 shooting.
 */
export function turnOneThreat(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): { inChargeThreat: boolean; chargeLoss: number; rangedLoss: number } {
  const p = profileOf(scenario, unit);
  if (p.isFactionTerrain || unit.status !== 'battlefield') {
    return { inChargeThreat: false, chargeLoss: 0, rangedLoss: 0 };
  }
  const woundsLeft = Math.max(1, aliveCount(unit) * p.health - unit.damage);
  // Scale to VP-equivalents matching `aliveShare` (weight ~15 on a 2000-pt army).
  const unitValue = (Math.max(50, p.points) / 2000) * 15;
  let inChargeThreat = false;
  let chargeLoss = 0;
  let rangedLoss = 0;

  for (const e of unitsOf(state, opponent(unit.owner))) {
    if (e.status !== 'battlefield' || aliveCount(e) === 0) continue;
    const ep = profileOf(scenario, e);
    if (ep.isFactionTerrain) continue;
    const eMove = ep.move + (unitGrants(scenario, state, e).moveBonus ?? 0);
    const gap = unitDistance(scenario, unit, e);

    const melee = expectedWeaponDamage(scenario, e, unit, 'melee');
    if (melee.damage > 0 && gap <= eMove + DEPLOY_CHARGE_REACH) {
      inChargeThreat = true;
      const need = Math.max(2, Math.ceil(gap - eMove - 0.5));
      const prob = need <= 2 ? 1 : twoDiceChance(need);
      const share = Math.min(1, melee.damage / woundsLeft);
      chargeLoss += prob * share * unitValue;
    }

    const ranged = expectedWeaponDamage(scenario, e, unit, 'ranged');
    if (ranged.damage > 0 && gap <= eMove + ranged.range) {
      const share = Math.min(1, ranged.damage / woundsLeft);
      rangedLoss += share * unitValue;
    }
  }
  return { inChargeThreat, chargeLoss, rangedLoss };
}

/**
 * Generates diverse legal on-table deploy placements for `unit`:
 * - the safest spots outside deployed enemy charge threat (if any enemies are on table),
 * - home-objective spots,
 * - the baseline slot,
 * - stratified front/mid/back x lane buckets across the legal deploy zone.
 */
export function candidateDeploySlots(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  maxSlots: number,
  baselinePlacement: Placement | null,
): Placement[] {
  const { battlefield } = scenario;
  const own = battlefield.territories[scenario.sides[unit.owner]];
  const enemy = battlefield.territories[scenario.sides[opponent(unit.owner)]];
  const home = polygonCentroid(own);
  const boardCentre = { x: battlefield.width / 2, y: battlefield.height / 2 };
  const facing = facingTowards(home, boardCentre);
  const profile = profileOf(scenario, unit);
  const isTerrain = profile.isFactionTerrain;
  const minGap = isTerrain ? 3 : battlefield.deployGapFromEnemyTerritory;

  const allFps: Footprint[] = [];
  const friendlyFps: Footprint[] = [];
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (u.id === unit.id || u.status !== 'battlefield') continue;
    const fps = unitFootprints(scenario, u);
    allFps.push(...fps);
    if (u.owner === unit.owner) friendlyFps.push(...fps);
  }

  const threats = isTerrain ? [] : enemyChargeThreats(scenario, state, unit.owner);
  const uRadius = unitBounds(scenario, unit).r;

  // Direction from home centroid towards board centre (for territory-agnostic depth/lane axes).
  const dirLen = Math.hypot(boardCentre.x - home.x, boardCentre.y - home.y) || 1;
  const fwdX = (boardCentre.x - home.x) / dirLen;
  const fwdY = (boardCentre.y - home.y) / dirLen;
  const latX = -fwdY;
  const latY = fwdX;

  interface GridPt {
    x: number;
    y: number;
    enemyDist: number;
    lane: number;
    /** Estimated clearance beyond the nearest enemy's move + max charge reach (>0 = safe). */
    threatMargin: number;
  }

  const pts: GridPt[] = [];
  const ownFlat = own.flat();
  const minX = Math.max(1, Math.floor(Math.min(...ownFlat.map((p) => p[0]))));
  const maxX = Math.min(battlefield.width - 1, Math.ceil(Math.max(...ownFlat.map((p) => p[0]))));
  const minY = Math.max(1, Math.floor(Math.min(...ownFlat.map((p) => p[1]))));
  const maxY = Math.min(battlefield.height - 1, Math.ceil(Math.max(...ownFlat.map((p) => p[1]))));

  for (let x = minX; x <= maxX; x += SLOT_GRID) {
    for (let y = minY; y <= maxY; y += SLOT_GRID) {
      if (!own.some((poly) => pointInPolygon([x, y], poly))) continue;
      const ptFp: Footprint = { kind: 'circle', cx: x, cy: y, r: 0 };
      let enemyDist = Infinity;
      for (const poly of enemy) {
        enemyDist = Math.min(enemyDist, footprintDistanceToPolygon(ptFp, poly));
      }
      if (enemyDist + DIST_EPS < minGap) continue;
      if (allFps.some((fp) => footprintToPoint(fp, x, y) <= 0)) continue;
      let threatMargin = Infinity;
      for (const t of threats) {
        const estGap = Math.hypot(x - t.centre.x, y - t.centre.y) - t.r - uRadius;
        threatMargin = Math.min(threatMargin, estGap - t.reach);
      }
      const lane = (x - home.x) * latX + (y - home.y) * latY;
      pts.push({ x, y, enemyDist, lane, threatMargin });
    }
  }

  const out: Placement[] = [];
  const centres: { x: number; y: number }[] = [];

  const pushUnique = (p: Placement): boolean => {
    const c = placementCentre(p);
    if (centres.some((e) => Math.hypot(e.x - c.x, e.y - c.y) < SLOT_DEDUP)) return false;
    out.push(p);
    centres.push(c);
    return true;
  };

  const tryPoint = (x: number, y: number): Placement | null => {
    for (const turn of [0, 90, 270]) {
      const p = formPlacement(scenario, unit, { x, y }, facing + turn);
      if (checkDeployPlacement(scenario, state, unit, p).length === 0) return p;
    }
    return null;
  };

  const hasAir = (p: Placement): boolean => {
    if (friendlyFps.length === 0) return true;
    return p.models.every((m) => {
      const fp = baseFootprint(profile.models[m.i]!.base, m.x, m.y, m.rot);
      return !friendlyFps.some((o) => gapBelow(fp, o, 1));
    });
  };

  const pickFromPool = (pool: readonly GridPt[]): boolean => {
    let fallback: Placement | null = null;
    for (const pt of pool) {
      if (centres.some((e) => Math.hypot(e.x - pt.x, e.y - pt.y) < SLOT_DEDUP)) continue;
      const p = tryPoint(pt.x, pt.y);
      if (!p) continue;
      if (hasAir(p)) return pushUnique(p);
      fallback ??= p;
    }
    return fallback ? pushUnique(fallback) : false;
  };

  // 1. Baseline slot first so it is never dropped by deduplication (when safe it preserves tight
  //    regiment cohesion; when threatened it loses to any safe slot via `chargeThreatFloor`).
  const base = baselinePlacement ?? npcDeployPlacement(scenario, state, unit);
  if (base) pushUnique(base);

  // 2. When enemies are already on the table, guarantee safe candidate slots so no unit lands
  //    inside enemy charge threat when a safe slot exists (even under a small step budget).
  if (threats.length > 0 && pts.length > 0 && out.length < maxSlots) {
    const safePts = pts.filter((p) => p.threatMargin > 0.5);
    if (safePts.length > 0) {
      // Nearest safe slot to the baseline spot (steps straight back without breaking regiment
      // layout), plus forward-most safe slot.
      if (base) {
        const bc = placementCentre(base);
        const nearBaseSafe = [...safePts].sort(
          (a, b) => Math.hypot(a.x - bc.x, a.y - bc.y) - Math.hypot(b.x - bc.x, b.y - bc.y),
        );
        pickFromPool(nearBaseSafe.slice(0, 12));
      }
      if (out.length < maxSlots) {
        const forwardSafe = [...safePts].sort(
          (a, b) => a.enemyDist - b.enemyDist || Math.abs(a.lane) - Math.abs(b.lane),
        );
        pickFromPool(forwardSafe.slice(0, 12));
      }
    }
    if (out.length < maxSlots) {
      const deepestSafe = [...pts].sort(
        (a, b) => b.threatMargin - a.threatMargin || Math.abs(a.lane) - Math.abs(b.lane),
      );
      pickFromPool(deepestSafe.slice(0, 12));
    }
  }

  // 3. Home objective slots (for non-terrain, non-Monster units with control).
  if (!isTerrain && profile.control > 0 && !hasKeyword(scenario, unit, 'MONSTER')) {
    const homeObjs = battlefield.objectives.filter((o) =>
      own.some((poly) => pointInPolygon([o.x, o.y], poly)),
    );
    for (const o of homeObjs) {
      if (out.length >= maxSlots) break;
      const direct = tryPoint(o.x, o.y);
      if (direct && pushUnique(direct)) continue;
      const nearObj = [...pts]
        .filter((pt) => Math.hypot(pt.x - o.x, pt.y - o.y) <= o.radius + uRadius + 1)
        .sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y));
      pickFromPool(nearObj.slice(0, 8));
    }
  }

  // 3b. Synergy anchor: a Slann prefers deploying near a friendly unit with Selfless Protectors
  //     (or friendly hammer), and vice versa, so protection auras activate from turn 1.
  if (!isTerrain && out.length < maxSlots) {
    const isSlann = hasKeyword(scenario, unit, 'SLANN');
    const isProtector = abilitiesOf(scenario, unit).some((a) => a.id === SELFLESS_PROTECTORS_ID);
    if (isSlann || isProtector) {
      const partners = unitsOf(state, unit.owner).filter(
        (u) =>
          u.id !== unit.id &&
          u.status === 'battlefield' &&
          (isSlann
            ? abilitiesOf(scenario, u).some((a) => a.id === SELFLESS_PROTECTORS_ID)
            : hasKeyword(scenario, u, 'SLANN')),
      );
      for (const partner of partners) {
        if (out.length >= maxSlots) break;
        const pc = unitCentre(partner);
        // Sample a tight ring around the partner so a Slann fits within 3" (Selfless Protectors).
        let added = false;
        for (const r of [3.5, 4.5, 5.5, 6.5]) {
          if (added) break;
          for (let deg = 0; deg < 360; deg += 30) {
            const rad = (deg * Math.PI) / 180;
            const px = pc.x + r * Math.cos(rad);
            const py = pc.y + r * Math.sin(rad);
            const p = tryPoint(px, py);
            if (p && pushUnique(p)) {
              added = true;
              break;
            }
          }
        }
      }
    }
  }
  // 4. Stratified 3 (depth) x 3 (lane) buckets across the legal deploy zone.
  if (pts.length > 0 && out.length < maxSlots) {
    const minD = Math.min(...pts.map((p) => p.enemyDist));
    const maxD = Math.max(...pts.map((p) => p.enemyDist));
    const minL = Math.min(...pts.map((p) => p.lane));
    const maxL = Math.max(...pts.map((p) => p.lane));
    const spanD = Math.max(1e-6, maxD - minD);
    const spanL = Math.max(1e-6, maxL - minL);

    const buckets: GridPt[][] = Array.from({ length: 9 }, () => []);
    for (const pt of pts) {
      const db = Math.min(2, Math.floor(((pt.enemyDist - minD) / spanD) * 3));
      const lb = Math.min(2, Math.floor(((pt.lane - minL) / spanL) * 3));
      buckets[db * 3 + lb]!.push(pt);
    }
    // Visit centre lane first, then flanks, front to back.
    const order = [1, 4, 7, 0, 2, 3, 5, 6, 8];
    for (const bi of order) {
      if (out.length >= maxSlots) break;
      const bucket = buckets[bi]!;
      if (bucket.length === 0) continue;
      // Prefer safe spots inside the bucket, then closer to the bucket's median position.
      const cx = bucket.reduce((s, p) => s + p.x, 0) / bucket.length;
      const cy = bucket.reduce((s, p) => s + p.y, 0) / bucket.length;
      bucket.sort(
        (a, b) =>
          Number(b.threatMargin > 0.5) - Number(a.threatMargin > 0.5) ||
          Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy),
      );
      pickFromPool(bucket.slice(0, 6));
    }
  }

  // Always make sure baseline is present if nothing else was found.
  if (out.length === 0 && base) out.push(base);
  return out.slice(0, maxSlots);
}

/** Whether `unit` contests `objectiveId` in `state`. */
function unitContestsObjective(scenario: Scenario, unit: UnitState, objectiveId: string): boolean {
  if (unit.status !== 'battlefield') return false;
  return unit.models.some(
    (m, i) => m.alive && contestedObjective(scenario, unit, i)?.id === objectiveId,
  );
}

/** Positional score for an on-table deploy placement (in VP-equivalents). */
function positionalScore(
  engine: Engine,
  before: GameState,
  after: GameState,
  unit: UnitState,
  pr: DeployPriors,
): number {
  const { scenario } = engine;
  const { battlefield } = scenario;
  const profile = profileOf(scenario, unit);
  const placed = after.units[unit.id]!;
  const c = unitCentre(placed);
  const own = battlefield.territories[scenario.sides[unit.owner]];
  const boardCentre = { x: battlefield.width / 2, y: battlefield.height / 2 };

  const homeObjs = battlefield.objectives.filter((o) =>
    own.some((poly) => pointInPolygon([o.x, o.y], poly)),
  );

  // Faction terrain: forward-central so its auras (Creeping Overgrowth) reach into the central
  // fight.
  if (profile.isFactionTerrain) {
    const dCentre = Math.hypot(c.x - boardCentre.x, c.y - boardCentre.y);
    return pr.terrainBack ? dCentre : -pr.posWeight * dCentre;
  }

  let score = 0;

  // Home objective control: valuable for non-Monster units when no friend contests it yet
  // (Monsters keep forward aggression, matching I132).
  const kw = profile.keywords ?? [];
  if (profile.control > 0 && !kw.includes('MONSTER')) {
    for (const o of homeObjs) {
      if (!unitContestsObjective(scenario, placed, o.id)) continue;
      const alreadyHeld = unitsOf(before, unit.owner).some(
        (u) =>
          u.id !== unit.id &&
          u.status === 'battlefield' &&
          !profileOf(scenario, u).isFactionTerrain &&
          unitContestsObjective(scenario, u, o.id),
      );
      if (!alreadyHeld) score += pr.objBonus;
    }
  }

  // Forward readiness vs fragile hero shelter.
  const fragileHero =
    kw.includes('HERO') &&
    !kw.includes('MONSTER') &&
    (isRanged(engine, placed) || (profile.wizard ?? 0) > 0 || (profile.priest ?? 0) > 0);

  if (fragileHero) {
    // Support / caster heroes stay near already-deployed friendly infantry/hammers (for screens
    // and protection auras) and within spell/shooting reach of the centre.
    const isSlann = kw.includes('SLANN');
    const protectors = unitsOf(before, unit.owner).filter(
      (u) =>
        u.id !== unit.id &&
        u.status === 'battlefield' &&
        !profileOf(scenario, u).isFactionTerrain &&
        !hasKeyword(scenario, u, 'HERO'),
    );
    if (isSlann) {
      const selfless = protectors.filter((u) =>
        abilitiesOf(scenario, u).some((a) => a.id === SELFLESS_PROTECTORS_ID),
      );
      if (selfless.some((u) => unitDistance(scenario, placed, u) <= 3)) {
        score += 4.0;
      }
    }
    const nearestProtector = protectors.reduce<number>(
      (best, u) => Math.min(best, unitDistance(scenario, placed, u)),
      Infinity,
    );
    if (Number.isFinite(nearestProtector) && nearestProtector <= 6) {
      score += 0.5;
    }
    const anchor = homeObjs[0] ?? polygonCentroid(own);
    const dHome = Math.hypot(c.x - anchor.x, c.y - anchor.y);
    const dCentre = Math.hypot(c.x - boardCentre.x, c.y - boardCentre.y);
    score -= pr.posWeight * (0.5 * dHome + 0.5 * dCentre);
  } else {
    // Combat and line units prefer staging closer to the central objective so they contest and
    // fight early.
    if (abilitiesOf(scenario, unit).some((a) => a.id === SELFLESS_PROTECTORS_ID)) {
      const slann = unitsOf(before, unit.owner).find(
        (u) => u.id !== unit.id && u.status === 'battlefield' && hasKeyword(scenario, u, 'SLANN'),
      );
      if (slann && unitDistance(scenario, placed, slann) <= 3) score += 4.0;
    }
    const dCentre = Math.hypot(c.x - boardCentre.x, c.y - boardCentre.y);
    score -= pr.posWeight * dCentre;
  }

  // Mild preference for 1" spacing from already-deployed friendly units.
  const friendlyFps = unitsOf(before, unit.owner)
    .filter((u) => u.id !== unit.id && u.status === 'battlefield')
    .flatMap((u) => unitFootprints(scenario, u));
  if (friendlyFps.length > 0) {
    const ownFps = unitFootprints(scenario, placed);
    const clear = ownFps.every((fp) => !friendlyFps.some((o) => gapBelow(fp, o, 1)));
    if (clear) score += pr.airBonus;
  }

  return score;
}

/** Value of holding `unit` in reserve/ambush (Hidden Hunters), in VP-equivalents. */
function ambushReserveBonus(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  pr: DeployPriors,
): number {
  const { scenario } = engine;
  const player = unit.owner;
  const totalUnits = scenario.armies[player].units.length;
  const alreadyAmbush = ambushUnits(state, player).length;

  // Check whether any home objective is still unheld and no other own units remain to deploy.
  const own = scenario.battlefield.territories[scenario.sides[player]];
  const homeObjs = scenario.battlefield.objectives.filter((o) =>
    own.some((poly) => pointInPolygon([o.x, o.y], poly)),
  );
  const otherUnitsLeft = state.stack.some(
    (f) =>
      f.t === 'place' &&
      f.reason === 'deploy' &&
      f.unit !== unit.id &&
      state.units[f.unit]?.owner === player &&
      !profileOf(scenario, state.units[f.unit]!).isFactionTerrain,
  );
  const ownOnTable = unitsOf(state, player).filter(
    (u) => u.status === 'battlefield' && !profileOf(scenario, u).isFactionTerrain,
  );
  const needsBodyOnHome =
    homeObjs.length > 0 &&
    !otherUnitsLeft &&
    homeObjs.every((o) => !ownOnTable.some((u) => unitContestsObjective(scenario, u, o.id)));

  if (totalUnits < pr.ambushMinUnits || needsBodyOnHome) {
    return -10;
  }

  const enemyHasSupportHero = unitsOf(state, opponent(player)).some(
    (e) =>
      !isFactionTerrainUnit(scenario, e) &&
      hasKeyword(scenario, e, 'HERO') &&
      !hasKeyword(scenario, e, 'MONSTER'),
  );

  return (
    pr.ambushValue +
    (enemyHasSupportHero ? pr.ambushPreyBonus : 0) -
    alreadyAmbush * pr.ambushRepeatPenalty
  );
}

/**
 * Picks a deployment action (on-table placement or ambush/reserve) by scoring candidate slots
 * with `evaluate`, the turn-1 threat term, positional value and ambush value.
 */
export function plannedDeployAction(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  d: Extract<Decision, { kind: 'place' }>,
  baseline: Action,
  meter?: StepMeter | null,
): Action {
  const cap = meter ? meter.cap - meter.used : DECISION_NODES;
  if (cap <= 0) return baseline;

  const pr = deployPriors(config);
  const protectHammer = Boolean(config.features.protectHammer);
  const unit = state.units[d.unit]!;
  const player = d.player;
  const basePlacement = baseline.t === 'place' ? baseline.placement : null;
  const slotCount = Math.min(pr.slots, Math.max(1, d.canAmbush ? cap - 1 : cap));
  const slots = candidateDeploySlots(engine.scenario, state, unit, slotCount, basePlacement);

  const candidates: Action[] = slots.map((placement) => ({ t: 'place', placement }));
  if (d.canAmbush) {
    candidates.push({
      t: 'ability',
      unit: unit.id,
      abilityId: d.ambushAbilityId ?? HIDDEN_HUNTERS_ID,
    });
  }
  if (candidates.length === 0) return baseline;
  if (candidates.length === 1) return candidates[0]!;

  const salt = SALT.deploy + hashId(unit.id);
  const budget = searchBudget(Math.min(candidates.length, cap));

  const picked = pickBest(
    candidates,
    (action) => {
      let after: GameState;
      try {
        after = engine.apply(forkChance(state, salt, 0), action).state;
      } catch (e) {
        if (e instanceof IllegalActionError) return null;
        throw e;
      }
      let score = evaluate(config.weights, features(engine, after, player));
      if (action.t === 'ability' && action.abilityId === (d.ambushAbilityId ?? HIDDEN_HUNTERS_ID)) {
        score += ambushReserveBonus(engine, state, unit, pr);
      } else {
        const placed = after.units[unit.id]!;
        const threat = turnOneThreat(engine.scenario, after, placed);
        if (threat.inChargeThreat) {
          score -= pr.threatWeight * (pr.chargeThreatFloor + threat.chargeLoss);
        }
        score -= pr.rangedThreatWeight * threat.rangedLoss;
        score += positionalScore(engine, state, after, unit, pr);
        if (protectHammer && !profileOf(engine.scenario, placed).isFactionTerrain) {
          const fastMonsters = enemyListMonsterCount(engine.scenario, player);
          if (isMainHammer(engine.scenario, after, placed)) {
            const c = unitCentre(placed);
            const exp = hammerExposureAt(engine.scenario, after, placed, c);
            if (exp.exposed) {
              score -=
                pr.threatWeight *
                (pr.chargeThreatFloor * 0.8 + (exp.totalDamage / exp.woundsLeft) * 10);
            } else if (fastMonsters >= 2 && !exp.screened) {
              // Enemy has multiple fast Monsters (possibly still to deploy): hold the unscreened
              // hammer back from the front deploy edge so it isn't caught alone in turn 1.
              const enemyPolys =
                engine.scenario.battlefield.territories[engine.scenario.sides[opponent(player)]];
              const ptFp: Footprint = { kind: 'circle', cx: c.x, cy: c.y, r: 0 };
              const enemyDist = enemyPolys.reduce(
                (m, poly) => Math.min(m, footprintDistanceToPolygon(ptFp, poly)),
                Infinity,
              );
              const frontBuffer = engine.scenario.battlefield.deployGapFromEnemyTerritory + 5;
              if (enemyDist < frontBuffer) {
                score -= (frontBuffer - enemyDist) * 1.2;
              }
            }
          } else if (
            fastMonsters >= 2 &&
            !hasKeyword(engine.scenario, placed, 'HERO') &&
            !hasKeyword(engine.scenario, placed, 'MONSTER')
          ) {
            // Reward placing non-Hero infantry ahead of an already-deployed main hammer to screen it.
            const hammer = unitsOf(state, player).find(
              (u) =>
                u.id !== unit.id &&
                u.status === 'battlefield' &&
                isMainHammer(engine.scenario, state, u),
            );
            if (hammer) {
              const hc = unitCentre(hammer);
              const bc = {
                x: engine.scenario.battlefield.width / 2,
                y: engine.scenario.battlefield.height / 2,
              };
              const tx = bc.x - hc.x;
              const ty = bc.y - hc.y;
              const tLen = Math.hypot(tx, ty) || 1;
              const ux = tx / tLen;
              const uy = ty / tLen;
              const pc = unitCentre(placed);
              const along = (pc.x - hc.x) * ux + (pc.y - hc.y) * uy;
              const perp = Math.abs(-(pc.x - hc.x) * uy + (pc.y - hc.y) * ux);
              if (along >= 1.5 && along <= 8 && perp <= 6) score += 2.0;
            }
          }
        }
        const keep = !(pr.terrainBack && profileOf(engine.scenario, placed).isFactionTerrain);
        if (keep && basePlacement && action.t === 'place' && action.placement === basePlacement) {
          score += pr.keepBonus;
        }
      }
      return score;
    },
    budget,
  );

  if (meter) meter.used += budget.used;
  return picked.best ?? baseline;
}

/**
 * Plays one full battle round (both turns: turn 0 and turn 1 of `fork.round`) from a priority
 * choice on forked dice using the baseline `chooseAction` policy, stopping as soon as the round
 * advances or the game ends.
 */
function simulateRound(
  engine: Engine,
  fork: GameState,
  action: Action,
  player: PlayerId,
): GameState {
  const startRound = fork.round;
  let s = engine.apply(fork, action).state;
  for (let i = 0; i < RESOLVE_MAX_ACTIONS; i++) {
    if (s.round > startRound || s.status === 'ended') return s;
    const d = engine.decision(s);
    if (!d) return s;
    // The opponent's decisions by the learned model of the owner when there is one (M5m).
    const act = d.player === player ? chooseAction(engine, s) : opponentPolicy()(engine, s);
    s = engine.apply(s, act).state;
  }
  return s;
}

/**
 * Evaluates a state right after `simulateRound`:
 * - If the game ended, `objectiveVpToCome` is 0 and winning/losing adds `END_GAME_WIN_BONUS`.
 * - At a round boundary (`s.round > startRound`), `turnIndex` is normalized to 0 on a shallow
 *   copy so both players are credited with equal remaining turns in `evaluate.ts`.
 */
function scorePostRound(
  config: NpcConfig,
  engine: Engine,
  after: GameState,
  player: PlayerId,
): number {
  if (after.status === 'ended') {
    const normalized: GameState = {
      ...after,
      round: engine.scenario.rounds + 1,
      turnIndex: 0,
    };
    const winBonus =
      after.winner === player
        ? END_GAME_WIN_BONUS
        : after.winner === opponent(player)
          ? -END_GAME_WIN_BONUS
          : 0;
    return evaluate(config.weights, features(engine, normalized, player)) + winBonus;
  }
  const normalized: GameState = { ...after, turnIndex: 0 };
  return evaluate(config.weights, features(engine, normalized, player));
}

/**
 * Decides whether to take the first or second turn (`d.kind === 'priority'`) by simulating one
 * full battle round each way on shared forked dice (`forkChance`, never `state.rng`) and picking
 * the higher-scoring choice. Counts every candidate step against `meter`.
 */
export function plannedPriorityAction(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  d: Extract<Decision, { kind: 'priority' }>,
  baseline: Action,
  meter?: StepMeter | null,
): Action {
  const pr = deployPriors(config);
  const cap = meter ? meter.cap - meter.used : DECISION_NODES;
  const budget = searchBudget(Math.min(pr.nodes, cap));
  // Need at least 2 search steps to compare both 'first' and 'second'.
  if (budget.nodes < 2) return baseline;

  const choices: Action[] = [
    { t: 'choose', value: 'first' },
    { t: 'choose', value: 'second' },
  ];
  const samples = pr.prioritySamples;
  const player = d.player;

  const picked = pickBest(
    choices,
    (action) => {
      let total = 0;
      for (let k = 0; k < samples; k++) {
        try {
          const after = simulateRound(engine, forkChance(state, SALT.priority, k), action, player);
          total += scorePostRound(config, engine, after, player);
        } catch (e) {
          if (e instanceof IllegalActionError) return null;
          throw e;
        }
      }
      // In rounds before the last, going second keeps the next-round double-turn threat when
      // going first would not itself be a double turn (round 1, or already went first last round).
      const isDoubleTurn = state.round > 1 && state.firstPlayer !== player;
      const bias =
        action.t === 'choose' &&
        action.value === 'second' &&
        state.round < engine.scenario.rounds &&
        !isDoubleTurn
          ? pr.prioritySecondBias
          : 0;
      return total / samples + bias;
    },
    budget,
  );

  if (meter) meter.used += budget.used;
  return picked.best ?? baseline;
}
