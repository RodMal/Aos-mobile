import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { applyEverGrowing } from '../rules/factions/sylvaneth.js';
import { legalTargetsForSpec } from './abilities/effects.js';
import {
  createEngine,
  createScenario,
  inCreepingOvergrowth,
  overgrownTokenIds,
  overgrowthReach,
  type GameState,
} from './index.js';
import { modelsOutsideOvergrowth, terrainFeatures, whollyWithinFeature } from './overgrowth.js';
import { unitFootprints } from './query.js';
import { editable, keepOnly, placeUnit, startGame } from './test-helpers.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const WYLDWOOD = '0:terrain';
const REALMSHAPER = '1:terrain';
const terrain = (id: string) => scenario.battlefield.terrain.find((t) => t.id === id)!;

function named(s: GameState, name: string) {
  return Object.values(s.units).find((u) => u.name === name)!;
}

/** A game with only the listed units on the battlefield (faction terrain included). */
function arena(ids: string[]): GameState {
  const s = editable(startGame(engine, 1));
  if (!s.units[WYLDWOOD]) {
    const reserve = engine.newGame(1, { deploy: true });
    for (const id of [WYLDWOOD, REALMSHAPER]) {
      s.units[id] = { ...reserve.units[id]!, status: 'battlefield' };
      s.unitOrder.push(id);
    }
  }
  for (const id of [WYLDWOOD, REALMSHAPER]) s.units[id]!.status = 'battlefield';
  keepOnly(s, ids);
  s.overgrown = [[], []];
  return s;
}

describe('Ever Growing (Awakened Wyldwood)', () => {
  it('gives the closest terrain feature without a friendly token a token, with no range cap', () => {
    const s = arena([WYLDWOOD]);
    // 4" below the west outcrop; the south ruin is next closest.
    placeUnit(scenario, s, WYLDWOOD, 22, 23.5);
    applyEverGrowing(scenario, s);
    expect(s.overgrown![0]).toEqual(['outcrop-w']);
    // Next round: outcrop-w already has one, so the next closest is picked.
    applyEverGrowing(scenario, s);
    expect(s.overgrown![0]).toHaveLength(2);
    expect(s.overgrown![0]).toContain('outcrop-w');
  });

  it('stays blocked every round while the opponent holds the closest feature', () => {
    const s = arena([WYLDWOOD, '1:1']);
    placeUnit(scenario, s, WYLDWOOD, 22, 23.5);
    const o = terrain('outcrop-w');
    placeUnit(scenario, s, '1:1', o.centre[0], o.centre[1] - 4);
    for (let round = 0; round < 3; round++) {
      const notes = applyEverGrowing(scenario, s);
      expect(notes.join(' ')).toMatch(/outcrop-w|Outcrop.*controlled by the opponent/);
    }
    // No fall back to the next-closest feature: nothing ever gets a token.
    expect(s.overgrown![0]).toEqual([]);
  });

  it('gives no token when the opponent controls the closest feature', () => {
    const s = arena([WYLDWOOD, '1:1']);
    placeUnit(scenario, s, WYLDWOOD, 22, 23.5);
    const o = terrain('outcrop-w');
    placeUnit(scenario, s, '1:1', o.centre[0], o.centre[1] - 4);
    const notes = applyEverGrowing(scenario, s);
    expect(s.overgrown![0]).toEqual([]);
    expect(notes.join(' ')).toMatch(/controlled by the opponent/);
  });

  it('spreads to the enemy faction terrain when it is the closest and no enemy unit controls it (I73)', () => {
    const s = arena([WYLDWOOD, REALMSHAPER]);
    placeUnit(scenario, s, WYLDWOOD, 22, 23.5);
    placeUnit(scenario, s, REALMSHAPER, 22, 28);
    applyEverGrowing(scenario, s);
    expect(s.overgrown![0]).toEqual([REALMSHAPER]);
  });

  it('does not spread to enemy faction terrain an enemy unit controls (I73)', () => {
    const s = arena([WYLDWOOD, REALMSHAPER, '1:1']);
    placeUnit(scenario, s, WYLDWOOD, 22, 23.5);
    placeUnit(scenario, s, REALMSHAPER, 22, 28);
    placeUnit(scenario, s, '1:1', 22, 31);
    const notes = applyEverGrowing(scenario, s);
    expect(s.overgrown![0]).toEqual([]);
    expect(notes.join(' ')).toMatch(/controlled by the opponent/);
  });

  it('only Awakened Wyldwoods use it: the Seraphon Realmshaper Engine spreads nothing', () => {
    const s = arena([REALMSHAPER]);
    placeUnit(scenario, s, REALMSHAPER, 50, 30);
    applyEverGrowing(scenario, s);
    expect(s.overgrown).toEqual([[], []]);
    expect(overgrownTokenIds(scenario, s, 1)).toEqual([]);
  });

  it('tokens are per player: a Sylvaneth token gives the other army no overgrowth', () => {
    const s = arena([WYLDWOOD, '1:1']);
    placeUnit(scenario, s, WYLDWOOD, 8, 17);
    const o = terrain('outcrop-w');
    placeUnit(scenario, s, '1:1', o.centre[0], o.centre[1]);
    s.overgrown = [['outcrop-w'], []];
    expect(inCreepingOvergrowth(scenario, s, s.units['1:1']!, 0)).toBe(true);
    expect(inCreepingOvergrowth(scenario, s, s.units['1:1']!, 1)).toBe(false);
    expect(overgrownTokenIds(scenario, s, 0).sort()).toEqual([WYLDWOOD, 'outcrop-w'].sort());
  });
});

