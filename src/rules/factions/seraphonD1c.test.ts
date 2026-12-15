/**
 * D1c and D1d (Thunderquake only): the 2026 Seraphon battle traits (Interpret the Great Plan,
 * Will of the Old Ones, Heed the Stars, the four asterisms) and Living Bastions, from
 * data/factions/seraphon.json; readings I274 to I281.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { npcAsterismScores, seraphonAsterismBefore } from '../../ai/seraphonTraits.js';
import {
  SERAPHON_RAPTADON_HUNTERS,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from '../../data/lists.js';
import {
  abilityWeapon,
  effectiveWard,
  extraRollDieEffect,
  unitGrants,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import {
  editable,
  enterCombat,
  keepOnly,
  passTo,
  placeUnit,
  startGame,
} from '../../engine/test-helpers.js';
import type { Action, GameEvent, PlayerId, UnitId, UnitState } from '../../engine/types.js';
import { STONE_OF_TEHEMUNDI_ID } from './seraphonExtension.js';
import { asterismCount, witnessedAsterisms } from './seraphon.js';
import {
  COILS_OF_SOTEK_ID,
  EYE_OF_TEPOK_ID,
  GREAT_PLAN_KEY,
  HEED_KEY,
  JAWS_OF_ITZL_ID,
  RAYS_OF_CHOTEC_ID,
  SECOND_TARGET_KEY,
  WILL_KEY,
  completedStages,
  greatPlanStages,
  leyLinesCount,
  stageMet,
  traitsAfterAction,
  traitsStartOfTurn,
  type StageId,
} from './seraphonTraits.js';

type Phase = GameState['phase'];

// The Raptadon Hunters list (no Lord Kroak, so the asterisms counted are the ones witnessed).
const scenario = createScenario([SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);
const TETAXI = '0:0';
const STEG_A = '0:2';
const STEG_B = '0:3';
const STEG_C = '0:4';
const STEG_D = '0:6';
const STARSEER = '0:5';
const BELTHANOS = '1:1';
const DRYADS = '1:6';
const HORNS = "Stegadon's Horns and Feet";

/** The listed units only, at (x, y), with the Seraphon army's trait state given. */
function arena(
  at: Record<string, [number, number, number?]>,
  phase: Phase,
  ext: { asterisms?: string[]; stages?: StageId[]; completed?: StageId[]; spells?: number } = {},
  active: PlayerId = 0,
): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y, facing]] of Object.entries(at)) placeUnit(scenario, s, id, x, y, facing);
  s.active = active;
  s.phase = phase;
  s.stack = [];
  s.round = 2;
  for (const p of [0, 1] as const) {
    s.players[p].cp = 0;
    s.players[p].usedOncePerTurn = [];
    s.players[p].usedOncePerBattle = [];
  }
  s.players[0].ext = {
    seraphon: {
      asterisms: ext.asterisms ?? [],
      stages: ext.stages ?? ['astromatrix', 'leyLines', 'realmshaper'],
      completed: ext.completed ?? [],
      spells: ext.spells ?? 0,
      roundUsed: [],
    },
  };
  return s;
}

const use = (unit: UnitId, abilityId: string, extra: Partial<Action> = {}): Action =>
  ({ t: 'ability', unit, abilityId, ...extra }) as Action;
const abilityOption = (s: GameState, id: UnitId, abilityId: string) => {
  const o = engine.unitOptions(s, id).find((x) => x.t === 'ability' && x.abilityId === abilityId);
  return o?.t === 'ability' ? o : undefined;
};
const effectsOf = (s: GameState, id: string) => (s.effects ?? []).filter((e) => e.id === id);
const ctxOf = (s: GameState): Ctx => ({ scenario, s, events: [], rng: new RngCursor(1) });
const meleeOf = (s: GameState, unit: UnitState, name: string) =>
  abilityWeapon(
    scenario,
    s,
    unit,
    profileOf(scenario, unit).weapons.find((w) => w.name === name)!,
  );
