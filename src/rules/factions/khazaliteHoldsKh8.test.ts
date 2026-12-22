import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { addEffect } from '../../engine/abilities/effects.js';
import { packNpcAction } from '../../engine/extensions.js';
import { currentPlacement, unitDistance } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { GameState } from '../../engine/types.js';
import { khazaliteKit } from './khazaliteHolds.fixtures.js';
import {
  FURY_OF_GRIMNIR_ID,
  giveMark,
  GRIMNIRS_WRATH_ID,
  GROMBRINDAL_ID,
  HIGH_COUNCIL_ID,
  HIGH_KYNGS_IRE_ID,
  HONOUR_VALAYA_ID,
  INGHILDE_ID,
  LET_IT_BE_KNOWN_ID,
  RUNE_OF_MIGHT_ID,
  RUNE_OF_WARDING_ID,
  STAND_FIRM_ID,
  TO_GRIMNIR_ID,
  TO_VALAYA_ID,
} from './khazaliteHolds.js';
import {
  KHAZALITE_HOLDS_NPC,
  LEFT_ALONE,
  npcMarkOrder,
  npcRuneWorth,
  npcVowWorth,
} from './khazaliteNpc.js';

const kit = khazaliteKit(
  [
    { name: 'High Kyng Valankrom', regiment: 0, general: true },
    { name: 'Clanshields', regiment: 0 },
    { name: 'Stonebreaker Mortar', regiment: 0 },
    { name: 'Runewright', regiment: 1 },
    { name: 'Auric Runesmiter', regiment: 1 },
    { name: 'Vulkite Berzerkers with Fyresteel Weapons', regiment: 1 },
    { name: 'Hearthguard Berzerkers', regiment: 2 },
  ],
  { prayerLore: 'Ancestor God Recitations', manifestationLore: 'Primal Energy' },
);
const { scenario, engine } = kit;
const KYNG = '0:0';
const SHIELDS = '0:1';
const MORTAR = '0:2';
const WRIGHT = '0:3';
const SMITER = '0:4';
const VULKITES = '0:5';
const HEARTHGUARD = '0:6';
const DRYCHA = '1:3';
const DRYADS = '1:6';
const ALL = [KYNG, SHIELDS, WRIGHT, SMITER, VULKITES, DRYCHA, DRYADS];

const npc = (s: GameState) => KHAZALITE_HOLDS_NPC.chooseAction(engine, s, 0);
/** The army spread along the left edge, both enemy units far off. */
const apart = (ids: string[], phase: GameState['phase'] = 'hero', player: 0 | 1 = 0) => {
  const s = kit.fresh(ids, phase, player);
  ids.forEach((id, i) =>
    placeUnit(scenario, s, id, id.startsWith('0') ? 6 : 54, id.startsWith('0') ? 4 + 6 * i : 4 * i),
  );
  return s;
};
/** Everything the NPC does on its own until its hook has nothing left, as ability ids. */
const plays = (start: GameState): string[] => {
  let s = start;
  const out: string[] = [];
  for (let i = 0; i < 60; i++) {
    const d = engine.decision(s);
    if (!d || d.player !== 0) break;
    const packed = packNpcAction(engine, s);
    if (!packed && s.stack.length === 0) break;
    if (packed?.t === 'ability') out.push(packed.abilityId);
    s = engine.apply(s, packed ?? engine.defaultAction(s)).state;
  }
  return out;
};

