import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { FACTIONS } from '../../data/catalog.js';
import {
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../data/lists.js';
import {
  abilityAttackModifiers,
  controlScoreCap,
  effectsOnUnit,
  getAbility,
  registerAbility,
  rollReactionOptions,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { allocatePending } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { destroyUnit } from '../../engine/damage.js';
import { packOrFallback } from '../../engine/extensions.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { formPlacement, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type {
  Frame,
  GameEvent,
  PackChoiceFrame,
  Placement,
  Scenario,
  StepResult,
  UnitId,
} from '../../engine/types.js';
import { objectiveWhollyOutsideFriendlyTerritory } from '../core/tactics/shared.js';
import {
  ARCANE_SACRIFICE_ID,
  CLOAKED_IN_WYRDFLAME_ID,
  COMETH_THE_HOUR_ID,
  DEFIANT_SUPREMACY_ID,
  DESTINED_ARCANA_ID,
  DESTINED_CONQUEST_ID,
  DEVOLVING_AURA_ID,
  DISCIPLES_OF_TZEENTCH_EXTENSION as EXT,
  FATE_SLICER_ID,
  FIVE_VERSES_ID,
  GRAND_ILLUSIONIST_ID,
  HIDEOUS_UNPREDICTABILITY_ID,
  INEVITABLE_ENDING_ID,
  KAIRIC_TOME_ID,
  SEARING_EYE_ID,
  SILVER_SUMMONER_ID,
  TOME_OF_SCORCHED_INSIGHT_ID,
  TWIST_OF_FATE_ID,
  TZEENTCH_PACK_ID,
  fatePoints,
  isMasked,
  maskedUnits,
  type TzeentchState,
} from './disciplesOfTzeentch.js';

// The test list: every DT5 enhancement but Fate Slicer and Silver Summoner's built-in bearer.
const LORD = '0:0';
const CURSELING = '0:1';
const FATEMASTER = '0:2';
const GAUNT = '0:3';
const MAGISTER = '0:4';
const TZAANGORS = '0:5';
const ACOLYTES = '0:6';
const HORRORS = '0:7';
const SHARD = '0:terrain';
// The built-in list (Malevolent Schemers): Fate Slicer, Silver Summoner, Vision of Arcane Sacrifice.
const B_LORD = '0:0';
const B_TZAANGORS = '0:4';
const B_CURSELING = '0:5';
const B_ACOLYTES = '0:6';
const B_FATESKIMMER = '0:7';
const B_CHARIOT = '0:8';
// Sylvaneth.
const DURTHU = '1:2';
const DRYCHA = '1:3';
const DRYADS = '1:6';
const SYL_TERRAIN = '1:terrain';

const listFor = (formation: string): ArmyList => ({
  id: `dt5-${formation}`,
  title: `Disciples of Tzeentch: ${formation}`,
  faction: 'disciples-of-tzeentch',
  formation,
  spellLore: 'Lore of Fate',
  manifestationLore: 'Manifestations of Tzeentch',
  tacticCards: ['Burning for Vengeance', 'Flanking Firestorm'],
  factionTerrain: 'Argent Shard',
  units: [
    {
      name: 'Lord of Change',
      regiment: 0,
      general: true,
      enhancements: ['Devolving Aura', 'Cloaked in Wyrdflame'],
    },
    {
      name: 'Curseling, Eye of Tzeentch',
      regiment: 1,
      enhancements: ['Silver Summoner', 'Tome of Scorched Insight'],
    },
    { name: 'Fatemaster', regiment: 2, enhancements: ['Grand Illusionist', 'Kairic Tome'] },
    { name: 'Gaunt Summoner', regiment: 3, enhancements: ['The Searing Eye'] },
    { name: 'Magister', regiment: 0, enhancements: ['The Five Verses of Volarian'] },
    { name: 'Tzaangors', regiment: 0 },
    { name: 'Kairic Acolytes', regiment: 1, enhancements: ['Vision of Defiant Supremacy'] },
    { name: 'Pink Horrors', regiment: 2, enhancements: ['Vision of Destined Conquest'] },
    {
      name: 'Burning Chariot of Tzeentch',
      regiment: 3,
      enhancements: ['Vision of Arcane Sacrifice'],
    },
  ],
});

/** A stand-in Spell for the Lore of Fate (its spells are DT7): 18" at an enemy unit. */
const TEST_BOLT_ID = 'dt5-test-bolt';
registerAbility({
  id: TEST_BOLT_ID,
  name: 'Test Bolt',
  kind: 'spell',
  castingValue: 6,
  target: { side: 'enemy', range: 18 },
  resolve: () => {},
});

/** A stand-in Summon spell, only for the offer of Tome of Scorched Insight. */
const TEST_SUMMON_ID = 'dt5-test-summon';
registerAbility({
  id: TEST_SUMMON_ID,
  name: 'Test Summon',
  kind: 'summon',
  castingValue: 6,
  resolve: () => {},
});

/** A copy of `scenario` whose spell lore is the test-only spell. */
function withTestSpell(scenario: Scenario): Scenario {
  const copy = structuredClone(scenario);
  copy.armies[0].spellLore = {
    id: 'dt5-test-lore',
    name: 'Test Lore',
    kind: 'spell',
    abilities: [
      { ...scenario.armies[0].spellLore!.abilities[0]!, id: TEST_BOLT_ID, name: 'Test Bolt' },
    ],
  };
  return copy;
}

function setup(list: ArmyList, spells = false) {
  const base = createScenario([list, SYLVANETH_LORDS_OF_THE_CLAN]);
  const scenario = spells ? withTestSpell(base) : base;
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
      p.vp = 0;
    }
    s.players[0].ext![TZEENTCH_PACK_ID] = { fate };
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
    for (let r = 0; r <= radius; r += 1) {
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
  /** Sets `b` up `gap` inches (or a little more) from `a`, along the y axis. */
  const placeGap = (s: GameState, a: UnitId, b: UnitId, gap: number, x = 20, y = 12): void => {
    placeUnit(scenario, s, a, x, y);
    for (let d = 0; d < 30; d += 0.25) {
      placeUnit(scenario, s, b, x, y + d);
      if (unitDistance(scenario, s.units[a]!, s.units[b]!) >= gap) return;
    }
  };
  return { scenario, engine, fresh, ctxOf, placeSomewhere, placeGap };
}

const top = (s: GameState): Frame | undefined => s.stack[s.stack.length - 1];

const st = (s: GameState, player: 0 | 1 = 0): TzeentchState =>
  (s.players[player].ext?.[TZEENTCH_PACK_ID] ?? {}) as TzeentchState;

const notes = (r: StepResult | GameEvent[]): string[] =>
  (Array.isArray(r) ? r : r.events).flatMap((e) => (e.t === 'note' ? [e.text] : []));

const optionOf = (
  engine: ReturnType<typeof createEngine>,
  s: GameState,
  unit: UnitId,
  id: string,
) => engine.unitOptions(s, unit).find((o) => o.t === 'ability' && o.abilityId === id);

const illusionsFrame = (): PackChoiceFrame => ({
  t: 'packChoice',
  packId: TZEENTCH_PACK_ID,
  player: 0,
  key: 'eldritch-illusions',
  title: 'Eldritch Illusions',
  prompt: '',
  options: [],
  min: 0,
  max: 3,
});

describe('Disciples of Tzeentch battle formations and enhancements (DT5)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['disciples-of-tzeentch']!;
    const names = new Map<string, string>();
    for (const f of faction.battleFormations ?? []) {
      for (const a of f.abilities) names.set(a.id, a.name);
    }
    for (const t of faction.enhancements ?? []) {
      for (const o of t.options) names.set(o.ability.id, o.ability.name);
    }
    const ids = [
      COMETH_THE_HOUR_ID,
      INEVITABLE_ENDING_ID,
      TWIST_OF_FATE_ID,
      HIDEOUS_UNPREDICTABILITY_ID,
      SILVER_SUMMONER_ID,
      GRAND_ILLUSIONIST_ID,
      DEVOLVING_AURA_ID,
      TOME_OF_SCORCHED_INSIGHT_ID,
      SEARING_EYE_ID,
      FIVE_VERSES_ID,
      KAIRIC_TOME_ID,
      FATE_SLICER_ID,
      CLOAKED_IN_WYRDFLAME_ID,
      DEFIANT_SUPREMACY_ID,
      DESTINED_CONQUEST_ID,
      ARCANE_SACRIFICE_ID,
    ];
    expect(ids).toHaveLength(16);
    for (const id of ids) {
      expect(names.has(id)).toBe(true);
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it('Cometh the Hour: a charge roll of 9+ gives +1 Attacks to melee weapons for the turn (I507)', () => {
    const { scenario, engine, fresh, placeGap } = setup(listFor('Fated Blades'));
    const s = fresh([TZAANGORS, DRYADS], 'charge');
    placeGap(s, TZAANGORS, DRYADS, 4);
    const tzaangors = s.units[TZAANGORS]!;
    const melee = profileOf(scenario, tzaangors).weapons.find((w) => w.kind === 'melee')!;
    const attacksOf = (state: GameState): number => {
      const eff = effectsOnUnit(state, TZAANGORS).find((e) => e.id === COMETH_THE_HOUR_ID);
      if (!eff) return melee.attacks.plus;
      return getAbility(COMETH_THE_HOUR_ID)!.effectWeaponFor!(
        eff,
        state.units[TZAANGORS]!,
        melee,
        scenario,
        state,
      ).attacks.plus;
    };
    const allowance = (r: StepResult): number => {
      const f = top(r.state);
      return f?.t === 'place' && f.reason === 'charge' ? f.allowance : 0;
    };
    const high = applyUntil(engine, s, { t: 'charge', unit: TZAANGORS }, (r) => allowance(r) >= 9);
    expect(effectsOnUnit(high.state, TZAANGORS).map((e) => e.id)).toContain(COMETH_THE_HOUR_ID);
    expect(attacksOf(high.state)).toBe(melee.attacks.plus + 1);
    expect(high.state.effects!.find((e) => e.id === COMETH_THE_HOUR_ID)?.expires).toBe('turn');
    const low = applyUntil(
      engine,
      s,
      { t: 'charge', unit: TZAANGORS },
      (r) => allowance(r) > 0 && allowance(r) < 9,
    );
    expect(attacksOf(low.state)).toBe(melee.attacks.plus);
    // Another formation: nothing.
    const other = setup(listFor('Mutants and Mad Things'));
    const s2 = other.fresh([TZAANGORS, DRYADS], 'charge');
    other.placeGap(s2, TZAANGORS, DRYADS, 4);
    const high2 = applyUntil(
      other.engine,
      s2,
      { t: 'charge', unit: TZAANGORS },
      (r) => allowance(r) >= 9,
    );
    expect(effectsOnUnit(high2.state, TZAANGORS)).toEqual([]);
  });

  it('Inevitable Ending asks again when the unit was destroyed while the question waited', () => {
    const { engine, fresh, ctxOf } = setup(DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS);
    const s = fresh([B_LORD, B_TZAANGORS, DRYADS, DURTHU]);
    EXT.startOfTurn!(ctxOf(s), 0);
    destroyUnit(ctxOf(s), s.units[DRYADS]!, 'test');
    const again = engine.apply(s, { t: 'choose', value: DRYADS }).state;
    const q = top(again) as PackChoiceFrame;
    expect(q).toMatchObject({ t: 'packChoice', key: 'inevitable-ending' });
    expect(q.options.map((o) => o.id)).not.toContain(DRYADS);
    expect(q.defaults).toEqual([DURTHU]);
    expect(st(again).ending).toBeUndefined();
    expect(again.players[0].usedOncePerTurn ?? []).not.toContain(INEVITABLE_ENDING_ID);
  });

  it('Inevitable Ending: a unit picked at the start of a turn, 1 fate point if it is destroyed (I508)', () => {
    const { engine, fresh, ctxOf } = setup(DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS);
    const s = fresh([B_LORD, B_TZAANGORS, DRYADS, DURTHU]);
    EXT.startOfTurn!(ctxOf(s), 0);
    const q = top(s) as PackChoiceFrame;
    expect(q).toMatchObject({ t: 'packChoice', key: 'inevitable-ending', min: 0, max: 1 });
    // Friendly or enemy units, not faction terrain; the default is the weakest enemy unit.
    const options = q.options.map((o) => o.id);
    expect(options).toEqual(expect.arrayContaining([B_LORD, B_TZAANGORS, DRYADS, DURTHU]));
    expect(options).not.toContain(SHARD);
    expect(q.defaults).toEqual([DRYADS]);
    const picked = engine.apply(s, { t: 'choose', value: DRYADS }).state;
    expect(st(picked).ending?.unit).toBe(DRYADS);
    expect(picked.players[0].usedOncePerTurn).toContain(INEVITABLE_ENDING_ID);
    // Destroyed this turn: 1 fate point.
    const after = editable(picked);
    destroyUnit(ctxOf(after), after.units[DRYADS]!, 'test');
    EXT.afterAction!(ctxOf(after), 0);
    expect(fatePoints(after, 0)).toBe(1);
    EXT.afterAction!(ctxOf(after), 0);
    expect(fatePoints(after, 0)).toBe(1);
    // Not destroyed this turn: it lapses at the start of the next turn.
    const lapsed = editable(picked);
    lapsed.turnIndex = 1;
    lapsed.active = 1;
    lapsed.players[0].usedOncePerTurn = [];
    EXT.startOfTurn!(ctxOf(lapsed), 0);
    expect(st(lapsed).ending).toBeUndefined();
    destroyUnit(ctxOf(lapsed), lapsed.units[DRYADS]!, 'test');
    EXT.afterAction!(ctxOf(lapsed), 0);
    expect(fatePoints(lapsed, 0)).toBe(0);
    // A pass picks nothing. Another formation is never asked.
    expect(st(engine.apply(s, { t: 'pass' }).state).ending).toBeUndefined();
    const other = setup(listFor('Fated Blades'));
    const s2 = other.fresh([LORD, DRYADS]);
    EXT.startOfTurn!(other.ctxOf(s2), 0);
    expect(s2.stack).toEqual([]);
  });

  it('Twist of Fate: a dice after an ability that spends fate points, and after Destined to Serve (I509)', () => {
    const { engine, fresh, ctxOf } = setup(listFor('Denizens of the Silver Tower'));
    // Destined Arcana: 1 fate point spent; the roll comes once the reaction has been resolved.
    const s = fresh([CURSELING, DRYADS], 'hero', 3);
    const ctx = ctxOf(s);
    getAbility(DESTINED_ARCANA_ID)!.rollReaction!.use(
      ctx,
      s.units[CURSELING]!,
      s.units[CURSELING]!,
      1,
    );
    expect(fatePoints(s, 0)).toBe(2);
    EXT.afterAction!(ctx, 0);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label.startsWith('Twist of Fate'));
    expect(roll).toBeDefined();
    const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
    expect(fatePoints(s, 0)).toBe(die >= 4 ? 3 : 2);
    // Owed once only.
    const again: GameEvent[] = [];
    EXT.afterAction!(ctxOf(s, again), 0);
    expect(again.some((e) => e.t === 'roll')).toBe(false);
    // Destined to Serve: a roll once damage points were removed, none when nothing was spent.
    const serve = (spend: string): StepResult => {
      const s2 = fresh([TZAANGORS, DRYADS], 'combat', 3);
      allocatePending(ctxOf(s2), {
        t: 'allocate',
        attacker: DRYADS,
        mode: 'fight',
        pending: [{ target: TZAANGORS, amount: 4 }],
      });
      return engine.apply(s2, { t: 'choose', value: spend });
    };
    const twistRolls = (r: StepResult) =>
      r.events.filter((e) => e.t === 'roll' && e.label.startsWith('Twist of Fate'));
    expect(twistRolls(serve('2'))).toHaveLength(1);
    expect(twistRolls(serve('0'))).toHaveLength(0);
    // Another formation: no roll.
    const other = setup(listFor('Fated Blades'));
    const s4 = other.fresh([CURSELING, DRYADS], 'hero', 3);
    const ctx4 = other.ctxOf(s4);
    getAbility(DESTINED_ARCANA_ID)!.rollReaction!.use(
      ctx4,
      s4.units[CURSELING]!,
      s4.units[CURSELING]!,
      1,
    );
    EXT.afterAction!(ctx4, 0);
    expect(ctx4.events.some((e) => e.t === 'roll')).toBe(false);
  });

  it('Hideous Unpredictability: a masked unit set up within 6" of an edge in your movement phase (I510)', () => {
    const { scenario, engine, fresh, ctxOf, placeSomewhere } = setup(
      listFor('Mutants and Mad Things'),
    );
    const s = fresh([TZAANGORS, ACOLYTES, DRYADS], 'movement');
    placeUnit(scenario, s, DRYADS, 55, 22);
    EXT.onChoice!(ctxOf(s), illusionsFrame(), [TZAANGORS]);
    expect(isMasked(s, s.units[TZAANGORS]!)).toBe(true);
    EXT.startOfPhase!(ctxOf(s), 0);
    const q = top(s) as PackChoiceFrame;
    expect(q).toMatchObject({ key: 'hideous-unpredictability', min: 0, max: 1, defaults: [] });
    expect(q.options.map((o) => o.id)).toEqual([TZAANGORS]);
    const asked = engine.apply(s, { t: 'choose', value: TZAANGORS }).state;
    const frame = top(asked);
    expect(frame).toMatchObject({
      t: 'place',
      unit: TZAANGORS,
      reason: 'relocate',
      minEnemyGap: 9,
      relocate: { kind: 'edge', reach: 6 },
    });
    // Away from an edge: refused. Near the edge: set up and no longer masked.
    expect(() => placeSomewhere(asked, { x: 30, y: 22 }, 0)).toThrow();
    const placed = placeSomewhere(asked, { x: 20, y: 2 }, 4).state;
    expect(placed.units[TZAANGORS]!.status).toBe('battlefield');
    expect(maskedUnits(placed, 0)).toEqual([]);
    expect(placed.players[0].usedOncePerTurn).toContain(HIDEOUS_UNPREDICTABILITY_ID);
    // Not in the opponent's movement phase, nor with no masked unit, nor twice in a turn.
    const enemy = editable(s);
    enemy.stack = [];
    enemy.active = 1;
    EXT.startOfPhase!(ctxOf(enemy), 0);
    expect(enemy.stack).toEqual([]);
    const twice = editable(placed);
    EXT.onChoice!(ctxOf(twice), illusionsFrame(), [ACOLYTES]);
    EXT.startOfPhase!(ctxOf(twice), 0);
    expect(twice.stack).toEqual([]);
  });

  it('Silver Summoner: a destroyed non-Warflock Arcanite unit returns with half its models by a Shard (I511)', () => {
    const { scenario, engine, fresh, placeSomewhere } = setup(
      DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
    );
    const s = fresh([B_FATESKIMMER, DRYADS], 'movement');
    placeUnit(scenario, s, B_FATESKIMMER, 14, 22);
    placeUnit(scenario, s, DRYADS, 56, 40);
    const shard = s.units[SHARD]!.models[0]!;
    shard.x = 10;
    shard.y = 10;
    const option = optionOf(engine, s, B_FATESKIMMER, SILVER_SUMMONER_ID);
    // The Acolytes and the Curseling are Arcanite; the Tzaangors are Warflock; the Lord is neither.
    expect(option).toMatchObject({ t: 'ability' });
    const targets = option?.t === 'ability' ? option.targets : [];
    expect(targets).toEqual(expect.arrayContaining([B_ACOLYTES, B_CURSELING]));
    expect(targets).not.toContain(B_TZAANGORS);
    expect(targets).not.toContain(B_LORD);
    const models = s.units[B_ACOLYTES]!.models.length;
    const used = engine.apply(s, {
      t: 'ability',
      unit: B_FATESKIMMER,
      abilityId: SILVER_SUMMONER_ID,
      target: B_ACOLYTES,
    }).state;
    expect(used.players[0].cp).toBe(3);
    expect(top(used)).toMatchObject({ t: 'place', reason: 'replacement', minEnemyGap: 9 });
    const frame = top(used);
    if (frame?.t === 'place') {
      expect(frame.replacement?.near).toEqual({ units: [SHARD], range: 12, wholly: true });
    }
    // Far from the Shard: refused.
    expect(() => placeSomewhere(used, { x: 40, y: 30 }, 0)).toThrow();
    const placed = placeSomewhere(used, { x: 14, y: 10 }, 6).state;
    const acolytes = placed.units[B_ACOLYTES]!;
    expect(acolytes.status).toBe('battlefield');
    expect(acolytes.models.filter((m) => m.alive)).toHaveLength(Math.ceil(models / 2));
    expect(acolytes.replaced).toBe(true);
    // Once per phase for the Hero; a replaced unit cannot come back again.
    expect(optionOf(engine, placed, B_FATESKIMMER, SILVER_SUMMONER_ID)).toBeUndefined();
    // Passing the set-up undoes it: the command point comes back, and it can be used again.
    const passed = engine.apply(used, { t: 'pass' }).state;
    expect(passed.units[B_ACOLYTES]!.status).toBe('destroyed');
    expect(passed.players[0].cp).toBe(4);
    expect(optionOf(engine, passed, B_FATESKIMMER, SILVER_SUMMONER_ID)).toBeDefined();
    // No visible Shard (it is gone): no option.
    const noShard = editable(s);
    noShard.units[SHARD]!.status = 'destroyed';
    expect(optionOf(engine, noShard, B_FATESKIMMER, SILVER_SUMMONER_ID)).toBeUndefined();
    // Not in the hero phase.
    const hero = editable(s);
    hero.phase = 'hero';
    expect(optionOf(engine, hero, B_FATESKIMMER, SILVER_SUMMONER_ID)).toBeUndefined();
  });

  it('Grand Illusionist: a unit set up this turn moves D3", not into combat range (I512)', () => {
    const { scenario, engine, fresh } = setup(listFor('Fated Blades'));
    const s = fresh([FATEMASTER, DRYADS]);
    placeUnit(scenario, s, FATEMASTER, 20, 22);
    placeUnit(scenario, s, DRYADS, 50, 22);
    expect(optionOf(engine, s, FATEMASTER, GRAND_ILLUSIONIST_ID)).toBeUndefined();
    s.units[FATEMASTER]!.setUpThisTurn = true;
    expect(optionOf(engine, s, FATEMASTER, GRAND_ILLUSIONIST_ID)).toBeDefined();
    const r = engine.apply(s, { t: 'ability', unit: FATEMASTER, abilityId: GRAND_ILLUSIONIST_ID });
    const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Grand Illusionist');
    const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
    expect(die).toBeGreaterThanOrEqual(1);
    expect(die).toBeLessThanOrEqual(3);
    expect(top(r.state)).toMatchObject({
      t: 'place',
      unit: FATEMASTER,
      reason: 'normal',
      allowance: die,
      extraMove: true,
      neverInCombat: true,
    });
    // Once per phase.
    const done = engine.apply(r.state, { t: 'pass' }).state;
    expect(optionOf(engine, done, FATEMASTER, GRAND_ILLUSIONIST_ID)).toBeUndefined();
    // In the opponent's hero phase, as a reaction once they have finished it.
    const enemy = editable(s);
    enemy.active = 1;
    enemy.turnIndex = 1;
    expect(EXT.endOfPhaseOptions!(scenario, enemy, 0)).toContainEqual(
      expect.objectContaining({ abilityId: GRAND_ILLUSIONIST_ID, unit: FATEMASTER }),
    );
    // Not in combat.
    const fighting = editable(s);
    placeUnit(scenario, fighting, DRYADS, 22.5, 22);
    expect(optionOf(engine, fighting, FATEMASTER, GRAND_ILLUSIONIST_ID)).toBeUndefined();
  });

  it('Devolving Aura: on a 3+ (+1 if damaged this phase) a control score of at most 1 (I513)', () => {
    const { scenario, engine, fresh } = setup(listFor('Fated Blades'));
    const s = fresh([LORD, DRYADS, DURTHU]);
    placeUnit(scenario, s, LORD, 20, 22);
    placeUnit(scenario, s, DRYADS, 30, 22);
    placeUnit(scenario, s, DURTHU, 50, 40);
    const option = optionOf(engine, s, LORD, DEVOLVING_AURA_ID);
    expect(option?.t === 'ability' ? option.targets : []).toEqual([DRYADS]);
    const action = {
      t: 'ability',
      unit: LORD,
      abilityId: DEVOLVING_AURA_ID,
      target: DRYADS,
    } as const;
    const die = (r: StepResult): number => {
      const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Devolving Aura');
      return roll?.t === 'roll' ? roll.dice[0]! : 0;
    };
    const hit = applyUntil(engine, s, action, (r) => die(r) >= 3);
    const eff = hit.state.effects!.find((e) => e.id === DEVOLVING_AURA_ID);
    expect(eff).toMatchObject({ targetUnit: DRYADS, owner: 0, expires: 'startOfNextTurn' });
    expect(controlScoreCap(hit.state, hit.state.units[DRYADS]!, scenario)).toBe(1);
    const miss = applyUntil(engine, s, action, (r) => die(r) === 2);
    expect(miss.state.effects ?? []).toEqual([]);
    // +1 when damage points were allocated to the target this phase: a 2 is enough.
    const damaged = editable(s);
    damaged.damagedInPhases = { [DRYADS]: ['hero'] };
    const two = applyUntil(engine, damaged, action, (r) => die(r) === 2);
    expect(two.state.effects!.some((e) => e.id === DEVOLVING_AURA_ID)).toBe(true);
    // Once per phase; not beyond 12".
    expect(optionOf(engine, hit.state, LORD, DEVOLVING_AURA_ID)).toBeUndefined();
    const far = editable(s);
    placeUnit(scenario, far, DRYADS, 45, 10);
    expect(optionOf(engine, far, LORD, DEVOLVING_AURA_ID)).toBeUndefined();
  });

  it('Tome of Scorched Insight: a casting roll of 12, not unbound, and never cast again (I514)', () => {
    const { scenario, engine, fresh } = setup(listFor('Fated Blades'), true);
    const s = fresh([CURSELING, DRYADS, DRYCHA]);
    placeUnit(scenario, s, CURSELING, 20, 22);
    placeUnit(scenario, s, DRYADS, 34, 22);
    placeUnit(scenario, s, DRYCHA, 40, 30);
    const declared = engine.apply(s, {
      t: 'ability',
      unit: CURSELING,
      abilityId: TEST_BOLT_ID,
      target: DRYADS,
    }).state;
    const reaction = top(declared);
    expect(reaction).toMatchObject({ t: 'reaction', player: 0 });
    if (reaction?.t === 'reaction') {
      expect(reaction.options).toContainEqual(
        expect.objectContaining({ abilityId: TOME_OF_SCORCHED_INSIGHT_ID, unit: CURSELING }),
      );
    }
    const r = engine.apply(declared, {
      t: 'ability',
      unit: CURSELING,
      abilityId: TOME_OF_SCORCHED_INSIGHT_ID,
    });
    expect(r.events.find((e) => e.t === 'cast')).toMatchObject({
      total: 12,
      fixed: true,
      success: true,
      miscast: false,
    });
    // No unbinding was offered to the enemy wizard, and the spell is barred for the battle.
    expect(r.events.some((e) => e.t === 'unbind')).toBe(false);
    expect(engine.decision(r.state)).toMatchObject({ kind: 'main' });
    // Without the Tome, the enemy wizard may unbind it.
    const plain = applyUntil(engine, declared, { t: 'pass' }, (res) =>
      res.events.some((e) => e.t === 'cast' && e.success),
    );
    expect(engine.decision(plain.state)).toMatchObject({ kind: 'reaction', player: 1 });
    expect(r.state.units[CURSELING]!.barredSpells).toEqual([TEST_BOLT_ID]);
    const nextTurn = editable(r.state);
    nextTurn.round = 3;
    nextTurn.units[CURSELING]!.castsUsed = 0;
    nextTurn.units[CURSELING]!.abilitiesUsed = [];
    nextTurn.players[0].usedOncePerTurn = [];
    expect(
      magicOptionsForUnit(scenario, nextTurn, nextTurn.units[CURSELING]!).some(
        (o) => o.t === 'ability' && o.abilityId === TEST_BOLT_ID,
      ),
    ).toBe(false);
    // Not for a Summon spell, and not for another unit's spell.
    const tome = getAbility(TOME_OF_SCORCHED_INSIGHT_ID)!.rollReaction!;
    const summon = TEST_SUMMON_ID;
    expect(tome.offer(scenario, s, s.units[CURSELING]!, s.units[CURSELING]!, summon)).toBe(false);
    expect(tome.offer(scenario, s, s.units[CURSELING]!, s.units[LORD]!, TEST_BOLT_ID)).toBe(false);
  });

  it('The Searing Eye: 1 rage dice, then a dice: a match miscasts, else it adds to the roll (I515)', () => {
    const { scenario, engine, fresh } = setup(listFor('Fated Blades'), true);
    const s = fresh([CURSELING, GAUNT, DRYADS]);
    placeUnit(scenario, s, GAUNT, 16, 22);
    placeUnit(scenario, s, CURSELING, 22, 22);
    placeUnit(scenario, s, DRYADS, 36, 22);
    s.players[0].rageDice = 1;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    const offers = rollReactionOptions(scenario, s, s.units[CURSELING]!, 'cast', [], TEST_BOLT_ID);
    expect(offers).toContainEqual(
      expect.objectContaining({ abilityId: SEARING_EYE_ID, unit: GAUNT }),
    );
    const declared = engine.apply(s, {
      t: 'ability',
      unit: CURSELING,
      abilityId: TEST_BOLT_ID,
      target: DRYADS,
    }).state;
    // The Searing Eye is taken, then the other reaction (Tome of Scorched Insight) is passed.
    const used = engine.apply(declared, { t: 'ability', unit: GAUNT, abilityId: SEARING_EYE_ID });
    expect(used.state.players[0].rageDice).toBe(0);
    expect(used.state.players[1].furyLevel).toBe(2);
    const use = { t: 'pass' } as const;
    const eye = (r: StepResult): number => {
      const roll = r.events.find((e) => e.t === 'roll' && e.label === 'The Searing Eye');
      return roll?.t === 'roll' ? roll.dice[0]! : 0;
    };
    const castOf = (r: StepResult) => {
      const c = r.events.find((e) => e.t === 'cast');
      return c?.t === 'cast' ? c : undefined;
    };
    const matched = applyUntil(engine, used.state, use, (r) => {
      const c = castOf(r);
      return !!c && (c.dice[0] === eye(r) || c.dice[1] === eye(r)) && c.dice.join() !== '1,1';
    });
    expect(castOf(matched)?.miscast).toBe(true);
    const added = applyUntil(engine, used.state, use, (r) => {
      const c = castOf(r);
      return !!c && c.dice[0] !== eye(r) && c.dice[1] !== eye(r) && c.dice.join() !== '1,1';
    });
    const c = castOf(added)!;
    expect(c.total).toBe(c.dice[0] + c.dice[1] + eye(added));
    // Not with no rage dice, not for a unit more than 12" away, not for an enemy.
    const none = editable(s);
    none.players[0].rageDice = 0;
    const ids = (state: GameState, caster: UnitId) =>
      rollReactionOptions(scenario, state, state.units[caster]!, 'cast', [], TEST_BOLT_ID).map(
        (o) => o.abilityId,
      );
    expect(ids(none, CURSELING)).not.toContain(SEARING_EYE_ID);
    const far = editable(s);
    placeUnit(scenario, far, CURSELING, 34, 30);
    expect(ids(far, CURSELING)).not.toContain(SEARING_EYE_ID);
  });

  it('The Five Verses of Volarian: Move 14" and Fly', () => {
    const { scenario, engine, fresh } = setup(listFor('Fated Blades'));
    const s = fresh([MAGISTER, DRYADS], 'movement');
    placeUnit(scenario, s, MAGISTER, 20, 22);
    placeUnit(scenario, s, DRYADS, 56, 40);
    const magister = s.units[MAGISTER]!;
    const grants = unitGrants(scenario, s, magister);
    expect(grants.keywords).toContain('FLY');
    expect(profileOf(scenario, magister).move + (grants.moveBonus ?? 0)).toBe(14);
    const move = engine.unitOptions(s, MAGISTER).find((o) => o.t === 'move' && o.kind === 'normal');
    expect(move?.t === 'move' ? move.allowance : 0).toBe(14);
    // Not on the unit without it.
    expect(unitGrants(scenario, s, s.units[DRYADS]!).moveBonus ?? 0).toBe(0);
  });

  it('Kairic Tome: +1 or -1 to a casting roll within 6", once per spell (I516)', () => {
    const { scenario, engine, fresh } = setup(listFor('Fated Blades'), true);
    const s = fresh([CURSELING, FATEMASTER, DRYADS]);
    placeUnit(scenario, s, FATEMASTER, 18, 22);
    placeUnit(scenario, s, CURSELING, 22, 22);
    placeUnit(scenario, s, DRYADS, 36, 22);
    const ids = (state: GameState, taken: { abilityId?: string }[] = []) =>
      rollReactionOptions(
        scenario,
        state,
        state.units[CURSELING]!,
        'cast',
        taken,
        TEST_BOLT_ID,
      ).map((o) => o.abilityId);
    expect(ids(s)).toEqual(expect.arrayContaining([`${KAIRIC_TOME_ID}#1`, `${KAIRIC_TOME_ID}#-1`]));
    expect(ids(s, [{ abilityId: `${KAIRIC_TOME_ID}#1` }])).not.toContain(`${KAIRIC_TOME_ID}#-1`);
    const declared = engine.apply(s, {
      t: 'ability',
      unit: CURSELING,
      abilityId: TEST_BOLT_ID,
      target: DRYADS,
    }).state;
    // Kairic Tome -1 is taken, then the other reaction (Tome of Scorched Insight) is passed.
    const taken = engine.apply(declared, {
      t: 'ability',
      unit: FATEMASTER,
      abilityId: `${KAIRIC_TOME_ID}#-1`,
    }).state;
    const minus = applyUntil(engine, taken, { t: 'pass' }, (r) => {
      const c = r.events.find((e) => e.t === 'cast');
      return c?.t === 'cast' && !c.miscast && c.dice[0] + c.dice[1] > 3;
    });
    const c = minus.events.find((e) => e.t === 'cast');
    if (c?.t === 'cast') expect(c.total).toBe(c.dice[0] + c.dice[1] - 1);
    // More than 6" away: not offered.
    const far = editable(s);
    placeUnit(scenario, far, FATEMASTER, 10, 10);
    expect(ids(far).some((id) => id?.startsWith(KAIRIC_TOME_ID))).toBe(false);
  });

  it('Fate Slicer: 1 fate point at the end of a turn in which the bearer slew models (I517)', () => {
    const { fresh, ctxOf } = setup(DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS, true);
    const s = fresh([B_LORD, DRYADS, DURTHU], 'combat');
    const lord = s.units[B_LORD]!;
    const attack = (target: UnitId): GameEvent => ({
      t: 'attacks',
      attacker: B_LORD,
      target,
      weapon: 'test',
      mode: 'fight',
      attacks: 3,
      hits: 3,
      crits: 0,
      wounds: 3,
      unsaved: 3,
      mortal: 0,
      damage: 3,
      warded: 0,
      dice: { hit: [], wound: [], save: [], ward: [] },
    });
    const damage = (unit: UnitId, slain: number, source: string): GameEvent => ({
      t: 'damage',
      unit,
      amount: 3,
      slain,
      destroyed: false,
      source,
    });
    // Damage that slew no model: nothing.
    EXT.afterAction!(ctxOf(s, [attack(DRYADS), damage(DRYADS, 0, `${lord.name} (fight)`)]), 0);
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(fatePoints(s, 0)).toBe(0);
    // A model slain by its attacks: 1 fate point (the attack and its damage in two actions).
    EXT.afterAction!(ctxOf(s, [damage(DRYADS, 1, `${lord.name} (fight)`)]), 0);
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(fatePoints(s, 0)).toBe(1);
    // Another unit's damage with the same source name but no attack on it: nothing.
    const s2 = fresh([B_LORD, DRYADS, DURTHU], 'combat');
    EXT.afterAction!(ctxOf(s2, [attack(DRYADS), damage(DURTHU, 1, `${lord.name} (fight)`)]), 0);
    EXT.turnEndChoices!(ctxOf(s2), 0);
    expect(fatePoints(s2, 0)).toBe(0);
    // A model slain by its spell.
    const s3 = fresh([B_LORD, DRYADS], 'hero');
    EXT.afterAction!(
      ctxOf(s3, [
        {
          t: 'cast',
          unit: B_LORD,
          ability: 'Test Bolt',
          dice: [4, 4],
          total: 8,
          targetValue: 6,
          success: true,
          miscast: false,
        },
        damage(DRYADS, 1, 'Test Bolt'),
      ]),
      0,
    );
    EXT.turnEndChoices!(ctxOf(s3), 0);
    expect(fatePoints(s3, 0)).toBe(1);
    // The record is the turn's: in the next turn, nothing.
    s3.turnIndex = 1;
    s3.active = 1;
    EXT.turnEndChoices!(ctxOf(s3), 0);
    expect(fatePoints(s3, 0)).toBe(1);
  });

  it('Fate Slicer: works in a game, through the combat phase and the end of the turn', () => {
    const { scenario, engine, fresh } = setup(DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS);
    let found = false;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const s = fresh([B_LORD, DRYADS], 'combat');
      placeUnit(scenario, s, B_LORD, 20, 22);
      placeUnit(scenario, s, DRYADS, 26, 22);
      let state: GameState = { ...s, rng: seed };
      const events: GameEvent[] = [];
      for (let i = 0; i < 200 && state.turnIndex === 0 && engine.decision(state); i++) {
        const r = engine.apply(state, packOrFallback(engine, state, chooseAction));
        events.push(...r.events);
        state = r.state;
      }
      const slew = events.some((e) => e.t === 'damage' && e.unit === DRYADS && e.slain > 0);
      if (!slew) continue;
      found = true;
      expect(notes(events).some((t) => t.includes('Fate Slicer'))).toBe(true);
      expect(fatePoints(state, 0)).toBeGreaterThanOrEqual(1);
    }
    expect(found).toBe(true);
  });

  it('Cloaked in Wyrdflame: -1 to wound rolls for attacks that target the bearer', () => {
    const { scenario, fresh } = setup(listFor('Fated Blades'));
    const s = fresh([LORD, TZAANGORS, DRYADS]);
    const dryads = s.units[DRYADS]!;
    const weapon = profileOf(scenario, dryads).weapons[0]!;
    const mods = (target: UnitId) =>
      abilityAttackModifiers(scenario, s, {
        attacker: dryads,
        target: s.units[target]!,
        weapon,
        mode: 'fight',
      }).filter((m) => m.source === 'Cloaked in Wyrdflame');
    expect(mods(LORD)).toEqual([{ stat: 'wound', value: -1, source: 'Cloaked in Wyrdflame' }]);
    expect(mods(TZAANGORS)).toEqual([]);
  });

  it('Vision of Defiant Supremacy: Strike-first once per battle after giving or losing the first turn (I518)', () => {
    const { scenario, engine, fresh, ctxOf } = setup(listFor('Fated Blades'));
    const s = fresh([ACOLYTES, DRYADS]);
    placeUnit(scenario, s, ACOLYTES, 20, 22);
    placeUnit(scenario, s, DRYADS, 50, 22);
    // Won the priority roll and went first: no.
    EXT.afterAction!(ctxOf(s, [{ t: 'priority', rolls: [5, 2], winner: 0 }]), 0);
    s.firstPlayer = 0;
    expect(optionOf(engine, s, ACOLYTES, DEFIANT_SUPREMACY_ID)).toBeUndefined();
    // Won it and gave the opponent the first turn: yes (in the second turn of the round).
    const gave = editable(s);
    gave.firstPlayer = 1;
    gave.turnIndex = 1;
    expect(optionOf(engine, gave, ACOLYTES, DEFIANT_SUPREMACY_ID)).toBeDefined();
    const r = engine.apply(gave, { t: 'ability', unit: ACOLYTES, abilityId: DEFIANT_SUPREMACY_ID });
    expect(unitGrants(scenario, r.state, r.state.units[ACOLYTES]!).keywords).toContain(
      'STRIKE-FIRST',
    );
    expect(r.state.effects!.find((e) => e.id === DEFIANT_SUPREMACY_ID)?.expires).toBe('turn');
    // Once per battle.
    const later = editable(r.state);
    later.round = 3;
    later.seizedThisRound = 1;
    expect(optionOf(engine, later, ACOLYTES, DEFIANT_SUPREMACY_ID)).toBeUndefined();
    // The opponent seized the initiative: yes, also in their hero phase.
    const seized = editable(s);
    seized.firstPlayer = 1;
    seized.seizedThisRound = 1;
    seized.active = 1;
    seized.turnIndex = 0;
    st(seized).priority = undefined;
    expect(EXT.endOfPhaseOptions!(scenario, seized, 0)).toContainEqual(
      expect.objectContaining({ abilityId: DEFIANT_SUPREMACY_ID, unit: ACOLYTES }),
    );
    // A priority roll of an earlier round does not count.
    const old = editable(gave);
    old.round = 3;
    expect(optionOf(engine, old, ACOLYTES, DEFIANT_SUPREMACY_ID)).toBeUndefined();
  });

  it('Vision of Destined Conquest: fate points for command points on an objective in the enemy half (I519)', () => {
    const { scenario, fresh, ctxOf } = setup(listFor('Fated Blades'));
    const obj = scenario.battlefield.objectives.find((o) =>
      objectiveWhollyOutsideFriendlyTerritory(scenario, 0, o),
    )!;
    const ready = (): GameState => {
      const s = fresh([HORRORS, DRYADS]);
      placeUnit(scenario, s, HORRORS, obj.x, obj.y);
      placeUnit(scenario, s, DRYADS, 5, 5);
      s.objectives.find((o) => o.id === obj.id)!.controller = 0;
      s.players[0].cp = 3;
      return s;
    };
    // The underdog: 1 fate point for each command point.
    const s = ready();
    s.players[1].vp = 5;
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(fatePoints(s, 0)).toBe(3);
    expect(s.players[0].usedOncePerBattle).toContain(`${HORRORS}:${DESTINED_CONQUEST_ID}`);
    // Once per battle.
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(fatePoints(s, 0)).toBe(3);
    // Not the underdog: a dice for each command point, 1 fate point for each 3+.
    const s2 = ready();
    const events: GameEvent[] = [];
    EXT.startOfTurn!(ctxOf(s2, events), 0);
    const roll = events.find((e) => e.t === 'roll' && e.label === 'Vision of Destined Conquest');
    expect(roll?.t === 'roll' ? roll.dice : []).toHaveLength(3);
    const dice = roll?.t === 'roll' ? roll.dice : [];
    expect(fatePoints(s2, 0)).toBe(dice.filter((d) => d >= 3).length);
    // An objective you do not control, or the opponent's turn: nothing.
    const s3 = ready();
    s3.objectives.find((o) => o.id === obj.id)!.controller = 1;
    EXT.startOfTurn!(ctxOf(s3), 0);
    expect(s3.players[0].usedOncePerBattle).toEqual([]);
    const s4 = ready();
    s4.active = 1;
    EXT.startOfTurn!(ctxOf(s4), 0);
    expect(s4.players[0].usedOncePerBattle).toEqual([]);
  });

  it('Vision of Arcane Sacrifice: unbinding +1 and miscasts on 4 or less within 6"; D6 fate points (I520)', () => {
    const { scenario, engine, fresh, ctxOf } = setup(
      DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
      true,
    );
    const s = fresh([B_FATESKIMMER, B_CHARIOT, DRYADS, DRYCHA]);
    placeUnit(scenario, s, B_CHARIOT, 20, 22);
    placeUnit(scenario, s, B_FATESKIMMER, 20, 28);
    placeUnit(scenario, s, DRYADS, 34, 22);
    placeUnit(scenario, s, DRYCHA, 44, 22);
    // Friendly and enemy units within 6" (the bearer too); not beyond.
    const near = unitGrants(scenario, s, s.units[B_FATESKIMMER]!);
    expect(near).toMatchObject({ unbindBonus: 1, miscastUpTo: 4 });
    expect(unitGrants(scenario, s, s.units[B_CHARIOT]!).miscastUpTo).toBe(4);
    expect(unitGrants(scenario, s, s.units[DRYCHA]!).unbindBonus).toBeUndefined();
    // A casting roll of 3 or 4 is a miscast.
    const cast = applyUntil(
      engine,
      s,
      { t: 'ability', unit: B_FATESKIMMER, abilityId: TEST_BOLT_ID, target: DRYADS },
      (r) =>
        r.events.some(
          (e) => e.t === 'cast' && e.dice[0] + e.dice[1] >= 3 && e.dice[0] + e.dice[1] <= 4,
        ),
    );
    expect(cast.events.find((e) => e.t === 'cast')).toMatchObject({ miscast: true });
    // An enemy wizard within 6" adds 1 to its unbinding roll.
    const unbinder = editable(s);
    placeUnit(scenario, unbinder, DRYCHA, 25, 22);
    expect(unitGrants(scenario, unbinder, unbinder.units[DRYCHA]!).unbindBonus).toBe(1);
    const declared = applyUntil(
      engine,
      unbinder,
      { t: 'ability', unit: B_FATESKIMMER, abilityId: TEST_BOLT_ID, target: DRYADS },
      (r) => r.events.some((e) => e.t === 'cast' && e.success),
    );
    const unbind = engine.apply(declared.state, {
      t: 'ability',
      unit: DRYCHA,
      abilityId: 'unbind',
    });
    const ev = unbind.events.find((e) => e.t === 'unbind');
    const farState = editable(declared.state);
    placeUnit(scenario, farState, DRYCHA, 44, 22);
    const farUnbind = engine.apply(
      { ...farState, rng: declared.state.rng },
      {
        t: 'ability',
        unit: DRYCHA,
        abilityId: 'unbind',
      },
    );
    const farEv = farUnbind.events.find((e) => e.t === 'unbind');
    if (ev?.t === 'unbind' && farEv?.t === 'unbind') {
      expect(ev.dice).toEqual(farEv.dice);
      expect(ev.total).toBe(farEv.total + 1);
    } else {
      throw new Error('no unbinding roll');
    }
    // Destroyed: D6 fate points, the first time only.
    const lost = editable(s);
    const events: GameEvent[] = [];
    destroyUnit(ctxOf(lost, events), lost.units[B_CHARIOT]!, 'test');
    EXT.afterAction!(ctxOf(lost, events), 0);
    const roll = events.find((e) => e.t === 'roll' && e.label === 'Vision of Arcane Sacrifice');
    const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
    expect(die).toBeGreaterThanOrEqual(1);
    expect(fatePoints(lost, 0)).toBe(die);
    EXT.afterAction!(ctxOf(lost, events), 0);
    expect(fatePoints(lost, 0)).toBe(die);
  });
});
