/** M5m: the NPC's memory of the owner's games (bounds, decay, migration, hashing). */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type Action, type GameState } from '../engine/index.js';
import { startGame } from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { FEATURE_NAMES } from './evaluate.js';
import { chooseNpcAction, loadChampion, type NpcConfig } from './index.js';
import {
  DECAY,
  DELTA_BOUND,
  MAX_BYTES,
  MAX_GAMES,
  adaptedConfig,
  adaptedNpc,
  decayedModel,
  emptyMemory,
  fitWeightDelta,
  learnGame,
  memoryBytes,
  memoryHash,
  migrateMemory,
  observeRecord,
  recordId,
  type NpcMemory,
  type StoredGame,
} from './memory.js';
import { CHARGE_BUCKETS } from './opponent.js';

const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);
const champion = loadChampion();
const RULES = 38;

/** A synthetic stored game: `vp` drives both the first feature and the result. */
function game(i: number, opts: { won?: boolean; positions?: number } = {}): StoredGame {
  const won = opts.won ?? i % 3 !== 0;
  return {
    id: `g${i}`,
    result: won ? 1 : 0,
    charge: CHARGE_BUCKETS.map((_, b) => [b < 3 ? 2 : 0, 2]),
    targets: { hero: [1, 3], other: [2, 3] },
    commands: { allOutDefence: [0, 4], redeploy: [1, 2] },
    x: Array.from({ length: opts.positions ?? 5 }, (_, r) =>
      FEATURE_NAMES.map((_, j) =>
        j === 0 ? (won ? 3 : -3) + r - 2 : Math.round(((i * 7 + r * 3 + j) % 11) - 5) / 10,
      ),
    ),
  };
}

function learnAll(n: number, base: NpcMemory = emptyMemory(champion, RULES)): NpcMemory {
  let m = base;
  for (let i = 0; i < n; i++) m = learnGame(m, game(i), champion);
  return m;
}

/** A finished baseline game: its actions and final state. */
function baselineGame(seed: number): { actions: Action[]; end: GameState } {
  // From the very start, as the app records it (the pre-battle choices included).
  let s = engine.newGame(seed);
  const actions: Action[] = [];
  while (engine.decision(s)) {
    const a = chooseAction(engine, s);
    actions.push(a);
    s = engine.apply(s, a).state;
  }
  return { actions, end: s };
}

