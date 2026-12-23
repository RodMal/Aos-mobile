import { describe, expect, it } from 'vitest';
import { LORES } from '../../data/catalog.js';
import { getAbility, strikeOrder, unitGrants } from '../../engine/abilities/effects.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import { luminethKit, registersWarscrolls } from './lumineth.fixtures.js';
import { LUMINETH_EXTENSION as EXT } from './luminethCore.js';
import * as LR from './luminethLores.js';

const units = [
  { name: 'Scinari Cathallar', regiment: 0, general: true },
  { name: 'Scinari Enlightener', regiment: 0 },
  { name: 'Vanari Auralan Wardens', regiment: 0 },
  { name: 'Sevireth, Lord of the Seventh Wind', regiment: 1 },
  { name: 'Vanari Lord Regent', regiment: 1 },
];
const kit = luminethKit(units, { spellLore: 'Lore of Hysh' });
const realms = luminethKit(units);
const { scenario } = kit;
const [CATHALLAR, ENLIGHTENER, WARDENS, SEV, REGENT] = ['0:0', '0:1', '0:2', '0:3', '0:4'] as const;
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;

const put = (s: GameState, id: string, x: number, y: number) => placeUnit(scenario, s, id, x, y);
const place = (s: GameState) => s.stack[s.stack.length - 1] as Extract<Frame, { t: 'place' }>;
const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);

