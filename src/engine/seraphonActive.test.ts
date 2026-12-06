/**
 * Seraphon activated abilities (task M4h, revised in D1): Scry the Stars, Coatl Familiar and Armour
 * Cruncher. One block per ability; printed text in data/factions/seraphon.json, readings in
 * docs/RULES-DECISIONS.md I104, I105 and D1. Venomite Swarm, Celestial Conduit, Ark of Sotek and
 * Star-venom are gone from the data.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { attackModifiers } from '../rules/core/modifiers.js';
import { clearExpiredEffects, effectiveWard } from './abilities/effects.js';
import {
  ARK_OF_SOTEK_ID,
  ARMOUR_CRUNCHER_ID,
  CELESTIAL_CONDUIT_ID,
  COATL_FAMILIAR_ID,
  SCRY_THE_STARS_ID,
  STAR_VENOM_ID,
  VENOMITE_SWARM_ID,
} from './abilities/seraphon.js';
import { ARMOUR_CRUNCHER_ROLL_ID } from './seraphonActive.js';
import { EYE_OF_TEPOK_ID, JAWS_OF_ITZL_ID } from '../rules/factions/seraphon.js';
import { createEngine, createScenario, type GameState } from './index.js';
import { profileOf } from './query.js';
import type { Action, GameEvent, UnitId } from './types.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  skipWindows,
  startGame,
} from './test-helpers.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const KROAK = '0:0';
const COMETS_CALL = '78d-5a7e-a6c9-7674';
const SUNBLOOD = '0:2';
const ASTROLITH = '0:4';
const WARRIORS = '0:5';
const STARSEER = '0:6';
const BASTILADON = '0:7';
const HUNTERS = '0:8';
const DRYADS = '1:6';

type Phase = GameState['phase'];

function arena(at: Record<string, [number, number, number?]>, phase: Phase): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y, facing]] of Object.entries(at)) placeUnit(scenario, s, id, x, y, facing);
  s.active = 0;
  s.phase = phase;
  s.stack = [];
  s.players[0].cp = 0;
  s.players[1].cp = 0;
  s.players[0].rageDice = 0;
  s.players[1].rageDice = 0;
  return s;
}

const option = (s: GameState, id: UnitId, abilityId: string) =>
  engine.unitOptions(s, id).find((o) => o.t === 'ability' && o.abilityId === abilityId);
const rolls = (events: GameEvent[], label: string): number[] =>
  events.flatMap((e) => (e.t === 'roll' && e.label === label ? e.dice : []));
const use = (unit: UnitId, abilityId: string, extra: Partial<Action> = {}): Action =>
  ({ t: 'ability', unit, abilityId, ...extra }) as Action;
const effectsOf = (s: GameState, id: string, target?: UnitId) =>
  (s.effects ?? []).filter((e) => e.id === id && (!target || e.targetUnit === target));

/** Two units standing in combat, the first facing the second. */
const duel = (a: string, b: string, extra: Record<string, [number, number, number?]> = {}) =>
  arena({ [a]: [30, 30, 90], [b]: [34, 30, 270], ...extra }, 'combat');

describe('gone from the data since D1', () => {
  it('Venomite Swarm, Ark of Sotek, Star-venom and Celestial Conduit are never offered', () => {
    const s = enterCombat(
      engine,
      arena({ [SUNBLOOD]: [30, 22], [BASTILADON]: [40, 22], [DRYADS]: [30, 25.5] }, 'combat'),
    );
    for (const id of [VENOMITE_SWARM_ID, ARK_OF_SOTEK_ID, STAR_VENOM_ID, CELESTIAL_CONDUIT_ID]) {
      for (const u of [SUNBLOOD, BASTILADON, HUNTERS, ASTROLITH]) {
        expect(s.units[u] ? option(s, u, id) : undefined).toBeUndefined();
      }
    }
    const d = engine.decision(s);
    const offered = d?.kind === 'reaction' ? d.options.map((o) => o.ability) : [];
    expect(offered).not.toContain('venomiteSwarm');
    expect(offered).not.toContain('arkOfSotek');
  });
});