describe('the memory', () => {
  it('is empty at first, and an empty memory plays the champion exactly', () => {
    const m = emptyMemory(champion, RULES);
    expect(m).toMatchObject({ npcVersion: champion.version, rulesVersion: RULES, games: [] });
    const npc = adaptedNpc(champion, m);
    expect(npc.config).toBe(champion);
    expect(npc.opponent).toBeNull();
  });

  it('learns a game once', () => {
    const one = learnGame(emptyMemory(champion, RULES), game(1), champion);
    expect(learnGame(one, game(1), champion)).toBe(one);
    expect(one.games).toHaveLength(1);
  });

  it('keeps only the last 50 games, newest last, under 20 KB', () => {
    const m = learnAll(MAX_GAMES + 12);
    expect(m.games).toHaveLength(MAX_GAMES);
    expect(m.games[0]!.id).toBe('g12');
    expect(m.games.at(-1)!.id).toBe(`g${MAX_GAMES + 11}`);
    expect(memoryBytes(m)).toBeLessThan(MAX_BYTES);
  });

  it('thins old positions to stay under 20 KB when games are large', () => {
    let m = emptyMemory(champion, RULES);
    for (let i = 0; i < MAX_GAMES; i++) m = learnGame(m, game(i, { positions: 12 }), champion);
    expect(memoryBytes(m)).toBeLessThan(MAX_BYTES);
    expect(m.games).toHaveLength(MAX_GAMES);
    // The newest game keeps all its positions; the oldest lost some.
    expect(m.games.at(-1)!.x).toHaveLength(12);
    expect(m.games[0]!.x.length).toBeLessThan(12);
  });

  it('decays older games: the newest counts 1, each older one DECAY times less', () => {
    const a = { ...game(0), commands: { rally: [1, 1] as [number, number] } };
    const b = { ...game(1), commands: { rally: [0, 1] as [number, number] } };
    const model = decayedModel([a, b]);
    expect(model.commands.rally![0]).toBeCloseTo(DECAY, 2);
    expect(model.commands.rally![1]).toBeCloseTo(1 + DECAY, 2);
  });

  it('clamps the weight adjustment to ±15% and pulls it toward the champion', () => {
    // Positions where only one feature decides the result: the fit wants a large change.
    const extreme = Array.from({ length: 40 }, (_, i) => game(i, { won: i % 2 === 0 }));
    const delta = fitWeightDelta(extreme, FEATURE_NAMES, champion.weights);
    for (const v of Object.values(delta)) expect(Math.abs(v)).toBeLessThanOrEqual(DELTA_BOUND);
    expect(Object.values(delta).some((v) => v !== 0)).toBe(true);
    // Fewer games: pulled closer to the champion.
    const few = fitWeightDelta(extreme.slice(-4), FEATURE_NAMES, champion.weights);
    const size = (d: Record<string, number>) =>
      Object.values(d).reduce((s, v) => s + Math.abs(v), 0);
    expect(size(few)).toBeLessThan(size(delta));
    // Every adapted weight stays within 15% of the champion's.
    const cfg = adaptedConfig(champion, { ...emptyMemory(champion, RULES), weightDelta: delta });
    for (const [k, w] of Object.entries(champion.weights)) {
      expect(Math.abs(cfg.weights[k]! - w)).toBeLessThanOrEqual(Math.abs(w) * DELTA_BOUND + 1e-9);
    }
  });

  it('fits the adjustment within each matchup, not on the armies’ different results', () => {
    // As one army the NPC wins 4 games in 5, as the other 1 in 2; tacticProgress sits at a
    // different level for each army and says nothing about the result within an army.
    const games: StoredGame[] = Array.from({ length: 40 }, (_, i) => {
      const first = i % 2 === 0;
      const won = first ? i % 10 !== 0 : i % 4 === 1;
      return {
        ...game(i),
        result: won ? 1 : 0,
        x: Array.from({ length: 5 }, (_, r) =>
          FEATURE_NAMES.map((n) =>
            n === 'vpDiff'
              ? (won ? 1 : -1) * r + (r % 2 ? 2 : -2)
              : n === 'tacticProgress'
                ? first
                  ? 0.24
                  : -0.7
                : 0,
          ),
        ),
        matchup: first ? 'seraphon:sylvaneth' : 'sylvaneth:seraphon',
      };
    });
    const within = fitWeightDelta(games, FEATURE_NAMES, champion.weights);
    expect(Math.abs(within.tacticProgress!)).toBeLessThan(0.005);
    // Pooled (games stored without a matchup), the feature takes the credit for the armies.
    const pooled = games.map(({ matchup: _, ...g }) => g);
    expect(fitWeightDelta(pooled, FEATURE_NAMES, champion.weights).tacticProgress).toBeGreaterThan(
      0.01,
    );
  });

  it('clamps a stored adjustment beyond ±15% when it is applied', () => {
    const m = { ...emptyMemory(champion, RULES), weightDelta: { aliveShare: 0.9 } };
    expect(adaptedConfig(champion, m).weights.aliveShare).toBeCloseTo(
      champion.weights.aliveShare! * 1.15,
    );
  });

  it('has a stable hash that changes with the memory', () => {
    const m = learnAll(3);
    expect(memoryHash(m)).toBe(memoryHash(JSON.parse(JSON.stringify(m)) as NpcMemory));
    expect(memoryHash(m)).not.toBe(memoryHash(learnGame(m, game(9), champion)));
    expect(memoryHash(m)).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('migration', () => {
  const next: NpcConfig = {
    ...champion,
    version: champion.version + 1,
    weights: { ...champion.weights, aliveShare: 20, threatBalance: 0.2 },
  };

  it('memory written under champion vN loads and is applied under vN+1', () => {
    const old = learnAll(20);
    const stored = JSON.parse(JSON.stringify(old)) as unknown;
    const m = migrateMemory(stored, next, RULES);
    expect(m.npcVersion).toBe(next.version);
    // Kept: the games and the opponent model.
    expect(m.games.map((g) => g.id)).toEqual(old.games.map((g) => g.id));
    expect(m.opponentModel).toEqual(old.opponentModel);
    // Re-fitted against the new champion's weights, still within ±15%.
    expect(m.weightDelta).toEqual(fitWeightDelta(old.games, FEATURE_NAMES, next.weights));
    for (const v of Object.values(m.weightDelta)) {
      expect(Math.abs(v)).toBeLessThanOrEqual(DELTA_BOUND);
    }
    // Applied: the adapted NPC has the new champion's switches, adjusted weights and a model.
    const npc = adaptedNpc(next, m);
    expect(npc.config.version).toBe(next.version);
    expect(npc.config.weights).not.toEqual(next.weights);
    expect(npc.opponent).not.toBeNull();
    const state = startGame(engine, 3);
    expect(() => chooseNpcAction(engine, state, npc.config, npc.opponent)).not.toThrow();
  });

  it('keeps a relative adjustment when no positions are stored', () => {
    const old = { ...learnAll(2), weightDelta: { aliveShare: 0.1, gone: 0.2 } };
    old.games = old.games.map((g) => ({ ...g, x: [] }));
    const m = migrateMemory(old, next, RULES);
    expect(m.weightDelta).toEqual({ aliveShare: 0.1 });
    expect(m.games).toHaveLength(2);
  });

  it('migrates a rules version change the same way, without wiping', () => {
    const old = learnAll(10);
    const m = migrateMemory(old, champion, RULES + 1);
    expect(m.rulesVersion).toBe(RULES + 1);
    expect(m.games).toHaveLength(10);
    expect(m.opponentModel).toEqual(old.opponentModel);
  });

  it('re-derives unreadable parts instead of discarding the memory', () => {
    const old = learnAll(6);
    const broken = {
      ...old,
      npcVersion: 'x',
      opponentModel: 'lost',
      weightDelta: null,
      games: [...old.games, { nonsense: true }],
    };
    const m = migrateMemory(broken, champion, RULES);
    expect(m.games).toHaveLength(6);
    expect(m.opponentModel).toEqual(old.opponentModel);
    expect(m.weightDelta).toEqual(old.weightDelta);
  });

  it('maps stored positions by feature name when the features change', () => {
    const old = learnAll(4);
    const renamed = {
      ...old,
      features: ['extra', ...FEATURE_NAMES],
      games: old.games.map((g) => ({ ...g, x: g.x.map((x) => [99, ...x]) })),
    };
    const m = migrateMemory(renamed, champion, RULES);
    expect(m.features).toEqual([...FEATURE_NAMES]);
    expect(m.games[0]!.x).toEqual(old.games[0]!.x);
  });

  it('returns a current memory unchanged', () => {
    const m = learnAll(5);
    expect(migrateMemory(m, champion, RULES)).toEqual(m);
  });
});

describe('observing a game', () => {
  it('counts the owner, samples the NPC once per round and reads the result', () => {
    const { actions, end } = baselineGame(7);
    const g = observeRecord(engine, { seed: 7, humanPlayer: 0, actions }, null);
    expect(g.id).toBe(recordId({ seed: 7, humanPlayer: 0, actions }));
    expect(g.x.length).toBeGreaterThan(0);
    expect(g.x.length).toBeLessThanOrEqual(5);
    expect(g.result).toBe(end.winner === 1 ? 1 : end.winner === 0 ? 0 : 0.5);
    const chances = g.charge.reduce((s, c) => s + c[1], 0);
    expect(chances).toBeGreaterThan(0);
    expect(Object.keys(g.commands).length).toBeGreaterThan(0);
    // The NPC (player 1) plays Seraphon against the owner's Sylvaneth.
    expect(g.matchup).toBe('seraphon:sylvaneth');
  }, 30_000);

  it('keeps what replays of a record that stops being legal, with the app-given result', () => {
    const { actions } = baselineGame(8);
    const cut = [...actions.slice(0, 200), { t: 'charge', unit: 'nobody' }];
    const g = observeRecord(engine, { seed: 8, humanPlayer: 1, actions: cut }, 1);
    expect(g.result).toBe(0); // the owner (player 1) won
    expect(g.x.length).toBeGreaterThan(0);
  }, 30_000);
});
