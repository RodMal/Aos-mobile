/**
 * L3: the NPC can play any legal list, not only the built-in matchup. The baseline plays both
 * sides of other matchups (mirrors, the Kroak list, a list made in the builder), with
 * alternating deployment, every invariant checked, to the end of the game. Shard 1 only.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  BLADES_OF_KHORNE_MURDERHOST,
  DAUGHTERS_OF_KHAINE_FERVENT_RITUALISTS,
  NIGHTHAUNT_DEATH_STALKERS,
  SERAPHON_SUNCLAW_KROAK,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../src/data/lists.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import { checkList } from '../../src/rules/army/legality.js';
import { InvariantChecker } from './invariants.js';

const SHARD = Number((process.env.SIM_SHARD ?? '1/1').split('/')[0]);
const MAX_STEPS = 20_000;

/** A small Sylvaneth list unlike the built-in one: no Alarielle, Kurnoth Hunters, a Treelord. */
const SYLVANETH_GLADE: ArmyList = {
  id: 'test-glade',
  title: 'Sylvaneth – Glade test',
  faction: 'sylvaneth',
  formation: 'Glade Defenders',
  spellLore: 'Lore of the Deepwood',
  tacticCards: ['Smokescreen', 'Blazing Onslaught'],
  units: [
    { name: 'Treelord Ancient', regiment: 0, general: true, enhancements: ['Spellsinger'] },
    { name: 'Kurnoth Hunters with Kurnoth Greatswords', regiment: 0 },
    { name: 'Treelord', regiment: 0 },
    { name: 'Branchwych', regiment: 1 },
    { name: 'Tree-Revenants', regiment: 1, reinforced: true },
  ],
};

const MATCHUPS: [ArmyList, ArmyList][] = [
  [SERAPHON_SUNCLAW_KROAK, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_SUNCLAW_STARHOST, SERAPHON_SUNCLAW_KROAK],
  [SYLVANETH_LORDS_OF_THE_CLAN, SYLVANETH_LORDS_OF_THE_CLAN],
  [SYLVANETH_GLADE, SERAPHON_SUNCLAW_STARHOST],
  // The tournament lists (GH227c).
  [BLADES_OF_KHORNE_MURDERHOST, NIGHTHAUNT_DEATH_STALKERS],
  [DAUGHTERS_OF_KHAINE_FERVENT_RITUALISTS, BLADES_OF_KHORNE_MURDERHOST],
];

describe.runIf(SHARD === 1)('the NPC plays any legal list', () => {
  it('the builder-style test list is legal', () => {
    expect(checkList(SYLVANETH_GLADE).problems).toEqual([]);
  });

  for (const lists of MATCHUPS) {
    it(`${lists[0].title} against ${lists[1].title}`, () => {
      const engine = createEngine(createScenario(lists));
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(7, { deploy: true });
      let turn = '';
      for (let i = 0; engine.decision(state); i++) {
        const now = `${state.round}:${state.turnIndex}`;
        checker.check(state, now !== turn);
        turn = now;
        state = engine.apply(state, chooseAction(engine, state)).state;
        if (i > MAX_STEPS) throw new Error('game did not end');
      }
      checker.check(state, true);
      expect(state.status).toBe('ended');
      expect(state.winner).not.toBeNull();
    });
  }
});
