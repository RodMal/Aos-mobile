/**
 * Sylvaneth set-up and charge abilities (task M4g): Huntmaster's Strike, Rhythm of the Chase,
 * Merciless Ambush, Shadowcreep, Realmroot Guide and Guardian Of The Glades. This module holds
 * who may use each and the limits on where a unit is set up again; `relocating.ts` does the
 * actions. Printed text is in data/factions/sylvaneth.json; readings in docs/RULES-DECISIONS.md.
 */
import {
  circlePolygon,
  footprintDistanceToPolygon,
  footprintGap,
  footprintGapAtLeast,
  footprintInsidePolygon,
  footprintOuterRadius,
  footprintPolygon,
  type Footprint,
} from '../geom/index.js';
import { activeObjectives } from '../rules/core/objectives.js';
import { cornerRegions, edgeStrips } from './movement.js';
import { abilitiesOf, effectsOnUnit, unitGrants } from './abilities/effects.js';
import {
  arcanePredatorPrey,
  DEATHLY_PASSAGE_GAP,
  DEATHLY_PASSAGE_RANGE,
  TRANSLOCATION_GAP,
  TRANSLOCATION_RANGE,
  TRAVERSE_RANGE,
} from './abilities/manifestations.js';
import {
  GUARDIAN_OF_THE_GLADES_ID,
  HUNTMASTERS_STRIKE_ID,
  MERCILESS_AMBUSH_ID,
  REALMROOT_GUIDE_ID,
  RHYTHM_OF_THE_CHASE_ID,
  SHADOWCREEP_ID,
} from './abilities/sylvaneth.js';
import { MAX_CHARGE_REACH, canCharge, commandBlocker } from './eligibility.js';
import {
  inCreepingOvergrowth,
  modelsOutsideOvergrowth,
  overgrownTokenIds,
  terrainFeatures,
  whollyWithinFeature,
} from './overgrowth.js';
import {
  CHARGE_END_RANGE,
  COMBAT_RANGE,
  DIST_EPS,
  enemiesInCombat,
  enemiesOrTerrainWithin,
  enemiesWithin,
  footprintsWithin,
  footprintWhollyWithin,
  hasKeyword,
  inCombat,
  isFactionTerrainUnit,
  modelFootprint,
  opponent,
  unitFootprints,
  unitsOf,
  unitsWithin,
} from './query.js';
import type {
  GameState,
  Placement,
  Relocation,
  Scenario,
  UnitId,
  UnitOption,
  UnitState,
  Violation,
} from './types.js';

/** Abilities that start with a `main` `ability` action (the others are a reaction, a command, a pick). */
export const SET_UP_ABILITY_IDS: readonly string[] = [
  SHADOWCREEP_ID,
  REALMROOT_GUIDE_ID,
  GUARDIAN_OF_THE_GLADES_ID,
];

/** Shadowcreep: "wholly within 3\" of a terrain feature". */
export const SHADOWCREEP_RANGE = 3;
/** Huntmaster's Strike: "more than 6\" from all enemy units". */
export const HUNTMASTER_GAP = 6;
/** Shadowcreep and Realmroot Guide: "more than 9\" from all enemy units". */
export const OVERGROWTH_SET_UP_GAP = 9;
/** Chameleon Ambush: "more than 9\" from all enemy units". */
export const CHAMELEON_GAP = 9;
/** Navigate the Tunnels (Caverns of Slaughter): "wholly within 6\" of a different terrain feature with a token" and > 9" from enemies. */
export const TUNNEL_RANGE = 6;
export const TUNNEL_GAP = 9;
/** Eldritch Hunters: from enemy Wizards and Priests, and from every other enemy unit. */
export const ELDRITCH_NEAR_GAP = 3;
export const ELDRITCH_FAR_GAP = 9;
/** Rhythm of the Chase: "within 1\" of the target". */
export const RHYTHM_RANGE = 1;

export function hasSylvanethAbility(scenario: Scenario, unit: UnitState, id: string): boolean {
  return abilitiesOf(scenario, unit).some((a) => a.id === id);
}

const usable = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' && !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

/** Whether an ability in play keeps `unit` from being set up elsewhere (Arcane Osmosis). */
const mayBeSetUpAgain = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere;

export function usedThisTurn(state: GameState, unit: UnitState, id: string): boolean {
  return (state.players[unit.owner].usedOncePerTurn ?? []).includes(id);
}

/** The key under which a once-per-battle ability is recorded for a unit. */
export const battleKey = (unit: UnitState, id: string): string => `${unit.id}:${id}`;

export function usedThisBattle(state: GameState, unit: UnitState, id: string): boolean {
  return (state.players[unit.owner].usedOncePerBattle ?? []).includes(battleKey(unit, id));
}

