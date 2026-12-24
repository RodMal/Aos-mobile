/**
 * The 2026 Seraphon warscroll abilities of the owner's Raptadon Hunters list (task D1b), from
 * data/factions/seraphon.json. Battle Damaged (Stegadon, Stegadon Chief) is a passive in
 * `engine/abilities/seraphon.ts`; Scry the Stars in the player's own hero phase is
 * `engine/seraphonActive.ts`. The rest is here, as a core `EngineExtension` (pack id `seraphon`):
 *
 * - Stegadon Charge (17e1-486e-009c-810a), Once Per Turn (Army), Your Charge Phase: 1 more dice
 *   for the unit's charge rolls this turn, to a maximum of 3 (`UnitGrants.chargeExtraDie`).
 * - Lead the Stampede (100f-db21-780d-fc8e), Once Per Turn (Army), Any Charge Phase: a Stegadon
 *   that charged picks a visible enemy within 1"; a D3 for each friendly unit within 1" of it that
 *   charged this turn, each 2+ inflicting that much mortal damage. In the player's own charge
 *   phase it is a main option; in the opponent's, an end-of-phase reaction (I106).
 * - Thunderous Charge (e937-bbba-e679-ab18) and Call of Itzl (237a-edf5-53bb-95ce), Stegadon
 *   Chief, Any Combat Phase: start-of-combat abilities (I114, Core 13.1).
 * - Guardian of the Skies (e648-d2d5-7ddc-40f6), Blessed Tetaxi: -1 to hit for shooting attacks
 *   that target friendly Seraphon units wholly within 12" of it (`auraDefenceModifiers`).
 * - Dark Omens (d8ab-57dd-3d69-a4f0), Your Hero Phase: the target is a dark omen this turn.
 * - The Stone of Tehemundi (7126-aa54-97fd-52bd), a prayer: a dice, or 2D6 against a dark omen or
 *   on a chanting roll of 8+; above the target's Health, 1 model is slain.
 * - Tepok's Will (5f26-11d8-fc9b-d639), Once Per Battle, End of Your Turn: a question at the end
 *   of the player's turn when an enemy dark omen was destroyed this turn; the answer witnesses an
 *   asterism (I278).
 * - Gauntlet of Serpents (717d-6934-a055-1cb2), Bastiladon, a reaction to a declared charge: the
 *   charging player picks Avoid (the charge has no effect) or Brave (the charge is rolled, then
 *   a dice for each point of the unmodified roll, 1 mortal damage on each 4+).
 * - Astral Revelation (dc96-0a4f-b901-f54b), Skink Starseer, a prayer: +1 to wound for combat
 *   attacks that target the enemy unit (a second one on 6+) until the start of the next turn.
 * - Scry the Stars (b8a5-8e24-ad08-d213) in the opponent's hero phase, after they finish (I106).
 *
 * The battle traits (task D1c) and Living Bastions (task D1d) are `seraphonTraits.ts`, whose hooks
 * this extension calls. The NPC's use of them is `src/ai/seraphonUnits.ts` and
 * `src/ai/seraphonTraits.ts`, asked by the baseline. Readings are I266 to I281 in
 * docs/RULES-DECISIONS.md.
 */
import { abilitiesOf, addEffect, registerAbility } from '../../engine/abilities/effects.js';
import { rollAndPushCharge } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal, rollD3 } from '../../engine/ctx.js';
import { inflictMortalDamage, slayOneModel } from '../../engine/damage.js';
import { canCharge } from '../../engine/eligibility.js';
import {
  pushPackChoice,
  registerExtension,
  type EngineExtension,
} from '../../engine/extensions.js';
import {
  enemiesInCombat,
  hasKeyword,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
  combatTargets,
  enemiesOrTerrainWithin,
} from '../../engine/query.js';
import { scryTheStars, scryUsable } from '../../engine/seraphonActive.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type {
  ActiveEffect,
  Decision,
  GameState,
  PackChoiceFrame,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitId,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import { asterismCount, moveOf, SERAPHON_PACK_ID } from './seraphon.js';
