/**
 * The NPC's memory of the owner's games (M5m): plain JSON the app keeps on the device (under
 * `aos.npc.memory`; the UI layer reads and writes it, `src/ui/npc/memory.ts`).
 *
 * - `games`: the last `MAX_GAMES` games, newest last, each summarised: what the owner did
 *   (charge chances by distance, attack targets by kind, commands in reactions), a few
 *   positions from the NPC's side (its evaluation features at its first decision of each
 *   battle round) and how the game ended for the NPC.
 * - `opponentModel`: the owner model (`src/ai/opponent.ts`), the games' counts summed with a
 *   decay (`DECAY` per game of age), so recent games count most and only the last 50 at all.
 * - `weightDelta`: a relative adjustment of each champion weight, fitted from the stored
 *   positions (`fitWeightDelta`), pulled back toward the champion (penalty and shrinkage by the
 *   games seen) and clamped to `DELTA_BOUND` (±15%).
 *
 * Memory is read when a game starts and stays fixed for that game; it is updated at game end,
 * outside any game. It is never reset or discarded: a new champion (`npcVersion`) or rules
 * version (`rulesVersion`) migrates it (`migrateMemory`): the games and the opponent model are
 * kept (re-derived from the games) and `weightDelta` is re-fitted against the new champion's
 * weights. A stored memory that is partly unreadable keeps every part that still parses.
 *
 * Pure: no storage, clock or `Math.random`.
 */
import { z } from 'zod';
import type { Action, Engine, GameState, PlayerId } from '../engine/index.js';
import { FEATURE_NAMES, features } from './evaluate.js';
import {
  CHARGE_BUCKETS,
  emptyModel,
  observeDecision,
  opponentContext,
  type Count,
  type OpponentContext,
  type OpponentModel,
} from './opponent.js';
import type { NpcConfig } from './params/schema.js';
import { solve } from './train/fit.js';

/** Only the last 50 games count. */
export const MAX_GAMES = 50;
/** Each older game counts this much less (weight `DECAY ** age`, age 0 the newest). */
export const DECAY = 0.95;
/** The stored memory stays under 20 KB. */
export const MAX_BYTES = 20_000;
/** The weight adjustment stays within ±15% of each champion weight. */
export const DELTA_BOUND = 0.15;
/** The fitted adjustment is shrunk by `n / (n + PULL_GAMES)` (n: decayed games), toward 0. */
export const PULL_GAMES = 50;
/** Penalty on the per-feature departures in the fit (the pull toward the champion). */
const DELTA_L2 = 2;

const CountSchema = z.tuple([z.number().min(0), z.number().min(0)]);
const CountsSchema = z.record(z.string(), CountSchema);

const StoredGameSchema = z.object({
  /** A hash of the record, so a game is learned once. */
  id: z.string(),
  /** How the game ended for the NPC: 1 win, 0.5 draw, 0 loss. */
  result: z.number().min(0).max(1),
  charge: z.array(CountSchema),
  targets: CountsSchema,
  commands: CountsSchema,
  /** The NPC's features (named by `NpcMemory.features`) at a few of its decisions. */
  x: z.array(z.array(z.number())),
  /**
   * The armies' factions, the NPC's then the owner's (`'seraphon:sylvaneth'`), so the weight fit
   * compares positions within a matchup (`fitWeightDelta`). Absent in games stored before it.
   */
  matchup: z.string().optional(),
});

export type StoredGame = z.infer<typeof StoredGameSchema>;

const ModelSchema = z.object({
  charge: z.array(CountSchema),
  targets: CountsSchema,
  commands: CountsSchema,
});

export const NpcMemorySchema = z.object({
  npcVersion: z.number().int().min(0),
  rulesVersion: z.number().int().min(0),
  /** The feature names of the stored positions (`FEATURE_NAMES` when they were stored). */
  features: z.array(z.string()),
  games: z.array(StoredGameSchema),
  opponentModel: ModelSchema,
  weightDelta: z.record(z.string(), z.number()),
});

export type NpcMemory = z.infer<typeof NpcMemorySchema>;

/** What learning needs of a finished game: its seed, setup, the owner's side and its actions. */
export interface LearnRecord {
  seed: number;
  humanPlayer: PlayerId;
  deploy?: true;
  actions: readonly unknown[];
}

export function emptyMemory(champion: NpcConfig, rulesVersion: number): NpcMemory {
  return {
    npcVersion: champion.version,
    rulesVersion,
    features: [...FEATURE_NAMES],
    games: [],
    opponentModel: emptyModel(),
    weightDelta: {},
  };
}

