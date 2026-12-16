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
 * The faction is a core `EngineExtension` (pack id `disciples-of-tzeentch`). Readings are I501
 * onward in docs/RULES-DECISIONS.md. The app has no place that shows a faction's own resource, so
 * the fate points are shown in the questions and options that spend them and in the log (I502).
 */
import { addEffect, registerAbility } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { illegal } from '../../engine/ctx.js';
import { destroyUnit } from '../../engine/damage.js';
import { reduceWaitingDamage, registerDamagePoolHook } from '../../engine/damagePool.js';
import {
  pushPackChoice,
  registerExtension,
  type EngineExtension,
} from '../../engine/extensions.js';
import {
  COMBAT_RANGE,
  hasKeyword,
  isFactionTerrainUnit,
  opponent,
  unitsOf,
} from '../../engine/query.js';
import { registerReserveKeeper } from '../../engine/reserve.js';
import type {
  Action,
  Decision,
  Frame,
  GameState,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';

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
  },
  endOfRound(ctx, player) {
    destroyMasked(ctx, player);
  },
  afterAction(ctx, player) {
    earnFate(ctx, player);
    settleSmoke(ctx, player);
    settleShard(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...smokeUnitOption(scenario, state, unit, decision),
      ...focusOption(state, unit, decision),
      ...duplicationOptions(state, unit, decision),
    ];
  },
  endOfPhaseOptions(scenario, state, player) {
    return smokeReactions(scenario, state, player);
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
    }
  },
};

registerExtension(DISCIPLES_OF_TZEENTCH_EXTENSION);
