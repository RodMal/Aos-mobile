import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD } from '../../data/lists.js';
import {
  controlScoreCap,
  abilityAttackModifiers,
  getAbility,
  rerollsFailedHits,
  unitGrants,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import {
  AGONISING_SPASMS_ID,
  CONSECRATED_REVULSION_ID,
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DOK_PACK_ID,
  ICON_OF_SLAUGHTER_ID,
  LORD_OF_MURDER_ID,
  ROARING_IDOL_ID,
  WRACKING_GAZE_ID,
  WRATH_OF_KHAINE_ID,
  WRATHFUL_REPULSION_ID,
} from './daughtersOfKhaine.js';

/** The Coven of Blood list with the two cauldrons and the two Bloodwrack Shrines added. */
const LIST: ArmyList = {
  ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  id: 'dok-dk13',
  units: [
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units,
    { name: 'Slaughter Queen on Cauldron of Blood', regiment: 3 },
    { name: 'Hag Queen on Cauldron of Blood', regiment: 4 },
    { name: 'Bloodwrack Shrine', regiment: 5 },
    { name: 'Bloodwrack Shrine (Scourge of Ghyran)', regiment: 6 },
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

describe('The cauldrons, the Bloodwrack Shrines and the Avatar of Khaine (DK13)', () => {
  it(`Consecrated Revulsion (${CONSECRATED_REVULSION_ID}): +1 save for Infantry wholly within 12"`, () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const cauldron = named(s, 'Slaughter Queen on Cauldron of Blood');
    const sisters = named(s, 'Blood Sisters');
    const krox = named(s, 'Kroxigor');
    keepOnly(s, [cauldron.id, sisters.id, krox.id]);
    placeUnit(scenario, s, cauldron.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 24, 22);
    placeUnit(scenario, s, krox.id, 40, 22);
    const saves = () =>
      abilityAttackModifiers(scenario, s, {
        mode: 'fight',
        attacker: krox,
        target: sisters,
      } as never)
        .filter((m) => m.source === 'Consecrated Revulsion')
        .map((m) => [m.stat, m.value]);
    expect(saves()).toEqual([['save', 1]]);
    placeUnit(scenario, s, sisters.id, 40, 40);
    expect(saves()).toEqual([]);
  });

  it(`Icon of Slaughter (${ICON_OF_SLAUGHTER_ID}): 3 more rally rolls, and D3 rally points with a Hag Queen on Cauldron of Blood`, () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const cauldron = named(s, 'Slaughter Queen on Cauldron of Blood');
    const hag = named(s, 'Hag Queen on Cauldron of Blood');
    const sisters = named(s, 'Blood Sisters');
    keepOnly(s, [cauldron.id, hag.id, sisters.id]);
    placeUnit(scenario, s, cauldron.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 24, 22);
    placeUnit(scenario, s, hag.id, 50, 40);
    expect(unitGrants(scenario, s, sisters)).toMatchObject({
      extraRallyRolls: 3,
      rallyPointsD3: true,
    });
    hag.status = 'destroyed';
    const alone = unitGrants(scenario, s, sisters);
    expect([alone.extraRallyRolls, alone.rallyPointsD3]).toEqual([3, undefined]);
    placeUnit(scenario, s, sisters.id, 50, 22);
    expect(unitGrants(scenario, s, sisters).extraRallyRolls).toBeUndefined();
  });

  it(`Wrathful Repulsion (${WRATHFUL_REPULSION_ID}): Ward (5+) for units in combat with a charging enemy, two with a Slaughter Queen on Cauldron`, () => {
    const { fresh, named, scenario, ctxOf } = setup();
    const s = fresh();
    const hag = named(s, 'Hag Queen on Cauldron of Blood');
    const cauldron = named(s, 'Slaughter Queen on Cauldron of Blood');
    const sisters = named(s, 'Blood Sisters');
    const krox = named(s, 'Kroxigor');
    keepOnly(s, [hag.id, cauldron.id, sisters.id, krox.id]);
    placeUnit(scenario, s, hag.id, 14, 22);
    placeUnit(scenario, s, sisters.id, 20, 22);
    const edge = Math.max(...sisters.models.map((m) => m.x));
    placeUnit(scenario, s, krox.id, edge + 2, 22);
    placeUnit(scenario, s, cauldron.id, 50, 40);
    Object.assign(s, { phase: 'charge', active: 1, stack: [] });
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(s.stack.some((f) => f.t === 'packChoice')).toBe(false);
    krox.charged = true;
    EXT.afterActionChoices!(ctxOf(s), 0);
    const frame = s.stack.at(-1)!;
    expect(frame).toMatchObject({ t: 'packChoice', key: 'repulsion', max: 2 });
    // Not asked twice for the same charge.
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(s.stack.filter((f) => f.t === 'packChoice')).toHaveLength(1);
    s.stack.pop();
    EXT.onChoice!(ctxOf(s), frame as never, [sisters.id]);
    expect(unitGrants(scenario, s, sisters).ward).toBe(5);
    expect(s.effects!.find((e) => e.id === WRATHFUL_REPULSION_ID)?.expires).toBe('turn');
  });

  it(`Roaring Idol (${ROARING_IDOL_ID}): on a 3+ a friendly manifestation cannot be banished`, () => {
    const { fresh, named, scenario, ctxOf } = setup();
    const s0 = fresh();
    const hag = named(s0, 'Hag Queen on Cauldron of Blood');
    const idol = named(s0, 'Khinerai Lifetakers');
    keepOnly(s0, [hag.id, idol.id]);
    idol.isManifestation = true;
    placeUnit(scenario, s0, hag.id, 20, 22);
    placeUnit(scenario, s0, idol.id, 26, 22);
    Object.assign(s0, { phase: 'hero', active: 0 });
    const options = EXT.unitOptions!(scenario, s0, hag, { kind: 'main', player: 0, phase: 'hero' });
    expect(options.find((o) => o.t === 'ability' && o.abilityId === ROARING_IDOL_ID)).toMatchObject(
      {
        targets: [idol.id],
      },
    );
    let seen = 0;
    for (let rng = 1; rng < 100 && seen !== 3; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      EXT.useAbility!(ctxOf(s, events), {
        t: 'ability',
        unit: hag.id,
        abilityId: ROARING_IDOL_ID,
        target: idol.id,
      });
      const roll = events.find((e) => e.t === 'roll' && e.label === 'Roaring Idol');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const safe = unitGrants(scenario, s, s.units[idol.id]!).cannotBeBanished ?? false;
      expect(safe).toBe(die >= 3);
      seen |= die >= 3 ? 1 : 2;
    }
    expect(seen).toBe(3);
  });

  it(`Wrath of Khaine (${WRATH_OF_KHAINE_ID}): +1 Attack per blessing used, up to 3; Lord of Murder Incarnate (${LORD_OF_MURDER_ID}) adds nothing new`, () => {
    expect(getAbility(LORD_OF_MURDER_ID)?.bsdata).toBe(true);
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const unit = named(s, 'Blood Sisters');
    const weapon = profileOf(scenario, unit).weapons.find((w) => w.kind === 'melee')!;
    const wrath = getAbility(WRATH_OF_KHAINE_ID)!.weaponFor!;
    const st = s.players[0].ext![DOK_PACK_ID] as { blessingsUsed: number };
    st.blessingsUsed = 0;
    expect(wrath(unit, weapon, scenario, s).attacks).toEqual(weapon.attacks);
    st.blessingsUsed = 2;
    expect(wrath(unit, weapon, scenario, s).attacks.plus).toBe(weapon.attacks.plus + 2);
    st.blessingsUsed = 5;
    expect(wrath(unit, weapon, scenario, s).attacks.plus).toBe(weapon.attacks.plus + 3);
  });

  it(`Agonising Spasms (${AGONISING_SPASMS_ID}): after slaying models of one shot unit, on a 3+ its control score is at most 1`, () => {
    const { fresh, named, ctxOf } = setup();
    const s0 = fresh();
    const shrine = named(s0, 'Bloodwrack Shrine');
    const saurus = named(s0, 'Saurus Warriors');
    const shot = {
      t: 'attacks',
      attacker: shrine.id,
      target: saurus.id,
      mode: 'shoot',
    } as GameEvent;
    const slain = { t: 'damage', unit: saurus.id, amount: 2, slain: 1, source: '' } as GameEvent;
    const none: GameEvent[] = [shot];
    EXT.afterAction!(ctxOf(editable(s0), none), 0);
    expect(none.some((e) => e.t === 'roll')).toBe(false);
    let seen = 0;
    for (let rng = 1; rng < 100 && seen !== 3; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [shot, slain];
      EXT.afterAction!(ctxOf(s, events), 0);
      const roll = events.find((e) => e.t === 'roll' && e.label === 'Agonising Spasms');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      expect(controlScoreCap(s, s.units[saurus.id]!)).toBe(die >= 3 ? 1 : Infinity);
      seen |= die >= 3 ? 1 : 2;
    }
    expect(seen).toBe(3);
  });

  it(`Wracking Gaze (${WRACKING_GAZE_ID}): a roll up to the target's Health re-rolls failed hits on it this phase`, () => {
    const { fresh, named, scenario, ctxOf } = setup();
    const s0 = fresh();
    const shrine = named(s0, 'Bloodwrack Shrine (Scourge of Ghyran)');
    const krox = named(s0, 'Kroxigor');
    const saurus = named(s0, 'Saurus Warriors');
    keepOnly(s0, [shrine.id, krox.id, saurus.id]);
    placeUnit(scenario, s0, shrine.id, 20, 22);
    placeUnit(scenario, s0, krox.id, 30, 22);
    placeUnit(scenario, s0, saurus.id, 30, 34);
    Object.assign(s0, { phase: 'shooting', active: 0 });
    const health = profileOf(scenario, saurus).health;
    let seen = 0;
    for (let rng = 1; rng < 100 && seen !== 3; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      EXT.useAbility!(ctxOf(s, events), {
        t: 'ability',
        unit: shrine.id,
        abilityId: WRACKING_GAZE_ID,
        target: saurus.id,
      });
      const roll = events.find((e) => e.t === 'roll' && e.label === 'Wracking Gaze');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const me = s.units[shrine.id]!;
      expect(rerollsFailedHits(s, me, s.units[saurus.id]!)).toBe(die <= health);
      expect(rerollsFailedHits(s, me, s.units[krox.id]!)).toBe(false);
      // Once per turn for the army.
      const again = EXT.unitOptions!(scenario, s, me, {
        kind: 'main',
        player: 0,
        phase: 'shooting',
      });
      expect(again.some((o) => o.t === 'ability' && o.abilityId === WRACKING_GAZE_ID)).toBe(false);
      seen |= die <= health ? 1 : 2;
    }
    expect(seen).toBe(3);
  });
});
