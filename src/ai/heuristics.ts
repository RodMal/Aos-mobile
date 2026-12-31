/**
 * Configurable tactical heuristics (G2), each behind a boolean switch in `NpcConfig.features`
 * (and optional tuning priors in `NpcConfig.priors`) so every behaviour can be measured and
 * switched off independently without changing baseline v0 or champions v1–v3. Champion v4 turns on
 * 1, 2, 3, 7 and 8 (plus `tacticSpots` and `seraphonPlanner` in `movementPlan.ts`).
 *
 * Pure: no DOM, React, clock or `Math.random`; never reads `state.rng` and never mutates `state`.
 */
import {
  COMBAT_RANGE,
  DIST_EPS,
  aliveCount,
  aliveIndices,
  expectedAttacks,
  expectedDamage,
  hasKeyword,
  isFactionTerrainUnit,
  modelFootprint,
  opponent,
  profileOf,
  unitBounds,
  unitCentre,
  unitDistance,
  unitFootprints,
  unitGrants,
  unitsOf,
  type Engine,
  type GameState,
  type Placement,
  type PlayerId,
  type Scenario,
  type UnitId,
  type UnitState,
} from '../engine/index.js';
import { abilitiesOf, effectiveWard } from '../engine/abilities/effects.js';
import { magicOptionsForUnit } from '../engine/abilities/magic.js';
import { HUNTMASTERS_STRIKE_ID } from '../engine/abilities/sylvaneth.js';
import { VENGEFUL_FOREST_SPIRITS_ID } from '../engine/factionTerrainActive.js';
import { footprintsWithin } from '../engine/query.js';
import { supremeUnbindBonus } from '../rules/factions/kroak.js';
import { isCoreSeraphonArmy } from '../rules/factions/seraphon.js';
import { nearOwnMaelstrom } from './maelstrom.js';
import type { NpcConfig } from './params/schema.js';
import { patternOpts, type PatternOpts } from './patterns.js';

/** Switches for the G2 NPC behaviours; all default to false (exact baseline / v3 behaviour). */
export interface BehaviourOpts extends PatternOpts {
  /** 1. Rank enemy faction terrain last for attacks and pile-ins. */
  deprioritiseTerrain?: boolean;
  /** 2. Re-forming and obstacle-routing charge placements. */
  smartCharge?: boolean;
  /** 3. Weight objective contest and battle-tactic tiers in movement planning. */
  tacticMovement?: boolean;
  /** 4. Protect the main hammer from multi-Monster + shooting turn-1 exposure. */
  protectHammer?: boolean;
  /** 5. Focus enemy threats that teleport away after fighting (e.g. Huntmaster's Strike). */
  focusTeleporters?: boolean;
  /** 6. Support heroes do not charge alone into units that will kill them. */
  safeHeroes?: boolean;
  /** 7. Hidden Hunters arrive earlier when a good spot exists, and avoid hurting enemy terrain. */
  smartAmbush?: boolean;
  /** 8. Do not spend Magical Intervention on low-odds banishes. */
  smartIntervention?: boolean;
  /** 10. M5x: Eruption of Fury spends the most rage dice even on a unit about to die. */
  doomedRage?: boolean;
  /** 11. M5x: Power Through prefers tagging an enemy shooter. */
  powerThroughTag?: boolean;
  /** 12. M5x: tempo counter-charges reach 10" instead of 8.5". */
  tempoCounterCharge?: boolean;
  /** 13. GH227: models of a unit flow round what blocks it, in moves and charges (`flow.ts`). */
  flowMoves?: boolean;
  /** 14. RG12: Forward to Victory re-rolls a failed charge that is likely enough to work. */
  chargeReroll?: boolean;
  /** 15. RG12: Merciless Ambush is planned for, and used on less sure rolls. */
  ambushStrike?: boolean;
  /** RG12: how far a unit charges from, in inches (default `CHARGE_GAP`). */
  chargeGap?: number;
  /** Units with no room to end a charge even on a 12 (`walledOff`): the baseline skips them. */
  noRoom?: readonly UnitId[];
  /** Units a Battle Tactic the plan completes needs (RG9): no ability takes them elsewhere. */
  stay?: readonly UnitId[];
  /** Minimum 2D6 banish probability for Magical Intervention (default 0.65). */
  interventionMinBanishChance?: number;
}

/** Default minimum probability (2D6) for spending Magical Intervention on a banish. */
export const DEFAULT_MIN_BANISH_CHANCE = 0.65;

