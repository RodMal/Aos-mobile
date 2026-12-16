import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { FACTIONS } from '../../data/catalog.js';
import { OGOR_MAWTRIBES_LVO_2026, SERAPHON_SUNCLAW_STARHOST } from '../../data/lists.js';
import {
  castingBonusOf,
  effectsOnUnit,
  getAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { usedWeapon, weaponCarriers } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { npcDeployPlacement } from '../../engine/deployment.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { terrainFeatures, whollyWithinFeature } from '../../engine/overgrowth.js';
import {
  currentPlacement,
  formPlacement,
  inCombat,
  modelFootprint,
  profileOf,
  shiftPlacement,
  unitDistance,
  unitFootprints,
  unitWhollyWithin,
} from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { Action, GameEvent, PackChoiceFrame, UnitState } from '../../engine/types.js';
import { footprintOuterRadius } from '../../geom/index.js';
import { unitWhollyOutsideFriendlyTerritory } from '../core/tactics/shared.js';
import {
  COOL_TEMPERS_ID,
  EVERWINTERS_IRE_ID,
  FEROCIOUS_SABREFANGS_ID,
  FRENZIED_HUNTERS_ID,
  FROM_THE_DEPTHS_ID,
  HUSKARD_BATTLE_DAMAGED_ID,
  OGOR_MAWTRIBES_EXTENSION as EXT,
  OGOR_MAWTRIBES_NPC,
  REDD_BATTLE_DAMAGED_ID,
  SON_OF_THE_HUNGERING_ONE_ID,
  THE_MAW_OPENS_ID,
  THROUGH_THE_FROSTS_ID,
  TROGLODYTIC_LURKERS_ID,
  WALL_OF_MEAT_ID,
  coolTempersUnit,
  depthsTargets,
  ireBonus,
  lurkingUnits,
  mawOpens,
  sabrefangCount,
  sabrefangTargets,
} from './ogorMawtribes.js';

const REDD = 'Redd the Maw, High Slaughtermaster';
const HUSKARD = 'Huskard on Thundertusk (Scourge of Aqshy)';
const HUNTERS = 'Hunters with Sabrefangs';

function setup() {
  const scenario = createScenario([OGOR_MAWTRIBES_LVO_2026, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    s.stack = [];
    s.active = 0;
    s.phase = 'hero';
    s.players[0].rageDice = 0;
    s.players[1].rageDice = 0;
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const named = (s: GameState, name: string, nth = 0) =>
    Object.values(s.units).filter((u) => u.owner === 0 && u.name === name)[nth]!;
  const foe = (s: GameState, name: string, nth = 0) =>
    Object.values(s.units).filter((u) => u.owner === 1 && u.name === name)[nth]!;
  const radius = (u: UnitState) => footprintOuterRadius(modelFootprint(scenario, u, 0));
  const gapFor = (a: UnitState, b: UnitState) => radius(a) + radius(b) + 0.5;
  /** Pops the top question and answers it with `ids`. */
  const answer = (ctx: Ctx, key: string, ids: string[]): PackChoiceFrame => {
    const frame = ctx.s.stack.pop();
    expect(frame).toMatchObject({ t: 'packChoice', key });
    EXT.onChoice!(ctx, frame as PackChoiceFrame, ids);
    return frame as PackChoiceFrame;
  };
  return { scenario, engine, fresh, ctxOf, named, foe, gapFor, answer };
}

const OM6_IDS = [
  REDD_BATTLE_DAMAGED_ID,
  SON_OF_THE_HUNGERING_ONE_ID,
  FROM_THE_DEPTHS_ID,
  THE_MAW_OPENS_ID,
  WALL_OF_MEAT_ID,
  TROGLODYTIC_LURKERS_ID,
  FRENZIED_HUNTERS_ID,
  HUSKARD_BATTLE_DAMAGED_ID,
  EVERWINTERS_IRE_ID,
  COOL_TEMPERS_ID,
  THROUGH_THE_FROSTS_ID,
  FEROCIOUS_SABREFANGS_ID,
];

describe('Ogor Mawtribes OM6 abilities match the data', () => {
  it('registers each warscroll ability with its BSData id and name', () => {
    const faction = FACTIONS['ogor-mawtribes']!;
    const names = new Map<string, string>();
    for (const ws of faction.warscrolls) for (const a of ws.abilities) names.set(a.id, a.name);
    expect(OM6_IDS).toHaveLength(12);
    for (const id of OM6_IDS) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });
});

describe('Ogor Mawtribes warscrolls of the built-in list (OM6)', () => {
  it(`Battle Damaged (${REDD_BATTLE_DAMAGED_ID}): Redd's Acolytes and Gorger are Attacks 5 at 10+ damage`, () => {
    const { scenario, fresh, named } = setup();
    const s = fresh();
    const redd = named(s, REDD);
    const w = profileOf(scenario, redd).weapons.find((x) => x.name.startsWith('Mawseeker'))!;
    expect(usedWeapon(scenario, s, redd, w).attacks).toEqual(w.attacks);
    s.units[redd.id]!.damage = 10;
    expect(usedWeapon(scenario, s, redd, w).attacks).toEqual({ n: 0, sides: 0, plus: 5 });
  });

  it(`Battle Damaged (${HUSKARD_BATTLE_DAMAGED_ID}): the Thundertusk's Colossal Tusks are Attacks 2 at 10+ damage`, () => {
    const { scenario, fresh, named } = setup();
    const s = fresh();
    const huskard = named(s, HUSKARD);
    const w = profileOf(scenario, huskard).weapons.find((x) => x.name.includes('Tusks'))!;
    expect(usedWeapon(scenario, s, huskard, w).attacks).toEqual(w.attacks);
    s.units[huskard.id]!.damage = 10;
    expect(usedWeapon(scenario, s, huskard, w).attacks).toEqual({ n: 0, sides: 0, plus: 2 });
  });

  it(`Son of the Hungering One (${SON_OF_THE_HUNGERING_ONE_ID}): Ward 6+ for Ogor Infantry, 5+ for Mawseekers, wholly within 12"`, () => {
    const { scenario, fresh, named } = setup();
    const s = fresh();
    const redd = named(s, REDD);
    const glut = named(s, 'Gluttons');
    const gorger = named(s, 'Gorger Mawpack');
    const huskard = named(s, HUSKARD);
    keepOnly(s, [redd.id, glut.id, gorger.id, huskard.id]);
    placeUnit(scenario, s, redd.id, 30, 22);
    placeUnit(scenario, s, glut.id, 30, 14);
    placeUnit(scenario, s, gorger.id, 36, 22);
    placeUnit(scenario, s, huskard.id, 22, 26);
    expect(unitWhollyWithin(scenario, redd, glut, 12)).toBe(true);
    expect(unitGrants(scenario, s, glut).ward).toBe(6);
    // The Gorger Mawpack (Mawseekers, Ward 6+ of its own) gets Ward 5+.
    expect(unitGrants(scenario, s, gorger).ward).toBe(5);
    // Not Infantry: no ward from Redd.
    expect(unitGrants(scenario, s, huskard).ward).toBeUndefined();
    // Out of range: no ward.
    placeUnit(scenario, s, glut.id, 30, 2);
    expect(unitWhollyWithin(scenario, redd, glut, 12)).toBe(false);
    expect(unitGrants(scenario, s, glut).ward).toBeUndefined();
  });

  it(`From the Depths of the Cauldron (${FROM_THE_DEPTHS_ID}): 1 CP, a non-Hero unit uses Eat 'Em Alive at once`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, gapFor, answer } = setup();
    const s = fresh();
    const redd = named(s, REDD);
    const glut = named(s, 'Gluttons');
    const huskard = named(s, HUSKARD);
    const enemy = foe(s, 'Saurus Warriors');
    keepOnly(s, [redd.id, glut.id, huskard.id, enemy.id]);
    placeUnit(scenario, s, redd.id, 30, 30);
    placeUnit(scenario, s, glut.id, 30, 20);
    placeUnit(scenario, s, huskard.id, 20, 30);
    placeUnit(scenario, s, enemy.id, 30, 20 - gapFor(glut, enemy) - 0.5);
    expect(inCombat(scenario, s, glut)).toBe(true);
    s.players[0].cp = 3;
    // Heroes are not targets.
    expect(depthsTargets(scenario, s, redd).map((u) => u.id)).toEqual([glut.id]);
    const option = engine
      .unitOptions(s, redd.id)
      .find((o) => o.t === 'ability' && o.abilityId === FROM_THE_DEPTHS_ID);
    expect(option).toMatchObject({ targets: [glut.id] });
    const r = engine.apply(s, {
      t: 'ability',
      unit: redd.id,
      abilityId: FROM_THE_DEPTHS_ID,
      target: glut.id,
    });
    const t = editable(r.state);
    expect(t.players[0].cp).toBe(2);
    expect(r.events.some((e) => e.t === 'command' && e.command === 'fromTheDepths')).toBe(true);
    const events: GameEvent[] = [];
    const ctx = ctxOf(t, events);
    answer(ctx, 'ogorEatTarget', [enemy.id]);
    expect(events.some((e) => e.t === 'damage' && e.unit === enemy.id)).toBe(true);
    answer(ctx, 'ogorEatMeal', ['raw']);
    // No end-of-turn question follows, and the unit can still eat at the end of the turn.
    expect(t.stack).toEqual([]);
    const st = t.players[0].ext!['ogor-mawtribes'] as { eaten?: string[]; ateEver?: string[] };
    expect(st.eaten ?? []).not.toContain(glut.id);
    expect(st.ateEver).toContain(glut.id);
    // A command is used once per phase.
    expect(
      engine
        .unitOptions(t, redd.id)
        .some((o) => o.t === 'ability' && o.abilityId === FROM_THE_DEPTHS_ID),
    ).toBe(false);
  });

  it(`The Maw Opens (${THE_MAW_OPENS_ID}): mortal damage and Heal in combat, else a D3+3" move no further from the enemy`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, gapFor } = setup();
    const spell = getAbility(THE_MAW_OPENS_ID)!;
    expect(spell).toMatchObject({ kind: 'spell', castingValue: 7 });
    expect(spell.target).toMatchObject({ side: 'friendly', range: 12, whollyWithin: true });
    const s = fresh();
    const redd = named(s, REDD);
    const glut = named(s, 'Gluttons');
    const gorger = named(s, 'Gorger Mawpack');
    const e1 = foe(s, 'Saurus Warriors');
    const e2 = foe(s, 'Kroxigor');
    keepOnly(s, [redd.id, glut.id, gorger.id, e1.id, e2.id]);
    placeUnit(scenario, s, redd.id, 30, 30);
    placeUnit(scenario, s, gorger.id, 30, 20);
    placeUnit(scenario, s, e1.id, 30, 20 - gapFor(gorger, e1) - 0.5);
    placeUnit(scenario, s, glut.id, 10, 36);
    placeUnit(scenario, s, e2.id, 50, 40);
    // Mawseekers in combat: 3 mortal damage on each enemy in combat, then Heal (3).
    s.units[gorger.id]!.damage = 3;
    const events: GameEvent[] = [];
    mawOpens(ctxOf(s, events), redd, s.units[gorger.id]!);
    expect(events.filter((e) => e.t === 'damage' && e.unit === e1.id).length).toBe(1);
    expect(events.find((e) => e.t === 'damage')).toMatchObject({ source: 'The Maw Opens' });
    expect(s.units[gorger.id]!.damage).toBe(0);
    // Not in combat: a D3+3" move that cannot end in combat or further from the nearest enemy.
    const ev2: GameEvent[] = [];
    mawOpens(ctxOf(s, ev2), redd, s.units[glut.id]!);
    const roll = ev2.find((e) => e.t === 'roll')!;
    expect(roll.t === 'roll' && roll.label).toBe('The Maw Opens');
    const top = s.stack.at(-1)!;
    expect(top).toMatchObject({ t: 'place', unit: glut.id, reason: 'normal', extraMove: true });
    expect(top.t === 'place' && top.noFurtherFrom?.unit).toBe(e1.id);
    expect(top.t === 'place' && top.allowance).toBeGreaterThanOrEqual(4);
    const unit = s.units[glut.id]!;
    const away = shiftPlacement(currentPlacement(unit), -3, 0);
    expect(engine.checkPlacement(s, away).map((v) => v.code)).toContain('TOO_FAR');
    const toward = shiftPlacement(currentPlacement(unit), 3, 0);
    expect(engine.checkPlacement(s, toward)).toEqual([]);
    // The NPC moves it toward the enemy.
    const npc = OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0);
    expect(npc?.t).toBe('place');
    if (npc?.t !== 'place') return;
    const after = engine.apply(s, npc).state;
    expect(unitDistance(scenario, after.units[glut.id]!, e1)).toBeLessThan(
      unitDistance(scenario, unit, e1),
    );
  });

  it(`Wall of Meat (${WALL_OF_MEAT_ID}): +1 to save rolls unless the unit charged this turn`, () => {
    const { scenario, fresh, named } = setup();
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const def = getAbility(WALL_OF_MEAT_ID)!;
    const mods = () =>
      def.defenceModifiers!(s.units[glut.id]!, {} as never, scenario, s).filter(
        (m) => m.source === 'Wall of Meat',
      );
    expect(mods()).toEqual([{ stat: 'save', value: 1, source: 'Wall of Meat' }]);
    s.units[glut.id]!.charged = true;
    expect(mods()).toEqual([]);
  });

  function deployLurking() {
    const base = setup();
    const { scenario, engine } = base;
    let s = engine.newGame(5, { deploy: true });
    let lurked = 0;
    for (let i = 0; i < 300; i++) {
      const d = engine.decision(s);
      if (!d || d.kind !== 'place' || d.reason !== 'deploy') break;
      const unit = s.units[d.unit]!;
      let action: Action;
      if (
        unit.owner === 0 &&
        d.canAmbush &&
        d.ambushAbilityId === TROGLODYTIC_LURKERS_ID &&
        lurked === 0
      ) {
        expect(unit.name).toBe('Gorger Mawpack');
        action = { t: 'ability', unit: d.unit, abilityId: TROGLODYTIC_LURKERS_ID };
        lurked++;
      } else {
        action = { t: 'place', placement: npcDeployPlacement(scenario, s, unit)! };
      }
      s = engine.apply(s, action).state;
    }
    return { ...base, s, lurked };
  }

  it(`Troglodytic Lurkers (${TROGLODYTIC_LURKERS_ID}): a Gorger Mawpack is set up in reserve lurking on the fringes`, () => {
    const { s, scenario, lurked } = deployLurking();
    expect(lurked).toBe(1);
    const lurking = lurkingUnits(scenario, s, 0);
    expect(lurking.map((u) => u.name)).toEqual(['Gorger Mawpack']);
    expect(lurking[0]).toMatchObject({ status: 'reserve', inAmbush: true });
  });

  it(`Frenzied Hunters (${FRENZIED_HUNTERS_ID}): set up wholly within 9" of an edge, more than 9" from enemies`, () => {
    const { s, engine, scenario, ctxOf, answer } = deployLurking();
    const gorger = lurkingUnits(scenario, s, 0)[0]!;
    const t = editable(s);
    t.stack = [];
    t.phase = 'movement';
    t.active = 0;
    t.round = 2;
    const ctx = ctxOf(t);
    EXT.startOfPhase!(ctx, 0);
    expect(t.stack.at(-1)).toMatchObject({ key: 'ogorFrenziedHunters', defaults: [gorger.id] });
    answer(ctx, 'ogorFrenziedHunters', [gorger.id]);
    expect(t.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: gorger.id,
      reason: 'relocate',
      relocate: { kind: 'edge', reach: 9 },
    });
    // In the middle of the battlefield: refused.
    const { width, height } = scenario.battlefield;
    const middle = formPlacement(scenario, t.units[gorger.id]!, { x: width / 2, y: height / 2 }, 0);
    expect(engine.checkPlacement(t, middle).length).toBeGreaterThan(0);
    const u = engine.apply(t, chooseAction(engine, t)).state;
    const placed = u.units[gorger.id]!;
    expect(placed.status).toBe('battlefield');
    expect(placed.setUpThisTurn).toBe(true);
    for (const e of Object.values(u.units)) {
      if (e.owner !== 1 || e.status !== 'battlefield') continue;
      expect(unitDistance(scenario, placed, e)).toBeGreaterThan(9);
    }
    // In the first battle round the default is to keep lurking.
    const r1 = editable(s);
    r1.stack = [];
    r1.phase = 'movement';
    r1.active = 0;
    r1.round = 1;
    EXT.startOfPhase!(ctxOf(r1), 0);
    expect(r1.stack.at(-1)).toMatchObject({ key: 'ogorFrenziedHunters', defaults: [] });
  });

  it(`Everwinter's Ire (${EVERWINTERS_IRE_ID}): +1 or +2 to chanting rolls from the fury levels, for the turn`, () => {
    const { scenario, fresh, ctxOf, named } = setup();
    const s = fresh();
    const huskard = named(s, HUSKARD);
    // The first turn of the game has used it already: start afresh.
    s.effects = (s.effects ?? []).filter((e) => e.id !== EVERWINTERS_IRE_ID);
    s.players[0].usedOncePerTurn = [];
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 2;
    expect(ireBonus(s, 0)).toBe(1);
    s.players[1].furyLevel = 0;
    expect(ireBonus(s, 0)).toBe(2);
    s.players[1].furyLevel = 4;
    expect(ireBonus(s, 0)).toBe(0);
    s.players[1].furyLevel = 1;
    const base = castingBonusOf(scenario, s, huskard);
    expect(base).toBe(0);
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(effectsOnUnit(s, huskard.id).some((e) => e.id === EVERWINTERS_IRE_ID)).toBe(true);
    expect(castingBonusOf(scenario, s, huskard)).toBe(base + 1);
    s.players[1].furyLevel = 0;
    expect(castingBonusOf(scenario, s, huskard)).toBe(base + 2);
    expect(s.players[0].usedOncePerTurn).toContain(EVERWINTERS_IRE_ID);
    // Once per turn: not added again.
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(effectsOnUnit(s, huskard.id).filter((e) => e.id === EVERWINTERS_IRE_ID)).toHaveLength(1);
  });

  it(`Cool Tempers (${COOL_TEMPERS_ID}): wholly outside friendly territory and not in combat, the opponent's fury falls by 1`, () => {
    const { scenario, fresh, ctxOf, named, foe } = setup();
    const s = fresh();
    const huskard = named(s, HUSKARD);
    const enemy = foe(s, 'Saurus Warriors');
    keepOnly(s, [huskard.id, enemy.id]);
    const { width, height } = scenario.battlefield;
    placeUnit(scenario, s, enemy.id, 4, 4);
    // A spot wholly outside friendly territory.
    let found = false;
    for (let y = 6; y < height - 6 && !found; y += 2) {
      placeUnit(scenario, s, huskard.id, width / 2, y);
      found = unitWhollyOutsideFriendlyTerritory(scenario, 0, s.units[huskard.id]!);
    }
    expect(found).toBe(true);
    s.players[1].furyLevel = 0;
    expect(coolTempersUnit(scenario, s, 0)).toBeUndefined();
    s.players[1].furyLevel = 2;
    expect(coolTempersUnit(scenario, s, 0)?.id).toBe(huskard.id);
    // Not in the opponent's turn.
    s.active = 1;
    expect(coolTempersUnit(scenario, s, 0)).toBeUndefined();
    s.active = 0;
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(s.players[1].furyLevel).toBe(1);
    expect(s.units[huskard.id]!.abilitiesUsed).toContain(COOL_TEMPERS_ID);
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(s.players[1].furyLevel).toBe(1);
    // Inside friendly territory: not used.
    s.players[0].usedOncePerTurn = [];
    let inside = false;
    for (let y = 2; y < height && !inside; y += 2) {
      placeUnit(scenario, s, huskard.id, width / 2, y);
      inside = !unitWhollyOutsideFriendlyTerritory(scenario, 0, s.units[huskard.id]!);
      if (inside && unitFootprints(scenario, s.units[huskard.id]!).length === 0) inside = false;
    }
    expect(inside).toBe(true);
    expect(coolTempersUnit(scenario, s, 0)).toBeUndefined();
  });

  it(`Through the Frosts (${THROUGH_THE_FROSTS_ID}): once, set up wholly within 3" of terrain, more than 9" from enemies`, () => {
    const { scenario, engine, fresh, ctxOf, named, answer } = setup();
    const s = fresh();
    s.round = 1;
    const hunters = named(s, HUNTERS);
    const ctx = ctxOf(s);
    EXT.startOfRound!(ctx, 0);
    const frame = s.stack.find((f) => f.t === 'packChoice' && f.key === 'ogorThroughTheFrosts');
    expect(frame).toMatchObject({ defaults: ['yes'], data: { unit: hunters.id } });
    s.stack = s.stack.filter((f) => f !== frame);
    s.stack.push(frame!);
    answer(ctx, 'ogorThroughTheFrosts', ['yes']);
    expect(s.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: hunters.id,
      reason: 'relocate',
      relocate: { kind: 'frosts', reach: 3 },
    });
    // A spot far from every terrain feature is refused; one next to a feature is legal.
    const features = terrainFeatures(scenario, s);
    const unit = s.units[hunters.id]!;
    let legal = null;
    for (const f of scenario.battlefield.terrain) {
      const [cx, cy] = f.centre;
      for (const dx of [0, 3, -3, 5, -5, 7, -7]) {
        for (const dy of [0, 3, -3, 5, -5, 7, -7]) {
          const p = formPlacement(scenario, unit, { x: cx + dx, y: cy + dy }, 0);
          if (engine.checkPlacement(s, p).length === 0) legal ??= p;
        }
      }
    }
    expect(legal).not.toBeNull();
    const placed = { ...unit, models: unit.models.map((m, i) => ({ ...m, ...legal!.models[i] })) };
    expect(
      features.some((f) => whollyWithinFeature(scenario, f, unitFootprints(scenario, placed), 3)),
    ).toBe(true);
    const after = engine.apply(s, { t: 'place', placement: legal! }).state;
    expect(after.units[hunters.id]!.setUpThisTurn).toBe(true);
    // Once per battle.
    const again = editable(after);
    again.stack = [];
    EXT.startOfRound!(ctxOf(again), 0);
    expect(again.stack.some((f) => f.t === 'packChoice' && f.key === 'ogorThroughTheFrosts')).toBe(
      false,
    );
    // Left where it is, the use is given back.
    const t = fresh();
    t.round = 1;
    const c2 = ctxOf(t);
    EXT.startOfRound!(c2, 0);
    const f2 = t.stack.find((f) => f.t === 'packChoice' && f.key === 'ogorThroughTheFrosts')!;
    t.stack = [f2];
    answer(c2, 'ogorThroughTheFrosts', ['yes']);
    const passed = editable(engine.apply(t, { t: 'pass' }).state);
    passed.stack = [];
    EXT.startOfRound!(ctxOf(passed), 0);
    expect(passed.stack.some((f) => f.t === 'packChoice' && f.key === 'ogorThroughTheFrosts')).toBe(
      true,
    );
  });

  it(`Ferocious Sabrefangs (${FEROCIOUS_SABREFANGS_ID}): 2 dice per Sabrefang on an enemy that charged, 1 mortal per 3+`, () => {
    const { scenario, fresh, ctxOf, named, foe, gapFor } = setup();
    const s = fresh();
    s.phase = 'combat';
    s.active = 1;
    const hunters = named(s, HUNTERS);
    const enemy = foe(s, 'Saurus Warriors');
    keepOnly(s, [hunters.id, enemy.id]);
    placeUnit(scenario, s, hunters.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(hunters, enemy) + 0.5);
    expect(inCombat(scenario, s, hunters)).toBe(true);
    const sabres = sabrefangCount(scenario, hunters);
    expect(sabres).toBeGreaterThan(0);
    expect(sabrefangTargets(scenario, s, hunters)).toEqual([]);
    s.units[enemy.id]!.charged = true;
    const options = EXT.startOfCombatOptions!(scenario, s, 0);
    expect(options).toContainEqual(
      expect.objectContaining({ abilityId: FEROCIOUS_SABREFANGS_ID, targets: [enemy.id] }),
    );
    const events: GameEvent[] = [];
    const before = s.units[enemy.id]!.models.filter((m) => m.alive).length;
    EXT.useAbility!(ctxOf(s, events), {
      t: 'ability',
      unit: hunters.id,
      abilityId: FEROCIOUS_SABREFANGS_ID,
      target: enemy.id,
    });
    const roll = events.find((e) => e.t === 'roll' && e.label === 'Ferocious Sabrefangs');
    expect(roll?.t === 'roll' && roll.dice.length).toBe(2 * sabres);
    const hits = roll?.t === 'roll' ? roll.dice.filter((d) => d >= 3).length : 0;
    const dmg = events.filter((e) => e.t === 'damage' && e.unit === enemy.id);
    expect(dmg.length > 0).toBe(hits > 0);
    expect(s.units[enemy.id]!.models.filter((m) => m.alive).length).toBeLessThanOrEqual(before);
    // Once per turn for the army.
    expect(sabrefangTargets(scenario, s, s.units[hunters.id]!)).toEqual([]);
  });

  it('Hunters with Sabrefangs split their weapons; a Huskard loadout keeps the Companion weapons', () => {
    const { scenario, fresh, named } = setup();
    const s = fresh();
    const hunters = named(s, HUNTERS);
    const models = profileOf(scenario, hunters).models;
    const oval = models.flatMap((m, i) => (m.base.kind === 'oval' ? [i] : []));
    const round = models.flatMap((m, i) => (m.base.kind !== 'oval' ? [i] : []));
    expect(oval.length).toBeGreaterThan(0);
    expect(round.length).toBeGreaterThan(0);
    for (const w of profileOf(scenario, hunters).weapons) {
      const carriers = [...weaponCarriers(scenario, hunters, w)!].sort((a, b) => a - b);
      expect(carriers).toEqual(w.name.startsWith('Sabrefang') ? oval : round);
    }
    // Huskard with a Chaintrap: the Ice Blast and Tusks (Companion) are still used.
    const huskard = named(s, HUSKARD);
    const byName = (n: string) =>
      weaponCarriers(
        scenario,
        huskard,
        profileOf(scenario, huskard).weapons.find((w) => w.name === n)!,
      );
    expect(byName('Ice Blast')).toBeNull();
    expect(byName("Thundertusk's Colossal Tusks")).toBeNull();
    expect([...byName('Chaintrap')!]).toEqual([0]);
    expect([...byName('Harpoon Launcher')!]).toEqual([]);
  });
});

