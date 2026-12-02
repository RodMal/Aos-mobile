/**
 * The NPC and reserve (M4j, I108, I109): it puts a Hunters of Huanchi unit in ambush with Hidden
 * Hunters only when it keeps a real army on the table, and brings it in with Chameleon Ambush
 * only where that helps: a legal spot at an objective it does not hold, or, in round 3 (the
 * last chance before the unit is destroyed), any legal spot. It never looks at an enemy unit in
 * reserve (it is not on the battlefield, so every plan ignores it). Cheap: nothing runs unless
 * a unit is waiting in ambush.
 */
import { CHAMELEON_AMBUSH_ID, HIDDEN_HUNTERS_ID } from '../engine/abilities/seraphon.js';
import {
  DIST_EPS,
  controlScores,
  formPlacement,
  hasKeyword,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitCentre,
  unitDistance,
  unitFootprints,
  type Action,
  type Scenario,
  type Decision,
  type Engine,
  type GameState,
  type Placement,
  unitsOf,
  type PlayerId,
  type UnitState,
} from '../engine/index.js';
import { AMBUSH_DESTROYED_ROUND, ambushUnits, chameleonFrame } from '../engine/reserve.js';
import { activeObjectives, footprintToPoint } from '../rules/core/objectives.js';
import {
  BURNING_FOR_VENGEANCE_ID,
  SIEGE_OF_ASHES_ID,
  eligibleArmyUnits,
  unitWhollyOutsideFriendlyTerritory,
  unitWhollyWithinPolygons,
  unitWhollyWithinRangeOfFriendlyTerritory,
} from '../rules/core/tactics/shared.js';
import type { Polygon } from '../geom/index.js';
import { isTeleportThreat, nearHurtingEnemyTerrain, type BehaviourOpts } from './heuristics.js';
import { replacementPlacement } from './replacement.js';

/** Units the army keeps on the table before it holds one back in ambush. */
const MIN_ARMY_UNITS = 4;
/** Spacing of the fallback search, in inches. */
const GRID = 4;

/** Hidden Hunters instead of deploying: one unit at a time, and only from an army of a fair size. */
export function npcHiddenHunters(
  engine: Engine,
  state: GameState,
  d: Extract<Decision, { kind: 'place' }>,
): Action | null {
  if (!d.canAmbush) return null;
  const unit = state.units[d.unit]!;
  if (engine.scenario.armies[unit.owner].units.length < MIN_ARMY_UNITS) return null;
  if (ambushUnits(state, unit.owner).length > 0) return null;
  return { t: 'ability', unit: unit.id, abilityId: HIDDEN_HUNTERS_ID };
}

function isLegalAmbush(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  p: Placement,
  avoidTerrain: boolean,
): boolean {
  if (engine.checkPlacement(state, p).length > 0) return false;
  if (avoidTerrain && nearHurtingEnemyTerrain(engine.scenario, state, unit, p)) return false;
  return true;
}

function placedUnit(unit: UnitState, p: Placement): UnitState {
  return {
    ...unit,
    status: 'battlefield' as const,
    models: unit.models.map((m, i) => {
      const at = p.models.find((x) => x.i === i);
      return at ? { ...m, x: at.x, y: at.y, rot: at.rot } : m;
    }),
  };
}

/** Any legal spot, the nearest the centre of the battlefield first (the last resort). */
function anySpot(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  avoidTerrain = false,
): Placement | null {
  const { width, height } = engine.scenario.battlefield;
  const spots: { x: number; y: number; k: number }[] = [];
  for (let x = GRID; x < width - GRID + 1; x += GRID) {
    for (let y = GRID; y < height - GRID + 1; y += GRID) {
      spots.push({ x, y, k: Math.hypot(x - width / 2, y - height / 2) });
    }
  }
  spots.sort((a, b) => a.k - b.k);
  const facing = unit.owner === 0 ? 0 : 180;
  let fallback: Placement | null = null;
  for (const c of spots) {
    const p = formPlacement(engine.scenario, unit, c, facing);
    if (engine.checkPlacement(state, p).length > 0) continue;
    if (!avoidTerrain || !nearHurtingEnemyTerrain(engine.scenario, state, unit, p)) return p;
    fallback ??= p;
  }
  return fallback;
}

