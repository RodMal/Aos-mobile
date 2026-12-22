/**
 * The NPC's Khazalite Holds (task KH8): it says one Ancestral Vow a round, gives grudge marks to
 * the units that use them, casts and chants the faction's lores, and uses the abilities of its
 * units whenever they do something. What it leaves alone is listed in `LEFT_ALONE`. Everything
 * here is a rule of thumb read from the state; the baseline NPC decides the rest.
 */
import { abilitiesOf, effectsOnUnit } from '../../engine/abilities/effects.js';
import { registerNpcHook } from '../../engine/extensions.js';
import type { NpcHook } from '../../engine/extensions.js';
import {
  aliveCount,
  currentPlacement,
  inCombat,
  opponent,
  profileOf,
  shiftPlacement,
  unitCentre,
  unitDistance,
  unitsOf,
} from '../../engine/query.js';
import type {
  Action,
  Decision,
  Engine,
  GameState,
  PackChoiceFrame,
  PlayerId,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import {
  ACTIVATED,
  isArmyUnit,
  isGrudging,
  isPriest,
  isWizard,
  KHAZALITE_FACTION,
  KHAZALITE_HOLDS_EXTENSION,
  KHAZALITE_PACK_ID,
  khazaliteUnits,
  LET_IT_BE_KNOWN_ID,
  underAura,
  usedThisBattle,
} from './khazaliteCore.js';
import {
  CANNON_REVENGE_ID,
  GRIM_RETALIATION_ID,
  GRUDGEMENT_ID,
  MORTAR_REVENGE_ID,
  PROTECTION_OF_VALAYA_ID,
  REMEMBER_THEIR_NAMES_ID,
  RIGHTEOUS_WRATH_ID,
  SETTLED_WITH_A_BULLET_ID,
  TIDE_OF_STONE_ID,
  WARRIORS_OF_THE_HEARTH_ID,
} from './khazaliteWarscrolls.js';
import {
  FURY_OF_VULCATRIX_ID,
  ICHOR_ID,
  RUNE_OF_COURAGE_ID,
  RUNE_OF_DISMAY_ID,
  RUNE_OF_MIGHT_ID,
  RUNE_OF_SANCTUARY_ID,
  RUNE_OF_THE_FURNACE_ID,
  RUNE_OF_WARDING_ID,
  SUMMON_FLAME_SPITTER_ID,
  SUMMON_FYREWALL_ID,
  SUMMON_INFERNOTH_ID,
  TO_GAZUL_ID,
  TO_GRIMNIR_ID,
  TO_VALAYA_ID,
} from './khazaliteLores.js';
import {
  BATTLE_FURY_ID,
  BERSERK_FURY_ID,
  BLUNT_ID,
  FOCUSED_IRE_ID,
  FURY_OF_GRIMNIR_ID,
  MASTER_OF_RUNES_ID,
  RELENTLESS_WRATH_ID,
  WARRIOR_KINGS_ID,
  WHIRLWIND_ID,
} from './khazaliteLodge.js';
import {
  GRIMNIRS_WRATH_ID,
  GROMBRINDAL_ID,
  HONOUR_VALAYA_ID,
  INGHILDE_ID,
  SPENDING_THE_FORGE_ID,
  STAND_FIRM_ID,
} from './khazaliteHolds.js';

// ─── What a unit is worth ─────────────────────────────────────────────────────────

const NEAR = 12;

/** The distance to the closest enemy unit of the army (Infinity with none). */
const enemyGap = (scenario: Scenario, state: GameState, unit: UnitState): number =>
  unitsOf(state, opponent(unit.owner))
    .filter((e) => isArmyUnit(scenario, e))
    .reduce((best, e) => Math.min(best, unitDistance(scenario, unit, e)), Infinity);

/** A unit's points, for the part of it that still stands. */
const worth = (scenario: Scenario, unit: UnitState): number =>
  ((profileOf(scenario, unit).points ?? 0) * aliveCount(unit)) / unit.models.length;

/** Friendly units that fight soonest first: in combat, then near an enemy, then by worth. */
const soonest = (scenario: Scenario, state: GameState, units: UnitState[]): UnitState[] => {
  const rank = (u: UnitState): number =>
    inCombat(scenario, state, u) ? 0 : enemyGap(scenario, state, u) <= NEAR ? 1 : 2;
  return [...units].sort((a, b) => rank(a) - rank(b) || worth(scenario, b) - worth(scenario, a));
};

const best = (scenario: Scenario, units: UnitState[]): UnitState | undefined =>
  [...units].sort((a, b) => worth(scenario, b) - worth(scenario, a))[0];

const unitsAt = (state: GameState, ids: readonly string[]): UnitState[] =>
  ids.flatMap((id) => (state.units[id] ? [state.units[id]!] : []));

const under = (state: GameState, unit: UnitState, id: string): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === id);

