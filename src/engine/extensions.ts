/**
 * Hook points for private faction packs (P1, `docs/PRIVATE-PACKS.md`). A pack registers one
 * `EngineExtension` (and optionally one `NpcHook`) through `installPack` in `src/packs`; the
 * engine calls the hooks at fixed points of the game for the players whose army is one of the
 * extension's factions. A core faction may use the same hooks: Daughters of Khaine registers one
 * (`src/rules/factions/daughtersOfKhaine.ts`). Hooks run only for an army of the extension's
 * factions, so other games play exactly as before.
 *
 * Hooks are core code: pure, deterministic, no DOM, `Math.random` or `Date.now`. Dice come from
 * `ctx.rng` (`d6(ctx)` in `ctx.ts`). A hook may edit `ctx.s` (it is the cloned state) and push
 * events (`{ t: 'note', text }` for the log), and keeps its own state under
 * `player.ext[packId]` or `unit.ext[packId]` (`PackStateByPack` in `types.ts`).
 */
import type { Ctx } from './ctx.js';
import { illegal } from './ctx.js';
import { dropPreventedRampage } from './abilities/effects.js';
import { isFactionTerrainUnit } from './query.js';
import type {
  Action,
  Allocation,
  AttackMode,
  Decision,
  Engine,
  GameState,
  PackChoiceFrame,
  PackJson,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitOption,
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
  /**
   * The end of each battle round, once its second turn has been scored and before the next round
   * starts or the game ends. It must not ask questions (masked by illusion: destroyed at the end
   * of the fifth round).
   */
  endOfRound?(ctx: Ctx, player: PlayerId): void;
  /**
   * The end of each turn, when the players' end-of-turn abilities go on the stack (each player's
   * once, the active player's set resolving first). Questions pushed here (`pushPackChoice`) are
   * asked before that player's other end-of-turn abilities, and before objective control and
   * scoring ("End of Any Turn" abilities).
   */
  turnEndChoices?(ctx: Ctx, player: PlayerId): void;
  /**
   * A new game, once its opening steps are on the stack (deployment, or the first round of a
   * quick start). Questions pushed here (`pushPackChoice`) are asked before anything else.
   */
  startOfGame?(ctx: Ctx, player: PlayerId): void;
  /**
   * The start of each phase of each turn (both players' hooks; the active player's first). The
   * hero phase's runs just before `startOfTurn`, so start-of-turn questions are asked first.
   */
  startOfPhase?(ctx: Ctx, player: PlayerId): void;
  /**
   * After every applied action, once it has settled; `ctx.events` holds what the action did
   * (to count spells cast, units destroyed, ...). It must not ask questions.
   */
  afterAction?(ctx: Ctx, player: PlayerId): void;
  /**
   * After every applied action, once `afterAction` has run, while the game goes on: questions
   * pushed here (`pushPackChoice`) are asked next, as reactions to what the action did (e.g.
   * Strident War Cry once a charge has been resolved).
   */
  afterActionChoices?(ctx: Ctx, player: PlayerId): void;
  /** Extra options for one of the pack army's units on the battlefield, under a `main` or `fightPick` decision. */
  unitOptions?(
    scenario: Scenario,
    state: GameState,
    unit: UnitState,
    decision: Decision,
  ): UnitOption[];
  /**
   * An `ability` action under a `main` or `fightPick` decision by the pack's army: return true
   * when it is one of the pack's (having resolved it or thrown `IllegalActionError`), false to
   * let the core handle it.
   */
  useAbility?(ctx: Ctx, action: Extract<Action, { t: 'ability' }>): boolean;
  /**
   * The army's abilities for the start-of-combat window (Core 13.1), as `pack` reaction options.
   * Recomputed each time the window comes up, so a used ability must no longer be offered. The
   * answer goes to `useAbility`.
   */
  startOfCombatOptions?(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[];
  /**
   * The army's "Any Hero Phase" and "Any Charge Phase" abilities in the opponent's turn, offered
   * once the active player has finished the phase (Core 13.0), as `pack` reaction options.
   * Recomputed each time the window comes up, so a used ability must no longer be offered. The
   * answer goes to `useAbility`.
   */
  endOfPhaseOptions?(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[];
  /**
   * The army's "Any Shooting Phase" abilities in the opponent's turn, offered once the active player
   * has finished the phase and Covering Fire has been answered, as `pack` reaction options
   * (recomputed each time). The answer goes to `useAbility`.
   */
  endOfShootingOptions?(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[];
  /**
   * The army's "Any Movement Phase" abilities in the opponent's turn, offered with Redeploy once
   * the active player has finished the phase, as `pack` reaction options (recomputed each time).
   * The answer goes to `useAbility`.
   */
  endOfMovementOptions?(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[];
  /**
   * The army's reactions to its own unit's declared Charge ability, before the charge roll (and
   * before the opponent's `enemyChargeOptions`), as `pack` reaction options (Destined for Battle).
   * The answer goes to `useAbility`.
   */
  ownChargeOptions?(scenario: Scenario, state: GameState, charger: UnitState): ReactionOption[];
  /**
   * The army's reactions to an enemy unit's declared Charge ability, before its charge roll, as
   * `pack` reaction options. The answer goes to `useAbility`.
   */
  enemyChargeOptions?(scenario: Scenario, state: GameState, charger: UnitState): ReactionOption[];
  /**
   * The army's reactions to an enemy unit's declared attacks (shoot or fight), offered beside
   * All-out Defence, as `pack` reaction options. The answer goes to `useAbility`.
   */
  enemyAttackOptions?(
    scenario: Scenario,
    state: GameState,
    attacker: UnitState,
    mode: AttackMode,
    allocations?: readonly Allocation[],
  ): ReactionOption[];
  /**
   * The army's reactions to its own unit's attacks, once the defender has answered and before any
   * dice are rolled, as `pack` reaction options (Master of Destiny). The answer goes to
   * `useAbility`; the attacks wait in the `resolve` frame under the question.
   */
  ownAttackOptions?(
    scenario: Scenario,
    state: GameState,
    attacker: UnitState,
    mode: AttackMode,
    allocations: readonly Allocation[],
  ): ReactionOption[];
  /**
   * `caster`'s casting roll would fail or miscast: the name of the army ability that re-rolls it,
   * which is then used, or null (Cleansing Rituals).
   */
  castReroll?(ctx: Ctx, caster: UnitState): string | null;
  /** Any unit has successfully cast the spell or summon `abilityId`; its effect comes after. */
  onSpellCast?(
    ctx: Ctx,
    player: PlayerId,
    caster: UnitState,
    abilityId: string,
    roll: number,
  ): void;
  /** The answer to one of the pack's questions; the frame is already popped. */
  onChoice?(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void;
}

export interface NpcHook {
  packId: string;
  factions: readonly string[];
  /**
   * The NPC's answer when it decides for a player whose army is one of `factions`: a legal
   * action, or null to let the core NPC choose. Pure and deterministic.
   */
  chooseAction(engine: Engine, state: GameState, player: PlayerId): Action | null;
  /** Abilities the NPC may spend on enemy faction terrain when nothing else is in reach (I833). */
  usesOnTerrain?: readonly string[];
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

type HookName =
  | 'startOfRound'
  | 'endOfRound'
  | 'startOfTurn'
  | 'endOfTurn'
  | 'startOfGame'
  | 'startOfPhase'
  | 'afterAction'
  | 'afterActionChoices';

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

/** Runs one hook for `player` alone, if their army is one of an extension's factions. */
export function runPackHookFor(ctx: Ctx, hook: 'turnEndChoices', player: PlayerId): void {
  for (const ext of EXTENSIONS) {
    const fn = ext[hook];
    if (fn && appliesTo(ctx.scenario, player, ext.factions)) fn.call(ext, ctx, player);
  }
}

/** Whether any pack extension is registered (the core skips pack work when none is). */
export function hasExtensions(): boolean {
  return EXTENSIONS.length > 0;
}

/** The registered extension whose factions include the army of `player`, if any. */
function extensionFor(scenario: Scenario, player: PlayerId): EngineExtension | undefined {
  return EXTENSIONS.find((e) => appliesTo(scenario, player, e.factions));
}

/** The pack options of a unit of a pack army (none for core armies). */
export function packUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (EXTENSIONS.length === 0 || unit.status !== 'battlefield') return [];
  const options =
    extensionFor(scenario, unit.owner)?.unitOptions?.(scenario, state, unit, decision) ?? [];
  return dropPreventedRampage(scenario, state, options, (o) =>
    o.t === 'ability' ? { unit: unit.id, ability: o.abilityId } : null,
  );
}

/** Pack reaction options without those of RAMPAGE abilities a unit cannot use now (Big Name). */
const rampageGate = (scenario: Scenario, state: GameState, options: ReactionOption[]) =>
  options.length === 0
    ? options
    : dropPreventedRampage(scenario, state, options, (o) => ({
        unit: o.unit,
        ability: o.abilityId ?? o.name ?? '',
      }));

/** The start-of-combat options of `player`'s pack army (none for core armies). */
export function packStartOfCombatOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (EXTENSIONS.length === 0) return [];
  return rampageGate(
    scenario,
    state,
    extensionFor(scenario, player)?.startOfCombatOptions?.(scenario, state, player) ?? [],
  );
}

/** The end-of-phase options of `player`'s pack army in the opponent's turn (none for core armies). */
export function packEndOfPhaseOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (EXTENSIONS.length === 0) return [];
  return rampageGate(
    scenario,
    state,
    extensionFor(scenario, player)?.endOfPhaseOptions?.(scenario, state, player) ?? [],
  );
}

/** The end-of-movement-phase options of `player`'s pack army in the opponent's turn. */
export function packEndOfMovementOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (EXTENSIONS.length === 0) return [];
  return rampageGate(
    scenario,
    state,
    extensionFor(scenario, player)?.endOfMovementOptions?.(scenario, state, player) ?? [],
  );
}

/** The end-of-shooting-phase options of `player`'s pack army in the opponent's turn. */
export function packEndOfShootingOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (EXTENSIONS.length === 0) return [];
  return rampageGate(
    scenario,
    state,
    extensionFor(scenario, player)?.endOfShootingOptions?.(scenario, state, player) ?? [],
  );
}

/** The reactions of `charger`'s own pack army to its declared charge (Destined for Battle). */
export function packOwnChargeOptions(
  scenario: Scenario,
  state: GameState,
  charger: UnitState,
): ReactionOption[] {
  if (EXTENSIONS.length === 0) return [];
  const ext = extensionFor(scenario, charger.owner);
  return rampageGate(scenario, state, ext?.ownChargeOptions?.(scenario, state, charger) ?? []);
}

/** The reactions of `charger`'s opponent's pack army to its declared charge. */
export function packEnemyChargeOptions(
  scenario: Scenario,
  state: GameState,
  charger: UnitState,
): ReactionOption[] {
  if (EXTENSIONS.length === 0) return [];
  const ext = extensionFor(scenario, opponentOf(charger.owner));
  return rampageGate(scenario, state, ext?.enemyChargeOptions?.(scenario, state, charger) ?? []);
}

/** The reactions of `attacker`'s opponent's pack army to its declared attacks. */
export function packEnemyAttackOptions(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  mode: AttackMode,
  allocations: readonly Allocation[],
): ReactionOption[] {
  if (EXTENSIONS.length === 0) return [];
  const ext = extensionFor(scenario, opponentOf(attacker.owner));
  return rampageGate(
    scenario,
    state,
    ext?.enemyAttackOptions?.(scenario, state, attacker, mode, allocations) ?? [],
  );
}

/** The reactions of `attacker`'s own pack army to its attacks (Master of Destiny). */
export function packOwnAttackOptions(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  mode: AttackMode,
  allocations: readonly Allocation[],
): ReactionOption[] {
  if (EXTENSIONS.length === 0) return [];
  const ext = extensionFor(scenario, attacker.owner);
  return ext?.ownAttackOptions?.(scenario, state, attacker, mode, allocations) ?? [];
}

/** Tells both armies' packs that `caster` has successfully cast a spell. */
export function packSpellCast(ctx: Ctx, caster: UnitState, abilityId: string, roll: number): void {
  if (EXTENSIONS.length === 0) return;
  for (const p of [0, 1] as const) {
    extensionFor(ctx.scenario, p)?.onSpellCast?.(ctx, p, caster, abilityId, roll);
  }
}

/** The army ability that re-rolls `caster`'s failed casting roll, now used, or null. */
export function packCastReroll(ctx: Ctx, caster: UnitState): string | null {
  if (EXTENSIONS.length === 0) return null;
  return extensionFor(ctx.scenario, caster.owner)?.castReroll?.(ctx, caster) ?? null;
}

const opponentOf = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0);

