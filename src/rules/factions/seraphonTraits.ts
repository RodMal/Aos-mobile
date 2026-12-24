/**
 * The 2026 Seraphon battle traits (task D1c) and the Thunderquake Warhost's Living Bastions
 * (task D1d), from data/factions/seraphon.json. They are part of the Seraphon engine extension
 * (`seraphonExtension.ts` calls the hooks below); the army's state is `PlayerState.ext.seraphon`:
 * `stages` (the Great Plan picked), `completed`, `asterisms` (witnessed, in order), `spells`
 * (Awaken the Ley Lines' count) and `roundUsed` (the asterism abilities used this battle round).
 *
 * - Interpret the Great Plan (cfd4-6dbc-d475-69c4): 3 of the 5 stages are picked before the
 *   battle, a question at the start of the first battle round, once the armies are deployed (I274). The stage conditions are `stageMet` (I276).
 * - Will of the Old Ones (6498-b246-9217-a3f8), Once Per Battle, Deployment Phase: an asterism
 *   is witnessed, a question right after the Great Plan (I275).
 * - Heed the Stars (b4c7-d7c7-1dd2-7a16), Start of Any Turn: a stage being met is completed and
 *   an asterism witnessed, a question for each such stage (I275).
 * - The asterisms (I277): Coils of Sotek (ad6e-39a8-64f3-e455, Any Hero Phase), Rays of Chotec
 *   (e23e-7430-3971-1d3d, Any Movement Phase), Jaws of Itzl (0960-2e31-49c3-fe19, Any Combat
 *   Phase, a start-of-combat ability) and Eye of Tepok (a880-a12a-f46f-2823, Any Hero Phase),
 *   each Once Per Battle Round (Army) once witnessed. The unit an option is on is the first
 *   target; with 3 or more asterisms a question offers a second.
 * - Living Bastions (cd60-e9a9-e00c-9116, Thunderquake Warhost): Ward (6+) for friendly Seraphon
 *   units wholly within 12" of a friendly Seraphon Monster (I279).
 *
 * Tepok's Will, which also witnesses an asterism, is Blessed Tetaxi's (`seraphonExtension.ts`).
 * Lord Kroak's Astral Meditations is `asterismCount` in `seraphon.ts`. The NPC's choices are
 * `src/ai/seraphonTraits.ts`, asked by the baseline.
 */
