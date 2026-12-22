/**
 * Khazalite Holds, from data/factions/khazalite-holds.json (tasks KH4 to KH8 in
 * docs/factions/khazalite-holds.md). Readings are I700 onward in docs/RULES-DECISIONS.md.
 *
 * Grudge marks are kept on each unit (`unit.ext['khazalite-holds'].grudge`); `grudgeMarks()` is
 * the one place that counts them, with the temporary marks of Let It Be Known! and Defend the
 * High Throne!.
 *
 * Most activated abilities are entries of one table (`activated`): who may use it, when, how
 * often, on which targets and what it does. The extension offers every entry of the table in the
 * window its timing names, so an ability is written in one place.
 *
 * KH4: the battle traits (Thorgrim's Beard!, Reclaim the Karaks, Let It Be Known!, Gazul,
 * Remember the Fallen! and the five Ancestral Vows) and the Magmic Battleforge.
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
import { illegal, rollD3 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage, modelRoom, returnPosition } from '../../engine/damage.js';
import {
  pushPackChoice,
  registerExtension,
  unitPackState,
  type EngineExtension,
} from '../../engine/extensions.js';
import { terrainFeatures, whollyWithinFeature } from '../../engine/overgrowth.js';
import {
  aliveCount,
  COMBAT_RANGE,
  enemiesInCombat,
  hasKeyword,
  inCombat,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitFootprints,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import { relocateGap } from '../../engine/relocate.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type {
  ActiveEffect,
  Decision,
  GameState,
  PackChoiceFrame,
  Phase,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import { pointInPolygon } from '../../geom/index.js';
import type { Weapon } from '../../data/profile.js';
import { activeObjectives } from '../core/objectives.js';
import { friendlyTerritories, unitContestsObjective } from '../core/tactics/shared.js';

export const KHAZALITE_PACK_ID = 'khazalite-holds';
export const KHAZALITE_FACTION = 'khazalite-holds';

const KHAZALITE = 'KHAZALITE HOLDS';
const KROMDRON = 'KROMDRON';
const GRIMMDRON = 'GRIMMDRON';
const DUARDIN = 'DUARDIN';
const VALAYAN = 'VALAYAN';
const INFANTRY = 'INFANTRY';
const HERO = 'HERO';

// ─── State ────────────────────────────────────────────────────────────────────────

/** What this army's units did to enemy units in one turn. */
interface TurnRecord {
  turn: string;
  /** Per attacking unit, the enemy units its shooting attacks allocated damage to. */
  shot: Record<string, string[]>;
  /** The same for its combat attacks. */
  fought: Record<string, string[]>;
  /** The unit whose attacks last hit each enemy unit, to know which one destroyed it. */
  last: Record<string, string>;
  /** Units whose attacks destroyed an enemy unit. */
  destroyers: string[];
}

interface KhazaliteState {
  turn?: TurnRecord;
  /** The units that have used a Charge ability this battle round. */
  charged?: { round: number; ids: string[] };
  /** The battle round in which an Ancestral Vow was last used. */
  vowRound?: number;
  /** Spending the Forge has been used: no Molten Blessing for the rest of the battle. */
  forgeSpent?: boolean;
}

const stateOf = (s: GameState, player: PlayerId): KhazaliteState => {
  const p = s.players[player];
  p.ext ??= {};
  return (p.ext[KHAZALITE_PACK_ID] ??= {}) as KhazaliteState;
};

const readState = (s: GameState, player: PlayerId): KhazaliteState =>
  (s.players[player].ext?.[KHAZALITE_PACK_ID] ?? {}) as KhazaliteState;

const turnKey = (s: GameState): string => `${s.round}:${s.active}`;

const note = (ctx: Ctx, text: string): void => {
  ctx.events.push({ t: 'note', text });
};

// ─── Who is who ───────────────────────────────────────────────────────────────────

/** A unit of an army: not faction terrain and not a manifestation. */
const isArmyUnit = (scenario: Scenario, unit: UnitState): boolean =>
  !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

/** A Khazalite Holds unit of the army (I702: not the Battleforge, not a manifestation). */
const isKhazalite = (scenario: Scenario, unit: UnitState): boolean =>
  isArmyUnit(scenario, unit) && hasKeyword(scenario, unit, KHAZALITE);

const has = (scenario: Scenario, unit: UnitState, ...keywords: string[]): boolean =>
  keywords.every((k) => hasKeyword(scenario, unit, k));

const isCompanion = (weapon: Weapon): boolean => weapon.abilities.some((a) => a.t === 'companion');

const withAbility = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  id: string,
): UnitState[] =>
  unitsOf(state, player).filter((u) => abilitiesOf(scenario, u).some((a) => a.id === id));

const isGeneral = (scenario: Scenario, unit: UnitState): boolean =>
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

const isWizard = (scenario: Scenario, unit: UnitState): boolean =>
  (profileOf(scenario, unit).wizard ?? 0) > 0;

const isPriest = (scenario: Scenario, unit: UnitState): boolean =>
  priestLevelOf(scenario, unit) > 0;

