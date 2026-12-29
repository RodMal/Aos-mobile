/**
 * Shooting and fighting: which weapons can attack which targets, and resolving the attacks
 * of one unit. Range is measured base edge to base edge from each model, and only models in
 * range of the chosen target attack. Line of sight comes in M3.
 */
import { blindingLightBlocks } from './abilities/manifestations.js';
import { attackModifiers, sumModifiers } from '../rules/core/modifiers.js';
import {
  abilityWeapon,
  afterHitOneRerolls,
  afterShoot,
  hitOneRerollsOf,
  clearExpiredEffects,
  critOnOf,
  weaponAgainst,
  wardsIgnored,
  effectsOnUnit,
  getAbility,
  onCritHits,
  effectiveWard,
  forcedFightTarget,
  pickableToFight,
  forcedShootTarget,
  hitRetaliation,
  oneRerolls,
  rerollsFailedHits,
  spendOneRerolls,
  saveCannotFail,
  saveOf,
  saveRetaliation,
  saveRollRetaliation,
  slainRetaliationDice,
  unitGrants,
  wardRollModifier,
  wardRolled,
  wardsSaved,
} from './abilities/effects.js';
import { DANCING_BLADES_ID, hasManifestationAbility } from './abilities/manifestations.js';
import { RerollNeeded } from './attack.js';
import { exclusiveGroupOf, modelWeaponsOf } from './modelWeapons.js';
import { applyStarspawned } from './starspawned.js';
import { glamourRerolls, spendGlamourweave } from './abilities/sylvaneth.js';
import { hasAbility, rollAttackCount, rollAttackSequence, rollWard } from './attack.js';
import { d6s, illegal, type Ctx } from './ctx.js';
import { damagePoolHookFor } from './damagePool.js';
import { allocateDamage, inflictMortalDamage, runMortalFollowUp } from './damage.js';
import { burningUp, devourerFed, harbingerOfHorror } from './manifestations.js';
import { expectedAttacks, expectedDamage, type AttackMods } from './expected.js';
import {
  COMBAT_RANGE,
  enemiesWithin,
  inCombat,
  modelsWithinRangeOf,
  profileOf,
  unitBounds,
  unitsOf,
  opponent,
} from './query.js';
import { effectiveWeaponRange, isGuardedHero, isUnitVisible } from './terrain.js';
import type { Weapon } from '../data/profile.js';
import type {
  Allocation,
  AttackMode,
  Frame,
  ReactionOption,
  UnitId,
  GameState,
  Scenario,
  UnitState,
  WeaponTargets,
} from './types.js';

/** The weapon as `unit` uses it now: Battle Damaged changes applied. */
export function usedWeapon(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  weapon: Weapon,
): Weapon {
  const used = abilityWeapon(scenario, state, unit, weapon);
  // Other than Companion, weapon abilities have no effect.
  if (!unitGrants(scenario, state, unit).weaponAbilitiesOff) return used;
  return {
    ...used,
    abilities: used.abilities.filter((a) => a.t === 'companion'),
    abilityText: used.abilityText.filter((t) => /companion/i.test(t)),
  };
}

/** True when the unit may shoot this turn at all (weapons and targets aside). */
export function mayShoot(unit: UnitState, runAndShoot = false, retreatAndShoot = false): boolean {
  return (
    unit.status === 'battlefield' &&
    !unit.shot &&
    (unit.moved !== 'run' || runAndShoot) &&
    (unit.moved !== 'retreat' || retreatAndShoot)
  );
}

/**
 * Model indices that carry `weapon`, or null when every model does. An army list entry can
 * say how many models carry each weapon where the warscroll offers a choice (`weapons`):
 * the named weapons go to the first models by index, in the order listed, and the other
 * weapons of the same kind go to the rest.
 */
