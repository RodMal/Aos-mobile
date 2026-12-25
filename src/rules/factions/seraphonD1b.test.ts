/**
 * The 2026 Seraphon warscroll abilities of the Raptadon Hunters list (task D1b): one block per
 * ability, printed text in data/factions/seraphon.json, readings I266 to I273 in
 * docs/RULES-DECISIONS.md. Scry the Stars' own tests are in src/engine/seraphonActive.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import {
  abilityWeapon,
  getAbility,
  hasEffectiveKeyword,
  unitGrants,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { aliveIndices, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  startGame,
  weapon,
} from '../../engine/test-helpers.js';
import type { Action, GameEvent, UnitId, UnitState } from '../../engine/types.js';
import { attackModifiers, sumModifiers } from '../core/modifiers.js';
import { chooseAction } from '../../ai/baseline.js';
import {
  ASTRAL_REVELATION_ID,
  CALL_OF_ITZL_ID,
  DARK_OMENS_ID,
  GAUNTLET_KEY,
  GAUNTLET_OF_SERPENTS_ID,
  LEAD_THE_STAMPEDE_ID,
  STEGADON_CHARGE_ID,
  STONE_OF_TEHEMUNDI_ID,
  TEPOKS_WILL_ID,
  TEPOKS_WILL_KEY,
  THUNDEROUS_CHARGE_ID,
  isDarkOmen,
  tepoksWillReady,
} from './seraphonExtension.js';
import { ASTERISMS, witnessedAsterisms } from './seraphon.js';

const scenario = createScenario([SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const TETAXI = '0:0';
const BASTILADON = '0:1';
const STEG_A = '0:2';
const STEG_B = '0:3';
const STARSEER = '0:5';
const CHIEF = '0:9';
const BELTHANOS = '1:1';
const WARSONG = '1:5';
const DRYADS = '1:6';
const HORNS = "Stegadon's Horns and Feet";

type Phase = GameState['phase'];

function arena(at: Record<string, [number, number, number?]>, phase: Phase, active = 0): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y, facing]] of Object.entries(at)) placeUnit(scenario, s, id, x, y, facing);
  s.active = active as 0 | 1;
  s.phase = phase;
  s.stack = [];
  s.round = 2;
  for (const p of [0, 1] as const) {
    s.players[p].cp = 0;
    s.players[p].rageDice = 0;
    s.players[p].usedOncePerTurn = [];
    s.players[p].usedOncePerBattle = [];
  }
  return s;
}

const abilityOption = (s: GameState, id: UnitId, abilityId: string) => {
  const o = engine.unitOptions(s, id).find((x) => x.t === 'ability' && x.abilityId === abilityId);
  return o?.t === 'ability' ? o : undefined;
};
const use = (unit: UnitId, abilityId: string, extra: Partial<Action> = {}): Action =>
  ({ t: 'ability', unit, abilityId, ...extra }) as Action;
const rolls = (events: GameEvent[], label: string): number[] =>
  events.flatMap((e) => (e.t === 'roll' && e.label === label ? e.dice : []));
const damageFrom = (events: GameEvent[], source: string): number =>
  events.reduce((n, e) => n + (e.t === 'damage' && e.source === source ? e.amount : 0), 0);
const effectsOf = (s: GameState, id: string) => (s.effects ?? []).filter((e) => e.id === id);
const ctxOf = (s: GameState, seed: number): Ctx => ({
  scenario,
  s,
  events: [],
  rng: new RngCursor(seed),
});
const meleeOf = (s: GameState, unit: UnitState, name: string) =>
  abilityWeapon(
    scenario,
    s,
    unit,
    profileOf(scenario, unit).weapons.find((w) => w.name === name)!,
  );

/** The pack reaction options open for `player`, by ability id. */
function packOptions(s: GameState, player: 0 | 1): string[] {
  const d = engine.decision(s);
  if (d?.kind !== 'reaction' || d.player !== player) return [];
  return d.options.flatMap((o) => (o.ability === 'pack' && o.abilityId ? [o.abilityId] : []));
}

describe('Battle Damaged (358a-1736-e974-6cba, ee1a-e075-6f04-d332)', () => {
  it("gives Stegadon's Horns and Feet 4 Attacks from 10 damage points, on both Stegadons", () => {
    const s = arena({ [STEG_A]: [20, 20], [CHIEF]: [40, 20] }, 'combat');
    for (const id of [STEG_A, CHIEF]) {
      const u = s.units[id]!;
      const printed = profileOf(scenario, u).weapons.find((w) => w.name === HORNS)!.attacks;
      u.damage = 9;
      expect(meleeOf(s, u, HORNS).attacks).toEqual(printed);
      u.damage = 10;
      expect(meleeOf(s, u, HORNS).attacks).toEqual({ n: 0, sides: 0, plus: 4 });
    }
  });
});

