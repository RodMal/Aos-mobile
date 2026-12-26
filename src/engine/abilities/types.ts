import type { UnitProfile, Weapon } from '../../data/profile.js';
import type { AttackSituation, Modifier } from '../../rules/core/modifiers.js';
import type { Ctx } from '../ctx.js';
import type { StepCtx } from '../damage.js';
import type {
  ActiveEffect,
  Allocation,
  CommandId,
  MoveKind,
  Phase,
  Scenario,
  UnitId,
  UnitState,
  GameState,
} from '../types.js';

export type AbilityKind = 'spell' | 'prayer' | 'summon' | 'passive' | 'activated' | 'command';

export type TriggerWindow =
  'afterMove' | 'startOfPhase' | 'endOfPhase' | 'startOfTurn' | 'endOfTurn';

export interface TriggerPayload {
  unit?: UnitState;
  moveKind?: MoveKind;
  phase?: Phase;
}

export interface UnitGrants {
  ward?: number;
  disableWard?: boolean;
  keywords: string[];
  runAndShoot?: boolean;
  runAndCharge?: boolean;
  cannotRun?: boolean;
  ignoreSaveModifiers?: boolean;
  /** Negative modifiers to the unit's save rolls (including Rend) are ignored (Witchbrew). */
  ignoreNegativeSaveModifiers?: boolean;
  /**
   * Positive modifiers to the unit's save rolls (including a negative Rend modifier) are ignored
   * (Blood-drenched: Wild-eyed Brutality).
   */
  ignorePositiveSaveModifiers?: boolean;
  /** The unit cannot use Move abilities: normal moves, runs, retreats or Redeploy (an Invoker). */
  cannotMove?: boolean;
  /** The unit cannot move more than this with Move abilities that are not charges (Infested). */
  maxMove?: number;
  /** Added to the unit's chanting rolls only (Words of Hate). */
  chantingBonus?: number;
  /** Negative modifiers to the unit's control score are ignored (Icon of Grimnir). */
  ignoreNegativeControlScore?: boolean;
  /** Subtracted from the unit's pile-in moves, to a minimum of 1" (Stalwart Resolve). */
  pileInPenalty?: number;
  /** Inches added to the unit's pile-in moves (Might of the Old Ones: Unwavering Vigilance). */
  pileInBonus?: number;
  /** The unit cannot use a Retreat ability. */
  cannotRetreat?: boolean;
  /** Added to every ward roll the unit makes (a penalty is negative). */
  wardRollModifier?: number;
  /** Added to the Move characteristic (when it is above 0). */
  moveBonus?: number;
  chargeRollModifier: number;
  /** The unit may use Shoot abilities after a Retreat ability in the same turn. */
  retreatAndShoot?: boolean;
  /** The unit may use Charge abilities after a Retreat ability in the same turn. */
  retreatAndCharge?: boolean;
  /** Retreat abilities inflict no mortal damage on the unit (Prototype Arco-Combustor Uninhibitor). */
  noRetreatDamage?: boolean;
  /** The lowest charge die is changed to match the highest (Sound the Attack). */
  chargeMatchHighest?: boolean;
  /**
   * Negative hit and wound modifiers from enemy abilities are ignored for the unit's attacks
   * (Beloved Leader). Cover, Guarded Hero, battleplan rules and the unit's own Covering Fire
   * still apply (I228).
   */
  ignoreEnemyHitWoundPenalties?: boolean;
  /** Unmodified 6s of an enemy Eruption of Fury do no D3 mortal damage to it (Aqshian Order of Merit). */
  eruptionSixesImmune?: boolean;
  /** Added to the unit's run rolls (Relentless Bombardment: -2). */
  runRollModifier?: number;
  /** Enemy units cannot pick the unit as the target of shooting or combat attacks (Lurking Spymaster). */
  notTargetableByEnemyAttacks?: boolean;
  /** Spells (by ability id) whose miscast inflicts no mortal damage on the unit (Protective Focus). */
  noMiscastDamageFor?: string[];
  /** Added to the unit's casting and chanting rolls. */
  castingBonus?: number;
  /**
   * The ability (by name) that lets the unit re-roll 1 casting roll or 1 chanting roll each
   * turn (In Dark Communion). The engine re-rolls a failed casting roll or a chanting roll of 1.
   */
  castOrChantReroll?: string;
  /**
   * The ability (by name) that lets the unit re-roll its charge rolls (Strident War Cry). The
   * engine re-rolls a charge roll that fails, once per charge.
   */
  chargeReroll?: string;
  /**
   * A Redeploy roll below this counts as this value (Shadow-Blooded: a roll of 1-3 can be used
   * as 4).
   */
  redeployMinimum?: number;
  /** A run roll below this counts as this (A Splendid Pageant: 4). */
  runMinimum?: number;
  /** Charge rolls for the unit use this many fewer dice, to a minimum of 1 (Heartseekers). */
  chargeDiceFewer?: number;
  /**
   * The ability (by name) that adds 1 to the number of dice rolled for the unit's charge rolls,
   * to a maximum of 3 (Stegadon Charge).
   */
  chargeExtraDie?: string;
  /**
   * The ability (by name) that re-rolls 1 dice of the unit's failed charge roll, the lowest
   * (Pitiless Warlord). Once per charge.
   */
  chargeDieReroll?: string;
  /** Added to the unit's casting rolls for Summon abilities (Arcane Resonance). */
  summonCastingBonus?: number;
  /** Added to the unit's casting rolls only, not chanting rolls (Hexgorgers: -1 for each part). */
  castingRollBonus?: number;
  /** Added to the unit's banishment rolls (Arcane Resonance). */
  banishBonus?: number;
  /** Added to the unit's unbinding rolls (Vision of Arcane Sacrifice). */
  unbindBonus?: number;
  /**
   * The unit's spells are miscast on an unmodified casting roll of this value or less (Vision of
   * Arcane Sacrifice: 4), as well as on a double 1.
   */
  miscastUpTo?: number;
  /** Extra dice for the unit's rally rolls (Icon of Slaughter). */
  extraRallyRolls?: number;
  /** The unit's rallies also give D3 rally points (Icon of Slaughter with a Hag Queen). */
  rallyPointsD3?: boolean;
  /** Enemy units cannot pick the unit for Banish abilities (Roaring Idol). */
  cannotBeBanished?: boolean;
  /**
   * Enemy manifestations (and enemy units too, when `units`) cannot be set up within `range` of
   * the unit (Aura of Agony).
   */
  setUpExclusion?: { range: number; units: boolean };
  /** Ward against mortal damage from Spell and Prayer abilities and manifestations' abilities. */
  magicWard?: number;
  /** Enemy units cannot pick the unit as the target of shooting attacks or spells (The Croneseer). */
  notTargetableByEnemyShootingOrSpells?: boolean;
  /**
   * The ability (by name) that lets the unit re-roll unmodified chanting rolls of 1, every time
   * (The Croneseer, 3+ prophecy tokens).
   */
  chantRerollOnes?: string;
  /** An unmodified hit roll up to this value for an attack that targets the unit fails (The Croneseer). */
  unmodifiedHitsFailUpTo?: number;
  /** An unmodified wound roll up to this value for an attack that targets the unit fails (Mortarch of Grief). */
  unmodifiedWoundsFailUpTo?: number;
  /** Positive modifiers to the unit's control score are ignored (Cacophony of Sorrow, Grief-stricken). */
  ignorePositiveControlScore?: boolean;
  /** The unit cannot be healed or have slain models returned to it (Harrowing Shrieks). */
  cannotBeHealed?: boolean;
  /** Added to the rally points of each 'Rally' the unit uses (Spectral Attendants: Unholy Grail). */
  extraRallyPoints?: number;
  /** A miscast does not stop the unit from casting more spells this turn (The Staff of Power). */
  castsAfterMiscast?: boolean;
  /** The unit cannot use commands. */
  cannotUseCommands?: boolean;
  /**
   * The unit cannot use abilities other than Spell, Unbind and Banish abilities: no moves,
   * charges, shooting, fighting or other activated abilities (Dead for Innumerable Ages).
   */
  onlyMagicAbilities?: boolean;
  /**
   * Enemy units can ignore the unit's combat range for movement and charging, and ignore the
   * unit when they are set up (they still cannot be set up on it) (Dead for Innumerable Ages).
   */
  ignorableByEnemies?: boolean;
  /** Other than Companion, the unit's weapon abilities have no effect. */
  weaponAbilitiesOff?: boolean;
  /** Subtract this from ward rolls for damage from attacks made with the named weapons (Nullshot). */
  weaponWardPenalty?: Record<string, number>;
  /**
   * Negative modifiers to hit and wound rolls for the unit's non-Companion attacks are ignored
   * (Dreaded Far and Wide).
   */
  ignoreNegativeHitWound?: boolean;
  /** Negative modifiers to hit and wound rolls for the unit's combat attacks are ignored (Key to the Larder). */
  ignoreNegativeCombatHitWound?: boolean;
  /** Negative modifiers to hit and wound rolls for the unit's shooting attacks are ignored (Guided by the Future). */
  ignoreNegativeShootingHitWound?: boolean;
  /** Positive modifiers to hit and wound rolls for the unit's attacks are ignored (Scorching Splash). */
  ignorePositiveHitWound?: boolean;
  /** Positive modifiers to hit rolls for the unit's attacks are ignored (Terrifying Spectres). */
  ignorePositiveHit?: boolean;
  /**
   * Negative modifiers to the unit's charge rolls, and to the number of dice rolled for them,
   * are ignored (Dreaded Far and Wide).
   */
  ignoreNegativeCharge?: boolean;
  /** The negative part of `chargeRollModifier` (kept so that `ignoreNegativeCharge` can drop it). */
  chargeRollPenalty?: number;
  /** The unit can use Charge abilities even while it is in combat (Snow Plough). */
  chargeInCombat?: boolean;
  /** The unit cannot use Charge abilities (Plough the Icepath). */
  cannotCharge?: boolean;
  /**
   * The unit's Eruption of Fury inflicts 3 mortal damage (not D3) per unmodified 6 on each enemy
   * unit in combat with it, and 1 (not D3) on itself per unmodified 1 (Cold Fury).
   */
  coldFury?: boolean;
  /**
   * The unit's Eruption of Fury inflicts 3 mortal damage (not D3) per unmodified 6 on each enemy
   * unit in combat with it; its 1s are unchanged (Blade-Limbs).
   */
  eruptionSixesThree?: boolean;
  /** Unmodified save rolls of this value or more for the unit cannot fail (Brass Flesh: 5). */
  saveCannotFailOn?: number;
  /**
   * Ward against damage inflicted by Spell abilities and by abilities (and attacks) of
   * manifestations, not prayers (Blood Marked).
   */
  spellWard?: number;
  /**
   * The ability (by name) that makes the unit's casting roll a miscast when 2 or more of its dice
   * are a 1 or 2 (Hunters of Mystics, on enemy Wizards near the Flesh Hounds).
   */
  miscastOnLowPair?: string;
  /**
   * An unmodified chanting roll of 2 for the unit fails, and an effect of the id `barEffect` (one
   * with `effectBarsRitualPoints`) is laid on it for the rest of the phase (Hunters of Mystics).
   */
  chantFailsOnTwo?: { name: string; barEffect: string };
  /**
   * The ability (by name) that rolls 1 more dice for the unit's charge rolls, to a maximum of 3,
   * and discards 1 of them, the lowest (Beckon the Hunt).
   */
  chargeDiscardDie?: string;
  /**
   * Enemy units' owner cannot spend rage dice for Fight Through the Pain when damage is allocated
   * to the unit (Stoke the Flames: enemy units in combat with its target).
   */
  noFightThroughThePain?: boolean;
  /**
   * The unit cannot be removed from the battlefield by an ability that would set it up elsewhere
   * on the battlefield or in reserve (Fetters of Blood).
   */
  cannotBeSetUpElsewhere?: boolean;
  /**
   * The ability (by name) that changes the lowest dice of the unit's casting rolls to match the
   * highest once they are rolled (Mastery of Magic).
   */
  castMatchHighest?: string;
  /** The ability (by name) that adds a D3 to each of the unit's casting rolls (Arcane Osmosis). */
  castingRollD3?: string;
  /** Commands the unit can use for no command points (Beacon of Sorcery: Magical Intervention). */
  freeCommands?: CommandId[];
  /** The unit can use the 'Redeploy' command even if it was set up this turn (Puckish Misdirection). */
  redeployAfterSetUp?: boolean;
  /** The unit can use the 'Power Through' command though it has not charged (Trick of the Light). */
  powerThroughUncharged?: boolean;
  /** The unit can use the 'Rally' command even if it is in combat (World Banner). */
  rallyInCombat?: boolean;
  /** The unit's Save characteristic is this, when better than its own (Fortitude of the Earth: 3). */
  saveCharacteristic?: number;
  /** Fight Through the Pain removes a damage point from this roll, not 3+ (Elemental Endurance: 2). */
  painRoll?: number;
  /**
   * The unit can use Eruption of Fury though the army has used it this turn, and spends 1 rage dice
   * that counts as 3 (Leashed Fury).
   */
  leashedFury?: boolean;
  /** The ability (by name) that lets the unit re-roll its run rolls: a roll of 1 to 3 is (Surge Forward). */
  runReroll?: string;
  /** The unit's run and charge rolls are halved, rounding up, before modifiers (Counter-current). */
  halvesMoveRolls?: string;
  /** Negative modifiers to the unit's run and charge rolls are ignored (Ironshell Barnacles). */
  ignoreNegativeMoveRolls?: boolean;
  /** The negative part of `runRollModifier` (kept so that `ignoreNegativeMoveRolls` can drop it). */
  runRollPenalty?: number;
  /** Shooting attacks can target the unit only from models within this range (Creeping Mist: 12). */
  shotOnlyWithin?: number;
}