/** `weapon` with `n` more Attacks. */
const plusAttacks = (weapon: Weapon, n: number): Weapon =>
  n === 0 ? weapon : { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + n } };

// ─── Grudge marks ─────────────────────────────────────────────────────────────────

export const LET_IT_BE_KNOWN_ID = '2e31-ed33-32fe-6155';
export const INDIFFERENT_ID = '86e3-0ff1-3da8-7602';

/** Gotrek (Indifferent and Pragmatic) cannot have grudge marks. */
const canBeMarked = (scenario: Scenario, unit: UnitState): boolean =>
  isKhazalite(scenario, unit) && !abilitiesOf(scenario, unit).some((a) => a.id === INDIFFERENT_ID);

/** The marks a unit holds, without the temporary ones. */
export function heldMarks(unit: UnitState): number {
  const n = unit.ext?.[KHAZALITE_PACK_ID]?.['grudge'];
  return typeof n === 'number' ? n : 0;
}

/** Effects that change how many marks a unit counts as having, given those it already has. */
type MarkEffect = (
  effect: ActiveEffect,
  unit: UnitState,
  marks: number,
  scenario: Scenario,
  state: GameState,
) => number;
const MARK_EFFECTS = new Map<string, MarkEffect>();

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
function markable(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return khazaliteUnits(scenario, state, player)
    .filter((u) => canBeMarked(scenario, u))
    .sort((a, b) => heldMarks(a) - heldMarks(b));
}

// ─── Questions ────────────────────────────────────────────────────────────────────

type Answer = (
  ctx: Ctx,
  player: PlayerId,
  ids: string[],
  data: Readonly<Record<string, unknown>>,
) => void;
const ANSWERS = new Map<string, Answer>();

type Question = Omit<PackChoiceFrame, 't' | 'packId' | 'player' | 'key'>;

const ask = (ctx: Ctx, player: PlayerId, key: string, question: Question): void =>
  pushPackChoice(ctx, { packId: KHAZALITE_PACK_ID, player, key, ...question });

const unitChoices = (units: readonly UnitState[]): { id: string; label: string }[] =>
  units.map((u) => ({ id: u.id, label: u.name }));

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((v) => String(v)) : [];

// ─── The table of activated abilities ─────────────────────────────────────────────

interface Activated {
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

const ACTIVATED: Activated[] = [];

/** Registers an activated ability and offers it in the window its timing names. */
function activated(def: Activated, extra: Partial<AbilityDefinition> = {}): void {
  registerAbility({ id: def.id, name: def.name, kind: 'activated', bsdata: true, ...extra });
  ACTIVATED.push(def);
}

const passive = (id: string, name: string, extra: Partial<AbilityDefinition> = {}): void =>
  registerAbility({ id, name, kind: 'passive', bsdata: true, ...extra });

const battleKey = (id: string): string => `army:${id}`;

const usedThisBattle = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerBattle ?? []).includes(battleKey(id));

function markUsedThisBattle(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), battleKey(id)];
}

function limitReached(state: GameState, def: Activated, unit: UnitState): boolean {
  switch (def.limit) {
    case 'armyTurn':
      return (state.players[unit.owner].usedOncePerTurn ?? []).includes(def.id);
    case 'armyBattle':
      return usedThisBattle(state, unit.owner, def.id);
    case 'unitTurn':
      return (unit.abilitiesUsed ?? []).includes(def.id);
  }
}

function markLimit(state: GameState, def: Activated, unit: UnitState): void {
  const p = state.players[unit.owner];
  if (def.limit === 'armyTurn') p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), def.id];
  else if (def.limit === 'armyBattle') markUsedThisBattle(state, unit.owner, def.id);
  else unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), def.id];
}

