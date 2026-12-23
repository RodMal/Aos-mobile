/** Shared helpers of the Idoneth Deepkin tests (ID4 to ID7): the kit of the Lumineth tests. */
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { layTides } from './idoneth.js';
import { IDONETH_EXTENSION, layStanding, useActivated, usableNow } from './idonethCore.js';
import { coreKit, type LuminethKit } from './lumineth.fixtures.js';
export { notes } from './khazaliteHolds.fixtures.js';

/** The given units as one army (the list need not be legal), against Sylvaneth or `foe`. */
export function idonethKit(
  units: ArmyList['units'],
  extra: Partial<ArmyList> = {},
  foe: ArmyList = SYLVANETH_LORDS_OF_THE_CLAN,
): LuminethKit {
  const list: ArmyList = {
    id: 'id-test',
    title: 'Idoneth test',
    faction: 'idoneth-deepkin',
    formation: 'Akhelian Beastmasters',
    spellLore: 'Lore of the Deeps',
    manifestationLore: 'Lore of the Abyss',
    tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
    units,
    ...extra,
  };
  return coreKit(
    {
      extension: IDONETH_EXTENSION,
      layStanding: (ctx, player) => {
        layStanding(ctx, player);
        layTides(ctx, player);
      },
      useActivated,
      usableNow,
    },
    list,
    foe,
  );
}
