import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { controlOf, getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { remainingPowerLevel } from '../../engine/abilities/magic.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { destroyUnit, inflictMortalDamage } from '../../engine/damage.js';
import { npcDeployPlacement } from '../../engine/deployment.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import {
  modelFootprint,
  modelsWithinRangeOf,
  profileOf,
  unitFootprints,
  unitsWithin,
} from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type {
  Action,
  GameEvent,
  PackChoiceFrame,
  Placement,
  UnitState,
} from '../../engine/types.js';
import { footprintDistanceToPolygon, footprintOuterRadius } from '../../geom/index.js';
import { chooseAction } from '../../ai/baseline.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  BULL_CHARGE_ID,
  CLOSING_THE_JAWS_ID,
  EAT_EM_ALIVE_ID,
  FEED_THE_MAW_ID,
  HUNGRY_SINKHOLE_ID,
  JAWS_OF_THE_BEAST_ID,
  OGOR_MAWTRIBES_EXTENSION as EXT,
  OGOR_MAWTRIBES_NPC,
  STEP_AWAY_ID,
  eatMeal,
  headButcherOf,
  mealEffectId,
  sinkholeCandidates,
  sinkholeRange,
  trackingHero,
} from './ogorMawtribes.js';

const LIST: ArmyList = {
  id: 'om4-test',
  title: 'OM4 test',
  faction: 'ogor-mawtribes',
  formation: 'Maw-Cult Fanatics',
  spellLore: 'Lore of Gut Magic',
  prayerLore: 'Lore of the Everwinter',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Butcher', regiment: 0, general: true },
    { name: 'Gluttons', regiment: 0 },
    { name: 'Gluttons', regiment: 0 },
    { name: 'Gluttons', regiment: 0 },
    { name: 'Huskard on Thundertusk (Scourge of Aqshy)', regiment: 1 },
    { name: 'Hunters with Sabrefangs', regiment: 1 },
  ],
  factionTerrain: 'Mawpit',
};

function setup() {
  const scenario = createScenario([LIST, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    s.stack = [];
    s.active = 0;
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
  const named = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 0 && u.name === name)!;
  const foes = (s: GameState) =>
    Object.values(s.units).filter(
      (u) => u.owner === 1 && !profileOf(scenario, u).isFactionTerrain && !u.isManifestation,
    );
  const radius = (u: UnitState) => footprintOuterRadius(modelFootprint(scenario, u, 0));
  const gapFor = (a: UnitState, b: UnitState) => radius(a) + radius(b) + 0.5;
  /** Pops the top question and answers it with `ids`. */
  const answer = (ctx: Ctx, key: string, ids: string[]): PackChoiceFrame => {
    const frame = ctx.s.stack.pop();
    expect(frame).toMatchObject({ t: 'packChoice', key });
    EXT.onChoice!(ctx, frame as PackChoiceFrame, ids);
    return frame as PackChoiceFrame;
  };
  return { scenario, engine, fresh, ctxOf, named, foes, gapFor, answer };
}

/** A fight by `attacker` against `target`, as the engine reports it. */
const fightEvent = (attacker: UnitState, target: UnitState): GameEvent =>
  ({
    t: 'attacks',
    attacker: attacker.id,
    target: target.id,
    weapon: 'Glutton Weapons',
    mode: 'fight',
    attacks: 1,
    hits: 0,
    crits: 0,
    wounds: 0,
    unsaved: 0,
    mortal: 0,
    damage: 0,
    warded: 0,
  }) as GameEvent;

describe('Ogor Mawtribes abilities match the data (OM4)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['ogor-mawtribes']!;
    const names = new Map<string, string>();
    for (const t of faction.battleTraits ?? []) names.set(t.id, t.name);
    for (const ws of faction.warscrolls) for (const a of ws.abilities) names.set(a.id, a.name);
    for (const id of [
      EAT_EM_ALIVE_ID,
      BULL_CHARGE_ID,
      JAWS_OF_THE_BEAST_ID,
      CLOSING_THE_JAWS_ID,
      HUNGRY_SINKHOLE_ID,
      FEED_THE_MAW_ID,
      STEP_AWAY_ID,
    ]) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });
});

