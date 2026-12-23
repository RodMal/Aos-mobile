/**
 * Lumineth Realm-lords: the battle trait Depict Rune, the Shrine Luminor, the battle formations and
 * the enhancements. Readings are I950 to I999 (`docs/factions/lumineth-realm-lords.md`).
 */
import type { Weapon } from '../../data/profile.js';
import { unitGrants } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { illegal, rollD3, rollD6 } from '../../engine/ctx.js';
import { destroyUnit, healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { rawEligibleFighters } from '../../engine/eligibility.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  combatTargets,
  enemiesInCombat,
  footprintWhollyWithin,
  inCombat,
  modelFootprint,
  modelsWithinRangeOf,
  opponent,
  profileOf,
  unitFootprints,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { clampFury } from '../core/fury.js';
import { contestedObjective } from '../core/objectives.js';
import {
  armyHas,
  carriers,
  isWizard,
  layTurn,
  markUsedThisBattle,
  moveDistance,
  pushMove,
  usedThisBattle,
} from './factionCore.js';
import { has, hasRage, lay, note, plusAttacks, spendRage, turnKey } from './khazaliteCore.js';
import { abilityRoll, fightNow, part } from './khazaliteWarscrolls.js';
import { byPoints, isOwnMelee, withWeaponAbility } from './nighthaunt.js';
import {
  activated,
  ANSWERS,
  ask,
  askUnits,
  depictions,
  FIGHT_DECLARED,
  FIGHT_DONE,
  HOOKS,
  inAura,
  isLumineth,
  lentRune,
  LUMINETH_EXTENSION,
  luminethUnits,
  passive,
  readState,
  type Rune,
  runeName,
  RUNES,
  scriptureText,
  SHRINE_WARSCROLL,
  standing,
  stateOf,
  uniqueRunes,
} from './luminethCore.js';

// ─── LR4: Depict Rune ─────────────────────────────────────────────────────────────

export const DEPICT_RUNE_ID = 'd178-fd0d-9ed5-3975';
const RUNE_KEY = 'lrRune';
const TARGETS_KEY = 'lrRuneTargets';
const TARGETS_PER_RUNE = 2;
const RIVER_CHARGE_RANGE = 12;
const RIVER_CHARGE_PENALTY = 2;
const RIVER_MOVE = 3;
const WIND_MOVE = 4;
const WIND_CONTROL = 5;
const ZENITH_CASTING = 2;
const ZENITH_RUNES = 4;
const ZENITH_MOVE = 4;
const ZENITH_CRIT = 5;

/** What each rune does, for the question that picks one. */
const RUNE_TEXT: Record<Rune, string> = {
  strength: '+1 to run and charge rolls for the targets',
  mountain: 'Ward (5+) for the targets',
  river: '-2 to charge rolls for enemy units within 12" of a target',
  wind: '-1 to hit for enemy units in combat with a target',
  zenith: '+2 to casting rolls for your army',
};

/** The rune picked this battle round, when it is `rune`. */
const depictedNow = (state: GameState, player: PlayerId, rune: Rune) => {
  const now = readState(state, player).depicted;
  return now?.round === state.round && now.rune === rune ? now : undefined;
};

/** The units on the battlefield that `rune`, picked this battle round, has as its targets. */
export const runeTargets = (state: GameState, player: PlayerId, rune: Rune): UnitState[] =>
  (depictedNow(state, player, rune)?.targets ?? []).flatMap((id) =>
    state.units[id]?.status === 'battlefield' ? [state.units[id]!] : [],
  );

/** Whether `unit` is a target of this battle round's 'Depict Rune', whatever the rune. */
export const isDepictedOn = (state: GameState, unit: UnitState): boolean => {
  const now = readState(state, unit.owner).depicted;
  return now?.round === state.round && now.targets.includes(unit.id);
};

/** Whether `rune` is the one picked with 'Depict Rune' this battle round. */
export const pickedThisRound = (state: GameState, player: PlayerId, rune: Rune): boolean =>
  depictedNow(state, player, rune) !== undefined;

const isRuneTarget = (state: GameState, unit: UnitState, rune: Rune): boolean =>
  depictedNow(state, unit.owner, rune)?.targets.includes(unit.id) ?? false;

/** Whether the enhanced effect that asks for `rune` applies to the target `unit` (I952). */
const enhanced = (scenario: Scenario, state: GameState, unit: UnitState, rune: Rune): boolean =>
  depictions(state, unit.owner, rune) > 0 || lentRune(scenario, state, unit, rune);

/** All of Thalari's second part: 4 or more unique runes while it is this round's rune. */
const zenithRisen = (state: GameState, player: PlayerId): boolean =>
  depictedNow(state, player, 'zenith') !== undefined && uniqueRunes(state, player) >= ZENITH_RUNES;

/** An enemy unit in combat with one of the targets of `rune` for which `also` holds. */
const facesTarget = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  enemy: UnitState,
  rune: Rune,
  also?: Rune,
): boolean =>
  enemy.owner !== player &&
  runeTargets(state, player, rune).some(
    (t) =>
      (!also || enhanced(scenario, state, t, also)) &&
      unitsWithin(scenario, t, enemy, COMBAT_RANGE),
  );