/** FNV-1a (32-bit) of a string, as 8 hex digits. */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The memory's hash, as the game record's `npc.memoryHash`. */
export function memoryHash(memory: NpcMemory): string {
  return hashText(JSON.stringify(memory));
}

/** The record's id: a hash of what it played. */
export function recordId(record: LearnRecord): string {
  return hashText(
    JSON.stringify([record.seed, record.humanPlayer, record.deploy ?? false, record.actions]),
  );
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * Summarises a finished game: replays `record` (as far as it replays legally), counting what
 * the owner (`record.humanPlayer`) did and keeping the NPC's features at its first `main`
 * decision of each battle round. `winner` is the game's result as the app saw it (`'draw'` or
 * null: a draw); a replay that reaches the end decides it instead.
 */
export function observeRecord(
  engine: Engine,
  record: LearnRecord,
  winner: PlayerId | 'draw' | null,
): StoredGame {
  const owner = record.humanPlayer;
  const npc = (1 - owner) as PlayerId;
  const model = emptyModel();
  const seen = new Set<string>();
  const x: number[][] = [];
  const sampled = new Set<number>();
  let state: GameState = engine.newGame(record.seed, record.deploy ? { deploy: true } : undefined);
  let finished = false;
  try {
    for (const raw of record.actions) {
      const action = raw as Action;
      const d = engine.decision(state);
      if (!d) break;
      if (d.player === owner) observeDecision(engine, state, action, owner, model, seen);
      else if (d.kind === 'main' && !sampled.has(state.round)) {
        sampled.add(state.round);
        x.push(features(engine, state, npc).map(round2));
      }
      state = engine.apply(state, action).state;
    }
    finished = engine.decision(state) === null;
  } catch {
    // The rest does not replay (an illegal or malformed action): keep what was seen.
  }
  const w = finished ? state.winner : winner;
  const { armies } = engine.scenario;
  return {
    id: recordId(record),
    result: w === npc ? 1 : w === owner ? 0 : 0.5,
    charge: model.charge,
    targets: model.targets,
    commands: model.commands,
    x,
    matchup: `${armies[npc].faction}:${armies[owner].faction}`,
  };
}

/** The games' counts summed with the decay (newest game weight 1). */
export function decayedModel(games: readonly StoredGame[]): OpponentModel {
  const model = emptyModel();
  const add = (into: Count, c: Count | undefined, w: number) => {
    if (!c) return;
    into[0] += w * c[0];
    into[1] += w * c[1];
  };
  games.forEach((g, i) => {
    const w = DECAY ** (games.length - 1 - i);
    CHARGE_BUCKETS.forEach((_, b) => add(model.charge[b]!, g.charge[b], w));
    for (const [k, c] of Object.entries(g.targets)) add((model.targets[k] ??= [0, 0]), c, w);
    for (const [k, c] of Object.entries(g.commands)) add((model.commands[k] ??= [0, 0]), c, w);
  });
  const r = (c: Count): Count => [round2(c[0]), round2(c[1])];
  return {
    charge: model.charge.map(r),
    targets: Object.fromEntries(
      Object.keys(model.targets)
        .sort()
        .map((k) => [k, r(model.targets[k]!)]),
    ),
    commands: Object.fromEntries(
      Object.keys(model.commands)
        .sort()
        .map((k) => [k, r(model.commands[k]!)]),
    ),
  };
}

/**
 * The relative adjustment of each champion weight (`weights[j] * (1 + delta[j])`), fitted from
 * the stored positions: a weighted logistic regression of the NPC's result on the champion's
 * per-feature contributions `z_j = w_j x_j`, as `t * sum(z) + sum(u_j z_j) + b_m`. `t` carries
 * the champion's own evaluation; `u_j / t` is how much more (or less) feature j predicted the
 * result. The `u` are penalised (pulled toward the champion), the result shrunk by the games
 * seen, and clamped to ±`DELTA_BOUND`. Deterministic: fixed Newton steps.
 *
 * `b_m` is one intercept per matchup (`StoredGame.matchup`; games without one share a single
 * intercept), so the fit compares positions only within a matchup. With one intercept for all,
 * a feature whose level differs between the armies the NPC plays (threatBalance: about +18 as
 * the 2026 Seraphon, -9 as Sylvaneth) took the credit for the armies' different win rates
 * (80% and 50% against the owner stand-in), a result of the matchup that weighting the
 * feature cannot change, and was pushed to the clamp.
 */
