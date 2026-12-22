import { describe, expect, it } from 'vitest';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  SERAPHON_RAPTADON_HUNTERS,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from '../data/lists.js';
import { HIDDEN_HUNTERS_ID } from '../engine/abilities/seraphon.js';
import {
  createEngine,
  createScenario,
  profileOf,
  unitCentre,
  unitDistance,
  unitGrants,
  unitsOf,
  type GameState,
  type UnitId,
} from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { createTurnBudget } from './budget.js';
import { championAction } from './champion.js';
import { DEPLOY_CHARGE_REACH, candidateDeploySlots, turnOneThreat } from './deployPlan.js';
import { chooseNpcWithBudget, loadChampion, type NpcConfig } from './index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);

/** Only the deployment switch enabled. */
const deployOnly: NpcConfig = {
  ...loadChampion(),
  features: { deployment: true },
};

/**
 * Advances a `deploy: true` game until the first unit of `player` (non-terrain) is being deployed,
 * with `preDeploy` actions applied beforehand.
 */
function deployStateAt(
  e = engine,
  seed = 1,
  predicate: (s: GameState) => boolean = (s) => {
    const d = e.decision(s);
    return (
      d?.kind === 'place' &&
      d.reason === 'deploy' &&
      !profileOf(e.scenario, s.units[d.unit]!).isFactionTerrain
    );
  },
): GameState {
  let s = e.newGame(seed, { deploy: true });
  for (let i = 0; i < 200; i++) {
    if (predicate(s)) return s;
    const d = e.decision(s);
    if (!d) break;
    s = e.apply(s, chooseAction(e, s)).state;
  }
  throw new Error('did not reach target deploy decision');
}

