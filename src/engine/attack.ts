/**
 * The attack sequence for one weapon against one target: hit, wound, save, damage. Pure:
 * the dice come from the cursor it is given. Wards are rolled when damage is allocated
 * (see `rollWard`), so every source of damage passes through them.
 *
 * Ported from aos-webapp `rules/combat.ts`, `weaponAbilities.ts` and `dice.ts`
 * (GHB 2026-27 Core Rules 16.0-20.0), re-typed for this engine's `Weapon`.
 */
import type { Weapon } from '../data/profile.js';
import { rollDice } from './ctx.js';
import { chooseCrit, type AttackMods, type CritAbility, type TargetDefence } from './expected.js';
import type { RngCursor } from './rng.js';

/** Hit and wound modifiers are capped at +1 and -1 (Core Rules 17.1). */
export function clampRollModifier(m: number): number {
  return Math.max(-1, Math.min(1, m));
}

/** Save modifiers are capped at +1 and have no floor (Core Rules 17.1). */
export function clampSaveModifier(m: number): number {
  return Math.min(1, m);
}

/** A hit roll succeeds when the modified roll reaches the target; an unmodified 1 always
 * fails. A 6 has no special effect unless the weapon has a Crit ability (owner's ruling). */
export function hitSucceeds(die: number, hit: number, mod: number): boolean {
  return die !== 1 && die + mod >= hit;
}

/** An unmodified 1 always fails. */
export function woundSucceeds(die: number, wound: number, mod: number): boolean {
  return die !== 1 && die + mod >= wound;
}

/** `save` 7 means no save. Rend is subtracted from the roll; an unmodified 1 fails. */
export function saveSucceeds(die: number, save: number, rend: number, mod: number): boolean {
  if (save >= 7) return false;
  return die !== 1 && die + mod - rend >= save;
}

export function hasAbility(weapon: Weapon, t: Weapon['abilities'][number]['t']): boolean {
  return weapon.abilities.some((a) => a.t === t);
}

/**
 * Attacks made by `models` models with `weapon`. A variable Attacks characteristic is
 * rolled per model. `champions` of those models add 1, except with Companion weapons.
 */
export function rollAttackCount(
  rng: RngCursor,
  weapon: Weapon,
  models: number,
  champions: number,
): number {
  const bonus = hasAbility(weapon, 'companion') ? 0 : Math.min(champions, models);
  let n = bonus;
  for (let i = 0; i < models; i++) n += Math.max(0, rollDice(rng, weapon.attacks));
  return n;
}

export interface AttackInput {
  weapon: Weapon;
  attacks: number;
  /** Already capped (see `sumModifiers`). */
  mods: AttackMods;
  target: TargetDefence;
  /** Force a critical-hit ability; by default the best one is chosen. */
  crit?: CritAbility | null;
  /** The lowest unmodified hit roll that is a critical hit (Coils of the Shadow: 5); default 6. */
  critOn?: number;
  /**
   * Re-rolls available (Glamourweave): each is spent on one failed roll of its kind, the one
   * `chooseReroll` says yes to (every failed roll of that kind is put to it, in order, until one is).
   * Without `chooseReroll` the first failed roll is re-rolled.
   */
  rerolls?: { hit?: boolean; wound?: boolean; save?: boolean };
  /** Every failed roll of these kinds is re-rolled, not counted as a re-roll above. */
  rerollFailed?: { hit?: boolean };
  /** An unmodified hit roll up to this value fails and the sequence ends (The Croneseer: 4). */
  hitFailsUpTo?: number;
  /** An unmodified wound roll up to this value fails and the sequence ends (Mortarch of Grief: 4). */
  woundFailsUpTo?: number;
  /** The first roll of these kinds is a 6 that cannot be modified, no dice rolled (Master of Destiny). */
  setRolls?: { hit?: boolean; wound?: boolean; save?: boolean };
  chooseReroll?: (kind: 'hit' | 'wound' | 'save', die: number) => boolean;
  /** Up to this many unmodified hit rolls of 1 are re-rolled (Powder Gnoblars). */
  hitOneRerolls?: number;
}

/** Thrown by a `chooseReroll` that needs the player's answer before the sequence can go on. */
export class RerollNeeded extends Error {
  constructor(
    readonly kind: 'hit' | 'wound' | 'save',
    readonly die: number,
  ) {
    super(`A ${kind} re-roll needs an answer.`);
  }
}

export interface AttackRoll {
  attacks: number;
  hits: number;
  crits: number;
  wounds: number;
  /** Wounds that got past the save. */
  unsaved: number;
  /** Mortal damage from Crit (Mortal), before wards. */
  mortal: number;
  /** Damage from unsaved wounds, before wards. */
  damage: number;
  crit: CritAbility | null;
  dice: { hit: number[]; wound: number[]; save: number[] };
  /** Which of the offered re-rolls were spent. */
  rerolled: { hit: boolean; wound: boolean; save: boolean };
  /** Which of `setRolls` were made. */
  wasSet: { hit: boolean; wound: boolean; save: boolean };
  /** With `hitOneRerolls`: how many hit rolls of 1 were re-rolled, and how many of those missed. */
  hitOnes?: { rerolled: number; missed: number };
}

