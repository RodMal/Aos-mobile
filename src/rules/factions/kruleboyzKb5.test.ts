import { describe, expect, it } from 'vitest';
import { KRULEBOYZ_TROPHY_FINGA } from '../../data/lists.js';
import {
  abilityWeapon,
  legalTargetsForSpec,
  getAbility,
  strikeOrder,
  unitGrants,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { weaponTargets } from '../../engine/combat.js';
import { coveringFireAllocations } from '../../engine/eligibility.js';
import { firstTargets, modelWeaponsOf } from '../../engine/modelWeapons.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import { bestAllocations } from '../../ai/baseline.js';
import { CRUSH_TO_DEATH_ID, TEAR_LIMB_ID } from './kruleboyzHeroes.js';
import * as KL from './kruleboyzLores.js';
import * as KB from './kruleboyzUnits.js';
import { krewKit, notes, registersWarscrolls } from './kruleboyz.fixtures.js';
import { hasGrot, KRULEBOYZ_EXTENSION as EXT } from './kruleboyzCore.js';

const NAMES = [
  'Kruleboyz Monsta-killaz',
  'Gutrippaz',
  'Hobgrot Slittaz',
  'Marshcrawla Sloggoth',
  'Man-skewer Boltboyz',
  'Beast-skewer Killbow',
  "Daggok's Stab-ladz",
  "Da Kunnin' Krew",
];
const units = [...NAMES, 'Swampcalla Shaman with Pot-grot', 'Killaboss with Stab-grot'].map(
  (name, i) => ({
    name,
    regiment: Math.floor(i / 4),
    ...(i === 9 ? { general: true } : {}),
  }),
);
const kit = krewKit(units);
const { scenario } = kit;
const [KILLAZ, GUTRIPPAZ, SLITTAZ, SLOGGOTH, BOLTS, KILLBOW, DAGGOK] = units.map(
  (_, i) => `0:${i}`,
) as [string, string, string, string, string, string, string];
const [KREW, SHAMAN, KILLABOSS] = ['0:7', '0:8', '0:9'] as const;
const [DURTHU, WARSONG, DRYADS] = ['1:2', '1:5', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const strikesLast = (s: GameState, id: string) =>
  strikeOrder(scenario, s, s.units[id]!) === 'strikeLast';
const weapon = (s: GameState, id: string, name: string) =>
  abilityWeapon(
    scenario,
    s,
    s.units[id]!,
    profileOf(scenario, s.units[id]!).weapons.find((w) => w.name === name)!,
  );

describe('Kruleboyz units (KB5)', () => {
  registersWarscrolls(NAMES, 'kruleboyz');

  it('Bait and Trap: an enemy Monster has Strike-last on a 3+, 2+ when damaged', () => {
    const s = kit.fresh([KILLAZ, DURTHU, DRYADS], 'combat');
    placeUnit(scenario, s, DRYADS, 50, 40);
    kit.near(s, KILLAZ, DURTHU, 1);
    expect(kit.targetsOf(s, KILLAZ, KB.BAIT_AND_TRAP_ID)).toEqual([DURTHU]);
    kit.use(s, KILLAZ, KB.BAIT_AND_TRAP_ID, DURTHU, [2]);
    expect(strikesLast(s, DURTHU)).toBe(false);
    s.units[KILLAZ]!.abilitiesUsed = [];
    s.units[DURTHU]!.damage = 1;
    kit.use(s, KILLAZ, KB.BAIT_AND_TRAP_ID, DURTHU, [2]);
    expect(strikesLast(s, DURTHU)).toBe(true);
  });

  it('Scare Taktikz: non-Hero units have -1 to hit the Gutrippaz on a 3+', () => {
    const s = kit.fresh([GUTRIPPAZ, DURTHU, DRYADS], 'combat');
    kit.near(s, GUTRIPPAZ, DRYADS, 1);
    kit.use(s, GUTRIPPAZ, KB.SCARE_TAKTIKZ_ID, undefined, [3]);
    expect(kit.mods(s, DRYADS, GUTRIPPAZ)).toContain('hit:Scare Taktikz=-1');
    expect(kit.mods(s, DURTHU, GUTRIPPAZ)).not.toContain('hit:Scare Taktikz=-1');
  });

  it('Scrap-bang: 1 mortal damage on a 3+, and the Slittaz can retreat unharmed', () => {
    const s = kit.fresh([SLITTAZ, DRYADS]);
    kit.near(s, SLITTAZ, DRYADS, 1);
    kit.end(s, SLITTAZ, KB.SCRAP_BANG_ID, DRYADS, [3, 1]);
    expect(kit.hurt(s, DRYADS)).toBe(1);
    expect(place(s)).toMatchObject({ unit: SLITTAZ, reason: 'retreat', noRetreatDamage: true });
  });

  it('On da March: Infantry near the Sloggoth can run and charge', () => {
    const s = kit.fresh([SLOGGOTH, GUTRIPPAZ, KILLBOW]);
    placeUnit(scenario, s, SLOGGOTH, 20, 22);
    placeUnit(scenario, s, GUTRIPPAZ, 20, 26);
    placeUnit(scenario, s, KILLBOW, 20, 18);
    const can = (id: string) => unitGrants(scenario, s, s.units[id]!).runAndCharge ?? false;
    expect([GUTRIPPAZ, KILLBOW].map(can)).toEqual([true, false]);
  });

  it('Regeneration: the Sloggoth heals D3 at the start of any turn', () => {
    const s = kit.fresh([SLOGGOTH]);
    s.units[SLOGGOTH]!.damage = 3;
    EXT.startOfTurn!(kit.ctx(s, [1]), 0);
    expect(s.units[SLOGGOTH]!.damage).toBe(2);
  });

  it('Man-skewer Crossbows: Hasty Shot or Aimed Shot, never both', () => {
    const s = kit.fresh([BOLTS, DRYADS], 'shooting');
    kit.near(s, BOLTS, DRYADS, 9);
    const options = weaponTargets(scenario, s, s.units[BOLTS]!, 'shoot');
    expect(options.map((o) => o.weaponId)).toEqual([KB.HASTY_SHOT, KB.AIMED_SHOT]);
    const shoot = (...ids: string[]) =>
      kit.engine.apply(s, {
        t: 'shoot',
        unit: BOLTS,
        allocations: ids.map((weaponId) => ({ weaponId, target: DRYADS })),
      });
    expect(() => shoot(KB.HASTY_SHOT, KB.AIMED_SHOT)).toThrow(/pick one/);
    expect(shoot(KB.AIMED_SHOT).state.units[BOLTS]!.shot).toBe(true);
    // Whoever picks for the unit picks the better one.
    const damage = options.map((o) => o.targets[0]!.expectedDamage);
    const better = damage[0]! > damage[1]! ? KB.HASTY_SHOT : KB.AIMED_SHOT;
    expect(firstTargets(options).map((a) => a.weaponId)).toEqual([better]);
    const best = bestAllocations(kit.engine, s, s.units[BOLTS]!, 'shoot');
    expect(best.allocations.map((a) => a.weaponId)).toEqual([better]);
    expect(best.value).toBe(Math.max(...damage));
    s.active = 1;
    expect(coveringFireAllocations(scenario, s, s.units[BOLTS]!)).toHaveLength(1);
  });

  it("Pick 'Em Off: +1 to hit in your shooting phase for a unit that has not moved", () => {
    const s = kit.fresh([BOLTS, KILLBOW, DRYADS], 'shooting');
    const picks = (id: string) => kit.mods(s, id, DRYADS, 'shoot').includes("hit:Pick 'Em Off=1");
    expect([BOLTS, KILLBOW].map(picks)).toEqual([true, true]);
    s.units[BOLTS]!.moved = 'normal';
    s.units[KILLBOW]!.setUpThisTurn = true;
    expect([BOLTS, KILLBOW].map(picks)).toEqual([false, false]);
    s.units[BOLTS]!.moved = null;
    s.active = 1;
    expect(picks(BOLTS)).toBe(false);
  });

  it('Skewering Bolts: 6 Damage against a Monster this turn', () => {
    const s = kit.fresh([KILLBOW, DURTHU, DRYADS], 'shooting');
    kit.use(s, KILLBOW, KB.SKEWERING_BOLTS_ID);
    const against = (target: string) =>
      weaponAgainst(scenario, s, {
        attacker: s.units[KILLBOW]!,
        target: s.units[target]!,
        weapon: weapon(s, KILLBOW, 'Beast-skewer Bolts'),
        mode: 'shoot',
      }).damage;
    expect(against(DURTHU)).toEqual({ n: 0, sides: 0, plus: 6 });
    expect(against(DRYADS)).toEqual({ n: 1, sides: 6, plus: 0 });
    expect(kit.offered(s, KILLBOW)).not.toContain(KB.SKEWERING_BOLTS_ID);
  });

  it('Roar of Kragnos: -1 Attacks on a 3+, while Hurrk da Howla stands', () => {
    const s = kit.fresh([DAGGOK, DURTHU], 'combat');
    kit.near(s, DAGGOK, DURTHU, 1);
    const sword = profileOf(scenario, s.units[DURTHU]!).weapons.find((w) => w.kind === 'melee')!;
    kit.use(s, DAGGOK, KB.ROAR_OF_KRAGNOS_ID, DURTHU, [3]);
    expect(abilityWeapon(scenario, s, s.units[DURTHU]!, sword).attacks.plus).toBe(
      sword.attacks.plus - 1,
    );
    s.units[DAGGOK]!.abilitiesUsed = [];
    expect(kit.targetsOf(s, DAGGOK, KB.ROAR_OF_KRAGNOS_ID)).toEqual([DURTHU]);
    s.units[DAGGOK]!.models[0]!.alive = false;
    expect(kit.targetsOf(s, DAGGOK, KB.ROAR_OF_KRAGNOS_ID)).toEqual([]);
    // Each model fights with its own weapon.
    for (const [id, warscroll] of [
      [DAGGOK, KB.DAGGOK_WARSCROLL],
      [KREW, KB.KREW_WARSCROLL],
    ] as const) {
      const unit = s.units[id]!;
      const carried = profileOf(scenario, unit).weapons.map((w) => [
        ...modelWeaponsOf(warscroll)!(scenario, unit, w)!,
      ]);
      expect(carried).toEqual(unit.models.map((_, i) => [i]));
    }
  });

  it('Easy Meat: a roll of twice the Health slays 1 model, in the enemy hero phase', () => {
    const s = kit.fresh([KREW, DRYADS], 'hero', 1);
    kit.near(s, KREW, DRYADS, 1);
    const offers = EXT.endOfPhaseOptions!(scenario, s, 0).filter(
      (o) => o.abilityId === KB.EASY_MEAT_ID,
    );
    expect(offers).toMatchObject([{ unit: KREW, targets: [DRYADS] }]);
    const before = aliveCount(s.units[DRYADS]!);
    kit.use(s, KREW, KB.EASY_MEAT_ID, DRYADS, [1]);
    expect(aliveCount(s.units[DRYADS]!)).toBe(before);
    s.players[0].usedOncePerTurn = [];
    kit.use(s, KREW, KB.EASY_MEAT_ID, DRYADS, [6]);
    expect(aliveCount(s.units[DRYADS]!)).toBe(before - 1);
  });
});

describe('A Tough Grot to Swallow (KB5)', () => {
  const foe = krewKit(units, {}, KRULEBOYZ_TROPHY_FINGA);
  const enemy = (name: string) =>
    `1:${foe.scenario.armies[1].units.findIndex((u) => u.profile.name === name)}`;
  const GOBSPRAKK = enemy('Gobsprakk, the Mouth of Mork');
  const TROGGOTH = enemy('Breaka-boss on Mirebrute Troggoth');
  /** The seed's first dice for the grot is at least 2, or is a 1. */
  const seeded = (s: GameState, wanted: (die: number) => boolean, act: () => GameState) => {
    for (let rng = 1; rng < 200; rng++) {
      s.rng = rng * 7919;
      const after = act();
      if (wanted(die)) return after;
    }
    throw new Error('no such seed');
  };
  let die = 0;
  const act = (s: GameState, action: Parameters<typeof foe.engine.apply>[1]) => () => {
    const { state, events } = foe.engine.apply(s, action);
    const roll = events.find((e) => e.t === 'roll' && e.label === 'A Tough Grot to Swallow');
    die = roll?.t === 'roll' ? roll.dice[0]! : 0;
    return state;
  };

  it('a Rampage ability used at the start of combat has no effect, and counts as used', () => {
    const s = foe.fresh([KILLAZ, GUTRIPPAZ, GOBSPRAKK], 'combat', 1);
    foe.near(s, GUTRIPPAZ, GOBSPRAKK, 1);
    const g = s.units[GOBSPRAKK]!.models[0]!;
    placeUnit(foe.scenario, s, KILLAZ, g.x, g.y + 7);
    const options = EXT.startOfCombatOptions!(foe.scenario, s, 1);
    s.stack = [{ t: 'reaction', player: 1, trigger: 'start:combat', options, window: true }];
    const before = aliveCount(s.units[GUTRIPPAZ]!);
    const action = {
      t: 'ability',
      unit: GOBSPRAKK,
      abilityId: CRUSH_TO_DEATH_ID,
      target: GUTRIPPAZ,
    } as const;
    const swallowed = seeded(s, (d) => d >= 2, act(s, action));
    expect(aliveCount(swallowed.units[GUTRIPPAZ]!)).toBe(before);
    expect(hasGrot(swallowed, swallowed.units[KILLAZ]!)).toBe(true);
    expect(swallowed.players[1].usedOncePerTurn).toContain(CRUSH_TO_DEATH_ID);
    // On a 1 the grot is lost, and the ability is used as it would have been.
    const lost = seeded(s, (d) => d === 1, act(s, action));
    expect(hasGrot(lost, lost.units[KILLAZ]!)).toBe(false);
    expect(lost.units[GOBSPRAKK]!.abilitiesUsed).toContain(CRUSH_TO_DEATH_ID);
  });

  it('one used at the end of the turn too, and only 1 a turn', () => {
    const s = foe.fresh([KILLAZ, GUTRIPPAZ, TROGGOTH], 'end', 1);
    foe.near(s, GUTRIPPAZ, TROGGOTH, 0.9);
    const g = s.units[TROGGOTH]!.models[0]!;
    placeUnit(foe.scenario, s, KILLAZ, g.x, g.y + 6);
    const ask = () => {
      s.stack = [{ t: 'turnEnd' } as Frame];
      EXT.turnEndChoices!(foe.ctx(s), 1);
      while (foe.question(s) && foe.question(s)!.data?.['ability'] !== TEAR_LIMB_ID) s.stack.pop();
    };
    ask();
    expect(foe.question(s)?.options.map((o) => o.id)).toContain(GUTRIPPAZ);
    const { events } = foe.engine.apply(s, { t: 'choose', value: GUTRIPPAZ });
    const labels = events.flatMap((e) => (e.t === 'roll' ? [e.label] : []));
    expect(labels[0]).toBe('A Tough Grot to Swallow');
    // Its next Rampage ability this turn goes on.
    s.units[KILLAZ]!.abilitiesUsed = [KB.TOUGH_GROT_ID];
    const next = foe.engine.apply(s, { t: 'choose', value: GUTRIPPAZ }).events;
    expect(next.flatMap((e) => (e.t === 'roll' ? [e.label] : []))[0]).toBe('Tear Limb From Limb');
    // Declining it is no ability declared.
    s.units[KILLAZ]!.abilitiesUsed = [];
    const none = foe.engine.apply(s, { t: 'choose', value: '' }).events;
    expect(none.some((e) => e.t === 'roll' && e.label === 'A Tough Grot to Swallow')).toBe(false);
  });
});

describe('Lore of the Swamp (KB6)', () => {
  it('registers its three spells, for Kruleboyz Wizards', () => {
    const s = kit.fresh([SHAMAN, KILLABOSS]);
    for (const [id, value] of [
      [KL.CHOKING_MIST_ID, 7],
      [KL.BLACK_PIT_ID, 5],
      [KL.MORKS_KUNNIN_ID, 6],
    ] as const) {
      const def = getAbility(id)!;
      expect(def.castingValue).toBe(value);
      expect(def.canUse!(scenario, s, s.units[SHAMAN]!)).toBe(true);
      expect(def.canUse!(scenario, s, s.units[KILLABOSS]!)).toBe(false);
    }
    expect(getAbility(KL.BLACK_PIT_ID)!.unlimited).toBe(true);
  });

  it('Choking Mist: -1 Attacks for all of an enemy unit’s weapons', () => {
    const s = kit.fresh([SHAMAN, DURTHU]);
    kit.cast(s, SHAMAN, KL.CHOKING_MIST_ID, DURTHU);
    for (const w of profileOf(scenario, s.units[DURTHU]!).weapons) {
      const now = abilityWeapon(scenario, s, s.units[DURTHU]!, w).attacks;
      expect(now.n * now.sides + now.plus).toBeLessThanOrEqual(
        Math.max(1, w.attacks.n * w.attacks.sides + w.attacks.plus - 1),
      );
    }
  });

  it('Da Black Pit: a dice for each model, 6s', () => {
    const s = kit.fresh([SHAMAN, DRYADS]);
    const n = aliveCount(s.units[DRYADS]!);
    const ctx = kit.cast(s, SHAMAN, KL.BLACK_PIT_ID, DRYADS, [
      6,
      6,
      ...Array<number>(n - 2).fill(5),
    ]);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Da Black Pit');
    expect(roll?.t === 'roll' && roll.dice).toHaveLength(n);
    expect(kit.hurt(s, DRYADS)).toBeGreaterThan(0);
  });

  it("Mork's Kunnin': +1 to save rolls for a unit wholly within 12\"", () => {
    const s = kit.fresh([SHAMAN, GUTRIPPAZ, WARSONG]);
    placeUnit(scenario, s, SHAMAN, 20, 22);
    placeUnit(scenario, s, GUTRIPPAZ, 20, 26);
    const spec = getAbility(KL.MORKS_KUNNIN_ID)!.target!;
    expect(
      legalTargetsForSpec(scenario, s, s.units[SHAMAN]!, spec)
        .map((u) => u.id)
        .sort(),
    ).toEqual([GUTRIPPAZ, SHAMAN]);
    const ctx = kit.cast(s, SHAMAN, KL.MORKS_KUNNIN_ID, GUTRIPPAZ);
    expect(notes(ctx.events)[0]).toContain("Mork's Kunnin'");
    expect(kit.mods(s, WARSONG, GUTRIPPAZ)).toContain("save:Mork's Kunnin'=1");
  });
});
