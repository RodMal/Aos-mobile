/**
 * Seraphon passive abilities (task M4f, revised for the November 2026 battletome in D1):
 * Starspawned, Selfless Protectors, Revivifying Energies, Ordered Cohorts, Thick Scales and Battle
 * Damaged; and the activated abilities of task M4h (their effects; who may use them is in
 * `../seraphonActive.ts`). Hand-written and keyed by BSData id. Readings: docs/RULES-DECISIONS.md
 * I100 to I105 and D1.
 *
 * D1: the ids marked "gone" below are no longer in the data (OGP 7dc28bc). They are not
 * registered, so the code that still reads them never fires; D1b deletes it.
 */
import type { Weapon } from '../../data/profile.js';
import { CELESTIAL_CONDUIT_ID } from '../../rules/factions/conduit.js';
import { FRENZIED_BY_BLOOD_ID, SLAIN_THIS_TURN_ID } from '../../rules/factions/frenziedByBlood.js';
import { THUNDEROUS_ROAR_ID } from '../../rules/factions/thunderousRoar.js';
import { TERROR_OLDBLOOD_ID, TERROR_SCAR_VETERAN_ID } from '../../rules/factions/terror.js';
import {
  COMBAT_RANGE,
  hasKeyword,
  isDamaged,
  profileOf,
  unitWhollyWithin,
  unitsOf,
  unitsWithin,
} from '../query.js';
import type { GameState, Scenario, UnitState } from '../types.js';
import { abilitiesOf, addEffect, registerAbility } from './effects.js';
import { SACRED_EDIFICE_ID, sacredEdificeModifiers } from '../factionTerrainActive.js';
import { STARSPAWNED_ID } from '../starspawned.js';
import { battleDamaged } from './sylvaneth.js';
import type { AbilityDefinition } from './types.js';

/** Gone (D1). */
export const BRUTAL_BLOWS_ID = '786b-b219-e23-42f8';
/** Gone (D1): the new Scaled Protectors (0c76-2101-7a61-c56c) is an activated ability. */
export const SCALED_PROTECTORS_ID = '3ffa-e9b3-901b-8d06';
/** Beastmaster's id is now Arcane Receptivity (D1), which is not in the app yet. */
export const BEASTMASTER_ID = '5e50-d938-39d2-19a6';
/** Thick Scales (Kroxigor, Kroxigor Warspawned). */
export const THICK_SCALES_IDS: readonly string[] = ['c452-58ba-e612-df07', '0570-cf1b-37ea-1473'];
export const SELFLESS_PROTECTORS_ID = 'e49d-3d7e-2eee-a5e0';
export const REVIVIFYING_ENERGIES_ID = '15e-ebba-9386-bd1a';
export const ORDERED_COHORTS_ID = '4181-bbd5-a4d8-1f59';

// M5u: the Carnosaur heroes (the Scourge Oldblood has Battle Damaged only) and the Warspawned.
export { TERROR_OLDBLOOD_ID, TERROR_SCAR_VETERAN_ID };
export const BATTLE_DAMAGED_OLDBLOOD_ID = 'f265-5dc2-cdbe-1c';
export const BATTLE_DAMAGED_SCAR_VETERAN_ID = '54d8-ccde-c517-d7d3';
export const BATTLE_DAMAGED_SCOURGE_ID = '5366-1a5f-db65-4cca';
/** Gone (D1), with Terror, Blood Frenzy, Spawn of Sotek, Heavy-scaled Skin and Maim and Tear. */
export const SPEARHEAD_OF_THE_CHARGE_ID = '8045-180d-4bf9-e99e';
export const BLOOD_FRENZY_ID = 'c752-b71f-2543-e942';
export const SPAWN_OF_SOTEK_ID = 'c8c3-e113-42a6-b0c0';
export const HEAVY_SCALED_SKIN_ID = '3a7d-42b7-dc14-444c';
const CARNOSAUR_JAWS = "Carnosaur's Massive Jaws";
const CARNOSAUR_JAWS_AND_CLAWS = "Carnosaur's Jaws and Claws";
export const SPEARHEAD_RANGE = 18;

// M5y: the Scar-Veteran's Maim and Tear and the Scourge Oldblood's own abilities.
export const MAIM_AND_TEAR_ID = '5737-7bcf-e9d6-13f8';
export const ALPHA_PREDATOR_ID = 'ec96-1ed3-0e01-13c3';
export { THUNDEROUS_ROAR_ID, FRENZIED_BY_BLOOD_ID, SLAIN_THIS_TURN_ID };
export const FRENZIED_RANGE = 6;

