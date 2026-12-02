import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { cloneState } from '../../engine/engine.js';
import { destroyUnit } from '../../engine/damage.js';
import { createEngine, createScenario, unitsOf } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { startGame } from '../../engine/test-helpers.js';
import { attackModifiers } from '../core/modifiers.js';
import { EMBERSTONE_CACHE_ID, EMBERSTONE_WEAPONS_ID } from './bloodstainedCoasts.js';
import { battlefieldForPlan, battleplanRules } from './index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('bloodstained-coasts'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('bloodstained-coasts');

describe('Bloodstained Coasts battleplan (GHB 2026-27 section 2)', () => {
  it('Emberstone Cache: unavailable in round 1, once per turn in round 2+ hero phase, cleared on unit death', () => {
    const s1 = cloneState(startGame(engine, 1));
    const dryads = unitsOf(s1, 0).find((u) => u.name === 'Dryads')!;
    const obj0 = scenario.battlefield.objectives[0]!;
    dryads.models[0]!.x = obj0.x;
    dryads.models[0]!.y = obj0.y;
    s1.objectives[0]!.controller = 0;

    // Round 1: not offered.
    expect(s1.round).toBe(1);
    expect(
      engine
        .unitOptions(s1, dryads.id)
        .some((o) => o.t === 'ability' && o.abilityId === EMBERSTONE_CACHE_ID),
    ).toBe(false);

    // Round 2: offered in own hero phase when contesting a controlled objective.
    const s2 = cloneState(s1);
    s2.round = 2;
    s2.phase = 'hero';
    s2.active = 0;
    expect(
      engine
        .unitOptions(s2, dryads.id)
        .some((o) => o.t === 'ability' && o.abilityId === EMBERSTONE_CACHE_ID),
    ).toBe(true);

    // Activate: gains 1 sliver and uses the once-per-turn army slot.
    const after = engine.apply(s2, {
      t: 'ability',
      unit: dryads.id,
      abilityId: EMBERSTONE_CACHE_ID,
    }).state;
    expect(after.emberstoneSlivers?.[dryads.id]).toBe(1);
    expect(
      engine
        .unitOptions(after, dryads.id)
        .some((o) => o.t === 'ability' && o.abilityId === EMBERSTONE_CACHE_ID),
    ).toBe(false);

    // Cannot be used again in the same turn.
    expect(() =>
      engine.apply(after, { t: 'ability', unit: dryads.id, abilityId: EMBERSTONE_CACHE_ID }),
    ).toThrow();

    // Slivers are cleared when the unit dies.
    const killed = cloneState(after);
    destroyUnit(
      { scenario, s: killed, events: [], rng: new RngCursor(killed.rng) },
      killed.units[dryads.id]!,
      'test',
    );
    expect(killed.emberstoneSlivers?.[dryads.id]).toBeUndefined();
  });

  it('Emberstone-Augmented Weapons (underdog branch): grants +1 hit or +1 wound to shooting & fight, clears target slivers only', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.phase = 'combat';
    s.active = 0;
    s.fightPicker = 0;
    // Player 0 is the underdog (0 VP vs 6 VP).
    s.players[0].vp = 0;
    s.players[1].vp = 6;

    const durthu = unitsOf(s, 0).find((u) => u.name === 'Spirit of Durthu')!;
    const dryads = unitsOf(s, 0).find((u) => u.name === 'Dryads')!;
    const warriors = unitsOf(s, 1).find((u) => u.name === 'Saurus Warriors')!;
    durthu.charged = true;
    // Put Durthu in combat with Saurus Warriors so decision is fightPick for player 0.
    durthu.models[0]!.x = 30;
    durthu.models[0]!.y = 22;
    warriors.models[0]!.x = 32;
    warriors.models[0]!.y = 22;
    s.emberstoneSlivers = { [durthu.id]: 2, [dryads.id]: 1 };

    const opts = engine.unitOptions(s, durthu.id);
    expect(
      opts.some(
        (o) => o.t === 'ability' && o.abilityId === EMBERSTONE_WEAPONS_ID && o.choice === 'hit',
      ),
    ).toBe(true);
    expect(
      opts.some(
        (o) => o.t === 'ability' && o.abilityId === EMBERSTONE_WEAPONS_ID && o.choice === 'wound',
      ),
    ).toBe(true);

    // NPC chooses +1 to hit whenever legal.
    expect(chooseAction(engine, s)).toEqual({
      t: 'ability',
      unit: durthu.id,
      abilityId: EMBERSTONE_WEAPONS_ID,
      choice: 'hit',
    });

    // Apply +1 to wound and verify underdog clean-up clears target only.
    const after = engine.apply(s, {
      t: 'ability',
      unit: durthu.id,
      abilityId: EMBERSTONE_WEAPONS_ID,
      choice: 'wound',
    }).state;
    expect(after.emberstoneSlivers?.[durthu.id]).toBeUndefined();
    expect(after.emberstoneSlivers?.[dryads.id]).toBe(1);

    // Applies to both fight and shoot modes ("combat attacks").
    const melee = profileOf(scenario, durthu).weapons.find((w) => w.kind === 'melee')!;
    const ranged = profileOf(scenario, durthu).weapons.find((w) => w.kind === 'ranged') ?? melee;
    const fightMods = attackModifiers(scenario, after, {
      attacker: after.units[durthu.id]!,
      target: after.units[warriors.id]!,
      weapon: melee,
      mode: 'fight',
    });
    const shootMods = attackModifiers(scenario, after, {
      attacker: after.units[durthu.id]!,
      target: after.units[warriors.id]!,
      weapon: ranged,
      mode: 'shoot',
    });
    expect(
      fightMods.some(
        (m) => m.source === 'Emberstone-Augmented Weapons' && m.stat === 'wound' && m.value === 1,
      ),
    ).toBe(true);
    expect(
      shootMods.some(
        (m) => m.source === 'Emberstone-Augmented Weapons' && m.stat === 'wound' && m.value === 1,
      ),
    ).toBe(true);
  });

  it('Emberstone-Augmented Weapons (non-underdog branch): removes slivers from every friendly unit and supports choice prompt', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.phase = 'shooting';
    s.active = 0;
    // Tied VP -> neither player is the underdog.
    s.players[0].vp = 6;
    s.players[1].vp = 6;

    const durthu = unitsOf(s, 0).find((u) => u.name === 'Spirit of Durthu')!;
    const dryads = unitsOf(s, 0).find((u) => u.name === 'Dryads')!;
    const warriors = unitsOf(s, 1).find((u) => u.name === 'Saurus Warriors')!;
    durthu.charged = true;
    s.emberstoneSlivers = { [durthu.id]: 1, [dryads.id]: 2, [warriors.id]: 1 };

    // Calling without choice pushes a battleplanChoice prompt; answering with 'hit' applies +1 to hit.
    const asked = engine.apply(s, {
      t: 'ability',
      unit: durthu.id,
      abilityId: EMBERSTONE_WEAPONS_ID,
    }).state;
    expect(engine.decision(asked)).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: 'emberstone-weapons',
    });

    const after = engine.apply(asked, { t: 'choose', value: 'hit' }).state;
    // Non-underdog: every friendly unit loses all slivers, enemy keeps theirs.
    expect(after.emberstoneSlivers?.[durthu.id]).toBeUndefined();
    expect(after.emberstoneSlivers?.[dryads.id]).toBeUndefined();
    expect(after.emberstoneSlivers?.[warriors.id]).toBe(1);

    const melee = profileOf(scenario, durthu).weapons.find((w) => w.kind === 'melee')!;
    const mods = attackModifiers(scenario, after, {
      attacker: after.units[durthu.id]!,
      target: after.units[warriors.id]!,
      weapon: melee,
      mode: 'fight',
    });
    expect(
      mods.some(
        (m) => m.source === 'Emberstone-Augmented Weapons' && m.stat === 'hit' && m.value === 1,
      ),
    ).toBe(true);
  });

  it('scoring: 3 VP for 1+ objective and 3 VP more for 2+ objectives', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 1;
    for (const o of s.objectives) o.controller = null;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    // 1 held, tied 1-1 -> only the 1+ line (3 VP).
    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
    ]);

    // 2 held, tied 2-2 -> 1+ and 2+ lines (6 VP).
    s.objectives[2]!.controller = 0;
    s.objectives[3]!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled 2 or more objectives (2 held)' },
    ]);
  });

  it('scoring: round 1 vs round 2+ 4 VP rule (more objectives in round 1; flipped opponent objective in round 2+)', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;

    // Round 1: player 0 holds 1, opponent holds 0 -> scores 4 VP for more objectives even if none flipped.
    s.round = 1;
    s.objectives[0]!.controller = 0;
    s.turnStartObjectives = Object.fromEntries(s.objectives.map((o) => [o.id, null]));
    const r1 = bp.endOfTurnScore(s, 0, scenario);
    expect(r1).toContainEqual({
      vp: 4,
      reason: 'Controlled more objectives than the opponent (1 to 0)',
    });

    // Round 2: holding more objectives than opponent does NOT score the 4 VP line without a flip.
    s.round = 2;
    const r2NoFlip = bp.endOfTurnScore(s, 0, scenario);
    expect(r2NoFlip.some((l) => l.vp === 4)).toBe(false);

    // Round 2: holding an objective the opponent controlled at turn start DOES score 4 VP (even if behind overall).
    s.turnStartObjectives = {
      ...s.turnStartObjectives,
      [s.objectives[0]!.id]: 1,
    };
    s.objectives[1]!.controller = 1;
    s.objectives[2]!.controller = 1;
    const r2Flip = bp.endOfTurnScore(s, 0, scenario);
    expect(r2Flip).toContainEqual({
      vp: 4,
      reason: 'Controlled an objective the opponent controlled at the start of the turn',
    });

    // Round 1 does NOT award the flip bonus when tied in total objectives.
    s.round = 1;
    s.objectives[2]!.controller = null; // 1-1 tie
    const r1TieWithFlip = bp.endOfTurnScore(s, 0, scenario);
    expect(r1TieWithFlip.some((l) => l.vp === 4)).toBe(false);
  });
});
