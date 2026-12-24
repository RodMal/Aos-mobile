/**
 * Allocating damage to a unit and removing casualties. Damage points go into the unit's
 * pool; each time the pool reaches the unit's Health a model is slain and the pool resets.
 * The engine picks the casualties: non-champions first, then the model furthest from the
 * enemy, never breaking coherency when a choice keeps it.
 */
import {
  baseFootprint,
  boundingRadius,
  checkCoherencyFootprints,
  footprintGapAtLeast,
  footprintInsidePolygon,
  footprintOverlapsPolygon,
  footprintsOverlap,
  withinCoherencyRange,
  type Footprint,
} from '../geom/index.js';
import {
  addEffect,
  avoidedAutoDestroy,
  coherencyRangeOf,
  effectiveWard,
  healingPrevented,
  isMagicDamageSource,
  isSpellDamageSource,
  keptModelsOf,
  savedFromDestruction,
  spellDamageIgnored,
  unitGrants,
  wardRollModifier,
  wardRolled,
  wardsSaved,
} from './abilities/effects.js';
import { hasMultipleParts, vortexSlain } from './abilities/manifestations.js';
import { countModels, startingSize } from './addedModels.js';
import { rollWard } from './attack.js';
import { rollD3, type Ctx } from './ctx.js';
import { damagePoolHookFor } from './damagePool.js';
import { closestFeatureWithoutToken, giveOvergrownToken } from './overgrowth.js';
import { applyStarspawned } from './starspawned.js';
import { boardPolygon } from './movement.js';
import { canStandOn } from '../data/battlefield.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  DIST_EPS,
  modelFootprint,
  opponent,
  profileOf,
  unitFootprints,
  unitsOf,
} from './query.js';
import type { GameState, MortalFollowUp, Scenario, UnitState } from './types.js';
import {
  recordDamageAllocatedForTactics,
  recordUnitDestroyedForTactics,
} from '../rules/core/battleTactics.js';
import { battleplanRules } from '../rules/battleplans/index.js';

export type StepCtx = Ctx;

export interface DamageResult {
  taken: number;
  slain: number;
  destroyed: boolean;
}

/**
 * Allocates `amount` damage points (wards already rolled) to `unit`, removes the slain
 * models and emits a `damage` event.
 */
export function allocateDamage(
  ctx: Ctx,
  unit: UnitState,
  amount: number,
  source: string,
): DamageResult {
  if (unit.status !== 'battlefield' || amount <= 0) return { taken: 0, slain: 0, destroyed: false };
  amount = applyStarspawned(ctx, unit, amount);
  if (amount <= 0) return { taken: 0, slain: 0, destroyed: false };
  recordDamageAllocatedForTactics(ctx.s, unit.id, ctx.s.phase);
  const health = profileOf(ctx.scenario, unit).health;
  let slain = 0;
  unit.damage += amount;
  const onBattlefield = (): boolean => unit.status === 'battlefield';
  // Multiple Parts (Soulsnare Shackles): the damage points are for the whole manifestation, and
  // it is destroyed with all its parts at once.
  const parts = hasMultipleParts(ctx.scenario, unit);
  while (unit.damage >= health && onBattlefield()) {
    unit.damage -= health;
    if (parts) {
      for (const i of aliveIndices(unit)) {
        // The parts are removed together, not slain one by one (I118): no maelstrom points.
        removeModel(ctx.scenario, ctx.s, unit, i, false);
      }
      slain++;
    } else {
      // Loyal Unto Death: the last model is not slain, and the rest of the damage is lost.
      if (aliveIndices(unit).length === 1 && savedFromDestruction(ctx, unit)) break;
      removeModel(ctx.scenario, ctx.s, unit, pickCasualty(ctx.scenario, ctx.s, unit));
      slain++;
    }
  }
  if (onBattlefield() && !parts) slain += restoreCoherency(ctx.scenario, ctx.s, unit);
  const destroyed = !onBattlefield();
  if (destroyed) {
    recordUnitDestroyedForTactics(ctx.scenario, ctx.s, unit);
    battleplanRules(ctx.scenario.battlefield.id).onUnitDestroyed?.(ctx, unit);
  }
  ctx.events.push({ t: 'damage', unit: unit.id, amount, slain, destroyed, source });
  if (destroyed) destroySummoned(ctx, unit);
  return { taken: amount, slain, destroyed };
}

