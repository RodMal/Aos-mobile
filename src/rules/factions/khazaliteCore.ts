/**
 * The core of the Khazalite Holds rules: grudge marks, the questions, the table of activated
 * abilities, what happened this turn, and the `EngineExtension` that runs it all. The abilities
 * themselves are in `khazaliteHolds.ts` (battle traits, faction terrain, formations and
 * enhancements), `khazaliteWarscrolls.ts` and `khazaliteLores.ts`; each adds to the lists here.
 *
 * Grudge marks are kept on each unit (`unit.ext['khazalite-holds'].grudge`); `grudgeMarks()` is
 * the one place that counts them, with the temporary marks of Let It Be Known! and Defend the
 * High Throne!.
 *
 * Most activated abilities are entries of one table (`activated`): who may use it, when, how
 * often, on which targets and what it does. The extension offers every entry of the table in the
 * window its timing names, so an ability is written in one place.
 */
import {
  abilitiesOf,
  addEffect,
  effectsOnUnit,
  healingPrevented,
  registerAbility,
} from '../../engine/abilities/effects.js';
import { priestLevelOf } from '../../engine/abilities/magic.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import type { Ctx } from '../../engine/ctx.js';
import { illegal } from '../../engine/ctx.js';
import { modelRoom, returnPosition } from '../../engine/damage.js';
import { pushPackChoice, registerExtension, unitPackState } from '../../engine/extensions.js';
import type { EngineExtension } from '../../engine/extensions.js';
import {
  hasKeyword,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type {
  ActiveEffect,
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
import type { Dice, Weapon } from '../../data/profile.js';
import { clampFury } from '../core/fury.js';

// ─── Names ────────────────────────────────────────────────────────────────────────

export const KHAZALITE_PACK_ID = 'khazalite-holds';
export const KHAZALITE_FACTION = 'khazalite-holds';

export const KHAZALITE = 'KHAZALITE HOLDS';
export const KROMDRON = 'KROMDRON';
export const GRIMMDRON = 'GRIMMDRON';
export const DUARDIN = 'DUARDIN';
export const VALAYAN = 'VALAYAN';
export const GHOLEM = 'GHOLEM';
export const INFANTRY = 'INFANTRY';
export const MONSTER = 'MONSTER';
export const WAR_MACHINE = 'WAR MACHINE';
export const HERO = 'HERO';

// ─── State ────────────────────────────────────────────────────────────────────────

/** What this army's units did to enemy units in one turn. */
export interface TurnRecord {
  turn: string;
  /** Per attacking unit, the enemy units its shooting attacks allocated damage to. */
  shot: Record<string, string[]>;
  /** The same for its combat attacks. */
  fought: Record<string, string[]>;
  /** Per attacking unit, the enemy units its non-Companion weapons allocated damage to. */
  own: Record<string, string[]>;
  /** The unit whose attacks last hit each enemy unit, to know which one destroyed it. */
  last: Record<string, string>;
  /** Units whose attacks destroyed an enemy unit. */
  destroyers: string[];
}

export interface KhazaliteState {
  turn?: TurnRecord;
  /** The units that have used a Charge ability this battle round. */
  charged?: { round: number; ids: string[] };
  /** The battle round in which an Ancestral Vow was last used. */
  vowRound?: number;
  /** The friendly unit whose Fight ability is being resolved, and the enemy models it slew. */
  fight?: { unit: string; slew: number };
  /** Well-travelled Roamers: the run (turn and unit) already asked about. */
  roamAsked?: string;
  /** Two units that fight one after the other: `next` fights once `first` has. */
  shoulder?: { first: string; next: string; name: string };
  /** A unit taken off the battlefield by a moving unit, until it is set up near it. */
  carried?: { by: string; unit: string; name: string; gap: 'maw' | 'emerge' };
  /** Book of Fallen Holds: the grudged enemy unit. */
  grudged?: string;
  /** Stirring the High Kyng's Ire: the enemy Heroes picked this battle. */
  accused?: string[];
  /** Tide of Stone: the unit moving, and the enemy units it had passed across before. */
  tide?: { unit: string; before: string[] };
  /** Recitation to Grimnir: enemy units part-way through a Core ability, and which. */
  cursed?: { unit: string; what: 'move' | 'charge' | 'shoot' | 'fight' }[];
  /** Grimwrath Oaths: the units near a Grimmdron unit as it was destroyed, this turn. */
  oaths?: { turn: string; ids: string[] };
  /** Spending the Forge has been used: no Molten Blessing for the rest of the battle. */
  forgeSpent?: boolean;
}

export const stateOf = (s: GameState, player: PlayerId): KhazaliteState => {
  const p = s.players[player];
  p.ext ??= {};
  return (p.ext[KHAZALITE_PACK_ID] ??= {}) as KhazaliteState;
};

export const readState = (s: GameState, player: PlayerId): KhazaliteState =>
  (s.players[player].ext?.[KHAZALITE_PACK_ID] ?? {}) as KhazaliteState;

export const turnKey = (s: GameState): string => `${s.round}:${s.active}`;

export const note = (ctx: Ctx, text: string): void => {
  ctx.events.push({ t: 'note', text });
};

// ─── Who is who ───────────────────────────────────────────────────────────────────

/** A unit of an army: not faction terrain and not a manifestation. */
export const isArmyUnit = (scenario: Scenario, unit: UnitState): boolean =>
  !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

/** A Khazalite Holds unit of the army (I702: not the Battleforge, not a manifestation). */
export const isKhazalite = (scenario: Scenario, unit: UnitState): boolean =>
  isArmyUnit(scenario, unit) && hasKeyword(scenario, unit, KHAZALITE);

export const has = (scenario: Scenario, unit: UnitState, ...keywords: string[]): boolean =>
  keywords.every((k) => hasKeyword(scenario, unit, k));

export const isCompanion = (weapon: Weapon): boolean =>
  weapon.abilities.some((a) => a.t === 'companion');

export const withAbility = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  id: string,
): UnitState[] =>
  unitsOf(state, player).filter((u) => abilitiesOf(scenario, u).some((a) => a.id === id));

export const isGeneral = (scenario: Scenario, unit: UnitState): boolean =>
  scenario.armies[unit.owner].units[unit.armyIndex]?.general === true;

/** Friendly Khazalite Holds units on the battlefield. */
export const khazaliteUnits = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] => unitsOf(state, player).filter((u) => isKhazalite(scenario, u));

