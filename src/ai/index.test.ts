import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario } from '../engine/index.js';
import { startGame } from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { chooseNpcAction, loadChampion, loadNpc } from './index.js';
import { NpcConfigSchema } from './params/schema.js';

const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);
const ok = { version: 0, weights: {}, priors: {}, features: {} };

describe('NpcConfig schema', () => {
  it('accepts a good config and rejects bad ones', () => {
    expect(NpcConfigSchema.safeParse(ok).success).toBe(true);
    expect(NpcConfigSchema.safeParse({ ...ok, version: -1 }).success).toBe(false);
    expect(NpcConfigSchema.safeParse({ ...ok, weights: { a: 'x' } }).success).toBe(false);
    expect(NpcConfigSchema.safeParse({ ...ok, features: undefined }).success).toBe(false);
    expect(NpcConfigSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });
  it('loads the champion: v6, v5 going for Battle Tactics (RG9)', () => {
    const c = loadChampion();
    expect(c.version).toBe(6);
    expect(c.features).toEqual({
      targets: false,
      fightOrder: false,
      charges: true,
      movement: true,
      heroPhase: true,
      deployment: true,
      deprioritiseTerrain: true,
      smartCharge: true,
      tacticMovement: true,
      smartAmbush: true,
      smartIntervention: true,
      tacticSpots: true,
      seraphonPlanner: true,
      flowMoves: true,
      frontFirst: true,
      objectiveAdvance: true,
    });
    expect(c.priors).toMatchObject({
      moveVpPoints: 60,
      moveDenyWeight: 1,
      moveMonsterObjectives: 1,
      moveAdvanceWeight: 0.5,
      moveTacticVpWeight: 6,
      moveRunway: 1,
      moveRunwayKeep: 0.7,
      moveRunwayLate: 0.4,
      moveDoubleCost: 45,
      moveRetreatCost: 30,
    });
    expect(c.weights.tacticMet).toBe(5);
    expect(c.priors.interventionMinBanishChance).toBe(0.65);
  });
  it('the bold style is the champion that attacks earlier, and no style is the champion (RG13)', () => {
    const c = loadChampion();
    expect(loadNpc()).toBe(c);
    expect(loadNpc('bold')).toEqual({
      ...c,
      features: { ...c.features, chargeReroll: true },
      priors: { ...c.priors, chargeGap: 9, moveEarlyAttack: 3, moveEarlyRounds: 3 },
    });
  });
});

describe('chooseNpcAction with a version-0 config', () => {
  const switchedOff = { ...loadChampion(), version: 0, features: {} };
  it.each([
    ['the test config', 1, ok],
    ['the test config', 2, ok],
    ['the test config', 3, ok],
    ['the champion with every switch off', 1, switchedOff],
    ['the champion with every switch off', 2, switchedOff],
  ])('gives the baseline action with %s on every step of seed %i', (_n, seed, config) => {
    let state = startGame(engine, seed);
    for (let i = 0; i < 150 && engine.decision(state); i++) {
      const action = chooseNpcAction(engine, state, config);
      expect(action).toEqual(chooseAction(engine, state));
      state = engine.apply(state, action).state;
    }
  });
});