/** Huntmaster's Strike: "If this unit charged this turn", at the end of any turn. */
export function canHuntmaster(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    usable(scenario, unit) &&
    unit.charged &&
    hasSylvanethAbility(scenario, unit, HUNTMASTERS_STRIKE_ID) &&
    !usedThisTurn(state, unit, HUNTMASTERS_STRIKE_ID) &&
    mayBeSetUpAgain(scenario, state, unit)
  );
}

/**
 * Rhythm of the Chase: enemy units in combat with `unit`, in a combat phase before any unit has
 * fought; empty if unusable. Enemy faction terrain within combat range counts (I827), listed last.
 */
export function rhythmTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitId[] {
  if (state.phase !== 'combat' || !usable(scenario, unit)) return [];
  if (!hasSylvanethAbility(scenario, unit, RHYTHM_OF_THE_CHASE_ID)) return [];
  if (usedThisTurn(state, unit, RHYTHM_OF_THE_CHASE_ID)) return [];
  return enemiesOrTerrainWithin(scenario, state, unit, COMBAT_RANGE).map((e) => e.id);
}

/**
 * Whether the unit has already moved in the movement phase (owner, 2026-11-20, R20): a normal
 * move, run or retreat, or being set up again (which counts as moving). Both abilities below are
 * movement-phase only, so the per-turn flags are the per-phase ones.
 */
export const hasMovedThisPhase = (unit: UnitState): boolean =>
  unit.moved !== null || unit.setUpThisTurn === true;

/** Shadowcreep: "wholly within the creeping overgrowth", in your movement phase. */
export function canShadowcreep(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    state.phase === 'movement' &&
    state.active === unit.owner &&
    usable(scenario, unit) &&
    !hasMovedThisPhase(unit) &&
    hasSylvanethAbility(scenario, unit, SHADOWCREEP_ID) &&
    !usedThisTurn(state, unit, SHADOWCREEP_ID) &&
    inCreepingOvergrowth(scenario, state, unit, unit.owner, true) &&
    mayBeSetUpAgain(scenario, state, unit)
  );
}

/**
 * Realmroot Guide: usable once per battle in your movement phase by a unit that is wholly
 * within the creeping overgrowth. Returns the other units that may go with it (friendly
 * Sylvaneth units within this unit's combat range), or null when it cannot be used.
 */
export function realmrootCompanions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitId[] | null {
  if (state.phase !== 'movement' || state.active !== unit.owner || !usable(scenario, unit)) {
    return null;
  }
  if (hasMovedThisPhase(unit)) return null;
  if (!hasSylvanethAbility(scenario, unit, REALMROOT_GUIDE_ID)) return null;
  if (usedThisBattle(state, unit, REALMROOT_GUIDE_ID)) return null;
  if (!inCreepingOvergrowth(scenario, state, unit, unit.owner, true)) return null;
  if (!mayBeSetUpAgain(scenario, state, unit)) return null;
  return unitsOf(state, unit.owner)
    .filter(
      (o) =>
        o.id !== unit.id &&
        usable(scenario, o) &&
        !hasMovedThisPhase(o) &&
        hasKeyword(scenario, o, 'SYLVANETH') &&
        unitsWithin(scenario, unit, o, COMBAT_RANGE) &&
        mayBeSetUpAgain(scenario, state, o),
    )
    .map((o) => o.id);
}

/**
 * Guardian Of The Glades: the enemy units in combat with another friendly Sylvaneth Hero.
 * The charge must end within 1/2" of one of them.
 */
export function guardianTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitId[] {
  const out = new Set<UnitId>();
  for (const hero of unitsOf(state, unit.owner)) {
    if (hero.id === unit.id || !usable(scenario, hero)) continue;
    if (!hasKeyword(scenario, hero, 'SYLVANETH') || !hasKeyword(scenario, hero, 'HERO')) continue;
    for (const e of enemiesInCombat(scenario, state, hero)) out.add(e.id);
  }
  return [...out];
}

/** Whether Guardian Of The Glades may be declared now (before the charge roll). */
export function canGuardian(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    state.phase === 'charge' &&
    state.active === unit.owner &&
    canCharge(scenario, state, unit) &&
    guardianAvailable(scenario, state, unit)
  );
}

/**
 * Whether Guardian Of The Glades can be used on a charge of `unit`, in either player's turn: it is
 * unused this turn and an enemy unit it may end beside is within reach of the best roll.
 */
