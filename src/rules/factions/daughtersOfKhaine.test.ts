import { describe, expect, it } from 'vitest';
import {
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../data/lists.js';
import { canCharge } from '../../engine/eligibility.js';
import {
  abilityWeapon,
  castOrChantRerollOf,
  controlOf,
  critOnOf,
  getAbility,
  healingPrevented,
  unitGrants,
} from '../../engine/abilities/effects.js';
import {
  createEngine,
  createScenario,
  type GameState,
  type UnitState,
} from '../../engine/index.js';
import type { Ctx } from '../../engine/ctx.js';
import { chargePlacement } from '../../ai/placement.js';
import { mayShoot, usedWeapon, weaponMods } from '../../engine/combat.js';
import { isModelVisibleToModel, isUnitVisible } from '../../engine/terrain.js';
import { WYLDWOOD_REVENANTS_ID } from '../../engine/abilities/sylvaneth.js';
import { RngCursor } from '../../engine/rng.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  skipWindows,
  startGame,
} from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import { profileOf, unitDistance } from '../../engine/query.js';
import { allocateDamage } from '../../engine/damage.js';
import { addEffect, manifestationUnitId } from '../../engine/abilities/index.js';
import {
  DAUGHTERS_OF_KHAINE_NPC,
  ANOINTED_RITUALIST_ID,
  BLESSINGS_OF_KHAINE_ID,
  BLOODY_SUCCESSION_ID,
  BLOOD_RITES_ID,
  BREATH_OF_KHAINE_ID,
  CALL_TO_MURDER_ID,
  IN_DARK_COMMUNION_ID,
  STRIDENT_WAR_CRY_ID,
  DIVINE_MATRIARCH_ID,
  FANATICAL_BLADEMASTER_ID,
  SHADOW_QUEEN_BATTLE_DAMAGED_ID,
  SURGE_OF_HATRED_ID,
  COILS_OF_THE_SHADOW_ID,
  CROWN_OF_SERPENTS_ID,
  IRON_HEART_ID,
  TWO_BODIES_ID,
  PARAGON_OF_SLAUGHTER_ID,
  WITCHBREW_ID,
  WICKED_WARDENS_ID,
  CRYSTAL_TOUCH_ID,
  SHADOW_LEAP_ID,
  FIRE_AND_FLIGHT_ID,
  FIGHT_AND_FLIGHT_ID,
  CATECHISMS_ID,
  CRIMSON_OFFERINGS_ID,
  HAND_OF_KHAINE_ID,
  STEED_OF_SHADOWS_ID,
  MINDRAZOR_ID,
  BLACK_HORROR_ID,
  COVENANT_ID,
  CATECHISM_OF_MURDER_ID,
  DANCE_OF_DOOM_ID,
  blackHorrorFits,
  SUMMON_BLADEWIND_ID,
  SUMMON_VIPER_ID,
  SUMMON_HEART_ID,
  UNNATURAL_EDGE_ID,
  CRUSHING_COILS_ID,
  BIND_AND_BITE_ID,
  LOCUS_ID,
  wardensActive,
  nearReplacementPlacement,
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DOK_PACK_ID,
  activeBlessings,
  bloodRitesThisTurn,
  destroyedAnointed,
  isAnointed,
  isConstricted,
} from './daughtersOfKhaine.js';

/**
 * The Coven of Blood list, plus the Khainite Shadowstalkers it fielded until the 2026 data costed
 * them 130 (the list now takes the Scourge of Aqshy ones), for the Shadow Leap tests, and the
 * Khinerai Lifetakers it dropped for the December 2026 points, for the Fire and Flight tests.
 */
const COVEN: ArmyList = {
  ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  units: [
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units,
    { name: 'Khainite Shadowstalkers', regiment: 1 },
    { name: 'Khinerai Lifetakers', regiment: 0 },
  ],
};
const scenario = createScenario([COVEN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const named = (s: GameState, name: string) => Object.values(s.units).find((u) => u.name === name)!;
const dok = (s: GameState) => s.players[0].ext![DOK_PACK_ID]!;
const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});
const destroyed = (u: UnitState): GameEvent => {
  u.status = 'destroyed';
  for (const m of u.models) m.alive = false;
  return { t: 'damage', unit: u.id, amount: 0, slain: 1, destroyed: true, source: 'test' };
};
const attacks = (attacker: UnitState, target: UnitState, mode: 'fight' | 'shoot'): GameEvent => ({
  t: 'attacks',
  attacker: attacker.id,
  target: target.id,
  weapon: 'w',
  mode,
  attacks: 1,
  hits: 1,
  crits: 0,
  wounds: 1,
  unsaved: 1,
  mortal: 0,
  damage: 1,
  warded: 0,
  dice: { hit: [], wound: [], save: [], ward: [] },
});
/** A game on its first main decision with nothing anointed and no blessing. */
function fresh(seed = 1): GameState {
  const s = editable(startGame(engine, seed));
  Object.assign(dok(s), { anointed: [], blessings: [], rites: 0, rited: [], anointedHit: [] });
  return s;
}

describe(`Anointed Ritualist (${ANOINTED_RITUALIST_ID})`, () => {
  it('is asked at the start of the first battle round for non-Unique heroes, and the pick is anointed', () => {
    let s = engine.newGame(1);
    let asked = false;
    for (let i = 0; i < 20; i++) {
      const d = engine.decision(s)!;
      if (d.kind === 'packChoice' && d.key === 'anointed') {
        asked = true;
        expect(d.player).toBe(0);
        expect(d.options.map((o) => o.label).sort()).toEqual([
          'Hag Queen',
          'High Gladiatrix',
          'Slaughter Queen',
        ]);
        s = engine.apply(s, { t: 'choose', value: named(s, 'High Gladiatrix').id }).state;
        break;
      }
      s = engine.apply(s, engine.defaultAction(s)).state;
    }
    expect(asked).toBe(true);
    expect(isAnointed(s, named(s, 'High Gladiatrix'))).toBe(true);
    expect(isAnointed(s, named(s, 'Hag Queen'))).toBe(false);
  });
});

