/**
 * Game positions for e2e tests that are slow to reach by tapping: the app's own engine plays
 * both sides with the baseline NPC from a seed (in the page, through `src/ui/testHooks.ts`)
 * until a condition holds, and the test then opens the result as a saved game.
 */
import type { Page } from '@playwright/test';
import type { ArmyList } from '../../src/data/lists.js';
import type { Action, Decision, Engine, GameState } from '../../src/engine/index.js';
import { RULES_VERSION } from '../../src/ui/game/rulesVersion.js';

interface Hooks {
  __aosTest?: {
    engine: Engine;
    chooseAction: (engine: Engine, state: GameState) => Action;
    playBuiltIn: (ids: [string, string]) => [ArmyList, ArmyList];
  };
}

/**
 * Sylvaneth against the owner's earlier Seraphon list (Lord Kroak, the Skink Starseer with Coatl
 * Familiar and two Hunters of Huanchi units), by built-in list id: the default matchup plays
 * Raptadon Hunters (D1h), which has none of those, so a test of them plays this one.
 */
export const KROAK_MATCHUP: [string, string] = [
  'sylvaneth-lords-of-the-clan',
  'seraphon-sunclaw-starhost',
];

export interface Position {
  seed: number;
  actions: Action[];
  state: GameState;
  /** Whatever the condition chose to remember (e.g. a unit ID). */
  note: string;
}

export interface PositionOptions {
  /** The human's side when the game is opened (default 0). */
  side?: 0 | 1;
  /** Start with interactive deployment instead of the quick start. */
  deploy?: boolean;
  /** How many seeds to try from `seed` (default 20), for a position the NPC reaches rarely. */
  seeds?: number;
  /** Built-in list ids to play, player 0 first, instead of the default matchup. */
  lists?: [string, string];
  /** Changes to player 0's list of `lists`, for a unit no built-in list has. */
  army?: Partial<ArmyList>;
}

/**
 * Plays NPC actions from each seed in turn (`seed` up to `seed + 19`) until `stop` returns a
 * string (before the next action), then reloads the app on that saved game as player
 * `options.side` (default 0). `stop` runs in the page: it may only use its arguments.
 */
export async function openPosition(
  page: Page,
  seed: number,
  stop: (engine: Engine, state: GameState, d: Decision) => string | null,
  options: PositionOptions = {},
): Promise<Position> {
  const side = options.side ?? 0;
  const deploy = options.deploy === true;
  const seeds = options.seeds ?? 20;
  const lists = options.lists ?? null;
  const army = options.army ?? null;
  // The searching page always opens as player 0, who decides first, so the computer never
  // plays (and saves over the record written below) before the page is reloaded.
  await page.goto(`./?e2e=1&seed=${seed}&side=0&fast=1&new=1`);
  await page.waitForFunction(() => !!(window as unknown as Hooks).__aosTest);
  const position = await page.evaluate(
    ({ seed, stopSource, rules, side, deploy, seeds, lists, army }) => {
      const hooks = (window as unknown as Hooks).__aosTest!;
      if (lists && army) Object.assign(hooks.playBuiltIn(lists)[0], army);
      const played = lists ? hooks.playBuiltIn(lists) : null;
      const { engine, chooseAction } = hooks;
      const stopFn = new Function(`return (${stopSource})`)() as (
        e: Engine,
        s: GameState,
        d: Decision,
      ) => string | null;
      for (let k = seed; k < seed + seeds; k++) {
        let state = engine.newGame(k, deploy ? { deploy: true } : undefined);
        const actions: Action[] = [];
        for (let i = 0; i < 4000; i++) {
          const d = engine.decision(state);
          if (!d) break;
          const note = stopFn(engine, state, d);
          if (note !== null) {
            // Tests reach a position for its question: never answer that question for them.
            localStorage.setItem('aos.settings', JSON.stringify({ askEvery: true }));
            localStorage.setItem(
              'aos-mobile:game',
              JSON.stringify({
                v: 1,
                rules,
                seed: k,
                humanPlayer: side,
                ...(deploy ? { deploy: true } : {}),
                ...(played ? { lists: played } : {}),
                actions,
              }),
            );
            return { seed: k, actions, state, note };
          }
          const action = chooseAction(engine, state);
          actions.push(action);
          state = engine.apply(state, action).state;
        }
      }
      throw new Error(`seeds ${seed} to ${seed + seeds - 1}: the position was never reached`);
    },
    { seed, stopSource: stop.toString(), rules: RULES_VERSION, side, deploy, seeds, lists, army },
  );
  await page.goto(`./?seed=${position.seed}&side=${side}&fast=1`);
  return position;
}
