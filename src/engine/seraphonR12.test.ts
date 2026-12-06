/**
 * R12: Seraphon rulings of 2026-11-19 (docs/RULES-DECISIONS.md I104): the Venomites token is a
 * tag on a deployed Sunblood Pack. (Star-venom and Celestial Conduit are gone from the data since
 * D1.)
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../ai/baseline.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario } from './index.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const SUNBLOOD = '0:2';

describe('the Venomites token is a tag, not a model (I104, R17)', () => {
  it('asks for no placement and puts nothing on the board when the Sunblood Pack is deployed', () => {
    let s = engine.newGame(3, { deploy: true });
    for (let i = 0; i < 400 && engine.decision(s)?.kind !== 'priority'; i++) {
      expect(engine.decision(s)?.kind).not.toBe('venomites');
      s = engine.apply(s, chooseAction(engine, s)).state;
    }
    expect(engine.decision(s)?.kind).toBe('priority');
    const pack = s.units[SUNBLOOD]!;
    expect(pack.status).toBe('battlefield');
    expect(pack.venomitesGone).toBeUndefined();
    expect('venomitesAt' in pack).toBe(false);
  });
});
