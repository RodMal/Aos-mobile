/** Placement legality for moves, runs, retreats, charges and pile-ins. */
import {
  checkCoherencyFootprints,
  footprintGap,
  footprintGapAtLeast,
  footprintInsidePolygon,
  footprintsOverlap,
  type Footprint,
  type Polygon,
} from '../geom/index.js';
import { objectiveContestedAt } from '../rules/core/objectives.js';
import { battleplanRules, hasBattleplanRules } from '../rules/battleplans/index.js';
import {
  chargeExclusions,
  coherencyRangeOf,
  effectOnlyGrants,
  pileInBonusOf,
  pileInPrevented,
  pileInTarget,
  setUpExclusionTest,
  unitGrants,
} from './abilities/effects.js';
import {
  aliveIndices,
  CHARGE_END_RANGE,
  COMBAT_RANGE,
  footprintsWithin,
  isFactionTerrainUnit,
  DIST_EPS,
  footprintWhollyWithin,
  gapToEnemies,
  hasTrunk,
  inCombat,
  unitTrunks,
  unitBounds,
  modelFootprint,
  opponent,
  profileOf,
  unitFootprints,
  unitsOf,
  unitsWithin,
} from './query.js';
import {
  footprintsInOvergrowth,
  modelsOutsideOvergrowth,
  terrainFeatures,
  whollyWithinFeature,
} from './overgrowth.js';
import { partsOf, soulDrainBarsSetUp } from './abilities/manifestations.js';
import { bladeViolations, mustMoveAlongBlade } from './sweep.js';
import { detourFinder, keepsOutOfCombat, passesCombatRange, pilesThroughEnemies } from './route.js';
import { blockedTerrainViolations, moveCost, pathBlockedModels } from './terrain.js';
import type {
  GameState,
  Placement,
  PlaceReason,
  Scenario,
  UnitId,
  UnitState,
  Violation,
} from './types.js';

export function boardPolygon(scenario: Scenario): Polygon {
  const { width, height } = scenario.battlefield;
  return [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ];
}

/** The strips of the battlefield within `range` of each of its four edges. */
/**
 * The four corner regions: points within `range` of a battlefield corner, each a quarter disc
 * drawn as a polygon inside the arc (so a footprint inside it is wholly within range).
 */
export function cornerRegions(scenario: Scenario, range: number): Polygon[] {
  const { width: w, height: h } = scenario.battlefield;
  const corners: [number, number, number][] = [
    [0, 0, 0],
    [w, 0, 90],
    [w, h, 180],
    [0, h, 270],
  ];
  return corners.map(([cx, cy, start]) => {
    const poly: [number, number][] = [[cx, cy]];
    for (let a = 0; a <= 90; a += 10) {
      const r = ((start + a) * Math.PI) / 180;
      poly.push([cx + Math.cos(r) * range, cy + Math.sin(r) * range]);
    }
    return poly;
  });
}

export function edgeStrips(scenario: Scenario, range: number): Polygon[] {
  const { width: w, height: h } = scenario.battlefield;
  return [
    [
      [0, 0],
      [w, 0],
      [w, range],
      [0, range],
    ],
    [
      [0, h - range],
      [w, h - range],
      [w, h],
      [0, h],
    ],
    [
      [0, 0],
      [range, 0],
      [range, h],
      [0, h],
    ],
    [
      [w - range, 0],
      [w, 0],
      [w, h],
      [w - range, h],
    ],
  ];
}

