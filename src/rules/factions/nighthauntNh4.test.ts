import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  abilityWeapon,
  controlScoreBonusOf,
  effectHidesUnit,
  getAbility,
  pileInTarget,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { NEXUS_PIECES } from '../../data/profile.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { nighthauntKit, notes } from './nighthaunt.fixtures.js';
import * as NH from './nighthaunt.js';
import { nexusesOf, NIGHTHAUNT_EXTENSION as EXT, readState } from './nighthauntCore.js';

const kit = nighthauntKit(
  [
    {
      name: 'Krulghast Cruciator',
      regiment: 0,
      general: true,
      enhancements: ['Lightshard of the Harvest Moon', 'Ruler of the Spectral Hosts'],
    },
    { name: 'Chainrasps', regiment: 0 },
    {
      name: 'Guardian of Souls',
      regiment: 1,
      enhancements: ['Tome of the Restless Crypts', 'Deathly Possessor'],
    },
    { name: 'Spirit Torment', regiment: 1, enhancements: ['Ethereal Fetters', 'Shadowy Aura'] },
    { name: 'Lord Executioner', regiment: 2, enhancements: ['Mirror of Echoing Failures'] },
    { name: 'Scriptor Mortis', regiment: 2, enhancements: ['Urn of Despondency'] },
    { name: 'Lord Vitriolic', regiment: 3, enhancements: ['Brazier of Nagashizzar'] },
    { name: 'Bladegheist Revenants', regiment: 3, enhancements: ['Vociferous Defamers'] },
    { name: 'Dreadscythe Harridans', regiment: 3, enhancements: ['Cowards and Deserters'] },
    { name: 'Grimghast Reapers', regiment: 3, enhancements: ['Backstabbing Betrayers'] },
    { name: 'Nagash, Supreme Lord of the Undead', regiment: 4 },
  ],
  { factionTerrain: 'Nexus of Grief' },
);
const { scenario, engine } = kit;
const [KRULGHAST, RASPS, GUARDIAN, TORMENT, EXECUTIONER, SCRIPTOR, VITRIOLIC] = [
  '0:0',
  '0:1',
  '0:2',
  '0:3',
  '0:4',
  '0:5',
  '0:6',
] as const;
const [BLADES, HARRIDANS, REAPERS, NAGASH] = ['0:7', '0:8', '0:9', '0:10'] as const;
const NEXUS = '0:terrain';
const [ALARIELLE, DURTHU, DRYCHA, SPITES, WARSONG, DRYADS] = [
  '1:0',
  '1:2',
  '1:3',
  '1:4',
  '1:5',
  '1:6',
] as const;

type Place = Extract<Frame, { t: 'place' }>;
const top = (s: GameState) => s.stack[s.stack.length - 1];
const place = (s: GameState) => top(s) as Place;
const slay = (s: GameState, id: string, n: number) => {
  for (const m of s.units[id]!.models.slice(-n)) m.alive = false;
};
const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);
const sword = (s: GameState, id: string, i = 0) => {
  const w = profileOf(scenario, s.units[id]!).weapons.filter((x) => x.kind === 'melee')[i]!;
  return { printed: w, now: abilityWeapon(scenario, s, s.units[id]!, w) };
};
const more = (s: GameState, id: string) =>
  sword(s, id).now.attacks.plus - sword(s, id).printed.attacks.plus;

