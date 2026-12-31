/**
 * The baseline NPC: a small, readable rule-based opponent that plays a complete game.
 * Deterministic: the same state always gives the same action, and it never rolls dice.
 *
 * - Ranged units (more expected damage at range than in melee) head for objectives and shoot.
 * - Melee units close in on the nearest enemy when one is within reach, otherwise head for
 *   objectives, and charge when the roll needed is 7 or less.
 * - Wizards and Priests summon manifestations, banish enemy manifestations, cast spells and
 *   chant prayers, and unbind enemy spells.
 * - Weapons go to the target with the best expected damage; commands and reactions are used
 *   when enough CP are in hand.
 * - Seraphon units follow the Seraphon game plan (M5t) where it has an opinion: `seraphon.ts`,
 *   `seraphonPlan.ts`, `seraphonMagic.ts`.
 */
import {
  ARMOUR_CRUNCHER_ID,
  COATL_FAMILIAR_ID,
  SCRY_THE_STARS_ID,
  aliveIndices,
  controlScores,
  currentPlacement,
  enemiesInCombat,
  expectedDamage,
  isFactionTerrainUnit,
  npcGlamourweaveReroll,
  opponent,
  profileOf,
  unitCentre,
  unitDistance,
  unitsOf,
  type Action,
  type Allocation,
  type AttackMode,
  type Decision,
  type Engine,
  type GameState,
  type PlayerId,
  type ReactionOption,
  type Scenario,
  type UnitOption,
  type UnitState,
} from '../engine/index.js';
import { diceMean } from '../data/profile.js';
import { getAbility, unitGrants, wardRollModifier } from '../engine/abilities/effects.js';
import { npcDeployPlacement } from '../engine/deployment.js';
import { oneOfEachGroup } from '../engine/modelWeapons.js';
import { terrainController } from '../engine/terrain.js';
import { contestedObjective } from '../rules/core/objectives.js';
import { ARMOUR_CRUNCHER_ROLL_ID, scryCandidates } from '../engine/seraphonActive.js';
import { npcCoatlHelps, declaredRoll, npcScryPicks, npcScryWorthUsing } from './seraphon.js';
import { seraphonChargeOk, seraphonGoal, seraphonMeleeCharger } from './seraphonPlan.js';
import { seraphonStampede, seraphonUnitsMain, seraphonUnitsReaction } from './seraphonUnits.js';
import {
  seraphonAsterismBefore,
  seraphonTraitsChoice,
  seraphonTraitsMain,
  seraphonTraitsReaction,
} from './seraphonTraits.js';
import {
  contestsControlledObjective,
  SPEED_OF_HUANCHI_ID,
  TEACHINGS_OF_TEPOK_ID,
} from '../rules/factions/seraphonLores.js';
import { isCoreSeraphonArmy } from '../rules/factions/seraphon.js';
import {
  WILL_OF_THE_SLANN_ID,
  willOfTheSlannProxies,
} from '../rules/factions/seraphonWarscrolls.js';
import { huanchiHelps, seraphonMagicAction, seraphonUnbind } from './seraphonMagic.js';
import {
  DEFAULT_MIN_BANISH_CHANCE,
  interventionHasGoodOption,
  isLowOddsBanish,
  isTeleportThreat,
  supportHeroChargeUnsafe,
  teleportFocusMultiplier,
  terrainClearlyMatters,
  twoDiceProb,
  woundsRemaining,
  type BehaviourOpts,
} from './heuristics.js';
import { nearOwnMaelstrom } from './maelstrom.js';
import {
  cornerPlacement,
  mawPlacement,
  nearPointPlacement,
  nearTargetPlacement,
  replacementAction,
  replacementPlacement,
} from './replacement.js';
import { chameleonPlacement, npcChameleonAction, npcHiddenHunters } from './reserve.js';
import {
  relocatePlacement,
  sylvanethChargeAction,
  sylvanethMovementAction,
  sylvanethReaction,
  type PlanHelpers,
} from './sylvaneth.js';
import { chargePlacement, moveTowards, pileInPlacement, sweepPlacement } from './placement.js';
import { pinCharge, pinTarget, purpleSunPlacement } from './patterns.js';
import { autoSweepPicks, SCYTHING_BLADE_ID, sweepKind } from '../engine/sweep.js';
import {
  BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
  DETONATION_RANGE,
  MECHANISMS_OF_TIME_ID,
} from '../engine/abilities/manifestations.js';
import { findSummonPlacement, fitTargets } from '../engine/abilities/magic.js';
import { unitBounds } from '../engine/query.js';
import { commandBlocker } from '../engine/eligibility.js';
import { npcOubliettePicks, npcTimeFlow, TIME_FLOW_REROLL_ID } from '../engine/manifestations.js';
import { BOUNTEOUS_HEALING_ID, RAVENING_HUNGER_ID } from '../engine/abilities/manifestations.js';
import {
  GROUNDSHAKER_ID,
  LIFEBLOOM_ID,
  LIVING_BATTERING_RAM_ID,
  WYLDWOOD_REVENANTS_ID,
} from '../engine/abilities/sylvaneth.js';
import { VENGEFUL_FOREST_SPIRITS_ID } from '../engine/factionTerrainActive.js';
import { autoGrowthAnswer } from '../rules/factions/sylvaneth.js';
import {
  edgeReplacementPlacement,
  nearReplacementPlacement,
} from '../rules/factions/daughtersOfKhaine.js';
import { activeObjectives } from '../rules/core/objectives.js';
import { batteringRamOptions, has, lifebloomOptions } from '../engine/sylvanethActive.js';
import { battleplanRules } from '../rules/battleplans/index.js';
import {
  ashCloudsBlocksEntry,
  enemyChargeableOutsideNeutral,
  objectiveReachableOutsideNeutral,
} from '../rules/battleplans/hiddenUnderAshClouds.js';
import { npcCreepingDreadTargets, npcSeason } from '../rules/factions/seasons.js';

/** CP the NPC keeps in hand before it spends on optional commands. */
const SPARE_CP = 2;
/** The NPC charges when the closest enemy is at most this far away (a 2D6 roll of 7). */
export const CHARGE_GAP = 7.5;

