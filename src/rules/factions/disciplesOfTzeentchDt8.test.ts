import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { chooseNpcAction, chooseNpcWithBudget, loadChampion } from '../../ai/index.js';
import {
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../data/lists.js';
import { getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { manifestationUnitId, setUpManifestation } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { packOrFallback } from '../../engine/extensions.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { inCombat, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { Action, Frame, PackChoiceFrame, PlayerId, UnitId } from '../../engine/types.js';
import {
  BURNING_SIGIL_WARSCROLL,
  DISCIPLES_OF_TZEENTCH_EXTENSION as EXT,
  DISCIPLES_OF_TZEENTCH_NPC as NPC,
  DUPLICATE,
  FOLD_REALITY_ID,
  INFERNAL_GATEWAY_ID,
  SHIELD_OF_FATE_ID,
  SMOKE_AND_MIRRORS_ID,
  SORCEROUS_DUPLICATION_ID,
  TZEENTCH_PACK_ID,
  WYRDFLAME_HAZE_ID,
  isMasked,
  maskedUnits,
  npcArcanaSpend,
  npcBattleSpend,
  npcIllusionPicks,
  npcServeSpend,
  npcSigilPick,
  shardsOf,
  type TzeentchState,
} from './disciplesOfTzeentch.js';

// The built-in list (Malevolent Schemers) as player 0.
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
const TZEENTCH: PlayerId = 0;

/** The built-in list with the Lore of Change, for Fold Reality. */
const CHANGE_LIST: ArmyList = {
  ...DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  id: 'dt8-lore-of-change',
  spellLore: 'Lore of Change',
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
    }
    s.players[0].ext![TZEENTCH_PACK_ID] = { fate, deployAsked: true };
    for (const u of Object.values(s.units)) {
      if (u.status === 'reserve' && ids.includes(u.id)) {
        u.status = 'battlefield';
        u.inAmbush = false;
      }
      u.moved = null;
      u.charged = false;
      u.fought = false;
      u.abilitiesUsed = [];
      u.castsUsed = 0;
      u.setUpThisTurn = false;
      u.commandUsed = null;
    }
    s.effects = [];
    ids.forEach((id, i) => placeUnit(scenario, s, id, 8 + 9 * (i % 6), 8 + 14 * Math.floor(i / 6)));
    return s;
  };
  const ctxOf = (s: GameState): Ctx => ({ scenario, s, events: [], rng: new RngCursor(s.rng) });
  /** Masks `ids` by illusion, as Eldritch Illusions does at deployment. */
  const mask = (s: GameState, ids: UnitId[]): void => {
    const ctx = ctxOf(s);
    EXT.onChoice!(ctx, illusionsFrame(), ids);
    s.rng = ctx.rng.state;
  };
  /** Sets `b` up `gap` inches or a little less from `a`, along the x axis. */
  const placeNear = (s: GameState, a: UnitId, b: UnitId, gap: number, x = 20, y = 22): void => {
    placeUnit(scenario, s, a, x, y);
    for (let dx = 30; dx > 0; dx -= 0.1) {
      placeUnit(scenario, s, b, x + dx, y);
      if (unitDistance(scenario, s.units[a]!, s.units[b]!) <= gap) return;
    }
  };
  return { scenario, engine, fresh, ctxOf, mask, placeNear };
}

function illusionsFrame(): PackChoiceFrame {
  return {
    t: 'packChoice',
    packId: TZEENTCH_PACK_ID,
    player: 0,
    key: 'eldritch-illusions',
    title: 'Eldritch Illusions',
    prompt: '',
    options: [],
    min: 0,
    max: 3,
  };
}

const top = (s: GameState): Frame | undefined => s.stack[s.stack.length - 1];

