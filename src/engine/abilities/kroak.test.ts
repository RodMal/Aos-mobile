/**
 * Lord Kroak (Supreme Master of Order 244b-f6f2-322d-5345) and the Swiftfeather Warhost's Agile
 * Skirmishers (7c7e-3757-9881-5bd7, the id Vengeance of Azyr had), as the November 2026
 * battletome reads them (D1). Arcane Vassal and the old Dead for Innumerable Ages are gone from
 * the data. Readings: docs/RULES-DECISIONS.md I82 to I88 and D1.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import {
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../data/lists.js';
import { supremeCastBonus } from '../../rules/factions/kroak.js';
import {
  createEngine,
  createScenario,
  type Action,
  type GameEvent,
  type GameState,
  type UnitId,
} from '../index.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../test-helpers.js';
import { eligibleUnbinders } from './magic.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);

const ALARIELLE = '0:0';
const DRYADS = '0:6';
const KROAK = '1:0';
const KROXIGOR = '1:1';
const SAURUS_WARRIORS = '1:5';

const COMETS_CALL = '78d-5a7e-a6c9-7674';
const ARCANE_VASSAL = '6bfc-5f30-ec02-307';

type At = Record<string, [number, number]>;

/** `units` only, at the given places, in a player's hero phase, with no rage dice. */
function arena(units: UnitId[], at: At, active: 0 | 1 = 1): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, units);
  for (const id of units) placeUnit(scenario, s, id, at[id]![0], at[id]![1]);
  s.active = active;
  s.turnIndex = 0;
  s.phase = 'hero';
  s.stack = [];
  for (const p of s.players) {
    p.cp = 4;
    p.rageDice = 0;
  }
  return s;
}

const events = <T extends GameEvent['t']>(list: GameEvent[], t: T) =>
  list.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);

const spellOf = (s: GameState, unit: UnitId) => {
  const o = engine.unitOptions(s, unit).find((x) => x.t === 'ability' && x.kind === 'spell');
  if (!o || o.t !== 'ability') throw new Error(`${unit} has no spell`);
  return o;
};

describe('Supreme Master of Order (244b-f6f2-322d-5345, D1)', () => {
  it('adds 2 to Kroak casting rolls', () => {
    const s = arena([KROAK, DRYADS], { [KROAK]: [30, 22], [DRYADS]: [20, 22] });
    const r = applyUntil(
      engine,
      s,
      { t: 'ability', unit: KROAK, abilityId: COMETS_CALL, target: DRYADS },
      (x) => x.events.some((e) => e.t === 'cast' && e.dice[0] + e.dice[1] === 5),
    );
    const cast = events(r.events, 'cast')[0]!;
    expect(cast.total).toBe(7);
    expect(cast.success).toBe(true);
  });

  it('adds 1 to other visible Seraphon Wizards wholly within 12" of Kroak', () => {
    const TWO_WIZARDS: ArmyList = {
      ...SERAPHON_SUNCLAW_STARHOST,
      id: 'two-wizards',
      units: [
        { name: 'Lord Kroak', regiment: 0, general: true },
        { name: 'Slann Starmaster', regiment: 1 },
      ],
      placeholder: true,
    };
    const sc = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, TWO_WIZARDS]);
    const s = editable(startGame(createEngine(sc), 1));
    keepOnly(s, ['1:0', '1:1']);
    placeUnit(sc, s, '1:0', 30, 22);
    placeUnit(sc, s, '1:1', 30, 28);
    expect(supremeCastBonus(sc, s, s.units['1:0']!)).toBe(2);
    expect(supremeCastBonus(sc, s, s.units['1:1']!)).toBe(1);
    placeUnit(sc, s, '1:1', 30, 40);
    expect(supremeCastBonus(sc, s, s.units['1:1']!)).toBe(0);
  });

  it('no longer lets Kroak unbind from anywhere, nor adds to his unbinding rolls', () => {
    // Alarielle is 60" from Kroak: out of the usual 30".
    const far = arena(
      [ALARIELLE, KROAK, SAURUS_WARRIORS],
      { [ALARIELLE]: [4, 22], [SAURUS_WARRIORS]: [14, 22], [KROAK]: [64, 22] },
      0,
    );
    expect(eligibleUnbinders(scenario, far, far.units[ALARIELLE]!)).toEqual([]);
    const s = arena(
      [ALARIELLE, KROAK, SAURUS_WARRIORS],
      { [ALARIELLE]: [4, 22], [SAURUS_WARRIORS]: [14, 22], [KROAK]: [30, 22] },
      0,
    );
    const o = spellOf(s, ALARIELLE);
    const cast = applyUntil(
      engine,
      s,
      {
        t: 'ability',
        unit: ALARIELLE,
        abilityId: o.abilityId,
        ...(o.targets[0] ? { target: o.targets[0] } : {}),
      },
      (r) => r.events.some((e) => e.t === 'cast' && e.success && e.total <= 9),
    );
    expect(engine.decision(cast.state)?.kind).toBe('reaction');
    const unbind = applyUntil(
      engine,
      cast.state,
      { t: 'ability', unit: KROAK, abilityId: 'unbind' },
      (r) => r.events.some((e) => e.t === 'unbind' && e.dice[0] + e.dice[1] === 6),
    );
    expect(events(unbind.events, 'unbind')[0]).toMatchObject({ total: 6, unit: KROAK });
  });
});

