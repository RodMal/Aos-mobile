/**
 * The NPC's Ironjawz (task IJ8): it declares each Waaagh! when enough of its army is about to
 * charge or fight, uses the abilities of its units whenever they do something, and aims its spells
 * and warbeats at the fights to come. Everything else is the core NPC's (measured in
 * `docs/NPC-HISTORY.md`).
 */
import { effectsOnUnit, unitGrants } from '../engine/abilities/effects.js';
import { registerNpcHook } from '../engine/extensions.js';
import type { NpcHook } from '../engine/extensions.js';
import {
  aliveCount,
  footprintsWithin,
  inCombat,
  modelFootprint,
  opponent,
  profileOf,
  unitDistance,
  unitFootprints,
  unitsOf,
  unitWhollyWithin,
} from '../engine/query.js';
import type {
  Action,
  Engine,
  GameState,
  Placement,
  Scenario,
  UnitOption,
  UnitState,
} from '../engine/types.js';
import {
  FAST_UN_ID,
  IM_OFF_ID,
  MIGHTY_DESTROYERS_ID,
  UP_WE_GO_ID,
  WAAAGH_ID,
} from '../rules/factions/ironjawz.js';
import {
  IRONJAWZ_EXTENSION,
  IRONJAWZ_FACTION,
  IRONJAWZ_PACK_ID,
  isIronjawz,
} from '../rules/factions/ironjawzCore.js';
import { GET_IN_THERE_ID, GREAT_GREEN_GOD_ID } from '../rules/factions/ironjawzHeroes.js';
import {
  BASH_EM_ID,
  EADBUTT_ID,
  FIXIN_BEAT_ID,
  GET_EM_BEAT_ID,
  GREEN_HAND_ID,
  KILLA_BEAT_ID,
} from '../rules/factions/ironjawzLores.js';
import { isArmyUnit } from '../rules/factions/khazaliteCore.js';
import {
  BELLOWING_ID,
  FOOT_WARSCROLL,
  WANDERING_DESTRUCTION_ID,
  WARCLAN_KRAGNOS,
} from '../rules/factions/warclans.js';
import { chooseAction, contesting } from './baseline.js';
import { nearPointPlacement, wantedObjectives } from './replacement.js';

/** Which parts of the plan are on, for measuring them. */
export const PARTS = {
  abilities: true,
  waaagh: 250,
  destroyers: true,
  magic: true,
  /** Bash 'Em, Ladz before the summoning spells, when a unit is about to fight. */
  spellsFirst: true,
  /** A Priest chants a warbeat that helps now instead of banishing. */
  beatsFirst: true,
  hand: true,
  stomp: true,
};

const NEAR = 12;
const WAAAGH_REACH = 18;
const EMPIRES_REACH = 12;
/** A charge roll most units can hope for. */
const CHARGE_HOPE = 8;
const DESTROYERS_MOVE = 3;
const WORTH_MOVING = 1;
/** Damage on a unit that is worth a healing prayer. */
const WORTH_HEALING = 4;
/** The Gork-Roara's cries can cost its target 2 damage points. */
const CRIES_COST = 2;

const foes = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  unitsOf(state, opponent(unit.owner)).filter((e) => isArmyUnit(scenario, e));

const enemyGap = (scenario: Scenario, state: GameState, unit: UnitState): number =>
  foes(scenario, state, unit).reduce(
    (best, e) => Math.min(best, unitDistance(scenario, unit, e)),
    Infinity,
  );

/** A unit's points, for the part of it that still stands. */
const worth = (scenario: Scenario, unit: UnitState): number =>
  ((profileOf(scenario, unit).points ?? 0) * aliveCount(unit)) / unit.models.length;

const total = (scenario: Scenario, units: readonly UnitState[]): number =>
  units.reduce((n, u) => n + worth(scenario, u), 0);

const byWorth = (scenario: Scenario, units: readonly UnitState[]): UnitState[] =>
  [...units].sort((a, b) => worth(scenario, b) - worth(scenario, a));

const unitsAt = (state: GameState, ids: readonly string[] | undefined): UnitState[] =>
  (ids ?? []).flatMap((id) => (state.units[id] ? [state.units[id]!] : []));

const under = (state: GameState, unit: UnitState, id: string): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === id);

