/**
 * Seraphon activated abilities (task M4h): Scry the Stars, Coatl Familiar and Armour Cruncher.
 * One block per ability; printed text in data/factions/seraphon.json, readings in
 * docs/RULES-DECISIONS.md I104 and I105.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { attackModifiers } from '../rules/core/modifiers.js';
import { clearExpiredEffects, effectiveWard } from './abilities/effects.js';
import { ARMOUR_CRUNCHER_ID, COATL_FAMILIAR_ID, SCRY_THE_STARS_ID } from './abilities/seraphon.js';
import { supremeCastBonus } from '../rules/factions/kroak.js';
import { ARMOUR_CRUNCHER_ROLL_ID, castReactionOptions } from './seraphonActive.js';
import { createEngine, createScenario, type GameState } from './index.js';
import { profileOf } from './query.js';
import type { Action, GameEvent, UnitId } from './types.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  skipWindows,
  startGame,
} from './test-helpers.js';

/** Comet's Call, from the army's Lore of Celestial Manipulation. */
const COMETS_CALL_ID = '78d-5a7e-a6c9-7674';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const KROAK = '0:0';
const ASTROLITH = '0:4';
const WARRIORS = '0:5';
const STARSEER = '0:6';
const BASTILADON = '0:7';
const HUNTERS = '0:8';
const BELTHANOS = '1:1';
const DRYADS = '1:6';

type Phase = GameState['phase'];

function arena(at: Record<string, [number, number, number?]>, phase: Phase): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y, facing]] of Object.entries(at)) placeUnit(scenario, s, id, x, y, facing);
  s.active = 0;
  s.phase = phase;
  s.stack = [];
  s.players[0].cp = 0;
  s.players[1].cp = 0;
  s.players[0].rageDice = 0;
  s.players[1].rageDice = 0;
  return s;
}

const option = (s: GameState, id: UnitId, abilityId: string) =>
  engine.unitOptions(s, id).find((o) => o.t === 'ability' && o.abilityId === abilityId);
const rolls = (events: GameEvent[], label: string): number[] =>
  events.flatMap((e) => (e.t === 'roll' && e.label === label ? e.dice : []));
const use = (unit: UnitId, abilityId: string, extra: Partial<Action> = {}): Action =>
  ({ t: 'ability', unit, abilityId, ...extra }) as Action;
const effectsOf = (s: GameState, id: string, target?: UnitId) =>
  (s.effects ?? []).filter((e) => e.id === id && (!target || e.targetUnit === target));

/** Two units standing in combat, the first facing the second. */
const duel = (a: string, b: string, extra: Record<string, [number, number, number?]> = {}) =>
  arena({ [a]: [30, 30, 90], [b]: [34, 30, 270], ...extra }, 'combat');

describe("the defender's start-of-combat window is worked out when it comes up (Core 13.1)", () => {
  it("offers Armour Cruncher to a defender who gained a target from the active player's ability", () => {
    // Player 1 (Sylvaneth) is active: Belthanos has Rhythm of the Chase against the Warriors.
    // The Bastiladon (defender) starts out of combat, so Armour Cruncher has no target yet.
    const base = arena(
      {
        [BELTHANOS]: [30, 30, 90],
        [WARRIORS]: [34, 30, 270],
        [BASTILADON]: [30, 52, 90],
      },
      'combat',
    );
    base.active = 1;
    const s = enterCombat(engine, base);
    expect(engine.decision(s)).toMatchObject({ kind: 'reaction', player: 1 });
    // Belthanos is set up elsewhere by his ability (modelled by moving him) next to the Bastiladon.
    const moved = editable(s);
    placeUnit(scenario, moved, BELTHANOS, 30, 46, 90);
    const defender = engine.apply(moved, { t: 'pass' }).state;
    const d = engine.decision(defender);
    if (d?.kind !== 'reaction') throw new Error('the defender was not asked');
    expect(d).toMatchObject({ player: 0, trigger: 'start:combat' });
    expect(d.options).toMatchObject([
      { ability: 'armourCruncherRoll', unit: BASTILADON, targets: [BELTHANOS] },
    ]);
  });
});

