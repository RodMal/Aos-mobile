/**
 * Reserve and ambush (task M4j): a Hunters of Huanchi unit uses Hidden Hunters instead of being
 * deployed and waits in reserve in ambush; Chameleon Ambush sets it up in its movement phase.
 * Core 24.0 and 24.1 (see docs/RULES-DECISIONS.md I109); printed text is in
 * data/factions/seraphon.json.
 */
import { abilitiesOf } from './abilities/effects.js';
import { CHAMELEON_AMBUSH_ID, HIDDEN_HUNTERS_ID } from './abilities/seraphon.js';
import { illegal, type Ctx } from './ctx.js';
import { destroyUnit } from './damage.js';
import { CHAMELEON_GAP } from './relocate.js';
import { isFactionTerrainUnit } from './query.js';
import type {
  Action,
  Frame,
  GameState,
  UnitId,
  PlayerId,
  Scenario,
  UnitOption,
  UnitState,
} from './types.js';

/** Core 24.1: at the start of this battle round, units still in reserve in ambush are destroyed. */
export const AMBUSH_DESTROYED_ROUND = 4;

const has = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

/** Hidden Agent (Maleneth Witchblade): set up in reserve in hiding, used like Hidden Hunters (I205). */
export const HIDDEN_AGENT_ID = '5fc0-6950-3c0a-e660';

/**
 * A faction's deployment ability that sets a unit up in reserve like Hidden Hunters (Hidden
 * Agents of Toll's Companions). `partners` are other undeployed units that go into reserve with
 * it; with `needsPartners`, the ability cannot be used without them.
 */
export interface ReserveDeploy {
  /** The button text, e.g. 'Hidden Agents: set up in reserve in the shadows'. */
  label: string;
  /** The note when it is used; `{unit}` is replaced by the units' names. */
  note: string;
  partners?: (scenario: Scenario, state: GameState, unit: UnitState) => UnitState[];
  needsPartners?: boolean;
  /**
   * Who may use it, in place of carrying the ability (Expert Pathfinders: other units join the
   * Wildercorps Hunters scouting ahead).
   */
  offeredTo?: (scenario: Scenario, state: GameState, unit: UnitState) => boolean;
  /** Run once the unit and its partners are in reserve. */
  after?: (ctx: Ctx, unit: UnitState, partners: UnitState[]) => void;
}

const RESERVE_DEPLOYS = new Map<string, ReserveDeploy>();

export function registerReserveDeploy(id: string, def: ReserveDeploy): void {
  RESERVE_DEPLOYS.set(id, def);
}

/** True for any ability id that sets a unit up in reserve at deployment. */
export function isReserveDeployId(id: string): boolean {
  return id === HIDDEN_HUNTERS_ID || id === HIDDEN_AGENT_ID || RESERVE_DEPLOYS.has(id);
}

export function reserveDeployDef(id: string): ReserveDeploy | undefined {
  return RESERVE_DEPLOYS.get(id);
}

/** Undeployed units of `unit`'s army still waiting for their deployment `place` frame. */
export function undeployed(state: GameState, unit: UnitState): UnitState[] {
  return state.stack.flatMap((f) => {
    if (f.t !== 'place' || f.reason !== 'deploy') return [];
    const u = state.units[f.unit];
    return u && u.owner === unit.owner && u.id !== unit.id && !u.inAmbush ? [u] : [];
  });
}

/** A registered reserve deployment that `unit` can use now, if any. */
function factionReserveDeploy(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): string | null {
  for (const [id, def] of RESERVE_DEPLOYS) {
    if (def.offeredTo ? !def.offeredTo(scenario, state, unit) : !has(scenario, unit, id)) continue;
    if (def.needsPartners && (def.partners?.(scenario, state, unit) ?? []).length === 0) continue;
    return id;
  }
  return null;
}

/** The deployment ability that sets `unit` up in reserve: Hidden Agent or Hidden Hunters. */
export function reserveDeployAbility(
  scenario: Scenario,
  unit: UnitState,
  state?: GameState,
): string {
  if (state) {
    const own = factionReserveDeploy(scenario, state, unit);
    if (own) return own;
  }
  return has(scenario, unit, HIDDEN_AGENT_ID) ? HIDDEN_AGENT_ID : HIDDEN_HUNTERS_ID;
}

/** Hidden Hunters: offered while the unit is the next one to be deployed ("has not been deployed"). */
export function canHiddenHunters(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  const top = state.stack[state.stack.length - 1];
  return (
    top?.t === 'place' &&
    top.reason === 'deploy' &&
    top.unit === unit.id &&
    unit.status === 'reserve' &&
    !unit.inAmbush &&
    !isFactionTerrainUnit(scenario, unit) &&
    (has(scenario, unit, HIDDEN_HUNTERS_ID) ||
      has(scenario, unit, HIDDEN_AGENT_ID) ||
      factionReserveDeploy(scenario, state, unit) !== null)
  );
}

/** Chameleon Ambush: the unit is in ambush, in its player's own movement phase. */
export function canChameleon(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    state.phase === 'movement' &&
    state.active === unit.owner &&
    state.stack.length === 0 &&
    unit.status === 'reserve' &&
    unit.inAmbush === true &&
    has(scenario, unit, CHAMELEON_AMBUSH_ID)
  );
}

export function chameleonOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  return canChameleon(scenario, state, unit)
    ? [
        {
          t: 'ability',
          abilityId: CHAMELEON_AMBUSH_ID,
          name: 'Chameleon Ambush',
          kind: 'activated',
          targets: [],
        },
      ]
    : [];
}

/** The units of `player` waiting in ambush. */
export function ambushUnits(state: GameState, player: PlayerId): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter((u) => u.owner === player && u.status === 'reserve' && u.inAmbush === true);
}

/** Chameleon Ambush: the unit is set up anywhere more than 9" from all enemy units (a `place` follows). */
export function chameleonAmbush(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): void {
  const unit = ctx.s.units[action.unit];
  if (!unit || !canChameleon(ctx.scenario, ctx.s, unit)) {
    illegal('That unit cannot use Chameleon Ambush now.');
  }
  ctx.s.stack.push(chameleonFrame(unit.id));
}

/** The `place` frame of a Chameleon Ambush set-up. */
export function chameleonFrame(unit: UnitId): Extract<Frame, { t: 'place' }> {
  return {
    t: 'place',
    unit,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: CHAMELEON_GAP,
    relocate: { kind: 'chameleon' },
  };
}

/**
 * A unit in reserve that its army's ability keeps past the start of the fourth battle round (masked
 * by illusion: Eldritch Illusions destroys it at the end of the fifth round instead).
 */
export type ReserveKeeper = (scenario: Scenario, state: GameState, unit: UnitState) => boolean;

const RESERVE_KEEPERS: ReserveKeeper[] = [];

export function registerReserveKeeper(keeper: ReserveKeeper): void {
  RESERVE_KEEPERS.push(keeper);
}

/** Core 24.1: at the start of the fourth battle round, units still in reserve in ambush are destroyed. */
export function destroyAmbushUnits(ctx: Ctx): void {
  for (const id of ctx.s.unitOrder) {
    const unit = ctx.s.units[id]!;
    if (unit.status !== 'reserve' || !unit.inAmbush) continue;
    if (RESERVE_KEEPERS.some((keep) => keep(ctx.scenario, ctx.s, unit))) continue;
    ctx.events.push({
      t: 'note',
      text: `${unit.name} is destroyed: it was still in reserve at the start of round ${AMBUSH_DESTROYED_ROUND}.`,
    });
    destroyUnit(ctx, unit, 'Still in reserve');
  }
}
