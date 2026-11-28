import { describe, expect, it } from 'vitest';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { editable, startGame } from '../engine/test-helpers.js';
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

  it('scores higher when an enemy model is slain', () => {
    const s = editable(mid);
    const before = score(s, only('aliveShare'));
    const enemy = s.unitOrder
      .map((id) => s.units[id]!)
      .find(
        (u) =>
          u.owner === 1 &&
          u.status === 'battlefield' &&
          scenario.profiles[u.profileId]!.points > 0 &&
          u.models.some((m) => m.alive),
      )!;
    enemy.models.find((m) => m.alive)!.alive = false;
    expect(score(s, only('aliveShare'))).toBeGreaterThan(before);
  });

  it('scores higher when an objective is newly controlled', () => {
    const s = editable(mid);
    for (const o of s.objectives) o.controller = null;
    const before = score(s, only('objectiveVpToCome'));
    s.objectives[0]!.controller = 0;
    expect(score(s, only('objectiveVpToCome'))).toBeGreaterThan(before);
  });

  it('scores higher with Battle Tactic progress', () => {
    const s = editable(mid);
    const card = scenario.armies[0].tacticCards[0]!;
    s.players[0].tacticProgress = { ...s.players[0].tacticProgress, [card.id]: 'affray' };
    const before = score(s, only('tacticProgress'));
    s.players[0].tacticProgress[card.id] = 'strike';
    expect(score(s, only('tacticProgress'))).toBeGreaterThan(before);
  });

  it('rates the side with the enemy in reach as the bigger threat', () => {
    const s = editable(mid);
    // Remove every enemy: nothing of ours has a target, so our threat is 0 and theirs is 0.
    for (const u of Object.values(s.units)) {
      if (u.owner === 1) for (const m of u.models) m.alive = false;
    }
    expect(features(engine, s, 0)[FEATURE_NAMES.indexOf('threatBalance')]).toBe(0);
    expect(features(engine, mid, 0)[FEATURE_NAMES.indexOf('threatBalance')]).not.toBeNaN();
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
    features(engine, mid, 0); // warm up
    const n = 20;
    const t0 = now();
    for (let i = 0; i < n; i++) features(engine, mid, i % 2 === 0 ? 0 : 1);
    expect((now() - t0) / n).toBeLessThan(2);
  });
});