export function weaponCarriers(
  scenario: Scenario,
  unit: UnitState,
  weapon: Weapon,
): Set<number> | null {
  if (unit.isManifestation) return null;
  const split = modelWeaponsOf(profileOf(scenario, unit).warscrollId);
  if (split) return split(scenario, unit, weapon);
  const loadout = scenario.armies[unit.owner].list.units[unit.armyIndex]?.weapons;
  if (!loadout) return null;
  // A Companion weapon belongs to the mount, whatever the rider carries (the Thundertusk's Ice
  // Blast beside a Huskard's Chaintrap).
  if (weapon.abilities.some((a) => a.t === 'companion')) return null;
  const profile = profileOf(scenario, unit);
  const named = profile.weapons.filter((w) => loadout[w.name] !== undefined);
  if (!named.some((w) => w.kind === weapon.kind)) return null;
  const carriers = new Map<string, Set<number>>();
  let next = 0;
  for (const w of named) {
    const set = new Set<number>();
    for (let k = 0; k < loadout[w.name]! && next < profile.models.length; k++) set.add(next++);
    carriers.set(w.id, set);
  }
  const own = carriers.get(weapon.id);
  if (own) return own;
  const rest = new Set<number>();
  for (let i = next; i < profile.models.length; i++) rest.add(i);
  return rest;
}

/** Living models of `attacker` that carry `weapon` and are within `range` of `target`. */
function attackingModels(
  scenario: Scenario,
  attacker: UnitState,
  target: UnitState,
  weapon: Weapon,
  range: number,
): number[] {
  const indices = modelsWithinRangeOf(scenario, attacker, target, range);
  const carriers = weaponCarriers(scenario, attacker, weapon);
  return carriers ? indices.filter((i) => carriers.has(i)) : indices;
}

function championsAmong(scenario: Scenario, unit: UnitState, indices: number[]): number {
  const models = profileOf(scenario, unit).models;
  return indices.filter((i) => models[i]!.champion).length;
}

/** Modifiers for one weapon attacking one target, capped. */
export function weaponMods(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  target: UnitState,
  weapon: Weapon,
  mode: AttackMode,
  extra: { allOutAttack?: boolean; allOutDefence?: boolean; coveringFire?: boolean } = {},
): AttackMods {
  const targetGrants = unitGrants(scenario, state, target);
  return sumModifiers(
    attackModifiers(scenario, state, { attacker, target, weapon, mode, ...extra }),
    weapon,
    {
      ignoreSaveModifiers: targetGrants.ignoreSaveModifiers,
      ignoreNegativeSaveModifiers: targetGrants.ignoreNegativeSaveModifiers,
      ignorePositiveSaveModifiers: targetGrants.ignorePositiveSaveModifiers,
    },
  );
}

/** Expected damage of `indices` models of `attacker` using `weapon` on `target`. */
export function expectedWeaponDamage(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  target: UnitState,
  weapon: Weapon,
  mode: AttackMode,
  indices: number[],
  extra: { allOutAttack?: boolean; allOutDefence?: boolean; coveringFire?: boolean } = {},
): number {
  const ward =
    hasManifestationAbility(scenario, attacker, DANCING_BLADES_ID) ||
    wardsIgnored(scenario, state, { attacker, target, weapon, mode })
      ? null
      : (effectiveWard(scenario, state, target) ?? null);
  const attacks = expectedAttacks(
    weapon,
    indices.length,
    championsAmong(scenario, attacker, indices),
  );
  const mods = weaponMods(scenario, state, attacker, target, weapon, mode, extra);
  const wardModifier = ward === null ? 0 : wardRollModifier(scenario, state, target);
  const save = saveOf(scenario, state, target);
  return expectedDamage(weapon, attacks, { save, ward, wardModifier }, mods).total;
}

/**
 * Weapons that can attack now and their legal targets. Shooting: ranged weapons (only
 * Shoot in Combat ones while the unit is in combat), for a unit that has not shot, run or
 * retreated. Fighting: melee weapons against enemy units within 3". Weapons without a
 * target are left out.
 */
