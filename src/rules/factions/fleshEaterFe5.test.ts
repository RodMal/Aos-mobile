import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  commandNegated,
  registerAbility,
  unitGrants,
  wardsIgnored,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { declareAbility, remainingPowerLevel } from '../../engine/abilities/magic.js';
import { resolveAttacks } from '../../engine/combat.js';
import { allocateDamage, destroyUnit } from '../../engine/damage.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { editable, placeUnit } from '../../engine/test-helpers.js';
import type { Action, Frame, GameEvent, GameState } from '../../engine/types.js';
import { chooseAction } from '../../ai/baseline.js';
import { npcDeployPlacement } from '../../engine/deployment.js';
import { attackModifiers } from '../core/modifiers.js';
import { controlScores } from '../core/objectives.js';
import { GLORIOUS_BANQUET_ID } from './fleshEater.js';
import * as FE from './fleshEaterHeroes.js';
import { believing, courtKit, notes, registersWarscrolls } from './fleshEater.fixtures.js';
import {
  FLESH_EATER_EXTENSION as EXT,
  moreAttacks,
  openDelusions,
  stateOf,
} from './fleshEaterCore.js';

const HEROES = [
  'Crypt Ghast Courtier',
  'Abhorrant Cardinal',
  'Abhorrant Gorewarden',
  'Crypt Infernal Courtier',
  'Nagash, Supreme Lord of the Undead',
  'Crypt Haunter Courtier',
  'Grand Justice Gormayne',
  'Royal Decapitator (Scourge of Aqshy)',
  'Royal Decapitator',
  'High Falconer Felgryn',
  'Ushoran, Mortarch of Delusion',
  'Abhorrant Ghoul King on Royal Terrorgheist',
  'Marrowscroll Herald',
  'Abhorrant Archregent',
  'Abhorrant Ghoul King',
  'Abhorrant Ghoul King on Royal Zombie Dragon',
];
const OTHERS = [
  'Crypt Ghouls',
  'Crypt Horrors',
  'Crypt Flayers',
  'Morbheg Knights',
  'Royal Terrorgheist',
  'Varghulf Courtier',
  'Cryptguard',
];
const units = [...HEROES, ...OTHERS].map((name, i) => ({
  name,
  regiment: Math.floor(i / 5),
  ...(i === 0 ? { general: true } : {}),
}));
const kit = courtKit(units);
const { scenario } = kit;
const id = (name: string) => `0:${units.findIndex((u) => u.name === name)}`;
const [GHAST, CARDINAL, WARDEN, INFERNAL, NAGASH, HAUNTER, JUSTICE, SOA_AXE] = HEROES.map(id) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const [AXE, FELGRYN, USHORAN, GK_TERROR, HERALD, REGENT, KING, GK_DRAGON] = HEROES.slice(8).map(
  id,
) as [string, string, string, string, string, string, string, string];
const [GHOULS, HORRORS, FLAYERS, KNIGHTS, TERROR, VARGHULF, GUARD] = OTHERS.map(id) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const [ALARIELLE, DURTHU, DRYCHA, WARSONG, DRYADS] = ['1:0', '1:2', '1:3', '1:5', '1:6'] as const;
/** A Ward (2+) for the tests that need one. */
const ALWAYS_WARD = 'fe5-test-ward';
registerAbility({
  id: ALWAYS_WARD,
  name: 'ward',
  kind: 'passive',
  effectGrants: () => ({ ward: 2 }),
});

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const grants = (s: GameState, u: string) => unitGrants(scenario, s, s.units[u]!);
const weaponOf = (s: GameState, u: string, name?: string) => {
  const w = profileOf(scenario, s.units[u]!).weapons.find((x) =>
    name ? x.name === name : x.kind === 'melee',
  )!;
  return { printed: w, now: abilityWeapon(scenario, s, s.units[u]!, w) };
};
const against = (s: GameState, u: string, target: string, name?: string) =>
  weaponAgainst(scenario, s, {
    attacker: s.units[u]!,
    target: s.units[target]!,
    weapon: weaponOf(s, u, name).now,
    mode: 'fight',
  });
/** `unit` is picked to fight; then its fight ends after `events`. */
const declareFight = (s: GameState, unit: string) => {
  s.units[unit]!.fought = true;
  s.stack.push({ t: 'targets', unit, mode: 'fight' });
  const ctx = kit.ctx(s);
  EXT.afterActionChoices!(ctx, 0);
  return ctx;
};
const endFight = (s: GameState, dice?: number[], events: GameEvent[] = []) => {
  s.stack = [];
  return kit.after(s, events, dice);
};
/** Two units side by side, the second wholly within 12" of the first. */
const beside = (s: GameState, a: string, b: string, x = 20, y = 22) => {
  placeUnit(scenario, s, a, x, y);
  placeUnit(scenario, s, b, x, y + 4);
};