describe('Armour Cruncher (f6fe-3e8d-dd90-00b8)', () => {
  const field = () => {
    const s = duel(BASTILADON, DRYADS);
    s.players[0].rageDice = 3;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    return enterCombat(engine, s);
  };
  const offered = (s: GameState): string[] => {
    const d = engine.decision(s);
    return d?.kind === 'reaction' && d.trigger === 'start:combat'
      ? d.options.flatMap((o) =>
          o.unit === BASTILADON && o.ability?.startsWith('armourCruncher') ? [o.ability] : [],
        )
      : [];
  };
  const cruncher = () => use(BASTILADON, ARMOUR_CRUNCHER_ID, { target: DRYADS });
  const rolled = () => use(BASTILADON, ARMOUR_CRUNCHER_ROLL_ID, { target: DRYADS });

  it('is offered in the start-of-combat window: spending a rage dice (with one) or rolling a dice (always)', () => {
    const s = field();
    expect(engine.decision(s)).toMatchObject({
      kind: 'reaction',
      trigger: 'start:combat',
      player: 0,
    });
    expect(offered(s)).toEqual(['armourCruncher', 'armourCruncherRoll']);
    const none = duel(BASTILADON, DRYADS);
    none.players[0].rageDice = 0;
    expect(offered(enterCombat(engine, none))).toEqual(['armourCruncherRoll']);
  });

  it('is not offered while a fighter is picked, nor once any unit has fought (Core 13.1)', () => {
    const picking = skipWindows(engine, field());
    expect(engine.decision(picking)).toMatchObject({ kind: 'fightPick' });
    expect(option(picking, BASTILADON, ARMOUR_CRUNCHER_ID)).toBeUndefined();
    expect(option(picking, BASTILADON, ARMOUR_CRUNCHER_ROLL_ID)).toBeUndefined();
    expect(() => engine.apply(picking, cruncher())).toThrow();
    expect(() => engine.apply(picking, rolled())).toThrow();
    const fought = engine.apply(picking, { t: 'fight', unit: BASTILADON }).state;
    expect(() => engine.apply(fought, rolled())).toThrow();
  });

  it('is once per unit per turn: after one use neither option is offered again', () => {
    const r = engine.apply(field(), rolled());
    expect(offered(r.state)).toEqual([]);
    expect(() => engine.apply(r.state, cruncher())).toThrow();
    expect(() => engine.apply(r.state, rolled())).toThrow();
  });

  it('spending a rage dice always applies the effect, and raises a lower fury level by 1', () => {
    const s = field();
    const r = engine.apply(s, cruncher());
    expect(r.state.players[0].rageDice).toBe(2);
    expect(r.state.players[1].furyLevel).toBe(2);
    expect(rolls(r.events, 'Armour Cruncher')).toEqual([]);
    expect(effectsOf(r.state, ARMOUR_CRUNCHER_ID, DRYADS)).toHaveLength(1);
    // Not lower: the effect still applies, the fury level stays.
    const even = field();
    even.players[1].furyLevel = 3;
    const e = engine.apply(even, cruncher());
    expect(e.state.players[1].furyLevel).toBe(3);
    expect(e.state.players[0].rageDice).toBe(2);
    expect(effectsOf(e.state, ARMOUR_CRUNCHER_ID, DRYADS)).toHaveLength(1);
  });

  it('does not raise the fury level above 7', () => {
    const s = field();
    s.players[0].furyLevel = 7;
    s.players[1].furyLevel = 6;
    expect(engine.apply(s, cruncher()).state.players[1].furyLevel).toBe(7);
    s.players[1].furyLevel = 7;
    expect(engine.apply(s, cruncher()).state.players[1].furyLevel).toBe(7);
  });

  it('not spending rolls a dice: the Save or more applies the effect, less does not', () => {
    const save = profileOf(scenario, field().units[DRYADS]!).save;
    const hit = applyUntil(
      engine,
      field(),
      rolled(),
      (x) => rolls(x.events, 'Armour Cruncher')[0]! >= save,
    );
    expect(hit.state.players[0].rageDice).toBe(3);
    expect(hit.state.players[1].furyLevel).toBe(1);
    expect(effectsOf(hit.state, ARMOUR_CRUNCHER_ID, DRYADS)).toHaveLength(1);
    const miss = applyUntil(
      engine,
      field(),
      rolled(),
      (x) => rolls(x.events, 'Armour Cruncher')[0]! < save,
    );
    expect(miss.state.players[0].rageDice).toBe(3);
    expect(effectsOf(miss.state, ARMOUR_CRUNCHER_ID)).toHaveLength(0);
    // With no rage dice at all, rolling is still possible.
    const none = duel(BASTILADON, DRYADS);
    none.players[0].rageDice = 0;
    const noRage = enterCombat(engine, none);
    expect(() => engine.apply(noRage, rolled())).not.toThrow();
    expect(() => engine.apply(noRage, cruncher())).toThrow();
  });

  it('subtracts 1 from the target’s save rolls and lasts the turn', () => {
    const s = field();
    const r = engine.apply(s, cruncher());
    const weapon = profileOf(scenario, r.state.units[BASTILADON]!).weapons[0]!;
    const saves = (state: GameState) =>
      attackModifiers(scenario, state, {
        attacker: state.units[BASTILADON]!,
        target: state.units[DRYADS]!,
        weapon,
        mode: 'fight',
      }).filter((m) => m.stat === 'save' && m.source === 'Armour Cruncher');
    expect(saves(r.state)).toEqual([{ stat: 'save', value: -1, source: 'Armour Cruncher' }]);
    expect(saves(s)).toEqual([]);
    // Once on a unit per turn: the unit does not use it again.
    expect(() => engine.apply(r.state, cruncher())).toThrow();
    const over = editable(r.state);
    clearExpiredEffects(over, 'turn');
    expect(saves(over)).toEqual([]);
  });

  it('logs Armour Cruncher as the source of the -1 to save rolls (both spend and roll)', () => {
    // Spending a rage dice with equal fury levels emits only the -1 save note: it must name Armour Cruncher.
    const even = field();
    even.players[1].furyLevel = even.players[0].furyLevel;
    const spent = engine.apply(even, cruncher());
    const spendNote = spent.events.find(
      (e) => e.t === 'note' && e.text.includes('-1 to save rolls'),
    );
    expect(spendNote?.t).toBe('note');
    if (spendNote?.t === 'note') {
      expect(spendNote.text).toContain('Armour Cruncher');
      expect(spendNote.text).toContain(even.units[DRYADS]!.name);
    }

    // Rolling a dice and succeeding also names Armour Cruncher on the -1 save note.
    const save = profileOf(scenario, field().units[DRYADS]!).save;
    const hit = applyUntil(
      engine,
      field(),
      rolled(),
      (x) => rolls(x.events, 'Armour Cruncher')[0]! >= save,
    );
    const rollNote = hit.events.find((e) => e.t === 'note' && e.text.includes('-1 to save rolls'));
    expect(rollNote?.t).toBe('note');
    if (rollNote?.t === 'note') {
      expect(rollNote.text).toContain('Armour Cruncher');
      expect(rollNote.text).toContain(hit.state.units[DRYADS]!.name);
    }
  });
});

