/**
 * The other 2026 Seraphon warscroll abilities (task D1g), from data/factions/seraphon.json.
 * Registered by the Seraphon extension (`seraphonExtension.ts`).
 *
 * - Thick Scales (Kroxigor, Kroxigor Warspawned), passive: -1 to the Rend of ranged weapons used
 *   for shooting attacks that target the unit (I297).
 * - Enforcer of the Great Plan (Saurus Scar-Veteran, on foot and on Carnosaur), Once Per Turn
 *   (Army), Any Combat Phase: for the rest of the turn, the unit's Relic Celestite Weapon has
 *   Crit (2 Hits) and +X Attacks, X being the asterisms witnessed when it is used. Offered in the
 *   start-of-combat window of each combat phase, to a unit in combat (I298).
 * - Devour (Saurus Scar-Veteran on Carnosaur), Once Per Turn (Army), Any Combat Phase: pick an
 *   enemy unit in combat and roll a dice (3 dice if it has 10 or more models); each roll above
 *   its Health slays a model, then Heal (X), X the models slain. Offered in the same window (I600).
 * - Wings of Tepok (Skink Starpriest), Once Per Turn (Army), Your Hero Phase: a visible friendly
 *   Seraphon unit wholly within 12"; on a 2+ it has Fly until the start of the player's next turn
 *   (I601).
 * - Envenomed and Entangled (Hunters of Huanchi), Once Per Turn (Army), Any Shooting Phase: an
 *   enemy unit its Bolas or Dartpipe shot at this turn; on a 3+ the target rolls 1 dice fewer for
 *   charge rolls (to a minimum of 1) until the start of the player's next turn. Offered after the
 *   unit has shot, in the shooting phase (I602).
 */
