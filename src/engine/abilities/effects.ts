import type { Weapon } from '../../data/profile.js';
import type { AttackSituation, Modifier } from '../../rules/core/modifiers.js';
import type { StepCtx } from '../damage.js';
import { inCreepingOvergrowth } from '../overgrowth.js';
import { isUnitVisible } from '../terrain.js';
import type { Footprint } from '../../geom/footprint.js';
import { footprintGap } from '../../geom/geometry.js';
import { COHERENCY_RANGE_IN } from '../../geom/units.js';
import {
  DIST_EPS,
  enemiesWithin,
  hasKeyword,
  opponent,
  profileOf,
  unitFootprints,
  unitWhollyWithin,
  unitsOf,
  unitsWithin,
} from '../query.js';
import type {
  ActiveEffect,
  Allocation,
  CommandId,
  EffectExpiry,
  FightTier,
  GameState,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitId,
  UnitState,
} from '../types.js';
import type {
  AbilityDefinition,
  AbilityTargetSpec,
  TriggerPayload,
  TriggerWindow,
  UnitGrants,
} from './types.js';

const REGISTRY = new Map<string, AbilityDefinition>();

let auraCache: AbilityDefinition[] | null = null;
let lateAuraCache: AbilityDefinition[] | null = null;
let areaCache: AbilityDefinition[] | null = null;
let auraDefenceCache: AbilityDefinition[] | null = null;
let effectWeaponCount = 0;
/** How many registered abilities have a `critOn` (so `critOnOf` skips the warscroll scan when none). */
let critOnCount = 0;
/** How many registered abilities have `shrugsOffAbility`, and the shooting hooks (Powder Gnoblars). */
let shrugCount = 0;
let shootHookCount = 0;
/** How many registered abilities have `ownUnbind` (Spellmaster) and `onWardsSaved` (Soul-Deep Devotion). */
let ownUnbindCount = 0;
let wardsSavedCount = 0;
/** How many registered abilities have `onFriendWardsSaved` (Circling Terrawings). */
let friendWardsSavedCount = 0;
/** How many registered abilities have `onShootDeclared` (Concentrated Beam). */
let shootDeclaredCount = 0;
/** How many registered abilities have `onEnemyShootDeclared` (Reptilian Instincts). */
let enemyShootDeclaredCount = 0;
/** How many registered abilities have `onWardRolls` (Treacherous Bond). */
let wardRollsCount = 0;
/** Abilities with `chargeEndExclusion` (Masters of the Silver Towers). */
let chargeExclusionCache: AbilityDefinition[] | null = null;
let traitCache: AbilityDefinition[] | null = null;
let hideCache: AbilityDefinition[] | null = null;
let firstDamageCache: AbilityDefinition[] | null = null;
let eruptionCache: AbilityDefinition[] | null = null;
/** How many registered abilities have `effectRemovesKeywords` (Trapped!). */
let removeKeywordCount = 0;
/** How many registered abilities have `effectSpellShield` (Jade Abjuration). */
let spellShieldCount = 0;

export function registerAbility(def: AbilityDefinition): void {
  const had = REGISTRY.get(def.id);
  if (had?.effectWeaponFor) effectWeaponCount--;
  if (def.effectWeaponFor) effectWeaponCount++;
  if (had?.critOn) critOnCount--;
  if (def.critOn) critOnCount++;
  if (had?.effectRemovesKeywords) removeKeywordCount--;
  if (def.effectRemovesKeywords) removeKeywordCount++;
  if (had?.effectSpellShield) spellShieldCount--;
  if (def.effectSpellShield) spellShieldCount++;
  if (had?.shrugsOffAbility || had?.shrugsOffForFriend) shrugCount--;
  if (def.shrugsOffAbility || def.shrugsOffForFriend) shrugCount++;
  if (had?.ownUnbind) ownUnbindCount--;
  if (def.ownUnbind) ownUnbindCount++;
  if (had?.onWardsSaved) wardsSavedCount--;
  if (def.onWardsSaved) wardsSavedCount++;
  if (had?.onFriendWardsSaved) friendWardsSavedCount--;
  if (def.onFriendWardsSaved) friendWardsSavedCount++;
  if (had?.onShootDeclared) shootDeclaredCount--;
  if (def.onShootDeclared) shootDeclaredCount++;
  if (had?.onEnemyShootDeclared) enemyShootDeclaredCount--;
  if (def.onEnemyShootDeclared) enemyShootDeclaredCount++;
  if (had?.onWardRolls) wardRollsCount--;
  if (def.onWardRolls) wardRollsCount++;
  const shootHooks = (d?: AbilityDefinition): boolean =>
    !!(d?.hitOneRerolls || d?.afterHitOneRerolls || d?.afterShoot);
  if (shootHooks(had)) shootHookCount--;
  if (shootHooks(def)) shootHookCount++;
  REGISTRY.set(def.id, def);
  traitCache = null;
  hideCache = null;
  firstDamageCache = null;
  auraCache = null;
  lateAuraCache = null;
  areaCache = null;
  auraDefenceCache = null;
  saveCache = undefined;
  eruptionCache = null;
  chargeExclusionCache = null;
}

/** Abilities whose holders change attacks that target their army's units (`auraDefenceModifiers`). */
function auraDefenceDefinitions(): AbilityDefinition[] {
  auraDefenceCache ??= [...REGISTRY.values()].filter((d) => d.auraDefenceModifiers);
  return auraDefenceCache;
}

function areaDefinitions(): AbilityDefinition[] {
  areaCache ??= [...REGISTRY.values()].filter((d) => d.areaModifiers);
  return areaCache;
}

/** Battle traits with army-wide grants or attack modifiers (`battleTraitGrants`, `battleTraitModifiers`). */
function traitDefinitions(): AbilityDefinition[] {
  traitCache ??= [...REGISTRY.values()].filter(
    (d) => d.battleTraitGrants || d.battleTraitModifiers,
  );
  return traitCache;
}

/**
 * True when a battle formation ability of `target`'s army hides that model from `attacker`'s
 * model (`formationHidesModel`), e.g. The Breath of Khaine.
 */
export function formationHidesModel(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  attackerIdx: number,
  target: UnitState,
  targetIdx: number,
): boolean {
  hideCache ??= [...REGISTRY.values()].filter((d) => d.formationHidesModel);
  if (hideCache.length === 0) return false;
  const formation = scenario.armies[target.owner].formation.abilities;
  for (const def of hideCache) {
    if (!formation.some((a) => a.id === def.id)) continue;
    if (def.formationHidesModel!(scenario, state, attacker, attackerIdx, target, targetIdx)) {
      return true;
    }
  }
  return false;
}

const armyHasTrait = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].battleTraits.some((t) => t.id === id);

/** Each army's own battle traits among `traitDefinitions()`, in registration order. */
const armyTraits = new WeakMap<
  readonly { id: string }[],
  { all: AbilityDefinition[]; own: AbilityDefinition[] }
>();

function traitsOfArmy(scenario: Scenario, player: PlayerId): AbilityDefinition[] {
  const all = traitDefinitions();
  const { battleTraits } = scenario.armies[player];
  let known = armyTraits.get(battleTraits);
  if (known?.all !== all) {
    known = { all, own: all.filter((d) => armyHasTrait(scenario, player, d.id)) };
    armyTraits.set(battleTraits, known);
  }
  return known.own;
}

function auraDefinitions(): AbilityDefinition[] {
  auraCache ??= [...REGISTRY.values()].filter((d) => d.auraGrants);
  return auraCache;
}

function lateAuraDefinitions(): AbilityDefinition[] {
  lateAuraCache ??= [...REGISTRY.values()].filter((d) => d.lateAuraGrants);
  return lateAuraCache;
}

/** Each aura (or late aura) definition's place in its list, by ability id. */
const auraOrders = new WeakMap<AbilityDefinition[], Map<string, number>>();
/** The answers of `aurasCarried`, each for as long as its ability list has the same length. */
const aurasKnown = new WeakMap<
  AbilityDefinition[],
  WeakMap<readonly { id: string }[], { count: number; defs: AbilityDefinition[] }>
>();

/**
 * The aura definitions `abilities` carries, in registration order, each once. The same as
 * filtering `defs` by `abilities.some(...)`, without scanning every unit's abilities once per
 * registered aura.
 */
function aurasCarried(
  defs: AbilityDefinition[],
  abilities: readonly { id: string }[],
): AbilityDefinition[] {
  let known = aurasKnown.get(defs);
  if (!known) aurasKnown.set(defs, (known = new WeakMap()));
  let carried = known.get(abilities);
  if (carried?.count !== abilities.length) {
    carried = { count: abilities.length, defs: findAuras(defs, abilities) };
    known.set(abilities, carried);
  }
  return carried.defs;
}

function findAuras(
  defs: AbilityDefinition[],
  abilities: readonly { id: string }[],
): AbilityDefinition[] {
  let order = auraOrders.get(defs);
  if (!order) {
    order = new Map(defs.map((d, i) => [d.id, i]));
    auraOrders.set(defs, order);
  }
  let found: number[] | null = null;
  for (const a of abilities) {
    const i = order.get(a.id);
    if (i === undefined) continue;
    if (!found) found = [i];
    else if (!found.includes(i)) found.push(i);
  }
  if (!found) return [];
  if (found.length > 1) found.sort((x, y) => x - y);
  return found.map((i) => defs[i]!);
}

export function getAbility(id: string): AbilityDefinition | undefined {
  return REGISTRY.get(id);
}

export function allRegisteredAbilities(): AbilityDefinition[] {
  return [...REGISTRY.values()];
}

export function addEffect(state: GameState, effect: ActiveEffect): void {
  state.effects = [...(state.effects ?? []), effect];
}

export function clearExpiredEffects(
  state: GameState,
  window: EffectExpiry,
  activePlayer?: PlayerId,
): void {
  if (!state.effects || state.effects.length === 0) return;
  state.effects = state.effects.filter((e) => {
    if (e.expires !== window) return true;
    if (window === 'startOfNextTurn') {
      return e.owner !== activePlayer;
    }
    return false;
  });
}

/**
 * Whether `unit` ignores the effects of `caster`'s Spell abilities now: it is within range of an
 * enemy spell shield (`effectSpellShield`, Jade Abjuration).
 */
export function spellShielded(
  scenario: Scenario,
  state: GameState,
  unit: UnitState | undefined,
  caster: PlayerId,
): boolean {
  if (spellShieldCount === 0 || !state.effects || unit?.status !== 'battlefield') return false;
  return state.effects.some((e) => {
    const range = REGISTRY.get(e.id)?.effectSpellShield;
    if (!range || e.owner === caster) return false;
    const anchor = state.units[e.targetUnit];
    return (
      anchor?.status === 'battlefield' &&
      (anchor.id === unit.id || unitsWithin(scenario, anchor, unit, range))
    );
  });
}

/** Whether `eff` was left by a Spell ability (its id is the spell's, or starts with it). */
const fromSpell = (eff: ActiveEffect): boolean =>
  (REGISTRY.get(eff.id) ?? REGISTRY.get(eff.id.split(':')[0]!))?.kind === 'spell';

