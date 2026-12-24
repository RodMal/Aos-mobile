import {
  baseFootprint,
  footprintGap,
  footprintGapAtLeast,
  footprintInsidePolygon,
  footprintOuterRadius,
  footprintOverlapsPolygon,
  type Footprint,
} from '../../geom/index.js';
import { canStandOn } from '../../data/battlefield.js';
import { battleplanRules, hasBattleplanRules } from '../../rules/battleplans/index.js';
import { NECROTIC_VORTEX_ID, vortexCast } from './manifestations.js';
import { reapingBonus } from '../../rules/factions/seasons.js';
import {
  hasSupremeMaster,
  isWizard,
  supremeCastBonus,
  supremeUnbindBonus,
} from '../../rules/factions/kroak.js';
import { allocateDamage, applyMortalDamage, destroyUnit, type StepCtx } from '../damage.js';
import {
  hasManifestationAbility,
  passagePortal,
  spendPassage,
  WILD_FORM_IDS,
} from './manifestations.js';
import { roll2D6, rollD3, rollD6, type Ctx } from '../ctx.js';
import { boardPolygon } from '../movement.js';
import { pointFootprint } from '../../geom/measure.js';
import {
  DIST_EPS,
  footprintsDistance,
  footprintWhollyWithin,
  opponent,
  profileOf,
  unitById,
  unitCentre,
  unitFootprints,
  unitsOf,
  unitsWithin,
} from '../query.js';
import {
  IllegalActionError,
  type AbilityOptionKind,
  type Action,
  type Frame,
  type GameState,
  type PlayerId,
  type ReactionOption,
  type Scenario,
  type UnitId,
  type UnitOption,
  type UnitState,
} from '../types.js';
import {
  COATL_REACTION,
  COATL_VALUE,
  castReactionOptions,
  spendCastReaction,
} from '../seraphonActive.js';
import { COATL_FAMILIAR_ID } from './seraphon.js';
import { WYLDWOOD_REVENANTS_ID, chantRerollOptions, spendChantReroll } from '../sylvanethActive.js';
import {
  abilitiesOf,
  addEffect,
  baseRollReactionId,
  ritualPointsBarred,
  enemyMagicDeclared,
  extraRollDieEffect,
  diceCastEffect,
  fixedCastEffect,
  getAbility,
  legalTargetsForSpec,
  spendEffect,
  CAST_OR_CHANT_REROLL_MARK,
  castingBonusOf,
  castOrChantRerollOf,
  rollReactionOptions,
  rollSetTo,
  unbindReactionOptions,
  setUpExclusionTest,
  unitGrants,
  useRollReaction,
  abilityShruggedOff,
  artefactShruggedOff,
  prayerFocuses,
  spellFocus,
  spellFocusOf,
  spellFocusUsedUp,
  unbindFociOf,
  spellRelay,
  spendSpellRelay,
  ownUnbindOptions,
} from './effects.js';
import { castPoint, reserveCast, treatedAsCaster } from './effects.js';
import { packCastReroll, packSpellCast } from '../extensions.js';
import type { AbilityDefinition } from './types.js';

export const UNBIND_RANGE = 30;
export const BANISH_RANGE = 30;

/** Whether `def` has the Unlimited keyword when `caster` uses it. */
export const isUnlimited = (
  scenario: Scenario,
  caster: UnitState,
  def: AbilityDefinition,
): boolean => def.unlimited === true || (def.unlimitedFor?.(caster, scenario) ?? false);

/** The unit's Priest level: its warscroll's, or more while an ability gives it one. */
export function priestLevelOf(scenario: Scenario, unit: UnitState): number {
  const p = profileOf(scenario, unit);
  let level = p.priest ?? 0;
  for (const a of p.abilities) {
    const given = getAbility(a.id)?.priestLevel?.(unit, scenario) ?? 0;
    if (given > level) level = given;
  }
  return level;
}

/** The unit's Wizard level: its warscroll's, or more while an ability gives it one (Ylthari). */
export function wizardLevelOf(scenario: Scenario, unit: UnitState): number {
  const p = profileOf(scenario, unit);
  let level = p.wizard ?? 0;
  for (const a of p.abilities) {
    const given = getAbility(a.id)?.wizardLevel?.(unit, scenario) ?? 0;
    if (given > level) level = given;
  }
  return level;
}

export function remainingPowerLevel(scenario: Scenario, unit: UnitState): number {
  const power =
    Math.max(wizardLevelOf(scenario, unit), priestLevelOf(scenario, unit)) +
    (unit.powerLevelBonus ?? 0);
  return Math.max(
    0,
    power -
      (unit.castsUsed ?? 0) -
      (unit.powerLevelPenalty ?? 0) -
      (unit.powerLevelAuraPenalty ?? 0) -
      warscrollPowerLevelPenalty(scenario, unit),
  );
}

/** What the unit's own warscroll abilities take off its power level now (Battle Damaged). */
function warscrollPowerLevelPenalty(scenario: Scenario, unit: UnitState): number {
  let out = 0;
  for (const a of profileOf(scenario, unit).abilities) {
    const f = getAbility(a.id)?.powerLevelPenalty;
    if (f) out += f(unit);
  }
  return out;
}

/** Place of Power boons that change magic (Core Rules / GHB 2026-27, docs I36). */
function placeOfPowerBoon(state: GameState, unit: UnitState): string | null {
  const eff = (state.effects ?? []).find(
    (e) => e.id === 'place-of-power' && e.targetUnit === unit.id,
  );
  const boon = eff?.data?.['boon'];
  return typeof boon === 'string' ? boon : null;
}

/** Channelled Wrath: +1 to casting and chanting rolls for the hero this turn. */
function channelledWrathBonus(state: GameState, unit: UnitState): number {
  return placeOfPowerBoon(state, unit) === 'channelled_wrath' ? 1 : 0;
}

/** Runes of Spellbreaking: the unit unbinds as if it had Wizard (1), from its power level. */
function unbindsAsWizard(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  // Molten Blessing: an effect gives it Wizard (1) for this ability.
  if (
    (unit.castsUsed ?? 0) < 1 &&
    (state.effects ?? []).some(
      (e) => e.targetUnit === unit.id && getAbility(e.id)?.effectUnbindsAsWizard,
    )
  ) {
    return true;
  }
  const defs = abilitiesOf(scenario, unit).map((ab) => getAbility(ab.id));
  if (remainingPowerLevel(scenario, unit) > 0 && defs.some((d) => d?.unbindsAsWizard)) return true;
  // Brass Collar of Khorne: unbinds as if it had Wizard (N), with no power level of its own.
  const levelOf = (d: (typeof defs)[number]): number =>
    typeof d?.unbindLevel === 'function' ? d.unbindLevel(unit, scenario) : (d?.unbindLevel ?? 0);
  const level = Math.max(0, ...defs.map(levelOf));
  return level > 0 && (unit.castsUsed ?? 0) < level;
}

/** Dizzying Rage: the hero can unbind or banish once this turn, even if it is no wizard. */
function hasDizzyingRage(state: GameState, unit: UnitState): boolean {
  return unit.status === 'battlefield' && placeOfPowerBoon(state, unit) === 'dizzying_rage';
}

/** Uses up the Dizzying Rage boon. Mutates `state`. */
function spendDizzyingRage(state: GameState, unit: UnitState): void {
  state.effects = (state.effects ?? []).filter(
    (e) => !(e.id === 'place-of-power' && e.targetUnit === unit.id),
  );
}

export function canCastSpells(scenario: Scenario, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  return wizardLevelOf(scenario, unit) > 0 && remainingPowerLevel(scenario, unit) > 0;
}

export function canChantPrayers(scenario: Scenario, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  return priestLevelOf(scenario, unit) > 0 && remainingPowerLevel(scenario, unit) > 0;
}

export function canUsePowerLevelAbility(scenario: Scenario, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  return (
    (wizardLevelOf(scenario, unit) > 0 || priestLevelOf(scenario, unit) > 0) &&
    remainingPowerLevel(scenario, unit) > 0
  );
}