export interface PlaceRules {
  reason: PlaceReason;
  allowance: number;
  caster?: UnitId;
  minEnemyGap?: number;
  /** One enemy unit that only needs to be more than `gap` away, not `minEnemyGap` (I245). */
  nearerGap?: { unit: UnitId; gap: number };
  /** A replacement set up within `near.range` of one of `near.units` (Two Bodies, One Soul). */
  replacement?: {
    near?: { units: readonly UnitId[]; range: number; wholly?: boolean };
    /** Evocation of Death: in combat with no enemy units but these. */
    combatOnlyWith?: readonly UnitId[];
    edge?: number;
    anywhere?: boolean;
    /** Awaken Slumbering Spirits: wholly within `range` of this terrain feature. */
    feature?: { id: string; range: number };
  };
  /**
   * Power Through: enemy units the unit was in combat with when it started the move. It may
   * stay in combat with them (or leave), but not enter combat with any other unit.
   */
  engagedWith?: readonly UnitId[];
  /** Guardian Of The Glades: the charge must end within 1/2" of one of these enemy units. */
  chargeOnly?: readonly UnitId[];
  /** Search the Ruin underdog 6" move: may start in combat and leave it, but cannot end in combat. */
  allowLeaveCombat?: boolean;
  /** Fire and Flight: the move never comes within combat range, even for a flying unit. */
  neverInCombat?: boolean;
  /**
   * Feast of Bloodshed, Smash and Grab, Grumpy Alpha: the move can pass through the combat
   * ranges of enemy units and can end in combat.
   */
  throughCombat?: boolean;
  /** Smash and Grab: the move must end in combat with each of these enemy units. */
  stayInCombatWith?: readonly UnitId[];
  /** Ceaseless Violence: the move must end in combat with an enemy unit. */
  endInCombat?: boolean;
  /** Chargebreakers: the move must end in combat with at least one of these enemy units. */
  endInCombatWith?: readonly UnitId[];
  /** The move cannot end in combat unless within 1/2" of an enemy unit (Trampled Underfoot). */
  combatOnlyTouching?: boolean;
  /**
   * The Maw Opens: the move must end no further than `gap` from this enemy unit. With `closer`
   * (Temporal Manipulation), it must end closer than `gap` to that unit (friendly or enemy).
   */
  noFurtherFrom?: { unit: UnitId; gap: number; closer?: true };
  /** Vital Rangers: the move must end within the creeping overgrowth. */
  endInOvergrowth?: boolean;
  /** Perfect Footwork: the move can end in combat with no enemy units but these. */
  endCombatOnlyWith?: readonly UnitId[];
  /** Perfect Footwork: every model must end the move contesting this objective. */
  contesting?: string;
}

/**
 * Checks a placement of `unit` against the rules for `reason`:
 * every living model placed once, on the battlefield, within its allowance, not on top of
 * another model, the unit in coherency, and (for normal moves, runs and retreats) never
 * within the combat range of an enemy unit, along the way or at the end.
 */
