/** Lists and a setup shared by the OM6b and OM6c tests (Gutbusters). */
import type { ArmyList } from '../../data/lists.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { modelFootprint, profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, PackChoiceFrame, UnitState } from '../../engine/types.js';
import { footprintOuterRadius } from '../../geom/index.js';
import { OGOR_MAWTRIBES_EXTENSION as EXT } from './ogorMawtribes.js';

/** Every Gutbuster warscroll of OM6b and OM6c, and the Great Mawpot. */
export const OGOR_GUTBUSTERS_TEST: ArmyList = {
  id: 'test-ogor-gutbusters',
  title: 'Ogor Mawtribes: Gutbusters (test)',
  faction: 'ogor-mawtribes',
  formation: 'Hunger-Filled Tribe',
  spellLore: 'Lore of Gut Magic',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Tyrant', regiment: 0, general: true },
    { name: 'Ironguts', regiment: 0 },
    { name: 'Leadbelchers', regiment: 0 },
    { name: 'Ironblaster', regiment: 0 },
    { name: 'Slaughtermaster', regiment: 1 },
    { name: 'Cleavers', regiment: 1 },
    { name: 'Gutseers', regiment: 1 },
    { name: 'Butcher', regiment: 2 },
    { name: 'Maneaters', regiment: 2 },
    { name: 'Firebelly', regiment: 3 },
    { name: 'Gnoblars', regiment: 3 },
    { name: 'Gnoblar Scraplauncher', regiment: 3 },
  ],
  factionTerrain: 'Great Mawpot',
};

/** Opponents with a Monster that has a Rampage ability, Cavalry, Health 1 Infantry and casters. */
export const SYLVANETH_TEST: ArmyList = {
  id: 'test-sylvaneth-foes',
  title: 'Sylvaneth (test)',
  faction: 'sylvaneth',
  formation: 'Lords of the Clan',
  spellLore: 'Lore of the Deepwood',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Spirit of Durthu', regiment: 0, general: true },
    { name: 'Dryads', regiment: 0 },
    { name: "Kurnoth's Heralds", regiment: 0 },
    { name: 'Treelord Ancient', regiment: 1 },
    { name: 'Warsong Revenant', regiment: 2 },
  ],
};

export function gutSetup() {
  const scenario = createScenario([OGOR_GUTBUSTERS_TEST, SYLVANETH_TEST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    s.stack = [];
    s.active = 0;
    s.phase = 'hero';
    s.round = 2;
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const named = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 0 && u.name === name)!;
  const foe = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 1 && u.name === name)!;
  const radius = (u: UnitState) => footprintOuterRadius(modelFootprint(scenario, u, 0));
  const gapFor = (a: UnitState, b: UnitState) => radius(a) + radius(b) + 0.5;
  /** Keeps the named units (and the Great Mawpot) only. */
  const only = (s: GameState, units: UnitState[]) =>
    keepOnly(s, [
      ...units.map((u) => u.id),
      ...Object.values(s.units)
        .filter((u) => profileOf(scenario, u).isFactionTerrain)
        .map((u) => u.id),
    ]);
  const answer = (ctx: Ctx, key: string, ids: string[]): PackChoiceFrame => {
    const frame = ctx.s.stack.pop();
    if (frame?.t !== 'packChoice' || frame.key !== key) {
      throw new Error(`expected the ${key} question, got ${JSON.stringify(frame)}`);
    }
    EXT.onChoice!(ctx, frame as PackChoiceFrame, ids);
    return frame as PackChoiceFrame;
  };
  const option = (s: GameState, unit: UnitState, id: string) =>
    engine.unitOptions(s, unit.id).find((o) => o.t === 'ability' && o.abilityId === id);
  return { scenario, engine, fresh, ctxOf, named, foe, gapFor, only, answer, option };
}
