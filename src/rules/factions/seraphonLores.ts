/**
 * The 2026 Seraphon spells and prayers (task D1f), from data/lores.json. Registered by the
 * Seraphon extension (`seraphonExtension.ts`). Each effect is registered under its spell's or
 * prayer's own id, so Expert Beasthandlers (I285) reaches them.
 *
 * Prayers to the Old Ones:
 * - Bite of Chotec, chanting value 4, Unlimited: a visible friendly Seraphon unit wholly within
 *   12" of the chanter (and on 8+ a second one); until the start of the chanter's next hero
 *   phase the targets' melee weapons have Crit (2 Hits), Companion weapons included (I291).
 * - Teachings of Tepok, chanting value 3: a visible friendly Seraphon unit wholly within 12";
 *   for the rest of the turn, while it contests an objective its player controls, attacks that
 *   target it lose Charge (+1 Damage), and on 7+ every weapon ability but Companion (I292).
 * - Speed of Huanchi, chanting value 4: a visible friendly Skink unit wholly within 12", not set
 *   up this turn and not in combat, moves 5" (8" on 7+), never into combat; it can still move in
 *   its movement phase, but from then on it counts as having run this turn (I293).
 *
 * Lore of Celestial Manipulation:
 * - Empower Celestite, casting value 7, Unlimited: a visible friendly Saurus or Kroxigor unit
 *   wholly within 12" of the caster gets +1 Rend on its melee weapons for the rest of the turn;
 *   a modifier, so not on Companion weapons unless Expert Beasthandlers applies (I294).
 * - Comet's Call, casting value 6: the enemy units within 3" of a point within 18" of the caster
 *   each take D3 mortal damage; the caster picks the units, which must fit around one point
 *   (I295).
 * - Celestial Reinforcements, casting value 7: a destroyed friendly non-Hero non-Monster Seraphon
 *   unit comes back with half its models (rounded up), wholly within 12" of the caster and more
 *   than 9" from enemy units; -1 to the casting roll in the enemy turn (Magical Intervention)
 *   (I296).
 */
import { addEffect, registerAbility } from '../../engine/abilities/effects.js';
import { targetsAroundPoint } from '../../engine/abilities/magic.js';
import { rollD3 } from '../../engine/ctx.js';
import { applyMortalDamage } from '../../engine/damage.js';
import type { AbilityTargetSpec } from '../../engine/abilities/types.js';
import type { Weapon } from '../../data/profile.js';
import type { Ctx } from '../../engine/ctx.js';
import { aliveIndices, hasKeyword, inCombat } from '../../engine/query.js';
import { contestedObjective } from '../core/objectives.js';
import type { GameState, PlayerId, PlayerState, Scenario, UnitState } from '../../engine/types.js';

export const BITE_OF_CHOTEC_ID = '8fd4-abe8-9d27-7a89';
export const TEACHINGS_OF_TEPOK_ID = 'f90e-d966-2a14-1a2a';
export const SPEED_OF_HUANCHI_ID = '4d0b-0923-3fed-981d';
export const EMPOWER_CELESTITE_ID = 'e0c2-6f59-3b19-9e51';
export const COMETS_CALL_ID = '78d-5a7e-a6c9-7674';
export const CELESTIAL_REINFORCEMENTS_ID = '6086-ce9b-38be-28b2';

/** The range of the Seraphon spells and prayers that pick a friendly unit. */
const LORE_RANGE = 12;

