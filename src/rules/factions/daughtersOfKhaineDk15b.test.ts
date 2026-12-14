import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD } from '../../data/lists.js';
import { hasEffectiveKeyword } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { npcDeployPlacement } from '../../engine/deployment.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { HIDDEN_AGENT_ID } from '../../engine/reserve.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { Action, GameEvent } from '../../engine/types.js';
import {
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DOK_PACK_ID,
  shadowsPlacement,
  STRIKE_FROM_SHADOWS_ID,
} from './daughtersOfKhaine.js';

const LIST: ArmyList = {
  ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  id: 'dok-dk15b',
  units: [
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units,
    { name: 'Maleneth Witchblade', regiment: 1 },
  ],
};

const scenario = createScenario([LIST, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const named = (s: GameState, name: string) => Object.values(s.units).find((u) => u.name === name)!;
const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});

describe('Maleneth Witchblade in hiding (DK15b)', () => {
  it(`Hidden Agent (${HIDDEN_AGENT_ID}): set up in reserve in hiding instead of deploying`, () => {
    let s = engine.newGame(3, { deploy: true });
    let offered = false;
    for (let i = 0; i < 200; i++) {
      const d = engine.decision(s);
      if (!d || d.kind !== 'place' || d.reason !== 'deploy') break;
      const unit = s.units[d.unit]!;
      let action: Action;
      if (unit.name === 'Maleneth Witchblade') {
        expect(d).toMatchObject({ canAmbush: true, ambushAbilityId: HIDDEN_AGENT_ID });
        offered = true;
        action = { t: 'ability', unit: d.unit, abilityId: HIDDEN_AGENT_ID };
      } else {
        if (unit.owner === 0) expect(d.canAmbush ?? false).toBe(false);
        action = { t: 'place', placement: npcDeployPlacement(scenario, s, unit)! };
      }
      s = engine.apply(s, action).state;
    }
    expect(offered).toBe(true);
    const maleneth = named(s, 'Maleneth Witchblade');
    expect(maleneth).toMatchObject({ status: 'reserve', inAmbush: true });
  });

  it(`Strike from the Shadows (${STRIKE_FROM_SHADOWS_ID}): 3+ sets her up in combat with Strike-first; a fail passes next time`, () => {
    let success = false;
    let failed = false;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const s = editable(startGame(engine, seed));
      Object.assign(s.players[0].ext![DOK_PACK_ID]!, { anointed: [], blessings: [], loyal: [] });
      const mal = named(s, 'Maleneth Witchblade');
      const hags = named(s, 'Blood Hags');
      const krox = named(s, 'Kroxigor');
      keepOnly(s, [mal.id, hags.id, krox.id]);
      placeUnit(scenario, s, hags.id, 20, 22);
      const edge = Math.max(...s.units[hags.id]!.models.map((m) => m.x));
      placeUnit(scenario, s, krox.id, edge + 2, 22);
      Object.assign(s.units[mal.id]!, { status: 'reserve', inAmbush: true });
      s.phase = 'combat';
      s.stack = [];
      const option = EXT.startOfCombatOptions!(scenario, s, 0).find(
        (o) => o.ability === 'pack' && o.abilityId === STRIKE_FROM_SHADOWS_ID,
      );
      expect(option?.targets).toEqual([hags.id]);
      const events: GameEvent[] = [];
      EXT.useAbility!(ctxOf(s, events), {
        t: 'ability',
        unit: mal.id,
        abilityId: STRIKE_FROM_SHADOWS_ID,
        target: hags.id,
      });
      const roll = events.find((e) => e.t === 'roll');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      if (die >= 3) {
        success = true;
        expect(s.stack.at(-1)).toMatchObject({
          t: 'place',
          reason: 'relocate',
          relocate: { kind: 'shadows', target: hags.id },
        });
        const p = shadowsPlacement(engine, s, s.units[mal.id]!, hags.id);
        expect(p).not.toBeNull();
        // Too far from the enemy: not in combat.
        const far = { ...p!, models: p!.models.map((m) => ({ ...m, x: m.x - 8 })) };
        expect(engine.checkPlacement(s, far).length).toBeGreaterThan(0);
        const after = engine.apply(s, { t: 'place', placement: p! }).state;
        expect(after.units[mal.id]!.status).toBe('battlefield');
        expect(hasEffectiveKeyword(scenario, after, after.units[mal.id]!, 'STRIKE-FIRST')).toBe(
          true,
        );
      } else {
        failed = true;
        expect(s.units[mal.id]!.status).toBe('reserve');
        // Used this phase; the next use passes without a roll.
        expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
        s.units[mal.id]!.abilitiesUsed = [];
        const next: GameEvent[] = [];
        EXT.useAbility!(ctxOf(s, next), {
          t: 'ability',
          unit: mal.id,
          abilityId: STRIKE_FROM_SHADOWS_ID,
          target: hags.id,
        });
        expect(next.some((e) => e.t === 'roll')).toBe(false);
        expect(s.stack.at(-1)).toMatchObject({ t: 'place', relocate: { kind: 'shadows' } });
      }
    }
    expect(success && failed).toBe(true);
  });
});