describe('Armour Cruncher (f6fe-3e8d-dd90-00b8)', () => {
  const field = () => {
    const s = duel(BASTILADON, DRYADS);
    s.players[0].rageDice = 3;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    return enterCombat(engine, s);
  };
  const offered = (s: GameState): string[] => {
    const d = engine.decision(s);
    return d?.kind === 'reaction' && d.trigger === 'start:combat'
      ? d.options.flatMap((o) =>
          o.unit === BASTILADON && o.ability?.startsWith('armourCruncher') ? [o.ability] : [],
        )
      : [];
  };
  const cruncher = () => use(BASTILADON, ARMOUR_CRUNCHER_ID, { target: DRYADS });
  const rolled = () => use(BASTILADON, ARMOUR_CRUNCHER_ROLL_ID, { target: DRYADS });

  it('is offered in the start-of-combat window: spending a rage dice (with one) or rolling a dice (always)', () => {
    const s = field();
    expect(engine.decision(s)).toMatchObject({
      kind: 'reaction',
      trigger: 'start:combat',
      player: 0,
    });
    expect(offered(s)).toEqual(['armourCruncher', 'armourCruncherRoll']);
    const none = duel(BASTILADON, DRYADS);
    none.players[0].rageDice = 0;
    expect(offered(enterCombat(engine, none))).toEqual(['armourCruncherRoll']);
  });

  it('is not offered while a fighter is picked, nor once any unit has fought (Core 13.1)', () => {
    const picking = skipWindows(engine, field());
    expect(engine.decision(picking)).toMatchObject({ kind: 'fightPick' });
    expect(option(picking, BASTILADON, ARMOUR_CRUNCHER_ID)).toBeUndefined();
    expect(option(picking, BASTILADON, ARMOUR_CRUNCHER_ROLL_ID)).toBeUndefined();
    expect(() => engine.apply(picking, cruncher())).toThrow();
    expect(() => engine.apply(picking, rolled())).toThrow();
    const fought = engine.apply(picking, { t: 'fight', unit: BASTILADON }).state;
    expect(() => engine.apply(fought, rolled())).toThrow();
  });

  it('is once per unit per turn: after one use neither option is offered again', () => {
    const r = engine.apply(field(), rolled());
    expect(offered(r.state)).toEqual([]);
    expect(() => engine.apply(r.state, cruncher())).toThrow();
    expect(() => engine.apply(r.state, rolled())).toThrow();
  });

  it('spending a rage dice always applies the effect, and raises a lower fury level by 1', () => {
    const s = field();
    const r = engine.apply(s, cruncher());
    expect(r.state.players[0].rageDice).toBe(2);
    expect(r.state.players[1].furyLevel).toBe(2);
    expect(rolls(r.events, 'Armour Cruncher')).toEqual([]);
    expect(effectsOf(r.state, ARMOUR_CRUNCHER_ID, DRYADS)).toHaveLength(1);
    // Not lower: the effect still applies, the fury level stays.
    const even = field();
    even.players[1].furyLevel = 3;
    const e = engine.apply(even, cruncher());
    expect(e.state.players[1].furyLevel).toBe(3);
    expect(e.state.players[0].rageDice).toBe(2);
    expect(effectsOf(e.state, ARMOUR_CRUNCHER_ID, DRYADS)).toHaveLength(1);
  });

  it('does not raise the fury level above 7', () => {
    const s = field();
    s.players[0].furyLevel = 7;
    s.players[1].furyLevel = 6;
    expect(engine.apply(s, cruncher()).state.players[1].furyLevel).toBe(7);
    s.players[1].furyLevel = 7;
    expect(engine.apply(s, cruncher()).state.players[1].furyLevel).toBe(7);
  });

  it('not spending rolls a dice: the Save or more applies the effect, less does not', () => {
    const save = profileOf(scenario, field().units[DRYADS]!).save;
    const hit = applyUntil(
      engine,
      field(),
      rolled(),
      (x) => rolls(x.events, 'Armour Cruncher')[0]! >= save,
    );
    expect(hit.state.players[0].rageDice).toBe(3);
    expect(hit.state.players[1].furyLevel).toBe(1);
    expect(effectsOf(hit.state, ARMOUR_CRUNCHER_ID, DRYADS)).toHaveLength(1);
    const miss = applyUntil(
      engine,
      field(),
      rolled(),
      (x) => rolls(x.events, 'Armour Cruncher')[0]! < save,
    );
    expect(miss.state.players[0].rageDice).toBe(3);
    expect(effectsOf(miss.state, ARMOUR_CRUNCHER_ID)).toHaveLength(0);
    // With no rage dice at all, rolling is still possible.
    const none = duel(BASTILADON, DRYADS);
    none.players[0].rageDice = 0;
    const noRage = enterCombat(engine, none);
    expect(() => engine.apply(noRage, rolled())).not.toThrow();
    expect(() => engine.apply(noRage, cruncher())).toThrow();
  });

  it('subtracts 1 from the target’s save rolls and lasts the turn', () => {
    const s = field();
    const r = engine.apply(s, cruncher());
    const weapon = profileOf(scenario, r.state.units[BASTILADON]!).weapons[0]!;
    const saves = (state: GameState) =>
      attackModifiers(scenario, state, {
        attacker: state.units[BASTILADON]!,
        target: state.units[DRYADS]!,
        weapon,
        mode: 'fight',
      }).filter((m) => m.stat === 'save' && m.source === 'Armour Cruncher');
    expect(saves(r.state)).toEqual([{ stat: 'save', value: -1, source: 'Armour Cruncher' }]);
    expect(saves(s)).toEqual([]);
    // Once on a unit per turn: the unit does not use it again.
    expect(() => engine.apply(r.state, cruncher())).toThrow();
    const over = editable(r.state);
    clearExpiredEffects(over, 'turn');
    expect(saves(over)).toEqual([]);
  });

  it('logs Armour Cruncher as the source of the -1 to save rolls (both spend and roll)', () => {
    // Spending a rage dice with equal fury levels emits only the -1 save note: it must name Armour Cruncher.
    const even = field();
    even.players[1].furyLevel = even.players[0].furyLevel;
    const spent = engine.apply(even, cruncher());
    const spendNote = spent.events.find(
      (e) => e.t === 'note' && e.text.includes('-1 to save rolls'),
    );
    expect(spendNote?.t).toBe('note');
    if (spendNote?.t === 'note') {
      expect(spendNote.text).toContain('Armour Cruncher');
      expect(spendNote.text).toContain(even.units[DRYADS]!.name);
    }

    // Rolling a dice and succeeding also names Armour Cruncher on the -1 save note.
    const save = profileOf(scenario, field().units[DRYADS]!).save;
    const hit = applyUntil(
      engine,
      field(),
      rolled(),
      (x) => rolls(x.events, 'Armour Cruncher')[0]! >= save,
    );
    const rollNote = hit.events.find((e) => e.t === 'note' && e.text.includes('-1 to save rolls'));
    expect(rollNote?.t).toBe('note');
    if (rollNote?.t === 'note') {
      expect(rollNote.text).toContain('Armour Cruncher');
      expect(rollNote.text).toContain(hit.state.units[DRYADS]!.name);
    }
  });
});