/** Plays the champion forward from `seed` to the first decision the Tzeentch hook answers. */
function firstHookAnswer(
  engine: ReturnType<typeof createEngine>,
  seed: number,
): { state: GameState; action: Action } | null {
  const champion = loadChampion();
  let s: GameState = engine.newGame(seed);
  for (let i = 0; i < 20_000; i++) {
    const d = engine.decision(s);
    if (!d) return null;
    if (d.player === TZEENTCH) {
      const action = NPC.chooseAction(engine, s, TZEENTCH);
      if (action) return { state: s, action };
    }
    s = engine.apply(s, chooseNpcAction(engine, s, champion)).state;
  }
  return null;
}

describe('The NPC plays Disciples of Tzeentch (DT8)', () => {
  it("the app's NPC entry points answer with the Tzeentch hook for the built-in list", () => {
    const { engine } = setup();
    const found = firstHookAnswer(engine, 1);
    expect(found).not.toBeNull();
    const { state, action } = found!;
    const champion = loadChampion();
    // The worker's champion (`chooseNpcWithBudget`), the scripts' `chooseNpcAction` and the
    // UI-thread fallback (`packOrFallback`) all take the hook's answer.
    expect(chooseNpcAction(engine, state, champion)).toEqual(action);
    expect(chooseNpcWithBudget(engine, state, champion)).toEqual({ action, nodes: 0 });
    expect(packOrFallback(engine, state, chooseAction)).toEqual(action);
    expect(() => engine.apply(state, action)).not.toThrow();
  });

  it('answers nothing for the other army', () => {
    const { engine } = setup();
    const s = editable(startGame(engine, 2));
    s.active = 1;
    expect(NPC.chooseAction(engine, s, 1)).toBeNull();
  });

  it('Eldritch Illusions masks the Fatemaster, which carries Bound Retinue, and nothing else (I573)', () => {
    const { scenario, engine } = setup();
    const s = startGame(engine, 1);
    expect(npcIllusionPicks(scenario, s, [TZAANGORS, FATEMASTER, ACOLYTES])).toEqual([FATEMASTER]);
    expect(npcIllusionPicks(scenario, s, [TZAANGORS, ACOLYTES])).toEqual([]);
  });

  it('Bound Retinue brings the Fatemaster back with the masked unit worth the most points, if still masked (I573)', () => {
    const { engine, fresh, ctxOf, mask } = setup();
    const s = fresh([FATEMASTER, SPAWN, ACOLYTES, DRYADS], 'movement');
    mask(s, [FATEMASTER, SPAWN, ACOLYTES]);
    const ctx = ctxOf(s);
    EXT.startOfPhase!(ctx, TZEENTCH);
    s.rng = ctx.rng.state;
    expect(top(s)).toMatchObject({ t: 'packChoice', key: 'bound-retinue' });
    // The Kairic Acolytes (90 points) over the Chaos Spawn (60).
    expect(NPC.chooseAction(engine, s, TZEENTCH)).toEqual({
      t: 'choose',
      value: `${FATEMASTER}>${ACOLYTES}`,
    });
    // A unit no longer masked since the question was asked is not picked.
    const st = s.players[0].ext![TZEENTCH_PACK_ID] as TzeentchState;
    st.masked = st.masked!.filter((id) => id !== ACOLYTES);
    expect(NPC.chooseAction(engine, s, TZEENTCH)).toEqual({
      t: 'choose',
      value: `${FATEMASTER}>${SPAWN}`,
    });
    expect(() => engine.apply(s, { t: 'choose', value: `${FATEMASTER}>${SPAWN}` })).not.toThrow();
  });

  it('Destined to Serve: just enough fate points to keep the unit from being destroyed (I571)', () => {
    const { scenario, fresh } = setup();
    const s = fresh([LORD, TZAANGORS]);
    const tzaangors = s.units[TZAANGORS]!;
    const lord = s.units[LORD]!;
    const left = (id: UnitId) =>
      s.units[id]!.models.filter((m) => m.alive).length * profileOf(scenario, s.units[id]!).health -
      s.units[id]!.damage;
    const t = left(TZAANGORS);
    // Damage it survives: nothing spent.
    expect(npcServeSpend(scenario, tzaangors, t - 1, 6)).toBe(0);
    // Damage that would destroy it: one more than the health it lacks.
    expect(npcServeSpend(scenario, tzaangors, t, 6)).toBe(1);
    expect(npcServeSpend(scenario, tzaangors, t + 2, 6)).toBe(3);
    // Not more than it has, and at most 3 for a unit that is not a Hero.
    expect(npcServeSpend(scenario, tzaangors, t + 2, 2)).toBe(0);
    expect(npcServeSpend(scenario, tzaangors, t + 3, 6)).toBe(0);
    // A Hero is worth more.
    const l = left(LORD);
    expect(npcServeSpend(scenario, lord, l + 3, 6)).toBe(4);
  });

  it('Destined Arcana: buys the casting roll down to 6 on the dice, keeping 1 fate point back (I571)', () => {
    const { scenario, fresh } = setup();
    const s = fresh([CURSELING, LORD, DRYADS], 'hero', 2);
    const curseling = s.units[CURSELING]!;
    expect(unitGrants(scenario, s, curseling).castingRollBonus ?? 0).toBe(0);
    // Shield of Fate (7): 1 fate point; Infernal Gateway (6): none.
    expect(npcArcanaSpend(scenario, s, curseling, SHIELD_OF_FATE_ID)).toBe(1);
    expect(npcArcanaSpend(scenario, s, curseling, INFERNAL_GATEWAY_ID)).toBe(0);
    // With 1 fate point, it is kept for Destined to Serve.
    s.players[0].ext![TZEENTCH_PACK_ID] = { fate: 1, deployAsked: true };
    expect(npcArcanaSpend(scenario, s, curseling, SHIELD_OF_FATE_ID)).toBe(0);
    // The Lord of Change's +1 to casting rolls counts.
    s.players[0].ext![TZEENTCH_PACK_ID] = { fate: 6, deployAsked: true };
    const bonus = unitGrants(scenario, s, s.units[LORD]!).castingRollBonus ?? 0;
    expect(npcArcanaSpend(scenario, s, s.units[LORD]!, SHIELD_OF_FATE_ID)).toBe(
      Math.max(0, 7 - bonus - 6),
    );
  });

  it('Destined for Battle: buys a charge to the nearest enemy down to 7 on the dice (I571)', () => {
    const { scenario, fresh, placeNear } = setup();
    const s = fresh([TZAANGORS, DRYADS], 'charge', 3);
    // 9" away: a roll of 9 is needed, 2 fate points buy it down to 7.
    placeNear(s, TZAANGORS, DRYADS, 9);
    expect(unitDistance(scenario, s.units[TZAANGORS]!, s.units[DRYADS]!)).toBeGreaterThan(8.5);
    expect(npcBattleSpend(scenario, s, s.units[TZAANGORS]!)).toBe(2);
    // Not with the last fate point kept back.
    s.players[0].ext![TZEENTCH_PACK_ID] = { fate: 2, deployAsked: true };
    expect(npcBattleSpend(scenario, s, s.units[TZAANGORS]!)).toBe(0);
    // 7" away: 7 on the dice is enough already.
    s.players[0].ext![TZEENTCH_PACK_ID] = { fate: 3, deployAsked: true };
    placeNear(s, TZAANGORS, DRYADS, 7);
    expect(npcBattleSpend(scenario, s, s.units[TZAANGORS]!)).toBe(0);
  });

  it('casts Wyrdflame Haze when a unit was set up this turn and the enemy shoots, not otherwise (I572)', () => {
    const { scenario, engine, fresh } = setup();
    const s = fresh([CURSELING, TZAANGORS, DURTHU]);
    placeUnit(scenario, s, CURSELING, 10, 22);
    placeUnit(scenario, s, TZAANGORS, 18, 22);
    placeUnit(scenario, s, DURTHU, 50, 22);
    const durthu = profileOf(scenario, s.units[DURTHU]!);
    expect((durthu.wizard ?? 0) > 0 || durthu.weapons.some((w) => w.kind === 'ranged')).toBe(true);
    // Nothing set up this turn: the spell would hide nothing.
    expect(NPC.chooseAction(engine, s, TZEENTCH)).toBeNull();
    s.units[TZAANGORS]!.setUpThisTurn = true;
    expect(NPC.chooseAction(engine, s, TZEENTCH)).toEqual({
      t: 'ability',
      unit: CURSELING,
      abilityId: WYRDFLAME_HAZE_ID,
    });
    // Not in the enemy's hero phase.
    s.active = 1;
    s.turnIndex = 1;
    expect(NPC.chooseAction(engine, s, TZEENTCH)).toBeNull();
  });

  it('casts Fold Reality to bring a masked unit back, by the anchor nearest the enemy (I572)', () => {
    const { scenario, engine, fresh, ctxOf, mask } = setup(CHANGE_LIST);
    const s = fresh([CURSELING, TZAANGORS, ACOLYTES, DRYADS]);
    placeUnit(scenario, s, CURSELING, 20, 22);
    placeUnit(scenario, s, TZAANGORS, 10, 40);
    placeUnit(scenario, s, DRYADS, 55, 22);
    mask(s, [ACOLYTES]);
    expect(NPC.chooseAction(engine, s, TZEENTCH)).toEqual({
      t: 'ability',
      unit: CURSELING,
      abilityId: FOLD_REALITY_ID,
    });
    // Nobody masked and nobody to rescue: not cast.
    const none = fresh([CURSELING, TZAANGORS, DRYADS]);
    placeUnit(scenario, none, CURSELING, 20, 22);
    placeUnit(scenario, none, DRYADS, 55, 22);
    expect(NPC.chooseAction(engine, none, TZEENTCH)).toBeNull();
    // Once cast: nobody is masked (none needs rescue), and the Acolytes come back.
    const ctx = ctxOf(s);
    getAbility(FOLD_REALITY_ID)!.resolve!({ ctx, unit: s.units[CURSELING]! });
    s.rng = ctx.rng.state;
    expect(top(s)).toMatchObject({ key: 'fold-reality-mask' });
    expect(NPC.chooseAction(engine, s, TZEENTCH)).toEqual({ t: 'pass' });
    let next = engine.apply(s, { t: 'pass' }).state;
    const set = NPC.chooseAction(engine, next, TZEENTCH);
    // The Curseling stands nearer the enemy than the Argent Shard.
    expect(set).toEqual({ t: 'choose', value: `${ACOLYTES}>${CURSELING}` });
    next = engine.apply(next, set!).state;
    expect(top(next)).toMatchObject({ t: 'place', unit: ACOLYTES });
  });

  it('Smoke and Mirrors swaps a unit in combat with half its health or less for a masked one (I572)', () => {
    const { scenario, engine, fresh, mask, placeNear } = setup();
    const s = fresh([TZAANGORS, ACOLYTES, DRYADS]);
    placeNear(s, TZAANGORS, DRYADS, 1, 20, 22);
    mask(s, [ACOLYTES]);
    expect(inCombat(scenario, s, s.units[TZAANGORS]!)).toBe(true);
    // At full health: no swap.
    expect(NPC.chooseAction(engine, s, TZEENTCH)).toBeNull();
    const models = s.units[TZAANGORS]!.models;
    for (let i = 0; i < Math.ceil(models.length / 2); i++) models[i]!.alive = false;
    const swap = NPC.chooseAction(engine, s, TZEENTCH);
    expect(swap).toEqual({
      t: 'ability',
      unit: TZAANGORS,
      abilityId: SMOKE_AND_MIRRORS_ID,
      target: ACOLYTES,
    });
    let next = engine.apply(s, swap!).state;
    // The hook sets the substitute up itself, wholly within 6" of the unit it replaces.
    const place = NPC.chooseAction(engine, next, TZEENTCH);
    expect(place?.t).toBe('place');
    next = engine.apply(next, place!).state;
    expect(next.units[ACOLYTES]!.status).toBe('battlefield');
    expect(isMasked(next, next.units[TZAANGORS]!)).toBe(true);
    expect(maskedUnits(next, 0).map((u) => u.id)).toEqual([TZAANGORS]);
  });

  it('Smoke and Mirrors: not with no room for the masked unit (it would lapse and be offered again)', () => {
    const { scenario, engine, fresh, mask } = setup();
    const s = fresh([TZAANGORS, ACOLYTES, DRYADS, DURTHU, '1:0']);
    // In a corner, hemmed in by three enemy units.
    placeUnit(scenario, s, TZAANGORS, 3, 3);
    placeUnit(scenario, s, DRYADS, 8, 3);
    placeUnit(scenario, s, DURTHU, 3, 9);
    placeUnit(scenario, s, '1:0', 9, 9);
    mask(s, [ACOLYTES]);
    const models = s.units[TZAANGORS]!.models;
    for (let i = 0; i < Math.ceil(models.length / 2); i++) models[i]!.alive = false;
    expect(inCombat(scenario, s, s.units[TZAANGORS]!)).toBe(true);
    expect(
      engine
        .unitOptions(s, TZAANGORS)
        .some((o) => o.t === 'ability' && o.abilityId === SMOKE_AND_MIRRORS_ID),
    ).toBe(true);
    expect(NPC.chooseAction(engine, s, TZEENTCH)).toBeNull();
  });

  it('Sorcerous Duplication: a second Argent Shard, set up as near the enemy as it may go (I573)', () => {
    const { scenario, engine, fresh } = setup();
    const s = fresh([TZAANGORS, DRYADS], 'movement');
    placeUnit(scenario, s, TZAANGORS, 10, 40);
    placeUnit(scenario, s, DRYADS, 55, 40);
    const use = NPC.chooseAction(engine, s, TZEENTCH);
    expect(use).toEqual({
      t: 'ability',
      unit: SHARD,
      abilityId: SORCEROUS_DUPLICATION_ID,
      choice: DUPLICATE,
    });
    let next = engine.apply(s, use!).state;
    const place = NPC.chooseAction(engine, next, TZEENTCH);
    expect(place?.t).toBe('place');
    next = engine.apply(next, place!).state;
    const shards = shardsOf(next, 0);
    expect(shards).toHaveLength(2);
    const copy = shards.find((u) => u.id !== SHARD)!;
    const gap = (id: UnitId) => unitDistance(scenario, next.units[id]!, next.units[DRYADS]!);
    expect(gap(copy.id)).toBeLessThanOrEqual(gap(SHARD));
  });

  it('Radiant Transmogrification: the result worth the most near the Sigil (I574)', () => {
    const { scenario, fresh, ctxOf } = setup();
    const s = fresh([CURSELING, TZAANGORS, DRYADS]);
    placeUnit(scenario, s, CURSELING, 20, 22);
    placeUnit(scenario, s, TZAANGORS, 20, 34);
    placeUnit(scenario, s, DRYADS, 55, 22);
    const ctx = ctxOf(s);
    expect(setUpManifestation(ctx, s.units[CURSELING]!, BURNING_SIGIL_WARSCROLL, 18, 0)).toBe(true);
    s.stack.pop();
    const sigil = s.units[manifestationUnitId(0, BURNING_SIGIL_WARSCROLL)]!;
    // Placed by the search; put it between the Tzaangors and the Curseling, away from the enemy.
    placeUnit(scenario, s, sigil.id, 26, 28);
    // No enemy near: a 4 (run and charge) beats a 3 (mortal damage to no one).
    expect(npcSigilPick(scenario, s, sigil, [3, 4])).toBe(4);
    // An enemy unit near: 2 or 3 (D3 mortal damage to it).
    placeUnit(scenario, s, DRYADS, 32, 28);
    expect(npcSigilPick(scenario, s, sigil, [3, 4])).toBe(3);
  });
});