describe('Lumineth lores (LR7)', () => {
  registersWarscrolls(
    ['Sanctum of Amyntok', 'Rune of Petrification', 'Hyshian Twinstones'],
    'lumineth-realm-lords',
  );

  it('registers the spells of the three lores with their casting values', () => {
    const lores = LORES.filter((l) =>
      ['Lore of Hysh', 'Lore of the Awakened Realms', 'Manifestations of Hysh'].includes(l.name),
    );
    const spells = lores.flatMap((l) => l.abilities);
    expect(spells).toHaveLength(9);
    for (const a of spells) {
      const def = getAbility(a.id)!;
      expect([a.name, def.name, def.bsdata, def.castingValue, def.unlimited ?? false]).toEqual([
        a.name,
        a.name,
        true,
        Number(a.castingValue),
        a.keywords.includes('UNLIMITED'),
      ]);
    }
  });

  it('Overwhelming Heat: half Move, and D3 mortal damage when the dice reaches the Save', () => {
    const s = kit.fresh([CATHALLAR, WARDENS, DURTHU, DRYADS]);
    put(s, CATHALLAR, 20, 22);
    put(s, DURTHU, 34, 22);
    put(s, DRYADS, 58, 40);
    expect(kit.offers(s, CATHALLAR, LR.OVERWHELMING_HEAT_ID)).toEqual([DURTHU]);
    const { save, move } = profileOf(scenario, s.units[DURTHU]!);
    const t = structuredClone(s);
    kit.cast(t, CATHALLAR, LR.OVERWHELMING_HEAT_ID, DURTHU, [save - 1]);
    expect(kit.hurt(t, DURTHU)).toBe(0);
    expect(grants(t, DURTHU).moveBonus).toBe(-move / 2);
    kit.cast(s, CATHALLAR, LR.OVERWHELMING_HEAT_ID, DURTHU, [save, 3]);
    expect(kit.hurt(s, DURTHU)).toBe(3);
  });

  it('Piercing Refraction: a dice for each model, 1 mortal damage for each 5+', () => {
    const s = kit.fresh([CATHALLAR, DRYADS]);
    const n = aliveCount(s.units[DRYADS]!);
    const dice = Array.from({ length: n }, (_, i) => (i < 3 ? 5 : 4));
    kit.cast(s, CATHALLAR, LR.PIERCING_REFRACTION_ID, DRYADS, dice);
    expect(kit.hurt(s, DRYADS)).toBe(3);
  });

  it('Beacon of Hysh: unmodified hits of 1-3 against a non-Monster unit near it fail', () => {
    const s = kit.fresh([CATHALLAR, WARDENS, SEV, DRYADS]);
    put(s, CATHALLAR, 20, 22);
    put(s, WARDENS, 20, 26);
    put(s, SEV, 24, 22);
    put(s, DRYADS, 58, 40);
    expect(kit.offers(s, CATHALLAR, LR.BEACON_OF_HYSH_ID)!.sort()).toEqual([CATHALLAR, WARDENS]);
    kit.cast(s, CATHALLAR, LR.BEACON_OF_HYSH_ID, WARDENS);
    expect(grants(s, WARDENS).unmodifiedHitsFailUpTo).toBe(3);
    expect(s.effects!.at(-1)!.expires).toBe('startOfNextTurn');
  });

  it('Elemental Push: 5" through combat ranges, not ending in combat; -1 for a unit in combat', () => {
    const s = realms.fresh([CATHALLAR, WARDENS, DRYADS]);
    put(s, CATHALLAR, 20, 28);
    realms.near(s, WARDENS, DRYADS, 1);
    s.units[CATHALLAR]!.setUpThisTurn = true;
    expect(realms.offers(s, CATHALLAR, LR.ELEMENTAL_PUSH_ID)).toEqual([WARDENS]);
    const def = getAbility(LR.ELEMENTAL_PUSH_ID)!;
    const bonus = (target: string) => {
      def.onDeclare!(realms.ctx(s), s.units[CATHALLAR]!, s.units[target]!);
      return def.castingRollBonus!(s.units[CATHALLAR]!, realms.scenario, s);
    };
    expect([bonus(WARDENS), bonus(CATHALLAR)]).toEqual([-1, 0]);
    realms.cast(s, CATHALLAR, LR.ELEMENTAL_PUSH_ID, WARDENS);
    expect(place(s)).toMatchObject({ unit: WARDENS, allowance: 5 });
    const { x, y } = s.units[WARDENS]!.models[0]!;
    expect(realms.wrong(s, x, y).join()).toContain('not already in combat');
    expect(realms.wrong(s, x - 4, y)).toEqual([]);
  });

  it('Realmshield: Ward (5+) for Lumineth units wholly within 12" of the caster', () => {
    const s = realms.fresh([CATHALLAR, WARDENS, REGENT, DRYADS]);
    put(s, CATHALLAR, 20, 22);
    put(s, WARDENS, 20, 26);
    put(s, REGENT, 50, 40);
    realms.cast(s, CATHALLAR, LR.REALMSHIELD_ID);
    expect([grants(s, WARDENS).ward, grants(s, REGENT).ward]).toEqual([5, undefined]);
  });

  it('Focused Erosion: -1 Rend for the target’s weapons', () => {
    const s = realms.fresh([CATHALLAR, WARDENS, DURTHU, DRYADS], 'hero');
    realms.near(s, WARDENS, DURTHU, 1);
    realms.cast(s, CATHALLAR, LR.FOCUSED_EROSION_ID, DURTHU);
    expect(realms.mods(s, DURTHU, WARDENS)).toContain('rend:Focused Erosion=-1');
    expect(realms.mods(s, DRYADS, WARDENS)).not.toContain('rend:Focused Erosion=-1');
  });

  it('Arcane Focus: lore spells are Unlimited, but not twice at the same unit in a turn', () => {
    for (const [formation, free] of [
      ['Scinari Council', true],
      ['Aelementor Guardians', false],
    ] as const) {
      const k = luminethKit(units, { formation, spellLore: 'Lore of Hysh' });
      const s = k.fresh([CATHALLAR, ENLIGHTENER, DURTHU, ALARIELLE]);
      placeUnit(k.scenario, s, CATHALLAR, 20, 22);
      placeUnit(k.scenario, s, ENLIGHTENER, 20, 26);
      placeUnit(k.scenario, s, DURTHU, 32, 22);
      placeUnit(k.scenario, s, ALARIELLE, 32, 30);
      const heat = LR.OVERWHELMING_HEAT_ID;
      const r = k.engine.apply(s, {
        t: 'ability',
        unit: CATHALLAR,
        abilityId: heat,
        target: DURTHU,
      });
      // Whatever the casting roll did, the spell was used at Durthu.
      const after = { ...r.state, stack: [] };
      expect(k.offers(after, ENLIGHTENER, heat)).toEqual(free ? [ALARIELLE] : undefined);
    }
  });
});

