/**
 * The engine contract. The UI, the NPC and the tests all talk to the engine through these
 * types only.
 *
 * Design rules:
 * - `GameState` is plain JSON-serialisable data. Static data (profiles, battlefield, army
 *   lists) lives in the `Scenario`, never in the state.
 * - All randomness comes from `GameState.rng`, so a game is fully described by its scenario,
 *   its seed and its list of actions (save, resume, replay, bug reports).
 * - The engine is decision-driven. `decision(state)` says which player must choose what next;
 *   that player answers with an `Action`. This holds during the opponent's turn too (fight
 *   picks, reactions), which is how the human gets prompted while the NPC is playing.
 * - Dice and placement are separate steps: a charge is declared and rolled, then placed.
 * - `apply` never mutates its input and throws `IllegalActionError` for illegal actions.
 */
import type { Footprint } from '../geom/index.js';
import type { Battlefield } from '../data/battlefield.js';
import type { Army } from '../data/lists.js';
import type { Side } from '../data/map-schema.js';
import type { UnitProfile } from '../data/profile.js';

export type PlayerId = 0 | 1;
export type UnitId = string;

export const PHASES = ['hero', 'movement', 'shooting', 'charge', 'combat', 'end'] as const;
export type Phase = (typeof PHASES)[number];

export type MoveKind = 'normal' | 'run' | 'retreat';

// ─── Pack extension state (P1) ──────────────────────────────────────────────────

/** A plain-JSON value: what a faction pack may keep in the game state. */
export type PackJson = string | number | boolean | null | PackJson[] | { [key: string]: PackJson };

/**
 * State a private faction pack keeps on an army or a unit (counters, tokens, choices), keyed by
 * the pack's id: `player.ext['my-pack'] = { tokens: 3 }`. Plain JSON, deep-copied by
 * `cloneState`; absent in every game without a pack. Only the pack that owns a key writes it.
 * See `docs/PRIVATE-PACKS.md` and the hook points in `src/engine/extensions.ts`.
 */
export type PackStateByPack = Record<string, { [key: string]: PackJson }>;

/** One answer a private pack's question offers (`packChoice`). */
export interface PackChoiceOption {
  /** What `choose` names; no commas. A unit ID when the options are units. */
  id: string;
  label: string;
  /** A line of explanation under the label. */
  detail?: string;
}

/**
 * A question a private faction pack asks one player (`pushPackChoice` in `extensions.ts`): pick
 * `min` to `max` of `options`. The pack's `onChoice` hook gets the answer. `key` and `data` are
 * the pack's own, to tell its questions apart.
 */
export interface PackChoiceFrame {
  t: 'packChoice';
  packId: string;
  player: PlayerId;
  key: string;
  title: string;
  prompt: string;
  options: PackChoiceOption[];
  min: number;
  max: number;
  /** Unit options: the board highlights them and a tap picks one. */
  units?: boolean;
  /** What `defaultAction` (and an engine-driven game) answers: these ids, else a pass or the first `min`. */
  defaults?: string[];
  data?: { [key: string]: PackJson };
}

/**
 * A question a battleplan twist asks one player (`pushBattleplanChoice` in `src/rules/battleplans`):
 * pick `min` to `max` of `options`. The battleplan's `onChoice` hook gets the answer.
 */
export interface BattleplanChoiceFrame {
  t: 'battleplanChoice';
  battleplanId: string;
  player: PlayerId;
  key: string;
  title: string;
  prompt: string;
  options: PackChoiceOption[];
  min: number;
  max: number;
  /** What `defaultAction` (and an engine-driven game) answers: these ids, else a pass or the first `min`. */
  defaults?: string[];
  data?: { [key: string]: PackJson };
}

// ─── Static data ────────────────────────────────────────────────────────────────

/** Everything about a game that never changes while it is played. */
export interface Scenario {
  battlefield: Battlefield;
  armies: [Army, Army];
  /** The map side (territory) each player holds. */
  sides: [Side, Side];
  /** Unit profiles by `UnitProfile.id`. */
  profiles: Record<string, UnitProfile>;
  rounds: number;
}

// ─── State ──────────────────────────────────────────────────────────────────────

/** One model. Its index in `UnitState.models` is its index in `UnitProfile.models`. */
export interface ModelState {
  /** Base centre in inches (origin top-left, x right, y down). */
  x: number;
  y: number;
  /** Degrees, clockwise on screen. Only matters for oval and rectangular bases. */
  rot: number;
  alive: boolean;
}

export interface UnitState {
  id: UnitId;
  owner: PlayerId;
  profileId: string;
  name: string;
  /** Index of this unit in its army list. */
  armyIndex: number;
  models: ModelState[];
  /** Damage points allocated to the unit and not yet enough to slay a model. */
  damage: number;
  status: 'battlefield' | 'reserve' | 'destroyed';
  // Per-turn flags, cleared at the start of each turn.
  /** The move this unit made in the movement phase this turn. */
  moved: MoveKind | null;
  charged: boolean;
  shot: boolean;
  fought: boolean;
  /**
   * The unit declined to attack enemy faction terrain this turn; it may still fight if an
   * enemy unit comes within its combat range.
   */
  declinedTerrainFight?: boolean;
  /** Set once the unit has declared a charge this turn, whether or not the charge succeeded. */
  chargeDeclared?: boolean;
  /** The command this unit has used in the current phase (a unit may use one per phase). */
  commandUsed?: CommandId | null;
  /**
   * The unit used All-out Attack this turn: -1 to its save rolls until the end of the turn.
   * The +1 to hit applies only to the attacks it was used for (the `resolve` frame's flag).
   */
  allOutAttack?: boolean;
  /**
   * Spell, prayer, unbind and banish abilities used by this unit in the current turn; they
   * share the power level (Wizard (N) / Priest (N)), so a Wizard (3) can attempt three unbinds
   * in each enemy turn. Reset at the start of every turn.
   */
  castsUsed?: number;
  /** Subtracted from the power level until it is cleared (Prophecy of Exile). */
  powerLevelPenalty?: number;
  /**
   * Subtracted from the power level while an aura holds, kept up to date by the faction that
   * owns the aura (Mystery Meat, Eat 'Em Alive: enemy units in combat with the unit).
   */
  powerLevelAuraPenalty?: number;
  /** Added to the power level for the rest of the battle (More Meat for the Pot...). */
  powerLevelBonus?: number;
  /** The unit miscast this phase: no more spell or summon abilities this phase. */
  miscast?: boolean;
  /** Spell abilities the unit cannot use again for the rest of the battle (Tome of Scorched Insight). */
  barredSpells?: string[];
  /** Ritual points accumulated by a Priest across turns until a prayer is answered. */
  ritualPoints?: number;
  /** Ability IDs used by this unit in the current turn (Rule of One per unit). */
  abilitiesUsed?: string[];
  /**
   * Enemy units this unit's moves passed across this turn, kept only for a unit with an ability
   * that asks (Guild Bombs, `tracksPassedAcross`).
   */
  passedAcross?: UnitId[];
  /**
   * Sunblood Pack: its Venomites tag was removed (Venomite Swarm rolled a 1). The tag is not a
   * model on the board: a Sunblood Pack carries it from the start, and this marks it gone (I104, R17).
   */
  venomitesGone?: boolean;
  /**
   * The unit was brought back by a replacement command (The Land Awakens, The Goddess Of
   * Life). A unit is replaced once only, and a replacement unit cannot be replaced (Core 24.2).
   */
  replaced?: boolean;
  /** A replacement unit does not keep the enhancements of the unit it replaces (Core 24.2). */
  enhancementsLost?: boolean;
  /** Its artefact of power has no effect now (Arcane Nullification). */
  artefactOff?: boolean;
  /**
   * A replacement unit never has more models than it was set up with (owner, 2026-11-20): the
   * models dropped at the replacement cannot be returned. Unset on any other unit.
   */
  maxModels?: number;
  /**
   * The models from this index on were added to the unit during the battle (Split Again, see
   * `addedModels.ts`). Unset on a unit that has gained none.
   */
  addedFrom?: number;
  /** Set when a unit/manifestation was set up on the battlefield this turn (bars movement-phase moves). */
  setUpThisTurn?: boolean;
  /**
   * A unit in `status: 'reserve'` that was set up in reserve in ambush (Hidden Hunters, Core
   * 24.1): it counts as deployed and waits for Chameleon Ambush; destroyed at the start of round 4.
   */
  inAmbush?: boolean;
  /** True for summoned manifestation units. */
  isManifestation?: boolean;
  /**
   * For a manifestation: the unit that summoned it. When that unit is destroyed, the
   * manifestation is destroyed at once (owner's ruling, 2026-11-12).
   */
  summonedBy?: UnitId;
  /** Set while the unit is casting/chanting via Magical Intervention (-1 to the roll). */
  magicalIntervention?: boolean;
  /** Malevolent Maelstrom: its maelstrom points (Necrotic Vortex), at most 6. */
  maelstrom?: number;
  /**
   * The unit's charge roll was re-rolled this turn (Increase Time Flow): a roll is re-rolled
   * once only. Cleared at the start of each turn.
   */
  chargeRerolled?: boolean;
  /**
   * The unit's charge roll this turn was made for Merciless Ambush, so a re-roll of it is one too
   * (a new X), not a charge. Cleared at the start of each turn.
   */
  ambushRolled?: boolean;
  /** One dice of the unit's charge roll was re-rolled this turn (Pitiless Warlord). */
  chargeDieRerolled?: boolean;
  /**
   * Soulsnare Shackles: the enemy units picked by Bound for the Great Oubliette this turn (the
   * same unit cannot be picked twice in a turn). Cleared at the start of each turn.
   */
  oublietteTargets?: UnitId[];
  /** Per-unit state owned by private faction packs (P1), by pack id. */
  ext?: PackStateByPack;
  /**
   * The faction terrain feature this one-model unit stands on (a Shrine Guardian on the Shrine
   * Luminor): it is at the feature's position, and ranges and visibility to it are measured to
   * the feature (`profileId` is the feature's profile), not to its own base.
   */
  aboard?: { on: UnitId; profileId: string };
}