/** The abilities `player` can use in the current phase, each with its unit and its targets. */
function usableNow(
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

// ─── Effects ──────────────────────────────────────────────────────────────────────

const lay = (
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
const layForRound = (ctx: Ctx, source: UnitState, target: string, id: string, name: string): void =>
  lay(ctx, source, target, id, name, 'battle', { round: ctx.s.round });

/** Ends the effects laid for an earlier battle round. */
function endRoundEffects(ctx: Ctx, player: PlayerId): void {
  if (!ctx.s.effects) return;
  ctx.s.effects = ctx.s.effects.filter(
    (e) =>
      e.owner !== player ||
      !ROUND_EFFECTS.has(e.id) ||
      Number(e.data?.['round'] ?? 0) === ctx.s.round,
  );
}
const ROUND_EFFECTS = new Set<string>();

/** Returns slain models worth up to `health` in all to `unit`; how many came back. */
export function returnModels(ctx: Ctx, unit: UnitState, health: number): number {
  if (unit.status !== 'battlefield' || healingPrevented(ctx.s, unit)) return 0;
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

// ─── What happened this turn ──────────────────────────────────────────────────────

/** The index of the first event of the current turn in `ctx.events` (0 if it began earlier). */
function turnEventsFrom(ctx: Ctx): number {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    if (ctx.events[i]!.t === 'turnStart') return i + 1;
  }
  return 0;
}

const addTo = (list: string[] | undefined, id: string): string[] =>
  list?.includes(id) ? list : [...(list ?? []), id];

/**
 * Records whom the army's attacks damaged and destroyed. Run after each action and at the end of
 * the turn, on the events of the current turn only (running it twice changes nothing).
 */
function recordTurn(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const key = turnKey(s);
  const st = stateOf(s, player);
  const rec: TurnRecord =
    st.turn?.turn === key ? st.turn : { turn: key, shot: {}, fought: {}, last: {}, destroyers: [] };
  st.turn = rec;
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t === 'attacks' && s.units[ev.attacker]?.owner === player) {
      if (s.units[ev.target]?.owner === player) continue;
      rec.last[ev.target] = ev.attacker;
      if (ev.damage <= 0) continue;
      const by = ev.mode === 'shoot' ? rec.shot : rec.fought;
      by[ev.attacker] = addTo(by[ev.attacker], ev.target);
    } else if (ev.t === 'damage' && ev.destroyed && s.units[ev.unit]?.owner !== player) {
      const by = rec.last[ev.unit];
      const name = by ? s.units[by]?.name : undefined;
      if (by && name && (ev.source === `${name} (fight)` || ev.source === `${name} (shoot)`)) {
        rec.destroyers = addTo(rec.destroyers, by);
      }
    }
  }
}

const thisTurn = (state: GameState, player: PlayerId): TurnRecord | undefined => {
  const rec = readState(state, player).turn;
  return rec?.turn === turnKey(state) ? rec : undefined;
};

/** Records the units that have used a Charge ability this battle round. */
function recordCharges(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const units = unitsOf(s, player).filter((u) => u.charged || u.chargeDeclared);
  if (units.length === 0) return;
  const st = stateOf(s, player);
  let ids = st.charged?.round === s.round ? st.charged.ids : [];
  for (const u of units) ids = addTo(ids, u.id);
  st.charged = { round: s.round, ids };
}

const chargedThisRound = (state: GameState, unit: UnitState): boolean => {
  if (unit.charged || unit.chargeDeclared) return true;
  const charged = readState(state, unit.owner).charged;
  return charged?.round === state.round && charged.ids.includes(unit.id);
};

// ─── KH4: Thorgrim's Beard! ───────────────────────────────────────────────────────

export const THORGRIMS_BEARD_ID = '4c4e-8d84-3e9a-b039';
const GRUDGE_KEY = 'khGrudge';
const GRUDGE_GENERAL_KEY = 'khGrudgeGeneral';
const MAX_GRUDGES = 3;

passive(THORGRIMS_BEARD_ID, "Thorgrim's Beard! There Are Grudges to Be Settled!");

type Grudge = 'destroyed' | 'contest' | 'charge' | 'general';
const GRUDGE_TEXT: Record<Grudge, string> = {
  destroyed: 'A friendly unit was destroyed this turn.',
  contest: 'A Kromdron unit is contesting an objective that an enemy unit also contests.',
  charge: 'A Grimmdron unit charged this turn, is in combat and did not destroy an enemy unit.',
  general: 'Your general was damaged this turn. Your general cannot be given this mark.',
};

const destroyedThisTurn = (state: GameState, player: PlayerId): UnitState[] =>
  (state.unitsDestroyedThisTurn ?? [])
    .filter((d) => d.owner === player)
    .flatMap((d) => (state.units[d.id] ? [state.units[d.id]!] : []));

/** The grudges of Thorgrim's Beard! that apply at the end of this turn. */
export function grudgesMet(scenario: Scenario, state: GameState, player: PlayerId): Grudge[] {
  const out: Grudge[] = [];
  const units = khazaliteUnits(scenario, state, player);
  if (destroyedThisTurn(state, player).some((u) => isKhazalite(scenario, u))) out.push('destroyed');
  const foes = unitsOf(state, opponent(player));
  const kromdron = units.filter((u) => has(scenario, u, KROMDRON));
  if (
    activeObjectives(scenario, state).some(
      (o) =>
        kromdron.some((u) => unitContestsObjective(scenario, u, o)) &&
        foes.some((e) => unitContestsObjective(scenario, e, o)),
    )
  ) {
    out.push('contest');
  }
  const destroyers = thisTurn(state, player)?.destroyers ?? [];
  if (
    units.some(
      (u) =>
        has(scenario, u, GRIMMDRON) &&
        u.charged &&
        inCombat(scenario, state, u) &&
        !destroyers.includes(u.id),
    )
  ) {
    out.push('charge');
  }
  if (units.some((u) => isGeneral(scenario, u) && (state.damagedInPhases?.[u.id] ?? []).length > 0))
    out.push('general');
  return out;
}

