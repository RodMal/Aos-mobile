/**
 * D1d: the 2026 Seraphon battle formations other than the Thunderquake Warhost (its Living
 * Bastions is in `seraphonD1c.test.ts`): Expert Beasthandlers (Brightfang), Stealthy Stalkers
 * (Shadowstrike) and Agile Skirmishers (Swiftfeather), from data/factions/seraphon.json;
 * readings I285 to I287.
 */
import { describe, expect, it } from 'vitest';
import type { TerrainFeature } from '../../data/battlefield.js';
import { SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { abilityWeapon, getAbility } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type Engine, type GameState } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { editable, keepOnly, placeUnit, startGame, weapon } from '../../engine/test-helpers.js';
import type { GameEvent, PackChoiceFrame, PlayerId } from '../../engine/types.js';
import { attackModifiers, sumModifiers } from '../core/modifiers.js';
import { ASTRAL_REVELATION_ID } from './seraphonExtension.js';
import {
  SKIRMISHERS_KEY,
  STALKERS_KEY,
  askAgileSkirmishers,
  askStealthyStalkers,
  stalkerHides,
  stalkerTerrain,
} from './seraphonFormations.js';

const TETAXI = '0:0';
const STEG_A = '0:2';
const STEG_B = '0:3';
const STARSEER = '0:5';
const DRYADS = '1:6';
const BELTHANOS = '1:1';
const HORNS = "Stegadon's Horns and Feet";

/** Two ruins of the same name (so the question numbers them), away from the units' spots. */
const square = (x: number, y: number): TerrainFeature['polygon'] => [
  [x, y],
  [x + 4, y],
  [x + 4, y + 4],
  [x, y + 4],
];
const RUINS: TerrainFeature[] = [
  {
    id: 'ruinA',
    name: 'Ruin',
    kind: 'ruin',
    polygon: square(26, 16),
    centre: [28, 18],
    traits: [],
  },
  {
    id: 'ruinB',
    name: 'Ruin',
    kind: 'ruin',
    polygon: square(46, 30),
    centre: [48, 32],
    traits: [],
  },
];