import { abilitiesOf, addEffect, registerAbility } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { illegal } from '../../engine/ctx.js';
import { pushPackChoice } from '../../engine/extensions.js';
import {
  COMBAT_RANGE,
  enemiesInCombat,
  footprintWhollyWithin,
  hasKeyword,
  isDamaged,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitFootprints,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import {
  terrainController,
  unitWithinTerrain,
  TERRAIN_CONTROL_RANGE,
} from '../../engine/terrain.js';
import { pointFootprint } from '../../geom/measure.js';
import { polygonsOverlap } from '../../geom/polygon.js';
import type {
  Action,
  ActiveEffect,
  Decision,
  GameEvent,
  GameState,
  PackChoiceFrame,
  PackJson,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitId,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import { enemyTerritories, friendlyTerritories } from '../core/battleTactics.js';
import {
  ASTERISMS,
  SERAPHON_PACK_ID,
  asterismCount,
  witnessedAsterisms,
  type Asterism,
} from './seraphon.js';

export const INTERPRET_THE_GREAT_PLAN_ID = 'cfd4-6dbc-d475-69c4';
export const WILL_OF_THE_OLD_ONES_ID = '6498-b246-9217-a3f8';
export const HEED_THE_STARS_ID = 'b4c7-d7c7-1dd2-7a16';
export const COILS_OF_SOTEK_ID = 'ad6e-39a8-64f3-e455';
export const RAYS_OF_CHOTEC_ID = 'e23e-7430-3971-1d3d';
export const JAWS_OF_ITZL_ID = '0960-2e31-49c3-fe19';
export const EYE_OF_TEPOK_ID = 'a880-a12a-f46f-2823';
export const LIVING_BASTIONS_ID = 'cd60-e9a9-e00c-9116';

/** The pack questions of the battle traits. */
export const GREAT_PLAN_KEY = 'greatPlan';
export const WILL_KEY = 'willOfTheOldOnes';
export const HEED_KEY = 'heedTheStars';
export const SECOND_TARGET_KEY = 'asterismSecondTarget';
export const CHOSEN_HUNTER_TARGET_KEY = 'chosenHunterAsterism';

/** Chosen Hunter (enhancement): its warscroll side is in `seraphonWarscrolls.ts`. */
export const CHOSEN_HUNTER_ID = 'ec9-6cd1-3cd7-f94e';

/** The enemy unit picked as `unit`'s Chosen Hunter target, if any. */
export function chosenPrey(unit: UnitState): UnitId | undefined {
  const v = unit.ext?.[SERAPHON_PACK_ID]?.chosenPrey;
  return typeof v === 'string' ? v : undefined;
}

/** Whether `unit`'s Chosen Hunter target has been destroyed. */
export function chosenPreyDestroyed(state: GameState, unit: UnitState): boolean {
  const prey = chosenPrey(unit);
  return prey !== undefined && state.units[prey]?.status === 'destroyed';
}

/** The five stages of the Great Plan, by id, with their printed names. */
export const STAGES = {
  malefactor: 'Destroy the Malefactor',
  astromatrix: 'Restore the Astromatrix',
  leyLines: 'Awaken the Ley Lines',
  corruption: 'Scour the Corruption',
  realmshaper: 'Protect the Realmshaper',
} as const;
export type StageId = keyof typeof STAGES;
export const STAGE_IDS = Object.keys(STAGES) as StageId[];

const STAGE_TEXT: Record<StageId, string> = {
  malefactor: 'An enemy Hero has been destroyed this battle.',
  astromatrix: 'A friendly Seraphon unit is wholly within 12" of each battlefield corner.',
  leyLines: '5 or more spells cast or prayers answered by friendly Seraphon units this battle.',
  corruption:
    'A friendly Seraphon unit contests a terrain feature you control that is within enemy territory and not within friendly territory.',
  realmshaper:
    'Battle round 3 or later, a friendly Realmshaper Engine is on the battlefield and no enemy unit is within 6" of it.',
};

/** The asterism each asterism ability needs, and back. */
export const ASTERISM_ABILITY: Record<Asterism, string> = {
  'Coils of Sotek': COILS_OF_SOTEK_ID,
  'Rays of Chotec': RAYS_OF_CHOTEC_ID,
  'Jaws of Itzl': JAWS_OF_ITZL_ID,
  'Eye of Tepok': EYE_OF_TEPOK_ID,
};
const ASTERISM_OF: Record<string, Asterism> = Object.fromEntries(
  Object.entries(ASTERISM_ABILITY).map(([a, id]) => [id, a as Asterism]),
);

const ASTERISM_TEXT: Record<Asterism, string> = {
  'Coils of Sotek':
    'Any hero phase, once a round: -1 Attacks for the melee weapons of an enemy unit in combat with a friendly Seraphon unit.',
  'Rays of Chotec':
    'Any movement phase, once a round: a friendly Seraphon unit can still shoot and charge after running.',
  'Jaws of Itzl':
    "Any combat phase, once a round: +1 Attacks for a friendly Seraphon unit's Companion weapons near damaged enemies (+1 Damage for a Monster).",
  'Eye of Tepok':
    'Any hero phase, once a round: a friendly Seraphon unit rolls 1 extra dice for its next casting or chanting roll.',
};

/** Pick 1 more target for an asterism ability from this many asterisms witnessed. */
const SECOND_TARGET_FROM = 3;
const ASTROMATRIX_RANGE = 12;
const REALMSHAPER_RANGE = 6;
const LEY_LINES_NEEDED = 5;
const JAWS_RANGE = 6;
const BASTION_RANGE = 12;
const REALMSHAPER_ENGINE = 'Realmshaper Engine';

// ─── Army state ───────────────────────────────────────────────────────────────

type ArmyState = { [key: string]: PackJson };

/** The army's Seraphon state on `ctx.s`, created empty on first use. */
function armyState(state: GameState, player: PlayerId): ArmyState {
  const p = state.players[player];
  p.ext ??= {};
  return (p.ext[SERAPHON_PACK_ID] ??= {});
}

function strings(state: GameState, player: PlayerId, key: string): string[] {
  const v = state.players[player].ext?.[SERAPHON_PACK_ID]?.[key];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** The stages `player` picked for the Great Plan (none until the question is answered). */
export function greatPlanStages(state: GameState, player: PlayerId): StageId[] {
  return strings(state, player, 'stages').filter((s): s is StageId => s in STAGES);
}

/** The stages of the Great Plan `player` has completed. */
export function completedStages(state: GameState, player: PlayerId): StageId[] {
  return strings(state, player, 'completed').filter((s): s is StageId => s in STAGES);
}

/** Spells cast and prayers answered by friendly Seraphon units this battle (Awaken the Ley Lines). */
export function leyLinesCount(state: GameState, player: PlayerId): number {
  const v = state.players[player].ext?.[SERAPHON_PACK_ID]?.spells;
  return typeof v === 'number' ? v : 0;
}

/** The asterisms `player` has not witnessed yet, in printed order. */
export function unwitnessed(state: GameState, player: PlayerId): Asterism[] {
  const seen = witnessedAsterisms(state, player);
  return ASTERISMS.filter((a) => !seen.includes(a));
}

/** Records the asterism as witnessed (each asterism is witnessed once, I275). */
export function witness(ctx: Ctx, player: PlayerId, asterism: string, source: string): void {
  if (!(ASTERISMS as readonly string[]).includes(asterism)) {
    illegal(`${source}: "${asterism}" is not an asterism.`);
  }
  const st = armyState(ctx.s, player);
  const seen = witnessedAsterisms(ctx.s, player);
  if (seen.includes(asterism)) illegal(`${source}: ${asterism} has already been witnessed.`);
  st.asterisms = [...seen, asterism];
  ctx.events.push({ t: 'note', text: `${source}: the Seraphon witness ${asterism}.` });
}

/** The options of a question that witnesses an asterism: those not witnessed yet. */
export function asterismOptions(state: GameState, player: PlayerId) {
  return unwitnessed(state, player).map((a) => ({ id: a, label: a, detail: ASTERISM_TEXT[a] }));
}

const usedThisRound = (state: GameState, player: PlayerId, id: string): boolean =>
  strings(state, player, 'roundUsed').includes(id);

function markRound(state: GameState, player: PlayerId, id: string): void {
  const st = armyState(state, player);
  st.roundUsed = [...strings(state, player, 'roundUsed'), id];
}

// ─── The Great Plan's stages ──────────────────────────────────────────────────

const usable = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' && !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

const seraphonUnits = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player).filter((u) => usable(scenario, u) && hasKeyword(scenario, u, 'SERAPHON'));

/** Whether `unit` is wholly within `range` of the point (x, y). */
function whollyNearPoint(
  scenario: Scenario,
  unit: UnitState,
  x: number,
  y: number,
  range: number,
): boolean {
  const fps = unitFootprints(scenario, unit);
  const point = [pointFootprint(x, y)];
  return fps.length > 0 && fps.every((fp) => footprintWhollyWithin(fp, point, range));
}

/** Whether the condition of `stage` is being met for `player` now (I276). */
export function stageMet(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  stage: StageId,
): boolean {
  switch (stage) {
    case 'malefactor':
      return state.unitOrder.some((id) => {
        const u = state.units[id]!;
        return (
          u.owner !== player &&
          u.status === 'destroyed' &&
          !u.isManifestation &&
          hasKeyword(scenario, u, 'HERO')
        );
      });
    case 'astromatrix': {
      const { width: w, height: h } = scenario.battlefield;
      const mine = seraphonUnits(scenario, state, player);
      const corners: [number, number][] = [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ];
      return corners.every(([x, y]) =>
        mine.some((u) => whollyNearPoint(scenario, u, x, y, ASTROMATRIX_RANGE)),
      );
    }
    case 'leyLines':
      return leyLinesCount(state, player) >= LEY_LINES_NEEDED;
    case 'corruption': {
      const mine = seraphonUnits(scenario, state, player);
      const enemyLand = enemyTerritories(scenario, player);
      const ownLand = friendlyTerritories(scenario, player);
      return scenario.battlefield.terrain.some(
        (t) =>
          enemyLand.some((p) => polygonsOverlap(t.polygon, p)) &&
          !ownLand.some((p) => polygonsOverlap(t.polygon, p)) &&
          terrainController(scenario, state, t) === player &&
          mine.some((u) => unitWithinTerrain(scenario, u, t, TERRAIN_CONTROL_RANGE)),
      );
    }
    case 'realmshaper': {
      if (state.round < 3) return false;
      const engines = unitsOf(state, player).filter(
        (u) =>
          isFactionTerrainUnit(scenario, u) && profileOf(scenario, u).name === REALMSHAPER_ENGINE,
      );
      const enemies = unitsOf(state, opponent(player)).filter(
        (e) => !isFactionTerrainUnit(scenario, e),
      );
      return engines.some(
        (eng) => !enemies.some((e) => unitsWithin(scenario, eng, e, REALMSHAPER_RANGE)),
      );
    }
  }
}

/** The stages `player` may complete with Heed the Stars now: picked, not completed, being met. */
export function heedableStages(scenario: Scenario, state: GameState, player: PlayerId): StageId[] {
  const done = completedStages(state, player);
  return greatPlanStages(state, player).filter(
    (st) => !done.includes(st) && stageMet(scenario, state, player, st),
  );
}

// ─── Questions ────────────────────────────────────────────────────────────────

/** The starting state of a Seraphon army. */
export function initTraits(): ArmyState {
  return { asterisms: [], completed: [], spells: 0, roundUsed: [] };
}

/**
 * Before the first turn: Interpret the Great Plan, then Will of the Old Ones (pushed first, so
 * asked last; I274, I275).
 */
export function askPreBattle(ctx: Ctx, player: PlayerId): void {
  if (unwitnessed(ctx.s, player).length > 0) {
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      key: WILL_KEY,
      player,
      title: 'Will of the Old Ones',
      prompt: 'Once per battle, in the deployment phase: pick 1 asterism to witness.',
      options: asterismOptions(ctx.s, player),
      min: 0,
      max: 1,
      defaults: [unwitnessed(ctx.s, player)[0]!],
    });
  }
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    key: GREAT_PLAN_KEY,
    player,
    title: 'Interpret the Great Plan',
    prompt:
      'Pick 3 stages of the Great Plan. When the condition of one of them is met at the start of a turn, Heed the Stars completes it and you witness an asterism.',
    options: STAGE_IDS.map((id) => ({ id, label: STAGES[id], detail: STAGE_TEXT[id] })),
    min: 3,
    max: 3,
    defaults: ['malefactor', 'leyLines', 'corruption'],
  });
}

