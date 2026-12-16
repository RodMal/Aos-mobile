/** The Beastclaw units of OM6d: Beastriders, Mournfangs, Frost Sabres, Hunters and Mantrappers. */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { nearTargetPlacement } from '../../ai/replacement.js';
import {
  controlScoreCap,
  hasEffectiveKeyword,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { endOfPhaseAbilities, startOfCombatAbilities } from '../../engine/anyPhase.js';
import { weaponMods } from '../../engine/combat.js';
import { destroyUnit } from '../../engine/damage.js';
import { npcDeployPlacement } from '../../engine/deployment.js';
import type { GameState } from '../../engine/index.js';
import { inCombat, profileOf, unitWhollyWithin } from '../../engine/query.js';
import { editable, placeUnit } from '../../engine/test-helpers.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type { Action, GameEvent, PackChoiceFrame } from '../../engine/types.js';
import {
  OGOR_BEASTCLAW_TEST,
  SYLVANETH_TEST,
  firstDie,
  gutSetup,
  mortalOn,
} from './ogorMawtribesGutbusters.fixtures.js';
import {
  ALPHA_CAVALRY_ID,
  BEAST_ID,
  BOUNDING_LEAPS_ID,
  BULL_CHARGE_ID,
  CHILLING_ONSLAUGHT_ID,
  HUNTERS_OF_THE_FROZEN_WILDS_ID,
  JUST_A_LITTLE_CLOSER_ID,
  ACCOMPLICES_ID,
  MASTERS_OF_AMBUSH_ID,
  OGOR_MAWTRIBES_EXTENSION as EXT,
  PLOUGH_THE_ICEPATH_ID,
  SABRES_GUTLESS_ID,
  STONEHORN_AVALANCHE_ID,
  THE_HUNT_IS_ON_ID,
  TRAPPED_ID,
  accomplicesHome,
  accomplicesOn,
  avalancheTargets,
  closerTargets,
  frozenWildsHidden,
  mastersPartners,
  outflankingHunters,
  ploughTargets,
  trappedTargets,
} from './ogorMawtribes.js';

const setup = () => gutSetup(OGOR_BEASTCLAW_TEST);

describe('Ogor Mawtribes Beastclaw units (OM6d)', () => {
  it(`Stonehorn Avalanche (${STONEHORN_AVALANCHE_ID}): on a 3+, 3 mortal damage on a unit, 6 on faction terrain`, () => {
    const foes = { ...SYLVANETH_TEST, factionTerrain: 'Awakened Wyldwood' };
    const { scenario, engine, fresh, named, foe, gapFor, only, option } = gutSetup(
      OGOR_BEASTCLAW_TEST,
      foes,
    );
    const s0 = fresh();
    s0.phase = 'charge';
    const riders = named(s0, 'Stonehorn Beastriders');
    const dryads = foe(s0, 'Dryads');
    const wood = Object.values(s0.units).find(
      (u) => u.owner === 1 && u.name === 'Awakened Wyldwood',
    )!;
    only(s0, [riders, dryads]);
    placeUnit(scenario, s0, riders.id, 30, 30);
    placeUnit(scenario, s0, dryads.id, 30, 30 + gapFor(riders, dryads));
    placeUnit(scenario, s0, wood.id, 60, 50);
    expect(option(s0, riders, STONEHORN_AVALANCHE_ID)).toBeUndefined();
    s0.units[riders.id]!.charged = true;
    expect(avalancheTargets(scenario, s0, s0.units[riders.id]!).map((u) => u.id)).toEqual([
      dryads.id,
    ]);
    // In the opponent's charge phase too, once they have finished it.
    const theirs = editable(s0);
    theirs.active = 1;
    expect(endOfPhaseAbilities(scenario, theirs, 0)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ abilityId: STONEHORN_AVALANCHE_ID, unit: riders.id }),
      ]),
    );
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const r = engine.apply(editable({ ...s0, rng }), {
        t: 'ability',
        unit: riders.id,
        abilityId: STONEHORN_AVALANCHE_ID,
        target: dryads.id,
      });
      const hit = firstDie(r.events) >= 3;
      expect(mortalOn(r.state, r.events, dryads.id)).toBe(hit ? 3 : 0);
      seen.add(hit);
      expect(option(r.state, r.state.units[riders.id]!, STONEHORN_AVALANCHE_ID)).toBeUndefined();
    }
    expect(seen.size).toBe(2);
    // An enemy faction terrain feature within its combat range: 6 mortal damage.
    const t0 = editable(s0);
    placeUnit(scenario, t0, dryads.id, 60, 60);
    const w = t0.units[wood.id]!.models[0]!;
    // Step the Beastriders toward the feature until it is within their combat range.
    let dy = 20;
    for (; dy > 0; dy -= 0.5) {
      placeUnit(scenario, t0, riders.id, w.x, w.y - dy);
      if (avalancheTargets(scenario, t0, t0.units[riders.id]!).some((u) => u.id === wood.id)) break;
    }
    expect(dy).toBeGreaterThan(0);
    for (let rng = 1; rng < 30; rng++) {
      const r = engine.apply(editable({ ...t0, rng }), {
        t: 'ability',
        unit: riders.id,
        abilityId: STONEHORN_AVALANCHE_ID,
        target: wood.id,
      });
      if (firstDie(r.events) < 3) continue;
      expect(mortalOn(r.state, r.events, wood.id)).toBe(6);
      return;
    }
    throw new Error('no 3+');
  });

  it(`Plough the Icepath (${PLOUGH_THE_ICEPATH_ID}): an Infantry unit is carried and set up again wholly within 6"`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, only } = setup();
    const s0 = fresh();
    s0.phase = 'movement';
    const tusk = named(s0, 'Thundertusk Beastriders');
    const gnoblars = named(s0, 'Gnoblars');
    const yhetees = named(s0, 'Icefall Yhetees');
    const durthu = foe(s0, 'Spirit of Durthu');
    only(s0, [tusk, gnoblars, yhetees, durthu]);
    placeUnit(scenario, s0, tusk.id, 20, 20);
    placeUnit(scenario, s0, yhetees.id, 20, 15);
    placeUnit(scenario, s0, gnoblars.id, 40, 40);
    placeUnit(scenario, s0, durthu.id, 55, 50);
    expect(ploughTargets(scenario, s0, tusk).map((u) => u.id)).toEqual([yhetees.id]);
    let t = engine.apply(s0, { t: 'move', unit: tusk.id, kind: 'normal' }).state;
    // Not asked yet: the Thundertusk moves first.
    expect(t.stack.at(-1)).toMatchObject({ t: 'place', unit: tusk.id });
    const tu = t.units[tusk.id]!;
    t = engine.apply(t, {
      t: 'place',
      placement: { unit: tusk.id, models: tu.models.map((m, i) => ({ i, ...m, y: m.y + 8 })) },
    }).state;
    const ask = t.stack.at(-1)!;
    expect(ask).toMatchObject({ t: 'packChoice', key: 'ogorPloughTheIcepath' });
    expect((ask as PackChoiceFrame).defaults).toEqual([yhetees.id]);
    const before = editable(t);
    t = engine.apply(t, { t: 'choose', value: yhetees.id }).state;
    expect(t.units[yhetees.id]!.status).toBe('reserve');
    expect(engine.decision(t)).toMatchObject({ kind: 'place', unit: yhetees.id });
    const by = nearTargetPlacement(engine, t, t.units[yhetees.id]!, t.units[tusk.id]!, 6)!;
    t = engine.apply(t, { t: 'place', placement: by }).state;
    const y = t.units[yhetees.id]!;
    expect(y.status).toBe('battlefield');
    expect(unitWhollyWithin(scenario, t.units[tusk.id]!, y, 6)).toBe(true);
    expect(inCombat(scenario, t, y)).toBe(false);
    expect(unitGrants(scenario, t, y).cannotCharge).toBe(true);
    // Once per turn (army): the next Thundertusk move is not asked.
    expect(t.stack.some((f) => f.t === 'packChoice')).toBe(false);
    // A unit that cannot be set up again is slain.
    const ctx = ctxOf(before);
    const frame = before.stack.pop() as PackChoiceFrame;
    EXT.onChoice!(ctx, frame, [yhetees.id]);
    expect(before.stack.at(-1)).toMatchObject({ t: 'place', unit: yhetees.id });
    before.stack.pop();
    EXT.afterActionChoices!(ctx, 0);
    expect(before.units[yhetees.id]!.status).toBe('destroyed');
  });

  it(`Chilling Onslaught (${CHILLING_ONSLAUGHT_ID}): after a charge, on a 4+ -1 to hit for the target`, () => {
    const { scenario, fresh, ctxOf, named, foe, gapFor, only } = setup();
    const s0 = fresh();
    s0.phase = 'combat';
    const tusk = named(s0, 'Thundertusk Beastriders');
    const durthu = foe(s0, 'Spirit of Durthu');
    only(s0, [tusk, durthu]);
    placeUnit(scenario, s0, tusk.id, 30, 30);
    placeUnit(scenario, s0, durthu.id, 30, 30 + gapFor(tusk, durthu));
    const offered = (s: GameState) =>
      startOfCombatAbilities(scenario, s, 0).find((o) => o.abilityId === CHILLING_ONSLAUGHT_ID);
    expect(offered(s0)).toBeUndefined();
    s0.units[tusk.id]!.charged = true;
    expect(offered(s0)).toMatchObject({ unit: tusk.id, targets: [durthu.id] });
    const sword = profileOf(scenario, durthu).weapons.find((w) => w.name === 'Guardian Sword')!;
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const s = editable({ ...s0, rng });
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: tusk.id,
        abilityId: CHILLING_ONSLAUGHT_ID,
        target: durthu.id,
      });
      const chilled = firstDie(ctx.events) >= 4;
      expect(weaponMods(scenario, s, s.units[durthu.id]!, tusk, sword, 'fight').hit).toBe(
        chilled ? -1 : 0,
      );
      seen.add(chilled);
      expect(offered(s)).toBeUndefined();
    }
    expect(seen.size).toBe(2);
  });

  it(`Alpha Cavalry (${ALPHA_CAVALRY_ID}): Charge (+1 Damage) has no effect on attacks that target the Mournfangs`, () => {
    const { scenario, fresh, named, foe } = setup();
    const s = fresh();
    const mournfang = named(s, 'Mournfang Pack');
    const yhetees = named(s, 'Icefall Yhetees');
    const heralds = foe(s, "Kurnoth's Heralds");
    s.units[heralds.id]!.charged = true;
    const weapons = profileOf(scenario, heralds).weapons;
    const hunter = weapons.find((w) => w.abilities.some((a) => a.t === 'chargeDamage'))!;
    expect(hunter).toBeDefined();
    expect(weaponMods(scenario, s, heralds, yhetees, hunter, 'fight').damage).toBe(1);
    expect(weaponMods(scenario, s, heralds, mournfang, hunter, 'fight').damage).toBe(0);
  });

  it(`Hunters of the Frozen Wilds (${HUNTERS_OF_THE_FROZEN_WILDS_ID}): not visible within 3" of terrain and more than 9" from all enemies`, () => {
    const { scenario, fresh, ctxOf, named, foe, only } = setup();
    const s = fresh();
    const sabres = named(s, 'Frost Sabres');
    const durthu = foe(s, 'Spirit of Durthu');
    only(s, [sabres, durthu]);
    EXT.startOfPhase!(ctxOf(s), 0);
    const f = scenario.battlefield.terrain[0]!;
    placeUnit(scenario, s, sabres.id, f.centre[0], f.centre[1]);
    // Far from the feature on the other side of the battlefield.
    const farX = f.centre[0] < scenario.battlefield.width / 2 ? f.centre[0] + 25 : f.centre[0] - 25;
    placeUnit(scenario, s, durthu.id, farX, f.centre[1]);
    expect(frozenWildsHidden(scenario, s, s.units[sabres.id]!)).toBe(true);
    expect(isUnitVisible(scenario, s, s.units[durthu.id]!, s.units[sabres.id]!)).toBe(false);
    // An enemy within 9": visible again.
    const near = f.centre[0] < farX ? f.centre[0] + 7 : f.centre[0] - 7;
    placeUnit(scenario, s, durthu.id, near, f.centre[1]);
    expect(frozenWildsHidden(scenario, s, s.units[sabres.id]!)).toBe(false);
  });

  it(`Gutless (${SABRES_GUTLESS_ID}): Frost Sabres cannot Bull Charge`, () => {
    const { scenario, fresh, named, foe, gapFor, only, option } = setup();
    const s = fresh();
    s.phase = 'charge';
    const sabres = named(s, 'Frost Sabres');
    const mournfang = named(s, 'Mournfang Pack');
    const dryads = foe(s, 'Dryads');
    const heralds = foe(s, "Kurnoth's Heralds");
    only(s, [sabres, mournfang, dryads, heralds]);
    placeUnit(scenario, s, sabres.id, 15, 15);
    placeUnit(scenario, s, dryads.id, 15, 15 + gapFor(sabres, dryads));
    placeUnit(scenario, s, mournfang.id, 45, 15);
    placeUnit(scenario, s, heralds.id, 45, 15 + gapFor(mournfang, heralds));
    s.units[sabres.id]!.charged = true;
    s.units[mournfang.id]!.charged = true;
    expect(option(s, sabres, BULL_CHARGE_ID)).toBeUndefined();
    expect(option(s, mournfang, BULL_CHARGE_ID)).toBeDefined();
  });

  it(`Beast (${BEAST_ID}): Frost Sabres have a maximum control score of 1`, () => {
    const { scenario, fresh, ctxOf, named } = setup();
    const s = fresh();
    const sabres = named(s, 'Frost Sabres');
    EXT.startOfPhase!(ctxOf(s), 0);
    expect(controlScoreCap(s, sabres, scenario)).toBe(1);
    expect(controlScoreCap(s, named(s, 'Icefall Yhetees'), scenario)).toBe(Infinity);
  });

  it(`Bounding Leaps (${BOUNDING_LEAPS_ID}): in the enemy's combat phase, a 3" move that can end in combat`, () => {
    const { scenario, fresh, ctxOf, named, foe, only } = setup();
    const s = fresh();
    s.phase = 'combat';
    const yhetees = named(s, 'Icefall Yhetees');
    const dryads = foe(s, 'Dryads');
    only(s, [yhetees, dryads]);
    placeUnit(scenario, s, yhetees.id, 30, 30);
    placeUnit(scenario, s, dryads.id, 30, 36);
    const leaps = (st: GameState) =>
      startOfCombatAbilities(scenario, st, 0).find((o) => o.abilityId === BOUNDING_LEAPS_ID);
    expect(leaps(s)).toBeUndefined();
    s.active = 1;
    expect(leaps(s)).toMatchObject({ unit: yhetees.id });
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: yhetees.id, abilityId: BOUNDING_LEAPS_ID });
    expect(s.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: yhetees.id,
      allowance: 3,
      extraMove: true,
      throughCombat: true,
    });
    expect(leaps(s)).toBeUndefined();
  });
});