describe('Flesh-eater Courts Heroes (FE5)', () => {
  registersWarscrolls(HEROES, 'flesh-eater-courts');

  it('Marshal of the Peasantry, Knightly Exemplar and Executioner’s Entourage: who fights next', () => {
    for (const [hero, next, other] of [
      [GHAST, GHOULS, GUARD],
      [HAUNTER, HORRORS, GHOULS],
      [AXE, GUARD, HORRORS],
    ] as const) {
      const s = kit.fresh([hero, next, other, DURTHU], 'combat');
      placeUnit(scenario, s, DURTHU, 25, 22);
      kit.near(s, DURTHU, hero, 1);
      placeUnit(scenario, s, other, 25, 18);
      placeUnit(scenario, s, next, 25, 26);
      const ctx = declareFight(s, hero);
      expect(kit.question(s)!.options.map((o) => o.id)).toEqual([next]);
      kit.answer(ctx, next);
      endFight(s);
      expect(place(s)).toMatchObject({ unit: next, reason: 'pileIn' });
      expect(s.units[next]!.fought).toBe(true);
      if (hero === AXE) {
        expect(weaponOf(s, next).now.abilities.map((a) => a.t)).toContain('crit2Hits');
      } else {
        expect(kit.mods(s, next, DURTHU).join()).toMatch(/^hit:.*=1$/);
      }
    }
  });

  it('Vassals, to Arms!: Serfs fight next with +1 to wound, once per turn for the army', () => {
    const s = kit.fresh([KING, GHOULS, DURTHU], 'combat');
    placeUnit(scenario, s, DURTHU, 25, 22);
    kit.near(s, DURTHU, KING, 1);
    placeUnit(scenario, s, GHOULS, 25, 26);
    const ctx = declareFight(s, KING);
    kit.answer(ctx, GHOULS);
    endFight(s);
    expect(kit.mods(s, GHOULS, DURTHU)).toEqual(['wound:Vassals, to Arms!=1']);
    s.stack = [];
    s.units[GHOULS]!.fought = false;
    declareFight(s, KING);
    expect(kit.question(s)).toBeUndefined();
  });

  it('Off With Their Head!: 2D6 over an Infantry Hero’s Health destroys it', () => {
    const fight = (dice: number[]) => {
      const s = kit.fresh([AXE, WARSONG], 'combat');
      placeUnit(scenario, s, WARSONG, 25, 22);
      kit.near(s, WARSONG, AXE, 1);
      declareFight(s, AXE);
      endFight(s, dice);
      return s.units[WARSONG]!.status;
    };
    expect(profileOf(scenario, kit.fresh([WARSONG]).units[WARSONG]!).health).toBe(7);
    expect(fight([3, 4])).toBe('battlefield');
    expect(fight([4, 4])).toBe('destroyed');
  });

  it('Executioner and Enforcer: 1 model dies, and units near ignore the first damage point', () => {
    const s = kit.fresh([SOA_AXE, GHOULS, KNIGHTS, DRYADS]);
    placeUnit(scenario, s, SOA_AXE, 20, 22);
    placeUnit(scenario, s, GHOULS, 20, 25);
    placeUnit(scenario, s, KNIGHTS, 50, 5);
    expect(kit.offers(s, SOA_AXE, FE.EXECUTIONER_ID)).toEqual([GHOULS]);
    kit.use(s, SOA_AXE, FE.EXECUTIONER_ID, GHOULS);
    expect(aliveCount(s.units[GHOULS]!)).toBe(19);
    const ctx = kit.ctx(s);
    const hit = (u: string) => allocateDamage(ctx, s.units[u]!, 1, 'test').taken;
    expect([hit(GHOULS), hit(GHOULS), hit(KNIGHTS)]).toEqual([0, 1, 1]);
  });

  it('Heads on Pikes: a slain Hero’s head and a rage dice take 5 control at an objective', () => {
    const s = kit.fresh([SOA_AXE, WARSONG, DRYADS], 'combat');
    const o = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, DRYADS, o.x, o.y);
    placeUnit(scenario, s, SOA_AXE, o.x, o.y + 7);
    kit.after(s, [kit.attacks(SOA_AXE, WARSONG)]);
    s.players[0].rageDice = 1;
    expect(kit.atEnd(s, SOA_AXE, FE.HEADS_ON_PIKES_ID)).toBeUndefined();
    destroyUnit(kit.ctx(s), s.units[WARSONG]!, 'test');
    const before = controlScores(scenario, s).get(o.id)![1];
    kit.end(s, SOA_AXE, FE.HEADS_ON_PIKES_ID, SOA_AXE);
    expect(s.players[0].rageDice).toBe(0);
    expect(controlScores(scenario, s).get(o.id)![1]).toBe(Math.max(0, before - 5));
  });

  it('Insular Contemplations: +1 to chanting rolls with no enemy within 6"', () => {
    const s = kit.fresh([CARDINAL, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 5);
    expect(grants(s, CARDINAL).chantingBonus).toBe(1);
    kit.near(s, CARDINAL, DRYADS, 5);
    expect(grants(s, CARDINAL).chantingBonus).toBeUndefined();
  });

  it('Banishing Liturgy: +2 to banish, and Ward (4+) against magic', () => {
    const s = kit.fresh([CARDINAL, GHOULS, NAGASH, DRYADS]);
    believing(s, FE.BANISHING_LITURGY_ID);
    expect(grants(s, GHOULS)).toMatchObject({ banishBonus: 2, magicWard: 4 });
    // Utter Contempt: Nagash ignores Delusions.
    expect(grants(s, NAGASH).banishBonus).toBeUndefined();
    expect(grants(s, DRYADS).magicWard).toBeUndefined();
  });
});

