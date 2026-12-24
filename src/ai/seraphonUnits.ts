/**
 * How the NPC uses the 2026 Seraphon warscroll abilities of the Raptadon Hunters list (D1b,
 * readings I266 to I273): the baseline asks these first, so the champion's version-0 config still
 * plays the baseline. Cheap checks only, no simulation.
 *
 * - Reactions: Gauntlet of Serpents always; Thunderous Charge always, on a Monster first and
 *   otherwise the unit closest to being destroyed; Lead the Stampede (the opponent's charge
 *   phase) on the target with the most friendly chargers around it; Call of Itzl only for a
 *   target that 2 or more friendly Skink Monsters are fighting; Scry the Stars in the
 *   opponent's hero phase as in the player's own (`npcScryWorthUsing`).
 * - Hero phase: Dark Omens on the Stone of Tehemundi's best target, then the Stone at it (the
 *   chance a model is slain times its points); Astral Revelation at the enemy closest to the army.
 * - Charge phase: Stegadon Charge for a Stegadon 7" to 11" from the nearest enemy, which then
 *   charges; Lead the Stampede once no other unit will charge (`seraphonStampede`, which the
 *   baseline asks after its own charges, D1h), so it counts every friendly charger.
 * - Gauntlet of Serpents' question to the charging player keeps its default (`engine.defaultAction`).
 */
import {
  enemiesInCombat,
  hasKeyword,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitDistance,
  unitsOf,
} from '../engine/query.js';
import { scryCandidates } from '../engine/seraphonActive.js';
import { SCRY_THE_STARS_ID } from '../engine/abilities/seraphon.js';
import type {
  Action,
  Engine,
  GameState,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitId,
  UnitOption,
  UnitState,
} from '../engine/types.js';
import {
  ASTRAL_REVELATION_ID,
  CALL_OF_ITZL_ID,
  DARK_OMENS_ID,
  GAUNTLET_OF_SERPENTS_ID,
  LEAD_THE_STAMPEDE_ID,
  STEGADON_CHARGE_ID,
  STONE_OF_TEHEMUNDI_ID,
  THUNDEROUS_CHARGE_ID,
  isDarkOmen,
  stampedeChargers,
} from '../rules/factions/seraphonExtension.js';
import { strikesLast, TITANIC_SLAM_ID } from '../rules/factions/seraphonEnhancements.js';
import {
  CHARGEBREAKERS_ID,
  PRIESTLY_ATTENDANTS_ID,
  CUNNING_SKIRMISHERS_ID,
  FURY_OF_THE_PACK_ID,
  SCORCHING_SPLASH_ID,
  DEVOUR_ID,
  CRIMSON_FRENZY_ID,
  WARSPAWNED_ID,
  NOXIOUS_ROAR_ID,
  devourDice,
  ENFORCER_IDS,
  ENVENOMED_ID,
  SHREDDING_CHARGE_ID,
  SACRED_EDIFICE_ID,
  SCALED_PROTECTORS_ID,
  flies,
  WINGS_OF_TEPOK_ID,
} from '../rules/factions/seraphonWarscrolls.js';
import { declaredRoll, npcScryWorthUsing } from './seraphon.js';
import { baseRollReactionId } from '../engine/abilities/effects.js';

const usable = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' && !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

const woundsLeft = (scenario: Scenario, unit: UnitState): number =>
  profileOf(scenario, unit).health * unit.models.filter((m) => m.alive).length - unit.damage;

/** P(2D6 > h). */
const twoDiceAbove = (h: number): number => {
  let n = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b > h) n++;
  return n / 36;
};

/** The Stone of Tehemundi's worth against `target`: the chance a model is slain times its points. */
function stoneScore(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  target: UnitState,
  omen: boolean,
): number {
  const health = profileOf(scenario, target).health;
  const chance =
    omen || isDarkOmen(state, player, target) ? twoDiceAbove(health) : Math.max(0, 6 - health) / 6;
  const perModel = profileOf(scenario, target).points / Math.max(1, target.models.length);
  return chance * perModel;
}

const byId = (a: UnitState, b: UnitState): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function best(units: readonly UnitState[], score: (u: UnitState) => number): UnitState | undefined {
  let top: UnitState | undefined;
  let topScore = -Infinity;
  for (const u of [...units].sort(byId)) {
    const v = score(u);
    if (v > topScore) {
      top = u;
      topScore = v;
    }
  }
  return top;
}

