import { describe, expect, it } from 'vitest';
import { FLESH_EATER_COURTS_ROYAL_HUNT, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { packOrFallback } from '../engine/extensions.js';
import { createEngine, createScenario } from '../engine/index.js';
import { delusionNow } from '../rules/factions/fleshEaterCore.js';
import { EXECUTIONER_ID } from '../rules/factions/fleshEaterHeroes.js';
import { chooseAction } from './baseline.js';
import { FLESH_EATER_NPC } from './fleshEaterNpc.js';

describe('the NPC plays Flesh-eater Courts (FE8)', () => {
  const own = createEngine(
    createScenario([FLESH_EATER_COURTS_ROYAL_HUNT, SYLVANETH_LORDS_OF_THE_CLAN]),
  );

  it('plays a whole game with its abilities and a Delusion every turn', () => {
    const used = new Set<string>();
    const believed: boolean[] = [];
    let s = own.newGame(1);
    let turn = '';
    for (let i = 0; i < 5000; i++) {
      const d = own.decision(s);
      if (!d) break;
      const hook = d.player === 0 ? FLESH_EATER_NPC.chooseAction(own, s, 0) : null;
      if (hook?.t === 'ability') {
        used.add(hook.abilityId);
        // The Decapitator never takes the head of a Hero for it.
        if (hook.abilityId === EXECUTIONER_ID) {
          expect(s.units[hook.target!]!.models.length).toBeGreaterThanOrEqual(5);
        }
      }
      if (d.kind === 'main' && `${s.round}:${s.active}` !== turn) {
        turn = `${s.round}:${s.active}`;
        believed.push(delusionNow(s, 0) !== undefined);
      }
      s = own.apply(s, packOrFallback(own, s, chooseAction)).state;
    }
    expect(s.winner ?? 'none').not.toBe('none');
    expect(believed.length).toBeGreaterThanOrEqual(5);
    expect(believed.every(Boolean)).toBe(true);
    expect(used.size).toBeGreaterThanOrEqual(5);
  }, 60_000);

  it('sends a horde to patrol the borders with the Gorewarden, and brings it on', () => {
    let s = own.newGame(1, { deploy: true });
    const gorewarden = Object.values(s.units).find((u) => u.name === 'Abhorrant Gorewarden')!.id;
    for (let i = 0; i < 3000 && s.round < 5; i++) {
      if (!own.decision(s)) break;
      s = own.apply(s, packOrFallback(own, s, chooseAction)).state;
      if (s.round === 1 && s.stack.length === 0) {
        const away = Object.values(s.units).filter((u) => u.owner === 0 && u.status === 'reserve');
        expect(away.map((u) => u.id)).toContain(gorewarden);
        expect(away.map((u) => u.models.length).sort((a, b) => a - b)).toEqual([1, 40]);
      }
    }
    expect(Object.values(s.units).filter((u) => u.owner === 0 && u.status === 'reserve')).toEqual(
      [],
    );
  }, 60_000);
});