/**
 * Heed the Stars at the start of a turn: one question for the first stage that can be completed
 * (the next one is asked once it is answered). `declined` are the stages passed this turn.
 */
export function askHeed(ctx: Ctx, player: PlayerId, declined: readonly string[] = []): void {
  const { s, scenario } = ctx;
  if (greatPlanStages(s, player).length === 0) {
    // The first turn starts while the Great Plan is still to be picked: asked once it is.
    armyState(s, player).heedPending = true;
    return;
  }
  if (unwitnessed(s, player).length === 0) return;
  const stage = heedableStages(scenario, s, player).find((st) => !declined.includes(st));
  if (!stage) return;
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    key: HEED_KEY,
    player,
    title: 'Heed the Stars',
    prompt: `${STAGES[stage]}: ${STAGE_TEXT[stage]} Complete this stage of the Great Plan and pick 1 asterism to witness, or pass to keep it for later.`,
    options: asterismOptions(s, player),
    min: 0,
    max: 1,
    defaults: [unwitnessed(s, player)[0]!],
    data: { stage, declined: [...declined] },
  });
}

/**
 * Heed the Stars held back at the start of the first turn: asked once both pre-battle questions
 * are answered.
 */
function askPendingHeed(ctx: Ctx, player: PlayerId): void {
  const st = armyState(ctx.s, player);
  const waiting = ctx.s.stack.some(
    (f) =>
      f.t === 'packChoice' &&
      f.packId === SERAPHON_PACK_ID &&
      f.player === player &&
      (f.key === WILL_KEY || f.key === GREAT_PLAN_KEY),
  );
  if (!st.heedPending || waiting) return;
  delete st.heedPending;
  askHeed(ctx, player);
}