/** The pack reaction options open for `player`, by ability id. */
function packOptions(s: GameState, player: PlayerId): string[] {
  const d = engine.decision(s);
  if (d?.kind !== 'reaction' || d.player !== player) return [];
  return d.options.flatMap((o) => (o.ability === 'pack' && o.abilityId ? [o.abilityId] : []));
}
const notes = (events: GameEvent[]) => events.flatMap((e) => (e.t === 'note' ? [e.text] : []));

// ─── The pre-battle questions ─────────────────────────────────────────────────

describe('Interpret the Great Plan and Will of the Old Ones (I274, I275)', () => {
  // The app's own game: Sylvaneth (player 0) against the Sunclaw list (player 1).
  const app = createEngine(
    createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
  );
  /** Answers every other decision with its default until a Seraphon question is asked. */
  function toQuestion(s0: GameState, key: string): GameState {
    let s = s0;
    for (let i = 0; i < 20; i++) {
      const d = app.decision(s)!;
      if (d.kind === 'packChoice' && d.key === key) return s;
      s = app.apply(s, app.defaultAction(s)).state;
    }
    throw new Error(`${key} was not asked`);
  }

  it('asks for 3 of the 5 stages before the first turn, then an asterism to witness', () => {
    const s = toQuestion(app.newGame(1), GREAT_PLAN_KEY);
    expect(s.round).toBe(1);
    const d = app.decision(s)!;
    expect(d).toMatchObject({ kind: 'packChoice', player: 1, min: 3, max: 3 });
    expect(d.kind === 'packChoice' ? d.options.map((o) => o.id) : []).toEqual([
      'malefactor',
      'astromatrix',
      'leyLines',
      'corruption',
      'realmshaper',
    ]);
    expect(() => app.apply(s, { t: 'choose', value: 'malefactor,leyLines' })).toThrow();
    const r = app.apply(s, { t: 'choose', value: 'malefactor,leyLines,realmshaper' });
    expect(greatPlanStages(r.state, 1)).toEqual(['malefactor', 'leyLines', 'realmshaper']);
    // Will of the Old Ones next: any of the 4 asterisms, or none.
    const will = app.decision(r.state)!;
    expect(will).toMatchObject({ kind: 'packChoice', player: 1, key: WILL_KEY, min: 0, max: 1 });
    expect(will.kind === 'packChoice' ? will.options.map((o) => o.id) : []).toEqual([
      'Coils of Sotek',
      'Rays of Chotec',
      'Jaws of Itzl',
      'Eye of Tepok',
    ]);
    const w = app.apply(r.state, { t: 'choose', value: 'Eye of Tepok' });
    expect(witnessedAsterisms(w.state, 1)).toEqual(['Eye of Tepok']);
    expect(notes(w.events)).toContain('Will of the Old Ones: the Seraphon witness Eye of Tepok.');
    // Passing Will of the Old Ones witnesses nothing.
    const passed = app.apply(r.state, { t: 'pass' }).state;
    expect(witnessedAsterisms(passed, 1)).toEqual([]);
  });

  it('is asked once the armies are deployed, in a game with deployment', () => {
    let t = app.newGame(1, { deploy: true });
    expect(app.decision(t)).toMatchObject({ kind: 'place', reason: 'deploy' });
    for (let i = 0; i < 200 && app.decision(t)?.kind === 'place'; i++) {
      t = app.apply(t, app.defaultAction(t)).state;
    }
    expect(Object.values(t.units).filter((u) => u.status === 'battlefield').length).toBeGreaterThan(
      10,
    );
    const asked = toQuestion(t, GREAT_PLAN_KEY);
    expect(asked.round).toBe(1);
  });

  it('the NPC picks the stages its army can meet, and witnesses an asterism', () => {
    const s = toQuestion(app.newGame(1), GREAT_PLAN_KEY);
    const a = chooseAction(app, s);
    expect(a.t).toBe('choose');
    // Enemy Heroes, Lord Kroak and the Starseer, a Realmshaper Engine.
    expect(a.t === 'choose' ? a.value.split(',').sort() : []).toEqual(
      ['leyLines', 'malefactor', 'realmshaper'].sort(),
    );
    const will = app.apply(s, a).state;
    const b = chooseAction(app, will);
    expect(b.t).toBe('choose');
    expect(witnessedAsterisms(app.apply(will, b).state, 1)).toHaveLength(1);
  });

  it('the NPC witnesses the asterism its army gets the most from (Jaws of Itzl for Stegadons)', () => {
    const scores = npcAsterismScores(scenario, startGame(engine, 1), 0);
    const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0]![0];
    expect(best).toBe('Jaws of Itzl');
  });
});