// ─── Its answers to the pack's questions ──────────────────────────────────────────

/** Units whose warscroll does more with a grudge mark, the most useful first. */
const MARK_USERS: readonly string[] = [
  REMEMBER_THEIR_NAMES_ID,
  WARRIORS_OF_THE_HEARTH_ID,
  PROTECTION_OF_VALAYA_ID,
  GRIM_RETALIATION_ID,
  SETTLED_WITH_A_BULLET_ID,
  MORTAR_REVENGE_ID,
  CANNON_REVENGE_ID,
  WHIRLWIND_ID,
  BERSERK_FURY_ID,
  BLUNT_ID,
  BATTLE_FURY_ID,
  FOCUSED_IRE_ID,
  FURY_OF_GRIMNIR_ID,
  RELENTLESS_WRATH_ID,
  GRUDGEMENT_ID,
  RIGHTEOUS_WRATH_ID,
];

/** Whom to give grudge marks, best first: units without one that use it, those near the enemy. */
export function npcMarkOrder(
  scenario: Scenario,
  state: GameState,
  units: UnitState[],
): UnitState[] {
  const uses = (u: UnitState): boolean =>
    abilitiesOf(scenario, u).some((a) => MARK_USERS.includes(a.id));
  const rank = (u: UnitState): number =>
    (isGrudging(scenario, state, u) ? 2 : 0) + (uses(u) ? 0 : 1);
  return soonest(scenario, state, units).sort((a, b) => rank(a) - rank(b));
}

const MARK_QUESTIONS: readonly string[] = ['khGrudge', 'khGrudgeGeneral', 'khReclaim'];

/** The answer to a question of the pack, or null to take its default. */
function npcAnswer(scenario: Scenario, state: GameState, frame: PackChoiceFrame): string[] | null {
  const ids = frame.options.map((o) => o.id);
  const units = unitsAt(state, ids);
  if (MARK_QUESTIONS.includes(frame.key)) {
    return npcMarkOrder(scenario, state, units)
      .slice(0, frame.max)
      .map((u) => u.id);
  }
  switch (frame.key) {
    case 'khVow':
    case 'khLastOfHerClan':
    case 'khDefend':
      return soonest(scenario, state, units)
        .slice(0, frame.max)
        .map((u) => u.id);
    case 'khCouncil':
      return [npcCouncil(scenario, state, state.units[String(frame.data?.['unit'])]!, ids)];
    case 'khCouncilTarget':
    case 'khValayaTarget':
    case 'khHearth':
    case 'khTide': {
      const own = units.every((u) => u.owner === frame.player);
      const pick = own ? soonest(scenario, state, units)[0] : best(scenario, units);
      return pick ? [pick.id] : null;
    }
    default:
      return null;
  }
}

/** The war councils: protect or guide those fighting, disrupt an enemy near, else hurry on. */
function npcCouncil(
  scenario: Scenario,
  state: GameState,
  throne: UnitState,
  open: readonly string[],
): string {
  const friends = khazaliteUnits(scenario, state, throne.owner).filter((u) =>
    underAura(scenario, throne, u, NEAR),
  );
  const fighting = friends.some((u) => inCombat(scenario, state, u));
  const magic = friends.some((u) => isWizard(scenario, u) || isPriest(scenario, u));
  const order = [
    ...(fighting ? ['protection', 'disruption'] : []),
    ...(magic ? ['guidance'] : []),
    'disruption',
    'passage',
  ];
  return order.find((id) => open.includes(id)) ?? open[0]!;
}

// ─── The Ancestral Vows ───────────────────────────────────────────────────────────

/** Whether saying the vow `id` now is worth the round's only vow. */
export function npcVowWorth(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  id: string,
): boolean {
  const units = khazaliteUnits(scenario, state, player);
  const fighting = units.filter((u) => inCombat(scenario, state, u));
  switch (id) {
    case HONOUR_VALAYA_ID:
      return fighting.length >= 2 || (state.round >= 3 && fighting.length > 0);
    case GRIMNIRS_WRATH_ID:
      return units.some((u) => enemyGap(scenario, state, u) <= NEAR);
    case STAND_FIRM_ID:
      return state.active !== player && units.some((u) => enemyGap(scenario, state, u) <= NEAR);
    case GROMBRINDAL_ID:
      return (
        state.active === player && units.some((u) => isWizard(scenario, u) || isPriest(scenario, u))
      );
    default:
      return false;
  }
}

