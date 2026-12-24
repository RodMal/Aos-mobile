/**
 * Disciples of Tzeentch: the Horrors that split (DT6f), from
 * data/factions/disciples-of-tzeentch.json. Readings are I1050 onward (docs/rulings).
 *
 * - Split Again (4f6d-2336-aa0a-8434, Blue Horrors and Brimstone Horrors), End of Any Turn: a dice
 *   for each slain Blue Horror; on each 3+ a Brimstone Horror is added to the unit, while it has
 *   fewer than its starting size.
 * - Immolation (c224-674c-4a9e-5cf0, the same unit), Passive: slain Brimstone Horrors cannot be
 *   returned, and a replacement unit is set up without them (`addedModels.ts`).
 * - Lunatic Demise (3d6c-2e8b-dd95-ce35, Pink Horrors), Passive: for each model slain, Split (return
 *   up to 2 slain Blue Horrors to a friendly unit within 12") or Petty Vengeance (a dice; on a 5+, 1
 *   mortal damage on an enemy unit in combat).
 */
import {
  addModel,
  countModels,
  slainModels,
  SPLIT_AGAIN_ID,
  startingSize,
} from '../../engine/addedModels.js';
import { healingPrevented, registerAbility } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s } from '../../engine/ctx.js';
import { inflictMortalDamage, returnPosition } from '../../engine/damage.js';
import { pushPackChoice, type EngineExtension } from '../../engine/extensions.js';
import {
  aliveIndices,
  enemiesInCombat,
  isFactionTerrainUnit,
  unitsOf,
  unitsWithin,
} from '../../engine/query.js';
import type {
  GameState,
  PackChoiceFrame,
  PlayerId,
  Scenario,
  UnitState,
} from '../../engine/types.js';
import {
  DISCIPLES_OF_TZEENTCH_EXTENSION,
  note,
  npcByPoints,
  onWarscroll,
  plural,
  readState,
  stateOf,
  TZEENTCH_PACK_ID,
} from './disciplesOfTzeentch.js';

export { SPLIT_AGAIN_ID };
export const IMMOLATION_ID = 'c224-674c-4a9e-5cf0';
export const LUNATIC_DEMISE_ID = '3d6c-2e8b-dd95-ce35';

/** Split Again: "For each 3+". */
export const SPLIT_AGAIN_ROLL = 3;
/** Lunatic Demise: "within 12\"", "up to 2 slain Blue Horror models", "On a 5+". */
export const DEMISE_RANGE = 12;
export const DEMISE_BLUES = 2;
export const VENGEANCE_ROLL = 5;

export const DEMISE_KEY = 'lunatic-demise';
export const VENGEANCE_KEY = 'petty-vengeance';

registerAbility({ id: SPLIT_AGAIN_ID, name: 'Split Again', kind: 'activated', bsdata: true });
registerAbility({ id: IMMOLATION_ID, name: 'Immolation', kind: 'passive', bsdata: true });
registerAbility({ id: LUNATIC_DEMISE_ID, name: 'Lunatic Demise', kind: 'passive', bsdata: true });

/** Split Again for each of the player's units, at the end of any turn. */
export function splitAgain(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const unit of unitsOf(s, player)) {
    if (!onWarscroll(scenario, unit, SPLIT_AGAIN_ID)) continue;
    const size = startingSize(unit);
    const slain = size - countModels(unit, 'started');
    const room = size - countModels(unit, 'added');
    if (slain <= 0 || room <= 0) continue;
    const dice = d6s(ctx, slain);
    ctx.events.push({ t: 'roll', player, label: `Split Again (${SPLIT_AGAIN_ROLL}+)`, dice });
    const due = Math.min(room, dice.filter((d) => d >= SPLIT_AGAIN_ROLL).length);
    let added = 0;
    while (added < due && addModel(scenario, s, unit, returnPosition)) added++;
    note(
      ctx,
      `Split Again: ${plural(added, 'Brimstone Horror')} added to ${unit.name}` +
        (added < due ? ' (there is no room for more).' : '.'),
    );
  }
}

