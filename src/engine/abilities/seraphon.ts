/**
 * Seraphon passive abilities (task M4f): Brutal Blows, Starspawned, Scaled Protectors,
 * Beastmaster, Selfless Protectors, Revivifying Energies and Ordered Cohorts; and the activated
 * abilities of task M4h (their effects; who may use them is in `../seraphonActive.ts`).
 * Hand-written and keyed by BSData id. Readings: docs/RULES-DECISIONS.md I100 to I105.
 */
import type { Weapon } from '../../data/profile.js';
import { contestedObjective } from '../../rules/core/objectives.js';
import { CELESTIAL_CONDUIT_ID } from '../../rules/factions/conduit.js';
import { FRENZIED_BY_BLOOD_ID, SLAIN_THIS_TURN_ID } from '../../rules/factions/frenziedByBlood.js';
import { THUNDEROUS_ROAR_ID } from '../../rules/factions/thunderousRoar.js';
import { TERROR_OLDBLOOD_ID, TERROR_SCAR_VETERAN_ID } from '../../rules/factions/terror.js';
import {
  aliveCount,
  aliveIndices,
  COMBAT_RANGE,
  hasKeyword,
  inCombat,
  isDamaged,
  profileOf,
  unitWhollyWithin,
  unitsOf,
  unitsWithin,
} from '../query.js';
import type { GameState, Scenario, UnitState } from '../types.js';
import { abilitiesOf, addEffect, registerAbility } from './effects.js';
import {
  FIERCE_GUARDIANS_ID,
  POWER_UNLEASHED_ID,
  fierceGuardiansModifiers,
} from '../factionTerrainActive.js';
import { STARSPAWNED_ID } from '../starspawned.js';
import { battleDamaged } from './sylvaneth.js';
import type { AbilityDefinition } from './types.js';

export const BRUTAL_BLOWS_ID = '786b-b219-e23-42f8';
export const SCALED_PROTECTORS_ID = '3ffa-e9b3-901b-8d06';
export const BEASTMASTER_ID = '5e50-d938-39d2-19a6';
export const SELFLESS_PROTECTORS_ID = 'e49d-3d7e-2eee-a5e0';
export const REVIVIFYING_ENERGIES_ID = '15e-ebba-9386-bd1a';
export const ORDERED_COHORTS_ID = '4181-bbd5-a4d8-1f59';

// M5u: the Carnosaur heroes (the Scourge Oldblood has Battle Damaged only) and the Warspawned.
export { TERROR_OLDBLOOD_ID, TERROR_SCAR_VETERAN_ID };
export const BATTLE_DAMAGED_OLDBLOOD_ID = 'f265-5dc2-cdbe-1c';
export const BATTLE_DAMAGED_SCAR_VETERAN_ID = '54d8-ccde-c517-d7d3';
export const BATTLE_DAMAGED_SCOURGE_ID = '5366-1a5f-db65-4cca';
export const SPEARHEAD_OF_THE_CHARGE_ID = '8045-180d-4bf9-e99e';
export const BLOOD_FRENZY_ID = 'c752-b71f-2543-e942';
export const SPAWN_OF_SOTEK_ID = 'c8c3-e113-42a6-b0c0';
export const HEAVY_SCALED_SKIN_ID = '3a7d-42b7-dc14-444c';
const CARNOSAUR_JAWS = "Carnosaur's Massive Jaws";
export const SPEARHEAD_RANGE = 18;

// M5y: the Scar-Veteran's Maim and Tear and the Scourge Oldblood's own abilities.
export const MAIM_AND_TEAR_ID = '5737-7bcf-e9d6-13f8';
export const ALPHA_PREDATOR_ID = 'ec96-1ed3-0e01-13c3';
export { THUNDEROUS_ROAR_ID, FRENZIED_BY_BLOOD_ID, SLAIN_THIS_TURN_ID };
export const FRENZIED_RANGE = 6;

