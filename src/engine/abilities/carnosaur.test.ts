/**
 * The Carnosaur heroes (task M5u): Battle Damaged, and the Damaged reading it shares with the
 * other abilities. The old battletome's Terror, Spearhead of the Charge, Blood Frenzy, Maim and
 * Tear, Spawn of Sotek and Heavy-scaled Skin went with it (D1a). Readings:
 * docs/RULES-DECISIONS.md I128.
 */
import { describe, expect, it } from 'vitest';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { usedWeapon } from '../combat.js';
import { createEngine, createScenario, type GameState, type UnitId } from '../index.js';
import { isDamaged, profileOf } from '../query.js';
import { editable, keepOnly, placeUnit, startGame } from '../test-helpers.js';
import { BATTLE_DAMAGED_OLDBLOOD_ID, BATTLE_DAMAGED_SCAR_VETERAN_ID } from './seraphon.js';

/** Not a legal list (the test places units by hand): both Carnosaurs and a Saurus unit. */
const CARNOSAURS: ArmyList = {
  id: 'carnosaur-fixture',
  title: 'Carnosaur fixture',
  faction: 'seraphon',
  formation: 'Thunderquake Warhost',
  spellLore: 'Lore of Celestial Manipulation',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: [
    { name: 'Saurus Oldblood on Carnosaur', regiment: 0, general: true },
    { name: 'Saurus Scar-Veteran on Carnosaur', regiment: 0 },
    { name: 'Saurus Warriors', regiment: 1 },
  ],
  placeholder: true,
};

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, CARNOSAURS]);
const engine = createEngine(scenario);

const OLDBLOOD = '1:0';
const SCAR_VETERAN = '1:1';
const WARRIORS = '1:2';

/** The Carnosaur's jaws: the weapon Battle Damaged changes. */
const JAWS = "Carnosaur's Jaws and Claws";

function arena(at: Record<string, [number, number]>): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  s.active = 1;
  return s;
}

const unit = (s: GameState, id: UnitId) => s.units[id]!;
const has = (id: UnitId, abilityId: string): boolean =>
  profileOf(scenario, unit(arena({ [id]: [30, 22] }), id)).abilities.some(
    (a) => a.id === abilityId,
  );

describe('Battle Damaged (Carnosaur)', () => {
  const cases: [string, UnitId][] = [
    [BATTLE_DAMAGED_OLDBLOOD_ID, OLDBLOOD],
    [BATTLE_DAMAGED_SCAR_VETERAN_ID, SCAR_VETERAN],
  ];
  for (const [id, who] of cases) {
    it(`Carnosaur's Jaws and Claws has 4 Attacks from 10 damage points (${id})`, () => {
      const s = arena({ [who]: [30, 22] });
      const u = unit(s, who);
      expect(has(who, id)).toBe(true);
      const jaws = profileOf(scenario, u).weapons.find((x) => x.name === JAWS)!;
      expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual(jaws.attacks);
      u.damage = 9;
      expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual(jaws.attacks);
      u.damage = 10;
      expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual({ n: 0, sides: 0, plus: 4 });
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
    const jaws = profileOf(scenario, u).weapons.find((x) => x.name === JAWS)!;
    u.damage = 9;
    expect(isDamaged(u)).toBe(true);
    expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual(jaws.attacks);
    u.damage = 10;
    expect(isDamaged(u)).toBe(true);
    expect(usedWeapon(scenario, s, u, jaws).attacks).toEqual({ n: 0, sides: 0, plus: 4 });
  });
});