describe('Nighthaunt battle traits (NH4)', () => {
  it('registers every trait, formation, enhancement and Nexus ability under its BSData id', () => {
    const f = FACTIONS['nighthaunt']!;
    const all = [
      ...f.battleTraits,
      ...f.battleFormations.flatMap((x) => x.abilities),
      ...f.enhancements.flatMap((g) => g.options.map((e) => e.ability)),
      ...f.warscrolls.find((w) => w.name === 'Nexus of Grief')!.abilities,
    ];
    expect(all).toHaveLength(23);
    for (const a of all)
      expect([a.name, getAbility(a.id)?.name, getAbility(a.id)?.bsdata]).toEqual([
        a.name,
        a.name,
        true,
      ]);
  });

  it('Ethereal: negative modifiers to saves do nothing, but not for Nagash', () => {
    const s = kit.fresh([RASPS, NAGASH, NEXUS, DRYADS]);
    expect(grants(s, RASPS).ignoreNegativeSaveModifiers).toBe(true);
    expect(grants(s, NAGASH).ignoreNegativeSaveModifiers).toBeUndefined();
    expect(grants(s, NEXUS).ignoreNegativeSaveModifiers).toBeUndefined();
    expect(grants(s, DRYADS).ignoreNegativeSaveModifiers).toBeUndefined();
  });

  it('Ethereal Translocation: 1 command point, not in combat, more than 9" from enemies', () => {
    const s = kit.fresh([RASPS, BLADES, DRYADS], 'movement');
    placeUnit(scenario, s, RASPS, 15, 40);
    kit.near(s, BLADES, DRYADS, 1);
    expect(kit.offered(s, RASPS)).toContain(NH.ETHEREAL_TRANSLOCATION_ID);
    expect(kit.offered(s, BLADES)).not.toContain(NH.ETHEREAL_TRANSLOCATION_ID);
    const cp = s.players[0].cp;
    kit.use(s, RASPS, NH.ETHEREAL_TRANSLOCATION_ID);
    expect(s.players[0].cp).toBe(cp - 1);
    expect(place(s)).toMatchObject({ unit: RASPS, reason: 'relocate', minEnemyGap: 9 });
    expect(kit.wrong(s, 40, 40)).toEqual([]);
    const foe = s.units[DRYADS]!.models[0]!;
    expect(kit.wrong(s, foe.x + 5, foe.y).length).toBeGreaterThan(0);
    // Set up there through the engine, the unit cannot do it twice.
    const r = engine.apply(s, { t: 'place', placement: kit.at(s, RASPS, 40, 40) });
    expect(r.state.units[RASPS]!.models[0]).toMatchObject({ x: 40, y: 40 });
    expect(kit.offered(r.state, RASPS)).not.toContain(NH.ETHEREAL_TRANSLOCATION_ID);
  });

  it('Mounting Dread: enemies in combat with Nighthaunt lose the round number of control', () => {
    const s = kit.fresh([RASPS, NEXUS, DRYADS, SPITES]);
    s.round = 3;
    kit.near(s, RASPS, DRYADS, 1);
    placeUnit(scenario, s, SPITES, 50, 40);
    const bonus = (id: string) => controlScoreBonusOf(scenario, s, s.units[id]!);
    expect(bonus(DRYADS)).toBe(-3);
    expect(bonus(SPITES)).toBe(0);
    // The Nexus of Grief is no Nighthaunt unit in combat.
    placeUnit(scenario, s, RASPS, 15, 40);
    kit.near(s, NEXUS, DRYADS, 1);
    expect(bonus(DRYADS)).toBe(0);
  });

  it('Sepulchral Apparitions: asked once as round 1 starts, up to 2 more Nexuses', () => {
    const s = kit.fresh([RASPS, NEXUS, DRYADS]);
    placeUnit(scenario, s, NEXUS, 10, 8);
    placeUnit(scenario, s, DRYADS, 30, 40);
    placeUnit(scenario, s, RASPS, 50, 4);
    s.round = 1;
    const ctx = kit.ctx(s);
    delete readState(s, 0).deployed;
    EXT.startOfRound!(ctx, 0);
    while (kit.question(s) && kit.question(s)!.key !== 'nhApparitions') kit.answer(ctx);
    kit.answer(ctx, '2');
    expect(s.stack).toHaveLength(2);
    // Each is another piece of the kit (I900): 5.5" by 3.5", 4.5" by 3.5" and 3.5" by 2.5".
    const sizes = Object.values(s.units)
      .filter((u) => u.owner === 0 && u.name.startsWith('Nexus'))
      .map((u) => profileOf(scenario, u).models[0]!.base);
    expect(sizes).toEqual(NEXUS_PIECES);
    const id = place(s).unit;
    const wrong = (x: number, y: number) => kit.wrong(s, x, y).join(' ');
    expect(wrong(17, 8)).toContain('more than 12"');
    // The first legal spot well away from the first Nexus.
    const spot = legal(s);
    const r = engine.apply(s, { t: 'place', placement: kit.at(s, id, ...spot) }).state;
    expect(nexusesOf(scenario, r, 0)).toHaveLength(2);
    // Declining the third takes it away again.
    const done = engine.apply(r, { t: 'pass' }).state;
    expect(nexusesOf(scenario, done, 0)).toHaveLength(2);
    expect(Object.values(done.units).filter((u) => u.name.startsWith('Nexus'))).toHaveLength(2);
    // It is never asked again.
    const again = kit.ctx(done);
    done.stack = [];
    EXT.startOfRound!(again, 0);
    expect(done.stack).toHaveLength(0);
  });
});