export function chooseAction(engine: Engine, state: GameState, opts?: BehaviourOpts): Action {
  const d = engine.decision(state);
  if (!d) throw new Error('The game has ended.');
  const bpAction = battleplanRules(engine.scenario.battlefield.id).npcAction?.(engine, state, d);
  if (bpAction) return bpAction;
  switch (d.kind) {
    case 'priority': {
      const me = state.players[d.player].vp;
      const them = state.players[opponent(d.player)].vp;
      return { t: 'choose', value: me < them ? 'second' : 'first' };
    }
    case 'reaction': {
      if (d.options.length === 0) return { t: 'pass' };
      // Glamourweave: spend the re-roll on the failed roll of the attack with the most potential
      // damage (keep it while a better attack is still to be rolled); the same every time.
      const glamour = d.options.find((o) => o.ability === 'glamourweave');
      if (glamour) {
        return npcGlamourweaveReroll(engine.scenario, state, glamour)
          ? { t: 'ability', unit: glamour.unit, abilityId: 'glamourweave' }
          : { t: 'pass' };
      }
      const pain = d.options.find((o) => o.ability === 'fightThroughThePain');
      if (pain) return painAction(engine, state, pain);
      // Coatl Familiar (once per battle) only when its set 7 makes an uncertain roll sure (R18).
      const declared = declaredRoll(state);
      const boost = d.options.find(
        (o) => o.ability === 'coatlFamiliar' && declared !== null && npcCoatlHelps(declared),
      );
      if (boost) return { t: 'ability', unit: boost.unit, abilityId: COATL_FAMILIAR_ID };
      // Wyldwood Revenants re-rolls a chanting roll of 1: always used.
      const revenants = d.options.find((o) => o.ability === 'wyldwoodRevenants');
      if (revenants) {
        return { t: 'ability', unit: revenants.unit, abilityId: WYLDWOOD_REVENANTS_ID };
      }
      // The 2026 Seraphon warscroll reactions (D1b: Gauntlet of Serpents, Thunderous Charge, ...).
      if (isCoreSeraphonArmy(engine.scenario, d.player)) {
        const seraphon =
          seraphonUnitsReaction(engine, state, d.player, d.options) ??
          seraphonTraitsReaction(engine, state, d.options);
        if (seraphon) return seraphon;
      }
      // "Any phase" abilities and the start-of-combat abilities (R13, R14, I108): each is free
      // and helps when it has a target, so the NPC takes them; Lifebloom only when hurt.
      const anyPhase = anyPhaseReaction(engine, state, d.options, opts);
      if (anyPhase) return anyPhase;
      // Scything Blade in the enemy's movement phase (M4o): only when a move crosses an enemy unit.
      for (const o of d.options) {
        if (o.ability !== 'scythingBlade') continue;
        const use: Action = { t: 'ability', unit: o.unit, abilityId: SCYTHING_BLADE_ID };
        const declared = engine.apply(state, use).state;
        if (sweepPlacement(engine, declared, o.unit)) return use;
      }
      // The Slann keeps his unbinds for the enemy's combat spells (M5t).
      const slannUnbind = seraphonUnbind(engine, state, d.options);
      if (slannUnbind) return slannUnbind;
      const unbindOpt = d.options.find((o) => o.ability === 'unbind');
      if (unbindOpt) {
        return { t: 'ability', unit: unbindOpt.unit, abilityId: 'unbind' };
      }
      if (d.options.every((o) => o.ability === 'coatlFamiliar')) return { t: 'pass' };
      const sylvaneth = sylvanethReaction(engine, state, d.options, planHelpers(engine));
      if (sylvaneth) return sylvaneth;
      const cp = state.players[d.player].cp;
      // Redeploy is offered once, at the end of the enemy movement phase: only worth it for a
      // unit with an enemy within 9" (it then counts as having run). Do not spend CP on Magical
      // Intervention if the wizard cannot cast near its own Maelstrom (M5w2) and has no prayer or
      // banish target.
      const worthIt = (o: ReactionOption) => {
        if (o.command === 'redeploy') {
          return unitsOf(state, opponent(d.player)).some(
            (e) => unitDistance(engine.scenario, e, state.units[o.unit]!) <= 9,
          );
        }
        if (o.command === 'magicalIntervention') {
          const u = state.units[o.unit]!;
          if (opts?.smartIntervention) {
            return interventionHasGoodOption(
              engine,
              state,
              u,
              opts.interventionMinBanishChance ?? DEFAULT_MIN_BANISH_CHANCE,
            );
          }
          if (!nearOwnMaelstrom(engine.scenario, state, u)) return true;
          return (
            (profileOf(engine.scenario, u).priest ?? 0) > 0 ||
            unitsOf(state, opponent(d.player)).some((e) => e.isManifestation)
          );
        }
        return true;
      };
      const affordable = d.options.filter(
        (o) => o.command && cp >= Math.max(SPARE_CP, o.cost) && worthIt(o),
      );
      if (affordable.length === 0) return { t: 'pass' };
      const best = [...affordable].sort(
        (a, b) => points(engine, state, b.unit) - points(engine, state, a.unit),
      )[0]!;
      return { t: 'command', command: best.command!, unit: best.unit };
    }
    case 'place':
      return placeAction(engine, state, d, opts) ?? { t: 'pass' };
    case 'fightPick': {
      const units = unitsOf(state, d.player).filter((u) =>
        engine.unitOptions(state, u.id).some((o) => o.t === 'fight'),
      );
      const best = maxBy(units, (u) => bestAllocations(engine, state, u, 'fight', opts).value);
      if (!best) return engine.defaultAction(state);
      return { t: 'fight', unit: best.id };
    }
    case 'targets': {
      const unit = state.units[d.unit]!;
      const { allocations, value } = bestAllocations(engine, state, unit, d.mode, opts);
      // A fight outside the combat phase (Surge of Hatred) cannot take All-out Attack.
      const allOutAttack =
        allocations.length > 0 &&
        value >= 2 &&
        canAllOutAttack(state, unit) &&
        !commandBlocker(engine.scenario, state, unit.owner, 'allOutAttack', unit);
      return { t: 'targets', allocations, ...(allOutAttack ? { allOutAttack } : {}) };
    }
    case 'placeOfPower': {
      // An ability used in place of the boon (Murder Manifested) is taken when offered.
      const replacement = d.replacements?.[0];
      if (replacement) return { t: 'choose', value: replacement.id };
      const hero = state.units[d.hero]!;
      const profile = profileOf(engine.scenario, hero);
      // Channelled Wrath only helps a Wizard or Priest in its own turn (casting and chanting
      // happen in your hero phase); otherwise Ignite Fury, which always helps the army.
      const isCasterOrPriest = (profile.wizard ?? 0) > 0 || (profile.priest ?? 0) > 0;
      const ownTurn = state.active === d.player;
      return {
        t: 'choose',
        value: isCasterOrPriest && ownTurn ? 'channelled_wrath' : 'ignite_fury',
      };
    }
    case 'alarielleSeason': {
      const pick = npcSeason(engine.scenario, state, d.player);
      return { t: 'choose', value: d.seasons.includes(pick) ? pick : d.seasons[0]! };
    }
    case 'endlessGrowth':
      // The NPC keeps the automatic choice: Aspect of Heartwood when it helps, a returned model
      // over a heal (I108, I112).
      return { t: 'choose', value: autoGrowthAnswer(d.stage, d.options) };
    case 'scry':
      return {
        t: 'choose',
        value: npcScryPicks(engine.scenario, state, d.player, d.units, d.max).join(','),
      };
    case 'sweep':
      // The NPC keeps the automatic pick: the units with the most models (I115).
      return { t: 'choose', value: autoSweepPicks(state, d.units, d.max).join(',') };
    case 'creepingDread': {
      const ids = npcCreepingDreadTargets(engine.scenario, state, d.units, d.max);
      return ids.length > 0 ? { t: 'choose', value: ids.join(',') } : { t: 'pass' };
    }
    case 'prayer':
      // Always answer: a prayer that is answered now beats points that may be lost to a 1 later.
      return { t: 'choose', value: 'use' };
    case 'fugitive':
      // The engine's default is the sensible pick: the enemy Hero easiest to slay.
      return engine.defaultAction(state);
    case 'asterism':
    case 'vengeance':
      // The old Seraphon battletome's questions (D1a): the engine no longer asks them.
      return { t: 'pass' };
    case 'packChoice': {
      // The 2026 Seraphon battle traits' questions (D1c): the Great Plan, the asterisms.
      const frame = state.stack[state.stack.length - 1];
      if (frame?.t === 'packChoice' && isCoreSeraphonArmy(engine.scenario, d.player)) {
        const seraphon = seraphonTraitsChoice(engine, state, frame);
        if (seraphon) return seraphon;
      }
      // A private pack's question: its NPC hook answers first; else the pack's own default.
      return engine.defaultAction(state);
    }
    case 'battleplanChoice':
      // A battleplan twist question: its npcAction hook answers first; else its own default.
      return engine.defaultAction(state);
    case 'main': {
      const act = mainAction(engine, state, d.player, d.phase, opts) ?? { t: 'pass' };
      // Eye of Tepok before a cast or chant, Rays of Chotec before a run (D1c).
      if (isCoreSeraphonArmy(engine.scenario, d.player)) {
        return seraphonAsterismBefore(engine, state, d.player, act) ?? act;
      }
      return act;
    }
  }
}

