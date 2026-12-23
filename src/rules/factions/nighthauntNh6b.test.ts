import { describe, expect, it } from 'vitest';
import {
  chargeDiceCount,
  chargeExclusions,
  controlScoreBonusOf,
  effectiveWard,
  getAbility,
  unitGrants,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import { activeObjectives } from '../core/objectives.js';
import { nighthauntKit, registersWarscrolls } from './nighthaunt.fixtures.js';
import { NIGHTHAUNT_EXTENSION as EXT, readState } from './nighthauntCore.js';
import * as NH from './nighthauntUnits.js';

const NAMES = [
  'Bladegheist Revenants',
  'Chainrasps',
  'Pyregheists',
  'Dreadblade Harrows',
  'Craventhrone Guard',
  "The Headsmen's Curse",
  'Myrmourn Banshees',
  'Spirit Hosts (Scourge of Aqshy)',
  'Spirit Hosts',
];
const kit = nighthauntKit([
  { name: 'Krulghast Cruciator', regiment: 0, general: true },
  { name: 'Spirit Torment', regiment: 0 },
  { name: 'Guardian of Souls', regiment: 0 },
  ...NAMES.map((name, i) => ({ name, regiment: 1 + (i % 4) })),
]);
const { scenario, engine } = kit;
const KRULGHAST = '0:0';
const GUARDIAN = '0:2';
const BLADES = '0:3';
const RASPS = '0:4';
const PYRE = '0:5';
const HARROWS = '0:6';
const GUARD = '0:7';
const HEADSMEN = '0:8';
const MYRMOURN = '0:9';
const AQSHY_HOSTS = '0:10';
const HOSTS = '0:11';
const [DURTHU, DRYCHA, DRYADS] = ['1:2', '1:3', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const put = (s: GameState, who: string, x: number, y: number) => placeUnit(scenario, s, who, x, y);
const grants = (s: GameState, who: string) => unitGrants(scenario, s, s.units[who]!);

describe('Nighthaunt units, part 2 (NH6)', () => {
  registersWarscrolls(NAMES, 'nighthaunt');

  it('Thrashing Desperation: no charge ends by it on an unmodified roll under 7', () => {
    const s = kit.fresh([BLADES, DRYADS], 'charge', 1);
    const [o] = activeObjectives(scenario, s);
    put(s, BLADES, o!.x, o!.y);
    const charge = (dice: number[]) => {
      s.stack = [{ t: 'place', unit: DRYADS, reason: 'charge', allowance: 9, dice }];
      return chargeExclusions(scenario, s, s.units[DRYADS]!).map((u) => u.id);
    };
    expect(charge([1, 2])).toEqual([]);
    s.objectives.find((x) => x.id === o!.id)!.controller = 0;
    expect(charge([2, 4])).toEqual([BLADES]);
    expect(charge([3, 4])).toEqual([]);
  });

  it('Chilling Horde: up to 3 Chainrasps units move 6" before the first turn', () => {
    const s = kit.fresh([RASPS, DRYADS]);
    kit.near(s, RASPS, DRYADS, 14);
    s.round = 1;
    delete readState(s, 0).deployed;
    const ctx = kit.ctx(s);
    EXT.startOfRound!(ctx, 0);
    expect(kit.question(s)).toMatchObject({ key: 'nhChillingHorde', min: 0, max: 1 });
    kit.answer(ctx, RASPS);
    expect(place(s)).toMatchObject({ unit: RASPS, allowance: 6, neverInCombat: true });
    const from = s.units[RASPS]!.models[0]!;
    expect(kit.wrong(s, from.x - 5, from.y)).toEqual([]);
    expect(kit.wrong(s, from.x - 7, from.y).length).toBeGreaterThan(0);
  });

  it('Light a Pyre: D3 on a 2+ within 6", and as much control, from an objective', () => {
    const s = kit.fresh([PYRE, DRYADS], 'combat');
    kit.near(s, PYRE, DRYADS, 5, 30, 35);
    const [o] = activeObjectives(scenario, s);
    put(s, PYRE, o!.x, o!.y);
    kit.near(s, PYRE, DRYADS, 5, o!.x, o!.y);
    expect(kit.targetsOf(s, PYRE, NH.LIGHT_A_PYRE_ID)).toEqual([DRYADS]);
    kit.use(s, PYRE, NH.LIGHT_A_PYRE_ID, DRYADS, [3]);
    expect(kit.hurt(s, DRYADS)).toBe(3);
    expect(controlScoreBonusOf(scenario, s, s.units[PYRE]!)).toBe(3);
  });

  describe('Dreadblade Harrows', () => {
    it('Curse of Loyalty: +3 control within 12" if they charged this turn', () => {
      const s = kit.fresh([HARROWS, RASPS, BLADES]);
      put(s, HARROWS, 20, 20);
      put(s, RASPS, 20, 27);
      put(s, BLADES, 55, 40);
      const bonus = (who: string) => controlScoreBonusOf(scenario, s, s.units[who]!);
      expect(bonus(RASPS)).toBe(0);
      s.units[HARROWS]!.charged = true;
      expect([RASPS, HARROWS, BLADES].map(bonus)).toEqual([3, 3, 0]);
    });

    it('Phantasmal Discorporation: set up again more than 9" away, from combat too', () => {
      const s = kit.fresh([HARROWS, DRYADS], 'movement');
      kit.near(s, HARROWS, DRYADS, 1);
      kit.use(s, HARROWS, NH.DISCORPORATION_ID);
      expect(place(s)).toMatchObject({ unit: HARROWS, reason: 'relocate', minEnemyGap: 9 });
    });
  });

  it('Black-hearted Lackeys: a Retreat without damage, and D3 to the enemy, on a 2+', () => {
    const s = kit.fresh([GUARD, DRYADS], 'movement');
    kit.near(s, GUARD, DRYADS, 1);
    const miss = structuredClone(s);
    kit.use(miss, GUARD, NH.LACKEYS_ID, DRYADS, [1]);
    expect(miss.stack).toHaveLength(0);
    kit.use(s, GUARD, NH.LACKEYS_ID, DRYADS, [2]);
    expect(kit.hurt(s, DRYADS)).toBe(2);
    expect(place(s)).toMatchObject({ unit: GUARD, reason: 'retreat' });
    const at = s.units[GUARD]!.models[0]!;
    const r = engine.apply(s, { t: 'place', placement: kit.at(s, GUARD, at.x - 7, at.y) });
    expect(r.events.some((e) => e.t === 'damage' && e.unit === GUARD)).toBe(false);
    expect(r.state.units[GUARD]!.moved).toBe('retreat');
  });

  it('Furious Indictment: half Move, no retreat and 1 charge dice fewer, on a 3+', () => {
    const s = kit.fresh([HEADSMEN, DRYADS]);
    kit.near(s, HEADSMEN, DRYADS, 10);
    kit.use(s, HEADSMEN, NH.FURIOUS_INDICTMENT_ID, DRYADS, [3]);
    const move = profileOf(scenario, s.units[DRYADS]!).move;
    expect(grants(s, DRYADS)).toMatchObject({ moveBonus: -move / 2, cannotRetreat: true });
    expect(chargeDiceCount(scenario, s, s.units[DRYADS]!)).toBe(1);
  });

  it('Spell-eaters: unbinds at +1 a spell at a friendly unit near, D3 to the caster', () => {
    const s = kit.fresh([MYRMOURN, RASPS, DRYCHA], 'hero', 1);
    put(s, MYRMOURN, 20, 20);
    put(s, RASPS, 20, 27);
    kit.near(s, RASPS, DRYCHA, 8, 20, 27);
    const rule = getAbility(NH.SPELL_EATERS_ID)!.unbindsSpellAt!;
    const can = (who: string) => rule.can(scenario, s, s.units[MYRMOURN]!, [s.units[who]!]);
    expect(can(RASPS)).toBe(true);
    expect(can(DRYCHA)).toBe(false);
    expect(rule.bonus).toBe(1);
    rule.after!(kit.ctx(s, [3]), s.units[MYRMOURN]!, s.units[DRYCHA]!);
    expect(kit.hurt(s, DRYCHA)).toBe(3);
    // Through the engine: the unbind is offered, and a success hurts the caster.
    let offered = 0;
    let unbound = 0;
    for (let seed = 1; seed < 80 && unbound === 0; seed++) {
      const start = structuredClone(s);
      start.rng = seed * 7919;
      const spell = engine
        .unitOptions(start, DRYCHA)
        .find((o) => o.t === 'ability' && o.kind === 'spell' && o.targets?.includes(RASPS));
      if (spell?.t !== 'ability') throw new Error('Drycha has no spell for this');
      let r = engine.apply(start, {
        t: 'ability',
        unit: DRYCHA,
        abilityId: spell.abilityId,
        target: RASPS,
      });
      const d = engine.decision(r.state)!;
      if (d.kind !== 'reaction' || !JSON.stringify(d).includes(`"${MYRMOURN}"`)) continue;
      offered++;
      r = engine.apply(r.state, { t: 'ability', unit: MYRMOURN, abilityId: 'unbind' });
      const hit = r.events.some((e) => e.t === 'damage' && e.source === 'Spell-eaters');
      if (hit) unbound++;
    }
    expect(offered).toBeGreaterThan(0);
    expect(unbound).toBe(1);
  });

  describe('Spirit Hosts', () => {
    it('Terrifying Spectres: the enemy is worse at hitting others, a Hero hurts it more', () => {
      const s = kit.fresh([AQSHY_HOSTS, KRULGHAST, DRYADS], 'combat');
      kit.near(s, AQSHY_HOSTS, DRYADS, 1);
      const foe = s.units[DRYADS]!.models[0]!;
      kit.near(s, KRULGHAST, DRYADS, 1, foe.x - 3, foe.y);
      put(s, AQSHY_HOSTS, foe.x, foe.y + 5);
      kit.near(s, AQSHY_HOSTS, DRYADS, 1);
      put(s, KRULGHAST, s.units[DRYADS]!.models[0]!.x + 1, s.units[DRYADS]!.models[0]!.y - 3.5);
      const ctx = kit.use(s, AQSHY_HOSTS, NH.TERRIFYING_SPECTRES_ID, DRYADS, [3]);
      expect(kit.question(s)!.options.map((o) => o.id)).toEqual([KRULGHAST]);
      kit.answer(ctx, KRULGHAST);
      expect(kit.mods(s, DRYADS, KRULGHAST)).toContain('hit:Terrifying Spectres=-1');
      expect(kit.mods(s, DRYADS, AQSHY_HOSTS).join()).not.toContain('Spectres');
      expect(grants(s, DRYADS).ignorePositiveHit).toBe(true);
      const attacker = s.units[KRULGHAST]!;
      const weapon = profileOf(scenario, attacker).weapons.find((w) => w.kind === 'melee')!;
      const against = (who: string) =>
        weaponAgainst(scenario, s, { attacker, target: s.units[who]!, weapon, mode: 'fight' });
      expect(against(DRYADS).damage.plus).toBe(weapon.damage.plus + 1);
      expect(against(DURTHU).damage.plus).toBe(weapon.damage.plus);
    });

    it('Terrifying Spectres: 1 rage dice instead of the roll', () => {
      const s = kit.fresh([AQSHY_HOSTS, DRYADS], 'combat');
      kit.near(s, AQSHY_HOSTS, DRYADS, 1);
      Object.assign(s.players[0], { rageDice: 1, furyLevel: 3 });
      s.players[1].furyLevel = 2;
      const ctx = kit.use(s, AQSHY_HOSTS, NH.TERRIFYING_SPECTRES_ID, DRYADS);
      kit.answer(ctx, 'rage');
      expect(s.players[0].rageDice).toBe(0);
      expect(s.players[1].furyLevel).toBe(3);
      expect(grants(s, DRYADS).ignorePositiveHit).toBe(true);
    });

    it('Drawn to War: Ward (4+) for Infantry Heroes wholly within 3"', () => {
      const s = kit.fresh([HOSTS, KRULGHAST, GUARDIAN, RASPS]);
      put(s, HOSTS, 20, 20);
      put(s, KRULGHAST, 20, 23);
      put(s, GUARDIAN, 40, 30);
      put(s, RASPS, 25, 20);
      const ward = (who: string) => effectiveWard(scenario, s, s.units[who]!);
      expect(ward(KRULGHAST)).toBe(4);
      expect(ward(GUARDIAN)).not.toBe(4);
      expect(ward(RASPS)).not.toBe(4);
    });
  });
});
