/**
 * The NPC's use of the Seraphon activated abilities (R12, I108): Scry the Stars, Star-venom and
 * Celestial Conduit are used only when they help its plan to win, judged by cheap distance and
 * objective checks (no dice, no simulation, so the 1200 ms per-game budget is untouched).
 *
 * M5t adds the Asterism choice (Quetzl the Preserver while defending objectives) and the Skinks'
 * shots at the melee unit Star-venom is worth using on. The rest of the Seraphon game plan is in
 * `seraphonPlan.ts` (movement and charges) and `seraphonMagic.ts` (spells and unbinds).
 */
import { activeObjectives } from '../rules/core/objectives.js';
import { controlScores } from '../engine/index.js';
import { getAbility } from '../engine/abilities/effects.js';
import { COATL_CASTING_VALUE } from '../engine/seraphonActive.js';
import {
  hasKeyword,
  profileOf,
  unitCentre,
  unitDistance,
  unitWhollyWithin,
  unitsOf,
  isFactionTerrainUnit,
} from '../engine/query.js';
import type {
  Allocation,
  Engine,
  GameState,
  PlayerId,
  Scenario,
  UnitId,
  UnitState,
} from '../engine/types.js';
import { STAR_VENOM_ID } from '../engine/abilities/seraphon.js';
import { pointStrictlyInPolygon } from '../geom/polygon.js';
import { friendlyTerritories } from '../rules/core/tactics/shared.js';
import { supremeCastBonus } from '../rules/factions/kroak.js';
import { isCoreSeraphonArmy, npcAsterism } from '../rules/factions/seraphon.js';

/** An enemy this close (edge to edge) can reach the unit next turn: a move, or a charge. */
const THREAT_RANGE = 14;
/** Star-venom is worth it against a unit that can fight a friendly unit this close. */
const VENOM_RANGE = 12;
/** An objective this close to a unit may be contested by the end of the turn. */
const OBJECTIVE_REACH = 12;

const enemiesOf = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player === 0 ? 1 : 0).filter(
    (e) => e.status === 'battlefield' && !isFactionTerrainUnit(scenario, e),
  );

/** A friendly unit with an enemy within reach of it next turn. */
function exposed(scenario: Scenario, unit: UnitState, enemies: readonly UnitState[]): boolean {
  return enemies.some((e) => unitDistance(scenario, unit, e) <= THREAT_RANGE);
}

/** Scry the Stars: from round 2 (the dice are the round number), when a unit it can ward is exposed. */
export function npcScryWorthUsing(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  candidates: readonly UnitId[],
): boolean {
  if (state.round < 2) return false;
  const enemies = enemiesOf(scenario, state, player);
  return candidates.some((id) => exposed(scenario, state.units[id]!, enemies));
}

/** The units to ward, exposed ones first, the most valuable first (ties: unit id). */
export function npcScryPicks(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  units: readonly UnitId[],
  max: number,
): UnitId[] {
  const enemies = enemiesOf(scenario, state, player);
  const rank = (id: UnitId): number => {
    const u = state.units[id]!;
    return (exposed(scenario, u, enemies) ? 10000 : 0) + profileOf(scenario, u).points;
  };
  return [...units].sort((a, b) => rank(b) - rank(a) || (a < b ? -1 : 1)).slice(0, max);
}

/**
 * Star-venom: the target worth the most points that has a melee attack and can fight a friendly
 * unit (one within 12"); null when none does, and then the NPC keeps the ability.
 */
export function npcStarVenomTarget(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  targets: readonly UnitId[],
): UnitId | null {
  const mine = unitsOf(state, unit.owner).filter(
    (u) => u.status === 'battlefield' && !isFactionTerrainUnit(scenario, u),
  );
  let best: UnitId | null = null;
  let bestPoints = -Infinity;
  for (const id of targets) {
    const t = state.units[id]!;
    const profile = profileOf(scenario, t);
    if (!profile.weapons.some((w) => w.kind === 'melee')) continue;
    if (!mine.some((u) => unitDistance(scenario, t, u) <= VENOM_RANGE)) continue;
    if (profile.points > bestPoints) {
      best = id;
      bestPoints = profile.points;
    }
  }
  return best;
}

/**
 * Celestial Conduit adds 3 to the control scores of friendly Seraphon units wholly within 12" of
 * the Bearer: worth a reaction when one of them (the Bearer included) is within reach of an
 * objective its army does not hold.
 */
export function npcConduitHelps(scenario: Scenario, state: GameState, bearer: UnitState): boolean {
  if (!isCoreSeraphonArmy(scenario, bearer.owner)) return false;
  const scores = controlScores(scenario, state);
  const wanted = activeObjectives(scenario, state).filter((o) => {
    const controller = state.objectives.find((x) => x.id === o.id)?.controller ?? null;
    const [a, b] = scores.get(o.id) ?? [0, 0];
    return controller !== bearer.owner || (bearer.owner === 0 ? a : b) === 0;
  });
  if (wanted.length === 0) return false;
  return unitsOf(state, bearer.owner).some((u) => {
    if (u.status !== 'battlefield' || !hasKeyword(scenario, u, 'SERAPHON')) return false;
    if (isFactionTerrainUnit(scenario, u)) return false;
    if (u.id !== bearer.id && !unitWhollyWithin(scenario, bearer, u, 12)) return false;
    const c = unitCentre(u);
    return wanted.some((o) => Math.hypot(o.x - c.x, o.y - c.y) <= OBJECTIVE_REACH + o.radius);
  });
}