/** Some x, y at which the unit being placed can stand. */
function legal(s: GameState): [number, number] {
  for (let y = 3; y < 42; y += 1.5)
    for (let x = 4; x < 57; x += 1.5) if (kit.wrong(s, x, y).length === 0) return [x, y];
  throw new Error('no legal spot');
}

describe('The Nexus of Grief (NH4)', () => {
  it('Awful Refashioning: heals D3, or returns D3 Health of models, up to 3 units', () => {
    const s = kit.fresh([NEXUS, RASPS, KRULGHAST, BLADES, DRYADS]);
    placeUnit(scenario, s, NEXUS, 20, 20);
    placeUnit(scenario, s, RASPS, 20, 26);
    placeUnit(scenario, s, KRULGHAST, 26, 20);
    placeUnit(scenario, s, BLADES, 50, 40);
    placeUnit(scenario, s, DRYADS, 50, 10);
    slay(s, RASPS, 5);
    slay(s, BLADES, 5);
    s.units[KRULGHAST]!.damage = 3;
    const ctx = kit.end(s, NEXUS, NH.AWFUL_REFASHIONING_ID, NEXUS, [2, 3]);
    const q = kit.question(s)!;
    // Bladegheists are too far away.
    expect(q.options.map((o) => o.id).sort()).toEqual([KRULGHAST, RASPS]);
    expect(q.max).toBe(2);
    kit.answer(ctx, KRULGHAST, RASPS);
    expect(s.units[KRULGHAST]!.damage).toBe(1);
    expect(aliveCount(s.units[RASPS]!)).toBe(8);
    expect(kit.atEnd(s, NEXUS, NH.AWFUL_REFASHIONING_ID)).toBeUndefined();
  });

  it('Screams of the Penitent: enemies within 3" cannot use commands', () => {
    const s = kit.fresh([NEXUS, RASPS, DRYADS, SPITES]);
    kit.near(s, NEXUS, DRYADS, 2.9);
    placeUnit(scenario, s, SPITES, 50, 40);
    placeUnit(scenario, s, RASPS, 20, 28);
    expect(grants(s, DRYADS).cannotUseCommands).toBe(true);
    expect(grants(s, SPITES).cannotUseCommands).toBeUndefined();
    expect(grants(s, RASPS).cannotUseCommands).toBeUndefined();
  });

  it('Hungry Crypts: the Nexus is set up again within 3" of a friendly unit', () => {
    const s = kit.fresh([NEXUS, RASPS, DRYADS], 'movement');
    placeUnit(scenario, s, NEXUS, 10, 8);
    placeUnit(scenario, s, RASPS, 45, 10);
    placeUnit(scenario, s, DRYADS, 30, 40);
    expect(kit.offered(s, NEXUS)).toContain(NH.HUNGRY_CRYPTS_ID);
    kit.use(s, NEXUS, NH.HUNGRY_CRYPTS_ID);
    expect(kit.wrong(s, 20, 20).join(' ')).toContain('within 3" of a friendly unit');
    const spot = legal(s);
    const r = engine.apply(s, { t: 'place', placement: kit.at(s, NEXUS, ...spot) }).state;
    expect(r.units[NEXUS]!.models[0]).toMatchObject({ x: spot[0], y: spot[1] });
    expect(kit.offered(r, NEXUS)).not.toContain(NH.HUNGRY_CRYPTS_ID);
  });
});