const useOf = (unit: string, abilityId: string, target?: string): Action => ({
  t: 'ability',
  unit,
  abilityId,
  ...(target ? { target } : {}),
});

/** A unit that can still charge this turn, with an enemy within `reach` (its Move included). */
const mayCharge = (scenario: Scenario, state: GameState, unit: UnitState, reach: number): boolean =>
  unit.status === 'battlefield' &&
  profileOf(scenario, unit).move > 0 &&
  !unit.charged &&
  unit.moved !== 'retreat' &&
  (unit.moved !== 'run' || unitGrants(scenario, state, unit).runAndCharge === true) &&
  !inCombat(scenario, state, unit) &&
  enemyGap(scenario, state, unit) <= reach;

/** The units among `units` that fight soonest, within a move and a charge of an enemy. */
const fighters = (
  scenario: Scenario,
  state: GameState,
  units: readonly UnitState[],
): UnitState[] => {
  const fighting = (u: UnitState): number => (inCombat(scenario, state, u) ? 1 : 0);
  return byWorth(
    scenario,
    units.filter(
      (u) =>
        fighting(u) === 1 ||
        mayCharge(scenario, state, u, profileOf(scenario, u).move + CHARGE_HOPE),
    ),
  ).sort((a, b) => fighting(b) - fighting(a));
};

// ─── Abilities of its units ───────────────────────────────────────────────────────

/** Points of the units a Waaagh! of `hero` helps: those that can charge now, or fight already. */
function waaaghWorth(scenario: Scenario, state: GameState, hero: UnitState): number {
  return total(
    scenario,
    unitsOf(state, hero.owner).filter(
      (u) =>
        isIronjawz(scenario, u) &&
        (inCombat(scenario, state, u) || mayCharge(scenario, state, u, NEAR)) &&
        (u.id === hero.id || unitWhollyWithin(scenario, hero, u, WAAAGH_REACH)),
    ),
  );
}

/** A unit that 3" more brings into reach of an enemy or an objective its army does not hold. */
function gainsGround(engine: Engine, state: GameState, unit: UnitState): boolean {
  const { scenario } = engine;
  const { move } = profileOf(scenario, unit);
  if (move <= 0 || unit.isManifestation || inCombat(scenario, state, unit)) return false;
  if (contesting(engine, unit, state)) return false;
  const gap = enemyGap(scenario, state, unit);
  if (gap <= DESTROYERS_MOVE + 1) return false;
  return gap <= 2 * NEAR || wantedObjectives(engine, state, unit.owner, unit).length > 0;
}

/** Whether the core NPC would move `unit` with the move that `id` gives it. */
function reallyMoves(engine: Engine, state: GameState, unit: UnitState, id: string): boolean {
  const up = engine.apply(state, useOf(unit.id, id)).state;
  const d = engine.decision(up);
  if (d?.kind !== 'place' || d.unit !== unit.id) return false;
  const answer = chooseAction(engine, up);
  if (answer.t !== 'place') return false;
  return answer.placement.models.some((m) => {
    const was = unit.models[m.i]!;
    return Math.hypot(m.x - was.x, m.y - was.y) >= WORTH_MOVING;
  });
}

/** The best place for a part of the Foot of Gork: beside the most enemy points. Null for none. */
function stompAt(engine: Engine, state: GameState, foot: UnitState): Placement | null {
  const { scenario } = engine;
  const enemies = foes(scenario, state, foot).map((e) => ({
    at: unitFootprints(scenario, e),
    worth: worth(scenario, e),
  }));
  let best: { placement: Placement; value: number } | null = null;
  const parts = foot.models.map((m, i) => ({ i, x: m.x, y: m.y, rot: m.rot }));
  for (const { i } of parts) {
    const other = parts.find((p) => p.i !== i);
    if (!other) continue;
    for (let r = 3; r <= 7; r += 1) {
      for (let a = 0; a < 360; a += 30) {
        const x = other.x + Math.cos((a * Math.PI) / 180) * r;
        const y = other.y + Math.sin((a * Math.PI) / 180) * r;
        const models = foot.models.map((m, k) => (k === i ? { ...m, x, y } : m));
        const print = [modelFootprint(scenario, { ...foot, models }, i)];
        const value = enemies
          .filter((e) => footprintsWithin(print, e.at, DESTROYERS_MOVE))
          .reduce((n, e) => n + e.worth, 0);
        if (value <= (best?.value ?? 0)) continue;
        const placement: Placement = {
          unit: foot.id,
          models: parts.map((p) => (p.i === i ? { ...p, x, y } : p)),
        };
        if (engine.checkPlacement(state, placement).length === 0) best = { placement, value };
      }
    }
  }
  return best?.placement ?? null;
}