export function knownSpellAndSummonIds(
  scenario: Scenario,
  unit: UnitState,
  /** Given, the spells the unit's abilities let it use now count too (Aura of Celennar). */
  state?: GameState,
): string[] {
  const army = scenario.armies[unit.owner];
  const ids: string[] = [];
  for (const a of army.spellLore?.abilities ?? []) ids.push(a.id);
  for (const s of army.manifestationLore?.summons ?? []) ids.push(s.abilityId);
  for (const a of profileOf(scenario, unit).abilities) {
    if (a.kind === 'spell' && !ids.includes(a.id)) ids.push(a.id);
  }
  if (!state) return ids;
  for (const a of profileOf(scenario, unit).abilities) {
    const more = getAbility(a.id)?.knowsSpells?.(scenario, state, unit) ?? [];
    for (const id of more) if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function knownPrayerIds(scenario: Scenario, unit: UnitState): string[] {
  const army = scenario.armies[unit.owner];
  const ids: string[] = [];
  for (const a of army.prayerLore?.abilities ?? []) ids.push(a.id);
  // A manifestation lore whose summons are prayers (Judgements of Khorne) is chanted by Priests.
  for (const m of army.manifestationLore?.summons ?? []) {
    if (getAbility(m.abilityId)?.kind === 'prayer' && !ids.includes(m.abilityId)) {
      ids.push(m.abilityId);
    }
  }
  for (const a of profileOf(scenario, unit).abilities) {
    if (a.kind === 'prayer' && !ids.includes(a.id)) ids.push(a.id);
  }
  return ids;
}

export function manifestationUnitId(owner: PlayerId, warscrollId: string): UnitId {
  return `m:${owner}:${warscrollId}`;
}

export function isManifestationInPlayOrBanished(
  state: GameState,
  owner: PlayerId,
  warscrollId: string,
): boolean {
  if ((state.banishedThisTurn ?? []).includes(warscrollId)) return true;
  const id = manifestationUnitId(owner, warscrollId);
  const existing = state.units[id];
  return Boolean(existing && existing.status === 'battlefield');
}

/** Where a manifestation is set up: its first part, and the others when it has several parts. */
export interface SummonSpot {
  x: number;
  y: number;
  rot: number;
  more?: { x: number; y: number; rot: number }[];
}

/**
 * Memo for `findSummonPlacement`, keyed by everything the search reads: the arguments and the
 * position and status of every model on the battlefield. The search is pure, so a hit returns
 * exactly what a fresh search would; it only saves time (unit options are asked for the same
 * position many times). Bounded, and per scenario.
 */
const summonMemo = new WeakMap<Scenario, Map<string, SummonSpot | null>>();

function summonKey(
  state: GameState,
  caster: UnitState,
  range: number,
  minEnemyGap: number,
  unitId: UnitId,
): string {
  const ash =
    state.ashCloudsLowLying !== undefined ? `|ash=${state.ashCloudsLowLying ? 1 : 0}` : '';
  // A stand-in (`castPoint`) is not where the unit is: its place is part of the key.
  const at = state.units[caster.id] === caster ? '' : JSON.stringify(caster.models);
  const parts = `${caster.id}${at}|${caster.owner}|${unitId}|${range}|${minEnemyGap}${ash}`;
  let units = '';
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (u.status !== 'battlefield') continue;
    units += `${id}:${u.owner}`;
    for (const m of u.models) units += m.alive ? `,${m.x},${m.y},${m.rot}` : ',-';
    units += ';';
  }
  return `${parts}#${units}`;
}

export function findSummonPlacement(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  warscrollId: string,
  range: number,
  minEnemyGap: number,
  /** The id of the manifestation's unit, for a second one of the same warscroll. */
  unitId = manifestationUnitId(caster.owner, warscrollId),
): SummonSpot | null {
  let memo = summonMemo.get(scenario);
  if (!memo) {
    memo = new Map();
    summonMemo.set(scenario, memo);
  }
  const key = summonKey(state, caster, range, minEnemyGap, unitId);
  const hit = memo.get(key);
  if (hit !== undefined) return hit ? { ...hit } : null;
  const found = searchSummonPlacement(
    scenario,
    state,
    caster,
    warscrollId,
    range,
    minEnemyGap,
    unitId,
  );
  if (memo.size >= 256) memo.clear();
  memo.set(key, found);
  return found ? { ...found } : null;
}

function searchSummonPlacement(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  warscrollId: string,
  range: number,
  minEnemyGap: number,
  unitId: UnitId,
): SummonSpot | null {
  const profile = scenario.profiles[warscrollId];
  if (!profile || profile.models.length === 0) return null;
  const base = profile.models[0]!.base;
  const casterFps = unitFootprints(scenario, caster);
  if (casterFps.length === 0) return null;
  const c = unitCentre(caster);
  const board = boardPolygon(scenario);

  const otherFps = state.unitOrder
    .map((id) => state.units[id]!)
    .filter((u) => u.status === 'battlefield' && u.id !== unitId)
    .flatMap((u) => unitFootprints(scenario, u));

  const enemies = unitsOf(state, opponent(caster.owner));
  const enemyCentres = enemies.map((e) => unitCentre(e));
  const enemyFps = minEnemyGap > 0 ? enemies.flatMap((e) => unitFootprints(scenario, e)) : [];
  const boardW = scenario.battlefield.width;
  const boardH = scenario.battlefield.height;

  const radii = [2, 3.5, 5, 6.5, 8, 9.5, 11, 13, 15, 17].filter((r) => r <= range);
  // Only bases near enough to the caster can touch a candidate position; drop the rest once
  // instead of testing them against every candidate.
  const maxRadius = radii[radii.length - 1] ?? 0;
  // A manifestation with several parts (Soulsnare Shackles) is set up as a cluster: each part
  // within 3" of another, here side by side, touching distance apart.
  const parts = profile.models.length;
  const pitch = 2 * footprintOuterRadius(baseFootprint(base, 0, 0, 0)) + 0.2;
  const offsets = Array.from({ length: parts }, (_, k) => ({
    dx: k === 2 ? pitch / 2 : k * pitch,
    dy: k === 2 ? pitch * 0.866 : 0,
  }));
  // The parts beyond the first sit up to `spread` from the candidate position.
  const spread = Math.max(0, ...offsets.map((o) => Math.hypot(o.dx, o.dy)));
  const candidateReach =
    maxRadius + spread + footprintOuterRadius(baseFootprint(base, 0, 0, 0)) + 0.05;
  const nearbyFps = otherFps.filter(
    (o) =>
      Math.hypot(o.cx - c.x, o.cy - c.y) - footprintOuterRadius(o) <= candidateReach + DIST_EPS,
  );
  // The answer is the legal position closest to an enemy (the first generated on ties). The
  // score does not depend on legality, so rank every position first (a stable sort keeps the
  // generation order on ties) and return the first legal one instead of testing them all.
  const positions: { x: number; y: number; score: number }[] = [];
  for (const r of radii) {
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const x = c.x + Math.cos(rad) * r;
      const y = c.y + Math.sin(rad) * r;
      let distToEnemy = Infinity;
      for (const ec of enemyCentres) {
        distToEnemy = Math.min(distToEnemy, Math.hypot(x - ec.x, y - ec.y));
      }
      positions.push({ x, y, score: -distToEnemy });
    }
  }
  positions.sort((a, b) => b.score - a.score);
  const isExcluded = setUpExclusionTest(scenario, state, caster.owner, true);
  const legal = (fp: Footprint): boolean => {
    // The board is a rectangle: a base whose outer circle (the one the exact tests use)
    // is inside it needs no polygon test, and one whose centre is off it is never inside.
    const br = footprintOuterRadius(fp);
    const x = fp.cx;
    const y = fp.cy;
    const clearOfEdges = x - br >= 0 && y - br >= 0 && x + br <= boardW && y + br <= boardH;
    if (!clearOfEdges) {
      if (x < 0 || y < 0 || x > boardW || y > boardH) return false;
      if (!footprintInsidePolygon(fp, board)) return false;
    }
    if (minEnemyGap > 0) {
      // Circles first; the exact gap only for enemy bases that could be close enough.
      const limit = minEnemyGap + DIST_EPS;
      for (const efp of enemyFps) {
        const d = Math.hypot(fp.cx - efp.cx, fp.cy - efp.cy);
        if (d - br - footprintOuterRadius(efp) > limit) continue;
        if (footprintGap(fp, efp) <= limit) return false;
      }
    }
    if (!footprintWhollyWithin(fp, casterFps, range)) return false;
    // Aura of Agony: never within 12" of that enemy unit.
    if (isExcluded(fp)) return false;
    // Never on a feature models cannot stand on (the spires).
    if (
      scenario.battlefield.terrain.some(
        (f) => !canStandOn(scenario.battlefield, f) && footprintOverlapsPolygon(fp, f.polygon),
      )
    ) {
      return false;
    }
    if (
      hasBattleplanRules(scenario.battlefield.id) &&
      battleplanRules(scenario.battlefield.id).isFootprintBlockedForSetUp?.(scenario, state, fp)
    ) {
      return false;
    }
    return !nearbyFps.some((ofp) => !footprintGapAtLeast(fp, ofp, 0.05));
  };
  for (const { x, y } of positions) {
    for (const rot of [0, 90]) {
      const fps = offsets.map((o) => baseFootprint(base, x + o.dx, y + o.dy, rot));
      if (!fps.every(legal)) continue;
      // The parts must not touch one another.
      if (parts > 1) {
        const touching = fps.some((a, i) =>
          fps.some((b, j) => j > i && !footprintGapAtLeast(a, b, 0.05)),
        );
        if (touching) continue;
      }
      return {
        x,
        y,
        rot,
        ...(parts > 1
          ? { more: offsets.slice(1).map((o) => ({ x: x + o.dx, y: y + o.dy, rot })) }
          : {}),
      };
    }
  }
  return null;
}