/**
 * Mortal damage: wards are rolled (unless `noWard`), then the damage is allocated. `followUp`
 * runs once the damage has been allocated (after Fight Through the Pain, when it is held).
 */
export function inflictMortalDamage(
  ctx: Ctx,
  unit: UnitState,
  amount: number,
  source: string,
  opts: { immediate?: boolean; noWard?: boolean; followUp?: MortalFollowUp } = {},
): DamageResult {
  // Jade Abjuration: damage from an enemy spell is ignored near its target.
  if (spellDamageIgnored(ctx.scenario, ctx.s, unit, source)) {
    ctx.events.push({ t: 'note', text: `${unit.name} ignores the damage from ${source}.` });
    return { taken: 0, slain: 0, destroyed: false };
  }
  let taken = amount;
  if (!opts.noWard) {
    let wardVal = effectiveWard(ctx.scenario, ctx.s, unit) ?? null;
    // Aura of Agony: a better ward against mortal damage from spells, prayers and manifestations.
    const grants = unitGrants(ctx.scenario, ctx.s, unit);
    const magicWard = grants.magicWard;
    if (magicWard && isMagicDamageSource(ctx.scenario, source)) {
      wardVal = Math.min(wardVal ?? 7, magicWard);
    }
    // Blood Marked: a better ward against damage from spells and manifestations' abilities.
    if (grants.spellWard && isSpellDamageSource(ctx.scenario, source)) {
      wardVal = Math.min(wardVal ?? 7, grants.spellWard);
    }
    const ward = rollWard(ctx.rng, amount, wardVal, wardRollModifier(ctx.scenario, ctx.s, unit));
    if (ward.dice.length > 0) {
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Ward', dice: ward.dice });
    }
    taken = ward.taken;
    // Soul-Deep Devotion: the unit's successful ward rolls.
    wardsSaved(ctx, unit, amount - taken);
    wardRolled(ctx, unit, ward.dice);
  }
  if (taken === 0) {
    ctx.events.push({ t: 'damage', unit: unit.id, amount: 0, slain: 0, destroyed: false, source });
    return { taken: 0, slain: 0, destroyed: false };
  }
  // Fight Through the Pain also covers mortal damage: when the owner holds rage dice, the damage
  // waits in the queue until the action ends (`flushMortalDamage`), so the callers' own steps
  // finish first. `immediate` is for a caller that needs the outcome at once.
  // Destined to Serve asks before damage is allocated (`damagePool.ts`): the damage waits too.
  if (
    !opts.immediate &&
    unit.status === 'battlefield' &&
    (((ctx.s.players[unit.owner].rageDice ?? 0) > 0 &&
      !profileOf(ctx.scenario, unit).isFactionTerrain &&
      !unitGrants(ctx.scenario, ctx.s, unit).noFightThroughThePain) ||
      damagePoolHookFor(ctx.scenario, ctx.s, unit) !== undefined)
  ) {
    ctx.s.pendingMortal = [
      ...(ctx.s.pendingMortal ?? []),
      {
        target: unit.id,
        amount: taken,
        source,
        ...(opts.followUp ? { followUp: opts.followUp } : {}),
      },
    ];
    return { taken, slain: 0, destroyed: false };
  }
  const res = allocateDamage(ctx, unit, taken, source);
  if (opts.followUp) runMortalFollowUp(ctx, opts.followUp, res, unit);
  return res;
}

type DamageFollowUp = (
  ctx: Ctx,
  res: DamageResult,
  unit: UnitState,
  data: Readonly<Record<string, string>>,
) => void;
const FOLLOW_UPS = new Map<string, DamageFollowUp>();

/** What the ability `id` does once its mortal damage has been allocated. */
export function registerDamageFollowUp(id: string, run: DamageFollowUp): void {
  FOLLOW_UPS.set(id, run);
}

