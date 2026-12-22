/**
 * The NPC's Nighthaunt (task NH8): it answers the army's questions, casts its lores, uses the
 * abilities of its units whenever they do something, and sets a unit up again at an objective
 * that nobody holds when walking would not get it there. What it leaves alone is in `LEFT_ALONE`.
 * Everything here is a rule of thumb read from the state; the core NPC decides the rest.
 */
import { effectsOnUnit } from '../engine/abilities/effects.js';
import { registerNpcHook } from '../engine/extensions.js';
import type { NpcHook } from '../engine/extensions.js';
import {
  aliveCount,
  formPlacement,
  inCombat,
  opponent,
  profileOf,
  unitCentre,
  unitDistance,
  unitsOf,
  unitsWithin,
} from '../engine/query.js';
import type {
  Action,
  Engine,
  GameState,
  PackChoiceFrame,
  Placement,
  PlayerId,
  Scenario,
  UnitOption,
  UnitState,
} from '../engine/types.js';
import { isArmyUnit } from '../rules/factions/khazaliteCore.js';
import {
  ETHEREAL_TRANSLOCATION_ID,
  FETTERS_ID,
  HUNGRY_CRYPTS_ID,
  LIGHTSHARD_ID,
  TOME_ID,
  URN_ID,
  VANISH_ID,
} from '../rules/factions/nighthaunt.js';
import {
  ACTIVATED,
  AURA,
  inAura,
  isNighthaunt,
  isWizard,
  nexusesOf,
  nighthauntUnits,
  NIGHTHAUNT_EXTENSION,
  NIGHTHAUNT_FACTION,
  NIGHTHAUNT_PACK_ID,
} from '../rules/factions/nighthauntCore.js';
import {
  CORPSE_CANDLES_ID,
  DEATH_DEALERS_ID,
  GRIEF_STRICKEN_ID,
  INVOCATION_ID,
  isSentenced,
  NIGHTMARE_LANTERN_ID,
  NO_REST_ID,
  PASSAGE_ID,
  SENTENCED_ID,
  SPECTRAL_ALCHEMY_ID,
  SPECTRAL_TIDES_ID,
  WRAITHSTORM_ID,
} from '../rules/factions/nighthauntHeroes.js';
import {
  CHAINS_OF_DEATH_ID,
  FELL_BLADES_ID,
  SUMMONS,
  WRENCH_SOULS_ID,
} from '../rules/factions/nighthauntLores.js';
import {
  DISCORPORATION_ID,
  LINK_IN_THE_CHAIN_ID,
  NIMBUS_ID,
  SPECTRAL_CARRIAGE_ID,
  UNERRING_HUNTERS_ID,
} from '../rules/factions/nighthauntUnits.js';
import { contesting } from './baseline.js';
import { nearPointPlacement, replacementPlacement, wantedObjectives } from './replacement.js';

const NEAR = 12;

const enemyGap = (scenario: Scenario, state: GameState, unit: UnitState): number =>
  unitsOf(state, opponent(unit.owner))
    .filter((e) => isArmyUnit(scenario, e))
    .reduce((best, e) => Math.min(best, unitDistance(scenario, unit, e)), Infinity);

/** A unit's points, for the part of it that still stands. */
const worth = (scenario: Scenario, unit: UnitState): number =>
  ((profileOf(scenario, unit).points ?? 0) * aliveCount(unit)) / unit.models.length;

const byWorth = (scenario: Scenario, units: readonly UnitState[]): UnitState[] =>
  [...units].sort((a, b) => worth(scenario, b) - worth(scenario, a));

/** Friendly units that fight soonest first: in combat, then near an enemy, then by worth. */
const soonest = (scenario: Scenario, state: GameState, units: UnitState[]): UnitState[] => {
  const rank = (u: UnitState): number =>
    inCombat(scenario, state, u) ? 0 : enemyGap(scenario, state, u) <= NEAR ? 1 : 2;
  return byWorth(scenario, units).sort((a, b) => rank(a) - rank(b));
};

const unitsAt = (state: GameState, ids: readonly string[]): UnitState[] =>
  ids.flatMap((id) => (state.units[id] ? [state.units[id]!] : []));

const under = (state: GameState, unit: UnitState, id: string): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === id);

const useOf = (unit: string, abilityId: string, target?: string): Action => ({
  t: 'ability',
  unit,
  abilityId,
  ...(target ? { target } : {}),
});

// ─── Its answers to the pack's questions ──────────────────────────────────────────

