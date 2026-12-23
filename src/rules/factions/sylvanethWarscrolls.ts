/**
 * The always-on Sylvaneth abilities outside the built-in list (SY1): warscroll passives, the
 * Outcasts formation, the Spellsinger and Aspect of Harvestboon enhancements and the passives of
 * the Vengeful Skullroot and the Gladewyrm. Hand-written from data/factions/sylvaneth.json and
 * keyed by BSData id; readings from I800 in docs/RULES-DECISIONS.md. The built-in list's own
 * passives are in `engine/abilities/sylvaneth.ts`.
 */
import type { Weapon } from '../../data/profile.js';
import { registerAbility } from '../../engine/abilities/effects.js';
import { wizardLevelOf } from '../../engine/abilities/magic.js';
import { battleDamaged } from '../../engine/abilities/sylvaneth.js';
import { inCreepingOvergrowth } from '../../engine/overgrowth.js';
import { COMBAT_RANGE, inCombat, profileOf, unitsWithin } from '../../engine/query.js';
import type { Scenario, UnitState } from '../../engine/types.js';

/** Hunter's Endurance: the Kurnoth Hunters with Scythes, Greatswords, Greatbows, and Scourge of Aqshy. */
export const HUNTERS_ENDURANCE_IDS = [
  'ed9e-7392-f36e-3260',
  '2f9d-273b-980e-b172',
  '9219-635f-351c-f331',
  '1758-fc91-da9f-235d',
] as const;
/** Battle Damaged (Sweeping Blows): Treelord Ancient, Treelord Ancient (Scourge of Aqshy), Treelord. */
export const SWEEPING_BLOWS_DAMAGED_IDS = [
  '5146-6142-ca4d-8e',
  '7976-8eb8-5085-9928',
  '72ad-d57-fafa-aacb',
] as const;
/** Forest Fighters: Gossamid Archers, Revenant Seekers, Spiterider Lancers. */
export const FOREST_FIGHTERS_IDS = [
  'cef9-71fd-e86b-d0cc',
  'c2a3-ddfb-c07e-afc8',
  '68bd-9bd4-adf8-d92b',
] as const;
export const YLTHARI_ID = '101e-5567-db50-0559';
export const BITTERNESS_ID = 'a840-8d30-6631-0323';
export const KARTHAEN_ID = 'e2b7-4be7-f3aa-66ed';
export const FLEET_OF_FOOT_ID = '6701-0849-f9de-e747';
export const GRACEFUL_LEAPS_ID = '66e3-fc63-291a-5e1b';
export const PAIN_INDUCED_FRENZY_ID = '3fa7-6b88-bc43-4613';
export const WAYPIPERS_DANCE_ID = 'cfe2-4d56-64ae-1b9a';
export const HARVESTBOON_ID = 'dde3-2eee-c142-a925';
export const SPELLSINGER_ID = '8895-1649-9758-bb80';
export const FEAR_OF_THE_DEEPWOODS_ID = 'f18a-6e1-a8c9-c743';
export const VENGEFUL_TERRORS_ID = '5bcb-ab51-54de-ea16';
export const FEED_ON_ELDRITCH_ENERGY_ID = '53a0-e0ae-79f3-a625';

/** Ylthari's model in Ylthari's Guardians, and Karthaen's in Skaeth's Wild Hunt (warscroll order). */
export const YLTHARI_MODEL = 3;
export const KARTHAEN_MODEL = 4;
const FOREST_FIGHTERS_RANGE = 2;
const GRACEFUL_LEAPS_BONUS = 3;
const VENGEFUL_TERRORS_RANGE = 6;
const ENCHANTED_GLADE_WEAPONS = 'Enchanted Glade Weapons';

for (const id of HUNTERS_ENDURANCE_IDS) {
  registerAbility({
    id,
    name: "Hunter's Endurance",
    kind: 'passive',
    bsdata: true,
    defenceModifiers: (self, _sit, scenario, state) =>
      inCreepingOvergrowth(scenario, state, self, self.owner, true)
        ? [{ stat: 'rend', value: -1, source: "Hunter's Endurance" }]
        : [],
  });
}

for (const id of SWEEPING_BLOWS_DAMAGED_IDS)
  registerAbility(battleDamaged(id, 'Sweeping Blows', 3));

for (const id of FOREST_FIGHTERS_IDS) {
  registerAbility({
    id,
    name: 'Forest Fighters',
    kind: 'passive',
    bsdata: true,
    coherencyRange: FOREST_FIGHTERS_RANGE,
  });
}