describe('Stegadon Charge (17e1-486e-009c-810a)', () => {
  // The Dryads 14" from the Stegadon: out of reach of 2 dice (12"), not of 3.
  const field = () =>
    arena({ [STEG_A]: [30, 48, 0], [STEG_B]: [10, 48, 0], [DRYADS]: [30, 30] }, 'charge');

  it('is offered to a Stegadon that 3 dice could bring into combat, once per turn for the army', () => {
    const s = field();
    expect(unitDistance(scenario, s.units[STEG_A]!, s.units[DRYADS]!)).toBeGreaterThan(13);
    expect(engine.unitOptions(s, STEG_A).some((o) => o.t === 'charge')).toBe(false);
    expect(abilityOption(s, STEG_A, STEGADON_CHARGE_ID)).toBeDefined();
    const r = engine.apply(s, use(STEG_A, STEGADON_CHARGE_ID));
    expect(effectsOf(r.state, STEGADON_CHARGE_ID)).toMatchObject([
      { targetUnit: STEG_A, expires: 'turn' },
    ]);
    expect(unitGrants(scenario, r.state, r.state.units[STEG_A]!).chargeExtraDie).toBe(
      'Stegadon Charge',
    );
    expect(engine.unitOptions(r.state, STEG_A).some((o) => o.t === 'charge')).toBe(true);
    // Once per turn for the army: the other Stegadon is not offered it again.
    expect(abilityOption(r.state, STEG_B, STEGADON_CHARGE_ID)).toBeUndefined();
    expect(abilityOption(r.state, STEG_A, STEGADON_CHARGE_ID)).toBeUndefined();
  });

  it('rolls 3 dice for the charge roll, the move being their sum', () => {
    const s = engine.apply(field(), use(STEG_A, STEGADON_CHARGE_ID)).state;
    const r = applyUntil(engine, s, { t: 'charge', unit: STEG_A }, (x) =>
      x.state.stack.some((f) => f.t === 'place'),
    );
    expect(rolls(r.events, 'Stegadon Charge')).toHaveLength(1);
    const frame = r.state.stack.find((f) => f.t === 'place');
    if (frame?.t !== 'place') throw new Error('no charge move');
    expect(frame.dice).toHaveLength(3);
    expect(frame.allowance).toBe(frame.dice!.reduce((a, b) => a + b, 0));
  });

  it('is not offered outside its own charge phase, nor to a unit that cannot charge', () => {
    expect(
      abilityOption({ ...field(), phase: 'movement' }, STEG_A, STEGADON_CHARGE_ID),
    ).toBeUndefined();
    const far = arena({ [STEG_A]: [30, 56, 0], [DRYADS]: [30, 30] }, 'charge');
    expect(abilityOption(far, STEG_A, STEGADON_CHARGE_ID)).toBeUndefined();
  });
});

describe('Lead the Stampede (100f-db21-780d-fc8e)', () => {
  // Two Stegadons that charged, one either side of the Dryads, each within 1".
  const field = (phase: Phase, active = 0) => {
    const s = arena(
      { [STEG_A]: [30, 34.5, 0], [STEG_B]: [30, 25.5, 180], [DRYADS]: [30, 30] },
      phase,
      active,
    );
    s.units[STEG_A]!.charged = true;
    s.units[STEG_B]!.charged = true;
    return s;
  };

  it('rolls a D3 for each friendly unit that charged within 1" of the target, 2+ inflicting that much', () => {
    const s = field('charge');
    for (const id of [STEG_A, STEG_B]) {
      expect(unitDistance(scenario, s.units[id]!, s.units[DRYADS]!)).toBeLessThanOrEqual(1);
    }
    expect(abilityOption(s, STEG_A, LEAD_THE_STAMPEDE_ID)?.targets).toEqual([DRYADS]);
    const r = applyUntil(engine, s, use(STEG_A, LEAD_THE_STAMPEDE_ID, { target: DRYADS }), (x) =>
      rolls(x.events, 'Lead the Stampede').some((d) => d === 1),
    );
    const dice = rolls(r.events, 'Lead the Stampede');
    expect(dice).toHaveLength(2);
    const expected = dice.filter((d) => d >= 2).reduce((a, b) => a + b, 0);
    expect(damageFrom(r.events, 'Lead the Stampede')).toBe(expected);
    expect(aliveIndices(r.state.units[DRYADS]!)).toHaveLength(10 - expected);
    // Once per turn for the army.
    expect(abilityOption(r.state, STEG_B, LEAD_THE_STAMPEDE_ID)).toBeUndefined();
  });

  it('counts only units that charged, and is offered only to a unit that charged', () => {
    const s = field('charge');
    s.units[STEG_B]!.charged = false;
    expect(abilityOption(s, STEG_B, LEAD_THE_STAMPEDE_ID)).toBeUndefined();
    const r = engine.apply(s, use(STEG_A, LEAD_THE_STAMPEDE_ID, { target: DRYADS }));
    expect(rolls(r.events, 'Lead the Stampede')).toHaveLength(1);
  });

  it("is offered in the opponent's charge phase once they have finished it (Any Charge Phase, I106)", () => {
    const s = field('charge', 1);
    const after = engine.apply(s, { t: 'pass' }).state;
    expect(engine.decision(after)).toMatchObject({ kind: 'reaction', trigger: 'phase:charge' });
    expect(packOptions(after, 0)).toContain(LEAD_THE_STAMPEDE_ID);
    const r = engine.apply(after, use(STEG_A, LEAD_THE_STAMPEDE_ID, { target: DRYADS }));
    expect(rolls(r.events, 'Lead the Stampede')).toHaveLength(2);
    expect(r.state.players[0].usedOncePerTurn).toContain(LEAD_THE_STAMPEDE_ID);
  });
});