describe('Abhorrant Gorewarden (FE5)', () => {
  /** Deploys both armies, the Gorewarden patrolling with the first two units offered. */
  function deploy() {
    let s = kit.engine.newGame(5, { deploy: true });
    let offered: string[] = [];
    for (let i = 0; i < 200; i++) {
      const d = kit.engine.decision(s);
      if (d?.kind === 'packChoice') {
        offered = d.options.map((o) => o.id);
        s = kit.engine.apply(s, { t: 'choose', value: offered.slice(0, 2).join(',') }).state;
        continue;
      }
      if (!d || d.kind !== 'place' || d.reason !== 'deploy') break;
      const unit = s.units[d.unit]!;
      const action: Action =
        unit.id === WARDEN
          ? { t: 'ability', unit: d.unit, abilityId: FE.LORD_OF_THE_MARCHES_ID }
          : { t: 'place', placement: npcDeployPlacement(scenario, s, unit)! };
      s = kit.engine.apply(s, action).state;
    }
    return { s: editable(s), offered };
  }

  it('Lord of the Marches, then Trespassers!: it arrives with 2 units of its regiment', () => {
    const { s, offered } = deploy();
    const mates = offered.slice(0, 2);
    expect(offered.length).toBeGreaterThanOrEqual(2);
    expect(offered.every((u) => scenario.armies[0].units[Number(u.slice(2))]!.regiment === 0)).toBe(
      true,
    );
    expect([WARDEN, ...mates].map((u) => s.units[u]!.status)).toEqual(Array(3).fill('reserve'));
    expect(FE.patrolLeader(s, 0)?.id).toBe(WARDEN);
    // Defenders of the Kingdom can be believed, but does nothing while it is away.
    expect(openDelusions(scenario, s, 0).map((d) => d.id)).toContain(FE.DEFENDERS_ID);
    s.stack = [];
    s.phase = 'movement';
    s.active = 0;
    s.round = 2;
    const ctx = kit.ctx(s);
    EXT.startOfPhase!(ctx, 0);
    const foe = kit.question(s)!.options[0]!.id;
    kit.answer(ctx, foe);
    expect(place(s)).toMatchObject({
      unit: WARDEN,
      minEnemyGap: 9,
      nearerGap: { unit: foe, gap: 6 },
    });
    let t = kit.engine.apply(s, chooseAction(kit.engine, s)).state;
    expect(t.units[WARDEN]).toMatchObject({ status: 'battlefield', setUpThisTurn: true });
    expect(place(t)).toMatchObject({ unit: mates[0], relocate: { target: WARDEN, reach: 12 } });
    t = kit.engine.apply(t, chooseAction(kit.engine, t)).state;
    t = kit.engine.apply(t, chooseAction(kit.engine, t)).state;
    expect(mates.map((u) => t.units[u]!.status)).toEqual(['battlefield', 'battlefield']);
  });

  it('Defenders of the Kingdom: +1 to charge near a Hero, +2 when set up this turn', () => {
    const s = kit.fresh([WARDEN, GHOULS, DRYADS], 'charge');
    beside(s, WARDEN, GHOULS);
    believing(s, FE.DEFENDERS_ID);
    expect(grants(s, GHOULS).chargeRollModifier).toBe(1);
    s.units[GHOULS]!.setUpThisTurn = true;
    expect(grants(s, GHOULS).chargeRollModifier).toBe(2);
    stateOf(s, 0).patrol = [WARDEN];
    s.units[WARDEN]!.status = 'reserve';
    expect(grants(s, GHOULS).chargeRollModifier).toBe(0);
  });
});

