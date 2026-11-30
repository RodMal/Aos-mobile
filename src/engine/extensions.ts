/**
 * Hook points for private faction packs (P1, `docs/PRIVATE-PACKS.md`). A pack registers one
 * `EngineExtension` (and optionally one `NpcHook`) through `installPack` in `src/packs`; the
 * engine calls the hooks at fixed points of the game for the players whose army is one of the
 * extension's factions. With nothing registered every call here is a no-op, so games without a
 * pack play exactly as before.
 *
 * Hooks are core code: pure, deterministic, no DOM, `Math.random` or `Date.now`. Dice come from
 * `ctx.rng` (`d6(ctx)` in `ctx.ts`). A hook may edit `ctx.s` (it is the cloned state) and push
 * events (`{ t: 'note', text }` for the log), and keeps its own state under
 * `player.ext[packId]` or `unit.ext[packId]` (`PackStateByPack` in `types.ts`).
 */
import type { Ctx } from './ctx.js';
import type {
  Action,
  Engine,
  GameState,
  PackJson,
  PlayerId,
  Scenario,
  UnitState,
} from './types.js';

export type PackState = { [key: string]: PackJson };

export interface EngineExtension {
  /** The pack's id; its state lives under `ext[packId]`. */
  packId: string;
  /** Faction slugs it applies to: hooks run only for a player whose army has one. */
  factions: readonly string[];
  /** A new game, before deployment or the first round: the army's starting pack state. */
  initArmy?(scenario: Scenario, state: GameState, player: PlayerId): PackState;
  /** The start of each battle round, after command points and before Seasons of War. */
  startOfRound?(ctx: Ctx, player: PlayerId): void;
  /** The start of each turn (both players' hooks; the active player's first), in the hero phase. */
  startOfTurn?(ctx: Ctx, player: PlayerId): void;
  /** The end of each turn, before end-of-turn abilities, objective control and scoring. */
  endOfTurn?(ctx: Ctx, player: PlayerId): void;
}

export interface NpcHook {
  packId: string;
  factions: readonly string[];
  /**
   * The NPC's answer when it decides for a player whose army is one of `factions`: a legal
   * action, or null to let the core NPC choose. Pure and deterministic.
   */
  chooseAction(engine: Engine, state: GameState, player: PlayerId): Action | null;
}

const EXTENSIONS: EngineExtension[] = [];
const NPC_HOOKS: NpcHook[] = [];

export function registerExtension(ext: EngineExtension): void {
  if (EXTENSIONS.some((e) => e.packId === ext.packId)) {
    throw new Error(`pack ${ext.packId}: an engine extension is already registered`);
  }
  EXTENSIONS.push(ext);
}

export function registerNpcHook(hook: NpcHook): void {
  if (NPC_HOOKS.some((h) => h.packId === hook.packId)) {
    throw new Error(`pack ${hook.packId}: an NPC hook is already registered`);
  }
  NPC_HOOKS.push(hook);
}

const appliesTo = (scenario: Scenario, player: PlayerId, factions: readonly string[]): boolean =>
  factions.includes(scenario.armies[player].faction);

/** Sets each pack army's starting state. Called by `newGame`. */
export function initPackState(scenario: Scenario, s: GameState): void {
  for (const ext of EXTENSIONS) {
    if (!ext.initArmy) continue;
    for (const p of [0, 1] as PlayerId[]) {
      if (!appliesTo(scenario, p, ext.factions)) continue;
      const player = s.players[p];
      player.ext = { ...player.ext, [ext.packId]: ext.initArmy(scenario, s, p) };
    }
  }
}

type HookName = 'startOfRound' | 'startOfTurn' | 'endOfTurn';

/** Runs one hook for every pack army, the active player's first. */
export function runPackHooks(ctx: Ctx, hook: HookName): void {
  if (EXTENSIONS.length === 0) return;
  const order: PlayerId[] = [ctx.s.active, ctx.s.active === 0 ? 1 : 0];
  for (const ext of EXTENSIONS) {
    const fn = ext[hook];
    if (!fn) continue;
    for (const p of order) if (appliesTo(ctx.scenario, p, ext.factions)) fn.call(ext, ctx, p);
  }
}

/** The pack's state for an army (undefined when it has none). */
export function armyPackState(
  s: GameState,
  player: PlayerId,
  packId: string,
): PackState | undefined {
  return s.players[player].ext?.[packId];
}

/** The pack's state for a unit, created empty on first use. Edit it in place on `ctx.s` only. */
export function unitPackState(unit: UnitState, packId: string): PackState {
  unit.ext ??= {};
  return (unit.ext[packId] ??= {});
}

/**
 * A pack's NPC answer if it has one, else `fallback`'s: for every NPC path that does not go
 * through `chooseNpcAction` (the baseline fallback on the UI thread, the e2e baseline worker).
 */
export function packOrFallback(
  engine: Engine,
  state: GameState,
  fallback: (engine: Engine, state: GameState) => Action,
): Action {
  return packNpcAction(engine, state) ?? fallback(engine, state);
}

/** The first pack NPC answer for the player who must decide, or null (no pack, or it passes). */
export function packNpcAction(engine: Engine, state: GameState): Action | null {
  if (NPC_HOOKS.length === 0) return null;
  const d = engine.decision(state);
  if (!d) return null;
  for (const hook of NPC_HOOKS) {
    if (!appliesTo(engine.scenario, d.player, hook.factions)) continue;
    const action = hook.chooseAction(engine, state, d.player);
    if (action) return action;
  }
  return null;
}