/**
 * The unit that uses the army's own abilities (the Ancestral Vows): the general, else the first
 * Khazalite Holds unit on the battlefield (as I406).
 */
export function armyUser(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  const units = khazaliteUnits(scenario, state, player);
  return units.find((u) => isGeneral(scenario, u)) ?? units[0];
}

/** True while no other friendly unit of the army is within `range` of `unit`. */
export const isAlone = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
): boolean =>
  !unitsOf(state, unit.owner).some(
    (u) => u.id !== unit.id && isArmyUnit(scenario, u) && unitsWithin(scenario, unit, u, range),
  );

export const isWizard = (scenario: Scenario, unit: UnitState): boolean =>
  (profileOf(scenario, unit).wizard ?? 0) > 0;

export const isPriest = (scenario: Scenario, unit: UnitState): boolean =>
  priestLevelOf(scenario, unit) > 0;

const plus = (dice: Dice, n: number): Dice => ({ ...dice, plus: dice.plus + n });

/** `weapon` with `n` more Damage. */
export const plusDamage = (weapon: Weapon, n: number): Weapon =>
  n === 0 ? weapon : { ...weapon, damage: plus(weapon.damage, n) };

/** `weapon` with `n` more Attacks. */
export const plusAttacks = (weapon: Weapon, n: number): Weapon =>
  n === 0 ? weapon : { ...weapon, attacks: plus(weapon.attacks, n) };

// ─── Auras ────────────────────────────────────────────────────────────────────────

export const HERO_AURA = 12;