describe('KH8: the NPC plays Khazalite Holds', () => {
  it('answers only for a Khazalite Holds army', () => {
    const s = apart(ALL, 'hero', 1);
    s.stack = [];
    expect(engine.decision(s)?.player).toBe(1);
    expect(packNpcAction(engine, s)).toBeNull();
  });

  it('says the vow that does something: Valaya in a fight, Grimnir near one, Stand Firm! on defence', () => {
    const quiet = apart(ALL);
    for (const id of [HONOUR_VALAYA_ID, GRIMNIRS_WRATH_ID, STAND_FIRM_ID, INGHILDE_ID]) {
      expect(npcVowWorth(scenario, quiet, 0, id)).toBe(false);
    }
    expect(npcVowWorth(scenario, quiet, 0, GROMBRINDAL_ID)).toBe(true);

    const close = apart(ALL);
    kit.near(close, SHIELDS, DRYADS, 9);
    expect(npcVowWorth(scenario, close, 0, GRIMNIRS_WRATH_ID)).toBe(true);
    expect(npcVowWorth(scenario, close, 0, STAND_FIRM_ID)).toBe(false);
    close.active = 1;
    expect(npcVowWorth(scenario, close, 0, STAND_FIRM_ID)).toBe(true);
    expect(npcVowWorth(scenario, close, 0, GROMBRINDAL_ID)).toBe(false);

    const fight = apart(ALL);
    kit.near(fight, SHIELDS, DRYADS, 1);
    expect(npcVowWorth(scenario, fight, 0, HONOUR_VALAYA_ID)).toBe(false);
    kit.near(fight, VULKITES, DRYCHA, 1, 20, 36);
    expect(npcVowWorth(scenario, fight, 0, HONOUR_VALAYA_ID)).toBe(true);
  });

  it('says one vow a round, and never one it has said before', () => {
    const vows = [HONOUR_VALAYA_ID, GRIMNIRS_WRATH_ID, STAND_FIRM_ID, GROMBRINDAL_ID, INGHILDE_ID];
    const s = apart(ALL);
    kit.near(s, SHIELDS, DRYADS, 1);
    kit.near(s, VULKITES, DRYCHA, 1, 20, 36);
    expect(plays(s).filter((id) => vows.includes(id))).toEqual([HONOUR_VALAYA_ID]);
    // Next round We Honour Valaya! is spent.
    const next = structuredClone(s);
    kit.use(next, KYNG, HONOUR_VALAYA_ID);
    next.stack = [];
    next.round += 1;
    expect(plays(next).filter((id) => vows.includes(id))).toEqual([GRIMNIRS_WRATH_ID]);
  });

  it('gives grudge marks first to a unit without one whose warscroll uses them', () => {
    const s = apart(ALL);
    const order = () =>
      npcMarkOrder(
        scenario,
        s,
        [KYNG, WRIGHT, VULKITES].map((id) => s.units[id]!),
      ).map((u) => u.id);
    expect(order()[0]).toBe(VULKITES);
    giveMark(kit.ctx(s), s.units[VULKITES]!, 'test');
    expect(order()[2]).toBe(VULKITES);
    expect(plays(apart(ALL))).toContain(LET_IT_BE_KNOWN_ID);
  });

  it("holds a war council before its casters' spells and prayers", () => {
    const s = apart(ALL);
    kit.near(s, SHIELDS, DRYADS, 9);
    placeUnit(scenario, s, WRIGHT, 16, 22);
    placeUnit(scenario, s, KYNG, 12, 27);
    const played = plays(s);
    expect(played.indexOf(HIGH_COUNCIL_ID)).toBeGreaterThanOrEqual(0);
    expect(played.indexOf(HIGH_COUNCIL_ID)).toBeLessThan(played.indexOf(RUNE_OF_MIGHT_ID));
  });

  it('casts the rune that does something where its caster stands', () => {
    const far = apart(ALL);
    const worth = (s: GameState, id: string) => npcRuneWorth(scenario, s, s.units[WRIGHT]!, id);
    expect(worth(far, RUNE_OF_MIGHT_ID)).toBe(false);
    expect(worth(far, RUNE_OF_WARDING_ID)).toBe(false);
    const s = apart(ALL);
    kit.near(s, SHIELDS, DRYADS, 8);
    placeUnit(scenario, s, WRIGHT, 16, 22);
    expect(worth(s, RUNE_OF_MIGHT_ID)).toBe(true);
    expect(plays(s)).toContain(RUNE_OF_MIGHT_ID);
  });

  it('chants on the enemy in reach worth the most, else on a friend about to fight', () => {
    const s = apart([SMITER, SHIELDS, DRYCHA, DRYADS]);
    kit.near(s, SMITER, DRYADS, 8);
    placeUnit(scenario, s, DRYCHA, 20, 32);
    const prayer = plays(s).find((id) => [TO_GRIMNIR_ID, TO_VALAYA_ID].includes(id));
    expect(prayer).toBe(TO_GRIMNIR_ID);
    // Nobody in reach of either prayer: neither is chanted.
    const far = plays(apart([SMITER, SHIELDS, DRYADS]));
    expect(far).not.toContain(TO_GRIMNIR_ID);
    expect(far).not.toContain(TO_VALAYA_ID);
  });

  it('moves toward the closest enemy with Fury of Grimnir in the enemy movement phase', () => {
    const s = kit.fresh([HEARTHGUARD, DRYADS], 'movement', 1);
    kit.near(s, HEARTHGUARD, DRYADS, 8);
    giveMark(kit.ctx(s), s.units[HEARTHGUARD]!, 'test');
    kit.use(s, HEARTHGUARD, FURY_OF_GRIMNIR_ID, undefined, [4]);
    const before = currentPlacement(s.units[HEARTHGUARD]!);
    const move = npc(s);
    expect(move?.t).toBe('place');
    const after = engine.apply(s, move!).state;
    expect(currentPlacement(after.units[HEARTHGUARD]!)).not.toEqual(before);
    expect(unitDistance(scenario, after.units[HEARTHGUARD]!, after.units[DRYADS]!)).toBeLessThan(6);
  });

  it('shoots without All-out Attack when its unit cannot use commands', () => {
    const s = kit.fresh([MORTAR, DRYADS], 'shooting');
    kit.near(s, MORTAR, DRYADS, 14);
    expect(chooseAction(engine, s)).toMatchObject({ t: 'shoot', allOutAttack: true });
    addEffect(s, {
      id: `${HIGH_KYNGS_IRE_ID}:rejected`,
      name: 'test',
      owner: 1,
      sourceUnit: DRYADS,
      targetUnit: MORTAR,
      expires: 'turn',
    });
    const shot = chooseAction(engine, s);
    expect(shot).toMatchObject({ t: 'shoot', unit: MORTAR });
    expect(shot).not.toHaveProperty('allOutAttack');
    expect(() => engine.apply(s, shot)).not.toThrow();
  });

  it('leaves the abilities it has no plan for alone', () => {
    const s = apart(ALL);
    kit.near(s, SHIELDS, DRYADS, 1);
    kit.near(s, VULKITES, DRYCHA, 1, 20, 36);
    const played = plays(s);
    for (const id of LEFT_ALONE) expect(played).not.toContain(id);
  });
});
