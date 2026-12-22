/**
 * The computer opponent and the Sylvaneth abilities outside the built-in list (SY4), as an
 * `NpcHook`. Simple rules, no search: free abilities are used whenever they do something, on the
 * target worth the most points; a move or set-up only when it ends somewhere useful. It returns
 * null for everything else, and at once for an army with none of these abilities, so the
 * built-in list plays exactly as before.
 */
import { effectsOnUnit } from '../engine/abilities/effects.js';
import { weaponTargets } from '../engine/combat.js';
import { registerNpcHook, type NpcHook } from '../engine/extensions.js';
import {
  formPlacement,
  profileOf,
  unitCentre,
  unitDistance,
  unitsOf,
  type Action,
  type Decision,
  type Engine,
  type GameState,
  type Placement,
  type PlayerId,
  type ReactionOption,
  type Scenario,
  type UnitId,
  type UnitOption,
  type UnitState,
} from '../engine/index.js';
import { terrainFeatures } from '../engine/overgrowth.js';
import {
  COMBAT_RANGE,
  enemiesInCombat,
  hasKeyword,
  isFactionTerrainUnit,
  opponent,
  unitWhollyWithin,
} from '../engine/query.js';
import { ELDRITCH_FAR_GAP } from '../engine/relocate.js';
import {
  CRASHING_IMPACT_ID,
  POWERS,
  quarryOf,
  SACRED_QUARRY_ID,
  STEADY_AIM_ID,
  SYLVANETH_PACK_ID,
} from '../rules/factions/sylvanethActivated.js';
import '../rules/factions/sylvanethExtension.js';
import { contestsControlledObjective } from '../rules/factions/seraphonLores.js';
import {
  ARCANE_OSMOSIS_ID,
  HANDS_ID,
  PROTECTION_ID,
  REGENESIS_ID,
  VERDIAN_CROWN_ID,
} from '../rules/factions/sylvanethMagic.js';
import {
  AWAKEN_SPIRITS_ID,
  ELDRITCH_HUNTERS_ID,
  STRIKE_AND_FADE_ID,
  VITAL_RANGERS_ID,
} from '../rules/factions/sylvanethMoves.js';
import { nearPointPlacement, replacementPlacement } from './replacement.js';

type AbilityOption = Extract<UnitOption, { t: 'ability' }>;
type PlaceFrame = Extract<GameState['stack'][number], { t: 'place' }>;

/** Every ability this hook decides about. */
const HANDLED: readonly string[] = [
  ...POWERS.map((p) => p.id),
  SACRED_QUARRY_ID,
  PROTECTION_ID,
  REGENESIS_ID,
  STRIKE_AND_FADE_ID,
  VITAL_RANGERS_ID,
];

const known = new WeakMap<Scenario, [boolean, boolean]>();

/** Whether `player`'s army has any of these abilities (worked out once per scenario). */
function concerns(scenario: Scenario, player: PlayerId): boolean {
  let both = known.get(scenario);
  if (!both) {
    const has = (p: PlayerId): boolean => {
      const army = scenario.armies[p];
      const ids = [
        ...army.formation.abilities,
        ...army.units.flatMap((u) => [
          ...u.profile.abilities,
          ...u.enhancements.map((e) => e.ability),
        ]),
        ...(army.manifestationLore?.summons ?? []).flatMap(
          (m) => scenario.profiles[m.warscrollId]?.abilities ?? [],
        ),
      ].map((a) => a.id);
      return ids.some((id) => HANDLED.includes(id));
    };
    known.set(scenario, (both = [has(0), has(1)]));
  }
  return both[player];
}

const pointsOf = (scenario: Scenario, state: GameState, id: UnitId): number =>
  profileOf(scenario, state.units[id]!).points;

/** The target worth the most points; faction terrain only when there is nothing else. */
const dearest = (
  scenario: Scenario,
  state: GameState,
  ids: readonly UnitId[],
): UnitId | undefined => {
  const terrain = (id: UnitId) => Number(isFactionTerrainUnit(scenario, state.units[id]!));
  return [...ids].sort(
    (a, b) =>
      terrain(a) - terrain(b) ||
      pointsOf(scenario, state, b) - pointsOf(scenario, state, a) ||
      (a < b ? -1 : 1),
  )[0];
};