// ─── The stages and Heed the Stars ────────────────────────────────────────────

describe('The stages of the Great Plan (I276)', () => {
  it('Destroy the Malefactor: an enemy Hero has been destroyed this battle', () => {
    const s = editable(startGame(engine, 1));
    expect(stageMet(scenario, s, 0, 'malefactor')).toBe(false);
    // A destroyed non-Hero does not count.
    s.units[DRYADS]!.status = 'destroyed';
    expect(stageMet(scenario, s, 0, 'malefactor')).toBe(false);
    s.units[BELTHANOS]!.status = 'destroyed';
    expect(stageMet(scenario, s, 0, 'malefactor')).toBe(true);
    // Not for the player who lost the Hero.
    expect(stageMet(scenario, s, 1, 'malefactor')).toBe(false);
  });

  it('Restore the Astromatrix: a friendly Seraphon unit wholly within 12" of each corner', () => {
    const corners = { [STEG_A]: [6, 6], [STEG_B]: [54, 6], [STEG_C]: [54, 38] } as Record<
      string,
      [number, number]
    >;
    const three = arena({ ...corners, [STEG_D]: [30, 22] }, 'hero');
    expect(stageMet(scenario, three, 0, 'astromatrix')).toBe(false);
    const four = arena({ ...corners, [STEG_D]: [6, 38] }, 'hero');
    expect(stageMet(scenario, four, 0, 'astromatrix')).toBe(true);
    // Wholly within: a unit reaching past 12" does not count.
    const far = arena({ ...corners, [STEG_D]: [12, 32] }, 'hero');
    expect(stageMet(scenario, far, 0, 'astromatrix')).toBe(false);
  });

  it('Awaken the Ley Lines: 5 spells cast (not unbound) or prayers answered by Seraphon units', () => {
    const s = arena({ [TETAXI]: [30, 20], [DRYADS]: [30, 40] }, 'hero', { spells: 3 });
    expect(stageMet(scenario, s, 0, 'leyLines')).toBe(false);
    const ctx = ctxOf(s);
    const cast = (unit: UnitId, success: boolean): GameEvent => ({
      t: 'cast',
      unit,
      ability: 'x',
      dice: [3, 4],
      total: 7,
      targetValue: 6,
      success,
      miscast: false,
    });
    const chant = (unit: UnitId, answered: boolean): GameEvent => ({
      t: 'chant',
      unit,
      ability: 'x',
      die: 4,
      total: 4,
      targetValue: 4,
      answered,
      ritualPoints: 0,
    });
    ctx.events.push(
      cast(TETAXI, true),
      chant(TETAXI, false),
      cast(DRYADS, true),
      cast(TETAXI, false),
    );
    traitsAfterAction(ctx, 0);
    expect(leyLinesCount(s, 0)).toBe(4);
    // An unbound spell does not count.
    ctx.events = [
      {
        t: 'unbind',
        unit: DRYADS,
        caster: TETAXI,
        ability: 'x',
        dice: [6, 6],
        total: 12,
        castTotal: 7,
        unbound: true,
      },
    ];
    traitsAfterAction(ctx, 0);
    expect(leyLinesCount(s, 0)).toBe(3);
    ctx.events = [chant(TETAXI, true), chant(STARSEER, true)];
    traitsAfterAction(ctx, 0);
    expect(leyLinesCount(s, 0)).toBe(5);
    expect(stageMet(scenario, s, 0, 'leyLines')).toBe(true);
  });

  it('Scour the Corruption: contesting a terrain feature you control in enemy territory only', () => {
    // spire-e (53, 17) lies in the Sylvaneth territory only; outcrop-w (22, 17) in the Seraphon's.
    const s = arena({ [STEG_A]: [53, 21], [DRYADS]: [10, 40] }, 'hero');
    expect(stageMet(scenario, s, 0, 'corruption')).toBe(true);
    const own = arena({ [STEG_A]: [22, 21], [DRYADS]: [10, 40] }, 'hero');
    expect(stageMet(scenario, own, 0, 'corruption')).toBe(false);
    // An enemy unit with more control there takes the control away.
    const contested = arena({ [STEG_A]: [53, 21], [DRYADS]: [53, 13] }, 'hero');
    expect(stageMet(scenario, contested, 0, 'corruption')).toBe(false);
  });

  it('Protect the Realmshaper: round 3 or later, no enemy unit within 6" of the Engine', () => {
    const sun = createEngine(
      createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]),
    );
    const s = editable(startGame(sun, 1));
    keepOnly(s, ['0:terrain', '0:0', DRYADS]);
    const engineAt = s.units['0:terrain']!.models[0]!;
    placeUnit(sun.scenario, s, DRYADS, 55, 40);
    s.round = 2;
    expect(stageMet(sun.scenario, s, 0, 'realmshaper')).toBe(false);
    s.round = 3;
    expect(stageMet(sun.scenario, s, 0, 'realmshaper')).toBe(true);
    placeUnit(sun.scenario, s, DRYADS, engineAt.x, engineAt.y + 6);
    expect(stageMet(sun.scenario, s, 0, 'realmshaper')).toBe(false);
    // A list with no Realmshaper Engine never meets it.
    const none = arena({ [STEG_A]: [30, 20] }, 'hero');
    none.round = 4;
    expect(stageMet(scenario, none, 0, 'realmshaper')).toBe(false);
  });
});