import { titanicSlamOptions, TITANIC_SLAM_ID, useTitanicSlam } from './seraphonEnhancements.js';
import { huanchiStartOfPhase } from './seraphonLores.js';
import {
  DEVOUR_ID,
  devourOptions,
  bloodroarAfterAction,
  crimsonFrenzyOptions,
  goldenAlmanacOptions,
  crestOfChotecOptions,
  CREST_OF_CHOTEC_ID,
  useCrestOfChotec,
  askLordOfSpaceAndTime,
  askChosenHunter,
  askStarlightSummons,
  settleTerrawings,
  askDeadlyCohesion,
  answerDeadlyCohesion,
  askSwoopingAssault,
  watchInspireCarnage,
  cometaryAlignment,
  arcaneAureoleOptions,
  ARCANE_AUREOLE_ID,
  useArcaneAureole,
  answerArcaneAureole,
  answerTheHuntBegins,
  askSaurianAmbush,
  answerSaurianAmbush,
  watchReptilianInstincts,
  answerReptilianInstincts,
  answerReptilianRage,
  saurianAmbushOptions,
  SAURIAN_AMBUSH_ID,
  useSaurianAmbush,
  answerCometaryAlignment,
  answerInspireCarnage,
  answerInspireCarnageEnemy,
  answerSwoopingAssault,
  answerStarlightPriests,
  answerStarlightReturn,
  answerChosenHunter,
  answerLordOfSpaceAndTime,
  answerLordHalve,
  GOLDEN_ALMANAC_ID,
  useGoldenAlmanac,
  answerResidualShocks,
  askResidualShocks,
  RESIDUAL_SHOCKS_KEY,
  commanderOptions,
  COMMANDER_OF_THE_SKIES_ID,
  useCommander,
  answerDeadlyCargo,
  askDeadlyCargo,
  DEADLY_CARGO_KEY,
  layBattleEffects,
  useWarspawned,
  warspawnedOptions,
  WARSPAWNED_ID,
  answerBlotToad,
  askBlotToad,
  BLOT_TOAD_KEY,
  scentOfBlotToadOptions,
  SCENT_OF_BLOT_TOAD_ID,
  useScentOfBlotToad,
  noxiousRoarOptions,
  NOXIOUS_ROAR_ID,
  troglodonEndOfTurn,
  useNoxiousRoar,
  CRIMSON_FRENZY_ID,
  ENFORCER_IDS,
  enforcerOptions,
  ENVENOMED_ID,
  SHREDDING_CHARGE_ID,
  CUNNING_SKIRMISHERS_ID,
  CHARGEBREAKERS_ID,
  chargebreakersOptions,
  useChargebreakers,
  FURY_OF_THE_PACK_ID,
  furyOfThePackOptions,
  useFuryOfThePack,
  SCORCHING_SPLASH_ID,
  scorchingSplashAfterAction,
  scorchingSplashOptions,
  sunAcolytesAfterAction,
  useScorchingSplash,
  cunningSkirmishersOptions,
  useCunningSkirmishers,
  invigoratedAfterAction,
  shreddingChargeOptions,
  useShreddingCharge,
  SACRED_EDIFICE_ID,
  sacredEdificeOptions,
  useSacredEdifice,
  SCALED_PROTECTORS_ID,
  venomitesAfterAction,
  scaledProtectorsOptions,
  useScaledProtectors,
  envenomedAfterAction,
  envenomedOptions,
  useDevour,
  useCrimsonFrenzy,
  useEnforcer,
  useEnvenomed,
  useWings,
  WINGS_OF_TEPOK_ID,
  wingsOptions,
  answerMight,
  FOCUSED_REALMSHAPING_ID,
  LEAPING_HORROR_ID,
  leapingHorrorOptions,
  MIGHT_KEY,
  useLeapingHorror,
  realmshapingOptions,
  useRealmshaping,
} from './seraphonWarscrolls.js';
import {
  askAgileSkirmishers,
  askStealthyStalkers,
  formationsOnChoice,
} from './seraphonFormations.js';
import {
  asterismOptions,
  initTraits,
  traitsAfterAction,
  traitsEndOfPhase,
  traitsOnChoice,
  traitsStartOfCombat,
  traitsStartOfRound,
  traitsStartOfTurn,
  traitsUnitOptions,
  traitsUseAbility,
  unwitnessed,
  witness,
} from './seraphonTraits.js';
import { SCRY_THE_STARS_ID } from '../../engine/abilities/seraphon.js';
import { clampFury } from '../core/fury.js';

export const STEGADON_CHARGE_ID = '17e1-486e-009c-810a';
export const LEAD_THE_STAMPEDE_ID = '100f-db21-780d-fc8e';
export const CALL_OF_ITZL_ID = '237a-edf5-53bb-95ce';
export const THUNDEROUS_CHARGE_ID = 'e937-bbba-e679-ab18';
export const GUARDIAN_OF_THE_SKIES_ID = 'e648-d2d5-7ddc-40f6';
export const DARK_OMENS_ID = 'd8ab-57dd-3d69-a4f0';
export const STONE_OF_TEHEMUNDI_ID = '7126-aa54-97fd-52bd';
export const TEPOKS_WILL_ID = '5f26-11d8-fc9b-d639';
export const GAUNTLET_OF_SERPENTS_ID = '717d-6934-a055-1cb2';
export const ASTRAL_REVELATION_ID = 'dc96-0a4f-b901-f54b';
/** Thunderous Charge's Strike-last on a Monster target, for the rest of the turn. */
export const THUNDEROUS_STRIKE_LAST_ID = 'e937-bbba-e679-ab18:strike-last';
/** The question Gauntlet of Serpents puts to the charging player. */
export const GAUNTLET_KEY = 'gauntletOfSerpents';
/** The question of Tepok's Will at the end of the player's turn. */
export const TEPOKS_WILL_KEY = 'tepoksWill';
export const GUIDED_BY_THE_STARS_KEY = 'guidedByTheStars';
export const GUIDED_BY_THE_STARS_ID = '52b7-c6ec-1f31-ff0b';
const GUIDED_BY_THE_STARS_ASTERISMS = 4;
const GUIDED_BY_THE_STARS_MAX = 3;

const GUARDIAN_RANGE = 12;
const DARK_OMENS_RANGE = 12;
const GAUNTLET_RANGE = 12;
const STAMPEDE_RANGE = 1;

// ─── Shared helpers ────────────────────────────────────────────────────────────

const carries = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

const usable = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' && !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

const armyUsedTurn = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(id);

const armyUsedBattle = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerBattle ?? []).includes(id);

function markArmyTurn(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
}

function markArmyBattle(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), id];
}

const usedByUnit = (unit: UnitState, id: string): boolean =>
  (unit.abilitiesUsed ?? []).includes(id);

function markUnit(unit: UnitState, id: string): void {
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), id];
}

/** Visible enemy units within `range` of `unit` (faction terrain left out). */
const visibleEnemies = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
): UnitState[] =>
  unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      usableTarget(scenario, e) &&
      unitsWithin(scenario, unit, e, range) &&
      isUnitVisible(scenario, state, unit, e),
  );

const usableTarget = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' && !isFactionTerrainUnit(scenario, unit);

function yourPhase(state: GameState, unit: UnitState, decision: Decision, phase: string): boolean {
  return (
    decision.kind === 'main' &&
    decision.phase === phase &&
    state.active === unit.owner &&
    state.stack.length === 0 &&
    unit.status === 'battlefield'
  );
}

function activated(id: string, name: string, targets: UnitState[] | UnitId[]): UnitOption {
  return {
    t: 'ability',
    abilityId: id,
    name,
    kind: 'activated',
    targets: targets.map((t) => (typeof t === 'string' ? t : t.id)),
  };
}

function reaction(id: string, name: string, unit: UnitState, targets: UnitState[]): ReactionOption {
  return {
    ability: 'pack',
    abilityId: id,
    name,
    unit: unit.id,
    cost: 0,
    targets: targets.map((t) => t.id),
  };
}