/** Wizard (1) while the unit's named model is on the battlefield; the engine removes it last (I801). */
const wizardModel = (id: string, name: string, model: number): void =>
  registerAbility({
    id,
    name,
    kind: 'passive',
    bsdata: true,
    keepsModel: model,
    wizardLevel: (unit) => (unit.status === 'battlefield' && unit.models[model]?.alive ? 1 : 0),
  });
wizardModel(YLTHARI_ID, 'Ylthari', YLTHARI_MODEL);
wizardModel(KARTHAEN_ID, 'Karthaen', KARTHAEN_MODEL);

registerAbility({
  id: BITTERNESS_ID,
  name: 'Bitterness of the Soul',
  kind: 'passive',
  bsdata: true,
  offenceModifiers: (self, sit) => {
    if (sit.weapon.name.trim() !== ENCHANTED_GLADE_WEAPONS) return [];
    // A returned model is alive again, so it is not counted (the designer's note).
    const slain = self.models.filter((m) => !m.alive).length;
    return slain > 0 ? [{ stat: 'damage', value: slain, source: 'Bitterness of the Soul' }] : [];
  },
});

registerAbility({
  id: FLEET_OF_FOOT_ID,
  name: 'Fleet of Foot',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({
    runAndShoot: true,
    runAndCharge: true,
    retreatAndShoot: true,
    retreatAndCharge: true,
  }),
});

registerAbility({
  id: GRACEFUL_LEAPS_ID,
  name: 'Graceful Leaps',
  kind: 'passive',
  bsdata: true,
  pileInBonus: GRACEFUL_LEAPS_BONUS,
  pilesInThroughEnemyModels: true,
});

registerAbility({
  id: PAIN_INDUCED_FRENZY_ID,
  name: 'Pain-Induced Frenzy',
  kind: 'passive',
  bsdata: true,
  weaponFor: (unit: UnitState, weapon: Weapon): Weapon => {
    if (!unit.charged || weapon.kind !== 'melee') return weapon;
    if (weapon.abilities.some((a) => a.t === 'crit2Hits')) return weapon;
    return {
      ...weapon,
      abilities: [...weapon.abilities, { t: 'crit2Hits' }],
      abilityText: [...weapon.abilityText, 'Crit (2 Hits)'],
    };
  },
});

registerAbility({
  id: WAYPIPERS_DANCE_ID,
  name: "Waypiper's Dance",
  kind: 'passive',
  bsdata: true,
  offenceModifiers: (self, sit, scenario, state) =>
    sit.weapon.kind === 'melee' && !self.charged && inCombat(scenario, state, self)
      ? [{ stat: 'damage', value: 1, source: "Waypiper's Dance" }]
      : [],
});

registerAbility({
  id: HARVESTBOON_ID,
  name: 'Aspect of Harvestboon',
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit, scenario, state) =>
    inCreepingOvergrowth(scenario, state, unit, unit.owner, true) ? { moveBonus: 2 } : {},
});

const isWizard = (scenario: Scenario, unit: UnitState): boolean =>
  wizardLevelOf(scenario, unit) > 0;

registerAbility({
  id: SPELLSINGER_ID,
  name: 'Spellsinger',
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit, scenario) => (isWizard(scenario, unit) ? { castingRollBonus: 1 } : {}),
  unbindLevel: (unit, scenario) => (isWizard(scenario, unit) ? 0 : 1),
});

// Fear of The Deepwoods (Outcasts formation): the range is read in `creepingDreadHeroRange`.
registerAbility({
  id: FEAR_OF_THE_DEEPWOODS_ID,
  name: 'Fear of The Deepwoods',
  kind: 'passive',
  bsdata: true,
});

registerAbility({
  id: VENGEFUL_TERRORS_ID,
  name: 'Vengeful Terrors',
  kind: 'passive',
  bsdata: true,
  areaModifiers: (source, sit, scenario) =>
    sit.attacker.owner !== source.owner &&
    unitsWithin(scenario, source, sit.attacker, VENGEFUL_TERRORS_RANGE)
      ? [{ stat: 'hit', value: -1, source: 'Vengeful Terrors' }]
      : [],
});

registerAbility({
  id: FEED_ON_ELDRITCH_ENERGY_ID,
  name: 'Feed on Eldritch Energy',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    unit.owner !== source.owner &&
    !profileOf(scenario, unit).isFactionTerrain &&
    unitsWithin(scenario, source, unit, COMBAT_RANGE)
      ? { castingRollBonus: -1, unbindBonus: -1, chantingBonus: -1, banishBonus: -1 }
      : {},
});
