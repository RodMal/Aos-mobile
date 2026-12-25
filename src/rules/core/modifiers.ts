/**
 * Attack modifiers, evaluated with the attack in context. Every source of a hit, wound,
 * save, rend or damage modifier reports here as a `Modifier`; `sumModifiers` applies the
 * Companion rule and the caps. Faction abilities (M3/M4) add their own sources to
 * `attackModifiers`.
 */
import type { Weapon } from '../../data/profile.js';
import {
  abilityAttackModifiers,
  ignoresNegativeHitWound,
  unitGrants,
} from '../../engine/abilities/effects.js';
import '../../engine/abilities/commands.js';
import '../../engine/abilities/sylvaneth.js';
import '../../engine/abilities/seraphon.js';
import '../../engine/abilities/manifestation-defs.js';
import '../factions/daughtersOfKhaine.js';
import '../factions/citiesOfSigmar.js';
import '../factions/ogorMawtribes.js';
import '../factions/bladesOfKhorne.js';
import '../factions/disciplesOfTzeentch.js';
import '../factions/tzeentchHorrors.js';
import '../factions/tzeentchDestiny.js';
import '../factions/khazaliteHolds.js';
import '../factions/khazaliteNpc.js';
import '../factions/nighthaunt.js';
import '../factions/nighthauntHeroes.js';
import '../factions/nighthauntUnits.js';
import '../factions/nighthauntLores.js';
import '../factions/lumineth.js';
import '../factions/luminethLores.js';
import '../factions/luminethHeroes.js';
import '../factions/luminethUnits.js';
import '../factions/idoneth.js';
import '../factions/idonethHeroes.js';
import '../factions/idonethUnits.js';
import '../factions/idonethLores.js';
import '../factions/fleshEater.js';
import '../factions/fleshEaterHeroes.js';
import '../factions/fleshEaterUnits.js';
import '../factions/fleshEaterLores.js';
import '../factions/ironjawz.js';
import '../factions/ironjawzHeroes.js';
import '../factions/ironjawzUnits.js';
import '../factions/ironjawzLores.js';
import '../factions/kruleboyz.js';
import '../factions/kruleboyzHeroes.js';
import '../factions/kruleboyzUnits.js';
import '../factions/kruleboyzLores.js';
import '../factions/seraphonExtension.js';
import '../factions/sylvanethWarscrolls.js';
import '../factions/sylvanethExtension.js';
import type { AttackMods } from '../../engine/expected.js';
import { hasKeyword } from '../../engine/query.js';
import { isGuardedHero, unitHasCover } from '../../engine/terrain.js';
import type { AttackMode, GameState, Scenario, UnitState } from '../../engine/types.js';
import { battleplanRules } from '../battleplans/index.js';

export type ModifierStat = 'hit' | 'wound' | 'save' | 'rend' | 'damage';

export interface Modifier {
  stat: ModifierStat;
  value: number;
  /** Shown in logs and tooltips. */
  source: string;
  /**
   * A positive hit, wound or characteristic modifier from a friendly ability is ignored by
   * Companion weapons. Set this when the modifier applies to them anyway (All-out Attack
   * names itself as the exception; a weapon's own abilities always apply).
   */
  appliesToCompanion?: boolean;
}

export interface AttackSituation {
  attacker: UnitState;
  target: UnitState;
  weapon: Weapon;
  mode: AttackMode;
  /** The attacking unit used All-out Attack for this attack. */
  allOutAttack?: boolean;
  /** The target used All-out Defence against this attack. */
  allOutDefence?: boolean;
  /** The attacking unit is shooting via Covering Fire (-1 to hit). */
  coveringFire?: boolean;
}

/** Rend from Anti-X abilities that apply to this target; several are cumulative. */
export function antiRend(scenario: Scenario, weapon: Weapon, target: UnitState): number {
  let rend = 0;
  for (const a of weapon.abilities) {
    if (a.t !== 'anti') continue;
    const applies =
      a.keyword === 'CHARGE' ? target.charged : hasKeyword(scenario, target, a.keyword);
    if (applies) rend += a.rend;
  }
  return rend;
}

/** Damage from Charge (+n Damage) when the attacking unit charged this turn. */
export function chargeDamage(weapon: Weapon, attacker: UnitState): number {
  let dmg = 0;
  for (const a of weapon.abilities) if (a.t === 'chargeDamage' && attacker.charged) dmg += a.value;
  return dmg;
}