/** The vows, best first; the first one worth it is said. Inghilde is left to a player. */
const VOWS: readonly string[] = [
  HONOUR_VALAYA_ID,
  GRIMNIRS_WRATH_ID,
  STAND_FIRM_ID,
  GROMBRINDAL_ID,
];

// ─── Abilities of its units ───────────────────────────────────────────────────────

/** Abilities the hook never picks: they need a plan for a move, which is the search's to make. */
export const LEFT_ALONE: readonly string[] = [
  INGHILDE_ID,
  SPENDING_THE_FORGE_ID,
  TIDE_OF_STONE_ID,
  WARRIORS_OF_THE_HEARTH_ID,
];

/** The target the NPC gives an ability (undefined with none to give), or null not to use it. */
function npcTarget(
  scenario: Scenario,
  state: GameState,
  user: UnitState,
  id: string,
  targets: readonly string[] | undefined,
): string | undefined | null {
  if (LEFT_ALONE.includes(id)) return null;
  if (VOWS.includes(id)) {
    const first = VOWS.find(
      (v) => npcVowWorth(scenario, state, user.owner, v) && !usedThisBattle(state, user.owner, v),
    );
    return first === id ? undefined : null;
  }
  if (id === MASTER_OF_RUNES_ID || id === WARRIOR_KINGS_ID) {
    const near = khazaliteUnits(scenario, state, user.owner).filter(
      (u) => u.id !== user.id && inCombat(scenario, state, u) && underAura(scenario, user, u, NEAR),
    );
    return near.length > 0 ? undefined : null;
  }
  if (!targets || targets.length === 0) return undefined;
  const units = unitsAt(state, targets);
  if (units.some((u) => u.owner !== user.owner)) return best(scenario, units)?.id ?? null;
  // A friendly unit without the effect yet: for grudge marks, one that uses them.
  const fresh = units.filter((u) => !under(state, u, id));
  if (id === LET_IT_BE_KNOWN_ID) return npcMarkOrder(scenario, state, fresh)[0]?.id ?? null;
  return soonest(scenario, state, fresh)[0]?.id ?? null;
}

const useOf = (unit: string, abilityId: string, target: string | undefined): Action => ({
  t: 'ability',
  unit,
  abilityId,
  ...(target ? { target } : {}),
});

/** The first of the army's abilities in its own phase that is worth using. */
function npcAbility(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  d: Decision,
): Action | null {
  const { scenario } = engine;
  const units = unitsOf(state, player);
  for (const unit of units) {
    for (const o of KHAZALITE_HOLDS_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (o.t !== 'ability') continue;
      const target = npcTarget(scenario, state, unit, o.abilityId, o.targets);
      if (target !== null) return useOf(unit.id, o.abilityId, target);
    }
  }
  return null;
}

// ─── Spells and prayers ───────────────────────────────────────────────────────────

/** Whether a rune does something where its caster stands. */
export function npcRuneWorth(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  id: string,
): boolean {
  if (under(state, caster, id)) return false;
  const friends = khazaliteUnits(scenario, state, caster.owner);
  const foes = unitsOf(state, opponent(caster.owner)).filter((e) => isArmyUnit(scenario, e));
  const foesWithin = (range: number): UnitState[] =>
    foes.filter((e) => unitDistance(scenario, caster, e) <= range);
  switch (id) {
    case RUNE_OF_THE_FURNACE_ID:
      return foesWithin(12).length > 0;
    case RUNE_OF_DISMAY_ID:
      return foesWithin(6).length > 0;
    case RUNE_OF_MIGHT_ID:
      return friends.some(
        (u) => unitDistance(scenario, caster, u) <= 3 && enemyGap(scenario, state, u) <= NEAR,
      );
    case RUNE_OF_WARDING_ID:
      return foesWithin(12).length > 0;
    case RUNE_OF_SANCTUARY_ID:
      return foes.some((e) => profileOf(scenario, e).weapons.some((w) => w.kind === 'ranged'));
    case RUNE_OF_COURAGE_ID:
      return friends.some(
        (u) => underAura(scenario, caster, u, NEAR) && enemyGap(scenario, state, u) <= NEAR,
      );
    default:
      return false;
  }
}

const RUNES: readonly string[] = [
  RUNE_OF_THE_FURNACE_ID,
  RUNE_OF_DISMAY_ID,
  RUNE_OF_MIGHT_ID,
  RUNE_OF_WARDING_ID,
  RUNE_OF_COURAGE_ID,
  RUNE_OF_SANCTUARY_ID,
];

/** Summons first (they stay), then what helps a fight, then the ban on enemy set-ups. */
const PRAYERS: readonly string[] = [
  SUMMON_INFERNOTH_ID,
  SUMMON_FLAME_SPITTER_ID,
  SUMMON_FYREWALL_ID,
  TO_GRIMNIR_ID,
  FURY_OF_VULCATRIX_ID,
  TO_VALAYA_ID,
  ICHOR_ID,
  TO_GAZUL_ID,
];

