import { describe, expect, it } from 'vitest';
import { nighthauntKit } from '../rules/factions/nighthaunt.fixtures.js';
import { NIGHTHAUNT_QUICKSILVER_GHEISTS, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { activeObjectives } from '../rules/core/objectives.js';
import { createEngine, createScenario } from '../engine/index.js';
import { packOrFallback } from '../engine/extensions.js';
import { placeUnit } from '../engine/test-helpers.js';
import type { GameState } from '../engine/types.js';
import { ETHEREAL_TRANSLOCATION_ID } from '../rules/factions/nighthaunt.js';
import { chooseAction } from './baseline.js';
import { LEFT_ALONE, NIGHTHAUNT_NPC, npcTranslocates } from './nighthauntNpc.js';

const kit = nighthauntKit([
  { name: 'Guardian of Souls', regiment: 0, general: true },
  { name: 'Chainrasps', regiment: 0 },
  { name: 'Hexwraiths', regiment: 0 },
  { name: 'Lord Executioner', regiment: 1 },
]);
const { scenario, engine } = kit;
const [GUARDIAN, RASPS, DRYADS] = ['0:0', '0:1', '1:6'];
const put = (s: GameState, id: string, x: number, y: number) => placeUnit(scenario, s, id, x, y);

describe('the NPC plays Nighthaunt (NH8)', () => {
  it('sets a unit up again only to reach an objective it could not walk to', () => {
    const s = kit.fresh([GUARDIAN, RASPS, DRYADS], 'movement');
    s.players[0].cp = 4;
    put(s, GUARDIAN, 4, 40);
    put(s, RASPS, 8, 40);
    put(s, DRYADS, 57, 3);
    const goes = () => npcTranslocates(engine, s, s.units[RASPS]!, ETHEREAL_TRANSLOCATION_ID);
    const near = activeObjectives(scenario, s).some((o) => Math.hypot(o.x - 8, o.y - 40) < 14);
    expect(near).toBe(false);
    expect(goes()).toBe(true);
    // It keeps its command points for the fights.
    s.players[0].cp = 1;
    expect(goes()).toBe(false);
    s.players[0].cp = 4;
    // An enemy it could reach by walking and charging.
    put(s, DRYADS, 14, 40);
    expect(goes()).toBe(false);
    put(s, DRYADS, 57, 3);
    // It holds an objective already.
    const o = activeObjectives(scenario, s)[0]!;
    put(s, RASPS, o.x, o.y);
    expect(goes()).toBe(false);
  });

  it("plays whole games with its units' abilities, and leaves some alone", () => {
    const own = createEngine(
      createScenario([NIGHTHAUNT_QUICKSILVER_GHEISTS, SYLVANETH_LORDS_OF_THE_CLAN]),
    );
    const used = new Set<string>();
    for (const seed of [1, 2]) {
      let s = own.newGame(seed);
      for (let i = 0; i < 5000; i++) {
        const d = own.decision(s);
        if (!d) break;
        const hook = d.player === 0 ? NIGHTHAUNT_NPC.chooseAction(own, s, 0) : null;
        if (hook?.t === 'ability') used.add(hook.abilityId);
        s = own.apply(s, packOrFallback(own, s, chooseAction)).state;
      }
      expect(s.winner ?? 'none').not.toBe('none');
    }
    expect(used.size).toBeGreaterThanOrEqual(8);
    expect(LEFT_ALONE.filter((id) => used.has(id))).toEqual([]);
  }, 60_000);
});
