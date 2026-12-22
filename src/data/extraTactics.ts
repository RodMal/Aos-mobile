/**
 * Battle tactic cards newer than the pinned data. Hand-written from the printed card; one goes
 * once `pnpm data:extract` brings it in under the same name (`TACTIC_CARDS` drops it by itself).
 *
 * Scorched Earth: December 2026 update, from the picture of the card the owner supplied on
 * 2026-12-22. It has no BSData id yet, so it has one of its own.
 */
export const SCORCHED_EARTH_ID = 'extra-scorched-earth';

export const EXTRA_TACTIC_CARDS = [
  {
    id: SCORCHED_EARTH_ID,
    name: 'Scorched Earth',
    sections: [
      {
        name: 'Card',
        text: 'Set Ablaze (Once Per Turn (Army), End of Your Turn): Pick up to 3 friendly units that have not used an **^^Attack^^** ability this turn. No more than 1 of those units can have been set up this turn. For each unit picked, pick 1 non-**^^Faction Terrain^^** terrain feature or objective which that unit is contesting to be a target. For the rest of the battle, you have set the target **ablaze**.',
      },
      {
        name: 'Affray',
        text: 'Smoulder:\nYou complete this battle tactic at the end of your turn if there are 3 different terrain features or objectives that you have set **ablaze** and at least 2 are not within friendly territory.',
      },
      {
        name: 'Strike',
        text: "Ignite:\nYou complete this battle tactic at the end of your turn if you control every Place of Power on the battlefield and you have used the 'Activate Place of Power' ability this turn.",
      },
      {
        name: 'Domination',
        text: 'Incinerate:\nYou complete this battle tactic at the end of your turn if every non-**^^Faction Terrain^^** terrain features and objectives that are not within friendly territory have been set **ablaze** by you.',
      },
    ],
  },
];
