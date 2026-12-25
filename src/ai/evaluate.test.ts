import { describe, expect, it } from 'vitest';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { evaluate, FEATURE_NAMES, features, type FeatureName } from './evaluate.js';

const now = (): number =>
  (globalThis as unknown as { performance: { now(): number } }).performance.now();
const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER]);
const engine = createEngine(scenario);

/** A mid-game state: the baseline plays until round 3. */
function midGame(): GameState {
  let s = startGame(engine, 7);
  for (let i = 0; i < 5000 && s.round < 3 && engine.decision(s); i++) {
    s = engine.apply(s, chooseAction(engine, s)).state;
  }
  return s;
}

const weights = Object.fromEntries(FEATURE_NAMES.map((n) => [n, 1]));
const only = (name: FeatureName) => ({ [name]: 1 });
const score = (s: GameState, w: Record<string, number> = weights): number =>
  evaluate(w, features(engine, s, 0));

describe('position evaluation', () => {
  const mid = midGame();

  it('names one value per feature', () => {
    expect(features(engine, mid, 0)).toHaveLength(FEATURE_NAMES.length);
  });

  it("gives player 0's features as the negation of player 1's", () => {
    for (const s of [startGame(engine, 3), mid]) {
      const a = features(engine, s, 0);
      const b = features(engine, s, 1);
      a.forEach((v, i) => expect(v).toBeCloseTo(-b[i]!, 9));
    }
  });

  it('scores higher with one more VP', () => {
    const s = editable(mid);
    const before = score(s);
    s.players[0].vp += 1;
    expect(score(s)).toBeGreaterThan(before);
  });

  const liveEnemy = (s: GameState) =>
    s.unitOrder
      .map((id) => s.units[id]!)
      .find(
        (u) =>
          u.owner === 1 &&
          u.status === 'battlefield' &&
          scenario.profiles[u.profileId]!.points > 0 &&
          // Faction terrain (the Realmshaper Engine now costs points) is not part of the army.
          !scenario.profiles[u.profileId]!.isFactionTerrain &&
          u.models.some((m) => m.alive),
      )!;

  it('scores higher when an enemy model is slain', () => {
    const s = editable(mid);
    const before = score(s);
    const beforeShare = score(s, only('aliveShare'));
    liveEnemy(s).models.find((m) => m.alive)!.alive = false;
    expect(score(s, only('aliveShare'))).toBeGreaterThan(beforeShare);
    expect(score(s)).toBeGreaterThan(before);
  });

  it('scores higher when damage lands on a surviving enemy model', () => {
    const s = editable(mid);
    const before = score(s);
    const beforeShare = score(s, only('aliveShare'));
    liveEnemy(s).damage += 1;
    expect(score(s, only('aliveShare'))).toBeGreaterThan(beforeShare);
    expect(score(s)).toBeGreaterThan(before);
  });

  it('counts a destroyed unit as lost in armyShare, not in aliveShare', () => {
    const s = editable(mid);
    const u = liveEnemy(s);
    for (const m of u.models) m.alive = false;
    u.status = 'destroyed';
    expect(score(s, only('armyShare'))).toBeGreaterThan(score(editable(mid), only('armyShare')));
    // A unit set up in reserve is still part of the army.
    const r = editable(mid);
    liveEnemy(r).status = 'reserve';
    expect(score(r, only('armyShare'))).toBeCloseTo(score(editable(mid), only('armyShare')));
  });

  it('scores higher when an objective is newly controlled', () => {
    const s = editable(mid);
    for (const o of s.objectives) o.controller = null;
    const before = score(s);
    const beforeObj = score(s, only('objectiveVpToCome'));
    s.objectives[0]!.controller = 0;
    expect(score(s, only('objectiveVpToCome'))).toBeGreaterThan(beforeObj);
    expect(score(s)).toBeGreaterThan(before);
  });

  it('scores higher with Battle Tactic progress', () => {
    const s = editable(mid);
    const card = scenario.armies[0].tacticCards[0]!;
    s.players[0].tacticProgress = { ...s.players[0].tacticProgress, [card.id]: 'affray' };
    const before = score(s, only('tacticProgress'));
    s.players[0].tacticProgress[card.id] = 'strike';
    expect(score(s, only('tacticProgress'))).toBeGreaterThan(before);
  });

  it('rates a unit that reaches an enemy that cannot reach back as a threat', () => {
    // Spirit of Durthu shoots 12" (reach 18); Saurus Guard is melee only (reach 12).
    const s = editable(startGame(engine, 1));
    keepOnly(s, ['0:2', '0:6', '1:1']);
    placeUnit(scenario, s, '0:2', 10, 22);
    placeUnit(scenario, s, '0:6', 10, 60);
    placeUnit(scenario, s, '1:1', 60, 22);
    const balance = (st: GameState, p: 0 | 1 = 0) =>
      features(engine, st, p)[FEATURE_NAMES.indexOf('threatBalance')]!;
    expect(balance(s)).toBe(0);
    placeUnit(scenario, s, '1:1', 26, 22);
    expect(balance(s)).toBeGreaterThan(0);
    expect(balance(s, 1)).toBeCloseTo(-balance(s), 9);
    // A destroyed-in-all-but-name enemy is not a target.
    for (const m of s.units['1:1']!.models) m.alive = false;
    expect(balance(s)).toBe(0);
  });

  it('never reads state.rng and changes nothing', () => {
    const s = editable(mid);
    const before = JSON.stringify(s);
    Object.defineProperty(s, 'rng', {
      get() {
        throw new Error('state.rng read');
      },
      enumerable: true,
    });
    features(engine, s, 0);
    features(engine, s, 1);
    Object.defineProperty(s, 'rng', { value: mid.rng, enumerable: true });
    expect(JSON.stringify(s)).toBe(before);
  });

  it('takes under 2 ms on a mid-game state', () => {
    // Warm up, then the best of several batches: load from other tests only slows a batch.
    for (let i = 0; i < 10; i++) features(engine, mid, i % 2 === 0 ? 0 : 1);
    const n = 20;
    let best = Infinity;
    for (let b = 0; b < 7; b++) {
      const t0 = now();
      for (let i = 0; i < n; i++) features(engine, mid, i % 2 === 0 ? 0 : 1);
      best = Math.min(best, (now() - t0) / n);
    }
    expect(best).toBeLessThan(2);
  });
});