/** A visible friendly SERAPHON unit wholly within 12" of the caster or chanter. */
const FRIENDLY_SERAPHON: AbilityTargetSpec = {
  side: 'friendly',
  range: LORE_RANGE,
  whollyWithin: true,
  keywords: ['SERAPHON'],
  filter: (_scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
    !t.isManifestation,
};

/** `weapon` with Crit (2 Hits), if it is a melee weapon that lacks it. */
function withCrit2Hits(weapon: Weapon): Weapon {
  if (weapon.kind !== 'melee' || weapon.abilities.some((a) => a.t === 'crit2Hits')) return weapon;
  return {
    ...weapon,
    abilities: [...weapon.abilities, { t: 'crit2Hits' }],
    abilityText: [...weapon.abilityText, 'Crit (2 Hits)'],
  };
}

/**
 * Bite of Chotec: Crit (2 Hits) on the targets' melee weapons until the start of the chanter's
 * next turn (its hero phase opens it). A weapon ability, not a modifier, so the Companion rule
 * does not hold it back (as Itzl the Tamer, I80); a weapon with another Crit ability picks the
 * better one, as any weapon with two (I291).
 */
registerAbility({
  id: BITE_OF_CHOTEC_ID,
  name: 'Bite of Chotec',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: 8,
  highChantSecondTarget: true,
  unlimited: true,
  target: FRIENDLY_SERAPHON,
  resolve: ({ ctx, unit, target, secondTarget, roll }) => {
    const targets = [target];
    if ((roll ?? 0) >= 8 && secondTarget && secondTarget.id !== target?.id) {
      targets.push(secondTarget);
    }
    for (const t of targets) {
      if (!t) continue;
      addEffect(ctx.s, {
        id: BITE_OF_CHOTEC_ID,
        name: 'Bite of Chotec',
        sourceUnit: unit.id,
        targetUnit: t.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
    }
  },
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id ? withCrit2Hits(weapon) : weapon,
});

/**
 * Whether `unit` contests an objective that `player` controls: one of its models is on an
 * objective whose controller is `player`.
 */
export function contestsControlledObjective(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  player: UnitState['owner'],
): boolean {
  if (unit.status !== 'battlefield') return false;
  return aliveIndices(unit).some((i) => {
    const o = contestedObjective(scenario, unit, i, state);
    return !!o && state.objectives.some((x) => x.id === o.id && x.controller === player);
  });
}

/**
 * Teachings of Tepok: for the rest of the turn ("until the start of the next turn"), while the
 * target contests an objective its player controls, attacks that target it ignore Charge (+1
 * Damage); on 7+ they ignore every weapon ability but Companion. Checked at each attack, so a
 * unit that steps off the objective or loses it loses the protection (I292).
 */
registerAbility({
  id: TEACHINGS_OF_TEPOK_ID,
  name: 'Teachings of Tepok',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  target: FRIENDLY_SERAPHON,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    addEffect(ctx.s, {
      id: TEACHINGS_OF_TEPOK_ID,
      name: 'Teachings of Tepok',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'turn',
      data: { all: (roll ?? 0) >= 7 },
    });
  },
  effectWeaponAgainst: (eff, sit, scenario, state) => {
    if (sit.target.id !== eff.targetUnit) return undefined;
    if (!contestsControlledObjective(scenario, state, sit.target, eff.owner)) return undefined;
    const w = sit.weapon;
    const keep = eff.data?.all
      ? (a: Weapon['abilities'][number]) => a.t === 'companion'
      : (a: Weapon['abilities'][number]) => a.t !== 'chargeDamage';
    if (w.abilities.every(keep)) return undefined;
    return {
      ...w,
      abilities: w.abilities.filter(keep),
      abilityText: w.abilityText.filter((t) =>
        eff.data?.all ? /companion/i.test(t) : !/^charge \(/i.test(t),
      ),
    };
  },
});

/** Speed of Huanchi's move, and the farther move on a chanting roll of 7+. */
const HUANCHI_MOVE = 5;
const HUANCHI_FAR_MOVE = 8;
const HUANCHI_FAR_ROLL = 7;

/**
 * Speed of Huanchi: the target moves 5" now (8" on 7+), never into combat. The move does not
 * use up the unit's move in its movement phase; at the start of the shooting phase the unit
 * counts as having run (it shoots and charges only where a run allows), unless it retreated
 * (I293).
 */
registerAbility({
  id: SPEED_OF_HUANCHI_ID,
  name: 'Speed of Huanchi',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  target: {
    side: 'friendly',
    range: LORE_RANGE,
    whollyWithin: true,
    keywords: ['SKINK'],
    filter: (scenario, state, _source, t) =>
      !t.isManifestation && !t.setUpThisTurn && !inCombat(scenario, state, t),
  },
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target || target.status !== 'battlefield') return;
    addEffect(ctx.s, {
      id: SPEED_OF_HUANCHI_ID,
      name: 'Speed of Huanchi',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'turn',
    });
    ctx.s.stack.push({
      t: 'place',
      unit: target.id,
      reason: 'normal',
      allowance: (roll ?? 0) >= HUANCHI_FAR_ROLL ? HUANCHI_FAR_MOVE : HUANCHI_MOVE,
      dice: [],
      neverInCombat: true,
      extraMove: true,
    });
  },
});

/**
 * At the start of `player`'s shooting phase, the units Speed of Huanchi moved this turn count as
 * having run (a unit that retreated stays as it is).
 */
export function huanchiStartOfPhase(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  if (s.phase !== 'shooting' || s.active !== player) return;
  for (const eff of s.effects ?? []) {
    if (eff.id !== SPEED_OF_HUANCHI_ID || eff.owner !== player) continue;
    const u = s.units[eff.targetUnit];
    if (u && u.moved !== 'retreat') u.moved = 'run';
  }
}

/**
 * Empower Celestite: +1 Rend on the target's melee weapons for the rest of the turn. An attack
 * modifier, so the Companion rule holds it back from Companion weapons (the Cold Ones' jaws),
 * unless Expert Beasthandlers lets the Seraphon's spells reach them (I285, I294).
 */
registerAbility({
  id: EMPOWER_CELESTITE_ID,
  name: 'Empower Celestite',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  unlimited: true,
  target: {
    side: 'friendly',
    range: LORE_RANGE,
    whollyWithin: true,
    filter: (scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
      !t.isManifestation &&
      (hasKeyword(scenario, t, 'SAURUS') || hasKeyword(scenario, t, 'KROXIGOR')),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    addEffect(ctx.s, {
      id: EMPOWER_CELESTITE_ID,
      name: 'Empower Celestite',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'turn',
    });
  },
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.weapon.kind === 'melee'
      ? [{ stat: 'rend', value: 1, source: 'Empower Celestite' }]
      : [],
});

/** Comet's Call: the point is within 18" of the caster, the targets within 3" of it. */
const COMET_REACH = 18;
const COMET_SPREAD = 3;
/** More enemy units than this never fit within 3" of one point. */
const COMET_MAX_TARGETS = 10;

/**
 * Comet's Call: D3 mortal damage on each enemy unit within 3" of a point within 18" of the
 * caster. The caster picks the units (as Black Horror of Ulgu, I167), and they must all fit
 * around one such point; leaving one out only spares the enemy, so the reading costs the
 * caster nothing (I295).
 */
registerAbility({
  id: COMETS_CALL_ID,
  name: "Comet's Call",
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  maxTargets: COMET_MAX_TARGETS,
  target: { side: 'enemy', range: COMET_REACH + COMET_SPREAD },
  targetsTogether: (scenario, _state, caster, targets) =>
    targetsAroundPoint(scenario, caster, targets, COMET_REACH, COMET_SPREAD),
  resolve: ({ ctx, unit, target, targets }) => {
    for (const t of targets ?? (target ? [target] : [])) {
      if (t.status !== 'battlefield') continue;
      const dmg = rollD3(ctx, unit.owner, "Comet's Call");
      applyMortalDamage(ctx, t, dmg, "Comet's Call");
    }
  },
});

/** How far from the caster Celestial Reinforcements sets up the replacement unit, wholly within. */
const REINFORCEMENTS_RANGE = 12;

/**
 * Celestial Reinforcements' targets for `player`: destroyed friendly Seraphon units that are not
 * Heroes, Monsters or manifestations, and have not been replaced already (core 24.2).
 */
export function reinforcementTargets(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        u.status === 'destroyed' &&
        !u.replaced &&
        !u.isManifestation &&
        hasKeyword(scenario, u, 'SERAPHON') &&
        !hasKeyword(scenario, u, 'HERO') &&
        !hasKeyword(scenario, u, 'MONSTER'),
    );
}

/**
 * Celestial Reinforcements: a replacement unit with half the target's models (rounded up),
 * damage cleared, set up wholly within 12" of the caster and more than 9" from all enemy units,
 * as The Land Awakens (core 24.2: it cannot be replaced again). A pass at the set-up undoes the
 * replacement; the spell was still cast (I296).
 */
registerAbility({
  id: CELESTIAL_REINFORCEMENTS_ID,
  name: 'Celestial Reinforcements',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  enemyTurnCastingModifier: -1,
  // The battlefield search is not used: `destroyedTargets` names the targets.
  target: { side: 'friendly', range: REINFORCEMENTS_RANGE },
  destroyedTargets: (scenario, state, caster) =>
    reinforcementTargets(scenario, state, caster.owner),
  resolve: ({ ctx, unit, target }) => {
    const { s } = ctx;
    if (!target || target.status !== 'destroyed' || target.replaced) return;
    const undo = {
      unit: JSON.parse(JSON.stringify(target)) as UnitState,
      player: JSON.parse(JSON.stringify(s.players[target.owner])) as PlayerState,
    };
    const keep = Math.ceil(target.models.length / 2);
    target.models.forEach((m, i) => {
      m.alive = i < keep;
    });
    target.damage = 0;
    target.maxModels = keep;
    target.replaced = true;
    // Start the set-up beside the caster.
    const at = unit.models.find((m) => m.alive)!;
    target.models.forEach((m) => Object.assign(m, { x: at.x, y: at.y }));
    ctx.events.push({
      t: 'note',
      text: `Celestial Reinforcements: ${target.name} returns with ${keep} model${keep === 1 ? '' : 's'} wholly within ${REINFORCEMENTS_RANGE}" of ${unit.name}.`,
    });
    s.stack.push({
      t: 'place',
      unit: target.id,
      reason: 'replacement',
      allowance: 0,
      dice: [],
      replacement: {
        undo,
        near: { units: [unit.id], range: REINFORCEMENTS_RANGE, wholly: true },
      },
    });
  },
});