export function guardianAvailable(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (!usable(scenario, unit)) return false;
  if (!hasSylvanethAbility(scenario, unit, GUARDIAN_OF_THE_GLADES_ID)) return false;
  if (usedThisTurn(state, unit, GUARDIAN_OF_THE_GLADES_ID)) return false;
  const wanted = guardianTargets(scenario, state, unit);
  return enemiesWithin(scenario, state, unit, MAX_CHARGE_REACH + 2).some((e) =>
    wanted.includes(e.id),
  );
}

/**
 * While Guardian Of The Glades is on the unit, the only enemy units its charge may reach;
 * null when the unit has no such restriction. `roll` is the charge roll, once it is known.
 */
export function chargeRestriction(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  roll?: number,
): UnitId[] | null {
  // Arcane Predator: the Krondspine's charge with a third die must reach an enemy manifestation.
  const prey = arcanePredatorPrey(scenario, state, unit);
  if (prey) return prey;
  // Storm of Steel: a charge from combat must end in combat with the enemy target.
  const only = effectsOnUnit(state, unit.id).find((e) => typeof e.data?.chargeOnly === 'string');
  if (only) {
    const target = only.data!.chargeOnly as UnitId;
    // Fool's Cap: "if possible", so a roll that cannot reach that unit is not bound by it.
    const near = state.units[target];
    const free =
      only.data!.ifPossible === true &&
      (near?.status !== 'battlefield' ||
        (roll !== undefined && !unitsWithin(scenario, unit, near, roll + CHARGE_END_RANGE)));
    return free ? null : [target];
  }
  if (!effectsOnUnit(state, unit.id).some((e) => e.id === GUARDIAN_OF_THE_GLADES_ID)) return null;
  return guardianTargets(scenario, state, unit);
}

/** Merciless Ambush: "not in combat and has not used a Run or Retreat ability this turn". */
export function canMercilessAmbush(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (commandBlocker(scenario, state, unit.owner, 'mercilessAmbush', unit)) return false;
  if (!usable(scenario, unit) || !hasSylvanethAbility(scenario, unit, MERCILESS_AMBUSH_ID)) {
    return false;
  }
  if (unit.chargeDeclared || unit.charged) return false;
  if (unit.moved === 'run' || unit.moved === 'retreat') return false;
  if (inCombat(scenario, state, unit)) return false;
  if (!mayBeSetUpAgain(scenario, state, unit)) return false;
  if (overgrownTokenIds(scenario, state, unit.owner).length === 0) return false;
  return unitsOf(state, opponent(unit.owner)).some((e) => !isFactionTerrainUnit(scenario, e));
}

/** The activated abilities `unit` has in the movement phase. */
export function movementSetUpOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  const out: UnitOption[] = [];
  if (canShadowcreep(scenario, state, unit)) {
    out.push({
      t: 'ability',
      abilityId: SHADOWCREEP_ID,
      name: 'Shadowcreep',
      kind: 'activated',
      targets: [],
    });
  }
  const companions = realmrootCompanions(scenario, state, unit);
  if (companions) {
    out.push({
      t: 'ability',
      abilityId: REALMROOT_GUIDE_ID,
      name: 'Realmroot Guide',
      kind: 'activated',
      targets: [],
    });
    if (companions.length > 0) {
      out.push({
        t: 'ability',
        abilityId: REALMROOT_GUIDE_ID,
        name: 'Realmroot Guide with another unit',
        kind: 'activated',
        targets: companions,
      });
    }
  }
  return out;
}

/** The activated abilities and commands `unit` has in the charge phase. */
export function chargeSetUpOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  const out: UnitOption[] = [];
  if (canGuardian(scenario, state, unit)) {
    out.push({
      t: 'ability',
      abilityId: GUARDIAN_OF_THE_GLADES_ID,
      name: 'Guardian Of The Glades',
      kind: 'activated',
      targets: [],
    });
  }
  if (canMercilessAmbush(scenario, state, unit)) {
    out.push({ t: 'command', command: 'mercilessAmbush', cost: 1 });
  }
  return out;
}

// ─── Where a unit may be set up again ───────────────────────────────────────────

/**
 * Violations of the printed limits of the ability that is setting `unit` up again, on top of the
 * general ones (`checkMovePlacement` with the ability's gap from enemy units).
 */
