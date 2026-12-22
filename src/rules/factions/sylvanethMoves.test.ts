/**
 * SY3: the Sylvaneth abilities that move a unit, set it up again or bring one back, from
 * data/factions/sylvaneth.json; readings from I810.
 */
import { describe, expect, it } from 'vitest';
import { endOfPhaseAbilities, startOfCombatAbilities } from '../../engine/anyPhase.js';
import type { GameState } from '../../engine/index.js';
import { hasOvergrownToken } from '../../engine/overgrowth.js';
import { formPlacement, unitCentre } from '../../engine/query.js';
import { applyUntil } from '../../engine/test-helpers.js';
import type { Action, Placement, UnitId } from '../../engine/types.js';
import {
  AWAKEN_SPIRITS_ID,
  ELDRITCH_HUNTERS_ID,
  FIGHT_AND_FLY_ID,
  GOSSAMID_COMMANDER_ID,
  movesTurnEnd,
  STRIKE_AND_FADE_ID,
  VITAL_RANGERS_ID,
} from './sylvanethMoves.js';
import { sylvanethSetup, WYLDWOOD } from './sylvaneth.fixtures.js';

const x = sylvanethSetup();
const { scenario, engine, idOf } = x;
const KROAK = '1:0';
const GUARD = '1:1';
const KROXIGOR = '1:2';
const SKINKS = '1:7';
const ARCHERS = idOf('Gossamid Archers');
const ARCH = idOf('Arch-Revenant');
const GLADEWYRM = 'e02f-38d3-f495-6509';

const spot = (s: GameState, id: UnitId, cx: number, cy: number): Placement =>
  formPlacement(scenario, s.units[id]!, { x: cx, y: cy }, 0);
const codes = (s: GameState, id: UnitId, cx: number, cy: number): string[] =>
  engine.checkPlacement(s, spot(s, id, cx, cy)).map((v) => v.code);
const place = (s: GameState, id: UnitId, cx: number, cy: number): GameState =>
  engine.apply(s, { t: 'place', placement: spot(s, id, cx, cy) }).state;
/** Every weapon that has a target attacks its first one. */
const shootAll = (s: GameState, unit: UnitId): Action => ({
  t: 'shoot',
  unit,
  allocations: engine
    .targetOptions(s, unit, 'shoot')
    .map((w) => ({ weaponId: w.weaponId, target: w.targets[0]!.unit })),
});
const options = (s: GameState, unit: UnitId, id: string) =>
  engine.unitOptions(s, unit).filter((o) => o.t === 'ability' && o.abilityId === id);
/** Passes reactions (All-out Defence and the like) until another kind of decision is up. */
function passReactions(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 10 && engine.decision(s)?.kind === 'reaction'; i++) {
    s = engine.apply(s, { t: 'pass' }).state;
  }
  return s;
}

describe('Zephyrspites (Gossamid Archers, 6a6c-3a09-92e2-5df3; I810)', () => {
  const s = x.arena(
    [
      ['Gossamid Archers', 30, 20],
      [GUARD, 30, 30],
    ],
    'shooting',
  );
  it('a D6" move once its Shoot ability is resolved, not into combat, that is no Normal Move', () => {
    const r = applyUntil(engine, s, shootAll(s, ARCHERS), (t) =>
      t.events.some((e) => e.t === 'roll' && e.label.startsWith('Zephyrspites') && e.dice[0] === 5),
    ).state;
    const d = engine.decision(r);
    expect(d).toMatchObject({ kind: 'place', unit: ARCHERS, reason: 'normal', allowance: 5 });
    expect(codes(r, ARCHERS, 30, 16)).toEqual([]);
    expect(codes(r, ARCHERS, 30, 14)).toContain('TOO_FAR');
    const after = place(r, ARCHERS, 30, 16);
    expect(unitCentre(after.units[ARCHERS]!).y).toBeCloseTo(16, 0);
    expect(after.units[ARCHERS]!.moved).toBeNull();
    // Not a second time for the same Shoot ability.
    expect(engine.decision(after)?.kind).toBe('main');
  });
  it('it may stay where it is', () => {
    const r = passReactions(engine.apply(s, shootAll(s, ARCHERS)).state);
    expect(engine.decision(r)?.kind).toBe('place');
    const after = engine.apply(r, { t: 'pass' }).state;
    expect(engine.decision(after)?.kind).toBe('main');
    expect(unitCentre(after.units[ARCHERS]!)).toEqual(unitCentre(s.units[ARCHERS]!));
  });
});

