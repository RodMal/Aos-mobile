/**
 * The core of the Idoneth Deepkin rules: the state of the army, the tides and the shots followed to
 * their end. The shared machinery (questions, activated abilities, fights followed, standing
 * effects) is `factionCore.ts`; the abilities are in `idoneth.ts` (Tides of Death, Gloomtide
 * Shipwreck, formations and enhancements), `idonethHeroes.ts`, `idonethUnits.ts` and
 * `idonethLores.ts`. Readings are I975 onward (`docs/factions/idoneth-deepkin.md`).
 */
import type { Ctx } from '../../engine/ctx.js';
import { enemiesWithin, unitsWithin } from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { createFactionCore, type CoreState } from './factionCore.js';
import { addTo, frameOf, has, isGeneral, turnKey } from './khazaliteCore.js';
import { byPoints } from './nighthaunt.js';

export const IDONETH_PACK_ID = 'idoneth-deepkin';
export const IDONETH_FACTION = 'idoneth-deepkin';
export const IDONETH = 'IDONETH DEEPKIN';
export const AKHELIAN = 'AKHELIAN';
export const NAMARTI = 'NAMARTI';
export const ISHARANN = 'ISHARANN';

/** One Shoot ability of a friendly unit, followed until it is resolved. */
export interface ShotRecord {
  unit: string;
  /** The enemy units its attacks targeted. */
  targets: string[];
  /** The enemy models its attacks slew. */
  slain: number;
}

/** A unit that attacks straight after another has (Twin Tides, Thrallmaster). */
export interface FollowUp {
  after: string;
  next: string;
  by: 'twinTides' | 'thrallmaster';
  /** Twin Tides: the only enemy units the second unit's combat attacks can target. */
  only?: string[];
}

export interface IdonethState extends CoreState {
  /** The TIDAL abilities used, one a battle round, each with the turn it was used in. */
  tides?: { round: number; id: string; turn: string }[];
  /** The deployment phase abilities have been asked about. */
  deployed?: boolean;
  shot?: ShotRecord;
  follow?: FollowUp[];
  /** Lotann's soul-quota tokens. */
  souls?: number;
  /** The units a Lurelight picked, in `turn`. */
  lured?: { turn: string; units: string[] };
  /** The enemy units that had models slain in `turn` (Bloodthirsty Predators). */
  bloodied?: { turn: string; units: string[] };
}

const core = createFactionCore<IdonethState>({
  packId: IDONETH_PACK_ID,
  faction: IDONETH_FACTION,
  keyword: IDONETH,
});

export const {
  stateOf,
  readState,
  isOurs: isIdoneth,
  ourUnits: idonethUnits,
  inAura,
  auraUnits,
  ANSWERS,
  ask,
  askUnits,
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
  extension: IDONETH_EXTENSION,
} = core;

// ─── Who is who ───────────────────────────────────────────────────────────────────

/** The unit the army's own abilities are used through: its general, else its first unit. */
export function tideCaller(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  const units = idonethUnits(scenario, state, player);
  return units.find((u) => isGeneral(scenario, u)) ?? units[0];
}

/** Friendly Idoneth Deepkin units with `keyword` on the battlefield. */
export const idonethWith = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  keyword: string,
): UnitState[] => idonethUnits(scenario, state, player).filter((u) => has(scenario, u, keyword));

/** Visible enemy units within `range` of `unit`, the most points first. */
export const visibleFoes = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
): UnitState[] =>
  byPoints(
    scenario,
    enemiesWithin(scenario, state, unit, range).filter((e) =>
      isUnitVisible(scenario, state, unit, e),
    ),
  );

/** Enemy units within 1" of `unit`, which charged this phase, the most points first. */
export const chargedInto = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  unit.charged ? byPoints(scenario, enemiesWithin(scenario, state, unit, 1)) : [];

/** Whether another friendly unit with `keyword` is within `range` of `unit`. */
export const hasFriendNear = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  keyword: string,
  range: number,
): boolean =>
  idonethWith(scenario, state, unit.owner, keyword).some(
    (u) => u.id !== unit.id && unitsWithin(scenario, u, unit, range),
  );

// ─── Tides of Death ───────────────────────────────────────────────────────────────

/** The TIDAL ability `player` used in battle round `round`, if any. */
export const tideOf = (state: GameState, player: PlayerId, round: number): string | undefined =>
  readState(state, player).tides?.find((t) => t.round === round)?.id;

/** Whether the TIDAL ability `id` was used this battle round. */
export const tideNow = (state: GameState, player: PlayerId, id: string): boolean =>
  tideOf(state, player, state.round) === id;

/** Whether the TIDAL ability `id` was used this turn. */
export const tideThisTurn = (state: GameState, player: PlayerId, id: string): boolean =>
  (readState(state, player).tides ?? []).some((t) => t.id === id && t.turn === turnKey(state));

// ─── Shoot abilities ──────────────────────────────────────────────────────────────

/** Called once a friendly unit's Shoot ability has been resolved. */
export const SHOT_DONE: ((
  ctx: Ctx,
  player: PlayerId,
  unit: UnitState,
  shot: ShotRecord,
) => void)[] = [];

/** Follows the army's Shoot abilities, from their first attacks until nothing is left to resolve. */
HOOKS.afterActionChoices.push((ctx, player) => {
  const { s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t === 'attacks' && ev.mode === 'shoot') {
      const unit = s.units[ev.attacker];
      if (unit?.owner !== player || unit.isManifestation) continue;
      const st = stateOf(s, player);
      if (st.shot?.unit !== unit.id) st.shot = { unit: unit.id, targets: [], slain: 0 };
      st.shot.targets = addTo(st.shot.targets, ev.target);
    } else if (ev.t === 'damage') {
      const { shot } = readState(s, player);
      if (!shot || ev.source !== `${s.units[shot.unit]!.name} (shoot)`) continue;
      if (s.units[ev.unit]?.owner !== player) shot.slain += ev.slain;
    }
  }
  const { shot } = readState(s, player);
  if (!shot || s.stack.some((f) => frameOf(f, shot.unit))) return;
  delete stateOf(s, player).shot;
  for (const done of SHOT_DONE) done(ctx, player, s.units[shot.unit]!, shot);
});