/** Visible friendly units wholly within `range` of `source`, itself not included. */
export function friendsNear(
  scenario: Scenario,
  state: GameState,
  source: UnitState,
  range: number,
  filter: (unit: UnitState) => boolean,
): UnitState[] {
  return khazaliteUnits(scenario, state, source.owner).filter(
    (u) => u.id !== source.id && filter(u) && unitWhollyWithin(scenario, source, u, range),
  );
}

/**
 * `unit` is a visible friendly unit wholly within `range` of `source` (which covers itself).
 * Friendly units are always visible to each other (I75).
 */
export const underAura = (
  scenario: Scenario,
  source: UnitState,
  unit: UnitState,
  range: number,
): boolean =>
  unit.owner === source.owner &&
  isKhazalite(scenario, unit) &&
  unitWhollyWithin(scenario, source, unit, range);

let looking = false;

/**
 * `isUnitVisible`, for an aura or effect that is asked while a unit's grants are being worked out:
 * visibility reads grants itself (FLY), so the inner question answers no and changes nothing.
 */
export function visibleInAura(
  scenario: Scenario,
  state: GameState,
  source: UnitState,
  target: UnitState,
): boolean {
  if (looking) return false;
  looking = true;
  try {
    return isUnitVisible(scenario, state, source, target);
  } finally {
    looking = false;
  }
}

// ─── Grudge marks ─────────────────────────────────────────────────────────────────

export const LET_IT_BE_KNOWN_ID = '2e31-ed33-32fe-6155';
export const INDIFFERENT_ID = '86e3-0ff1-3da8-7602';

/** Gotrek (Indifferent and Pragmatic) cannot have grudge marks. */
export const canBeMarked = (scenario: Scenario, unit: UnitState): boolean =>
  isKhazalite(scenario, unit) && !abilitiesOf(scenario, unit).some((a) => a.id === INDIFFERENT_ID);

/** The marks a unit holds, without the temporary ones. */
export function heldMarks(unit: UnitState): number {
  const n = unit.ext?.[KHAZALITE_PACK_ID]?.['grudge'];
  return typeof n === 'number' ? n : 0;
}

/** Effects that change how many marks a unit counts as having, given those it already has. */
export type MarkEffect = (
  effect: ActiveEffect,
  unit: UnitState,
  marks: number,
  scenario: Scenario,
  state: GameState,
) => number;
export const MARK_EFFECTS = new Map<string, MarkEffect>();

/** How many grudge marks `unit` has now, with the temporary ones. */
export function grudgeMarks(scenario: Scenario, state: GameState, unit: UnitState): number {
  if (!canBeMarked(scenario, unit)) return 0;
  let marks = heldMarks(unit);
  for (const eff of effectsOnUnit(state, unit.id)) {
    const change = MARK_EFFECTS.get(eff.id);
    if (change) marks = change(eff, unit, marks, scenario, state);
  }
  return marks;
}

/** "While this unit has any grudge marks". */
export const isGrudging = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  grudgeMarks(scenario, state, unit) > 0;

export function giveMark(ctx: Ctx, unit: UnitState, source: string): boolean {
  if (unit.status !== 'battlefield' || !canBeMarked(ctx.scenario, unit)) return false;
  const st = unitPackState(unit, KHAZALITE_PACK_ID);
  const n = heldMarks(unit) + 1;
  st['grudge'] = n;
  note(ctx, `${source}: ${unit.name} is given a grudge mark (${n}).`);
  return true;
}

/** Removes 1 held mark; false when the unit holds none (a temporary mark cannot be removed). */
export function removeMark(ctx: Ctx, unit: UnitState, source: string): boolean {
  const n = heldMarks(unit);
  if (n <= 0) return false;
  unitPackState(unit, KHAZALITE_PACK_ID)['grudge'] = n - 1;
  note(ctx, `${source}: a grudge mark is removed from ${unit.name} (${n - 1} left).`);
  return true;
}

/** The units that can be given a mark, those with the fewest first. */
export function markable(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return khazaliteUnits(scenario, state, player)
    .filter((u) => canBeMarked(scenario, u))
    .sort((a, b) => heldMarks(a) - heldMarks(b));
}

// ─── Questions ────────────────────────────────────────────────────────────────────

