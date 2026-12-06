/**
 * The Carnosaur heroes (task M5u): Battle Damaged, Thunderous Roar, Frenzied by Blood and Alpha
 * Predator. One test group per BSData id. Readings: docs/RULES-DECISIONS.md I128. (Terror,
 * Spearhead of the Charge, Blood Frenzy, Spawn of Sotek, Heavy-scaled Skin and Maim and Tear are
 * gone from the data since D1.)
 */
import { describe, expect, it } from 'vitest';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { attackModifiers } from '../../rules/core/modifiers.js';
import { usedWeapon } from '../combat.js';
import { commandBlocker } from '../../rules/core/commands.js';
import { createEngine, createScenario, type GameState, type UnitId } from '../index.js';
import { isDamaged, profileOf } from '../query.js';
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
  SLAIN_THIS_TURN_ID,
  THUNDEROUS_ROAR_ID,
  BATTLE_DAMAGED_OLDBLOOD_ID,
  BATTLE_DAMAGED_SCAR_VETERAN_ID,
  BATTLE_DAMAGED_SCOURGE_ID,
} from './seraphon.js';

/** Not a legal list (the test places units by hand): every Carnosaur and a Warspawned unit. */
const CARNOSAURS: ArmyList = {
  id: 'carnosaur-fixture',
  title: 'Carnosaur fixture',
  faction: 'seraphon',
  formation: 'Swiftfeather Warhost',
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

describe('Battle Damaged (Carnosaur; D1)', () => {
  const cases: [string, UnitId, string, number][] = [
    [BATTLE_DAMAGED_OLDBLOOD_ID, OLDBLOOD, "Carnosaur's Jaws and Claws", 4],
    [BATTLE_DAMAGED_SCAR_VETERAN_ID, SCAR_VETERAN, "Carnosaur's Jaws and Claws", 4],
    [BATTLE_DAMAGED_SCOURGE_ID, SCOURGE, "Carnosaur's Massive Jaws", 2],
  ];
  for (const [id, who, name, attacks] of cases) {
    it(`${name} has ${attacks} Attacks from 10 damage points (${id})`, () => {
      const s = arena({ [who]: [30, 22] });
      const u = unit(s, who);
      expect(has(who, id)).toBe(true);
      const jaws = profileOf(scenario, u).weapons.find((x) => x.name === name)!;
      expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual(jaws.attacks);
      u.damage = 9;
      expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual(jaws.attacks);
      u.damage = 10;
      expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual({ n: 0, sides: 0, plus: attacks });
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
    const jaws = profileOf(scenario, u).weapons.find(
      (x) => x.name === "Carnosaur's Jaws and Claws",
    )!;
    u.damage = 9;
    expect(isDamaged(u)).toBe(true);
    expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual(jaws.attacks);
    u.damage = 10;
    expect(isDamaged(u)).toBe(true);
    expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual({ n: 0, sides: 0, plus: 4 });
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
