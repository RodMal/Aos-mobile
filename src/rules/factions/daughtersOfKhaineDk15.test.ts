import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD } from '../../data/lists.js';
import {
  getAbility,
  hasEffectiveKeyword,
  onCritHits,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { canChantPrayers } from '../../engine/abilities/magic.js';
import { weaponTargets } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { commandBlocker } from '../../engine/eligibility.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import {
  ACROBATIC_BLOODSHED_ID,
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DOK_PACK_ID,
  MASK_OF_MIRRORS_ID,
  MORGWAETH_WITCHBREW_ID,
  RITUALS_OF_PROPHECY_ID,
  SHADEBORN_LEAP_ID,
} from './daughtersOfKhaine.js';

/** The Coven of Blood list with the five Legends units. */
const LIST: ArmyList = {
  ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  id: 'dok-dk15',
  units: [
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units,
    { name: "Gryselle's Arenai", regiment: 1 },
    { name: 'Maleneth Witchblade', regiment: 1 },
    { name: 'Knives of the Crone', regiment: 1 },
    { name: "Morgwaeth's Blade-coven", regiment: 2 },
    { name: 'The Shadeborn', regiment: 2 },
  ],
};

function setup() {
  const scenario = createScenario([LIST, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    Object.assign(s.players[0].ext![DOK_PACK_ID]!, { anointed: [], blessings: [], loyal: [] });
    s.players[0].rageDice = 0;
    s.players[1].rageDice = 0;
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const named = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.name === name)!;
  /** `a` at (20, 22) and `b` just in combat with it, on its right. */
  const engage = (s: GameState, a: string, b: string) => {
    placeUnit(scenario, s, a, 20, 22);
    const edge = Math.max(...s.units[a]!.models.map((m) => m.x));
    placeUnit(scenario, s, b, edge + 2, 22);
  };
  return { scenario, engine, fresh, ctxOf, named, engage };
}

const HERO = { kind: 'main', player: 0, phase: 'hero' } as const;

describe('Daughters of Khaine Legends units (DK15)', () => {
  it(`Acrobatic Bloodshed (${ACROBATIC_BLOODSHED_ID}): attacks must target it; a crit gives it Strike-last`, () => {
    const { fresh, ctxOf, named, scenario, engage } = setup();
    const s = fresh();
    const arenai = named(s, "Gryselle's Arenai");
    const krox = named(s, 'Kroxigor');
    const guard = named(s, 'Saurus Guard');
    keepOnly(s, [arenai.id, krox.id, guard.id]);
    engage(s, arenai.id, krox.id);
    const left = Math.min(...s.units[arenai.id]!.models.map((m) => m.x));
    placeUnit(scenario, s, guard.id, left - 2, 22);
    s.phase = 'combat';
    const targetsOf = () =>
      new Set(
        weaponTargets(scenario, s, s.units[arenai.id]!, 'fight').flatMap((w) =>
          w.targets.map((t) => t.unit),
        ),
      );
    expect(targetsOf()).toEqual(new Set([krox.id, guard.id]));
    const option = EXT.startOfCombatOptions!(scenario, s, 0).find(
      (o) => o.ability === 'pack' && o.abilityId === ACROBATIC_BLOODSHED_ID,
    );
    expect(new Set(option?.targets)).toEqual(new Set([krox.id, guard.id]));
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: arenai.id,
      abilityId: ACROBATIC_BLOODSHED_ID,
      target: krox.id,
    });
    expect(targetsOf()).toEqual(new Set([krox.id]));
    onCritHits(ctx, s.units[arenai.id]!, s.units[guard.id]!, 'fight');
    expect(unitGrants(scenario, s, s.units[guard.id]!).keywords).not.toContain('STRIKE-LAST');
    onCritHits(ctx, s.units[arenai.id]!, s.units[krox.id]!, 'fight');
    expect(unitGrants(scenario, s, s.units[krox.id]!).keywords).toContain('STRIKE-LAST');
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some(
        (o) => o.ability === 'pack' && o.abilityId === ACROBATIC_BLOODSHED_ID,
      ),
    ).toBe(false);
  });

  it('Vial of Secrets: unmodified hit rolls of 1-4 against Maleneth fail', () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    expect(unitGrants(scenario, s, named(s, 'Maleneth Witchblade')).unmodifiedHitsFailUpTo).toBe(4);
  });

  it(`Rituals of Prophecy (${RITUALS_OF_PROPHECY_ID}): 1s add Attacks, 3s add Move, a 6 adds 1 to saves`, () => {
    const { fresh, ctxOf, named, scenario } = setup();
    for (const seed of [1, 2, 3, 4]) {
      const s = fresh(seed);
      const knives = named(s, 'Knives of the Crone');
      keepOnly(s, [knives.id]);
      placeUnit(scenario, s, knives.id, 20, 22);
      Object.assign(s, { phase: 'hero', active: 0, stack: [] });
      const has = () =>
        EXT.unitOptions!(scenario, s, s.units[knives.id]!, HERO).some(
          (o) => o.t === 'ability' && o.abilityId === RITUALS_OF_PROPHECY_ID,
        );
      expect(has()).toBe(true);
      const events: GameEvent[] = [];
      EXT.useAbility!(ctxOf(s, events), {
        t: 'ability',
        unit: knives.id,
        abilityId: RITUALS_OF_PROPHECY_ID,
      });
      expect(has()).toBe(false);
      const roll = events.find((e) => e.t === 'roll' && e.label === 'Rituals of Prophecy');
      const dice = roll?.t === 'roll' ? roll.dice : [];
      expect(dice).toHaveLength(6);
      const ones = dice.filter((d) => d === 1).length;
      const threes = dice.filter((d) => d === 3).length;
      const eff = s.effects?.find((e) => e.id === RITUALS_OF_PROPHECY_ID);
      if (!eff) {
        expect(ones + threes + (dice.includes(6) ? 1 : 0)).toBe(0);
        continue;
      }
      expect(eff.data).toEqual({ attacks: ones, move: threes, save: dice.includes(6) ? 1 : 0 });
      expect(unitGrants(scenario, s, s.units[knives.id]!).moveBonus ?? 0).toBe(threes);
      const def = getAbility(RITUALS_OF_PROPHECY_ID)!;
      const blade = profileOf(scenario, knives).weapons.find((w) => w.kind === 'melee')!;
      expect(def.effectWeaponFor!(eff, s.units[knives.id]!, blade, scenario, s).attacks.plus).toBe(
        blade.attacks.plus + ones,
      );
      const mods = def.effectModifiers!(eff, { target: knives } as never, scenario, s);
      expect(mods.length).toBe(dice.includes(6) ? 1 : 0);
    }
  });

  it(`Morgwaeth the Bloodied and Witchbrew (${MORGWAETH_WITCHBREW_ID})`, () => {
    const { fresh, ctxOf, named, scenario } = setup();
    const s = fresh();
    const coven = named(s, "Morgwaeth's Blade-coven");
    const hags = named(s, 'Blood Hags');
    keepOnly(s, [coven.id, hags.id]);
    placeUnit(scenario, s, coven.id, 20, 22);
    placeUnit(scenario, s, hags.id, 24, 22);
    Object.assign(s, { phase: 'hero', active: 0, stack: [] });
    // Priest (1) while Morgwaeth (the champion) is alive.
    expect(canChantPrayers(scenario, s.units[coven.id]!)).toBe(true);
    expect(hasEffectiveKeyword(scenario, s, s.units[coven.id]!, 'PRIEST')).toBe(true);
    const offer = () =>
      EXT.unitOptions!(scenario, s, s.units[coven.id]!, HERO).find(
        (o): o is Extract<typeof o, { t: 'ability' }> =>
          o.t === 'ability' && o.abilityId === MORGWAETH_WITCHBREW_ID,
      );
    expect(offer()?.targets).toEqual(expect.arrayContaining([coven.id, hags.id]));
    const events: GameEvent[] = [];
    EXT.useAbility!(ctxOf(s, events), {
      t: 'ability',
      unit: coven.id,
      abilityId: MORGWAETH_WITCHBREW_ID,
      target: hags.id,
    });
    const roll = events.find((e) => e.t === 'roll' && e.label === 'Witchbrew');
    const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
    expect(unitGrants(scenario, s, s.units[hags.id]!).ward).toBe(die >= 3 ? 5 : 6);
    expect(offer()).toBeUndefined();
    // In the enemy hero phase it is asked at the start of the phase.
    const t = fresh();
    keepOnly(t, [coven.id, hags.id]);
    placeUnit(scenario, t, coven.id, 20, 22);
    Object.assign(t, { phase: 'hero', active: 1, stack: [] });
    const ctx = ctxOf(t);
    EXT.startOfPhase!(ctx, 0);
    const frame = t.stack.pop()!;
    expect(frame).toMatchObject({ t: 'packChoice', key: 'bladeBrew' });
    EXT.onChoice!(ctx, frame as never, [`${coven.id}>${coven.id}`]);
    expect(t.players[0].usedOncePerTurn).toContain(MORGWAETH_WITCHBREW_ID);
    // Morgwaeth slain: no longer a Priest.
    const champ = profileOf(scenario, coven).models.findIndex((m) => m.champion);
    s.units[coven.id]!.models[champ]!.alive = false;
    expect(canChantPrayers(scenario, s.units[coven.id]!)).toBe(false);
    expect(hasEffectiveKeyword(scenario, s, s.units[coven.id]!, 'PRIEST')).toBe(false);
  });

  it(`Mask of Shadowed Mirrors (${MASK_OF_MIRRORS_ID}) and Shadow Leap (${SHADEBORN_LEAP_ID})`, () => {
    const { fresh, ctxOf, named, scenario, engine, engage } = setup();
    let seen = false;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = fresh(seed);
      const shade = named(s, 'The Shadeborn');
      const krox = named(s, 'Kroxigor');
      keepOnly(s, [shade.id, krox.id]);
      engage(s, shade.id, krox.id);
      s.phase = 'combat';
      const events: GameEvent[] = [];
      EXT.useAbility!(ctxOf(s, events), {
        t: 'ability',
        unit: shade.id,
        abilityId: MASK_OF_MIRRORS_ID,
        target: krox.id,
      });
      const roll = events.find((e) => e.t === 'roll');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const blocked = commandBlocker(scenario, s, 1, 'allOutAttack', s.units[krox.id]!);
      if (die >= 3) {
        expect(blocked).toMatch(/cannot use commands/);
        seen = true;
      } else expect(blocked ?? '').not.toMatch(/cannot use commands/);
    }
    expect(seen).toBe(true);
    // Shadow Leap: not once per turn for the army.
    const s = fresh();
    const shade = named(s, 'The Shadeborn');
    const krox = named(s, 'Kroxigor');
    keepOnly(s, [shade.id, krox.id]);
    placeUnit(scenario, s, shade.id, 20, 22);
    placeUnit(scenario, s, krox.id, 40, 22);
    Object.assign(s, { phase: 'movement', active: 0, stack: [] });
    const next = engine.apply(s, {
      t: 'ability',
      unit: shade.id,
      abilityId: SHADEBORN_LEAP_ID,
    }).state;
    expect(next.stack.at(-1)).toMatchObject({ t: 'place', reason: 'relocate' });
    expect(next.players[0].usedOncePerTurn ?? []).not.toContain(SHADEBORN_LEAP_ID);
  });
});