/** The answer to a question of the pack, or null to take its default. */
function npcAnswer(engine: Engine, state: GameState, frame: PackChoiceFrame): Action | null {
  const { scenario } = engine;
  const units = unitsAt(
    state,
    frame.options.map((o) => o.id),
  );
  const pick = (picked: UnitState[]): Action | null =>
    picked.length > 0 ? { t: 'choose', value: picked.map((u) => u.id).join(',') } : null;
  switch (frame.key) {
    case 'nhRancour':
      return pick(soonest(scenario, state, units).slice(0, frame.max));
    case 'nhChillingHorde':
      return pick(units.slice(0, frame.max));
    case 'nhCowards': {
      // Out of the fight, but never off an objective.
      const unit = state.units[String(frame.data?.['unit'])]!;
      return contesting(engine, unit, state) ? { t: 'pass' } : null;
    }
    case 'nhEnd': {
      const unit = state.units[String(frame.data?.['unit'])]!;
      if (frame.data?.['ability'] !== SPECTRAL_TIDES_ID) return null;
      return inCombat(scenario, state, unit) || contesting(engine, unit, state)
        ? { t: 'pass' }
        : null;
    }
    default:
      return null;
  }
}

// ─── Setting a unit up again ──────────────────────────────────────────────────────

/** Abilities that take a unit off and set it up again more than 9" from all enemy units. */
const TRANSLOCATIONS: readonly string[] = [NIMBUS_ID, DISCORPORATION_ID, ETHEREAL_TRANSLOCATION_ID];
/** Command points kept for the fights of the turn. */
const SPARE_CP = 2;
/** The longest charge worth walking for instead. */
const CHARGE_HOPE = 8;

/**
 * Whether setting `unit` up again gets it somewhere it could not walk to: an objective its side
 * does not hold, while it holds none itself and has no enemy within reach of a move and a charge.
 */
export function npcTranslocates(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  id: string,
): boolean {
  const { scenario } = engine;
  const { move } = profileOf(scenario, unit);
  if (id === ETHEREAL_TRANSLOCATION_ID && state.players[unit.owner].cp < SPARE_CP) return false;
  if (inCombat(scenario, state, unit) || contesting(engine, unit, state)) return false;
  if (enemyGap(scenario, state, unit) <= move + CHARGE_HOPE) return false;
  const at = unit.models.find((m) => m.alive)!;
  const goal = wantedObjectives(engine, state, unit.owner, unit)[0];
  if (!goal || Math.hypot(goal.x - at.x, goal.y - at.y) - goal.radius - 3 <= move) return false;
  const up = engine.apply(state, useOf(unit.id, id)).state;
  const d = engine.decision(up);
  return (
    d?.kind === 'place' &&
    d.unit === unit.id &&
    replacementPlacement(engine, up, up.units[unit.id]!) !== null
  );
}

/** How far from the middle of a unit a Nexus is tried: past its base, and near enough to help. */
const NEXUS_REACH = 8;

/** The army's units that no Nexus but `except` is near, those that fight soonest first. */
const withoutNexus = (scenario: Scenario, state: GameState, except: UnitState): UnitState[] => {
  const others = nexusesOf(scenario, state, except.owner).filter((n) => n.id !== except.id);
  return soonest(scenario, state, nighthauntUnits(scenario, state, except.owner)).filter(
    (u) => !others.some((n) => unitsWithin(scenario, n, u, AURA)),
  );
};

/** Steps between the spots tried over the whole battlefield for a Nexus no unit has room for. */
const NEXUS_STEP = 4;

/**
 * Where a Nexus of Grief goes: near the units that fight soonest and have none; else, for a new
 * one, as near as it can to an objective the army wants. Null with no legal spot.
 */
export function npcNexusSpot(engine: Engine, state: GameState, nexus: UnitState): Placement | null {
  const { scenario } = engine;
  const needy = withoutNexus(scenario, state, nexus);
  const rest = soonest(scenario, state, nighthauntUnits(scenario, state, nexus.owner));
  for (const u of [...needy, ...rest.filter((r) => !needy.includes(r))]) {
    const spot = nearPointPlacement(engine, state, nexus, unitCentre(u), NEXUS_REACH);
    if (spot) return spot;
  }
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'place' || top.relocate?.nearAny) return null;
  const goal = wantedObjectives(engine, state, nexus.owner, nexus)[0];
  if (!goal) return null;
  const { width, height } = scenario.battlefield;
  const spots: { x: number; y: number }[] = [];
  for (let x = NEXUS_STEP; x < width; x += NEXUS_STEP) {
    for (let y = NEXUS_STEP; y < height; y += NEXUS_STEP) spots.push({ x, y });
  }
  const far = (p: { x: number; y: number }): number => Math.hypot(p.x - goal.x, p.y - goal.y);
  for (const p of spots.sort((a, b) => far(a) - far(b))) {
    const spot = formPlacement(scenario, nexus, p, 0);
    if (engine.checkPlacement(state, spot).length === 0) return spot;
  }
  return null;
}