describe('Fight And Fly (Arch-Revenant, 465e-7bf0-f33a-e29; I811)', () => {
  const start = (charged: boolean): GameState => {
    const s = x.arena(
      [
        ['Arch-Revenant', 30, 20],
        [GUARD, 30, 24],
      ],
      'combat',
    );
    s.units[ARCH]!.charged = charged;
    s.units[ARCH]!.fought = true;
    s.stack = [{ t: 'targets', unit: ARCH, mode: 'fight' }];
    return s;
  };
  const fight = (s: GameState): Action => ({
    t: 'targets',
    allocations: engine
      .targetOptions(s, ARCH, 'fight')
      .map((w) => ({ weaponId: w.weaponId, target: w.targets[0]!.unit })),
  });
  it('after its Fight ability, 2D6" that may leave combat but not end in it', () => {
    const s = start(true);
    expect(engine.targetOptions(s, ARCH, 'fight').length).toBeGreaterThan(0);
    const r = applyUntil(engine, s, fight(s), (t) =>
      t.events.some(
        (e) =>
          e.t === 'roll' && e.label.startsWith('Fight And Fly') && e.dice[0]! + e.dice[1]! === 8,
      ),
    ).state;
    expect(engine.decision(r)).toMatchObject({ kind: 'place', unit: ARCH, allowance: 8 });
    expect(codes(r, ARCH, 30, 13)).toEqual([]);
    expect(codes(r, ARCH, 30, 21)).not.toEqual([]);
    const after = place(r, ARCH, 30, 13);
    expect(after.units[ARCH]!.abilitiesUsed).toContain(FIGHT_AND_FLY_ID);
    expect(after.stack.some((f) => f.t === 'place')).toBe(false);
  });
  it('only if it charged this turn', () => {
    const s = start(false);
    const r = engine.apply(s, fight(s)).state;
    expect(r.stack.some((f) => f.t === 'place')).toBe(false);
  });
});

describe('Gossamid Commander (Arch-Revenant, 6dfc-e0b8-16a-f3bb; I812)', () => {
  const start = (enemies: [UnitId, number, number][]): GameState => {
    const s = x.arena(
      [['Arch-Revenant', 30, 20], ['Gossamid Archers', 30, 12], ...enemies],
      'combat',
    );
    s.units[ARCH]!.charged = true;
    // It shot in the shooting phase: this is "as if it were your shooting phase".
    s.units[ARCHERS]!.shot = true;
    s.stack = [{ t: 'reaction', player: 0, options: [], trigger: 'start:combat', window: true }];
    return s;
  };
  const offers = (s: GameState) =>
    startOfCombatAbilities(scenario, s, 0).filter((o) => o.abilityId === GOSSAMID_COMMANDER_ID);
  const use: Action = {
    t: 'ability',
    unit: ARCH,
    abilityId: GOSSAMID_COMMANDER_ID,
    target: ARCHERS,
  };
  it('the archers shoot at the enemy unit in combat with it, then may use Zephyrspites', () => {
    const s = start([
      [KROXIGOR, 30, 24],
      [SKINKS, 40, 14],
    ]);
    expect(offers(s)[0]?.targets).toEqual([ARCHERS]);
    const r = engine.apply(s, use).state;
    expect(engine.decision(r)).toMatchObject({ kind: 'targets', unit: ARCHERS, mode: 'shoot' });
    const picks = engine.targetOptions(r, ARCHERS, 'shoot');
    expect(picks.flatMap((w) => w.targets.map((t) => t.unit))).toEqual([KROXIGOR]);
    const shot = engine.apply(r, {
      t: 'targets',
      allocations: picks.map((w) => ({ weaponId: w.weaponId, target: KROXIGOR })),
    });
    expect(shot.events.some((e) => e.t === 'attacks' && e.target === KROXIGOR)).toBe(true);
    const next = passReactions(shot.state);
    expect(engine.decision(next)).toMatchObject({ kind: 'place', unit: ARCHERS });
    expect(offers(next)).toEqual([]);
  });
  it('asks which one when more than one is in combat with it; needs a charge', () => {
    const s = start([
      [KROXIGOR, 27, 24],
      [SKINKS, 34, 22],
    ]);
    const r = engine.apply(s, use).state;
    const d = engine.decision(r);
    expect(d?.kind).toBe('packChoice');
    const after = engine.apply(r, { t: 'choose', value: SKINKS }).state;
    const picks = engine.targetOptions(after, ARCHERS, 'shoot');
    expect(picks.flatMap((w) => w.targets.map((t) => t.unit))).toEqual([SKINKS]);
    s.units[ARCH]!.charged = false;
    expect(offers(s)).toEqual([]);
  });
});