export type TacticTier = 'affray' | 'strike' | 'domination' | 'completed';

export interface PlayerState {
  cp: number;
  vp: number;
  /** Victory points scored in each battle round so far (index 0 is round 1). */
  vpByRound: number[];
  /** Commands this army has used in the current phase (each command once per army per phase). */
  commandsUsed?: CommandId[];
  /** The Goddess Of Life has been used (once per battle). */
  goddessOfLifeUsed?: boolean;
  /** Ability IDs this army has used in the current turn ("Once Per Turn (Army)"). */
  usedOncePerTurn?: string[];
  /** Once-per-battle abilities used, as `<unit id>:<ability id>`. */
  usedOncePerBattle?: string[];
  /** Non-UNLIMITED spell and prayer ability IDs attempted by this army in the current turn. */
  spellsAttempted?: string[];
  /** GHB 2026-27 Scourge of Aqshy Fury level (0..7; attacker starts at 1, defender at 2). */
  furyLevel?: number;
  /** GHB 2026-27 Fury season Rage dice pool for this player. */
  rageDice?: number;
  /** Fury season abilities used by this player in the current turn. */
  furyUsedThisTurn?: string[];
  /** Current step ('affray' -> 'strike' -> 'domination' -> 'completed') for each Battle Tactic card ID. */
  tacticProgress?: Record<string, TacticTier>;
  /** Enemy Hero chosen as the fugitive for Burning for Vengeance. */
  fugitiveUnit?: UnitId | null;
  /** `round:turnIndex` of the turn in which this player last set up a further Awakened Wyldwood. */
  wyldwoodSetUpTurn?: string;
  /** Terrain features and objectives this player has set ablaze (Scorched Earth), by id. */
  ablaze?: string[];
  /** Terrain feature ID chosen as the enemy hideout for Blazing Onslaught. */
  hideoutTerrain?: string | null;
  /** Per-army state owned by private faction packs (P1), by pack id. */
  ext?: PackStateByPack;
}

export interface ObjectiveState {
  id: string;
  controller: PlayerId | null;
  /** Treacherous Ground: whether this objective is currently stable (set only on plans that use it). */
  stable?: boolean;
  /** Power of the Realms: whether this objective is currently the primary objective. */
  primary?: boolean;
}

export type EffectExpiry = 'attack' | 'phase' | 'turn' | 'startOfNextTurn' | 'battle';

/** A timed buff or debuff in play, stored as plain JSON data. */
export interface ActiveEffect {
  /** BSData ability id or CommandId that created this effect. */
  id: string;
  name: string;
  sourceUnit: UnitId;
  targetUnit: UnitId;
  owner: PlayerId;
  expires: EffectExpiry;
  data?: Record<string, number | string | boolean>;
}

/**
 * A step in progress that needs a further answer. The top frame decides the next decision;
 * with an empty stack the decision is the current phase's main decision.
 */
