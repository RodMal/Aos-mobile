import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from '../../data/lists.js';
import {
  abilityAttackModifiers,
  controlScoreCap,
  effectsOnUnit,
  getAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { magicOptionsForUnit, remainingPowerLevel } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { destroyUnit } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { formPlacement, profileOf, unitDistance } from '../../engine/query.js';
import { reserveDeployAbility, reserveDeployDef } from '../../engine/reserve.js';
import { RngCursor } from '../../engine/rng.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type {
  Frame,
  GameEvent,
  PackChoiceFrame,
  Placement,
  StepResult,
  UnitId,
} from '../../engine/types.js';
import { enemyTerritories, unitWhollyWithinPolygons } from '../core/tactics/shared.js';
import {
  A_TWISTED_FATE_ID,
  ARMOUR_BANE_CURSE_ID,
  BATTLE_DAMAGED_ID,
  BEAST_ID,
  BOUND_RETINUE_ID,
  DISCIPLES_OF_TZEENTCH_EXTENSION as EXT,
  DRIVEN_BY_DESTINY_ID,
  ELDRITCH_RAIDERS_ID,
  FIERY_DEATH_ID,
  FUEL_FOR_THE_FLAMES_ID,
  IMPERILLING_SLASHES_ID,
  LOCUS_OF_IMPOSSIBILITY_ID,
  LONG_IN_THE_PLANNING_ID,
  SPREAD_THE_INFERNO_ID,
  SUMMON_DAEMONS_ID,
  TEMPORAL_MANIPULATION_ID,
  TZEENTCH_PACK_ID,
  WAVES_OF_MUTATION_ID,
  WITH_SPELL_AND_SWORD_ID,
  fatePoints,
  isMasked,
  maskedUnits,
  temporalManipulation,
  type TzeentchState,
} from './disciplesOfTzeentch.js';

// The built-in list (Malevolent Schemers).
const LORD = '0:0';
const HORRORS = '0:1';
const SPAWN = '0:2';
const FATEMASTER = '0:3';
const TZAANGORS = '0:4';
const CURSELING = '0:5';
const ACOLYTES = '0:6';
const FATESKIMMER = '0:7';
const CHARIOT = '0:8';
const SCREAMERS = '0:9';
const SHARD = '0:terrain';
// Sylvaneth.
const DURTHU = '1:2';
const DRYADS = '1:6';
const SYL_TERRAIN = '1:terrain';

