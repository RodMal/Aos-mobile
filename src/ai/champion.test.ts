import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type Action, type GameState } from '../engine/index.js';
import { startGame } from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { championAction } from './champion.js';
import { loadChampion, type NpcConfig } from './index.js';

const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);

type Choice = 'targets' | 'fightOrder' | 'charges';

/** Which switch governs the decision the state is at, if any. */
function choiceAt(s: GameState): Choice | null {
  const d = engine.decision(s);
  if (!d) return null;
  if (d.kind === 'main' && d.phase === 'shooting') return 'targets';
  if (d.kind === 'targets') return 'targets';
  if (d.kind === 'fightPick') return 'fightOrder';
  if (d.kind === 'main' && d.phase === 'charge') return 'charges';
  if (d.kind === 'place' && d.reason === 'pileIn') return 'charges';
  return null;
}

const only = (c: Choice, extra: Partial<NpcConfig> = {}): NpcConfig => ({
  ...loadChampion(),
  features: { [c]: true },
  ...extra,
});

/**
 * Plays the baseline for both sides and, at each decision a switch governs, asks the config
 * for its action: counts the decisions answered legally and those answered differently from
 * the baseline. `exaggerated` makes the search disagree with the baseline more often.
 */
function probe(config: NpcConfig, choice: Choice, seeds: number[], stopAtDiff = false) {
  let asked = 0;
  let differs = 0;
  let illegal = 0;
  for (const seed of seeds) {
    let s = startGame(engine, seed);
    for (let i = 0; i < 6000 && engine.decision(s); i++) {
      if (stopAtDiff && differs > 0) break;
      const base = chooseAction(engine, s);
      if (choiceAt(s) === choice) {
        asked++;
        const a: Action = championAction(engine, s, config);
        if (JSON.stringify(a) !== JSON.stringify(base)) differs++;
        try {
          engine.apply(s, a);
        } catch {
          illegal++;
        }
      }
      s = engine.apply(s, base).state;
    }
  }
  return { asked, differs, illegal };
}

// Exaggerated: damage is worth a lot, so any better candidate wins, and CP is a cost.
// Small sample and candidate counts keep the tests fast.
const bold = {
  weights: { aliveShare: 100, vpDiff: 5 },
  priors: {
    switchMargin: 0,
    pileInMargin: 0,
    cpValue: -5,
    samples: 1,
    maxCandidates: 3,
    fightCandidates: 2,
    chargeCandidates: 3,
    engagedWeight: 0.3,
  },
};

describe('champion v1 choices', () => {
  it('targets: searches shoot and fight allocations and all-out attack, legally', () => {
    const r = probe(only('targets', bold), 'targets', [1, 2], true);
    expect(r.asked).toBeGreaterThan(0);
    expect(r.illegal).toBe(0);
    expect(r.differs).toBeGreaterThan(0);
  }, 120_000);

  it('fightOrder: searches which unit fights next, legally', () => {
    const r = probe(only('fightOrder', bold), 'fightOrder', [1, 2, 3], true);
    expect(r.asked).toBeGreaterThan(0);
    expect(r.illegal).toBe(0);
    expect(r.differs).toBeGreaterThan(0);
  }, 120_000);

  it('charges: searches each charge declaration and pile-in versus pass, legally', () => {
    const r = probe(only('charges', bold), 'charges', [1, 2, 3], true);
    expect(r.asked).toBeGreaterThan(0);
    expect(r.illegal).toBe(0);
    expect(r.differs).toBeGreaterThan(0);
  }, 120_000);

  it('a switch that is off leaves its decisions to the baseline', () => {
    const r = probe({ ...loadChampion(), features: { targets: true } }, 'fightOrder', [1], false);
    expect(r.asked).toBeGreaterThan(0);
    expect(r.differs).toBe(0);
  }, 60_000);

  it('never reads state.rng and does not change the state it is given', () => {
    const on: NpcConfig = {
      ...loadChampion(),
      ...bold,
      features: { targets: true, fightOrder: true, charges: true },
    };
    let s = startGame(engine, 3);
    let checked = 0;
    for (let i = 0; i < 6000 && engine.decision(s) && checked < 6; i++) {
      if (choiceAt(s)) {
        const copy = JSON.parse(JSON.stringify(s)) as GameState;
        const a = championAction(engine, s, on);
        expect(s).toEqual(copy);
        expect(championAction(engine, { ...s, rng: s.rng ^ 0x5bd1e995 }, on)).toEqual(a);
        checked++;
      }
      s = engine.apply(s, chooseAction(engine, s)).state;
    }
    expect(checked).toBeGreaterThan(0);
  }, 60_000);
});