// M4h: activated abilities. Gone (D1): Venomite Swarm, Ark of Sotek, Star-venom, Celestial Conduit.
export const VENOMITE_SWARM_ID = 'cf2e-d237-9320-1105';
export const SCRY_THE_STARS_ID = 'b8a5-8e24-ad08-d213';
export const COATL_FAMILIAR_ID = '2302-6d4-c346-7bc6';
export const ARK_OF_SOTEK_ID = '714c-4cb6-fce8-6ef9';
export const ARMOUR_CRUNCHER_ID = 'f6fe-3e8d-dd90-00b8';
export const STAR_VENOM_ID = 'c71d-2217-fcf1-6110';
export const HIDDEN_HUNTERS_ID = 'c78e-71e9-a948-fb09';
export const CHAMELEON_AMBUSH_ID = '4a89-1c50-df0e-4b2b';
export { CELESTIAL_CONDUIT_ID };
/** An effect (not an ability): the target had damage allocated by the unit's Dartpipe this turn. */
export const DARTPIPE_DAMAGE_ID = 'star-venom:dartpipe-damage';

const isFriend = (scenario: Scenario, source: UnitState, unit: UnitState): boolean =>
  unit.owner === source.owner && !profileOf(scenario, unit).isFactionTerrain;

export const SERAPHON_PASSIVES: AbilityDefinition[] = [
  // The first damage point of each phase is ignored by `applyStarspawned` (starspawned.ts).
  { id: STARSPAWNED_ID, name: 'Starspawned', kind: 'passive', bsdata: true },
  {
    id: SELFLESS_PROTECTORS_ID,
    name: 'Selfless Protectors',
    kind: 'passive',
    bsdata: true,
    // "While any friendly Seraphon Infantry Heroes are within this unit's combat range, both this
    // unit and those Seraphon Infantry Heroes have Ward (5+)." (The source is offered itself: it
    // needs such a Hero in range, another unit than itself.)
    auraGrants: (source, unit, scenario, state) => {
      if (!isFriend(scenario, source, unit)) return {};
      const protectedHero = (o: UnitState): boolean =>
        o.id !== source.id &&
        o.status === 'battlefield' &&
        hasKeyword(scenario, o, 'SERAPHON') &&
        hasKeyword(scenario, o, 'INFANTRY') &&
        hasKeyword(scenario, o, 'HERO') &&
        unitsWithin(scenario, source, o, COMBAT_RANGE);
      if (unit.id === source.id) {
        return unitsOf(state, source.owner).some(protectedHero) ? { ward: 5 } : {};
      }
      return protectedHero(unit) ? { ward: 5 } : {};
    },
  },
  // "Each time a friendly Seraphon unit wholly within 12" of this unit uses the 'Rally' command,
  // you can make 3 additional rally rolls of D6." Read by `rally` (`revivifyingRallyRolls`).
  { id: REVIVIFYING_ENERGIES_ID, name: 'Revivifying Energies', kind: 'passive', bsdata: true },
  {
    id: ORDERED_COHORTS_ID,
    name: 'Ordered Cohorts',
    kind: 'passive',
    bsdata: true,
    // "Add 1 to save rolls for this unit while it has not charged in the same turn."
    defenceModifiers: (self) =>
      self.charged ? [] : [{ stat: 'save', value: 1, source: 'Ordered Cohorts' }],
  },
  ...THICK_SCALES_IDS.map((id): AbilityDefinition => ({
    id,
    name: 'Thick Scales',
    kind: 'passive',
    bsdata: true,
    // "Subtract 1 from the Rend characteristic of ranged weapons used for shooting attacks that
    // target this unit."
    defenceModifiers: (_self, sit) =>
      sit.mode === 'shoot' ? [{ stat: 'rend', value: -1, source: 'Thick Scales' }] : [],
  })),
  battleDamaged(BATTLE_DAMAGED_OLDBLOOD_ID, CARNOSAUR_JAWS_AND_CLAWS, 4),
  battleDamaged(BATTLE_DAMAGED_SCAR_VETERAN_ID, CARNOSAUR_JAWS_AND_CLAWS, 4),
  battleDamaged(BATTLE_DAMAGED_SCOURGE_ID, CARNOSAUR_JAWS, 2),
  // Alpha Predator: rage tokens (Primal Rage) are not modelled, so it has nothing to keep (I129).
  { id: ALPHA_PREDATOR_ID, name: 'Alpha Predator', kind: 'passive', bsdata: true },
  {
    id: FRENZIED_BY_BLOOD_ID,
    name: 'Frenzied by Blood',
    kind: 'passive',
    bsdata: true,
    // "Add 1 to the Damage characteristic of this unit's Companion weapons while it is within 6"
    // of any damaged enemy units or ... enemy units that had any models slain in the same turn."
    offenceModifiers: (self, sit, scenario, state) =>
      sit.weapon.abilities.some((a) => a.t === 'companion') &&
      unitsOf(state, self.owner === 0 ? 1 : 0).some(
        (e) =>
          e.status === 'battlefield' &&
          (isDamaged(e) ||
            (state.effects ?? []).some(
              (x) => x.id === SLAIN_THIS_TURN_ID && x.targetUnit === e.id,
            )) &&
          unitsWithin(scenario, self, e, FRENZIED_RANGE),
      )
        ? [{ stat: 'damage', value: 1, source: 'Frenzied by Blood', appliesToCompanion: true }]
        : [],
  },
];