export type Frame =
  /**
   * A declared charge waiting for its roll while the opponent answers a reaction to it
   * (Bristling Attitude). Resolved by the reaction handler, never decided on directly.
   */
  | { t: 'chargeRoll'; unit: UnitId }
  | {
      t: 'priority';
      winner: PlayerId;
      rolls: [number, number];
      /** Round 1: the choice is made by deployment, not a roll (`rolls` are then 0). */
      reason?: 'deployment';
    }
  | {
      t: 'place';
      unit: UnitId;
      reason: PlaceReason;
      /** Maximum distance in inches any model may move (or summon range from caster). */
      allowance: number;
      /** Dice behind the allowance (run: 1 die, charge: 2 dice). */
      dice: number[];
      /** For `reason: 'summon'`: the caster the manifestation must be wholly within `allowance` of. */
      caster?: UnitId;
      /** For `reason: 'summon'`: minimum edge-to-edge distance from enemy units. */
      minEnemyGap?: number;
      /** One enemy unit that only needs to be more than `gap` away, not `minEnemyGap` (I245). */
      nearerGap?: { unit: UnitId; gap: number };
      /** For `reason: 'powerThrough'`: the enemy units it was in combat with at the start. */
      engagedWith?: UnitId[];
      /**
       * For `reason: 'replacement'`: the unit and army as they were before the command, so that
       * `pass` can undo it, and the damage points allocated to the unit once it is set up.
       */
      replacement?: {
        undo: { unit: UnitState; player: PlayerState };
        damage?: number;
        /**
         * Two Bodies, One Soul: every model is set up within `range` of one of `units`, in place of
         * the Sylvaneth creeping overgrowth. `wholly`: wholly within (Celestial Reinforcements).
         */
        near?: { units: UnitId[]; range: number; wholly?: boolean };
        /** Evocation of Death: in combat with no enemy units but these. */
        combatOnlyWith?: UnitId[];
        /** Gift of Foresight: every model is set up wholly within `edge` of one battlefield edge. */
        edge?: number;
        /** The Slaughterborn: anywhere on the battlefield, in place of the creeping overgrowth. */
        anywhere?: true;
        /**
         * Awaken Slumbering Spirits: wholly within `range` of this terrain feature, in place of the
         * creeping overgrowth; the feature then loses its friendly overgrown token.
         */
        feature?: { id: string; range: number };
      };
      /** For `reason: 'relocate'`: which ability set the unit up again, and its limits. */
      relocate?: Relocation;
      /** For a battleplan-triggered move (e.g. Seize the Embers Search the Ruin underdog 6" move). */
      battleplanMove?: string;
      /** A move that may start in combat and leave it, but cannot end in combat (Fight and Flight). */
      leaveCombat?: true;
      /** A move that can never come within combat range, even for a flying unit (Fire and Flight). */
      neverInCombat?: true;
      /**
       * A move made outside the movement phase that does not count as the unit's Normal Move
       * (Dawnbringer Crusade): `moved` is left as it was.
       */
      extraMove?: true;
      /** A retreat that inflicts no mortal damage on the unit (Swooping Assault, Deadly Cohesion). */
      noRetreatDamage?: true;
      /**
       * After the move, a D3 is rolled for each enemy unit it passed across, and on a 2+ that
       * much mortal damage is inflicted on it; the value names the ability (Fight and Flight).
       */
      crossDamage?: string;
      /**
       * A move that can pass through the combat ranges of enemy units and can end in combat
       * (Feast of Bloodshed, Smash and Grab, Grumpy Alpha).
       */
      throughCombat?: true;
      /** Smash and Grab: the move must end in combat with each of these enemy units. */
      stayInCombatWith?: UnitId[];
      /** Ceaseless Violence: the move must end in combat (with any enemy unit). */
      endInCombat?: true;
      /** Trampled Underfoot: the move cannot end in combat unless within 1/2" of an enemy unit. */
      combatOnlyTouching?: true;
      /** Chargebreakers: the move must end in combat with at least one of these enemy units. */
      endInCombatWith?: UnitId[];
      /**
       * The Maw Opens: the move must end no further from this enemy unit (the nearest visible
       * one when the move began) than `gap`, its distance then.
       */
      noFurtherFrom?: { unit: UnitId; gap: number; closer?: true };
      /** Vital Rangers: the move must end within the unit's side's creeping overgrowth. */
      endInOvergrowth?: true;
      /** Perfect Footwork: the move can end in combat with no enemy units but these. */
      endCombatOnlyWith?: UnitId[];
      /** Perfect Footwork: every model must end the move contesting this objective. */
      contesting?: string;
      /** The player who makes the move, when not the unit's own (The Living Gale). */
      by?: PlayerId;
    }
  | { t: 'targets'; unit: UnitId; mode: AttackMode }
  | {
      t: 'reaction';
      player: PlayerId;
      options: ReactionOption[];
      trigger: string;
      /**
       * A start-of-combat ability window: its options are rebuilt when it comes up, as an
       * earlier ability (Rhythm of the Chase setting a unit up) may have given this player a target.
       */
      window?: true;
    }
  /**
   * Attacks declared and waiting to be rolled, kept under a `reaction` frame while the
   * defender decides on All-out Defence. Never the top frame when a decision is asked for.
   */
  | {
      t: 'resolve';
      unit: UnitId;
      mode: AttackMode;
      allocations: Allocation[];
      allOutAttack: boolean;
      /** Target units that use All-out Defence against these attacks. */
      defended: UnitId[];
      /** Set when the attack is made via Covering Fire (-1 to hit). */
      coveringFire?: boolean;
      /**
       * Rolls set to a 6 that cannot be modified before the dice are rolled (Master of Destiny): the
       * first dice of that kind for allocation `at`. Used up, and told to `ability`, only if made.
       */
      setRolls?: SetRoll[];
      /** The only models of the unit that make these attacks (Glimpse of Delusion). */
      onlyModels?: number[];
      /**
       * Progress while a Glamourweave re-roll is asked about (the frame waits under a `reaction`):
       * `at` is the allocation being rolled, `pending` the damage rolled for the earlier ones, and
       * `choices` the answers so far to this allocation's re-roll questions, in order (the
       * allocation is rolled again from the same dice, so the answers replay).
       */
      at?: number;
      pending?: { target: UnitId; amount: number }[];
      choices?: boolean[];
      /** Mortal damage the targets' abilities inflict on the attacker afterwards (Ulguan Reactions). */
      retaliation?: { amount: number; source: string }[];
    }
  /**
   * Attack damage rolled and waiting to be allocated, one entry per target unit, kept under a
   * Fight Through the Pain `reaction` frame while the target's owner decides on rage dice.
   * Never the top frame when a decision is asked for.
   */
  | {
      t: 'allocate';
      attacker: UnitId;
      mode: AttackMode;
      /**
       * `source` names where mortal damage came from (attack damage leaves it unset).
       * `poolAsked`: the damage pool question (`damagePool.ts`, Destined to Serve) has been asked
       * for this entry.
       */
      pending: {
        target: UnitId;
        amount: number;
        source?: string;
        followUp?: MortalFollowUp;
        poolAsked?: boolean;
      }[];
    }
  /**
   * A spell that met its casting value and is waiting under an Unbind `reaction` frame.
   */
  | {
      t: 'spell';
      unit: UnitId;
      abilityId: string;
      target?: UnitId;
      /** Several targets picked for the spell (`Action.targets`). */
      targets?: UnitId[];
      roll: number;
      /** Celestial Conduit Bearers that reacted to the declaration (the effect waits for an unbind). */
      conduits?: UnitId[];
      /**
       * The caster's own army has been asked whether to unbind it (Spellmaster): set on the frame
       * that waits under that question, so the question is asked once.
       */
      ownUnbindAsked?: true;
    }
  /**
   * A spell or summon declared and waiting under a `reaction` frame while Celestial Conduit and
   * Coatl Familiar are offered (M4h), or a spell, summon or prayer while a roll reaction is
   * offered (Talismans of Shadow). Answering the last of them declares `action` again with
   * `used` as the reactions taken. Never the top frame when a decision is asked for.
   */
  | {
      t: 'castReact';
      action: Extract<Action, { t: 'ability' }>;
      /** `pack`: a roll reaction (`abilityId`) that adds `bonus` to the roll (Talismans of Shadow). */
      used: {
        ability: 'celestialConduit' | 'coatlFamiliar' | 'pack';
        unit: UnitId;
        abilityId?: string;
        bonus?: number;
      }[];
    }
  /**
   * A chanting roll of 1 waiting under a `reaction` frame while Wyldwood Revenants is offered
   * (M4i). Answering resolves the chant with the original 1 or the re-roll. Never the top frame
   * when a decision is asked for.
   */
  | {
      t: 'chantReact';
      unit: UnitId;
      abilityId: string;
      target?: UnitId;
      /** The legal targets of the prayer, for a second target. */
      legal: UnitId[];
      action: Extract<Action, { t: 'ability' }>;
      penalty: number;
    }
  /**
   * A Wizard or Priest using Magical Intervention in the enemy hero phase to cast or chant once.
   */
  | {
      t: 'magicalIntervention';
      unit: UnitId;
      /**
       * With Spell and Sword: the ability (by name) that lets the unit cast one non-Summon Spell
       * now, as if it were its hero phase, with no -1 to the casting roll, as if the spell had
       * the Unlimited keyword and as if the unit had not cast any spells this turn.
       */
      free?: string;
      /**
       * With `free`: the only spells the unit may cast now, whether or not it knows them
       * (Compendium of Darkness: a spell from the Lore of Change or the Lore of Fate).
       */
      spells?: string[];
      /**
       * With `free`: the spell does not count towards the spells the unit can cast this phase,
       * but it is not cast as if Unlimited: the spells the unit and its army have already used
       * this phase still cannot be used again (Compendium of Darkness).
       */
      uncounted?: true;
    }
  /**
   * Marker pushed under an end-of-phase reaction so the phase advances once the reaction finishes.
   */
  | {
      t: 'endPhase';
    }
  /**
   * Start of turn: an eligible Hero within 3" of an unused Place of Power chooses a boon or passes.
   */
  | {
      t: 'placeOfPower';
      player: PlayerId;
      hero: UnitId;
      terrain: string;
    }
  /**
   * Start of battle round: Alarielle chooses a season of war for the round.
   */
  | {
      t: 'alarielleSeason';
      player: PlayerId;
      unit: UnitId;
    }
  /** Start of any turn: the Sylvaneth player may use Creeping Dread on up to `max` targets. */
  | { t: 'creepingDread'; player: PlayerId; units: UnitId[]; max: number }
  /**
   * A manifestation's movement ability (Scything Blade, End Given Form, Pulled to the Grave)
   * has more units passed across than it may pick (`units`, more than `max`): `player` picks
   * up to `max` of them (I115). `unit` is the manifestation.
   */
  | {
      t: 'sweep';
      player: PlayerId;
      unit: UnitId;
      kind: 'scything' | 'endGivenForm' | 'pulled';
      units: UnitId[];
      max: number;
    }
  /** Seraphon: The Great Plan (round 1) or Further the Great Plan (later rounds). */
  | { t: 'asterism'; player: PlayerId; stage: 'great' | 'further' }
  /** A private faction pack's question (`PackChoiceFrame`). */
  | PackChoiceFrame
  /** A battleplan twist question (`BattleplanChoiceFrame`). */
  | BattleplanChoiceFrame
  /**
   * Marker pushed under a round-start battleplan twist choice so `startTurn` runs once the
   * choice settles. Never the top frame when a decision is asked for.
   */
  | { t: 'roundBegin' }
  /**
   * Scry the Stars: the player picks up to `successes` units for Ward (5+). Since the 2026 text
   * (I266) `successes` is X, the asterisms witnessed, and `dice` is empty (R12 rolled them).
   */
  | {
      t: 'scry';
      player: PlayerId;
      unit: UnitId;
      dice: number[];
      successes: number;
      units: UnitId[];
    }
  /**
   * End of a turn: the marker under the end-of-turn abilities (Vengeance of Azyr). Once they are
   * answered and the held mortal damage is allocated, the turn is scored and the next begins.
   * Never the top frame when a decision is asked for.
   */
  | { t: 'turnEnd' }
  /**
   * End of a turn: `player`'s Endless Growth heal (no decision; `settle` resolves it and pops it
   * once held mortal damage is allocated). It sits above that player's other end-of-turn
   * abilities so it resolves first (I111).
   */
  | EndGrowthFrame
  | SetAblazeFrame
  /**
   * Vengeance of Azyr. `pick`: `player` picks up to 3 units. Then for each unit in `queue` (the
   * first is current): `pile` is its pile-in (a `place` frame is pushed on top), `strike` its
   * D3 mortal damage on an enemy unit in combat with it, picked when there are several.
   */
  | { t: 'vengeance'; player: PlayerId; stage: 'pick' | 'pile' | 'strike'; queue: UnitId[] }
  /**
   * A chanting roll that would answer the prayer, waiting for its player to use the prayer now
   * or bank the points. `points` is the ritual points the unit would have (banked plus the roll).
   */
  | {
      t: 'prayer';
      unit: UnitId;
      abilityId: string;
      target?: UnitId;
      secondTarget?: UnitId;
      /** The units the player may pick as the second target of a high chant. */
      secondTargets?: UnitId[];
      choice?: string;
      die: number;
      points: number;
    }
  /**
   * Start of the battle, before the first turn is decided: a player with Burning for Vengeance
   * picks an enemy Hero (on the battlefield or in reserve) to be the fugitive.
   */
  | {
      t: 'fugitive';
      player: PlayerId;
      units: UnitId[];
    };