export function fitWeightDelta(
  games: readonly StoredGame[],
  names: readonly string[],
  weights: Readonly<Record<string, number>>,
): Record<string, number> {
  const keys = Object.keys(weights)
    .filter((k) => weights[k] !== 0)
    .sort();
  if (keys.length === 0) return {};
  const col = keys.map((k) => names.indexOf(k));
  const matchups = [...new Set(games.map((g) => g.matchup ?? ''))].sort();
  const rows: { z: number[]; y: number; w: number; m: number }[] = [];
  let effective = 0;
  games.forEach((g, i) => {
    const w = DECAY ** (games.length - 1 - i);
    if (g.x.length > 0) effective += w;
    for (const x of g.x) {
      rows.push({
        z: keys.map((k, j) => (col[j]! >= 0 ? weights[k]! * (x[col[j]!] ?? 0) : 0)),
        y: g.result,
        w,
        m: matchups.indexOf(g.matchup ?? ''),
      });
    }
  });
  const zero = Object.fromEntries(keys.map((k) => [k, 0]));
  const ys = new Set(rows.map((r) => r.y));
  if (rows.length < 2 || ys.size < 2) return zero;
  // Columns: the u's (one per weight), then sum(z) for t, then an intercept per matchup.
  const d = keys.length + 1 + matchups.length;
  const xs = rows.map((r) => [
    ...r.z,
    r.z.reduce((s, v) => s + v, 0),
    ...matchups.map((_, m) => (m === r.m ? 1 : 0)),
  ]);
  const scale = new Array<number>(d).fill(0);
  let total = 0;
  rows.forEach((r, i) => {
    total += r.w;
    for (let j = 0; j < d; j++) scale[j]! += r.w * xs[i]![j]! ** 2;
  });
  for (let j = 0; j < d; j++) scale[j] = scale[j]! > 0 ? Math.sqrt(scale[j]! / total) : 1;
  const zs = xs.map((x) => x.map((v, j) => v / scale[j]!));
  const l2 = keys.map(() => DELTA_L2).concat(new Array<number>(1 + matchups.length).fill(0.01));
  let theta = new Array<number>(d).fill(0);
  for (let step = 0; step < 25; step++) {
    const grad = theta.map((t, j) => -l2[j]! * t);
    const hess = theta.map((_, j) => theta.map((__, k) => (j === k ? -l2[j]! : 0)));
    zs.forEach((z, i) => {
      const { y, w } = rows[i]!;
      const p = 1 / (1 + Math.exp(-z.reduce((s, v, j) => s + v * theta[j]!, 0)));
      const ww = w / total;
      for (let j = 0; j < d; j++) {
        grad[j]! += ww * (y - p) * z[j]!;
        for (let k = 0; k < d; k++) hess[j]![k]! -= ww * p * (1 - p) * z[j]! * z[k]!;
      }
    });
    let stepVec: number[];
    try {
      stepVec = solve(
        hess.map((r) => r.map((v) => -v)),
        grad,
      );
    } catch {
      return zero;
    }
    theta = theta.map((t, j) => t + stepVec[j]!);
  }
  const t = theta[keys.length]! / scale[keys.length]!;
  if (!(t > 1e-9)) return zero;
  const shrink = effective / (effective + PULL_GAMES);
  const out: Record<string, number> = {};
  keys.forEach((k, j) => {
    const raw = (theta[j]! / scale[j]! / t) * shrink;
    const v = Math.max(-DELTA_BOUND, Math.min(DELTA_BOUND, Number.isFinite(raw) ? raw : 0));
    out[k] = Math.round(v * 1000) / 1000;
  });
  return out;
}

/** Re-derives the opponent model and the weight adjustment from the stored games. */
function rebuild(memory: NpcMemory, champion: NpcConfig): NpcMemory {
  return {
    ...memory,
    opponentModel: decayedModel(memory.games),
    weightDelta: fitWeightDelta(memory.games, memory.features, champion.weights),
  };
}

/** Byte size of the stored JSON. */
export function memoryBytes(memory: NpcMemory): number {
  return JSON.stringify(memory).length;
}

/**
 * Keeps the memory under `MAX_BYTES`: the oldest games' positions are thinned first (a game's
 * owner counts are kept as long as possible).
 */
function compact(memory: NpcMemory): NpcMemory {
  let m = memory;
  while (memoryBytes(m) >= MAX_BYTES) {
    const i = m.games.findIndex((g) => g.x.length > 1);
    if (i >= 0) {
      const games = m.games.slice();
      games[i] = { ...games[i]!, x: games[i]!.x.slice(1) };
      m = { ...m, games };
    } else if (m.games.length > 1) {
      m = { ...m, games: m.games.slice(1) };
    } else break;
  }
  return m;
}

