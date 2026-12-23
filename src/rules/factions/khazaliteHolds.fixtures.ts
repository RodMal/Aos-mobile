/** Shared helpers of the Khazalite Holds tests (KH4 to KH8). */
import { expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { getAbility } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type {
  Decision,
  Engine,
  GameEvent,
  PackChoiceFrame,
  Scenario,
  UnitId,
  UnitState,
} from '../../engine/types.js';
import type { EngineExtension } from '../../engine/extensions.js';
import { attackModifiers } from '../core/modifiers.js';
import { KHAZALITE_HOLDS_EXTENSION, layStanding, useActivated } from './khazaliteHolds.js';

/** Rolls the given dice first, then goes on with the state's own. */
class FirstDice extends RngCursor {
  private readonly queue: number[];
  constructor(dice: readonly number[], state: number) {
    super(state);
    this.queue = [...dice];
  }
  override int(min: number, max: number): number {
    const v = this.queue.shift();
    if (v === undefined) return super.int(min, max);
    if (v < min || v > max) throw new Error(`scripted die ${v} outside ${min}..${max}`);
    return v;
  }
}

export interface Kit {
  scenario: Scenario;
  engine: Engine;
  /** `player`'s `phase` with only `ids` on the battlefield, and nothing waiting or used. */
  fresh(ids: UnitId[], phase?: GameState['phase'], player?: 0 | 1, seed?: number): GameState;
  /** A context over `s`; `dice` are rolled in order, then the seed's own. */
  ctx(s: GameState, dice?: number[], events?: GameEvent[]): Ctx;
  /** Sets `b` up `gap` inches (or just less) from `a`, along the x axis. */
  near(s: GameState, a: UnitId, b: UnitId, gap: number, x?: number, y?: number): void;
  main(s: GameState): Decision;
  /** The ability ids `unit` is offered under its own main decision. */
  offered(s: GameState, unit: UnitId): string[];
  targetsOf(s: GameState, unit: UnitId, id: string): string[];
  /** Uses an ability and returns its context. */
  use(s: GameState, unit: UnitId, id: string, target?: UnitId, dice?: number[]): Ctx;
  /** Answers the question on top of the stack. */
  answer(ctx: Ctx, ...ids: string[]): void;
  question(s: GameState): PackChoiceFrame | undefined;
  /** An event: `attacker`'s attacks (its first weapon of that kind) damaged `target`. */
  attacks(attacker: UnitId, target: UnitId, mode?: 'fight' | 'shoot'): GameEvent;
  /** `stat:source=value` of every modifier of an attack with the attacker's first weapon. */
  mods(s: GameState, attacker: UnitId, target: UnitId, mode?: 'fight' | 'shoot'): string[];
}

/** What the kit needs of a faction built on the khazaliteCore pattern. */
export interface KitPack {
  extension: EngineExtension;
  layStanding: (ctx: Ctx, player: 0 | 1) => void;
  useActivated: (ctx: Ctx, unit: UnitId, id: string, target?: UnitId) => boolean;
}

/** The given units as one army (the list need not be legal), against Sylvaneth or `foe`. */
export function khazaliteKit(
  units: ArmyList['units'],
  extra: Partial<ArmyList> = {},
  foe?: ArmyList,
): Kit {
  const list: ArmyList = {
    id: 'kh-test',
    title: 'Khazalite test',
    faction: 'khazalite-holds',
    formation: 'War Callers',
    spellLore: 'Resonance of the Runes',
    prayerLore: 'Vulkyn Gifts',
    manifestationLore: 'Magmic Invocations',
    tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
    units,
    ...extra,
  };
  return packKit(
    { extension: KHAZALITE_HOLDS_EXTENSION, layStanding, useActivated },
    list,
    foe ?? SYLVANETH_LORDS_OF_THE_CLAN,
  );
}

/** The kit of `list`'s faction, whose rules are `pack`, against `foe`. */
export function packKit(pack: KitPack, list: ArmyList, foe: ArmyList): Kit {
  const EXT = pack.extension;
  const scenario = createScenario([list, foe]);
  const engine = createEngine(scenario);
  const unit = (s: GameState, id: UnitId): UnitState => s.units[id]!;
  const kit: Kit = {
    scenario,
    engine,
    fresh(ids, phase = 'hero', player = 0, seed = 1) {
      const s = editable(startGame(engine, seed));
      keepOnly(s, ids);
      s.stack = [];
      s.active = player;
      s.turnIndex = 0;
      s.phase = phase;
      s.effects = [];
      s.unitsDestroyedThisTurn = [];
      s.damagedInPhases = {};
      for (const p of s.players) {
        p.rageDice = 0;
        p.cp = 4;
        p.usedOncePerTurn = [];
        p.usedOncePerBattle = [];
        if (p.ext?.[EXT.packId]) p.ext[EXT.packId] = {};
      }
      for (const u of Object.values(s.units)) {
        u.fought = false;
        u.charged = false;
        u.chargeDeclared = false;
        u.abilitiesUsed = [];
        delete u.ext;
      }
      for (const o of s.objectives) o.controller = null;
      pack.layStanding(kit.ctx(s), 0);
      return s;
    },
    ctx: (s, dice = [], events = []) => ({
      scenario,
      s,
      events,
      rng: new FirstDice(dice, s.rng),
    }),
    near(s, a, b, gap, x = 20, y = 22) {
      placeUnit(scenario, s, a, x, y);
      for (let dx = 30; dx > 0; dx -= 0.1) {
        placeUnit(scenario, s, b, x + dx, y);
        if (unitDistance(scenario, unit(s, a), unit(s, b)) <= gap) return;
      }
    },
    main: (s) => ({ kind: 'main', player: s.active, phase: s.phase }),
    offered: (s, id) =>
      EXT.unitOptions!(scenario, s, unit(s, id), kit.main(s)).flatMap((o) =>
        o.t === 'ability' ? [o.abilityId] : [],
      ),
    targetsOf(s, id, abilityId) {
      const player = unit(s, id).owner;
      const o = EXT.startOfCombatOptions!(scenario, s, player).find(
        (x) => x.unit === id && x.abilityId === abilityId,
      );
      return o?.targets ?? [];
    },
    use(s, id, abilityId, target, dice) {
      const ctx = kit.ctx(s, dice);
      if (!pack.useActivated(ctx, id, abilityId, target))
        throw new Error(`${abilityId} is not known`);
      return ctx;
    },
    answer(ctx, ...ids) {
      const frame = ctx.s.stack.pop();
      if (frame?.t !== 'packChoice') throw new Error('no question is waiting');
      EXT.onChoice!(ctx, frame, ids);
    },
    question(s) {
      const top = s.stack[s.stack.length - 1];
      return top?.t === 'packChoice' ? top : undefined;
    },
    attacks: (attacker, target, mode = 'fight') => ({
      t: 'attacks',
      attacker,
      target,
      weapon: scenario.armies[Number(attacker[0]) as 0 | 1].units[
        Number(attacker.slice(2))
      ]!.profile.weapons.find((w) => w.kind === (mode === 'fight' ? 'melee' : 'ranged'))!.name,
      mode,
      attacks: 1,
      hits: 1,
      crits: 0,
      wounds: 1,
      unsaved: 1,
      mortal: 0,
      damage: 1,
      warded: 0,
      dice: { hit: [], wound: [], save: [], ward: [] },
    }),
    mods: (s, attacker, target, mode = 'fight') =>
      attackModifiers(scenario, s, {
        attacker: unit(s, attacker),
        target: unit(s, target),
        weapon: profileOf(scenario, unit(s, attacker)).weapons.find(
          (w) => w.kind === (mode === 'fight' ? 'melee' : 'ranged'),
        )!,
        mode,
      }).map((m) => `${m.stat}:${m.source}=${m.value}`),
  };
  return kit;
}

export const notes = (events: GameEvent[]): string[] =>
  events.flatMap((e) => (e.t === 'note' ? [e.text] : []));

/** Every ability of the named warscrolls is registered with its BSData id and name. */
export function registersWarscrolls(names: readonly string[], faction = 'khazalite-holds'): void {
  it('registers each ability with its BSData id and name', () => {
    const sheets = FACTIONS[faction]!.warscrolls.filter((w) => names.includes(w.name));
    expect(sheets).toHaveLength(names.length);
    for (const a of sheets.flatMap((w) => w.abilities)) {
      expect([a.name, getAbility(a.id)?.name, getAbility(a.id)?.bsdata]).toEqual([
        a.name,
        a.name,
        true,
      ]);
    }
  });
}