/** Hands an `ability` action to the pack of the acting army; true when the pack took it. */
export function usePackAbility(
  ctx: Ctx,
  player: PlayerId,
  action: Extract<Action, { t: 'ability' }>,
): boolean {
  if (EXTENSIONS.length === 0) return false;
  return extensionFor(ctx.scenario, player)?.useAbility?.(ctx, action) ?? false;
}

/** Asks `frame.player` a pack question: it becomes the pending decision. */
export function pushPackChoice(ctx: Ctx, frame: Omit<PackChoiceFrame, 't'>): void {
  if (frame.options.length === 0 && frame.min > 0) {
    throw new Error(`pack ${frame.packId}: question "${frame.key}" has no options`);
  }
  const full: PackChoiceFrame = { t: 'packChoice', ...frame };
  // The default answer (the NPC's and an engine-driven game's) must be legal, or games stall.
  try {
    parsePackChoice(full, defaultPackChoice(full));
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    throw new Error(`pack ${frame.packId}: question "${frame.key}" has illegal defaults (${why})`, {
      cause: e,
    });
  }
  ctx.s.stack.push(full);
}

/** The ids a `choose` answer to a pack question names, checked against the frame. */
export function parsePackChoice(frame: PackChoiceFrame, action: Action): string[] {
  if (action.t === 'pass') {
    if (frame.min > 0) illegal(`${frame.title}: pick at least ${frame.min}.`);
    return [];
  }
  if (action.t !== 'choose') illegal(`${frame.title}: choose an option.`);
  const ids = action.value === '' ? [] : action.value.split(',');
  if (new Set(ids).size !== ids.length) illegal(`${frame.title}: an option is picked twice.`);
  for (const id of ids) {
    if (!frame.options.some((o) => o.id === id))
      illegal(`${frame.title}: "${id}" is not an option.`);
  }
  if (ids.length < frame.min || ids.length > frame.max) {
    illegal(
      frame.min === frame.max
        ? `${frame.title}: pick exactly ${frame.min}.`
        : `${frame.title}: pick ${frame.min} to ${frame.max}.`,
    );
  }
  return ids;
}

