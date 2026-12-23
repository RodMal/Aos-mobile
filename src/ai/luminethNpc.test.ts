import { describe, expect, it } from 'vitest';
import { LUMINETH_AELEMENTOR_GUARDIANS, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { packOrFallback } from '../engine/extensions.js';
import { createEngine, createScenario } from '../engine/index.js';
import { placeUnit } from '../engine/test-helpers.js';
import type { GameState } from '../engine/types.js';
import { activeObjectives } from '../rules/core/objectives.js';
import { luminethKit } from '../rules/factions/lumineth.fixtures.js';
import { stateOf } from '../rules/factions/luminethCore.js';
import { WATERWAYS_ID } from '../rules/factions/luminethUnits.js';
import { chooseAction } from './baseline.js';
import { LEFT_ALONE, LUMINETH_NPC, npcSetsUpAgain } from './luminethNpc.js';

describe('the NPC plays Lumineth Realm-lords (LR8)', () => {
  it("plays whole games with its units' abilities and runes, and leaves some alone", () => {
    const own = createEngine(
      createScenario([LUMINETH_AELEMENTOR_GUARDIANS, SYLVANETH_LORDS_OF_THE_CLAN]),
    );
    const used = new Set<string>();
    let answers = 0;
    for (const seed of [1, 2]) {
      let s = own.newGame(seed);
      for (let i = 0; i < 5000; i++) {
        const d = own.decision(s);
        if (!d) break;
        const hook = d.player === 0 ? LUMINETH_NPC.chooseAction(own, s, 0) : null;
        if (hook?.t === 'ability') used.add(hook.abilityId);
        if (hook?.t === 'choose') answers++;
        s = own.apply(s, packOrFallback(own, s, chooseAction)).state;
      }
      expect(s.winner ?? 'none').not.toBe('none');
    }
    expect(used.size).toBeGreaterThanOrEqual(5);
    expect(answers).toBeGreaterThan(0);
    expect(LEFT_ALONE.filter((id) => used.has(id))).toEqual([]);
  }, 60_000);
});

describe('setting a Lumineth unit up again', () => {
  const kit = luminethKit([
    { name: 'The Light of Eltharion', regiment: 0, general: true },
    { name: 'Ydrilan Riverblades', regiment: 0 },
  ]);
  const { scenario, engine } = kit;
  const [RIVERBLADES, DRYADS] = ['0:1', '1:6'];
  const put = (s: GameState, id: string, x: number, y: number) => placeUnit(scenario, s, id, x, y);

  it('happens only to reach an objective it could not walk to', () => {
    const s = kit.fresh([RIVERBLADES, DRYADS], 'movement');
    // With the river rune depicted they may be set up anywhere more than 9" from enemy units.
    stateOf(s, 0).depicted = { round: s.round, rune: 'river', targets: [] };
    put(s, RIVERBLADES, 8, 41);
    put(s, DRYADS, 57, 3);
    const goes = () => npcSetsUpAgain(engine, s, s.units[RIVERBLADES]!, WATERWAYS_ID);
    expect(goes()).toBe(true);
    // An enemy it could reach by walking and charging.
    put(s, DRYADS, 14, 40);
    expect(goes()).toBe(false);
    put(s, DRYADS, 57, 3);
    // It holds an objective already.
    const o = activeObjectives(scenario, s)[0]!;
    put(s, RIVERBLADES, o.x, o.y);
    expect(goes()).toBe(false);
  });
});
