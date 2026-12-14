import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD } from '../../data/lists.js';
import { getAbility, healingPrevented, unitGrants } from '../../engine/abilities/effects.js';
import { resolveAttacks, usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import {
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DOK_PACK_ID,
  FRENZIED_SLAUGHTER_ID,
  SHADOW_LARIAT_ID,
  SURGE_OF_HATRED_ID,
  TALISMANS_OF_SHADOW_ID,
  TENEBROUS_AURA_ID,
  ULGUAN_REACTIONS_ID,
} from './daughtersOfKhaine.js';

const IRONSCALE = 'Melusai Ironscale (Scourge of Aqshy)';
const STALKERS = 'Khainite Shadowstalkers (Scourge of Aqshy)';

/** The Coven of Blood list with a Boon of Shadow on the Blood Sisters and the Scourge units. */
function list(boon: string): ArmyList {
  return {
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
    id: `dok-${boon}`,
    units: [
      ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units.map((u) =>
        u.name === 'Blood Sisters' ? { ...u, enhancements: [boon] } : u,
      ),
      { name: IRONSCALE, regiment: 1 },
      { name: STALKERS, regiment: 2 },
    ],
  };
}

function setup(boon: string) {
  const scenario = createScenario([list(boon), SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    Object.assign(s.players[0].ext![DOK_PACK_ID]!, { anointed: [], blessings: [], loyal: [] });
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
  return { scenario, engine, fresh, ctxOf, named };
}

const rolled = (label: string, pass: (d: number[]) => boolean) => (r: { events: GameEvent[] }) =>
  r.events.some((x) => x.t === 'roll' && x.label.startsWith(label) && pass(x.dice));

describe('Boons of Shadow and the Scourge of Aqshy units (DK11)', () => {
  it(`Ulguan Reactions (${ULGUAN_REACTIONS_ID}): each save of 6 against a combat attack is 1 mortal damage on the attacker afterwards`, () => {
    const { fresh, ctxOf, named, scenario } = setup('Ulguan Reactions');
    const def = getAbility(ULGUAN_REACTIONS_ID)!;
    expect(def.saveRetaliation!('fight', [6, 3, 6])).toBe(2);
    expect(def.saveRetaliation!('shoot', [6, 6])).toBe(0);
    const s0 = fresh();
    const sisters = named(s0, 'Blood Sisters');
    const krox = named(s0, 'Kroxigor');
    keepOnly(s0, [sisters.id, krox.id]);
    placeUnit(scenario, s0, sisters.id, 20, 22);
    const edge = Math.max(...sisters.models.map((m) => m.x));
    placeUnit(scenario, s0, krox.id, edge + 2, 22);
    const weapon = profileOf(scenario, krox).weapons.find((w) => w.kind === 'melee')!;
    for (let rng = 1; rng < 200; rng++) {
      const s = editable({ ...s0, rng });
      s.stack = [];
      const events: GameEvent[] = [];
      const ctx = ctxOf(s, events);
      resolveAttacks(ctx, {
        t: 'resolve',
        unit: krox.id,
        mode: 'fight',
        allocations: [{ weaponId: weapon.id, target: sisters.id }],
        allOutAttack: false,
        defended: [],
      });
      const attack = events.find((e) => e.t === 'attacks');
      const sixes = attack?.t === 'attacks' ? attack.dice.save.filter((d) => d === 6).length : 0;
      if (sixes === 0) continue;
      expect(events).toContainEqual({
        t: 'note',
        text: `Ulguan Reactions: ${sixes} mortal damage on ${krox.name}.`,
      });
      return;
    }
    throw new Error('no save of 6 rolled');
  });

  it(`Talismans of Shadow (${TALISMANS_OF_SHADOW_ID}): a rage dice for +1 to a nearby casting roll, raising a lower enemy fury`, () => {
    const { engine, fresh, named, scenario } = setup('Talismans of Shadow');
    const s = fresh();
    const morathi = named(s, 'Morathi-Khaine');
    const sisters = named(s, 'Blood Sisters');
    const krox = named(s, 'Kroxigor');
    keepOnly(s, [morathi.id, sisters.id, krox.id]);
    placeUnit(scenario, s, sisters.id, 20, 22);
    placeUnit(scenario, s, morathi.id, 20, 26);
    const edge = Math.max(...sisters.models.map((m) => m.x));
    placeUnit(scenario, s, krox.id, edge + 2, 22);
    Object.assign(s.players[0], { rageDice: 2, furyLevel: 3 });
    s.players[1].furyLevel = 1;
    const use = {
      t: 'ability' as const,
      unit: morathi.id,
      abilityId: SURGE_OF_HATRED_ID,
      target: sisters.id,
    };
    const declared = engine.apply(s, use).state;
    expect(engine.decision(declared)).toMatchObject({
      kind: 'reaction',
      options: [expect.objectContaining({ ability: 'pack', abilityId: TALISMANS_OF_SHADOW_ID })],
    });
    const total = (r: { events: GameEvent[] }) => {
      const c = r.events.find((e) => e.t === 'cast');
      return c?.t === 'cast' ? c.total : -1;
    };
    let rng = 1;
    while (total(engine.apply({ ...declared, rng }, { t: 'pass' })) < 3) rng++;
    const passed = engine.apply({ ...declared, rng }, { t: 'pass' });
    const taken = engine.apply(
      { ...declared, rng },
      { t: 'ability', unit: sisters.id, abilityId: TALISMANS_OF_SHADOW_ID },
    );
    expect(total(taken)).toBe(total(passed) + 1);
    expect(taken.state.players[0].rageDice).toBe(1);
    expect(taken.state.players[1].furyLevel).toBe(2);
    // No rage dice: not offered.
    const none = editable(s);
    none.players[0].rageDice = 0;
    const d = engine.decision(engine.apply(none, use).state);
    expect(d?.kind === 'reaction' && d.trigger.startsWith('declare:')).toBe(false);
  });

  it(`Tenebrous Aura (${TENEBROUS_AURA_ID}): at the start of a turn, an enemy in combat with the bearer cannot Retreat or be healed`, () => {
    const { engine, fresh, ctxOf, named, scenario } = setup('Tenebrous Aura');
    const s = fresh();
    const sisters = named(s, 'Blood Sisters');
    const krox = named(s, 'Kroxigor');
    keepOnly(s, [sisters.id, krox.id]);
    placeUnit(scenario, s, sisters.id, 20, 22);
    const edge = Math.max(...sisters.models.map((m) => m.x));
    placeUnit(scenario, s, krox.id, edge + 2, 22);
    s.stack = [];
    expect(unitGrants(scenario, s, krox).cannotRetreat ?? false).toBe(false);
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'tenebrous' });
    const t = engine.apply(s, { t: 'choose', value: krox.id }).state;
    const k = named(t, 'Kroxigor');
    expect(unitGrants(scenario, t, k).cannotRetreat).toBe(true);
    expect(healingPrevented(t, k)).toBe(true);
  });

  it(`Frenzied Slaughter (${FRENZIED_SLAUGHTER_ID}): below the fury level, +1 Attacks for the Ironscale and the target`, () => {
    const { engine, fresh, named, scenario } = setup('Ulguan Reactions');
    const s = fresh();
    const iron = named(s, IRONSCALE);
    const sisters = named(s, 'Blood Sisters');
    keepOnly(s, [iron.id, sisters.id, named(s, 'Kroxigor').id]);
    placeUnit(scenario, s, iron.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 27);
    placeUnit(scenario, s, named(s, 'Kroxigor').id, 50, 40);
    s.players[0].furyLevel = 4;
    const o = engine
      .unitOptions(s, iron.id)
      .find((x) => x.t === 'ability' && x.abilityId === FRENZIED_SLAUGHTER_ID);
    expect(o?.t === 'ability' && o.targets).toContain(sisters.id);
    const use = {
      t: 'ability' as const,
      unit: iron.id,
      abilityId: FRENZIED_SLAUGHTER_ID,
      target: sisters.id,
    };
    const attacks = (st: GameState, name: string) => {
      const u = named(st, name);
      const w = profileOf(scenario, u).weapons.find((x) => x.kind === 'melee')!;
      return usedWeapon(scenario, st, u, w).attacks.plus - w.attacks.plus;
    };
    const miss = applyUntil(
      engine,
      s,
      use,
      rolled('Frenzied Slaughter', (d) => d[0]! >= 4),
    );
    expect(attacks(miss.state, 'Blood Sisters')).toBe(0);
    const hit = applyUntil(
      engine,
      s,
      use,
      rolled('Frenzied Slaughter', (d) => d[0]! < 4),
    );
    expect(attacks(hit.state, 'Blood Sisters')).toBe(1);
    expect(attacks(hit.state, IRONSCALE)).toBe(1);
    // Once per turn.
    expect(
      engine
        .unitOptions(hit.state, iron.id)
        .some((x) => x.t === 'ability' && x.abilityId === FRENZIED_SLAUGHTER_ID),
    ).toBe(false);
  });

  it(`Shadow Lariat (${SHADOW_LARIAT_ID}): at the end of a turn, a lone enemy Hero is set up again in combat with the unit`, () => {
    const { engine, fresh, ctxOf, named, scenario } = setup('Ulguan Reactions');
    const s = fresh();
    const stalkers = named(s, STALKERS);
    const seer = named(s, 'Skink Starseer');
    const krox = named(s, 'Kroxigor');
    keepOnly(s, [stalkers.id, seer.id, krox.id]);
    placeUnit(scenario, s, stalkers.id, 20, 22);
    placeUnit(scenario, s, seer.id, 20, 31);
    placeUnit(scenario, s, krox.id, 50, 40);
    s.stack = [];
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'lariat' });
    const alone = engine.apply(s, { t: 'choose', value: seer.id });
    expect(alone.events.some((e) => e.t === 'roll')).toBe(false);
    expect(engine.decision(alone.state)).toMatchObject({
      kind: 'place',
      player: 1,
      unit: seer.id,
      reason: 'relocate',
    });
    // Near another enemy unit, it takes a 3+.
    const near = editable(s);
    placeUnit(scenario, near, krox.id, 24, 31);
    const fail = applyUntil(
      engine,
      near,
      { t: 'choose', value: seer.id },
      rolled('Shadow Lariat', (d) => d[0]! < 3),
    );
    expect(engine.decision(fail.state)?.kind).not.toBe('place');
  });
});
