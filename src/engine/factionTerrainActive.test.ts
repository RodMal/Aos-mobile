/**
 * M4m (owner ruling I74): faction terrain acts through its abilities only. One block per ability:
 * Vengeful Forest Spirits (Awakened Wyldwood) and Sacred Edifice (Realmshaper Engine; Fierce
 * Guardians and Power Unleashed until D1). The terrain still never moves or fights (`factionTerrain.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../ai/baseline.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { attackModifiers } from '../rules/core/modifiers.js';
import { createEngine, createScenario, unitDistance, type GameState } from './index.js';
import {
  FIERCE_GUARDIANS_ID,
  POWER_UNLEASHED_ID,
  SACRED_EDIFICE_ID,
  VENGEFUL_FOREST_SPIRITS_ID,
} from './factionTerrainActive.js';
import { profileOf } from './query.js';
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

const ENGINE_T = '0:terrain';
const WYLDWOOD = '1:terrain';
const STARSEER = '0:6';
const WARRIORS = '0:5';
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
const option = (s: GameState, id: UnitId, abilityId: string) =>
  engine.unitOptions(s, id).find((o) => o.t === 'ability' && o.abilityId === abilityId);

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
    const w = window(s);
    expect(
      [...w.options.find((o) => o.ability === 'vengefulForestSpirits')!.targets!].sort(),
    ).toEqual([BASTILADON, STARSEER].sort());
    const start = enterCombat(engine, s);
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

describe('Sacred Edifice (a2c5-1d2c-f359-001d), the Realmshaper Engine (D1)', () => {
  const hit = (s: GameState, attacker: UnitId, target: UnitId) => {
    const weapon = profileOf(scenario, s.units[attacker]!).weapons.find((w) => w.kind === 'melee')!;
    return attackModifiers(scenario, s, {
      attacker: s.units[attacker]!,
      target: s.units[target]!,
      weapon,
      mode: 'fight',
    }).filter((m) => m.source === 'Sacred Edifice');
  };
  function field(gap: number): GameState {
    const s = arena(
      { [ENGINE_T]: [10, 30], [WARRIORS]: [40, 50], [BASTILADON]: [40, 60], [DRYADS]: [40, 30] },
      'combat',
    );
    gapTo(s, DRYADS, ENGINE_T, gap);
    return s;
  }

  it('adds 1 to hit for any friendly Seraphon unit attacking an enemy within 9" of the terrain', () => {
    expect(hit(field(8), WARRIORS, DRYADS)).toEqual([
      { stat: 'hit', value: 1, source: 'Sacred Edifice' },
    ]);
    // Not only Saurus or Kroxigor now: the Bastiladon too.
    expect(hit(field(8), BASTILADON, DRYADS)).toEqual([
      { stat: 'hit', value: 1, source: 'Sacred Edifice' },
    ]);
  });

  it('not when the enemy is further than 9", for the enemy, or outside the combat phase', () => {
    expect(hit(field(10), WARRIORS, DRYADS)).toEqual([]);
    expect(hit(field(8), DRYADS, WARRIORS)).toEqual([]);
    const s = field(8);
    s.phase = 'shooting';
    expect(hit(s, WARRIORS, DRYADS)).toEqual([]);
  });

  it('is lost with the terrain', () => {
    const s = field(8);
    s.units[ENGINE_T]!.status = 'destroyed';
    expect(hit(s, WARRIORS, DRYADS)).toEqual([]);
  });

  it('is on the terrain warscroll; Fierce Guardians and Power Unleashed are gone', () => {
    const ids = profileOf(scenario, startGame(engine, 1).units[ENGINE_T]!).abilities.map(
      (a) => a.id,
    );
    expect(ids).toContain(SACRED_EDIFICE_ID);
    expect(ids).not.toContain(FIERCE_GUARDIANS_ID);
    expect(ids).not.toContain(POWER_UNLEASHED_ID);
  });

  it('Power Unleashed (aa75-204a-4256-8c68) is not offered any more', () => {
    const s = arena({ [ENGINE_T]: [10, 30], [WARRIORS]: [12, 36], [DRYADS]: [40, 30] }, 'hero');
    expect(option(s, ENGINE_T, POWER_UNLEASHED_ID)).toBeUndefined();
  });
});
