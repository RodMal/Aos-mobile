import { hasExtensions, packUnitOptions } from './extensions.js';
import { battleplanRules } from '../rules/battleplans/index.js';
import { effectOnlyGrants, getAbility, unitGrants } from './abilities/effects.js';
import { placeOfPowerReplacements } from './terrain.js';
import { magicOptionsForUnit } from './abilities/magic.js';
import { mayShoot, weaponTargets } from './combat.js';
import { checkMovePlacement, type PlaceRules } from './movement.js';
import { travelDistances } from './route.js';
import { inCombat, isFactionTerrainUnit, opponent, profileOf, unitById } from './query.js';
import { checkDeployPlacement, deployChoices } from './deployment.js';
import {
  canUseEruptionOfFury,
  eruptionOfFuryTargets,
  maxEruptionDice,
} from '../rules/core/fury.js';
import { scryOptions } from './seraphonActive.js';
import { batteringRamOptions, lifebloomOptions } from './sylvanethActive.js';
import {
  bounteousOptions,
  forbiddenOptions,
  mechanismsOptions,
  oublietteOptions,
  passageOptions,
  raveningOptions,
  timeFlowRerollOptions,
} from './manifestations.js';
import {
  endOfMovementAbilities,
  endOfPhaseAbilities,
  refreshOption,
  startOfCombatAbilities,
} from './anyPhase.js';
import { packEndOfShootingOptions } from './extensions.js';
import { burgeoningOptions, seasonsAllowed } from '../rules/factions/seasons.js';
import {
  chargeSetUpOptions,
  chargeRestriction,
  movementSetUpOptions,
  relocateViolations,
} from './relocate.js';
import { canHiddenHunters, chameleonOptions, reserveDeployAbility } from './reserve.js';
import { friendlyWyldwoods, isAwakenedWyldwood } from './overgrowth.js';
import {
  WYLDWOOD_SETUP_ID,
  canSetUpWyldwood,
  checkWyldwoodSetUp,
  remainingWyldwoodPieces,
} from './wyldwood.js';
import {
  type AttackMode,
  type Decision,
  type GameState,
  type Placement,
  type PlaceReason,
  type PlayerId,
  type ReactionOption,
  type Scenario,
  type UnitId,
  type UnitOption,
  type UnitState,
  type Violation,
  type Frame,
  type WeaponTargets,
} from './types.js';
import {
  bothRawFighters,
  canCharge,
  canFuryOfTheForest,
  canRally,
  commandBlocker,
  eligibleFighters,
  eligibleFrom,
  fightTierOf,
  moveOptions,
  optionalFighter,
  powerThroughTargets,
  goddessOfLifeUnits,
  landAwakensTargets,
  replacementHandle,
} from './eligibility.js';

/** The player who picks the next fighter, and the units they may pick from. */
export function fightPickerFor(
  scenario: Scenario,
  state: GameState,
): { player: PlayerId; units: UnitState[] } | null {
  const fighters = bothRawFighters(scenario, state);
  const tier = fightTierOf(scenario, state, fighters);
  if (!tier) return null;
  const first = state.fightTier === tier ? (state.fightPicker ?? state.active) : state.active;
  const mine = eligibleFrom(scenario, state, fighters, first, tier);
  if (mine.length > 0) return { player: first, units: mine };
  const other = opponent(first);
  const theirs = eligibleFrom(scenario, state, fighters, other, tier);
  return theirs.length > 0 ? { player: other, units: theirs } : null;
}

/** Moves made with Move abilities that are not charges: what Infested (Latching Paraspites) limits. */
const LIMITED_MOVES: readonly string[] = ['normal', 'run', 'retreat', 'powerThrough'];

/** How far the unit of a `place` frame may move: its allowance, or less while an effect caps it. */
function cappedAllowance(
  scenario: Scenario,
  state: GameState,
  frame: Extract<GameState['stack'][number], { t: 'place' }>,
): number {
  if (!LIMITED_MOVES.includes(frame.reason)) return frame.allowance;
  const cap = effectOnlyGrants(scenario, state, unitById(state, frame.unit)).maxMove;
  return cap === undefined ? frame.allowance : Math.min(cap, frame.allowance);
}

