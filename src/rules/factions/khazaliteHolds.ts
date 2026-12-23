/**
 * Khazalite Holds, from data/factions/khazalite-holds.json (tasks KH4 to KH8 in
 * docs/factions/khazalite-holds.md): the battle traits, the Magmic Battleforge, the battle
 * formations and the enhancements. Readings are I700 onward in docs/RULES-DECISIONS.md.
 *
 * KH4: the battle traits (Thorgrim's Beard!, Reclaim the Karaks, Let It Be Known!, Gazul,
 * Remember the Fallen! and the five Ancestral Vows) and the Magmic Battleforge.
 *
 * KH5: War Callers, Hearthsworn Defenders, Unyielding Anvil and Wayfarer Nomads; the heroic
 * traits, artefacts of power and Marks of Vulcatrix.
 */
import {
  abilitiesOf,
  effectsOnUnit,
  registerAbility,
  ritualPointsBarred,
} from '../../engine/abilities/effects.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import type { Ctx } from '../../engine/ctx.js';
import { rollD3, rollD6 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage, modelRoom } from '../../engine/damage.js';
import { terrainFeatures, whollyWithinFeature } from '../../engine/overgrowth.js';
import {
  aliveCount,
  aliveIndices,
  COMBAT_RANGE,
  DIST_EPS,
  enemiesInCombat,
  inCombat,
  opponent,
  profileOf,
  unitFootprints,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import { relocateGap } from '../../engine/relocate.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { pointInPolygon } from '../../geom/index.js';
import type { ObjectiveSpec } from '../../data/battlefield.js';
import { OBJECTIVE_MARKER_RADIUS } from '../../engine/wyldwood.js';
import { activeObjectives, contestedObjective, footprintToPoint } from '../core/objectives.js';
import {
  friendlyTerritories,
  unitContestsObjective,
  unitWhollyWithinPolygons,
} from '../core/tactics/shared.js';
import {
  activated,
  ACTIVATED,
  ANSWERS,
  armyHas,
  armyTarget,
  armyUser,
  ask,
  canBeMarked,
  chargedThisRound,
  DUARDIN,
  FIGHT_DONE,
  friendsNear,
  giveMark,
  GRIMMDRON,
  has,
  hasRage,
  HERO,
  HERO_AURA,
  HOOKS,
  INFANTRY,
  isAlone,
  isCompanion,
  isGeneral,
  isKhazalite,
  isPriest,
  isWizard,
  khazaliteUnits,
  KROMDRON,
  lay,
  layForRound,
  LET_IT_BE_KNOWN_ID,
  MARK_EFFECTS,
  markable,
  note,
  passive,
  plusAttacks,
  plusDamage,
  readState,
  removeMark,
  returnModels,
  ROUND_EFFECTS,
  spendRage,
  standing,
  stateOf,
  strings,
  thisTurn,
  turnKey,
  underAura,
  unitChoices,
  VALAYAN,
  withAbility,
} from './khazaliteCore.js';
export * from './khazaliteCore.js';
export * from './khazaliteWarscrolls.js';
export * from './khazaliteLores.js';
export * from './khazaliteLodge.js';

// ─── KH4: Thorgrim's Beard! ───────────────────────────────────────────────────────

export const THORGRIMS_BEARD_ID = '4c4e-8d84-3e9a-b039';
const GRUDGE_KEY = 'khGrudge';
const GRUDGE_GENERAL_KEY = 'khGrudgeGeneral';
const MAX_GRUDGES = 3;

passive(THORGRIMS_BEARD_ID, "Thorgrim's Beard! There Are Grudges to Be Settled!");

type Grudge = 'destroyed' | 'contest' | 'charge' | 'general';
const GRUDGE_TEXT: Record<Grudge, string> = {
  destroyed: 'A friendly unit was destroyed this turn.',
  contest: 'A Kromdron unit is contesting an objective that an enemy unit also contests.',
  charge: 'A Grimmdron unit charged this turn, is in combat and did not destroy an enemy unit.',
  general: 'Your general was damaged this turn. Your general cannot be given this mark.',
};

const destroyedThisTurn = (state: GameState, player: PlayerId): UnitState[] =>
  (state.unitsDestroyedThisTurn ?? [])
    .filter((d) => d.owner === player)
    .flatMap((d) => (state.units[d.id] ? [state.units[d.id]!] : []));

/** The grudges of Thorgrim's Beard! that apply at the end of this turn. */
export function grudgesMet(scenario: Scenario, state: GameState, player: PlayerId): Grudge[] {
  const out: Grudge[] = [];
  const units = khazaliteUnits(scenario, state, player);
  if (destroyedThisTurn(state, player).some((u) => isKhazalite(scenario, u))) out.push('destroyed');
  const foes = unitsOf(state, opponent(player));
  const kromdron = units.filter((u) => has(scenario, u, KROMDRON));
  if (
    activeObjectives(scenario, state).some(
      (o) =>
        kromdron.some((u) => unitContestsObjective(scenario, u, o)) &&
        foes.some((e) => unitContestsObjective(scenario, e, o)),
    )
  ) {
    out.push('contest');
  }
  const destroyers = thisTurn(state, player)?.destroyers ?? [];
  if (
    units.some(
      (u) =>
        has(scenario, u, GRIMMDRON) &&
        u.charged &&
        inCombat(scenario, state, u) &&
        !destroyers.includes(u.id),
    )
  ) {
    out.push('charge');
  }
  if (units.some((u) => isGeneral(scenario, u) && (state.damagedInPhases?.[u.id] ?? []).length > 0))
    out.push('general');
  return out;
}

/** Asks for the first grudge of `queue` that has a unit to mark, up to 3 marks in all. */
function askGrudge(ctx: Ctx, player: PlayerId, queue: readonly string[], given: number): void {
  if (given >= MAX_GRUDGES) return;
  for (let i = 0; i < queue.length; i++) {
    const grudge = queue[i] as Grudge;
    const units = markable(ctx.scenario, ctx.s, player).filter(
      (u) => grudge !== 'general' || !isGeneral(ctx.scenario, u),
    );
    if (units.length === 0) continue;
    ask(ctx, player, GRUDGE_KEY, {
      title: "Thorgrim's Beard! There Are Grudges to Be Settled!",
      prompt: `${GRUDGE_TEXT[grudge]} Pick a friendly unit to give 1 grudge mark.`,
      options: unitChoices(units),
      min: 0,
      max: 1,
      units: true,
      defaults: [units[0]!.id],
      data: { queue: queue.slice(i + 1), given },
    });
    return;
  }
}

ANSWERS.set(GRUDGE_KEY, (ctx, player, ids, data) => {
  const unit = ids[0] ? ctx.s.units[ids[0]] : undefined;
  const marked = !!unit && giveMark(ctx, unit, "Thorgrim's Beard!");
  askGrudge(ctx, player, strings(data['queue']), Number(data['given'] ?? 0) + (marked ? 1 : 0));
});

ANSWERS.set(GRUDGE_GENERAL_KEY, (ctx, _player, ids) => {
  for (const id of ids) giveMark(ctx, ctx.s.units[id]!, "Thorgrim's Beard!");
});

/** Thorgrim's Beard!, End of Any Turn. */
function settleGrudges(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!destroyedThisTurn(s, player).some((u) => isGeneral(scenario, u))) {
    askGrudge(ctx, player, grudgesMet(scenario, s, player), 0);
    return;
  }
  const units = markable(scenario, s, player);
  if (units.length === 0) return;
  ask(ctx, player, GRUDGE_GENERAL_KEY, {
    title: "Thorgrim's Beard! There Are Grudges to Be Settled!",
    prompt: `Your general was destroyed this turn. Give up to ${MAX_GRUDGES} friendly units 1 grudge mark each.`,
    options: unitChoices(units),
    min: 0,
    max: Math.min(MAX_GRUDGES, units.length),
    units: true,
    defaults: units.slice(0, MAX_GRUDGES).map((u) => u.id),
  });
}