/** One hit, wound or save roll set to 6 by `unit`'s `ability` (`resolve` frame). */
export interface SetRoll {
  ability: string;
  unit: UnitId;
  kind: 'hit' | 'wound' | 'save';
  at: number;
}

/** End of `player`'s turn: Set Ablaze is asked once their other end-of-turn abilities are done. */
export interface SetAblazeFrame {
  t: 'setAblaze';
  player: PlayerId;
}

/**
 * End of a turn: `player`'s Endless Growth. `settle` runs it target by target (`advanceEndlessGrowth`)
 * and stops when the player has a choice to make (`ask`); the answer is a `choose` action. It sits
 * above that player's other end-of-turn abilities so it resolves first (I111). The arrays are
 * replaced, never changed in place (frames are copied shallowly).
 */
export interface EndGrowthFrame {
  t: 'endGrowth';
  player: PlayerId;
  /** Set when it starts: the targets still to resolve, in army order. */
  queue?: UnitId[];
  /** Aspect of Heartwood's bearer, if it has not been used this battle (set when it starts). */
  bearer?: UnitId;
  /** The choice for the current target already made (Aspect of Heartwood). */
  mode?: GrowthMode;
  /** The roll for the current target, once made (the effect choice waits on it). */
  roll?: number;
  /** The effect chosen for the current target. */
  effect?: 'heal' | 'return';
  /** The question the player is being asked. */
  ask?: GrowthAsk;
}

/** Aspect of Heartwood for one target: a D6 for the roll (or Heal 6), a returned model, or neither. */
export type GrowthMode = 'normal' | 'd6' | 'kurnothi';
export type GrowthAsk =
  | { stage: 'aspect'; unit: UnitId; options: GrowthMode[] }
  | { stage: 'effect'; unit: UnitId; roll: number; heal: number; models: number };

/**
 * A unit removed from the battlefield and set up again (task M4g). `pass` leaves the unit where
 * it stands; with `undo` it also takes the use back (the army as it was before).
 */
export interface Relocation {
  kind:
    | 'huntmaster'
    | 'rhythm'
    | 'ambush'
    | 'shadowcreep'
    | 'realmroot'
    | 'chameleon'
    | 'tunnel'
    /** The Iron Heart of Khaine: set up again more than 9" from all enemy units. */
    | 'ironHeart'
    /** Shadow Leap: set up again more than 9" from all enemy units. */
    | 'shadowLeap'
    /** Shadow Lariat: the enemy target set up again in combat with `target` (the Shadowstalkers). */
    | 'lariat'
    /** Strike from the Shadows: wholly within 6" of `target` (a friendly unit) and in combat. */
    | 'shadows'
    /** Traverse the Tides of Death: within 3" of `target` (Lauchon) and not in combat. */
    | 'traverse'
    /** Phantasmal Translocation: one part of the Shards wholly within 9" of the other. */
    | 'translocation'
    /** Deathly Passage: wholly within 6" of part `part` of `target` (the Soulscream Bridge). */
    | 'deathlyPassage'
    /**
     * Emerge from the Shadows and Prepared Arrival: wholly within `reach` (6" if unset) of
     * `target` and more than 9" from enemy units.
     */
    | 'emerge'
    /** Prepared Arrival: wholly within `reach` of a battlefield edge, more than 9" from enemies. */
    | 'edge'
    /** The Four Corners of the Realms: wholly within `reach` of a battlefield corner. */
    | 'corner'
    /**
     * The Sphere Celestial: within 1" of `target` (the other unit) or of `point`, not in combat;
     * the unit can still use MOVE abilities this turn.
     */
    | 'sphere'
    /**
     * Sally Forth: wholly within 6" of `target` (the Conqueror Cogfort), and either not in combat
     * or within 1/2" of an enemy unit; set up in combat, it has charged.
     */
    | 'sally'
    /**
     * Hauled to War: the faction terrain within 2" of `target` (the unit that moved), and within
     * 7" of where it stood (`point`).
     */
    | 'haul'
    /**
     * Closing the Jaws: wholly within `reach` of a battlefield edge and wholly within `reach` of
     * `target` (the Beastclaw Hero set up first), more than 9" from all enemy units.
     */
    | 'jaws'
    /**
     * Step Away from the Maw and a demolished Mawpit: wholly within `reach` of `target` (the
     * Mawpit, measured from where it stands or stood) and not in combat. Descend the Altar and a
     * destroyed Skull Altar use it too (the Skull Altar as `target`).
     */
    | 'maw'
    /**
     * Through the Frosts: wholly within `reach` (3" if unset) of a terrain feature, more than 9"
     * from all enemy units.
     */
    | 'frosts'
    /** Drawn by Blood: in combat with `target` and not in combat with any other enemy unit. */
    | 'duel'
    /**
     * A faction terrain feature set up (again) (Silver Simulacrum, Sorcerous Duplication): more
     * than `terrainGap` from all other terrain features and more than `objectiveGap` from all
     * objectives; wholly within `reach` of `target` when both are set; wholly within its own
     * territory with `ownTerritory`.
     */
    | 'terrainSetUp'
    /**
     * Wrath of the Thaumaturge: within 1" of `target` (a friendly unit) and in combat; the unit has
     * charged once it is set up.
     */
    | 'wrath'
    /** Strike And Fade: wholly within the creeping overgrowth, more than 9" from all enemy units. */
    | 'fade'
    /**
     * Eldritch Hunters (Gladewyrm): more than 3" from enemy Wizards and Priests and more than 9"
     * from every other enemy unit.
     */
    | 'eldritch';
  undo?: PlayerState;
  /** Merciless Ambush: the charge roll, X. */
  reach?: number;
  /** Rhythm of the Chase: the enemy unit to set up within 1" of. */
  target?: UnitId;
  /** Caverns of Slaughter (Navigate the Tunnels): token terrain feature IDs legal as destinations. */
  allowedTerrains?: string[];
  /** Deathly Passage: the model index of the Bridge part to set up near. */
  part?: number;
  /** `translocation`: the part can be set up within 3" of enemy units (Wandering Destruction). */
  nearEnemies?: true;
  /** `frosts`: also within `range` of this unit (Inghilde: the 2 targets within 3" of each other). */
  near?: { unit: UnitId; range: number };
  /** The Sphere Celestial: the point to set up within 1" of. */
  point?: { x: number; y: number };
  /** `terrainSetUp`: more than this from all other terrain features. */
  terrainGap?: number;
  /** `terrainSetUp`: more than this from all objectives. */
  objectiveGap?: number;
  /** `terrainSetUp`: wholly within the owner's territory. */
  ownTerritory?: boolean;
  /** `terrainSetUp`: wholly outside the enemy's territory (Sepulchral Apparitions). */
  outsideEnemyTerritory?: true;
  /** More than `range` from each of these units (Nexuses of Grief: 12" apart). */
  apart?: { units: UnitId[]; range: number };
  /** Within `range` of at least one of these units (Hungry Crypts: a friendly Nighthaunt unit). */
  nearAny?: { units: UnitId[]; range: number };
  /** `wrath`: also within this of an enemy unit (Valorous Intervention). */
  enemyReach?: number;
  /** `emerge`: `target` must be wholly within `reach` of the unit too (Passage Through the Underworlds). */
  mutual?: true;
}

