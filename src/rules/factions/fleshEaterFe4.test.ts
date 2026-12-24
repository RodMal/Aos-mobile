import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  abilityWeapon,
  getAbility,
  unitGrants,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { priestLevelOf } from '../../engine/abilities/magic.js';
import { chargeReaches, declareMove } from '../../engine/commands.js';
import { allocateDamage, destroyUnit } from '../../engine/damage.js';
import { aliveCount, profileOf, unitDistance } from '../../engine/query.js';
import { chargeRestriction } from '../../engine/relocate.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import * as FE from './fleshEater.js';
import { believing, courtKit, notes } from './fleshEater.fixtures.js';
import { FLESH_EATER_EXTENSION as EXT, readState, stateOf } from './fleshEaterCore.js';

const units = [
  {
    name: 'Abhorrant Archregent',
    regiment: 0,
    general: true,
    enhancements: ['Cruel Taskmaster', "Fool's Cap"],
  },
  {
    name: 'Abhorrant Ghoul King',
    regiment: 0,
    enhancements: ['Stronger in Madness', 'Flayed Flags'],
  },
  {
    name: 'Royal Decapitator',
    regiment: 0,
    enhancements: ['Savage Beyond Reason', 'Ring of Nightmarish Visions'],
  },
  { name: 'Marrowscroll Herald', regiment: 1, enhancements: ['Charnel Vestments'] },
  { name: 'Crypt Haunter Courtier', regiment: 1, enhancements: ['The Grisly Pennant'] },
  { name: 'Abhorrant Cardinal', regiment: 1, enhancements: ['Charnel Vestments'] },
  { name: 'Crypt Infernal Courtier', regiment: 2, enhancements: ['The Splintered Femur'] },
  { name: 'Crypt Ghouls', regiment: 2, enhancements: ['Homage and Fealty'] },
  { name: 'Morbheg Knights', regiment: 2, enhancements: ['Defenders of Chivalry'] },
  { name: 'Crypt Horrors', regiment: 3, enhancements: ['Loyal Squires'] },
  { name: 'Varghulf Courtier', regiment: 3 },
  { name: 'Royal Terrorgheist', regiment: 3 },
  { name: 'Ushoran, Mortarch of Delusion', regiment: 4 },
  { name: 'Cryptguard', regiment: 4 },
];
const kitOf = (formation: string) =>
  courtKit(units, { formation, factionTerrain: 'Charnel Throne' });
const kit = kitOf('Knightly Echelon');
const { scenario } = kit;
const ids = units.map((_, i) => `0:${i}`);
const [REGENT, KING, AXE, HERALD, HAUNTER, CARDINAL, INFERNAL] = ids as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const [GHOULS, KNIGHTS, HORRORS, VARGHULF, TERROR, , GUARD] = ids.slice(7) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const THRONE = '0:terrain';
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const grants = (s: GameState, id: string, k = kit) => unitGrants(k.scenario, s, s.units[id]!);
const melee = (s: GameState, id: string, name?: string, k = kit) => {
  const w = profileOf(k.scenario, s.units[id]!).weapons.find(
    (x) => x.kind === 'melee' && (!name || x.name === name),
  )!;
  return { printed: w, now: abilityWeapon(k.scenario, s, s.units[id]!, w) };
};
const slay = (s: GameState, id: string, n: number) => {
  for (const m of s.units[id]!.models.slice(-n)) m.alive = false;
};
/** Two units side by side, the second wholly within 12" of the first. */
const beside = (s: GameState, a: string, b: string, x = 20, y = 22) => {
  placeUnit(scenario, s, a, x, y);
  placeUnit(scenario, s, b, x, y + 4);
};