describe('Heed the Stars (b4c7-d7c7-1dd2-7a16, I275)', () => {
  /** Two stages being met (Ley Lines, Astromatrix) at the start of the Seraphon turn. */
  const field = (asterisms: string[] = ['Coils of Sotek']) => {
    const s = arena(
      {
        [STEG_A]: [6, 6],
        [STEG_B]: [54, 6],
        [STEG_C]: [54, 38],
        [STEG_D]: [6, 38],
        [DRYADS]: [30, 22],
      },
      'hero',
      { asterisms, spells: 5, stages: ['astromatrix', 'leyLines', 'realmshaper'] },
    );
    traitsStartOfTurn(ctxOf(s), 0);
    return s;
  };

  it('asks for each stage being met: completes it and witnesses an asterism', () => {
    const s = field();
    const d = engine.decision(s)!;
    expect(d).toMatchObject({ kind: 'packChoice', player: 0, key: HEED_KEY, min: 0, max: 1 });
    expect(d.kind === 'packChoice' ? d.prompt : '').toContain('Restore the Astromatrix');
    expect(d.kind === 'packChoice' ? d.options.map((o) => o.id) : []).toEqual([
      'Rays of Chotec',
      'Jaws of Itzl',
      'Eye of Tepok',
    ]);
    const r = engine.apply(s, { t: 'choose', value: 'Jaws of Itzl' });
    expect(completedStages(r.state, 0)).toEqual(['astromatrix']);
    expect(witnessedAsterisms(r.state, 0)).toEqual(['Coils of Sotek', 'Jaws of Itzl']);
    // The other stage being met is asked next (it can be used more than once a turn).
    const next = engine.decision(r.state)!;
    expect(next.kind === 'packChoice' ? next.prompt : '').toContain('Awaken the Ley Lines');
    const r2 = engine.apply(r.state, { t: 'choose', value: 'Eye of Tepok' });
    expect(completedStages(r2.state, 0)).toEqual(['astromatrix', 'leyLines']);
    expect(engine.decision(r2.state)?.kind).toBe('main');
    // A completed stage is not asked again.
    const again = editable(r2.state);
    again.stack = [];
    traitsStartOfTurn(ctxOf(again), 0);
    expect(engine.decision(again)?.kind).toBe('main');
  });

  it('can be passed: the stage stays to complete at a later turn', () => {
    const s = field();
    const r = engine.apply(s, { t: 'pass' });
    expect(completedStages(r.state, 0)).toEqual([]);
    // The next stage is still asked this turn.
    const next = engine.decision(r.state)!;
    expect(next.kind === 'packChoice' ? next.prompt : '').toContain('Awaken the Ley Lines');
    const later = editable(engine.apply(r.state, { t: 'pass' }).state);
    expect(engine.decision(later)?.kind).toBe('main');
    traitsStartOfTurn(ctxOf(later), 0);
    expect(engine.decision(later)).toMatchObject({ kind: 'packChoice', key: HEED_KEY });
  });

  it('is not asked once every asterism is witnessed, nor for a stage not picked', () => {
    const all = field(['Coils of Sotek', 'Rays of Chotec', 'Jaws of Itzl', 'Eye of Tepok']);
    expect(engine.decision(all)?.kind).toBe('main');
    const s = arena({ [STEG_A]: [6, 6], [DRYADS]: [30, 22] }, 'hero', {
      spells: 9,
      stages: ['astromatrix', 'corruption', 'realmshaper'],
    });
    traitsStartOfTurn(ctxOf(s), 0);
    expect(engine.decision(s)?.kind).toBe('main');
  });

  it('is asked in the opponent’s turn too (Start of Any Turn), through the engine', () => {
    const s = arena(
      {
        [STEG_A]: [6, 6],
        [STEG_B]: [54, 6],
        [STEG_C]: [54, 38],
        [STEG_D]: [6, 38],
        [DRYADS]: [30, 22],
      },
      'end',
      { spells: 5, stages: ['astromatrix', 'leyLines', 'realmshaper'] },
    );
    let t = s;
    for (let i = 0; i < 30 && t.active === 0; i++) {
      const d = engine.decision(t)!;
      t = engine.apply(t, d.kind === 'packChoice' ? engine.defaultAction(t) : { t: 'pass' }).state;
    }
    expect(t.active).toBe(1);
    expect(engine.decision(t)).toMatchObject({ kind: 'packChoice', player: 0, key: HEED_KEY });
    // The NPC completes it.
    const a = chooseAction(engine, t);
    expect(a.t).toBe('choose');
    expect(completedStages(engine.apply(t, a).state, 0)).toHaveLength(1);
  });
});

