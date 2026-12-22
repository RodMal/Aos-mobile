import { describe, expect, it } from 'vitest';
import { nighthauntKit } from '../rules/factions/nighthaunt.fixtures.js';
import { NIGHTHAUNT_QUICKSILVER_GHEISTS, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { activeObjectives } from '../rules/core/objectives.js';
import { createEngine, createScenario } from '../engine/index.js';
import { packOrFallback } from '../engine/extensions.js';
import { unitsWithin } from '../engine/query.js';
import { placeUnit } from '../engine/test-helpers.js';
import type { GameState } from '../engine/types.js';
import { ETHEREAL_TRANSLOCATION_ID, HUNGRY_CRYPTS_ID } from '../rules/factions/nighthaunt.js';
import { nexusesOf } from '../rules/factions/nighthauntCore.js';
import {
  CHAINS_OF_DEATH_ID,
  FELL_BLADES_ID,
  WRENCH_SOULS_ID,
} from '../rules/factions/nighthauntLores.js';
import { chooseAction } from './baseline.js';
import {
  LEFT_ALONE,
  NIGHTHAUNT_NPC,
  npcNexusSpot,
  npcSpellTarget,
  npcTranslocates,
} from './nighthauntNpc.js';

const kit = nighthauntKit([
  { name: 'Guardian of Souls', regiment: 0, general: true },
  { name: 'Chainrasps', regiment: 0 },
  { name: 'Hexwraiths', regiment: 0 },
  { name: 'Lord Executioner', regiment: 1 },
]);
const { scenario, engine } = kit;
const [GUARDIAN, RASPS, HEXWRAITHS] = ['0:0', '0:1', '0:2'];
const [SPITES, DRYADS] = ['1:4', '1:6'];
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

  it('aims each spell at a unit it does something for', () => {
    const s = kit.fresh([GUARDIAN, RASPS, HEXWRAITHS, SPITES, DRYADS]);
    put(s, GUARDIAN, 20, 28);
    put(s, HEXWRAITHS, 45, 40);
    put(s, DRYADS, 57, 3);
    kit.near(s, RASPS, SPITES, 8, 20, 20);
    const target = (id: string, among: string[]) =>
      npcSpellTarget(engine, s, s.units[GUARDIAN]!, id, among);
    // The enemy near its units, not the one far away.
    expect(target(CHAINS_OF_DEATH_ID, [DRYADS, SPITES])).toBe(SPITES);
    expect(target(CHAINS_OF_DEATH_ID, [DRYADS])).toBeNull();
    // The unit about to fight.
    expect(target(FELL_BLADES_ID, [HEXWRAITHS, RASPS])).toBe(RASPS);
    // A second move for the unit that has nothing to do where it is.
    expect(target(WRENCH_SOULS_ID, [RASPS])).toBeNull();
    expect(target(WRENCH_SOULS_ID, [RASPS, HEXWRAITHS])).toBe(HEXWRAITHS);
  });

  it('plays whole games: abilities, spells and the Nexus, and leaves some alone', () => {
    const own = createEngine(
      createScenario([NIGHTHAUNT_QUICKSILVER_GHEISTS, SYLVANETH_LORDS_OF_THE_CLAN]),
    );
    const used = new Set<string>();
    let moved = 0;
    for (const seed of [1, 2]) {
      let s = own.newGame(seed);
      for (let i = 0; i < 5000; i++) {
        const d = own.decision(s);
        if (!d) break;
        const top = s.stack[s.stack.length - 1];
        const hook = d.player === 0 ? NIGHTHAUNT_NPC.chooseAction(own, s, 0) : null;
        if (hook?.t === 'ability') used.add(hook.abilityId);
        if (hook?.t === 'place' && top?.t === 'place') {
          moved++;
          expect(own.checkPlacement(s, hook.placement)).toEqual([]);
        }
        s = own.apply(s, packOrFallback(own, s, chooseAction)).state;
      }
      expect(s.winner ?? 'none').not.toBe('none');
    }
    expect(used.size).toBeGreaterThanOrEqual(8);
    expect(LEFT_ALONE.filter((id) => used.has(id))).toEqual([]);
    expect(moved).toBeGreaterThan(0);
  }, 60_000);

  it('moves a Nexus nobody is near to its fighting units', () => {
    const own = createEngine(
      createScenario([NIGHTHAUNT_QUICKSILVER_GHEISTS, SYLVANETH_LORDS_OF_THE_CLAN]),
    );
    let s = own.newGame(3);
    for (let i = 0; i < 5000; i++) {
      const d = own.decision(s);
      if (!d) break;
      const a = packOrFallback(own, s, chooseAction);
      if (a.t === 'ability' && a.abilityId === HUNGRY_CRYPTS_ID && d.player === 0) {
        const up = own.apply(s, a).state;
        const nexus = nexusesOf(own.scenario, s, 0)[0]!;
        const spot = npcNexusSpot(own, up, up.units[a.unit]!);
        if (spot) {
          const after = own.apply(up, { t: 'place', placement: spot }).state;
          const there = after.units[a.unit]!;
          expect(nexus.owner).toBe(0);
          expect(
            Object.values(after.units).some(
              (u) =>
                u.owner === 0 &&
                u.id !== there.id &&
                u.status === 'battlefield' &&
                unitsWithin(own.scenario, there, u, 3),
            ),
          ).toBe(true);
          return;
        }
      }
      s = own.apply(s, a).state;
    }
    throw new Error('it never moved a Nexus');
  }, 60_000);
});