describe('Scry the Stars (b8a5-8e24-ad08-d213), 2026 text (I266)', () => {
  /** The Starseer with the Warriors and the Astrolith Bearer 8" away, the Hunters far off. */
  const field = (asterisms: string[], kroak = false) => {
    const s = arena(
      {
        [STARSEER]: [30, 20],
        [WARRIORS]: [30, 28],
        [ASTROLITH]: [38, 20],
        [HUNTERS]: [30, 60],
        [DRYADS]: [50, 20],
        ...(kroak ? { [KROAK]: [10, 10] as [number, number] } : {}),
      },
      'hero',
    );
    s.round = 2;
    s.players[0].ext = { seraphon: { asterisms } };
    return s;
  };
  const scried = (s: GameState) => engine.apply(s, use(STARSEER, SCRY_THE_STARS_ID));

  it('needs X of 1 or more: no asterism witnessed and no Lord Kroak, so it is not offered', () => {
    const s = field([]);
    expect(option(s, STARSEER, SCRY_THE_STARS_ID)).toBeUndefined();
    expect(() => scried(s)).toThrow();
  });

  it("counts Lord Kroak's Astral Meditations as 1 more asterism while he is on the battlefield (I280)", () => {
    const s = field([], true);
    expect(option(s, STARSEER, SCRY_THE_STARS_ID)).toMatchObject({ targets: [] });
    expect(engine.decision(scried(s).state)).toMatchObject({ kind: 'scry', max: 1 });
    // With 2 witnessed he makes it 3; once he is destroyed he counts no more.
    const two = field(['Coils of Sotek', 'Jaws of Itzl'], true);
    expect(engine.decision(scried(two).state)).toMatchObject({ kind: 'scry', max: 3 });
    keepOnly(two, [STARSEER, WARRIORS, ASTROLITH, HUNTERS, DRYADS]);
    expect(engine.decision(scried(two).state)).toMatchObject({ kind: 'scry', max: 2 });
  });

  it('rolls no dice: up to X units, X being the asterisms witnessed, are picked at once', () => {
    const s = field(['Coils of Sotek', 'Jaws of Itzl']);
    const opt = option(s, STARSEER, SCRY_THE_STARS_ID);
    expect(opt).toMatchObject({ targets: [] });
    const r = scried(s);
    expect(r.events.some((e) => e.t === 'roll')).toBe(false);
    expect(effectsOf(r.state, SCRY_THE_STARS_ID)).toHaveLength(0);
    const d = engine.decision(r.state);
    expect(d).toMatchObject({ kind: 'scry', player: 0, unit: STARSEER, max: 2 });
    // Wholly within 12" (the Starseer itself too); the Hunters 40" away are not.
    expect(d?.kind === 'scry' ? [...d.units].sort() : []).toEqual(
      [STARSEER, WARRIORS, ASTROLITH].sort(),
    );
  });

  it('gives the picked units Ward (5+) until the start of the next turn, once per battle', () => {
    const r = scried(field(['Coils of Sotek', 'Jaws of Itzl']));
    const done = engine.apply(r.state, { t: 'choose', value: `${WARRIORS},${ASTROLITH}` });
    expect(effectiveWard(scenario, done.state, done.state.units[WARRIORS]!)).toBe(5);
    expect(effectiveWard(scenario, done.state, done.state.units[ASTROLITH]!)).toBe(5);
    // The Starseer was not picked: it keeps the Ward (6+) the Astrolith Bearer gives it.
    expect(effectiveWard(scenario, done.state, done.state.units[STARSEER]!)).toBe(6);
    const next = editable(done.state);
    clearExpiredEffects(next, 'startOfNextTurn', 1);
    expect(effectiveWard(scenario, next, next.units[WARRIORS]!)).toBe(5);
    clearExpiredEffects(next, 'startOfNextTurn', 0);
    expect(effectiveWard(scenario, next, next.units[WARRIORS]!)).toBeUndefined();
    expect(option(done.state, STARSEER, SCRY_THE_STARS_ID)).toBeUndefined();
    expect(engine.decision(done.state)).toMatchObject({ kind: 'main', phase: 'hero' });
  });

  it('refuses a unit beyond 12", an enemy unit, no unit and more units than X', () => {
    const r = scried(field(['Eye of Tepok']));
    expect(engine.decision(r.state)).toMatchObject({ kind: 'scry', max: 1 });
    for (const value of [HUNTERS, DRYADS, '', `${WARRIORS},${ASTROLITH}`]) {
      expect(() => engine.apply(r.state, { t: 'choose', value })).toThrow();
    }
    expect(() => engine.apply(r.state, { t: 'pass' })).toThrow();
  });

  it("is offered in the opponent's hero phase once they have finished it (Any Hero Phase, I106)", () => {
    const s = field(['Eye of Tepok']);
    s.active = 1;
    const after = engine.apply(s, { t: 'pass' }).state;
    const d = engine.decision(after);
    if (d?.kind !== 'reaction') throw new Error('Scry the Stars was not offered');
    expect(d).toMatchObject({ player: 0, trigger: 'phase:hero' });
    expect(d.options).toContainEqual(
      expect.objectContaining({ ability: 'pack', abilityId: SCRY_THE_STARS_ID, unit: STARSEER }),
    );
    const r = engine.apply(after, use(STARSEER, SCRY_THE_STARS_ID));
    expect(engine.decision(r.state)).toMatchObject({ kind: 'scry', player: 0, max: 1 });
    const done = engine.apply(r.state, { t: 'choose', value: WARRIORS });
    expect(effectiveWard(scenario, done.state, done.state.units[WARRIORS]!)).toBe(5);
    expect(done.state.players[0].usedOncePerBattle).toContain(SCRY_THE_STARS_ID);
  });
});

