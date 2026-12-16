/**
 * D1e: the 2026 Seraphon enhancements, from data/factions/seraphon.json; readings from I288.
 * The owner's Raptadon Hunters list gives its Stegadon Chief Coatl Familiar, Being of the Stars
 * and Titanic Slam.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { abilitiesOf, unitGrants } from '../../engine/abilities/effects.js';
import { weaponMods } from '../../engine/combat.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { editable, keepOnly, placeUnit, startGame, weapon } from '../../engine/test-helpers.js';
import type { UnitId } from '../../engine/types.js';
import { BEING_OF_THE_STARS_ID } from './seraphonEnhancements.js';

const scenario = createScenario([SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const STEG_A = '0:2';
const CHIEF = '0:9';
const DRYADS = '1:6';

function arena(at: Record<string, [number, number]>, phase: GameState['phase']): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  s.phase = phase;
  s.stack = [];
  return s;
}

describe('Being of the Stars (85e-a68a-6de9-2cc1; I288)', () => {
  const s = arena({ [CHIEF]: [30, 30], [STEG_A]: [10, 10], [DRYADS]: [30, 37] }, 'combat');
  const mods = (target: UnitId, rend: number) =>
    weaponMods(scenario, s, s.units[DRYADS]!, s.units[target]!, weapon({ rend }), 'fight');

  it('is the Stegadon Chief’s on the owner’s list, and only his', () => {
    expect(abilitiesOf(scenario, s.units[CHIEF]!).map((a) => a.id)).toContain(
      BEING_OF_THE_STARS_ID,
    );
    expect(unitGrants(scenario, s, s.units[CHIEF]!).ignoreSaveModifiers).toBe(true);
    expect(unitGrants(scenario, s, s.units[STEG_A]!).ignoreSaveModifiers).toBeFalsy();
  });

  it('ignores Rend and other save-roll modifiers for the bearer', () => {
    const rend2 = weapon({ rend: 2 });
    expect(mods(CHIEF, 2).rend + rend2.rend).toBe(0);
    expect(mods(STEG_A, 2).rend + rend2.rend).toBe(2);
  });
});