const ability = (unit: UnitId, abilityId: string, target?: UnitId): Action => ({
  t: 'ability',
  unit,
  abilityId,
  ...(target ? { target } : {}),
});

const topPlace = (state: GameState): PlaceFrame | undefined => {
  const top = state.stack[state.stack.length - 1];
  return top?.t === 'place' ? top : undefined;
};

// ─── Where units go ───────────────────────────────────────────────────────────────

/** Awaken Slumbering Spirits: a legal spot by the terrain feature, facing an objective. */
function awakenPlacement(engine: Engine, state: GameState, unit: UnitState): Placement | null {
  const spot = topPlace(state)?.replacement?.feature;
  const feature = spot && terrainFeatures(engine.scenario, state).find((f) => f.id === spot.id);
  if (!feature) return null;
  const terrain = engine.scenario.battlefield.terrain.find((t) => t.id === feature.id);
  const c = feature.unit
    ? unitCentre(feature.unit)
    : { x: terrain!.centre[0], y: terrain!.centre[1] };
  return nearPointPlacement(engine, state, unit, c, 12);
}

/** Eldritch Hunters: as near an enemy unit as it may be, Wizards and Priests first. */
function wyrmPlacement(engine: Engine, state: GameState, unit: UnitState): Placement | null {
  const { scenario } = engine;
  // It weakens the magic of those in combat with it, and may be set up 3" from them.
  const worth = (e: UnitState): number =>
    pointsOf(scenario, state, e.id) +
    (hasKeyword(scenario, e, 'WIZARD') || hasKeyword(scenario, e, 'PRIEST') ? 10_000 : 0);
  const enemies = unitsOf(state, opponent(unit.owner))
    .filter((e) => e.status === 'battlefield' && !isFactionTerrainUnit(scenario, e))
    .sort((a, b) => worth(b) - worth(a))
    .slice(0, 4);
  for (const e of enemies) {
    const c = unitCentre(e);
    for (let r = 4; r <= 14; r += 1) {
      for (let a = 0; a < 360; a += 45) {
        const at = {
          x: c.x + Math.cos((a * Math.PI) / 180) * r,
          y: c.y + Math.sin((a * Math.PI) / 180) * r,
        };
        const p = formPlacement(scenario, unit, at, a + 180);
        if (engine.checkPlacement(state, p).length > 0) continue;
        return p;
      }
    }
  }
  return null;
}

/** The spot for a set-up of these abilities; undefined when the frame is not one of them. */
function setUpSpot(engine: Engine, state: GameState): Placement | null | undefined {
  const frame = topPlace(state);
  if (!frame) return undefined;
  const unit = state.units[frame.unit]!;
  if (frame.replacement?.feature) return awakenPlacement(engine, state, unit);
  if (frame.relocate?.kind === 'eldritch') return wyrmPlacement(engine, state, unit);
  if (frame.relocate?.kind === 'fade') return replacementPlacement(engine, state, unit);
  return undefined;
}

/** Whether the set-up `actions` lead to has a legal spot (passing it would offer it again). */
function setUpWorks(engine: Engine, state: GameState, actions: readonly Action[]): boolean {
  let s = state;
  for (const a of actions) s = engine.apply(s, a).state;
  return Boolean(setUpSpot(engine, s));
}

// ─── Abilities used in a phase ────────────────────────────────────────────────────

/** The answers to Awaken Slumbering Spirits' two questions that lead to a legal set-up. */
function awakenAnswers(engine: Engine, asked: GameState): [string, string] | null {
  const first = engine.decision(asked);
  if (first?.kind !== 'packChoice') return null;
  for (const feature of first.options) {
    const next = engine.apply(asked, { t: 'choose', value: feature.id }).state;
    const second = engine.decision(next);
    if (second?.kind !== 'packChoice') continue;
    const unit = dearest(
      engine.scenario,
      next,
      second.options.map((o) => o.id),
    );
    if (unit && setUpWorks(engine, next, [{ t: 'choose', value: unit }])) return [feature.id, unit];
  }
  return null;
}

