/**
 * Disciples of Tzeentch battle traits and the Argent Shard (task DT4), from
 * data/factions/disciples-of-tzeentch.json:
 *
 * - Eldritch Illusions (9aab-2117-d699-8eef), Once Per Turn (Army), Deployment Phase: up to 3
 *   friendly non-MONSTER Disciples of Tzeentch units are removed and set up in reserve **masked by
 *   illusion**; such units are destroyed at the end of the fifth battle round, not at the start of
 *   the fourth. Asked once the armies are set up, at the start of the first round (I501).
 * - All Part of the Plan (90a7-fb66-4aaa-baee), Passive: the army's **fate points** (0 to 9),
 *   gained when it loses the priority roll, when a friendly Disciples of Tzeentch unit's spell is
 *   unbound or it miscasts, when the opponent gains control of an objective the army controlled at
 *   the start of the turn, and when a friendly Argent Shard is demolished (I502).
 * - Smoke and Mirrors (cebd-703c-bccb-a5c3), Once Per Turn (Army), Any Hero Phase: a unit masked
 *   by illusion is set up wholly within 6" of a friendly non-MONSTER unit and not in combat, and
 *   that unit goes into reserve masked by illusion (I503).
 * - Silver Simulacrum (f55e-9317-a160-9f0f), Once Per Battle (Army), Deployment Phase: a second
 *   Argent Shard, wholly within friendly territory, more than 3" from all objectives and other
 *   terrain features. Asked with Eldritch Illusions (I501, I505).
 * - Destined to Serve (3715-aebd-4cbf-119c): before damage points are allocated to a friendly
 *   Disciples of Tzeentch unit, spend fate points to remove damage points (`damagePool.ts`, I504).
 * - Destined Arcana (6083-1b1f-582a-16ee): a roll reaction to a declared Spell, +1 to the casting
 *   roll for each fate point spent (I504).
 * - Destined for Battle (2f2b-6eac-02fb-0053): a reaction to a declared Charge in your turn, +1
 *   to the charge roll for each fate point spent (I504).
 * - The Argent Shard: Magical Focus (70b3-9ca8-4148-e08e), Once Per Turn (Army), Any Hero Phase:
 *   the next Spell of a friendly Disciples of Tzeentch unit this phase may be measured from the
 *   Shard (I506); Sorcerous Duplication (f149-7071-dc56-90f9), Once Per Turn (Army), Any Movement
 *   Phase: a second Shard within 12", or the Shard set up again (I505).
 *
 * Battle formations, heroic traits, artefacts and Visions of Fate (task DT5, I507 to I520):
 * Cometh the Hour (c578-9f94-a67e-9f69), Inevitable Ending (5d4e-46d1-468b-9a7e), Twist of Fate
 * (58c0-e1ca-5ae-5ff6), Hideous Unpredictability (51d9-272f-f541-22d1); Silver Summoner
 * (7ba6-cf74-8a9-c34d, a command), Grand Illusionist (fe09-e45f-e8b6-2693), Devolving Aura
 * (e626-a0db-fca3-d781); Tome of Scorched Insight (5211-25a8-b5cb-0952), The Searing Eye
 * (a146-fd5d-729e-2453), The Five Verses of Volarian (d49c-367f-ade1-d9b9), Kairic Tome
 * (db0a-160b-6531-3502), Fate Slicer (8dea-5426-44ad-d9ab), Cloaked in Wyrdflame
 * (e686-c59b-db73-2b36); Vision of Defiant Supremacy (21ee-d30b-7e0c-6852), Vision of Destined
 * Conquest (02cf-b254-4f31-d244), Vision of Arcane Sacrifice (62d7-0f55-833e-52ad).
 *
 * The faction is a core `EngineExtension` (pack id `disciples-of-tzeentch`). Readings are I501
 * onward in docs/RULES-DECISIONS.md. The app has no place that shows a faction's own resource, so
 * the fate points are shown in the questions and options that spend them and in the log (I502).
 */
import type { Weapon } from '../../data/profile.js';
import {
  abilitiesOf,
  addEffect,
  effectsOnUnit,
  getAbility,
  registerAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { useCommandOn } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal, rollD3, rollD6 } from '../../engine/ctx.js';
import { destroyUnit } from '../../engine/damage.js';
import { commandBlocker } from '../../engine/eligibility.js';
import { reduceWaitingDamage, registerDamagePoolHook } from '../../engine/damagePool.js';
import {
  pushPackChoice,
  registerExtension,
  type EngineExtension,
} from '../../engine/extensions.js';
import {
  aliveCount,
  COMBAT_RANGE,
  hasKeyword,
  inCombat,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import { registerReserveKeeper } from '../../engine/reserve.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type {
  Action,
  Decision,
  Frame,
  GameEvent,
  GameState,
  PlayerId,
  PlayerState,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import { clampFury } from '../core/fury.js';
import { contestedObjective } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { objectiveWhollyOutsideFriendlyTerritory } from '../core/tactics/shared.js';

export const TZEENTCH_PACK_ID = 'disciples-of-tzeentch';
export const TZEENTCH_FACTION = 'disciples-of-tzeentch';
export const ELDRITCH_ILLUSIONS_ID = '9aab-2117-d699-8eef';
export const ALL_PART_OF_THE_PLAN_ID = '90a7-fb66-4aaa-baee';
export const SMOKE_AND_MIRRORS_ID = 'cebd-703c-bccb-a5c3';
export const SILVER_SIMULACRUM_ID = 'f55e-9317-a160-9f0f';
export const DESTINED_TO_SERVE_ID = '3715-aebd-4cbf-119c';
export const DESTINED_ARCANA_ID = '6083-1b1f-582a-16ee';
export const DESTINED_FOR_BATTLE_ID = '2f2b-6eac-02fb-0053';
export const MAGICAL_FOCUS_ID = '70b3-9ca8-4148-e08e';
export const SORCEROUS_DUPLICATION_ID = 'f149-7071-dc56-90f9';
/** The Argent Shard's warscroll id. */
export const ARGENT_SHARD_ID = '6ca7-16cb-53a8-71c0';

const DOT = 'DISCIPLES OF TZEENTCH';
/** All Part of the Plan: "You can have a maximum of 9 fate points." */
export const MAX_FATE = 9;
/** Eldritch Illusions: "Pick up to 3 ... units". */
export const ILLUSIONS_MAX = 3;
/** Eldritch Illusions: masked units are destroyed at the end of this battle round. */
export const MASKED_DESTROYED_ROUND = 5;
/** Smoke and Mirrors: "wholly within 6\" of the target". */
export const SMOKE_RANGE = 6;
/** Silver Simulacrum and Sorcerous Duplication: "more than 3\" from all objectives". */
export const SHARD_OBJECTIVE_GAP = 3;
/** Silver Simulacrum: "more than 3\" from ... other terrain features". */
export const SIMULACRUM_TERRAIN_GAP = 3;
/** Sorcerous Duplication: "wholly within 12\"", "more than 1\" from all other terrain features". */
export const DUPLICATION_RANGE = 12;
export const DUPLICATION_TERRAIN_GAP = 1;
/** Sorcerous Duplication: "more than 9\" from all enemy units". */
export const DUPLICATION_ENEMY_GAP = 9;

const ILLUSIONS_KEY = 'eldritch-illusions';
const SIMULACRUM_KEY = 'silver-simulacrum';
const SERVE_KEY = 'destined-to-serve';
/** Sorcerous Duplication's two effects (`Action.choice`, or `abilityId#choice` as a reaction). */
export const DUPLICATE = 'copy';
export const RELOCATE = 'move';

/** The army's state under `player.ext['disciples-of-tzeentch']`. */
export interface TzeentchState {
  /** All Part of the Plan: the army's fate points (0 to 9). */
  fate?: number;
  /** The objectives' controllers at the start of the current turn and of the turn before it. */
  objNow?: Record<string, PlayerId | null>;
  objPrev?: Record<string, PlayerId | null>;
  /** The units masked by illusion (in reserve). */
  masked?: string[];
  /** Eldritch Illusions and Silver Simulacrum have been asked (the deployment phase is over). */
  deployAsked?: boolean;
  /** Smoke and Mirrors waiting for the substitute to be set up. */
  smoke?: { target: string; substitute: string };
  /** Units set up by Smoke and Mirrors, with the turn (`turnSerial`) they were set up in. */
  smoked?: { unit: string; turn: number }[];
  /** A Shard being set up (Silver Simulacrum, Sorcerous Duplication) or set up again. */
  shard?: { unit: string; ability: string; created: boolean; at?: { x: number; y: number } };
  /** How many Argent Shards the army has had (for the new ones' ids). */
  shards?: number;
  /** Inevitable Ending: the unit picked this turn (`turn` is its `turnSerial`). */
  ending?: { turn: number; unit: string };
  /** Twist of Fate: the rolls owed once the abilities that spent fate points have resolved. */
  twist?: string[];
  /** Hideous Unpredictability: the masked unit waiting to be set up. */
  hideous?: string;
  /** Silver Summoner: the replacement unit waiting to be set up, and the Hero that commanded it. */
  summoned?: { unit: string; bearer: string };
  /**
   * Fate Slicer: this turn's attacks (`bearer>target`), successful spells (`bearer~spell name`)
   * and the bearers that slew models.
   */
  slicer?: { turn: number; hits: string[]; spells: string[]; slew: string[] };
  /** Vision of Defiant Supremacy: the winner of the priority roll and its round. */
  priority?: { round: number; winner: PlayerId };
  /** Vision of Arcane Sacrifice: the bearers already destroyed once. */
  sacrificed?: string[];
  /** Tome of Scorched Insight: the spells to bar once their declaration is over. */
  scorched?: { unit: string; spell: string }[];
}

const stateOf = (s: GameState, player: PlayerId): TzeentchState => {
  const p = s.players[player];
  p.ext ??= {};
  return (p.ext[TZEENTCH_PACK_ID] ??= {}) as TzeentchState;
};

const readState = (s: GameState, player: PlayerId): TzeentchState =>
  (s.players[player].ext?.[TZEENTCH_PACK_ID] ?? {}) as TzeentchState;

/** The player's fate points. */
export const fatePoints = (state: GameState, player: PlayerId): number =>
  readState(state, player).fate ?? 0;

const isTzeentchArmy = (scenario: Scenario, player: PlayerId): boolean =>
  scenario.armies[player].faction === TZEENTCH_FACTION;

const hasTrait = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].battleTraits.some((t) => t.id === id);

