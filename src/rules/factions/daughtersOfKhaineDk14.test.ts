import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD } from '../../data/lists.js';
import { critOnOf, getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { remainingPowerLevel } from '../../engine/abilities/magic.js';
import { rollAttackSequence } from '../../engine/attack.js';
import { weaponTargets } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import {
  editable,
  keepOnly,
  placeUnit,
  ScriptedDice,
  startGame,
  weapon,
} from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import {
  CRONESEER_ID,
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DOK_PACK_ID,
  FUTILE_ENDEAVOURS_ID,
  OMENS_OF_DOOM_ID,
  prophecyTokens,
} from './daughtersOfKhaine.js';

const LIST: ArmyList = {
  ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  id: 'dok-dk14',
  units: [
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units,
    { name: 'Krethusa the Croneseer', regiment: 1 },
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
  const st = (s: GameState) => s.players[0].ext![DOK_PACK_ID] as unknown as Record<string, unknown>;
  return { scenario, engine, fresh, ctxOf, named, st };
}

describe('Krethusa the Croneseer (DK14)', () => {
  it(`The Croneseer (${CRONESEER_ID}): a prophecy token for each blood rite`, () => {
    const { fresh, named, scenario, ctxOf, st } = setup();
    const s = fresh();
    const kreth = named(s, 'Krethusa the Croneseer');
    const sisters = named(s, 'Blood Sisters');
    keepOnly(s, [kreth.id, sisters.id]);
    placeUnit(scenario, s, kreth.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 30, 22);
    st(s).anointed = [sisters.id];
    const events: GameEvent[] = [];
    const ctx = ctxOf(s, events);
    inflictMortalDamage(ctx, s.units[sisters.id]!, 100, 'Test', { immediate: true });
    EXT.afterAction!(ctx, 0);
    expect(prophecyTokens(s, s.units[kreth.id]!)).toBe(1);
  });

  it('The Croneseer: 2+ tokens bars enemy shooting and spell targets, 3+ re-rolls chanting 1s, 4+ fails hits of 1-4', () => {
    const { fresh, named, scenario, st } = setup();
    const s = fresh();
    const kreth = named(s, 'Krethusa the Croneseer');
    const hunters = named(s, 'Hunters of Huanchi with Dartpipes');
    keepOnly(s, [kreth.id, hunters.id]);
    placeUnit(scenario, s, kreth.id, 20, 22);
    placeUnit(scenario, s, hunters.id, 30, 22);
    Object.assign(s, { phase: 'shooting', active: 1 });
    const shotAt = () =>
      weaponTargets(scenario, s, s.units[hunters.id]!, 'shoot').some((t) =>
        t.targets.some((x) => x.unit === kreth.id),
      );
    expect(shotAt()).toBe(true);
    st(s).prophecy = { [kreth.id]: 1 };
    expect(unitGrants(scenario, s, kreth)).not.toHaveProperty(
      'notTargetableByEnemyShootingOrSpells',
    );
    st(s).prophecy = { [kreth.id]: 2 };
    expect(shotAt()).toBe(false);
    expect(unitGrants(scenario, s, kreth).chantRerollOnes).toBeUndefined();
    st(s).prophecy = { [kreth.id]: 4 };
    expect(unitGrants(scenario, s, kreth)).toMatchObject({
      notTargetableByEnemyShootingOrSpells: true,
      chantRerollOnes: 'The Croneseer',
      unmodifiedHitsFailUpTo: 4,
    });
    // Hit dice 4, 5, 6 against a 2+ weapon: the 4 fails, the 5 and 6 hit.
    const roll = rollAttackSequence(new ScriptedDice([4, 5, 6, 6, 6, 1, 1]), {
      weapon: weapon({ hit: 2, wound: 2 }),
      attacks: 3,
      mods: { hit: 0, wound: 0, save: 0, damage: 0, rend: 0 },
      target: { save: 7, ward: null },
      hitFailsUpTo: 4,
    });
    expect(roll.hits).toBe(2);
  });

  it(`Omens of Doom (${OMENS_OF_DOOM_ID}): 1 effect, or 2 different effects on 10+`, () => {
    const { fresh, named, scenario, ctxOf, st } = setup();
    const s = fresh();
    const kreth = named(s, 'Krethusa the Croneseer');
    const sisters = named(s, 'Khinerai Heartrenders');
    const kroak = named(s, 'Lord Kroak');
    keepOnly(s, [kreth.id, sisters.id, kroak.id]);
    placeUnit(scenario, s, kreth.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 28);
    placeUnit(scenario, s, kroak.id, 28, 22);
    Object.assign(s, { phase: 'hero', active: 0 });
    const def = getAbility(OMENS_OF_DOOM_ID)!;
    expect([def.kind, def.chantingValue, def.highChantThreshold]).toEqual(['prayer', 4, 10]);
    const ctx = ctxOf(s);
    def.resolve!({ ctx, unit: s.units[kreth.id]!, roll: 10 });
    const frame = s.stack.at(-1)!;
    expect(frame).toMatchObject({ t: 'packChoice', key: 'omens', max: 2 });
    const ids = frame.t === 'packChoice' ? frame.options.map((o) => o.id) : [];
    expect(ids).toEqual(
      expect.arrayContaining([`exile:${kroak.id}`, `wings:${sisters.id}`, `futile:${kroak.id}`]),
    );
    s.stack.pop();
    expect(() =>
      EXT.onChoice!(ctx, frame as never, [`wings:${sisters.id}`, `wings:${kreth.id}`]),
    ).toThrow();
    const power = remainingPowerLevel(scenario, s.units[kroak.id]!);
    EXT.onChoice!(ctx, frame as never, [`exile:${kroak.id}`, `wings:${sisters.id}`]);
    expect(remainingPowerLevel(scenario, s.units[kroak.id]!)).toBe(power - 1);
    expect(s.units[sisters.id]!.moved).toBe('run');
    expect(s.stack.at(-1)).toMatchObject({ t: 'place', reason: 'normal', unit: sisters.id });
    // Prophecy of Exile ends at the start of Krethusa's next turn.
    expect(st(s).exiled).toEqual([kroak.id]);
    EXT.startOfTurn!(ctx, 0);
    expect(remainingPowerLevel(scenario, s.units[kroak.id]!)).toBe(power);
  });

  it(`Prophecy of Futile Endeavours (${FUTILE_ENDEAVOURS_ID}): the unit's attacks score no critical hits`, () => {
    const { fresh, named, scenario, ctxOf } = setup();
    const s = fresh();
    const kreth = named(s, 'Krethusa the Croneseer');
    const kroak = named(s, 'Lord Kroak');
    keepOnly(s, [kreth.id, kroak.id]);
    placeUnit(scenario, s, kreth.id, 20, 22);
    placeUnit(scenario, s, kroak.id, 26, 22);
    Object.assign(s, { phase: 'hero', active: 0 });
    const ctx = ctxOf(s);
    const sit = {
      attacker: s.units[kroak.id]!,
      target: s.units[kreth.id]!,
      weapon: weapon(),
      mode: 'fight' as const,
    };
    expect(critOnOf(scenario, s, sit)).toBe(6);
    getAbility(OMENS_OF_DOOM_ID)!.resolve!({ ctx, unit: s.units[kreth.id]!, roll: 5 });
    const frame = s.stack.pop()!;
    EXT.onChoice!(ctx, frame as never, [`futile:${kroak.id}`]);
    expect(critOnOf(scenario, s, { ...sit, attacker: s.units[kroak.id]! })).toBe(7);
  });
});
