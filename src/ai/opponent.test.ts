/** M5m: the learned model of the owner and the policy that plays it in look-aheads. */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type Action, type GameState } from '../engine/index.js';
import { chooseAction } from './baseline.js';
import {
  CHARGE_BUCKETS,
  chargeCandidates,
  emptyModel,
  modelPolicy,
  observeDecision,
  opponentChargeRate,
  opponentContext,
  opponentPolicy,
  withOpponent,
  type OpponentModel,
} from './opponent.js';

const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);

/** Every state of a baseline game from the start, with the action taken there. */
function baselineStates(seed: number): { state: GameState; action: Action }[] {
  let s = engine.newGame(seed);
  const out: { state: GameState; action: Action }[] = [];
  while (engine.decision(s)) {
    const a = chooseAction(engine, s);
    out.push({ state: s, action: a });
    s = engine.apply(s, a).state;
  }
  return out;
}

const game = baselineStates(4);

describe('the opponent model', () => {
  it('without evidence, the policy is the baseline at every decision', () => {
    const policy = modelPolicy(emptyModel());
    for (const { state, action } of game.filter((_, i) => i % 7 === 0)) {
      expect(policy(engine, state)).toEqual(action);
    }
  }, 60_000);

  it('a model learned from the baseline plays as the baseline', () => {
    const model = emptyModel();
    const seen = new Set<string>();
    for (const { state, action } of game) {
      const d = engine.decision(state)!;
      observeDecision(engine, state, action, d.player, model, seen);
    }
    const policy = modelPolicy(model);
    for (const { state, action } of game.filter((_, i) => i % 5 === 0)) {
      expect(policy(engine, state)).toEqual(action);
    }
  }, 60_000);

  it('charges where the owner always charges and the baseline would not', () => {
    const eager: OpponentModel = {
      ...emptyModel(),
      charge: CHARGE_BUCKETS.map(() => [10, 10]),
    };
    const spot = game.find(({ state, action }) => {
      const d = engine.decision(state)!;
      return (
        d.kind === 'main' &&
        d.phase === 'charge' &&
        action.t === 'pass' &&
        chargeCandidates(engine, state, d.player).length > 0
      );
    });
    expect(spot).toBeDefined();
    const a = modelPolicy(eager)(engine, spot!.state);
    expect(a.t).toBe('charge');
  });

  it('declines a command the owner never uses', () => {
    const never: OpponentModel = { ...emptyModel(), commands: {} };
    const spot = game.find(({ state, action }) => {
      const d = engine.decision(state)!;
      return d.kind === 'reaction' && action.t === 'command';
    });
    expect(spot).toBeDefined();
    const cmd = (spot!.action as Extract<Action, { t: 'command' }>).command;
    never.commands[cmd] = [0, 10];
    expect(modelPolicy(never)(engine, spot!.state)).toEqual({ t: 'pass' });
  });

  it('is in force only inside withOpponent, and the baseline answers otherwise', () => {
    const model: OpponentModel = { ...emptyModel(), charge: CHARGE_BUCKETS.map(() => [0, 10]) };
    const ctx = opponentContext(model);
    expect(opponentPolicy()).toBe(chooseAction);
    expect(opponentChargeRate(9)).toBe(1);
    withOpponent(ctx, () => {
      expect(opponentPolicy()).toBe(ctx.policy);
      expect(opponentChargeRate(9)).toBeLessThan(0.2);
    });
    expect(opponentPolicy()).toBe(chooseAction);
    expect(opponentChargeRate(9)).toBe(1);
  });

  it('fears every charge in reach for a bucket without evidence', () => {
    const ctx = opponentContext(emptyModel());
    for (const gap of [1, 5, 9, 11]) expect(ctx.chargeRate(gap)).toBe(1);
  });
});