/** Every modifier that applies to this attack: weapon abilities and registered abilities/commands. */
export function attackModifiers(
  scenario: Scenario,
  state: GameState,
  a: AttackSituation,
): Modifier[] {
  const out: Modifier[] = [];
  const anti = antiRend(scenario, a.weapon, a.target);
  if (anti) out.push({ stat: 'rend', value: anti, source: 'Anti-X', appliesToCompanion: true });
  const charge = chargeDamage(a.weapon, a.attacker);
  if (charge) {
    out.push({ stat: 'damage', value: charge, source: 'Charge', appliesToCompanion: true });
  }
  const fromAbilities = abilityAttackModifiers(scenario, state, a);
  const grants = unitGrants(scenario, state, a.attacker);
  // Beloved Leader (I228): negative hit and wound modifiers from enemy abilities are ignored.
  const beloved = grants.ignoreEnemyHitWoundPenalties;
  out.push(
    ...(beloved
      ? fromAbilities.filter(
          (m) =>
            !((m.stat === 'hit' || m.stat === 'wound') && m.value < 0) ||
            m.source === 'Covering Fire',
        )
      : fromAbilities),
  );

  if (unitHasCover(scenario, state, a.attacker, a.target, a.mode)) {
    out.push({ stat: 'hit', value: -1, source: 'Cover' });
  }

  if (a.mode === 'shoot' && isGuardedHero(scenario, state, a.target).guarded) {
    out.push({ stat: 'hit', value: -1, source: 'Guarded Hero' });
  }

  const bp = battleplanRules(scenario.battlefield.id);
  if (bp.attackModifiers) {
    out.push(...bp.attackModifiers(scenario, state, a));
  }
  // Dreaded Far and Wide (non-Companion attacks), Key to the Larder (combat attacks) and Guided by
  // the Future (shooting attacks): every negative modifier to hit and wound rolls is ignored (I308,
  // I311).
  const companion = a.weapon.abilities.some((x) => x.t === 'companion');
  let kept = out;
  if (
    (grants.ignoreNegativeHitWound && !companion) ||
    (grants.ignoreNegativeCombatHitWound && a.mode === 'fight') ||
    (grants.ignoreNegativeShootingHitWound && a.mode === 'shoot') ||
    ignoresNegativeHitWound(scenario, state, a)
  ) {
    kept = kept.filter((m) => !((m.stat === 'hit' || m.stat === 'wound') && m.value < 0));
  }
  // Scorching Splash (I609): every positive modifier to hit and wound rolls is ignored.
  if (grants.ignorePositiveHitWound) {
    kept = kept.filter((m) => !((m.stat === 'hit' || m.stat === 'wound') && m.value > 0));
  }
  if (grants.ignorePositiveHit) kept = kept.filter((m) => m.stat !== 'hit' || m.value <= 0);
  return kept;
}

/**
 * Totals modifiers for one weapon. Companion weapons drop positive hit, wound, rend and
 * damage modifiers unless marked `appliesToCompanion`. Hit and wound are capped at +1/-1,
 * save at +1; rend and damage are not capped.
 */
export function sumModifiers(
  mods: readonly Modifier[],
  weapon: Weapon,
  options?: {
    ignoreSaveModifiers?: boolean;
    ignoreNegativeSaveModifiers?: boolean;
    ignorePositiveSaveModifiers?: boolean;
  },
): AttackMods {
  const companion = weapon.abilities.some((x) => x.t === 'companion');
  const total = { hit: 0, wound: 0, save: 0, rend: 0, damage: 0 };
  for (const m of mods) {
    if (companion && m.stat !== 'save' && m.value > 0 && !m.appliesToCompanion) continue;
    total[m.stat] += m.value;
  }
  if (
    options?.ignoreSaveModifiers ||
    (options?.ignoreNegativeSaveModifiers && options.ignorePositiveSaveModifiers)
  ) {
    // Ignoring save modifiers (Song Of The Lost on 8+, owner's ruling 2026-11-11) also ignores
    // the weapon's own Rend: cancel it here, since `rend` is added to the weapon's Rend.
    return { ...capped(total), save: 0, rend: -weapon.rend };
  }
  if (options?.ignoreNegativeSaveModifiers) {
    // Witchbrew (I165): negative save modifiers and positive Rend (a negative modifier to the
    // save roll) are ignored; a positive save modifier and a negative Rend still apply.
    const out = capped(total);
    return {
      ...out,
      save: Math.max(0, out.save),
      rend: Math.min(0, weapon.rend + total.rend) - weapon.rend,
    };
  }
  if (options?.ignorePositiveSaveModifiers) {
    // Wild-eyed Brutality (I403): a positive save modifier and a negative Rend modifier (a
    // positive modifier to the save roll) are ignored; the weapon's own Rend still applies.
    const out = capped(total);
    return { ...out, save: Math.min(0, out.save), rend: Math.max(0, out.rend) };
  }
  return capped(total);
}

function capped(total: {
  hit: number;
  wound: number;
  save: number;
  rend: number;
  damage: number;
}): AttackMods {
  return {
    hit: Math.max(-1, Math.min(1, total.hit)),
    wound: Math.max(-1, Math.min(1, total.wound)),
    save: Math.min(1, total.save),
    rend: total.rend,
    damage: total.damage,
  };
}