/** Asks the start-of-turn questions (Heed the Stars) of `player`. */
export function traitsStartOfTurn(ctx: Ctx, player: PlayerId): void {
  askHeed(ctx, player);
}

/**
 * A new battle round: the asterism abilities can be used again. The first one, once the armies
 * are deployed, asks the pre-battle questions (as Loyal Unto Death, I174; I274).
 */
export function traitsStartOfRound(ctx: Ctx, player: PlayerId): void {
  if (strings(ctx.s, player, 'roundUsed').length > 0) armyState(ctx.s, player).roundUsed = [];
  if (ctx.s.round === 1 && greatPlanStages(ctx.s, player).length === 0) askPreBattle(ctx, player);
}

/**
 * Counts the spells cast and prayers answered by `player`'s Seraphon units (Awaken the Ley
 * Lines). A spell counts when it is cast and not unbound (as Necrotic Vortex, I117): a successful
 * casting roll adds 1 and an unbind of it takes it away again (I276).
 */
export function traitsAfterAction(ctx: Ctx, player: PlayerId): void {
  const ours = (id: UnitId): boolean => {
    const u = ctx.s.units[id];
    return !!u && u.owner === player && hasKeyword(ctx.scenario, u, 'SERAPHON');
  };
  let n = 0;
  for (const e of ctx.events as GameEvent[]) {
    if ((e.t === 'cast' && e.success) || (e.t === 'chant' && e.answered)) {
      if (ours(e.unit)) n++;
    } else if (e.t === 'unbind' && e.unbound && ours(e.caster)) n--;
  }
  if (n !== 0) armyState(ctx.s, player).spells = Math.max(0, leyLinesCount(ctx.s, player) + n);
}