const abilityAction = (unit: UnitId, abilityId: string, target?: UnitId): Action =>
  target === undefined
    ? { t: 'ability', unit, abilityId }
    : { t: 'ability', unit, abilityId, target };

/**
 * The answer to a reaction decision of `player` among the Seraphon warscroll reactions of D1b,
 * or null (the baseline goes on with its other reactions).
 */
export function seraphonUnitsReaction(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  options: readonly ReactionOption[],
): Action | null {
  const { scenario } = engine;
  const ours = options.filter((o) => o.ability === 'pack' && o.abilityId && o.unit);
  // Priestly Attendants: spend just enough ritual points for an average casting roll (7) to
  // beat the spell's casting value, at least 1 (I613).
  const attendants = ours.filter(
    (o) => baseRollReactionId(o.abilityId!) === PRIESTLY_ATTENDANTS_ID,
  );
  if (attendants.length > 0) {
    const want = Math.max(1, (declaredRoll(state)?.value ?? 6) - 6);
    const amountOf = (o: ReactionOption) => Number(o.abilityId!.split('#')[1] ?? 0);
    const pick =
      attendants.find((o) => amountOf(o) === want) ??
      [...attendants].sort((a, b) => amountOf(b) - amountOf(a))[0];
    if (pick) return abilityAction(pick.unit, pick.abilityId!);
  }
  for (const o of ours) {
    const targets = (o.targets ?? []).map((id) => state.units[id]!).filter(Boolean);
    switch (o.abilityId) {
      case GAUNTLET_OF_SERPENTS_ID:
        return abilityAction(o.unit, o.abilityId);
      case CHARGEBREAKERS_ID:
        // +1 Damage for the Kroxigor's melee weapons for the turn: always worth it.
        return abilityAction(o.unit, o.abilityId);
      case ENFORCER_IDS[0]:
      case ENFORCER_IDS[1]:
      case SACRED_EDIFICE_ID:
        // Enforcer: offered only to a unit in combat, once a turn for the army. Sacred Edifice:
        // offered only with an enemy unit within 9" of the Realmshaper. Both are always worth it.
        return abilityAction(o.unit, o.abilityId);
      case FURY_OF_THE_PACK_ID: {
        // Worth its command point once the Lancers are in combat and have lost a model.
        const t = best(
          targets.filter(
            (u) => enemiesInCombat(scenario, state, u).length > 0 && u.models.some((m) => !m.alive),
          ),
          (u) => u.models.filter((m) => !m.alive).length,
        );
        if (t) return abilityAction(o.unit, o.abilityId, t.id);
        break;
      }
      case CUNNING_SKIRMISHERS_ID: {
        // Only where it matters: an enemy that is also in combat with another friendly unit
        // piles in toward the Skinks instead. The one worth the most points.
        const t = best(
          targets.filter((e) => enemiesInCombat(scenario, state, e).some((f) => f.id !== o.unit)),
          (e) => profileOf(scenario, e).points,
        );
        if (t) return abilityAction(o.unit, o.abilityId, t.id);
        break;
      }
      case DEVOUR_ID: {
        // The target where the expected points slain are highest; none with Health 6 or more.
        const worth = (u: UnitState): number => {
          const { health, points } = profileOf(scenario, u);
          const perModel = points / Math.max(1, u.models.length);
          return (devourDice(u) * Math.max(0, 6 - health) * perModel) / 6;
        };
        const t = best(
          targets.filter((u) => worth(u) > 0),
          worth,
        );
        if (t) return abilityAction(o.unit, o.abilityId, t.id);
        break;
      }
      case WARSPAWNED_ID:
      case CRIMSON_FRENZY_ID:
        // Free and once a turn: always worth it, since it only helps once an enemy unit is gone.
        return abilityAction(o.unit, o.abilityId);
      case NOXIOUS_ROAR_ID: {
        // Free and once a turn: the target with the most wounds left (a horde rolls +1).
        const t = best(targets, (u) => woundsLeft(scenario, u));
        if (t) return abilityAction(o.unit, o.abilityId, t.id);
        break;
      }
      case THUNDEROUS_CHARGE_ID: {
        // A Monster first (Strike-last), else the unit closest to being destroyed.
        const t = best(
          targets,
          (u) => (hasKeyword(scenario, u, 'MONSTER') ? 1000 : 0) - woundsLeft(scenario, u),
        );
        if (t) return abilityAction(o.unit, o.abilityId, t.id);
        break;
      }
      case TITANIC_SLAM_ID: {
        // The enemy that would hurt most if it struck first: the one with the most wounds left
        // that does not already strike last (Thunderous Charge may have seen to a Monster).
        const t = best(
          targets.filter((u) => !strikesLast(scenario, state, u)),
          (u) => woundsLeft(scenario, u),
        );
        if (t) return abilityAction(o.unit, o.abilityId, t.id);
        break;
      }
      case LEAD_THE_STAMPEDE_ID: {
        const t = best(
          targets,
          (u) =>
            100 * stampedeChargers(scenario, state, player, u).length - woundsLeft(scenario, u),
        );
        if (t) return abilityAction(o.unit, o.abilityId, t.id);
        break;
      }
      case CALL_OF_ITZL_ID: {
        // Once a battle: kept for a target that 2 or more friendly Skink Monsters are fighting.
        const monsters = (t: UnitState): number =>
          unitsOf(state, player).filter(
            (u) =>
              usable(scenario, u) &&
              hasKeyword(scenario, u, 'SKINK') &&
              hasKeyword(scenario, u, 'MONSTER') &&
              enemiesInCombat(scenario, state, u).some((e) => e.id === t.id),
          ).length;
        const t = best(
          targets.filter((u) => monsters(u) >= 2),
          (u) => monsters(u) * 1000 + profileOf(scenario, u).points,
        );
        if (t) return abilityAction(o.unit, o.abilityId, t.id);
        break;
      }
      case SCRY_THE_STARS_ID: {
        const unit = state.units[o.unit]!;
        if (npcScryWorthUsing(scenario, state, player, scryCandidates(scenario, state, unit))) {
          return abilityAction(o.unit, o.abilityId);
        }
        break;
      }
      default:
        break;
    }
  }
  return null;
}