/** Hands Of The Everqueen: the feature that gives her spells the most targets they lack now. */
function handsAnswer(engine: Engine, asked: GameState, unit: UnitId): string | null {
  const d = engine.decision(asked);
  if (d?.kind !== 'packChoice') return null;
  const reach = (s: GameState): number =>
    engine
      .unitOptions(s, unit)
      .reduce((n, o) => n + (o.t === 'ability' && o.kind === 'spell' ? o.targets.length : 0), 0);
  const now = reach(engine.apply(asked, { t: 'pass' }).state);
  let best: { id: string; n: number } | null = null;
  for (const o of d.options) {
    const n = reach(engine.apply(asked, { t: 'choose', value: o.id }).state);
    if (n > now && (!best || n > best.n)) best = { id: o.id, n };
  }
  return best?.id ?? null;
}

/** Damage points and slain models a prayer of healing could give back, as damage points. */
const wounded = (scenario: Scenario, u: UnitState): number =>
  u.damage + u.models.filter((m) => !m.alive).length * profileOf(scenario, u).health;

function useOption(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  o: AbilityOption,
): Action | null {
  const { scenario } = engine;
  const plain = ability(unit.id, o.abilityId);
  switch (o.abilityId) {
    case SACRED_QUARRY_ID:
      return quarryOf(scenario, state, unit.owner).some((q) =>
        unitWhollyWithin(scenario, q, unit, 12),
      )
        ? plain
        : null;
    case ARCANE_OSMOSIS_ID:
      // It holds the unit in place: only for one that has no wish to move.
      return contestsControlledObjective(scenario, state, unit, unit.owner) ||
        enemiesInCombat(scenario, state, unit).length > 0
        ? plain
        : null;
    case STEADY_AIM_ID:
      return weaponTargets(scenario, state, unit, 'shoot').length > 0 ? plain : null;
    case AWAKEN_SPIRITS_ID:
      return awakenAnswers(engine, engine.apply(state, plain).state) ? plain : null;
    case HANDS_ID:
      return handsAnswer(engine, engine.apply(state, plain).state, unit.id) ? plain : null;
    case ELDRITCH_HUNTERS_ID: {
      // Only when no enemy is near enough to move into combat with; on the turn it was summoned it
      // cannot move, so when none is as near as this ability would set it up.
      const reach = unit.setUpThisTurn
        ? ELDRITCH_FAR_GAP
        : COMBAT_RANGE + profileOf(scenario, unit).move;
      const near = unitsOf(state, opponent(unit.owner)).some(
        (e) =>
          e.status === 'battlefield' &&
          !isFactionTerrainUnit(scenario, e) &&
          unitDistance(scenario, unit, e) <= reach,
      );
      return !near && setUpWorks(engine, state, [plain]) ? plain : null;
    }
    case PROTECTION_ID:
      return effectsOnUnit(state, unit.id).some((e) => e.id === PROTECTION_ID) ? null : plain;
    case REGENESIS_ID: {
      const hurt = o.targets
        .filter((id) => wounded(scenario, state.units[id]!) > 0)
        .sort((a, b) => wounded(scenario, state.units[b]!) - wounded(scenario, state.units[a]!));
      if (hurt.length === 0) return null;
      return {
        t: 'ability',
        unit: unit.id,
        abilityId: REGENESIS_ID,
        target: hurt[0]!,
        ...(hurt[1] ? { secondTarget: hurt[1] } : {}),
      };
    }
    default:
      if (!POWERS.some((p) => p.id === o.abilityId)) return null;
      return o.targets.length === 0
        ? plain
        : ability(unit.id, o.abilityId, dearest(scenario, state, o.targets));
  }
}

