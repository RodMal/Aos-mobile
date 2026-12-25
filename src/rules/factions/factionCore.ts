/**
 * A faction's core, made once for all factions that want it: the questions, the table of activated
 * abilities, what happened this turn, the Fight abilities followed to their end, standing effects,
 * and the `EngineExtension` that runs it all. `createFactionCore` returns the pieces for one faction;
 * the abilities themselves are in that faction's own files and are added to the lists here.
 *
 * It has the shape of `nighthauntCore.ts`, with nothing of one faction in it.
 */
import { abilitiesOf, addEffect, registerAbility } from '../../engine/abilities/effects.js';
import { wizardLevelOf } from '../../engine/abilities/magic.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import type { Ctx } from '../../engine/ctx.js';
import { illegal } from '../../engine/ctx.js';
import { pushPackChoice, registerExtension } from '../../engine/extensions.js';
import type { EngineExtension } from '../../engine/extensions.js';
import { hasKeyword, profileOf, unitsOf, unitWhollyWithin } from '../../engine/query.js';
import type {
  Decision,
  Frame,
  GameState,
  PackChoiceFrame,
  Phase,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import { moveOf } from './seraphon.js';
import {
  addTo,
  frameOf,
  isArmyUnit,
  lay,
  turnEventsFrom,
  turnKey,
  unitChoices,
  withAbility,
} from './khazaliteCore.js';

export const AURA = 12;

/** Whom each unit's attacks damaged this turn, by attacker. */
interface TurnRecord {
  turn: string;
  shot: Record<string, string[]>;
  fought: Record<string, string[]>;
}

/** One Fight ability of a friendly unit, followed until it is resolved. */
export interface FightRecord {
  unit: string;
  /** The enemy units its attacks targeted. */
  targets: string[];
  /** Damage points its attacks allocated to enemy units. */
  damage: number;
}

/** What the core itself keeps for an army; a faction's own state extends it. */
export interface CoreState {
  turn?: TurnRecord;
  fight?: FightRecord;
}

export type Answer = (
  ctx: Ctx,
  player: PlayerId,
  ids: string[],
  data: Readonly<Record<string, unknown>>,
) => void;

type Question = Omit<PackChoiceFrame, 't' | 'packId' | 'player' | 'key'>;

export interface Activated {
  id: string;
  name: string;
  /** `end`: End of Any Turn, asked as the turn ends. */
  phase: Phase | 'end';
  turn: 'your' | 'any' | 'enemy';
  /** Once per turn or battle for the army, or once per turn for each unit. */
  limit: 'armyTurn' | 'armyBattle' | 'unitTurn';
  /** Who may use it; the units whose warscroll or enhancement has the ability when unset. */
  users?: (scenario: Scenario, state: GameState, player: PlayerId) => UnitState[];
  can?: (scenario: Scenario, state: GameState, unit: UnitState) => boolean;
  /** Set when the ability picks 1 target as it is declared. */
  targets?: (scenario: Scenario, state: GameState, unit: UnitState) => UnitState[];
  /** What an End of Any Turn question says. */
  prompt?: string;
  use: (ctx: Ctx, unit: UnitState, target: UnitState) => void;
}

export interface Usable {
  def: Activated;
  unit: UnitState;
  targets: UnitState[];
}

type PlaceFrame = Extract<Frame, { t: 'place' }>;

export type Hook = (ctx: Ctx, player: PlayerId) => void;

export type HookName =
  | 'startOfRound'
  | 'startOfTurn'
  | 'endOfTurn'
  | 'startOfPhase'
  | 'afterAction'
  | 'afterActionChoices'
  | 'turnEndChoices';

export const isWarscroll = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  profileOf(scenario, unit).warscrollId === id;

/** A Wizard now: by its warscroll, or by an ability such as an artefact. */
export const isWizard = (scenario: Scenario, unit: UnitState): boolean =>
  wizardLevelOf(scenario, unit) > 0;

/** Damaged, or with slain models to return. */
export const isHurt = (unit: UnitState): boolean =>
  unit.damage > 0 || unit.models.some((m) => !m.alive);

const battleKey = (id: string): string => `army:${id}`;

export const usedThisBattle = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerBattle ?? []).includes(battleKey(id));

export function markUsedThisBattle(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), battleKey(id)];
}

export const usedThisTurn = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(id);

export function markUsedThisTurn(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
}