describe('Nighthaunt battle formations (NH4)', () => {
  const formation = (name: string) =>
    nighthauntKit(
      [
        { name: 'Krulghast Cruciator', regiment: 0, general: true },
        { name: 'Chainrasps', regiment: 0 },
        { name: 'Bladegheist Revenants', regiment: 0 },
      ],
      { formation: name },
    );

  it('Vanish and Reappear: a unit in combat moves its Move plus a dice through combat', () => {
    const s = kit.fresh([RASPS, BLADES, DRYADS], 'movement');
    kit.near(s, RASPS, DRYADS, 1);
    placeUnit(scenario, s, BLADES, 15, 40);
    expect(kit.offered(s, RASPS)).toContain(NH.VANISH_ID);
    expect(kit.offered(s, BLADES)).not.toContain(NH.VANISH_ID);
    kit.use(s, RASPS, NH.VANISH_ID, undefined, [4]);
    expect(place(s)).toMatchObject({ unit: RASPS, allowance: 12, throughCombat: true });
    // To the far side of the Dryads, still in combat with them.
    const from = s.units[RASPS]!.models[0]!;
    const past = [7, 8, 9, 10, 11].flatMap((x) =>
      [-6, -5, -4, 0, 4, 5, 6].map((y) => kit.wrong(s, from.x + x, from.y + y)),
    );
    expect(past).toContainEqual([]);
    expect(kit.wrong(s, from.x + 13, from.y).length).toBeGreaterThan(0);
    expect(s.units[RASPS]!.moved).toBe('normal');
  });

  it('There Is No Escape: +1 Rend in combat against 1 condemned enemy unit', () => {
    const k = formation('Death Stalkers');
    const s = k.fresh(['0:0', '0:1', '0:2', DRYADS, SPITES]);
    k.near(s, '0:1', DRYADS, 1);
    k.use(s, '0:0', NH.NO_ESCAPE_ID, DRYADS);
    expect(k.mods(s, '0:1', DRYADS)).toContain('rend:There Is No Escape=1');
    expect(k.mods(s, '0:1', SPITES).join()).not.toContain('No Escape');
    // Not another while it stands; again once it is destroyed.
    s.players[0].usedOncePerTurn = [];
    expect(k.offered(s, '0:0')).not.toContain(NH.NO_ESCAPE_ID);
    s.units[DRYADS]!.status = 'destroyed';
    expect(k.offered(s, '0:0')).toContain(NH.NO_ESCAPE_ID);
  });

  it('Lethal Rancour: Anti-charge (+1 Rend) for up to 2 units in the enemy hero phase', () => {
    const k = formation('Royal Procession');
    const s = k.fresh(['0:0', '0:1', '0:2', DRYADS]);
    expect(k.offered(s, '0:0')).not.toContain(NH.LETHAL_RANCOUR_ID);
    s.active = 1;
    const ctx = k.use(s, '0:0', NH.LETHAL_RANCOUR_ID);
    k.answer(ctx, '0:1', '0:2');
    const blade = (id: string) => {
      const w = profileOf(k.scenario, s.units[id]!).weapons.find((x) => x.kind === 'melee')!;
      return abilityWeapon(k.scenario, s, s.units[id]!, w).abilities;
    };
    const anti = { t: 'anti', keyword: 'CHARGE', rend: 1 };
    expect(blade('0:1')).toContainEqual(anti);
    expect(blade('0:2')).toContainEqual(anti);
    expect(blade('0:0')).not.toContainEqual(anti);
  });

  it('Petrify: enemies in combat with the Hero cannot retreat', () => {
    const k = formation('Shrieker Host');
    const s = k.fresh(['0:0', '0:1', DRYADS, SPITES]);
    s.active = 1;
    k.near(s, '0:0', DRYADS, 1);
    placeUnit(k.scenario, s, SPITES, 50, 40);
    expect(k.targetsOf(s, '0:0', NH.PETRIFY_ID)).toEqual(['0:0']);
    k.use(s, '0:0', NH.PETRIFY_ID, '0:0');
    expect(unitGrants(k.scenario, s, s.units[DRYADS]!).cannotRetreat).toBe(true);
    expect(unitGrants(k.scenario, s, s.units[SPITES]!).cannotRetreat).toBeUndefined();
  });
});