describe('Courtiers, Justice and Falconer (FE5)', () => {
  it('Mind-shattering Cacophony: +1 Damage for Crypt Flayers shooting what it hurt', () => {
    const s = kit.fresh([INFERNAL, FLAYERS, DRYADS, DURTHU], 'shooting');
    expect(kit.offers(s, INFERNAL, FE.CACOPHONY_ID)).toBeUndefined();
    kit.after(s, [kit.attacks(INFERNAL, DRYADS, 'shoot')]);
    kit.use(s, INFERNAL, FE.CACOPHONY_ID, DRYADS);
    expect(kit.mods(s, FLAYERS, DRYADS, 'shoot')).toContain('damage:Mind-shattering Cacophony=1');
    expect(kit.mods(s, FLAYERS, DURTHU, 'shoot').join()).not.toContain('Cacophony');
  });

  it('On Winged Steeds: Crypt Flayers that used To Our Liege near it move D3"', () => {
    const s = kit.fresh([INFERNAL, FLAYERS, DRYADS], 'movement');
    beside(s, INFERNAL, FLAYERS);
    placeUnit(scenario, s, DRYADS, 50, 5);
    expect(kit.offered(s, INFERNAL)).not.toContain(FE.WINGED_STEEDS_ID);
    s.units[FLAYERS]!.abilitiesUsed = [FE.TO_OUR_LIEGE_ID];
    kit.use(s, INFERNAL, FE.WINGED_STEEDS_ID, FLAYERS, [3]);
    expect(place(s)).toMatchObject({ unit: FLAYERS, allowance: 3, neverInCombat: true });
  });

  it('Blessed Blood: the Crypt Haunter Courtier heals D3', () => {
    const s = kit.fresh([HAUNTER, DRYADS]);
    expect(kit.offered(s, HAUNTER)).not.toContain(FE.BLESSED_BLOOD_ID);
    s.units[HAUNTER]!.damage = 4;
    kit.use(s, HAUNTER, FE.BLESSED_BLOOD_ID, undefined, [2]);
    expect(s.units[HAUNTER]!.damage).toBe(2);
  });

  it('Arrest those Miscreants: Strike-last in combat with a Hero and with Serfs or Knights', () => {
    const s = kit.fresh([JUSTICE, GHOULS, DURTHU], 'charge');
    placeUnit(scenario, s, GHOULS, 50, 5);
    kit.near(s, JUSTICE, DURTHU, 2);
    kit.use(s, JUSTICE, FE.ARREST_ID, DURTHU, [2]);
    expect(s.effects!.some((e) => e.id === FE.ARREST_ID)).toBe(false);
    s.units[JUSTICE]!.abilitiesUsed = [];
    kit.use(s, JUSTICE, FE.ARREST_ID, DURTHU, [3]);
    expect(grants(s, DURTHU).keywords).not.toContain('STRIKE-LAST');
    const { x, y } = s.units[DURTHU]!.models[0]!;
    placeUnit(scenario, s, GHOULS, x + 2, y + 4);
    expect(grants(s, DURTHU).keywords).toContain('STRIKE-LAST');
    expect(s.effects!.find((e) => e.id === FE.ARREST_ID)!.expires).toBe('startOfNextTurn');
  });

  it('Accusations of Regicide: +1 Damage near a Hero that was hurt this turn', () => {
    const s = kit.fresh([JUSTICE, GHOULS, GUARD, DURTHU], 'combat');
    beside(s, JUSTICE, GHOULS);
    believing(s, FE.REGICIDE_ID);
    expect(kit.mods(s, GHOULS, DURTHU)).toEqual([]);
    const ctx = kit.ctx(s);
    allocateDamage(ctx, s.units[JUSTICE]!, 1, 'test');
    kit.after(s, ctx.events);
    expect(kit.mods(s, GHOULS, DURTHU)).toEqual(['damage:Accusations of Regicide=1']);
    s.turnIndex = 1;
    s.active = 1;
    believing(s, FE.REGICIDE_ID);
    expect(kit.mods(s, GHOULS, DURTHU)).toEqual([]);
  });

  it('Be Mine Eyes and Winged Reconnoitrer: no wards against Felgryn and Serfs', () => {
    const s = kit.fresh([FELGRYN, GHOULS, HORRORS, DURTHU]);
    placeUnit(scenario, s, GHOULS, 5, 40);
    placeUnit(scenario, s, HORRORS, 55, 40);
    kit.near(s, FELGRYN, DURTHU, 15);
    kit.use(s, FELGRYN, FE.BE_MINE_EYES_ID, DURTHU);
    const free = (attacker: string, mode: 'fight' | 'shoot' = 'fight') =>
      wardsIgnored(scenario, s, {
        attacker: s.units[attacker]!,
        target: s.units[DURTHU]!,
        weapon: weaponOf(s, attacker).now,
        mode,
      });
    expect([free(FELGRYN), free(GHOULS), free(HORRORS), free(GHOULS, 'shoot')]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    // Grype stays there until that unit is destroyed.
    s.units[FELGRYN]!.abilitiesUsed = [];
    expect(kit.offered(s, FELGRYN)).not.toContain(FE.BE_MINE_EYES_ID);
  });

  it('Winged Reconnoitrer: the attacks of a Serfs unit roll no wards', () => {
    const s = kit.fresh([FELGRYN, GHOULS, ALARIELLE]);
    placeUnit(scenario, s, FELGRYN, 5, 40);
    kit.near(s, GHOULS, ALARIELLE, 0.5);
    const wards = () => {
      const ctx = kit.ctx(s);
      const w = weaponOf(s, GHOULS).printed;
      resolveAttacks(ctx, {
        t: 'resolve',
        unit: GHOULS,
        mode: 'fight',
        allocations: [{ weaponId: w.id, target: ALARIELLE }],
        allOutAttack: false,
        defended: [],
      });
      return ctx.events.flatMap((e) => (e.t === 'attacks' ? e.dice.ward : [])).length;
    };
    s.effects!.push({
      id: ALWAYS_WARD,
      name: 'ward',
      sourceUnit: ALARIELLE,
      targetUnit: ALARIELLE,
      owner: 1,
      expires: 'battle',
    });
    expect(wards()).toBeGreaterThan(0);
    s.units[ALARIELLE]!.damage = 0;
    s.effects!.push({
      id: FE.BE_MINE_EYES_ID,
      name: 'Grype',
      sourceUnit: FELGRYN,
      targetUnit: ALARIELLE,
      owner: 0,
      expires: 'battle',
    });
    expect(wards()).toBe(0);
  });

  it('Sir Felgryn is Abroad!: -10 control for enemies in combat with Serfs or beasts', () => {
    const s = kit.fresh([FELGRYN, VARGHULF, DURTHU]);
    const o = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, FELGRYN, 5, 5);
    placeUnit(scenario, s, DURTHU, o.x, o.y);
    placeUnit(scenario, s, VARGHULF, o.x + 20, o.y);
    believing(s, FE.FELGRYN_ABROAD_ID);
    expect(controlScores(scenario, s).get(o.id)![1]).toBeGreaterThan(0);
    placeUnit(scenario, s, VARGHULF, o.x + 5, o.y);
    expect(controlScores(scenario, s).get(o.id)![1]).toBe(0);
  });
});