describe("Ogor Mawtribes Eat 'Em Alive (OM4)", () => {
  it(`Eat 'Em Alive (${EAT_EM_ALIVE_ID}): a unit that fought deals D3 mortal and eats a meal`, () => {
    const { scenario, fresh, ctxOf, named, foes, gapFor, answer } = setup();
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const enemy = foes(s)[0]!;
    keepOnly(s, [glut.id, enemy.id]);
    placeUnit(scenario, s, glut.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(glut, enemy) + 1);
    expect(unitsWithin(scenario, glut, enemy, 3)).toBe(true);
    // Not offered before the unit has fought.
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
    EXT.afterAction!(ctxOf(s, [fightEvent(glut, enemy)]), 0);
    const events: GameEvent[] = [];
    const ctx = ctxOf(s, events);
    EXT.turnEndChoices!(ctx, 0);
    const ask = answer(ctx, 'ogorEatUnit', [glut.id]);
    expect(ask.options.map((o) => o.id)).toEqual([glut.id]);
    const target = answer(ctx, 'ogorEatTarget', [enemy.id]);
    expect(target.options.map((o) => o.id)).toEqual([enemy.id]);
    expect(events.some((e) => e.t === 'roll' && e.label.startsWith("Eat 'Em Alive"))).toBe(true);
    expect(events.some((e) => e.t === 'damage' && e.unit === enemy.id)).toBe(true);
    const meal = answer(ctx, 'ogorEatMeal', ['raw']);
    expect(meal.defaults).toEqual(['bones']);
    expect(s.effects?.some((e) => e.id === mealEffectId('raw') && e.targetUnit === glut.id)).toBe(
      true,
    );
    // Raw and Bloody Flesh: -1 Rend for attacks that target the unit.
    const w = profileOf(scenario, enemy).weapons.find((x) => x.kind === 'melee')!;
    const mods = attackModifiers(scenario, s, {
      attacker: enemy,
      target: glut,
      weapon: w,
      mode: 'fight',
    });
    expect(mods.some((m) => m.stat === 'rend' && m.value === -1)).toBe(true);
    // Used once per unit per turn, and the same enemy is not picked twice.
    EXT.turnEndChoices!(ctx, 0);
    expect(s.stack.some((f) => f.t === 'packChoice' && f.key === 'ogorEatUnit')).toBe(false);
    // A new meal replaces the old one; the next turn starts afresh.
    eatMeal(ctx, glut, 'innards');
    expect(s.effects?.filter((e) => e.targetUnit === glut.id).map((e) => e.id)).toEqual([
      mealEffectId('innards'),
    ]);
    expect(unitGrants(scenario, s, glut).runAndCharge).toBe(true);
    s.stack = [];
    EXT.startOfTurn!(ctxOf(s), 0);
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(s.stack.some((f) => f.t === 'packChoice' && f.key === 'ogorEatUnit')).toBe(false);
  });

  it("Eat 'Em Alive: a pick or target destroyed since the question was asked lapses (BK8, I473)", () => {
    const { scenario, fresh, ctxOf, named, foes, gapFor, answer } = setup();
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const enemy = foes(s)[0]!;
    keepOnly(s, [glut.id, enemy.id]);
    placeUnit(scenario, s, glut.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(glut, enemy) + 1);
    EXT.afterAction!(ctxOf(s, [fightEvent(glut, enemy)]), 0);
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    // Another end-of-turn ability (Bloodfury in the BK8 self-play) destroys the Gluttons first.
    destroyUnit(ctx, s.units[glut.id]!, 'test');
    expect(() => answer(ctx, 'ogorEatUnit', [glut.id])).not.toThrow();
    expect(s.stack.some((f) => f.t === 'packChoice' && f.key.startsWith('ogorEat'))).toBe(false);
    // A target destroyed after it was offered takes nothing, and the meal is still asked.
    const t = fresh();
    const g2 = named(t, 'Gluttons');
    const e2 = foes(t)[0]!;
    keepOnly(t, [g2.id, e2.id]);
    placeUnit(scenario, t, g2.id, 30, 20);
    placeUnit(scenario, t, e2.id, 30, 20 + gapFor(g2, e2) + 1);
    EXT.afterAction!(ctxOf(t, [fightEvent(g2, e2)]), 0);
    const events: GameEvent[] = [];
    const c2 = ctxOf(t, events);
    EXT.turnEndChoices!(c2, 0);
    answer(c2, 'ogorEatUnit', [g2.id]);
    destroyUnit(c2, t.units[e2.id]!, 'test');
    expect(() => answer(c2, 'ogorEatTarget', [e2.id])).not.toThrow();
    expect(events.some((e) => e.t === 'roll' && e.label.startsWith("Eat 'Em Alive"))).toBe(false);
    expect(t.stack.some((f) => f.t === 'packChoice' && f.key === 'ogorEatMeal')).toBe(true);
  });

  it("Eat 'Em Alive meals: Exotic Giblets, Steaming Brains, Crunchy Bones and Mystery Meat", () => {
    const { scenario, fresh, ctxOf, named, foes, gapFor } = setup();
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const wizard = foes(s).find((u) => profileOf(scenario, u).wizard > 0)!;
    keepOnly(s, [glut.id, wizard.id]);
    placeUnit(scenario, s, glut.id, 30, 20);
    placeUnit(scenario, s, wizard.id, 30, 20 + gapFor(glut, wizard) + 1);
    const ctx = ctxOf(s);
    eatMeal(ctx, glut, 'giblets');
    expect(unitGrants(scenario, s, glut).weaponWardPenalty).toEqual({ 'Glutton Weapons': 1 });
    const control = controlOf(scenario, s, glut);
    eatMeal(ctx, glut, 'brains');
    expect(controlOf(scenario, s, glut)).toBe(control + 2);
    eatMeal(ctx, glut, 'bones');
    const melee = profileOf(scenario, glut).weapons.find((w) => w.kind === 'melee')!;
    expect(usedWeapon(scenario, s, glut, melee).abilities.map((a) => a.t)).toContain('crit2Hits');
    const twoHits = { ...melee, abilities: [{ t: 'crit2Hits' as const }] };
    expect(usedWeapon(scenario, s, glut, twoHits).abilities.map((a) => a.t)).toEqual([
      'critMortal',
    ]);
    const power = remainingPowerLevel(scenario, wizard);
    eatMeal(ctx, glut, 'meat');
    EXT.afterAction!(ctx, 0);
    expect(remainingPowerLevel(scenario, s.units[wizard.id]!)).toBe(Math.max(0, power - 1));
    placeUnit(scenario, s, wizard.id, 60, 40);
    EXT.afterAction!(ctx, 0);
    expect(remainingPowerLevel(scenario, s.units[wizard.id]!)).toBe(power);
  });
});