export function relocateViolations(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  placement: Placement,
  relocate: Relocation,
): Violation[] {
  const list = placement.models.map((m) => ({
    i: m.i,
    fp: modelFootprint(scenario, unit, m.i, m),
  }));
  const fps = list.map((m) => m.fp);
  const out: Violation[] = [];
  const all = (): number[] => list.map((m) => m.i);
  switch (relocate.kind) {
    case 'huntmaster':
    case 'realmroot':
    case 'fade': {
      const outside = modelsOutsideOvergrowth(scenario, state, unit.owner, list);
      if (outside.length > 0) {
        out.push({
          code: 'OUTSIDE_TERRITORY',
          message: 'Must be set up wholly within your creeping overgrowth.',
          models: outside,
        });
      }
      break;
    }
    case 'shadowcreep':
      if (
        !terrainFeatures(scenario, state).some((f) =>
          whollyWithinFeature(scenario, f, fps, SHADOWCREEP_RANGE),
        )
      ) {
        out.push({
          code: 'TOO_FAR',
          message: 'Must be set up wholly within 3" of a terrain feature.',
          models: all(),
        });
      }
      break;
    case 'ambush': {
      const reach = relocate.reach ?? 0;
      const tokens = overgrownTokenIds(scenario, state, unit.owner);
      if (
        !terrainFeatures(scenario, state).some(
          (f) => tokens.includes(f.id) && whollyWithinFeature(scenario, f, fps, reach),
        )
      ) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${reach}" (your charge roll) of a terrain feature that has your overgrown token.`,
          models: all(),
        });
      }
      const enemies = unitsOf(state, opponent(unit.owner))
        .filter((e) => !isFactionTerrainUnit(scenario, e))
        .flatMap((e) => unitFootprints(scenario, e));
      const reaches = fps.some((fp) =>
        enemies.some((e) => !footprintGapAtLeast(fp, e, CHARGE_END_RANGE + DIST_EPS)),
      );
      if (!reaches) {
        out.push({
          code: 'NOT_IN_CHARGE_RANGE',
          message: 'Must be set up within ½" of an enemy unit.',
        });
      }
      break;
    }
    case 'rhythm': {
      const target = relocate.target ? state.units[relocate.target] : undefined;
      const targetFps =
        target && target.status === 'battlefield' ? unitFootprints(scenario, target) : [];
      if (!footprintsWithin(fps, targetFps, RHYTHM_RANGE)) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up within 1" of ${target?.name ?? 'the target'}.`,
          models: all(),
        });
      }
      break;
    }
    case 'sphere': {
      // The Sphere Celestial: within 1" of the other unit, or of the target point (I261).
      const target = relocate.target ? state.units[relocate.target] : undefined;
      const near = relocate.point
        ? [
            circlePolygon(
              relocate.point.x,
              relocate.point.y,
              Math.max(0.01, (relocate.reach ?? 1) - 1),
            ),
          ]
        : target && target.status === 'battlefield'
          ? unitFootprints(scenario, target).map((fp) => footprintPolygon(fp))
          : [];
      const ok = fps.some((fp) => near.some((poly) => footprintDistanceToPolygon(fp, poly) <= 1));
      if (!ok) {
        out.push({
          code: 'TOO_FAR',
          message: relocate.point
            ? 'Must be set up within 1" of the target point.'
            : `Must be set up within 1" of ${target?.name ?? 'the target'}.`,
          models: all(),
        });
      }
      break;
    }
    case 'haul': {
      // Hauled to War: within 1" of a point within 1" of the unit that moved and within 6" of the
      // terrain feature's old spot, so within 2" of the unit and 7" of that spot (I263).
      const mover = relocate.target ? state.units[relocate.target] : undefined;
      const moverPolys =
        mover && mover.status === 'battlefield'
          ? unitFootprints(scenario, mover).map((fp) => footprintPolygon(fp))
          : [];
      const nearMover = fps.some((fp) =>
        moverPolys.some((poly) => footprintDistanceToPolygon(fp, poly) <= HAUL_UNIT_RANGE),
      );
      const was = relocate.point;
      const nearOld =
        !!was &&
        fps.some(
          (fp) =>
            footprintDistanceToPolygon(fp, circlePolygon(was.x, was.y, footprintOuterRadius(fp))) <=
            HAUL_TERRAIN_RANGE,
        );
      if (!nearMover || !nearOld) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up within 2" of ${mover?.name ?? 'the unit'} and close to where it stood.`,
          models: all(),
        });
      }
      break;
    }
    case 'sally': {
      // Sally Forth: wholly within 6" of the Cogfort; in combat only within 1/2" of an enemy (I262).
      const fort = relocate.target ? state.units[relocate.target] : undefined;
      const fortFps = fort && fort.status === 'battlefield' ? unitFootprints(scenario, fort) : [];
      if (!fps.every((fp) => footprintWhollyWithin(fp, fortFps, SALLY_RANGE))) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${SALLY_RANGE}" of ${fort?.name ?? 'the Cogfort'}.`,
          models: all(),
        });
      }
      const enemies = unitsOf(state, opponent(unit.owner)).flatMap((e) =>
        unitFootprints(scenario, e),
      );
      if (
        footprintsWithin(fps, enemies, COMBAT_RANGE) &&
        !footprintsWithin(fps, enemies, SALLY_CHARGE_GAP)
      ) {
        out.push({
          code: 'TOO_CLOSE',
          message: 'In combat, it must be set up within 1/2" of an enemy unit.',
          models: all(),
        });
      }
      break;
    }
    case 'lariat': {
      // Shadow Lariat: set up again in combat with the Khainite Shadowstalkers (I179).
      const holder = relocate.target ? state.units[relocate.target] : undefined;
      const holderFps =
        holder && holder.status === 'battlefield' ? unitFootprints(scenario, holder) : [];
      // Horn Toss sets `reach`: within 1" of the Ogor Monster rather than in combat.
      const reach = relocate.reach ?? COMBAT_RANGE;
      if (!footprintsWithin(fps, holderFps, reach)) {
        out.push({
          code: 'TOO_FAR',
          message:
            relocate.reach === undefined
              ? `Must be set up in combat with ${holder?.name ?? 'the Shadowstalkers'}.`
              : `Must be set up within ${reach}" of ${holder?.name ?? 'the unit'}.`,
          models: all(),
        });
      }
      break;
    }
    case 'duel': {
      // Drawn by Blood: in combat with the enemy Hero, and with no other enemy unit.
      const foe = relocate.target ? state.units[relocate.target] : undefined;
      const foeFps = foe && foe.status === 'battlefield' ? unitFootprints(scenario, foe) : [];
      if (!footprintsWithin(fps, foeFps, COMBAT_RANGE)) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up in combat with ${foe?.name ?? 'the target'}.`,
          models: all(),
        });
      }
      const others = state.unitOrder
        .map((id) => state.units[id]!)
        .filter(
          (u) =>
            u.owner !== unit.owner &&
            u.status === 'battlefield' &&
            u.id !== relocate.target &&
            !isFactionTerrainUnit(scenario, u),
        );
      if (others.some((e) => footprintsWithin(fps, unitFootprints(scenario, e), COMBAT_RANGE))) {
        out.push({
          code: 'ENEMY_COMBAT_RANGE',
          message: 'Cannot be set up in combat with any other enemy unit.',
          models: all(),
        });
      }
      break;
    }
    case 'shadows': {
      // Strike from the Shadows: wholly within 6" of the friendly target and in combat (I206).
      const anchor = relocate.target ? state.units[relocate.target] : undefined;
      const anchorFps =
        anchor && anchor.status === 'battlefield' ? unitFootprints(scenario, anchor) : [];
      if (!fps.every((fp) => footprintWhollyWithin(fp, anchorFps, STRIKE_FROM_SHADOWS_RANGE))) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${STRIKE_FROM_SHADOWS_RANGE}" of ${anchor?.name ?? 'the target'}.`,
          models: all(),
        });
      }
      const enemies = state.unitOrder
        .map((id) => state.units[id]!)
        .filter((u) => u.owner !== unit.owner && u.status === 'battlefield');
      if (!enemies.some((e) => footprintsWithin(fps, unitFootprints(scenario, e), COMBAT_RANGE))) {
        out.push({ code: 'TOO_FAR', message: 'Must be set up in combat.', models: all() });
      }
      const near = relocate.enemyReach;
      if (
        near !== undefined &&
        !enemies.some((e) => footprintsWithin(fps, unitFootprints(scenario, e), near))
      ) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up within ${near}" of an enemy unit.`,
          models: all(),
        });
      }
      break;
    }
    case 'wrath': {
      // Wrath of the Thaumaturge: within 1" of the friendly target and in combat.
      const anchor = relocate.target ? state.units[relocate.target] : undefined;
      const anchorFps =
        anchor && anchor.status === 'battlefield' ? unitFootprints(scenario, anchor) : [];
      const reach = relocate.reach ?? 1;
      if (!footprintsWithin(fps, anchorFps, reach)) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up within ${reach}" of ${anchor?.name ?? 'the target'}.`,
          models: all(),
        });
      }
      const enemies = state.unitOrder
        .map((id) => state.units[id]!)
        .filter((u) => u.owner !== unit.owner && u.status === 'battlefield');
      if (!enemies.some((e) => footprintsWithin(fps, unitFootprints(scenario, e), COMBAT_RANGE))) {
        out.push({ code: 'TOO_FAR', message: 'Must be set up in combat.', models: all() });
      }
      break;
    }
    case 'emerge': {
      // Emerge from the Shadows: Callis and Toll wholly within 6" of Toll's Companions (I245).
      const anchor = relocate.target ? state.units[relocate.target] : undefined;
      const anchorFps =
        anchor && anchor.status === 'battlefield' ? unitFootprints(scenario, anchor) : [];
      const range = relocate.reach ?? EMERGE_RANGE;
      if (!fps.every((fp) => footprintWhollyWithin(fp, anchorFps, range))) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${range}" of ${anchor?.name ?? 'the target'}.`,
          models: all(),
        });
      } else if (relocate.mutual && !anchorFps.every((a) => footprintWhollyWithin(a, fps, range))) {
        // Passage Through the Underworlds: wholly within 6" of each other.
        out.push({
          code: 'TOO_FAR',
          message: `${anchor!.name} must be wholly within ${range}" of it too.`,
          models: all(),
        });
      }
      break;
    }
    case 'edge': {
      // Prepared Arrival: wholly within 9" of a battlefield edge (I246).
      const range = relocate.reach ?? EMERGE_GAP;
      const strips = edgeStrips(scenario, range);
      if (!strips.some((strip) => fps.every((fp) => footprintInsidePolygon(fp, strip)))) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${range}" of a battlefield edge.`,
          models: all(),
        });
      }
      break;
    }
    case 'jaws': {
      // Closing the Jaws: wholly within 9" of a battlefield edge and of the Beastclaw Hero (I302).
      const range = relocate.reach ?? EMERGE_GAP;
      const strips = edgeStrips(scenario, range);
      const hero = relocate.target ? state.units[relocate.target] : undefined;
      const heroFps = hero && hero.status === 'battlefield' ? unitFootprints(scenario, hero) : [];
      const nearEdge = strips.some((strip) => fps.every((fp) => footprintInsidePolygon(fp, strip)));
      const nearHero = fps.every((fp) => footprintWhollyWithin(fp, heroFps, range));
      if (!nearEdge || !nearHero) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${range}" of a battlefield edge and of ${hero?.name ?? 'the Hero'}.`,
          models: all(),
        });
      }
      break;
    }
    case 'eldritch': {
      // Eldritch Hunters: the 3" from Wizards and Priests is the frame's own gap.
      const near = unitsOf(state, opponent(unit.owner)).filter(
        (e) =>
          e.status === 'battlefield' &&
          !isFactionTerrainUnit(scenario, e) &&
          !hasKeyword(scenario, e, 'WIZARD') &&
          !hasKeyword(scenario, e, 'PRIEST'),
      );
      const others = near.flatMap((e) => unitFootprints(scenario, e));
      const close = list
        .filter((m) => others.some((o) => footprintGap(m.fp, o) <= ELDRITCH_FAR_GAP + DIST_EPS))
        .map((m) => m.i);
      if (close.length > 0) {
        out.push({
          code: 'ENEMY_COMBAT_RANGE',
          message:
            'Must be set up more than 9" from all enemy units that are not Wizards or Priests.',
          models: close,
        });
      }
      break;
    }
    case 'maw': {
      // Step Away from the Maw: wholly within 3" of the Mawpit, from where it stands or stood
      // (a demolished Mawpit's models keep their place) (I305).
      const maw = relocate.target ? state.units[relocate.target] : undefined;
      const range = relocate.reach ?? COMBAT_RANGE;
      const mawFps = maw ? maw.models.map((_, i) => modelFootprint(scenario, maw, i)) : [];
      if (!fps.every((fp) => footprintWhollyWithin(fp, mawFps, range))) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${range}" of ${maw?.name ?? 'the Mawpit'}.`,
          models: all(),
        });
      }
      break;
    }
    case 'frosts': {
      // Through the Frosts: wholly within 3" of a terrain feature (I322).
      const range = relocate.reach ?? SHADOWCREEP_RANGE;
      if (
        !terrainFeatures(scenario, state).some((f) => whollyWithinFeature(scenario, f, fps, range))
      ) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${range}" of a terrain feature.`,
          models: all(),
        });
      }
      // Inghilde, Our Light in the Darkness: the 2 targets within 3" of each other.
      const other = relocate.near ? state.units[relocate.near.unit] : undefined;
      if (
        relocate.near &&
        other?.status === 'battlefield' &&
        !footprintsWithin(fps, unitFootprints(scenario, other), relocate.near.range)
      ) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up within ${relocate.near.range}" of ${other.name}.`,
          models: all(),
        });
      }
      break;
    }
    case 'terrainSetUp': {
      // Silver Simulacrum and Sorcerous Duplication (I505): a faction terrain feature set up.
      out.push(...terrainSetUpViolations(scenario, state, unit, fps, relocate, all()));
      break;
    }
    case 'corner': {
      // The Four Corners of the Realms: wholly within 9" of a battlefield corner (I248).
      const range = relocate.reach ?? 9;
      const regions = cornerRegions(scenario, range);
      if (!regions.some((r) => fps.every((fp) => footprintInsidePolygon(fp, r)))) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${range}" of a battlefield corner.`,
          models: all(),
        });
      }
      break;
    }
    case 'traverse': {
      // Traverse the Tides of Death: within 3" of Lauchon and not in combat (I216).
      const lauchon = relocate.target ? state.units[relocate.target] : undefined;
      const lauchonFps =
        lauchon && lauchon.status === 'battlefield' ? unitFootprints(scenario, lauchon) : [];
      if (!footprintsWithin(fps, lauchonFps, TRAVERSE_RANGE)) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up within ${TRAVERSE_RANGE}" of ${lauchon?.name ?? 'Lauchon'}.`,
          models: all(),
        });
      }
      const enemies = unitsOf(state, opponent(unit.owner)).flatMap((e) =>
        unitFootprints(scenario, e),
      );
      if (footprintsWithin(fps, enemies, COMBAT_RANGE)) {
        out.push({ code: 'TOO_CLOSE', message: 'Cannot be set up in combat.', models: all() });
      }
      break;
    }
    case 'translocation': {
      // Phantasmal Translocation: one part moves, wholly within 9" of the other, more than 3"
      // from all enemy units (I218).
      const moved = list.filter((m) => {
        const was = unit.models[m.i]!;
        const now = placement.models.find((p) => p.i === m.i)!;
        return Math.hypot(now.x - was.x, now.y - was.y) > DIST_EPS;
      });
      if (moved.length > 1) {
        out.push({
          code: 'TOO_FAR',
          message: 'Only one part can be set up again.',
          models: moved.map((m) => m.i),
        });
        break;
      }
      const part = moved[0];
      if (!part) break;
      const others = list.filter((m) => m.i !== part.i).map((m) => m.fp);
      if (!footprintWhollyWithin(part.fp, others, TRANSLOCATION_RANGE)) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${TRANSLOCATION_RANGE}" of the other part.`,
          models: [part.i],
        });
      }
      const enemies = unitsOf(state, opponent(unit.owner)).flatMap((e) =>
        unitFootprints(scenario, e),
      );
      if (!relocate.nearEnemies && footprintsWithin([part.fp], enemies, TRANSLOCATION_GAP)) {
        out.push({
          code: 'ENEMY_COMBAT_RANGE',
          message: `Must be set up more than ${TRANSLOCATION_GAP}" from all enemy units.`,
          models: [part.i],
        });
      }
      break;
    }
    case 'deathlyPassage': {
      // Deathly Passage: wholly within 6" of the other part of the Bridge (I219).
      const bridge = relocate.target ? state.units[relocate.target] : undefined;
      const model = bridge?.models[relocate.part ?? 0];
      const anchorFp =
        bridge && bridge.status === 'battlefield' && model && model.alive
          ? [modelFootprint(scenario, bridge, relocate.part ?? 0)]
          : [];
      if (!fps.every((fp) => footprintWhollyWithin(fp, anchorFp, DEATHLY_PASSAGE_RANGE))) {
        out.push({
          code: 'TOO_FAR',
          message: `Must be set up wholly within ${DEATHLY_PASSAGE_RANGE}" of the other part of the Soulscream Bridge.`,
          models: all(),
        });
      }
      break;
    }
    case 'tunnel': {
      const allowed = relocate.allowedTerrains ?? [];
      const destinations = scenario.battlefield.terrain
        .filter((t) => allowed.includes(t.id))
        .map((t) => ({ id: t.id, name: t.name, polygon: t.polygon }));
      if (!destinations.some((f) => whollyWithinFeature(scenario, f, fps, TUNNEL_RANGE))) {
        out.push({
          code: 'TOO_FAR',
          message:
            'Must be set up wholly within 6" of a different terrain feature with a hidden passage token.',
          models: all(),
        });
      }
      break;
    }
  }
  return out;
}