export function weaponTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  mode: AttackMode,
): WeaponTargets[] {
  if (unit.status !== 'battlefield') return [];
  const profile = profileOf(scenario, unit);
  let weapons: Weapon[];
  let candidates: UnitState[];
  if (mode === 'shoot') {
    const grants = unitGrants(scenario, state, unit);
    if (!mayShoot(unit, grants.runAndShoot, grants.retreatAndShoot)) return [];
    const engaged = inCombat(scenario, state, unit);
    weapons = profile.weapons
      .filter((w) => w.kind === 'ranged')
      .map((w) => usedWeapon(scenario, state, unit, w))
      .filter((w) => !engaged || hasAbility(w, 'shootInCombat'));
    if (weapons.length === 0) return [];
    const maxRange = Math.max(
      ...weapons.map((w) => effectiveWeaponRange(scenario, state, unit, w.range)),
    );
    const own = unitBounds(scenario, unit);
    candidates = unitsOf(state, opponent(unit.owner)).filter((e) => {
      // Enemy faction terrain can be shot at too (owner, I832).
      if (!isUnitVisible(scenario, state, unit, e)) return false;
      const eg = unitGrants(scenario, state, e);
      if (eg.notTargetableByEnemyShootingOrSpells || eg.notTargetableByEnemyAttacks) return false;
      if (blindingLightBlocks(scenario, state, unit, e)) return false;
      const b = unitBounds(scenario, e);
      return Math.hypot(b.x - own.x, b.y - own.y) - b.r - own.r <= maxRange + 1e-6;
    });
    // Ogor-Made Ammunition: every shooting attack must target that unit.
    const forcedShot = forcedShootTarget(scenario, state, unit);
    if (forcedShot) candidates = candidates.filter((c) => c.id === forcedShot);
  } else {
    weapons = profile.weapons
      .filter((w) => w.kind === 'melee')
      .map((w) => usedWeapon(scenario, state, unit, w));
    if (weapons.length === 0) return [];
    // Units within 3" of enemy faction terrain may attack it.
    candidates = enemiesWithin(scenario, state, unit, COMBAT_RANGE, true).filter(
      (e) => !unitGrants(scenario, state, e).notTargetableByEnemyAttacks,
    );
    candidates = pickableToFight(scenario, state, unit, candidates);
    // Murderous Duellist: while in combat with the duellist, every attack must target it.
    const forced = forcedFightTarget(scenario, state, unit);
    if (forced && candidates.some((c) => c.id === forced)) {
      candidates = candidates.filter((c) => c.id === forced);
    }
  }
  const out: WeaponTargets[] = [];
  for (const weapon of weapons) {
    const range = mode === 'shoot' ? weapon.range : COMBAT_RANGE;
    const targets: WeaponTargets['targets'] = [];
    for (const target of candidates) {
      let allowedRange = range;
      if (mode === 'shoot') {
        allowedRange = effectiveWeaponRange(scenario, state, unit, weapon.range);
        allowedRange = Math.min(allowedRange, targetRange(scenario, state, target, unit));
      }
      const indices = attackingModels(scenario, unit, target, weapon, allowedRange);
      if (indices.length === 0) continue;
      targets.push({
        unit: target.id,
        modelsInRange: indices.length,
        expectedDamage: expectedWeaponDamage(scenario, state, unit, target, weapon, mode, indices),
      });
    }
    if (targets.length === 0) continue;
    const exclusive = exclusiveGroupOf(weapon.id);
    out.push({
      weaponId: weapon.id,
      weaponName: weapon.name,
      ...(exclusive ? { exclusive } : {}),
      targets,
    });
  }
  return out;
}

/** The range within which `target` can be shot at: 12" for a guarded Infantry Hero (Creeping Mist too). */
function targetRange(
  scenario: Scenario,
  state: GameState,
  target: UnitState,
  attacker: UnitState,
): number {
  const guarded = isGuardedHero(scenario, state, target, attacker).infantry ? 12 : Infinity;
  return Math.min(guarded, unitGrants(scenario, state, target).shotOnlyWithin ?? Infinity);
}