describe('Ogor Mawtribes Bull Charge (OM4)', () => {
  it(`Bull Charge (${BULL_CHARGE_ID}): a dice per model within 3", +1 for Gutbusters, then a pile-in`, () => {
    const { scenario, engine, fresh, named, foes, gapFor } = setup();
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const enemy = foes(s)[0]!;
    keepOnly(s, [glut.id, enemy.id]);
    placeUnit(scenario, s, glut.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(glut, enemy) + 1);
    s.phase = 'charge';
    expect(
      engine
        .unitOptions(s, glut.id)
        .some((o) => o.t === 'ability' && o.abilityId === BULL_CHARGE_ID),
    ).toBe(false);
    s.units[glut.id]!.charged = true;
    const option = engine
      .unitOptions(s, glut.id)
      .find((o) => o.t === 'ability' && o.abilityId === BULL_CHARGE_ID);
    expect(option).toMatchObject({ targets: [enemy.id] });
    const models = modelsWithinRangeOf(scenario, glut, enemy, 3).length;
    const r = engine.apply(s, {
      t: 'ability',
      unit: glut.id,
      abilityId: BULL_CHARGE_ID,
      target: enemy.id,
    });
    const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Bull Charge');
    expect(roll && roll.t === 'roll' && roll.dice.length).toBe(models);
    const hits = roll && roll.t === 'roll' ? roll.dice.filter((d) => d + 1 >= 3).length : 0;
    const dealt = r.events
      .filter((e) => e.t === 'damage' && e.unit === enemy.id && e.source === 'Bull Charge')
      .reduce((a, e) => a + (e.t === 'damage' ? e.amount : 0), 0);
    if (hits > 0) expect(dealt).toBeGreaterThan(0);
    else expect(dealt).toBe(0);
    expect(r.state.stack.at(-1)).toMatchObject({ t: 'place', reason: 'pileIn', unit: glut.id });
    // Once per turn for the army.
    const after = editable(r.state);
    after.stack = [];
    expect(
      engine
        .unitOptions(after, glut.id)
        .some((o) => o.t === 'ability' && o.abilityId === BULL_CHARGE_ID),
    ).toBe(false);
  });
});

