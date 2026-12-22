/**
 * DT7: the owner's Disciples of Tzeentch list (Malevolent Schemers) plays a whole game with the
 * Lore of Fate and the Manifestations of Tzeentch, and the same list with the Lore of Change plays
 * another, with every invariant checked, so no new spell or manifestation can leave the game stuck.
 * The games are spread over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../src/data/lists.js';
import { packOrFallback } from '../../src/engine/extensions.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import type { GameEvent } from '../../src/engine/types.js';
import { checkList } from '../../src/rules/army/legality.js';
import { InvariantChecker } from './invariants.js';

const [SHARD, SHARDS] = (process.env.SIM_SHARD ?? '1/1').split('/').map(Number) as [number, number];
const MAX_STEPS = 20_000;

const LORE_OF_FATE = ['Shield of Fate', 'Wyrdflame Haze', 'Infernal Gateway'];
const LORE_OF_CHANGE = ['Bolt of Tzeentch', 'Fold Reality', 'Transformed to Spawn'];

const FATE = DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS;
/** The same list with the Lore of Change. */
const CHANGE: ArmyList = {
  ...FATE,
  id: 'dt7-lore-of-change',
  title: 'Disciples of Tzeentch: Malevolent Schemers (Lore of Change)',
  spellLore: 'Lore of Change',
};

/** Plays a game to the end with the pack hooks first, checking every invariant. */
function playToEnd(lists: [ArmyList, ArmyList], seed: number) {
  const engine = createEngine(createScenario(lists));
  const checker = new InvariantChecker(engine);
  const events: GameEvent[] = [];
  let state = engine.newGame(seed, { deploy: true });
  let turn = '';
  for (let step = 0; engine.decision(state); step++) {
    const now = `${state.round}:${state.turnIndex}`;
    checker.check(state, now !== turn);
    turn = now;
    const r = engine.apply(state, packOrFallback(engine, state, chooseAction));
    events.push(...r.events);
    state = r.state;
    if (step > MAX_STEPS) throw new Error('game did not end');
  }
  checker.check(state, true);
  return { state, events };
}

/** The spells of `lore` that the Disciples of Tzeentch (player `player`) cast in the game. */
const castFrom = (events: GameEvent[], lore: string[], player: string): string[] =>
  events.flatMap((e) =>
    e.t === 'cast' && e.success && e.unit.startsWith(`${player}:`) && lore.includes(e.ability)
      ? [e.ability]
      : [],
  );

const GAMES: { lists: [ArmyList, ArmyList]; lore: string[]; player: string; seed: number }[] = [
  { lists: [FATE, SYLVANETH_LORDS_OF_THE_CLAN], lore: LORE_OF_FATE, player: '0', seed: 970 },
  // Seed 971 tries its lore once and fails the roll; 970 and 972 to 975 all cast from it.
  {
    lists: [BLADES_OF_KHORNE_KHORNATE_LEGION, CHANGE],
    lore: LORE_OF_CHANGE,
    player: '1',
    seed: 972,
  },
];

describe('Disciples of Tzeentch lores and manifestations play whole games (DT7)', () => {
  it('the Lore of Change list is legal at 2000 points', () => {
    const check = checkList(CHANGE);
    expect(check.problems).toEqual([]);
    expect(check.legal).toBe(true);
    expect(check.points).toBeLessThanOrEqual(2000);
  });

  GAMES.forEach(({ lists, lore, player, seed }, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(
      `${lists[0].title} against ${lists[1].title}, casting its lore`,
      () => {
        const { state, events } = playToEnd(lists, seed);
        expect(state.status).toBe('ended');
        expect(castFrom(events, lore, player).length).toBeGreaterThan(0);
      },
    );
  });
});