export function magicOptionsForUnit(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  /** Leave out summons (their placement search is the slow part), for a quick "any option?". */
  skipSummons = false,
): UnitOption[] {
  // Arch-Deceiver: a Wizard in reserve casts one spell from a friendly model's place.
  const afar = reserveCast(state, caster);
  if (afar && afar.data?.ready !== true) return [];
  const unit = afar ? castPoint(state, caster) : caster;
  const top = state.stack[state.stack.length - 1];
  const inMagicalIntervention = top?.t === 'magicalIntervention' && top.unit === unit.id;
  const inHeroMain =
    state.stack.length === 0 && state.phase === 'hero' && state.active === unit.owner;
  if (!inHeroMain && !inMagicalIntervention) return [];
  // With Spell and Sword: one non-Summon Spell, as if Unlimited and as if the unit had cast none.
  const free = inMagicalIntervention && top?.t === 'magicalIntervention' && !!top.free;
  // Compendium of Darkness: one of these spells, not counted, but the usual limits stand.
  const only = free && top?.t === 'magicalIntervention' ? top.spells : undefined;
  const uncounted = free && top?.t === 'magicalIntervention' && !!top.uncounted;

  const out: UnitOption[] = [];
  const usedByUnit = free && !uncounted ? [] : (unit.abilitiesUsed ?? []);
  const usedByArmy = free && !uncounted ? [] : (state.players[unit.owner].spellsAttempted ?? []);
  const canCast = free
    ? unit.status === 'battlefield' && wizardLevelOf(scenario, unit) > 0
    : canCastSpells(scenario, unit);

  if (canCast && !unit.miscast) {
    for (const id of only ?? knownSpellAndSummonIds(scenario, unit, state)) {
      const def = getAbility(id);
      if (!def) continue;
      if (free && def.kind !== 'spell') continue;
      if (!def.repeatSameUnit && usedByUnit.includes(def.id)) continue;
      // Tome of Scorched Insight: the unit cannot use that spell again for the rest of the battle.
      if (unit.barredSpells?.includes(def.id)) continue;
      if (!isUnlimited(scenario, unit, def) && !def.repeatSameUnit && usedByArmy.includes(def.id)) {
        continue;
      }
      if (def.canUse && !def.canUse(scenario, state, unit)) continue;

      if (def.kind === 'summon' && def.summonWarscrollId) {
        if (skipSummons) continue;
        if (isManifestationInPlayOrBanished(state, unit.owner, def.summonWarscrollId)) continue;
        const pos = findSummonPlacement(
          scenario,
          state,
          unit,
          def.summonWarscrollId,
          def.summonRange ?? 12,
          def.summonMinEnemyGap ?? 9,
        );
        if (!pos) continue;
        out.push({
          t: 'ability',
          abilityId: def.id,
          name: def.name,
          kind: 'summon',
          targetValue: def.castingValue,
          targets: [],
        });
      } else if (def.kind === 'spell') {
        // Arcane Passage: range and visibility from either part of the Spellportal too, and +1
        // to the casting value (I213).
        const portal = passagePortal(state, unit);
        const fromPortal =
          portal && def.target ? legalTargetsForSpec(scenario, state, portal, def.target) : [];
        // Magical Focus: range and visibility from the Argent Shard too.
        const focus = afar ? null : spellFocus(scenario, state, unit);
        const fromFocus =
          focus && def.target ? legalTargetsForSpec(scenario, state, focus, def.target) : [];
        // Conduits of Gut Magic: range and visibility from the relaying unit instead.
        const from = spellRelay(state, unit) ?? unit;
        // The Croneseer: an enemy unit with 2+ prophecy tokens cannot be a spell's target.
        const targets = def.destroyedTargets
          ? def.destroyedTargets(scenario, state, unit).map((u) => u.id)
          : def.target
            ? [
                ...new Map(
                  [
                    ...legalTargetsForSpec(scenario, state, from, def.target),
                    ...fromPortal,
                    ...fromFocus,
                  ].map((u) => [u.id, u]),
                ).values(),
              ]
                .filter(
                  (u) =>
                    u.owner === unit.owner ||
                    !unitGrants(scenario, state, u).notTargetableByEnemyShootingOrSpells,
                )
                .map((u) => u.id)
            : [];
        if (def.target && targets.length === 0) continue;
        out.push({
          t: 'ability',
          abilityId: def.id,
          name: def.name,
          kind: 'spell',
          targetValue: (def.castingValue ?? 6) + (portal ? 1 : 0),
          targets,
          ...(def.maxTargets && def.maxTargets > 1 ? { maxTargets: def.maxTargets } : {}),
        });
      }
    }
  }

  if (free || afar) return out;

  if (canChantPrayers(scenario, unit)) {
    for (const id of knownPrayerIds(scenario, unit)) {
      const def = getAbility(id);
      if (!def || def.kind !== 'prayer') continue;
      if (usedByUnit.includes(def.id)) continue;
      if (!def.unlimited && usedByArmy.includes(def.id)) continue;
      if (def.canUse && !def.canUse(scenario, state, unit)) continue;

      const { target: spec } = def;
      const targets = spec
        ? [
            ...new Set(
              [unit, ...prayerFocuses(state, unit)].flatMap((from) =>
                legalTargetsForSpec(scenario, state, from, spec).map((u) => u.id),
              ),
            ),
          ]
        : [];
      if (spec && targets.length === 0) continue;
      out.push({
        t: 'ability',
        abilityId: def.id,
        name: def.name,
        kind: 'prayer',
        targetValue: def.chantingValue,
        targets,
      });
    }
  }

  // Banish Manifestation: your hero phase, or the enemy hero phase through Magical
  // Intervention ("a Spell, Prayer or Banish ability"; owner's ruling, 2026-11-11).
  if (
    (inHeroMain || inMagicalIntervention) &&
    (canUsePowerLevelAbility(scenario, unit) || hasDizzyingRage(state, unit)) &&
    !usedByUnit.includes('banish')
  ) {
    const enemyManifestations = unitsOf(state, opponent(unit.owner)).filter(
      (e) =>
        profileOf(scenario, e).isManifestation &&
        !unitGrants(scenario, state, e).cannotBeBanished &&
        (hasSupremeMaster(scenario, unit) ||
          // Arcane Receptivity: the range may be measured from another unit too.
          [unit, ...unbindFociOf(scenario, state, unit)].some((from) =>
            unitsWithin(scenario, from, e, BANISH_RANGE),
          )),
    );
    if (enemyManifestations.length > 0) {
      out.push({
        t: 'ability',
        abilityId: 'banish',
        name: 'Banish Manifestation',
        kind: 'banish',
        targets: enemyManifestations.map((e) => e.id),
      });
    }
  }

  return out;
}

/** True when the unit has any magic option now (summons searched only when nothing else is). */
export function hasMagicOption(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    magicOptionsForUnit(scenario, state, unit, true).length > 0 ||
    magicOptionsForUnit(scenario, state, unit).length > 0
  );
}

/**
 * Enemy units that may try to unbind `caster`'s spell: Wizards within 30" with power level
 * left this turn (each attempt uses one, shared with casting and banishing, so a Wizard (N)
 * gets N attempts per turn), or a hero with the Dizzying Rage boon.
 */
export function eligibleUnbinders(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
): UnitState[] {
  return unitsOf(state, opponent(caster.owner)).filter(
    (u) =>
      (canCastSpells(scenario, u) ||
        hasDizzyingRage(state, u) ||
        unbindsAsWizard(scenario, state, u)) &&
      // Supreme Master of Order: an enemy Wizard anywhere on the battlefield (I82).
      ((hasSupremeMaster(scenario, u) && isWizard(scenario, caster)) ||
        // Arcane Receptivity: the range may be measured from another unit too.
        [u, ...unbindFociOf(scenario, state, u)].some((from) =>
          unitsWithin(scenario, caster, from, UNBIND_RANGE),
        )),
  );
}

/** The Spell-eaters rule of `unit`, when it may use it against `caster`'s spell at `targets`. */
function spellEaterOf(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  targets: readonly UnitState[],
): AbilityDefinition['unbindsSpellAt'] {
  if ((unit.castsUsed ?? 0) > 0) return undefined;
  for (const a of abilitiesOf(scenario, unit)) {
    const rule = getAbility(a.id)?.unbindsSpellAt;
    if (rule?.can(scenario, state, unit, targets)) return rule;
  }
  return undefined;
}

/** Enemy units that can unbind this spell only because of whom it targets (Spell-eaters). */
function spellEaters(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  targets: readonly UnitState[],
): UnitState[] {
  if (targets.length === 0) return [];
  return unitsOf(state, opponent(caster.owner)).filter(
    (u) =>
      spellEaterOf(scenario, state, u, targets) && unitsWithin(scenario, caster, u, UNBIND_RANGE),
  );
}

function markAbilityAttempted(
  state: GameState,
  unit: UnitState,
  abilityId: string,
  unlimited?: boolean,
  /** False when the spell does not count towards the unit's casts (Compendium of Darkness). */
  counted = true,
): void {
  if (counted) unit.castsUsed = (unit.castsUsed ?? 0) + 1;
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), abilityId];
  if (!unlimited && abilityId !== 'banish' && abilityId !== 'unbind') {
    const p = state.players[unit.owner];
    p.spellsAttempted = [...(p.spellsAttempted ?? []), abilityId];
  }
}

type CastReactionsTaken = Extract<Frame, { t: 'castReact' }>['used'];

/**
 * Whether one point within `reach` of `caster` is within `spread` of every unit in `targets`
 * (Black Horror of Ulgu, Comet's Call). The points tried are on a half-inch grid around the
 * targets.
 */
export function targetsAroundPoint(
  scenario: Scenario,
  caster: UnitState,
  targets: readonly UnitState[],
  reach: number,
  spread: number,
): boolean {
  const fps = targets.map((t) => unitFootprints(scenario, t));
  const own = unitFootprints(scenario, caster);
  const xs = targets.flatMap((t) => t.models.filter((m) => m.alive).map((m) => m.x));
  const ys = targets.flatMap((t) => t.models.filter((m) => m.alive).map((m) => m.y));
  if (xs.length === 0) return false;
  const pad = spread + 2;
  for (let x = Math.min(...xs) - pad; x <= Math.max(...xs) + pad; x += 0.5) {
    for (let y = Math.min(...ys) - pad; y <= Math.max(...ys) + pad; y += 0.5) {
      const p = [pointFootprint(x, y)];
      if (footprintsDistance(p, own) > reach) continue;
      if (fps.every((fp) => footprintsDistance(p, fp) <= spread)) return true;
    }
  }
  return false;
}

/**
 * Up to `max` of `ranked` (best first) that can be picked together for `abilityId`: each is
 * added in turn while the set stays legal (`targetsTogether`).
 */
export function fitTargets(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  abilityId: string,
  ranked: readonly UnitId[],
  max: number,
): UnitId[] {
  const together = getAbility(abilityId)?.targetsTogether;
  if (!together) return ranked.slice(0, max);
  const out: UnitId[] = [];
  for (const id of ranked) {
    if (out.length >= max) break;
    const next = [...out, id];
    if (
      next.length === 1 ||
      together(
        scenario,
        state,
        caster,
        next.map((u) => state.units[u]!),
      )
    ) {
      out.push(id);
    }
  }
  return out;
}

