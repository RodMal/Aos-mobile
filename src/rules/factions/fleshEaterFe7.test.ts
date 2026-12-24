import { describe, expect, it } from 'vitest';
import { abilityWeapon, critOnOf, getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { courtKit } from './fleshEater.fixtures.js';
import { stateOf } from './fleshEaterCore.js';
import * as FL from './fleshEaterLores.js';

const NAMES = [
  'Abhorrant Cardinal',
  'Abhorrant Archregent',
  'Crypt Ghouls',
  'Morbheg Knights',
  'Varghulf Courtier',
  'Nagash, Supreme Lord of the Undead',
];
const kit = courtKit(
  NAMES.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
);
const { scenario } = kit;
const [CARDINAL, REGENT, GHOULS, KNIGHTS, VARGHULF, NAGASH] = NAMES.map((_, i) => `0:${i}`) as [
  string,
  string,
  string,
  string,
  string,
  string,
];
const [DURTHU, DRYADS] = ['1:2', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const grants = (s: GameState, u: string) => unitGrants(scenario, s, s.units[u]!);
/** The answer to `prayer` with the chanting roll `roll`. */
const chant = (s: GameState, prayer: string, target: string, roll: number, second?: string) =>
  getAbility(prayer)!.resolve!({
    ctx: kit.ctx(s),
    unit: s.units[CARDINAL]!,
    target: s.units[target]!,
    ...(second ? { secondTarget: s.units[second]! } : {}),
    roll,
  });
const optionTargets = (s: GameState, unit: string, ability: string) =>
  magicOptionsForUnit(scenario, s, s.units[unit]!).flatMap((o) =>
    o.t === 'ability' && o.abilityId === ability ? (o.targets ?? []) : [],
  );
const fought = (attacker: string, hit: number[]): GameEvent => ({
  t: 'attacks',
  attacker,
  target: GHOULS,
  weapon: 'w',
  mode: 'fight',
  attacks: hit.length,
  hits: 0,
  crits: 0,
  wounds: 0,
  unsaved: 0,
  mortal: 0,
  damage: 0,
  warded: 0,
  dice: { hit, wound: [], save: [], ward: [] },
});

describe('Flesh-eater Courts lores and manifestations (FE7)', () => {
  it('Excommunication: no positive save modifiers, and no ward on a 10+', () => {
    for (const [roll, high] of [
      [9, undefined],
      [10, true],
    ] as const) {
      const s = kit.fresh([CARDINAL, DURTHU], 'hero');
      chant(s, FL.EXCOMMUNICATION_ID, DURTHU, roll);
      expect(grants(s, DURTHU).ignorePositiveSaveModifiers).toBe(true);
      expect(grants(s, DURTHU).disableWard).toBe(high);
    }
  });

  it('Charnel Conviction: Ward (5+), on a second unit too with a 10+', () => {
    const s = kit.fresh([CARDINAL, GHOULS, KNIGHTS], 'hero');
    chant(s, FL.CHARNEL_CONVICTION_ID, GHOULS, 9, KNIGHTS);
    expect([grants(s, GHOULS).ward, grants(s, KNIGHTS).ward]).toEqual([5, 6]);
    chant(s, FL.CHARNEL_CONVICTION_ID, GHOULS, 10, KNIGHTS);
    expect(grants(s, KNIGHTS).ward).toBe(5);
  });

  it('The Summerking’s Favour: +1 Damage, or with a 10+ perhaps two fights', () => {
    const s = kit.fresh([CARDINAL, REGENT, NAGASH, DURTHU], 'hero');
    placeUnit(scenario, s, CARDINAL, 20, 22);
    placeUnit(scenario, s, REGENT, 20, 26);
    placeUnit(scenario, s, NAGASH, 26, 22);
    const targets = optionTargets(s, CARDINAL, FL.SUMMERKINGS_FAVOUR_ID);
    expect(targets).toContain(REGENT);
    expect(targets).not.toContain(NAGASH);
    chant(s, FL.SUMMERKINGS_FAVOUR_ID, REGENT, 6);
    expect(kit.mods(s, REGENT, DURTHU)).toContain('damage:Renowned Might=1');

    chant(s, FL.SUMMERKINGS_FAVOUR_ID, REGENT, 10);
    kit.answer(kit.ctx(s), 'tenacity');
    s.phase = 'combat';
    s.units[REGENT]!.fought = true;
    s.stack.push({ t: 'targets', unit: REGENT, mode: 'fight' });
    kit.after(s, []);
    s.stack = [];
    kit.after(s, []);
    expect(s.units[REGENT]!.fought).toBe(false);
    expect(grants(s, REGENT).keywords).toContain('STRIKE-LAST');
    // The second fight is the last.
    s.units[REGENT]!.fought = true;
    s.stack.push({ t: 'targets', unit: REGENT, mode: 'fight' });
    kit.after(s, []);
    s.stack = [];
    kit.after(s, []);
    expect(s.units[REGENT]!.fought).toBe(true);
  });

  it('Charnel Feast: a slain model returns to Serfs nearby for each damage point', () => {
    const feast = (gap: number) => {
      const s = kit.fresh([REGENT, GHOULS, DRYADS], 'hero');
      s.units[GHOULS]!.models.slice(-5).forEach((m) => (m.alive = false));
      kit.near(s, GHOULS, DRYADS, gap);
      const before = aliveCount(s.units[GHOULS]!);
      kit.cast(s, REGENT, FL.CHARNEL_FEAST_ID, DRYADS, [3]);
      expect(kit.hurt(s, DRYADS)).toBe(3);
      return aliveCount(s.units[GHOULS]!) - before;
    };
    expect(feast(4)).toBe(3);
    expect(feast(8)).toBe(0);
  });

  it('Deranged Transformation: +2" Move and +1 to wound in combat', () => {
    const s = kit.fresh([REGENT, GHOULS, VARGHULF, DURTHU], 'hero');
    placeUnit(scenario, s, REGENT, 20, 22);
    placeUnit(scenario, s, GHOULS, 20, 26);
    placeUnit(scenario, s, VARGHULF, 24, 22);
    const targets = optionTargets(s, REGENT, FL.DERANGED_TRANSFORMATION_ID);
    expect(targets).toContain(GHOULS);
    expect(targets).not.toContain(VARGHULF);
    kit.cast(s, REGENT, FL.DERANGED_TRANSFORMATION_ID, GHOULS);
    expect(grants(s, GHOULS).moveBonus).toBe(2);
    expect(kit.mods(s, GHOULS, DURTHU)).toContain('wound:Deranged Transformation=1');
  });

  it('Miasma of Madness: 1 mortal damage for each hit roll of 1, once the fight is over', () => {
    const s = kit.fresh([REGENT, GHOULS, DURTHU], 'combat');
    kit.cast(s, REGENT, FL.MIASMA_ID, DURTHU);
    s.stack.push({ t: 'targets', unit: DURTHU, mode: 'fight' });
    kit.after(s, [fought(DURTHU, [1, 2, 1])]);
    expect(kit.hurt(s, DURTHU)).toBe(0);
    s.stack = [];
    kit.after(s, [fought(DURTHU, [6, 1])]);
    expect(kit.hurt(s, DURTHU)).toBe(3);
    kit.after(s, [fought(DRYADS, [1])]);
    expect(kit.hurt(s, DRYADS)).toBe(0);
  });

  it('the three summoning spells are cast by the army’s Wizards', () => {
    const s = kit.fresh([CARDINAL, REGENT], 'hero');
    const summons = (u: string) =>
      magicOptionsForUnit(scenario, s, s.units[u]!)
        .flatMap((o) => (o.t === 'ability' ? [o.name] : []))
        .filter((n) => /Barricade|Chalice|Stampede/.test(n));
    expect(summons(REGENT)).toHaveLength(3);
    expect(summons(CARDINAL)).toHaveLength(0);
  });

  it('Grasping Hands: no Run or Retreat, and half the Move, near the Barricade', () => {
    const s = kit.fresh([REGENT, GHOULS, DRYADS], 'movement');
    const wall = kit.summon(s, FL.BARRICADE_WARSCROLL, 30, 22, REGENT);
    kit.after(s, [{ t: 'moved', unit: wall, kind: 'summon', dice: [], distance: 0 }]);
    placeUnit(scenario, s, DRYADS, 30, 25);
    placeUnit(scenario, s, GHOULS, 30, 18);
    const { move } = profileOf(scenario, s.units[DRYADS]!);
    expect(grants(s, DRYADS)).toMatchObject({
      cannotRun: true,
      cannotRetreat: true,
      moveBonus: Math.ceil(move / 2) - move,
    });
    expect(grants(s, GHOULS).cannotRun).toBeUndefined();
  });

  it('Overflowing Gore: the opponent picks one of the two effects', () => {
    const pick = (answer: string) => {
      const s = kit.fresh([REGENT, GHOULS, DRYADS], 'combat');
      const chalice = kit.summon(s, FL.CHALICE_WARSCROLL, 30, 22, REGENT);
      placeUnit(scenario, s, DRYADS, 30, 25);
      const ctx = kit.use(s, chalice, FL.OVERFLOWING_GORE_ID, DRYADS, [3]);
      expect(kit.question(s)!.player).toBe(1);
      kit.answer(ctx, answer);
      return s;
    };
    expect(grants(pick('drink'), DRYADS).weaponAbilitiesOff).toBe(true);
    const s = pick('suffer');
    const weapon = profileOf(scenario, s.units[GHOULS]!).weapons[0]!;
    const crit = (target: string) =>
      critOnOf(scenario, s, {
        attacker: s.units[GHOULS]!,
        target: s.units[target]!,
        weapon,
        mode: 'fight',
      });
    expect([crit(DRYADS), crit(DURTHU)]).toEqual([5, 6]);
  });

  it('Trampled Underfoot: a longer roll each round, and more attacks after a charge', () => {
    const s = kit.fresh([REGENT, DURTHU], 'charge');
    const herd = kit.summon(s, FL.STAMPEDE_WARSCROLL, 20, 22, REGENT);
    placeUnit(scenario, s, DURTHU, 34, 22);
    s.round = 2;
    kit.after(s, [{ t: 'moved', unit: herd, kind: 'summon', dice: [], distance: 0 }]);
    expect(FL.stampedeDice(s, 0)).toBe(2);
    s.round = 3;
    kit.use(s, herd, FL.TRAMPLED_UNDERFOOT_ID, undefined, [6, 5, 4]);
    expect(place(s)).toMatchObject({
      allowance: 15,
      throughCombat: true,
      crossDamage: 'Trampled Underfoot',
    });
    // Where it stands beside Durthu decides: within 3" of him it must be within 1/2".
    const beside = (gap: number) => {
      const t = structuredClone(s);
      kit.near(t, herd, DURTHU, gap);
      const { x, y } = t.units[herd]!.models[0]!;
      const enemy = t.units[DURTHU]!.models[0]!;
      t.units[herd]!.models[0]!.y += 6;
      return kit.wrong(t, x, y).length + (enemy.alive ? 0 : 1);
    };
    expect([beside(0.3), beside(2), beside(4)]).toEqual([0, 1, 0]);

    kit.near(s, herd, DURTHU, 0.3);
    s.stack = [];
    kit.after(s, []);
    expect(s.units[herd]!.charged).toBe(true);
    const weapon = profileOf(scenario, s.units[herd]!).weapons[0]!;
    expect(abilityWeapon(scenario, s, s.units[herd]!, weapon).attacks.plus).toBe(
      weapon.attacks.plus + 15,
    );
    expect(stateOf(s, 0).stampede).toEqual({ round: 2 });
  });

  it('Trampled Underfoot: no charge when it ends away from the enemy', () => {
    const s = kit.fresh([REGENT, DURTHU], 'charge');
    const herd = kit.summon(s, FL.STAMPEDE_WARSCROLL, 20, 22, REGENT);
    placeUnit(scenario, s, DURTHU, 50, 22);
    kit.use(s, herd, FL.TRAMPLED_UNDERFOOT_ID, undefined, [1, 1]);
    s.stack = [];
    kit.after(s, []);
    expect(s.units[herd]!.charged).toBe(false);
  });
});
