import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { NIGHTHAUNT_QUICKSILVER_GHEISTS, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { TACTIC_CARDS } from '../../data/catalog.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { Decision, GameEvent } from '../../engine/types.js';
import { evaluateBattleTactic, liveTacticCheck } from './battleTactics.js';
import {
  ablazeOptions,
  ablazeUnits,
  burnables,
  bestAblaze,
  SCORCHED_EARTH_ID as ID,
} from './tactics/scorchedEarth.js';

const scenario = createScenario([NIGHTHAUNT_QUICKSILVER_GHEISTS, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);
const { terrain } = scenario.battlefield;
const UNITS = ['0:0', '0:4', '0:8', '0:9'] as const; // Four Heroes, small enough to place anywhere.

/** Player 0's combat phase with only these four Heroes and one enemy unit far away. */
const scene = (): GameState => {
  const s = editable(startGame(engine, 1));
  keepOnly(s, [...UNITS, '1:6']);
  s.stack = [];
  s.active = 0;
  s.turnIndex = 0;
  s.phase = 'combat';
  for (const u of Object.values(s.units)) Object.assign(u, { shot: false, fought: false });
  UNITS.forEach((id, i) => placeUnit(scenario, s, id, 2 + 3 * i, 42));
  placeUnit(scenario, s, '1:6', 57, 2);
  return s;
};
const outside = (s: GameState) => burnables(scenario, s, 0).filter((b) => b.outside);
const beside = (s: GameState, unit: string, target: string) => {
  const b = burnables(scenario, s, 0).find((x) => x.id === target)!;
  for (let r = 0; r < 7; r += 0.5) {
    placeUnit(scenario, s, unit, b.x + r, b.y);
    const contested = ablazeOptions(scenario, s, 0).filter((o) =>
      o.units.some((u) => u.id === unit),
    );
    if (contested.length === 1 && contested[0]!.id === target) return;
  }
  throw new Error(`${unit} cannot contest only ${target}`);
};
const met = (s: GameState, tier: 'affray' | 'strike' | 'domination') =>
  evaluateBattleTactic(scenario, s, 0, ID, tier);

describe('Scorched Earth (SE1)', () => {
  it('is a battle tactic card any army can pick, in the Nighthaunt list', () => {
    const card = TACTIC_CARDS.find((c) => c.id === ID)!;
    expect(card.sections.map((x) => x.name)).toEqual(['Card', 'Affray', 'Strike', 'Domination']);
    expect(scenario.armies[0].tacticCards.map((c) => c.name)).toEqual([
      'Siege of Ashes',
      'Scorched Earth',
    ]);
  });

  it('Set Ablaze: a unit that has attacked cannot, nor 2 units set up this turn', () => {
    const s = scene();
    const [a, b] = outside(s);
    beside(s, UNITS[0], a!.id);
    beside(s, UNITS[1], b!.id);
    const now = () => ablazeOptions(scenario, s, 0);
    expect(
      now()
        .map((o) => o.id)
        .sort(),
    ).toEqual([a!.id, b!.id].sort());
    expect(ablazeUnits(now())).toEqual({ [a!.id]: UNITS[0], [b!.id]: UNITS[1] });
    s.units[UNITS[0]]!.setUpThisTurn = true;
    expect(ablazeUnits(now())).not.toBeNull();
    s.units[UNITS[1]]!.setUpThisTurn = true;
    expect(ablazeUnits(now())).toBeNull();
    expect(bestAblaze(now())).toHaveLength(1);
    s.units[UNITS[0]]!.shot = true;
    s.units[UNITS[1]]!.fought = true;
    expect(now()).toEqual([]);
  });

  it('Set Ablaze: one unit sets only one thing ablaze', () => {
    const s = scene();
    const options = burnables(scenario, s, 0)
      .slice(0, 2)
      .map((b) => ({ ...b, units: [s.units[UNITS[0]]!] }));
    expect(ablazeUnits(options)).toBeNull();
    expect(ablazeUnits(options.slice(1))).toEqual({ [options[1]!.id]: UNITS[0] });
  });

  it('is asked at the end of your own turn only, then Smoulder scores 5 VP', () => {
    const s = scene();
    const goals = outside(s).slice(0, 3);
    goals.forEach((g, i) => beside(s, UNITS[i]!, g.id));
    const vp = s.players[0].vp;
    let state = s;
    const events: GameEvent[] = [];
    let asked: Extract<Decision, { kind: 'packChoice' }> | undefined;
    for (let i = 0; i < 30 && state.active === 0; i++) {
      const d = engine.decision(state)!;
      if (d.kind === 'packChoice' && d.key === 'setAblaze') asked = d;
      const r = engine.apply(
        state,
        d.kind === 'main' ? { t: 'pass' } : engine.defaultAction(state)!,
      );
      state = r.state;
      events.push(...r.events);
    }
    expect(asked).toMatchObject({ player: 0, min: 0, max: 3 });
    expect([...state.players[0].ablaze!].sort()).toEqual(goals.map((g) => g.id).sort());
    expect(events.filter((e) => e.t === 'note' && e.text.includes('ablaze'))).toHaveLength(3);
    expect(events).toContainEqual({
      t: 'score',
      player: 0,
      vp: 5,
      reason: 'Scorched Earth — Affray: Smoulder',
    });
    expect(state.players[0].vp).toBeGreaterThanOrEqual(vp + 5);
    expect(state.players[0].tacticProgress![ID]).toBe('strike');
    // Never the other player's: the Sylvaneth army has no such card.
    expect(state.players[1].ablaze).toBeUndefined();
  });

  it('refuses a pick that needs the same unit twice', () => {
    const s = scene();
    const all = burnables(scenario, s, 0);
    // A big unit in reach of two things at once.
    const big = '0:7';
    s.units[big]!.status = 'battlefield';
    for (const m of s.units[big]!.models) m.alive = true;
    let both: string[] = [];
    for (let x = 6; x < 54 && both.length < 2; x += 1)
      for (let y = 6; y < 38 && both.length < 2; y += 1) {
        placeUnit(scenario, s, big, x, y);
        both = all.filter((b) => b.contests(s.units[big]!)).map((b) => b.id);
      }
    expect(both.length).toBeGreaterThanOrEqual(2);
    let state = s;
    for (let i = 0; i < 30; i++) {
      const d = engine.decision(state)!;
      if (d.kind === 'packChoice' && d.key === 'setAblaze') break;
      state = engine.apply(
        state,
        d.kind === 'main' ? { t: 'pass' } : engine.defaultAction(state)!,
      ).state;
    }
    const d = engine.decision(state)!;
    expect(d).toMatchObject({ kind: 'packChoice', key: 'setAblaze', max: 1 });
    const one = engine.apply(state, { t: 'choose', value: both[0]! }).state;
    expect(one.players[0].ablaze).toEqual([both[0]]);
    expect(engine.apply(state, { t: 'pass' }).state.players[0].ablaze).toBeUndefined();
  });

  it('Smoulder: 3 ablaze, at least 2 of them not within friendly territory', () => {
    const s = scene();
    const out = outside(s).map((b) => b.id);
    const home = burnables(scenario, s, 0)
      .filter((b) => !b.outside)
      .map((b) => b.id);
    expect(home.length).toBeGreaterThanOrEqual(2);
    s.players[0].ablaze = [home[0]!, home[1]!, out[0]!];
    expect(met(s, 'affray')).toBe(false);
    s.players[0].ablaze = [home[0]!, out[0]!, out[1]!];
    expect(met(s, 'affray')).toBe(true);
    expect(liveTacticCheck(scenario, s, 0, ID)).toEqual({ tier: 'affray', met: true });
    s.players[0].ablaze = out.slice(0, 2);
    expect(met(s, 'affray')).toBe(false);
  });

  it('Ignite: every Place of Power controlled, and one activated this turn', () => {
    const s = scene();
    const places = terrain.filter((t) => t.traits.includes('placeOfPower'));
    places.forEach((t, i) => beside(s, UNITS[i]!, t.id));
    expect(met(s, 'strike')).toBe(false);
    s.placeOfPowerUsedBy = [0];
    expect(met(s, 'strike')).toBe(true);
    placeUnit(scenario, s, UNITS[0], 2, 42);
    expect(met(s, 'strike')).toBe(false);
  });

  it('Incinerate: everything outside friendly territory', () => {
    const s = scene();
    const out = outside(s).map((b) => b.id);
    s.players[0].ablaze = out.slice(1);
    expect(met(s, 'domination')).toBe(false);
    s.players[0].ablaze = out;
    expect(met(s, 'domination')).toBe(true);
  });

  it('the computer sets things ablaze and scores with the card', () => {
    let scored = 0;
    for (const seed of [1, 2]) {
      let s = engine.newGame(seed);
      for (let i = 0; i < 5000; i++) {
        if (!engine.decision(s)) break;
        s = engine.apply(s, chooseAction(engine, s)).state;
      }
      expect(s.players[0].ablaze?.length ?? 0).toBeGreaterThan(0);
      if (s.players[0].tacticProgress![ID] !== 'affray') scored++;
    }
    expect(scored).toBeGreaterThan(0);
  }, 60_000);
});
