/** Going for Battle Tactics over several turns (RG9): each switched on by the prior `moveRunway`. */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_FIXTURE } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  unitCentre,
  type Action,
  type GameState,
  type UnitId,
} from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { evaluateBattleTactic } from '../rules/core/battleTactics.js';
import { BURNING_FOR_VENGEANCE_ID } from '../rules/core/tactics/shared.js';
import { championAction, onTacticDuty } from './champion.js';
import { FEATURE_NAMES, features } from './evaluate.js';
import { loadChampion, type NpcConfig } from './index.js';
import { movementCandidates, planDuty } from './movementPlan.js';
import {
  buildTacticPlanCtx,
  tacticPlanScore,
  type PlanUnitPos,
  type TacticPlanCtx,
} from './tacticPlan.js';
import { runwayShare } from './tacticRunway.js';

// 0:4 Spite-Revenants, 0:5 Warsong Revenant, 0:6 and 0:7 Dryads; 1:0 Lord Kroak.
const scenario = createScenario([SYLVANETH_FIXTURE, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const KROAK = '1:0';

const cfg = (moveRunway: number, more: Record<string, number> = {}): NpcConfig => ({
  ...loadChampion(),
  priors: {
    ...loadChampion().priors,
    nodes: 6,
    moveRunway,
    moveRunwayKeep: 0.7,
    moveRunwayLate: 0.8,
    moveTacticVpWeight: 6,
    moveDoubleCost: 0,
    moveRetreatCost: 0,
    ...more,
  },
});

/** Sylvaneth's movement phase of round `round`, with Lord Kroak out of the way at the east edge. */
function moving(at: Record<UnitId, readonly [number, number]>, round = 2): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, [...Object.keys(at), KROAK]);
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  placeUnit(scenario, s, KROAK, 57, 22);
  s.round = round;
  s.active = 0;
  s.phase = 'movement';
  s.stack = [];
  s.players[0].cp = 0;
  return s;
}

const QUARTERS = { '0:4': [10, 8], '0:5': [10, 36], '0:7': [48, 8] } as const;

const planCtx = (s: GameState): TacticPlanCtx =>
  buildTacticPlanCtx(engine, s, 0, [], 60, 5, true, false, {
    weight: 1,
    keep: 0.7,
    late: 0.8,
  })!;

const standing = (s: GameState, ids: readonly UnitId[]): PlanUnitPos[] =>
  ids.map((id) => ({
    unit: s.units[id]!,
    at: unitCentre(s.units[id]!),
    r: 1.5,
    engaged: false,
    control: 5,
  }));

describe('what a tactic still takes', () => {
  const share = (s: GameState, ids: readonly UnitId[]): number =>
    runwayShare(
      planCtx(s),
      { id: BURNING_FOR_VENGEANCE_ID, tier: 'affray' },
      standing(s, ids),
      new Map(),
    );
  const all = ['0:4', '0:5', '0:6', '0:7'];

  it('is worth more the nearer the last unit is to its place, and all of it once there', () => {
    const far = share(moving({ ...QUARTERS, '0:6': [14, 24] }), all);
    const near = share(moving({ ...QUARTERS, '0:6': [26, 30] }), all);
    expect(near).toBeGreaterThan(far);
    expect(share(moving({ ...QUARTERS, '0:6': [46, 34] }), all)).toBe(1);
  });

  it('is worth nothing with too few units, or with no turn left', () => {
    const s = moving({ ...QUARTERS, '0:6': [26, 30] });
    expect(share(s, ['0:4', '0:5', '0:7'])).toBe(0);
    expect(share(moving({ ...QUARTERS, '0:6': [26, 30] }, 5), all)).toBe(0);
  });
});

describe('a tactic that hangs on a run', () => {
  it('is worth its VP times the odds of the roll, and in full when others stand there too', () => {
    const s = moving({ ...QUARTERS, '0:6': [46, 34], '0:1': [30, 22] });
    const at = standing(s, ['0:4', '0:5', '0:6', '0:7', '0:1']);
    const tctx = { ...planCtx(s), runwayLate: 0 };
    tctx.cards = tctx.cards.filter((c) => c.id === BURNING_FOR_VENGEANCE_ID);
    const score = (positions: PlanUnitPos[]): number =>
      tacticPlanScore(tctx, positions, new Map(), new Map(), false);
    const full = score(at);
    expect(full).toBe(tctx.tacticVp);
    const running = at.map((p) => (p.unit.id === '0:6' ? { ...p, chance: 0.5 } : p));
    expect(score(running)).toBeCloseTo(full / 2);
    const also = running.map((p) => (p.unit.id === '0:1' ? { ...p, at: { x: 48, y: 36 } } : p));
    expect(score(also)).toBe(full);
  });
});