// ─── KH4: Reclaim the Karaks ──────────────────────────────────────────────────────

export const RECLAIM_THE_KARAKS_ID = 'eca0-ee4f-0567-6047';
const RECLAIM_KEY = 'khReclaim';

passive(RECLAIM_THE_KARAKS_ID, 'Reclaim the Karaks');

/** Objectives whose marker stands in `player`'s territory that the opponent has just taken. */
function objectivesLost(ctx: Ctx, player: PlayerId): number {
  const mine = friendlyTerritories(ctx.scenario, player);
  return ctx.events.filter((ev) => {
    if (ev.t !== 'objective' || ev.controller !== opponent(player)) return false;
    const o = ctx.scenario.battlefield.objectives.find((x) => x.id === ev.objective);
    return !!o && mine.some((poly) => pointInPolygon([o.x, o.y], poly));
  }).length;
}

function askReclaim(ctx: Ctx, player: PlayerId): void {
  const lost = objectivesLost(ctx, player);
  const units = markable(ctx.scenario, ctx.s, player);
  if (units.length === 0) return;
  for (let i = 0; i < lost; i++) {
    ask(ctx, player, RECLAIM_KEY, {
      title: 'Reclaim the Karaks',
      prompt:
        'Your opponent has gained control of an objective in your territory. Pick a friendly unit to give 1 grudge mark.',
      options: unitChoices(units),
      min: 0,
      max: 1,
      units: true,
      defaults: [units[0]!.id],
    });
  }
}

ANSWERS.set(RECLAIM_KEY, (ctx, _player, ids) => {
  if (ids[0]) giveMark(ctx, ctx.s.units[ids[0]]!, 'Reclaim the Karaks');
});

/** A unit that has resolved a Retreat ability loses 1 grudge mark. */
function shameRetreats(ctx: Ctx, player: PlayerId): void {
  for (const ev of ctx.events) {
    if (ev.t !== 'moved' || ev.kind !== 'retreat') continue;
    const unit = ctx.s.units[ev.unit];
    if (unit?.owner === player) removeMark(ctx, unit, 'Reclaim the Karaks');
  }
}

// ─── KH4: Let It Be Known! ────────────────────────────────────────────────────────

activated({
  id: LET_IT_BE_KNOWN_ID,
  name: 'Let It Be Known!',
  phase: 'hero',
  turn: 'your',
  limit: 'armyTurn',
  users: (sc, s, player) => khazaliteUnits(sc, s, player).filter((u) => has(sc, u, HERO)),
  targets: (sc, s, unit) =>
    friendsNear(sc, s, unit, HERO_AURA, (u) => !has(sc, u, HERO) && canBeMarked(sc, u)),
  use: (ctx, unit, target) => {
    lay(ctx, unit, target.id, LET_IT_BE_KNOWN_ID, 'Let It Be Known!', 'startOfNextTurn');
    note(ctx, `Let It Be Known!: ${target.name} has 1 additional grudge mark.`);
  },
});
MARK_EFFECTS.set(LET_IT_BE_KNOWN_ID, (_eff, _unit, marks) => marks + 1);

// ─── KH4: Gazul, Remember the Fallen! ─────────────────────────────────────────────

export const GAZUL_ID = '7cb1-188a-3fcf-6773';

