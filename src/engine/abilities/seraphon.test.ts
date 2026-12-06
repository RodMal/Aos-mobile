/**
 * Seraphon passives (M4f): Brutal Blows, Starspawned, Scaled Protectors, Beastmaster,
 * Selfless Protectors, Revivifying Energies and Ordered Cohorts. Readings: I100 to I102.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { attackModifiers } from '../../rules/core/modifiers.js';
import { moveOf } from '../../rules/factions/seraphon.js';
import type { Ctx } from '../ctx.js';
import { allocatePending } from '../combat.js';
import { allocateDamage } from '../damage.js';
import { createEngine, createScenario, type GameState, type UnitId } from '../index.js';
import { profileOf } from '../query.js';
import { RngCursor } from '../rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../test-helpers.js';
import { rally } from '../commands.js';
import { clearExpiredEffects, effectiveWard, unitGrants } from './effects.js';
import { revivifyingRallyRolls } from './seraphon.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const KROAK = '0:0';
const KROXIGOR = '0:1';
const SUNBLOOD = '0:2';
const GUARD = '0:3';
const ASTROLITH = '0:4';
const WARRIORS = '0:5';
const BASTILADON = '0:7';
const HUNTERS = '0:8';
const DRYADS = '1:6';

function arena(at: Record<string, [number, number]>): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  s.active = 0;
  return s;
}

const unit = (s: GameState, id: UnitId) => s.units[id]!;

function ctxFor(s: GameState): Ctx {
  return { scenario, s, events: [], rng: new RngCursor(1) };
}

describe('gone from the data since D1: Brutal Blows, Scaled Protectors (old), Beastmaster', () => {
  it('Kroxigor get no extra Damage against 10 or more models (Brutal Blows, 786b-b219-e23-42f8)', () => {
    const s = arena({ [KROXIGOR]: [30, 22], [DRYADS]: [30, 26] });
    const hammer = profileOf(scenario, unit(s, KROXIGOR)).weapons[0]!;
    const sit = { attacker: unit(s, KROXIGOR), target: unit(s, DRYADS), weapon: hammer };
    expect(
      attackModifiers(scenario, s, { ...sit, mode: 'fight' }).filter(
        (m) => m.source === 'Brutal Blows',
      ),
    ).toEqual([]);
  });

  it('the Sunblood Pack no longer ignores save modifiers all the time (3ffa-e9b3-901b-8d06)', () => {
    const s = arena({ [SUNBLOOD]: [30, 22] });
    expect(unitGrants(scenario, s, unit(s, SUNBLOOD)).ignoreSaveModifiers).toBeUndefined();
  });

  it("Beastmaster's id is Arcane Receptivity now: no Move bonus (5e50-d938-39d2-19a6)", () => {
    const s = arena({ [SUNBLOOD]: [30, 22], [BASTILADON]: [30, 28] });
    expect(unit(s, SUNBLOOD).armyIndex).toBe(2);
    expect(moveOf(scenario, s, unit(s, BASTILADON))).toBe(
      profileOf(scenario, unit(s, BASTILADON)).move,
    );
  });
});

describe('Starspawned (f571-744e-c103-8568)', () => {
  it('ignores the first damage point each phase for a Saurus or Kroxigor unit within 12"', () => {
    const s = arena({ [SUNBLOOD]: [30, 22], [KROXIGOR]: [30, 26], [DRYADS]: [30, 50] });
    const krox = unit(s, KROXIGOR);
    const ctx = ctxFor(s);
    expect(allocateDamage(ctx, krox, 3, 'test').taken).toBe(2);
    expect(krox.damage).toBe(2);
    expect(allocateDamage(ctx, krox, 3, 'test').taken).toBe(3);
    expect(krox.damage).toBe(5);
    clearExpiredEffects(s, 'phase');
    expect(allocateDamage(ctx, krox, 1, 'test').taken).toBe(0);
    expect(krox.damage).toBe(5);
  });

  it('does not help a unit beyond 12", a non-Saurus unit or an enemy', () => {
    const s = arena({
      [SUNBLOOD]: [30, 22],
      [KROXIGOR]: [30, 60],
      [BASTILADON]: [30, 26],
      [DRYADS]: [30, 40],
    });
    const ctx = ctxFor(s);
    expect(allocateDamage(ctx, unit(s, KROXIGOR), 3, 'test').taken).toBe(3);
    expect(allocateDamage(ctx, unit(s, BASTILADON), 3, 'test').taken).toBe(3);
    expect(allocateDamage(ctx, unit(s, DRYADS), 3, 'test').taken).toBe(3);
  });
});

describe('Starspawned and Fight Through the Pain', () => {
  it('logs a note, and the prompt shows the damage after the ignored point', () => {
    const s = arena({ [SUNBLOOD]: [30, 22], [KROXIGOR]: [30, 26], [DRYADS]: [30, 50] });
    s.players[0].rageDice = 2;
    const ctx = ctxFor(s);
    const frame = {
      t: 'allocate' as const,
      attacker: DRYADS,
      mode: 'fight' as const,
      pending: [{ target: KROXIGOR, amount: 3 }],
    };
    allocatePending(ctx, frame as never);
    const top = s.stack[s.stack.length - 1] as { t: string; options: { damage: number }[] };
    expect(top.t).toBe('reaction');
    expect(top.options[0]!.damage).toBe(2);
    expect(ctx.events.some((e) => e.t === 'note' && e.text.startsWith('Starspawned'))).toBe(true);
  });

  it('skips the prompt when the damage comes to 0', () => {
    const s = arena({ [SUNBLOOD]: [30, 22], [KROXIGOR]: [30, 26], [DRYADS]: [30, 50] });
    s.players[0].rageDice = 2;
    const ctx = ctxFor(s);
    const frame = {
      t: 'allocate' as const,
      attacker: DRYADS,
      mode: 'fight' as const,
      pending: [{ target: KROXIGOR, amount: 1 }],
    };
    allocatePending(ctx, frame as never);
    expect(s.stack).toHaveLength(0);
    expect(unit(s, KROXIGOR).damage).toBe(0);
  });
});

describe('Selfless Protectors (e49d-3d7e-2eee-a5e0, D1)', () => {
  it('gives Ward (5+) to the unit and a Seraphon Infantry Hero in its combat range', () => {
    const s = arena({ [GUARD]: [30, 22], [ASTROLITH]: [30, 25], [WARRIORS]: [30, 50] });
    expect(effectiveWard(scenario, s, unit(s, GUARD))).toBe(5);
    expect(effectiveWard(scenario, s, unit(s, ASTROLITH))).toBe(5);
    expect(effectiveWard(scenario, s, unit(s, WARRIORS))).toBeUndefined();
  });

  it('Lord Kroak counts (an Infantry Hero, not only a Slann)', () => {
    const s = arena({ [GUARD]: [30, 22], [KROAK]: [30, 26] });
    expect(effectiveWard(scenario, s, unit(s, GUARD))).toBe(5);
    expect(effectiveWard(scenario, s, unit(s, KROAK))).toBe(5);
  });

  it('does nothing for a non-Hero or a Monster in range, or a Hero out of range', () => {
    const s = arena({ [GUARD]: [30, 22], [WARRIORS]: [30, 25], [BASTILADON]: [36, 22] });
    expect(effectiveWard(scenario, s, unit(s, GUARD))).toBeUndefined();
    const far = arena({ [GUARD]: [30, 22], [ASTROLITH]: [30, 40] });
    expect(effectiveWard(scenario, far, unit(far, GUARD))).toBeUndefined();
  });
});

describe('Revivifying Energies (15e-ebba-9386-bd1a, D1)', () => {
  it('gives 3 more rally rolls to a Seraphon unit wholly within 12" of the Bearer', () => {
    const s = arena({ [ASTROLITH]: [30, 22], [WARRIORS]: [30, 28], [HUNTERS]: [30, 60] });
    expect(revivifyingRallyRolls(scenario, s, unit(s, WARRIORS))).toBe(3);
    expect(revivifyingRallyRolls(scenario, s, unit(s, ASTROLITH))).toBe(3);
    expect(revivifyingRallyRolls(scenario, s, unit(s, HUNTERS))).toBe(0);
    expect(revivifyingRallyRolls(scenario, s, unit(s, DRYADS))).toBe(0);
  });

  it('the rally rolls 9 dice instead of 6', () => {
    const s = arena({ [ASTROLITH]: [30, 22], [WARRIORS]: [30, 28] });
    const w = unit(s, WARRIORS);
    w.models[9]!.alive = false;
    const ctx = ctxFor(s);
    s.phase = 'hero';
    s.players[0].cp = 4;
    rally(ctx, WARRIORS);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Rally');
    expect(roll?.t === 'roll' && roll.dice.length).toBe(9);
  });

  it('no longer gives a ward (the old text)', () => {
    const s = arena({ [ASTROLITH]: [30, 22], [WARRIORS]: [30, 28] });
    expect(effectiveWard(scenario, s, unit(s, WARRIORS))).toBeUndefined();
  });
});

describe('Ordered Cohorts (4181-bbd5-a4d8-1f59, D1)', () => {
  const saves = (s: GameState): number =>
    attackModifiers(scenario, s, {
      attacker: unit(s, DRYADS),
      target: unit(s, WARRIORS),
      weapon: profileOf(scenario, unit(s, DRYADS)).weapons[0]!,
      mode: 'fight',
    })
      .filter((m) => m.stat === 'save')
      .reduce((n, m) => n + m.value, 0);

  it('adds 1 to saves while the unit has not charged this turn, anywhere', () => {
    const s = arena({ [WARRIORS]: [30, 22], [DRYADS]: [30, 26] });
    expect(saves(s)).toBe(1);
    unit(s, WARRIORS).charged = true;
    expect(saves(s)).toBe(0);
  });
});

describe('Thick Scales (c452-58ba-e612-df07, 0570-cf1b-37ea-1473)', () => {
  it('-1 Rend for shooting attacks that target Kroxigor, not for combat attacks', () => {
    const s = arena({ [KROXIGOR]: [30, 22], [HUNTERS]: [30, 30] });
    const weapon = profileOf(scenario, unit(s, HUNTERS)).weapons[0]!;
    const rend = (mode: 'shoot' | 'fight'): number =>
      attackModifiers(scenario, s, {
        attacker: unit(s, HUNTERS),
        target: unit(s, KROXIGOR),
        weapon,
        mode,
      })
        .filter((m) => m.source === 'Thick Scales')
        .reduce((n, m) => n + m.value, 0);
    expect(rend('shoot')).toBe(-1);
    expect(rend('fight')).toBe(0);
  });
});
