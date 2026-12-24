/**
 * Placement builders for the NPC and the UI. Each takes a state whose pending decision is
 * a `place` decision for the unit, tries a few candidate placements (whole-unit shifts and
 * `formPlacement` formations, shorter ones after longer ones) and returns the first one
 * `engine.checkPlacement` accepts, or null.
 */
import {
  aliveIndices,
  blockingFootprints,
  currentPlacement,
  defaultFrontage,
  facingTowards,
  formPlacement,
  isFactionTerrainUnit,
  modelFootprint,
  opponent,
  profileOf,
  shiftPlacement,
  unitCentre,
  unitDistance,
  unitFootprints,
  unitsOf,
  type Engine,
  type GameState,
  type Placement,
  type UnitId,
  type UnitState,
} from '../engine/index.js';
import {
  checkCoherencyFootprints,
  footprintGap,
  footprintOuterRadius,
  footprintsOverlap,
  type Footprint,
} from '../geom/index.js';
import { mustMoveAlongBlade, passedAcross, SCYTHING_REACH, sweepKind } from '../engine/sweep.js';
import { coherencyRangeOf } from '../engine/abilities/effects.js';
import { chargeRestriction } from '../engine/relocate.js';
import { chargeRoom } from './chargeRoom.js';
import { FLOW_MIN_MODELS, flowPlacement } from './flow.js';
import type { BehaviourOpts } from './heuristics.js';

interface PlaceInfo {
  unit: UnitId;
  allowance: number;
}

function placeInfo(engine: Engine, state: GameState, unitId: UnitId): PlaceInfo | null {
  const d = engine.decision(state);
  if (!d || d.kind !== 'place' || d.unit !== unitId) return null;
  return { unit: d.unit, allowance: d.allowance };
}

function legal(engine: Engine, state: GameState, p: Placement): boolean {
  return engine.checkPlacement(state, p).length === 0;
}

/**
 * Moves the unit up to `distance` inches towards `target` (never more than the allowance).
 * Tries the straight line, then up to 50 degrees either side, then shorter moves. With
 * `flowMoves`, a unit of several models that this leaves short flows round what is in the way.
 */
export function moveTowards(
  engine: Engine,
  state: GameState,
  unitId: UnitId,
  target: { x: number; y: number },
  distance = Infinity,
  opts?: BehaviourOpts,
): Placement | null {
  const rigid = rigidMove(engine, state, unitId, target, distance);
  if (!opts?.flowMoves) return rigid;
  const info = placeInfo(engine, state, unitId);
  const unit = state.units[unitId];
  if (!info || !unit || aliveIndices(unit).length < FLOW_MIN_MODELS) return rigid;
  return flowMove(engine, state, unit, target, Math.min(info.allowance, distance), info, rigid);
}

/** Share of the wanted move a rigid placement must make for the flow not to be tried. */
const FLOW_BELOW = 0.85;

/** The better of `rigid` and the unit flowing towards `target`, by how much nearer it gets. */
function flowMove(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  target: { x: number; y: number },
  distance: number,
  info: PlaceInfo,
  rigid: Placement | null,
): Placement | null {
  const c = unitCentre(unit);
  const len = Math.hypot(target.x - c.x, target.y - c.y);
  const want = Math.min(distance, len);
  if (want < 0.25 || len === 0) return rigid;
  const gain = (p: Placement): number => {
    const x = p.models.reduce((s, m) => s + m.x, 0) / p.models.length;
    const y = p.models.reduce((s, m) => s + m.y, 0) / p.models.length;
    return len - Math.hypot(target.x - x, target.y - y);
  };
  let best = rigid;
  let bestGain = rigid ? gain(rigid) : 0.25;
  if (bestGain >= want * FLOW_BELOW) return best;
  const a0 = Math.atan2(target.y - c.y, target.x - c.x);
  for (const frac of [1, 0.75, 0.5]) {
    const step = want * frac;
    if (step <= bestGain) break;
    for (const deg of [0, 25, -25]) {
      const a = a0 + (deg * Math.PI) / 180;
      const p = flowPlacement(engine, state, unit, {
        dx: Math.cos(a) * step,
        dy: Math.sin(a) * step,
        allowance: info.allowance,
        towards: target,
      });
      if (!p || gain(p) <= bestGain) continue;
      best = p;
      bestGain = gain(p);
      if (bestGain >= want * FLOW_BELOW) return best;
    }
  }
  return best;
}