function mainPhase(engine: Engine, state: GameState, player: PlayerId): Action | null {
  if (!['hero', 'movement', 'shooting'].includes(state.phase)) return null;
  for (const unit of unitsOf(state, player)) {
    if (unit.status !== 'battlefield' || isFactionTerrainUnit(engine.scenario, unit)) continue;
    if (!mayAct(engine.scenario, player, unit)) continue;
    for (const o of engine.unitOptions(state, unit.id)) {
      if (o.t !== 'ability' || !HANDLED.includes(o.abilityId)) continue;
      const action = useOption(engine, state, unit, o);
      if (action) return action;
    }
  }
  return null;
}

/** Whether `unit` can have one of these options at all: its own, or its formation's. */
const mayAct = (scenario: Scenario, player: PlayerId, unit: UnitState): boolean => {
  const own = profileOf(scenario, unit).abilities;
  const extra = scenario.armies[player].units[unit.armyIndex]?.enhancements ?? [];
  return (
    own.some((a) => HANDLED.includes(a.id)) ||
    extra.some((e) => HANDLED.includes(e.ability.id)) ||
    scenario.armies[player].formation.abilities.some((a) => a.id === SACRED_QUARRY_ID)
  );
};

/** Any of the free abilities offered in a reaction window, on the dearest target. */
function react(
  scenario: Scenario,
  state: GameState,
  options: readonly ReactionOption[],
): Action | null {
  for (const o of options) {
    if (o.ability !== 'pack' || !o.abilityId || !HANDLED.includes(o.abilityId)) continue;
    // Hands Of The Everqueen in the enemy hero phase: only for Magical Intervention.
    if (o.abilityId === HANDS_ID) continue;
    const target = dearest(scenario, state, o.targets ?? []);
    return ability(o.unit, o.abilityId, target);
  }
  return null;
}

// ─── Questions ────────────────────────────────────────────────────────────────────

function answer(
  engine: Engine,
  state: GameState,
  d: Extract<Decision, { kind: 'packChoice' }>,
): Action | null {
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'packChoice' || top.packId !== SYLVANETH_PACK_ID) return null;
  const { scenario } = engine;
  const pick = (value: string | null | undefined): Action =>
    value ? { t: 'choose', value } : { t: 'pass' };
  const idle = (id: UnitId): boolean =>
    !contestsControlledObjective(scenario, state, state.units[id]!, d.player);
  switch (top.key) {
    case AWAKEN_SPIRITS_ID:
      return pick(awakenAnswers(engine, state)?.[0]);
    case HANDS_ID:
      return pick(handsAnswer(engine, state, String(top.data?.unit)));
    case `${AWAKEN_SPIRITS_ID}:unit`:
      return pick(
        dearest(
          scenario,
          state,
          top.options.map((o) => o.id),
        ),
      );
    case VERDIAN_CROWN_ID:
      return pick(top.options[0]?.id);
    // The end of a turn: a unit that holds no objective goes towards one, or to one.
    case VITAL_RANGERS_ID:
      return pick(top.options.find((o) => idle(o.id))?.id);
    case STRIKE_AND_FADE_ID:
      return pick(
        top.options.find(
          (o) => idle(o.id) && setUpWorks(engine, state, [{ t: 'choose', value: o.id }]),
        )?.id,
      );
    default:
      // The question's own default answer.
      return null;
  }
}

export const SYLVANETH_NPC: NpcHook = {
  packId: SYLVANETH_PACK_ID,
  factions: ['sylvaneth'],
  usesOnTerrain: [CRASHING_IMPACT_ID],
  chooseAction(engine, state, player) {
    if (!concerns(engine.scenario, player)) return null;
    const d = engine.decision(state);
    if (!d || d.player !== player) return null;
    switch (d.kind) {
      case 'main':
        return state.active === player && state.stack.length === 0
          ? mainPhase(engine, state, player)
          : null;
      case 'reaction':
        return react(engine.scenario, state, d.options);
      case 'packChoice':
        return answer(engine, state, d);
      case 'place': {
        const spot = setUpSpot(engine, state);
        if (spot === undefined) return null;
        return spot ? { t: 'place', placement: spot } : { t: 'pass' };
      }
      default:
        return null;
    }
  },
};

registerNpcHook(SYLVANETH_NPC);
