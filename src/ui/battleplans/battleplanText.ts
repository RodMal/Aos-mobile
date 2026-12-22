/**
 * What each battleplan does, in the app's own words: how it scores and its twist, as the rules in
 * `src/rules/battleplans/` play it (keep the two in step). Pure text, shown on the battleplan
 * drawer and in the new-game form.
 */
import type { BattleplanId } from '../../data/battlefield.js';
import type { GameState } from '../../engine/index.js';
import { covetedPairForRound } from '../../rules/battleplans/whatsYoursIsOurs.js';

/** The names of the realm objective types. */
export const OBJECTIVE_KINDS: Record<string, string> = {
  'golden-lions': 'Golden Lions',
  'sun-seekers': 'Sun Seekers',
  'scions-of-the-comet': 'Scions of the Comet',
  heldenhain: 'Heldenhain',
};

export interface BattleplanTwist {
  name: string;
  /** Who uses it and when. */
  when: string;
  text: string;
}

export interface BattleplanText {
  /** Scored at the end of each of your turns. */
  scoring: string[];
  twists: BattleplanTwist[];
}

const ONE = '3 VP if you control at least 1 objective';
const TWO = '3 VP if you control 2 or more objectives';
const MORE = '4 VP if you control more objectives than your opponent';

export const BATTLEPLAN_TEXT: Record<BattleplanId, BattleplanText> = {
  'into-the-fire': {
    scoring: [ONE, TWO, MORE],
    twists: [
      {
        name: 'Secure the Gateway',
        when: 'Always on',
        text: "While you control the Place of Power in your territory, your units' melee weapons have Anti-charge (+1 Rend) while they contest an objective you control.",
      },
      {
        name: 'Determined Defenders',
        when: 'While you are the underdog',
        text: 'Add 3 to the control scores of your units that are wholly outside enemy territory.',
      },
    ],
  },
  'bloodstained-coasts': {
    scoring: [
      ONE,
      TWO,
      'Battle round 1: 4 VP if you control more objectives than your opponent',
      'From battle round 2: 4 VP if you control an objective your opponent controlled at the start of the turn',
    ],
    twists: [
      {
        name: 'Emberstone Cache',
        when: 'Your hero phase, from battle round 2, once per turn',
        text: 'Pick one of your units contesting an objective you control. It gains 1 emberstone sliver.',
      },
      {
        name: 'Emberstone-Augmented Weapons',
        when: 'Any combat phase, from battle round 2',
        text: 'Pick one of your units with a sliver that charged this turn. Its combat attacks get +1 to hit or +1 to wound for the rest of the turn. The underdog then removes the slivers from that unit only; otherwise you remove them from all your units.',
      },
    ],
  },
  'avalanche-of-ash': {
    scoring: [
      ONE,
      TWO,
      MORE,
      '3 VP if at most 1 objective is left and you control a terrain feature in enemy territory',
      '7 VP if no objectives are left and you control more terrain features than your opponent',
    ],
    twists: [
      {
        name: 'Collapsing Pass',
        when: 'Start of the battle round, the underdog must use it',
        text: 'Pick an objective as the focus and choose +3 or -3. Roll a D6 for every objective and add 1 for each unit contesting it, and the +3 or -3 for the focus. On 8 or more that objective is removed for the rest of the battle.',
      },
    ],
  },
  'caverns-of-slaughter': {
    scoring: [ONE, TWO, '4 VP if you control two objectives of the same type'],
    twists: [
      {
        name: 'Shifting Passages',
        when: 'Start of the battle round, the underdog',
        text: 'Pick 2 terrain features. They become the only ones with a hidden passage.',
      },
      {
        name: 'Navigate the Tunnels',
        when: 'Your movement phase, once per turn',
        text: 'Pick one of your units wholly within 6" of a hidden passage. Set it up again wholly within 6" of the other one and more than 9" from all enemy units. It cannot move again that phase.',
      },
    ],
  },
  'whats-yours-is-ours': {
    scoring: [ONE, '3 VP if you control both objectives of the coveted pair', MORE],
    twists: [
      {
        name: 'The coveted pair',
        when: 'Every battle round',
        text: 'Golden Lions in battle rounds 1, 3 and 5; Sun Seekers in battle rounds 2 and 4.',
      },
      {
        name: 'All the Rage',
        when: 'Start of the battle round, the underdog',
        text: 'Pick Golden Lions or Sun Seekers to be the coveted pair this battle round.',
      },
    ],
  },
  'hidden-under-ash-clouds': {
    scoring: [ONE, TWO, MORE],
    twists: [
      {
        name: 'Rolling Ash-Clouds',
        when: 'While the clouds are low-lying (they are during deployment)',
        text: 'Units and manifestations cannot be set up in neutral territory, or end a move there unless they started it wholly there. Models more than 3" apart cannot see each other across neutral territory.',
      },
      {
        name: 'Low-lying or not',
        when: 'Start of the battle round, the underdog',
        text: 'Choose whether the ash-clouds are low-lying this battle round. With no underdog they stay as they are.',
      },
    ],
  },
  'warped-ruins': {
    scoring: [ONE, '3 VP if you control two objectives of the same type', MORE],
    twists: [
      {
        name: 'Set-up',
        when: 'Deployment',
        text: 'Faction terrain must be set up within 12" of another terrain feature.',
      },
      {
        name: 'Spreading Warpfire',
        when: 'Start of the battle round, the underdog must use it',
        text: 'Pick a terrain feature, within 12" of a flaming one if there is any. It is flaming for the rest of the battle. Then every unit within 6" of a flaming feature suffers D3 mortal damage.',
      },
    ],
  },
  'curse-of-the-gnaw': {
    scoring: [
      '3 VP if you control the Golden Lions objective',
      '3 VP if you control the Sun Seekers objective',
      MORE,
    ],
    twists: [
      {
        name: 'Instability',
        when: 'Always on',
        text: 'The instability level starts at 1 and goes up by 1, to a maximum of 6, each time a player activates a Place of Power.',
      },
      {
        name: 'Echoes of Blight City',
        when: 'Start of the battle round, the underdog',
        text: 'Pick an objective. Every unit contesting it, yours too, suffers mortal damage equal to the instability level, which then goes back to 1.',
      },
    ],
  },
  'seize-the-embers': {
    scoring: [
      ONE,
      'Battle round 1: 3 VP if you control 2 or more objectives',
      'From battle round 2: 3 VP if you used Back to Base Camp this turn',
      MORE,
    ],
    twists: [
      {
        name: 'Search the Ruin',
        when: 'End of your turn',
        text: 'Pick one of your units without an emberstone nugget that is contesting a Sun Seekers objective. It gains a nugget, and if you are the underdog it can move up to 6", not into combat. It cannot use Back to Base Camp or Power Through this turn.',
      },
      {
        name: 'Back to Base Camp',
        when: 'End of your turn, once per turn',
        text: 'Pick one of your units with a nugget that was not set up this turn and is contesting a Golden Lions objective. Remove its nugget.',
      },
    ],
  },
  'treacherous-ground': {
    scoring: [ONE, TWO, MORE, 'Only stable objectives count'],
    twists: [
      {
        name: 'Tread Carefully',
        when: 'Start of battle round 1, both players must use it',
        text: 'Pick an objective in your territory. It becomes unstable.',
      },
      {
        name: 'Violent Tremor',
        when: 'Start of the battle round from round 2, the underdog',
        text: 'Pick a stable and an unstable objective. They swap.',
      },
    ],
  },
  'escape-from-the-coast': {
    scoring: [ONE, TWO, MORE],
    twists: [
      {
        name: 'To the Ships!',
        when: 'Start of the battle round, the underdog',
        text: 'Pick the Heldenhain objective or a Sun Seekers objective. It is removed for the rest of the battle.',
      },
    ],
  },
  'power-of-the-realms': {
    scoring: [
      '3 VP if you control the primary objective',
      '3 VP if you control 2 or more secondary objectives',
      MORE,
    ],
    twists: [
      {
        name: 'The primary objective',
        when: 'Always on',
        text: 'The Sun Seekers objective starts as the primary objective. All others are secondary.',
      },
      {
        name: 'Arcane Charge',
        when: 'Start of the battle round, the underdog',
        text: 'Pick a Place of Power you control and draw a line to it from the primary objective. The first secondary objective the line crosses becomes the primary one.',
      },
    ],
  },
};