/** P(sum of `n` dice >= x), exact by counting. */
function diceChance(n: number, x: number): number {
  let counts = new Map<number, number>([[0, 1]]);
  for (let i = 0; i < n; i++) {
    const next = new Map<number, number>();
    for (const [sum, c] of counts) {
      for (let d = 1; d <= 6; d++) next.set(sum + d, (next.get(sum + d) ?? 0) + c);
    }
    counts = next;
  }
  let hit = 0;
  for (const [sum, c] of counts) if (sum >= x) hit += c;
  return hit / 6 ** n;
}

/**
 * Coatl Familiar (once per battle) sets the casting roll to an unmodifiable 7 (D1): used only when
 * that succeeds (a casting value of 7 or less) and the caster's own 2D6 plus `bonus` would pass
 * under 60% of the time. `castingValue` is the spell's printed value.
 */
export function npcCoatlHelps(castingValue: number, bonus = 0): boolean {
  return castingValue <= COATL_CASTING_VALUE && diceChance(2, castingValue - bonus) < 0.6;
}

/** The casting value of the spell declared under the reaction being decided, if there is one. */
export function declaredCastingValue(state: GameState): number | null {
  for (let i = state.stack.length - 1; i >= 0; i--) {
    const f = state.stack[i]!;
    if (f.t === 'castReact') return getAbility(f.action.abilityId)?.castingValue ?? 6;
  }
  return null;
}

/** Coatl Familiar on the spell declared under the reaction being decided: worth using? */
export function npcCoatlWorthUsing(scenario: Scenario, state: GameState): boolean {
  const cv = declaredCastingValue(state);
  const caster = declaredCaster(state);
  if (cv === null || caster === null) return false;
  const unit = state.units[caster];
  return npcCoatlHelps(cv, unit ? supremeCastBonus(scenario, state, unit) : 0);
}

/** The caster of the spell declared under the reaction being decided, if there is one. */
export function declaredCaster(state: GameState): UnitId | null {
  for (let i = state.stack.length - 1; i >= 0; i--) {
    const f = state.stack[i]!;
    if (f.t === 'castReact') return f.action.unit;
  }
  return null;
}

// ─── The Seraphon game plan (M5t) ───────────────────────────────────────────────

/** A friendly unit this close (centre to the objective's edge) is defending that objective. */
const DEFEND_REACH = 12;
/** An enemy this close (centre to the objective's edge) is coming for it: a move and a charge. */
const ATTACK_REACH = 14;

/** The active objectives whose centre is strictly inside `player`'s territory. */
export function homeObjectives(scenario: Scenario, player: PlayerId, state?: GameState) {
  const territory = friendlyTerritories(scenario, player);
  const objs = state ? activeObjectives(scenario, state) : scenario.battlefield.objectives;
  return objs.filter((o) => territory.some((poly) => pointStrictlyInPolygon([o.x, o.y], poly)));
}

/**
 * Defending objectives: a home objective (in `player`'s territory) has a friendly unit near it
 * and an enemy unit with a Rend melee weapon (the attacks Quetzl blunts) coming for it.
 */
export function defendingObjectives(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): boolean {
  const mine = unitsOf(state, player).filter(
    (u) => u.status === 'battlefield' && !u.isManifestation && !isFactionTerrainUnit(scenario, u),
  );
  const rending = enemiesOf(scenario, state, player).filter((e) =>
    profileOf(scenario, e).weapons.some((w) => w.kind === 'melee' && w.rend > 0),
  );
  const within = (u: UnitState, o: { x: number; y: number; radius: number }, reach: number) => {
    const c = unitCentre(u);
    return Math.hypot(o.x - c.x, o.y - c.y) <= reach + o.radius;
  };
  return homeObjectives(scenario, player, state).some(
    (o) =>
      mine.some((u) => within(u, o, DEFEND_REACH)) &&
      rending.some((e) => within(e, o, ATTACK_REACH)),
  );
}

/**
 * The asterism Will of the Old Ones witnesses: the first in the rules' order (Jaws of Itzl first).
 * None of the asterism abilities is in the app yet, so the pick only adds to the witnessed count.
 */
export function seraphonAsterism(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  stage: 'great' | 'further',
): { key: string | null; id: string } | null {
  return npcAsterism(scenario, state, player, stage);
}

/**
 * Skinks with Star-venom (`c71d-2217-fcf1-6110`) shoot the enemy melee unit it is worth using on
 * (see `npcStarVenomTarget`), so the Dartpipe's damage opens the -1 to wound on it, as long as
 * their weapons can hurt it. Null when the unit has no Star-venom left or no such target.
 */
export function venomShot(
  engine: Engine,
  state: GameState,
  unit: UnitState,
): { allocations: Allocation[]; target: UnitId } | null {
  const { scenario } = engine;
  if (!profileOf(scenario, unit).abilities.some((a) => a.id === STAR_VENOM_ID)) return null;
  if ((unit.abilitiesUsed ?? []).includes(STAR_VENOM_ID)) return null;
  const weapons = engine.targetOptions(state, unit.id, 'shoot');
  const reachable = [...new Set(weapons.flatMap((w) => w.targets.map((t) => t.unit)))];
  const target = npcStarVenomTarget(scenario, state, unit, reachable);
  if (!target) return null;
  const allocations: Allocation[] = [];
  for (const w of weapons) {
    const t = w.targets.find((x) => x.unit === target && x.expectedDamage > 0);
    if (t) allocations.push({ weaponId: w.weaponId, target });
  }
  return allocations.length > 0 ? { allocations, target } : null;
}