export function checkMovePlacement(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  placement: Placement,
  rules: PlaceRules,
): Violation[] {
  const violations: Violation[] = [];
  const alive = aliveIndices(unit);
  const placedIds = placement.models.map((m) => m.i).sort((a, b) => a - b);
  if (
    placement.unit !== unit.id ||
    placedIds.length !== alive.length ||
    placedIds.some((i, k) => i !== alive[k])
  ) {
    return [{ code: 'WRONG_MODELS', message: 'Every living model must be placed exactly once.' }];
  }

  const board = boardPolygon(scenario);
  const ends = new Map<number, Footprint>();
  for (const m of placement.models) ends.set(m.i, modelFootprint(scenario, unit, m.i, m));
  // A model whose straight line is barred may go round, if the whole way round is in its move.
  const detour = detourFinder(scenario, state, unit, rules);
  const goesRound = (m: Placement['models'][number]): boolean => detour(m) !== null;

  const offBoard = placement.models
    .filter((m) => !footprintInsidePolygon(ends.get(m.i)!, board))
    .map((m) => m.i);
  if (offBoard.length > 0) {
    violations.push({
      code: 'OFF_BOARD',
      message: 'Models must stay on the battlefield.',
      models: offBoard,
    });
  }

  // A summoned manifestation and a replacement unit are set up, not moved: no allowance.
  const setUp =
    rules.reason === 'summon' || rules.reason === 'replacement' || rules.reason === 'relocate';
  const near = rules.reason === 'replacement' ? rules.replacement?.near : undefined;
  if (near) {
    const anchors = near.units
      .map((id) => state.units[id])
      .filter((u): u is UnitState => u?.status === 'battlefield' && u.id !== unit.id)
      .flatMap((u) => unitFootprints(scenario, u));
    const away = placement.models
      .filter((m) =>
        near.wholly
          ? !footprintWhollyWithin(ends.get(m.i)!, anchors, near.range)
          : !anchors.some((a) => footprintGap(ends.get(m.i)!, a) <= near.range + DIST_EPS),
      )
      .map((m) => m.i);
    if (away.length > 0) {
      violations.push({
        code: 'TOO_FAR',
        message: `Must be set up ${near.wholly ? 'wholly ' : ''}within ${formatInches(near.range)} of ${near.units
          .map((id) => state.units[id]?.name ?? id)
          .join(' or ')}.`,
        models: away,
      });
    }
  } else if (rules.reason === 'replacement' && rules.replacement?.edge !== undefined) {
    const strips = edgeStrips(scenario, rules.replacement.edge);
    const fps = placement.models.map((m) => ends.get(m.i)!);
    if (!strips.some((strip) => fps.every((fp) => footprintInsidePolygon(fp, strip)))) {
      violations.push({
        code: 'TOO_FAR',
        message: `Must be set up wholly within ${formatInches(rules.replacement.edge)} of a battlefield edge.`,
        models: placement.models.map((m) => m.i),
      });
    }
  } else if (rules.reason === 'replacement' && rules.replacement?.feature) {
    const { id, range } = rules.replacement.feature;
    const feature = terrainFeatures(scenario, state).find((f) => f.id === id);
    const away = placement.models
      .filter((m) => !feature || !whollyWithinFeature(scenario, feature, [ends.get(m.i)!], range))
      .map((m) => m.i);
    if (away.length > 0) {
      violations.push({
        code: 'TOO_FAR',
        message: `Must be set up wholly within ${formatInches(range)} of ${feature?.name ?? 'the terrain feature'}.`,
        models: away,
      });
    }
  } else if (rules.reason === 'replacement' && !rules.replacement?.anywhere) {
    const outside = modelsOutsideOvergrowth(
      scenario,
      state,
      unit.owner,
      placement.models.map((m) => ({ i: m.i, fp: ends.get(m.i)! })),
    );
    if (outside.length > 0) {
      violations.push({
        code: 'OUTSIDE_TERRITORY',
        message: 'Must be set up wholly within your creeping overgrowth.',
        models: outside,
      });
    }
  }
  if (setUp) {
    const caster = rules.caster ? state.units[rules.caster] : undefined;
    const casterFps = caster ? unitFootprints(scenario, caster) : [];
    const notWhollyWithin = (rules.reason === 'summon' ? placement.models : [])
      .filter((m) => !footprintWhollyWithin(ends.get(m.i)!, casterFps, rules.allowance))
      .map((m) => m.i);
    if (notWhollyWithin.length > 0) {
      violations.push({
        code: 'TOO_FAR',
        message: `Must be set up wholly within ${formatInches(rules.allowance)} of ${caster?.name ?? 'the caster'}.`,
        models: notWhollyWithin,
      });
    }
    // Aura of Agony: no set-up within 12" of that enemy unit.
    const manifestation = Boolean(unit.isManifestation);
    const isExcluded = setUpExclusionTest(scenario, state, unit.owner, manifestation);
    const excluded = placement.models.filter((m) => isExcluded(ends.get(m.i)!)).map((m) => m.i);
    if (excluded.length > 0) {
      violations.push({
        code: 'TOO_CLOSE',
        message: 'Cannot be set up that close to an enemy unit that bars it.',
        models: excluded,
      });
    }
    // Ensnaring Soul-drain: never set up within 9" of an enemy Shards of Valagharr (I217).
    const drained = placement.models
      .filter((m) => soulDrainBarsSetUp(scenario, state, unit.owner, ends.get(m.i)!))
      .map((m) => m.i);
    if (drained.length > 0) {
      violations.push({
        code: 'TOO_CLOSE',
        message: 'Cannot be set up within 9" of the Shards of Valagharr.',
        models: drained,
      });
    }
    // Evocation of Death: in combat with no enemy units but those named.
    const only = rules.replacement?.combatOnlyWith;
    if (only) {
      const others = unitsOf(state, opponent(unit.owner)).filter((e) => !only.includes(e.id));
      const engaged = placement.models.filter((m) =>
        others.some((e) =>
          footprintsWithin([ends.get(m.i)!], unitFootprints(scenario, e), COMBAT_RANGE),
        ),
      );
      if (engaged.length > 0) {
        violations.push({
          code: 'ENEMY_COMBAT_RANGE',
          message: `Can only be set up in combat with ${only.map((id) => state.units[id]?.name ?? id).join(' or ') || 'no enemy unit'}.`,
          models: engaged.map((m) => m.i),
        });
      }
    }
    const minGapReq = rules.minEnemyGap ?? 9;
    if (minGapReq > 0) {
      const ignorable = ignorableEnemies(scenario, state, unit);
      const tooCloseToEnemy = placement.models
        .filter(
          (m) =>
            gapToEnemies(
              scenario,
              state,
              unit.owner,
              ends.get(m.i)!,
              rules.nearerGap?.unit,
              ignorable,
            ) <=
              minGapReq + DIST_EPS ||
            nearerGapBroken(scenario, state, rules.nearerGap, ends.get(m.i)!),
        )
        .map((m) => m.i);
      if (tooCloseToEnemy.length > 0) {
        violations.push({
          code: 'ENEMY_COMBAT_RANGE',
          message: `Must be set up more than ${formatInches(minGapReq)} from all enemy units.`,
          models: tooCloseToEnemy,
        });
      }
    }
  } else {
    let climbed = 0;
    const tooFar = placement.models
      .filter((m) => {
        const c = moveCost(scenario, state, unit, m.i, m);
        if (c.total <= rules.allowance + DIST_EPS) return false;
        if (c.flat <= rules.allowance + DIST_EPS && goesRound(m)) return false;
        climbed = Math.max(climbed, c.climb);
        return true;
      })
      .map((m) => m.i);
    if (tooFar.length > 0) {
      violations.push({
        code: 'TOO_FAR',
        message:
          `Models can move up to ${formatInches(rules.allowance)}` +
          (climbed > 0 ? `, including ${formatInches(climbed)} climbing the spire.` : '.'),
        models: tooFar,
      });
    }
  }

  // Overlaps: with the unit's own models, and with every other model on the battlefield.
  // Models may stand on an Awakened Wyldwood except at its trunk.
  const others: Footprint[] = [];
  const trunks: Footprint[] = [];
  const own = unitBounds(scenario, unit);
  for (const id of state.unitOrder) {
    const other = state.units[id]!;
    if (other.id === unit.id || other.status !== 'battlefield') continue;
    // A Shrine Guardian goes with the faction terrain it stands on.
    if (other.aboard?.on === unit.id) continue;
    if (!setUp) {
      const b = unitBounds(scenario, other);
      if (Math.hypot(b.x - own.x, b.y - own.y) - b.r - own.r > rules.allowance + 1) continue;
    }
    if (hasTrunk(scenario, other)) trunks.push(...unitTrunks(scenario, other));
    else others.push(...unitFootprints(scenario, other));
  }
  const overlapping = new Set<number>();
  const list = placement.models.map((m) => ({ i: m.i, fp: ends.get(m.i)! }));
  for (let a = 0; a < list.length; a++) {
    for (let b = a + 1; b < list.length; b++) {
      if (footprintsOverlap(list[a]!.fp, list[b]!.fp)) {
        overlapping.add(list[a]!.i);
        overlapping.add(list[b]!.i);
      }
    }
    if (others.some((o) => footprintsOverlap(list[a]!.fp, o))) overlapping.add(list[a]!.i);
  }
  if (overlapping.size > 0) {
    violations.push({
      code: 'OVERLAP',
      message: 'Bases cannot overlap.',
      models: [...overlapping].sort((a, b) => a - b),
    });
  }
  const onTrunk = trunkViolations(list, trunks);
  if (onTrunk.length > 0) {
    violations.push({
      code: 'BLOCKED',
      message: "Models cannot stand on the Awakened Wyldwood's tree trunk.",
      models: onTrunk,
    });
  }

  // Multiple Parts: each part within 3" (Soulsnare Shackles) or 9" (the two-part manifestations)
  // of at least 1 other part, not the unit's ½".
  const parts = partsOf(scenario, unit);
  const range = parts ? parts.range : coherencyRangeOf(scenario, unit);
  const coherency = checkCoherencyFootprints(
    alive.map((i) => ends.get(i)!),
    range,
  );
  if (!coherency.coherent) {
    violations.push({
      code: 'COHERENCY',
      message: parts
        ? `Each part must be within ${parts.range}" of at least 1 other part.`
        : coherency.required === 2
          ? `Each model must be within ${formatCoherency(range)} of two others in its unit.`
          : `Each model must be within ${formatCoherency(range)} of another model in its unit.`,
      models: coherency.lacking.map((k) => alive[k]!),
    });
  }

  if (rules.reason === 'charge') {
    // At least one model must end within 1/2" of an enemy unit.
    const enemies = nearbyEnemyFootprints(
      scenario,
      state,
      unit,
      rules.allowance + 1,
      [],
      rules.chargeOnly,
    );
    const reaches = placement.models.some((m) =>
      enemies.some((e) => !footprintGapAtLeast(ends.get(m.i)!, e, CHARGE_END_RANGE + DIST_EPS)),
    );
    if (!reaches) {
      violations.push({
        code: 'NOT_IN_CHARGE_RANGE',
        message: 'A charge must end with a model within ½" of an enemy unit.',
      });
    }
    // Masters of the Silver Towers: no model may end within 1/2" of these units.
    for (const barred of chargeExclusions(scenario, state, unit)) {
      const bfps = unitFootprints(scenario, barred);
      const near = placement.models.filter((m) =>
        bfps.some((b) => !footprintGapAtLeast(ends.get(m.i)!, b, CHARGE_END_RANGE + DIST_EPS)),
      );
      if (near.length > 0) {
        violations.push({
          code: 'NOT_IN_CHARGE_RANGE',
          message: `A charge cannot end within ½" of ${barred.name}.`,
          models: near.map((m) => m.i),
        });
      }
    }
  }

  // The Crusherguts: a unit that cannot make pile-in moves keeps its models where they are.
  if (rules.reason === 'pileIn' && pileInPrevented(state, unit)) {
    const moved = placement.models
      .filter((m) => {
        const from = unit.models[m.i]!;
        return Math.hypot(m.x - from.x, m.y - from.y) > DIST_EPS;
      })
      .map((m) => m.i);
    if (moved.length > 0) {
      violations.push({
        code: 'TOO_FAR',
        message: `${unit.name} cannot make pile-in moves this turn.`,
        models: moved,
      });
    }
  }

  // Smash and Grab: the move must end in combat with the units it was in combat with.
  if (rules.stayInCombatWith && rules.stayInCombatWith.length > 0) {
    const endFps = [...ends.values()];
    const left = rules.stayInCombatWith.filter((id) => {
      const e = state.units[id];
      if (!e || e.status !== 'battlefield') return false;
      const efps = unitFootprints(scenario, e);
      return !endFps.some((fp) =>
        efps.some((ef) => !footprintGapAtLeast(fp, ef, COMBAT_RANGE + DIST_EPS)),
      );
    });
    if (left.length > 0) {
      violations.push({
        code: 'STILL_IN_COMBAT',
        message: `This move must end in combat with ${left.map((id) => state.units[id]!.name).join(', ')}.`,
      });
    }
  }

  // Ceaseless Violence: the move must end in combat.
  if (rules.endInCombat) {
    const endFps = [...ends.values()];
    const engaged = unitsOf(state, opponent(unit.owner)).some((e) => {
      const efps = unitFootprints(scenario, e);
      return endFps.some((fp) =>
        efps.some((ef) => !footprintGapAtLeast(fp, ef, COMBAT_RANGE + DIST_EPS)),
      );
    });
    if (!engaged) {
      violations.push({ code: 'STILL_IN_COMBAT', message: 'This move must end in combat.' });
    }
  }

  // Trampled Underfoot: out of combat, or within 1/2" of an enemy unit.
  if (rules.combatOnlyTouching) {
    const enemies = unitsOf(state, opponent(unit.owner))
      .filter((e) => !isFactionTerrainUnit(scenario, e))
      .flatMap((e) => unitFootprints(scenario, e));
    const endFps = [...ends.values()];
    const within = (gap: number): boolean =>
      endFps.some((fp) => enemies.some((e) => !footprintGapAtLeast(fp, e, gap + DIST_EPS)));
    if (within(COMBAT_RANGE) && !within(CHARGE_END_RANGE)) {
      violations.push({
        code: 'ENEMY_COMBAT_RANGE',
        message: 'This move cannot end in combat unless it ends within ½" of an enemy unit.',
      });
    }
  }

  // Chargebreakers: the move must end in combat with one of these enemy units.
  if (rules.endInCombatWith) {
    const endFps = [...ends.values()];
    const engaged = rules.endInCombatWith.some((id) => {
      const e = state.units[id];
      if (!e || e.status !== 'battlefield') return false;
      const efps = unitFootprints(scenario, e);
      return endFps.some((fp) =>
        efps.some((ef) => !footprintGapAtLeast(fp, ef, COMBAT_RANGE + DIST_EPS)),
      );
    });
    if (!engaged) {
      violations.push({
        code: 'STILL_IN_COMBAT',
        message: `This move must end in combat with ${rules.endInCombatWith.map((id) => state.units[id]?.name ?? id).join(' or ')}.`,
      });
    }
  }

  // Perfect Footwork: in combat only with the units it was in combat with when the move began.
  if (rules.endCombatOnlyWith) {
    const only = rules.endCombatOnlyWith;
    const others = unitsOf(state, opponent(unit.owner)).filter(
      (e) => !only.includes(e.id) && !isFactionTerrainUnit(scenario, e),
    );
    const engaged = placement.models.filter((m) =>
      others.some((e) =>
        footprintsWithin([ends.get(m.i)!], unitFootprints(scenario, e), COMBAT_RANGE),
      ),
    );
    if (engaged.length > 0) {
      violations.push({
        code: 'ENEMY_COMBAT_RANGE',
        message: 'This move cannot end in combat with a unit it was not already in combat with.',
        models: engaged.map((m) => m.i),
      });
    }
  }

  // Perfect Footwork: every model ends the move contesting the same objective.
  if (rules.contesting) {
    const id = rules.contesting;
    const away = placement.models
      .filter((m) => objectiveContestedAt(scenario, state, ends.get(m.i)!)?.id !== id)
      .map((m) => m.i);
    if (away.length > 0) {
      violations.push({
        code: 'TOO_FAR',
        message: 'Every model must end this move contesting the same objective.',
        models: away,
      });
    }
  }

  // Vital Rangers: the move must end within the creeping overgrowth.
  if (
    rules.endInOvergrowth &&
    !footprintsInOvergrowth(scenario, state, unit.owner, [...ends.values()])
  ) {
    violations.push({
      code: 'OUTSIDE_TERRITORY',
      message: 'This move must end within your creeping overgrowth.',
    });
  }

  // The Maw Opens: the move cannot end further from the nearest visible enemy unit.
  if (rules.noFurtherFrom) {
    const e = state.units[rules.noFurtherFrom.unit];
    if (e && e.status === 'battlefield') {
      const efps = unitFootprints(scenario, e);
      let gap = Infinity;
      for (const fp of ends.values()) {
        for (const ef of efps) gap = Math.min(gap, footprintGap(fp, ef));
      }
      if (rules.noFurtherFrom.closer) {
        if (gap >= rules.noFurtherFrom.gap - DIST_EPS) {
          violations.push({
            code: 'TOO_FAR',
            message: `This move must end closer to ${e.name} than it started.`,
          });
        }
      } else if (gap > rules.noFurtherFrom.gap + DIST_EPS) {
        violations.push({
          code: 'TOO_FAR',
          message: `This move cannot end further from ${e.name} than it started.`,
        });
      }
    }
  }

  if (rules.reason === 'pileIn' && inCombat(scenario, state, unit)) {
    // A unit still in combat: no model may end further from the nearest enemy unit than it started.
    // Ensnaring Lash: the pile-in is made toward the unit it names, while in combat with it.
    const forced = pileInTarget(scenario, state, unit);
    const toward = forced ? state.units[forced] : undefined;
    const enemies =
      toward && toward.status === 'battlefield' && unitsWithin(scenario, unit, toward, COMBAT_RANGE)
        ? unitFootprints(scenario, toward)
        : nearbyEnemyFootprints(
            scenario,
            state,
            unit,
            pileInDistance(scenario, state, unit) + COMBAT_RANGE * 4,
          );
    const further: number[] = [];
    for (const m of placement.models) {
      const before = minGap(modelFootprint(scenario, unit, m.i), enemies);
      const after = minGap(ends.get(m.i)!, enemies);
      if (after > before + DIST_EPS) further.push(m.i);
    }
    if (further.length > 0) {
      violations.push({
        code: 'PILE_IN_FURTHER',
        message: 'A pile-in cannot end further from the nearest enemy unit.',
        models: further,
      });
    }
  }

  // The Pendulum Swings: a straight line along the blade.
  if (rules.reason === 'normal' && mustMoveAlongBlade(scenario, unit)) {
    violations.push(...bladeViolations(unit, placement));
  }

  if (keepsOutOfCombat(scenario, unit, rules)) {
    const range = passesCombatRange(scenario, state, unit, rules);
    const endsInRange: number[] = [];
    const passesRange: number[] = [];
    for (const m of placement.models) {
      if (range.at(ends.get(m.i)!)) endsInRange.push(m.i);
      else if (range.onTheWay(m) && !goesRound(m)) passesRange.push(m.i);
    }
    if (endsInRange.length > 0) {
      const startedInCombat = rules.reason === 'retreat';
      violations.push({
        code: startedInCombat ? 'STILL_IN_COMBAT' : 'ENEMY_COMBAT_RANGE',
        message: startedInCombat
          ? 'This move must end more than 3" from all enemy units.'
          : rules.reason === 'powerThrough'
            ? 'Power Through cannot end in combat with a unit it was not already in combat with.'
            : 'This move cannot end within 3" of an enemy unit.',
        models: endsInRange,
      });
    }
    if (passesRange.length > 0) {
      violations.push({
        code: 'ENEMY_COMBAT_RANGE',
        message: 'This move cannot pass within 3" of an enemy unit.',
        models: passesRange,
      });
    }
  }

  // Every move kind, charges, pile-ins and summons: no base may end on a feature models
  // cannot stand on (the spires; see LOW_TERRAIN_KINDS).
  const onTerrain = blockedTerrainViolations(scenario, unit, placement);
  if (onTerrain.length > 0) {
    violations.push({
      code: 'BLOCKED',
      message: setUp
        ? 'Models cannot be set up on that terrain feature: it is too tall to stand on.'
        : 'Models cannot end a move on that terrain feature: it is too tall to stand on.',
      models: onTerrain,
    });
  }

  if (!setUp) {
    const barred = new Set(
      pathBlockedModels(
        scenario,
        state,
        unit,
        placement,
        pilesThroughEnemies(scenario, unit, rules),
      ),
    );
    const blocked = placement.models
      .filter((m) => barred.has(m.i) && !goesRound(m))
      .map((m) => m.i)
      .sort((a, b) => a - b);
    if (blocked.length > 0) {
      violations.push({
        code: 'BLOCKED',
        message: `Models without Fly must go round other models, and the way round is more than ${formatInches(rules.allowance)}.`,
        models: blocked,
      });
    }
  }

  if (hasBattleplanRules(scenario.battlefield.id)) {
    const bpViolations = battleplanRules(scenario.battlefield.id).placementViolations?.(
      scenario,
      state,
      unit,
      placement,
      setUp,
    );
    if (bpViolations && bpViolations.length > 0) violations.push(...bpViolations);
  }

  return violations;
}