/** The target or targets an ability action names, checked against the legal ones. */
function pickTargets(
  ctx: StepCtx,
  def: AbilityDefinition,
  legal: UnitId[],
  action: Extract<Action, { t: 'ability' }>,
): { target?: UnitState; targets?: UnitState[] } {
  if (def.target && action.targets) {
    const max = def.maxTargets ?? 1;
    const ids = action.targets;
    if (ids.length < 1 || ids.length > max) {
      throw new IllegalActionError(`${def.name} takes 1 to ${max} targets.`);
    }
    if (new Set(ids).size !== ids.length) {
      throw new IllegalActionError(`${def.name}: each target can be picked only once.`);
    }
    const bad = ids.find((id) => !legal.includes(id));
    if (bad) {
      const name = ctx.s.units[bad]?.name ?? bad;
      throw new IllegalActionError(`${name} is not a legal target for ${def.name}.`);
    }
    const targets = ids.map((id) => unitById(ctx.s, id));
    if (
      targets.length > 1 &&
      def.targetsTogether?.(ctx.scenario, ctx.s, unitById(ctx.s, action.unit), targets) === false
    ) {
      throw new IllegalActionError(`${def.name}: these targets cannot be picked together.`);
    }
    return { target: targets[0], targets };
  }
  if (def.target) {
    const targetId = action.target ?? legal[0];
    if (!targetId || !legal.includes(targetId)) {
      throw new IllegalActionError(`${def.name} requires a legal target`);
    }
    return { target: unitById(ctx.s, targetId) };
  }
  return {};
}

/**
 * The casting roll's two dice: 2D6, or (`extraRollDie`) the highest two of three dice.
 */
function castingDice(ctx: StepCtx, unit: UnitState): [number, number] {
  const extra = extraRollDieEffect(ctx.s, unit);
  if (!extra) return roll2D6(ctx);
  spendEffect(ctx.s, extra);
  const three = [rollD6(ctx), rollD6(ctx), rollD6(ctx)];
  ctx.events.push({ t: 'roll', player: unit.owner, label: extra.name, dice: three });
  const kept = [...three].sort((a, b) => b - a).slice(0, 2);
  return [kept[0]!, kept[1]!];
}

/** The chanting roll: a D6, or (`extraRollDie`) the higher of two. */
function chantingDie(ctx: StepCtx, unit: UnitState): number {
  const extra = extraRollDieEffect(ctx.s, unit);
  if (!extra) return rollD6(ctx);
  spendEffect(ctx.s, extra);
  const two = [rollD6(ctx), rollD6(ctx)];
  ctx.events.push({ t: 'roll', player: unit.owner, label: extra.name, dice: two });
  return Math.max(two[0]!, two[1]!);
}

/** The reactions offered as a spell, summon or prayer is declared. */
function declareReactionOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  kind: string,
  used: CastReactionsTaken = [],
  /** The Spell or Prayer ability declared. */
  declared?: string,
): ReactionOption[] {
  if (kind === 'banish') return rollReactionOptions(scenario, state, unit, 'banish', used);
  if (kind === 'prayer') {
    return [
      ...castReactionOptions(
        scenario,
        state,
        unit,
        used.filter((u) => u.ability !== 'pack'),
      ),
      ...rollReactionOptions(scenario, state, unit, 'chant', used, declared),
    ];
  }
  return [
    ...castReactionOptions(
      scenario,
      state,
      unit,
      used.filter((u) => u.ability !== 'pack'),
    ),
    ...rollReactionOptions(scenario, state, unit, 'cast', used, declared),
  ];
}

/** The roll reactions taken (`pack`), with their definitions and holders. */
function takenRollReactions(
  s: GameState,
  taken: CastReactionsTaken | undefined,
): { def: AbilityDefinition; holder: UnitState }[] {
  const out: { def: AbilityDefinition; holder: UnitState }[] = [];
  for (const t of taken ?? []) {
    if (t.ability !== 'pack' || !t.abilityId) continue;
    const def = getAbility(baseRollReactionId(t.abilityId));
    const holder = s.units[t.unit];
    if (def?.rollReaction && holder) out.push({ def, holder });
  }
  return out;
}

/** The bonus to the roll from the roll reactions taken (Talismans of Shadow). */
function takenBonus(taken: CastReactionsTaken | undefined): number {
  return (taken ?? []).reduce((n, t) => n + (t.ability === 'pack' ? (t.bonus ?? 0) : 0), 0);
}

/** A spell cast successfully: offered to the opponent's unbinders, else resolved. */
function castSucceeded(
  ctx: StepCtx,
  unit: UnitState,
  def: AbilityDefinition,
  target: UnitState | undefined,
  total: number,
  targets: UnitState[] | undefined,
  portal: UnitState | null,
  relay: UnitState | null = null,
  focus: UnitState | null = null,
  /** False when the spell cannot be unbound (Tome of Scorched Insight). */
  unbindable = true,
): void {
  if (!unbindable) {
    resolveSpellOrSummon(ctx, unit, def, target, total, targets);
    return;
  }
  // Arcane Passage: the opponent can measure to either part of the Spellportal to unbind.
  // Conduits of Gut Magic: the relaying unit is treated as the caster for unbinding.
  const unbinders = [
    ...new Map(
      [
        ...eligibleUnbinders(ctx.scenario, ctx.s, relay ?? unit),
        ...(portal ? eligibleUnbinders(ctx.scenario, ctx.s, portal) : []),
        ...(focus ? eligibleUnbinders(ctx.scenario, ctx.s, focus) : []),
        ...spellEaters(ctx.scenario, ctx.s, unit, targets ?? (target ? [target] : [])),
      ].map((u) => [u.id, u]),
    ).values(),
  ];
  if (unbinders.length > 0) {
    ctx.s.stack.push({
      t: 'spell',
      unit: unit.id,
      abilityId: def.id,
      target: target?.id,
      ...(targets ? { targets: targets.map((u) => u.id) } : {}),
      roll: total,
    });
    ctx.s.stack.push({
      t: 'reaction',
      player: opponent(unit.owner),
      options: unbinders.flatMap((u) => [
        { ability: 'unbind' as const, unit: u.id, cost: 0 },
        ...unbindReactionOptions(ctx.scenario, ctx.s, u),
      ]),
      trigger: `spell:${unit.id}:${def.name}`,
    });
    return;
  }

  if (
    offerOwnUnbind(
      ctx,
      unit,
      def,
      target?.id,
      total,
      targets?.map((u) => u.id),
    )
  )
    return;
  resolveSpellOrSummon(ctx, unit, def, target, total, targets);
}

/**
 * `unit` casts `def` a second time with the casting roll it has made (Rune of Enthlai): the enemy may
 * unbind it as usual, and it does not count towards the unit's spells.
 */
export function castAgain(
  ctx: StepCtx,
  unit: UnitState,
  def: AbilityDefinition,
  target: UnitState | undefined,
  roll: number,
): void {
  def.onDeclare?.(ctx, unit, target);
  castSucceeded(ctx, unit, def, target, roll, undefined, null);
}

/** The legal targets of `unit`'s spell `def` now. */
export const spellTargets = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  def: AbilityDefinition,
): UnitState[] =>
  (def.target ? legalTargetsForSpec(scenario, state, unit, def.target) : []).filter(
    (u) =>
      u.owner === unit.owner ||
      !unitGrants(scenario, state, u).notTargetableByEnemyShootingOrSpells,
  );

/**
 * Spellmaster: the caster's own army may unbind a spell that met its casting value and was not
 * unbound. When a unit can, the spell waits under that question (true), else nothing happens.
 */
function offerOwnUnbind(
  ctx: StepCtx,
  caster: UnitState,
  def: AbilityDefinition,
  target: UnitId | undefined,
  roll: number,
  targets: UnitId[] | undefined,
): boolean {
  const options = ownUnbindOptions(ctx.scenario, ctx.s, caster);
  if (options.length === 0) return false;
  ctx.s.stack.push({
    t: 'spell',
    unit: caster.id,
    abilityId: def.id,
    target,
    ...(targets ? { targets } : {}),
    roll,
    ownUnbindAsked: true,
  });
  ctx.s.stack.push({
    t: 'reaction',
    player: caster.owner,
    options,
    trigger: `ownUnbind:${caster.id}:${def.name}`,
  });
  return true;
}

/**
 * Spellmaster used (`abilityId`, by `holderId`) on the spell waiting in `frame`: an unbinding roll
 * of 2D6 that unbinds the spell when it exceeds the casting roll or the casting value; else the
 * spell is resolved.
 */
export function ownUnbind(
  ctx: StepCtx,
  frame: Extract<Frame, { t: 'spell' }>,
  holderId: UnitId,
  abilityId: string,
): void {
  const holder = unitById(ctx.s, holderId);
  const caster = castPoint(ctx.s, unitById(ctx.s, frame.unit));
  const def = getAbility(frame.abilityId);
  const [ownId, reaction] = abilityId.split('>') as [string, string | undefined];
  const own = getAbility(ownId)?.ownUnbind;
  if (!def || !own) return;
  const bonus = reaction ? useRollReaction(ctx, reaction, holder, 'unbind') : 0;
  if (bonus === null) throw new IllegalActionError('That reaction is not available.');
  const set = reaction ? rollSetTo(reaction) : undefined;
  const dice: [number, number] = set === undefined ? roll2D6(ctx) : [0, 0];
  const total =
    set ?? dice[0] + dice[1] + bonus + (unitGrants(ctx.scenario, ctx.s, holder).unbindBonus ?? 0);
  const against = own.against === 'value' ? (def.castingValue ?? frame.roll) : frame.roll;
  const unbound = total > against;
  ctx.events.push({
    t: 'unbind',
    unit: holder.id,
    caster: caster.id,
    ability: def.name,
    dice,
    total,
    castTotal: against,
    unbound,
    ...(set === undefined ? {} : { fixedBy: getAbility(reaction!)!.name }),
  });
  own.after(ctx, holder, unbound);
  if (unbound) return;
  const target = frame.target ? ctx.s.units[frame.target] : undefined;
  const targets = frame.targets?.map((id) => unitById(ctx.s, id));
  resolveSpellOrSummon(ctx, caster, def, target, frame.roll, targets);
}

