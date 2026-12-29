import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  controlScoreBonusOf,
  getAbility,
  legalTargetsForSpec,
  unbindReactionOptions,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { aliveCount, profileOf, unitDistance } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import * as KB from './kruleboyzHeroes.js';
import { krewKit, notes, registersWarscrolls } from './kruleboyz.fixtures.js';
import { hasGrot, KRULEBOYZ_EXTENSION as EXT, readState } from './kruleboyzCore.js';

const HEROES = [
  'Killaboss with Stab-grot',
  'Killaboss with Stab-grot (Scourge of Aqshy)',
  'Hobgrot Slittaboss',
  'Murknob with Belcha-banna',
  'Breaka-boss on Mirebrute Troggoth',
  'Swampboss Skumdrekk',
  'Swampcalla Shaman with Pot-grot',
  'Snatchaboss on Sludgeraker Beast',
  'Killaboss on Great Gnashtoof (Scourge of Aqshy)',
  'Killaboss on Great Gnashtoof',
  'Killaboss on Corpse-rippa Vulcha',
  'Gobsprakk, the Mouth of Mork',
];
const units = [...HEROES, 'Gutrippaz', 'Hobgrot Slittaz'].map((name, i) => ({
  name,
  regiment: Math.floor(i / 4),
  ...(i === 0 ? { general: true } : {}),
}));
const kit = krewKit(units);
const { scenario } = kit;
const ids = units.map((_, i) => `0:${i}`);
const [KILLABOSS, STABBA, SLITTABOSS, MURKNOB, BREAKA, SKUMDREKK, SHAMAN] = ids as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const [SNATCHA, PROWLER, GNASH, VULCHA, GOBSPRAKK, GUTRIPPAZ, SLITTAZ] = ids.slice(7) as [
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
const weapon = (s: GameState, id: string, name: string) =>
  abilityWeapon(
    scenario,
    s,
    s.units[id]!,
    profileOf(scenario, s.units[id]!).weapons.find((w) => w.name === name)!,
  );
const mods = (
  s: GameState,
  attacker: string,
  target: string,
  extra: { name?: string; allOutAttack?: boolean } = {},
) =>
  attackModifiers(scenario, s, {
    attacker: s.units[attacker]!,
    target: s.units[target]!,
    weapon: profileOf(scenario, s.units[attacker]!).weapons.find((w) =>
      extra.name ? w.name === extra.name : w.kind === 'melee',
    )!,
    mode: 'fight',
    ...(extra.allOutAttack ? { allOutAttack: true } : {}),
  }).map((m) => `${m.stat}:${m.source}=${m.value}`);
const cast = (unit: string, dice: [number, number], fixed = false): GameEvent => ({
  t: 'cast',
  unit,
  ability: 'x',
  dice,
  total: dice[0] + dice[1],
  targetValue: 5,
  success: false,
  miscast: false,
  ...(fixed ? { fixed } : {}),
});
/** `unit` is picked to fight, and the question that follows. */
const declareFight = (s: GameState, unit: string) => {
  s.units[unit]!.fought = true;
  s.stack.push({ t: 'targets', unit, mode: 'fight' });
  const ctx = kit.ctx(s);
  EXT.afterActionChoices!(ctx, 0);
  return ctx;
};

describe('Kruleboyz Heroes (KB4)', () => {
  registersWarscrolls(HEROES, 'kruleboyz');

  it("Keep 'Em in Line: +1 to wound for Infantry using All-out Attack near the Killaboss", () => {
    const s = kit.fresh([KILLABOSS, GUTRIPPAZ, BREAKA, DURTHU], 'combat');
    placeUnit(scenario, s, KILLABOSS, 20, 30);
    kit.near(s, GUTRIPPAZ, DURTHU, 1);
    const line = "wound:Keep 'Em in Line=1";
    expect(mods(s, GUTRIPPAZ, DURTHU, { allOutAttack: true })).toContain(line);
    expect(mods(s, GUTRIPPAZ, DURTHU)).not.toContain(line);
    expect(mods(s, BREAKA, DURTHU, { allOutAttack: true })).not.toContain(line);
    placeUnit(scenario, s, KILLABOSS, 20, 42);
    expect(mods(s, GUTRIPPAZ, DURTHU, { allOutAttack: true })).not.toContain(line);
  });

  it('Unleash the Stab-grot!: D3 mortal damage or Ward (5+), and the grot is gone for good', () => {
    const s = kit.fresh([KILLABOSS, DURTHU], 'combat');
    kit.near(s, KILLABOSS, DURTHU, 1);
    expect(weapon(s, KILLABOSS, "Stab-grot's Shiv").attacks.plus).toBe(2);
    let ctx = kit.use(s, KILLABOSS, KB.UNLEASH_ID, undefined, [3, 1, 1, 1]);
    expect(kit.question(s)?.options.map((o) => o.id)).toEqual([DURTHU, 'ward']);
    kit.answer(ctx, DURTHU);
    expect(kit.hurt(s, DURTHU)).toBeGreaterThan(0);
    expect(hasGrot(s, s.units[KILLABOSS]!)).toBe(false);
    expect(weapon(s, KILLABOSS, "Stab-grot's Shiv").attacks).toEqual({ n: 0, sides: 0, plus: 0 });
    s.units[KILLABOSS]!.abilitiesUsed = [];
    const offered = (st: GameState) =>
      EXT.startOfCombatOptions!(scenario, st, 0).some((o) => o.abilityId === KB.UNLEASH_ID);
    expect(offered(s)).toBe(false);

    const w = kit.fresh([KILLABOSS, DURTHU], 'combat');
    kit.near(w, KILLABOSS, DURTHU, 1);
    ctx = kit.use(w, KILLABOSS, KB.UNLEASH_ID);
    kit.answer(ctx, 'ward');
    expect(grants(w, KILLABOSS).ward).toBe(5);
    expect(hasGrot(w, w.units[KILLABOSS]!)).toBe(false);
  });

  it("Just Keep Stabbin': a dice for each fury level, 3+, or 2+ for a rage dice", () => {
    const s = kit.fresh([STABBA, DRYADS], 'combat');
    kit.near(s, STABBA, DRYADS, 1);
    expect(kit.targetsOf(s, STABBA, KB.KEEP_STABBIN_ID)).toEqual(
      (s.players[0].furyLevel ?? 0) > 0 ? [DRYADS] : [],
    );
    s.players[0].furyLevel = 3;
    kit.use(s, STABBA, KB.KEEP_STABBIN_ID, DRYADS, [3, 2, 6, 1, 1]);
    expect(kit.hurt(s, DRYADS)).toBeGreaterThan(0);
    s.players[0].usedOncePerTurn = [];
    s.players[0].rageDice = 1;
    s.players[1].furyLevel = 2;
    const ctx = kit.use(s, STABBA, KB.KEEP_STABBIN_ID, DRYADS, [2, 2, 1]);
    kit.answer(ctx, 'spend');
    expect(s.players[0].rageDice).toBe(0);
    expect(s.players[1].furyLevel).toBe(3);
    expect(ctx.events).toContainEqual(
      expect.objectContaining({ t: 'roll', label: "Just Keep Stabbin'", dice: [2, 2, 1] }),
    );
  });

  it("Kompany Taktikz and Jump 'Em, Ladz: the ladz fight straight after their boss", () => {
    const s = kit.fresh([SLITTABOSS, STABBA, SLITTAZ, GUTRIPPAZ, DURTHU], 'combat');
    kit.near(s, SLITTABOSS, DURTHU, 1);
    placeUnit(scenario, s, STABBA, 20, 24);
    placeUnit(scenario, s, SLITTAZ, 20, 19);
    placeUnit(scenario, s, GUTRIPPAZ, 20, 27);
    let ctx = declareFight(s, SLITTABOSS);
    // The Slittaboss leads Hobgrot Slittaz only.
    expect(kit.question(s)?.options.map((o) => o.id)).toEqual([SLITTAZ]);
    kit.answer(ctx, SLITTAZ);
    s.stack = [];
    ctx = kit.after(s, []);
    expect(notes(ctx.events)).toContain('Kompany Taktikz: Hobgrot Slittaz fights next.');
    expect(s.units[SLITTAZ]!.fought).toBe(true);
    expect(mods(s, SLITTAZ, DURTHU)).toContain('wound:Kompany Taktikz=1');

    s.stack = [];
    kit.after(s, []);
    ctx = declareFight(s, STABBA);
    expect(kit.question(s)?.options.map((o) => o.id)).toEqual([GUTRIPPAZ]);
    kit.answer(ctx, GUTRIPPAZ);
    s.stack = [];
    kit.after(s, []);
    expect(weapon(s, GUTRIPPAZ, 'Stikka or Hacka').attacks.plus).toBe(3);
    expect(s.players[0].usedOncePerTurn).toContain(KB.JUMP_EM_ID);
  });

  it('Toxic Stash: 2D6 over the Health of an Infantry Hero destroys it, once per battle', () => {
    const s = kit.fresh([SLITTABOSS, WARSONG, DRYADS], 'combat');
    placeUnit(scenario, s, DRYADS, 50, 40);
    kit.near(s, SLITTABOSS, WARSONG, 1);
    expect(kit.targetsOf(s, SLITTABOSS, KB.TOXIC_STASH_ID)).toEqual([WARSONG]);
    kit.use(s, SLITTABOSS, KB.TOXIC_STASH_ID, WARSONG, [1, 1]);
    expect(s.units[WARSONG]!.status).toBe('battlefield');
    s.units[SLITTABOSS]!.abilitiesUsed = [];
    expect(kit.targetsOf(s, SLITTABOSS, KB.TOXIC_STASH_ID)).toEqual([]);
    s.players[0].usedOncePerBattle = [];
    kit.use(s, SLITTABOSS, KB.TOXIC_STASH_ID, WARSONG, [6, 6]);
    expect(s.units[WARSONG]!.status).toBe('destroyed');
  });

  it('Power of Kragnos: Ward (6+) for Kruleboyz near the Murknob', () => {
    const s = kit.fresh([MURKNOB, KILLABOSS, BREAKA]);
    placeUnit(scenario, s, MURKNOB, 20, 22);
    placeUnit(scenario, s, KILLABOSS, 20, 26);
    placeUnit(scenario, s, BREAKA, 45, 22);
    expect([MURKNOB, KILLABOSS, BREAKA].map((id) => grants(s, id).ward)).toEqual([6, 6, undefined]);
  });

  it('Breath of the Mire-drakes: 1 mortal damage on 2-5 and D3 on a 6, for every enemy it fights', () => {
    const s = kit.fresh([MURKNOB, DURTHU, WARSONG], 'combat');
    kit.near(s, MURKNOB, DURTHU, 1);
    placeUnit(scenario, s, WARSONG, 18, 22);
    const ctx = kit.use(s, MURKNOB, KB.MIRE_DRAKES_ID, undefined, [6, 3, 1, 1, 1, 1, 1]);
    const rolls = ctx.events.flatMap((e) => (e.t === 'roll' ? [e.label] : []));
    expect(rolls.filter((l) => l.startsWith('Breath of the Mire-drakes: '))).toHaveLength(2);
    expect(kit.hurt(s, DURTHU)).toBeGreaterThan(0);
  });

  it('Tear Limb From Limb: a roll over the Health of Infantry within 1" slays 1 model', () => {
    const s = kit.fresh([BREAKA, DRYADS]);
    kit.near(s, BREAKA, DRYADS, 2);
    expect(kit.atEnd(s, BREAKA, KB.TEAR_LIMB_ID)).toBeUndefined();
    kit.near(s, BREAKA, DRYADS, 0.9);
    const before = aliveCount(s.units[DRYADS]!);
    kit.end(s, BREAKA, KB.TEAR_LIMB_ID, DRYADS, [1]);
    expect(aliveCount(s.units[DRYADS]!)).toBe(before);
    // Once per turn for the army, whoever uses it.
    expect(kit.atEnd(s, BREAKA, KB.TEAR_LIMB_ID)).toBeUndefined();
    s.players[0].usedOncePerTurn = [];
    s.units[BREAKA]!.abilitiesUsed = [];
    kit.end(s, BREAKA, KB.TEAR_LIMB_ID, DRYADS, [6]);
    expect(aliveCount(s.units[DRYADS]!)).toBe(before - 1);
  });

  it('Breaka-harness: D3 mortal damage to itself, and twice that many more club attacks', () => {
    const s = kit.fresh([BREAKA], 'combat');
    kit.use(s, BREAKA, KB.BREAKA_HARNESS_ID, undefined, [3]);
    expect(s.units[BREAKA]!.damage).toBe(3);
    expect(weapon(s, BREAKA, "Mirebrute's Clubs").attacks.plus).toBe(10);
    expect(weapon(s, BREAKA, 'Bident-goad').attacks.plus).toBe(5);
  });

  it('Regeneration: D3 at the start of any turn', () => {
    const s = kit.fresh([BREAKA]);
    s.units[BREAKA]!.damage = 5;
    s.active = 1;
    EXT.startOfTurn!(kit.ctx(s, [2]), 0);
    expect(s.units[BREAKA]!.damage).toBe(3);
  });

  it('Battle Damaged: fewer attacks for the talons at 10 damage points', () => {
    const s = kit.fresh([SKUMDREKK, SNATCHA, VULCHA, GOBSPRAKK]);
    const talons = [
      [SKUMDREKK, "Sloppklaw's Talons"],
      [SNATCHA, "Sludgeraker's Talons"],
      [VULCHA, "Vulcha's Talons and Beak"],
      [GOBSPRAKK, "Killabeak's Talons and Beak"],
    ] as const;
    const attacks = () => talons.map(([id, name]) => weapon(s, id, name).attacks.plus);
    expect(attacks()).toEqual([6, 6, 7, 7]);
    for (const [id] of talons) s.units[id]!.damage = 10;
    expect(attacks()).toEqual([4, 4, 5, 5]);
  });

  it("Kountin' Krew and Bet-master: asked once as the battle starts", () => {
    const s = kit.fresh([SKUMDREKK, SLITTAZ, GUTRIPPAZ, DURTHU, DRYADS]);
    placeUnit(scenario, s, SKUMDREKK, 20, 22);
    placeUnit(scenario, s, SLITTAZ, 20, 27);
    s.round = 1;
    const ctx = kit.ctx(s);
    EXT.startOfRound!(ctx, 0);
    expect(kit.question(s)?.title).toBe('Bet-master');
    kit.answer(ctx, DURTHU);
    expect(kit.question(s)?.options.map((o) => o.id)).toEqual([SLITTAZ]);
    kit.answer(ctx, SLITTAZ);
    const bet = 'wound:Bet-master=1';
    expect(mods(s, SKUMDREKK, DURTHU, { name: 'Snatcha-stikk' })).toContain(bet);
    expect(mods(s, SLITTAZ, DURTHU)).toContain(bet);
    expect(mods(s, GUTRIPPAZ, DURTHU)).not.toContain(bet);
    expect(mods(s, SLITTAZ, DRYADS)).not.toContain(bet);
    const crit = () =>
      weapon(s, SLITTAZ, 'Slitta-knives').abilities.some((a) => a.t === 'critMortal');
    expect(crit()).toBe(true);
    placeUnit(scenario, s, SKUMDREKK, 50, 22);
    expect(crit()).toBe(false);
    EXT.startOfRound!(ctx, 0);
    expect(kit.question(s)).toBeUndefined();
  });

  it('Aggravate Wounds: a dice for each damage point of an enemy Monster, 5+', () => {
    const s = kit.fresh([SKUMDREKK, DURTHU]);
    kit.near(s, SKUMDREKK, DURTHU, 1);
    expect(kit.atEnd(s, SKUMDREKK, KB.AGGRAVATE_WOUNDS_ID)).toBeUndefined();
    s.units[DURTHU]!.damage = 4;
    const ctx = kit.end(s, SKUMDREKK, KB.AGGRAVATE_WOUNDS_ID, DURTHU, [5, 6, 1, 4, 1, 1]);
    expect(ctx.events).toContainEqual(
      expect.objectContaining({ t: 'roll', label: 'Aggravate Wounds', dice: [5, 6, 1, 4] }),
    );
    expect(kit.hurt(s, DURTHU)).toBeGreaterThan(0);
  });

  it('Pot-grot: +1 to casting rolls until an unmodified casting roll of 4 or less', () => {
    const s = kit.fresh([SHAMAN]);
    expect(grants(s, SHAMAN).castingRollBonus).toBe(1);
    kit.after(s, [cast(SHAMAN, [3, 2])]);
    kit.after(s, [cast(SHAMAN, [0, 0], true)]);
    expect(grants(s, SHAMAN).castingRollBonus).toBe(1);
    kit.after(s, [cast(SHAMAN, [3, 1])]);
    expect(grants(s, SHAMAN).castingRollBonus ?? 0).toBe(0);
    expect(readState(s, 0).grotless).toEqual([SHAMAN]);
  });

  it('Foul Elixirs: +1 to save rolls on a 2+, D3 mortal damage on a 1', () => {
    const s = kit.fresh([SHAMAN, GUTRIPPAZ, BREAKA, DURTHU]);
    placeUnit(scenario, s, SHAMAN, 20, 22);
    placeUnit(scenario, s, GUTRIPPAZ, 20, 25);
    kit.use(s, SHAMAN, KB.FOUL_ELIXIRS_ID, GUTRIPPAZ, [2]);
    expect(mods(s, DURTHU, GUTRIPPAZ)).toContain('save:Foul Elixirs=1');
    s.players[0].usedOncePerTurn = [];
    s.effects = [];
    kit.use(s, SHAMAN, KB.FOUL_ELIXIRS_ID, GUTRIPPAZ, [1, 2]);
    expect(kit.hurt(s, GUTRIPPAZ)).toBe(2);
    expect(mods(s, DURTHU, GUTRIPPAZ)).not.toContain('save:Foul Elixirs=1');
  });

  it('Festering Wounds: enemies hurt by the Snatchaboss or by its venom', () => {
    const s = kit.fresh([SNATCHA, GUTRIPPAZ, SLITTAZ, DURTHU, WARSONG, DRYADS], 'hero');
    placeUnit(scenario, s, SNATCHA, 20, 22);
    placeUnit(scenario, s, GUTRIPPAZ, 20, 27);
    kit.use(s, SNATCHA, KB.SLUDGERAKER_VENOM_ID, GUTRIPPAZ);
    expect(grants(s, GUTRIPPAZ).keywords).toContain(KB.VENOM_KEYWORD);
    s.phase = 'combat';
    kit.after(s, [
      kit.attacks(SNATCHA, DURTHU),
      kit.attacks(GUTRIPPAZ, WARSONG),
      kit.attacks(SLITTAZ, DRYADS),
    ]);
    kit.end(s, SNATCHA, KB.FESTERING_WOUNDS_ID, SNATCHA, [3, 1, 1, 1, 1]);
    const [first] = [DURTHU, WARSONG].filter((id) => kit.hurt(s, id) > 0);
    expect(first).toBeDefined();
    expect(kit.hurt(s, DRYADS)).toBe(0);
    const festers = () => mods(s, first!, GUTRIPPAZ).includes('wound:Festering Wounds=-1');
    expect(festers()).toBe(true);
    // Until the end of the next turn.
    s.turnIndex = 1;
    expect(festers()).toBe(true);
    s.round += 1;
    s.turnIndex = 0;
    expect(festers()).toBe(false);
    EXT.startOfTurn!(kit.ctx(s), 0);
    expect(s.effects!.some((e) => e.name === 'Festering Wounds')).toBe(false);
  });

  it('Prowling the Flanks: from one place by an edge to another', () => {
    const s = kit.fresh([PROWLER, DRYADS], 'movement');
    placeUnit(scenario, s, DRYADS, 50, 40);
    placeUnit(scenario, s, PROWLER, 20, 22);
    expect(kit.offered(s, PROWLER)).not.toContain(KB.PROWLING_ID);
    placeUnit(scenario, s, PROWLER, 20, 3);
    kit.use(s, PROWLER, KB.PROWLING_ID);
    expect(place(s)).toMatchObject({ minEnemyGap: 9, relocate: { kind: 'edge', reach: 6 } });
    expect(kit.wrong(s, 20, 22)).toContain(
      'Must be set up wholly within 6" of a battlefield edge.',
    );
    expect(kit.wrong(s, 3, 22)).toEqual([]);
  });

  it("Drag 'Em Out: the Killaboss moves, and takes an Infantry Hero with it", () => {
    const s = kit.fresh([PROWLER, WARSONG, DRYADS], 'combat');
    placeUnit(scenario, s, DRYADS, 50, 40);
    kit.near(s, PROWLER, WARSONG, 1);
    expect(kit.targetsOf(s, PROWLER, KB.DRAG_EM_OUT_ID)).toEqual([WARSONG]);
    kit.use(s, PROWLER, KB.DRAG_EM_OUT_ID, WARSONG, [4, 5]);
    expect(place(s)).toMatchObject({ unit: PROWLER, allowance: 9, throughCombat: true });
    // Nothing happens to the target until the move has been made.
    EXT.afterActionChoices!(kit.ctx(s), 0);
    expect(unitDistance(scenario, s.units[PROWLER]!, s.units[WARSONG]!)).toBeLessThanOrEqual(1);
    s.stack = [];
    placeUnit(scenario, s, PROWLER, 12, 26);
    expect(unitDistance(scenario, s.units[PROWLER]!, s.units[WARSONG]!)).toBeGreaterThan(5);
    const ctx = kit.after(s, []);
    expect(unitDistance(scenario, s.units[PROWLER]!, s.units[WARSONG]!)).toBeLessThanOrEqual(1);
    expect(notes(ctx.events)[0]).toContain("Drag 'Em Out:");
    expect(readState(s, 0).dragged).toBeUndefined();
  });

  it("That's Ours, Ya Gitz: +1 to hit near a Killaboss on an objective you do not control", () => {
    const s = kit.fresh([GNASH, GUTRIPPAZ, DURTHU], 'combat');
    const at = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, GNASH, at.x, at.y);
    placeUnit(scenario, s, GUTRIPPAZ, at.x, at.y + 4);
    const ours = "hit:That's Ours, Ya Gitz=1";
    expect(mods(s, GUTRIPPAZ, DURTHU)).toContain(ours);
    // Companion weapons are not affected.
    expect(mods(s, GNASH, DURTHU, { name: "Great Gnashtoof's Jaws" })).not.toContain(ours);
    s.objectives[0]!.controller = 0;
    expect(mods(s, GUTRIPPAZ, DURTHU)).not.toContain(ours);
    s.objectives[0]!.controller = null;
    placeUnit(scenario, s, GNASH, 5, 40);
    expect(mods(s, GUTRIPPAZ, DURTHU)).not.toContain(ours);
  });

  it('All Part of da Plan: +3 to another unit’s control score until your next turn', () => {
    const s = kit.fresh([GNASH, GUTRIPPAZ]);
    placeUnit(scenario, s, GNASH, 20, 22);
    placeUnit(scenario, s, GUTRIPPAZ, 20, 25);
    expect(kit.offers(s, GNASH, KB.PART_OF_DA_PLAN_ID)).toEqual([GUTRIPPAZ]);
    kit.use(s, GNASH, KB.PART_OF_DA_PLAN_ID, GUTRIPPAZ);
    expect(controlScoreBonusOf(scenario, s, s.units[GUTRIPPAZ]!)).toBe(3);
  });

  it('Commanding View: Gutrippaz near the Vulcha redeploy at least 4"', () => {
    const s = kit.fresh([VULCHA, GUTRIPPAZ, SLITTAZ]);
    placeUnit(scenario, s, VULCHA, 20, 22);
    placeUnit(scenario, s, GUTRIPPAZ, 20, 26);
    placeUnit(scenario, s, SLITTAZ, 20, 18);
    expect(grants(s, GUTRIPPAZ).redeployMinimum).toBe(4);
    expect(grants(s, SLITTAZ).redeployMinimum).toBeUndefined();
  });

  it('Vulcha Dive: a dice for each point of the unmodified charge roll, 4+', () => {
    const s = kit.fresh([VULCHA, DURTHU], 'charge');
    kit.near(s, VULCHA, DURTHU, 0.4);
    const offered = () =>
      EXT.endOfPhaseOptions!(scenario, s, 0).some((o) => o.abilityId === KB.VULCHA_DIVE_ID);
    expect(offered()).toBe(false);
    // The Kragnos charge: 3 dice on the charge move that waits to be made.
    s.stack = [{ t: 'place', unit: VULCHA, reason: 'charge', allowance: 9, dice: [2, 1, 4] }];
    kit.after(s, []);
    s.stack = [];
    s.units[VULCHA]!.charged = true;
    expect(offered()).toBe(true);
    const ctx = kit.use(s, VULCHA, KB.VULCHA_DIVE_ID, DURTHU, [4, 1, 1, 1, 1, 1, 6, 1, 1]);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Vulcha Dive');
    expect(roll?.t === 'roll' && roll.dice).toHaveLength(7);
    expect(kit.hurt(s, DURTHU)).toBeGreaterThan(0);
  });

  it("Screamin' Mandrakk: Gobsprakk unbinds with 3D6, once in a phase", () => {
    const s = kit.fresh([GOBSPRAKK, SHAMAN, ALARIELLE], 'hero', 1);
    const g = s.units[GOBSPRAKK]!;
    const offered = (id: string) =>
      unbindReactionOptions(scenario, s, s.units[id]!).map((o) => o.abilityId);
    expect(offered(GOBSPRAKK)).toEqual([KB.SCREAMIN_MANDRAKK_ID]);
    expect(offered(SHAMAN)).toEqual([]);
    const reaction = getAbility(KB.SCREAMIN_MANDRAKK_ID)!.rollReaction!;
    expect(reaction.use(kit.ctx(s, [5]), g, g)).toBe(5);
    expect(offered(GOBSPRAKK)).toEqual([]);
  });

  it('Mork Sez No!: D3 mortal damage to a caster it unbinds, D6 on a 10+', () => {
    const s = kit.fresh([GOBSPRAKK, SHAMAN, ALARIELLE], 'hero', 1);
    const unbind = (unit: string, total: number, unbound = true): GameEvent => ({
      t: 'unbind',
      unit,
      caster: ALARIELLE,
      ability: 'x',
      dice: [4, 4],
      total,
      castTotal: 7,
      unbound,
    });
    kit.after(s, [unbind(GOBSPRAKK, 7, false)]);
    kit.after(s, [unbind(SHAMAN, 11)]);
    expect(kit.hurt(s, ALARIELLE)).toBe(0);
    const labels = (total: number) =>
      kit
        .after(s, [unbind(GOBSPRAKK, total)], [3, 1, 1, 1, 1, 1])
        .events.flatMap((e) => (e.t === 'roll' && e.label === 'Mork Sez No!' ? [e.dice[0]] : []));
    expect(labels(9)).toEqual([3]);
    expect(labels(10)).toEqual([3]);
    expect(kit.hurt(s, ALARIELLE)).toBeGreaterThan(0);
  });

  it('Crush to Death: a roll over the Health of an enemy it fights slays 1 model', () => {
    const s = kit.fresh([GOBSPRAKK, DRYADS], 'combat');
    kit.near(s, GOBSPRAKK, DRYADS, 1);
    const before = aliveCount(s.units[DRYADS]!);
    kit.use(s, GOBSPRAKK, KB.CRUSH_TO_DEATH_ID, DRYADS, [2]);
    expect(aliveCount(s.units[DRYADS]!)).toBe(before - 1);
    expect(kit.targetsOf(s, GOBSPRAKK, KB.CRUSH_TO_DEATH_ID)).toEqual([]);
  });

  it('Strangle Hex: a dice for each point of Health, to a maximum of 10, 4+', () => {
    const s = kit.fresh([GOBSPRAKK, DURTHU]);
    kit.near(s, GOBSPRAKK, DURTHU, 17);
    const spec = getAbility(KB.STRANGLE_HEX_ID)!.target!;
    expect(legalTargetsForSpec(scenario, s, s.units[GOBSPRAKK]!, spec).map((u) => u.id)).toEqual([
      DURTHU,
    ]);
    const ctx = kit.cast(s, GOBSPRAKK, KB.STRANGLE_HEX_ID, DURTHU, Array<number>(10).fill(4));
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Strangle Hex');
    expect(roll?.t === 'roll' && roll.dice).toHaveLength(10);
    expect(kit.hurt(s, DURTHU)).toBeGreaterThan(0);
  });
});