/** Whether `unit` ignores `eff` now, as the effect of an enemy spell (Jade Abjuration). */
const ignoredEffect = (
  scenario: Scenario,
  state: GameState,
  eff: ActiveEffect,
  unit: UnitState | undefined,
): boolean =>
  spellShieldCount > 0 && fromSpell(eff) && spellShielded(scenario, state, unit, eff.owner);

/** `ignoredEffect` for an attack: by the unit the effect is on, or by the attacker for an aura. */
const ignoredInAttack = (
  scenario: Scenario,
  state: GameState,
  eff: ActiveEffect,
  sit: AttackSituation,
): boolean =>
  ignoredEffect(scenario, state, eff, eff.targetUnit === sit.target.id ? sit.target : sit.attacker);

const armySpells = new WeakMap<Scenario, [Set<string>, Set<string>]>();

/** The names of the Spell abilities `player`'s army knows, as damage sources name them. */
function spellNamesOf(scenario: Scenario, player: PlayerId): Set<string> {
  let sets = armySpells.get(scenario);
  if (!sets) {
    const of = (p: PlayerId): Set<string> => {
      const army = scenario.armies[p];
      return new Set([
        ...(army.spellLore?.abilities ?? []).map((a) => a.name),
        ...army.units.flatMap((u) =>
          u.profile.abilities.filter((a) => a.kind === 'spell').map((a) => a.name),
        ),
      ]);
    };
    armySpells.set(scenario, (sets = [of(0), of(1)]));
  }
  return sets[player];
}

/** Whether `unit` ignores mortal damage from `source`: an enemy spell, under a spell shield. */
export function spellDamageIgnored(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  source: string,
): boolean {
  if (spellShieldCount === 0) return false;
  return ([0, 1] as const).some(
    (p) => spellShielded(scenario, state, unit, p) && spellNamesOf(scenario, p).has(source),
  );
}

/** The lowest unmodified hit roll that is a critical hit for the attack `sit` (6 unless changed). */
/** The weapon for the attack `sit` once its target is known (Fury of the Faithful). */
export function weaponAgainst(scenario: Scenario, state: GameState, sit: AttackSituation): Weapon {
  let weapon = sit.weapon;
  for (const eff of state.effects ?? []) {
    if (ignoredInAttack(scenario, state, eff, sit)) continue;
    const w = REGISTRY.get(eff.id)?.effectWeaponAgainst?.(eff, { ...sit, weapon }, scenario, state);
    if (w) weapon = w;
  }
  return weapon;
}

/** The other units `unit`'s prayers may be measured from (The Howling Saint). */
export const prayerFocuses = (state: GameState, unit: UnitState): UnitState[] =>
  effectsOnUnit(state, unit.id).flatMap((eff) => {
    const from = state.units[eff.sourceUnit];
    return REGISTRY.get(eff.id)?.effectPrayerFocus && from?.status === 'battlefield' ? [from] : [];
  });

/** Whether an effect stops ward rolls against the damage of the attack `sit` (Winged Reconnoitrer). */
export const wardsIgnored = (scenario: Scenario, state: GameState, sit: AttackSituation): boolean =>
  (state.effects ?? []).some((eff) =>
    REGISTRY.get(eff.id)?.effectIgnoresWards?.(eff, sit, scenario, state),
  );

const oneRerollSpentId = (id: string, kind: 'hit' | 'wound'): string => `${id}:spent:${kind}`;

/**
 * The 1-roll re-rolls effects on the attacker give the attack `sit` (Calculate Firing Solution!),
 * each kind with the effect it comes from; one already used this phase is left out.
 */
export function oneRerolls(
  scenario: Scenario,
  state: GameState,
  sit: AttackSituation,
): { hit?: string; wound?: string } {
  const out: { hit?: string; wound?: string } = {};
  const mine = effectsOnUnit(state, sit.attacker.id);
  for (const eff of mine) {
    const kinds = REGISTRY.get(eff.id)?.effectOneRerolls?.(eff, sit, scenario, state) ?? [];
    for (const k of kinds) {
      if (out[k] || mine.some((e) => e.id === oneRerollSpentId(eff.id, k))) continue;
      out[k] = eff.id;
    }
  }
  return out;
}

/** Records that the attacker used a 1-roll re-roll from `sources` this phase. */
export function spendOneRerolls(
  state: GameState,
  attacker: UnitState,
  sources: { hit?: string; wound?: string },
  used: { hit: boolean; wound: boolean },
): string[] {
  const names: string[] = [];
  for (const k of ['hit', 'wound'] as const) {
    const id = sources[k];
    if (!id || !used[k]) continue;
    const name = REGISTRY.get(id)?.name ?? id;
    names.push(name);
    addEffect(state, {
      id: oneRerollSpentId(id, k),
      name: `${name} (${k} re-roll used)`,
      sourceUnit: attacker.id,
      targetUnit: attacker.id,
      owner: attacker.owner,
      expires: 'phase',
    });
  }
  return names;
}

export function critOnOf(scenario: Scenario, state: GameState, sit: AttackSituation): number {
  let best = 6;
  for (const eff of state.effects ?? []) {
    // Prophecy of Futile Endeavours: no unmodified roll is a critical hit.
    if (ignoredInAttack(scenario, state, eff, sit)) continue;
    if (REGISTRY.get(eff.id)?.effectNoCrits?.(eff, sit, scenario, state)) return 7;
  }
  for (const ab of abilitiesOf(scenario, sit.target)) {
    // Gromril Shieldwall: attacks that target the unit cannot score critical hits.
    if (REGISTRY.get(ab.id)?.noCritsAgainst?.(sit.target, sit, scenario, state)) return 7;
  }
  for (const eff of state.effects ?? []) {
    if (ignoredInAttack(scenario, state, eff, sit)) continue;
    const v = REGISTRY.get(eff.id)?.effectCritOn?.(eff, sit, scenario, state);
    if (v !== undefined && v < best) best = v;
  }
  if (critOnCount > 0) {
    for (const ab of profileOf(scenario, sit.attacker).abilities) {
      const v = REGISTRY.get(ab.id)?.critOn?.(sit.attacker, sit, scenario, state);
      if (v !== undefined && v < best) best = v;
    }
  }
  return best;
}

/** Whether an effect hides `target` from `attacker` (The Iron Heart of Khaine, Smoke and Ash). */
export function effectHidesUnit(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  target: UnitState,
): boolean {
  const effects = state.effects;
  if (!effects || effects.length === 0) return false;
  for (const eff of effects) {
    const def = REGISTRY.get(eff.id);
    if (def?.effectAuraHidesUnit?.(eff, attacker, target, scenario, state)) return true;
    if (eff.targetUnit !== target.id || target.owner === attacker.owner) continue;
    if (def?.effectHidesUnit?.(eff, attacker, target, scenario, state)) return true;
  }
  return false;
}

/** Whether `attacker` picks `target` for its shooting as if it were no Guarded Hero. */
export function ignoresGuardedHero(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  target: UnitState,
): boolean {
  return effectsOnUnit(state, target.id).some((e) =>
    REGISTRY.get(e.id)?.effectIgnoresGuardedHero?.(e, attacker, scenario),
  );
}

/** `unit`'s Control characteristic now: its warscroll's, unless an effect sets it. */
export function controlOf(scenario: Scenario, state: GameState, unit: UnitState): number {
  let control = profileOf(scenario, unit).control;
  for (const a of abilitiesOf(scenario, unit)) {
    const v = REGISTRY.get(a.id)?.controlFor?.(unit);
    if (v !== undefined) control = v;
  }
  for (const eff of state.effects ?? []) {
    if (eff.targetUnit !== unit.id || ignoredEffect(scenario, state, eff, unit)) continue;
    const v = REGISTRY.get(eff.id)?.effectControl?.(eff, unit);
    if (v !== undefined) control = v;
  }
  return control;
}

/** What `unit`'s abilities add to its control score (Twin-tailed Comet of Honour). */
export function controlScoreBonusOf(scenario: Scenario, state: GameState, unit: UnitState): number {
  let bonus = 0;
  let penalty = 0;
  const add = (n: number | undefined): void => {
    if (!n) return;
    if (n > 0) bonus += n;
    else penalty += n;
  };
  for (const a of abilitiesOf(scenario, unit)) {
    add(REGISTRY.get(a.id)?.controlScoreBonus?.(unit, scenario, state));
  }
  for (const eff of effectsOnUnit(state, unit.id)) {
    if (ignoredEffect(scenario, state, eff, unit)) continue;
    add(REGISTRY.get(eff.id)?.effectControlScoreBonus?.(eff, unit));
  }
  for (const eff of state.effects ?? []) {
    add(REGISTRY.get(eff.id)?.effectAuraControlScoreBonus?.(eff, unit, scenario, state));
  }
  if (penalty === 0 && bonus === 0) return 0;
  const grants = unitGrants(scenario, state, unit);
  if (penalty < 0 && grants.ignoreNegativeControlScore) return bonus;
  if (bonus > 0 && grants.ignorePositiveControlScore) return penalty;
  return bonus + penalty;
}

/** The most `unit`'s control score can be now (Agonising Spasms), or Infinity. */
export function controlScoreCap(state: GameState, unit: UnitState, scenario?: Scenario): number {
  let cap = Infinity;
  for (const eff of effectsOnUnit(state, unit.id)) {
    const v = REGISTRY.get(eff.id)?.effectMaxControlScore?.(eff, unit);
    if (v !== undefined) cap = Math.min(cap, v);
  }
  if (scenario) {
    for (const eff of state.effects ?? []) {
      const v = REGISTRY.get(eff.id)?.effectAuraMaxControlScore?.(eff, unit, scenario, state);
      if (v !== undefined) cap = Math.min(cap, v);
    }
  }
  return cap;
}

/** Whether `unit` cannot be healed or have slain models returned to it now (Crown of Serpents). */
export function healingPrevented(state: GameState, unit: UnitState, scenario?: Scenario): boolean {
  if (effectsOnUnit(state, unit.id).some((e) => REGISTRY.get(e.id)?.effectPreventsHealing)) {
    return true;
  }
  return !!scenario && unitGrants(scenario, state, unit).cannotBeHealed === true;
}

/** Whether `unit` cannot make pile-in moves now (The Crusherguts). */
export function pileInPrevented(state: GameState, unit: UnitState): boolean {
  return effectsOnUnit(state, unit.id).some((e) => REGISTRY.get(e.id)?.effectPreventsPileIn);
}

/** Whether no ritual points can be given to `unit` now (Hunters of Mystics). */
export function ritualPointsBarred(state: GameState, unit: UnitState): boolean {
  return effectsOnUnit(state, unit.id).some((e) => REGISTRY.get(e.id)?.effectBarsRitualPoints);
}

/** Whether `unit` can pass through models in enemy units now (Crushing Onslaught). */
export function passesThroughEnemyModels(state: GameState, unit: UnitState): boolean {
  return effectsOnUnit(state, unit.id).some(
    (e) => REGISTRY.get(e.id)?.effectPassesThroughEnemyModels,
  );
}

/** Whether `unit` can pass through every model now, friendly ones too (Carve a Path). */
export function passesThroughModels(state: GameState, unit: UnitState): boolean {
  return effectsOnUnit(state, unit.id).some((e) => REGISTRY.get(e.id)?.effectPassesThroughModels);
}