/** Malevolent Maelstrom summon ability id (kept off per I130). */
const MALEVOLENT_MAELSTROM_SUMMON_ID = '1f2c-ca29-2c5b-24ba';

/** Extracts G2 behaviour options from an `NpcConfig` (all false when omitted). */
export function behaviourOpts(config?: NpcConfig): BehaviourOpts {
  if (!config) return {};
  const f = config.features;
  return {
    deprioritiseTerrain: Boolean(f.deprioritiseTerrain),
    smartCharge: Boolean(f.smartCharge),
    tacticMovement: Boolean(f.tacticMovement),
    protectHammer: Boolean(f.protectHammer),
    focusTeleporters: Boolean(f.focusTeleporters),
    safeHeroes: Boolean(f.safeHeroes),
    smartAmbush: Boolean(f.smartAmbush),
    smartIntervention: Boolean(f.smartIntervention),
    doomedRage: Boolean(f.doomedRage),
    powerThroughTag: Boolean(f.powerThroughTag),
    tempoCounterCharge: Boolean(f.tempoCounterCharge),
    flowMoves: Boolean(f.flowMoves),
    ...(f.chargeReroll ? { chargeReroll: true } : {}),
    ...(f.ambushStrike ? { ambushStrike: true } : {}),
    ...(config.priors.chargeGap !== undefined ? { chargeGap: config.priors.chargeGap } : {}),
    ...(config.priors.interventionMinBanishChance !== undefined
      ? { interventionMinBanishChance: config.priors.interventionMinBanishChance }
      : {}),
    ...patternOpts(config),
  };
}

/** P(2D6 >= x), exact by counting the 36 outcomes. */
export function twoDiceProb(x: number): number {
  if (x <= 2) return 1;
  if (x > 12) return 0;
  let n = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= x) n++;
  return n / 36;
}

/** Wounds remaining across living models of `unit`. */
export function woundsRemaining(scenario: Scenario, unit: UnitState): number {
  return Math.max(0, aliveCount(unit) * profileOf(scenario, unit).health - unit.damage);
}

/** Expected melee or ranged damage from `attacker` into `target` (static profile estimate). */
export function unitExpectedDamage(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  target: UnitState,
  kind: 'melee' | 'ranged',
): { total: number; maxRange: number } {
  const n = aliveCount(attacker);
  if (n === 0 || aliveCount(target) === 0) return { total: 0, maxRange: 0 };
  const ap = profileOf(scenario, attacker);
  const tp = profileOf(scenario, target);
  const ward = effectiveWard(scenario, state, target) ?? null;
  const champions = attacker.models.filter((m, i) => m.alive && ap.models[i]?.champion).length;
  let total = 0;
  let maxRange = 0;
  for (const w of ap.weapons) {
    if (w.kind !== kind) continue;
    total += expectedDamage(w, expectedAttacks(w, n, champions), { save: tp.save, ward }).total;
    if (kind === 'ranged') maxRange = Math.max(maxRange, w.range);
  }
  return { total, maxRange };
}

// ─── 1. Targets: deprioritise enemy faction terrain ─────────────────────────────

const IMPORTANT_TERRAIN_ABILITIES = new Set<string>([VENGEFUL_FOREST_SPIRITS_ID]);

/**
 * True when destroying an enemy faction terrain piece clearly matters enough to attack it over
 * a real enemy unit: the terrain carries an active threat ability, this attack is expected to
 * finish it off (<= 4 wounds remaining), and the best real enemy target would neither be
 * finished off nor take meaningful damage (< 2 expected wounds).
 */
export function terrainClearlyMatters(
  scenario: Scenario,
  terrain: UnitState,
  terrainExpectedDmg: number,
  bestRealExpectedDmg: number,
  bestRealWoundsLeft: number,
): boolean {
  const terrainWounds = woundsRemaining(scenario, terrain);
  if (terrainWounds <= 0 || terrainWounds > 4) return false;
  if (terrainExpectedDmg < terrainWounds) return false;
  const important = abilitiesOf(scenario, terrain).some((a) =>
    IMPORTANT_TERRAIN_ABILITIES.has(a.id),
  );
  if (!important) return false;
  if (bestRealExpectedDmg >= bestRealWoundsLeft) return false;
  return bestRealExpectedDmg < 2;
}

// ─── 4. Exposure: protect the main hammer ───────────────────────────────────────