function pickTarget(
  candidates: readonly UnitState[],
  target: UnitId | undefined,
  what: string,
): UnitState {
  const picked = candidates.find((u) => u.id === target);
  if (!picked) illegal(`${what}: pick one of the legal targets.`);
  return picked;
}

const note = (ctx: Ctx, text: string): void => {
  ctx.events.push({ t: 'note', text });
};

// ─── Stegadon Charge ──────────────────────────────────────────────────────────

const stegadonChargeEffect = (unit: UnitState): ActiveEffect => ({
  id: STEGADON_CHARGE_ID,
  name: 'Stegadon Charge',
  sourceUnit: unit.id,
  targetUnit: unit.id,
  owner: unit.owner,
  expires: 'turn',
});

/**
 * Whether the unit can charge, or could with Stegadon Charge's third dice: an enemy 13" to 18"
 * away is out of reach of 2 dice but not of 3 (I267).
 */
function canChargeWithThreeDice(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (canCharge(scenario, state, unit)) return true;
  const probe: GameState = {
    ...state,
    effects: [...(state.effects ?? []), stegadonChargeEffect(unit)],
  };
  return canCharge(scenario, probe, unit);
}

function stegadonChargeOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    !yourPhase(state, unit, decision, 'charge') ||
    !carries(scenario, unit, STEGADON_CHARGE_ID) ||
    armyUsedTurn(state, unit.owner, STEGADON_CHARGE_ID) ||
    !canChargeWithThreeDice(scenario, state, unit)
  ) {
    return [];
  }
  return [activated(STEGADON_CHARGE_ID, 'Stegadon Charge (3 charge dice)', [])];
}

function useStegadonCharge(ctx: Ctx, unit: UnitState): void {
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (stegadonChargeOptions(ctx.scenario, ctx.s, unit, decision).length === 0) {
    illegal('Stegadon Charge cannot be used now.');
  }
  markArmyTurn(ctx.s, unit.owner, STEGADON_CHARGE_ID);
  addEffect(ctx.s, stegadonChargeEffect(unit));
  note(ctx, `Stegadon Charge: ${unit.name} rolls 3 dice for its charge rolls this turn.`);
}

registerAbility({
  id: STEGADON_CHARGE_ID,
  name: 'Stegadon Charge',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ chargeExtraDie: 'Stegadon Charge' }),
});

// ─── Lead the Stampede ────────────────────────────────────────────────────────

/** Lead the Stampede's targets: visible enemy units within 1" of a unit that charged this turn. */
export function stampedeTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (
    !usable(scenario, unit) ||
    !carries(scenario, unit, LEAD_THE_STAMPEDE_ID) ||
    armyUsedTurn(state, unit.owner, LEAD_THE_STAMPEDE_ID) ||
    !unit.charged
  ) {
    return [];
  }
  return visibleEnemies(scenario, state, unit, STAMPEDE_RANGE);
}

/** The friendly units within 1" of `target` that charged this turn (one D3 each). */
export function stampedeChargers(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  target: UnitState,
): UnitState[] {
  return unitsOf(state, player).filter(
    (u) => usable(scenario, u) && u.charged && unitsWithin(scenario, u, target, STAMPEDE_RANGE),
  );
}

function useStampede(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const target = pickTarget(
    stampedeTargets(ctx.scenario, ctx.s, unit),
    targetId,
    'Lead the Stampede',
  );
  markArmyTurn(ctx.s, unit.owner, LEAD_THE_STAMPEDE_ID);
  const chargers = stampedeChargers(ctx.scenario, ctx.s, unit.owner, target);
  const dice = chargers.map(() => rollD3(ctx, unit.owner));
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Lead the Stampede', dice });
  const damage = dice.filter((d) => d >= 2).reduce((a, b) => a + b, 0);
  note(
    ctx,
    `Lead the Stampede: ${chargers.length} friendly unit(s) that charged are within 1" of ${target.name}; ` +
      `${damage} mortal damage.`,
  );
  if (damage > 0) inflictMortalDamage(ctx, target, damage, 'Lead the Stampede');
}

registerAbility({
  id: LEAD_THE_STAMPEDE_ID,
  name: 'Lead the Stampede',
  kind: 'activated',
  bsdata: true,
});

// ─── Thunderous Charge and Call of Itzl (Stegadon Chief) ──────────────────────

function thunderousOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    !usable(scenario, unit) ||
    !carries(scenario, unit, THUNDEROUS_CHARGE_ID) ||
    armyUsedTurn(state, unit.owner, THUNDEROUS_CHARGE_ID) ||
    !unit.charged
  ) {
    return [];
  }
  const targets = enemiesOrTerrainWithin(scenario, state, unit, 1).filter((e) =>
    isUnitVisible(scenario, state, unit, e),
  );
  return targets.length === 0
    ? []
    : [reaction(THUNDEROUS_CHARGE_ID, 'Thunderous Charge', unit, targets)];
}

function useThunderous(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const options = thunderousOptions(ctx.scenario, ctx.s, unit);
  const candidates = (options[0]?.targets ?? []).map((id) => ctx.s.units[id]!);
  const target = pickTarget(candidates, targetId, 'Thunderous Charge');
  markArmyTurn(ctx.s, unit.owner, THUNDEROUS_CHARGE_ID);
  const roll = rollD3(ctx, unit.owner, 'Thunderous Charge');
  if (roll < 2) {
    note(ctx, `Thunderous Charge: ${roll}, no effect.`);
    return;
  }
  const monster = hasKeyword(ctx.scenario, target, 'MONSTER');
  if (monster) {
    addEffect(ctx.s, {
      id: THUNDEROUS_STRIKE_LAST_ID,
      name: 'Thunderous Charge (Strike-last)',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'turn',
    });
  }
  note(
    ctx,
    `Thunderous Charge: ${roll} mortal damage to ${target.name}` +
      (monster ? ', which has Strike-last for the rest of the turn.' : '.'),
  );
  inflictMortalDamage(ctx, target, roll, 'Thunderous Charge');
}

