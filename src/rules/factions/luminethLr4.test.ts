import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  abilityWeapon,
  controlScoreBonusOf,
  critOnOf,
  getAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { allocateDamage } from '../../engine/damage.js';
import { createEngine } from '../../engine/index.js';
import { powerThroughTargets } from '../../engine/eligibility.js';
import { drawnFootprints, profileOf, unitDistance, unitFootprints } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import { luminethKit, notes } from './lumineth.fixtures.js';
import * as LR from './lumineth.js';
import {
  depictions,
  LUMINETH_EXTENSION as EXT,
  readState,
  type Rune,
  scriptureText,
  stateOf,
} from './luminethCore.js';

const units = [
  {
    name: 'Vanari Lord Regent',
    regiment: 0,
    general: true,
    enhancements: ['Peerless Swordsman', 'Phoenix Stone'],
  },
  {
    name: 'Scinari Calligrave',
    regiment: 0,
    enhancements: ['Silver Wand', 'Acolyte of the Runes'],
  },
  { name: 'Vanari Bannerblade', regiment: 0, enhancements: ['Scholar of the Sigils', 'Waystone'] },
  { name: 'Scinari Loreseeker', regiment: 1, enhancements: ['Masterful Tactician'] },
  { name: 'Alarith Stonemage', regiment: 1, enhancements: ['Flawless Commander'] },
  { name: 'Scinari Cathallar', regiment: 1, enhancements: ['Dispassionate Soul'] },
  { name: 'Vanari Auralan Wardens', regiment: 2, enhancements: ['Dazzling Phalanx'] },
  { name: 'Vanari Bladelords', regiment: 2, enhancements: ['Patient Strike'] },
  { name: 'Hurakan Windchargers', regiment: 2, enhancements: ['Perfect Footwork'] },
  { name: 'Sevireth, Lord of the Seventh Wind', regiment: 3 },
];
const kitOf = (formation: string) =>
  luminethKit(units, { formation, factionTerrain: 'Shrine Luminor' });
const kit = kitOf('Aelementor Guardians');
const { scenario } = kit;
const [REGENT, CALLIGRAVE, BANNER, SEEKER, STONEMAGE, CATHALLAR, WARDENS, BLADELORDS, RIDERS, SEV] =
  ['0:0', '0:1', '0:2', '0:3', '0:4', '0:5', '0:6', '0:7', '0:8', '0:9'] as const;
const SHRINE = '0:terrain';
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const top = (s: GameState) => s.stack[s.stack.length - 1];
const place = (s: GameState) => top(s) as Place;
const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);
/** This battle round's rune is `rune` on `targets`, with `others` depicted before it. */
const rune = (s: GameState, r: Rune, targets: string[], others: Rune[] = []) => {
  const st = stateOf(s, 0);
  st.scripture = [...others, r];
  st.depicted = { round: s.round, rune: r, targets };
};
const sword = (s: GameState, id: string) => {
  const w = profileOf(scenario, s.units[id]!).weapons.find((x) => x.kind === 'melee')!;
  return { printed: w, now: abilityWeapon(scenario, s, s.units[id]!, w) };
};
const startRound = (s: GameState, dice?: number[]) => {
  const ctx = kit.ctx(s, dice);
  EXT.startOfRound!(ctx, 0);
  return ctx;
};
/** Answers the round's questions up to the one titled `title`. */
const upTo = (s: GameState, title: string) => {
  const ctx = startRound(s);
  for (let q = kit.question(s); q; q = kit.question(s)) {
    if (q.title === title) return { ctx, q };
    kit.answer(ctx, ...(q.min > 0 ? q.defaults! : []));
  }
  throw new Error(`${title} was not asked`);
};