import {
  abilitiesOf,
  addEffect,
  hasEffectiveKeyword,
  registerAbility,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import type { PlayerId } from '../../engine/types.js';
import { d6s, illegal } from '../../engine/ctx.js';
import { healUnit, slayOneModel } from '../../engine/damage.js';
import {
  aliveIndices,
  enemiesInCombat,
  hasKeyword,
  isFactionTerrainUnit,
  profileOf,
  unitsOf,
  unitWhollyWithin,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type { Weapon } from '../../data/profile.js';
import type {
  Decision,
  GameState,
  ReactionOption,
  Scenario,
  UnitId,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import { asterismCount } from './seraphon.js';

export const THICK_SCALES_IDS = ['c452-58ba-e612-df07', '0570-cf1b-37ea-1473'] as const;
/** Enforcer of the Great Plan: the Saurus Scar-Veteran's, then the one on Carnosaur. */
export const ENFORCER_IDS = ['4a4c-b268-8ec0-3a38', '61ac-f0b3-3667-7b0f'] as const;
/** The army's once-per-turn mark for Enforcer of the Great Plan, whichever warscroll used it. */
export const ENFORCER_USED = 'enforcer-of-the-great-plan';
/** Enforcer of the Great Plan's effect on the user, for the rest of the turn. */
export const ENFORCER_EFFECT_ID = 'enforcer-of-the-great-plan:effect';
const RELIC_CELESTITE_WEAPON = 'Relic Celestite Weapon';

// ─── Thick Scales ─────────────────────────────────────────────────────────────

for (const id of THICK_SCALES_IDS) {
  registerAbility({
    id,
    name: 'Thick Scales',
    kind: 'passive',
    bsdata: true,
    defenceModifiers: (self, sit) =>
      sit.target.id === self.id && sit.mode === 'shoot' && sit.weapon.kind === 'ranged'
        ? [{ stat: 'rend', value: -1, source: 'Thick Scales' }]
        : [],
  });
}

// ─── Enforcer of the Great Plan ───────────────────────────────────────────────

const enforcerIdOf = (scenario: Scenario, unit: UnitState): string | undefined =>
  abilitiesOf(scenario, unit).find((a) => (ENFORCER_IDS as readonly string[]).includes(a.id))?.id;

/** Enforcer of the Great Plan, offered at the start of any combat phase to a unit in combat. */
export function enforcerOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  const id = enforcerIdOf(scenario, unit);
  if (
    !id ||
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    isFactionTerrainUnit(scenario, unit) ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(ENFORCER_USED) ||
    enemiesInCombat(scenario, state, unit).length === 0
  ) {
    return [];
  }
  return [
    {
      ability: 'pack',
      abilityId: id,
      name: 'Enforcer of the Great Plan',
      unit: unit.id,
      cost: 0,
      targets: [],
    },
  ];
}

export function useEnforcer(ctx: Ctx, unit: UnitState): void {
  if (enforcerOptions(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Enforcer of the Great Plan cannot be used now.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), ENFORCER_USED];
  const x = asterismCount(ctx.scenario, ctx.s, unit.owner);
  addEffect(ctx.s, {
    id: ENFORCER_EFFECT_ID,
    name: 'Enforcer of the Great Plan',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
    data: { attacks: x },
  });
  ctx.events.push({
    t: 'note',
    text:
      `Enforcer of the Great Plan: ${unit.name}'s ${RELIC_CELESTITE_WEAPON} has Crit (2 Hits)` +
      (x > 0 ? ` and +${x} Attacks` : '') +
      ' for the rest of the turn.',
  });
}

/** The Relic Celestite Weapon with Crit (2 Hits) and `x` more attacks. */
function enforced(weapon: Weapon, x: number): Weapon {
  if (weapon.name !== RELIC_CELESTITE_WEAPON) return weapon;
  const crit = weapon.abilities.some((a) => a.t === 'crit2Hits');
  return {
    ...weapon,
    attacks: { ...weapon.attacks, plus: weapon.attacks.plus + x },
    abilities: crit ? weapon.abilities : [...weapon.abilities, { t: 'crit2Hits' }],
    abilityText: crit ? weapon.abilityText : [...weapon.abilityText, 'Crit (2 Hits)'],
  };
}

for (const id of ENFORCER_IDS) {
  registerAbility({ id, name: 'Enforcer of the Great Plan', kind: 'activated', bsdata: true });
}
registerAbility({
  id: ENFORCER_EFFECT_ID,
  name: 'Enforcer of the Great Plan',
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id ? enforced(weapon, Number(eff.data?.attacks ?? 0)) : weapon,
});

// ─── Devour ───────────────────────────────────────────────────────────────────

export const DEVOUR_ID = '5c88-899a-7a7b-c3c1';

/** Enemy units in combat with `unit` that Devour can pick. */
export const devourTargets = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  enemiesInCombat(scenario, state, unit).filter(
    (e) => e.status === 'battlefield' && !isFactionTerrainUnit(scenario, e),
  );

/** Devour's dice against `target`: 3 if it has 10 or more models, else 1. */
export const devourDice = (target: UnitState): number =>
  aliveIndices(target).length >= 10 ? 3 : 1;

/** Devour, offered at the start of any combat phase to the bearer in combat. */
export function devourOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(DEVOUR_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === DEVOUR_ID)
  ) {
    return [];
  }
  const targets = devourTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          ability: 'pack',
          abilityId: DEVOUR_ID,
          name: 'Devour',
          unit: unit.id,
          cost: 0,
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useDevour(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const option = devourOptions(ctx.scenario, ctx.s, unit)[0];
  if (!option) illegal('Devour cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !(option.targets ?? []).includes(target.id)) {
    illegal('Devour: pick an enemy unit in combat with this unit.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), DEVOUR_ID];
  const health = profileOf(ctx.scenario, target).health;
  const dice = d6s(ctx, devourDice(target));
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Devour', dice });
  let slain = 0;
  for (const d of dice) {
    if (d <= health || target.status !== 'battlefield') continue;
    slayOneModel(ctx, target, 'Devour');
    slain++;
  }
  ctx.events.push({
    t: 'note',
    text:
      slain === 0
        ? `Devour: no roll above ${target.name}'s Health of ${health}.`
        : `Devour: ${slain} ${slain === 1 ? 'model' : 'models'} of ${target.name} slain.`,
  });
  if (slain > 0) healUnit(ctx, unit, slain, 'Devour');
}

registerAbility({ id: DEVOUR_ID, name: 'Devour', kind: 'activated', bsdata: true });

// ─── Wings of Tepok ───────────────────────────────────────────────────────────

export const WINGS_OF_TEPOK_ID = '6ae0-72fc-04af-4b7b';
/** Wings of Tepok's Fly on its target, until the start of the player's next turn. */
export const WINGS_OF_TEPOK_FLY_ID = '6ae0-72fc-04af-4b7b:fly';
const WINGS_RANGE = 12;

/** Visible friendly SERAPHON units wholly within 12" of `unit` that Wings of Tepok can pick. */
export const wingsTargets = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  unitsOf(state, unit.owner).filter(
    (t) =>
      t.status === 'battlefield' &&
      !t.isManifestation &&
      !isFactionTerrainUnit(scenario, t) &&
      hasKeyword(scenario, t, 'SERAPHON') &&
      unitWhollyWithin(scenario, unit, t, WINGS_RANGE) &&
      (t.id === unit.id || isUnitVisible(scenario, state, unit, t)),
  );

/** Wings of Tepok in the bearer's own hero phase, once a turn for the army. */
export function wingsOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'hero' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(WINGS_OF_TEPOK_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === WINGS_OF_TEPOK_ID)
  ) {
    return [];
  }
  const targets = wingsTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: WINGS_OF_TEPOK_ID,
          name: 'Wings of Tepok',
          kind: 'activated',
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useWings(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = wingsOptions(ctx.scenario, ctx.s, unit, decision)[0];
  if (!option || option.t !== 'ability') illegal('Wings of Tepok cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !option.targets.includes(target.id)) {
    illegal('Wings of Tepok: pick a visible friendly Seraphon unit wholly within 12".');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), WINGS_OF_TEPOK_ID];
  const [die = 1] = d6s(ctx, 1);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Wings of Tepok', dice: [die] });
  if (die < 2) {
    ctx.events.push({ t: 'note', text: `Wings of Tepok: ${die}, no effect.` });
    return;
  }
  addEffect(ctx.s, {
    id: WINGS_OF_TEPOK_FLY_ID,
    name: 'Wings of Tepok (Fly)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Wings of Tepok: ${die}. ${target.name} has Fly until the start of your next turn.`,
  });
}

/** Whether `unit` already has Fly, so Wings of Tepok would add nothing. */
export const flies = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  hasEffectiveKeyword(scenario, state, unit, 'FLY');

registerAbility({ id: WINGS_OF_TEPOK_ID, name: 'Wings of Tepok', kind: 'activated', bsdata: true });
registerAbility({
  id: WINGS_OF_TEPOK_FLY_ID,
  name: 'Wings of Tepok (Fly)',
  kind: 'activated',
  effectGrants: (eff, u) => (u.id === eff.targetUnit ? { keywords: ['FLY'] } : {}),
});

// ─── Envenomed and Entangled ──────────────────────────────────────────────────

export const ENVENOMED_ID = 'dc86-41e3-0076-73f1';
const BOLAS = 'Bolas or Dartpipe';
/** The mark on a unit whose Bolas or Dartpipe shot at `target` this turn (cleared each turn). */
const shotMark = (target: UnitId): string => `${ENVENOMED_ID}:shot:${target}`;

/** After each action: record the enemy units a Bolas or Dartpipe of `player`'s shot at. */
export function envenomedAfterAction(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t !== 'attacks' || e.mode !== 'shoot' || e.weapon !== BOLAS) continue;
    const unit = ctx.s.units[e.attacker];
    if (!unit || unit.owner !== player) continue;
    if (!abilitiesOf(ctx.scenario, unit).some((a) => a.id === ENVENOMED_ID)) continue;
    const mark = shotMark(e.target);
    if (!(unit.abilitiesUsed ?? []).includes(mark)) {
      unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), mark];
    }
  }
}