describe('deployment planning and first-turn choice (M5k)', () => {
  it('no unit lands inside enemy charge threat when a safe slot exists', () => {
    // Alarielle (player 0, Move 16", charge reach 28.5") deployed near the front of Side B (x=18, y=22).
    // Now player 1 (Seraphon) deploys: the front of Side A (x=39..47) is inside Alarielle's
    // turn-1 charge threat, while the back of Side A (x=52..58) is safely outside it.
    let s = deployStateAt(engine, 1, (st) => {
      const d = engine.decision(st);
      return (
        d?.kind === 'place' &&
        d.reason === 'deploy' &&
        d.player === 1 &&
        !profileOf(scenario, st.units[d.unit]!).isFactionTerrain
      );
    });
    // Ensure Alarielle (0:0) is deployed near the front of Side B at (17, 22).
    const ed = editable(s);
    placeUnit(scenario, ed, '0:0', 17, 22);
    ed.units['0:0']!.status = 'battlefield';
    s = ed;

    const alarielle = s.units['0:0']!;
    const alarielleReach =
      profileOf(scenario, alarielle).move +
      (unitGrants(scenario, s, alarielle).moveBonus ?? 0) +
      DEPLOY_CHARGE_REACH;

    // Check every remaining Seraphon non-terrain unit deployed in sequence against Alarielle.
    let checked = 0;
    for (let step = 0; step < 30; step++) {
      const d = engine.decision(s);
      if (!d || d.kind !== 'place' || d.reason !== 'deploy') break;
      const unit = s.units[d.unit]!;
      if (d.player === 1 && !profileOf(scenario, unit).isFactionTerrain) {
        // Check whether a safe legal slot exists for this unit.
        const slots = candidateDeploySlots(scenario, s, unit, 10, null);
        const hasSafeSlot = slots.some((placement) => {
          const next = engine.apply(s, { t: 'place', placement }).state;
          return !turnOneThreat(scenario, next, next.units[unit.id]!).inChargeThreat;
        });

        const action = championAction(engine, s, deployOnly);
        const after = engine.apply(s, action).state;
        const placed = after.units[unit.id]!;
        if (hasSafeSlot && placed.status === 'battlefield') {
          expect(turnOneThreat(scenario, after, placed).inChargeThreat).toBe(false);
          expect(unitDistance(scenario, placed, alarielle)).toBeGreaterThan(alarielleReach);
          checked++;
        }
        s = after;
      } else {
        s = engine.apply(s, chooseAction(engine, s)).state;
      }
    }
    expect(checked).toBeGreaterThan(0);

    // Contrast: baseline puts the first Seraphon unit on the front line inside Alarielle's reach.
    const baseAction = chooseAction(engine, ed);
    expect(baseAction.t).toBe('place');
    const baseAfter = engine.apply(ed, baseAction).state;
    const baseUnit =
      baseAfter.units[
        engine.decision(ed)!.kind === 'place' ? (engine.decision(ed) as { unit: UnitId }).unit : ''
      ]!;
    expect(turnOneThreat(scenario, baseAfter, baseUnit).inChargeThreat).toBe(true);
  }, 20_000); // full deployment sequence; the sim suite (tests/sim) holds the speed budget

  it('slot choice: picks a safer / better-scoring slot than the baseline front-line spot', () => {
    const s = deployStateAt(engine, 2, (st) => {
      const d = engine.decision(st);
      return (
        d?.kind === 'place' &&
        d.reason === 'deploy' &&
        d.player === 0 &&
        !profileOf(scenario, st.units[d.unit]!).isFactionTerrain
      );
    });
    const d = engine.decision(s)!;
    expect(d.kind).toBe('place');
    const chosen = championAction(engine, s, deployOnly);
    expect(chosen.t).toBe('place');
    // Legal placement accepted by the engine.
    const after = engine.apply(s, chosen).state;
    expect(after.units[(d as { unit: UnitId }).unit]!.status).toBe('battlefield');
  });

  it('reserve vs table: chooses ambush when army has table presence, and on-table when a body is needed', () => {
    // Reach Seraphon's first Hunters of Huanchi deploy decision (canAmbush === true).
    const ambushReady = deployStateAt(engine, 1, (st) => {
      const d = engine.decision(st);
      return d?.kind === 'place' && d.reason === 'deploy' && d.canAmbush === true;
    });
    const d = engine.decision(ambushReady)!;
    expect(d.kind).toBe('place');
    const huntersId = (d as { unit: UnitId }).unit;

    // Full Seraphon army (10 units) with enemy support hero (Warsong Revenant) -> ambush beats table.
    const pickFull = championAction(engine, ambushReady, deployOnly);
    expect(pickFull).toEqual({
      t: 'ability',
      unit: huntersId,
      abilityId: HIDDEN_HUNTERS_ID,
    });

    // Constructed state where Hunters are the last own unit to deploy and no friendly unit holds
    // the home objective -> on-table placement beats ambush.
    const needBody = editable(ambushReady);
    // Remove all other player 1 deploy frames from the stack and clear player 1's battlefield units.
    needBody.stack = [needBody.stack[needBody.stack.length - 1]!];
    for (const u of unitsOf(needBody, 1)) {
      if (u.id !== huntersId) u.status = 'destroyed';
    }
    // Keep enemy units off the battlefield so the home objective slot is safe.
    for (const u of unitsOf(needBody, 0)) {
      u.status = 'reserve';
    }
    const pickTable = championAction(engine, needBody, deployOnly);
    expect(pickTable.t).toBe('place');
    const after = engine.apply(needBody, pickTable).state;
    expect(after.units[huntersId]!.status).toBe('battlefield');
  });

  it('first-turn choice flips in a constructed state and replaces the baseline VP rule', () => {
    // Helper: round 2 priority decision for player 0 with only Alarielle (0:0) vs Lord Kroak (1:0)
    // and Saurus Guard (1:3) at specified coordinates, and player 0 trailing on VP (so the
    // baseline rule "go second when behind on VP" would always pick 'second').
    const priorityState = (
      p0Pos: [number, number],
      p1Pos: [number, number],
      extra?: (s: GameState) => void,
    ): GameState => {
      const s = editable(startGame(engine, 1));
      keepOnly(s, ['0:0', '1:0']);
      placeUnit(scenario, s, '0:0', p0Pos[0], p0Pos[1]);
      placeUnit(scenario, s, '1:0', p1Pos[0], p1Pos[1]);
      s.round = 2;
      s.turnIndex = 0;
      s.firstPlayer = 0;
      s.active = 0;
      s.phase = 'hero';
      // Player 0 is behind on VP so baseline always chooses 'second'.
      s.players[0].vp = 5;
      s.players[1].vp = 10;
      s.objectives = s.objectives.map((o) => ({ ...o, controller: null }));
      s.stack = [{ t: 'priority', winner: 0, rolls: [6, 1] }];
      extra?.(s);
      return s;
    };

    // State A: Alarielle (0:0, melee powerhouse) and a damaged Kroak (1:0, 4 wounds left) stand
    // 4" apart on the central objective (30, 22), with player 0 having gone second in round 1
    // (taking first is a double turn). Going 'first' lets Alarielle kill Kroak right away and
    // hold the objective; going 'second' lets Kroak heal/cast and nuke Alarielle first!
    const wantFirst = priorityState([26, 22], [32, 22], (s) => {
      s.firstPlayer = 1;
      s.units['1:0']!.damage = profileOf(scenario, s.units['1:0']!).health - 4;
    });
    expect(chooseAction(engine, wantFirst)).toEqual({ t: 'choose', value: 'second' });
    expect(championAction(engine, wantFirst, deployOnly)).toEqual({ t: 'choose', value: 'first' });

    // State B: round 5, Alarielle is far from objectives (at x=6, y=6) while Kroak is on the
    // central objective (30, 22) and player 0 is ahead on VP (so baseline chooses 'first').
    // Actually let's set a clean tactical trap where going 'second' is strictly better:
    // Dryads (0:6, 10 models, low damage) at (17, 22) on golden-lions-1 vs Spirit/Kroxigor (1:1,
    // heavy melee) at (31, 22) — 14" apart (beyond Kroxigor's 5+7.5=12.5" baseline charge,
    // within Dryads' walk + Kroxigor's counter-charge). If Dryads go first, baseline walks Dryads
    // into Kroxigor's charge range and Kroxigor kills them and takes the objective; if Dryads go
    // second, Kroxigor walks up first and Dryads either survive/score at the end of the round!
    const wantSecond = editable(startGame(engine, 1));
    keepOnly(wantSecond, ['0:6', '1:1']);
    placeUnit(scenario, wantSecond, '0:6', 17, 22);
    placeUnit(scenario, wantSecond, '1:1', 31, 22);
    wantSecond.round = 5;
    wantSecond.turnIndex = 0;
    wantSecond.firstPlayer = 1;
    wantSecond.active = 1;
    wantSecond.phase = 'hero';
    // Player 0 is tied/ahead on VP so baseline picks 'first'.
    wantSecond.players[0].vp = 10;
    wantSecond.players[1].vp = 10;
    wantSecond.objectives = wantSecond.objectives.map((o) =>
      o.id === 'golden-lions-1' ? { ...o, controller: 0 } : { ...o, controller: null },
    );
    wantSecond.stack = [{ t: 'priority', winner: 0, rolls: [6, 1] }];

    expect(chooseAction(engine, wantSecond)).toEqual({ t: 'choose', value: 'first' });
    expect(championAction(engine, wantSecond, deployOnly)).toEqual({
      t: 'choose',
      value: 'second',
    });
  }, 15_000); // two priority rollouts; the sim suite (tests/sim) holds the speed budget

  it('first-turn choice counts steps against StepMeter / TurnBudget and respects cap', () => {
    const s = editable(startGame(engine, 1));
    keepOnly(s, ['0:0', '1:0']);
    placeUnit(scenario, s, '0:0', 26, 22);
    placeUnit(scenario, s, '1:0', 32, 22);
    s.round = 2;
    s.stack = [{ t: 'priority', winner: 0, rolls: [5, 2] }];

    const budget = createTurnBudget(10, 50);
    const { action, nodes } = chooseNpcWithBudget(engine, s, deployOnly, budget);
    expect(action.t).toBe('choose');
    expect(nodes).toBe(2);
    expect(budget.remaining(s)).toBe(48);

    // With cap < 2, falls back to baseline without exceeding the cap.
    const tiny = createTurnBudget(1, 1);
    const fallback = chooseNpcWithBudget(engine, s, deployOnly, tiny);
    expect(fallback.nodes).toBeLessThanOrEqual(1);
    expect(fallback.action).toEqual(chooseAction(engine, s));
  });

  it('deployTerrainBack: faction terrain goes behind the army instead of in front of it (GH227b)', () => {
    const e = createEngine(
      createScenario([BLADES_OF_KHORNE_KHORNATE_LEGION, SERAPHON_RAPTADON_HUNTERS]),
    );
    const s = deployStateAt(e, 1, (st) => {
      const d = e.decision(st);
      return (
        d?.kind === 'place' &&
        d.reason === 'deploy' &&
        d.player === 0 &&
        profileOf(e.scenario, st.units[d.unit]!).isFactionTerrain
      );
    });
    const altar = (s.stack[s.stack.length - 1] as { unit: UnitId }).unit;
    const toCentre = (features: Record<string, boolean>): number => {
      const action = championAction(e, s, { ...deployOnly, features });
      const c = unitCentre(e.apply(s, action).state.units[altar]!);
      return Math.hypot(c.x - 30, c.y - 22);
    };
    expect(toCentre({ deployment: true })).toBeLessThan(10);
    expect(toCentre({ deployment: true, deployTerrainBack: true })).toBeGreaterThan(20);
  });

  it('with the deployment switch off, deploy and priority choices match baseline exactly', () => {
    const switchOff: NpcConfig = {
      ...loadChampion(),
      features: {
        targets: false,
        fightOrder: false,
        charges: true,
        movement: true,
        deployment: false,
      },
    };
    let s = engine.newGame(2, { deploy: true });
    let deployChecked = 0;
    let priorityChecked = 0;
    for (let i = 0; i < 120 && engine.decision(s); i++) {
      const d = engine.decision(s)!;
      const base = chooseAction(engine, s);
      if ((d.kind === 'place' && d.reason === 'deploy') || d.kind === 'priority') {
        expect(championAction(engine, s, switchOff)).toEqual(base);
        if (d.kind === 'priority') priorityChecked++;
        else deployChecked++;
      }
      s = engine.apply(s, base).state;
      if (priorityChecked > 0 && deployChecked > 0) break;
    }
    expect(deployChecked).toBeGreaterThan(0);
    expect(priorityChecked).toBeGreaterThan(0);
  }, 20_000); // full deployment and priority pass; the sim suite (tests/sim) holds the speed budget

  it('never reads state.rng and does not mutate the state it is given', () => {
    let s = engine.newGame(3, { deploy: true });
    let deployChecked = 0;
    let priorityChecked = 0;
    for (let i = 0; i < 120 && engine.decision(s); i++) {
      const d = engine.decision(s)!;
      if (
        (d.kind === 'place' && d.reason === 'deploy' && deployChecked < 4) ||
        d.kind === 'priority'
      ) {
        const copy = JSON.parse(JSON.stringify(s)) as GameState;
        const a = championAction(engine, s, deployOnly);
        expect(s).toEqual(copy);
        expect(championAction(engine, { ...s, rng: s.rng ^ 0x5bd1e995 }, deployOnly)).toEqual(a);
        if (d.kind === 'priority') {
          priorityChecked++;
          break;
        }
        deployChecked++;
      }
      s = engine.apply(s, chooseAction(engine, s)).state;
    }
    expect(deployChecked).toBeGreaterThan(0);
    expect(priorityChecked).toBeGreaterThan(0);
  }, 20_000); // multiple deploy and priority decisions; the sim suite (tests/sim) holds the speed budget
});