/** `moveTowards` with the unit kept in one block. */
function rigidMove(
  engine: Engine,
  state: GameState,
  unitId: UnitId,
  target: { x: number; y: number },
  distance: number,
): Placement | null {
  const info = placeInfo(engine, state, unitId);
  if (!info) return null;
  const unit = state.units[unitId]!;
  const c = unitCentre(unit);
  const dx = target.x - c.x;
  const dy = target.y - c.y;
  const len = Math.hypot(dx, dy);
  const want = Math.min(info.allowance, distance, len);
  if (want < 0.25 || len === 0) return null;
  const base = currentPlacement(unit);
  for (const frac of [1, 0.75, 0.5, 0.25]) {
    const step = want * frac;
    if (step < 0.25) break;
    for (const deg of [0, 25, -25, 50, -50]) {
      const a = (deg * Math.PI) / 180;
      const ux = (dx / len) * Math.cos(a) - (dy / len) * Math.sin(a);
      const uy = (dx / len) * Math.sin(a) + (dy / len) * Math.cos(a);
      const shifted = shiftPlacement(base, ux * step, uy * step);
      if (legal(engine, state, shifted)) return shifted;
      if (deg === 0) {
        const centre = { x: c.x + ux * step, y: c.y + uy * step };
        const formed = formPlacement(engine.scenario, unit, centre, facingTowards(centre, target));
        if (legal(engine, state, formed)) return formed;
      }
    }
  }
  return null;
}

/**
 * A move for a manifestation with a movement ability (Scything Blade, End Given Form, Pulled
 * to the Grave): the legal straight move that crosses the most enemy units (up to what the
 * ability can hit), the longest among equals; null when none crosses any. The Pendulum only
 * moves along its blade, so it only tries that axis.
 */
export function sweepPlacement(engine: Engine, state: GameState, unitId: UnitId): Placement | null {
  const info = placeInfo(engine, state, unitId);
  const unit = state.units[unitId];
  if (!info || !unit) return null;
  const kind = sweepKind(engine.scenario, unit);
  if (!kind) return null;
  const cap = kind === 'pulled' ? 1 : 3;
  const c = unitCentre(unit);
  const dirs: { x: number; y: number }[] = [];
  if (mustMoveAlongBlade(engine.scenario, unit)) {
    const t = ((unit.models[0]?.rot ?? 0) * Math.PI) / 180;
    dirs.push({ x: Math.cos(t), y: Math.sin(t) }, { x: -Math.cos(t), y: -Math.sin(t) });
  } else {
    for (const e of unitsOf(state, opponent(unit.owner))) {
      const ec = unitCentre(e);
      const len = Math.hypot(ec.x - c.x, ec.y - c.y);
      if (len > 0.1 && len <= info.allowance + 6) {
        dirs.push({ x: (ec.x - c.x) / len, y: (ec.y - c.y) / len });
      }
    }
  }
  const base = currentPlacement(unit);
  let best: { p: Placement; hits: number } | null = null;
  for (const d of dirs) {
    for (let step = info.allowance; step >= 1; step -= 0.5) {
      const p = shiftPlacement(base, d.x * step, d.y * step);
      const hits = Math.min(
        cap,
        passedAcross(engine.scenario, state, unit, p, kind === 'scything' ? SCYTHING_REACH : 0)
          .length,
      );
      if (hits === 0 || (best && hits <= best.hits)) continue;
      if (legal(engine, state, p)) best = { p, hits };
    }
  }
  return best?.p ?? null;
}

/** Closest pairs (own model, enemy model) by edge-to-edge gap, nearest first. */
export function closestPairs(
  engine: Engine,
  state: GameState,
  unitId: UnitId,
  opts?: { ignoreTerrain?: boolean; onlyUnits?: readonly UnitId[] },
): {
  from: { x: number; y: number };
  to: { x: number; y: number };
  gap: number;
  enemyId: UnitId;
}[] {
  const unit = state.units[unitId]!;
  const enemies = unitsOf(state, opponent(unit.owner))
    .filter((e) => {
      if (opts?.ignoreTerrain && isFactionTerrainUnit(engine.scenario, e)) return false;
      if (opts?.onlyUnits && !opts.onlyUnits.includes(e.id)) return false;
      return true;
    })
    .flatMap((e) => unitFootprints(engine.scenario, e).map((fp) => ({ enemyId: e.id, fp })));
  const pairs: {
    from: { x: number; y: number };
    to: { x: number; y: number };
    gap: number;
    enemyId: UnitId;
  }[] = [];
  for (const i of aliveIndices(unit)) {
    const fp = modelFootprint(engine.scenario, unit, i);
    for (const e of enemies) {
      pairs.push({
        from: { x: fp.cx, y: fp.cy },
        to: { x: e.fp.cx, y: e.fp.cy },
        gap: footprintGap(fp, e.fp),
        enemyId: e.enemyId,
      });
    }
  }
  return pairs.sort((a, b) => a.gap - b.gap);
}