/** Non-terrain, non-manifestation living units of `player` on the battlefield. */
function livingArmy(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return unitsOf(state, player).filter(
    (u) =>
      u.status === 'battlefield' &&
      !u.isManifestation &&
      !isFactionTerrainUnit(scenario, u) &&
      aliveCount(u) > 0,
  );
}

/**
 * The army's main hammer unit: for core Seraphon, the highest-points Kroxigor unit (else the
 * highest-points non-Slann Monster); for other armies, the highest-points non-Hero melee unit
 * worth at least 250 points. Null when none qualifies.
 */
export function mainHammer(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | null {
  const units = livingArmy(scenario, state, player);
  const rank = (pool: UnitState[]) =>
    [...pool].sort(
      (a, b) =>
        profileOf(scenario, b).points - profileOf(scenario, a).points || (a.id < b.id ? -1 : 1),
    )[0] ?? null;

  if (isCoreSeraphonArmy(scenario, player)) {
    const seraphon = units.filter((u) => hasKeyword(scenario, u, 'SERAPHON'));
    const krox = seraphon.filter((u) => hasKeyword(scenario, u, 'KROXIGOR'));
    if (krox.length > 0) return rank(krox);
    return rank(
      seraphon.filter(
        (u) => hasKeyword(scenario, u, 'MONSTER') && !hasKeyword(scenario, u, 'SLANN'),
      ),
    );
  }

  const nonHeroMelee = units.filter((u) => {
    const p = profileOf(scenario, u);
    return (
      !hasKeyword(scenario, u, 'HERO') &&
      p.points >= 250 &&
      p.weapons.some((w) => w.kind === 'melee')
    );
  });
  return rank(nonHeroMelee);
}

export function isMainHammer(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return mainHammer(scenario, state, unit.owner)?.id === unit.id;
}

/** Extended charge reach beyond Move used when checking multi-Monster turn-1 exposure. */
export const HAMMER_MONSTER_CHARGE_REACH = 10.5;

export interface HammerExposure {
  exposed: boolean;
  screened: boolean;
  reachingMonsters: number;
  reachingRanged: number;
  totalDamage: number;
  woundsLeft: number;
}

/**
 * Evaluates whether `hammer` standing centred at `at` would be left exposed alone where several
 * enemy Monsters (or a Monster plus shooting) can reach and cripple/destroy it on the next turn.
 */
export function hammerExposureAt(
  scenario: Scenario,
  state: GameState,
  hammer: UnitState,
  at: { x: number; y: number },
): HammerExposure {
  const woundsLeft = Math.max(1, woundsRemaining(scenario, hammer));
  const c = unitCentre(hammer);
  const enemies = livingArmy(scenario, state, opponent(hammer.owner));
  let reachingMonsters = 0;
  let reachingRanged = 0;
  let totalDamage = 0;
  let nearestMonster: { unit: UnitState; dist: number; centre: { x: number; y: number } } | null =
    null;

  for (const e of enemies) {
    const ep = profileOf(scenario, e);
    const ec = unitCentre(e);
    const curGap = unitDistance(scenario, hammer, e);
    const edges = Math.hypot(c.x - ec.x, c.y - ec.y) - curGap;
    const gap = Math.max(0, Math.hypot(at.x - ec.x, at.y - ec.y) - edges);
    const eMove = ep.move + (unitGrants(scenario, state, e).moveBonus ?? 0);

    const isMonster = hasKeyword(scenario, e, 'MONSTER');
    if (isMonster) {
      const melee = unitExpectedDamage(scenario, state, e, hammer, 'melee');
      if (melee.total > 0 && gap <= eMove + HAMMER_MONSTER_CHARGE_REACH) {
        reachingMonsters++;
        const need = Math.max(2, Math.ceil(gap - eMove - 0.5));
        totalDamage += twoDiceProb(need) * melee.total;
        if (!nearestMonster || gap < nearestMonster.dist) {
          nearestMonster = { unit: e, dist: gap, centre: ec };
        }
      }
    }

    const ranged = unitExpectedDamage(scenario, state, e, hammer, 'ranged');
    if (ranged.total > 0 && gap <= eMove + ranged.maxRange) {
      reachingRanged++;
      totalDamage += ranged.total;
    }
  }

  // Check whether another friendly non-Hero unit sits ahead of `at` towards the nearest Monster
  // threat (acting as a screen).
  let screened = false;
  if (nearestMonster) {
    const tx = nearestMonster.centre.x - at.x;
    const ty = nearestMonster.centre.y - at.y;
    const tLen = Math.hypot(tx, ty) || 1;
    const ux = tx / tLen;
    const uy = ty / tLen;
    for (const f of livingArmy(scenario, state, hammer.owner)) {
      if (f.id === hammer.id || hasKeyword(scenario, f, 'HERO')) continue;
      const fc = unitCentre(f);
      const dx = fc.x - at.x;
      const dy = fc.y - at.y;
      const along = dx * ux + dy * uy;
      const perp = Math.abs(-dx * uy + dy * ux);
      const fb = unitBounds(scenario, f);
      if (along > 1 && along < tLen - 0.5 && perp <= fb.r + 5) {
        screened = true;
        break;
      }
    }
  }

  const multiThreat = reachingMonsters >= 2 || (reachingMonsters >= 1 && reachingRanged >= 1);
  const exposed = !screened && multiThreat && totalDamage >= 0.45 * woundsLeft;
  return { exposed, screened, reachingMonsters, reachingRanged, totalDamage, woundsLeft };
}

/**
 * Counts how many fast Monsters (`move >= 8`) the opponent's army list contains (even before
 * they are deployed), so deployment knows whether turn-1 Monster reach is a real hazard.
 */
export function enemyListMonsterCount(scenario: Scenario, player: PlayerId): number {
  const oppArmy = scenario.armies[opponent(player)];
  let count = 0;
  for (const au of oppArmy.units) {
    if (au.profile.keywords.includes('MONSTER') && au.profile.move >= 8) count++;
  }
  return count;
}

// ─── 5. Threat focus: teleport-away threats ─────────────────────────────────────

/** BSData ability ids of threats that teleport away after fighting (Huntmaster's Strike, etc.). */
export const TELEPORT_THREAT_ABILITY_IDS = new Set<string>([HUNTMASTERS_STRIKE_ID]);

/** True when `unit` carries a post-fight teleport ability such as Huntmaster's Strike. */
export function isTeleportThreat(scenario: Scenario, unit: UnitState): boolean {
  return abilitiesOf(scenario, unit).some((a) => TELEPORT_THREAT_ABILITY_IDS.has(a.id));
}

/**
 * Target-ranking multiplier for teleport-away threats when in reach: higher when the unit
 * charged this turn (its end-of-turn teleport is armed), still boosted otherwise so it is
 * focused down whenever reachable.
 */
export function teleportFocusMultiplier(scenario: Scenario, target: UnitState): number {
  if (!isTeleportThreat(scenario, target)) return 1;
  return target.charged ? 3.0 : 2.2;
}

// ─── 6. Lone heroes: support heroes avoid suicidal solo charges ─────────────────

/**
 * A non-Monster support Hero (e.g. Skink Starseer, Saurus Astrolith Bearer, Warsong Revenant,
 * Lord Kroak): either a Wizard/Priest, or a low-wound Hero with modest melee output.
 */
export function isSupportHero(scenario: Scenario, unit: UnitState): boolean {
  if (unit.isManifestation) return false;
  const p = profileOf(scenario, unit);
  if (p.isFactionTerrain) return false;
  if (!hasKeyword(scenario, unit, 'HERO') || hasKeyword(scenario, unit, 'MONSTER')) return false;
  if (p.health > 8) return false;
  if ((p.wizard ?? 0) > 0 || (p.priest ?? 0) > 0) return true;
  const n = aliveCount(unit);
  if (n === 0) return false;
  const champions = unit.models.filter((m, i) => m.alive && p.models[i]?.champion).length;
  let meleeVs4 = 0;
  for (const w of p.weapons) {
    if (w.kind !== 'melee') continue;
    meleeVs4 += expectedDamage(w, expectedAttacks(w, n, champions), { save: 4, ward: null }).total;
  }
  return p.health <= 7 && meleeVs4 < 5;
}

/**
 * True when charging `target` would send a support Hero alone into an enemy unit likely to kill
 * or cripple it without the Hero being able to finish that enemy off first.
 */
export function supportHeroChargeUnsafe(
  scenario: Scenario,
  state: GameState,
  hero: UnitState,
  target: UnitState,
): boolean {
  if (!isSupportHero(scenario, hero)) return false;
  if (isFactionTerrainUnit(scenario, target)) return false;
  // Not alone if another friendly non-support-hero unit is already engaged with `target`.
  const friendEngaged = livingArmy(scenario, state, hero.owner).some(
    (u) =>
      u.id !== hero.id &&
      !isSupportHero(scenario, u) &&
      unitDistance(scenario, u, target) <= COMBAT_RANGE + DIST_EPS,
  );
  if (friendEngaged) return false;
  const heroWounds = woundsRemaining(scenario, hero);
  const targetWounds = woundsRemaining(scenario, target);
  if (heroWounds <= 0) return true;
  const outgoing = unitExpectedDamage(scenario, state, hero, target, 'melee').total;
  // Finishing off a near-dead straggler is fine.
  if (outgoing >= targetWounds) return false;
  const incoming = unitExpectedDamage(scenario, state, target, hero, 'melee').total;
  return incoming >= 0.7 * heroWounds;
}

// ─── 7. Ambush: avoid hurting enemy faction terrain ─────────────────────────────

/** Enemy faction terrain abilities that deal damage to nearby units (within 3"). */
export const HURTING_TERRAIN_ABILITY_IDS = new Set<string>([VENGEFUL_FOREST_SPIRITS_ID]);

/**
 * True when any placed model of `placement` lands within `COMBAT_RANGE` (3") of an enemy
 * faction terrain feature carrying a hurting proximity ability (e.g. Vengeful Forest Spirits).
 */
export function nearHurtingEnemyTerrain(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  placement: Placement,
): boolean {
  const terrains = unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      e.status === 'battlefield' &&
      isFactionTerrainUnit(scenario, e) &&
      abilitiesOf(scenario, e).some((a) => HURTING_TERRAIN_ABILITY_IDS.has(a.id)),
  );
  if (terrains.length === 0) return false;
  const placedFps = placement.models.map((m) => modelFootprint(scenario, unit, m.i, m));
  for (const t of terrains) {
    if (footprintsWithin(placedFps, unitFootprints(scenario, t), COMBAT_RANGE + 0.05)) {
      return true;
    }
  }
  return false;
}