/** The follow-up of mortal damage that has just been allocated (see `MortalFollowUp`). */
export function runMortalFollowUp(
  ctx: Ctx,
  followUp: MortalFollowUp,
  res: DamageResult,
  unit: UnitState,
): void {
  if (followUp.kind === 'ifSlain') {
    if (res.slain > 0 && unit.status === 'battlefield') {
      inflictMortalDamage(ctx, unit, followUp.amount, followUp.source);
    }
    return;
  }
  if (followUp.kind === 'ifSlainEffect') {
    if (res.slain > 0 && unit.status === 'battlefield') addEffect(ctx.s, followUp.effect);
    return;
  }
  if (followUp.kind === 'ability') {
    FOLLOW_UPS.get(followUp.id)?.(ctx, res, unit, followUp.data);
    return;
  }
  if (!res.destroyed) return;
  const closest = closestFeatureWithoutToken(ctx.scenario, ctx.s, followUp.caster, followUp.anchor);
  if (closest) {
    giveOvergrownToken(ctx.s, followUp.caster, closest.id);
    ctx.events.push({
      t: 'note',
      text: `${closest.name} gained an overgrown token from Metamorphosis.`,
    });
    return;
  }
  for (const id of followUp.nearby) {
    const enemy = ctx.s.units[id]!;
    if (enemy.status !== 'battlefield') continue;
    const splash = rollD3(ctx, followUp.caster, 'Metamorphosis splash damage');
    inflictMortalDamage(ctx, enemy, splash, 'Metamorphosis');
  }
}

/**
 * True when the mortal damage already held for `unit` (see `inflictMortalDamage`) would destroy
 * it. Such a unit takes no "after a move" trigger: it is as good as gone.
 */
export function doomedByQueuedDamage(ctx: Ctx, unit: UnitState): boolean {
  const queued = (ctx.s.pendingMortal ?? [])
    .filter((q) => q.target === unit.id)
    .reduce((a, q) => a + q.amount, 0);
  if (queued === 0 || unit.status !== 'battlefield') return false;
  const alive = unit.models.filter((m) => m.alive).length;
  return queued >= alive * profileOf(ctx.scenario, unit).health - unit.damage;
}

export const applyMortalDamage = inflictMortalDamage;

/** How many slain models `unit` may still get back: a replacement unit is capped (`maxModels`). */
export function modelRoom(unit: UnitState): number {
  return Math.max(0, startingSize(unit) - countModels(unit, 'started'));
}

/** Heals up to `amount` damage points allocated to `unit`. */
export function healUnit(ctx: Ctx, unit: UnitState, amount: number, source: string): number {
  if (unit.status !== 'battlefield' || unit.damage <= 0 || amount <= 0) return 0;
  if (healingPrevented(ctx.s, unit, ctx.scenario)) {
    ctx.events.push({ t: 'note', text: `${unit.name} cannot be healed (${source}).` });
    return 0;
  }
  const healed = Math.min(unit.damage, amount);
  unit.damage -= healed;
  ctx.events.push({ t: 'note', text: `${unit.name} heals ${healed} (${source}).` });
  return healed;
}

/** Destroys or banishes a unit/manifestation immediately. */
export function destroyUnit(ctx: Ctx, unit: UnitState, source: string): void {
  if (unit.status !== 'battlefield' && !(unit.status === 'reserve' && unit.inAmbush)) return;
  // Avatar of Destruction: not automatically destroyed; the ability allocates damage instead.
  if (unit.status === 'battlefield' && avoidedAutoDestroy(ctx, unit, source)) return;
  recordUnitDestroyedForTactics(ctx.scenario, ctx.s, unit);
  battleplanRules(ctx.scenario.battlefield.id).onUnitDestroyed?.(ctx, unit);
  let slain = 0;
  for (const m of unit.models) {
    if (m.alive) {
      m.alive = false;
      slain++;
    }
  }
  unit.status = 'destroyed';
  unit.damage = 0;
  if (unit.isManifestation) {
    ctx.s.banishedThisTurn = [...(ctx.s.banishedThisTurn ?? []), unit.profileId];
  }
  ctx.events.push({ t: 'damage', unit: unit.id, amount: 0, slain, destroyed: true, source });
  destroySummoned(ctx, unit);
}