/** At least half the unit's models have been slain (and not returned). */
export const halfSlain = (unit: UnitState): boolean =>
  aliveCount(unit) * 2 <= unit.models.length && aliveCount(unit) > 0;

passive(GAZUL_ID, 'Gazul, Remember the Fallen!', {
  battleTraitWeaponFor: (unit, weapon, scenario) =>
    weapon.kind === 'melee' &&
    !isCompanion(weapon) &&
    halfSlain(unit) &&
    isKhazalite(scenario, unit) &&
    has(scenario, unit, DUARDIN)
      ? plusAttacks(weapon, 1)
      : weapon,
});

// ─── KH4: the Ancestral Vows ──────────────────────────────────────────────────────

export const HONOUR_VALAYA_ID = '817a-ee17-bcf0-5b1f';
export const INGHILDE_ID = 'b00a-6300-1e23-37b6';
export const STAND_FIRM_ID = '436b-d392-63ba-fc0a';
export const GRIMNIRS_WRATH_ID = '0142-f4f3-fe72-1c97';
export const GROMBRINDAL_ID = 'b976-01d8-5b6e-a613';

const VOW_TARGETS = 3;
const VOW_WARD = 4;
const VOW_WARD_RANGE = 12;
const INGHILDE_RANGE = 6;
const INGHILDE_TOGETHER = 3;
const VOW_KEY = 'khVow';
const VALAYA_TARGET_KEY = 'khValayaTarget';
const VALAYA_HEAL_KEY = 'khValayaHeal';
const INGHILDE_UNIT_KEY = 'khInghildeUnit';
const INGHILDE_HERO_KEY = 'khInghildeHero';

/** Whom the vows affect: friendly Duardin Khazalite Holds units, never Gotrek (I704). */
const vowTargets = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  khazaliteUnits(scenario, state, player).filter(
    (u) => has(scenario, u, DUARDIN) && canBeMarked(scenario, u),
  );

const blessable = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  vowTargets(scenario, state, player).filter((u) => inCombat(scenario, state, u));

function vow(
  id: string,
  name: string,
  can: (scenario: Scenario, state: GameState, player: PlayerId) => boolean,
  use: (ctx: Ctx, unit: UnitState) => void,
  extra: Partial<AbilityDefinition> = {},
): void {
  activated(
    {
      id,
      name,
      phase: 'hero',
      turn: 'any',
      limit: 'armyBattle',
      users: (sc, s, player) => {
        const user = armyUser(sc, s, player);
        return user ? [user] : [];
      },
      can: (sc, s, unit) => readState(s, unit.owner).vowRound !== s.round && can(sc, s, unit.owner),
      use: (ctx, unit) => {
        stateOf(ctx.s, unit.owner).vowRound = ctx.s.round;
        use(ctx, unit);
      },
    },
    extra,
  );
}

/** "Pick up to 3 friendly Duardin Khazalite Holds units" for the vow `id`. */
function askVowTargets(
  ctx: Ctx,
  user: UnitState,
  id: string,
  name: string,
  prompt: string,
  units: UnitState[],
): void {
  ask(ctx, user.owner, VOW_KEY, {
    title: name,
    prompt,
    options: unitChoices(units),
    min: 1,
    max: Math.min(VOW_TARGETS, units.length),
    units: true,
    defaults: units.slice(0, VOW_TARGETS).map((u) => u.id),
    data: { vow: id, user: user.id },
  });
}

ANSWERS.set(VOW_KEY, (ctx, player, ids, data) => {
  const id = String(data['vow']);
  const user = ctx.s.units[String(data['user'])]!;
  if (id === HONOUR_VALAYA_ID) {
    nextBlessing(ctx, player, ids);
    return;
  }
  const name = ACTIVATED.find((d) => d.id === id)!.name;
  for (const target of ids) layForRound(ctx, user, target, id, name);
  note(ctx, `${name} ${ids.map((t) => ctx.s.units[t]!.name).join(', ')}.`);
});

// We Honour Valaya!: each blessed unit in turn picks its enemy, rolls and heals (I705).

vow(
  HONOUR_VALAYA_ID,
  'We Honour Valaya!',
  (sc, s, player) => blessable(sc, s, player).length > 0,
  (ctx, unit) =>
    askVowTargets(
      ctx,
      unit,
      HONOUR_VALAYA_ID,
      'We Honour Valaya!',
      'Pick up to 3 friendly units in combat. Each inflicts D3 mortal damage (3 for Valayan units) on an enemy unit in combat with it, then heals or returns that much Health.',
      blessable(ctx.scenario, ctx.s, unit.owner),
    ),
);

function nextBlessing(ctx: Ctx, player: PlayerId, queue: readonly string[]): void {
  for (let i = 0; i < queue.length; i++) {
    const unit = ctx.s.units[queue[i]!];
    if (!unit || unit.status !== 'battlefield') continue;
    const foes = enemiesInCombat(ctx.scenario, ctx.s, unit);
    if (foes.length === 0) continue;
    const rest = queue.slice(i + 1);
    if (foes.length === 1) {
      if (!bless(ctx, player, unit, foes[0]!, rest)) return;
      continue;
    }
    ask(ctx, player, VALAYA_TARGET_KEY, {
      title: 'We Honour Valaya!',
      prompt: `Pick an enemy unit in combat with ${unit.name}.`,
      options: unitChoices(foes),
      min: 1,
      max: 1,
      units: true,
      defaults: [foes[0]!.id],
      data: { unit: unit.id, queue: [...rest] },
    });
    return;
  }
}

ANSWERS.set(VALAYA_TARGET_KEY, (ctx, player, ids, data) => {
  const queue = strings(data['queue']);
  const unit = ctx.s.units[String(data['unit'])]!;
  if (bless(ctx, player, unit, ctx.s.units[ids[0]!]!, queue)) nextBlessing(ctx, player, queue);
});

