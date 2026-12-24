import { describe, expect, it } from 'vitest';
import { findWarscroll, type FactionSlug } from '../data/catalog.js';
import {
  builtInLists,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from '../data/lists.js';
import { buildProfile, NEXUS_PIECES } from '../data/profile.js';
import { factionTerrainOf } from '../rules/army/legality.js';
import { bestAllocations } from '../ai/baseline.js';
import { coveringFireAllocations } from './eligibility.js';
import {
  createEngine,
  createScenario,
  IllegalActionError,
  inCombat,
  profileOf,
  unitDistance,
  type GameState,
} from './index.js';
import { editable, keepOnly, passTo, placeUnit, skipWindows, startGame } from './test-helpers.js';
import { eventLine } from '../ui/game/eventText.js';
import { WYLDWOOD_OUTLINES, WYLDWOOD_PIECES } from '../data/wyldwood.js';
import {
  baseFootprint,
  convexPolygonsOverlap,
  footprintGap,
  footprintGapAtLeast,
  footprintPolygon,
  footprintsOverlap,
  pointInPolygon,
  type Footprint,
  type ReadonlyPoint,
} from '../geom/index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const WYLDWOOD = '0:terrain';
const REALMSHAPER = '1:terrain';

function named(s: GameState, name: string) {
  return Object.values(s.units).find((u) => u.name === name)!;
}

/** Dryads 1.5" from the enemy Realmshaper Engine, the Sylvaneth Wyldwood far away. */
function nearEngine(): GameState {
  const s = editable(startGame(engine, 1));
  const dryads = named(s, 'Dryads');
  keepOnly(s, [dryads.id, WYLDWOOD, REALMSHAPER, '1:1']);
  placeUnit(scenario, s, dryads.id, 24, 22);
  placeUnit(scenario, s, REALMSHAPER, 34, 22);
  const gap = unitDistance(scenario, dryads, s.units[REALMSHAPER]!);
  for (const m of s.units[REALMSHAPER]!.models) m.x -= gap - 1.5;
  placeUnit(scenario, s, WYLDWOOD, 4, 4);
  placeUnit(scenario, s, '1:1', 55, 40);
  return s;
}

describe('faction terrain (owner ruling, 2026-11-11)', () => {
  it('uses the owner\'s footprints: the traced Wyldwood crescent and a 6" square engine', () => {
    const units = startGame(engine, 1).units;
    expect(profileOf(scenario, units[WYLDWOOD]!).models).toEqual([
      { base: WYLDWOOD_PIECES[0], champion: false },
    ]);
    expect(profileOf(scenario, units[REALMSHAPER]!).models).toEqual([
      { base: { kind: 'rect', lengthMm: 152.4, widthMm: 152.4 }, champion: false },
    ]);
  });

  it("uses the base size the data gives, and the owner's approximate size where it gives none (I653)", () => {
    const base = (faction: FactionSlug, name: string) =>
      buildProfile(findWarscroll(faction, name)).models.map((m) => m.base);
    const round = (diameterMm: number) => [{ kind: 'round', diameterMm }];
    expect(base('daughters-of-khaine', 'Shrine of Dark Tribute')).toEqual(round(130));
    expect(base('cities-of-sigmar', "Dawner's Triumph")).toEqual(round(100));
    expect(base('disciples-of-tzeentch', 'Argent Shard')).toEqual(round(80));
    // "Use model" in the data: the owner's approximate sizes (2026-12-22).
    expect(base('blades-of-khorne', 'Skull Altar')).toEqual([
      { kind: 'rect', lengthMm: 135, widthMm: 80 },
    ]);
    const oval = (lengthMm: number, widthMm: number) => [{ kind: 'oval', lengthMm, widthMm }];
    expect(base('ogor-mawtribes', 'Mawpit')).toEqual(oval(240, 145));
    expect(base('ogor-mawtribes', 'Great Mawpot')).toEqual(oval(175, 100));
    expect(base('nighthaunt', 'Nexus of Grief')).toEqual([NEXUS_PIECES[0]]);
    // The owner's approximate sizes of 2026-12-24 (I1000).
    expect(base('flesh-eater-courts', 'Charnel Throne')).toEqual([
      { kind: 'rect', lengthMm: 4.5 * 25.4, widthMm: 2.5 * 25.4 },
    ]);
  });

  it('every built-in list with room for its faction terrain takes it (issue 226)', () => {
    const without = builtInLists().filter((l) => !l.factionTerrain);
    // Raptadon Hunters is 2000 points and the Realmshaper Engine costs 20: the owner's call.
    expect(without.map((l) => l.id)).toEqual(['seraphon-raptadon-hunters']);
    // A new list starts with the free piece where a faction has two.
    expect(factionTerrainOf('ogor-mawtribes')?.name).toBe('Mawpit');
  });

  it('treats the crescent as concave: a base in its hollow is close but does not overlap', () => {
    const fp = baseFootprint({ kind: 'outline', points: WYLDWOOD_OUTLINES[0]! }, 30, 20, 37);
    const pts = fp.kind === 'polygon' ? fp.outline : [];
    // The midpoint between the two tips lies in the hollow; walk towards the trunk.
    let tips: [ReadonlyPoint, ReadonlyPoint] = [pts[0]!, pts[0]!];
    for (const p of pts) {
      for (const q of pts) {
        if (
          Math.hypot(p[0] - q[0], p[1] - q[1]) >
          Math.hypot(tips[0][0] - tips[1][0], tips[0][1] - tips[1][1])
        ) {
          tips = [p, q];
        }
      }
    }
    let x = (tips[0][0] + tips[1][0]) / 2;
    let y = (tips[0][1] + tips[1][1]) / 2;
    const base = (): Footprint => baseFootprint({ kind: 'round', diameterMm: 25 }, x, y);
    const dx = 30 - x;
    const dy = 20 - y;
    const len = Math.hypot(dx, dy);
    while (footprintGap(fp, base()) > 0.3) {
      x += (dx / len) * 0.02;
      y += (dy / len) * 0.02;
    }
    expect(pointInPolygon([x, y], pts)).toBe(false);
    expect(footprintsOverlap(fp, base())).toBe(false);
    expect(footprintGap(fp, base())).toBeGreaterThan(0);
    expect(footprintGapAtLeast(fp, base(), 3)).toBe(false);
    // A convex test (the crescent's own outline treated as convex) would wrongly overlap.
    expect(convexPolygonsOverlap(pts, footprintPolygon(base()))).toBe(true);
  });

  it('never acts: no options, and actions naming it are rejected', () => {
    let s = nearEngine();
    for (const phase of ['hero', 'movement', 'shooting', 'charge', 'combat', 'end'] as const) {
      s = passTo(engine, s, phase);
      // The only option is the player's: setting up a further Wyldwood in the hero phase.
      expect(
        engine
          .unitOptions(s, WYLDWOOD)
          .filter((o) => !(o.t === 'ability' && o.abilityId === 'awakened-wyldwood-setup')),
      ).toEqual([]);
    }
    const move = passTo(engine, nearEngine(), 'movement');
    expect(() => engine.apply(move, { t: 'move', unit: WYLDWOOD, kind: 'normal' })).toThrow(
      IllegalActionError,
    );
    const charge = passTo(engine, nearEngine(), 'charge');
    expect(() => engine.apply(charge, { t: 'charge', unit: WYLDWOOD })).toThrow(/faction terrain/);
  });

  it('puts no unit in combat: normal moves and runs, and no charge at it', () => {
    const s = nearEngine();
    const dryads = named(s, 'Dryads');
    expect(inCombat(scenario, s, dryads)).toBe(false);
    const move = passTo(engine, s, 'movement');
    // (A destroyed Alarielle also offers The Goddess Of Life on any Sylvaneth unit: not a move.)
    expect(
      engine.unitOptions(move, dryads.id).flatMap((o) => (o.t === 'move' ? [o.kind] : [])),
    ).toEqual(['normal', 'run']);
    expect(
      engine
        .unitOptions(move, dryads.id)
        .some((o) => o.t === 'command' && o.command === 'atTheDouble'),
    ).toBe(true);
    // A normal move that stays 1.5" from the engine is legal: no combat range.
    const step = engine.apply(move, { t: 'move', unit: dryads.id, kind: 'normal' }).state;
    const placement = {
      unit: dryads.id,
      models: dryads.models.map((m, i) => ({ i, x: m.x, y: m.y + 2, rot: m.rot })),
    };
    expect(engine.checkPlacement(step, placement).map((v) => v.code)).toEqual([]);
    // Only the terrain is within 12": nothing to charge.
    const charge = passTo(engine, s, 'charge');
    expect(engine.unitOptions(charge, dryads.id)).toEqual([]);
  });

  it('may be attacked in the combat phase by units within 3", but need not be', () => {
    // Sacred Edifice's start-of-combat window (the Realmshaper's own ability, I605) is passed.
    const combat = skipWindows(engine, passTo(engine, nearEngine(), 'combat'));
    const dryads = named(combat, 'Dryads');
    const d = engine.decision(combat);
    expect(d).toMatchObject({ kind: 'fightPick', player: 0, canPass: true });
    // Passing declines; the phase can then end.
    const passed = engine.apply(combat, { t: 'pass' }).state;
    expect(engine.decision(passed)).toMatchObject({ kind: 'main', phase: 'combat' });
    // Fighting offers the terrain as a melee target.
    let f = engine.apply(combat, { t: 'fight', unit: dryads.id }).state;
    f = engine.apply(f, { t: 'pass' }).state; // no pile-in
    const targets = engine.targetOptions(f, dryads.id, 'fight');
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.every((w) => w.targets.some((t) => t.unit === REALMSHAPER))).toBe(true);
  });

  it('declining to attack the terrain does not stop the unit fighting later if an enemy comes within 3"', () => {
    // Sacred Edifice's start-of-combat window (the Realmshaper's own ability, I605) is passed.
    const combat = skipWindows(engine, passTo(engine, nearEngine(), 'combat'));
    const dryads = named(combat, 'Dryads');
    const passed = editable(engine.apply(combat, { t: 'pass' }).state);
    expect(passed.units[dryads.id]!.fought).toBe(false);
    // An enemy unit ends up within 3" (as a pile-in would bring it) in the same tier.
    const kx = dryads.models[0]!.x;
    const ky = dryads.models[0]!.y;
    placeUnit(scenario, passed, '1:1', kx, ky + 4.2);
    expect(inCombat(scenario, passed, passed.units[dryads.id]!)).toBe(true);
    expect(engine.unitOptions(passed, dryads.id)).toContainEqual({ t: 'fight' });
  });

  it('ignores enemy faction terrain when checking whether a charge roll is in range', () => {
    const s = nearEngine();
    const dryads = named(s, 'Dryads');
    // Put the nearest real enemy 11.6" away while the Realmshaper Engine stays 1.5" away.
    placeUnit(scenario, s, '1:1', 6, 22);
    for (let k = 0; k < 3; k++) {
      const enemyGap = unitDistance(scenario, dryads, s.units['1:1']!);
      for (const m of s.units['1:1']!.models) m.x += enemyGap - 11.6;
    }
    expect(unitDistance(scenario, dryads, s.units[REALMSHAPER]!)).toBeCloseTo(1.5, 1);
    expect(unitDistance(scenario, dryads, s.units['1:1']!)).toBeCloseTo(11.6, 1);

    const charge = passTo(engine, s, 'charge');
    expect(engine.unitOptions(charge, dryads.id)).toContainEqual({ t: 'charge' });

    const logCtx = {
      unitName: (id: string) => charge.units[id]?.name ?? id,
      playerName: (p: 0 | 1) => (p === 0 ? 'Sylvaneth' : 'Seraphon'),
      weaponName: (_a: string, w: string) => w,
      objectiveName: (id: string) => id,
    };

    const seenFailed = new Set<number>();
    let sawTwelveSuccess = false;
    for (let rng = 1; rng <= 500 && (seenFailed.size < 6 || !sawTwelveSuccess); rng++) {
      const res = engine.apply({ ...charge, rng }, { t: 'charge', unit: dryads.id });
      const roll = res.events.find((e) => e.t === 'chargeRoll');
      expect(roll?.t).toBe('chargeRoll');
      if (roll?.t !== 'chargeRoll') continue;
      const total = roll.dice[0] + roll.dice[1];
      if (total >= 5 && total <= 10) {
        seenFailed.add(total);
        expect(roll.success).toBe(false);
        expect(eventLine(roll, logCtx)?.text).toMatch(/failed$/);
        expect(res.state.stack).toEqual([]);
        expect(engine.decision(res.state)).toMatchObject({ kind: 'main', phase: 'charge' });
      } else if (total === 12) {
        sawTwelveSuccess = true;
        expect(roll.success).toBe(true);
        expect(engine.decision(res.state)).toMatchObject({
          kind: 'place',
          reason: 'charge',
          unit: dryads.id,
        });
      }
    }
    expect([...seenFailed].sort((a, b) => a - b)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(sawTwelveSuccess).toBe(true);
  });

  it('can be shot at, by a player and by the computer only when nothing better is in range (I832)', () => {
    const s = editable(startGame(engine, 1));
    const alarielle = named(s, 'Alarielle the Everqueen');
    keepOnly(s, [alarielle.id, WYLDWOOD, REALMSHAPER, '1:1']);
    placeUnit(scenario, s, WYLDWOOD, 4, 4);
    placeUnit(scenario, s, alarielle.id, 24, 22);
    placeUnit(scenario, s, REALMSHAPER, 32, 22);
    placeUnit(scenario, s, '1:1', 12, 22);
    s.active = 0;
    s.phase = 'shooting';
    s.stack = [];
    expect(engine.unitOptions(s, alarielle.id)).toContainEqual({ t: 'shoot' });
    const targets = engine.targetOptions(s, alarielle.id, 'shoot');
    expect(targets.length).toBeGreaterThan(0);
    for (const w of targets) {
      expect(w.targets.map((t) => t.unit).sort()).toEqual(['1:1', REALMSHAPER].sort());
    }
    const picks = (st: GameState) =>
      bestAllocations(engine, st, st.units[alarielle.id]!, 'shoot').allocations.map(
        (a) => a.target,
      );
    expect(new Set(picks(s))).toEqual(new Set(['1:1']));
    // With the other unit out of range the terrain is the only target, and it takes the damage.
    const alone = editable(s);
    placeUnit(scenario, alone, '1:1', 57, 41);
    expect(new Set(picks(alone))).toEqual(new Set([REALMSHAPER]));
    let hurt = 0;
    for (let rng = 1; rng <= 10; rng++) {
      const after = engine.apply(
        { ...alone, rng },
        {
          t: 'shoot',
          unit: alarielle.id,
          allocations: targets.map((w) => ({ weaponId: w.weaponId, target: REALMSHAPER })),
        },
      ).state;
      hurt += after.units[REALMSHAPER]!.damage;
    }
    expect(hurt).toBeGreaterThan(0);
  });

  it("every army's faction terrain can be shot at (I832)", () => {
    const byFaction = new Map(
      builtInLists().map((l) => [
        l.faction,
        { ...l, factionTerrain: factionTerrainOf(l.faction)!.name },
      ]),
    );
    expect(byFaction.size).toBeGreaterThanOrEqual(8);
    for (const list of byFaction.values()) {
      const sc = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, list]);
      const game = createEngine(sc);
      const s = editable(startGame(game, 1));
      const alarielle = named(s, 'Alarielle the Everqueen');
      if (!s.units['1:terrain']) {
        s.units['1:terrain'] = game.newGame(1, { deploy: true }).units['1:terrain']!;
        s.unitOrder.push('1:terrain');
      }
      s.units['1:terrain'].status = 'battlefield';
      keepOnly(s, [alarielle.id, '1:terrain']);
      placeUnit(sc, s, alarielle.id, 24, 22);
      placeUnit(sc, s, '1:terrain', 33, 22);
      s.active = 0;
      s.phase = 'shooting';
      s.stack = [];
      const hit = game.targetOptions(s, alarielle.id, 'shoot').flatMap((w) => w.targets);
      expect(new Set(hit.map((t) => t.unit)), list.faction).toEqual(new Set(['1:terrain']));
    }
  }, 30_000);

  it('Covering Fire ignores enemy faction terrain when picking the closest enemy target', () => {
    const s = editable(startGame(engine, 1));
    const alarielle = named(s, 'Alarielle the Everqueen');
    keepOnly(s, [alarielle.id, WYLDWOOD, REALMSHAPER, '1:1']);
    placeUnit(scenario, s, WYLDWOOD, 4, 4);
    placeUnit(scenario, s, alarielle.id, 24, 22);
    // Realmshaper Engine is closer (4") than the real enemy unit (9", within 18" Spear of Kurnoth).
    placeUnit(scenario, s, REALMSHAPER, 32, 22);
    const terrainGap = unitDistance(scenario, alarielle, s.units[REALMSHAPER]!);
    for (const m of s.units[REALMSHAPER]!.models) m.x -= terrainGap - 4;
    placeUnit(scenario, s, '1:1', 12, 22);
    const enemyGap = unitDistance(scenario, alarielle, s.units['1:1']!);
    for (const m of s.units['1:1']!.models) m.x += enemyGap - 9;
    expect(unitDistance(scenario, alarielle, s.units[REALMSHAPER]!)).toBeLessThan(
      unitDistance(scenario, alarielle, s.units['1:1']!),
    );

    s.active = 1;
    s.phase = 'shooting';
    s.players[0].cp = 4;
    const allocs = coveringFireAllocations(scenario, s, s.units[alarielle.id]!);
    expect(allocs.length).toBeGreaterThan(0);
    expect(allocs.every((a) => a.target === '1:1')).toBe(true);
  });
});