/**
 * Eruption of Fury: the weapon and target with the most expected damage per attack (no crits);
 * every die it may spend, except one when the unit has 3 or fewer wounds left (each 1 rolled
 * costs it D3 mortal damage).
 */
export function eruptionAction(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  option: Extract<UnitOption, { t: 'ability' }>,
  opts?: BehaviourOpts,
): Action {
  const profile = profileOf(engine.scenario, unit);
  let best: { target: string; weaponId: string; value: number } | null = null;
  for (const w of profile.weapons.filter((x) => x.kind === 'melee')) {
    const noCrit = { ...w, abilities: w.abilities.filter((a) => !a.t.startsWith('crit')) };
    for (const id of option.targets) {
      const tp = profileOf(engine.scenario, state.units[id]!);
      const ward = tp.ward ?? null;
      const wardModifier =
        ward === null ? 0 : wardRollModifier(engine.scenario, state, state.units[id]!);
      const value = expectedDamage(noCrit, 1, { save: tp.save, ward, wardModifier }).total;
      if (!best || value > best.value) best = { target: id, weaponId: w.id, value };
    }
  }
  const max = option.maxRageDice ?? 1;
  const woundsLeft = profile.health * aliveIndices(unit).length - unit.damage;
  const rageDice = woundsLeft <= 3 && !opts?.doomedRage ? 1 : max;
  return {
    t: 'ability',
    unit: unit.id,
    abilityId: 'eruption-of-fury',
    rageDice,
    ...(best ? { target: best.target, weaponId: best.weaponId } : {}),
  };
}

/**
 * Fight Through the Pain: spend rage dice only when the damage would slay a model (each die
 * lowers fury, so future rage), one die per point of damage up to what is held.
 */
export function painAction(engine: Engine, state: GameState, option: ReactionOption): Action {
  const unit = state.units[option.unit]!;
  const health = profileOf(engine.scenario, unit).health;
  const damage = option.damage ?? 0;
  if (unit.damage + damage < health) return { t: 'pass' };
  const rageDice = Math.min(option.maxRageDice ?? 0, damage);
  if (rageDice < 1) return { t: 'pass' };
  return { t: 'ability', unit: unit.id, abilityId: 'fight-through-the-pain', rageDice };
}

const ANY_PHASE_IDS = {
  lifebloom: LIFEBLOOM_ID,
  livingBatteringRam: LIVING_BATTERING_RAM_ID,
  groundshaker: GROUNDSHAKER_ID,
  armourCruncher: ARMOUR_CRUNCHER_ID,
  armourCruncherRoll: ARMOUR_CRUNCHER_ROLL_ID,
  vengefulForestSpirits: VENGEFUL_FOREST_SPIRITS_ID,
  oubliette: BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
} as const;

/**
 * The reactions of Lifebloom (the unit is hurt), Living Battering Ram, Groundshaker, Armour
 * Cruncher, Vengeful Forest Spirits and the Oubliette: free, so used whenever offered; the target
 * worth the most points.
 */
function anyPhaseReaction(
  engine: Engine,
  state: GameState,
  options: readonly ReactionOption[],
  opts?: BehaviourOpts,
): Action | null {
  for (const o of options) {
    const abilityId = o.ability && ANY_PHASE_IDS[o.ability as keyof typeof ANY_PHASE_IDS];
    if (!abilityId) continue;
    // Mortal damage (the Ram) goes at the enemy it is likeliest to finish, like Rhythm of the Chase; Groundshaker at the one worth the most points.
    const left = (id: string): number => {
      const t = state.units[id]!;
      return profileOf(engine.scenario, t).health * aliveIndices(t).length - t.damage;
    };
    const pts = (id: string): number => {
      const base = points(engine, state, id);
      return opts?.focusTeleporters && isTeleportThreat(engine.scenario, state.units[id]!)
        ? base * 1.5
        : base;
    };
    const mortal = o.ability !== 'groundshaker';
    // Enemy faction terrain (I831, I833) only when it is the only target.
    const terrain = (id: string) => Number(isFactionTerrainUnit(engine.scenario, state.units[id]!));
    const ranked = [...(o.targets ?? [])].sort(
      (a, b) =>
        terrain(a) - terrain(b) ||
        (mortal ? left(a) - left(b) : 0) ||
        pts(b) - pts(a) ||
        (a < b ? -1 : 1),
    );
    // Free, and Vengeful Forest Spirits hits every enemy within 3 inches (no choice).
    if (o.ability === 'lifebloom' || o.ability === 'vengefulForestSpirits') {
      return { t: 'ability', unit: o.unit, abilityId };
    }
    if (ranked.length === 0) continue;
    if (o.ability === 'oubliette') {
      // One target for each part that can reach it, the likeliest to be finished first.
      const picks = npcOubliettePicks(engine.scenario, state, state.units[o.unit]!, ranked);
      if (picks.length === 0) continue;
      return { t: 'ability', unit: o.unit, abilityId, targets: picks };
    }
    return { t: 'ability', unit: o.unit, abilityId, target: ranked[0]! };
  }
  return null;
}

/**
 * A once-per-turn ability of one of `player`'s units (Lifebloom, Living Battering Ram), against the target worth the most points when it has targets.
 */
function ownAbilityAction(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  abilityId: string,
): Action | null {
  for (const unit of unitsOf(state, player)) {
    // The cheap per-ability check, not the whole option list of every unit at each decision.
    const o = sylvanethOption(engine.scenario, state, unit, abilityId);
    if (!o || o.t !== 'ability') continue;
    if (o.targets.length === 0) return { t: 'ability', unit: unit.id, abilityId };
    const best = maxBy(o.targets, (id) => points(engine, state, id))!;
    return { t: 'ability', unit: unit.id, abilityId, target: best };
  }
  return null;
}

function sylvanethOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  abilityId: string,
): UnitOption | undefined {
  if (!has(scenario, unit, abilityId)) return undefined;
  const options =
    abilityId === LIFEBLOOM_ID
      ? lifebloomOptions(scenario, state, unit)
      : abilityId === LIVING_BATTERING_RAM_ID
        ? batteringRamOptions(scenario, state, unit)
        : [];
  return options[0];
}

function points(engine: Engine, state: GameState, unitId: string): number {
  return profileOf(engine.scenario, state.units[unitId]!).points;
}

function maxBy<T>(items: readonly T[], score: (t: T) => number): T | undefined {
  let best: T | undefined;
  let bestScore = -Infinity;
  for (const item of items) {
    const v = score(item);
    if (v > bestScore) {
      best = item;
      bestScore = v;
    }
  }
  return best;
}

export function canAllOutAttack(state: GameState, unit: UnitState): boolean {
  const p = state.players[unit.owner];
  return (
    !unit.isManifestation &&
    p.cp >= SPARE_CP &&
    !(p.commandsUsed ?? []).includes('allOutAttack') &&
    !unit.commandUsed
  );
}

