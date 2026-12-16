/**
 * R12: the NPC uses Scry the Stars and Coatl Familiar only when they help its plan (I108), judged
 * by cheap distance and dice checks. Star-venom, Celestial Conduit and the Asterism went with the
 * old battletome (D1a).
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { SCRY_THE_STARS_ID } from '../engine/abilities/seraphon.js';
import { scryCandidates } from '../engine/seraphonActive.js';
import { chooseAction } from './baseline.js';
import { npcCoatlHelps, npcScryPicks, npcScryWorthUsing } from './seraphon.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const ASTROLITH = '0:4';
const WARRIORS = '0:5';
const STARSEER = '0:6';
const DRYADS = '1:6';

function arena(at: Record<string, [number, number]>, phase: GameState['phase']): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  s.active = 0;
  s.phase = phase;
  s.stack = [];
  s.round = 2;
  // Scry the Stars picks up to one unit per asterism witnessed (I266): the tests record one
  // (the arena has no Lord Kroak, whose Astral Meditations would count as one more).
  s.players[0].ext = { seraphon: { asterisms: ['Eye of Tepok'] } };
  return s;
}

describe('Scry the Stars (NPC)', () => {
  it('is used when a unit it can ward has an enemy within reach, not otherwise', () => {
    const near = arena({ [STARSEER]: [30, 20], [WARRIORS]: [30, 26], [DRYADS]: [30, 36] }, 'hero');
    const cands = scryCandidates(scenario, near, near.units[STARSEER]!);
    expect(npcScryWorthUsing(scenario, near, 0, cands)).toBe(true);
    // The 2026 Scry the Stars rolls no dice (I266): round 1 is no reason to wait.
    near.round = 1;
    expect(npcScryWorthUsing(scenario, near, 0, cands)).toBe(true);
    const far = arena({ [STARSEER]: [10, 10], [WARRIORS]: [10, 14], [DRYADS]: [55, 40] }, 'hero');
    expect(
      npcScryWorthUsing(scenario, far, 0, scryCandidates(scenario, far, far.units[STARSEER]!)),
    ).toBe(false);
    // The decision itself: no Scry while nothing is threatened.
    expect(chooseAction(engine, far)).not.toMatchObject({ abilityId: SCRY_THE_STARS_ID });
    near.round = 2;
    expect(chooseAction(engine, near)).toMatchObject({ abilityId: SCRY_THE_STARS_ID });
  });

  it('wards the exposed units first, the most valuable first', () => {
    const s = arena(
      { [STARSEER]: [30, 20], [WARRIORS]: [30, 26], [ASTROLITH]: [30, 14], [DRYADS]: [30, 36] },
      'hero',
    );
    const picks = npcScryPicks(scenario, s, 0, [STARSEER, WARRIORS, ASTROLITH], 2);
    expect(picks).toHaveLength(2);
    // The Warriors stand 4" from the Dryads, the others are not within 14" of them.
    expect(picks[0]).toBe(WARRIORS);
  });
});

describe('NPC: Coatl Familiar (R18, I290)', () => {
  const spell = (value: number) => ({ kind: 'spell' as const, value, ritualPoints: 0 });
  const prayer = (value: number, ritualPoints = 0) => ({
    kind: 'prayer' as const,
    value,
    ritualPoints,
  });

  it('sets a spell to 7 only when 7 is enough and 2D6 is uncertain', () => {
    expect(npcCoatlHelps(spell(5))).toBe(false); // 83% already
    expect(npcCoatlHelps(spell(6))).toBe(true); // 72% -> sure
    expect(npcCoatlHelps(spell(7))).toBe(true); // 58% -> sure
    expect(npcCoatlHelps(spell(8))).toBe(false); // 7 is not enough
  });

  it('sets a prayer to 7 only when the dice and ritual points would likely fall short', () => {
    expect(npcCoatlHelps(prayer(4))).toBe(false); // 4+: 50%
    expect(npcCoatlHelps(prayer(6))).toBe(true); // 6+: 17% -> sure
    expect(npcCoatlHelps(prayer(6, 2))).toBe(false); // 4+ with 2 points: 50%
    expect(npcCoatlHelps(prayer(8))).toBe(false); // 7 is not enough
  });
});