/**
 * `taken` is set when the spell is declared again after Coatl Familiar was
 * offered (the reactions taken, possibly none); without it they are offered first.
 */
export function declareAbility(
  ctx: StepCtx,
  action: Extract<Action, { t: 'ability' }>,
  taken?: CastReactionsTaken,
): void {
  const unit = unitById(ctx.s, action.unit);
  const options = magicOptionsForUnit(ctx.scenario, ctx.s, unit);
  const opt = options.find((o) => o.t === 'ability' && o.abilityId === action.abilityId);
  if (!opt || opt.t !== 'ability') {
    throw new IllegalActionError(`${unit.name} cannot use ability ${action.abilityId} now`);
  }

  // Where the spell is cast from: `at` is the unit itself but for Arch-Deceiver, whose caster is in
  // reserve; `afar` is then the effect that lets it cast.
  const afar = reserveCast(ctx.s, unit);
  const at = castPoint(ctx.s, unit);

  // Coatl Familiar reacts to the declaration, before the casting roll.
  const declared = getAbility(action.abilityId);
  if (
    !taken &&
    declared &&
    (declared.kind === 'spell' || declared.kind === 'summon' || declared.kind === 'prayer')
  ) {
    pickTargets(ctx, declared, opt.targets, action);
    const offers = declareReactionOptions(ctx.scenario, ctx.s, at, declared.kind, [], declared.id);
    if (offers.length > 0) {
      ctx.s.stack.push({ t: 'castReact', action, used: [] });
      ctx.s.stack.push({
        t: 'reaction',
        player: unit.owner,
        options: offers,
        trigger: `declare:${unit.id}:${declared.name}`,
      });
      return;
    }
  }

  // Pop magicalIntervention frame if we were inside one
  const top = ctx.s.stack[ctx.s.stack.length - 1];
  const wasMagicalIntervention = top?.t === 'magicalIntervention' && top.unit === unit.id;
  // With Spell and Sword: no Magical Intervention penalty, and the spell is cast as if Unlimited.
  const freeCast = wasMagicalIntervention && top?.t === 'magicalIntervention' && !!top.free;
  // Compendium of Darkness: not counted towards the unit's spells, but not as if Unlimited.
  const uncountedCast = freeCast && top?.t === 'magicalIntervention' && !!top.uncounted;
  if (wasMagicalIntervention) {
    ctx.s.stack.pop();
  }
  let penalty = (wasMagicalIntervention && !freeCast) || unit.magicalIntervention ? -1 : 0;
  unit.magicalIntervention = false;

  if (action.abilityId === 'banish') {
    const targetId = action.target ?? opt.targets[0];
    if (!targetId || !opt.targets.includes(targetId)) {
      throw new IllegalActionError(
        'Banish Manifestation requires a legal enemy manifestation within 30"',
      );
    }
    // Master of Destiny reacts to the banishment roll, before it is made.
    if (!taken) {
      const offers = rollReactionOptions(ctx.scenario, ctx.s, unit, 'banish');
      if (offers.length > 0) {
        if (wasMagicalIntervention) ctx.s.stack.push(top);
        ctx.s.stack.push({ t: 'castReact', action, used: [] });
        ctx.s.stack.push({
          t: 'reaction',
          player: unit.owner,
          options: offers,
          trigger: `declare:${unit.id}:Banish Manifestation`,
        });
        return;
      }
    }
    const fixedBy = takenRollReactions(ctx.s, taken).find(
      (r) => r.def.rollReaction!.fixedRoll !== undefined,
    );
    const set = fixedBy?.def.rollReaction!.fixedRoll;
    const target = unitById(ctx.s, targetId);
    const tp = profileOf(ctx.scenario, target);
    const targetValue = tp.banishment ?? 7;
    if (hasDizzyingRage(ctx.s, unit)) {
      spendDizzyingRage(ctx.s, unit);
      unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), 'banish'];
    } else {
      markAbilityAttempted(ctx.s, unit, 'banish', true);
    }
    const dice: [number, number] = set === undefined ? roll2D6(ctx) : [0, 0];
    const total =
      set ??
      dice[0] +
        dice[1] +
        takenBonus(taken) +
        supremeUnbindBonus(ctx.scenario, unit) +
        (unitGrants(ctx.scenario, ctx.s, unit).banishBonus ?? 0);
    const banished = total >= targetValue;
    ctx.events.push({
      t: 'banish',
      unit: unit.id,
      target: target.id,
      dice,
      total,
      targetValue,
      banished,
      ...(fixedBy ? { fixedBy: fixedBy.def.name } : {}),
    });
    if (banished && WILD_FORM_IDS.some((id) => hasManifestationAbility(ctx.scenario, target, id))) {
      // Wild Form: not banished; 6 damage points with no ward rolls instead (I209).
      ctx.events.push({ t: 'note', text: `${target.name} is not banished (Wild Form).` });
      allocateDamage(ctx, target, 6, 'Wild Form');
    } else if (banished) {
      destroyUnit(ctx, target, 'Banish Manifestation');
    }
    return;
  }

  const def = getAbility(action.abilityId);
  if (!def) throw new IllegalActionError(`unknown ability ${action.abilityId}`);

  // The spell of an Arch-Deceiver is declared: no other is cast from there.
  if (afar) afar.data = { ...afar.data, ready: false };
  const { target, targets } = pickTargets(ctx, def, opt.targets, action);
  if (def.kind === 'spell' || def.kind === 'summon') def.onDeclare?.(ctx, at, target);
  if (def.kind === 'spell' || def.kind === 'summon' || def.kind === 'prayer') {
    // Infected: the spell or prayer fails, with no roll.
    if (enemyMagicDeclared(ctx, at)) {
      markAbilityAttempted(ctx.s, unit, def.id, isUnlimited(ctx.scenario, unit, def));
      ctx.events.push({ t: 'note', text: `${unit.name}'s ${def.name} fails.` });
      return;
    }
  }

  if (def.kind === 'spell' || def.kind === 'summon') {
    // Arcane Passage (I213): the next non-Summon spell this phase, +1 to its casting value.
    const portal = def.kind === 'spell' ? passagePortal(ctx.s, unit) : null;
    if (portal) spendPassage(ctx.s, unit);
    const cv = (def.castingValue ?? 6) + (portal ? 1 : 0);
    // Magical Focus: used up by the next Spell ability; the opponent may measure to it to unbind.
    const focused = afar ? null : spellFocusOf(ctx.scenario, ctx.s, unit, def.kind === 'summon');
    const focus = focused?.from ?? null;
    if (focused) {
      if (spellFocusUsedUp(focused.effect)) spendEffect(ctx.s, focused.effect);
      ctx.events.push({
        t: 'note',
        text: `${unit.name}'s spell may be measured from ${focused.from.name} (${focused.effect.name}).`,
      });
    }
    markAbilityAttempted(
      ctx.s,
      unit,
      def.id,
      isUnlimited(ctx.scenario, unit, def) || (freeCast && !uncountedCast),
      !uncountedCast,
    );
    // Conduits of Gut Magic: the relaying unit is treated as the caster for unbinding.
    const relay = def.kind === 'spell' ? spellRelay(ctx.s, unit) : null;
    if (relay) {
      spendSpellRelay(ctx.s, unit);
      ctx.events.push({
        t: 'note',
        text: `${unit.name}'s spell is measured from ${relay.name} (Conduits of Gut Magic).`,
      });
    }
    // Coatl Familiar (2026, I290): a value of 7 instead of the casting roll, not modified.
    const coatl = (taken ?? []).find((x) => x.ability === COATL_REACTION);
    if (coatl) {
      ctx.events.push({
        t: 'note',
        text: `${unitById(ctx.s, coatl.unit).name}: Coatl Familiar sets ${unit.name}'s casting roll to ${COATL_VALUE}.`,
      });
      const ok = COATL_VALUE >= cv;
      ctx.events.push({
        t: 'cast',
        unit: unit.id,
        ability: def.name,
        dice: [0, 0],
        total: COATL_VALUE,
        targetValue: cv,
        success: ok,
        miscast: false,
        fixed: true,
      });
      if (!ok) return;
      castSucceeded(ctx, at, def, target, COATL_VALUE, targets, portal, relay, focus);
      return;
    }
    // Magical Supremacy: a set value instead of the casting roll, not modified.
    const supreme = fixedCastEffect(ctx.s, unit);
    if (supreme) {
      spendEffect(ctx.s, supreme);
      const value = getAbility(supreme.id)!.effectFixedCast!;
      const ok = value >= cv;
      ctx.events.push({
        t: 'cast',
        unit: unit.id,
        ability: def.name,
        dice: [0, 0],
        total: value,
        targetValue: cv,
        success: ok,
        miscast: false,
        fixed: true,
        fixedBy: supreme.name,
      });
      if (ok) castSucceeded(ctx, at, def, target, value, targets, portal, relay, focus);
      return;
    }
    // Scrolls of Sorcery: no casting roll for the next non-Summon spell; a dice instead, and the
    // spell is cast on that value or more and cannot be unbound.
    const diceCast = def.kind === 'spell' ? diceCastEffect(ctx.s, unit) : undefined;
    if (diceCast) {
      spendEffect(ctx.s, diceCast);
      const need = getAbility(diceCast.id)!.effectDiceCast!;
      const die = rollD6(ctx);
      ctx.events.push({ t: 'roll', player: unit.owner, label: diceCast.name, dice: [die] });
      const ok = die >= need;
      ctx.events.push({
        t: 'cast',
        unit: unit.id,
        ability: def.name,
        dice: [0, 0],
        total: cv,
        targetValue: cv,
        success: ok,
        miscast: false,
        fixed: true,
        fixedBy: `${diceCast.name}, a roll of ${die} (${need}+)`,
      });
      if (!ok) return;
      castSucceeded(ctx, at, def, target, cv, targets, portal, relay, focus, false);
      return;
    }
    const reactions = takenRollReactions(ctx.s, taken);
    const unbindable = !reactions.some((r) => r.def.rollReaction!.cannotBeUnbound);
    // Tome of Scorched Insight: a set casting roll that cannot be modified; no dice are rolled.
    const fixedBy = reactions.find((r) => r.def.rollReaction!.fixedRoll !== undefined);
    if (fixedBy) {
      const value = fixedBy.def.rollReaction!.fixedRoll!;
      ctx.events.push({
        t: 'note',
        text: `${fixedBy.holder.name}: ${fixedBy.def.name} sets ${unit.name}'s casting roll to ${value}.`,
      });
      const ok = value >= cv;
      ctx.events.push({
        t: 'cast',
        unit: unit.id,
        ability: def.name,
        dice: [0, 0],
        total: value,
        targetValue: cv,
        success: ok,
        miscast: false,
        fixed: true,
        fixedBy: fixedBy.def.name,
      });
      if (!ok) return;
      castSucceeded(ctx, at, def, target, value, targets, portal, relay, focus, unbindable);
      return;
    }
    let dice = castingDice(ctx, unit);
    // Celestial Reinforcements: -1 to the casting roll in the enemy turn (I296).
    if (def.enemyTurnCastingModifier && ctx.s.active !== unit.owner) {
      penalty += def.enemyTurnCastingModifier;
    }
    // Arcane Osmosis: a D3 is added to each casting roll.
    const osmosis = unitGrants(ctx.scenario, ctx.s, at).castingRollD3;
    const bonus =
      takenBonus(taken) +
      penalty +
      (osmosis ? rollD3(ctx, unit.owner, `${osmosis} (D3)`) : 0) +
      (def.castingRollBonus?.(at, ctx.scenario, ctx.s) ?? 0) +
      channelledWrathBonus(ctx.s, unit) +
      reapingBonus(ctx.scenario, ctx.s, at) +
      castingBonusOf(ctx.scenario, ctx.s, at) +
      (unitGrants(ctx.scenario, ctx.s, at).castingRollBonus ?? 0) +
      (def.kind === 'summon' ? (unitGrants(ctx.scenario, ctx.s, at).summonCastingBonus ?? 0) : 0) +
      supremeCastBonus(ctx.scenario, unit);
    const totalOf = (d: [number, number]): number => Math.max(2, d[0] + d[1] + bonus);
    // Hunters of Mystics: 2 or more results of 1 or 2 are a miscast too.
    const hunted = unitGrants(ctx.scenario, ctx.s, at).miscastOnLowPair;
    // Vision of Arcane Sacrifice: an unmodified casting roll of 4 or less is a miscast too.
    const upTo = unitGrants(ctx.scenario, ctx.s, at).miscastUpTo;
    const isMiscast = (d: [number, number]): boolean =>
      (d[0] === 1 && d[1] === 1) ||
      (hunted !== undefined && d[0] <= 2 && d[1] <= 2) ||
      (upTo !== undefined && d[0] + d[1] <= upTo);
    // In Dark Communion (I156): a casting roll that would fail or miscast is re-rolled, once a turn.
    const reroll = castOrChantRerollOf(ctx.scenario, ctx.s, unit);
    if (reroll && (isMiscast(dice) || totalOf(dice) < cv)) {
      unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), CAST_OR_CHANT_REROLL_MARK];
      ctx.events.push({
        t: 'note',
        text: `${unit.name} re-rolls its casting roll of ${dice[0]} and ${dice[1]} (${reroll}).`,
      });
      dice = roll2D6(ctx);
    } else if (isMiscast(dice) || totalOf(dice) < cv) {
      // Cleansing Rituals: the army's re-roll of a failed casting roll.
      const again = packCastReroll(ctx, unit);
      if (again) {
        ctx.events.push({
          t: 'note',
          text: `${unit.name} re-rolls its casting roll of ${dice[0]} and ${dice[1]} (${again}).`,
        });
        dice = roll2D6(ctx);
      }
    }
    // Arcane Tome: 1 of the casting dice is re-rolled, the lowest, when the casting roll would
    // otherwise fail or be a miscast.
    for (const r of reactions) {
      if (!r.def.rollReaction!.rerollOneDie || (!isMiscast(dice) && totalOf(dice) >= cv)) continue;
      const low = dice[0] <= dice[1] ? 0 : 1;
      const again = rollD6(ctx);
      ctx.events.push({
        t: 'note',
        text: `${unit.name} re-rolls a casting dice of ${dice[low]}: ${again} (${r.def.name}).`,
      });
      dice = low === 0 ? [again, dice[1]] : [dice[0], again];
    }
    // Mastery of Magic: the lowest casting dice is changed to match the highest.
    const matchHighest = unitGrants(ctx.scenario, ctx.s, at).castMatchHighest;
    if (matchHighest && dice[0] !== dice[1]) {
      const high = Math.max(dice[0], dice[1]);
      ctx.events.push({
        t: 'note',
        text: `${unit.name}'s casting dice of ${Math.min(dice[0], dice[1])} becomes ${high} (${matchHighest}).`,
      });
      dice = [high, high];
    }
    // The Searing Eye: once the dice are rolled, a miscast or a bonus to the casting roll.
    let afterBonus = 0;
    let forced = false;
    for (const r of reactions) {
      const after = r.def.rollReaction!.afterCastDice?.(ctx, r.holder, unit, dice);
      if (!after) continue;
      afterBonus += after.bonus;
      forced ||= after.miscast;
    }
    const miscast = isMiscast(dice) || forced;
    const total = Math.max(2, dice[0] + dice[1] + bonus + afterBonus);
    const success = !miscast && total >= cv;
    ctx.events.push({
      t: 'cast',
      unit: unit.id,
      ability: def.name,
      dice,
      total,
      targetValue: cv,
      success,
      miscast,
    });
    if (miscast) {
      if (hunted && !(dice[0] === 1 && dice[1] === 1)) {
        ctx.events.push({ t: 'note', text: `${unit.name}'s spell is miscast (${hunted}).` });
      } else if (
        upTo !== undefined &&
        !forced &&
        dice[0] + dice[1] <= upTo &&
        !(dice[0] === 1 && dice[1] === 1)
      ) {
        ctx.events.push({
          t: 'note',
          text: `${unit.name}'s spell is miscast (an unmodified casting roll of ${dice[0] + dice[1]}).`,
        });
      }
      // Miscast: the spell fails, D3 mortal damage to the caster, and it cannot use more
      // spells this phase. Its power level is not used up: it may still unbind and banish.
      if (!unitGrants(ctx.scenario, ctx.s, unit).castsAfterMiscast) unit.miscast = true;
      if (unitGrants(ctx.scenario, ctx.s, unit).noMiscastDamageFor?.includes(def.id)) {
        ctx.events.push({ t: 'note', text: `${unit.name} takes no miscast damage.` });
        return;
      }
      if (afar) {
        ctx.events.push({
          t: 'note',
          text: `${unit.name} is in reserve: it takes no miscast damage.`,
        });
        return;
      }
      const dmg = rollD3(ctx, unit.owner, 'Miscast damage');
      applyMortalDamage(ctx, unit, dmg, 'Miscast');
      return;
    }
    if (!success) return;
    castSucceeded(ctx, at, def, target, total, targets, portal, relay, focus, unbindable);
    return;
  }

  if (def.kind === 'prayer') {
    penalty += takenBonus(taken);
    markAbilityAttempted(ctx.s, unit, def.id, def.unlimited);
    const coatl = (taken ?? []).find((x) => x.ability === COATL_REACTION);
    if (coatl) {
      fixedChant(ctx, unit, def, opt.targets, target, action, unitById(ctx.s, coatl.unit));
      return;
    }
    let die = chantingDie(ctx, unit);
    // In Dark Communion (I156): a chanting roll of 1 is re-rolled, once a turn. A re-rolled
    // roll cannot be re-rolled again, so Wyldwood Revenants is not offered after it.
    // The Croneseer (3+ prophecy tokens): every unmodified chanting roll of 1 is re-rolled.
    const everyTime = die === 1 ? unitGrants(ctx.scenario, ctx.s, unit).chantRerollOnes : undefined;
    const reroll = everyTime ?? (die === 1 ? castOrChantRerollOf(ctx.scenario, ctx.s, unit) : null);
    if (reroll) {
      if (!everyTime) {
        unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), CAST_OR_CHANT_REROLL_MARK];
      }
      die = rollD6(ctx);
      ctx.events.push({
        t: 'roll',
        player: unit.owner,
        label: `${reroll} (re-roll)`,
        dice: [die],
      });
      resolveChant(ctx, unit, def, opt.targets, target, action, penalty, die);
      return;
    }
    // Wyldwood Revenants: an unmodified roll of 1 may be re-rolled, before it costs points.
    if (die === 1) {
      const offers = chantRerollOptions(ctx.scenario, ctx.s, unit);
      if (offers.length > 0) {
        ctx.s.stack.push({
          t: 'chantReact',
          unit: unit.id,
          abilityId: def.id,
          ...(target ? { target: target.id } : {}),
          legal: opt.targets,
          action,
          penalty,
        });
        ctx.s.stack.push({
          t: 'reaction',
          player: unit.owner,
          options: offers,
          trigger: `chant:${unit.id}:${def.name}`,
        });
        return;
      }
    }
    resolveChant(ctx, unit, def, opt.targets, target, action, penalty, die);
    return;
  }

  // Tiny Braggarts (Peggz): an enemy artefact of power's ability may have no effect on its target.
  if (target && artefactShruggedOff(ctx, unit, target, def.id)) {
    ctx.events.push({ t: 'note', text: `${def.name} has no effect on ${target.name}.` });
    return;
  }
  def.resolve?.({ ctx, unit, target, choice: action.choice });
}

