import { describe, expect, it } from 'vitest';
import { createEngine, createScenario, profileOf, type GameState } from '../../engine/index.js';
import type { Ctx } from '../../engine/ctx.js';
import {
  editable,
  keepOnly,
  placeUnit,
  ScriptedDice,
  startGame,
} from '../../engine/test-helpers.js';
import {
  SERAPHON_PLACEHOLDER,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_FIXTURE,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from '../../data/lists.js';
import type { EndGrowthFrame } from '../../engine/types.js';
import {
  advanceEndlessGrowth,
  answerEndlessGrowth,
  creepingOvergrowthRange,
  resolveEndlessGrowth,
} from './sylvaneth.js';

const scenario = createScenario([SYLVANETH_FIXTURE, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);

function named(s: GameState, name: string) {
  return Object.values(s.units).find((u) => u.name === name)!;
}

function ctxWith(s: GameState, dice: number[]): Ctx {
  return { scenario, s, events: [], rng: new ScriptedDice(dice) };
}

/** Gives the west outcrop player 0's token and stands each unit on it (wholly within 6"). */
function grownAround(s: GameState, ...ids: string[]): void {
  const outcrop = scenario.battlefield.terrain.find((t) => t.id === 'outcrop-w')!;
  s.overgrown = [[outcrop.id], []];
  for (const id of ids) placeUnit(scenario, s, id, outcrop.centre[0], outcrop.centre[1]);
}

describe('The Creeping Overgrowth', () => {
  it('range grows with the number of friendly overgrown tokens', () => {
    expect(creepingOvergrowthRange(0)).toBe(6);
    expect(creepingOvergrowthRange(2)).toBe(6);
    expect(creepingOvergrowthRange(3)).toBe(9);
    expect(creepingOvergrowthRange(5)).toBe(9);
    expect(creepingOvergrowthRange(6)).toBe(12);
    expect(creepingOvergrowthRange(8)).toBe(12);
    expect(creepingOvergrowthRange(9)).toBe(Infinity);
  });
});

describe('Endless Growth', () => {
  it('Nature’s Titans heals 3 on a Sylvaneth Monster without rolling', () => {
    const s = editable(startGame(engine, 1));
    const durthu = named(s, 'Spirit of Durthu');
    grownAround(s, durthu.id);
    durthu.damage = 5;
    const ctx = ctxWith(s, []);
    resolveEndlessGrowth(ctx, 0);
    expect(durthu.damage).toBe(2);
  });

  it('a hurt Monster standing on overgrown terrain heals at the end of either player’s turn', () => {
    for (const formation of ['Lords of the Clan', 'Glade Defenders']) {
      const list = { ...SYLVANETH_LORDS_OF_THE_CLAN, formation };
      const sc = createScenario([list, SERAPHON_PLACEHOLDER]);
      const game = createEngine(sc);
      for (const active of [0, 1] as const) {
        const s = editable(startGame(game, 1));
        const durthu = named(s, 'Spirit of Durthu');
        const foe = Object.values(s.units).find((u) => u.owner === 1)!;
        keepOnly(s, [durthu.id, foe.id]);
        const ruin = sc.battlefield.terrain.find((t) => t.id === 'ruin-s')!;
        placeUnit(sc, s, durthu.id, ruin.polygon[0]![0], ruin.polygon[0]![1]);
        placeUnit(sc, s, foe.id, 4, 4);
        Object.assign(s, { overgrown: [['ruin-s'], []], phase: 'end', active, round: 2 });
        Object.assign(s, { stack: [], turnIndex: active });
        durthu.damage = 6;
        const { state, events } = game.apply(s, { t: 'pass' });
        const healed = 6 - state.units[durthu.id]!.damage;
        if (formation === 'Lords of the Clan') expect(healed).toBe(3);
        else expect([1, 2, 3]).toContain(healed);
        // The turn's summary and the log show it.
        const shown = events.flatMap((e) => (e.t === 'note' && e.turnEnd === 0 ? [e.text] : []));
        expect(shown).toHaveLength(1);
        expect(shown[0]).toContain(`Spirit of Durthu heals ${healed} (${6 - healed} damage left)`);
      }
    }
  });

  it('rolls a D3 for a non-Monster: returns slain models that fit in the roll, else heals', () => {
    const s = editable(startGame(engine, 1));
    const dryads = named(s, 'Dryads');
    grownAround(s, dryads.id);
    expect(profileOf(scenario, dryads).health).toBe(1);
    dryads.models[8]!.alive = false;
    dryads.models[9]!.alive = false;
    resolveEndlessGrowth(ctxWith(s, [2]), 0);
    expect(dryads.models.filter((m) => !m.alive)).toHaveLength(0);

    const s2 = editable(startGame(engine, 1));
    const belthanos = named(s2, 'Belthanos, First Thorn of Kurnoth');
    grownAround(s2, belthanos.id);
    const isMonster = profileOf(scenario, belthanos).keywords.includes('MONSTER');
    belthanos.damage = 4;
    resolveEndlessGrowth(ctxWith(s2, isMonster ? [] : [2]), 0);
    expect(belthanos.damage).toBe(isMonster ? 1 : 2);
  });

  it('B9: a replacement unit never returns models above its cap; others are unaffected', () => {
    const s = editable(startGame(engine, 1));
    const dryads = named(s, 'Dryads');
    grownAround(s, dryads.id);
    // Set up as 5 of 10: models 5..9 were dropped at the replacement.
    dryads.maxModels = 5;
    dryads.models.forEach((m, i) => (m.alive = i < 4));
    resolveEndlessGrowth(ctxWith(s, [3]), 0);
    expect(dryads.models.filter((m) => m.alive)).toHaveLength(5);
    resolveEndlessGrowth(ctxWith(s, [3]), 0);
    expect(dryads.models.filter((m) => m.alive)).toHaveLength(5);

    const s2 = editable(startGame(engine, 1));
    const other = named(s2, 'Dryads');
    grownAround(s2, other.id);
    other.models.forEach((m, i) => (m.alive = i < 4));
    resolveEndlessGrowth(ctxWith(s2, [3]), 0);
    expect(other.models.filter((m) => m.alive)).toHaveLength(7);
  });

  it('does nothing for an army without the trait, or for units outside the overgrowth', () => {
    const s = editable(startGame(engine, 1));
    const krox = named(s, 'Kroxigor');
    grownAround(s, krox.id);
    krox.damage = 1;
    const ctx = ctxWith(s, []);
    resolveEndlessGrowth(ctx, 1);
    expect(krox.damage).toBe(1);
    expect(ctx.events).toEqual([]);

    const s2 = editable(startGame(engine, 1));
    s2.overgrown = [[], []];
    const durthu = named(s2, 'Spirit of Durthu');
    keepOnly(s2, [durthu.id]);
    placeUnit(scenario, s2, durthu.id, 30, 22);
    durthu.damage = 5;
    resolveEndlessGrowth(ctxWith(s2, []), 0);
    expect(durthu.damage).toBe(5);
  });

  it('runs at the end of the opponent’s turn as well as its own', () => {
    let s = editable(startGame(engine, 1));
    const durthu = named(s, 'Spirit of Durthu');
    keepOnly(s, [durthu.id]);
    grownAround(s, durthu.id);
    durthu.damage = 5;
    s.active = 1;
    s.firstPlayer = 1;
    s.phase = 'end';
    s = engine.apply(s, { t: 'pass' }).state;
    // Pass any end-of-phase reaction the other player is offered.
    while (engine.decision(s)?.kind === 'reaction') s = engine.apply(s, { t: 'pass' }).state;
    expect(s.units[durthu.id]!.damage).toBe(2);
  });

  it('needs the unit wholly within the overgrowth (not just touching it) and logs each heal', () => {
    const outcrop = scenario.battlefield.terrain.find((t) => t.id === 'outcrop-w')!;
    // Standing on the feature: wholly within 6". Heals D3 and logs it.
    const s = editable(startGame(engine, 1));
    const bel = named(s, 'Belthanos, First Thorn of Kurnoth');
    keepOnly(s, [bel.id]);
    grownAround(s, bel.id);
    bel.damage = 4;
    const ctx = ctxWith(s, [3]);
    resolveEndlessGrowth(ctx, 0);
    expect(bel.damage).toBeLessThan(4);
    expect(ctx.events.some((e) => e.t === 'note' && /^Endless Growth/.test(e.text))).toBe(true);

    // Straddling the edge: within 6" but not wholly within, so not a target.
    const s2 = editable(startGame(engine, 1));
    const bel2 = named(s2, 'Belthanos, First Thorn of Kurnoth');
    keepOnly(s2, [bel2.id]);
    s2.overgrown = [[outcrop.id], []];
    const right = Math.max(...outcrop.polygon.map((p) => p[0]));
    placeUnit(scenario, s2, bel2.id, right + 6, outcrop.centre[1]);
    bel2.damage = 4;
    const ctx2 = ctxWith(s2, [3]);
    resolveEndlessGrowth(ctx2, 0);
    expect(bel2.damage).toBe(4);
    // It says why, for the log and the turn's summary.
    expect(ctx2.events).toEqual([
      {
        t: 'note',
        text: `Endless Growth: ${bel2.name} is not wholly within the creeping overgrowth, so no heal.`,
        turnEnd: 0,
      },
    ]);
  });
});

describe('Endless Growth: the player chooses the effect (I112)', () => {
  /** Dryads (Health 1) with 2 slain models and 1 damage, wholly within the overgrowth. */
  function hurtDryads() {
    const s = editable(startGame(engine, 1));
    const dryads = named(s, 'Dryads');
    keepOnly(s, [dryads.id]);
    grownAround(s, dryads.id);
    dryads.models[8]!.alive = false;
    dryads.models[9]!.alive = false;
    dryads.damage = 1;
    return { s, dryads };
  }
  const frame = (): EndGrowthFrame => ({ t: 'endGrowth', player: 0 });

  it('asks heal or return once the D3 is rolled, and Heal does what it says', () => {
    const { s, dryads } = hurtDryads();
    const ctx = ctxWith(s, [2]);
    const f = frame();
    expect(advanceEndlessGrowth(ctx, f)).toBe(true);
    expect(f.ask).toEqual({ stage: 'effect', unit: dryads.id, roll: 2, heal: 1, models: 2 });
    answerEndlessGrowth(ctx, 'heal', f);
    expect(advanceEndlessGrowth(ctx, f)).toBe(false);
    expect(dryads.damage).toBe(0);
    expect(dryads.models.filter((m) => !m.alive)).toHaveLength(2);
  });

  it('Return brings back the models that fit in the roll and leaves the damage', () => {
    const { s, dryads } = hurtDryads();
    const ctx = ctxWith(s, [2]);
    const f = frame();
    advanceEndlessGrowth(ctx, f);
    answerEndlessGrowth(ctx, 'return', f);
    expect(advanceEndlessGrowth(ctx, f)).toBe(false);
    expect(dryads.models.filter((m) => !m.alive)).toHaveLength(0);
    expect(dryads.damage).toBe(1);
  });

  it('does not ask when only one effect does anything, and rejects a bad answer', () => {
    const { s, dryads } = hurtDryads();
    dryads.damage = 0;
    const f = frame();
    expect(advanceEndlessGrowth(ctxWith(s, [3]), f)).toBe(false);
    expect(dryads.models.filter((m) => !m.alive)).toHaveLength(0);
    const g = hurtDryads();
    const f2 = frame();
    const ctx = ctxWith(g.s, [2]);
    advanceEndlessGrowth(ctx, f2);
    expect(() => answerEndlessGrowth(ctx, 'd6', f2)).toThrow();
  });

  it('a returned-model choice never exceeds the unit cap (maxModels)', () => {
    const { s, dryads } = hurtDryads();
    dryads.maxModels = 9; // 8 alive: room for 1 of the 2 slain
    const ctx = ctxWith(s, [3]);
    const f = frame();
    advanceEndlessGrowth(ctx, f);
    expect(f.ask).toMatchObject({ stage: 'effect', models: 1 });
    answerEndlessGrowth(ctx, 'return', f);
    advanceEndlessGrowth(ctx, f);
    expect(dryads.models.filter((m) => m.alive)).toHaveLength(9);
  });

  it('the automatic answer (NPC, engine default) returns models; resolveEndlessGrowth uses it', () => {
    const { s, dryads } = hurtDryads();
    resolveEndlessGrowth(ctxWith(s, [2]), 0);
    expect(dryads.models.filter((m) => !m.alive)).toHaveLength(0);
    expect(dryads.damage).toBe(1);
  });

  it('through the engine: a decision for the player, answered with choose', () => {
    const { s: s0, dryads } = hurtDryads();
    let s = s0;
    s.active = 0;
    s.firstPlayer = 0;
    s.phase = 'end';
    s.stack = [];
    s = engine.apply(s, { t: 'pass' }).state;
    while (engine.decision(s)?.kind === 'reaction') s = engine.apply(s, { t: 'pass' }).state;
    const d = engine.decision(s)!;
    expect(d).toMatchObject({ kind: 'endlessGrowth', player: 0, unit: dryads.id, stage: 'effect' });
    const healed = engine.apply(s, { t: 'choose', value: 'heal' }).state;
    expect(healed.units[dryads.id]!.damage).toBe(0);
    expect(healed.units[dryads.id]!.models.filter((m) => !m.alive)).toHaveLength(2);
    const back = engine.apply(s, { t: 'choose', value: 'return' }).state;
    expect(back.units[dryads.id]!.damage).toBe(1);
    expect(back.units[dryads.id]!.models.filter((m) => !m.alive).length).toBeLessThan(2);
  });
});