describe('Flesh-eater Courts battle traits (FE4)', () => {
  it('registers every trait, formation, enhancement and Throne ability under its BSData id', () => {
    const f = FACTIONS['flesh-eater-courts']!;
    const all = [
      ...f.battleTraits,
      ...f.battleFormations.flatMap((x) => x.abilities),
      ...f.enhancements.flatMap((g) => g.options.map((e) => e.ability)),
      ...f.warscrolls.find((w) => w.name === 'Charnel Throne')!.abilities,
    ];
    expect(all).toHaveLength(27);
    for (const a of all)
      expect([a.name, getAbility(a.id)?.name, getAbility(a.id)?.bsdata]).toEqual([
        a.name,
        a.name,
        true,
      ]);
  });

  it('Royal Blood: each Abhorrant heals D3, once per turn', () => {
    const s = kit.fresh([REGENT, KING, AXE, DRYADS]);
    expect(kit.offered(s, REGENT)).not.toContain(FE.ROYAL_BLOOD_ID);
    s.units[REGENT]!.damage = 4;
    s.units[KING]!.damage = 1;
    s.units[AXE]!.damage = 2;
    kit.use(s, REGENT, FE.ROYAL_BLOOD_ID, undefined, [3, 1]);
    expect([REGENT, KING, AXE].map((id) => s.units[id]!.damage)).toEqual([1, 0, 2]);
    expect(kit.offered(s, REGENT)).not.toContain(FE.ROYAL_BLOOD_ID);
  });

  it('Summon Loyal Subjects: a destroyed unit comes back at half strength by an edge, for 1 CP', () => {
    const s = kit.fresh([REGENT, GHOULS, DRYADS], 'movement');
    placeUnit(scenario, s, DRYADS, 50, 22);
    destroyUnit(kit.ctx(s), s.units[GHOULS]!, 'test');
    const option = kit.engine
      .unitOptions(s, REGENT)
      .find((o) => o.t === 'ability' && o.abilityId === FE.SUMMON_SUBJECTS_ID);
    expect(option).toMatchObject({ name: 'Summon Loyal Subjects (1 CP)' });
    expect(option?.t === 'ability' && option.targets).toContain(GHOULS);
    kit.use(s, REGENT, FE.SUMMON_SUBJECTS_ID, GHOULS);
    expect(s.players[0].cp).toBe(3);
    expect(aliveCount(s.units[GHOULS]!)).toBe(10);
    expect(place(s)).toMatchObject({
      reason: 'replacement',
      minEnemyGap: 9,
      replacement: { edge: 6 },
    });
    s.units[GHOULS]!.models.forEach((m, i) => Object.assign(m, { x: i % 5, y: Math.floor(i / 5) }));
    expect(kit.wrong(s, 1, 22)).toEqual([]);
    expect(kit.wrong(s, 20, 22).join()).toContain('edge');
    // Taking the command back leaves it usable.
    const { undo } = place(s).replacement!;
    expect([undo.player.cp, undo.player.usedOncePerTurn, undo.unit.status]).toEqual([
      4,
      [],
      'destroyed',
    ]);
  });

  it('Summon Loyal Subjects needs a command point', () => {
    const s = kit.fresh([REGENT, GHOULS, DRYADS], 'movement');
    destroyUnit(kit.ctx(s), s.units[GHOULS]!, 'test');
    s.players[0].cp = 0;
    expect(kit.offered(s, REGENT)).not.toContain(FE.SUMMON_SUBJECTS_ID);
  });

  it('Muster Guard: each Noble brings back 3 Serfs or 1 Knight, a unit only once a turn', () => {
    const s = kit.fresh([AXE, HAUNTER, GHOULS, HORRORS, DRYADS], 'movement');
    beside(s, AXE, GHOULS);
    placeUnit(scenario, s, HAUNTER, 22, 22);
    placeUnit(scenario, s, HORRORS, 24, 26);
    slay(s, GHOULS, 6);
    slay(s, HORRORS, 1);
    const ctx = kit.use(s, AXE, FE.MUSTER_GUARD_ID);
    expect(
      kit
        .question(s)!
        .options.map((o) => o.id)
        .sort(),
    ).toEqual([GHOULS, HORRORS].sort());
    kit.answer(ctx, GHOULS);
    expect(aliveCount(s.units[GHOULS]!)).toBe(17);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([HORRORS]);
    kit.answer(ctx, HORRORS);
    expect(aliveCount(s.units[HORRORS]!)).toBe(3);
    expect(kit.question(s)).toBeUndefined();
  });

  it('Feeding Frenzy: +1 Attacks, Companion weapons too, near a Hero in combat, once per battle', () => {
    const s = kit.fresh([KING, KNIGHTS, TERROR, DRYADS], 'combat');
    expect(kit.targetsOf(s, KING, FE.FEEDING_FRENZY_ID)).toEqual([]);
    kit.near(s, KING, DRYADS, 1);
    placeUnit(scenario, s, KNIGHTS, 20, 26);
    placeUnit(scenario, s, TERROR, 20, 42);
    kit.use(s, KING, FE.FEEDING_FRENZY_ID);
    for (const [id, more] of [
      [KING, 1],
      [KNIGHTS, 1],
      [TERROR, 0],
    ] as const) {
      const { printed, now } = melee(s, id);
      expect(now.attacks.plus - printed.attacks.plus).toBe(more);
    }
    s.players[0].usedOncePerTurn = [];
    expect(() => kit.use(s, KING, FE.FEEDING_FRENZY_ID)).toThrow();
  });
});