/**
 * Each weapon at the target with the best expected damage. When `opts.deprioritiseTerrain` is on,
 * enemy faction terrain ranks last unless no real enemy unit is in reach or destroying the
 * terrain clearly matters. When `opts.focusTeleporters` is on, teleport-away threats (e.g.
 * Huntmaster's Strike) receive a target priority multiplier.
 */
export function bestAllocations(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  mode: AttackMode,
  opts?: BehaviourOpts,
): { allocations: Allocation[]; value: number } {
  const allocations: Allocation[] = [];
  const values = new Map<Allocation, number>();
  // Shots go at faction terrain only when there is nothing better to shoot (I832).
  const deprio = Boolean(opts?.deprioritiseTerrain) || mode === 'shoot';
  const focusTele = Boolean(opts?.focusTeleporters);
  const options = engine.targetOptions(state, unit.id, mode);
  for (const w of options) {
    const scoreOf = (t: (typeof w.targets)[number]): number => {
      const target = state.units[t.unit]!;
      return focusTele
        ? t.expectedDamage * teleportFocusMultiplier(engine.scenario, target)
        : t.expectedDamage;
    };
    let best: (typeof w.targets)[number];
    let terrainOnly = false;
    if (deprio) {
      const real = w.targets.filter(
        (t) => !isFactionTerrainUnit(engine.scenario, state.units[t.unit]!),
      );
      const terrain = w.targets.filter((t) =>
        isFactionTerrainUnit(engine.scenario, state.units[t.unit]!),
      );
      if (real.length > 0) {
        const bestReal = maxBy(real, scoreOf)!;
        const bestRealUnit = state.units[bestReal.unit]!;
        const bestRealWounds = woundsRemaining(engine.scenario, bestRealUnit);
        const urgentTerrain = terrain.find((t) =>
          terrainClearlyMatters(
            engine.scenario,
            state.units[t.unit]!,
            t.expectedDamage,
            bestReal.expectedDamage,
            bestRealWounds,
          ),
        );
        best = urgentTerrain ?? bestReal;
      } else {
        best = maxBy(w.targets, scoreOf)!;
        terrainOnly = true;
      }
    } else {
      best = maxBy(w.targets, scoreOf)!;
    }
    const allocation = { weaponId: w.weaponId, target: best.unit };
    allocations.push(allocation);
    values.set(allocation, terrainOnly ? best.expectedDamage * 0.05 : scoreOf(best));
  }
  const kept = oneOfEachGroup(options, allocations);
  return { allocations: kept, value: kept.reduce((n, a) => n + values.get(a)!, 0) };
}

/** Ranged units do more damage shooting than fighting (rough mean damage per turn). */
export function isRanged(engine: Engine, unit: UnitState): boolean {
  const weapons = profileOf(engine.scenario, unit).weapons;
  const output = (kind: 'melee' | 'ranged'): number =>
    weapons
      .filter((w) => w.kind === kind)
      .reduce((n, w) => n + diceMean(w.attacks) * diceMean(w.damage), 0);
  return output('ranged') > output('melee');
}

/**
 * A ranged unit (`isRanged`) stays out of melee: it does not charge. A manifestation still does,
 * and so does a unit the Seraphon plan sends in as a hammer (a Stegadon, D1h).
 */
export function staysOutOfCombat(engine: Engine, state: GameState, unit: UnitState): boolean {
  return (
    isRanged(engine, unit) &&
    !unit.isManifestation &&
    !seraphonMeleeCharger(engine.scenario, state, unit)
  );
}

export function nearestEnemy(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  ignoreTerrain = false,
): { enemy: UnitState; gap: number } | null {
  let best: { enemy: UnitState; gap: number } | null = null;
  for (const e of unitsOf(state, opponent(unit.owner))) {
    if (ignoreTerrain && isFactionTerrainUnit(engine.scenario, e)) continue;
    const gap = unitDistance(engine.scenario, unit, e);
    if (!best || gap < best.gap) best = { enemy: e, gap };
  }
  return best;
}

export function contesting(engine: Engine, unit: UnitState, state?: GameState): boolean {
  if (unit.isManifestation) return false;
  return aliveIndices(unit).some((i) => {
    const o = contestedObjective(engine.scenario, unit, i, state);
    if (!o) return false;
    return state?.objectives.find((x) => x.id === o.id)?.stable !== false;
  });
}

/**
 * Where the unit wants to go and how far: towards the nearest enemy (stopping just outside
 * 3") for a melee unit with an enemy within reach, otherwise to the nearest objective its
 * side does not control. Null to stay put.
 */
export function destination(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  opts?: BehaviourOpts,
): { x: number; y: number; distance: number } | null {
  // The Seraphon game plan (M5t), for the units it has a plan for.
  const plan = seraphonGoal(engine.scenario, state, unit, opts);
  if (plan !== undefined) return plan;
  if (unit.id.endsWith(MALEVOLENT_MAELSTROM_WARSCROLL_ID))
    return maelstromGoal(engine, state, unit);
  const profile = profileOf(engine.scenario, unit);
  const ashBlocked = ashCloudsBlocksEntry(engine.scenario, state, unit);
  const near = nearestEnemy(engine, state, unit, Boolean(opts?.deprioritiseTerrain));
  if (
    near &&
    (!isRanged(engine, unit) || unit.isManifestation) &&
    near.gap <= profile.move + 12 &&
    (!ashBlocked || enemyChargeableOutsideNeutral(engine.scenario, near.enemy))
  ) {
    const distance = near.gap - 3.5;
    return distance >= 0.5 ? { ...unitCentre(near.enemy), distance } : null;
  }
  if (unit.isManifestation || contesting(engine, unit, state)) return null;
  const c = unitCentre(unit);
  const scores = controlScores(engine.scenario, state);
  const wanted = activeObjectives(engine.scenario, state).filter((o) => {
    const objState = state.objectives.find((x) => x.id === o.id)!;
    if (objState.stable === false) return false;
    if (ashBlocked && !objectiveReachableOutsideNeutral(engine.scenario.battlefield, o)) {
      return false;
    }
    const controller = objState.controller;
    const [a, b] = scores.get(o.id)!;
    const mine = unit.owner === 0 ? a : b;
    return controller !== unit.owner || mine === 0;
  });
  const goal = maxBy(wanted, (o) => {
    const primaryBonus = state.objectives.find((x) => x.id === o.id)?.primary ? 8 : 0;
    return primaryBonus - Math.hypot(o.x - c.x, o.y - c.y);
  });
  if (!goal) {
    if (activeObjectives(engine.scenario, state).length === 0) {
      const wantTerrain = engine.scenario.battlefield.terrain.filter(
        (t) => terrainController(engine.scenario, state, t) !== unit.owner,
      );
      const tGoal = maxBy(wantTerrain, (t) => -Math.hypot(t.centre[0] - c.x, t.centre[1] - c.y));
      if (tGoal) {
        const d = Math.hypot(tGoal.centre[0] - c.x, tGoal.centre[1] - c.y) - 1.5;
        return d >= 0.5 ? { x: tGoal.centre[0], y: tGoal.centre[1], distance: d } : null;
      }
    }
    return null;
  }
  const distance = Math.hypot(goal.x - c.x, goal.y - c.y) - goal.radius / 2;
  return distance >= 0.5 ? { x: goal.x, y: goal.y, distance } : null;
}

