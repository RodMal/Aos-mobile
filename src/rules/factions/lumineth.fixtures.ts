/** Shared helpers of the Lumineth Realm-lords tests (LR4 to LR7): the kit of the Khazalite Holds tests. */
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { getAbility } from '../../engine/abilities/effects.js';
import { manifestationUnitId } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { checkPlacement } from '../../engine/decisions.js';
import type {
  GameEvent,
  GameState,
  Placement,
  PlayerId,
  Scenario,
  UnitId,
} from '../../engine/types.js';
import { packKit, type Kit, type KitPack } from './khazaliteHolds.fixtures.js';
import type { Usable } from './factionCore.js';
import { layStanding, LUMINETH_EXTENSION, useActivated, usableNow } from './luminethCore.js';
export { notes, registersWarscrolls } from './khazaliteHolds.fixtures.js';

export interface LuminethKit extends Kit {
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
  /** Resolves the Spell ability `id` of `caster`, its casting roll made. */
  cast(s: GameState, caster: UnitId, id: string, target?: UnitId | UnitId[], dice?: number[]): Ctx;
  /** The targets the engine offers `unit` for `ability` under its main decision (undefined: none). */
  offers(s: GameState, unit: UnitId, ability: string): string[] | undefined;
  /** Puts `owner`'s manifestation of that warscroll at x, y, summoned by `by`. */
  summon(s: GameState, warscroll: string, x: number, y: number, by: UnitId): string;
  /** Runs the after-action hooks over `events`. */
  after(s: GameState, events: GameEvent[], dice?: number[]): Ctx;
}

/** The given units as one army (the list need not be legal), against Sylvaneth or `foe`. */
export function luminethKit(
  units: ArmyList['units'],
  extra: Partial<ArmyList> = {},
  foe: ArmyList = SYLVANETH_LORDS_OF_THE_CLAN,
): LuminethKit {
  const list: ArmyList = {
    id: 'lr-test',
    title: 'Lumineth test',
    faction: 'lumineth-realm-lords',
    formation: 'Aelementor Guardians',
    spellLore: 'Lore of the Awakened Realms',
    manifestationLore: 'Manifestations of Hysh',
    tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
    units,
    ...extra,
  };
  return coreKit(
    { extension: LUMINETH_EXTENSION, layStanding, useActivated, usableNow },
    list,
    foe,
  );
}

/** What the kit needs of a faction built on `factionCore.ts`. */
export interface CorePack extends KitPack {
  usableNow: (scenario: Scenario, state: GameState, player: PlayerId, phase?: 'end') => Usable[];
}

/** The kit of `list`'s faction, whose core is `pack`, against `foe`. */
export function coreKit(pack: CorePack, list: ArmyList, foe: ArmyList): LuminethKit {
  const kit = packKit(pack, list, foe);
  const EXT = pack.extension;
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
      pack
        .usableNow(kit.scenario, s, s.units[id]!.owner, 'end')
        .find((o) => o.unit.id === id && o.def.id === ability)
        ?.targets.map((t) => t.id),
    end(s, id, ability, answer, dice) {
      const ctx = kit.ctx(s, dice);
      EXT.turnEndChoices!(ctx, 0);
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
    cast(s, caster, id, target, dice) {
      const ctx = kit.ctx(s, dice);
      const unit = s.units[caster]!;
      const targets = [target ?? []].flat().map((t) => s.units[t]!);
      getAbility(id)!.resolve!({
        ctx,
        unit,
        ...(targets[0] ? { target: targets[0] } : {}),
        ...(Array.isArray(target) ? { targets } : {}),
        roll: 8,
      });
      return ctx;
    },
    offers: (s, id, ability) =>
      kit.engine
        .unitOptions(s, id)
        .flatMap((o) => (o.t === 'ability' && o.abilityId === ability ? [o.targets] : []))[0],
    summon(s, warscroll, x, y, by) {
      const owner = s.units[by]!.owner;
      const id = manifestationUnitId(owner, warscroll);
      s.units[id] = {
        id,
        owner,
        profileId: warscroll,
        name: kit.scenario.profiles[warscroll]!.name,
        armyIndex: 99,
        models: [{ x, y, rot: 0, alive: true }],
        damage: 0,
        status: 'battlefield',
        moved: null,
        charged: false,
        shot: false,
        fought: false,
        isManifestation: true,
        summonedBy: by,
      };
      s.unitOrder.push(id);
      return id;
    },
    hurt: (s, id) =>
      (seen.get(s) ?? [])
        .flat()
        .reduce((n, e) => n + (e.t === 'damage' && e.unit === id ? e.amount : 0), 0),
    after(s, events, dice) {
      const ctx = kit.ctx(s, dice, events);
      EXT.afterAction!(ctx, 0);
      EXT.afterActionChoices!(ctx, 0);
      return ctx;
    },
  };
}
