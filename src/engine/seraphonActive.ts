/**
 * Seraphon activated abilities (task M4h): Scry the Stars and Armour Cruncher (used with one
 * `ability` action), and the reaction to a declared spell, Coatl Familiar. Venomite Swarm, Ark of
 * Sotek, Star-venom, Blood Frenzy, Maim and Tear and Celestial Conduit are gone with the 2026
 * battletome (D1a). This module holds who may use each and what it
 * does; the effects that last are registered in `abilities/seraphon.ts`. Printed text is in
 * data/factions/seraphon.json; readings in docs/RULES-DECISIONS.md I104 and I105.
 */
import { clampFury } from '../rules/core/fury.js';
import { isWizard } from '../rules/factions/kroak.js';
import { abilitiesOf, addEffect } from './abilities/effects.js';
import { ARMOUR_CRUNCHER_ID, COATL_FAMILIAR_ID, SCRY_THE_STARS_ID } from './abilities/seraphon.js';
import { d6s, illegal, rollD6, type Ctx } from './ctx.js';
import { battleKey, usedThisBattle } from './relocate.js';
import {
  COMBAT_RANGE,
  enemiesInCombat,
  hasKeyword,
  opponent,
  profileOf,
  unitWhollyWithin,
  unitsOf,
  unitsWithin,
} from './query.js';
import type {
  Action,
  GameState,
  ReactionOption,
  Scenario,
  UnitId,
  UnitOption,
  UnitState,
} from './types.js';

type AbilityAction = Extract<Action, { t: 'ability' }>;
type AbilityOption = Extract<UnitOption, { t: 'ability' }>;

/** Armour Cruncher without spending a rage dice: the `ability` action id of that choice. */
export const ARMOUR_CRUNCHER_ROLL_ID = 'f6fe-3e8d-dd90-00b8:roll';

/** The abilities that are one `ability` action by the unit itself (the reactions are answers). */
export const SERAPHON_ACTIVATED_IDS: readonly string[] = [SCRY_THE_STARS_ID];

export const SCRY_RANGE = 18;
export const COATL_REACTION = 'coatlFamiliar';

const has = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

const usable = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' &&
  !profileOf(scenario, unit).isFactionTerrain &&
  !unit.isManifestation;

const usedByUnit = (unit: UnitState, id: string): boolean =>
  (unit.abilitiesUsed ?? []).includes(id);

function option(
  id: string,
  name: string,
  targets: UnitId[],
  extra: Partial<AbilityOption> = {},
): AbilityOption {
  return { ...extra, t: 'ability', abilityId: id, name, kind: 'activated', targets };
}

// ─── Options ────────────────────────────────────────────────────────────────────

/** Scry the Stars: "Once Per Battle (Army), Your Hero Phase". */
export function scryOptions(scenario: Scenario, state: GameState, unit: UnitState): UnitOption[] {
  if (state.phase !== 'hero' || state.active !== unit.owner || state.stack.length > 0) return [];
  if (!usable(scenario, unit) || !has(scenario, unit, SCRY_THE_STARS_ID)) return [];
  if ((state.players[unit.owner].usedOncePerBattle ?? []).includes(SCRY_THE_STARS_ID)) return [];
  // The dice are rolled first and the units are picked afterwards (R12): no target here.
  return scryCandidates(scenario, state, unit).length === 0
    ? []
    : [option(SCRY_THE_STARS_ID, 'Scry the Stars', [])];
}

/** The friendly Seraphon units Scry the Stars may protect: wholly within 18" (the unit itself too). */
export function scryCandidates(scenario: Scenario, state: GameState, unit: UnitState): UnitId[] {
  return unitsOf(state, unit.owner)
    .filter(
      (u) =>
        usable(scenario, u) &&
        hasKeyword(scenario, u, 'SERAPHON') &&
        (u.id === unit.id || unitWhollyWithin(scenario, unit, u, SCRY_RANGE)),
    )
    .map((u) => u.id);
}

/** The enemy units Armour Cruncher may still be used on (it does not stack on a target). */
function cruncherTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitId[] {
  return enemiesInCombat(scenario, state, unit)
    .filter(
      (e) =>
        !(state.effects ?? []).some(
          (x) => x.id === ARMOUR_CRUNCHER_ID && x.sourceUnit === unit.id && x.targetUnit === e.id,
        ),
    )
    .map((e) => e.id);
}

/**
 * Armour Cruncher: "Any Combat Phase", a start-of-combat ability (Core 13.1, owner 2026-11-20): the
 * targets it may take (enemies in combat with the unit, not already crunched by it). Spending a
 * rage dice needs one; rolling a dice does not (`anyPhase.ts` offers both).
 */
export function cruncherAvailable(scenario: Scenario, state: GameState, unit: UnitState): string[] {
  if (state.phase !== 'combat' || !usable(scenario, unit)) return [];
  if (!has(scenario, unit, ARMOUR_CRUNCHER_ID) || usedByUnit(unit, ARMOUR_CRUNCHER_ID)) return [];
  return cruncherTargets(scenario, state, unit);
}

// ─── Using them ─────────────────────────────────────────────────────────────────

function roll(ctx: Ctx, unit: UnitState, label: string, dice: number[]): void {
  ctx.events.push({ t: 'roll', player: unit.owner, label, dice });
}

function markUnit(unit: UnitState, id: string): void {
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), id];
}