/** Rolls for one blessed unit. False when it asks whether to heal or return models. */
function bless(
  ctx: Ctx,
  player: PlayerId,
  unit: UnitState,
  foe: UnitState,
  rest: readonly string[],
): boolean {
  const { scenario } = ctx;
  const value = has(scenario, unit, VALAYAN)
    ? 3
    : rollD3(ctx, player, `We Honour Valaya! (${unit.name})`);
  inflictMortalDamage(ctx, foe, value, 'We Honour Valaya!');
  const health = profileOf(scenario, unit).health;
  const canReturn = modelRoom(unit) > 0 && health <= value;
  const canHeal = unit.damage > 0;
  if (canReturn && canHeal) {
    ask(ctx, player, VALAYA_HEAL_KEY, {
      title: 'We Honour Valaya!',
      prompt: `${unit.name}: heal ${value} damage points, or return slain models worth up to ${value} Health.`,
      options: [
        { id: 'return', label: `Return ${Math.floor(value / health)} slain model(s)` },
        { id: 'heal', label: `Heal ${value}` },
      ],
      min: 1,
      max: 1,
      defaults: ['return'],
      data: { unit: unit.id, value, queue: [...rest] },
    });
    return false;
  }
  if (canReturn) blessReturn(ctx, unit, value);
  else if (canHeal) healUnit(ctx, unit, value, 'We Honour Valaya!');
  return true;
}

function blessReturn(ctx: Ctx, unit: UnitState, value: number): void {
  const n = returnModels(ctx, unit, value);
  note(ctx, `We Honour Valaya!: ${n} slain model(s) return to ${unit.name}.`);
}

ANSWERS.set(VALAYA_HEAL_KEY, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const value = Number(data['value']);
  if (ids[0] === 'return') blessReturn(ctx, unit, value);
  else healUnit(ctx, unit, value, 'We Honour Valaya!');
  nextBlessing(ctx, player, strings(data['queue']));
});

// Inghilde, Our Light in the Darkness: 1 unit and 1 Hero by the same terrain feature (I706).

/** The terrain features `unit` is wholly within 6" of. */
const featuresNear = (scenario: Scenario, state: GameState, unit: UnitState): string[] =>
  terrainFeatures(scenario, state)
    .filter((f) => whollyWithinFeature(scenario, f, unitFootprints(scenario, unit), INGHILDE_RANGE))
    .map((f) => f.id);

const inghildeUnits = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  hero: boolean,
): UnitState[] =>
  khazaliteUnits(scenario, state, player).filter(
    (u) =>
      canBeMarked(scenario, u) &&
      has(scenario, u, INFANTRY) &&
      has(scenario, u, HERO) === hero &&
      !inCombat(scenario, state, u) &&
      featuresNear(scenario, state, u).length > 0,
  );

vow(
  INGHILDE_ID,
  'Inghilde, Our Light in the Darkness',
  (sc, s, player) =>
    inghildeUnits(sc, s, player, false).length > 0 || inghildeUnits(sc, s, player, true).length > 0,
  (ctx, unit) => {
    const units = inghildeUnits(ctx.scenario, ctx.s, unit.owner, false);
    if (units.length === 0) {
      askInghildeHero(ctx, unit.owner, undefined);
      return;
    }
    ask(ctx, unit.owner, INGHILDE_UNIT_KEY, {
      title: 'Inghilde, Our Light in the Darkness',
      prompt:
        'Pick a friendly Infantry unit to set up again wholly within 6" of a terrain feature and more than 9" from all enemy units, or none to pick only a Hero.',
      options: unitChoices(units),
      min: 0,
      max: 1,
      units: true,
      defaults: [units[0]!.id],
    });
  },
);

function askInghildeHero(ctx: Ctx, player: PlayerId, unit: UnitState | undefined): void {
  const { scenario, s } = ctx;
  const near = unit && featuresNear(scenario, s, unit);
  const heroes = inghildeUnits(scenario, s, player, true).filter(
    (h) => !near || featuresNear(scenario, s, h).some((f) => near.includes(f)),
  );
  if (heroes.length === 0) {
    if (unit) moveByInghilde(ctx, [unit]);
    return;
  }
  ask(ctx, player, INGHILDE_HERO_KEY, {
    title: 'Inghilde, Our Light in the Darkness',
    prompt: unit
      ? `Pick an Infantry Hero by the same terrain feature to be set up within 3" of ${unit.name}, or none.`
      : 'Pick an Infantry Hero to set up again wholly within 6" of a terrain feature and more than 9" from all enemy units.',
    options: unitChoices(heroes),
    min: unit ? 0 : 1,
    max: 1,
    units: true,
    defaults: unit ? [] : [heroes[0]!.id],
    data: { unit: unit?.id ?? '' },
  });
}

ANSWERS.set(INGHILDE_UNIT_KEY, (ctx, player, ids) =>
  askInghildeHero(ctx, player, ids[0] ? ctx.s.units[ids[0]] : undefined),
);
ANSWERS.set(INGHILDE_HERO_KEY, (ctx, _player, ids, data) => {
  const picked = [String(data['unit'] ?? ''), ids[0] ?? ''].flatMap((id) =>
    ctx.s.units[id] ? [ctx.s.units[id]!] : [],
  );
  moveByInghilde(ctx, picked);
});