/** Throws unless every allocation names an offered weapon (once) and one of its targets. */
export function checkAllocations(options: WeaponTargets[], allocations: Allocation[]): void {
  const used = new Set<string>();
  for (const a of allocations) {
    const option = options.find((o) => o.weaponId === a.weaponId);
    if (!option) illegal('That weapon cannot attack now.');
    if (used.has(a.weaponId)) illegal('Each weapon attacks one target.');
    used.add(a.weaponId);
    if (option.exclusive) {
      if (used.has(option.exclusive)) {
        illegal(`${option.exclusive}: pick one of its weapon characteristics for all its attacks.`);
      }
      used.add(option.exclusive);
    }
    if (!option.targets.some((t) => t.unit === a.target)) {
      illegal(`${option.weaponName} cannot reach that target.`);
    }
  }
}

/**
 * The expected damage of each allocation of a `resolve` frame from the one being rolled
 * (`frame.at`) onward, in order (0 for one that cannot attack). The NPC compares these to decide
 * which failed roll a Glamourweave re-roll is worth spending on.
 */
export function pendingAttackDamage(
  scenario: Scenario,
  s: GameState,
  frame: Extract<Frame, { t: 'resolve' }>,
): { target: UnitId; damage: number }[] {
  const attacker = s.units[frame.unit]!;
  const profile = profileOf(scenario, attacker);
  const out: { target: UnitId; damage: number }[] = [];
  for (let at = frame.at ?? 0; at < frame.allocations.length; at++) {
    const alloc = frame.allocations[at]!;
    const target = s.units[alloc.target]!;
    const base = profile.weapons.find((w) => w.id === alloc.weaponId);
    let damage = 0;
    if (base && target.status === 'battlefield') {
      const weapon = usedWeapon(scenario, s, attacker, base);
      let range = frame.mode === 'shoot' ? weapon.range : COMBAT_RANGE;
      if (frame.mode === 'shoot') {
        range = effectiveWeaponRange(scenario, s, attacker, weapon.range);
        range = Math.min(range, targetRange(scenario, s, target, attacker));
      }
      const indices = attackingModels(scenario, attacker, target, weapon, range);
      if (indices.length > 0) {
        damage = expectedWeaponDamage(scenario, s, attacker, target, weapon, frame.mode, indices, {
          allOutAttack: frame.allOutAttack,
          allOutDefence: frame.defended.includes(target.id),
          coveringFire: frame.coveringFire,
        });
      }
    }
    out.push({ target: alloc.target, damage });
  }
  return out;
}

/**
 * The NPC's answer to a Glamourweave question: re-roll this failed roll only when its attack has
 * the most potential damage (expected damage) among the attacks still to be rolled in this
 * phase's attack that the same re-roll could be spent on (ties go to the earlier one), else keep
 * it for the better one. A save re-roll counts only the attacks on the unit that holds it.
 */
export function npcGlamourweaveReroll(
  scenario: Scenario,
  s: GameState,
  option: ReactionOption,
): boolean {
  const reroll = option.reroll;
  const frame = s.stack[s.stack.length - 2];
  if (!reroll || frame?.t !== 'resolve') return true;
  const pending = pendingAttackDamage(scenario, s, frame);
  const comparable = pending.filter((p) => reroll.kind !== 'save' || p.target === option.unit);
  const here = pending[0]?.damage ?? 0;
  return comparable.every((p) => p.damage <= here);
}

/**
 * Rolls every allocated weapon's attacks, then allocates the damage to each target.
 *
 * A Glamourweave re-roll is the player's choice: at a failed roll the owner is asked (a
 * `reaction` frame, the attacks waiting under it as a `resolve` frame that remembers its
 * progress). The allocation is then rolled again from the same dice with the answers so far, so
 * nothing is applied until it has run through.
 */
