/**
 * How the NPC uses the 2026 Seraphon battle traits (D1c, readings I274 to I281): the baseline
 * asks these first for a Seraphon army, so the champion's version-0 config still plays the
 * baseline. Cheap checks only, no simulation.
 *
 * - Interpret the Great Plan: the 3 stages the army is likeliest to meet (`npcStageScores`):
 *   Destroy the Malefactor when the enemy has Heroes, Awaken the Ley Lines by the army's
 *   Wizards and Priests, Protect the Realmshaper with a Realmshaper Engine, Scour the Corruption
 *   when a terrain feature lies in enemy territory only; Restore the Astromatrix last.
 * - Will of the Old Ones, Heed the Stars and Tepok's Will: always used, on the asterism the army
 *   gets the most from (`npcAsterismScores`).
 * - Coils of Sotek: in either hero phase, on the friendly unit in combat with the enemy unit
 *   with the most melee attacks. Jaws of Itzl: in the start-of-combat window, on a unit with
 *   Companion weapons that is within 6" of a damaged enemy unit or in combat (a Monster first).
 * - Eye of Tepok: just before a friendly Seraphon unit casts a spell or chants a prayer, on it.
 *   Rays of Chotec: just before a friendly Seraphon unit runs, on it.
 * - The second target (3 or more asterisms): the best of the offered units by the same measure.
 */
import { getAbility } from '../engine/abilities/effects.js';
import {
  aliveCount,
  enemiesInCombat,
  hasKeyword,
  isDamaged,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitDistance,
  unitsOf,
  unitsWithin,
} from '../engine/query.js';
import type {
  Action,
  Engine,
  GameState,
  PackChoiceFrame,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../engine/types.js';
import { enemyTerritories, friendlyTerritories } from '../rules/core/battleTactics.js';
import { polygonsOverlap } from '../geom/polygon.js';
import { SERAPHON_PACK_ID, type Asterism } from '../rules/factions/seraphon.js';
import { TEPOKS_WILL_KEY } from '../rules/factions/seraphonExtension.js';
import {
  COILS_OF_SOTEK_ID,
  EYE_OF_TEPOK_ID,
  GREAT_PLAN_KEY,
  HEED_KEY,
  JAWS_OF_ITZL_ID,
  RAYS_OF_CHOTEC_ID,
  SECOND_TARGET_KEY,
  STAGE_IDS,
  WILL_KEY,
  asterismTargets,
  type StageId,
} from '../rules/factions/seraphonTraits.js';

const JAWS_RANGE = 6;

const usable = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' && !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

const army = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player).filter((u) => usable(scenario, u));

const isCaster = (scenario: Scenario, unit: UnitState): boolean => {
  const p = profileOf(scenario, unit);
  return p.wizard > 0 || p.priest > 0;
};

const hasCompanion = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).weapons.some(
    (w) => w.kind === 'melee' && w.abilities.some((a) => a.t === 'companion'),
  );

/** The average melee attacks of `unit` (every model, every melee weapon). */
function meleeAttacks(scenario: Scenario, unit: UnitState): number {
  const per = profileOf(scenario, unit)
    .weapons.filter((w) => w.kind === 'melee')
    .reduce((n, w) => n + w.attacks.plus + (w.attacks.n * (w.attacks.sides + 1)) / 2, 0);
  return per * aliveCount(unit);
}

/** How likely `player` is to meet each stage of the Great Plan, higher first. */
export function npcStageScores(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): Record<StageId, number> {
  const mine = unitsOf(state, player);
  const enemyHeroes = unitsOf(state, opponent(player)).filter(
    (u) =>
      !u.isManifestation && !isFactionTerrainUnit(scenario, u) && hasKeyword(scenario, u, 'HERO'),
  ).length;
  // Wizard and Priest levels: about one success per level each battle round, 5 needed.
  const levels = mine
    .filter((u) => usable(scenario, u) && hasKeyword(scenario, u, 'SERAPHON'))
    .reduce((n, u) => {
      const p = profileOf(scenario, u);
      return n + p.wizard + p.priest;
    }, 0);
  const engine = mine.some(
    (u) =>
      isFactionTerrainUnit(scenario, u) && profileOf(scenario, u).name === 'Realmshaper Engine',
  );
  const enemyLand = enemyTerritories(scenario, player);
  const ownLand = friendlyTerritories(scenario, player);
  const corruptible = scenario.battlefield.terrain.some(
    (t) =>
      enemyLand.some((p) => polygonsOverlap(t.polygon, p)) &&
      !ownLand.some((p) => polygonsOverlap(t.polygon, p)),
  );
  return {
    malefactor: enemyHeroes > 0 ? 8 + Math.min(enemyHeroes, 4) : 0,
    leyLines: Math.min(11, levels * 3),
    realmshaper: engine ? 9 : 0,
    corruption: corruptible ? 6 : 0,
    astromatrix: 1,
  };
}

