/**
 * Starspawned (Sunblood Pack, M4f), kept apart from the ability registrations because damage
 * allocation calls it. Reading: docs/RULES-DECISIONS.md I101.
 */
import type { Ctx } from './ctx.js';
import { addEffect, effectsOnUnit, ignoreFirstDamageDefinitions } from './abilities/effects.js';
import { hasKeyword, profileOf, unitWhollyWithin, unitsOf } from './query.js';
import type { UnitState } from './types.js';

export const STARSPAWNED_ID = 'f571-744e-c103-8568';

const STARSPAWNED_USED = `${STARSPAWNED_ID}:used`;

/**
 * Starspawned: the first damage point that would be allocated to a Saurus or Kroxigor unit each
 * phase, while it is wholly within 12" of a friendly unit with the ability, is ignored. Returns
 * the damage still to be allocated.
 */
export function applyStarspawned(ctx: Ctx, unit: UnitState, amount: number): number {
  if (amount <= 0) return amount;
  amount = applyIgnoreFirst(ctx, unit, amount);
  if (amount <= 0) return amount;
  amount = applyFirstDamageAbilities(ctx, unit, amount);
  if (amount <= 0) return amount;
  const { scenario, s } = ctx;
  if (!hasKeyword(scenario, unit, 'SAURUS') && !hasKeyword(scenario, unit, 'KROXIGOR')) {
    return amount;
  }
  if (effectsOnUnit(s, unit.id).some((e) => e.id === STARSPAWNED_USED)) return amount;
  const source = unitsOf(s, unit.owner).find(
    (o) =>
      profileOf(scenario, o).abilities.some((a) => a.id === STARSPAWNED_ID) &&
      unitWhollyWithin(scenario, o, unit, 12),
  );
  if (!source) return amount;
  addEffect(s, {
    id: STARSPAWNED_USED,
    name: 'Starspawned',
    sourceUnit: source.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
  });
  ctx.events.push({ t: 'note', text: 'Starspawned: 1 damage point ignored' });
  return amount - 1;
}

/**
 * An effect on `unit` with `data.ignoreFirstDamage` (Covenant of the Iron Heart on 6+): the first
 * damage point that would be allocated to it each phase is ignored. Returns the damage left.
 */
function applyIgnoreFirst(ctx: Ctx, unit: UnitState, amount: number): number {
  const effects = effectsOnUnit(ctx.s, unit.id);
  const eff = effects.find((e) => e.data?.ignoreFirstDamage === true);
  if (!eff) return amount;
  const used = `${eff.id}:ignored`;
  if (effects.some((e) => e.id === used)) return amount;
  addEffect(ctx.s, {
    id: used,
    name: eff.name,
    sourceUnit: eff.sourceUnit,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
  });
  ctx.events.push({ t: 'note', text: `${eff.name}: 1 damage point ignored` });
  return amount - 1;
}

/**
 * Registered abilities that ignore the first damage point allocated to a unit each phase
 * (`ignoresFirstDamage`, A Choice Cut): each ignores 1 point once per phase. Returns the damage
 * left.
 */
function applyFirstDamageAbilities(ctx: Ctx, unit: UnitState, amount: number): number {
  for (const def of ignoreFirstDamageDefinitions()) {
    if (amount <= 0) break;
    if (!def.ignoresFirstDamage!(ctx.scenario, ctx.s, unit)) continue;
    const used = `${def.id}:ignored`;
    if (effectsOnUnit(ctx.s, unit.id).some((e) => e.id === used)) continue;
    addEffect(ctx.s, {
      id: used,
      name: def.name,
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'phase',
    });
    ctx.events.push({ t: 'note', text: `${def.name}: 1 damage point ignored` });
    amount -= 1;
  }
  return amount;
}