// ─── Abilities of its units ───────────────────────────────────────────────────────

/** Abilities the hook never picks: they need a plan for a move, which is the search's to make. */
export const LEFT_ALONE: readonly string[] = [PASSAGE_ID, VANISH_ID, URN_ID, FETTERS_ID];

const fighting = (scenario: Scenario, state: GameState, units: UnitState[]): UnitState[] =>
  units.filter((u) => inCombat(scenario, state, u));

/** The target the NPC gives an ability (undefined with none to give), or null not to use it. */
function npcTarget(
  engine: Engine,
  state: GameState,
  user: UnitState,
  id: string,
  targets: readonly string[] | undefined,
): string | undefined | null {
  const { scenario } = engine;
  if (LEFT_ALONE.includes(id)) return null;
  if (TRANSLOCATIONS.includes(id)) {
    return npcTranslocates(engine, state, user, id) ? undefined : null;
  }
  const friends = nighthauntUnits(scenario, state, user.owner);
  const nearby = friends.filter((u) => inAura(scenario, user, u));
  const units = unitsAt(state, targets ?? []);
  switch (id) {
    case HUNGRY_CRYPTS_ID: {
      // From units that are not fighting to one that is, or soon will be, and has no Nexus.
      const close = (u: UnitState): boolean => enemyGap(scenario, state, u) <= NEAR;
      const needy = withoutNexus(scenario, state, user).filter(close);
      if (needy.length === 0 || needy.some((u) => unitsWithin(scenario, user, u, AURA)))
        return null;
      const up = engine.apply(state, useOf(user.id, id)).state;
      return npcNexusSpot(engine, up, up.units[user.id]!) ? undefined : null;
    }
    case TOME_ID:
      return enemyGap(scenario, state, user) > AURA ? undefined : null;
    case LIGHTSHARD_ID: {
      const now = fighting(scenario, state, nearby).length;
      return now >= 2 || (now > 0 && state.round >= 3) ? undefined : null;
    }
    case LINK_IN_THE_CHAIN_ID:
      return fighting(scenario, state, nearby).length > 0 ? undefined : null;
    case UNERRING_HUNTERS_ID:
      return enemyGap(scenario, state, user) <= 6 ? undefined : null;
    case SPECTRAL_CARRIAGE_ID:
      return enemyGap(scenario, state, user) <= 18 && !inCombat(scenario, state, user)
        ? undefined
        : null;
    case NO_REST_ID: {
      const lost = friends.filter((u) => u.models.some((m) => !m.alive)).length;
      return lost >= 2 || state.round >= 3 ? undefined : null;
    }
    case SPECTRAL_ALCHEMY_ID: {
      // After its shot: damage dealt by it makes the ability certain.
      const canShoot = engine.unitOptions(state, user.id).some((o) => o.t === 'shoot');
      return canShoot ? null : (units[0]?.id ?? null);
    }
    case NIGHTMARE_LANTERN_ID:
    case DEATH_DEALERS_ID: {
      const fresh = fighting(scenario, state, units).filter((u) => !under(state, u, id));
      return byWorth(scenario, fresh)[0]?.id ?? null;
    }
    case SENTENCED_ID: {
      const fresh = units.filter((u) => !isSentenced(state, u));
      return byWorth(scenario, fresh.length > 0 ? fresh : units)[0]?.id ?? null;
    }
    case CORPSE_CANDLES_ID: {
      const foe = byWorth(
        scenario,
        units.filter((u) => u.owner !== user.owner),
      )[0];
      if (foe) return foe.id;
      return state.active === user.owner &&
        user.damage <= 2 &&
        spells(engine, state, user).length > 0
        ? user.id
        : null;
    }
    default:
  }
  if (!targets || targets.length === 0) return undefined;
  if (units.some((u) => u.owner !== user.owner)) return byWorth(scenario, units)[0]?.id ?? null;
  const fresh = units.filter((u) => !under(state, u, id));
  return soonest(scenario, state, fresh)[0]?.id ?? null;
}

/** The first of the army's abilities in its own phase that is worth using. */
function npcAbility(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const d = engine.decision(state)!;
  for (const unit of byWorth(scenario, unitsOf(state, player))) {
    for (const o of NIGHTHAUNT_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (o.t !== 'ability') continue;
      const target = npcTarget(engine, state, unit, o.abilityId, o.targets);
      if (target !== null) return useOf(unit.id, o.abilityId, target);
    }
  }
  return null;
}

// ─── Spells ───────────────────────────────────────────────────────────────────────