describe('gone from the data since D1', () => {
  it('Arcane Vassal (6bfc-5f30-ec02-307) is not offered', () => {
    const s = arena([KROAK, DRYADS], { [KROAK]: [30, 22], [DRYADS]: [6, 22] });
    expect(
      engine.unitOptions(s, KROAK).some((o) => o.t === 'ability' && o.abilityId === ARCANE_VASSAL),
    ).toBe(false);
  });

  it('the old Dead for Innumerable Ages (c5a7-920c-9ff8-652) no longer rolls at the end of a turn', () => {
    const s = arena([KROAK, DRYADS], { [KROAK]: [30, 22], [DRYADS]: [4, 4] }, 1);
    s.phase = 'end';
    s.units[KROAK]!.damage = 8;
    const r = engine.apply(s, { t: 'pass' });
    expect(events(r.events, 'roll').some((e) => e.label === 'Dead for Innumerable Ages')).toBe(
      false,
    );
    expect(r.state.units[KROAK]!.damage).toBe(8);
  });
});

describe('Agile Skirmishers: a pick frame with no candidates left', () => {
  it('is dropped instead of asked', () => {
    const s = arena([KROAK, DRYADS], { [KROAK]: [30, 22], [DRYADS]: [30, 26] }, 0);
    s.phase = 'end';
    s.stack = [
      { t: 'turnEnd' },
      { t: 'vengeance', player: 1, stage: 'pick', queue: [] },
      { t: 'creepingDread', player: 0, units: [KROAK], max: 1 },
    ];
    const r = engine.apply(s, { t: 'pass' }).state;
    expect(engine.decision(r)?.kind).not.toBe('vengeance');
    expect(r.active).toBe(1); // the turn ended
  });
});

describe('Agile Skirmishers (7c7e-3757-9881-5bd7, D1)', () => {
  const at: At = {
    [SAURUS_WARRIORS]: [20, 22],
    [KROXIGOR]: [20, 34],
    [DRYADS]: [23, 22],
    [ALARIELLE]: [50, 30],
  };
  function endOfTurn(active: 0 | 1 = 1): GameState {
    const s = arena([SAURUS_WARRIORS, KROXIGOR, DRYADS, ALARIELLE], at, active);
    s.phase = 'end';
    return s;
  }
  const pass: Action = { t: 'pass' };

  it('is asked at the end of your own turn, with the Seraphon units not in combat', () => {
    const d = engine.decision(engine.apply(endOfTurn(1), pass).state);
    expect(d).toMatchObject({ kind: 'vengeance', player: 1, stage: 'pick', max: 3 });
    if (d?.kind === 'vengeance') expect(d.units).toEqual([KROXIGOR]);
  });

  it("is not asked at the end of the opponent's turn", () => {
    const r = engine.apply(endOfTurn(0), pass).state;
    expect(engine.decision(r)?.kind).not.toBe('vengeance');
    expect(r.active).toBe(1);
  });

  it('declining (none) ends the turn; a pass is not an answer', () => {
    const s = engine.apply(endOfTurn(), pass).state;
    expect(() => engine.apply(s, pass)).toThrow();
    const r = engine.apply(s, { t: 'choose', value: 'none' }).state;
    expect(engine.decision(r)?.kind).not.toBe('vengeance');
    expect(r.active).toBe(0);
  });

  it('a picked unit rolls a D6 and moves up to that far, never into combat; a unit in combat is refused', () => {
    const s = engine.apply(endOfTurn(), pass).state;
    expect(() => engine.apply(s, { t: 'choose', value: `vengeance:${SAURUS_WARRIORS}` })).toThrow();
    const r = engine.apply(s, { t: 'choose', value: `vengeance:${KROXIGOR}` });
    const roll = events(r.events, 'roll').find((e) => e.label === 'Agile Skirmishers');
    expect(roll?.dice).toHaveLength(1);
    expect(engine.decision(r.state)).toMatchObject({
      kind: 'place',
      reason: 'normal',
      unit: KROXIGOR,
      allowance: roll!.dice[0],
    });
    const after = engine.apply(r.state, pass).state; // the move is left as it is
    expect(after.active).toBe(0); // the turn then ended
  });

  it('the NPC skips it, as does the default', () => {
    const s = engine.apply(endOfTurn(), pass).state;
    expect(engine.defaultAction(s)).toEqual({ t: 'choose', value: 'none' });
    expect(chooseAction(engine, s)).toEqual({ t: 'choose', value: 'none' });
  });
});