/** The first unit is set up, then the second within 3" of it. */
function moveByInghilde(ctx: Ctx, units: UnitState[]): void {
  units
    .map((unit, i) => ({ unit, first: i > 0 ? units[0] : undefined }))
    .reverse()
    .forEach(({ unit, first }) =>
      ctx.s.stack.push({
        t: 'place',
        unit: unit.id,
        reason: 'relocate',
        allowance: 0,
        dice: [],
        minEnemyGap: relocateGap('frosts'),
        relocate: {
          kind: 'frosts',
          reach: INGHILDE_RANGE,
          ...(first ? { near: { unit: first.id, range: INGHILDE_TOGETHER } } : {}),
        },
      }),
    );
}

vow(
  STAND_FIRM_ID,
  'By Grungni, Stand Firm!',
  (sc, s, player) => vowTargets(sc, s, player).length > 0,
  (ctx, unit) =>
    askVowTargets(
      ctx,
      unit,
      STAND_FIRM_ID,
      'By Grungni, Stand Firm!',
      'Pick up to 3 friendly units. For the rest of the battle round, until the unit uses a Charge ability, subtract 1 from the Rend of melee weapons that target it. It does nothing for a unit that has already charged this battle round.',
      vowTargets(ctx.scenario, ctx.s, unit.owner),
    ),
  {
    effectModifiers: (eff, sit, _scenario, state) =>
      sit.target.id === eff.targetUnit &&
      sit.mode === 'fight' &&
      !chargedThisRound(state, sit.target)
        ? [{ stat: 'rend', value: -1, source: 'By Grungni, Stand Firm!' }]
        : [],
  },
);
ROUND_EFFECTS.add(STAND_FIRM_ID);

vow(
  GRIMNIRS_WRATH_ID,
  "Grimnir's Wrath Will Burn Bright!",
  (sc, s, player) => vowTargets(sc, s, player).length > 0,
  (ctx, unit) =>
    askVowTargets(
      ctx,
      unit,
      GRIMNIRS_WRATH_ID,
      "Grimnir's Wrath Will Burn Bright!",
      'Pick up to 3 friendly units. For the rest of the battle round, add 1 to wound rolls for their combat attacks, and Grimmdron Infantry among them have Strike-first in a turn in which they charged.',
      vowTargets(ctx.scenario, ctx.s, unit.owner),
    ),
  {
    effectModifiers: (eff, sit) =>
      sit.attacker.id === eff.targetUnit && sit.mode === 'fight'
        ? [{ stat: 'wound', value: 1, source: "Grimnir's Wrath Will Burn Bright!" }]
        : [],
    effectGrants: (_eff, unit, scenario) =>
      unit.charged && has(scenario, unit, INFANTRY, GRIMMDRON)
        ? { keywords: ['STRIKE-FIRST'] }
        : {},
  },
);
ROUND_EFFECTS.add(GRIMNIRS_WRATH_ID);

vow(
  GROMBRINDAL_ID,
  'Enlighten Us with Your Wisdom, Grombrindal!',
  () => true,
  (ctx, unit) => {
    layForRound(
      ctx,
      unit,
      armyTarget(unit.owner),
      GROMBRINDAL_ID,
      'Enlighten Us with Your Wisdom, Grombrindal!',
    );
    note(
      ctx,
      'Enlighten Us with Your Wisdom, Grombrindal!: +1 to casting and chanting rolls, and Ward (4+) against magic near a Wizard or Priest, for the rest of the battle round.',
    );
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) => {
      if (unit.owner !== eff.owner || !canBeMarked(scenario, unit)) return {};
      const warded = khazaliteUnits(scenario, state, unit.owner).some(
        (u) =>
          (isWizard(scenario, u) || isPriest(scenario, u)) &&
          unitWhollyWithin(scenario, u, unit, VOW_WARD_RANGE),
      );
      return { castingBonus: 1, ...(warded ? { magicWard: VOW_WARD } : {}) };
    },
  },
);
ROUND_EFFECTS.add(GROMBRINDAL_ID);

// ─── KH4: the Magmic Battleforge ──────────────────────────────────────────────────

export const SPENDING_THE_FORGE_ID = '1942-0170-ec96-0dfa';
export const MOLTEN_BLESSING_ID = '0358-d77b-3beb-2f85';
const MOLTEN_KEY = 'khMolten';

/** Friendly Grimmdron Priests within the Battleforge's combat range. */
export const forgePriests = (scenario: Scenario, state: GameState, forge: UnitState): UnitState[] =>
  khazaliteUnits(scenario, state, forge.owner).filter(
    (u) =>
      has(scenario, u, GRIMMDRON) &&
      isPriest(scenario, u) &&
      unitsWithin(scenario, forge, u, COMBAT_RANGE),
  );

activated({
  id: SPENDING_THE_FORGE_ID,
  name: 'Spending the Forge',
  phase: 'hero',
  turn: 'your',
  limit: 'armyBattle',
  targets: forgePriests,
  use: (ctx, forge, priest) => {
    stateOf(ctx.s, forge.owner).forgeSpent = true;
    note(ctx, `Spending the Forge: ${priest.name} expends the power of ${forge.name}.`);
    for (const unit of khazaliteUnits(ctx.scenario, ctx.s, forge.owner)) {
      if (!has(ctx.scenario, unit, GRIMMDRON) || unit.damage <= 0) continue;
      const value = rollD3(ctx, unit.owner, `Spending the Forge (${unit.name})`);
      healUnit(ctx, unit, value, 'Spending the Forge');
    }
  },
});

registerAbility({
  id: MOLTEN_BLESSING_ID,
  name: 'Molten Blessing',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ chantingBonus: 1 }),
  effectUnbindsAsWizard: true,
});

