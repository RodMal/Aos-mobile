/**
 * Following the opponent: where its units moved and whom they attacked, for the board, and a turn
 * in a few lines, for the turn summary. Read from the game's history, so it is the same after a
 * reload. Pure.
 */
import {
  unitCentre,
  unitFootprints,
  type GameEvent,
  type GameState,
  type PlaceReason,
  type PlayerId,
  type Scenario,
  type UnitId,
} from '../../engine/index.js';
import { boundingRadius, type Footprint } from '../../geom/index.js';
import { unitNames } from '../board/declutter.js';
import { phaseKey } from './reactionSkip.js';
import type { HistoryEntry } from './session.js';

export interface Trail {
  key: string;
  unit: UnitId;
  kind: PlaceReason;
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** The last thing that happened: drawn brighter than the moves before it. */
  latest: boolean;
}

export interface Strike {
  key: string;
  attacker: UnitId;
  target: UnitId;
  /** Where both stood before the attack, so a destroyed unit still shows. */
  from: Footprint[];
  to: Footprint[];
  damage: number;
}

interface Played {
  history: readonly HistoryEntry[];
  state: GameState;
}

/** Moves across the table; a set-up has no path to draw. */
const MOVES: ReadonlySet<PlaceReason> = new Set([
  'normal',
  'run',
  'retreat',
  'charge',
  'pileIn',
  'powerThrough',
]);

/**
 * What `player`'s units have done in the phase being played: a trail for each move, and a line for
 * each unit hit by the last attacks. Nothing once the next phase begins.
 */
export function follow(
  scenario: Scenario,
  { history, state }: Played,
  player: PlayerId,
): { trails: Trail[]; strikes: Strike[] } {
  const phase = phaseKey(state);
  let start = history.length;
  while (start > 0 && phaseKey(history[start - 1]!.before) === phase) start--;
  const trails: Trail[] = [];
  let strikes: Strike[] = [];
  /** The entry of the last move or attack of `player`. */
  let last = -1;
  for (let i = start; i < history.length; i++) {
    const { before, events } = history[i]!;
    const after = history[i + 1]?.before ?? state;
    const hits = new Map<string, Strike>();
    for (const e of events) {
      if (e.t === 'moved' && MOVES.has(e.kind) && before.units[e.unit]?.owner === player) {
        const a = before.units[e.unit]!;
        const b = after.units[e.unit];
        if (a.status !== 'battlefield' || b?.status !== 'battlefield') continue;
        const from = unitCentre(a);
        const to = stopAtBase(from, unitCentre(b), unitFootprints(scenario, b));
        if (!to) continue;
        trails.push({ key: `${i}:${e.unit}`, unit: e.unit, kind: e.kind, from, to, latest: false });
        last = i;
        strikes = [];
      } else if (e.t === 'attacks' && before.units[e.attacker]?.owner === player) {
        const key = `${i}:${e.attacker}>${e.target}`;
        const known = hits.get(key);
        if (known) known.damage += e.damage;
        else
          hits.set(key, {
            key,
            attacker: e.attacker,
            target: e.target,
            from: unitFootprints(scenario, before.units[e.attacker]!),
            to: unitFootprints(scenario, before.units[e.target]!),
            damage: e.damage,
          });
      }
    }
    if (hits.size > 0) {
      strikes = [...hits.values()];
      last = i;
    }
  }
  for (const t of trails) t.latest = t.key.startsWith(`${last}:`);
  return { trails, strikes };
}

/**
 * Where a trail ends: at the edge of a lone model's base, so its head leaves the unit's code free.
 * A unit of several models has room in its middle. Null for a move too short to draw.
 */
function stopAtBase(
  from: { x: number; y: number },
  to: { x: number; y: number },
  bases: readonly Footprint[],
): { x: number; y: number } | null {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  if (d < 0.25) return null;
  const short = bases.length === 1 ? Math.min(boundingRadius(bases[0]!), d / 2) : 0;
  const k = (d - short) / d;
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
}

