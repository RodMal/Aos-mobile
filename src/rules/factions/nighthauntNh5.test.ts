import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  controlScoreBonusOf,
  getAbility,
  unitGrants,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { remainingPowerLevel } from '../../engine/abilities/magic.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { nighthauntKit, notes, registersWarscrolls } from './nighthaunt.fixtures.js';
import { NIGHTHAUNT_EXTENSION as EXT, readState } from './nighthauntCore.js';
import * as NH from './nighthauntHeroes.js';

const kit = nighthauntKit([
  { name: 'Krulghast Cruciator', regiment: 0, general: true },
  { name: 'Lord Vitriolic', regiment: 0 },
  { name: 'Knight of Shrouds', regiment: 0 },
  { name: 'Knight of Shrouds on Ethereal Steed', regiment: 0 },
  { name: 'Guardian of Souls', regiment: 1 },
  { name: 'Lord Executioner', regiment: 1 },
  { name: 'Kurdoss Valentian, the Craven King', regiment: 1 },
  { name: 'Scriptor Mortis', regiment: 1 },
  { name: 'Tomb Banshee', regiment: 2 },
  { name: 'Spirit Torment', regiment: 2 },
  { name: 'Cairn Wraith', regiment: 2 },
  { name: 'Awlrach the Drowner', regiment: 2 },
  { name: 'Reikenor the Grimhailer', regiment: 3 },
  { name: 'Lady Olynder, Mortarch of Grief', regiment: 3 },
  { name: 'Nagash, Supreme Lord of the Undead', regiment: 3 },
  { name: 'Chainrasps', regiment: 3 },
  { name: 'Hexwraiths', regiment: 4 },
  { name: 'Craventhrone Guard', regiment: 4 },
  { name: 'Myrmourn Banshees', regiment: 4 },
  { name: 'Grimghast Reapers', regiment: 4 },
]);
const { scenario, engine } = kit;
const ids = [...Array(20).keys()].map((i) => `0:${i}`) as `0:${number}`[];
const [KRULGHAST, VITRIOLIC, KNIGHT, RIDER, GUARDIAN] = ids as [
  string,
  string,
  string,
  string,
  string,
];
const [EXECUTIONER, KURDOSS, SCRIPTOR, BANSHEE, TORMENT] = ids.slice(5) as [
  string,
  string,
  string,
  string,
  string,
];
const [WRAITH, AWLRACH, REIKENOR, OLYNDER, NAGASH] = ids.slice(10) as [
  string,
  string,
  string,
  string,
  string,
];
const [RASPS, HEXWRAITHS, CRAVENTHRONE, MYRMOURN, REAPERS] = ids.slice(15) as [
  string,
  string,
  string,
  string,
  string,
];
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
const put = (s: GameState, id: string, x: number, y: number) => placeUnit(scenario, s, id, x, y);
const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);
const damage = (events: GameEvent[], source: string) =>
  events.reduce((n, e) => n + (e.t === 'damage' && e.source === source ? e.amount : 0), 0);
const slay = (s: GameState, id: string, n: number) => {
  for (const m of s.units[id]!.models.slice(-n)) m.alive = false;
};
const destroy = (s: GameState, id: string) => {
  s.units[id]!.status = 'destroyed';
  for (const m of s.units[id]!.models) m.alive = false;
};