export function resolveAttacks(ctx: Ctx, frame: Extract<Frame, { t: 'resolve' }>): void {
  const { scenario, s } = ctx;
  const attacker = s.units[frame.unit]!;
  if (attacker.status !== 'battlefield') return;
  const profile = profileOf(scenario, attacker);
  const pending = new Map<string, number>((frame.pending ?? []).map((p) => [p.target, p.amount]));
  const retaliation = [...(frame.retaliation ?? [])];
  for (let at = frame.at ?? 0; at < frame.allocations.length; at++) {
    const alloc = frame.allocations[at]!;
    const choices = at === (frame.at ?? 0) ? (frame.choices ?? []) : [];
    const used = usedWeapon(
      scenario,
      s,
      attacker,
      profile.weapons.find((w) => w.id === alloc.weaponId)!,
    );
    const target = s.units[alloc.target]!;
    if (target.status !== 'battlefield') continue;
    const weapon = unitGrants(scenario, s, attacker).weaponAbilitiesOff
      ? used
      : weaponAgainst(scenario, s, { attacker, target, weapon: used, mode: frame.mode });
    let allowedRange = frame.mode === 'shoot' ? weapon.range : COMBAT_RANGE;
    if (frame.mode === 'shoot') {
      allowedRange = effectiveWeaponRange(scenario, s, attacker, weapon.range);
      allowedRange = Math.min(allowedRange, targetRange(scenario, s, target, attacker));
    }
    const indices = attackingModels(scenario, attacker, target, weapon, allowedRange).filter(
      (i) => !frame.onlyModels || frame.onlyModels.includes(i),
    );
    if (indices.length === 0) continue;
    const tp = profileOf(scenario, target);
    // Dancing Blades: no ward rolls against the damage of a Quicksilver Swords attack.
    const noWards =
      hasManifestationAbility(scenario, attacker, DANCING_BLADES_ID) ||
      wardsIgnored(scenario, s, { attacker, target, weapon, mode: frame.mode });
    let targetWard = noWards ? null : (effectiveWard(scenario, s, target) ?? null);
    // Blood Marked: a better ward against the damage of a manifestation's attacks.
    if (!noWards && attacker.isManifestation) {
      const spellWard = unitGrants(scenario, s, target).spellWard;
      if (spellWard) targetWard = Math.min(targetWard ?? 7, spellWard);
    }
    const start = ctx.rng.state;
    const attacks = rollAttackCount(
      ctx.rng,
      weapon,
      indices.length,
      championsAmong(scenario, attacker, indices),
    );
    const mods = weaponMods(scenario, s, attacker, target, weapon, frame.mode, {
      allOutAttack: frame.allOutAttack,
      allOutDefence: frame.defended.includes(target.id),
      coveringFire: frame.coveringFire,
    });
    let answered = 0;
    // Glamourweave, and 1-roll re-rolls from effects (Calculate Firing Solution!).
    const glamour = glamourRerolls(scenario, s, attacker, target);
    const extra = oneRerolls(scenario, s, { attacker, target, weapon, mode: frame.mode });
    const rerolls =
      extra.hit || extra.wound
        ? {
            ...glamour,
            ...(extra.hit ? { hit: true } : {}),
            ...(extra.wound ? { wound: true } : {}),
          }
        : glamour;
    const targetGrants = unitGrants(scenario, s, target);
    const hitFailsUpTo = targetGrants.unmodifiedHitsFailUpTo ?? 0;
    const woundFailsUpTo = targetGrants.unmodifiedWoundsFailUpTo ?? 0;
    // Powder Gnoblars: hit rolls of 1 re-rolled in a Shoot ability.
    const hitOneRerolls = frame.mode === 'shoot' ? hitOneRerollsOf(scenario, s, attacker) : 0;
    // Gnoblar Minions: every failed hit roll is re-rolled.
    const rerollHits = rerollsFailedHits(scenario, s, {
      attacker,
      target,
      weapon,
      mode: frame.mode,
    });
    // Master of Destiny: rolls of this allocation set to 6 before they are made.
    const sets = (frame.setRolls ?? []).filter((r) => r.at === at);
    let roll: ReturnType<typeof rollAttackSequence>;
    try {
      roll = rollAttackSequence(ctx.rng, {
        weapon,
        attacks,
        mods,
        target: saveCannotFail({ save: tp.save, ward: targetWard }, scenario, s, target),
        critOn: critOnOf(scenario, s, { attacker, target, weapon, mode: frame.mode }),
        rerolls,
        ...(sets.length > 0
          ? { setRolls: Object.fromEntries(sets.map((r) => [r.kind, true])) }
          : {}),
        ...(hitFailsUpTo > 0 ? { hitFailsUpTo } : {}),
        ...(woundFailsUpTo > 0 ? { woundFailsUpTo } : {}),
        ...(hitOneRerolls > 0 ? { hitOneRerolls } : {}),
        ...(rerollHits ? { rerollFailed: { hit: true } } : {}),
        chooseReroll: (kind, die) => {
          if (answered < choices.length) return choices[answered++]!;
          throw new RerollNeeded(kind, die);
        },
      });
    } catch (e) {
      if (!(e instanceof RerollNeeded)) throw e;
      // Ask the owner of the re-roll; the allocation is rolled again from `start` afterwards.
      ctx.rng.state = start;
      const holder = e.kind === 'save' ? target : attacker;
      s.stack.push({
        ...frame,
        at,
        pending: [...pending].map(([t, amount]) => ({ target: t, amount })),
        choices,
        ...(retaliation.length > 0 ? { retaliation } : {}),
      });
      s.stack.push({
        t: 'reaction',
        player: holder.owner,
        options: [
          {
            ability: 'glamourweave',
            unit: holder.id,
            cost: 0,
            reroll: {
              kind: e.kind,
              die: e.die,
              weapon: weapon.name,
              target: target.id,
              ...(e.kind !== 'save' && extra[e.kind] && !glamour[e.kind]
                ? { source: getAbility(extra[e.kind]!)?.name ?? 'Re-roll' }
                : {}),
            },
          },
        ],
        trigger: `reroll:${holder.id}:${e.kind}`,
      });
      return;
    }
    for (const r of sets) {
      if (roll.wasSet[r.kind]) getAbility(r.ability)?.onSetRoll?.(ctx, s.units[r.unit]!, r.kind);
    }
    const spent = roll.rerolled;
    if (spent.hit || spent.wound || spent.save) {
      // A re-roll an effect gives is used first; Glamourweave covers the rest.
      const fromEffects = spendOneRerolls(s, attacker, extra, spent);
      const glamourSpent = {
        hit: spent.hit && !extra.hit,
        wound: spent.wound && !extra.wound,
        save: spent.save,
      };
      spendGlamourweave(s, attacker, target, glamourSpent);
      const kinds = (['hit', 'wound', 'save'] as const).filter((k) => spent[k]);
      const source = fromEffects.length > 0 ? [...new Set(fromEffects)].join(', ') : 'Glamourweave';
      ctx.events.push({
        t: 'note',
        text: `${source}: re-rolled a failed ${kinds.join(', ')} roll.`,
      });
    }
    const ward = rollWard(
      ctx.rng,
      roll.damage + roll.mortal,
      targetWard,
      wardRollModifier(scenario, s, target) -
        (unitGrants(scenario, s, attacker).weaponWardPenalty?.[weapon.name.trim()] ?? 0),
    );
    ctx.events.push({
      t: 'attacks',
      attacker: attacker.id,
      target: target.id,
      weapon: weapon.name,
      mode: frame.mode,
      attacks: roll.attacks,
      hits: roll.hits,
      crits: roll.crits,
      wounds: roll.wounds,
      unsaved: roll.unsaved,
      mortal: roll.mortal,
      damage: ward.taken,
      warded: roll.damage + roll.mortal - ward.taken,
      dice: { ...roll.dice, ward: ward.dice },
    });
    // Soul-Deep Devotion: the target's successful ward rolls.
    wardsSaved(ctx, target, roll.damage + roll.mortal - ward.taken);
    // Treacherous Bond: the target's ward rolls themselves.
    wardRolled(ctx, target, ward.dice);
    if (roll.crits > 0) onCritHits(ctx, attacker, target, frame.mode);
    if (roll.hitOnes) {
      afterHitOneRerolls(ctx, attacker, roll.hitOnes.rerolled, roll.hitOnes.missed);
    }
    countHitOnes(s, attacker, roll.dice.hit);
    pending.set(target.id, (pending.get(target.id) ?? 0) + ward.taken);
    const back = saveRetaliation(scenario, target, frame.mode, roll.dice.save);
    if (back) retaliation.push(back);
    if (frame.mode === 'fight') {
      retaliation.push(...saveRollRetaliation(ctx, target, roll.dice.save));
    }
    // Tiny Braggarts (Mange) and The Right Motivation: hit rolls of 1 are mortal damage on it.
    retaliation.push(...hitRetaliation(scenario, s, target, attacker, frame.mode, roll.dice.hit));
  }
  clearExpiredEffects(s, 'attack');
  allocatePending(ctx, {
    t: 'allocate',
    attacker: attacker.id,
    mode: frame.mode,
    pending: [...pending].map(([target, amount]) => ({ target, amount })),
  });
  // After the attacks: mortal damage on the attacker from its targets' save rolls (I175).
  for (const r of retaliation) {
    if (attacker.status !== 'battlefield') break;
    ctx.events.push({
      t: 'note',
      text: `${r.source}: ${r.amount} mortal damage on ${attacker.name}.`,
    });
    inflictMortalDamage(ctx, attacker, r.amount, r.source);
  }
  hitOnesMortal(ctx, attacker);
  // Burning Up: after the Burning Head's Shoot ability (I207).
  if (frame.mode === 'shoot') {
    burningUp(ctx, attacker);
    afterShoot(ctx, attacker);
  }
}