function limitReached(state: GameState, def: Activated, unit: UnitState): boolean {
  if (def.limit === 'armyTurn') return usedThisTurn(state, unit.owner, def.id);
  if (def.limit === 'armyBattle') return usedThisBattle(state, unit.owner, def.id);
  return (unit.abilitiesUsed ?? []).includes(def.id);
}

function markLimit(state: GameState, def: Activated, unit: UnitState): void {
  if (def.limit === 'armyTurn') markUsedThisTurn(state, unit.owner, def.id);
  else if (def.limit === 'armyBattle') markUsedThisBattle(state, unit.owner, def.id);
  else unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), def.id];
}

/** Starts a move of `unit` that the player may also decline. */
export function pushMove(
  ctx: Ctx,
  unit: UnitState,
  allowance: number,
  rules: Partial<PlaceFrame> = {},
): void {
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance,
    dice: [],
    extraMove: true,
    ...rules,
  });
}

/** Takes `unit` off the battlefield to be set up again more than `gap` from all enemy units. */
export function translocate(ctx: Ctx, unit: UnitState, gap = 9): void {
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: gap,
    relocate: { kind: 'shadowLeap' },
  });
}

export const moveDistance = (ctx: Ctx, unit: UnitState): number =>
  moveOf(ctx.scenario, ctx.s, unit);

/** Whether `player`'s army has the ability: a trait, its formation, its terrain, a warscroll or an enhancement. */
export const armyHas = (scenario: Scenario, player: PlayerId, id: string): boolean => {
  const army = scenario.armies[player];
  return (
    army.battleTraits.some((a) => a.id === id) ||
    army.formation.abilities.some((a) => a.id === id) ||
    (army.factionTerrain?.abilities ?? []).some((a) => a.id === id) ||
    army.units.some(
      (u) =>
        u.profile.abilities.some((a) => a.id === id) ||
        u.enhancements.some((e) => e.ability.id === id),
    )
  );
};

/** The army's units on the battlefield that carry ability `id`. */
export const carriers = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  id: string,
): UnitState[] =>
  unitsOf(state, player).filter((u) => abilitiesOf(scenario, u).some((a) => a.id === id));

/** Lays `id` on `target` for the rest of the turn. */
export const layTurn = (
  ctx: Ctx,
  source: UnitState,
  target: UnitState,
  id: string,
  name: string,
): void => lay(ctx, source, target.id, id, name, 'turn');

/**
 * Takes 1 from the power level of `target` until the start of `source`'s owner's next turn, with an
 * effect `id` that shows it.
 */
export function dullPower(
  ctx: Ctx,
  source: UnitState,
  target: UnitState,
  id: string,
  name: string,
): void {
  target.powerLevelPenalty = (target.powerLevelPenalty ?? 0) + 1;
  lay(ctx, source, target.id, id, name, 'battle', { dulled: true });
}
/** The start of `player`'s turn: gives back the power levels its `dullPower` took. */
function undull(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  if (s.active !== player) return;
  const over = (s.effects ?? []).filter((e) => e.owner === player && e.data?.['dulled'] === true);
  if (over.length === 0) return;
  for (const e of over) {
    const unit = s.units[e.targetUnit];
    if (!unit?.powerLevelPenalty) continue;
    if (unit.powerLevelPenalty > 1) unit.powerLevelPenalty -= 1;
    else delete unit.powerLevelPenalty;
  }
  s.effects = s.effects!.filter((e) => !over.includes(e));
}

/** What `createFactionCore` makes for a faction whose state is `T`. */
export type FactionCore<T extends CoreState> = ReturnType<typeof createFactionCore<T>>;