describe('creeping overgrowth range', () => {
  it('scales with the token count: 8" away is out with 2 tokens and in with 3', () => {
    const s = arena(['1:1']);
    const o = terrain('outcrop-e');
    const krox = s.units['1:1']!;
    // A point 8.5" below the outcrop's lowest corner, measured from the nearest base edge.
    const bottom = Math.max(...o.polygon.map((p) => p[1]));
    placeUnit(scenario, s, krox.id, o.centre[0], bottom + 9.5);
    s.overgrown = [['outcrop-e', 'ruin-nw'], []];
    expect(inCreepingOvergrowth(scenario, s, krox, 0)).toBe(false);
    s.overgrown = [['outcrop-e', 'ruin-nw', 'ruin-n'], []];
    expect(inCreepingOvergrowth(scenario, s, krox, 0)).toBe(true);
    // 8 tokens (7 terrain features and the far-off Realmshaper Engine): 12", so a unit next
    // to the south-east ruin, which has no token, is out.
    s.units[REALMSHAPER]!.status = 'battlefield';
    placeUnit(scenario, s, REALMSHAPER, 50, 5);
    const seven = scenario.battlefield.terrain.map((t) => t.id).filter((id) => id !== 'ruin-se');
    s.overgrown = [[...seven, REALMSHAPER], []];
    placeUnit(scenario, s, krox.id, 55, 40);
    expect(inCreepingOvergrowth(scenario, s, krox, 0)).toBe(false);
    // A 9th token, from a Wyldwood far away: the whole battlefield, so the unit is in.
    s.units[WYLDWOOD]!.status = 'battlefield';
    placeUnit(scenario, s, WYLDWOOD, 4, 12);
    expect(overgrownTokenIds(scenario, s, 0)).toHaveLength(9);
    expect(inCreepingOvergrowth(scenario, s, krox, 0)).toBe(true);
  });

  describe('the reaches of all features with a token are one area (owner, I829)', () => {
    /** The usual armies on a table whose only terrain is 1" squares centred on `spots`. */
    function table(spots: [number, number][]) {
      const terrain = spots.map(([x, y], i) => ({
        ...scenario.battlefield.terrain[0]!,
        id: `t${i}`,
        centre: [x, y] as [number, number],
        polygon: [
          [x - 0.5, y - 0.5],
          [x + 0.5, y - 0.5],
          [x + 0.5, y + 0.5],
          [x - 0.5, y + 0.5],
        ] as [number, number][],
      }));
      return { ...scenario, battlefield: { ...scenario.battlefield, terrain } };
    }
    const idOf = (name: string) => named(startGame(engine, 1), name).id;
    const alarielle = (spots: [number, number][], tokens = spots.length) => {
      const sc = table(spots);
      const s = arena([idOf('Alarielle the Everqueen')]);
      const u = named(s, 'Alarielle the Everqueen');
      placeUnit(sc, s, u.id, 30, 22);
      s.overgrown = [spots.slice(0, tokens).map((_, i) => `t${i}`), []];
      return {
        whole: inCreepingOvergrowth(sc, s, u, 0, true),
        outside: modelsOutsideOvergrowth(sc, s, 0, [{ i: 0, fp: unitFootprints(sc, u)[0]! }]),
      };
    };

    it('a base too wide for one reach fits when two overlapping reaches cover it', () => {
      const spots: [number, number][] = [
        [26.4, 22],
        [33.6, 22],
      ];
      // Her base is 6.3" across: 6" from the west feature alone does not cover it.
      expect(alarielle(spots, 1)).toEqual({ whole: false, outside: [0] });
      expect(alarielle(spots)).toEqual({ whole: true, outside: [] });
    });

    it('a base over a gap between two reaches is not covered', () => {
      const spots: [number, number][] = [
        [22.4, 22],
        [37.6, 22],
      ];
      expect(alarielle(spots)).toEqual({ whole: false, outside: [0] });
    });

    it('a base whose edge is covered but not its middle is not covered', () => {
      // Three reaches of 9" around the base leave a small hole at its centre.
      const around = (r: number) =>
        [0, 120, 240].map((a): [number, number] => [
          30 + r * Math.cos((a * Math.PI) / 180),
          22 + r * Math.sin((a * Math.PI) / 180),
        ]);
      expect(alarielle(around(9.9))).toEqual({ whole: false, outside: [0] });
      expect(alarielle(around(9.2))).toEqual({ whole: true, outside: [] });
    });

    it('a unit whose models stand in different reaches is wholly within, one stray model is not', () => {
      const sc = table([
        [22, 22],
        [38, 22],
      ]);
      const s = arena([idOf('Spite-Revenants')]);
      const u = named(s, 'Spite-Revenants');
      s.overgrown = [['t0', 't1'], []];
      const at = [18, 21, 24, 36, 39];
      u.models.forEach((m, i) => Object.assign(m, { x: at[i]!, y: 22 }));
      expect(inCreepingOvergrowth(sc, s, u, 0, true)).toBe(true);
      u.models[2]!.x = 30;
      expect(inCreepingOvergrowth(sc, s, u, 0, true)).toBe(false);
      const models = unitFootprints(sc, u).map((fp, i) => ({ i, fp }));
      expect(modelsOutsideOvergrowth(sc, s, 0, models)).toEqual([2]);
    });
  });

  it('a large round base that is in by less than its outline corners stick out counts', () => {
    const s = arena(['0:0']);
    s.units[WYLDWOOD]!.status = 'reserve';
    s.overgrown = [['outcrop-e', 'ruin-nw', 'ruin-n'], []];
    const u = s.units['0:0']!;
    const outcrop = terrainFeatures(scenario, s).find((f) => f.id === 'outcrop-e')!;
    // Straight away from the outcrop's corner in the direction of one of the outline's corners.
    const dir = [Math.cos((52.5 * Math.PI) / 180), Math.sin((52.5 * Math.PI) / 180)] as const;
    const along = (p: readonly [number, number]) => p[0] * dir[0] + p[1] * dir[1];
    const corner = [...outcrop.polygon!].sort((a, b) => along(b) - along(a))[0]!;
    const fp = unitFootprints(scenario, u)[0]!;
    if (fp.kind !== 'circle') throw new Error('needs a round base');
    for (const spare of [0.005, -0.005]) {
      const d = 9 - fp.r - spare;
      placeUnit(scenario, s, u.id, corner[0] + d * dir[0], corner[1] + d * dir[1]);
      const fps = unitFootprints(scenario, u);
      expect(whollyWithinFeature(scenario, outcrop, fps, 9)).toBe(spare > 0);
      expect(inCreepingOvergrowth(scenario, s, u, 0, true)).toBe(spare > 0);
    }
  });

  it('spells use the scaled range, and Song Of Dread needs the target wholly within it', () => {
    const s = arena(['0:5', '1:1']);
    const warsong = named(s, 'Warsong Revenant');
    expect(warsong.id).toBe('0:5');
    placeUnit(scenario, s, warsong.id, 5, 40);
    const o = terrain('outcrop-e');
    const bottom = Math.max(...o.polygon.map((p) => p[1]));
    const krox = s.units['1:1']!;
    placeUnit(scenario, s, krox.id, o.centre[0], bottom + 9.5);
    s.overgrown = [['outcrop-e', 'ruin-nw', 'ruin-n'], []];
    const within = { side: 'enemy' as const, range: 18, allowCreepingOvergrowth: true };
    expect(legalTargetsForSpec(scenario, s, warsong, within).map((u) => u.id)).toEqual([krox.id]);
    expect(
      legalTargetsForSpec(scenario, s, warsong, { ...within, creepingOvergrowthWholly: true }),
    ).toEqual([]);
  });
});