describe('Scry the Stars (b8a5-8e24-ad08-d213, D1)', () => {
  const field = (witnessed: string[]) => {
    const s = arena(
      {
        [STARSEER]: [30, 20],
        [WARRIORS]: [30, 28],
        [ASTROLITH]: [38, 20],
        [HUNTERS]: [30, 40],
        [DRYADS]: [50, 20],
      },
      'hero',
    );
    s.asterisms = { 0: { picked: [], prophesied: witnessed, askedRound: 1 } };
    return s;
  };

  it('picks up to X units, X the asterisms witnessed; no dice', () => {
    const s = field([JAWS_OF_ITZL_ID, EYE_OF_TEPOK_ID]);
    expect(option(s, STARSEER, SCRY_THE_STARS_ID)).toMatchObject({ targets: [] });
    const r = engine.apply(s, use(STARSEER, SCRY_THE_STARS_ID));
    expect(rolls(r.events, 'Scry the Stars')).toEqual([]);
    const d = engine.decision(r.state);
    expect(d).toMatchObject({ kind: 'scry', player: 0, unit: STARSEER, max: 2 });
    // Wholly within 12": the Hunters 20" away are not offered.
    expect(d?.kind === 'scry' ? [...d.units].sort() : []).toEqual(
      [STARSEER, WARRIORS, ASTROLITH].sort(),
    );
  });

  it('gives Ward (5+) until the start of your next turn, once per battle', () => {
    const r = engine.apply(
      field([JAWS_OF_ITZL_ID, EYE_OF_TEPOK_ID]),
      use(STARSEER, SCRY_THE_STARS_ID),
    );
    const done = engine.apply(r.state, { t: 'choose', value: `${WARRIORS},${ASTROLITH}` });
    expect(effectiveWard(scenario, done.state, done.state.units[WARRIORS]!)).toBe(5);
    expect(effectiveWard(scenario, done.state, done.state.units[ASTROLITH]!)).toBe(5);
    expect(effectiveWard(scenario, done.state, done.state.units[STARSEER]!)).toBeUndefined();
    const next = editable(done.state);
    clearExpiredEffects(next, 'startOfNextTurn', 1);
    expect(effectiveWard(scenario, next, next.units[WARRIORS]!)).toBe(5);
    clearExpiredEffects(next, 'startOfNextTurn', 0);
    expect(effectiveWard(scenario, next, next.units[WARRIORS]!)).toBeUndefined();
    expect(option(done.state, STARSEER, SCRY_THE_STARS_ID)).toBeUndefined();
  });

  it('is not offered with no asterism witnessed (and no Lord Kroak on the battlefield)', () => {
    expect(option(field([]), STARSEER, SCRY_THE_STARS_ID)).toBeUndefined();
  });

  it('refuses a unit beyond 12", an enemy unit, no unit and more picks than X', () => {
    const r = engine.apply(field([JAWS_OF_ITZL_ID]), use(STARSEER, SCRY_THE_STARS_ID));
    expect(engine.decision(r.state)).toMatchObject({ kind: 'scry', max: 1 });
    for (const value of [HUNTERS, DRYADS, '', `${WARRIORS},${ASTROLITH}`]) {
      expect(() => engine.apply(r.state, { t: 'choose', value })).toThrow();
    }
    expect(() => engine.apply(r.state, { t: 'pass' })).toThrow();
  });
});