/** Molten Blessing, Start of Any Turn. */
function askMolten(ctx: Ctx, player: PlayerId): void {
  if (readState(ctx.s, player).forgeSpent) return;
  for (const forge of withAbility(ctx.scenario, ctx.s, player, MOLTEN_BLESSING_ID)) {
    const priests = forgePriests(ctx.scenario, ctx.s, forge);
    if (priests.length === 0) continue;
    ask(ctx, player, MOLTEN_KEY, {
      title: 'Molten Blessing',
      prompt:
        'Pick a Grimmdron Priest beside the Battleforge: this turn it adds 1 to chanting rolls and can unbind as a Wizard (1).',
      options: unitChoices(priests),
      min: 0,
      max: 1,
      units: true,
      defaults: [priests[0]!.id],
      data: { forge: forge.id },
    });
  }
}

ANSWERS.set(MOLTEN_KEY, (ctx, _player, ids, data) => {
  const forge = ctx.s.units[String(data['forge'])];
  if (!ids[0] || !forge) return;
  lay(ctx, forge, ids[0], MOLTEN_BLESSING_ID, 'Molten Blessing', 'turn');
  note(ctx, `Molten Blessing: ${ctx.s.units[ids[0]]!.name} is blessed this turn.`);
});

// ─── KH5: battle formations ───────────────────────────────────────────────────────

export const BELLICOSE_ID = 'a497-c98b-8b55-25ec';
export const LOCK_SHIELDS_ID = '45b1-a9bd-3c27-6dfb';
export const STALWART_ID = '3617-7d31-0b4d-1cd2';
export const ROAMERS_ID = '9b46-b6ab-5dc9-379a';

/** An enemy unit of `player`'s in combat with a friendly Khazalite Holds unit. */
const foeInCombat = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  unit: UnitState,
): boolean =>
  unit.owner !== player &&
  unit.status === 'battlefield' &&
  enemiesInCombat(scenario, state, unit).some((u) => isKhazalite(scenario, u));

standing(BELLICOSE_ID, 'Bellicose Belligerents', {
  effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
    foeInCombat(scenario, state, eff.owner, unit) ? -3 : 0,
});

/** Every model of `unit` contests an objective its army controls. */
const holdsObjective = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  aliveIndices(unit).every((i) => {
    const o = contestedObjective(scenario, unit, i, state);
    return !!o && state.objectives.find((x) => x.id === o.id)?.controller === unit.owner;
  });

standing(LOCK_SHIELDS_ID, 'Lock Shields!', {
  effectModifiers: (eff, sit, scenario, state) =>
    sit.mode === 'shoot' &&
    sit.target.owner === eff.owner &&
    isKhazalite(scenario, sit.target) &&
    (unitWhollyWithinPolygons(scenario, sit.target, friendlyTerritories(scenario, eff.owner)) ||
      holdsObjective(scenario, state, sit.target))
      ? [{ stat: 'hit', value: -1, source: 'Lock Shields!' }]
      : [],
});

standing(STALWART_ID, 'Stalwart Resolve', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    foeInCombat(scenario, state, eff.owner, unit) ? { pileInPenalty: 1 } : {},
});

// Well-travelled Roamers: a failed charge roll is re-rolled for the player; a run roll is asked
// about once it is rolled (I709).

const ROAMERS = 'Well-travelled Roamers';
const ROAMERS_RANGE = 6;
const ROAMERS_KEY = 'khRoamers';

const canRoam = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  isKhazalite(scenario, unit) &&
  !(state.players[unit.owner].usedOncePerTurn ?? []).includes(ROAMERS_ID) &&
  isAlone(scenario, state, unit, ROAMERS_RANGE);

standing(ROAMERS_ID, ROAMERS, {
  kind: 'activated',
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner && state.phase === 'charge' && canRoam(scenario, state, unit)
      ? { chargeReroll: ROAMERS }
      : {},
});

const spendRoamers = (s: GameState, player: PlayerId): void => {
  s.players[player].usedOncePerTurn = [...(s.players[player].usedOncePerTurn ?? []), ROAMERS_ID];
};

/** A charge roll re-rolled with Well-travelled Roamers uses it up. */
function countRoamers(ctx: Ctx, player: PlayerId): void {
  if (
    ctx.s.active === player &&
    ctx.events.some((e) => e.t === 'note' && e.text.endsWith(`(${ROAMERS}).`))
  ) {
    spendRoamers(ctx.s, player);
  }
}

function askRoamers(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!armyHas(scenario, player, ROAMERS_ID)) return;
  const top = s.stack[s.stack.length - 1];
  if (top?.t !== 'place' || top.reason !== 'run' || top.dice.length === 0) return;
  const unit = s.units[top.unit]!;
  if (unit.owner !== player || !canRoam(scenario, s, unit)) return;
  const st = stateOf(s, player);
  const key = `${turnKey(s)}:${unit.id}`;
  if (st.roamAsked === key) return;
  st.roamAsked = key;
  const roll = top.dice[0]!;
  ask(ctx, player, ROAMERS_KEY, {
    title: ROAMERS,
    prompt: `${unit.name} rolled a ${roll} for its run. Re-roll it (once per turn)?`,
    options: [
      { id: 'reroll', label: 'Re-roll' },
      { id: 'keep', label: `Keep the ${roll}` },
    ],
    min: 1,
    max: 1,
    defaults: [roll <= 3 ? 'reroll' : 'keep'],
  });
}

ANSWERS.set(ROAMERS_KEY, (ctx, player, ids) => {
  const top = ctx.s.stack[ctx.s.stack.length - 1];
  if (ids[0] !== 'reroll' || top?.t !== 'place') return;
  spendRoamers(ctx.s, player);
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player, label: ROAMERS, dice: [die] });
  top.allowance += die - top.dice[0]!;
  top.dice = [die, ...top.dice.slice(1)];
});

