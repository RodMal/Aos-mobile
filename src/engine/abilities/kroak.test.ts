/**
 * Lord Kroak's Supreme Master of Order (244b-f6f2-322d-5345). Arcane Vassal, the old Dead for
 * Innumerable Ages and the Sunclaw Starhost's Vengeance of Azyr went with the old battletome
 * (D1a). Readings: docs/RULES-DECISIONS.md I82 to I88.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import {
  createEngine,
  createScenario,
  type GameEvent,
  type GameState,
  type UnitId,
} from '../index.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../test-helpers.js';
import { eligibleUnbinders, manifestationUnitId } from './magic.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);

const ALARIELLE = '0:0';
const DRYADS = '0:6';
const KROAK = '1:0';
const SAURUS_WARRIORS = '1:5';

/** Comet's Call (casting value 7), from the army's Lore of Celestial Manipulation. */
const COMETS_CALL = '78d-5a7e-a6c9-7674';
const SUMMON_PENDULUM = '678b-96e1-66bb-1de8';
const WS_PENDULUM = 'fcb6-ae80-2e58-aadb';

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

/** Answers whatever is pending with the engine's default until a main decision. */
function settleDefaults(s0: GameState, max = 12): GameState {
  let s = s0;
  for (let i = 0; i < max; i++) {
    const d = engine.decision(s);
    if (!d || d.kind === 'main') break;
    s = engine.apply(s, engine.defaultAction(s)).state;
  }
  return s;
}

const spellOf = (s: GameState, unit: UnitId) => {
  const o = engine.unitOptions(s, unit).find((x) => x.t === 'ability' && x.kind === 'spell');
  if (!o || o.t !== 'ability') throw new Error(`${unit} has no spell`);
  return o;
};

describe('Supreme Master of Order (244b-f6f2-322d-5345)', () => {
  it('adds 2 to Kroak casting rolls', () => {
    const s = arena([KROAK, DRYADS], { [KROAK]: [30, 22], [DRYADS]: [20, 22] });
    const r = applyUntil(
      engine,
      s,
      { t: 'ability', unit: KROAK, abilityId: COMETS_CALL, target: DRYADS },
      (x) => x.events.some((e) => e.t === 'cast' && e.dice[0] + e.dice[1] === 6),
    );
    const cast = events(r.events, 'cast')[0]!;
    expect(cast.total).toBe(8);
    expect(cast.success).toBe(true);
  });

  it('adds 1 to Kroak unbinding rolls, and he may unbind a Wizard anywhere on the battlefield', () => {
    // Alarielle is 60" from Kroak: out of the usual 30".
    const s = arena(
      [ALARIELLE, KROAK, SAURUS_WARRIORS],
      { [ALARIELLE]: [4, 22], [SAURUS_WARRIORS]: [14, 22], [KROAK]: [64, 22] },
      0,
    );
    expect(eligibleUnbinders(scenario, s, s.units[ALARIELLE]!).map((u) => u.id)).toEqual([KROAK]);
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
    expect(events(unbind.events, 'unbind')[0]).toMatchObject({ total: 7, unit: KROAK });
  });

  it('does not extend the unbind range of other Wizards', () => {
    // Since the 2026 battletome every Seraphon Wizard has Supreme Master of Order, so the other
    // Wizard is the enemy's: Alarielle, 60" from Kroak's spell, may not unbind it; within 30" she may.
    const s = arena(
      [ALARIELLE, KROAK, DRYADS],
      { [ALARIELLE]: [4, 22], [DRYADS]: [54, 22], [KROAK]: [64, 22] },
      1,
    );
    expect(eligibleUnbinders(scenario, s, s.units[KROAK]!)).toEqual([]);
    placeUnit(scenario, s, ALARIELLE, 40, 22);
    expect(eligibleUnbinders(scenario, s, s.units[KROAK]!).map((u) => u.id)).toEqual([ALARIELLE]);
  });

  it('adds 1 to banishment rolls and lets Kroak banish a manifestation anywhere', () => {
    const s0 = arena(
      [ALARIELLE, KROAK, DRYADS],
      { [ALARIELLE]: [12, 22], [DRYADS]: [14, 30], [KROAK]: [64, 22] },
      0,
    );
    // Alarielle summons a Pendulum (Kroak may unbind it from anywhere: he declines); it is then
    // moved 60" from Kroak.
    const summoned = applyUntil(
      engine,
      s0,
      { t: 'ability', unit: ALARIELLE, abilityId: SUMMON_PENDULUM },
      (r) => r.events.some((e) => e.t === 'cast' && e.success),
    );
    const s = editable(settleDefaults(summoned.state));
    const id = manifestationUnitId(0, WS_PENDULUM);
    expect(s.units[id]?.status).toBe('battlefield');
    placeUnit(scenario, s, id, 4, 4);
    s.active = 1;
    s.phase = 'hero';
    s.stack = [];
    const opt = engine.unitOptions(s, KROAK).find((o) => o.t === 'ability' && o.kind === 'banish');
    expect(opt).toMatchObject({ targets: [id] });
    const r = applyUntil(
      engine,
      s,
      { t: 'ability', unit: KROAK, abilityId: 'banish', target: id },
      (x) => x.events.some((e) => e.t === 'banish' && e.dice[0] + e.dice[1] === 6),
    );
    expect(events(r.events, 'banish')[0]).toMatchObject({ total: 7, banished: true });
    expect(r.state.units[id]!.status).toBe('destroyed');
  });
});