/** The answer to one of the battle traits' questions; false when the key is not one of theirs. */
export function traitsOnChoice(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): boolean {
  const player = frame.player;
  switch (frame.key) {
    case GREAT_PLAN_KEY: {
      armyState(ctx.s, player).stages = ids;
      ctx.events.push({
        t: 'note',
        text: `Interpret the Great Plan: ${ids.map((id) => STAGES[id as StageId]).join(', ')}.`,
      });
      askPendingHeed(ctx, player);
      return true;
    }
    case WILL_KEY: {
      if (ids[0]) witness(ctx, player, ids[0], 'Will of the Old Ones');
      askPendingHeed(ctx, player);
      return true;
    }
    case HEED_KEY: {
      const stage = String(frame.data?.stage ?? '') as StageId;
      const declined = Array.isArray(frame.data?.declined)
        ? frame.data.declined.filter((x): x is string => typeof x === 'string')
        : [];
      if (!ids[0]) {
        askHeed(ctx, player, [...declined, stage]);
        return true;
      }
      const st = armyState(ctx.s, player);
      st.completed = [...completedStages(ctx.s, player), stage];
      ctx.events.push({
        t: 'note',
        text: `Heed the Stars: ${STAGES[stage]} is completed.`,
      });
      witness(ctx, player, ids[0], 'Heed the Stars');
      askHeed(ctx, player, declined);
      return true;
    }
    case SECOND_TARGET_KEY:
      answerSecondTarget(ctx, frame, ids);
      return true;
    case CHOSEN_HUNTER_TARGET_KEY: {
      const pick = ids[0];
      const id = String(frame.data?.ability ?? '');
      const friend = ctx.s.units[pick?.split('>')[0] ?? ''];
      // Already a target (picked as the second one): nothing more.
      if (!friend || hasEffect(ctx.s, id, friend)) return true;
      answerSecondTarget(ctx, frame, ids);
      return true;
    }
    default:
      return false;
  }
}

// ─── The asterism abilities ───────────────────────────────────────────────────

/** Whether `player` may use the asterism ability `id` now, timing aside. */
export function asterismReady(state: GameState, player: PlayerId, id: string): boolean {
  const asterism = ASTERISM_OF[id];
  return (
    !!asterism &&
    witnessedAsterisms(state, player).includes(asterism) &&
    !usedThisRound(state, player, id)
  );
}

const hasEffect = (state: GameState, id: string, unit: UnitState): boolean =>
  (state.effects ?? []).some((e) => e.id === id && e.targetUnit === unit.id);

const isCaster = (scenario: Scenario, unit: UnitState): boolean => {
  const p = profileOf(scenario, unit);
  return p.wizard > 0 || p.priest > 0;
};

const hasCompanion = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).weapons.some(
    (w) => w.kind === 'melee' && w.abilities.some((a) => a.t === 'companion'),
  );

/** The enemy units Coils of Sotek can pick for `unit` (in combat with it). */
function coilsEnemies(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return enemiesInCombat(scenario, state, unit).filter((e) => usable(scenario, e));
}

/**
 * The friendly units an asterism ability can target now: Seraphon units, and for each ability
 * the ones it can help (I277): Coils of Sotek a unit in combat; Rays of Chotec any; Jaws of
 * Itzl a unit with Companion melee weapons; Eye of Tepok a Wizard or Priest. A unit that already
 * has the effect this turn is left out.
 */
export function asterismTargets(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  id: string,
): UnitState[] {
  return seraphonUnits(scenario, state, player).filter((u) => {
    if (hasEffect(state, id, u)) return false;
    switch (id) {
      case COILS_OF_SOTEK_ID:
        return coilsEnemies(scenario, state, u).length > 0;
      case RAYS_OF_CHOTEC_ID:
        return true;
      case JAWS_OF_ITZL_ID:
        return hasCompanion(scenario, u);
      case EYE_OF_TEPOK_ID:
        return isCaster(scenario, u);
      default:
        return false;
    }
  });
}

/** The phase each asterism ability is used in. */
const PHASE_OF: Record<string, GameState['phase']> = {
  [COILS_OF_SOTEK_ID]: 'hero',
  [RAYS_OF_CHOTEC_ID]: 'movement',
  [JAWS_OF_ITZL_ID]: 'combat',
  [EYE_OF_TEPOK_ID]: 'hero',
};

const NAME_OF: Record<string, string> = {
  [COILS_OF_SOTEK_ID]: 'Coils of Sotek',
  [RAYS_OF_CHOTEC_ID]: 'Rays of Chotec',
  [JAWS_OF_ITZL_ID]: 'Jaws of Itzl',
  [EYE_OF_TEPOK_ID]: 'Eye of Tepok',
};

/** The option of asterism ability `id` on `unit`, its first target (null when not offered). */
function asterismOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  id: string,
): { targets: UnitId[] } | null {
  if (state.phase !== PHASE_OF[id] || !asterismReady(state, unit.owner, id)) return null;
  if (!asterismTargets(scenario, state, unit.owner, id).some((u) => u.id === unit.id)) return null;
  const targets =
    id === COILS_OF_SOTEK_ID ? coilsEnemies(scenario, state, unit).map((e) => e.id) : [];
  return { targets };
}

/**
 * The asterism abilities in `unit`'s player's own turn, as main options: Coils of Sotek and Eye
 * of Tepok in the hero phase, Rays of Chotec in the movement phase.
 */