describe('Ogor Mawtribes Icebrow Hunter (OM6d)', () => {
  /** Deploys both armies; the Icebrow Hunter outflanks with its Frost Sabres. */
  function deploy() {
    const base = setup();
    const { scenario, engine } = base;
    let s = engine.newGame(5, { deploy: true });
    const offered: string[] = [];
    for (let i = 0; i < 200; i++) {
      const d = engine.decision(s);
      if (!d || d.kind !== 'place' || d.reason !== 'deploy') break;
      const unit = s.units[d.unit]!;
      let action: Action;
      if (unit.owner === 0 && d.canAmbush && d.ambushAbilityId === MASTERS_OF_AMBUSH_ID) {
        offered.push(unit.name);
        action = { t: 'ability', unit: d.unit, abilityId: MASTERS_OF_AMBUSH_ID };
        expect(mastersPartners(scenario, s, unit)).toHaveLength(2);
      } else {
        action = { t: 'place', placement: npcDeployPlacement(scenario, s, unit)! };
      }
      s = engine.apply(s, action).state;
    }
    return { ...base, s, offered };
  }

  it(`Masters of Ambush (${MASTERS_OF_AMBUSH_ID}): the Hunter and up to 2 Frost Sabres of its regiment go into reserve`, () => {
    const { s, offered, named } = deploy();
    expect(offered).toHaveLength(1);
    expect(['Icebrow Hunter', 'Frost Sabres']).toContain(offered[0]);
    const hunter = named(s, 'Icebrow Hunter');
    const regSabres = [named(s, 'Frost Sabres', 0), named(s, 'Frost Sabres', 1)];
    expect(hunter.status).toBe('reserve');
    for (const u of regSabres) expect(u.status).toBe('reserve');
    // The Mantrapper's Frost Sabres are not in the Hunter's regiment.
    expect(named(s, 'Frost Sabres', 2).status).toBe('battlefield');
    expect(outflankingHunters(s, 0).map((u) => u.id)).toEqual([hunter.id]);
  });

  it(`The Hunt Is On (${THE_HUNT_IS_ON_ID}): the Hunter by an edge, then its Frost Sabres within 12" of it`, () => {
    const { s, engine, scenario, named, ctxOf } = deploy();
    const t = editable(s);
    t.stack = [];
    t.phase = 'movement';
    t.active = 0;
    t.round = 2;
    const ctx = ctxOf(t);
    EXT.startOfPhase!(ctx, 0);
    const frame = t.stack.pop() as PackChoiceFrame;
    expect(frame).toMatchObject({ key: 'ogorTheHuntIsOn', defaults: ['yes'] });
    EXT.onChoice!(ctx, frame, ['yes']);
    expect(t.stack.map((f) => (f.t === 'place' ? f.relocate?.kind : undefined))).toEqual([
      'emerge',
      'emerge',
      'edge',
    ]);
    let u: GameState = t;
    for (let i = 0; i < 3; i++) u = engine.apply(u, chooseAction(engine, u)).state;
    const hunter = u.units[named(t, 'Icebrow Hunter').id]!;
    expect(hunter.status).toBe('battlefield');
    for (const n of [0, 1]) {
      const sabres = u.units[named(t, 'Frost Sabres', n).id]!;
      expect(sabres.status).toBe('battlefield');
      expect(unitWhollyWithin(scenario, hunter, sabres, 12)).toBe(true);
    }
    expect(outflankingHunters(u, 0)).toEqual([]);
  });
});

