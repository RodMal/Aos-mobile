/**
 * The Carnosaur heroes (task M5u): Terror, Battle Damaged, Spearhead of the Charge and Blood
 * Frenzy, and the Kroxigor Warspawned's Spawn of Sotek and Heavy-scaled Skin. One test group per
 * BSData id. Readings: docs/RULES-DECISIONS.md I128.
 */
import { describe, expect, it } from 'vitest';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { attackModifiers } from '../../rules/core/modifiers.js';
import { controlScores } from '../../rules/core/objectives.js';
import { usedWeapon } from '../combat.js';
import { strikeOrder, unitGrants } from './effects.js';
import { commandBlocker } from '../../rules/core/commands.js';
import {
  createEngine,
  createScenario,
  type GameState,
  type StepResult,
  type UnitId,
} from '../index.js';
import { inCombat, isDamaged, profileOf } from '../query.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  startGame,
  weapon,
} from '../test-helpers.js';
import {
  ALPHA_PREDATOR_ID,
  FRENZIED_BY_BLOOD_ID,
  MAIM_AND_TEAR_ID,
  SLAIN_THIS_TURN_ID,
  THUNDEROUS_ROAR_ID,
  BATTLE_DAMAGED_OLDBLOOD_ID,
  BATTLE_DAMAGED_SCAR_VETERAN_ID,
  BATTLE_DAMAGED_SCOURGE_ID,
  BLOOD_FRENZY_ID,
  HEAVY_SCALED_SKIN_ID,
  SPAWN_OF_SOTEK_ID,
  SPEARHEAD_OF_THE_CHARGE_ID,
} from './seraphon.js';
import { TERROR_OLDBLOOD_ID, TERROR_SCAR_VETERAN_ID } from '../../rules/factions/terror.js';

/** Not a legal list (the test places units by hand): every Carnosaur and a Warspawned unit. */
const CARNOSAURS: ArmyList = {
  id: 'carnosaur-fixture',
  title: 'Carnosaur fixture',
  faction: 'seraphon',
  formation: 'Sunclaw Starhost',
  spellLore: 'Lore of Celestial Manipulation',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: [
    { name: 'Saurus Oldblood on Carnosaur', regiment: 0, general: true },
    { name: 'Saurus Scar-Veteran on Carnosaur', regiment: 0 },
    { name: 'Saurus Oldblood on Carnosaur (Scourge of Ghyran)', regiment: 0 },
    { name: 'Saurus Warriors', regiment: 1 },
    { name: 'Skinks', regiment: 1 },
    { name: 'Kroxigor Warspawned', regiment: 1 },
    { name: 'Saurus Oldblood on Carnosaur', regiment: 1 },
  ],
  placeholder: true,
};

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, CARNOSAURS]);
const engine = createEngine(scenario);

const ALARIELLE = '0:0';
const DRYADS = '0:6';
const OLDBLOOD = '1:0';
const SCAR_VETERAN = '1:1';
const SCOURGE = '1:2';
const WARRIORS = '1:3';
const SKINKS = '1:4';
const WARSPAWNED = '1:5';
const OLDBLOOD_2 = '1:6';

type At = Record<string, [number, number]>;

function arena(at: At, active: 0 | 1 = 1): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  s.active = active;
  return s;
}

const unit = (s: GameState, id: UnitId) => s.units[id]!;
const has = (id: UnitId, abilityId: string): boolean =>
  profileOf(scenario, unit(arena({ [id]: [30, 22] }), id)).abilities.some(
    (a) => a.id === abilityId,
  );

