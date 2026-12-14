/**
 * The registered definitions of the manifestation abilities (M4l): the modifiers and grants of
 * Mechanisms of Time (Decrease Time Flow), Pull of the Nadir and Bound for the Great Oubliette
 * (the Move reduction), and the abilities whose behaviour lives in the engine. Kept apart from
 * `manifestations.ts` (helpers and constants) so that `damage.ts` can import those without
 * pulling in the registry.
 */
import type { Modifier } from '../../rules/core/modifiers.js';
import { hasKeyword, profileOf, unitWhollyWithin, unitsWithin } from '../query.js';
import { registerAbility } from './effects.js';
import {
  ARCANE_PASSAGE_ID,
  DEATHLY_PASSAGE_ID,
  HARBINGER_ID,
  SOUL_DRAIN_ID,
  TRANSLOCATION_ID,
  TRAVERSE_ID,
  ARCANE_PREDATOR_ID,
  BLINDING_LIGHT_ID,
  BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
  BOUNTEOUS_HEALING_ID,
  BURNING_UP_ID,
  DEVOURER_OF_MAGICS_ID,
  DANCING_BLADES_ID,
  MECHANISMS_AREA,
  MECHANISMS_OF_TIME_ID,
  MORBID_DETONATION_ID,
  MULTIPLE_PARTS_ID,
  NADIR_RANGE,
  NECROTIC_VORTEX_ID,
  PULL_OF_THE_NADIR_ID,
  RAVENING_HUNGER_ID,
  RESTORED_VIGOUR_ID,
  TENDRILS_ID,
  WILD_FORM_ID,
} from './manifestations.js';
import type { AbilityDefinition } from './types.js';

export const MANIFESTATION_ABILITIES: AbilityDefinition[] = [
  {
    // Decrease Time Flow: -1 to hit rolls for attacks that target the owner's Wizards that are
    // wholly within 12" of the Cogs. (Increase Time Flow, the charge re-roll, is `timeFlowReroll`.)
    id: MECHANISMS_OF_TIME_ID,
    name: 'Mechanisms of Time',
    kind: 'activated',
    bsdata: true,
    effectModifiers: (effect, sit, scenario, state): Modifier[] => {
      if (effect.data?.mode !== 'decrease') return [];
      const source = state.units[effect.sourceUnit];
      if (!source || source.status !== 'battlefield') return [];
      const target = sit.target;
      if (target.owner !== effect.owner || !hasKeyword(scenario, target, 'WIZARD')) return [];
      return unitWhollyWithin(scenario, source, target, MECHANISMS_AREA)
        ? [{ stat: 'hit', value: -1, source: 'Decrease Time Flow' }]
        : [];
    },
  },
  { id: DANCING_BLADES_ID, name: 'Dancing Blades', kind: 'passive', bsdata: true },
  {
    id: PULL_OF_THE_NADIR_ID,
    name: 'Pull of the Nadir',
    kind: 'passive',
    bsdata: true,
    // Every unit within 3" of the Sun, friendly and enemy, but not the Sun itself.
    areaModifiers: (source, sit, scenario): Modifier[] =>
      sit.target.id !== source.id &&
      !profileOf(scenario, sit.target).isFactionTerrain &&
      unitsWithin(scenario, source, sit.target, NADIR_RANGE)
        ? [{ stat: 'save', value: -1, source: 'Pull of the Nadir' }]
        : [],
  },
  { id: MORBID_DETONATION_ID, name: 'Morbid Detonation', kind: 'activated', bsdata: true },
  { id: NECROTIC_VORTEX_ID, name: 'Necrotic Vortex', kind: 'passive', bsdata: true },
  {
    // "Subtract a number of inches equal to the roll from the target's Move characteristic for the
    // rest of the turn": the effect carries the roll.
    id: BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
    name: 'Bound for the Great Oubliette',
    kind: 'activated',
    bsdata: true,
    effectGrants: (effect) => ({ moveBonus: -Number(effect.data?.amount ?? 0) }),
  },
  { id: MULTIPLE_PARTS_ID, name: 'Multiple Parts', kind: 'passive', bsdata: true },
  // Primal Energy and Krondspine Incarnate (DK16): the behaviour is in the engine.
  { id: BURNING_UP_ID, name: 'Burning Up', kind: 'passive', bsdata: true },
  { id: RESTORED_VIGOUR_ID, name: 'Restored Vigour', kind: 'activated', bsdata: true },
  { id: BOUNTEOUS_HEALING_ID, name: 'Bounteous Healing', kind: 'activated', bsdata: true },
  { id: RAVENING_HUNGER_ID, name: 'Ravening Hunger', kind: 'activated', bsdata: true },
  { id: DEVOURER_OF_MAGICS_ID, name: 'Devourer of Magics', kind: 'activated', bsdata: true },
  { id: WILD_FORM_ID, name: 'Wild Form', kind: 'passive', bsdata: true },
  // Twilit Sorceries (DK16b): the behaviour is in the engine.
  { id: TENDRILS_ID, name: 'Tendrils of Light and Shadow', kind: 'passive', bsdata: true },
  { id: BLINDING_LIGHT_ID, name: 'Blinding Light', kind: 'passive', bsdata: true },
  { id: ARCANE_PASSAGE_ID, name: 'Arcane Passage', kind: 'activated', bsdata: true },
  { id: ARCANE_PREDATOR_ID, name: 'Arcane Predator', kind: 'passive', bsdata: true },
  // Forbidden Power (DK16c): the behaviour is in the engine.
  { id: HARBINGER_ID, name: 'Harbinger of Horror', kind: 'activated', bsdata: true },
  { id: TRAVERSE_ID, name: 'Traverse the Tides of Death', kind: 'activated', bsdata: true },
  { id: TRANSLOCATION_ID, name: 'Phantasmal Translocation', kind: 'activated', bsdata: true },
  { id: SOUL_DRAIN_ID, name: 'Ensnaring Soul-drain', kind: 'passive', bsdata: true },
  { id: DEATHLY_PASSAGE_ID, name: 'Deathly Passage', kind: 'activated', bsdata: true },
  ...[
    'ba4a-41ff-85b6-17e7',
    '7f8e-f2c5-2638-f35d',
    '676c-91fa-8432-ee8d',
    '86da-767f-a1d7-9b8a',
  ].map((id): AbilityDefinition => ({
    id,
    name: 'Multiple Parts',
    kind: 'passive',
    bsdata: true,
  })),
];

for (const def of MANIFESTATION_ABILITIES) registerAbility(def);
