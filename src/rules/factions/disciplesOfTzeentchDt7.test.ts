import { describe, expect, it } from 'vitest';
import { FACTIONS, LORES } from '../../data/catalog.js';
import {
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../data/lists.js';
import {
  abilityAttackModifiers,
  abilityWeapon,
  effectHidesUnit,
  effectsOnUnit,
  getAbility,
  rollReactionOptions,
  spellFocus,
  unitGrants,
} from '../../engine/abilities/effects.js';
import {
  findSummonPlacement,
  magicOptionsForUnit,
  manifestationUnitId,
  setUpManifestation,
} from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { enemiesInCombat, formPlacement, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type {
  Frame,
  GameEvent,
  PackChoiceFrame,
  Placement,
  StepResult,
  UnitId,
  UnitOption,
} from '../../engine/types.js';
import {
  BOLT_OF_TZEENTCH_ID,
  BURNING_SIGIL_WARSCROLL,
  COMPENDIUM_OF_DARKNESS_ID,
  DAEMONIC_SIMULACRUM_WARSCROLL,
  DESTINED_ARCANA_ID,
  DISCIPLES_OF_TZEENTCH_EXTENSION as EXT,
  FOLD_REALITY_ID,
  INFERNAL_GATEWAY_ID,
  JAWS_OF_FATE_ID,
  LORE_OF_CHANGE_IDS,
  LORE_OF_FATE_IDS,
  MAGICAL_FOCUS_ID,
  RADIANT_TRANSMOGRIFICATION_ID,
  SHIELD_OF_FATE_ID,
  SNAPPING_JAWS_ID,
  SUMMON_BURNING_SIGIL_ID,
  SUMMON_DAEMONIC_SIMULACRUM_ID,
  SUMMON_TOME_OF_EYES_ID,
  TOME_OF_EYES_WARSCROLL,
  TOME_OF_SCORCHED_INSIGHT_ID,
  TRANSFORMED_TO_SPAWN_ID,
  TZEENTCH_PACK_ID,
  WYRDFLAME_HAZE_ID,
  fatePoints,
  isMasked,
  maskedUnits,
  type TzeentchState,
} from './disciplesOfTzeentch.js';

// The built-in list (Malevolent Schemers).
const LORD = '0:0';
const SPAWN = '0:2';
const FATEMASTER = '0:3';
const TZAANGORS = '0:4';
const CURSELING = '0:5';
const ACOLYTES = '0:6';
const SHARD = '0:terrain';
// Sylvaneth.
const DURTHU = '1:2';
const DRYADS = '1:6';
const SYL_TERRAIN = '1:terrain';

const SIGIL = manifestationUnitId(0, BURNING_SIGIL_WARSCROLL);
const SIMULACRUM = manifestationUnitId(0, DAEMONIC_SIMULACRUM_WARSCROLL);
const TOME = manifestationUnitId(0, TOME_OF_EYES_WARSCROLL);

/** The built-in list with the Lore of Change, and the Curseling with Tome of Scorched Insight. */
const CHANGE_LIST: ArmyList = {
  ...DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  id: 'dt7-lore-of-change',
  spellLore: 'Lore of Change',
  units: DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS.units.map((u) =>
    u.name === 'Curseling, Eye of Tzeentch'
      ? { ...u, enhancements: ['Tome of Scorched Insight'] }
      : u,
  ),
};

function setup(list: ArmyList = DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS) {
  const scenario = createScenario([list, SYLVANETH_LORDS_OF_THE_CLAN]);
  const engine = createEngine(scenario);
  /** Player 0's `phase` in round 2 with only `ids` (and both armies' terrain) left. */
  const fresh = (ids: UnitId[], phase: GameState['phase'] = 'hero', fate = 0): GameState => {
    const s = editable(startGame(engine, 1));
    keepOnly(s, [...ids, SHARD, SYL_TERRAIN]);
    s.stack = [];
    s.active = 0;
    s.turnIndex = 0;
    s.round = 2;
    s.phase = phase;
    for (const p of s.players) {
      p.cp = 4;
      p.rageDice = 0;
      p.usedOncePerTurn = [];
      p.usedOncePerBattle = [];
      p.spellsAttempted = [];
      p.vp = 0;
    }
    s.players[0].ext![TZEENTCH_PACK_ID] = { fate, deployAsked: true };
    for (const u of Object.values(s.units)) {
      if (u.status === 'reserve' && ids.includes(u.id)) {
        u.status = 'battlefield';
        u.inAmbush = false;
      }
      u.moved = null;
      u.charged = false;
      u.shot = false;
      u.fought = false;
      u.abilitiesUsed = [];
      u.castsUsed = 0;
      u.setUpThisTurn = false;
      u.commandUsed = null;
    }
    s.effects = [];
    for (const o of s.objectives) o.controller = null;
    ids.forEach((id, i) => placeUnit(scenario, s, id, 8 + 9 * (i % 6), 8 + 14 * Math.floor(i / 6)));
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  /** The `place` decision's first legal placement around points near (x, y), else throws. */
  const placeSomewhere = (s: GameState, around: { x: number; y: number }, radius = 14) => {
    const frame = top(s);
    if (frame?.t !== 'place') throw new Error('no place frame');
    const unit = s.units[frame.unit]!;
    for (let r = 0; r <= radius; r += 0.5) {
      for (let a = 0; a < 360; a += 30) {
        const x = around.x + r * Math.cos((a * Math.PI) / 180);
        const y = around.y + r * Math.sin((a * Math.PI) / 180);
        const placement: Placement = formPlacement(scenario, unit, { x, y }, 0);
        try {
          return engine.apply(s, { t: 'place', placement });
        } catch {
          // not legal here: try the next point
        }
        if (r === 0) break;
      }
    }
    throw new Error('no legal placement found');
  };
  /** Sets a manifestation of player 0 up by `caster`, placed at once where the search found room. */
  const summon = (s: GameState, caster: UnitId, warscroll: string, range = 18, gap = 0): void => {
    const ctx = ctxOf(s);
    expect(setUpManifestation(ctx, s.units[caster]!, warscroll, range, gap)).toBe(true);
    s.stack.pop();
    s.rng = ctx.rng.state;
  };
  return { scenario, engine, fresh, ctxOf, placeSomewhere, summon };
}

const top = (s: GameState): Frame | undefined => s.stack[s.stack.length - 1];

const st = (s: GameState, player: 0 | 1 = 0): TzeentchState =>
  (s.players[player].ext?.[TZEENTCH_PACK_ID] ?? {}) as TzeentchState;

const notes = (r: StepResult | GameEvent[]): string[] =>
  (Array.isArray(r) ? r : r.events).flatMap((e) => (e.t === 'note' ? [e.text] : []));

const spellIds = (options: UnitOption[]): string[] =>
  options.flatMap((o) => (o.t === 'ability' ? [o.abilityId] : []));

/** Resolves a spell's effect as if it had been cast (no casting roll). */
function cast(ctx: Ctx, id: string, caster: UnitId, target?: UnitId): void {
  getAbility(id)!.resolve!({
    ctx,
    unit: ctx.s.units[caster]!,
    ...(target ? { target: ctx.s.units[target]! } : {}),
  });
}

describe('Disciples of Tzeentch lores and manifestations (DT7)', () => {
  it('registers each spell and manifestation ability with its BSData id and name', () => {
    const names = new Map<string, string>();
    for (const lore of LORES) for (const a of lore.abilities) names.set(a.id, a.name);
    for (const w of FACTIONS['disciples-of-tzeentch']!.warscrolls) {
      for (const a of w.abilities) names.set(a.id, a.name);
    }
    const ids = [
      ...LORE_OF_FATE_IDS,
      ...LORE_OF_CHANGE_IDS,
      SUMMON_BURNING_SIGIL_ID,
      SUMMON_DAEMONIC_SIMULACRUM_ID,
      SUMMON_TOME_OF_EYES_ID,
      RADIANT_TRANSMOGRIFICATION_ID,
      JAWS_OF_FATE_ID,
      COMPENDIUM_OF_DARKNESS_ID,
    ];
    expect(new Set(ids).size).toBe(12);
    for (const id of ids) {
      expect(names.has(id)).toBe(true);
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
    // The casting values as printed; the two Unlimited spells.
    const cv = (id: string) => getAbility(id)!.castingValue;
    expect([SHIELD_OF_FATE_ID, WYRDFLAME_HAZE_ID, INFERNAL_GATEWAY_ID].map(cv)).toEqual([7, 6, 6]);
    expect([BOLT_OF_TZEENTCH_ID, FOLD_REALITY_ID, TRANSFORMED_TO_SPAWN_ID].map(cv)).toEqual([
      7, 6, 6,
    ]);
    expect(getAbility(INFERNAL_GATEWAY_ID)!.unlimited).toBe(true);
    expect(getAbility(BOLT_OF_TZEENTCH_ID)!.unlimited).toBe(true);
    expect(getAbility(SHIELD_OF_FATE_ID)!.unlimited).toBeFalsy();
  });

  it("the built-in list's Wizards know the Lore of Fate and the Manifestations of Tzeentch", () => {
    const { scenario, fresh } = setup();
    const s = fresh([LORD, CURSELING, DRYADS]);
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, CURSELING, 26, 22);
    placeUnit(scenario, s, DRYADS, 34, 22);
    const ids = spellIds(magicOptionsForUnit(scenario, s, s.units[CURSELING]!));
    expect(ids).toEqual(
      expect.arrayContaining([
        ...LORE_OF_FATE_IDS,
        SUMMON_BURNING_SIGIL_ID,
        SUMMON_DAEMONIC_SIMULACRUM_ID,
        SUMMON_TOME_OF_EYES_ID,
      ]),
    );
    // The Lore of Change is not the army's lore.
    for (const id of LORE_OF_CHANGE_IDS) expect(ids).not.toContain(id);
    // A Wizard of another army cannot use them, even with the spell in its lore.
    for (const id of [...LORE_OF_FATE_IDS, ...LORE_OF_CHANGE_IDS, SUMMON_TOME_OF_EYES_ID]) {
      expect(getAbility(id)!.canUse!(scenario, s, s.units[DURTHU] ?? s.units[DRYADS]!)).toBe(false);
    }
  });

  it('Shield of Fate: Ward (5+) and -1 to hit for attacks that target the unit, to your next turn', () => {
    const { scenario, fresh, ctxOf } = setup();
    const s = fresh([LORD, TZAANGORS, DRYADS]);
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, TZAANGORS, 20, 30);
    placeUnit(scenario, s, DRYADS, 50, 22);
    const def = getAbility(SHIELD_OF_FATE_ID)!;
    expect(def.target).toMatchObject({ side: 'friendly', range: 12, whollyWithin: true });
    const spell = magicOptionsForUnit(scenario, s, s.units[LORD]!).find(
      (o) => o.t === 'ability' && o.abilityId === SHIELD_OF_FATE_ID,
    );
    expect(spell?.t === 'ability' && spell.targets).toEqual(expect.arrayContaining([TZAANGORS]));
    expect(spell?.t === 'ability' && spell.targets).not.toContain(SHARD);
    expect(unitGrants(scenario, s, s.units[TZAANGORS]!).ward).toBeUndefined();
    cast(ctxOf(s), SHIELD_OF_FATE_ID, LORD, TZAANGORS);
    expect(effectsOnUnit(s, TZAANGORS)).toContainEqual(
      expect.objectContaining({ id: SHIELD_OF_FATE_ID, expires: 'startOfNextTurn' }),
    );
    expect(unitGrants(scenario, s, s.units[TZAANGORS]!).ward).toBe(5);
    const dryads = s.units[DRYADS]!;
    const mods = (target: UnitId) =>
      abilityAttackModifiers(scenario, s, {
        attacker: dryads,
        target: s.units[target]!,
        weapon: profileOf(scenario, dryads).weapons[0]!,
        mode: 'fight',
      }).filter((m) => m.source === 'Shield of Fate');
    expect(mods(TZAANGORS)).toEqual([{ stat: 'hit', value: -1, source: 'Shield of Fate' }]);
    expect(mods(LORD)).toEqual([]);
  });

  it('Wyrdflame Haze: hidden from enemies more than 12" away near a unit set up this turn (I567)', () => {
    const { scenario, fresh, ctxOf } = setup();
    const s = fresh([LORD, TZAANGORS, ACOLYTES, DRYADS]);
    placeUnit(scenario, s, LORD, 10, 22);
    placeUnit(scenario, s, TZAANGORS, 20, 22);
    placeUnit(scenario, s, ACOLYTES, 50, 40);
    placeUnit(scenario, s, DRYADS, 50, 22);
    // The Tzaangors were set up this turn (as by Smoke and Mirrors).
    s.units[TZAANGORS]!.setUpThisTurn = true;
    const ctx = ctxOf(s);
    cast(ctx, WYRDFLAME_HAZE_ID, LORD);
    expect(st(s).haze?.anchors).toEqual([TZAANGORS]);
    const dryads = s.units[DRYADS]!;
    expect(unitDistance(scenario, dryads, s.units[LORD]!)).toBeGreaterThan(12);
    // The Lord is wholly within 12" of the Tzaangors: hidden from the Dryads, more than 12" away.
    expect(effectHidesUnit(scenario, s, dryads, s.units[LORD]!)).toBe(true);
    expect(effectHidesUnit(scenario, s, dryads, s.units[TZAANGORS]!)).toBe(true);
    // The Acolytes are not near the Tzaangors; within 12" of the Dryads they are seen anyway.
    expect(effectHidesUnit(scenario, s, dryads, s.units[ACOLYTES]!)).toBe(false);
    placeUnit(scenario, s, DRYADS, 30, 22);
    expect(effectHidesUnit(scenario, s, s.units[DRYADS]!, s.units[TZAANGORS]!)).toBe(false);
    placeUnit(scenario, s, DRYADS, 50, 22);
    // A unit set up later in the same turn becomes an anchor too.
    s.units[ACOLYTES]!.setUpThisTurn = true;
    EXT.afterAction!(ctxOf(s), 0);
    expect(st(s).haze?.anchors).toEqual([TZAANGORS, ACOLYTES]);
    expect(effectHidesUnit(scenario, s, dryads, s.units[ACOLYTES]!)).toBe(true);
    // In the next turn no further anchors are added, and the effect lasts to your next turn.
    const later = editable(s);
    later.turnIndex = 1;
    later.active = 1;
    later.units[LORD]!.setUpThisTurn = true;
    EXT.afterAction!(ctxOf(later), 0);
    expect(st(later).haze?.anchors).toEqual([TZAANGORS, ACOLYTES]);
    expect(effectsOnUnit(later, LORD)).toContainEqual(
      expect.objectContaining({ id: WYRDFLAME_HAZE_ID, expires: 'startOfNextTurn' }),
    );
  });

  it('Infernal Gateway: 5 dice or one per fate point, 1 mortal damage on each 4+; one pick a turn', () => {
    const { scenario, engine, fresh, ctxOf } = setup();
    const s = fresh([LORD, DRYADS, DURTHU], 'hero', 7);
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, DRYADS, 34, 22);
    placeUnit(scenario, s, DURTHU, 34, 34);
    const ctx = ctxOf(s);
    cast(ctx, INFERNAL_GATEWAY_ID, LORD, DURTHU);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label.startsWith('Infernal Gateway'));
    expect(roll?.t === 'roll' && roll.dice.length).toBe(7);
    const hits = roll?.t === 'roll' ? roll.dice.filter((d) => d >= 4).length : -1;
    expect(notes(ctx.events)).toContain(
      `Infernal Gateway: ${hits} mortal damage point${hits === 1 ? '' : 's'} on Spirit of Durthu.`,
    );
    // With fewer than 5 fate points: 5 dice.
    st(s).fate = 2;
    const few = ctxOf(s);
    cast(few, INFERNAL_GATEWAY_ID, LORD, DURTHU);
    const fewRoll = few.events.find((e) => e.t === 'roll' && e.label.startsWith('Infernal'));
    expect(fewRoll?.t === 'roll' && fewRoll.dice.length).toBe(5);
    // Declared through the engine, the target cannot be picked again this turn (Unlimited).
    const targetsOf = (state: GameState) => {
      const o = magicOptionsForUnit(scenario, state, state.units[LORD]!).find(
        (x) => x.t === 'ability' && x.abilityId === INFERNAL_GATEWAY_ID,
      );
      return o?.t === 'ability' ? o.targets : [];
    };
    expect(targetsOf(s)).toEqual(expect.arrayContaining([DRYADS, DURTHU]));
    // No fate points, so Destined Arcana is not offered on the declaration.
    st(s).fate = 0;
    const declared = engine.apply(s, {
      t: 'ability',
      unit: LORD,
      abilityId: INFERNAL_GATEWAY_ID,
      target: DRYADS,
    }).state;
    expect(st(declared).picked?.ids[INFERNAL_GATEWAY_ID]).toEqual([DRYADS]);
    const after = editable(declared);
    after.stack = [];
    after.units[LORD]!.abilitiesUsed = [];
    after.units[LORD]!.castsUsed = 0;
    expect(targetsOf(after)).toEqual([DURTHU]);
    // The next turn, it can be picked again.
    after.turnIndex = 1;
    expect(targetsOf(after)).toEqual(expect.arrayContaining([DRYADS, DURTHU]));
  });

  it('Bolt of Tzeentch: D3 mortal damage and -1 to wound for its attacks; one pick a turn', () => {
    const { scenario, engine, fresh, ctxOf } = setup(CHANGE_LIST);
    const s = fresh([LORD, DRYADS, DURTHU]);
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, DRYADS, 34, 22);
    placeUnit(scenario, s, DURTHU, 34, 34);
    const ids = spellIds(magicOptionsForUnit(scenario, s, s.units[LORD]!));
    // Fold Reality has nothing to do here (the Lord of Change is a Monster).
    expect(ids).toEqual(expect.arrayContaining([BOLT_OF_TZEENTCH_ID, TRANSFORMED_TO_SPAWN_ID]));
    expect(ids).not.toContain(FOLD_REALITY_ID);
    for (const id of LORE_OF_FATE_IDS) expect(ids).not.toContain(id);
    const ctx = ctxOf(s);
    cast(ctx, BOLT_OF_TZEENTCH_ID, LORD, DURTHU);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Bolt of Tzeentch');
    const d3 = roll?.t === 'roll' ? roll.dice[0]! : 0;
    expect(d3).toBeGreaterThanOrEqual(1);
    expect(s.units[DURTHU]!.damage).toBe(d3);
    const durthu = s.units[DURTHU]!;
    const mods = (attacker: UnitId) =>
      abilityAttackModifiers(scenario, s, {
        attacker: s.units[attacker]!,
        target: s.units[LORD]!,
        weapon: profileOf(scenario, s.units[attacker]!).weapons[0]!,
        mode: 'fight',
      }).filter((m) => m.source === 'Bolt of Tzeentch');
    expect(mods(DURTHU)).toEqual([{ stat: 'wound', value: -1, source: 'Bolt of Tzeentch' }]);
    expect(mods(DRYADS)).toEqual([]);
    expect(effectsOnUnit(s, durthu.id)).toContainEqual(
      expect.objectContaining({ id: BOLT_OF_TZEENTCH_ID, expires: 'startOfNextTurn' }),
    );
    // Picked once this turn: not a target again, even by another caster.
    const declared = engine.apply(s, {
      t: 'ability',
      unit: LORD,
      abilityId: BOLT_OF_TZEENTCH_ID,
      target: DURTHU,
    }).state;
    const after = editable(declared);
    after.stack = [];
    after.units[LORD]!.abilitiesUsed = [];
    const o = magicOptionsForUnit(scenario, after, after.units[LORD]!).find(
      (x) => x.t === 'ability' && x.abilityId === BOLT_OF_TZEENTCH_ID,
    );
    expect(o?.t === 'ability' && o.targets).toEqual([DRYADS]);
  });

  it('Fold Reality: mask a unit wholly within 12", then set a masked unit up by the caster or a Shard (I566)', () => {
    const { scenario, engine, fresh, ctxOf, placeSomewhere } = setup(CHANGE_LIST);
    const s = fresh([CURSELING, LORD, TZAANGORS, ACOLYTES, DRYADS]);
    placeUnit(scenario, s, CURSELING, 20, 22);
    placeUnit(scenario, s, LORD, 26, 14);
    placeUnit(scenario, s, TZAANGORS, 20, 28);
    placeUnit(scenario, s, ACOLYTES, 50, 10);
    placeUnit(scenario, s, DRYADS, 58, 42);
    expect(spellIds(magicOptionsForUnit(scenario, s, s.units[CURSELING]!))).toContain(
      FOLD_REALITY_ID,
    );
    const ctx = ctxOf(s);
    cast(ctx, FOLD_REALITY_ID, CURSELING);
    const ask = top(s) as PackChoiceFrame;
    expect(ask).toMatchObject({ t: 'packChoice', key: 'fold-reality-mask', min: 0, max: 1 });
    const options = ask.options.map((o) => o.id);
    // The Tzaangors and the Curseling itself; not the Lord of Change (a Monster), the Acolytes
    // (too far) or the Shard (terrain).
    expect(options).toEqual(expect.arrayContaining([TZAANGORS, CURSELING]));
    expect(options).not.toContain(LORD);
    expect(options).not.toContain(ACOLYTES);
    expect(options).not.toContain(SHARD);
    s.rng = ctx.rng.state;
    const masked = engine.apply(s, { t: 'choose', value: TZAANGORS }).state;
    expect(isMasked(masked, masked.units[TZAANGORS]!)).toBe(true);
    const set = top(masked) as PackChoiceFrame;
    expect(set).toMatchObject({ t: 'packChoice', key: 'fold-reality-set-up' });
    // The Tzaangors themselves can be set up again, by the Curseling or by the Argent Shard.
    expect(set.options.map((o) => o.id)).toEqual([
      `${TZAANGORS}>${CURSELING}`,
      `${TZAANGORS}>${SHARD}`,
    ]);
    const placing = engine.apply(masked, { t: 'choose', value: `${TZAANGORS}>${CURSELING}` }).state;
    expect(top(placing)).toMatchObject({
      t: 'place',
      unit: TZAANGORS,
      reason: 'relocate',
      minEnemyGap: 9,
      relocate: { kind: 'emerge', target: CURSELING, reach: 12 },
    });
    // Too far from the Curseling: refused.
    expect(() => placeSomewhere(placing, { x: 45, y: 40 }, 0)).toThrow();
    const placed = placeSomewhere(placing, { x: 20, y: 28 }, 6);
    const t = placed.state.units[TZAANGORS]!;
    expect(t.status).toBe('battlefield');
    expect(t.setUpThisTurn).toBe(true);
    expect(maskedUnits(placed.state, 0)).toEqual([]);
    expect(st(placed.state).masked ?? []).not.toContain(TZAANGORS);
    // Neither part is needed: passing both changes nothing.
    const none = fresh([CURSELING, TZAANGORS, DRYADS]);
    placeUnit(scenario, none, CURSELING, 20, 22);
    placeUnit(scenario, none, TZAANGORS, 20, 28);
    cast(ctxOf(none), FOLD_REALITY_ID, CURSELING);
    const passed = engine.apply(none, { t: 'pass' }).state;
    expect(passed.units[TZAANGORS]!.status).toBe('battlefield');
    expect(passed.stack).toEqual([]);
  });

  it('Transformed to Spawn: D3 mortal damage; if a model is slain, a masked Chaos Spawn joins the fight (I568)', () => {
    const { scenario, engine, fresh, ctxOf, placeSomewhere } = setup(CHANGE_LIST);
    const s = fresh([LORD, SPAWN, DRYADS, DURTHU]);
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, DRYADS, 34, 22);
    placeUnit(scenario, s, DURTHU, 34, 44);
    // The Chaos Spawn waits masked by illusion.
    const spawn = s.units[SPAWN]!;
    spawn.status = 'reserve';
    spawn.inAmbush = true;
    st(s).masked = [SPAWN];
    const models = s.units[DRYADS]!.models.filter((m) => m.alive).length;
    const ctx = ctxOf(s);
    cast(ctx, TRANSFORMED_TO_SPAWN_ID, LORD, DRYADS);
    // Dryads have 1 Health and no ward: at least one is slain.
    expect(s.units[DRYADS]!.models.filter((m) => m.alive).length).toBeLessThan(models);
    expect(st(s).spawn).toMatchObject({ target: DRYADS });
    EXT.afterActionChoices!(ctx, 0);
    const ask = top(s) as PackChoiceFrame;
    expect(ask).toMatchObject({ t: 'packChoice', key: 'transformed-to-spawn', defaults: [SPAWN] });
    s.rng = ctx.rng.state;
    const placing = engine.apply(s, { t: 'choose', value: SPAWN }).state;
    expect(top(placing)).toMatchObject({
      t: 'place',
      unit: SPAWN,
      relocate: { kind: 'duel', target: DRYADS },
    });
    const dryad = placing.units[DRYADS]!.models.find((m) => m.alive)!;
    const placed = placeSomewhere(placing, { x: dryad.x, y: dryad.y }, 6).state;
    expect(placed.units[SPAWN]!.status).toBe('battlefield');
    expect(enemiesInCombat(scenario, placed, placed.units[SPAWN]!).map((u) => u.id)).toEqual([
      DRYADS,
    ]);
    expect(maskedUnits(placed, 0)).toEqual([]);
    // No model slain: no question.
    const missed = fresh([LORD, SPAWN, DURTHU]);
    missed.units[SPAWN]!.status = 'reserve';
    missed.units[SPAWN]!.inAmbush = true;
    st(missed).masked = [SPAWN];
    st(missed).spawn = { turn: 6, target: DURTHU, caster: LORD };
    const events: GameEvent[] = [
      {
        t: 'damage',
        unit: DURTHU,
        amount: 2,
        slain: 0,
        destroyed: false,
        source: 'Transformed to Spawn',
      },
    ];
    EXT.afterActionChoices!(ctxOf(missed, events), 0);
    expect(missed.stack).toEqual([]);
    expect(st(missed).spawn).toBeUndefined();
  });

  it('Manifestations of Tzeentch: the three summons, each while none of its kind is on the battlefield', () => {
    const { scenario, fresh, summon } = setup();
    const s = fresh([LORD, DRYADS]);
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, DRYADS, 58, 42);
    expect(getAbility(SUMMON_BURNING_SIGIL_ID)).toMatchObject({
      kind: 'summon',
      castingValue: 6,
      summonWarscrollId: BURNING_SIGIL_WARSCROLL,
      summonRange: 18,
      summonMinEnemyGap: 0,
    });
    expect(getAbility(SUMMON_DAEMONIC_SIMULACRUM_ID)).toMatchObject({
      kind: 'summon',
      castingValue: 7,
      summonWarscrollId: DAEMONIC_SIMULACRUM_WARSCROLL,
      summonRange: 12,
      summonMinEnemyGap: 9,
    });
    expect(getAbility(SUMMON_TOME_OF_EYES_ID)).toMatchObject({
      kind: 'summon',
      castingValue: 5,
      summonWarscrollId: TOME_OF_EYES_WARSCROLL,
      summonRange: 18,
      summonMinEnemyGap: 9,
    });
    for (const w of [
      BURNING_SIGIL_WARSCROLL,
      DAEMONIC_SIMULACRUM_WARSCROLL,
      TOME_OF_EYES_WARSCROLL,
    ]) {
      expect(scenario.profiles[w]?.isManifestation).toBe(true);
      expect(findSummonPlacement(scenario, s, s.units[LORD]!, w, 12, 9)).not.toBeNull();
    }
    summon(s, LORD, TOME_OF_EYES_WARSCROLL);
    const ids = spellIds(magicOptionsForUnit(scenario, s, s.units[LORD]!));
    expect(ids).not.toContain(SUMMON_TOME_OF_EYES_ID);
    expect(ids).toEqual(
      expect.arrayContaining([SUMMON_BURNING_SIGIL_ID, SUMMON_DAEMONIC_SIMULACRUM_ID]),
    );
  });

  it('Radiant Transmogrification: 2 dice at the start of each hero phase, one result for the turn (I569)', () => {
    const { scenario, engine, fresh, ctxOf, summon } = setup();
    const s = fresh([LORD, TZAANGORS, DRYADS, DURTHU]);
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, TZAANGORS, 28, 22);
    placeUnit(scenario, s, DRYADS, 34, 22);
    placeUnit(scenario, s, DURTHU, 58, 42);
    summon(s, LORD, BURNING_SIGIL_WARSCROLL, 9, 0);
    const sigil = s.units[SIGIL]!;
    expect(sigil.status).toBe('battlefield');
    s.units[TZAANGORS]!.damage = 1;
    s.units[TZAANGORS]!.models[0]!.alive = false;
    const ask = (state: GameState): PackChoiceFrame => {
      const ctx = ctxOf(state);
      EXT.startOfPhase!(ctx, 0);
      state.rng = ctx.rng.state;
      return top(state) as PackChoiceFrame;
    };
    const frame = ask(s);
    expect(frame).toMatchObject({ t: 'packChoice', key: 'radiant-transmogrification', min: 1 });
    const dice = String(frame.data?.dice).split(',').map(Number);
    expect(dice).toHaveLength(2);
    expect(frame.options.map((o) => Number(o.id)).sort()).toEqual([...new Set(dice)].sort());
    // Asked once a turn: not again in the same hero phase.
    const again = editable(s);
    again.stack = [];
    EXT.startOfPhase!(ctxOf(again), 0);
    expect(again.stack).toEqual([]);
    // Each result, applied to the units within 9" (not the Sigil, not the far Durthu).
    const targets = (state: GameState) =>
      new Set(
        (state.effects ?? [])
          .filter((e) => e.id === RADIANT_TRANSMOGRIFICATION_ID)
          .map((e) => e.targetUnit),
      );
    const apply = (result: number): GameState => {
      const state = editable(s);
      const f = top(state) as PackChoiceFrame;
      f.options = [{ id: String(result), label: '' }];
      f.data = { ...f.data, dice: `${result},${result}` };
      f.defaults = [String(result)];
      return engine.apply(state, { t: 'choose', value: String(result) }).state;
    };
    const within = [LORD, TZAANGORS, DRYADS].filter(
      (id) => unitDistance(scenario, sigil, s.units[id]!) <= 9,
    );
    expect(within).toEqual([LORD, TZAANGORS, DRYADS]);
    const healed = apply(2);
    expect(healed.units[TZAANGORS]!.damage).toBe(0);
    expect(healed.units[DRYADS]!.models.some((m) => !m.alive)).toBe(true);
    expect(healed.units[DURTHU]!.damage).toBe(0);
    const four = apply(4);
    expect(targets(four)).toEqual(new Set([LORD, TZAANGORS, DRYADS]));
    expect(unitGrants(scenario, four, four.units[TZAANGORS]!).runAndCharge).toBe(true);
    expect(unitGrants(scenario, four, four.units[DRYADS]!).cannotRun).toBe(true);
    expect(unitGrants(scenario, four, four.units[DURTHU]!).cannotRun).toBeFalsy();
    const mod = (state: GameState, attacker: UnitId, target: UnitId) =>
      abilityAttackModifiers(scenario, state, {
        attacker: state.units[attacker]!,
        target: state.units[target]!,
        weapon: profileOf(scenario, state.units[attacker]!).weapons[0]!,
        mode: 'fight',
      }).filter((m) => m.source === 'Radiant Transmogrification');
    const five = apply(5);
    expect(mod(five, TZAANGORS, DRYADS)).toEqual([
      { stat: 'hit', value: 1, source: 'Radiant Transmogrification' },
    ]);
    expect(mod(five, DRYADS, TZAANGORS)).toEqual([
      { stat: 'hit', value: -1, source: 'Radiant Transmogrification' },
    ]);
    const six = apply(6);
    expect(mod(six, TZAANGORS, DRYADS)).toEqual([
      { stat: 'wound', value: 1, source: 'Radiant Transmogrification' },
    ]);
    expect(mod(six, DRYADS, TZAANGORS)).toEqual([
      { stat: 'wound', value: -1, source: 'Radiant Transmogrification' },
    ]);
    expect(mod(six, DURTHU, TZAANGORS)).toEqual([]);
    expect(
      six.effects?.every((e) => e.id !== RADIANT_TRANSMOGRIFICATION_ID || e.expires === 'turn'),
    ).toBe(true);
    const one = apply(1);
    expect(targets(one).size).toBe(0);
    // A result not rolled is refused.
    const bad = editable(s);
    expect(() => engine.apply(bad, { t: 'choose', value: '7' })).toThrow();
    // In the opponent's hero phase too.
    const enemy = editable(s);
    enemy.stack = [];
    enemy.active = 1;
    enemy.turnIndex = 1;
    expect(ask(enemy)).toMatchObject({ key: 'radiant-transmogrification', player: 0 });
  });

  it('Jaws of Fate: +2 Attacks to the Snapping Jaws for each fate point', () => {
    const { scenario, fresh, summon } = setup();
    const s = fresh([LORD, DRYADS], 'hero', 3);
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, DRYADS, 58, 42);
    summon(s, LORD, DAEMONIC_SIMULACRUM_WARSCROLL, 12, 9);
    const jaws = s.units[SIMULACRUM]!;
    const weapon = profileOf(scenario, jaws).weapons.find((w) => w.id === SNAPPING_JAWS_ID)!;
    expect(weapon.attacks).toEqual({ n: 2, sides: 6, plus: 0 });
    expect(abilityWeapon(scenario, s, jaws, weapon).attacks).toEqual({ n: 2, sides: 6, plus: 6 });
    st(s).fate = 0;
    expect(abilityWeapon(scenario, s, jaws, weapon).attacks).toEqual({ n: 2, sides: 6, plus: 0 });
    expect(fatePoints(s, 0)).toBe(0);
  });

  it('Compendium of Darkness: a Wizard within 3" casts a Lore of Change or Fate spell, not counted (I570)', () => {
    const { scenario, engine, fresh, summon } = setup();
    const s = fresh([FATEMASTER, CURSELING, DRYADS]);
    placeUnit(scenario, s, FATEMASTER, 20, 22);
    placeUnit(scenario, s, CURSELING, 40, 10);
    placeUnit(scenario, s, DRYADS, 34, 22);
    summon(s, FATEMASTER, TOME_OF_EYES_WARSCROLL);
    placeUnit(scenario, s, TOME, 22, 26);
    // The Fatemaster (Wizard 1) has used its one spell already.
    s.units[FATEMASTER]!.castsUsed = 1;
    s.players[0].spellsAttempted = [SHIELD_OF_FATE_ID];
    expect(magicOptionsForUnit(scenario, s, s.units[FATEMASTER]!)).toEqual([]);
    const option = engine
      .unitOptions(s, TOME)
      .find((o) => o.t === 'ability' && o.abilityId === COMPENDIUM_OF_DARKNESS_ID);
    expect(option?.t === 'ability' && option.targets).toEqual([FATEMASTER]);
    const used = engine.apply(s, {
      t: 'ability',
      unit: TOME,
      abilityId: COMPENDIUM_OF_DARKNESS_ID,
      target: FATEMASTER,
    }).state;
    expect(top(used)).toMatchObject({
      t: 'magicalIntervention',
      unit: FATEMASTER,
      uncounted: true,
    });
    const ids = spellIds(magicOptionsForUnit(scenario, used, used.units[FATEMASTER]!));
    // Either lore, though the army took the Lore of Fate; not Shield of Fate, already used this
    // phase; no summons.
    expect(ids).toEqual(
      expect.arrayContaining([INFERNAL_GATEWAY_ID, WYRDFLAME_HAZE_ID, BOLT_OF_TZEENTCH_ID]),
    );
    expect(ids).not.toContain(SHIELD_OF_FATE_ID);
    expect(ids).not.toContain(SUMMON_BURNING_SIGIL_ID);
    const declared = engine.apply(used, {
      t: 'ability',
      unit: FATEMASTER,
      abilityId: BOLT_OF_TZEENTCH_ID,
      target: DRYADS,
    });
    expect(declared.events.some((e) => e.t === 'cast')).toBe(true);
    // Not counted: the Fatemaster's casts are as they were.
    expect(declared.state.units[FATEMASTER]!.castsUsed).toBe(1);
    // Once per phase.
    const again = editable(declared.state);
    again.stack = [];
    expect(
      engine
        .unitOptions(again, TOME)
        .some((o) => o.t === 'ability' && o.abilityId === COMPENDIUM_OF_DARKNESS_ID),
    ).toBe(false);
    // Not a Wizard 3" away, nor in the enemy's hero phase.
    const far = editable(s);
    placeUnit(scenario, far, FATEMASTER, 30, 40);
    expect(engine.unitOptions(far, TOME).some((o) => o.t === 'ability')).toBe(false);
  });

  it('Destined Arcana, Magical Focus and Tome of Scorched Insight with a real lore spell', () => {
    // Destined Arcana and Magical Focus with Infernal Gateway (Lore of Fate).
    const { scenario, engine, fresh } = setup();
    const s = fresh([FATEMASTER, DRYADS], 'hero', 3);
    placeUnit(scenario, s, FATEMASTER, 4, 40);
    placeUnit(scenario, s, DRYADS, 44, 10);
    const shard = s.units[SHARD]!.models[0]!;
    shard.x = 34;
    shard.y = 14;
    const gatewayTargets = (state: GameState) => {
      const o = magicOptionsForUnit(scenario, state, state.units[FATEMASTER]!).find(
        (x) => x.t === 'ability' && x.abilityId === INFERNAL_GATEWAY_ID,
      );
      return o?.t === 'ability' ? o.targets : [];
    };
    expect(gatewayTargets(s)).toEqual([]);
    const focused = engine.apply(s, {
      t: 'ability',
      unit: SHARD,
      abilityId: MAGICAL_FOCUS_ID,
    }).state;
    expect(spellFocus(scenario, focused, focused.units[FATEMASTER]!)?.id).toBe(SHARD);
    expect(gatewayTargets(focused)).toEqual([DRYADS]);
    expect(
      rollReactionOptions(scenario, focused, focused.units[FATEMASTER]!, 'cast').map(
        (o) => o.abilityId,
      ),
    ).toEqual([1, 2, 3].map((n) => `${DESTINED_ARCANA_ID}#${n}`));
    const declared = engine.apply(focused, {
      t: 'ability',
      unit: FATEMASTER,
      abilityId: INFERNAL_GATEWAY_ID,
      target: DRYADS,
    }).state;
    expect(top(declared)).toMatchObject({ t: 'reaction', player: 0 });
    const r = engine.apply(declared, {
      t: 'ability',
      unit: FATEMASTER,
      abilityId: `${DESTINED_ARCANA_ID}#3`,
    });
    const castEvent = r.events.find((e) => e.t === 'cast');
    expect(castEvent?.t === 'cast' && castEvent.total).toBe(
      castEvent?.t === 'cast' ? castEvent.dice[0] + castEvent.dice[1] + 3 : -1,
    );
    expect(notes(r)).toContainEqual(expect.stringContaining('Magical Focus'));
    expect(fatePoints(r.state, 0)).toBe(0);

    // Tome of Scorched Insight with Bolt of Tzeentch (Lore of Change): a roll of 12, then barred.
    const change = setup(CHANGE_LIST);
    const t = change.fresh([CURSELING, DRYADS]);
    placeUnit(change.scenario, t, CURSELING, 20, 22);
    placeUnit(change.scenario, t, DRYADS, 34, 22);
    const bolt = change.engine.apply(t, {
      t: 'ability',
      unit: CURSELING,
      abilityId: BOLT_OF_TZEENTCH_ID,
      target: DRYADS,
    }).state;
    const reaction = top(bolt);
    expect(reaction?.t === 'reaction' && reaction.options).toContainEqual(
      expect.objectContaining({ abilityId: TOME_OF_SCORCHED_INSIGHT_ID, unit: CURSELING }),
    );
    const scorched = change.engine.apply(bolt, {
      t: 'ability',
      unit: CURSELING,
      abilityId: TOME_OF_SCORCHED_INSIGHT_ID,
    });
    expect(scorched.events.find((e) => e.t === 'cast')).toMatchObject({
      total: 12,
      fixed: true,
      success: true,
    });
    expect(scorched.events.some((e) => e.t === 'roll' && e.label === 'Bolt of Tzeentch')).toBe(
      true,
    );
    expect(scorched.state.units[CURSELING]!.barredSpells).toEqual([BOLT_OF_TZEENTCH_ID]);
  });
});