describe('Terror (dd13-612-4a3e-ee6, ccf7-b352-8efd-7502)', () => {
  const obj = scenario.battlefield.objectives[0]!;
  const dryadScore = (s: GameState): number => controlScores(scenario, s).get(obj.id)![0];

  for (const [who, id] of [
    [OLDBLOOD, TERROR_OLDBLOOD_ID],
    [SCAR_VETERAN, TERROR_SCAR_VETERAN_ID],
  ] as const) {
    it(`takes 2 off an enemy unit's control score while they are in combat (${id})`, () => {
      expect(has(who, id)).toBe(true);
      const alone = arena({ [DRYADS]: [obj.x, obj.y] });
      const base = dryadScore(alone);
      expect(base).toBeGreaterThan(2);
      // Close but not on the objective: in combat with the Dryads.
      const near = arena({ [DRYADS]: [obj.x, obj.y], [who]: [obj.x, obj.y + 6] });
      expect(inCombat(scenario, near, unit(near, DRYADS))).toBe(true);
      expect(dryadScore(near)).toBe(base - 2);
      // Out of combat: no penalty.
      const far = arena({ [DRYADS]: [obj.x, obj.y], [who]: [obj.x, obj.y + 20] });
      expect(inCombat(scenario, far, unit(far, DRYADS))).toBe(false);
      expect(dryadScore(far)).toBe(base);
    });
  }

  it('applies once however many Terror units are in combat with the unit (Rule of One, I128)', () => {
    const base = dryadScore(arena({ [DRYADS]: [obj.x, obj.y] }));
    const two = arena({
      [DRYADS]: [obj.x, obj.y],
      [OLDBLOOD]: [obj.x, obj.y + 6],
      [SCAR_VETERAN]: [obj.x + 6, obj.y],
    });
    expect(inCombat(scenario, two, unit(two, DRYADS))).toBe(true);
    expect(dryadScore(two)).toBe(base - 2);
    const three = arena({
      [DRYADS]: [obj.x, obj.y],
      [OLDBLOOD]: [obj.x, obj.y + 6],
      [SCAR_VETERAN]: [obj.x + 6, obj.y],
      [OLDBLOOD_2]: [obj.x - 6, obj.y],
    });
    expect(dryadScore(three)).toBe(base - 2);
  });

  it('does not take a score below 0 and does not touch its own army', () => {
    const s = arena({ [DRYADS]: [obj.x, obj.y], [OLDBLOOD]: [obj.x, obj.y + 6] });
    unit(s, DRYADS).models.forEach((m, i) => (m.alive = i === 0));
    Object.assign(unit(s, DRYADS).models[0]!, { x: obj.x, y: obj.y + 1 });
    expect(inCombat(scenario, s, unit(s, DRYADS))).toBe(true);
    expect(dryadScore(s)).toBe(0);
    const mine = arena({ [WARRIORS]: [obj.x, obj.y], [OLDBLOOD]: [obj.x, obj.y + 6] });
    const score = (s: GameState): number => controlScores(scenario, s).get(obj.id)![1];
    const warriors = score(arena({ [WARRIORS]: [obj.x, obj.y] }));
    const oldblood = score(arena({ [OLDBLOOD]: [obj.x, obj.y + 6] }));
    expect(score(mine)).toBe(warriors + oldblood);
  });
});

describe('Battle Damaged (Carnosaur)', () => {
  const cases: [string, UnitId][] = [
    [BATTLE_DAMAGED_OLDBLOOD_ID, OLDBLOOD],
    [BATTLE_DAMAGED_SCAR_VETERAN_ID, SCAR_VETERAN],
    [BATTLE_DAMAGED_SCOURGE_ID, SCOURGE],
  ];
  for (const [id, who] of cases) {
    it(`Carnosaur's Massive Jaws has 2 Attacks from 10 damage points (${id})`, () => {
      const s = arena({ [who]: [30, 22] });
      const u = unit(s, who);
      expect(has(who, id)).toBe(true);
      const jaws = profileOf(scenario, u).weapons.find(
        (x) => x.name === "Carnosaur's Massive Jaws",
      )!;
      expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual(jaws.attacks);
      u.damage = 9;
      expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual(jaws.attacks);
      u.damage = 10;
      expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual({ n: 0, sides: 0, plus: 2 });
      for (const other of profileOf(scenario, u).weapons.filter((x) => x.id !== jaws.id)) {
        expect(usedWeapon(scenario, s, u, other).attacks).toEqual(other.attacks);
      }
    });
  }
});

