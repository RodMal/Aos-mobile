/**
 * The report on what beats the NPC (RG6): the digests of players' games (`digest.ts`) added up and
 * written for the owner to read, and to pick what to train on.
 *
 * - The NPC's results, over all games and by its army, the player's army and list, the battleplan
 *   and the champion's version. Each win rate comes with its 95% range (Wilson), and a group of
 *   fewer than `MIN_GAMES` games is marked too few to read.
 * - Where the lost games turned: the turn in which the NPC's evaluation fell most in each, and
 *   what fell; and the phase in which it lost the most points of units.
 * - What players did more of than the NPC in the games they won: VP by reason, points of units
 *   lost by round, objectives held, and the kinds of action taken.
 *
 * Games from one device are not independent of each other, so the ranges are too narrow when a few
 * devices sent them all; the report says how many devices there are.
 *
 * Pure: no clock, no I/O.
 */
import type { PlayerId } from '../../engine/index.js';
import { FEATURE_NAMES, type FeatureName, type Weights } from '../evaluate.js';
import type { GameDigest } from './digest.js';

/** One game of `pnpm games:digest`: its digest and what the store knows of it, or why not. */
export type DigestEntry =
  | (GameDigest & {
      heldOut: boolean;
      /** The champion's version. */
      champion?: number;
      /** The style the player picked (RG13); absent: the champion as it is. */
      style?: string;
      /** The devices numbered as they appear, never their ids. */
      device?: number;
    })
  | { error: string };
type Game = Exclude<DigestEntry, { error: string }>;

/** A group with fewer games is marked: its range spans half of all win rates or more. */
export const MIN_GAMES = 10;
/** The kinds of action listed are those a side takes this much more often a game. */
const MIN_DIFFERENCE = 0.5;

/** The NPC's results in a group of games. */
export interface GroupResult {
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** The 95% range of the NPC's share of wins, a draw as half. */
  range: [number, number];
  /** The NPC's mean VP less the player's. */
  margin: number;
  enough: boolean;
}

/** Something counted for both sides: the mean a game, and in how many games the player had more. */
export interface Compared {
  name: string;
  npc: number;
  player: number;
  playerMore: number;
}

/** A turn in which lost games turned, and what the mean fall (in VP) was made of. */
export interface TurnedRow {
  where: string;
  games: number;
  fall: number;
  parts: { name: string; fall: number }[];
}

export interface GamesReport {
  /** Games in the file, and those without a digest. */
  games: number;
  unread: number;
  devices: number;
  all: GroupResult;
  groups: { title: string; results: GroupResult[] }[];
  /** Lost games, and how many turned in each place, most first. `fall` is the mean fall in VP. */
  lost: number;
  turned: TurnedRow[];
  /** The phase in which it lost the most points of units, and the mean points lost there. */
  broke: { where: string; games: number; points: number }[];
  /** In the lost games. */
  scores: Compared[];
  unitsLost: Compared[];
  objectives: Compared[];
  actions: Compared[];
}

/** The 95% Wilson range of a share of `n`. */
export function wilson(successes: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = successes / n;
  const mid = p + (z * z) / (2 * n);
  const half = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  const scale = 1 + (z * z) / n;
  return [Math.max(0, (mid - half) / scale), Math.min(1, (mid + half) / scale)];
}

const npcOf = (g: Game): PlayerId => (g.humanPlayer === 0 ? 1 : 0);

function resultOf(name: string, games: readonly Game[]): GroupResult {
  const n = games.length;
  const wins = games.filter((g) => g.winner === npcOf(g)).length;
  const draws = games.filter((g) => g.winner === 'draw').length;
  const margin = games.reduce((s, g) => s + g.vp[npcOf(g)] - g.vp[g.humanPlayer], 0);
  return {
    name,
    games: n,
    wins,
    draws,
    losses: n - wins - draws,
    range: wilson(wins + draws / 2, n),
    margin: n ? margin / n : 0,
    enough: n >= MIN_GAMES,
  };
}