const isTzeentch = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, DOT);

/** True for an Argent Shard (the army's first or one set up later). */
export const isArgentShard = (unit: UnitState): boolean => unit.profileId === ARGENT_SHARD_ID;

/** The player's Argent Shards on the battlefield. */
export const shardsOf = (state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player).filter(isArgentShard);

const armyUsed = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(id);

function markArmyUsed(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
}

function unmarkArmyUsed(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = (p.usedOncePerTurn ?? []).filter((u) => u !== id);
}

/** Each turn of the battle, numbered in order (round 1's first turn is 2). */
const turnSerial = (s: GameState): number => s.round * 2 + s.turnIndex;

const note = (ctx: Ctx, text: string): void => {
  ctx.events.push({ t: 'note', text });
};

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

const ownMain = (state: GameState, player: PlayerId, decision: Decision, phase: string): boolean =>
  decision.kind === 'main' &&
  decision.phase === phase &&
  state.active === player &&
  state.stack.length === 0;

// ─── All Part of the Plan: fate points ──────────────────────────────────────────

/** Gains `n` fate points (at most 9 in all) and says so in the log. */
export function gainFate(ctx: Ctx, player: PlayerId, n: number, why: string): void {
  if (!hasTrait(ctx.scenario, player, ALL_PART_OF_THE_PLAN_ID)) return;
  const st = stateOf(ctx.s, player);
  const before = st.fate ?? 0;
  st.fate = Math.min(MAX_FATE, before + n);
  note(
    ctx,
    st.fate > before
      ? `All Part of the Plan: ${why}, +${st.fate - before} fate point (${plural(st.fate, 'fate point')}).`
      : `All Part of the Plan: ${why}, but the army already has ${MAX_FATE} fate points.`,
  );
}

/** Spends `n` fate points (the caller has checked there are enough). */
function spendFate(ctx: Ctx, player: PlayerId, n: number, why: string): void {
  const st = stateOf(ctx.s, player);
  if (n < 1 || n > (st.fate ?? 0)) illegal(`Spend 1 to ${st.fate ?? 0} fate points.`);
  st.fate = (st.fate ?? 0) - n;
  note(ctx, `${why}: ${plural(n, 'fate point')} spent (${plural(st.fate, 'fate point')} left).`);
}

const controllers = (s: GameState): Record<string, PlayerId | null> =>
  Object.fromEntries(s.objectives.map((o) => [o.id, o.controller]));

/** The objectives' controllers at the start of each turn (both players' hooks run). */
function snapshotObjectives(ctx: Ctx, player: PlayerId): void {
  const st = stateOf(ctx.s, player);
  st.objPrev = st.objNow ?? controllers(ctx.s);
  st.objNow = controllers(ctx.s);
}

/**
 * The fate points the events of an action earn (I502): a lost priority roll, a friendly spell
 * unbound, a friendly miscast, an objective the opponent took that the army held at the start of
 * the turn (events before a `turnStart` belong to the turn before it), a demolished Argent Shard.
 */
function earnFate(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!hasTrait(scenario, player, ALL_PART_OF_THE_PLAN_ID)) return;
  const st = readState(s, player);
  const friendlyTzeentch = (id: string): boolean => {
    const u = s.units[id];
    return !!u && u.owner === player && isTzeentch(scenario, u);
  };
  let snapshot = ctx.events.some((e) => e.t === 'turnStart') ? st.objPrev : st.objNow;
  for (const e of [...ctx.events]) {
    if (e.t === 'turnStart') snapshot = readState(s, player).objNow;
    else if (e.t === 'priority' && e.winner !== player) {
      gainFate(ctx, player, 1, 'you lost the priority roll');
    } else if (e.t === 'unbind' && e.unbound && friendlyTzeentch(e.caster)) {
      gainFate(ctx, player, 1, `${e.ability} was unbound`);
    } else if (e.t === 'cast' && e.miscast && friendlyTzeentch(e.unit)) {
      gainFate(ctx, player, 1, `${s.units[e.unit]!.name} miscast ${e.ability}`);
    } else if (
      e.t === 'objective' &&
      e.controller === opponent(player) &&
      snapshot?.[e.objective] === player
    ) {
      gainFate(ctx, player, 1, `your opponent took objective ${e.objective}`);
    } else if (e.t === 'damage' && e.destroyed) {
      const u = s.units[e.unit];
      if (u && u.owner === player && isArgentShard(u)) {
        gainFate(ctx, player, 1, `${u.name} was demolished`);
      }
    }
  }
}

registerAbility({
  id: ALL_PART_OF_THE_PLAN_ID,
  name: 'All Part of the Plan',
  kind: 'passive',
  bsdata: true,
});

// ─── Destined to Serve, Destined Arcana, Destined for Battle ───────────────────────

registerAbility({
  id: DESTINED_TO_SERVE_ID,
  name: 'Destined to Serve',
  kind: 'passive',
  bsdata: true,
});

/**
 * Destined to Serve: asked before damage points are allocated to a friendly Disciples of Tzeentch
 * unit (not faction terrain, I504) while the army has fate points.
 */
function serveApplies(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    isTzeentchArmy(scenario, unit.owner) &&
    hasTrait(scenario, unit.owner, DESTINED_TO_SERVE_ID) &&
    fatePoints(state, unit.owner) > 0 &&
    !isFactionTerrainUnit(scenario, unit) &&
    isTzeentch(scenario, unit)
  );
}

function askServe(ctx: Ctx, unit: UnitState, amount: number): void {
  const fate = fatePoints(ctx.s, unit.owner);
  const most = Math.min(fate, amount);
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player: unit.owner,
    key: SERVE_KEY,
    title: 'Destined to Serve',
    prompt: `${plural(amount, 'damage point')} are about to be allocated to ${unit.name}. Spend fate points to remove 1 damage point each? You have ${plural(fate, 'fate point')}.`,
    options: [
      { id: '0', label: 'Spend none' },
      ...Array.from({ length: most }, (_, i) => ({
        id: String(i + 1),
        label: `Spend ${i + 1}: remove ${plural(i + 1, 'damage point')}`,
      })),
    ],
    min: 1,
    max: 1,
    defaults: ['0'],
    data: { unit: unit.id },
  });
}

registerDamagePoolHook({ id: DESTINED_TO_SERVE_ID, applies: serveApplies, ask: askServe });

function answerServe(ctx: Ctx, player: PlayerId, unitId: string, pick: string): void {
  const n = Number(pick);
  if (!Number.isInteger(n) || n <= 0) return;
  spendFate(ctx, player, n, 'Destined to Serve');
  const removed = reduceWaitingDamage(ctx, n);
  // Twist of Fate: its own roll for Destined to Serve, once damage points were removed (I509).
  if (removed > 0) owe(ctx, player, 'Destined to Serve');
  note(
    ctx,
    `Destined to Serve: ${plural(removed, 'damage point')} removed from ${ctx.s.units[unitId]?.name ?? 'the unit'}'s damage pool.`,
  );
}

const fateAmounts = (state: GameState, player: PlayerId): number[] =>
  Array.from({ length: fatePoints(state, player) }, (_, i) => i + 1);

/** Destined Arcana: a roll reaction of the caster itself, one option per number of fate points. */
registerAbility({
  id: DESTINED_ARCANA_ID,
  name: 'Destined Arcana',
  kind: 'activated',
  bsdata: true,
  traitRollReaction: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, state, _holder, actor) =>
      isTzeentchArmy(scenario, actor.owner) &&
      isTzeentch(scenario, actor) &&
      fatePoints(state, actor.owner) > 0,
    amounts: (_scenario, state, _holder, actor) => fateAmounts(state, actor.owner),
    amountLabel: (n) => `Destined Arcana: +${n} to the casting roll (${plural(n, 'fate point')})`,
    use: (ctx, _holder, actor, amount) => {
      const n = amount ?? 0;
      spendFate(ctx, actor.owner, n, 'Destined Arcana');
      owe(ctx, actor.owner, 'Destined Arcana');
      note(ctx, `Destined Arcana: +${n} to ${actor.name}'s casting roll.`);
      return n;
    },
  },
});

/** Destined for Battle: the charge roll's modifier, an effect on the charging unit this phase. */
registerAbility({
  id: DESTINED_FOR_BATTLE_ID,
  name: 'Destined for Battle',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff) => ({ chargeRollModifier: Number(eff.data?.bonus ?? 0) }),
});

/** Destined for Battle: offered to the charging unit's army in its own turn, one per amount. */
function battleOptions(scenario: Scenario, state: GameState, charger: UnitState): ReactionOption[] {
  if (
    state.active !== charger.owner ||
    !hasTrait(scenario, charger.owner, DESTINED_FOR_BATTLE_ID) ||
    !isTzeentch(scenario, charger)
  ) {
    return [];
  }
  return fateAmounts(state, charger.owner).map((n) => ({
    ability: 'pack' as const,
    abilityId: `${DESTINED_FOR_BATTLE_ID}#${n}`,
    name: `Destined for Battle: +${n} to the charge roll (${plural(n, 'fate point')})`,
    unit: charger.id,
    cost: 0,
  }));
}