standing(DEPICT_RUNE_ID, 'Depict Rune', {
  kind: 'activated',
  effectAuraGrants: (eff, unit, scenario, state) => {
    if (unit.owner !== eff.owner) {
      return runeTargets(state, eff.owner, 'river').some((t) =>
        unitsWithin(scenario, t, unit, RIVER_CHARGE_RANGE),
      )
        ? { chargeRollModifier: -RIVER_CHARGE_PENALTY }
        : {};
    }
    if (!isLumineth(scenario, unit)) return {};
    if (depictedNow(state, unit.owner, 'zenith')) {
      return {
        castingRollBonus: ZENITH_CASTING,
        ...(zenithRisen(state, unit.owner) ? { moveBonus: ZENITH_MOVE } : {}),
      };
    }
    if (isRuneTarget(state, unit, 'strength')) {
      const freed = enhanced(scenario, state, unit, 'wind');
      return {
        runRollModifier: 1,
        chargeRollModifier: 1,
        ...(freed ? { retreatAndShoot: true, retreatAndCharge: true } : {}),
      };
    }
    if (isRuneTarget(state, unit, 'mountain')) return { ward: 5 };
    if (isRuneTarget(state, unit, 'river') && enhanced(scenario, state, unit, 'mountain')) {
      return { ignoreNegativeCombatHitWound: true, ignoreNegativeShootingHitWound: true };
    }
    if (isRuneTarget(state, unit, 'wind') && enhanced(scenario, state, unit, 'strength')) {
      return { moveBonus: WIND_MOVE };
    }
    return {};
  },
  effectModifiers: (eff, { attacker, mode }, scenario, state) => {
    if (attacker.owner === eff.owner) {
      return mode === 'fight' &&
        isRuneTarget(state, attacker, 'strength') &&
        enhanced(scenario, state, attacker, 'river')
        ? [{ stat: 'wound', value: 1, source: 'Rune of Strength' }]
        : [];
    }
    if (facesTarget(scenario, state, eff.owner, attacker, 'mountain', 'river')) {
      return [{ stat: 'wound', value: -1, source: 'Rune of the Mountain' }];
    }
    return facesTarget(scenario, state, eff.owner, attacker, 'wind')
      ? [{ stat: 'hit', value: -1, source: 'Rune of the Wind' }]
      : [];
  },
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner &&
    weapon.kind === 'melee' &&
    isRuneTarget(state, unit, 'mountain') &&
    enhanced(scenario, state, unit, 'strength')
      ? withWeaponAbility(weapon, ANTI_CHARGE)
      : weapon,
  effectCritOn: (eff, { attacker }, scenario, state) =>
    attacker.owner === eff.owner && isLumineth(scenario, attacker) && zenithRisen(state, eff.owner)
      ? ZENITH_CRIT
      : undefined,
  effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    isRuneTarget(state, unit, 'wind') &&
    enhanced(scenario, state, unit, 'mountain')
      ? WIND_CONTROL
      : 0,
});

const ANTI_CHARGE = { t: 'anti', keyword: 'CHARGE', rend: 1 } as const;

/** Shows on each target which rune it has; the rune's effect is the standing one above. */
const RUNE_MARK = part(DEPICT_RUNE_ID, 'target', 'Rune target', {});

/** Puts `rune` on `player`'s battle scripture. */
export function depict(ctx: Ctx, player: PlayerId, rune: Rune, source: string): void {
  const st = stateOf(ctx.s, player);
  st.scripture = [...(st.scripture ?? []), rune];
  note(
    ctx,
    `${source}: ${runeName(rune)} is depicted. Battle scripture: ${scriptureText(ctx.s, player)}.`,
  );
}

/** The runes `player` can depict: all but the one a Scholar of the Sigils has taken. */
export const pickableRunes = (state: GameState, player: PlayerId): Rune[] =>
  RUNES.map((r) => r.id).filter((r) => r !== readState(state, player).scholar?.rune);

/** The units 'Depict Rune' can pick, the most points first. */
const runeCandidates = (ctx: Ctx, player: PlayerId): UnitState[] =>
  byPoints(ctx.scenario, luminethUnits(ctx.scenario, ctx.s, player));

function runeQuestion(state: GameState, player: PlayerId) {
  const runes = pickableRunes(state, player);
  const text = scriptureText(state, player);
  return {
    title: 'Depict Rune',
    prompt: `Pick a rune for this battle round.${text ? ` Your battle scripture: ${text}.` : ''}`,
    options: runes.map((r) => ({ id: r, label: runeName(r), detail: RUNE_TEXT[r] })),
    min: 1,
    max: 1,
    defaults: [runes[0]!],
  };
}
function askRune(ctx: Ctx, player: PlayerId): void {
  if (luminethUnits(ctx.scenario, ctx.s, player).length === 0) return;
  ask(ctx, player, RUNE_KEY, runeQuestion(ctx.s, player));
}
/** The questions about the battle scripture, by key: what each asks now. */
export const SCRIPTURE_QUESTIONS = new Map<
  string,
  (state: GameState, player: PlayerId) => ReturnType<typeof runeQuestion>