/** How much the army gets from each asterism, higher first. */
export function npcAsterismScores(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): Record<Asterism, number> {
  const mine = army(scenario, state, player).filter((u) => hasKeyword(scenario, u, 'SERAPHON'));
  const count = (f: (u: UnitState) => boolean): number => mine.filter(f).length;
  return {
    'Jaws of Itzl':
      2 * count((u) => hasCompanion(scenario, u)) +
      2 * count((u) => hasCompanion(scenario, u) && hasKeyword(scenario, u, 'MONSTER')),
    'Coils of Sotek': 3 + count((u) => meleeAttacks(scenario, u) >= 6),
    'Eye of Tepok': 3 * count((u) => isCaster(scenario, u)),
    'Rays of Chotec': count((u) => profileOf(scenario, u).weapons.some((w) => w.kind === 'ranged')),
  };
}

/** The best of `ids` by `score`, the first on a tie. */
function bestId<T extends string>(ids: readonly T[], score: (id: T) => number): T | undefined {
  let best: T | undefined;
  for (const id of ids) if (best === undefined || score(id) > score(best)) best = id;
  return best;
}

/** How much `unit` gets from asterism ability `id` now (for its targets). */
function targetScore(scenario: Scenario, state: GameState, id: string, unit: UnitState): number {
  const enemies = unitsOf(state, opponent(unit.owner)).filter((e) => usable(scenario, e));
  const nearest = Math.min(...enemies.map((e) => unitDistance(scenario, unit, e)), 99);
  switch (id) {
    case JAWS_OF_ITZL_ID:
      return (
        (hasKeyword(scenario, unit, 'MONSTER') ? 100 : 0) + meleeAttacks(scenario, unit) - nearest
      );
    case EYE_OF_TEPOK_ID: {
      const p = profileOf(scenario, unit);
      return 10 * (p.wizard + p.priest) - nearest / 10;
    }
    default:
      return -nearest;
  }
}

/** The NPC's answer to one of the battle traits' questions, or null (not one of them). */
export function seraphonTraitsChoice(
  engine: Engine,
  state: GameState,
  frame: PackChoiceFrame,
): Action | null {
  if (frame.packId !== SERAPHON_PACK_ID) return null;
  const { scenario } = engine;
  const ids = frame.options.map((o) => o.id);
  switch (frame.key) {
    case GREAT_PLAN_KEY: {
      const score = npcStageScores(scenario, state, frame.player);
      // Highest first; the printed order on a tie.
      const picks = [...STAGE_IDS]
        .filter((st) => ids.includes(st))
        .sort((a, b) => score[b] - score[a] || STAGE_IDS.indexOf(a) - STAGE_IDS.indexOf(b))
        .slice(0, frame.max);
      return { t: 'choose', value: picks.join(',') };
    }
    case WILL_KEY:
    case HEED_KEY:
    case TEPOKS_WILL_KEY: {
      const score = npcAsterismScores(scenario, state, frame.player);
      const pick = bestId(ids, (a) => score[a as Asterism] ?? 0);
      return pick ? { t: 'choose', value: pick } : { t: 'pass' };
    }
    case SECOND_TARGET_KEY: {
      const ability = String(frame.data?.ability ?? '');
      const pick = bestId(ids, (opt) => {
        const [friend, enemy] = opt.split('>');
        const f = state.units[friend ?? ''];
        if (!f) return -1e9;
        if (ability === COILS_OF_SOTEK_ID) {
          const e = state.units[enemy ?? ''];
          return e ? meleeAttacks(scenario, e) : -1e9;
        }
        return targetScore(scenario, state, ability, f);
      });
      return pick ? { t: 'choose', value: pick } : { t: 'pass' };
    }
    default:
      return null;
  }
}