function withDeployChoices(scenario: Scenario, state: GameState) {
  const choices = deployChoices(scenario, state);
  return choices.length > 0 ? { deployChoices: choices } : {};
}

export function decision(scenario: Scenario, state: GameState): Decision | null {
  if (state.status === 'ended') return null;
  const top = state.stack[state.stack.length - 1];
  if (top) {
    switch (top.t) {
      case 'priority':
        return {
          kind: 'priority',
          player: top.winner,
          rolls: top.rolls,
          ...(top.reason ? { reason: top.reason } : {}),
        };
      case 'place':
        return {
          kind: 'place',
          player: top.by ?? unitById(state, top.unit).owner,
          unit: top.unit,
          reason: top.reason,
          allowance: cappedAllowance(scenario, state, top),
          dice: top.dice,
          canPass: top.reason !== 'deploy',
          ...(top.reason === 'deploy' &&
          canHiddenHunters(scenario, state, unitById(state, top.unit))
            ? {
                canAmbush: true,
                ambushAbilityId: reserveDeployAbility(scenario, unitById(state, top.unit), state),
              }
            : {}),
          ...(top.reason === 'deploy' ? withDeployChoices(scenario, state) : {}),
          ...(top.reason === 'pileIn' && !inCombat(scenario, state, unitById(state, top.unit))
            ? { free: true }
            : {}),
        };
      case 'targets':
        return {
          kind: 'targets',
          player: unitById(state, top.unit).owner,
          unit: top.unit,
          mode: top.mode,
        };
      case 'reaction':
        return {
          kind: 'reaction',
          player: top.player,
          options: reactionOptions(scenario, state, top),
          trigger: top.trigger,
        };
      case 'magicalIntervention':
        return {
          kind: 'main',
          player: unitById(state, top.unit).owner,
          phase: 'hero',
        };
      case 'placeOfPower': {
        const replacements = placeOfPowerReplacements(scenario, state, unitById(state, top.hero));
        return {
          kind: 'placeOfPower',
          player: top.player,
          hero: top.hero,
          terrain: top.terrain,
          boons: ['ignite_fury', 'channelled_wrath', 'dizzying_rage'],
          ...(replacements.length > 0 ? { replacements } : {}),
        };
      }
      case 'alarielleSeason':
        return {
          kind: 'alarielleSeason',
          player: top.player,
          unit: top.unit,
          seasons: seasonsAllowed(state),
          features: burgeoningOptions(scenario, state, top.player).map((f) => ({
            id: f.id,
            name: f.name,
          })),
          wyldwoods: friendlyWyldwoods(scenario, state, top.player).map((w) => ({
            id: w.id,
            name: w.name,
          })),
        };
      case 'creepingDread':
        return { kind: 'creepingDread', player: top.player, units: top.units, max: top.max };
      case 'sweep':
        return {
          kind: 'sweep',
          player: top.player,
          unit: top.unit,
          sweep: top.kind,
          units: top.units,
          max: top.max,
        };
      case 'scry':
        return {
          kind: 'scry',
          player: top.player,
          unit: top.unit,
          dice: top.dice,
          units: top.units,
          max: Math.min(top.successes, top.units.length),
        };
      case 'asterism':
      case 'vengeance':
        // The old Seraphon battletome's The Great Plan and Vengeance of Azyr (D1a): never pushed.
        throw new Error(`internal: a ${top.t} frame is no longer used`);
      case 'prayer':
        return {
          kind: 'prayer',
          player: unitById(state, top.unit).owner,
          unit: top.unit,
          ability: getAbility(top.abilityId)?.name ?? top.abilityId,
          die: top.die,
          points: top.points,
          banked: unitById(state, top.unit).ritualPoints ?? 0,
          targetValue: getAbility(top.abilityId)?.chantingValue ?? 4,
          ...(top.secondTargets ? { secondTargets: top.secondTargets } : {}),
          ...(top.secondTargets && top.secondTarget ? { secondTarget: top.secondTarget } : {}),
        };
      case 'fugitive':
        return { kind: 'fugitive', player: top.player, units: top.units };
      case 'packChoice':
        return {
          kind: 'packChoice',
          player: top.player,
          packId: top.packId,
          key: top.key,
          title: top.title,
          prompt: top.prompt,
          options: top.options,
          min: top.min,
          max: top.max,
          ...(top.units ? { units: true } : {}),
        };
      case 'battleplanChoice':
        return {
          kind: 'battleplanChoice',
          player: top.player,
          battleplanId: top.battleplanId,
          key: top.key,
          title: top.title,
          prompt: top.prompt,
          options: top.options,
          min: top.min,
          max: top.max,
        };
      case 'endGrowth': {
        const ask = top.ask;
        if (!ask) throw new Error('internal: unresolved endGrowth frame on top of the stack');
        return ask.stage === 'aspect'
          ? {
              kind: 'endlessGrowth',
              player: top.player,
              unit: ask.unit,
              stage: 'aspect',
              options: ask.options,
            }
          : {
              kind: 'endlessGrowth',
              player: top.player,
              unit: ask.unit,
              stage: 'effect',
              options: ['heal', 'return'],
              roll: ask.roll,
              heal: ask.heal,
              models: ask.models,
            };
      }
      case 'turnEnd':
      case 'setAblaze':
      case 'roundBegin':
        throw new Error(`internal: unresolved ${top.t} frame on top of the stack`);
      case 'resolve':
      case 'allocate':
      case 'spell':
      case 'castReact':
      case 'chantReact':
      case 'endPhase':
        throw new Error(`internal: unresolved ${top.t} frame on top of the stack`);
    }
  }
  if (state.phase === 'combat') {
    const pick = fightPickerFor(scenario, state);
    if (pick !== null) {
      // Passing is allowed only when every unit the picker could fight with is merely
      // near enemy faction terrain.
      const canPass = pick.units.every((u) => optionalFighter(scenario, state, u));
      return { kind: 'fightPick', player: pick.player, canPass };
    }
  }
  return { kind: 'main', player: state.active, phase: state.phase };
}