>([[RUNE_KEY, runeQuestion]]);
/** Brings the waiting questions up to date after an earlier answer changed the scripture. */
export function refreshRuneQuestion(ctx: Ctx, player: PlayerId): void {
  for (const f of ctx.s.stack) {
    if (f.t !== 'packChoice' || f.player !== player) continue;
    Object.assign(f, SCRIPTURE_QUESTIONS.get(f.key)?.(ctx.s, player));
  }
}
ANSWERS.set(RUNE_KEY, (ctx, player, ids) => {
  const rune = ids[0] as Rune;
  depict(ctx, player, rune, 'Depict Rune');
  if (rune === 'zenith') return pickTargets(ctx, player, rune, []);
  const { acolyte } = readState(ctx.s, player);
  const units = runeCandidates(ctx, player).filter((u) => u.id !== acolyte);
  const max = TARGETS_PER_RUNE * depictions(ctx.s, player, rune);
  if (units.length <= max) {
    return pickTargets(
      ctx,
      player,
      rune,
      units.map((u) => u.id),
    );
  }
  askUnits(
    ctx,
    player,
    TARGETS_KEY,
    runeName(rune),
    `Pick up to ${max} units: ${RUNE_TEXT[rune]}.`,
    units,
    { min: 0, max },
    { rune },
  );
});
ANSWERS.set(TARGETS_KEY, (ctx, player, ids, data) =>
  pickTargets(ctx, player, data['rune'] as Rune, ids),
);

/** Settles this battle round's rune and its targets, and starts the moves the Wind gives them. */
function pickTargets(ctx: Ctx, player: PlayerId, rune: Rune, picked: string[]): void {
  const { scenario, s } = ctx;
  const st = stateOf(s, player);
  const extra = rune !== 'zenith' && st.acolyte ? s.units[st.acolyte] : undefined;
  delete st.acolyte;
  const targets = extra?.status === 'battlefield' ? [...picked, extra.id] : picked;
  st.depicted = { round: s.round, rune, targets };
  for (const id of targets) {
    lay(ctx, s.units[id]!, id, RUNE_MARK, runeName(rune).split(', ')[1]!, 'battle');
  }
  if (targets.length > 0) {
    note(ctx, `${runeName(rune)}: ${targets.map((id) => s.units[id]!.name).join(', ')}.`);
  }
  if (rune !== 'river') return;
  // The last move pushed is made first.
  for (const id of [...targets].reverse()) {
    const unit = s.units[id]!;
    if (!enhanced(scenario, s, unit, 'wind') || unitGrants(scenario, s, unit).cannotMove) continue;
    pushMove(ctx, unit, RIVER_MOVE, { throughCombat: true });
  }
}

/** Ends last battle round's rune. */
function endRune(ctx: Ctx, player: PlayerId): void {
  ctx.s.effects = (ctx.s.effects ?? []).filter((e) => e.id !== RUNE_MARK || e.owner !== player);
}

/**
 * What the army does at the start of a battle round, in order: each may push questions, and the
 * last one pushed is asked first, so they run from the last to the first.
 */
export const ROUND_START: { order: number; run: (ctx: Ctx, player: PlayerId) => void }[] = [
  { order: 10, run: askRune },
];

HOOKS.startOfRound.push((ctx, player) => {
  endRune(ctx, player);
  for (const step of [...ROUND_START].sort((a, b) => b.order - a.order)) step.run(ctx, player);
});

/** The Deployment Phase abilities, asked once the armies are set up as round 1 starts. */
export const DEPLOYMENT: ((ctx: Ctx, player: PlayerId) => void)[] = [];

// Pushed last, so asked before the runes.
HOOKS.startOfRound.push((ctx, player) => {
  if (ctx.s.round !== 1 || readState(ctx.s, player).deployed) return;
  stateOf(ctx.s, player).deployed = true;
  for (const fn of DEPLOYMENT) fn(ctx, player);
});

// ─── LR4: Shrine Luminor ──────────────────────────────────────────────────────────

export const SHRINE_GUARDIAN_ID = '6eb5-ae9d-ad09-61fb';
export const ENTER_THE_SHRINE_ID = 'a2ab-632-ce34-d7e2';
export const CLEANSING_RITUALS_ID = '31ea-1ccc-4a0-fdc6';
export const EXIT_THE_SHRINE_ID = 'ed5c-5b99-b41-a9f1';
const SHRINE_REACH = 3;
const EXIT_REACH = 6;
const SHRINE_MOVE = 6;
const RITUALS_RANGE = 12;

/** The army's Shrine Luminor, on the battlefield or destroyed. */
export const shrineOf = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined =>
  Object.values(state.units).find(
    (u) => u.owner === player && profileOf(scenario, u).warscrollId === SHRINE_WARSCROLL,
  );

/** The Shrine Guardian while it stands on a Shrine Luminor on the battlefield. */
export const guardianOf = (state: GameState, player: PlayerId): UnitState | undefined => {
  const id = readState(state, player).guardian?.unit;
  const unit = id ? state.units[id] : undefined;
  return unit?.status === 'battlefield' && unit.aboard ? unit : undefined;
};

const shrineUsers = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] => {
  const shrine = shrineOf(scenario, state, player);
  return shrine?.status === 'battlefield' ? [shrine] : [];
};