export type Answer = (
  ctx: Ctx,
  player: PlayerId,
  ids: string[],
  data: Readonly<Record<string, unknown>>,
) => void;
export const ANSWERS = new Map<string, Answer>();

export type Question = Omit<PackChoiceFrame, 't' | 'packId' | 'player' | 'key'>;

export const ask = (ctx: Ctx, player: PlayerId, key: string, question: Question): void =>
  pushPackChoice(ctx, { packId: KHAZALITE_PACK_ID, player, key, ...question });

export const unitChoices = (units: readonly UnitState[]): { id: string; label: string }[] =>
  units.map((u) => ({ id: u.id, label: u.name }));

export const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((v) => String(v)) : [];

// ─── The table of activated abilities ─────────────────────────────────────────────

export interface Activated {
  id: string;
  name: string;
  phase: Phase;
  /** Whose turn: "Your", "Any" or "Enemy". */
  turn: 'your' | 'any' | 'enemy';
  /** Once per turn or battle for the army, or once per turn for each unit. */
  limit: 'armyTurn' | 'armyBattle' | 'unitTurn';
  /** Who may use it; the units whose warscroll or enhancement has the ability when unset. */
  users?: (scenario: Scenario, state: GameState, player: PlayerId) => UnitState[];
  can?: (scenario: Scenario, state: GameState, unit: UnitState) => boolean;
  /** Set when the ability picks 1 target as it is declared. */
  targets?: (scenario: Scenario, state: GameState, unit: UnitState) => UnitState[];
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

export const battleKey = (id: string): string => `army:${id}`;

export const usedThisBattle = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerBattle ?? []).includes(battleKey(id));

export function markUsedThisBattle(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), battleKey(id)];
}

export function limitReached(state: GameState, def: Activated, unit: UnitState): boolean {
  switch (def.limit) {
    case 'armyTurn':
      return (state.players[unit.owner].usedOncePerTurn ?? []).includes(def.id);
    case 'armyBattle':
      return usedThisBattle(state, unit.owner, def.id);
    case 'unitTurn':
      return (unit.abilitiesUsed ?? []).includes(def.id);
  }
}

export function markLimit(state: GameState, def: Activated, unit: UnitState): void {
  const p = state.players[unit.owner];
  if (def.limit === 'armyTurn') p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), def.id];
  else if (def.limit === 'armyBattle') markUsedThisBattle(state, unit.owner, def.id);
  else unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), def.id];
}

