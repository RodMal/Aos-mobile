/**
 * Contract implemented by every GHB 2026-27 battleplan. The engine invokes these hooks by
 * looking up `scenario.battlefield.id` in the registry (`index.ts`), never special-casing ids.
 */
import type { BattleplanId, ObjectiveSpec, TerrainFeature } from '../../data/battlefield.js';
import type { Footprint } from '../../geom/index.js';
import type { Ctx } from '../../engine/ctx.js';
import type {
  Action,
  BattleplanChoiceFrame,
  Decision,
  Engine,
  GameState,
  Placement,
  PlayerId,
  Scenario,
  UnitOption,
  UnitState,
  Violation,
} from '../../engine/types.js';
import type { AttackSituation, Modifier } from '../core/modifiers.js';

export interface ScoreLine {
  vp: number;
  reason: string;
}

export interface BattleplanRules {
  id: BattleplanId;
  name: string;
  /** Terrain layout id (`data/terrain/<terrainId>.json`) used by this battleplan. */
  terrainId: BattleplanId;
  /** Initializes battleplan-specific state at the start of the battle (before deployment / round 1). */
  initState?(scenario: Scenario, state: GameState): void;
  /** VP the player whose turn is ending scores, given objective control at that moment. */
  endOfTurnScore(state: GameState, player: PlayerId, scenario?: Scenario): ScoreLine[];
  /** Attack modifiers for battleplan twists (e.g. Secure the Gateway, Emberstone). */
  attackModifiers?(scenario: Scenario, state: GameState, a: AttackSituation): Modifier[];
  /** Control bonus for battleplan twists (e.g. Determined Defenders). */
  controlBonus?(
    scenario: Scenario,
    state: GameState,
    unit: UnitState,
    objective: ObjectiveSpec,
  ): number;
  /**
   * Start of each battle round, after priority and command points are settled and before the
   * first turn begins. May mutate `ctx.s` and/or push a `battleplanChoice` frame onto `ctx.s.stack`.
   */
  startOfRound?(ctx: Ctx): void;
  /** Start of each turn, in the hero phase. */
  startOfTurn?(ctx: Ctx): void;
  /** Extra twist abilities for a unit under a `main` or `fightPick` decision. */
  unitOptions?(
    scenario: Scenario,
    state: GameState,
    unit: UnitState,
    decision: Decision,
  ): UnitOption[];
  /**
   * An `ability` action under a `main` or `fightPick` decision: return true when it belongs to
   * this battleplan (having resolved it or thrown `IllegalActionError`), false otherwise.
   */
  useAbility?(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean;
  /** Handles the answer to a `battleplanChoice` frame; the frame is already popped. */
  onChoice?(ctx: Ctx, frame: BattleplanChoiceFrame, ids: string[]): void;
  /** Called when a unit is destroyed (e.g. to clear per-unit battleplan tokens). */
  onUnitDestroyed?(ctx: Ctx, unit: UnitState): void;
  /** Called when either player uses the core Activate Place of Power ability. */
  onPlaceOfPower?(ctx: Ctx, unit: UnitState, terrain: TerrainFeature): void;
  /** Extra placement violations imposed by a battleplan passive (e.g. Rolling Ash-Clouds). */
  placementViolations?(
    scenario: Scenario,
    state: GameState,
    unit: UnitState,
    placement: Placement,
    isSetUp: boolean,
  ): Violation[];
  /** True when a single footprint cannot be set up at its position under a battleplan passive. */
  isFootprintBlockedForSetUp?(scenario: Scenario, state: GameState, fp: Footprint): boolean;
  /** True when a battleplan passive blocks visibility between two living model footprints. */
  blocksModelVisibility?(
    scenario: Scenario,
    state: GameState,
    attackerFp: Footprint,
    targetFp: Footprint,
  ): boolean;
  /** Optional NPC policy for this battleplan's twist decisions and abilities; null falls back to baseline. */
  npcAction?(engine: Engine, state: GameState, decision: Decision): Action | null;
}