export type PlaceReason =
  | MoveKind
  | 'charge'
  | 'pileIn'
  | 'summon'
  | 'powerThrough'
  | 'deploy'
  /** A further Awakened Wyldwood set up in the hero phase; `pass` cancels it. */
  | 'setUp'
  /** A replacement unit set up by The Land Awakens or The Goddess Of Life; `pass` undoes it. */
  | 'replacement'
  /** A unit removed and set up again by a Sylvaneth ability (see `Relocation`). */
  | 'relocate';
export type AttackMode = 'shoot' | 'fight';
export type FightTier = 'strikeFirst' | 'normal' | 'strikeLast';

/**
 * What follows mortal damage once it is allocated (it can be held for Fight Through the Pain):
 * Metamorphosis overgrows the terrain closest to where the target stood, or splashes the enemy
 * units that were within 6" of it, if the target was destroyed.
 */
export type MortalFollowUp =
  | {
      kind: 'metamorphosis';
      caster: PlayerId;
      anchor: Footprint[];
      nearby: UnitId[];
    }
  /** If any model was slain, `amount` more mortal damage on the same unit (Exsanguinating Glare). */
  | { kind: 'ifSlain'; amount: number; source: string }
  /** If any model was slain, this effect is laid on the same unit (Ghostly Howl). */
  | { kind: 'ifSlainEffect'; effect: ActiveEffect }
  /** An ability's own follow-up, registered with `registerDamageFollowUp` (Charnel Feast). */
  | { kind: 'ability'; id: string; data: Record<string, string> };

export interface GameState {
  /** The seed the game started from; `rng` is the current generator state. */
  seed: number;
  rng: number;
  status: 'playing' | 'ended';
  /** Battle round, starting at 1. */
  round: number;
  /** 0 during the first turn of the round, 1 during the second. */
  turnIndex: 0 | 1;
  /** The player whose turn it is. */
  active: PlayerId;
  /** The player who takes (or took) the first turn of this round. */
  firstPlayer: PlayerId;
  phase: Phase;
  players: [PlayerState, PlayerState];
  units: Record<UnitId, UnitState>;
  /** Unit ids in a stable display order. */
  unitOrder: UnitId[];
  objectives: ObjectiveState[];
  stack: Frame[];
  /** Units that have fought in the current combat phase are flagged on the unit; this holds
   * the player whose pick is next, or null outside the combat phase. */
  fightPicker: PlayerId | null;
  /** Combat strike-order tier of the last pick in the current combat phase. */
  fightTier?: FightTier | null;
  winner: PlayerId | 'draw' | null;
  /**
   * The player who last seized the initiative. Their opponent counts as the underdog until
   * that opponent seizes in turn. Absent or null when nobody has.
   */
  seizedBy?: PlayerId | null;
  /** The player who finished deploying first (chooses who takes the first turn of round 1). */
  deploymentFinishedFirst?: PlayerId;
  /** Deployment: the regiment ("player:regiment") the last unit deployed came from. */
  deployingRegiment?: string;
  /** The player who seized the initiative in the current round (bars scoring Battle Tactics on their first turn). */
  seizedThisRound?: PlayerId | null;
  /** Timed effects currently in play. */
  effects?: ActiveEffect[];
  /** Warscroll IDs of manifestations removed/destroyed in the current turn. */
  banishedThisTurn?: string[];
  /** Reaction triggers already offered in the current phase. */
  reactionsOffered?: string[];
  /** @deprecated Superseded by `overgrown`; no longer read or written. */
  overgrownTerrain?: string[];
  /**
   * Terrain feature IDs (battlefield terrain or faction terrain unit IDs) with a friendly
   * Sylvaneth overgrown token, per player. Awakened Wyldwoods carry their owner's token
   * implicitly and are not listed.
   */
  overgrown?: [string[], string[]];
  /**
   * Awakened Wyldwoods whose implicit token was removed (Awaken Slumbering Spirits), by unit ID. One
   * given a token again is listed in `overgrown`.
   */
  bareWyldwoods?: UnitId[];
  /** Terrain feature IDs whose Place of Power ability has been used in the current turn. */
  usedPlacesOfPower?: string[];
  /** Players who have activated a Place of Power this turn (once per turn per army). */
  placeOfPowerUsedBy?: PlayerId[];
  /** Objective controllers recorded at the start of the current turn (for Battle Tactics). */
  turnStartObjectives?: Record<string, PlayerId | null>;
  /** Unit IDs that were in combat at the start of the current turn (for Daring Rescue). */
  turnStartInCombat?: UnitId[];
  /** Enemy Unit IDs destroyed this turn by a combat attack from a unit that charged this turn. */
  destroyedByChargeCombat?: UnitId[];
  /** Units destroyed during the current turn (for Battle Tactics). */
  unitsDestroyedThisTurn?: { id: UnitId; owner: PlayerId; isHero: boolean }[];
  /** Phases in which each unit had at least 1 damage point allocated to it this turn. */
  damagedInPhases?: Record<UnitId, Phase[]>;
  /** Alarielle's season of war chosen for each battle round: round -> season. */
  alarielleSeason?: Record<number, string>;
  /**
   * Mortal damage (ward already rolled) waiting to be allocated at the end of the current
   * action, so its target's owner can first use Fight Through the Pain. Empty between actions.
   */
  pendingMortal?: {
    target: UnitId;
    amount: number;
    source: string;
    followUp?: MortalFollowUp;
  }[];
  /**
   * The terrain features picked with The Burgeoning this round, by Awakened Wyldwood, for Ever
   * Growing.
   */
  burgeoningChoices?: Record<UnitId, string>;
  /**
   * @deprecated The single feature picked before each Wyldwood had its own pick; kept so saved
   * games replay. Used for a Wyldwood with no entry in `burgeoningChoices`.
   */
  burgeoningChoice?: string;
  /**
   * Seraphon Asterisms by player: the keys already used by Further the Great Plan, those prophesied (in force),
   * and the last battle round the player was asked.
   */
  asterisms?: Partial<
    Record<PlayerId, { picked: string[]; prophesied: string[]; askedRound: number }>
  >;
  /** The player whose Alarielle picked the seasons. */
  alarielleSeasonPlayer?: PlayerId;
  /**
   * Creeping Dread this turn: `player`'s targets, and those for which the opponent has
   * already declared a command (the extra CP applies to the first command only).
   */
  creepingDread?: { player: PlayerId; targets: UnitId[]; spent: UnitId[] } | null;
  /** Bloodstained Coasts: emberstone slivers carried by each unit (cleared on unit death). */
  emberstoneSlivers?: Record<UnitId, number>;
  /**
   * What's Yours Is Ours: coveted pair override chosen via All the Rage for the given battle round.
   * Overrides the default odd=golden-lions / even=sun-seekers pairing for that round only.
   */
  covetedPairOverride?: { round: number; kind: 'golden-lions' | 'sun-seekers' } | null;
  /** Objective IDs removed from the battlefield for the rest of the game (e.g. Escape from the Coast, Avalanche of Ash). */
  removedObjectives?: string[];
  /** Terrain features given the Obscuring ability for the rest of the battle (Focused Realmshaping). */
  obscuringAdded?: string[];
  /** Curse of the Gnaw: instability level (1..6), raised by Activate Place of Power and reset to 1 by Echoes of Blight City. */
  instabilityLevel?: number;
  /** Caverns of Slaughter: non-Faction-Terrain feature IDs currently bearing a hidden passage token. */
  hiddenPassageTerrain?: string[];
  /** Warped Ruins: non-Faction-Terrain feature IDs that are flaming for the rest of the battle. */
  flamingTerrain?: string[];
  /** Seize the Embers: living unit IDs currently carrying an emberstone nugget (cleared on death). */
  emberstoneNuggets?: UnitId[];
  /** Seize the Embers: players who used Back to Base Camp this turn (cleared at start of turn). */
  backToBaseCampUsed?: PlayerId[];
  /** Seize the Embers: units targeted by Search the Ruin this turn (cannot use Back to Base Camp or Power Through). */
  searchTheRuinBlocked?: UnitId[];
  /** Hidden Under Ash-Clouds: whether the ash-clouds are low-lying (Rolling Ash-Clouds active). */
  ashCloudsLowLying?: boolean;
}