/** The baseline's own measures, for the Sylvaneth abilities (`sylvaneth.ts`). */
function planHelpers(engine: Engine): PlanHelpers {
  return {
    contesting: (unit) => contesting(engine, unit),
    destination: (state, unit) => destination(engine, state, unit),
    isRanged: (unit) => isRanged(engine, unit),
  };
}

function placeAction(
  engine: Engine,
  state: GameState,
  d: Extract<Decision, { kind: 'place' }>,
  opts?: BehaviourOpts,
): Action | null {
  const unit = state.units[d.unit]!;
  if (d.reason === 'deploy') {
    const ambush = npcHiddenHunters(engine, state, d);
    if (ambush) return ambush;
    const placement = npcDeployPlacement(engine.scenario, state, unit);
    return placement ? { t: 'place', placement } : null;
  }
  if (d.reason === 'setUp') {
    // A further Awakened Wyldwood starts at a legal spot near an objective: keep it there.
    return { t: 'place', placement: currentPlacement(unit) };
  }
  if (d.reason === 'replacement') {
    // The Land Awakens / The Goddess Of Life: the spot at an objective it wants, else take it back.
    const top = state.stack[state.stack.length - 1];
    const edge = top?.t === 'place' ? top.replacement?.edge : undefined;
    const placement =
      edge !== undefined
        ? edgeReplacementPlacement(engine, state, unit, edge)
        : (nearReplacementPlacement(engine, state) ?? replacementPlacement(engine, state, unit));
    return placement ? { t: 'place', placement } : { t: 'pass' };
  }
  if (d.reason === 'relocate') {
    // A Sylvaneth set-up: the spot its plan wants, else leave the unit (and take the use back).
    const top = state.stack[state.stack.length - 1];
    const placement =
      top?.t === 'place' && top.relocate?.kind === 'chameleon'
        ? chameleonPlacement(engine, state, unit, false, opts)
        : top?.t === 'place' && top.relocate?.kind === 'edge'
          ? edgeReplacementPlacement(engine, state, unit, top.relocate.reach ?? 9)
          : top?.t === 'place' && top.relocate?.kind === 'emerge' && top.relocate.target
            ? nearTargetPlacement(
                engine,
                state,
                unit,
                state.units[top.relocate.target]!,
                top.relocate.reach ?? 6,
              )
            : top?.t === 'place' && top.relocate?.kind === 'jaws' && top.relocate.target
              ? nearTargetPlacement(
                  engine,
                  state,
                  unit,
                  state.units[top.relocate.target]!,
                  top.relocate.reach ?? 9,
                )
              : top?.t === 'place' && top.relocate?.kind === 'maw' && top.relocate.target
                ? mawPlacement(engine, state, unit, state.units[top.relocate.target]!)
                : top?.t === 'place' && top.relocate?.kind === 'haul' && top.relocate.target
                  ? nearTargetPlacement(engine, state, unit, state.units[top.relocate.target]!, 14)
                  : top?.t === 'place' && top.relocate?.kind === 'sally' && top.relocate.target
                    ? nearTargetPlacement(engine, state, unit, state.units[top.relocate.target]!, 8)
                    : top?.t === 'place' && top.relocate?.kind === 'sphere'
                      ? top.relocate.point
                        ? nearPointPlacement(engine, state, unit, top.relocate.point, 6)
                        : top.relocate.target
                          ? nearTargetPlacement(
                              engine,
                              state,
                              unit,
                              state.units[top.relocate.target]!,
                              6,
                            )
                          : null
                      : top?.t === 'place' && top.relocate?.kind === 'corner'
                        ? cornerPlacement(engine, state, unit, top.relocate.reach ?? 9)
                        : relocatePlacement(engine, state, unit, opts?.ambushStrike);
    return placement ? { t: 'place', placement } : { t: 'pass' };
  }
  if (d.reason === 'summon') {
    const sun = opts?.purpleSunBackfield ? purpleSunPlacement(engine, state, unit) : null;
    if (sun) return { t: 'place', placement: sun };
    const cur = currentPlacement(unit);
    if (engine.checkPlacement(state, cur).length === 0) {
      return { t: 'place', placement: cur };
    }
    return null;
  }
  const top = state.stack[state.stack.length - 1];
  if (d.reason === 'normal' && top?.t === 'place' && top.endInCombatWith) {
    // Chargebreakers: the unit starts in combat with a unit that charged, so staying put keeps
    // the move legal and its bonus.
    return { t: 'place', placement: currentPlacement(unit) };
  }
  let placement = null;
  const pin =
    d.reason === 'charge' && opts?.sacrificialPins ? pinTarget(engine, state, unit) : null;
  if (pin) placement = chargePlacement(engine, state, d.unit, opts, [pin.id]);
  if (placement) return { t: 'place', placement };
  if (d.reason === 'charge') placement = chargePlacement(engine, state, d.unit, opts);
  else if (d.reason === 'pileIn') placement = pileInPlacement(engine, state, d.unit, opts);
  else if (d.reason === 'retreat' || d.reason === 'powerThrough') {
    const near = nearestEnemy(engine, state, unit, Boolean(opts?.deprioritiseTerrain));
    if (near) {
      const c = unitCentre(unit);
      const e = unitCentre(near.enemy);
      const len = Math.hypot(c.x - e.x, c.y - e.y) || 1;
      const away = { x: c.x + ((c.x - e.x) / len) * 20, y: c.y + ((c.y - e.y) / len) * 20 };
      placement = moveTowards(engine, state, d.unit, away, Infinity, opts);
    }
  } else if (d.reason === 'normal' && sweepKind(engine.scenario, unit)) {
    // Scything Blade, End Given Form, Pulled to the Grave: move across enemy units.
    placement = sweepPlacement(engine, state, d.unit);
  } else {
    const goal = destination(engine, state, unit, opts);
    if (goal) placement = moveTowards(engine, state, d.unit, goal, goal.distance, opts);
  }
  return placement ? { t: 'place', placement } : null;
}

/** Ids of the spells and summons the wizard play singles out. */
const MALEVOLENT_MAELSTROM_SUMMON_ID = '1f2c-ca29-2c5b-24ba';
/** Damage spells with one target and no `maxTargets`: Metamorphosis. */
/** In order of preference. */
const UNCAPPED_DAMAGE_SPELL_IDS: readonly string[] = ['b4bf-ef71-9dfe-e837'];

/**
 * Owner decision, 2026-11-29 / 2026-11-30 (I130): Malevolent Maelstrom summoning stays off.
 * M5w added movement (`maelstromGoal`) and M5w2 stopped wizards casting within 12" of their own
 * Maelstrom (`nearOwnMaelstrom`), yet enabling summoning still failed to favour the enemy in
 * Morbid Detonation damage and lowered Seraphon's win rate.
 */
export const MAELSTROM_SUMMON_ENABLED = false;
const MALEVOLENT_MAELSTROM_WARSCROLL_ID = 'e699-49b7-d2b8-d5fc';

/** Enemy points minus friendly points within the detonation range of a point (a 1.5" base). */
function maelstromBalance(
  engine: Engine,
  state: GameState,
  owner: UnitState['owner'],
  spot: { x: number; y: number },
  self: string,
): number {
  let balance = 0;
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (id === self || u.status !== 'battlefield' || u.models.every((m) => !m.alive)) continue;
    const profile = profileOf(engine.scenario, u);
    if (profile.isFactionTerrain) continue;
    const b = unitBounds(engine.scenario, u);
    if (
      Math.hypot(b.x - spot.x, b.y - spot.y) - b.r - 1.5 >
      DETONATION_RANGE + (u.owner === owner ? 3 : 0)
    )
      continue;
    balance += u.owner === owner ? -2 * profile.points : profile.points;
  }
  return balance;
}