describe('Thunderous Charge (e937-bbba-e679-ab18)', () => {
  // The Chief within 1" of Belthanos, or of the Dryads.
  const field = (enemy: string) => {
    const y = enemy === DRYADS ? 34.5 : 36;
    const s = arena({ [CHIEF]: [30, y, 0], [enemy]: [30, 30, 0] }, 'charge');
    s.units[CHIEF]!.charged = true;
    return enterCombat(engine, s);
  };

  it('is a start-of-combat ability (I114): a D3, 2+ is that much mortal damage and Strike-last on a Monster', () => {
    const s = field(BELTHANOS);
    expect(packOptions(s, 0)).toContain(THUNDEROUS_CHARGE_ID);
    const r = applyUntil(engine, s, use(CHIEF, THUNDEROUS_CHARGE_ID, { target: BELTHANOS }), (x) =>
      rolls(x.events, 'Thunderous Charge').some((d) => d >= 2),
    );
    const roll = rolls(r.events, 'Thunderous Charge')[0]!;
    expect(damageFrom(r.events, 'Thunderous Charge')).toBe(roll);
    expect(hasEffectiveKeyword(scenario, r.state, r.state.units[BELTHANOS]!, 'STRIKE-LAST')).toBe(
      true,
    );
    expect(packOptions(r.state, 0)).not.toContain(THUNDEROUS_CHARGE_ID);
  });

  it('does nothing on a 1, and gives no Strike-last to a unit that is not a Monster', () => {
    const miss = applyUntil(
      engine,
      field(BELTHANOS),
      use(CHIEF, THUNDEROUS_CHARGE_ID, { target: BELTHANOS }),
      (x) => rolls(x.events, 'Thunderous Charge')[0] === 1,
    );
    expect(damageFrom(miss.events, 'Thunderous Charge')).toBe(0);
    expect(
      hasEffectiveKeyword(scenario, miss.state, miss.state.units[BELTHANOS]!, 'STRIKE-LAST'),
    ).toBe(false);
    expect(miss.state.players[0].usedOncePerTurn).toContain(THUNDEROUS_CHARGE_ID);
    const dryads = applyUntil(
      engine,
      field(DRYADS),
      use(CHIEF, THUNDEROUS_CHARGE_ID, { target: DRYADS }),
      (x) => rolls(x.events, 'Thunderous Charge')[0] === 3,
    );
    expect(damageFrom(dryads.events, 'Thunderous Charge')).toBe(3);
    expect(effectsOf(dryads.state, `${THUNDEROUS_CHARGE_ID}:strike-last`)).toHaveLength(0);
  });

  it('is not offered to a Chief that did not charge', () => {
    const s = arena({ [CHIEF]: [30, 36, 0], [BELTHANOS]: [30, 30, 0] }, 'charge');
    expect(packOptions(enterCombat(engine, s), 0)).not.toContain(THUNDEROUS_CHARGE_ID);
  });
});

