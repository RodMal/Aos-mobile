import { describe, expect, it } from 'vitest';
import { FACTIONS, LORES } from '../../data/catalog.js';
import {
  abilityWeapon,
  critOnOf,
  getAbility,
  saveRollRetaliation,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { weaponTargets } from '../../engine/combat.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { khazaliteKit } from './khazaliteHolds.fixtures.js';
import {
  BLAZING_IMPETUS_ID,
  FLAME_SPITTER_WARSCROLL,
  FURY_OF_VULCATRIX_ID,
  FYREWALL_WARSCROLL,
  giveMark,
  ICHOR_ID,
  INFERNOTH_WARSCROLL,
  KHAZALITE_HOLDS_EXTENSION as EXT,
  MAGMIC_PASSAGE_ID,
  RHYTHMIC_HAMMERING_ID,
  ROARING_RUNE_FIRE_ID,
  RUNE_OF_COURAGE_ID,
  RUNE_OF_DISMAY_ID,
  RUNE_OF_MIGHT_ID,
  RUNE_OF_SANCTUARY_ID,
  RUNE_OF_THE_FURNACE_ID,
  RUNE_OF_WARDING_ID,
  SUMMON_FLAME_SPITTER_ID,
  SUMMON_FYREWALL_ID,
  SUMMON_INFERNOTH_ID,
  TO_GAZUL_ID,
  TO_GRIMNIR_ID,
  TO_VALAYA_ID,
  TOO_STUBBORN_ID,
} from './khazaliteHolds.js';

const kit = khazaliteKit([
  { name: 'Auric Runefather on Magmadroth', regiment: 0, general: true },
  { name: 'Auric Runesmiter', regiment: 0 },
  { name: 'Hearthguard Berzerkers', regiment: 0 },
  { name: 'Clanshields', regiment: 1 },
  { name: 'Runewright', regiment: 1 },
  { name: 'Gotrek Gurnisson', regiment: 2 },
]);
const { scenario } = kit;
const MAGMADROTH = '0:0';
const SMITER = '0:1';
const HEARTHGUARD = '0:2';
const SHIELDS = '0:3';
const WRIGHT = '0:4';
const GOTREK = '0:5';
const DRYCHA = '1:3';
const DRYADS = '1:6';
const SPITES = '1:4';

const mark = (s: GameState, id: string) => giveMark(kit.ctx(s), s.units[id]!, 'test');
const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);
const melee = (s: GameState, id: string) =>
  abilityWeapon(
    scenario,
    s,
    s.units[id]!,
    profileOf(scenario, s.units[id]!).weapons.find((w) => w.kind === 'melee')!,
  );
const printed = (s: GameState, id: string) =>
  profileOf(scenario, s.units[id]!).weapons.find((w) => w.kind === 'melee')!;
/** The spell or prayer takes effect, with the casting or chanting roll `roll`. */
const cast = (
  s: GameState,
  unit: string,
  id: string,
  { target, roll = 7, dice = [] }: { target?: string; roll?: number; dice?: number[] } = {},
) => {
  const ctx = kit.ctx(s, dice);
  getAbility(id)!.resolve!({
    ctx,
    unit: s.units[unit]!,
    ...(target ? { target: s.units[target]! } : {}),
    roll,
  });
  return ctx;
};
const top = (s: GameState) => s.stack[s.stack.length - 1];
/** Clanshields 1" from the Runewright, and Dryads `gap` from it on the other side. */
const runes = (gap: number, phase: GameState['phase'] = 'hero') => {
  const s = kit.fresh([WRIGHT, SHIELDS, DRYADS], phase);
  kit.near(s, WRIGHT, DRYADS, gap);
  placeUnit(scenario, s, SHIELDS, 16, 22);
  return s;
};

