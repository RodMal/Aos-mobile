import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { createEngine, createScenario, type Action } from '../../engine/index.js';
import { RULES_VERSION } from '../../ui/game/rulesVersion.js';
import { chooseAction } from '../baseline.js';
import { FEATURE_NAMES } from '../evaluate.js';
import { loadChampion, NpcConfigSchema } from '../index.js';
import { replayRecord } from './games.js';
import {
  configText,
  fitOrderPriors,
  fitWeights,
  ownerGamePositions,
  parseOwnerGames,
  selfPlayPositions,
  train,
} from './index.js';

const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);
const champion = loadChampion();

afterEach(() => vi.restoreAllMocks());

describe('train', () => {
  it('writes a byte-identical challenger for the same seed and game count (2 games)', () => {
    // Search and training draw no dice from Math.random.
    vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random used');
    });
    const opts = { seed: 7, games: 2, champion, explore: 0.5, version: 2 };
    const a = configText(train(engine, opts).config);
    const b = configText(train(engine, opts).config);
    expect(a).toBe(b);
    const config = NpcConfigSchema.parse(JSON.parse(a));
    expect(config.version).toBe(2);
    expect(Object.keys(config.weights)).toEqual([...FEATURE_NAMES]);
    expect(Object.values(config.weights).every(Number.isFinite)).toBe(true);
    expect(config.priors.cpValue).toEqual(expect.any(Number));
    expect(config.features).toEqual(champion.features);
  }, 120_000);

  it('labels both sides of each position, mirrored', () => {
    const ps = selfPlayPositions(engine, { seed: 3, games: 1, champion, explore: 0 });
    expect(ps.length).toBeGreaterThan(0);
    for (let i = 0; i < ps.length; i += 2) {
      const [a, b] = [ps[i]!, ps[i + 1]!];
      expect(a.side).toBe(1);
      expect(b.side).toBe(-1);
      expect(a.x.map((v) => -v + 0)).toEqual(b.x.map((v) => v + 0));
      expect(a.outcome + b.outcome).toBe(1);
      expect(a.margin).toBe(-b.margin);
    }
  }, 60_000);

  it('gives positive weight to a feature that decides the outcome', () => {
    const positions = Array.from({ length: 200 }, (_, i) => {
      const lead = (i % 11) - 5;
      const won = lead > 0 ? 1 : lead < 0 ? 0 : 0.5;
      return {
        x: [lead, 0, 0, 0, 0, 0],
        side: (i % 2 ? 1 : -1) as 1 | -1,
        outcome: won,
        margin: 3 * lead,
      };
    });
    const { weights } = fitWeights(positions);
    expect(weights.vpDiff).toBeGreaterThan(0);
    expect(weights.aliveShare).toBe(0);
  });
});

describe('search-order priors (M5l)', () => {
  it('are the smoothed pick rates of each candidate kind, without the baseline', () => {
    const priors = fitOrderPriors({
      'order.charge.base': { offered: 10, picked: 6 },
      'order.charge.pass': { offered: 10, picked: 3 },
      'order.charge.charge1': { offered: 8, picked: 1 },
    });
    expect(priors).toEqual({ 'order.charge.charge1': 0.2, 'order.charge.pass': 0.3333 });
  });

  it('training fits them from the searches the champion made', () => {
    const { config } = train(engine, { seed: 4, games: 1, champion, explore: 0 });
    const order = Object.entries(config.priors).filter(([k]) => k.startsWith('order.'));
    expect(order.length).toBeGreaterThan(0);
    expect(order.some(([k]) => k.startsWith('order.charge.'))).toBe(true);
    for (const [, v] of order) expect(v > 0 && v < 1).toBe(true);
  }, 120_000);
});

describe('owner games (GAMES=<file>)', () => {
  it('reads a games file, uses current-rules games that replay and skips the rest', () => {
    let s = engine.newGame(5);
    const actions: Action[] = [];
    while (engine.decision(s)) {
      const a = chooseAction(engine, s);
      actions.push(a);
      s = engine.apply(s, a).state;
    }
    const record = { v: 1, rules: RULES_VERSION, seed: 5, humanPlayer: 0, actions };
    // The text of a games file, as `pnpm train GAMES=<file>` reads it.
    const fileText = JSON.stringify([
      // The game store's upload envelope (M5o).
      {
        schemaVersion: 1,
        rulesVersion: RULES_VERSION,
        npcVersion: 0,
        deviceId: '00000000-0000-4000-8000-000000000000',
        record,
      },
      // A bare saved game.
      record,
      // Played under older rules: skipped.
      { ...record, rules: RULES_VERSION - 1 },
      // Unfinished: skipped.
      { ...record, actions: actions.slice(0, 10) },
      // Forged: an action that is not legal: skipped.
      { ...record, actions: [{ t: 'shoot', unit: 'nobody', allocations: [] }, ...actions] },
      // Another army (Daughters of Khaine, DK8): skipped.
      {
        ...record,
        lists: [{ faction: 'daughters-of-khaine' }, { faction: engine.scenario.armies[1].faction }],
      },
    ]);
    const records = parseOwnerGames(JSON.parse(fileText));
    expect(records).toHaveLength(6);
    const result = ownerGamePositions(engine, records, RULES_VERSION);
    expect(result.used).toBe(2);
    expect(result.skipped).toBe(4);
    const game = replayRecord(engine, records[0]!)!;
    expect(JSON.stringify(game.end)).toBe(JSON.stringify(s));
    expect(result.positions).toHaveLength(4 * game.states.length);
    const won = s.winner === 0 ? 1 : s.winner === 1 ? 0 : 0.5;
    expect(result.positions[0]!.outcome).toBe(won);
    expect(result.positions[0]!.margin).toBe(s.players[0].vp - s.players[1].vp);
    // The owner's positions join the self-play positions in the fit.
    const { config } = train(engine, { seed: 1, games: 0, champion, extra: result.positions });
    expect(Object.values(config.weights).every(Number.isFinite)).toBe(true);
  }, 60_000);

  it('rejects a malformed file', () => {
    expect(() => parseOwnerGames({ games: [{ seed: 'x' }] })).toThrow();
    expect(parseOwnerGames({ games: [] })).toEqual([]);
  });
});