export function unitOptions(scenario: Scenario, state: GameState, unitId: UnitId): UnitOption[] {
  const d = decision(scenario, state);
  const unit = state.units[unitId];
  if (!d || !unit || unit.owner !== d.player) return [];
  const core = coreUnitOptions(scenario, state, unit, d);
  if (d.kind !== 'main' && d.kind !== 'fightPick') return onlyMagic(scenario, state, unit, core);
  const bpOptions =
    battleplanRules(scenario.battlefield.id).unitOptions?.(scenario, state, unit, d) ?? [];
  const packOptions = hasExtensions() ? packUnitOptions(scenario, state, unit, d) : [];
  if (bpOptions.length === 0 && packOptions.length === 0) {
    return onlyMagic(scenario, state, unit, core);
  }
  return onlyMagic(scenario, state, unit, [...core, ...bpOptions, ...packOptions]);
}

/**
 * A unit that can use only Spell, Unbind and Banish abilities (Dead for Innumerable Ages) keeps
 * its spells (summoning ones included) and banishments, and nothing else.
 */
function onlyMagic(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  options: UnitOption[],
): UnitOption[] {
  if (options.length === 0 || !effectOnlyGrants(scenario, state, unit).onlyMagicAbilities)
    return options;
  return options.filter(
    (o) => o.t === 'ability' && (o.kind === 'spell' || o.kind === 'summon' || o.kind === 'banish'),
  );
}

function coreUnitOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  d: Decision,
): UnitOption[] {
  // A unit waiting in ambush is not on the battlefield, but its player may set it up (Chameleon Ambush).
  if (unit.status !== 'battlefield') {
    return d.kind === 'main' ? chameleonOptions(scenario, state, unit) : [];
  }
  if (
    d.kind === 'main' &&
    wyldwoodHandle(scenario, state, unit) &&
    canSetUpWyldwood(scenario, state, unit.owner)
  ) {
    // Not the terrain acting: the player sets up a further piece (owner, 2026-11-11) and
    // chooses which of the remaining pieces (owner, 2026-11-22).
    const setUps: UnitOption[] = remainingWyldwoodPieces(scenario, state, unit.owner).map((p) => ({
      t: 'ability',
      abilityId: WYLDWOOD_SETUP_ID,
      name: `Set up Wyldwood piece ${p.piece} (${p.length}" × ${p.width}")`,
      kind: 'activated',
      choice: String(p.piece),
      targets: [],
    }));
    if (isFactionTerrainUnit(scenario, unit)) return setUps;
    return [...unitOptionsInner(scenario, state, unit, d), ...setUps];
  }
  if (isFactionTerrainUnit(scenario, unit)) return [];
  return unitOptionsInner(scenario, state, unit, d);
}