/**
 * Revivifying Energies: 3 more rally rolls when `unit` (a friendly Seraphon unit) rallies wholly
 * within 12" of a Bearer of it (the Bearer itself included). Once, however many Bearers reach it
 * (Rule of One, as I128).
 */
export function revivifyingRallyRolls(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): number {
  if (!hasKeyword(scenario, unit, 'SERAPHON')) return 0;
  const reached = unitsOf(state, unit.owner).some(
    (b) =>
      b.status === 'battlefield' &&
      profileOf(scenario, b).abilities.some((a) => a.id === REVIVIFYING_ENERGIES_ID) &&
      (b.id === unit.id || unitWhollyWithin(scenario, b, unit, 12)),
  );
  return reached ? 3 : 0;
}

/**
 * The activated abilities of M4h. Their options and resolution are in `../seraphonActive.ts`;
 * what lasts is here: Scry the Stars' ward, Armour Cruncher's -1 to saves and Star-venom's -1 to
 * wound rolls. Celestial Conduit's bonus is read by objective control (`conduit.ts`).
 */
export const SERAPHON_ACTIVATED: AbilityDefinition[] = [
  {
    id: SCRY_THE_STARS_ID,
    name: 'Scry the Stars',
    kind: 'activated',
    bsdata: true,
    effectGrants: () => ({ ward: 5 }),
  },
  { id: COATL_FAMILIAR_ID, name: 'Coatl Familiar', kind: 'activated', bsdata: true },
  {
    id: ARMOUR_CRUNCHER_ID,
    name: 'Armour Cruncher',
    kind: 'activated',
    bsdata: true,
    effectModifiers: (eff, sit) =>
      eff.targetUnit === sit.target.id
        ? [{ stat: 'save', value: -1, source: 'Armour Cruncher' }]
        : [],
  },
  // The effect that stops commands is read by `silencedByRoar` (rules/factions/thunderousRoar.ts).
  { id: THUNDEROUS_ROAR_ID, name: 'Thunderous Roar', kind: 'activated', bsdata: true },
];

/**
 * Records that the Hunters' Dartpipe allocated damage to `target`, for Star-venom (any damage
 * points from the attacks made with it this turn). Mutates `state`.
 */
export function recordDartpipeDamage(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  weapon: Weapon,
  target: UnitState,
): void {
  if (weapon.name !== 'Dartpipe') return;
  if (!abilitiesOf(scenario, attacker).some((a) => a.id === STAR_VENOM_ID)) return;
  if (
    (state.effects ?? []).some(
      (e) =>
        e.id === DARTPIPE_DAMAGE_ID && e.sourceUnit === attacker.id && e.targetUnit === target.id,
    )
  ) {
    return;
  }
  addEffect(state, {
    id: DARTPIPE_DAMAGE_ID,
    name: 'Dartpipe damage',
    sourceUnit: attacker.id,
    targetUnit: target.id,
    owner: attacker.owner,
    expires: 'turn',
  });
}

/**
 * Realmshaper Engine (faction terrain, M4m; D1): Sacred Edifice. Focused Realmshaping is not in
 * the app yet.
 */
export const SERAPHON_TERRAIN: AbilityDefinition[] = [
  {
    id: SACRED_EDIFICE_ID,
    name: 'Sacred Edifice',
    kind: 'activated',
    bsdata: true,
    terrainModifiers: (terrain, sit, scenario, state) =>
      sit.mode === 'fight'
        ? sacredEdificeModifiers(terrain, sit.attacker, sit.target, scenario, state)
        : [],
  },
];

for (const def of SERAPHON_PASSIVES) registerAbility(def);
for (const def of SERAPHON_ACTIVATED) registerAbility(def);
for (const def of SERAPHON_TERRAIN) registerAbility(def);
