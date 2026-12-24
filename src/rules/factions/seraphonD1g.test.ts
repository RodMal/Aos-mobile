/**
 * D1g: the other 2026 Seraphon warscroll abilities, from data/factions/seraphon.json; readings
 * from I297. The Kroak list has a Kroxigor unit and a Saurus Scar-Veteran on Carnosaur.
 */
import { describe, expect, it } from 'vitest';
import {
  SERAPHON_PLACEHOLDER,
  SERAPHON_SUNCLAW_KROAK,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from '../../data/lists.js';
import { seraphonUnitsMain } from '../../ai/seraphonUnits.js';
import { chooseAction } from '../../ai/baseline.js';
import {
  abilitiesOf,
  abilityWeapon,
  chargeDiceCount,
  controlScoreBonusOf,
  controlScoreCap,
  critOnOf,
  saveRollRetaliation,
  wardsSaved,
  weaponAgainst,
  hasEffectiveKeyword,
  pileInTarget,
  unitGrants,
  shootDeclared,
  spellFocusOf,
  unbindFociOf,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { currentPlacement, enemiesInCombat, pointInReach, profileOf } from '../../engine/query.js';
import { endOfPhaseAbilities, startOfCombatAbilities } from '../../engine/anyPhase.js';
import {
  abilityShruggedOff,
  commandSurcharge,
  getAbility,
  rollReactionOptions,
} from '../../engine/abilities/effects.js';
import { pileInDistance } from '../../engine/movement.js';
import { RngCursor } from '../../engine/rng.js';
import { npcDeployPlacement } from '../../engine/deployment.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { magicOptionsForUnit, setUpManifestation } from '../../engine/abilities/magic.js';
import { asterismCount } from './seraphon.js';
import { askCalmAndCollected, answerCalmAndCollected } from './seraphonExtension.js';
import { EMPOWER_CELESTITE_ID } from './seraphonLores.js';
import { CHOSEN_HUNTER_TARGET_KEY, RAYS_OF_CHOTEC_ID } from './seraphonTraits.js';
import { weaponMods } from '../../engine/combat.js';
import { allocateDamage } from '../../engine/damage.js';
import { eligibleFighters } from '../../engine/eligibility.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  startGame,
  weapon,
} from '../../engine/test-helpers.js';
import type { Action, StepResult, UnitId } from '../../engine/types.js';
import {
  GOLDEN_ALMANAC_ID,
  answerSaurianAmbush,
  askSaurianAmbush,
  watchReptilianInstincts,
  answerReptilianInstincts,
  answerReptilianRage,
  THE_HUNT_BEGINS_ID,
  REPTILIAN_INSTINCTS_ID,
  CREST_OF_CHOTEC_ID,
  crestLineUnits,
  crestRange,
  stalkingThePrey,
  ARCANE_AUREOLE_ID,
  answerArcaneAureole,
  CELESTIAL_UNMAKING_ID,
  answerCometaryAlignment,
  cometaryAlignment,
  BEAM_EFFECT_ID,
  solarFocus,
  answerInspireCarnage,
  answerInspireCarnageEnemy,
  watchInspireCarnage,
  answerDeadlyCohesion,
  answerSwoopingAssault,
  askDeadlyCohesion,
  askSwoopingAssault,
  settleTerrawings,
  answerStarlightPriests,
  answerStarlightReturn,
  askStarlightSummons,
  answerChosenHunter,
  askChosenHunter,
  LORD_HALVE_EFFECT_ID,
  answerLordHalve,
  answerLordOfSpaceAndTime,
  askLordOfSpaceAndTime,
  storedTimePoints,
  ARCANE_DETERMINATION_ID,
  CAMOUFLAGE_EFFECT_ID,
  askResidualShocks,
  RESIDUAL_SHOCKS_KEY,
  COMMANDER_OF_THE_SKIES_ID,
  askDeadlyCargo,
  CHIEFS_CARGO_NO_RUN_ID,
  DEADLY_CARGO_KEY,
  COSMIC_ENGINE_EFFECT_ID,
  layBattleEffects,
  WARSPAWNED_EFFECT_ID,
  WARSPAWNED_ID,
  askBlotToad,
  BLOT_TOAD_KEY,
  BLOT_TOAD_TOKEN_ID,
  DISPERSED_FORMATION_IDS,
  hasBlotToad,
  SCENT_OF_BLOT_TOAD_ID,
  NOXIOUS_ROAR_ID,
  NOXIOUS_ROAR_EFFECT_ID,
  troglodonEndOfTurn,
  BLOODROAR_EFFECT_ID,
  bloodroarAfterAction,
  CRIMSON_FRENZY_ID,
  CHARGEBREAKERS_EFFECT_ID,
  CHARGEBREAKERS_ID,
  CUNNING_SKIRMISHERS_EFFECT_ID,
  CUPPED_HANDS_ID,
  DEAD_FOR_INNUMERABLE_AGES_EFFECT_ID,
  CUNNING_SKIRMISHERS_ID,
  DEVOUR_ID,
  ENFORCER_EFFECT_ID,
  ENFORCER_IDS,
  ENFORCER_USED,
  ENVENOMED_ID,
  FURY_OF_THE_PACK_EFFECT_ID,
  FURY_OF_THE_PACK_ID,
  FOCUSED_REALMSHAPING_ID,
  INVIGORATED_SEEN_ID,
  LEAPING_HORROR_ID,
  MIGHT_EFFECTS,
  MIGHT_KEY,
  MIGHT_OF_THE_OLD_ONES_ID,
  PRIESTLY_ATTENDANTS_ID,
  SACRED_EDIFICE_EFFECT_ID,
  SACRED_EDIFICE_ID,
  SCALED_PROTECTORS_EFFECT_ID,
  SCALED_PROTECTORS_ID,
  SCORCHED_ID,
  SCORCHING_SPLASH_ID,
  SHREDDING_CHARGE_ID,
  scorchingSplashAfterAction,
  sunAcolytes,
  sunAcolytesAfterAction,
  THICK_SCALES_IDS,
  VENOMITES_GONE_ID,
  hasVenomites,
  venomitesAfterAction,
  WINGS_OF_TEPOK_FLY_ID,
  WILL_OF_THE_SLANN_ID,
  WINGS_OF_TEPOK_ID,
} from './seraphonWarscrolls.js';
import { controlScores } from '../core/objectives.js';
import {
  GUIDED_BY_THE_STARS_ID,
  GUIDED_BY_THE_STARS_KEY,
  SERAPHON_EXTENSION,
} from './seraphonExtension.js';
import { ASTERISMS } from './seraphon.js';

const scenario = createScenario([
  { ...SERAPHON_SUNCLAW_KROAK, manifestationLore: undefined },
  SYLVANETH_LORDS_OF_THE_CLAN,
]);
const engine = createEngine(scenario);
const KROXIGOR = '0:3';
const CARNOSAUR = '0:4';
const WARRIORS = '0:5';
const BELTHANOS = '1:1';
const DRYADS = '1:6';

/** Only the units in `at`, placed there; round 2, no command points, `asterisms` witnessed. */
function arena(
  at: Record<string, [number, number]>,
  phase: GameState['phase'],
  asterisms: string[] = [],
): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  s.phase = phase;
  s.stack = [];
  s.round = 2;
  for (const p of [0, 1] as const) {
    s.players[p].cp = 0;
    s.players[p].usedOncePerTurn = [];
    s.players[p].usedOncePerBattle = [];
  }
  s.players[0].ext = {
    seraphon: {
      asterisms,
      stages: ['astromatrix', 'leyLines', 'realmshaper'],
      completed: [],
      spells: 0,
      roundUsed: [],
    },
  };
  return s;
}

describe('Thick Scales (c452-58ba-e612-df07, 0570-cf1b-37ea-1473; I297)', () => {
  const s = arena({ [KROXIGOR]: [30, 30], [WARRIORS]: [10, 10], [DRYADS]: [30, 50] }, 'shooting');
  const mods = (target: UnitId, w = weapon({ kind: 'ranged', range: 18, rend: 1 }), shoot = true) =>
    weaponMods(scenario, s, s.units[DRYADS]!, s.units[target]!, w, shoot ? 'shoot' : 'fight');

  it('is the Kroxigor’s, on both Kroxigor warscrolls', () => {
    expect(abilitiesOf(scenario, s.units[KROXIGOR]!).map((a) => a.id)).toContain(
      THICK_SCALES_IDS[0],
    );
    expect(THICK_SCALES_IDS).toHaveLength(2);
  });

  it('takes 1 from the Rend of shooting attacks that target the unit, and only those', () => {
    expect(mods(KROXIGOR).rend).toBe(-1);
    expect(mods(WARRIORS).rend).toBe(0);
    expect(mods(KROXIGOR, weapon({ rend: 1 }), false).rend).toBe(0);
  });
});

describe('Enforcer of the Great Plan (4a4c-b268-8ec0-3a38, 61ac-f0b3-3667-7b0f; I298)', () => {
  const ENFORCER = ENFORCER_IDS[1];
  // The Scar-Veteran within 1" of Belthanos, in the combat phase of `active`.
  const field = (opts: { asterisms?: string[]; active?: 0 | 1 } = {}) => {
    const s = arena({ [CARNOSAUR]: [30, 37], [BELTHANOS]: [30, 30] }, 'charge', opts.asterisms);
    s.active = opts.active ?? 0;
    return enterCombat(engine, s);
  };
  const option = (s: GameState) => {
    const d = engine.decision(s);
    if (d?.kind !== 'reaction' || d.player !== 0) return undefined;
    return d.options.find((o) => o.ability === 'pack' && o.abilityId === ENFORCER);
  };
  const use: Action = { t: 'ability', unit: CARNOSAUR, abilityId: ENFORCER };
  const relic = (s: GameState) => {
    const u = s.units[CARNOSAUR]!;
    const w = profileOf(scenario, u).weapons.find((x) => x.name === 'Relic Celestite Weapon')!;
    return abilityWeapon(scenario, s, u, w);
  };
  const jaws = (s: GameState) => {
    const u = s.units[CARNOSAUR]!;
    const w = profileOf(scenario, u).weapons.find((x) => x.name !== 'Relic Celestite Weapon')!;
    return abilityWeapon(scenario, s, u, w);
  };

  it('is offered at the start of either player’s combat phase, to the unit in combat', () => {
    expect(option(field())).toBeDefined();
    // In the enemy's combat phase, the enemy's window comes first; this player's is next.
    const enemyTurn = field({ active: 1 });
    expect(
      startOfCombatAbilities(scenario, enemyTurn, 0).some((o) => o.abilityId === ENFORCER),
    ).toBe(true);
    const apart = arena({ [CARNOSAUR]: [30, 50], [BELTHANOS]: [30, 30] }, 'charge');
    expect(option(enterCombat(engine, apart))).toBeUndefined();
  });

  it('gives the Relic Celestite Weapon Crit (2 Hits) and +X Attacks for the turn', () => {
    const before = relic(field());
    const r = engine.apply(field({ asterisms: ['Eye of Tepok', 'Jaws of Itzl'] }), use);
    const after = relic(r.state);
    expect(after.abilities.some((a) => a.t === 'crit2Hits')).toBe(true);
    expect(after.attacks.plus).toBe(before.attacks.plus + 2);
    expect(jaws(r.state).abilities.some((a) => a.t === 'crit2Hits')).toBe(false);
    expect(r.state.effects?.find((e) => e.id === ENFORCER_EFFECT_ID)?.expires).toBe('turn');
    expect(r.state.players[0].usedOncePerTurn).toContain(ENFORCER_USED);
    expect(option(r.state)).toBeUndefined();
  });

  it('adds no attacks with no asterism witnessed, but still gives Crit (2 Hits)', () => {
    const before = relic(field());
    const r = engine.apply(field(), use);
    expect(relic(r.state).attacks.plus).toBe(before.attacks.plus);
    expect(relic(r.state).abilities.some((a) => a.t === 'crit2Hits')).toBe(true);
  });

  it('the computer uses it when offered', () => {
    expect(chooseAction(engine, field())).toEqual(use);
  });
});

describe('Devour (5c88-899a-7a7b-c3c1; I600)', () => {
  const REVENANTS = '1:4';
  // The Scar-Veteran on Carnosaur in combat with Belthanos and the Dryads (and the Revenants).
  const field = (opts: { revenants?: boolean; dryads?: boolean } = {}) => {
    const at: Record<string, [number, number]> = { [CARNOSAUR]: [30, 37], [BELTHANOS]: [30, 30] };
    if (opts.dryads ?? true) at[DRYADS] = [37, 37];
    if (opts.revenants) at[REVENANTS] = [30, 43];
    const s = arena(at, 'charge');
    s.active = 0;
    s.units[CARNOSAUR]!.damage = 5;
    return enterCombat(engine, s);
  };
  const devour = (target: UnitId): Action => ({
    t: 'ability',
    unit: CARNOSAUR,
    abilityId: DEVOUR_ID,
    target,
  });
  const rolled = (r: StepResult): number[] =>
    r.events.flatMap((e) => (e.t === 'roll' && e.label === 'Devour' ? e.dice : []));
  const alive = (s: GameState, id: UnitId) => s.units[id]!.models.filter((m) => m.alive).length;

  it('is offered at the start of the combat phase against enemies in combat', () => {
    const s = field();
    expect(abilitiesOf(scenario, s.units[CARNOSAUR]!).map((a) => a.id)).toContain(DEVOUR_ID);
    const d = engine.decision(s);
    const o = d?.kind === 'reaction' ? d.options.find((x) => x.abilityId === DEVOUR_ID) : undefined;
    expect([...(o?.targets ?? [])].sort()).toEqual([BELTHANOS, DRYADS].sort());
  });

  it('rolls 3 dice against a unit of 10 or more, slays a model for each above its Health, and heals', () => {
    const s = field();
    expect(alive(s, DRYADS)).toBeGreaterThanOrEqual(10);
    const r = applyUntil(engine, s, devour(DRYADS), (x) => {
      const d = rolled(x);
      return d.length === 3 && d.filter((v) => v > 1).length === 2;
    });
    expect(alive(r.state, DRYADS)).toBe(alive(s, DRYADS) - 2);
    expect(r.state.units[CARNOSAUR]!.damage).toBe(3);
    expect(r.state.players[0].usedOncePerTurn).toContain(DEVOUR_ID);
  });

  it('rolls 1 dice against a smaller unit, and nothing is slain on a roll not above its Health', () => {
    const s = field({ revenants: true });
    const r = applyUntil(engine, s, devour(REVENANTS), (x) => rolled(x)[0] === 1);
    expect(rolled(r)).toHaveLength(1);
    expect(alive(r.state, REVENANTS)).toBe(alive(s, REVENANTS));
    expect(r.state.units[CARNOSAUR]!.damage).toBe(5);
  });

  it('the computer devours where it slays the most points, and never a Health 6+ unit alone', () => {
    const r = field();
    r.players[0].usedOncePerTurn = [ENFORCER_USED];
    expect(chooseAction(engine, r)).toEqual(devour(DRYADS));
    const alone = field({ dryads: false });
    alone.players[0].usedOncePerTurn = [ENFORCER_USED];
    expect(chooseAction(engine, alone)).not.toMatchObject({ abilityId: DEVOUR_ID });
  });
});

