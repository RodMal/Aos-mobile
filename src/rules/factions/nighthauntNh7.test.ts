import { describe, expect, it } from 'vitest';
import { FACTIONS, LORES } from '../../data/catalog.js';
import {
  abilityWeapon,
  getAbility,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { aliveCount, profileOf, unitDistance, unitsWithin } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { nighthauntKit, registersWarscrolls } from './nighthaunt.fixtures.js';
import { readState } from './nighthauntCore.js';
import * as NH from './nighthauntLores.js';

const kit = nighthauntKit([
  { name: 'Guardian of Souls', regiment: 0, general: true },
  { name: 'Chainrasps', regiment: 0 },
  { name: 'Hexwraiths', regiment: 0 },
  { name: 'Nagash, Supreme Lord of the Undead', regiment: 1 },
  { name: 'Lord Executioner', regiment: 1 },
]);
const { scenario, engine } = kit;
const [GUARDIAN, RASPS, HEXWRAITHS, NAGASH, EXECUTIONER] = ['0:0', '0:1', '0:2', '0:3', '0:4'];
const [ALARIELLE, DRYCHA, SPITES, DRYADS] = ['1:0', '1:3', '1:4', '1:6'] as const;

const place = (s: GameState) =>
  s.stack[s.stack.length - 1] as Extract<Frame, { t: 'place' }> | undefined;
const put = (s: GameState, id: string, x: number, y: number) => placeUnit(scenario, s, id, x, y);
const resolve = (s: GameState, id: string, caster: string, target?: string) => {
  const ctx = kit.ctx(s);
  const unit = s.units[caster]!;
  getAbility(id)!.resolve!({
    ctx,
    unit,
    ...(target ? { target: s.units[target]! } : {}),
    roll: 8,
  } as never);
  return ctx;
};
const targets = (s: GameState, unit: string, ability: string): string[] =>
  engine
    .unitOptions(s, unit)
    .flatMap((o) => (o.t === 'ability' && o.abilityId === ability ? (o.targets ?? []) : []));

/** Adds player 0's manifestation at x, y. */
const summon = (s: GameState, warscroll: string, x: number, y: number): string => {
  const profile = scenario.profiles[warscroll]!;
  const id = `0:man:${warscroll}`;
  s.units[id] = {
    id,
    owner: 0,
    profileId: warscroll,
    name: profile.name,
    armyIndex: 99,
    models: [{ x, y, rot: 0, alive: true }],
    damage: 0,
    status: 'battlefield',
    moved: null,
    charged: false,
    shot: false,
    fought: false,
    isManifestation: true,
    summonedBy: GUARDIAN,
  };
  s.unitOrder.push(id);
  return id;
};

describe('Nighthaunt lores (NH7)', () => {
  registersWarscrolls(['Mortalis Terminexus', 'Shyish Reaper', 'Vault of Souls'], 'nighthaunt');

  it('registers the spells of both lores', () => {
    const lores = LORES.filter((l) =>
      ['Lore of the Underworlds', 'Infernal Sorceries'].includes(l.name),
    );
    const spells = lores.flatMap((l) => l.abilities);
    expect(FACTIONS['nighthaunt']).toBeDefined();
    expect(spells).toHaveLength(6);
    for (const a of spells) {
      const def = getAbility(a.id)!;
      expect([a.name, def.name, def.bsdata, def.castingValue]).toEqual([
        a.name,
        a.name,
        true,
        Number(a.castingValue),
      ]);
    }
  });

  it('Fell Blades: an enemy the target fights alone has -1 to saves for the turn', () => {
    const s = kit.fresh([GUARDIAN, RASPS, HEXWRAITHS, DRYADS, SPITES]);
    put(s, GUARDIAN, 20, 28);
    put(s, HEXWRAITHS, 45, 40);
    kit.near(s, RASPS, DRYADS, 1);
    expect(targets(s, GUARDIAN, NH.FELL_BLADES_ID).sort()).toEqual([GUARDIAN, RASPS]);
    resolve(s, NH.FELL_BLADES_ID, GUARDIAN, RASPS);
    expect(s.effects!.at(-1)!.expires).toBe('startOfNextTurn');
    const fight = (at: string[]) => {
      const t = structuredClone(s);
      t.phase = 'combat';
      t.stack = [{ t: 'targets', unit: RASPS, mode: 'fight' }];
      kit.after(t, []);
      t.stack = [];
      kit.after(
        t,
        at.map((e) => kit.attacks(RASPS, e)),
      );
      return kit.mods(t, HEXWRAITHS, DRYADS);
    };
    expect(fight([DRYADS])).toContain('save:Fell Blades=-1');
    expect(fight([DRYADS, SPITES]).join()).not.toContain('Fell Blades');
  });

  it('Wrench Souls: a non-Hero Infantry unit makes a Normal Move or a Retreat at once', () => {
    const s = kit.fresh([GUARDIAN, RASPS, HEXWRAITHS, DRYADS]);
    put(s, GUARDIAN, 20, 28);
    put(s, HEXWRAITHS, 22, 33);
    put(s, RASPS, 20, 22);
    put(s, DRYADS, 50, 22);
    expect(targets(s, GUARDIAN, NH.WRENCH_SOULS_ID)).toEqual([RASPS]);
    const fight = structuredClone(s);
    resolve(s, NH.WRENCH_SOULS_ID, GUARDIAN, RASPS);
    expect(place(s)).toMatchObject({ unit: RASPS, reason: 'normal', allowance: 8 });
    kit.near(fight, RASPS, DRYADS, 1);
    resolve(fight, NH.WRENCH_SOULS_ID, GUARDIAN, RASPS);
    expect(place(fight)).toMatchObject({ unit: RASPS, reason: 'retreat' });
    expect(unitGrants(scenario, fight, fight.units[RASPS]!).cannotCharge).toBe(true);
  });

  it('Chains of Death: Strike-last for an enemy Hero within 18"', () => {
    const s = kit.fresh([GUARDIAN, DRYCHA, DRYADS]);
    kit.near(s, GUARDIAN, DRYCHA, 17);
    put(s, DRYADS, 24, 30);
    expect(targets(s, GUARDIAN, NH.CHAINS_OF_DEATH_ID)).toEqual([DRYCHA]);
    resolve(s, NH.CHAINS_OF_DEATH_ID, GUARDIAN, DRYCHA);
    expect(strikeOrder(scenario, s, s.units[DRYCHA]!)).toBe('strikeLast');
  });

  it('the lore is known to every Nighthaunt Wizard, and to no other unit', () => {
    const s = kit.fresh([GUARDIAN, NAGASH, EXECUTIONER]);
    const def = getAbility(NH.FELL_BLADES_ID)!;
    const can = (id: string) => def.canUse!(scenario, s, s.units[id]!);
    expect([GUARDIAN, NAGASH, EXECUTIONER].map((id) => can(id!))).toEqual([true, true, false]);
  });

  it('the summon spells set their manifestations up in range, the Reaper away from enemies', () => {
    for (const [ability, , warscroll, range, gap] of NH.SUMMONS) {
      const s = kit.fresh([GUARDIAN, DRYADS]);
      put(s, GUARDIAN, 20, 22);
      put(s, DRYADS, 45, 22);
      let up = false;
      for (let seed = 1; seed < 20 && !up; seed++) {
        const start = structuredClone(s);
        start.rng = seed * 7919;
        let r = engine.apply(start, { t: 'ability', unit: GUARDIAN, abilityId: ability });
        for (let i = 0; i < 6 && engine.decision(r.state)?.kind !== 'main'; i++)
          r = engine.apply(r.state, engine.defaultAction(r.state)!);
        const it = Object.values(r.state.units).find((u) => u.profileId === warscroll);
        if (it?.status !== 'battlefield') continue;
        up = true;
        expect(unitsWithin(scenario, it, r.state.units[GUARDIAN]!, range)).toBe(true);
        expect(unitDistance(scenario, it, r.state.units[DRYADS]!)).toBeGreaterThan(gap);
      }
      expect(up).toBe(true);
    }
  });
});

describe('Nighthaunt manifestations (NH7)', () => {
  it('Soulreaper: 2 more Almighty Reap attacks if it charged', () => {
    const s = kit.fresh([GUARDIAN]);
    const id = summon(s, NH.REAPER_WARSCROLL, 20, 20);
    const reap = profileOf(scenario, s.units[id]!).weapons.find((w) => w.name === 'Almighty Reap')!;
    const now = () => abilityWeapon(scenario, s, s.units[id]!, reap).attacks.plus;
    const before = now();
    s.units[id]!.charged = true;
    expect(now()).toBe(before + 2);
  });

  it('Keeper of Mortality: +1 to run and charge rolls, or Heal (3), on a 2+', () => {
    const s = kit.fresh([GUARDIAN, HEXWRAITHS]);
    const id = summon(s, NH.TERMINEXUS_WARSCROLL, 20, 20);
    put(s, GUARDIAN, 20, 22);
    put(s, HEXWRAITHS, 40, 40);
    // Offered by the engine too, not only by the pack.
    expect(targets(s, id, NH.KEEPER_ID)).toEqual([GUARDIAN]);
    s.units[GUARDIAN!]!.damage = 4;
    const heal = structuredClone(s);
    const miss = structuredClone(s);
    kit.use(miss, id, NH.KEEPER_ID, GUARDIAN, [1]);
    expect(miss.stack).toHaveLength(0);
    kit.answer(kit.use(s, id, NH.KEEPER_ID, GUARDIAN, [2]), 'speed');
    expect(unitGrants(scenario, s, s.units[GUARDIAN!]!)).toMatchObject({
      runRollModifier: 1,
      chargeRollModifier: 1,
    });
    kit.answer(kit.use(heal, id, NH.KEEPER_ID, GUARDIAN, [6]), 'heal');
    expect(heal.units[GUARDIAN!]!.damage).toBe(1);
  });

  it('Siphon Souls: a soul point for each model of either side slain within 12", up to 6', () => {
    const s = kit.fresh([RASPS!, DRYADS, SPITES]);
    const id = summon(s, NH.VAULT_WARSCROLL, 20, 20);
    put(s, DRYADS, 20, 26);
    put(s, RASPS!, 20, 14);
    put(s, SPITES, 50, 40);
    kit.after(s, []);
    expect(readState(s, 0).living).toBeDefined();
    const kill = (who: string, n: number) => {
      s.units[who]!.models.filter((m) => m.alive)
        .slice(-n)
        .forEach((m) => (m.alive = false));
      const e = { t: 'damage', unit: who, amount: n, slain: n, destroyed: false, source: 'x' };
      kit.after(s, [e as GameEvent]);
    };
    kill(DRYADS, 2);
    expect(NH.soulPoints(s.units[id]!)).toBe(2);
    kill(SPITES, 3);
    expect(NH.soulPoints(s.units[id]!)).toBe(2);
    kill(RASPS!, 1);
    expect(NH.soulPoints(s.units[id]!)).toBe(3);
    kill(DRYADS, 5);
    expect(NH.soulPoints(s.units[id]!)).toBe(6);
    expect(aliveCount(s.units[DRYADS]!)).toBe(3);
  });

  it('Soul Eruption: with 6 points, 6 dice for each enemy within 6", 1 damage per 4+', () => {
    const s = kit.fresh([RASPS!, DRYADS, ALARIELLE]);
    const id = summon(s, NH.VAULT_WARSCROLL, 20, 20);
    put(s, RASPS!, 5, 5);
    put(s, DRYADS, 20, 25);
    put(s, ALARIELLE, 50, 40);
    s.units[id]!.ext = { nighthaunt: { souls: 5 } };
    expect(kit.atEnd(s, id, NH.ERUPTION_ID)).toBeUndefined();
    s.units[id]!.ext = { nighthaunt: { souls: 6 } };
    kit.end(s, id, NH.ERUPTION_ID, id, [4, 5, 6, 1, 2, 3]);
    expect(kit.hurt(s, DRYADS)).toBe(3);
    expect(kit.hurt(s, ALARIELLE)).toBe(0);
    expect(NH.soulPoints(s.units[id]!)).toBe(0);
  });
});