// ─── The asterisms ────────────────────────────────────────────────────────────

describe('Coils of Sotek (ad6e-39a8-64f3-e455)', () => {
  /** Stegadon A in combat with the Dryads; Stegadon B far off. */
  const field = (asterisms = ['Coils of Sotek'], active: PlayerId = 0) =>
    arena(
      { [STEG_A]: [30, 25.5, 180], [STEG_B]: [10, 10], [DRYADS]: [30, 30] },
      'hero',
      { asterisms },
      active,
    );
  const dryadAttacks = (s: GameState) => {
    const d = s.units[DRYADS]!;
    const w = profileOf(scenario, d).weapons.find((x) => x.kind === 'melee')!;
    return abilityWeapon(scenario, s, d, w).attacks.plus;
  };

  it('needs the asterism, and a friendly unit in combat; then -1 Attacks for the enemy in combat with it', () => {
    expect(abilityOption(field([]), STEG_A, COILS_OF_SOTEK_ID)).toBeUndefined();
    const s = field();
    expect(abilityOption(s, STEG_B, COILS_OF_SOTEK_ID)).toBeUndefined();
    expect(abilityOption(s, STEG_A, COILS_OF_SOTEK_ID)?.targets).toEqual([DRYADS]);
    const before = dryadAttacks(s);
    const r = engine.apply(s, use(STEG_A, COILS_OF_SOTEK_ID, { target: DRYADS }));
    expect(effectsOf(r.state, COILS_OF_SOTEK_ID)).toMatchObject([
      { targetUnit: DRYADS, expires: 'turn', owner: 0 },
    ]);
    expect(dryadAttacks(r.state)).toBe(before - 1);
    // Only while in combat with the target.
    const apart = editable(r.state);
    placeUnit(scenario, apart, STEG_A, 30, 10);
    expect(dryadAttacks(apart)).toBe(before);
    // Once per battle round for the army.
    expect(abilityOption(r.state, STEG_A, COILS_OF_SOTEK_ID)).toBeUndefined();
    const nextRound = editable(r.state);
    nextRound.players[0].ext!['seraphon']!['roundUsed'] = [];
    expect(abilityOption(nextRound, STEG_A, COILS_OF_SOTEK_ID)).toBeDefined();
  });

  it('is offered in the opponent’s hero phase once they have finished, and the NPC takes it', () => {
    const s = field(['Coils of Sotek'], 1);
    expect(abilityOption(s, STEG_A, COILS_OF_SOTEK_ID)).toBeUndefined();
    const ended = engine.apply(s, { t: 'pass' }).state;
    expect(packOptions(ended, 0)).toContain(COILS_OF_SOTEK_ID);
    const npc = chooseAction(engine, ended);
    expect(npc).toMatchObject({ t: 'ability', abilityId: COILS_OF_SOTEK_ID, target: DRYADS });
    const r = engine.apply(ended, npc);
    expect(effectsOf(r.state, COILS_OF_SOTEK_ID)).toHaveLength(1);
    // Not in the movement phase.
    const moving = field();
    moving.phase = 'movement';
    expect(abilityOption(moving, STEG_A, COILS_OF_SOTEK_ID)).toBeUndefined();
  });

  it('the NPC uses it in its own hero phase on a unit in combat', () => {
    expect(chooseAction(engine, field())).toMatchObject({
      t: 'ability',
      unit: STEG_A,
      abilityId: COILS_OF_SOTEK_ID,
      target: DRYADS,
    });
  });
});

