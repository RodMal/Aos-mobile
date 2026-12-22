import { describe, expect, it } from 'vitest';
import { battlefieldFor, BATTLEPLAN_IDS } from '../../data/battlefield.js';
import { battleplanRules } from '../../rules/battleplans/index.js';
import { currentBattleplan, engine, playLists, DEFAULT_LISTS } from '../../game.js';
import { battleplanNow, BATTLEPLAN_TEXT, OBJECTIVE_KINDS } from './battleplanText.js';

describe('the battleplan rules shown in the app (issue 225)', () => {
  it('covers every battleplan, and names every objective type on its map', () => {
    for (const id of BATTLEPLAN_IDS) {
      expect(BATTLEPLAN_TEXT[id].scoring.length, id).toBeGreaterThanOrEqual(3);
      expect(BATTLEPLAN_TEXT[id].twists.length, id).toBeGreaterThanOrEqual(1);
      for (const o of battlefieldFor(id).objectives)
        expect(OBJECTIVE_KINDS[o.kind], id).toBeTruthy();
    }
  });

  it('says what the scoring rules give a player who controls everything', () => {
    const before = currentBattleplan();
    for (const id of BATTLEPLAN_IDS) {
      const e = playLists(DEFAULT_LISTS, id);
      const s = structuredClone(e.newGame(1));
      for (const o of s.objectives) o.controller = 0;
      const lines = battleplanRules(id).endOfTurnScore(s, 0, e.scenario);
      // Every VP amount the rules give appears on a line of the text.
      for (const line of lines) {
        expect(
          BATTLEPLAN_TEXT[id].scoring.some((t) => t.includes(`${line.vp} VP`)),
          `${id}: ${line.vp} VP, ${line.reason}`,
        ).toBe(true);
      }
    }
    playLists(DEFAULT_LISTS, before);
  });

  it('shows what the twist has done so far', () => {
    const s = structuredClone(engine.newGame(1));
    const now = (id: (typeof BATTLEPLAN_IDS)[number], x: Partial<typeof s>) =>
      battleplanNow(
        id,
        { ...s, ...x },
        (t) => `terrain ${t}`,
        (o) => `objective ${o}`,
      );
    expect(now('into-the-fire', {})).toEqual([]);
    expect(now('whats-yours-is-ours', { round: 1 })[0]).toContain('Golden Lions');
    expect(now('whats-yours-is-ours', { round: 2 })[0]).toContain('Sun Seekers');
    expect(now('warped-ruins', { flamingTerrain: ['a'] })).toEqual(['Flaming terrain: terrain a']);
    expect(now('escape-from-the-coast', { removedObjectives: ['h'] })).toEqual([
      'Removed objectives: objective h',
    ]);
  });
});