/**
 * "1 model in the target unit is slain" (The Stone of Tehemundi): no damage points are
 * allocated, so no ward, Starspawned or Fight Through the Pain applies. The slain model is the
 * one carrying the unit's damage points, so they go with it; the unit's last model destroys it.
 */
export function slayOneModel(ctx: Ctx, unit: UnitState, source: string): void {
  if (unit.status !== 'battlefield') return;
  if (aliveIndices(unit).length <= 1) {
    destroyUnit(ctx, unit, source);
    return;
  }
  removeModel(ctx.scenario, ctx.s, unit, pickCasualty(ctx.scenario, ctx.s, unit));
  unit.damage = 0;
  const slain = 1 + restoreCoherency(ctx.scenario, ctx.s, unit);
  ctx.events.push({ t: 'damage', unit: unit.id, amount: 0, slain, destroyed: false, source });
}

/**
 * A manifestation is destroyed when the unit that summoned it is destroyed (owner's ruling,
 * 2026-11-12), by any cause.
 */
function destroySummoned(ctx: Ctx, caster: UnitState): void {
  for (const id of ctx.s.unitOrder) {
    const m = ctx.s.units[id]!;
    if (m.status !== 'battlefield' || !m.isManifestation || m.summonedBy !== caster.id) continue;
    ctx.events.push({ t: 'note', text: `${m.name} is destroyed: ${caster.name} has fallen.` });
    destroyUnit(ctx, m, `${caster.name} has fallen`);
  }
}

function removeModel(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  i: number,
  slain = true,
): void {
  // Necrotic Vortex: a model is slain within 12" of a Malevolent Maelstrom (measured before it goes).
  if (slain) vortexSlain(scenario, state, unit, i);
  unit.models[i]!.alive = false;
  if (aliveIndices(unit).length === 0) {
    unit.status = 'destroyed';
    unit.damage = 0;
    if (unit.isManifestation) {
      state.banishedThisTurn = [...(state.banishedThisTurn ?? []), unit.profileId];
    }
  }
}

/** Distance from each living model of `unit` to the nearest enemy model (edge to edge). */
function enemyDistances(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): Map<number, number> {
  const enemies = unitsOf(state, opponent(unit.owner)).flatMap((e) => unitFootprints(scenario, e));
  const out = new Map<number, number>();
  for (const i of aliveIndices(unit)) {
    const fp = modelFootprint(scenario, unit, i);
    let best = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(fp.cx - e.cx, fp.cy - e.cy) - boundingRadius(fp) - boundingRadius(e);
      if (d < best) best = d;
    }
    out.set(i, best);
  }
  return out;
}

/**
 * Living model indices in casualty order: champions (and a model an ability needs, Karthaen) last,
 * then furthest from enemies.
 */
export function casualtyOrder(scenario: Scenario, state: GameState, unit: UnitState): number[] {
  const profile = profileOf(scenario, unit);
  const dist = enemyDistances(scenario, state, unit);
  const kept = keptModelsOf(scenario, unit);
  // Added models last (Split Again): the slain Blue Horrors are the ones that can come back.
  const from = unit.addedFrom ?? Infinity;
  const rank = (i: number): number =>
    profile.models[i]!.champion || kept.includes(i) || i >= from ? 1 : 0;
  return aliveIndices(unit).sort((a, b) => {
    const ca = rank(a);
    const cb = rank(b);
    if (ca !== cb) return ca - cb;
    const d = dist.get(b)! - dist.get(a)!;
    return d !== 0 ? d : b - a;
  });
}

/** The next model to remove: the first in casualty order whose removal keeps coherency. */
export function pickCasualty(scenario: Scenario, state: GameState, unit: UnitState): number {
  const order = casualtyOrder(scenario, state, unit);
  if (order.length <= 2) return order[0]!;
  const range = coherencyRangeOf(scenario, unit);
  const fps = new Map(order.map((i) => [i, modelFootprint(scenario, unit, i)]));
  for (const i of order) {
    const rest = order.filter((j) => j !== i).map((j) => fps.get(j)!);
    if (checkCoherencyFootprints(rest, range).coherent) return i;
  }
  return order[0]!;
}

