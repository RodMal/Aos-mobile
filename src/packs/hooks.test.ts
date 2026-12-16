/**
 * N1: the generic hooks a private pack builds its systems on, proved with an inline fake pack
 * ("Hooklings", a copy of the fake Testlings data under new ids): a question at the start of the
 * game (`packChoice`), phase and after-action hooks, a pack unit option resolved by the pack, an
 * effect that changes another unit's weapon (`effectWeaponFor`) and an extra casting dice
 * (`extraRollDie`). Nothing here names a real faction's rules.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import fakeFaction from '../../tests/fixtures/packs/fake-pack/faction.json';
import { chooseNpcAction, loadChampion } from '../ai/index.js';
import {
  listPoints,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../data/lists.js';
import { checkList } from '../rules/army/legality.js';
import { abilityWeapon, addEffect, registerAbility } from '../engine/abilities/effects.js';
import { armyPackState, pushPackChoice } from '../engine/extensions.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { profileOf } from '../engine/query.js';
import { RngCursor } from '../engine/rng.js';
import { IllegalActionError, type UnitState } from '../engine/types.js';
import { installPack } from './install.js';
import type { FactionPack } from './types.js';

const ID = 'hook-pack';
const BOOST = `${ID}:boost`;
const EXTRA = 'test:extra-die';

type Json = Record<string, unknown> & {
  warscrolls: Record<string, unknown>[];
  warscrollIds: string[];
};
const faction = JSON.parse(
  JSON.stringify(fakeFaction)
    .replaceAll('fake-pack:', `${ID}:`)
    .replace('"testlings"', '"hooklings"')
    .replace('"Testlings"', '"Hooklings"'),
) as Json;
// A priced faction terrain piece (core terrain has no points).
const folly = JSON.parse(JSON.stringify(faction.warscrolls[0])) as Record<string, unknown>;
Object.assign(folly, {
  id: `${ID}:folly`,
  slug: 'pretend-folly',
  name: 'Pretend Folly',
  keywords: ['FACTION TERRAIN', 'ORDER'],
  primaryCategory: 'FACTION TERRAIN',
  abilities: [],
  weapons: [],
  points: 15,
  isHero: false,
  canBeGeneral: false,
  regimentOptions: [],
});
faction.warscrolls.push(folly);
faction.warscrollIds.push(`${ID}:folly`);

const LIST: ArmyList = {
  id: 'hook-pack-list',
  title: 'Hooklings',
  faction: 'hooklings',
  formation: 'Practice Formation',
  tacticCards: ['Siege of Ashes', 'Blazing Onslaught'],
  units: [
    { name: 'Grand Testmaster', regiment: 0, general: true },
    { name: 'Dummy Squad', regiment: 0 },
  ],
};

const pack: FactionPack = {
  id: ID,
  version: 1,
  label: 'Hooklings (fake hook pack)',
  faction,
  abilities: [
    {
      id: BOOST,
      name: 'Pretend Boost',
      kind: 'activated',
      // +1 Attacks to the effect's target's weapons.
      effectWeaponFor: (effect, unit, weapon) =>
        unit.id === effect.targetUnit
          ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
          : weapon,
    },
  ],
  extension: {
    initArmy: () => ({ oath: null, phases: 0, actions: 0 }),
    startOfGame(ctx, player) {
      pushPackChoice(ctx, {
        packId: ID,
        player,
        key: 'oath',
        title: 'Pretend Oath',
        prompt: 'FAKE TEST TEXT: pick an oath.',
        options: [
          { id: 'left', label: 'Left' },
          { id: 'right', label: 'Right' },
        ],
        min: 1,
        max: 1,
        defaults: ['right'],
      });
    },
    startOfPhase(ctx, player) {
      const st = armyPackState(ctx.s, player, ID)!;
      st.phases = Number(st.phases) + 1;
    },
    afterAction(ctx, player) {
      const st = armyPackState(ctx.s, player, ID)!;
      st.actions = Number(st.actions) + 1;
    },
    unitOptions(scenario, state, unit, d) {
      if (d.kind !== 'main' || d.phase !== 'hero' || unit.name !== 'Grand Testmaster') return [];
      const targets = Object.values(state.units)
        .filter((u) => u.owner === unit.owner && u.status === 'battlefield')
        .map((u) => u.id);
      return [
        { t: 'ability', abilityId: BOOST, name: 'Pretend Boost', kind: 'activated', targets },
      ];
    },
    useAbility(ctx, action) {
      if (action.abilityId !== BOOST) return false;
      const target = action.target ?? action.unit;
      if (ctx.s.units[target]?.owner !== ctx.s.units[action.unit]!.owner) {
        throw new IllegalActionError('Pretend Boost needs a friendly unit.');
      }
      addEffect(ctx.s, {
        id: BOOST,
        name: 'Pretend Boost',
        sourceUnit: action.unit,
        targetUnit: target,
        owner: ctx.s.units[action.unit]!.owner,
        expires: 'turn',
      });
      return true;
    },
    onChoice(ctx, frame, ids) {
      armyPackState(ctx.s, frame.player, ID)!.oath = ids[0] ?? null;
    },
  },
};

const unitNamed = (s: GameState, name: string): UnitState =>
  Object.values(s.units).find((u) => u.name === name)!;

describe('generic pack hooks (N1)', () => {
  beforeAll(() => installPack(pack));

  it('asks the start-of-game question first and records the answer', () => {
    const engine = createEngine(createScenario([LIST, SERAPHON_SUNCLAW_STARHOST]));
    const s = engine.newGame(4);
    const d = engine.decision(s)!;
    expect(d).toMatchObject({ kind: 'packChoice', player: 0, key: 'oath', min: 1, max: 1 });
    expect(() => engine.apply(s, { t: 'pass' })).toThrow(IllegalActionError);
    expect(() => engine.apply(s, { t: 'choose', value: 'up' })).toThrow(IllegalActionError);
    expect(() => engine.apply(s, { t: 'choose', value: 'left,right' })).toThrow(IllegalActionError);
    expect(engine.defaultAction(s)).toEqual({ t: 'choose', value: 'right' });
    const after = engine.apply(s, { t: 'choose', value: 'left' }).state;
    expect(armyPackState(after, 0, ID)!.oath).toBe('left');
    expect(engine.decision(after)!.kind).not.toBe('packChoice');
    // Also in a game with deployment: asked before the first unit is placed.
    const deploy = engine.newGame(4, { deploy: true });
    expect(engine.decision(deploy)!.kind).toBe('packChoice');
  });

  it('offers the pack unit option and lets the pack resolve it; its effect changes the weapon', () => {
    const engine = createEngine(createScenario([LIST, SERAPHON_SUNCLAW_STARHOST]));
    let s = engine.apply(engine.newGame(4), { t: 'choose', value: 'left' }).state;
    while (engine.decision(s)!.kind !== 'main' || s.active !== 0 || s.phase !== 'hero') {
      s = engine.apply(s, engine.defaultAction(s)).state;
    }
    const master = unitNamed(s, 'Grand Testmaster');
    const squad = unitNamed(s, 'Dummy Squad');
    const option = engine.unitOptions(s, master.id).find((o) => o.t === 'ability');
    expect(option).toMatchObject({ abilityId: BOOST });
    expect(engine.unitOptions(s, squad.id).some((o) => o.t === 'ability')).toBe(false);
    const spear = profileOf(engine.scenario, squad).weapons[0]!;
    const before = abilityWeapon(engine.scenario, s, squad, spear).attacks.plus;
    const used = engine.apply(s, {
      t: 'ability',
      unit: master.id,
      abilityId: BOOST,
      target: squad.id,
    }).state;
    expect(abilityWeapon(engine.scenario, used, squad, spear).attacks.plus).toBe(before + 1);
    expect(abilityWeapon(engine.scenario, used, master, spear).attacks.plus).toBe(before);
    const kroak = Object.values(s.units).find((u) => u.owner === 1)!;
    expect(() =>
      engine.apply(s, { t: 'ability', unit: master.id, abilityId: BOOST, target: kroak.id }),
    ).toThrow(IllegalActionError);
    // The core army gets no pack options.
    expect(armyPackState(used, 1, ID)).toBeUndefined();
  });

  it('runs the phase and after-action hooks for the pack army only; the NPC answers the question', () => {
    const engine = createEngine(createScenario([LIST, SERAPHON_SUNCLAW_STARHOST]));
    let s = engine.newGame(6);
    let n = 0;
    for (; engine.decision(s) && s.round < 2; n++) {
      s = engine.apply(s, chooseNpcAction(engine, s, loadChampion())).state;
    }
    const st = armyPackState(s, 0, ID)!;
    expect(st.oath).not.toBeNull();
    expect(st.actions).toBe(n);
    // Round 1: two turns of five phases (hero to end), and round 2's first hero phase.
    expect(st.phases).toBeGreaterThanOrEqual(10);
    // The pack's state is the pack army's only (the Seraphon army keeps its own, I274).
    expect(s.players[1].ext?.[ID]).toBeUndefined();
  }, 20_000);
});

describe('pushPackChoice (N1)', () => {
  it('refuses a question whose defaults are not a legal answer', () => {
    // Sylvaneth go first, with spells to cast (in a Seraphon mirror Lord Kroak's Comet's Call
    // has no target in round 1, leaving only summons).
    const engine = createEngine(
      createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
    );
    const s = engine.newGame(1);
    const ctx = { scenario: engine.scenario, s, events: [], rng: new RngCursor(s.rng) };
    const ask = (over: Partial<Parameters<typeof pushPackChoice>[1]>) =>
      pushPackChoice(ctx, {
        packId: ID,
        player: 0,
        key: 'q',
        title: 'Q',
        prompt: 'FAKE TEST TEXT',
        options: [
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B' },
        ],
        min: 1,
        max: 1,
        ...over,
      });
    expect(() => ask({ defaults: ['a', 'b'] })).toThrow(/illegal defaults/);
    expect(() => ask({ defaults: ['c'] })).toThrow(/illegal defaults/);
    expect(() => ask({ defaults: [] })).toThrow(/illegal defaults/);
    expect(() => ask({ min: 2, max: 2, options: [{ id: 'a', label: 'A' }] })).toThrow(
      /illegal defaults/,
    );
    const depth = s.stack.length;
    ask({ defaults: ['b'] });
    ask({ min: 0, defaults: [] });
    ask({});
    expect(s.stack.length).toBe(depth + 3);
  });
});

describe('faction terrain points (N1)', () => {
  it("count a priced terrain piece in the list's total; core terrain stays free", () => {
    installPack(pack);
    const base = listPoints(LIST).total;
    const withFolly = listPoints({ ...LIST, factionTerrain: 'Pretend Folly' });
    expect(withFolly.terrain).toBe(15);
    expect(withFolly.total).toBe(base + 15);
    expect(checkList({ ...LIST, factionTerrain: 'Pretend Folly' }).problems).toEqual([]);
    // Core faction terrain counts what the data prices it at: the Awakened Wyldwood has no
    // price, the 2026 Realmshaper Engine costs 20.
    expect(listPoints(SYLVANETH_LORDS_OF_THE_CLAN).terrain).toBe(0);
    expect(listPoints(SERAPHON_SUNCLAW_STARHOST).terrain).toBe(20);
  });
});

describe('extraRollDie (N1)', () => {
  it('a casting roll with the effect rolls three dice and keeps the highest two, once', () => {
    registerAbility({ id: EXTRA, name: 'Test Extra Die', kind: 'activated', extraRollDie: true });
    // Sylvaneth go first, with spells to cast (in a Seraphon mirror Lord Kroak's Comet's Call
    // has no target in round 1, leaving only summons).
    const engine = createEngine(
      createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
    );
    let s = engine.newGame(2);
    while (engine.decision(s)!.kind !== 'main' || s.phase !== 'hero') {
      s = engine.apply(s, engine.defaultAction(s)).state;
    }
    const caster = Object.values(s.units).find(
      (u) =>
        u.owner === s.active &&
        engine.unitOptions(s, u.id).some((o) => o.t === 'ability' && o.kind === 'spell'),
    )!;
    const spell = engine
      .unitOptions(s, caster.id)
      .find((o) => o.t === 'ability' && o.kind === 'spell')!;
    if (spell.t !== 'ability') throw new Error('no spell');
    addEffect(s, {
      id: EXTRA,
      name: 'Test Extra Die',
      sourceUnit: caster.id,
      targetUnit: caster.id,
      owner: caster.owner,
      expires: 'turn',
    });
    const { state, events } = engine.apply(s, {
      t: 'ability',
      unit: caster.id,
      abilityId: spell.abilityId,
      ...(spell.targets[0] ? { target: spell.targets[0] } : {}),
    });
    const roll = events.find((e) => e.t === 'roll' && e.label === 'Test Extra Die');
    const cast = events.find((e) => e.t === 'cast');
    if (roll?.t !== 'roll' || cast?.t !== 'cast') throw new Error('no roll or cast');
    expect(roll.dice).toHaveLength(3);
    expect([...cast.dice].sort()).toEqual(
      [...roll.dice]
        .sort((a, b) => b - a)
        .slice(0, 2)
        .sort(),
    );
    expect((state.effects ?? []).some((e) => e.id === EXTRA)).toBe(false);
  });
});