export function traitsUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    decision.kind !== 'main' ||
    state.active !== unit.owner ||
    state.stack.length > 0 ||
    unit.status !== 'battlefield'
  ) {
    return [];
  }
  const out: UnitOption[] = [];
  for (const id of [COILS_OF_SOTEK_ID, EYE_OF_TEPOK_ID, RAYS_OF_CHOTEC_ID]) {
    const o = asterismOption(scenario, state, unit, id);
    if (o) {
      out.push({
        t: 'ability',
        abilityId: id,
        name: NAME_OF[id]!,
        kind: 'activated',
        targets: o.targets,
      });
    }
  }
  return out;
}

const reactionOption = (id: string, unit: UnitState, targets: UnitId[]): ReactionOption => ({
  ability: 'pack',
  abilityId: id,
  name: NAME_OF[id]!,
  unit: unit.id,
  cost: 0,
  targets,
});

/** Jaws of Itzl in the start-of-combat window (Core 13.1), each player's in turn. */
export function traitsStartOfCombat(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  return unitsOf(state, player).flatMap((u) => {
    const o = asterismOption(scenario, state, u, JAWS_OF_ITZL_ID);
    return o ? [reactionOption(JAWS_OF_ITZL_ID, u, o.targets)] : [];
  });
}

/** Coils of Sotek once the opponent has finished their hero phase (Core 13.0, I277). */
export function traitsEndOfPhase(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (state.phase !== 'hero' || state.active === player) return [];
  return unitsOf(state, player).flatMap((u) => {
    const o = asterismOption(scenario, state, u, COILS_OF_SOTEK_ID);
    return o ? [reactionOption(COILS_OF_SOTEK_ID, u, o.targets)] : [];
  });
}

/** Whether `id` is one of the asterism abilities. */
export const isAsterismAbility = (id: string): boolean => id in ASTERISM_OF;

/** Uses an asterism ability (from a main option or a reaction); true when `action` is one. */
export function traitsUseAbility(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean {
  if (!isAsterismAbility(action.abilityId)) return false;
  const { s, scenario } = ctx;
  const unit = s.units[action.unit];
  const id = action.abilityId;
  const offered = unit ? asterismOption(scenario, s, unit, id) : null;
  // Coils of Sotek: a main option in the player's own hero phase, a reaction in the opponent's
  // (a player who is not active only gets here from a reaction). Rays and Eye: main options.
  // Jaws: the start-of-combat window, before any unit has fought this phase.
  const main = unit !== undefined && s.active === unit.owner && s.stack.length === 0;
  const timingOk =
    id === JAWS_OF_ITZL_ID
      ? s.unitOrder.every((uid) => !s.units[uid]!.fought)
      : id === COILS_OF_SOTEK_ID
        ? main || (unit !== undefined && s.active !== unit.owner)
        : main;
  if (!unit || !offered || !timingOk) illegal(`${NAME_OF[id]} cannot be used now.`);
  let enemy: UnitState | undefined;
  if (id === COILS_OF_SOTEK_ID) {
    enemy = s.units[action.target ?? offered.targets[0] ?? ''];
    if (!enemy || !offered.targets.includes(enemy.id)) {
      illegal('Coils of Sotek: pick an enemy unit in combat with the target.');
    }
  }
  markRound(s, unit.owner, id);
  applyAsterism(ctx, id, unit, enemy);
  // Pushed first, so it is asked after the second target.
  askChosenHunterTarget(ctx, id, unit);
  askSecondTarget(ctx, id, unit);
  return true;
}

function asterismEffect(
  id: string,
  unit: UnitState,
  target: UnitState,
  data?: ActiveEffect['data'],
): ActiveEffect {
  return {
    id,
    name: NAME_OF[id]!,
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
    ...(data ? { data } : {}),
  };
}

/** Applies asterism ability `id` to `target` (with `enemy` for Coils of Sotek). */
function applyAsterism(ctx: Ctx, id: string, target: UnitState, enemy?: UnitState): void {
  const { s } = ctx;
  const note = (text: string) => ctx.events.push({ t: 'note', text });
  switch (id) {
    case COILS_OF_SOTEK_ID: {
      if (!enemy) return;
      // One effect per enemy unit, naming every target it is held by (the -1 does not stack).
      const held = (s.effects ?? []).find(
        (e) => e.id === id && e.targetUnit === enemy.id && e.owner === target.owner,
      );
      if (held) {
        held.data = { ...held.data, holders: `${String(held.data?.holders ?? '')},${target.id}` };
      } else {
        addEffect(s, asterismEffect(id, target, enemy, { holders: target.id }));
      }
      note(
        `Coils of Sotek: -1 Attacks this turn for ${enemy.name}'s melee weapons while it is in combat with ${target.name}.`,
      );
      return;
    }
    case RAYS_OF_CHOTEC_ID:
      addEffect(s, asterismEffect(id, target, target));
      note(`Rays of Chotec: ${target.name} can still shoot and charge this turn after running.`);
      return;
    case JAWS_OF_ITZL_ID:
      addEffect(s, asterismEffect(id, target, target));
      note(
        `Jaws of Itzl: +1 Attacks this turn for ${target.name}'s Companion weapons while it is within 6" of a damaged enemy unit` +
          (hasKeyword(ctx.scenario, target, 'MONSTER') ? ', and +1 Damage.' : '.'),
      );
      return;
    case EYE_OF_TEPOK_ID:
      addEffect(s, asterismEffect(id, target, target));
      note(
        `Eye of Tepok: ${target.name} rolls 1 extra dice for its next casting or chanting roll this turn.`,
      );
      return;
  }
}

/**
 * With 3 or more asterisms (Astral Meditations counting, I280) an asterism ability picks an
 * additional target: asked as a question (none is an answer). For Coils of Sotek each option is
 * a friendly unit and an enemy unit in combat with it.
 */
function askSecondTarget(ctx: Ctx, id: string, first: UnitState): void {
  const { s, scenario } = ctx;
  if (asterismCount(scenario, s, first.owner) < SECOND_TARGET_FROM) return;
  const friends = asterismTargets(scenario, s, first.owner, id).filter((u) => u.id !== first.id);
  const options =
    id === COILS_OF_SOTEK_ID
      ? friends.flatMap((f) =>
          coilsEnemies(scenario, s, f).map((e) => ({
            id: `${f.id}>${e.id}`,
            label: `${f.name}: ${e.name}`,
            detail: `-1 Attacks for ${e.name}'s melee weapons while in combat with ${f.name}.`,
          })),
        )
      : friends.map((f) => ({ id: f.id, label: f.name }));
  if (options.length === 0) return;
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    key: SECOND_TARGET_KEY,
    player: first.owner,
    title: `${NAME_OF[id]}: a second target`,
    prompt: `You have witnessed 3 or more asterisms: pick an additional friendly Seraphon unit to be a target of ${NAME_OF[id]}, or pass.`,
    options,
    min: 0,
    max: 1,
    ...(id === COILS_OF_SOTEK_ID ? {} : { units: true }),
    defaults: [options[0]!.id],
    data: { ability: id, first: first.id },
  });
}