/** Model indices whose footprint overlaps a trunk zone. */
export function trunkViolations(
  list: readonly { i: number; fp: Footprint }[],
  trunks: readonly Footprint[],
): number[] {
  if (trunks.length === 0) return [];
  return list
    .filter(({ fp }) => trunks.some((t) => footprintsOverlap(fp, t)))
    .map(({ i }) => i)
    .sort((a, b) => a - b);
}

/** A coherency range as printed: ½" or 2". */
export const formatCoherency = (range: number): string => (range === 0.5 ? '½"' : `${range}"`);

/** Pile-in moves are up to 3". */
export const PILE_IN_DISTANCE = 3;

/**
 * How far `unit` can pile in now: 3", more with an ability that says so (Graceful Leaps,
 * Unwavering Vigilance), less what an ability takes off, to a minimum of 1".
 */
export const pileInDistance = (scenario: Scenario, state: GameState, unit: UnitState): number => {
  const g = unitGrants(scenario, state, unit);
  const bonus = pileInBonusOf(scenario, unit) + (g.pileInBonus ?? 0);
  return Math.max(1, PILE_IN_DISTANCE + bonus - (g.pileInPenalty ?? 0));
};

/**
 * Footprints of enemy models that could matter for a unit moving up to `reach` inches:
 * enemy units whose bounding circle is beyond reach plus the unit's own extent are skipped.
 */