describe('Nighthaunt Heroes (NH5)', () => {
  registersWarscrolls(
    [
      'Krulghast Cruciator',
      'Lord Vitriolic',
      'Knight of Shrouds',
      'Knight of Shrouds on Ethereal Steed',
      'Guardian of Souls',
      'Lord Executioner',
      'Kurdoss Valentian, the Craven King',
      'Scriptor Mortis',
      'Tomb Banshee',
      'Spirit Torment',
      'Cairn Wraith',
      'Awlrach the Drowner',
      'Reikenor the Grimhailer',
      'Lady Olynder, Mortarch of Grief',
      'Nagash, Supreme Lord of the Undead',
    ],
    'nighthaunt',
  );

  describe('Lord Vitriolic: Spectral Alchemy', () => {
    const brew = (target: string, pick: string, dice: number[] = []) => {
      const s = kit.fresh([VITRIOLIC, target, SPITES], 'shooting');
      kit.near(s, VITRIOLIC, target, 8);
      const at = s.units[target]!.models[0]!;
      kit.near(s, target, SPITES, 2, at.x, at.y);
      // Its shot has damaged the target: no roll is needed.
      kit.after(s, [kit.attacks(VITRIOLIC, target, 'shoot')]);
      const ctx = kit.use(s, VITRIOLIC, NH.SPECTRAL_ALCHEMY_ID, target, dice);
      const options = kit.question(s)!.options.map((o) => o.id);
      kit.answer(ctx, pick);
      return { s, ctx, options };
    };

    it('needs a 3+ against a unit its shot did not damage, within 10"', () => {
      const s = kit.fresh([VITRIOLIC, DRYADS, SPITES], 'shooting');
      kit.near(s, VITRIOLIC, DRYADS, 9);
      put(s, SPITES, 55, 40);
      expect(kit.targetsOf(s, VITRIOLIC, NH.SPECTRAL_ALCHEMY_ID)).toEqual([DRYADS]);
      const miss = structuredClone(s);
      kit.use(miss, VITRIOLIC, NH.SPECTRAL_ALCHEMY_ID, DRYADS, [2]);
      expect(miss.stack).toHaveLength(0);
      kit.use(s, VITRIOLIC, NH.SPECTRAL_ALCHEMY_ID, DRYADS, [3]);
      expect(kit.question(s)!.options.map((o) => o.id)).toEqual(['fug', 'ward']);
    });

    it('Acidic Fug: D3 mortal damage', () => {
      expect(kit.hurt(brew(DRYADS, 'fug', [3]).s, DRYADS)).toBe(3);
    });

    it('Corrosive Mist: 1 mortal damage on each enemy in the target combat range', () => {
      const { s } = brew(DRYADS, 'mist');
      expect(kit.hurt(s, SPITES)).toBe(1);
      expect(kit.hurt(s, DRYADS)).toBe(0);
    });

    it('Choking Vapours: -1 power level for a Wizard until your next turn', () => {
      const { s } = brew(DRYCHA, 'choke');
      expect(remainingPowerLevel(scenario, s.units[DRYCHA]!)).toBe(0);
      s.active = 1;
      EXT.startOfTurn!(kit.ctx(s), 0);
      expect(remainingPowerLevel(scenario, s.units[DRYCHA]!)).toBe(0);
      s.active = 0;
      EXT.startOfTurn!(kit.ctx(s), 0);
      expect(remainingPowerLevel(scenario, s.units[DRYCHA]!)).toBe(1);
    });

    it('Fear-laced Hallucinogen: D3 ritual points from a Priest', () => {
      const s = kit.fresh([VITRIOLIC, WARSONG], 'shooting');
      s.units[WARSONG]!.ritualPoints = 5;
      kit.near(s, VITRIOLIC, WARSONG, 8);
      const ctx = kit.use(s, VITRIOLIC, NH.SPECTRAL_ALCHEMY_ID, WARSONG, [6, 2]);
      kit.answer(ctx, 'fear');
      expect(s.units[WARSONG]!.ritualPoints).toBe(3);
    });

    it('Unholy Prescription: no ward rolls for the turn', () => {
      expect(grants(brew(ALARIELLE, 'ward').s, ALARIELLE).disableWard).toBe(true);
    });

    it('Phantasmal Solvent: 6 mortal damage on a target with no Move', () => {
      const s = kit.fresh([VITRIOLIC, DRYADS], 'shooting');
      kit.near(s, VITRIOLIC, DRYADS, 8);
      const still = scenario.armies[1].units[6]!.profile;
      const move = still.move;
      still.move = 0;
      const ctx = kit.use(s, VITRIOLIC, NH.SPECTRAL_ALCHEMY_ID, DRYADS, [6]);
      expect(kit.question(s)!.defaults).toEqual(['solvent']);
      kit.answer(ctx, 'solvent');
      still.move = move;
      expect(kit.hurt(s, DRYADS)).toBe(6);
    });
  });

  it('Stolen Hours: heals the damage its Fight ability allocated, for both Knights', () => {
    for (const knight of [KNIGHT, RIDER]) {
      const s = kit.fresh([knight, DRYADS], 'combat');
      kit.near(s, knight, DRYADS, 1);
      s.units[knight]!.damage = 4;
      s.stack = [{ t: 'targets', unit: knight, mode: 'fight' }];
      kit.after(s, []);
      s.stack = [];
      const name = s.units[knight]!.name;
      const hurt = {
        t: 'damage',
        unit: DRYADS,
        amount: 3,
        slain: 1,
        source: `${name} (fight)`,
      } as GameEvent;
      kit.after(s, [kit.attacks(knight, DRYADS), hurt]);
      expect(s.units[knight]!.damage).toBe(1);
    }
  });

  it('Infantry and Cavalry Overseer: a unit fights straight after, with +1 to hit', () => {
    for (const [knight, next, other] of [
      [KNIGHT, RASPS, HEXWRAITHS],
      [RIDER, HEXWRAITHS, RASPS],
    ] as const) {
      const s = kit.fresh([knight, next, other, DRYADS], 'combat');
      kit.near(s, knight, DRYADS, 1);
      const at = s.units[knight]!.models[0]!;
      put(s, next, at.x + 1, at.y - 4);
      put(s, other, at.x + 1, at.y + 5);
      s.stack = [{ t: 'targets', unit: knight, mode: 'fight' }];
      const ctx = kit.after(s, []);
      const q = kit.question(s)!;
      expect(q.options.map((o) => o.id)).toEqual([next]);
      kit.answer(ctx, next);
      s.stack = [];
      s.units[knight]!.fought = true;
      kit.after(s, [kit.attacks(knight, DRYADS)]);
      expect(s.stack.map((f) => f.t)).toEqual(['targets', 'place']);
      expect(place(s)).toMatchObject({ unit: next, reason: 'pileIn' });
      expect(s.units[next]!.fought).toBe(true);
      expect(kit.mods(s, next, DRYADS).join()).toContain('hit:');
    }
  });

  it('Overseer: works through the engine, the picked unit fighting next', () => {
    const s = kit.fresh([KNIGHT, RASPS, DURTHU], 'combat');
    kit.near(s, KNIGHT, DURTHU, 1);
    const at = s.units[KNIGHT]!.models[0]!;
    put(s, RASPS, at.x + 1, at.y - 3.5);
    let state = s;
    const fought: string[] = [];
    let picked = false;
    for (let i = 0; i < 40 && fought.length < 2; i++) {
      const q = kit.question(state);
      const action =
        q?.key === 'nhOverseer'
          ? ({ t: 'choose', value: RASPS } as const)
          : engine.defaultAction(state)!;
      if (q?.key === 'nhOverseer') picked = true;
      const r = engine.apply(state, action);
      state = r.state;
      for (const e of r.events)
        if (e.t === 'attacks' && !fought.includes(e.attacker)) fought.push(e.attacker);
    }
    expect(picked).toBe(true);
    expect(fought).toEqual([KNIGHT, RASPS]);
  });

  it('Nightmare Lantern: +1 to wound for a unit within 12" on a 3+', () => {
    const s = kit.fresh([GUARDIAN, RASPS, DRYADS], 'combat');
    kit.near(s, RASPS, DRYADS, 1);
    put(s, GUARDIAN, 20, 28);
    kit.use(s, GUARDIAN, NH.NIGHTMARE_LANTERN_ID, RASPS, [3]);
    expect(kit.mods(s, RASPS, DRYADS)).toContain('wound:Nightmare Lantern=1');
    expect(kit.mods(s, GUARDIAN, DRYADS).join()).not.toContain('Lantern');
    const miss = kit.fresh([GUARDIAN, RASPS], 'combat');
    put(miss, GUARDIAN, 20, 28);
    put(miss, RASPS, 20, 22);
    kit.use(miss, GUARDIAN, NH.NIGHTMARE_LANTERN_ID, RASPS, [2]);
    expect(kit.mods(miss, RASPS, DRYADS).join()).not.toContain('Lantern');
  });

  it('Ghastly Descent: 5+ destroys a damaged Infantry or Cavalry Hero, 4+ if Sentenced', () => {
    const base = () => {
      const s = kit.fresh([EXECUTIONER, SCRIPTOR, WARSONG, DURTHU], 'combat');
      put(s, DURTHU, 55, 40);
      kit.near(s, EXECUTIONER, WARSONG, 1);
      kit.after(s, [kit.attacks(EXECUTIONER, WARSONG), kit.attacks(EXECUTIONER, DURTHU)]);
      return s;
    };
    const s = base();
    // Durthu is a Monster.
    expect(kit.atEnd(s, EXECUTIONER, NH.GHASTLY_DESCENT_ID)).toEqual([WARSONG]);
    kit.end(s, EXECUTIONER, NH.GHASTLY_DESCENT_ID, WARSONG, [4]);
    expect(s.units[WARSONG]!.status).toBe('battlefield');
    const five = base();
    kit.end(five, EXECUTIONER, NH.GHASTLY_DESCENT_ID, WARSONG, [5]);
    expect(five.units[WARSONG]!.status).toBe('destroyed');
    const sentenced = base();
    sentenced.phase = 'hero';
    put(sentenced, SCRIPTOR, 20, 30);
    kit.use(sentenced, SCRIPTOR, NH.SENTENCED_ID, WARSONG, [3]);
    sentenced.phase = 'combat';
    kit.end(sentenced, EXECUTIONER, NH.GHASTLY_DESCENT_ID, WARSONG, [4]);
    expect(sentenced.units[WARSONG]!.status).toBe('destroyed');
  });

  it('Staring Death in the Face: -1 Attacks on a 2+, and -5 control for a Hero', () => {
    const s = kit.fresh([EXECUTIONER, WARSONG, DRYADS], 'combat');
    kit.near(s, EXECUTIONER, WARSONG, 1);
    const w = profileOf(scenario, s.units[WARSONG]!).weapons.find((x) => x.kind === 'melee')!;
    kit.use(s, EXECUTIONER, NH.STARING_DEATH_ID, WARSONG, [2]);
    const now = abilityWeapon(scenario, s, s.units[WARSONG]!, w);
    expect(now.attacks.plus).toBe(w.attacks.plus - 1);
    expect(controlScoreBonusOf(scenario, s, s.units[WARSONG]!)).toBeLessThanOrEqual(-5);
  });

  describe('Kurdoss Valentian', () => {
    it('Hail Kurdoss: Craventhrone Guard shoot an enemy he charged, and cannot charge', () => {
      const s = kit.fresh([KURDOSS, CRAVENTHRONE, DRYADS, SPITES], 'charge');
      kit.near(s, KURDOSS, DRYADS, 0.5);
      put(s, CRAVENTHRONE, 20, 30);
      put(s, SPITES, 24, 36);
      expect(kit.targetsOf(s, KURDOSS, NH.HAIL_KURDOSS_ID)).toEqual([]);
      s.units[KURDOSS]!.charged = true;
      expect(kit.targetsOf(s, KURDOSS, NH.HAIL_KURDOSS_ID)).toEqual([CRAVENTHRONE]);
      const r = engine.apply(s, {
        t: 'ability',
        unit: KURDOSS,
        abilityId: NH.HAIL_KURDOSS_ID,
        target: CRAVENTHRONE,
      });
      let state = r.state;
      const events = [...r.events];
      for (let i = 0; i < 6 && state.stack.length > 0; i++) {
        const next = engine.apply(state, engine.defaultAction(state)!);
        state = next.state;
        events.push(...next.events);
      }
      const shots = events.flatMap((e) => (e.t === 'attacks' ? [e.target] : []));
      expect([...new Set(shots)]).toEqual([DRYADS]);
      expect(grants(state, CRAVENTHRONE).cannotCharge).toBe(true);
    });

    it('None Shall Rule: on a 3+ an enemy command near him costs 1 more or does nothing', () => {
      const s = kit.fresh([KURDOSS, DRYADS, SPITES]);
      kit.near(s, KURDOSS, DRYADS, 10);
      put(s, SPITES, 58, 42);
      const eff = s.effects!.find((e) => e.id === NH.NONE_SHALL_RULE_ID)!;
      const def = getAbility(NH.NONE_SHALL_RULE_ID)!;
      const negated = (id: string, dice: number[]) =>
        def.effectAuraNegatesCommand!(kit.ctx(s, dice), eff, s.units[id]!, 'rally');
      s.players[1].cp = 1;
      expect(negated(SPITES, [])).toBe(false);
      expect(s.players[1].cp).toBe(1);
      expect(negated(DRYADS, [3])).toBe(false);
      expect(s.players[1].cp).toBe(0);
      // Once per turn.
      expect(negated(DRYADS, [])).toBe(false);
      delete readState(s, 0).silenced;
      expect(negated(DRYADS, [6])).toBe(true);
      delete readState(s, 0).silenced;
      expect(negated(DRYADS, [2])).toBe(false);
    });
  });

  describe('Scriptor Mortis', () => {
    it('Sentenced to Eternal Torment: 1 mortal damage and Sentenced for the battle on a 3+', () => {
      const s = kit.fresh([SCRIPTOR, DRYADS, SPITES]);
      kit.near(s, SCRIPTOR, DRYADS, 17);
      put(s, SPITES, 58, 42);
      expect(kit.targetsOf(s, SCRIPTOR, NH.SENTENCED_ID)).toEqual([DRYADS]);
      kit.use(s, SCRIPTOR, NH.SENTENCED_ID, DRYADS, [3]);
      expect(kit.hurt(s, DRYADS)).toBe(1);
      expect(NH.isSentenced(s, s.units[DRYADS]!)).toBe(true);
      expect(s.effects!.find((e) => e.id === NH.SENTENCED_ID)!.expires).toBe('battle');
    });

    it('Judge, Jury and Executioner: Crit (Mortal) for Infantry fighting it alone', () => {
      const s = kit.fresh([SCRIPTOR, RASPS, HEXWRAITHS, DRYADS, SPITES]);
      kit.near(s, SCRIPTOR, DRYADS, 10);
      kit.use(s, SCRIPTOR, NH.SENTENCED_ID, DRYADS, [6]);
      const crit = (by: string, at: string) => {
        const attacker = s.units[by]!;
        const weapon = profileOf(scenario, attacker).weapons.filter(
          (w) => w.kind === 'melee' && !w.abilities.some((a) => a.t === 'companion'),
        )[0]!;
        const sit = { attacker, target: s.units[at]!, weapon, mode: 'fight' as const };
        return weaponAgainst(scenario, s, sit).abilities.some((a) => a.t === 'critMortal');
      };
      expect(crit(RASPS, DRYADS)).toBe(true);
      expect(crit(RASPS, SPITES)).toBe(false);
      expect(crit(HEXWRAITHS, DRYADS)).toBe(false);
      const frame = {
        t: 'resolve',
        unit: RASPS,
        mode: 'fight',
        allocations: [
          { weaponId: 'a', target: DRYADS },
          { weaponId: 'b', target: SPITES },
        ],
        allOutAttack: false,
        defended: [],
      } as Frame;
      s.stack = [frame];
      expect(crit(RASPS, DRYADS)).toBe(false);
    });
  });

  describe('Tomb Banshee', () => {
    it('Cacophony of Sorrow: no bonuses to enemy control near her and Myrmourn Banshees', () => {
      const s = kit.fresh([BANSHEE, MYRMOURN, DRYADS]);
      kit.near(s, BANSHEE, DRYADS, 10);
      put(s, MYRMOURN, 50, 40);
      expect(grants(s, DRYADS).ignorePositiveControlScore).toBeUndefined();
      put(s, MYRMOURN, 20, 28);
      expect(grants(s, DRYADS).ignorePositiveControlScore).toBe(true);
    });

    it('Ghostly Howl: D3 mortal damage, and no commands if it slays a model', () => {
      const s = kit.fresh([BANSHEE, DRYADS], 'shooting');
      kit.near(s, BANSHEE, DRYADS, 1);
      const options = EXT.endOfShootingOptions!(scenario, s, 0);
      expect(options.map((o) => o.abilityId)).toContain(NH.TOMB_HOWL_ID);
      const r = engine.apply(s, {
        t: 'ability',
        unit: BANSHEE,
        abilityId: NH.TOMB_HOWL_ID,
        target: DRYADS,
      });
      expect(damage(r.events, 'Ghostly Howl')).toBeGreaterThan(0);
      expect(aliveCount(r.state.units[DRYADS]!)).toBeLessThan(10);
      expect(grants(r.state, DRYADS).cannotUseCommands).toBe(true);
      expect(kit.offered(r.state, BANSHEE)).not.toContain(NH.TOMB_HOWL_ID);
    });

    it('Ghostly Howl: also offered in the enemy shooting phase', () => {
      const s = kit.fresh([BANSHEE, DRYADS], 'shooting', 1);
      kit.near(s, BANSHEE, DRYADS, 1);
      const r = engine.apply(s, { t: 'pass' });
      const d = engine.decision(r.state)!;
      expect(d).toMatchObject({ kind: 'reaction', player: 0 });
      expect(JSON.stringify(d)).toContain(NH.TOMB_HOWL_ID);
    });
  });

  it('Empowered Through Excruciation: ignores the first damage each phase within 12"', () => {
    const s = kit.fresh([KRULGHAST, RASPS, REAPERS]);
    put(s, KRULGHAST, 20, 20);
    put(s, RASPS, 20, 25);
    put(s, REAPERS, 50, 40);
    const ignores = (id: string) =>
      getAbility(NH.EXCRUCIATION_ID)!.ignoresFirstDamage!(scenario, s, s.units[id]!);
    expect([KRULGHAST, RASPS, REAPERS].map(ignores)).toEqual([true, true, false]);
  });

  it('Captured Soul Energy: 3 more rally rolls within 12"', () => {
    const s = kit.fresh([TORMENT, RASPS, REAPERS]);
    put(s, TORMENT, 20, 20);
    put(s, RASPS, 20, 25);
    put(s, REAPERS, 50, 40);
    expect(grants(s, RASPS).extraRallyRolls).toBe(3);
    expect(grants(s, REAPERS).extraRallyRolls).toBeUndefined();
  });

  it('Eager Death-Dealers: +1 to wound for Grimghast Reapers in combat, once per battle', () => {
    const s = kit.fresh([WRAITH, REAPERS, RASPS, DRYADS], 'combat');
    put(s, WRAITH, 20, 28);
    put(s, RASPS, 20, 34);
    kit.near(s, REAPERS, DRYADS, 1);
    expect(kit.targetsOf(s, WRAITH, NH.DEATH_DEALERS_ID)).toEqual([REAPERS]);
    kit.use(s, WRAITH, NH.DEATH_DEALERS_ID, REAPERS);
    expect(kit.mods(s, REAPERS, DRYADS)).toContain('wound:Eager Death-Dealers=1');
    s.players[0].usedOncePerTurn = [];
    expect(kit.targetsOf(s, WRAITH, NH.DEATH_DEALERS_ID)).toEqual([]);
  });

  describe('Awlrach the Drowner', () => {
    it('Drifting on Spectral Tides: on a 3+ a Normal Move, or a Retreat from combat', () => {
      const s = kit.fresh([AWLRACH, DRYADS]);
      kit.near(s, AWLRACH, DRYADS, 10);
      const fight = structuredClone(s);
      kit.end(s, AWLRACH, NH.SPECTRAL_TIDES_ID, AWLRACH, [3]);
      expect(place(s)).toMatchObject({ unit: AWLRACH, reason: 'normal', allowance: 10 });
      kit.near(fight, AWLRACH, DRYADS, 1);
      const miss = structuredClone(fight);
      kit.end(fight, AWLRACH, NH.SPECTRAL_TIDES_ID, AWLRACH, [6]);
      expect(place(fight)).toMatchObject({ unit: AWLRACH, reason: 'retreat' });
      kit.end(miss, AWLRACH, NH.SPECTRAL_TIDES_ID, AWLRACH, [2]);
      expect(miss.stack.some((f) => f.t === 'place')).toBe(false);
    });

    it('Passage Through the Underworlds: both set up again, wholly within 6" of each other', () => {
      const s = kit.fresh([AWLRACH, RASPS, DRYADS], 'movement');
      put(s, AWLRACH, 12, 8);
      put(s, RASPS, 12, 13);
      put(s, DRYADS, 50, 12);
      kit.use(s, AWLRACH, NH.PASSAGE_ID, RASPS);
      expect(place(s)).toMatchObject({ unit: AWLRACH, minEnemyGap: 7 });
      const r = engine.apply(s, { t: 'place', placement: kit.at(s, AWLRACH, 30, 36) }).state;
      expect(place(r)).toMatchObject({ unit: RASPS, minEnemyGap: 7 });
      expect(kit.wrong(r, 12, 13).length).toBeGreaterThan(0);
      let spot: [number, number] | undefined;
      for (let y = 30; y < 43 && !spot; y += 0.5)
        for (let x = 24; x < 38 && !spot; x += 0.5)
          if (kit.wrong(r, x, y).length === 0) spot = [x, y];
      expect(spot).toBeDefined();
      const done = engine.apply(r, { t: 'place', placement: kit.at(r, RASPS, ...spot!) }).state;
      expect(done.units[RASPS]!.models[0]).toMatchObject({ x: spot![0], y: spot![1] });
      expect(kit.offered(done, AWLRACH)).not.toContain(NH.PASSAGE_ID);
    });
  });

  describe('Reikenor the Grimhailer', () => {
    it('Corpse Candles: +1 to casting, and +1 power level if an enemy burns', () => {
      const s = kit.fresh([REIKENOR, DRYADS]);
      kit.near(s, REIKENOR, DRYADS, 10);
      expect(kit.targetsOf(s, REIKENOR, NH.CORPSE_CANDLES_ID)).toEqual([DRYADS, REIKENOR]);
      const self = structuredClone(s);
      const power = remainingPowerLevel(scenario, s.units[REIKENOR]!);
      kit.use(self, REIKENOR, NH.CORPSE_CANDLES_ID, REIKENOR);
      expect(self.units[REIKENOR]!.damage).toBe(1);
      expect(grants(self, REIKENOR).castingRollBonus).toBe(1);
      expect(remainingPowerLevel(scenario, self.units[REIKENOR]!)).toBe(power);
      kit.use(s, REIKENOR, NH.CORPSE_CANDLES_ID, DRYADS, [3]);
      expect(kit.hurt(s, DRYADS)).toBe(1);
      expect(grants(s, REIKENOR).castingRollBonus).toBe(1);
      expect(remainingPowerLevel(scenario, s.units[REIKENOR]!)).toBe(power + 1);
      EXT.endOfTurn!(kit.ctx(s), 0);
      expect(remainingPowerLevel(scenario, s.units[REIKENOR]!)).toBe(power);
    });

    it('Grim Justice: +1 to hit and wound against Wizards and Priests', () => {
      const s = kit.fresh([REIKENOR, DRYCHA, WARSONG, DRYADS], 'combat');
      const both = ['hit:Grim Justice=1', 'wound:Grim Justice=1'];
      expect(kit.mods(s, REIKENOR, DRYCHA)).toEqual(expect.arrayContaining(both));
      expect(kit.mods(s, REIKENOR, WARSONG)).toEqual(expect.arrayContaining(both));
      expect(kit.mods(s, REIKENOR, DRYADS).join()).not.toContain('Grim Justice');
    });

    it('Wraithstorm: D3 mortal damage, and D3 more if a model is slain', () => {
      const s = kit.fresh([REIKENOR, DRYADS]);
      kit.near(s, REIKENOR, DRYADS, 10);
      let casts = 0;
      for (let seed = 1; seed < 30 && casts < 3; seed++) {
        const start = structuredClone(s);
        start.rng = seed * 7919;
        const r = engine.apply(start, {
          t: 'ability',
          unit: REIKENOR,
          abilityId: NH.WRAITHSTORM_ID,
          target: DRYADS,
        });
        if (!r.events.some((e) => e.t === 'cast' && e.success)) continue;
        casts++;
        // Every Dryad has 1 or 2 Health: 2 lots once a model is slain, else 1.
        const lots = r.events.filter((e) => e.t === 'damage' && e.unit === DRYADS);
        const slain = lots[0]?.t === 'damage' && lots[0].slain > 0;
        expect(lots).toHaveLength(slain ? 2 : 1);
      }
      expect(casts).toBe(3);
    });
  });

  describe('Lady Olynder', () => {
    it('No Rest for the Wicked: D3+3 Health of models back to any number of units', () => {
      const s = kit.fresh([OLYNDER, RASPS, REAPERS, DRYADS]);
      put(s, OLYNDER, 20, 20);
      put(s, RASPS, 20, 30);
      put(s, REAPERS, 45, 30);
      put(s, DRYADS, 55, 5);
      slay(s, RASPS, 8);
      slay(s, REAPERS, 8);
      const ctx = kit.use(s, OLYNDER, NH.NO_REST_ID, undefined, [3, 1]);
      kit.answer(ctx, RASPS, REAPERS);
      expect(aliveCount(s.units[RASPS]!)).toBe(8);
      expect(aliveCount(s.units[REAPERS]!)).toBe(4);
      expect(kit.offered(s, OLYNDER)).not.toContain(NH.NO_REST_ID);
    });

    it('Mortarch of Grief: unmodified hit and wound rolls of 1 to 4 fail', () => {
      const s = kit.fresh([OLYNDER, DURTHU], 'combat');
      expect(grants(s, OLYNDER)).toMatchObject({
        unmodifiedHitsFailUpTo: 4,
        unmodifiedWoundsFailUpTo: 4,
      });
      kit.near(s, OLYNDER, DURTHU, 1);
      s.active = 1;
      let state = s;
      for (let i = 0; i < 30; i++) {
        const r = engine.apply(state, engine.defaultAction(state)!);
        state = r.state;
        const e = r.events.find((x) => x.t === 'attacks' && x.target === OLYNDER);
        if (e?.t !== 'attacks') continue;
        expect(e.hits).toBeLessThanOrEqual(e.dice.hit.filter((d) => d >= 5).length);
        expect(e.wounds).toBeLessThanOrEqual(e.dice.wound.filter((d) => d >= 5).length + e.crits);
        return;
      }
      throw new Error('Durthu never attacked');
    });

    it('Grief-stricken: no positive modifiers for the target', () => {
      const s = kit.fresh([OLYNDER, DRYADS]);
      const def = getAbility(NH.GRIEF_STRICKEN_ID)!;
      expect(def.castingValue).toBe(6);
      const unit = s.units[OLYNDER]!;
      def.resolve!({ ctx: kit.ctx(s), unit, target: s.units[DRYADS]!, roll: 7 } as never);
      expect(grants(s, DRYADS)).toMatchObject({
        ignorePositiveControlScore: true,
        ignorePositiveHitWound: true,
        ignorePositiveSaveModifiers: true,
      });
    });
  });

  describe('Nagash', () => {
    it('Battle Damaged: -3 power level at 10 damage', () => {
      const s = kit.fresh([NAGASH]);
      const power = remainingPowerLevel(scenario, s.units[NAGASH]!);
      s.units[NAGASH]!.damage = 10;
      expect(remainingPowerLevel(scenario, s.units[NAGASH]!)).toBe(power - 3);
    });

    it('The Staff of Power: +2 to casting until he miscasts, and he casts on after it', () => {
      const s = kit.fresh([NAGASH]);
      expect(grants(s, NAGASH)).toMatchObject({ castingRollBonus: 2, castsAfterMiscast: true });
      const cast = { t: 'cast', unit: NAGASH, success: false, miscast: true } as GameEvent;
      kit.after(s, [cast]);
      expect(grants(s, NAGASH).castingRollBonus ?? 0).toBe(0);
      expect(grants(s, NAGASH).castsAfterMiscast).toBe(true);
    });

    it('Hand of Dust: an even roll destroys a Hero or Monster in combat with him', () => {
      const s = kit.fresh([NAGASH, DURTHU, DRYADS], 'combat');
      kit.near(s, NAGASH, DURTHU, 1);
      const odd = structuredClone(s);
      expect(kit.atEnd(s, NAGASH, NH.HAND_OF_DUST_ID)).toEqual([DURTHU]);
      kit.end(s, NAGASH, NH.HAND_OF_DUST_ID, DURTHU, [2]);
      expect(s.units[DURTHU]!.status).toBe('destroyed');
      kit.end(odd, NAGASH, NH.HAND_OF_DUST_ID, DURTHU, [5]);
      expect(odd.units[DURTHU]!.status).toBe('battlefield');
    });

    it('Supreme Lord of the Undead: a destroyed non-Hero unit comes back within 12"', () => {
      const s = kit.fresh([NAGASH, DRYADS]);
      put(s, NAGASH, 20, 20);
      put(s, DRYADS, 55, 40);
      destroy(s, RASPS);
      const targets = kit.targetsOf(s, NAGASH, NH.SUPREME_LORD_ID);
      expect(targets).toContain(RASPS);
      expect(targets).not.toContain(KNIGHT);
      kit.use(s, NAGASH, NH.SUPREME_LORD_ID, RASPS);
      expect(place(s)).toMatchObject({ unit: RASPS, reason: 'replacement', minEnemyGap: 9 });
      const there = structuredClone(s);
      put(there, RASPS, 20, 28);
      const at = there.units[RASPS]!.models[0]!;
      const placement = kit.at(there, RASPS, at.x, at.y);
      const r = engine.apply(s, { t: 'place', placement }).state;
      expect(r.units[RASPS]).toMatchObject({ status: 'battlefield', replaced: true });
      expect(aliveCount(r.units[RASPS]!)).toBe(10);
    });

    it('Invocation of Nagash: mortal damage, models back, or a 3" move, once per target', () => {
      const s = kit.fresh([NAGASH, RASPS, DRYADS]);
      put(s, NAGASH, 20, 20);
      put(s, RASPS, 20, 28);
      put(s, DRYADS, 34, 20);
      slay(s, RASPS, 5);
      const def = getAbility(NH.INVOCATION_ID)!;
      const unit = s.units[NAGASH]!;
      const invoke = (target: string, dice: number[] = []) => {
        const ctx = kit.ctx(s, dice);
        def.onDeclare!(ctx, unit, s.units[target]!);
        def.resolve!({ ctx, unit, target: s.units[target]! } as never);
        return ctx;
      };
      const may = (id: string) => def.target!.filter!(scenario, s, unit, s.units[id]!);
      invoke(DRYADS, [2]);
      expect(kit.hurt(s, DRYADS)).toBe(2);
      expect(may(DRYADS)).toBe(false);
      expect(may(RASPS)).toBe(true);
      const move = structuredClone(s);
      const ctx = invoke(RASPS);
      kit.answer(ctx, 'return');
      expect(aliveCount(s.units[RASPS]!)).toBe(8);
      expect(notes(ctx.events).join()).toContain('3 slain model(s)');
      const other = kit.ctx(move);
      def.resolve!({ ctx: other, unit: move.units[NAGASH]!, target: move.units[RASPS]! } as never);
      kit.answer(other, 'move');
      expect(place(move)).toMatchObject({ unit: RASPS, allowance: 3, neverInCombat: true });
    });
  });
});