/** On the Guardian while it is one: it goes with the Shrine and is attacked through it (I953). */
const GUARDIAN = part(SHRINE_GUARDIAN_ID, 'guardian', 'Shrine Guardian', {
  effectGrants: () => ({
    cannotMove: true,
    cannotRun: true,
    cannotRetreat: true,
    cannotCharge: true,
    cannotBeSetUpElsewhere: true,
    notTargetableByEnemyAttacks: true,
  }),
  effectPreventsPileIn: true,
});

/** Puts the Guardian where the Shrine stands. */
function settleAboard(guardian: UnitState, shrine: UnitState): void {
  const at = shrine.models[0]!;
  for (const i of aliveIndices(guardian)) {
    Object.assign(guardian.models[i]!, { x: at.x, y: at.y, rot: at.rot });
  }
}

/** `unit` is no longer a Shrine Guardian. */
function endGuardian(ctx: Ctx, player: PlayerId): void {
  const st = stateOf(ctx.s, player);
  const unit = st.guardian ? ctx.s.units[st.guardian.unit] : undefined;
  delete st.guardian;
  if (!unit) return;
  delete unit.aboard;
  ctx.s.effects = (ctx.s.effects ?? []).filter(
    (e) => !(e.id === GUARDIAN && e.targetUnit === unit.id),
  );
}

// The Shrine's move: its best one, since a run costs a unit that neither shoots nor charges
// nothing (I954). In combat with enemy units it retreats.
activated({
  id: SHRINE_GUARDIAN_ID,
  name: 'Shrine Guardian',
  phase: 'movement',
  turn: 'your',
  limit: 'unitTurn',
  users: shrineUsers,
  can: (_scenario, state, shrine) => guardianOf(state, shrine.owner) !== undefined,
  use: (ctx, shrine) => {
    if (enemiesInCombat(ctx.scenario, ctx.s, shrine).length > 0) {
      pushMove(ctx, shrine, SHRINE_MOVE, { reason: 'retreat' });
      return;
    }
    const roll = abilityRoll(ctx, shrine.owner, 'Shrine Luminor: Run');
    pushMove(ctx, shrine, SHRINE_MOVE + roll, { reason: 'run', dice: [roll] });
  },
});

activated({
  id: ENTER_THE_SHRINE_ID,
  name: 'Enter the Shrine',
  phase: 'hero',
  turn: 'your',
  limit: 'unitTurn',
  users: shrineUsers,
  can: (_scenario, state, shrine) => !guardianOf(state, shrine.owner),
  targets: (scenario, state, shrine) =>
    byPoints(
      scenario,
      luminethUnits(scenario, state, shrine.owner).filter(
        (u) =>
          has(scenario, u, 'INFANTRY', 'HERO') &&
          unitsWithin(scenario, u, shrine, SHRINE_REACH) &&
          !inCombat(scenario, state, u),
      ),
    ),
  use: (ctx, shrine, hero) => {
    const st = stateOf(ctx.s, shrine.owner);
    st.guardian = { unit: hero.id, turn: turnKey(ctx.s) };
    delete st.leaving;
    hero.aboard = { on: shrine.id, profileId: shrine.profileId };
    settleAboard(hero, shrine);
    lay(ctx, shrine, hero.id, GUARDIAN, 'Shrine Guardian', 'battle');
    note(ctx, `Enter the Shrine: ${hero.name} is now the Shrine Guardian.`);
  },
});

/** Sets the former Guardian up wholly within `reach` of the Shrine and not in combat. */
function setDown(ctx: Ctx, unit: UnitState, shrine: UnitState, reach: number): void {
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: COMBAT_RANGE,
    relocate: { kind: 'maw', target: shrine.id, reach },
  });
}

activated({
  id: EXIT_THE_SHRINE_ID,
  name: 'Exit the Shrine',
  phase: 'movement',
  turn: 'your',
  limit: 'unitTurn',
  users: shrineUsers,
  can: (_scenario, state, shrine) =>
    guardianOf(state, shrine.owner) !== undefined &&
    readState(state, shrine.owner).guardian!.turn !== turnKey(state),
  use: (ctx, shrine) => {
    const unit = guardianOf(ctx.s, shrine.owner)!;
    endGuardian(ctx, shrine.owner);
    note(ctx, `Exit the Shrine: ${unit.name} leaves the Shrine Luminor.`);
    setDown(ctx, unit, shrine, EXIT_REACH);
  },
});

/** Whether `unit` stands where it could be set up beside the Shrine. */
const standsBeside = (ctx: Ctx, unit: UnitState, shrine: UnitState, reach: number): boolean => {
  const fps = shrine.models.map((_, i) => modelFootprint(ctx.scenario, shrine, i));
  return (
    unitFootprints(ctx.scenario, unit).every((fp) => footprintWhollyWithin(fp, fps, reach)) &&
    !inCombat(ctx.scenario, ctx.s, unit)
  );
};