// M4h: activated abilities.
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
  {
    id: BRUTAL_BLOWS_ID,
    name: 'Brutal Blows',
    kind: 'passive',
    bsdata: true,
    offenceModifiers: (_self, sit) =>
      sit.mode === 'fight' && aliveCount(sit.target) >= 10
        ? [{ stat: 'damage', value: 1, source: 'Brutal Blows' }]
        : [],
  },
  // The first damage point of each phase is ignored by `applyStarspawned` (starspawned.ts).
  { id: STARSPAWNED_ID, name: 'Starspawned', kind: 'passive', bsdata: true },
  {
    id: SCALED_PROTECTORS_ID,
    name: 'Scaled Protectors',
    kind: 'passive',
    bsdata: true,
    passiveGrants: () => ({ ignoreSaveModifiers: true }),
  },
  {
    id: BEASTMASTER_ID,
    name: 'Beastmaster',
    kind: 'passive',
    bsdata: true,
    auraGrants: (source, unit, scenario) =>
      isFriend(scenario, source, unit) &&
      hasKeyword(scenario, unit, 'SERAPHON') &&
      (hasKeyword(scenario, unit, 'CAVALRY') || hasKeyword(scenario, unit, 'MONSTER')) &&
      unitWhollyWithin(scenario, source, unit, 12)
        ? { moveBonus: 2 }
        : {},
  },
  {
    id: SELFLESS_PROTECTORS_ID,
    name: 'Selfless Protectors',
    kind: 'passive',
    bsdata: true,
    // The unit has the ward while a friendly Slann is in its combat range, and so does each
    // such Slann. (The source is offered itself: it needs a Slann in range.)
    auraGrants: (source, unit, scenario, state) => {
      if (!isFriend(scenario, source, unit)) return {};
      if (unit.id === source.id) {
        return unitsOf(state, source.owner).some(
          (o) => hasKeyword(scenario, o, 'SLANN') && unitsWithin(scenario, source, o, COMBAT_RANGE),
        )
          ? { ward: 5 }
          : {};
      }
      return hasKeyword(scenario, unit, 'SLANN') &&
        unitsWithin(scenario, source, unit, COMBAT_RANGE)
        ? { ward: 5 }
        : {};
    },
  },
  {
    id: REVIVIFYING_ENERGIES_ID,
    name: 'Revivifying Energies',
    kind: 'passive',
    bsdata: true,
    // Late: "already has Ward (6+)" looks at every other source (printed, aura, effect), and
    // this ability's own 6+ is not among them (I102).
    lateAuraGrants: (source, unit, scenario, _state, current) => {
      if (
        !isFriend(scenario, source, unit) ||
        !hasKeyword(scenario, unit, 'SERAPHON') ||
        !hasKeyword(scenario, unit, 'INFANTRY') ||
        !unitWhollyWithin(scenario, source, unit, 12)
      ) {
        return {};
      }
      return { ward: current.ward === 6 ? 5 : 6 };
    },
  },
  {
    id: ORDERED_COHORTS_ID,
    name: 'Ordered Cohorts',
    kind: 'passive',
    bsdata: true,
    defenceModifiers: (self, _sit, scenario, state) => {
      const alive = aliveIndices(self);
      if (alive.length === 0) return [];
      const every = alive.every((i) => {
        const o = contestedObjective(scenario, self, i, state);
        return o !== null && state.objectives.find((x) => x.id === o.id)?.controller === self.owner;
      });
      return every ? [{ stat: 'save', value: 1, source: 'Ordered Cohorts' }] : [];
    },
  },
  // M5u. Terror is read by objective control (`rules/factions/terror.ts`).
  { id: TERROR_OLDBLOOD_ID, name: 'Terror', kind: 'passive', bsdata: true },
  { id: TERROR_SCAR_VETERAN_ID, name: 'Terror', kind: 'passive', bsdata: true },
  battleDamaged(BATTLE_DAMAGED_OLDBLOOD_ID, CARNOSAUR_JAWS, 2),
  battleDamaged(BATTLE_DAMAGED_SCAR_VETERAN_ID, CARNOSAUR_JAWS, 2),
  battleDamaged(BATTLE_DAMAGED_SCOURGE_ID, CARNOSAUR_JAWS, 2),
  {
    id: SPEARHEAD_OF_THE_CHARGE_ID,
    name: 'Spearhead of the Charge',
    kind: 'passive',
    bsdata: true,
    // "If this unit charged this turn, add 1 to charge rolls for friendly Saurus units while they
    // are wholly within 18" of this unit for the rest of the turn."
    // Rule of One (I128): a unit gets the +1 once, however many Oldbloods reach it; the first
    // qualifying Oldblood in unit order is the one that applies.
    auraGrants: (source, unit, scenario, state) => {
      const reaches = (from: UnitState): boolean =>
        from.status === 'battlefield' &&
        from.charged &&
        isFriend(scenario, from, unit) &&
        hasKeyword(scenario, unit, 'SAURUS') &&
        profileOf(scenario, from).abilities.some((a) => a.id === SPEARHEAD_OF_THE_CHARGE_ID) &&
        (unit.id === from.id || unitWhollyWithin(scenario, from, unit, SPEARHEAD_RANGE));
      if (!reaches(source)) return {};
      for (const id of state.unitOrder) {
        if (id === source.id) break;
        if (reaches(state.units[id]!)) return {};
      }
      return { chargeRollModifier: 1 };
    },
  },
  {
    id: SPAWN_OF_SOTEK_ID,
    name: 'Spawn of Sotek',
    kind: 'passive',
    bsdata: true,
    // "Add 1 to the Damage characteristic of this unit's melee weapons while this unit is wholly
    // within 12" of any friendly Skink Infantry or Skink Cavalry units in combat."
    offenceModifiers: (self, sit, scenario, state) =>
      sit.mode === 'fight' &&
      unitsOf(state, self.owner).some(
        (o) =>
          o.id !== self.id &&
          hasKeyword(scenario, o, 'SKINK') &&
          (hasKeyword(scenario, o, 'INFANTRY') || hasKeyword(scenario, o, 'CAVALRY')) &&
          unitWhollyWithin(scenario, o, self, 12) &&
          inCombat(scenario, state, o),
      )
        ? [{ stat: 'damage', value: 1, source: 'Spawn of Sotek' }]
        : [],
  },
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
  {
    id: HEAVY_SCALED_SKIN_ID,
    name: 'Heavy-scaled Skin',
    kind: 'passive',
    bsdata: true,
    // "Subtract 1 from the Rend characteristic of ranged weapons used for shooting attacks that
    // target this unit."
    defenceModifiers: (_self, sit) =>
      sit.mode === 'shoot' ? [{ stat: 'rend', value: -1, source: 'Heavy-scaled Skin' }] : [],
  },
];