/** Counts unmodified hit rolls of 1 on effects that punish them (Curse of Scorched Metal). */
function countHitOnes(s: GameState, attacker: UnitState, hits: readonly number[]): void {
  const ones = hits.filter((d) => d === 1).length;
  for (const eff of effectsOnUnit(s, attacker.id)) {
    if (!getAbility(eff.id)?.effectHitOnesMortal) continue;
    eff.data = { ...eff.data, ones: Number(eff.data?.ones ?? 0) + ones, armed: true };
  }
}

/** After an Attack ability: the counted 1s as mortal damage on the attacker, once (Curse of Scorched Metal). */
function hitOnesMortal(ctx: Ctx, attacker: UnitState): void {
  const done = effectsOnUnit(ctx.s, attacker.id).filter(
    (e) => getAbility(e.id)?.effectHitOnesMortal && e.data?.armed === true,
  );
  if (done.length === 0) return;
  ctx.s.effects = (ctx.s.effects ?? []).filter((e) => !done.includes(e));
  for (const eff of done) {
    const amount = Number(eff.data?.ones ?? 0);
    ctx.events.push({
      t: 'note',
      text: `${eff.name}: ${amount} mortal damage on ${attacker.name}.`,
    });
    if (amount > 0 && attacker.status === 'battlefield') {
      inflictMortalDamage(ctx, attacker, amount, eff.name);
    }
  }
}