/**
 * After each action: the Guardian goes with its Shrine; one whose Shrine was destroyed suffers D3
 * mortal damage and is set up beside it, or is slain when it cannot be (I955).
 */
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  const st = readState(s, player);
  if (!st.guardian && !st.leaving) return;
  const shrine = shrineOf(scenario, s, player);
  if (!shrine) return;
  if (st.guardian) {
    const unit = guardianOf(s, player);
    if (!unit) return endGuardian(ctx, player);
    if (shrine.status === 'battlefield') return settleAboard(unit, shrine);
    const roll = rollD3(ctx, player, `${unit.name} falls from the Shrine Luminor`);
    inflictMortalDamage(ctx, unit, roll, 'Shrine Guardian', { immediate: true });
    endGuardian(ctx, player);
    if (unit.status !== 'battlefield') return;
    stateOf(s, player).leaving = unit.id;
    setDown(ctx, unit, shrine, SHRINE_REACH);
    return;
  }
  const unit = s.units[st.leaving!]!;
  if (s.stack.some((f) => f.t === 'place' && f.unit === unit.id)) return;
  delete stateOf(s, player).leaving;
  if (unit.status !== 'battlefield' || standsBeside(ctx, unit, shrine, SHRINE_REACH)) return;
  note(ctx, `${unit.name} could not be set up by the destroyed Shrine Luminor and is slain.`);
  destroyUnit(ctx, unit, 'Shrine Guardian');
});

// Cleansing Rituals: a casting roll that would fail or miscast is re-rolled (as I156).
passive(CLEANSING_RITUALS_ID, 'Cleansing Rituals', { kind: 'activated' });
LUMINETH_EXTENSION.castReroll = (ctx, caster) => {
  const { scenario, s } = ctx;
  const shrine = shrineOf(scenario, s, caster.owner);
  if (
    shrine?.status !== 'battlefield' ||
    !guardianOf(s, caster.owner) ||
    !isLumineth(scenario, caster) ||
    (shrine.abilitiesUsed ?? []).includes(CLEANSING_RITUALS_ID) ||
    !unitWhollyWithin(scenario, shrine, caster, RITUALS_RANGE)
  ) {
    return null;
  }
  shrine.abilitiesUsed = [...(shrine.abilitiesUsed ?? []), CLEANSING_RITUALS_ID];
  return 'Cleansing Rituals';
};

// ─── LR4: battle formations ───────────────────────────────────────────────────────

export const ARCANE_FOCUS_ID = '4593-d3fc-f5bb-b4e3';
export const TRICK_OF_THE_LIGHT_ID = 'c5c1-9ee-b41e-e2bb';
export const STRIKE_AS_ONE_ID = '58e9-8167-aa44-b500';
export const ANCIENT_SPIRITS_ID = '7b6f-1ed6-7be5-a3e5';
const STRIKE_KEY = 'lrStrike';

// Arcane Focus works through the spells of the two lores (`luminethLores.ts`).
passive(ARCANE_FOCUS_ID, 'Arcane Focus');

standing(TRICK_OF_THE_LIGHT_ID, 'Trick of the Light', {
  effectAuraGrants: (eff, unit, scenario) =>
    unit.owner === eff.owner && isLumineth(scenario, unit) ? { powerThroughUncharged: true } : {},
});

passive(STRIKE_AS_ONE_ID, 'Strike as One');
/** The units that can be the second pick after `unit`. */
export const strikePartners = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] =>
  byPoints(
    scenario,
    rawEligibleFighters(scenario, state, unit.owner).filter(
      (u) => u.id !== unit.id && !u.fought && isLumineth(scenario, u),
    ),
  );
FIGHT_DECLARED.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  if (!armyHas(scenario, player, STRIKE_AS_ONE_ID) || !isLumineth(scenario, unit)) return;
  // Only the first of the two is picked in turn: the second does not bring a third.
  if (readState(s, player).striking?.next === unit.id) {
    delete stateOf(s, player).striking;
    return;
  }
  const units = strikePartners(scenario, s, unit);
  if (units.length === 0) return;
  askUnits(
    ctx,
    player,
    STRIKE_KEY,
    'Strike as One',
    `Pick a second unit to fight straight after ${unit.name}.`,
    units,
    { min: 0, max: 1 },
    { first: unit.id },
  );
});
ANSWERS.set(STRIKE_KEY, (ctx, player, ids, data) => {
  if (ids[0]) stateOf(ctx.s, player).striking = { first: String(data['first']), next: ids[0] };
});
FIGHT_DONE.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  const pair = readState(s, player).striking;
  if (pair?.first !== unit.id) return;
  const next = s.units[pair.next]!;
  if (
    s.phase !== 'combat' ||
    next.fought ||
    !rawEligibleFighters(scenario, s, player).some((u) => u.id === next.id)
  ) {
    delete stateOf(s, player).striking;
    return;
  }
  note(ctx, `Strike as One: ${next.name} fights next.`);
  fightNow(ctx, next);
});

activated(
  {
    id: ANCIENT_SPIRITS_ID,
    name: 'Ancient Spirits',
    phase: 'hero',
    turn: 'any',
    limit: 'armyTurn',
    // One user for the army: the ability is the formation's, and the target is picked.
    users: (scenario, state, player) =>
      armyHas(scenario, player, ANCIENT_SPIRITS_ID)
        ? spiritTargets(scenario, state, player).slice(0, 1)
        : [],
    targets: (scenario, state, unit) => spiritTargets(scenario, state, unit.owner),
    use: (ctx, _user, target) =>
      layTurn(ctx, target, target, ANCIENT_SPIRITS_ID, 'Ancient Spirits'),
  },
  {
    ignoresFirstDamage: (scenario, state, unit) =>
      (state.effects ?? []).some(
        (e) =>
          e.id === ANCIENT_SPIRITS_ID &&
          e.owner === unit.owner &&
          inAura(scenario, state.units[e.targetUnit]!, unit),
      ),
  },
);
function spiritTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  const near = (m: UnitState): number =>
    luminethUnits(scenario, state, player).filter((u) => inAura(scenario, m, u)).length;
  return luminethUnits(scenario, state, player)
    .filter((u) => has(scenario, u, 'MONSTER'))
    .sort((a, b) => near(b) - near(a));
}