/** Safe wanted-objective placement: avoids hurting enemy terrain when `avoidTerrain` is true. */
function safeObjectiveSpot(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  avoidTerrain: boolean,
): Placement | null {
  if (!avoidTerrain) return replacementPlacement(engine, state, unit);
  const scores = controlScores(engine.scenario, state);
  const { width, height } = engine.scenario.battlefield;
  const mid = { x: width / 2, y: height / 2 };
  const wanted = activeObjectives(engine.scenario, state)
    .filter((o) => {
      const controller = state.objectives.find((x) => x.id === o.id)!.controller;
      const [a, b] = scores.get(o.id)!;
      return controller !== unit.owner || (unit.owner === 0 ? a : b) === 0;
    })
    .sort((p, q) => Math.hypot(p.x - mid.x, p.y - mid.y) - Math.hypot(q.x - mid.x, q.y - mid.y));
  for (const o of wanted) {
    for (const r of [0, 2, 4, 6, 8]) {
      if (r > o.radius + 3) break;
      for (let a = 0; a < (r === 0 ? 1 : 360); a += 45) {
        const centre = {
          x: o.x + Math.cos((a * Math.PI) / 180) * r,
          y: o.y + Math.sin((a * Math.PI) / 180) * r,
        };
        const facing = (Math.atan2(o.y - centre.y, o.x - centre.x) * 180) / Math.PI;
        const p = formPlacement(engine.scenario, unit, centre, facing);
        if (isLegalAmbush(engine, state, unit, p, true)) return p;
      }
    }
  }
  return null;
}

/** An enemy unit this close (edge to edge) to a support hero means it is not isolated. */
const ISOLATED_GAP = 9;

/**
 * Enemy support heroes that stand alone: Heroes that are not Monsters, with no other enemy unit
 * within 9" (ties: the most points first, then id). The deep strike's prey (M5t).
 */
export function isolatedSupportHeroes(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] {
  const foes = unitsOf(state, opponent(player)).filter(
    (u) => u.status === 'battlefield' && !u.isManifestation && !isFactionTerrainUnit(scenario, u),
  );
  return foes
    .filter(
      (h) =>
        hasKeyword(scenario, h, 'HERO') &&
        !hasKeyword(scenario, h, 'MONSTER') &&
        !foes.some((o) => o.id !== h.id && unitDistance(scenario, o, h) <= ISOLATED_GAP),
    )
    .sort(
      (a, b) =>
        profileOf(scenario, b).points - profileOf(scenario, a).points || (a.id < b.id ? -1 : 1),
    );
}

/**
 * Deep strike onto an isolated enemy support hero (M5t): a legal spot from which the unit's
 * ranged weapons reach it (set-up keeps more than 9" from every enemy, so the ring starts there).
 * Null when no hero stands alone or no spot reaches one.
 */
export function deepStrikeOnHero(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  avoidTerrain = false,
): Placement | null {
  const { scenario } = engine;
  const range = Math.max(0, ...profileOf(scenario, unit).weapons.map((w) => w.range));
  if (range <= 0) return null;
  const facing = unit.owner === 0 ? 0 : 180;
  for (const hero of isolatedSupportHeroes(scenario, state, unit.owner)) {
    const h = unitCentre(hero);
    for (let r = 10; r <= range + 2; r += 1) {
      for (let a = 0; a < 360; a += 30) {
        const t = (a * Math.PI) / 180;
        const p = formPlacement(
          scenario,
          unit,
          { x: h.x + r * Math.cos(t), y: h.y + r * Math.sin(t) },
          facing,
        );
        if (!isLegalAmbush(engine, state, unit, p, avoidTerrain)) continue;
        if (unitDistance(scenario, placedUnit(unit, p), hero) <= range) return p;
      }
    }
  }
  return null;
}

/**
 * Ambush spot that advances an active Battle Tactic (Burning for Vengeance "Search Every Inch"
 * empty quarter, or Siege of Ashes "Form a Wall" partner spot), safe from hurting enemy terrain.
 */
