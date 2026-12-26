/** Shared helpers of the Ironjawz tests (IJ4 to IJ7): the kit of the Lumineth tests. */
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { abilityWeapon, unitGrants } from '../../engine/abilities/effects.js';
import { profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { IRONJAWZ_EXTENSION, layStanding, useActivated, usableNow } from './ironjawzCore.js';
import { coreKit, type LuminethKit } from './lumineth.fixtures.js';
export { notes, registersWarscrolls } from './khazaliteHolds.fixtures.js';

/** The given units as one army (the list need not be legal), against Sylvaneth or `foe`. */
export function jawzKit(
  units: ArmyList['units'],
  extra: Partial<ArmyList> = {},
  foe: ArmyList = SYLVANETH_LORDS_OF_THE_CLAN,
): LuminethKit {
  const list: ArmyList = {
    id: 'ij-test',
    title: 'Ironjawz test',
    faction: 'ironjawz',
    formation: 'Ironjawz Brawl',
    spellLore: 'Lore of the Weird',
    prayerLore: 'Warbeats',
    manifestationLore: 'Manifestations of Gorkamorka',
    tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
    units,
    factionTerrain: 'Bossrokk Tower',
    ...extra,
  };
  return coreKit(
    { extension: IRONJAWZ_EXTENSION, layStanding, useActivated, usableNow },
    list,
    foe,
  );
}

export type Place = Extract<Frame, { t: 'place' }>;

/** Short ways to look at the units of `kit`. */
export function looks(kit: LuminethKit) {
  const { scenario } = kit;
  return {
    place: (s: GameState): Place => s.stack[s.stack.length - 1] as Place,
    grants: (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!),
    /** A weapon of `id` as printed and as it is now: its first melee one, or the one named. */
    weapon: (s: GameState, id: string, name?: string) => {
      const printed = profileOf(scenario, s.units[id]!).weapons.find((x) =>
        name ? x.name === name : x.kind === 'melee',
      )!;
      return { printed, now: abilityWeapon(scenario, s, s.units[id]!, printed) };
    },
    /** Two units side by side, the second near the first. */
    beside: (s: GameState, a: string, b: string, x = 20, y = 22) => {
      placeUnit(scenario, s, a, x, y);
      placeUnit(scenario, s, b, x, y + 5);
    },
    /** `unit` is picked to fight, and then its Fight ability is over. */
    declareFight: (s: GameState, unit: string) => {
      s.units[unit]!.fought = true;
      s.stack.push({ t: 'targets', unit, mode: 'fight' });
      return kit.after(s, []);
    },
    endFight: (s: GameState, events: GameEvent[] = []) => {
      s.stack = [];
      return kit.after(s, events);
    },
    /** `id` was destroyed (or lost `slain` models) by the fight of `by`. */
    killed: (s: GameState, by: string, id: string, slain = 0): GameEvent => ({
      t: 'damage',
      unit: id,
      amount: 5,
      slain: slain || 1,
      destroyed: slain === 0,
      source: `${s.units[by]!.name} (fight)`,
    }),
  };
}

/** `unit` made a charge move with these dice. */
export const charged = (unit: string, dice: number[]): GameEvent => ({
  t: 'moved',
  unit,
  kind: 'charge',
  dice,
  distance: 5,
});