/** "A", "A and B", or "A, B and 3 more". */
function some(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

const MAX_LINES = 7;

/**
 * What `player` did in their turn of `round`, in a few lines: moves, charges, spells, then what
 * each unit of the other side lost and to whom.
 */
export function recap(history: readonly HistoryEntry[], round: number, player: PlayerId): string[] {
  const turn = history.filter((h) => h.before.round === round && h.before.active === player);
  if (turn.length === 0) return [];
  const units = Object.assign({}, ...turn.map((h) => h.before.units)) as GameState['units'];
  const order = turn[turn.length - 1]!.before.unitOrder;
  const numbered = unitNames(order.flatMap((id) => units[id] ?? []));
  const name = (id: UnitId) => numbered.get(id) ?? units[id]?.name ?? id;
  const mine = (id: UnitId) => units[id]?.owner === player;
  const events: GameEvent[] = turn.flatMap((h) => h.events);

  const names = (ids: Iterable<UnitId>) => some([...new Set(ids)].map(name));
  const movedIds = new Set<UnitId>();
  const charged = new Set<UnitId>();
  const summoned = new Set<UnitId>();
  const cast: string[] = [];
  const losses = new Map<
    UnitId,
    { by: Set<UnitId>; amount: number; slain: number; destroyed: boolean }
  >();
  const loss = (id: UnitId) => {
    const known = losses.get(id) ?? { by: new Set(), amount: 0, slain: 0, destroyed: false };
    losses.set(id, known);
    return known;
  };
  for (const e of events) {
    if (e.t === 'moved' && mine(e.unit)) {
      if (e.kind === 'charge') charged.add(e.unit);
      else if (e.kind === 'summon') summoned.add(e.unit);
      else if (e.kind === 'normal' || e.kind === 'run' || e.kind === 'retreat')
        movedIds.add(e.unit);
    } else if (e.t === 'cast' && e.success && mine(e.unit)) {
      // What a summoning spell brought is a line of its own.
      if (!/^Summon /.test(e.ability)) cast.push(e.ability);
    } else if (e.t === 'attacks' && mine(e.attacker) && !mine(e.target) && e.damage > 0)
      loss(e.target).by.add(e.attacker);
    else if (e.t === 'damage' && units[e.unit] && !mine(e.unit) && e.amount > 0) {
      const l = loss(e.unit);
      l.amount += e.amount;
      l.slain += e.slain;
      l.destroyed ||= e.destroyed;
    }
  }

  const lines: string[] = [];
  if (movedIds.size > 0) {
    lines.push(movedIds.size > 2 ? `Moved ${movedIds.size} units.` : `Moved ${names(movedIds)}.`);
  }
  if (summoned.size > 0) lines.push(`Summoned ${names(summoned)}.`);
  if (cast.length > 0) lines.push(`Cast ${some([...new Set(cast)])}.`);
  if (charged.size > 0) lines.push(`Charged with ${names(charged)}.`);
  const rank = (l: { destroyed: boolean; amount: number }) => (l.destroyed ? 1000 : 0) + l.amount;
  const hurt = [...losses].filter(([, l]) => l.amount > 0).sort((a, b) => rank(b[1]) - rank(a[1]));
  const room = MAX_LINES - lines.length;
  const shown = hurt.length > room ? hurt.slice(0, room - 1) : hurt;
  for (const [id, l] of shown) {
    const by = l.by.size > 0 ? names(l.by) : '';
    const what = l.destroyed
      ? `destroyed${by && ` by ${by}`}`
      : l.slain > 0
        ? `${l.slain} ${l.slain === 1 ? 'model' : 'models'} lost${by && ` to ${by}`}`
        : `${l.amount} damage${by && ` from ${by}`}`;
    lines.push(`${name(id)}: ${what}.`);
  }
  if (hurt.length > shown.length)
    lines.push(`${hurt.length - shown.length} more of your units took damage.`);
  if (hurt.length === 0) lines.push('None of your units took damage.');
  return lines;
}