/** Asks for the first grudge of `queue` that has a unit to mark, up to 3 marks in all. */
function askGrudge(ctx: Ctx, player: PlayerId, queue: readonly string[], given: number): void {
  if (given >= MAX_GRUDGES) return;
  for (let i = 0; i < queue.length; i++) {
    const grudge = queue[i] as Grudge;
    const units = markable(ctx.scenario, ctx.s, player).filter(
      (u) => grudge !== 'general' || !isGeneral(ctx.scenario, u),
    );
    if (units.length === 0) continue;
    ask(ctx, player, GRUDGE_KEY, {
      title: "Thorgrim's Beard! There Are Grudges to Be Settled!",
      prompt: `${GRUDGE_TEXT[grudge]} Pick a friendly unit to give 1 grudge mark.`,
      options: unitChoices(units),
      min: 0,
      max: 1,
      units: true,
      defaults: [units[0]!.id],
      data: { queue: queue.slice(i + 1), given },
    });
    return;
  }
}

ANSWERS.set(GRUDGE_KEY, (ctx, player, ids, data) => {
  const unit = ids[0] ? ctx.s.units[ids[0]] : undefined;
  const marked = !!unit && giveMark(ctx, unit, "Thorgrim's Beard!");
  askGrudge(ctx, player, strings(data['queue']), Number(data['given'] ?? 0) + (marked ? 1 : 0));
});

ANSWERS.set(GRUDGE_GENERAL_KEY, (ctx, _player, ids) => {
  for (const id of ids) giveMark(ctx, ctx.s.units[id]!, "Thorgrim's Beard!");
});

/** Thorgrim's Beard!, End of Any Turn. */
function settleGrudges(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!destroyedThisTurn(s, player).some((u) => isGeneral(scenario, u))) {
    askGrudge(ctx, player, grudgesMet(scenario, s, player), 0);
    return;
  }
  const units = markable(scenario, s, player);
  if (units.length === 0) return;
  ask(ctx, player, GRUDGE_GENERAL_KEY, {
    title: "Thorgrim's Beard! There Are Grudges to Be Settled!",
    prompt: `Your general was destroyed this turn. Give up to ${MAX_GRUDGES} friendly units 1 grudge mark each.`,
    options: unitChoices(units),
    min: 0,
    max: Math.min(MAX_GRUDGES, units.length),
    units: true,
    defaults: units.slice(0, MAX_GRUDGES).map((u) => u.id),
  });
}

// ─── KH4: Reclaim the Karaks ──────────────────────────────────────────────────────

export const RECLAIM_THE_KARAKS_ID = 'eca0-ee4f-0567-6047';
const RECLAIM_KEY = 'khReclaim';

passive(RECLAIM_THE_KARAKS_ID, 'Reclaim the Karaks');

/** Objectives whose marker stands in `player`'s territory that the opponent has just taken. */
function objectivesLost(ctx: Ctx, player: PlayerId): number {
  const mine = friendlyTerritories(ctx.scenario, player);
  return ctx.events.filter((ev) => {
    if (ev.t !== 'objective' || ev.controller !== opponent(player)) return false;
    const o = ctx.scenario.battlefield.objectives.find((x) => x.id === ev.objective);
    return !!o && mine.some((poly) => pointInPolygon([o.x, o.y], poly));
  }).length;
}

function askReclaim(ctx: Ctx, player: PlayerId): void {
  const lost = objectivesLost(ctx, player);
  const units = markable(ctx.scenario, ctx.s, player);
  if (units.length === 0) return;
  for (let i = 0; i < lost; i++) {
    ask(ctx, player, RECLAIM_KEY, {
      title: 'Reclaim the Karaks',
      prompt:
        'Your opponent has gained control of an objective in your territory. Pick a friendly unit to give 1 grudge mark.',
      options: unitChoices(units),
      min: 0,
      max: 1,
      units: true,
      defaults: [units[0]!.id],
    });
  }
}

ANSWERS.set(RECLAIM_KEY, (ctx, _player, ids) => {
  if (ids[0]) giveMark(ctx, ctx.s.units[ids[0]]!, 'Reclaim the Karaks');
});

/** A unit that has resolved a Retreat ability loses 1 grudge mark. */
function shameRetreats(ctx: Ctx, player: PlayerId): void {
  for (const ev of ctx.events) {
    if (ev.t !== 'moved' || ev.kind !== 'retreat') continue;
    const unit = ctx.s.units[ev.unit];
    if (unit?.owner === player) removeMark(ctx, unit, 'Reclaim the Karaks');
  }
}

// ─── KH4: Let It Be Known! ────────────────────────────────────────────────────────

const HERO_AURA = 12;

/** Visible friendly units wholly within `range` of `source`, itself not included. */
function friendsNear(
  scenario: Scenario,
  state: GameState,
  source: UnitState,
  range: number,
  filter: (unit: UnitState) => boolean,
): UnitState[] {
  return khazaliteUnits(scenario, state, source.owner).filter(
    (u) =>
      u.id !== source.id &&
      filter(u) &&
      unitWhollyWithin(scenario, source, u, range) &&
      isUnitVisible(scenario, state, source, u),
  );
}