/** Fight Through the Pain's ability ID in `ability` actions. */
export const FIGHT_THROUGH_THE_PAIN_ID = 'fight-through-the-pain';

/**
 * Allocates rolled attack damage target by target. Before damage is allocated to a unit whose
 * owner holds rage dice, the owner is asked whether to use Fight Through the Pain: the frame
 * goes back on the stack under a `reaction`, and `allocateOne` continues once it is answered.
 */
export function allocatePending(ctx: Ctx, frame: Extract<Frame, { t: 'allocate' }>): void {
  const { s } = ctx;
  while (frame.pending.length > 0) {
    const { target: id } = frame.pending[0]!;
    let amount = frame.pending[0]!.amount;
    const target = s.units[id]!;
    // Starspawned comes off before Fight Through the Pain is offered (the prompt shows what is
    // really allocated); the effect is then spent, so `allocateDamage` does not apply it again.
    const reduced = applyStarspawned(ctx, target, amount);
    if (reduced !== amount) {
      amount = reduced;
      frame.pending = [{ ...frame.pending[0]!, amount }, ...frame.pending.slice(1)];
    }
    // A question before the damage is allocated (Destined to Serve): asked once per entry, the
    // damage waiting under it; its answer may take points off, then the allocation goes on.
    const entry = frame.pending[0]!;
    if (amount > 0 && !entry.poolAsked && target.status === 'battlefield') {
      const hook = damagePoolHookFor(ctx.scenario, s, target);
      if (hook) {
        frame.pending = [{ ...entry, poolAsked: true }, ...frame.pending.slice(1)];
        s.stack.push(frame);
        hook.ask(ctx, target, amount);
        return;
      }
    }
    const rage = s.players[target.owner].rageDice ?? 0;
    // Faction terrain never acts or is acted for (owner's ruling): no Fight Through the Pain.
    const terrain = profileOf(ctx.scenario, target).isFactionTerrain;
    // Stoke the Flames: no rage dice can be spent for the target.
    if (
      amount > 0 &&
      rage > 0 &&
      target.status === 'battlefield' &&
      !terrain &&
      !unitGrants(ctx.scenario, s, target).noFightThroughThePain
    ) {
      s.stack.push(frame);
      s.stack.push({
        t: 'reaction',
        player: target.owner,
        options: [
          {
            ability: 'fightThroughThePain',
            unit: id,
            cost: 0,
            damage: amount,
            maxRageDice: rage,
          },
        ],
        trigger: `pain:${id}:${amount}`,
      });
      return;
    }
    allocateOne(ctx, frame, amount);
  }
}