describe('A Kingdom Deluded (FE4)', () => {
  const start = (s: GameState, dice: number[] = []) => {
    const ctx = kit.ctx(s, dice);
    EXT.startOfTurn!(ctx, 0);
    return ctx;
  };
  const options = (s: GameState) => kit.question(s)?.options.map((o) => o.label);

  it('the first turn is a free pick, also at the start of an enemy turn', () => {
    const s = kit.fresh([REGENT, DRYADS], 'hero', 1);
    const ctx = start(s);
    expect(options(s)).toContain('A Glorious Banquet');
    expect(options(s)).toContain('A Splendid Pageant');
    kit.answer(ctx, FE.SPLENDID_PAGEANT_ID);
    expect(readState(s, 0).delusion).toEqual({ id: FE.SPLENDID_PAGEANT_ID, turn: '1:1' });
  });

  it('then a roll: 1-2 another one, 3-4 the same, 5-6 any', () => {
    const s = kit.fresh([REGENT, DRYADS]);
    s.round = 2;
    const last = () => {
      s.stack = [];
      stateOf(s, 0).delusion = { id: FE.GLORIOUS_BANQUET_ID, turn: '1:1' };
    };
    last();
    start(s, [2]);
    expect(options(s)).not.toContain('A Glorious Banquet');
    last();
    start(s, [3]);
    expect(kit.question(s)).toBeUndefined();
    expect(readState(s, 0).delusion).toEqual({ id: FE.GLORIOUS_BANQUET_ID, turn: '2:0' });
    last();
    start(s, [5]);
    expect(options(s)).toContain('A Glorious Banquet');
  });

  it('A Glorious Banquet: +1 to hit for a unit that charged near a Hero', () => {
    const s = kit.fresh([KING, GHOULS, DURTHU], 'combat');
    beside(s, KING, GHOULS);
    expect(kit.mods(s, GHOULS, DURTHU)).toEqual([]);
    believing(s, FE.GLORIOUS_BANQUET_ID);
    expect(kit.mods(s, GHOULS, DURTHU)).toEqual([]);
    s.units[GHOULS]!.charged = true;
    expect(kit.mods(s, GHOULS, DURTHU)).toEqual(['hit:A Glorious Banquet=1']);
    placeUnit(scenario, s, KING, 50, 5);
    expect(kit.mods(s, GHOULS, DURTHU)).toEqual([]);
  });

  it('A Splendid Pageant: a run roll of 1-3 counts as 4 near a Hero', () => {
    const s = kit.fresh([KING, GHOULS, DRYADS], 'movement');
    beside(s, KING, GHOULS);
    placeUnit(scenario, s, DRYADS, 55, 5);
    believing(s, FE.SPLENDID_PAGEANT_ID);
    const ctx = kit.ctx(s, [2]);
    declareMove(ctx, GHOULS, 'run');
    expect(place(s).allowance).toBe(6 + 4);
    expect(notes(ctx.events)).toContain('Crypt Ghouls uses 4 for its run roll.');
  });

  it('A Splendid Pageant: an escorted Infantry Hero is hidden from more than 6"', () => {
    const s = kit.fresh([KING, GHOULS, DRYADS], 'shooting', 1);
    placeUnit(scenario, s, KING, 20, 22);
    placeUnit(scenario, s, GHOULS, 20, 25);
    placeUnit(scenario, s, DRYADS, 20, 8);
    const seen = () => isUnitVisible(scenario, s, s.units[DRYADS]!, s.units[KING]!);
    expect(seen()).toBe(true);
    believing(s, FE.SPLENDID_PAGEANT_ID);
    expect(seen()).toBe(false);
    slay(s, GHOULS, 16);
    expect(seen()).toBe(true);
    slay(s, GHOULS, 0);
    s.units[GHOULS]!.models.forEach((m) => (m.alive = true));
    placeUnit(scenario, s, DRYADS, 20, 17);
    expect(unitDistance(scenario, s.units[DRYADS]!, s.units[KING]!)).toBeLessThan(6);
    expect(seen()).toBe(true);
  });
});