describe('Call of Itzl (237a-edf5-53bb-95ce)', () => {
  const field = () => {
    const s = arena(
      { [CHIEF]: [30, 34.5, 0], [STEG_A]: [30, 25.5, 180], [DRYADS]: [30, 30] },
      'charge',
    );
    return enterCombat(engine, s);
  };
  const situation = (s: GameState, attacker: UnitId, w: ReturnType<typeof meleeOf>) => ({
    attacker: s.units[attacker]!,
    target: s.units[DRYADS]!,
    weapon: w,
    mode: 'fight' as const,
  });

  it('gives +1 to hit to the Companion weapons of friendly Skink Monsters against the target, this phase', () => {
    const s = field();
    expect(packOptions(s, 0)).toContain(CALL_OF_ITZL_ID);
    const r = engine.apply(s, use(CHIEF, CALL_OF_ITZL_ID, { target: DRYADS }));
    expect(effectsOf(r.state, CALL_OF_ITZL_ID)).toMatchObject([
      { targetUnit: DRYADS, expires: 'phase' },
    ]);
    const horns = meleeOf(r.state, r.state.units[STEG_A]!, HORNS);
    const mods = attackModifiers(scenario, r.state, situation(r.state, STEG_A, horns));
    expect(mods).toContainEqual(
      expect.objectContaining({ stat: 'hit', value: 1, source: 'Call of Itzl' }),
    );
    // The ability names Companion weapons, so the Companion rule does not drop it (I268).
    expect(sumModifiers(mods, horns).hit).toBe(1);
    // Not for a weapon that is not a Companion weapon.
    const spear = meleeOf(r.state, r.state.units[CHIEF]!, "Chief's Warspear");
    const spearMods = attackModifiers(scenario, r.state, situation(r.state, CHIEF, spear));
    expect(spearMods.some((m) => m.source === 'Call of Itzl')).toBe(false);
    // Once per battle for the army.
    expect(r.state.players[0].usedOncePerBattle).toContain(CALL_OF_ITZL_ID);
    expect(packOptions(r.state, 0)).not.toContain(CALL_OF_ITZL_ID);
  });
});

describe('Guardian of the Skies (e648-d2d5-7ddc-40f6)', () => {
  const field = () =>
    arena(
      { [TETAXI]: [30, 30], [STEG_A]: [30, 38, 0], [STEG_B]: [30, 60, 0], [BELTHANOS]: [50, 40] },
      'shooting',
      1,
    );
  const guarded = (s: GameState, target: UnitId, mode: 'shoot' | 'fight') =>
    attackModifiers(scenario, s, {
      attacker: s.units[BELTHANOS]!,
      target: s.units[target]!,
      weapon: weapon({ kind: mode === 'shoot' ? 'ranged' : 'melee', range: 24 }),
      mode,
    }).some((m) => m.stat === 'hit' && m.value === -1 && m.source === 'Guardian of the Skies');

  it('takes 1 from hit rolls for shooting attacks at friendly Seraphon units wholly within 12"', () => {
    const s = field();
    expect(guarded(s, STEG_A, 'shoot')).toBe(true);
    expect(guarded(s, TETAXI, 'shoot')).toBe(true);
    expect(guarded(s, STEG_B, 'shoot')).toBe(false);
    expect(guarded(s, STEG_A, 'fight')).toBe(false);
  });
});