/** `games` by `key`, the largest group first. */
function groupBy(games: readonly Game[], key: (g: Game) => string): GroupResult[] {
  const groups = new Map<string, Game[]>();
  for (const g of games) groups.set(key(g), [...(groups.get(key(g)) ?? []), g]);
  return [...groups]
    .map(([name, gs]) => resultOf(name, gs))
    .sort((a, b) => b.games - a.games || (a.name < b.name ? -1 : 1));
}

/** A list by what is in it: the app sends no names, only the units and the formation. */
function listName(g: Game): string {
  const list = (g.lists as unknown[])[g.humanPlayer] as {
    formation?: string;
    units?: { name?: string; count?: number }[];
  };
  const counts = new Map<string, number>();
  for (const u of list.units ?? []) {
    counts.set(u.name ?? '?', (counts.get(u.name ?? '?') ?? 0) + (u.count ?? 1));
  }
  const units = [...counts].sort(([a], [b]) => (a < b ? -1 : 1));
  const text = units.map(([name, n]) => (n > 1 ? `${n} ${name}` : name)).join('; ');
  return `${g.factions[g.humanPlayer]}${list.formation ? ` (${list.formation})` : ''}: ${text}`;
}

/** The evaluation's features in words, for what a fall was made of. */
const PARTS: Readonly<Record<FeatureName, string>> = {
  vpDiff: 'VP',
  objectiveVpToCome: 'objectives held',
  aliveShare: 'health of its units',
  tacticProgress: 'Battle Tactics',
  tacticMet: 'a Battle Tactic about to score',
  threatBalance: 'damage it can still do',
};

interface Turned {
  where: string;
  /** The fall by feature, in VP. */
  parts: number[];
  fall: number;
}

/** The largest fall of the NPC's evaluation between two neighbours of `points`. */
function largestFall(
  points: readonly { where: string; x: readonly number[] }[],
  value: (x: readonly number[]) => number[],
): Turned | null {
  let best: Turned | null = null;
  for (let i = 0; i + 1 < points.length; i++) {
    const [from, to] = [value(points[i]!.x), value(points[i + 1]!.x)];
    const parts = from.map((v, k) => v - to[k]!);
    const fall = parts.reduce((s, v) => s + v, 0);
    if (fall > 0 && (!best || fall > best.fall)) best = { where: points[i]!.where, parts, fall };
  }
  return best;
}

/** In which turn the NPC's position fell most. */
function turnedAt(g: Game, weights: Weights): Turned | null {
  const npc = npcOf(g);
  const sign = npc === 0 ? 1 : -1;
  // An older version's digest has fewer features: the missing ones count 0.
  const value = (x: readonly number[]) =>
    FEATURE_NAMES.map((f, k) => sign * (weights[f] ?? 0) * (x[k] ?? 0));
  const turns = g.turns.map((t) => ({ where: `round ${t.round}, ${whose(g, t)} turn`, x: t.x }));
  return largestFall([...turns, { where: 'the end', x: [g.vp[0] - g.vp[1]] }], value);
}

const whose = (g: Game, at: { active: PlayerId }): string =>
  at.active === npcOf(g) ? "the NPC's" : "the player's";

/** The phase in which the NPC lost the most points of units, and how many; null if it lost none. */
function brokeAt(g: Game): { where: string; points: number } | null {
  const by = new Map<string, number>();
  for (const l of g.losses) {
    if (l.owner !== npcOf(g)) continue;
    const where = `round ${l.round}, ${whose(g, l)} ${l.phase} phase`;
    by.set(where, (by.get(where) ?? 0) + l.points);
  }
  const [worst] = [...by].sort((x, y) => y[1] - x[1]);
  return worst && worst[1] > 0 ? { where: worst[0], points: worst[1] } : null;
}