// ─── LR4: heroic traits ───────────────────────────────────────────────────────────

export const FLAWLESS_COMMANDER_ID = '424f-ecb-4817-2eb5';
export const MASTERFUL_TACTICIAN_ID = 'c2ad-fd41-13a4-5261';
export const ACOLYTE_OF_THE_RUNES_ID = '2bcf-44e6-e1e8-a4ff';
export const SCHOLAR_OF_THE_SIGILS_ID = '4724-42c4-96b8-2c45';
export const PEERLESS_SWORDSMAN_ID = '8512-bd9a-1660-d32d';
export const DISPASSIONATE_SOUL_ID = 'db00-c65d-3234-fd9c';
const COMMANDER_KEY = 'lrCommander';
const ACOLYTE_KEY = 'lrAcolyte';
const SCHOLAR_KEY = 'lrScholar';
const COMMANDER_RANGE = 18;

passive(FLAWLESS_COMMANDER_ID, 'Flawless Commander', { kind: 'activated' });
DEPLOYMENT.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const hero of carriers(scenario, s, player, FLAWLESS_COMMANDER_ID)) {
    const units = byPoints(
      scenario,
      luminethUnits(scenario, s, player).filter(
        (u) =>
          has(scenario, u, 'INFANTRY') &&
          !inCombat(scenario, s, u) &&
          unitWhollyWithin(scenario, hero, u, COMMANDER_RANGE),
      ),
    );
    if (units.length === 0) continue;
    askUnits(
      ctx,
      player,
      COMMANDER_KEY,
      'Flawless Commander',
      'Pick up to 3 Infantry units to make a Normal Move now.',
      units,
      { min: 0, max: 3 },
    );
  }
});
ANSWERS.set(COMMANDER_KEY, (ctx, _player, ids) => {
  for (const id of [...ids].reverse()) {
    const unit = ctx.s.units[id]!;
    pushMove(ctx, unit, moveDistance(ctx, unit));
  }
});

passive(MASTERFUL_TACTICIAN_ID, 'Masterful Tactician', {
  kind: 'activated',
  auraGrants: (source, unit, scenario) =>
    inAura(scenario, source, unit) ? { redeployMinimum: 4 } : {},
});

passive(ACOLYTE_OF_THE_RUNES_ID, 'Acolyte of the Runes', { kind: 'activated' });
ROUND_START.push({
  order: 5,
  run: (ctx, player) => {
    const { scenario, s } = ctx;
    const [bearer] = carriers(scenario, s, player, ACOLYTE_OF_THE_RUNES_ID);
    if (!bearer) return;
    const heroes = byPoints(
      scenario,
      luminethUnits(scenario, s, player).filter(
        (u) => has(scenario, u, 'HERO') && inAura(scenario, bearer, u),
      ),
    );
    askUnits(
      ctx,
      player,
      ACOLYTE_KEY,
      'Acolyte of the Runes',
      'Pick a Hero to be an additional target of this battle round’s rune.',
      heroes,
      { min: 0, max: 1 },
    );
  },
});
ANSWERS.set(ACOLYTE_KEY, (ctx, player, ids) => {
  if (ids[0]) stateOf(ctx.s, player).acolyte = ids[0];
});

/** What each rune gives the Scholar of the Sigils. */
const SCHOLAR_TEXT: Record<Rune, string> = {
  strength: '+1 to its run and charge rolls',
  mountain: 'Ward (5+)',
  river: 'Anti-charge (+1 Rend) for its melee weapons, Shoot in Combat for its ranged weapons',
  wind: '-1 to hit for combat attacks that target it',
  zenith: '+1 to its casting rolls',
};
const scholarRune = (state: GameState, unit: UnitState): Rune | undefined => {
  const pick = readState(state, unit.owner).scholar;
  return pick?.unit === unit.id ? pick.rune : undefined;
};
passive(SCHOLAR_OF_THE_SIGILS_ID, 'Scholar of the Sigils', {
  kind: 'activated',
  effectGrants: (_eff, unit, _scenario, state) => {
    const rune = scholarRune(state, unit);
    if (rune === 'strength') return { runRollModifier: 1, chargeRollModifier: 1 };
    if (rune === 'mountain') return { ward: 5 };
    return rune === 'zenith' ? { castingRollBonus: 1 } : {};
  },
  effectWeaponFor: (eff, unit, weapon, _scenario, state) => {
    if (unit.id !== eff.targetUnit || scholarRune(state, unit) !== 'river') return weapon;
    return withWeaponAbility(
      weapon,
      weapon.kind === 'melee' ? ANTI_CHARGE : { t: 'shootInCombat' },
    );
  },
  effectModifiers: (eff, sit, _scenario, state) =>
    sit.mode === 'fight' &&
    sit.target.id === eff.targetUnit &&
    scholarRune(state, sit.target) === 'wind'
      ? [{ stat: 'hit', value: -1, source: 'Scholar of the Sigils' }]
      : [],
});
DEPLOYMENT.push((ctx, player) => {
  const [bearer] = carriers(ctx.scenario, ctx.s, player, SCHOLAR_OF_THE_SIGILS_ID);
  if (!bearer) return;
  ask(ctx, player, SCHOLAR_KEY, {
    title: 'Scholar of the Sigils',
    prompt: `Pick a rune for ${bearer.name} for the rest of the battle. That rune can then never be on your battle scripture.`,
    options: RUNES.map((r) => ({ id: r.id, label: r.name, detail: SCHOLAR_TEXT[r.id] })),
    min: 0,
    max: 1,
    defaults: ['mountain'],
    data: { unit: bearer.id },
  });
});
ANSWERS.set(SCHOLAR_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  const rune = ids[0] as Rune;
  const unit = ctx.s.units[String(data['unit'])]!;
  stateOf(ctx.s, player).scholar = { rune, unit: unit.id };
  lay(ctx, unit, unit.id, SCHOLAR_OF_THE_SIGILS_ID, `Scholar: ${runeName(rune)}`, 'battle');
  note(ctx, `Scholar of the Sigils: ${unit.name} takes ${runeName(rune)}.`);
  refreshRuneQuestion(ctx, player);
});

