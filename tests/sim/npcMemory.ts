/**
 * M5m offline test harness: a scripted owner stand-in, the NPC learning from games against it,
 * and matches of the adapted NPC and the champion. Shared by `npc-memory-owner.test.ts` and
 * `npc-memory-baseline.test.ts`, which run in different CI shards.
 *
 * The owner stand-in is the baseline with one quirk: it never spends command points in
 * reactions (no All-out Defence, Counter-charge, Redeploy, Covering Fire, Rally or Magical
 * Intervention when offered). The NPC learns from 20 games against it (training seeds 101-110,
 * both sides, never the test seeds), then plays the test seeds.
 */
import { chooseAction } from '../../src/ai/baseline.js';
import { withCiBudget } from '../../src/ai/gate.js';
import { chooseNpcAction, loadChampion, type NpcConfig } from '../../src/ai/index.js';
import {
  adaptedNpc,
  emptyMemory,
  learnGame,
  observeRecord,
  type NpcMemory,
} from '../../src/ai/memory.js';
import type { Policy } from '../../src/ai/search.js';
import { playMatch, type NpcSpec } from '../../src/ai/selfplay.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../src/data/lists.js';
import {
  createEngine,
  createScenario,
  type Action,
  type PlayerId,
} from '../../src/engine/index.js';
import { RULES_VERSION } from '../../src/ui/game/rulesVersion.js';

export const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);

/** The champion at the CI search budget (as the gate plays it). */
export const champion: NpcConfig = withCiBudget(loadChampion());

/** The owner stand-in: the baseline, but it never uses a command in a reaction. */
export const scriptedOwner: Policy = (e, s) => {
  const base = chooseAction(e, s);
  return e.decision(s)?.kind === 'reaction' && base.t === 'command' ? { t: 'pass' } : base;
};

export const TRAINING_SEEDS = { from: 101, count: 10 };
export const TEST_SEEDS = { from: 1, count: 20 };

/** The memory after the NPC (the champion) played the owner on the training seeds. */
export function learnFromOwner(): NpcMemory {
  let memory = emptyMemory(champion, RULES_VERSION);
  for (let seed = TRAINING_SEEDS.from; seed < TRAINING_SEEDS.from + TRAINING_SEEDS.count; seed++) {
    for (const owner of [0, 1] as const) {
      const npcs: [NpcSpec, NpcSpec] =
        owner === 0 ? [scriptedOwner, champion] : [champion, scriptedOwner];
      const actions: Action[] = [];
      let state = engine.newGame(seed);
      for (let i = 0; i < 20_000; i++) {
        const d = engine.decision(state);
        if (!d) break;
        const npc = npcs[d.player];
        const action =
          typeof npc === 'function'
            ? npc(engine, state)
            : npc === 'baseline'
              ? chooseAction(engine, state)
              : chooseNpcAction(engine, state, npc);
        actions.push(action);
        state = engine.apply(state, action).state;
      }
      const game = observeRecord(engine, { seed, humanPlayer: owner, actions }, state.winner);
      memory = learnGame(memory, game, champion);
    }
  }
  return memory;
}

/** The adapted NPC: the champion with the memory's weight adjustment and owner model. */
export function adapted(memory: NpcMemory): Policy {
  const { config, opponent } = adaptedNpc(champion, memory);
  return (e, s) => chooseNpcAction(e, s, config, opponent);
}

export interface Tally {
  games: number;
  wins: number;
  margin: number;
}

/** `npc` against `opponent` on the test seeds, each seed with both sides. */
export function tally(npc: NpcSpec, opponent: NpcSpec): Tally {
  const t: Tally = { games: 0, wins: 0, margin: 0 };
  for (let seed = TEST_SEEDS.from; seed < TEST_SEEDS.from + TEST_SEEDS.count; seed++) {
    for (const side of [0, 1] as PlayerId[]) {
      const r = playMatch(engine, seed, side === 0 ? [npc, opponent] : [opponent, npc]);
      t.games++;
      if (r.winner === side) t.wins++;
      t.margin += r.sides[side].vp - r.sides[1 - side]!.vp;
    }
  }
  return t;
}

export const line = (name: string, t: Tally): string =>
  `${name}: ${t.wins}/${t.games} wins, mean margin ${(t.margin / t.games).toFixed(2)} VP`;

const [SHARD, SHARDS] = (process.env.SIM_SHARD ?? '1/1').split('/').map(Number) as [number, number];

/** True when this CI shard runs the test assigned to `shard` (every test runs unsharded). */
export const inShard = (shard: number): boolean =>
  SHARDS === 1 || (shard - 1) % SHARDS === SHARD - 1;