function useBattle(ctx: Ctx, unitId: string, amount: number): void {
  const unit = ctx.s.units[unitId];
  if (
    !unit ||
    !battleOptions(ctx.scenario, ctx.s, unit).some(
      (o) => o.abilityId === `${DESTINED_FOR_BATTLE_ID}#${amount}`,
    )
  ) {
    illegal('Destined for Battle cannot be used now.');
  }
  spendFate(ctx, unit.owner, amount, 'Destined for Battle');
  owe(ctx, unit.owner, 'Destined for Battle');
  addEffect(ctx.s, {
    id: DESTINED_FOR_BATTLE_ID,
    name: 'Destined for Battle',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
    data: { bonus: amount },
  });
  note(ctx, `Destined for Battle: +${amount} to ${unit.name}'s charge roll.`);
}

// ─── Masked by illusion: Eldritch Illusions and Smoke and Mirrors ──────────────

registerAbility({
  id: ELDRITCH_ILLUSIONS_ID,
  name: 'Eldritch Illusions',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: SMOKE_AND_MIRRORS_ID,
  name: 'Smoke and Mirrors',
  kind: 'activated',
  bsdata: true,
});

/** True when `unit` is in reserve masked by illusion. */
export function isMasked(state: GameState, unit: UnitState): boolean {
  return (
    unit.status === 'reserve' &&
    unit.inAmbush === true &&
    (readState(state, unit.owner).masked ?? []).includes(unit.id)
  );
}

/** The player's units masked by illusion. */
export const maskedUnits = (state: GameState, player: PlayerId): UnitState[] =>
  (readState(state, player).masked ?? [])
    .map((id) => state.units[id]!)
    .filter((u) => u && isMasked(state, u));

// Masked units are not destroyed at the start of the fourth round (Eldritch Illusions).
registerReserveKeeper((_scenario, state, unit) => isMasked(state, unit));

/** Removes `unit` from the battlefield and sets it up in reserve masked by illusion. */
function mask(ctx: Ctx, unit: UnitState): void {
  unit.status = 'reserve';
  unit.inAmbush = true;
  const st = stateOf(ctx.s, unit.owner);
  st.masked = [...(st.masked ?? []).filter((id) => id !== unit.id), unit.id];
}

/** Units Eldritch Illusions and Smoke and Mirrors can mask: friendly non-MONSTER Tzeentch units. */
const maskable = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' &&
  isTzeentch(scenario, unit) &&
  !hasKeyword(scenario, unit, 'MONSTER') &&
  !isFactionTerrainUnit(scenario, unit) &&
  !unit.isManifestation;

export const illusionCandidates = (scenario: Scenario, state: GameState, player: PlayerId) =>
  unitsOf(state, player).filter((u) => maskable(scenario, u));

/**
 * Eldritch Illusions and Silver Simulacrum (Deployment Phase): asked once the armies are set up,
 * at the start of the first battle round (I501). Silver Simulacrum is asked first.
 */
function askDeployment(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.round !== 1 || !isTzeentchArmy(scenario, player)) return;
  const st = stateOf(s, player);
  if (st.deployAsked) return;
  st.deployAsked = true;
  const candidates = illusionCandidates(scenario, s, player);
  if (hasTrait(scenario, player, ELDRITCH_ILLUSIONS_ID) && candidates.length > 0) {
    pushPackChoice(ctx, {
      packId: TZEENTCH_PACK_ID,
      player,
      key: ILLUSIONS_KEY,
      title: 'Eldritch Illusions',
      prompt: `Pick up to ${ILLUSIONS_MAX} units to remove from the battlefield and set up in reserve masked by illusion. They can come back with Smoke and Mirrors and are destroyed at the end of round ${MASKED_DESTROYED_ROUND} if they are still masked.`,
      options: candidates.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: Math.min(ILLUSIONS_MAX, candidates.length),
      units: true,
      defaults: [],
    });
  }
  if (hasTrait(scenario, player, SILVER_SIMULACRUM_ID) && canSimulacrum(s, player)) {
    pushPackChoice(ctx, {
      packId: TZEENTCH_PACK_ID,
      player,
      key: SIMULACRUM_KEY,
      title: 'Silver Simulacrum',
      prompt:
        'Set up a second Argent Shard wholly within your territory, more than 3" from all objectives and other terrain features?',
      options: [
        { id: 'yes', label: 'Set up another Argent Shard' },
        { id: 'no', label: 'No' },
      ],
      min: 1,
      max: 1,
      defaults: ['no'],
    });
  }
}

const canSimulacrum = (state: GameState, player: PlayerId): boolean =>
  !(state.players[player].usedOncePerBattle ?? []).includes(SILVER_SIMULACRUM_ID) &&
  shardsOf(state, player).length > 0;

function useIllusions(ctx: Ctx, player: PlayerId, ids: string[]): void {
  const { scenario, s } = ctx;
  if (ids.length > ILLUSIONS_MAX) illegal(`Eldritch Illusions: pick up to ${ILLUSIONS_MAX} units.`);
  const units = ids.map((id) => s.units[id]);
  if (units.some((u) => !u || u.owner !== player || !maskable(scenario, u))) {
    illegal('Eldritch Illusions: pick friendly non-Monster Disciples of Tzeentch units.');
  }
  for (const u of units) mask(ctx, u!);
  if (units.length > 0) {
    note(
      ctx,
      `Eldritch Illusions: ${units.map((u) => u!.name).join(', ')} ${units.length === 1 ? 'is' : 'are'} set up in reserve masked by illusion.`,
    );
  }
}

/** The units Smoke and Mirrors can be used on as its target now. */
function smokeTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  if (
    !hasTrait(scenario, player, SMOKE_AND_MIRRORS_ID) ||
    state.phase !== 'hero' ||
    armyUsed(state, player, SMOKE_AND_MIRRORS_ID) ||
    maskedUnits(state, player).length === 0
  ) {
    return [];
  }
  const previous = turnSerial(state) - 1;
  const smoked = readState(state, player).smoked ?? [];
  return illusionCandidates(scenario, state, player).filter(
    (u) => !u.setUpThisTurn && !smoked.some((x) => x.unit === u.id && x.turn === previous),
  );
}

function smokeUnitOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit.owner, decision, 'hero')) return [];
  if (!smokeTargets(scenario, state, unit.owner).some((u) => u.id === unit.id)) return [];
  return [
    {
      t: 'ability',
      abilityId: SMOKE_AND_MIRRORS_ID,
      name: 'Smoke and Mirrors',
      kind: 'activated',
      targets: maskedUnits(state, unit.owner).map((u) => u.id),
    },
  ];
}

/** Smoke and Mirrors in the opponent's hero phase, once they have finished it. */
function smokeReactions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player) return [];
  const substitutes = maskedUnits(state, player).map((u) => u.id);
  return smokeTargets(scenario, state, player).map((u) => ({
    ability: 'pack' as const,
    abilityId: SMOKE_AND_MIRRORS_ID,
    name: 'Smoke and Mirrors',
    unit: u.id,
    cost: 0,
    targets: substitutes,
  }));
}

/** The substitute is set up first (a `place` frame); the target is masked once it is (I503). */
function useSmoke(ctx: Ctx, targetId: string, substituteId: string | undefined): void {
  const { scenario, s } = ctx;
  const target = s.units[targetId];
  const substitute = substituteId ? s.units[substituteId] : undefined;
  if (
    !target ||
    !substitute ||
    !smokeTargets(scenario, s, target.owner).some((u) => u.id === target.id) ||
    substitute.owner !== target.owner ||
    !isMasked(s, substitute)
  ) {
    illegal('Smoke and Mirrors: pick a friendly unit and a unit masked by illusion.');
  }
  markArmyUsed(s, target.owner, SMOKE_AND_MIRRORS_ID);
  stateOf(s, target.owner).smoke = { target: target.id, substitute: substitute.id };
  s.stack.push({
    t: 'place',
    unit: substitute.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: COMBAT_RANGE,
    relocate: { kind: 'maw', target: target.id, reach: SMOKE_RANGE },
  });
}

const placing = (s: GameState, unitId: string): boolean =>
  s.stack.some((f: Frame) => f.t === 'place' && f.unit === unitId);

/** Once the substitute has been set up (or not), the swap ends. */
function settleSmoke(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const st = readState(s, player);
  if (!st.smoke || placing(s, st.smoke.substitute)) return;
  const { target: targetId, substitute: substituteId } = st.smoke;
  const state = stateOf(s, player);
  delete state.smoke;
  const target = s.units[targetId]!;
  const substitute = s.units[substituteId]!;
  if (substitute.status !== 'battlefield') {
    // Not set up (no room): nothing happens, and the ability is not used.
    unmarkArmyUsed(s, player, SMOKE_AND_MIRRORS_ID);
    note(ctx, `Smoke and Mirrors: ${substitute.name} stays masked by illusion.`);
    return;
  }
  state.masked = (state.masked ?? []).filter((id) => id !== substitute.id);
  state.smoked = [
    ...(state.smoked ?? []).filter((x) => x.turn >= turnSerial(s) - 1),
    { unit: substitute.id, turn: turnSerial(s) },
  ];
  if (target.status === 'battlefield') mask(ctx, target);
  note(
    ctx,
    `Smoke and Mirrors: ${substitute.name} takes the place of ${target.name}, which is now masked by illusion.`,
  );
}

/** Eldritch Illusions: units still masked are destroyed at the end of the fifth battle round. */
function destroyMasked(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.round !== MASKED_DESTROYED_ROUND) return;
  for (const u of maskedUnits(ctx.s, player)) {
    note(
      ctx,
      `${u.name} is destroyed: it was still masked by illusion at the end of round ${MASKED_DESTROYED_ROUND}.`,
    );
    destroyUnit(ctx, u, 'Eldritch Illusions');
  }
  stateOf(ctx.s, player).masked = [];
}