/** What the battleplan's twist has done so far, for the game being played. */
export function battleplanNow(
  id: BattleplanId,
  state: GameState,
  terrainName: (id: string) => string,
  objectiveName: (id: string) => string,
): string[] {
  const out: string[] = [];
  const list = (names: string[]) => (names.length > 0 ? names.join(', ') : 'none yet');
  switch (id) {
    case 'whats-yours-is-ours':
      out.push(
        `The coveted pair this battle round: ${OBJECTIVE_KINDS[covetedPairForRound(state)]}`,
      );
      break;
    case 'hidden-under-ash-clouds':
      out.push(`The ash-clouds are ${state.ashCloudsLowLying ? 'low-lying' : 'not low-lying'}`);
      break;
    case 'curse-of-the-gnaw':
      out.push(`Instability level: ${state.instabilityLevel ?? 1}`);
      break;
    case 'caverns-of-slaughter':
      out.push(`Hidden passages: ${list((state.hiddenPassageTerrain ?? []).map(terrainName))}`);
      break;
    case 'warped-ruins':
      out.push(`Flaming terrain: ${list((state.flamingTerrain ?? []).map(terrainName))}`);
      break;
    case 'treacherous-ground':
      out.push(
        `Unstable objectives: ${list(
          state.objectives.filter((o) => o.stable === false).map((o) => objectiveName(o.id)),
        )}`,
      );
      break;
    case 'power-of-the-realms':
      out.push(
        `Primary objective: ${list(
          state.objectives.filter((o) => o.primary).map((o) => objectiveName(o.id)),
        )}`,
      );
      break;
    default:
  }
  if (state.removedObjectives && state.removedObjectives.length > 0) {
    out.push(`Removed objectives: ${state.removedObjectives.map(objectiveName).join(', ')}`);
  }
  return out;
}
