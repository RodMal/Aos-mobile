/**
 * The Seraphon battle formations other than the Thunderquake Warhost (task D1d), from
 * data/factions/seraphon.json. Living Bastions (Thunderquake) lives with the battle traits in
 * `seraphonTraits.ts`.
 *
 * - Expert Beasthandlers (Brightfang Warhost), passive: the Seraphon's own spells and prayers
 *   affect the Companion weapons of friendly Seraphon units (I285).
 * - Stealthy Stalkers (Shadowstrike Warhost), once per turn in your hero phase: pick a terrain
 *   feature; until the start of your next turn, a friendly non-Monster Seraphon unit with every
 *   model within 1" of it is only visible to enemy units within its combat range (I286).
 * - Agile Skirmishers (Swiftfeather Warhost), once per turn at the end of your turn: up to 3
 *   friendly Seraphon units not in combat can each move D6", never into combat (I287).
 */
import type { TerrainFeature } from '../../data/battlefield.js';
import { registerAbility, registerCompanionMagic } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal } from '../../engine/ctx.js';
import { pushPackChoice } from '../../engine/extensions.js';
import {
  COMBAT_RANGE,
  hasKeyword,
  inCombat,
  isFactionTerrainUnit,
  unitsOf,
  unitsWithin,
} from '../../engine/query.js';
import { unitWithinTerrain } from '../../engine/terrain.js';
import type {
  GameState,
  PackChoiceFrame,
  PackJson,
  PlayerId,
  Scenario,
  UnitState,
} from '../../engine/types.js';
import { SERAPHON_PACK_ID } from './seraphon.js';

export const EXPERT_BEASTHANDLERS_ID = 'cff3-3702-ebb0-2096';
export const STEALTHY_STALKERS_ID = 'ad6-40ed-51a7-3d20';
export const AGILE_SKIRMISHERS_ID = '7c7e-3757-9881-5bd7';

export const STALKERS_KEY = 'stealthyStalkers';
export const SKIRMISHERS_KEY = 'agileSkirmishers';

/** Pack state: the terrain feature picked for Stealthy Stalkers, until the start of the next turn. */
const STALKER_TERRAIN = 'stalkerTerrain' as const;
const STALKER_RANGE = 1;
const SKIRMISHER_TARGETS = 3;

/** Whether `player`'s battle formation has the ability `id`. */
export const inFormation = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].formation.abilities.some((a) => a.id === id);

const seraphonUnit = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' &&
  !unit.isManifestation &&
  !isFactionTerrainUnit(scenario, unit) &&
  hasKeyword(scenario, unit, 'SERAPHON');

function packState(state: GameState, player: PlayerId): { [key: string]: PackJson } {
  const p = state.players[player];
  p.ext ??= {};
  return (p.ext[SERAPHON_PACK_ID] ??= {});
}

// ─── Expert Beasthandlers (Brightfang Warhost) ────────────────────────────────

/**
 * The modifiers of a spell or prayer that a friendly Seraphon unit used reach the Companion
 * weapons of friendly Seraphon units (Astral Revelation's +1 to wound, I272, among them).
 */
registerCompanionMagic((scenario, state, def, eff, sit) => {
  if (def.kind !== 'spell' && def.kind !== 'prayer') return false;
  const attacker = sit.attacker;
  if (attacker.owner !== eff.owner) return false;
  if (!inFormation(scenario, attacker.owner, EXPERT_BEASTHANDLERS_ID)) return false;
  if (!hasKeyword(scenario, attacker, 'SERAPHON')) return false;
  const source = state.units[eff.sourceUnit];
  return !!source && source.owner === attacker.owner && hasKeyword(scenario, source, 'SERAPHON');
});

registerAbility({
  id: EXPERT_BEASTHANDLERS_ID,
  name: 'Expert Beasthandlers',
  kind: 'passive',
  bsdata: true,
});

// ─── Stealthy Stalkers (Shadowstrike Warhost) ─────────────────────────────────

/** The terrain feature `player` picked for Stealthy Stalkers, while it lasts. */
export function stalkerTerrain(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): TerrainFeature | undefined {
  const id = state.players[player].ext?.[SERAPHON_PACK_ID]?.[STALKER_TERRAIN];
  return typeof id === 'string' ? scenario.battlefield.terrain.find((t) => t.id === id) : undefined;
}

const stalker = (scenario: Scenario, unit: UnitState): boolean =>
  seraphonUnit(scenario, unit) && !hasKeyword(scenario, unit, 'MONSTER');

const nearTerrain = (scenario: Scenario, unit: UnitState, terrain: TerrainFeature): boolean =>
  unitWithinTerrain(scenario, unit, terrain, STALKER_RANGE, true);

/**
 * Whether Stealthy Stalkers hides `unit` from the enemy unit `attacker`: every model of the
 * non-Monster Seraphon unit is within 1" of the picked terrain feature and `attacker` is not
 * within its combat range. It is the formation's own rule, so a Fly unit is hidden too (I286).
 */
export function stalkerHides(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  unit: UnitState,
): boolean {
  if (attacker.owner === unit.owner || !stalker(scenario, unit)) return false;
  const terrain = stalkerTerrain(scenario, state, unit.owner);
  if (!terrain || !nearTerrain(scenario, unit, terrain)) return false;
  return !unitsWithin(scenario, attacker, unit, COMBAT_RANGE);
}

registerAbility({
  id: STEALTHY_STALKERS_ID,
  name: 'Stealthy Stalkers',
  kind: 'activated',
  bsdata: true,
  formationHidesModel: (scenario, state, attacker, _attackerIdx, target) =>
    stalkerHides(scenario, state, attacker, target),
});