describe('Rays of Chotec (e23e-7430-3971-1d3d)', () => {
  const field = (asterisms = ['Rays of Chotec']) =>
    arena({ [STEG_A]: [30, 10], [STEG_B]: [20, 10], [DRYADS]: [30, 40] }, 'movement', {
      asterisms,
    });

  it('lets the target shoot and charge after running, this turn, in the movement phase', () => {
    const s = field();
    expect(abilityOption({ ...s, phase: 'hero' }, STEG_A, RAYS_OF_CHOTEC_ID)).toBeUndefined();
    expect(unitGrants(scenario, s, s.units[STEG_A]!).runAndCharge).toBeFalsy();
    const r = engine.apply(s, use(STEG_A, RAYS_OF_CHOTEC_ID));
    const grants = unitGrants(scenario, r.state, r.state.units[STEG_A]!);
    expect(grants.runAndShoot).toBe(true);
    expect(grants.runAndCharge).toBe(true);
    expect(unitGrants(scenario, r.state, r.state.units[STEG_B]!).runAndCharge).toBeFalsy();
    // With 2 asterisms no second target is asked.
    expect(engine.decision(r.state)?.kind).toBe('main');
  });

  it('with 3 or more asterisms a second friendly Seraphon unit can be a target', () => {
    const s = field(['Rays of Chotec', 'Coils of Sotek', 'Eye of Tepok']);
    const r = engine.apply(s, use(STEG_A, RAYS_OF_CHOTEC_ID));
    const d = engine.decision(r.state)!;
    expect(d).toMatchObject({ kind: 'packChoice', key: SECOND_TARGET_KEY, min: 0, max: 1 });
    expect(d.kind === 'packChoice' ? d.options.map((o) => o.id) : []).toEqual([STEG_B]);
    const two = engine.apply(r.state, { t: 'choose', value: STEG_B }).state;
    expect(unitGrants(scenario, two, two.units[STEG_B]!).runAndCharge).toBe(true);
    // Passing picks none.
    const one = engine.apply(r.state, { t: 'pass' }).state;
    expect(unitGrants(scenario, one, one.units[STEG_B]!).runAndCharge).toBeFalsy();
  });

  it('the NPC uses it on a unit about to run', () => {
    const s = field();
    const run: Action = { t: 'move', unit: STEG_A, kind: 'run' };
    expect(seraphonAsterismBefore(engine, s, 0, run)).toEqual(use(STEG_A, RAYS_OF_CHOTEC_ID));
    expect(
      seraphonAsterismBefore(engine, s, 0, { t: 'move', unit: STEG_A, kind: 'normal' }),
    ).toBeNull();
  });
});