describe('Damaged (I128)', () => {
  it('counts any damage points or any missing model, and not a unit healed to full', () => {
    const s = arena({ [WARRIORS]: [30, 22], [OLDBLOOD]: [30, 40] });
    const u = unit(s, WARRIORS);
    expect(u.models.length).toBeGreaterThan(1);
    expect(isDamaged(u)).toBe(false);
    u.models[1]!.alive = false;
    expect(u.damage).toBe(0);
    expect(isDamaged(u)).toBe(true);
    u.models[1]!.alive = true;
    expect(isDamaged(u)).toBe(false);
    u.damage = 1;
    expect(isDamaged(u)).toBe(true);
    u.damage = 0;
    expect(isDamaged(u)).toBe(false);
  });

  it('a Carnosaur on 9 damage is damaged but not Battle Damaged; on 10 it is both', () => {
    const s = arena({ [OLDBLOOD]: [30, 22] });
    const u = unit(s, OLDBLOOD);
    const jaws = profileOf(scenario, u).weapons.find((x) => x.name === "Carnosaur's Massive Jaws")!;
    u.damage = 9;
    expect(isDamaged(u)).toBe(true);
    expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual(jaws.attacks);
    u.damage = 10;
    expect(isDamaged(u)).toBe(true);
    expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual({ n: 0, sides: 0, plus: 2 });
  });
});

describe('Spearhead of the Charge (8045-180d-4bf9-e99e)', () => {
  const rollMod = (s: GameState, id: UnitId): number =>
    unitGrants(scenario, s, unit(s, id)).chargeRollModifier;

  it('adds 1 to charge rolls of friendly Saurus units wholly within 18" once it has charged', () => {
    expect(has(OLDBLOOD, SPEARHEAD_OF_THE_CHARGE_ID)).toBe(true);
    const s = arena({ [OLDBLOOD]: [30, 22], [WARRIORS]: [30, 36], [SKINKS]: [30, 10] });
    expect(rollMod(s, WARRIORS)).toBe(0);
    unit(s, OLDBLOOD).charged = true;
    expect(rollMod(s, WARRIORS)).toBe(1);
    // Not a Saurus unit.
    expect(rollMod(s, SKINKS)).toBe(0);
    // Not wholly within 18".
    placeUnit(scenario, s, WARRIORS, 30, 22 + 19);
    expect(rollMod(s, WARRIORS)).toBe(0);
  });

  it('does not stack from several Oldbloods (Rule of One, I128)', () => {
    const s = arena({
      [OLDBLOOD]: [30, 22],
      [OLDBLOOD_2]: [20, 22],
      [WARRIORS]: [25, 30],
    });
    unit(s, OLDBLOOD).charged = true;
    unit(s, OLDBLOOD_2).charged = true;
    expect(rollMod(s, WARRIORS)).toBe(1);
    // Each Oldblood is itself a Saurus unit that has one +1 only.
    expect(rollMod(s, OLDBLOOD)).toBe(1);
    expect(rollMod(s, OLDBLOOD_2)).toBe(1);
    // One that has not charged does not count; the other still gives +1.
    unit(s, OLDBLOOD).charged = false;
    expect(rollMod(s, WARRIORS)).toBe(1);
  });

  it('does not help enemy units', () => {
    const s = arena({ [OLDBLOOD]: [30, 22], [DRYADS]: [30, 30] });
    unit(s, OLDBLOOD).charged = true;
    expect(rollMod(s, DRYADS)).toBe(0);
  });
});