// ─── Decisions ──────────────────────────────────────────────────────────────────

/** What the engine is waiting for. `player` is who must answer. */
export type Decision =
  /** The priority roll winner chooses to take the first or second turn. */
  | {
      kind: 'priority';
      player: PlayerId;
      rolls: [number, number];
      /**
       * Round 1: `player` finished deploying first (or is the attacker in a quick-start game)
       * and chooses who takes the first turn; there was no roll.
       */
      reason?: 'deployment';
    }
  /** Pick a unit and an action for the current phase, or `pass` to end the phase. */
  | { kind: 'main'; player: PlayerId; phase: Phase }
  /** Position a unit's models. `pass` (when `canPass`) leaves the unit where it is. */
  | {
      kind: 'place';
      player: PlayerId;
      unit: UnitId;
      reason: PlaceReason;
      allowance: number;
      dice: number[];
      canPass: boolean;
      /** A deploy placement of a unit that may be set up in reserve in ambush instead (Hidden Hunters). */
      canAmbush?: boolean;
      /** The ability that sets the unit up in reserve, when `canAmbush` (Hidden Hunters or Hidden Agent). */
      ambushAbilityId?: string;
      /** A pile-in by a unit that is no longer in combat: up to 3" in any direction. */
      free?: boolean;
      /**
       * Deployment: the units that may be set up now in place of `unit`, by regiment (any
       * regiment, or the rest of one already begun). `choose` with `deploy:<unit ID>` picks one.
       * Absent when there is nothing to choose.
       */
      deployChoices?: { regiment: number; units: UnitId[] }[];
    }
  /** Pick the next unit to fight. `pass` is only legal when `canPass`. */
  | { kind: 'fightPick'; player: PlayerId; canPass: boolean }
  /** Assign this unit's weapons to targets, then the attacks are rolled. */
  | { kind: 'targets'; player: PlayerId; unit: UnitId; mode: AttackMode }
  /** Optionally use a reaction (a command or ability) before play continues. */
  | { kind: 'reaction'; player: PlayerId; options: ReactionOption[]; trigger: string }
  /** Choose a Place of Power boon at start of turn, or pass. */
  | {
      kind: 'placeOfPower';
      player: PlayerId;
      hero: UnitId;
      terrain: string;
      boons: ('ignite_fury' | 'channelled_wrath' | 'dizzying_rage')[];
      /** Abilities used in place of the boon and its roll (Murder Manifested); value is the id. */
      replacements?: { id: string; name: string; text: string }[];
    }
  /** Alarielle's player picks a season of war for the battle round. */
  | {
      kind: 'alarielleSeason';
      player: PlayerId;
      unit: UnitId;
      seasons: ('burgeoning' | 'reaping' | 'dwindling' | 'everdusk')[];
      /**
       * The terrain features The Burgeoning may name for Ever Growing, and the Awakened Wyldwoods
       * that each name one. Answer with `choose` and `burgeoning:<wyldwood id>=<feature id>`,
       * several joined by commas (a Wyldwood left out takes the feature closest to the centre);
       * plain `burgeoning` leaves every pick to the engine.
       */
      features: { id: string; name: string }[];
      wyldwoods: { id: UnitId; name: string }[];
    }
  /**
   * Creeping Dread at the start of a turn: answer with `choose` and up to `max` unit IDs
   * separated by commas, or `pass`.
   */
  | { kind: 'creepingDread'; player: PlayerId; units: UnitId[]; max: number }
  /**
   * After a manifestation's movement ability (`sweep`: Scything Blade, End Given Form or Pulled
   * to the Grave) passed across more than `max` enemy units: answer `choose` with 1 to `max` of
   * `units` joined by commas.
   */
  | {
      kind: 'sweep';
      player: PlayerId;
      unit: UnitId;
      sweep: 'scything' | 'endGivenForm' | 'pulled';
      units: UnitId[];
      max: number;
    }
  /**
   * Scry the Stars (`dice` is empty since the 2026 text, I266): answer `choose` with 1 to `max` of `units` joined
   * by commas; each gets Ward (5+) until the start of the player's next turn.
   */
  | { kind: 'scry'; player: PlayerId; unit: UnitId; dice: number[]; units: UnitId[]; max: number }
  /**
   * Endless Growth, for the target `unit`. `aspect`: Aspect of Heartwood may be used on it; answer
   * `choose` with one of `options` (`d6`: a D6 instead of a D3, or Heal 6 where Nature's Titans
   * would Heal 3; `kurnothi`: return 1 slain model instead of rolling; `normal`: neither).
   * `effect`: a `roll` was made; answer `choose` `heal` (Heal `heal`) or `return` (`models` slain
   * models come back).
   */
  | {
      kind: 'endlessGrowth';
      player: PlayerId;
      unit: UnitId;
      stage: 'aspect' | 'effect';
      options: string[];
      roll?: number;
      heal?: number;
      models?: number;
    }
  /**
   * Seraphon Asterisms. The Great Plan: `choose` and the Asterism's ability ID. Further the
   * Great Plan: `choose` and `<key>,<Asterism>` (see `keys`). `pass` prophesies nothing (also how
   * a game saved before Asterisms existed replays).
   */
  | {
      kind: 'asterism';
      player: PlayerId;
      stage: 'great' | 'further';
      /** The Asterisms that may be prophesied. */
      options: { id: string; name: string; text: string; condition: string; met: boolean }[];
      /**
       * Further the Great Plan: the prophesied Asterisms not yet used as the key, `met` telling
       * whether its condition holds. Answer `<key id>,<option id>`; an unmet key is illegal.
       */
      keys: { id: string; name: string; text: string; condition: string; met: boolean }[];
    }
  /**
   * A chanting roll has reached the chanting value. Answer `choose` `use` (the prayer is answered
   * now and its ritual points are spent) or `bank` (keep the points for a later chant). `pass`
   * is not an answer, so a game saved before this existed replays by inserting `use`.
   */
  | {
      kind: 'prayer';
      player: PlayerId;
      unit: UnitId;
      ability: string;
      die: number;
      /** Ritual points the unit has, the roll included. */
      points: number;
      /** What it had banked before this roll. */
      banked: number;
      targetValue: number;
      /**
       * A high chant that takes a second target: the units it may be, and the one a plain `use`
       * takes. `use:<unit ID>` picks another of them, `use:none` picks no second target.
       */
      secondTargets?: UnitId[];
      secondTarget?: UnitId;
    }
  /** Burning for Vengeance: pick the enemy fugitive (answer with `choose` and a unit ID). */
  | { kind: 'fugitive'; player: PlayerId; units: UnitId[] }
  /**
   * Vengeance of Azyr at the end of a turn. `pick`: answer `choose` with `vengeance:` and up to
   * `max` unit IDs from `units` joined by commas, or `choose` `none` (`pass` is not an answer, so a game saved
   * before this existed replays by inserting `none`). `enemy`: answer `choose` with one of
   * `units`, the enemy units in combat with `unit`.
   */
  | {
      kind: 'vengeance';
      player: PlayerId;
      stage: 'pick' | 'enemy';
      units: UnitId[];
      max: number;
      unit?: UnitId;
    }
  /**
   * A private faction pack's question: answer `choose` with `min` to `max` distinct option ids
   * joined by commas, or `pass` when `min` is 0 (nothing picked).
   */
  | {
      kind: 'packChoice';
      player: PlayerId;
      packId: string;
      key: string;
      title: string;
      prompt: string;
      options: PackChoiceOption[];
      min: number;
      max: number;
      units?: boolean;
    }
  /**
   * A battleplan twist question: answer `choose` with `min` to `max` distinct option ids
   * joined by commas, or `pass` when `min` is 0 (nothing picked).
   */
  | {
      kind: 'battleplanChoice';
      player: PlayerId;
      battleplanId: string;
      key: string;
      title: string;
      prompt: string;
      options: PackChoiceOption[];
      min: number;
      max: number;
    };