/** The abilities `player` can use in the current phase, each with its unit and its targets. */
export function usableNow(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): { def: Activated; unit: UnitState; targets: UnitState[] }[] {
  const mine = state.active === player;
  const out: { def: Activated; unit: UnitState; targets: UnitState[] }[] = [];
  for (const def of ACTIVATED) {
    if (def.phase !== state.phase) continue;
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

export const packOptions = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] =>
  usableNow(scenario, state, player).map(({ def, unit, targets }) => ({
    ability: 'pack',
    abilityId: def.id,
    name: def.name,
    unit: unit.id,
    cost: 0,
    ...(def.targets ? { targets: targets.map((t) => t.id) } : {}),
  }));

/** The options of one unit in its own phases (its combat abilities come before fighting starts). */
export function mainOptions(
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

// ─── Effects ──────────────────────────────────────────────────────────────────────

export const lay = (
  ctx: Ctx,
  source: UnitState,
  target: string,
  id: string,
  name: string,
  expires: ActiveEffect['expires'],
  data?: ActiveEffect['data'],
): void =>
  addEffect(ctx.s, {
    id,
    name,
    sourceUnit: source.id,
    targetUnit: target,
    owner: source.owner,
    expires,
    ...(data ? { data } : {}),
  });

/** "For the rest of the battle round": the engine has no such expiry, so the round is kept. */
export const layForRound = (
  ctx: Ctx,
  source: UnitState,
  target: string,
  id: string,
  name: string,
): void => lay(ctx, source, target, id, name, 'battle', { round: ctx.s.round });

/** Ends the effects laid for an earlier battle round. */
export function endRoundEffects(ctx: Ctx, player: PlayerId): void {
  if (!ctx.s.effects) return;
  ctx.s.effects = ctx.s.effects.filter(
    (e) =>
      e.owner !== player ||
      !ROUND_EFFECTS.has(e.id) ||
      Number(e.data?.['round'] ?? 0) === ctx.s.round,
  );
}
export const ROUND_EFFECTS = new Set<string>();

/** Returns slain models worth up to `health` in all to `unit`; how many came back. */
export function returnModels(ctx: Ctx, unit: UnitState, health: number): number {
  if (unit.status !== 'battlefield' || healingPrevented(ctx.s, unit, ctx.scenario)) return 0;
  const n = Math.floor(health / profileOf(ctx.scenario, unit).health);
  const slain = unit.models.flatMap((m, i) => (m.alive ? [] : [i])).slice(0, modelRoom(unit));
  let back = 0;
  for (const i of slain.slice(0, n)) {
    const at = returnPosition(ctx.scenario, ctx.s, unit, i);
    if (!at) break;
    Object.assign(unit.models[i]!, at, { alive: true });
    back++;
  }
  return back;
}

/** "Spend 1 rage dice. If your opponent's fury level is lower than yours, it increases by 1." */
export function spendRage(ctx: Ctx, player: PlayerId, name: string): void {
  const me = ctx.s.players[player];
  const them = ctx.s.players[opponent(player)];
  me.rageDice = Math.max(0, (me.rageDice ?? 0) - 1);
  if ((them.furyLevel ?? 0) < (me.furyLevel ?? 0)) {
    them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
    note(ctx, `${name} raises the opponent's fury level to ${them.furyLevel}.`);
  }
}

export const hasRage = (state: GameState, player: PlayerId): boolean =>
  (state.players[player].rageDice ?? 0) > 0;

// ─── What happened this turn ──────────────────────────────────────────────────────

/** The index of the first event of the current turn in `ctx.events` (0 if it began earlier). */
export function turnEventsFrom(ctx: Ctx): number {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    if (ctx.events[i]!.t === 'turnStart') return i + 1;
  }
  return 0;
}

export const addTo = (list: string[] | undefined, id: string): string[] =>
  list?.includes(id) ? list : [...(list ?? []), id];

/**
 * Records whom the army's attacks damaged and destroyed. Run after each action and at the end of
 * the turn, on the events of the current turn only (running it twice changes nothing).
 */
export function recordTurn(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const key = turnKey(s);
  const st = stateOf(s, player);
  const rec: TurnRecord =
    st.turn?.turn === key
      ? st.turn
      : { turn: key, shot: {}, fought: {}, own: {}, last: {}, destroyers: [] };
  st.turn = rec;
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t === 'attacks' && s.units[ev.attacker]?.owner === player) {
      if (s.units[ev.target]?.owner === player) continue;
      rec.last[ev.target] = ev.attacker;
      if (ev.damage <= 0) continue;
      const by = ev.mode === 'shoot' ? rec.shot : rec.fought;
      by[ev.attacker] = addTo(by[ev.attacker], ev.target);
      const used = profileOf(ctx.scenario, s.units[ev.attacker]!).weapons.find(
        (w) => w.name === ev.weapon,
      );
      if (used && !isCompanion(used)) {
        rec.own[ev.attacker] = addTo(rec.own[ev.attacker], ev.target);
      }
    } else if (ev.t === 'damage' && ev.destroyed && s.units[ev.unit]?.owner !== player) {
      const by = rec.last[ev.unit];
      const name = by ? s.units[by]?.name : undefined;
      if (by && name && (ev.source === `${name} (fight)` || ev.source === `${name} (shoot)`)) {
        rec.destroyers = addTo(rec.destroyers, by);
      }
    }
  }
}

export const thisTurn = (state: GameState, player: PlayerId): TurnRecord | undefined => {
  const rec = readState(state, player).turn;
  return rec?.turn === turnKey(state) ? rec : undefined;
};

