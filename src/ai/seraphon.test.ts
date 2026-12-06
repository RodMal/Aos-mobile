/**
 * R12: the NPC uses Scry the Stars only when it helps its plan (I108), judged by cheap distance
 * checks. (Star-venom and Celestial Conduit are gone from the data since D1.)
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { SCRY_THE_STARS_ID } from '../engine/abilities/seraphon.js';
import { scryCandidates } from '../engine/seraphonActive.js';
import { chooseAction } from './baseline.js';
import { npcCoatlHelps, npcScryPicks, npcScryWorthUsing, seraphonAsterism } from './seraphon.js';
import { JAWS_OF_ITZL_ID } from '../rules/factions/seraphon.js';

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
  return s;
}

describe('Scry the Stars (NPC)', () => {
  it('is used from round 2 when a unit it can ward has an enemy within reach, not otherwise', () => {
    const near = arena({ [STARSEER]: [30, 20], [WARRIORS]: [30, 26], [DRYADS]: [30, 36] }, 'hero');
    // Scry the Stars needs a witnessed asterism (D1).
    near.asterisms = { 0: { picked: [], prophesied: [JAWS_OF_ITZL_ID], askedRound: 1 } };
    const cands = scryCandidates(scenario, near, near.units[STARSEER]!);
    expect(npcScryWorthUsing(scenario, near, 0, cands)).toBe(true);
    near.round = 1;
    expect(npcScryWorthUsing(scenario, near, 0, cands)).toBe(false);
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

describe('NPC: Coatl Familiar (R18, D1)', () => {
  it('is used only when its fixed 7 passes and the 2D6 roll would often fail', () => {
    expect(npcCoatlHelps(6)).toBe(false); // 72% already
    expect(npcCoatlHelps(7)).toBe(true); // 58% -> sure
    expect(npcCoatlHelps(7, 2)).toBe(false); // Kroak's +2: 83% already
    expect(npcCoatlHelps(8)).toBe(false); // a 7 fails
  });
});

describe('The asterism (D1)', () => {
  it('Will of the Old Ones witnesses the first asterism in the rules order', () => {
    const s = arena({}, 'hero');
    s.asterisms = undefined;
    expect(seraphonAsterism(scenario, s, 0, 'great')).toEqual({ key: null, id: JAWS_OF_ITZL_ID });
  });
});
