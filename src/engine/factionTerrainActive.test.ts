/**
 * M4m (owner ruling I74): faction terrain acts through its abilities only: Vengeful Forest
 * Spirits (Awakened Wyldwood). The old Realmshaper Engine's Fierce Guardians and Power Unleashed
 * went with the old Seraphon battletome (D1a). The terrain still never moves or fights
 * (`factionTerrain.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../ai/baseline.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, unitDistance, type GameState } from './index.js';
import { VENGEFUL_FOREST_SPIRITS_ID } from './factionTerrainActive.js';
import type { Action, GameEvent, UnitId } from './types.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  startGame,
} from './test-helpers.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const WYLDWOOD = '1:terrain';
const STARSEER = '0:6';
const BASTILADON = '0:7';
const BELTHANOS = '1:1';
const DRYADS = '1:6';

function arena(
  at: Record<string, [number, number, number?]>,
  phase: GameState['phase'],
  active: 0 | 1 = 0,
): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y, facing]] of Object.entries(at)) placeUnit(scenario, s, id, x, y, facing);
  s.active = active;
  s.phase = phase;
  s.stack = [];
  s.players[0].cp = 0;
  s.players[1].cp = 0;
  s.players[0].rageDice = 0;
  s.players[1].rageDice = 0;
  return s;
}

/** Slides `mover` along x so that its edge-to-edge gap to `fixed` is `gap` (it stands to its right). */
function gapTo(s: GameState, mover: UnitId, fixed: UnitId, gap: number): void {
  const now = unitDistance(scenario, s.units[mover]!, s.units[fixed]!);
  for (const m of s.units[mover]!.models) m.x -= now - gap;
  expect(Math.abs(unitDistance(scenario, s.units[mover]!, s.units[fixed]!) - gap)).toBeLessThan(
    0.2,
  );
}

const rolls = (events: GameEvent[], label: string): number[] =>
  events.flatMap((e) => (e.t === 'roll' && e.label === label ? e.dice : []));
const use = (unit: UnitId, abilityId: string, extra: Partial<Action> = {}): Action =>
  ({ t: 'ability', unit, abilityId, ...extra }) as Action;

describe('Vengeful Forest Spirits (5dd6-a023-8cdb-5cb1), the Awakened Wyldwood', () => {
  /** The Wyldwood at (10,10); Seraphon units 2" and 8" from it, and a Sylvaneth unit 2" away. */
  function field(active: 0 | 1 = 0): GameState {
    const s = arena(
      {
        [WYLDWOOD]: [10, 10],
        [STARSEER]: [30, 10],
        [BASTILADON]: [50, 10],
        [DRYADS]: [30, 30],
        [BELTHANOS]: [60, 50],
      },
      'combat',
      active,
    );
    gapTo(s, STARSEER, WYLDWOOD, 2);
    gapTo(s, BASTILADON, WYLDWOOD, 8);
    placeUnit(scenario, s, DRYADS, 10, 30);
    return s;
  }
  const window = (s: GameState) => {
    const d = engine.decision(enterCombat(engine, s));
    if (d?.kind !== 'reaction') throw new Error('no window');
    return d;
  };

  it('is offered in the start-of-combat window, to the owner whichever turn it is, against the enemies within 3"', () => {
    for (const active of [0, 1] as const) {
      const d = window(field(active));
      expect(d).toMatchObject({ trigger: 'start:combat', player: 1 });
      const opt = d.options.find((o) => o.ability === 'vengefulForestSpirits');
      expect(opt).toMatchObject({ unit: WYLDWOOD, targets: [STARSEER] });
    }
  });

  it('is not offered with no enemy within 3", or outside the combat phase', () => {
    const s = field();
    gapTo(s, STARSEER, WYLDWOOD, 4);
    expect(engine.decision(enterCombat(engine, s))?.kind).not.toBe('reaction');
    const hero = field();
    hero.phase = 'hero';
    expect(engine.decision(hero)).not.toMatchObject({ kind: 'reaction' });
  });

  it('rolls a D3 for each target and inflicts that much mortal damage on a 2+', () => {
    const s = field();
    gapTo(s, BASTILADON, WYLDWOOD, 2.5);
    // The Bastiladon could crunch the Wyldwood (I833), so its player is asked first, and passes.
    const first = window(s);
    expect(first).toMatchObject({ player: 0, options: [{ targets: [WYLDWOOD] }] });
    const start = engine.apply(enterCombat(engine, s), { t: 'pass' }).state;
    const w = engine.decision(start);
    if (w?.kind !== 'reaction') throw new Error('no window');
    expect(
      [...w.options.find((o) => o.ability === 'vengefulForestSpirits')!.targets!].sort(),
    ).toEqual([BASTILADON, STARSEER].sort());
    const r = applyUntil(engine, start, use(WYLDWOOD, VENGEFUL_FOREST_SPIRITS_ID), (x) => {
      const d = rolls(x.events, 'Vengeful Forest Spirits');
      return d.length === 2 && d[0]! >= 2 && d[1] === 1;
    });
    const dice = rolls(r.events, 'Vengeful Forest Spirits');
    const ids = [BASTILADON, STARSEER].sort();
    expect(r.state.units[ids[0]!]!.damage).toBe(dice[0]);
    expect(r.state.units[ids[1]!]!.damage).toBe(0);
    expect(r.state.units[DRYADS]!.damage).toBe(0);
  });

  it('once a turn for the army: not offered again, not even by a second piece', () => {
    const s = field();
    const r = engine.apply(enterCombat(engine, s), use(WYLDWOOD, VENGEFUL_FOREST_SPIRITS_ID));
    expect(r.state.players[1].usedOncePerTurn).toContain(VENGEFUL_FOREST_SPIRITS_ID);
    expect(() => engine.apply(r.state, use(WYLDWOOD, VENGEFUL_FOREST_SPIRITS_ID))).toThrow();
    expect(
      (engine.decision(r.state) as { options?: { ability?: string }[] }).options?.some(
        (o) => o.ability === 'vengefulForestSpirits',
      ),
    ).toBeFalsy();
  });

  it('is used by the NPC when it has a target', () => {
    const s = window(field()) && enterCombat(engine, field());
    expect(chooseAction(engine, s)).toMatchObject({
      t: 'ability',
      unit: WYLDWOOD,
      abilityId: VENGEFUL_FOREST_SPIRITS_ID,
    });
  });

  it('the terrain still never fights or moves (I74)', () => {
    const s = field();
    s.phase = 'movement';
    expect(engine.unitOptions(s, WYLDWOOD).filter((o) => o.t === 'move')).toEqual([]);
  });
});