describe('Lumineth battle trait: Depict Rune (LR4)', () => {
  it('registers every trait, formation, enhancement and Shrine ability under its BSData id', () => {
    const f = FACTIONS['lumineth-realm-lords']!;
    const all = [
      ...f.battleTraits,
      ...f.battleFormations.flatMap((x) => x.abilities),
      ...f.enhancements.flatMap((g) => g.options.map((e) => e.ability)),
      ...f.warscrolls.find((w) => w.name === 'Shrine Luminor')!.abilities,
    ];
    expect(all).toHaveLength(21);
    for (const a of all)
      expect([a.name, getAbility(a.id)?.name, getAbility(a.id)?.bsdata]).toEqual([
        a.name,
        a.name,
        true,
      ]);
  });

  it('Depict Rune: a rune each round, and 2 targets for each instance of it', () => {
    const s = kit.fresh([REGENT, WARDENS, BLADELORDS, RIDERS, SEV, DRYADS]);
    s.round = 2;
    stateOf(s, 0).scripture = ['strength'];
    const { ctx, q } = upTo(s, 'Depict Rune');
    expect(q.options.map((o) => o.id)).toEqual(['strength', 'mountain', 'river', 'wind', 'zenith']);
    kit.answer(ctx, 'strength');
    expect(kit.question(s)!.max).toBe(4);
    kit.answer(ctx, WARDENS, SEV);
    expect(readState(s, 0).depicted).toEqual({
      round: 2,
      rune: 'strength',
      targets: [WARDENS, SEV],
    });
    expect(scriptureText(s, 0)).toBe('Strength ×2');
    expect(s.effects!.filter((e) => e.name === 'Rune of Strength')).toHaveLength(2);
    // The next battle round ends it, and the rune stays on the scripture.
    s.round = 3;
    startRound(s);
    expect(s.effects!.some((e) => e.name === 'Rune of Strength')).toBe(false);
    expect(depictions(s, 0, 'strength')).toBe(2);
    expect(grants(s, WARDENS).chargeRollModifier).toBe(0);
  });

  it('Rune of Strength: +1 to runs and charges; River adds +1 to wound, Wind frees a retreat', () => {
    const s = kit.fresh([WARDENS, BLADELORDS, DRYADS], 'combat');
    kit.near(s, WARDENS, DRYADS, 1);
    rune(s, 'strength', [WARDENS]);
    expect(grants(s, WARDENS)).toMatchObject({ runRollModifier: 1, chargeRollModifier: 1 });
    expect(grants(s, BLADELORDS).runRollModifier).toBeUndefined();
    expect(grants(s, WARDENS).retreatAndCharge).toBeUndefined();
    expect(kit.mods(s, WARDENS, DRYADS)).toEqual([]);
    rune(s, 'strength', [WARDENS], ['river', 'wind']);
    expect(kit.mods(s, WARDENS, DRYADS)).toEqual(['wound:Rune of Strength=1']);
    expect(grants(s, WARDENS)).toMatchObject({ retreatAndShoot: true, retreatAndCharge: true });
  });

  it('Rune of the Mountain: Ward (5+); Strength adds Anti-charge, River -1 to be wounded', () => {
    const s = kit.fresh([WARDENS, BLADELORDS, DRYADS], 'combat');
    kit.near(s, BLADELORDS, DRYADS, 1);
    rune(s, 'mountain', [BLADELORDS]);
    expect(grants(s, BLADELORDS).ward).toBe(5);
    expect(sword(s, BLADELORDS).now).toEqual(sword(s, BLADELORDS).printed);
    expect(kit.mods(s, DRYADS, BLADELORDS)).toEqual([]);
    rune(s, 'mountain', [BLADELORDS], ['strength', 'river']);
    expect(sword(s, BLADELORDS).now.abilities).toContainEqual({
      t: 'anti',
      keyword: 'CHARGE',
      rend: 1,
    });
    expect(kit.mods(s, DRYADS, BLADELORDS)).toEqual(['wound:Rune of the Mountain=-1']);
  });

  it('Rune of the River: -2 to charge near a target; Mountain ignores penalties, Wind moves 3"', () => {
    const s = kit.fresh([WARDENS, RIDERS, DRYADS, DURTHU]);
    s.round = 2;
    kit.near(s, WARDENS, DRYADS, 11);
    placeUnit(scenario, s, DURTHU, 50, 40);
    rune(s, 'river', [WARDENS]);
    expect(grants(s, DRYADS).chargeRollModifier).toBe(-2);
    expect(grants(s, DURTHU).chargeRollModifier).toBe(0);
    expect(grants(s, WARDENS).ignoreNegativeCombatHitWound).toBeUndefined();
    rune(s, 'river', [WARDENS], ['mountain']);
    expect(grants(s, WARDENS)).toMatchObject({
      ignoreNegativeCombatHitWound: true,
      ignoreNegativeShootingHitWound: true,
    });
    const st = stateOf(s, 0);
    st.scripture = ['wind'];
    delete st.depicted;
    const { ctx } = upTo(s, 'Depict Rune');
    kit.answer(ctx, 'river');
    expect(place(s)).toMatchObject({ allowance: 3, throughCombat: true, extraMove: true });
    expect(s.stack.map((f) => (f as Place).unit).sort()).toEqual([WARDENS, RIDERS]);
  });

  it('Rune of the Wind: -1 to hit beside a target; Strength +4" Move, Mountain +5 control', () => {
    const s = kit.fresh([WARDENS, BLADELORDS, DRYADS], 'combat');
    kit.near(s, WARDENS, DRYADS, 1);
    rune(s, 'wind', [WARDENS]);
    expect(kit.mods(s, DRYADS, WARDENS)).toEqual(['hit:Rune of the Wind=-1']);
    expect(grants(s, WARDENS).moveBonus).toBeUndefined();
    rune(s, 'wind', [WARDENS], ['strength', 'mountain']);
    expect(grants(s, WARDENS).moveBonus).toBe(4);
    expect(controlScoreBonusOf(scenario, s, s.units[WARDENS]!)).toBe(5);
    expect(controlScoreBonusOf(scenario, s, s.units[BLADELORDS]!)).toBe(0);
  });

  it('Rune of the Zenith: +2 to casts; with 4 unique runes +4" Move and crits on 5+', () => {
    const s = kit.fresh([CALLIGRAVE, WARDENS, DRYADS], 'combat');
    const sit = {
      attacker: s.units[WARDENS]!,
      target: s.units[DRYADS]!,
      weapon: sword(s, WARDENS).printed,
      mode: 'fight' as const,
    };
    rune(s, 'zenith', [], ['strength', 'strength', 'river']);
    // Silver Wand adds 1 more for the Calligrave.
    expect(grants(s, CALLIGRAVE).castingRollBonus).toBe(3);
    expect(grants(s, WARDENS).moveBonus).toBeUndefined();
    expect(critOnOf(scenario, s, sit)).toBe(6);
    rune(s, 'zenith', [], ['strength', 'mountain', 'river']);
    expect(grants(s, WARDENS).moveBonus).toBe(4);
    expect(critOnOf(scenario, s, sit)).toBe(5);
  });
});