/** The answer to the Wyldwood Revenants reaction: re-roll the chanting roll of 1, or keep it. */
export function answerChantReroll(ctx: StepCtx, action: Action): void {
  const { s } = ctx;
  const reaction = s.stack[s.stack.length - 1];
  const frame = s.stack[s.stack.length - 2];
  if (reaction?.t !== 'reaction' || frame?.t !== 'chantReact') {
    throw new IllegalActionError('There is no chanting roll to re-roll.');
  }
  let die = 1;
  if (action.t === 'ability') {
    const offer = reaction.options.find(
      (o) => o.ability === 'wyldwoodRevenants' && o.unit === action.unit,
    );
    if (!offer || action.abilityId !== WYLDWOOD_REVENANTS_ID) {
      throw new IllegalActionError('That reaction is not available.');
    }
    spendChantReroll(ctx, unitById(s, offer.unit));
    die = rollD6(ctx);
    ctx.events.push({
      t: 'roll',
      player: reaction.player,
      label: 'Wyldwood Revenants (re-roll)',
      dice: [die],
    });
  } else if (action.t !== 'pass') {
    throw new IllegalActionError('Re-roll the chanting roll or keep it.');
  }
  s.stack.pop(); // reaction
  s.stack.pop(); // chantReact
  const def = getAbility(frame.abilityId);
  if (!def) return;
  resolveChant(
    ctx,
    unitById(s, frame.unit),
    def,
    frame.legal,
    frame.target ? unitById(s, frame.target) : undefined,
    frame.action,
    frame.penalty,
    die,
  );
}