describe('Wings of Tepok (6ae0-72fc-04af-4b7b; I601)', () => {
  const pScenario = createScenario([SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN]);
  const pEngine = createEngine(pScenario);
  const KROX = '0:2';
  const PWARRIORS = '0:5';
  const STARPRIEST = '0:6';
  const field = (at: Record<string, [number, number]>) => {
    const s = editable(startGame(pEngine, 1));
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(pScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'hero';
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerTurn = [];
    return s;
  };
  const wingsOf = (s: GameState) =>
    pEngine
      .unitOptions(s, STARPRIEST)
      .find((o) => o.t === 'ability' && o.abilityId === WINGS_OF_TEPOK_ID);
  const wings = (target: UnitId): Action => ({
    t: 'ability',
    unit: STARPRIEST,
    abilityId: WINGS_OF_TEPOK_ID,
    target,
  });
  const rolled = (r: StepResult): number[] =>
    r.events.flatMap((e) => (e.t === 'roll' && e.label === 'Wings of Tepok' ? e.dice : []));

  it('is the Starpriest’s, in its own hero phase, on Seraphon units wholly within 12"', () => {
    const s = field({ [STARPRIEST]: [30, 30], [KROX]: [30, 38], [PWARRIORS]: [30, 60] });
    const o = wingsOf(s);
    expect(o && o.t === 'ability' ? [...o.targets].sort() : []).toEqual([KROX, STARPRIEST].sort());
    const enemyTurn = { ...s, active: 1 as const };
    expect(wingsOf(enemyTurn)).toBeUndefined();
  });

  it('gives Fly until the start of the next turn on a 2+, and nothing on a 1', () => {
    const s = field({ [STARPRIEST]: [30, 30], [KROX]: [30, 38] });
    const hit = applyUntil(pEngine, s, wings(KROX), (r) => rolled(r)[0] === 2);
    expect(hasEffectiveKeyword(pScenario, hit.state, hit.state.units[KROX]!, 'FLY')).toBe(true);
    expect(hit.state.effects?.find((e) => e.id === WINGS_OF_TEPOK_FLY_ID)?.expires).toBe(
      'startOfNextTurn',
    );
    expect(wingsOf(hit.state)).toBeUndefined();
    const miss = applyUntil(pEngine, s, wings(KROX), (r) => rolled(r)[0] === 1);
    expect(hasEffectiveKeyword(pScenario, miss.state, miss.state.units[KROX]!, 'FLY')).toBe(false);
    expect(miss.state.players[0].usedOncePerTurn).toContain(WINGS_OF_TEPOK_ID);
  });

  it('the computer gives Fly to the unit worth the most that does not fly', () => {
    const s = field({ [STARPRIEST]: [30, 30], [KROX]: [30, 38] });
    expect(seraphonUnitsMain(pEngine, s, 0)).toEqual(wings(KROX));
  });
});

describe('Envenomed and Entangled (dc86-41e3-0076-73f1; I602)', () => {
  const HUNTERS = '0:1';
  // The Hunters 8" from the Dryads, Belthanos out of their sight range, in the shooting phase.
  const field = () => {
    const s = arena({ [HUNTERS]: [30, 22], [DRYADS]: [30, 30], [BELTHANOS]: [60, 60] }, 'shooting');
    s.active = 0;
    return s;
  };
  const shot = () => {
    const s = field();
    const weaponId = engine
      .targetOptions(s, HUNTERS, 'shoot')
      .filter((o) => o.weaponName === 'Bolas or Dartpipe')
      .find((o) => o.targets.some((t) => t.unit === DRYADS))!.weaponId;
    let after = engine.apply(s, {
      t: 'shoot',
      unit: HUNTERS,
      allocations: [{ weaponId, target: DRYADS }],
    }).state;
    // The Dryads' own reactions to the damage are passed, back to the shooting player's turn.
    while (engine.decision(after)?.kind === 'reaction') {
      after = engine.apply(after, { t: 'pass' }).state;
    }
    return after;
  };
  const optionOf = (s: GameState) =>
    engine.unitOptions(s, HUNTERS).find((o) => o.t === 'ability' && o.abilityId === ENVENOMED_ID);
  const env = (target: UnitId): Action => ({
    t: 'ability',
    unit: HUNTERS,
    abilityId: ENVENOMED_ID,
    target,
  });
  const rolled = (r: StepResult): number[] =>
    r.events.flatMap((e) =>
      e.t === 'roll' && e.label === 'Envenomed and Entangled' ? e.dice : [],
    );

  it('is offered once the Hunters’ Bolas or Dartpipe has shot, on the units it shot at', () => {
    expect(optionOf(field())).toBeUndefined();
    const o = optionOf(shot());
    expect(o && o.t === 'ability' ? o.targets : []).toEqual([DRYADS]);
  });

  it('on a 3+ the target rolls 1 charge dice fewer until the next turn; nothing on a 2', () => {
    const s = shot();
    const hit = applyUntil(engine, s, env(DRYADS), (r) => rolled(r)[0] === 3);
    expect(chargeDiceCount(scenario, hit.state, hit.state.units[DRYADS]!)).toBe(1);
    expect(hit.state.effects?.find((e) => e.id === ENVENOMED_ID)?.expires).toBe('startOfNextTurn');
    expect(optionOf(hit.state)).toBeUndefined();
    const miss = applyUntil(engine, s, env(DRYADS), (r) => rolled(r)[0] === 2);
    expect(chargeDiceCount(scenario, miss.state, miss.state.units[DRYADS]!)).toBe(2);
  });

  it('the computer uses it on a unit the Hunters shot', () => {
    expect(chooseAction(engine, shot())).toEqual(env(DRYADS));
  });
});

describe('Scaled Protectors, Sunblood Pack (0c76-2101-7a61-c56c; I603)', () => {
  const PACK = '0:7';
  const field = (at: Record<string, [number, number]>) => {
    const s = arena(at, 'hero');
    s.active = 0;
    return s;
  };
  const optionOf = (s: GameState) =>
    engine
      .unitOptions(s, PACK)
      .find((o) => o.t === 'ability' && o.abilityId === SCALED_PROTECTORS_ID);
  const use: Action = { t: 'ability', unit: PACK, abilityId: SCALED_PROTECTORS_ID };

  it('is offered in the pack’s own hero phase only, once a turn for the army', () => {
    const s = field({ [PACK]: [30, 30], [DRYADS]: [30, 50] });
    expect(optionOf(s)).toBeDefined();
    expect(optionOf({ ...s, active: 1 })).toBeUndefined();
    expect(optionOf({ ...s, phase: 'shooting' })).toBeUndefined();
    const after = engine.apply(s, use).state;
    expect(optionOf(after)).toBeUndefined();
  });

  it('makes the pack’s save rolls ignore modifiers until the start of the next turn', () => {
    const s = field({ [PACK]: [30, 30], [DRYADS]: [30, 50] });
    expect(unitGrants(scenario, s, s.units[PACK]!).ignoreSaveModifiers).toBeFalsy();
    const after = engine.apply(s, use).state;
    expect(unitGrants(scenario, after, after.units[PACK]!).ignoreSaveModifiers).toBe(true);
    expect(unitGrants(scenario, after, after.units[DRYADS]!).ignoreSaveModifiers).toBeFalsy();
    expect(after.effects?.find((e) => e.id === SCALED_PROTECTORS_EFFECT_ID)?.expires).toBe(
      'startOfNextTurn',
    );
  });

  it('the computer uses it with an enemy within 12", and not with none near', () => {
    expect(seraphonUnitsMain(engine, field({ [PACK]: [30, 30], [DRYADS]: [30, 38] }), 0)).toEqual(
      use,
    );
    expect(
      seraphonUnitsMain(engine, field({ [PACK]: [10, 10], [DRYADS]: [50, 55] }), 0),
    ).toBeNull();
  });
});

describe('Venomites, Sunblood Pack (0c9a-83a3-310f-ca7b; I604)', () => {
  const PACK = '0:7';
  const s = arena({ [PACK]: [30, 30], [DRYADS]: [30, 32] }, 'combat');
  const melee = weapon({ kind: 'melee', range: 1 });
  const hitMod = (state: GameState, mode: 'fight' | 'shoot' = 'fight') =>
    weaponMods(scenario, state, state.units[DRYADS]!, state.units[PACK]!, melee, mode).hit;
  const attacked = (state: GameState, save: number[]): GameState => {
    const ctx = {
      scenario,
      s: JSON.parse(JSON.stringify(state)) as GameState,
      events: [
        {
          t: 'attacks',
          attacker: DRYADS,
          target: PACK,
          weapon: 'Wracking Talons',
          mode: 'fight',
          attacks: save.length,
          hits: save.length,
          crits: 0,
          wounds: save.length,
          unsaved: 0,
          mortal: 0,
          damage: 0,
          warded: 0,
          dice: { hit: [], wound: [], save, ward: [] },
        },
      ],
      rng: undefined as never,
    } as Ctx;
    venomitesAfterAction(ctx, 0);
    return ctx.s;
  };

  it('takes 1 from hit rolls for combat attacks on the pack while it has its Venomites', () => {
    expect(hasVenomites(scenario, s, s.units[PACK]!)).toBe(true);
    expect(hitMod(s)).toBe(-1);
    expect(hitMod(s, 'shoot')).toBe(0);
  });

  it('loses the Venomites for the battle on an unmodified save roll of 1, and not otherwise', () => {
    const kept = attacked(s, [2, 6, 4]);
    expect(hasVenomites(scenario, kept, kept.units[PACK]!)).toBe(true);
    const gone = attacked(s, [5, 1]);
    expect(hasVenomites(scenario, gone, gone.units[PACK]!)).toBe(false);
    expect(gone.effects?.find((e) => e.id === VENOMITES_GONE_ID)?.expires).toBe('battle');
    expect(hitMod(gone)).toBe(0);
  });
});

describe('Sacred Edifice, Realmshaper Engine (a2c5-1d2c-f359-001d; I605)', () => {
  const TERRAIN = '0:terrain';
  // Saurus Warriors fighting the Dryads 6" from the Realmshaper; Belthanos 20" away.
  const field = (dryadsAt: [number, number] = [36, 30]) =>
    enterCombat(
      engine,
      arena(
        {
          [TERRAIN]: [30, 30],
          [WARRIORS]: [dryadsAt[0], dryadsAt[1] + 2],
          [DRYADS]: dryadsAt,
          [BELTHANOS]: [30, 55],
        },
        'charge',
      ),
    );
  const offered = (s: GameState) =>
    startOfCombatAbilities(scenario, s, 0).some((o) => o.abilityId === SACRED_EDIFICE_ID);
  const use: Action = { t: 'ability', unit: TERRAIN, abilityId: SACRED_EDIFICE_ID };
  const hit = (s: GameState, attacker: UnitId, target: UnitId) =>
    weaponMods(
      scenario,
      s,
      s.units[attacker]!,
      s.units[target]!,
      weapon({ kind: 'melee', range: 1 }),
      'fight',
    ).hit;

  it('is offered at the start of the combat phase with an enemy unit within 9"', () => {
    expect(offered(field())).toBe(true);
    expect(offered(field([60, 10]))).toBe(false);
  });

  it('gives Seraphon combat attacks +1 to hit against the enemy units within 9" for the turn', () => {
    const s = field();
    const before = hit(s, WARRIORS, DRYADS);
    const after = engine.apply(s, use).state;
    expect(hit(after, WARRIORS, DRYADS)).toBe(before + 1);
    expect(hit(after, DRYADS, WARRIORS)).toBe(hit(s, DRYADS, WARRIORS));
    expect(
      after.effects?.some((e) => e.id === SACRED_EDIFICE_EFFECT_ID && e.targetUnit === BELTHANOS),
    ).toBe(false);
    expect(after.effects?.find((e) => e.id === SACRED_EDIFICE_EFFECT_ID)?.expires).toBe('turn');
    expect(offered(after)).toBe(false);
  });

  it('the computer uses it when offered', () => {
    expect(chooseAction(engine, field())).toEqual(use);
  });
});

describe('Aggradon Lancers (368b-40e7-fe7b-884f, e9ee-bb96-f756-7cce; I606, I607)', () => {
  const pScenario = createScenario([SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN]);
  const pEngine = createEngine(pScenario);
  const LANCERS = '0:4';
  const field = (at: Record<string, [number, number]>, phase: GameState['phase']) => {
    const s = editable(startGame(pEngine, 1));
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(pScenario, s, id, x, y);
    s.active = 0;
    s.phase = phase;
    s.stack = [];
    s.round = 2;
    for (const p of [0, 1] as const) {
      s.players[p].cp = 0;
      s.players[p].usedOncePerTurn = [];
    }
    return s;
  };

  describe('Shredding Charge (I607)', () => {
    // The Lancers have charged into the Dryads; Belthanos is 30" away.
    const charged = (lancersCharged = true) => {
      const s = field(
        { [LANCERS]: [30, 30], [DRYADS]: [30, 33.5], [BELTHANOS]: [30, 70] },
        'charge',
      );
      s.units[LANCERS]!.charged = lancersCharged;
      // No rage dice, so the mortal damage is allocated at once (no Fight Through the Pain).
      s.players[1].rageDice = 0;
      return s;
    };
    const shredOf = (s: GameState) =>
      pEngine
        .unitOptions(s, LANCERS)
        .find((o) => o.t === 'ability' && o.abilityId === SHREDDING_CHARGE_ID);
    const shred: Action = {
      t: 'ability',
      unit: LANCERS,
      abilityId: SHREDDING_CHARGE_ID,
      target: DRYADS,
    };
    const rolled = (r: StepResult): number[] =>
      r.events.flatMap((e) => (e.t === 'roll' && e.label === 'Shredding Charge' ? e.dice : []));
    const mortal = (r: StepResult): number =>
      r.events
        .filter((e) => e.t === 'damage' && e.unit === DRYADS && e.source === 'Shredding Charge')
        .reduce((n, e) => n + (e.t === 'damage' ? e.amount : 0), 0);

    it('is offered in the charge phase to Lancers that charged, on enemy units within 1"', () => {
      const s = charged();
      const o = shredOf(s);
      expect(o && o.t === 'ability' ? o.targets : []).toEqual([DRYADS]);
      expect(shredOf(charged(false))).toBeUndefined();
    });

    it('rolls a dice per model within 3", +1 against Infantry, 1 mortal damage per 4+', () => {
      const s = charged();
      const before = s.units[DRYADS]!.damage;
      const near = s.units[LANCERS]!.models.filter((m) => m.alive !== false).length;
      const r = pEngine.apply(s, shred);
      const dice = rolled(r);
      expect(dice.length).toBeGreaterThan(0);
      expect(dice.length).toBeLessThanOrEqual(near);
      // The Dryads are Infantry, so each 3+ is a 4+ after the +1.
      expect(mortal(r)).toBe(dice.filter((d) => d >= 3).length);
      const dead = r.state.units[DRYADS]!.models.filter((m) => m.alive === false).length;
      expect(
        dead * profileOf(pScenario, r.state.units[DRYADS]!).health +
          r.state.units[DRYADS]!.damage -
          before,
      ).toBe(mortal(r));
      expect(r.state.players[0].usedOncePerTurn).toContain(SHREDDING_CHARGE_ID);
      expect(shredOf(r.state)).toBeUndefined();
    });

    it('the computer uses it once the Lancers have charged', () => {
      expect(seraphonUnitsMain(pEngine, charged(), 0)).toEqual(shred);
    });
  });

  describe('Invigorated by Slaughter (I606)', () => {
    it('heals D3 once the Lancers’ Fight ability is resolved, once a fight', () => {
      const s = field({ [LANCERS]: [30, 30], [DRYADS]: [30, 33.5] }, 'combat');
      s.units[LANCERS]!.damage = 4;
      s.units[LANCERS]!.charged = true;
      let r = pEngine.apply(s, { t: 'fight', unit: LANCERS });
      const events = [...r.events];
      for (let i = 0; i < 30; i++) {
        const d = pEngine.decision(r.state);
        if (!d || d.kind === 'fightPick' || d.kind === 'main') break;
        r = pEngine.apply(r.state, pEngine.defaultAction(r.state));
        events.push(...r.events);
      }
      const heals = events.flatMap((e) =>
        e.t === 'roll' && e.label?.startsWith('Invigorated by Slaughter') ? e.dice : [],
      );
      expect(heals).toHaveLength(1);
      expect(heals[0]).toBeGreaterThanOrEqual(1);
      expect(heals[0]).toBeLessThanOrEqual(3);
      expect(r.state.units[LANCERS]!.damage).toBe(4 - heals[0]!);
      expect(
        r.state.effects?.some((e) => e.id === INVIGORATED_SEEN_ID && e.targetUnit === LANCERS),
      ).toBe(true);
    });
  });
});

describe('Cunning Skirmishers, Skinks (28a3-27b7-edaf-4be2; I608)', () => {
  const pScenario = createScenario([SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN]);
  const pEngine = createEngine(pScenario);
  const SKINKS = '0:7';
  const PWARRIORS = '0:5';
  // The Skinks in combat with the Dryads and Belthanos (a Monster); the Warriors optionally too.
  const field = (withWarriors: boolean) => {
    const at: Record<string, [number, number]> = {
      [SKINKS]: [30, 30],
      [DRYADS]: [30, 33],
      [BELTHANOS]: [38, 30],
    };
    if (withWarriors) at[PWARRIORS] = [30, 36.5];
    const s = editable(startGame(pEngine, 1));
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(pScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'charge';
    s.stack = [];
    s.round = 2;
    for (const p of [0, 1] as const) {
      s.players[p].cp = 0;
      s.players[p].usedOncePerTurn = [];
    }
    return enterCombat(pEngine, s);
  };
  const offer = (s: GameState) =>
    startOfCombatAbilities(pScenario, s, 0).find((o) => o.abilityId === CUNNING_SKIRMISHERS_ID);
  const use: Action = {
    t: 'ability',
    unit: SKINKS,
    abilityId: CUNNING_SKIRMISHERS_ID,
    target: DRYADS,
  };

  it('is offered at the start of the combat phase on non-Monster enemy units in combat', () => {
    const s = field(false);
    expect(s.units[BELTHANOS]!.status).toBe('battlefield');
    expect(offer(s)?.targets).toEqual([DRYADS]);
  });

  it('makes the target pile in toward the Skinks for the rest of the turn', () => {
    const s = field(true);
    const after = pEngine.apply(s, use).state;
    expect(pileInTarget(pScenario, after, after.units[DRYADS]!)).toBe(SKINKS);
    expect(pileInTarget(pScenario, after, after.units[BELTHANOS]!)).toBeUndefined();
    expect(after.effects?.find((e) => e.id === CUNNING_SKIRMISHERS_EFFECT_ID)?.expires).toBe(
      'turn',
    );
    expect(after.players[0].usedOncePerTurn).toContain(CUNNING_SKIRMISHERS_ID);
    expect(offer(after)).toBeUndefined();
  });

  it('the computer uses it only on an enemy also in combat with another of its units', () => {
    expect(chooseAction(pEngine, field(true))).toEqual(use);
    expect(chooseAction(pEngine, field(false))).not.toEqual(use);
  });
});

describe('Spawn of Chotec (9764-2d50-41d4-3c55, 5eb9-96c3-95d5-dd6e; I609, I610)', () => {
  const pScenario = createScenario([SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN]);
  const pEngine = createEngine(pScenario);
  const SPAWN = '0:8';
  const field = (phase: GameState['phase']) => {
    const s = editable(startGame(pEngine, 1));
    keepOnly(s, [SPAWN, DRYADS, BELTHANOS]);
    placeUnit(pScenario, s, SPAWN, 30, 30);
    placeUnit(pScenario, s, DRYADS, 30, 42);
    placeUnit(pScenario, s, BELTHANOS, 45, 42);
    s.active = 0;
    s.phase = phase;
    s.stack = [];
    s.round = 2;
    for (const p of [0, 1] as const) s.players[p].usedOncePerTurn = [];
    return s;
  };
  /** The state after `player`'s action whose attack events are `events`. */
  const after = (
    state: GameState,
    run: (ctx: Ctx, player: 0 | 1) => void,
    player: 0 | 1,
    events: { attacker: UnitId; target: UnitId; mode: 'shoot' | 'fight'; save?: number[] }[],
  ): GameState => {
    const ctx = {
      scenario: pScenario,
      s: JSON.parse(JSON.stringify(state)) as GameState,
      events: events.map((e) => ({
        t: 'attacks',
        attacker: e.attacker,
        target: e.target,
        weapon: 'Weapon',
        mode: e.mode,
        attacks: 1,
        hits: 1,
        crits: 0,
        wounds: 1,
        unsaved: 0,
        mortal: 0,
        damage: 0,
        warded: 0,
        dice: { hit: [], wound: [], save: e.save ?? [], ward: [] },
      })),
      rng: undefined as never,
    } as Ctx;
    run(ctx, player);
    return ctx.s;
  };

  describe('Scorching Splash (I609)', () => {
    const shot = (targets: UnitId[]) =>
      after(
        field('shooting'),
        scorchingSplashAfterAction,
        0,
        targets.map((target) => ({ attacker: SPAWN, target, mode: 'shoot' as const })),
      );
    const splashOf = (s: GameState) =>
      pEngine
        .unitOptions(s, SPAWN)
        .find((o) => o.t === 'ability' && o.abilityId === SCORCHING_SPLASH_ID);
    const splash: Action = {
      t: 'ability',
      unit: SPAWN,
      abilityId: SCORCHING_SPLASH_ID,
      target: DRYADS,
    };
    const rolled = (r: StepResult): number[] =>
      r.events.flatMap((e) => (e.t === 'roll' && e.label === 'Scorching Splash' ? e.dice : []));
    const melee = weapon({ kind: 'melee', range: 1 });
    const hitWith = (s: GameState, allOutAttack: boolean) =>
      weaponMods(pScenario, s, s.units[DRYADS]!, s.units[SPAWN]!, melee, 'fight', {
        allOutAttack,
      }).hit;

    it('is offered on the one unit all of the Spawn’s shooting attacks targeted', () => {
      expect(splashOf(field('shooting'))).toBeUndefined();
      const o = splashOf(shot([DRYADS, DRYADS]));
      expect(o && o.t === 'ability' ? o.targets : []).toEqual([DRYADS]);
      expect(splashOf(shot([DRYADS, BELTHANOS]))).toBeUndefined();
    });

    it('on a 4+ (+1 for 5 or more models) the target is Scorched for the battle', () => {
      const s = shot([DRYADS]);
      expect(s.units[DRYADS]!.models.filter((m) => m.alive).length).toBeGreaterThanOrEqual(5);
      const hit = applyUntil(pEngine, s, splash, (r) => rolled(r)[0] === 3);
      const scorched = hit.state;
      expect(hasEffectiveKeyword(pScenario, scorched, scorched.units[DRYADS]!, 'SCORCHED')).toBe(
        true,
      );
      expect(scorched.effects?.find((e) => e.id === SCORCHED_ID)?.expires).toBe('battle');
      expect(hitWith(s, true)).toBe(hitWith(s, false) + 1);
      expect(hitWith(scorched, true)).toBe(hitWith(scorched, false));
      expect(unitGrants(pScenario, scorched, scorched.units[DRYADS]!).ignorePositiveHitWound).toBe(
        true,
      );
      const miss = applyUntil(pEngine, s, splash, (r) => rolled(r)[0] === 2);
      expect(miss.state.effects?.some((e) => e.id === SCORCHED_ID)).toBe(false);
      expect(miss.state.players[0].usedOncePerTurn).toContain(SCORCHING_SPLASH_ID);
    });

    it('the computer uses it once the Spawn has shot', () => {
      expect(seraphonUnitsMain(pEngine, shot([DRYADS]), 0)).toEqual(splash);
    });
  });

  describe('Sun Acolytes (I610)', () => {
    const hitBy = (s: GameState, save: number[]) =>
      after(s, sunAcolytesAfterAction, 0, [
        { attacker: DRYADS, target: SPAWN, mode: 'fight', save },
      ]);

    it('adds 1 to the control score per Sun Acolyte, losing one per save roll of 1', () => {
      const s = field('combat');
      const spawn = (t: GameState) => t.units[SPAWN]!;
      expect(controlScoreBonusOf(pScenario, s, spawn(s))).toBe(3);
      expect(controlScoreCap(s, spawn(s), pScenario)).toBe(Infinity);
      const one = hitBy(s, [4, 2, 6]);
      expect(sunAcolytes(one, spawn(one))).toBe(3);
      const two = hitBy(s, [1, 5, 1]);
      expect(sunAcolytes(two, spawn(two))).toBe(1);
      expect(controlScoreBonusOf(pScenario, two, spawn(two))).toBe(1);
      expect(controlScoreCap(two, spawn(two), pScenario)).toBe(Infinity);
      const none = hitBy(two, [1, 1]);
      expect(sunAcolytes(none, spawn(none))).toBe(0);
      expect(controlScoreBonusOf(pScenario, none, spawn(none))).toBe(0);
      expect(controlScoreCap(none, spawn(none), pScenario)).toBe(1);
    });
  });
});

describe('Fury of the Pack, Saurus Scar-Veteran on Aggradon (ef31-fded-f0c3-5994; I611)', () => {
  const pScenario = createScenario([SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN]);
  const pEngine = createEngine(pScenario);
  const VETERAN = '0:3';
  const LANCERS = '0:4';
  // The Lancers in combat with the Dryads, `slain` of their models slain; the Scar-Veteran
  // `vetY` (behind them), `cp` command points.
  const field = (opts: { cp?: number; slain?: number; vetY?: number } = {}) => {
    const at: Record<string, [number, number]> = {
      [VETERAN]: [30, opts.vetY ?? 23],
      [LANCERS]: [30, 30],
      [DRYADS]: [30, 33.5],
    };
    const s = editable(startGame(pEngine, 1));
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(pScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'charge';
    s.stack = [];
    s.round = 2;
    for (const p of [0, 1] as const) {
      s.players[p].cp = 0;
      s.players[p].usedOncePerTurn = [];
    }
    s.players[0].cp = opts.cp ?? 1;
    const lancers = s.units[LANCERS]!;
    for (let i = 0; i < (opts.slain ?? 0); i++)
      lancers.models[lancers.models.length - 1 - i]!.alive = false;
    return enterCombat(pEngine, s);
  };
  const offer = (s: GameState) =>
    startOfCombatAbilities(pScenario, s, 0).find((o) => o.abilityId === FURY_OF_THE_PACK_ID);
  const use: Action = {
    t: 'ability',
    unit: VETERAN,
    abilityId: FURY_OF_THE_PACK_ID,
    target: LANCERS,
  };
  const weaponOf = (s: GameState, name: string) => {
    const u = s.units[LANCERS]!;
    const w = profileOf(pScenario, u).weapons.find((x) => x.name === name)!;
    return abilityWeapon(pScenario, s, u, w);
  };
  const JAWS = "Aggradon's Jaws and Talons";
  const LANCES = 'Celestite Cavalry Weapon';

  it('is offered at the start of the combat phase, for 1 CP, on Lancers wholly within 12"', () => {
    expect(offer(field())?.targets).toEqual([LANCERS]);
    expect(offer(field())?.cost).toBe(1);
    expect(offer(field({ cp: 0 }))).toBeUndefined();
    expect(offer(field({ vetY: 5 }))).toBeUndefined();
  });

  it('gives the Companion weapons +1 Attacks per slain model for the turn, and no commands', () => {
    const s = field({ slain: 2 });
    const jaws = weaponOf(s, JAWS).attacks.plus;
    const lances = weaponOf(s, LANCES).attacks.plus;
    const after = pEngine.apply(s, use).state;
    expect(after.players[0].cp).toBe(0);
    expect(weaponOf(after, JAWS).attacks.plus).toBe(jaws + 2);
    expect(weaponOf(after, LANCES).attacks.plus).toBe(lances);
    expect(after.effects?.find((e) => e.id === FURY_OF_THE_PACK_EFFECT_ID)?.expires).toBe('turn');
    expect(unitGrants(pScenario, after, after.units[LANCERS]!).cannotUseCommands).toBe(true);
    expect(after.players[0].usedOncePerTurn).toContain(FURY_OF_THE_PACK_ID);
    expect(offer(after)).toBeUndefined();
  });

  it('adds nothing while no model is slain, and counts models slain later', () => {
    const s = field();
    const jaws = weaponOf(s, JAWS).attacks.plus;
    const after = editable(pEngine.apply(s, use).state);
    expect(weaponOf(after, JAWS).attacks.plus).toBe(jaws);
    after.units[LANCERS]!.models[0]!.alive = false;
    expect(weaponOf(after, JAWS).attacks.plus).toBe(jaws + 1);
  });

  it('the computer uses it once the Lancers have lost a model, and not before', () => {
    expect(chooseAction(pEngine, field({ slain: 1 }))).toEqual(use);
    expect(chooseAction(pEngine, field())).not.toEqual(use);
  });
});

describe('Chargebreakers, Kroxigor (ec7a-f8c3-9283-3c03; I612)', () => {
  // The Dryads have charged the Kroxigor in the Sylvaneth charge phase, which has finished.
  const field = (opts: { charged?: boolean; kroxCharged?: boolean } = {}) => {
    const s = arena(
      { [KROXIGOR]: [30, 30], [DRYADS]: [30, 33.5], [BELTHANOS]: [30, 70] },
      'charge',
    );
    s.active = 1;
    s.units[DRYADS]!.charged = opts.charged ?? true;
    s.units[KROXIGOR]!.charged = opts.kroxCharged ?? false;
    const options = endOfPhaseAbilities(scenario, s, 0);
    if (options.length > 0) {
      s.stack = [{ t: 'endPhase' }, { t: 'reaction', player: 0, options, trigger: 'phase:charge' }];
    }
    return s;
  };
  const offer = (s: GameState) =>
    endOfPhaseAbilities(scenario, s, 0).find((o) => o.abilityId === CHARGEBREAKERS_ID);
  const use: Action = { t: 'ability', unit: KROXIGOR, abilityId: CHARGEBREAKERS_ID };
  const melee = (s: GameState) => {
    const u = s.units[KROXIGOR]!;
    return profileOf(scenario, u)
      .weapons.filter((w) => w.kind === 'melee')
      .map((w) => abilityWeapon(scenario, s, u, w).damage.plus);
  };
  const shifted = (s: GameState, dy: number) => {
    const p = currentPlacement(s.units[KROXIGOR]!);
    return { ...p, models: p.models.map((m) => ({ ...m, y: m.y + dy })) };
  };

  it('is offered once the enemy charge phase is over, to Kroxigor in combat with a charger', () => {
    expect(offer(field())?.unit).toBe(KROXIGOR);
    expect(offer(field({ charged: false }))).toBeUndefined();
    expect(offer(field({ kroxCharged: true }))).toBeUndefined();
  });

  it('gives +1 Damage to its melee weapons for the turn and a 3" move ending in combat', () => {
    const s = field();
    const before = melee(s);
    const r = engine.apply(s, use);
    expect(melee(r.state)).toEqual(before.map((d) => d + 1));
    expect(r.state.effects?.find((e) => e.id === CHARGEBREAKERS_EFFECT_ID)?.expires).toBe('turn');
    expect(r.state.players[0].usedOncePerTurn).toContain(CHARGEBREAKERS_ID);
    const d = engine.decision(r.state);
    expect(d?.kind === 'place' && d.reason === 'normal' && d.unit === KROXIGOR).toBe(true);
    // Staying put keeps it in combat with the Dryads; backing off 3" does not.
    expect(engine.checkPlacement(r.state, shifted(r.state, 0))).toEqual([]);
    expect(
      engine
        .checkPlacement(r.state, shifted(r.state, -3))
        .some((v) => v.code === 'STILL_IN_COMBAT'),
    ).toBe(true);
    const done = engine.apply(r.state, { t: 'place', placement: shifted(r.state, 0) });
    expect(offer(done.state)).toBeUndefined();
  });

  it('the computer uses it and keeps the Kroxigor in combat', () => {
    const s = field();
    expect(chooseAction(engine, s)).toEqual(use);
    const r = engine.apply(s, use);
    const a = chooseAction(engine, r.state);
    expect(a.t).toBe('place');
    if (a.t === 'place') expect(engine.checkPlacement(r.state, a.placement)).toEqual([]);
  });
});

describe('Priestly Attendants, Slann Starmaster (c2fa-66b5-490a-2a7c; I613)', () => {
  // A test army with a Slann Starmaster: no list of the app's has one.
  const slannScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-slann-test',
      title: 'Seraphon: Slann test',
      units: [
        { name: 'Slann Starmaster', regiment: 0, general: true },
        { name: 'Skink Starpriest', regiment: 0 },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const sEngine = createEngine(slannScenario);
  const SLANN = '0:0';
  const PRIEST = '0:1';
  const SAURUS = '0:2';
  const field = (priestAt: [number, number], points: number): GameState => {
    const s = editable(startGame(sEngine, 1));
    keepOnly(s, [SLANN, PRIEST, SAURUS]);
    placeUnit(slannScenario, s, SLANN, 30, 20);
    placeUnit(slannScenario, s, PRIEST, priestAt[0], priestAt[1]);
    placeUnit(slannScenario, s, SAURUS, 30, 26);
    s.active = 0;
    s.phase = 'hero';
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerTurn = [];
    s.units[PRIEST]!.ritualPoints = points;
    return s;
  };
  const offers = (s: GameState, caster = SLANN): string[] =>
    rollReactionOptions(slannScenario, s, s.units[caster]!, 'cast').map((o) => o.abilityId ?? '');
  const declare = (s: GameState): GameState =>
    sEngine.apply(s, {
      t: 'ability',
      unit: SLANN,
      abilityId: EMPOWER_CELESTITE_ID,
      target: SAURUS,
    }).state;

  it('is offered for the Slann’s own spell in its turn, one option per ritual point', () => {
    const s = field([30, 30], 3);
    expect(offers(s).filter((id) => id.startsWith(PRIESTLY_ATTENDANTS_ID))).toEqual(
      [1, 2, 3].map((n) => `${PRIESTLY_ATTENDANTS_ID}#${n}`),
    );
    // Not with no ritual points, not with the Priest more than 12" away, not in the enemy turn.
    expect(offers(field([30, 30], 0)).some((id) => id.startsWith(PRIESTLY_ATTENDANTS_ID))).toBe(
      false,
    );
    expect(offers(field([30, 50], 3)).some((id) => id.startsWith(PRIESTLY_ATTENDANTS_ID))).toBe(
      false,
    );
    expect(offers({ ...s, active: 1 }).some((id) => id.startsWith(PRIESTLY_ATTENDANTS_ID))).toBe(
      false,
    );
    // Taken once: not offered again for the same spell.
    expect(
      rollReactionOptions(slannScenario, s, s.units[SLANN]!, 'cast', [
        { abilityId: `${PRIESTLY_ATTENDANTS_ID}#1` },
      ]).some((o) => o.abilityId?.startsWith(PRIESTLY_ATTENDANTS_ID)),
    ).toBe(false);
  });

  it('removes the ritual points from the Priest and adds them to the casting roll', () => {
    const declared = declare(field([30, 30], 3));
    expect(declared.stack[declared.stack.length - 1]).toMatchObject({ t: 'reaction', player: 0 });
    const r = sEngine.apply(declared, {
      t: 'ability',
      unit: SLANN,
      abilityId: `${PRIESTLY_ATTENDANTS_ID}#2`,
    });
    const cast = r.events.find((e) => e.t === 'cast');
    expect(cast).toBeDefined();
    if (cast?.t === 'cast') expect(cast.total).toBe(cast.dice[0] + cast.dice[1] + 2);
    expect(r.state.units[PRIEST]!.ritualPoints).toBe(1);
  });

  it('the computer spends just enough for an average roll to beat the casting value', () => {
    // Empower Celestite is cast on a 7: 1 ritual point of the 3.
    const declared = declare(field([30, 30], 3));
    expect(chooseAction(sEngine, declared)).toEqual({
      t: 'ability',
      unit: SLANN,
      abilityId: `${PRIESTLY_ATTENDANTS_ID}#1`,
    });
  });
});

describe('Dead for Innumerable Ages, Lord Kroak (ce8a-f543-15c0-eea4; I614)', () => {
  const KROAK = '0:0';
  const ctxOf = (state: GameState): Ctx =>
    ({ scenario, s: state, events: [], rng: undefined as never }) as Ctx;
  const field = (): GameState =>
    arena({ [KROAK]: [30, 20], [DRYADS]: [30, 26.5], [BELTHANOS]: [60, 60] }, 'movement');
  const kill = (state: GameState): GameState => {
    const ctx = ctxOf(state);
    allocateDamage(ctx, state.units[KROAK]!, 15, 'test');
    return ctx.s;
  };
  const dryadsMove = (state: GameState, dy: number) => {
    const s = JSON.parse(JSON.stringify(state)) as GameState;
    s.active = 1;
    s.stack = [{ t: 'place', unit: DRYADS, reason: 'normal', allowance: 7, dice: [] }];
    const p = currentPlacement(s.units[DRYADS]!);
    return engine.checkPlacement(s, { ...p, models: p.models.map((m) => ({ ...m, y: m.y + dy })) });
  };

  it('the first time Kroak would be destroyed, he is not, and heals 12', () => {
    const s = kill(field());
    expect(s.units[KROAK]!.status).toBe('battlefield');
    expect(s.units[KROAK]!.damage).toBe(0);
    expect(s.effects?.find((e) => e.id === DEAD_FOR_INNUMERABLE_AGES_EFFECT_ID)?.expires).toBe(
      'battle',
    );
    // The second time he is destroyed.
    expect(kill(s).units[KROAK]!.status).toBe('destroyed');
  });

  it('afterwards he can use only Spell, Unbind and Banish abilities', () => {
    const before = field();
    before.active = 0;
    expect(engine.unitOptions(before, KROAK).some((o) => o.t === 'move')).toBe(true);
    const risen = kill(field());
    risen.active = 0;
    expect(engine.unitOptions(risen, KROAK)).toEqual([]);
    // In combat, he is not a unit that can fight.
    const combat = kill(arena({ [KROAK]: [30, 20], [DRYADS]: [30, 23.5] }, 'combat'));
    expect(eligibleFighters(scenario, combat, 0).map((u) => u.id)).not.toContain(KROAK);
  });

  it('enemy units can ignore his combat range as they move', () => {
    // The Dryads move 2" toward Kroak, ending within 3" of him.
    const close = (st: GameState) =>
      dryadsMove(st, -2).some((v) => v.code === 'ENEMY_COMBAT_RANGE');
    expect(close(field())).toBe(true);
    expect(close(kill(field()))).toBe(false);
  });
});

describe('Will of the Slann, Slann Starmaster (3a3d-394c-07e9-3488; I615)', () => {
  const slannScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-slann-test',
      title: 'Seraphon: Slann test',
      units: [
        { name: 'Slann Starmaster', regiment: 0, general: true },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const sEngine = createEngine(slannScenario);
  const SLANN = '0:0';
  const SAURUS = '0:1';
  const obj = slannScenario.battlefield.objectives[0]!;
  const field = (slannOn = true): GameState => {
    const s = editable(startGame(sEngine, 1));
    keepOnly(s, [SLANN, SAURUS]);
    placeUnit(slannScenario, s, SLANN, obj.x + (slannOn ? 0 : 12), obj.y);
    placeUnit(slannScenario, s, SAURUS, obj.x + (slannOn ? 0 : 12), obj.y + 7);
    s.active = 0;
    s.phase = 'hero';
    s.stack = [];
    s.round = 2;
    return s;
  };
  const willed = (s: GameState): GameState => ({
    ...s,
    effects: [
      ...(s.effects ?? []),
      {
        id: WILL_OF_THE_SLANN_ID,
        name: 'Will of the Slann',
        sourceUnit: SLANN,
        targetUnit: SLANN,
        owner: 0,
        expires: 'startOfNextTurn',
      },
    ],
  });
  const score = (s: GameState): number => controlScores(slannScenario, s).get(obj.id)![0];

  it('is the Slann’s spell, cast on a 6 in its hero phase', () => {
    const o = sEngine
      .unitOptions(field(), SLANN)
      .find((x) => x.t === 'ability' && x.abilityId === WILL_OF_THE_SLANN_ID);
    expect(o && o.t === 'ability' ? [o.kind, o.targets] : null).toEqual(['spell', [SLANN]]);
  });

  it('while the Slann contests an objective, Seraphon units wholly within 9" contest it too', () => {
    const s = field();
    const alone = score(s);
    const saurus = s.units[SAURUS]!;
    const control = profileOf(slannScenario, saurus).control;
    const models = saurus.models.filter((m) => m.alive).length;
    expect(score(willed(s))).toBe(alone + control * models);
    // Not while the Slann is off the objective.
    const off = field(false);
    expect(score(willed(off))).toBe(score(off));
  });
});

describe('Guided by the Stars, Slann Starmaster (52b7-c6ec-1f31-ff0b; I616)', () => {
  const slannScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-slann-test',
      title: 'Seraphon: Slann test',
      units: [
        { name: 'Slann Starmaster', regiment: 0, general: true },
        { name: 'Saurus Warriors', regiment: 0 },
        { name: 'Kroxigor', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const sEngine = createEngine(slannScenario);
  const SLANN = '0:0';
  const SAURUS = '0:1';
  const KROX = '0:2';
  const ENEMY = '1:6';
  const field = (asterisms: number): GameState => {
    const s = editable(startGame(sEngine, 1));
    keepOnly(s, [SLANN, SAURUS, KROX, ENEMY]);
    placeUnit(slannScenario, s, SLANN, 20, 20);
    placeUnit(slannScenario, s, SAURUS, 30, 20);
    placeUnit(slannScenario, s, KROX, 40, 40);
    placeUnit(slannScenario, s, ENEMY, 40, 43.5);
    s.round = 2;
    s.stack = [];
    s.players[0].usedOncePerBattle = [];
    s.players[0].ext = {
      seraphon: {
        asterisms: ASTERISMS.slice(0, asterisms),
        stages: ['astromatrix', 'leyLines', 'realmshaper'],
        completed: [],
        spells: 0,
        roundUsed: [],
      },
    };
    return s;
  };
  const asked = (s: GameState): GameState => {
    const ctx = { scenario: slannScenario, s, events: [], rng: undefined as never } as Ctx;
    SERAPHON_EXTENSION.startOfRound!(ctx, 0);
    return ctx.s;
  };
  const question = (s: GameState) => {
    const top = s.stack[s.stack.length - 1];
    return top?.t === 'packChoice' && top.key === GUIDED_BY_THE_STARS_KEY ? top : undefined;
  };

  it('is asked at the start of the battle round with 4 asterisms, for units not in combat', () => {
    const q = question(asked(field(4)));
    expect(q?.options.map((o) => o.id).sort()).toEqual([SAURUS, SLANN].sort());
    expect(q?.max).toBe(2);
    expect(question(asked(field(3)))).toBeUndefined();
  });

  it('gives each picked unit a Normal Move, once per battle', () => {
    const s = asked(field(4));
    const r = sEngine.apply(s, { t: 'choose', value: SAURUS });
    expect(r.state.players[0].usedOncePerBattle).toContain(GUIDED_BY_THE_STARS_ID);
    const d = sEngine.decision(r.state);
    expect(d?.kind === 'place' && d.reason === 'normal' && d.unit === SAURUS).toBe(true);
    expect(question(asked({ ...r.state, stack: [] }))).toBeUndefined();
  });
});

describe('Cupped Hands of the Old Ones, Saurus Astrolith Bearer (2cad-29f2-e37d-1135; I617)', () => {
  const ASTRO = '0:8';
  const field = (asterisms: number, warriorsAt: [number, number] = [30, 28]): GameState =>
    arena(
      // Lord Kroak's Astral Meditations counts 1 more asterism.
      { [ASTRO]: [30, 20], [WARRIORS]: warriorsAt, [BELTHANOS]: [60, 60], '0:0': [10, 60] },
      'hero',
      ASTERISMS.slice(0, asterisms),
    );
  const shrug = (s: GameState, source: string, target = WARRIORS): boolean => {
    const ctx = { scenario, s, events: [], rng: new RngCursor(7) } as Ctx;
    return abilityShruggedOff(ctx, s.units[source]!, s.units[target]!, 'test-spell');
  };

  it('an enemy ability has no effect on a unit wholly within 12" on a 6+ with asterisms added', () => {
    // 4 asterisms and Astral Meditations: any roll is a 6+.
    const s = field(4);
    expect(shrug(s, BELTHANOS)).toBe(true);
    expect(s.players[0].usedOncePerTurn).toContain(CUPPED_HANDS_ID);
    // Once per turn for the army.
    expect(shrug(s, BELTHANOS)).toBe(false);
  });

  it('not for a friendly ability, and not for a unit more than 12" away', () => {
    expect(shrug(field(4), ASTRO)).toBe(false);
    expect(shrug(field(4, [30, 50]), BELTHANOS)).toBe(false);
  });
});

describe('Might of the Old Ones, Lord Kroak (00d9-68ba-7b3f-cf5d; I618)', () => {
  const KROAK = '0:0';
  const field = (asterisms: number): GameState =>
    arena(
      { [KROAK]: [30, 20], [WARRIORS]: [30, 23], [DRYADS]: [30, 27], [BELTHANOS]: [60, 60] },
      'hero',
      ASTERISMS.slice(0, asterisms),
    );
  const resolved = (s: GameState): Ctx => {
    const ctx = { scenario, s, events: [], rng: new RngCursor(3) } as Ctx;
    getAbility(MIGHT_OF_THE_OLD_ONES_ID)!.resolve!({
      ctx,
      unit: s.units[KROAK]!,
      target: s.units[WARRIORS]!,
    });
    return ctx;
  };

  it('is Kroak’s spell, cast on a 7 at a friendly Seraphon unit wholly within 12"', () => {
    const s = field(0);
    s.active = 0;
    const o = engine
      .unitOptions(s, KROAK)
      .find((x) => x.t === 'ability' && x.abilityId === MIGHT_OF_THE_OLD_ONES_ID);
    expect(o && o.t === 'ability' ? [o.kind, o.targets.includes(WARRIORS)] : null).toEqual([
      'spell',
      true,
    ]);
    expect(getAbility(MIGHT_OF_THE_OLD_ONES_ID)?.castingValue).toBe(7);
  });

  it('asks for 1 effect per asterism witnessed (Astral Meditations counts), up to 4', () => {
    // Kroak's own Astral Meditations: 2 witnessed + 1 = 3 effects.
    const ctx = resolved(field(2));
    const top = ctx.s.stack[ctx.s.stack.length - 1];
    expect(top?.t === 'packChoice' && top.key === MIGHT_KEY ? [top.min, top.max] : null).toEqual([
      3, 3,
    ]);
  });

  it('applies each picked effect to the target until the start of the next turn', () => {
    const ctx = resolved(field(4));
    const r = engine.apply(ctx.s, { t: 'choose', value: MIGHT_EFFECTS.map((e) => e.id).join(',') });
    const s = r.state;
    const on = (s.effects ?? []).filter((e) => e.targetUnit === WARRIORS).map((e) => e.expires);
    expect(on).toEqual([
      'startOfNextTurn',
      'startOfNextTurn',
      'startOfNextTurn',
      'startOfNextTurn',
    ]);
    const w = s.units[WARRIORS]!;
    expect(unitGrants(scenario, s, w).ward).toBe(5);
    expect(unitGrants(scenario, s, w).chargeRollModifier).toBe(1);
    // Wholly within 6" of Kroak, a Slann: +3" to pile-in moves.
    expect(pileInDistance(scenario, s, w)).toBe(6);
    // The Dryads, in combat with the target, pay 1 more command point; Belthanos does not.
    expect(commandSurcharge(scenario, s, s.units[DRYADS]!)).toBe(1);
    expect(commandSurcharge(scenario, s, s.units[BELTHANOS]!)).toBe(0);
  });
});

describe('Focused Realmshaping and Leaping Horror (83f4-174c-3046-e642, 26bd-f1e8-795f-dabf; I619, I620)', () => {
  const pScenario = createScenario([SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN]);
  const pEngine = createEngine(pScenario);
  const KROAK = '0:0';
  const SCARVET = '0:3';
  const ENEMY_HERO = '1:1';
  const base = editable(startGame(pEngine, 1));
  const ENGINE = Object.values(base.units).find(
    (u) => u.owner === 0 && profileOf(pScenario, u).isFactionTerrain,
  )!.id;
  const field = (at: Record<string, [number, number]>, phase: GameState['phase']): GameState => {
    const s = editable(startGame(pEngine, 1));
    keepOnly(s, [...Object.keys(at)]);
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(pScenario, s, id, x, y);
    s.active = 0;
    s.phase = phase;
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerTurn = [];
    return s;
  };
  const rolled = (r: StepResult, label: string): number[] =>
    r.events.flatMap((e) => (e.t === 'roll' && e.label === label ? e.dice : []));

  it('Focused Realmshaping: a Wizard within 3" of the engine, then a 3+ makes a feature Obscuring', () => {
    const at = pScenario.battlefield.terrain[0]!.centre;
    const s = field({ [ENGINE]: [at[0], at[1] + 10], [KROAK]: [at[0] + 4, at[1] + 10] }, 'hero');
    const opts = pEngine
      .unitOptions(s, ENGINE)
      .filter((o) => o.t === 'ability' && o.abilityId === FOCUSED_REALMSHAPING_ID);
    expect(opts.length).toBeGreaterThan(0);
    const pick = opts[0]!;
    const choice = pick.t === 'ability' ? pick.choice! : '';
    const act: Action = { t: 'ability', unit: ENGINE, abilityId: FOCUSED_REALMSHAPING_ID, choice };
    const hit = applyUntil(
      pEngine,
      s,
      act,
      (r) => (rolled(r, 'Focused Realmshaping')[0] ?? 0) >= 3,
    );
    expect(hit.state.obscuringAdded).toContain(choice);
    const miss = applyUntil(pEngine, s, act, (r) => rolled(r, 'Focused Realmshaping')[0] === 1);
    expect(miss.state.obscuringAdded ?? []).not.toContain(choice);
    // Not without a Wizard near the engine.
    const alone = field(
      { [ENGINE]: [at[0], at[1] + 10], [KROAK]: [at[0] + 20, at[1] + 10] },
      'hero',
    );
    expect(
      pEngine
        .unitOptions(alone, ENGINE)
        .some((o) => o.t === 'ability' && o.abilityId === FOCUSED_REALMSHAPING_ID),
    ).toBe(false);
  });

  it('Leaping Horror: after a charge, a 2D6 move that must end in combat with an enemy Hero', () => {
    const s = field({ [SCARVET]: [30, 20], [ENEMY_HERO]: [30, 30] }, 'combat');
    expect(
      startOfCombatAbilities(pScenario, s, 0).some((o) => o.abilityId === LEAPING_HORROR_ID),
    ).toBe(false);
    s.units[SCARVET]!.charged = true;
    const offer = startOfCombatAbilities(pScenario, s, 0).find(
      (o) => o.abilityId === LEAPING_HORROR_ID,
    );
    expect(offer?.targets).toEqual([ENEMY_HERO]);
    s.stack = [{ t: 'reaction', player: 0, options: [offer!], trigger: 'phase:combat' }];
    const r = pEngine.apply(s, {
      t: 'ability',
      unit: SCARVET,
      abilityId: LEAPING_HORROR_ID,
      target: ENEMY_HERO,
    });
    const dice = rolled(r, 'Leaping Horror');
    expect(dice).toHaveLength(2);
    const d = pEngine.decision(r.state);
    expect(d?.kind === 'place' && d.unit === SCARVET).toBe(true);
    expect(r.state.players[0].usedOncePerTurn).toContain(LEAPING_HORROR_ID);
    // Staying 10" away does not end in combat with the Hero.
    expect(
      pEngine
        .checkPlacement(r.state, currentPlacement(r.state.units[SCARVET]!))
        .some((v) => v.code === 'STILL_IN_COMBAT'),
    ).toBe(true);
  });
});

describe('Bloodroar and Crimson Frenzy, Saurus Oldblood on Carnosaur (ced0-83f5-fd69-0717, 2fba-6486-7873-86a9; I621, I622)', () => {
  // A test army with an Oldblood on Carnosaur: no list of the app's has one.
  const oScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-oldblood-test',
      title: 'Seraphon: Oldblood test',
      units: [
        { name: 'Saurus Oldblood on Carnosaur', regiment: 0, general: true },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const oEngine = createEngine(oScenario);
  const OLDBLOOD = '0:0';
  const DURTHU = '1:2';
  const DRYADS_O = '1:6';
  const field = (phase: GameState['phase']): GameState => {
    const s = editable(startGame(oEngine, 1));
    const at: Record<string, [number, number]> = {
      [OLDBLOOD]: [30, 30],
      [DRYADS_O]: [30, 36],
      [DURTHU]: [35, 30],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(oScenario, s, id, x, y);
    s.active = 0;
    s.phase = phase;
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerTurn = [];
    s.unitsDestroyedThisTurn = [];
    return s;
  };
  const ctxOf = (s: GameState): Ctx =>
    ({ scenario: oScenario, s, events: [], rng: new RngCursor(1) }) as Ctx;

  it('Bloodroar: once the Oldblood has charged, -5 to enemy non-Monster units in combat with it', () => {
    const s = field('charge');
    const dryads = s.units[DRYADS_O]!;
    const durthu = s.units[DURTHU]!;
    const before = controlScoreBonusOf(oScenario, s, dryads);
    bloodroarAfterAction(ctxOf(s), 0);
    expect((s.effects ?? []).some((e) => e.id === BLOODROAR_EFFECT_ID)).toBe(false);
    s.units[OLDBLOOD]!.charged = true;
    bloodroarAfterAction(ctxOf(s), 0);
    expect((s.effects ?? []).filter((e) => e.id === BLOODROAR_EFFECT_ID)).toHaveLength(1);
    expect(controlScoreBonusOf(oScenario, s, dryads)).toBe(before - 5);
    // Not Durthu, a Monster, though it is in combat with the Oldblood too.
    expect(enemiesInCombat(oScenario, s, s.units[OLDBLOOD]!).map((e) => e.id)).toContain(DURTHU);
    expect(controlScoreBonusOf(oScenario, s, durthu)).toBe(
      controlScoreBonusOf(oScenario, field('charge'), durthu),
    );
    // Only once a turn.
    bloodroarAfterAction(ctxOf(s), 0);
    expect((s.effects ?? []).filter((e) => e.id === BLOODROAR_EFFECT_ID)).toHaveLength(1);
  });

  it('Crimson Frenzy: +1 to hit for the Companion weapons once an enemy unit is destroyed this turn', () => {
    const s = field('combat');
    const offer = startOfCombatAbilities(oScenario, s, 0).find(
      (o) => o.abilityId === CRIMSON_FRENZY_ID,
    );
    expect(offer?.unit).toBe(OLDBLOOD);
    s.stack = [{ t: 'reaction', player: 0, options: [offer!], trigger: 'phase:combat' }];
    const r = oEngine.apply(s, { t: 'ability', unit: OLDBLOOD, abilityId: CRIMSON_FRENZY_ID });
    const after = editable(r.state);
    const oldblood = after.units[OLDBLOOD]!;
    const weapons = profileOf(oScenario, oldblood).weapons;
    const jaws = weapons.find((w) => w.abilities.some((a) => a.t === 'companion'))!;
    const spear = weapons.find((w) => !w.abilities.some((a) => a.t === 'companion'))!;
    const hit = (st: GameState, w: typeof jaws) =>
      weaponMods(oScenario, st, st.units[OLDBLOOD]!, st.units[DRYADS_O]!, w, 'fight').hit;
    const none = hit(after, jaws);
    after.unitsDestroyedThisTurn = [{ id: '1:0', owner: 1, isHero: true }];
    expect(hit(after, jaws)).toBe(none + 1);
    expect(hit(after, spear)).toBe(hit(field('combat'), spear));
    // A friendly unit destroyed does not count.
    after.unitsDestroyedThisTurn = [{ id: '0:1', owner: 0, isHero: false }];
    expect(hit(after, jaws)).toBe(none);
    // Once per turn.
    expect(
      startOfCombatAbilities(oScenario, after, 0).some((o) => o.abilityId === CRIMSON_FRENZY_ID),
    ).toBe(false);
  });
});

describe('Troglodon Regeneration, Geomantic Divination and Noxious Roar, Skink Oracle on Troglodon (d3ec-2018-cb91-2257, d88a-19dc-9425-6395, b0fb-1c1d-b6db-22ff; I623 to I625)', () => {
  // A test army with a Troglodon: no list of the app's has one.
  const tScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-troglodon-test',
      title: 'Seraphon: Troglodon test',
      units: [
        { name: 'Skink Oracle on Troglodon', regiment: 0, general: true },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const tEngine = createEngine(tScenario);
  const TROG = '0:0';
  const DRYADS_T = '1:6';
  const cx = tScenario.battlefield.width / 2;
  const cy = tScenario.battlefield.height / 2;
  const field = (at: [number, number], phase: GameState['phase']): GameState => {
    const s = editable(startGame(tEngine, 1));
    keepOnly(s, [TROG, DRYADS_T]);
    placeUnit(tScenario, s, TROG, at[0], at[1]);
    placeUnit(tScenario, s, DRYADS_T, at[0], at[1] + 6);
    s.active = 0;
    s.phase = phase;
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerTurn = [];
    return s;
  };
  const ctxOf = (s: GameState, seed = 1): Ctx =>
    ({ scenario: tScenario, s, events: [], rng: new RngCursor(seed) }) as Ctx;

  it('heals D3 at the end of each turn, and gives 1 ritual point within 6" of the centre', () => {
    const s = field([cx, cy], 'combat');
    const trog = s.units[TROG]!;
    trog.damage = 5;
    trog.ritualPoints = 0;
    troglodonEndOfTurn(ctxOf(s), 0);
    expect(trog.damage).toBeGreaterThanOrEqual(2);
    expect(trog.damage).toBeLessThanOrEqual(4);
    expect(trog.ritualPoints).toBe(1);
    // Once per turn for the army.
    troglodonEndOfTurn(ctxOf(s), 0);
    expect(trog.ritualPoints).toBe(1);
    // Not far from the centre.
    const far = field([cx - 20, cy], 'combat');
    far.units[TROG]!.ritualPoints = 0;
    troglodonEndOfTurn(ctxOf(far), 0);
    expect(far.units[TROG]!.ritualPoints).toBe(0);
  });

  it('Noxious Roar: on a 3+ (+1 against 10 or more models) crits on 5+ against the target', () => {
    const s = field([20, 20], 'combat');
    const offer = startOfCombatAbilities(tScenario, s, 0).find(
      (o) => o.abilityId === NOXIOUS_ROAR_ID,
    );
    expect(offer?.targets).toEqual([DRYADS_T]);
    s.stack = [{ t: 'reaction', player: 0, options: [offer!], trigger: 'phase:combat' }];
    const act: Action = { t: 'ability', unit: TROG, abilityId: NOXIOUS_ROAR_ID, target: DRYADS_T };
    const big = s.units[DRYADS_T]!.models.filter((m) => m.alive).length >= 10;
    const label = (r: StepResult) =>
      r.events.flatMap((e) => (e.t === 'roll' && e.label === 'Noxious Roar' ? e.dice : []))[0] ?? 0;
    const hit = applyUntil(tEngine, s, act, (r) => label(r) === 3);
    expect((hit.state.effects ?? []).some((e) => e.id === NOXIOUS_ROAR_EFFECT_ID)).toBe(true);
    const low = applyUntil(tEngine, s, act, (r) => label(r) === 1);
    expect((low.state.effects ?? []).some((e) => e.id === NOXIOUS_ROAR_EFFECT_ID)).toBe(false);
    const two = applyUntil(tEngine, s, act, (r) => label(r) === 2);
    expect((two.state.effects ?? []).some((e) => e.id === NOXIOUS_ROAR_EFFECT_ID)).toBe(big);
    const st = hit.state;
    const weapon = profileOf(tScenario, st.units[TROG]!).weapons.find((w) => w.kind === 'melee')!;
    const sit = {
      attacker: st.units[TROG]!,
      target: st.units[DRYADS_T]!,
      weapon,
      mode: 'fight' as const,
    };
    expect(critOnOf(tScenario, st, sit)).toBe(5);
    expect(critOnOf(tScenario, s, sit)).toBe(6);
  });
});

describe('Dispersed Formation, Blot Toad, Toad Rage and Scent of Blot Toad (I626 to I628)', () => {
  // A test army with Ripperdactyls: no list of the app's has them.
  const rScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-ripperdactyl-test',
      title: 'Seraphon: Ripperdactyl test',
      units: [
        { name: 'Ripperdactyl Chief', regiment: 0, general: true },
        { name: 'Ripperdactyl Riders', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const rEngine = createEngine(rScenario);
  const CHIEF = '0:0';
  const RIDERS = '0:1';
  const DURTHU_R = '1:2';
  const DRYADS_R = '1:6';
  const field = (phase: GameState['phase'], round = 2): GameState => {
    const s = editable(startGame(rEngine, 1));
    const at: Record<string, [number, number]> = {
      [CHIEF]: [20, 20],
      [RIDERS]: [26, 20],
      [DRYADS_R]: [20, 28],
      [DURTHU_R]: [50, 50],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(rScenario, s, id, x, y);
    s.active = 0;
    s.phase = phase;
    s.stack = [];
    s.round = round;
    s.players[0].usedOncePerBattle = [];
    return s;
  };
  const toad = (s: GameState, target: string): GameState => ({
    ...s,
    effects: [
      ...(s.effects ?? []),
      {
        id: BLOT_TOAD_TOKEN_ID,
        name: 'Blot Toad',
        sourceUnit: RIDERS,
        targetUnit: target,
        owner: 0,
        expires: 'battle',
      },
    ],
  });

  it('Dispersed Formation gives both Riders units a coherency range of 2"', () => {
    for (const id of DISPERSED_FORMATION_IDS) expect(getAbility(id)?.coherencyRange).toBe(2);
  });

  it('Blot Toad is asked once, at the start of the first round, and the pick gets the token', () => {
    const s = field('hero', 1);
    const ctx = { scenario: rScenario, s, events: [], rng: new RngCursor(1) } as Ctx;
    askBlotToad(ctx, 0);
    const top = s.stack[s.stack.length - 1];
    expect(top?.t === 'packChoice' && top.key === BLOT_TOAD_KEY).toBe(true);
    const r = rEngine.apply(s, { t: 'choose', value: DRYADS_R });
    expect(hasBlotToad(r.state, r.state.units[DRYADS_R]!)).toBe(true);
    // Once per battle.
    const again = editable(r.state);
    const ctx2 = { scenario: rScenario, s: again, events: [], rng: new RngCursor(1) } as Ctx;
    const before = again.stack.length;
    askBlotToad(ctx2, 0);
    expect(again.stack.length).toBe(before);
    // Not after the first round.
    const later = field('hero', 2);
    askBlotToad({ scenario: rScenario, s: later, events: [], rng: new RngCursor(1) } as Ctx, 0);
    expect(later.stack).toHaveLength(0);
  });

  it('Toad Rage: +1 Attacks and +1 Rend for the Jaws and Talons against a unit with a Blot Toad', () => {
    const s = toad(field('combat'), DRYADS_R);
    for (const id of [RIDERS, CHIEF]) {
      const u = s.units[id]!;
      const jaws = profileOf(rScenario, u).weapons.find(
        (w) => w.name === "Ripperdactyl's Jaws and Talons",
      )!;
      const vs = (target: string) =>
        weaponAgainst(rScenario, s, {
          attacker: u,
          target: s.units[target]!,
          weapon: jaws,
          mode: 'fight',
        });
      expect([vs(DRYADS_R).attacks.plus, vs(DRYADS_R).rend]).toEqual([
        jaws.attacks.plus + 1,
        jaws.rend + 1,
      ]);
      expect(vs(DURTHU_R)).toEqual(jaws);
    }
  });

  it('Scent of Blot Toad: once a battle in your shooting phase, a visible enemy within 12"', () => {
    const s = field('shooting');
    const o = rEngine
      .unitOptions(s, CHIEF)
      .find((x) => x.t === 'ability' && x.abilityId === SCENT_OF_BLOT_TOAD_ID);
    expect(o && o.t === 'ability' ? o.targets : null).toEqual([DRYADS_R]);
    const r = rEngine.apply(s, {
      t: 'ability',
      unit: CHIEF,
      abilityId: SCENT_OF_BLOT_TOAD_ID,
      target: DRYADS_R,
    });
    expect(hasBlotToad(r.state, r.state.units[DRYADS_R]!)).toBe(true);
    expect(
      rEngine
        .unitOptions(r.state, CHIEF)
        .some((x) => x.t === 'ability' && x.abilityId === SCENT_OF_BLOT_TOAD_ID),
    ).toBe(false);
  });
});

describe('Warspawned, Beast (Terrawings) and Wrath of the Seraphon (4b8d-5203-19d1-fb32, 3961-babe-c5ae-12cc, cd82-656f-cde8-c931; I629 to I631)', () => {
  // A test army with these units: no list of the app's has them.
  const kScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-warspawned-test',
      title: 'Seraphon: Warspawned test',
      units: [
        { name: 'Saurus Scar-Veteran', regiment: 0, general: true },
        { name: 'Kroxigor Warspawned', regiment: 0 },
        { name: 'Terrawings', regiment: 0 },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const kEngine = createEngine(kScenario);
  const VET = '0:0';
  const KROX = '0:1';
  const WINGS = '0:2';
  const SAURUS_K = '0:3';
  const DRYADS_K = '1:6';
  const field = (at: Record<string, [number, number]>, phase: GameState['phase']): GameState => {
    const s = editable(startGame(kEngine, 1));
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(kScenario, s, id, x, y);
    s.active = 0;
    s.phase = phase;
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerTurn = [];
    return s;
  };
  const ctxOf = (s: GameState): Ctx =>
    ({ scenario: kScenario, s, events: [], rng: new RngCursor(1) }) as Ctx;

  it('Warspawned: once the unit has charged, +1 Attacks for its melee weapons this turn', () => {
    const s = field({ [KROX]: [20, 20], [DRYADS_K]: [20, 26] }, 'combat');
    const offered = (st: GameState) =>
      startOfCombatAbilities(kScenario, st, 0).some((o) => o.abilityId === WARSPAWNED_ID);
    expect(offered(s)).toBe(false);
    s.units[KROX]!.charged = true;
    expect(offered(s)).toBe(true);
    const offer = startOfCombatAbilities(kScenario, s, 0).find(
      (o) => o.abilityId === WARSPAWNED_ID,
    )!;
    s.stack = [{ t: 'reaction', player: 0, options: [offer], trigger: 'phase:combat' }];
    const r = kEngine.apply(s, { t: 'ability', unit: KROX, abilityId: WARSPAWNED_ID });
    const eff = (r.state.effects ?? []).find((e) => e.id === WARSPAWNED_EFFECT_ID)!;
    expect(eff.targetUnit).toBe(KROX);
    const krox = r.state.units[KROX]!;
    const melee = profileOf(kScenario, krox).weapons.find((w) => w.kind === 'melee')!;
    const after = getAbility(WARSPAWNED_EFFECT_ID)!.effectWeaponFor!(
      eff,
      krox,
      melee,
      kScenario,
      r.state,
    );
    expect(after.attacks.plus).toBe(melee.attacks.plus + 1);
    expect(offered(r.state)).toBe(false);
  });

  it('Beast: the Terrawings have a maximum control score of 1', () => {
    const s = field({ [WINGS]: [20, 20], [VET]: [40, 40] }, 'hero');
    // Laid at the start of each battle round; laying it again adds nothing.
    layBattleEffects(ctxOf(s), 0);
    expect(controlScoreCap(s, s.units[WINGS]!)).toBe(1);
    expect(controlScoreCap(s, s.units[VET]!)).toBe(Infinity);
  });

  it('Wrath of the Seraphon: a save of 6 for nearby Saurus Infantry is 1 mortal damage back', () => {
    const s = field(
      { [VET]: [20, 20], [SAURUS_K]: [26, 20], [KROX]: [50, 50], [DRYADS_K]: [26, 28] },
      'combat',
    );
    layBattleEffects(ctxOf(s), 0);
    const wrath = (target: string) =>
      saveRollRetaliation(ctxOf(s), s.units[target]!, [6, 6, 3])
        .filter((x) => x.source === 'Wrath of the Seraphon')
        .reduce((n, x) => n + x.amount, 0);
    expect(wrath(SAURUS_K)).toBe(2);
    // Not the Scar-Veteran (a Hero), nor a Kroxigor more than 12" away.
    expect(wrath(VET)).toBe(0);
    expect(wrath(KROX)).toBe(0);
  });
});

describe('Cosmic Engine, Engine of the Gods (69ed-2417-8e40-5d51; I632)', () => {
  // A test army with an Engine of the Gods: no list of the app's has one.
  const eScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-engine-test',
      title: 'Seraphon: Engine of the Gods test',
      units: [
        { name: 'Engine of the Gods', regiment: 0, general: true },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const eEngine = createEngine(eScenario);
  const EOTG = '0:0';
  const SAURUS_E = '0:1';
  const DRYADS_E = '1:6';
  const field = (saurusAt: [number, number], asterisms: string[]): GameState => {
    const s = editable(startGame(eEngine, 1));
    const at: Record<string, [number, number]> = {
      [EOTG]: [20, 20],
      [SAURUS_E]: saurusAt,
      [DRYADS_E]: [50, 50],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(eScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'combat';
    s.stack = [];
    s.round = 2;
    s.players[0].ext = {
      seraphon: {
        asterisms,
        stages: ['astromatrix', 'leyLines', 'realmshaper'],
        completed: [],
        spells: 0,
        roundUsed: [],
      },
    };
    return s;
  };

  it('is laid on the Engine of the Gods at the start of the battle round', () => {
    const s = field([26, 20], []);
    expect(
      (s.effects ?? []).some((e) => e.id === COSMIC_ENGINE_EFFECT_ID && e.sourceUnit === EOTG),
    ).toBe(true);
  });

  it('gives each witnessed asterism\'s effect to Seraphon units wholly within 12"', () => {
    const all = field([26, 20], [...ASTERISMS]);
    const saurus = all.units[SAURUS_E]!;
    const g = unitGrants(eScenario, all, saurus);
    expect([g.runRollModifier, g.unbindBonus]).toEqual([1, 1]);
    expect(controlScoreBonusOf(eScenario, all, saurus)).toBe(3);
    const melee = profileOf(eScenario, saurus).weapons.find((w) => w.kind === 'melee')!;
    const wound = (st: GameState) =>
      weaponMods(eScenario, st, st.units[SAURUS_E]!, st.units[DRYADS_E]!, melee, 'fight').wound;
    const none = field([26, 20], []);
    expect(wound(all)).toBe(wound(none) + 1);
    // Not once the unit has charged this turn.
    all.units[SAURUS_E]!.charged = true;
    expect(wound(all)).toBe(wound(none));
    // Nothing for an asterism not witnessed, or out of range.
    expect(unitGrants(eScenario, none, none.units[SAURUS_E]!).runRollModifier ?? 0).toBe(0);
    const far = field([45, 20], [...ASTERISMS]);
    expect(controlScoreBonusOf(eScenario, far, far.units[SAURUS_E]!)).toBe(0);
  });
});

describe("Deadly Cargo and Chief's Deadly Cargo (f229-e28-bdb0-34f7, 23d3-573b-9a-2491; I633)", () => {
  // A test army with Terradons: no list of the app's has them.
  const tScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-terradon-test',
      title: 'Seraphon: Terradon test',
      units: [
        { name: 'Terradon Chief', regiment: 0, general: true },
        { name: 'Terradon Riders', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const tEngine = createEngine(tScenario);
  const CHIEF = '0:0';
  const RIDERS = '0:1';
  const DRYADS_T = '1:6';
  const field = (chiefAt: [number, number]): GameState => {
    const s = editable(startGame(tEngine, 1));
    const at: Record<string, [number, number]> = {
      [CHIEF]: chiefAt,
      [RIDERS]: [20, 20],
      [DRYADS_T]: [40, 40],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(tScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'movement';
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerTurn = [];
    return s;
  };
  // A Normal Move by `mover` that passed across the Dryads has just been made.
  const moved = (s: GameState, mover: string): Ctx => {
    s.units[mover]!.passedAcross = [DRYADS_T];
    return {
      scenario: tScenario,
      s,
      events: [{ t: 'moved', unit: mover, kind: 'normal', dice: [], distance: 10 }],
      rng: new RngCursor(1),
    } as Ctx;
  };
  const rolled = (r: StepResult, label: string): number[] =>
    r.events.flatMap((e) => (e.t === 'roll' && e.label === label ? e.dice : []));
  // Mortal damage on the Dryads: allocated, or waiting on the stack (an enemy reaction may come first).
  const hurt = (r: StepResult, source: string): number =>
    r.events
      .filter((e) => e.t === 'damage' && e.unit === DRYADS_T && e.source === source)
      .reduce((n, e) => n + (e.t === 'damage' ? e.amount : 0), 0) +
    r.state.stack
      .flatMap((f) => (f.t === 'allocate' ? f.pending : []))
      .filter((p) => p.target === DRYADS_T && p.source === source)
      .reduce((n, p) => n + p.amount, 0);

  it('Deadly Cargo: 2 dice per model, 1 mortal damage for each 5+, once a phase', () => {
    const s = field([60, 10]);
    askDeadlyCargo(moved(s, RIDERS), 0);
    const top = s.stack[s.stack.length - 1];
    expect(
      top?.t === 'packChoice' && top.key === DEADLY_CARGO_KEY ? top.options.map((o) => o.id) : null,
    ).toEqual([DRYADS_T]);
    const r = applyUntil(tEngine, s, { t: 'choose', value: DRYADS_T }, (x) =>
      rolled(x, 'Deadly Cargo').some((d) => d >= 5),
    );
    const dice = rolled(r, 'Deadly Cargo');
    expect(dice).toHaveLength(2 * s.units[RIDERS]!.models.filter((m) => m.alive).length);
    expect(hurt(r, 'Deadly Cargo')).toBe(dice.filter((d) => d >= 5).length);
    expect(r.state.units[RIDERS]!.passedAcross).toEqual([]);
    // Once per phase: a second move asks nothing.
    const again = editable(r.state);
    askDeadlyCargo(moved(again, RIDERS), 0);
    expect(again.stack.some((f) => f.t === 'packChoice' && f.key === DEADLY_CARGO_KEY)).toBe(false);
  });

  it("Chief's Deadly Cargo: +2 near Terradon Riders; on 5+ D3 mortal damage, and no Run", () => {
    // Within combat range of the Riders: a roll of 3 is enough.
    const s = field([20, 24]);
    askDeadlyCargo(moved(s, CHIEF), 0);
    const r = applyUntil(
      tEngine,
      s,
      { t: 'choose', value: DRYADS_T },
      (x) => rolled(x, "Chief's Deadly Cargo")[0] === 3,
    );
    const d3 = hurt(r, "Chief's Deadly Cargo");
    expect(d3).toBeGreaterThanOrEqual(1);
    expect(d3).toBeLessThanOrEqual(3);
    expect(
      (r.state.effects ?? []).some(
        (e) => e.id === CHIEFS_CARGO_NO_RUN_ID && e.targetUnit === DRYADS_T,
      ),
    ).toBe(true);
    expect(unitGrants(tScenario, r.state, r.state.units[DRYADS_T]!).cannotRun).toBe(true);
    // Far from the Riders, a 3 does nothing.
    const far = field([60, 10]);
    askDeadlyCargo(moved(far, CHIEF), 0);
    const miss = applyUntil(
      tEngine,
      far,
      { t: 'choose', value: DRYADS_T },
      (x) => rolled(x, "Chief's Deadly Cargo")[0] === 3,
    );
    expect(hurt(miss, "Chief's Deadly Cargo")).toBe(0);
  });
});

describe('Commander of the Skies, Terradon Chief (bfbb-42c0-2e30-f694; I634)', () => {
  const cScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-commander-test',
      title: 'Seraphon: Terradon Chief test',
      units: [
        { name: 'Terradon Chief', regiment: 0, general: true },
        { name: 'Terradon Riders', regiment: 0 },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const cEngine = createEngine(cScenario);
  const CHIEF = '0:0';
  const RIDERS = '0:1';
  const DRYADS_C = '1:6';
  const field = (): GameState => {
    const s = editable(startGame(cEngine, 1));
    const at: Record<string, [number, number]> = {
      [CHIEF]: [20, 20],
      [RIDERS]: [40, 40],
      [DRYADS_C]: [50, 50],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(cScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'movement';
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerBattle = [];
    return s;
  };

  it('sets a Terradon or Ripperdactyl Riders unit up again near the Chief, once a battle', () => {
    const s = field();
    const o = cEngine
      .unitOptions(s, CHIEF)
      .find((x) => x.t === 'ability' && x.abilityId === COMMANDER_OF_THE_SKIES_ID);
    expect(o && o.t === 'ability' ? o.targets : null).toEqual([RIDERS]);
    const r = cEngine.apply(s, {
      t: 'ability',
      unit: CHIEF,
      abilityId: COMMANDER_OF_THE_SKIES_ID,
      target: RIDERS,
    });
    const top = r.state.stack[r.state.stack.length - 1];
    expect(
      top?.t === 'place'
        ? [
            top.unit,
            top.reason,
            top.minEnemyGap,
            top.relocate?.kind,
            top.relocate?.target,
            top.relocate?.reach,
          ]
        : null,
    ).toEqual([RIDERS, 'relocate', 9, 'emerge', CHIEF, 6]);
    const after = editable(r.state);
    after.stack = [];
    expect(
      cEngine
        .unitOptions(after, CHIEF)
        .some((x) => x.t === 'ability' && x.abilityId === COMMANDER_OF_THE_SKIES_ID),
    ).toBe(false);
  });
});

describe('Residual Shocks, Raptadon Chargers (6160-1086-1c7c-31c0; I635)', () => {
  const rsScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-chargers-test',
      title: 'Seraphon: Raptadon Chargers test',
      units: [
        { name: 'Skink Starpriest', regiment: 0, general: true },
        { name: 'Raptadon Chargers', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const rsEngine = createEngine(rsScenario);
  const CHARGERS = '0:1';
  const DRYADS_RS = '1:6';
  const field = (): GameState => {
    const s = editable(startGame(rsEngine, 1));
    const at: Record<string, [number, number]> = { [CHARGERS]: [20, 20], [DRYADS_RS]: [20, 26] };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(rsScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'combat';
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerTurn = [];
    return s;
  };
  // The Chargers' Fight has just been resolved, with `damage` damage points on the Dryads.
  const fought = (s: GameState, damage: number): Ctx =>
    ({
      scenario: rsScenario,
      s,
      events: [
        {
          t: 'attacks',
          attacker: CHARGERS,
          target: DRYADS_RS,
          weapon: 'Tepok Lance',
          mode: 'fight',
          attacks: 4,
          hits: 3,
          crits: 0,
          wounds: 2,
          unsaved: damage,
          mortal: 0,
          damage,
          warded: 0,
          dice: { hit: [], wound: [], save: [], ward: [] },
        },
      ],
      rng: new RngCursor(1),
    }) as Ctx;

  it('after a Fight that damaged an enemy unit, -1 to hit for its combat attacks this turn', () => {
    const none = field();
    askResidualShocks(fought(none, 0), 0);
    expect(none.stack).toHaveLength(0);
    const s = field();
    askResidualShocks(fought(s, 2), 0);
    const top = s.stack[s.stack.length - 1];
    expect(
      top?.t === 'packChoice' && top.key === RESIDUAL_SHOCKS_KEY
        ? top.options.map((o) => o.id)
        : null,
    ).toEqual([DRYADS_RS]);
    const r = rsEngine.apply(s, { t: 'choose', value: DRYADS_RS });
    const dryads = r.state.units[DRYADS_RS]!;
    const melee = profileOf(rsScenario, dryads).weapons.find((w) => w.kind === 'melee')!;
    const hit = (st: GameState) =>
      weaponMods(rsScenario, st, st.units[DRYADS_RS]!, st.units[CHARGERS]!, melee, 'fight').hit;
    expect(hit(r.state)).toBe(hit(field()) - 1);
    // Once per turn.
    const again = editable(r.state);
    askResidualShocks(fought(again, 2), 0);
    expect(again.stack.some((f) => f.t === 'packChoice' && f.key === RESIDUAL_SHOCKS_KEY)).toBe(
      false,
    );
  });
});

describe('Arcane Determination and Chameleonic Camouflage (2a28-4f56-456c-33b9, 0bac-bb8e-5b6d-57be; I636, I637)', () => {
  const aScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-enhancement-test',
      title: 'Seraphon: enhancement test',
      manifestationLore: 'Aetherwrought Machineries',
      units: [
        {
          name: 'Slann Starmaster',
          regiment: 0,
          general: true,
          enhancements: ['Arcane Determination'],
        },
        { name: 'Skink Starpriest', regiment: 0, enhancements: ['Chameleonic Camouflage'] },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const aEngine = createEngine(aScenario);
  const SLANN_A = '0:0';
  const PRIEST_A = '0:1';
  const DRYADS_A = '1:6';
  const field = (): GameState => {
    const s = editable(startGame(aEngine, 1));
    const at: Record<string, [number, number]> = {
      [SLANN_A]: [20, 20],
      [PRIEST_A]: [30, 30],
      [DRYADS_A]: [30, 50],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(aScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'hero';
    s.stack = [];
    s.round = 2;
    return s;
  };

  it('Arcane Determination: +10 control score wholly within 12" of a friendly Manifestation', () => {
    const s = field();
    const slann = s.units[SLANN_A]!;
    expect(abilitiesOf(aScenario, slann).map((a) => a.id)).toContain(ARCANE_DETERMINATION_ID);
    expect(controlScoreBonusOf(aScenario, s, slann)).toBe(0);
    const ws = aScenario.armies[0].manifestationLore!.summons![0]!.warscrollId;
    const ctx = { scenario: aScenario, s, events: [], rng: new RngCursor(1) } as Ctx;
    expect(setUpManifestation(ctx, slann, ws, 26, 20)).toBe(true);
    s.stack = [];
    const m = Object.values(s.units).find(
      (u) => u.owner === 0 && u.isManifestation && u.status === 'battlefield',
    )!;
    placeUnit(aScenario, s, m.id, 26, 20);
    expect(controlScoreBonusOf(aScenario, s, slann)).toBe(10);
    placeUnit(aScenario, s, m.id, 50, 20);
    expect(controlScoreBonusOf(aScenario, s, slann)).toBe(0);
  });

  it('Chameleonic Camouflage: not visible to enemies more than 12" away until it moves', () => {
    const s = field();
    expect(
      (s.effects ?? []).some((e) => e.id === CAMOUFLAGE_EFFECT_ID && e.targetUnit === PRIEST_A),
    ).toBe(true);
    const seen = (st: GameState) =>
      isUnitVisible(aScenario, st, st.units[DRYADS_A]!, st.units[PRIEST_A]!);
    expect(seen(s)).toBe(false);
    placeUnit(aScenario, s, DRYADS_A, 30, 38);
    expect(seen(s)).toBe(true);
    placeUnit(aScenario, s, DRYADS_A, 30, 50);
    s.units[PRIEST_A]!.moved = 'normal';
    expect(seen(s)).toBe(true);
  });
});

describe('Golden Almanac (44dc-e00b-4874-831a; I638)', () => {
  const gScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-almanac-test',
      title: 'Seraphon: Golden Almanac test',
      units: [
        { name: 'Skink Starpriest', regiment: 0, general: true, enhancements: ['Golden Almanac'] },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const gEngine = createEngine(gScenario);
  const PRIEST_G = '0:0';
  const SAURUS_G = '0:1';
  const DRYADS_G = '1:6';
  const field = (dryadsAt: [number, number]): GameState => {
    const s = editable(startGame(gEngine, 1));
    const at: Record<string, [number, number]> = {
      [PRIEST_G]: [30, 30],
      [SAURUS_G]: [36, 30],
      [DRYADS_G]: dryadsAt,
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(gScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'movement';
    s.stack = [];
    s.round = 2;
    s.players[0].usedOncePerBattle = [];
    return s;
  };
  const options = (s: GameState) =>
    gEngine
      .unitOptions(s, PRIEST_G)
      .filter((x) => x.t === 'ability' && x.abilityId === GOLDEN_ALMANAC_ID);

  it('sets the bearer up near an edge, then a friendly unit within 6" of it, once a battle', () => {
    const s = field([60, 60]);
    const opts = options(s);
    expect(opts.map((o) => (o.t === 'ability' ? o.targets : null))).toEqual([[], [SAURUS_G]]);
    const r = gEngine.apply(s, {
      t: 'ability',
      unit: PRIEST_G,
      abilityId: GOLDEN_ALMANAC_ID,
      target: SAURUS_G,
    });
    const frames = r.state.stack.filter((f) => f.t === 'place');
    expect(
      frames.map((f) =>
        f.t === 'place' ? [f.unit, f.relocate?.kind, f.relocate?.reach, f.minEnemyGap] : null,
      ),
    ).toEqual([
      [SAURUS_G, 'emerge', 6, 9],
      [PRIEST_G, 'edge', 9, 9],
    ]);
    const after = editable(r.state);
    after.stack = [];
    expect(options(after)).toHaveLength(0);
  });

  it('is not offered while the bearer is in combat', () => {
    expect(options(field([30, 34]))).toHaveLength(0);
  });
});

describe('Lord of Space and Time (0fce-6b65-a981-2c08; I639)', () => {
  const lScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-lord-test',
      title: 'Seraphon: Lord of Space and Time test',
      units: [
        {
          name: 'Skink Starpriest',
          regiment: 0,
          general: true,
          enhancements: ['Lord of Space and Time'],
        },
        { name: 'Saurus Warriors', regiment: 0 },
        { name: 'Saurus Warriors', regiment: 0 },
        { name: 'Saurus Warriors', regiment: 0 },
        { name: 'Saurus Warriors', regiment: 0 },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const lEngine = createEngine(lScenario);
  const ENEMY = '1:6';
  const field = (): GameState => {
    const s = editable(startGame(lEngine, 1));
    const at: Record<string, [number, number]> = {
      '0:0': [30, 20],
      '0:1': [22, 20],
      '0:2': [30, 12],
      '0:3': [38, 20],
      '0:4': [30, 28],
      '0:5': [70, 20],
      [ENEMY]: [30, 36],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(lScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'endOfTurn' as GameState['phase'];
    s.stack = [];
    s.effects = [];
    s.players[0].usedOncePerBattle = [];
    return s;
  };
  const ctxOf = (state: GameState): Ctx =>
    ({ scenario: lScenario, s: state, events: [], rng: undefined as never }) as Ctx;
  const topChoice = (s: GameState) => {
    const top = s.stack[s.stack.length - 1];
    return top?.t === 'packChoice' ? top : undefined;
  };

  it('stores a time point for each friendly unit that has not moved, then halves enemy Move', () => {
    const s = field();
    s.units['0:2']!.moved = 'normal' as GameState['units'][string]['moved'];
    const ctx = ctxOf(s);
    askLordOfSpaceAndTime(ctx, 0);
    const first = topChoice(s)!;
    expect(first.options.map((o) => o.id).sort()).toEqual(['0:1', '0:3', '0:4']);
    s.stack.pop();
    answerLordOfSpaceAndTime(ctx, first, ['0:1', '0:3', '0:4']);
    expect(storedTimePoints(s.units['0:0']!)).toBe(3);
    expect(topChoice(s)).toBeUndefined();

    // A later turn: 2 more points makes 5, and the halving is offered.
    s.units['0:2']!.moved = null;
    askLordOfSpaceAndTime(ctx, 0);
    const again = topChoice(s)!;
    s.stack.pop();
    answerLordOfSpaceAndTime(ctx, again, ['0:1', '0:2']);
    expect(storedTimePoints(s.units['0:0']!)).toBe(5);
    const halve = topChoice(s)!;
    expect(halve.options.map((o) => o.id)).toEqual([ENEMY]);
    s.stack.pop();
    answerLordHalve(ctx, halve, [ENEMY]);
    const enemy = s.units[ENEMY]!;
    const move = profileOf(lScenario, enemy).move;
    expect(unitGrants(lScenario, s, enemy).moveBonus ?? 0).toBe(0);
    s.active = 1;
    expect(unitGrants(lScenario, s, enemy).moveBonus).toBe(-Math.floor(move / 2));
    // The end of the opponent's turn ends it, and the ability is used up.
    askLordOfSpaceAndTime(ctx, 0);
    expect(s.effects!.some((e) => e.id === LORD_HALVE_EFFECT_ID)).toBe(false);
    s.active = 0;
    askLordOfSpaceAndTime(ctx, 0);
    expect(topChoice(s)).toBeUndefined();
  });
});

describe('Chosen Hunter (ec9-6cd1-3cd7-f94e; I640)', () => {
  const cScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-hunter-test',
      title: 'Seraphon: Chosen Hunter test',
      units: [
        { name: 'Skink Starpriest', regiment: 0, general: true, enhancements: ['Chosen Hunter'] },
        { name: 'Saurus Warriors', regiment: 0 },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const cEngine = createEngine(cScenario);
  const HUNTER = '0:0';
  const NEAR = '0:1';
  const FAR = '0:2';
  const field = (): GameState => {
    const s = editable(startGame(cEngine, 1));
    const enemies = Object.keys(s.units).filter((id) => id.startsWith('1:'));
    const at: Record<string, [number, number]> = {
      [HUNTER]: [30, 20],
      [NEAR]: [36, 20],
      [FAR]: [70, 20],
    };
    enemies.forEach((id, i) => (at[id] = [10 + 8 * i, 50]));
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(cScenario, s, id, x, y);
    s.active = 0;
    s.round = 1;
    s.phase = 'hero';
    s.stack = [];
    s.players[0].usedOncePerBattle = [];
    return s;
  };
  const ctxOf = (state: GameState): Ctx =>
    ({ scenario: cScenario, s: state, events: [], rng: undefined as never }) as Ctx;

  it('picks an enemy with as much Health or more, and gives nearby Infantry +2" Move while it lives', () => {
    const s = field();
    const ctx = ctxOf(s);
    askChosenHunter(ctx, 0);
    const top = s.stack[s.stack.length - 1];
    expect(top?.t === 'packChoice' && top.key === 'chosenHunter').toBe(true);
    if (top?.t !== 'packChoice') return;
    const health = profileOf(cScenario, s.units[HUNTER]!).health;
    for (const o of top.options) {
      expect(profileOf(cScenario, s.units[o.id]!).health).toBeGreaterThanOrEqual(health);
    }
    const prey = top.defaults![0]!;
    s.stack.pop();
    answerChosenHunter(ctx, top, [prey]);
    // Not asked twice.
    askChosenHunter(ctx, 0);
    expect(s.stack.some((f) => f.t === 'packChoice' && f.key === 'chosenHunter')).toBe(false);
    expect(unitGrants(cScenario, s, s.units[NEAR]!).moveBonus).toBe(2);
    expect(unitGrants(cScenario, s, s.units[FAR]!).moveBonus ?? 0).toBe(0);
    s.units[prey]!.status = 'destroyed';
    expect(unitGrants(cScenario, s, s.units[NEAR]!).moveBonus ?? 0).toBe(0);
  });

  it('once its target is destroyed, the bearer can be an extra target of an asterism ability', () => {
    const s = field();
    s.round = 2;
    s.phase = 'movement';
    const prey = Object.keys(s.units).find((id) => id.startsWith('1:'))!;
    s.units[HUNTER]!.ext = { seraphon: { chosenPrey: prey } };
    s.players[0].ext = {
      seraphon: {
        asterisms: ['Rays of Chotec'],
        stages: ['astromatrix', 'leyLines', 'realmshaper'],
        completed: [],
        spells: 0,
        roundUsed: [],
      },
    };
    const use: Action = { t: 'ability', unit: NEAR, abilityId: RAYS_OF_CHOTEC_ID };
    // While the target lives, no extra target is asked.
    expect(cEngine.decision(cEngine.apply(s, use).state)?.kind).toBe('main');
    s.units[prey]!.status = 'destroyed';
    const r = cEngine.apply(s, use);
    const d = cEngine.decision(r.state)!;
    expect(d).toMatchObject({ kind: 'packChoice', key: CHOSEN_HUNTER_TARGET_KEY });
    const two = cEngine.apply(r.state, { t: 'choose', value: HUNTER }).state;
    expect(unitGrants(cScenario, two, two.units[HUNTER]!).runAndCharge).toBe(true);
    expect(unitGrants(cScenario, two, two.units[FAR]!).runAndCharge).toBeFalsy();
  });
});

describe('Starlight Summons, Engine of the Gods (02a4-dfb7-e8e0-6f26; I641)', () => {
  const sScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-starlight-test',
      title: 'Seraphon: Starlight Summons test',
      units: [
        { name: 'Engine of the Gods', regiment: 0, general: true },
        { name: 'Skink Starpriest', regiment: 0 },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const sEngine = createEngine(sScenario);
  const ENGINE = '0:0';
  const PRIEST = '0:1';
  const SAURUS = '0:2';
  const field = (): GameState => {
    const s = editable(startGame(sEngine, 1));
    const at: Record<string, [number, number]> = {
      [ENGINE]: [30, 20],
      [PRIEST]: [38, 20],
      [SAURUS]: [30, 30],
      '1:6': [30, 56],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(sScenario, s, id, x, y);
    s.active = 1;
    s.stack = [];
    s.players[0].usedOncePerTurn = [];
    s.units[ENGINE]!.ritualPoints = 1;
    s.units[PRIEST]!.ritualPoints = 4;
    const saurus = s.units[SAURUS]!;
    saurus.models[saurus.models.length - 1]!.alive = false;
    saurus.models[saurus.models.length - 2]!.alive = false;
    saurus.models[saurus.models.length - 3]!.alive = false;
    return s;
  };
  const ctxOf = (state: GameState): Ctx =>
    ({ scenario: sScenario, s: state, events: [], rng: undefined as never }) as Ctx;
  const top = (s: GameState) => {
    const f = s.stack[s.stack.length - 1];
    return f?.t === 'packChoice' ? f : undefined;
  };

  it("moves priests' ritual points to the Engine (6 at most) and spends them on slain models, at the end of any turn", () => {
    const s = field();
    const ctx = ctxOf(s);
    askStarlightSummons(ctx, 0);
    const first = top(s)!;
    expect(first.key).toBe('starlightSummonsPriests');
    expect(first.options.map((o) => o.id)).toEqual([PRIEST]);
    s.stack.pop();
    answerStarlightPriests(ctx, first, [PRIEST]);
    expect(s.units[ENGINE]!.ritualPoints).toBe(5);
    expect(s.units[PRIEST]!.ritualPoints).toBe(0);
    const second = top(s)!;
    expect(second.key).toBe('starlightSummonsReturn');
    expect(second.options.map((o) => o.id)).toContain(SAURUS);
    s.stack.pop();
    const health = profileOf(sScenario, s.units[SAURUS]!).health;
    const before = s.units[SAURUS]!.models.filter((m) => m.alive).length;
    answerStarlightReturn(ctx, second, [SAURUS]);
    const back = s.units[SAURUS]!.models.filter((m) => m.alive).length - before;
    expect(back).toBe(Math.min(3, Math.floor(5 / health)));
    expect(s.units[ENGINE]!.ritualPoints).toBe(5 - back * health);
    // Once per turn.
    askStarlightSummons(ctx, 0);
    expect(top(s)).toBeUndefined();
  });

  it('caps the Engine at 6 ritual points', () => {
    const s = field();
    s.units[ENGINE]!.ritualPoints = 4;
    const ctx = ctxOf(s);
    askStarlightSummons(ctx, 0);
    const first = top(s)!;
    s.stack.pop();
    answerStarlightPriests(ctx, first, [PRIEST]);
    expect(s.units[ENGINE]!.ritualPoints).toBe(6);
    expect(s.units[PRIEST]!.ritualPoints).toBe(2);
  });
});

describe('Circling Terrawings (c081-ba54-782e-47e2; I642)', () => {
  const tScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-terrawings-test',
      title: 'Seraphon: Circling Terrawings test',
      units: [
        { name: 'Engine of the Gods', regiment: 0, general: true },
        { name: 'Terrawings', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const tEngine = createEngine(tScenario);
  const MONSTER = '0:0';
  const WINGS = '0:1';
  const field = (wingsAt: [number, number]): GameState => {
    const s = editable(startGame(tEngine, 1));
    const at: Record<string, [number, number]> = {
      [MONSTER]: [30, 30],
      [WINGS]: wingsAt,
      '1:6': [30, 60],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(tScenario, s, id, x, y);
    s.stack = [];
    return s;
  };
  const ctxOf = (state: GameState): Ctx =>
    ({ scenario: tScenario, s: state, events: [], rng: new RngCursor(1) }) as unknown as Ctx;

  it('gives the Monster Ward (5+) while the Terrawings are wholly within its combat range', () => {
    const near = field([30, 33]);
    expect(unitGrants(tScenario, near, near.units[MONSTER]!).ward).toBe(5);
    const far = field([30, 45]);
    expect(unitGrants(tScenario, far, far.units[MONSTER]!).ward).toBe(6);
  });

  it('puts 1 damage point on the Terrawings for each successful ward roll, after the action', () => {
    const s = field([30, 33]);
    const ctx = ctxOf(s);
    wardsSaved(ctx, s.units[MONSTER]!, 2);
    expect(s.units[WINGS]!.damage + s.units[WINGS]!.models.filter((m) => !m.alive).length).toBe(0);
    settleTerrawings(ctx, 0);
    const wings = s.units[WINGS]!;
    const health = profileOf(tScenario, wings).health;
    const lost = wings.models.filter((m) => !m.alive).length * health + wings.damage;
    expect(lost).toBe(2);
    // Settled once.
    settleTerrawings(ctx, 0);
    expect(wings.models.filter((m) => !m.alive).length * health + wings.damage).toBe(2);
  });
});

describe('Deadly Cohesion and Swooping Assault (cb9f-f073-e67b-14ec, 0e8d-b516-5b79-1eab; I643, I644)', () => {
  const rScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-retreat-test',
      title: 'Seraphon: retreat test',
      units: [
        { name: 'Terradon Chief', regiment: 0, general: true },
        { name: 'Raptadon Hunters', regiment: 0 },
        { name: 'Raptadon Chargers', regiment: 0 },
        { name: 'Terradon Riders', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const rEngine = createEngine(rScenario);
  const CHIEF = '0:0';
  const HUNTERS = '0:1';
  const CHARGERS = '0:2';
  const RIDERS = '0:3';
  const ENEMY = '1:6';
  const field = (): GameState => {
    const s = editable(startGame(rEngine, 1));
    const at: Record<string, [number, number]> = {
      [CHIEF]: [60, 20],
      [HUNTERS]: [30, 10],
      [CHARGERS]: [30, 30],
      [RIDERS]: [70, 20],
      [ENEMY]: [30, 40],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(rScenario, s, id, x, y);
    closeIn(s, CHARGERS, ENEMY);
    s.active = 0;
    s.phase = 'shooting';
    s.stack = [];
    s.effects = [];
    s.players[0].usedOncePerTurn = [];
    return s;
  };
  const ctxOf = (state: GameState): Ctx =>
    ({ scenario: rScenario, s: state, events: [], rng: undefined as never }) as Ctx;
  /** Moves `mover` toward `anchor` until they are in combat. */
  function closeIn(s: GameState, mover: string, anchor: string): void {
    const a = s.units[anchor]!.models[0]!;
    for (let d = 12; d > 0; d -= 0.25) {
      placeUnit(rScenario, s, mover, a.x, a.y - d);
      if (enemiesInCombat(rScenario, s, s.units[mover]!).some((e) => e.id === anchor)) return;
      if (enemiesInCombat(rScenario, s, s.units[anchor]!).some((e) => e.id === mover)) return;
    }
  }
  const shot = (target: string) =>
    ({
      t: 'attacks',
      attacker: HUNTERS,
      target,
      weapon: 'x',
      mode: 'shoot',
      attacks: 1,
      hits: 0,
      crits: 0,
      wounds: 0,
      unsaved: 0,
      mortal: 0,
      damage: 0,
      warded: 0,
      dice: { hit: [], wound: [], save: [], ward: [] },
    }) as never;
  const top = (s: GameState) => s.stack[s.stack.length - 1];

  it('Deadly Cohesion: after the Hunters shoot one enemy, Chargers in combat with it retreat unharmed and can still charge', () => {
    const s = field();
    expect(enemiesInCombat(rScenario, s, s.units[CHARGERS]!).map((u) => u.id)).toEqual([ENEMY]);
    const ctx = ctxOf(s);
    ctx.events.push(shot(ENEMY));
    askDeadlyCohesion(ctx, 0);
    const q = top(s);
    expect(q?.t === 'packChoice' ? q.options.map((o) => o.id) : null).toEqual([CHARGERS]);
    if (q?.t !== 'packChoice') return;
    s.stack.pop();
    answerDeadlyCohesion(ctx, q, [CHARGERS]);
    const f = top(s);
    expect(f?.t === 'place' ? [f.unit, f.reason, f.noRetreatDamage] : null).toEqual([
      CHARGERS,
      'retreat',
      true,
    ]);
    expect(unitGrants(rScenario, s, s.units[CHARGERS]!).retreatAndCharge).toBe(true);
    // Once per turn.
    s.stack.pop();
    askDeadlyCohesion(ctx, 0);
    expect(top(s)).toBeUndefined();
  });

  it('Deadly Cohesion is not offered when the Hunters shot at two units', () => {
    const s = field();
    const ctx = ctxOf(s);
    ctx.events.push(shot(ENEMY), shot(CHIEF));
    askDeadlyCohesion(ctx, 0);
    expect(top(s)).toBeUndefined();
  });

  it('Swooping Assault: the Riders and a Terradon Chief in combat retreat unharmed, the Chief within 3" of the Riders', () => {
    const s = field();
    placeUnit(rScenario, s, CHARGERS, 60, 60);
    closeIn(s, RIDERS, ENEMY);
    const e = s.units[ENEMY]!.models[0]!;
    for (let d = 12; d > 0; d -= 0.25) {
      placeUnit(rScenario, s, CHIEF, e.x, e.y + d);
      if (enemiesInCombat(rScenario, s, s.units[CHIEF]!).some((u) => u.id === ENEMY)) break;
    }
    s.phase = 'combat';
    const ctx = ctxOf(s);
    askSwoopingAssault(ctx, 0);
    const q = top(s);
    expect(q?.t === 'packChoice' ? q.options.map((o) => o.id) : null).toEqual([RIDERS, CHIEF]);
    if (q?.t !== 'packChoice') return;
    s.stack.pop();
    answerSwoopingAssault(ctx, q, [RIDERS, CHIEF]);
    const frames = s.stack.filter((f) => f.t === 'place');
    expect(
      frames.map((f) =>
        f.t === 'place' ? [f.unit, f.reason, f.noRetreatDamage, f.noFurtherFrom?.unit] : null,
      ),
    ).toEqual([
      [CHIEF, 'retreat', true, RIDERS],
      [RIDERS, 'retreat', true, undefined],
    ]);
    s.stack = [];
    askSwoopingAssault(ctx, 0);
    expect(top(s)).toBeUndefined();
  });
});

describe('Inspire Carnage, Saurus Oldblood on Carnosaur (27f7-5ca3-66c9-15d6; I645)', () => {
  const iScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-carnage-test',
      title: 'Seraphon: Inspire Carnage test',
      units: [
        { name: 'Saurus Oldblood on Carnosaur', regiment: 0, general: true },
        { name: 'Saurus Warriors', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const iEngine = createEngine(iScenario);
  const OLDBLOOD = '0:0';
  const SAURUS = '0:1';
  const ENEMY = '1:6';
  const field = (): GameState => {
    const s = editable(startGame(iEngine, 1));
    const at: Record<string, [number, number]> = {
      [OLDBLOOD]: [30, 20],
      [SAURUS]: [30, 28],
      [ENEMY]: [30, 45],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(iScenario, s, id, x, y);
    const e = s.units[SAURUS]!.models[0]!;
    for (let d = 12; d > 0; d -= 0.25) {
      placeUnit(iScenario, s, ENEMY, e.x, e.y + d);
      if (enemiesInCombat(iScenario, s, s.units[SAURUS]!).some((u) => u.id === ENEMY)) break;
    }
    s.active = 0;
    s.phase = 'combat';
    s.stack = [];
    s.players[0].usedOncePerTurn = [];
    return s;
  };
  const top = (s: GameState) => s.stack[s.stack.length - 1];

  it('after the Oldblood fights, other units in combat nearby pile in and deal D3 mortal damage', () => {
    const s = field();
    const ctx = { scenario: iScenario, s, events: [], rng: new RngCursor(5) } as unknown as Ctx;
    // The Oldblood is fighting.
    s.stack.push({ t: 'targets', unit: OLDBLOOD, mode: 'fight' } as never);
    watchInspireCarnage(ctx, 0);
    expect(top(s)?.t).toBe('targets');
    // Its fight has resolved.
    s.stack = [];
    watchInspireCarnage(ctx, 0);
    const q = top(s);
    expect(q?.t === 'packChoice' ? [q.key, q.options.map((o) => o.id)] : null).toEqual([
      'inspireCarnage',
      [SAURUS],
    ]);
    if (q?.t !== 'packChoice') return;
    s.stack.pop();
    answerInspireCarnage(ctx, q, [SAURUS]);
    const pile = top(s);
    expect(pile?.t === 'place' ? [pile.unit, pile.reason] : null).toEqual([SAURUS, 'pileIn']);
    // The pile-in is done: the enemy is picked.
    s.stack.pop();
    watchInspireCarnage(ctx, 0);
    const pick = top(s);
    expect(pick?.t === 'packChoice' ? [pick.key, pick.options.map((o) => o.id)] : null).toEqual([
      'inspireCarnageEnemy',
      [ENEMY],
    ]);
    if (pick?.t !== 'packChoice') return;
    s.stack.pop();
    answerInspireCarnageEnemy(ctx, pick, [ENEMY]);
    const roll = ctx.events.find((ev) => ev.t === 'roll' && ev.label.startsWith('Inspire Carnage'));
    expect(roll).toBeDefined();
    // Once per turn: the next fight asks nothing.
    s.stack = [{ t: 'targets', unit: OLDBLOOD, mode: 'fight' } as never];
    watchInspireCarnage(ctx, 0);
    s.stack = [];
    watchInspireCarnage(ctx, 0);
    expect(top(s)).toBeUndefined();
  });
});

describe('Concentrated Beam, Bastiladon with Solar Engine (8320-79b1-186e-4945; I646)', () => {
  const bScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-beam-test',
      title: 'Seraphon: Concentrated Beam test',
      units: [{ name: 'Bastiladon with Solar Engine', regiment: 0, general: true }],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const bEngine = createEngine(bScenario);
  const BASTI = '0:0';
  const ENEMY = '1:6';
  const OTHER = '1:0';
  const field = (): GameState => {
    const s = editable(startGame(bEngine, 1));
    const at: Record<string, [number, number]> = {
      [BASTI]: [30, 10],
      [ENEMY]: [30, 25],
      [OTHER]: [45, 25],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(bScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'shooting';
    s.stack = [];
    s.effects = [];
    s.players[0].usedOncePerTurn = [];
    return s;
  };
  const solarId = (s: GameState) =>
    profileOf(bScenario, s.units[BASTI]!).weapons.find((w) => w.name.trim() === 'Solar Engine')!.id;

  it('gives the Solar Engine target a solar focus point and +X Damage, clearing other enemies', () => {
    const s = field();
    s.units[OTHER]!.ext = { seraphon: { solarFocus: 2 } };
    s.units[ENEMY]!.ext = { seraphon: { solarFocus: 1 } };
    const r = bEngine.apply(s, {
      t: 'shoot',
      unit: BASTI,
      allocations: [{ weaponId: solarId(s), target: ENEMY }],
    });
    expect(solarFocus(r.state.units[ENEMY]!)).toBe(2);
    expect(solarFocus(r.state.units[OTHER]!)).toBe(0);
    expect(r.state.effects?.find((e) => e.id === BEAM_EFFECT_ID)?.data?.x).toBe(2);
    const base = profileOf(bScenario, r.state.units[BASTI]!).weapons.find(
      (w) => w.name.trim() === 'Solar Engine',
    )!;
    const w = abilityWeapon(bScenario, r.state, r.state.units[BASTI]!, base);
    expect(w.damage.plus).toBe(base.damage.plus + 2);
  });
});

describe('Slann Starmaster (Scourge of Aqshy): Celestial Unmaking and Cometary Alignment (I647, I648)', () => {
  const sScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-scourge-slann-test',
      title: 'Seraphon: Scourge Slann test',
      units: [{ name: 'Slann Starmaster (Scourge of Aqshy)', regiment: 0, general: true }],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const sEngine = createEngine(sScenario);
  const SLANN = '0:0';
  const field = (): GameState => {
    const s = editable(startGame(sEngine, 1));
    const enemies = Object.keys(s.units).filter((id) => id.startsWith('1:'));
    const at: Record<string, [number, number]> = { [SLANN]: [30, 10] };
    enemies.forEach((id, i) => (at[id] = [10 + 8 * i, 18]));
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(sScenario, s, id, x, y);
    s.active = 0;
    s.stack = [];
    s.effects = [];
    s.players[0].usedOncePerBattle = [];
    return s;
  };
  const ctxOf = (state: GameState): Ctx =>
    ({ scenario: sScenario, s: state, events: [], rng: undefined as never }) as Ctx;

  it("Celestial Unmaking leaves the target's weapons only the Companion ability", () => {
    const s = field();
    const target = Object.values(s.units).find(
      (u) =>
        u.owner === 1 &&
        profileOf(sScenario, u).weapons.some((w) => w.abilities.some((a) => a.t !== 'companion')),
    )!;
    getAbility(CELESTIAL_UNMAKING_ID)!.resolve!({
      ctx: ctxOf(s),
      unit: s.units[SLANN]!,
      target,
    } as never);
    expect(s.effects!.find((e) => e.id === CELESTIAL_UNMAKING_ID)?.expires).toBe('startOfNextTurn');
    for (const w of profileOf(sScenario, target).weapons) {
      const now = abilityWeapon(sScenario, s, target, w);
      expect(now.abilities.every((a) => a.t === 'companion')).toBe(true);
    }
  });

  it('Cometary Alignment sets both fury levels to 7 in the picked round, then 1 the round after', () => {
    const s = field();
    s.round = 1;
    s.players[0].furyLevel = 1;
    s.players[1].furyLevel = 2;
    const ctx = ctxOf(s);
    cometaryAlignment(ctx, 0);
    const q = s.stack[s.stack.length - 1];
    expect(q?.t === 'packChoice' ? q.options.map((o) => o.id) : null).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    if (q?.t !== 'packChoice') return;
    s.stack.pop();
    answerCometaryAlignment(ctx, q, ['3']);
    expect([s.players[0].furyLevel, s.players[1].furyLevel]).toEqual([1, 2]);
    s.round = 2;
    cometaryAlignment(ctx, 0);
    expect([s.players[0].furyLevel, s.players[1].furyLevel]).toEqual([1, 2]);
    s.round = 3;
    cometaryAlignment(ctx, 0);
    expect([s.players[0].furyLevel, s.players[1].furyLevel]).toEqual([7, 7]);
    s.round = 4;
    cometaryAlignment(ctx, 0);
    expect([s.players[0].furyLevel, s.players[1].furyLevel]).toEqual([1, 1]);
  });
});

describe('Arcane Aureole, Slann Starmaster (Scourge of Aqshy) (7322-d7fb-285d-0535; I649)', () => {
  const zScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-aureole-test',
      title: 'Seraphon: Arcane Aureole test',
      manifestationLore: 'Aetherwrought Machineries',
      units: [{ name: 'Slann Starmaster (Scourge of Aqshy)', regiment: 0, general: true }],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const zEngine = createEngine(zScenario);
  const SLANN_Z = '0:0';

  it("spends rage dice for +X Damage on a nearby Manifestation's melee weapons this turn", () => {
    const s = editable(startGame(zEngine, 1));
    keepOnly(s, [SLANN_Z, '1:6']);
    placeUnit(zScenario, s, SLANN_Z, 20, 20);
    placeUnit(zScenario, s, '1:6', 30, 50);
    s.active = 0;
    s.phase = 'hero';
    s.stack = [];
    const ws = zScenario.armies[0].manifestationLore!.summons![0]!.warscrollId;
    const ctx = { scenario: zScenario, s, events: [], rng: new RngCursor(1) } as Ctx;
    expect(setUpManifestation(ctx, s.units[SLANN_Z]!, ws, 26, 20)).toBe(true);
    s.stack = [];
    const m = Object.values(s.units).find(
      (u) => u.owner === 0 && u.isManifestation && u.status === 'battlefield',
    )!;
    s.phase = 'combat';
    s.players[0].rageDice = 2;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    s.players[0].usedOncePerTurn = [];
    const offered = startOfCombatAbilities(zScenario, s, 0).filter(
      (o) => o.ability === 'pack' && o.abilityId === ARCANE_AUREOLE_ID,
    );
    expect(offered.map((o) => o.targets)).toEqual([[m.id]]);
    const r = zEngine.apply(s, {
      t: 'ability',
      unit: SLANN_Z,
      abilityId: ARCANE_AUREOLE_ID,
      target: m.id,
    });
    const q = r.state.stack[r.state.stack.length - 1];
    expect(q?.t === 'packChoice' ? q.options.map((o) => o.id) : null).toEqual(['1', '2']);
    if (q?.t !== 'packChoice') return;
    const after = editable(r.state);
    after.stack.pop();
    const ctx2 = { scenario: zScenario, s: after, events: [], rng: new RngCursor(1) } as Ctx;
    answerArcaneAureole(ctx2, q, ['2']);
    expect(after.players[0].rageDice).toBe(0);
    expect(after.players[1].furyLevel).toBe(2);
    const melee = profileOf(zScenario, after.units[m.id]!).weapons.find((w) => w.kind === 'melee');
    if (melee) {
      expect(abilityWeapon(zScenario, after, after.units[m.id]!, melee).damage.plus).toBe(
        melee.damage.plus + 2,
      );
    }
  });
});

describe('Saurus Scar-Veteran on Aggradon (Scourge of Aqshy): The Hunt Begins and Saurian Ambush (I850, I851)', () => {
  const hScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-hunt-test',
      title: 'Seraphon: The Hunt Begins test',
      units: [
        { name: 'Saurus Scar-Veteran on Aggradon (Scourge of Aqshy)', regiment: 0 },
        { name: 'Raptadon Chargers', regiment: 1 },
        { name: 'Skink Starpriest', regiment: 1, general: true },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const hEngine = createEngine(hScenario);
  const HERO = '0:0';
  const CHARGERS = '0:1';

  function deploy(): GameState {
    let s = hEngine.newGame(3, { deploy: true });
    for (let i = 0; i < 200; i++) {
      const d = hEngine.decision(s);
      if (!d) break;
      if (d.kind === 'packChoice' && d.key === 'theHuntBegins') {
        expect(d.options.map((o) => o.id)).toContain(CHARGERS);
        s = hEngine.apply(s, { t: 'choose', value: CHARGERS }).state;
        continue;
      }
      if (d.kind !== 'place' || d.reason !== 'deploy') break;
      // Regiment 0 (the Scar-Veteran) deploys first, before the Chargers.
      const action: Action =
        d.unit === HERO
          ? { t: 'ability', unit: d.unit, abilityId: THE_HUNT_BEGINS_ID }
          : { t: 'place', placement: npcDeployPlacement(hScenario, s, s.units[d.unit]!)! };
      s = hEngine.apply(s, action).state;
    }
    return s;
  }

  it('the Scar-Veteran and a Cavalry unit go into reserve stalking the prey, then strike from a battlefield edge', () => {
    const deployed = deploy();
    expect(stalkingThePrey(deployed.units[HERO]!)).toBe(true);
    expect(stalkingThePrey(deployed.units[CHARGERS]!)).toBe(true);
    const s = editable(deployed);
    s.stack = [];
    s.round = 2;
    s.active = 0;
    s.phase = 'movement';
    const ctx = { scenario: hScenario, s, events: [], rng: new RngCursor(1) } as Ctx;
    askSaurianAmbush(ctx, 0);
    const q = s.stack[s.stack.length - 1];
    expect(q?.t === 'packChoice' ? q.key : null).toBe('saurianAmbush');
    if (q?.t !== 'packChoice') return;
    s.stack.pop();
    answerSaurianAmbush(ctx, q, ['yes']);
    const frames = s.stack.filter((f) => f.t === 'place');
    expect(
      frames.map((f) =>
        f.t === 'place' ? [f.unit, f.relocate?.kind, f.relocate?.reach, f.minEnemyGap] : null,
      ),
    ).toEqual([
      [CHARGERS, 'edge', 7, 9],
      [HERO, 'edge', 7, 9],
    ]);
    expect(stalkingThePrey(s.units[HERO]!)).toBe(false);
  });

  it('Reptilian Instincts: after an enemy Shoot ability, the stalking units are set up near the shooter, then rage dice move them (I852)', () => {
    const s = editable(deploy());
    s.stack = [];
    s.round = 2;
    s.active = 1;
    s.phase = 'shooting';
    const shooter = s.units['1:0']!;
    expect(shooter.status).toBe('battlefield');
    const ctx = { scenario: hScenario, s, events: [], rng: new RngCursor(1) } as Ctx;
    shootDeclared(ctx, shooter, []);
    watchReptilianInstincts(ctx, 0);
    const q = s.stack[s.stack.length - 1];
    expect(q?.t === 'packChoice' ? q.key : null).toBe('reptilianInstincts');
    if (q?.t !== 'packChoice') return;
    s.stack.pop();
    answerReptilianInstincts(ctx, q, ['yes']);
    const frames = s.stack.filter((f) => f.t === 'place');
    expect(
      frames.map((f) =>
        f.t === 'place'
          ? [f.unit, f.relocate?.kind, f.relocate?.target, f.relocate?.reach, f.minEnemyGap]
          : null,
      ),
    ).toEqual([
      [CHARGERS, 'emerge', '1:0', 18, 9],
      [HERO, 'emerge', '1:0', 18, 9],
    ]);
    expect(s.units[HERO]!.abilitiesUsed).toContain(REPTILIAN_INSTINCTS_ID);
    // Both set up: the rage dice question follows.
    s.stack = [];
    s.units[HERO]!.status = 'battlefield';
    s.units[CHARGERS]!.status = 'battlefield';
    s.players[0].rageDice = 2;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    watchReptilianInstincts(ctx, 0);
    const r = s.stack[s.stack.length - 1];
    expect(r?.t === 'packChoice' ? r.options.map((o) => o.id) : null).toEqual(['1', '2']);
    if (r?.t !== 'packChoice') return;
    s.stack.pop();
    answerReptilianRage(ctx, r, ['2']);
    expect(s.players[0].rageDice).toBe(0);
    expect(s.players[1].furyLevel).toBe(2);
    expect(
      s.stack.map((f) => (f.t === 'place' ? [f.unit, f.allowance, f.noFurtherFrom?.unit] : null)),
    ).toEqual([
      [CHARGERS, 2, '1:0'],
      [HERO, 2, '1:0'],
    ]);
    // Once per turn: a second Shoot ability asks nothing.
    s.stack = [];
    shootDeclared(ctx, shooter, []);
    watchReptilianInstincts(ctx, 0);
    expect(s.stack).toEqual([]);
  });
});

describe('Arcane Receptivity (5e50-d938-39d2-19a6; I853)', () => {
  const rScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-receptivity-test',
      title: 'Seraphon: Arcane Receptivity test',
      units: [
        { name: 'Slann Starmaster', regiment: 0, general: true },
        { name: 'Skink Starpriest', regiment: 0, enhancements: ['Arcane Receptivity'] },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const rEngine = createEngine(rScenario);
  const SLANN_R = '0:0';
  const PRIEST_R = '0:1';
  const DRYADS_R = '1:6';
  const field = (slannAt: [number, number]): GameState => {
    const s = editable(startGame(rEngine, 1));
    const at: Record<string, [number, number]> = {
      [SLANN_R]: slannAt,
      [PRIEST_R]: [20, 25],
      [DRYADS_R]: [20, 46],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(rScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'hero';
    s.stack = [];
    s.round = 2;
    const ctx = { scenario: rScenario, s, events: [], rng: new RngCursor(1) } as Ctx;
    layBattleEffects(ctx, 0);
    return s;
  };
  const spellTargets = (s: GameState): string[] =>
    magicOptionsForUnit(rScenario, s, s.units[SLANN_R]!, true).flatMap((o) =>
      o.t === 'ability' && o.kind === 'spell' ? o.targets : [],
    );

  it('a Seraphon wizard wholly within 18" measures its spells, unbinds and banishes from the hero', () => {
    const near = field([20, 12]);
    expect(unbindFociOf(rScenario, near, near.units[SLANN_R]!).map((u) => u.id)).toEqual([
      PRIEST_R,
    ]);
    expect(spellTargets(near)).toContain(DRYADS_R);
    // Not used up by a spell.
    expect(spellFocusOf(rScenario, near, near.units[SLANN_R]!)?.effect.id).toBe(
      '5e50-d938-39d2-19a6:focus',
    );
    // Without the trait's hero in reach, the Dryads are too far for the Slann alone.
    near.effects = (near.effects ?? []).filter((e) => !e.id.startsWith('5e50'));
    expect(spellTargets(near)).not.toContain(DRYADS_R);
  });

  it('a unit more than 18" away does not benefit', () => {
    const far = field([20, 2]);
    expect(unbindFociOf(rScenario, far, far.units[SLANN_R]!)).toEqual([]);
  });
});

describe('Calm and Collected (c80c-5bca-cd5b-a7e7; I854)', () => {
  const cScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-calm-test',
      title: 'Seraphon: Calm and Collected test',
      units: [
        { name: 'Slann Starmaster', regiment: 0, general: true },
        { name: 'Skink Starpriest', regiment: 0, enhancements: ['Calm and Collected'] },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const cEngine = createEngine(cScenario);

  it('lowers both fury levels by the same amount, to a minimum of 0, once per battle', () => {
    const s = editable(startGame(cEngine, 1));
    s.active = 0;
    s.stack = [];
    s.players[0].furyLevel = 4;
    s.players[1].furyLevel = 1;
    s.players[0].usedOncePerBattle = [];
    const ctx = { scenario: cScenario, s, events: [], rng: new RngCursor(1) } as Ctx;
    askCalmAndCollected(ctx, 0);
    const q = s.stack.find((f) => f.t === 'packChoice' && f.key === 'calmAndCollected');
    expect(q?.t === 'packChoice' ? q.options.map((o) => o.id) : null).toEqual(['1', '2', '3']);
    if (q?.t !== 'packChoice') return;
    s.stack = [];
    answerCalmAndCollected(ctx, q, ['3']);
    expect([s.players[0].furyLevel, s.players[1].furyLevel]).toEqual([1, 0]);
    askCalmAndCollected(ctx, 0);
    expect(s.stack.some((f) => f.t === 'packChoice' && f.key === 'calmAndCollected')).toBe(false);
  });
});

describe('Battle Damaged on the Engine of the Gods and the Skink Oracle on Troglodon (fa62-d893-f4fe-2fd5, eb1a-77ee-85cb-e72d)', () => {
  const bScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-damaged-test',
      title: 'Seraphon: Battle Damaged test',
      units: [
        { name: 'Engine of the Gods', regiment: 0, general: true },
        { name: 'Skink Oracle on Troglodon', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const bEngine = createEngine(bScenario);

  it("sets the beast's melee Attacks from 10 damage points", () => {
    const s = editable(startGame(bEngine, 1));
    for (const [id, name, attacks] of [
      ['0:0', "Stegadon's Horns and Feet", 4],
      ['0:1', "Troglodon's Jaws and Claws", 3],
    ] as const) {
      const u = s.units[id]!;
      const w = profileOf(bScenario, u).weapons.find((x) => x.name.trim() === name)!;
      u.damage = 9;
      expect(abilityWeapon(bScenario, s, u, w).attacks).toEqual(w.attacks);
      u.damage = 10;
      expect(abilityWeapon(bScenario, s, u, w).attacks).toEqual({ n: 0, sides: 0, plus: attacks });
    }
  });
});

describe('Crest of Chotec (9326-d3d7-11ca-be2c; I855)', () => {
  const cScenario = createScenario([
    {
      ...SERAPHON_PLACEHOLDER,
      id: 'seraphon-crest-test',
      title: 'Seraphon: Crest of Chotec test',
      units: [
        { name: 'Skink Starpriest', regiment: 0, general: true, enhancements: ['Crest of Chotec'] },
        { name: 'Slann Starmaster', regiment: 0 },
      ],
    },
    SYLVANETH_LORDS_OF_THE_CLAN,
  ]);
  const cEngine = createEngine(cScenario);
  const PRIEST_C = '0:0';
  const SLANN_C = '0:1';
  const ENEMY_C = '1:0';
  const field = (): GameState => {
    const s = editable(startGame(cEngine, 1));
    const at: Record<string, [number, number]> = {
      [PRIEST_C]: [20, 20],
      [SLANN_C]: [40, 40],
      [ENEMY_C]: [20, 25],
    };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(cScenario, s, id, x, y);
    s.active = 0;
    s.phase = 'shooting';
    s.stack = [];
    s.round = 2;
    s.players[1].rageDice = 0;
    return s;
  };

  it('targets a point within 6" (+2" per asterism) and hurts each unit its line crosses on a 2+', () => {
    const s = field();
    const option = cEngine
      .unitOptions(s, PRIEST_C)
      .find((o) => o.t === 'ability' && o.abilityId === CREST_OF_CHOTEC_ID);
    // 6", plus 2" for each asterism witnessed so far.
    const witnessed = asterismCount(cScenario, s, 0);
    expect(option?.t === 'ability' ? option.pointRange : null).toBe(6 + 2 * witnessed);
    // A point beyond the enemy hero, so the line from it to the priest runs across it.
    const point = { x: 20, y: 20 + 6 + 2 * witnessed };
    expect(
      pointInReach(
        cScenario,
        s.units[PRIEST_C]!,
        point.x,
        point.y,
        crestRange(cScenario, s, s.units[PRIEST_C]!),
      ),
    ).toBe(true);
    expect(crestLineUnits(cScenario, s, s.units[PRIEST_C]!, point).map((u) => u.id)).toEqual([
      ENEMY_C,
    ]);
    // Too far: refused.
    expect(() =>
      cEngine.apply(s, {
        t: 'ability',
        unit: PRIEST_C,
        abilityId: CREST_OF_CHOTEC_ID,
        point: { x: 20, y: 70 },
      }),
    ).toThrow();
    const r = cEngine.apply(s, {
      t: 'ability',
      unit: PRIEST_C,
      abilityId: CREST_OF_CHOTEC_ID,
      point,
    });
    const rolls = r.events.filter((e) => e.t === 'roll' && e.label.startsWith('Crest of Chotec'));
    expect(rolls).toHaveLength(1);
    const die = rolls[0]!.t === 'roll' ? rolls[0]!.dice[0]! : 0;
    // A 2+ inflicts that much mortal damage (a ward may still stop some of it).
    const hurt = r.events.filter(
      (e) => e.t === 'damage' && e.unit === ENEMY_C && e.source === 'Crest of Chotec',
    );
    expect(hurt.length).toBe(die >= 2 ? 1 : 0);
    // Once per turn.
    expect(
      cEngine
        .unitOptions(r.state, PRIEST_C)
        .some((o) => o.t === 'ability' && o.abilityId === CREST_OF_CHOTEC_ID),
    ).toBe(false);
  });
});