/** Envenomed and Entangled in a shooting phase, on the units this unit's Bolas shot at. */
export function envenomedOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'shooting' ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(ENVENOMED_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === ENVENOMED_ID)
  ) {
    return [];
  }
  const targets = (unit.abilitiesUsed ?? [])
    .filter((m) => m.startsWith(`${ENVENOMED_ID}:shot:`))
    .map((m) => state.units[m.slice(`${ENVENOMED_ID}:shot:`.length)])
    .filter((t): t is UnitState => !!t && t.status === 'battlefield');
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: ENVENOMED_ID,
          name: 'Envenomed and Entangled',
          kind: 'activated',
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useEnvenomed(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = envenomedOptions(ctx.scenario, ctx.s, unit, decision)[0];
  if (!option || option.t !== 'ability') illegal('Envenomed and Entangled cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !option.targets.includes(target.id)) {
    illegal('Envenomed and Entangled: pick an enemy unit this unit shot at this turn.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), ENVENOMED_ID];
  const [die = 1] = d6s(ctx, 1);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Envenomed and Entangled', dice: [die] });
  if (die < 3) {
    ctx.events.push({ t: 'note', text: `Envenomed and Entangled: ${die}, no effect.` });
    return;
  }
  addEffect(ctx.s, {
    id: ENVENOMED_ID,
    name: 'Envenomed and Entangled (1 charge die fewer)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Envenomed and Entangled: ${die}. ${target.name} rolls 1 dice fewer for charge rolls until the start of your next turn.`,
  });
}

registerAbility({
  id: ENVENOMED_ID,
  name: 'Envenomed and Entangled',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff, u) => (u.id === eff.targetUnit ? { chargeDiceFewer: 1 } : {}),
});

// ─── Scaled Protectors (Sunblood Pack) ────────────────────────────────────────

/** The Sunblood Pack's Scaled Protectors (The Jaws of Itzl's ability of that name is 28b6). */
export const SCALED_PROTECTORS_ID = '0c76-2101-7a61-c56c';
/** Its effect: save rolls for the unit ignore modifiers until the start of the player's next turn. */
export const SCALED_PROTECTORS_EFFECT_ID = '0c76-2101-7a61-c56c:effect';

/** Scaled Protectors in the unit's own hero phase, once a turn for the army, on itself. */
export function scaledProtectorsOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    decision.phase !== 'hero' ||
    state.active !== unit.owner ||
    state.stack.length !== 0 ||
    unit.status !== 'battlefield' ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(SCALED_PROTECTORS_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === SCALED_PROTECTORS_ID)
  ) {
    return [];
  }
  return [
    {
      t: 'ability',
      abilityId: SCALED_PROTECTORS_ID,
      name: 'Scaled Protectors',
      kind: 'activated',
      targets: [],
    },
  ];
}

export function useScaledProtectors(ctx: Ctx, unit: UnitState): void {
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (scaledProtectorsOptions(ctx.scenario, ctx.s, unit, decision).length === 0) {
    illegal('Scaled Protectors cannot be used now.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), SCALED_PROTECTORS_ID];
  addEffect(ctx.s, {
    id: SCALED_PROTECTORS_EFFECT_ID,
    name: 'Scaled Protectors (ignore save modifiers)',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Scaled Protectors: ${unit.name} ignores modifiers to save rolls until the start of your next turn.`,
  });
}

registerAbility({
  id: SCALED_PROTECTORS_ID,
  name: 'Scaled Protectors',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: SCALED_PROTECTORS_EFFECT_ID,
  name: 'Scaled Protectors (ignore save modifiers)',
  kind: 'activated',
  effectGrants: (eff, u) => (u.id === eff.targetUnit ? { ignoreSaveModifiers: true } : {}),
});