describe('Manifestations of Hysh (LR7)', () => {
  it('Reservoir of Power and Release Arcane Charge: points from spells near the Twinstones', () => {
    const s = kit.fresh([CATHALLAR, ENLIGHTENER, ALARIELLE]);
    put(s, CATHALLAR, 20, 22);
    put(s, ENLIGHTENER, 50, 40);
    put(s, ALARIELLE, 30, 22);
    const stones = kit.summon(s, LR.TWINSTONES_WARSCROLL, 20, 25, CATHALLAR);
    const ctx = kit.ctx(s);
    const points = () => LR.chargePoints(s.units[stones]!);
    EXT.onSpellCast!(ctx, 0, s.units[ENLIGHTENER]!, 'x', 8);
    expect(points()).toBe(0);
    EXT.onSpellCast!(ctx, 0, s.units[ALARIELLE]!, 'x', 8);
    for (let i = 0; i < 7; i++) EXT.onSpellCast!(ctx, 0, s.units[CATHALLAR]!, 'x', 8);
    expect(points()).toBe(6);
    const { offer, use } = getAbility(LR.RELEASE_ID)!.rollReaction!;
    const can = (id: string) => offer(scenario, s, s.units[stones]!, s.units[id]!);
    expect([can(CATHALLAR), can(ENLIGHTENER)]).toEqual([true, false]);
    expect(use(ctx, s.units[stones]!, s.units[CATHALLAR]!)).toBe(6);
    expect([points(), can(CATHALLAR)]).toEqual([0, false]);
    // Once per turn, even with new points.
    EXT.onSpellCast!(ctx, 0, s.units[CATHALLAR]!, 'x', 8);
    expect(can(CATHALLAR)).toBe(false);
  });

  it('Turn to Stone: a D3 for each enemy unit within 6", and Strike-last on a 3', () => {
    const s = kit.fresh([CATHALLAR, DURTHU, ALARIELLE, DRYADS]);
    const rune = kit.summon(s, LR.PETRIFICATION_WARSCROLL, 20, 22, CATHALLAR);
    put(s, DRYADS, 58, 40);
    put(s, DURTHU, 25, 22);
    put(s, ALARIELLE, 14, 22);
    expect(kit.offered(s, rune)).toContain(LR.TURN_TO_STONE_ID);
    // The units are taken in the order of the state: Alarielle, then Durthu.
    kit.use(s, rune, LR.TURN_TO_STONE_ID, undefined, [1, 3]);
    expect([kit.hurt(s, ALARIELLE), kit.hurt(s, DURTHU)]).toEqual([0, 3]);
    expect(strikeOrder(scenario, s, s.units[DURTHU]!)).toBe('strikeLast');
    expect(strikeOrder(scenario, s, s.units[ALARIELLE]!)).not.toBe('strikeLast');
  });

  it('Sigil of Yngra: a unit wholly inside the ring is hidden, and attacks go to the ring', () => {
    const s = kit.fresh([CATHALLAR, SEV, DURTHU, DRYADS]);
    kit.summon(s, LR.SANCTUM_WARSCROLL, 20, 22, CATHALLAR);
    put(s, CATHALLAR, 20, 22);
    put(s, SEV, 40, 40);
    put(s, DURTHU, 35, 22);
    put(s, DRYADS, 58, 5);
    s.round = 2;
    EXT.startOfRound!(kit.ctx(s), 0);
    s.stack = [];
    expect(LR.sheltered(scenario, s, s.units[CATHALLAR]!)).toBe(true);
    const seen = () => isUnitVisible(scenario, s, s.units[DURTHU]!, s.units[CATHALLAR]!);
    expect(seen()).toBe(false);
    expect(grants(s, CATHALLAR)).toMatchObject({
      notTargetableByEnemyAttacks: true,
      notTargetableByEnemyShootingOrSpells: true,
    });
    // Within its combat range the unit is seen, but attacks still go to the ring.
    kit.near(s, CATHALLAR, DURTHU, 2.9, 20, 22);
    expect(seen()).toBe(true);
    put(s, CATHALLAR, 23, 22);
    expect(LR.sheltered(scenario, s, s.units[CATHALLAR]!)).toBe(false);
  });

  it('Multiple Parts: the ring is set up, and destroyed, as one piece', () => {
    const profile = scenario.profiles[LR.SANCTUM_WARSCROLL]!;
    expect(profile.models).toHaveLength(1);
    expect(profile.models[0]!.base.kind).toBe('outline');
    const s = kit.fresh([CATHALLAR, WARDENS, DRYADS]);
    put(s, CATHALLAR, 20, 22);
    put(s, WARDENS, 20, 34);
    put(s, DRYADS, 58, 40);
    const summon = LR.SUMMONS[2][0];
    expect(kit.offers(s, CATHALLAR, summon)).toEqual([]);
    expect(getAbility(summon)).toMatchObject({ summonRange: 12, summonMinEnemyGap: 3 });
    // The ring can stand round its caster.
    kit.summon(s, LR.SANCTUM_WARSCROLL, 20, 22, CATHALLAR);
    s.stack.push({
      t: 'place',
      unit: s.unitOrder.at(-1)!,
      reason: 'summon',
      allowance: 12,
      dice: [],
      caster: CATHALLAR,
      minEnemyGap: 3,
    });
    expect(kit.wrong(s, 20, 22)).toEqual([]);
    expect(kit.wrong(s, 22.6, 22)).not.toEqual([]);
  });
});