function setup() {
  const scenario = createScenario([
    DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const engine = createEngine(scenario);
  /** Player 0's `phase` in round 2 with only `ids` (and both armies' terrain) left. */
  const fresh = (ids: UnitId[], phase: GameState['phase'] = 'hero', fate = 0): GameState => {
    const s = editable(startGame(engine, 1));
    keepOnly(s, [...ids, SHARD, SYL_TERRAIN]);
    s.stack = [];
    s.active = 0;
    s.turnIndex = 0;
    s.round = 2;
    s.phase = phase;
    for (const p of s.players) {
      p.cp = 4;
      p.rageDice = 0;
      p.usedOncePerTurn = [];
      p.usedOncePerBattle = [];
      p.vp = 0;
    }
    s.players[0].ext![TZEENTCH_PACK_ID] = { fate, deployAsked: true };
    for (const u of Object.values(s.units)) {
      if (u.status === 'reserve' && ids.includes(u.id)) {
        u.status = 'battlefield';
        u.inAmbush = false;
      }
      u.moved = null;
      u.charged = false;
      u.shot = false;
      u.fought = false;
      u.abilitiesUsed = [];
      u.castsUsed = 0;
      u.setUpThisTurn = false;
      u.commandUsed = null;
    }
    s.effects = [];
    for (const o of s.objectives) o.controller = null;
    // Keep the units away from each other (and the Sylvaneth terrain) until a test places them.
    ids.forEach((id, i) => placeUnit(scenario, s, id, 8 + 9 * (i % 6), 8 + 14 * Math.floor(i / 6)));
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  /** The `place` decision's first legal placement around points near (x, y), else throws. */
  const placeSomewhere = (s: GameState, around: { x: number; y: number }, radius = 14) => {
    const frame = top(s);
    if (frame?.t !== 'place') throw new Error('no place frame');
    const unit = s.units[frame.unit]!;
    for (let r = 0; r <= radius; r += 1) {
      for (let a = 0; a < 360; a += 30) {
        const x = around.x + r * Math.cos((a * Math.PI) / 180);
        const y = around.y + r * Math.sin((a * Math.PI) / 180);
        const placement: Placement = formPlacement(scenario, unit, { x, y }, 0);
        try {
          return engine.apply(s, { t: 'place', placement });
        } catch {
          // not legal here: try the next point
        }
        if (r === 0) break;
      }
    }
    throw new Error('no legal placement found');
  };
  /** Sets `b` up `gap` inches (or a little more) from `a`, along the y axis. */
  const placeGap = (s: GameState, a: UnitId, b: UnitId, gap: number, x = 30, y = 20): void => {
    placeUnit(scenario, s, a, x, y);
    for (let d = 0; d < 40; d += 0.25) {
      placeUnit(scenario, s, b, x, y + d);
      if (unitDistance(scenario, s.units[a]!, s.units[b]!) >= gap) return;
    }
  };
  /** The opponent's turn (player 1 active) in `phase`. */
  const enemyTurn = (s: GameState, phase: GameState['phase']): GameState => {
    const e = editable(s);
    e.active = 1;
    e.turnIndex = 1;
    e.phase = phase;
    return e;
  };
  return { scenario, engine, fresh, ctxOf, placeSomewhere, placeGap, enemyTurn };
}

const top = (s: GameState): Frame | undefined => s.stack[s.stack.length - 1];

const st = (s: GameState, player: 0 | 1 = 0): TzeentchState =>
  (s.players[player].ext?.[TZEENTCH_PACK_ID] ?? {}) as TzeentchState;

const notes = (r: StepResult | GameEvent[]): string[] =>
  (Array.isArray(r) ? r : r.events).flatMap((e) => (e.t === 'note' ? [e.text] : []));

const optionOf = (
  engine: ReturnType<typeof createEngine>,
  s: GameState,
  unit: UnitId,
  id: string,
) => engine.unitOptions(s, unit).find((o) => o.t === 'ability' && o.abilityId === id);

const illusionsFrame = (): PackChoiceFrame => ({
  t: 'packChoice',
  packId: TZEENTCH_PACK_ID,
  player: 0,
  key: 'eldritch-illusions',
  title: 'Eldritch Illusions',
  prompt: '',
  options: [],
  min: 0,
  max: 3,
});

describe('Disciples of Tzeentch warscrolls of the built-in list (DT6)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['disciples-of-tzeentch']!;
    const names = new Map<string, string>();
    for (const w of faction.warscrolls) for (const a of w.abilities) names.set(a.id, a.name);
    const ids = [
      BATTLE_DAMAGED_ID,
      SUMMON_DAEMONS_ID,
      TEMPORAL_MANIPULATION_ID,
      LOCUS_OF_IMPOSSIBILITY_ID,
      A_TWISTED_FATE_ID,
      WAVES_OF_MUTATION_ID,
      BEAST_ID,
      BOUND_RETINUE_ID,
      LONG_IN_THE_PLANNING_ID,
      ELDRITCH_RAIDERS_ID,
      ARMOUR_BANE_CURSE_ID,
      WITH_SPELL_AND_SWORD_ID,
      DRIVEN_BY_DESTINY_ID,
      FUEL_FOR_THE_FLAMES_ID,
      SPREAD_THE_INFERNO_ID,
      FIERY_DEATH_ID,
      IMPERILLING_SLASHES_ID,
    ];
    expect(new Set(ids).size).toBe(17);
    for (const id of ids) {
      expect(names.has(id)).toBe(true);
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it("Battle Damaged: -1 to the Lord of Change's power level at 10 or more damage points", () => {
    const { scenario, fresh } = setup();
    const s = fresh([LORD]);
    const lord = s.units[LORD]!;
    expect(profileOf(scenario, lord).wizard).toBe(3);
    lord.damage = 9;
    expect(remainingPowerLevel(scenario, lord)).toBe(3);
    lord.damage = 10;
    expect(remainingPowerLevel(scenario, lord)).toBe(2);
    // Another Wizard with as much damage: unchanged.
    const curseling = fresh([CURSELING]).units[CURSELING]!;
    curseling.damage = 10;
    expect(remainingPowerLevel(scenario, curseling)).toBe(2);
  });

  it('Summon Daemons of Tzeentch: a destroyed non-Hero Daemon unit returns with half its models by the Lord (I521)', () => {
    const { scenario, engine, fresh, placeSomewhere } = setup();
    const s = fresh([LORD, DRYADS], 'movement');
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, DRYADS, 58, 40);
    const option = optionOf(engine, s, LORD, SUMMON_DAEMONS_ID);
    expect(option).toMatchObject({ t: 'ability' });
    const targets = option?.t === 'ability' ? option.targets : [];
    // Horrors and Screamers are Daemons; the Spawn and the Acolytes are not; the Fateskimmer is a Hero.
    expect(targets).toEqual(expect.arrayContaining([HORRORS, SCREAMERS, CHARIOT]));
    expect(targets).not.toContain(SPAWN);
    expect(targets).not.toContain(ACOLYTES);
    expect(targets).not.toContain(FATESKIMMER);
    const models = s.units[HORRORS]!.models.length;
    const used = engine.apply(s, {
      t: 'ability',
      unit: LORD,
      abilityId: SUMMON_DAEMONS_ID,
      target: HORRORS,
    }).state;
    expect(used.players[0].cp).toBe(3);
    const frame = top(used);
    expect(frame).toMatchObject({ t: 'place', reason: 'replacement', minEnemyGap: 9 });
    if (frame?.t === 'place') {
      expect(frame.replacement?.near).toEqual({ units: [LORD], range: 12, wholly: true });
    }
    // Far from the Lord: refused.
    expect(() => placeSomewhere(used, { x: 45, y: 8 }, 0)).toThrow();
    const placed = placeSomewhere(used, { x: 20, y: 12 }, 8).state;
    const horrors = placed.units[HORRORS]!;
    expect(horrors.status).toBe('battlefield');
    expect(horrors.models.filter((m) => m.alive)).toHaveLength(Math.ceil(models / 2));
    expect(horrors.replaced).toBe(true);
    // Once per turn for the army.
    expect(placed.players[0].usedOncePerTurn).toContain(SUMMON_DAEMONS_ID);
    expect(optionOf(engine, placed, LORD, SUMMON_DAEMONS_ID)).toBeUndefined();
    // Passing the set-up undoes it: the command point and the use come back.
    const passed = engine.apply(used, { t: 'pass' }).state;
    expect(passed.units[HORRORS]!.status).toBe('destroyed');
    expect(passed.players[0].cp).toBe(4);
    expect(optionOf(engine, passed, LORD, SUMMON_DAEMONS_ID)).toBeDefined();
    // Not in the hero phase.
    const hero = editable(s);
    hero.phase = 'hero';
    expect(optionOf(engine, hero, LORD, SUMMON_DAEMONS_ID)).toBeUndefined();
  });

  it('Temporal Manipulation: a Normal Move that must end closer to the Lord of Change (I522)', () => {
    const { scenario, engine, fresh, ctxOf, placeSomewhere } = setup();
    const s = fresh([LORD, TZAANGORS, DRYADS]);
    placeUnit(scenario, s, LORD, 30, 10);
    placeUnit(scenario, s, TZAANGORS, 30, 22);
    placeUnit(scenario, s, DRYADS, 58, 40);
    // The Lord's own spell, offered with the Tzaangors as a target.
    const spell = magicOptionsForUnit(scenario, s, s.units[LORD]!).find(
      (o) => o.t === 'ability' && o.abilityId === TEMPORAL_MANIPULATION_ID,
    );
    expect(spell).toBeDefined();
    const def = getAbility(TEMPORAL_MANIPULATION_ID)!;
    expect(def.castingValue).toBe(6);
    expect(def.target).toMatchObject({ side: 'friendly', range: 18, whollyWithin: true });
    const filter = def.target!.filter!;
    expect(filter(scenario, s, s.units[LORD]!, s.units[TZAANGORS]!)).toBe(true);
    // Not the Lord itself, nor a unit set up this turn.
    expect(filter(scenario, s, s.units[LORD]!, s.units[LORD]!)).toBe(false);
    const setUp = editable(s);
    setUp.units[TZAANGORS]!.setUpThisTurn = true;
    expect(filter(scenario, setUp, setUp.units[LORD]!, setUp.units[TZAANGORS]!)).toBe(false);
    const gap = unitDistance(scenario, s.units[LORD]!, s.units[TZAANGORS]!);
    temporalManipulation(ctxOf(s), s.units[LORD]!, s.units[TZAANGORS]!);
    const frame = top(s);
    expect(frame).toMatchObject({
      t: 'place',
      unit: TZAANGORS,
      reason: 'normal',
      allowance: profileOf(scenario, s.units[TZAANGORS]!).move,
      extraMove: true,
      noFurtherFrom: { unit: LORD, gap, closer: true },
    });
    // Further away: refused. Closer: moved, and its movement-phase move is still to come.
    const further = formPlacement(scenario, s.units[TZAANGORS]!, { x: 30, y: 26 }, 0);
    expect(() => engine.apply(s, { t: 'place', placement: further })).toThrow(/closer/);
    const moved = placeSomewhere(s, { x: 30, y: 19 }, 1).state;
    expect(unitDistance(scenario, moved.units[LORD]!, moved.units[TZAANGORS]!)).toBeLessThan(gap);
    expect(moved.units[TZAANGORS]!.moved).toBeNull();
    expect(engine.decision(moved)).toBeDefined();
  });

  it('Locus of Impossibility: +1 to casting rolls; -1 to hit Daemons wholly within 12"', () => {
    const { scenario, fresh } = setup();
    const s = fresh([LORD, HORRORS, TZAANGORS, DRYADS]);
    placeUnit(scenario, s, LORD, 30, 10);
    placeUnit(scenario, s, HORRORS, 30, 16);
    placeUnit(scenario, s, TZAANGORS, 42, 12);
    placeUnit(scenario, s, DRYADS, 30, 40);
    expect(unitGrants(scenario, s, s.units[LORD]!).castingRollBonus).toBe(1);
    expect(unitGrants(scenario, s, s.units[HORRORS]!).castingRollBonus ?? 0).toBe(0);
    const dryads = s.units[DRYADS]!;
    const weapon = profileOf(scenario, dryads).weapons[0]!;
    const mods = (state: GameState, target: UnitId) =>
      abilityAttackModifiers(scenario, state, {
        attacker: state.units[DRYADS]!,
        target: state.units[target]!,
        weapon,
        mode: 'fight',
      }).filter((m) => m.source === 'Locus of Impossibility');
    const minus = [{ stat: 'hit', value: -1, source: 'Locus of Impossibility' }];
    expect(mods(s, HORRORS)).toEqual(minus);
    expect(mods(s, LORD)).toEqual(minus);
    // The Tzaangors are not Daemons.
    expect(mods(s, TZAANGORS)).toEqual([]);
    // Not wholly within 12".
    const far = editable(s);
    placeUnit(scenario, far, HORRORS, 30, 40);
    expect(mods(far, HORRORS)).toEqual([]);
  });

  it('A Twisted Fate: the Chaos Spawn is deployed in reserve masked by illusion (I523)', () => {
    const { scenario, engine, fresh, ctxOf } = setup();
    // The reserve deployment it offers masks the unit.
    const s = fresh([SPAWN, DRYADS]);
    const spawn = s.units[SPAWN]!;
    expect(reserveDeployAbility(scenario, spawn, s)).toBe(A_TWISTED_FATE_ID);
    spawn.status = 'reserve';
    spawn.inAmbush = true;
    reserveDeployDef(A_TWISTED_FATE_ID)!.after!(ctxOf(s), spawn, []);
    expect(isMasked(s, spawn)).toBe(true);
    // A Spawn still on the battlefield once the armies are set up is masked then.
    const deployed = fresh([SPAWN, TZAANGORS, DRYADS]);
    deployed.round = 1;
    deployed.players[0].ext![TZEENTCH_PACK_ID] = { fate: 0 };
    EXT.startOfRound!(ctxOf(deployed), 0);
    expect(isMasked(deployed, deployed.units[SPAWN]!)).toBe(true);
    expect(isMasked(deployed, deployed.units[TZAANGORS]!)).toBe(false);
    // In a game: the Spawn is masked before Eldritch Illusions is asked, and is not offered by it.
    let g = engine.newGame(1);
    let illusions: PackChoiceFrame | undefined;
    for (let i = 0; i < 10 && !illusions; i++) {
      const frame = top(g);
      if (frame?.t === 'packChoice' && frame.key === 'eldritch-illusions') illusions = frame;
      else g = engine.apply(g, engine.defaultAction(g)).state;
    }
    expect(isMasked(g, g.units[SPAWN]!)).toBe(true);
    expect(illusions!.options.map((o) => o.id)).not.toContain(SPAWN);
  });

  it('Waves of Mutation: each time the Spawn is destroyed, a replacement is masked by illusion (I524)', () => {
    const { scenario, fresh, ctxOf } = setup();
    const s = fresh([SPAWN, DRYADS]);
    const spawn = s.units[SPAWN]!;
    for (let i = 0; i < 2; i++) {
      spawn.status = 'battlefield';
      spawn.inAmbush = false;
      st(s).masked = [];
      spawn.damage = 2;
      spawn.charged = true;
      const ctx = ctxOf(s);
      destroyUnit(ctx, spawn, 'test');
      expect(spawn.status).toBe('destroyed');
      EXT.afterAction!(ctx, 0);
      expect(spawn.status).toBe('reserve');
      expect(isMasked(s, spawn)).toBe(true);
      expect(spawn.models.every((m) => m.alive)).toBe(true);
      expect(spawn.damage).toBe(0);
      expect(spawn.charged).toBe(false);
      expect(spawn.replaced).toBeFalsy();
      expect(notes(ctx.events).some((n) => n.startsWith('Waves of Mutation'))).toBe(true);
    }
    // Destroyed while masked at the end of the fifth round: the battle is over.
    const ctx = ctxOf(s);
    s.round = 5;
    EXT.endOfRound!(ctx, 0);
    EXT.afterAction!(ctx, 0);
    expect(spawn.status).toBe('destroyed');
    // Another unit: nothing.
    const other = fresh([TZAANGORS, DRYADS]);
    const ctx2 = ctxOf(other);
    destroyUnit(ctx2, other.units[TZAANGORS]!, 'test');
    EXT.afterAction!(ctx2, 0);
    expect(other.units[TZAANGORS]!.status).toBe('destroyed');
    expect(profileOf(scenario, spawn).abilities.map((a) => a.id)).toContain(WAVES_OF_MUTATION_ID);
  });

  it('Beast: the Chaos Spawn and the Screamers have a control score of at most 1', () => {
    const { scenario, fresh, ctxOf } = setup();
    const s = fresh([SPAWN, SCREAMERS, TZAANGORS, DRYADS]);
    EXT.afterAction!(ctxOf(s), 0);
    for (const id of [SPAWN, SCREAMERS]) {
      expect(effectsOnUnit(s, id).map((e) => e.id)).toContain(BEAST_ID);
      expect(controlScoreCap(s, s.units[id]!, scenario)).toBe(1);
    }
    expect(controlScoreCap(s, s.units[TZAANGORS]!, scenario)).toBe(Infinity);
    // Laid once.
    EXT.afterAction!(ctxOf(s), 0);
    expect(effectsOnUnit(s, SPAWN).filter((e) => e.id === BEAST_ID)).toHaveLength(1);
  });

  it('Bound Retinue: the masked Fatemaster and up to 1 other masked unit set up in your movement phase (I525)', () => {
    const { engine, fresh, ctxOf, placeSomewhere } = setup();
    const s = fresh([FATEMASTER, ACOLYTES, TZAANGORS, DRYADS], 'movement');
    EXT.onChoice!(ctxOf(s), illusionsFrame(), [FATEMASTER, ACOLYTES]);
    const ask = editable(s);
    EXT.startOfPhase!(ctxOf(ask), 0);
    const q = top(ask) as PackChoiceFrame;
    expect(q).toMatchObject({ key: 'bound-retinue', min: 0, max: 1, defaults: [] });
    expect(q.options.map((o) => o.id)).toEqual([FATEMASTER, `${FATEMASTER}>${ACOLYTES}`]);
    const asked = engine.apply(ask, { t: 'choose', value: `${FATEMASTER}>${ACOLYTES}` }).state;
    expect(top(asked)).toMatchObject({
      t: 'place',
      unit: FATEMASTER,
      reason: 'relocate',
      minEnemyGap: 9,
      relocate: { kind: 'chameleon' },
    });
    expect(asked.players[0].usedOncePerTurn).toContain(BOUND_RETINUE_ID);
    // The Sylvaneth are at (8 + 27, 8): set up far from them.
    const first = placeSomewhere(asked, { x: 30, y: 36 }, 6).state;
    expect(first.units[FATEMASTER]!.status).toBe('battlefield');
    expect(top(first)).toMatchObject({
      t: 'place',
      unit: ACOLYTES,
      relocate: { kind: 'emerge', target: FATEMASTER, reach: 6 },
      minEnemyGap: 9,
    });
    // Far from the Fatemaster: refused.
    expect(() => placeSomewhere(first, { x: 55, y: 40 }, 0)).toThrow();
    const fm = first.units[FATEMASTER]!.models[0]!;
    const both = placeSomewhere(first, { x: fm.x, y: fm.y + 4 }, 6).state;
    expect(both.units[ACOLYTES]!.status).toBe('battlefield');
    expect(maskedUnits(both, 0)).toEqual([]);
    expect(st(both).retinue).toBeUndefined();
    // The Fatemaster not set up: nothing happens, and the ability is not used.
    const passed = engine.apply(asked, { t: 'pass' }).state;
    expect(passed.stack.some((f) => f.t === 'place')).toBe(false);
    expect(maskedUnits(passed, 0).map((u) => u.id)).toEqual([FATEMASTER, ACOLYTES]);
    expect(passed.players[0].usedOncePerTurn).not.toContain(BOUND_RETINUE_ID);
    // Only while the Fatemaster is masked, and only in your movement phase.
    const visible = fresh([FATEMASTER, ACOLYTES, DRYADS], 'movement');
    EXT.onChoice!(ctxOf(visible), illusionsFrame(), [ACOLYTES]);
    EXT.startOfPhase!(ctxOf(visible), 0);
    expect(visible.stack).toEqual([]);
    const enemy = editable(s);
    enemy.active = 1;
    EXT.startOfPhase!(ctxOf(enemy), 0);
    expect(enemy.stack).toEqual([]);
  });

  it('Long in the Planning: 2 fate points; the target can be masked when an enemy charges it (I526)', () => {
    const { scenario, engine, fresh, ctxOf, enemyTurn, placeGap } = setup();
    const base = fresh([FATEMASTER, ACOLYTES, LORD, DRYADS], 'hero', 3);
    placeUnit(scenario, base, FATEMASTER, 30, 10);
    placeUnit(scenario, base, ACOLYTES, 30, 16);
    placeUnit(scenario, base, LORD, 40, 12);
    placeUnit(scenario, base, DRYADS, 30, 44);
    const s = enemyTurn(base, 'hero');
    const option = EXT.endOfPhaseOptions!(scenario, s, 0).find(
      (o) => o.abilityId === LONG_IN_THE_PLANNING_ID,
    );
    expect(option).toMatchObject({ unit: FATEMASTER });
    // Arcanite units only: the Acolytes and the Fatemaster, not the Lord of Change.
    expect(option?.targets).toEqual(expect.arrayContaining([ACOLYTES, FATEMASTER]));
    expect(option?.targets).not.toContain(LORD);
    // Not in your own hero phase, nor with fewer than 2 fate points.
    expect(EXT.endOfPhaseOptions!(scenario, base, 0)).toEqual([]);
    const poor = editable(s);
    st(poor).fate = 1;
    expect(
      EXT.endOfPhaseOptions!(scenario, poor, 0).some(
        (o) => o.abilityId === LONG_IN_THE_PLANNING_ID,
      ),
    ).toBe(false);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: FATEMASTER,
      abilityId: LONG_IN_THE_PLANNING_ID,
      target: ACOLYTES,
    });
    expect(fatePoints(s, 0)).toBe(1);
    expect(st(s).planning).toEqual({ turn: 2 * 2 + 1, unit: ACOLYTES });
    expect(s.players[0].usedOncePerTurn).toContain(LONG_IN_THE_PLANNING_ID);
    // A charge ending more than 3" away: nothing yet.
    s.phase = 'charge';
    placeGap(s, ACOLYTES, DRYADS, 5, 30, 16);
    const moved: GameEvent = { t: 'moved', unit: DRYADS, kind: 'charge', dice: [], distance: 6 };
    EXT.afterActionChoices!(ctxOf(s, [moved]), 0);
    expect(s.stack).toEqual([]);
    // Within 3": asked, and masked on a yes.
    placeGap(s, ACOLYTES, DRYADS, 1, 30, 16);
    EXT.afterActionChoices!(ctxOf(s, [moved]), 0);
    const q = top(s) as PackChoiceFrame;
    expect(q).toMatchObject({ key: 'long-in-the-planning', defaults: ['mask'] });
    expect(st(s).planning).toBeUndefined();
    const masked = engine.apply(s, { t: 'choose', value: 'mask' }).state;
    expect(isMasked(masked, masked.units[ACOLYTES]!)).toBe(true);
    // Only the first time: a second charge asks nothing.
    const stay = engine.apply(s, { t: 'choose', value: 'stay' }).state;
    expect(stay.units[ACOLYTES]!.status).toBe('battlefield');
    const again = editable(stay);
    EXT.afterActionChoices!(ctxOf(again, [moved]), 0);
    expect(again.stack).toEqual([]);
  });

  it('Eldritch Raiders: +1 to wound rolls while wholly within enemy territory', () => {
    const { scenario, fresh } = setup();
    const s = fresh([TZAANGORS, DRYADS]);
    const tzaangors = s.units[TZAANGORS]!;
    const sit = {
      attacker: tzaangors,
      target: s.units[DRYADS]!,
      weapon: profileOf(scenario, tzaangors).weapons[0]!,
      mode: 'fight' as const,
    };
    const raiders = (state: GameState) =>
      getAbility(ELDRITCH_RAIDERS_ID)!.offenceModifiers!(
        state.units[TZAANGORS]!,
        sit,
        scenario,
        state,
      );
    // Player 0's territory is the west half (x < 30), the enemy's the east half.
    const inside = editable(s);
    placeUnit(scenario, inside, TZAANGORS, 50, 22);
    expect(
      unitWhollyWithinPolygons(scenario, inside.units[TZAANGORS]!, enemyTerritories(scenario, 0)),
    ).toBe(true);
    expect(raiders(inside)).toEqual([{ stat: 'wound', value: 1, source: 'Eldritch Raiders' }]);
    const home = editable(s);
    placeUnit(scenario, home, TZAANGORS, 10, 22);
    expect(raiders(home)).toEqual([]);
  });

  it('Armour-bane Curse: -1 to save rolls for combat attacks on the target until your next turn', () => {
    const { scenario, fresh, ctxOf } = setup();
    const s = fresh([CURSELING, DRYADS]);
    placeUnit(scenario, s, CURSELING, 30, 20);
    placeUnit(scenario, s, DRYADS, 30, 28);
    const def = getAbility(ARMOUR_BANE_CURSE_ID)!;
    expect(def.castingValue).toBe(6);
    expect(def.target).toMatchObject({ side: 'enemy', range: 12 });
    const spell = magicOptionsForUnit(scenario, s, s.units[CURSELING]!).find(
      (o) => o.t === 'ability' && o.abilityId === ARMOUR_BANE_CURSE_ID,
    );
    expect(spell?.t === 'ability' ? spell.targets : []).toContain(DRYADS);
    def.resolve!({ ctx: ctxOf(s), unit: s.units[CURSELING]!, target: s.units[DRYADS]! });
    const eff = s.effects!.find((e) => e.id === ARMOUR_BANE_CURSE_ID)!;
    expect(eff).toMatchObject({ targetUnit: DRYADS, expires: 'startOfNextTurn', owner: 0 });
    const curseling = s.units[CURSELING]!;
    const weapon = profileOf(scenario, curseling).weapons[0]!;
    const sit = (mode: 'fight' | 'shoot', target: UnitId) => ({
      attacker: curseling,
      target: s.units[target]!,
      weapon,
      mode,
    });
    expect(def.effectModifiers!(eff, sit('fight', DRYADS), scenario, s)).toEqual([
      { stat: 'save', value: -1, source: 'Armour-bane Curse' },
    ]);
    expect(def.effectModifiers!(eff, sit('shoot', DRYADS), scenario, s)).toEqual([]);
    expect(def.effectModifiers!(eff, sit('fight', DURTHU), scenario, s)).toEqual([]);
  });

  it('With Spell and Sword: in combat, a spell as if in your hero phase, Unlimited, with no -1 (I527)', () => {
    const { scenario, engine, fresh, ctxOf } = setup();
    const s = fresh([CURSELING, DRYADS], 'combat');
    placeUnit(scenario, s, CURSELING, 30, 20);
    placeUnit(scenario, s, DRYADS, 30, 23.5);
    // The Curseling has cast its spells this turn, and the army has tried Armour-bane Curse.
    const curseling = s.units[CURSELING]!;
    curseling.castsUsed = 2;
    curseling.abilitiesUsed = [ARMOUR_BANE_CURSE_ID];
    s.players[0].spellsAttempted = [ARMOUR_BANE_CURSE_ID];
    const offered = EXT.startOfCombatOptions!(scenario, s, 0);
    expect(offered).toContainEqual(
      expect.objectContaining({ abilityId: WITH_SPELL_AND_SWORD_ID, unit: CURSELING }),
    );
    // In the opponent's turn too.
    const theirs = editable(s);
    theirs.active = 1;
    expect(EXT.startOfCombatOptions!(scenario, theirs, 0)).toHaveLength(1);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: CURSELING, abilityId: WITH_SPELL_AND_SWORD_ID });
    expect(top(s)).toEqual({
      t: 'magicalIntervention',
      unit: CURSELING,
      free: 'With Spell and Sword',
    });
    expect(s.players[0].usedOncePerTurn).toContain(WITH_SPELL_AND_SWORD_ID);
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
    expect(optionOf(engine, s, CURSELING, ARMOUR_BANE_CURSE_ID)).toBeDefined();
    // The casting roll has no Magical Intervention penalty.
    const r = engine.apply(s, {
      t: 'ability',
      unit: CURSELING,
      abilityId: ARMOUR_BANE_CURSE_ID,
      target: DRYADS,
    });
    const cast = r.events.find((e) => e.t === 'cast');
    expect(cast?.t === 'cast' ? cast.total - cast.dice[0] - cast.dice[1] : NaN).toBe(0);
    // Unlimited: the army has not used it up any further.
    expect(r.state.players[0].spellsAttempted).toEqual([ARMOUR_BANE_CURSE_ID]);
    // Not out of combat.
    const apart = editable(s);
    apart.stack = [];
    apart.players[0].usedOncePerTurn = [];
    placeUnit(scenario, apart, DRYADS, 30, 40);
    expect(EXT.startOfCombatOptions!(scenario, apart, 0)).toEqual([]);
  });

  it('Driven by Destiny: in the enemy movement phase, a move of X" (X: fate points), not into combat (I528)', () => {
    const { scenario, fresh, ctxOf, enemyTurn } = setup();
    const base = fresh([ACOLYTES, DRYADS], 'movement', 4);
    placeUnit(scenario, base, ACOLYTES, 30, 10);
    placeUnit(scenario, base, DRYADS, 30, 40);
    const s = enemyTurn(base, 'movement');
    const option = EXT.endOfMovementOptions!(scenario, s, 0).find(
      (o) => o.abilityId === DRIVEN_BY_DESTINY_ID,
    );
    expect(option).toMatchObject({ unit: ACOLYTES });
    EXT.useAbility!(ctxOf(s), { t: 'ability', unit: ACOLYTES, abilityId: DRIVEN_BY_DESTINY_ID });
    expect(top(s)).toMatchObject({
      t: 'place',
      unit: ACOLYTES,
      reason: 'normal',
      allowance: 4,
      extraMove: true,
      neverInCombat: true,
    });
    expect(s.players[0].usedOncePerTurn).toContain(DRIVEN_BY_DESTINY_ID);
    // Not in your own movement phase, with no fate points, nor within 6" of an enemy unit.
    const has = (state: GameState) =>
      EXT.endOfMovementOptions!(scenario, state, 0).some(
        (o) => o.abilityId === DRIVEN_BY_DESTINY_ID,
      );
    expect(has(base)).toBe(false);
    const poor = enemyTurn(base, 'movement');
    st(poor).fate = 0;
    expect(has(poor)).toBe(false);
    const near = enemyTurn(base, 'movement');
    placeUnit(scenario, near, DRYADS, 30, 18);
    expect(unitDistance(scenario, near.units[ACOLYTES]!, near.units[DRYADS]!)).toBeLessThan(6);
    expect(has(near)).toBe(false);
  });

  it('Fuel for the Flames: 1 fate point if the target is destroyed this turn (I529)', () => {
    const { scenario, engine, fresh, ctxOf, enemyTurn } = setup();
    const s = fresh([FATESKIMMER, ACOLYTES, DRYADS]);
    placeUnit(scenario, s, FATESKIMMER, 30, 10);
    placeUnit(scenario, s, ACOLYTES, 30, 16);
    placeUnit(scenario, s, DRYADS, 30, 44);
    const option = optionOf(engine, s, FATESKIMMER, FUEL_FOR_THE_FLAMES_ID);
    expect(option?.t === 'ability' ? option.targets : []).toEqual(
      expect.arrayContaining([ACOLYTES, FATESKIMMER]),
    );
    const used = engine.apply(s, {
      t: 'ability',
      unit: FATESKIMMER,
      abilityId: FUEL_FOR_THE_FLAMES_ID,
      target: ACOLYTES,
    }).state;
    expect(st(used).fuel).toEqual({ turn: 4, unit: ACOLYTES });
    expect(optionOf(engine, used, FATESKIMMER, FUEL_FOR_THE_FLAMES_ID)).toBeUndefined();
    const ctx = ctxOf(used);
    destroyUnit(ctx, used.units[ACOLYTES]!, 'test');
    EXT.afterAction!(ctx, 0);
    expect(fatePoints(used, 0)).toBe(1);
    expect(st(used).fuel).toBeUndefined();
    // In a later turn: nothing, and it lapses.
    const later = editable(used);
    st(later).fuel = { turn: 4, unit: TZAANGORS };
    later.turnIndex = 1;
    const ctx2 = ctxOf(later);
    later.units[TZAANGORS]!.status = 'battlefield';
    destroyUnit(ctx2, later.units[TZAANGORS]!, 'test');
    EXT.afterAction!(ctx2, 0);
    expect(fatePoints(later, 0)).toBe(1);
    expect(st(later).fuel).toBeUndefined();
    // In the opponent's hero phase, as a reaction once they have finished it.
    expect(EXT.endOfPhaseOptions!(scenario, enemyTurn(s, 'hero'), 0)).toContainEqual(
      expect.objectContaining({ abilityId: FUEL_FOR_THE_FLAMES_ID, unit: FATESKIMMER }),
    );
  });

  it('Spread the Inferno: Companion weapons wholly within 12" of the Fateskimmer have Crit (2 Hits) (I530)', () => {
    const { scenario, fresh, ctxOf } = setup();
    const s = fresh([FATESKIMMER, CHARIOT, DRYADS]);
    placeUnit(scenario, s, FATESKIMMER, 30, 10);
    placeUnit(scenario, s, CHARIOT, 30, 17);
    placeUnit(scenario, s, DRYADS, 30, 44);
    EXT.afterAction!(ctxOf(s), 0);
    const eff = effectsOnUnit(s, FATESKIMMER).find((e) => e.id === SPREAD_THE_INFERNO_ID)!;
    expect(eff).toBeDefined();
    const def = getAbility(SPREAD_THE_INFERNO_ID)!;
    const weaponOf = (state: GameState, id: UnitId, companion: boolean) => {
      const unit = state.units[id]!;
      const w = profileOf(scenario, unit).weapons.find(
        (x) => x.abilities.some((a) => a.t === 'companion') === companion,
      )!;
      return def.effectWeaponFor!(eff, unit, w, scenario, state);
    };
    const crit = (w: { abilities: { t: string }[] }) =>
      w.abilities.some((a) => a.t === 'crit2Hits');
    expect(crit(weaponOf(s, CHARIOT, true))).toBe(true);
    expect(weaponOf(s, CHARIOT, true).abilityText).toContain('Crit (2 Hits)');
    expect(crit(weaponOf(s, FATESKIMMER, true))).toBe(true);
    // Not other weapons, nor the enemy's, nor out of range.
    expect(crit(weaponOf(s, CHARIOT, false))).toBe(false);
    const dryadWeapon = profileOf(scenario, s.units[DRYADS]!).weapons[0]!;
    expect(def.effectWeaponFor!(eff, s.units[DRYADS]!, dryadWeapon, scenario, s)).toBe(dryadWeapon);
    const far = editable(s);
    placeUnit(scenario, far, CHARIOT, 30, 30);
    expect(crit(weaponOf(far, CHARIOT, true))).toBe(false);
  });

  it('Fiery Death From Above: a D3 after charging; 1 fate point on a 1, else mortal damage and a Retreat (I531)', () => {
    const { scenario, engine, fresh, enemyTurn } = setup();
    const s = fresh([CHARIOT, DRYADS], 'charge', 0);
    placeUnit(scenario, s, CHARIOT, 30, 20);
    placeUnit(scenario, s, DRYADS, 30, 20);
    // Within 1": set the Dryads just in front.
    for (let d = 0; d < 10; d += 0.1) {
      placeUnit(scenario, s, DRYADS, 30, 20 + d);
      if (unitDistance(scenario, s.units[CHARIOT]!, s.units[DRYADS]!) >= 0.5) break;
    }
    expect(optionOf(engine, s, CHARIOT, FIERY_DEATH_ID)).toBeUndefined();
    s.units[CHARIOT]!.charged = true;
    const option = optionOf(engine, s, CHARIOT, FIERY_DEATH_ID);
    expect(option?.t === 'ability' ? option.targets : []).toEqual([DRYADS]);
    const action = {
      t: 'ability',
      unit: CHARIOT,
      abilityId: FIERY_DEATH_ID,
      target: DRYADS,
    } as const;
    const rollOf = (r: StepResult) => {
      const e = r.events.find((x) => x.t === 'roll' && x.label === 'Fiery Death From Above');
      return e?.t === 'roll' ? e.dice[0]! : 0;
    };
    const one = applyUntil(engine, s, action, (r) => rollOf(r) === 1);
    expect(fatePoints(one.state, 0)).toBe(1);
    expect(one.state.units[DRYADS]!.damage).toBe(0);
    expect(one.state.players[0].usedOncePerTurn).toContain(FIERY_DEATH_ID);
    const three = applyUntil(
      engine,
      s,
      action,
      (r) => rollOf(r) === 3 && r.events.every((e) => e.t !== 'roll' || e.label !== 'Ward'),
    );
    expect(three.events).toContainEqual(
      expect.objectContaining({ t: 'damage', unit: DRYADS, amount: 3 }),
    );
    expect(top(three.state)).toMatchObject({ t: 'packChoice', key: 'fiery-death-from-above' });
    const retreat = engine.apply(three.state, { t: 'choose', value: 'retreat' }).state;
    expect(top(retreat)).toMatchObject({ t: 'place', unit: CHARIOT, reason: 'retreat' });
    expect(unitGrants(scenario, retreat, retreat.units[CHARIOT]!).noRetreatDamage).toBe(true);
    // In the opponent's charge phase, as a reaction once they have finished it.
    const theirs = enemyTurn(s, 'charge');
    expect(EXT.endOfPhaseOptions!(scenario, theirs, 0)).toContainEqual(
      expect.objectContaining({ abilityId: FIERY_DEATH_ID, unit: CHARIOT, targets: [DRYADS] }),
    );
  });

  it('Imperilling Slashes: after charging, -1 to save rolls for an enemy unit in combat for the turn (I532)', () => {
    const { scenario, engine, fresh } = setup();
    const s = fresh([SCREAMERS, DRYADS], 'charge');
    placeUnit(scenario, s, SCREAMERS, 30, 20);
    placeUnit(scenario, s, DRYADS, 30, 24);
    expect(optionOf(engine, s, SCREAMERS, IMPERILLING_SLASHES_ID)).toBeUndefined();
    s.units[SCREAMERS]!.charged = true;
    const option = optionOf(engine, s, SCREAMERS, IMPERILLING_SLASHES_ID);
    expect(option?.t === 'ability' ? option.targets : []).toEqual([DRYADS]);
    const r = engine.apply(s, {
      t: 'ability',
      unit: SCREAMERS,
      abilityId: IMPERILLING_SLASHES_ID,
      target: DRYADS,
    });
    const eff = r.state.effects!.find((e) => e.id === IMPERILLING_SLASHES_ID)!;
    expect(eff).toMatchObject({ targetUnit: DRYADS, expires: 'turn' });
    const screamers = r.state.units[SCREAMERS]!;
    const weapon = profileOf(scenario, screamers).weapons[0]!;
    const mods = abilityAttackModifiers(scenario, r.state, {
      attacker: screamers,
      target: r.state.units[DRYADS]!,
      weapon,
      mode: 'shoot',
    }).filter((m) => m.source === 'Imperilling Slashes');
    expect(mods).toEqual([{ stat: 'save', value: -1, source: 'Imperilling Slashes' }]);
    expect(optionOf(engine, r.state, SCREAMERS, IMPERILLING_SLASHES_ID)).toBeUndefined();
    expect(notes(r).some((n) => n.startsWith('Imperilling Slashes'))).toBe(true);
  });
});