/** `unit`'s parrying blade: its non-Companion melee weapon with the most attacks. */
const parryingBlade = (scenario: Scenario, unit: UnitState): Weapon | undefined =>
  profileOf(scenario, unit)
    .weapons.filter(isOwnMelee)
    .sort((a, b) => b.attacks.plus - a.attacks.plus)[0];
activated(
  {
    id: PEERLESS_SWORDSMAN_ID,
    name: 'Peerless Swordsman',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    can: (scenario, _state, unit) => parryingBlade(scenario, unit) !== undefined,
    targets: (scenario, state, unit) =>
      combatTargets(scenario, state, unit).filter((e) => e.models.length === 1),
    use: (ctx, unit, target) => {
      const blade = parryingBlade(ctx.scenario, unit)!;
      const dice = Array.from({ length: blade.attacks.plus }, () => rollD6(ctx));
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Peerless Swordsman', dice });
      const minus = dice.filter((d) => d >= 3).length;
      const mortal = dice.filter((d) => d >= 5).length;
      if (minus > 0) {
        const name = `Peerless Swordsman (-${minus} Attacks)`;
        lay(ctx, unit, target.id, PEERLESS_SWORDSMAN_ID, name, 'turn', { minus });
      }
      if (mortal > 0) inflictMortalDamage(ctx, target, mortal, 'Peerless Swordsman');
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && isOwnMelee(weapon)
        ? fewerAttacks(weapon, Number(eff.data?.['minus'] ?? 0))
        : weapon,
  },
);
/** `weapon` with `n` fewer Attacks; a fixed Attacks characteristic stays at 1 or more (I226). */
export const fewerAttacks = (weapon: Weapon, n: number): Weapon =>
  weapon.attacks.n > 0
    ? plusAttacks(weapon, -n)
    : { ...weapon, attacks: { ...weapon.attacks, plus: Math.max(1, weapon.attacks.plus - n) } };

activated({
  id: DISPASSIONATE_SOUL_ID,
  name: 'Dispassionate Soul',
  phase: 'end',
  turn: 'your',
  limit: 'armyBattle',
  prompt: 'lower your opponent’s fury level by 1 for each unique rune on your battle scripture?',
  can: (scenario, state, unit) =>
    uniqueRunes(state, unit.owner) > 0 &&
    (state.players[opponent(unit.owner)].furyLevel ?? 0) > 0 &&
    enemiesInCombat(scenario, state, unit).some((e) => has(scenario, e, 'HERO')),
  use: (ctx, unit) => {
    const them = ctx.s.players[opponent(unit.owner)];
    them.furyLevel = clampFury((them.furyLevel ?? 0) - uniqueRunes(ctx.s, unit.owner));
    note(ctx, `Dispassionate Soul: the opponent's fury level falls to ${them.furyLevel}.`);
  },
});

// ─── LR4: artefacts of power ──────────────────────────────────────────────────────

export const SILVER_WAND_ID = 'cd4e-d13b-7f73-c2f6';
export const WAYSTONE_ID = 'bf55-c85d-6f2e-3371';
export const PHOENIX_STONE_ID = '7cdd-1a67-41c3-1518';

passive(SILVER_WAND_ID, 'Silver Wand', {
  unbindsAsWizard: true,
  passiveGrants: (unit, scenario) => (isWizard(scenario, unit) ? { castingRollBonus: 1 } : {}),
});

activated({
  id: WAYSTONE_ID,
  name: 'Waystone',
  phase: 'movement',
  turn: 'your',
  limit: 'unitTurn',
  can: (scenario, state, unit) => !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere,
  use: (ctx, unit) =>
    ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 9,
      relocate: { kind: 'terrainSetUp', ownTerritory: true },
    }),
});

