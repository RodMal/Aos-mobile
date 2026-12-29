/**
 * Sparring partners (RG8): a policy with the habits of the players who beat the NPC.
 *
 * `habitsOf` counts, from the digests of games players won (`digest.ts`), how often a game each
 * ability and command was used in each round and phase, and finds the ones the champion uses with
 * the same army that players leave alone. `habitPolicy` plays them: a base policy (the champion)
 * makes every choice, except that
 * - an ability or command the players use by now, and this game has not yet, is used as soon as it
 *   is offered, on the target that leaves the best position;
 * - one the players leave alone is not used;
 * - units run no more often than the players' do, and charge as often, as long as a charge does
 *   not look clearly worse than none.
 *
 * It copies what players use and when, not where they move, so it is a partner that plays more
 * like them, not one as good as they are.
 *
 * Pure: no clock, no I/O; the choices depend on the game's seed only.
 */
import {
  hasKeyword,
  opponent,
  unitsOf,
  type Action,
  type Decision,
  type Engine,
  type GameState,
  type PlayerId,
} from '../../engine/index.js';
import { evaluate, features, type Weights } from '../evaluate.js';
import { reactionActionForOption } from '../heroPlan.js';
import { chooseAction } from '../baseline.js';
import { forkChance, mixSeed, resolve, type Policy } from '../search.js';
import type { GameDigest } from './digest.js';

const ROUNDS = 5;
/** What a habit is counted from: one player's side of a digest. */
export type HabitGame = Pick<GameDigest, 'actions'> & { seat: PlayerId };

export interface Habits {
  /** By `phase.kind` (as `GameDigest.actions` names them): uses a game in rounds 1 to 5. */
  uses: Record<string, number[]>;
  /** `phase.kind` the champion uses and these players hardly ever do. */
  avoid: string[];
}

/** Runs, capped at the players' rate, and charges, brought up to it. */
const RUN = 'move.run';
const CHARGE = 'charge';
/** What a player may choose to do or not; every player needs the other kinds (fights, placements). */
const isHabit = (kind: string) =>
  kind.startsWith('ability.') || kind.startsWith('command.') || kind === RUN || kind === CHARGE;

function usesAGame(games: readonly HabitGame[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const g of games) {
    for (const [key, n] of Object.entries(g.actions[g.seat])) {
      const [round, phase, ...rest] = key.split('.');
      const kind = rest.join('.');
      const r = Number(round) - 1;
      if (!isHabit(kind) || r < 0 || r >= ROUNDS) continue;
      const row = (out[`${phase}.${kind}`] ??= Array<number>(ROUNDS).fill(0));
      row[r]! += n / games.length;
    }
  }
  return out;
}

const total = (row: readonly number[] | undefined) => (row ?? []).reduce((a, b) => a + b, 0);

/** The habits in `players`' games, beside the champion's own games with the same army. */
export function habitsOf(players: readonly HabitGame[], champion: readonly HabitGame[]): Habits {
  const uses = usesAGame(players);
  const own = usesAGame(champion);
  const avoid = Object.keys(own).filter(
    (k) => total(own[k]) >= 1 && total(uses[k]) <= total(own[k]) / 4,
  );
  return { uses, avoid: avoid.sort() };
}

/** The kind `actions` counts an action under. */
function kindOf(a: Action): string {
  if (a.t === 'command') return `command.${a.command}`;
  if (a.t === 'ability') return `ability.${a.abilityId}`;
  if (a.t === 'move') return `move.${a.kind}`;
  return a.t;
}

/** Actions compared for one habit. */
const MAX_CANDIDATES = 8;

/** Every way `player` can use the ability or command `kind` now, from its main decision. */
function ways(engine: Engine, state: GameState, player: PlayerId, kind: string): Action[] {
  const out: Action[] = [];
  for (const u of unitsOf(state, player)) {
    for (const o of engine.unitOptions(state, u.id)) {
      if (o.t === 'command' && `command.${o.command}` === kind) {
        const command = { t: 'command', command: o.command, unit: u.id } as const;
        if (o.targets?.length) out.push(...o.targets.map((target) => ({ ...command, target })));
        else out.push(command);
      }
      if (o.t === 'ability' && `ability.${o.abilityId}` === kind && o.pointRange === undefined) {
        const use = {
          t: 'ability',
          unit: u.id,
          abilityId: o.abilityId,
          ...(o.choice === undefined ? {} : { choice: o.choice }),
        } as const;
        if (o.targets.length) out.push(...o.targets.map((target) => ({ ...use, target })));
        else out.push(use);
      }
    }
  }
  return out.slice(0, MAX_CANDIDATES);
}

/** The legal action of `actions` that leaves the best position, or null. */
function best(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  weights: Weights,
  actions: readonly Action[],
): Action | null {
  let pick: Action | null = null;
  let score = -Infinity;
  for (const a of actions) {
    try {
      const after = resolve(engine, forkChance(state, 0x5a8, 0), a, player, chooseAction);
      const v = evaluate(weights, features(engine, after, player));
      if (v > score) [pick, score] = [a, v];
    } catch {
      // Not legal now: the engine offers the ability but not this way of using it.
    }
  }
  return pick;
}