describe('the units a tactic needs', () => {
  it('names those the plan completes it with, and nobody without the prior', () => {
    const s = moving({ ...QUARTERS, '0:6': [31, 31] });
    expect([...planDuty(engine, s, cfg(1), 0)].sort()).toEqual(['0:4', '0:5', '0:6', '0:7']);
    expect(planDuty(engine, s, cfg(0), 0)).toEqual([]);
  });

  it('keeps a unit that holds a met tactic from charging off its spot', () => {
    const s = moving({ ...QUARTERS, '0:6': [46, 34] });
    placeUnit(scenario, s, KROAK, 46, 26);
    s.phase = 'charge';
    expect(evaluateBattleTactic(scenario, s, 0, BURNING_FOR_VENGEANCE_ID, 'affray')).toBe(true);
    expect(onTacticDuty(engine, s, 0)).toContain('0:6');
    const act = championAction(engine, s, cfg(1));
    expect(act.t === 'charge' && act.unit === '0:6').toBe(false);
    // Seizing the initiative scores no tactics, so nobody is held back for one.
    expect(onTacticDuty(engine, { ...s, seizedThisRound: 0, turnIndex: 0 }, 0)).toEqual([]);
  });
});

describe('the look-ahead', () => {
  it('sees a tactic that would score now, for whoever has the turn', () => {
    const s = moving({ ...QUARTERS, '0:6': [46, 34] });
    const met = (st: GameState, p: 0 | 1): number =>
      features(engine, st, p)[FEATURE_NAMES.indexOf('tacticMet')]!;
    expect(met(s, 0)).toBeGreaterThanOrEqual(1);
    expect(met(s, 1)).toBe(-met(s, 0));
    expect(met({ ...s, seizedThisRound: 0, turnIndex: 0 }, 0)).toBe(0);
  });
});

describe('two moves together', () => {
  it('plans a wall that takes both units, neither being near it yet', () => {
    // Seraphon holds x >= 30 in the middle: the wall stands just west of it.
    const s = editable(startGame(engine, 1));
    keepOnly(s, ['1:4', '1:6', '0:0']);
    placeUnit(scenario, s, '1:4', 32.5, 19);
    placeUnit(scenario, s, '1:6', 32.5, 25);
    placeUnit(scenario, s, '0:0', 3, 3);
    s.active = 1;
    s.phase = 'movement';
    s.stack = [];
    s.players[1].cp = 0;
    expect([...planDuty(engine, s, cfg(1), 1)].sort()).toEqual(['1:4', '1:6']);
  });
});

describe('getting there', () => {
  const NEEDED = '0:6';
  const step = (s: GameState, config: NpcConfig): Action | null => {
    let st = s;
    for (let i = 0; i < 30 && st.phase === 'movement'; i++) {
      const act = championAction(engine, st, config);
      if ('unit' in act && act.unit === NEEDED) return act;
      st = engine.apply(st, act).state;
    }
    return null;
  };

  it('pays a command point for At the Double when a tactic hangs on a run', () => {
    // The Dryads (Move 6) need a run of 5 or 6 to stand wholly in the last quarter.
    const s = moving({ ...QUARTERS, [NEEDED]: [30, 31] });
    s.players[0].cp = 1;
    expect(step(s, cfg(1, { moveDoubleCost: 45 }))).toMatchObject({
      kind: 'run',
      atTheDouble: true,
    });
    const without = step(s, cfg(1));
    expect(without && 'atTheDouble' in without).toBeFalsy();
  });

  it('retreats a unit in combat to a place a tactic needs, if that is worth it', () => {
    const s = moving({ ...QUARTERS, [NEEDED]: [34, 30] });
    placeUnit(scenario, s, KROAK, 33, 24.5);
    expect(engine.unitOptions(s, NEEDED)).toContainEqual(
      expect.objectContaining({ t: 'move', kind: 'retreat' }),
    );
    const config = cfg(1, { moveRetreatCost: 30 });
    expect(step(s, config)).toMatchObject({ t: 'move', kind: 'retreat' });
    let st = s;
    for (let i = 0; i < 30 && st.phase === 'movement'; i++) {
      st = engine.apply(st, championAction(engine, st, config)).state;
    }
    expect(evaluateBattleTactic(scenario, st, 0, BURNING_FOR_VENGEANCE_ID, 'affray')).toBe(true);
    const planned = movementCandidates(engine, s, config, 0).filter((c) => c.kind === 'retreat');
    expect(planned.map((c) => c.unit)).toContain(NEEDED);
    expect(movementCandidates(engine, s, cfg(1), 0).some((c) => c.kind === 'retreat')).toBe(false);
  });
});