describe('The Charnel Throne (FE4)', () => {
  const seated = (phase: GameState['phase'] = 'movement') => {
    const s = kit.fresh([THRONE, KING, GHOULS, DRYADS], phase);
    placeUnit(scenario, s, THRONE, 20, 22);
    placeUnit(scenario, s, KING, 20, 26);
    placeUnit(scenario, s, GHOULS, 30, 22);
    placeUnit(scenario, s, DRYADS, 50, 5);
    s.phase = 'hero';
    kit.use(s, THRONE, FE.REIGNING_CHAMPION_ID, KING);
    s.phase = phase;
    return s;
  };

  it('Reigning Champion: an Infantry Hero within 3" becomes the Steward', () => {
    const s = seated();
    const { x, y } = s.units[THRONE]!.models[0]!;
    expect(s.units[KING]!.models[0]).toMatchObject({ x, y });
    expect(FE.stewardOf(s, 0)!.id).toBe(KING);
    s.phase = 'hero';
    s.units[THRONE]!.abilitiesUsed = [];
    expect(kit.offered(s, THRONE)).not.toContain(FE.REIGNING_CHAMPION_ID);
  });

  it('Steward of the Realm: it cannot move, and only the Throne can be attacked', () => {
    const s = seated();
    expect(grants(s, KING)).toMatchObject({
      cannotMove: true,
      notTargetableByEnemyAttacks: true,
    });
  });

  it('Steward of the Realm: a destroyed Throne hurts the Steward and drops it beside', () => {
    const s = seated();
    destroyUnit(kit.ctx(s), s.units[THRONE]!, 'test');
    kit.after(s, [], [3]);
    // Its Stronger in Madness ignores the first of the 3.
    expect(s.units[KING]!.damage).toBe(2);
    expect(place(s)).toMatchObject({ unit: KING, relocate: { kind: 'maw', reach: 3 } });
    expect(grants(s, KING).cannotMove).toBeUndefined();
    // Not set up: it is slain.
    s.stack = [];
    s.units[KING]!.models[0]!.x = 50;
    kit.after(s, []);
    expect(s.units[KING]!.status).toBe('destroyed');
  });

  it('Ruler of All They Survey: a unit moves D3", or D6" if set up this turn', () => {
    const s = seated();
    kit.use(s, THRONE, FE.RULER_ID, GHOULS, [2]);
    expect(place(s)).toMatchObject({ unit: GHOULS, allowance: 2, neverInCombat: true });
    s.stack = [];
    s.units[THRONE]!.abilitiesUsed = [];
    s.units[GHOULS]!.setUpThisTurn = true;
    kit.use(s, THRONE, FE.RULER_ID, GHOULS, [6]);
    expect(place(s).allowance).toBe(6);
  });

  it('Duty Calls: the Steward steps down in a later turn', () => {
    const s = seated();
    expect(kit.offered(s, THRONE)).not.toContain(FE.DUTY_CALLS_ID);
    s.round = 2;
    kit.use(s, THRONE, FE.DUTY_CALLS_ID);
    expect(place(s)).toMatchObject({ unit: KING, relocate: { reach: 6 }, minEnemyGap: 3 });
    expect(FE.stewardOf(s, 0)).toBeUndefined();
  });
});