HOOKS.afterAction.push(countRoamers);
HOOKS.afterActionChoices.push(askRoamers);

// ─── KH5: heroic traits ───────────────────────────────────────────────────────────

export const LONG_OF_BEARD_ID = 'b449-d615-518a-afb7';
export const INNATE_RESONANCE_ID = '98bd-6af7-c6e7-6157';
export const SWORN_ID = 'baad-d0fc-fc6a-e941';
const RALLY_ROLLS = 3;
const MAX_TOKENS = 3;

passive(LONG_OF_BEARD_ID, 'Long of Beard or Braid', {
  auraGrants: (source, unit, scenario) =>
    underAura(scenario, source, unit, HERO_AURA) ? { extraRallyRolls: RALLY_ROLLS } : {},
});

passive(INNATE_RESONANCE_ID, 'Innate Resonance', {
  // A Priest gains no Wizard level; any other unit gains 1 (I710).
  enhancesProfile: (profile) =>
    profile.priest > 0
      ? profile
      : {
          ...profile,
          wizard: profile.wizard + 1,
          keywords: [...new Set([...profile.keywords, 'WIZARD'])],
        },
  auraGrants: (source, unit, scenario) =>
    unit.isManifestation && unit.owner !== source.owner && unitsWithin(scenario, source, unit, 12)
      ? { keywords: ['STRIKE-LAST'] }
      : {},
});

passive(SWORN_ID, 'Sworn to Vengeance', {
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee' && !isCompanion(weapon)
      ? plusAttacks(weapon, Number(eff.data?.['tokens'] ?? 0))
      : weapon,
});

/** The vengeance tokens `unit` has. */
export const vengeanceTokens = (state: GameState, unit: UnitState): number =>
  Number(effectsOnUnit(state, unit.id).find((e) => e.id === SWORN_ID)?.data?.['tokens'] ?? 0);

/** Sworn to Vengeance, End of Any Turn: used for the player whenever it gives a token (I711). */
function gainVengeance(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const unit of withAbility(scenario, s, player, SWORN_ID)) {
    const hurt = thisTurn(s, player)?.own[unit.id] ?? [];
    if (!hurt.some((id) => s.units[id]?.status === 'destroyed')) continue;
    const tokens = Math.min(MAX_TOKENS, vengeanceTokens(s, unit) + 1);
    s.effects = (s.effects ?? []).filter((e) => e.id !== SWORN_ID || e.targetUnit !== unit.id);
    lay(ctx, unit, unit.id, SWORN_ID, 'Sworn to Vengeance', 'battle', { tokens });
    note(ctx, `Sworn to Vengeance: ${unit.name} has ${tokens} vengeance token(s).`);
  }
}
HOOKS.turnEndChoices.push(gainVengeance);

// ─── KH5: artefacts of power ──────────────────────────────────────────────────────

export const HEARTHFLARES_ID = 'b0bd-6160-aabc-d2c2';
export const FLAMESCALE_ID = 'e8ad-3ee8-2a8c-0ec8';
export const RUNIC_WEAPON_ID = 'b336-d97a-5a82-2331';
const HEARTHFLARES_RANGE = 12;
const HEARTHFLARES_CONTROL = 5;
const HEARTHFLARES_KEY = 'khHearthflares';
const RUNIC_KEY = 'khRunicWeapon';

export const objectivesNear = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
): ObjectiveSpec[] =>
  activeObjectives(scenario, state).filter((o) =>
    unitFootprints(scenario, unit).some(
      (fp) => footprintToPoint(fp, o.x, o.y) <= range + OBJECTIVE_MARKER_RADIUS + DIST_EPS,
    ),
  );

/** "north-east-hills-2" as "North East Hills 2", like the rest of the app. */
export const objectiveName = (id: string): string =>
  id
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

activated(
  {
    id: HEARTHFLARES_ID,
    name: 'Hearthflares',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    can: (sc, s, unit) => objectivesNear(sc, s, unit, HEARTHFLARES_RANGE).length > 0,
    use: (ctx, unit) => {
      const near = objectivesNear(ctx.scenario, ctx.s, unit, HEARTHFLARES_RANGE);
      ask(ctx, unit.owner, HEARTHFLARES_KEY, {
        title: 'Hearthflares',
        prompt:
          'Pick an objective: until the start of your next turn, add 5 to the control scores of your units while they contest it.',
        options: near.map((o) => ({ id: o.id, label: objectiveName(o.id) })),
        min: 1,
        max: 1,
        defaults: [near[0]!.id],
        data: { unit: unit.id },
      });
    },
  },
  {
    effectAuraControlScoreBonus: (eff, unit, scenario) => {
      if (unit.owner !== eff.owner || !isKhazalite(scenario, unit)) return 0;
      const o = scenario.battlefield.objectives.find((x) => x.id === eff.data?.['objective']);
      return o && unitContestsObjective(scenario, unit, o) ? HEARTHFLARES_CONTROL : 0;
    },
  },
);

ANSWERS.set(HEARTHFLARES_KEY, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  lay(ctx, unit, armyTarget(player), HEARTHFLARES_ID, 'Hearthflares', 'startOfNextTurn', {
    objective: ids[0]!,
  });
  note(ctx, `Hearthflares: +5 control score at ${objectiveName(ids[0]!)}.`);
});

passive(FLAMESCALE_ID, 'Flamescale Rune Cloak', {
  defenceModifiers: (self) =>
    self.charged ? [] : [{ stat: 'hit', value: -1, source: 'Flamescale Rune Cloak' }],
});

