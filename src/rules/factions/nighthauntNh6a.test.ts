import { describe, expect, it } from 'vitest';
import { SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import {
  abilityWeapon,
  getAbility,
  healingPrevented,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { wizardLevelOf } from '../../engine/abilities/magic.js';
import { aliveCount, profileOf, unitDistance } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import { activeObjectives } from '../core/objectives.js';
import { nighthauntKit, registersWarscrolls } from './nighthaunt.fixtures.js';
import { NIGHTHAUNT_EXTENSION as EXT } from './nighthauntCore.js';
import * as NH from './nighthauntUnits.js';

const NAMES = [
  'Dreadscythe Harridans',
  'Grimghast Reapers',
  'Black Coach',
  'Black Coach (Scourge of Aqshy)',
  'Thorns of the Briar Queen',
  'Glaivewraith Stalkers',
  'Chainghasts',
  'Hexwraiths',
];
const UNITS = [...NAMES, 'Chainrasps', 'Bladegheist Revenants'];
const kit = nighthauntKit([
  { name: 'Krulghast Cruciator', regiment: 0, general: true },
  { name: 'Spirit Torment', regiment: 0 },
  { name: 'Guardian of Souls', regiment: 0 },
  ...UNITS.map((name, i) => ({ name, regiment: 1 + (i % 4) })),
]);
const { scenario, engine } = kit;
const TORMENT = '0:1';
const GUARDIAN = '0:2';
const HARRIDANS = '0:3';
const REAPERS = '0:4';
const COACH = '0:5';
const AQSHY_COACH = '0:6';
const THORNS = '0:7';
const STALKERS = '0:8';
const CHAINGHASTS = '0:9';
const HEXWRAITHS = '0:10';
const RASPS = '0:11';
const BLADES = '0:12';
const [SPITES, DRYADS] = ['1:4', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const put = (s: GameState, who: string, x: number, y: number) => placeUnit(scenario, s, who, x, y);
const grants = (s: GameState, who: string) => unitGrants(scenario, s, s.units[who]!);
const melee = (s: GameState, who: string, i = 0) =>
  abilityWeapon(
    scenario,
    s,
    s.units[who]!,
    profileOf(scenario, s.units[who]!).weapons.filter((w) => w.kind === 'melee')[i]!,
  );

/** Sets `b` up front to front with `a`, less than 1" away, so that whole ranks meet. */
const face = (k: typeof kit, s: GameState, a: string, b: string) => {
  placeUnit(k.scenario, s, a, 20, 20);
  for (let y = 40; y > 20; y -= 0.1) {
    placeUnit(k.scenario, s, b, 20, y);
    if (unitDistance(k.scenario, s.units[a]!, s.units[b]!) < 1) return;
  }
};

describe('Nighthaunt units, part 1 (NH6)', () => {
  registersWarscrolls(NAMES, 'nighthaunt');

  it('Harrowing Shrieks: enemies in combat cannot be healed or have models returned', () => {
    const s = kit.fresh([HARRIDANS, DRYADS, SPITES], 'combat');
    kit.near(s, HARRIDANS, DRYADS, 1);
    put(s, SPITES, 55, 40);
    expect(healingPrevented(s, s.units[DRYADS]!, scenario)).toBe(true);
    expect(healingPrevented(s, s.units[SPITES]!, scenario)).toBe(false);
    expect(healingPrevented(s, s.units[HARRIDANS]!, scenario)).toBe(false);
  });

  it('Reaped Like Corn: a dice for each target model, 6s hurt it, if 5 models reach it', () => {
    const s = kit.fresh([REAPERS, DRYADS], 'combat');
    face(kit, s, REAPERS, DRYADS);
    expect(kit.targetsOf(s, REAPERS, NH.REAPED_LIKE_CORN_ID)).toEqual([DRYADS]);
    const few = structuredClone(s);
    for (const m of few.units[REAPERS]!.models.slice(4)) m.alive = false;
    expect(kit.targetsOf(few, REAPERS, NH.REAPED_LIKE_CORN_ID)).toEqual([]);
    kit.use(s, REAPERS, NH.REAPED_LIKE_CORN_ID, DRYADS, [6, 5, 6, 1, 1, 1, 1, 1, 1, 1]);
    expect(kit.hurt(s, DRYADS)).toBe(2);
  });

  it('Reaped Like Corn: 5s hurt too in a unit of 20 or more', () => {
    const k = nighthauntKit(
      [{ name: 'Grimghast Reapers', regiment: 0 }],
      {},
      {
        ...SYLVANETH_LORDS_OF_THE_CLAN,
        units: [{ name: 'Dryads', regiment: 0, reinforced: true }],
      },
    );
    const s = k.fresh(['0:0', '1:0'], 'combat');
    face(k, s, '0:0', '1:0');
    expect(aliveCount(s.units['1:0']!)).toBe(20);
    k.use(s, '0:0', NH.REAPED_LIKE_CORN_ID, '1:0', [5, 6, ...Array<number>(18).fill(4)]);
    expect(k.hurt(s, '1:0')).toBe(2);
  });

  it('Runaway Coach and Spectral Hunters: D3 on a 2+ to an enemy within 1" after a charge', () => {
    for (const [unit, ability] of [
      [COACH, NH.RUNAWAY_COACH_ID],
      [HEXWRAITHS, NH.SPECTRAL_HUNTERS_ID],
    ] as const) {
      const s = kit.fresh([unit, DRYADS, SPITES], 'charge');
      kit.near(s, unit, DRYADS, 0.5);
      put(s, SPITES, 55, 40);
      expect(kit.targetsOf(s, unit, ability)).toEqual([]);
      s.units[unit]!.charged = true;
      expect(kit.targetsOf(s, unit, ability)).toEqual([DRYADS]);
      const miss = structuredClone(s);
      kit.use(miss, unit, ability, DRYADS, [1]);
      expect(kit.hurt(miss, DRYADS)).toBe(0);
      kit.use(s, unit, ability, DRYADS, [3]);
      expect(kit.hurt(s, DRYADS)).toBe(3);
    }
  });

  describe('Black Coach', () => {
    it('Nimbus of Power: set up again more than 9" from enemies, not from combat', () => {
      const s = kit.fresh([COACH, DRYADS], 'movement');
      kit.near(s, COACH, DRYADS, 1);
      expect(kit.offered(s, COACH)).not.toContain(NH.NIMBUS_ID);
      put(s, DRYADS, 50, 38);
      kit.use(s, COACH, NH.NIMBUS_ID);
      expect(place(s)).toMatchObject({ unit: COACH, reason: 'relocate', minEnemyGap: 9 });
    });

    it('Evocation of Death: a fallen Hero returns once a unit it damaged is destroyed', () => {
      const s = kit.fresh([COACH, DRYADS, SPITES], 'combat');
      kit.near(s, COACH, DRYADS, 1);
      put(s, SPITES, 20, 40);
      kit.after(s, [kit.attacks(COACH, SPITES)]);
      expect(kit.atEnd(s, COACH, NH.EVOCATION_ID)).toBeUndefined();
      s.units[SPITES]!.status = 'destroyed';
      const targets = kit.atEnd(s, COACH, NH.EVOCATION_ID)!;
      expect(targets).toContain(GUARDIAN);
      expect(targets).not.toContain(RASPS);
      kit.end(s, COACH, NH.EVOCATION_ID, GUARDIAN);
      expect(place(s)).toMatchObject({
        unit: GUARDIAN,
        reason: 'replacement',
        replacement: { combatOnlyWith: [DRYADS] },
      });
      const foe = s.units[DRYADS]!.models[0]!;
      const spots = [-3, -2, -1, 0, 1, 2, 3].flatMap((dy) =>
        [-2, -1.5, 1.5, 2, 5, 6].map((dx) => kit.wrong(s, foe.x + dx, foe.y + dy)),
      );
      expect(spots).toContainEqual([]);
    });
  });

  describe('Black Coach (Scourge of Aqshy)', () => {
    const carry = (s: GameState, item: string) => {
      const ctx = kit.use(s, AQSHY_COACH, NH.SPECTRAL_ATTENDANTS_ID);
      expect(kit.question(s)!.options.map((o) => o.id)).toEqual(['blade', 'grail', 'tome']);
      kit.answer(ctx, item);
      return ctx;
    };

    it('Noble Blade: Crit (Mortal) for its melee weapons, Companion ones too', () => {
      const s = kit.fresh([AQSHY_COACH]);
      carry(s, 'blade');
      for (const i of [0, 1]) {
        const kinds = melee(s, AQSHY_COACH, i).abilities.map((a) => a.t);
        expect(kinds).toContain('critMortal');
        expect(kinds).not.toContain('critAutoWound');
      }
    });

    it('Unholy Grail: 3 more rally points for units within 12"', () => {
      const s = kit.fresh([AQSHY_COACH, RASPS, BLADES]);
      put(s, AQSHY_COACH, 20, 20);
      put(s, RASPS, 20, 27);
      put(s, BLADES, 52, 40);
      carry(s, 'grail');
      expect(grants(s, RASPS).extraRallyPoints).toBe(3);
      expect(grants(s, BLADES).extraRallyPoints).toBeUndefined();
    });

    it('Tome of Undead Lore: Wizard (1) for the turn, who knows the lore', () => {
      const s = kit.fresh([AQSHY_COACH, RASPS]);
      put(s, AQSHY_COACH, 20, 20);
      put(s, RASPS, 20, 27);
      expect(wizardLevelOf(scenario, s.units[AQSHY_COACH]!)).toBe(0);
      const ctx = carry(s, 'tome');
      expect(wizardLevelOf(scenario, s.units[AQSHY_COACH]!)).toBe(1);
      const spells = engine
        .unitOptions(s, AQSHY_COACH)
        .flatMap((o) => (o.t === 'ability' && o.kind === 'spell' ? [o.name] : []));
      expect(spells).toContain('Fell Blades');
      EXT.endOfTurn!(ctx, 0);
      expect(wizardLevelOf(scenario, s.units[AQSHY_COACH]!)).toBe(0);
    });

    it('One Stop, No Return: no critical hits for enemies contesting its objective', () => {
      const s = kit.fresh([AQSHY_COACH, DRYADS, SPITES]);
      const [here] = activeObjectives(scenario, s);
      put(s, AQSHY_COACH, here!.x - 3, here!.y);
      put(s, DRYADS, here!.x + 2, here!.y);
      put(s, SPITES, 2, 42);
      const ctx = kit.use(s, AQSHY_COACH, NH.ONE_STOP_ID);
      expect(kit.question(s)!.defaults).toEqual([here!.id]);
      kit.answer(ctx, here!.id);
      const eff = s.effects!.find((e) => e.id === NH.ONE_STOP_ID)!;
      const none = (who: string) => {
        const attacker = s.units[who]!;
        const weapon = profileOf(scenario, attacker).weapons[0]!;
        const sit = { attacker, target: s.units[AQSHY_COACH]!, weapon, mode: 'fight' as const };
        return getAbility(NH.ONE_STOP_ID)!.effectNoCrits!(eff, sit, scenario, s);
      };
      expect(none(DRYADS)).toBe(true);
      expect(none(SPITES)).toBe(false);
      expect(none(AQSHY_COACH)).toBe(false);
      put(s, AQSHY_COACH, 2, 5);
      expect(none(DRYADS)).toBe(false);
    });

    it('Spectral Carriage: 3 charge dice this phase', () => {
      const s = kit.fresh([AQSHY_COACH, DRYADS], 'charge');
      kit.near(s, AQSHY_COACH, DRYADS, 8);
      kit.use(s, AQSHY_COACH, NH.SPECTRAL_CARRIAGE_ID);
      const r = engine.apply(s, { t: 'charge', unit: AQSHY_COACH });
      const place = r.state.stack.find((f) => f.t === 'place' && f.unit === AQSHY_COACH);
      const rolled = r.events.find(
        (e) => 'dice' in e && Array.isArray(e.dice) && e.dice.length === 3,
      );
      expect(place?.t === 'place' ? place.dice.length : rolled ? 3 : 0).toBe(3);
    });
  });

  describe('Thorns of the Briar Queen', () => {
    it('Ghostly Howl: no commands until your next turn for a unit it shot, on a 2+', () => {
      const s = kit.fresh([THORNS, DRYADS, SPITES], 'shooting');
      kit.near(s, THORNS, DRYADS, 8);
      put(s, SPITES, 55, 40);
      expect(kit.targetsOf(s, THORNS, NH.THORNS_HOWL_ID)).toEqual([]);
      kit.after(s, [kit.attacks(THORNS, DRYADS, 'shoot')]);
      expect(kit.targetsOf(s, THORNS, NH.THORNS_HOWL_ID)).toEqual([DRYADS]);
      kit.use(s, THORNS, NH.THORNS_HOWL_ID, DRYADS, [2]);
      expect(grants(s, DRYADS).cannotUseCommands).toBe(true);
      expect(s.effects!.find((e) => e.id === NH.THORNS_HOWL_ID)!.expires).toBe('startOfNextTurn');
    });

    it('The Briar Queen: Wizard (1) while she lives, and she dies last', () => {
      const s = kit.fresh([THORNS]);
      const unit = s.units[THORNS]!;
      expect(wizardLevelOf(scenario, unit)).toBe(1);
      expect(getAbility(NH.BRIAR_QUEEN_ID)!.keepsModel).toBe(1);
      // The queen is the model with the Piercing Scream.
      const scream = profileOf(scenario, unit).weapons.find((w) => w.name === 'Piercing Scream')!;
      expect(scream.kind).toBe('ranged');
      unit.models[1]!.alive = false;
      expect(wizardLevelOf(scenario, unit)).toBe(0);
    });
  });

  it('Unerring Hunters: 3" more in pile-in moves this turn', () => {
    const s = kit.fresh([STALKERS, DRYADS], 'combat');
    kit.near(s, STALKERS, DRYADS, 1);
    kit.use(s, STALKERS, NH.UNERRING_HUNTERS_ID);
    expect(grants(s, STALKERS).pileInBonus).toBe(3);
  });

  it('Another Link in the Chain: 3+, +1 near a Spirit Torment, for +1 to hit within 12"', () => {
    const s = kit.fresh([CHAINGHASTS, TORMENT, RASPS, BLADES, DRYADS], 'combat');
    put(s, CHAINGHASTS, 20, 20);
    put(s, RASPS, 20, 27);
    put(s, BLADES, 55, 40);
    put(s, TORMENT, 50, 5);
    const miss = structuredClone(s);
    kit.use(miss, CHAINGHASTS, NH.LINK_IN_THE_CHAIN_ID, undefined, [2]);
    expect(kit.mods(miss, RASPS, DRYADS).join()).not.toContain('Link');
    put(s, TORMENT, 24, 20);
    kit.use(s, CHAINGHASTS, NH.LINK_IN_THE_CHAIN_ID, undefined, [2]);
    expect(kit.mods(s, RASPS, DRYADS)).toContain('hit:Another Link in the Chain=1');
    expect(kit.mods(s, BLADES, DRYADS).join()).not.toContain('Link');
  });
});