describe('Flesh-eater Courts battle formations (FE4)', () => {
  const menagerie = kitOf('Royal Menagerie');
  const hunt = kitOf('The Royal Hunt');
  const lords = kitOf('Lords of the Manor');

  it('Indulge, My Pretties: a charge roll of 9+ gives a Monster near a Hero Strike-first', () => {
    const s = menagerie.fresh([KING, TERROR, DRYADS], 'charge');
    placeUnit(scenario, s, KING, 20, 22);
    placeUnit(scenario, s, TERROR, 20, 27);
    s.units[TERROR]!.charged = true;
    const roll = (a: number, b: number) =>
      menagerie.after(s, [{ t: 'chargeRoll', unit: TERROR, dice: [a, b], success: true }]);
    roll(4, 4);
    expect(grants(s, TERROR, menagerie).keywords).not.toContain('STRIKE-FIRST');
    roll(4, 5);
    expect(grants(s, TERROR, menagerie).keywords).toContain('STRIKE-FIRST');
    expect(FE.isIndulged(menagerie.scenario, s, s.units[TERROR]!)).toBe(true);
    expect(FE.isIndulged(menagerie.scenario, s, s.units[KING]!)).toBe(false);
  });

  it('Sound the Charge: +1 Rend for Knights that charged near a Hero, not Companions', () => {
    const s = kit.fresh([KING, KNIGHTS, DRYADS], 'combat');
    beside(s, KING, KNIGHTS);
    const lance = () => melee(s, KNIGHTS, 'Grisly Lance');
    expect(lance().now.rend).toBe(lance().printed.rend);
    s.units[KNIGHTS]!.charged = true;
    expect(lance().now.rend).toBe(lance().printed.rend + 1);
    const claws = melee(s, KNIGHTS, "Nightshrieker's Claws and Teeth");
    expect(claws.now.rend).toBe(claws.printed.rend);
  });

  it('Like Snapping Hounds: each Serfs unit in combat piles in, then a D3 of 2+ hurts', () => {
    const s = hunt.fresh([GHOULS, GUARD, DRYADS, DURTHU], 'combat', 1);
    hunt.near(s, GHOULS, DRYADS, 0.4);
    placeUnit(scenario, s, GUARD, 5, 5);
    placeUnit(scenario, s, DURTHU, 50, 5);
    const ctx = hunt.ctx(s, [3]);
    EXT.turnEndChoices!(ctx, 0);
    hunt.answer(ctx, GHOULS);
    expect(place(s)).toMatchObject({ unit: GHOULS, reason: 'pileIn', allowance: 3 });
    s.stack.pop();
    expect(hunt.question(s)!.options.map((o) => o.id)).toEqual([DRYADS]);
    hunt.answer(ctx, DRYADS);
    expect(hunt.hurt(s, DRYADS)).toBe(3);
    expect(hunt.question(s)).toBeUndefined();
  });

  it('Raise the Banners: 1 more Serf comes back, and 1 more Knight on a 4+', () => {
    const s = lords.fresh([REGENT, GHOULS, KNIGHTS, DRYADS], 'movement');
    placeUnit(scenario, s, DRYADS, 55, 5);
    slay(s, GHOULS, 6);
    lords.after(s, []);
    s.units[GHOULS]!.models[14]!.alive = true;
    lords.after(s, []);
    expect(aliveCount(s.units[GHOULS]!)).toBe(16);
    // Nothing returned: nothing more.
    lords.after(s, []);
    expect(aliveCount(s.units[GHOULS]!)).toBe(16);
    slay(s, KNIGHTS, 2);
    lords.after(s, []);
    s.units[KNIGHTS]!.models[1]!.alive = true;
    lords.after(s, [], [3]);
    expect(aliveCount(s.units[KNIGHTS]!)).toBe(2);
    slay(s, KNIGHTS, 2);
    lords.after(s, []);
    s.units[KNIGHTS]!.models[1]!.alive = true;
    lords.after(s, [], [4]);
    expect(aliveCount(s.units[KNIGHTS]!)).toBe(3);
  });
});