passive(RUNIC_WEAPON_ID, 'Deep-earth Runic Weapon', {
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon) => {
    if (unit.id !== eff.targetUnit || weapon.id !== eff.data?.['weapon']) return weapon;
    const rended = { ...weapon, rend: weapon.rend + 1 };
    return plusDamage(plusAttacks(rended, Number(eff.data['attacks'])), Number(eff.data['damage']));
  },
});

/** Deep-earth Runic Weapon, Deployment Phase: asked as the first battle round starts (I712). */
function askRunicWeapon(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.round !== 1) return;
  for (const id of s.unitOrder) {
    const unit = s.units[id]!;
    if (unit.owner !== player || unit.status === 'destroyed') continue;
    if (!abilitiesOf(scenario, unit).some((a) => a.id === RUNIC_WEAPON_ID)) continue;
    const weapons = profileOf(scenario, unit).weapons.filter(
      (w) => w.kind === 'melee' && !isCompanion(w),
    );
    if (weapons.length === 0) continue;
    ask(ctx, player, RUNIC_KEY, {
      title: 'Deep-earth Runic Weapon',
      prompt: `${unit.name}'s runic weapon has +1 Rend for the battle. Strike a Rune: on a 3+, +1 Attacks too. Repeatedly Strike a Rune: on a 5+, +1 Attacks and +1 Damage.`,
      options: weapons.flatMap((w) => [
        { id: `${w.id}/once`, label: `${w.name}: Strike a Rune` },
        { id: `${w.id}/often`, label: `${w.name}: Repeatedly Strike a Rune` },
      ]),
      min: 1,
      max: 1,
      defaults: [`${weapons[0]!.id}/once`],
      data: { unit: unit.id },
    });
  }
}
HOOKS.startOfRound.push(askRunicWeapon);

ANSWERS.set(RUNIC_KEY, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const [weapon, how] = ids[0]!.split('/') as [string, string];
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player, label: 'Deep-earth Runic Weapon', dice: [die] });
  const struck = die >= (how === 'often' ? 5 : 3);
  lay(ctx, unit, unit.id, RUNIC_WEAPON_ID, 'Deep-earth Runic Weapon', 'battle', {
    weapon,
    attacks: struck ? 1 : 0,
    damage: struck && how === 'often' ? 1 : 0,
  });
  note(
    ctx,
    `Deep-earth Runic Weapon: +1 Rend${struck ? `, +1 Attacks${how === 'often' ? ' and +1 Damage' : ''}` : ''}.`,
  );
});

// ─── KH5: Marks of Vulcatrix ──────────────────────────────────────────────────────

export const AUREATE_HIDE_ID = 'e9ae-32e3-46e3-fd7e';
export const FYRESTREAM_ID = '834a-01c7-424b-410d';
export const THICKENED_SCALES_ID = 'a44d-d063-1c51-9e6c';
const AUREATE_KEY = 'khAureate';

passive(AUREATE_HIDE_ID, 'Aureate Hide', { kind: 'activated' });

/** Aureate Hide, once a Fight ability of its bearer that slew enemy models is resolved. */
FIGHT_DONE.push((ctx, player, unit, slew) => {
  const { scenario, s } = ctx;
  if (slew === 0 || unit.status !== 'battlefield') return;
  if (!abilitiesOf(scenario, unit).some((a) => a.id === AUREATE_HIDE_ID)) return;
  const priests = khazaliteUnits(scenario, s, player).filter(
    (u) =>
      isPriest(scenario, u) && !ritualPointsBarred(s, u) && underAura(scenario, unit, u, HERO_AURA),
  );
  if (priests.length === 0) return;
  ask(ctx, player, AUREATE_KEY, {
    title: 'Aureate Hide',
    prompt: 'Pick a friendly Priest to be given D3 ritual points.',
    options: unitChoices(priests),
    min: 0,
    max: 1,
    units: true,
    defaults: [priests[0]!.id],
  });
});

ANSWERS.set(AUREATE_KEY, (ctx, player, ids) => {
  const priest = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (!priest) return;
  const n = rollD3(ctx, player, 'Aureate Hide');
  priest.ritualPoints = (priest.ritualPoints ?? 0) + n;
  note(ctx, `Aureate Hide: ${priest.name} is given ${n} ritual point(s) (${priest.ritualPoints}).`);
});

activated(
  {
    id: FYRESTREAM_ID,
    name: 'Intense Fyrestream',
    phase: 'shooting',
    turn: 'any',
    limit: 'unitTurn',
    can: (_sc, s, unit) => hasRage(s, unit.owner) && !unit.shot,
    use: (ctx, unit) => {
      spendRage(ctx, unit.owner, 'Intense Fyrestream');
      const x = ctx.s.players[unit.owner].furyLevel ?? 0;
      lay(ctx, unit, unit.id, FYRESTREAM_ID, 'Intense Fyrestream', 'turn', { x });
      note(ctx, `Intense Fyrestream: +${x}" Range and +${x} Attacks to ${unit.name}'s fyrestream.`);
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) => {
      if (unit.id !== eff.targetUnit || weapon.kind !== 'ranged' || !isCompanion(weapon)) {
        return weapon;
      }
      const x = Number(eff.data?.['x'] ?? 0);
      return {
        ...plusAttacks(weapon, x),
        range: weapon.range + x,
        abilities: [...weapon.abilities, { t: 'shootInCombat' }],
      };
    },
  },
);

passive(THICKENED_SCALES_ID, 'Thickened Scales', {
  defenceModifiers: () => [{ stat: 'rend', value: -1, source: 'Thickened Scales' }],
});

HOOKS.startOfTurn.push(askMolten);
HOOKS.afterAction.push(shameRetreats);
HOOKS.afterActionChoices.push(askReclaim);
HOOKS.turnEndChoices.push(settleGrudges);
