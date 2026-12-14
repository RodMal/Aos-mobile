import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD } from '../../data/lists.js';
import { getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { commandBlocker } from '../../engine/eligibility.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import {
  BLOOD_RITUAL_ID,
  CRONESEER_SOG_ID,
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DOK_PACK_ID,
  edgeReplacementPlacement,
  GIFT_EDGE,
  GIFT_OF_FORESIGHT_ID,
} from './daughtersOfKhaine.js';

const LIST: ArmyList = {
  ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  id: 'dok-dk14b',
  units: [
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units,
    { name: 'Krethusa the Croneseer (Scourge of Ghyran)', regiment: 1 },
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
  return { scenario, engine, fresh, ctxOf, named };
}

const KRETHUSA = 'Krethusa the Croneseer (Scourge of Ghyran)';

describe('Krethusa the Croneseer, Scourge of Ghyran (DK14b)', () => {
  it(`Gift of Foresight (${GIFT_OF_FORESIGHT_ID}): 1 CP, half the models back wholly within 9" of an edge`, () => {
    const { fresh, named, scenario, engine } = setup();
    const s = fresh();
    const kreth = named(s, KRETHUSA);
    const sisters = named(s, 'Blood Hags');
    const saurus = named(s, 'Saurus Warriors');
    keepOnly(s, [kreth.id, sisters.id, saurus.id]);
    placeUnit(scenario, s, kreth.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 26, 22);
    placeUnit(scenario, s, saurus.id, 40, 22);
    Object.assign(s, { phase: 'movement', active: 0, stack: [] });
    s.players[0].cp = 2;
    const d = { kind: 'main', player: 0, phase: 'movement' } as const;
    const offer = () =>
      EXT.unitOptions!(scenario, s, s.units[kreth.id]!, d).find(
        (o): o is Extract<typeof o, { t: 'ability' }> =>
          o.t === 'ability' && o.abilityId === GIFT_OF_FORESIGHT_ID,
      );
    // keepOnly removes the rest of the army, so other destroyed units may be offered too.
    expect(offer()?.targets ?? []).not.toContain(sisters.id);
    const total = s.units[sisters.id]!.models.length;
    s.units[sisters.id]!.status = 'destroyed';
    s.units[sisters.id]!.models.forEach((m) => (m.alive = false));
    expect(offer()?.targets).toContain(sisters.id);
    const next = engine.apply(s, {
      t: 'ability',
      unit: kreth.id,
      abilityId: GIFT_OF_FORESIGHT_ID,
      target: sisters.id,
    }).state;
    expect(next.players[0].cp).toBe(1);
    expect(next.units[sisters.id]!.models.filter((m) => m.alive)).toHaveLength(
      Math.ceil(total / 2),
    );
    const top = next.stack.at(-1)!;
    expect(top).toMatchObject({
      t: 'place',
      reason: 'replacement',
      replacement: { edge: GIFT_EDGE },
    });
    const spot = edgeReplacementPlacement(engine, next, next.units[sisters.id]!, GIFT_EDGE);
    expect(spot).not.toBeNull();
    const placed = engine.apply(next, { t: 'place', placement: spot! }).state;
    expect(placed.units[sisters.id]!.status).toBe('battlefield');
    // Once per battle.
    const again = editable(placed);
    again.stack = [];
    again.players[0].cp = 2;
    again.units[sisters.id]!.status = 'destroyed';
    again.units[sisters.id]!.replaced = false;
    expect(
      EXT.unitOptions!(scenario, again, again.units[kreth.id]!, d).some(
        (o) => o.t === 'ability' && o.abilityId === GIFT_OF_FORESIGHT_ID,
      ),
    ).toBe(false);
  });

  it(`Blood Ritual (${BLOOD_RITUAL_ID}): one prophecy, or all three on 9+`, () => {
    const { fresh, named, scenario, ctxOf } = setup();
    const s = fresh();
    const kreth = named(s, KRETHUSA);
    const sisters = named(s, 'Blood Hags');
    const basti = named(s, 'Bastiladon with Ark of Sotek');
    keepOnly(s, [kreth.id, sisters.id, basti.id]);
    placeUnit(scenario, s, kreth.id, 14, 22);
    placeUnit(scenario, s, sisters.id, 20, 22);
    placeUnit(scenario, s, basti.id, 20, 22);
    Object.assign(s, { phase: 'hero', active: 0 });
    // Set the Bastiladon just beside the sisters, in combat.
    const sb = s.units[sisters.id]!.models.filter((m) => m.alive);
    const maxX = Math.max(...sb.map((m) => m.x));
    s.units[basti.id]!.models.forEach((m) => Object.assign(m, { x: maxX + 4, y: 22 }));
    const def = getAbility(BLOOD_RITUAL_ID)!;
    expect([def.kind, def.chantingValue, def.highChantThreshold]).toEqual(['prayer', 3, 9]);
    const ark = profileOf(scenario, basti).weapons.find((w) => w.name === 'Ark of Sotek')!;
    expect(usedWeapon(scenario, s, s.units[basti.id]!, ark).abilities).toHaveLength(2);
    const ctx = ctxOf(s);
    def.resolve!({ ctx, unit: s.units[kreth.id]!, target: s.units[sisters.id]!, roll: 5 });
    const frame = s.stack.pop()!;
    expect(frame).toMatchObject({ t: 'packChoice', key: 'bloodRitual', max: 1 });
    EXT.onChoice!(ctx, frame as never, ['tyranny']);
    expect(commandBlocker(scenario, s, 1, 'allOutAttack', s.units[basti.id]!)).toMatch(
      /cannot use commands/,
    );
    expect(usedWeapon(scenario, s, s.units[basti.id]!, ark).abilities).toHaveLength(2);
    s.effects = [];
    def.resolve!({ ctx, unit: s.units[kreth.id]!, target: s.units[sisters.id]!, roll: 9 });
    expect(s.stack.at(-1)?.t).not.toBe('packChoice');
    expect(usedWeapon(scenario, s, s.units[basti.id]!, ark).abilities).toEqual([
      { t: 'companion' },
    ]);
    expect(unitGrants(scenario, s, s.units[sisters.id]!).combatWardPenalty).toBe(1);
    expect(unitGrants(scenario, s, s.units[kreth.id]!).combatWardPenalty).toBeUndefined();
  });

  it(`The Croneseer (${CRONESEER_SOG_ID}): D3 ritual points at the start of the enemy hero phase`, () => {
    const { fresh, named, scenario, ctxOf } = setup();
    const s = fresh();
    const kreth = named(s, KRETHUSA);
    keepOnly(s, [kreth.id]);
    placeUnit(scenario, s, kreth.id, 14, 22);
    Object.assign(s, { phase: 'hero', active: 0 });
    EXT.startOfPhase!(ctxOf(s), 0);
    expect(s.units[kreth.id]!.ritualPoints ?? 0).toBe(0);
    Object.assign(s, { active: 1 });
    EXT.startOfPhase!(ctxOf(s), 0);
    expect(s.units[kreth.id]!.ritualPoints).toBeGreaterThanOrEqual(1);
    expect(s.units[kreth.id]!.ritualPoints).toBeLessThanOrEqual(3);
  });
});