describe('Ever Growing in a played game', () => {
  it('fires at the start of the next battle round and logs which feature gained a token', () => {
    let s = startGame(engine, 3);
    const roundOne = s.overgrown![0]!.length;
    expect(roundOne).toBeGreaterThan(0);
    const notes: string[] = [];
    for (
      let i = 0;
      i < 400 && (s.round === 1 || s.stack.some((f) => f.t === 'alarielleSeason'));
      i++
    ) {
      const r = engine.apply(s, engine.defaultAction(s));
      s = r.state;
      for (const e of r.events) if (e.t === 'note') notes.push(e.text);
    }
    expect(s.round).toBe(2);
    expect(notes.some((n) => /^Ever Growing: .+ gains an overgrown token\.$/.test(n))).toBe(true);
    expect(s.overgrown![0]!.length).toBeGreaterThan(roundOne);
  });
});

describe('overgrowthReach (the board shading)', () => {
  it('is empty without tokens and follows the token count', () => {
    const s = arena([]);
    s.units[WYLDWOOD]!.status = 'reserve';
    expect(overgrowthReach(scenario, s, 0)).toEqual({ range: 0, features: [] });
    s.units[WYLDWOOD]!.status = 'battlefield';
    const ids = scenario.battlefield.terrain.map((t) => t.id);
    s.overgrown = [ids.slice(0, 2), []];
    const two = overgrowthReach(scenario, s, 0);
    expect(two.range).toBe(9); // two stored tokens plus the Wyldwood's own
    expect(two.features.map((f) => f.id)).toContain(WYLDWOOD);
    expect(overgrowthReach(scenario, s, 1).features).toEqual([]);
  });
});
