/**
 * M5s: the baseline wizard casts its mortal-wound spell (Comet's Call) before summoning, and never summons a
 * Malevolent Maelstrom (it detonates among its own side).
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  profileOf,
  unitDistance,
  type GameState,
} from '../engine/index.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { chooseAction, maelstromGoal, maelstromSpotIsHostile } from './baseline.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);
const KROAK = '0:0';
const DRYADS = '1:6';
/** Comet's Call (Lore of Celestial Manipulation), Kroak's mortal-wound spell. */
const COMETS_CALL = '78d-5a7e-a6c9-7674';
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
  it("Kroak casts Comet's Call at a unit in range before summoning", () => {
    const s = heroPhase();
    const a = chooseAction(engine, s);
    expect(a).toMatchObject({ t: 'ability', unit: KROAK, abilityId: COMETS_CALL });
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
    // Comet's Call takes several targets (I295): the one it could finish comes first.
    expect(a).toMatchObject({ abilityId: COMETS_CALL });
    expect(a.t === 'ability' && a.targets?.[0]).toBe('1:1');
  });

  it('summons the Maelstrom only where enemy points outweigh friendly ones within 9"', () => {
    const lonely = heroPhase();
    placeUnit(scenario, lonely, DRYADS, 60, 5);
    expect(maelstromSpotIsHostile(engine, lonely, lonely.units[KROAK]!)).toBe(false);
    // The spot is more than 9" from every enemy, and the Maelstrom walks toward them before it
    // detonates, so a crowd within 9" plus its move of the spot opens the gate; a far one does not.
    const verdicts = [30, 60].map((x) => {
      const crowded = heroPhase([DRYADS, '1:0', '1:1', '1:2']);
      placeUnit(scenario, crowded, DRYADS, x, 22);
      placeUnit(scenario, crowded, '1:0', x, 26);
      placeUnit(scenario, crowded, '1:1', x, 18);
      placeUnit(scenario, crowded, '1:2', x + 2, 22);
      return maelstromSpotIsHostile(engine, crowded, crowded.units[KROAK]!);
    });
    expect(verdicts).toEqual([true, false]);
  });
});

describe('Maelstrom movement (M5w)', () => {
  function withMaelstrom(): GameState {
    const s = heroPhase();
    placeUnit(scenario, s, DRYADS, 60, 5);
    const summoned = engine.apply(s, { t: 'ability', unit: KROAK, abilityId: MAELSTROM }).state;
    return editable(engine.apply(summoned, chooseAction(engine, summoned)).state);
  }
  const idOf = (s: GameState): string =>
    s.unitOrder.find((u) => u.endsWith('e699-49b7-d2b8-d5fc'))!;

  it('holds when no reachable spot has more enemy than friendly points within 9"', () => {
    const s = withMaelstrom();
    expect(maelstromGoal(engine, s, s.units[idOf(s)]!)).toBeNull();
  });

  it('moves toward a spot where enemy points outweigh friendly ones', () => {
    const s = withMaelstrom();
    const m = s.units[idOf(s)]!;
    const at = { x: m.models[0]!.x, y: m.models[0]!.y };
    placeUnit(scenario, s, DRYADS, at.x + 14, at.y);
    const goal = maelstromGoal(engine, s, m);
    expect(goal).not.toBeNull();
    expect(Math.hypot(goal!.x - (at.x + 14), goal!.y - at.y)).toBeLessThan(14);
  });
});

describe('no casting near own Maelstrom (M5w2)', () => {
  const maelstromId = (s: GameState): string =>
    s.unitOrder.find((u) => u.endsWith('e699-49b7-d2b8-d5fc'))!;

  function withPlacedMaelstrom(mx: number, my: number): GameState {
    const s = heroPhase();
    placeUnit(scenario, s, DRYADS, 60, 5);
    const summoned = applyUntil(
      engine,
      s,
      { t: 'ability', unit: KROAK, abilityId: MAELSTROM },
      (r) => r.state.unitOrder.some((u) => u.endsWith('e699-49b7-d2b8-d5fc')),
    ).state;
    const placed = editable(engine.apply(summoned, chooseAction(engine, summoned)).state);
    placeUnit(scenario, placed, DRYADS, 30, 22);
    placeUnit(scenario, placed, maelstromId(placed), mx, my);
    placed.units[KROAK]!.castsUsed = 0;
    placed.units[KROAK]!.abilitiesUsed = [];
    placed.players[0].spellsAttempted = [];
    placed.stack = [];
    placed.phase = 'hero';
    placed.active = 0;
    return placed;
  }

  it('does not cast spells within 12" of own Maelstrom, and casts outside 12"', () => {
    const near = withPlacedMaelstrom(28, 22);
    expect(
      unitDistance(scenario, near.units[KROAK]!, near.units[maelstromId(near)]!),
    ).toBeLessThanOrEqual(12);
    expect(chooseAction(engine, near)).toEqual({ t: 'pass' });

    const far = withPlacedMaelstrom(40, 22);
    expect(unitDistance(scenario, far.units[KROAK]!, far.units[maelstromId(far)]!)).toBeGreaterThan(
      12,
    );
    expect(chooseAction(engine, far)).toMatchObject({
      t: 'ability',
      unit: KROAK,
      abilityId: COMETS_CALL,
    });
  });

  it('still unbinds when within 12" of own Maelstrom', () => {
    const s = withPlacedMaelstrom(28, 22);
    s.units['1:0']!.status = 'battlefield';
    for (const m of s.units['1:0']!.models) m.alive = true;
    placeUnit(scenario, s, '1:0', 35, 22);
    s.active = 1;
    s.stack = [
      { t: 'spell', unit: '1:0', abilityId: '97df-e136-9fb4-5aca', target: DRYADS, roll: 7 },
      {
        t: 'reaction',
        player: 0,
        options: [{ ability: 'unbind', unit: KROAK, cost: 0 }],
        trigger: 'spell:1:0:Jade Thorns',
      },
    ];
    expect(chooseAction(engine, s)).toEqual({ t: 'ability', unit: KROAK, abilityId: 'unbind' });
  });
});