type SpellOption = Extract<UnitOption, { t: 'ability' }>;

const SUMMON_IDS: readonly string[] = SUMMONS.map(([id]) => id);
/** Damage first, then what helps the fights to come, then what is worth having at all. */
const SPELLS: readonly string[] = [
  WRAITHSTORM_ID,
  INVOCATION_ID,
  GRIEF_STRICKEN_ID,
  WRENCH_SOULS_ID,
  CHAINS_OF_DEATH_ID,
  ...SUMMON_IDS,
  FELL_BLADES_ID,
];

/** The faction's spells `wizard` can cast now. */
const spells = (engine: Engine, state: GameState, wizard: UnitState): SpellOption[] =>
  engine
    .unitOptions(state, wizard.id)
    .filter((o): o is SpellOption => o.t === 'ability' && SPELLS.includes(o.abilityId));

/** The target of a spell (undefined for a summon); null when it would do nothing useful. */
export function npcSpellTarget(
  engine: Engine,
  state: GameState,
  caster: UnitState,
  id: string,
  targets: readonly string[],
): string | undefined | null {
  const { scenario } = engine;
  if (SUMMON_IDS.includes(id)) return undefined;
  const units = unitsAt(state, targets).filter((u) => !under(state, u, id));
  const foes = byWorth(
    scenario,
    units.filter((u) => u.owner !== caster.owner),
  );
  const close = foes.filter((e) =>
    nighthauntUnits(scenario, state, caster.owner).some((u) => unitsWithin(scenario, e, u, NEAR)),
  );
  switch (id) {
    case WRAITHSTORM_ID:
      return foes[0]?.id ?? null;
    case INVOCATION_ID: {
      const hurt = byWorth(
        scenario,
        units.filter((u) => u.owner === caster.owner && u.models.some((m) => !m.alive)),
      )[0];
      return hurt?.id ?? foes[0]?.id ?? null;
    }
    case GRIEF_STRICKEN_ID:
    case CHAINS_OF_DEATH_ID:
      return close[0]?.id ?? null;
    case WRENCH_SOULS_ID: {
      // A second move, for a unit that holds nothing and fights nobody.
      const idle = units.filter(
        (u) =>
          !inCombat(scenario, state, u) &&
          !contesting(engine, u, state) &&
          enemyGap(scenario, state, u) > NEAR,
      );
      return byWorth(scenario, idle)[0]?.id ?? null;
    }
    case FELL_BLADES_ID: {
      const ready = units.filter((u) => enemyGap(scenario, state, u) <= 18);
      return soonest(scenario, state, ready)[0]?.id ?? null;
    }
    default:
      return null;
  }
}

function npcLore(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  for (const unit of unitsOf(state, player)) {
    if (!isNighthaunt(scenario, unit) || !isWizard(scenario, unit)) continue;
    const options = spells(engine, state, unit);
    for (const id of SPELLS) {
      const option = options.find((o) => o.abilityId === id);
      if (!option) continue;
      const target = npcSpellTarget(engine, state, unit, id, option.targets ?? []);
      if (target !== null) return useOf(unit.id, id, target);
    }
  }
  return null;
}

// ─── The hook ─────────────────────────────────────────────────────────────────────

export const NIGHTHAUNT_NPC: NpcHook = {
  packId: NIGHTHAUNT_PACK_ID,
  factions: [NIGHTHAUNT_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (!d) return null;
    const top = state.stack[state.stack.length - 1];
    if (top?.t === 'packChoice' && top.packId === NIGHTHAUNT_PACK_ID && top.player === player) {
      return npcAnswer(engine, state, top);
    }
    if (d.kind === 'place' && top?.t === 'place' && top.relocate?.kind === 'terrainSetUp') {
      const nexus = state.units[d.unit]!;
      const placement = nexus.owner === player ? npcNexusSpot(engine, state, nexus) : null;
      return placement && { t: 'place', placement };
    }
    if (d.kind === 'reaction' && d.player === player) {
      for (const o of d.options) {
        if (o.ability !== 'pack' || !o.abilityId) continue;
        if (!ACTIVATED.some((a) => a.id === o.abilityId)) continue;
        const target = npcTarget(engine, state, state.units[o.unit]!, o.abilityId, o.targets);
        if (target !== null) return useOf(o.unit, o.abilityId, target);
      }
      return null;
    }
    if (d.kind !== 'main' || state.active !== player || state.stack.length !== 0) return null;
    return (
      npcAbility(engine, state, player) ??
      (state.phase === 'hero' ? npcLore(engine, state, player) : null)
    );
  },
};

registerNpcHook(NIGHTHAUNT_NPC);