// ─── The Argent Shard: Silver Simulacrum, Magical Focus, Sorcerous Duplication ──

registerAbility({
  id: SILVER_SIMULACRUM_ID,
  name: 'Silver Simulacrum',
  kind: 'activated',
  bsdata: true,
});

/**
 * Magical Focus: an effect on the Shard, owned by its army; the next Spell of a friendly Disciples
 * of Tzeentch unit this phase may be measured from the Shard (`effectSpellFocus`, I506).
 */
registerAbility({
  id: MAGICAL_FOCUS_ID,
  name: 'Magical Focus',
  kind: 'activated',
  bsdata: true,
  effectSpellFocus: (scenario, _state, caster) => isTzeentch(scenario, caster),
});

registerAbility({
  id: SORCEROUS_DUPLICATION_ID,
  name: 'Sorcerous Duplication',
  kind: 'activated',
  bsdata: true,
});

function focusOption(state: GameState, shard: UnitState, decision: Decision): UnitOption[] {
  if (!isArgentShard(shard) || !ownMain(state, shard.owner, decision, 'hero')) return [];
  if (armyUsed(state, shard.owner, MAGICAL_FOCUS_ID)) return [];
  return [
    {
      t: 'ability',
      abilityId: MAGICAL_FOCUS_ID,
      name: 'Magical Focus',
      kind: 'activated',
      targets: [],
    },
  ];
}

function useFocus(ctx: Ctx, shardId: string): void {
  const shard = ctx.s.units[shardId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (!shard || focusOption(ctx.s, shard, decision).length === 0) {
    illegal('Magical Focus cannot be used now.');
  }
  markArmyUsed(ctx.s, shard.owner, MAGICAL_FOCUS_ID);
  addEffect(ctx.s, {
    id: MAGICAL_FOCUS_ID,
    name: 'Magical Focus',
    sourceUnit: shard.id,
    targetUnit: shard.id,
    owner: shard.owner,
    expires: 'phase',
  });
  note(
    ctx,
    `Magical Focus: the next spell of a friendly Disciples of Tzeentch unit this phase may be measured from ${shard.name}.`,
  );
}

/** Sorcerous Duplication's effects `shard` can use now (in a movement phase). */
function duplicationChoices(state: GameState, shard: UnitState): string[] {
  if (
    !isArgentShard(shard) ||
    shard.status !== 'battlefield' ||
    state.phase !== 'movement' ||
    armyUsed(state, shard.owner, SORCEROUS_DUPLICATION_ID)
  ) {
    return [];
  }
  return shardsOf(state, shard.owner).length === 1 ? [DUPLICATE, RELOCATE] : [RELOCATE];
}

const DUPLICATION_LABEL: Record<string, string> = {
  [DUPLICATE]: 'Sorcerous Duplication: set up another Argent Shard',
  [RELOCATE]: 'Sorcerous Duplication: set this Argent Shard up again',
};

function duplicationOptions(state: GameState, shard: UnitState, decision: Decision): UnitOption[] {
  if (!ownMain(state, shard.owner, decision, 'movement')) return [];
  return duplicationChoices(state, shard).map((choice) => ({
    t: 'ability' as const,
    abilityId: SORCEROUS_DUPLICATION_ID,
    name: DUPLICATION_LABEL[choice]!,
    kind: 'activated' as const,
    choice,
    targets: [],
  }));
}

/** Sorcerous Duplication in the opponent's movement phase, once they have finished it. */
function duplicationReactions(state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player) return [];
  return shardsOf(state, player).flatMap((shard) =>
    duplicationChoices(state, shard).map((choice) => ({
      ability: 'pack' as const,
      abilityId: `${SORCEROUS_DUPLICATION_ID}#${choice}`,
      name: DUPLICATION_LABEL[choice]!,
      unit: shard.id,
      cost: 0,
    })),
  );
}

/** A new Argent Shard for `player`, in reserve where `from` stands, waiting to be set up. */
function newShard(ctx: Ctx, from: UnitState): UnitState {
  const st = stateOf(ctx.s, from.owner);
  const n = (st.shards ?? 1) + 1;
  st.shards = n;
  const id = `${from.owner}:shard${n}`;
  const unit: UnitState = {
    id,
    owner: from.owner,
    profileId: from.profileId,
    name: from.name,
    armyIndex: from.armyIndex,
    models: from.models.map((m) => ({ x: m.x, y: m.y, rot: m.rot, alive: true })),
    damage: 0,
    status: 'reserve',
    moved: null,
    charged: false,
    shot: false,
    fought: false,
  };
  ctx.s.units[id] = unit;
  ctx.s.unitOrder.push(id);
  return unit;
}

function useSimulacrum(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const from = shardsOf(s, player)[0];
  if (!from || !canSimulacrum(s, player)) illegal('Silver Simulacrum cannot be used now.');
  const p = s.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), SILVER_SIMULACRUM_ID];
  const shard = newShard(ctx, from);
  stateOf(s, player).shard = { unit: shard.id, ability: SILVER_SIMULACRUM_ID, created: true };
  s.stack.push({
    t: 'place',
    unit: shard.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    relocate: {
      kind: 'terrainSetUp',
      terrainGap: SIMULACRUM_TERRAIN_GAP,
      objectiveGap: SHARD_OBJECTIVE_GAP,
      ownTerritory: true,
    },
  });
}

function useDuplication(ctx: Ctx, shardId: string, choice: string | undefined): void {
  const { s } = ctx;
  const shard = s.units[shardId];
  if (!shard || !choice || !duplicationChoices(s, shard).includes(choice)) {
    illegal('Sorcerous Duplication cannot be used now.');
  }
  markArmyUsed(s, shard.owner, SORCEROUS_DUPLICATION_ID);
  const st = stateOf(s, shard.owner);
  if (choice === DUPLICATE) {
    const copy = newShard(ctx, shard);
    st.shard = { unit: copy.id, ability: SORCEROUS_DUPLICATION_ID, created: true };
    s.stack.push({
      t: 'place',
      unit: copy.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: DUPLICATION_ENEMY_GAP,
      relocate: {
        kind: 'terrainSetUp',
        target: shard.id,
        reach: DUPLICATION_RANGE,
        terrainGap: DUPLICATION_TERRAIN_GAP,
        objectiveGap: SHARD_OBJECTIVE_GAP,
      },
    });
    return;
  }
  const m = shard.models[0]!;
  st.shard = {
    unit: shard.id,
    ability: SORCEROUS_DUPLICATION_ID,
    created: false,
    at: { x: m.x, y: m.y },
  };
  s.stack.push({
    t: 'place',
    unit: shard.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: DUPLICATION_ENEMY_GAP,
    relocate: {
      kind: 'terrainSetUp',
      terrainGap: DUPLICATION_TERRAIN_GAP,
      objectiveGap: SHARD_OBJECTIVE_GAP,
    },
  });
}

/** Once a Shard's set-up is over: a new Shard left in reserve is taken away again (I505). */
function settleShard(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const pending = readState(s, player).shard;
  if (!pending || placing(s, pending.unit)) return;
  delete stateOf(s, player).shard;
  const unit = s.units[pending.unit]!;
  const name =
    pending.ability === SILVER_SIMULACRUM_ID ? 'Silver Simulacrum' : 'Sorcerous Duplication';
  if (pending.created) {
    if (unit.status === 'battlefield') {
      note(ctx, `${name}: another Argent Shard is set up.`);
      return;
    }
    // Not set up (no room): the new Shard never came, and the ability is not used.
    s.units = Object.fromEntries(Object.entries(s.units).filter(([id]) => id !== unit.id));
    s.unitOrder = s.unitOrder.filter((id) => id !== unit.id);
    if (pending.ability === SILVER_SIMULACRUM_ID) {
      const p = s.players[player];
      p.usedOncePerBattle = (p.usedOncePerBattle ?? []).filter((u) => u !== SILVER_SIMULACRUM_ID);
    } else unmarkArmyUsed(s, player, SORCEROUS_DUPLICATION_ID);
    note(ctx, `${name}: no Argent Shard is set up.`);
    return;
  }
  const m = unit.models[0]!;
  if (pending.at && m.x === pending.at.x && m.y === pending.at.y) {
    // Left where it stood: the ability is not used.
    unmarkArmyUsed(s, player, SORCEROUS_DUPLICATION_ID);
    return;
  }
  note(ctx, `${name}: ${unit.name} is set up again.`);
}

// ─── DT5: battle formations ───────────────────────────────────────────────────────

export const COMETH_THE_HOUR_ID = 'c578-9f94-a67e-9f69';
export const INEVITABLE_ENDING_ID = '5d4e-46d1-468b-9a7e';
export const TWIST_OF_FATE_ID = '58c0-e1ca-5ae-5ff6';
export const HIDEOUS_UNPREDICTABILITY_ID = '51d9-272f-f541-22d1';
export const SILVER_SUMMONER_ID = '7ba6-cf74-8a9-c34d';
export const GRAND_ILLUSIONIST_ID = 'fe09-e45f-e8b6-2693';
export const DEVOLVING_AURA_ID = 'e626-a0db-fca3-d781';
export const TOME_OF_SCORCHED_INSIGHT_ID = '5211-25a8-b5cb-0952';
export const SEARING_EYE_ID = 'a146-fd5d-729e-2453';
export const FIVE_VERSES_ID = 'd49c-367f-ade1-d9b9';
export const KAIRIC_TOME_ID = 'db0a-160b-6531-3502';
export const FATE_SLICER_ID = '8dea-5426-44ad-d9ab';
export const CLOAKED_IN_WYRDFLAME_ID = 'e686-c59b-db73-2b36';
export const DEFIANT_SUPREMACY_ID = '21ee-d30b-7e0c-6852';
export const DESTINED_CONQUEST_ID = '02cf-b254-4f31-d244';
export const ARCANE_SACRIFICE_ID = '62d7-0f55-833e-52ad';

