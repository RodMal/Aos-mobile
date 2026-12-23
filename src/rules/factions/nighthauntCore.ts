/**
 * The core of the Nighthaunt rules: the questions, the table of activated abilities, what happened
 * this turn, and the `EngineExtension` that runs it all. The abilities themselves are in
 * `nighthaunt.ts` (battle traits, Nexus of Grief, formations and enhancements),
 * `nighthauntHeroes.ts`, `nighthauntUnits.ts` and `nighthauntLores.ts`; each adds to the lists here.
 *
 * It has the shape of `khazaliteCore.ts` and shares its helpers that know nothing of one faction.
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

export const NIGHTHAUNT_PACK_ID = 'nighthaunt';
export const NIGHTHAUNT_FACTION = 'nighthaunt';
export const NIGHTHAUNT = 'NIGHTHAUNT';
export const NEXUS_WARSCROLL = 'ca5e-5353-81bc-4e13';
export const NAGASH_WARSCROLL = 'fb77-fec9-42ed-a7fd';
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

export interface NighthauntState {
  turn?: TurnRecord;
  fight?: FightRecord;
  /** The deployment phase abilities have been asked about. */
  deployed?: boolean;
  /** How many Nexuses of Grief the army has had, for the new ones' ids. */
  nexuses?: number;
  /** New Nexuses of Grief waiting to be set up. */
  settingUp?: { unit: string; ability: string }[];
  /** Two units that fight one after the other: `next` fights once `first` has. */
  overseen?: { first: string; next: string; name: string };
  /** Awlrach's passenger: it is set up once he has been. */
  ferried?: { by: string; unit: string };
  /** The living models of each unit near the Vault of Souls, to find the ones just slain. */
  living?: Record<string, string>;
  /** The battle turn in which an enemy command was last cut off by Kurdoss. */
  silenced?: string;
}

export const stateOf = (s: GameState, player: PlayerId): NighthauntState => {
  const p = s.players[player];
  p.ext ??= {};
  return (p.ext[NIGHTHAUNT_PACK_ID] ??= {}) as NighthauntState;
};

export const readState = (s: GameState, player: PlayerId): NighthauntState =>
  (s.players[player].ext?.[NIGHTHAUNT_PACK_ID] ?? {}) as NighthauntState;

// ─── Who is who ───────────────────────────────────────────────────────────────────

/** A Nighthaunt unit of the army (as I702: not the Nexus of Grief, not a manifestation). */
export const isNighthaunt = (scenario: Scenario, unit: UnitState): boolean =>
  isArmyUnit(scenario, unit) && hasKeyword(scenario, unit, NIGHTHAUNT);

export const isWarscroll = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  profileOf(scenario, unit).warscrollId === id;

/** A Wizard now: by its warscroll, or by an ability such as the Tome of Undead Lore. */
export const isWizard = (scenario: Scenario, unit: UnitState): boolean =>
  wizardLevelOf(scenario, unit) > 0;

/** Friendly Nighthaunt units on the battlefield. */
export const nighthauntUnits = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] => unitsOf(state, player).filter((u) => isNighthaunt(scenario, u));

/** The friendly Nexuses of Grief on the battlefield. */
export const nexusesOf = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player).filter((u) => isWarscroll(scenario, u, NEXUS_WARSCROLL));

/**
 * `unit` is a friendly Nighthaunt unit wholly within `range` of `source` (which covers itself).
 * Friendly units are always visible to each other (I75).
 */
export const inAura = (
  scenario: Scenario,
  source: UnitState,
  unit: UnitState,
  range = AURA,
): boolean =>
  unit.owner === source.owner &&
  source.status === 'battlefield' &&
  isNighthaunt(scenario, unit) &&
  unitWhollyWithin(scenario, source, unit, range);

/** Friendly Nighthaunt units wholly within `range` of `source`, itself included. */
export const auraUnits = (
  scenario: Scenario,
  state: GameState,
  source: UnitState,
  range = AURA,
): UnitState[] =>
  nighthauntUnits(scenario, state, source.owner).filter((u) => inAura(scenario, source, u, range));