describe('Shrine Luminor (LR4)', () => {
  const aboard = (s: GameState) => {
    placeUnit(scenario, s, SHRINE, 20, 22);
    kit.near(s, SHRINE, REGENT, 2, 20, 22);
    const ctx = kit.use(s, SHRINE, LR.ENTER_THE_SHRINE_ID, REGENT);
    return ctx;
  };

  it('Enter the Shrine: an Infantry Hero within 3" and not in combat stands on it', () => {
    const s = kit.fresh([SHRINE, REGENT, WARDENS, CALLIGRAVE, DRYADS]);
    placeUnit(scenario, s, CALLIGRAVE, 50, 40);
    placeUnit(scenario, s, DRYADS, 50, 5);
    aboard(s);
    const regent = s.units[REGENT]!;
    expect(regent.aboard).toEqual({ on: SHRINE, profileId: s.units[SHRINE]!.profileId });
    expect(regent.models[0]).toMatchObject({ x: 20, y: 22 });
    // Ranges to it are measured to the Shrine; it is drawn on its own base.
    expect(unitFootprints(scenario, regent)).toEqual(unitFootprints(scenario, s.units[SHRINE]!));
    expect(drawnFootprints(scenario, regent)[0]!.kind).toBe('circle');
    expect(grants(s, REGENT)).toMatchObject({
      cannotMove: true,
      cannotCharge: true,
      notTargetableByEnemyAttacks: true,
    });
    expect(() => kit.use(s, SHRINE, LR.ENTER_THE_SHRINE_ID, CALLIGRAVE)).toThrow();
  });

  it('Shrine Guardian: the Shrine runs 6"+D6 with its Guardian, or retreats from combat', () => {
    const s = kit.fresh([SHRINE, REGENT, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 5);
    aboard(s);
    s.phase = 'movement';
    const ctx = kit.use(s, SHRINE, LR.SHRINE_GUARDIAN_ID, undefined, [4]);
    expect(place(s)).toMatchObject({ unit: SHRINE, reason: 'run', allowance: 10 });
    expect(kit.wrong(s, 28, 22)).toEqual([]);
    expect(kit.wrong(s, 31, 22)).not.toEqual([]);
    s.stack.pop();
    placeUnit(scenario, s, SHRINE, 26, 22);
    EXT.afterAction!(ctx, 0);
    expect(s.units[REGENT]!.models[0]).toMatchObject({ x: 26, y: 22 });
    s.units[SHRINE]!.abilitiesUsed = [];
    kit.near(s, SHRINE, DRYADS, 2, 26, 22);
    kit.use(s, SHRINE, LR.SHRINE_GUARDIAN_ID);
    expect(place(s)).toMatchObject({ reason: 'retreat', allowance: 6 });
  });

  it('Shrine Guardian: a destroyed Shrine hurts its Guardian and sets it down beside it', () => {
    const s = kit.fresh([SHRINE, REGENT, DRYADS], 'hero');
    placeUnit(scenario, s, DRYADS, 50, 5);
    aboard(s);
    s.units[SHRINE]!.status = 'destroyed';
    kit.after(s, [], [2]);
    expect(kit.hurt(s, REGENT)).toBe(2);
    expect(s.units[REGENT]!.aboard).toBeUndefined();
    expect(place(s)).toMatchObject({ unit: REGENT, relocate: { kind: 'maw', reach: 3 } });
    // It is not set up where it could be: slain.
    s.stack.pop();
    placeUnit(scenario, s, REGENT, 40, 40);
    kit.after(s, []);
    expect(s.units[REGENT]!.status).toBe('destroyed');
  });

  it('Exit the Shrine: not in the turn it entered, wholly within 6" and not in combat', () => {
    const s = kit.fresh([SHRINE, REGENT, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 5);
    aboard(s);
    s.phase = 'movement';
    expect(kit.offered(s, SHRINE)).not.toContain(LR.EXIT_THE_SHRINE_ID);
    s.round = 2;
    kit.use(s, SHRINE, LR.EXIT_THE_SHRINE_ID);
    expect(place(s)).toMatchObject({ unit: REGENT, relocate: { kind: 'maw', reach: 6 } });
    expect(s.units[REGENT]!.aboard).toBeUndefined();
    expect(kit.wrong(s, 20, 27)).toEqual([]);
    expect(kit.wrong(s, 20, 40)).not.toEqual([]);
  });

  it('Cleansing Rituals: 1 failed casting roll a turn is re-rolled near a Shrine with a Guardian', () => {
    const s = kit.fresh([SHRINE, REGENT, CALLIGRAVE, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 5);
    placeUnit(scenario, s, CALLIGRAVE, 20, 30);
    const ctx = kit.ctx(s);
    const caster = s.units[CALLIGRAVE]!;
    placeUnit(scenario, s, SHRINE, 20, 22);
    expect(EXT.castReroll!(ctx, caster)).toBeNull();
    aboard(s);
    expect(EXT.castReroll!(ctx, caster)).toBe('Cleansing Rituals');
    expect(EXT.castReroll!(ctx, caster)).toBeNull();
    s.units[SHRINE]!.abilitiesUsed = [];
    placeUnit(scenario, s, CALLIGRAVE, 50, 40);
    expect(EXT.castReroll!(ctx, caster)).toBeNull();
  });
});

describe('Lumineth battle formations (LR4)', () => {
  it('Trick of the Light: Power Through without a charge', () => {
    const light = kitOf('Pilgrims of Haixiah');
    for (const [k, can] of [
      [light, true],
      [kit, false],
    ] as const) {
      const s = k.fresh([SEV, DRYADS], 'end');
      k.near(s, SEV, DRYADS, 1);
      expect(powerThroughTargets(k.scenario, s, s.units[SEV]!)).toEqual(can ? [DRYADS] : []);
    }
  });

  it('Strike as One: a second Lumineth unit fights straight after the first', () => {
    const duality = kitOf('Warhost of Duality');
    const s = duality.fresh([BLADELORDS, WARDENS, DRYADS, DURTHU], 'combat');
    duality.near(s, BLADELORDS, DRYADS, 1);
    duality.near(s, WARDENS, DURTHU, 1, 20, 10);
    s.stack.push({ t: 'targets', unit: BLADELORDS, mode: 'fight' });
    s.units[BLADELORDS]!.fought = true;
    const ctx = duality.ctx(s);
    EXT.afterActionChoices!(ctx, 0);
    expect(duality.question(s)!.options.map((o) => o.id)).toEqual([WARDENS]);
    duality.answer(ctx, WARDENS);
    s.stack = [];
    EXT.afterActionChoices!(ctx, 0);
    expect(place(s)).toMatchObject({ unit: WARDENS, reason: 'pileIn' });
    expect(s.units[WARDENS]!.fought).toBe(true);
    // The second of the two brings no third.
    expect(duality.question(s)).toBeUndefined();
    expect(readState(s, 0).striking).toBeUndefined();
  });

  it('Ancient Spirits: each phase the first damage point near the Monster is ignored', () => {
    const s = kit.fresh([SEV, WARDENS, BLADELORDS, DRYADS]);
    placeUnit(scenario, s, SEV, 20, 22);
    placeUnit(scenario, s, WARDENS, 20, 26);
    placeUnit(scenario, s, BLADELORDS, 50, 40);
    expect(kit.offered(s, SEV)).toContain(LR.ANCIENT_SPIRITS_ID);
    const ctx = kit.use(s, SEV, LR.ANCIENT_SPIRITS_ID, SEV);
    expect(kit.offered(s, SEV)).not.toContain(LR.ANCIENT_SPIRITS_ID);
    const hit = (id: string) => allocateDamage(ctx, s.units[id]!, 1, 'test').taken;
    expect([hit(WARDENS), hit(WARDENS), hit(BLADELORDS)]).toEqual([0, 1, 1]);
    // The next phase ignores another one.
    s.effects = s.effects!.filter((e) => e.expires !== 'phase');
    expect(hit(WARDENS)).toBe(0);
  });
});

describe('Lumineth heroic traits (LR4)', () => {
  it('Flawless Commander: up to 3 Infantry units within 18" move before the battle', () => {
    const s = kit.fresh([STONEMAGE, WARDENS, RIDERS, DRYADS]);
    placeUnit(scenario, s, STONEMAGE, 20, 22);
    placeUnit(scenario, s, WARDENS, 20, 26);
    placeUnit(scenario, s, RIDERS, 24, 22);
    placeUnit(scenario, s, DRYADS, 50, 5);
    const { ctx, q } = upTo(s, 'Flawless Commander');
    expect(q.options.map((o) => o.id).sort()).toEqual([STONEMAGE, WARDENS]);
    kit.answer(ctx, WARDENS);
    expect(place(s)).toMatchObject({ unit: WARDENS, reason: 'normal', allowance: 6 });
    s.round = 2;
    s.stack = [];
    expect(() => upTo(s, 'Flawless Commander')).toThrow();
  });

  it('Masterful Tactician: a Redeploy roll of 1-3 counts as 4 wholly within 12"', () => {
    const s = kit.fresh([SEEKER, WARDENS, BLADELORDS, DRYADS]);
    placeUnit(scenario, s, SEEKER, 20, 22);
    placeUnit(scenario, s, WARDENS, 20, 26);
    placeUnit(scenario, s, BLADELORDS, 50, 40);
    expect(grants(s, WARDENS).redeployMinimum).toBe(4);
    expect(grants(s, BLADELORDS).redeployMinimum).toBeUndefined();
  });

  it('Acolyte of the Runes: a Hero near it is an additional target of the rune', () => {
    const s = kit.fresh([CALLIGRAVE, SEV, WARDENS, BLADELORDS, RIDERS, DRYADS]);
    s.round = 2;
    placeUnit(scenario, s, CALLIGRAVE, 20, 22);
    placeUnit(scenario, s, SEV, 22, 25);
    const { ctx, q } = upTo(s, 'Acolyte of the Runes');
    expect(q.options.map((o) => o.id).sort()).toEqual([CALLIGRAVE, SEV]);
    kit.answer(ctx, SEV);
    kit.answer(ctx, 'mountain');
    expect(kit.question(s)).toMatchObject({ max: 2 });
    expect(kit.question(s)!.options.map((o) => o.id)).not.toContain(SEV);
    kit.answer(ctx, WARDENS, BLADELORDS);
    expect(readState(s, 0).depicted!.targets).toEqual([WARDENS, BLADELORDS, SEV]);
    expect(readState(s, 0).acolyte).toBeUndefined();
  });

  it('Scholar of the Sigils: a rune for its bearer, never to be depicted', () => {
    const s = kit.fresh([BANNER, WARDENS, DRYADS], 'combat');
    kit.near(s, BANNER, DRYADS, 1);
    const pick = (r: Rune) => {
      s.stack = [];
      s.effects = s.effects!.filter((e) => e.id !== LR.SCHOLAR_OF_THE_SIGILS_ID);
      s.players[0].ext = {};
      const { ctx } = upTo(s, 'Scholar of the Sigils');
      kit.answer(ctx, r);
      return kit.question(s)!;
    };
    expect(pick('strength').options.map((o) => o.id)).toEqual([
      'mountain',
      'river',
      'wind',
      'zenith',
    ]);
    expect(grants(s, BANNER)).toMatchObject({ runRollModifier: 1, chargeRollModifier: 1 });
    pick('mountain');
    expect(grants(s, BANNER).ward).toBe(5);
    pick('river');
    expect(sword(s, BANNER).now.abilities).toContainEqual({
      t: 'anti',
      keyword: 'CHARGE',
      rend: 1,
    });
    pick('wind');
    expect(kit.mods(s, DRYADS, BANNER)).toEqual(['hit:Scholar of the Sigils=-1']);
    pick('zenith');
    expect(grants(s, BANNER).castingRollBonus).toBe(1);
  });

  it('Peerless Swordsman: fewer Attacks for a lone enemy in combat, and mortal damage', () => {
    const s = kit.fresh([REGENT, ALARIELLE, DRYADS], 'combat');
    kit.near(s, REGENT, ALARIELLE, 1);
    kit.near(s, REGENT, DRYADS, 1);
    kit.near(s, REGENT, ALARIELLE, 1);
    placeUnit(scenario, s, DRYADS, 10, 22);
    expect(kit.targetsOf(s, REGENT, LR.PEERLESS_SWORDSMAN_ID)).toEqual([ALARIELLE]);
    const { printed } = sword(s, ALARIELLE);
    kit.use(s, REGENT, LR.PEERLESS_SWORDSMAN_ID, ALARIELLE, [1, 2, 3, 4, 5]);
    expect(sword(s, ALARIELLE).now.attacks.plus).toBe(Math.max(1, printed.attacks.plus - 3));
    expect(kit.hurt(s, ALARIELLE)).toBeLessThanOrEqual(1);
  });

  it('Dispassionate Soul: the opponent’s fury falls by the unique runes, once per battle', () => {
    const s = kit.fresh([CATHALLAR, DURTHU, DRYADS], 'combat');
    kit.near(s, CATHALLAR, DURTHU, 1);
    s.players[1].furyLevel = 5;
    expect(kit.atEnd(s, CATHALLAR, LR.DISPASSIONATE_SOUL_ID)).toBeUndefined();
    stateOf(s, 0).scripture = ['strength', 'strength', 'wind'];
    kit.end(s, CATHALLAR, LR.DISPASSIONATE_SOUL_ID, CATHALLAR);
    expect(s.players[1].furyLevel).toBe(3);
    expect(kit.atEnd(s, CATHALLAR, LR.DISPASSIONATE_SOUL_ID)).toBeUndefined();
  });
});

describe('Lumineth artefacts of power (LR4)', () => {
  it('Silver Wand: +1 to a Wizard’s casts, else it unbinds as Wizard (1)', () => {
    const s = kit.fresh([CALLIGRAVE, REGENT, DRYADS]);
    expect(grants(s, CALLIGRAVE).castingRollBonus).toBe(1);
    expect(grants(s, REGENT).castingRollBonus).toBeUndefined();
    expect(getAbility(LR.SILVER_WAND_ID)!.unbindsAsWizard).toBe(true);
  });

  it('Waystone: set up again wholly within friendly territory, more than 9" from enemies', () => {
    const s = kit.fresh([BANNER, DRYADS], 'movement');
    placeUnit(scenario, s, DRYADS, 30, 22);
    placeUnit(scenario, s, BANNER, 30, 30);
    kit.use(s, BANNER, LR.WAYSTONE_ID);
    expect(place(s)).toMatchObject({ reason: 'relocate', minEnemyGap: 9 });
    const [poly] = scenario.battlefield.territories[scenario.sides[0]];
    const cx = poly!.reduce((n, p) => n + p[0], 0) / poly!.length;
    const cy = poly!.reduce((n, p) => n + p[1], 0) / poly!.length;
    expect(kit.wrong(s, cx, cy)).toEqual([]);
    expect(kit.wrong(s, 60 - cx, 44 - cy).join()).toContain('your territory');
  });

  it('Phoenix Stone: on a 3+ its bearer is not destroyed the first time, and heals D3', () => {
    const s = kit.fresh([REGENT, DRYADS]);
    const ctx = kit.ctx(s, [3, 2]);
    allocateDamage(ctx, s.units[REGENT]!, 9, 'test');
    expect([s.units[REGENT]!.status, s.units[REGENT]!.damage]).toEqual(['battlefield', 3]);
    expect(notes(ctx.events).join()).toContain('Phoenix Stone');
    allocateDamage(ctx, s.units[REGENT]!, 9, 'test');
    expect(s.units[REGENT]!.status).toBe('destroyed');
  });
});

describe('Lumineth flawless manoeuvres (LR4)', () => {
  it('Perfect Footwork: 6" in the enemy movement phase, still contesting the objective', () => {
    const s = kit.fresh([RIDERS, DRYADS], 'movement', 1);
    const o = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, DRYADS, o.x + 20, o.y);
    placeUnit(scenario, s, RIDERS, o.x + 20, o.y + 12);
    const options = () =>
      EXT.endOfMovementOptions!(scenario, s, 0).map((x) => `${x.unit} ${x.abilityId}`);
    expect(options()).toEqual([]);
    for (const [i, m] of s.units[RIDERS]!.models.entries()) {
      m.x = o.x - 4 + i * 1.5;
      m.y = o.y;
      m.rot = 90;
    }
    expect(options()).toEqual([`${RIDERS} ${LR.PERFECT_FOOTWORK_ID}`]);
    kit.use(s, RIDERS, LR.PERFECT_FOOTWORK_ID);
    expect(place(s)).toMatchObject({ allowance: 6, contesting: o.id, endCombatOnlyWith: [] });
    expect(kit.wrong(s, o.x - 4, o.y + 0.5)).toEqual([]);
    expect(kit.wrong(s, o.x - 4, o.y + 5.5).join()).toContain('contesting');
    expect(grants(s, RIDERS).cannotRun).toBe(true);
  });

  it('Patient Strike: a dice for each model in combat with the target, 4+ hurts it', () => {
    const s = kit.fresh([BLADELORDS, DRYADS], 'combat', 1);
    kit.near(s, BLADELORDS, DRYADS, 0.5);
    expect(kit.targetsOf(s, BLADELORDS, LR.PATIENT_STRIKE_ID)).toEqual([DRYADS]);
    const ctx = kit.use(s, BLADELORDS, LR.PATIENT_STRIKE_ID, DRYADS, [4, 1, 1, 1, 1]);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Patient Strike');
    expect(roll?.t === 'roll' && roll.dice.length).toBeGreaterThan(0);
    expect(kit.hurt(s, DRYADS)).toBe(1);
    s.active = 0;
    expect(kit.targetsOf(s, BLADELORDS, LR.PATIENT_STRIKE_ID)).toEqual([]);
  });

  it('Dazzling Phalanx: a rage dice against a charge within 9", +1 to wound that unit', () => {
    const s = kit.fresh([WARDENS, DRYADS, DURTHU], 'charge', 1);
    kit.near(s, WARDENS, DRYADS, 8);
    placeUnit(scenario, s, DURTHU, 5, 5);
    const offers = () => EXT.enemyChargeOptions!(scenario, s, s.units[DRYADS]!).map((x) => x.unit);
    expect(offers()).toEqual([]);
    s.players[0].rageDice = 1;
    s.players[0].furyLevel = 4;
    s.players[1].furyLevel = 2;
    expect(offers()).toEqual([WARDENS]);
    s.stack.push({ t: 'chargeRoll', unit: DRYADS } as unknown as Frame);
    const ctx = kit.ctx(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: WARDENS, abilityId: LR.DAZZLING_PHALANX_ID });
    expect([s.players[0].rageDice, s.players[1].furyLevel]).toEqual([0, 3]);
    expect(kit.mods(s, WARDENS, DRYADS)).toEqual(['wound:Dazzling Phalanx=1']);
    expect(kit.mods(s, WARDENS, DURTHU)).toEqual([]);
    expect(unitDistance(scenario, s.units[WARDENS]!, s.units[DRYADS]!)).toBeLessThan(9);
  });

  it('Dazzling Phalanx is offered against a Counter-charge too (I1103)', () => {
    const engine = createEngine(scenario);
    const s = kit.fresh([WARDENS, DRYADS], 'charge', 0);
    kit.near(s, WARDENS, DRYADS, 8);
    s.players[0].rageDice = 1;
    s.players[1].cp = 4;
    const offer = engine.apply(s, { t: 'pass' }).state;
    const counter = { t: 'command' as const, command: 'counterCharge' as const, unit: DRYADS };
    const asked = engine.apply(offer, counter);
    expect(asked.events.some((e) => e.t === 'chargeRoll')).toBe(false);
    expect(engine.decision(asked.state)).toMatchObject({
      kind: 'reaction',
      player: 0,
      options: [{ abilityId: LR.DAZZLING_PHALANX_ID, unit: WARDENS }],
    });
    const use = { t: 'ability' as const, unit: WARDENS, abilityId: LR.DAZZLING_PHALANX_ID };
    const r = engine.apply(asked.state, use);
    expect(r.events.some((e) => e.t === 'chargeRoll')).toBe(true);
    expect(kit.mods(r.state, WARDENS, DRYADS)).toEqual(['wound:Dazzling Phalanx=1']);
  });
});