describe('Khazalite Holds lores and manifestations (KH7)', () => {
  it('registers every lore ability with its BSData id, name and value', () => {
    const names = [
      'Reverberations of the Runes',
      'Resonance of the Runes',
      'Ancestor God Recitations',
      'Vulkyn Gifts',
      'Magmic Invocations',
    ];
    const refs = FACTIONS['khazalite-holds']!.lores.filter((l) => names.includes(l.name));
    expect(refs).toHaveLength(5);
    const abilities = refs.flatMap((r) => LORES.find((l) => l.id === r.loreRef)!.abilities);
    expect(abilities).toHaveLength(15);
    for (const a of abilities) {
      const def = getAbility(a.id);
      expect([a.name, def?.name, def?.bsdata, def?.castingValue ?? def?.chantingValue]).toEqual([
        a.name,
        a.name,
        true,
        Number(a.castingValue ?? a.chantingValue),
      ]);
      expect(def?.unlimited ?? false).toBe(a.keywords.includes('UNLIMITED'));
    }
  });

  it('Rune of Might: +1 Rend to melee weapons within 3" of the caster', () => {
    const s = runes(20);
    kit.near(s, WRIGHT, SHIELDS, 2);
    cast(s, WRIGHT, RUNE_OF_MIGHT_ID);
    expect(melee(s, SHIELDS).rend).toBe(printed(s, SHIELDS).rend + 1);
    kit.near(s, WRIGHT, SHIELDS, 5);
    expect(melee(s, SHIELDS).rend).toBe(printed(s, SHIELDS).rend);
  });

  it('Rune of Sanctuary: units near the caster are hidden from enemies over 12" away', () => {
    const s = runes(20);
    const seen = () => isUnitVisible(scenario, s, s.units[DRYADS]!, s.units[SHIELDS]!);
    expect(seen()).toBe(true);
    cast(s, WRIGHT, RUNE_OF_SANCTUARY_ID);
    expect(seen()).toBe(false);
    // Your own units still see them, and so do enemies within 12".
    expect(isUnitVisible(scenario, s, s.units[WRIGHT]!, s.units[SHIELDS]!)).toBe(true);
    kit.near(s, SHIELDS, DRYADS, 10, 16, 22);
    expect(seen()).toBe(true);
  });

  it('Rune of Warding: enemy units within 12" of the caster score no critical hits', () => {
    const s = runes(10);
    const crit = (attacker: string, target: string) =>
      critOnOf(scenario, s, {
        attacker: s.units[attacker]!,
        target: s.units[target]!,
        weapon: printed(s, attacker),
        mode: 'fight',
      });
    cast(s, WRIGHT, RUNE_OF_WARDING_ID);
    expect(crit(DRYADS, SHIELDS)).toBe(7);
    expect(crit(SHIELDS, DRYADS)).toBe(6);
    kit.near(s, WRIGHT, DRYADS, 14);
    expect(crit(DRYADS, SHIELDS)).toBe(6);
  });

  it('Rune of Dismay: -1 Attacks to enemy melee weapons within 6" of the caster', () => {
    const s = runes(5);
    const attacks = printed(s, DRYADS).attacks.plus;
    expect(melee(s, DRYADS).attacks.plus).toBe(attacks);
    cast(s, WRIGHT, RUNE_OF_DISMAY_ID);
    expect(melee(s, DRYADS).attacks.plus).toBe(Math.max(1, attacks - 1));
    expect(melee(s, SHIELDS).attacks.plus).toBe(printed(s, SHIELDS).attacks.plus);
    kit.near(s, WRIGHT, DRYADS, 8);
    expect(melee(s, DRYADS).attacks.plus).toBe(attacks);
  });

  it('Rune of Courage: re-rolls charges wholly within 12" of the caster', () => {
    const s = runes(20);
    cast(s, WRIGHT, RUNE_OF_COURAGE_ID);
    expect(grants(s, SHIELDS).chargeReroll).toBe('Rune of Courage');
    expect(grants(s, DRYADS).chargeReroll).toBeUndefined();
    placeUnit(scenario, s, SHIELDS, 50, 22);
    expect(grants(s, SHIELDS).chargeReroll).toBeUndefined();
  });

  it('Rune of the Furnace: D3 mortal damage to each visible enemy within 12"', () => {
    const s = kit.fresh([WRIGHT, DRYADS, DRYCHA]);
    kit.near(s, WRIGHT, DRYCHA, 8);
    placeUnit(scenario, s, DRYADS, 60, 4);
    cast(s, WRIGHT, RUNE_OF_THE_FURNACE_ID, { dice: [3, 1, 1, 1, 1] });
    expect(s.units[DRYCHA]!.damage).toBe(3);
    expect(aliveCount(s.units[DRYADS]!)).toBe(s.units[DRYADS]!.models.length);
  });

  it('a rune is cast and hammered through the engine, and a recitation chanted', () => {
    const board = (seed: number) => {
      const s = kit.fresh([WRIGHT, SHIELDS, SMITER, DRYADS], 'hero', 0, seed);
      placeUnit(scenario, s, WRIGHT, 20, 22);
      placeUnit(scenario, s, SHIELDS, 20, 25);
      placeUnit(scenario, s, SMITER, 24, 22);
      placeUnit(scenario, s, DRYADS, 60, 4);
      return s;
    };
    const { engine } = kit;
    const reach = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => {
      let s = engine.apply(board(seed), {
        t: 'ability',
        unit: WRIGHT,
        abilityId: RUNE_OF_MIGHT_ID,
      }).state;
      expect(engine.decision(s)).toMatchObject({ kind: 'reaction', player: 0 });
      s = engine.apply(s, {
        t: 'ability',
        abilityId: RHYTHMIC_HAMMERING_ID,
        unit: WRIGHT,
      }).state;
      if (kit.question(s)) s = engine.apply(s, { t: 'choose', value: 'stop' }).state;
      return s.effects?.find((e) => e.id === RUNE_OF_MIGHT_ID)?.data?.['range'];
    });
    // Hammered once it reaches 6"; a failed casting or hammering roll loses it.
    expect(new Set(reach)).toEqual(new Set([6, undefined]));
    const s = board(2);
    s.units[SMITER]!.ritualPoints = 6;
    let r = engine.apply(s, {
      t: 'ability',
      unit: SMITER,
      abilityId: FURY_OF_VULCATRIX_ID,
      target: SMITER,
    }).state;
    if (engine.decision(r)?.kind === 'prayer')
      r = engine.apply(r, { t: 'choose', value: 'use' }).state;
    expect(r.effects?.some((e) => e.id === FURY_OF_VULCATRIX_ID)).toBe(true);
  });

  it('Recitation to Valaya: -1 to wound against the target, and a second unit on an 8+', () => {
    const s = kit.fresh([SMITER, SHIELDS, HEARTHGUARD, DRYADS]);
    placeUnit(scenario, s, SMITER, 20, 22);
    placeUnit(scenario, s, SHIELDS, 20, 25);
    placeUnit(scenario, s, HEARTHGUARD, 20, 19);
    const mod = 'wound:Recitation to Valaya=-1';
    cast(s, SMITER, TO_VALAYA_ID, { target: SHIELDS, roll: 7 });
    expect(kit.question(s)).toBeUndefined();
    expect(kit.mods(s, DRYADS, SHIELDS)).toContain(mod);
    const ctx = cast(s, SMITER, TO_VALAYA_ID, { target: SHIELDS, roll: 8 });
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([SMITER, HEARTHGUARD]);
    kit.answer(ctx, HEARTHGUARD);
    expect(kit.mods(s, DRYADS, HEARTHGUARD)).toContain(mod);
    expect(kit.mods(s, DRYADS, SMITER)).not.toContain(mod);
  });

  it('Recitation to Gazul: no enemy set-up within 12", or 18" on a 9+', () => {
    const s = kit.fresh([SMITER]);
    cast(s, SMITER, TO_GAZUL_ID, { roll: 8 });
    expect(grants(s, SMITER).setUpExclusion).toEqual({ range: 12, units: true });
    s.effects = [];
    cast(s, SMITER, TO_GAZUL_ID, { roll: 9 });
    expect(grants(s, SMITER).setUpExclusion).toEqual({ range: 18, units: true });
  });

  it('Recitation to Grimnir: mortal damage each time the target has moved, charged, shot or fought', () => {
    const cursed = (roll: number, dice: number[] = []) => {
      const s = kit.fresh([SMITER, DRYCHA], 'movement', 1);
      cast(s, SMITER, TO_GRIMNIR_ID, { target: DRYCHA, roll });
      const act = (stack: Frame[], ...events: GameEvent[]) => {
        s.stack = stack;
        EXT.afterActionChoices!(kit.ctx(s, dice, events), 0);
        return s.units[DRYCHA]!.damage;
      };
      return act;
    };
    const moved = (kind: 'normal' | 'pileIn'): GameEvent => ({
      t: 'moved',
      unit: DRYCHA,
      kind,
      dice: [],
      distance: 3,
    });
    const act = cursed(7);
    expect(act([], moved('normal'))).toBe(1);
    // A pile-in is no Core ability; a Fight ability hurts once it has been resolved.
    expect(act([], moved('pileIn'))).toBe(1);
    expect(act([{ t: 'targets', unit: DRYCHA, mode: 'fight' }])).toBe(1);
    expect(act([])).toBe(2);
    expect(act([])).toBe(2);
    expect(act([], { t: 'chargeRoll', unit: DRYCHA, dice: [1, 1], success: false })).toBe(3);
    expect(
      act([], {
        ...(kit.attacks(DRYCHA, SMITER) as Extract<GameEvent, { t: 'attacks' }>),
        mode: 'shoot',
      }),
    ).toBe(4);
    expect(cursed(10, [3])([], moved('normal'))).toBe(3);
  });

  it('Fury of Vulcatrix: +1 to hit in combat, Companion weapons too, and +1 Attacks on an 8+', () => {
    const s = kit.fresh([SMITER, MAGMADROTH, DRYADS], 'combat');
    const mod = 'hit:Fury of Vulcatrix=1';
    cast(s, SMITER, FURY_OF_VULCATRIX_ID, { target: MAGMADROTH, roll: 7 });
    expect(kit.mods(s, MAGMADROTH, DRYADS)).toContain(mod);
    expect(kit.mods(s, MAGMADROTH, DRYADS, 'shoot')).not.toContain(mod);
    expect(melee(s, MAGMADROTH).attacks).toEqual(printed(s, MAGMADROTH).attacks);
    s.effects = [];
    cast(s, SMITER, FURY_OF_VULCATRIX_ID, { target: MAGMADROTH, roll: 8 });
    for (const w of profileOf(scenario, s.units[MAGMADROTH]!).weapons) {
      const used = abilityWeapon(scenario, s, s.units[MAGMADROTH]!, w);
      expect(used.attacks.plus - w.attacks.plus).toBe(w.kind === 'melee' ? 1 : 0);
    }
  });

  it('Ichor of the Ur-Salamander: 1 mortal damage back for each save roll of 1 in combat', () => {
    const s = kit.fresh([SMITER, HEARTHGUARD]);
    placeUnit(scenario, s, SMITER, 20, 22);
    placeUnit(scenario, s, HEARTHGUARD, 20, 25);
    const back = () => saveRollRetaliation(kit.ctx(s), s.units[HEARTHGUARD]!, [1, 1, 2, 6]);
    expect(back()).toEqual([]);
    const ctx = cast(s, SMITER, ICHOR_ID, { target: HEARTHGUARD, roll: 6 });
    expect(back()).toEqual([{ amount: 2, source: 'Ichor of the Ur-Salamander' }]);
    kit.answer(ctx, SMITER);
    expect(saveRollRetaliation(kit.ctx(s), s.units[SMITER]!, [1])).toHaveLength(1);
  });

  it('Blazing Impetus: a normal move, or a retreat that ends its shooting and charging', () => {
    const s = kit.fresh([SMITER, HEARTHGUARD, DRYADS]);
    placeUnit(scenario, s, SMITER, 10, 22);
    placeUnit(scenario, s, HEARTHGUARD, 14, 22);
    placeUnit(scenario, s, DRYADS, 60, 4);
    cast(s, SMITER, BLAZING_IMPETUS_ID, { target: HEARTHGUARD, roll: 5 });
    expect(top(s)).toMatchObject({ t: 'place', reason: 'normal', allowance: 4, extraMove: true });
    s.stack = [];
    kit.near(s, HEARTHGUARD, DRYADS, 1);
    cast(s, SMITER, BLAZING_IMPETUS_ID, { target: HEARTHGUARD, roll: 5 });
    expect(top(s)).toMatchObject({ t: 'place', reason: 'retreat' });
    expect(s.units[HEARTHGUARD]!.shot).toBe(true);
    expect(grants(s, HEARTHGUARD).cannotCharge).toBe(true);
    // Not for a unit set up this turn.
    s.units[HEARTHGUARD]!.setUpThisTurn = true;
    const spec = getAbility(BLAZING_IMPETUS_ID)!.target!;
    expect(spec.filter!(scenario, s, s.units[SMITER]!, s.units[HEARTHGUARD]!)).toBe(false);
  });

  it('the Magmic Invocations: chanted by a Grimmdron Priest, one of each at a time', () => {
    for (const [id, warscroll] of [
      [SUMMON_INFERNOTH_ID, INFERNOTH_WARSCROLL],
      [SUMMON_FYREWALL_ID, FYREWALL_WARSCROLL],
      [SUMMON_FLAME_SPITTER_ID, FLAME_SPITTER_WARSCROLL],
    ] as const) {
      const s = kit.fresh([SMITER, WRIGHT, DRYADS]);
      placeUnit(scenario, s, SMITER, 20, 22);
      placeUnit(scenario, s, WRIGHT, 14, 22);
      placeUnit(scenario, s, DRYADS, 60, 4);
      const can = (unit: string) => getAbility(id)!.canUse!(scenario, s, s.units[unit]!);
      expect([can(SMITER), can(WRIGHT)]).toEqual([true, false]);
      cast(s, SMITER, id);
      const placed = top(s) as Extract<Frame, { t: 'place' }>;
      expect(placed).toMatchObject({
        reason: 'summon',
        allowance: 12,
        minEnemyGap: id === SUMMON_INFERNOTH_ID ? 9 : 0,
      });
      expect(s.units[placed.unit]).toMatchObject({ profileId: warscroll, summonedBy: SMITER });
      expect(can(SMITER)).toBe(false);
    }
  });

  /** A manifestation summoned by the Runesmiter, with the game back in `phase`. */
  const summoned = (summon: string, phase: GameState['phase'], player: 0 | 1, marked: boolean) => {
    const s = kit.fresh([SMITER, DRYADS, SPITES]);
    placeUnit(scenario, s, SMITER, 20, 22);
    placeUnit(scenario, s, DRYADS, 60, 4);
    placeUnit(scenario, s, SPITES, 60, 40);
    cast(s, SMITER, summon);
    const id = (top(s) as Extract<Frame, { t: 'place' }>).unit;
    s.stack = [];
    s.phase = phase;
    s.active = player;
    if (marked) mark(s, SMITER);
    return { s, id };
  };

  it('Roaring Rune-fire: a roll for up to 3 enemies within 6", moved by 1 by a marked summoner', () => {
    const burn = (die: number, marked: boolean, answer?: string) => {
      const { s, id } = summoned(SUMMON_FYREWALL_ID, 'movement', 1, marked);
      const fire = () =>
        EXT.endOfMovementOptions!(scenario, s, 0).filter(
          (o) => o.abilityId === ROARING_RUNE_FIRE_ID,
        );
      expect(fire()).toEqual([]);
      const { x, y } = s.units[id]!.models[0]!;
      kit.near(s, id, DRYADS, 4, x, y);
      expect(fire().map((o) => o.unit)).toEqual([id]);
      const before = aliveCount(s.units[DRYADS]!);
      const ctx = kit.use(s, id, ROARING_RUNE_FIRE_ID, undefined, [die]);
      kit.answer(ctx, DRYADS);
      if (answer) kit.answer(ctx, answer);
      expect(kit.question(s)).toBeUndefined();
      const slain = before - aliveCount(s.units[DRYADS]!);
      return [slain, (s.effects ?? []).some((e) => e.id === ROARING_RUNE_FIRE_ID)];
    };
    const health = profileOf(scenario, kit.fresh([DRYADS]).units[DRYADS]!).health;
    expect(burn(3, false)).toEqual([0, true]);
    expect(burn(4, false)).toEqual([Math.floor(2 / health), false]);
    expect(burn(3, true, '4')).toEqual([Math.floor(2 / health), false]);
    expect(burn(4, true, '3')).toEqual([0, true]);
    expect(
      getAbility(ROARING_RUNE_FIRE_ID)!.effectControlScoreBonus!({} as never, {} as never),
    ).toBe(-3);
  });

  it('Flamescarred: -1 to wound for units it damaged, until the end of your next turn', () => {
    const { s, id } = summoned(SUMMON_INFERNOTH_ID, 'combat', 0, true);
    const mod = 'wound:Flamescarred=-1';
    EXT.afterAction!(kit.ctx(s, [], [kit.attacks('0:1', SPITES)]), 0);
    const hit = (target: string): GameEvent => ({
      ...(kit.attacks('0:1', target) as Extract<GameEvent, { t: 'attacks' }>),
      attacker: id,
      weapon: 'Molten Claws',
    });
    EXT.afterAction!(kit.ctx(s, [], [hit(DRYADS), hit(SPITES)]), 0);
    const ctx = kit.ctx(s);
    EXT.turnEndChoices!(ctx, 0);
    expect(kit.question(s)).toMatchObject({ title: 'Flamescarred', max: 2 });
    kit.answer(ctx, DRYADS, SPITES);
    expect(kit.mods(s, DRYADS, SMITER)).toContain(mod);
    // The enemy turn ends: still there. Your next turn ends: gone.
    s.active = 1;
    EXT.turnEndChoices!(kit.ctx(s), 0);
    expect(kit.mods(s, DRYADS, SMITER)).toContain(mod);
    s.active = 0;
    s.round += 1;
    EXT.turnEndChoices!(kit.ctx(s), 0);
    expect(kit.mods(s, DRYADS, SMITER)).not.toContain(mod);
  });

  it('Magma Blast: +1 to hit for shooting while its summoner has any grudge marks', () => {
    for (const marked of [false, true]) {
      const { s, id } = summoned(SUMMON_FLAME_SPITTER_ID, 'shooting', 0, marked);
      expect(kit.mods(s, id, DRYADS, 'shoot').includes('hit:Magma Blast=1')).toBe(marked);
    }
  });
});