/** The target of a prayer; null when it would do nothing. */
function npcPrayerTarget(
  scenario: Scenario,
  state: GameState,
  chanter: UnitState,
  id: string,
  targets: readonly string[],
): string | undefined | null {
  if (id === TO_GRIMNIR_ID) {
    return (
      best(
        scenario,
        unitsAt(state, targets).filter((u) => !under(state, u, id)),
      )?.id ?? null
    );
  }
  if (id === TO_GAZUL_ID) {
    const waiting = Object.values(state.units).some(
      (u) => u.owner !== chanter.owner && u.status === 'reserve' && isArmyUnit(scenario, u),
    );
    return waiting && !under(state, chanter, id) ? undefined : null;
  }
  if (targets.length === 0) return undefined;
  const near = unitsAt(state, targets).filter(
    (u) => !under(state, u, id) && enemyGap(scenario, state, u) <= NEAR,
  );
  return soonest(scenario, state, near)[0]?.id ?? null;
}

function npcLore(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  for (const unit of unitsOf(state, player)) {
    if (!isWizard(scenario, unit) && !isPriest(scenario, unit)) continue;
    const options = engine
      .unitOptions(state, unit.id)
      .filter((o): o is Extract<UnitOption, { t: 'ability' }> => o.t === 'ability');
    for (const id of RUNES) {
      if (options.some((o) => o.abilityId === id) && npcRuneWorth(scenario, state, unit, id)) {
        return useOf(unit.id, id, undefined);
      }
    }
    for (const id of PRAYERS) {
      const option = options.find((o) => o.abilityId === id);
      if (!option) continue;
      const target = npcPrayerTarget(scenario, state, unit, id, option.targets);
      if (target !== null) return useOf(unit.id, id, target);
    }
  }
  return null;
}

// ─── A move of the enemy movement phase ───────────────────────────────────────────

/** Fury of Grimnir and Relentless Wrath: as far toward the closest enemy as the rules let it. */
function npcStalk(engine: Engine, state: GameState, unit: UnitState, allowance: number): Action {
  const { scenario } = engine;
  const foe = unitsOf(state, opponent(unit.owner))
    .filter((e) => isArmyUnit(scenario, e))
    .sort((a, b) => unitDistance(scenario, unit, a) - unitDistance(scenario, unit, b))[0];
  if (foe) {
    const from = unitCentre(unit);
    const to = unitCentre(foe);
    const toward = Math.atan2(to.y - from.y, to.x - from.x);
    for (let dist = allowance; dist >= 0.5; dist -= 0.5) {
      for (const turn of [0, 20, -20, 45, -45]) {
        const a = toward + (turn * Math.PI) / 180;
        const placement = shiftPlacement(
          currentPlacement(unit),
          Math.cos(a) * dist,
          Math.sin(a) * dist,
        );
        if (engine.checkPlacement(state, placement).length === 0) return { t: 'place', placement };
      }
    }
  }
  return { t: 'pass' };
}

// ─── The hook ─────────────────────────────────────────────────────────────────────

export const KHAZALITE_HOLDS_NPC: NpcHook = {
  packId: KHAZALITE_PACK_ID,
  factions: [KHAZALITE_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (!d) return null;
    const { scenario } = engine;
    const top = state.stack[state.stack.length - 1];
    if (top?.t === 'packChoice' && top.packId === KHAZALITE_PACK_ID && top.player === player) {
      const ids = npcAnswer(scenario, state, top);
      return ids ? { t: 'choose', value: ids.join(',') } : null;
    }
    if (d.kind === 'place' && top?.t === 'place' && top.leaveCombat && top.noFurtherFrom) {
      const unit = state.units[top.unit]!;
      return unit.owner === player ? npcStalk(engine, state, unit, top.allowance) : null;
    }
    if (d.kind === 'reaction' && d.player === player) {
      for (const o of d.options) {
        if (o.ability !== 'pack' || !o.abilityId) continue;
        if (!ACTIVATED.some((a) => a.id === o.abilityId)) continue;
        const user = state.units[o.unit]!;
        const target = npcTarget(scenario, state, user, o.abilityId, o.targets);
        if (target !== null) return useOf(o.unit, o.abilityId, target);
      }
      return null;
    }
    if (d.kind !== 'main' || state.active !== player || state.stack.length !== 0) return null;
    return (
      npcAbility(engine, state, player, d) ??
      (state.phase === 'hero' ? npcLore(engine, state, player) : null)
    );
  },
};

registerNpcHook(KHAZALITE_HOLDS_NPC);
