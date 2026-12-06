import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { editable, startGame } from '../../engine/test-helpers.js';
import {
  ASTERISMS,
  COILS_OF_SOTEK_ID,
  EYE_OF_TEPOK_ID,
  INTERPRET_GREAT_PLAN_ID,
  JAWS_OF_ITZL_ID,
  RAYS_OF_CHOTEC_ID,
  WILL_OF_THE_OLD_ONES_ID,
  isCoreSeraphonArmy,
  witnessedCount,
} from './seraphon.js';

// Sylvaneth is player 0, Seraphon player 1.
const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const KROAK = '1:0';

/** The game at its first main decision, with `ids` witnessed by the Seraphon player. */
function game(ids: string[] = []): GameState {
  const s = editable(startGame(engine, 1));
  s.asterisms = { 1: { picked: [], prophesied: [...ids], askedRound: 1 } };
  return s;
}

describe('Will of the Old Ones (6498-b246-9217-a3f8)', () => {
  it('is on the Seraphon battle traits and asks the Seraphon player before round 1 starts', () => {
    const traits = scenario.armies[1].battleTraits.map((a) => a.id);
    expect(traits).toContain(WILL_OF_THE_OLD_ONES_ID);
    expect(traits).toContain(INTERPRET_GREAT_PLAN_ID);
    expect(ASTERISMS.map((a) => a.id).sort()).toEqual(
      [COILS_OF_SOTEK_ID, RAYS_OF_CHOTEC_ID, JAWS_OF_ITZL_ID, EYE_OF_TEPOK_ID].sort(),
    );
    let s = engine.newGame(1);
    // Alarielle's Seasons Of War come first; then Will of the Old Ones.
    s = engine.apply(s, engine.defaultAction(s)).state;
    const d = engine.decision(s)!;
    expect(d).toMatchObject({ kind: 'asterism', player: 1, stage: 'great' });
    if (d.kind !== 'asterism') return;
    expect(d.options.map((o) => o.id)).toEqual(ASTERISMS.map((a) => a.id));
    expect(d.keys).toEqual([]);
    const next = engine.apply(s, { t: 'choose', value: EYE_OF_TEPOK_ID }).state;
    expect(next.asterisms?.[1]).toMatchObject({ picked: [], prophesied: [EYE_OF_TEPOK_ID] });
    // Once per battle: it is not asked again.
    expect(engine.decision(next)?.kind).not.toBe('asterism');
  });

  it('only accepts an asterism', () => {
    let s = engine.newGame(1);
    s = engine.apply(s, engine.defaultAction(s)).state;
    expect(() => engine.apply(s, { t: 'choose', value: 'first' })).toThrow(/Asterism/i);
    expect(() => engine.apply(s, { t: 'fight', unit: KROAK })).toThrow();
  });

  it('the NPC picks one deterministically (Jaws of Itzl first)', () => {
    let s = engine.newGame(1);
    s = engine.apply(s, engine.defaultAction(s)).state;
    expect(chooseAction(engine, s)).toEqual({ t: 'choose', value: JAWS_OF_ITZL_ID });
    expect(chooseAction(engine, s)).toEqual(chooseAction(engine, s));
  });

  it('witnesses nothing for an army without it (Sylvaneth is never asked)', () => {
    const s = engine.newGame(1);
    expect(s.asterisms?.[0]).toBeUndefined();
    expect(isCoreSeraphonArmy(scenario, 0)).toBe(false);
    expect(isCoreSeraphonArmy(scenario, 1)).toBe(true);
  });

  it('is never asked after round 1 (Heed the Stars is not in the app)', () => {
    const s = game([JAWS_OF_ITZL_ID]);
    s.round = 2;
    s.asterisms = undefined;
    expect(engine.decision(s)?.kind).not.toBe('asterism');
  });
});

describe('Astral Meditations (f5aa-7210-8d78-21d1)', () => {
  it('Lord Kroak on the battlefield counts as 1 more witnessed asterism', () => {
    const s = game([JAWS_OF_ITZL_ID]);
    expect(witnessedCount(scenario, s, 1)).toBe(2);
    s.units[KROAK]!.status = 'destroyed';
    expect(witnessedCount(scenario, s, 1)).toBe(1);
    expect(witnessedCount(scenario, s, 0)).toBe(0);
  });
});