/**
 * Coatl Familiar (2026, I290): a value of 7 instead of the chanting roll, not modified, and no
 * ritual points added to it, so the prayer is answered at once if its chanting value is 7 or less
 * (there is nothing to bank). The caster's ritual points are lost after the prayer is resolved.
 */
function fixedChant(
  ctx: StepCtx,
  unit: UnitState,
  def: AbilityDefinition,
  legalTargets: UnitId[],
  target: UnitState | undefined,
  action: Extract<Action, { t: 'ability' }>,
  bearer: UnitState,
): void {
  const cv = def.chantingValue ?? 4;
  const answered = COATL_VALUE >= cv;
  ctx.events.push({
    t: 'note',
    text: `${bearer.name}: Coatl Familiar sets ${unit.name}'s chanting roll to ${COATL_VALUE}; its ritual points are lost after the prayer.`,
  });
  let secondTarget: UnitState | undefined;
  if (answered) {
    if (action.secondTarget && legalTargets.includes(action.secondTarget)) {
      secondTarget = unitById(ctx.s, action.secondTarget);
    } else if (
      def.highChantThreshold &&
      COATL_VALUE >= def.highChantThreshold &&
      legalTargets.length > 1
    ) {
      const otherId = legalTargets.find((id) => id !== target?.id);
      if (otherId) secondTarget = unitById(ctx.s, otherId);
    }
  }
  ctx.events.push({
    t: 'chant',
    unit: unit.id,
    ability: def.name,
    die: 0,
    total: COATL_VALUE,
    targetValue: cv,
    answered,
    ritualPoints: 0,
    fixed: true,
  });
  if (answered) {
    def.resolve?.({
      ctx,
      unit,
      target,
      secondTarget,
      roll: COATL_VALUE,
      choice: action.choice,
    });
  }
  unit.ritualPoints = 0;
}

/** What a chanting roll does once it is final: lose points on a 1, else bank or answer. */
function resolveChant(
  ctx: StepCtx,
  unit: UnitState,
  def: AbilityDefinition,
  legalTargets: UnitId[],
  target: UnitState | undefined,
  action: Extract<Action, { t: 'ability' }>,
  penalty: number,
  die: number,
): void {
  const cv = def.chantingValue ?? 4;
  // Hunters of Mystics: an unmodified 2 fails, and no ritual points are given for the phase.
  const failsOnTwo = die === 2 ? unitGrants(ctx.scenario, ctx.s, unit).chantFailsOnTwo : undefined;
  if (failsOnTwo) {
    addEffect(ctx.s, {
      id: failsOnTwo.barEffect,
      name: failsOnTwo.name,
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: opponent(unit.owner),
      expires: 'phase',
    });
    ctx.events.push({
      t: 'chant',
      unit: unit.id,
      ability: def.name,
      die,
      total: die,
      targetValue: cv,
      answered: false,
      ritualPoints: unit.ritualPoints ?? 0,
    });
    ctx.events.push({
      t: 'note',
      text: `${unit.name}'s prayer fails on a 2, and it cannot be given ritual points this phase (${failsOnTwo.name}).`,
    });
    return;
  }
  if (die === 1) {
    const lost = rollD3(ctx, unit.owner, 'Chanting roll of 1');
    unit.ritualPoints = Math.max(0, (unit.ritualPoints ?? 0) - lost);
    ctx.events.push({
      t: 'chant',
      unit: unit.id,
      ability: def.name,
      die,
      total: 1,
      targetValue: cv,
      answered: false,
      ritualPoints: unit.ritualPoints,
    });
    return;
  }

  const modifiedDie = Math.max(
    1,
    die +
      penalty +
      channelledWrathBonus(ctx.s, unit) +
      reapingBonus(ctx.scenario, ctx.s, unit) +
      castingBonusOf(ctx.scenario, ctx.s, unit) +
      (unitGrants(ctx.scenario, ctx.s, unit).chantingBonus ?? 0),
  );
  const currentPoints = (unit.ritualPoints ?? 0) + modifiedDie;
  const bankOnly = action.choice === 'bank' || currentPoints < cv;
  if (bankOnly) {
    // Hunters of Mystics: no ritual points can be given to the Priest this phase.
    if (!ritualPointsBarred(ctx.s, unit)) unit.ritualPoints = currentPoints;
    ctx.events.push({
      t: 'chant',
      unit: unit.id,
      ability: def.name,
      die,
      total: currentPoints,
      targetValue: cv,
      answered: false,
      ritualPoints: unit.ritualPoints ?? 0,
    });
    return;
  }

  // The roll answers the prayer: the player chooses to use it now or to bank the points.
  let secondTarget: UnitState | undefined;
  if (action.secondTarget && legalTargets.includes(action.secondTarget)) {
    secondTarget = unitById(ctx.s, action.secondTarget);
  } else if (
    def.highChantThreshold &&
    currentPoints >= def.highChantThreshold &&
    legalTargets.length > 1
  ) {
    const otherId = legalTargets.find((id) => id !== target?.id);
    if (otherId) secondTarget = unitById(ctx.s, otherId);
  }
  // A high chant that takes a second target: the player picks it with the answer (I651).
  const others =
    def.highChantSecondTarget && target && currentPoints >= (def.highChantThreshold ?? Infinity)
      ? legalTargets.filter((id) => id !== target.id)
      : [];
  ctx.s.stack.push({
    t: 'prayer',
    unit: unit.id,
    abilityId: def.id,
    ...(target ? { target: target.id } : {}),
    ...(secondTarget ? { secondTarget: secondTarget.id } : {}),
    ...(others.length > 0 ? { secondTargets: others } : {}),
    ...(action.choice ? { choice: action.choice } : {}),
    die,
    points: currentPoints,
  });
  return;
}

/**
 * The answer to a `prayer` decision: `use` answers the prayer now, `bank` keeps the points. A high
 * chant with a second target also takes `use:<unit ID>` (that second target) and `use:none`.
 */
export function choosePrayer(ctx: StepCtx, action: Action): void {
  const frame = ctx.s.stack[ctx.s.stack.length - 1];
  if (frame?.t !== 'prayer') throw new IllegalActionError('There is no prayer to answer.');
  const value = action.t === 'choose' ? action.value : '';
  let second = frame.secondTarget;
  if (value.startsWith('use:') && frame.secondTargets) {
    const id = value.slice('use:'.length);
    if (id !== 'none' && !frame.secondTargets.includes(id)) {
      throw new IllegalActionError('That unit cannot be the second target of this prayer.');
    }
    second = id === 'none' ? undefined : id;
  } else if (value !== 'use' && value !== 'bank') {
    throw new IllegalActionError('Use the prayer now, or bank the ritual points.');
  }
  ctx.s.stack.pop();
  const unit = unitById(ctx.s, frame.unit);
  const def = getAbility(frame.abilityId);
  if (!def) return;
  const cv = def.chantingValue ?? 4;
  if (value === 'bank') {
    if (!ritualPointsBarred(ctx.s, unit)) unit.ritualPoints = frame.points;
    ctx.events.push({
      t: 'chant',
      unit: unit.id,
      ability: def.name,
      die: frame.die,
      total: frame.points,
      targetValue: cv,
      answered: false,
      ritualPoints: unit.ritualPoints ?? 0,
    });
    return;
  }
  unit.ritualPoints = 0;
  ctx.events.push({
    t: 'chant',
    unit: unit.id,
    ability: def.name,
    die: frame.die,
    total: frame.points,
    targetValue: cv,
    answered: true,
    ritualPoints: 0,
  });
  // Been There, Done That: the prayer may have no effect on a target.
  const kept = (id: UnitId | undefined): UnitState | undefined => {
    const u = id ? unitById(ctx.s, id) : undefined;
    return u && abilityShruggedOff(ctx, unit, u, def.id) ? undefined : u;
  };
  const prayerTarget = kept(frame.target);
  const prayerSecond = kept(second);
  if (frame.target && !prayerTarget) return;
  def.resolve?.({
    ctx,
    unit,
    target: prayerTarget,
    secondTarget: prayerSecond,
    roll: frame.points,
    choice: frame.choice,
  });
}

