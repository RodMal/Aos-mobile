import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  abilityWeapon,
  castingBonusOf,
  getAbility,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { eligibleUnbinders } from '../../engine/abilities/magic.js';
import { aliveCount, profileOf, unitDistance } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { GameEvent, GameState } from '../../engine/types.js';
import { khazaliteKit, notes } from './khazaliteHolds.fixtures.js';
import {
  forgePriests,
  GAZUL_ID,
  GRIMNIRS_WRATH_ID,
  GROMBRINDAL_ID,
  grudgeMarks,
  grudgesMet,
  heldMarks,
  HONOUR_VALAYA_ID,
  INGHILDE_ID,
  KHAZALITE_HOLDS_EXTENSION as EXT,
  LET_IT_BE_KNOWN_ID,
  MOLTEN_BLESSING_ID,
  RECLAIM_THE_KARAKS_ID,
  SPENDING_THE_FORGE_ID,
  STAND_FIRM_ID,
  THORGRIMS_BEARD_ID,
} from './khazaliteHolds.js';

const kit = khazaliteKit(
  [
    { name: 'High Kyng Valankrom', regiment: 0, general: true },
    { name: 'Clanshields', regiment: 0 },
    { name: 'Runewright', regiment: 0 },
    { name: 'Valayan Guardians with Rune Axes and Shields', regiment: 0 },
    { name: 'Auric Runesmiter', regiment: 1 },
    { name: 'Hearthguard Berzerkers', regiment: 1 },
    { name: 'Gotrek Gurnisson', regiment: 1 },
  ],
  { factionTerrain: 'Magmic Battleforge' },
);
const { scenario, engine } = kit;
const KYNG = '0:0';
const SHIELDS = '0:1';
const WRIGHT = '0:2';
const VALAYANS = '0:3';
const SMITER = '0:4';
const HEARTHGUARD = '0:5';
const GOTREK = '0:6';
const FORGE = '0:terrain';
const DRYCHA = '1:3';
const DRYADS = '1:6';

const marks = (s: GameState, id: string) => grudgeMarks(scenario, s, s.units[id]!);
const slay = (s: GameState, id: string, n: number) => {
  for (const m of s.units[id]!.models.slice(0, n)) m.alive = false;
};
const melee = (s: GameState, id: string) => {
  const w = profileOf(scenario, s.units[id]!).weapons.find((x) => x.kind === 'melee')!;
  return abilityWeapon(scenario, s, s.units[id]!, w).attacks.plus - w.attacks.plus;
};

