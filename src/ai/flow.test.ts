import { describe, expect, it } from 'vitest';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  SERAPHON_RAPTADON_HUNTERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from '../data/lists.js';
import { createEngine, createScenario, unitCentre, type GameState } from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { flowPlacement } from './flow.js';
import { loadChampion } from './index.js';
import { movementCandidates, plannedMovementAction } from './movementPlan.js';
import { configForArmy, type NpcConfig } from './params/schema.js';
import { moveTowards } from './placement.js';

const scenario = createScenario([BLADES_OF_KHORNE_KHORNATE_LEGION, SERAPHON_RAPTADON_HUNTERS]);
const engine = createEngine(scenario);

/** Twenty Blood Warriors with one of their own Heroes standing just in front of them. */
function blocked(): { s: GameState; id: string } {
  const s = editable(startGame(engine, 1));
  const own = Object.values(s.units).filter((u) => u.owner === 0);
  const warriors = own.find((u) => u.models.length === 20)!;
  const hero = own.find((u) => u.name === 'Skulltaker')!;
  keepOnly(s, [warriors.id, hero.id]);
  placeUnit(scenario, s, warriors.id, 20, 10, 90);
  const front = Math.max(...s.units[warriors.id]!.models.map((m) => m.x));
  placeUnit(scenario, s, hero.id, front + 2.2, 10, 90);
  s.phase = 'movement';
  s.stack = [];
  s.active = 0;
  const declared = engine.apply(s, { t: 'move', unit: warriors.id, kind: 'normal' }).state;
  return { s: declared, id: warriors.id };
}

const gain = (s: GameState, id: string, models: { x: number }[]): number =>
  models.reduce((sum, m) => sum + m.x, 0) / models.length - unitCentre(s.units[id]!).x;

describe('flowPlacement (GH227)', () => {
  it('takes a big unit past a friend that stops the rigid block', () => {
    const { s, id } = blocked();
    const target = { x: 50, y: 10 };
    const rigid = moveTowards(engine, s, id, target);
    const flowed = moveTowards(engine, s, id, target, Infinity, { flowMoves: true })!;
    expect(engine.checkPlacement(s, flowed)).toEqual([]);
    expect(gain(s, id, flowed.models)).toBeGreaterThan(rigid ? gain(s, id, rigid.models) + 0.5 : 1);
  });
  it('is the rigid move without the switch, and leaves small units alone', () => {
    const { s, id } = blocked();
    const target = { x: 50, y: 10 };
    expect(moveTowards(engine, s, id, target, Infinity, {})).toEqual(
      moveTowards(engine, s, id, target),
    );
    const hero = Object.values(s.units).find((u) => u.name === 'Skulltaker')!;
    expect(
      flowPlacement(engine, s, hero, { dx: 1, dy: 0, allowance: 5, towards: target }),
    ).toBeNull();
  });
});

describe('the movement plan of a tuned army (GH227)', () => {
  const tuned = (features: Record<string, boolean>): NpcConfig => {
    const c = loadChampion();
    return { ...c, features: { ...c.features, ...features } };
  };
  it('walks towards an objective more than a move away', () => {
    const s = editable(startGame(engine, 1));
    const warriors = Object.values(s.units).find((u) => u.owner === 0 && u.models.length === 20)!;
    keepOnly(s, [warriors.id]);
    placeUnit(scenario, s, warriors.id, 8, 36, 90);
    s.phase = 'movement';
    s.stack = [];
    s.active = 0;
    const advances = (c: NpcConfig) =>
      movementCandidates(engine, s, c, 0).filter((m) => m.why === 'advance');
    expect(advances(tuned({ objectiveAdvance: false }))).toEqual([]);
    expect(advances(tuned({ objectiveAdvance: true })).length).toBeGreaterThan(0);
  });
  it('moves the unit nearest the enemy first', () => {
    const s = editable(startGame(engine, 1));
    const [back, front] = Object.values(s.units).filter(
      (u) => u.owner === 0 && u.models.length === 20,
    );
    const foe = Object.values(s.units).find((u) => u.owner === 1 && u.name.includes('Stegadon'))!;
    keepOnly(s, [back!.id, front!.id, foe.id]);
    placeUnit(scenario, s, back!.id, 8, 10, 90);
    placeUnit(scenario, s, front!.id, 22, 34, 90);
    placeUnit(scenario, s, foe.id, 50, 22, 270);
    s.phase = 'movement';
    s.stack = [];
    s.active = 0;
    const first = (c: NpcConfig) =>
      plannedMovementAction(engine, s, c, 0, { t: 'move', unit: back!.id, kind: 'normal' });
    expect(first(tuned({ frontFirst: false }))).toMatchObject({ t: 'move', unit: back!.id });
    expect(first(tuned({ frontFirst: true }))).toMatchObject({ t: 'move', unit: front!.id });
  });
});

describe('tuning by army (GH227)', () => {
  it('lays an army over the champion and leaves the gated armies as they are', () => {
    const c = loadChampion();
    for (const l of [SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_RAPTADON_HUNTERS]) {
      expect(configForArmy(c, l.faction)).toBe(c);
    }
    const daughters = configForArmy(c, 'daughters-of-khaine');
    expect(daughters.features).toMatchObject({ ...c.features, ...daughters.features });
    expect(daughters.features.targets).toBe(true);
    expect(c.features.targets).toBe(false);
    expect(daughters.priors.nodes).toBe(c.priors.nodes);
    expect(configForArmy(c, 'daughters-of-khaine')).toBe(daughters);
    // GH227c: `targets` is off again for the others, and Cities weigh VP as v4 did.
    expect(configForArmy(c, 'blades-of-khorne').features.targets).toBe(false);
    expect(configForArmy(c, 'cities-of-sigmar').priors.moveVpPoints).toBe(30);
  });
});