describe('Jaws of Itzl (0960-2e31-49c3-fe19)', () => {
  /** Stegadon A in combat with damaged Dryads; Tetaxi (a Companion weapon, not a Monster) too. */
  const field = (damaged = true) => {
    const s = arena(
      { [STEG_A]: [30, 25.5, 180], [TETAXI]: [26, 30], [DRYADS]: [30, 30] },
      'charge',
      { asterisms: ['Jaws of Itzl'] },
    );
    if (damaged) s.units[DRYADS]!.models[0]!.alive = false;
    return enterCombat(engine, s);
  };

  it('is a start-of-combat ability: +1 Attacks, and +1 Damage for a Monster, near damaged enemies', () => {
    const s = field();
    expect(packOptions(s, 0)).toContain(JAWS_OF_ITZL_ID);
    const before = meleeOf(s, s.units[STEG_A]!, HORNS);
    const r = engine.apply(s, use(STEG_A, JAWS_OF_ITZL_ID));
    const after = meleeOf(r.state, r.state.units[STEG_A]!, HORNS);
    expect(after.attacks.plus).toBe(before.attacks.plus + 1);
    expect(after.damage.plus).toBe(before.damage.plus + 1);
    // Not once the enemy is no longer damaged.
    const healed = editable(r.state);
    healed.units[DRYADS]!.models[0]!.alive = true;
    expect(meleeOf(healed, healed.units[STEG_A]!, HORNS).attacks.plus).toBe(before.attacks.plus);
    // Once per battle round.
    expect(packOptions(r.state, 0)).not.toContain(JAWS_OF_ITZL_ID);
  });

  it('a non-Monster target gets +1 Attacks only', () => {
    const s = field();
    const tetaxi = s.units[TETAXI]!;
    const beak = profileOf(scenario, tetaxi).weapons.find((w) =>
      w.abilities.some((a) => a.t === 'companion'),
    )!;
    const before = abilityWeapon(scenario, s, tetaxi, beak);
    const r = engine.apply(s, use(TETAXI, JAWS_OF_ITZL_ID));
    const after = abilityWeapon(scenario, r.state, r.state.units[TETAXI]!, beak);
    expect(after.attacks.plus).toBe(before.attacks.plus + 1);
    expect(after.damage.plus).toBe(before.damage.plus);
  });

  it('the NPC uses it on a Monster fighting a damaged enemy', () => {
    const s = field();
    expect(chooseAction(engine, s)).toEqual(use(STEG_A, JAWS_OF_ITZL_ID));
  });
});

describe('Eye of Tepok (a880-a12a-f46f-2823)', () => {
  const field = (asterisms = ['Eye of Tepok']) =>
    arena({ [TETAXI]: [30, 30], [STEG_A]: [10, 10], [DRYADS]: [30, 38] }, 'hero', {
      asterisms,
    });

  it('only for a Wizard or Priest: 1 extra dice for its next chanting roll this turn', () => {
    const s = field();
    expect(abilityOption(s, STEG_A, EYE_OF_TEPOK_ID)).toBeUndefined();
    expect(abilityOption(s, TETAXI, EYE_OF_TEPOK_ID)).toBeDefined();
    const r = engine.apply(s, use(TETAXI, EYE_OF_TEPOK_ID));
    expect(extraRollDieEffect(r.state, r.state.units[TETAXI]!)).toBeDefined();
    // The next chant spends it.
    const chanted = engine.apply(r.state, use(TETAXI, STONE_OF_TEHEMUNDI_ID, { target: DRYADS }));
    // The chanting roll: 2 dice, the higher kept.
    const roll = chanted.events.find((e) => e.t === 'roll');
    expect(roll?.t === 'roll' ? roll.dice : []).toHaveLength(2);
    expect(engine.decision(chanted.state)).toMatchObject({
      kind: 'prayer',
      die: Math.max(...(roll?.t === 'roll' ? roll.dice : [])),
    });
    expect(extraRollDieEffect(chanted.state, chanted.state.units[TETAXI]!)).toBeUndefined();
  });

  it('the NPC uses it on the unit about to chant, first', () => {
    const s = field();
    const chant = use(TETAXI, STONE_OF_TEHEMUNDI_ID, { target: DRYADS });
    expect(seraphonAsterismBefore(engine, s, 0, chant)).toEqual(use(TETAXI, EYE_OF_TEPOK_ID));
    const eyed = engine.apply(s, use(TETAXI, EYE_OF_TEPOK_ID)).state;
    expect(seraphonAsterismBefore(engine, eyed, 0, chant)).toBeNull();
  });
});