/**
 * The unit a player taps to set up a further Wyldwood: any of their Awakened Wyldwoods on the
 * battlefield (with none left, no further piece can be set up; see docs/RULES-DECISIONS.md).
 */
export function wyldwoodHandle(scenario: Scenario, _state: GameState, unit: UnitState): boolean {
  return isAwakenedWyldwood(scenario, unit);
}

export function unitOptionsInner(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  d: Decision,
): UnitOption[] {
  const unitId = unit.id;
  const top = state.stack[state.stack.length - 1];
  if (top?.t === 'magicalIntervention') {
    if (top.unit !== unitId) return [];
    return magicOptionsForUnit(scenario, state, unit);
  }
  if (d.kind === 'fightPick') {
    const fight: UnitOption[] = eligibleFighters(scenario, state, d.player).some(
      (u) => u.id === unitId,
    )
      ? [{ t: 'fight' }]
      : [];
    // Only FIGHT abilities once fighting starts (Core 13.1): Groundshaker and Armour Cruncher are
    // offered in the start-of-combat window instead (R14).
    return fight;
  }
  if (d.kind !== 'main') return [];
  switch (d.phase) {
    case 'hero': {
      const opts: UnitOption[] = [...magicOptionsForUnit(scenario, state, unit)];
      if (canRally(scenario, state, unit)) {
        opts.push({ t: 'command', command: 'rally', cost: 1 });
      }
      opts.push(
        ...scryOptions(scenario, state, unit),
        ...lifebloomOptions(scenario, state, unit),
        ...mechanismsOptions(scenario, state, unit),
        ...oublietteOptions(scenario, state, unit),
        ...passageOptions(scenario, state, unit),
      );
      return opts;
    }
    case 'movement': {
      const moves = moveOptions(scenario, state, unit);
      const canRun = moves.some((o) => o.t === 'move' && o.kind === 'run');
      const opts: UnitOption[] = [...moves];
      if (canRun && !commandBlocker(scenario, state, unit.owner, 'atTheDouble', unit)) {
        opts.push({ t: 'command', command: 'atTheDouble', cost: 1 });
      }
      // The Goddess Of Life: offered on any Sylvaneth unit, as the unit using it may be destroyed.
      const goddess = replacementHandle(scenario, unit)
        ? goddessOfLifeUnits(scenario, state, unit.owner)
        : [];
      if (goddess.length > 0) {
        opts.push({ t: 'command', command: 'goddessOfLife', cost: 2, targets: goddess });
      }
      opts.push(
        ...movementSetUpOptions(scenario, state, unit),
        ...bounteousOptions(scenario, state, unit),
        ...forbiddenOptions(scenario, state, unit),
      );
      return opts;
    }
    case 'shooting': {
      const grants = unitGrants(scenario, state, unit);
      const shoot: UnitOption[] =
        mayShoot(unit, grants.runAndShoot, grants.retreatAndShoot) &&
        weaponTargets(scenario, state, unit, 'shoot').length > 0
          ? [{ t: 'shoot' }]
          : [];
      return shoot;
    }
    case 'charge': {
      const opts: UnitOption[] = [];
      if (canCharge(scenario, state, unit)) opts.push({ t: 'charge' });
      if (
        unit.chargeDeclared &&
        !unit.charged &&
        !unit.chargeRerolled &&
        !commandBlocker(scenario, state, unit.owner, 'forwardToVictory', unit)
      ) {
        opts.push({ t: 'command', command: 'forwardToVictory', cost: 1 });
      }
      opts.push(
        ...chargeSetUpOptions(scenario, state, unit),
        ...batteringRamOptions(scenario, state, unit),
        ...timeFlowRerollOptions(scenario, state, unit),
        ...raveningOptions(scenario, state, unit),
      );
      return opts;
    }
    case 'end': {
      const opts: UnitOption[] = [];
      const awakens = replacementHandle(scenario, unit)
        ? landAwakensTargets(scenario, state, unit.owner)
        : [];
      if (awakens.length > 0) {
        opts.push({ t: 'command', command: 'landAwakens', cost: 1, targets: awakens });
      }
      const targets = powerThroughTargets(scenario, state, unit);
      if (targets.length > 0) {
        opts.push({ t: 'command', command: 'powerThrough', cost: 1, targets });
      }
      if (canUseEruptionOfFury(scenario, state, unit)) {
        opts.push({
          t: 'ability',
          abilityId: 'eruption-of-fury',
          name: 'Eruption of Fury',
          kind: 'activated',
          targets: eruptionOfFuryTargets(scenario, state, unit).map((u) => u.id),
          maxRageDice: maxEruptionDice(scenario, state, unit),
          weapons: profileOf(scenario, unit)
            .weapons.filter((w) => w.kind === 'melee')
            .map((w) => ({ id: w.id, name: w.name })),
        });
      }
      return opts;
    }
    default:
      return [];
  }
}