describe('Blood Frenzy (c752-b71f-2543-e942)', () => {
  /** The start-of-combat window of the Seraphon player, with a damaged Alarielle in combat. */
  function window(damage: number): GameState {
    const s = arena({ [OLDBLOOD]: [30, 22], [ALARIELLE]: [30, 28], [DRYADS]: [10, 10] });
    unit(s, ALARIELLE).damage = damage;
    expect(inCombat(scenario, s, unit(s, OLDBLOOD))).toBe(true);
    return enterCombat(engine, s);
  }
  const offered = (s: GameState): boolean => {
    const d = engine.decision(s);
    return (
      d?.kind === 'reaction' &&
      d.player === 1 &&
      d.options.some((o) => o.ability === 'bloodFrenzy' && o.unit === OLDBLOOD)
    );
  };
  const use = { t: 'ability', unit: OLDBLOOD, abilityId: BLOOD_FRENZY_ID } as const;

  /** The window as it stands for player 1 (player 0's window passed first). */
  function ownWindow(damage: number): GameState {
    let s = window(damage);
    for (let i = 0; i < 4 && !offered(s) && engine.decision(s)?.kind === 'reaction'; i++) {
      s = engine.apply(s, { t: 'pass' }).state;
    }
    return s;
  }

  it('is offered against a damaged enemy Monster in combat, not an undamaged one', () => {
    expect(offered(ownWindow(3))).toBe(true);
    expect(offered(ownWindow(0))).toBe(false);
  });

  it('gives Strike-first for the turn on a 3+', () => {
    const s = ownWindow(3);
    const r = applyUntil(
      engine,
      s,
      use,
      (x) => strikeOrder(scenario, x.state, unit(x.state, OLDBLOOD)) === 'strikeFirst',
    );
    expect(r.state.players[1].usedOncePerTurn).toContain(BLOOD_FRENZY_ID);
  });

  it('gives nothing on a 1 or 2, and is still used up', () => {
    const s = ownWindow(3);
    const r = applyUntil(
      engine,
      s,
      use,
      (x) => strikeOrder(scenario, x.state, unit(x.state, OLDBLOOD)) === 'normal',
    );
    expect(r.state.players[1].usedOncePerTurn).toContain(BLOOD_FRENZY_ID);
    expect(offered(r.state)).toBe(false);
  });
});

describe('Spawn of Sotek (c8c3-e113-42a6-b0c0)', () => {
  const melee = weapon({ kind: 'melee' });
  const damage = (s: GameState): number =>
    attackModifiers(scenario, s, {
      attacker: unit(s, WARSPAWNED),
      target: unit(s, DRYADS),
      weapon: melee,
      mode: 'fight',
    })
      .filter((m) => m.stat === 'damage' && m.source === 'Spawn of Sotek')
      .reduce((n, m) => n + m.value, 0);

  it('adds 1 Damage while wholly within 12" of friendly Skinks that are in combat', () => {
    expect(has(WARSPAWNED, SPAWN_OF_SOTEK_ID)).toBe(true);
    const s = arena({ [WARSPAWNED]: [30, 22], [SKINKS]: [30, 28], [DRYADS]: [30, 32] });
    expect(inCombat(scenario, s, unit(s, SKINKS))).toBe(true);
    expect(damage(s)).toBe(1);
    // Skinks out of combat.
    placeUnit(scenario, s, DRYADS, 55, 40);
    expect(inCombat(scenario, s, unit(s, SKINKS))).toBe(false);
    expect(damage(s)).toBe(0);
  });

  it('needs the Skinks wholly within 12"', () => {
    const s = arena({ [WARSPAWNED]: [10, 10], [SKINKS]: [30, 30], [DRYADS]: [30, 35] });
    expect(inCombat(scenario, s, unit(s, SKINKS))).toBe(true);
    expect(damage(s)).toBe(0);
  });
});

describe('Heavy-scaled Skin (3a7d-42b7-dc14-444c)', () => {
  const rend = (s: GameState, mode: 'shoot' | 'fight'): number =>
    attackModifiers(scenario, s, {
      attacker: unit(s, DRYADS),
      target: unit(s, WARSPAWNED),
      weapon: weapon({
        kind: mode === 'shoot' ? 'ranged' : 'melee',
        range: mode === 'shoot' ? 12 : 0,
      }),
      mode,
    })
      .filter((m) => m.stat === 'rend' && m.source === 'Heavy-scaled Skin')
      .reduce((n, m) => n + m.value, 0);

  it('subtracts 1 from Rend for shooting attacks that target the unit, not melee', () => {
    expect(has(WARSPAWNED, HEAVY_SCALED_SKIN_ID)).toBe(true);
    const s = arena({ [WARSPAWNED]: [30, 22], [DRYADS]: [30, 30] }, 0);
    expect(rend(s, 'shoot')).toBe(-1);
    expect(rend(s, 'fight')).toBe(0);
  });
});