function tacticAmbushSpot(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  avoidTerrain: boolean,
): Placement | null {
  const { scenario } = engine;
  const player = unit.owner;
  if (state.seizedThisRound === player && state.turnIndex === 0) return null;
  const cards = scenario.armies[player].tacticCards;
  const prog = state.players[player].tacticProgress ?? {};
  const friendly = eligibleArmyUnits(scenario, state, player);
  const facing = player === 0 ? 0 : 180;

  // Burning for Vengeance Affray ("Search Every Inch"): at most 1 unit set up this turn.
  if (
    cards.some((c) => c.id === BURNING_FOR_VENGEANCE_ID) &&
    (prog[BURNING_FOR_VENGEANCE_ID] ?? 'affray') === 'affray' &&
    !friendly.some((u) => u.setUpThisTurn)
  ) {
    const w = scenario.battlefield.width;
    const h = scenario.battlefield.height;
    const cx = w / 2;
    const cy = h / 2;
    const quarters: { poly: Polygon; probes: { x: number; y: number }[] }[] = [
      {
        poly: [
          [0, 0],
          [cx, 0],
          [cx, cy],
          [0, cy],
        ],
        probes: [
          { x: cx - 14, y: cy - 8 },
          { x: cx - 10, y: cy - 12 },
          { x: 6, y: 6 },
        ],
      },
      {
        poly: [
          [cx, 0],
          [w, 0],
          [w, cy],
          [cx, cy],
        ],
        probes: [
          { x: cx + 14, y: cy - 8 },
          { x: cx + 10, y: cy - 12 },
          { x: w - 6, y: 6 },
        ],
      },
      {
        poly: [
          [0, cy],
          [cx, cy],
          [cx, h],
          [0, h],
        ],
        probes: [
          { x: cx - 14, y: cy + 8 },
          { x: cx - 10, y: cy + 12 },
          { x: 6, y: h - 6 },
        ],
      },
      {
        poly: [
          [cx, cy],
          [w, cy],
          [w, h],
          [cx, h],
        ],
        probes: [
          { x: cx + 14, y: cy + 8 },
          { x: cx + 10, y: cy + 12 },
          { x: w - 6, y: h - 6 },
        ],
      },
    ];
    const far = friendly.filter((u) => {
      const fps = unitFootprints(scenario, u);
      return fps.length > 0 && fps.every((fp) => footprintToPoint(fp, cx, cy) > 9 + DIST_EPS);
    });
    for (const q of quarters) {
      if (far.some((u) => unitWhollyWithinPolygons(scenario, u, [q.poly]))) continue;
      for (const spot of q.probes) {
        const p = formPlacement(scenario, unit, spot, facing);
        if (!isLegalAmbush(engine, state, unit, p, avoidTerrain)) continue;
        const placed = placedUnit(unit, p);
        const fps = unitFootprints(scenario, placed);
        if (
          fps.every((fp) => footprintToPoint(fp, cx, cy) > 9 + DIST_EPS) &&
          unitWhollyWithinPolygons(scenario, placed, [q.poly])
        ) {
          return p;
        }
      }
    }
  }

  // Siege of Ashes Affray ("Form a Wall"): partner with an already-qualifying friendly unit.
  if (
    cards.some((c) => c.id === SIEGE_OF_ASHES_ID) &&
    (prog[SIEGE_OF_ASHES_ID] ?? 'affray') === 'affray'
  ) {
    const wallers = friendly.filter(
      (u) =>
        unitWhollyOutsideFriendlyTerritory(scenario, player, u) &&
        unitWhollyWithinRangeOfFriendlyTerritory(scenario, player, u, 6),
    );
    if (wallers.length === 1) {
      const anchor = unitCentre(wallers[0]!);
      for (const r of [2.5, 3.5]) {
        for (let deg = 0; deg < 360; deg += 45) {
          const rad = (deg * Math.PI) / 180;
          const p = formPlacement(
            scenario,
            unit,
            { x: anchor.x + r * Math.cos(rad), y: anchor.y + r * Math.sin(rad) },
            facing,
          );
          if (!isLegalAmbush(engine, state, unit, p, avoidTerrain)) continue;
          const placed = placedUnit(unit, p);
          if (
            unitWhollyOutsideFriendlyTerritory(scenario, player, placed) &&
            unitWhollyWithinRangeOfFriendlyTerritory(scenario, player, placed, 6) &&
            unitDistance(scenario, placed, wallers[0]!) <= 3
          ) {
            return p;
          }
        }
      }
    }
  }

  return null;
}

