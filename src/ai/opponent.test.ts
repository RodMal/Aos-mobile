/** M5m: the learned model of the owner and the policy that plays it in look-aheads. */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SIM_LISTS, SYLVANETH_FIXTURE } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  opponent,
  unitDistance,
  unitsOf,
  type Action,
  type Engine,
  type GameState,
} from '../engine/index.js';
import { CHARGE_GAP, chooseAction } from './baseline.js';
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

const engine = createEngine(createScenario([SYLVANETH_FIXTURE, SERAPHON_SUNCLAW_STARHOST]));

/** Every state of a baseline game from the start, with the action taken there. */
function baselineStates(seed: number, e: Engine = engine): { state: GameState; action: Action }[] {
  let s = e.newGame(seed);
  const out: { state: GameState; action: Action }[] = [];
  while (e.decision(s)) {
    const a = chooseAction(e, s);
    out.push({ state: s, action: a });
    s = e.apply(s, a).state;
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

  describe('with the 2026 Seraphon (D1h)', () => {
    const sim = createEngine(createScenario(SIM_LISTS));
    // Seeds 9 and 14 since faction terrain can be shot at (I832): 1 to 4 alone never hold back a charge.
    const charges = [1, 2, 3, 4, 9, 14].flatMap((seed) =>
      baselineStates(seed, sim).filter(({ state }) => {
        const d = sim.decision(state)!;
        return d.kind === 'main' && d.phase === 'charge';
      }),
    );
    /** The gap from the unit to its nearest enemy (as the model buckets it). */
    const gapOf = (state: GameState, id: string): number => {
      const u = state.units[id]!;
      return Math.min(
        ...unitsOf(state, opponent(u.owner)).map((e) => unitDistance(sim.scenario, u, e)),
      );
    };

    it('a model learned from the baseline plays its charge phases as the baseline', () => {
      const model = emptyModel();
      // Eight games: with four, the 6" to 8" bucket sits right on the 90% line by chance.
      for (const seed of [5, 6, 7, 8, 9, 10, 13, 14]) {
        const seen = new Set<string>();
        for (const { state, action } of baselineStates(seed, sim)) {
          observeDecision(sim, state, action, sim.decision(state)!.player, model, seen);
        }
      }
      const policy = modelPolicy(model);
      for (const { state, action } of charges) expect(policy(sim, state)).toEqual(action);
    }, 120_000);

    it('keeps a charge the baseline declares from beyond its charge gap (Stegadon Charge)', () => {
      const never: OpponentModel = { ...emptyModel(), charge: CHARGE_BUCKETS.map(() => [0, 10]) };
      const spots = charges.filter(
        ({ state, action }) => action.t === 'charge' && gapOf(state, action.unit) > CHARGE_GAP,
      );
      expect(spots.length).toBeGreaterThan(0);
      for (const { state, action } of spots) expect(modelPolicy(never)(sim, state)).toEqual(action);
    });

    it('does not add a charge the baseline holds back from within its charge gap', () => {
      const eager: OpponentModel = { ...emptyModel(), charge: CHARGE_BUCKETS.map(() => [10, 10]) };
      const spots = charges.filter(({ state, action }) => {
        const d = sim.decision(state)!;
        const units = chargeCandidates(sim, state, d.player);
        return (
          action.t === 'pass' &&
          units.length > 0 &&
          units.every((u) => gapOf(state, u.id) <= CHARGE_GAP)
        );
      });
      expect(spots.length).toBeGreaterThan(0);
      for (const { state, action } of spots) expect(modelPolicy(eager)(sim, state)).toEqual(action);
    });
  });
});