export type DecisionKind = Decision['kind'];

export type CommandId =
  | 'rally'
  | 'atTheDouble'
  | 'allOutAttack'
  | 'allOutDefence'
  | 'forwardToVictory'
  | 'redeploy'
  | 'counterCharge'
  | 'coveringFire'
  | 'magicalIntervention'
  | 'powerThrough'
  | 'furyOfTheForest'
  | 'landAwakens'
  | 'goddessOfLife'
  | 'mercilessAmbush'
  /** From the Depths of the Cauldron (Redd the Maw), used as a pack ability. */
  | 'fromTheDepths'
  /** The Right Motivation (Morga the Mighty), used as a pack ability. */
  | 'rightMotivation'
  /** Silver Summoner (a Disciples of Tzeentch heroic trait), used as a pack ability. */
  | 'silverSummoner'
  /** Summon Daemons of Tzeentch (the Lord of Change), used as a pack ability. */
  | 'summonDaemonsOfTzeentch'
  | 'etherealTranslocation'
  | 'valorousIntervention'
  /** Imbued with Arcane Fire (the Magister), used as a pack ability. */
  | 'imbuedWithArcaneFire'
  /** Fury of the Pack (Saurus Scar-Veteran on Aggradon), used as a pack ability. */
  | 'furyOfThePack'
  /** Summon Loyal Subjects (Flesh-eater Courts battle trait), used as a pack ability. */
  | 'summonLoyalSubjects';

export interface ReactionOption {
  command?: CommandId;
  /**
   * `fightThroughThePain`: answer with `{ t: 'ability', unit, abilityId: 'fight-through-the-pain',
   * rageDice }`, or pass to take all the damage.
   */
  ability?:
    | 'unbind'
    | 'fightThroughThePain'
    | 'glamourweave'
    | 'huntmastersStrike'
    | 'rhythmOfTheChase'
    | 'mercilessAmbush'
    /** Guardian Of The Glades on a Counter-charge, before its roll (`ownCharge`): or pass. */
    | 'guardianOfTheGlades'
    | 'celestialConduit'
    | 'coatlFamiliar'
    | 'wyldwoodRevenants'
    | 'starVenom'
    | 'lifebloom'
    | 'livingBatteringRam'
    | 'groundshaker'
    | 'venomiteSwarm'
    | 'arkOfSotek'
    | 'vengefulForestSpirits'
    | 'armourCruncher'
    | 'armourCruncherRoll'
    | 'bloodFrenzy'
    | 'thunderousRoar'
    | 'maimAndTear'
    | 'scythingBlade'
    | 'oubliette'
    | 'pack';
  /**
   * `pack`: an ability of a pack army (`EngineExtension.startOfCombatOptions`), answered with
   * `{ t: 'ability', unit, abilityId, target }` (a `target` from `targets`, when it has any).
   */
  abilityId?: string;
  /** `pack`: the ability's name, for the button. */
  name?: string;
  unit: UnitId;
  cost: number;
  /**
   * `starVenom` (offered to the non-active player after Covering Fire) and
   * `rhythmOfTheChase`: the enemy units it may target (answer with `{ t: 'ability', unit, abilityId,
   * target }`). `mercilessAmbush`: confirm with `{ t: 'ability', unit, abilityId }` (the command is
   * paid and the dice rolled then) or pass to cancel; nothing has been paid yet.
   */
  targets?: UnitId[];
  /**
   * `scythingBlade` (M4o: the Aethervoid Pendulum's move in the enemy's movement phase; answer with
   * `{ t: 'ability', unit, abilityId }`, then place the unit like any move), `lifebloom`, `livingBatteringRam`, `groundshaker`, `venomiteSwarm`, `arkOfSotek` (R13, R14), `vengefulForestSpirits` (M4m; all
   * the targets are hit, answer without any):
   * answer with `{ t: 'ability', unit, abilityId, target }` (Ark of Sotek: `targets`, 1 to
   * `maxTargets` of `targets`; Lifebloom: neither) or pass.
   */
  maxTargets?: number;
  /**
   * Bound for the Great Oubliette: for each living part, the enemy units within 3" of it. A pick is
   * legal when every target can be given a part of its own that is within 3" of it (I118).
   */
  partTargets?: UnitId[][];
  /** Fight Through the Pain: the damage points about to be allocated to `unit`. */
  damage?: number;
  /** Fight Through the Pain: the most rage dice that may be spent. */
  maxRageDice?: number;
  /**
   * `glamourweave`: re-roll this failed roll (`{ t: 'ability', unit, abilityId: 'glamourweave' }`)
   * or `pass` to keep it for a later roll. `unit` is the unit carrying the artefact.
   */
  reroll?: {
    kind: 'hit' | 'wound' | 'save';
    die: number;
    weapon: string;
    target: UnitId;
    /** The ability the re-roll comes from, when not Glamourweave (Calculate Firing Solution!). */
    source?: string;
  };
}

// ─── Actions ────────────────────────────────────────────────────────────────────

/** Where every living model of a unit ends up. */
export interface Placement {
  unit: UnitId;
  /** One entry per living model; `i` is the model index. */
  models: { i: number; x: number; y: number; rot: number }[];
}

export interface Allocation {
  weaponId: string;
  target: UnitId;
}

export type Action =
  /** End the phase, decline a reaction, skip a pile-in, or leave a unit in place. */
  | { t: 'pass' }
  /** Answer a choice: priority takes 'first' or 'second'; a fugitive pick takes a unit ID. */
  | { t: 'choose'; value: string }
  /** Declare a move. Run rolls a D6 and retreat rolls its damage; then a `place` follows. */
  | {
      t: 'move';
      unit: UnitId;
      kind: MoveKind;
      /** With `kind: 'run'`: spend 1 CP on At the Double, so the run roll counts as 6. */
      atTheDouble?: boolean;
    }
  /** Answer a `place` decision. */
  | { t: 'place'; placement: Placement }
  /** Shoot: each ranged weapon at one target. Set `allOutAttack` to spend the command. */
  | { t: 'shoot'; unit: UnitId; allocations: Allocation[]; allOutAttack?: boolean }
  /** Declare a charge: rolls 2D6, then a `place` decision follows if it can succeed. */
  | { t: 'charge'; unit: UnitId }
  /** Pick this unit to fight: a pile-in `place` follows, then a `targets` decision. */
  | { t: 'fight'; unit: UnitId }
  /** Answer a `targets` decision. */
  | { t: 'targets'; allocations: Allocation[]; allOutAttack?: boolean }
  /**
   * Use a command: Rally, At the Double, All-out Defence, Forward to Victory, Redeploy,
   * Counter-charge, Covering Fire, Magical Intervention, or Power Through.
   */
  | { t: 'command'; command: CommandId; unit: UnitId; target?: UnitId }
  /**
   * Use a spell, prayer, summon, banish, unbind or activated ability.
   */
  | {
      t: 'ability';
      unit: UnitId;
      abilityId: string;
      target?: UnitId;
      secondTarget?: UnitId;
      /**
       * Abilities that take several targets (`UnitOption.maxTargets`, e.g. Enrage The Spites):
       * 1 up to `maxTargets` distinct legal targets. When set, `target` is ignored.
       */
      targets?: UnitId[];
      choice?: string;
      /**
       * Abilities that target a point on the battlefield (`UnitOption.pointRange`, Crest of
       * Chotec): the point, in table inches.
       */
      point?: { x: number; y: number };
      /** Eruption of Fury: rage dice to spend, 1 up to `UnitOption.maxRageDice` (default: the maximum). */
      rageDice?: number;
      /** Eruption of Fury: the melee weapon to attack with (default: the first one). */
      weaponId?: string;
    };