/**
 * Where a Maelstrom on the table goes (M5w): the spot within its move where enemy points within 9"
 * most exceed friendly points, or null (hold) when no spot, its own included, has more enemy.
 */
export function maelstromGoal(
  engine: Engine,
  state: GameState,
  unit: UnitState,
): { x: number; y: number; distance: number } | null {
  const move = profileOf(engine.scenario, unit).move;
  const c = unitCentre(unit);
  let best = { x: c.x, y: c.y, distance: 0 };
  let bestScore = maelstromBalance(engine, state, unit.owner, c, unit.id);
  for (const reach of [move, move * 0.75, move * 0.5, move * 0.25]) {
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      const spot = { x: c.x + Math.cos(a) * reach, y: c.y + Math.sin(a) * reach };
      const score = maelstromBalance(engine, state, unit.owner, spot, unit.id);
      if (score > bestScore) {
        bestScore = score;
        best = { ...spot, distance: reach };
      }
    }
  }
  return bestScore > 0 && best.distance > 0 ? best : null;
}

/** Whether the Maelstrom's spot has more enemy than friendly points within its 9" detonation. */
export function maelstromSpotIsHostile(
  engine: Engine,
  state: GameState,
  caster: UnitState,
): boolean {
  const def = getAbility(MALEVOLENT_MAELSTROM_SUMMON_ID);
  if (!def?.summonWarscrollId) return false;
  const spot = findSummonPlacement(
    engine.scenario,
    state,
    caster,
    def.summonWarscrollId,
    def.summonRange ?? 12,
    def.summonMinEnemyGap ?? 9,
  );
  if (!spot) return false;
  // The spot is more than 9" from every enemy, and the Maelstrom needs 6 points to detonate, so it
  // walks toward the enemy first: enemies count out to its move beyond the detonation range.
  const move = engine.scenario.profiles[def.summonWarscrollId]?.move ?? 0;
  let friend = 0;
  let foe = 0;
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (u.status !== 'battlefield' || u.models.every((m) => !m.alive)) continue;
    const profile = profileOf(engine.scenario, u);
    if (profile.isFactionTerrain) continue;
    const b = unitBounds(engine.scenario, u);
    // 1.5" allows for the Maelstrom's own base.
    const gap = Math.hypot(b.x - spot.x, b.y - spot.y) - b.r - 1.5;
    if (u.owner === caster.owner) {
      if (gap <= DETONATION_RANGE) friend += profile.points;
    } else if (gap <= DETONATION_RANGE + move) foe += profile.points;
  }
  return foe > friend;
}

/** A unit D3 mortal damage could finish off ranks first, then by points. */
function finishScore(engine: Engine, state: GameState, tid: string, opts?: BehaviourOpts): number {
  const u = state.units[tid]!;
  const lastModel = u.models.filter((m) => m.alive).length === 1;
  const left = profileOf(engine.scenario, u).health - u.damage;
  const teleBonus = opts?.focusTeleporters && isTeleportThreat(engine.scenario, u) ? 400 : 0;
  return (lastModel && left <= 2 ? 1000 : 0) + teleBonus + points(engine, state, tid);
}

function chooseHeroAbilityAction(
  engine: Engine,
  state: GameState,
  units: UnitState[],
  opts?: BehaviourOpts,
): Action | null {
  // Worked out once, when the first unit gets past its free abilities.
  let magic: Action | null | undefined;
  for (const unit of units) {
    const abilOpts = engine
      .unitOptions(state, unit.id)
      .filter((o): o is Extract<UnitOption, { t: 'ability' }> => o.t === 'ability');
    if (abilOpts.length === 0) continue;

    // Scry the Stars (once a battle, I266): when a unit it can ward is within reach of an
    // enemy. The units it may protect, the most valuable first.
    const scry = abilOpts.find((o) => o.abilityId === SCRY_THE_STARS_ID);
    if (
      scry &&
      npcScryWorthUsing(
        engine.scenario,
        state,
        unit.owner,
        scryCandidates(engine.scenario, state, unit),
      )
    ) {
      return { t: 'ability', unit: unit.id, abilityId: scry.abilityId };
    }

    // Bound for the Great Oubliette (Soulsnare Shackles) and Mechanisms of Time (Chronomantic
    // Cogs): free, so used whenever offered (the NPC picks automatically, I113).
    const oubliette = abilOpts.find((o) => o.abilityId === BOUND_FOR_THE_GREAT_OUBLIETTE_ID);
    if (oubliette) {
      const left = (id: string): number => {
        const t = state.units[id]!;
        return profileOf(engine.scenario, t).health * aliveIndices(t).length - t.damage;
      };
      const ranked = [...oubliette.targets].sort(
        (a, b) => left(a) - left(b) || points(engine, state, b) - points(engine, state, a),
      );
      const picks = npcOubliettePicks(engine.scenario, state, unit, ranked);
      if (picks.length > 0) {
        return {
          t: 'ability',
          unit: unit.id,
          abilityId: BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
          targets: picks,
        };
      }
    }
    if (abilOpts.some((o) => o.abilityId === MECHANISMS_OF_TIME_ID)) {
      return {
        t: 'ability',
        unit: unit.id,
        abilityId: MECHANISMS_OF_TIME_ID,
        choice: npcTimeFlow(engine.scenario, state, unit),
      };
    }

    // The Seraphon wizards' plan (M5t): the mortal spells.
    if (magic === undefined) magic = seraphonMagicAction(engine, state, unit.owner, opts);
    if (magic) return magic;

    // 1. Banish enemy manifestations first (skip low-odds banishes during Magical Intervention).
    const inIntervention = state.stack[state.stack.length - 1]?.t === 'magicalIntervention';
    const banish = abilOpts.find((o) => o.kind === 'banish');
    if (banish && banish.targets.length > 0) {
      const banishTargets =
        opts?.smartIntervention && inIntervention
          ? banish.targets.filter((tid) => {
              const t = state.units[tid];
              return (
                t !== undefined &&
                !isLowOddsBanish(
                  engine.scenario,
                  unit,
                  t,
                  opts.interventionMinBanishChance ?? DEFAULT_MIN_BANISH_CHANCE,
                )
              );
            })
          : banish.targets;
      if (banishTargets.length > 0) {
        return {
          t: 'ability',
          unit: unit.id,
          abilityId: banish.abilityId,
          target: banishTargets[0],
        };
      }
    }

    // M5w2 (I130): do not cast spells (summons included) within 12" of our own Malevolent
    // Maelstrom, as Necrotic Vortex feeds it from our own casts.
    const avoidSpells = nearOwnMaelstrom(engine.scenario, state, unit);

    // 2. A spell that hits several enemies (Enrage The Spites): up to its maximum targets.
    const multi = avoidSpells
      ? undefined
      : abilOpts.find((o) => o.kind === 'spell' && (o.maxTargets ?? 1) > 1 && o.targets.length > 0);
    if (multi) {
      const opt = multi;
      // Up to the maximum: a unit D3 mortal damage could finish off first, then by points.
      const score = (tid: string) => finishScore(engine, state, tid, opts);
      const ranked = [...opt.targets].sort((x, y) => score(y) - score(x));
      return {
        t: 'ability',
        unit: unit.id,
        abilityId: opt.abilityId,
        targets: fitTargets(
          engine.scenario,
          state,
          unit,
          opt.abilityId,
          ranked,
          opt.maxTargets ?? 1,
        ),
      };
    }
    // 2. A damage spell with no `maxTargets` of its own: cast it before summoning, aimed at the unit it is likeliest to finish.
    const volley = avoidSpells
      ? undefined
      : UNCAPPED_DAMAGE_SPELL_IDS.map((id) =>
          abilOpts.find((o) => o.abilityId === id && o.targets.length > 0),
        ).find((o) => o !== undefined);
    if (volley) {
      const target = maxBy(volley.targets, (tid) => finishScore(engine, state, tid, opts))!;
      return { t: 'ability', unit: unit.id, abilityId: volley.abilityId, target };
    }
    // 2. Summon manifestations. A Malevolent Maelstrom detonates on friend and foe alike, so it
    // is summoned only where more enemy points than friendly points stand within 9" (M5s).
    const summon = avoidSpells
      ? undefined
      : abilOpts.find(
          (o) =>
            o.kind === 'summon' &&
            (o.abilityId !== MALEVOLENT_MAELSTROM_SUMMON_ID ||
              (MAELSTROM_SUMMON_ENABLED && maelstromSpotIsHostile(engine, state, unit))),
        );
    if (summon) {
      return {
        t: 'ability',
        unit: unit.id,
        abilityId: summon.abilityId,
      };
    }

    // 3. Further Awakened Wyldwood (set up at the suggested spot)
    if (abilOpts.some((o) => o.abilityId === 'awakened-wyldwood-setup')) {
      return { t: 'ability', unit: unit.id, abilityId: 'awakened-wyldwood-setup' };
    }

    // 3. Place of Power
    const pop = abilOpts.find((o) => o.abilityId === 'place-of-power');
    if (pop) {
      return { t: 'ability', unit: unit.id, abilityId: 'place-of-power' };
    }

    // 3. Spells & Prayers: pick highest-points target that doesn't already have this effect
    for (const opt of abilOpts) {
      if (opt.kind !== 'spell' && opt.kind !== 'prayer') continue;
      if (opt.kind === 'spell' && avoidSpells) continue;
      // Teachings of Tepok only helps a unit on an objective its army holds (I292); Speed of
      // Huanchi only a unit too far off to shoot or charge this turn anyway (I293).
      const useful = opt.targets.filter(
        (tid) =>
          (opt.abilityId !== TEACHINGS_OF_TEPOK_ID ||
            contestsControlledObjective(engine.scenario, state, state.units[tid]!, unit.owner)) &&
          (opt.abilityId !== SPEED_OF_HUANCHI_ID ||
            huanchiHelps(engine.scenario, state, state.units[tid]!)) &&
          // Will of the Slann only once the Slann contests an objective with friends nearby (I615).
          (opt.abilityId !== WILL_OF_THE_SLANN_ID ||
            willOfTheSlannProxies(engine.scenario, state, state.units[tid]!).length > 0),
      );
      if (useful.length === 0) continue;
      const unbuffedTargets = useful.filter(
        (tid) => !(state.effects ?? []).some((e) => e.id === opt.abilityId && e.targetUnit === tid),
      );
      const candidates = unbuffedTargets.length > 0 ? unbuffedTargets : useful;
      if (candidates.length === 0) continue;
      const bestTarget = maxBy(candidates, (tid) => points(engine, state, tid))!;
      return {
        t: 'ability',
        unit: unit.id,
        abilityId: opt.abilityId,
        target: bestTarget,
      };
    }
  }
  return null;
}

