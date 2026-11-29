/**
 * M5t: the Seraphon wizards' plan (the Seraphon research notes in docs/research), one test per behaviour,
 * keyed by BSData id: mortal-wound spells on enemies that hold back, Celestial Doom first,
 * Arcane Vassal, and the Slann's unbinds kept for the enemy's combat spells.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { ARCANE_VASSAL_ID } from '../rules/factions/kroak.js';
import { chooseAction } from './baseline.js';
import {
  CELESTIAL_DELIVERANCE_ID,
  CELESTIAL_DOOM_ID,
  arcaneVassalAction,
  holdingBack,
  mortalSpellTarget,
  seraphonMagicAction,
  seraphonUnbind,
} from './seraphonMagic.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const KROAK = '0:0';
const WARRIORS = '0:5';
const STARSEER = '0:6';
const ALARIELLE = '1:0';
const BELTHANOS = '1:1';
const DRYADS = '1:6';
/** Jade Thorns (Lore of the Deepwood): +1 to wound in combat, a combat buff. */
const JADE_THORNS_ID = '97df-e136-9fb4-5aca';
/** Summon Aethervoid Pendulum: a utility spell for this purpose. */
const SUMMON_PENDULUM_ID = '678b-96e1-66bb-1de8';

function arena(at: Record<string, [number, number]>, active: 0 | 1 = 0): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  s.active = active;
  s.phase = 'hero';
  s.stack = [];
  s.round = 2;
  s.effects = [];
  for (const u of Object.values(s.units)) {
    u.castsUsed = 0;
    u.abilitiesUsed = [];
  }
  s.players[0].spellsAttempted = [];
  s.players[1].spellsAttempted = [];
  return s;
}

describe('Kroak: mortal-wound spells on enemies that hold back (M5t)', () => {
  it('picks the enemy no friendly unit is near over one the blocks can reach', () => {
    const s = arena({
      [KROAK]: [44, 22],
      [WARRIORS]: [36, 22],
      [DRYADS]: [30, 22],
      [BELTHANOS]: [44, 3],
    });
    expect(holdingBack(scenario, s, 0, s.units[BELTHANOS]!)).toBe(true);
    expect(holdingBack(scenario, s, 0, s.units[DRYADS]!)).toBe(false);
    expect(mortalSpellTarget(scenario, s, 0, [DRYADS, BELTHANOS])).toBe(BELTHANOS);
    // Without one holding back, the most valuable.
    placeUnit(scenario, s, BELTHANOS, 34, 30);
    expect(mortalSpellTarget(scenario, s, 0, [DRYADS, BELTHANOS])).toBe(BELTHANOS);
    placeUnit(scenario, s, BELTHANOS, 44, 3);
    // In the hero phase the NPC casts Celestial Deliverance at it.
    expect(seraphonMagicAction(engine, s, 0)).toMatchObject({
      abilityId: CELESTIAL_DELIVERANCE_ID,
      target: BELTHANOS,
    });
  });
});

describe('Celestial Doom before the mortal-wound spells (M5t)', () => {
  it('the Starseer strips the ward of the warded target first, then Kroak casts', () => {
    const s = arena({ [KROAK]: [44, 22], [STARSEER]: [40, 22], [ALARIELLE]: [40, 6] });
    expect(seraphonMagicAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: STARSEER,
      abilityId: CELESTIAL_DOOM_ID,
      target: ALARIELLE,
    });
    expect(chooseAction(engine, s)).toMatchObject({ abilityId: CELESTIAL_DOOM_ID });
    s.effects = [
      {
        id: CELESTIAL_DOOM_ID,
        name: 'Celestial Doom',
        sourceUnit: STARSEER,
        targetUnit: ALARIELLE,
        owner: 0,
        expires: 'turn',
      },
    ];
    expect(seraphonMagicAction(engine, s, 0)).toMatchObject({
      unit: KROAK,
      abilityId: CELESTIAL_DELIVERANCE_ID,
      target: ALARIELLE,
    });
  });
});

describe('Arcane Vassal (M5t)', () => {
  it('casts through the Starseer when that brings an enemy holding back into range', () => {
    const s = arena({ [KROAK]: [56, 22], [STARSEER]: [42, 22], [BELTHANOS]: [24, 22] });
    expect(holdingBack(scenario, s, 0, s.units[BELTHANOS]!)).toBe(true);
    expect(arcaneVassalAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: KROAK,
      abilityId: ARCANE_VASSAL_ID,
      target: STARSEER,
    });
    // With the enemy in Kroak's own range there is no need.
    placeUnit(scenario, s, BELTHANOS, 56, 6);
    expect(arcaneVassalAction(engine, s, 0)).toBeNull();
  });
});

describe("Kroak's unbinds go on the enemy's combat spells (M5t)", () => {
  function casting(abilityId: string, kroakCastsUsed: number): GameState {
    const s = arena({ [KROAK]: [44, 22], [STARSEER]: [40, 22], [ALARIELLE]: [30, 22] }, 1);
    s.units[KROAK]!.castsUsed = kroakCastsUsed;
    s.stack = [
      { t: 'spell', unit: ALARIELLE, abilityId, roll: 8 },
      {
        t: 'reaction',
        player: 0,
        options: [
          { ability: 'unbind', unit: KROAK, cost: 0 },
          { ability: 'unbind', unit: STARSEER, cost: 0 },
        ],
        trigger: `spell:${ALARIELLE}:x`,
      },
    ];
    return s;
  }
  const options = (s: GameState) => {
    const top = s.stack[s.stack.length - 1]!;
    return top.t === 'reaction' ? top.options : [];
  };

  it('Kroak unbinds a combat buff; a utility spell goes to the Starseer', () => {
    const buff = casting(JADE_THORNS_ID, 0);
    expect(seraphonUnbind(engine, buff, options(buff))).toEqual({
      t: 'ability',
      unit: KROAK,
      abilityId: 'unbind',
    });
    const summon = casting(SUMMON_PENDULUM_ID, 0);
    expect(seraphonUnbind(engine, summon, options(summon))).toMatchObject({ unit: STARSEER });
    // Kroak alone, on his last attempt: he keeps it for a combat spell.
    const last = casting(SUMMON_PENDULUM_ID, 2);
    const onlyKroak = options(last).filter((o) => o.unit === KROAK);
    expect(seraphonUnbind(engine, last, onlyKroak)).toEqual({ t: 'pass' });
    expect(seraphonUnbind(engine, casting(JADE_THORNS_ID, 2), onlyKroak)).toMatchObject({
      unit: KROAK,
    });
  });
});
