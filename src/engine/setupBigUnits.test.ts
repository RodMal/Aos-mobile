/** Three units of forty (the Flesh-eater Courts list) fit on every battleplan, on both sides (FE3). */
import { describe, expect, it } from 'vitest';
import { BATTLEPLANS, battlefieldFor } from '../data/battlefield.js';
import { FLESH_EATER_COURTS_ROYAL_HUNT, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario } from './index.js';

describe('quick set-up of very big units', () => {
  it.each(BATTLEPLANS.map((b) => b.id))('%s', (id) => {
    const lists = [FLESH_EATER_COURTS_ROYAL_HUNT, SYLVANETH_LORDS_OF_THE_CLAN] as const;
    for (const side of [0, 1] as const) {
      const pair = side === 0 ? lists : ([lists[1], lists[0]] as const);
      const engine = createEngine(createScenario([...pair], { battlefield: battlefieldFor(id) }));
      const ghouls = Object.values(engine.newGame(1).units).filter(
        (u) => u.owner === side && u.name.startsWith('Crypt Ghouls'),
      );
      expect(ghouls.map((u) => u.models.length)).toEqual([40, 40, 40]);
    }
  });
});