/** Each terrain feature's label: its name, numbered when two share it. */
function terrainLabels(terrain: readonly TerrainFeature[]): string[] {
  const seen = new Map<string, number>();
  const total = new Map<string, number>();
  for (const t of terrain) total.set(t.name, (total.get(t.name) ?? 0) + 1);
  return terrain.map((t) => {
    if ((total.get(t.name) ?? 0) < 2) return t.name;
    const n = (seen.get(t.name) ?? 0) + 1;
    seen.set(t.name, n);
    return `${t.name} ${n}`;
  });
}

/**
 * The start of `player`'s hero phase: the last pick ends (it lasts until the start of their next
 * turn) and Stealthy Stalkers asks for a terrain feature. The default is the feature with the most
 * friendly non-Monster Seraphon units within 1" of it now, or none when no unit is (I286).
 */
export function askStealthyStalkers(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (s.active !== player || s.phase !== 'hero') return;
  if (!inFormation(scenario, player, STEALTHY_STALKERS_ID)) return;
  const st = packState(s, player);
  if (st.stalkerTerrain !== undefined) delete st.stalkerTerrain;
  const terrain = scenario.battlefield.terrain;
  const friends = unitsOf(s, player).filter((u) => stalker(scenario, u));
  if (terrain.length === 0 || friends.length === 0) return;
  const counts = terrain.map((t) => friends.filter((u) => nearTerrain(scenario, u, t)).length);
  const labels = terrainLabels(terrain);
  let best = -1;
  counts.forEach((n, i) => {
    if (n > 0 && (best < 0 || n > counts[best]!)) best = i;
  });
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    key: STALKERS_KEY,
    player,
    title: 'Stealthy Stalkers',
    prompt:
      'Pick a terrain feature. Until the start of your next turn, while every model in a friendly non-Monster Seraphon unit is within 1" of it, that unit is only visible to enemy units within its combat range.',
    options: terrain.map((t, i) => ({
      id: t.id,
      label: labels[i]!,
      detail: counts[i] === 1 ? '1 unit within 1" now.' : `${counts[i]} units within 1" now.`,
    })),
    min: 0,
    max: 1,
    defaults: best >= 0 ? [terrain[best]!.id] : [],
  });
}

function answerStealthyStalkers(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const id = ids[0];
  if (!id) return;
  const terrain = ctx.scenario.battlefield.terrain;
  const i = terrain.findIndex((t) => t.id === id);
  if (i < 0) illegal('Stealthy Stalkers: pick a terrain feature.');
  packState(ctx.s, frame.player)[STALKER_TERRAIN] = id;
  ctx.events.push({
    t: 'note',
    text: `Stealthy Stalkers: ${terrainLabels(terrain)[i]}. Until the start of your next turn, friendly non-Monster Seraphon units with every model within 1" of it are only visible to enemies within their combat range.`,
  });
}

// ─── Agile Skirmishers (Swiftfeather Warhost) ─────────────────────────────────

/** The friendly Seraphon units that Agile Skirmishers can pick now: not in combat. */
export function skirmisherTargets(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] {
  return unitsOf(state, player).filter(
    (u) => seraphonUnit(scenario, u) && !inCombat(scenario, state, u),
  );
}

/**
 * The end of `player`'s turn: Agile Skirmishers asks for up to 3 units to move D6" each. Passing
 * is the default answer, so the NPC does not use it yet (I287).
 */
export function askAgileSkirmishers(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (s.active !== player || !inFormation(scenario, player, AGILE_SKIRMISHERS_ID)) return;
  const units = skirmisherTargets(scenario, s, player);
  if (units.length === 0) return;
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    key: SKIRMISHERS_KEY,
    player,
    title: 'Agile Skirmishers',
    prompt:
      'Pick up to 3 friendly Seraphon units that are not in combat. Each can move D6". It cannot move into combat during any part of that move and cannot end that move in combat.',
    options: units.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: Math.min(SKIRMISHER_TARGETS, units.length),
    units: true,
    defaults: [],
  });
}

function answerAgileSkirmishers(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  if (ids.length === 0) return;
  const { s, scenario } = ctx;
  const allowed = new Set(skirmisherTargets(scenario, s, frame.player).map((u) => u.id));
  const picked = ids.map((id) => s.units[id]);
  if (picked.some((u) => !u || !allowed.has(u.id))) {
    illegal('Agile Skirmishers: pick friendly Seraphon units that are not in combat.');
  }
  const dice = d6s(ctx, picked.length);
  picked.forEach((u, i) => {
    ctx.events.push({
      t: 'roll',
      player: frame.player,
      label: `Agile Skirmishers (${u!.name})`,
      dice: [dice[i]!],
    });
  });
  // Pushed last to first, so the units move in the order they were picked.
  for (let i = picked.length - 1; i >= 0; i--) {
    s.stack.push({
      t: 'place',
      unit: picked[i]!.id,
      reason: 'normal',
      allowance: dice[i]!,
      dice: [],
      neverInCombat: true,
      extraMove: true,
    });
  }
}

registerAbility({
  id: AGILE_SKIRMISHERS_ID,
  name: 'Agile Skirmishers',
  kind: 'activated',
  bsdata: true,
});

/** The answer to one of the formations' questions; false when the key is not one of theirs. */
export function formationsOnChoice(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): boolean {
  switch (frame.key) {
    case STALKERS_KEY:
      answerStealthyStalkers(ctx, frame, ids);
      return true;
    case SKIRMISHERS_KEY:
      answerAgileSkirmishers(ctx, frame, ids);
      return true;
    default:
      return false;
  }
}