describe('Thunderous Roar (8afc-87de-1b15-81ca)', () => {
  /** The start-of-combat window of the Seraphon player (player 0's window passed first). */
  function window(): GameState {
    let s = enterCombat(
      engine,
      arena({ [SCOURGE]: [30, 22], [DRYADS]: [30, 28], [ALARIELLE]: [10, 10] }),
    );
    const offered = (x: GameState): boolean => {
      const d = engine.decision(x);
      return (
        d?.kind === 'reaction' &&
        d.options.some((o) => o.ability === 'thunderousRoar' && o.unit === SCOURGE)
      );
    };
    for (let i = 0; i < 4 && !offered(s) && engine.decision(s)?.kind === 'reaction'; i++) {
      s = engine.apply(s, { t: 'pass' }).state;
    }
    expect(offered(s)).toBe(true);
    return s;
  }
  const use = {
    t: 'ability',
    unit: SCOURGE,
    abilityId: THUNDEROUS_ROAR_ID,
    target: DRYADS,
  } as const;
  const silenced = (s: GameState): boolean =>
    s.effects?.some((e) => e.id === THUNDEROUS_ROAR_ID && e.targetUnit === DRYADS) === true;
  const used = (s: GameState): boolean =>
    s.players[1].usedOncePerTurn?.includes(THUNDEROUS_ROAR_ID) === true;

  it('stops the target using commands for the turn on a 3+', () => {
    expect(has(SCOURGE, THUNDEROUS_ROAR_ID)).toBe(true);
    const r = applyUntil(engine, window(), use, (x) => silenced(x.state));
    expect(used(r.state)).toBe(true);
    expect(
      commandBlocker({ ...r.state, phase: 'hero' }, 0, 'rally', unit(r.state, DRYADS)),
    ).toContain('Thunderous Roar');
  });

  it('does nothing on a 1 or 2, and is still used up', () => {
    const r = applyUntil(engine, window(), use, (x) => !silenced(x.state) && used(x.state));
    expect(
      commandBlocker({ ...r.state, phase: 'hero' }, 0, 'rally', unit(r.state, DRYADS)) ?? '',
    ).not.toContain('Thunderous Roar');
  });
});