/** Connected groups of the unit's living models under the coherency range. */
function coherencyGroups(
  indices: number[],
  fps: Map<number, Footprint>,
  range: number,
): number[][] {
  const seen = new Set<number>();
  const groups: number[][] = [];
  for (const s of indices) {
    if (seen.has(s)) continue;
    const group = [s];
    seen.add(s);
    for (let k = 0; k < group.length; k++) {
      for (const j of indices) {
        if (seen.has(j)) continue;
        if (withinCoherencyRange(fps.get(group[k]!)!, fps.get(j)!, range)) {
          seen.add(j);
          group.push(j);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

/**
 * Removes models until the unit is coherent again: models outside the largest group first,
 * then models lacking neighbours. Returns how many were removed.
 */
export function restoreCoherency(scenario: Scenario, state: GameState, unit: UnitState): number {
  let removed = 0;
  const range = coherencyRangeOf(scenario, unit);
  for (;;) {
    const alive = aliveIndices(unit);
    if (alive.length <= 1) return removed;
    const fps = new Map(alive.map((i) => [i, modelFootprint(scenario, unit, i)]));
    const result = checkCoherencyFootprints(
      alive.map((i) => fps.get(i)!),
      range,
    );
    if (result.coherent) return removed;
    const order = casualtyOrder(scenario, state, unit);
    let victim: number;
    if (result.groups > 1) {
      const groups = coherencyGroups(alive, fps, range).sort((a, b) => b.length - a.length);
      const outside = new Set(groups.slice(1).flat());
      victim = order.find((i) => outside.has(i))!;
    } else {
      const lacking = new Set(result.lacking.map((k) => alive[k]!));
      victim = order.find((i) => lacking.has(i)) ?? order[0]!;
    }
    removeModel(scenario, state, unit, victim);
    removed++;
  }
}

/**
 * Where slain model `i` can be set up again: touching distance from a living model of its
 * unit, on the battlefield, not on another base, more than 3" from every enemy unit, and
 * with the unit coherent. Null when there is no room.
 */
export function returnPosition(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  i: number,
): { x: number; y: number; rot: number } | null {
  const base = profileOf(scenario, unit).models[i]!.base;
  const board = boardPolygon(scenario);
  const range = coherencyRangeOf(scenario, unit);
  const own = aliveIndices(unit).map((j) => modelFootprint(scenario, unit, j));
  const others: Footprint[] = [];
  const enemies: Footprint[] = [];
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (u.status !== 'battlefield' || u.id === unit.id) continue;
    const fps = unitFootprints(scenario, u);
    others.push(...fps);
    if (u.owner !== unit.owner) enemies.push(...fps);
  }
  for (const j of aliveIndices(unit)) {
    const anchor = unit.models[j]!;
    const probe = baseFootprint(base, 0, 0, anchor.rot);
    const dist = boundingRadius(modelFootprint(scenario, unit, j)) + boundingRadius(probe) + 0.1;
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      const x = anchor.x + Math.cos(a) * dist;
      const y = anchor.y + Math.sin(a) * dist;
      const fp = baseFootprint(base, x, y, anchor.rot);
      if (!footprintInsidePolygon(fp, board)) continue;
      // Never on a feature models cannot stand on (the spires).
      if (
        scenario.battlefield.terrain.some(
          (f) => !canStandOn(scenario.battlefield, f) && footprintOverlapsPolygon(fp, f.polygon),
        )
      )
        continue;
      if (own.some((o) => footprintsOverlap(fp, o))) continue;
      if (others.some((o) => footprintsOverlap(fp, o))) continue;
      if (enemies.some((e) => !footprintGapAtLeast(fp, e, COMBAT_RANGE + DIST_EPS))) continue;
      if (!checkCoherencyFootprints([...own, fp], range).coherent) continue;
      return { x, y, rot: anchor.rot };
    }
  }
  return null;
}