function mainAction(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  phase: GameState['phase'],
  opts?: BehaviourOpts,
): Action | null {
  const units = unitsOf(state, player);
  const cp = state.players[player].cp;
  // The 2026 Seraphon warscroll abilities (D1b: Dark Omens, the Stone of Tehemundi, Stegadon
  // Charge, ...), in the hero and charge phases.
  if (isCoreSeraphonArmy(engine.scenario, player) && state.stack.length === 0) {
    const seraphon =
      seraphonUnitsMain(engine, state, player) ?? seraphonTraitsMain(engine, state, player);
    if (seraphon) return seraphon;
  }
  switch (phase) {
    case 'hero': {
      // Lifebloom heals Alarielle for 2D6 whenever she is hurt.
      const lifebloom = ownAbilityAction(engine, state, player, LIFEBLOOM_ID);
      if (lifebloom) return lifebloom;
      const abilityAct = chooseHeroAbilityAction(engine, state, units, opts);
      if (abilityAct) return abilityAct;
      if (cp < SPARE_CP) return null;
      const hurt = units.filter((u) =>
        engine.unitOptions(state, u.id).some((o) => o.t === 'command' && o.command === 'rally'),
      );
      const lost = (u: UnitState): number =>
        u.damage + u.models.filter((m) => !m.alive).length * profileOf(engine.scenario, u).health;
      const best = maxBy(hurt, lost);
      return best && lost(best) >= 2 ? { t: 'command', command: 'rally', unit: best.id } : null;
    }
    case 'movement': {
      const ambush = npcChameleonAction(engine, state, player, opts);
      if (ambush) return ambush;
      const goddess = replacementAction(engine, state, player, phase);
      if (goddess) return goddess;
      const helpers = { ...planHelpers(engine), ...(opts?.stay ? { stay: opts.stay } : {}) };
      const setUp = sylvanethMovementAction(engine, state, player, helpers);
      if (setUp) return setUp;
      // Bounteous Healing: on the most damaged friendly unit in reach (DK16).
      for (const unit of units) {
        const heal = engine
          .unitOptions(state, unit.id)
          .find((o) => o.t === 'ability' && o.abilityId === BOUNTEOUS_HEALING_ID);
        if (!heal || heal.t !== 'ability') continue;
        const hurt = maxBy(
          heal.targets.map((id) => state.units[id]!).filter((u) => u.damage > 0),
          (u) => u.damage,
        );
        if (hurt) {
          return { t: 'ability', unit: unit.id, abilityId: BOUNTEOUS_HEALING_ID, target: hurt.id };
        }
      }
      for (const unit of units) {
        const action = movementAction(engine, state, unit, opts);
        if (action) return action;
      }
      return null;
    }
    case 'shooting':
      for (const unit of units) {
        if (!engine.unitOptions(state, unit.id).some((o) => o.t === 'shoot')) continue;
        const { allocations, value } = bestAllocations(engine, state, unit, 'shoot', opts);
        if (allocations.length === 0) continue;
        const allOutAttack =
          value >= 2 &&
          canAllOutAttack(state, unit) &&
          !commandBlocker(engine.scenario, state, unit.owner, 'allOutAttack', unit);
        return {
          t: 'shoot',
          unit: unit.id,
          allocations,
          ...(allOutAttack ? { allOutAttack } : {}),
        };
      }
      return null;
    case 'charge': {
      const ram = ownAbilityAction(engine, state, player, LIVING_BATTERING_RAM_ID);
      if (ram) return ram;
      // Increase Time Flow: re-roll a failed charge roll, once.
      for (const unit of units) {
        if (
          engine
            .unitOptions(state, unit.id)
            .some((o) => o.t === 'ability' && o.abilityId === TIME_FLOW_REROLL_ID)
        ) {
          return { t: 'ability', unit: unit.id, abilityId: TIME_FLOW_REROLL_ID };
        }
      }
      const reroll = opts?.chargeReroll ? rerollCharge(engine, state, units, opts) : null;
      if (reroll) return reroll;
      // Ravening Hunger: once the Jaws have charged (DK16).
      for (const unit of units) {
        const bite = engine
          .unitOptions(state, unit.id)
          .find((o) => o.t === 'ability' && o.abilityId === RAVENING_HUNGER_ID);
        if (bite && bite.t === 'ability') {
          return {
            t: 'ability',
            unit: unit.id,
            abilityId: RAVENING_HUNGER_ID,
            target: bite.targets[0]!,
          };
        }
      }
      const helpers = {
        ...planHelpers(engine),
        ...(opts?.ambushStrike ? { ambushStrike: true } : {}),
      };
      const guardian = sylvanethChargeAction(engine, state, player, helpers, 'guardian');
      if (guardian) return guardian;
      const pin = opts?.sacrificialPins ? pinCharge(engine, state, player) : null;
      if (pin) return pin;
      for (const unit of units) {
        if (!engine.unitOptions(state, unit.id).some((o) => o.t === 'charge')) continue;
        if (staysOutOfCombat(engine, state, unit)) continue;
        if (opts?.noRoom?.includes(unit.id)) continue;
        const ashBlocked = ashCloudsBlocksEntry(engine.scenario, state, unit);
        const near = ashBlocked
          ? (() => {
              let best: { enemy: UnitState; gap: number } | null = null;
              for (const e of unitsOf(state, opponent(unit.owner))) {
                if (!enemyChargeableOutsideNeutral(engine.scenario, e)) continue;
                if (opts?.deprioritiseTerrain && isFactionTerrainUnit(engine.scenario, e)) continue;
                const gap = unitDistance(engine.scenario, unit, e);
                if (!best || gap < best.gap) best = { enemy: e, gap };
              }
              return best;
            })()
          : nearestEnemy(engine, state, unit, Boolean(opts?.deprioritiseTerrain));
        if (!near) continue;
        // Only with RG12's reach is a bonus to the roll counted, so the older versions play on as they did.
        const bonus = opts?.chargeGap
          ? unitGrants(engine.scenario, state, unit).chargeRollModifier
          : 0;
        if (near.gap - bonus > (opts?.chargeGap ?? CHARGE_GAP)) continue;
        if (opts?.safeHeroes && supportHeroChargeUnsafe(engine.scenario, state, unit, near.enemy)) {
          continue;
        }
        if (seraphonChargeOk(engine.scenario, state, unit, near.enemy) === false) continue;
        return { t: 'charge', unit: unit.id };
      }
      // Lead the Stampede once the charges are in, so it counts every friendly charger (D1h).
      if (isCoreSeraphonArmy(engine.scenario, player) && state.stack.length === 0) {
        const stampede = seraphonStampede(engine, state, player);
        if (stampede) return stampede;
      }
      return sylvanethChargeAction(engine, state, player, helpers, 'ambush');
    }
    case 'end': {
      for (const unit of units) {
        const eruption = engine
          .unitOptions(state, unit.id)
          .find((o) => o.t === 'ability' && o.abilityId === 'eruption-of-fury');
        if (eruption && eruption.t === 'ability') {
          return eruptionAction(engine, state, unit, eruption, opts);
        }
      }
      const awakens = replacementAction(engine, state, player, phase);
      if (awakens) return awakens;
      if (cp < SPARE_CP) return null;
      for (const unit of units) {
        const pt = engine
          .unitOptions(state, unit.id)
          .find((o) => o.t === 'command' && o.command === 'powerThrough');
        if (pt && pt.t === 'command' && pt.targets && pt.targets.length > 0) {
          const shooter = opts?.powerThroughTag
            ? pt.targets.find((id) => isRanged(engine, state.units[id]!))
            : undefined;
          return {
            t: 'command',
            command: 'powerThrough',
            unit: unit.id,
            target: shooter ?? pt.targets[0],
          };
        }
      }
      return null;
    }
    default:
      return null;
  }
}