activated({
  id: LET_IT_BE_KNOWN_ID,
  name: 'Let It Be Known!',
  phase: 'hero',
  turn: 'your',
  limit: 'armyTurn',
  users: (sc, s, player) => khazaliteUnits(sc, s, player).filter((u) => has(sc, u, HERO)),
  targets: (sc, s, unit) =>
    friendsNear(sc, s, unit, HERO_AURA, (u) => !has(sc, u, HERO) && canBeMarked(sc, u)),
  use: (ctx, unit, target) => {
    lay(ctx, unit, target.id, LET_IT_BE_KNOWN_ID, 'Let It Be Known!', 'startOfNextTurn');
    note(ctx, `Let It Be Known!: ${target.name} has 1 additional grudge mark.`);
  },
});
MARK_EFFECTS.set(LET_IT_BE_KNOWN_ID, (_eff, _unit, marks) => marks + 1);

// ─── KH4: Gazul, Remember the Fallen! ─────────────────────────────────────────────

export const GAZUL_ID = '7cb1-188a-3fcf-6773';

/** At least half the unit's models have been slain (and not returned). */
export const halfSlain = (unit: UnitState): boolean =>
  aliveCount(unit) * 2 <= unit.models.length && aliveCount(unit) > 0;

passive(GAZUL_ID, 'Gazul, Remember the Fallen!', {
  battleTraitWeaponFor: (unit, weapon, scenario) =>
    weapon.kind === 'melee' &&
    !isCompanion(weapon) &&
    halfSlain(unit) &&
    isKhazalite(scenario, unit) &&
    has(scenario, unit, DUARDIN)
      ? plusAttacks(weapon, 1)
      : weapon,
});

// ─── KH4: the Ancestral Vows ──────────────────────────────────────────────────────

export const HONOUR_VALAYA_ID = '817a-ee17-bcf0-5b1f';
export const INGHILDE_ID = 'b00a-6300-1e23-37b6';
export const STAND_FIRM_ID = '436b-d392-63ba-fc0a';
export const GRIMNIRS_WRATH_ID = '0142-f4f3-fe72-1c97';
export const GROMBRINDAL_ID = 'b976-01d8-5b6e-a613';

const VOW_TARGETS = 3;
const VOW_WARD = 4;
const VOW_WARD_RANGE = 12;
const INGHILDE_RANGE = 6;
const INGHILDE_TOGETHER = 3;
const VOW_KEY = 'khVow';
const VALAYA_TARGET_KEY = 'khValayaTarget';
const VALAYA_HEAL_KEY = 'khValayaHeal';
const INGHILDE_UNIT_KEY = 'khInghildeUnit';
const INGHILDE_HERO_KEY = 'khInghildeHero';

/** Whom the vows affect: friendly Duardin Khazalite Holds units, never Gotrek (I704). */
const vowTargets = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  khazaliteUnits(scenario, state, player).filter(
    (u) => has(scenario, u, DUARDIN) && canBeMarked(scenario, u),
  );

const blessable = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  vowTargets(scenario, state, player).filter((u) => inCombat(scenario, state, u));

function vow(
  id: string,
  name: string,
  can: (scenario: Scenario, state: GameState, player: PlayerId) => boolean,
  use: (ctx: Ctx, unit: UnitState) => void,
  extra: Partial<AbilityDefinition> = {},
): void {
  activated(
    {
      id,
      name,
      phase: 'hero',
      turn: 'any',
      limit: 'armyBattle',
      users: (sc, s, player) => {
        const user = armyUser(sc, s, player);
        return user ? [user] : [];
      },
      can: (sc, s, unit) => readState(s, unit.owner).vowRound !== s.round && can(sc, s, unit.owner),
      use: (ctx, unit) => {
        stateOf(ctx.s, unit.owner).vowRound = ctx.s.round;
        use(ctx, unit);
      },
    },
    extra,
  );
}

/** "Pick up to 3 friendly Duardin Khazalite Holds units" for the vow `id`. */
function askVowTargets(
  ctx: Ctx,
  user: UnitState,
  id: string,
  name: string,
  prompt: string,
  units: UnitState[],
): void {
  ask(ctx, user.owner, VOW_KEY, {
    title: name,
    prompt,
    options: unitChoices(units),
    min: 1,
    max: Math.min(VOW_TARGETS, units.length),
    units: true,
    defaults: units.slice(0, VOW_TARGETS).map((u) => u.id),
    data: { vow: id, user: user.id },
  });
}

ANSWERS.set(VOW_KEY, (ctx, player, ids, data) => {
  const id = String(data['vow']);
  const user = ctx.s.units[String(data['user'])]!;
  if (id === HONOUR_VALAYA_ID) {
    nextBlessing(ctx, player, ids);
    return;
  }
  const name = ACTIVATED.find((d) => d.id === id)!.name;
  for (const target of ids) layForRound(ctx, user, target, id, name);
  note(ctx, `${name} ${ids.map((t) => ctx.s.units[t]!.name).join(', ')}.`);
});