describe("Dark Omens (d8ab-57dd-3d69-a4f0) and Tepok's Will (5f26-11d8-fc9b-d639)", () => {
  const field = () =>
    arena({ [TETAXI]: [30, 30], [DRYADS]: [30, 38], [BELTHANOS]: [30, 60] }, 'hero');

  it('makes a visible enemy unit within 12" a dark omen for the rest of the turn, once per turn', () => {
    const s = field();
    expect(abilityOption(s, TETAXI, DARK_OMENS_ID)?.targets).toEqual([DRYADS]);
    const r = engine.apply(s, use(TETAXI, DARK_OMENS_ID, { target: DRYADS }));
    expect(isDarkOmen(r.state, 0, r.state.units[DRYADS]!)).toBe(true);
    expect(effectsOf(r.state, DARK_OMENS_ID)).toMatchObject([{ expires: 'turn' }]);
    expect(abilityOption(r.state, TETAXI, DARK_OMENS_ID)).toBeUndefined();
    expect(() => engine.apply(s, use(TETAXI, DARK_OMENS_ID, { target: BELTHANOS }))).toThrow();
  });

  /** Passes until the end of the turn's questions: the Tepok's Will question or the next turn. */
  function toTurnEnd(s0: GameState): GameState {
    let s = s0;
    for (let i = 0; i < 60 && s.active === 0; i++) {
      const d = engine.decision(s)!;
      if (d.kind === 'packChoice' && d.key === TEPOKS_WILL_KEY) return s;
      s = engine.apply(s, d.kind === 'packChoice' ? engine.defaultAction(s) : { t: 'pass' }).state;
    }
    return s;
  }
  /** The dark omen on the Dryads, then the Dryads destroyed, in the hero phase. */
  function omenDestroyed(): GameState {
    const s = editable(engine.apply(field(), use(TETAXI, DARK_OMENS_ID, { target: DRYADS })).state);
    keepOnly(s, [TETAXI, BELTHANOS]);
    s.players[0].ext = { seraphon: { asterisms: ['Coils of Sotek'], stages: ['malefactor'] } };
    return s;
  }

  it("Tepok's Will: offered at the end of the turn once a dark omen was destroyed this turn (I278)", () => {
    const s = engine.apply(field(), use(TETAXI, DARK_OMENS_ID, { target: DRYADS })).state;
    expect(tepoksWillReady(scenario, s, s.units[TETAXI]!)).toBe(false);
    // Never a unit option: a question at the end of the player's turn.
    expect(abilityOption(s, TETAXI, TEPOKS_WILL_ID)).toBeUndefined();
    // With no destroyed dark omen nothing is asked: the turn ends.
    expect(toTurnEnd(s).active).toBe(1);
    const gone = omenDestroyed();
    expect(tepoksWillReady(scenario, gone, gone.units[TETAXI]!)).toBe(true);
    const end = toTurnEnd(gone);
    const d = engine.decision(end);
    expect(d).toMatchObject({
      kind: 'packChoice',
      player: 0,
      key: TEPOKS_WILL_KEY,
      min: 0,
      max: 1,
    });
    // Only the asterisms not witnessed yet.
    expect(d?.kind === 'packChoice' ? d.options.map((o) => o.id) : []).toEqual([
      'Rays of Chotec',
      'Jaws of Itzl',
      'Eye of Tepok',
    ]);
    expect(() => engine.apply(end, { t: 'choose', value: 'Coils of Sotek' })).toThrow();
    const r = engine.apply(end, { t: 'choose', value: 'Jaws of Itzl' });
    expect(witnessedAsterisms(r.state, 0)).toEqual(['Coils of Sotek', 'Jaws of Itzl']);
    expect(r.events.some((e) => e.t === 'note' && e.text.includes("Tepok's Will"))).toBe(true);
    // Once per battle.
    expect(tepoksWillReady(scenario, r.state, r.state.units[TETAXI]!)).toBe(false);
    expect(r.state.players[0].usedOncePerBattle).toContain(TEPOKS_WILL_ID);
  });

  it("Tepok's Will can be passed (it stays for later) and is not asked with every asterism witnessed", () => {
    const end = toTurnEnd(omenDestroyed());
    const passed = engine.apply(end, { t: 'pass' }).state;
    expect(witnessedAsterisms(passed, 0)).toEqual(['Coils of Sotek']);
    expect(passed.players[0].usedOncePerBattle ?? []).not.toContain(TEPOKS_WILL_ID);
    const all = omenDestroyed();
    all.players[0].ext = { seraphon: { asterisms: [...ASTERISMS], stages: ['malefactor'] } };
    expect(toTurnEnd(all).active).toBe(1);
  });

  it("Tepok's Will is the NPC's: it witnesses an asterism", () => {
    const end = toTurnEnd(omenDestroyed());
    const a = chooseAction(engine, end);
    expect(a.t).toBe('choose');
    const r = engine.apply(end, a);
    expect(witnessedAsterisms(r.state, 0)).toHaveLength(2);
  });
});

describe('The Stone of Tehemundi (7126-aa54-97fd-52bd)', () => {
  const field = () =>
    arena({ [TETAXI]: [30, 30], [DRYADS]: [30, 38], [WARSONG]: [40, 40] }, 'hero');
  const stone = getAbility(STONE_OF_TEHEMUNDI_ID)!;
  /** Resolves the prayer on `target` with chanting roll `roll`, for the first seed `ok` accepts. */
  function resolve(target: UnitId, roll: number, ok: (dice: number[]) => boolean, omen = false) {
    for (let seed = 1; seed < 500; seed++) {
      const s = field();
      if (omen)
        s.effects = [
          {
            id: DARK_OMENS_ID,
            name: 'Dark omen',
            sourceUnit: TETAXI,
            targetUnit: target,
            owner: 0,
            expires: 'turn',
          },
        ];
      const ctx = ctxOf(s, seed);
      stone.resolve!({ ctx, unit: s.units[TETAXI]!, target: s.units[target]!, roll });
      const dice = rolls(
        ctx.events,
        `The Stone of Tehemundi (above ${profileOf(scenario, s.units[target]!).health})`,
      );
      if (ok(dice)) return { s, dice };
    }
    throw new Error('no seed gave the wanted dice');
  }

  it('is a prayer of Tetaxi, chanting value 4, at a visible enemy unit within 18"', () => {
    const o = abilityOption(field(), TETAXI, STONE_OF_TEHEMUNDI_ID);
    expect(o).toMatchObject({ kind: 'prayer' });
    expect(o?.targets).toEqual(expect.arrayContaining([DRYADS, WARSONG]));
    expect(stone.chantingValue).toBe(4);
  });

  it('rolls a dice; above the Health, 1 model is slain', () => {
    const { s, dice } = resolve(DRYADS, 4, (d) => d.length === 1 && d[0]! > 1);
    expect(dice).toHaveLength(1);
    expect(aliveIndices(s.units[DRYADS]!)).toHaveLength(9);
    const low = resolve(WARSONG, 4, (d) => d.length === 1);
    expect(low.s.units[WARSONG]!.status).toBe('battlefield');
  });

  it('rolls 2D6 against a dark omen or on a chanting roll of 8+, destroying a last model', () => {
    const omen = resolve(WARSONG, 4, (d) => d.length === 2 && d[0]! + d[1]! > 7, true);
    expect(omen.s.units[WARSONG]!.status).toBe('destroyed');
    const high = resolve(WARSONG, 8, (d) => d.length === 2 && d[0]! + d[1]! <= 7);
    expect(high.s.units[WARSONG]!.status).toBe('battlefield');
    expect(high.s.units[WARSONG]!.damage).toBe(0);
  });
});