describe('Strike And Fade (Spiterider Lancers, c97f-e7c2-ff91-af51; I813)', () => {
  const RIDERS = idOf('Spiterider Lancers');
  const start = (charged = true): GameState => {
    const s = x.arena(
      [
        ['Spiterider Lancers', 30, 22],
        [GUARD, 30, 27],
      ],
      'end',
      { active: 1 },
    );
    s.overgrown = [['ruin-nw'], []];
    s.units[RIDERS]!.charged = charged;
    movesTurnEnd(x.ctxOf(s), 0);
    return s;
  };
  it('set up again wholly within the creeping overgrowth, more than 9" from enemies', () => {
    const r = engine.apply(start(), { t: 'choose', value: RIDERS }).state;
    expect(engine.decision(r)).toMatchObject({ kind: 'place', reason: 'relocate', unit: RIDERS });
    expect(codes(r, RIDERS, 15, 9)).toEqual([]);
    expect(codes(r, RIDERS, 45, 10)).toEqual(['OUTSIDE_TERRITORY']);
    expect(codes(r, RIDERS, 30, 20)).toContain('ENEMY_COMBAT_RANGE');
    const undone = engine.apply(r, { t: 'pass' }).state;
    expect(undone.players[0].usedOncePerTurn).not.toContain(STRIKE_AND_FADE_ID);
  });
  it('only a unit that charged this turn', () => {
    expect(start(false).stack).toEqual([]);
  });
});

describe('Vital Rangers (Kurnoth Hunters, Scourge of Aqshy, 6d8e-c7a1-5544-d5f4; I814)', () => {
  const HUNTERS = idOf('Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy)');
  const start = (active: 0 | 1 = 0): GameState => {
    const s = x.arena(
      [
        ['Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy)', 25, 8],
        [GUARD, 45, 30],
      ],
      'end',
      { active },
    );
    s.overgrown = [['ruin-nw'], []];
    movesTurnEnd(x.ctxOf(s), 0);
    return s;
  };
  it('a move up to its Move that ends within the creeping overgrowth', () => {
    const r = engine.apply(start(), { t: 'choose', value: HUNTERS }).state;
    const move = engine.decision(r);
    expect(move).toMatchObject({ kind: 'place', reason: 'normal', unit: HUNTERS });
    expect(codes(r, HUNTERS, 22, 8)).toEqual([]);
    expect(codes(r, HUNTERS, 29, 8)).toEqual(['OUTSIDE_TERRITORY']);
    const after = place(r, HUNTERS, 22, 8);
    expect(after.players[0].usedOncePerTurn).toContain(VITAL_RANGERS_ID);
  });
  it('at the end of your turn only', () => {
    expect(start(1).stack).toEqual([]);
  });
});

describe('Awaken Slumbering Spirits (Treelord Ancient, 3cca-f963-57d-c0a8; I815)', () => {
  const TLA = idOf('Treelord Ancient');
  const TREELORD = idOf('Treelord');
  const SCYTHES = idOf('Kurnoth Hunters with Kurnoth Scythes');
  const start = (token: string): GameState => {
    const s = x.arena(
      [
        ['Treelord Ancient', 15, 12],
        [GUARD, 45, 30],
      ],
      'movement',
      { overgrown: token === WYLDWOOD },
    );
    s.overgrown = [token === WYLDWOOD ? [] : [token], []];
    if (token === WYLDWOOD) Object.assign(s.units[WYLDWOOD]!.models[0]!, { x: 15, y: 22 });
    return s;
  };
  const use: Action = { t: 'ability', unit: TLA, abilityId: AWAKEN_SPIRITS_ID };
  it('1 model of a destroyed Kurnothi unit comes back by the feature, which loses its token', () => {
    const s = start('ruin-nw');
    expect(options(s, TLA, AWAKEN_SPIRITS_ID)).toHaveLength(1);
    const feature = engine.apply(s, use).state;
    const which = engine.apply(feature, { t: 'choose', value: 'ruin-nw' }).state;
    const d = engine.decision(which);
    if (d?.kind !== 'packChoice') throw new Error('no question');
    const ids = d.options.map((o) => o.id);
    expect(ids).toContain(SCYTHES);
    expect(ids).toContain(TREELORD);
    // Unique units, and units that are neither, are not options.
    expect(ids).not.toContain(idOf("Skaeth's Wild Hunt"));
    expect(ids).not.toContain(idOf('Dryads'));
    const up = engine.apply(which, { t: 'choose', value: SCYTHES }).state;
    expect(up.units[SCYTHES]!.models.filter((m) => m.alive)).toHaveLength(1);
    expect(codes(up, SCYTHES, 23, 6)).toEqual([]);
    expect(codes(up, SCYTHES, 28, 6)).toEqual(['TOO_FAR']);
    const back = place(up, SCYTHES, 23, 6);
    expect(back.units[SCYTHES]!.status).toBe('battlefield');
    expect(hasOvergrownToken(scenario, back, 0, 'ruin-nw')).toBe(false);
    expect(options(back, TLA, AWAKEN_SPIRITS_ID)).toHaveLength(0);
    // Passing the set-up takes everything back.
    const undone = engine.apply(up, { t: 'pass' }).state;
    expect(undone.units[SCYTHES]!.status).toBe('destroyed');
    expect(hasOvergrownToken(scenario, undone, 0, 'ruin-nw')).toBe(true);
    expect(options(undone, TLA, AWAKEN_SPIRITS_ID)).toHaveLength(1);
  });
  it('a Treelord comes back with 10 damage points; a Wyldwood can lose its token', () => {
    let s = engine.apply(start(WYLDWOOD), use).state;
    s = engine.apply(s, { t: 'choose', value: WYLDWOOD }).state;
    s = engine.apply(s, { t: 'choose', value: TREELORD }).state;
    const p = [];
    for (let px = 6; px < 30; px += 1) {
      for (let py = 14; py < 32; py += 1)
        if (codes(s, TREELORD, px, py).length === 0) p.push([px, py]);
    }
    expect(p.length).toBeGreaterThan(0);
    const back = place(s, TREELORD, p[0]![0]!, p[0]![1]!);
    expect(back.units[TREELORD]!.damage).toBe(10);
    expect(hasOvergrownToken(scenario, back, 0, WYLDWOOD)).toBe(false);
  });
});

