/**
 * M5l: the search-order priors and the `reply` look-ahead (a charge or a planned move checked
 * after the opponent's next shooting and fight).
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  opponent,
  type Action,
  type GameState,
} from '../engine/index.js';
import { startGame } from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { championAction, orderedCandidates, type SearchPlan } from './champion.js';
import { loadChampion, type NpcConfig } from './index.js';
import type { Policy } from './search.js';

const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);

const config = (
  features: Record<string, boolean>,
  priors: Record<string, number> = {},
): NpcConfig => ({
  ...loadChampion(),
  priors: { ...loadChampion().priors, replySamples: 1, chargeSamples: 1, nodes: 6, ...priors },
  features,
});
// Eager: any charge that sets up more damage beats the baseline's choice, so the search departs.
const chargesOnly = (reply: boolean): NpcConfig =>
  config({ charges: true, reply }, { switchMargin: 0, engagedWeight: 3 });
const moveOnly = (reply: boolean, priors: Record<string, number> = {}): NpcConfig =>
  config({ movement: true, reply }, priors);

const same = (a: Action, b: Action) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The first state (baseline play, from `seed`) at a decision `at` accepts where the config
 * `off` (without `reply`) departs from the baseline.
 */
function departure(seed: number, at: (s: GameState) => boolean, off: NpcConfig): GameState {
  let s = startGame(engine, seed);
  for (let i = 0; i < 6000 && engine.decision(s); i++) {
    const base = chooseAction(engine, s);
    if (at(s) && !same(championAction(engine, s, off), base)) return s;
    s = engine.apply(s, base).state;
  }
  throw new Error(`no departure from the baseline in seed ${seed}`);
}

const isCharge = (s: GameState) => {
  const d = engine.decision(s);
  return d?.kind === 'main' && d.phase === 'charge';
};
const isMovePlacement = (s: GameState) => {
  const d = engine.decision(s);
  return d?.kind === 'place' && (d.reason === 'normal' || d.reason === 'run');
};

/** The phases of the opponent's own turn that the opponent model was asked to play. */
function opponentPhases(s: GameState, on: NpcConfig): Set<string> {
  const me = engine.decision(s)!.player;
  const seen = new Set<string>();
  const model: Policy = (e, st) => {
    expect(e.decision(st)!.player).toBe(opponent(me));
    if (st.active === opponent(me)) seen.add(st.phase);
    return chooseAction(e, st);
  };
  championAction(engine, s, on, undefined, model);
  return seen;
}

describe('search order (M5l)', () => {
  const plan: SearchPlan = {
    player: 0,
    candidates: [{ t: 'charge', unit: 'a' }, { t: 'charge', unit: 'b' }, { t: 'pass' }],
    kinds: ['base', 'charge2', 'pass'],
    group: 'charge',
    until: 'attack',
    salt: 0,
  };
  const withPriors = (priors: Record<string, number>): NpcConfig => ({
    ...loadChampion(),
    priors: { ...loadChampion().priors, ...priors },
  });

  it('tries the likelier kinds first and keeps the baseline first', () => {
    const order = orderedCandidates(
      withPriors({ 'order.charge.charge2': 0.1, 'order.charge.pass': 0.6 }),
      plan,
    );
    expect(order).toEqual([{ t: 'charge', unit: 'a' }, { t: 'pass' }, { t: 'charge', unit: 'b' }]);
  });

  it('keeps the plan order without priors', () => {
    expect(orderedCandidates(withPriors({}), plan)).toEqual(plan.candidates);
  });
});

describe('reply look-ahead (M5l)', () => {
  it('checks a charge against the opponent next shooting and fight, with opponentModel', () => {
    const s = departure(2, isCharge, chargesOnly(false));
    const seen = opponentPhases(s, chargesOnly(true));
    expect(seen.has('shooting')).toBe(true);
    expect(seen.has('combat')).toBe(true);
  }, 60_000);

  it('checks a planned move placement the same way', () => {
    const s = departure(1, isMovePlacement, moveOnly(false));
    const seen = opponentPhases(s, moveOnly(true));
    expect(seen.has('shooting')).toBe(true);
    expect(seen.has('combat')).toBe(true);
  }, 60_000);

  it('without the reply switch never plays the opponent turn', () => {
    const s = departure(2, isCharge, chargesOnly(false));
    expect(opponentPhases(s, chargesOnly(false)).size).toBe(0);
  }, 60_000);

  it('replyOff switches the look-ahead off per kind of plan', () => {
    const s = departure(1, isMovePlacement, moveOnly(false));
    expect(opponentPhases(s, moveOnly(true, { replyOff: 2 })).size).toBe(0);
  }, 60_000);

  it('never reads state.rng and does not change the state it is given', () => {
    const s = departure(2, isCharge, chargesOnly(false));
    const copy = JSON.parse(JSON.stringify(s)) as GameState;
    const a: Action = championAction(engine, s, chargesOnly(true));
    expect(s).toEqual(copy);
    expect(championAction(engine, { ...s, rng: s.rng ^ 0x5bd1e995 }, chargesOnly(true))).toEqual(a);
  }, 60_000);
});
