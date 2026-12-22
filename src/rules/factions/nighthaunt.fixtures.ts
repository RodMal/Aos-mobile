/** Shared helpers of the Nighthaunt tests (NH4 to NH7): the kit of the Khazalite Holds tests. */
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import type { Ctx } from '../../engine/ctx.js';
import { checkPlacement } from '../../engine/decisions.js';
import type { GameEvent, GameState, Placement, UnitId } from '../../engine/types.js';
import { packKit, type Kit } from './khazaliteHolds.fixtures.js';
import { layStanding, NIGHTHAUNT_EXTENSION, useActivated, usableNow } from './nighthauntCore.js';
export { notes, registersWarscrolls } from './khazaliteHolds.fixtures.js';

export interface NighthauntKit extends Kit {
  /** Which End of Any Turn abilities `unit` can use, with their targets. */
  atEnd(s: GameState, unit: UnitId, id: string): string[] | undefined;
  /** Ends the turn's play for player 0 and answers every question but `id`'s with "no". */
  end(s: GameState, unit: UnitId, id: string, answer: string, dice?: number[]): Ctx;
  /** The placement of `unit` with its first model at x, y and the others as they stand. */
  at(s: GameState, unit: UnitId, x: number, y: number): Placement;
  /** What is wrong with setting the unit of the top `place` frame up at x, y. */
  wrong(s: GameState, x: number, y: number): string[];
  /** The damage points `unit` has suffered through this kit's calls on `s`. */
  hurt(s: GameState, unit: UnitId): number;
  /** Runs the after-action hooks over `events`. */
  after(s: GameState, events: GameEvent[], dice?: number[]): Ctx;
}

/** The given units as one army (the list need not be legal), against Sylvaneth or `foe`. */
export function nighthauntKit(
  units: ArmyList['units'],
  extra: Partial<ArmyList> = {},
  foe: ArmyList = SYLVANETH_LORDS_OF_THE_CLAN,
): NighthauntKit {
  const list: ArmyList = {
    id: 'nh-test',
    title: 'Nighthaunt test',
    faction: 'nighthaunt',
    formation: 'Quicksilver Gheists',
    spellLore: 'Lore of the Underworlds',
    manifestationLore: 'Infernal Sorceries',
    tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
    units,
    ...extra,
  };
  const pack = { extension: NIGHTHAUNT_EXTENSION, layStanding, useActivated };
  const kit = packKit(pack, list, foe);
  const seen = new WeakMap<GameState, GameEvent[][]>();
  const plain = kit.ctx;
  kit.ctx = (s, dice, events = []) => {
    seen.set(s, [...(seen.get(s) ?? []), events]);
    return plain(s, dice, events);
  };
  const at = (s: GameState, id: UnitId, x: number, y: number): Placement => {
    const { models } = s.units[id]!;
    const first = models.find((m) => m.alive)!;
    return {
      unit: id,
      models: models.flatMap((m, i) =>
        m.alive ? [{ i, x: m.x - first.x + x, y: m.y - first.y + y, rot: m.rot }] : [],
      ),
    };
  };
  return {
    ...kit,
    at,
    atEnd: (s, id, ability) =>
      usableNow(kit.scenario, s, s.units[id]!.owner, 'end')
        .find((o) => o.unit.id === id && o.def.id === ability)
        ?.targets.map((t) => t.id),
    end(s, id, ability, answer, dice) {
      const ctx = kit.ctx(s, dice);
      NIGHTHAUNT_EXTENSION.turnEndChoices!(ctx, 0);
      for (let q = kit.question(s); q; q = kit.question(s)) {
        const wanted = q.data?.['ability'] === ability && q.data['unit'] === id;
        kit.answer(ctx, ...(wanted ? [answer] : []));
        if (wanted) return ctx;
      }
      throw new Error(`${ability} was not asked about`);
    },
    wrong(s, x, y) {
      const top = s.stack[s.stack.length - 1];
      if (top?.t !== 'place') throw new Error('nothing is waiting to be placed');
      return checkPlacement(kit.scenario, s, at(s, top.unit, x, y)).map((v) => v.message);
    },
    hurt: (s, id) =>
      (seen.get(s) ?? [])
        .flat()
        .reduce((n, e) => n + (e.t === 'damage' && e.unit === id ? e.amount : 0), 0),
    after(s, events, dice) {
      const ctx = kit.ctx(s, dice, events);
      NIGHTHAUNT_EXTENSION.afterAction!(ctx, 0);
      NIGHTHAUNT_EXTENSION.afterActionChoices!(ctx, 0);
      return ctx;
    },
  };
}
