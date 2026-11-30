import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  unitDistance,
  type Action,
  type Engine,
  type GameState,
  type UnitId,
} from '../engine/index.js';
import { contestedObjective } from '../rules/core/objectives.js';
import {
  editable,
  keepOnly,
  passTo,
  placeUnit,
  startGame,
  weapon,
} from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { championAction } from './champion.js';
import { loadChampion, type NpcConfig } from './index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);

/** The shipped priors with only the movement planner switched on. */
const planner: NpcConfig = { ...loadChampion(), features: { movement: true } };

/** Player 0's movement phase with only the listed units on the table, at the given spots. */
function arrange(e: Engine, spots: Record<UnitId, [number, number]>): GameState {
  const s = editable(startGame(e, 1));
  expect(s.active).toBe(0);
  keepOnly(s, Object.keys(spots));
  for (const [id, [x, y]] of Object.entries(spots)) placeUnit(e.scenario, s, id, x, y);
  // No CP, so no command (The Goddess Of Life would bring Alarielle back) gets in the way.
  s.players[0].cp = 0;
  return passTo(e, s, 'movement');
}

/** Plays player 0's movement phase with `choose` until it ends. */
function moveWith(e: Engine, state: GameState, choose: (s: GameState) => Action): GameState {
  let s = state;
  for (let i = 0; i < 40; i++) {
    const d = e.decision(s);
    if (!d || s.phase !== 'movement' || d.player !== 0) return s;
    s = e.apply(s, choose(s)).state;
  }
  throw new Error('movement did not end');
}

const contests = (s: GameState, id: UnitId, objective: string): boolean =>
  s.units[id]!.models.some(
    (m, i) => m.alive && contestedObjective(scenario, s.units[id]!, i)?.id === objective,
  );

describe('movement planning (M5i)', () => {
  it('takes an uncontested objective in reach rather than walking at the nearest enemy', () => {
    // Dryads (Move 6) 9" from the empty western objective's centre; Saurus Warriors in reach of the
    // baseline's advance but not of a charge this turn, and no objective on the way.
    const start = arrange(engine, { '0:6': [15, 13], '1:5': [38, 13] });
    expect(contests(start, '0:6', 'golden-lions-1')).toBe(false);
    const base = moveWith(engine, start, (s) => chooseAction(engine, s));
    const planned = moveWith(engine, start, (s) => championAction(engine, s, planner));
    expect(contests(base, '0:6', 'golden-lions-1')).toBe(false);
    expect(contests(planned, '0:6', 'golden-lions-1')).toBe(true);
  });

  it('keeps a fragile ranged hero out of charge range when it can', () => {
    // The Warsong Revenant given a bow, so it is a ranged Hero; a Kroxigor unit 13" away, no
    // objective in reach.
    const sc = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
    const warsong = startGame(engine, 1).units['0:5']!;
    const p = sc.profiles[warsong.profileId]!;
    sc.profiles[warsong.profileId] = {
      ...p,
      weapons: [
        ...p.weapons,
        weapon({
          id: 'bow',
          kind: 'ranged',
          range: 18,
          attacks: { n: 0, sides: 0, plus: 12 },
          damage: { n: 0, sides: 0, plus: 2 },
        }),
      ],
    };
    const e = createEngine(sc);
    // The baseline walks it towards the western objective, closer to the Kroxigor.
    const start = arrange(e, { '0:5': [6, 40], '1:1': [24, 40] });
    const reach = 5 + 12; // the Kroxigor's Move plus the longest charge roll
    const gap = (s: GameState) => unitDistance(sc, s.units['0:5']!, s.units['1:1']!);
    const base = moveWith(e, start, (s) => chooseAction(e, s));
    const planned = moveWith(e, start, (s) => championAction(e, s, planner));
    expect(gap(base)).toBeLessThan(reach);
    expect(gap(planned)).toBeGreaterThan(reach);
  });

  it('never reads state.rng and does not change the state it is given', () => {
    let s = startGame(engine, 2);
    let checked = 0;
    for (let i = 0; i < 4000 && engine.decision(s) && checked < 8; i++) {
      const d = engine.decision(s)!;
      if (s.phase === 'movement' && (d.kind === 'main' || d.kind === 'place')) {
        const copy = JSON.parse(JSON.stringify(s)) as GameState;
        const a = championAction(engine, s, planner);
        expect(s).toEqual(copy);
        expect(championAction(engine, { ...s, rng: s.rng ^ 0x5bd1e995 }, planner)).toEqual(a);
        checked++;
      }
      s = engine.apply(s, chooseAction(engine, s)).state;
    }
    expect(checked).toBeGreaterThan(0);
  });
});
