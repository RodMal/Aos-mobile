/**
 * Players' finished games as training input (M5h). `pnpm train GAMES=<file>` reads a JSON file
 * holding a list of games, each either a saved `GameRecord` (`{ v, rules, seed, humanPlayer,
 * deploy?, battleplan?, lists?, actions }`) or the app's upload envelope (`UploadBody` in
 * `src/ui/game/upload.ts`) around one.
 *
 * Each game replays on the lists and the battleplan it was played with, whichever factions those
 * are. A game is skipped, and counted by reason (`SkipReason`), when it was played under other
 * rules (its actions may replay into a different game), played a private pack, names lists or a
 * battleplan the app does not allow, or does not replay legally to its end.
 *
 * Pure: the caller reads the file and passes the parsed JSON.
 */
import { z } from 'zod';
import { BATTLEPLANS, DEFAULT_BATTLEPLAN_ID, type BattleplanId } from '../../data/battlefield.js';
import { ArmyListSchema } from '../../data/listSchema.js';
import type { Action, Engine, GameState } from '../../engine/index.js';
import { checkList } from '../../rules/army/legality.js';
import { engineCache, type ListPair } from './engines.js';
import { isSampled, labelPositions, type Position } from './positions.js';

const RecordSchema = z.object({
  v: z.literal(1),
  rules: z.number().int(),
  seed: z.number().int(),
  humanPlayer: z.union([z.literal(0), z.literal(1)]),
  deploy: z.literal(true).optional(),
  battleplan: z.string().max(100).optional(),
  lists: z.tuple([ArmyListSchema, ArmyListSchema]).optional(),
  packs: z.array(z.looseObject({ id: z.string() })).optional(),
  actions: z.array(z.looseObject({ t: z.string() })),
});

const EnvelopeSchema = z.object({
  /** The data schema's version, as the app sends it (`SCHEMA_VERSION`, a string). */
  schemaVersion: z.union([z.string(), z.number().int()]),
  rulesVersion: z.number().int(),
  npcVersion: z.number().int(),
  /** Absent in a file made for sharing without it. */
  deviceId: z.string().optional(),
  record: RecordSchema,
});

export const OwnerGamesSchema = z.union([
  z.array(z.union([EnvelopeSchema, RecordSchema])),
  z.object({ games: z.array(z.union([EnvelopeSchema, RecordSchema])) }),
]);

export type OwnerRecord = z.infer<typeof RecordSchema>;

/** The records in a parsed games file (throws a zod error on a malformed file). */
export function parseOwnerGames(json: unknown): OwnerRecord[] {
  const parsed = OwnerGamesSchema.parse(json);
  const list = Array.isArray(parsed) ? parsed : parsed.games;
  return list.map((g) => ('record' in g ? g.record : g));
}

/** Replays `record`; null when an action is illegal or the game does not finish. */
export function replayRecord(
  engine: Engine,
  record: OwnerRecord,
): { states: GameState[]; end: GameState } | null {
  let state = engine.newGame(record.seed, record.deploy ? { deploy: true } : undefined);
  const states: GameState[] = [];
  try {
    for (const action of record.actions) {
      if (isSampled(engine, state)) states.push(state);
      state = engine.apply(state, action as unknown as Action).state;
    }
  } catch {
    // An illegal or malformed action: the record does not replay under these rules.
    return null;
  }
  if (engine.decision(state) !== null) return null;
  return { states, end: state };
}

/**
 * Why a game was left out: another rules version (`rules`), a private pack (`pack`), a list or
 * battleplan the app does not allow (`setup`), or a replay that is illegal or stops before the
 * end (`replay`).
 */
export type SkipReason = 'rules' | 'pack' | 'setup' | 'replay';

export interface OwnerGamesResult {
  positions: Position[];
  used: number;
  skipped: number;
  /** The skipped games by reason. */
  reasons: Record<SkipReason, number>;
}

/** A players' game replayed on its own lists and battleplan. */
export interface ReplayedGame {
  record: OwnerRecord;
  engine: Engine;
  /** The states at each `main` decision, in order. */
  states: GameState[];
  end: GameState;
}

/**
 * Replays the players' games played under `rulesVersion`, and counts the ones left out. `engine`
 * is the default matchup: a record without lists (saved before they could be picked) replays on
 * its lists.
 */
export function replayGames(
  engine: Engine,
  records: readonly OwnerRecord[],
  rulesVersion: number,
): { games: ReplayedGame[]; reasons: Record<SkipReason, number> } {
  const games: ReplayedGame[] = [];
  const reasons: Record<SkipReason, number> = { rules: 0, pack: 0, setup: 0, replay: 0 };
  const engineOf = engineCache();
  for (const r of records) {
    if (r.rules !== rulesVersion) {
      reasons.rules++;
      continue;
    }
    if (r.packs?.length) {
      reasons.pack++;
      continue;
    }
    const setup = setupOf(engine, r);
    if (!setup) {
      reasons.setup++;
      continue;
    }
    const on = engineOf(setup.lists, setup.battleplan);
    const game = replayRecord(on, r);
    if (!game) {
      reasons.replay++;
      continue;
    }
    games.push({ record: r, engine: on, ...game });
  }
  return { games, reasons };
}

/** Labelled positions from the players' games (`replayGames`). */
export function ownerGamePositions(
  engine: Engine,
  records: readonly OwnerRecord[],
  rulesVersion: number,
): OwnerGamesResult {
  const { games, reasons } = replayGames(engine, records, rulesVersion);
  return {
    positions: games.flatMap((g) => labelPositions(g.engine, g.states, g.end)),
    used: games.length,
    skipped: records.length - games.length,
    reasons,
  };
}

/** The lists and battleplan `record` was played with; null when the app would not allow them. */
function setupOf(
  engine: Engine,
  record: OwnerRecord,
): { lists: ListPair; battleplan: BattleplanId } | null {
  const plan = record.battleplan ?? DEFAULT_BATTLEPLAN_ID;
  const known = BATTLEPLANS.find((b) => b.id === plan && b.implemented);
  if (!known) return null;
  const [a, b] = engine.scenario.armies;
  if (!record.lists) return { lists: [a.list, b.list], battleplan: known.id };
  const lists = record.lists as ListPair;
  return lists.every((l) => checkList(l).legal) ? { lists, battleplan: known.id } : null;
}
