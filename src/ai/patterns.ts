/**
 * The remaining Seraphon game-plan patterns (M5z; the Seraphon research in `docs/research`, I127, I148),
 * each behind its own switch in `NpcConfig.features` (off by default, so the baseline and the
 * shipped champion are unchanged):
 *
 * - `engineScreen`: faction terrain with Fierce Guardians (the Realmshaper Engine) is deployed
 *   in front of the home objective, between it and the board centre (pattern 2).
 * - `purpleSunBackfield`: a summoned Purple Sun of Shyish (End Given Form) is set up where it
 *   takes the most landing room from enemy set-ups in its own territory, when the enemy can set
 *   up mid-battle (pattern 3).
 * - `burningHeroes`: for Burning for Vengeance "Quick Pursuit", support heroes are offered a run
 *   to just within 12" of the fugitive, staying out of combat (pattern 11).
 * - `sacrificialPins`: a cheap melee unit charges the enemy hammer when that hammer threatens a
 *   more valuable friend, to pin it in combat (rule of thumb 9).
 *
 * Every behaviour is keyed by ability id or keyword, never by list. Pure: no DOM, React, clock or
 * `Math.random`; never reads `state.rng` and never mutates `state`.
 */
import {
  aliveCount,
  COMBAT_RANGE,
  currentPlacement,
  expectedAttacks,
  expectedDamage,
  facingTowards,
  formPlacement,
  hasKeyword,
  inCombat,
  opponent,
  profileOf,
  shiftPlacement,
  unitCentre,
  unitDistance,
  unitsOf,
  type Engine,
  type GameState,
  type Placement,
  type PlayerId,
  type Scenario,
  type UnitState,
} from '../engine/index.js';
import { diceMean } from '../data/profile.js';
import { abilitiesOf } from '../engine/abilities/effects.js';
import { CHAMELEON_AMBUSH_ID } from '../engine/abilities/seraphon.js';
import {
  HUNTMASTERS_STRIKE_ID,
  REALMROOT_GUIDE_ID,
  SHADOWCREEP_ID,
} from '../engine/abilities/sylvaneth.js';
import { checkDeployPlacement } from '../engine/deployment.js';
import { FIERCE_GUARDIANS_ID } from '../engine/factionTerrainActive.js';
import { END_GIVEN_FORM_ID } from '../engine/sweep.js';
import { baseFootprint, footprintOuterRadius, pointInPolygon } from '../geom/index.js';
import { contestedObjective } from '../rules/core/objectives.js';
import type { NpcConfig } from './params/schema.js';

/** The M5z switches. */
export interface PatternOpts {
  /** Deploy the Realmshaper Engine in front of the home objective. */
  engineScreen?: boolean;
  /** Set up Purple Sun where it denies the most landing room in own territory. */
  purpleSunBackfield?: boolean;
  /** Offer support heroes a Quick Pursuit spot within 12" of the fugitive. */
  burningHeroes?: boolean;
  /** Pin the enemy hammer with a cheap unit's charge. */
  sacrificialPins?: boolean;
}

export function patternOpts(config?: NpcConfig): PatternOpts {
  if (!config) return {};
  const f = config.features;
  const out: PatternOpts = {};
  if (f.engineScreen) out.engineScreen = true;
  if (f.purpleSunBackfield) out.purpleSunBackfield = true;
  if (f.burningHeroes) out.burningHeroes = true;
  if (f.sacrificialPins) out.sacrificialPins = true;
  return out;
}

// ─── Realmshaper Engine in front of the home objective ─────────────────────────

/** The outer radius of `unit` once formed, from its bases (it may still be in reserve). */
function formedRadius(scenario: Scenario, unit: UnitState): number {
  const profile = profileOf(scenario, unit);
  const p = formPlacement(scenario, unit, { x: 0, y: 0 }, 0);
  let r = 0;
  for (const m of p.models) {
    const fp = baseFootprint(profile.models[m.i]!.base, 0, 0, m.rot);
    r = Math.max(r, Math.hypot(m.x, m.y) + footprintOuterRadius(fp));
  }
  return r;
}

/**
 * A deployment placement for faction terrain with Fierce Guardians, just in front of the home
 * objective nearest the board centre (towards the centre), so its +1 to hit covers the objective
 * and it stands in the path to it. Null for other units, with no home objective, or no legal spot.
 */