export function targetOptions(
  scenario: Scenario,
  state: GameState,
  unitId: UnitId,
  mode: AttackMode,
): WeaponTargets[] {
  const unit = state.units[unitId];
  return unit ? weaponTargets(scenario, state, unit, mode) : [];
}

/** The limits of the move or set-up `moving` is making now, as `checkMovePlacement` reads them. */
function placeRules(
  scenario: Scenario,
  state: GameState,
  moving: UnitState,
  d: { reason: PlaceReason; allowance: number },
): PlaceRules {
  const top = state.stack[state.stack.length - 1];
  const chargeLimit =
    d.reason === 'charge' ? chargeRestriction(scenario, state, moving, d.allowance) : null;
  return {
    reason: d.reason,
    allowance: d.allowance,
    ...(top?.t === 'place' && top.caster ? { caster: top.caster } : {}),
    ...(top?.t === 'place' && top.minEnemyGap !== undefined
      ? { minEnemyGap: top.minEnemyGap }
      : {}),
    ...(top?.t === 'place' && top.nearerGap ? { nearerGap: top.nearerGap } : {}),
    ...(top?.t === 'place' && top.engagedWith ? { engagedWith: top.engagedWith } : {}),
    ...(top?.t === 'place' && top.replacement?.near
      ? {
          replacement: {
            near: top.replacement.near,
            ...(top.replacement.combatOnlyWith
              ? { combatOnlyWith: top.replacement.combatOnlyWith }
              : {}),
          },
        }
      : {}),
    ...(top?.t === 'place' && top.replacement?.edge !== undefined
      ? { replacement: { edge: top.replacement.edge } }
      : {}),
    ...(top?.t === 'place' && top.replacement?.anywhere ? { replacement: { anywhere: true } } : {}),
    ...(top?.t === 'place' && top.replacement?.feature
      ? { replacement: { feature: top.replacement.feature } }
      : {}),
    ...(top?.t === 'place' && top.endInOvergrowth ? { endInOvergrowth: true } : {}),
    ...(top?.t === 'place' && (top.battleplanMove === 'search-the-ruin' || top.leaveCombat)
      ? { allowLeaveCombat: true }
      : {}),
    ...(top?.t === 'place' && top.neverInCombat ? { neverInCombat: true } : {}),
    ...(top?.t === 'place' && top.throughCombat ? { throughCombat: true } : {}),
    ...(top?.t === 'place' && top.stayInCombatWith
      ? { stayInCombatWith: top.stayInCombatWith }
      : {}),
    ...(top?.t === 'place' && top.noFurtherFrom ? { noFurtherFrom: top.noFurtherFrom } : {}),
    ...(top?.t === 'place' && top.endInCombat ? { endInCombat: true } : {}),
    ...(top?.t === 'place' && top.endCombatOnlyWith
      ? { endCombatOnlyWith: top.endCombatOnlyWith }
      : {}),
    ...(top?.t === 'place' && top.contesting ? { contesting: top.contesting } : {}),
    ...(top?.t === 'place' && top.combatOnlyTouching ? { combatOnlyTouching: true } : {}),
    ...(top?.t === 'place' && top.endInCombatWith ? { endInCombatWith: top.endInCombatWith } : {}),
    ...(chargeLimit ? { chargeOnly: chargeLimit } : {}),
  };
}