/** The places the games turned, the most frequent first, with the mean fall and its parts. */
function pool(turned: readonly (Turned | null)[]): TurnedRow[] {
  const by = new Map<string, Turned[]>();
  for (const t of turned) if (t) by.set(t.where, [...(by.get(t.where) ?? []), t]);
  return [...by]
    .map(([where, ts]) => ({
      where,
      games: ts.length,
      fall: ts.reduce((s, t) => s + t.fall, 0) / ts.length,
      parts: FEATURE_NAMES.map((f, k) => ({
        name: PARTS[f],
        fall: ts.reduce((s, t) => s + t.parts[k]!, 0) / ts.length,
      }))
        .filter((p) => p.fall >= 1)
        .sort((x, y) => y.fall - x.fall),
    }))
    .sort((x, y) => y.games - x.games || y.fall - x.fall);
}

/** Compares both sides over `games`: `count` gives each game's amounts by name. */
function compare(
  games: readonly Game[],
  count: (g: Game, add: (name: string, by: PlayerId, amount: number) => void) => void,
): Compared[] {
  const rows = new Map<string, Compared>();
  for (const g of games) {
    const mine = new Map<string, [number, number]>();
    count(g, (name, by, amount) => {
      const pair = mine.get(name) ?? [0, 0];
      pair[by] += amount;
      mine.set(name, pair);
    });
    for (const [name, pair] of mine) {
      const row = rows.get(name) ?? { name, npc: 0, player: 0, playerMore: 0 };
      const [npc, player] = [pair[npcOf(g)], pair[g.humanPlayer]];
      row.npc += npc / games.length;
      row.player += player / games.length;
      if (player > npc) row.playerMore++;
      rows.set(name, row);
    }
  }
  return [...rows.values()];
}

/** The difference between the sides, largest in the player's favour first. */
const byDifference = (a: Compared, b: Compared) =>
  b.player - b.npc - (a.player - a.npc) || (a.name < b.name ? -1 : 1);