registerAbility({
  id: THUNDEROUS_CHARGE_ID,
  name: 'Thunderous Charge',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: THUNDEROUS_STRIKE_LAST_ID,
  name: 'Thunderous Charge (Strike-last)',
  kind: 'activated',
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});

function callOfItzlOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    !usable(scenario, unit) ||
    !carries(scenario, unit, CALL_OF_ITZL_ID) ||
    armyUsedBattle(state, unit.owner, CALL_OF_ITZL_ID)
  ) {
    return [];
  }
  const targets = combatTargets(scenario, state, unit);
  return targets.length === 0 ? [] : [reaction(CALL_OF_ITZL_ID, 'Call of Itzl', unit, targets)];
}

function useCallOfItzl(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const candidates = callOfItzlOptions(ctx.scenario, ctx.s, unit).flatMap((o) =>
    (o.targets ?? []).map((id) => ctx.s.units[id]!),
  );
  const target = pickTarget(candidates, targetId, 'Call of Itzl');
  markArmyBattle(ctx.s, unit.owner, CALL_OF_ITZL_ID);
  addEffect(ctx.s, {
    id: CALL_OF_ITZL_ID,
    name: 'Call of Itzl',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'phase',
  });
  note(
    ctx,
    `Call of Itzl: +1 to hit this phase for Companion weapons of friendly Skink Monsters attacking ${target.name}.`,
  );
}

registerAbility({
  id: CALL_OF_ITZL_ID,
  name: 'Call of Itzl',
  kind: 'activated',
  bsdata: true,
  // The ability names Companion weapons, so the Companion rule does not cancel it (I268).
  effectModifiers: (eff, sit, scenario) =>
    sit.target.id === eff.targetUnit &&
    sit.attacker.owner === eff.owner &&
    sit.weapon.abilities.some((a) => a.t === 'companion') &&
    hasKeyword(scenario, sit.attacker, 'SKINK') &&
    hasKeyword(scenario, sit.attacker, 'MONSTER')
      ? [{ stat: 'hit', value: 1, source: 'Call of Itzl', appliesToCompanion: true }]
      : [],
});

// ─── Blessed Tetaxi ───────────────────────────────────────────────────────────

registerAbility({
  id: GUARDIAN_OF_THE_SKIES_ID,
  name: 'Guardian of the Skies',
  kind: 'passive',
  bsdata: true,
  // Tetaxi itself is one of the friendly units wholly within 12" of it (I269).
  auraDefenceModifiers: (source, sit, scenario) =>
    sit.mode === 'shoot' &&
    sit.target.owner === source.owner &&
    hasKeyword(scenario, sit.target, 'SERAPHON') &&
    (sit.target.id === source.id || unitWhollyWithin(scenario, source, sit.target, GUARDIAN_RANGE))
      ? [{ stat: 'hit', value: -1, source: 'Guardian of the Skies' }]
      : [],
});

/** Whether `target` is a dark omen of `player` (Dark Omens, this turn). */
export function isDarkOmen(state: GameState, player: PlayerId, target: UnitState): boolean {
  return (state.effects ?? []).some(
    (e) => e.id === DARK_OMENS_ID && e.owner === player && e.targetUnit === target.id,
  );
}

function darkOmensOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (
    !yourPhase(state, unit, decision, 'hero') ||
    !carries(scenario, unit, DARK_OMENS_ID) ||
    usedByUnit(unit, DARK_OMENS_ID)
  ) {
    return [];
  }
  const targets = visibleEnemies(scenario, state, unit, DARK_OMENS_RANGE).filter(
    (e) => !isDarkOmen(state, unit.owner, e),
  );
  return targets.length === 0 ? [] : [activated(DARK_OMENS_ID, 'Dark Omens', targets)];
}

function useDarkOmens(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const candidates = darkOmensOptions(ctx.scenario, ctx.s, unit, decision).flatMap((o) =>
    o.t === 'ability' ? o.targets.map((id) => ctx.s.units[id]!) : [],
  );
  const target = pickTarget(candidates, targetId, 'Dark Omens');
  markUnit(unit, DARK_OMENS_ID);
  addEffect(ctx.s, {
    id: DARK_OMENS_ID,
    name: 'Dark omen',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Dark Omens: ${target.name} is a dark omen for the rest of the turn.`);
}

registerAbility({ id: DARK_OMENS_ID, name: 'Dark Omens', kind: 'activated', bsdata: true });

registerAbility({
  id: STONE_OF_TEHEMUNDI_ID,
  name: 'The Stone of Tehemundi',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  target: { side: 'enemy', range: 18 },
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target || target.status !== 'battlefield') return;
    // "The chanting roll was 8+": the roll with the ritual points spent on it (I270).
    const two = isDarkOmen(ctx.s, unit.owner, target) || (roll ?? 0) >= 8;
    const dice = d6s(ctx, two ? 2 : 1);
    const health = profileOf(ctx.scenario, target).health;
    ctx.events.push({
      t: 'roll',
      player: unit.owner,
      label: `The Stone of Tehemundi (above ${health})`,
      dice,
    });
    const total = dice.reduce((a, b) => a + b, 0);
    if (total <= health) {
      note(
        ctx,
        `The Stone of Tehemundi: ${total}, not above ${target.name}'s Health of ${health}.`,
      );
      return;
    }
    note(
      ctx,
      `The Stone of Tehemundi: ${total}, above ${health}: 1 model in ${target.name} is slain.`,
    );
    slayOneModel(ctx, target, 'The Stone of Tehemundi');
  },
});

/**
 * Tepok's Will, Once Per Battle, End of Your Turn: whether it can be used by `unit` now (an enemy
 * dark omen of its player was destroyed this turn). It is asked as a question at the end of the
 * player's turn while an asterism is left to witness (`askTepoksWill`, I278).
 */