// We Honour Valaya!: each blessed unit in turn picks its enemy, rolls and heals (I705).

vow(
  HONOUR_VALAYA_ID,
  'We Honour Valaya!',
  (sc, s, player) => blessable(sc, s, player).length > 0,
  (ctx, unit) =>
    askVowTargets(
      ctx,
      unit,
      HONOUR_VALAYA_ID,
      'We Honour Valaya!',
      'Pick up to 3 friendly units in combat. Each inflicts D3 mortal damage (3 for Valayan units) on an enemy unit in combat with it, then heals or returns that much Health.',
      blessable(ctx.scenario, ctx.s, unit.owner),
    ),
);

function nextBlessing(ctx: Ctx, player: PlayerId, queue: readonly string[]): void {
  for (let i = 0; i < queue.length; i++) {
    const unit = ctx.s.units[queue[i]!];
    if (!unit || unit.status !== 'battlefield') continue;
    const foes = enemiesInCombat(ctx.scenario, ctx.s, unit);
    if (foes.length === 0) continue;
    const rest = queue.slice(i + 1);
    if (foes.length === 1) {
      if (!bless(ctx, player, unit, foes[0]!, rest)) return;
      continue;
    }
    ask(ctx, player, VALAYA_TARGET_KEY, {
      title: 'We Honour Valaya!',
      prompt: `Pick an enemy unit in combat with ${unit.name}.`,
      options: unitChoices(foes),
      min: 1,
      max: 1,
      units: true,
      defaults: [foes[0]!.id],
      data: { unit: unit.id, queue: [...rest] },
    });
    return;
  }
}

ANSWERS.set(VALAYA_TARGET_KEY, (ctx, player, ids, data) => {
  const queue = strings(data['queue']);
  const unit = ctx.s.units[String(data['unit'])]!;
  if (bless(ctx, player, unit, ctx.s.units[ids[0]!]!, queue)) nextBlessing(ctx, player, queue);
});

/** Rolls for one blessed unit. False when it asks whether to heal or return models. */
function bless(
  ctx: Ctx,
  player: PlayerId,
  unit: UnitState,
  foe: UnitState,
  rest: readonly string[],
): boolean {
  const { scenario } = ctx;
  const value = has(scenario, unit, VALAYAN)
    ? 3
    : rollD3(ctx, player, `We Honour Valaya! (${unit.name})`);
  inflictMortalDamage(ctx, foe, value, 'We Honour Valaya!');
  const health = profileOf(scenario, unit).health;
  const canReturn = modelRoom(unit) > 0 && health <= value;
  const canHeal = unit.damage > 0;
  if (canReturn && canHeal) {
    ask(ctx, player, VALAYA_HEAL_KEY, {
      title: 'We Honour Valaya!',
      prompt: `${unit.name}: heal ${value} damage points, or return slain models worth up to ${value} Health.`,
      options: [
        { id: 'return', label: `Return ${Math.floor(value / health)} slain model(s)` },
        { id: 'heal', label: `Heal ${value}` },
      ],
      min: 1,
      max: 1,
      defaults: ['return'],
      data: { unit: unit.id, value, queue: [...rest] },
    });
    return false;
  }
  if (canReturn) blessReturn(ctx, unit, value);
  else if (canHeal) healUnit(ctx, unit, value, 'We Honour Valaya!');
  return true;
}

function blessReturn(ctx: Ctx, unit: UnitState, value: number): void {
  const n = returnModels(ctx, unit, value);
  note(ctx, `We Honour Valaya!: ${n} slain model(s) return to ${unit.name}.`);
}

ANSWERS.set(VALAYA_HEAL_KEY, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const value = Number(data['value']);
  if (ids[0] === 'return') blessReturn(ctx, unit, value);
  else healUnit(ctx, unit, value, 'We Honour Valaya!');
  nextBlessing(ctx, player, strings(data['queue']));
});

// Inghilde, Our Light in the Darkness: 1 unit and 1 Hero by the same terrain feature (I706).

/** The terrain features `unit` is wholly within 6" of. */
const featuresNear = (scenario: Scenario, state: GameState, unit: UnitState): string[] =>
  terrainFeatures(scenario, state)
    .filter((f) => whollyWithinFeature(scenario, f, unitFootprints(scenario, unit), INGHILDE_RANGE))
    .map((f) => f.id);

const inghildeUnits = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  hero: boolean,
): UnitState[] =>
  khazaliteUnits(scenario, state, player).filter(
    (u) =>
      canBeMarked(scenario, u) &&
      has(scenario, u, INFANTRY) &&
      has(scenario, u, HERO) === hero &&
      !inCombat(scenario, state, u) &&
      featuresNear(scenario, state, u).length > 0,
  );

