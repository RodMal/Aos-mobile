import { describe, expect, it } from 'vitest';
import {
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  SERAPHON_SUNCLAW_STARHOST,
} from '../../data/lists.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { editable, startGame } from '../../engine/test-helpers.js';
import type { Action } from '../../engine/types.js';
import { chooseNpcAction, loadChampion } from '../../ai/index.js';
import { CITIES_OF_SIGMAR_EXTENSION as EXT, CITIES_OF_SIGMAR_NPC } from './citiesOfSigmar.js';

const scenario = createScenario([CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);

/** The pack's own activated abilities offered to `player`'s units right now. */
const packOptions = (s: GameState, player: 0 | 1) => {
  const d = engine.decision(s);
  if (d?.kind !== 'main') return [];
  return Object.values(s.units)
    .filter((u) => u.owner === player && u.status === 'battlefield')
    .flatMap((u) =>
      EXT.unitOptions!(scenario, s, u, d)
        .filter((o) => o.t === 'ability')
        .map((o) => ({ unit: u.id, option: o })),
    );
};

describe('The NPC plays Cities of Sigmar (CS12)', () => {
  it('uses an activated ability it is offered in its own turn, and not the same one twice', () => {
    const champion = loadChampion();
    let s: GameState = editable(startGame(engine, 1));
    let picked: Action | null = null;
    for (let i = 0; i < 4000 && !picked; i++) {
      const d = engine.decision(s);
      if (!d) break;
      if (d.kind === 'main' && s.active === 0 && packOptions(s, 0).length > 0) {
        picked = CITIES_OF_SIGMAR_NPC.chooseAction(engine, s, 0);
        if (picked) break;
      }
      s = engine.apply(s, chooseNpcAction(engine, s, champion)).state;
    }
    expect(picked?.t).toBe('ability');
    if (picked?.t !== 'ability') return;
    const next = engine.apply(s, picked).state;
    const again = CITIES_OF_SIGMAR_NPC.chooseAction(engine, next, 0);
    expect(
      again?.t === 'ability' &&
        again.unit === picked.unit &&
        again.abilityId === picked.abilityId &&
        again.choice === picked.choice,
    ).toBe(false);
  });

  it('answers nothing for the other army', () => {
    const s = editable(startGame(engine, 2));
    s.active = 1;
    expect(CITIES_OF_SIGMAR_NPC.chooseAction(engine, s, 1)).toBeNull();
  });

  it('plays a whole game against Seraphon with the champion, using its abilities', () => {
    const champion = loadChampion();
    let s: GameState = startGame(engine, 3);
    let used = 0;
    let steps = 0;
    for (; steps < 20_000; steps++) {
      if (!engine.decision(s)) break;
      const action = chooseNpcAction(engine, s, champion);
      if (
        action.t === 'ability' &&
        s.units[action.unit]?.owner === 0 &&
        CITIES_OF_SIGMAR_NPC.chooseAction(engine, s, 0) !== null
      ) {
        used++;
      }
      s = engine.apply(s, action).state;
    }
    expect(engine.decision(s)).toBeNull();
    expect(used).toBeGreaterThan(0);
  }, 120_000);
});
