/** RG12: the switches that let the NPC attack earlier, each off unless a config sets it. */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  type Action,
  type GameState,
  type UnitId,
} from '../engine/index.js';
import { editable, keepOnly, passTo, placeUnit, startGame } from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { championAction } from './champion.js';
import type { BehaviourOpts } from './heuristics.js';
import { loadChampion, type NpcConfig } from './index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);

const DRYADS = '0:6';
const SAURUS = '1:5';

/** Player 0's `phase` with only the listed units on the table and `cp` command points. */
function arrange(
  phase: 'movement' | 'charge',
  spots: Record<UnitId, [number, number]>,
  cp: number,
  seed = 1,
): GameState {
  const s = editable(startGame(engine, seed));
  keepOnly(s, Object.keys(spots));
  for (const [id, [x, y]] of Object.entries(spots)) placeUnit(scenario, s, id, x, y);
  s.players[0].cp = cp;
  s.players[1].cp = 0;
  return passTo(engine, s, phase);
}

/** Player 0's actions in the phase `start` is in. */
function play(start: GameState, choose: (s: GameState) => Action): Action[] {
  const out: Action[] = [];
  let s = start;
  for (let i = 0; i < 40; i++) {
    const d = engine.decision(s);
    if (!d || s.phase !== start.phase) return out;
    const a = choose(s);
    if (d.player === 0) out.push(a);
    s = engine.apply(s, a).state;
  }
  throw new Error('the phase did not end');
}

const charges = (as: Action[]) => as.filter((a) => a.t === 'charge').length;
const rerolls = (as: Action[]) =>
  as.filter((a) => a.t === 'command' && a.command === 'forwardToVictory').length;

describe('attacking earlier (RG12)', () => {
  it('re-rolls a failed charge that is likely to work, only with chargeReroll', () => {
    const run = (opts: BehaviourOpts | undefined) => {
      let n = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const s = arrange('charge', { [DRYADS]: [22, 13], [SAURUS]: [36, 13] }, 3, seed);
        n += rerolls(play(s, (x) => chooseAction(engine, x, opts)));
      }
      return n;
    };
    expect(run(undefined)).toBe(0);
    expect(run({ chargeReroll: true })).toBeGreaterThan(0);
  });

  it('charges from as far as chargeGap says', () => {
    const s = arrange('charge', { [DRYADS]: [22, 13], [SAURUS]: [40, 13] }, 0);
    const by = (gap?: number) =>
      charges(play(s, (x) => chooseAction(engine, x, gap ? { chargeGap: gap } : undefined)));
    expect(by()).toBe(0);
    expect(by(12)).toBe(1);
  });

  it('weighs an attack more in the early rounds with moveEarlyAttack, and not after them', () => {
    // On an objective, with the enemy 8" away: today the unit stays, as a move would leave it.
    const champion = loadChampion();
    const config = (priors: Record<string, number>): NpcConfig => ({
      ...champion,
      features: { movement: true },
      armies: {},
      priors: { ...champion.priors, ...priors },
    });
    const s = arrange('movement', { [DRYADS]: [20, 22], [SAURUS]: [36, 22] }, 0);
    const end = (c: NpcConfig) => {
      let x = s;
      for (let i = 0; i < 10 && x.phase === 'movement'; i++) {
        x = engine.apply(x, championAction(engine, x, c)).state;
      }
      return x.units[DRYADS]!.models[0]!.x;
    };
    const today = end(config({}));
    expect(end(config({ moveEarlyAttack: 20 }))).toBeGreaterThan(today + 3);
    expect(end(config({ moveEarlyAttack: 20, moveEarlyRounds: 0 }))).toBe(today);
  });
});