describe('Ogor Mawtribes Mantrapper (OM6d)', () => {
  function mantrapperSetup() {
    const base = setup();
    const { scenario, fresh, named, foe, only } = base;
    const s = fresh();
    const trapper = named(s, 'Mantrapper');
    const dryads = foe(s, 'Dryads');
    const revenant = foe(s, 'Warsong Revenant');
    only(s, [trapper, dryads, revenant]);
    placeUnit(scenario, s, trapper.id, 30, 20);
    placeUnit(scenario, s, dryads.id, 30, 32);
    placeUnit(scenario, s, revenant.id, 45, 40);
    // No accomplice placed yet (the game start answered the first round's question).
    const pack = s.players[0].ext?.['ogor-mawtribes'] as { accomplices?: unknown } | undefined;
    if (pack) delete pack.accomplices;
    return { ...base, s, trapper, dryads, revenant };
  }

  it(`Just a Little Closer... (${JUST_A_LITTLE_CLOSER_ID}): at the start of the round, an accomplice goes next to a visible enemy unit`, () => {
    const { scenario, s, trapper, dryads, revenant, ctxOf, answer } = mantrapperSetup();
    expect(closerTargets(scenario, s, trapper).map((u) => u.id)).toEqual([dryads.id, revenant.id]);
    const ctx = ctxOf(s);
    EXT.startOfRound!(ctx, 0);
    const q = answer(ctx, 'ogorJustALittleCloser', [revenant.id]);
    expect(q.defaults).toEqual([dryads.id]);
    expect(accomplicesOn(s, 0, revenant.id)).toBe(1);
    expect(accomplicesHome(s, trapper)).toBe(2);
  });

  it(`Mantrapper's Accomplices (${ACCOMPLICES_ID}): 3 tokens; one next to an enemy unit that leaves the battlefield is removed`, () => {
    const { s, trapper, dryads, ctxOf, answer } = mantrapperSetup();
    expect(accomplicesHome(s, trapper)).toBe(3);
    for (let round = 1; round <= 3; round++) {
      const ctx = ctxOf(s);
      s.round = round;
      EXT.startOfRound!(ctx, 0);
      answer(ctx, 'ogorJustALittleCloser', [dryads.id]);
    }
    expect(accomplicesOn(s, 0, dryads.id)).toBe(3);
    expect(accomplicesHome(s, trapper)).toBe(0);
    // No accomplice left next to the Mantrapper: not asked again.
    const ctx = ctxOf(s);
    EXT.startOfRound!(ctx, 0);
    expect(s.stack.some((f) => f.t === 'packChoice' && f.key === 'ogorJustALittleCloser')).toBe(
      false,
    );
    destroyUnit(ctx, s.units[dryads.id]!, 'test');
    EXT.afterAction!(ctx, 0);
    expect(accomplicesOn(s, 0, dryads.id)).toBe(0);
    expect(accomplicesHome(s, trapper)).toBe(0);
  });

  it(`Trapped! (${TRAPPED_ID}): a trapped roll minus accomplices below the Save: 1 fewer charge dice and no Fly`, () => {
    const { scenario, engine, s, trapper, revenant, ctxOf, answer, option } = mantrapperSetup();
    s.phase = 'shooting';
    expect(option(s, trapper, TRAPPED_ID)).toBeUndefined();
    const ctx = ctxOf(s, [
      {
        t: 'attacks',
        attacker: trapper.id,
        target: revenant.id,
        weapon: 'Mantrap Launcher',
        mode: 'shoot',
        attacks: 4,
        hits: 2,
        crits: 0,
        wounds: 2,
        unsaved: 1,
        mortal: 0,
        damage: 2,
        warded: 0,
        dice: { hit: [], wound: [], save: [], ward: [] },
      } as GameEvent,
    ]);
    EXT.afterAction!(ctx, 0);
    expect(trappedTargets(s, trapper).map((u) => u.id)).toEqual([revenant.id]);
    // One accomplice next to the Warsong Revenant (Save 5+).
    EXT.startOfRound!(ctx, 0);
    answer(ctx, 'ogorJustALittleCloser', [revenant.id]);
    expect(hasEffectiveKeyword(scenario, s, revenant, 'FLY')).toBe(true);
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const r = engine.apply(editable({ ...s, rng }), {
        t: 'ability',
        unit: trapper.id,
        abilityId: TRAPPED_ID,
        target: revenant.id,
      });
      const trapped = firstDie(r.events) - 1 < 5;
      const rev = r.state.units[revenant.id]!;
      expect(unitGrants(scenario, r.state, rev).chargeDiceFewer === 1).toBe(trapped);
      expect(hasEffectiveKeyword(scenario, r.state, rev, 'FLY')).toBe(!trapped);
      seen.add(trapped);
      expect(option(r.state, r.state.units[trapper.id]!, TRAPPED_ID)).toBeUndefined();
    }
    expect(seen.size).toBe(2);
  });
});
