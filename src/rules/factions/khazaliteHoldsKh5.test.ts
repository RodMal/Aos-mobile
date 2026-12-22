import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  abilityWeapon,
  controlScoreBonusOf,
  getAbility,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { remainingPowerLevel } from '../../engine/abilities/magic.js';
import { pileInDistance } from '../../engine/movement.js';
import { profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import type { ArmyList } from '../../data/lists.js';
import { khazaliteKit, notes, type Kit } from './khazaliteHolds.fixtures.js';
import {
  AUREATE_HIDE_ID,
  BELLICOSE_ID,
  FLAMESCALE_ID,
  FYRESTREAM_ID,
  HEARTHFLARES_ID,
  INNATE_RESONANCE_ID,
  KHAZALITE_HOLDS_EXTENSION as EXT,
  LOCK_SHIELDS_ID,
  LONG_OF_BEARD_ID,
  ROAMERS_ID,
  RUNIC_WEAPON_ID,
  STALWART_ID,
  SWORN_ID,
  THICKENED_SCALES_ID,
  vengeanceTokens,
} from './khazaliteHolds.js';

const UNITS = (enhancements: Record<number, string[]> = {}): ArmyList['units'] =>
  [
    { name: 'Auric Runefather on Magmadroth', regiment: 0, general: true },
    { name: 'Clanshields', regiment: 0 },
    { name: 'Runewright', regiment: 0 },
    { name: 'Auric Runesmiter', regiment: 1 },
    { name: 'Hearthguard Berzerkers', regiment: 1 },
    { name: 'Clangunners with Thrundok Rifles', regiment: 1 },
  ].map((u, i) => ({ ...u, ...(enhancements[i] ? { enhancements: enhancements[i] } : {}) }));
const DROTH = '0:0';
const SHIELDS = '0:1';
const WRIGHT = '0:2';
const SMITER = '0:3';
const HEARTHGUARD = '0:4';
const GUNNERS = '0:5';
const DRYCHA = '1:3';
const DRYADS = '1:6';

const withFormation = (formation: string) => khazaliteKit(UNITS(), { formation });
const weaponOf = (k: Kit, s: GameState, id: string, name: string) => {
  const w = profileOf(k.scenario, s.units[id]!).weapons.find((x) => x.name === name)!;
  return abilityWeapon(k.scenario, s, s.units[id]!, w);
};
/** Damage of `amount` to `target` by `attacker`'s `weapon` (and its destruction). */
const hit = (
  s: GameState,
  attacker: string,
  target: string,
  weapon: string,
  slain = 1,
  destroyed = false,
): GameEvent[] => [
  {
    t: 'attacks',
    attacker,
    target,
    weapon,
    mode: 'fight',
    attacks: 1,
    hits: 1,
    crits: 0,
    wounds: 1,
    unsaved: 1,
    mortal: 0,
    damage: 1,
    warded: 0,
    dice: { hit: [], wound: [], save: [], ward: [] },
  },
  {
    t: 'damage',
    unit: target,
    amount: 1,
    slain,
    destroyed,
    source: `${s.units[attacker]!.name} (fight)`,
  },
];

describe('Khazalite Holds formations and enhancements (KH5)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['khazalite-holds']!;
    const names = new Map<string, string>();
    for (const f of faction.battleFormations) for (const a of f.abilities) names.set(a.id, a.name);
    for (const e of faction.enhancements) {
      for (const o of e.options) names.set(o.ability.id, o.ability.name);
    }
    expect(names.size).toBe(13);
    for (const [id, name] of names) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(name);
    }
    expect([...names.keys()].sort()).toEqual(
      [
        BELLICOSE_ID,
        LOCK_SHIELDS_ID,
        STALWART_ID,
        ROAMERS_ID,
        LONG_OF_BEARD_ID,
        INNATE_RESONANCE_ID,
        SWORN_ID,
        HEARTHFLARES_ID,
        FLAMESCALE_ID,
        RUNIC_WEAPON_ID,
        AUREATE_HIDE_ID,
        FYRESTREAM_ID,
        THICKENED_SCALES_ID,
      ].sort(),
    );
  });

  it('War Callers: -3 control score for enemy units in combat with your units', () => {
    const k = withFormation('War Callers');
    const s = k.fresh([HEARTHGUARD, DRYADS]);
    k.near(s, HEARTHGUARD, DRYADS, 2);
    expect(controlScoreBonusOf(k.scenario, s, s.units[DRYADS]!)).toBe(-3);
    expect(controlScoreBonusOf(k.scenario, s, s.units[HEARTHGUARD]!)).toBe(0);
    k.near(s, HEARTHGUARD, DRYADS, 5);
    expect(controlScoreBonusOf(k.scenario, s, s.units[DRYADS]!)).toBe(0);
  });

  it('Hearthsworn Defenders: -1 to hit for shooting at a unit at home or holding an objective', () => {
    const foe: ArmyList = {
      id: 'kh-foe',
      title: 'Foe',
      faction: 'khazalite-holds',
      formation: 'War Callers',
      tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
      units: UNITS(),
    };
    const k = khazaliteKit(UNITS(), { formation: 'Hearthsworn Defenders' }, foe);
    const s = k.fresh([SHIELDS, '1:5'], 'shooting', 1);
    const mod = 'hit:Lock Shields!=-1';
    const at = (x: number, y: number) => {
      placeUnit(k.scenario, s, SHIELDS, x, y);
      return k.mods(s, '1:5', SHIELDS, 'shoot').includes(mod);
    };
    const poly = k.scenario.battlefield.territories[k.scenario.sides[0]][0]!;
    const cx = poly.reduce((n, p) => n + p[0], 0) / poly.length;
    const cy = poly.reduce((n, p) => n + p[1], 0) / poly.length;
    expect(at(cx, cy)).toBe(true);
    expect(k.mods(s, '1:5', SHIELDS, 'fight')).not.toContain(mod);
    const away = k.scenario.battlefield.objectives.find((o) => !at(o.x, o.y))!;
    for (const m of s.units[SHIELDS]!.models.slice(3)) m.alive = false;
    expect(at(away.x, away.y)).toBe(false);
    s.objectives.find((o) => o.id === away.id)!.controller = 0;
    expect(at(away.x, away.y)).toBe(true);
  });

  it('Unyielding Anvil: enemy units in combat with yours pile in 1" less', () => {
    const k = withFormation('Unyielding Anvil');
    const s = k.fresh([HEARTHGUARD, DRYADS], 'combat', 1);
    k.near(s, HEARTHGUARD, DRYADS, 2);
    expect(pileInDistance(k.scenario, s, s.units[DRYADS]!)).toBe(2);
    expect(pileInDistance(k.scenario, s, s.units[HEARTHGUARD]!)).toBe(3);
    s.units[DRYADS]!.charged = true;
    const r = k.engine.apply(s, { t: 'fight', unit: DRYADS });
    expect(k.engine.decision(r.state)).toMatchObject({ reason: 'pileIn', allowance: 2 });
  });

  it('Wayfarer Nomads: a lone unit re-rolls its run, or a failed charge, once a turn', () => {
    const k = withFormation('Wayfarer Nomads');
    const s = k.fresh([HEARTHGUARD, SHIELDS, DRYADS], 'movement');
    placeUnit(k.scenario, s, HEARTHGUARD, 20, 20);
    placeUnit(k.scenario, s, SHIELDS, 45, 20);
    placeUnit(k.scenario, s, DRYADS, 20, 40);
    const r = k.engine.apply(s, { t: 'move', unit: HEARTHGUARD, kind: 'run' }).state;
    expect(k.question(r)?.title).toBe('Well-travelled Roamers');
    const place = r.stack[r.stack.length - 2] as Extract<Frame, { t: 'place' }>;
    const before = place.allowance - place.dice[0]!;
    k.answer(k.ctx(r, [6]), 'reroll');
    const after = r.stack[r.stack.length - 1] as Extract<Frame, { t: 'place' }>;
    expect([after.dice[0], after.allowance]).toEqual([6, before + 6]);
    expect(r.players[0].usedOncePerTurn).toContain(ROAMERS_ID);

    s.phase = 'charge';
    const reroll = () => unitGrants(k.scenario, s, s.units[HEARTHGUARD]!).chargeReroll;
    expect(reroll()).toBe('Well-travelled Roamers');
    placeUnit(k.scenario, s, SHIELDS, 26, 20);
    expect(reroll()).toBeUndefined();
    placeUnit(k.scenario, s, SHIELDS, 45, 20);
    const used: GameEvent = {
      t: 'note',
      text: 'X re-rolls its charge roll (Well-travelled Roamers).',
    };
    EXT.afterAction!(k.ctx(s, [], [used]), 0);
    expect(reroll()).toBeUndefined();
  });

  it('Long of Beard or Braid: 3 more rally rolls for units wholly within 12"', () => {
    const k = khazaliteKit(UNITS({ 2: ['Long of Beard or Braid'] }));
    const s = k.fresh([WRIGHT, SHIELDS, HEARTHGUARD]);
    placeUnit(k.scenario, s, WRIGHT, 20, 20);
    placeUnit(k.scenario, s, SHIELDS, 20, 25);
    placeUnit(k.scenario, s, HEARTHGUARD, 20, 42);
    const rolls = (id: string) => unitGrants(k.scenario, s, s.units[id]!).extraRallyRolls;
    expect([rolls(SHIELDS), rolls(HEARTHGUARD)]).toEqual([3, undefined]);
  });

  it('Innate Resonance: 1 more Wizard level, not for a Priest; enemy manifestations strike last', () => {
    const wizard = khazaliteKit(UNITS({ 2: ['Innate Resonance'] }));
    const s = wizard.fresh([WRIGHT, SHIELDS, DRYADS]);
    expect(remainingPowerLevel(wizard.scenario, s.units[WRIGHT]!)).toBe(2);
    const foe = s.units[DRYADS]!;
    foe.isManifestation = true;
    wizard.near(s, WRIGHT, DRYADS, 11);
    expect(strikeOrder(wizard.scenario, s, foe)).toBe('strikeLast');
    wizard.near(s, WRIGHT, DRYADS, 14);
    expect(strikeOrder(wizard.scenario, s, foe)).toBe('normal');

    const hero = khazaliteKit(UNITS({ 0: ['Innate Resonance'] }));
    const h = hero.fresh([DROTH]);
    expect(profileOf(hero.scenario, h.units[DROTH]!).wizard).toBe(1);
    const priest = khazaliteKit(UNITS({ 3: ['Innate Resonance'] }));
    const p = priest.fresh([SMITER]);
    expect(profileOf(priest.scenario, p.units[SMITER]!).wizard).toBe(0);
  });

  it('Sworn to Vengeance: a token for each turn it helps destroy an enemy unit, up to 3', () => {
    const k = khazaliteKit(UNITS({ 0: ['Sworn to Vengeance'] }));
    const s = k.fresh([DROTH, DRYCHA], 'end');
    const turn = (weapon: string) => {
      s.stack = [];
      s.round += 1;
      EXT.afterAction!(k.ctx(s, [], hit(s, DROTH, DRYADS, weapon)), 0);
      EXT.turnEndChoices!(k.ctx(s), 0);
      return vengeanceTokens(s, s.units[DROTH]!);
    };
    // The Dryads are already destroyed; the Magmadroth's own weapons do not count.
    expect(turn("Magmadroth's Maw, Claws and Horns")).toBe(0);
    expect([1, 2, 3, 4].map(() => turn('Latchkey Grandaxe'))).toEqual([1, 2, 3, 3]);
    expect(weaponOf(k, s, DROTH, 'Latchkey Grandaxe').attacks.plus).toBe(4 + 3);
    expect(weaponOf(k, s, DROTH, "Magmadroth's Maw, Claws and Horns").attacks.plus).toBe(6);
  });

  it('Hearthflares: +5 control score for units contesting the picked objective', () => {
    const k = khazaliteKit(UNITS({ 2: ['Hearthflares'] }));
    const s = k.fresh([WRIGHT, SHIELDS, HEARTHGUARD]);
    const o = k.scenario.battlefield.objectives[0]!;
    placeUnit(k.scenario, s, WRIGHT, o.x, o.y + 8);
    placeUnit(k.scenario, s, SHIELDS, o.x, o.y);
    placeUnit(k.scenario, s, HEARTHGUARD, o.x + 20, o.y);
    expect(k.offered(s, WRIGHT)).toContain(HEARTHFLARES_ID);
    const ctx = k.use(s, WRIGHT, HEARTHFLARES_ID);
    k.answer(ctx, o.id);
    expect(controlScoreBonusOf(k.scenario, s, s.units[SHIELDS]!)).toBe(5);
    expect(controlScoreBonusOf(k.scenario, s, s.units[HEARTHGUARD]!)).toBe(0);
  });

  it('Flamescale Rune Cloak: -1 to hit against a bearer that has not charged this turn', () => {
    const k = khazaliteKit(UNITS({ 3: ['Flamescale Rune Cloak'] }));
    const s = k.fresh([SMITER, DRYADS], 'combat');
    const mod = 'hit:Flamescale Rune Cloak=-1';
    expect(k.mods(s, DRYADS, SMITER)).toContain(mod);
    s.units[SMITER]!.charged = true;
    expect(k.mods(s, DRYADS, SMITER)).not.toContain(mod);
  });

  it('Deep-earth Runic Weapon: +1 Rend, and the struck rune for the whole battle', () => {
    const k = khazaliteKit(UNITS({ 0: ['Deep-earth Runic Weapon'] }));
    const strike = (how: string, die: number) => {
      const s = k.fresh([DROTH]);
      const ctx = k.ctx(s, [die]);
      EXT.startOfRound!(ctx, 0);
      const options = k.question(s)!.options;
      // Only the non-Companion melee weapon.
      expect(options.map((o) => o.label.split(':')[0])).toEqual([
        'Latchkey Grandaxe',
        'Latchkey Grandaxe',
      ]);
      k.answer(ctx, options.find((o) => o.id.endsWith(how))!.id);
      const w = weaponOf(k, s, DROTH, 'Latchkey Grandaxe');
      return [w.rend, w.attacks.plus, w.damage.plus];
    };
    expect(strike('once', 2)).toEqual([3, 4, 3]);
    expect(strike('once', 3)).toEqual([3, 5, 3]);
    expect(strike('often', 4)).toEqual([3, 4, 3]);
    expect(strike('often', 5)).toEqual([3, 5, 4]);
  });

  it('Aureate Hide: a fight that slays models gives a Priest D3 ritual points', () => {
    const k = khazaliteKit(UNITS({ 0: ['Aureate Hide'] }));
    const fight = (slain: number) => {
      const s = k.fresh([DROTH, SMITER, DRYADS], 'combat');
      k.near(s, DROTH, SMITER, 2);
      s.stack = [{ t: 'targets', unit: DROTH, mode: 'fight' }];
      EXT.afterActionChoices!(k.ctx(s), 0);
      s.stack = [];
      const ctx = k.ctx(s, [2], hit(s, DROTH, DRYADS, 'Latchkey Grandaxe', slain));
      EXT.afterActionChoices!(ctx, 0);
      if (!k.question(s)) return undefined;
      k.answer(ctx, SMITER);
      return s.units[SMITER]!.ritualPoints;
    };
    expect(fight(0)).toBeUndefined();
    expect(fight(1)).toBe(2);
  });

  it('Intense Fyrestream: a rage dice for range, attacks and Shoot in Combat', () => {
    const k = khazaliteKit(UNITS({ 0: ['Intense Fyrestream'] }));
    const s = k.fresh([DROTH, DRYADS], 'shooting');
    expect(k.offered(s, DROTH)).not.toContain(FYRESTREAM_ID);
    s.players[0].rageDice = 2;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    expect(k.offered(s, DROTH)).toContain(FYRESTREAM_ID);
    const ctx = k.use(s, DROTH, FYRESTREAM_ID);
    expect([s.players[0].rageDice, s.players[1].furyLevel]).toEqual([1, 2]);
    const w = weaponOf(k, s, DROTH, 'Roaring Fyrestream');
    expect([w.range, w.attacks.plus]).toEqual([13, 7]);
    expect(w.abilities).toContainEqual({ t: 'shootInCombat' });
    expect(notes(ctx.events)[0]).toContain('fury level to 2');
  });

  it('Thickened Scales: -1 Rend for attacks against the Magmadroth', () => {
    const k = khazaliteKit(UNITS({ 0: ['Thickened Scales'] }));
    const s = k.fresh([DROTH, DRYADS], 'combat');
    expect(k.mods(s, DRYADS, DROTH)).toContain('rend:Thickened Scales=-1');
    expect(k.mods(s, DRYADS, GUNNERS)).not.toContain('rend:Thickened Scales=-1');
  });
});