describe('Flesh-eater Courts heroic traits (FE4)', () => {
  it('Cruel Taskmaster: a unit near it can re-roll its charge rolls this turn', () => {
    const s = kit.fresh([REGENT, KING, GHOULS, DRYADS], 'charge');
    beside(s, REGENT, GHOULS);
    placeUnit(scenario, s, KING, 22, 22);
    expect(kit.offers(s, REGENT, FE.CRUEL_TASKMASTER_ID)).toEqual([GHOULS]);
    kit.use(s, REGENT, FE.CRUEL_TASKMASTER_ID, GHOULS);
    expect(grants(s, GHOULS).chargeReroll).toBe('Cruel Taskmaster');
  });

  it('Stronger in Madness: the first damage point each phase is ignored', () => {
    const s = kit.fresh([KING, REGENT, DRYADS], 'combat');
    const ctx = kit.ctx(s);
    const hit = (id: string) => allocateDamage(ctx, s.units[id]!, 1, 'test').taken;
    expect([hit(KING), hit(KING), hit(REGENT)]).toEqual([0, 1, 1]);
  });

  it('Stronger in Madness: weapon abilities do not work against it, but for Companion', () => {
    const s = kit.fresh([KING, REGENT, DURTHU], 'combat');
    const abilities = (target: string, mode: 'fight' | 'shoot') =>
      weaponAgainst(scenario, s, {
        attacker: s.units[DURTHU]!,
        target: s.units[target]!,
        weapon: {
          ...melee(s, DURTHU).printed,
          abilities: [{ t: 'critMortal' }, { t: 'companion' }],
        },
        mode,
      }).abilities.map((a) => a.t);
    expect(abilities(KING, 'fight')).toEqual(['companion']);
    expect(abilities(KING, 'shoot')).toEqual(['critMortal', 'companion']);
    expect(abilities(REGENT, 'fight')).toEqual(['critMortal', 'companion']);
  });

  it('Savage Beyond Reason: +2 Attacks before its first fight, then +1 after a turn without', () => {
    const s = kit.fresh([AXE, DRYADS], 'combat');
    const more = () => {
      const { printed, now } = melee(s, AXE);
      return now.attacks.plus - printed.attacks.plus;
    };
    expect(more()).toBe(2);
    stateOf(s, 0).fights = { [AXE]: 1 };
    s.turnIndex = 1;
    expect(more()).toBe(0);
    s.round = 2;
    expect(more()).toBe(1);
  });

  it('a Fight ability is remembered with its turn', () => {
    const s = kit.fresh([AXE, DRYADS], 'combat');
    kit.near(s, AXE, DRYADS, 1);
    s.stack.push({ t: 'targets', unit: AXE, mode: 'fight' });
    EXT.afterActionChoices!(kit.ctx(s), 0);
    expect(readState(s, 0).fights).toBeUndefined();
    s.stack = [];
    EXT.afterActionChoices!(kit.ctx(s), 0);
    expect(readState(s, 0).fights).toEqual({ [AXE]: 1 });
  });
});