/** Cometh the Hour: "a charge roll of 9+". */
export const COMETH_ROLL = 9;
/** Twist of Fate: "On a 4+, gain 1 fate point". */
export const TWIST_ROLL = 4;
/** Hideous Unpredictability: "wholly within 6\" of a battlefield edge". */
export const HIDEOUS_EDGE = 6;
/** Hideous Unpredictability and Silver Summoner: "more than 9\" from all enemy units". */
export const SET_UP_ENEMY_GAP = 9;
/** Silver Summoner: "wholly within 12\" of a friendly Argent Shard". */
export const SUMMONER_RANGE = 12;
/** Devolving Aura: "within 12\"", "On a 3+", "a maximum control score of 1". */
export const DEVOLVING_RANGE = 12;
export const DEVOLVING_ROLL = 3;
/** Tome of Scorched Insight: "a value of 12". */
export const SCORCHED_VALUE = 12;
/** The Searing Eye: "wholly within 12\"". */
export const SEARING_RANGE = 12;
/** The Five Verses of Volarian: "a Move characteristic of 14\"". */
export const VOLARIAN_MOVE = 14;
/** Kairic Tome: "wholly within 6\"". */
export const KAIRIC_RANGE = 6;
/** Vision of Destined Conquest: "For each 3+". */
export const CONQUEST_ROLL = 3;
/** Vision of Arcane Sacrifice: "within 6\"", "an unmodified casting roll of 4 or less". */
export const SACRIFICE_RANGE = 6;
export const SACRIFICE_MISCAST = 4;

const ENDING_KEY = 'inevitable-ending';
const HIDEOUS_KEY = 'hideous-unpredictability';

const hasFormation = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].formation?.abilities.some((a) => a.id === id) ?? false;

/** Whether `unit` has the ability `id` (its warscroll's or an enhancement it carries). */
const carries = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

/** Whether a unit of `player`'s army list carries the enhancement `id` (a cheap first check). */
const armyCarries = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].units.some((u) => u.enhancements.some((e) => e.ability.id === id));

/** The units of `player` on the battlefield that carry the enhancement `id`. */
function carriersOf(scenario: Scenario, state: GameState, player: PlayerId, id: string) {
  if (!armyCarries(scenario, player, id)) return [];
  return unitsOf(state, player).filter((u) => carries(scenario, u, id));
}

/** A unit of an army: not faction terrain and not a manifestation. */
const isArmyUnit = (scenario: Scenario, unit: UnitState): boolean =>
  !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

const isCompanion = (weapon: Weapon): boolean => weapon.abilities.some((a) => a.t === 'companion');

/** `id` used by `unit` in the current phase (an ability used once per phase by each unit). */
const phaseKey = (state: GameState, id: string): string => `${id}:${state.phase}`;
const usedThisPhase = (state: GameState, unit: UnitState, id: string): boolean =>
  (unit.abilitiesUsed ?? []).includes(phaseKey(state, id));
function markPhaseUsed(state: GameState, unit: UnitState, id: string): void {
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), phaseKey(state, id)];
}

const battleKey = (unit: UnitState, id: string): string => `${unit.id}:${id}`;
const usedThisBattle = (state: GameState, unit: UnitState, id: string): boolean =>
  (state.players[unit.owner].usedOncePerBattle ?? []).includes(battleKey(unit, id));
function markBattleUsed(state: GameState, unit: UnitState, id: string): void {
  const p = state.players[unit.owner];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), battleKey(unit, id)];
}

/** The index of the first event of the current turn in `ctx.events` (0 if it began earlier). */
function turnEventsFrom(ctx: Ctx): number {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    if (ctx.events[i]!.t === 'turnStart') return i + 1;
  }
  return 0;
}

// Cometh the Hour (Fated Blades), Passive: a charge roll of 9+ for a friendly Disciples of
// Tzeentch unit gives its melee weapons +1 Attacks for the rest of the turn (I507).

registerAbility({
  id: COMETH_THE_HOUR_ID,
  name: 'Cometh the Hour',
  kind: 'passive',
  bsdata: true,
  // +1 Attacks to the melee weapons, not Companion weapons (I9).
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee' && !isCompanion(weapon)
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

/**
 * The charge roll of a `chargeRoll` event: the charge move's allowance when the roll succeeded,
 * else the dice and the unit's charge roll modifier.
 */
function chargeRollOf(ctx: Ctx, ev: Extract<GameEvent, { t: 'chargeRoll' }>): number {
  const frame = ctx.s.stack.find(
    (f): f is Extract<Frame, { t: 'place' }> =>
      f.t === 'place' && f.reason === 'charge' && f.unit === ev.unit,
  );
  if (frame) return frame.allowance;
  const unit = ctx.s.units[ev.unit]!;
  const dice = ev.oneDie ? ev.dice[0] : ev.dice[0] + ev.dice[1];
  return dice + unitGrants(ctx.scenario, ctx.s, unit).chargeRollModifier;
}

function comethTheHour(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!hasFormation(scenario, player, COMETH_THE_HOUR_ID)) return;
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t !== 'chargeRoll') continue;
    const unit = s.units[ev.unit];
    if (!unit || unit.owner !== player || !isTzeentch(scenario, unit)) continue;
    if (effectsOnUnit(s, unit.id).some((e) => e.id === COMETH_THE_HOUR_ID)) continue;
    const roll = chargeRollOf(ctx, ev);
    if (roll < COMETH_ROLL) continue;
    addEffect(s, {
      id: COMETH_THE_HOUR_ID,
      name: 'Cometh the Hour',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: player,
      expires: 'turn',
    });
    note(
      ctx,
      `Cometh the Hour: a charge roll of ${roll}; ${unit.name}'s melee weapons have +1 Attacks this turn.`,
    );
  }
}

// Inevitable Ending (Malevolent Schemers), Once Per Turn (Army), Start of Any Turn: pick a unit;
// if it is destroyed this turn, gain 1 fate point (I508).

registerAbility({
  id: INEVITABLE_ENDING_ID,
  name: 'Inevitable Ending',
  kind: 'activated',
  bsdata: true,
});

/** The units Inevitable Ending can pick: any unit on the battlefield but faction terrain. */
export const endingTargets = (scenario: Scenario, state: GameState): UnitState[] =>
  state.unitOrder
    .map((id) => state.units[id]!)
    .filter((u) => u.status === 'battlefield' && !isFactionTerrainUnit(scenario, u));

/** The health a unit has left: its models' Health less the damage points allocated. */
function healthLeft(scenario: Scenario, unit: UnitState): number {
  return aliveCount(unit) * profileOf(scenario, unit).health - unit.damage;
}

/** The default pick: the enemy army unit with the least health left (I508). */
export function endingDefault(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  return endingTargets(scenario, state)
    .filter((u) => u.owner !== player && isArmyUnit(scenario, u))
    .sort((a, b) => healthLeft(scenario, a) - healthLeft(scenario, b))[0];
}

/**
 * A point once the pick's target is destroyed in its turn. At the start of the next turn
 * (`lapse`), the pick of the turn that ended is settled and then lapses.
 */
function settleEnding(ctx: Ctx, player: PlayerId, lapse: boolean): void {
  const pick = readState(ctx.s, player).ending;
  if (!pick) return;
  const turn = turnSerial(ctx.s) - (lapse ? 1 : 0);
  const target = ctx.s.units[pick.unit];
  if (pick.turn === turn && target?.status === 'destroyed') {
    delete stateOf(ctx.s, player).ending;
    gainFate(ctx, player, 1, `Inevitable Ending: ${target.name} was destroyed`);
    return;
  }
  if (lapse) delete stateOf(ctx.s, player).ending;
}

function askEnding(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  settleEnding(ctx, player, true);
  if (!hasFormation(scenario, player, INEVITABLE_ENDING_ID)) return;
  if (armyUsed(s, player, INEVITABLE_ENDING_ID)) return;
  const targets = endingTargets(scenario, s);
  if (targets.length === 0) return;
  const pick = endingDefault(scenario, s, player);
  const before = s.stack.length;
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player,
    key: ENDING_KEY,
    title: 'Inevitable Ending',
    prompt: `Pick a unit (friendly or enemy): if it is destroyed this turn, you gain 1 fate point. You have ${plural(fatePoints(s, player), 'fate point')}.`,
    options: targets.map((u) => ({
      id: u.id,
      label: `${u.name}${u.owner === player ? ' (friendly)' : ''}`,
    })),
    min: 0,
    max: 1,
    units: true,
    defaults: pick ? [pick.id] : [],
  });
  // Asked after Eldritch Illusions and Silver Simulacrum (the deployment phase comes first).
  const deploy = s.stack.findIndex(
    (f) =>
      f.t === 'packChoice' &&
      f.packId === TZEENTCH_PACK_ID &&
      (f.key === ILLUSIONS_KEY || f.key === SIMULACRUM_KEY),
  );
  if (deploy >= 0 && deploy < before) {
    const [frame] = s.stack.splice(s.stack.length - 1, 1);
    s.stack.splice(deploy, 0, frame!);
  }
}

function useEnding(ctx: Ctx, player: PlayerId, unitId: string | undefined): void {
  const { scenario, s } = ctx;
  if (!unitId) return;
  const target = endingTargets(scenario, s).find((u) => u.id === unitId);
  if (!target) illegal('Inevitable Ending: pick a unit on the battlefield.');
  markArmyUsed(s, player, INEVITABLE_ENDING_ID);
  stateOf(s, player).ending = { turn: turnSerial(s), unit: target.id };
  note(ctx, `Inevitable Ending: if ${target.name} is destroyed this turn, you gain 1 fate point.`);
}

