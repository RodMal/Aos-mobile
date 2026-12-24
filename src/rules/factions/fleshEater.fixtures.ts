/** Shared helpers of the Flesh-eater Courts tests (FE4 to FE7): the kit of the Lumineth tests. */
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import type { GameState } from '../../engine/types.js';
import {
  FLESH_EATER_EXTENSION,
  layStanding,
  stateOf,
  useActivated,
  usableNow,
} from './fleshEaterCore.js';
import { turnKey } from './khazaliteCore.js';
import { coreKit, type LuminethKit } from './lumineth.fixtures.js';
export { notes, registersWarscrolls } from './khazaliteHolds.fixtures.js';

/** The given units as one army (the list need not be legal), against Sylvaneth or `foe`. */
export function courtKit(
  units: ArmyList['units'],
  extra: Partial<ArmyList> = {},
  foe: ArmyList = SYLVANETH_LORDS_OF_THE_CLAN,
): LuminethKit {
  const list: ArmyList = {
    id: 'fe-test',
    title: 'Flesh-eater Courts test',
    faction: 'flesh-eater-courts',
    formation: 'Knightly Echelon',
    spellLore: 'Lore of Madness',
    prayerLore: 'Rites of Delusion',
    manifestationLore: 'Manifested Insanity',
    tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
    units,
    ...extra,
  };
  return coreKit(
    { extension: FLESH_EATER_EXTENSION, layStanding, useActivated, usableNow },
    list,
    foe,
  );
}

/** The army believes the Delusion `id` this turn. */
export const believing = (s: GameState, id: string): void => {
  stateOf(s, 0).delusion = { id, turn: turnKey(s) };
};