describe('Ogor Mawtribes Jaws of the Beast (OM4)', () => {
  /** Deploys both armies, Jaws of the Beast for the Thundertusk's regiment. */
  function deploy() {
    const base = setup();
    const { scenario, engine } = base;
    let s = engine.newGame(5, { deploy: true });
    let used = 0;
    for (let i = 0; i < 200; i++) {
      const d = engine.decision(s);
      if (!d || d.kind !== 'place' || d.reason !== 'deploy') break;
      const unit = s.units[d.unit]!;
      let action: Action;
      if (unit.owner === 0 && 'canAmbush' in d && d.canAmbush) {
        expect(d.ambushAbilityId).toBe(JAWS_OF_THE_BEAST_ID);
        expect(['Hunters with Sabrefangs', 'Huskard on Thundertusk (Scourge of Aqshy)']).toContain(
          unit.name,
        );
        action = { t: 'ability', unit: d.unit, abilityId: JAWS_OF_THE_BEAST_ID };
        used++;
      } else {
        action = { t: 'place', placement: npcDeployPlacement(scenario, s, unit)! };
      }
      s = engine.apply(s, action).state;
    }
    return { ...base, s, used };
  }

  it(`Jaws of the Beast (${JAWS_OF_THE_BEAST_ID}): the Beastclaw Hero and a unit of its regiment go into reserve`, () => {
    const { s, used, named } = deploy();
    expect(used).toBe(1);
    const hero = named(s, 'Huskard on Thundertusk (Scourge of Aqshy)');
    const hunters = named(s, 'Hunters with Sabrefangs');
    expect([hero.status, hunters.status]).toEqual(['reserve', 'reserve']);
    expect(hero.inAmbush && hunters.inAmbush).toBe(true);
    expect(trackingHero(s, 0)?.id).toBe(hero.id);
    expect(named(s, 'Butcher').status).toBe('battlefield');
  });

  it(`Closing the Jaws (${CLOSING_THE_JAWS_ID}): the Hero by an edge, then the other unit within 9" of it`, () => {
    const { s, engine, scenario, named, ctxOf } = deploy();
    const t = editable(s);
    t.stack = [];
    t.phase = 'movement';
    t.active = 0;
    t.round = 2;
    const ctx = ctxOf(t);
    EXT.startOfPhase!(ctx, 0);
    const frame = t.stack.pop() as PackChoiceFrame;
    expect(frame).toMatchObject({ key: 'ogorClosingTheJaws', defaults: ['yes'] });
    EXT.onChoice!(ctx, frame, ['yes']);
    expect(t.stack.map((f) => (f.t === 'place' ? f.relocate?.kind : undefined))).toEqual([
      'jaws',
      'edge',
    ]);
    let u: GameState = engine.apply(t, chooseAction(engine, t)).state;
    const hero = u.units[named(t, 'Huskard on Thundertusk (Scourge of Aqshy)').id]!;
    expect(hero.status).toBe('battlefield');
    // The other unit must be wholly within 9" of the Hero: far from it is refused.
    const hunters = u.units[named(t, 'Hunters with Sabrefangs').id]!;
    const far: Placement = {
      unit: hunters.id,
      models: hunters.models.map((m, i) => ({
        i,
        x: hero.models[0]!.x + 30 + i,
        y: hero.models[0]!.y,
        rot: 0,
      })),
    };
    expect(engine.checkPlacement(u, far).map((v) => v.code)).toContain('TOO_FAR');
    u = engine.apply(u, chooseAction(engine, u)).state;
    expect(u.units[hunters.id]!.status).toBe('battlefield');
    const heroFps = unitFootprints(scenario, hero);
    expect(unitsWithin(scenario, u.units[hunters.id]!, hero, 9)).toBe(true);
    expect(heroFps.length).toBe(1);
  });
});