describe('Ushoran, Mortarch of Delusion (FE5)', () => {
  it('Battle Damaged: 4 Attacks for his Monstrous Talons at 10 damage points', () => {
    const s = kit.fresh([USHORAN, DRYADS]);
    s.units[USHORAN]!.damage = 9;
    expect(weaponOf(s, USHORAN, 'Monstrous Talons').now.attacks.plus).toBe(8);
    s.units[USHORAN]!.damage = 10;
    expect(weaponOf(s, USHORAN, 'Monstrous Talons').now.attacks.plus).toBe(4);
  });

  it('Shroudcage Fragment: a roll over its Control gives an enemy in combat Strike-last', () => {
    const s = kit.fresh([USHORAN, DRYADS], 'combat');
    kit.near(s, USHORAN, DRYADS, 1);
    const { control } = profileOf(scenario, s.units[DRYADS]!);
    kit.use(s, USHORAN, FE.SHROUDCAGE_ID, undefined, [control]);
    expect(grants(s, DRYADS).keywords).not.toContain('STRIKE-LAST');
    s.units[USHORAN]!.abilitiesUsed = [];
    s.players[0].usedOncePerTurn = [];
    kit.use(s, USHORAN, FE.SHROUDCAGE_ID, undefined, [control + 1]);
    expect(grants(s, DRYADS).keywords).toContain('STRIKE-LAST');
  });

  it('Epicentre of Delusion: 1 more or less on the delusion roll widens the choice', () => {
    const roll = (die: number) => {
      const s = kit.fresh([USHORAN, REGENT, DRYADS]);
      s.round = 2;
      stateOf(s, 0).delusion = { id: FE.MUSICIANS_PLAY_ID, turn: '1:1' };
      EXT.startOfTurn!(kit.ctx(s, [die]), 0);
      return kit.question(s)!.options.map((o) => o.id);
    };
    expect(roll(1)).not.toContain(FE.MUSICIANS_PLAY_ID);
    for (const die of [2, 3, 4, 5]) expect(roll(die)).toContain(FE.MUSICIANS_PLAY_ID);
  });

  it('Glimpse of Delusion: an enemy model attacks another enemy unit beside it', () => {
    const s = kit.fresh([USHORAN, DRYCHA, DRYADS]);
    placeUnit(scenario, s, USHORAN, 10, 22);
    placeUnit(scenario, s, DRYCHA, 22, 22);
    kit.near(s, DRYCHA, DRYADS, 1, 22, 22);
    let ctx = kit.cast(s, USHORAN, FE.GLIMPSE_ID, DRYCHA);
    // Drycha has no other model, so only the Dryads can be the victim.
    const struck = () =>
      ctx.events.flatMap((e) => (e.t === 'attacks' ? [[e.attacker, e.target, e.attacks]] : []));
    expect(struck()).toHaveLength(1);
    expect(struck()[0]!.slice(0, 2)).toEqual([DRYCHA, DRYADS]);
    // One Dryad attacks: with its own Attacks, not the unit's.
    s.stack = [];
    for (const m of s.units[DRYADS]!.models) m.alive = true;
    s.units[DRYADS]!.status = 'battlefield';
    ctx = kit.cast(s, USHORAN, FE.GLIMPSE_ID, DRYADS);
    expect(
      kit
        .question(s)!
        .options.map((o) => o.id)
        .sort(),
    ).toEqual([DRYCHA, DRYADS].sort());
    kit.answer(ctx, DRYCHA);
    const [row] = struck();
    expect(row!.slice(0, 2)).toEqual([DRYADS, DRYCHA]);
    expect(row![2]).toBeLessThanOrEqual(4);
  });

  it('The One True King: run and charge rolls, and Anti-charge for Serfs at home', () => {
    const s = kit.fresh([USHORAN, GHOULS, NAGASH, DURTHU], 'combat');
    const [home] = scenario.battlefield.territories[scenario.sides[0]];
    const at = (i: 0 | 1) => home!.reduce((n, p) => n + p[i], 0) / home!.length;
    placeUnit(scenario, s, GHOULS, at(0), at(1));
    believing(s, FE.ONE_TRUE_KING_ID);
    expect(grants(s, GHOULS)).toMatchObject({ runRollModifier: 1, chargeRollModifier: 1 });
    expect(grants(s, DURTHU)).toMatchObject({ runRollModifier: -1, chargeRollModifier: -1 });
    expect(grants(s, NAGASH).chargeRollModifier).toBe(0);
    const anti = () => weaponOf(s, GHOULS).now.abilities.some((a) => a.t === 'anti');
    expect(anti()).toBe(true);
    s.units[GHOULS]!.charged = true;
    expect(anti()).toBe(false);
    s.units[GHOULS]!.charged = false;
    placeUnit(scenario, s, GHOULS, 60 - at(0), 44 - at(1));
    expect(anti()).toBe(false);
  });
});