/**
 * Lord Kroak casting Comet's Call (casting value 6, 2026 text) at an enemy, with the Starseer carrying Coatl
 * Familiar near him (2026 text, I290).
 */
describe('Coatl Familiar (2302-6d4-c346-7bc6)', () => {
  const field = () =>
    arena({ [KROAK]: [30, 20], [STARSEER]: [33, 20], [DRYADS]: [30, 34] }, 'hero');
  const cast = (): Action => use(KROAK, COMETS_CALL_ID, { target: DRYADS });
  const castOf = (events: GameEvent[]) => events.find((e) => e.t === 'cast');

  it('is offered when the spell is declared, before the casting roll', () => {
    const s = field();
    const declared = engine.apply(s, cast());
    expect(declared.events.some((e) => e.t === 'cast')).toBe(false);
    expect(engine.decision(declared.state)).toMatchObject({
      kind: 'reaction',
      player: 0,
      options: [{ ability: 'coatlFamiliar', unit: STARSEER, cost: 0 }],
    });
    // Skipping it casts the spell as if nothing was offered.
    const skipped = engine.apply(declared.state, { t: 'pass' });
    expect(castOf(skipped.events)).toBeDefined();
    expect(engine.decision(skipped.state)).toMatchObject({ kind: 'main', phase: 'hero' });
    // Wholly within 12" of the bearer (the old text wanted combat range): offered.
    const near = field();
    placeUnit(scenario, near, STARSEER, 30, 12);
    expect(engine.decision(engine.apply(near, cast()).state)?.kind).toBe('reaction');
    // Further away: not offered.
    const apart = field();
    placeUnit(scenario, apart, STARSEER, 30, 4);
    const alone = engine.apply(apart, cast());
    expect(engine.decision(alone.state)?.kind).not.toBe('reaction');
    expect(castOf(alone.events)).toMatchObject({ t: 'cast', unit: KROAK });
  });

  it('sets the casting roll to 7, not modified and never a miscast, once per battle', () => {
    const s = field();
    const declared = engine.apply(s, cast());
    const done = engine.apply(declared.state, use(STARSEER, COATL_FAMILIAR_ID));
    const ev = castOf(done.events);
    // Supreme Master of Order would add its bonus to a casting roll; the 7 is not modified.
    expect(supremeCastBonus(scenario, done.state.units[KROAK]!)).toBeGreaterThan(0);
    expect(ev).toMatchObject({
      t: 'cast',
      unit: KROAK,
      total: 7,
      targetValue: 6,
      success: true,
      miscast: false,
      fixed: true,
    });
    expect(done.events.some((e) => e.t === 'roll' && e.label === 'Coatl Familiar')).toBe(false);
    expect(done.state.players[0].usedOncePerBattle).toContain(`${STARSEER}:${COATL_FAMILIAR_ID}`);
    // A later spell is not offered Coatl Familiar again.
    const later = editable(done.state);
    later.units[KROAK]!.abilitiesUsed = [];
    later.units[KROAK]!.castsUsed = 0;
    later.units[KROAK]!.miscast = false;
    later.players[0].spellsAttempted = [];
    const again = engine.apply(later, cast());
    expect(engine.decision(again.state)?.kind).not.toBe('reaction');
    expect(castOf(again.events)).toMatchObject({ t: 'cast', unit: KROAK });
  });

  it('is offered only in a hero phase', () => {
    const s = field();
    const caster = s.units[KROAK]!;
    s.phase = 'combat';
    expect(castReactionOptions(scenario, s, caster)).toEqual([]);
    s.phase = 'hero';
    expect(castReactionOptions(scenario, s, caster)).toHaveLength(1);
  });

  it('reactions are offered only for a Seraphon Wizard', () => {
    // Lord Kroak is one too, but without Coatl Familiar nothing is offered.
    const s = arena({ [KROAK]: [30, 20], [DRYADS]: [30, 34] }, 'hero');
    const opt = engine
      .unitOptions(s, KROAK)
      .find((o) => o.t === 'ability' && o.kind === 'spell' && o.targets.includes(DRYADS));
    if (!opt || opt.t !== 'ability') throw new Error('Kroak has no spell for the Dryads');
    const r = engine.apply(s, use(KROAK, opt.abilityId, { target: DRYADS }));
    expect(r.events.some((e) => e.t === 'cast')).toBe(true);
  });
});