/**
 * The enemy units whose combat range `unit` can ignore for its moves, and that it can ignore when
 * it is set up (Dead for Innumerable Ages, I614).
 */
export function ignorableEnemies(scenario: Scenario, state: GameState, unit: UnitState): UnitId[] {
  return unitsOf(state, opponent(unit.owner))
    .filter((e) => effectOnlyGrants(scenario, state, e).ignorableByEnemies)
    .map((e) => e.id);
}

export function nearbyEnemyFootprints(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  reach: number,
  except: readonly UnitId[] = [],
  only?: readonly UnitId[],
): Footprint[] {
  const own = unitBounds(scenario, unit);
  const out: Footprint[] = [];
  for (const e of unitsOf(state, opponent(unit.owner))) {
    // Faction terrain creates no combat range and cannot be charged (owner's ruling).
    if (profileOf(scenario, e).isFactionTerrain) continue;
    if (except.includes(e.id)) continue;
    if (only && !only.includes(e.id)) continue;
    const b = unitBounds(scenario, e);
    if (Math.hypot(b.x - own.x, b.y - own.y) - b.r - own.r > reach + COMBAT_RANGE) continue;
    out.push(...unitFootprints(scenario, e));
  }
  return out;
}

function minGap(fp: Footprint, others: readonly Footprint[]): number {
  let best = Infinity;
  for (const o of others) {
    const d = footprintGap(fp, o);
    if (d < best) best = d;
  }
  return best;
}

/** The furthest any model moves in a placement. */
export function placementDistance(unit: UnitState, placement: Placement): number {
  let best = 0;
  for (const m of placement.models) {
    const from = unit.models[m.i]!;
    best = Math.max(best, Math.hypot(m.x - from.x, m.y - from.y));
  }
  return best;
}

export function formatInches(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(1)}"`;
}

/** Emerge from the Shadows: the one enemy unit that may be nearer is still kept more than its gap away (I245). */
function nearerGapBroken(
  scenario: Scenario,
  state: GameState,
  nearer: PlaceRules['nearerGap'],
  fp: Footprint,
): boolean {
  const unit = nearer ? state.units[nearer.unit] : undefined;
  if (!nearer || !unit || unit.status !== 'battlefield') return false;
  return unitFootprints(scenario, unit).some(
    (efp) => footprintGap(fp, efp) <= nearer.gap + DIST_EPS,
  );
}