/** Allocates `amount` to the first pending target and removes it from the frame. */
export function allocateOne(
  ctx: Ctx,
  frame: Extract<Frame, { t: 'allocate' }>,
  amount: number,
): void {
  const { s } = ctx;
  // The frame may share its array with an earlier state (states are copied shallowly), so
  // replace it instead of shifting it.
  const { target: id, source: named, followUp } = frame.pending[0]!;
  frame.pending = frame.pending.slice(1);
  const attacker = s.units[frame.attacker]!;
  const res = allocateDamage(
    ctx,
    s.units[id]!,
    amount,
    named ?? `${attacker.name} (${frame.mode})`,
  );
  if (!named && res.destroyed) devourerFed(ctx.scenario, attacker, s.units[id]!);
  if (!named && frame.mode === 'shoot') harbingerOfHorror(ctx, attacker, s.units[id]!, res.slain);
  if (!named && res.destroyed && frame.mode === 'fight' && attacker.charged) {
    s.destroyedByChargeCombat = [...(s.destroyedByChargeCombat ?? []), id];
  }
  if (!named && frame.mode === 'fight' && res.slain > 0)
    slainRetaliation(ctx, id, attacker, res.slain);
  if (followUp) runMortalFollowUp(ctx, followUp, res, s.units[id]!);
}

/** Ironscale's Fury: dice for each model of `targetId` slain by `attacker`'s combat attacks (I181). */
function slainRetaliation(ctx: Ctx, targetId: UnitId, attacker: UnitState, slain: number): void {
  const target = ctx.s.units[targetId]!;
  for (const r of slainRetaliationDice(ctx.scenario, ctx.s, target)) {
    if (attacker.status !== 'battlefield') return;
    const dice = d6s(ctx, r.dice * slain);
    ctx.events.push({ t: 'roll', player: target.owner, label: r.source, dice });
    const amount = dice.filter((d) => d >= (r.on ?? 5)).length;
    if (amount === 0) continue;
    ctx.events.push({
      t: 'note',
      text: `${r.source}: ${amount} mortal damage on ${attacker.name}.`,
    });
    inflictMortalDamage(ctx, attacker, amount, r.source);
  }
}

/**
 * Allocates the mortal damage queued by `inflictMortalDamage`, asking each target's owner about
 * Fight Through the Pain first (the same prompt as for attack damage). A no-op when none is queued.
 */
export function flushMortalDamage(ctx: Ctx): void {
  const queued = ctx.s.pendingMortal;
  if (!queued || queued.length === 0) return;
  ctx.s.pendingMortal = [];
  // One prompt per unit: its queued entries are added up (sources named once each).
  const merged: typeof queued = [];
  for (const q of queued) {
    const same = merged.find((m) => m.target === q.target);
    if (!same) merged.push({ ...q });
    else {
      same.amount += q.amount;
      if (q.followUp) same.followUp = q.followUp;
      if (!same.source.split(', ').includes(q.source)) same.source += `, ${q.source}`;
    }
  }
  allocatePending(ctx, {
    t: 'allocate',
    attacker: queued[0]!.target,
    mode: 'shoot',
    pending: merged,
  });
}