describe('Ogor Mawtribes NPC (OM6)', () => {
  it('sends a Gorger Mawpack lurking, uses From the Depths in combat and casts The Maw Opens there', () => {
    const { scenario, engine, fresh, named, foe, gapFor } = setup();
    // Deployment: the first Gorger Mawpack offered lurks on the fringes.
    let d0 = engine.newGame(5, { deploy: true });
    let lurk: Action | null = null;
    for (let i = 0; i < 300 && !lurk; i++) {
      const d = engine.decision(d0);
      if (!d || d.kind !== 'place' || d.reason !== 'deploy') break;
      const unit = d0.units[d.unit]!;
      if (unit.owner === 0 && d.canAmbush && d.ambushAbilityId === TROGLODYTIC_LURKERS_ID) {
        lurk = OGOR_MAWTRIBES_NPC.chooseAction(engine, d0, 0);
        break;
      }
      d0 = engine.apply(d0, {
        t: 'place',
        placement: npcDeployPlacement(scenario, d0, unit)!,
      }).state;
    }
    expect(lurk).toMatchObject({ t: 'ability', abilityId: TROGLODYTIC_LURKERS_ID });
    // Hero phase: The Maw Opens on the Mawseekers in combat, then From the Depths.
    const s = fresh();
    const redd = named(s, REDD);
    const glut = named(s, 'Gluttons');
    const gorger = named(s, 'Gorger Mawpack');
    const enemy = foe(s, 'Saurus Warriors');
    const enemy2 = foe(s, 'Kroxigor');
    keepOnly(s, [redd.id, glut.id, gorger.id, enemy.id, enemy2.id]);
    placeUnit(scenario, s, redd.id, 30, 30);
    placeUnit(scenario, s, gorger.id, 36, 22);
    placeUnit(scenario, s, glut.id, 24, 22);
    placeUnit(scenario, s, enemy.id, 24, 22 - gapFor(glut, enemy) - 0.5);
    placeUnit(scenario, s, enemy2.id, 36, 22 - gapFor(gorger, enemy2) - 0.5);
    s.players[0].cp = 3;
    const cast = OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0);
    expect(cast).toEqual({
      t: 'ability',
      unit: redd.id,
      abilityId: THE_MAW_OPENS_ID,
      target: gorger.id,
    });
    s.players[0].spellsAttempted = [THE_MAW_OPENS_ID];
    s.units[redd.id]!.castsUsed = 2;
    const depths = OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0);
    expect(depths).toMatchObject({ t: 'ability', unit: redd.id, abilityId: FROM_THE_DEPTHS_ID });
    // Ferocious Sabrefangs is one of the reactions it answers.
    expect(getAbility(FEROCIOUS_SABREFANGS_ID)).toBeDefined();
  });
});