passive(PHOENIX_STONE_ID, 'Phoenix Stone', {
  saveFromDestruction: (ctx, unit) => {
    const { scenario, s } = ctx;
    if (!carriers(scenario, s, unit.owner, PHOENIX_STONE_ID).some((u) => u.id === unit.id)) {
      return false;
    }
    if (usedThisBattle(s, unit.owner, PHOENIX_STONE_ID)) return false;
    markUsedThisBattle(s, unit.owner, PHOENIX_STONE_ID);
    if (abilityRoll(ctx, unit.owner, 'Phoenix Stone') < 3) return false;
    // It stood at its last health point, as for Loyal Unto Death (I175).
    const { health } = profileOf(scenario, unit);
    unit.damage = health;
    healUnit(ctx, unit, rollD3(ctx, unit.owner, 'Phoenix Stone: Heal (D3)'), 'Phoenix Stone');
    if (unit.damage >= health) unit.damage = health - 1;
    note(ctx, `Phoenix Stone: ${unit.name} is not destroyed.`);
    return true;
  },
});

// ─── LR4: flawless manoeuvres ─────────────────────────────────────────────────────

export const PERFECT_FOOTWORK_ID = 'a3a5-6862-7d17-a3b4';
export const PATIENT_STRIKE_ID = 'af99-e3d6-969e-cef5';
export const DAZZLING_PHALANX_ID = '643b-c2ac-cf89-82bc';
const FOOTWORK_MOVE = 6;
const PHALANX_RANGE = 9;

/** The objective every model of `unit` contests, or undefined. */
export function sharedObjective(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): string | undefined {
  const held = aliveIndices(unit).map((i) => contestedObjective(scenario, unit, i, state)?.id);
  return held.every((id) => id === held[0]) ? held[0] : undefined;
}
activated(
  {
    id: PERFECT_FOOTWORK_ID,
    name: 'Perfect Footwork',
    phase: 'movement',
    turn: 'enemy',
    limit: 'unitTurn',
    can: (scenario, state, unit) =>
      !unitGrants(scenario, state, unit).cannotMove &&
      sharedObjective(scenario, state, unit) !== undefined,
    use: (ctx, unit) => {
      layTurn(ctx, unit, unit, PERFECT_FOOTWORK_ID, 'Perfect Footwork');
      pushMove(ctx, unit, FOOTWORK_MOVE, {
        throughCombat: true,
        endCombatOnlyWith: enemiesInCombat(ctx.scenario, ctx.s, unit).map((e) => e.id),
        contesting: sharedObjective(ctx.scenario, ctx.s, unit)!,
      });
    },
  },
  { effectGrants: () => ({ cannotRun: true }) },
);

activated({
  id: PATIENT_STRIKE_ID,
  name: 'Patient Strike',
  phase: 'combat',
  turn: 'enemy',
  limit: 'unitTurn',
  targets: (scenario, state, unit) => combatTargets(scenario, state, unit),
  use: (ctx, unit, target) => {
    const n = modelsWithinRangeOf(ctx.scenario, unit, target, COMBAT_RANGE).length;
    const dice = Array.from({ length: n }, () => rollD6(ctx));
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Patient Strike', dice });
    const mortal = dice.filter((d) => d >= 4).length;
    if (mortal > 0) inflictMortalDamage(ctx, target, mortal, 'Patient Strike');
  },
});

passive(DAZZLING_PHALANX_ID, 'Dazzling Phalanx', {
  kind: 'activated',
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' &&
    sit.attacker.id === eff.targetUnit &&
    sit.target.id === eff.data?.['charger']
      ? [{ stat: 'wound', value: 1, source: 'Dazzling Phalanx' }]
      : [],
});
/** The units that can react to `charger`'s declared charge. */
const phalanxes = (scenario: Scenario, state: GameState, charger: UnitState): UnitState[] =>
  hasRage(state, opponent(charger.owner))
    ? carriers(scenario, state, opponent(charger.owner), DAZZLING_PHALANX_ID).filter(
        (u) =>
          !(u.abilitiesUsed ?? []).includes(DAZZLING_PHALANX_ID) &&
          unitsWithin(scenario, u, charger, PHALANX_RANGE) &&
          isUnitVisible(scenario, state, u, charger),
      )
    : [];
LUMINETH_EXTENSION.enemyChargeOptions = (scenario, state, charger) =>
  phalanxes(scenario, state, charger).map((u) => ({
    ability: 'pack',
    abilityId: DAZZLING_PHALANX_ID,
    name: 'Dazzling Phalanx (1 rage dice)',
    unit: u.id,
    cost: 0,
    targets: [charger.id],
  }));
const useTable = LUMINETH_EXTENSION.useAbility!;
LUMINETH_EXTENSION.useAbility = (ctx, action) => {
  if (action.abilityId !== DAZZLING_PHALANX_ID) return useTable(ctx, action);
  const frame = ctx.s.stack.findLast((f) => f.t === 'chargeRoll');
  const charger = frame?.t === 'chargeRoll' ? ctx.s.units[frame.unit] : undefined;
  const unit = charger && phalanxes(ctx.scenario, ctx.s, charger).find((u) => u.id === action.unit);
  if (!charger || !unit) illegal('Dazzling Phalanx cannot be used now.');
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), DAZZLING_PHALANX_ID];
  spendRage(ctx, unit.owner, 'Dazzling Phalanx');
  lay(ctx, unit, unit.id, DAZZLING_PHALANX_ID, 'Dazzling Phalanx', 'turn', { charger: charger.id });
  return true;
};
