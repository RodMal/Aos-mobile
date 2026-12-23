/**
 * Abilities that follow a shot pick "an enemy unit" in the shooting phase. Enemy faction terrain
 * can be shot at, but it is a unit only in the combat phase (owner ruling I832), so none of them
 * takes effect on it. Each case is checked against an ordinary enemy unit too.
 */
import { describe, expect, it } from 'vitest';
import type { FactionSlug } from '../../data/catalog.js';
import { builtInLists, SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import type { Ctx } from '../../engine/ctx.js';
import { runPackHooks } from '../../engine/extensions.js';
import { createEngine, createScenario } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';

const TERRAIN = '1:terrain';

const CASES: [FactionSlug, string, string, string?][] = [
  ['daughters-of-khaine', 'Blood Stalkers', 'Heartseekers'],
  ['daughters-of-khaine', 'Bloodwrack Shrine', 'Agonising Spasms'],
  ['ogor-mawtribes', 'Huskard on Thundertusk', "Winter's Cruelty", 'Ice Blast'],
  ['ogor-mawtribes', 'Mantrapper', 'Trapped!'],
  ['ogor-mawtribes', 'Bloodpelt Hunter', "The First Shot's Mine!"],
  ['seraphon', 'Hunters of Huanchi', 'Envenomed and Entangled', 'Bolas or Dartpipe'],
  ['seraphon', 'Spawn of Chotec', 'Scorching Splash'],
  ['blades-of-khorne', 'Skull Cannon', 'Gruesome Bombardment'],
  ['cities-of-sigmar', 'Ironweld Great Cannon', 'Relentless Bombardment'],
  ['disciples-of-tzeentch', 'Flamers of Tzeentch', 'Capricious Wyrdflame'],
  ['disciples-of-tzeentch', 'Exalted Flamer of Tzeentch', 'Unnatural Heat'],
  ['khazalite-holds', 'Clangunners with Thrundok Rifles', 'Thrundok Hail'],
  ['khazalite-holds', 'Clangunners with Thrundrin Shotcannons', 'Blasted and Dazed'],
  ['khazalite-holds', 'Auric Hearthguard', 'Molten Rockbolts'],
];

/** Whether the ability took effect on, or is offered against, the unit shot at (any of 12 dice). */
function reaches(faction: FactionSlug, name: string, ability: string, weapon: string | undefined) {
  const base = builtInLists().find((l) => l.faction === faction)!;
  const list: ArmyList = { ...base, units: [{ name, regiment: 0, general: true }] };
  const scenario = createScenario([list, SYLVANETH_LORDS_OF_THE_CLAN]);
  const engine = createEngine(scenario);
  return (at: 'terrain' | 'unit'): boolean => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = editable(startGame(engine, seed));
      const target = at === 'terrain' ? TERRAIN : '1:0';
      keepOnly(s, ['0:0', '1:0', TERRAIN]);
      placeUnit(scenario, s, '0:0', 20, 10);
      placeUnit(scenario, s, '1:0', 20, 20);
      placeUnit(scenario, s, TERRAIN, 28, 14);
      s.phase = 'shooting';
      s.active = 0;
      s.stack = [];
      s.units['0:0']!.shot = true;
      const used = weapon ?? profileOf(scenario, s.units['0:0']!).weapons[0]!.name;
      const events: GameEvent[] = [
        {
          t: 'attacks',
          attacker: '0:0',
          target,
          weapon: used,
          mode: 'shoot',
          attacks: 3,
          hits: 3,
          crits: 0,
          wounds: 3,
          unsaved: 3,
          mortal: 0,
          damage: 3,
          warded: 0,
          dice: { hit: [], wound: [], save: [], ward: [] },
        },
        { t: 'damage', unit: target, amount: 3, slain: 1, destroyed: false, source: name },
      ];
      const ctx: Ctx = { scenario, s, events, rng: new RngCursor(seed) };
      runPackHooks(ctx, 'afterAction');
      const hit = (s.effects ?? []).some(
        (e) => e.targetUnit === target && e.name.startsWith(ability),
      );
      const offered = engine
        .unitOptions(s, '0:0')
        .some((o) => o.t === 'ability' && o.name.startsWith(ability) && o.targets.includes(target));
      if (hit || offered) return true;
    }
    return false;
  };
}

describe('abilities that follow a shot leave enemy faction terrain alone (owner, I832)', () => {
  for (const [faction, name, ability, weapon] of CASES) {
    it(`${ability} (${name})`, () => {
      const on = reaches(faction, name, ability, weapon);
      expect(on('unit')).toBe(true);
      expect(on('terrain')).toBe(false);
    });
  }
});