describe('Flesh-eater Courts artefacts of power (FE4)', () => {
  it("Fool's Cap: for a rage dice the target charges its bearer if it can, and fights others badly", () => {
    const s = kit.fresh([REGENT, GHOULS, DRYADS], 'movement', 1);
    kit.near(s, REGENT, DRYADS, 8);
    placeUnit(scenario, s, GHOULS, 20, 30);
    const offered = () => EXT.endOfMovementOptions!(scenario, s, 0).map((o) => o.abilityId);
    expect(offered()).not.toContain(FE.FOOLS_CAP_ID);
    s.players[0].rageDice = 1;
    s.players[0].furyLevel = 4;
    s.players[1].furyLevel = 2;
    kit.use(s, REGENT, FE.FOOLS_CAP_ID, DRYADS);
    expect([s.players[0].rageDice, s.players[1].furyLevel]).toEqual([0, 3]);
    expect(grants(s, DRYADS).chargeRollModifier).toBe(1);
    const dryads = s.units[DRYADS]!;
    expect(chargeRestriction(scenario, s, dryads, 9)).toEqual([REGENT]);
    // "If possible": a roll that cannot reach the bearer is free.
    expect(chargeRestriction(scenario, s, dryads, 5)).toBeNull();
    expect(chargeReaches(scenario, s, dryads, 9)).toBe(true);
    s.phase = 'combat';
    expect(kit.mods(s, DRYADS, GHOULS)).toEqual([]);
    kit.near(s, REGENT, DRYADS, 1);
    expect(kit.mods(s, DRYADS, GHOULS)).toEqual(["hit:Fool's Cap=-1"]);
    expect(kit.mods(s, DRYADS, REGENT)).toEqual([]);
  });

  it('Flayed Flags: no Fight Through the Pain for enemies contesting an objective', () => {
    const s = kit.fresh([KING, DRYADS, DURTHU]);
    const o = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, KING, o.x, o.y + 9);
    placeUnit(scenario, s, DRYADS, o.x, o.y);
    placeUnit(scenario, s, DURTHU, 58, 42);
    const ctx = kit.use(s, KING, FE.FLAYED_FLAGS_ID);
    if (kit.question(s)) kit.answer(ctx, o.id);
    expect(grants(s, DRYADS).noFightThroughThePain).toBe(true);
    expect(grants(s, DURTHU).noFightThroughThePain).toBeUndefined();
    expect(s.effects!.find((e) => e.id === FE.FLAYED_FLAGS_ID)!.expires).toBe('startOfNextTurn');
  });

  it('Ring of Nightmarish Visions: a dice for each point of fury, 4+ or 3+ after a charge', () => {
    const s = kit.fresh([AXE, DURTHU], 'combat');
    kit.near(s, AXE, DURTHU, 1);
    s.players[0].furyLevel = 3;
    kit.use(s, AXE, FE.RING_ID, DURTHU, [3, 3, 4, 1]);
    expect(kit.hurt(s, DURTHU)).toBe(1);
    s.units[AXE]!.abilitiesUsed = [];
    s.units[AXE]!.charged = true;
    kit.use(s, AXE, FE.RING_ID, DURTHU, [3, 3, 2, 1, 1]);
    expect(kit.hurt(s, DURTHU)).toBe(3);
  });

  it('Charnel Vestments: Priest (1), or +1 to chanting rolls for a Priest', () => {
    const s = kit.fresh([HERALD, CARDINAL, DRYADS]);
    expect([HERALD, CARDINAL].map((id) => priestLevelOf(scenario, s.units[id]!))).toEqual([1, 1]);
    expect(grants(s, HERALD).chantingBonus).toBeUndefined();
    expect(grants(s, CARDINAL).chantingBonus).toBeGreaterThanOrEqual(1);
  });

  it('The Grisly Pennant: after a charge, a roll over the Control shames the target', () => {
    const s = kit.fresh([HAUNTER, GHOULS, DURTHU], 'combat');
    kit.near(s, HAUNTER, DURTHU, 1);
    expect(kit.targetsOf(s, HAUNTER, FE.PENNANT_ID)).toEqual([]);
    s.units[HAUNTER]!.charged = true;
    kit.use(s, HAUNTER, FE.PENNANT_ID, DURTHU, [1]);
    expect(kit.mods(s, DURTHU, GHOULS)).toEqual([]);
    s.units[HAUNTER]!.abilitiesUsed = [];
    kit.use(s, HAUNTER, FE.PENNANT_ID, DURTHU, [6]);
    expect(kit.mods(s, DURTHU, GHOULS)).toContain('hit:The Grisly Pennant=-1');
    expect(kit.mods(s, GHOULS, DURTHU)).toContain('hit:The Grisly Pennant=1');
  });

  it('The Splintered Femur: on a 2+ mortal damage, or 1 less power until your next turn', () => {
    const s = kit.fresh([INFERNAL, ALARIELLE], 'combat');
    kit.near(s, INFERNAL, ALARIELLE, 1);
    let ctx = kit.end(s, INFERNAL, FE.FEMUR_ID, ALARIELLE, [3]);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual(['hurt', 'dull']);
    kit.answer(ctx, 'dull');
    expect(s.units[ALARIELLE]!.powerLevelPenalty).toBe(1);
    s.round = 2;
    EXT.startOfTurn!(kit.ctx(s), 0);
    expect(s.units[ALARIELLE]!.powerLevelPenalty).toBeUndefined();
    s.stack = [];
    s.units[INFERNAL]!.abilitiesUsed = [];
    ctx = kit.end(s, INFERNAL, FE.FEMUR_ID, ALARIELLE, [2, 1, 1]);
    kit.answer(ctx, 'hurt');
    expect(kit.hurt(s, ALARIELLE)).toBe(2);
  });

  it('The Splintered Femur can banish a manifestation', () => {
    const s = kit.fresh([INFERNAL, ALARIELLE], 'combat');
    placeUnit(scenario, s, INFERNAL, 20, 22);
    placeUnit(scenario, s, ALARIELLE, 50, 5);
    const lore = Object.keys(scenario.profiles).find(
      (id) => scenario.profiles[id]!.isManifestation,
    )!;
    const thing = kit.summon(s, lore, 22, 22, ALARIELLE);
    const ctx = kit.end(s, INFERNAL, FE.FEMUR_ID, thing, [2]);
    kit.answer(ctx, 'banish');
    expect(s.units[thing]!.status).toBe('destroyed');
  });
});