/**
 * Lead the Stampede in `player`'s own charge phase, on the target with the most friendly chargers
 * around it (then the one closest to being destroyed), or null. Asked once no other unit charges.
 */
export function seraphonStampede(
  engine: Engine,
  state: GameState,
  player: PlayerId,
): Action | null {
  const { scenario } = engine;
  for (const u of unitsOf(state, player).filter((x) => usable(scenario, x))) {
    const stampede = engine
      .unitOptions(state, u.id)
      .find(
        (o): o is Extract<UnitOption, { t: 'ability' }> =>
          o.t === 'ability' && o.abilityId === LEAD_THE_STAMPEDE_ID,
      );
    if (!stampede) continue;
    const t = best(
      stampede.targets.map((id) => state.units[id]!),
      (e) => 100 * stampedeChargers(scenario, state, player, e).length - woundsLeft(scenario, e),
    );
    if (t) return abilityAction(u.id, LEAD_THE_STAMPEDE_ID, t.id);
  }
  return null;
}

const enemiesOf = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, opponent(player)).filter(
    (e) => e.status === 'battlefield' && !isFactionTerrainUnit(scenario, e) && !e.isManifestation,
  );

/**
 * The Seraphon warscroll abilities of D1b in `player`'s own hero and charge phases, or null.
 */