export function tepoksWillReady(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (!usable(scenario, unit) || !carries(scenario, unit, TEPOKS_WILL_ID)) return false;
  if (armyUsedBattle(state, unit.owner, TEPOKS_WILL_ID) || usedByUnit(unit, TEPOKS_WILL_ID)) {
    return false;
  }
  // Dark omens last for the turn, so one on a destroyed enemy was destroyed this turn.
  return (state.effects ?? []).some(
    (e) =>
      e.id === DARK_OMENS_ID &&
      e.owner === unit.owner &&
      state.units[e.targetUnit]?.status === 'destroyed',
  );
}

/** The question of Tepok's Will at the end of `player`'s turn (min 0: it can be passed). */
function askTepoksWill(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (s.active !== player || unwitnessed(s, player).length === 0) return;
  const unit = unitsOf(s, player).find((u) => tepoksWillReady(scenario, s, u));
  if (!unit) return;
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    key: TEPOKS_WILL_KEY,
    player,
    title: "Tepok's Will",
    prompt: `An enemy dark omen was destroyed this turn: ${unit.name} can pick 1 asterism to witness (once per battle).`,
    options: asterismOptions(s, player),
    min: 0,
    max: 1,
    defaults: [unwitnessed(s, player)[0]!],
    data: { unit: unit.id },
  });
}

function answerTepoksWill(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const unit = ctx.s.units[String(frame.data?.unit ?? '')];
  if (!ids[0] || !unit || !tepoksWillReady(ctx.scenario, ctx.s, unit)) return;
  markArmyBattle(ctx.s, unit.owner, TEPOKS_WILL_ID);
  markUnit(unit, TEPOKS_WILL_ID);
  witness(ctx, unit.owner, ids[0], "Tepok's Will");
}

registerAbility({ id: TEPOKS_WILL_ID, name: "Tepok's Will", kind: 'activated', bsdata: true });

// ─── Heroic trait: Calm and Collected ──────────────────────────────────────────

export const CALM_AND_COLLECTED_ID = 'c80c-5bca-cd5b-a7e7';
const CALM_KEY = 'calmAndCollected';
const CALM_MOST = 3;

/**
 * Calm and Collected at the end of `player`'s turn, once per battle: lower both players' fury
 * levels by the same amount, up to 3, each to a minimum of 0 (I854). Asked only while either
 * fury level is above 0; the computer passes.
 */
export function askCalmAndCollected(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (s.active !== player || armyUsedBattle(s, player, CALM_AND_COLLECTED_ID)) return;
  const unit = unitsOf(s, player).find(
    (u) => usable(scenario, u) && carries(scenario, u, CALM_AND_COLLECTED_ID),
  );
  if (!unit) return;
  const mine = s.players[player].furyLevel ?? 0;
  const theirs = s.players[opponent(player)].furyLevel ?? 0;
  const most = Math.min(CALM_MOST, Math.max(mine, theirs));
  if (most < 1) return;
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    key: CALM_KEY,
    player,
    title: 'Calm and Collected',
    prompt: `${unit.name}: lower both fury levels (yours ${mine}, your opponent's ${theirs}) by the same amount, to a minimum of 0 (once per battle)?`,
    options: Array.from({ length: most }, (_, i) => ({ id: String(i + 1), label: `By ${i + 1}` })),
    min: 0,
    max: 1,
    defaults: [],
    data: { unit: unit.id },
  });
}

export function answerCalmAndCollected(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { s } = ctx;
  const n = Math.min(Number(ids[0] ?? 0), CALM_MOST);
  const unit = s.units[String(frame.data?.unit ?? '')];
  if (!Number.isInteger(n) || n < 1 || !unit) return;
  if (armyUsedBattle(s, unit.owner, CALM_AND_COLLECTED_ID)) return;
  markArmyBattle(s, unit.owner, CALM_AND_COLLECTED_ID);
  for (const p of [unit.owner, opponent(unit.owner)]) {
    s.players[p].furyLevel = clampFury((s.players[p].furyLevel ?? 0) - n);
  }
  ctx.events.push({
    t: 'note',
    text: `${unit.name}: Calm and Collected lowers both fury levels by ${n} (now ${s.players[unit.owner].furyLevel} and ${s.players[opponent(unit.owner)].furyLevel}).`,
  });
}

registerAbility({
  id: CALM_AND_COLLECTED_ID,
  name: 'Calm and Collected',
  kind: 'activated',
  bsdata: true,
});

// ─── Guided by the Stars (Slann Starmaster) ────────────────────────────────────

/** The units Guided by the Stars could move: friendly Seraphon units not in combat. */
export function guidedByTheStarsTargets(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] {
  return unitsOf(state, player).filter(
    (u) =>
      usable(scenario, u) &&
      hasKeyword(scenario, u, 'SERAPHON') &&
      moveOf(scenario, state, u) > 0 &&
      enemiesInCombat(scenario, state, u).length === 0,
  );
}

/** The Slann that can use Guided by the Stars now, if any. */
function guidedByTheStarsSlann(scenario: Scenario, state: GameState, player: PlayerId) {
  if (armyUsedBattle(state, player, GUIDED_BY_THE_STARS_ID)) return undefined;
  if (asterismCount(scenario, state, player) < GUIDED_BY_THE_STARS_ASTERISMS) return undefined;
  return unitsOf(state, player).find(
    (u) => usable(scenario, u) && carries(scenario, u, GUIDED_BY_THE_STARS_ID),
  );
}

/**
 * Guided by the Stars, at the start of the battle round: pick up to 3 units for a Normal Move
 * (min 0, so it can be kept for a later round). The computer keeps it (I616).
 */
function askGuidedByTheStars(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  const slann = guidedByTheStarsSlann(scenario, s, player);
  if (!slann) return;
  const targets = guidedByTheStarsTargets(scenario, s, player);
  if (targets.length === 0) return;
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    key: GUIDED_BY_THE_STARS_KEY,
    player,
    title: 'Guided by the Stars',
    prompt: `${slann.name} can use Guided by the Stars (once per battle): pick up to 3 Seraphon units that are not in combat. Each can make a Normal Move as if it were your movement phase.`,
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: Math.min(GUIDED_BY_THE_STARS_MAX, targets.length),
    units: true,
    defaults: [],
    data: { unit: slann.id },
  });
}