export interface AbilityTargetSpec {
  side: 'friendly' | 'enemy' | 'any';
  range: number;
  whollyWithin?: boolean;
  keywords?: string[];
  excludeKeywords?: string[];
  /** When true, a unit within the caster's Sylvaneth creeping overgrowth also qualifies. */
  allowCreepingOvergrowth?: boolean;
  /** Whether the creeping overgrowth alternative needs "wholly within" (default: `whollyWithin`). */
  creepingOvergrowthWholly?: boolean;
  /** Faction terrain can be picked too (Jade Abjuration: an Awakened Wyldwood). */
  allowFactionTerrain?: boolean;
  filter?: (scenario: Scenario, state: GameState, source: UnitState, target: UnitState) => boolean;
}

export interface AbilityResolveArgs {
  ctx: StepCtx;
  unit: UnitState;
  target?: UnitState;
  secondTarget?: UnitState;
  /** Every target picked, when the ability takes several (`maxTargets`). */
  targets?: UnitState[];
  roll?: number;
  choice?: string;
}

export interface AbilityDefinition {
  /** BSData ability ID (or CommandId for command effects). */
  id: string;
  /** Exact name in BSData `data/` (checked by registry.test.ts when `bsdata` is true). */
  name: string;
  kind: AbilityKind;
  /** True when `id` is a BSData ability ID that must exist in `data/`. */
  bsdata?: boolean;
  unlimited?: boolean;
  /** True when the same caster can cast this spell more than once per phase (e.g. Celestial Deliverance). */
  repeatSameUnit?: boolean;
  castingValue?: number;
  /** Whether this spell has the Unlimited keyword when `caster` uses it (Arcane Focus). */
  unlimitedFor?: (caster: UnitState, scenario: Scenario) => boolean;
  /** Added to the casting roll of this spell now (Protection Of The Everqueen: in the overgrowth). */
  castingRollBonus?: (caster: UnitState, scenario: Scenario, state: GameState) => number;
  /** Added to the casting roll when the spell is cast in the enemy turn (Celestial Reinforcements: -1). */
  enemyTurnCastingModifier?: number;
  chantingValue?: number;
  highChantThreshold?: number;
  /** The high chant's bonus is "you can pick another eligible unit to be a second target". */
  highChantSecondTarget?: true;
  summonWarscrollId?: string;
  summonRange?: number;
  summonMinEnemyGap?: number;
  target?: AbilityTargetSpec;
  /** How many targets may be picked ("up to 3"), when more than one. */
  maxTargets?: number;
  /**
   * Whether the targets picked together are a legal set (Black Horror of Ulgu: all within 3" of
   * one point). Checked when more than one target is picked; each is already a legal target.
   */
  targetsTogether?: (
    scenario: Scenario,
    state: GameState,
    caster: UnitState,
    targets: readonly UnitState[],
  ) => boolean;
  /**
   * The spell's targets when they are destroyed units (Celestial Reinforcements): used in place
   * of `target`'s battlefield search, and the target is passed to `resolve` though it is not on
   * the battlefield.
   */
  destroyedTargets?: (scenario: Scenario, state: GameState, caster: UnitState) => UnitState[];
  canUse?: (scenario: Scenario, state: GameState, unit: UnitState) => boolean;
  /**
   * A Spell or Summon once it is declared with its target, before the casting roll, whatever the
   * roll then does (Bolt of Tzeentch: a unit picked as its target cannot be picked again this
   * turn).
   */
  onDeclare?: (ctx: StepCtx, caster: UnitState, target: UnitState | undefined) => void;
  resolve?: (args: AbilityResolveArgs) => void;
  /** Attack modifiers evaluated when an ActiveEffect with `effect.id === def.id` is in play. */
  effectModifiers?: (
    effect: ActiveEffect,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => Modifier[];
  /** Unit grants evaluated when an ActiveEffect with `effect.id === def.id` is on `unit`. */
  effectGrants?: (
    effect: ActiveEffect,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => Partial<UnitGrants>;
  /** Passive unit grants when `unit`'s profile has this ability. */
  passiveGrants?: (unit: UnitState, scenario: Scenario, state: GameState) => Partial<UnitGrants>;
  /**
   * Grants this ability gives to `unit` while `source`, a unit whose warscroll has it, is on the
   * battlefield (an aura: "friendly units within 12\" of this unit"). It decides range and
   * allegiance itself, and must not read the grants of `unit` or `source`.
   */
  auraGrants?: (
    source: UnitState,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => Partial<UnitGrants>;
  /**
   * Like `auraGrants`, but resolved after every other grant (passive, aura and effect) is merged,
   * and given them as `current`. For "already has X" conditions (Revivifying Energies). Late
   * grants do not see each other.
   */
  lateAuraGrants?: (
    source: UnitState,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
    current: Readonly<UnitGrants>,
  ) => Partial<UnitGrants>;
  /** Attack modifiers for attacks that target a unit whose warscroll has this ability. */
  defenceModifiers?: (
    self: UnitState,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => Modifier[];
  /**
   * Attack modifiers from `source`, a unit on the battlefield whose warscroll has this ability,
   * for attacks that target a unit of `source`'s army (Guardian of the Skies: friendly units
   * wholly within 12" of it). It decides the range and which targets it covers.
   */
  auraDefenceModifiers?: (
    source: UnitState,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => Modifier[];
  /** Attack modifiers for attacks made by a unit whose warscroll (or enhancement) has this ability. */
  offenceModifiers?: (
    self: UnitState,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => Modifier[];
  /**
   * Attack modifiers from the faction terrain of the attacker's army, whose warscroll has this
   * ability, for attacks made by other units of the army (Fierce Guardians).
   */
  terrainModifiers?: (
    terrain: UnitState,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => Modifier[];
  /**
   * Attack modifiers from a manifestation `source` on the battlefield, whose warscroll has this
   * ability, for any attack (Pull of the Nadir: units within 3" of it). It decides the range.
   */
  areaModifiers?: (
    source: UnitState,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => Modifier[];
  /**
   * The lowest unmodified hit roll that is a critical hit for attacks made by a unit whose
   * warscroll has this ability (Bind and Bite), or undefined to leave it unchanged.
   */
  critOn?: (
    self: UnitState,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => number | undefined;
  /**
   * Attacks that target a unit whose warscroll has this ability cannot score critical hits while
   * this returns true (Gromril Shieldwall).
   */
  /** The unit can use the 'Unbind' ability as if it had Wizard (1) (Runes of Spellbreaking). */
  unbindsAsWizard?: boolean;
  /**
   * The unit can use the 'Unbind' ability as if it had Wizard (N), even with no Wizard or Priest
   * level of its own (Brass Collar of Khorne): N unbinding attempts a turn. A function gives the
   * level now (Grisly Trophies of the Gorechosen of Dromm: only while Dromm is on the battlefield).
   */
  unbindLevel?: number | ((unit: UnitState, scenario: Scenario) => number);
  noCritsAgainst?: (
    self: UnitState,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => boolean;
  /** The weapon as `unit` (whose warscroll has this ability) uses it. */
  weaponFor?: (unit: UnitState, weapon: Weapon, scenario: Scenario, state: GameState) => Weapon;
  /**
   * The weapon as `unit` (any unit) uses it while an ActiveEffect with `effect.id === def.id` is
   * in play: the definition decides whom it affects (the effect's target, or enemies in combat
   * with it). For effects that change a weapon's characteristics or abilities.
   */
  effectWeaponFor?: (
    effect: ActiveEffect,
    unit: UnitState,
    weapon: Weapon,
    scenario: Scenario,
    state: GameState,
  ) => Weapon;
  /**
   * A battle trait: the weapon as `unit`, any unit of an army that has the trait, uses it
   * (Gazul, Remember the Fallen!: +1 Attacks while half its models are slain).
   */
  battleTraitWeaponFor?: (
    unit: UnitState,
    weapon: Weapon,
    scenario: Scenario,
    state: GameState,
  ) => Weapon;
  /**
   * While an ActiveEffect of this id is on a Hero: true when `attacker` ignores 'Guarded Hero' on
   * it when picking targets for its shooting attacks (Grudgebearer's Accusation).
   */
  effectIgnoresGuardedHero?: (
    effect: ActiveEffect,
    attacker: UnitState,
    scenario: Scenario,
  ) => boolean;
  /**
   * An enhancement: the profile of the unit that carries it, given its warscroll's (Innate
   * Resonance: Wizard (1)). Worked out once, when the game is set up.
   */
  enhancesProfile?: (profile: UnitProfile) => UnitProfile;
  /**
   * While an ActiveEffect of this id is on a unit, it can use the 'Unbind' ability as if it had
   * Wizard (1), even with no power level of its own (Molten Blessing).
   */
  effectUnbindsAsWizard?: boolean;
  /**
   * While an ActiveEffect with `effect.id === def.id` is on a unit (`targetUnit`), the next
   * casting or chanting roll it makes rolls one extra dice and keeps the highest (2 of 3 for a
   * casting roll, 1 of 2 for a chanting roll); the effect is then used up.
   */
  extraRollDie?: boolean;
  /** Trigger fired at `triggerWindow` while an ActiveEffect with `effect.id === def.id` is in play. */
  triggerWindow?: TriggerWindow;
  onTrigger?: (effect: ActiveEffect, ctx: StepCtx, payload: TriggerPayload) => void;
  /**
   * A battle trait (keyed by its BSData id in `Army.battleTraits`): grants for every unit of an
   * army that has the trait. The definition decides which units it affects.
   */
  battleTraitGrants?: (
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => Partial<UnitGrants>;
  /**
   * A battle trait: attack modifiers, asked for every attack while either army has the trait.
   * The definition decides which side it helps (the attacker's or the target's army).
   */
  battleTraitModifiers?: (sit: AttackSituation, scenario: Scenario, state: GameState) => Modifier[];
  /**
   * While an ActiveEffect with `effect.id === def.id` is in play: the lowest unmodified hit roll
   * that is a critical hit for the attack `sit` (undefined: no change; Coils of the Shadow).
   */
  effectCritOn?: (
    effect: ActiveEffect,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => number | undefined;
  /**
   * Grants an ActiveEffect of this id gives to any unit, not only its target (for example, enemy
   * units in combat with the target). It must not read the grants of `unit`.
   */
  effectAuraGrants?: (
    effect: ActiveEffect,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => Partial<UnitGrants>;
  /**
   * The weapon used for the attack `sit`, given the target (Fury of the Faithful: Crit
   * (Auto-wound) against one enemy unit); undefined: no change.
   */
  effectWeaponAgainst?: (
    effect: ActiveEffect,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => Weapon | undefined;
  /**
   * An effect on the attacking unit: 1 hit roll and/or 1 wound roll of the attack `sit` may be
   * re-rolled, once per phase each (Calculate Firing Solution!).
   */
  effectOneRerolls?: (
    effect: ActiveEffect,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => readonly ('hit' | 'wound')[];
  /** An attack in this situation cannot score critical hits (Prophecy of Futile Endeavours). */
  effectNoCrits?: (
    effect: ActiveEffect,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => boolean;
  /**
   * A unit with an ActiveEffect of this id cannot be healed or have slain models returned to it
   * (Crown of Serpents).
   */
  effectPreventsHealing?: boolean;
  /** Added to the control score of the unit the effect is on (Freeguild Adjutants). */
  effectControlScoreBonus?: (eff: ActiveEffect, unit: UnitState) => number;
  /**
   * The effect's target unit is not visible to `attacker` (an enemy unit) now (The Iron Heart of
   * Khaine: only visible within combat range).
   */
  effectHidesUnit?: (
    effect: ActiveEffect,
    attacker: UnitState,
    target: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => boolean;
  /**
   * Like `effectHidesUnit`, for an effect that hides units other than its target: the definition
   * decides which (Rune of Sanctuary: friendly units near the caster).
   */
  effectAuraHidesUnit?: (
    effect: ActiveEffect,
    attacker: UnitState,
    target: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => boolean;
  /**
   * The enemy units a unit with this ability can pick as targets of its combat attacks, given
   * those it could pick without it (A Glorious Doom: Heroes and Monsters first).
   */
  fightTargets?: (scenario: Scenario, state: GameState, targets: UnitState[]) => UnitState[];
  /**
   * While an ActiveEffect of this id is on `attacker`, the unit its melee attacks must all target
   * when that unit is in combat with it (Murderous Duellist), else undefined.
   */
  /**
   * While an ActiveEffect of this id is on `attacker`, called after each of its attack rolls
   * against `target` that scored any critical hits (Acrobatic Bloodshed).
   */
  effectOnCritHits?: (
    ctx: StepCtx,
    effect: ActiveEffect,
    attacker: UnitState,
    target: UnitState,
    mode: 'shoot' | 'fight',
  ) => void;
  /**
   * Subtracted from the power level of `unit`, a unit whose warscroll has this ability, as it
   * stands now (Battle Damaged on the Lord of Change: 1 at 10 or more damage points).
   */
  powerLevelPenalty?: (unit: UnitState) => number;
  /** The Priest level this ability gives `unit` now, when its profile has the ability (Morgwaeth the Bloodied). */
  priestLevel?: (unit: UnitState, scenario: Scenario) => number;
  /** The Wizard level this ability gives `unit` now, when its profile has the ability (Ylthari). */
  wizardLevel?: (unit: UnitState, scenario: Scenario) => number;
  /** The coherency range of a unit whose warscroll has this ability, in place of 1/2" (Forest Fighters). */
  coherencyRange?: number;
  /** Added to the distance a unit whose warscroll has this ability can pile in (Graceful Leaps). */
  pileInBonus?: number;
  /** A unit whose warscroll has this ability pile-in moves through models in enemy units (Graceful Leaps). */
  pilesInThroughEnemyModels?: boolean;
  /**
   * The model of a unit whose warscroll has this ability that the engine removes last, by its
   * index, because the ability needs it on the battlefield (Karthaen, Huntcaller).
   */
  keepsModel?: number;
  /**
   * While an ActiveEffect of this id is on `attacker`: the units its combat attacks can target, given
   * those they could without it (Twin Tides: only enemy units damaged by the first unit).
   */
  effectFightTargets?: (
    effect: ActiveEffect,
    attacker: UnitState,
    targets: UnitState[],
    scenario: Scenario,
    state: GameState,
  ) => UnitState[];
  /**
   * While an ActiveEffect of this id is on a unit, no other unit of its army can be picked to fight
   * when it can be (Aqshian Sea Nettles).
   */
  effectFightsFirst?: boolean;
  /**
   * Whether the negative modifiers to the hit and wound rolls of the attack `sit` are ignored while
   * an ActiveEffect of this id is in play (Adherent of Kir-Nadarr).
   */
  effectIgnoresNegativeHitWound?: (
    effect: ActiveEffect,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => boolean;
  /**
   * While an ActiveEffect of this id is in play: ward rolls cannot be made for damage points
   * inflicted by the attack `sit` (Winged Reconnoitrer).
   */
  effectIgnoresWards?: (
    effect: ActiveEffect,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => boolean;
  /**
   * An enemy unit has ended a move that passed through or across `terrain`, a faction terrain
   * feature whose warscroll has this ability (Phantasmal Ruin).
   */
  onPassedAcross?: (ctx: StepCtx, terrain: UnitState, unit: UnitState) => void;
  effectForcedFightTarget?: (
    effect: ActiveEffect,
    attacker: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => UnitId | undefined;
  /**
   * `unit` would be destroyed by damage now (its last model is about to be slain): return true
   * when an ability of this definition stops it (Loyal Unto Death). The definition applies the
   * rest of its effect itself; the remaining damage points then have no effect.
   */
  saveFromDestruction?: (ctx: StepCtx, unit: UnitState) => boolean;
  /**
   * A combat or shooting attack targeting a unit with this ability has made its save rolls
   * (`saveDice`, unmodified): the mortal damage to inflict on the attacking unit once the
   * attacks have been resolved (Ulguan Reactions), or 0.
   */
  saveRetaliation?: (mode: 'shoot' | 'fight', saveDice: readonly number[]) => number;
  /**
   * The same for an ability that needs the game to answer (Volcanic Blood: D3 for each save roll
   * of 1 while its prayer is on the unit), on a unit whose warscroll has it.
   */
  saveRollsHurt?: (ctx: StepCtx, unit: UnitState, saveDice: readonly number[]) => number;
  /** The same for an effect on the target of the combat attacks (Ichor of the Ur-Salamander). */
  effectSaveRollsHurt?: (
    ctx: StepCtx,
    effect: ActiveEffect,
    unit: UnitState,
    saveDice: readonly number[],
  ) => number;
  /**
   * The same for an ActiveEffect of this id anywhere in play, whichever unit the combat attacks
   * targeted (Wrath of the Seraphon: the Scar-Veteran's aura over nearby Saurus and Kroxigor).
   */
  effectAuraSaveRollsHurt?: (
    ctx: StepCtx,
    effect: ActiveEffect,
    unit: UnitState,
    saveDice: readonly number[],
  ) => number;
  /**
   * A reaction to a casting, chanting or unbinding roll declared by a friendly `actor`: who may
   * use it (`holder`, a unit with this ability) and what it does. `use` pays for it and returns
   * the bonus to that roll (Talismans of Shadow).
   */
  /**
   * An effect on a unit: the dice rolled each time a model in that unit is slain by a combat
   * attack; each 5+ is 1 mortal damage on the attacking unit once that damage is allocated
   * (Ironscale's Fury). 0 when the effect does not apply.
   */
  effectSlainDice?: (
    effect: ActiveEffect,
    target: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => number;
  /**
   * A unit whose warscroll has this ability: the dice rolled for each of its models slain by a
   * combat attack, and the roll from which each is 1 mortal damage on the attacking unit
   * (Berserk Fury).
   */
  slainDice?: (
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => { dice: number; on: number };
  rollReaction?: {
    kinds: readonly ('cast' | 'chant' | 'unbind' | 'banish')[];
    /** `abilityId` is the Spell or Prayer ability declared, when the roll is a casting or chanting roll. */
    offer: (
      scenario: Scenario,
      state: GameState,
      holder: UnitState,
      actor: UnitState,
      abilityId?: string,
    ) => boolean;
    /**
     * The bonus to the roll. With `amounts`, `amount` is the one picked (each is offered as its
     * own option, `abilityId#amount`). `abilityId` is the declared ability, as for `offer`.
     */
    use: (
      ctx: StepCtx,
      holder: UnitState,
      actor: UnitState,
      amount?: number,
      abilityId?: string,
    ) => number;
    /**
     * A casting, unbinding or banishment roll reaction that changes the roll to this value, which
     * cannot be modified (Tome of Scorched Insight: 12, Master of Destiny: 9); no dice are rolled.
     */
    fixedRoll?: number;
    /** A casting roll reaction after which the spell cannot be unbound (Tome of Scorched Insight). */
    cannotBeUnbound?: boolean;
    /**
     * A casting roll reaction that re-rolls 1 of the casting dice once they are rolled (Arcane
     * Tome): the lowest, when the casting roll would otherwise fail or be a miscast.
     */
    rerollOneDie?: boolean;
    /**
     * A casting roll reaction that acts once the casting dice are rolled (The Searing Eye): it
     * may make the spell a miscast, or add `bonus` to the casting roll.
     */
    afterCastDice?: (
      ctx: StepCtx,
      holder: UnitState,
      actor: UnitState,
      dice: readonly [number, number],
    ) => { bonus: number; miscast: boolean };
    /**
     * Several ways to use it, one option each (Destined Arcana: how many fate points to spend);
     * `amountLabel` names each option.
     */
    amounts?: (
      scenario: Scenario,
      state: GameState,
      holder: UnitState,
      actor: UnitState,
    ) => readonly number[];
    amountLabel?: (amount: number) => string;
  };
  /**
   * `holder`'s ability set a hit, wound or save roll of attacks to 6 (`SetRoll`), and that roll has
   * now been made (Master of Destiny).
   */
  onSetRoll?: (ctx: StepCtx, holder: UnitState, kind: 'hit' | 'wound' | 'save') => void;
  /**
   * A battle trait with a `rollReaction` is used by the unit making the roll (Destined Arcana:
   * "Used By: the unit using that Spell ability"): the actor is its holder, for an army that has
   * the trait.
   */
  traitRollReaction?: boolean;
  /**
   * Added to the control score of a unit with this ability (warscroll or enhancement), once for
   * each objective it contests (Twin-tailed Comet of Honour).
   */
  controlScoreBonus?: (unit: UnitState, scenario: Scenario, state: GameState) => number;
  /**
   * An effect of this definition makes `unit` pay this many more command points to use a command
   * (Might of the Old Ones: Terrifying Presence), 0 for none.
   */
  effectCommandSurcharge?: (
    eff: ActiveEffect,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => number;
  /**
   * While an ActiveEffect of this id is in play: true when no model of `unit` (any unit, not only
   * the effect's target) can contest objectives now (You Messin'?).
   */
  effectAuraBarsContesting?: (
    eff: ActiveEffect,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => boolean;
  /**
   * An effect of this definition makes other units count as contesting an objective (Will of
   * the Slann): each pair's unit adds the control of all its models to that objective.
   */
  effectContestProxies?: (
    eff: ActiveEffect,
    scenario: Scenario,
    state: GameState,
  ) => readonly { objective: string; unit: UnitId }[];
  /** The Control characteristic the effect sets for `unit`, or undefined to leave it. */
  effectControl?: (effect: ActiveEffect, unit: UnitState) => number | undefined;
  /** The unit's moves record the enemy units they pass across this turn (Guild Bombs). */
  tracksPassedAcross?: boolean;
  /** The Control characteristic a passive sets for `unit`, or undefined (Battle Damaged). */
  controlFor?: (unit: UnitState) => number | undefined;
  /** An effect on a unit: the most its control score can be (Agonising Spasms). */
  effectMaxControlScore?: (effect: ActiveEffect, unit: UnitState) => number | undefined;
  /**
   * The most the control score of any `unit` (not only the effect's target) can be while the
   * effect is in play (Reckoning of Sinners: enemies in combat with the target), or undefined.
   */
  effectAuraMaxControlScore?: (
    effect: ActiveEffect,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => number | undefined;
  /**
   * Added to the control score of any `unit` (not only the effect's target) while the effect is
   * in play, once for each objective it contests; a negative value cannot take the unit's score on
   * an objective below 0 (Feast Upon Their Bones).
   */
  effectAuraControlScoreBonus?: (
    effect: ActiveEffect,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => number;
  /**
   * The next time the effect's target makes attacks, each unmodified hit roll of 1 is counted;
   * once those attacks are resolved, that much mortal damage is inflicted on it and the effect
   * ends (Curse of Scorched Metal).
   */
  effectHitOnesMortal?: boolean;
  /**
   * A heroic trait used in place of the effect of 'Activate Place of Power' (Murder Manifested):
   * offered as another choice when `canUse` holds; `resolve` replaces the roll and the boon.
   */
  placeOfPowerReplacement?: {
    text: string;
    canUse?: (scenario: Scenario, state: GameState, unit: UnitState) => boolean;
    resolve: (ctx: Ctx, unit: UnitState) => void;
  };
  /**
   * A battle formation ability that hides `target`'s model `targetIdx` from `attacker`'s model
   * `attackerIdx`. Asked only while `target`'s army has this ability in its battle formation.
   */
  formationHidesModel?: (
    scenario: Scenario,
    state: GameState,
    attacker: UnitState,
    attackerIdx: number,
    target: UnitState,
    targetIdx: number,
  ) => boolean;
  /**
   * Called once a unit whose abilities (warscroll or enhancement) include this one has resolved
   * 'Eruption of Fury' (Rusty Grater).
   */
  afterEruptionOfFury?: (ctx: StepCtx, unit: UnitState) => void;
  /**
   * Called once `unit`, a unit with this ability (warscroll or enhancement), has had `spent` rage
   * dice spent on it with 'Fight Through the Pain' (Amulet of Resonance).
   */
  afterFightThroughThePain?: (ctx: StepCtx, unit: UnitState, spent: number) => void;
  /**
   * Whether the dice of 'Fight Through the Pain' that fail for `unit`, a unit with this ability,
   * are re-rolled now (Aspect of Ironbark); `afterPainRerolls` gets the total of the re-rolls.
   */
  rerollsPainDice?: (unit: UnitState, scenario: Scenario, state: GameState) => boolean;
  afterPainRerolls?: (ctx: StepCtx, unit: UnitState, total: number) => void;
  /** A unit with an ActiveEffect of this id cannot make pile-in moves (The Crusherguts). */
  effectPreventsPileIn?: boolean;
  /** No ritual points can be given to a unit with an ActiveEffect of this id (Hunters of Mystics). */
  effectBarsRitualPoints?: boolean;
  /** A unit with an ActiveEffect of this id can pass through models in enemy units (Crushing Onslaught). */
  effectPassesThroughEnemyModels?: boolean;
  /** A unit with an ActiveEffect of this id can pass through all models (Carve a Path). */
  effectPassesThroughModels?: boolean;
  /**
   * While an ActiveEffect of this id is in play: the enemy unit `unit`'s pile-in moves must be
   * made toward (no model ending further from it), or undefined (Ensnaring Lash).
   */
  effectPileInTarget?: (
    effect: ActiveEffect,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => UnitId | undefined;
  /**
   * Called for `self`, a unit on the battlefield whose warscroll has this ability, when 'Eruption
   * of Fury' has been declared for `erupting` (either army), before it is resolved (Drawn to
   * Slaughter).
   */
  onEruptionDeclared?: (ctx: StepCtx, erupting: UnitState, self: UnitState) => void;
  /**
   * While an ActiveEffect of this id is in play: true when `unit` (any unit, not only the
   * effect's target) cannot use RAMPAGE abilities now (Big Name: Giant-wrestler).
   */
  /**
   * Keywords the effect's target (`targetUnit`) does not have while an ActiveEffect of this id is
   * on it, even when its warscroll gives them (Trapped!: the target does not have FLY).
   */
  effectRemovesKeywords?: readonly string[];
  effectAuraPreventsRampage?: (
    effect: ActiveEffect,
    unit: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => boolean;
  /**
   * While an ActiveEffect of this id is on a Wizard (`targetUnit`), the range and visibility of
   * its next non-Summon spell are measured from the effect's `sourceUnit` instead, which is also
   * treated as the caster for unbinding; the effect is then used up (Conduits of Gut Magic).
   */
  effectSpellFrom?: boolean;
  /**
   * An ActiveEffect of this id, owned by a player, is a spell focus (Magical Focus): the next
   * Spell ability (a summon too) this phase of one of that player's units for which this returns
   * true may measure the range and visibility of its targets from the effect's `sourceUnit` as
   * well as from the caster, and the opponent may measure to it for unbinding. The effect is then
   * used up.
   */
  effectSpellFocus?: (
    scenario: Scenario,
    state: GameState,
    caster: UnitState,
    effect: ActiveEffect,
  ) => boolean;
  /**
   * While an ActiveEffect of this id is on a Priest, the range and visibility of the targets of its
   * Prayer abilities may be measured from the effect's `sourceUnit` too (The Howling Saint).
   */
  effectPrayerFocus?: true;
  /** The spell focus is another place than the effect's `sourceUnit` (Hands Of The Everqueen). */
  effectSpellFocusFrom?: (
    effect: ActiveEffect,
    scenario: Scenario,
    state: GameState,
  ) => UnitState | null;
  /** The spell focus is for a non-Summon spell: a summon neither uses it nor uses it up. */
  effectSpellFocusNotSummons?: boolean;
  /** The spell focus is not used up by a spell: it lasts as long as its effect (Arcane Receptivity). */
  effectSpellFocusLasts?: true;
  /**
   * While an ActiveEffect of this id is in play, a unit of the effect's owner for which this returns
   * true may measure the range of its Unbind and Banish abilities from the effect's `sourceUnit` as
   * well as from itself (Arcane Receptivity).
   */
  effectUnbindFocus?: (
    scenario: Scenario,
    state: GameState,
    unit: UnitState,
    effect: ActiveEffect,
  ) => boolean;
  /**
   * While an ActiveEffect of this id is in play: within this range of its `targetUnit`, units
   * ignore the effects of the Spell abilities of the enemies of the effect's owner, and the
   * weapons of those enemies' manifestations have an Attacks characteristic of 1 at most (Jade
   * Abjuration).
   */
  effectSpellShield?: number;
  /**
   * `self` (a unit with this ability) was picked as a target of the spell or prayer `abilityId`
   * used by `source`: true when that ability has no effect on it (Been There, Done That). The
   * definition rolls and records its own use.
   */
  shrugsOffAbility?: (
    ctx: StepCtx,
    self: UnitState,
    source: UnitState,
    abilityId: string,
  ) => boolean;
  /**
   * As `shrugsOffAbility`, for another unit of the holder's army picked as the target (Cupped
   * Hands of the Old Ones): true when that ability has no effect on `target`.
   */
  shrugsOffForFriend?: (
    ctx: StepCtx,
    holder: UnitState,
    target: UnitState,
    source: UnitState,
    abilityId: string,
  ) => boolean;
  /**
   * Shooting attacks by a unit with this ability: how many unmodified hit rolls of 1 it may
   * re-roll in its current Shoot ability (Powder Gnoblars), 0 for none.
   */
  hitOneRerolls?: (self: UnitState, scenario: Scenario, state: GameState) => number;
  /**
   * After one allocation of such shooting attacks: how many hit rolls of 1 were re-rolled and
   * how many of those re-rolled attacks missed.
   */
  afterHitOneRerolls?: (ctx: StepCtx, self: UnitState, rerolled: number, missed: number) => void;
  /** Once a unit with this ability has resolved a Shoot ability's attacks (Powder Gnoblars). */
  afterShoot?: (ctx: StepCtx, self: UnitState) => void;
  /**
   * Like `effectNegatesCommand`, for a command used by any unit, not only the effect's target: the
   * definition decides which (If I Cannot Rule, None Shall Rule!).
   */
  effectAuraNegatesCommand?: (
    ctx: StepCtx,
    effect: ActiveEffect,
    unit: UnitState,
    command?: CommandId,
  ) => boolean;
  /**
   * `holder`, a unit whose abilities (warscroll or enhancement) include this one: an enemy unit
   * (`caster`) has declared a Spell, Summon or Prayer ability, before its roll (Mirror of Echoing
   * Failures). It must not ask questions.
   * Returning true makes the declared ability fail, with no roll (Infected).
   */
  onEnemyMagicDeclared?: (ctx: StepCtx, holder: UnitState, caster: UnitState) => unknown;
  /**
   * Whether `unit`, a unit whose warscroll has this ability, can use 'Unbind' as if it had Wizard
   * (1) against the enemy spell just cast at `targets`, and what it then adds to the roll
   * (Spell-eaters). `after` runs when that attempt unbound the spell.
   */
  unbindsSpellAt?: {
    can: (
      scenario: Scenario,
      state: GameState,
      unit: UnitState,
      targets: readonly UnitState[],
    ) => boolean;
    bonus: number;
    after: (ctx: StepCtx, unit: UnitState, caster: UnitState) => void;
  };
  /**
   * While an ActiveEffect of this id is on a unit, each time that unit uses a command: true when
   * the command has no effect (it is still paid for and counts as used; Mantle of Entrails).
   */
  effectNegatesCommand?: (ctx: StepCtx, effect: ActiveEffect, unit: UnitState) => boolean;
  /**
   * The first damage point that would be allocated to `unit` each phase is ignored when this
   * returns true (A Choice Cut). Asked for every unit damage is allocated to, so it must be cheap
   * for units it does not cover.
   */
  ignoresFirstDamage?: (scenario: Scenario, state: GameState, unit: UnitState) => boolean;
  /**
   * An effect on `target`: the mortal damage to inflict on `attacker` once its attacks are
   * resolved, for these unmodified hit rolls of an attack that targets `target` (Tiny Braggarts:
   * Mange, 1 for each 1), or 0.
   */
  effectHitRetaliation?: (
    effect: ActiveEffect,
    target: UnitState,
    attacker: UnitState,
    mode: 'shoot' | 'fight',
    hitDice: readonly number[],
    scenario: Scenario,
    state: GameState,
  ) => number;
  /**
   * While an ActiveEffect of this id is on `attacker`, the unit all its shooting attacks must
   * target (Ogor-Made Ammunition), else undefined.
   */
  effectForcedShootTarget?: (
    effect: ActiveEffect,
    attacker: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => UnitId | undefined;
  /**
   * `unit` (a unit with this ability) would be automatically destroyed now: return true when the
   * ability stops it (Avatar of Destruction); the definition applies the rest itself.
   */
  avoidsAutoDestroy?: (ctx: StepCtx, unit: UnitState, source: string) => boolean;
  /** Every failed hit roll for the attack `sit` by a unit with this ability is re-rolled (Gnoblar Minions). */
  rerollsHits?: (
    self: UnitState,
    sit: AttackSituation,
    scenario: Scenario,
    state: GameState,
  ) => boolean;
  /**
   * `self` (a unit with this ability) was picked as the target of `source`'s activated ability
   * `abilityId`, from an artefact of power of `source`'s army: true when it has no effect on
   * `self` (Tiny Braggarts: Peggz).
   */
  shrugsOffArtefact?: (
    ctx: StepCtx,
    self: UnitState,
    source: UnitState,
    abilityId: string,
  ) => boolean;
  /**
   * A reaction of the caster's own army to a friendly spell that met its casting value and was not
   * unbound (Spellmaster): `holder`, a unit with this ability, may make an unbinding roll of 2D6
   * against it. `against` is what the roll must exceed: the casting roll or the spell's casting
   * value. `offer` says whether it may be used now; `after` records the use and, when `unbound`,
   * applies what follows.
   */
  ownUnbind?: {
    against: 'roll' | 'value';
    offer: (scenario: Scenario, state: GameState, holder: UnitState, caster: UnitState) => boolean;
    after: (ctx: StepCtx, holder: UnitState, unbound: boolean) => void;
  };
  /**
   * `unit` (a unit with this ability) has just made `saved` successful ward rolls against damage
   * (an attack's or mortal damage), before that damage is allocated (Soul-Deep Devotion).
   */
  onWardsSaved?: (ctx: StepCtx, unit: UnitState, saved: number) => void;
  /**
   * `unit`, a friendly unit of `holder` (a unit with this ability; it may be `unit` itself), has just
   * made `saved` successful ward rolls against damage, before that damage is allocated (Circling
   * Terrawings).
   */
  onFriendWardsSaved?: (ctx: StepCtx, holder: UnitState, unit: UnitState, saved: number) => void;
  /**
   * `unit` (a unit with this ability) has just declared a Shoot ability with these weapon
   * allocations, before any attack is made (Concentrated Beam).
   */
  onShootDeclared?: (ctx: StepCtx, unit: UnitState, allocations: readonly Allocation[]) => void;
  /**
   * `shooter`, an enemy unit of `holder` (a unit with this ability, which may be in reserve), has
   * just declared a Shoot ability with these allocations, before any attack is made (Reptilian
   * Instincts).
   */
  onEnemyShootDeclared?: (
    ctx: StepCtx,
    holder: UnitState,
    shooter: UnitState,
    allocations: readonly Allocation[],
  ) => void;
  /**
   * `unit` (a unit with this ability) has just made ward rolls (`dice`, unmodified) against damage
   * (an attack's or mortal damage), before that damage is allocated (Treacherous Bond).
   */
  onWardRolls?: (ctx: StepCtx, unit: UnitState, dice: readonly number[]) => void;
  /**
   * While an ActiveEffect of this id is on a Wizard (`targetUnit`), its next non-Summon spell makes
   * no casting roll: a dice is rolled instead, and on this value or more the spell is cast and
   * cannot be unbound; the effect is then used up (Scrolls of Sorcery).
   */
  effectDiceCast?: number;
  /**
   * While an ActiveEffect of this id is on a Wizard (`targetUnit`), its next Spell ability (a summon
   * too) uses this value in place of a casting roll, and it cannot be modified; the effect is then
   * used up (Magical Supremacy: 12).
   */
  effectFixedCast?: number;
  /**
   * While an ActiveEffect of this id is on a Wizard in reserve (`targetUnit`), it can cast one spell
   * as if it stood where model `data.model` of `sourceUnit` stands, which is treated as the caster
   * (Arch-Deceiver). `data.ready` is true until the spell is declared.
   */
  effectCastsFromReserve?: true;
  /** Other Spell abilities a unit with this ability can use now, by id (Aura of Celennar). */
  knowsSpells?: (scenario: Scenario, state: GameState, unit: UnitState) => readonly string[];
  /**
   * The units `charger` (an enemy of `source`, a unit on the battlefield whose warscroll has this
   * ability) cannot end a charge move within 1/2" of (Masters of the Silver Towers).
   */
  chargeEndExclusion?: (
    source: UnitState,
    charger: UnitState,
    scenario: Scenario,
    state: GameState,
  ) => UnitState[];
}
