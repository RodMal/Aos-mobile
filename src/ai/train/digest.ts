/**
 * Digests of players' games (RG5): what a finished game says, written down so that it still reads
 * after the rules change. `pnpm games:digest` copies this file into the last commit of `main` with
 * a game's own `RULES_VERSION` and replays the game there, so **import only what has existed since
 * the first game was stored** (`engine/index.js`, `battlefieldForPlan`, `evaluate.js`).
 *
 * A digest holds, for the whole game: who won and by how much; for each turn, the evaluation's
 * features at its start; the VP scored by round and by reason; the units lost and when; how often
 * each kind of action was taken. It also keeps the state at each of the NPC's own turn starts
 * (`starts`): today's engine can play on from one when it still accepts it (`carryForward` in
 * `carry.ts`).
 *
 * Pure: no clock, no I/O.
 */
import {
  createEngine,
  createScenario,
  type Action,
  type Engine,
  type GameState,
  type PlayerId,
} from '../../engine/index.js';
import { battlefieldForPlan } from '../../rules/battleplans/index.js';
import { features } from '../evaluate.js';

/** What the replay needs of a stored record (`OwnerRecord` in `games.ts`). */
export interface DigestInput {
  rules: number;
  seed: number;
  humanPlayer: PlayerId;
  deploy?: true;
  battleplan?: string;
  lists?: unknown;
  actions: readonly unknown[];
}

/** One player's turn. */
export interface DigestTurn {
  round: number;
  turnIndex: 0 | 1;
  active: PlayerId;
  /** `features` for player 0 at the turn's first decision, in `FEATURE_NAMES` order. */
  x: number[];
  /** VP of both players before the turn. */
  vp: [number, number];
  /** Objectives each player holds at the turn's first decision. */
  held: [number, number];
}

export interface DigestLoss {
  unit: string;
  owner: PlayerId;
  points: number;
  round: number;
  /** Whose turn it was. */
  active: PlayerId;
  phase: string;
}

/** One of the person's own turns. */
export interface DigestOwnTurn {
  /** Its first main decision. */
  start: GameState;
  /** The state right after the action that ended it, end-of-turn scoring included. */
  end: GameState;
  /** What the person did in it, by `phase.kind`. */
  actions: Record<string, number>;
}

export interface GameDigest {
  rules: number;
  seed: number;
  battleplan: string;
  deploy: boolean;
  humanPlayer: PlayerId;
  /** The lists as they were played, player 0's first. */
  lists: unknown;
  /** The armies' faction ids, player 0's first. */
  factions: [string, string];
  winner: PlayerId | 'draw';
  vp: [number, number];
  turns: DigestTurn[];
  losses: DigestLoss[];
  /** VP scored: by player, round and reason. */
  scores: { player: PlayerId; round: number; vp: number; reason: string }[];
  /** Actions by player and `round.phase.kind`. */
  actions: [Record<string, number>, Record<string, number>];
  /** The state at the start of the battle and of each of the NPC's own turns. */
  starts: GameState[];
  /** The person's own turns (RG11). */
  own: DigestOwnTurn[];
}

/** The battleplan of a record that names none (saved before plans could be picked). */
const DEFAULT_PLAN = 'into-the-fire';

/** `move.run`, `ability.<id>`, `command.rally`, `charge`. */
function kindOf(a: Action): string {
  if (a.t === 'move') return `move.${a.kind}`;
  if (a.t === 'command') return `command.${a.command}`;
  if (a.t === 'ability') return `ability.${a.abilityId}`;
  return a.t;
}

/** The digest of `game`, or why it has none: an illegal action or no end. */
export function digestGame(
  game: DigestInput,
  defaultLists: unknown,
): GameDigest | { error: string } {
  const battleplan = game.battleplan ?? DEFAULT_PLAN;
  let engine: Engine;
  let state: GameState;
  try {
    const lists = (game.lists ?? defaultLists) as Parameters<typeof createScenario>[0];
    engine = createEngine(createScenario(lists, { battlefield: battlefieldForPlan(battleplan) }));
    state = engine.newGame(game.seed, game.deploy ? { deploy: true } : undefined);
  } catch (e) {
    return { error: `set-up: ${String(e)}` };
  }
  const npc = (1 - game.humanPlayer) as PlayerId;
  const turns: DigestTurn[] = [];
  const losses: DigestLoss[] = [];
  const scores: GameDigest['scores'] = [];
  const actions: GameDigest['actions'] = [{}, {}];
  const starts: GameState[] = [];
  const own: DigestOwnTurn[] = [];
  let mineNow: DigestOwnTurn | null = null;
  let turn = '';
  let n = 0;
  try {
    for (const raw of game.actions) {
      const d = engine.decision(state);
      if (!d) return { error: `the game was over before action ${n}` };
      const key = `${state.round}:${state.turnIndex}`;
      if (d.kind === 'main' && key !== turn) {
        turn = key;
        const held: [number, number] = [0, 0];
        for (const o of state.objectives) if (o.controller !== null) held[o.controller]++;
        turns.push({
          round: state.round,
          turnIndex: state.turnIndex,
          active: state.active,
          x: features(engine, state, 0),
          vp: [state.players[0].vp, state.players[1].vp],
          held,
        });
        if (turns.length === 1 || state.active === npc) starts.push(state);
        if (state.active !== npc) own.push((mineNow = { start: state, end: state, actions: {} }));
      }
      const action = raw as Action;
      const at = `${state.round}.${state.phase}.${kindOf(action)}`;
      const mine = actions[d.player];
      mine[at] = (mine[at] ?? 0) + 1;
      const before = state;
      const out = engine.apply(state, action);
      state = out.state;
      if (mineNow) {
        if (d.player !== npc) {
          const kind = `${before.phase}.${kindOf(action)}`;
          mineNow.actions[kind] = (mineNow.actions[kind] ?? 0) + 1;
        }
        mineNow.end = state;
        const over = state.round !== before.round || state.turnIndex !== before.turnIndex;
        if (over) mineNow = null;
      }
      for (const e of out.events) {
        if (e.t === 'score') {
          scores.push({ player: e.player, round: before.round, vp: e.vp, reason: e.reason });
        } else if (e.t === 'damage' && e.destroyed) {
          const u = before.units[e.unit] ?? state.units[e.unit];
          if (!u) continue;
          losses.push({
            unit: u.name,
            owner: u.owner,
            points: engine.scenario.profiles[u.profileId]?.points ?? 0,
            round: before.round,
            active: before.active,
            phase: before.phase,
          });
        }
      }
      n++;
    }
  } catch (e) {
    return { error: `action ${n} of ${game.actions.length}: ${String(e)}` };
  }
  if (engine.decision(state) !== null || state.winner === null) {
    return { error: `the game is not over after its ${n} actions` };
  }
  const [a, b] = engine.scenario.armies;
  return {
    rules: game.rules,
    seed: game.seed,
    battleplan,
    deploy: game.deploy === true,
    humanPlayer: game.humanPlayer,
    lists: game.lists ?? defaultLists,
    factions: [a.faction, b.faction],
    winner: state.winner,
    vp: [state.players[0].vp, state.players[1].vp],
    turns,
    losses,
    scores,
    actions,
    starts,
    own,
  };
}