describe('Nighthaunt heroic traits (NH4)', () => {
  it('Deathly Possessor: on a 3+ an enemy Hero attacks a unit of its own army', () => {
    const s = kit.fresh([GUARDIAN, DURTHU, DRYADS], 'combat');
    kit.near(s, GUARDIAN, DURTHU, 1);
    const d = s.units[DURTHU]!.models[0]!;
    expect(kit.targetsOf(s, GUARDIAN, NH.DEATHLY_POSSESSOR_ID)).toEqual([]);
    kit.near(s, DURTHU, DRYADS, 0.5, d.x, d.y);
    expect(kit.targetsOf(s, GUARDIAN, NH.DEATHLY_POSSESSOR_ID)).toEqual([DURTHU]);
    const miss = structuredClone(s);
    kit.answer(kit.use(miss, GUARDIAN, NH.DEATHLY_POSSESSOR_ID, DURTHU, [2]), DRYADS);
    expect(miss.stack).toHaveLength(0);
    const hit = structuredClone(s);
    const ctx = kit.use(hit, GUARDIAN, NH.DEATHLY_POSSESSOR_ID, DURTHU, [3]);
    kit.answer(ctx, DRYADS);
    const q = kit.question(hit);
    if (q) kit.answer(ctx, q.defaults![0]!);
    expect(notes(ctx.events).join()).toContain('turns on Dryads');
  });

  it('Deathly Possessor: the engine resolves the attacks, and the Hero can still fight', () => {
    const start = kit.fresh([GUARDIAN, DURTHU, DRYADS], 'combat');
    kit.near(start, GUARDIAN, DURTHU, 1);
    const d = start.units[DURTHU]!.models[0]!;
    kit.near(start, DURTHU, DRYADS, 0.5, d.x, d.y);
    kit.use(start, GUARDIAN, NH.DEATHLY_POSSESSOR_ID, DURTHU);
    let struck = false;
    for (let seed = 1; seed < 20 && !struck; seed++) {
      let state = structuredClone(start);
      state.rng = seed * 7919;
      const events: GameEvent[] = [];
      for (let i = 0; i < 6 && (i === 0 || state.stack.length > 0); i++) {
        const r = engine.apply(state, engine.defaultAction(state)!);
        state = r.state;
        events.push(...r.events);
      }
      struck = events.some(
        (e) => e.t === 'attacks' && e.attacker === DURTHU && e.target === DRYADS,
      );
      if (struck) expect(state.units[DURTHU]!.fought).toBe(false);
    }
    expect(struck).toBe(true);
  });

  it('Ruler of the Spectral Hosts: D3 for each of up to 3 units, on a 2+', () => {
    const s = kit.fresh([KRULGHAST, RASPS, BLADES, HARRIDANS, GUARDIAN, DRYADS]);
    placeUnit(scenario, s, KRULGHAST, 20, 20);
    placeUnit(scenario, s, RASPS, 20, 15);
    placeUnit(scenario, s, BLADES, 20, 25);
    placeUnit(scenario, s, HARRIDANS, 50, 40);
    placeUnit(scenario, s, GUARDIAN, 23, 20);
    slay(s, RASPS, 5);
    slay(s, HARRIDANS, 5);
    s.units[BLADES]!.damage = 1;
    s.units[GUARDIAN]!.damage = 2;
    const ctx = kit.use(s, KRULGHAST, NH.RULER_ID, undefined, [1, 3]);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([RASPS, BLADES]);
    kit.answer(ctx, RASPS, BLADES);
    expect(aliveCount(s.units[RASPS]!)).toBe(5);
    expect(s.units[BLADES]!.damage).toBe(0);
  });

  it('Shadowy Aura: hides Infantry and Cavalry within 6" from enemies more than 9" away', () => {
    const s = kit.fresh([TORMENT, BLADES, REAPERS, DRYADS]);
    placeUnit(scenario, s, TORMENT, 20, 20);
    placeUnit(scenario, s, BLADES, 20, 22);
    placeUnit(scenario, s, REAPERS, 20, 40);
    placeUnit(scenario, s, DRYADS, 45, 20);
    const hidden = (id: string) => effectHidesUnit(scenario, s, s.units[DRYADS]!, s.units[id]!);
    expect(hidden(BLADES)).toBe(true);
    expect(hidden(TORMENT)).toBe(true);
    expect(hidden(REAPERS)).toBe(false);
    kit.near(s, BLADES, DRYADS, 8, 20, 22);
    expect(hidden(BLADES)).toBe(false);
  });
});