/** The options of an asterism ability `id` for one more friendly unit (`friend>enemy` for Coils). */
function extraTargetOptions(
  ctx: Ctx,
  id: string,
  friends: UnitState[],
): { id: string; label: string; detail?: string }[] {
  return id === COILS_OF_SOTEK_ID
    ? friends.flatMap((f) =>
        coilsEnemies(ctx.scenario, ctx.s, f).map((e) => ({
          id: `${f.id}>${e.id}`,
          label: `${f.name}: ${e.name}`,
          detail: `-1 Attacks for ${e.name}'s melee weapons while in combat with ${f.name}.`,
        })),
      )
    : friends.map((f) => ({ id: f.id, label: f.name }));
}

/**
 * Chosen Hunter: once its target has been destroyed, the bearer can be picked as an additional
 * target of a friendly asterism ability, beyond any other targets (I640).
 */
function askChosenHunterTarget(ctx: Ctx, id: string, first: UnitState): void {
  const { s, scenario } = ctx;
  const allowed = new Set(asterismTargets(scenario, s, first.owner, id).map((u) => u.id));
  for (const hunter of seraphonUnits(scenario, s, first.owner)) {
    if (
      hunter.id === first.id ||
      !allowed.has(hunter.id) ||
      !abilitiesOf(scenario, hunter).some((a) => a.id === CHOSEN_HUNTER_ID) ||
      !chosenPreyDestroyed(s, hunter)
    ) {
      continue;
    }
    const options = extraTargetOptions(ctx, id, [hunter]);
    if (options.length === 0) continue;
    pushPackChoice(ctx, {
      packId: SERAPHON_PACK_ID,
      key: CHOSEN_HUNTER_TARGET_KEY,
      player: first.owner,
      title: `${NAME_OF[id]}: Chosen Hunter`,
      prompt: `${hunter.name}'s Chosen Hunter target has been destroyed: it can also be a target of ${NAME_OF[id]}, or pass.`,
      options,
      min: 0,
      max: 1,
      ...(id === COILS_OF_SOTEK_ID ? {} : { units: true }),
      defaults: [options[0]!.id],
      data: { ability: id, first: first.id },
    });
  }
}

function answerSecondTarget(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const pick = ids[0];
  if (!pick) return;
  const id = String(frame.data?.ability ?? '');
  const [friendId, enemyId] = pick.split('>');
  const friend = ctx.s.units[friendId ?? ''];
  if (!friend) return;
  applyAsterism(ctx, id, friend, enemyId ? ctx.s.units[enemyId] : undefined);
}