/** `Battle Tactics` for a tactic's step; other reasons without what follows a bracket. */
function reasonOf(reason: string): string {
  if (/ — (Affray|Strike|Domination)/.test(reason)) return 'Battle Tactics';
  return reason.replace(/\s*\(.*$/, '').trim();
}

/** `charge`, `run`, `command counterCharge`; null for answers that are part of another action. */
function actionOf(at: string): string | null {
  const [, , kind, detail] = at.split('.') as [string, string, string, string?];
  if (kind === 'move') return detail === 'normal' ? 'move' : detail!;
  if (kind === 'command') return `command ${detail}`;
  if (kind === 'ability') return 'ability';
  return ['charge', 'fight', 'shoot'].includes(kind) ? kind : null;
}

/** Adds up the digests. `weights` are the evaluation's (`NpcConfig.weights`). */
export function reportGames(entries: readonly DigestEntry[], weights: Weights): GamesReport {
  const games = entries.filter((e): e is Game => !('error' in e));
  const lost = games.filter((g) => g.winner === g.humanPlayer);
  const broke = new Map<string, number[]>();
  for (const at of lost.map(brokeAt)) {
    if (at) broke.set(at.where, [...(broke.get(at.where) ?? []), at.points]);
  }
  return {
    games: entries.length,
    unread: entries.length - games.length,
    devices: new Set(games.flatMap((g) => (g.device === undefined ? [] : [g.device]))).size,
    all: resultOf('all games', games),
    groups: [
      { title: "The NPC's army", results: groupBy(games, (g) => g.factions[npcOf(g)]) },
      { title: "The player's army", results: groupBy(games, (g) => g.factions[g.humanPlayer]) },
      { title: "The player's list", results: groupBy(games, listName) },
      { title: 'Battleplan', results: groupBy(games, (g) => g.battleplan) },
      {
        title: "The NPC's version",
        results: groupBy(games, (g) =>
          g.champion === undefined ? 'unknown' : `v${g.champion}${g.style ? ` ${g.style}` : ''}`,
        ),
      },
    ],
    lost: lost.length,
    turned: pool(lost.map((g) => turnedAt(g, weights))),
    broke: [...broke]
      .map(([where, ps]) => ({
        where,
        games: ps.length,
        points: ps.reduce((a, b) => a + b, 0) / ps.length,
      }))
      .sort((a, b) => b.games - a.games || b.points - a.points),
    scores: compare(lost, (g, add) => {
      for (const s of g.scores) add(reasonOf(s.reason), s.player, s.vp);
    }).sort(byDifference),
    unitsLost: compare(lost, (g, add) => {
      for (const l of g.losses) {
        add(`round ${l.round}, ${whose(g, l)} turn`, l.owner, l.points);
        add('whole game', l.owner, l.points);
      }
    }).sort((a, b) => (a.name < b.name ? -1 : 1)),
    objectives: compare(lost, (g, add) => {
      for (const t of g.turns) {
        if (t.turnIndex !== 0) continue;
        for (const p of [0, 1] as const) add(`start of round ${t.round}`, p, t.held[p]);
      }
    }).sort((a, b) => (a.name < b.name ? -1 : 1)),
    actions: compare(lost, (g, add) => {
      for (const p of [0, 1] as const) {
        for (const [at, n] of Object.entries(g.actions[p])) {
          const name = actionOf(at);
          if (name) add(name, p, n);
        }
      }
    })
      .filter((r) => Math.abs(r.player - r.npc) >= MIN_DIFFERENCE)
      .sort(byDifference),
  };
}

const percent = (x: number): string => `${Math.round(100 * x)}%`;
const signed = (x: number): string => `${x >= 0 ? '+' : ''}${x.toFixed(0)}`;

function resultLine(r: GroupResult): string {
  const record = `${r.wins} won, ${r.draws} drawn, ${r.losses} lost`;
  const numbers = `${signed(r.margin)} VP a game`;
  const range = `true win rate between ${percent(r.range[0])} and ${percent(r.range[1])}`;
  return `  ${r.name}: ${gamesText(r.games)}, ${record}, ${numbers}; ${r.enough ? range : 'too few games to read'}`;
}

function comparedLines(rows: readonly Compared[], games: number, digits: number): string[] {
  return rows.map(
    (r) =>
      `  ${r.name}: player ${r.player.toFixed(digits)}, NPC ${r.npc.toFixed(digits)} (player more in ${r.playerMore} of ${games})`,
  );
}

const gamesText = (n: number): string => `${n} game${n === 1 ? '' : 's'}`;

function turnedLine(t: TurnedRow): string {
  const parts = t.parts.map((p) => `${p.name} ${p.fall.toFixed(0)}`).join(', ');
  return `  ${t.where}: ${gamesText(t.games)}, ${t.fall.toFixed(0)} VP worse${parts ? ` (${parts})` : ''}`;
}

/** The report as text. */
export function reportText(r: GamesReport): string {
  const out = [
    `Players' games: ${r.games}, from ${r.devices} device${r.devices === 1 ? '' : 's'}${r.unread ? `; ${r.unread} could not be replayed and are left out` : ''}`,
    "Results are the NPC's. A draw counts as half a win in the range.",
    '',
    resultLine(r.all),
  ];
  for (const g of r.groups) out.push('', g.title, ...g.results.map(resultLine));
  if (r.lost === 0) return [...out, '', 'The NPC lost none of these games.'].join('\n');
  const few = r.lost < MIN_GAMES ? ' (too few games to read)' : '';
  out.push(
    '',
    `Where the ${r.lost} lost games turned: the turn in which the NPC's position fell most${few}`,
    ...r.turned.map(turnedLine),
    '',
    `When its army broke: the phase in which it lost the most points of units${few}`,
    ...r.broke.map(
      (t) => `  ${t.where}: ${gamesText(t.games)}, ${t.points.toFixed(0)} points lost`,
    ),
    '',
    `VP a game by reason, in the lost games${few}`,
    ...comparedLines(r.scores, r.lost, 1),
    '',
    `Points of units lost a game, in the lost games${few}`,
    ...comparedLines(r.unitsLost, r.lost, 0),
    '',
    `Objectives held, in the lost games${few}`,
    ...comparedLines(r.objectives, r.lost, 1),
    '',
    `Actions a game, in the lost games${few}`,
    ...comparedLines(r.actions, r.lost, 1),
  );
  return out.join('\n');
}
