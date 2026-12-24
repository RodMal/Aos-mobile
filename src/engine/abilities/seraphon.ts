/**
 * Seraphon passive abilities (task M4f): Starspawned, Selfless Protectors, Revivifying Energies,
 * Ordered Cohorts and Battle Damaged; and the activated abilities of task M4h (their effects; who
 * may use them is in `../seraphonActive.ts`). Hand-written and keyed by BSData id. Readings:
 * docs/RULES-DECISIONS.md I100 to I105. The old battletome's abilities that left the data with
 * the 2026 battletome (D1a) are removed.
 */
import { contestedObjective } from '../../rules/core/objectives.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  hasKeyword,
  profileOf,
  unitWhollyWithin,
  unitsOf,
  unitsWithin,
} from '../query.js';
import type { Scenario, UnitState } from '../types.js';
import { registerAbility } from './effects.js';
import { STARSPAWNED_ID } from '../starspawned.js';
import { battleDamaged } from './sylvaneth.js';
import type { AbilityDefinition } from './types.js';

export const SELFLESS_PROTECTORS_ID = 'e49d-3d7e-2eee-a5e0';
export const REVIVIFYING_ENERGIES_ID = '15e-ebba-9386-bd1a';
export const ORDERED_COHORTS_ID = '4181-bbd5-a4d8-1f59';

// M5u: the Carnosaur heroes.
export const BATTLE_DAMAGED_OLDBLOOD_ID = 'f265-5dc2-cdbe-1c';
export const BATTLE_DAMAGED_SCAR_VETERAN_ID = '54d8-ccde-c517-d7d3';
const CARNOSAUR_JAWS = "Carnosaur's Jaws and Claws";

// M4h: activated abilities.
export const SCRY_THE_STARS_ID = 'b8a5-8e24-ad08-d213';
export const COATL_FAMILIAR_ID = '2302-6d4-c346-7bc6';
export const ARMOUR_CRUNCHER_ID = 'f6fe-3e8d-dd90-00b8';
export const HIDDEN_HUNTERS_ID = 'c78e-71e9-a948-fb09';
export const CHAMELEON_AMBUSH_ID = '4a89-1c50-df0e-4b2b';

const isFriend = (scenario: Scenario, source: UnitState, unit: UnitState): boolean =>
  unit.owner === source.owner && !profileOf(scenario, unit).isFactionTerrain;

export const BATTLE_DAMAGED_STEGADON_ID = '358a-1736-e974-6cba';
export const BATTLE_DAMAGED_STEGADON_CHIEF_ID = 'ee1a-e075-6f04-d332';
const STEGADON_HORNS = "Stegadon's Horns and Feet";
export const BATTLE_DAMAGED_ENGINE_ID = 'fa62-d893-f4fe-2fd5';
export const BATTLE_DAMAGED_TROGLODON_ID = 'eb1a-77ee-85cb-e72d';

export const SERAPHON_PASSIVES: AbilityDefinition[] = [
  // The first damage point of each phase is ignored by `applyStarspawned` (starspawned.ts).
  { id: STARSPAWNED_ID, name: 'Starspawned', kind: 'passive', bsdata: true },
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
  // M5u.
  battleDamaged(BATTLE_DAMAGED_OLDBLOOD_ID, CARNOSAUR_JAWS, 4),
  battleDamaged(BATTLE_DAMAGED_SCAR_VETERAN_ID, CARNOSAUR_JAWS, 4),
  // D1b: 10 or more damage points, Stegadon's Horns and Feet has 4 Attacks.
  battleDamaged(BATTLE_DAMAGED_STEGADON_ID, STEGADON_HORNS, 4),
  battleDamaged(BATTLE_DAMAGED_STEGADON_CHIEF_ID, STEGADON_HORNS, 4),
  // D1g: the Engine of the Gods (Horns and Feet 4) and the Skink Oracle on Troglodon (Jaws and
  // Claws 3), from 10 damage points.
  battleDamaged(BATTLE_DAMAGED_ENGINE_ID, STEGADON_HORNS, 4),
  battleDamaged(BATTLE_DAMAGED_TROGLODON_ID, "Troglodon's Jaws and Claws", 3),
];

/**
 * The activated abilities of M4h. Their options and resolution are in `../seraphonActive.ts`;
 * what lasts is here: Scry the Stars' ward and Armour Cruncher's -1 to saves.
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
];

for (const def of SERAPHON_PASSIVES) registerAbility(def);
for (const def of SERAPHON_ACTIVATED) registerAbility(def);