vow(
  INGHILDE_ID,
  'Inghilde, Our Light in the Darkness',
  (sc, s, player) =>
    inghildeUnits(sc, s, player, false).length > 0 || inghildeUnits(sc, s, player, true).length > 0,
  (ctx, unit) => {
    const units = inghildeUnits(ctx.scenario, ctx.s, unit.owner, false);
    if (units.length === 0) {
      askInghildeHero(ctx, unit.owner, undefined);
      return;
    }
    ask(ctx, unit.owner, INGHILDE_UNIT_KEY, {
      title: 'Inghilde, Our Light in the Darkness',
      prompt:
        'Pick a friendly Infantry unit to set up again wholly within 6" of a terrain feature and more than 9" from all enemy units, or none to pick only a Hero.',
      options: unitChoices(units),
      min: 0,
      max: 1,
      units: true,
      defaults: [units[0]!.id],
    });
  },
);

function askInghildeHero(ctx: Ctx, player: PlayerId, unit: UnitState | undefined): void {
  const { scenario, s } = ctx;
  const near = unit && featuresNear(scenario, s, unit);
  const heroes = inghildeUnits(scenario, s, player, true).filter(
    (h) => !near || featuresNear(scenario, s, h).some((f) => near.includes(f)),
  );
  if (heroes.length === 0) {
    if (unit) moveByInghilde(ctx, [unit]);
    return;
  }
  ask(ctx, player, INGHILDE_HERO_KEY, {
    title: 'Inghilde, Our Light in the Darkness',
    prompt: unit
      ? `Pick an Infantry Hero by the same terrain feature to be set up within 3" of ${unit.name}, or none.`
      : 'Pick an Infantry Hero to set up again wholly within 6" of a terrain feature and more than 9" from all enemy units.',
    options: unitChoices(heroes),
    min: unit ? 0 : 1,
    max: 1,
    units: true,
    defaults: unit ? [] : [heroes[0]!.id],
    data: { unit: unit?.id ?? '' },
  });
}

ANSWERS.set(INGHILDE_UNIT_KEY, (ctx, player, ids) =>
  askInghildeHero(ctx, player, ids[0] ? ctx.s.units[ids[0]] : undefined),
);
ANSWERS.set(INGHILDE_HERO_KEY, (ctx, _player, ids, data) => {
  const picked = [String(data['unit'] ?? ''), ids[0] ?? ''].flatMap((id) =>
    ctx.s.units[id] ? [ctx.s.units[id]!] : [],
  );
  moveByInghilde(ctx, picked);
});

/** The first unit is set up, then the second within 3" of it. */
function moveByInghilde(ctx: Ctx, units: UnitState[]): void {
  units
    .map((unit, i) => ({ unit, first: i > 0 ? units[0] : undefined }))
    .reverse()
    .forEach(({ unit, first }) =>
      ctx.s.stack.push({
        t: 'place',
        unit: unit.id,
        reason: 'relocate',
        allowance: 0,
        dice: [],
        minEnemyGap: relocateGap('frosts'),
        relocate: {
          kind: 'frosts',
          reach: INGHILDE_RANGE,
          ...(first ? { near: { unit: first.id, range: INGHILDE_TOGETHER } } : {}),
        },
      }),
    );
}

vow(
  STAND_FIRM_ID,
  'By Grungni, Stand Firm!',
  (sc, s, player) => vowTargets(sc, s, player).length > 0,
  (ctx, unit) =>
    askVowTargets(
      ctx,
      unit,
      STAND_FIRM_ID,
      'By Grungni, Stand Firm!',
      'Pick up to 3 friendly units. For the rest of the battle round, until the unit uses a Charge ability, subtract 1 from the Rend of melee weapons that target it. It does nothing for a unit that has already charged this battle round.',
      vowTargets(ctx.scenario, ctx.s, unit.owner),
    ),
  {
    effectModifiers: (eff, sit, _scenario, state) =>
      sit.target.id === eff.targetUnit &&
      sit.mode === 'fight' &&
      !chargedThisRound(state, sit.target)
        ? [{ stat: 'rend', value: -1, source: 'By Grungni, Stand Firm!' }]
        : [],
  },
);
ROUND_EFFECTS.add(STAND_FIRM_ID);

vow(
  GRIMNIRS_WRATH_ID,
  "Grimnir's Wrath Will Burn Bright!",
  (sc, s, player) => vowTargets(sc, s, player).length > 0,
  (ctx, unit) =>
    askVowTargets(
      ctx,
      unit,
      GRIMNIRS_WRATH_ID,
      "Grimnir's Wrath Will Burn Bright!",
      'Pick up to 3 friendly units. For the rest of the battle round, add 1 to wound rolls for their combat attacks, and Grimmdron Infantry among them have Strike-first in a turn in which they charged.',
      vowTargets(ctx.scenario, ctx.s, unit.owner),
    ),
  {
    effectModifiers: (eff, sit) =>
      sit.attacker.id === eff.targetUnit && sit.mode === 'fight'
        ? [{ stat: 'wound', value: 1, source: "Grimnir's Wrath Will Burn Bright!" }]
        : [],
    effectGrants: (_eff, unit, scenario) =>
      unit.charged && has(scenario, unit, INFANTRY, GRIMMDRON)
        ? { keywords: ['STRIKE-FIRST'] }
        : {},
  },
);
ROUND_EFFECTS.add(GRIMNIRS_WRATH_ID);