describe('Ghoul Kings and their mounts (FE5)', () => {
  it('Necromantic Limits: at most 10 Attacks, and fewer when badly hurt', () => {
    for (const [unit, name, less] of [
      [GK_TERROR, FE.TERRORGHEIST_TALONS, 4],
      [GK_DRAGON, FE.DRAGON_CLAWS, 5],
    ] as const) {
      const s = kit.fresh([unit, DURTHU], 'combat');
      kit.near(s, unit, DURTHU, 1);
      s.units[unit]!.damage = 10;
      expect(weaponOf(s, unit, name).now.attacks.plus).toBe(less);
      s.units[unit]!.damage = 0;
      const w = weaponOf(s, unit, name).printed;
      expect(moreAttacks(scenario, s.units[unit]!, w, 9).attacks.plus).toBe(10);
    }
  });

  it('Wicked Predator: more Attacks for each command model, against that unit only', () => {
    const s = kit.fresh([GK_TERROR, DRYADS, DURTHU], 'combat');
    kit.near(s, GK_TERROR, DRYADS, 1);
    placeUnit(scenario, s, DURTHU, 5, 5);
    const n = FE.commandModels(scenario, s.units[DRYADS]!);
    expect(n).toBeGreaterThan(0);
    kit.use(s, GK_TERROR, FE.GK_TERROR_PREDATOR_ID, DRYADS);
    const attacks = (target: string) =>
      against(s, GK_TERROR, target, FE.TERRORGHEIST_TALONS).attacks.plus;
    expect(attacks(DRYADS)).toBe(Math.min(10, 6 + n));
    expect(attacks(DURTHU)).toBe(6);
  });

  it('command models: the champion, and a banner and musician for each full share', () => {
    const s = kit.fresh([KNIGHTS, GUARD, GHOULS]);
    const count = (u: string) => FE.commandModels(scenario, s.units[u]!);
    expect([count(KNIGHTS), count(GUARD), count(GHOULS)]).toEqual([3, 3, 1]);
    for (const m of s.units[KNIGHTS]!.models.slice(1)) m.alive = false;
    expect(count(KNIGHTS)).toBe(1);
  });

  it('Ferocious Hunger: +1 to hit for its Companion melee weapons on a 3+', () => {
    const s = kit.fresh([GK_TERROR, DURTHU], 'combat');
    kit.near(s, GK_TERROR, DURTHU, 1);
    kit.use(s, GK_TERROR, FE.FEROCIOUS_HUNGER_ID, undefined, [3]);
    const hits = (name: string) =>
      attackModifiers(scenario, s, {
        attacker: s.units[GK_TERROR]!,
        target: s.units[DURTHU]!,
        weapon: weaponOf(s, GK_TERROR, name).now,
        mode: 'fight',
      }).filter((m) => m.source === 'Ferocious Hunger').length;
    expect([hits("Terrorgheist's Fanged Maw"), hits('Gory Talons and Fangs')]).toEqual([1, 0]);
  });

  it('A Majestic Menagerie: +1 Attacks for Companion melee weapons near a Hero', () => {
    const s = kit.fresh([KING, KNIGHTS, GK_TERROR, DRYADS], 'combat');
    beside(s, KING, KNIGHTS);
    believing(s, FE.MENAGERIE_ID);
    const more = (name: string) => {
      const { printed, now } = weaponOf(s, KNIGHTS, name);
      return now.attacks.plus - printed.attacks.plus;
    };
    expect([more("Nightshrieker's Claws and Teeth"), more('Grisly Lance')]).toEqual([1, 0]);
  });

  it('Monstrous Hunger: non-Hero Monsters near it can run and charge', () => {
    const s = kit.fresh([GK_DRAGON, TERROR, GK_TERROR, DRYADS]);
    beside(s, GK_DRAGON, TERROR, 20, 18);
    placeUnit(scenario, s, GK_TERROR, 27, 18);
    expect(grants(s, TERROR).runAndCharge).toBe(true);
    expect(grants(s, GK_TERROR).runAndCharge).toBeUndefined();
    placeUnit(scenario, s, TERROR, 55, 40);
    expect(grants(s, TERROR).runAndCharge).toBeUndefined();
  });

  it('Draconic Terror: a roll over its Control stops an enemy using commands', () => {
    const s = kit.fresh([GK_DRAGON, DRYADS], 'combat');
    kit.near(s, GK_DRAGON, DRYADS, 1);
    kit.use(s, GK_DRAGON, FE.DRACONIC_TERROR_ID, DRYADS, [6]);
    expect(grants(s, DRYADS).cannotUseCommands).toBe(true);
  });

  it('For the Kingdom!: +1 to charge near a Hero, +2 near the Zombie Dragon', () => {
    const s = kit.fresh([KING, GK_DRAGON, KNIGHTS, GHOULS, DRYADS], 'charge');
    beside(s, KING, KNIGHTS);
    placeUnit(scenario, s, GHOULS, 24, 24);
    placeUnit(scenario, s, GK_DRAGON, 55, 40);
    believing(s, FE.FOR_THE_KINGDOM_ID);
    expect(grants(s, KNIGHTS).chargeRollModifier).toBe(1);
    expect(grants(s, GHOULS).chargeRollModifier).toBe(0);
    placeUnit(scenario, s, GK_DRAGON, 26, 26);
    expect(grants(s, KNIGHTS).chargeRollModifier).toBe(2);
  });

  it('Code of Honour: +1 Damage for non-Unique Heroes against Heroes', () => {
    const s = kit.fresh([KING, USHORAN, DURTHU, DRYADS], 'combat');
    believing(s, FE.CODE_OF_HONOUR_ID);
    const honour = (a: string, t: string) => kit.mods(s, a, t).join().includes('Code of Honour');
    expect([honour(KING, DURTHU), honour(KING, DRYADS), honour(USHORAN, DURTHU)]).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe('Archregent, Herald and Nagash (FE5)', () => {
  it('Countless Servants: on a 3+ up to 3 Serfs, or 1 Knight, come back', () => {
    const s = kit.fresh([REGENT, GHOULS, HORRORS, DRYADS]);
    beside(s, REGENT, GHOULS);
    placeUnit(scenario, s, HORRORS, 24, 24);
    for (const m of s.units[GHOULS]!.models.slice(-5)) m.alive = false;
    for (const m of s.units[HORRORS]!.models.slice(-2)) m.alive = false;
    const again = (target: string, die: number) => {
      s.players[0].usedOncePerTurn = [];
      kit.use(s, REGENT, FE.COUNTLESS_SERVANTS_ID, target, [die]);
      return aliveCount(s.units[target]!);
    };
    expect([again(GHOULS, 2), again(GHOULS, 3), again(HORRORS, 6)]).toEqual([15, 18, 2]);
  });

  it('Musicians, Play!: -1 to hit for shooting at units near a Hero', () => {
    const s = kit.fresh([REGENT, GHOULS, DRYCHA], 'shooting', 1);
    beside(s, REGENT, GHOULS);
    believing(s, FE.MUSICIANS_PLAY_ID);
    const mods = (mode: 'fight' | 'shoot') =>
      attackModifiers(scenario, s, {
        attacker: s.units[DRYCHA]!,
        target: s.units[GHOULS]!,
        weapon: weaponOf(s, DRYCHA).now,
        mode,
      }).map((m) => `${m.source}=${m.value}`);
    expect(mods('shoot')).toContain('Musicians, Play!=-1');
    expect(mods('fight')).not.toContain('Musicians, Play!=-1');
  });

  const entreated = (answer: 'accept' | 'reject') => {
    const s = kit.fresh([HERALD, ALARIELLE, DRYADS], 'charge', 1);
    placeUnit(scenario, s, DRYADS, 5, 5);
    kit.near(s, HERALD, ALARIELLE, 5);
    const offered = EXT.endOfPhaseOptions!(scenario, s, 0).find(
      (o) => o.abilityId === FE.ENTREATY_ID,
    );
    expect(offered?.targets).toEqual([ALARIELLE]);
    const ctx = kit.use(s, HERALD, FE.ENTREATY_ID, ALARIELLE, [3]);
    expect(kit.question(s)!.player).toBe(1);
    kit.answer(ctx, answer);
    return s;
  };

  it("The King's Entreaty: rejected, the target has Strike-last this turn", () => {
    const s = entreated('reject');
    expect(grants(s, ALARIELLE).keywords).toContain('STRIKE-LAST');
  });

  it("The King's Entreaty accepted, Infected: a command has no effect on a 5+", () => {
    const s = entreated('accept');
    expect(grants(s, ALARIELLE).keywords).toContain('INFECTED');
    const negated = (dice: number[], unit: string = ALARIELLE) =>
      commandNegated(kit.ctx(s, dice), s.units[unit]!, 'allOutAttack');
    expect([negated([4]), negated([5])]).toEqual([false, true]);
    expect(negated([], DRYADS)).toBe(false);
    // Without a Herald there is nobody to react.
    s.units[HERALD]!.status = 'destroyed';
    expect(negated([])).toBe(false);
  });

  it('Infected: a spell fails on a 5+, and still counts as cast', () => {
    const s = entreated('accept');
    s.phase = 'hero';
    const option = kit.engine
      .unitOptions(s, ALARIELLE)
      .find((o) => o.t === 'ability' && o.kind === 'summon' && o.targets.length === 0);
    if (option?.t !== 'ability') throw new Error('Alarielle has nothing to cast');
    const ctx = kit.ctx(s, [5]);
    declareAbility(ctx, { t: 'ability', unit: ALARIELLE, abilityId: option.abilityId });
    expect(ctx.events.some((e) => e.t === 'cast')).toBe(false);
    expect(notes(ctx.events).join()).toContain('fails');
    expect(s.units[ALARIELLE]!.castsUsed).toBe(1);
  });

  it('Nagash: Battle Damaged and The Staff of Power', () => {
    const s = kit.fresh([NAGASH, DRYADS]);
    const power = () => remainingPowerLevel(scenario, s.units[NAGASH]!);
    expect([power(), grants(s, NAGASH).castingRollBonus]).toEqual([9, 2]);
    s.units[NAGASH]!.damage = 10;
    expect(power()).toBe(6);
    kit.after(s, [
      {
        t: 'cast',
        unit: NAGASH,
        ability: 'x',
        dice: [1, 1],
        total: 2,
        targetValue: 7,
        success: false,
        miscast: true,
      },
    ]);
    expect(grants(s, NAGASH).castingRollBonus).toBeUndefined();
    expect(grants(s, NAGASH).castsAfterMiscast).toBe(true);
  });

  it('Hand of Dust: a guess destroys a Hero or Monster in combat with him', () => {
    const s = kit.fresh([NAGASH, DURTHU, DRYADS], 'combat');
    kit.near(s, NAGASH, DURTHU, 1);
    expect(kit.atEnd(s, NAGASH, FE.HAND_OF_DUST_ID)).toEqual([DURTHU]);
    kit.end(s, NAGASH, FE.HAND_OF_DUST_ID, DURTHU, [2]);
    expect(s.units[DURTHU]!.status).toBe('destroyed');
  });

  it('Supreme Lord of the Undead: a destroyed unit comes back whole near him', () => {
    const s = kit.fresh([NAGASH, HORRORS, DRYADS]);
    placeUnit(scenario, s, NAGASH, 20, 22);
    placeUnit(scenario, s, DRYADS, 55, 5);
    destroyUnit(kit.ctx(s), s.units[HORRORS]!, 'test');
    kit.use(s, NAGASH, FE.SUPREME_LORD_ID, HORRORS);
    expect(aliveCount(s.units[HORRORS]!)).toBe(3);
    expect(place(s)).toMatchObject({ reason: 'replacement', minEnemyGap: 9 });
    s.units[HORRORS]!.models.forEach((m, i) => (m.y += i * 2.1));
    expect(kit.wrong(s, 27, 22)).toEqual([]);
    expect(kit.wrong(s, 40, 22)).not.toEqual([]);
  });

  it('Invocation of Nagash: mortal damage, slain models back, or Ward (5+)', () => {
    const s = kit.fresh([NAGASH, GHOULS, DURTHU]);
    kit.cast(s, NAGASH, FE.INVOCATION_ID, DURTHU, [3]);
    expect(kit.hurt(s, DURTHU)).toBe(3);
    kit.cast(s, NAGASH, FE.INVOCATION_ID, GHOULS);
    expect(grants(s, GHOULS).ward).toBe(5);
    for (const m of s.units[GHOULS]!.models.slice(-5)) m.alive = false;
    const ctx = kit.cast(s, NAGASH, FE.INVOCATION_ID, GHOULS);
    kit.answer(ctx, 'return');
    expect(aliveCount(s.units[GHOULS]!)).toBe(18);
  });

  it('Utter Contempt: Nagash neither gains nor loses by a Delusion', () => {
    const s = kit.fresh([NAGASH, REGENT, DURTHU], 'combat');
    beside(s, REGENT, NAGASH);
    s.units[NAGASH]!.charged = true;
    believing(s, GLORIOUS_BANQUET_ID);
    expect(kit.mods(s, NAGASH, DURTHU)).toEqual([]);
    s.units[REGENT]!.charged = true;
    expect(kit.mods(s, REGENT, DURTHU)).toEqual(['hit:A Glorious Banquet=1']);
  });
});