/**
 * How far each model travels in `placement`, by model index: straight and climbing what is in the
 * way, or the way round other models, spires and combat ranges where it has to go round.
 */
export function moveDistances(
  scenario: Scenario,
  state: GameState,
  placement: Placement,
): Map<number, number> {
  const d = decision(scenario, state);
  const unit = unitById(state, placement.unit);
  const rules: PlaceRules =
    d?.kind === 'place' && d.unit === unit.id
      ? placeRules(scenario, state, unit, d)
      : { reason: 'normal', allowance: 0 };
  return travelDistances(scenario, state, unit, placement, rules);
}

export function checkPlacement(
  scenario: Scenario,
  state: GameState,
  placement: Placement,
): Violation[] {
  const d = decision(scenario, state);
  if (!d || d.kind !== 'place') {
    return [{ code: 'BLOCKED', message: 'No unit is being placed right now.' }];
  }
  if (placement.unit !== d.unit) {
    return [{ code: 'WRONG_MODELS', message: 'That is not the unit being placed.' }];
  }
  if (d.reason === 'deploy') {
    return checkDeployPlacement(scenario, state, unitById(state, d.unit), placement);
  }
  if (d.reason === 'setUp') {
    return checkWyldwoodSetUp(scenario, state, unitById(state, d.unit), placement);
  }
  const top = state.stack[state.stack.length - 1];
  const moving = unitById(state, d.unit);
  const base = checkMovePlacement(
    scenario,
    state,
    moving,
    placement,
    placeRules(scenario, state, moving, d),
  );
  if (top?.t === 'place' && top.relocate && !base.some((v) => v.code === 'WRONG_MODELS')) {
    return [...base, ...relocateViolations(scenario, state, moving, placement, top.relocate)];
  }
  return base;
}

/**
 * What a reaction window offers now. One that opens as a phase ends can wait while something else
 * is resolved above it (Twin Tides: a second unit shoots, and may destroy the target of the
 * first one's Ensnared), so its abilities are worked out again when it is shown.
 */
export function reactionOptions(
  scenario: Scenario,
  state: GameState,
  frame: Extract<Frame, { t: 'reaction' }>,
): ReactionOption[] {
  const { trigger, player, options } = frame;
  if (trigger === 'start:combat') return startOfCombatOptions(scenario, state, frame);
  const now =
    trigger === 'phase:hero' || trigger === 'phase:charge'
      ? endOfPhaseAbilities
      : trigger === 'phase:movement'
        ? endOfMovementAbilities
        : trigger === 'phase:shooting'
          ? packEndOfShootingOptions
          : null;
  if (!now || !options.some((o) => o.ability)) return options;
  const fresh = now(scenario, state, player);
  return options.flatMap((o) => {
    if (!o.ability) return [o];
    const same = fresh.find(
      (f) => f.ability === o.ability && f.abilityId === o.abilityId && f.unit === o.unit,
    );
    return same ? [same] : [];
  });
}

/**
 * The start-of-combat offers still valid when shown: an earlier Rhythm of the Chase may have
 * destroyed or moved the enemy a later offer (Fury of The Forest, the defender's Rhythm) relied on.
 */
export function startOfCombatOptions(
  scenario: Scenario,
  state: GameState,
  frame: Extract<Frame, { t: 'reaction' }>,
): ReactionOption[] {
  if (frame.window) return startOfCombatAbilities(scenario, state, frame.player);
  return frame.options.flatMap((o) => {
    const unit = state.units[o.unit];
    if (!unit) return [];
    if (o.ability) {
      const fresh = refreshOption(scenario, state, o);
      return fresh ? [fresh] : [];
    }
    if (o.command === 'furyOfTheForest') {
      return canFuryOfTheForest(scenario, state, unit) ? [o] : [];
    }
    return [o];
  });
}