describe('Maim and Tear (5737-7bcf-e9d6-13f8)', () => {
  /** The state at the end of player 1's turn, the reaction frame of Maim and Tear on top. */
  function endOfTurn(at: At, damage: Record<string, number>): GameState {
    const s = arena(at);
    for (const [id, d] of Object.entries(damage)) unit(s, id).damage = d;
    s.players[0].rageDice = 0;
    s.players[1].rageDice = 0;
    s.phase = 'end';
    s.stack = [];
    // Pass the other end-of-turn prompts (Endless Growth, Vengeance of Azyr) until Maim and Tear.
    let x = engine.apply(s, { t: 'pass' }).state;
    for (let i = 0; i < 10 && !offer(x) && x.phase === 'end'; i++) {
      x = engine.apply(x, engine.defaultAction(x)).state;
    }
    return x;
  }
  const offer = (s: GameState) => {
    const d = engine.decision(s);
    return d?.kind === 'reaction'
      ? d.options.find((o) => o.ability === 'maimAndTear' && o.unit === SCAR_VETERAN)
      : undefined;
  };
  const use = {
    t: 'ability',
    unit: SCAR_VETERAN,
    abilityId: MAIM_AND_TEAR_ID,
    target: ALARIELLE,
  } as const;
  const at: At = { [SCAR_VETERAN]: [30, 22], [ALARIELLE]: [30, 28], [DRYADS]: [30, 16] };
  const dice = (r: StepResult): number[] | undefined => {
    const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Maim and Tear');
    return roll?.t === 'roll' ? roll.dice : undefined;
  };

  it('is offered against a damaged enemy Hero in combat, not a unit that is not a Hero', () => {
    expect(has(SCAR_VETERAN, MAIM_AND_TEAR_ID)).toBe(true);
    const s = endOfTurn(at, { [ALARIELLE]: 6, [DRYADS]: 2 });
    expect(offer(s)?.targets).toEqual([ALARIELLE]);
    expect(offer(endOfTurn(at, { [DRYADS]: 2 }))).toBeUndefined();
    expect(offer(endOfTurn(at, {}))).toBeUndefined();
  });

  it('drops an offer whose target was healed or left combat before the frame came up', () => {
    const s = endOfTurn(at, { [ALARIELLE]: 6 });
    expect(offer(s)).toBeDefined();
    // An earlier end-of-turn ability (Endless Growth, Huntmaster's Strike) changed the target.
    unit(s, ALARIELLE).damage = 0;
    const d = engine.decision(s);
    expect(d?.kind === 'reaction' && d.options.filter((o) => o.ability === 'maimAndTear')).toEqual(
      [],
    );
    expect(() => engine.apply(s, use)).toThrow();
    expect(() => engine.apply(s, { t: 'pass' })).not.toThrow();
  });

  it('rolls one dice per damage point and deals 1 mortal damage for each 5+', () => {
    const s = endOfTurn(at, { [ALARIELLE]: 6 });
    expect(offer(s)).toBeDefined();
    const hit = applyUntil(
      engine,
      s,
      use,
      (x) => (dice(x) ?? []).filter((d) => d >= 5).length >= 1,
    );
    expect(dice(hit)).toHaveLength(6);
    expect(hit.events.some((e) => e.t === 'damage' && e.source === 'Maim and Tear')).toBe(true);
    const none = applyUntil(engine, s, use, (x) => (dice(x) ?? [5]).every((d) => d < 5));
    expect(unit(none.state, ALARIELLE).damage).toBe(6);
  });
});

describe('Frenzied by Blood (b53e-fafe-e5d8-eb99)', () => {
  const damage = (s: GameState, name: string): number =>
    attackModifiers(scenario, s, {
      attacker: unit(s, SCOURGE),
      target: unit(s, DRYADS),
      weapon: weapon({
        kind: 'melee',
        name,
        abilities: name.startsWith('Carnosaur') ? [{ t: 'companion' }] : [],
      }),
      mode: 'fight',
    })
      .filter((m) => m.source === 'Frenzied by Blood')
      .reduce((n, m) => n + m.value, 0);

  it('adds 1 Damage to Companion weapons within 6" of a damaged enemy unit', () => {
    expect(has(SCOURGE, FRENZIED_BY_BLOOD_ID)).toBe(true);
    const s = arena({ [SCOURGE]: [30, 22], [DRYADS]: [30, 28] });
    expect(damage(s, "Carnosaur's Massive Jaws")).toBe(0);
    unit(s, DRYADS).damage = 1;
    expect(damage(s, "Carnosaur's Massive Jaws")).toBe(1);
    // Not the other weapons.
    expect(damage(s, 'Sunstone Spear')).toBe(0);
    // Not beyond 6".
    placeUnit(scenario, s, DRYADS, 30, 40);
    expect(damage(s, "Carnosaur's Massive Jaws")).toBe(0);
  });

  it('also applies against a unit that had models slain this turn', () => {
    const s = arena({ [SCOURGE]: [30, 22], [DRYADS]: [30, 28] });
    expect(damage(s, "Carnosaur's Massive Jaws")).toBe(0);
    s.effects = [
      {
        id: SLAIN_THIS_TURN_ID,
        name: 'Models slain',
        sourceUnit: DRYADS,
        targetUnit: DRYADS,
        owner: 0,
        expires: 'turn',
      },
    ];
    expect(damage(s, "Carnosaur's Massive Jaws")).toBe(1);
  });
});

describe('Alpha Predator (ec96-1ed3-0e01-13c3)', () => {
  it('is on the Scourge Oldblood; rage tokens are not modelled so it has no effect (I129)', () => {
    expect(has(SCOURGE, ALPHA_PREDATOR_ID)).toBe(true);
  });
});
