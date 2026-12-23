import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  getAbility,
  hitRetaliation,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { weaponTargets } from '../../engine/combat.js';
import { profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import { attackModifiers, sumModifiers } from '../core/modifiers.js';
import * as H from './idonethHeroes.js';
import { carry, FINDER_OF_WAYS_ID } from './idoneth.js';
import { idonethKit, notes } from './idoneth.fixtures.js';
import { IDONETH_EXTENSION as EXT, stateOf } from './idonethCore.js';
import { registersWarscrolls } from './khazaliteHolds.fixtures.js';

const NAMES = [
  'Isharann Soulscryer',
  'Akhelian King',
  'Eidolon of Mathlann, Aspect of the Storm',
  'Volturnos, High King of the Deep',
  'Lotann, Warden of the Soul Ledgers',
  'Ikon of the Sea',
  'Isharann Tidecaster (Scourge of Aqshy)',
  'Akhelian Thrallmaster',
  'Eidolon of Mathlann, Aspect of the Sea',
  'Isharann Tidecaster',
  'Isharann Soulrender',
  'Mathaela, Oracle of the Abyss',
  'Ikon of the Storm',
];
const kit = idonethKit([
  ...NAMES.map((name, i) => ({
    name,
    regiment: Math.floor(i / 4),
    ...(i === 0 ? { general: true } : {}),
  })),
  { name: 'Namarti Thralls', regiment: 3 },
  { name: 'Namarti Reavers', regiment: 3 },
  { name: 'Akhelian Allopex', regiment: 3 },
]);
const { scenario } = kit;
const ids = Array.from({ length: 16 }, (_, i) => `0:${i}`);
const [SCRYER, KING, STORM, VOLTURNOS, LOTANN, SEA_IKON, AQSHY_CASTER, MASTER] = ids as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const [SEA, CASTER, RENDER, MATHAELA, STORM_IKON, THRALLS, REAVERS, ALLOPEX] = ids.slice(8) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const [ALARIELLE, DURTHU, WARSONG, DRYADS] = ['1:0', '1:2', '1:5', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);
const weapon = (s: GameState, id: string, name?: string) => {
  const w = profileOf(scenario, s.units[id]!).weapons.find((x) =>
    name ? x.name === name : x.kind === 'melee',
  )!;
  return { printed: w, now: abilityWeapon(scenario, s, s.units[id]!, w) };
};
const modsOf = (s: GameState, attacker: string, target: string, name?: string) =>
  attackModifiers(scenario, s, {
    attacker: s.units[attacker]!,
    target: s.units[target]!,
    weapon: weapon(s, attacker, name).printed,
    mode: 'fight',
  })
    .filter((m) => m.source !== 'Ferocious Predators' && m.source !== 'Charge')
    .map((m) => `${m.stat}:${m.source}=${m.value}`);
const far = (s: GameState, id: string, y = 40) => placeUnit(scenario, s, id, 55, y);

describe('Idoneth heroes (ID5)', () => {
  registersWarscrolls(NAMES, 'idoneth-deepkin');

  it('Finder of Ways: units set up again can come wholly within 12" of the Soulscryer', () => {
    const s = kit.fresh([SCRYER, THRALLS, DRYADS]);
    placeUnit(scenario, s, SCRYER, 30, 22);
    placeUnit(scenario, s, DRYADS, 30, 36);
    placeUnit(scenario, s, THRALLS, 5, 5);
    const ctx = kit.ctx(s);
    carry(ctx, 0, [THRALLS], 'edge');
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([SCRYER]);
    kit.answer(ctx, SCRYER);
    expect(place(s)).toMatchObject({
      unit: THRALLS,
      minEnemyGap: 7,
      relocate: { kind: 'emerge', target: SCRYER, reach: 12 },
    });
    expect(kit.wrong(s, 30, 18)).toEqual([]);
    expect(kit.wrong(s, 30, 3)).not.toEqual([]);
    s.stack = [];
    carry(ctx, 0, [THRALLS], 'edge');
    kit.answer(ctx);
    expect(place(s)).toMatchObject({ minEnemyGap: 9, relocate: { kind: 'edge', reach: 7 } });
    // It cannot guide itself.
    s.stack = [];
    carry(ctx, 0, [SCRYER], 'edge');
    expect(place(s).unit).toBe(SCRYER);
    expect(getAbility(FINDER_OF_WAYS_ID)!.kind).toBe('activated');
  });

  it('Wave Rider: after a charge, D3 on a 2+, and +1 Rend for the Royal Weapons at that unit', () => {
    const s = kit.fresh([KING, DRYADS, DURTHU], 'charge');
    kit.near(s, KING, DRYADS, 0.5);
    expect(kit.offered(s, KING)).not.toContain(H.WAVE_RIDER_ID);
    s.units[KING]!.charged = true;
    kit.use(s, KING, H.WAVE_RIDER_ID, DRYADS, [1]);
    expect(kit.hurt(s, DRYADS)).toBe(0);
    s.units[KING]!.abilitiesUsed = [];
    kit.use(s, KING, H.WAVE_RIDER_ID, DRYADS, [2]);
    expect(kit.hurt(s, DRYADS)).toBe(2);
    expect(modsOf(s, KING, DRYADS, 'Akhelian Royal Weapons')).toEqual(['rend:Wave Rider=1']);
    expect(modsOf(s, KING, DURTHU, 'Akhelian Royal Weapons')).toEqual([]);
    expect(modsOf(s, KING, DRYADS, "Deepmare's Fangs, Talons and Lashing Tails")).toEqual([]);
  });

  it('Crest of the Wave: +1 Rend for other units at enemies in combat with a King that charged', () => {
    const s = kit.fresh([KING, THRALLS, DRYADS, DURTHU], 'combat');
    kit.near(s, KING, DRYADS, 1);
    far(s, DURTHU);
    expect(() => kit.use(s, KING, H.CREST_OF_THE_WAVE_ID)).toThrow();
    s.units[KING]!.charged = true;
    kit.use(s, KING, H.CREST_OF_THE_WAVE_ID);
    expect(modsOf(s, THRALLS, DRYADS)).toEqual(['rend:Anti-X=1', 'rend:Crest of the Wave=1']);
    expect(modsOf(s, THRALLS, DURTHU)).not.toContain('rend:Crest of the Wave=1');
    expect(modsOf(s, KING, DRYADS, 'Akhelian Royal Weapons')).toEqual([]);
  });

  it('Drench With Hate: +1 to wound in combat wholly within 12" of the Eidolon', () => {
    const s = kit.fresh([STORM, THRALLS, REAVERS, DRYADS], 'combat');
    kit.near(s, STORM, THRALLS, 2);
    far(s, REAVERS);
    expect(modsOf(s, THRALLS, DRYADS)).toContain('wound:Drench With Hate=1');
    expect(modsOf(s, STORM, DRYADS)).toContain('wound:Drench With Hate=1');
    expect(modsOf(s, REAVERS, DRYADS).join()).not.toContain('Drench');
    expect(kit.mods(s, REAVERS, DRYADS, 'shoot').join()).not.toContain('Drench');
  });

  it('Crashing Upon the Foe: it retreats unharmed and can still charge', () => {
    const s = kit.fresh([STORM, THRALLS]);
    expect(grants(s, STORM)).toMatchObject({ retreatAndCharge: true, noRetreatDamage: true });
    expect(grants(s, THRALLS).retreatAndCharge).toBeUndefined();
  });

  it('Pulled Into the Depths: on a 3+ an enemy Hero in combat has Strike-last', () => {
    const s = kit.fresh([STORM, DURTHU, WARSONG, DRYADS], 'charge', 1);
    kit.near(s, STORM, WARSONG, 1);
    kit.near(s, WARSONG, DRYADS, 0.5, s.units[WARSONG]!.models[0]!.x, 22);
    placeUnit(scenario, s, DURTHU, 55, 5);
    expect(() => kit.use(s, STORM, H.PULLED_INTO_THE_DEPTHS_ID, DRYADS)).toThrow();
    kit.use(s, STORM, H.PULLED_INTO_THE_DEPTHS_ID, WARSONG, [3]);
    expect(strikeOrder(scenario, s, s.units[WARSONG]!)).toBe('strikeLast');
  });

  it('First Among Akhelians: +1 to hit in combat for other Akhelian units within 12"', () => {
    const s = kit.fresh([VOLTURNOS, KING, THRALLS, DRYADS], 'combat');
    kit.near(s, VOLTURNOS, KING, 2);
    kit.near(s, VOLTURNOS, THRALLS, 3);
    const hit = 'hit:First Among Akhelians=1';
    expect(modsOf(s, KING, DRYADS, 'Akhelian Royal Weapons')).toContain(hit);
    expect(modsOf(s, VOLTURNOS, DRYADS)).not.toContain(hit);
    expect(modsOf(s, THRALLS, DRYADS)).not.toContain(hit);
  });

  it("Cealith, the High King's Shield: Ward (3+) against spells, prayers and manifestations", () => {
    expect(grants(kit.fresh([VOLTURNOS]), VOLTURNOS).magicWard).toBe(3);
  });

  it('Supreme Lord of Tides: +1 Attacks for up to 3 other units, once a battle', () => {
    const s = kit.fresh([VOLTURNOS, KING, THRALLS, REAVERS, DRYADS], 'combat');
    kit.near(s, VOLTURNOS, KING, 2);
    kit.near(s, VOLTURNOS, THRALLS, 3);
    far(s, REAVERS);
    const ctx = kit.use(s, VOLTURNOS, H.SUPREME_LORD_OF_TIDES_ID);
    expect(
      kit
        .question(s)!
        .options.map((o) => o.id)
        .sort(),
    ).toEqual([THRALLS, KING].sort());
    kit.answer(ctx, THRALLS, KING);
    const plus = (id: string, name?: string) => {
      const w = weapon(s, id, name);
      return w.now.attacks.plus - w.printed.attacks.plus;
    };
    expect(plus(THRALLS)).toBe(1);
    expect(plus(KING, 'Akhelian Royal Weapons')).toBe(1);
    expect(plus(KING, "Deepmare's Fangs, Talons and Lashing Tails")).toBe(0);
    s.round += 1;
    expect(() => kit.use(s, VOLTURNOS, H.SUPREME_LORD_OF_TIDES_ID)).toThrow();
  });

  it('Fount of Willpower: a soul-quota token re-rolls a casting roll near Lotann, once a turn', () => {
    const s = kit.fresh([LOTANN, CASTER, SEA]);
    kit.near(s, LOTANN, CASTER, 5);
    expect(H.tidesOf(scenario, s, s.units[LOTANN]!)).toEqual([
      `Soul-quota tokens: ${H.soulTokens(s, 0)}`,
    ]);
    kit.near(s, LOTANN, SEA, 3);
    const ctx = kit.ctx(s);
    const reroll = (id: string) => EXT.castReroll!(ctx, s.units[id]!);
    expect(reroll(CASTER)).toBeNull();
    stateOf(s, 0).souls = 2;
    expect(reroll(SEA)).toBeNull();
    expect(reroll(CASTER)).toBe('Fount of Willpower');
    expect(H.soulTokens(s, 0)).toBe(1);
    expect(reroll(LOTANN)).toBeNull();
  });

  it('Catalogue of Souls: a token for each enemy unit destroyed', () => {
    const s = kit.fresh([LOTANN, DRYADS]);
    const event = (unit: string, destroyed: boolean) =>
      ({ t: 'damage', unit, amount: 1, slain: 1, destroyed, source: 'x' }) as const;
    kit.after(s, [event(DRYADS, false), event(LOTANN, true), event('1:terrain', true)]);
    expect(H.soulTokens(s, 0)).toBe(0);
    kit.after(s, [event(DRYADS, true)]);
    expect(H.soulTokens(s, 0)).toBe(1);
  });

  it('Empowered by Memory: Crit (Auto-wound) for the melee weapons of a unit within 18"', () => {
    const s = kit.fresh([LOTANN, THRALLS, REAVERS, DRYADS]);
    kit.near(s, LOTANN, THRALLS, 10);
    far(s, REAVERS);
    far(s, DRYADS, 5);
    expect(kit.offers(s, LOTANN, H.EMPOWERED_BY_MEMORY_ID)!.sort()).toEqual(
      [LOTANN, THRALLS].sort(),
    );
    kit.cast(s, LOTANN, H.EMPOWERED_BY_MEMORY_ID, THRALLS);
    expect(weapon(s, THRALLS).now.abilities).toContainEqual({ t: 'critAutoWound' });
  });

  it('The Surging Sea: 1 more charge dice for the Ikon and a unit beside it', () => {
    const s = kit.fresh([SEA_IKON, THRALLS, REAVERS, DRYADS], 'charge');
    kit.near(s, SEA_IKON, THRALLS, 2);
    far(s, REAVERS);
    const ctx = kit.use(s, SEA_IKON, H.THE_SURGING_SEA_ID);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([THRALLS]);
    kit.answer(ctx, THRALLS);
    for (const id of [SEA_IKON, THRALLS]) {
      expect(grants(s, id).chargeExtraDie).toBe('The Surging Sea');
    }
    expect(grants(s, REAVERS).chargeExtraDie).toBeUndefined();
  });

  it('Rapid Approach: the Ikon of the Sea can run and charge', () => {
    expect(grants(kit.fresh([SEA_IKON]), SEA_IKON).runAndCharge).toBe(true);
  });

  it('Master of the Ethersea (Scourge of Aqshy): Torrent, Protection or Frenzy on 1 unit', () => {
    const start = (dice: number[] = [], target = THRALLS) => {
      const s = kit.fresh([AQSHY_CASTER, CASTER, THRALLS, ALLOPEX, DRYADS]);
      kit.near(s, AQSHY_CASTER, target, 2);
      far(s, DRYADS);
      return { s, ctx: kit.use(s, AQSHY_CASTER, H.ETHERSEA_UNIT_ID, target, dice) };
    };
    const torrent = start();
    kit.answer(torrent.ctx, `torrent#${weapon(torrent.s, THRALLS).printed.id}`);
    expect(weapon(torrent.s, THRALLS).now.abilities).toContainEqual({ t: 'crit2Hits' });
    // The two Tidecasters share the ability's limit.
    expect(kit.offered(torrent.s, CASTER)).not.toContain(H.ETHERSEA_ARMY_ID);
    const waves = start();
    kit.answer(waves.ctx, 'protection');
    expect([grants(waves.s, THRALLS).ward, grants(waves.s, AQSHY_CASTER).ward]).toEqual([5, 5]);
    far(waves.s, THRALLS);
    expect(grants(waves.s, THRALLS).ward).toBeUndefined();
    const frenzy = start();
    kit.answer(frenzy.ctx, 'frenzy');
    const { s } = frenzy;
    const back = (mode: 'fight' | 'shoot') =>
      hitRetaliation(scenario, s, s.units[THRALLS]!, s.units[DRYADS]!, mode, [1, 1, 4]).reduce(
        (n, r) => n + r.amount,
        0,
      );
    expect([back('fight'), back('shoot')]).toEqual([2, 0]);
    // Other units need the ritual roll.
    expect(kit.question(start([2], ALLOPEX).s)).toBeUndefined();
    expect(kit.question(start([3], ALLOPEX).s)).toBeDefined();
  });

  it('Thrallmaster: Namarti Thralls beside him fight straight after he has', () => {
    const s = kit.fresh([MASTER, THRALLS, DRYADS], 'combat');
    kit.near(s, MASTER, DRYADS, 0.5);
    placeUnit(scenario, s, THRALLS, 20, 26);
    s.players[0].usedOncePerTurn = ['1fbe-750e-1ee9-8f54'];
    s.units[MASTER]!.fought = true;
    s.units[THRALLS]!.charged = true;
    s.stack = [{ t: 'targets', unit: MASTER, mode: 'fight' }];
    const ctx = kit.ctx(s);
    EXT.afterActionChoices!(ctx, 0);
    expect(kit.question(s)).toMatchObject({ title: 'Thrallmaster' });
    kit.answer(ctx, THRALLS);
    s.stack = [];
    kit.after(s, []);
    expect(place(s)).toMatchObject({ unit: THRALLS, reason: 'pileIn' });
    expect(weapon(s, THRALLS).now.attacks).toEqual(weapon(s, THRALLS).printed.attacks);
  });

  it('Akhelian Insights: Crit (2 Hits) for Namarti melee weapons near the Thrallmaster in combat', () => {
    const s = kit.fresh([MASTER, THRALLS, REAVERS], 'combat');
    kit.near(s, MASTER, THRALLS, 2);
    far(s, REAVERS);
    expect(weapon(s, THRALLS).now.abilities).toContainEqual({ t: 'crit2Hits' });
    expect(weapon(s, REAVERS).now).toEqual(weapon(s, REAVERS).printed);
    expect(weapon(s, MASTER).now).toEqual(weapon(s, MASTER).printed);
  });

  it('Dormant Energies: +1 to the casting rolls of the Eidolon of the Sea', () => {
    const s = kit.fresh([SEA, CASTER]);
    expect(grants(s, SEA).castingRollBonus).toBe(1);
    expect(grants(s, CASTER).castingRollBonus).toBeUndefined();
  });

  it('Tranquillity of the Abyss: no negative control score modifiers within 12"', () => {
    const s = kit.fresh([SEA, THRALLS, REAVERS]);
    kit.near(s, SEA, THRALLS, 2);
    far(s, REAVERS);
    expect(grants(s, THRALLS).ignoreNegativeControlScore).toBe(true);
    expect(grants(s, REAVERS).ignoreNegativeControlScore).toBeUndefined();
  });

  it('Vengeful Waves: if it has not charged, on a 3+ an enemy in combat has no commands', () => {
    const s = kit.fresh([SEA, DRYADS], 'charge', 1);
    kit.near(s, SEA, DRYADS, 1);
    s.units[SEA]!.charged = true;
    expect(() => kit.use(s, SEA, H.VENGEFUL_WAVES_ID, DRYADS)).toThrow();
    s.units[SEA]!.charged = false;
    kit.use(s, SEA, H.VENGEFUL_WAVES_ID, DRYADS, [3]);
    expect(grants(s, DRYADS).cannotUseCommands).toBe(true);
  });

  it('Tsunami of Terror: -1 to save against combat attacks for up to 3 enemies within 12"', () => {
    const s = kit.fresh([SEA, THRALLS, DRYADS, DURTHU, ALARIELLE]);
    kit.near(s, SEA, DRYADS, 11);
    kit.near(s, SEA, DURTHU, 10);
    far(s, ALARIELLE);
    expect(kit.offers(s, SEA, H.TSUNAMI_OF_TERROR_ID)!.sort()).toEqual([DURTHU, DRYADS]);
    kit.cast(s, SEA, H.TSUNAMI_OF_TERROR_ID, [DRYADS, DURTHU]);
    for (const id of [DRYADS, DURTHU]) {
      expect(modsOf(s, THRALLS, id)).toContain('save:Tsunami of Terror=-1');
      expect(kit.mods(s, REAVERS, id, 'shoot').join()).not.toContain('Tsunami');
    }
    const w = weapon(s, THRALLS).printed;
    expect(sumModifiers([{ stat: 'save', value: -1, source: 'x' }], w).save).toBe(-1);
  });

  it('Master of the Ethersea: Creeping Mist, Surging Stream or Spiteful Riptide for the army', () => {
    const start = (pick: string, dice = [3]) => {
      const s = kit.fresh([CASTER, REAVERS, DRYADS, DURTHU]);
      far(s, DRYADS);
      const ctx = kit.use(s, CASTER, H.ETHERSEA_ARMY_ID, undefined, dice);
      const q = kit.question(s);
      const id = q?.options.find((o) => o.label === pick)?.id;
      if (id) kit.answer(ctx, id);
      return { s, q };
    };
    expect(start('Surging Stream', [2]).q).toBeUndefined();
    expect(grants(start('Surging Stream').s, REAVERS)).toMatchObject({
      runRollModifier: 1,
      chargeRollModifier: 1,
    });
    const mist = start('Creeping Mist').s;
    expect(grants(mist, REAVERS).shotOnlyWithin).toBe(12);
    const rip = start('Spiteful Riptide').s;
    Object.assign(rip, { phase: 'movement', active: 1 });
    kit.near(rip, REAVERS, DRYADS, 1);
    rip.units[DRYADS]!.setUpThisTurn = false;
    const move: Place = { t: 'place', unit: DRYADS, reason: 'retreat', allowance: 9, dice: [] };
    rip.stack = [move];
    const x = rip.units[DRYADS]!.models[0]!.x;
    const { events } = kit.engine.apply(rip, {
      t: 'place',
      placement: kit.at(rip, DRYADS, x + 5, 22),
    });
    const labels = events.flatMap((e) => (e.t === 'roll' ? [e.label] : [])).join();
    expect(labels).toContain('Spiteful Riptide');
  });

  it('Creeping Mist: no shooting at the army from more than 12" away', () => {
    const archers = idonethKit(
      [{ name: 'Isharann Tidecaster', regiment: 0, general: true }],
      {},
      {
        id: 'foe',
        title: 'foe',
        faction: 'idoneth-deepkin',
        formation: 'Akhelian Beastmasters',
        tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
        units: [{ name: 'Akhelian Leviadon', regiment: 0, general: true }],
      },
    );
    const s = archers.fresh(['0:0', '1:0'], 'shooting', 1);
    const shots = (gap: number) => {
      archers.near(s, '0:0', '1:0', gap);
      return weaponTargets(archers.scenario, s, s.units['1:0']!, 'shoot').length;
    };
    expect([shots(11), shots(14)]).toEqual([1, 1]);
    s.effects!.push({
      id: `${H.ETHERSEA_ARMY_ID}:mist`,
      name: 'Creeping Mist',
      sourceUnit: '0:0',
      targetUnit: '0:mist',
      owner: 0,
      expires: 'startOfNextTurn',
    });
    expect([shots(11), shots(14)]).toEqual([1, 0]);
  });

  it('Lurelight: D3 slain models return to up to 3 Namarti units within 12", on a 2+', () => {
    const s = kit.fresh([RENDER, THRALLS, REAVERS, DRYADS], 'end', 1);
    kit.near(s, RENDER, THRALLS, 2);
    kit.near(s, RENDER, REAVERS, 3, 20, 26);
    far(s, DRYADS);
    expect(kit.atEnd(s, RENDER, H.LURELIGHT_ID)).toBeUndefined();
    const slay = (id: string, n: number) => {
      const unit = s.units[id]!;
      for (const m of unit.models.slice(-n)) m.alive = false;
      return () => unit.models.filter((m) => m.alive).length;
    };
    const [thralls, reavers] = [slay(THRALLS, 5), slay(REAVERS, 3)];
    const before = [thralls(), reavers()];
    kit.end(s, RENDER, H.LURELIGHT_ID, RENDER, [3, 1]);
    expect([thralls() - before[0]!, reavers() - before[1]!]).toEqual([3, 0]);
    // The same unit once per turn.
    s.units[RENDER]!.abilitiesUsed = [];
    expect(kit.atEnd(s, RENDER, H.LURELIGHT_ID)).toBeUndefined();
  });

  it("Hangman's Knot: 2D6 over an enemy Hero's Health destroys it", () => {
    const s = kit.fresh([RENDER, WARSONG, DRYADS], 'combat');
    kit.near(s, RENDER, WARSONG, 1);
    kit.near(s, RENDER, DRYADS, 2);
    expect(kit.targetsOf(s, RENDER, H.HANGMANS_KNOT_ID)).toEqual([WARSONG]);
    const { health } = profileOf(scenario, s.units[WARSONG]!);
    kit.use(s, RENDER, H.HANGMANS_KNOT_ID, WARSONG, [health - 6, 6]);
    expect(s.units[WARSONG]!.status).toBe('battlefield');
    s.units[RENDER]!.abilitiesUsed = [];
    kit.use(s, RENDER, H.HANGMANS_KNOT_ID, WARSONG, [health - 5, 6]);
    expect(s.units[WARSONG]!.status).toBe('destroyed');
  });

  it('Siren Song of The Abyss: +1 Attacks for the Companion weapons of up to 3 units', () => {
    const s = kit.fresh([MATHAELA, ALLOPEX, THRALLS, DRYADS], 'combat');
    kit.near(s, MATHAELA, ALLOPEX, 2);
    kit.near(s, MATHAELA, THRALLS, 3);
    const ctx = kit.use(s, MATHAELA, H.SIREN_SONG_ID);
    expect(
      kit
        .question(s)!
        .options.map((o) => o.id)
        .sort(),
    ).toEqual([MATHAELA, ALLOPEX].sort());
    kit.answer(ctx, ALLOPEX);
    const plus = (name: string) => {
      const w = weapon(s, ALLOPEX, name);
      return w.now.attacks.plus - w.printed.attacks.plus;
    };
    expect(plus('Barbed Hooks and Blades')).toBe(0);
    expect(plus("Allopex's Ferocious Bite")).toBe(1);
  });

  it("Crushing Pressure: a dice for each point of the target's Health, up to 10, on a 4+", () => {
    const s = kit.fresh([MATHAELA, DURTHU]);
    kit.near(s, MATHAELA, DURTHU, 10);
    const { health } = profileOf(scenario, s.units[DURTHU]!);
    const ctx = kit.cast(s, MATHAELA, H.CRUSHING_PRESSURE_ID, DURTHU, Array(10).fill(3));
    const rolls = ctx.events.flatMap((e) =>
      e.t === 'roll' && e.label === 'Crushing Pressure' ? [e.dice] : [],
    );
    expect(rolls[0]).toHaveLength(Math.min(health, 10));
    expect(kit.hurt(s, DURTHU)).toBe(0);
    kit.cast(s, MATHAELA, H.CRUSHING_PRESSURE_ID, DURTHU, [4, 4, ...Array<number>(8).fill(1)]);
    expect(kit.hurt(s, DURTHU)).toBe(2);
  });

  it('Storm of Blades: the Ikon fights twice once a battle, the second time with Strike-last', () => {
    const s = kit.fresh([STORM_IKON, DURTHU], 'combat');
    kit.near(s, STORM_IKON, DURTHU, 0.5);
    const ikon = s.units[STORM_IKON]!;
    kit.use(s, STORM_IKON, H.STORM_OF_BLADES_ID);
    const fight = () => {
      ikon.fought = true;
      s.stack = [{ t: 'targets', unit: STORM_IKON, mode: 'fight' }];
      EXT.afterActionChoices!(kit.ctx(s), 0);
      s.stack = [];
      return kit.after(s, []);
    };
    expect(strikeOrder(scenario, s, ikon)).toBe('normal');
    expect(notes(fight().events).join()).toContain('can fight again');
    expect(ikon.fought).toBe(false);
    expect(strikeOrder(scenario, s, ikon)).toBe('strikeLast');
    fight();
    expect(ikon.fought).toBe(true);
    ikon.abilitiesUsed = [];
    ikon.fought = false;
    expect(() => kit.use(s, STORM_IKON, H.STORM_OF_BLADES_ID)).toThrow();
  });

  it("Whirlpool's Fury: enemies cannot leave; units that retreat near it are unharmed and act", () => {
    const s = kit.fresh([STORM_IKON, THRALLS, REAVERS, DRYADS, DURTHU], 'movement');
    kit.near(s, STORM_IKON, DRYADS, 1);
    placeUnit(scenario, s, THRALLS, 20, 27);
    far(s, REAVERS);
    kit.near(s, REAVERS, DURTHU, 1, 50, 40);
    expect(grants(s, DRYADS).cannotRetreat).toBe(true);
    expect(grants(s, DURTHU).cannotRetreat).toBeUndefined();
    for (const id of [THRALLS, REAVERS]) {
      s.stack = [{ t: 'place', unit: id, reason: 'retreat', allowance: 6, dice: [] }];
      kit.after(s, []);
    }
    const freed = { retreatAndShoot: true, retreatAndCharge: true, noRetreatDamage: true };
    expect(grants(s, THRALLS)).toMatchObject(freed);
    expect(grants(s, REAVERS).retreatAndCharge).toBeUndefined();
  });
});