describe('Gauntlet of Serpents (717d-6934-a055-1cb2)', () => {
  // Belthanos (player 1) charges in its own turn, 8.7" from the Bastiladon.
  const declared = () => {
    const s = arena({ [BASTILADON]: [30, 44, 0], [BELTHANOS]: [30, 30, 0] }, 'charge', 1);
    return engine.apply(s, { t: 'charge', unit: BELTHANOS }).state;
  };
  const used = () => engine.apply(declared(), use(BASTILADON, GAUNTLET_OF_SERPENTS_ID)).state;

  it('is a reaction to a declared charge; the charging player then picks the effect', () => {
    const s = declared();
    expect(engine.decision(s)).toMatchObject({ kind: 'reaction', player: 0 });
    expect(packOptions(s, 0)).toEqual([GAUNTLET_OF_SERPENTS_ID]);
    const asked = used();
    const d = engine.decision(asked);
    expect(d).toMatchObject({ kind: 'packChoice', player: 1, key: GAUNTLET_KEY, min: 1, max: 1 });
    expect(d?.kind === 'packChoice' ? d.options.map((o) => o.id) : []).toEqual(['avoid', 'brave']);
    expect(asked.players[0].usedOncePerTurn).toContain(GAUNTLET_OF_SERPENTS_ID);
  });

  it('Avoid the Serpents: the charge has no effect, and it cannot be re-rolled', () => {
    const r = engine.apply(used(), { t: 'choose', value: 'avoid' });
    expect(r.events.some((e) => e.t === 'chargeRoll')).toBe(false);
    expect(r.state.units[BELTHANOS]!.charged).toBe(false);
    expect(engine.decision(r.state)).toMatchObject({ kind: 'main', phase: 'charge', player: 1 });
    expect(
      engine.unitOptions(r.state, BELTHANOS).some((o) => o.t === 'command' || o.t === 'charge'),
    ).toBe(false);
  });

  it('is offered against a Counter-charge too, and Avoid the Serpents ends it (I1103)', () => {
    const s = arena({ [BASTILADON]: [30, 44, 0], [BELTHANOS]: [30, 30, 0] }, 'charge', 0);
    s.players[1].cp = 4;
    const offer = engine.apply(s, { t: 'pass' }).state;
    const counter = { t: 'command' as const, command: 'counterCharge' as const, unit: BELTHANOS };
    const asked = engine.apply(offer, counter).state;
    expect(engine.decision(asked)).toMatchObject({ kind: 'reaction', player: 0 });
    expect(packOptions(asked, 0)).toEqual([GAUNTLET_OF_SERPENTS_ID]);
    const picked = engine.apply(asked, use(BASTILADON, GAUNTLET_OF_SERPENTS_ID)).state;
    expect(engine.decision(picked)).toMatchObject({ kind: 'packChoice', player: 1 });
    const avoid = engine.apply(picked, { t: 'choose', value: 'avoid' });
    expect(avoid.events.some((e) => e.t === 'chargeRoll')).toBe(false);
    expect(avoid.state.units[BELTHANOS]!.charged).toBe(false);
    expect(avoid.state.phase).not.toBe('charge'); // the enemy's charge phase goes on to its end
    const brave = engine.apply(picked, { t: 'choose', value: 'brave' });
    expect(brave.events.some((e) => e.t === 'chargeRoll')).toBe(true);
  });

  it('Brave the Serpents: the charge is rolled, then a dice per point of the roll, 4+ is 1 mortal damage', () => {
    const r = engine.apply(used(), { t: 'choose', value: 'brave' });
    const charge = r.events.find((e) => e.t === 'chargeRoll');
    if (charge?.t !== 'chargeRoll') throw new Error('no charge roll');
    const dice = rolls(r.events, 'Gauntlet of Serpents');
    expect(dice).toHaveLength(charge.dice[0] + charge.dice[1]);
    expect(damageFrom(r.events, 'Gauntlet of Serpents')).toBe(dice.filter((d) => d >= 4).length);
  });

  it('drops the charge move of a charger the serpents destroy', () => {
    const s = used();
    const frail = editable(s);
    frail.units[BELTHANOS]!.damage = 13;
    const r = applyUntil(engine, frail, { t: 'choose', value: 'brave' }, (x) =>
      x.events.some((e) => e.t === 'chargeRoll' && e.success),
    );
    if (r.state.units[BELTHANOS]!.status === 'destroyed') {
      expect(r.state.stack.some((f) => f.t === 'place')).toBe(false);
    }
    const destroyed = applyUntil(
      engine,
      frail,
      { t: 'choose', value: 'brave' },
      (x) =>
        x.state.units[BELTHANOS]!.status === 'destroyed' &&
        x.events.some((e) => e.t === 'chargeRoll' && e.success),
    );
    expect(destroyed.state.stack.some((f) => f.t === 'place')).toBe(false);
  });

  it('is offered once per turn for the army, and not against a charger beyond 12"', () => {
    const s = arena({ [BASTILADON]: [30, 44, 0], [BELTHANOS]: [30, 30, 0] }, 'charge', 1);
    s.players[0].usedOncePerTurn = [GAUNTLET_OF_SERPENTS_ID];
    expect(engine.decision(engine.apply(s, { t: 'charge', unit: BELTHANOS }).state)?.kind).not.toBe(
      'reaction',
    );
    const far = arena(
      { [BASTILADON]: [30, 60, 0], [BELTHANOS]: [30, 30, 0], [STEG_A]: [30, 44, 0] },
      'charge',
      1,
    );
    expect(
      engine.decision(engine.apply(far, { t: 'charge', unit: BELTHANOS }).state)?.kind,
    ).not.toBe('reaction');
  });
});