function answerGuidedByTheStars(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { s, scenario } = ctx;
  if (ids.length === 0) return;
  const slann = guidedByTheStarsSlann(scenario, s, frame.player);
  if (!slann) return;
  const allowed = new Set(guidedByTheStarsTargets(scenario, s, frame.player).map((u) => u.id));
  const picked = ids.filter((id) => allowed.has(id)).slice(0, GUIDED_BY_THE_STARS_MAX);
  if (picked.length === 0) return;
  markArmyBattle(s, frame.player, GUIDED_BY_THE_STARS_ID);
  ctx.events.push({
    t: 'note',
    text: `Guided by the Stars: ${picked.map((id) => s.units[id]!.name).join(', ')} can make a Normal Move.`,
  });
  // The first picked unit moves first: its frame goes on top.
  for (const id of [...picked].reverse()) {
    s.stack.push({
      t: 'place',
      unit: id,
      reason: 'normal',
      allowance: moveOf(scenario, s, s.units[id]!),
      dice: [],
      extraMove: true,
    });
  }
}

registerAbility({
  id: GUIDED_BY_THE_STARS_ID,
  name: 'Guided by the Stars',
  kind: 'activated',
  bsdata: true,
});

// ─── Gauntlet of Serpents (Bastiladon with Ark of Sotek) ──────────────────────

function gauntletOptions(
  scenario: Scenario,
  state: GameState,
  charger: UnitState,
): ReactionOption[] {
  const player = opponent(charger.owner);
  if (armyUsedTurn(state, player, GAUNTLET_OF_SERPENTS_ID)) return [];
  return unitsOf(state, player)
    .filter(
      (u) =>
        usable(scenario, u) &&
        carries(scenario, u, GAUNTLET_OF_SERPENTS_ID) &&
        unitsWithin(scenario, u, charger, GAUNTLET_RANGE) &&
        isUnitVisible(scenario, state, u, charger),
    )
    .map((u) =>
      reaction(GAUNTLET_OF_SERPENTS_ID, `Gauntlet of Serpents (against ${charger.name})`, u, [
        charger,
      ]),
    );
}

/** The charging unit of the declared charge waiting for its roll, if any. */
function waitingCharger(state: GameState): UnitState | undefined {
  const frame = [...state.stack].reverse().find((f) => f.t === 'chargeRoll');
  return frame?.t === 'chargeRoll' ? state.units[frame.unit] : undefined;
}

function useGauntlet(ctx: Ctx, unit: UnitState): void {
  const charger = waitingCharger(ctx.s);
  if (!charger || !gauntletOptions(ctx.scenario, ctx.s, charger).some((o) => o.unit === unit.id)) {
    illegal('Gauntlet of Serpents cannot be used now.');
  }
  markArmyTurn(ctx.s, unit.owner, GAUNTLET_OF_SERPENTS_ID);
  const left =
    profileOf(ctx.scenario, charger).health * charger.models.filter((m) => m.alive).length -
    charger.damage;
  pushPackChoice(ctx, {
    packId: SERAPHON_PACK_ID,
    key: GAUNTLET_KEY,
    player: charger.owner,
    title: 'Gauntlet of Serpents',
    prompt: `${unit.name} answers ${charger.name}'s charge. Pick 1 effect.`,
    options: [
      {
        id: 'avoid',
        label: 'Avoid the Serpents',
        detail: `The charge has no effect: ${charger.name} does not charge this phase.`,
      },
      {
        id: 'brave',
        label: 'Brave the Serpents',
        detail: `Roll the charge; then a dice for each point of the unmodified roll, 1 mortal damage to ${charger.name} on each 4+.`,
      },
    ],
    min: 1,
    max: 1,
    // The NPC braves the serpents while the charger can take a 2D6 roll's worth (I271).
    defaults: [left > 6 ? 'brave' : 'avoid'],
    data: { charger: charger.id, unit: unit.id },
  });
}

function answerGauntlet(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): void {
  const { s } = ctx;
  const top = s.stack[s.stack.length - 1];
  const charger = s.units[String(frame.data?.charger ?? '')];
  if (top?.t !== 'chargeRoll' || !charger || top.unit !== charger.id) return;
  s.stack.pop();
  if (ids[0] === 'avoid') {
    // No charge roll is made, so there is none to re-roll (Forward to Victory) either.
    charger.chargeRerolled = true;
    note(
      ctx,
      `Gauntlet of Serpents: ${charger.name} avoids the serpents; its charge has no effect.`,
    );
    return;
  }
  const roll = rollAndPushCharge(ctx, charger);
  const dice = d6s(ctx, roll);
  ctx.events.push({
    t: 'roll',
    player: frame.player === 0 ? 1 : 0,
    label: 'Gauntlet of Serpents',
    dice,
  });
  const hits = dice.filter((d) => d >= 4).length;
  note(ctx, `Gauntlet of Serpents: ${charger.name} braves the serpents; ${hits} mortal damage.`);
  if (hits > 0) inflictMortalDamage(ctx, charger, hits, 'Gauntlet of Serpents');
}

registerAbility({
  id: GAUNTLET_OF_SERPENTS_ID,
  name: 'Gauntlet of Serpents',
  kind: 'activated',
  bsdata: true,
});

// ─── Astral Revelation (Skink Starseer) ───────────────────────────────────────