describe('Nighthaunt artefacts of power (NH4)', () => {
  it('Tome of the Restless Crypts: 1 more Nexus while there are fewer than 3', () => {
    const s = kit.fresh([GUARDIAN, NEXUS, DRYADS], 'movement');
    placeUnit(scenario, s, NEXUS, 10, 8);
    placeUnit(scenario, s, GUARDIAN, 45, 10);
    placeUnit(scenario, s, DRYADS, 30, 40);
    kit.use(s, GUARDIAN, NH.TOME_ID);
    const id = place(s).unit;
    expect(kit.wrong(s, 20, 20).join(' ')).toContain('within 3" of a friendly unit');
    // Declined, it is not used up.
    const no = engine.apply(s, { t: 'pass' }).state;
    expect(no.units[id]).toBeUndefined();
    expect(kit.offered(no, GUARDIAN)).toContain(NH.TOME_ID);
    const r = engine.apply(s, { t: 'place', placement: kit.at(s, id, ...legal(s)) }).state;
    expect(nexusesOf(scenario, r, 0)).toHaveLength(2);
    expect(kit.offered(r, GUARDIAN)).not.toContain(NH.TOME_ID);
  });

  it('Tome of the Restless Crypts: a demolished Nexus leaves room for a new one', () => {
    const s = kit.fresh([GUARDIAN, DRYADS], 'movement');
    placeUnit(scenario, s, GUARDIAN, 45, 10);
    expect(kit.offered(s, GUARDIAN)).toContain(NH.TOME_ID);
  });

  it('Ethereal Fetters: the enemy must pile in toward the bearer', () => {
    const s = kit.fresh([TORMENT, DRYADS], 'combat');
    kit.near(s, TORMENT, DRYADS, 1);
    kit.use(s, TORMENT, NH.FETTERS_ID, DRYADS);
    expect(pileInTarget(scenario, s, s.units[DRYADS]!)).toBe(TORMENT);
  });

  it('Urn of Despondency: spends rage dice to move that many D6 into combat', () => {
    const s = kit.fresh([SCRIPTOR, DRYADS, SPITES], 'combat');
    kit.near(s, SCRIPTOR, DRYADS, 6);
    placeUnit(scenario, s, SPITES, 50, 40);
    s.players[0].rageDice = 3;
    s.players[0].furyLevel = 4;
    s.players[1].furyLevel = 2;
    expect(kit.targetsOf(s, SCRIPTOR, NH.URN_ID)).toEqual([]);
    const offered = () =>
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) => o.abilityId === NH.URN_ID);
    expect(offered()).toBe(false);
    slay(s, DRYADS, 1);
    expect(offered()).toBe(true);
    const ctx = kit.use(s, SCRIPTOR, NH.URN_ID, undefined, [4, 5]);
    kit.answer(ctx, '2');
    expect(s.players[0].rageDice).toBe(1);
    expect(s.players[1].furyLevel).toBe(3);
    expect(place(s)).toMatchObject({ allowance: 9, endInCombatWith: [DRYADS] });
    const at = s.units[SCRIPTOR]!.models[0]!;
    expect(kit.wrong(s, at.x + 1, at.y).length).toBeGreaterThan(0);
    expect(kit.wrong(s, at.x + 5, at.y)).toEqual([]);
  });

  it('Lightshard of the Harvest Moon: +1 Attacks within 12", once per battle', () => {
    const s = kit.fresh([KRULGHAST, BLADES, HARRIDANS, DRYADS], 'combat');
    placeUnit(scenario, s, BLADES, 20, 28);
    placeUnit(scenario, s, HARRIDANS, 50, 40);
    placeUnit(scenario, s, KRULGHAST, 20, 22);
    placeUnit(scenario, s, DRYADS, 40, 10);
    const offered = () =>
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) => o.abilityId === NH.LIGHTSHARD_ID);
    expect(offered()).toBe(false);
    kit.near(s, KRULGHAST, DRYADS, 1);
    kit.use(s, KRULGHAST, NH.LIGHTSHARD_ID);
    expect(more(s, BLADES)).toBe(1);
    expect(more(s, KRULGHAST)).toBe(1);
    expect(more(s, HARRIDANS)).toBe(0);
    s.players[0].usedOncePerTurn = [];
    expect(offered()).toBe(false);
  });

  it('Mirror of Echoing Failures: -1 to enemy casting, 1 mortal damage for a failure', () => {
    const s = kit.fresh([EXECUTIONER, ALARIELLE, DRYCHA, WARSONG]);
    placeUnit(scenario, s, EXECUTIONER, 20, 22);
    kit.near(s, EXECUTIONER, ALARIELLE, 6);
    placeUnit(scenario, s, WARSONG, 20, 30);
    placeUnit(scenario, s, DRYCHA, 55, 40);
    s.active = 1;
    const def = getAbility(NH.MIRROR_ID)!;
    const u = (id: string) => s.units[id]!;
    def.onEnemyMagicDeclared!(kit.ctx(s, [2]), u(EXECUTIONER), u(ALARIELLE));
    expect(grants(s, ALARIELLE).castingBonus).toBe(-1);
    expect(grants(s, WARSONG).castingBonus).toBe(-1);
    expect(grants(s, DRYCHA).castingBonus ?? 0).toBe(0);
    // Once per phase.
    s.effects = s.effects!.filter((e) => !e.id.includes(NH.MIRROR_ID));
    def.onEnemyMagicDeclared!(kit.ctx(s, [3]), u(EXECUTIONER), u(ALARIELLE));
    expect(grants(s, ALARIELLE).castingBonus ?? 0).toBe(0);
  });

  it('Mirror of Echoing Failures: works on a spell cast through the engine', () => {
    const s = kit.fresh([EXECUTIONER, ALARIELLE]);
    kit.near(s, EXECUTIONER, ALARIELLE, 6);
    s.active = 1;
    let failures = 0;
    for (let seed = 1; seed < 40 && failures < 2; seed++) {
      const start = structuredClone(s);
      start.rng = seed * 7919;
      const spell = engine
        .unitOptions(start, ALARIELLE)
        .find((o) => o.t === 'ability' && o.kind === 'spell' && o.targets?.includes(EXECUTIONER));
      if (spell?.t !== 'ability') throw new Error('Alarielle has no spell for this');
      const r = engine.apply(start, {
        t: 'ability',
        unit: ALARIELLE,
        abilityId: spell.abilityId,
        target: EXECUTIONER,
      });
      const cast = r.events.find((e) => e.t === 'cast');
      if (cast?.t !== 'cast' || cast.success || cast.miscast) continue;
      failures++;
      const mirrored = r.state.effects!.some((e) => e.id.includes(NH.MIRROR_ID));
      const hurt = r.events.some((e) => JSON.stringify(e).includes('Mirror of Echoing Failures'));
      expect(hurt).toBe(true);
      const damage = r.events.filter(
        (e) => e.t === 'damage' && e.source === 'Mirror of Echoing Failures',
      );
      expect(damage.length).toBe(mirrored ? 1 : 0);
    }
    expect(failures).toBeGreaterThan(0);
  });

  it('Brazier of Nagashizzar: Infantry within 12" redeploy at least 4"', () => {
    const s = kit.fresh([VITRIOLIC, BLADES, REAPERS]);
    placeUnit(scenario, s, VITRIOLIC, 20, 20);
    placeUnit(scenario, s, BLADES, 20, 25);
    placeUnit(scenario, s, REAPERS, 50, 40);
    expect(grants(s, BLADES).redeployMinimum).toBe(4);
    expect(grants(s, REAPERS).redeployMinimum).toBeUndefined();
  });
});