/** Records the units that have used a Charge ability this battle round. */
export function recordCharges(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const units = unitsOf(s, player).filter((u) => u.charged || u.chargeDeclared);
  if (units.length === 0) return;
  const st = stateOf(s, player);
  let ids = st.charged?.round === s.round ? st.charged.ids : [];
  for (const u of units) ids = addTo(ids, u.id);
  st.charged = { round: s.round, ids };
}

export const chargedThisRound = (state: GameState, unit: UnitState): boolean => {
  if (unit.charged || unit.chargeDeclared) return true;
  const charged = readState(state, unit.owner).charged;
  return charged?.round === state.round && charged.ids.includes(unit.id);
};

// ─── Fight abilities ──────────────────────────────────────────────────────────────

/** Called once a friendly unit's Fight ability has been resolved, with the enemy models it slew. */
type FightDone = (ctx: Ctx, player: PlayerId, unit: UnitState, slew: number) => void;
export const FIGHT_DONE: FightDone[] = [];
/** Called once a friendly unit has been picked to fight, before its pile-in. */
export const FIGHT_DECLARED: ((ctx: Ctx, player: PlayerId, unit: UnitState) => void)[] = [];

export const frameOf = (frame: Frame, id: string): boolean => {
  const f = frame as { unit?: unknown; attacker?: unknown };
  return f.unit === id || f.attacker === id;
};

/**
 * Follows the army's Fight abilities: a fight begins with its `targets` frame and is over once
 * nothing on the stack is about the unit.
 */
export function watchFights(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const now = readState(s, player).fight;
  if (now) {
    const unit = s.units[now.unit]!;
    for (const ev of ctx.events) {
      if (ev.t !== 'damage' || ev.source !== `${unit.name} (fight)`) continue;
      if (s.units[ev.unit]?.owner !== player) now.slew += ev.slain;
    }
    if (s.stack.some((f) => frameOf(f, now.unit))) return;
    delete stateOf(s, player).fight;
    for (const done of FIGHT_DONE) done(ctx, player, unit, now.slew);
  }
  const next = s.stack.findLast(
    (f) => f.t === 'targets' && f.mode === 'fight' && s.units[f.unit]?.owner === player,
  );
  if (next?.t !== 'targets') return;
  stateOf(s, player).fight = { unit: next.unit, slew: 0 };
  for (const declared of FIGHT_DECLARED) declared(ctx, player, s.units[next.unit]!);
}

// ─── Standing effects ─────────────────────────────────────────────────────────────

/**
 * Passive abilities that reach units other than their own (an aura on control scores, weapons or
 * attacks) work through an effect of the whole army, laid at the start of the battle and never
 * removed; the ability's own `effect...` hooks decide whom it affects now.
 */
const STANDING: { id: string; name: string }[] = [];

export const armyTarget = (player: PlayerId): string => `${player}:khazalite-army`;

export function standing(id: string, name: string, hooks: Partial<AbilityDefinition>): void {
  passive(id, name, hooks);
  STANDING.push({ id, name });
}

/** Whether `player`'s army has the ability: a unit's warscroll or enhancement, or its formation. */
export const armyHas = (scenario: Scenario, player: PlayerId, id: string): boolean => {
  const army = scenario.armies[player];
  return (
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
  startOfRound: [layStanding, endRoundEffects],
  startOfTurn: [],
  endOfTurn: [],
  startOfPhase: [],
  afterAction: [recordTurn, recordCharges],
  afterActionChoices: [watchFights],
  turnEndChoices: [recordTurn],
};

const run =
  (hook: keyof typeof HOOKS): Hook =>
  (ctx, player) => {
    for (const fn of HOOKS[hook]) fn(ctx, player);
  };

export const KHAZALITE_HOLDS_EXTENSION: EngineExtension = {
  packId: KHAZALITE_PACK_ID,
  factions: [KHAZALITE_FACTION],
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
  useAbility: (ctx, action) =>
    useActivated(ctx, action.unit, action.abilityId, action.target ?? action.targets?.[0]),
  onChoice(ctx, frame, ids) {
    ANSWERS.get(frame.key)?.(ctx, frame.player, ids, frame.data ?? {});
  },
};

registerExtension(KHAZALITE_HOLDS_EXTENSION);
