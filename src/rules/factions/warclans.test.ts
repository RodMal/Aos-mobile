/** IJ3 and IJ7: what Ironjawz and Kruleboyz share, tested in an Ironjawz army. */
import { describe, expect, it } from 'vitest';
import { controlOf, getAbility } from '../../engine/abilities/effects.js';
import { magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { destroyUnit } from '../../engine/damage.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { GameState } from '../../engine/types.js';
import { jawzKit, looks, registersWarscrolls } from './ironjawz.fixtures.js';
import { BASH_EM_ID, EADBUTT_ID, KILLA_BEAT_ID } from './ironjawzLores.js';
import * as WC from './warclans.js';

const NAMES = [
  'Kragnos, the End of Empires',
  'Weirdnob Shaman',
  'Warchanter',
  'Brutes',
  'Gore-gruntas',
];
const kit = jawzKit(
  NAMES.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
);
const { scenario } = kit;
const { place, grants, weapon } = looks(kit);
const [KRAGNOS, SHAMAN, CHANTER, BRUTES, GRUNTAS] = NAMES.map((_, i) => `0:${i}`) as [
  string,
  string,
  string,
  string,
  string,
];
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;
const K = WC.WARCLAN_KRAGNOS;
const summoned = (s: GameState, unit: string) =>
  kit.after(s, [{ t: 'moved', unit, kind: 'summon', dice: [], distance: 0 }]);

describe('Kragnos for the warclans (IJ3)', () => {
  registersWarscrolls(
    ['Kragnos, the End of Empires', 'Gork-Roara', 'Foot of Gork', 'Morkspit Marsh'],
    'ironjawz',
  );

  it('Battle Damaged: the Dread Mace has 4 Attacks and he has Control 10 at 10 damage', () => {
    const s = kit.fresh([KRAGNOS, DURTHU]);
    const look = () => [
      weapon(s, KRAGNOS, 'The Dread Mace').now.attacks.plus,
      controlOf(scenario, s, s.units[KRAGNOS]!),
    ];
    s.units[KRAGNOS]!.damage = 9;
    expect(look()).toEqual([6, 15]);
    s.units[KRAGNOS]!.damage = 10;
    expect(look()).toEqual([4, 10]);
  });

  it('Avatar of Destruction: 6 damage points in place of being destroyed', () => {
    const s = kit.fresh([KRAGNOS, DURTHU]);
    destroyUnit(kit.ctx(s), s.units[KRAGNOS]!, 'test');
    expect([s.units[KRAGNOS]!.status, s.units[KRAGNOS]!.damage]).toEqual(['battlefield', 6]);
  });

  it('The Shield Inviolate: on a 3+ an enemy spell has no effect on him', () => {
    const s = kit.fresh([KRAGNOS, SHAMAN, ALARIELLE]);
    const shield = (die: number, ability: string, from: string) =>
      getAbility(K.shield)!.shrugsOffAbility!(
        kit.ctx(s, [die]),
        s.units[KRAGNOS]!,
        s.units[from]!,
        ability,
      );
    expect(shield(2, EADBUTT_ID, ALARIELLE)).toBe(false);
    expect(shield(3, EADBUTT_ID, ALARIELLE)).toBe(true);
    expect(shield(6, BASH_EM_ID, SHAMAN)).toBe(false);
    expect(shield(6, KILLA_BEAT_ID, ALARIELLE)).toBe(false);
  });

  it('Rampaging Destruction: each enemy within 1", or 2D6 multiplied on a Monster', () => {
    const s = kit.fresh([KRAGNOS, DRYADS], 'charge');
    kit.near(s, KRAGNOS, DRYADS, 0.5);
    expect(kit.offered(s, KRAGNOS)).not.toContain(K.rampaging);
    s.units[KRAGNOS]!.charged = true;
    kit.use(s, KRAGNOS, K.rampaging, undefined, [4]);
    expect(kit.hurt(s, DRYADS)).toBe(4);
    // Once per turn for the army.
    s.units[KRAGNOS]!.abilitiesUsed = [];
    expect(kit.offered(s, KRAGNOS)).not.toContain(K.rampaging);

    const monster = (dice: number[]) => {
      const t = kit.fresh([KRAGNOS, DURTHU], 'charge');
      kit.near(t, KRAGNOS, DURTHU, 0.5);
      t.units[KRAGNOS]!.charged = true;
      kit.use(t, KRAGNOS, K.rampaging);
      expect(kit.question(t)!.options.map((o) => o.id)).toEqual(['near', DURTHU]);
      kit.answer(kit.ctx(t, dice), DURTHU);
      return kit.hurt(t, DURTHU);
    };
    expect(monster([2, 4])).toBe(8);
    expect(monster([3, 4])).toBe(0);
  });

  it('The End of Empires: 1 more charge dice for Destruction units wholly within 12"', () => {
    const s = kit.fresh([KRAGNOS, BRUTES, GRUNTAS, DRYADS], 'charge');
    placeUnit(scenario, s, KRAGNOS, 20, 22);
    placeUnit(scenario, s, BRUTES, 20, 29);
    placeUnit(scenario, s, GRUNTAS, 45, 22);
    kit.use(s, KRAGNOS, K.empires);
    expect(grants(s, KRAGNOS).chargeExtraDie).toBeDefined();
    expect(grants(s, BRUTES).chargeExtraDie).toBeDefined();
    expect(grants(s, GRUNTAS).chargeExtraDie).toBeUndefined();
  });
});

describe('Manifestations of Gorkamorka (IJ7)', () => {
  it('the three summoning spells are cast by the army’s Wizards', () => {
    const s = kit.fresh([SHAMAN, CHANTER], 'hero');
    const summons = (u: string) =>
      magicOptionsForUnit(scenario, s, s.units[u]!)
        .flatMap((o) => (o.t === 'ability' ? [o.name] : []))
        .filter((n) => /Marsh|Foot|Roara/.test(n));
    expect(summons(SHAMAN)).toHaveLength(3);
    expect(summons(CHANTER)).toHaveLength(0);
  });

  it('Bellowing Waaagh!-Cries: +1 or +2 to magic rolls, wounds on 1-2, +1 to charge on each 5+', () => {
    const s = kit.fresh([SHAMAN, CHANTER, BRUTES, DRYADS], 'hero');
    const roara = kit.summon(s, WC.ROARA_WARSCROLL, 20, 22, SHAMAN);
    placeUnit(scenario, s, SHAMAN, 23, 22);
    placeUnit(scenario, s, CHANTER, 40, 22);
    placeUnit(scenario, s, BRUTES, 20, 28);
    expect(kit.offers(s, roara, WC.BELLOWING_ID)).toEqual([SHAMAN]);
    const ctx = kit.use(s, roara, WC.BELLOWING_ID, SHAMAN);
    kit.answer(ctx, '1');
    expect(grants(s, SHAMAN).castingBonus).toBe(1);

    s.effects = [];
    s.units[SHAMAN]!.damage = 0;
    s.units[roara]!.abilitiesUsed = [];
    kit.use(s, roara, WC.BELLOWING_ID, SHAMAN);
    kit.answer(kit.ctx(s, [2, 5]), '2');
    expect(grants(s, SHAMAN).castingBonus).toBe(2);
    expect(s.units[SHAMAN]!.damage).toBe(1);
    expect([BRUTES, CHANTER].map((u) => grants(s, u).chargeRollModifier)).toEqual([1, 0]);
    expect(s.effects!.every((e) => e.expires !== 'turn')).toBe(true);

    s.effects = [];
    s.units[roara]!.abilitiesUsed = [];
    kit.use(s, roara, WC.BELLOWING_ID, SHAMAN);
    kit.answer(kit.ctx(s, [6, 5]), '2');
    expect(grants(s, BRUTES).chargeRollModifier).toBe(2);
  });

  it('Wandering Destruction and Multiple Parts: a part moves, and stomps the enemies near it', () => {
    const s = kit.fresh([SHAMAN, DRYADS, DURTHU], 'movement');
    const foot = kit.summon(s, WC.FOOT_WARSCROLL, 20, 22, SHAMAN);
    s.units[foot]!.models.push({ x: 26, y: 22, rot: 0, alive: true });
    placeUnit(scenario, s, DRYADS, 20, 10);
    placeUnit(scenario, s, DURTHU, 34, 22);
    kit.use(s, foot, WC.WANDERING_DESTRUCTION_ID);
    expect(place(s).relocate).toEqual({ kind: 'translocation', nearEnemies: true });
    // The first part goes beside Durthu, wholly within 9" of the second.
    const spot = {
      unit: foot,
      models: [
        { i: 0, x: 30, y: 24, rot: 0 },
        { i: 1, x: 26, y: 22, rot: 0 },
      ],
    };
    expect(kit.engine.checkPlacement(s, spot).map((v) => v.message)).toEqual([]);
    const far = { unit: foot, models: [{ i: 0, x: 40, y: 24, rot: 0 }, spot.models[1]!] };
    expect(kit.engine.checkPlacement(s, far)).not.toEqual([]);
    Object.assign(s.units[foot]!.models[0]!, { x: 30, y: 24 });
    s.stack = [];
    kit.after(s, [], [3]);
    expect([kit.hurt(s, DURTHU), kit.hurt(s, DRYADS)]).toEqual([3, 0]);
    expect(grants(s, DURTHU).chargeDiceFewer).toBe(1);
    expect(grants(s, DRYADS).chargeDiceFewer).toBeUndefined();
  });

  it('Tricksy Footing and Grasping Gunge: -3 to enemy control scores and no Run within 6"', () => {
    const s = kit.fresh([SHAMAN, BRUTES, DRYADS], 'movement');
    const marsh = kit.summon(s, WC.MARSH_WARSCROLL, 20, 22, SHAMAN);
    summoned(s, marsh);
    placeUnit(scenario, s, DRYADS, 25, 22);
    placeUnit(scenario, s, BRUTES, 20, 28);
    const penalty = (u: string) =>
      s.effects!.reduce(
        (n, e) =>
          n + (getAbility(e.id)?.effectAuraControlScoreBonus?.(e, s.units[u]!, scenario, s) ?? 0),
        0,
      );
    expect([penalty(DRYADS), penalty(BRUTES)]).toEqual([-3, 0]);
    expect([DRYADS, BRUTES].map((u) => grants(s, u).cannotRun)).toEqual([true, undefined]);
    placeUnit(scenario, s, DRYADS, 40, 22);
    expect([penalty(DRYADS), grants(s, DRYADS).cannotRun]).toEqual([0, undefined]);
  });
});
