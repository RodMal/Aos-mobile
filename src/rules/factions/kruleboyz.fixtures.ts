/** Shared helpers of the Kruleboyz tests (KB3 to KB6): the kit of the Lumineth tests. */
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { KRULEBOYZ_EXTENSION, layStanding, useActivated, usableNow } from './kruleboyzCore.js';
import { coreKit, type LuminethKit } from './lumineth.fixtures.js';
export { notes, registersWarscrolls } from './khazaliteHolds.fixtures.js';

/** The given units as one army (the list need not be legal), against Sylvaneth or `foe`. */
export function krewKit(
  units: ArmyList['units'],
  extra: Partial<ArmyList> = {},
  foe: ArmyList = SYLVANETH_LORDS_OF_THE_CLAN,
): LuminethKit {
  const list: ArmyList = {
    id: 'kb-test',
    title: 'Kruleboyz test',
    faction: 'kruleboyz',
    formation: 'Middul Finga',
    spellLore: 'Lore of the Swamp',
    manifestationLore: 'Manifestations of Gorkamorka',
    tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
    units,
    ...extra,
  };
  return coreKit(
    { extension: KRULEBOYZ_EXTENSION, layStanding, useActivated, usableNow },
    list,
    foe,
  );
}