// ─── The effects ──────────────────────────────────────────────────────────────

registerAbility({
  id: COILS_OF_SOTEK_ID,
  name: 'Coils of Sotek',
  kind: 'activated',
  bsdata: true,
  // -1 Attacks for the enemy unit's melee weapons while it is in combat with any of the targets;
  // a fixed Attacks characteristic stays at 1 or more (as I226).
  effectWeaponFor: (eff, unit, weapon, scenario, state) => {
    if (unit.id !== eff.targetUnit || weapon.kind !== 'melee') return weapon;
    const holders = String(eff.data?.holders ?? '')
      .split(',')
      .map((id) => state.units[id])
      .filter((u): u is UnitState => !!u && u.status === 'battlefield');
    if (!holders.some((h) => unitsWithin(scenario, unit, h, COMBAT_RANGE))) return weapon;
    const { n, plus } = weapon.attacks;
    return {
      ...weapon,
      attacks: { ...weapon.attacks, plus: n === 0 ? Math.max(1, plus - 1) : plus - 1 },
    };
  },
});

registerAbility({
  id: RAYS_OF_CHOTEC_ID,
  name: 'Rays of Chotec',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ runAndShoot: true, runAndCharge: true }),
});

registerAbility({
  id: JAWS_OF_ITZL_ID,
  name: 'Jaws of Itzl',
  kind: 'activated',
  bsdata: true,
  // The ability names Companion weapons, so it applies to them (Companion ignores only modifiers
  // that do not; as Call of Itzl, I268).
  effectWeaponFor: (eff, unit, weapon, scenario, state) => {
    if (
      unit.id !== eff.targetUnit ||
      !weapon.abilities.some((a) => a.t === 'companion') ||
      !unitsOf(state, opponent(unit.owner)).some(
        (e) =>
          !isFactionTerrainUnit(scenario, e) &&
          isDamaged(e) &&
          unitsWithin(scenario, unit, e, JAWS_RANGE),
      )
    ) {
      return weapon;
    }
    const monster = hasKeyword(scenario, unit, 'MONSTER');
    return {
      ...weapon,
      attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 },
      ...(monster ? { damage: { ...weapon.damage, plus: weapon.damage.plus + 1 } } : {}),
    };
  },
});

registerAbility({
  id: EYE_OF_TEPOK_ID,
  name: 'Eye of Tepok',
  kind: 'activated',
  bsdata: true,
  // 1 more dice for the next casting (3 dice, keep 2) or chanting roll (2 dice, keep 1) this
  // turn; the dice removed is the lowest (I277).
  extraRollDie: true,
});

registerAbility({
  id: WILL_OF_THE_OLD_ONES_ID,
  name: 'Will of the Old Ones',
  kind: 'activated',
  bsdata: true,
});
registerAbility({ id: HEED_THE_STARS_ID, name: 'Heed the Stars', kind: 'activated', bsdata: true });

/** Whether `player`'s battle formation is the Thunderquake Warhost (Living Bastions). */
const livingBastions = (scenario: Scenario, player: PlayerId): boolean =>
  scenario.armies[player].formation.abilities.some((a) => a.id === LIVING_BASTIONS_ID);

/**
 * Living Bastions: Ward (6+) for a friendly Seraphon unit wholly within 12" of a friendly
 * Seraphon Monster; a Seraphon Monster is within 12" of itself (I279).
 */
export function livingBastionWard(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (
    unit.status !== 'battlefield' ||
    !livingBastions(scenario, unit.owner) ||
    isFactionTerrainUnit(scenario, unit) ||
    unit.isManifestation ||
    !hasKeyword(scenario, unit, 'SERAPHON')
  ) {
    return false;
  }
  if (hasKeyword(scenario, unit, 'MONSTER')) return true;
  return unitsOf(state, unit.owner).some(
    (m) =>
      m.id !== unit.id &&
      !isFactionTerrainUnit(scenario, m) &&
      hasKeyword(scenario, m, 'SERAPHON') &&
      hasKeyword(scenario, m, 'MONSTER') &&
      unitWhollyWithin(scenario, m, unit, BASTION_RANGE),
  );
}

// Interpret the Great Plan is the trait every Seraphon army has: its army-wide grants carry the
// formation's Living Bastions (as Form Up carries the Cities of Sigmar formations).
registerAbility({
  id: INTERPRET_THE_GREAT_PLAN_ID,
  name: 'Interpret the Great Plan',
  kind: 'passive',
  bsdata: true,
  battleTraitGrants: (unit, scenario, state) =>
    livingBastionWard(scenario, state, unit) ? { ward: 6 } : {},
});
registerAbility({ id: LIVING_BASTIONS_ID, name: 'Living Bastions', kind: 'passive', bsdata: true });
