import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD } from '../../data/lists.js';
import { getAbility, setUpExcluded, unitGrants } from '../../engine/abilities/effects.js';
import { findSummonPlacement } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { unitFootprints } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { placeOfPowerReplacements } from '../../engine/terrain.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import {
  AURA_OF_AGONY_ID,
  AVATAR_WARSCROLL,
  BORN_OF_SLAUGHTER_ID,
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DOK_PACK_ID,
  MURDER_MANIFESTED_ID,
  REFLECTED_AGONY_ID,
} from './daughtersOfKhaine.js';

/** Coven of Blood with both Bloodwrack Shrines, and Murder Manifested on the Hag Queen. */
const LIST: ArmyList = {
  ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  id: 'dok-dk13b',
  units: [
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units.map((u) =>
      u.name === 'Hag Queen' ? { ...u, enhancements: ['Murder Manifested'] } : u,
    ),
    { name: 'Bloodwrack Shrine', regiment: 3 },
    { name: 'Bloodwrack Shrine (Scourge of Ghyran)', regiment: 4 },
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

describe('The Avatar of Khaine set up, and the Bloodwrack Shrines zones (DK13b)', () => {
  it(`Born of Slaughter (${BORN_OF_SLAUGHTER_ID}): a summon of the Avatar while there are fewer Avatars than Shrines`, () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const shrine = named(s, 'Bloodwrack Shrine');
    const saurus = named(s, 'Saurus Warriors');
    keepOnly(s, [shrine.id, saurus.id]);
    placeUnit(scenario, s, shrine.id, 20, 22);
    placeUnit(scenario, s, saurus.id, 50, 22);
    const def = getAbility(BORN_OF_SLAUGHTER_ID)!;
    expect([def.kind, def.castingValue, def.summonWarscrollId]).toEqual([
      'summon',
      6,
      AVATAR_WARSCROLL,
    ]);
    expect(scenario.profiles[AVATAR_WARSCROLL]?.name).toBe('Avatar of Khaine');
    expect(def.canUse!(scenario, s, shrine)).toBe(true);
    const spot = findSummonPlacement(scenario, s, shrine, AVATAR_WARSCROLL, 12, 9);
    expect(spot).not.toBeNull();
    s.units['m:0:avatar'] = {
      ...shrine,
      id: 'm:0:avatar',
      profileId: AVATAR_WARSCROLL,
      name: 'Avatar of Khaine',
      isManifestation: true,
      models: [{ x: spot!.x, y: spot!.y, rot: 0, alive: true }],
    };
    s.unitOrder.push('m:0:avatar');
    expect(def.canUse!(scenario, s, shrine)).toBe(false);
  });

  it(`Murder Manifested (${MURDER_MANIFESTED_ID}): in place of a boon, D3 mortal damage on a 1, the Avatar on a 2+`, () => {
    const { fresh, named, scenario, ctxOf } = setup();
    const s0 = fresh();
    const hag = named(s0, 'Hag Queen');
    const saurus = named(s0, 'Saurus Warriors');
    keepOnly(s0, [hag.id, saurus.id]);
    placeUnit(scenario, s0, hag.id, 20, 22);
    placeUnit(scenario, s0, saurus.id, 50, 22);
    expect(placeOfPowerReplacements(scenario, s0, hag).map((r) => r.id)).toEqual([
      MURDER_MANIFESTED_ID,
    ]);
    const resolve = getAbility(MURDER_MANIFESTED_ID)!.placeOfPowerReplacement!.resolve;
    let seen = 0;
    for (let rng = 1; rng < 100 && seen !== 3; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      resolve(ctxOf(s, events), s.units[hag.id]!);
      const roll = events.find((e) => e.t === 'roll' && e.label === 'Murder Manifested');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const avatar = Object.values(s.units).find((u) => u.profileId === AVATAR_WARSCROLL);
      if (die === 1) {
        expect(avatar).toBeUndefined();
        expect(events.some((e) => e.t === 'damage' && e.source === 'Murder Manifested')).toBe(true);
        seen |= 1;
      } else {
        expect(avatar?.summonedBy).toBe(hag.id);
        expect(s.stack.at(-1)).toMatchObject({ t: 'place', reason: 'summon', unit: avatar!.id });
        expect(placeOfPowerReplacements(scenario, s, s.units[hag.id]!)).toEqual([]);
        seen |= 2;
      }
    }
    expect(seen).toBe(3);
  });

  it(`Aura of Agony (${AURA_OF_AGONY_ID}): no enemy manifestation set up within 12", Ward (4+) against magic mortal damage`, () => {
    const { fresh, named, scenario, ctxOf } = setup();
    const s0 = fresh();
    const shrine = named(s0, 'Bloodwrack Shrine');
    const saurus = named(s0, 'Saurus Warriors');
    keepOnly(s0, [shrine.id, saurus.id]);
    placeUnit(scenario, s0, shrine.id, 20, 22);
    placeUnit(scenario, s0, saurus.id, 50, 22);
    Object.assign(s0, { phase: 'hero', active: 0 });
    const d = { kind: 'main', player: 0, phase: 'hero' } as const;
    expect(
      EXT.unitOptions!(scenario, s0, shrine, d).some(
        (o) => o.t === 'ability' && o.abilityId === AURA_OF_AGONY_ID,
      ),
    ).toBe(true);
    EXT.useAbility!(ctxOf(s0), { t: 'ability', unit: shrine.id, abilityId: AURA_OF_AGONY_ID });
    expect(
      EXT.unitOptions!(scenario, s0, shrine, d).some(
        (o) => o.t === 'ability' && o.abilityId === AURA_OF_AGONY_ID,
      ),
    ).toBe(false);
    expect(unitGrants(scenario, s0, shrine)).toMatchObject({
      setUpExclusion: { range: 12, units: false },
      magicWard: 4,
    });
    const near = { ...unitFootprints(scenario, saurus)[0]!, cx: 30, cy: 22 };
    expect(setUpExcluded(scenario, s0, 1, true, near)).toBe(true);
    expect(setUpExcluded(scenario, s0, 1, false, near)).toBe(false);
    expect(setUpExcluded(scenario, s0, 1, true, { ...near, cx: 45 })).toBe(false);
    // Ward (4+) against a spell's mortal damage; the Shrine's own Ward (6+) otherwise.
    const spell = scenario.armies[1].spellLore!.abilities[0]!.name;
    for (const [source, ward] of [
      [spell, 4],
      ['Retreat', 6],
    ] as const) {
      const s = editable(s0);
      const events: GameEvent[] = [];
      const res = inflictMortalDamage(ctxOf(s, events), s.units[shrine.id]!, 6, source, {
        immediate: true,
      });
      const dice = events.find((e) => e.t === 'roll' && e.label === 'Ward');
      const rolled = dice?.t === 'roll' ? dice.dice : [];
      expect(res.taken).toBe(rolled.filter((x) => x < ward).length);
    }
  });

  it(`Reflected Agony (${REFLECTED_AGONY_ID}): casting value 5, no enemy unit or manifestation set up within 12"`, () => {
    const { fresh, named, scenario, ctxOf } = setup();
    const s = fresh();
    const shrine = named(s, 'Bloodwrack Shrine (Scourge of Ghyran)');
    const saurus = named(s, 'Saurus Warriors');
    keepOnly(s, [shrine.id, saurus.id]);
    placeUnit(scenario, s, shrine.id, 20, 22);
    placeUnit(scenario, s, saurus.id, 50, 22);
    const def = getAbility(REFLECTED_AGONY_ID)!;
    expect([def.kind, def.castingValue]).toEqual(['spell', 5]);
    const near = { ...unitFootprints(scenario, saurus)[0]!, cx: 30, cy: 22 };
    expect(setUpExcluded(scenario, s, 1, false, near)).toBe(false);
    def.resolve!({ ctx: ctxOf(s), unit: shrine, roll: 8 } as never);
    expect(setUpExcluded(scenario, s, 1, false, near)).toBe(true);
    expect(setUpExcluded(scenario, s, 1, true, near)).toBe(true);
    expect(setUpExcluded(scenario, s, 0, false, near)).toBe(false);
    expect(s.effects!.find((e) => e.id === REFLECTED_AGONY_ID)?.expires).toBe('startOfNextTurn');
  });
});
