/**
 * The same turn twice (RG11): what the champion does with a turn a person played, from the very
 * position the person had.
 *
 * `ownTurns` takes the person's turns from a digest (`digest.ts`) that today's engine can still
 * play. `championTurn` plays such a turn with the champion on both sides and new dice.
 * `measureTurn` says what a turn did; `summariseTurns` puts the person's beside the champion's.
 * The person's dice are part of the person's result and there is one of each, so only means over
 * many turns say anything.
 *
 * Pure: no clock, no I/O.
 */
import {
  hasKeyword,
  opponent,
  profileOf,
  unitCentre,
  unitDistance,
  unitsOf,
  type Action,
  type Engine,
  type GameState,
  type PlayerId,
  type UnitState,
} from '../../engine/index.js';
import type { Policy } from '../search.js';
import { playable } from './carry.js';
import type { DigestOwnTurn, GameDigest } from './digest.js';
import { withNewDice } from './lost.js';

/** The person's turns today's engine can play from their start and go on from after their end. */
export function ownTurns(engine: Engine, digest: GameDigest): DigestOwnTurn[] {
  return digest.own.filter(
    (t) => playable(engine, t.start) && (t.end.winner !== null || playable(engine, t.end)),
  );
}

const MAX_STEPS = 2_000;

const kindOf = (a: Action): string =>
  a.t === 'move'
    ? `move.${a.kind}`
    : a.t === 'command'
      ? `command.${a.command}`
      : a.t === 'ability'
        ? `ability.${a.abilityId}`
        : a.t;

/** Plays the turn that starts at `start` with `npc` on both sides; dice number `sample`. */
export function championTurn(
  engine: Engine,
  start: GameState,
  npc: Policy,
  sample: number,
): DigestOwnTurn {
  const me = start.active;
  const actions: Record<string, number> = {};
  let s = withNewDice(start, sample);
  for (let i = 0; i < MAX_STEPS; i++) {
    const d = engine.decision(s);
    if (!d || s.round !== start.round || s.turnIndex !== start.turnIndex) break;
    const a = npc(engine, s);
    if (d.player === me) {
      const kind = `${s.phase}.${kindOf(a)}`;
      actions[kind] = (actions[kind] ?? 0) + 1;
    }
    s = engine.apply(s, a).state;
  }
  return { start, end: s, actions };
}

/** Near enough to an objective to count as going for it, in inches from its centre. */
const AT_OBJECTIVE = 6;

/** What one turn did, for the player whose turn it was. */
export function measureTurn(engine: Engine, turn: DigestOwnTurn): Record<string, number> {
  const { scenario } = engine;
  const { start, end, actions } = turn;
  const me = start.active;
  const them = opponent(me);
  const army = (s: GameState, p: PlayerId): UnitState[] =>
    unitsOf(s, p).filter((u) => {
      const { isFactionTerrain, isManifestation } = profileOf(scenario, u);
      return !isFactionTerrain && !isManifestation;
    });
  const points = (us: readonly UnitState[]) =>
    us.reduce((n, u) => n + profileOf(scenario, u).points, 0);
  const left = (s: GameState, p: PlayerId) => new Set(army(s, p).map((u) => u.id));
  const gone = (p: PlayerId) => {
    const after = left(end, p);
    return army(start, p).filter((u) => !after.has(u.id));
  };
  const mine = army(end, me);
  const enemies = army(end, them);
  const spots = scenario.battlefield.objectives;
  const at = (us: readonly UnitState[]) =>
    spots.filter((o) =>
      us.some((u) => {
        const c = unitCentre(u);
        return Math.hypot(c.x - o.x, c.y - o.y) <= AT_OBJECTIVE;
      }),
    ).length;
  const count = (test: (kind: string) => boolean) =>
    Object.entries(actions).reduce(
      (n, [k, v]) => (test(k.slice(k.indexOf('.') + 1)) ? n + v : n),
      0,
    );
  const held = (p: PlayerId) => end.objectives.filter((o) => o.controller === p).length;
  const lost = gone(them);
  return {
    'VP scored': end.players[me].vp - start.players[me].vp,
    'objectives held after it': held(me),
    'objectives the opponent holds after it': held(them),
    'objectives with a unit by them': at(mine),
    'enemy points destroyed': points(lost),
    'enemy Heroes destroyed': lost.filter((u) => hasKeyword(scenario, u, 'HERO')).length,
    'own points lost': points(gone(me)),
    'share of units near an enemy (3")':
      mine.filter((u) => enemies.some((e) => unitDistance(scenario, u, e) <= 3)).length /
      Math.max(1, mine.length),
    charges: count((k) => k === 'charge'),
    'normal moves': count((k) => k === 'move.normal'),
    runs: count((k) => k === 'move.run'),
    retreats: count((k) => k === 'move.retreat'),
    'abilities used': count((k) => k.startsWith('ability.')),
    'commands used': count((k) => k.startsWith('command.')),
  };
}

export interface TurnRow {
  round: number;
  /** The person's turn, and the mean of the champion's from the same start. */
  person: Record<string, number>;
  champion: Record<string, number>;
}

/** The mean of several measurements of one turn. */
export function meanOf(all: readonly Record<string, number>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of all)
    for (const [k, v] of Object.entries(m)) out[k] = (out[k] ?? 0) + v / all.length;
  return out;
}

/** For each measure: the means, and the mean difference (person less champion) with its error. */
export function summariseTurns(
  rows: readonly TurnRow[],
): { name: string; person: number; champion: number; gap: number; se: number }[] {
  const n = rows.length;
  if (n === 0) return [];
  return Object.keys(rows[0]!.person).map((name) => {
    const gaps = rows.map((r) => r.person[name]! - r.champion[name]!);
    const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / n;
    const gap = mean(gaps);
    const variance = gaps.reduce((s, x) => s + (x - gap) ** 2, 0) / Math.max(1, n - 1);
    return {
      name,
      person: mean(rows.map((r) => r.person[name]!)),
      champion: mean(rows.map((r) => r.champion[name]!)),
      gap,
      se: Math.sqrt(variance / n),
    };
  });
}