export function engineScreenPlacement(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): Placement | null {
  const profile = profileOf(scenario, unit);
  if (!profile.isFactionTerrain) return null;
  if (!abilitiesOf(scenario, unit).some((a) => a.id === FIERCE_GUARDIANS_ID)) return null;
  const { battlefield } = scenario;
  const own = battlefield.territories[scenario.sides[unit.owner]];
  const centre = { x: battlefield.width / 2, y: battlefield.height / 2 };
  const home = battlefield.objectives
    .filter((o) => own.some((poly) => pointInPolygon([o.x, o.y], poly)))
    .sort(
      (a, b) =>
        Math.hypot(a.x - centre.x, a.y - centre.y) - Math.hypot(b.x - centre.x, b.y - centre.y),
    )[0];
  if (!home) return null;
  const len = Math.hypot(centre.x - home.x, centre.y - home.y);
  if (len < 1) return null;
  const ux = (centre.x - home.x) / len;
  const uy = (centre.y - home.y) / len;
  const r = formedRadius(scenario, unit);
  const facing = facingTowards(home, centre);
  for (const gap of [0.5, 1.5, 3, 4.5, 6]) {
    const ahead = home.radius + r + gap;
    for (const lat of [0, 2, -2, 4, -4]) {
      const x = home.x + ux * ahead - uy * lat;
      const y = home.y + uy * ahead + ux * lat;
      for (const turn of [0, 90]) {
        const p = formPlacement(scenario, unit, { x, y }, facing + turn);
        if (checkDeployPlacement(scenario, state, unit, p).length === 0) return p;
      }
    }
  }
  return null;
}

// ─── Purple Sun in the backfield ───────────────────────────────────────────────

/** Abilities that set a unit up mid-battle more than some distance from enemy units. */
const SET_UP_IDS: readonly string[] = [
  SHADOWCREEP_ID,
  REALMROOT_GUIDE_ID,
  HUNTMASTERS_STRIKE_ID,
  CHAMELEON_AMBUSH_ID,
];
/** Mid-battle set-ups must be more than this from enemy units (Shadowcreep, Chameleon Ambush). */
const LANDING_GAP = 9;
/** Grid step for counting landing room, in inches. */
const LANDING_STEP = 2;

/** True when `player`'s enemy can set a unit up mid-battle (in reserve, or a set-up ability). */
export function enemyCanLand(scenario: Scenario, state: GameState, player: PlayerId): boolean {
  const opp = opponent(player);
  return state.unitOrder.some((id) => {
    const u = state.units[id]!;
    if (u.owner !== opp || u.status === 'destroyed') return false;
    if (u.status === 'reserve' && !profileOf(scenario, u).isFactionTerrain) return true;
    if (u.status !== 'battlefield') return false;
    return abilitiesOf(scenario, u).some((a) => SET_UP_IDS.includes(a.id));
  });
}

/** Grid points in `player`'s territory that are more than 9" from every friendly unit but `skip`. */
function landingRoom(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  skip: string,
): { x: number; y: number }[] {
  const { battlefield } = scenario;
  const own = battlefield.territories[scenario.sides[player]];
  const friends = unitsOf(state, player).filter((u) => u.id !== skip && u.status === 'battlefield');
  const bounds = friends.map((u) => {
    const c = unitCentre(u);
    let r = 0;
    for (const m of u.models) if (m.alive) r = Math.max(r, Math.hypot(m.x - c.x, m.y - c.y));
    return { c, r: r + 1 };
  });
  const out: { x: number; y: number }[] = [];
  for (let x = 1; x < battlefield.width; x += LANDING_STEP) {
    for (let y = 1; y < battlefield.height; y += LANDING_STEP) {
      if (!own.some((poly) => pointInPolygon([x, y], poly))) continue;
      if (bounds.some((b) => Math.hypot(x - b.c.x, y - b.c.y) - b.r <= LANDING_GAP)) continue;
      out.push({ x, y });
    }
  }
  return out;
}

/**
 * For a summon placement of a Purple Sun (End Given Form) whose enemy can set up mid-battle: the
 * legal spot that brings the most open landing room in its own territory within 9", if it beats
 * the engine's suggested spot. Null to keep the suggested spot.
 */
export function purpleSunPlacement(
  engine: Engine,
  state: GameState,
  unit: UnitState,
): Placement | null {
  const { scenario } = engine;
  if (!abilitiesOf(scenario, unit).some((a) => a.id === END_GIVEN_FORM_ID)) return null;
  if (!enemyCanLand(scenario, state, unit.owner)) return null;
  const room = landingRoom(scenario, state, unit.owner, unit.id);
  if (room.length === 0) return null;
  const base = currentPlacement(unit);
  const c = unitCentre(unit);
  const score = (x: number, y: number): number =>
    room.filter((p) => Math.hypot(p.x - x, p.y - y) <= LANDING_GAP).length;
  let best: Placement | null = null;
  let bestScore = score(c.x, c.y);
  const own = scenario.battlefield.territories[scenario.sides[unit.owner]];
  for (let dx = -24; dx <= 24; dx += 2) {
    for (let dy = -24; dy <= 24; dy += 2) {
      const x = c.x + dx;
      const y = c.y + dy;
      if (!own.some((poly) => pointInPolygon([x, y], poly))) continue;
      const s = score(x, y);
      if (s <= bestScore) continue;
      const p = shiftPlacement(base, dx, dy);
      if (engine.checkPlacement(state, p).length > 0) continue;
      best = p;
      bestScore = s;
    }
  }
  return best;
}

