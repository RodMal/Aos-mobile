/**
 * M5s: the baseline wizard casts Celestial Deliverance before summoning, and never summons a
 * Malevolent Maelstrom (it detonates among its own side).
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, profileOf, type GameState } from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { chooseAction, maelstromSpotIsHostile } from './baseline.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);
const KROAK = '0:0';
const DRYADS = '1:6';
const CELESTIAL_DELIVERANCE = 'f7bf-5a9-2828-a74';
const MAELSTROM = '1f2c-ca29-2c5b-24ba';

function heroPhase(keep: string[] = [DRYADS]): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, [KROAK, ...keep]);
  for (const id of keep) placeUnit(scenario, s, id, 30, 22);
  placeUnit(scenario, s, KROAK, 20, 22);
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

  it('aims the volley at the unit most likely to be finished off, not the dearest one', () => {
    const s = heroPhase([DRYADS, '1:1']);
    placeUnit(scenario, s, '1:1', 30, 30);
    const hero = s.units['1:1']!;
    hero.damage = profileOf(scenario, hero).health - 1;
    const a = chooseAction(engine, s);
    expect(a).toMatchObject({ abilityId: CELESTIAL_DELIVERANCE, target: '1:1' });
  });

  it('summons the Maelstrom only where enemy points outweigh friendly ones within 9"', () => {
    const lonely = heroPhase();
    placeUnit(scenario, lonely, DRYADS, 60, 5);
    expect(maelstromSpotIsHostile(engine, lonely, lonely.units[KROAK]!)).toBe(false);
    // The spot must be more than 9" from every enemy, so the enemy only counts when it stands
    // just outside that gap: find a crowd distance where the gate opens.
    const verdicts = [26, 30, 34, 36, 38, 40, 42, 44, 46].map((x) => {
      const crowded = heroPhase([DRYADS, '1:0', '1:1', '1:2']);
      placeUnit(scenario, crowded, DRYADS, x, 22);
      placeUnit(scenario, crowded, '1:0', x, 26);
      placeUnit(scenario, crowded, '1:1', x, 18);
      placeUnit(scenario, crowded, '1:2', x + 2, 22);
      return maelstromSpotIsHostile(engine, crowded, crowded.units[KROAK]!);
    });
    expect(verdicts).toContain(true);
    expect(verdicts).toContain(false);
  });
});