// ─── 8. CP spending: Magical Intervention banish odds ───────────────────────────

/** Exact 2D6 probability that `unit` succeeds in banishing `target`. */
export function banishOdds(scenario: Scenario, unit: UnitState, target: UnitState): number {
  const tv = profileOf(scenario, target).banishment ?? 7;
  const bonus = supremeUnbindBonus(scenario, unit);
  return twoDiceProb(tv - bonus);
}

/** True when banishing `target` with `unit` is below `minChance`. */
export function isLowOddsBanish(
  scenario: Scenario,
  unit: UnitState,
  target: UnitState,
  minChance = DEFAULT_MIN_BANISH_CHANCE,
): boolean {
  return banishOdds(scenario, unit, target) < minChance;
}

/**
 * True when `unit` has at least one worthwhile option under Magical Intervention: a castable
 * spell (respecting the Maelstrom guard), a prayer, a valid non-Maelstrom summon, or a banish
 * with success probability at least `minChance`. Returns false if the only thing the unit would
 * do is a low-odds banish.
 */
export function interventionHasGoodOption(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  minChance = DEFAULT_MIN_BANISH_CHANCE,
): boolean {
  const { scenario } = engine;
  const probe: GameState = {
    ...state,
    stack: [...state.stack, { t: 'magicalIntervention', unit: unit.id }],
  };
  const opts = magicOptionsForUnit(scenario, probe, unit);
  const avoidSpells = nearOwnMaelstrom(scenario, state, unit);
  for (const o of opts) {
    if (o.t !== 'ability') continue;
    if (o.kind === 'prayer') return true;
    if (o.kind === 'spell' && !avoidSpells) return true;
    if (o.kind === 'summon' && !avoidSpells && o.abilityId !== MALEVOLENT_MAELSTROM_SUMMON_ID) {
      return true;
    }
    if (o.kind === 'banish') {
      const goodTarget = o.targets.some((tid) => {
        const t = state.units[tid];
        return t !== undefined && !isLowOddsBanish(scenario, unit, t, minChance);
      });
      if (goodTarget) return true;
    }
  }
  return false;
}

/** Helper to check if a unit has living models and is not terrain/manifestation. */
export function isCombatUnit(scenario: Scenario, u: UnitState): boolean {
  return (
    u.status === 'battlefield' &&
    !u.isManifestation &&
    !isFactionTerrainUnit(scenario, u) &&
    aliveIndices(u).length > 0
  );
}