export function rollAttackSequence(rng: RngCursor, input: AttackInput): AttackRoll {
  const { weapon, mods, target } = input;
  const crit = input.crit !== undefined ? input.crit : chooseCrit(weapon, mods, target);
  const damageRoll = (): number => Math.max(0, rollDice(rng, weapon.damage) + mods.damage);
  const avail = {
    hit: input.rerolls?.hit ?? false,
    wound: input.rerolls?.wound ?? false,
    save: input.rerolls?.save ?? false,
  };
  const rerolled = { hit: false, wound: false, save: false };
  const wasSet = { hit: false, wound: false, save: false };
  // The roll just made was set to a 6 that cannot be modified: only a target above 6 fails it.
  let setNow = false;
  // Rolls `die`; a failed one is rolled again when a re-roll of `kind` is left.
  const roll = (kind: 'hit' | 'wound' | 'save', failed: (die: number) => boolean): number => {
    setNow = !!input.setRolls?.[kind] && !wasSet[kind];
    if (setNow) {
      wasSet[kind] = true;
      return 6;
    }
    let die = rng.int(1, 6);
    if (
      avail[kind] &&
      !rerolled[kind] &&
      failed(die) &&
      (input.chooseReroll?.(kind, die) ?? true)
    ) {
      rerolled[kind] = true;
      die = rng.int(1, 6);
    } else if (kind === 'hit' && input.rerollFailed?.hit && failed(die)) {
      die = rng.int(1, 6);
    }
    return die;
  };

  // 1. Hit rolls. An unmodified 6 is a critical hit only for a weapon with a Crit ability;
  // otherwise it is an ordinary roll.
  const hitDice: number[] = [];
  let hits = 0;
  let crits = 0;
  const critOn = input.critOn ?? 6;
  const failsUpTo = input.hitFailsUpTo ?? 0;
  const hitFails = (d: number): boolean =>
    d <= failsUpTo || (!(d >= critOn && crit !== null) && !hitSucceeds(d, weapon.hit, mods.hit));
  let onesLeft = input.hitOneRerolls ?? 0;
  const hitOnes = { rerolled: 0, missed: 0 };
  for (let i = 0; i < input.attacks; i++) {
    let die = roll('hit', hitFails);
    if (die === 1 && onesLeft > 0) {
      onesLeft--;
      hitOnes.rerolled++;
      die = rng.int(1, 6);
      if (hitFails(die)) hitOnes.missed++;
    }
    hitDice.push(die);
    if (die <= failsUpTo) continue;
    if (die >= critOn && crit !== null) crits++;
    else if (hitSucceeds(die, weapon.hit, setNow ? 0 : mods.hit)) hits++;
  }
  let toWound = hits;
  let autoWounds = 0;
  let mortal = 0;
  if (crit === 'crit2Hits') toWound += 2 * crits;
  else if (crit === 'critAutoWound') autoWounds = crits;
  else if (crit === 'critMortal') {
    // Mortal damage equal to the Damage characteristic; the sequence ends for those.
    for (let i = 0; i < crits; i++) mortal += damageRoll();
  } else toWound += crits;
  const totalHits = hits + crits + (crit === 'crit2Hits' ? crits : 0);

  // 2. Wound rolls.
  const woundDice: number[] = [];
  let wounds = autoWounds;
  const woundFailsUpTo = input.woundFailsUpTo ?? 0;
  const wounded = (d: number): boolean =>
    d > woundFailsUpTo && woundSucceeds(d, weapon.wound, mods.wound);
  for (let i = 0; i < toWound; i++) {
    const die = roll('wound', (d) => !wounded(d));
    woundDice.push(die);
    if (setNow ? weapon.wound <= 6 : wounded(die)) wounds++;
  }

  // 3. Save rolls, one per wound (none at all for a unit without a save).
  const saveDice: number[] = [];
  let unsaved = 0;
  const rend = Math.max(0, weapon.rend + mods.rend);
  for (let i = 0; i < wounds; i++) {
    if (target.save >= 7) {
      unsaved++;
      continue;
    }
    const cannotFail = target.saveCannotFailOn;
    const saved = (d: number): boolean =>
      (cannotFail !== undefined && d >= cannotFail) ||
      saveSucceeds(d, target.save, rend, mods.save);
    const die = roll('save', (d) => !saved(d));
    saveDice.push(die);
    if (!setNow && !saved(die)) unsaved++;
  }

  // 4. Damage: rolled per unsaved wound for a variable Damage characteristic.
  let damage = 0;
  for (let i = 0; i < unsaved; i++) damage += damageRoll();

  return {
    attacks: input.attacks,
    hits: totalHits,
    crits,
    wounds,
    unsaved,
    mortal,
    damage,
    crit,
    dice: { hit: hitDice, wound: woundDice, save: saveDice },
    rerolled,
    wasSet,
    ...(input.hitOneRerolls ? { hitOnes } : {}),
  };
}

/** Ward rolls: one per damage point; each roll that reaches `ward` negates that point. */
export function rollWard(
  rng: RngCursor,
  damage: number,
  ward: number | null,
  modifier = 0,
): { taken: number; dice: number[] } {
  if (ward === null || damage <= 0) return { taken: Math.max(0, damage), dice: [] };
  const dice: number[] = [];
  let taken = 0;
  for (let i = 0; i < damage; i++) {
    const die = rng.int(1, 6);
    dice.push(die);
    if (die + modifier < ward) taken++;
  }
  return { taken, dice };
}