registerAbility({
  id: ASTRAL_REVELATION_ID,
  name: 'Astral Revelation',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  highChantThreshold: 6,
  highChantSecondTarget: true,
  target: { side: 'enemy', range: 12 },
  resolve: ({ ctx, unit, target, secondTarget, roll }) => {
    if (!target) return;
    const picked = [target];
    if ((roll ?? 0) >= 6 && secondTarget && secondTarget.id !== target.id)
      picked.push(secondTarget);
    for (const t of picked) {
      addEffect(ctx.s, {
        id: ASTRAL_REVELATION_ID,
        name: 'Astral Revelation',
        sourceUnit: unit.id,
        targetUnit: t.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
    }
    note(
      ctx,
      `Astral Revelation: +1 to wound for combat attacks that target ${picked.map((t) => t.name).join(' and ')} until the start of your next turn.`,
    );
  },
  // A positive wound modifier: Companion weapons ignore it (Companion, Core rules; I272).
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.target.id === eff.targetUnit && sit.attacker.owner === eff.owner
      ? [{ stat: 'wound', value: 1, source: 'Astral Revelation' }]
      : [],
});

// ─── Scry the Stars in the opponent's hero phase ──────────────────────────────

function scryReaction(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.phase !== 'hero' || state.active === player) return [];
  return unitsOf(state, player)
    .filter((u) => scryUsable(scenario, state, u))
    .map((u) => reaction(SCRY_THE_STARS_ID, 'Scry the Stars', u, []));
}

// ─── The extension ────────────────────────────────────────────────────────────

export const SERAPHON_EXTENSION: EngineExtension = {
  packId: SERAPHON_PACK_ID,
  factions: ['seraphon'],
  initArmy() {
    return initTraits();
  },
  startOfRound(ctx, player) {
    layBattleEffects(ctx, player);
    traitsStartOfRound(ctx, player);
    askGuidedByTheStars(ctx, player);
    askBlotToad(ctx, player);
    askChosenHunter(ctx, player);
    cometaryAlignment(ctx, player);
  },
  startOfPhase(ctx, player) {
    askSaurianAmbush(ctx, player);
    askStealthyStalkers(ctx, player);
    huanchiStartOfPhase(ctx, player);
  },
  startOfTurn(ctx, player) {
    traitsStartOfTurn(ctx, player);
  },
  afterAction(ctx, player) {
    traitsAfterAction(ctx, player);
    settleTerrawings(ctx, player);
    envenomedAfterAction(ctx, player);
    venomitesAfterAction(ctx, player);
    invigoratedAfterAction(ctx, player);
    scorchingSplashAfterAction(ctx, player);
    sunAcolytesAfterAction(ctx, player);
    bloodroarAfterAction(ctx, player);
  },
  afterActionChoices(ctx, player) {
    askDeadlyCargo(ctx, player);
    askResidualShocks(ctx, player);
    askDeadlyCohesion(ctx, player);
    watchInspireCarnage(ctx, player);
    watchReptilianInstincts(ctx, player);
  },
  turnEndChoices(ctx, player) {
    askAgileSkirmishers(ctx, player);
    askTepoksWill(ctx, player);
    troglodonEndOfTurn(ctx, player);
    askLordOfSpaceAndTime(ctx, player);
    askStarlightSummons(ctx, player);
    askSwoopingAssault(ctx, player);
    askCalmAndCollected(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    const out = [
      ...stegadonChargeOptions(scenario, state, unit, decision),
      ...darkOmensOptions(scenario, state, unit, decision),
      ...traitsUnitOptions(scenario, state, unit, decision),
      ...wingsOptions(scenario, state, unit, decision),
      ...realmshapingOptions(scenario, state, unit, decision),
      ...scentOfBlotToadOptions(scenario, state, unit, decision),
      ...commanderOptions(scenario, state, unit, decision),
      ...goldenAlmanacOptions(scenario, state, unit, decision),
      ...crestOfChotecOptions(scenario, state, unit, decision),
      ...saurianAmbushOptions(scenario, state, unit, decision),
      ...envenomedOptions(scenario, state, unit, decision),
      ...scaledProtectorsOptions(scenario, state, unit, decision),
      ...shreddingChargeOptions(scenario, state, unit, decision),
      ...scorchingSplashOptions(scenario, state, unit, decision),
    ];
    if (yourPhase(state, unit, decision, 'charge')) {
      const targets = stampedeTargets(scenario, state, unit);
      if (targets.length > 0)
        out.push(activated(LEAD_THE_STAMPEDE_ID, 'Lead the Stampede', targets));
    }
    return out;
  },
  startOfCombatOptions(scenario, state, player) {
    return unitsOf(state, player)
      .flatMap((u) => [
        ...thunderousOptions(scenario, state, u),
        ...callOfItzlOptions(scenario, state, u),
        ...titanicSlamOptions(scenario, state, u),
        ...enforcerOptions(scenario, state, u),
        ...devourOptions(scenario, state, u),
        ...crimsonFrenzyOptions(scenario, state, u),
        ...noxiousRoarOptions(scenario, state, u),
        ...arcaneAureoleOptions(scenario, state, u),
        ...warspawnedOptions(scenario, state, u),
        ...cunningSkirmishersOptions(scenario, state, u),
        ...furyOfThePackOptions(scenario, state, u),
        ...leapingHorrorOptions(scenario, state, u),
        ...sacredEdificeOptions(scenario, state, u),
      ])
      .concat(traitsStartOfCombat(scenario, state, player));
  },
  endOfPhaseOptions(scenario, state, player) {
    if (state.phase === 'hero') {
      return [
        ...scryReaction(scenario, state, player),
        ...traitsEndOfPhase(scenario, state, player),
      ];
    }
    if (state.phase !== 'charge' || state.active === player) return [];
    return unitsOf(state, player)
      .flatMap((u) => {
        const targets = stampedeTargets(scenario, state, u);
        return targets.length === 0
          ? []
          : [reaction(LEAD_THE_STAMPEDE_ID, 'Lead the Stampede', u, targets)];
      })
      .concat(chargebreakersOptions(scenario, state, player));
  },
  enemyChargeOptions(scenario, state, charger) {
    return gauntletOptions(scenario, state, charger);
  },
  useAbility(ctx, action) {
    if (traitsUseAbility(ctx, action)) return true;
    const unit = ctx.s.units[action.unit];
    if (!unit) return false;
    switch (action.abilityId) {
      case STEGADON_CHARGE_ID:
        useStegadonCharge(ctx, unit);
        return true;
      case LEAD_THE_STAMPEDE_ID:
        useStampede(ctx, unit, action.target);
        return true;
      case THUNDEROUS_CHARGE_ID:
        useThunderous(ctx, unit, action.target);
        return true;
      case CALL_OF_ITZL_ID:
        useCallOfItzl(ctx, unit, action.target);
        return true;
      case TITANIC_SLAM_ID:
        useTitanicSlam(ctx, unit, action.target);
        return true;
      case ENFORCER_IDS[0]:
      case ENFORCER_IDS[1]:
        useEnforcer(ctx, unit);
        return true;
      case DEVOUR_ID:
        useDevour(ctx, unit, action.target);
        return true;
      case CRIMSON_FRENZY_ID:
        useCrimsonFrenzy(ctx, unit);
        return true;
      case GOLDEN_ALMANAC_ID:
        useGoldenAlmanac(ctx, unit, action.target);
        return true;
      case CREST_OF_CHOTEC_ID:
        useCrestOfChotec(ctx, unit, action.point);
        return true;
      case COMMANDER_OF_THE_SKIES_ID:
        useCommander(ctx, unit, action.target);
        return true;
      case SCENT_OF_BLOT_TOAD_ID:
        useScentOfBlotToad(ctx, unit, action.target);
        return true;
      case WARSPAWNED_ID:
        useWarspawned(ctx, unit);
        return true;
      case SAURIAN_AMBUSH_ID:
        useSaurianAmbush(ctx, unit);
        return true;
      case ARCANE_AUREOLE_ID:
        useArcaneAureole(ctx, unit, action.target);
        return true;
      case NOXIOUS_ROAR_ID:
        useNoxiousRoar(ctx, unit, action.target);
        return true;
      case WINGS_OF_TEPOK_ID:
        useWings(ctx, unit, action.target);
        return true;
      case FOCUSED_REALMSHAPING_ID:
        useRealmshaping(ctx, unit, action.choice);
        return true;
      case LEAPING_HORROR_ID:
        useLeapingHorror(ctx, unit, action.target);
        return true;
      case FURY_OF_THE_PACK_ID:
        useFuryOfThePack(ctx, unit, action.target);
        return true;
      case CHARGEBREAKERS_ID:
        useChargebreakers(ctx, unit);
        return true;
      case SCORCHING_SPLASH_ID:
        useScorchingSplash(ctx, unit, action.target);
        return true;
      case CUNNING_SKIRMISHERS_ID:
        useCunningSkirmishers(ctx, unit, action.target);
        return true;
      case SHREDDING_CHARGE_ID:
        useShreddingCharge(ctx, unit, action.target);
        return true;
      case ENVENOMED_ID:
        useEnvenomed(ctx, unit, action.target);
        return true;
      case SCALED_PROTECTORS_ID:
        useScaledProtectors(ctx, unit);
        return true;
      case SACRED_EDIFICE_ID:
        useSacredEdifice(ctx, unit);
        return true;
      case DARK_OMENS_ID:
        useDarkOmens(ctx, unit, action.target);
        return true;
      case GAUNTLET_OF_SERPENTS_ID:
        useGauntlet(ctx, unit);
        return true;
      case SCRY_THE_STARS_ID:
        // In the player's own hero phase the core resolves it (`seraphonActive.ts`).
        if (ctx.s.active === unit.owner) return false;
        if (scryReaction(ctx.scenario, ctx.s, unit.owner).every((o) => o.unit !== unit.id)) {
          illegal('Scry the Stars cannot be used now.');
        }
        scryTheStars(ctx, unit);
        return true;
      default:
        return false;
    }
  },
  onChoice(ctx, frame, ids) {
    if (frame.key === GAUNTLET_KEY) answerGauntlet(ctx, frame, ids);
    else if (frame.key === TEPOKS_WILL_KEY) answerTepoksWill(ctx, frame, ids);
    else if (frame.key === GUIDED_BY_THE_STARS_KEY) answerGuidedByTheStars(ctx, frame, ids);
    else if (frame.key === MIGHT_KEY) answerMight(ctx, frame, ids);
    else if (frame.key === BLOT_TOAD_KEY) answerBlotToad(ctx, frame, ids);
    else if (frame.key === DEADLY_CARGO_KEY) answerDeadlyCargo(ctx, frame, ids);
    else if (frame.key === RESIDUAL_SHOCKS_KEY) answerResidualShocks(ctx, frame, ids);
    else if (frame.key === 'lordOfSpaceAndTime') answerLordOfSpaceAndTime(ctx, frame, ids);
    else if (frame.key === 'lordOfSpaceAndTimeHalve') answerLordHalve(ctx, frame, ids);
    else if (frame.key === 'chosenHunter') answerChosenHunter(ctx, frame, ids);
    else if (frame.key === 'starlightSummonsPriests') answerStarlightPriests(ctx, frame, ids);
    else if (frame.key === 'starlightSummonsReturn') answerStarlightReturn(ctx, frame, ids);
    else if (frame.key === 'deadlyCohesion') answerDeadlyCohesion(ctx, frame, ids);
    else if (frame.key === 'swoopingAssault') answerSwoopingAssault(ctx, frame, ids);
    else if (frame.key === 'inspireCarnage') answerInspireCarnage(ctx, frame, ids);
    else if (frame.key === 'inspireCarnageEnemy') answerInspireCarnageEnemy(ctx, frame, ids);
    else if (frame.key === 'cometaryAlignment') answerCometaryAlignment(ctx, frame, ids);
    else if (frame.key === 'arcaneAureoleDice') answerArcaneAureole(ctx, frame, ids);
    else if (frame.key === 'theHuntBegins') answerTheHuntBegins(ctx, frame, ids);
    else if (frame.key === 'saurianAmbush') answerSaurianAmbush(ctx, frame, ids);
    else if (frame.key === CALM_KEY) answerCalmAndCollected(ctx, frame, ids);
    else if (frame.key === 'reptilianInstincts') answerReptilianInstincts(ctx, frame, ids);
    else if (frame.key === 'reptilianRage') answerReptilianRage(ctx, frame, ids);
    else if (!formationsOnChoice(ctx, frame, ids)) traitsOnChoice(ctx, frame, ids);
  },
};

registerExtension(SERAPHON_EXTENSION);
