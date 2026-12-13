import { describe, expect, it } from 'vitest';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD, SERAPHON_SUNCLAW_STARHOST } from '../../data/lists.js';
import { canCharge } from '../../engine/eligibility.js';
import { unitGrants } from '../../engine/abilities/effects.js';
import {
  createEngine,
  createScenario,
  type GameState,
  type UnitState,
} from '../../engine/index.js';
import type { Ctx } from '../../engine/ctx.js';
import { mayShoot } from '../../engine/combat.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  ANOINTED_RITUALIST_ID,
  BLESSINGS_OF_KHAINE_ID,
  BLOODY_SUCCESSION_ID,
  BLOOD_RITES_ID,
  CALL_TO_MURDER_ID,
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DOK_PACK_ID,
  activeBlessings,
  bloodRitesThisTurn,
  destroyedAnointed,
  isAnointed,
} from './daughtersOfKhaine.js';

const scenario = createScenario([DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const named = (s: GameState, name: string) => Object.values(s.units).find((u) => u.name === name)!;
const dok = (s: GameState) => s.players[0].ext![DOK_PACK_ID]!;
const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});
const destroyed = (u: UnitState): GameEvent => {
  u.status = 'destroyed';
  for (const m of u.models) m.alive = false;
  return { t: 'damage', unit: u.id, amount: 0, slain: 1, destroyed: true, source: 'test' };
};
const attacks = (attacker: UnitState, target: UnitState, mode: 'fight' | 'shoot'): GameEvent => ({
  t: 'attacks',
  attacker: attacker.id,
  target: target.id,
  weapon: 'w',
  mode,
  attacks: 1,
  hits: 1,
  crits: 0,
  wounds: 1,
  unsaved: 1,
  mortal: 0,
  damage: 1,
  warded: 0,
  dice: { hit: [], wound: [], save: [], ward: [] },
});
/** A game on its first main decision with nothing anointed and no blessing. */
function fresh(seed = 1): GameState {
  const s = editable(startGame(engine, seed));
  Object.assign(dok(s), { anointed: [], blessings: [], rites: 0, rited: [], anointedHit: [] });
  return s;
}

describe(`Anointed Ritualist (${ANOINTED_RITUALIST_ID})`, () => {
  it('is asked at the start of the first battle round for non-Unique heroes, and the pick is anointed', () => {
    let s = engine.newGame(1);
    let asked = false;
    for (let i = 0; i < 20; i++) {
      const d = engine.decision(s)!;
      if (d.kind === 'packChoice' && d.key === 'anointed') {
        asked = true;
        expect(d.player).toBe(0);
        expect(d.options.map((o) => o.label).sort()).toEqual([
          'Hag Queen',
          'High Gladiatrix',
          'Slaughter Queen',
        ]);
        s = engine.apply(s, { t: 'choose', value: named(s, 'High Gladiatrix').id }).state;
        break;
      }
      s = engine.apply(s, engine.defaultAction(s)).state;
    }
    expect(asked).toBe(true);
    expect(isAnointed(s, named(s, 'High Gladiatrix'))).toBe(true);
    expect(isAnointed(s, named(s, 'Hag Queen'))).toBe(false);
  });
});

