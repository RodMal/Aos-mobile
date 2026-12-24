import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from '../../data/lists.js';
import {
  getAbility,
  registerAbility,
  rollReactionOptions,
  spellFocus,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { allocatePending, flushMortalDamage } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { destroyUnit, inflictMortalDamage } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { formPlacement } from '../../engine/query.js';
import { relocateViolations } from '../../engine/relocate.js';
import { destroyAmbushUnits } from '../../engine/reserve.js';
import { RngCursor } from '../../engine/rng.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type {
  Frame,
  GameEvent,
  PackChoiceFrame,
  Placement,
  ReactionOption,
  StepResult,
  UnitId,
} from '../../engine/types.js';
import {
  ALL_PART_OF_THE_PLAN_ID,
  DESTINED_ARCANA_ID,
  DESTINED_FOR_BATTLE_ID,
  DESTINED_TO_SERVE_ID,
  DISCIPLES_OF_TZEENTCH_EXTENSION as EXT,
  DUPLICATE,
  ELDRITCH_ILLUSIONS_ID,
  MAGICAL_FOCUS_ID,
  MAX_FATE,
  RELOCATE,
  SILVER_SIMULACRUM_ID,
  SMOKE_AND_MIRRORS_ID,
  SORCEROUS_DUPLICATION_ID,
  TZEENTCH_PACK_ID,
  fatePoints,
  isMasked,
  maskedUnits,
  shardsOf,
  type TzeentchState,
} from './disciplesOfTzeentch.js';

const LORD = '0:0';
const HORRORS = '0:1';
const FATEMASTER = '0:3';
const TZAANGORS = '0:4';
const ACOLYTES = '0:6';
const SCREAMERS = '0:9';
const SHARD = '0:terrain';
const DRYADS = '1:6';
const DURTHU = '1:2';

const scenario = createScenario([
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
]);
const engine = createEngine(scenario);

/** Player 0's hero phase in round 2 with only `ids` (and both armies' terrain) left. */
function fresh(ids?: UnitId[], fate = 0): GameState {
  const s = editable(startGame(engine, 1));
  if (ids) keepOnly(s, [...ids, SHARD, '1:terrain']);
  s.stack = [];
  s.active = 0;
  s.turnIndex = 0;
  s.round = 2;
  s.phase = 'hero';
  for (const p of s.players) {
    p.cp = 4;
    p.rageDice = 0;
    p.usedOncePerTurn = [];
  }
  st(s).fate = fate;
  return s;
}

/** A stand-in Spell for the Lore of Fate (its spells are DT7): 18" at an enemy unit. */
const TEST_BOLT_ID = 'dt4-test-bolt';
registerAbility({
  id: TEST_BOLT_ID,
  name: 'Test Bolt',
  kind: 'spell',
  castingValue: 6,
  target: { side: 'enemy', range: 18 },
  resolve: () => {},
});
const spellScenario = createScenario([
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
]);
spellScenario.armies[0].spellLore = {
  id: 'dt4-test-lore',
  name: 'Test Lore',
  kind: 'spell',
  abilities: [
    { ...scenario.armies[0].spellLore!.abilities[0]!, id: TEST_BOLT_ID, name: 'Test Bolt' },
  ],
};
const spellEngine = createEngine(spellScenario);

/** Damage points allocated to a unit so far (slain models' Health and its damage). */
const allocated = (s: GameState, id: UnitId): number => {
  const u = s.units[id]!;
  return u.models.filter((m) => !m.alive).length * 2 + u.damage;
};

const st = (s: GameState, player: 0 | 1 = 0): TzeentchState =>
  (s.players[player].ext![TZEENTCH_PACK_ID] ?? {}) as TzeentchState;

const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});

const top = (s: GameState): Frame | undefined => s.stack[s.stack.length - 1];

/** The `place` decision's first legal placement around points near (x, y), else throws. */
function placeSomewhere(s: GameState, around: { x: number; y: number }, radius = 14): StepResult {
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
}