/** The friendly units Split can return Blue Horrors to: the one missing the most first. */
export function splitTargets(
  scenario: Scenario,
  state: GameState,
  pinks: UnitState,
): { unit: UnitState; slain: number }[] {
  return unitsOf(state, pinks.owner)
    .filter(
      (u) =>
        u.id !== pinks.id &&
        onWarscroll(scenario, u, SPLIT_AGAIN_ID) &&
        !healingPrevented(state, u, scenario) &&
        unitsWithin(scenario, pinks, u, DEMISE_RANGE),
    )
    .map((unit) => ({ unit, slain: slainModels(unit).length }))
    .filter((t) => t.slain > 0)
    .sort((a, b) => b.slain - a.slain || (a.unit.id < b.unit.id ? -1 : 1));
}

/** How many slain Pink Horrors have a Blue Horror to bring back. */
const splitsWorth = (targets: readonly { slain: number }[]): number =>
  targets.reduce((n, t) => n + Math.ceil(t.slain / DEMISE_BLUES), 0);

/** The enemy units Petty Vengeance can pick. */
export const vengeanceTargets = (
  scenario: Scenario,
  state: GameState,
  pinks: UnitState,
): UnitState[] =>
  enemiesInCombat(scenario, state, pinks)
    .filter((e) => !isFactionTerrainUnit(scenario, e))
    .sort(npcByPoints(scenario));

/** `unit` as it stood before the models of `alive` that are now slain left play. */
function before(unit: UnitState, alive: readonly number[]): UnitState {
  return {
    ...unit,
    status: 'battlefield',
    models: unit.models.map((m, i) => ({ ...m, alive: alive.includes(i) })),
  };
}

/** Split, `splits` times: 2 Blue Horrors each, to the units missing the most. */
function split(ctx: Ctx, pinks: UnitState, splits: number): void {
  const { scenario, s } = ctx;
  let left = splits;
  for (const { unit } of splitTargets(scenario, s, pinks)) {
    if (left <= 0) return;
    const slain = slainModels(unit).slice(0, left * DEMISE_BLUES);
    left -= Math.ceil(slain.length / DEMISE_BLUES);
    let back = 0;
    for (const i of slain) {
      const at = returnPosition(scenario, s, unit, i);
      if (!at) break;
      Object.assign(unit.models[i]!, at, { alive: true });
      back++;
    }
    note(ctx, `Lunatic Demise: ${plural(back, 'slain Blue Horror')} returned to ${unit.name}.`);
  }
}

/** Petty Vengeance, `n` times, on one enemy unit. */
function vengeance(ctx: Ctx, pinks: UnitState, n: number, target: UnitState): void {
  if (n <= 0 || target.status !== 'battlefield') return;
  const dice = d6s(ctx, n);
  const label = `Petty Vengeance (${VENGEANCE_ROLL}+)`;
  ctx.events.push({ t: 'roll', player: pinks.owner, label, dice });
  const hits = dice.filter((d) => d >= VENGEANCE_ROLL).length;
  note(ctx, `Petty Vengeance: ${plural(hits, 'mortal damage point')} on ${target.name}.`);
  if (hits > 0) inflictMortalDamage(ctx, target, hits, 'Petty Vengeance');
}

/** Petty Vengeance for `n` models: asks for the enemy unit when there are several. */
function askVengeance(ctx: Ctx, pinks: UnitState, alive: readonly number[], n: number): void {
  const targets = vengeanceTargets(ctx.scenario, ctx.s, pinks);
  if (n <= 0 || targets.length === 0) return;
  if (targets.length === 1) {
    vengeance(ctx, pinks, n, targets[0]!);
    return;
  }
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player: pinks.owner,
    key: VENGEANCE_KEY,
    title: 'Petty Vengeance',
    prompt: `${plural(n, 'Pink Horror')} slain: pick an enemy unit in combat with them. ${n} dice; each ${VENGEANCE_ROLL}+ is 1 mortal damage on it.`,
    options: targets.map((t) => ({ id: t.id, label: t.name })),
    min: 1,
    max: 1,
    units: true,
    defaults: [targets[0]!.id],
    data: { unit: pinks.id, alive: alive.join(','), n },
  });
}

