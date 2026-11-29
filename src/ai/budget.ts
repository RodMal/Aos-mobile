/**
 * How much search the NPC may do (M5g). Budgets count search steps, never time, so the same
 * game always plays the same way on any device.
 *
 * Calibration (M5e, Node): a step costs about 7 ms on average and up to about 200 ms when a
 * candidate ends the turn. The reference phone (Pixel 11 Pro XL) is about 2x slower than Node,
 * so 50 steps per decision is about 350 ms in Node (about 750 ms on the phone), and 800 steps
 * per turn is about 5.6 s in Node on average, under 10 s.
 *
 * Pure: no clock, no `Math.random`. The only time-based guard is the watchdog in the UI layer.
 */
import type { GameState } from '../engine/index.js';

/** Search steps one decision may spend, whatever the config's own `nodes` prior says. */
export const DECISION_NODES = 50;
/** Search steps all the decisions of one NPC turn may spend together. */
export const TURN_NODES = 800;

/** Counts the steps one decision spent; `cap` is the most it may spend. */
export interface StepMeter {
  readonly cap: number;
  used: number;
}

/** Tracks the steps spent in the current turn, resetting when the turn changes. */
export interface TurnBudget {
  /** A meter for the next decision of `state`'s turn (cap 0 once the turn's steps are gone). */
  begin(state: GameState): StepMeter;
  /** Records the steps the decision spent. */
  end(state: GameState, meter: StepMeter): void;
  /** Steps left in `state`'s turn. */
  remaining(state: GameState): number;
}

export function createTurnBudget(
  decisionNodes: number = DECISION_NODES,
  turnNodes: number = TURN_NODES,
): TurnBudget {
  let key = '';
  let spent = 0;
  const sync = (s: GameState): void => {
    const k = `${s.round}:${s.turnIndex}:${s.active}`;
    if (k !== key) {
      key = k;
      spent = 0;
    }
  };
  return {
    begin(state) {
      sync(state);
      return { cap: Math.max(0, Math.min(decisionNodes, turnNodes - spent)), used: 0 };
    },
    end(state, meter) {
      sync(state);
      spent += meter.used;
    },
    remaining(state) {
      sync(state);
      return Math.max(0, turnNodes - spent);
    },
  };
}
