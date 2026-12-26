import { describe, expect, it } from 'vitest';
import { BLADES_OF_KHORNE_KHORNATE_LEGION } from '../../data/lists.js';
import { modelWeaponsOf } from '../../engine/modelWeapons.js';
import { profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { GameEvent, GameState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import { contestedObjective } from '../core/objectives.js';
import { charged, jawzKit, looks, registersWarscrolls } from './ironjawz.fixtures.js';
import { IRONJAWZ_EXTENSION as EXT, jawzMarks, momentumOf, stateOf } from './ironjawzCore.js';
import { TUSKS } from './ironjawzHeroes.js';
import * as IU from './ironjawzUnits.js';

const NAMES = [
  'Ardboyz',
  'Brutes',
  'Brutes (Scourge of Aqshy)',
  'Brute Ragerz',
  'Weirdbrute Wrekkaz',
  'Gore-gruntas',
  'Maw-grunta Gougers',
  "Maw-grunta with Hakkin' Krew",
  "Ironskull's Boyz",
  "Morgok's Krushas",
];
const units = [
  ...NAMES.map((name) => ({ name, regiment: 0 })),
  { name: 'Ardboy Big Boss', regiment: 0, general: true },
  { name: 'Tuskboss on Maw-grunta', regiment: 0 },
  { name: 'Brutes', regiment: 0, reinforced: true, weapons: { 'Gore-choppa': 1 } },
];
const kit = jawzKit(units);
const { scenario } = kit;
const { place, grants, weapon, declareFight, killed } = looks(kit);
const [ARDBOYZ, BRUTES, SOA, RAGERZ, WREKKAZ, GRUNTAS, GOUGERS, KREW, BOYZ, KRUSHAS] = NAMES.map(
  (_, i) => `0:${i}`,
) as [string, string, string, string, string, string, string, string, string, string];
const [BIG, TUSK, MANY] = ['0:10', '0:11', '0:12'] as const;
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;

describe('Ironjawz units (IJ6)', () => {
  registersWarscrolls(NAMES, 'ironjawz');

  it('1 in 5 Brutes has a Gore-choppa, or as many as the list says', () => {
    const s = kit.fresh([BRUTES, MANY]);
    const with_ = (id: string, name: string) => {
      const unit = s.units[id]!;
      const { warscrollId, weapons } = profileOf(scenario, unit);
      const w = weapons.find((x) => x.name === name)!;
      return [...modelWeaponsOf(warscrollId)!(scenario, unit, w)!];
    };
    expect(with_(BRUTES, 'Gore-choppa')).toEqual([1]);
    expect(with_(BRUTES, 'Brute Weapons')).toEqual([0, 2, 3, 4]);
    expect(with_(MANY, 'Gore-choppa')).toEqual([1]);
    expect(with_(MANY, 'Brute Weapons')).toHaveLength(9);
  });

  it('Ironskull’s Boyz and Morgok’s Krushas have one weapon for each model', () => {
    const s = kit.fresh([BOYZ, KRUSHAS]);
    for (const id of [BOYZ, KRUSHAS]) {
      const unit = s.units[id]!;
      const { warscrollId, weapons } = profileOf(scenario, unit);
      const carriers = weapons.map((w) => [...modelWeaponsOf(warscrollId)!(scenario, unit, w)!]);
      expect(carriers).toEqual(unit.models.map((_, i) => [i]));
    }
  });

  it('Shield Bash: a dice for each model within 3", 1 mortal damage on 6, or 5+ near the Big Boss', () => {
    const s = kit.fresh([ARDBOYZ, BIG, DURTHU], 'combat');
    kit.near(s, ARDBOYZ, DURTHU, 0.5);
    placeUnit(scenario, s, BIG, 55, 40);
    expect(kit.targetsOf(s, ARDBOYZ, IU.SHIELD_BASH_ID)).toEqual([DURTHU]);
    const bash = () => {
      s.units[ARDBOYZ]!.abilitiesUsed = [];
      const before = kit.hurt(s, DURTHU);
      const ctx = kit.use(s, ARDBOYZ, IU.SHIELD_BASH_ID, DURTHU, [6, 5]);
      const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Shield Bash');
      const dice = roll?.t === 'roll' ? roll.dice : [];
      return { dice, hurt: kit.hurt(s, DURTHU) - before };
    };
    const far = bash();
    expect(far.dice.length).toBeGreaterThan(1);
    expect(far.dice.length).toBeLessThanOrEqual(10);
    expect(far.hurt).toBe(far.dice.filter((d) => d === 6).length);
    const { x, y } = s.units[ARDBOYZ]!.models[0]!;
    placeUnit(scenario, s, BIG, x - 3, y);
    const near = bash();
    expect(near.hurt).toBe(near.dice.filter((d) => d >= 5).length);
  });

  it('Berserkers and Unleashed Rage: run and charge, and Strike-first after a charge', () => {
    const s = kit.fresh([RAGERZ, WREKKAZ, BRUTES, DRYADS]);
    expect([RAGERZ, WREKKAZ, BRUTES].map((u) => grants(s, u).runAndCharge)).toEqual([
      true,
      true,
      undefined,
    ]);
    expect(grants(s, RAGERZ).keywords).not.toContain('STRIKE-FIRST');
    for (const id of [RAGERZ, WREKKAZ]) s.units[id]!.charged = true;
    expect(grants(s, RAGERZ).keywords).toContain('STRIKE-FIRST');
    expect(grants(s, WREKKAZ).keywords).not.toContain('STRIKE-FIRST');
  });

  it("You Messin'?: enemies with 1 or 2 Health in combat with them contest nothing", () => {
    const s = kit.fresh([BRUTES, DRYADS, DURTHU]);
    const { x, y } = scenario.battlefield.objectives[0]!;
    const contests = (id: string) =>
      s.units[id]!.models.some((_, i) => contestedObjective(scenario, s.units[id]!, i, s) !== null);
    placeUnit(scenario, s, DRYADS, x, y);
    placeUnit(scenario, s, BRUTES, 5, 5);
    expect(contests(DRYADS)).toBe(true);
    kit.near(s, DRYADS, BRUTES, 1, x, y);
    expect(contests(DRYADS)).toBe(false);
    kit.near(s, DURTHU, BRUTES, 1, x, y);
    expect(contests(DURTHU)).toBe(true);
  });

  it('You Call Dat A Punch?: once a turn, +1 to hit and wound a unit that attacked them', () => {
    const s = kit.fresh([SOA, BRUTES, DURTHU, ALARIELLE], 'combat');
    const w = profileOf(scenario, s.units[DURTHU]!).weapons[0]!;
    const asked = (target: string) =>
      EXT.enemyAttackOptions!(scenario, s, s.units[DURTHU]!, 'fight', [{ weaponId: w.id, target }]);
    expect(asked(BRUTES)).toEqual([]);
    expect(asked(SOA)).toMatchObject([{ unit: SOA, targets: [DURTHU], cost: 0 }]);
    EXT.useAbility!(kit.ctx(s), {
      t: 'ability',
      unit: SOA,
      abilityId: IU.CALL_DAT_A_PUNCH_ID,
      target: DURTHU,
    });
    expect(kit.mods(s, SOA, DURTHU)).toEqual([
      'hit:You Call Dat A Punch?=1',
      'wound:You Call Dat A Punch?=1',
    ]);
    expect(kit.mods(s, SOA, ALARIELLE)).toEqual([]);
    expect(asked(SOA)).toEqual([]);
  });

  it('Gore-grunta Charge: D3 mortal damage on a 2+ after a charge, 1 more on Cavalry', () => {
    const hit = (k: typeof kit, foe: string, die: number) => {
      const s = k.fresh([GRUNTAS, foe], 'charge');
      k.near(s, GRUNTAS, foe, 0.5);
      expect(k.offers(s, GRUNTAS, IU.GORE_GRUNTA_CHARGE_ID)).toBeUndefined();
      s.units[GRUNTAS]!.charged = true;
      k.use(s, GRUNTAS, IU.GORE_GRUNTA_CHARGE_ID, foe, [die]);
      return k.hurt(s, foe);
    };
    expect([hit(kit, DURTHU, 1), hit(kit, DURTHU, 3)]).toEqual([0, 3]);
    const khorne = jawzKit(units, {}, BLADES_OF_KHORNE_KHORNATE_LEGION);
    const cavalry = khorne.scenario.armies[1].units.findIndex((u) =>
      u.profile.keywords.includes('CAVALRY'),
    );
    if (cavalry >= 0) expect(hit(khorne, `1:${cavalry}`, 2)).toBe(3);
  });
});

describe('Maw-gruntas (IJ6)', () => {
  const damage = (s: GameState, id: string) => {
    const { printed, now } = weapon(s, id, TUSKS);
    return now.damage.plus - printed.damage.plus;
  };

  it('Unstoppable Momentum: 1 for a charge, 2 for a run, 3 at most, 1 lost each round', () => {
    for (const id of [GOUGERS, KREW, TUSK]) {
      const s = kit.fresh([id, BRUTES, DRYADS], 'movement');
      kit.after(s, [charged(id, [3, 3]), charged(BRUTES, [3, 3])]);
      expect([momentumOf(s, s.units[id]!), damage(s, id)]).toEqual([1, 1]);
      kit.after(s, [{ t: 'moved', unit: id, kind: 'run', dice: [3], distance: 8 }]);
      expect(damage(s, id)).toBe(3);
      kit.after(s, [charged(id, [3, 3])]);
      expect(damage(s, id)).toBe(3);
      EXT.endOfRound!(kit.ctx(s), 0);
      expect(damage(s, id)).toBe(2);
      expect(momentumOf(s, s.units[BRUTES]!)).toBe(0);
    }
  });

  it("a unit's panel shows its momentum and its Waaagh! tokens", () => {
    const s = kit.fresh([GOUGERS, BRUTES]);
    stateOf(s, 0).momentum = { [GOUGERS]: 2 };
    stateOf(s, 0).tokens = { [GOUGERS]: 1 };
    expect(jawzMarks(s, s.units[GOUGERS]!)).toEqual(['Momentum 2', 'Waaagh! tokens 1']);
    expect(jawzMarks(s, s.units[BRUTES]!)).toEqual([]);
  });

  it('Unstoppable Momentum: a Redeploy is a Run ability too', () => {
    const s = kit.fresh([GOUGERS, DRYADS], 'movement', 1);
    kit.after(s, [{ t: 'command', player: 0, command: 'redeploy', unit: GOUGERS }]);
    expect(damage(s, GOUGERS)).toBe(2);
  });

  it('Flattened into the Mud: a roll plus its momentum of 5+ gives Strike-last', () => {
    const s = kit.fresh([GOUGERS, DRYADS], 'combat');
    kit.near(s, GOUGERS, DRYADS, 0.5);
    expect(kit.targetsOf(s, GOUGERS, IU.FLATTENED_ID)).toEqual([]);
    s.units[GOUGERS]!.charged = true;
    stateOf(s, 0).momentum = { [GOUGERS]: 2 };
    kit.use(s, GOUGERS, IU.FLATTENED_ID, DRYADS, [2]);
    expect(grants(s, DRYADS).keywords).not.toContain('STRIKE-LAST');
    s.units[GOUGERS]!.abilitiesUsed = [];
    s.players[0].usedOncePerTurn = [];
    kit.use(s, GOUGERS, IU.FLATTENED_ID, DRYADS, [3]);
    expect(grants(s, DRYADS).keywords).toContain('STRIKE-LAST');
  });

  it('Carve a Path: out of combat through every model, D3 on each unit crossed, 2 momentum', () => {
    const s = kit.fresh([KREW, BRUTES, DRYADS], 'movement');
    placeUnit(scenario, s, DRYADS, 30, 8);
    expect(kit.offered(s, KREW)).not.toContain(IU.CARVE_A_PATH_ID);
    kit.near(s, KREW, DRYADS, 0.5);
    placeUnit(scenario, s, BRUTES, 5, 5);
    kit.use(s, KREW, IU.CARVE_A_PATH_ID);
    expect(place(s)).toMatchObject({
      reason: 'normal',
      allowance: 10,
      leaveCombat: true,
      crossDamage: 'Carve a Path',
    });
    // Straight through the Dryads: it may pass, but not end within 3" of them.
    const from = s.units[KREW]!.models[0]!;
    const beyond = kit.wrong(s, from.x + 10, from.y);
    expect(beyond.join()).not.toContain('pass');
    const into = kit.wrong(s, from.x + 1, from.y);
    expect(into).not.toEqual([]);
    s.stack = [];
    kit.after(s, []);
    expect(momentumOf(s, s.units[KREW]!)).toBe(2);
    expect(s.effects!.some((e) => e.name === 'Carve a Path')).toBe(false);
    // It was the unit's move of the phase.
    expect(kit.offered(s, KREW)).not.toContain(IU.CARVE_A_PATH_ID);
  });

  it('Carve a Path: the whole move in the engine, its damage included', () => {
    const s = kit.fresh([KREW, DURTHU], 'movement');
    kit.near(s, KREW, DURTHU, 0.5, 20, 22);
    const used = kit.engine.apply(s, { t: 'ability', unit: KREW, abilityId: IU.CARVE_A_PATH_ID });
    const { x, y } = used.state.units[KREW]!.models[0]!;
    let seen: GameEvent[] = [];
    for (let angle = 0; angle < 360 && seen.length === 0; angle += 15) {
      const a = (angle * Math.PI) / 180;
      const to = kit.at(used.state, KREW, x + 9.9 * Math.cos(a), y + 9.9 * Math.sin(a));
      if (kit.engine.checkPlacement(used.state, to).length > 0) continue;
      const done = kit.engine.apply(used.state, { t: 'place', placement: to });
      expect(done.state.units[KREW]!.moved).toBe('normal');
      expect(momentumOf(done.state, done.state.units[KREW]!)).toBe(2);
      seen = done.events;
    }
    expect(seen.length).toBeGreaterThan(0);
  });
});

describe('the two named warbands (IJ6)', () => {
  it("Dead 'Ard: -1 to wound for attacks on Ironskull's Boyz", () => {
    const s = kit.fresh([BOYZ, DURTHU], 'combat');
    const w = profileOf(scenario, s.units[DURTHU]!).weapons[0]!;
    const mods = attackModifiers(scenario, s, {
      attacker: s.units[DURTHU]!,
      target: s.units[BOYZ]!,
      weapon: w,
      mode: 'fight',
    });
    expect(mods).toContainEqual(expect.objectContaining({ stat: 'wound', value: -1 }));
  });

  it('In Their Element: +1 to wound for the battle once they have destroyed a Monster', () => {
    const s = kit.fresh([KRUSHAS, DURTHU, DRYADS], 'combat');
    declareFight(s, KRUSHAS);
    kit.after(s, [killed(s, KRUSHAS, DRYADS)]);
    expect(kit.mods(s, KRUSHAS, DURTHU).join()).not.toContain('In Their Element');
    kit.after(s, [killed(s, KRUSHAS, DURTHU)]);
    kit.after(s, [killed(s, KRUSHAS, DURTHU)]);
    const mine = kit.mods(s, KRUSHAS, DURTHU).filter((m) => m.includes('In Their Element'));
    expect(mine).toEqual(['wound:In Their Element=1']);
  });
});