/**
 * Lunatic Demise, once the action that slew them is over: the models of each Pink Horrors unit slain
 * since the action before. Asked only when both effects could be used.
 */
export function lunaticDemise(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const seen = readState(s, player).pinks ?? {};
  for (const id of s.unitOrder) {
    const unit = s.units[id]!;
    if (unit.owner !== player || !onWarscroll(scenario, unit, LUNATIC_DEMISE_ID)) continue;
    const now = unit.status === 'battlefield' ? aliveIndices(unit) : [];
    const last = seen[id] ?? unit.models.map((_, i) => i);
    if (now.join() !== seen[id]?.join()) {
      const st = stateOf(s, player);
      st.pinks = { ...st.pinks, [id]: now };
    }
    const slain = last.filter((i) => !unit.models[i]!.alive).length;
    if (slain === 0) continue;
    const pinks = before(unit, last);
    const splits = Math.min(slain, splitsWorth(splitTargets(scenario, s, pinks)));
    if (splits > 0 && vengeanceTargets(scenario, s, pinks).length > 0) {
      pushPackChoice(ctx, {
        packId: TZEENTCH_PACK_ID,
        player,
        key: DEMISE_KEY,
        title: 'Lunatic Demise',
        prompt: `${plural(slain, 'Pink Horror')} slain. How many Split (return up to ${DEMISE_BLUES} slain Blue Horrors each)? The rest roll for Petty Vengeance (1 mortal damage on a ${VENGEANCE_ROLL}+).`,
        options: Array.from({ length: splits + 1 }, (_, k) => {
          const n = splits - k;
          return { id: String(n), label: `Split ${n}, Petty Vengeance ${slain - n}` };
        }),
        min: 1,
        max: 1,
        defaults: [String(splits)],
        data: { unit: id, alive: last.join(','), n: slain },
      });
      continue;
    }
    if (splits > 0) split(ctx, pinks, splits);
    else askVengeance(ctx, pinks, last, slain);
  }
}

function answerDemise(ctx: Ctx, frame: PackChoiceFrame, pick: string | undefined): boolean {
  if (frame.key !== DEMISE_KEY && frame.key !== VENGEANCE_KEY) return false;
  const unit = ctx.s.units[String(frame.data?.unit ?? '')];
  if (!unit || pick === undefined) return true;
  const alive = String(frame.data?.alive ?? '')
    .split(',')
    .map(Number);
  const pinks = before(unit, alive);
  const n = Number(frame.data?.n ?? 0);
  if (frame.key === VENGEANCE_KEY) {
    vengeance(ctx, pinks, n, ctx.s.units[pick]!);
    return true;
  }
  split(ctx, pinks, Number(pick));
  askVengeance(ctx, pinks, alive, n - Number(pick));
  return true;
}

// ─── The hooks ────────────────────────────────────────────────────────────────────

const ext: EngineExtension = DISCIPLES_OF_TZEENTCH_EXTENSION;
const { turnEndChoices, afterActionChoices, onChoice } = ext;
ext.turnEndChoices = (ctx, player) => {
  turnEndChoices?.(ctx, player);
  splitAgain(ctx, player);
};
ext.afterActionChoices = (ctx, player) => {
  afterActionChoices?.(ctx, player);
  lunaticDemise(ctx, player);
};
ext.onChoice = (ctx, frame, ids) => {
  if (!answerDemise(ctx, frame, ids[0])) onChoice?.(ctx, frame, ids);
};