/** Coils of Sotek's best (friendly unit, enemy unit) pair among `options`, by the enemy's attacks. */
function coilsPick(
  scenario: Scenario,
  state: GameState,
  options: readonly { unit: string; targets: readonly string[] }[],
): Action | null {
  let best: { unit: string; target: string; score: number } | null = null;
  for (const o of options) {
    for (const t of o.targets) {
      const e = state.units[t];
      if (!e) continue;
      const score = meleeAttacks(scenario, e);
      if (!best || score > best.score) best = { unit: o.unit, target: t, score };
    }
  }
  return best
    ? { t: 'ability', unit: best.unit, abilityId: COILS_OF_SOTEK_ID, target: best.target }
    : null;
}

/** Whether Jaws of Itzl would help `unit` this turn: in combat, or near a damaged enemy. */
function jawsHelps(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return unitsOf(state, opponent(unit.owner)).some(
    (e) =>
      usable(scenario, e) &&
      unitsWithin(scenario, unit, e, JAWS_RANGE) &&
      (isDamaged(e) || enemiesInCombat(scenario, state, unit).some((x) => x.id === e.id)),
  );
}

/** The battle traits' reactions (Coils of Sotek, Jaws of Itzl), or null. */
export function seraphonTraitsReaction(
  engine: Engine,
  state: GameState,
  options: readonly ReactionOption[],
): Action | null {
  const { scenario } = engine;
  const coils = options.filter((o) => o.ability === 'pack' && o.abilityId === COILS_OF_SOTEK_ID);
  if (coils.length > 0) {
    const act = coilsPick(
      scenario,
      state,
      coils.map((o) => ({ unit: o.unit, targets: o.targets ?? [] })),
    );
    if (act) return act;
  }
  const jaws = options
    .filter((o) => o.ability === 'pack' && o.abilityId === JAWS_OF_ITZL_ID)
    .map((o) => state.units[o.unit]!)
    .filter((u) => u && jawsHelps(scenario, state, u));
  const pick = bestId(
    jaws.map((u) => u.id),
    (id) => targetScore(scenario, state, JAWS_OF_ITZL_ID, state.units[id]!),
  );
  return pick ? { t: 'ability', unit: pick, abilityId: JAWS_OF_ITZL_ID } : null;
}

const abilityOptions = (engine: Engine, state: GameState, unit: UnitState) =>
  engine
    .unitOptions(state, unit.id)
    .filter((o): o is Extract<UnitOption, { t: 'ability' }> => o.t === 'ability');

/** Coils of Sotek in `player`'s own hero phase, or null. */
export function seraphonTraitsMain(
  engine: Engine,
  state: GameState,
  player: PlayerId,
): Action | null {
  if (state.phase !== 'hero' || state.stack.length > 0) return null;
  const options = army(engine.scenario, state, player).flatMap((u) =>
    abilityOptions(engine, state, u)
      .filter((o) => o.abilityId === COILS_OF_SOTEK_ID)
      .map((o) => ({ unit: u.id, targets: o.targets })),
  );
  return coilsPick(engine.scenario, state, options);
}

/**
 * Eye of Tepok before a cast or chant, Rays of Chotec before a run: when `next` (the NPC's own
 * main action) is one by a unit the asterism can target, the asterism comes first. Null otherwise.
 */
export function seraphonAsterismBefore(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  next: Action,
): Action | null {
  const { scenario } = engine;
  let id: string | null = null;
  if (next.t === 'move' && next.kind === 'run') id = RAYS_OF_CHOTEC_ID;
  if (next.t === 'ability') {
    const kind = getAbility(next.abilityId)?.kind;
    if (kind === 'spell' || kind === 'prayer' || kind === 'summon') id = EYE_OF_TEPOK_ID;
  }
  if (!id || !('unit' in next)) return null;
  const unit = state.units[next.unit];
  if (!unit || unit.owner !== player) return null;
  const offered = abilityOptions(engine, state, unit).some((o) => o.abilityId === id);
  if (!offered || !asterismTargets(scenario, state, player, id).some((u) => u.id === unit.id)) {
    return null;
  }
  return { t: 'ability', unit: unit.id, abilityId: id };
}
