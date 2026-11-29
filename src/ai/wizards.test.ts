/**
 * M5s: the baseline wizard casts Celestial Deliverance before summoning, and never summons a
 * Malevolent Maelstrom (it detonates among its own side).
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);
const KROAK = '0:0';
const DRYADS = '1:6';
const CELESTIAL_DELIVERANCE = 'f7bf-5a9-2828-a74';
const MAELSTROM = '1f2c-ca29-2c5b-24ba';

function heroPhase(): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, [KROAK, DRYADS]);
  placeUnit(scenario, s, KROAK, 20, 22);
  placeUnit(scenario, s, DRYADS, 30, 22);
  s.active = 0;
  s.phase = 'hero';
  s.stack = [];
  s.round = 2;
  return s;
}

describe('wizard play (M5s)', () => {
  it('Kroak casts Celestial Deliverance at a unit in range before summoning', () => {
    const s = heroPhase();
    const a = chooseAction(engine, s);
    expect(a).toMatchObject({ t: 'ability', unit: KROAK, abilityId: CELESTIAL_DELIVERANCE });
  });

  it('never chooses to summon a Malevolent Maelstrom', () => {
    const s = heroPhase();
    // Nothing in range for the volley, so the wizard falls through to the summons.
    placeUnit(scenario, s, DRYADS, 60, 5);
    const a = chooseAction(engine, s);
    expect(a.t === 'ability' && a.abilityId).not.toBe(MAELSTROM);
  });
});