export function seraphonUnitsMain(
  engine: Engine,
  state: GameState,
  player: PlayerId,
): Action | null {
  const { scenario } = engine;
  const mine = unitsOf(state, player).filter((u) => usable(scenario, u));
  const optionsOf = (u: UnitState) =>
    engine
      .unitOptions(state, u.id)
      .filter((o): o is Extract<UnitOption, { t: 'ability' }> => o.t === 'ability');
  if (state.phase === 'hero') {
    for (const u of mine) {
      const opts = optionsOf(u);
      const omens = opts.find((o) => o.abilityId === DARK_OMENS_ID);
      const stone = opts.find((o) => o.abilityId === STONE_OF_TEHEMUNDI_ID);
      // Dark Omens first, on the Stone of Tehemundi's best target, while the Stone can be chanted.
      if (omens && stone) {
        const targets = omens.targets
          .filter((id) => stone.targets.includes(id))
          .map((id) => state.units[id]!);
        const t = best(targets, (e) => stoneScore(scenario, state, player, e, true));
        if (t && stoneScore(scenario, state, player, t, true) > 0)
          return abilityAction(u.id, DARK_OMENS_ID, t.id);
      }
      if (stone) {
        const targets = stone.targets.map((id) => state.units[id]!);
        const t = best(targets, (e) => stoneScore(scenario, state, player, e, false));
        if (t && stoneScore(scenario, state, player, t, false) > 0) {
          return abilityAction(u.id, STONE_OF_TEHEMUNDI_ID, t.id);
        }
      }
      const astral = opts.find((o) => o.abilityId === ASTRAL_REVELATION_ID);
      if (astral) {
        // The enemy unit closest to the army: the likeliest to be fought this turn and the next.
        const targets = astral.targets.map((id) => state.units[id]!);
        const near = (e: UnitState): number =>
          Math.min(
            ...mine.filter((f) => f.id !== u.id).map((f) => unitDistance(scenario, f, e)),
            99,
          );
        const t = best(targets, (e) => -near(e) * 1000 + profileOf(scenario, e).points);
        if (t) return abilityAction(u.id, ASTRAL_REVELATION_ID, t.id);
      }
      const wings = opts.find((o) => o.abilityId === WINGS_OF_TEPOK_ID);
      if (wings) {
        // Fly for the unit worth the most that does not fly and is free to move this turn.
        const targets = wings.targets
          .map((id) => state.units[id]!)
          .filter(
            (f) => !flies(scenario, state, f) && enemiesInCombat(scenario, state, f).length === 0,
          );
        const t = best(targets, (f) => profileOf(scenario, f).points);
        if (t) return abilityAction(u.id, WINGS_OF_TEPOK_ID, t.id);
      }
      // Scaled Protectors when an enemy unit is within 12" of the pack: the likeliest turn for it
      // to be attacked, where Rend counts for more than the cover or buffs it gives up.
      if (opts.some((o) => o.abilityId === SCALED_PROTECTORS_ID)) {
        const near = enemiesOf(scenario, state, player).some(
          (e) => unitDistance(scenario, u, e) <= 12,
        );
        if (near) return abilityAction(u.id, SCALED_PROTECTORS_ID);
      }
    }
    return null;
  }
  if (state.phase === 'shooting') {
    // Envenomed and Entangled once the Hunters have shot: on the target worth the most points.
    for (const u of mine) {
      const env = optionsOf(u).find((o) => o.abilityId === ENVENOMED_ID);
      if (!env) continue;
      const t = best(
        env.targets.map((id) => state.units[id]!),
        (e) => profileOf(scenario, e).points,
      );
      if (t) return abilityAction(u.id, ENVENOMED_ID, t.id);
    }
    // Scorching Splash once the Spawn of Chotec has shot all its attacks at one unit.
    for (const u of mine) {
      const splash = optionsOf(u).find((o) => o.abilityId === SCORCHING_SPLASH_ID);
      if (splash && splash.targets[0]) {
        return abilityAction(u.id, SCORCHING_SPLASH_ID, splash.targets[0]);
      }
    }
    return null;
  }
  if (state.phase !== 'charge') return null;
  const enemies = enemiesOf(scenario, state, player);
  // Shredding Charge as soon as the Lancers have charged: on Infantry if they can (+1 to each
  // roll), else on the target worth the most points.
  for (const u of mine) {
    const shred = optionsOf(u).find((o) => o.abilityId === SHREDDING_CHARGE_ID);
    if (!shred) continue;
    const t = best(
      shred.targets.map((id) => state.units[id]!),
      (e) => (hasKeyword(scenario, e, 'INFANTRY') ? 1000 : 0) + profileOf(scenario, e).points,
    );
    if (t) return abilityAction(u.id, SHREDDING_CHARGE_ID, t.id);
  }
  for (const u of mine) {
    const opts = optionsOf(u);
    // A Stegadon that took Stegadon Charge charges at once.
    const boosted = (state.effects ?? []).some(
      (e) => e.id === STEGADON_CHARGE_ID && e.targetUnit === u.id,
    );
    if (boosted && engine.unitOptions(state, u.id).some((o) => o.t === 'charge')) {
      return { t: 'charge', unit: u.id };
    }
    // Stegadon Charge when 2 dice are unlikely to reach the nearest enemy and 3 dice may.
    if (opts.some((o) => o.abilityId === STEGADON_CHARGE_ID)) {
      const gap = Math.min(...enemies.map((e) => unitDistance(scenario, u, e)), 99);
      if (gap > 7 && gap <= 11) return abilityAction(u.id, STEGADON_CHARGE_ID);
    }
  }
  return null;
}