// Twist of Fate (Denizens of the Silver Tower), Passive: after an ability that spends fate points,
// or once Destined to Serve has removed damage points, a dice; on a 4+, 1 fate point (I509).

registerAbility({ id: TWIST_OF_FATE_ID, name: 'Twist of Fate', kind: 'passive', bsdata: true });

/** Notes a Twist of Fate roll owed once the ability (or damage sequence) has been resolved. */
function owe(ctx: Ctx, player: PlayerId, why: string): void {
  if (!hasFormation(ctx.scenario, player, TWIST_OF_FATE_ID)) return;
  const st = stateOf(ctx.s, player);
  st.twist = [...(st.twist ?? []), why];
}

function twistOfFate(ctx: Ctx, player: PlayerId): void {
  const pending = readState(ctx.s, player).twist ?? [];
  if (pending.length === 0) return;
  delete stateOf(ctx.s, player).twist;
  for (const why of pending) {
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: `Twist of Fate (${why})`, dice: [roll] });
    if (roll >= TWIST_ROLL) gainFate(ctx, player, 1, `Twist of Fate after ${why}`);
  }
}

// Hideous Unpredictability (Mutants and Mad Things), Once Per Turn (Army), Your Movement Phase: a
// unit masked by illusion is set up wholly within 6" of a battlefield edge and more than 9" from
// all enemy units. Asked at the start of your movement phase (I510).

registerAbility({
  id: HIDEOUS_UNPREDICTABILITY_ID,
  name: 'Hideous Unpredictability',
  kind: 'activated',
  bsdata: true,
});

function askHideous(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'movement' || s.active !== player) return;
  if (!hasFormation(scenario, player, HIDEOUS_UNPREDICTABILITY_ID)) return;
  if (armyUsed(s, player, HIDEOUS_UNPREDICTABILITY_ID)) return;
  const masked = maskedUnits(s, player);
  if (masked.length === 0) return;
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player,
    key: HIDEOUS_KEY,
    title: 'Hideous Unpredictability',
    prompt:
      'Pick a unit masked by illusion to set up wholly within 6" of a battlefield edge and more than 9" from all enemy units, or none.',
    options: masked.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    defaults: [],
  });
}

function useHideous(ctx: Ctx, player: PlayerId, unitId: string | undefined): void {
  const { s } = ctx;
  if (!unitId) return;
  const unit = maskedUnits(s, player).find((u) => u.id === unitId);
  if (!unit) illegal('Hideous Unpredictability: pick a unit masked by illusion.');
  markArmyUsed(s, player, HIDEOUS_UNPREDICTABILITY_ID);
  stateOf(s, player).hideous = unit.id;
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_ENEMY_GAP,
    relocate: { kind: 'edge', reach: HIDEOUS_EDGE },
  });
}

/** Once the unit has been set up (or not): no longer masked, or the ability is not used. */
function settleHideous(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const id = readState(s, player).hideous;
  if (!id || placing(s, id)) return;
  const st = stateOf(s, player);
  delete st.hideous;
  const unit = s.units[id]!;
  if (unit.status !== 'battlefield') {
    unmarkArmyUsed(s, player, HIDEOUS_UNPREDICTABILITY_ID);
    note(ctx, `Hideous Unpredictability: ${unit.name} stays masked by illusion.`);
    return;
  }
  st.masked = (st.masked ?? []).filter((u) => u !== id);
  note(ctx, `Hideous Unpredictability: ${unit.name} is set up near a battlefield edge.`);
}

// ─── DT5: heroic traits ───────────────────────────────────────────────────────────

// Silver Summoner, a command (1 CP), Your Movement Phase: a destroyed friendly Arcanite unit that
// is not Warflock comes back with half its models, more than 9" from all enemy units and wholly
// within 12" of a friendly Argent Shard visible to the bearer (I511).

registerAbility({
  id: SILVER_SUMMONER_ID,
  name: 'Silver Summoner',
  kind: 'command',
  bsdata: true,
});

/** Silver Summoner's targets: destroyed friendly Arcanite units that are not Warflock (I511). */
export function summonerTargets(scenario: Scenario, state: GameState, player: PlayerId) {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        u.status === 'destroyed' &&
        !u.replaced &&
        isArmyUnit(scenario, u) &&
        hasKeyword(scenario, u, 'ARCANITE') &&
        !hasKeyword(scenario, u, 'WARFLOCK'),
    );
}

/** The friendly Argent Shards visible to `bearer`. */
export const visibleShards = (scenario: Scenario, state: GameState, bearer: UnitState) =>
  shardsOf(state, bearer.owner).filter((sh) => isUnitVisible(scenario, state, bearer, sh));

function summonerOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit.owner, decision, 'movement')) return [];
  if (!carries(scenario, unit, SILVER_SUMMONER_ID)) return [];
  if (commandBlocker(scenario, state, unit.owner, 'silverSummoner', unit)) return [];
  const targets = summonerTargets(scenario, state, unit.owner);
  if (targets.length === 0 || visibleShards(scenario, state, unit).length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: SILVER_SUMMONER_ID,
      name: 'Silver Summoner (1 CP)',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useSilverSummoner(ctx: Ctx, bearerId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const bearer = s.units[bearerId];
  const decision: Decision = { kind: 'main', player: s.active, phase: s.phase };
  const option = bearer ? summonerOption(scenario, s, bearer, decision)[0] : undefined;
  if (!bearer || option?.t !== 'ability' || !targetId || !option.targets.includes(targetId)) {
    illegal('Silver Summoner: pick a destroyed friendly non-Warflock Arcanite unit.');
  }
  const target = s.units[targetId]!;
  const shards = visibleShards(scenario, s, bearer);
  // Recorded before the snapshot, so that a set-up passed (and undone) still finds it.
  stateOf(s, bearer.owner).summoned = { unit: target.id, bearer: bearer.id };
  const undo = {
    unit: JSON.parse(JSON.stringify(target)) as UnitState,
    player: JSON.parse(JSON.stringify(s.players[bearer.owner])) as PlayerState,
  };
  if (!useCommandOn(ctx, 'silverSummoner', bearer)) {
    delete stateOf(s, bearer.owner).summoned;
    return;
  }
  const keep = Math.ceil(target.models.length / 2);
  target.models.forEach((m, i) => {
    m.alive = i < keep;
  });
  target.damage = 0;
  target.maxModels = keep;
  // Core 24.2: a replacement unit cannot be replaced again.
  target.replaced = true;
  // Start the set-up beside the first Shard.
  const at = shards[0]!.models[0]!;
  target.models.forEach((m) => Object.assign(m, { x: at.x, y: at.y }));
  note(
    ctx,
    `Silver Summoner: ${target.name} returns with ${plural(keep, 'model')} wholly within ${SUMMONER_RANGE}" of an Argent Shard.`,
  );
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_ENEMY_GAP,
    replacement: {
      undo,
      near: { units: shards.map((u) => u.id), range: SUMMONER_RANGE, wholly: true },
    },
  });
}

/** A replacement that was passed is undone with its cost: the bearer may command again. */
function settleSummoner(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const pending = readState(s, player).summoned;
  if (!pending || placing(s, pending.unit)) return;
  delete stateOf(s, player).summoned;
  if (s.units[pending.unit]?.status === 'battlefield') return;
  const bearer = s.units[pending.bearer];
  if (bearer) bearer.commandUsed = null;
}

// Grand Illusionist, Any Hero Phase: a unit set up this turn can move D3", not through or into the
// combat range of an enemy unit (I512).

registerAbility({
  id: GRAND_ILLUSIONIST_ID,
  name: 'Grand Illusionist',
  kind: 'activated',
  bsdata: true,
});

const canIllusionist = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  state.phase === 'hero' &&
  unit.status === 'battlefield' &&
  unit.setUpThisTurn === true &&
  carries(scenario, unit, GRAND_ILLUSIONIST_ID) &&
  !usedThisPhase(state, unit, GRAND_ILLUSIONIST_ID) &&
  !inCombat(scenario, state, unit);

function useIllusionist(ctx: Ctx, unitId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canIllusionist(scenario, s, unit)) illegal('Grand Illusionist cannot be used now.');
  markPhaseUsed(s, unit, GRAND_ILLUSIONIST_ID);
  const roll = rollD3(ctx, unit.owner, 'Grand Illusionist');
  note(ctx, `Grand Illusionist: ${unit.name} can move up to ${roll}".`);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: roll,
    dice: [roll],
    extraMove: true,
    neverInCombat: true,
  });
}

// Devolving Aura, Any Hero Phase: a visible enemy unit within 12"; a dice (+1 if damage points
// were allocated to it this phase), on a 3+ its control score is at most 1 until the start of
// your next turn (I513).

registerAbility({
  id: DEVOLVING_AURA_ID,
  name: 'Devolving Aura',
  kind: 'activated',
  bsdata: true,
  effectMaxControlScore: (eff, unit) => (unit.id === eff.targetUnit ? 1 : undefined),
});

export function devolvingTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (state.phase !== 'hero' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, DEVOLVING_AURA_ID) || usedThisPhase(state, unit, DEVOLVING_AURA_ID))
    return [];
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      isArmyUnit(scenario, e) &&
      unitsWithin(scenario, unit, e, DEVOLVING_RANGE) &&
      isUnitVisible(scenario, state, unit, e),
  );
}

