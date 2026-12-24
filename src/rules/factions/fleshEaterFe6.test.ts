import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  controlScoreCap,
  rampagePrevented,
  unitGrants,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { modelWeaponsOf } from '../../engine/modelWeapons.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { courtKit, registersWarscrolls } from './fleshEater.fixtures.js';
import { FLESH_EATER_EXTENSION, stateOf } from './fleshEaterCore.js';
import { DRAGON_CLAWS, TERRORGHEIST_TALONS, TO_OUR_LIEGE_ID } from './fleshEaterHeroes.js';
import * as FU from './fleshEaterUnits.js';

const NAMES = [
  'Abhorrant Cardinal',
  'The Grymwatch',
  'The Skinnerkin',
  'Morbheg Knights',
  'Cryptguard',
  'Crypt Flayers',
  'Crypt Horrors',
  'Crypt Ghouls',
  'Royal Beastflayers',
  'Varghulf Courtier',
  'Varghulf Courtier (Scourge of Aqshy)',
  'Royal Terrorgheist',
  'Royal Zombie Dragon',
  'Crypt Haunter Courtier',
];
const units = NAMES.map((name, i) => ({
  name,
  regiment: Math.floor(i / 5),
  ...(i === 0 ? { general: true } : {}),
}));
const kit = courtKit(units);
const { scenario } = kit;
const id = (name: string) => `0:${NAMES.indexOf(name)}`;
const [CARDINAL, WATCH, KIN, KNIGHTS, GUARD, FLAYERS, HORRORS] = NAMES.slice(0, 7).map(id) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const [GHOULS, BEASTFLAYERS, VARGHULF, SAINT, TERROR, DRAGON, HAUNTER] = NAMES.slice(7).map(id) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const [ALARIELLE, DURTHU, DRYCHA, DRYADS] = ['1:0', '1:2', '1:3', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const grants = (s: GameState, u: string) => unitGrants(scenario, s, s.units[u]!);
const melee = (s: GameState, u: string, name?: string) => {
  const w = profileOf(scenario, s.units[u]!).weapons.find((x) =>
    name ? x.name === name : x.kind === 'melee',
  )!;
  return { printed: w, now: abilityWeapon(scenario, s, s.units[u]!, w) };
};
const attacks = (over: Partial<Extract<GameEvent, { t: 'attacks' }>>): GameEvent => ({
  t: 'attacks',
  attacker: KIN,
  target: DURTHU,
  weapon: 'w',
  mode: 'fight',
  attacks: 4,
  hits: 4,
  crits: 0,
  wounds: 0,
  unsaved: 0,
  mortal: 0,
  damage: 0,
  warded: 0,
  dice: { hit: [], wound: [], save: [], ward: [] },
  ...over,
});

describe('Flesh-eater Courts units (FE6)', () => {
  registersWarscrolls(
    NAMES.filter((n) => n !== 'Abhorrant Cardinal' && n !== 'Crypt Haunter Courtier'),
    'flesh-eater-courts',
  );

  it('The Grymwatch and The Skinnerkin: each model has its own weapon', () => {
    const s = kit.fresh([WATCH, KIN]);
    for (const [u, warscroll] of [
      [WATCH, FU.GRYMWATCH_WARSCROLL],
      [KIN, FU.SKINNERKIN_WARSCROLL],
    ] as const) {
      const unit = s.units[u]!;
      const { weapons } = profileOf(scenario, unit);
      const carried = weapons.map((w) => [...modelWeaponsOf(warscroll)!(scenario, unit, w)!]);
      expect(carried).toEqual(unit.models.map((_, i) => [i]));
    }
  });

  it('Quest to Slay the Monster: Strike-first, and only Monsters and Beasts are fought', () => {
    const s = kit.fresh([WATCH, DRYADS, DURTHU], 'combat');
    kit.near(s, WATCH, DRYADS, 1);
    expect(kit.offers(s, WATCH, FU.QUEST_ID)).toBeUndefined();
    placeUnit(scenario, s, DRYADS, 5, 5);
    kit.near(s, WATCH, DURTHU, 1);
    kit.use(s, WATCH, FU.QUEST_ID);
    expect(grants(s, WATCH).keywords).toContain('STRIKE-FIRST');
    placeUnit(scenario, s, DURTHU, 50, 5);
    expect(grants(s, WATCH).keywords ?? []).not.toContain('STRIKE-FIRST');
  });

  it('Prime Cuts and Dinner is Served: up to 6 points from critical hits heal a Hero', () => {
    const s = kit.fresh([KIN, CARDINAL, DURTHU], 'combat');
    placeUnit(scenario, s, KIN, 20, 22);
    placeUnit(scenario, s, CARDINAL, 20, 26);
    kit.after(s, [attacks({ crits: 2 }), attacks({ crits: 3, mode: 'shoot' })]);
    expect(FU.primeCuts(s, s.units[KIN]!)).toBe(2);
    kit.after(s, [attacks({ crits: 9 })]);
    expect(FU.primeCuts(s, s.units[KIN]!)).toBe(6);
    s.units[CARDINAL]!.damage = 3;
    kit.end(s, KIN, FU.DINNER_ID, CARDINAL);
    expect(s.units[CARDINAL]!.damage).toBe(0);
    expect(FU.primeCuts(s, s.units[KIN]!)).toBe(0);
  });

  it('Predator Knights: D3 mortal damage, then an unharmed retreat, in the enemy turn', () => {
    const s = kit.fresh([KNIGHTS, DURTHU], 'combat');
    kit.near(s, KNIGHTS, DURTHU, 1);
    expect(kit.atEnd(s, KNIGHTS, FU.PREDATOR_KNIGHTS_ID)).toBeUndefined();
    s.active = 1;
    kit.end(s, KNIGHTS, FU.PREDATOR_KNIGHTS_ID, DURTHU, [3]);
    expect(kit.hurt(s, DURTHU)).toBe(3);
    expect(place(s)).toMatchObject({ unit: KNIGHTS, reason: 'retreat' });
    expect(place(s).allowance).toBe(profileOf(scenario, s.units[KNIGHTS]!).move);
    expect(grants(s, KNIGHTS).noRetreatDamage).toBe(true);
  });

  it('Royal Bodyguard: Ward (5+) for the guard and the Heroes it stands with', () => {
    const s = kit.fresh([GUARD, CARDINAL]);
    placeUnit(scenario, s, GUARD, 20, 22);
    placeUnit(scenario, s, CARDINAL, 20, 40);
    expect(grants(s, GUARD).ward).not.toBe(5);
    kit.near(s, GUARD, CARDINAL, 0.5);
    expect(grants(s, GUARD).ward).toBe(5);
    expect(grants(s, CARDINAL).ward).toBe(5);
  });

  it('Elite Guardians: Strike-first but no wards on a 3+, against a charger', () => {
    const s = kit.fresh([GUARD, DURTHU], 'combat');
    kit.near(s, GUARD, DURTHU, 1);
    expect(kit.offers(s, GUARD, FU.ELITE_GUARDIANS_ID)).toBeUndefined();
    s.units[DURTHU]!.charged = true;
    kit.use(s, GUARD, FU.ELITE_GUARDIANS_ID, undefined, [3]);
    expect(grants(s, GUARD)).toMatchObject({ disableWard: true });
    expect(grants(s, GUARD).keywords).toContain('STRIKE-FIRST');
  });

  it('To Our Liege: set up again within 12" of a Hero, more than 9" from enemies', () => {
    const s = kit.fresh([FLAYERS, CARDINAL, DURTHU], 'movement');
    placeUnit(scenario, s, FLAYERS, 10, 5);
    placeUnit(scenario, s, CARDINAL, 40, 22);
    placeUnit(scenario, s, DURTHU, 55, 22);
    placeUnit(scenario, s, DRYADS, 55, 40);
    kit.use(s, FLAYERS, TO_OUR_LIEGE_ID, CARDINAL);
    expect(place(s)).toMatchObject({ unit: FLAYERS, reason: 'relocate', minEnemyGap: 9 });
    expect(kit.wrong(s, 40, 17)).toEqual([]);
    expect(kit.wrong(s, 10, 22)).not.toEqual([]);
    expect(s.units[FLAYERS]!.abilitiesUsed).toContain(TO_OUR_LIEGE_ID);
  });

  it('Holy Blades of Bone: 2 dice for each model, 5+', () => {
    const s = kit.fresh([HORRORS, DURTHU], 'combat');
    kit.near(s, HORRORS, DURTHU, 1);
    const dice = Array.from({ length: 2 * aliveCount(s.units[HORRORS]!) }, (_, i) =>
      i < 4 ? 5 : 4,
    );
    kit.use(s, HORRORS, FU.HOLY_BLADES_ID, DURTHU, dice);
    expect(kit.hurt(s, DURTHU)).toBe(4);
  });

  it('Royal Approval: +1 Rend near a Noble or an Abhorrant', () => {
    const s = kit.fresh([GHOULS, HAUNTER]);
    placeUnit(scenario, s, GHOULS, 20, 22);
    placeUnit(scenario, s, HAUNTER, 50, 22);
    const rend = () => melee(s, GHOULS).now.rend - melee(s, GHOULS).printed.rend;
    expect(rend()).toBe(0);
    placeUnit(scenario, s, HAUNTER, 20, 26);
    expect(rend()).toBe(1);
  });

  it('Hunter’s Instincts: no Rampage and -1 Damage for the Monsters it fights', () => {
    const s = kit.fresh([BEASTFLAYERS, DRYCHA, DRYADS], 'combat');
    kit.near(s, BEASTFLAYERS, DRYCHA, 1);
    expect(rampagePrevented(scenario, s, s.units[DRYCHA]!)).toBe(true);
    expect(kit.mods(s, DRYCHA, BEASTFLAYERS)).toContain("damage:Hunter's Instincts=-1");
    placeUnit(scenario, s, DRYCHA, 50, 5);
    expect(rampagePrevented(scenario, s, s.units[DRYCHA]!)).toBe(false);
    expect(kit.mods(s, DRYCHA, BEASTFLAYERS)).not.toContain("damage:Hunter's Instincts=-1");
  });

  it('Victory Feast: after slaying models it heals D6 and moves 10"', () => {
    const s = kit.fresh([VARGHULF, DURTHU], 'combat');
    kit.near(s, VARGHULF, DURTHU, 1);
    s.units[VARGHULF]!.damage = 5;
    expect(kit.atEnd(s, VARGHULF, FU.VICTORY_FEAST_ID)).toBeUndefined();
    stateOf(s, 0).fight = { unit: VARGHULF, targets: [], damage: 0 };
    kit.after(s, [
      {
        t: 'damage',
        unit: DRYADS,
        amount: 2,
        slain: 2,
        destroyed: false,
        source: 'Varghulf Courtier (fight)',
      },
    ]);
    kit.end(s, VARGHULF, FU.VICTORY_FEAST_ID, VARGHULF, [4]);
    expect(s.units[VARGHULF]!.damage).toBe(1);
    expect(place(s)).toMatchObject({ allowance: 10, stayInCombatWith: [DURTHU] });
  });

  it('Beast: a maximum control score of 1', () => {
    const s = kit.fresh([VARGHULF, SAINT, GHOULS]);
    FLESH_EATER_EXTENSION.startOfRound!(kit.ctx(s), 0);
    expect(controlScoreCap(s, s.units[VARGHULF]!, scenario)).toBe(1);
    expect(controlScoreCap(s, s.units[SAINT]!, scenario)).toBe(1);
    expect(controlScoreCap(s, s.units[GHOULS]!, scenario)).toBeGreaterThan(1);
  });

  it('The Howling Saint: +1 to the next prayer, measured from the Varghulf', () => {
    const s = kit.fresh([SAINT, CARDINAL, DURTHU], 'hero');
    placeUnit(scenario, s, CARDINAL, 20, 8);
    placeUnit(scenario, s, SAINT, 20, 22);
    placeUnit(scenario, s, DURTHU, 20, 36);
    const targets = () =>
      magicOptionsForUnit(scenario, s, s.units[CARDINAL]!).flatMap((o) =>
        o.t === 'ability' && o.name === 'Excommunication' ? (o.targets ?? []) : [],
      );
    expect(targets()).not.toContain(DURTHU);
    const own = grants(s, CARDINAL).chantingBonus ?? 0;
    kit.use(s, SAINT, FU.HOWLING_SAINT_ID, CARDINAL);
    expect(grants(s, CARDINAL).chantingBonus).toBe(own + 1);
    expect(targets()).toContain(DURTHU);
    kit.after(s, [
      {
        t: 'chant',
        unit: CARDINAL,
        ability: 'x',
        die: 1,
        total: 1,
        targetValue: 4,
        answered: false,
        ritualPoints: 0,
      },
    ]);
    expect(grants(s, CARDINAL).chantingBonus ?? 0).toBe(own);
  });

  it('Shriek of Terror: a die for each Infantry model, and fear once 3 damage is allocated', () => {
    const shriek = (sixes: number) => {
      const s = kit.fresh([TERROR, DRYADS], 'combat');
      kit.near(s, TERROR, DRYADS, 1);
      const dice = s.units[DRYADS]!.models.map((_, i) => (i < sixes ? 6 : 5));
      kit.use(s, TERROR, FU.SHRIEK_ID, DRYADS, dice);
      return { s, mods: kit.mods(s, DRYADS, TERROR).join() };
    };
    const two = shriek(2);
    expect(kit.hurt(two.s, DRYADS)).toBe(2);
    expect(two.mods).not.toContain('Shriek');
    expect(shriek(3).mods).toContain('hit:Shriek of Terror=-1');
  });

  it('Soaring Terror: a 2D6 move after a charge, and D3 mortal damage on a unit it crossed', () => {
    const s = kit.fresh([DRAGON, DURTHU, ALARIELLE], 'combat');
    kit.near(s, DRAGON, DURTHU, 1);
    expect(kit.offers(s, DRAGON, FU.SOARING_TERROR_ID)).toBeUndefined();
    s.units[DRAGON]!.charged = true;
    s.units[DRAGON]!.passedAcross = [ALARIELLE];
    kit.use(s, DRAGON, FU.SOARING_TERROR_ID, undefined, [3, 6, 5]);
    expect(place(s)).toMatchObject({ allowance: 11, throughCombat: true, endInCombat: true });
    s.units[DRAGON]!.passedAcross = [ALARIELLE, DURTHU];
    s.stack = [];
    kit.after(s, []);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([DURTHU]);
    kit.answer(kit.ctx(s, [3]), DURTHU);
    expect(kit.hurt(s, DURTHU)).toBe(3);
  });

  it('On Rotten Wings: set up again more than 9" from enemies', () => {
    const s = kit.fresh([DRAGON, DURTHU], 'movement');
    kit.near(s, DRAGON, DURTHU, 1);
    kit.use(s, DRAGON, FU.ROTTEN_WINGS_ID);
    expect(place(s)).toMatchObject({ reason: 'relocate', minEnemyGap: 9 });
  });

  it('Necromantic Limits and Wicked Predator: the riderless Monsters have them too', () => {
    const s = kit.fresh([TERROR, DRAGON, DRYADS], 'combat');
    const now = (u: string, name: string) => melee(s, u, name).now.attacks.plus;
    expect(now(TERROR, TERRORGHEIST_TALONS)).toBe(
      melee(s, TERROR, TERRORGHEIST_TALONS).printed.attacks.plus,
    );
    s.units[TERROR]!.damage = 10;
    s.units[DRAGON]!.damage = 10;
    expect([now(TERROR, TERRORGHEIST_TALONS), now(DRAGON, DRAGON_CLAWS)]).toEqual([4, 5]);
    s.units[TERROR]!.damage = 0;
    kit.near(s, TERROR, DRYADS, 1);
    const weapon = melee(s, TERROR, TERRORGHEIST_TALONS).now;
    const situation = {
      attacker: s.units[TERROR]!,
      target: s.units[DRYADS]!,
      weapon,
      mode: 'fight' as const,
    };
    const before = weaponAgainst(scenario, s, situation).attacks.plus;
    kit.use(s, TERROR, FU.TERROR_PREDATOR_ID, DRYADS);
    expect(weaponAgainst(scenario, s, situation).attacks.plus).toBeGreaterThan(before);
  });
});