describe('Khazalite Holds battle traits and the Magmic Battleforge (KH4)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['khazalite-holds']!;
    const names = new Map(faction.battleTraits.map((t) => [t.id, t.name]));
    for (const ws of faction.warscrolls) for (const a of ws.abilities) names.set(a.id, a.name);
    for (const id of [
      THORGRIMS_BEARD_ID,
      RECLAIM_THE_KARAKS_ID,
      LET_IT_BE_KNOWN_ID,
      GAZUL_ID,
      HONOUR_VALAYA_ID,
      INGHILDE_ID,
      STAND_FIRM_ID,
      GRIMNIRS_WRATH_ID,
      GROMBRINDAL_ID,
      SPENDING_THE_FORGE_ID,
      MOLTEN_BLESSING_ID,
    ]) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it("Thorgrim's Beard!: one mark for each grudge met, up to 3, the general's never to the general", () => {
    const s = kit.fresh([KYNG, SHIELDS, HEARTHGUARD, DRYADS], 'end');
    expect(grudgesMet(scenario, s, 0)).toEqual([]);
    // A unit was destroyed, the general was damaged, a Grimmdron unit charged and is in combat,
    // and a Kromdron unit contests an objective with an enemy unit.
    s.unitsDestroyedThisTurn = [{ id: WRIGHT, owner: 0, isHero: true }];
    s.damagedInPhases = { [KYNG]: ['combat'] };
    const o = scenario.battlefield.objectives[0]!;
    kit.near(s, HEARTHGUARD, DRYADS, 0.5, o.x, o.y);
    s.units[HEARTHGUARD]!.charged = true;
    placeUnit(scenario, s, SHIELDS, o.x, o.y + 3);
    placeUnit(scenario, s, DRYADS, o.x + 2, o.y - 1);
    expect(grudgesMet(scenario, s, 0)).toEqual(['destroyed', 'contest', 'charge', 'general']);

    const ctx = kit.ctx(s);
    EXT.turnEndChoices!(ctx, 0);
    kit.answer(ctx, SHIELDS);
    kit.answer(ctx); // The second grudge is let go: it is not 1 of the 3.
    kit.answer(ctx, SHIELDS);
    expect(kit.question(s)!.prompt).toContain('Your general was damaged');
    expect(kit.question(s)!.options.map((x) => x.id)).not.toContain(KYNG);
    kit.answer(ctx, HEARTHGUARD);
    expect(kit.question(s)).toBeUndefined();
    expect([marks(s, SHIELDS), marks(s, HEARTHGUARD), marks(s, KYNG)]).toEqual([2, 1, 0]);
  });

  it("Thorgrim's Beard!: a Grimmdron unit that destroyed an enemy unit holds no grudge", () => {
    const s = kit.fresh([KYNG, HEARTHGUARD, DRYADS, DRYCHA], 'combat');
    kit.near(s, HEARTHGUARD, DRYADS, 0.5);
    s.units[HEARTHGUARD]!.charged = true;
    expect(grudgesMet(scenario, s, 0)).toEqual(['charge']);
    const events: GameEvent[] = [
      {
        t: 'attacks',
        attacker: HEARTHGUARD,
        target: DRYCHA,
        weapon: 'w',
        mode: 'fight',
        attacks: 1,
        hits: 1,
        crits: 0,
        wounds: 1,
        unsaved: 1,
        mortal: 0,
        damage: 2,
        warded: 0,
        dice: { hit: [], wound: [], save: [], ward: [] },
      },
      {
        t: 'damage',
        unit: DRYCHA,
        amount: 2,
        slain: 1,
        destroyed: true,
        source: `${s.units[HEARTHGUARD]!.name} (fight)`,
      },
    ];
    EXT.afterAction!(kit.ctx(s, [], events), 0);
    expect(grudgesMet(scenario, s, 0)).toEqual([]);
  });

  it("Thorgrim's Beard!: a destroyed general gives up to 3 units a mark, never Gotrek", () => {
    const s = kit.fresh([SHIELDS, WRIGHT, SMITER, HEARTHGUARD, GOTREK], 'end');
    s.unitsDestroyedThisTurn = [{ id: KYNG, owner: 0, isHero: true }];
    const ctx = kit.ctx(s);
    EXT.turnEndChoices!(ctx, 0);
    const q = kit.question(s)!;
    expect(q.max).toBe(3);
    expect(q.options.map((x) => x.id)).toEqual([SHIELDS, WRIGHT, SMITER, HEARTHGUARD]);
    kit.answer(ctx, SHIELDS, WRIGHT, SMITER);
    expect([SHIELDS, WRIGHT, SMITER, HEARTHGUARD].map((id) => marks(s, id))).toEqual([1, 1, 1, 0]);
  });

  it('Reclaim the Karaks: a mark for an objective lost at home, and one less after a retreat', () => {
    const s = kit.fresh([SHIELDS, HEARTHGUARD, DRYADS], 'hero');
    const mine = scenario.battlefield.objectives.filter((o) => {
      const ctx = kit.ctx(s, [], [{ t: 'objective', objective: o.id, controller: 1 }]);
      const before = s.stack.length;
      EXT.afterActionChoices!(ctx, 0);
      const asked = s.stack.length > before;
      s.stack = [];
      return asked;
    });
    // Some objectives stand in the army's own territory and some do not.
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThan(scenario.battlefield.objectives.length);
    const own = kit.ctx(s, [], [{ t: 'objective', objective: mine[0]!.id, controller: 0 }]);
    EXT.afterActionChoices!(own, 0);
    expect(kit.question(s)).toBeUndefined();

    const ctx = kit.ctx(s, [], [{ t: 'objective', objective: mine[0]!.id, controller: 1 }]);
    EXT.afterActionChoices!(ctx, 0);
    kit.answer(ctx, SHIELDS);
    expect(marks(s, SHIELDS)).toBe(1);
    const retreat: GameEvent = {
      t: 'moved',
      unit: SHIELDS,
      kind: 'retreat',
      dice: [],
      distance: 4,
    };
    EXT.afterAction!(kit.ctx(s, [], [retreat]), 0);
    expect(marks(s, SHIELDS)).toBe(0);
    EXT.afterAction!(kit.ctx(s, [], [retreat]), 0);
    expect(marks(s, SHIELDS)).toBe(0);
  });

  it('Let It Be Known!: a visible non-Hero unit wholly within 12" counts 1 more mark until your next turn', () => {
    const s = kit.fresh([KYNG, SHIELDS, WRIGHT, GOTREK, DRYADS]);
    placeUnit(scenario, s, KYNG, 20, 20);
    placeUnit(scenario, s, SHIELDS, 20, 26);
    placeUnit(scenario, s, WRIGHT, 25, 20);
    placeUnit(scenario, s, GOTREK, 15, 20);
    placeUnit(scenario, s, DRYADS, 20, 40);
    expect(kit.offered(s, KYNG)).toContain(LET_IT_BE_KNOWN_ID);
    expect(kit.targetsOf(s, KYNG, LET_IT_BE_KNOWN_ID)).toEqual([SHIELDS]);
    const r = engine.apply(s, {
      t: 'ability',
      unit: KYNG,
      abilityId: LET_IT_BE_KNOWN_ID,
      target: SHIELDS,
    });
    expect(marks(r.state, SHIELDS)).toBe(1);
    expect(heldMarks(r.state.units[SHIELDS]!)).toBe(0);
    // Once per turn for the army.
    expect(kit.offered(r.state, WRIGHT)).not.toContain(LET_IT_BE_KNOWN_ID);
    placeUnit(scenario, s, SHIELDS, 20, 36);
    expect(kit.offered(s, KYNG)).not.toContain(LET_IT_BE_KNOWN_ID);
  });

  it('Gazul, Remember the Fallen!: +1 Attacks while at least half the models are slain', () => {
    const s = kit.fresh([SHIELDS, HEARTHGUARD]);
    slay(s, SHIELDS, 4);
    expect(melee(s, SHIELDS)).toBe(0);
    slay(s, SHIELDS, 5);
    expect(melee(s, SHIELDS)).toBe(1);
    // A returned model no longer counts as slain.
    s.units[SHIELDS]!.models[0]!.alive = true;
    expect(melee(s, SHIELDS)).toBe(0);
    slay(s, HEARTHGUARD, 3);
    expect(melee(s, HEARTHGUARD)).toBe(1);
  });

  it('We Honour Valaya!: D3 mortal damage each (3 for Valayan), then heal or return models', () => {
    const s = kit.fresh([KYNG, HEARTHGUARD, VALAYANS, SHIELDS, DRYADS, DRYCHA]);
    kit.near(s, HEARTHGUARD, DRYADS, 0.5);
    placeUnit(scenario, s, KYNG, 6, 6);
    placeUnit(scenario, s, SHIELDS, 40, 6);
    slay(s, VALAYANS, 3);
    kit.near(s, VALAYANS, DRYCHA, 2.9, 20, 36);
    slay(s, HEARTHGUARD, 2);
    s.units[HEARTHGUARD]!.damage = 1;
    expect(kit.offered(s, KYNG)).toContain(HONOUR_VALAYA_ID);
    const ctx = kit.use(s, KYNG, HONOUR_VALAYA_ID, undefined, [2, 1, 1, 1, 1, 1]);
    expect(
      kit
        .question(s)!
        .options.map((o) => o.id)
        .sort(),
    ).toEqual([VALAYANS, HEARTHGUARD]);
    const dryads = aliveCount(s.units[DRYADS]!);
    kit.answer(ctx, HEARTHGUARD, VALAYANS);
    // A 2: 2 mortal damage, then either heal 2 or return 1 model of Health 2.
    expect(dryads - aliveCount(s.units[DRYADS]!)).toBe(2);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual(['return', 'heal']);
    kit.answer(ctx, 'return');
    expect(aliveCount(s.units[HEARTHGUARD]!)).toBe(4);
    // The Valayan Guardians use 3 without a roll, and return 3 models of Health 1.
    expect(s.units[DRYCHA]!.damage).toBe(3);
    expect(aliveCount(s.units[VALAYANS]!)).toBe(5);
    expect(notes(ctx.events)).toContain(
      `We Honour Valaya!: 3 slain model(s) return to ${s.units[VALAYANS]!.name}.`,
    );
  });

  it('Ancestral Vows: each once per battle, one a battle round, in either hero phase', () => {
    const s = kit.fresh([KYNG, SHIELDS, DRYADS]);
    expect(kit.offered(s, KYNG)).toEqual(
      expect.arrayContaining([STAND_FIRM_ID, GRIMNIRS_WRATH_ID, GROMBRINDAL_ID]),
    );
    expect(kit.offered(s, SHIELDS)).not.toContain(GROMBRINDAL_ID);
    kit.use(s, KYNG, GROMBRINDAL_ID);
    expect(kit.offered(s, KYNG)).not.toContain(STAND_FIRM_ID);
    s.round += 1;
    expect(kit.offered(s, KYNG)).toContain(STAND_FIRM_ID);
    expect(kit.offered(s, KYNG)).not.toContain(GROMBRINDAL_ID);
    s.active = 1;
    const enemyTurn = EXT.endOfPhaseOptions!(scenario, s, 0).map((o) => o.abilityId);
    expect(enemyTurn).toContain(STAND_FIRM_ID);
    expect(enemyTurn).not.toContain(LET_IT_BE_KNOWN_ID);
  });

  it('Inghilde: a unit and a Hero by one terrain feature are set up again within 3" of each other', () => {
    const s = kit.fresh([KYNG, HEARTHGUARD, WRIGHT, SMITER, DRYADS]);
    const f = scenario.battlefield.terrain[0]!;
    const cx = f.polygon.reduce((n, p) => n + p[0], 0) / f.polygon.length;
    const cy = f.polygon.reduce((n, p) => n + p[1], 0) / f.polygon.length;
    const { width, height } = scenario.battlefield;
    placeUnit(
      scenario,
      s,
      DRYADS,
      cx < width / 2 ? width - 4 : 4,
      cy < height / 2 ? height - 4 : 4,
    );
    placeUnit(scenario, s, HEARTHGUARD, cx, cy);
    placeUnit(scenario, s, WRIGHT, cx + 3, cy);
    placeUnit(scenario, s, SMITER, 30, 1.5);
    const ctx = kit.use(s, KYNG, INGHILDE_ID);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([HEARTHGUARD]);
    kit.answer(ctx, HEARTHGUARD);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([WRIGHT]);
    kit.answer(ctx, WRIGHT);
    const d = engine.decision(s)!;
    expect(d).toMatchObject({ kind: 'place', reason: 'relocate', unit: HEARTHGUARD });
    const at = (id: string) => ({
      unit: id,
      models: s.units[id]!.models.map((m, i) => ({ i, x: m.x, y: m.y, rot: m.rot })),
    });
    const r = engine.apply(s, { t: 'place', placement: at(HEARTHGUARD) });
    expect(engine.decision(r.state)).toMatchObject({ kind: 'place', unit: WRIGHT });
    // Beside the unit is legal; by another terrain feature, more than 3" away, is not.
    expect(engine.checkPlacement(r.state, at(WRIGHT))).toEqual([]);
    const other = scenario.battlefield.terrain[1]!.polygon[0]!;
    const far = {
      unit: WRIGHT,
      models: [{ i: 0, x: other[0], y: other[1], rot: 0 }],
    };
    expect(
      engine
        .checkPlacement(r.state, far)
        .some((v) => v.message.includes('within 3" of Hearthguard')),
    ).toBe(true);
  });

  it('By Grungni, Stand Firm!: -1 Rend against a target until it charges, for the battle round', () => {
    const s = kit.fresh([KYNG, SHIELDS, HEARTHGUARD, DRYADS]);
    const ctx = kit.use(s, KYNG, STAND_FIRM_ID);
    kit.answer(ctx, SHIELDS, HEARTHGUARD);
    const mod = 'rend:By Grungni, Stand Firm!=-1';
    expect(kit.mods(s, DRYADS, SHIELDS)).toContain(mod);
    expect(kit.mods(s, DRYADS, KYNG)).not.toContain(mod);
    // A charge this battle round ends it, in a later turn of the round too.
    s.units[SHIELDS]!.chargeDeclared = true;
    EXT.afterAction!(kit.ctx(s), 0);
    s.units[SHIELDS]!.chargeDeclared = false;
    expect(kit.mods(s, DRYADS, SHIELDS)).not.toContain(mod);
    expect(kit.mods(s, DRYADS, HEARTHGUARD)).toContain(mod);
    s.round += 1;
    EXT.startOfRound!(kit.ctx(s), 0);
    expect(kit.mods(s, DRYADS, HEARTHGUARD)).not.toContain(mod);
  });

  it("Grimnir's Wrath: +1 to wound in combat, and charging Grimmdron Infantry strike first", () => {
    const s = kit.fresh([KYNG, SHIELDS, HEARTHGUARD, GOTREK, DRYADS]);
    const ctx = kit.use(s, KYNG, GRIMNIRS_WRATH_ID);
    // Gotrek cannot be affected by Ancestral Vows.
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([KYNG, SHIELDS, HEARTHGUARD]);
    kit.answer(ctx, SHIELDS, HEARTHGUARD);
    expect(kit.mods(s, HEARTHGUARD, DRYADS)).toContain("wound:Grimnir's Wrath Will Burn Bright!=1");
    expect(strikeOrder(scenario, s, s.units[HEARTHGUARD]!)).toBe('normal');
    s.units[HEARTHGUARD]!.charged = true;
    s.units[SHIELDS]!.charged = true;
    expect(strikeOrder(scenario, s, s.units[HEARTHGUARD]!)).toBe('strikeFirst');
    expect(strikeOrder(scenario, s, s.units[SHIELDS]!)).toBe('normal');
  });

  it('Grombrindal: +1 to cast and chant, and Ward (4+) against magic near a Wizard or Priest', () => {
    const s = kit.fresh([KYNG, WRIGHT, SHIELDS, HEARTHGUARD, GOTREK, DRYADS]);
    placeUnit(scenario, s, WRIGHT, 20, 20);
    placeUnit(scenario, s, SHIELDS, 20, 25);
    placeUnit(scenario, s, HEARTHGUARD, 20, 45);
    placeUnit(scenario, s, GOTREK, 24, 20);
    const before = castingBonusOf(scenario, s, s.units[WRIGHT]!);
    kit.use(s, KYNG, GROMBRINDAL_ID);
    expect(castingBonusOf(scenario, s, s.units[WRIGHT]!)).toBe(before + 1);
    const ward = (id: string) => unitGrants(scenario, s, s.units[id]!).magicWard;
    expect([ward(SHIELDS), ward(HEARTHGUARD), ward(GOTREK), ward(DRYADS)]).toEqual([
      4,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('Spending the Forge: heals each Grimmdron unit D3 once, and ends Molten Blessing', () => {
    const s = kit.fresh([SMITER, WRIGHT, HEARTHGUARD, FORGE, DRYADS]);
    kit.near(s, FORGE, SMITER, 2);
    kit.near(s, FORGE, WRIGHT, 2, s.units[FORGE]!.models[0]!.x, s.units[FORGE]!.models[0]!.y);
    // The Runewright is no Priest.
    expect(forgePriests(scenario, s, s.units[FORGE]!).map((u) => u.id)).toEqual([SMITER]);
    s.units[SMITER]!.damage = 4;
    s.units[HEARTHGUARD]!.damage = 1;
    s.units[WRIGHT]!.damage = 2;
    kit.use(s, FORGE, SPENDING_THE_FORGE_ID, SMITER, [2, 1]);
    expect([SMITER, HEARTHGUARD, WRIGHT].map((id) => s.units[id]!.damage)).toEqual([2, 0, 2]);
    expect(kit.offered(s, FORGE)).not.toContain(SPENDING_THE_FORGE_ID);
    EXT.startOfTurn!(kit.ctx(s), 0);
    expect(kit.question(s)).toBeUndefined();
  });

  it('Molten Blessing: +1 to chanting rolls and the Unbind ability for the turn', () => {
    const s = kit.fresh([SMITER, FORGE, DRYCHA]);
    kit.near(s, FORGE, SMITER, 2);
    placeUnit(scenario, s, DRYCHA, 20, 30);
    s.active = 1;
    const unbinders = () => eligibleUnbinders(scenario, s, s.units[DRYCHA]!).map((u) => u.id);
    expect(unbinders()).toEqual([]);
    const ctx = kit.ctx(s);
    EXT.startOfTurn!(ctx, 0);
    kit.answer(ctx, SMITER);
    expect(unitGrants(scenario, s, s.units[SMITER]!).chantingBonus).toBe(1);
    expect(unbinders()).toEqual([SMITER]);
    // As if it had Wizard (1): one attempt a turn.
    s.units[SMITER]!.castsUsed = 1;
    expect(unbinders()).toEqual([]);
    expect(unitDistance(scenario, s.units[FORGE]!, s.units[SMITER]!)).toBeLessThanOrEqual(3);
  });
});
