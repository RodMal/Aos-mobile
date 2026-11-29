import { describe, expect, it } from 'vitest';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  type Action,
  type GameState,
  type PlayerId,
} from '../engine/index.js';
import { startGame } from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { evaluate, FEATURE_NAMES, features } from './evaluate.js';
import {
  forkChance,
  pickBest,
  resolve,
  searchAction,
  searchBudget,
  type SearchBudget,
} from './search.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER]);
const engine = createEngine(scenario);
const weights = Object.fromEntries(FEATURE_NAMES.map((n) => [n, 1]));
const value = (s: GameState, p: PlayerId): number => evaluate(weights, features(engine, s, p));

/** The baseline plays until the active player may declare a charge with at least two units. */
function chargeState(): { state: GameState; player: PlayerId; candidates: Action[] } {
  for (const seed of [7, 11, 13, 17, 19]) {
    let s = startGame(engine, seed);
    for (let i = 0; i < 5000; i++) {
      const d = engine.decision(s);
      if (!d) break;
      if (d.kind === 'main' && d.phase === 'charge') {
        const chargers = s.unitOrder.filter((id) =>
          engine.unitOptions(s, id).some((o) => o.t === 'charge'),
        );
        if (chargers.length >= 2) {
          const candidates: Action[] = [
            { t: 'pass' },
            ...chargers.map((unit): Action => ({ t: 'charge', unit })),
          ];
          return { state: s, player: d.player, candidates };
        }
      }
      s = engine.apply(s, chooseAction(engine, s)).state;
    }
  }
  throw new Error('no charge state found');
}

const { state, player, candidates } = chargeState();
const opts = { opponentModel: chooseAction, samples: 3, salt: 5 };

describe('forkChance', () => {
  it('never reads state.rng and varies with salt and sample', () => {
    const a = forkChance(state, 1, 0);
    expect(forkChance({ ...state, rng: state.rng ^ 0xdeadbeef }, 1, 0).rng).toBe(a.rng);
    expect(forkChance(state, 1, 1).rng).not.toBe(a.rng);
    expect(forkChance(state, 2, 0).rng).not.toBe(a.rng);
    expect(forkChance({ ...state, round: state.round + 1 }, 1, 0).rng).not.toBe(a.rng);
    expect(forkChance({ ...state, seed: state.seed + 1 }, 1, 0).rng).not.toBe(a.rng);
    expect({ ...a, rng: state.rng }).toEqual(state);
  });
});

describe('resolve', () => {
  it('stops when the player next has a main or fightPick decision, or the game ends', () => {
    for (const action of candidates) {
      const after = resolve(engine, forkChance(state, 0, 0), action, player, chooseAction);
      const d = engine.decision(after);
      if (d) {
        expect(d.player).toBe(player);
        expect(['main', 'fightPick']).toContain(d.kind);
      }
    }
  });

  it('rolls the dice of the state it is given', () => {
    const outcomes = (action: Action): number =>
      new Set(
        [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
          const after = resolve(engine, forkChance(state, 0, k), action, player, chooseAction);
          return JSON.stringify({ ...after, rng: 0 });
        }),
      ).size;
    expect(Math.max(...candidates.slice(1).map(outcomes))).toBeGreaterThan(1);
  });
});

describe('pickBest', () => {
  it('keeps the earlier candidate on a tie', () => {
    const r = pickBest(['a', 'b', 'c'], (c) => (c === 'a' ? 0 : 1), searchBudget(10));
    expect(r).toEqual({ best: 'b', value: 1, steps: 3 });
  });

  it('rejects null and non-finite scores', () => {
    const r = pickBest([1, 2, 3], (c) => (c === 2 ? 5 : c === 3 ? NaN : null), searchBudget(10));
    expect(r.best).toBe(2);
    expect(pickBest([1], () => null, searchBudget(10)).best).toBeUndefined();
  });

  it('stops after budget.nodes search steps, shared by nested searches', () => {
    const scored: number[] = [];
    const b = searchBudget(3);
    const r = pickBest([1, 2, 3, 4, 5], (c) => (scored.push(c), c), b);
    expect(scored).toEqual([1, 2, 3]);
    expect(r).toEqual({ best: 3, value: 3, steps: 3 });
    expect(b.used).toBe(3);

    const nested = searchBudget(5);
    let inner = 0;
    pickBest(
      [1, 2, 3],
      (_, bud: SearchBudget) => pickBest([1, 2, 3], () => (inner++, 0), bud).value,
      nested,
    );
    expect(nested.used).toBe(5);
    expect(inner).toBe(3);
    expect(pickBest([1], () => 1, searchBudget(0)).best).toBeUndefined();
  });
});

describe('searchAction', () => {
  it('(a) leaves the input state, rng included, unchanged', () => {
    const before = JSON.stringify(state);
    searchAction(engine, state, player, candidates, value, searchBudget(100), opts);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('(b) gives the same choice for states that differ only in rng', () => {
    const choice = searchAction(engine, state, player, candidates, value, searchBudget(100), opts);
    for (const rng of [1, 2, 12345, 0xffffffff]) {
      expect(
        searchAction(engine, { ...state, rng }, player, candidates, value, searchBudget(100), opts),
      ).toEqual(choice);
    }
  });

  it('(c) respects the budget', () => {
    let calls = 0;
    const counting = (s: GameState, p: PlayerId): number => (calls++, value(s, p));
    const b = searchBudget(2);
    searchAction(engine, state, player, candidates, counting, b, opts);
    expect(b.used).toBe(2);
    expect(calls).toBe(2 * opts.samples);
  });

  it('(d) returns a legal candidate, or defaultAction when nothing is chosen', () => {
    const illegal: Action = { t: 'charge', unit: 'no-such-unit' };
    const choice = searchAction(
      engine,
      state,
      player,
      [illegal, ...candidates],
      value,
      searchBudget(100),
      opts,
    );
    expect(candidates).toContainEqual(choice);
    expect(() => engine.apply(state, choice)).not.toThrow();

    const fallback = engine.defaultAction(state);
    expect(searchAction(engine, state, player, candidates, value, searchBudget(0), opts)).toEqual(
      fallback,
    );
    expect(searchAction(engine, state, player, [], value, searchBudget(10), opts)).toEqual(
      fallback,
    );
    expect(searchAction(engine, state, player, [illegal], value, searchBudget(10), opts)).toEqual(
      fallback,
    );
  });
});