/** Answers the pack question on top with `value` (or a pass). */
const answer = (s: GameState, value?: string): StepResult =>
  engine.apply(s, value === undefined ? { t: 'pass' } : { t: 'choose', value });

describe('Disciples of Tzeentch battle traits and the Argent Shard (DT4)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['disciples-of-tzeentch']!;
    const names = new Map<string, string>();
    for (const t of faction.battleTraits ?? []) names.set(t.id, t.name);
    for (const ws of faction.warscrolls) for (const a of ws.abilities) names.set(a.id, a.name);
    for (const id of [
      ELDRITCH_ILLUSIONS_ID,
      ALL_PART_OF_THE_PLAN_ID,
      SMOKE_AND_MIRRORS_ID,
      SILVER_SIMULACRUM_ID,
      DESTINED_TO_SERVE_ID,
      DESTINED_ARCANA_ID,
      DESTINED_FOR_BATTLE_ID,
      MAGICAL_FOCUS_ID,
      SORCEROUS_DUPLICATION_ID,
    ]) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it('All Part of the Plan: fate points for each of the five events, at most 9', () => {
    const s = fresh();
    expect(fatePoints(s, 0)).toBe(0);
    const earn = (events: GameEvent[]): void => EXT.afterAction!(ctxOf(s, events), 0);
    // Losing the priority roll; winning it gives nothing.
    earn([{ t: 'priority', rolls: [2, 5], winner: 1 }]);
    earn([{ t: 'priority', rolls: [5, 2], winner: 0 }]);
    expect(fatePoints(s, 0)).toBe(1);
    // A friendly Disciples of Tzeentch spell unbound; an enemy one does not count.
    const unbind = (caster: UnitId, unbound: boolean): GameEvent => ({
      t: 'unbind',
      unit: DURTHU,
      caster,
      ability: 'Bolt',
      dice: [3, 3],
      total: 6,
      castTotal: 7,
      unbound,
    });
    earn([unbind(FATEMASTER, true), unbind(FATEMASTER, false), unbind('1:0', true)]);
    expect(fatePoints(s, 0)).toBe(2);
    // A friendly miscast.
    const cast = (miscast: boolean): GameEvent => ({
      t: 'cast',
      unit: LORD,
      ability: 'Bolt',
      dice: miscast ? [1, 1] : [4, 4],
      total: miscast ? 2 : 8,
      targetValue: 7,
      success: !miscast,
      miscast,
    });
    earn([cast(true), cast(false)]);
    expect(fatePoints(s, 0)).toBe(3);
    // An objective the army held at the start of the turn taken by the opponent.
    const objective = s.objectives[0]!.id;
    st(s).objNow = { ...st(s).objNow, [objective]: 0 };
    earn([{ t: 'objective', objective, controller: 1 }]);
    expect(fatePoints(s, 0)).toBe(4);
    // Not one the army did not hold then, and not one it loses to nobody.
    const other = s.objectives[1]!.id;
    earn([
      { t: 'objective', objective: other, controller: 1 },
      { t: 'objective', objective, controller: null },
    ]);
    expect(fatePoints(s, 0)).toBe(4);
    // A friendly Argent Shard demolished; an enemy terrain feature does not count.
    const ctx = ctxOf(s);
    destroyUnit(ctx, s.units[SHARD]!, 'test');
    destroyUnit(ctx, s.units['1:terrain']!, 'test');
    EXT.afterAction!(ctx, 0);
    expect(fatePoints(s, 0)).toBe(5);
    // At most 9.
    st(s).fate = MAX_FATE;
    earn([{ t: 'priority', rolls: [1, 6], winner: 1 }]);
    expect(fatePoints(s, 0)).toBe(MAX_FATE);
    // The opponent's army has no fate points.
    expect(s.players[1].ext?.[TZEENTCH_PACK_ID]).toBeUndefined();
  });

  it('All Part of the Plan: an objective taken at the turn change counts against the turn before', () => {
    const s = fresh();
    const objective = s.objectives[0]!.id;
    // Held at the start of the turn that is ending, lost at its end (before the new turn starts).
    st(s).objNow = { [objective]: null };
    st(s).objPrev = { [objective]: 0 };
    EXT.afterAction!(
      ctxOf(s, [
        { t: 'objective', objective, controller: 1 },
        { t: 'turnStart', player: 1, round: 2 },
      ]),
      0,
    );
    expect(fatePoints(s, 0)).toBe(1);
    // The start-of-turn snapshot moves the controllers on.
    s.objectives[0]!.controller = 1;
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(st(s).objPrev).toEqual(expect.objectContaining({ [objective]: null }));
    expect(st(s).objNow?.[objective]).toBe(1);
  });

  it('Eldritch Illusions: up to 3 non-Monster units masked once the armies are set up', () => {
    let s = engine.newGame(1);
    let illusions: PackChoiceFrame | undefined;
    for (let i = 0; i < 10 && !illusions; i++) {
      const frame = top(s);
      if (frame?.t === 'packChoice' && frame.key === 'eldritch-illusions') illusions = frame;
      else s = engine.apply(s, engine.defaultAction(s)).state;
    }
    expect(illusions).toBeDefined();
    expect(s.round).toBe(1);
    const options = illusions!.options.map((o) => o.id);
    expect(options).toContain(TZAANGORS);
    // No Monster, no faction terrain.
    expect(options).not.toContain(LORD);
    expect(options).not.toContain(SHARD);
    expect(illusions!.max).toBe(3);
    expect(illusions!.defaults).toEqual([]);
    expect(() => answer(s, [TZAANGORS, ACOLYTES, HORRORS, SCREAMERS].join(','))).toThrow();
    const r = answer(s, [TZAANGORS, ACOLYTES].join(','));
    s = r.state;
    expect(s.units[TZAANGORS]!.status).toBe('reserve');
    expect(isMasked(s, s.units[TZAANGORS]!)).toBe(true);
    // The Chaos Spawn (0:2) was masked first, by A Twisted Fate (DT6, I523).
    expect(maskedUnits(s, 0).map((u) => u.id)).toEqual(['0:2', TZAANGORS, ACOLYTES]);
    // Asked once only.
    expect(st(s).deployAsked).toBe(true);
  });

  it('Eldritch Illusions: masked units are not destroyed in round 4, but at the end of round 5', () => {
    const s = fresh();
    const ctx = ctxOf(s);
    EXT.onChoice!(ctx, illusionsFrame(), [TZAANGORS]);
    // An ordinary ambusher is destroyed at the start of round 4; the masked unit is not.
    const acolytes = s.units[ACOLYTES]!;
    acolytes.status = 'reserve';
    acolytes.inAmbush = true;
    s.round = 4;
    destroyAmbushUnits(ctx);
    expect(acolytes.status).toBe('destroyed');
    expect(s.units[TZAANGORS]!.status).toBe('reserve');
    // End of round 4: nothing; end of round 5: destroyed.
    EXT.endOfRound!(ctx, 0);
    expect(s.units[TZAANGORS]!.status).toBe('reserve');
    s.round = 5;
    EXT.endOfRound!(ctx, 0);
    expect(s.units[TZAANGORS]!.status).toBe('destroyed');
    expect(maskedUnits(s, 0)).toEqual([]);
  });

  it('Eldritch Illusions: the end-of-round hook runs when the battle round ends', () => {
    const s = fresh();
    EXT.onChoice!(ctxOf(s), illusionsFrame(), [TZAANGORS]);
    s.round = 5;
    s.turnIndex = 1;
    s.active = 1;
    s.phase = 'end';
    let after = s;
    for (let i = 0; i < 10 && after.round === 5; i++) {
      if (!engine.decision(after)) break;
      after = engine.apply(after, engine.defaultAction(after)).state;
    }
    expect(after.units[TZAANGORS]!.status).toBe('destroyed');
  });

  it('Smoke and Mirrors: the substitute is set up within 6" and the target is masked', () => {
    const s = fresh([TZAANGORS, ACOLYTES, LORD, DRYADS]);
    placeUnit(scenario, s, TZAANGORS, 20, 22);
    placeUnit(scenario, s, DRYADS, 55, 22);
    EXT.onChoice!(ctxOf(s), illusionsFrame(), [ACOLYTES]);
    // The option is on the target, with the masked units as substitutes; not on a Monster.
    const options = engine.unitOptions(s, TZAANGORS);
    const smoke = options.find((o) => o.t === 'ability' && o.abilityId === SMOKE_AND_MIRRORS_ID);
    expect(smoke).toMatchObject({ targets: [ACOLYTES] });
    expect(
      engine
        .unitOptions(s, LORD)
        .some((o) => o.t === 'ability' && o.abilityId === SMOKE_AND_MIRRORS_ID),
    ).toBe(false);
    const used = engine.apply(s, {
      t: 'ability',
      unit: TZAANGORS,
      abilityId: SMOKE_AND_MIRRORS_ID,
      target: ACOLYTES,
    }).state;
    expect(top(used)).toMatchObject({ t: 'place', unit: ACOLYTES, reason: 'relocate' });
    // Too far from the target: refused.
    expect(() => placeSomewhere(editable(used), { x: 40, y: 40 }, 0)).toThrow();
    const placed = placeSomewhere(used, { x: 20, y: 22 }).state;
    expect(placed.units[ACOLYTES]!.status).toBe('battlefield');
    expect(isMasked(placed, placed.units[TZAANGORS]!)).toBe(true);
    expect(isMasked(placed, placed.units[ACOLYTES]!)).toBe(false);
    for (const m of placed.units[ACOLYTES]!.models) expect(m.alive).toBe(true);
    // Once per turn.
    expect(
      engine
        .unitOptions(placed, ACOLYTES)
        .some((o) => o.t === 'ability' && o.abilityId === SMOKE_AND_MIRRORS_ID),
    ).toBe(false);
    // The substitute cannot be the target in the next turn (it was set up by this ability).
    const next = editable(placed);
    next.turnIndex = 1;
    next.active = 1;
    next.players[0].usedOncePerTurn = [];
    const offers = EXT.endOfPhaseOptions!(scenario, next, 0);
    expect(offers.map((o) => o.unit)).not.toContain(ACOLYTES);
  });

  it('Smoke and Mirrors: in the enemy hero phase, offered when the phase ends', () => {
    const s = fresh([TZAANGORS, ACOLYTES, DRYADS]);
    EXT.onChoice!(ctxOf(s), illusionsFrame(), [ACOLYTES]);
    s.active = 1;
    s.turnIndex = 1;
    const offers: ReactionOption[] = EXT.endOfPhaseOptions!(scenario, s, 0);
    expect(offers).toEqual([
      expect.objectContaining({
        ability: 'pack',
        abilityId: SMOKE_AND_MIRRORS_ID,
        unit: TZAANGORS,
        targets: [ACOLYTES],
      }),
    ]);
    // Not in the movement phase, and not with nobody masked.
    s.phase = 'movement';
    expect(EXT.endOfPhaseOptions!(scenario, s, 0)).toEqual([]);
  });

  it('Smoke and Mirrors: the reaction window left open no longer offers the masked unit', () => {
    let s = fresh([TZAANGORS, ACOLYTES, DRYADS]);
    placeUnit(scenario, s, TZAANGORS, 20, 22);
    placeUnit(scenario, s, DRYADS, 55, 22);
    EXT.onChoice!(ctxOf(s), illusionsFrame(), [ACOLYTES]);
    s.active = 1;
    s.turnIndex = 1;
    s.units[TZAANGORS]!.models[0]!.alive = false; // it could Rally
    s = engine.apply(s, { t: 'pass' }).state;
    const offered = () => {
      const frame = s.stack[s.stack.length - 1];
      return frame?.t === 'reaction' ? frame.options.map((o) => `${o.command ?? ''}${o.unit}`) : [];
    };
    expect(offered()).toContain(`rally${TZAANGORS}`);
    s = engine.apply(s, {
      t: 'ability',
      unit: TZAANGORS,
      abilityId: SMOKE_AND_MIRRORS_ID,
      target: ACOLYTES,
    }).state;
    s = placeSomewhere(s, { x: 20, y: 22 }).state;
    expect(isMasked(s, s.units[TZAANGORS]!)).toBe(true);
    expect(offered()).not.toContain(`rally${TZAANGORS}`);
  });

  it('Smoke and Mirrors: with no room for the substitute, nothing happens and it is not used', () => {
    const s = fresh([TZAANGORS, ACOLYTES]);
    EXT.onChoice!(ctxOf(s), illusionsFrame(), [ACOLYTES]);
    const used = engine.apply(s, {
      t: 'ability',
      unit: TZAANGORS,
      abilityId: SMOKE_AND_MIRRORS_ID,
      target: ACOLYTES,
    }).state;
    const skipped = engine.apply(used, { t: 'pass' }).state;
    expect(isMasked(skipped, skipped.units[ACOLYTES]!)).toBe(true);
    expect(skipped.units[TZAANGORS]!.status).toBe('battlefield');
    expect(skipped.players[0].usedOncePerTurn).not.toContain(SMOKE_AND_MIRRORS_ID);
  });

  it('Destined to Serve: fate points spent take damage points out before allocation', () => {
    const s = fresh([TZAANGORS, DRYADS], 3);
    const ctx = ctxOf(s);
    const frame: Extract<Frame, { t: 'allocate' }> = {
      t: 'allocate',
      attacker: DRYADS,
      mode: 'fight',
      pending: [{ target: TZAANGORS, amount: 4 }],
    };
    allocatePending(ctx, frame);
    const q = top(s) as PackChoiceFrame;
    expect(q).toMatchObject({ t: 'packChoice', key: 'destined-to-serve', defaults: ['0'] });
    // 0 to 3: no more than the fate points.
    expect(q.options.map((o) => o.id)).toEqual(['0', '1', '2', '3']);
    expect(s.units[TZAANGORS]!.damage).toBe(0);
    const r = answer(s, '3');
    // 4 - 3 = 1 damage point allocated.
    expect(allocated(r.state, TZAANGORS)).toBe(1);
    expect(fatePoints(r.state, 0)).toBe(0);
    expect(r.state.stack).toEqual([]);
    // Spending none: all 4 are allocated.
    const s2 = fresh([TZAANGORS, DRYADS], 3);
    allocatePending(ctxOf(s2), { ...frame, pending: [{ target: TZAANGORS, amount: 4 }] });
    const r2 = answer(s2, '0');
    expect(allocated(r2.state, TZAANGORS)).toBe(4);
    expect(fatePoints(r2.state, 0)).toBe(3);
  });

  it('Destined to Serve: mortal damage waits for the question; not asked with no fate points', () => {
    const s = fresh([TZAANGORS, DRYADS], 2);
    const ctx = ctxOf(s);
    inflictMortalDamage(ctx, s.units[TZAANGORS]!, 3, 'test');
    expect(s.pendingMortal).toHaveLength(1);
    expect(allocated(s, TZAANGORS)).toBe(0);
    flushMortalDamage(ctx);
    expect(top(s)).toMatchObject({ t: 'packChoice', key: 'destined-to-serve' });
    const r = answer(s, '2');
    expect(allocated(r.state, TZAANGORS)).toBe(1);
    // No fate points: allocated at once. Faction terrain and enemy units are never asked about.
    const s2 = fresh([TZAANGORS, DRYADS], 0);
    inflictMortalDamage(ctxOf(s2), s2.units[TZAANGORS]!, 2, 'test');
    expect(s2.pendingMortal ?? []).toEqual([]);
    expect(allocated(s2, TZAANGORS)).toBe(2);
    const s3 = fresh([TZAANGORS, DRYADS], 2);
    const events: GameEvent[] = [];
    inflictMortalDamage(ctxOf(s3, events), s3.units[SHARD]!, 1, 'test', { noWard: true });
    inflictMortalDamage(ctxOf(s3, events), s3.units[DRYADS]!, 1, 'test', { noWard: true });
    expect(s3.pendingMortal ?? []).toEqual([]);
    expect(events.filter((e) => e.t === 'damage' && e.amount === 1)).toHaveLength(2);
  });

  it('Destined Arcana: fate points spent add to the casting roll', () => {
    const s = fresh([FATEMASTER, DRYADS], 3);
    placeUnit(spellScenario, s, FATEMASTER, 20, 22);
    placeUnit(spellScenario, s, DRYADS, 34, 22);
    const caster = s.units[FATEMASTER]!;
    const offers = rollReactionOptions(spellScenario, s, caster, 'cast');
    expect(offers.map((o) => o.abilityId)).toEqual(
      [1, 2, 3].map((n) => `${DESTINED_ARCANA_ID}#${n}`),
    );
    expect(rollReactionOptions(spellScenario, s, caster, 'chant')).toEqual([]);
    // Taken once: not offered again for the same spell.
    expect(
      rollReactionOptions(spellScenario, s, caster, 'cast', [
        { abilityId: `${DESTINED_ARCANA_ID}#2` },
      ]),
    ).toEqual([]);
    // Not for an enemy caster, and not with no fate points.
    expect(rollReactionOptions(spellScenario, s, s.units[DRYADS]!, 'cast')).toEqual([]);
    st(s).fate = 0;
    expect(rollReactionOptions(spellScenario, s, caster, 'cast')).toEqual([]);
    st(s).fate = 3;
    // Through the engine: the declared spell offers it, and the bonus goes on the casting roll.
    const declared = spellEngine.apply(s, {
      t: 'ability',
      unit: FATEMASTER,
      abilityId: TEST_BOLT_ID,
      target: DRYADS,
    }).state;
    const reaction = top(declared);
    expect(reaction).toMatchObject({ t: 'reaction', player: 0 });
    const r = spellEngine.apply(declared, {
      t: 'ability',
      unit: FATEMASTER,
      abilityId: `${DESTINED_ARCANA_ID}#2`,
    });
    const castEvent = r.events.find((e) => e.t === 'cast');
    expect(castEvent).toBeDefined();
    if (castEvent?.t === 'cast') {
      expect(castEvent.total).toBe(castEvent.dice[0] + castEvent.dice[1] + 2);
    }
    expect(fatePoints(r.state, 0)).toBe(1);
  });

  it('Destined for Battle: fate points spent add to the charge roll, in your own turn', () => {
    const s = fresh([TZAANGORS, DRYADS], 2);
    s.phase = 'charge';
    placeUnit(scenario, s, TZAANGORS, 20, 22);
    placeUnit(scenario, s, DRYADS, 40, 22);
    expect(engine.unitOptions(s, TZAANGORS).some((o) => o.t === 'charge')).toBe(true);
    const declared = engine.apply(s, { t: 'charge', unit: TZAANGORS }).state;
    const reaction = top(declared);
    expect(reaction).toMatchObject({ t: 'reaction', player: 0, trigger: `ownCharge:${TZAANGORS}` });
    if (reaction?.t !== 'reaction') return;
    expect(reaction.options.map((o) => o.abilityId)).toEqual([
      `${DESTINED_FOR_BATTLE_ID}#1`,
      `${DESTINED_FOR_BATTLE_ID}#2`,
    ]);
    const r = applyUntil(
      engine,
      declared,
      { t: 'ability', unit: TZAANGORS, abilityId: `${DESTINED_FOR_BATTLE_ID}#2` },
      (res) => res.events.some((e) => e.t === 'chargeRoll' && e.success),
    );
    expect(fatePoints(r.state, 0)).toBe(0);
    const roll = r.events.find((e) => e.t === 'chargeRoll');
    const move = top(r.state);
    expect(move).toMatchObject({ t: 'place', reason: 'charge', unit: TZAANGORS });
    if (roll?.t === 'chargeRoll' && move?.t === 'place') {
      expect(move.allowance).toBe(roll.dice[0] + roll.dice[1] + 2);
    }
    // Passing rolls the charge with no bonus and spends nothing.
    const passed = engine.apply(declared, { t: 'pass' });
    expect(fatePoints(passed.state, 0)).toBe(2);
    expect(passed.events.some((e) => e.t === 'chargeRoll')).toBe(true);
    // Not in the opponent's turn, and not with no fate points.
    const enemyTurn = editable(s);
    enemyTurn.active = 1;
    expect(EXT.ownChargeOptions!(scenario, enemyTurn, enemyTurn.units[TZAANGORS]!)).toEqual([]);
    st(s).fate = 0;
    expect(EXT.ownChargeOptions!(scenario, s, s.units[TZAANGORS]!)).toEqual([]);
    expect(unitGrants(scenario, r.state, r.state.units[TZAANGORS]!).chargeRollModifier).toBe(2);
  });

  it('Silver Simulacrum: a second Argent Shard in your territory, away from objectives and terrain', () => {
    let s = engine.newGame(1);
    let simulacrum: PackChoiceFrame | undefined;
    for (let i = 0; i < 10 && !simulacrum; i++) {
      const frame = top(s);
      if (frame?.t === 'packChoice' && frame.key === 'silver-simulacrum') simulacrum = frame;
      else s = engine.apply(s, engine.defaultAction(s)).state;
    }
    expect(simulacrum?.defaults).toEqual(['no']);
    s = answer(s, 'yes').state;
    const frame = top(s);
    expect(frame).toMatchObject({ t: 'place', reason: 'relocate' });
    if (frame?.t !== 'place') return;
    const shard = s.units[frame.unit]!;
    expect(shard.profileId).toBe(s.units[SHARD]!.profileId);
    // Outside friendly territory: refused.
    const outside = formPlacement(scenario, shard, { x: 50, y: 22 }, 0);
    expect(
      relocateViolations(scenario, s, shard, outside, frame.relocate!).some(
        (v) => v.code === 'OUTSIDE_TERRITORY',
      ),
    ).toBe(true);
    // Too close to the first Shard: refused.
    const first = s.units[SHARD]!.models[0]!;
    const near = formPlacement(scenario, shard, { x: first.x, y: first.y + 2 }, 0);
    expect(relocateViolations(scenario, s, shard, near, frame.relocate!).length).toBeGreaterThan(0);
    // The map is crowded: a corner of the territory is clear.
    s = placeSomewhere(s, { x: 5, y: 4 }, 3).state;
    expect(shardsOf(s, 0)).toHaveLength(2);
    expect(s.players[0].usedOncePerBattle).toContain(SILVER_SIMULACRUM_ID);
  });

  it('Magical Focus: the next Disciples of Tzeentch spell this phase may be measured from the Shard', () => {
    const s = fresh([FATEMASTER, DRYADS]);
    placeUnit(spellScenario, s, FATEMASTER, 4, 40);
    placeUnit(spellScenario, s, DRYADS, 50, 6);
    const shardModel = s.units[SHARD]!.models[0]!;
    shardModel.x = 36;
    shardModel.y = 8;
    const targetsOf = (state: GameState): string[] =>
      magicOptionsForUnit(spellScenario, state, state.units[FATEMASTER]!).flatMap((o) =>
        o.t === 'ability' && o.abilityId === TEST_BOLT_ID ? o.targets : [],
      );
    expect(targetsOf(s)).toEqual([]);
    const opt = spellEngine
      .unitOptions(s, SHARD)
      .find((o) => o.t === 'ability' && o.abilityId === MAGICAL_FOCUS_ID);
    expect(opt).toBeDefined();
    const focused = spellEngine.apply(s, {
      t: 'ability',
      unit: SHARD,
      abilityId: MAGICAL_FOCUS_ID,
    }).state;
    expect(spellFocus(spellScenario, focused, focused.units[FATEMASTER]!)?.id).toBe(SHARD);
    expect(targetsOf(focused)).toEqual([DRYADS]);
    // Once per turn; an enemy unit never uses it.
    expect(
      spellEngine
        .unitOptions(focused, SHARD)
        .some((o) => o.t === 'ability' && o.abilityId === MAGICAL_FOCUS_ID),
    ).toBe(false);
    expect(spellFocus(spellScenario, focused, focused.units[DRYADS]!)).toBeNull();
    // The next spell uses it up.
    const cast = spellEngine.apply(focused, {
      t: 'ability',
      unit: FATEMASTER,
      abilityId: TEST_BOLT_ID,
      target: DRYADS,
    });
    expect(cast.events.some((e) => e.t === 'note' && e.text.includes('Magical Focus'))).toBe(true);
    expect(spellFocus(spellScenario, cast.state, cast.state.units[FATEMASTER]!)).toBeNull();
  });

  it('Sorcerous Duplication: another Shard within 12", or the Shard set up again', () => {
    const s = fresh([TZAANGORS, DRYADS]);
    s.phase = 'movement';
    placeUnit(scenario, s, DRYADS, 55, 40);
    const shard = s.units[SHARD]!;
    const choices = engine
      .unitOptions(s, SHARD)
      .filter((o) => o.t === 'ability' && o.abilityId === SORCEROUS_DUPLICATION_ID)
      .map((o) => (o.t === 'ability' ? o.choice : undefined));
    expect(choices).toEqual([DUPLICATE, RELOCATE]);
    // Another Shard, wholly within 12" of this one.
    const copying = engine.apply(s, {
      t: 'ability',
      unit: SHARD,
      abilityId: SORCEROUS_DUPLICATION_ID,
      choice: DUPLICATE,
    }).state;
    const frame = top(copying);
    expect(frame).toMatchObject({ t: 'place', reason: 'relocate', minEnemyGap: 9 });
    if (frame?.t !== 'place') return;
    const copy = copying.units[frame.unit]!;
    const far = formPlacement(scenario, copy, { x: shard.models[0]!.x + 20, y: 22 }, 0);
    expect(
      relocateViolations(scenario, copying, copy, far, frame.relocate!).some(
        (v) => v.code === 'TOO_FAR',
      ),
    ).toBe(true);
    const copied = placeSomewhere(copying, { x: shard.models[0]!.x, y: shard.models[0]!.y }).state;
    expect(shardsOf(copied, 0)).toHaveLength(2);
    // Once per turn; with 2 Shards only setting one up again is offered (next turn).
    const later = editable(copied);
    later.players[0].usedOncePerTurn = [];
    const after = engine
      .unitOptions(later, SHARD)
      .filter((o) => o.t === 'ability' && o.abilityId === SORCEROUS_DUPLICATION_ID)
      .map((o) => (o.t === 'ability' ? o.choice : undefined));
    expect(after).toEqual([RELOCATE]);
    // Set up again elsewhere.
    const moving = engine.apply(later, {
      t: 'ability',
      unit: SHARD,
      abilityId: SORCEROUS_DUPLICATION_ID,
      choice: RELOCATE,
    }).state;
    const moved = placeSomewhere(moving, { x: 10, y: 40 }, 20).state;
    expect(moved.units[SHARD]!.models[0]!.x).not.toBe(later.units[SHARD]!.models[0]!.x);
    expect(moved.players[0].usedOncePerTurn).toContain(SORCEROUS_DUPLICATION_ID);
  });

  it('Sorcerous Duplication: in the enemy movement phase, offered when the phase ends', () => {
    const s = fresh([TZAANGORS, DRYADS]);
    s.phase = 'movement';
    s.active = 1;
    s.turnIndex = 1;
    const offers = EXT.endOfMovementOptions!(scenario, s, 0);
    expect(offers.map((o) => o.abilityId)).toEqual([
      `${SORCEROUS_DUPLICATION_ID}#${DUPLICATE}`,
      `${SORCEROUS_DUPLICATION_ID}#${RELOCATE}`,
    ]);
    // A new Shard with no room is taken away again, and the ability is not used.
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: SHARD,
      abilityId: `${SORCEROUS_DUPLICATION_ID}#${DUPLICATE}`,
    });
    const frame = s.stack.pop();
    expect(frame?.t).toBe('place');
    EXT.afterAction!(ctx, 0);
    expect(shardsOf(s, 0)).toHaveLength(1);
    expect(s.units['0:shard2']).toBeUndefined();
    expect(s.players[0].usedOncePerTurn).not.toContain(SORCEROUS_DUPLICATION_ID);
  });
});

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