// ─── Burning for Vengeance: support heroes near the fugitive ───────────────────

/** Quick Pursuit counts units within 12" of the fugitive; a spot this far out still counts. */
export const PURSUIT_SPOT = 11;

// ─── Sacrificial pins ──────────────────────────────────────────────────────────

/** Expected melee damage of `unit` against a 4+ save with no ward. */
export function meleeOutput(scenario: Scenario, unit: UnitState): number {
  const p = profileOf(scenario, unit);
  const n = aliveCount(unit);
  if (n === 0) return 0;
  const champions = unit.models.filter((m, i) => m.alive && p.models[i]?.champion).length;
  let total = 0;
  for (const w of p.weapons) {
    if (w.kind !== 'melee') continue;
    total += expectedDamage(w, expectedAttacks(w, n, champions), { save: 4, ward: null }).total;
  }
  return total;
}

function rangedHeavy(scenario: Scenario, unit: UnitState): boolean {
  const weapons = profileOf(scenario, unit).weapons;
  const out = (kind: 'melee' | 'ranged'): number =>
    weapons
      .filter((w) => w.kind === kind)
      .reduce((n, w) => n + diceMean(w.attacks) * diceMean(w.damage), 0);
  return out('ranged') > out('melee');
}

/** A cheap unit's points may be at most this share of the hammer's. */
export const PIN_SHARE = 0.4;
/** A hammer deals at least this much expected melee damage (vs 4+). */
export const PIN_HAMMER_OUTPUT = 8;
/** The average charge reach used by the baseline (`CHARGE_GAP` in `baseline.ts`). */
const PIN_CHARGE_GAP = 7.5;

/** The enemy hammer: the enemy unit out of combat with the most melee output, if big enough. */
export function enemyHammer(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | null {
  let best: UnitState | null = null;
  let bestOut = PIN_HAMMER_OUTPUT;
  for (const e of unitsOf(state, opponent(player))) {
    const p = profileOf(scenario, e);
    if (e.status !== 'battlefield' || e.isManifestation || p.isFactionTerrain) continue;
    if (inCombat(scenario, state, e)) continue;
    const out = meleeOutput(scenario, e);
    if (out >= bestOut) {
      best = e;
      bestOut = out;
    }
  }
  return best;
}

/**
 * The enemy hammer `unit` should pin with a charge, or null: `unit` is a non-Hero, non-Monster
 * melee unit worth at most 40% of the hammer, not in combat and not contesting an objective; the
 * hammer is out of combat, within 7.5" of `unit`, and within its move plus 7.5" of a friendly
 * unit worth more than `unit` (so it threatens that friend or the friend's job).
 */
export function pinTarget(engine: Engine, state: GameState, unit: UnitState): UnitState | null {
  const { scenario } = engine;
  const p = profileOf(scenario, unit);
  if (unit.isManifestation || p.isFactionTerrain || unit.status !== 'battlefield') return null;
  if (hasKeyword(scenario, unit, 'HERO') || hasKeyword(scenario, unit, 'MONSTER')) return null;
  if (rangedHeavy(scenario, unit)) return null;
  if (inCombat(scenario, state, unit)) return null;
  if (unit.models.some((m, i) => m.alive && contestedObjective(scenario, unit, i, state))) {
    return null;
  }
  const hammer = enemyHammer(scenario, state, unit.owner);
  if (!hammer) return null;
  const hp = profileOf(scenario, hammer);
  if (p.points > PIN_SHARE * hp.points) return null;
  if (unitDistance(scenario, unit, hammer) > PIN_CHARGE_GAP) return null;
  const reach = hp.move + PIN_CHARGE_GAP + COMBAT_RANGE;
  const guards = unitsOf(state, unit.owner).some((f) => {
    if (f.id === unit.id || f.status !== 'battlefield' || f.isManifestation) return false;
    const fp = profileOf(scenario, f);
    if (fp.isFactionTerrain || fp.points <= p.points) return false;
    return unitDistance(scenario, f, hammer) <= reach;
  });
  return guards ? hammer : null;
}

/** The pin charge for `player`, if a unit that can charge has a hammer to pin. */
export function pinCharge(
  engine: Engine,
  state: GameState,
  player: PlayerId,
): { t: 'charge'; unit: string } | null {
  for (const u of unitsOf(state, player)) {
    if (!engine.unitOptions(state, u.id).some((o) => o.t === 'charge')) continue;
    if (pinTarget(engine, state, u)) return { t: 'charge', unit: u.id };
  }
  return null;
}