describe('Crimes of the Condemned (NH4)', () => {
  it('Vociferous Defamers: +1 to casting near the unit, +2 while it fights a Wizard', () => {
    const s = kit.fresh([BLADES, GUARDIAN, RASPS, ALARIELLE]);
    placeUnit(scenario, s, BLADES, 20, 22);
    placeUnit(scenario, s, GUARDIAN, 20, 27);
    placeUnit(scenario, s, RASPS, 20, 17);
    placeUnit(scenario, s, ALARIELLE, 50, 40);
    expect(grants(s, GUARDIAN).castingRollBonus).toBe(1);
    expect(grants(s, RASPS).castingRollBonus).toBeUndefined();
    kit.near(s, BLADES, ALARIELLE, 1);
    expect(grants(s, GUARDIAN).castingRollBonus).toBe(2);
  });

  it('Backstabbing Betrayers: +1 Attacks more than 12" from other friendly units', () => {
    const s = kit.fresh([REAPERS, RASPS, NEXUS]);
    placeUnit(scenario, s, REAPERS, 20, 22);
    placeUnit(scenario, s, RASPS, 50, 40);
    placeUnit(scenario, s, NEXUS, 20, 30);
    expect(more(s, REAPERS)).toBe(1);
    placeUnit(scenario, s, RASPS, 20, 32);
    expect(more(s, REAPERS)).toBe(0);
  });

  it('Cowards and Deserters: after it fights, a move out of combat on a 3+', () => {
    const s = kit.fresh([HARRIDANS, DRYADS], 'combat');
    kit.near(s, HARRIDANS, DRYADS, 1);
    s.stack = [{ t: 'targets', unit: HARRIDANS, mode: 'fight' }];
    kit.after(s, []);
    expect(readState(s, 0).fight).toMatchObject({ unit: HARRIDANS });
    s.stack = [];
    s.players[0].rageDice = 1;
    const ctx = kit.after(s, [kit.attacks(HARRIDANS, DRYADS)], [2]);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual(['roll', 'rage']);
    kit.answer(ctx, 'rage');
    expect(s.players[0].rageDice).toBe(0);
    expect(place(s)).toMatchObject({ unit: HARRIDANS, allowance: 8, leaveCombat: true });
    const at = s.units[HARRIDANS]!.models[0]!;
    expect(kit.wrong(s, at.x - 7, at.y)).toEqual([]);
    expect(kit.wrong(s, at.x, at.y).length).toBeGreaterThan(0);
  });
});