/** Playouts of each charge, and how much worse (in VP) than no charge it may look. */
const CHARGE_SAMPLES = 4;
const CHARGE_NERVE = 5;
/** VP a charge is worth for each enemy Hero its turn destroys: 10 of the 16 units players killed in round 1 were. */
const HERO_PRIZE = 6;

const heroesLeft = (engine: Engine, state: GameState, player: PlayerId): number =>
  unitsOf(state, player).filter((u) => hasKeyword(engine.scenario, u, 'HERO')).length;

/** The charge that leaves the best position when the turn ends, null if all look too bad. */
function bestCharge(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  weights: Weights,
): Action | null {
  const charges = unitsOf(state, player)
    .filter((u) => engine.unitOptions(state, u.id).some((o) => o.t === 'charge'))
    .map((u): Action => ({ t: 'charge', unit: u.id }));
  if (charges.length === 0) return null;
  const them = opponent(player);
  const heroes = heroesLeft(engine, state, them);
  const value = (a: Action): number => {
    let sum = 0;
    for (let n = 0; n < CHARGE_SAMPLES; n++) {
      let s = engine.apply(forkChance(state, 0xc4a, n), a).state;
      while (s.round === state.round && s.turnIndex === state.turnIndex && engine.decision(s)) {
        s = engine.apply(s, chooseAction(engine, s)).state;
      }
      sum += evaluate(weights, features(engine, s, player));
      sum += HERO_PRIZE * (heroes - heroesLeft(engine, s, them));
    }
    return sum / CHARGE_SAMPLES;
  };
  let pick: Action | null = null;
  let score = value({ t: 'pass' }) - CHARGE_NERVE;
  for (const a of charges) {
    const v = value(a);
    if (v > score) [pick, score] = [a, v];
  }
  return pick;
}

/** `engine` that does not offer the moves, abilities and commands `hidden` names in `phase`. */
function without(engine: Engine, phase: string, hidden: ReadonlySet<string>): Engine {
  if (hidden.size === 0) return engine;
  return {
    ...engine,
    unitOptions: (s, id) =>
      engine.unitOptions(s, id).filter((o) => {
        const kind =
          o.t === 'ability'
            ? `ability.${o.abilityId}`
            : o.t === 'command'
              ? `command.${o.command}`
              : o.t === 'move'
                ? `move.${o.kind}`
                : null;
        return kind === null || s.phase !== phase || !hidden.has(`${phase}.${kind}`);
      }),
  };
}

/**
 * `base` with `habits`. It counts what the game has used so far, so make a new one for each game
 * (or for each playout from a position).
 */
export function habitPolicy(base: Policy, habits: Habits, weights: Weights): Policy {
  const avoid = new Set(habits.avoid);
  const byPhase = new Map<string, string[]>();
  for (const key of Object.keys(habits.uses).sort(
    (a, b) => total(habits.uses[b]) - total(habits.uses[a]),
  )) {
    if (avoid.has(key) || key.endsWith(`.${RUN}`)) continue;
    const phase = key.slice(0, key.indexOf('.'));
    byPhase.set(phase, [...(byPhase.get(phase) ?? []), key]);
  }
  const used = new Map<string, number>();

  /** Uses of `key` still due this round: the players' rate, its fraction decided by the seed. */
  const isDue = (state: GameState, key: string): boolean => {
    const rate = habits.uses[key]?.[state.round - 1] ?? 0;
    const chance =
      (mixSeed(state.seed, state.round, ...[...key].map((c) => c.charCodeAt(0))) >>> 0) / 2 ** 32;
    return (used.get(`${state.round}.${key}`) ?? 0) < Math.floor(rate + chance);
  };

  const habitual = (engine: Engine, state: GameState, d: Decision): Action | null => {
    if (d.kind !== 'main' && d.kind !== 'reaction') return null;
    for (const key of byPhase.get(state.phase) ?? []) {
      if (!isDue(state, key)) continue;
      const kind = key.slice(key.indexOf('.') + 1);
      if (kind === CHARGE) {
        const charge = d.kind === 'main' ? bestCharge(engine, state, d.player, weights) : null;
        if (charge) return charge;
        continue;
      }
      const actions =
        d.kind === 'main'
          ? ways(engine, state, d.player, kind)
          : d.options
              .flatMap((o) => reactionActionForOption(engine, state, o))
              .filter((a) => kindOf(a) === kind)
              .slice(0, MAX_CANDIDATES);
      const pick = best(engine, state, d.player, weights, actions);
      if (pick) return pick;
    }
    return null;
  };

  return (engine, state) => {
    const d = engine.decision(state);
    if (!d) return base(engine, state);
    const run = `${state.phase}.${RUN}`;
    const hidden = isDue(state, run) ? avoid : new Set([...avoid, run]);
    let action = habitual(engine, state, d) ?? base(without(engine, state.phase, hidden), state);
    if (d.kind === 'reaction' && avoid.has(`${state.phase}.${kindOf(action)}`)) {
      action = { t: 'pass' };
    }
    const key = `${state.round}.${state.phase}.${kindOf(action)}`;
    used.set(key, (used.get(key) ?? 0) + 1);
    return action;
  };
}
