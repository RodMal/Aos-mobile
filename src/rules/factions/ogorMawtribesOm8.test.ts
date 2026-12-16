import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { chooseNpcAction, chooseNpcWithBudget, loadChampion } from '../../ai/index.js';
import { OGOR_MAWTRIBES_LVO_2026, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { packOrFallback } from '../../engine/extensions.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { editable, startGame } from '../../engine/test-helpers.js';
import type { Action, PlayerId } from '../../engine/types.js';
import { OGOR_MAWTRIBES_NPC } from './ogorMawtribes.js';

// The owner's list as player 1, the side the NPC takes in the app against the owner's army.
const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, OGOR_MAWTRIBES_LVO_2026]);
const engine = createEngine(scenario);
const OGOR: PlayerId = 1;

/** Plays the champion forward from `seed` to the first decision the Ogor hook answers. */
function firstHookAnswer(seed: number): { state: GameState; action: Action } | null {
  const champion = loadChampion();
  let s: GameState = startGame(engine, seed);
  for (let i = 0; i < 20_000; i++) {
    const d = engine.decision(s);
    if (!d) return null;
    if (d.player === OGOR) {
      const action = OGOR_MAWTRIBES_NPC.chooseAction(engine, s, OGOR);
      if (action) return { state: s, action };
    }
    s = engine.apply(s, chooseNpcAction(engine, s, champion)).state;
  }
  return null;
}

describe('The NPC plays Ogor Mawtribes (OM8)', () => {
  it("the app's NPC entry points answer with the Ogor hook for the owner's Ogor list", () => {
    const found = firstHookAnswer(1);
    expect(found).not.toBeNull();
    const { state, action } = found!;
    const champion = loadChampion();
    // The worker's champion (`chooseNpcWithBudget`), the scripts' `chooseNpcAction` and the
    // UI-thread fallback (`packOrFallback`) all take the hook's answer.
    expect(chooseNpcAction(engine, state, champion)).toEqual(action);
    expect(chooseNpcWithBudget(engine, state, champion)).toEqual({ action, nodes: 0 });
    expect(packOrFallback(engine, state, chooseAction)).toEqual(action);
    expect(() => engine.apply(state, action)).not.toThrow();
  });

  it('answers nothing for the other army', () => {
    const s = editable(startGame(engine, 2));
    s.active = 0;
    expect(OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0)).toBeNull();
  });

  it('plays a whole game against Sylvaneth with the champion, using its abilities', () => {
    const champion = loadChampion();
    let s: GameState = startGame(engine, 3);
    let used = 0;
    let steps = 0;
    for (; steps < 20_000; steps++) {
      const d = engine.decision(s);
      if (!d) break;
      const action = chooseNpcAction(engine, s, champion);
      if (
        d.player === OGOR &&
        action.t === 'ability' &&
        OGOR_MAWTRIBES_NPC.chooseAction(engine, s, OGOR) !== null
      ) {
        used++;
      }
      s = engine.apply(s, action).state;
    }
    expect(engine.decision(s)).toBeNull();
    expect(s.status).toBe('ended');
    expect(used).toBeGreaterThan(0);
  }, 120_000);
});