/** The target the NPC gives an ability (undefined with none to give), or null not to use it. */
function npcTarget(
  engine: Engine,
  state: GameState,
  user: UnitState,
  id: string,
  targets: readonly string[] | undefined,
): string | undefined | null {
  const { scenario } = engine;
  const units = unitsAt(state, targets);
  switch (id) {
    case MIGHTY_DESTROYERS_ID:
    case FAST_UN_ID:
      return PARTS.destroyers &&
        gainsGround(engine, state, user) &&
        reallyMoves(engine, state, user, id)
        ? undefined
        : null;
    case UP_WE_GO_ID:
    case IM_OFF_ID:
      // Its Heroes are worth more with the units they help than on the tower.
      return null;
    case WARCLAN_KRAGNOS.empires:
      return unitsOf(state, user.owner).some(
        (u) =>
          mayCharge(scenario, state, u, NEAR) &&
          (u.id === user.id || unitWhollyWithin(scenario, user, u, EMPIRES_REACH)),
      )
        ? undefined
        : null;
    case BELLOWING_ID:
      return (
        units.find((u) => profileOf(scenario, u).health - u.damage > CRIES_COST + 1)?.id ?? null
      );
    case GREAT_GREEN_GOD_ID:
      return fighters(scenario, state, units)[0]?.id ?? null;
    case GET_IN_THERE_ID:
      return units.find((u) => gainsGround(engine, state, u))?.id ?? null;
    case WANDERING_DESTRUCTION_ID: {
      if (!PARTS.stomp) return null;
      const up = engine.apply(state, useOf(user.id, id)).state;
      return stompAt(engine, up, up.units[user.id]!) ? undefined : null;
    }
  }
  if (units.length === 0) return undefined;
  // The rules offer the best target first.
  return (units.find((u) => !under(state, u, id)) ?? units[0]!).id;
}

/** The first of the army's abilities in its own phase that is worth using. */
function npcAbility(engine: Engine, state: GameState, player: 0 | 1): Action | null {
  const { scenario } = engine;
  const d = engine.decision(state)!;
  const heroes: UnitState[] = [];
  for (const unit of byWorth(scenario, unitsOf(state, player))) {
    for (const o of IRONJAWZ_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (o.t !== 'ability') continue;
      if (o.abilityId === WAAAGH_ID) {
        heroes.push(unit);
        continue;
      }
      if (!PARTS.abilities) continue;
      const target = npcTarget(engine, state, unit, o.abilityId, o.targets);
      if (target !== null) return useOf(unit.id, o.abilityId, target);
    }
  }
  if (PARTS.waaagh <= 0) return null;
  // Each Hero has one Waaagh! a battle: the one that helps the most, if it helps enough.
  const best = heroes
    .map((hero) => ({ hero, value: waaaghWorth(scenario, state, hero) }))
    .sort((a, b) => b.value - a.value)[0];
  return best && best.value >= PARTS.waaagh ? useOf(best.hero.id, WAAAGH_ID) : null;
}

// ─── Spells and warbeats ──────────────────────────────────────────────────────────

type AbilityOption = Extract<UnitOption, { t: 'ability' }>;

/** A unit worth throwing across the battlefield: it holds nothing and is far from any fight. */
const stranded = (engine: Engine, state: GameState, unit: UnitState): boolean => {
  const { scenario } = engine;
  return (
    profileOf(scenario, unit).move > 0 &&
    !unit.isManifestation &&
    !contesting(engine, unit, state) &&
    enemyGap(scenario, state, unit) > profileOf(scenario, unit).move + CHARGE_HOPE
  );
};