describe('Gotrek Gurnisson and the Auric Runesmiter (KH7, for the owner’s list)', () => {
  it('Too Stubborn to Die: the first time, a 3+ keeps him alive and heals D3', () => {
    const slay = (dice: number[]) => {
      const s = kit.fresh([GOTREK]);
      inflictMortalDamage(kit.ctx(s, dice), s.units[GOTREK]!, 20, 'test');
      return s;
    };
    const wards = Array.from({ length: 20 }, () => 1);
    const lived = slay([...wards, 3, 2]);
    expect(lived.units[GOTREK]).toMatchObject({ status: 'battlefield', damage: 6 });
    expect(slay([...wards, 2]).units[GOTREK]!.status).toBe('destroyed');
    // Only once a battle.
    inflictMortalDamage(kit.ctx(lived, wards), lived.units[GOTREK]!, 20, 'test');
    expect(lived.units[GOTREK]!.status).toBe('destroyed');
    expect(getAbility(TOO_STUBBORN_ID)?.bsdata).toBe(true);
  });

  it('A Glorious Doom: fights only Heroes and Monsters in combat, +2 Attacks for each', () => {
    const s = kit.fresh([GOTREK, DRYADS, DRYCHA], 'combat');
    kit.near(s, GOTREK, DRYADS, 1);
    placeUnit(scenario, s, DRYCHA, 60, 40);
    const picks = () =>
      weaponTargets(scenario, s, s.units[GOTREK]!, 'fight').flatMap((w) =>
        w.targets.map((t) => t.unit),
      );
    expect(picks()).toEqual([DRYADS]);
    expect(melee(s, GOTREK).attacks.plus).toBe(8);
    // Drycha is a Hero and a Monster: 2 more, not 4.
    const { x } = s.units[GOTREK]!.models[0]!;
    placeUnit(scenario, s, DRYCHA, x - 3, 22);
    kit.near(s, DRYCHA, GOTREK, 0.5, 14, 22);
    placeUnit(scenario, s, DRYADS, s.units[GOTREK]!.models[0]!.x + 3, 22);
    expect(picks()).toEqual([DRYCHA]);
    expect(melee(s, GOTREK).attacks.plus).toBe(10);
  });

  it('Righteous Wrath: +1 to chanting rolls with any grudge marks', () => {
    const s = kit.fresh([SMITER]);
    expect(grants(s, SMITER).chantingBonus).toBeUndefined();
    mark(s, SMITER);
    expect(grants(s, SMITER).chantingBonus).toBe(1);
  });

  it('Magmic Passage: on a 3+, +2" Move to a Grimmdron Infantry unit until your next turn', () => {
    const walk = (die: number) => {
      const s = kit.fresh([SMITER, HEARTHGUARD, SHIELDS, MAGMADROTH], 'movement');
      placeUnit(scenario, s, SMITER, 20, 22);
      placeUnit(scenario, s, HEARTHGUARD, 20, 25);
      placeUnit(scenario, s, SHIELDS, 20, 18);
      placeUnit(scenario, s, MAGMADROTH, 27, 22);
      const o = EXT.unitOptions!(scenario, s, s.units[SMITER]!, kit.main(s)).find(
        (x) => x.t === 'ability' && x.abilityId === MAGMIC_PASSAGE_ID,
      );
      expect(o?.t === 'ability' && o.targets).toEqual([SMITER, HEARTHGUARD]);
      kit.use(s, SMITER, MAGMIC_PASSAGE_ID, HEARTHGUARD, [die]);
      return grants(s, HEARTHGUARD).moveBonus;
    };
    expect(walk(2)).toBeUndefined();
    expect(walk(3)).toBe(2);
  });
});