export type AbilityOptionKind = 'spell' | 'prayer' | 'summon' | 'banish' | 'activated';

/** What a unit may do under the current `main` or `fightPick` decision. */
export type UnitOption =
  | {
      t: 'move';
      kind: MoveKind;
      /** Inches the unit may move, before any dice (run adds a D6). */
      allowance: number;
    }
  | { t: 'shoot' }
  | { t: 'charge' }
  | { t: 'fight' }
  | { t: 'command'; command: CommandId; cost: number; targets?: UnitId[] }
  | {
      t: 'ability';
      abilityId: string;
      name: string;
      kind: AbilityOptionKind;
      targetValue?: number;
      /** One of several ways to use the ability (`Action.choice`), shown as its own button. */
      choice?: string;
      targets: UnitId[];
      /** Abilities that take several targets: the most that may be picked (`Action.targets`). */
      maxTargets?: number;
      /** Bound for the Great Oubliette: the enemy units within 3" of each living part (I118). */
      partTargets?: UnitId[][];
      /**
       * The ability targets a point on the battlefield within this many inches of the unit
       * (Crest of Chotec); it is answered with `Action.point` (see `pointInReach`).
       */
      pointRange?: number;
      /** Eruption of Fury: the most rage dice that may be spent now. */
      maxRageDice?: number;
      /** Eruption of Fury: the melee weapons the unit may attack with. */
      weapons?: { id: string; name: string }[];
    };

/** The legal targets of one weapon, for a `shoot` action or a `targets` decision. */
export interface WeaponTargets {
  weaponId: string;
  weaponName: string;
  /** Only one weapon of the same group can attack at a time (Man-skewer Crossbows). */
  exclusive?: string;
  targets: {
    unit: UnitId;
    /** How many of the attacking unit's models can attack this target with the weapon. */
    modelsInRange: number;
    /** Expected damage after saves and wards, for display and the NPC. */
    expectedDamage: number;
  }[];
}

/** Why a placement is not allowed. `models` lists the offending model indices, if any. */
export interface Violation {
  code:
    | 'WRONG_MODELS'
    | 'OFF_BOARD'
    | 'TOO_FAR'
    | 'OVERLAP'
    | 'COHERENCY'
    | 'ENEMY_COMBAT_RANGE'
    | 'STILL_IN_COMBAT'
    | 'NOT_IN_CHARGE_RANGE'
    | 'PILE_IN_FURTHER'
    | 'BLOCKED'
    | 'OUTSIDE_TERRITORY'
    | 'TOO_CLOSE_TO_ENEMY_TERRITORY'
    | 'TOO_CLOSE';
  message: string;
  models?: number[];
}

// ─── Events ─────────────────────────────────────────────────────────────────────

/** What happened when an action was applied, for the log and for animation. */
export type GameEvent =
  | { t: 'deploymentStart' }
  | { t: 'roundStart'; round: number }
  | { t: 'priority'; rolls: [number, number]; winner: PlayerId }
  | { t: 'turnStart'; player: PlayerId; round: number }
  | { t: 'phaseStart'; phase: Phase; player: PlayerId }
  | { t: 'commandPoints'; player: PlayerId; cp: number }
  | { t: 'moved'; unit: UnitId; kind: PlaceReason; dice: number[]; distance: number }
  | {
      t: 'chargeRoll';
      unit: UnitId;
      /** With `oneDie`, only the first die was rolled (the second is 0). */
      dice: [number, number];
      success: boolean;
      oneDie?: boolean;
      /** Merciless Ambush: X, how far from the overgrown terrain the unit may be set up. */
      ambushReach?: number;
    }
  | {
      t: 'attacks';
      attacker: UnitId;
      target: UnitId;
      weapon: string;
      mode: AttackMode;
      attacks: number;
      hits: number;
      crits: number;
      wounds: number;
      /** Wounds that got past the save. */
      unsaved: number;
      mortal: number;
      /** Damage points after wards. */
      damage: number;
      warded: number;
      dice: { hit: number[]; wound: number[]; save: number[]; ward: number[] };
    }
  | { t: 'damage'; unit: UnitId; amount: number; slain: number; destroyed: boolean; source: string }
  | { t: 'command'; player: PlayerId; command: CommandId; unit: UnitId }
  | {
      t: 'cast';
      unit: UnitId;
      ability: string;
      dice: [number, number];
      total: number;
      targetValue: number;
      success: boolean;
      miscast: boolean;
      /** A set value was used instead of a casting roll (Coatl Familiar's 7); `dice` is [0, 0]. */
      fixed?: boolean;
      /** The ability that set it, when not Coatl Familiar (Tome of Scorched Insight, Scrolls of Sorcery). */
      fixedBy?: string;
    }
  | {
      t: 'unbind';
      unit: UnitId;
      caster: UnitId;
      ability: string;
      dice: [number, number];
      total: number;
      castTotal: number;
      unbound: boolean;
      /** The ability that set the roll (Master of Destiny); `dice` is then [0, 0]. */
      fixedBy?: string;
    }
  | {
      t: 'chant';
      unit: UnitId;
      ability: string;
      die: number;
      total: number;
      targetValue: number;
      answered: boolean;
      ritualPoints: number;
      /** A set value was used instead of a chanting roll (Coatl Familiar's 7); `die` is 0. */
      fixed?: boolean;
    }
  | {
      t: 'banish';
      unit: UnitId;
      target: UnitId;
      dice: [number, number];
      total: number;
      targetValue: number;
      banished: boolean;
      /** The ability that set the roll (Master of Destiny); `dice` is then [0, 0]. */
      fixedBy?: string;
    }
  | { t: 'roll'; player: PlayerId; label: string; dice: number[] }
  | { t: 'objective'; objective: string; controller: PlayerId | null }
  | { t: 'score'; player: PlayerId; vp: number; reason: string }
  | { t: 'gameEnd'; winner: PlayerId | 'draw'; vp: [number, number] }
  /** `turnEnd`: also listed in the turn's summary, as something that happened to that player's army. */
  | { t: 'note'; text: string; turnEnd?: PlayerId };

// ─── Engine ─────────────────────────────────────────────────────────────────────

export class IllegalActionError extends Error {
  constructor(
    message: string,
    readonly violations: Violation[] = [],
  ) {
    super(message);
    this.name = 'IllegalActionError';
  }
}

export interface StepResult {
  state: GameState;
  events: GameEvent[];
}

export interface NewGameOptions {
  /** When true, units start in reserve and players alternate deploying regiments and faction terrain. */
  deploy?: boolean;
}

export interface Engine {
  readonly scenario: Scenario;
  /** A new game with both armies set up on the battlefield (or in deployment phase if `options.deploy` is true). */
  newGame(seed: number, options?: NewGameOptions): GameState;
  /** The pending decision, or null when the game has ended. */
  decision(state: GameState): Decision | null;
  /** What `unit` may do under the current `main` or `fightPick` decision ([] if nothing). */
  unitOptions(state: GameState, unit: UnitId): UnitOption[];
  /** Legal targets per weapon for `unit` shooting or fighting now. */
  targetOptions(state: GameState, unit: UnitId, mode: AttackMode): WeaponTargets[];
  /** Checks a placement against the current `place` decision. Cheap enough to call per drag. */
  checkPlacement(state: GameState, placement: Placement): Violation[];
  /** Applies an action. Throws `IllegalActionError` if it is not legal now. */
  apply(state: GameState, action: Action): StepResult;
  /** An action that is always legal for the current decision (pass where possible). */
  defaultAction(state: GameState): Action;
}