/**
 * Deep strike within ranged weapon range (e.g. 10" Dartpipes for Star-venom) of a high-value
 * enemy melee threat, staying >9" from all enemies and safe from hurting enemy faction terrain.
 */
function rangedThreatAmbushSpot(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  avoidTerrain: boolean,
  focusTeleporters: boolean,
): Placement | null {
  const { scenario } = engine;
  const range = Math.max(0, ...profileOf(scenario, unit).weapons.map((w) => w.range));
  if (range <= 9) return null;
  const foes = unitsOf(state, opponent(unit.owner))
    .filter((e) => {
      if (e.status !== 'battlefield' || e.isManifestation || isFactionTerrainUnit(scenario, e)) {
        return false;
      }
      const ep = profileOf(scenario, e);
      return ep.points >= 150 && ep.weapons.some((w) => w.kind === 'melee');
    })
    .sort((a, b) => {
      const score = (u: UnitState) =>
        profileOf(scenario, u).points *
        (focusTeleporters && isTeleportThreat(scenario, u) ? 1.5 : 1);
      return score(b) - score(a) || (a.id < b.id ? -1 : 1);
    })
    .slice(0, 3);
  const facing = unit.owner === 0 ? 0 : 180;
  for (const foe of foes) {
    const fc = unitCentre(foe);
    for (const r of [10.5, 11.5, 12.5]) {
      for (let deg = 0; deg < 360; deg += 30) {
        const t = (deg * Math.PI) / 180;
        const p = formPlacement(
          scenario,
          unit,
          { x: fc.x + r * Math.cos(t), y: fc.y + r * Math.sin(t) },
          facing,
        );
        if (!isLegalAmbush(engine, state, unit, p, avoidTerrain)) continue;
        if (unitDistance(scenario, placedUnit(unit, p), foe) <= range) return p;
      }
    }
  }
  return null;
}

/**
 * The spot for the unit being set up by Chameleon Ambush: within range of an isolated enemy
 * support hero, else at a wanted objective, else (when `smartAmbush` is on) a battle-tactic or
 * ranged-harass spot safe from hurting enemy terrain, else (round 3) anywhere.
 */
export function chameleonPlacement(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  anywhere = false,
  opts?: BehaviourOpts,
): Placement | null {
  const smart = Boolean(opts?.smartAmbush);
  if (smart) {
    return (
      deepStrikeOnHero(engine, state, unit, true) ??
      safeObjectiveSpot(engine, state, unit, true) ??
      tacticAmbushSpot(engine, state, unit, true) ??
      (state.round >= 2
        ? rangedThreatAmbushSpot(engine, state, unit, true, Boolean(opts?.focusTeleporters))
        : null) ??
      (anywhere || state.round >= AMBUSH_DESTROYED_ROUND - 1
        ? anySpot(engine, state, unit, true)
        : null)
    );
  }
  return (
    deepStrikeOnHero(engine, state, unit) ??
    replacementPlacement(engine, state, unit) ??
    (anywhere || state.round >= AMBUSH_DESTROYED_ROUND - 1 ? anySpot(engine, state, unit) : null)
  );
}

/**
 * Movement phase: bring a unit in from ambush when it has a spot where it helps. The spot is
 * looked for on the state with the set-up frame pushed (no `apply`), and only at the start of
 * the phase, before any unit of the army has moved, so the search runs once per phase and the
 * choice depends on the state alone.
 */
export function npcChameleonAction(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  opts?: BehaviourOpts,
): Action | null {
  if (!opts?.smartAmbush && state.round < 2) return null;
  const waiting = ambushUnits(state, player);
  if (waiting.length === 0 || unitsOf(state, player).some((u) => u.moved !== null)) return null;
  for (const unit of waiting) {
    if (!engine.unitOptions(state, unit.id).some((o) => o.t === 'ability')) continue;
    const declared: GameState = { ...state, stack: [...state.stack, chameleonFrame(unit.id)] };
    if (chameleonPlacement(engine, declared, unit, false, opts)) {
      return { t: 'ability', unit: unit.id, abilityId: CHAMELEON_AMBUSH_ID };
    }
  }
  return null;
}