/** Whether no model of `unit` can contest objectives now (You Messin'?). */
export function contestingBarred(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (state.effects ?? []).some(
    (e) => REGISTRY.get(e.id)?.effectAuraBarsContesting?.(e, unit, scenario, state) === true,
  );
}

/** The coherency range of `unit`: 1/2", or more with an ability that says so (Forest Fighters). */
export function coherencyRangeOf(scenario: Scenario, unit: UnitState): number {
  let range = COHERENCY_RANGE_IN;
  for (const a of profileOf(scenario, unit).abilities) {
    range = Math.max(range, REGISTRY.get(a.id)?.coherencyRange ?? 0);
  }
  return range;
}

/** What `unit`'s warscroll adds to the distance of its pile-in moves (Graceful Leaps). */
export function pileInBonusOf(scenario: Scenario, unit: UnitState): number {
  let bonus = 0;
  for (const a of profileOf(scenario, unit).abilities) {
    bonus += REGISTRY.get(a.id)?.pileInBonus ?? 0;
  }
  return bonus;
}

/** Whether `unit`'s pile-in moves can pass through models in enemy units (Graceful Leaps). */
export function pilesInThroughEnemyModels(scenario: Scenario, unit: UnitState): boolean {
  return profileOf(scenario, unit).abilities.some(
    (a) => REGISTRY.get(a.id)?.pilesInThroughEnemyModels,
  );
}

/** The models of `unit` its abilities need on the battlefield, removed last (Karthaen). */
export function keptModelsOf(scenario: Scenario, unit: UnitState): number[] {
  return profileOf(scenario, unit).abilities.flatMap((a) => REGISTRY.get(a.id)?.keepsModel ?? []);
}