/** Damaged, or with slain models to return. */
export const isHurt = (unit: UnitState): boolean =>
  unit.damage > 0 || unit.models.some((m) => !m.alive);

// ─── Questions ────────────────────────────────────────────────────────────────────

export type Answer = (
  ctx: Ctx,
  player: PlayerId,
  ids: string[],
  data: Readonly<Record<string, unknown>>,
) => void;
export const ANSWERS = new Map<string, Answer>();

type Question = Omit<PackChoiceFrame, 't' | 'packId' | 'player' | 'key'>;

export const ask = (ctx: Ctx, player: PlayerId, key: string, question: Question): void =>
  pushPackChoice(ctx, { packId: NIGHTHAUNT_PACK_ID, player, key, ...question });

/** Asks for 1 of `units`; with only one and `min` 1 the caller need not ask. */
export function askUnits(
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

export const ACTIVATED: Activated[] = [];

/** Registers an activated ability and offers it in the window its timing names. */
export function activated(def: Activated, extra: Partial<AbilityDefinition> = {}): void {
  registerAbility({ id: def.id, name: def.name, kind: 'activated', bsdata: true, ...extra });
  ACTIVATED.push(def);
}

export const passive = (id: string, name: string, extra: Partial<AbilityDefinition> = {}): void =>
  registerAbility({ id, name, kind: 'passive', bsdata: true, ...extra });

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

interface Usable {
  def: Activated;
  unit: UnitState;
  targets: UnitState[];
}

/** The abilities `player` can use in `phase`, each with its unit and its targets. */
export function usableNow(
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
  if (decision.kind !== 'main' || state.active !== unit.owner || state.stack.length > 0) return [];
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
export function useActivated(
  ctx: Ctx,
  unitId: string,
  abilityId: string,
  targetId?: string,
): boolean {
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

const END_KEY = 'nhEnd';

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

type PlaceFrame = Extract<Frame, { t: 'place' }>;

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
export function damagedBy(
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
export const FIGHT_DONE: ((
  ctx: Ctx,
  player: PlayerId,
  unit: UnitState,
  fight: FightRecord,
) => void)[] = [];
/** Called once a friendly unit has been picked to fight, before its pile-in. */
export const FIGHT_DECLARED: ((ctx: Ctx, player: PlayerId, unit: UnitState) => void)[] = [];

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

const armyTarget = (player: PlayerId): string => `${player}:nighthaunt-army`;

export function standing(id: string, name: string, hooks: Partial<AbilityDefinition>): void {
  passive(id, name, hooks);
  STANDING.push({ id, name });
}

/** Whether `player`'s army has the ability: a trait, its formation, a warscroll or an enhancement. */
export const armyHas = (scenario: Scenario, player: PlayerId, id: string): boolean => {
  const army = scenario.armies[player];
  return (
    army.battleTraits.some((a) => a.id === id) ||
    army.formation.abilities.some((a) => a.id === id) ||
    army.units.some(
      (u) =>
        u.profile.abilities.some((a) => a.id === id) ||
        u.enhancements.some((e) => e.ability.id === id),
    )
  );
};

export function layStanding(ctx: Ctx, player: PlayerId): void {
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

// ─── The extension ────────────────────────────────────────────────────────────────

type Hook = (ctx: Ctx, player: PlayerId) => void;

/** What each file of the faction adds to the extension's hooks, run in the order added. */
export const HOOKS: Record<
  | 'startOfRound'
  | 'startOfTurn'
  | 'endOfTurn'
  | 'startOfPhase'
  | 'afterAction'
  | 'afterActionChoices'
  | 'turnEndChoices',
  Hook[]
> = {
  startOfRound: [layStanding],
  startOfTurn: [],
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

export const NIGHTHAUNT_EXTENSION: EngineExtension = {
  packId: NIGHTHAUNT_PACK_ID,
  factions: [NIGHTHAUNT_FACTION],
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

registerExtension(NIGHTHAUNT_EXTENSION);