/**
 * Reassigns living models to the formation slots of `raw` to minimize maximum travel distance
 * (only swapping models that share the exact same base shape), so front models take front slots
 * and models do not cross each other or obstacles when re-forming.
 */
function assignModelsToSlots(engine: Engine, unit: UnitState, raw: Placement): Placement {
  const models = raw.models;
  if (models.length <= 1) return raw;
  const profile = profileOf(engine.scenario, unit);
  const baseKey = (i: number): string => JSON.stringify(profile.models[i]!.base);
  const slotCoords = models.map((m) => ({ x: m.x, y: m.y, rot: m.rot }));
  const assigned = models.map((m, idx) => ({ i: m.i, slot: idx, key: baseKey(m.i) }));
  const dOf = (mIdx: number, slotIdx: number): number => {
    const from = unit.models[mIdx]!;
    const s = slotCoords[slotIdx]!;
    return Math.hypot(s.x - from.x, s.y - from.y);
  };
  // Greedy nearest-slot within each base-shape group, then 2-opt swaps that reduce max travel.
  const groups = new Map<string, number[]>();
  assigned.forEach((a, idx) => {
    const g = groups.get(a.key) ?? [];
    g.push(idx);
    groups.set(a.key, g);
  });
  for (const idxs of groups.values()) {
    if (idxs.length <= 1) continue;
    const freeSlots = new Set(idxs.map((k) => assigned[k]!.slot));
    // Assign models furthest from the target centroid first so outer models claim the nearest edge.
    const ordered = [...idxs].sort((a, b) => {
      const ma = unit.models[assigned[a]!.i]!;
      const mb = unit.models[assigned[b]!.i]!;
      const sa = slotCoords[assigned[a]!.slot]!;
      const sb = slotCoords[assigned[b]!.slot]!;
      return Math.hypot(sb.x - mb.x, sb.y - mb.y) - Math.hypot(sa.x - ma.x, sa.y - ma.y);
    });
    for (const k of ordered) {
      let bestSlot = -1;
      let bestD = Infinity;
      for (const s of freeSlots) {
        const d = dOf(assigned[k]!.i, s);
        if (d < bestD) {
          bestD = d;
          bestSlot = s;
        }
      }
      if (bestSlot >= 0) {
        assigned[k]!.slot = bestSlot;
        freeSlots.delete(bestSlot);
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      let improved = false;
      for (let a = 0; a < idxs.length; a++) {
        for (let b = a + 1; b < idxs.length; b++) {
          const ka = assigned[idxs[a]!]!;
          const kb = assigned[idxs[b]!]!;
          const curMax = Math.max(dOf(ka.i, ka.slot), dOf(kb.i, kb.slot));
          const swapMax = Math.max(dOf(ka.i, kb.slot), dOf(kb.i, ka.slot));
          const curSum = dOf(ka.i, ka.slot) + dOf(kb.i, kb.slot);
          const swapSum = dOf(ka.i, kb.slot) + dOf(kb.i, ka.slot);
          if (
            swapMax < curMax - 1e-4 ||
            (Math.abs(swapMax - curMax) <= 1e-4 && swapSum < curSum - 1e-4)
          ) {
            const tmp = ka.slot;
            ka.slot = kb.slot;
            kb.slot = tmp;
            improved = true;
          }
        }
      }
      if (!improved) break;
    }
  }
  return {
    unit: raw.unit,
    models: assigned.map((a) => {
      const s = slotCoords[a.slot]!;
      return { i: a.i, x: s.x, y: s.y, rot: s.rot };
    }),
  };
}

/** Max straight-line distance any model moves in `p` (fast pre-filter before full legality). */
function maxFlatMove(unit: UnitState, p: Placement): number {
  let best = 0;
  for (const m of p.models) {
    const from = unit.models[m.i]!;
    const d = Math.hypot(m.x - from.x, m.y - from.y);
    if (d > best) best = d;
  }
  return best;
}

/** A charge refused for this many models or fewer is worth mending. */
const NEAR_MISS_MODELS = 3;

/** Coherent frontages to try when re-forming a unit of `n` models for a charge. */
function chargeFrontages(n: number): number[] {
  if (n <= 1) return [1];
  const raw =
    n <= 6
      ? [defaultFrontage(n), Math.min(n, 2), 1, n]
      : [defaultFrontage(n), 2, 3, Math.ceil(n / 2)];
  return [...new Set(raw.filter((f) => f >= 1 && f <= n))];
}

/**
 * Re-forming & obstacle-routing charge placement (G2, behind `smartCharge`):
 * 1. Tries rigid shifts across multiple reachable enemy units and wider detour angles (±55°).
 * 2. Re-forms the unit across coherent frontages and orientations around angled perimeter contact
 *    points of each reachable enemy (routing around blocking models and tall terrain), matching
 *    models to nearest slots so models don't cross paths or exceed allowance.
 * 3. Nudges 1–3 obstructed models on the closest near-miss placement if needed.
 */
function smartChargePlacement(
  engine: Engine,
  state: GameState,
  unitId: UnitId,
  allowance: number,
  chargeOnly?: readonly UnitId[],
): Placement | null {
  const unit = state.units[unitId]!;
  const base = currentPlacement(unit);
  const MAX_CHECKS = 140;
  let checks = 0;
  let nearMiss: { placement: Placement; badModels: number[] } | null = null;

  const others = Object.values(state.units)
    .filter((u) => u.id !== unitId && u.status === 'battlefield' && u.aboard?.on !== unitId)
    .flatMap((u) => blockingFootprints(engine.scenario, u));
  const landsOnOthers = (p: Placement): boolean => {
    let on = 0;
    for (const m of p.models) {
      const fp = modelFootprint(engine.scenario, unit, m.i, m);
      const r = footprintOuterRadius(fp);
      const hit = others.some(
        (o) =>
          Math.hypot(o.cx - fp.cx, o.cy - fp.cy) < r + footprintOuterRadius(o) &&
          footprintsOverlap(fp, o),
      );
      if (hit && ++on > NEAR_MISS_MODELS) return true;
    }
    return false;
  };
  const tryCheck = (p: Placement): Placement | null => {
    if (checks >= MAX_CHECKS) return null;
    if (maxFlatMove(unit, p) > allowance + 1e-6) return null;
    checks++;
    // More models on top of others than a near miss can have: no need for the full check, which
    // looks for a way round for every model.
    if (p.models.length > NEAR_MISS_MODELS && landsOnOthers(p)) return null;
    const v = engine.checkPlacement(state, p);
    if (v.length === 0) return p;
    // Record compact near-misses (only overlap/blocked/too_far on <= 3 models, already in charge range).
    const fixable =
      v.every((x) => x.code === 'OVERLAP' || x.code === 'BLOCKED' || x.code === 'TOO_FAR') &&
      !v.some((x) => !x.models || x.models.length === 0);
    if (fixable) {
      const bad = [...new Set(v.flatMap((x) => x.models ?? []))];
      if (
        bad.length > 0 &&
        bad.length <= NEAR_MISS_MODELS &&
        (!nearMiss || bad.length < nearMiss.badModels.length)
      ) {
        nearMiss = { placement: p, badModels: bad };
      }
    }
    return null;
  };

  // 1. Diversified rigid shifts: up to 2 closest pairs per reachable enemy unit, wider angles.
  const allPairs = closestPairs(engine, state, unitId, {
    ignoreTerrain: true,
    onlyUnits: chargeOnly,
  }).filter((p) => p.gap <= allowance + 0.5);
  const perEnemy = new Map<UnitId, number>();
  const pairs: typeof allPairs = [];
  for (const p of allPairs) {
    const n = perEnemy.get(p.enemyId) ?? 0;
    if (n >= 2) continue;
    perEnemy.set(p.enemyId, n + 1);
    pairs.push(p);
    if (pairs.length >= 6) break;
  }
  for (const p of pairs) {
    if (checks >= 28) break;
    const dx = p.to.x - p.from.x;
    const dy = p.to.y - p.from.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    for (const end of [0.1, 0.35]) {
      const baseStep = p.gap - end;
      if (baseStep < 0 || baseStep > allowance) continue;
      for (const deg of [0, 15, -15, 30, -30, 50, -50]) {
        if (checks >= 28) break;
        const a = (deg * Math.PI) / 180;
        const ux = (dx / len) * Math.cos(a) - (dy / len) * Math.sin(a);
        const uy = (dx / len) * Math.sin(a) + (dy / len) * Math.cos(a);
        const ok = tryCheck(shiftPlacement(base, ux * baseStep, uy * baseStep));
        if (ok) return ok;
      }
    }
  }

  // 2. Re-form the block around angled perimeter contact points of reachable enemy units.
  //    Try primary facings across ALL angles first so flank/rear routes aren't starved of budget.
  const ownCentre = unitCentre(unit);
  const alive = aliveIndices(unit);
  const frontages = chargeFrontages(alive.length);
  const reachableEnemies = unitsOf(state, opponent(unit.owner))
    .filter((e) => {
      if (isFactionTerrainUnit(engine.scenario, e)) return false;
      if (chargeOnly && !chargeOnly.includes(e.id)) return false;
      return unitDistance(engine.scenario, unit, e) <= allowance + 0.5;
    })
    .sort((a, b) => unitDistance(engine.scenario, unit, a) - unitDistance(engine.scenario, unit, b))
    .slice(0, 4);

  const angleOffsets = [0, 25, -25, 50, -50, 75, -75, 105, -105, 135, -135, 180];
  // Each pass chooses how the formation trails behind the contact point:
  // 'back' trails back towards ownCentre (minimizes travel distance for rear models);
  // 'radial' trails directly outward from the enemy.
  const modes: { mode: 'back' | 'radial'; fOff: number }[] = [
    { mode: 'back', fOff: 0 },
    { mode: 'radial', fOff: 0 },
    { mode: 'back', fOff: 90 },
    { mode: 'radial', fOff: 45 },
    { mode: 'radial', fOff: -45 },
  ];

  for (const enemy of reachableEnemies) {
    if (checks >= MAX_CHECKS) break;
    const ec = unitCentre(enemy);
    const eFps = unitFootprints(engine.scenario, enemy);
    const baseAngle = Math.atan2(ownCentre.y - ec.y, ownCentre.x - ec.x);

    for (const { mode, fOff } of modes) {
      if (checks >= MAX_CHECKS) break;
      for (const offDeg of angleOffsets) {
        if (checks >= MAX_CHECKS) break;
        const theta = baseAngle + (offDeg * Math.PI) / 180;
        const dirX = Math.cos(theta);
        const dirY = Math.sin(theta);

        // Contact point on the outer edge of `enemy` in direction `(dirX, dirY)`.
        let bestProj = -Infinity;
        let edgeX = ec.x;
        let edgeY = ec.y;
        for (const fp of eFps) {
          const r = footprintOuterRadius(fp);
          const proj = (fp.cx - ec.x) * dirX + (fp.cy - ec.y) * dirY + r;
          if (proj > bestProj) {
            bestProj = proj;
            edgeX = fp.cx + dirX * (r + 0.25);
            edgeY = fp.cy + dirY * (r + 0.25);
          }
        }

        // Direction along which the rest of the formation trails behind the contact point.
        let trailX = dirX;
        let trailY = dirY;
        if (mode === 'back') {
          const bx = ownCentre.x - edgeX;
          const by = ownCentre.y - edgeY;
          const bLen = Math.hypot(bx, by);
          if (bLen > 0.1) {
            trailX = bx / bLen;
            trailY = by / bLen;
          }
        }
        const baseFacing =
          mode === 'back'
            ? facingTowards(ownCentre, { x: edgeX, y: edgeY })
            : facingTowards({ x: edgeX, y: edgeY }, ec);

        for (const frontage of frontages) {
          if (checks >= MAX_CHECKS) break;
          const facing = (baseFacing + fOff + 360) % 360;
          const zeroed = formPlacement(engine.scenario, unit, { x: 0, y: 0 }, facing, frontage);
          // Find how far the formation extends opposite `trail` so its front edge lands at `edge`.
          let frontExtent = 0;
          for (const m of zeroed.models) {
            const fp = modelFootprint(engine.scenario, unit, m.i, m);
            const r = footprintOuterRadius(fp);
            const ext = -m.x * trailX - m.y * trailY + r;
            if (ext > frontExtent) frontExtent = ext;
          }
          const cx = edgeX + trailX * frontExtent;
          const cy = edgeY + trailY * frontExtent;
          const formed = shiftPlacement(zeroed, cx, cy);
          const matched = assignModelsToSlots(engine, unit, formed);
          const ok = tryCheck(matched);
          if (ok) return ok;
        }
      }
    }
  }

  // 3. Try nudging the 1–3 violating models on the closest near-miss around their obstacle.
  if (nearMiss) {
    const nm = nearMiss as { placement: Placement; badModels: number[] };
    const working = nm.placement.models.map((m) => ({ ...m }));
    for (const badIdx of nm.badModels) {
      const slot = working.find((m) => m.i === badIdx);
      if (!slot) continue;
      const from = unit.models[badIdx]!;
      const vx = slot.x - from.x;
      const vy = slot.y - from.y;
      const vLen = Math.hypot(vx, vy) || 1;
      const ux = vx / vLen;
      const uy = vy / vLen;
      const px = -uy;
      const py = ux;
      const origX = slot.x;
      const origY = slot.y;
      const nudges: [number, number][] = [
        [-ux * 0.75, -uy * 0.75],
        [-ux * 1.5, -uy * 1.5],
        [px * 0.9, py * 0.9],
        [-px * 0.9, -py * 0.9],
        [px * 1.6 - ux * 0.6, py * 1.6 - uy * 0.6],
        [-px * 1.6 - ux * 0.6, -py * 1.6 - uy * 0.6],
      ];
      let resolved = false;
      for (const [nx, ny] of nudges) {
        slot.x = origX + nx;
        slot.y = origY + ny;
        const cand: Placement = { unit: unit.id, models: working.map((m) => ({ ...m })) };
        const v = engine.checkPlacement(state, cand);
        if (v.length === 0) return cand;
        if (!v.some((x) => x.models?.includes(badIdx))) {
          resolved = true;
          break;
        }
      }
      if (!resolved) {
        slot.x = origX;
        slot.y = origY;
      }
    }
    const finalCand: Placement = { unit: unit.id, models: working };
    if (legal(engine, state, finalCand)) return finalCand;
  }

  return null;
}

/** A model already this close to an enemy model stays where it is. */
const CLOSE_ENOUGH = 0.5;
/** A model only moves again if that brings it at least this much closer. */
const WORTH_MOVING = 0.25;
/** Full legality checks spent on one model before it stays where it is. */
const CLOSE_UP_CHECKS = 4;

/**
 * Brings each model of a legal charge or pile-in as close to the enemy as its own move allows,
 * front models first: into contact, else against its own unit's models already there. Each model
 * spends what the move of the whole block left it, going round what is in the way. Every step
 * is checked by the engine, so the result is as legal as `start`.
 */
function closeUp(
  engine: Engine,
  state: GameState,
  unitId: UnitId,
  start: Placement,
  allowance: number,
  only?: readonly UnitId[],
): Placement {
  const { scenario } = engine;
  const unit = state.units[unitId]!;
  const reach = allowance + 3;
  const coherency = coherencyRangeOf(scenario, unit);
  const own = start.models.map((m) => modelFootprint(scenario, unit, m.i, m));
  const near = (fp: Footprint, d: number): boolean =>
    own.some((o) => Math.hypot(o.cx - fp.cx, o.cy - fp.cy) <= d + 2 * footprintOuterRadius(fp));
  const enemies = unitsOf(state, opponent(unit.owner))
    .filter((e) => !isFactionTerrainUnit(scenario, e) && (!only || only.includes(e.id)))
    .flatMap((e) => unitFootprints(scenario, e))
    .filter((fp) => near(fp, reach + 3));
  if (enemies.length === 0) return start;
  const others = Object.values(state.units)
    .filter((u) => u.id !== unitId && u.status === 'battlefield')
    .flatMap((u) => blockingFootprints(scenario, u))
    .filter((fp) => near(fp, reach + 3));

  let current = start;
  const gapOf = (fp: Footprint): number => {
    let best = Infinity;
    for (const e of enemies) best = Math.min(best, footprintGap(fp, e));
    return best;
  };
  const gaps = own.map(gapOf);
  const order = own.map((_, k) => k).sort((a, b) => gaps[a]! - gaps[b]! || a - b);
  // Again while models move: one that has moved may leave room, or a neighbour, for the next.
  let moved = true;
  for (let pass = 0; moved && pass < 3; pass++) {
    moved = false;
    for (const k of order) {
      const gap = gaps[k]!;
      if (gap <= CLOSE_ENOUGH) continue;
      const { i, rot } = current.models[k]!;
      const from = unit.models[i]!;
      const at = (x: number, y: number): Footprint =>
        modelFootprint(scenario, unit, i, { x, y, rot });
      const spots: { fp: Footprint; gap: number; travel: number }[] = [];
      const offer = (fp: Footprint): void => {
        const travel = Math.hypot(fp.cx - from.x, fp.cy - from.y);
        if (travel > allowance) return;
        const g = gapOf(fp);
        if (g <= gap - WORTH_MOVING) spots.push({ fp, gap: g, travel });
      };
      /** Spots against `target`, all the way round it. */
      const around = (target: Footprint, clear: number): void => {
        const toward = Math.atan2(from.y - target.cy, from.x - target.cx);
        const r = footprintOuterRadius(target) + footprintOuterRadius(own[k]!);
        if (Math.hypot(from.x - target.cx, from.y - target.cy) - r > allowance) return;
        for (let step = 0; step < 24; step++) {
          const a = toward + (step * Math.PI) / 12;
          const ux = Math.cos(a);
          const uy = Math.sin(a);
          let d = r;
          for (let pass = 0; pass < 3; pass++) {
            const over = footprintGap(at(target.cx + ux * d, target.cy + uy * d), target) - clear;
            if (Math.abs(over) < 0.01) break;
            d -= over;
          }
          offer(at(target.cx + ux * d, target.cy + uy * d));
        }
      };
      const distance = (fp: Footprint): number => Math.hypot(fp.cx - from.x, fp.cy - from.y);
      for (const e of [...enemies].sort((a, b) => distance(a) - distance(b)).slice(0, 5)) {
        around(e, 0.05);
        // Part of the way, when the enemy is out of reach.
        const d = distance(e);
        if (d > allowance && allowance > 0) {
          const f = (allowance - 0.01) / d;
          offer(at(from.x + (e.cx - from.x) * f, from.y + (e.cy - from.y) * f));
        }
      }
      for (let j = 0; j < own.length; j++) if (j !== k && gaps[j]! < gap) around(own[j]!, 0.05);
      spots.sort((a, b) => a.gap - b.gap || a.travel - b.travel);
      let checks = 0;
      for (const spot of spots) {
        if (own.some((o, j) => j !== k && footprintsOverlap(spot.fp, o))) continue;
        if (others.some((o) => footprintsOverlap(spot.fp, o))) continue;
        const fps = own.map((o, j) => (j === k ? spot.fp : o));
        if (!checkCoherencyFootprints(fps, coherency).coherent) continue;
        if (++checks > CLOSE_UP_CHECKS) break;
        const models = current.models.map((m, j) =>
          j === k ? { ...m, x: spot.fp.cx, y: spot.fp.cy } : m,
        );
        const next: Placement = { unit: current.unit, models };
        if (!legal(engine, state, next)) continue;
        current = next;
        own[k] = spot.fp;
        gaps[k] = spot.gap;
        moved = true;
        break;
      }
    }
  }
  return current;
}

/** A charge led by the model nearest an enemy, the others flowing in behind it (`flowMoves`). */
function flowCharge(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  allowance: number,
  chargeOnly?: readonly UnitId[],
): Placement | null {
  const tried = new Map<UnitId, number>();
  for (const p of closestPairs(engine, state, unit.id, {
    ignoreTerrain: true,
    onlyUnits: chargeOnly,
  })) {
    if (p.gap > allowance) break;
    const n = tried.get(p.enemyId) ?? 0;
    if (n >= 3) continue;
    tried.set(p.enemyId, n + 1);
    const len = Math.hypot(p.to.x - p.from.x, p.to.y - p.from.y);
    const step = Math.max(0, p.gap - 0.2);
    if (len === 0) continue;
    const placement = flowPlacement(engine, state, unit, {
      dx: ((p.to.x - p.from.x) / len) * step,
      dy: ((p.to.y - p.from.y) / len) * step,
      allowance,
      charge: true,
      towards: p.to,
    });
    if (placement) return placement;
  }
  return null;
}

/**
 * A charge placement: the whole unit slides towards one of the nearest enemy models until
 * that pair is within 1/2", trying the nearest few enemy models in turn. When `smartCharge` is
 * enabled, also re-forms the block and routes around blocking models and terrain. Each model
 * then closes up with what is left of the charge roll (`closeUp`).
 */
export function chargePlacement(
  engine: Engine,
  state: GameState,
  unitId: UnitId,
  opts?: BehaviourOpts,
  /** End the charge only against these units (a sacrificial pin, M5z). */
  only?: readonly UnitId[],
): Placement | null {
  const info = placeInfo(engine, state, unitId);
  if (!info) return null;
  const unit = state.units[unitId]!;
  const restricted = chargeRestriction(engine.scenario, state, unit, info.allowance) ?? undefined;
  const chargeOnly = only
    ? only.filter((id) => !restricted || restricted.includes(id))
    : restricted;
  const whole = wholeCharge(engine, state, unit, info.allowance, chargeOnly, only, opts);
  return whole && closeUp(engine, state, unitId, whole, info.allowance, chargeOnly);
}

/** A legal charge move of the whole unit, before its models close up; null when none is found. */
function wholeCharge(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  allowance: number,
  chargeOnly: readonly UnitId[] | undefined,
  only: readonly UnitId[] | undefined,
  opts: BehaviourOpts | undefined,
): Placement | null {
  if (!opts?.smartCharge) {
    return slideIntoCharge(engine, state, unit.id, allowance, chargeOnly, only, opts);
  }
  return (
    smartChargePlacement(engine, state, unit.id, allowance, chargeOnly) ??
    (opts.flowMoves ? flowCharge(engine, state, unit, allowance, chargeOnly) : null) ??
    chargeRoom(engine, state, unit, allowance, chargeOnly)
  );
}

/**
 * Whether `unitId` finds room to end a charge on a roll of `roll`, from where the battlefield
 * stands now: an enemy in reach may be walled off by other units.
 */
export function hasChargeRoom(
  engine: Engine,
  state: GameState,
  unitId: UnitId,
  roll: number,
  opts?: BehaviourOpts,
): boolean {
  const unit = state.units[unitId];
  if (!unit) return false;
  const chargeOnly = chargeRestriction(engine.scenario, state, unit, roll) ?? undefined;
  const dice = [Math.floor(roll / 2), Math.ceil(roll / 2)];
  const rolled: GameState = {
    ...state,
    stack: [...state.stack, { t: 'place', unit: unitId, reason: 'charge', allowance: roll, dice }],
  };
  return wholeCharge(engine, rolled, unit, roll, chargeOnly, undefined, opts) !== null;
}

/** The whole unit slid, without re-forming, until it is within 1/2" of an enemy model. */
function slideIntoCharge(
  engine: Engine,
  state: GameState,
  unitId: UnitId,
  allowance: number,
  chargeOnly: readonly UnitId[] | undefined,
  only: readonly UnitId[] | undefined,
  opts: BehaviourOpts | undefined,
): Placement | null {
  const unit = state.units[unitId]!;
  const base = currentPlacement(unit);
  const pairs = closestPairs(
    engine,
    state,
    unitId,
    opts?.deprioritiseTerrain
      ? { ignoreTerrain: true, onlyUnits: chargeOnly }
      : only
        ? { onlyUnits: chargeOnly }
        : undefined,
  )
    .filter((p) => p.gap <= allowance + 0.5)
    .slice(0, 10);
  for (const p of pairs) {
    const dx = p.to.x - p.from.x;
    const dy = p.to.y - p.from.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    for (const end of [0.1, 0.25, 0.4]) {
      const baseStep = p.gap - end;
      if (baseStep < 0 || baseStep > allowance) continue;
      for (const extra of [0, 0.5]) {
        const step = baseStep + extra;
        if (step > allowance) continue;
        for (const deg of [0, 10, -10, 20, -20]) {
          const a = (deg * Math.PI) / 180;
          const ux = (dx / len) * Math.cos(a) - (dy / len) * Math.sin(a);
          const uy = (dx / len) * Math.sin(a) + (dy / len) * Math.cos(a);
          const shifted = shiftPlacement(base, ux * step, uy * step);
          if (legal(engine, state, shifted)) return shifted;
        }
      }
    }
  }
  return null;
}

/**
 * A pile-in placement: the whole unit slides up to 3" towards the nearest enemy model, then each
 * model closes up with what is left of its own 3" (`closeUp`), so the models behind a front rank
 * already in contact pile in too. Null when no model gets closer.
 */
export function pileInPlacement(
  engine: Engine,
  state: GameState,
  unitId: UnitId,
  opts?: BehaviourOpts,
): Placement | null {
  const info = placeInfo(engine, state, unitId);
  if (!info) return null;
  const unit = state.units[unitId]!;
  const base = currentPlacement(unit);
  let nearest = opts?.deprioritiseTerrain
    ? closestPairs(engine, state, unitId, { ignoreTerrain: true })[0]
    : closestPairs(engine, state, unitId)[0];
  if (opts?.deprioritiseTerrain && (!nearest || nearest.gap > info.allowance + 3)) {
    // Only fall back to enemy faction terrain when no real enemy unit is in pile-in / combat reach.
    nearest = closestPairs(engine, state, unitId)[0];
  }
  if (!nearest) return null;
  const whole = slideIntoPileIn(engine, state, base, nearest, info.allowance);
  if (!whole && !legal(engine, state, base)) return null;
  const closer = closeUp(engine, state, unitId, whole ?? base, info.allowance);
  return closer === base ? null : closer;
}

function slideIntoPileIn(
  engine: Engine,
  state: GameState,
  base: Placement,
  nearest: ReturnType<typeof closestPairs>[number],
  allowance: number,
): Placement | null {
  if (nearest.gap < 0.1) return null;
  const dx = nearest.to.x - nearest.from.x;
  const dy = nearest.to.y - nearest.from.y;
  const len = Math.hypot(dx, dy);
  const full = Math.min(allowance, nearest.gap - 0.05);
  for (const frac of [1, 0.66, 0.33]) {
    const step = full * frac;
    const shifted = shiftPlacement(base, (dx / len) * step, (dy / len) * step);
    if (legal(engine, state, shifted)) return shifted;
  }
  return null;
}