describe(`Blood Rites (${BLOOD_RITES_ID})`, () => {
  it('counts the five kinds of destruction, one rite per unit destroyed', () => {
    const s = fresh();
    const queen = named(s, 'Slaughter Queen');
    const sisters = named(s, 'Blood Sisters');
    const kroxigor = named(s, 'Kroxigor');
    const warriors = named(s, 'Saurus Warriors');
    const guard = named(s, 'Saurus Guard');
    dok(s).anointed = [queen.id];

    // Struck by an anointed unit's combat attacks earlier in the turn, destroyed later.
    EXT.afterAction!(ctxOf(s, [attacks(queen, kroxigor, 'fight')]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(0);
    EXT.afterAction!(ctxOf(s, [destroyed(kroxigor)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(1);
    // The same unit destroyed again in the turn gives no second rite.
    EXT.afterAction!(ctxOf(s, [{ ...destroyed(kroxigor) }]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(1);

    // An enemy unit destroyed by anyone else's attacks, off any objective: no rite.
    EXT.afterAction!(ctxOf(s, [attacks(sisters, guard, 'shoot'), destroyed(guard)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(1);

    // A Daughters of Khaine unit destroys an enemy unit that contested an objective you do not
    // control this phase.
    dok(s).enemyContest = [warriors.id];
    EXT.afterAction!(ctxOf(s, [attacks(sisters, warriors, 'fight'), destroyed(warriors)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(2);

    // A friendly unit contesting an objective you control.
    dok(s).mineContest = [sisters.id];
    EXT.afterAction!(ctxOf(s, [destroyed(sisters)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(3);

    // A friendly anointed unit.
    EXT.afterAction!(ctxOf(s, [destroyed(queen)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(4);
    expect(destroyedAnointed(s, 0).map((u) => u.id)).toEqual([queen.id]);

    // Any unit within 3" of a Place of Power at the start of the phase.
    const starseer = named(s, 'Skink Starseer');
    dok(s).nearPlace = [starseer.id];
    EXT.afterAction!(ctxOf(s, [destroyed(starseer)]), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(5);
  });

  it('snapshots units near a Place of Power and starts each turn at 0', () => {
    const s = fresh();
    const spire = scenario.battlefield.terrain.find((t) => t.traits.includes('placeOfPower'))!;
    const xs = spire.polygon.map((p) => p[0]);
    const ys = spire.polygon.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = Math.max(...ys) + 2;
    const sisters = named(s, 'Blood Sisters');
    placeUnit(scenario, s, sisters.id, cx, cy);
    EXT.startOfPhase!(ctxOf(s), 0);
    expect(dok(s).nearPlace).toContain(sisters.id);
    dok(s).rites = 3;
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(bloodRitesThisTurn(s, 0)).toBe(0);
  });
});

describe(`Bloody Succession (${BLOODY_SUCCESSION_ID})`, () => {
  it('asks Anointed Ritualist again once an anointed unit is destroyed, while none is on the battlefield', () => {
    const s = fresh();
    const queen = named(s, 'Slaughter Queen');
    dok(s).anointed = [queen.id];
    EXT.afterAction!(ctxOf(s, [destroyed(queen)]), 0);
    s.stack = [];
    EXT.startOfPhase!(ctxOf(s), 0);
    const top = s.stack[s.stack.length - 1];
    expect(top).toMatchObject({ t: 'packChoice', key: 'anointed', player: 0 });
    expect(top?.t === 'packChoice' && top.options.map((o) => o.label).sort()).toEqual([
      'Hag Queen',
      'High Gladiatrix',
    ]);
    const r = engine.apply(s, { t: 'choose', value: named(s, 'Hag Queen').id });
    expect(isAnointed(r.state, named(r.state, 'Hag Queen'))).toBe(true);

    // With an anointed unit still on the battlefield, it is not asked.
    const t = editable(r.state);
    dok(t).succession = true;
    t.stack = [];
    EXT.startOfPhase!(ctxOf(t), 0);
    expect(t.stack).toEqual([]);
  });
});

describe(`Blessings of Khaine (${BLESSINGS_OF_KHAINE_ID})`, () => {
  it('is asked at the end of a turn with a blood rite, and the pick stays active', () => {
    const s = fresh();
    dok(s).rites = 1;
    let t = s;
    for (let i = 0; i < 30; i++) {
      const d = engine.decision(t)!;
      if (d.kind === 'packChoice' && d.key === 'blessing') break;
      t = engine.apply(t, { t: 'pass' }).state;
    }
    const d = engine.decision(t)!;
    expect(d).toMatchObject({ kind: 'packChoice', key: 'blessing', player: 0 });
    expect(t.round).toBe(1);
    expect(d.kind === 'packChoice' && d.options[0]!.id).toBe('hatred');
    t = engine.apply(t, { t: 'choose', value: 'zeal' }).state;
    expect(activeBlessings(t, 0)).toEqual(['zeal']);
  });

  it('is not asked without a blood rite this turn', () => {
    const s = fresh();
    let t = s;
    for (let i = 0; i < 30 && t.turnIndex === 0; i++) {
      const d = engine.decision(t)!;
      expect(d.kind === 'packChoice' && d.key === 'blessing').toBe(false);
      t = engine.apply(t, { t: 'pass' }).state;
    }
  });

  it('gives each blessing its effect to Daughters of Khaine units only', () => {
    const s = fresh();
    const sisters = named(s, 'Blood Sisters');
    const kroxigor = named(s, 'Kroxigor');
    const hunters = named(s, 'Hunters of Huanchi with Dartpipes');
    const fight = (a: UnitState, t: UnitState) => ({
      attacker: a,
      target: t,
      weapon: scenarioWeapon(a),
      mode: 'fight' as const,
    });
    const mods = (sit: ReturnType<typeof fight>, mode: 'fight' | 'shoot' = 'fight') =>
      attackModifiers(scenario, s, { ...sit, mode }).filter((m) => m.source.startsWith('Blessing'));
    expect(mods(fight(sisters, kroxigor))).toEqual([]);

    dok(s).blessings = ['ruthlessness', 'hatred', 'shadow'];
    expect(mods(fight(sisters, kroxigor)).map((m) => [m.stat, m.value])).toEqual([
      ['hit', 1],
      ['wound', 1],
    ]);
    // Not for the enemy's attacks, and not for shooting.
    expect(mods(fight(kroxigor, sisters))).toEqual([]);
    expect(mods(fight(sisters, kroxigor), 'shoot')).toEqual([]);
    // Shadow: -1 to hit for shooting attacks that target them.
    expect(mods(fight(hunters, sisters), 'shoot').map((m) => [m.stat, m.value])).toEqual([
      ['hit', -1],
    ]);

    dok(s).blessings = ['haste', 'zeal', 'cruelty', 'clarity'];
    const g = unitGrants(scenario, s, sisters);
    expect(g.moveBonus).toBe(3);
    expect(g.castingBonus).toBe(1);
    expect(g.ward).toBe(6);
    sisters.charged = true;
    expect(unitGrants(scenario, s, sisters).ward).toBe(5);
    expect(unitGrants(scenario, s, kroxigor).moveBonus).toBeUndefined();

    // Cruelty: charge and shoot after a retreat.
    sisters.moved = 'retreat';
    sisters.charged = false;
    expect(mayShoot(sisters, false, unitGrants(scenario, s, sisters).retreatAndShoot)).toBe(true);
    placeUnit(scenario, s, sisters.id, 20, 22);
    placeUnit(scenario, s, kroxigor.id, 34, 22);
    expect(canCharge(scenario, s, sisters)).toBe(true);
    dok(s).blessings = [];
    expect(canCharge(scenario, s, sisters)).toBe(false);
  });
});

function scenarioWeapon(u: UnitState) {
  const p = scenario.profiles[u.profileId]!;
  return p.weapons.find((w) => w.kind === 'melee') ?? p.weapons[0]!;
}

describe(`Call to Murder (${CALL_TO_MURDER_ID})`, () => {
  it('ends an active blessing and makes another active, once per turn in your hero phase', () => {
    const s = fresh();
    const shrine = named(s, 'Shrine of Dark Tribute');
    const option = () =>
      engine
        .unitOptions(s, shrine.id)
        .find((o) => o.t === 'ability' && o.abilityId === CALL_TO_MURDER_ID);
    expect(s.phase).toBe('hero');
    expect(option()).toBeUndefined();
    dok(s).blessings = ['cruelty'];
    expect(option()).toBeDefined();
    let t = engine.apply(s, { t: 'ability', unit: shrine.id, abilityId: CALL_TO_MURDER_ID }).state;
    expect(engine.decision(t)).toMatchObject({ kind: 'packChoice', key: 'murderEnd' });
    t = engine.apply(t, { t: 'choose', value: 'cruelty' }).state;
    const d = engine.decision(t)!;
    expect(d).toMatchObject({ kind: 'packChoice', key: 'murderStart' });
    expect(engine.defaultAction(t)).toEqual({ t: 'choose', value: 'hatred' });
    t = engine.apply(t, { t: 'choose', value: 'clarity' }).state;
    expect(activeBlessings(t, 0)).toEqual(['clarity']);
    expect(
      engine
        .unitOptions(t, shrine.id)
        .some((o) => o.t === 'ability' && o.abilityId === CALL_TO_MURDER_ID),
    ).toBe(false);
  });
});