function useDevolving(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target = unit
    ? devolvingTargets(scenario, s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target) illegal('Devolving Aura: pick a visible enemy unit within 12".');
  markPhaseUsed(s, unit, DEVOLVING_AURA_ID);
  const roll = rollD6(ctx);
  const damaged = (s.damagedInPhases?.[target.id] ?? []).includes(s.phase);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Devolving Aura', dice: [roll] });
  const total = roll + (damaged ? 1 : 0);
  if (total < DEVOLVING_ROLL) {
    note(ctx, `Devolving Aura: ${total}, no effect on ${target.name}.`);
    return;
  }
  addEffect(s, {
    id: DEVOLVING_AURA_ID,
    name: 'Devolving Aura',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  note(
    ctx,
    `Devolving Aura: ${target.name} has a maximum control score of 1 until the start of your next turn.`,
  );
}

// ─── DT5: artefacts of power ──────────────────────────────────────────────────────

/**
 * Tome of Scorched Insight, Reaction: you declared a non-Summon Spell for the bearer. Its casting
 * roll is 12, not modified, it cannot be unbound, and the bearer cannot use it again (I514).
 */
registerAbility({
  id: TOME_OF_SCORCHED_INSIGHT_ID,
  name: 'Tome of Scorched Insight',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (_scenario, state, holder, actor, abilityId) =>
      holder.id === actor.id &&
      !!abilityId &&
      getAbility(abilityId)?.kind === 'spell' &&
      !usedThisPhase(state, holder, TOME_OF_SCORCHED_INSIGHT_ID),
    fixedRoll: SCORCHED_VALUE,
    cannotBeUnbound: true,
    use: (ctx, holder, _actor, _amount, abilityId) => {
      markPhaseUsed(ctx.s, holder, TOME_OF_SCORCHED_INSIGHT_ID);
      // Barred once the spell has been cast (it is being declared now).
      if (abilityId) {
        const st = stateOf(ctx.s, holder.owner);
        st.scorched = [...(st.scorched ?? []), { unit: holder.id, spell: abilityId }];
      }
      note(
        ctx,
        `Tome of Scorched Insight: ${holder.name}'s casting roll is ${SCORCHED_VALUE}, the spell cannot be unbound, and ${holder.name} cannot cast it again this battle.`,
      );
      return 0;
    },
  },
});

/** Tome of Scorched Insight: the spell is barred once its declaration is over. */
function settleScorched(ctx: Ctx, player: PlayerId): void {
  const pending = readState(ctx.s, player).scorched;
  if (!pending?.length || ctx.s.stack.some((f) => f.t === 'castReact')) return;
  delete stateOf(ctx.s, player).scorched;
  for (const { unit, spell } of pending) {
    const u = ctx.s.units[unit];
    if (u && !(u.barredSpells ?? []).includes(spell))
      u.barredSpells = [...(u.barredSpells ?? []), spell];
  }
}

/**
 * The Searing Eye, Reaction: you declared a Spell for a Disciples of Tzeentch unit wholly within
 * 12" of the bearer. 1 rage dice; then a dice: the same as a casting dice, a miscast; otherwise
 * it is added to the casting roll (I515).
 */
registerAbility({
  id: SEARING_EYE_ID,
  name: 'The Searing Eye',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, state, holder, actor) =>
      (state.players[holder.owner].rageDice ?? 0) > 0 &&
      isTzeentch(scenario, actor) &&
      !usedThisPhase(state, holder, SEARING_EYE_ID) &&
      (holder.id === actor.id || unitWhollyWithin(scenario, holder, actor, SEARING_RANGE)),
    use: (ctx, holder, actor) => {
      markPhaseUsed(ctx.s, holder, SEARING_EYE_ID);
      const me = ctx.s.players[holder.owner];
      me.rageDice = Math.max(0, (me.rageDice ?? 0) - 1);
      const them = ctx.s.players[opponent(holder.owner)];
      const raised = (them.furyLevel ?? 0) < (me.furyLevel ?? 0);
      if (raised) them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
      note(
        ctx,
        `The Searing Eye (${holder.name}): 1 rage dice spent for ${actor.name}'s spell` +
          (raised ? `; the opponent's fury level rises to ${them.furyLevel}.` : '.'),
      );
      return 0;
    },
    afterCastDice: (ctx, holder, _actor, dice) => {
      const roll = rollD6(ctx);
      ctx.events.push({ t: 'roll', player: holder.owner, label: 'The Searing Eye', dice: [roll] });
      if (roll === dice[0] || roll === dice[1]) {
        note(ctx, `The Searing Eye: ${roll} matches a casting dice; the spell is miscast.`);
        return { bonus: 0, miscast: true };
      }
      note(ctx, `The Searing Eye: +${roll} to the casting roll.`);
      return { bonus: roll, miscast: false };
    },
  },
});

registerAbility({
  id: FIVE_VERSES_ID,
  name: 'The Five Verses of Volarian',
  kind: 'passive',
  bsdata: true,
  // A Move characteristic of 14" (other modifiers still apply) and FLY.
  passiveGrants: (unit, scenario) => {
    const move = profileOf(scenario, unit).move;
    return { keywords: ['FLY'], ...(move > 0 ? { moveBonus: VOLARIAN_MOVE - move } : {}) };
  },
});

/**
 * Kairic Tome, Reaction: you declared a Spell for a Disciples of Tzeentch unit wholly within 6" of
 * the bearer. +1 or -1 to its casting roll; any number of times a phase, once per Spell (I516).
 */
registerAbility({
  id: KAIRIC_TOME_ID,
  name: 'Kairic Tome',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, _state, holder, actor) =>
      isTzeentch(scenario, actor) &&
      (holder.id === actor.id || unitWhollyWithin(scenario, holder, actor, KAIRIC_RANGE)),
    amounts: () => [1, -1],
    amountLabel: (n) => `Kairic Tome: ${n > 0 ? '+1 to' : '-1 from'} the casting roll`,
    use: (ctx, holder, actor, amount) => {
      const n = amount ?? 0;
      note(
        ctx,
        `Kairic Tome (${holder.name}): ${n > 0 ? '+1 to' : '-1 from'} ${actor.name}'s casting roll.`,
      );
      return n;
    },
  },
});

// Fate Slicer, End of Any Turn: 1 fate point if any models were slain by the bearer this turn.
// Used for you (I517).

registerAbility({ id: FATE_SLICER_ID, name: 'Fate Slicer', kind: 'activated', bsdata: true });

/**
 * Records which Fate Slicer bearers slew models this turn: damage from their attacks (the damage
 * source names the attacker, and its attacks this turn name the target) or from their spells.
 */
function recordSlain(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!armyCarries(scenario, player, FATE_SLICER_ID)) return;
  const bearers = s.unitOrder
    .map((id) => s.units[id]!)
    .filter((u) => u.owner === player && carries(scenario, u, FATE_SLICER_ID));
  if (bearers.length === 0) return;
  const turn = turnSerial(s);
  let st = readState(s, player).slicer;
  if (st?.turn !== turn) st = { turn, hits: [], spells: [], slew: [] };
  const fresh = { ...st, hits: [...st.hits], spells: [...st.spells], slew: [...st.slew] };
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    for (const b of bearers) {
      if (ev.t === 'attacks' && ev.attacker === b.id) {
        const key = `${b.id}>${ev.target}`;
        if (!fresh.hits.includes(key)) fresh.hits.push(key);
      } else if (ev.t === 'cast' && ev.unit === b.id && ev.success) {
        const key = `${b.id}~${ev.ability}`;
        if (!fresh.spells.includes(key)) fresh.spells.push(key);
      } else if (ev.t === 'damage' && ev.slain > 0 && !fresh.slew.includes(b.id)) {
        const byAttack =
          (ev.source === `${b.name} (fight)` || ev.source === `${b.name} (shoot)`) &&
          fresh.hits.includes(`${b.id}>${ev.unit}`);
        const bySpell = fresh.spells.includes(`${b.id}~${ev.source}`);
        if (byAttack || bySpell) fresh.slew.push(b.id);
      }
    }
  }
  stateOf(s, player).slicer = fresh;
}

/** Fate Slicer: each bearer on the battlefield that slew models this turn gains 1 fate point. */
function useFateSlicer(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  recordSlain(ctx, player);
  const st = readState(s, player).slicer;
  if (!st || st.turn !== turnSerial(s)) return;
  for (const u of carriersOf(scenario, s, player, FATE_SLICER_ID)) {
    if (st.slew.includes(u.id))
      gainFate(ctx, player, 1, `Fate Slicer: ${u.name} slew models this turn`);
  }
}

registerAbility({
  id: CLOAKED_IN_WYRDFLAME_ID,
  name: 'Cloaked in Wyrdflame',
  kind: 'passive',
  bsdata: true,
  defenceModifiers: (self, sit) =>
    sit.target.id === self.id ? [{ stat: 'wound', value: -1, source: 'Cloaked in Wyrdflame' }] : [],
});

// ─── DT5: Visions of Fate ─────────────────────────────────────────────────────────

// Vision of Defiant Supremacy, Once Per Battle, Any Hero Phase: Strike-first for the rest of the
// turn, if you won the priority roll this round and gave your opponent the first turn, or your
// opponent seized the initiative this round (I518).

registerAbility({
  id: DEFIANT_SUPREMACY_ID,
  name: 'Vision of Defiant Supremacy',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-FIRST'] } : {}),
});

/** Whether `player` let the opponent go first this round, or the opponent seized the initiative. */
export function defiantRound(state: GameState, player: PlayerId): boolean {
  const enemy = opponent(player);
  if (state.seizedThisRound === enemy) return true;
  const prio = readState(state, player).priority;
  return prio?.round === state.round && prio.winner === player && state.firstPlayer === enemy;
}

const canDefiant = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  state.phase === 'hero' &&
  unit.status === 'battlefield' &&
  carries(scenario, unit, DEFIANT_SUPREMACY_ID) &&
  !usedThisBattle(state, unit, DEFIANT_SUPREMACY_ID) &&
  defiantRound(state, unit.owner);

