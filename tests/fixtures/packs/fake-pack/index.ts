/**
 * A fake faction pack for the P1 tests: made-up "Testlings" with obviously fake names and text.
 * It exercises every part of the contract in `src/packs/types.ts`: faction data, a registered
 * ability, extension state and hooks, a built-in list and an NPC hook. Never shipped: the app
 * loads it only when `AOS_PACKS_DIR=tests/fixtures/packs` (see `docs/PRIVATE-PACKS.md`).
 */
import type { AbilityDefinition } from '../../../../src/engine/abilities/types.js';
import { armyPackState, pushPackChoice, unitPackState } from '../../../../src/engine/extensions.js';
import type { FactionPack } from '../../../../src/packs/types.js';
import faction from './faction.json';

export const FAKE_PACK_ID = 'fake-pack';

/** Placeholder Bravado: the Grand Testmaster has a 5+ ward. */
const bravado: AbilityDefinition = {
  id: 'fake-pack:bravado',
  name: 'Placeholder Bravado',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ ward: 5 }),
};

const pack: FactionPack = {
  id: FAKE_PACK_ID,
  version: 1,
  label: 'Testlings (fake test pack)',
  faction,
  abilities: [bravado],
  extension: {
    // Tally of Pretend: the army counts its own turns; each of its units gets a token at the end
    // of every turn.
    initArmy: () => ({ turns: 0 }),
    // Pretend Oath: a question at the start of the game (the generic pack prompt in the UI).
    startOfGame(ctx, player) {
      pushPackChoice(ctx, {
        packId: FAKE_PACK_ID,
        player,
        key: 'oath',
        title: 'Pretend Oath',
        prompt: 'FAKE TEST TEXT: pick an oath for the battle.',
        options: [
          { id: 'left', label: 'Oath of the Left Sock', detail: 'FAKE TEST TEXT: no effect.' },
          { id: 'right', label: 'Oath of the Right Sock', detail: 'FAKE TEST TEXT: no effect.' },
        ],
        min: 1,
        max: 1,
      });
    },
    onChoice(ctx, frame, ids) {
      armyPackState(ctx.s, frame.player, FAKE_PACK_ID)!.oath = ids[0] ?? null;
    },
    startOfTurn(ctx, player) {
      if (ctx.s.active !== player) return;
      const tally = armyPackState(ctx.s, player, FAKE_PACK_ID)!;
      tally.turns = Number(tally.turns) + 1;
      ctx.events.push({ t: 'note', text: `Tally of Pretend: turn ${String(tally.turns)}.` });
    },
    endOfTurn(ctx, player) {
      for (const id of ctx.s.unitOrder) {
        const unit = ctx.s.units[id]!;
        if (unit.owner !== player || unit.status !== 'battlefield') continue;
        const tokens = unitPackState(unit, FAKE_PACK_ID);
        tokens.tokens = Number(tokens.tokens ?? 0) + 1;
      }
    },
  },
  lists: [
    {
      id: 'fake-pack-practice',
      title: 'Testlings: Practice Formation',
      faction: 'testlings',
      formation: 'Practice Formation',
      tacticCards: ['Siege of Ashes', 'Blazing Onslaught'],
      units: [
        { name: 'Grand Testmaster', regiment: 0, general: true },
        { name: 'Dummy Squad', regiment: 0, reinforced: true },
        { name: 'Dummy Squad', regiment: 0 },
      ],
    },
  ],
  npc: {
    // The fake NPC always lets the opponent take the first turn when it wins priority.
    chooseAction(engine, state) {
      return engine.decision(state)?.kind === 'priority' ? { t: 'choose', value: 'second' } : null;
    },
  },
};

export default pack;