/** Uses one of `SERAPHON_ACTIVATED_IDS`: the same checks as the options, then the roll. */
export function useSeraphonAbility(ctx: Ctx, action: AbilityAction): void {
  const { scenario, s } = ctx;
  const unit = s.units[action.unit];
  if (!unit) illegal('Unknown unit.');
  const opt = scryOptions(scenario, s, unit).find(
    (o): o is AbilityOption => o.t === 'ability' && o.abilityId === action.abilityId,
  );
  if (!opt) illegal(`${unit.name} cannot use that ability now.`);
  scryTheStars(ctx, unit);
}

/**
 * Scry the Stars: a dice for each battle round, rolled first (R12, owner 2026-11-19). Each 3+
 * gives Ward (5+) to a unit the player then picks (`chooseScry`); no 3+ gives nothing.
 */
function scryTheStars(ctx: Ctx, unit: UnitState): void {
  const { s } = ctx;
  const p = s.players[unit.owner];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), SCRY_THE_STARS_ID];
  markUnit(unit, SCRY_THE_STARS_ID);
  const dice = d6s(ctx, Math.max(1, s.round));
  roll(ctx, unit, 'Scry the Stars', dice);
  const successes = dice.filter((d) => d >= 3).length;
  const units = scryCandidates(ctx.scenario, s, unit);
  if (successes === 0 || units.length === 0) {
    ctx.events.push({
      t: 'note',
      text: `${unit.name} scries the stars: 0 of ${dice.length} dice on 3+.`,
    });
    return;
  }
  s.stack.push({ t: 'scry', player: unit.owner, unit: unit.id, dice, successes, units });
}

/** Answers the Scry the Stars pick: `value` is 1 to `successes` unit ids joined by commas. */
export function chooseScry(ctx: Ctx, value: string): void {
  const { s } = ctx;
  const frame = s.stack[s.stack.length - 1];
  if (frame?.t !== 'scry') illegal('There is no Scry the Stars to answer.');
  const max = Math.min(frame.successes, frame.units.length);
  const picks = [
    ...new Set(
      value
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
  if (picks.length < 1 || picks.length > max) illegal(`Pick 1 to ${max} units for Ward (5+).`);
  if (picks.some((id) => !frame.units.includes(id))) {
    illegal('Scry the Stars protects friendly Seraphon units wholly within 18".');
  }
  s.stack.pop();
  for (const id of picks) {
    addEffect(s, {
      id: SCRY_THE_STARS_ID,
      name: 'Scry the Stars',
      sourceUnit: frame.unit,
      targetUnit: id,
      owner: frame.player,
      expires: 'startOfNextTurn',
    });
  }
  ctx.events.push({
    t: 'note',
    text:
      `${s.units[frame.unit]!.name} scries the stars: ${frame.successes} of ${frame.dice.length} dice on 3+; ` +
      `${picks.map((id) => s.units[id]!.name).join(', ')} ${picks.length > 1 ? 'have' : 'has'} Ward (5+).`,
  });
}

/**
 * Armour Cruncher: "You can spend 1 rage dice. If you do: apply the effect, and if your
 * opponent's fury level is lower than yours they raise it by 1 (to 7). Otherwise, roll a dice:
 * on the target's Save or more, apply the effect" (I105). Spending always applies the -1 to
 * save rolls for the rest of the turn; not spending rolls for it.
 */
export function armourCruncher(ctx: Ctx, unit: UnitState, target: UnitState, spend: boolean): void {
  const { s, scenario } = ctx;
  const me = s.players[unit.owner];
  const them = s.players[opponent(unit.owner)];
  markUnit(unit, ARMOUR_CRUNCHER_ID);
  let applies: boolean;
  if (spend) {
    me.rageDice = Math.max(0, (me.rageDice ?? 0) - 1);
    applies = true;
    if ((them.furyLevel ?? 0) < (me.furyLevel ?? 0)) {
      them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
      ctx.events.push({
        t: 'note',
        text: `${unit.name}: Armour Cruncher raises the opponent's fury level to ${them.furyLevel}.`,
      });
    }
  } else {
    const die = rollD6(ctx);
    roll(ctx, unit, 'Armour Cruncher', [die]);
    applies = die >= profileOf(scenario, target).save;
  }
  if (!applies) return;
  addEffect(s, {
    id: ARMOUR_CRUNCHER_ID,
    name: 'Armour Cruncher',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `${unit.name}: Armour Cruncher gives ${target.name} -1 to save rolls for the rest of the turn.`,
  });
}

// ─── Reactions to a declared spell ──────────────────────────────────────────────

/**
 * The reactions a declared Spell ability of `caster` may be answered with: Coatl Familiar (a unit
 * carrying it, once per battle, with the caster within its combat range; the carrier itself
 * counts).
 */
export function castReactionOptions(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  taken: readonly { ability: string; unit: UnitId }[] = [],
): ReactionOption[] {
  if (!hasKeyword(scenario, caster, 'SERAPHON') || !isWizard(scenario, caster)) return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, caster.owner)) {
    if (!usable(scenario, u)) continue;
    if (
      has(scenario, u, COATL_FAMILIAR_ID) &&
      !usedThisBattle(state, u, COATL_FAMILIAR_ID) &&
      !taken.some((t) => t.ability === COATL_REACTION && t.unit === u.id) &&
      (u.id === caster.id || unitsWithin(scenario, u, caster, COMBAT_RANGE))
    ) {
      out.push({ ability: COATL_REACTION, unit: u.id, cost: 0 });
    }
  }
  return out;
}

/** Marks Coatl Familiar as used (once per battle). */
export function spendCastReaction(ctx: Ctx, unit: UnitState): void {
  const p = ctx.s.players[unit.owner];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), battleKey(unit, COATL_FAMILIAR_ID)];
}