function useDefiant(ctx: Ctx, unitId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canDefiant(scenario, s, unit)) {
    illegal('Vision of Defiant Supremacy cannot be used now.');
  }
  markBattleUsed(s, unit, DEFIANT_SUPREMACY_ID);
  addEffect(s, {
    id: DEFIANT_SUPREMACY_ID,
    name: 'Vision of Defiant Supremacy',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Vision of Defiant Supremacy: ${unit.name} has Strike-first for the rest of the turn.`);
}

/** The priority roll's winner of this round, for Vision of Defiant Supremacy. */
function notePriority(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t === 'priority')
      stateOf(ctx.s, player).priority = { round: ctx.s.round, winner: e.winner };
  }
}

// Vision of Destined Conquest, Once Per Battle, Start of Your Turn: while the bearer contests an
// objective you control wholly outside friendly territory, fate points for your command points.
// Used for you when it applies (I519).

registerAbility({
  id: DESTINED_CONQUEST_ID,
  name: 'Vision of Destined Conquest',
  kind: 'activated',
  bsdata: true,
});

/** Whether `unit` contests an objective `player` controls that is wholly outside friendly territory. */
export function conquestHolds(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  return unit.models.some((m, i) => {
    if (!m.alive) return false;
    const o = contestedObjective(scenario, unit, i, state);
    return (
      !!o &&
      state.objectives.find((x) => x.id === o.id)?.controller === unit.owner &&
      objectiveWhollyOutsideFriendlyTerritory(scenario, unit.owner, o)
    );
  });
}

function useConquest(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.active !== player) return;
  const cp = s.players[player].cp;
  if (cp <= 0 || fatePoints(s, player) >= MAX_FATE) return;
  for (const u of carriersOf(scenario, s, player, DESTINED_CONQUEST_ID)) {
    if (usedThisBattle(s, u, DESTINED_CONQUEST_ID) || !conquestHolds(scenario, s, u)) continue;
    markBattleUsed(s, u, DESTINED_CONQUEST_ID);
    if (underdog(s) === player) {
      gainFate(
        ctx,
        player,
        cp,
        `Vision of Destined Conquest: the underdog's ${plural(cp, 'command point')}`,
      );
      return;
    }
    const dice = d6s(ctx, cp);
    ctx.events.push({ t: 'roll', player, label: 'Vision of Destined Conquest', dice });
    const n = dice.filter((d) => d >= CONQUEST_ROLL).length;
    if (n > 0) gainFate(ctx, player, n, `Vision of Destined Conquest: ${n} of ${cp} dice`);
    else note(ctx, 'Vision of Destined Conquest: no fate points.');
    return;
  }
}

// Vision of Arcane Sacrifice, Passive: units within 6" of the bearer (both armies) have +1 to
// unbinding rolls and miscast on an unmodified casting roll of 4 or less; the first time the
// bearer is destroyed, D6 fate points (I520).

registerAbility({
  id: ARCANE_SACRIFICE_ID,
  name: 'Vision of Arcane Sacrifice',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    source.status === 'battlefield' &&
    unit.status === 'battlefield' &&
    unitsWithin(scenario, source, unit, SACRIFICE_RANGE)
      ? { unbindBonus: 1, miscastUpTo: SACRIFICE_MISCAST }
      : {},
});

function arcaneSacrifice(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!armyCarries(scenario, player, ARCANE_SACRIFICE_ID)) return;
  for (const e of [...ctx.events]) {
    if (e.t !== 'damage' || !e.destroyed) continue;
    const u = s.units[e.unit];
    if (!u || u.owner !== player || !carries(scenario, u, ARCANE_SACRIFICE_ID)) continue;
    const st = stateOf(s, player);
    if ((st.sacrificed ?? []).includes(u.id)) continue;
    st.sacrificed = [...(st.sacrificed ?? []), u.id];
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: 'Vision of Arcane Sacrifice', dice: [roll] });
    gainFate(ctx, player, roll, `Vision of Arcane Sacrifice: ${u.name} was destroyed`);
  }
}

// ─── DT5: hero-phase options ──────────────────────────────────────────────────────

function heroOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit.owner, decision, 'hero')) return [];
  const out: UnitOption[] = [];
  if (canIllusionist(scenario, state, unit)) {
    out.push({
      t: 'ability',
      abilityId: GRAND_ILLUSIONIST_ID,
      name: 'Grand Illusionist',
      kind: 'activated',
      targets: [],
    });
  }
  const devolving = devolvingTargets(scenario, state, unit);
  if (devolving.length > 0) {
    out.push({
      t: 'ability',
      abilityId: DEVOLVING_AURA_ID,
      name: 'Devolving Aura',
      kind: 'activated',
      targets: devolving.map((u) => u.id),
    });
  }
  if (canDefiant(scenario, state, unit)) {
    out.push({
      t: 'ability',
      abilityId: DEFIANT_SUPREMACY_ID,
      name: 'Vision of Defiant Supremacy',
      kind: 'activated',
      targets: [],
    });
  }
  return out;
}

/** The DT5 "Any Hero Phase" abilities in the opponent's hero phase, once they have finished it. */
function heroReactions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player || state.phase !== 'hero') return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    if (canIllusionist(scenario, state, u)) {
      out.push({
        ability: 'pack',
        abilityId: GRAND_ILLUSIONIST_ID,
        name: 'Grand Illusionist',
        unit: u.id,
        cost: 0,
      });
    }
    const devolving = devolvingTargets(scenario, state, u);
    if (devolving.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: DEVOLVING_AURA_ID,
        name: 'Devolving Aura',
        unit: u.id,
        cost: 0,
        targets: devolving.map((t) => t.id),
      });
    }
    if (canDefiant(scenario, state, u)) {
      out.push({
        ability: 'pack',
        abilityId: DEFIANT_SUPREMACY_ID,
        name: 'Vision of Defiant Supremacy',
        unit: u.id,
        cost: 0,
      });
    }
  }
  return out;
}

// ─── The extension ────────────────────────────────────────────────────────────────

/** `abilityId#suffix` (an amount or a choice offered as a reaction). */
function splitId(id: string): [string, string | undefined] {
  const i = id.indexOf('#');
  return i < 0 ? [id, undefined] : [id.slice(0, i), id.slice(i + 1)];
}

export const DISCIPLES_OF_TZEENTCH_EXTENSION: EngineExtension = {
  packId: TZEENTCH_PACK_ID,
  factions: [TZEENTCH_FACTION],
  initArmy(_scenario, state) {
    return { fate: 0, objNow: controllers(state) };
  },
  startOfRound(ctx, player) {
    askDeployment(ctx, player);
  },
  startOfTurn(ctx, player) {
    snapshotObjectives(ctx, player);
    useConquest(ctx, player);
    askEnding(ctx, player);
  },
  startOfPhase(ctx, player) {
    askHideous(ctx, player);
  },
  endOfRound(ctx, player) {
    destroyMasked(ctx, player);
  },
  turnEndChoices(ctx, player) {
    useFateSlicer(ctx, player);
  },
  afterAction(ctx, player) {
    notePriority(ctx, player);
    earnFate(ctx, player);
    settleSmoke(ctx, player);
    settleShard(ctx, player);
    settleHideous(ctx, player);
    settleSummoner(ctx, player);
    settleScorched(ctx, player);
    comethTheHour(ctx, player);
    settleEnding(ctx, player, false);
    recordSlain(ctx, player);
    arcaneSacrifice(ctx, player);
    twistOfFate(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...smokeUnitOption(scenario, state, unit, decision),
      ...focusOption(state, unit, decision),
      ...duplicationOptions(state, unit, decision),
      ...summonerOption(scenario, state, unit, decision),
      ...heroOptions(scenario, state, unit, decision),
    ];
  },
  endOfPhaseOptions(scenario, state, player) {
    return [...smokeReactions(scenario, state, player), ...heroReactions(scenario, state, player)];
  },
  endOfMovementOptions(_scenario, state, player) {
    return duplicationReactions(state, player);
  },
  ownChargeOptions(scenario, state, charger) {
    return battleOptions(scenario, state, charger);
  },
  useAbility(ctx, action: Extract<Action, { t: 'ability' }>) {
    const [id, suffix] = splitId(action.abilityId);
    switch (id) {
      case SMOKE_AND_MIRRORS_ID:
        useSmoke(ctx, action.unit, action.target);
        return true;
      case MAGICAL_FOCUS_ID:
        useFocus(ctx, action.unit);
        return true;
      case SORCEROUS_DUPLICATION_ID:
        useDuplication(ctx, action.unit, action.choice ?? suffix);
        return true;
      case DESTINED_FOR_BATTLE_ID:
        useBattle(ctx, action.unit, Number(suffix));
        return true;
      case SILVER_SUMMONER_ID:
        useSilverSummoner(ctx, action.unit, action.target);
        return true;
      case GRAND_ILLUSIONIST_ID:
        useIllusionist(ctx, action.unit);
        return true;
      case DEVOLVING_AURA_ID:
        useDevolving(ctx, action.unit, action.target);
        return true;
      case DEFIANT_SUPREMACY_ID:
        useDefiant(ctx, action.unit);
        return true;
      default:
        return false;
    }
  },
  onChoice(ctx, frame, ids) {
    switch (frame.key) {
      case ILLUSIONS_KEY:
        useIllusions(ctx, frame.player, ids);
        return;
      case SIMULACRUM_KEY:
        if (ids[0] === 'yes') useSimulacrum(ctx, frame.player);
        return;
      case SERVE_KEY:
        answerServe(ctx, frame.player, String(frame.data?.unit ?? ''), ids[0] ?? '0');
        return;
      case ENDING_KEY:
        useEnding(ctx, frame.player, ids[0]);
        return;
      case HIDEOUS_KEY:
        useHideous(ctx, frame.player, ids[0]);
        return;
    }
  },
};

registerExtension(DISCIPLES_OF_TZEENTCH_EXTENSION);
