import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  abilityWeapon,
  controlScoreBonusOf,
  getAbility,
  pickableToFight,
  pileInTarget,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { declareMove } from '../../engine/commands.js';
import { allocateDamage } from '../../engine/damage.js';
import { eligibleFighters } from '../../engine/eligibility.js';
import { combatTargets, profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import * as ID from './idoneth.js';
import { idonethKit, notes } from './idoneth.fixtures.js';
import { IDONETH_EXTENSION as EXT, readState, stateOf } from './idonethCore.js';

const units = [
  {
    name: 'Isharann Tidecaster',
    regiment: 0,
    general: true,
    enhancements: ['Hunter of Souls', 'Dritchleech'],
  },
  {
    name: 'Isharann Soulscryer',
    regiment: 0,
    enhancements: ['Form of the Fangmora', 'Nightmare Legacy'],
  },
  { name: 'Akhelian King', regiment: 0, enhancements: ['Abyssal Dweller', 'Lifekelp Pod'] },
  { name: 'Isharann Soulrender', regiment: 1, enhancements: ['Cursed Lineage'] },
  {
    name: 'Akhelian Thrallmaster',
    regiment: 1,
    enhancements: ['Adherent of Kir-Nadarr', 'Armour of the Cythai'],
  },
  { name: 'Namarti Thralls', regiment: 1, enhancements: ['Ironshell Barnacles'] },
  { name: 'Namarti Reavers', regiment: 2, enhancements: ['Stonefoot Anemone'] },
  { name: 'Akhelian Morrsarr Guard', regiment: 2, enhancements: ['Aqshian Sea Nettles'] },
  { name: 'Akhelian Allopex', regiment: 2, enhancements: ['Ironshell Barnacles'] },
  { name: 'Akhelian Leviadon', regiment: 3, enhancements: ['Ironshell Barnacles'] },
];
const kitOf = (formation: string) =>
  idonethKit(units, { formation, factionTerrain: 'Gloomtide Shipwreck' });
const kit = kitOf('Akhelian Beastmasters');
const { scenario } = kit;
const [CASTER, SCRYER, KING, RENDER, MASTER, THRALLS, REAVERS, MORRSARR, ALLOPEX, LEVIADON] = [
  '0:0',
  '0:1',
  '0:2',
  '0:3',
  '0:4',
  '0:5',
  '0:6',
  '0:7',
  '0:8',
  '0:9',
] as const;
const [WRECK, WRECK2] = ['0:terrain', '0:terrain2'] as const;
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const grants = (s: GameState, id: string, k = kit) => unitGrants(k.scenario, s, s.units[id]!);
const melee = (s: GameState, id: string, name?: string) => {
  const w = profileOf(scenario, s.units[id]!).weapons.find(
    (x) => x.kind === 'melee' && (!name || x.name === name),
  )!;
  return { printed: w, now: abilityWeapon(scenario, s, s.units[id]!, w) };
};
/** `id` was the tide of battle round `round`; the turn it was used in is this one if `now`. */
const tide = (s: GameState, id: string, round = s.round) => {
  const st = stateOf(s, 0);
  st.tides = [...(st.tides ?? []), { round, id, turn: `${round}:${s.active}` }];
};
const tidesOffered = (s: GameState) => ID.openTides(scenario, s, 0).map((t) => t.name);
/** `unit` fights now: its declaration, then `events` and its end. */
const declareFight = (s: GameState, unit: string) => {
  s.units[unit]!.fought = true;
  s.stack.push({ t: 'targets', unit, mode: 'fight' });
  const ctx = kit.ctx(s);
  EXT.afterActionChoices!(ctx, 0);
  return ctx;
};
const resolveFight = (s: GameState, events: GameEvent[]) => {
  s.stack = [];
  return kit.after(s, events);
};

describe('Idoneth battle traits (ID4)', () => {
  it('registers every trait, formation, enhancement and Shipwreck ability under its BSData id', () => {
    const f = FACTIONS['idoneth-deepkin']!;
    const all = [
      ...f.battleTraits,
      ...f.battleFormations.flatMap((x) => x.abilities),
      ...f.enhancements.flatMap((g) => g.options.map((e) => e.ability)),
      ...f.warscrolls.find((w) => w.name === 'Gloomtide Shipwreck')!.abilities,
    ];
    expect(all).toHaveLength(26);
    for (const a of all)
      expect([a.name, getAbility(a.id)?.name, getAbility(a.id)?.bsdata]).toEqual([
        a.name,
        a.name,
        true,
      ]);
  });

  it('asks for a tide at the start of your hero phase, one each battle round', () => {
    const s = kit.fresh([CASTER, THRALLS, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 40);
    const ctx = kit.ctx(s);
    EXT.startOfPhase!(ctx, 0);
    expect(kit.question(s)!.options.map((o) => o.label)).toEqual([
      'Concealing Tide',
      'Unpredictable Tide',
    ]);
    expect(kit.offered(kit.fresh([CASTER, THRALLS, DRYADS]), CASTER)).toContain(
      ID.CONCEALING_TIDE_ID,
    );
    kit.answer(ctx, ID.CONCEALING_TIDE_ID);
    expect(readState(s, 0).tides).toEqual([
      { round: s.round, id: ID.CONCEALING_TIDE_ID, turn: `${s.round}:0` },
    ]);
    expect(tidesOffered(s)).toEqual([]);
    expect(ID.tideText(scenario, s, s.units[THRALLS]!)).toBe('Concealing Tide');
  });

  it('Concealing Tide: -1 to hit units that did not charge, for the battle round, not twice running', () => {
    const s = kit.fresh([CASTER, THRALLS, DRYADS], 'combat');
    kit.near(s, THRALLS, DRYADS, 1);
    kit.use(Object.assign(s, { phase: 'hero' }), CASTER, ID.CONCEALING_TIDE_ID);
    expect(kit.mods(s, DRYADS, THRALLS)).toEqual(['hit:Concealing Tide=-1']);
    s.active = 1;
    expect(kit.mods(s, DRYADS, THRALLS)).toEqual(['hit:Concealing Tide=-1']);
    s.units[THRALLS]!.charged = true;
    expect(kit.mods(s, DRYADS, THRALLS)).toEqual([]);
    s.units[THRALLS]!.charged = false;
    s.round += 1;
    expect(kit.mods(s, DRYADS, THRALLS)).toEqual([]);
    s.active = 0;
    expect(tidesOffered(s)).not.toContain('Concealing Tide');
  });

  it('Swift Tide: after Concealing Tide, units can run and still shoot and charge', () => {
    const s = kit.fresh([CASTER, REAVERS, DRYADS]);
    s.round = 2;
    expect(tidesOffered(s)).not.toContain('Swift Tide');
    tide(s, ID.CONCEALING_TIDE_ID, 1);
    // An Any Hero Phase tide: the enemy hero phase too.
    s.active = 1;
    expect(tidesOffered(s)).toEqual(['Swift Tide']);
    kit.use(s, CASTER, ID.SWIFT_TIDE_ID);
    expect(grants(s, REAVERS)).toMatchObject({ runAndShoot: true, runAndCharge: true });
    expect(grants(s, DRYADS).runAndCharge).toBeUndefined();
    s.round = 3;
    expect(grants(s, REAVERS).runAndCharge).toBeUndefined();
  });

  it("Sea's Embrace: after Swift Tide, Strike-first for the turn", () => {
    const s = kit.fresh([CASTER, THRALLS, DRYADS]);
    s.round = 3;
    tide(s, ID.SWIFT_TIDE_ID, 2);
    expect(tidesOffered(s)[0]).toBe("Sea's Embrace");
    kit.use(s, CASTER, ID.SEAS_EMBRACE_ID);
    expect(grants(s, THRALLS).keywords).toContain('STRIKE-FIRST');
    s.active = 1;
    expect(grants(s, THRALLS).keywords).not.toContain('STRIKE-FIRST');
  });

  it('Unpredictable Tide: a unit not in combat is set up again by an edge, over 9" from enemies', () => {
    const s = kit.fresh([CASTER, THRALLS, LEVIADON, DRYADS]);
    kit.near(s, THRALLS, DRYADS, 1);
    placeUnit(scenario, s, CASTER, 40, 22);
    placeUnit(scenario, s, LEVIADON, 45, 30);
    const ctx = kit.use(s, CASTER, ID.UNPREDICTABLE_TIDE_ID);
    // The most points first; never one in combat.
    expect(kit.question(s)).toMatchObject({ min: 1, max: 1 });
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([LEVIADON, CASTER]);
    kit.answer(ctx, CASTER);
    expect(place(s)).toMatchObject({
      unit: CASTER,
      minEnemyGap: 9,
      relocate: { kind: 'edge', reach: 7 },
    });
    expect(kit.wrong(s, 40, 4)).toEqual([]);
    expect(kit.wrong(s, 40, 9)).not.toEqual([]);
    s.units[LEVIADON]!.status = 'destroyed';
    kit.near(s, CASTER, DRYADS, 1);
    s.round += 1;
    stateOf(s, 0).tides = [];
    expect(tidesOffered(s)).not.toContain('Unpredictable Tide');
  });

  it('Inexorable Tide: after Unpredictable Tide, -1 Rend at your units, never below 0', () => {
    const s = kit.fresh([CASTER, THRALLS, DRYADS, DURTHU]);
    s.round = 2;
    tide(s, ID.UNPREDICTABLE_TIDE_ID, 1);
    kit.use(s, CASTER, ID.INEXORABLE_TIDE_ID);
    const mods = (rend: number) =>
      attackModifiers(scenario, s, {
        attacker: s.units[DURTHU]!,
        target: s.units[THRALLS]!,
        weapon: { ...melee(s, DURTHU).printed, abilities: [], rend },
        mode: 'fight',
      }).filter((m) => m.stat === 'rend');
    expect(mods(2)).toMatchObject([{ value: -1, source: 'Inexorable Tide' }]);
    expect(mods(0)).toEqual([]);
  });

  it("Storm's Wrath: after Inexorable Tide, melee weapons have Crit (Mortal) this turn", () => {
    const s = kit.fresh([CASTER, THRALLS, MORRSARR, DRYADS]);
    s.round = 3;
    tide(s, ID.INEXORABLE_TIDE_ID, 2);
    expect(tidesOffered(s)[0]).toBe("Storm's Wrath");
    kit.use(s, CASTER, ID.STORMS_WRATH_ID);
    expect(melee(s, THRALLS).now.abilities).toContainEqual({ t: 'critMortal' });
    const fangs = melee(s, MORRSARR, "Fangmora's Fangs and Lashing Tail");
    expect(fangs.now.abilities).toContainEqual({ t: 'critMortal' });
    s.active = 1;
    expect(melee(s, THRALLS).now).toEqual(melee(s, THRALLS).printed);
  });

  it('Twin Tides: a Namarti unit fights after an Akhelian one, +1 Attacks, at what it damaged', () => {
    const s = kit.fresh([ALLOPEX, THRALLS, DRYADS, DURTHU], 'combat');
    kit.near(s, ALLOPEX, DRYADS, 0.5);
    kit.near(s, DRYADS, THRALLS, 0.5, s.units[DRYADS]!.models[0]!.x, 22);
    kit.near(s, THRALLS, DURTHU, 1, s.units[THRALLS]!.models[0]!.x, 22);
    const ctx = declareFight(s, ALLOPEX);
    const q = kit.question(s)!;
    expect(q.options.map((o) => o.id)).toEqual([THRALLS]);
    kit.answer(ctx, THRALLS);
    resolveFight(s, [kit.attacks(ALLOPEX, DRYADS)]);
    expect(place(s)).toMatchObject({ unit: THRALLS, reason: 'pileIn' });
    expect(s.units[THRALLS]!.fought).toBe(true);
    expect(melee(s, THRALLS).now.attacks.plus).toBe(melee(s, THRALLS).printed.attacks.plus + 1);
    const thralls = s.units[THRALLS]!;
    const all = combatTargets(scenario, s, thralls);
    expect(pickableToFight(scenario, s, thralls, all).map((u) => u.id)).toEqual([DRYADS]);
    // Once per turn.
    expect(s.players[0].usedOncePerTurn).toContain(ID.TWIN_TIDES_ID);
  });

  it('Twin Tides: nothing damaged, nobody follows; a shot in the enemy turn is followed by another', () => {
    const s = kit.fresh([ALLOPEX, THRALLS, REAVERS, DRYADS], 'combat');
    kit.near(s, ALLOPEX, DRYADS, 0.5);
    kit.near(s, DRYADS, THRALLS, 0.5, s.units[DRYADS]!.models[0]!.x, 22);
    placeUnit(scenario, s, REAVERS, 26, 34);
    kit.answer(declareFight(s, ALLOPEX), THRALLS);
    resolveFight(s, []);
    expect(s.stack).toEqual([]);
    expect(s.units[THRALLS]!.fought).toBe(false);
    s.players[0].usedOncePerTurn = [];
    Object.assign(s, { phase: 'shooting', active: 1 });
    const ctx = kit.after(s, [kit.attacks(ALLOPEX, DRYADS, 'shoot')]);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([REAVERS]);
    kit.answer(ctx, REAVERS);
    expect(s.stack).toEqual([{ t: 'targets', unit: REAVERS, mode: 'shoot' }]);
  });
});

describe('Gloomtide Shipwreck (ID4)', () => {
  /** The two pieces as they are set up, before the first battle round joins those side by side. */
  const wrecks = (ids: string[], phase?: GameState['phase'], player?: 0 | 1) => {
    const s = kit.fresh([WRECK, ...ids], phase, player);
    const wreck = s.units[WRECK]!;
    wreck.profileId = scenario.armies[0].factionTerrain!.id;
    wreck.models = wreck.models.slice(0, 1);
    s.units[WRECK2] = { ...structuredClone(wreck), id: WRECK2 };
    s.unitOrder = [...s.unitOrder.filter((id) => id !== WRECK2), WRECK2];
    placeUnit(scenario, s, WRECK2, 55, 40);
    return s;
  };

  it('Rise from the Depths: two pieces within 3" are 1 feature with 14 Health, else 2 with 7', () => {
    const start = (gap: number) => {
      const s = wrecks([THRALLS, DRYADS]);
      s.round = 1;
      kit.near(s, WRECK, WRECK2, gap, 15, 30);
      EXT.startOfRound!(kit.ctx(s), 0);
      return s;
    };
    const apart = start(5);
    expect(ID.shipwrecks(scenario, apart, 0).map((u) => u.id)).toEqual([WRECK, WRECK2]);
    expect(profileOf(scenario, apart.units[WRECK2]!).health).toBe(7);
    const s = start(2);
    const wreck = s.units[WRECK]!;
    expect(ID.shipwrecks(scenario, s, 0)).toEqual([wreck]);
    expect(s.unitOrder).not.toContain(WRECK2);
    expect(wreck.models).toHaveLength(2);
    // Its pieces stand and fall together.
    allocateDamage(kit.ctx(s), wreck, 13, 'test');
    expect(wreck.models.map((m) => m.alive)).toEqual([true, true]);
    allocateDamage(kit.ctx(s), wreck, 1, 'test');
    expect(wreck.status).toBe('destroyed');
  });

  it('Guardians of the Deep: +1 save for Infantry and Cavalry wholly within 6", once', () => {
    const s = wrecks([CASTER, LEVIADON, DRYADS]);
    kit.near(s, WRECK, CASTER, 2);
    kit.near(s, CASTER, WRECK2, 2, s.units[CASTER]!.models[0]!.x, 22);
    placeUnit(scenario, s, LEVIADON, 22, 27);
    placeUnit(scenario, s, DRYADS, 50, 5);
    const saves = (id: string) => kit.mods(s, DRYADS, id).filter((m) => m.startsWith('save'));
    expect(saves(CASTER)).toEqual(['save:Guardians of the Deep=1']);
    expect(saves(LEVIADON)).toEqual([]);
    placeUnit(scenario, s, CASTER, 40, 40);
    expect(saves(CASTER)).toEqual([]);
  });

  it('Phantasmal Ruin: models pass through it but not onto it, and it hurts enemies that do', () => {
    const s = wrecks([THRALLS, DURTHU], 'movement', 1);
    s.round = 2;
    placeUnit(scenario, s, WRECK, 30, 22);
    placeUnit(scenario, s, THRALLS, 5, 5);
    placeUnit(scenario, s, DURTHU, 30, 29);
    const move: Place = { t: 'place', unit: DURTHU, reason: 'normal', allowance: 20, dice: [] };
    s.stack = [move];
    expect(kit.wrong(s, 30, 15)).toEqual([]);
    expect(kit.wrong(s, 30, 22)).not.toEqual([]);
    const { state, events } = kit.engine.apply(s, {
      t: 'place',
      placement: kit.at(s, DURTHU, 30, 15),
    });
    expect(state.units[DURTHU]!.models[0]).toMatchObject({ x: 30, y: 15 });
    expect(events.some((e) => e.t === 'roll' && e.label.startsWith('Phantasmal Ruin'))).toBe(true);
    // Round it, nothing happens.
    const round = kit.engine.apply(s, { t: 'place', placement: kit.at(s, DURTHU, 38, 29) });
    expect(round.events.some((e) => e.t === 'roll')).toBe(false);
    const ctx = kit.ctx(s, [3]);
    getAbility('e135-2afc-f787-00c9')!.onPassedAcross!(ctx, s.units[WRECK]!, s.units[DURTHU]!);
    expect(kit.hurt(s, DURTHU)).toBe(3);
  });
});

describe('Idoneth battle formations (ID4)', () => {
  it('Fade Like Mist: Unpredictable Tide takes up to 2 units', () => {
    const mist = kitOf('Soul-raid Ambushers');
    const s = mist.fresh([CASTER, REAVERS, LEVIADON, DRYADS]);
    placeUnit(mist.scenario, s, DRYADS, 50, 40);
    const ctx = mist.use(s, CASTER, ID.UNPREDICTABLE_TIDE_ID);
    expect(mist.question(s)).toMatchObject({ min: 1, max: 2 });
    mist.answer(ctx, REAVERS, LEVIADON);
    expect(s.stack.map((f) => (f as Place).unit)).toEqual([LEVIADON, REAVERS]);
  });

  it('Surge Forward: Namarti near an Akhelian unit re-roll run and charge rolls', () => {
    const corps = kitOf('Namarti Corps');
    const s = corps.fresh([ALLOPEX, THRALLS, REAVERS, DRYADS], 'movement');
    corps.near(s, ALLOPEX, THRALLS, 1);
    placeUnit(corps.scenario, s, REAVERS, 50, 40);
    placeUnit(corps.scenario, s, DRYADS, 5, 40);
    expect(grants(s, THRALLS, corps)).toMatchObject({
      runReroll: 'Surge Forward',
      chargeReroll: 'Surge Forward',
    });
    expect(grants(s, REAVERS, corps).runReroll).toBeUndefined();
    s.round = 2;
    s.units[THRALLS]!.setUpThisTurn = false;
    const { move } = profileOf(corps.scenario, s.units[THRALLS]!);
    declareMove(corps.ctx(s, [2, 5]), THRALLS, 'run');
    expect(place(s)).toMatchObject({ allowance: move + 5 });
  });

  it('Wisdom of the Deep: +1 to casts for Isharann units beside another', () => {
    const council = kitOf('Isharann Council');
    const s = council.fresh([CASTER, SCRYER, RENDER, DRYADS]);
    council.near(s, CASTER, SCRYER, 2);
    placeUnit(council.scenario, s, RENDER, 50, 40);
    expect(grants(s, CASTER, council).castingRollBonus).toBe(1);
    expect(ID.wisdom(council.scenario, s, s.units[RENDER]!)).toBe(0);
    expect(grants(kit.fresh([CASTER, SCRYER]), CASTER).castingRollBonus).toBeUndefined();
  });

  it('Ferocious Predators: +1 to hit for the Companion combat attacks of Akhelian units', () => {
    const s = kit.fresh([ALLOPEX, DRYADS], 'combat');
    kit.near(s, ALLOPEX, DRYADS, 0.5);
    const mods = (name: string) =>
      attackModifiers(scenario, s, {
        attacker: s.units[ALLOPEX]!,
        target: s.units[DRYADS]!,
        weapon: melee(s, ALLOPEX, name).printed,
        mode: 'fight',
      });
    expect(mods("Allopex's Ferocious Bite")).toMatchObject([
      { stat: 'hit', value: 1, appliesToCompanion: true },
    ]);
    expect(mods('Barbed Hooks and Blades')).toEqual([]);
  });
});

describe('Idoneth heroic traits (ID4)', () => {
  it('Form of the Fangmora: unmodified hit rolls of 1-3 against the bearer fail', () => {
    const s = kit.fresh([SCRYER, CASTER]);
    expect(grants(s, SCRYER).unmodifiedHitsFailUpTo).toBe(3);
    expect(grants(s, CASTER).unmodifiedHitsFailUpTo).toBeUndefined();
  });

  it('Nightmare Legacy: -3 to the control scores of enemy units within 6"', () => {
    const s = kit.fresh([SCRYER, DRYADS, DURTHU]);
    kit.near(s, SCRYER, DRYADS, 5.9);
    placeUnit(scenario, s, DURTHU, 50, 40);
    expect(controlScoreBonusOf(scenario, s, s.units[DRYADS]!)).toBe(-3);
    expect(controlScoreBonusOf(scenario, s, s.units[DURTHU]!)).toBe(0);
  });

  it('Hunter of Souls: asked as the battle starts, +1 Rend against the keyword picked', () => {
    const s = kit.fresh([CASTER, DURTHU, DRYADS]);
    s.round = 1;
    const ctx = kit.ctx(s);
    EXT.startOfRound!(ctx, 0);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual(['CAVALRY', 'INFANTRY', 'MONSTER']);
    kit.answer(ctx, 'MONSTER');
    expect(melee(s, CASTER).now.abilities).toContainEqual({
      t: 'anti',
      keyword: 'MONSTER',
      rend: 1,
    });
    // Asked once.
    EXT.startOfRound!(ctx, 0);
    expect(kit.question(s)).toBeUndefined();
  });

  it('Abyssal Dweller: enemies on the objective cannot run, retreat or charge for the battle', () => {
    const s = kit.fresh([KING, DRYADS, DURTHU]);
    const [here] = s.objectives.map((o) =>
      scenario.battlefield.objectives.find((x) => x.id === o.id),
    );
    placeUnit(scenario, s, KING, here!.x, here!.y);
    placeUnit(scenario, s, DRYADS, here!.x, here!.y);
    placeUnit(scenario, s, DURTHU, here!.x > 30 ? 5 : 55, 5);
    const ctx = kit.use(s, KING, ID.ABYSSAL_DWELLER_ID);
    kit.answer(ctx, here!.id);
    const held = { cannotRun: true, cannotRetreat: true, cannotCharge: true };
    expect(grants(s, DRYADS)).toMatchObject(held);
    expect(grants(s, DURTHU).cannotCharge).toBeUndefined();
    expect(grants(s, KING).cannotCharge).toBeUndefined();
    s.round += 1;
    expect(() => kit.use(s, KING, ID.ABYSSAL_DWELLER_ID)).toThrow();
  });

  it("Cursed Lineage: a dice for each point of the opponent's fury level, 1 mortal on each 3+", () => {
    const s = kit.fresh([RENDER, DRYADS], 'end');
    kit.near(s, RENDER, DRYADS, 11);
    s.players[1].furyLevel = 0;
    expect(kit.atEnd(s, RENDER, ID.CURSED_LINEAGE_ID)).toBeUndefined();
    s.players[1].furyLevel = 4;
    expect(kit.atEnd(s, RENDER, ID.CURSED_LINEAGE_ID)).toEqual([DRYADS]);
    kit.end(s, RENDER, ID.CURSED_LINEAGE_ID, DRYADS, [3, 2, 6, 1]);
    expect(kit.hurt(s, DRYADS)).toBe(2);
    s.active = 1;
    expect(kit.atEnd(s, RENDER, ID.CURSED_LINEAGE_ID)).toBeUndefined();
  });

  it('Adherent of Kir-Nadarr: 1 rage dice or a 3+; negative hit and wound modifiers are ignored', () => {
    const s = kit.fresh([MASTER, THRALLS, DRYADS, DURTHU]);
    kit.near(s, MASTER, DRYADS, 8);
    s.players[0].rageDice = 1;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    const ctx = kit.use(s, MASTER, ID.KIR_NADARR_ID, DRYADS);
    kit.answer(ctx, 'spend');
    expect([s.players[0].rageDice, s.players[1].furyLevel]).toEqual([0, 2]);
    // Covering Fire stands in for any -1 to hit.
    const mods = (target: string, mode: 'fight' | 'shoot' = 'fight') =>
      attackModifiers(scenario, s, {
        attacker: s.units[THRALLS]!,
        target: s.units[target]!,
        weapon: melee(s, THRALLS).printed,
        mode,
        coveringFire: true,
      }).filter((m) => m.stat === 'hit' && m.source === 'Covering Fire').length;
    expect([mods(DRYADS), mods(DURTHU), mods(DRYADS, 'shoot')]).toEqual([0, 1, 1]);
    s.units[MASTER]!.abilitiesUsed = [];
    s.effects = s.effects!.filter((e) => e.id !== ID.KIR_NADARR_ID);
    kit.use(s, MASTER, ID.KIR_NADARR_ID, DRYADS, [2]);
    expect(mods(DRYADS)).toBe(1);
  });
});

describe('Idoneth artefacts of power (ID4)', () => {
  it('Lifekelp Pod: Heal (D3) for each Cavalry unit within 3"', () => {
    const s = kit.fresh([KING, MORRSARR, ALLOPEX, DRYADS], 'movement');
    kit.near(s, KING, MORRSARR, 2);
    placeUnit(scenario, s, ALLOPEX, 50, 40);
    for (const id of [KING, MORRSARR, ALLOPEX]) s.units[id]!.damage = 2;
    kit.use(s, KING, ID.LIFEKELP_POD_ID, undefined, [1, 3]);
    expect([KING, MORRSARR, ALLOPEX].map((id) => s.units[id]!.damage)).toEqual([1, 0, 2]);
  });

  it('Dritchleech: -1 to casts for enemy Wizards within 18", Heal (1) for each failed spell', () => {
    const s = kit.fresh([CASTER, ALARIELLE, DRYADS], 'hero', 1);
    kit.near(s, CASTER, ALARIELLE, 17);
    expect(grants(s, ALARIELLE).castingRollBonus).toBe(-1);
    expect(grants(s, DRYADS).castingRollBonus).toBeUndefined();
    s.units[CASTER]!.damage = 3;
    const cast = (success: boolean): GameEvent => ({
      t: 'cast',
      unit: ALARIELLE,
      ability: 'x',
      dice: [2, 3],
      total: 4,
      targetValue: 7,
      success,
      miscast: false,
    });
    kit.after(s, [cast(true)]);
    expect(s.units[CASTER]!.damage).toBe(3);
    kit.after(s, [cast(false)]);
    expect(s.units[CASTER]!.damage).toBe(2);
    kit.near(s, CASTER, ALARIELLE, 20);
    expect(grants(s, ALARIELLE).castingRollBonus).toBeUndefined();
  });

  it('Armour of the Cythai: -1 to hit for enemies in combat with a bearer that did not charge', () => {
    const s = kit.fresh([MASTER, THRALLS, DRYADS], 'combat');
    kit.near(s, MASTER, DRYADS, 1);
    // Whatever they attack.
    expect(kit.mods(s, DRYADS, MASTER)).toEqual(['hit:Armour of the Cythai=-1']);
    expect(kit.mods(s, DRYADS, THRALLS)).toContain('hit:Armour of the Cythai=-1');
    s.units[MASTER]!.charged = true;
    expect(kit.mods(s, DRYADS, MASTER)).toEqual([]);
  });
});

describe('Ethersea Companions (ID4)', () => {
  it('Ironshell Barnacles: -1 Damage on Infantry, -1 Rend on Cavalry, no slowing a Monster', () => {
    const s = kit.fresh([THRALLS, ALLOPEX, LEVIADON, DURTHU]);
    const mods = (target: string, rend: number, damage: number) =>
      attackModifiers(scenario, s, {
        attacker: s.units[DURTHU]!,
        target: s.units[target]!,
        weapon: {
          ...melee(s, DURTHU).printed,
          abilities: [],
          rend,
          damage: { n: 0, sides: 0, plus: damage },
        },
        mode: 'fight',
      }).map((m) => `${m.stat}=${m.value}`);
    expect(mods(THRALLS, 2, 3)).toEqual(['damage=-1']);
    expect(mods(THRALLS, 2, 1)).toEqual([]);
    expect(mods(ALLOPEX, 2, 3)).toEqual(['rend=-1']);
    expect(mods(ALLOPEX, 0, 3)).toEqual([]);
    expect(mods(LEVIADON, 2, 3)).toEqual([]);
    expect(grants(s, LEVIADON).ignoreNegativeMoveRolls).toBe(true);
    // Any -2 to charge rolls has no effect on the Leviadon.
    s.effects!.push({
      id: '9f07-7aba-d200-7a8b',
      name: 'x',
      sourceUnit: DURTHU,
      targetUnit: LEVIADON,
      owner: 1,
      expires: 'battle',
    });
    expect(grants(s, LEVIADON).chargeRollModifier).toBe(0);
  });

  it('Stonefoot Anemone: on a 3+ a visible enemy within 12" cannot move this turn', () => {
    const s = kit.fresh([REAVERS, DRYADS], 'movement');
    kit.near(s, REAVERS, DRYADS, 11);
    kit.use(s, REAVERS, ID.ANEMONE_ID, DRYADS, [2]);
    expect(grants(s, DRYADS).cannotMove).toBeUndefined();
    s.units[REAVERS]!.abilitiesUsed = [];
    const ctx = kit.use(s, REAVERS, ID.ANEMONE_ID, DRYADS, [3]);
    expect(grants(s, DRYADS).cannotMove).toBe(true);
    expect(notes(ctx.events).join()).toContain('cannot move');
  });

  it('Aqshian Sea Nettles: the enemy that charged must fight first, toward and at the bearer', () => {
    const s = kit.fresh([MORRSARR, THRALLS, DRYADS, DURTHU], 'charge', 1);
    kit.near(s, MORRSARR, DRYADS, 0.5);
    kit.near(s, THRALLS, DURTHU, 0.5, 20, 34);
    s.players[0].rageDice = 1;
    expect(() => kit.use(s, MORRSARR, ID.SEA_NETTLES_ID, DRYADS)).toThrow();
    s.units[DRYADS]!.charged = true;
    kit.use(s, MORRSARR, ID.SEA_NETTLES_ID, DRYADS);
    expect(s.players[0].rageDice).toBe(0);
    s.phase = 'combat';
    expect(eligibleFighters(scenario, s, 1).map((u) => u.id)).toEqual([DRYADS]);
    expect(pileInTarget(scenario, s, s.units[DRYADS]!)).toBe(MORRSARR);
    s.units[DRYADS]!.fought = true;
    expect(eligibleFighters(scenario, s, 1).map((u) => u.id)).toEqual([DURTHU]);
  });
});