/**
 * The activated abilities of M4h. Their options and resolution are in `../seraphonActive.ts`;
 * what lasts is here: Scry the Stars' ward, Armour Cruncher's -1 to saves and Star-venom's -1 to
 * wound rolls. Celestial Conduit's bonus is read by objective control (`conduit.ts`).
 */
export const SERAPHON_ACTIVATED: AbilityDefinition[] = [
  { id: VENOMITE_SWARM_ID, name: 'Venomite Swarm', kind: 'activated', bsdata: true },
  { id: CELESTIAL_CONDUIT_ID, name: 'Celestial Conduit', kind: 'activated', bsdata: true },
  {
    id: SCRY_THE_STARS_ID,
    name: 'Scry the Stars',
    kind: 'activated',
    bsdata: true,
    effectGrants: () => ({ ward: 5 }),
  },
  { id: COATL_FAMILIAR_ID, name: 'Coatl Familiar', kind: 'activated', bsdata: true },
  { id: ARK_OF_SOTEK_ID, name: 'Ark of Sotek', kind: 'activated', bsdata: true },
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
  {
    id: BLOOD_FRENZY_ID,
    name: 'Blood Frenzy',
    kind: 'activated',
    bsdata: true,
    // Strike-first for the rest of the turn, after a 3+ (`seraphonActive.ts`).
    effectGrants: () => ({ keywords: ['STRIKE-FIRST'] }),
  },
  { id: MAIM_AND_TEAR_ID, name: 'Maim and Tear', kind: 'activated', bsdata: true },
  // The effect that stops commands is read by `silencedByRoar` (rules/factions/thunderousRoar.ts).
  { id: THUNDEROUS_ROAR_ID, name: 'Thunderous Roar', kind: 'activated', bsdata: true },
  {
    id: STAR_VENOM_ID,
    name: 'Star-venom',
    kind: 'activated',
    bsdata: true,
    // "subtract 1 from wound rolls for the target's combat attacks"
    effectModifiers: (eff, sit) =>
      eff.targetUnit === sit.attacker.id && sit.mode === 'fight'
        ? [{ stat: 'wound', value: -1, source: 'Star-venom' }]
        : [],
  },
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

/** Realmshaper Engine (faction terrain, M4m): Fierce Guardians and Power Unleashed. */
export const SERAPHON_TERRAIN: AbilityDefinition[] = [
  {
    id: FIERCE_GUARDIANS_ID,
    name: 'Fierce Guardians',
    kind: 'passive',
    bsdata: true,
    terrainModifiers: (terrain, sit, scenario) =>
      sit.mode === 'fight'
        ? fierceGuardiansModifiers(terrain, sit.attacker, sit.target, scenario)
        : [],
  },
  { id: POWER_UNLEASHED_ID, name: 'Power Unleashed', kind: 'activated', bsdata: true },
];

for (const def of SERAPHON_PASSIVES) registerAbility(def);
for (const def of SERAPHON_ACTIVATED) registerAbility(def);
for (const def of SERAPHON_TERRAIN) registerAbility(def);
