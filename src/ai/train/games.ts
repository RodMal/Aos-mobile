/**
 * The owner's finished games as training input (M5h). `pnpm train GAMES=<file>` reads a JSON
 * file holding a list of games, each either a saved `GameRecord` (`{ v, rules, seed,
 * humanPlayer, deploy?, actions }`) or the game store's upload envelope (`{ schemaVersion,
 * rulesVersion, npcVersion, deviceId, record }`, M5o) around one. `GAMES=remote` (fetching from
 * the store) arrives with M5o.
 *
 * Only games played under the current rules version are used: older actions may replay into a
 * different game. Only games of the training engine's two armies are used (DK8): a game with
 * another faction, such as Daughters of Khaine, would replay as a different game. A game that does not replay legally, or does not finish, is skipped.
 *
 * Pure: the caller reads the file and passes the parsed JSON.
 */
import { z } from 'zod';
import type { Action, Engine, GameState } from '../../engine/index.js';
import { isSampled, labelPositions, type Position } from './positions.js';

const RecordSchema = z.object({
  v: z.literal(1),
  rules: z.number().int(),
  seed: z.number().int(),
  humanPlayer: z.union([z.literal(0), z.literal(1)]),
  deploy: z.literal(true).optional(),
  actions: z.array(z.looseObject({ t: z.string() })),
  lists: z.array(z.looseObject({ faction: z.string() })).optional(),
});

const EnvelopeSchema = z.object({
  schemaVersion: z.number().int(),
  rulesVersion: z.number().int(),
  npcVersion: z.number().int(),
  deviceId: z.string(),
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

export interface OwnerGamesResult {
  positions: Position[];
  used: number;
  skipped: number;
}

/** Labelled positions from the owner's games played under `rulesVersion`. */
export function ownerGamePositions(
  engine: Engine,
  records: readonly OwnerRecord[],
  rulesVersion: number,
): OwnerGamesResult {
  const positions: Position[] = [];
  let used = 0;
  let skipped = 0;
  for (const r of records) {
    const sameArmies =
      !r.lists || r.lists.every((l, i) => l.faction === engine.scenario.armies[i]?.faction);
    const game = r.rules === rulesVersion && sameArmies ? replayRecord(engine, r) : null;
    if (!game) {
      skipped++;
      continue;
    }
    used++;
    positions.push(...labelPositions(engine, game.states, game.end));
  }
  return { positions, used, skipped };
}