vow(
  GROMBRINDAL_ID,
  'Enlighten Us with Your Wisdom, Grombrindal!',
  () => true,
  (ctx, unit) => {
    layForRound(
      ctx,
      unit,
      `${unit.owner}:khazalite-army`,
      GROMBRINDAL_ID,
      'Enlighten Us with Your Wisdom, Grombrindal!',
    );
    note(
      ctx,
      'Enlighten Us with Your Wisdom, Grombrindal!: +1 to casting and chanting rolls, and Ward (4+) against magic near a Wizard or Priest, for the rest of the battle round.',
    );
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) => {
      if (unit.owner !== eff.owner || !canBeMarked(scenario, unit)) return {};
      const warded = khazaliteUnits(scenario, state, unit.owner).some(
        (u) =>
          (isWizard(scenario, u) || isPriest(scenario, u)) &&
          unitWhollyWithin(scenario, u, unit, VOW_WARD_RANGE),
      );
      return { castingBonus: 1, ...(warded ? { magicWard: VOW_WARD } : {}) };
    },
  },
);
ROUND_EFFECTS.add(GROMBRINDAL_ID);

// ─── KH4: the Magmic Battleforge ──────────────────────────────────────────────────

export const SPENDING_THE_FORGE_ID = '1942-0170-ec96-0dfa';
export const MOLTEN_BLESSING_ID = '0358-d77b-3beb-2f85';
const MOLTEN_KEY = 'khMolten';

/** Friendly Grimmdron Priests within the Battleforge's combat range. */
export const forgePriests = (scenario: Scenario, state: GameState, forge: UnitState): UnitState[] =>
  khazaliteUnits(scenario, state, forge.owner).filter(
    (u) =>
      has(scenario, u, GRIMMDRON) &&
      isPriest(scenario, u) &&
      unitsWithin(scenario, forge, u, COMBAT_RANGE),
  );

activated({
  id: SPENDING_THE_FORGE_ID,
  name: 'Spending the Forge',
  phase: 'hero',
  turn: 'your',
  limit: 'armyBattle',
  targets: forgePriests,
  use: (ctx, forge, priest) => {
    stateOf(ctx.s, forge.owner).forgeSpent = true;
    note(ctx, `Spending the Forge: ${priest.name} expends the power of ${forge.name}.`);
    for (const unit of khazaliteUnits(ctx.scenario, ctx.s, forge.owner)) {
      if (!has(ctx.scenario, unit, GRIMMDRON) || unit.damage <= 0) continue;
      const value = rollD3(ctx, unit.owner, `Spending the Forge (${unit.name})`);
      healUnit(ctx, unit, value, 'Spending the Forge');
    }
  },
});

registerAbility({
  id: MOLTEN_BLESSING_ID,
  name: 'Molten Blessing',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ chantingBonus: 1 }),
  effectUnbindsAsWizard: true,
});

/** Molten Blessing, Start of Any Turn. */
function askMolten(ctx: Ctx, player: PlayerId): void {
  if (readState(ctx.s, player).forgeSpent) return;
  for (const forge of withAbility(ctx.scenario, ctx.s, player, MOLTEN_BLESSING_ID)) {
    const priests = forgePriests(ctx.scenario, ctx.s, forge);
    if (priests.length === 0) continue;
    ask(ctx, player, MOLTEN_KEY, {
      title: 'Molten Blessing',
      prompt:
        'Pick a Grimmdron Priest beside the Battleforge: this turn it adds 1 to chanting rolls and can unbind as a Wizard (1).',
      options: unitChoices(priests),
      min: 0,
      max: 1,
      units: true,
      defaults: [priests[0]!.id],
      data: { forge: forge.id },
    });
  }
}

ANSWERS.set(MOLTEN_KEY, (ctx, _player, ids, data) => {
  const forge = ctx.s.units[String(data['forge'])];
  if (!ids[0] || !forge) return;
  lay(ctx, forge, ids[0], MOLTEN_BLESSING_ID, 'Molten Blessing', 'turn');
  note(ctx, `Molten Blessing: ${ctx.s.units[ids[0]]!.name} is blessed this turn.`);
});

// ─── The extension ────────────────────────────────────────────────────────────────

export const KHAZALITE_HOLDS_EXTENSION: EngineExtension = {
  packId: KHAZALITE_PACK_ID,
  factions: [KHAZALITE_FACTION],
  initArmy() {
    return {};
  },
  startOfRound(ctx, player) {
    endRoundEffects(ctx, player);
  },
  startOfTurn(ctx, player) {
    askMolten(ctx, player);
  },
  afterAction(ctx, player) {
    recordTurn(ctx, player);
    recordCharges(ctx, player);
    shameRetreats(ctx, player);
  },
  afterActionChoices(ctx, player) {
    askReclaim(ctx, player);
  },
  turnEndChoices(ctx, player) {
    recordTurn(ctx, player);
    settleGrudges(ctx, player);
  },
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