/** Answers the pack question on top of the stack: pops it and calls the pack's `onChoice`. */
export function answerPackChoice(ctx: Ctx, action: Action): void {
  const frame = ctx.s.stack[ctx.s.stack.length - 1];
  if (frame?.t !== 'packChoice') illegal('There is no question to answer.');
  const ids = parsePackChoice(frame, action);
  ctx.s.stack.pop();
  EXTENSIONS.find((e) => e.packId === frame.packId)?.onChoice?.(ctx, frame, ids);
}

/** The engine's default answer to a pack question. */
export function defaultPackChoice(frame: PackChoiceFrame): Action {
  if (frame.defaults) {
    return frame.defaults.length === 0 && frame.min === 0
      ? { t: 'pass' }
      : { t: 'choose', value: frame.defaults.join(',') };
  }
  if (frame.min === 0) return { t: 'pass' };
  return {
    t: 'choose',
    value: frame.options
      .slice(0, frame.min)
      .map((o) => o.id)
      .join(','),
  };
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

/**
 * `engine` as an NPC hook sees it: combat phase abilities that could pick enemy faction terrain
 * (I833) name only the units, and are left out when the terrain is the only target, except those
 * in `keep`. A person may still pick the terrain.
 */
function withoutTerrainTargets(engine: Engine, keep: readonly string[]): Engine {
  const isTerrain = (state: GameState, id: string): boolean =>
    Boolean(state.units[id]) && isFactionTerrainUnit(engine.scenario, state.units[id]!);
  return {
    ...engine,
    decision(state) {
      const d = engine.decision(state);
      if (d?.kind !== 'reaction') return d;
      const options = d.options.flatMap((o) => {
        if (o.ability !== 'pack' || !o.targets?.some((t) => isTerrain(state, t))) return [o];
        const units = o.targets.filter((t) => !isTerrain(state, t));
        if (units.length > 0) return [{ ...o, targets: units }];
        return keep.includes(o.abilityId ?? '') ? [o] : [];
      });
      return { ...d, options };
    },
  };
}

/** The first pack NPC answer for the player who must decide, or null (no pack, or it passes). */
export function packNpcAction(engine: Engine, state: GameState): Action | null {
  if (NPC_HOOKS.length === 0) return null;
  const d = engine.decision(state);
  if (!d) return null;
  for (const hook of NPC_HOOKS) {
    if (!appliesTo(engine.scenario, d.player, hook.factions)) continue;
    const seen = withoutTerrainTargets(engine, hook.usesOnTerrain ?? []);
    const action = hook.chooseAction(seen, state, d.player);
    if (action) return action;
  }
  return null;
}