describe('Astral Revelation (dc96-0a4f-b901-f54b)', () => {
  const field = () =>
    arena(
      { [STARSEER]: [30, 30], [DRYADS]: [30, 38], [BELTHANOS]: [40, 34], [STEG_A]: [20, 45, 0] },
      'hero',
    );
  const prayer = getAbility(ASTRAL_REVELATION_ID)!;
  const fightMods = (s: GameState, target: UnitId, w = weapon()) =>
    attackModifiers(scenario, s, {
      attacker: s.units[STEG_A]!,
      target: s.units[target]!,
      weapon: w,
      mode: 'fight',
    });

  it('is a prayer of the Starseer, chanting value 3, at a visible enemy unit within 12"', () => {
    const o = abilityOption(field(), STARSEER, ASTRAL_REVELATION_ID);
    expect(o).toMatchObject({ kind: 'prayer' });
    expect(o?.targets).toEqual(expect.arrayContaining([DRYADS, BELTHANOS]));
    expect(prayer.chantingValue).toBe(3);
    expect(prayer.highChantThreshold).toBe(6);
  });

  it('adds 1 to wound rolls for combat attacks at the target until the start of the next turn; a second target on 6+', () => {
    const s = field();
    const one = ctxOf(s, 1);
    prayer.resolve!({
      ctx: one,
      unit: s.units[STARSEER]!,
      target: s.units[DRYADS]!,
      secondTarget: s.units[BELTHANOS]!,
      roll: 5,
    });
    expect(effectsOf(s, ASTRAL_REVELATION_ID)).toMatchObject([
      { targetUnit: DRYADS, expires: 'startOfNextTurn' },
    ]);
    expect(fightMods(s, DRYADS)).toContainEqual(
      expect.objectContaining({ stat: 'wound', value: 1, source: 'Astral Revelation' }),
    );
    expect(fightMods(s, BELTHANOS).some((m) => m.source === 'Astral Revelation')).toBe(false);
    const t = field();
    prayer.resolve!({
      ctx: ctxOf(t, 1),
      unit: t.units[STARSEER]!,
      target: t.units[DRYADS]!,
      secondTarget: t.units[BELTHANOS]!,
      roll: 6,
    });
    expect(
      effectsOf(t, ASTRAL_REVELATION_ID)
        .map((e) => e.targetUnit)
        .sort(),
    ).toEqual([BELTHANOS, DRYADS].sort());
    // Shooting attacks are not combat attacks.
    const shot = attackModifiers(scenario, t, {
      attacker: t.units[STEG_A]!,
      target: t.units[DRYADS]!,
      weapon: weapon({ kind: 'ranged', range: 24 }),
      mode: 'shoot',
    });
    expect(shot.some((m) => m.source === 'Astral Revelation')).toBe(false);
  });

  it('is a positive modifier that Companion weapons ignore (I272)', () => {
    const s = field();
    prayer.resolve!({
      ctx: ctxOf(s, 1),
      unit: s.units[STARSEER]!,
      target: s.units[DRYADS]!,
      roll: 3,
    });
    const horns = meleeOf(s, s.units[STEG_A]!, HORNS);
    expect(sumModifiers(fightMods(s, DRYADS, horns), horns).wound).toBe(0);
    expect(sumModifiers(fightMods(s, DRYADS), weapon()).wound).toBe(1);
  });
});

