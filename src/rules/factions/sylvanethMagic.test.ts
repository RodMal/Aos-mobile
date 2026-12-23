/**
 * SY3: the Sylvaneth spells, prayers, summons and abilities about magic and overgrown tokens,
 * from data/factions/sylvaneth.json; readings from I817.
 */
import { describe, expect, it } from 'vitest';
import {
  abilityAttackModifiers,
  abilityWeapon,
  effectiveWard,
  pileInPrevented,
  spellFocus,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { eligibleUnbinders } from '../../engine/abilities/magic.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { endOfPhaseAbilities } from '../../engine/anyPhase.js';
import type { GameState } from '../../engine/index.js';
import { hasOvergrownToken } from '../../engine/overgrowth.js';
import { unitsWithin } from '../../engine/query.js';
import { applyUntil, weapon } from '../../engine/test-helpers.js';
import type { Action, StepResult, UnitId } from '../../engine/types.js';
import {
  ARCANE_OSMOSIS_ID,
  HANDS_ID,
  JADE_ABJURATION_ID,
  MYSTIFLIES_ID,
  mystifliesUnbind,
  PROTECTION_ID,
  REGENESIS_ID,
  SUMMON_GLADEWYRM_ID,
  SUMMON_SKULLROOT_ID,
  SUMMON_SPITESWARM_ID,
  VERDIAN_CROWN_ID,
} from './sylvanethMagic.js';
import { COMETS_CALL_ID, EMPOWER_CELESTITE_ID } from './seraphonLores.js';
import { notesOf, sylvanethSetup, WYLDWOOD } from './sylvaneth.fixtures.js';

const x = sylvanethSetup();
const { scenario, engine, idOf } = x;
const KROAK = '1:0';
const GUARD = '1:1';
const KROXIGOR = '1:2';
const STARPRIEST = '1:6';
const LADY = idOf('The Lady of Vines');
const ELDER = idOf('Treelord Ancient (Scourge of Aqshy)');
const DRYADS = idOf('Dryads');

const optionOf = (s: GameState, unit: UnitId, id: string, e = engine) =>
  e.unitOptions(s, unit).find((o) => o.t === 'ability' && o.abilityId === id);
const use = (unit: UnitId, abilityId: string, target?: UnitId): Action => ({
  t: 'ability',
  unit,
  abilityId,
  ...(target ? { target } : {}),
});
const cast = (r: StepResult) => r.events.find((e) => e.t === 'cast');
const succeeded = (r: StepResult): boolean => {
  const c = cast(r);
  return c?.t === 'cast' && c.success;
};

describe('Regenesis (Grove Guardian, 4b21-6a1c-2faf-d1a3; I817)', () => {
  const GUARDIAN = idOf('Grove Guardian');
  const answer = (s: GameState, target: UnitId, second?: UnitId) => {
    const r = applyUntil(
      engine,
      s,
      {
        ...use(GUARDIAN, REGENESIS_ID, target),
        ...(second ? { secondTarget: second } : {}),
      } as Action,
      (t) => engine.decision(t.state)?.kind === 'prayer' && (!second || prayerPoints(t.state) >= 6),
    ).state;
    return engine.apply(r, { t: 'choose', value: 'use' });
  };
  const prayerPoints = (s: GameState): number => {
    const top = s.stack[s.stack.length - 1];
    return top?.t === 'prayer' ? top.points : 0;
  };
  it('up to D3 models back in Dryads, Heal (3) for others, two targets on a 6+', () => {
    const s = x.arena(
      [
        ['Grove Guardian', 30, 22],
        ['Dryads', 30, 27],
        ['Treelord', 26, 18],
        [KROAK, 50, 5],
      ],
      'hero',
    );
    const dryads = s.units[DRYADS]!;
    dryads.models.forEach((m, i) => {
      if (i >= dryads.models.length - 5) m.alive = false;
    });
    const alive = dryads.models.filter((m) => m.alive).length;
    const treelord = s.units[idOf('Treelord')]!;
    treelord.damage = 5;
    const one = answer(s, DRYADS);
    const back = one.state.units[DRYADS]!.models.filter((m) => m.alive).length - alive;
    expect(back).toBeGreaterThanOrEqual(1);
    expect(back).toBeLessThanOrEqual(3);
    const both = answer(s, DRYADS, treelord.id).state;
    expect(both.units[treelord.id]!.damage).toBe(2);
    expect(both.units[DRYADS]!.models.filter((m) => m.alive).length).toBeGreaterThan(alive);
  });
});

describe('Protection Of The Everqueen (The Lady of Vines, b3f2-fbf6-5483-7d40; I818)', () => {
  it('Ward (5+) wholly within 12" of her; +1 to cast wholly within the overgrowth', () => {
    const at = (overgrown: boolean): GameState =>
      x.arena(
        [
          ['The Lady of Vines', 30, 22],
          ['Dryads', 30, 28],
          ['Tree-Revenants', 10, 10],
          [GUARD, 50, 5],
        ],
        'hero',
        { overgrown },
      );
    const plain = applyUntil(engine, at(false), use(LADY, PROTECTION_ID), succeeded);
    const c = cast(plain);
    if (c?.t !== 'cast') throw new Error('no cast');
    expect(c.targetValue).toBe(7);
    expect(c.total).toBe(c.dice[0] + c.dice[1]);
    const s = plain.state;
    expect(effectiveWard(scenario, s, s.units[DRYADS]!)).toBe(5);
    expect(effectiveWard(scenario, s, s.units[idOf('Tree-Revenants')]!)).not.toBe(5);
    expect(effectiveWard(scenario, s, s.units[GUARD]!)).not.toBe(5);
    const grown = cast(applyUntil(engine, at(true), use(LADY, PROTECTION_ID), succeeded));
    if (grown?.t !== 'cast') throw new Error('no cast');
    expect(grown.total).toBe(grown.dice[0] + grown.dice[1] + 1);
  });
});

describe('Verdian Crown (The Lady of Vines, 43d-79ea-b852-4898; I819)', () => {
  it('once a battle, a token for a terrain feature within 18" that has none', () => {
    const s = x.arena(
      [
        ['The Lady of Vines', 30, 22],
        [GUARD, 50, 5],
      ],
      'hero',
    );
    s.overgrown = [['outcrop-w'], []];
    const asked = engine.apply(s, use(LADY, VERDIAN_CROWN_ID)).state;
    const d = engine.decision(asked);
    if (d?.kind !== 'packChoice') throw new Error('no question');
    const ids = d.options.map((o) => o.id);
    expect(ids).toContain('outcrop-e');
    expect(ids).not.toContain('outcrop-w');
    // More than 18" away.
    expect(ids).not.toContain('spire-e');
    const r = engine.apply(asked, { t: 'choose', value: 'outcrop-e' }).state;
    expect(hasOvergrownToken(scenario, r, 0, 'outcrop-e')).toBe(true);
    expect(optionOf(r, LADY, VERDIAN_CROWN_ID)).toBeUndefined();
    // Not used up when the question is passed.
    const passed = engine.apply(asked, { t: 'pass' }).state;
    expect(optionOf(passed, LADY, VERDIAN_CROWN_ID)).toBeDefined();
  });
  it('in the enemy hero phase too', () => {
    const s = x.arena(
      [
        ['The Lady of Vines', 30, 22],
        [GUARD, 50, 5],
      ],
      'hero',
      { active: 1 },
    );
    const ids = endOfPhaseAbilities(scenario, s, 0).map((o) => o.abilityId);
    expect(ids).toContain(VERDIAN_CROWN_ID);
  });
});

describe('Hands Of The Everqueen (The Lady of Vines, 95a7-7f72-7aee-d38c; I820)', () => {
  const GRASPING_ROOTS = '77cf-59bd-fc8e-f6c7';
  const start = (): GameState => {
    // Grasping Roots reaches 18": the Guard are out of range of her, not of the Outcrop.
    const s = x.arena(
      [
        ['The Lady of Vines', 18, 26],
        [GUARD, 51, 29],
        [STARPRIEST, 57, 29],
      ],
      'hero',
    );
    s.overgrown = [['outcrop-e'], []];
    return s;
  };
  it('her next spell, not a Summon, is measured from the terrain feature as well', () => {
    const s = start();
    expect(optionOf(s, LADY, GRASPING_ROOTS)).toBeUndefined();
    let r = engine.apply(s, use(LADY, HANDS_ID)).state;
    r = engine.apply(r, { t: 'choose', value: 'outcrop-e' }).state;
    const o = optionOf(r, LADY, GRASPING_ROOTS);
    expect(o?.t === 'ability' ? o.targets : []).toContain(GUARD);
    // The opponent may measure to it to unbind: the Starpriest is more than 30" from her only.
    const focus = spellFocus(scenario, r, r.units[LADY]!);
    expect(focus?.name).toBe('Outcrop');
    expect(unitsWithin(scenario, r.units[LADY]!, r.units[STARPRIEST]!, 30)).toBe(false);
    expect(unitsWithin(scenario, focus!, r.units[STARPRIEST]!, 30)).toBe(true);
    const spell = applyUntil(engine, r, use(LADY, GRASPING_ROOTS, GUARD), succeeded).state;
    // Used up by that spell.
    expect((spell.effects ?? []).some((e) => e.id === HANDS_ID)).toBe(false);
  });
  it('a Summon does not use it up', () => {
    let r = engine.apply(start(), use(LADY, HANDS_ID)).state;
    r = engine.apply(r, { t: 'choose', value: 'outcrop-e' }).state;
    const after = engine.apply(r, use(LADY, SUMMON_SPITESWARM_ID)).state;
    expect((after.effects ?? []).some((e) => e.id === HANDS_ID)).toBe(true);
  });
});

describe('Jade Abjuration (Treelord Ancient, Scourge of Aqshy, 785b-fba3-5f14-325b; I821)', () => {
  const start = (): GameState =>
    x.arena(
      [
        ['Treelord Ancient (Scourge of Aqshy)', 30, 22],
        ['Dryads', 30, 28],
        [GUARD, 36, 22],
        [KROXIGOR, 50, 22],
        [KROAK, 50, 30],
      ],
      'hero',
      { overgrown: true },
    );
  const s0 = applyUntil(engine, start(), use(ELDER, JADE_ABJURATION_ID, ELDER), (r) =>
    succeeded(r),
  ).state;
  const s = engine.decision(s0)?.kind === 'reaction' ? engine.apply(s0, { t: 'pass' }).state : s0;
  it('targets itself or a friendly Awakened Wyldwood', () => {
    const at = start();
    Object.assign(at.units[WYLDWOOD]!.models[0]!, { x: 22, y: 24 });
    const o = optionOf(at, ELDER, JADE_ABJURATION_ID);
    expect(o?.t === 'ability' ? o.targets : []).toEqual([WYLDWOOD, ELDER]);
  });
  it('damage from an enemy spell is ignored within 6" of the target', () => {
    const ctx = x.ctxOf(structuredClone(s));
    const near = ctx.s.units[DRYADS]!;
    expect(inflictMortalDamage(ctx, near, 3, "Comet's Call").taken).toBe(0);
    // Not other mortal damage, nor a spell of its own army on it.
    expect(inflictMortalDamage(ctx, near, 1, 'Retreat', { noWard: true }).taken).toBe(1);
    const cometed = structuredClone(s);
    cometed.active = 1;
    const comet = applyUntil(engine, cometed, use(KROAK, COMETS_CALL_ID, DRYADS), succeeded);
    let r = comet.state;
    if (engine.decision(r)?.kind === 'reaction') r = engine.apply(r, { t: 'pass' }).state;
    expect(r.units[DRYADS]).toEqual(cometed.units[DRYADS]);
  });
  it('effects of enemy spells on units, the enemy ones too, are ignored while within 6"', () => {
    const at = structuredClone(s);
    const lay = (unit: UnitId): void => {
      at.effects = [
        ...(at.effects ?? []),
        {
          id: EMPOWER_CELESTITE_ID,
          name: 'Empower Celestite',
          sourceUnit: KROAK,
          targetUnit: unit,
          owner: 1,
          expires: 'turn',
        },
      ];
    };
    lay(GUARD);
    lay(KROXIGOR);
    const rend = (unit: UnitId): number =>
      abilityAttackModifiers(scenario, at, {
        attacker: at.units[unit]!,
        target: at.units[DRYADS]!,
        weapon: weapon(),
        mode: 'fight',
      }).filter((m) => m.source === 'Empower Celestite').length;
    expect(rend(GUARD)).toBe(0);
    expect(rend(KROXIGOR)).toBe(1);
    Object.assign(at.units[ELDER]!.models[0]!, { x: 15, y: 40 });
    expect(rend(GUARD)).toBe(1);
  });
  it('the weapons of enemy manifestations near it have 1 attack at most', () => {
    const at = structuredClone(s);
    const other = { ...at.units[KROXIGOR]!, isManifestation: true };
    const many = weapon({ attacks: { n: 2, sides: 6, plus: 0 } });
    expect(abilityWeapon(scenario, at, other, many).attacks.n).toBe(2);
    const close = { ...at.units[GUARD]!, isManifestation: true };
    expect(abilityWeapon(scenario, at, close, many).attacks).toEqual({ n: 0, sides: 0, plus: 1 });
  });
});

describe('Arcane Osmosis (Treelord Ancient, Scourge of Aqshy, 36d9-3025-a8eb-ff1f; I822)', () => {
  it('+D3 to casting rolls this turn; it cannot move or be set up elsewhere', () => {
    const s = x.arena(
      [
        ['Treelord Ancient (Scourge of Aqshy)', 30, 22],
        [GUARD, 50, 5],
      ],
      'hero',
    );
    const r = engine.apply(s, use(ELDER, ARCANE_OSMOSIS_ID)).state;
    expect(optionOf(r, ELDER, ARCANE_OSMOSIS_ID)).toBeUndefined();
    const unit = r.units[ELDER]!;
    expect(unitGrants(scenario, r, unit)).toMatchObject({
      cannotMove: true,
      cannotCharge: true,
      cannotBeSetUpElsewhere: true,
    });
    expect(pileInPrevented(r, unit)).toBe(true);
    const c = cast(engine.apply(r, use(ELDER, JADE_ABJURATION_ID, ELDER)));
    if (c?.t !== 'cast') throw new Error('no cast');
    const added = c.total - c.dice[0] - c.dice[1];
    expect(added).toBeGreaterThanOrEqual(1);
    expect(added).toBeLessThanOrEqual(3);
    const moving = structuredClone(r);
    moving.phase = 'movement';
    expect(engine.unitOptions(moving, ELDER).some((o) => o.t === 'move')).toBe(false);
  });
});

describe('Dancing Mystiflies (artefact of power, 5a9b-9618-4c4a-ffde; I823)', () => {
  const BEARERS = ['Arch-Revenant', 'Branchwych'] as const;
  it.each(BEARERS)('%s can unbind once more than its Wizard level', (name) => {
    const y = sylvanethSetup({ enhancements: { [name]: ['Dancing Mystiflies'] } });
    const s = y.arena(
      [
        [name, 30, 22],
        [KROAK, 40, 22],
      ],
      'hero',
      { active: 1 },
    );
    const can = (): boolean => eligibleUnbinders(y.scenario, s, s.units[KROAK]!).length === 1;
    const level = name === 'Branchwych' ? 1 : 0;
    s.units[y.idOf(name)]!.castsUsed = level;
    expect(can()).toBe(true);
    s.units[y.idOf(name)]!.castsUsed = level + 1;
    expect(can()).toBe(false);
  });
  it('mortal damage equal to the difference, 6 at most, on a caster in the overgrowth', () => {
    const y = sylvanethSetup({ enhancements: { 'Arch-Revenant': ['Dancing Mystiflies'] } });
    const at = (overgrown: boolean, total: number) => {
      const s = y.arena(
        [
          ['Arch-Revenant', 30, 22],
          [KROXIGOR, 40, 22],
        ],
        'hero',
        { active: 1, overgrown },
      );
      const ctx = y.ctxOf(s, [
        {
          t: 'unbind',
          unit: y.idOf('Arch-Revenant'),
          caster: KROXIGOR,
          ability: "Comet's Call",
          dice: [6, 5],
          total,
          castTotal: 7,
          unbound: true,
        },
      ]);
      mystifliesUnbind(ctx, 0);
      return notesOf(ctx.events);
    };
    expect(at(true, 11)).toContain('Dancing Mystiflies: 4 mortal damage');
    expect(at(true, 15)).toContain('Dancing Mystiflies: 6 mortal damage');
    expect(at(false, 11)).toBe('');
    expect(MYSTIFLIES_ID).toBeTruthy();
  });
});

describe('Manifestations of the Deepwood (three summons; I824)', () => {
  it.each([
    [SUMMON_GLADEWYRM_ID, 'e02f-38d3-f495-6509', 9],
    [SUMMON_SPITESWARM_ID, 'e068-6ce6-9de4-be7e', 0],
    [SUMMON_SKULLROOT_ID, '84dc-2eda-87f2-5b53', 9],
  ])('%s: casting value 6, wholly within 12", its gap from enemies', (id, warscroll, gap) => {
    const s = x.arena(
      [
        ['The Lady of Vines', 30, 22],
        [GUARD, 30, 32],
      ],
      'hero',
    );
    const o = optionOf(s, LADY, id);
    expect(o).toMatchObject({ kind: 'summon', targetValue: 6 });
    const r = applyUntil(engine, s, use(LADY, id), succeeded).state;
    const top = r.stack[r.stack.length - 1];
    expect(top).toMatchObject({ t: 'place', reason: 'summon', allowance: 12, minEnemyGap: gap });
    expect(r.units[`m:0:${warscroll}`]?.status).toBe('battlefield');
  });
});
