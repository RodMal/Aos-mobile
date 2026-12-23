/**
 * Following the battle: where the opponent's units moved, whom either side attacked and what was
 * destroyed, for the board, and a turn in a few lines, for the turn summary. Read from the game's
 * history, so it is the same after a reload. Pure.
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
import { everyUnit, harms, type Harm } from './harm.js';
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
  /** The player who attacked. */
  owner: PlayerId;
  damage: number;
  slain: number;
}

/** A unit destroyed this phase, where it stood. */
export interface Fall {
  key: string;
  unit: UnitId;
  owner: PlayerId;
  x: number;
  y: number;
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
 * The last fight often ends the Combat phase by itself, so what it did stays on the board through
 * the end of the turn.
 */
function fightKey(s: GameState): string {
  return s.phase === 'end' ? phaseKey({ ...s, phase: 'combat' }) : phaseKey(s);
}

/**
 * Shooting back at the end of a phase ends that phase, so its marks would go before anyone saw them.
 * Where the phase before `start` ended on an attack by the side whose turn it is not, the index of
 * that attack; otherwise `start`.
 */
function answeringShot(history: readonly HistoryEntry[], start: number): number {
  const ended = history[start - 1]?.before;
  if (!ended) return start;
  for (let i = start - 1; i >= 0 && phaseKey(history[i]!.before) === phaseKey(ended); i--) {
    const { before, events } = history[i]!;
    const attack = events.find((e) => e.t === 'attacks');
    if (attack) return before.units[attack.attacker]?.owner === before.active ? start : i;
  }
  return start;
}

/**
 * What the phase being played has done so far: a trail for each move of `opponent`, a line for each
 * unit hit by the last attacks of either side, and the units destroyed. Nothing once the next phase
 * begins, but for a shot that answered the phase before.
 */
export function follow(
  scenario: Scenario,
  { history, state }: Played,
  opponent: PlayerId,
): { trails: Trail[]; strikes: Strike[]; falls: Fall[] } {
  const phase = phaseKey(state);
  const fight = fightKey(state);
  let start = history.length;
  while (start > 0 && fightKey(history[start - 1]!.before) === fight) start--;
  start = answeringShot(history, start);
  const recent = history.slice(start);
  const done = harms(recent);
  const trails: Trail[] = [];
  let strikes: (Strike & { at: number })[] = [];
  /** The entry of the last move or attack. */
  let last = -1;
  recent.forEach(({ before, events }, at) => {
    const i = start + at;
    const after = history[i + 1]?.before ?? state;
    const hits = new Map<string, Strike & { at: number }>();
    for (const e of events) {
      if (e.t === 'moved' && MOVES.has(e.kind)) {
        last = i;
        strikes = [];
        const a = before.units[e.unit];
        const b = after.units[e.unit];
        if (a?.owner !== opponent || phaseKey(before) !== phase) continue;
        if (a.status !== 'battlefield' || b?.status !== 'battlefield') continue;
        const from = unitCentre(a);
        const to = stopAtBase(from, unitCentre(b), unitFootprints(scenario, b));
        if (!to) continue;
        trails.push({ key: `${i}:${e.unit}`, unit: e.unit, kind: e.kind, from, to, latest: false });
      } else if (e.t === 'attacks' && before.units[e.attacker] && before.units[e.target]) {
        const key = `${i}:${e.attacker}>${e.target}`;
        const known = hits.get(key);
        if (known) known.damage += e.damage;
        else
          hits.set(key, {
            key,
            at,
            attacker: e.attacker,
            target: e.target,
            from: unitFootprints(scenario, before.units[e.attacker]!),
            to: unitFootprints(scenario, before.units[e.target]!),
            owner: before.units[e.attacker]!.owner,
            damage: e.damage,
            slain: 0,
          });
      }
    }
    if (hits.size > 0) {
      strikes = [...hits.values()];
      last = i;
    }
  });
  for (const t of trails) t.latest = t.key.startsWith(`${last}:`);
  // What an attack rolled is not what it did: rage dice and some abilities take damage off when it
  // is allocated. Until then the roll is all there is to show.
  const waiting = new Set(
    state.stack.flatMap((f) => (f.t === 'allocate' ? f.pending.map((p) => p.target) : [])),
  );
  for (const s of strikes) {
    if (waiting.has(s.target)) continue;
    const by = done.filter((h) => h.at >= s.at && h.by === s.attacker && h.unit === s.target);
    s.damage = by.reduce((sum, h) => sum + h.amount, 0);
    s.slain = by.reduce((sum, h) => sum + h.slain, 0);
  }
  const falls = done.flatMap((h): Fall[] => {
    const unit = recent[h.at]!.before.units[h.unit];
    if (!h.destroyed || unit?.status !== 'battlefield') return [];
    // Back on the table already (a unit that is set up again).
    if (state.units[h.unit]?.status === 'battlefield') return [];
    return [
      { key: `${start + h.at}:${h.unit}`, unit: h.unit, owner: unit.owner, ...unitCentre(unit) },
    ];
  });
  return { trails, strikes: strikes.map(({ at: _, ...s }) => s), falls };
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

/** One line of a turn's recap, and whose units it is about. */
export interface RecapLine {
  text: string;
  /** Whose unit was hurt; absent for what the player whose turn it was did. */
  owner?: PlayerId;
}

/** At most this many units that only took damage are named: the attacked side's, then the other's. */
const MAX_HURT = [3, 2] as const;

interface Loss {
  amount: number;
  slain: number;
  /** The blow that destroyed the unit. */
  end: Harm | null;
  /** Damage and models lost by who or what did it. */
  by: Map<string, number>;
}

/**
 * The turn of `player` in `round`, in a few lines. For the opponent's turn first what it did: moves,
 * charges, spells. Then, for either side, what each unit lost and to whom; every destroyed unit is
 * named.
 */
export function recap(
  history: readonly HistoryEntry[],
  round: number,
  player: PlayerId,
  human: PlayerId,
): RecapLine[] {
  const turn = history.filter((h) => h.before.round === round && h.before.active === player);
  if (turn.length === 0) return [];
  const { units, order } = everyUnit(turn);
  const numbered = unitNames(order.flatMap((id) => units[id] ?? []));
  const name = (id: UnitId) => numbered.get(id) ?? units[id]?.name ?? id;
  const names = (ids: Iterable<UnitId>) => some([...new Set(ids)].map(name));

  const lines: RecapLine[] =
    player === human ? [] : deeds(turn, player, units, names).map((text) => ({ text }));

  const losses = new Map<UnitId, Loss>();
  for (const h of harms(turn)) {
    if (!units[h.unit]) continue;
    const l = losses.get(h.unit) ?? { amount: 0, slain: 0, end: null, by: new Map() };
    losses.set(h.unit, l);
    l.amount += h.amount;
    l.slain += h.slain;
    if (h.destroyed) l.end = h;
    const by = h.by ? name(h.by) : h.source;
    l.by.set(by, (l.by.get(by) ?? 0) + h.amount);
  }
  // The side whose turn it was not comes first: it is the one that was attacked.
  const other = player === 0 ? 1 : 0;
  for (const [k, owner] of ([other, player] as const).entries()) {
    const room = MAX_HURT[k]!;
    const all = [...losses].filter(([id]) => units[id]!.owner === owner);
    const rank = (l: Loss) => l.slain * 100 + l.amount;
    const dead = all.filter(([, l]) => l.end);
    const hurt = all.filter(([, l]) => !l.end).sort((a, b) => rank(b[1]) - rank(a[1]));
    const shown = hurt.length > room ? hurt.slice(0, room - 1) : hurt;
    for (const [id, l] of [...dead, ...shown]) {
      lines.push({
        owner,
        text: `${name(id)}: ${lossText(l, l.end?.by ? name(l.end.by) : null)}.`,
      });
    }
    if (hurt.length > shown.length) {
      const whose = owner === human ? 'your' : 'their';
      lines.push({
        owner,
        text: `${hurt.length - shown.length} more of ${whose} units took damage.`,
      });
    }
    if (owner === human && player !== human && all.length === 0)
      lines.push({ owner, text: 'None of your units took damage.' });
  }
  return lines;
}

function lossText(l: Loss, killer: string | null): string {
  if (l.end) {
    if (killer) return `destroyed by ${killer}`;
    // "Alarielle has fallen": a manifestation goes with the unit that summoned it.
    return /has fallen$/.test(l.end.source)
      ? `destroyed, as ${l.end.source}`
      : `destroyed by ${l.end.source}`;
  }
  const by = [...l.by].sort((a, b) => b[1] - a[1]);
  if (l.slain > 0)
    return `${l.slain} ${l.slain === 1 ? 'model' : 'models'} lost to ${some(by.map(([n]) => n))}`;
  if (by.length === 1) return `${l.amount} damage from ${by[0]![0]}`;
  const parts = by.slice(0, by.length > 3 ? 2 : 3).map(([n, amount]) => `${amount} from ${n}`);
  const rest = by.slice(parts.length);
  if (rest.length > 0)
    parts.push(`${rest.reduce((sum, [, n]) => sum + n, 0)} from ${rest.length} others`);
  return `${l.amount} damage, ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** What `player` did in these entries besides hurting anyone: moves, summons, spells, charges. */
function deeds(
  turn: readonly HistoryEntry[],
  player: PlayerId,
  units: GameState['units'],
  names: (ids: Iterable<UnitId>) => string,
): string[] {
  const mine = (id: UnitId) => units[id]?.owner === player;
  const movedIds = new Set<UnitId>();
  const charged = new Set<UnitId>();
  const summoned = new Set<UnitId>();
  const cast: string[] = [];
  for (const e of turn.flatMap((h): GameEvent[] => h.events)) {
    if (e.t === 'moved' && mine(e.unit)) {
      if (e.kind === 'charge') charged.add(e.unit);
      else if (e.kind === 'summon') summoned.add(e.unit);
      else if (e.kind === 'normal' || e.kind === 'run' || e.kind === 'retreat')
        movedIds.add(e.unit);
    } else if (e.t === 'cast' && e.success && mine(e.unit)) {
      // What a summoning spell brought is a line of its own.
      if (!/^Summon /.test(e.ability)) cast.push(e.ability);
    }
  }
  const lines: string[] = [];
  if (movedIds.size > 0) {
    lines.push(movedIds.size > 2 ? `Moved ${movedIds.size} units.` : `Moved ${names(movedIds)}.`);
  }
  if (summoned.size > 0) lines.push(`Summoned ${names(summoned)}.`);
  if (cast.length > 0) lines.push(`Cast ${some([...new Set(cast)])}.`);
  if (charged.size > 0) lines.push(`Charged with ${names(charged)}.`);
  return lines;
}
