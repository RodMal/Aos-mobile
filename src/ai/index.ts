/**
 * The NPC's entry point. The app and the scripts call `chooseNpcAction` with a config; the
 * shipped config is the champion. With no feature switched on (version 0) it is the baseline.
 */
import type { Action, Engine, GameState } from '../engine/index.js';
import { packNpcAction } from '../engine/extensions.js';
import { chooseAction } from './baseline.js';
import type { StepMeter, TurnBudget } from './budget.js';
import { championAction } from './champion.js';
import { withOpponent, type OpponentContext } from './opponent.js';
import championJson from './params/champion.json';
import { NpcConfigSchema, type NpcConfig } from './params/schema.js';
import './sylvanethNpc.js';

export { NpcConfigSchema, type NpcConfig } from './params/schema.js';

let champion: NpcConfig | undefined;

/** The shipped NPC configuration (validated once). */
export function loadChampion(): NpcConfig {
  champion ??= NpcConfigSchema.parse(championJson);
  return champion;
}

/**
 * `opponent` (M5m) is the learned model of the owner (`src/ai/memory.ts`): the champion's
 * look-aheads answer the owner's decisions with it. Without it the opponent is the baseline.
 */
export function chooseNpcAction(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  opponent?: OpponentContext | null,
): Action {
  // A private faction pack's NPC hook answers first for its own army (P1); null without a pack.
  const packed = packNpcAction(engine, state);
  if (packed) return packed;
  // A config with no feature switched on (version 0) plays the baseline.
  return Object.values(config.features).some(Boolean)
    ? withOpponent(opponent, () => championAction(engine, state, config))
    : chooseAction(engine, state);
}

/**
 * `chooseNpcAction` within a turn's step budget: the action and the search steps it took.
 * Without `turn` only the config's own limits apply.
 */
export function chooseNpcWithBudget(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  turn?: TurnBudget,
  opponent?: OpponentContext | null,
): { action: Action; nodes: number } {
  const packed = packNpcAction(engine, state);
  if (packed) return { action: packed, nodes: 0 };
  if (!Object.values(config.features).some(Boolean)) {
    return { action: chooseAction(engine, state), nodes: 0 };
  }
  const meter: StepMeter | undefined = turn?.begin(state);
  const action = withOpponent(opponent, () => championAction(engine, state, config, meter));
  if (turn && meter) turn.end(state, meter);
  return { action, nodes: meter?.used ?? 0 };
}