// ─── Lord Kroak and Living Bastions ───────────────────────────────────────────

describe('Lord Kroak and Living Bastions (Sunclaw list)', () => {
  const sun = createEngine(
    createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]),
  );
  const KROAK = '0:0';
  const WARRIORS = '0:5';
  const BASTILADON = '0:7';
  const place = (eng: typeof sun, at: Record<string, [number, number]>) => {
    const s = editable(startGame(eng, 1));
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(eng.scenario, s, id, x, y);
    return s;
  };

  it('Astral Meditations: 1 more asterism while Lord Kroak is on the battlefield (I280)', () => {
    const s = place(sun, { [KROAK]: [30, 20], [WARRIORS]: [30, 30] });
    s.players[0].ext = { seraphon: { asterisms: ['Eye of Tepok', 'Jaws of Itzl'] } };
    expect(asterismCount(sun.scenario, s, 0)).toBe(3);
    s.units[KROAK]!.status = 'destroyed';
    expect(asterismCount(sun.scenario, s, 0)).toBe(2);
  });

  it('Living Bastions: Ward (6+) wholly within 12" of a friendly Seraphon Monster, itself included (I279)', () => {
    const near = place(sun, { [BASTILADON]: [30, 20], [WARRIORS]: [30, 27] });
    expect(effectiveWard(sun.scenario, near, near.units[WARRIORS]!)).toBe(6);
    expect(effectiveWard(sun.scenario, near, near.units[BASTILADON]!)).toBe(6);
    const far = place(sun, { [BASTILADON]: [30, 10], [WARRIORS]: [30, 34] });
    expect(effectiveWard(sun.scenario, far, far.units[WARRIORS]!)).toBeUndefined();
    // Lord Kroak's own Ward (5+) is better.
    const kroak = place(sun, { [BASTILADON]: [30, 20], [KROAK]: [30, 26] });
    expect(effectiveWard(sun.scenario, kroak, kroak.units[KROAK]!)).toBe(5);
  });

  it('Living Bastions is the Thunderquake Warhost’s only', () => {
    const other = createEngine(
      createScenario([
        { ...SERAPHON_SUNCLAW_STARHOST, formation: 'Brightfang Warhost' },
        SYLVANETH_LORDS_OF_THE_CLAN,
      ]),
    );
    const s = place(other, { [BASTILADON]: [30, 20], [WARRIORS]: [30, 27] });
    expect(effectiveWard(other.scenario, s, s.units[WARRIORS]!)).toBeUndefined();
    expect(effectiveWard(other.scenario, s, s.units[BASTILADON]!)).toBeUndefined();
  });
});

describe('Once Per Battle Round (Army)', () => {
  it('the round’s uses are cleared at the start of the next battle round', () => {
    const s = arena({ [STEG_A]: [30, 10], [DRYADS]: [30, 40] }, 'movement', {
      asterisms: ['Rays of Chotec'],
    });
    const r = engine.apply(s, use(STEG_A, RAYS_OF_CHOTEC_ID)).state;
    expect(abilityOption(r, STEG_A, RAYS_OF_CHOTEC_ID)).toBeUndefined();
    // Through the opponent's turn of this round (still used), then the next round's start.
    let t = passTo(engine, r, 'end');
    for (let i = 0; i < 200 && t.round === 2; i++) {
      const d = engine.decision(t)!;
      t = engine.apply(t, d.kind === 'packChoice' ? engine.defaultAction(t) : { t: 'pass' }).state;
      if (t.round === 2 && t.active === 1 && t.phase === 'movement') {
        expect(t.players[0].ext?.['seraphon']?.['roundUsed']).toEqual([RAYS_OF_CHOTEC_ID]);
      }
    }
    expect(t.round).toBe(3);
    expect(t.players[0].ext?.['seraphon']?.['roundUsed']).toEqual([]);
  });
});