/** Lord Kroak casting Comet's Call at the Dryads, with the Starseer (Coatl Familiar) nearby. */
describe('Coatl Familiar (2302-6d4-c346-7bc6, D1)', () => {
  const field = (starseer: [number, number] = [30, 26]) =>
    arena({ [KROAK]: [30, 20], [STARSEER]: starseer, [DRYADS]: [30, 34] }, 'hero');
  const cast = (_s: GameState): Action => use(KROAK, COMETS_CALL, { target: DRYADS });
  const castOf = (events: GameEvent[]) => events.find((e) => e.t === 'cast');

  it('is offered when a Seraphon Wizard wholly within 12" of the carrier declares a spell', () => {
    const s = field();
    const declared = engine.apply(s, cast(s));
    expect(declared.events.some((e) => e.t === 'cast')).toBe(false);
    expect(engine.decision(declared.state)).toMatchObject({
      kind: 'reaction',
      player: 0,
      options: [{ ability: 'coatlFamiliar', unit: STARSEER, cost: 0 }],
    });
    // Skipping it casts the spell with a roll as usual.
    const skipped = engine.apply(declared.state, { t: 'pass' });
    expect(castOf(skipped.events)).toMatchObject({ t: 'cast', unit: KROAK });
    expect(castOf(skipped.events)).not.toMatchObject({ fixed: true });
  });

  it('is not offered beyond 12"', () => {
    const s = field([30, 40]);
    const declared = engine.apply(s, cast(s));
    expect(castOf(declared.events)).toBeDefined();
  });

  it('sets the casting roll to 7, unmodified (no +2 from Supreme Master), once per battle', () => {
    const s = field();
    const declared = engine.apply(s, cast(s));
    const done = engine.apply(declared.state, use(STARSEER, COATL_FAMILIAR_ID));
    const ev = castOf(done.events);
    expect(ev).toMatchObject({ t: 'cast', unit: KROAK, total: 7, fixed: true, success: true });
    expect(rolls(done.events, 'Coatl Familiar')).toEqual([]);
    expect(done.state.players[0].usedOncePerBattle).toContain(`${STARSEER}:${COATL_FAMILIAR_ID}`);
    // A later spell is not offered Coatl Familiar again.
    const later = editable(done.state);
    later.units[KROAK]!.abilitiesUsed = [];
    later.units[KROAK]!.castsUsed = 0;
    later.players[0].spellsAttempted = [];
    const again = engine.apply(later, cast(later));
    expect(castOf(again.events)).toBeDefined();
  });
});