describe('Ogor Mawtribes Mawpit (OM4)', () => {
  it(`Hungry Sinkhole (${HUNGRY_SINKHOLE_ID}): the Mawpit and another feature within 12" hurt enemies within 3"`, () => {
    const { scenario, fresh, ctxOf, foes, gapFor, answer } = setup();
    const s = fresh();
    const maw = Object.values(s.units).find((u) => u.owner === 0 && u.name === 'Mawpit')!;
    const [near, byFeature, far] = foes(s);
    keepOnly(s, [maw.id, near!.id, byFeature!.id, far!.id]);
    s.round = 1;
    // The Mawpit 8" to the side of a battlefield feature, an enemy on that feature, one next to
    // the Mawpit and one far from both.
    const f = scenario.battlefield.terrain[0]!;
    const fpDist = () =>
      Math.min(
        ...unitFootprints(scenario, s.units[maw.id]!).map((fp) =>
          footprintDistanceToPolygon(fp, f.polygon),
        ),
      );
    let dx = 0;
    for (const x of [8, -8, 10, -10, 12, -12]) {
      placeUnit(scenario, s, maw.id, f.centre[0] + x, f.centre[1]);
      if (fpDist() > 4 && fpDist() <= 12) {
        dx = x;
        break;
      }
    }
    expect(dx).not.toBe(0);
    const m = s.units[maw.id]!.models[0]!;
    placeUnit(scenario, s, near!.id, m.x, m.y + gapFor(maw, near!) + 1);
    placeUnit(scenario, s, byFeature!.id, f.centre[0], f.centre[1]);
    placeUnit(scenario, s, far!.id, m.x + (dx > 0 ? 25 : -25), m.y + 20);
    const mawNow = s.units[maw.id]!;
    expect(unitsWithin(scenario, s.units[near!.id]!, mawNow, 3)).toBe(true);
    expect(unitsWithin(scenario, s.units[far!.id]!, mawNow, 3)).toBe(false);
    expect(sinkholeCandidates(scenario, s, 0, mawNow).map((x) => x.id)).toContain(f.id);
    const events: GameEvent[] = [];
    const ctx = ctxOf(s, events);
    EXT.turnEndChoices!(ctx, 0);
    const q = answer(ctx, 'ogorHungrySinkhole', [f.id]);
    expect(q.defaults).toEqual([f.id]);
    const rolledFor = events.flatMap((e) =>
      e.t === 'roll' && e.label.startsWith('Hungry Sinkhole on ') ? [e] : [],
    );
    expect(rolledFor.length).toBe(2);
    for (const e of rolledFor) {
      const target = Object.values(s.units).find(
        (u) =>
          u.owner === 1 && e.label.endsWith(u.name) && [near!.id, byFeature!.id].includes(u.id),
      );
      expect(target).toBeDefined();
      const dealt = events.some(
        (d) => d.t === 'damage' && d.unit === target!.id && d.source === 'Hungry Sinkhole',
      );
      expect(dealt).toBe(e.dice[0]! >= 2);
    }
    // Once per turn, and the feature cannot be picked again this battle.
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
    s.players[0].usedOncePerTurn = [];
    expect(sinkholeCandidates(scenario, s, 0, mawNow).map((x) => x.id)).not.toContain(f.id);
    // The range grows by 3" for each previous battle round.
    s.round = 3;
    expect(sinkholeRange(s, 0)).toBe(18);
  });

  it(`Feed the Maw (${FEED_THE_MAW_ID}): a Butcher becomes the Head Butcher; a demolished Mawpit throws it out`, () => {
    const { scenario, engine, fresh, ctxOf, named, foes } = setup();
    const s = fresh();
    const maw = Object.values(s.units).find((u) => u.owner === 0 && u.name === 'Mawpit')!;
    const butcher = named(s, 'Butcher');
    const enemy = foes(s)[0]!;
    keepOnly(s, [maw.id, butcher.id, enemy.id]);
    placeUnit(scenario, s, maw.id, 30, 30);
    placeUnit(
      scenario,
      s,
      butcher.id,
      30,
      30 + footprintOuterRadius(modelFootprint(scenario, maw, 0)) + 2,
    );
    placeUnit(scenario, s, enemy.id, 60, 50);
    s.phase = 'hero';
    s.round = 2;
    const option = engine
      .unitOptions(s, maw.id)
      .find((o) => o.t === 'ability' && o.abilityId === FEED_THE_MAW_ID);
    expect(option).toMatchObject({ targets: [butcher.id] });
    let t = engine.apply(s, {
      t: 'ability',
      unit: maw.id,
      abilityId: FEED_THE_MAW_ID,
      target: butcher.id,
    }).state;
    expect(t.units[butcher.id]!.status).toBe('reserve');
    expect(headButcherOf(t, 0)?.id).toBe(butcher.id);
    // With a Head Butcher the sinkhole range grows by 6" a round.
    expect(sinkholeRange(t, 0)).toBe(18);
    // Demolished: D3 mortal damage on the Head Butcher, then it is set up within 3".
    t = editable(t);
    const events: GameEvent[] = [];
    const ctx = ctxOf(t, events);
    inflictMortalDamage(ctx, t.units[maw.id]!, 40, 'test', { noWard: true, immediate: true });
    expect(t.units[maw.id]!.status).toBe('destroyed');
    EXT.afterActionChoices!(ctx, 0);
    expect(events.some((e) => e.t === 'roll' && e.label.startsWith('Feed the Maw'))).toBe(true);
    expect(t.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: butcher.id,
      relocate: { kind: 'maw' },
    });
    expect(t.units[butcher.id]!.damage).toBeGreaterThan(0);
    const placed = engine.apply(t, chooseAction(engine, t)).state;
    expect(placed.units[butcher.id]!.status).toBe('battlefield');
    expect(headButcherOf(placed, 0)).toBeUndefined();
    // If it cannot be set up, it is slain.
    const lost = engine.apply(t, { t: 'pass' }).state;
    expect(lost.units[butcher.id]!.status).toBe('destroyed');
  });

  it(`Step Away from the Maw (${STEP_AWAY_ID}): not the turn it was placed; then set up within 3"`, () => {
    const { scenario, engine, fresh, named, foes } = setup();
    const s = fresh();
    const maw = Object.values(s.units).find((u) => u.owner === 0 && u.name === 'Mawpit')!;
    const butcher = named(s, 'Butcher');
    const enemy = foes(s)[0]!;
    keepOnly(s, [maw.id, butcher.id, enemy.id]);
    placeUnit(scenario, s, maw.id, 30, 30);
    placeUnit(
      scenario,
      s,
      butcher.id,
      30,
      30 + footprintOuterRadius(modelFootprint(scenario, maw, 0)) + 2,
    );
    placeUnit(scenario, s, enemy.id, 60, 50);
    s.phase = 'hero';
    let t = engine.apply(s, {
      t: 'ability',
      unit: maw.id,
      abilityId: FEED_THE_MAW_ID,
      target: butcher.id,
    }).state;
    t = editable(t);
    t.phase = 'movement';
    const stepAway = (x: GameState) =>
      engine.unitOptions(x, maw.id).some((o) => o.t === 'ability' && o.abilityId === STEP_AWAY_ID);
    expect(stepAway(t)).toBe(false);
    t.round += 1;
    expect(stepAway(t)).toBe(true);
    // The NPC keeps the Head Butcher there while the Mawpit is unhurt.
    expect(OGOR_MAWTRIBES_NPC.chooseAction(engine, t, 0)).toBeNull();
    t = engine.apply(t, { t: 'ability', unit: maw.id, abilityId: STEP_AWAY_ID }).state;
    expect(t.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: butcher.id,
      relocate: { kind: 'maw' },
    });
    t = engine.apply(t, chooseAction(engine, t)).state;
    const back = t.units[butcher.id]!;
    expect(back.status).toBe('battlefield');
    expect(unitsWithin(scenario, back, t.units[maw.id]!, 3)).toBe(true);
    expect(headButcherOf(t, 0)).toBeUndefined();
    expect(stepAway(t)).toBe(false);
  });
});

describe('Ogor Mawtribes NPC (OM4)', () => {
  it('uses Bull Charge after a charge and feeds a Butcher to the Mawpit', () => {
    const { scenario, engine, fresh, named, foes, gapFor } = setup();
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const maw = Object.values(s.units).find((u) => u.owner === 0 && u.name === 'Mawpit')!;
    const butcher = named(s, 'Butcher');
    const enemy = foes(s)[0]!;
    keepOnly(s, [glut.id, enemy.id, maw.id, butcher.id]);
    placeUnit(scenario, s, glut.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(glut, enemy) + 1);
    placeUnit(scenario, s, maw.id, 10, 40);
    placeUnit(
      scenario,
      s,
      butcher.id,
      10,
      40 + footprintOuterRadius(modelFootprint(scenario, maw, 0)) + 2,
    );
    s.phase = 'charge';
    s.units[glut.id]!.charged = true;
    expect(OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: glut.id,
      abilityId: BULL_CHARGE_ID,
      target: enemy.id,
    });
    s.phase = 'hero';
    expect(OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: maw.id,
      abilityId: FEED_THE_MAW_ID,
      target: butcher.id,
    });
  });
});