/** Who `id` is cast at now, or undefined when nobody needs it. */
function castAt(engine: Engine, state: GameState, option: AbilityOption): UnitState | undefined {
  const { scenario } = engine;
  const units = unitsAt(state, option.targets).filter((u) => !under(state, u, option.abilityId));
  switch (option.abilityId) {
    case BASH_EM_ID:
    case KILLA_BEAT_ID: {
      const ready = fighters(scenario, state, units);
      // Both crits on one unit would be wasted on each other.
      return (
        (option.abilityId === BASH_EM_ID
          ? ready.find((u) => !under(state, u, GREAT_GREEN_GOD_ID))
          : undefined) ?? ready[0]
      );
    }
    case GET_EM_BEAT_ID:
      return fighters(scenario, state, units).find((u) => !inCombat(scenario, state, u));
    case FIXIN_BEAT_ID:
      return units.filter((u) => u.damage >= WORTH_HEALING).sort((a, b) => b.damage - a.damage)[0];
    case GREEN_HAND_ID:
      return PARTS.hand && state.round >= 2
        ? byWorth(
            scenario,
            units.filter((u) => stranded(engine, state, u)),
          )[0]
        : undefined;
    case EADBUTT_ID:
      return byWorth(scenario, units)[0];
    default:
      return undefined;
  }
}

/** The army's own spells and prayers, the most useful first. */
const CASTS: readonly string[] = [
  BASH_EM_ID,
  FIXIN_BEAT_ID,
  KILLA_BEAT_ID,
  GET_EM_BEAT_ID,
  GREEN_HAND_ID,
  EADBUTT_ID,
];

/** A spell or prayer of `unit` for a fight to come, or null to leave its magic to the core NPC. */
function npcCast(engine: Engine, state: GameState, unit: UnitState): Action | null {
  const options = engine
    .unitOptions(state, unit.id)
    .filter((o): o is AbilityOption => o.t === 'ability');
  // Banishing comes first, but for a warbeat that helps now: the core NPC's.
  const priest = profileOf(engine.scenario, unit).priest > 0 && PARTS.beatsFirst;
  if (!priest && options.some((o) => o.kind === 'banish')) return null;
  const summons = options.some((o) => o.kind === 'summon');
  for (const id of CASTS) {
    if (summons && !(PARTS.spellsFirst && id === BASH_EM_ID)) continue;
    const option = options.find((o) => o.abilityId === id);
    const target = option && castAt(engine, state, option);
    if (target) return useOf(unit.id, id, target.id);
  }
  return null;
}

// ─── The hook ─────────────────────────────────────────────────────────────────────

/** A spot for the unit being set up again: near an objective it wants, else near an enemy. */
function setUpAgain(engine: Engine, state: GameState): Placement | null {
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'place' || !top.relocate) return null;
  const unit = state.units[top.unit]!;
  if (profileOf(engine.scenario, unit).warscrollId === FOOT_WARSCROLL) {
    return stompAt(engine, state, unit);
  }
  for (const o of wantedObjectives(engine, state, unit.owner, unit)) {
    const placement = nearPointPlacement(engine, state, unit, o, o.radius + 3);
    if (placement) return placement;
  }
  return null;
}

export const IRONJAWZ_NPC: NpcHook = {
  packId: IRONJAWZ_PACK_ID,
  factions: [IRONJAWZ_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (d?.player !== player) return null;
    switch (d.kind) {
      case 'place': {
        if (d.reason !== 'relocate' || !PARTS.abilities) return null;
        const placement = setUpAgain(engine, state);
        return placement ? { t: 'place', placement } : null;
      }
      case 'reaction': {
        if (!PARTS.abilities) return null;
        for (const o of d.options) {
          if (o.ability !== 'pack' || !o.abilityId) continue;
          const target = npcTarget(engine, state, state.units[o.unit]!, o.abilityId, o.targets);
          if (target !== null) return useOf(o.unit, o.abilityId, target);
        }
        return null;
      }
      case 'main': {
        if (state.active !== player || state.stack.length > 0) return null;
        const ability = npcAbility(engine, state, player);
        if (ability || !PARTS.magic || state.phase !== 'hero') return ability;
        for (const unit of byWorth(engine.scenario, unitsOf(state, player))) {
          const p = unit.status === 'battlefield' ? profileOf(engine.scenario, unit) : undefined;
          if (!p || (p.wizard === 0 && p.priest === 0)) continue;
          const cast = npcCast(engine, state, unit);
          if (cast) return cast;
        }
        return null;
      }
      default:
        return null;
    }
  },
};

registerNpcHook(IRONJAWZ_NPC);