describe('the Seraphon NPC (D1b, src/ai/seraphonUnits.ts through the baseline)', () => {
  it('uses Gauntlet of Serpents, and braves the serpents only with wounds to spare', () => {
    const s = arena({ [BASTILADON]: [30, 44, 0], [BELTHANOS]: [30, 30, 0] }, 'charge', 1);
    const declared = engine.apply(s, { t: 'charge', unit: BELTHANOS }).state;
    expect(chooseAction(engine, declared)).toEqual(use(BASTILADON, GAUNTLET_OF_SERPENTS_ID));
    const asked = engine.apply(declared, use(BASTILADON, GAUNTLET_OF_SERPENTS_ID)).state;
    expect(engine.defaultAction(asked)).toEqual({ t: 'choose', value: 'brave' });
    const hurt = editable(declared);
    hurt.units[BELTHANOS]!.damage = 9;
    const askedHurt = engine.apply(hurt, use(BASTILADON, GAUNTLET_OF_SERPENTS_ID)).state;
    expect(engine.defaultAction(askedHurt)).toEqual({ t: 'choose', value: 'avoid' });
  });

  it('marks the Stone of Tehemundi target with Dark Omens first, then chants the Stone at it', () => {
    const s = arena(
      { [TETAXI]: [30, 30], [DRYADS]: [30, 38], [WARSONG]: [38, 34], [BELTHANOS]: [24, 36] },
      'hero',
    );
    // The Warsong Revenant: Health 7, so 2D6 slays it more often than not; Belthanos (14) never.
    const omen = chooseAction(engine, s);
    expect(omen).toEqual(use(TETAXI, DARK_OMENS_ID, { target: WARSONG }));
    const next = engine.apply(s, omen!).state;
    expect(chooseAction(engine, next)).toEqual(
      use(TETAXI, STONE_OF_TEHEMUNDI_ID, { target: WARSONG }),
    );
  });

  it('uses Thunderous Charge on a Monster first', () => {
    // Belthanos on one side of the Chief, the Dryads (closer to being destroyed) on the other.
    const s = arena(
      { [CHIEF]: [30, 36, 0], [BELTHANOS]: [30, 30, 0], [DRYADS]: [30, 40] },
      'charge',
    );
    s.units[CHIEF]!.charged = true;
    const combat = enterCombat(engine, s);
    const d = engine.decision(combat);
    if (d?.kind !== 'reaction') throw new Error('no start-of-combat window');
    const thunder = d.options.find((x) => x.abilityId === THUNDEROUS_CHARGE_ID);
    expect([...(thunder?.targets ?? [])].sort()).toEqual([BELTHANOS, DRYADS].sort());
    expect(chooseAction(engine, combat)).toEqual(
      use(CHIEF, THUNDEROUS_CHARGE_ID, { target: BELTHANOS }),
    );
  });

  it('takes Stegadon Charge for a Stegadon 7" to 11" from the enemy, then charges with it', () => {
    const s = arena({ [STEG_A]: [30, 44, 0], [DRYADS]: [30, 30] }, 'charge');
    const gap = unitDistance(scenario, s.units[STEG_A]!, s.units[DRYADS]!);
    expect(gap).toBeGreaterThan(7);
    expect(gap).toBeLessThanOrEqual(11);
    const first = chooseAction(engine, s);
    expect(first).toEqual(use(STEG_A, STEGADON_CHARGE_ID));
    const next = engine.apply(s, first!).state;
    expect(chooseAction(engine, next)).toEqual({ t: 'charge', unit: STEG_A });
  });
});