function engineFor(formation: string): Engine {
  const scenario = createScenario([
    { ...SERAPHON_RAPTADON_HUNTERS, formation },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  return createEngine({ ...scenario, battlefield: { ...scenario.battlefield, terrain: RUINS } });
}
const brightfang = engineFor('Brightfang Warhost');
const shadowstrike = engineFor('Shadowstrike Warhost');
const swiftfeather = engineFor('Swiftfeather Warhost');
const thunderquake = engineFor('Thunderquake Warhost');

/** The listed units only, at (x, y), in `phase` of `active`'s turn, with nothing stacked. */
function arena(
  eng: Engine,
  at: Record<string, [number, number, number?]>,
  phase: GameState['phase'],
  active: PlayerId = 0,
): GameState {
  const s = editable(startGame(eng, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y, facing]] of Object.entries(at)) {
    placeUnit(eng.scenario, s, id, x, y, facing);
  }
  s.active = active;
  s.phase = phase;
  s.stack = [];
  s.round = 2;
  for (const p of [0, 1] as const) s.players[p].usedOncePerTurn = [];
  return s;
}
const ctxOf = (eng: Engine, s: GameState, seed = 1): Ctx => ({
  scenario: eng.scenario,
  s,
  events: [],
  rng: new RngCursor(seed),
});
const topChoice = (s: GameState): PackChoiceFrame | undefined => {
  const top = s.stack[s.stack.length - 1];
  return top?.t === 'packChoice' ? top : undefined;
};
const notes = (events: GameEvent[]) => events.flatMap((e) => (e.t === 'note' ? [e.text] : []));

/** Plays the engine's default answers from `s` until `stop` holds (or fails after 400 steps). */
function playUntil(eng: Engine, s: GameState, stop: (s: GameState) => boolean): GameState {
  let cur = s;
  for (let i = 0; i < 400; i++) {
    if (stop(cur)) return cur;
    cur = eng.apply(cur, eng.defaultAction(cur)).state;
  }
  throw new Error('the wanted state never came');
}

// ─── Expert Beasthandlers ─────────────────────────────────────────────────────

describe('Expert Beasthandlers (Brightfang Warhost, cff3-3702-ebb0-2096; I285)', () => {
  /** The Starseer's Astral Revelation on the Dryads, and the Stegadon's Horns against them. */
  function hornsWound(eng: Engine): { horns: number; plain: number } {
    const s = arena(
      eng,
      { [STARSEER]: [30, 30], [DRYADS]: [30, 38], [STEG_A]: [20, 45, 0] },
      'hero',
    );
    getAbility(ASTRAL_REVELATION_ID)!.resolve!({
      ctx: ctxOf(eng, s),
      unit: s.units[STARSEER]!,
      target: s.units[DRYADS]!,
      roll: 3,
    });
    const steg = s.units[STEG_A]!;
    const horns = abilityWeapon(
      eng.scenario,
      s,
      steg,
      profileOf(eng.scenario, steg).weapons.find((w) => w.name === HORNS)!,
    );
    const mods = (w: typeof horns) =>
      attackModifiers(eng.scenario, s, {
        attacker: steg,
        target: s.units[DRYADS]!,
        weapon: w,
        mode: 'fight',
      });
    return {
      horns: sumModifiers(mods(horns), horns).wound,
      plain: sumModifiers(mods(weapon()), weapon()).wound,
    };
  }

  it('lets a friendly Seraphon prayer reach the Companion weapons of friendly Seraphon units', () => {
    expect(hornsWound(brightfang)).toEqual({ horns: 1, plain: 1 });
  });

  it('is the Brightfang Warhost’s only: elsewhere Companion weapons ignore it (I272)', () => {
    expect(hornsWound(thunderquake)).toEqual({ horns: 0, plain: 1 });
  });
});

// ─── Stealthy Stalkers ────────────────────────────────────────────────────────

describe('Stealthy Stalkers (Shadowstrike Warhost, ad6-40ed-51a7-3d20; I286)', () => {
  // The Starseer just below Ruin 1; the Dryads 12" or more away.
  const near = { [STARSEER]: [28, 21.2] as [number, number] };

  function picked(eng: Engine, at: Record<string, [number, number, number?]>, terrain?: string) {
    const s = arena(eng, at, 'hero');
    const ctx = ctxOf(eng, s);
    askStealthyStalkers(ctx, 0);
    if (terrain && topChoice(s)) return eng.apply(s, { t: 'choose', value: terrain });
    return { state: s, events: ctx.events };
  }

  it('asks for a terrain feature at the start of your hero phase; the default has your units', () => {
    const s = arena(shadowstrike, { ...near, [DRYADS]: [30, 34] }, 'hero');
    askStealthyStalkers(ctxOf(shadowstrike, s), 0);
    const q = topChoice(s);
    expect(q).toMatchObject({ key: STALKERS_KEY, min: 0, max: 1, defaults: ['ruinA'] });
    expect(q!.options.map((o) => [o.id, o.label, o.detail])).toEqual([
      ['ruinA', 'Ruin 1', '1 unit within 1" now.'],
      ['ruinB', 'Ruin 2', '0 units within 1" now.'],
    ]);
    // No question in the enemy's turn, or for another formation.
    const theirs = arena(shadowstrike, { ...near, [DRYADS]: [30, 34] }, 'hero', 1);
    askStealthyStalkers(ctxOf(shadowstrike, theirs), 0);
    expect(topChoice(theirs)).toBeUndefined();
    const other = arena(thunderquake, { ...near, [DRYADS]: [30, 34] }, 'hero');
    askStealthyStalkers(ctxOf(thunderquake, other), 0);
    expect(topChoice(other)).toBeUndefined();
  });

  it('passes by default when no unit is near any terrain feature', () => {
    const s = arena(shadowstrike, { [STARSEER]: [10, 40], [DRYADS]: [30, 34] }, 'hero');
    askStealthyStalkers(ctxOf(shadowstrike, s), 0);
    expect(topChoice(s)?.defaults).toEqual([]);
    expect(shadowstrike.defaultAction(s)).toEqual({ t: 'pass' });
  });

  it('hides a non-Monster unit with every model within 1" from enemies outside its combat range, Fly or not', () => {
    const r = picked(
      shadowstrike,
      { ...near, [STEG_A]: [24, 22.5, 0], [DRYADS]: [28, 34], [BELTHANOS]: [50, 20] },
      'ruinA',
    );
    const s = r.state;
    const sc = shadowstrike.scenario;
    // Before the pick the Dryads see it.
    const before = arena(shadowstrike, { ...near, [DRYADS]: [28, 34] }, 'hero');
    expect(isUnitVisible(sc, before, before.units[DRYADS]!, before.units[STARSEER]!)).toBe(true);
    expect(stalkerTerrain(sc, s, 0)?.id).toBe('ruinA');
    expect(notes(r.events).join(' ')).toContain('Stealthy Stalkers: Ruin 1');
    // The Starseer flies, but the formation's rule hides it all the same (I286).
    expect(isUnitVisible(sc, s, s.units[DRYADS]!, s.units[STARSEER]!)).toBe(false);
    expect(isUnitVisible(sc, s, s.units[BELTHANOS]!, s.units[STARSEER]!)).toBe(false);
    // A Monster is never a stalker.
    expect(stalkerHides(sc, s, s.units[DRYADS]!, s.units[STEG_A]!)).toBe(false);
    // An enemy within its combat range (3") sees it.
    const close = editable(s);
    placeUnit(sc, close, DRYADS, 28, 25);
    expect(isUnitVisible(sc, close, close.units[DRYADS]!, close.units[STARSEER]!)).toBe(true);
    // Away from the ruin it is seen.
    const away = editable(s);
    placeUnit(sc, away, STARSEER, 28, 27);
    expect(isUnitVisible(sc, away, away.units[DRYADS]!, away.units[STARSEER]!)).toBe(true);
  });

  it('lasts until the start of your next turn', () => {
    const s = picked(shadowstrike, { ...near, [DRYADS]: [28, 34] }, 'ruinA').state;
    const sc = shadowstrike.scenario;
    // Through the enemy's turn.
    const theirs = editable(s);
    theirs.active = 1;
    theirs.stack = [];
    expect(stalkerHides(sc, theirs, theirs.units[DRYADS]!, theirs.units[STARSEER]!)).toBe(true);
    // The start of the next hero phase ends it (and asks again).
    const next = editable(s);
    next.stack = [];
    askStealthyStalkers(ctxOf(shadowstrike, next), 0);
    expect(stalkerTerrain(sc, next, 0)).toBeUndefined();
    expect(topChoice(next)?.key).toBe(STALKERS_KEY);
  });

  it('is asked by the engine at the start of the Shadowstrike player’s hero phase', () => {
    const s = playUntil(shadowstrike, shadowstrike.newGame(3), (st) => {
      const q = topChoice(st);
      return q?.key === STALKERS_KEY;
    });
    const q = topChoice(s)!;
    expect(s.phase).toBe('hero');
    expect(s.active).toBe(q.player);
    expect(shadowstrike.scenario.armies[q.player].faction).toBe(SERAPHON_RAPTADON_HUNTERS.faction);
  });
});

// ─── Agile Skirmishers ────────────────────────────────────────────────────────

describe('Agile Skirmishers (Swiftfeather Warhost, 7c7e-3757-9881-5bd7; I287)', () => {
  const field = (active: PlayerId = 0) =>
    arena(
      swiftfeather,
      {
        [STARSEER]: [30, 30],
        [STEG_A]: [10, 20, 0],
        [STEG_B]: [45, 10, 0],
        [TETAXI]: [20, 40],
        [DRYADS]: [30, 32.5],
      },
      'end',
      active,
    );

  it('asks at the end of your turn for up to 3 Seraphon units not in combat; passing is the default', () => {
    const s = field();
    askAgileSkirmishers(ctxOf(swiftfeather, s), 0);
    const q = topChoice(s)!;
    expect(q).toMatchObject({ key: SKIRMISHERS_KEY, min: 0, max: 3, defaults: [], units: true });
    // The Starseer is in combat with the Dryads.
    expect(q.options.map((o) => o.id).sort()).toEqual([STEG_A, STEG_B, TETAXI].sort());
    expect(swiftfeather.defaultAction(s)).toEqual({ t: 'pass' });
    // Not at the end of the enemy's turn, nor for another formation.
    const theirs = field(1);
    askAgileSkirmishers(ctxOf(swiftfeather, theirs), 0);
    expect(topChoice(theirs)).toBeUndefined();
    const other = arena(thunderquake, { [STEG_A]: [10, 20, 0], [DRYADS]: [40, 40] }, 'end');
    askAgileSkirmishers(ctxOf(thunderquake, other), 0);
    expect(topChoice(other)).toBeUndefined();
  });

  it('rolls a D6 for each target, which then moves that far, never into combat, in the order picked', () => {
    const s = field();
    askAgileSkirmishers(ctxOf(swiftfeather, s), 0);
    const r = swiftfeather.apply(s, { t: 'choose', value: `${STEG_B},${STEG_A}` });
    const rolls = r.events.flatMap((e) =>
      e.t === 'roll' && e.label.startsWith('Agile Skirmishers') ? [[e.label, e.dice]] : [],
    );
    expect(rolls.map(([l]) => l)).toEqual([
      'Agile Skirmishers (Stegadon)',
      'Agile Skirmishers (Stegadon)',
    ]);
    const places = r.state.stack.filter((f) => f.t === 'place');
    // The first picked is on top of the stack, so it moves first.
    expect(places.map((f) => (f.t === 'place' ? f.unit : ''))).toEqual([STEG_A, STEG_B]);
    places.forEach((f, i) => {
      expect(f).toMatchObject({
        reason: 'normal',
        neverInCombat: true,
        extraMove: true,
        allowance: (rolls[places.length - 1 - i]![1] as number[])[0],
      });
    });
    expect(swiftfeather.decision(r.state)).toMatchObject({ kind: 'place', unit: STEG_B });
  });

  it('cannot pick a unit in combat, or more than 3', () => {
    const s = field();
    askAgileSkirmishers(ctxOf(swiftfeather, s), 0);
    expect(() => swiftfeather.apply(s, { t: 'choose', value: STARSEER })).toThrow();
    const many = field();
    many.units[STARSEER]!.status = 'battlefield';
    placeUnit(swiftfeather.scenario, many, STARSEER, 50, 40);
    placeUnit(swiftfeather.scenario, many, DRYADS, 5, 5);
    askAgileSkirmishers(ctxOf(swiftfeather, many), 0);
    expect(topChoice(many)?.max).toBe(3);
    expect(() =>
      swiftfeather.apply(many, {
        t: 'choose',
        value: [STARSEER, STEG_A, STEG_B, TETAXI].join(','),
      }),
    ).toThrow();
  });

  it('is asked by the engine at the end of the Swiftfeather player’s turn', () => {
    const s = playUntil(swiftfeather, swiftfeather.newGame(3), (st) => {
      const q = topChoice(st);
      return q?.key === SKIRMISHERS_KEY;
    });
    expect(s.active).toBe(topChoice(s)!.player);
  });
});