/** The core of the faction `faction`, whose units have `keyword` and whose state is under `packId`. */
export function createFactionCore<T extends CoreState>(of: {
  packId: string;
  faction: string;
  keyword: string;
}) {
  const { packId, faction, keyword } = of;
  const stateOf = (s: GameState, player: PlayerId): T => {
    const p = s.players[player];
    p.ext ??= {};
    return (p.ext[packId] ??= {}) as unknown as T;
  };

  const readState = (s: GameState, player: PlayerId): T =>
    (s.players[player].ext?.[packId] ?? {}) as unknown as T;

  // ─── Who is who ───

  /** A unit of the faction in the army (as I702: not its terrain, not a manifestation). */
  const isOurs = (scenario: Scenario, unit: UnitState): boolean =>
    isArmyUnit(scenario, unit) && hasKeyword(scenario, unit, keyword);

  /** Friendly units of the faction on the battlefield. */
  const ourUnits = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
    unitsOf(state, player).filter((u) => isOurs(scenario, u));

  /**
   * `unit` is a friendly unit of the faction wholly within `range` of `source` (which covers itself).
   * Friendly units are always visible to each other (I75).
   */
  const inAura = (scenario: Scenario, source: UnitState, unit: UnitState, range = AURA): boolean =>
    unit.owner === source.owner &&
    source.status === 'battlefield' &&
    isOurs(scenario, unit) &&
    unitWhollyWithin(scenario, source, unit, range);

  /** Friendly units of the faction wholly within `range` of `source`, itself included. */
  const auraUnits = (
    scenario: Scenario,
    state: GameState,
    source: UnitState,
    range = AURA,
  ): UnitState[] =>
    ourUnits(scenario, state, source.owner).filter((u) => inAura(scenario, source, u, range));

  // ─── Questions ────────────────────────────────────────────────────────────────────

  const ANSWERS = new Map<string, Answer>();

  const ask = (ctx: Ctx, player: PlayerId, key: string, question: Question): void =>
    pushPackChoice(ctx, { packId, player, key, ...question });

  /** Asks for 1 of `units`; with only one and `min` 1 the caller need not ask. */
  function askUnits(
    ctx: Ctx,
    player: PlayerId,
    key: string,
    title: string,
    prompt: string,
    units: readonly UnitState[],
    range: { min: number; max: number },
    data: PackChoiceFrame['data'] = {},
    defaults?: string[],
  ): void {
    const max = Math.min(range.max, units.length);
    ask(ctx, player, key, {
      title,
      prompt,
      options: unitChoices(units),
      min: Math.min(range.min, max),
      max,
      units: true,
      defaults: defaults ?? units.slice(0, max).map((u) => u.id),
      data,
    });
  }

  // ─── The table of activated abilities ─────────────────────────────────────────────

  const ACTIVATED: Activated[] = [];

  /** Registers an activated ability and offers it in the window its timing names. */
  function activated(def: Activated, extra: Partial<AbilityDefinition> = {}): void {
    registerAbility({ id: def.id, name: def.name, kind: 'activated', bsdata: true, ...extra });
    ACTIVATED.push(def);
  }

  const passive = (id: string, name: string, extra: Partial<AbilityDefinition> = {}): void =>
    registerAbility({ id, name, kind: 'passive', bsdata: true, ...extra });

  /** The abilities `player` can use in `phase`, each with its unit and its targets. */
  function usableNow(
    scenario: Scenario,
    state: GameState,
    player: PlayerId,
    phase: Activated['phase'] = state.phase,
  ): Usable[] {
    const mine = state.active === player;
    const out: Usable[] = [];
    for (const def of ACTIVATED) {
      if (def.phase !== phase) continue;
      if (def.turn === 'your' ? !mine : def.turn === 'enemy' ? mine : false) continue;
      const users =
        def.users?.(scenario, state, player) ?? withAbility(scenario, state, player, def.id);
      for (const unit of users) {
        if (limitReached(state, def, unit)) continue;
        if (def.can && !def.can(scenario, state, unit)) continue;
        const targets = def.targets?.(scenario, state, unit) ?? [];
        if (def.targets && targets.length === 0) continue;
        out.push({ def, unit, targets });
      }
    }
    return out;
  }

  const packOptions = (scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] =>
    usableNow(scenario, state, player).map(({ def, unit, targets }) => ({
      ability: 'pack',
      abilityId: def.id,
      name: def.name,
      unit: unit.id,
      cost: 0,
      ...(def.targets ? { targets: targets.map((t) => t.id) } : {}),
    }));

  /** The options of one unit in its own phases (its combat abilities come before fighting starts). */
  function mainOptions(
    scenario: Scenario,
    state: GameState,
    unit: UnitState,
    decision: Decision,
  ): UnitOption[] {
    if (decision.kind !== 'main' || state.active !== unit.owner || state.stack.length > 0)
      return [];
    if (state.phase === 'combat') return [];
    return usableNow(scenario, state, unit.owner)
      .filter((o) => o.unit.id === unit.id)
      .map(({ def, targets }) => ({
        t: 'ability',
        abilityId: def.id,
        name: def.name,
        kind: 'activated',
        targets: targets.map((t) => t.id),
      }));
  }

  /** Uses an ability of the table: false when `abilityId` is not one of them. */
  function useActivated(ctx: Ctx, unitId: string, abilityId: string, targetId?: string): boolean {
    if (!ACTIVATED.some((d) => d.id === abilityId)) return false;
    const unit = ctx.s.units[unitId];
    const option =
      unit &&
      usableNow(ctx.scenario, ctx.s, unit.owner).find(
        (o) => o.def.id === abilityId && o.unit.id === unitId,
      );
    if (!unit || !option) illegal('That ability cannot be used now.');
    const { def, targets } = option;
    const target = def.targets ? targets.find((t) => t.id === targetId) : unit;
    if (!target) illegal(`${def.name}: pick one of its targets.`);
    markLimit(ctx.s, def, unit);
    def.use(ctx, unit, target);
    return true;
  }

  // End of Any Turn: one question for each unit that can use such an ability.

  const END_KEY = 'endOfTurn';

  function askEndOfTurn(ctx: Ctx, player: PlayerId): void {
    const usable = usableNow(ctx.scenario, ctx.s, player, 'end');
    // The last question pushed is asked first.
    for (const { def, unit, targets } of [...usable].reverse()) {
      ask(ctx, player, END_KEY, {
        title: def.name,
        prompt: `${unit.name}: ${def.prompt ?? 'use this ability?'}`,
        options: def.targets ? unitChoices(targets) : [{ id: unit.id, label: `Use ${def.name}` }],
        min: 0,
        max: 1,
        units: true,
        defaults: [def.targets ? targets[0]!.id : unit.id],
        data: { ability: def.id, unit: unit.id },
      });
    }
  }

  ANSWERS.set(END_KEY, (ctx, player, ids, data) => {
    if (!ids[0]) return;
    // An ability used before this one may have used up its limit or its target.
    const option = usableNow(ctx.scenario, ctx.s, player, 'end').find(
      (o) => o.def.id === data['ability'] && o.unit.id === data['unit'],
    );
    if (!option) return;
    const { def, unit, targets } = option;
    const target = def.targets ? targets.find((t) => t.id === ids[0]) : unit;
    if (!target) return;
    markLimit(ctx.s, def, unit);
    def.use(ctx, unit, target);
  });

  // ─── Moves outside the movement phase ─────────────────────────────────────────────

  // ─── What happened this turn ──────────────────────────────────────────────────────

  /** Records whom the army's attacks damaged, on the events of the current turn only. */
  function recordTurn(ctx: Ctx, player: PlayerId): void {
    const { s } = ctx;
    const key = turnKey(s);
    const st = stateOf(s, player);
    const rec: TurnRecord = st.turn?.turn === key ? st.turn : { turn: key, shot: {}, fought: {} };
    st.turn = rec;
    for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
      if (ev.t !== 'attacks' || ev.damage + ev.mortal <= 0) continue;
      if (s.units[ev.attacker]?.owner !== player || s.units[ev.target]?.owner === player) continue;
      const by = ev.mode === 'shoot' ? rec.shot : rec.fought;
      by[ev.attacker] = addTo(by[ev.attacker], ev.target);
    }
  }

  /** The enemy units `unit`'s attacks damaged this turn, standing or destroyed. */
  function damagedBy(
    state: GameState,
    unit: UnitState,
    mode: 'shot' | 'fought' | 'any' = 'any',
  ): UnitState[] {
    const rec = readState(state, unit.owner).turn;
    if (rec?.turn !== turnKey(state)) return [];
    const ids = [
      ...(mode === 'fought' ? [] : (rec.shot[unit.id] ?? [])),
      ...(mode === 'shot' ? [] : (rec.fought[unit.id] ?? [])),
    ];
    return [...new Set(ids)].flatMap((id) => (state.units[id] ? [state.units[id]!] : []));
  }

  // ─── Fight abilities ──────────────────────────────────────────────────────────────

  /** Called once a friendly unit's Fight ability has been resolved. */
  const FIGHT_DONE: ((ctx: Ctx, player: PlayerId, unit: UnitState, fight: FightRecord) => void)[] =
    [];
  /** Called once a friendly unit has been picked to fight, before its pile-in. */
  const FIGHT_DECLARED: ((ctx: Ctx, player: PlayerId, unit: UnitState) => void)[] = [];

  /**
   * Follows the army's Fight abilities: a fight begins with its `targets` frame and is over once
   * nothing on the stack is about the unit.
   */
  function watchFights(ctx: Ctx, player: PlayerId): void {
    const { s } = ctx;
    const now = readState(s, player).fight;
    if (now) {
      const unit = s.units[now.unit]!;
      for (const ev of ctx.events) {
        if (ev.t === 'attacks' && ev.attacker === unit.id && ev.mode === 'fight') {
          now.targets = addTo(now.targets, ev.target);
        } else if (
          ev.t === 'damage' &&
          ev.source === `${unit.name} (fight)` &&
          s.units[ev.unit]?.owner !== player
        ) {
          now.damage += ev.amount;
        }
      }
      if (s.stack.some((f) => frameOf(f, now.unit))) return;
      delete stateOf(s, player).fight;
      for (const done of FIGHT_DONE) done(ctx, player, unit, now);
    }
    const next = s.stack.findLast(
      (f) => f.t === 'targets' && f.mode === 'fight' && s.units[f.unit]?.owner === player,
    );
    if (next?.t !== 'targets') return;
    stateOf(s, player).fight = { unit: next.unit, targets: [], damage: 0 };
    for (const declared of FIGHT_DECLARED) declared(ctx, player, s.units[next.unit]!);
  }

  // ─── Standing effects ─────────────────────────────────────────────────────────────

  /**
   * Passive abilities that reach units other than their own work through an effect of the whole army,
   * laid at the start of the battle and never removed; the ability's own `effect...` hooks decide whom
   * it affects now.
   */
  const STANDING: { id: string; name: string }[] = [];

  const armyTarget = (player: PlayerId): string => `${player}:${packId}-army`;

  function standing(id: string, name: string, hooks: Partial<AbilityDefinition>): void {
    passive(id, name, hooks);
    STANDING.push({ id, name });
  }

  function layStanding(ctx: Ctx, player: PlayerId): void {
    for (const { id, name } of STANDING) {
      if (!armyHas(ctx.scenario, player, id)) continue;
      if (ctx.s.effects?.some((e) => e.id === id && e.owner === player)) continue;
      const target = armyTarget(player);
      addEffect(ctx.s, {
        id,
        name,
        sourceUnit: target,
        targetUnit: target,
        owner: player,
        expires: 'battle',
      });
    }
  }

  // ─── The extension ────────────────────────────────────────────────────────────────

  /** What each file of the faction adds to the extension's hooks, run in the order added. */
  const HOOKS: Record<HookName, Hook[]> = {
    startOfRound: [layStanding],
    startOfTurn: [undull],
    endOfTurn: [],
    startOfPhase: [],
    afterAction: [recordTurn],
    afterActionChoices: [watchFights],
    turnEndChoices: [recordTurn, askEndOfTurn],
  };

  const run =
    (hook: keyof typeof HOOKS): Hook =>
    (ctx, player) => {
      for (const fn of HOOKS[hook]) fn(ctx, player);
    };

  const extension: EngineExtension = {
    packId,
    factions: [faction],
    initArmy() {
      return {};
    },
    startOfRound: run('startOfRound'),
    startOfTurn: run('startOfTurn'),
    endOfTurn: run('endOfTurn'),
    startOfPhase: run('startOfPhase'),
    afterAction: run('afterAction'),
    afterActionChoices: run('afterActionChoices'),
    turnEndChoices: run('turnEndChoices'),
    unitOptions: mainOptions,
    startOfCombatOptions: packOptions,
    endOfPhaseOptions: packOptions,
    endOfMovementOptions: packOptions,
    endOfShootingOptions: packOptions,
    useAbility: (ctx, action) =>
      useActivated(ctx, action.unit, action.abilityId, action.target ?? action.targets?.[0]),
    onChoice(ctx, frame, ids) {
      ANSWERS.get(frame.key)?.(ctx, frame.player, ids, frame.data ?? {});
    },
  };

  registerExtension(extension);

  return {
    stateOf,
    readState,
    isOurs,
    ourUnits,
    inAura,
    auraUnits,
    ANSWERS,
    ask,
    askUnits,
    ACTIVATED,
    activated,
    passive,
    usableNow,
    useActivated,
    damagedBy,
    FIGHT_DONE,
    FIGHT_DECLARED,
    standing,
    layStanding,
    HOOKS,
    extension,
  };
}