describe('Noble Pursuits (FE4)', () => {
  it('Homage and Fealty: +1 to save for Serfs and Knights within 3" of each other', () => {
    const s = kit.fresh([GHOULS, HORRORS, GUARD, DRYADS]);
    beside(s, HORRORS, GHOULS);
    placeUnit(scenario, s, GUARD, 24, 24);
    const ctx = kit.ctx(s);
    EXT.startOfRound!(ctx, 0);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([HORRORS]);
    kit.answer(ctx, HORRORS);
    placeUnit(scenario, s, HORRORS, 20, 24);
    for (const id of [GHOULS, HORRORS]) {
      expect(kit.mods(s, DRYADS, id)).toEqual(['save:Homage and Fealty=1']);
    }
    placeUnit(scenario, s, HORRORS, 40, 5);
    expect(kit.mods(s, DRYADS, GHOULS)).toEqual([]);
    // It is asked about once a battle.
    s.stack = [];
    EXT.startOfRound!(kit.ctx(s), 0);
    expect(kit.question(s)).toBeUndefined();
  });

  it('Defenders of Chivalry: +1 Rend at a fury level of 7', () => {
    const s = kit.fresh([KNIGHTS, DRYADS], 'combat');
    const more = () => {
      const { printed, now } = melee(s, KNIGHTS, 'Grisly Lance');
      return now.rend - printed.rend;
    };
    s.players[0].furyLevel = 6;
    expect(more()).toBe(0);
    s.players[0].furyLevel = 7;
    expect(more()).toBe(1);
  });

  it('Loyal Squires: +2 to charge at an enemy a Varghulf fights', () => {
    const s = kit.fresh([HORRORS, VARGHULF, DRYADS, DURTHU], 'charge');
    kit.near(s, VARGHULF, DRYADS, 1);
    placeUnit(scenario, s, HORRORS, 20, 32);
    placeUnit(scenario, s, DURTHU, 50, 5);
    expect(kit.offers(s, HORRORS, FE.LOYAL_SQUIRES_ID)).toEqual([DRYADS]);
    kit.use(s, HORRORS, FE.LOYAL_SQUIRES_ID, DRYADS);
    expect(grants(s, HORRORS).chargeRollModifier).toBe(2);
    expect(chargeRestriction(scenario, s, s.units[HORRORS]!)).toEqual([DRYADS]);
  });
});