export function resolvePendingSpell(
  ctx: StepCtx,
  frame: Extract<Frame, { t: 'spell' }>,
  unbinderId?: UnitId,
  unbindBonus = 0,
  /** The roll reaction taken with the unbind: it may set the unbinding roll (Master of Destiny). */
  reaction?: string,
): void {
  const caster = castPoint(ctx.s, unitById(ctx.s, frame.unit));
  const def = getAbility(frame.abilityId);
  if (!def) return;

  if (unbinderId) {
    const unbinder = unitById(ctx.s, unbinderId);
    const eater = spellEaterOf(
      ctx.scenario,
      ctx.s,
      unbinder,
      (frame.targets ?? (frame.target ? [frame.target] : [])).map((id) => unitById(ctx.s, id)),
    );
    if (hasDizzyingRage(ctx.s, unbinder)) spendDizzyingRage(ctx.s, unbinder);
    else unbinder.castsUsed = (unbinder.castsUsed ?? 0) + 1;
    unbinder.abilitiesUsed = [...(unbinder.abilitiesUsed ?? []), 'unbind'];
    const set = reaction ? rollSetTo(reaction) : undefined;
    const dice: [number, number] = set === undefined ? roll2D6(ctx) : [0, 0];
    const total =
      set ??
      dice[0] +
        dice[1] +
        supremeUnbindBonus(ctx.scenario, unbinder) +
        unbindBonus +
        (eater?.bonus ?? 0) +
        (unitGrants(ctx.scenario, ctx.s, unbinder).unbindBonus ?? 0);
    const unbound = total > frame.roll;
    ctx.events.push({
      t: 'unbind',
      unit: unbinder.id,
      caster: caster.id,
      ability: def.name,
      dice,
      total,
      castTotal: frame.roll,
      unbound,
      ...(set === undefined ? {} : { fixedBy: getAbility(baseRollReactionId(reaction!))!.name }),
    });
    if (unbound) {
      eater?.after(ctx, unbinder, treatedAsCaster(ctx.s, unitById(ctx.s, frame.unit)));
      return;
    }
  }

  if (
    !frame.ownUnbindAsked &&
    offerOwnUnbind(ctx, caster, def, frame.target, frame.roll, frame.targets)
  ) {
    return;
  }
  const target = frame.target ? ctx.s.units[frame.target] : undefined;
  const targets = frame.targets?.map((id) => unitById(ctx.s, id));
  resolveSpellOrSummon(ctx, caster, def, target, frame.roll, targets);
}

export function resolveSpellOrSummon(
  ctx: StepCtx,
  caster: UnitState,
  def: AbilityDefinition,
  target: UnitState | undefined,
  roll: number,
  targets?: UnitState[],
): void {
  // Necrotic Vortex: a unit has successfully cast a spell (a summon is a spell).
  vortexCast(ctx.scenario, ctx.s, caster);
  packSpellCast(ctx, caster, def.id, roll);
  if (def.kind === 'summon' && def.summonWarscrollId) {
    setUpManifestation(
      ctx,
      caster,
      def.summonWarscrollId,
      def.summonRange ?? 12,
      def.summonMinEnemyGap ?? 9,
    );
    return;
  }

  if (targets) {
    // Several targets: those still on the battlefield are affected (Been There, Done That: a
    // target may shrug the spell off).
    const left = targets.filter(
      (u) => u.status === 'battlefield' && !abilityShruggedOff(ctx, caster, u, def.id),
    );
    if (left.length === 0) return;
    def.resolve?.({ ctx, unit: caster, target: left[0], targets: left, roll });
    return;
  }
  if (target && target.status !== 'battlefield' && !def.destroyedTargets) return;
  if (target && abilityShruggedOff(ctx, caster, target, def.id)) return;
  def.resolve?.({ ctx, unit: caster, target, roll });
}

/**
 * Sets up the manifestation `warscrollId` for `caster` (a summon spell, or another ability that
 * sets one up and counts `caster` as having summoned it): wholly within `range`, more than
 * `minEnemyGap` from enemy units. False when there is nowhere to set it up.
 */
export function setUpManifestation(
  ctx: Ctx,
  caster: UnitState,
  warscrollId: string,
  range: number,
  minEnemyGap: number,
  /** The id of the manifestation's unit, for a second one of the same warscroll (Abyssal Tendril). */
  unitId = manifestationUnitId(caster.owner, warscrollId),
): boolean {
  const pos = findSummonPlacement(
    ctx.scenario,
    ctx.s,
    caster,
    warscrollId,
    range,
    minEnemyGap,
    unitId,
  );
  if (!pos) return false;
  const profile = ctx.scenario.profiles[warscrollId]!;
  const unitState: UnitState = {
    id: unitId,
    owner: caster.owner,
    profileId: warscrollId,
    name: profile.name,
    armyIndex: 99,
    models: [pos, ...(pos.more ?? [])].map((m) => ({
      x: m.x,
      y: m.y,
      rot: m.rot,
      alive: true,
    })),
    damage: 0,
    status: 'battlefield',
    moved: null,
    charged: false,
    shot: false,
    fought: false,
    setUpThisTurn: true,
    isManifestation: true,
    summonedBy: caster.id,
    // Necrotic Vortex: a point each time the Maelstrom is set up.
    ...(profile.abilities.some((a) => a.id === NECROTIC_VORTEX_ID) ? { maelstrom: 1 } : {}),
  };
  ctx.s.units[unitId] = unitState;
  if (!ctx.s.unitOrder.includes(unitId)) {
    ctx.s.unitOrder.push(unitId);
  }
  ctx.s.stack.push({
    t: 'place',
    unit: unitId,
    reason: 'summon',
    allowance: range,
    dice: [],
    // Arch-Deceiver: the unit the caster in reserve casts from.
    caster: treatedAsCaster(ctx.s, ctx.s.units[caster.id] ?? caster).id,
    minEnemyGap,
  });
  return true;
}

export type { AbilityOptionKind };

const declaredKind = (action: Extract<Action, { t: 'ability' }>): string =>
  getAbility(action.abilityId)?.kind ?? 'spell';

/**
 * An answer to the reactions offered for a declared spell: use Coatl Familiar (`ability` action
 * by the unit), or pass. Once nothing more is offered, or on a pass,
 * the spell is declared again with the reactions taken.
 */
export function answerCastReaction(ctx: StepCtx, action: Action): void {
  const { s } = ctx;
  const reaction = s.stack[s.stack.length - 1];
  const frame = s.stack[s.stack.length - 2];
  if (reaction?.t !== 'reaction' || frame?.t !== 'castReact') {
    throw new IllegalActionError('There is no spell reaction to answer.');
  }
  const caster = castPoint(s, unitById(s, frame.action.unit));
  let used = frame.used;
  const kind = frame.action.abilityId === 'banish' ? 'banish' : declaredKind(frame.action);
  const packOffer =
    action.t === 'ability'
      ? reaction.options.find(
          (o) => o.ability === 'pack' && o.unit === action.unit && o.abilityId === action.abilityId,
        )
      : undefined;
  if (packOffer) {
    const rollKind = kind === 'prayer' ? 'chant' : kind === 'banish' ? 'banish' : 'cast';
    const bonus = useRollReaction(
      ctx,
      packOffer.abilityId!,
      caster,
      rollKind,
      packOffer.unit,
      frame.action.abilityId,
    );
    if (bonus === null) throw new IllegalActionError('That reaction is not available.');
    used = [
      ...used,
      { ability: 'pack', unit: packOffer.unit, abilityId: packOffer.abilityId!, bonus },
    ];
    const more = declareReactionOptions(
      ctx.scenario,
      s,
      caster,
      kind,
      used,
      frame.action.abilityId,
    );
    if (more.length > 0) {
      s.stack.pop();
      s.stack[s.stack.length - 1] = { ...frame, used };
      s.stack.push({ ...reaction, options: more });
      return;
    }
  } else if (action.t === 'ability') {
    const offer = reaction.options.find(
      (o) =>
        o.unit === action.unit &&
        o.ability === COATL_REACTION &&
        action.abilityId === COATL_FAMILIAR_ID,
    );
    if (!offer || offer.ability !== COATL_REACTION) {
      throw new IllegalActionError('That reaction is not available.');
    }
    spendCastReaction(ctx, unitById(s, offer.unit));
    used = [...used, { ability: offer.ability, unit: offer.unit }];
    const more = declareReactionOptions(
      ctx.scenario,
      s,
      caster,
      kind,
      used,
      frame.action.abilityId,
    );
    if (more.length > 0) {
      s.stack.pop();
      s.stack[s.stack.length - 1] = { ...frame, used };
      s.stack.push({ ...reaction, options: more });
      return;
    }
  } else if (action.t !== 'pass') {
    throw new IllegalActionError('Use a reaction or pass.');
  }
  s.stack.pop(); // reaction
  s.stack.pop(); // castReact
  declareAbility(ctx, frame.action, used);
}