/**
 * A move for this unit, or null to leave it. A normal move is declared only once a legal
 * placement for it is known, so the NPC never declares a move it then has to cancel.
 */
/** A charge roll at least this likely to succeed is worth a command point to re-roll (RG12). */
const REROLL_CHANCE = 0.4;

/** Forward to Victory for the failed charge likeliest to succeed on a new roll, or null (RG12). */
function rerollCharge(
  engine: Engine,
  state: GameState,
  units: readonly UnitState[],
  opts: BehaviourOpts,
): Action | null {
  let best: { unit: UnitState; chance: number } | null = null;
  for (const unit of units) {
    const offered = engine
      .unitOptions(state, unit.id)
      .some((o) => o.t === 'command' && o.command === 'forwardToVictory');
    if (!offered || opts.noRoom?.includes(unit.id)) continue;
    const near = nearestEnemy(engine, state, unit, Boolean(opts.deprioritiseTerrain));
    if (!near) continue;
    const bonus = unitGrants(engine.scenario, state, unit).chargeRollModifier;
    const chance = twoDiceProb(Math.max(2, Math.ceil(near.gap - 0.5) - bonus));
    if (chance >= REROLL_CHANCE && (!best || chance > best.chance)) best = { unit, chance };
  }
  return best && { t: 'command', command: 'forwardToVictory', unit: best.unit.id };
}

export function movementAction(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  opts?: BehaviourOpts,
): Action | null {
  const options = engine.unitOptions(state, unit.id);
  if (options.some((o) => o.t === 'move' && o.kind === 'retreat')) {
    const weak = bestAllocations(engine, state, unit, 'fight', opts).value < 1;
    const enemies = enemiesInCombat(engine.scenario, state, unit);
    if (!weak || enemies.length === 0 || contesting(engine, unit)) return null;
    const retreat: Action = { t: 'move', unit: unit.id, kind: 'retreat' };
    const declared = engine.apply(state, retreat).state;
    const d = engine.decision(declared);
    return d?.kind === 'place' && placeAction(engine, declared, d, opts) ? retreat : null;
  }
  if (!options.some((o) => o.t === 'move' && o.kind === 'normal')) return null;
  if (sweepKind(engine.scenario, unit)) {
    const declared = engine.apply(state, { t: 'move', unit: unit.id, kind: 'normal' }).state;
    return sweepPlacement(engine, declared, unit.id)
      ? { t: 'move', unit: unit.id, kind: 'normal' }
      : null;
  }
  const goal = destination(engine, state, unit, opts);
  if (!goal) return null;
  const move = profileOf(engine.scenario, unit).move;
  // Run when the goal is beyond a normal move and the unit will not charge this turn.
  if (
    goal.distance > move + 2 &&
    !isRanged(engine, unit) &&
    options.some((o) => o.t === 'move' && o.kind === 'run')
  ) {
    const near = nearestEnemy(engine, state, unit, Boolean(opts?.deprioritiseTerrain));
    if (!near || near.gap > move + (opts?.chargeGap ?? CHARGE_GAP)) {
      if (ashCloudsBlocksEntry(engine.scenario, state, unit)) {
        const probe = engine.apply(state, { t: 'move', unit: unit.id, kind: 'normal' }).state;
        if (!moveTowards(engine, probe, unit.id, goal, goal.distance, opts)) return null;
      }
      return { t: 'move', unit: unit.id, kind: 'run' };
    }
  }
  const declared = engine.apply(state, { t: 'move', unit: unit.id, kind: 'normal' }).state;
  return moveTowards(engine, declared, unit.id, goal, goal.distance, opts)
    ? { t: 'move', unit: unit.id, kind: 'normal' }
    : null;
}