/** The Iron Heart of Khaine: more than 9" from all enemy units. */
export const IRON_HEART_GAP = 9;
/** Strike from the Shadows: wholly within this of the friendly target. */
export const STRIKE_FROM_SHADOWS_RANGE = 6;

/** Shadow Leap: more than 9" from all enemy units. */
export const SHADOW_LEAP_GAP = 9;

/** Emerge from the Shadows: wholly within this of Toll's Companions, more than 9" from enemies. */
export const EMERGE_RANGE = 6;
export const EMERGE_GAP = 9;
/** Sally Forth: wholly within 6" of the Cogfort; in combat, within 1/2" of an enemy unit. */
export const SALLY_RANGE = 6;
export const SALLY_CHARGE_GAP = 0.5;
/** Hauled to War: within 2" of the unit, and its point within 6" of the old spot. */
export const HAUL_UNIT_RANGE = 2;
export const HAUL_TERRAIN_RANGE = 7;

/** The limits of a `terrainSetUp` relocation (see `Relocation`). */
function terrainSetUpViolations(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  fps: Footprint[],
  relocate: Relocation,
  models: number[],
): Violation[] {
  const out: Violation[] = [];
  if (relocate.ownTerritory) {
    const own = scenario.battlefield.territories[scenario.sides[unit.owner]];
    if (!fps.every((fp) => own.some((poly) => footprintInsidePolygon(fp, poly)))) {
      out.push({
        code: 'OUTSIDE_TERRITORY',
        message: 'Must be set up wholly within your territory.',
        models,
      });
    }
  }
  if (relocate.outsideEnemyTerritory) {
    const enemy = scenario.battlefield.territories[scenario.sides[opponent(unit.owner)]];
    if (!fps.every((fp) => enemy.every((poly) => footprintDistanceToPolygon(fp, poly) > 0))) {
      out.push({
        code: 'OUTSIDE_TERRITORY',
        message: 'Must be set up wholly outside enemy territory.',
        models,
      });
    }
  }
  const standing = (ids: readonly UnitId[]): UnitState[] =>
    ids.flatMap((id) => (state.units[id]?.status === 'battlefield' ? [state.units[id]!] : []));
  if (relocate.apart) {
    const { units, range } = relocate.apart;
    for (const other of standing(units)) {
      if (other.id === unit.id) continue;
      if (footprintsWithin(fps, unitFootprints(scenario, other), range)) {
        out.push({
          code: 'OVERLAP',
          message: `Must be set up more than ${range}" from ${other.name}.`,
          models,
        });
        break;
      }
    }
  }
  if (relocate.nearAny) {
    const { units, range } = relocate.nearAny;
    if (!standing(units).some((u) => footprintsWithin(fps, unitFootprints(scenario, u), range))) {
      out.push({
        code: 'TOO_FAR',
        message: `Must be set up within ${range}" of a friendly unit.`,
        models,
      });
    }
  }
  const anchor = relocate.target ? state.units[relocate.target] : undefined;
  if (anchor && relocate.reach !== undefined) {
    const anchorFps = anchor.models.map((_, i) => modelFootprint(scenario, anchor, i));
    if (!fps.every((fp) => footprintWhollyWithin(fp, anchorFps, relocate.reach!))) {
      out.push({
        code: 'TOO_FAR',
        message: `Must be set up wholly within ${relocate.reach}" of ${anchor.name}.`,
        models,
      });
    }
  }
  const terrainGap = relocate.terrainGap ?? 0;
  const nearTerrain = terrainFeatures(scenario, state).some((f) => {
    if (f.unit) {
      if (f.unit.id === unit.id) return false;
      const others = unitFootprints(scenario, f.unit);
      return fps.some((fp) => others.some((o) => footprintGap(fp, o) <= terrainGap + DIST_EPS));
    }
    return fps.some((fp) => footprintDistanceToPolygon(fp, f.polygon!) <= terrainGap + DIST_EPS);
  });
  if (nearTerrain) {
    out.push({
      code: 'OVERLAP',
      message: `Must be set up more than ${terrainGap}" from all other terrain features.`,
      models,
    });
  }
  const objectiveGap = relocate.objectiveGap ?? 0;
  const nearObjective = activeObjectives(scenario, state).some((o) =>
    fps.some(
      (fp) =>
        footprintGap(fp, { kind: 'circle', cx: o.x, cy: o.y, r: 0 }) <= objectiveGap + DIST_EPS,
    ),
  );
  if (nearObjective) {
    out.push({
      code: 'OVERLAP',
      message: `Must be set up more than ${objectiveGap}" from all objectives.`,
      models,
    });
  }
  return out;
}

/** The gap from enemy units a set-up of this kind needs ("more than X\""). */
export function relocateGap(kind: Relocation['kind']): number {
  switch (kind) {
    case 'huntmaster':
      return HUNTMASTER_GAP;
    case 'shadowcreep':
    case 'realmroot':
    case 'fade':
      return OVERGROWTH_SET_UP_GAP;
    case 'eldritch':
      return ELDRITCH_NEAR_GAP;
    case 'chameleon':
      return CHAMELEON_GAP;
    case 'tunnel':
      return TUNNEL_GAP;
    case 'ironHeart':
      return IRON_HEART_GAP;
    case 'shadowLeap':
      return SHADOW_LEAP_GAP;
    case 'emerge':
    case 'edge':
    case 'jaws':
    case 'frosts':
      return EMERGE_GAP;
    case 'maw':
      return COMBAT_RANGE;
    case 'corner':
      return 3;
    case 'deathlyPassage':
      return DEATHLY_PASSAGE_GAP;
    default:
      return 0;
  }
}