describe('Eldritch Hunters (Gladewyrm, c76b-8e54-c8b2-6081; I816)', () => {
  it('set up again more than 9" from enemies, but 3" from Wizards and Priests', () => {
    const s = x.arena(
      [
        ['Dryads', 10, 40],
        [KROAK, 45, 12],
        [GUARD, 45, 34],
      ],
      'movement',
    );
    const wyrm = x.summon(s, GLADEWYRM, 20, 40);
    const use: Action = { t: 'ability', unit: wyrm.id, abilityId: ELDRITCH_HUNTERS_ID };
    expect(options(s, wyrm.id, ELDRITCH_HUNTERS_ID)).toHaveLength(1);
    const r = engine.apply(s, use).state;
    expect(codes(r, wyrm.id, 45, 19)).toEqual([]);
    expect(codes(r, wyrm.id, 45, 14)).toContain('ENEMY_COMBAT_RANGE');
    expect(codes(r, wyrm.id, 45, 27)).toContain('ENEMY_COMBAT_RANGE');
    const after = place(r, wyrm.id, 45, 19);
    expect(options(after, wyrm.id, ELDRITCH_HUNTERS_ID)).toHaveLength(0);
    expect(engine.unitOptions(after, wyrm.id).some((o) => o.t === 'move')).toBe(false);
    // Passing leaves it where it was, free to move.
    const passed = engine.apply(r, { t: 'pass' }).state;
    expect(engine.unitOptions(passed, wyrm.id).some((o) => o.t === 'move')).toBe(true);
    expect(options(passed, wyrm.id, ELDRITCH_HUNTERS_ID)).toHaveLength(1);
    expect(endOfPhaseAbilities(scenario, s, 1)).toEqual([]);
  });

  it('works on the turn the Gladewyrm was summoned, once, and not after it moved', () => {
    const s = x.arena(
      [
        ['Dryads', 10, 40],
        [KROAK, 45, 12],
      ],
      'movement',
    );
    const wyrm = x.summon(s, GLADEWYRM, 20, 40);
    wyrm.setUpThisTurn = true;
    expect(options(s, wyrm.id, ELDRITCH_HUNTERS_ID)).toHaveLength(1);
    expect(engine.unitOptions(s, wyrm.id).some((o) => o.t === 'move')).toBe(false);
    const use: Action = { t: 'ability', unit: wyrm.id, abilityId: ELDRITCH_HUNTERS_ID };
    const after = place(engine.apply(s, use).state, wyrm.id, 45, 19);
    expect(options(after, wyrm.id, ELDRITCH_HUNTERS_ID)).toHaveLength(0);
    expect(engine.unitOptions(after, wyrm.id).some((o) => o.t === 'move')).toBe(false);
    // A move this turn still stops it.
    wyrm.setUpThisTurn = false;
    wyrm.moved = 'normal';
    expect(options(s, wyrm.id, ELDRITCH_HUNTERS_ID)).toHaveLength(0);
  });
});