/**
 * The memory after one more finished game: appended (once per record), the last `MAX_GAMES`
 * kept, the model and the adjustment re-derived, kept under `MAX_BYTES`.
 */
export function learnGame(memory: NpcMemory, game: StoredGame, champion: NpcConfig): NpcMemory {
  if (memory.games.some((g) => g.id === game.id)) return memory;
  const games = [...memory.games, game].slice(-MAX_GAMES);
  const m = compact(rebuild({ ...memory, games }, champion));
  // Thinning positions may move the fit a little: fit once more on what is stored.
  return m.games === games ? m : rebuild(m, champion);
}

/** Maps a stored position from the names it was stored under to `FEATURE_NAMES` (missing: 0). */
function remap(x: readonly number[], from: readonly string[]): number[] {
  return FEATURE_NAMES.map((name) => {
    const i = from.indexOf(name);
    return i >= 0 ? (x[i] ?? 0) : 0;
  });
}

const parseOr = <T>(schema: z.ZodType<T>, v: unknown, fallback: T): T => {
  const r = schema.safeParse(v);
  return r.success ? r.data : fallback;
};

/**
 * Loads a stored memory (any version) for `champion` under `rulesVersion`. Nothing is wiped:
 * unreadable parts are re-derived from what does parse (a game that fails to parse is the only
 * thing left out, since nothing can be read from it). When the champion's version or the rules
 * version differ, or the feature names changed, the games are carried over (positions mapped by
 * feature name), the opponent model re-derived from them (or kept when no game carries counts)
 * and the weight adjustment re-fitted against `champion`'s weights (or, with no positions,
 * kept as the relative adjustment it was, clamped to ±15%).
 */
export function migrateMemory(raw: unknown, champion: NpcConfig, rulesVersion: number): NpcMemory {
  const whole = NpcMemorySchema.safeParse(raw);
  if (
    whole.success &&
    whole.data.npcVersion === champion.version &&
    whole.data.rulesVersion === rulesVersion &&
    whole.data.features.join() === FEATURE_NAMES.join()
  ) {
    return whole.data;
  }
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const names = parseOr(z.array(z.string()), o.features, [...FEATURE_NAMES]);
  const games = (Array.isArray(o.games) ? o.games : [])
    .flatMap((g) => {
      const r = StoredGameSchema.safeParse(g);
      return r.success ? [r.data] : [];
    })
    .map((g) => ({ ...g, x: g.x.map((x) => remap(x, names)) }))
    .slice(-MAX_GAMES);
  const storedModel = parseOr(ModelSchema, o.opponentModel, emptyModel());
  const storedDelta = parseOr(z.record(z.string(), z.number()), o.weightDelta, {});
  const base: NpcMemory = {
    npcVersion: champion.version,
    rulesVersion,
    features: [...FEATURE_NAMES],
    games,
    opponentModel: games.length > 0 ? decayedModel(games) : storedModel,
    weightDelta: {},
  };
  const positions = games.some((g) => g.x.length > 0);
  const weightDelta = positions
    ? fitWeightDelta(games, base.features, champion.weights)
    : Object.fromEntries(
        Object.keys(champion.weights)
          .filter((k) => k in storedDelta)
          .sort()
          .map((k) => [k, Math.max(-DELTA_BOUND, Math.min(DELTA_BOUND, storedDelta[k]!))]),
      );
  return compact({ ...base, weightDelta });
}

/** The champion with the memory's weight adjustment (each weight within ±15%). */
export function adaptedConfig(champion: NpcConfig, memory: NpcMemory): NpcConfig {
  const weights: Record<string, number> = {};
  for (const [k, w] of Object.entries(champion.weights)) {
    const d = Math.max(-DELTA_BOUND, Math.min(DELTA_BOUND, memory.weightDelta[k] ?? 0));
    weights[k] = d === 0 ? w : w * (1 + d);
  }
  return { ...champion, weights };
}

/**
 * What the NPC plays with for a game: the adapted config and the opponent context. A memory
 * with no games is the champion exactly (no context).
 */
export function adaptedNpc(
  champion: NpcConfig,
  memory: NpcMemory | null | undefined,
): { config: NpcConfig; opponent: OpponentContext | null } {
  if (!memory || memory.games.length === 0) return { config: champion, opponent: null };
  return {
    config: adaptedConfig(champion, memory),
    opponent: opponentContext(memory.opponentModel),
  };
}