/** The enemy unit `unit`'s pile-in moves must be made toward now, if any (Ensnaring Lash). */
export function pileInTarget(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitId | undefined {
  if (!state.effects || state.effects.length === 0) return undefined;
  for (const e of state.effects) {
    const id = REGISTRY.get(e.id)?.effectPileInTarget?.(e, unit, scenario, state);
    if (id) return id;
  }
  return undefined;
}

/**
 * 'Eruption of Fury' has been declared for `erupting`: the abilities that react to that, on
 * units of either army on the battlefield, are run before it is resolved (Drawn to Slaughter).
 */
export function reactToEruptionOfFury(ctx: StepCtx, erupting: UnitState): void {
  eruptionCache ??= [...REGISTRY.values()].filter((d) => d.onEruptionDeclared);
  if (eruptionCache.length === 0) return;
  for (const id of [...ctx.s.unitOrder]) {
    const unit = ctx.s.units[id];
    if (!unit || unit.status !== 'battlefield') continue;
    for (const a of profileOf(ctx.scenario, unit).abilities) {
      const def = eruptionCache.find((d) => d.id === a.id);
      if (def) def.onEruptionDeclared!(ctx, erupting, unit);
    }
  }
}

/** Whether an effect in play stops `unit` using RAMPAGE abilities now (Giant-wrestler). */
export function rampagePrevented(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (!state.effects || state.effects.length === 0) return false;
  return state.effects.some(
    (e) => REGISTRY.get(e.id)?.effectAuraPreventsRampage?.(e, unit, scenario, state) === true,
  );
}

/** Whether `unit`'s ability with this id (or name) is a RAMPAGE ability (warscroll or enhancement). */
export function isRampageAbility(scenario: Scenario, unit: UnitState, key: string): boolean {
  const profile = profileOf(scenario, unit);
  const army = scenario.armies[unit.owner].units[unit.armyIndex];
  const all = [...profile.abilities, ...(army?.enhancements ?? []).map((e) => e.ability)];
  return all.some(
    (a) => (a.id === key || a.name === key) && (a.keywords ?? []).includes('RAMPAGE'),
  );
}

/**
 * The options left once those of RAMPAGE abilities of units that cannot use them now are dropped
 * (Giant-wrestler). `key` gives an option's unit and ability id or name, or null to keep it.
 */
export function dropPreventedRampage<T>(
  scenario: Scenario,
  state: GameState,
  options: T[],
  key: (o: T) => { unit: UnitId; ability: string } | null,
): T[] {
  if (!state.effects?.some((e) => REGISTRY.get(e.id)?.effectAuraPreventsRampage)) return options;
  return options.filter((o) => {
    const k = key(o);
    const unit = k ? state.units[k.unit] : undefined;
    return (
      !k ||
      !unit ||
      !rampagePrevented(scenario, state, unit) ||
      !isRampageAbility(scenario, unit, k.ability)
    );
  });
}

/** The effect that lets `wizard`, in reserve, cast from another unit's place (Arch-Deceiver), if any. */
export function reserveCast(state: GameState, wizard: UnitState): ActiveEffect | null {
  if (wizard.status !== 'reserve') return null;
  const eff = (state.effects ?? []).find(
    (e) => e.targetUnit === wizard.id && REGISTRY.get(e.id)?.effectCastsFromReserve,
  );
  return eff && state.units[eff.sourceUnit] ? eff : null;
}

/**
 * `caster` as its spell is measured: itself, or, for a Wizard in reserve casting from another
 * unit's place (`reserveCast`), standing where that unit's model stands, on its base (every living
 * model of it for `data.model` -1). A stand-in for ranges and visibility only: what the cast does
 * to the caster is done to the unit itself.
 */
export function castPoint(state: GameState, caster: UnitState): UnitState {
  const eff = reserveCast(state, caster);
  if (!eff) return caster;
  const from = state.units[eff.sourceUnit]!;
  const model = Number(eff.data?.model ?? -1);
  return {
    ...caster,
    status: 'battlefield',
    aboard: { on: from.id, profileId: from.profileId },
    models: from.models.map((m, i) => ({ ...m, alive: model < 0 ? m.alive : i === model })),
  };
}

/**
 * The unit other abilities treat as the caster of `caster`'s spell: itself, or the unit it casts
 * from while it is in reserve (Arch-Deceiver).
 */
export function treatedAsCaster(state: GameState, caster: UnitState): UnitState {
  const eff = reserveCast(state, caster);
  return eff ? state.units[eff.sourceUnit]! : caster;
}

/** The unit `wizard`'s next non-Summon spell is measured from (Conduits of Gut Magic), if any. */
export function spellRelay(state: GameState, wizard: UnitState): UnitState | null {
  const eff = (state.effects ?? []).find(
    (e) => e.targetUnit === wizard.id && REGISTRY.get(e.id)?.effectSpellFrom,
  );
  const from = eff ? state.units[eff.sourceUnit] : undefined;
  return from && from.status === 'battlefield' ? from : null;
}

/**
 * The spell focus `caster`'s next Spell ability (`summon`: a Summon spell) may be measured from
 * (Magical Focus), if any: that of the owner's first spell-focus effect that applies to it.
 */
export function spellFocusOf(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  summon = false,
): { from: UnitState; effect: ActiveEffect } | null {
  for (const e of state.effects ?? []) {
    if (e.owner !== caster.owner) continue;
    const def = REGISTRY.get(e.id);
    if (!def?.effectSpellFocus || (summon && def.effectSpellFocusNotSummons)) continue;
    if (!def.effectSpellFocus(scenario, state, caster, e)) continue;
    const from = def.effectSpellFocusFrom
      ? def.effectSpellFocusFrom(e, scenario, state)
      : state.units[e.sourceUnit];
    if (from && from.status === 'battlefield') return { from, effect: e };
  }
  return null;
}

/**
 * The units `unit` may also measure its Unbind and Banish abilities from (Arcane Receptivity):
 * the sources of its owner's unbind-focus effects that apply to it.
 */
export function unbindFociOf(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  const out: UnitState[] = [];
  for (const e of state.effects ?? []) {
    if (e.owner !== unit.owner) continue;
    const def = REGISTRY.get(e.id);
    if (!def?.effectUnbindFocus?.(scenario, state, unit, e)) continue;
    const from = state.units[e.sourceUnit];
    if (from && from.status === 'battlefield' && from.id !== unit.id) out.push(from);
  }
  return out;
}

/** Whether the spell focus of `effect` is used up by a spell (not Arcane Receptivity's). */
export const spellFocusUsedUp = (effect: ActiveEffect): boolean =>
  !REGISTRY.get(effect.id)?.effectSpellFocusLasts;

/** The unit or place of `spellFocusOf`, for a spell that is not a summon. */
export const spellFocus = (
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
): UnitState | null => spellFocusOf(scenario, state, caster)?.from ?? null;

/** Uses up `wizard`'s spell relay (its next non-Summon spell). */
export function spendSpellRelay(state: GameState, wizard: UnitState): void {
  state.effects = (state.effects ?? []).filter(
    (e) => !(e.targetUnit === wizard.id && REGISTRY.get(e.id)?.effectSpellFrom),
  );
}

/**
 * `target` was picked as a target of the spell or prayer `abilityId` used by `source`: true when
 * one of its abilities makes that ability have no effect on it (Been There, Done That).
 */
/** The extra command points `unit` pays to use a command, from effects in play (Terrifying Presence). */
export function commandSurcharge(scenario: Scenario, state: GameState, unit: UnitState): number {
  let n = 0;
  for (const eff of state.effects ?? []) {
    const def = REGISTRY.get(eff.id);
    if (def?.effectCommandSurcharge) n += def.effectCommandSurcharge(eff, unit, scenario, state);
  }
  return n;
}

export function abilityShruggedOff(
  ctx: StepCtx,
  source: UnitState,
  target: UnitState,
  abilityId: string,
): boolean {
  if (REGISTRY.get(abilityId)?.kind === 'spell') {
    // Jade Abjuration: enemy spells have no effect on units near its target.
    if (spellShielded(ctx.scenario, ctx.s, target, source.owner)) {
      const name = REGISTRY.get(abilityId)!.name;
      ctx.events.push({ t: 'note', text: `${name} has no effect on ${target.name}.` });
      return true;
    }
  }
  if (shrugCount === 0) return false;
  for (const a of abilitiesOf(ctx.scenario, target)) {
    if (REGISTRY.get(a.id)?.shrugsOffAbility?.(ctx, target, source, abilityId)) return true;
  }
  // A friendly unit's ability can make it have no effect on the target (Cupped Hands).
  for (const holder of unitsOf(ctx.s, target.owner)) {
    if (holder.status !== 'battlefield') continue;
    for (const a of abilitiesOf(ctx.scenario, holder)) {
      if (REGISTRY.get(a.id)?.shrugsOffForFriend?.(ctx, holder, target, source, abilityId)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * The units of `caster`'s army that may unbind its spell themselves now (Spellmaster), as `pack`
 * reaction options keyed by the ability's id.
 */
export function ownUnbindOptions(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
): ReactionOption[] {
  if (ownUnbindCount === 0) return [];
  const out: ReactionOption[] = [];
  for (const holder of unitsOf(state, caster.owner)) {
    for (const a of abilitiesOf(scenario, holder)) {
      const def = REGISTRY.get(a.id);
      if (!def?.ownUnbind?.offer(scenario, state, holder, caster)) continue;
      out.push({ ability: 'pack', abilityId: def.id, name: def.name, unit: holder.id, cost: 0 });
      // With a reaction to its unbinding roll (Master of Destiny): `ability>reaction`.
      for (const r of unbindReactionOptions(scenario, state, holder)) {
        out.push({
          ...r,
          abilityId: `${def.id}>${r.abilityId}`,
          name: `${def.name} with ${REGISTRY.get(r.abilityId!)!.name}`,
        });
      }
    }
  }
  return out;
}

/** `unit` made `saved` successful ward rolls: its abilities that count them hear of it. */
export function wardsSaved(ctx: StepCtx, unit: UnitState, saved: number): void {
  if (saved <= 0) return;
  if (wardsSavedCount > 0) {
    for (const a of abilitiesOf(ctx.scenario, unit)) {
      REGISTRY.get(a.id)?.onWardsSaved?.(ctx, unit, saved);
    }
  }
  // Circling Terrawings: a friendly unit's abilities hear of it too.
  if (friendWardsSavedCount > 0) {
    for (const holder of unitsOf(ctx.s, unit.owner)) {
      if (holder.status !== 'battlefield') continue;
      for (const a of abilitiesOf(ctx.scenario, holder)) {
        REGISTRY.get(a.id)?.onFriendWardsSaved?.(ctx, holder, unit, saved);
      }
    }
  }
}

/** `unit` has declared a Shoot ability with `allocations`: its abilities that react hear of it. */
export function shootDeclared(
  ctx: StepCtx,
  unit: UnitState,
  allocations: readonly Allocation[],
): void {
  if (shootDeclaredCount > 0) {
    for (const a of abilitiesOf(ctx.scenario, unit)) {
      REGISTRY.get(a.id)?.onShootDeclared?.(ctx, unit, allocations);
    }
  }
  // Reptilian Instincts: the shooter's enemies hear of it too, units in reserve included.
  if (enemyShootDeclaredCount > 0) {
    for (const id of ctx.s.unitOrder) {
      const holder = ctx.s.units[id]!;
      if (holder.owner === unit.owner || holder.status === 'destroyed') continue;
      for (const a of abilitiesOf(ctx.scenario, holder)) {
        REGISTRY.get(a.id)?.onEnemyShootDeclared?.(ctx, holder, unit, allocations);
      }
    }
  }
}

/** `unit` made ward rolls (`dice`, unmodified): its abilities that read them hear of it. */
export function wardRolled(ctx: StepCtx, unit: UnitState, dice: readonly number[]): void {
  if (wardRollsCount === 0 || dice.length === 0) return;
  for (const a of abilitiesOf(ctx.scenario, unit)) {
    REGISTRY.get(a.id)?.onWardRolls?.(ctx, unit, dice);
  }
}

/**
 * The units `charger` cannot end a charge move within 1/2" of: those named by the
 * `chargeEndExclusion` of enemy units on the battlefield (Masters of the Silver Towers).
 */
export function chargeExclusions(
  scenario: Scenario,
  state: GameState,
  charger: UnitState,
): UnitState[] {
  chargeExclusionCache ??= [...REGISTRY.values()].filter((d) => d.chargeEndExclusion);
  if (chargeExclusionCache.length === 0) return [];
  const out: UnitState[] = [];
  for (const source of unitsOf(state, charger.owner === 0 ? 1 : 0)) {
    const abilities = profileOf(scenario, source).abilities;
    for (const def of chargeExclusionCache) {
      if (!abilities.some((a) => a.id === def.id)) continue;
      for (const u of def.chargeEndExclusion!(source, charger, scenario, state)) {
        if (!out.includes(u)) out.push(u);
      }
    }
  }
  return out;
}

/** The effect on `wizard` that replaces its next casting roll with a dice (Scrolls of Sorcery). */
export function diceCastEffect(state: GameState, wizard: UnitState): ActiveEffect | undefined {
  return (state.effects ?? []).find(
    (e) => e.targetUnit === wizard.id && REGISTRY.get(e.id)?.effectDiceCast !== undefined,
  );
}

/** The effect on `wizard` that sets the value of its next casting roll (Magical Supremacy). */
export function fixedCastEffect(state: GameState, wizard: UnitState): ActiveEffect | undefined {
  return (state.effects ?? []).find(
    (e) => e.targetUnit === wizard.id && REGISTRY.get(e.id)?.effectFixedCast !== undefined,
  );
}

/** The unmodified hit rolls of 1 `attacker` may re-roll in its current Shoot ability. */
export function hitOneRerollsOf(scenario: Scenario, state: GameState, attacker: UnitState): number {
  if (shootHookCount === 0) return 0;
  let n = 0;
  for (const a of abilitiesOf(scenario, attacker)) {
    n += REGISTRY.get(a.id)?.hitOneRerolls?.(attacker, scenario, state) ?? 0;
  }
  return n;
}

/** Tells `attacker`'s abilities how its hit rolls of 1 were re-rolled (Powder Gnoblars). */
export function afterHitOneRerolls(
  ctx: StepCtx,
  attacker: UnitState,
  rerolled: number,
  missed: number,
): void {
  if (shootHookCount === 0 || rerolled === 0) return;
  for (const a of abilitiesOf(ctx.scenario, attacker)) {
    REGISTRY.get(a.id)?.afterHitOneRerolls?.(ctx, attacker, rerolled, missed);
  }
}

/** Runs `attacker`'s abilities that act once its Shoot ability has been resolved. */
export function afterShoot(ctx: StepCtx, attacker: UnitState): void {
  if (shootHookCount === 0) return;
  for (const a of abilitiesOf(ctx.scenario, attacker)) {
    REGISTRY.get(a.id)?.afterShoot?.(ctx, attacker);
  }
}

/**
 * `unit` has just used a command (paid for and recorded): true when an effect on it makes the
 * command have no effect (Mantle of Entrails).
 */
export function commandNegated(ctx: StepCtx, unit: UnitState, command?: CommandId): boolean {
  for (const eff of effectsOnUnit(ctx.s, unit.id)) {
    const def = REGISTRY.get(eff.id);
    if (def?.effectNegatesCommand?.(ctx, eff, unit)) return true;
  }
  for (const eff of ctx.s.effects ?? []) {
    if (REGISTRY.get(eff.id)?.effectAuraNegatesCommand?.(ctx, eff, unit, command)) return true;
  }
  return false;
}

/**
 * An enemy unit has declared a Spell, Summon or Prayer: `caster`'s enemies may react to it. True
 * when a reaction makes the ability fail.
 */
export function enemyMagicDeclared(ctx: StepCtx, caster: UnitState): boolean {
  let failed = false;
  for (const holder of unitsOf(ctx.s, caster.owner === 0 ? 1 : 0)) {
    for (const a of abilitiesOf(ctx.scenario, holder)) {
      if (failed) continue;
      failed = REGISTRY.get(a.id)?.onEnemyMagicDeclared?.(ctx, holder, caster) === true;
    }
  }
  return failed;
}

/** Runs the abilities of `unit` that act once it has resolved 'Eruption of Fury' (Rusty Grater). */
export function afterEruptionOfFury(ctx: StepCtx, unit: UnitState): void {
  for (const a of abilitiesOf(ctx.scenario, unit)) {
    REGISTRY.get(a.id)?.afterEruptionOfFury?.(ctx, unit);
  }
}

/** The abilities of `unit` (warscroll or enhancement) that act on 'Fight Through the Pain' for it. */
export function painDefinitions(scenario: Scenario, unit: UnitState): AbilityDefinition[] {
  return abilitiesOf(scenario, unit).flatMap((a) => {
    const def = REGISTRY.get(a.id);
    return def && (def.afterFightThroughThePain || def.rerollsPainDice) ? [def] : [];
  });
}

/** Abilities that ignore the first damage point allocated to a unit each phase (A Choice Cut). */
export function ignoreFirstDamageDefinitions(): AbilityDefinition[] {
  firstDamageCache ??= [...REGISTRY.values()].filter((d) => d.ignoresFirstDamage);
  return firstDamageCache;
}

/** The unit `attacker`'s melee attacks must all target, when an effect says so (Murderous Duellist). */
export function forcedFightTarget(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
): UnitId | undefined {
  for (const eff of effectsOnUnit(state, attacker.id)) {
    const id = REGISTRY.get(eff.id)?.effectForcedFightTarget?.(eff, attacker, scenario, state);
    if (id) return id;
  }
  return undefined;
}

/** The unit all of `attacker`'s shooting attacks must target, when an effect says so (Ogor-Made Ammunition). */
export function forcedShootTarget(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
): UnitId | undefined {
  for (const eff of effectsOnUnit(state, attacker.id)) {
    const id = REGISTRY.get(eff.id)?.effectForcedShootTarget?.(eff, attacker, scenario, state);
    if (id) return id;
  }
  return undefined;
}

/**
 * The mortal damage the effects on `target` inflict on `attacker` for these unmodified hit rolls
 * of an attack that targets `target` (Tiny Braggarts: Mange), each with its source.
 */
export function hitRetaliation(
  scenario: Scenario,
  state: GameState,
  target: UnitState,
  attacker: UnitState,
  mode: 'shoot' | 'fight',
  hitDice: readonly number[],
): { amount: number; source: string }[] {
  const out: { amount: number; source: string }[] = [];
  for (const eff of effectsOnUnit(state, target.id)) {
    const def = REGISTRY.get(eff.id);
    const n =
      def?.effectHitRetaliation?.(eff, target, attacker, mode, hitDice, scenario, state) ?? 0;
    if (def && n > 0) out.push({ amount: n, source: def.name });
  }
  return out;
}

/** True when an ability of `unit` stops it being automatically destroyed (Avatar of Destruction). */
export function avoidedAutoDestroy(ctx: StepCtx, unit: UnitState, source: string): boolean {
  for (const a of abilitiesOf(ctx.scenario, unit)) {
    if (REGISTRY.get(a.id)?.avoidsAutoDestroy?.(ctx, unit, source)) return true;
  }
  return false;
}

/** Whether every failed hit roll of the attack `sit` is re-rolled by a warscroll ability (Gnoblar Minions). */
export function rerollsFailedHits(
  scenario: Scenario,
  state: GameState,
  sit: AttackSituation,
): boolean {
  return profileOf(scenario, sit.attacker).abilities.some((a) =>
    REGISTRY.get(a.id)?.rerollsHits?.(sit.attacker, sit, scenario, state),
  );
}

/**
 * `target` was picked as the target of `source`'s activated ability `abilityId`: true when that
 * ability comes from an artefact of power of `source`'s army and an ability of `target` makes it
 * have no effect on it (Tiny Braggarts: Peggz).
 */
export function artefactShruggedOff(
  ctx: StepCtx,
  source: UnitState,
  target: UnitState,
  abilityId: string,
): boolean {
  if (target.owner === source.owner) return false;
  const artefact = ctx.scenario.armies[source.owner].units.some((u) =>
    u.enhancements.some((e) => e.ability.id === abilityId && /artefact/i.test(e.group)),
  );
  if (!artefact) return false;
  for (const a of abilitiesOf(ctx.scenario, target)) {
    if (REGISTRY.get(a.id)?.shrugsOffArtefact?.(ctx, target, source, abilityId)) return true;
  }
  return false;
}

/** Runs the crit hooks of the effects on `attacker` after an attack roll that scored critical hits. */
export function onCritHits(
  ctx: StepCtx,
  attacker: UnitState,
  target: UnitState,
  mode: 'shoot' | 'fight',
): void {
  for (const eff of [...effectsOnUnit(ctx.s, attacker.id)]) {
    REGISTRY.get(eff.id)?.effectOnCritHits?.(ctx, eff, attacker, target, mode);
  }
}

let saveCache: AbilityDefinition[] | undefined;

/** True when an ability stops `unit` being destroyed by damage now (Loyal Unto Death). */
export function savedFromDestruction(ctx: StepCtx, unit: UnitState): boolean {
  saveCache ??= [...REGISTRY.values()].filter((d) => d.saveFromDestruction);
  return saveCache.some((d) => d.saveFromDestruction!(ctx, unit));
}

/**
 * The dice `target` rolls for each of its models slain by a combat attack, each hurting on 5+, or
 * on `on`+ when given.
 */
export function slainRetaliationDice(
  scenario: Scenario,
  state: GameState,
  target: UnitState,
): { dice: number; on?: number; source: string }[] {
  const out: { dice: number; on?: number; source: string }[] = [];
  for (const eff of effectsOnUnit(state, target.id)) {
    const def = REGISTRY.get(eff.id);
    const n = def?.effectSlainDice?.(eff, target, scenario, state) ?? 0;
    if (def && n > 0) out.push({ dice: n, source: def.name });
  }
  for (const a of abilitiesOf(scenario, target)) {
    const def = REGISTRY.get(a.id);
    const own = def?.slainDice?.(target, scenario, state);
    if (def && own && own.dice > 0) out.push({ ...own, source: def.name });
  }
  return out;
}

/** The number of dice rolled for `unit`'s charge rolls: 2, or fewer (Heartseekers), at least 1. */
export function chargeDiceCount(scenario: Scenario, state: GameState, unit: UnitState): 1 | 2 {
  return (unitGrants(scenario, state, unit).chargeDiceFewer ?? 0) > 0 ? 1 : 2;
}

/** Mortal damage the abilities of `target` inflict on its attacker for these save rolls. */
export function saveRetaliation(
  scenario: Scenario,
  target: UnitState,
  mode: 'shoot' | 'fight',
  saveDice: readonly number[],
): { amount: number; source: string } | null {
  for (const a of abilitiesOf(scenario, target)) {
    const def = REGISTRY.get(a.id);
    const n = def?.saveRetaliation?.(mode, saveDice) ?? 0;
    if (def && n > 0) return { amount: n, source: def.name };
  }
  return null;
}

/** The same from abilities and effects that need the game to answer, for combat attacks only. */
export function saveRollRetaliation(
  ctx: StepCtx,
  target: UnitState,
  saveDice: readonly number[],
): { amount: number; source: string }[] {
  const out: { amount: number; source: string }[] = [];
  for (const a of abilitiesOf(ctx.scenario, target)) {
    const def = REGISTRY.get(a.id);
    const n = def?.saveRollsHurt?.(ctx, target, saveDice) ?? 0;
    if (def && n > 0) out.push({ amount: n, source: def.name });
  }
  for (const eff of effectsOnUnit(ctx.s, target.id)) {
    const def = REGISTRY.get(eff.id);
    const n = def?.effectSaveRollsHurt?.(ctx, eff, target, saveDice) ?? 0;
    if (def && n > 0) out.push({ amount: n, source: def.name });
  }
  for (const eff of ctx.s.effects ?? []) {
    const def = REGISTRY.get(eff.id);
    const n = def?.effectAuraSaveRollsHurt?.(ctx, eff, target, saveDice) ?? 0;
    if (def && n > 0) out.push({ amount: n, source: def.name });
  }
  return out;
}

/** The units `attacker` can pick to fight, once its own abilities have had their say. */
export function pickableToFight(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  targets: UnitState[],
): UnitState[] {
  let left = targets;
  for (const a of abilitiesOf(scenario, attacker)) {
    left = REGISTRY.get(a.id)?.fightTargets?.(scenario, state, left) ?? left;
  }
  for (const eff of effectsOnUnit(state, attacker.id)) {
    left = REGISTRY.get(eff.id)?.effectFightTargets?.(eff, attacker, left, scenario, state) ?? left;
  }
  return left;
}

/** The units of `fighters`, one army's, that can be picked now (Aqshian Sea Nettles). */
export function fightingFirst(state: GameState, fighters: UnitState[]): UnitState[] {
  if (!state.effects?.length) return fighters;
  const first = fighters.filter((u) =>
    effectsOnUnit(state, u.id).some((eff) => REGISTRY.get(eff.id)?.effectFightsFirst),
  );
  return first.length > 0 ? first : fighters;
}

/** Whether the negative hit and wound modifiers of the attack `sit` are ignored (Adherent of Kir-Nadarr). */
export const ignoresNegativeHitWound = (
  scenario: Scenario,
  state: GameState,
  sit: AttackSituation,
): boolean =>
  (state.effects ?? []).some((eff) =>
    REGISTRY.get(eff.id)?.effectIgnoresNegativeHitWound?.(eff, sit, scenario, state),
  );

type RollKind = 'cast' | 'chant' | 'unbind' | 'banish';

/** Units of `actor`'s army that may react to its roll with each roll reaction, by ability. */
function rollReactors(
  scenario: Scenario,
  state: GameState,
  actor: UnitState,
  kind: RollKind,
  declared?: string,
): { def: AbilityDefinition; holder: UnitState }[] {
  const out: { def: AbilityDefinition; holder: UnitState }[] = [];
  // Battle traits used by the unit making the roll (Destined Arcana).
  for (const t of scenario.armies[actor.owner].battleTraits) {
    const def = REGISTRY.get(t.id);
    const r = def?.rollReaction;
    if (!def?.traitRollReaction || !r || !r.kinds.includes(kind)) continue;
    if (r.offer(scenario, state, actor, actor, declared)) out.push({ def, holder: actor });
  }
  for (const holder of Object.values(state.units)) {
    if (holder.owner !== actor.owner || holder.status !== 'battlefield') continue;
    for (const a of abilitiesOf(scenario, holder)) {
      const def = REGISTRY.get(a.id);
      const r = def?.rollReaction;
      if (!def || !r || !r.kinds.includes(kind)) continue;
      if (r.offer(scenario, state, holder, actor, declared)) out.push({ def, holder });
    }
  }
  return out;
}

/**
 * The roll reactions (`pack` options) `actor`'s army may take as it declares a casting or
 * chanting roll; `unit` is the holder. Each ability is offered once per roll.
 */
export function rollReactionOptions(
  scenario: Scenario,
  state: GameState,
  actor: UnitState,
  kind: 'cast' | 'chant' | 'banish',
  taken: readonly { abilityId?: string }[] = [],
  /** The Spell or Prayer ability declared. */
  declared?: string,
): ReactionOption[] {
  const seen = new Set(taken.map((t) => baseRollReactionId(t.abilityId ?? '')));
  // A roll set to a value cannot be modified or re-rolled: nothing more is offered for it.
  if ([...seen].some((id) => rollSetTo(id) !== undefined)) return [];
  const out: ReactionOption[] = [];
  for (const { def, holder } of rollReactors(scenario, state, actor, kind, declared)) {
    if (seen.has(def.id)) continue;
    seen.add(def.id);
    const r = def.rollReaction!;
    if (r.amounts) {
      // One option for each amount (`abilityId#amount`), e.g. how many fate points to spend.
      for (const n of r.amounts(scenario, state, holder, actor)) {
        out.push({
          ability: 'pack',
          abilityId: `${def.id}${AMOUNT_SEP}${n}`,
          name: r.amountLabel ? r.amountLabel(n) : `${def.name} (${n})`,
          unit: holder.id,
          cost: 0,
        });
      }
      continue;
    }
    out.push({ ability: 'pack', abilityId: def.id, name: def.name, unit: holder.id, cost: 0 });
  }
  return out;
}

/** Separates a roll reaction's id from the amount picked (`abilityId#amount`). */
const AMOUNT_SEP = '#';

/** The roll reaction's own id, without the amount picked. */
export function baseRollReactionId(id: string): string {
  const i = id.indexOf(AMOUNT_SEP);
  return i < 0 ? id : id.slice(0, i);
}

/** The value roll reaction `id` sets the roll to (Tome of Scorched Insight: 12), if it does. */
export const rollSetTo = (id: string): number | undefined =>
  REGISTRY.get(baseRollReactionId(id))?.rollReaction?.fixedRoll;

/** The roll reactions an unbinder may take with its unbind (`unit` is the unbinder). */
export function unbindReactionOptions(
  scenario: Scenario,
  state: GameState,
  unbinder: UnitState,
): ReactionOption[] {
  const seen = new Set<string>();
  const out: ReactionOption[] = [];
  for (const { def } of rollReactors(scenario, state, unbinder, 'unbind')) {
    if (seen.has(def.id)) continue;
    seen.add(def.id);
    out.push({
      ability: 'pack',
      abilityId: def.id,
      name: `Unbind with ${def.name}`,
      unit: unbinder.id,
      cost: 0,
    });
  }
  return out;
}

/** Uses roll reaction `abilityId` for `actor`'s roll; the bonus to the roll, or null if it cannot. */
export function useRollReaction(
  ctx: StepCtx,
  abilityId: string,
  actor: UnitState,
  kind: RollKind,
  holderId?: UnitId,
  /** The Spell or Prayer ability declared. */
  declared?: string,
): number | null {
  const base = baseRollReactionId(abilityId);
  const found = rollReactors(ctx.scenario, ctx.s, actor, kind, declared).find(
    (r) => r.def.id === base && (!holderId || r.holder.id === holderId),
  );
  if (!found) return null;
  const r = found.def.rollReaction!;
  if (!r.amounts) {
    return base === abilityId ? r.use(ctx, found.holder, actor, undefined, declared) : null;
  }
  const amount = Number(abilityId.slice(base.length + AMOUNT_SEP.length));
  if (!r.amounts(ctx.scenario, ctx.s, found.holder, actor).includes(amount)) return null;
  return r.use(ctx, found.holder, actor, amount, declared);
}

export function effectsOnUnit(state: GameState, unitId: UnitId): ActiveEffect[] {
  return (state.effects ?? []).filter((e) => e.targetUnit === unitId);
}

export function legalTargetsForSpec(
  scenario: Scenario,
  state: GameState,
  source: UnitState,
  spec: AbilityTargetSpec,
): UnitState[] {
  const candidates: UnitState[] =
    spec.side === 'friendly'
      ? unitsOf(state, source.owner)
      : spec.side === 'enemy'
        ? unitsOf(state, opponent(source.owner))
        : [...unitsOf(state, 0), ...unitsOf(state, 1)];

  return candidates.filter((target) => {
    const tp = profileOf(scenario, target);
    if (tp.isFactionTerrain && !spec.allowFactionTerrain) return false;
    if (spec.keywords) {
      for (const kw of spec.keywords) {
        if (!hasKeyword(scenario, target, kw)) return false;
      }
    }
    if (spec.excludeKeywords) {
      for (const kw of spec.excludeKeywords) {
        if (hasKeyword(scenario, target, kw)) return false;
      }
    }
    if (spec.filter && !spec.filter(scenario, state, source, target)) return false;

    if (reachedByRange(scenario, state, source, target, spec)) return true;

    if (spec.allowCreepingOvergrowth) {
      return reachedThroughOvergrowth(scenario, state, source, target, spec);
    }
    return false;
  });
}

/**
 * The range branch of a targeted spell, prayer or ability: within (or wholly within) the printed
 * range of the caster, and visible to it (every such printed text says "visible"; owner's
 * ruling I75, 2026-11-18).
 */
function reachedByRange(
  scenario: Scenario,
  state: GameState,
  source: UnitState,
  target: UnitState,
  spec: AbilityTargetSpec,
): boolean {
  const inRange = spec.whollyWithin
    ? unitWhollyWithin(scenario, source, target, spec.range)
    : unitsWithin(scenario, source, target, spec.range);
  return inRange && isUnitVisible(scenario, state, source, target);
}

/**
 * The creeping overgrowth branch ("... or that is wholly within the creeping overgrowth"):
 * it is measured from the overgrowth, not the caster, so it needs no visibility (owner's
 * ruling I75, 2026-11-18, for Sylvaneth spells and prayers measured from the overgrowth).
 *
 * Enrage The Spites has the same structure and is covered by the same ruling (I75).
 */
export function reachedThroughOvergrowth(
  scenario: Scenario,
  state: GameState,
  source: UnitState,
  target: UnitState,
  spec: AbilityTargetSpec,
): boolean {
  return inCreepingOvergrowth(
    scenario,
    state,
    target,
    source.owner,
    spec.creepingOvergrowthWholly ?? Boolean(spec.whollyWithin),
  );
}

/** `abilitiesOf` a unit with enhancements: one list for as long as its profile's is the same. */
const enhancedAbilities = new WeakMap<
  readonly object[],
  { own: readonly { id: string }[]; all: readonly { id: string }[] }
>();

/** Every ability of `unit`: its warscroll's and those of the enhancements it carries. */
export function abilitiesOf(scenario: Scenario, unit: UnitState): readonly { id: string }[] {
  const profile = profileOf(scenario, unit);
  const army = scenario.armies[unit.owner].units[unit.armyIndex];
  if (!army || unit.enhancementsLost || army.enhancements.length === 0) return profile.abilities;
  const enhancements = unit.artefactOff ? otherThanArtefacts(army.enhancements) : army.enhancements;
  const known = enhancedAbilities.get(enhancements);
  const count = profile.abilities.length + enhancements.length;
  if (known?.own === profile.abilities && known.all.length === count) return known.all;
  const all = [...profile.abilities, ...enhancements.map((e) => e.ability)];
  enhancedAbilities.set(enhancements, { own: profile.abilities, all });
  return all;
}

type Enhancements = Scenario['armies'][0]['units'][number]['enhancements'];
const artefactsOut = new WeakMap<Enhancements, Enhancements>();
/** A unit's enhancements without its artefact of power (Arcane Nullification). */
function otherThanArtefacts(all: Enhancements): Enhancements {
  let rest = artefactsOut.get(all);
  if (!rest) {
    rest = all.filter((e) => !/artefact/i.test(e.group));
    artefactsOut.set(all, rest);
  }
  return rest;
}

/**
 * The grants of the effects on `unit` alone: cheaper than `unitGrants`, for the grants only an
 * effect gives (Dead for Innumerable Ages: `onlyMagicAbilities`, `ignorableByEnemies`).
 */
export function effectOnlyGrants(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): Partial<UnitGrants> {
  const grants: UnitGrants = { keywords: [], chargeRollModifier: 0 };
  for (const eff of state.effects ?? []) {
    if (eff.targetUnit !== unit.id || ignoredEffect(scenario, state, eff, unit)) continue;
    const def = REGISTRY.get(eff.id);
    if (def?.effectGrants) mergeGrants(grants, def.effectGrants(eff, unit, scenario, state));
  }
  return grants;
}

export function unitGrants(scenario: Scenario, state: GameState, unit: UnitState): UnitGrants {
  const grants: UnitGrants = {
    keywords: [],
    chargeRollModifier: 0,
  };
  const profile = profileOf(scenario, unit);
  if (profile.ward !== null && profile.ward !== undefined) {
    grants.ward = profile.ward;
  }

  for (const ab of abilitiesOf(scenario, unit)) {
    const def = REGISTRY.get(ab.id);
    if (def?.passiveGrants) {
      mergeGrants(grants, def.passiveGrants(unit, scenario, state));
    }
  }

  for (const def of traitsOfArmy(scenario, unit.owner)) {
    if (def.battleTraitGrants) {
      mergeGrants(grants, def.battleTraitGrants(unit, scenario, state));
    }
  }

  const auras = auraDefinitions();
  if (auras.length > 0 && unit.status === 'battlefield') {
    for (const id of state.unitOrder) {
      const source = state.units[id]!;
      if (source.status !== 'battlefield') continue;
      for (const def of aurasCarried(auras, abilitiesOf(scenario, source))) {
        mergeGrants(grants, def.auraGrants!(source, unit, scenario, state));
      }
    }
  }

  for (const eff of effectsOnUnit(state, unit.id)) {
    const def = REGISTRY.get(eff.id);
    if (def?.effectGrants && !ignoredEffect(scenario, state, eff, unit)) {
      mergeGrants(grants, def.effectGrants(eff, unit, scenario, state));
    }
  }
  for (const eff of state.effects ?? []) {
    const def = REGISTRY.get(eff.id);
    if (def?.effectAuraGrants && !ignoredEffect(scenario, state, eff, unit)) {
      mergeGrants(grants, def.effectAuraGrants(eff, unit, scenario, state));
    }
  }

  if (unit.status === 'battlefield') {
    const late = lateAuraDefinitions();
    if (late.length > 0) {
      const current: UnitGrants = { ...grants, keywords: [...grants.keywords] };
      for (const id of state.unitOrder) {
        const source = state.units[id]!;
        if (source.status !== 'battlefield') continue;
        for (const def of aurasCarried(late, abilitiesOf(scenario, source))) {
          mergeGrants(grants, def.lateAuraGrants!(source, unit, scenario, state, current));
        }
      }
    }
  }

  // Dreaded Far and Wide: negative modifiers to charge rolls and to their dice are ignored.
  if (grants.ignoreNegativeCharge) {
    grants.chargeRollModifier -= grants.chargeRollPenalty ?? 0;
    delete grants.chargeRollPenalty;
    delete grants.chargeDiceFewer;
  }
  // Ironshell Barnacles: negative modifiers to run and charge rolls are ignored.
  if (grants.ignoreNegativeMoveRolls) {
    grants.chargeRollModifier -= grants.chargeRollPenalty ?? 0;
    grants.runRollModifier = (grants.runRollModifier ?? 0) - (grants.runRollPenalty ?? 0);
    delete grants.chargeRollPenalty;
    delete grants.runRollPenalty;
  }

  return grants;
}

const weaponTraitCache = new WeakMap<
  Scenario,
  readonly [readonly AbilityDefinition[], readonly AbilityDefinition[]]
>();

/** Each army's battle traits that change its units' weapons (`battleTraitWeaponFor`). */
function weaponTraits(
  scenario: Scenario,
): readonly [readonly AbilityDefinition[], readonly AbilityDefinition[]] {
  let traits = weaponTraitCache.get(scenario);
  if (!traits) {
    const of = (player: 0 | 1): AbilityDefinition[] =>
      scenario.armies[player].battleTraits.flatMap((t) => {
        const def = REGISTRY.get(t.id);
        return def?.battleTraitWeaponFor ? [def] : [];
      });
    traits = [of(0), of(1)];
    weaponTraitCache.set(scenario, traits);
  }
  return traits;
}

/** The weapon as `unit` uses it, after the passive abilities that change a characteristic. */
export function abilityWeapon(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  weapon: Weapon,
): Weapon {
  let out = weapon;
  for (const ab of profileOf(scenario, unit).abilities) {
    const def = REGISTRY.get(ab.id);
    if (def?.weaponFor) out = def.weaponFor(unit, out, scenario, state);
  }
  for (const def of weaponTraits(scenario)[unit.owner]) {
    out = def.battleTraitWeaponFor!(unit, out, scenario, state);
  }
  if (effectWeaponCount > 0) {
    for (const eff of state.effects ?? []) {
      const def = REGISTRY.get(eff.id);
      if (!def?.effectWeaponFor || ignoredEffect(scenario, state, eff, unit)) continue;
      out = def.effectWeaponFor(eff, unit, out, scenario, state);
    }
  }
  // Jade Abjuration: at most 1 attack for the weapons of enemy manifestations near its target.
  if (
    unit.isManifestation &&
    (out.attacks.n > 0 || out.attacks.plus > 1) &&
    spellShielded(scenario, state, unit, unit.owner)
  ) {
    out = { ...out, attacks: { n: 0, sides: 0, plus: 1 } };
  }
  return out;
}

/**
 * The effect that gives `unit`'s next casting or chanting roll an extra dice (`extraRollDie`),
 * or undefined.
 */
export function extraRollDieEffect(state: GameState, unit: UnitState): ActiveEffect | undefined {
  return (state.effects ?? []).find(
    (e) => e.targetUnit === unit.id && REGISTRY.get(e.id)?.extraRollDie === true,
  );
}

/** Uses up an `extraRollDie` effect. */
export function spendEffect(state: GameState, effect: ActiveEffect): void {
  state.effects = (state.effects ?? []).filter((e) => e !== effect);
}

/** Added to `unit`'s casting and chanting rolls by its grants (Blessing of Clarity). */
export function castingBonusOf(scenario: Scenario, state: GameState, unit: UnitState): number {
  return unitGrants(scenario, state, unit).castingBonus ?? 0;
}

/** Marks the once-per-turn casting or chanting re-roll as used, in `unit.abilitiesUsed`. */
export const CAST_OR_CHANT_REROLL_MARK = 'cast-or-chant-reroll';

/**
 * The name of the ability that lets `unit` re-roll 1 casting or chanting roll now, or null when
 * it has none or has used it this turn.
 */
export function castOrChantRerollOf(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): string | null {
  if ((unit.abilitiesUsed ?? []).includes(CAST_OR_CHANT_REROLL_MARK)) return null;
  return unitGrants(scenario, state, unit).castOrChantReroll ?? null;
}

/**
 * `defence` with the unit's "unmodified save rolls of X+ cannot fail" (Brass Flesh) added; the
 * same object when it has none.
 */
export function saveCannotFail<T extends { save: number }>(
  defence: T,
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): T & { saveCannotFailOn?: number } {
  const { saveCannotFailOn: on, saveCharacteristic } = unitGrants(scenario, state, unit);
  // Fortitude of the Earth: a better Save characteristic than the warscroll's.
  const better = saveCharacteristic !== undefined && saveCharacteristic < defence.save;
  if (on === undefined && !better) return defence;
  return {
    ...defence,
    ...(better ? { save: saveCharacteristic } : {}),
    ...(on === undefined ? {} : { saveCannotFailOn: on }),
  };
}

/** `unit`'s Save characteristic now: its warscroll's, or a better one an ability gives it. */
export const saveOf = (scenario: Scenario, state: GameState, unit: UnitState): number =>
  Math.min(
    profileOf(scenario, unit).save,
    unitGrants(scenario, state, unit).saveCharacteristic ?? 7,
  );

/** The modifier added to each ward roll `unit` makes (an aura's penalty is negative). */
export function wardRollModifier(scenario: Scenario, state: GameState, unit: UnitState): number {
  return unitGrants(scenario, state, unit).wardRollModifier ?? 0;
}

const hasAny = (o: object): boolean => {
  for (const _ in o) return true;
  return false;
};

function mergeGrants(into: UnitGrants, add: Partial<UnitGrants>): void {
  // Most grants say no by returning nothing.
  if (!hasAny(add)) return;
  if (add.maxMove !== undefined) into.maxMove = Math.min(into.maxMove ?? Infinity, add.maxMove);
  if (add.ward !== undefined) {
    into.ward = into.ward === undefined ? add.ward : Math.min(into.ward, add.ward);
  }
  if (add.disableWard) into.disableWard = true;
  if (add.keywords) {
    for (const kw of add.keywords) {
      if (!into.keywords.includes(kw)) into.keywords.push(kw);
    }
  }
  if (add.runAndShoot) into.runAndShoot = true;
  if (add.runAndCharge) into.runAndCharge = true;
  if (add.cannotRun) into.cannotRun = true;
  if (add.ignoreSaveModifiers) into.ignoreSaveModifiers = true;
  if (add.ignoreNegativeSaveModifiers) into.ignoreNegativeSaveModifiers = true;
  if (add.ignorePositiveSaveModifiers) into.ignorePositiveSaveModifiers = true;
  if (add.cannotMove) into.cannotMove = true;
  if (add.onlyMagicAbilities) into.onlyMagicAbilities = true;
  if (add.ignorableByEnemies) into.ignorableByEnemies = true;
  if (add.chantingBonus) into.chantingBonus = (into.chantingBonus ?? 0) + add.chantingBonus;
  if (add.cannotRetreat) into.cannotRetreat = true;
  if (add.ignoreNegativeControlScore) into.ignoreNegativeControlScore = true;
  if (add.pileInPenalty) into.pileInPenalty = (into.pileInPenalty ?? 0) + add.pileInPenalty;
  if (add.pileInBonus) into.pileInBonus = (into.pileInBonus ?? 0) + add.pileInBonus;
  if (add.wardRollModifier) {
    into.wardRollModifier = (into.wardRollModifier ?? 0) + add.wardRollModifier;
  }
  if (add.moveBonus) into.moveBonus = (into.moveBonus ?? 0) + add.moveBonus;
  if (add.chargeRollModifier) {
    into.chargeRollModifier += add.chargeRollModifier;
    if (add.chargeRollModifier < 0) {
      into.chargeRollPenalty = (into.chargeRollPenalty ?? 0) + add.chargeRollModifier;
    }
  }
  if (add.retreatAndShoot) into.retreatAndShoot = true;
  if (add.noRetreatDamage) into.noRetreatDamage = true;
  if (add.chargeMatchHighest) into.chargeMatchHighest = true;
  if (add.ignoreEnemyHitWoundPenalties) into.ignoreEnemyHitWoundPenalties = true;
  if (add.eruptionSixesImmune) into.eruptionSixesImmune = true;
  if (add.chargeInCombat) into.chargeInCombat = true;
  if (add.cannotCharge) into.cannotCharge = true;
  if (add.coldFury) into.coldFury = true;
  if (add.eruptionSixesThree) into.eruptionSixesThree = true;
  if (add.saveCannotFailOn) {
    into.saveCannotFailOn = Math.min(into.saveCannotFailOn ?? 7, add.saveCannotFailOn);
  }
  if (add.runRollModifier) {
    into.runRollModifier = (into.runRollModifier ?? 0) + add.runRollModifier;
    if (add.runRollModifier < 0) {
      into.runRollPenalty = (into.runRollPenalty ?? 0) + add.runRollModifier;
    }
  }
  if (add.runReroll) into.runReroll = add.runReroll;
  if (add.halvesMoveRolls) into.halvesMoveRolls = add.halvesMoveRolls;
  if (add.ignoreNegativeMoveRolls) into.ignoreNegativeMoveRolls = true;
  if (add.shotOnlyWithin) {
    into.shotOnlyWithin = Math.min(into.shotOnlyWithin ?? Infinity, add.shotOnlyWithin);
  }
  if (add.notTargetableByEnemyAttacks) into.notTargetableByEnemyAttacks = true;
  if (add.noMiscastDamageFor) {
    into.noMiscastDamageFor = [...(into.noMiscastDamageFor ?? []), ...add.noMiscastDamageFor];
  }
  if (add.retreatAndCharge) into.retreatAndCharge = true;
  if (add.noFightThroughThePain) into.noFightThroughThePain = true;
  if (add.cannotBeSetUpElsewhere) into.cannotBeSetUpElsewhere = true;
  if (add.castingRollD3) into.castingRollD3 = add.castingRollD3;
  if (add.castMatchHighest) into.castMatchHighest = add.castMatchHighest;
  if (add.freeCommands) {
    into.freeCommands = [...new Set([...(into.freeCommands ?? []), ...add.freeCommands])];
  }
  if (add.redeployAfterSetUp) into.redeployAfterSetUp = true;
  if (add.powerThroughUncharged) into.powerThroughUncharged = true;
  if (add.rallyInCombat) into.rallyInCombat = true;
  if (add.leashedFury) into.leashedFury = true;
  if (add.saveCharacteristic) {
    into.saveCharacteristic = Math.min(into.saveCharacteristic ?? 7, add.saveCharacteristic);
  }
  if (add.painRoll) into.painRoll = Math.min(into.painRoll ?? 7, add.painRoll);
  if (add.castingBonus) into.castingBonus = (into.castingBonus ?? 0) + add.castingBonus;
  if (add.castOrChantReroll) into.castOrChantReroll = add.castOrChantReroll;
  if (add.chargeReroll) into.chargeReroll = add.chargeReroll;
  if (add.redeployMinimum) {
    into.redeployMinimum = Math.max(into.redeployMinimum ?? 0, add.redeployMinimum);
  }
  if (add.runMinimum) into.runMinimum = Math.max(into.runMinimum ?? 0, add.runMinimum);
  if (add.chargeDiceFewer) {
    into.chargeDiceFewer = Math.max(into.chargeDiceFewer ?? 0, add.chargeDiceFewer);
  }
  if (add.chargeExtraDie) into.chargeExtraDie = add.chargeExtraDie;
  if (add.chargeDieReroll) into.chargeDieReroll = add.chargeDieReroll;
  if (add.castingRollBonus) {
    into.castingRollBonus = (into.castingRollBonus ?? 0) + add.castingRollBonus;
  }
  if (add.summonCastingBonus) {
    into.summonCastingBonus = (into.summonCastingBonus ?? 0) + add.summonCastingBonus;
  }
  if (add.banishBonus) into.banishBonus = (into.banishBonus ?? 0) + add.banishBonus;
  if (add.unbindBonus) into.unbindBonus = (into.unbindBonus ?? 0) + add.unbindBonus;
  if (add.miscastUpTo) into.miscastUpTo = Math.max(into.miscastUpTo ?? 0, add.miscastUpTo);
  if (add.extraRallyRolls) {
    into.extraRallyRolls = Math.max(into.extraRallyRolls ?? 0, add.extraRallyRolls);
  }
  if (add.rallyPointsD3) into.rallyPointsD3 = true;
  if (add.cannotBeBanished) into.cannotBeBanished = true;
  if (add.setUpExclusion) {
    const was = into.setUpExclusion;
    into.setUpExclusion = {
      range: Math.max(was?.range ?? 0, add.setUpExclusion.range),
      units: (was?.units ?? false) || add.setUpExclusion.units,
    };
  }
  if (add.magicWard) into.magicWard = Math.min(into.magicWard ?? 7, add.magicWard);
  if (add.notTargetableByEnemyShootingOrSpells) into.notTargetableByEnemyShootingOrSpells = true;
  if (add.chantRerollOnes) into.chantRerollOnes = add.chantRerollOnes;
  if (add.cannotUseCommands) into.cannotUseCommands = true;
  if (add.ignorePositiveControlScore) into.ignorePositiveControlScore = true;
  if (add.cannotBeHealed) into.cannotBeHealed = true;
  if (add.castsAfterMiscast) into.castsAfterMiscast = true;
  if (add.extraRallyPoints) {
    into.extraRallyPoints = (into.extraRallyPoints ?? 0) + add.extraRallyPoints;
  }
  if (add.unmodifiedWoundsFailUpTo) {
    into.unmodifiedWoundsFailUpTo = Math.max(
      into.unmodifiedWoundsFailUpTo ?? 0,
      add.unmodifiedWoundsFailUpTo,
    );
  }
  if (add.weaponAbilitiesOff) into.weaponAbilitiesOff = true;
  if (add.weaponWardPenalty) {
    const merged = { ...(into.weaponWardPenalty ?? {}) };
    for (const [w, v] of Object.entries(add.weaponWardPenalty)) merged[w] = (merged[w] ?? 0) + v;
    into.weaponWardPenalty = merged;
  }
  if (add.unmodifiedHitsFailUpTo) {
    into.unmodifiedHitsFailUpTo = Math.max(
      into.unmodifiedHitsFailUpTo ?? 0,
      add.unmodifiedHitsFailUpTo,
    );
  }
  if (add.ignoreNegativeHitWound) into.ignoreNegativeHitWound = true;
  if (add.ignoreNegativeCombatHitWound) into.ignoreNegativeCombatHitWound = true;
  if (add.ignoreNegativeShootingHitWound) into.ignoreNegativeShootingHitWound = true;
  if (add.ignorePositiveHitWound) into.ignorePositiveHitWound = true;
  if (add.ignorePositiveHit) into.ignorePositiveHit = true;
  if (add.ignoreNegativeCharge) into.ignoreNegativeCharge = true;
  if (add.spellWard) into.spellWard = Math.min(into.spellWard ?? 7, add.spellWard);
  if (add.miscastOnLowPair) into.miscastOnLowPair = add.miscastOnLowPair;
  if (add.chantFailsOnTwo) into.chantFailsOnTwo = add.chantFailsOnTwo;
  if (add.chargeDiscardDie) into.chargeDiscardDie = add.chargeDiscardDie;
}

/**
 * Whether a model of `owner`'s set up at `fp` is too close to an enemy unit that bars set-ups
 * near it (Aura of Agony). `manifestation` is true for a manifestation.
 */
export function setUpExcluded(
  scenario: Scenario,
  state: GameState,
  owner: PlayerId,
  manifestation: boolean,
  fp: Footprint,
): boolean {
  return setUpExclusionTest(scenario, state, owner, manifestation)(fp);
}

/**
 * `setUpExcluded` for many footprints in the same state: the enemy units' zones are worked out
 * once, not once per footprint (placement searches test hundreds of positions).
 */
export function setUpExclusionTest(
  scenario: Scenario,
  state: GameState,
  owner: PlayerId,
  manifestation: boolean,
): (fp: Footprint) => boolean {
  const zones: { range: number; fps: Footprint[] }[] = [];
  for (const source of unitsOf(state, owner === 0 ? 1 : 0)) {
    const zone = unitGrants(scenario, state, source).setUpExclusion;
    if (!zone || (!manifestation && !zone.units)) continue;
    zones.push({ range: zone.range, fps: unitFootprints(scenario, source) });
  }
  if (zones.length === 0) return () => false;
  return (fp) => {
    for (const zone of zones) {
      for (const sfp of zone.fps) {
        if (footprintGap(fp, sfp) <= zone.range + DIST_EPS) return true;
      }
    }
    return false;
  };
}

const magicNames = new WeakMap<Scenario, Set<string>>();

/**
 * Whether mortal damage with this `source` comes from a Spell or Prayer ability or from an
 * ability of a manifestation, matched by the ability's name (I194).
 */
export function isMagicDamageSource(scenario: Scenario, source: string): boolean {
  let names = magicNames.get(scenario);
  if (!names) {
    names = new Set<string>();
    for (const army of scenario.armies) {
      for (const a of army.spellLore?.abilities ?? []) names.add(a.name);
      for (const a of army.prayerLore?.abilities ?? []) names.add(a.name);
    }
    for (const profile of Object.values(scenario.profiles)) {
      for (const a of profile.abilities) {
        if (profile.isManifestation || a.kind === 'spell' || a.kind === 'prayer') names.add(a.name);
      }
    }
    magicNames.set(scenario, names);
  }
  return names.has(source);
}

const spellNames = new WeakMap<Scenario, Set<string>>();

/**
 * Whether damage with this `source` comes from a Spell ability or from an ability of a
 * manifestation (not a prayer), matched by the ability's name (Blood Marked).
 */
export function isSpellDamageSource(scenario: Scenario, source: string): boolean {
  let names = spellNames.get(scenario);
  if (!names) {
    names = new Set<string>();
    for (const army of scenario.armies) {
      for (const a of army.spellLore?.abilities ?? []) names.add(a.name);
    }
    for (const profile of Object.values(scenario.profiles)) {
      for (const a of profile.abilities) {
        if (profile.isManifestation || a.kind === 'spell') names.add(a.name);
      }
    }
    spellNames.set(scenario, names);
  }
  return names.has(source);
}

export function effectiveWard(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): number | undefined {
  const g = unitGrants(scenario, state, unit);
  return g.disableWard ? undefined : g.ward;
}

/** Whether an effect on `unit` takes `keyword` away from it (Trapped!: no FLY). */
function keywordRemoved(state: GameState, unit: UnitState, keyword: string): boolean {
  if (removeKeywordCount === 0 || !state.effects || state.effects.length === 0) return false;
  for (const eff of state.effects) {
    if (eff.targetUnit !== unit.id) continue;
    if (REGISTRY.get(eff.id)?.effectRemovesKeywords?.includes(keyword)) return true;
  }
  return false;
}

export function hasEffectiveKeyword(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  keyword: string,
): boolean {
  if (keywordRemoved(state, unit, keyword)) return false;
  if (hasKeyword(scenario, unit, keyword)) return true;
  return unitGrants(scenario, state, unit).keywords.includes(keyword);
}

/** Whether `unit` has any of `keywords`, its own or granted (works out its grants once). */
export function hasAnyEffectiveKeyword(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  keywords: readonly string[],
): boolean {
  const kept =
    removeKeywordCount === 0 ? keywords : keywords.filter((kw) => !keywordRemoved(state, unit, kw));
  if (kept.some((kw) => hasKeyword(scenario, unit, kw))) return true;
  const granted = unitGrants(scenario, state, unit).keywords;
  return kept.some((kw) => granted.includes(kw));
}

/**
 * Strike order tier for `unit` in the combat phase.
 * If a unit has both STRIKE-FIRST and STRIKE-LAST, they cancel out and the unit fights in the
 * normal tier (Core Rules 19.0).
 */
export function strikeOrder(scenario: Scenario, state: GameState, unit: UnitState): FightTier {
  let first = hasKeyword(scenario, unit, 'STRIKE-FIRST');
  let last = hasKeyword(scenario, unit, 'STRIKE-LAST');
  if (!first || !last) {
    const granted = unitGrants(scenario, state, unit).keywords;
    first ||= granted.includes('STRIKE-FIRST');
    last ||= granted.includes('STRIKE-LAST');
  }
  if (first && !last) return 'strikeFirst';
  if (last && !first) return 'strikeLast';
  return 'normal';
}

export function abilityAttackModifiers(
  scenario: Scenario,
  state: GameState,
  sit: AttackSituation,
): Modifier[] {
  const out: Modifier[] = [];

  // Attack-flag bridges onto registered command definitions. All-out Attack applies only to
  // the attacks it was bought for (the `resolve` frame's flag), never to later attacks.
  if (sit.allOutAttack) {
    const def = REGISTRY.get('allOutAttack');
    if (def?.effectModifiers) {
      out.push(
        ...def.effectModifiers(
          {
            id: 'allOutAttack',
            name: 'All-out Attack',
            sourceUnit: sit.attacker.id,
            targetUnit: sit.attacker.id,
            owner: sit.attacker.owner,
            expires: 'phase',
          },
          sit,
          scenario,
          state,
        ),
      );
    }
  }
  // A unit that used All-out Attack this turn has -1 to its save rolls until the end of the
  // turn (corrected by the owner, 2026-11-11).
  if (sit.target.allOutAttack) {
    out.push({ stat: 'save', value: -1, source: 'All-out Attack' });
  }
  if (sit.allOutDefence) {
    const def = REGISTRY.get('allOutDefence');
    if (def?.effectModifiers) {
      out.push(
        ...def.effectModifiers(
          {
            id: 'allOutDefence',
            name: 'All-out Defence',
            sourceUnit: sit.target.id,
            targetUnit: sit.target.id,
            owner: sit.target.owner,
            expires: 'phase',
          },
          sit,
          scenario,
          state,
        ),
      );
    }
  }
  if (sit.coveringFire) {
    const def = REGISTRY.get('coveringFire');
    if (def?.effectModifiers) {
      out.push(
        ...def.effectModifiers(
          {
            id: 'coveringFire',
            name: 'Covering Fire',
            sourceUnit: sit.attacker.id,
            targetUnit: sit.attacker.id,
            owner: sit.attacker.owner,
            expires: 'attack',
          },
          sit,
          scenario,
          state,
        ),
      );
    }
  }

  for (const ab of abilitiesOf(scenario, sit.target)) {
    const def = REGISTRY.get(ab.id);
    if (def?.defenceModifiers) out.push(...def.defenceModifiers(sit.target, sit, scenario, state));
  }
  for (const ab of abilitiesOf(scenario, sit.attacker)) {
    const def = REGISTRY.get(ab.id);
    if (def?.offenceModifiers)
      out.push(...def.offenceModifiers(sit.attacker, sit, scenario, state));
  }

  // Auras that protect the target's army (Guardian of the Skies): its units on the battlefield.
  const guards = auraDefenceDefinitions();
  if (guards.length > 0) {
    for (const id of state.unitOrder) {
      const source = state.units[id]!;
      if (source.owner !== sit.target.owner || source.status !== 'battlefield') continue;
      for (const def of aurasCarried(guards, abilitiesOf(scenario, source))) {
        out.push(...def.auraDefenceModifiers!(source, sit, scenario, state));
      }
    }
  }

  // Battle traits that modify attacks for an army (Blessings of Khaine).
  for (const def of traitDefinitions()) {
    if (
      def.battleTraitModifiers &&
      (armyHasTrait(scenario, 0, def.id) || armyHasTrait(scenario, 1, def.id))
    ) {
      out.push(...def.battleTraitModifiers(sit, scenario, state));
    }
  }

  // Manifestations that modify every attack near them (Pull of the Nadir).
  if (areaDefinitions().length > 0) {
    for (const id of state.unitOrder) {
      const source = state.units[id]!;
      if (!source.isManifestation || source.status !== 'battlefield') continue;
      for (const ab of profileOf(scenario, source).abilities) {
        const def = REGISTRY.get(ab.id);
        if (def?.areaModifiers) out.push(...def.areaModifiers(source, sit, scenario, state));
      }
    }
  }

  // Faction terrain acts for its army through its abilities (I74): one lookup per attack.
  const terrain = state.units[`${sit.attacker.owner}:terrain`];
  if (terrain && terrain.status === 'battlefield') {
    for (const ab of abilitiesOf(scenario, terrain)) {
      const def = REGISTRY.get(ab.id);
      if (def?.terrainModifiers) out.push(...def.terrainModifiers(terrain, sit, scenario, state));
    }
  }

  for (const eff of state.effects ?? []) {
    // Avoid double-counting if allOutAttack/allOutDefence/coveringFire was also passed via `sit`
    if (
      (eff.id === 'allOutAttack' && sit.allOutAttack) ||
      (eff.id === 'allOutDefence' && sit.allOutDefence) ||
      (eff.id === 'coveringFire' && sit.coveringFire)
    ) {
      continue;
    }
    const def = REGISTRY.get(eff.id);
    if (def?.effectModifiers && !ignoredInAttack(scenario, state, eff, sit)) {
      const mods = def.effectModifiers(eff, sit, scenario, state);
      if (mods.length > 0 && reachesCompanion(scenario, state, def, eff, sit)) {
        for (const m of mods) out.push({ ...m, appliesToCompanion: true });
      } else {
        out.push(...mods);
      }
    }
  }

  return out;
}

/**
 * A rule that lets an effect's modifiers reach Companion weapons too (Expert Beasthandlers: the
 * Seraphon's own spells and prayers). Factions register theirs; the core names none.
 */
export type CompanionMagicRule = (
  scenario: Scenario,
  state: GameState,
  def: AbilityDefinition,
  eff: ActiveEffect,
  sit: AttackSituation,
) => boolean;

const COMPANION_MAGIC: CompanionMagicRule[] = [];

/** Registers a rule under which an effect's modifiers also apply to Companion weapons. */
export function registerCompanionMagic(rule: CompanionMagicRule): void {
  COMPANION_MAGIC.push(rule);
}

function reachesCompanion(
  scenario: Scenario,
  state: GameState,
  def: AbilityDefinition,
  eff: ActiveEffect,
  sit: AttackSituation,
): boolean {
  return COMPANION_MAGIC.some((rule) => rule(scenario, state, def, eff, sit));
}

export function fireTriggers(ctx: StepCtx, window: TriggerWindow, payload: TriggerPayload): void {
  const effects = [...(ctx.s.effects ?? [])];
  for (const eff of effects) {
    const def = REGISTRY.get(eff.id);
    if (def?.triggerWindow === window && def.onTrigger) {
      def.onTrigger(eff, ctx, payload);
    }
  }
}

export { enemiesWithin };