describe(`Blood Rites (${BLOOD_RITES_ID})`, () => {
  it('counts the five kinds of destruction, one rite per unit destroyed', () => {
    const s = fresh();
    const queen = named(s, 'Slaughter Queen');
    const sisters = named(s, 'Blood Sisters');
    const kroxigor = named(s, 'Kroxigor');
    const warriors = named(s, 'Saurus Warriors');
    const guard = named(s, 'Saurus Guard');
    dok(s).anointed = [queen.id];

    // Struck by an anointed unit's combat attacks earlier in the turn, destroyed later.
    EXT.afterAction!(ctxOf(s, [attacks(queen, kroxigor, 'fight')]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(0);
    EXT.afterAction!(ctxOf(s, [destroyed(kroxigor)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(1);
    // The same unit destroyed again in the turn gives no second rite.
    EXT.afterAction!(ctxOf(s, [{ ...destroyed(kroxigor) }]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(1);

    // An enemy unit destroyed by anyone else's attacks, off any objective: no rite.
    EXT.afterAction!(ctxOf(s, [attacks(sisters, guard, 'shoot'), destroyed(guard)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(1);

    // A Daughters of Khaine unit destroys an enemy unit that contested an objective you do not
    // control this phase.
    dok(s).enemyContest = [warriors.id];
    EXT.afterAction!(ctxOf(s, [attacks(sisters, warriors, 'fight'), destroyed(warriors)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(2);

    // A friendly unit contesting an objective you control.
    dok(s).mineContest = [sisters.id];
    EXT.afterAction!(ctxOf(s, [destroyed(sisters)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(3);

    // A friendly anointed unit.
    EXT.afterAction!(ctxOf(s, [destroyed(queen)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(4);
    expect(destroyedAnointed(s, 0).map((u) => u.id)).toEqual([queen.id]);

    // Any unit within 3" of a Place of Power at the start of the phase.
    const starseer = named(s, 'Skink Starseer');
    dok(s).nearPlace = [starseer.id];
    EXT.afterAction!(ctxOf(s, [destroyed(starseer)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(5);
  });

  it('snapshots units near a Place of Power and starts each turn at 0', () => {
    const s = fresh();
    const spire = scenario.battlefield.terrain.find((t) => t.traits.includes('placeOfPower'))!;
    const xs = spire.polygon.map((p) => p[0]);
    const ys = spire.polygon.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = Math.max(...ys) + 2;
    const sisters = named(s, 'Blood Sisters');
    placeUnit(scenario, s, sisters.id, cx, cy);
    EXT.startOfPhase!(ctxOf(s), 0);
    expect(dok(s).nearPlace).toContain(sisters.id);
    dok(s).rites = 3;
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(0);
  });
});

describe(`Bloody Succession (${BLOODY_SUCCESSION_ID})`, () => {
  it('asks Anointed Ritualist again once an anointed unit is destroyed, while none is on the battlefield', () => {
    const s = fresh();
    const queen = named(s, 'Slaughter Queen');
    dok(s).anointed = [queen.id];
    EXT.afterAction!(ctxOf(s, [destroyed(queen)]), 0);
    s.stack = [];
    EXT.startOfPhase!(ctxOf(s), 0);
    const top = s.stack[s.stack.length - 1];
    expect(top).toMatchObject({ t: 'packChoice', key: 'anointed', player: 0 });
    expect(top?.t === 'packChoice' && top.options.map((o) => o.label).sort()).toEqual([
      'Hag Queen',
      'High Gladiatrix',
    ]);
    const r = engine.apply(s, { t: 'choose', value: named(s, 'Hag Queen').id });
    expect(isAnointed(r.state, named(r.state, 'Hag Queen'))).toBe(true);

    // With an anointed unit still on the battlefield, it is not asked.
    const t = editable(r.state);
    dok(t).succession = true;
    t.stack = [];
    EXT.startOfPhase!(ctxOf(t), 0);
    expect(t.stack).toEqual([]);
  });
});

describe(`Blessings of Khaine (${BLESSINGS_OF_KHAINE_ID})`, () => {
  it('is asked at the end of a turn with a blood rite, and the pick stays active', () => {
    const s = fresh();
    dok(s).rites = 1;
    let t = s;
    for (let i = 0; i < 30; i++) {
      const d = engine.decision(t)!;
      if (d.kind === 'packChoice' && d.key === 'blessing') break;
      t = engine.apply(t, { t: 'pass' }).state;
    }
    const d = engine.decision(t)!;
    expect(d).toMatchObject({ kind: 'packChoice', key: 'blessing', player: 0 });
    expect(t.round).toBe(1);
    expect(d.kind === 'packChoice' && d.options[0]!.id).toBe('hatred');
    t = engine.apply(t, { t: 'choose', value: 'zeal' }).state;
    expect(activeBlessings(t, 0)).toEqual(['zeal']);
  });

  it('is not asked without a blood rite this turn', () => {
    const s = fresh();
    let t = s;
    for (let i = 0; i < 30 && t.turnIndex === 0; i++) {
      const d = engine.decision(t)!;
      expect(d.kind === 'packChoice' && d.key === 'blessing').toBe(false);
      t = engine.apply(t, { t: 'pass' }).state;
    }
  });

  it('gives each blessing its effect to Daughters of Khaine units only', () => {
    const s = fresh();
    const sisters = named(s, 'Blood Sisters');
    const kroxigor = named(s, 'Kroxigor');
    const hunters = named(s, 'Hunters of Huanchi');
    const fight = (a: UnitState, t: UnitState) => ({
      attacker: a,
      target: t,
      weapon: scenarioWeapon(a),
      mode: 'fight' as const,
    });
    const mods = (sit: ReturnType<typeof fight>, mode: 'fight' | 'shoot' = 'fight') =>
      attackModifiers(scenario, s, { ...sit, mode }).filter((m) => m.source.startsWith('Blessing'));
    expect(mods(fight(sisters, kroxigor))).toEqual([]);

    dok(s).blessings = ['ruthlessness', 'hatred', 'shadow'];
    expect(mods(fight(sisters, kroxigor)).map((m) => [m.stat, m.value])).toEqual([
      ['hit', 1],
      ['wound', 1],
    ]);
    // Not for the enemy's attacks, and not for shooting.
    expect(mods(fight(kroxigor, sisters))).toEqual([]);
    expect(mods(fight(sisters, kroxigor), 'shoot')).toEqual([]);
    // Shadow: -1 to hit for shooting attacks that target them.
    expect(mods(fight(hunters, sisters), 'shoot').map((m) => [m.stat, m.value])).toEqual([
      ['hit', -1],
    ]);

    dok(s).blessings = ['haste', 'zeal', 'cruelty', 'clarity'];
    const g = unitGrants(scenario, s, sisters);
    expect(g.moveBonus).toBe(3);
    expect(g.castingBonus).toBe(1);
    expect(g.ward).toBe(6);
    sisters.charged = true;
    expect(unitGrants(scenario, s, sisters).ward).toBe(5);
    expect(unitGrants(scenario, s, kroxigor).moveBonus).toBeUndefined();

    // Cruelty: charge and shoot after a retreat.
    sisters.moved = 'retreat';
    sisters.charged = false;
    expect(mayShoot(sisters, false, unitGrants(scenario, s, sisters).retreatAndShoot)).toBe(true);
    placeUnit(scenario, s, sisters.id, 20, 22);
    placeUnit(scenario, s, kroxigor.id, 34, 22);
    expect(canCharge(scenario, s, sisters)).toBe(true);
    dok(s).blessings = [];
    expect(canCharge(scenario, s, sisters)).toBe(false);
  });
});

function scenarioWeapon(u: UnitState) {
  const p = scenario.profiles[u.profileId]!;
  return p.weapons.find((w) => w.kind === 'melee') ?? p.weapons[0]!;
}

describe(`Call to Murder (${CALL_TO_MURDER_ID})`, () => {
  it('ends an active blessing and makes another active, once per turn in your hero phase', () => {
    const s = fresh();
    const shrine = named(s, 'Shrine of Dark Tribute');
    const option = () =>
      engine
        .unitOptions(s, shrine.id)
        .find((o) => o.t === 'ability' && o.abilityId === CALL_TO_MURDER_ID);
    expect(s.phase).toBe('hero');
    expect(option()).toBeUndefined();
    dok(s).blessings = ['cruelty'];
    expect(option()).toBeDefined();
    let t = engine.apply(s, { t: 'ability', unit: shrine.id, abilityId: CALL_TO_MURDER_ID }).state;
    expect(engine.decision(t)).toMatchObject({ kind: 'packChoice', key: 'murderEnd' });
    t = engine.apply(t, { t: 'choose', value: 'cruelty' }).state;
    const d = engine.decision(t)!;
    expect(d).toMatchObject({ kind: 'packChoice', key: 'murderStart' });
    expect(engine.defaultAction(t)).toEqual({ t: 'choose', value: 'hatred' });
    t = engine.apply(t, { t: 'choose', value: 'clarity' }).state;
    expect(activeBlessings(t, 0)).toEqual(['clarity']);
    expect(
      engine
        .unitOptions(t, shrine.id)
        .some((o) => o.t === 'ability' && o.abilityId === CALL_TO_MURDER_ID),
    ).toBe(false);
  });
});

describe(`The Breath of Khaine (${BREATH_OF_KHAINE_ID})`, () => {
  it('hides a unit holding an objective you control from enemy models more than 9" away', () => {
    const s = fresh();
    const queen = named(s, 'Hag Queen');
    const kroxigor = named(s, 'Kroxigor');
    keepOnly(s, [queen.id, kroxigor.id]);
    const o = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, queen.id, o.x, o.y);
    const seen = () => isModelVisibleToModel(scenario, s, kroxigor, 0, queen, 0);
    const objective = s.objectives.find((x) => x.id === o.id)!;

    placeUnit(scenario, s, kroxigor.id, o.x + 16, o.y);
    objective.controller = null;
    expect(seen()).toBe(true);
    objective.controller = 1;
    expect(seen()).toBe(true);
    objective.controller = 0;
    expect(seen()).toBe(false);
    // Within 9", it is seen; and it never hides the enemy's units.
    placeUnit(scenario, s, kroxigor.id, o.x + 7, o.y);
    expect(seen()).toBe(true);
    placeUnit(scenario, s, kroxigor.id, o.x + 16, o.y);
    expect(isModelVisibleToModel(scenario, s, queen, 0, kroxigor, 0)).toBe(true);
  });
});

describe(`In Dark Communion (${IN_DARK_COMMUNION_ID})`, () => {
  /** The Hag Queen beside the shrine, in your hero phase, and the shrine's ability option. */
  function beside(): { s: GameState; queen: UnitState; shrine: UnitState } {
    const s = fresh();
    const shrine = named(s, 'Shrine of Dark Tribute');
    const queen = named(s, 'Hag Queen');
    const m = shrine.models[0]!;
    placeUnit(scenario, s, queen.id, m.x, m.y + 6);
    return { s, queen, shrine };
  }

  it('puts a Wizard or Priest within 3" of the shrine in dark communion, until the shrine picks another', () => {
    const { s, queen, shrine } = beside();
    const option = engine
      .unitOptions(s, shrine.id)
      .find((o) => o.t === 'ability' && o.abilityId === IN_DARK_COMMUNION_ID);
    expect(option?.t === 'ability' && option.targets).toContain(queen.id);
    expect(unitGrants(scenario, s, queen).castOrChantReroll).toBeUndefined();
    const t = engine.apply(s, {
      t: 'ability',
      unit: shrine.id,
      abilityId: IN_DARK_COMMUNION_ID,
      target: queen.id,
    }).state;
    expect(unitGrants(scenario, t, named(t, 'Hag Queen')).castOrChantReroll).toBe(
      'In Dark Communion',
    );
    // Once per hero phase.
    expect(
      engine
        .unitOptions(t, shrine.id)
        .some((o) => o.t === 'ability' && o.abilityId === IN_DARK_COMMUNION_ID),
    ).toBe(false);
    // The shrine destroyed: the communion ends.
    const u = editable(t);
    named(u, 'Shrine of Dark Tribute').status = 'destroyed';
    expect(unitGrants(scenario, u, named(u, 'Hag Queen')).castOrChantReroll).toBeUndefined();
  });

  it('re-rolls a failed casting roll, or a chanting roll of 1, once a turn', () => {
    // The Daughters of Khaine lores come with DK5, so the Warsong Revenant (Wizard and Priest)
    // stands in for a unit in dark communion.
    const syl = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
    const blessings = scenario.armies[0].battleTraits.find((t) => t.id === BLESSINGS_OF_KHAINE_ID)!;
    syl.armies[0] = { ...syl.armies[0], battleTraits: [...syl.armies[0].battleTraits, blessings] };
    const e = createEngine(syl);
    const s = editable(startGame(e, 1));
    const warsong = Object.values(s.units).find((u) => u.name === 'Warsong Revenant')!;
    const drycha = Object.values(s.units).find((u) => u.name === 'Drycha Hamadreth')!;
    const dryads = Object.values(s.units).find((u) => u.name === 'Dryads')!;
    keepOnly(s, [warsong.id, drycha.id, dryads.id]);
    placeUnit(syl, s, warsong.id, 12, 30);
    placeUnit(syl, s, drycha.id, 12, 14);
    placeUnit(syl, s, dryads.id, 18, 22);
    s.players[0].usedOncePerTurn = [WYLDWOOD_REVENANTS_ID];
    s.players[0].ext = {
      ...s.players[0].ext,
      [DOK_PACK_ID]: {
        ...EXT.initArmy!(syl, s, 0),
        communion: [
          { shrine: dryads.id, target: warsong.id },
          { shrine: warsong.id, target: drycha.id },
        ],
      },
    };
    expect(unitGrants(syl, s, warsong).castOrChantReroll).toBe('In Dark Communion');
    const ability = (unitId: string, kind: 'prayer' | 'spell') => {
      const o = e
        .unitOptions(s, unitId)
        .find((x) => x.t === 'ability' && x.kind === kind && x.targets.length > 0);
      if (o?.t !== 'ability') throw new Error(`no ${kind}`);
      return { t: 'ability' as const, unit: unitId, abilityId: o.abilityId, target: o.targets[0] };
    };

    const chanted = applyUntil(e, s, ability(warsong.id, 'prayer'), (r) =>
      r.events.some((x) => x.t === 'roll' && x.label === 'In Dark Communion (re-roll)'),
    );
    const reroll = chanted.events.find((x) => x.t === 'roll' && x.label.startsWith('In Dark'));
    const chant = chanted.events.find((x) => x.t === 'chant');
    expect(chant?.t === 'chant' && chant.die).toBe(reroll?.t === 'roll' && reroll.dice[0]);
    // Used for the turn: no second re-roll.
    expect(castOrChantRerollOf(syl, chanted.state, chanted.state.units[warsong.id]!)).toBeNull();

    const cast = applyUntil(e, s, ability(drycha.id, 'spell'), (r) =>
      r.events.some((x) => x.t === 'note' && x.text.includes('re-rolls its casting roll')),
    );
    expect(cast.events.filter((x) => x.t === 'cast')).toHaveLength(1);
    expect(castOrChantRerollOf(syl, cast.state, cast.state.units[drycha.id]!)).toBeNull();
  });
});

describe(`Strident War Cry (${STRIDENT_WAR_CRY_ID})`, () => {
  /** The anointed Slaughter Queen charges the Kroxigor in your charge phase; Blood Hags beside her. */
  function charging(): { s: GameState; queen: UnitState; hags: UnitState } {
    const s = fresh();
    const queen = named(s, 'Slaughter Queen');
    const hags = named(s, 'Blood Hags');
    const kroxigor = named(s, 'Kroxigor');
    keepOnly(s, [queen.id, hags.id, kroxigor.id, named(s, 'Shrine of Dark Tribute').id]);
    dok(s).anointed = [queen.id];
    placeUnit(scenario, s, queen.id, 20, 22);
    placeUnit(scenario, s, hags.id, 20, 17);
    placeUnit(scenario, s, kroxigor.id, 31, 22);
    s.phase = 'charge';
    s.stack = [];
    return { s, queen, hags };
  }

  it('lets a unit near the anointed unit charge once its charge is resolved', () => {
    const { s, queen, hags } = charging();
    const r = applyUntil(engine, s, { t: 'charge', unit: queen.id }, (x) => {
      const d = engine.decision(x.state);
      return d?.kind === 'place' && d.unit === queen.id;
    });
    // The pick waits until the charge move is made.
    const placement = chargePlacement(engine, r.state, queen.id)!;
    let t = engine.apply(r.state, { t: 'place', placement }).state;
    expect(named(t, 'Slaughter Queen').charged).toBe(true);
    const d = engine.decision(t)!;
    expect(d).toMatchObject({ kind: 'packChoice', key: 'warCry', player: 0 });
    expect(d.kind === 'packChoice' && d.options.map((o) => o.id)).toEqual([hags.id]);
    const x = applyUntil(engine, t, { t: 'choose', value: hags.id }, (y) =>
      y.events.some((e) => e.t === 'note' && e.text.includes('re-rolls its charge roll')),
    );
    expect(x.events.filter((e) => e.t === 'chargeRoll' && e.unit === hags.id)).toHaveLength(2);
    t = x.state;
    expect(unitGrants(scenario, t, named(t, 'Blood Hags')).chargeReroll).toBe('Strident War Cry');
    expect(dok(t).warCryUsed).toBe(true);
  });

  it('is not asked when the anointed unit does not charge', () => {
    const { s, queen } = charging();
    const r = applyUntil(engine, s, { t: 'charge', unit: queen.id }, (x) => {
      const d = engine.decision(x.state);
      return d?.kind === 'place' && d.unit === queen.id;
    });
    const t = engine.apply(r.state, { t: 'pass' }).state;
    expect(named(t, 'Slaughter Queen').charged).toBeFalsy();
    expect(engine.decision(t)?.kind).toBe('main');
    expect(dok(t).warCryPending).toBeNull();
  });
});

// ─── DK5: warscroll abilities ───────────────────────────────────────────────────

/** The ability option `id` of `unit` now, or undefined. */
const abilityOption = (s: GameState, unit: UnitState, id: string) => {
  const o = engine.unitOptions(s, unit.id).find((x) => x.t === 'ability' && x.abilityId === id);
  return o?.t === 'ability' ? o : undefined;
};

describe(`Battle Damaged (${SHADOW_QUEEN_BATTLE_DAMAGED_ID})`, () => {
  it("drops the Shadow Queen's Heartrender to 5 attacks at 10 or more damage points", () => {
    const s = fresh();
    const sq = named(s, 'The Shadow Queen');
    const heartrender = scenario.profiles[sq.profileId]!.weapons.find(
      (w) => w.name === 'Heartrender',
    )!;
    sq.damage = 9;
    expect(usedWeapon(scenario, s, sq, heartrender).attacks).toEqual(heartrender.attacks);
    sq.damage = 10;
    expect(usedWeapon(scenario, s, sq, heartrender).attacks).toMatchObject({ n: 0, plus: 5 });
  });
});

describe(`Divine Matriarch (${DIVINE_MATRIARCH_ID})`, () => {
  it('adds 1 to casting and chanting rolls for a Priest or Wizard wholly within 12", once a turn', () => {
    const s = fresh();
    const morathi = named(s, 'Morathi-Khaine');
    const hag = named(s, 'Hag Queen');
    const sisters = named(s, 'Blood Sisters');
    placeUnit(scenario, s, morathi.id, 20, 22);
    placeUnit(scenario, s, hag.id, 20, 27);
    placeUnit(scenario, s, sisters.id, 26, 22);
    const option = abilityOption(s, morathi, DIVINE_MATRIARCH_ID);
    expect(option?.targets).toContain(hag.id);
    expect(option?.targets).not.toContain(sisters.id);
    expect(unitGrants(scenario, s, hag).castingBonus).toBeUndefined();
    const t = engine.apply(s, {
      t: 'ability',
      unit: morathi.id,
      abilityId: DIVINE_MATRIARCH_ID,
      target: hag.id,
    }).state;
    expect(unitGrants(scenario, t, named(t, 'Hag Queen')).castingBonus).toBe(1);
    expect(abilityOption(t, named(t, 'Morathi-Khaine'), DIVINE_MATRIARCH_ID)).toBeUndefined();
  });
});

describe(`Fanatical Blademaster (${FANATICAL_BLADEMASTER_ID})`, () => {
  function ready() {
    const s = fresh();
    const queen = named(s, 'Slaughter Queen');
    const sisters = named(s, 'Blood Sisters');
    placeUnit(scenario, s, queen.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 28);
    const use = {
      t: 'ability' as const,
      unit: queen.id,
      abilityId: FANATICAL_BLADEMASTER_ID,
      target: sisters.id,
    };
    const rolled = (pass: boolean) => (r: { events: GameEvent[] }) =>
      r.events.some(
        (x) =>
          x.t === 'roll' && x.label.startsWith('Fanatical Blademaster') && x.dice[0]! >= 3 === pass,
      );
    return { s, queen, sisters, use, rolled };
  }

  it('on a 3+ makes a blessing that is not active apply to the target until your next turn', () => {
    const { s, queen, sisters, use, rolled } = ready();
    expect(abilityOption(s, queen, FANATICAL_BLADEMASTER_ID)?.targets).toContain(sisters.id);
    const r = applyUntil(engine, s, use, rolled(true));
    const d = engine.decision(r.state);
    expect(d).toMatchObject({ kind: 'packChoice', key: 'blademaster', max: 1 });
    const t = engine.apply(r.state, { t: 'choose', value: 'haste' }).state;
    expect(unitGrants(scenario, t, named(t, 'Blood Sisters')).moveBonus).toBe(3);
    expect(unitGrants(scenario, t, named(t, 'Slaughter Queen')).moveBonus ?? 0).toBe(0);
    expect(activeBlessings(t, 0)).toEqual([]);
    // Once per turn for the army.
    expect(abilityOption(t, named(t, 'Slaughter Queen'), FANATICAL_BLADEMASTER_ID)).toBeUndefined();
    // It ends at the start of the army's next turn.
    const u = editable(t);
    EXT.startOfTurn!(ctxOf(u), 0);
    expect(unitGrants(scenario, u, named(u, 'Blood Sisters')).moveBonus ?? 0).toBe(0);
  });

  it('does nothing on a 1 or 2, and picks 2 blessings once Blessings of Khaine was used 3 times', () => {
    const { s, use, rolled } = ready();
    const miss = applyUntil(engine, s, use, rolled(false));
    expect(engine.decision(miss.state)).toMatchObject({ kind: 'main' });
    dok(s).blessingsUsed = 3;
    const hit = applyUntil(engine, s, use, rolled(true));
    expect(engine.decision(hit.state)).toMatchObject({ kind: 'packChoice', min: 1, max: 2 });
  });

  it('is Exalted: an anointed unit uses it once the anointed Slaughter Queen is destroyed', () => {
    const { s, queen, sisters } = ready();
    const glad = named(s, 'High Gladiatrix');
    placeUnit(scenario, s, glad.id, 26, 28);
    expect(abilityOption(s, glad, FANATICAL_BLADEMASTER_ID)).toBeUndefined();
    dok(s).anointed = [queen.id, glad.id];
    destroyed(queen);
    expect(abilityOption(s, glad, FANATICAL_BLADEMASTER_ID)?.targets).toContain(sisters.id);
  });
});

describe(`Surge of Hatred (${SURGE_OF_HATRED_ID})`, () => {
  /** Morathi-Khaine and `friend` in combat with the Kroxigor, the Seraphon wizards removed. */
  function surge(friendName: string) {
    const s = fresh();
    const morathi = named(s, 'Morathi-Khaine');
    const friend = named(s, friendName);
    const kroxigor = named(s, 'Kroxigor');
    keepOnly(s, [morathi.id, friend.id, kroxigor.id]);
    placeUnit(scenario, s, morathi.id, 20, 30);
    placeUnit(scenario, s, friend.id, 20, 22);
    const edge = Math.max(...friend.models.map((m) => m.x));
    placeUnit(scenario, s, kroxigor.id, edge + 4, 22);
    const use = {
      t: 'ability' as const,
      unit: morathi.id,
      abilityId: SURGE_OF_HATRED_ID,
      target: friend.id,
    };
    const o = engine
      .unitOptions(s, morathi.id)
      .find((x) => x.t === 'ability' && x.abilityId === SURGE_OF_HATRED_ID);
    expect(o?.t === 'ability' && o.targets).toContain(friend.id);
    const cast = applyUntil(engine, s, use, (r) =>
      r.events.some((x) => x.t === 'cast' && x.success),
    );
    return { cast, friend, kroxigor };
  }

  it('inflicts D3 mortal damage on each enemy unit in combat with a non-Hero target', () => {
    const { cast, kroxigor } = surge('Blood Sisters');
    expect(
      cast.events.some((x) => x.t === 'roll' && x.label === `Surge of Hatred on ${kroxigor.name}`),
    ).toBe(true);
  });

  it('lets the Shadow Queen fight at once: pile in, then attack', () => {
    const { cast, friend } = surge('The Shadow Queen');
    expect(engine.decision(cast.state)).toMatchObject({ kind: 'place', unit: friend.id });
    expect(cast.state.stack.at(-2)).toMatchObject({ t: 'targets', unit: friend.id, mode: 'fight' });
    expect(cast.state.units[friend.id]!.fought).toBe(false);
  });
});

describe('The Shadow Queen in the combat phase', () => {
  /** The Shadow Queen and the Bastiladon in combat, at the start of the combat phase. */
  function duel() {
    const s = fresh();
    const queen = named(s, 'The Shadow Queen');
    const basti = named(s, 'Bastiladon with Ark of Sotek');
    keepOnly(s, [queen.id, basti.id]);
    placeUnit(scenario, s, queen.id, 20, 22);
    const edge = Math.max(...queen.models.map((m) => m.x));
    placeUnit(scenario, s, basti.id, edge + 4, 22);
    const t = enterCombat(engine, s);
    return {
      s: t,
      queen: named(t, 'The Shadow Queen'),
      basti: named(t, 'Bastiladon with Ark of Sotek'),
    };
  }
  const roll = (label: string, pass: (d: number[]) => boolean) => (r: { events: GameEvent[] }) =>
    r.events.some((x) => x.t === 'roll' && x.label.startsWith(label) && pass(x.dice));
  const fightSit = (s: GameState, attacker: UnitState, target: UnitState) => ({
    attacker,
    target,
    weapon: profileOf(scenario, attacker).weapons.find((w) => w.kind === 'melee')!,
    mode: 'fight' as const,
  });

  it(`Coils of the Shadow (${COILS_OF_THE_SHADOW_ID}): on a 3+ constricts an enemy Monster; crits on 5+ against it`, () => {
    const { s, queen, basti } = duel();
    expect(engine.decision(s)).toMatchObject({
      kind: 'reaction',
      trigger: 'start:combat',
      player: 0,
      options: expect.arrayContaining([
        expect.objectContaining({
          ability: 'pack',
          abilityId: COILS_OF_THE_SHADOW_ID,
          targets: [basti.id],
        }),
      ]),
    });
    const use = {
      t: 'ability' as const,
      unit: queen.id,
      abilityId: COILS_OF_THE_SHADOW_ID,
      target: basti.id,
    };
    const hit = applyUntil(
      engine,
      s,
      use,
      roll('Coils of the Shadow', (d) => d[0]! >= 3),
    ).state;
    expect(isConstricted(scenario, hit, named(hit, basti.name))).toBe(true);
    const q = named(hit, queen.name);
    const b = named(hit, basti.name);
    expect(critOnOf(scenario, hit, fightSit(hit, q, b))).toBe(5);
    expect(critOnOf(scenario, hit, fightSit(hit, b, q))).toBe(6);
    // Once per turn for the army: the window no longer offers it.
    const d = engine.decision(hit);
    const again =
      d?.kind === 'reaction' ? d.options.filter((o) => o.abilityId === COILS_OF_THE_SHADOW_ID) : [];
    expect(again).toEqual([]);
    // Out of combat with the Shadow Queen, the target is no longer constricted.
    const apart = editable(hit);
    placeUnit(scenario, apart, basti.id, 50, 40);
    expect(isConstricted(scenario, apart, named(apart, basti.name))).toBe(false);
  });

  it('Coils of the Shadow does nothing on a 1 or 2', () => {
    const { s, queen, basti } = duel();
    const use = {
      t: 'ability' as const,
      unit: queen.id,
      abilityId: COILS_OF_THE_SHADOW_ID,
      target: basti.id,
    };
    const miss = applyUntil(
      engine,
      s,
      use,
      roll('Coils of the Shadow', (d) => d[0]! < 3),
    ).state;
    expect(isConstricted(scenario, miss, named(miss, basti.name))).toBe(false);
  });

  it(`Crown of Serpents (${CROWN_OF_SERPENTS_ID}): one effect for each 5+, applied to the target this turn`, () => {
    const { s, queen, basti } = duel();
    const use = {
      t: 'ability' as const,
      unit: queen.id,
      abilityId: CROWN_OF_SERPENTS_ID,
      target: basti.id,
    };
    const two = (d: number[]) => d.filter((x) => x >= 5).length === 2;
    const r = applyUntil(engine, s, use, roll('Crown of Serpents', two)).state;
    expect(engine.decision(r)).toMatchObject({ kind: 'packChoice', key: 'crown', min: 2, max: 2 });
    const t = engine.apply(r, { t: 'choose', value: 'hit,heal' }).state;
    const b = named(t, basti.name);
    const q = named(t, queen.name);
    const mods = attackModifiers(scenario, t, fightSit(t, b, q));
    expect(
      mods.some((m) => m.stat === 'hit' && m.value === -1 && m.source === 'Crown of Serpents'),
    ).toBe(true);
    expect(healingPrevented(t, b)).toBe(true);
    expect(healingPrevented(t, q)).toBe(false);
    // Used once this phase: no longer offered.
    const d = engine.decision(t);
    const again =
      d?.kind === 'reaction' ? d.options.filter((o) => o.abilityId === CROWN_OF_SERPENTS_ID) : [];
    expect(again).toEqual([]);
    expect(engine.decision(skipWindows(engine, t))).toMatchObject({ kind: 'fightPick' });
  });

  it('Crown of Serpents adds 2 to its dice against a constricted target', () => {
    const { s, queen, basti } = duel();
    const coils = {
      t: 'ability' as const,
      unit: queen.id,
      abilityId: COILS_OF_THE_SHADOW_ID,
      target: basti.id,
    };
    const c = applyUntil(
      engine,
      s,
      coils,
      roll('Coils of the Shadow', (d) => d[0]! >= 3),
    ).state;
    const crown = {
      t: 'ability' as const,
      unit: queen.id,
      abilityId: CROWN_OF_SERPENTS_ID,
      target: basti.id,
    };
    const r = applyUntil(
      engine,
      c,
      crown,
      roll('Crown of Serpents', () => true),
    );
    const ev = r.events.find((x) => x.t === 'roll' && x.label.startsWith('Crown of Serpents'));
    expect(ev?.t === 'roll' && ev.label).toMatch(/\+2/);
    const picks = ev?.t === 'roll' ? ev.dice.filter((x) => x + 2 >= 5).length : 0;
    if (picks > 0) {
      expect(engine.decision(r.state)).toMatchObject({
        kind: 'packChoice',
        min: Math.min(picks, 5),
      });
    }
  });
});

describe(`The Iron Heart of Khaine (${IRON_HEART_ID})`, () => {
  /** A blood rite (an anointed Blood Sisters unit falls) with Morathi-Khaine on the battlefield. */
  function rite(setUp?: (s: GameState) => void) {
    const s = fresh();
    const morathi = named(s, 'Morathi-Khaine');
    const queen = named(s, 'The Shadow Queen');
    const sisters = named(s, 'Blood Sisters');
    const kroxigor = named(s, 'Kroxigor');
    keepOnly(s, [morathi.id, queen.id, sisters.id, kroxigor.id]);
    placeUnit(scenario, s, morathi.id, 20, 30);
    placeUnit(scenario, s, queen.id, 30, 40);
    const edge = Math.max(...morathi.models.map((m) => m.x));
    placeUnit(scenario, s, kroxigor.id, edge + 10, 30);
    setUp?.(s);
    dok(s).anointed = [sisters.id];
    const ctx = ctxOf(s, [destroyed(sisters)]);
    EXT.afterAction!(ctx, 0);
    EXT.afterActionChoices!(ctx, 0);
    return { s, morathi, queen, kroxigor };
  }
  const pick = (s: GameState, id: string) => engine.apply(s, { t: 'choose', value: id }).state;

  it('asks for 1 effect after each blood rite; unseen hides Morathi-Khaine beyond combat range', () => {
    const { s, morathi, kroxigor } = rite();
    const d = engine.decision(s);
    expect(d).toMatchObject({ kind: 'packChoice', key: 'ironHeart', min: 1, max: 1 });
    // No damage on either: the heal effects are not offered.
    expect(d?.kind === 'packChoice' && d.options.map((o) => o.id)).toEqual([
      'veil',
      'move',
      'redeploy',
      'control',
    ]);
    expect(isUnitVisible(scenario, s, named(s, kroxigor.name), named(s, morathi.name))).toBe(true);
    const t = pick(s, 'veil');
    expect(isUnitVisible(scenario, t, named(t, kroxigor.name), named(t, morathi.name))).toBe(false);
    const near = editable(t);
    const edge = Math.max(...named(near, morathi.name).models.map((m) => m.x));
    placeUnit(scenario, near, kroxigor.id, edge + 4, 30);
    expect(
      isUnitVisible(scenario, near, named(near, kroxigor.name), named(near, morathi.name)),
    ).toBe(true);
    // It lasts until the start of the army's next turn.
    expect(t.effects?.find((e) => e.targetUnit === morathi.id)).toMatchObject({
      expires: 'startOfNextTurn',
    });
  });

  it('heals Morathi-Khaine or the Shadow Queen by D6', () => {
    const { s, morathi } = rite((x) => {
      named(x, 'Morathi-Khaine').damage = 4;
    });
    const r = engine.apply(s, { t: 'choose', value: 'heal' });
    const die = r.events.find((x) => x.t === 'roll' && x.label.includes('Heal'));
    const roll = die?.t === 'roll' ? die.dice[0]! : 0;
    expect(named(r.state, morathi.name).damage).toBe(Math.max(0, 4 - roll));
  });

  it('lets the Shadow Queen make a Normal Move, or Retreat when in combat', () => {
    const { s, queen } = rite();
    const t = pick(s, 'move');
    expect(engine.decision(t)).toMatchObject({ kind: 'place', unit: queen.id, reason: 'normal' });
  });

  it('sets Morathi-Khaine up again more than 9" from all enemy units', () => {
    const { s, morathi } = rite();
    const t = pick(s, 'redeploy');
    expect(engine.decision(t)).toMatchObject({
      kind: 'place',
      unit: morathi.id,
      reason: 'relocate',
    });
    expect(t.stack.at(-1)).toMatchObject({ minEnemyGap: 9, relocate: { kind: 'ironHeart' } });
  });

  it("sets Morathi-Khaine's Control to 5 and the Shadow Queen's to 15 for the turn", () => {
    const { s, morathi, queen } = rite();
    const t = pick(s, 'control');
    expect(controlOf(scenario, t, named(t, morathi.name))).toBe(5);
    expect(controlOf(scenario, t, named(t, queen.name))).toBe(15);
  });

  it('is not asked without Morathi-Khaine on the battlefield', () => {
    const { s } = rite((x) => {
      destroyed(named(x, 'Morathi-Khaine'));
    });
    expect(engine.decision(s)).not.toMatchObject({ kind: 'packChoice', key: 'ironHeart' });
  });
});

describe(`Two Bodies, One Soul (${TWO_BODIES_ID})`, () => {
  /** The Shadow Queen destroyed, Morathi-Khaine on the battlefield, Blessings used `used` times. */
  function fallen(used: number) {
    const s = fresh();
    const morathi = named(s, 'Morathi-Khaine');
    const queen = named(s, 'The Shadow Queen');
    const kroxigor = named(s, 'Kroxigor');
    keepOnly(s, [morathi.id, queen.id, kroxigor.id]);
    placeUnit(scenario, s, morathi.id, 20, 30);
    placeUnit(scenario, s, kroxigor.id, 50, 30);
    destroyed(queen);
    dok(s).blessingsUsed = used;
    return { s, morathi, queen };
  }

  it('sets up an identical Shadow Queen within 3" of Morathi-Khaine, once per battle', () => {
    const { s, morathi, queen } = fallen(3);
    expect(abilityOption(s, morathi, TWO_BODIES_ID)?.targets).toEqual([queen.id]);
    const use = {
      t: 'ability' as const,
      unit: morathi.id,
      abilityId: TWO_BODIES_ID,
      target: queen.id,
    };
    const t = engine.apply(s, use).state;
    expect(engine.decision(t)).toMatchObject({
      kind: 'place',
      unit: queen.id,
      reason: 'replacement',
    });
    // Far from Morathi-Khaine is not legal.
    const far = {
      unit: queen.id,
      models: t.units[queen.id]!.models.map((m, i) => ({ i, x: 40, y: 50, rot: 0 })),
    };
    expect(engine.checkPlacement(t, far).map((v) => v.code)).toContain('TOO_FAR');
    const spot = nearReplacementPlacement(engine, t)!;
    expect(spot).not.toBeNull();
    const u = engine.apply(t, { t: 'place', placement: spot }).state;
    const back = u.units[queen.id]!;
    expect(back).toMatchObject({ status: 'battlefield', damage: 0, replaced: true });
    expect(abilityOption(u, named(u, 'Morathi-Khaine'), TWO_BODIES_ID)).toBeUndefined();
    // Passing the set-up takes the use back.
    const undone = engine.apply(t, { t: 'pass' }).state;
    expect(undone.units[queen.id]!.status).toBe('destroyed');
    expect(abilityOption(undone, named(undone, 'Morathi-Khaine'), TWO_BODIES_ID)).toBeDefined();
  });

  it('needs Blessings of Khaine used 3 or more times', () => {
    const { s, morathi } = fallen(2);
    expect(abilityOption(s, morathi, TWO_BODIES_ID)).toBeUndefined();
  });
});

describe('Warscroll abilities and enhancements (DK6)', () => {
  const melee = (s: GameState, u: UnitState) =>
    profileOf(scenario, u).weapons.find((w) => w.kind === 'melee')!;
  const rolled = (label: string, pass: (d: number) => boolean) => (r: { events: GameEvent[] }) =>
    r.events.some((x) => x.t === 'roll' && x.label.startsWith(label) && pass(x.dice[0]!));

  it(`Paragon of Slaughter (${PARAGON_OF_SLAUGHTER_ID}): in your combat phase, +1 Rend for an Infantry unit's melee weapons on a 3+ out of combat`, () => {
    const base = fresh();
    const glad = named(base, 'High Gladiatrix');
    const sisters = named(base, 'Blood Sisters');
    const sq = named(base, 'The Shadow Queen');
    const hags = named(base, 'Blood Hags');
    const kroxi = named(base, 'Kroxigor');
    keepOnly(base, [glad.id, sisters.id, sq.id, hags.id, kroxi.id]);
    placeUnit(scenario, base, glad.id, 20, 22);
    placeUnit(scenario, base, sisters.id, 20, 28);
    placeUnit(scenario, base, sq.id, 28, 22);
    // A fight elsewhere, so the combat phase has picks.
    placeUnit(scenario, base, hags.id, 50, 22);
    const edge = Math.max(...named(base, hags.name).models.map((m) => m.x));
    placeUnit(scenario, base, kroxi.id, edge + 2, 22);
    // Not in the hero phase (December 2026: "Your Combat Phase").
    expect(abilityOption(base, named(base, glad.name), PARAGON_OF_SLAUGHTER_ID)).toBeUndefined();
    const s = skipWindows(engine, enterCombat(engine, base));
    expect(engine.decision(s)).toMatchObject({ kind: 'fightPick', player: 0 });
    const option = abilityOption(s, named(s, glad.name), PARAGON_OF_SLAUGHTER_ID);
    expect(option?.targets).toContain(sisters.id);
    // Infantry only: not the Shadow Queen.
    expect(option?.targets).not.toContain(sq.id);
    const use = {
      t: 'ability' as const,
      unit: glad.id,
      abilityId: PARAGON_OF_SLAUGHTER_ID,
      target: sisters.id,
    };
    const rend = (t: GameState) => {
      const b = named(t, 'Blood Sisters');
      return attackModifiers(scenario, t, {
        attacker: b,
        target: named(t, kroxi.name),
        weapon: melee(t, b),
        mode: 'fight',
      })
        .filter((m) => m.stat === 'rend')
        .reduce((a, m) => a + m.value, 0);
    };
    const before = rend(s);
    const hit = applyUntil(
      engine,
      s,
      use,
      rolled('Paragon of Slaughter', (d) => d >= 3),
    ).state;
    expect(rend(hit)).toBe(before + 1);
    // The fight pick stays with the player, and it is once per turn for the army.
    expect(engine.decision(hit)).toMatchObject({ kind: 'fightPick', player: 0 });
    expect(abilityOption(hit, named(hit, glad.name), PARAGON_OF_SLAUGHTER_ID)).toBeUndefined();
    const miss = applyUntil(
      engine,
      s,
      use,
      rolled('Paragon of Slaughter', (d) => d < 3),
    ).state;
    expect(rend(miss)).toBe(before);
  });

  it(`Witchbrew (${WITCHBREW_ID}): on a 3+ the target ignores negative save modifiers until your next turn`, () => {
    const s = fresh();
    const queen = named(s, 'Slaughter Queen');
    const sisters = named(s, 'Blood Sisters');
    const shadow = named(s, 'The Shadow Queen');
    placeUnit(scenario, s, queen.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 28);
    placeUnit(scenario, s, shadow.id, 30, 22);
    const option = abilityOption(s, queen, WITCHBREW_ID);
    expect(option?.targets).toContain(sisters.id);
    // Not a Unique unit.
    expect(option?.targets).not.toContain(shadow.id);
    expect(abilityOption(s, named(s, 'Hag Queen'), WITCHBREW_ID)).toBeUndefined();
    const use = {
      t: 'ability' as const,
      unit: queen.id,
      abilityId: WITCHBREW_ID,
      target: sisters.id,
    };
    const hit = applyUntil(
      engine,
      s,
      use,
      rolled('Witchbrew', (d) => d >= 3),
    ).state;
    const b = named(hit, 'Blood Sisters');
    expect(unitGrants(scenario, hit, b).ignoreNegativeSaveModifiers).toBe(true);
    const kroxi = named(hit, 'Kroxigor');
    const hammer = { ...melee(hit, kroxi), rend: 2 };
    const mods = weaponMods(scenario, hit, kroxi, b, hammer, 'fight');
    expect(hammer.rend + mods.rend).toBe(0);
    expect(mods.save).toBe(0);
    const miss = applyUntil(
      engine,
      s,
      use,
      rolled('Witchbrew', (d) => d < 3),
    ).state;
    expect(
      unitGrants(scenario, miss, named(miss, 'Blood Sisters')).ignoreNegativeSaveModifiers,
    ).toBeUndefined();
  });

  it(`Wicked Wardens (${WICKED_WARDENS_ID}): Anti-charge (+1 Rend) wholly within 12" of the Shrine of Dark Tribute`, () => {
    const s = fresh();
    const hags = named(s, 'Blood Hags');
    const shrine = named(s, 'Shrine of Dark Tribute');
    const anti = (t: GameState) =>
      profileOf(scenario, named(t, hags.name))
        .weapons.filter((w) => w.kind === 'melee')
        .map((w) =>
          abilityWeapon(scenario, t, named(t, hags.name), w).abilities.some(
            (a) => a.t === 'anti' && a.keyword === 'CHARGE' && a.rend === 1,
          ),
        );
    const sx = shrine.models[0]!.x;
    const sy = shrine.models[0]!.y;
    placeUnit(scenario, s, hags.id, sx + 8, sy);
    expect(wardensActive(scenario, s, named(s, hags.name))).toBe(true);
    expect(anti(s).every(Boolean)).toBe(true);
    placeUnit(scenario, s, hags.id, sx + 30, sy);
    expect(wardensActive(scenario, s, named(s, hags.name))).toBe(false);
    expect(anti(s).some(Boolean)).toBe(false);
  });

  it(`Crystal Touch (${CRYSTAL_TOUCH_ID}): an enemy Infantry unit has Strike-last on a roll up to its Health`, () => {
    const s = fresh();
    const sisters = named(s, 'Blood Sisters');
    const guard = named(s, 'Saurus Guard');
    keepOnly(s, [sisters.id, guard.id]);
    placeUnit(scenario, s, sisters.id, 20, 22);
    const edge = Math.max(...sisters.models.map((m) => m.x));
    placeUnit(scenario, s, guard.id, edge + 2.5, 22);
    const t = enterCombat(engine, s);
    const d = engine.decision(t);
    expect(d).toMatchObject({
      kind: 'reaction',
      options: expect.arrayContaining([
        expect.objectContaining({ abilityId: CRYSTAL_TOUCH_ID, targets: [guard.id] }),
      ]),
    });
    const health = profileOf(scenario, guard).health;
    const use = {
      t: 'ability' as const,
      unit: sisters.id,
      abilityId: CRYSTAL_TOUCH_ID,
      target: guard.id,
    };
    const hit = applyUntil(
      engine,
      t,
      use,
      rolled('Crystal Touch', (x) => x <= health),
    ).state;
    expect(unitGrants(scenario, hit, named(hit, guard.name)).keywords).toContain('STRIKE-LAST');
    const miss = applyUntil(
      engine,
      t,
      use,
      rolled('Crystal Touch', (x) => x > health),
    ).state;
    expect(unitGrants(scenario, miss, named(miss, guard.name)).keywords).not.toContain(
      'STRIKE-LAST',
    );
  });

  it(`Shadow Leap (${SHADOW_LEAP_ID}): set up again more than 9" from enemies in your movement phase, once per turn`, () => {
    const s = fresh();
    s.phase = 'movement';
    const stalkers = named(s, 'Khainite Shadowstalkers');
    expect(abilityOption(s, stalkers, SHADOW_LEAP_ID)).toBeDefined();
    const t = engine.apply(s, { t: 'ability', unit: stalkers.id, abilityId: SHADOW_LEAP_ID }).state;
    expect(engine.decision(t)).toMatchObject({
      kind: 'place',
      unit: stalkers.id,
      reason: 'relocate',
    });
    expect(t.stack.at(-1)).toMatchObject({ minEnemyGap: 9, relocate: { kind: 'shadowLeap' } });
    // Skipping the set-up takes the use back.
    const back = engine.apply(t, { t: 'pass' }).state;
    expect(abilityOption(back, named(back, stalkers.name), SHADOW_LEAP_ID)).toBeDefined();
    // Not in the hero phase.
    expect(abilityOption(fresh(), named(fresh(), stalkers.name), SHADOW_LEAP_ID)).toBeUndefined();
  });
});

describe('Warscroll abilities and Hand of Khaine (DK6b)', () => {
  const rolled = (label: string, pass: (d: number[]) => boolean) => (r: { events: GameEvent[] }) =>
    r.events.some((x) => x.t === 'roll' && x.label.startsWith(label) && pass(x.dice));
  /** `mine` and `theirs` alone, in combat, at the start of the combat phase. */
  function duel(mine: string, theirs: string, gap = 2) {
    const s = fresh();
    const a = named(s, mine);
    const b = named(s, theirs);
    keepOnly(s, [a.id, b.id]);
    placeUnit(scenario, s, a.id, 20, 22);
    const edge = Math.max(...named(s, mine).models.map((m) => m.x));
    placeUnit(scenario, s, b.id, edge + gap, 22);
    return enterCombat(engine, s);
  }

  it(`Fire and Flight (${FIRE_AND_FLIGHT_ID}): after shooting, a 2D6" move that never comes within combat range`, () => {
    const s = fresh();
    const hearts = named(s, 'Khinerai Heartrenders');
    hearts.shot = true;
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'fireFlight', min: 0 });
    // Declined by default (the NPC stays where it is).
    const stay = engine.apply(s, { t: 'choose', value: '' }).state;
    expect(engine.decision(stay)).toMatchObject({ kind: 'main' });
    const t = engine.apply(s, { t: 'choose', value: hearts.id }).state;
    const frame = t.stack.at(-1);
    expect(frame).toMatchObject({ t: 'place', reason: 'normal', neverInCombat: true });
    expect(frame?.t === 'place' && frame.allowance).toBe(
      frame?.t === 'place' ? frame.dice[0]! + frame.dice[1]! : -1,
    );
    // Once per turn for the army: not asked again.
    const again = editable(engine.apply(t, { t: 'pass' }).state);
    named(again, 'Khinerai Lifetakers').shot = true;
    EXT.afterActionChoices!(ctxOf(again), 0);
    expect(again.stack.some((f) => f.t === 'packChoice')).toBe(false);
  });

  it(`Fight and Flight (${FIGHT_AND_FLIGHT_ID}): a 12" move out of combat, with D3 mortal damage on 2+ for each unit passed across`, () => {
    const t = skipWindows(engine, duel('Khinerai Lifetakers', 'Skink Starseer'));
    const life = named(t, 'Khinerai Lifetakers');
    expect(engine.decision(t)).toMatchObject({ kind: 'fightPick', player: 0 });
    expect(abilityOption(t, life, FIGHT_AND_FLIGHT_ID)).toBeDefined();
    const u = engine.apply(t, {
      t: 'ability',
      unit: life.id,
      abilityId: FIGHT_AND_FLIGHT_ID,
    }).state;
    expect(u.stack.at(-1)).toMatchObject({
      t: 'place',
      allowance: 12,
      leaveCombat: true,
      crossDamage: 'Fight and Flight',
    });
    expect(named(u, life.name).fought).toBe(true);
    const placement = {
      unit: life.id,
      models: life.models.map((m, i) => ({ i, x: m.x + 11, y: m.y, rot: m.rot })),
    };
    expect(engine.checkPlacement(u, placement)).toEqual([]);
    const done = applyUntil(
      engine,
      u,
      { t: 'place', placement },
      rolled('Fight and Flight on', (d) => d[0]! >= 2),
    );
    // The mortal damage is allocated to the Starseer.
    expect(done.state.stack.some((f) => f.t === 'allocate')).toBe(true);
    // It cannot end in combat.
    const short = {
      unit: life.id,
      models: life.models.map((m, i) => ({ i, x: m.x + 1, y: m.y, rot: m.rot })),
    };
    expect(engine.checkPlacement(u, short).length).toBeGreaterThan(0);
  });

  it(`Catechisms of Violence (${CATECHISMS_ID}): after a nearby fight, a Priest gains 1 ritual point`, () => {
    const s = fresh();
    s.phase = 'combat';
    const hag = named(s, 'Hag Queen');
    const sisters = named(s, 'Blood Sisters');
    placeUnit(scenario, s, hag.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 28);
    expect(EXT.startOfCombatOptions!(scenario, s, 0).map((o) => o.abilityId)).toContain(
      CATECHISMS_ID,
    );
    EXT.useAbility!(ctxOf(s), { t: 'ability', unit: hag.id, abilityId: CATECHISMS_ID });
    expect(EXT.startOfCombatOptions!(scenario, s, 0).map((o) => o.abilityId)).not.toContain(
      CATECHISMS_ID,
    );
    sisters.fought = true;
    EXT.afterActionChoices!(ctxOf(s), 0);
    const d = engine.decision(s);
    expect(d).toMatchObject({ kind: 'packChoice', key: 'catechism' });
    const t = engine.apply(s, { t: 'choose', value: hag.id }).state;
    expect(named(t, 'Hag Queen').ritualPoints).toBe(1);
    // Asked once for each fight.
    const u = editable(t);
    EXT.afterActionChoices!(ctxOf(u), 0);
    expect(u.stack.some((f) => f.t === 'packChoice')).toBe(false);
  });

  it(`Crimson Offerings (${CRIMSON_OFFERINGS_ID}): 2 blessings once the Blood Hags' combat attacks destroyed a unit`, () => {
    const s = fresh();
    const hags = named(s, 'Blood Hags');
    const kroxi = named(s, 'Kroxigor');
    const events = [attacks(hags, kroxi, 'fight'), destroyed(kroxi)];
    EXT.afterAction!(ctxOf(s, events), 0);
    expect(dok(s).crimson).toBe(true);
    dok(s).rites = 1;
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'blessing', max: 2 });
    const t = engine.apply(s, { t: 'choose', value: 'haste,zeal' }).state;
    expect(activeBlessings(t, 0)).toEqual(['haste', 'zeal']);
    // Shooting kills do not count.
    const u = fresh();
    EXT.afterAction!(
      ctxOf(u, [
        attacks(named(u, 'Blood Hags'), named(u, 'Kroxigor'), 'shoot'),
        destroyed(named(u, 'Kroxigor')),
      ]),
      0,
    );
    expect(dok(u).crimson).toBe(false);
  });

  it(`Hand of Khaine (${HAND_OF_KHAINE_ID}): a Hero slain on 2D6 above its Health; the bearer fights twice, the second with Strike-last`, () => {
    const s = duel('Hag Queen', 'Skink Starseer');
    const hag = named(s, 'Hag Queen');
    const seer = named(s, 'Skink Starseer');
    expect(engine.decision(s)).toMatchObject({
      kind: 'reaction',
      options: expect.arrayContaining([
        expect.objectContaining({ abilityId: HAND_OF_KHAINE_ID, targets: [seer.id] }),
      ]),
    });
    const health = profileOf(scenario, seer).health;
    const use = {
      t: 'ability' as const,
      unit: hag.id,
      abilityId: HAND_OF_KHAINE_ID,
      target: seer.id,
    };
    const miss = applyUntil(
      engine,
      s,
      use,
      rolled('Hand of Khaine', (d) => d[0]! + d[1]! <= health),
    ).state;
    expect(named(miss, seer.name).status).toBe('battlefield');
    const hit = editable(
      applyUntil(
        engine,
        s,
        use,
        rolled('Hand of Khaine', (d) => d[0]! + d[1]! > health),
      ).state,
    );
    expect(named(hit, seer.name).status).toBe('destroyed');
    named(hit, hag.name).fought = true;
    hit.stack = [];
    EXT.afterActionChoices!(ctxOf(hit), 0);
    const h = named(hit, hag.name);
    expect(h.fought).toBe(false);
    expect(unitGrants(scenario, hit, h).keywords).toContain('STRIKE-LAST');
    // Only once.
    h.fought = true;
    EXT.afterActionChoices!(ctxOf(hit), 0);
    expect(h.fought).toBe(true);
  });
});

describe('Lore of Shadows and Prayers of the Khainite Cult (DK7)', () => {
  /** `id`'s option for `caster` (its legal targets), with the Seraphon wizards and priests away. */
  function optionFor(s: GameState, caster: UnitState, id: string) {
    const o = engine.unitOptions(s, caster.id).find((x) => x.t === 'ability' && x.abilityId === id);
    return o?.t === 'ability' ? o : undefined;
  }
  /** Resolves `id` from `caster` on `targets`, as if the roll was `roll`. */
  function resolve(
    s: GameState,
    caster: UnitState,
    id: string,
    targets: UnitState[],
    roll: number,
  ) {
    getAbility(id)!.resolve!({
      ctx: ctxOf(s),
      unit: caster,
      target: targets[0],
      targets,
      roll,
    });
  }
  const melee = (s: GameState, u: UnitState) =>
    abilityWeapon(
      scenario,
      s,
      u,
      profileOf(scenario, u).weapons.find((w) => w.kind === 'melee')!,
    );

  it(`Steed of Shadows (${STEED_OF_SHADOWS_ID}): the target can charge after running`, () => {
    const s = fresh();
    const morathi = named(s, 'Morathi-Khaine');
    const sisters = named(s, 'Blood Sisters');
    placeUnit(scenario, s, morathi.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 28);
    expect(optionFor(s, morathi, STEED_OF_SHADOWS_ID)?.targets).toContain(sisters.id);
    expect(optionFor(s, morathi, STEED_OF_SHADOWS_ID)?.targets).not.toContain(
      named(s, 'Kroxigor').id,
    );
    resolve(s, morathi, STEED_OF_SHADOWS_ID, [sisters], 7);
    expect(unitGrants(scenario, s, sisters).runAndCharge).toBe(true);
    expect(unitGrants(scenario, s, named(s, 'Blood Hags')).runAndCharge).toBeFalsy();
  });

  it(`Mindrazor (${MINDRAZOR_ID}): Charge (+1 Damage) on the target's melee weapons`, () => {
    const s = fresh();
    const morathi = named(s, 'Morathi-Khaine');
    const sisters = named(s, 'Blood Sisters');
    expect(melee(s, sisters).abilities).not.toContainEqual({ t: 'chargeDamage', value: 1 });
    resolve(s, morathi, MINDRAZOR_ID, [sisters], 8);
    expect(melee(s, sisters).abilities).toContainEqual({ t: 'chargeDamage', value: 1 });
    expect(s.effects?.find((e) => e.id === MINDRAZOR_ID)?.expires).toBe('startOfNextTurn');
  });

  it(`Black Horror of Ulgu (${BLACK_HORROR_ID}): up to 3 enemy units near one point cannot run`, () => {
    const s = fresh();
    const morathi = named(s, 'Morathi-Khaine');
    const krox = named(s, 'Kroxigor');
    const seer = named(s, 'Skink Starseer');
    placeUnit(scenario, s, morathi.id, 10, 22);
    placeUnit(scenario, s, krox.id, 26, 22);
    placeUnit(scenario, s, seer.id, 26, 30);
    expect(optionFor(s, morathi, BLACK_HORROR_ID)?.maxTargets).toBe(3);
    // Close enough together for one point within 3" of both, but too far apart otherwise.
    expect(blackHorrorFits(scenario, morathi, [krox, seer])).toBe(true);
    placeUnit(scenario, s, seer.id, 14, 38);
    expect(blackHorrorFits(scenario, morathi, [krox, seer])).toBe(false);
    expect(() =>
      engine.apply(s, {
        t: 'ability',
        unit: morathi.id,
        abilityId: BLACK_HORROR_ID,
        targets: [krox.id, seer.id],
      }),
    ).toThrow(/cannot be picked together/);
    resolve(s, morathi, BLACK_HORROR_ID, [krox], 6);
    expect(unitGrants(scenario, s, krox).cannotRun).toBe(true);
    expect(unitGrants(scenario, s, seer).cannotRun).toBeFalsy();
  });

  it(`Covenant of the Iron Heart (${COVENANT_ID}): +10 control; on 6+ the first damage point each phase is ignored`, () => {
    const s = fresh();
    const hag = named(s, 'Hag Queen');
    const sisters = named(s, 'Blood Sisters');
    const base = controlOf(scenario, s, sisters);
    resolve(s, hag, COVENANT_ID, [sisters], 4);
    expect(controlOf(scenario, s, sisters)).toBe(base + 10);
    // Below 6: damage is not reduced.
    allocateDamage(ctxOf(s), sisters, 1, 'test');
    expect(sisters.damage).toBe(1);
    const t = fresh();
    const tSisters = named(t, 'Blood Sisters');
    resolve(t, named(t, 'Hag Queen'), COVENANT_ID, [tSisters], 6);
    allocateDamage(ctxOf(t), tSisters, 1, 'test');
    expect(tSisters.damage).toBe(0);
    allocateDamage(ctxOf(t), tSisters, 1, 'test');
    expect(tSisters.damage).toBe(1);
  });

  it(`Catechism of Murder (${CATECHISM_OF_MURDER_ID}): Crit (Auto-wound) on melee weapons; on 7+ crits on 5+ in combat`, () => {
    const s = fresh();
    const hag = named(s, 'Hag Queen');
    const sisters = named(s, 'Blood Sisters');
    const krox = named(s, 'Kroxigor');
    const sit = (u: UnitState) => ({
      attacker: u,
      target: krox,
      weapon: melee(s, u),
      mode: 'fight' as const,
    });
    resolve(s, hag, CATECHISM_OF_MURDER_ID, [sisters], 3);
    expect(melee(s, sisters).abilities).toContainEqual({ t: 'critAutoWound' });
    expect(critOnOf(scenario, s, sit(sisters) as never)).toBe(6);
    const hags = named(s, 'Blood Hags');
    resolve(s, hag, CATECHISM_OF_MURDER_ID, [hags], 7);
    expect(critOnOf(scenario, s, sit(hags) as never)).toBe(5);
  });

  it(`Dance of Doom (${DANCE_OF_DOOM_ID}): +1 Attacks on melee weapons; on 10+ a second fight with Strike-last`, () => {
    const s = fresh();
    s.phase = 'combat';
    const hag = named(s, 'Hag Queen');
    const sisters = named(s, 'Blood Sisters');
    const before = melee(s, sisters).attacks.plus;
    expect(optionFor(s, hag, DANCE_OF_DOOM_ID)?.targets ?? []).not.toContain(
      named(s, 'Morathi-Khaine').id,
    );
    resolve(s, hag, DANCE_OF_DOOM_ID, [sisters], 10);
    expect(melee(s, sisters).attacks.plus).toBe(before + 1);
    sisters.fought = true;
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(sisters.fought).toBe(false);
    expect(unitGrants(scenario, s, sisters).keywords).toContain('STRIKE-LAST');
    sisters.fought = true;
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(sisters.fought).toBe(true);
    // Below 10: one fight only.
    const t = fresh();
    t.phase = 'combat';
    const tHags = named(t, 'Blood Hags');
    resolve(t, named(t, 'Hag Queen'), DANCE_OF_DOOM_ID, [tHags], 9);
    tHags.fought = true;
    EXT.afterActionChoices!(ctxOf(t), 0);
    expect(tHags.fought).toBe(true);
  });
});

/** An effect `id` from `source` on `target` for the turn. */
function addEffectFor(s: GameState, id: string, source: UnitState, target: UnitState): void {
  addEffect(s, {
    id,
    name: id,
    sourceUnit: source.id,
    targetUnit: target.id,
    owner: source.owner,
    expires: 'turn',
  });
}

describe('Manifestations of Khaine (DK7b)', () => {
  const WS = {
    bladewind: 'a031-d36-2ec0-9f6a',
    viper: '263f-60be-7369-dedb',
    heart: 'e3eb-4f22-cd25-b6d7',
  };
  /** Morathi-Khaine summons `summon`; the game is then back on its main decision. */
  function summoned(summon: string, ws: string, seed = 1): GameState {
    const s0 = fresh(seed);
    const morathi = named(s0, 'Morathi-Khaine');
    placeUnit(scenario, s0, morathi.id, 20, 10);
    const o = engine
      .unitOptions(s0, morathi.id)
      .find((x) => x.t === 'ability' && x.abilityId === summon);
    expect(o).toBeDefined();
    let s = applyUntil(engine, s0, { t: 'ability', unit: morathi.id, abilityId: summon }, (r) =>
      r.events.some((e) => e.t === 'cast' && e.success),
    ).state;
    for (let i = 0; i < 12; i++) {
      const d = engine.decision(s);
      if (!d || d.kind === 'main') break;
      s = engine.apply(s, engine.defaultAction(s)).state;
    }
    s = editable(s);
    expect(s.units[manifestationUnitId(0, ws)]?.status).toBe('battlefield');
    return s;
  }
  /** The manifestation and `enemy` alone in combat, at the start of the combat phase. */
  function fightWith(s: GameState, ws: string, enemyName: string) {
    const m = s.units[manifestationUnitId(0, ws)]!;
    const enemy = named(s, enemyName);
    keepOnly(s, [m.id, enemy.id]);
    placeUnit(scenario, s, m.id, 30, 30);
    const edge = Math.max(...m.models.map((x) => x.x));
    placeUnit(scenario, s, enemy.id, edge + 2, 30);
    return { m, enemy };
  }

  it(`Summon Bladewind, Bloodwrack Viper and Heart of Fury (${SUMMON_BLADEWIND_ID}, ${SUMMON_VIPER_ID}, ${SUMMON_HEART_ID})`, () => {
    summoned(SUMMON_BLADEWIND_ID, WS.bladewind);
    summoned(SUMMON_VIPER_ID, WS.viper);
    summoned(SUMMON_HEART_ID, WS.heart);
  });

  it(`Unnatural Edge (${UNNATURAL_EDGE_ID}): after a charge, damage from its combat attacks ends the target's ward rolls`, () => {
    const s = summoned(SUMMON_BLADEWIND_ID, WS.bladewind);
    const { m, enemy } = fightWith(s, WS.bladewind, 'Skink Starseer');
    s.phase = 'combat';
    expect(EXT.startOfCombatOptions!(scenario, s, 0).map((o) => o.abilityId)).not.toContain(
      UNNATURAL_EDGE_ID,
    );
    m.charged = true;
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).find((o) => o.abilityId === UNNATURAL_EDGE_ID)
        ?.targets,
    ).toEqual([enemy.id]);
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: m.id,
      abilityId: UNNATURAL_EDGE_ID,
      target: enemy.id,
    });
    expect(unitGrants(scenario, s, enemy).disableWard).toBeFalsy();
    EXT.afterAction!(ctxOf(s, [{ ...attacks(m, enemy, 'fight'), damage: 0 } as GameEvent]), 0);
    expect(unitGrants(scenario, s, enemy).disableWard).toBeFalsy();
    EXT.afterAction!(ctxOf(s, [attacks(m, enemy, 'fight')]), 0);
    expect(unitGrants(scenario, s, enemy).disableWard).toBe(true);
    expect(
      s.effects?.find((e) => e.targetUnit === enemy.id && e.expires === 'battle'),
    ).toBeDefined();
  });

  it(`Crushing Coils (${CRUSHING_COILS_ID}): on 3+ an enemy Hero or Monster in combat has Strike-last`, () => {
    const s = summoned(SUMMON_VIPER_ID, WS.viper);
    const { m, enemy } = fightWith(s, WS.viper, 'Skink Starseer');
    const t = enterCombat(engine, s);
    expect(engine.decision(t)).toMatchObject({
      kind: 'reaction',
      options: expect.arrayContaining([
        expect.objectContaining({ abilityId: CRUSHING_COILS_ID, targets: [enemy.id] }),
      ]),
    });
    const use = {
      t: 'ability' as const,
      unit: m.id,
      abilityId: CRUSHING_COILS_ID,
      target: enemy.id,
    };
    const label = (pass: (d: number) => boolean) => (r: { events: GameEvent[] }) =>
      r.events.some(
        (x) => x.t === 'roll' && x.label.startsWith('Crushing Coils') && pass(x.dice[0]!),
      );
    const miss = applyUntil(
      engine,
      t,
      use,
      label((d) => d < 3),
    ).state;
    expect(unitGrants(scenario, miss, named(miss, enemy.name)).keywords).not.toContain(
      'STRIKE-LAST',
    );
    const hit = applyUntil(
      engine,
      t,
      use,
      label((d) => d >= 3),
    ).state;
    expect(unitGrants(scenario, hit, named(hit, enemy.name)).keywords).toContain('STRIKE-LAST');
  });

  it(`Bind and Bite (${BIND_AND_BITE_ID}): combat attacks crit on 4+ against a Strike-last target`, () => {
    const s = summoned(SUMMON_VIPER_ID, WS.viper);
    const { m, enemy } = fightWith(s, WS.viper, 'Kroxigor');
    const weapon = profileOf(scenario, m).weapons[0]!;
    const sit = { attacker: m, target: enemy, weapon, mode: 'fight' as const };
    expect(critOnOf(scenario, s, sit as never)).toBe(6);
    addEffectFor(s, CRUSHING_COILS_ID, m, enemy);
    expect(critOnOf(scenario, s, sit as never)).toBe(4);
  });

  it(`Locus of the Murder God (${LOCUS_ID}): -1 to wound against Daughters of Khaine Infantry wholly within 12"`, () => {
    const s = summoned(SUMMON_HEART_ID, WS.heart);
    const heart = s.units[manifestationUnitId(0, WS.heart)]!;
    const sisters = named(s, 'Blood Sisters');
    const krox = named(s, 'Kroxigor');
    placeUnit(scenario, s, heart.id, 30, 30);
    placeUnit(scenario, s, sisters.id, 30, 36);
    const weapon = profileOf(scenario, krox).weapons.find((w) => w.kind === 'melee')!;
    const mods = () =>
      attackModifiers(scenario, s, {
        attacker: krox,
        target: sisters,
        weapon,
        mode: 'fight',
      } as never).filter((x) => x.source === 'Locus of the Murder God');
    expect(mods()).toEqual([expect.objectContaining({ stat: 'wound', value: -1 })]);
    placeUnit(scenario, s, sisters.id, 30, 50);
    expect(mods()).toEqual([]);
  });
});

describe('The NPC plays Daughters of Khaine (DK8)', () => {
  const npc = (s: GameState) => DAUGHTERS_OF_KHAINE_NPC.chooseAction(engine, s, 0);
  /** The NPC's hero-phase pick once its other hero abilities are used up. */
  const buff = (s: GameState) => {
    let t = s;
    for (let i = 0; i < 6; i++) {
      const a = npc(t);
      if (
        a?.t !== 'ability' ||
        [STEED_OF_SHADOWS_ID, MINDRAZOR_ID, DANCE_OF_DOOM_ID].includes(a.abilityId)
      )
        return a;
      t = applyUntil(engine, t, a, () => true).state;
      while (engine.decision(t)?.kind !== 'main')
        t = engine.apply(t, engine.defaultAction(t)).state;
    }
    return npc(t);
  };

  it('uses a start-of-combat ability on the enemy it can reach', () => {
    const s = fresh();
    const sisters = named(s, 'Blood Sisters');
    const guard = named(s, 'Saurus Guard');
    keepOnly(s, [sisters.id, guard.id]);
    placeUnit(scenario, s, sisters.id, 20, 22);
    const edge = Math.max(...sisters.models.map((m) => m.x));
    placeUnit(scenario, s, guard.id, edge + 2.5, 22);
    const t = enterCombat(engine, s);
    expect(npc(t)).toEqual({
      t: 'ability',
      unit: sisters.id,
      abilityId: CRYSTAL_TOUCH_ID,
      target: guard.id,
    });
  });

  it('uses Paragon of Slaughter at its fight pick, on the Infantry unit in combat', () => {
    const s = fresh();
    const glad = named(s, 'High Gladiatrix');
    const sisters = named(s, 'Blood Sisters');
    const hags = named(s, 'Blood Hags');
    const guard = named(s, 'Saurus Guard');
    keepOnly(s, [glad.id, sisters.id, hags.id, guard.id]);
    placeUnit(scenario, s, glad.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 28);
    placeUnit(scenario, s, hags.id, 26, 22);
    const edge = Math.max(...named(s, hags.name).models.map((m) => m.x));
    placeUnit(scenario, s, guard.id, edge + 2, 22);
    const t = skipWindows(engine, enterCombat(engine, s));
    expect(engine.decision(t)).toMatchObject({ kind: 'fightPick', player: 0 });
    expect(npc(t)).toEqual({
      t: 'ability',
      unit: glad.id,
      abilityId: PARAGON_OF_SLAUGHTER_ID,
      target: hags.id,
    });
  });

  it('casts Steed of Shadows on a unit far from the enemy, Mindrazor or Dance of Doom near it', () => {
    const s = fresh();
    s.phase = 'hero';
    const morathi = named(s, 'Morathi-Khaine');
    const sisters = named(s, 'Blood Sisters');
    const kroxigor = named(s, 'Kroxigor');
    keepOnly(s, [morathi.id, sisters.id, kroxigor.id]);
    placeUnit(scenario, s, morathi.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 28);
    placeUnit(scenario, s, kroxigor.id, 50, 28);
    // The summons, which come before the buffs, have been tried this turn.
    s.players[0].spellsAttempted = [SUMMON_BLADEWIND_ID, SUMMON_VIPER_ID, SUMMON_HEART_ID];
    expect(buff(s)).toMatchObject({
      unit: morathi.id,
      abilityId: STEED_OF_SHADOWS_ID,
    });
    placeUnit(scenario, s, kroxigor.id, 30, 28);
    expect([DANCE_OF_DOOM_ID, MINDRAZOR_ID]).toContain(
      (buff(s) as { abilityId?: string }).abilityId,
    );
  });

  it('summons its endless spells before it casts a buff (GH227d)', () => {
    const s = fresh();
    s.phase = 'hero';
    const morathi = named(s, 'Morathi-Khaine');
    const sisters = named(s, 'Blood Sisters');
    const kroxigor = named(s, 'Kroxigor');
    keepOnly(s, [morathi.id, sisters.id, kroxigor.id]);
    placeUnit(scenario, s, morathi.id, 20, 22);
    placeUnit(scenario, s, sisters.id, 20, 28);
    placeUnit(scenario, s, kroxigor.id, 50, 28);
    const cast = (t: GameState): string[] => {
      const seen: string[] = [];
      for (let i = 0; i < 8; i++) {
        const a = npc(t);
        if (a?.t !== 'ability') break;
        seen.push(a.abilityId);
        t = structuredClone(t);
        t.players[0].spellsAttempted = [...(t.players[0].spellsAttempted ?? []), a.abilityId];
        if (![SUMMON_BLADEWIND_ID, SUMMON_VIPER_ID, SUMMON_HEART_ID].includes(a.abilityId)) {
          if (a.abilityId === STEED_OF_SHADOWS_ID) break;
          t = applyUntil(engine, t, a, () => true).state;
          while (engine.decision(t)?.kind !== 'main')
            t = engine.apply(t, engine.defaultAction(t)).state;
        }
      }
      return seen;
    };
    const spells = cast(s).filter((id) =>
      [SUMMON_BLADEWIND_ID, SUMMON_VIPER_ID, SUMMON_HEART_ID, STEED_OF_SHADOWS_ID].includes(id),
    );
    expect(spells).toEqual([
      SUMMON_BLADEWIND_ID,
      SUMMON_VIPER_ID,
      SUMMON_HEART_ID,
      STEED_OF_SHADOWS_ID,
    ]);
  });

  it('Shadow Leaps toward a far enemy, landing more than 9" away', () => {
    const s = fresh();
    s.phase = 'movement';
    const stalkers = named(s, 'Khainite Shadowstalkers');
    const kroxigor = named(s, 'Kroxigor');
    keepOnly(s, [stalkers.id, kroxigor.id]);
    placeUnit(scenario, s, stalkers.id, 10, 10);
    placeUnit(scenario, s, kroxigor.id, 40, 40);
    const leap = npc(s);
    expect(leap).toEqual({ t: 'ability', unit: stalkers.id, abilityId: SHADOW_LEAP_ID });
    const t = engine.apply(s, leap!).state;
    const place = npc(t);
    expect(place?.t).toBe('place');
    const after = engine.apply(t, place!).state;
    const moved = named(after, stalkers.name);
    expect(unitDistance(scenario, moved, named(after, kroxigor.name))).toBeGreaterThan(9);
    expect(unitDistance(scenario, moved, named(after, kroxigor.name))).toBeLessThan(16);
  });
});
