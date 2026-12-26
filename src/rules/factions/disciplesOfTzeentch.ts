/**
 * Disciples of Tzeentch battle traits and the Argent Shard (task DT4), from
 * data/factions/disciples-of-tzeentch.json:
 *
 * - Eldritch Illusions (9aab-2117-d699-8eef), Once Per Turn (Army), Deployment Phase: up to 3
 *   friendly non-MONSTER Disciples of Tzeentch units are removed and set up in reserve **masked by
 *   illusion**; such units are destroyed at the end of the fifth battle round, not at the start of
 *   the fourth. Asked once the armies are set up, at the start of the first round (I501).
 * - All Part of the Plan (90a7-fb66-4aaa-baee), Passive: the army's **fate points** (0 to 9),
 *   gained when it loses the priority roll, when a friendly Disciples of Tzeentch unit's spell is
 *   unbound or it miscasts, when the opponent gains control of an objective the army controlled at
 *   the start of the turn, and when a friendly Argent Shard is demolished (I502).
 * - Smoke and Mirrors (cebd-703c-bccb-a5c3), Once Per Turn (Army), Any Hero Phase: a unit masked
 *   by illusion is set up wholly within 6" of a friendly non-MONSTER unit and not in combat, and
 *   that unit goes into reserve masked by illusion (I503).
 * - Silver Simulacrum (f55e-9317-a160-9f0f), Once Per Battle (Army), Deployment Phase: a second
 *   Argent Shard, wholly within friendly territory, more than 3" from all objectives and other
 *   terrain features. Asked with Eldritch Illusions (I501, I505).
 * - Destined to Serve (3715-aebd-4cbf-119c): before damage points are allocated to a friendly
 *   Disciples of Tzeentch unit, spend fate points to remove damage points (`damagePool.ts`, I504).
 * - Destined Arcana (6083-1b1f-582a-16ee): a roll reaction to a declared Spell, +1 to the casting
 *   roll for each fate point spent (I504).
 * - Destined for Battle (2f2b-6eac-02fb-0053): a reaction to a declared Charge in your turn, +1
 *   to the charge roll for each fate point spent (I504).
 * - The Argent Shard: Magical Focus (70b3-9ca8-4148-e08e), Once Per Turn (Army), Any Hero Phase:
 *   the next Spell of a friendly Disciples of Tzeentch unit this phase may be measured from the
 *   Shard (I506); Sorcerous Duplication (f149-7071-dc56-90f9), Once Per Turn (Army), Any Movement
 *   Phase: a second Shard within 12", or the Shard set up again (I505).
 *
 * Battle formations, heroic traits, artefacts and Visions of Fate (task DT5, I507 to I520):
 * Cometh the Hour (c578-9f94-a67e-9f69), Inevitable Ending (5d4e-46d1-468b-9a7e), Twist of Fate
 * (58c0-e1ca-5ae-5ff6), Hideous Unpredictability (51d9-272f-f541-22d1); Silver Summoner
 * (7ba6-cf74-8a9-c34d, a command), Grand Illusionist (fe09-e45f-e8b6-2693), Devolving Aura
 * (e626-a0db-fca3-d781); Tome of Scorched Insight (5211-25a8-b5cb-0952), The Searing Eye
 * (a146-fd5d-729e-2453), The Five Verses of Volarian (d49c-367f-ade1-d9b9), Kairic Tome
 * (db0a-160b-6531-3502), Fate Slicer (8dea-5426-44ad-d9ab), Cloaked in Wyrdflame
 * (e686-c59b-db73-2b36); Vision of Defiant Supremacy (21ee-d30b-7e0c-6852), Vision of Destined
 * Conquest (02cf-b254-4f31-d244), Vision of Arcane Sacrifice (62d7-0f55-833e-52ad).
 *
 * Warscrolls of the built-in list (task DT6, I521 to I532): the Lord of Change's Battle Damaged
 * (b434-af4d-9572-8e93), Summon Daemons of Tzeentch (54ed-e5a1-df72-8177, a command), Temporal
 * Manipulation (2591-cb94-c62f-6a73, a spell) and Locus of Impossibility (767a-ee51-b8df-8906);
 * the Chaos Spawn's A Twisted Fate (e95-6d4d-5ba6-1831), Waves of Mutation (ffd1-2932-cb8-835e)
 * and Beast (8e01-c681-8a44-8f44, shared with Ogor Mawtribes and the Screamers); the Fatemaster's
 * Bound Retinue (51fa-9ee8-93ef-b276) and Long in the Planning (16ec-7820-d137-e504); the
 * Tzaangors' Eldritch Raiders (21ba-e079-b3c5-ca5a); the Curseling's Armour-bane Curse
 * (6773-1db-97-9e66, a spell) and With Spell and Sword (e140-c6f7-53fd-280e); the Kairic
 * Acolytes' Driven by Destiny (4789-4b73-3cfb-5eca); the Fateskimmer's Fuel for the Flames
 * (3950-53af-2a88-b1a5) and Spread the Inferno (179f-c740-2a6a-44fb); the Burning Chariot's Fiery
 * Death From Above (905d-414-b123-f570); the Screamers' Imperilling Slashes (f1f1-2fc8-fbe1-71c3).
 * The Blue Horrors' Split Again and Immolation are in `tzeentchHorrors.ts` (DT6f).
 *
 * Arcanite heroes (task DT6b, I533 to I542): the Magisters' Spellmaster (1a76-ffdf-fbdf-53e4,
 * ecf1-d6ea-5105-440e) and Imbued with Arcane Fire (3e6f-da68-d94c-4f51, a command); Fates
 * Converge (4d85-25d8-a8b-e602); the Fatemaster on Disc's Soulbound Shield (d869-3ff5-ffd9-4ae1)
 * and Lord of Fate (f101-9721-3aa1-3d94); the Tzaangor Shaman's Avian Swiftness
 * (2dad-e15d-3623-46d4) and Wit of Beasts (6d13-419c-32d2-feb2); the Ogroid Thaumaturges' Arcane
 * Absorption (67ad-473b-124f-bbaf), Thaumaturgic Hunger (265b-b879-3cf-7839), Soul-Deep Devotion
 * (cc34-50a3-2104-3991) and Wrath of the Thaumaturge (769c-6c6c-9529-6a43). Arcanite units (task
 * DT6c, I543 to I548): All Too Predictable (8da0-82ad-ff90-9756), Vicious Protectors
 * (6b25-8516-5c2f-bee0), Guided by the Future (daa8-a3b2-fe1a-c8b), Destined Quarry
 * (bcc2-dfdb-3c7b-3c71), Silver Monoliths (417c-a7e9-8173-8504), Idolarc (4012-a5a1-b555-1e4f),
 * Chosen by the Stone (a680-da5e-b884-307d) and Brimstone Horror (d5f8-8f27-c239-f421).
 *
 * Daemon heroes (task DT6d) and units (task DT6e), I549 to I562: Kairos Fateweaver's Battle
 * Damaged (bb64-e4a2-79c-243c), Mastery of Magic (3190-ba6f-d691-6ee7), Fateful Reverse
 * (4ea0-d922-2fce-abab, a spell) and Beacon of Sorcery (fd9f-effb-821e-ae2c); the Gaunt
 * Summoners' Leaden Limbs (80a-b87-549e-bb08, a spell), Masters of the Silver Towers
 * (52ed-0540-9465-91c0, 65d7-7943-73eb-eff1), All Belongs to Tzeentch (156c-f17a-1a1d-eaea,
 * 94eb-13e1-e74-a9b6) and Arcane Imprisonment (bfd6-8c94-ffde-524c, a spell); the Changecaster's
 * Locus of Command (11e7-b989-4a01-aa77) and Weapon Curse (47c4-4f07-320b-2374); the Fluxmaster's
 * Arcane Tome (a74a-3a6a-39a9-e0f1); the Changeling's Puckish Misdirection (2d39-8af0-b6f3-567e)
 * and Whispers of Treachery (1b63-b0b4-f62b-d5be, a spell); the Blue Scribes' Treacherous Bond
 * (447e-48cc-0bee-0e9c, a spell) and Scrolls of Sorcery (00b1-47b7-8351-0407); the Flamers'
 * Capricious Wyrdflame (42b3-f56-7cfc-732c) and Lingering Burns (8238-83a5-ff30-fc34); the
 * Exalted Flamer's Unnatural Heat (d88d-41d0-d5a6-7a7a) and Heart of the Inferno
 * (5a44-65da-9087-8d85); the Screamers' Drawn to Magic (c684-62c5-67a7-5254, with Beast); the
 * Ephilim's Pandaemonium's Power Leech (e145-3ad5-f780-3624) and Keeper of the Pandaemonium
 * (eacf-6ed8-4f05-6617). Master of Destiny and Arch-Deceiver are in `tzeentchDestiny.ts` (DT6g),
 * Lunatic Demise in `tzeentchHorrors.ts` (DT6f).
 *
 * Lores and manifestations (task DT7), I563 to I570: the Lore of Fate's Shield of Fate
 * (4312-c1f4-bd9-b99f), Wyrdflame Haze (bb2c-e4ec-f732-bfe8) and Infernal Gateway
 * (8b94-2e2f-f247-3305); the Lore of Change's Bolt of Tzeentch (ccce-99b1-df36-6f2), Fold Reality
 * (c824-1201-79f4-614c) and Transformed to Spawn (405e-94ad-65b3-c0c9); the Manifestations of
 * Tzeentch's Summon Burning Sigil of Tzeentch (a9ac-1823-79c8-6a43), Summon Daemonic Simulacrum
 * (9b00-03ef-247b-32c8) and Summon Tome of Eyes (fcf4-d662-34f1-e76e), with the Sigil's Radiant
 * Transmogrification (1410-170-6d8d-9dfe), the Simulacrum's Jaws of Fate (4e71-d4c4-4db6-dd47)
 * and the Tome's Compendium of Darkness (199-21e8-f95c-535f).
 *
 * The faction is a core `EngineExtension` (pack id `disciples-of-tzeentch`). Readings are I501
 * onward in docs/RULES-DECISIONS.md. The app has no place that shows a faction's own resource, so
 * the fate points are shown in the questions and options that spend them and in the log (I502).
 */
import type { Weapon } from '../../data/profile.js';
import {
  abilitiesOf,
  addEffect,
  castPoint,
  effectsOnUnit,
  getAbility,
  registerAbility,
  treatedAsCaster,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { dropAddedModels } from '../../engine/addedModels.js';
import { useCommandOn } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal, rollD3, rollD6 } from '../../engine/ctx.js';
import { destroyUnit, healUnit, inflictMortalDamage, returnPosition } from '../../engine/damage.js';
import { magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { commandBlocker } from '../../engine/eligibility.js';
import { reduceWaitingDamage, registerDamagePoolHook } from '../../engine/damagePool.js';
import {
  pushPackChoice,
  registerExtension,
  registerNpcHook,
  type EngineExtension,
  type NpcHook,
} from '../../engine/extensions.js';
import {
  aliveCount,
  CHARGE_END_RANGE,
  COMBAT_RANGE,
  enemiesInCombat,
  enemiesWithin,
  formPlacement,
  hasKeyword,
  inCombat,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitDistance,
  unitsOf,
  unitCentre,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import { registerReserveDeploy, registerReserveKeeper } from '../../engine/reserve.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type {
  Action,
  ActiveEffect,
  Decision,
  Engine,
  Frame,
  GameEvent,
  GameState,
  PlayerId,
  PlayerState,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import { clampFury } from '../core/fury.js';
import { contestedObjective } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import {
  enemyTerritories,
  objectiveWhollyOutsideFriendlyTerritory,
  unitWhollyWithinPolygons,
} from '../core/tactics/shared.js';
import { BEAST_ID } from './ogorMawtribes.js';
import { moveOf } from './seraphon.js';

export const TZEENTCH_PACK_ID = 'disciples-of-tzeentch';
export const TZEENTCH_FACTION = 'disciples-of-tzeentch';
export const ELDRITCH_ILLUSIONS_ID = '9aab-2117-d699-8eef';
export const ALL_PART_OF_THE_PLAN_ID = '90a7-fb66-4aaa-baee';
export const SMOKE_AND_MIRRORS_ID = 'cebd-703c-bccb-a5c3';
export const SILVER_SIMULACRUM_ID = 'f55e-9317-a160-9f0f';
export const DESTINED_TO_SERVE_ID = '3715-aebd-4cbf-119c';
export const DESTINED_ARCANA_ID = '6083-1b1f-582a-16ee';
export const DESTINED_FOR_BATTLE_ID = '2f2b-6eac-02fb-0053';
export const MAGICAL_FOCUS_ID = '70b3-9ca8-4148-e08e';
export const SORCEROUS_DUPLICATION_ID = 'f149-7071-dc56-90f9';
/** The Argent Shard's warscroll id. */
export const ARGENT_SHARD_ID = '6ca7-16cb-53a8-71c0';

const DOT = 'DISCIPLES OF TZEENTCH';
/** All Part of the Plan: "You can have a maximum of 9 fate points." */
export const MAX_FATE = 9;
/** Eldritch Illusions: "Pick up to 3 ... units". */
export const ILLUSIONS_MAX = 3;
/** Eldritch Illusions: masked units are destroyed at the end of this battle round. */
export const MASKED_DESTROYED_ROUND = 5;
/** Smoke and Mirrors: "wholly within 6\" of the target". */
export const SMOKE_RANGE = 6;
/** Silver Simulacrum and Sorcerous Duplication: "more than 3\" from all objectives". */
export const SHARD_OBJECTIVE_GAP = 3;
/** Silver Simulacrum: "more than 3\" from ... other terrain features". */
export const SIMULACRUM_TERRAIN_GAP = 3;
/** Sorcerous Duplication: "wholly within 12\"", "more than 1\" from all other terrain features". */
export const DUPLICATION_RANGE = 12;
export const DUPLICATION_TERRAIN_GAP = 1;
/** Sorcerous Duplication: "more than 9\" from all enemy units". */
export const DUPLICATION_ENEMY_GAP = 9;

const ILLUSIONS_KEY = 'eldritch-illusions';
const SIMULACRUM_KEY = 'silver-simulacrum';
const SERVE_KEY = 'destined-to-serve';
/** Sorcerous Duplication's two effects (`Action.choice`, or `abilityId#choice` as a reaction). */
export const DUPLICATE = 'copy';
export const RELOCATE = 'move';

/** The army's state under `player.ext['disciples-of-tzeentch']`. */
export interface TzeentchState {
  /** All Part of the Plan: the army's fate points (0 to 9). */
  fate?: number;
  /** The objectives' controllers at the start of the current turn and of the turn before it. */
  objNow?: Record<string, PlayerId | null>;
  objPrev?: Record<string, PlayerId | null>;
  /** The units masked by illusion (in reserve). */
  masked?: string[];
  /** Eldritch Illusions and Silver Simulacrum have been asked (the deployment phase is over). */
  deployAsked?: boolean;
  /** Smoke and Mirrors waiting for the substitute to be set up. */
  smoke?: { target: string; substitute: string };
  /** Units set up by Smoke and Mirrors, with the turn (`turnSerial`) they were set up in. */
  smoked?: { unit: string; turn: number }[];
  /** A Shard being set up (Silver Simulacrum, Sorcerous Duplication) or set up again. */
  shard?: {
    unit: string;
    ability: string;
    created: boolean;
    at?: { x: number; y: number };
    /** The Shard that used Sorcerous Duplication to set up `unit`. */
    by?: string;
  };
  /** How many Argent Shards the army has had (for the new ones' ids). */
  shards?: number;
  /** Inevitable Ending: the unit picked this turn (`turn` is its `turnSerial`). */
  ending?: { turn: number; unit: string };
  /** Twist of Fate: the rolls owed once the abilities that spent fate points have resolved. */
  twist?: string[];
  /** Hideous Unpredictability: the masked unit waiting to be set up. */
  hideous?: string;
  /** Silver Summoner: the replacement unit waiting to be set up, and the Hero that commanded it. */
  summoned?: { unit: string; bearer: string };
  /**
   * Fate Slicer: this turn's attacks (`bearer>target`), successful spells (`bearer~spell name`)
   * and the bearers that slew models.
   */
  slicer?: { turn: number; hits: string[]; spells: string[]; slew: string[] };
  /** Vision of Defiant Supremacy: the winner of the priority roll and its round. */
  priority?: { round: number; winner: PlayerId };
  /** Vision of Arcane Sacrifice: the bearers already destroyed once. */
  sacrificed?: string[];
  /** Tome of Scorched Insight: the spells to bar once their declaration is over. */
  scorched?: { unit: string; spell: string }[];
  /** Summon Daemons of Tzeentch: the replacement unit waiting to be set up, and the Lord. */
  daemons?: { unit: string; lord: string };
  /** Bound Retinue: the masked unit being set up, and the other unit set up after it. */
  retinue?: { leader: string; target?: string };
  /** Long in the Planning: the unit picked this turn (`turn` is its `turnSerial`). */
  planning?: { turn: number; unit: string };
  /** Fuel for the Flames: the unit picked this turn (`turn` is its `turnSerial`). */
  fuel?: { turn: number; unit: string };
  /** Arcane Absorption: this turn's attacks (`thaumaturge>target`) on enemy Wizards and Priests. */
  absorbed?: { turn: number; hits: string[] };
  /** Soul-Deep Devotion: the successful ward rolls of each Thaumaturge, waiting to be allocated. */
  devotion?: Record<string, number>;
  /** Destined Quarry: this phase's attacks (`unit>target`) that put damage points on an enemy. */
  quarry?: { key: string; hits: string[] };
  /** Chosen by the Stone: the enemy unit each Jade Obelisk's Idolarc stands next to. */
  idolarcs?: Record<string, string>;
  /** Brimstone Horror: placed (`on`) or removed again (`off`), for each Eyes of the Nine. */
  brimstone?: Record<string, 'on' | 'off'>;
  /** All Belongs to Tzeentch: the objectives the army has controlled in the battle. */
  held?: string[];
  /** Arcane Imprisonment: each Summoner's last unmodified casting roll for the spell. */
  imprisonment?: Record<string, number>;
  /** Treacherous Bond: the damage points owed to each target, waiting to be allocated. */
  bond?: Record<string, number>;
  /** This turn's shooting attacks (`unit>target`) by Flamers, with the damage points allocated. */
  shots?: { turn: number; hits: Record<string, number> };
  /** Drawn to Magic: the Screamers whose move is being made. */
  drawn?: string;
  /** Bolt of Tzeentch and Infernal Gateway: the units picked as each spell's target this turn. */
  picked?: { turn: number; ids: Record<string, string[]> };
  /** Wyrdflame Haze: the turn it was cast in, and the units set up in that turn. */
  haze?: { turn: number; anchors: string[] };
  /** Fold Reality and Transformed to Spawn: the masked unit being set up. */
  rising?: string;
  /** Transformed to Spawn: the target whose damage is waiting to be allocated. */
  spawn?: { turn: number; target: string; caster: string };
  /** Lunatic Demise: the living models of each Pink Horrors unit after the last action. */
  pinks?: Record<string, number[]>;
  /** Master of Destiny: the round each Kairos last engineered the outcome in. */
  engineered?: Record<string, number>;
  /** Radiant Transmogrification: the turn (`turnSerial`) each Burning Sigil last used it in. */
  sigil?: Record<string, number>;
}

export const stateOf = (s: GameState, player: PlayerId): TzeentchState => {
  const p = s.players[player];
  p.ext ??= {};
  return (p.ext[TZEENTCH_PACK_ID] ??= {}) as TzeentchState;
};

export const readState = (s: GameState, player: PlayerId): TzeentchState =>
  (s.players[player].ext?.[TZEENTCH_PACK_ID] ?? {}) as TzeentchState;

/** The player's fate points. */
export const fatePoints = (state: GameState, player: PlayerId): number =>
  readState(state, player).fate ?? 0;

const isTzeentchArmy = (scenario: Scenario, player: PlayerId): boolean =>
  scenario.armies[player].faction === TZEENTCH_FACTION;

const hasTrait = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].battleTraits.some((t) => t.id === id);

export const isTzeentch = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, DOT);

/** True for an Argent Shard (the army's first or one set up later). */
export const isArgentShard = (unit: UnitState): boolean => unit.profileId === ARGENT_SHARD_ID;

/** The player's Argent Shards on the battlefield. */
export const shardsOf = (state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player).filter(isArgentShard);

export const armyUsed = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(id);

export function markArmyUsed(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
}

function unmarkArmyUsed(state: GameState, player: PlayerId, id: string): void {
  const p = state.players[player];
  p.usedOncePerTurn = (p.usedOncePerTurn ?? []).filter((u) => u !== id);
}

/** Each turn of the battle, numbered in order (round 1's first turn is 2). */
export const turnSerial = (s: GameState): number => s.round * 2 + s.turnIndex;

export const note = (ctx: Ctx, text: string): void => {
  ctx.events.push({ t: 'note', text });
};

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export const ownMain = (
  state: GameState,
  player: PlayerId,
  decision: Decision,
  phase: string,
): boolean =>
  decision.kind === 'main' &&
  decision.phase === phase &&
  state.active === player &&
  state.stack.length === 0;

// ─── All Part of the Plan: fate points ──────────────────────────────────────────

/** Gains `n` fate points (at most 9 in all) and says so in the log. */
export function gainFate(ctx: Ctx, player: PlayerId, n: number, why: string): void {
  if (!hasTrait(ctx.scenario, player, ALL_PART_OF_THE_PLAN_ID)) return;
  const st = stateOf(ctx.s, player);
  const before = st.fate ?? 0;
  st.fate = Math.min(MAX_FATE, before + n);
  note(
    ctx,
    st.fate > before
      ? `All Part of the Plan: ${why}, +${st.fate - before} fate point (${plural(st.fate, 'fate point')}).`
      : `All Part of the Plan: ${why}, but the army already has ${MAX_FATE} fate points.`,
  );
}

/** Spends `n` fate points (the caller has checked there are enough). */
function spendFate(ctx: Ctx, player: PlayerId, n: number, why: string): void {
  const st = stateOf(ctx.s, player);
  if (n < 1 || n > (st.fate ?? 0)) illegal(`Spend 1 to ${st.fate ?? 0} fate points.`);
  st.fate = (st.fate ?? 0) - n;
  note(ctx, `${why}: ${plural(n, 'fate point')} spent (${plural(st.fate, 'fate point')} left).`);
}

const controllers = (s: GameState): Record<string, PlayerId | null> =>
  Object.fromEntries(s.objectives.map((o) => [o.id, o.controller]));

/** The objectives' controllers at the start of each turn (both players' hooks run). */
function snapshotObjectives(ctx: Ctx, player: PlayerId): void {
  const st = stateOf(ctx.s, player);
  st.objPrev = st.objNow ?? controllers(ctx.s);
  st.objNow = controllers(ctx.s);
}

/**
 * The fate points the events of an action earn (I502): a lost priority roll, a friendly spell
 * unbound, a friendly miscast, an objective the opponent took that the army held at the start of
 * the turn (events before a `turnStart` belong to the turn before it), a demolished Argent Shard.
 */
function earnFate(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!hasTrait(scenario, player, ALL_PART_OF_THE_PLAN_ID)) return;
  const st = readState(s, player);
  const friendlyTzeentch = (id: string): boolean => {
    const u = s.units[id];
    return !!u && u.owner === player && isTzeentch(scenario, u);
  };
  let snapshot = ctx.events.some((e) => e.t === 'turnStart') ? st.objPrev : st.objNow;
  for (const e of [...ctx.events]) {
    if (e.t === 'turnStart') snapshot = readState(s, player).objNow;
    else if (e.t === 'priority' && e.winner !== player) {
      gainFate(ctx, player, 1, 'you lost the priority roll');
    } else if (e.t === 'unbind' && e.unbound && friendlyTzeentch(e.caster)) {
      gainFate(ctx, player, 1, `${e.ability} was unbound`);
    } else if (e.t === 'cast' && e.miscast && friendlyTzeentch(e.unit)) {
      gainFate(ctx, player, 1, `${s.units[e.unit]!.name} miscast ${e.ability}`);
    } else if (
      e.t === 'objective' &&
      e.controller === opponent(player) &&
      snapshot?.[e.objective] === player
    ) {
      gainFate(ctx, player, 1, `your opponent took objective ${e.objective}`);
    } else if (e.t === 'damage' && e.destroyed) {
      const u = s.units[e.unit];
      if (u && u.owner === player && isArgentShard(u)) {
        gainFate(ctx, player, 1, `${u.name} was demolished`);
      }
    }
  }
}

registerAbility({
  id: ALL_PART_OF_THE_PLAN_ID,
  name: 'All Part of the Plan',
  kind: 'passive',
  bsdata: true,
});

// ─── Destined to Serve, Destined Arcana, Destined for Battle ───────────────────────

registerAbility({
  id: DESTINED_TO_SERVE_ID,
  name: 'Destined to Serve',
  kind: 'passive',
  bsdata: true,
});

/**
 * Destined to Serve: asked before damage points are allocated to a friendly Disciples of Tzeentch
 * unit (not faction terrain, I504) while the army has fate points.
 */
function serveApplies(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    isTzeentchArmy(scenario, unit.owner) &&
    hasTrait(scenario, unit.owner, DESTINED_TO_SERVE_ID) &&
    fatePoints(state, unit.owner) > 0 &&
    !isFactionTerrainUnit(scenario, unit) &&
    isTzeentch(scenario, unit)
  );
}

function askServe(ctx: Ctx, unit: UnitState, amount: number): void {
  const fate = fatePoints(ctx.s, unit.owner);
  const most = Math.min(fate, amount);
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player: unit.owner,
    key: SERVE_KEY,
    title: 'Destined to Serve',
    prompt: `${plural(amount, 'damage point')} are about to be allocated to ${unit.name}. Spend fate points to remove 1 damage point each? You have ${plural(fate, 'fate point')}.`,
    options: [
      { id: '0', label: 'Spend none' },
      ...Array.from({ length: most }, (_, i) => ({
        id: String(i + 1),
        label: `Spend ${i + 1}: remove ${plural(i + 1, 'damage point')}`,
      })),
    ],
    min: 1,
    max: 1,
    defaults: ['0'],
    data: { unit: unit.id },
  });
}

registerDamagePoolHook({ id: DESTINED_TO_SERVE_ID, applies: serveApplies, ask: askServe });

function answerServe(ctx: Ctx, player: PlayerId, unitId: string, pick: string): void {
  const n = Number(pick);
  if (!Number.isInteger(n) || n <= 0) return;
  spendFate(ctx, player, n, 'Destined to Serve');
  const removed = reduceWaitingDamage(ctx, n);
  // Twist of Fate: its own roll for Destined to Serve, once damage points were removed (I509).
  if (removed > 0) owe(ctx, player, 'Destined to Serve');
  note(
    ctx,
    `Destined to Serve: ${plural(removed, 'damage point')} removed from ${ctx.s.units[unitId]?.name ?? 'the unit'}'s damage pool.`,
  );
}

const fateAmounts = (state: GameState, player: PlayerId): number[] =>
  Array.from({ length: fatePoints(state, player) }, (_, i) => i + 1);

/** Destined Arcana: a roll reaction of the caster itself, one option per number of fate points. */
registerAbility({
  id: DESTINED_ARCANA_ID,
  name: 'Destined Arcana',
  kind: 'activated',
  bsdata: true,
  traitRollReaction: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, state, _holder, actor) =>
      isTzeentchArmy(scenario, actor.owner) &&
      isTzeentch(scenario, actor) &&
      fatePoints(state, actor.owner) > 0,
    amounts: (_scenario, state, _holder, actor) => fateAmounts(state, actor.owner),
    amountLabel: (n) => `Destined Arcana: +${n} to the casting roll (${plural(n, 'fate point')})`,
    use: (ctx, _holder, actor, amount) => {
      const n = amount ?? 0;
      spendFate(ctx, actor.owner, n, 'Destined Arcana');
      owe(ctx, actor.owner, 'Destined Arcana');
      note(ctx, `Destined Arcana: +${n} to ${actor.name}'s casting roll.`);
      return n;
    },
  },
});

/** Destined for Battle: the charge roll's modifier, an effect on the charging unit this phase. */
registerAbility({
  id: DESTINED_FOR_BATTLE_ID,
  name: 'Destined for Battle',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff) => ({ chargeRollModifier: Number(eff.data?.bonus ?? 0) }),
});

/** Destined for Battle: offered to the charging unit's army in its own turn, one per amount. */
function battleOptions(scenario: Scenario, state: GameState, charger: UnitState): ReactionOption[] {
  if (
    state.active !== charger.owner ||
    !hasTrait(scenario, charger.owner, DESTINED_FOR_BATTLE_ID) ||
    !isTzeentch(scenario, charger)
  ) {
    return [];
  }
  return fateAmounts(state, charger.owner).map((n) => ({
    ability: 'pack' as const,
    abilityId: `${DESTINED_FOR_BATTLE_ID}#${n}`,
    name: `Destined for Battle: +${n} to the charge roll (${plural(n, 'fate point')})`,
    unit: charger.id,
    cost: 0,
  }));
}

function useBattle(ctx: Ctx, unitId: string, amount: number): void {
  const unit = ctx.s.units[unitId];
  if (
    !unit ||
    !battleOptions(ctx.scenario, ctx.s, unit).some(
      (o) => o.abilityId === `${DESTINED_FOR_BATTLE_ID}#${amount}`,
    )
  ) {
    illegal('Destined for Battle cannot be used now.');
  }
  spendFate(ctx, unit.owner, amount, 'Destined for Battle');
  owe(ctx, unit.owner, 'Destined for Battle');
  addEffect(ctx.s, {
    id: DESTINED_FOR_BATTLE_ID,
    name: 'Destined for Battle',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
    data: { bonus: amount },
  });
  note(ctx, `Destined for Battle: +${amount} to ${unit.name}'s charge roll.`);
}

// ─── Masked by illusion: Eldritch Illusions and Smoke and Mirrors ──────────────

registerAbility({
  id: ELDRITCH_ILLUSIONS_ID,
  name: 'Eldritch Illusions',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: SMOKE_AND_MIRRORS_ID,
  name: 'Smoke and Mirrors',
  kind: 'activated',
  bsdata: true,
});

/** True when `unit` is in reserve masked by illusion. */
export function isMasked(state: GameState, unit: UnitState): boolean {
  return (
    unit.status === 'reserve' &&
    unit.inAmbush === true &&
    (readState(state, unit.owner).masked ?? []).includes(unit.id)
  );
}

/** The player's units masked by illusion. */
export const maskedUnits = (state: GameState, player: PlayerId): UnitState[] =>
  (readState(state, player).masked ?? [])
    .map((id) => state.units[id]!)
    .filter((u) => u && isMasked(state, u));

// Masked units are not destroyed at the start of the fourth round (Eldritch Illusions).
registerReserveKeeper((_scenario, state, unit) => isMasked(state, unit));

/** Removes `unit` from the battlefield and sets it up in reserve masked by illusion. */
function mask(ctx: Ctx, unit: UnitState): void {
  unit.status = 'reserve';
  unit.inAmbush = true;
  const st = stateOf(ctx.s, unit.owner);
  st.masked = [...(st.masked ?? []).filter((id) => id !== unit.id), unit.id];
}

/** Units Eldritch Illusions and Smoke and Mirrors can mask: friendly non-MONSTER Tzeentch units. */
const maskable = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' &&
  isTzeentch(scenario, unit) &&
  !hasKeyword(scenario, unit, 'MONSTER') &&
  !isFactionTerrainUnit(scenario, unit) &&
  !unit.isManifestation;

export const illusionCandidates = (scenario: Scenario, state: GameState, player: PlayerId) =>
  unitsOf(state, player).filter((u) => maskable(scenario, u));

/**
 * Eldritch Illusions and Silver Simulacrum (Deployment Phase): asked once the armies are set up,
 * at the start of the first battle round (I501). Silver Simulacrum is asked first.
 */
function askDeployment(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.round !== 1 || !isTzeentchArmy(scenario, player)) return;
  const st = stateOf(s, player);
  if (st.deployAsked) return;
  st.deployAsked = true;
  twistedFate(ctx, player);
  const candidates = illusionCandidates(scenario, s, player);
  if (hasTrait(scenario, player, ELDRITCH_ILLUSIONS_ID) && candidates.length > 0) {
    pushPackChoice(ctx, {
      packId: TZEENTCH_PACK_ID,
      player,
      key: ILLUSIONS_KEY,
      title: 'Eldritch Illusions',
      prompt: `Pick up to ${ILLUSIONS_MAX} units to remove from the battlefield and set up in reserve masked by illusion. They can come back with Smoke and Mirrors and are destroyed at the end of round ${MASKED_DESTROYED_ROUND} if they are still masked.`,
      options: candidates.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: Math.min(ILLUSIONS_MAX, candidates.length),
      units: true,
      defaults: [],
    });
  }
  if (hasTrait(scenario, player, SILVER_SIMULACRUM_ID) && canSimulacrum(s, player)) {
    pushPackChoice(ctx, {
      packId: TZEENTCH_PACK_ID,
      player,
      key: SIMULACRUM_KEY,
      title: 'Silver Simulacrum',
      prompt:
        'Set up a second Argent Shard wholly within your territory, more than 3" from all objectives and other terrain features?',
      options: [
        { id: 'yes', label: 'Set up another Argent Shard' },
        { id: 'no', label: 'No' },
      ],
      min: 1,
      max: 1,
      defaults: ['no'],
    });
  }
}

const canSimulacrum = (state: GameState, player: PlayerId): boolean =>
  !(state.players[player].usedOncePerBattle ?? []).includes(SILVER_SIMULACRUM_ID) &&
  shardsOf(state, player).length > 0;

function useIllusions(ctx: Ctx, player: PlayerId, ids: string[]): void {
  const { scenario, s } = ctx;
  if (ids.length > ILLUSIONS_MAX) illegal(`Eldritch Illusions: pick up to ${ILLUSIONS_MAX} units.`);
  const units = ids.map((id) => s.units[id]);
  if (units.some((u) => !u || u.owner !== player || !maskable(scenario, u))) {
    illegal('Eldritch Illusions: pick friendly non-Monster Disciples of Tzeentch units.');
  }
  for (const u of units) mask(ctx, u!);
  if (units.length > 0) {
    note(
      ctx,
      `Eldritch Illusions: ${units.map((u) => u!.name).join(', ')} ${units.length === 1 ? 'is' : 'are'} set up in reserve masked by illusion.`,
    );
  }
}

/** The units Smoke and Mirrors can be used on as its target now. */
function smokeTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  if (
    !hasTrait(scenario, player, SMOKE_AND_MIRRORS_ID) ||
    state.phase !== 'hero' ||
    armyUsed(state, player, SMOKE_AND_MIRRORS_ID) ||
    maskedUnits(state, player).length === 0
  ) {
    return [];
  }
  const previous = turnSerial(state) - 1;
  const smoked = readState(state, player).smoked ?? [];
  return illusionCandidates(scenario, state, player).filter(
    (u) => !u.setUpThisTurn && !smoked.some((x) => x.unit === u.id && x.turn === previous),
  );
}

function smokeUnitOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit.owner, decision, 'hero')) return [];
  if (!smokeTargets(scenario, state, unit.owner).some((u) => u.id === unit.id)) return [];
  return [
    {
      t: 'ability',
      abilityId: SMOKE_AND_MIRRORS_ID,
      name: 'Smoke and Mirrors',
      kind: 'activated',
      targets: maskedUnits(state, unit.owner).map((u) => u.id),
    },
  ];
}

/** Smoke and Mirrors in the opponent's hero phase, once they have finished it. */
function smokeReactions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player) return [];
  const substitutes = maskedUnits(state, player).map((u) => u.id);
  return smokeTargets(scenario, state, player).map((u) => ({
    ability: 'pack' as const,
    abilityId: SMOKE_AND_MIRRORS_ID,
    name: 'Smoke and Mirrors',
    unit: u.id,
    cost: 0,
    targets: substitutes,
  }));
}

/** The substitute is set up first (a `place` frame); the target is masked once it is (I503). */
function useSmoke(ctx: Ctx, targetId: string, substituteId: string | undefined): void {
  const { scenario, s } = ctx;
  const target = s.units[targetId];
  const substitute = substituteId ? s.units[substituteId] : undefined;
  if (
    !target ||
    !substitute ||
    !smokeTargets(scenario, s, target.owner).some((u) => u.id === target.id) ||
    substitute.owner !== target.owner ||
    !isMasked(s, substitute)
  ) {
    illegal('Smoke and Mirrors: pick a friendly unit and a unit masked by illusion.');
  }
  markArmyUsed(s, target.owner, SMOKE_AND_MIRRORS_ID);
  stateOf(s, target.owner).smoke = { target: target.id, substitute: substitute.id };
  s.stack.push({
    t: 'place',
    unit: substitute.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: COMBAT_RANGE,
    relocate: { kind: 'maw', target: target.id, reach: SMOKE_RANGE },
  });
}

const placing = (s: GameState, unitId: string): boolean =>
  s.stack.some((f: Frame) => f.t === 'place' && f.unit === unitId);

/** Once the substitute has been set up (or not), the swap ends. */
function settleSmoke(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const st = readState(s, player);
  if (!st.smoke || placing(s, st.smoke.substitute)) return;
  const { target: targetId, substitute: substituteId } = st.smoke;
  const state = stateOf(s, player);
  delete state.smoke;
  const target = s.units[targetId]!;
  const substitute = s.units[substituteId]!;
  if (substitute.status !== 'battlefield') {
    // Not set up (no room): nothing happens, and the ability is not used.
    unmarkArmyUsed(s, player, SMOKE_AND_MIRRORS_ID);
    note(ctx, `Smoke and Mirrors: ${substitute.name} stays masked by illusion.`);
    return;
  }
  state.masked = (state.masked ?? []).filter((id) => id !== substitute.id);
  state.smoked = [
    ...(state.smoked ?? []).filter((x) => x.turn >= turnSerial(s) - 1),
    { unit: substitute.id, turn: turnSerial(s) },
  ];
  if (target.status === 'battlefield') mask(ctx, target);
  // A reaction window that opened while the substitute was being set up still offers the target.
  for (const f of s.stack) {
    if (f.t === 'reaction') f.options = f.options.filter((o) => o.unit !== target.id);
  }
  note(
    ctx,
    `Smoke and Mirrors: ${substitute.name} takes the place of ${target.name}, which is now masked by illusion.`,
  );
}

/** Eldritch Illusions: units still masked are destroyed at the end of the fifth battle round. */
function destroyMasked(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.round !== MASKED_DESTROYED_ROUND) return;
  for (const u of maskedUnits(ctx.s, player)) {
    note(
      ctx,
      `${u.name} is destroyed: it was still masked by illusion at the end of round ${MASKED_DESTROYED_ROUND}.`,
    );
    destroyUnit(ctx, u, 'Eldritch Illusions');
  }
  stateOf(ctx.s, player).masked = [];
}

// ─── The Argent Shard: Silver Simulacrum, Magical Focus, Sorcerous Duplication ──

registerAbility({
  id: SILVER_SIMULACRUM_ID,
  name: 'Silver Simulacrum',
  kind: 'activated',
  bsdata: true,
});

/**
 * Magical Focus: an effect on the Shard, owned by its army; the next Spell of a friendly Disciples
 * of Tzeentch unit this phase may be measured from the Shard (`effectSpellFocus`, I506).
 */
registerAbility({
  id: MAGICAL_FOCUS_ID,
  name: 'Magical Focus',
  kind: 'activated',
  bsdata: true,
  effectSpellFocus: (scenario, _state, caster) => isTzeentch(scenario, caster),
});

registerAbility({
  id: SORCEROUS_DUPLICATION_ID,
  name: 'Sorcerous Duplication',
  kind: 'activated',
  bsdata: true,
});

function focusOption(state: GameState, shard: UnitState, decision: Decision): UnitOption[] {
  if (!isArgentShard(shard) || !ownMain(state, shard.owner, decision, 'hero')) return [];
  if (armyUsed(state, shard.owner, MAGICAL_FOCUS_ID)) return [];
  return [
    {
      t: 'ability',
      abilityId: MAGICAL_FOCUS_ID,
      name: 'Magical Focus',
      kind: 'activated',
      targets: [],
    },
  ];
}

function useFocus(ctx: Ctx, shardId: string): void {
  const shard = ctx.s.units[shardId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (!shard || focusOption(ctx.s, shard, decision).length === 0) {
    illegal('Magical Focus cannot be used now.');
  }
  markArmyUsed(ctx.s, shard.owner, MAGICAL_FOCUS_ID);
  addEffect(ctx.s, {
    id: MAGICAL_FOCUS_ID,
    name: 'Magical Focus',
    sourceUnit: shard.id,
    targetUnit: shard.id,
    owner: shard.owner,
    expires: 'phase',
  });
  note(
    ctx,
    `Magical Focus: the next spell of a friendly Disciples of Tzeentch unit this phase may be measured from ${shard.name}.`,
  );
}

/** One Shard's own use of Sorcerous Duplication this turn, beside the army's. */
const duplicationMark = (shard: UnitState): string => `${SORCEROUS_DUPLICATION_ID}:${shard.id}`;

/**
 * Whether `shard` can still use Sorcerous Duplication this turn. It is once per turn for the army;
 * with Masters of the Silver Towers any number of Shards can use it, each of them once (I1250).
 */
function duplicationLeft(scenario: Scenario, state: GameState, shard: UnitState): boolean {
  if (!armyUsed(state, shard.owner, SORCEROUS_DUPLICATION_ID)) return true;
  return (
    !armyUsed(state, shard.owner, duplicationMark(shard)) &&
    mastersOfTheSilverTowers(scenario, state, shard.owner)
  );
}

function markDuplication(state: GameState, shard: UnitState): void {
  if (!armyUsed(state, shard.owner, SORCEROUS_DUPLICATION_ID)) {
    markArmyUsed(state, shard.owner, SORCEROUS_DUPLICATION_ID);
  }
  markArmyUsed(state, shard.owner, duplicationMark(shard));
}

/** Takes back `shard`'s use, and the army's when no other Shard has used it this turn. */
function unmarkDuplication(state: GameState, player: PlayerId, shard: UnitState): void {
  unmarkArmyUsed(state, player, duplicationMark(shard));
  const others = (state.players[player].usedOncePerTurn ?? []).some((u) =>
    u.startsWith(`${SORCEROUS_DUPLICATION_ID}:`),
  );
  if (!others) unmarkArmyUsed(state, player, SORCEROUS_DUPLICATION_ID);
}

/** Sorcerous Duplication's effects `shard` can use now (in a movement phase). */
function duplicationChoices(scenario: Scenario, state: GameState, shard: UnitState): string[] {
  if (
    !isArgentShard(shard) ||
    shard.status !== 'battlefield' ||
    state.phase !== 'movement' ||
    !duplicationLeft(scenario, state, shard)
  ) {
    return [];
  }
  return shardsOf(state, shard.owner).length === 1 ? [DUPLICATE, RELOCATE] : [RELOCATE];
}

const DUPLICATION_LABEL: Record<string, string> = {
  [DUPLICATE]: 'Sorcerous Duplication: set up another Argent Shard',
  [RELOCATE]: 'Sorcerous Duplication: set this Argent Shard up again',
};

function duplicationOptions(
  scenario: Scenario,
  state: GameState,
  shard: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, shard.owner, decision, 'movement')) return [];
  return duplicationChoices(scenario, state, shard).map((choice) => ({
    t: 'ability' as const,
    abilityId: SORCEROUS_DUPLICATION_ID,
    name: DUPLICATION_LABEL[choice]!,
    kind: 'activated' as const,
    choice,
    targets: [],
  }));
}

/** Sorcerous Duplication in the opponent's movement phase, once they have finished it. */
function duplicationReactions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ReactionOption[] {
  if (state.active === player) return [];
  return shardsOf(state, player).flatMap((shard) =>
    duplicationChoices(scenario, state, shard).map((choice) => ({
      ability: 'pack' as const,
      abilityId: `${SORCEROUS_DUPLICATION_ID}#${choice}`,
      name: DUPLICATION_LABEL[choice]!,
      unit: shard.id,
      cost: 0,
    })),
  );
}

/** A new Argent Shard for `player`, in reserve where `from` stands, waiting to be set up. */
function newShard(ctx: Ctx, from: UnitState): UnitState {
  const st = stateOf(ctx.s, from.owner);
  const n = (st.shards ?? 1) + 1;
  st.shards = n;
  const id = `${from.owner}:shard${n}`;
  const unit: UnitState = {
    id,
    owner: from.owner,
    profileId: from.profileId,
    name: from.name,
    armyIndex: from.armyIndex,
    models: from.models.map((m) => ({ x: m.x, y: m.y, rot: m.rot, alive: true })),
    damage: 0,
    status: 'reserve',
    moved: null,
    charged: false,
    shot: false,
    fought: false,
  };
  ctx.s.units[id] = unit;
  ctx.s.unitOrder.push(id);
  return unit;
}

function useSimulacrum(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const from = shardsOf(s, player)[0];
  if (!from || !canSimulacrum(s, player)) illegal('Silver Simulacrum cannot be used now.');
  const p = s.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), SILVER_SIMULACRUM_ID];
  const shard = newShard(ctx, from);
  stateOf(s, player).shard = { unit: shard.id, ability: SILVER_SIMULACRUM_ID, created: true };
  s.stack.push({
    t: 'place',
    unit: shard.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    relocate: {
      kind: 'terrainSetUp',
      terrainGap: SIMULACRUM_TERRAIN_GAP,
      objectiveGap: SHARD_OBJECTIVE_GAP,
      ownTerritory: true,
    },
  });
}

function useDuplication(ctx: Ctx, shardId: string, choice: string | undefined): void {
  const { s } = ctx;
  const shard = s.units[shardId];
  if (!shard || !choice || !duplicationChoices(ctx.scenario, s, shard).includes(choice)) {
    illegal('Sorcerous Duplication cannot be used now.');
  }
  markDuplication(s, shard);
  const st = stateOf(s, shard.owner);
  if (choice === DUPLICATE) {
    const copy = newShard(ctx, shard);
    st.shard = { unit: copy.id, ability: SORCEROUS_DUPLICATION_ID, created: true, by: shard.id };
    s.stack.push({
      t: 'place',
      unit: copy.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: DUPLICATION_ENEMY_GAP,
      relocate: {
        kind: 'terrainSetUp',
        target: shard.id,
        reach: DUPLICATION_RANGE,
        terrainGap: DUPLICATION_TERRAIN_GAP,
        objectiveGap: SHARD_OBJECTIVE_GAP,
      },
    });
    return;
  }
  const m = shard.models[0]!;
  st.shard = {
    unit: shard.id,
    ability: SORCEROUS_DUPLICATION_ID,
    created: false,
    at: { x: m.x, y: m.y },
  };
  s.stack.push({
    t: 'place',
    unit: shard.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: DUPLICATION_ENEMY_GAP,
    relocate: {
      kind: 'terrainSetUp',
      terrainGap: DUPLICATION_TERRAIN_GAP,
      objectiveGap: SHARD_OBJECTIVE_GAP,
    },
  });
}

/** Once a Shard's set-up is over: a new Shard left in reserve is taken away again (I505). */
function settleShard(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const pending = readState(s, player).shard;
  if (!pending || placing(s, pending.unit)) return;
  delete stateOf(s, player).shard;
  const unit = s.units[pending.unit]!;
  const name =
    pending.ability === SILVER_SIMULACRUM_ID ? 'Silver Simulacrum' : 'Sorcerous Duplication';
  if (pending.created) {
    if (unit.status === 'battlefield') {
      note(ctx, `${name}: another Argent Shard is set up.`);
      return;
    }
    // Not set up (no room): the new Shard never came, and the ability is not used.
    s.units = Object.fromEntries(Object.entries(s.units).filter(([id]) => id !== unit.id));
    s.unitOrder = s.unitOrder.filter((id) => id !== unit.id);
    if (pending.ability === SILVER_SIMULACRUM_ID) {
      const p = s.players[player];
      p.usedOncePerBattle = (p.usedOncePerBattle ?? []).filter((u) => u !== SILVER_SIMULACRUM_ID);
    } else unmarkDuplication(s, player, s.units[pending.by ?? '']!);
    note(ctx, `${name}: no Argent Shard is set up.`);
    return;
  }
  const m = unit.models[0]!;
  if (pending.at && m.x === pending.at.x && m.y === pending.at.y) {
    // Left where it stood: the ability is not used.
    unmarkDuplication(s, player, unit);
    return;
  }
  note(ctx, `${name}: ${unit.name} is set up again.`);
}

// ─── DT5: battle formations ───────────────────────────────────────────────────────

export const COMETH_THE_HOUR_ID = 'c578-9f94-a67e-9f69';
export const INEVITABLE_ENDING_ID = '5d4e-46d1-468b-9a7e';
export const TWIST_OF_FATE_ID = '58c0-e1ca-5ae-5ff6';
export const HIDEOUS_UNPREDICTABILITY_ID = '51d9-272f-f541-22d1';
export const SILVER_SUMMONER_ID = '7ba6-cf74-8a9-c34d';
export const GRAND_ILLUSIONIST_ID = 'fe09-e45f-e8b6-2693';
export const DEVOLVING_AURA_ID = 'e626-a0db-fca3-d781';
export const TOME_OF_SCORCHED_INSIGHT_ID = '5211-25a8-b5cb-0952';
export const SEARING_EYE_ID = 'a146-fd5d-729e-2453';
export const FIVE_VERSES_ID = 'd49c-367f-ade1-d9b9';
export const KAIRIC_TOME_ID = 'db0a-160b-6531-3502';
export const FATE_SLICER_ID = '8dea-5426-44ad-d9ab';
export const CLOAKED_IN_WYRDFLAME_ID = 'e686-c59b-db73-2b36';
export const DEFIANT_SUPREMACY_ID = '21ee-d30b-7e0c-6852';
export const DESTINED_CONQUEST_ID = '02cf-b254-4f31-d244';
export const ARCANE_SACRIFICE_ID = '62d7-0f55-833e-52ad';

/** Cometh the Hour: "a charge roll of 9+". */
export const COMETH_ROLL = 9;
/** Twist of Fate: "On a 4+, gain 1 fate point". */
export const TWIST_ROLL = 4;
/** Hideous Unpredictability: "wholly within 6\" of a battlefield edge". */
export const HIDEOUS_EDGE = 6;
/** Hideous Unpredictability and Silver Summoner: "more than 9\" from all enemy units". */
export const SET_UP_ENEMY_GAP = 9;
/** Silver Summoner: "wholly within 12\" of a friendly Argent Shard". */
export const SUMMONER_RANGE = 12;
/** Devolving Aura: "within 12\"", "On a 3+", "a maximum control score of 1". */
export const DEVOLVING_RANGE = 12;
export const DEVOLVING_ROLL = 3;
/** Tome of Scorched Insight: "a value of 12". */
export const SCORCHED_VALUE = 12;
/** The Searing Eye: "wholly within 12\"". */
export const SEARING_RANGE = 12;
/** The Five Verses of Volarian: "a Move characteristic of 14\"". */
export const VOLARIAN_MOVE = 14;
/** Kairic Tome: "wholly within 6\"". */
export const KAIRIC_RANGE = 6;
/** Vision of Destined Conquest: "For each 3+". */
export const CONQUEST_ROLL = 3;
/** Vision of Arcane Sacrifice: "within 6\"", "an unmodified casting roll of 4 or less". */
export const SACRIFICE_RANGE = 6;
export const SACRIFICE_MISCAST = 4;

const ENDING_KEY = 'inevitable-ending';
const HIDEOUS_KEY = 'hideous-unpredictability';

const hasFormation = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].formation?.abilities.some((a) => a.id === id) ?? false;

/** Whether `unit` has the ability `id` (its warscroll's or an enhancement it carries). */
const carries = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

/** Whether a unit of `player`'s army list carries the enhancement `id` (a cheap first check). */
const armyCarries = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].units.some((u) => u.enhancements.some((e) => e.ability.id === id));

/** The units of `player` on the battlefield that carry the enhancement `id`. */
function carriersOf(scenario: Scenario, state: GameState, player: PlayerId, id: string) {
  if (!armyCarries(scenario, player, id)) return [];
  return unitsOf(state, player).filter((u) => carries(scenario, u, id));
}

/** A unit of an army: not faction terrain and not a manifestation. */
export const isArmyUnit = (scenario: Scenario, unit: UnitState): boolean =>
  !isFactionTerrainUnit(scenario, unit) && !unit.isManifestation;

const isCompanion = (weapon: Weapon): boolean => weapon.abilities.some((a) => a.t === 'companion');

/** `id` used by `unit` in the current phase (an ability used once per phase by each unit). */
const phaseKey = (state: GameState, id: string): string => `${id}:${state.phase}`;
export const usedThisPhase = (state: GameState, unit: UnitState, id: string): boolean =>
  (unit.abilitiesUsed ?? []).includes(phaseKey(state, id));
export function markPhaseUsed(state: GameState, unit: UnitState, id: string): void {
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), phaseKey(state, id)];
}

const battleKey = (unit: UnitState, id: string): string => `${unit.id}:${id}`;
const usedThisBattle = (state: GameState, unit: UnitState, id: string): boolean =>
  (state.players[unit.owner].usedOncePerBattle ?? []).includes(battleKey(unit, id));
function markBattleUsed(state: GameState, unit: UnitState, id: string): void {
  const p = state.players[unit.owner];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), battleKey(unit, id)];
}

/** The index of the first event of the current turn in `ctx.events` (0 if it began earlier). */
function turnEventsFrom(ctx: Ctx): number {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    if (ctx.events[i]!.t === 'turnStart') return i + 1;
  }
  return 0;
}

// Cometh the Hour (Fated Blades), Passive: a charge roll of 9+ for a friendly Disciples of
// Tzeentch unit gives its melee weapons +1 Attacks for the rest of the turn (I507).

registerAbility({
  id: COMETH_THE_HOUR_ID,
  name: 'Cometh the Hour',
  kind: 'passive',
  bsdata: true,
  // +1 Attacks to the melee weapons, not Companion weapons (I9).
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee' && !isCompanion(weapon)
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

/**
 * The charge roll of a `chargeRoll` event: the charge move's allowance when the roll succeeded,
 * else the dice and the unit's charge roll modifier.
 */
function chargeRollOf(ctx: Ctx, ev: Extract<GameEvent, { t: 'chargeRoll' }>): number {
  const frame = ctx.s.stack.find(
    (f): f is Extract<Frame, { t: 'place' }> =>
      f.t === 'place' && f.reason === 'charge' && f.unit === ev.unit,
  );
  if (frame) return frame.allowance;
  const unit = ctx.s.units[ev.unit]!;
  const dice = ev.oneDie ? ev.dice[0] : ev.dice[0] + ev.dice[1];
  return dice + unitGrants(ctx.scenario, ctx.s, unit).chargeRollModifier;
}

function comethTheHour(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!hasFormation(scenario, player, COMETH_THE_HOUR_ID)) return;
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t !== 'chargeRoll') continue;
    const unit = s.units[ev.unit];
    if (!unit || unit.owner !== player || !isTzeentch(scenario, unit)) continue;
    if (effectsOnUnit(s, unit.id).some((e) => e.id === COMETH_THE_HOUR_ID)) continue;
    const roll = chargeRollOf(ctx, ev);
    if (roll < COMETH_ROLL) continue;
    addEffect(s, {
      id: COMETH_THE_HOUR_ID,
      name: 'Cometh the Hour',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: player,
      expires: 'turn',
    });
    note(
      ctx,
      `Cometh the Hour: a charge roll of ${roll}; ${unit.name}'s melee weapons have +1 Attacks this turn.`,
    );
  }
}

// Inevitable Ending (Malevolent Schemers), Once Per Turn (Army), Start of Any Turn: pick a unit;
// if it is destroyed this turn, gain 1 fate point (I508).

registerAbility({
  id: INEVITABLE_ENDING_ID,
  name: 'Inevitable Ending',
  kind: 'activated',
  bsdata: true,
});

/** The units Inevitable Ending can pick: any unit on the battlefield but faction terrain. */
export const endingTargets = (scenario: Scenario, state: GameState): UnitState[] =>
  state.unitOrder
    .map((id) => state.units[id]!)
    .filter((u) => u.status === 'battlefield' && !isFactionTerrainUnit(scenario, u));

/** The health a unit has left: its models' Health less the damage points allocated. */
export function healthLeft(scenario: Scenario, unit: UnitState): number {
  return aliveCount(unit) * profileOf(scenario, unit).health - unit.damage;
}

/** The default pick: the enemy army unit with the least health left (I508). */
export function endingDefault(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  return endingTargets(scenario, state)
    .filter((u) => u.owner !== player && isArmyUnit(scenario, u))
    .sort((a, b) => healthLeft(scenario, a) - healthLeft(scenario, b))[0];
}

/**
 * A point once the pick's target is destroyed in its turn. At the start of the next turn
 * (`lapse`), the pick of the turn that ended is settled and then lapses.
 */
function settleEnding(ctx: Ctx, player: PlayerId, lapse: boolean): void {
  const pick = readState(ctx.s, player).ending;
  if (!pick) return;
  const turn = turnSerial(ctx.s) - (lapse ? 1 : 0);
  const target = ctx.s.units[pick.unit];
  if (pick.turn === turn && target?.status === 'destroyed') {
    delete stateOf(ctx.s, player).ending;
    gainFate(ctx, player, 1, `Inevitable Ending: ${target.name} was destroyed`);
    return;
  }
  if (lapse) delete stateOf(ctx.s, player).ending;
}

function askEnding(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  settleEnding(ctx, player, true);
  if (!hasFormation(scenario, player, INEVITABLE_ENDING_ID)) return;
  if (armyUsed(s, player, INEVITABLE_ENDING_ID)) return;
  const targets = endingTargets(scenario, s);
  if (targets.length === 0) return;
  const pick = endingDefault(scenario, s, player);
  const before = s.stack.length;
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player,
    key: ENDING_KEY,
    title: 'Inevitable Ending',
    prompt: `Pick a unit (friendly or enemy): if it is destroyed this turn, you gain 1 fate point. You have ${plural(fatePoints(s, player), 'fate point')}.`,
    options: targets.map((u) => ({
      id: u.id,
      label: `${u.name}${u.owner === player ? ' (friendly)' : ''}`,
    })),
    min: 0,
    max: 1,
    units: true,
    defaults: pick ? [pick.id] : [],
  });
  // Asked after Eldritch Illusions and Silver Simulacrum (the deployment phase comes first).
  const deploy = s.stack.findIndex(
    (f) =>
      f.t === 'packChoice' &&
      f.packId === TZEENTCH_PACK_ID &&
      (f.key === ILLUSIONS_KEY || f.key === SIMULACRUM_KEY),
  );
  if (deploy >= 0 && deploy < before) {
    const [frame] = s.stack.splice(s.stack.length - 1, 1);
    s.stack.splice(deploy, 0, frame!);
  }
}

function useEnding(ctx: Ctx, player: PlayerId, unitId: string | undefined): void {
  const { scenario, s } = ctx;
  if (!unitId) return;
  const target = endingTargets(scenario, s).find((u) => u.id === unitId);
  if (!target) {
    // The question was asked before other start-of-turn abilities were answered, and one of them
    // destroyed or removed the unit: ask again with the units on the battlefield now.
    askEnding(ctx, player);
    return;
  }
  markArmyUsed(s, player, INEVITABLE_ENDING_ID);
  stateOf(s, player).ending = { turn: turnSerial(s), unit: target.id };
  note(ctx, `Inevitable Ending: if ${target.name} is destroyed this turn, you gain 1 fate point.`);
}

// Twist of Fate (Denizens of the Silver Tower), Passive: after an ability that spends fate points,
// or once Destined to Serve has removed damage points, a dice; on a 4+, 1 fate point (I509).

registerAbility({ id: TWIST_OF_FATE_ID, name: 'Twist of Fate', kind: 'passive', bsdata: true });

/** Notes a Twist of Fate roll owed once the ability (or damage sequence) has been resolved. */
function owe(ctx: Ctx, player: PlayerId, why: string): void {
  if (!hasFormation(ctx.scenario, player, TWIST_OF_FATE_ID)) return;
  const st = stateOf(ctx.s, player);
  st.twist = [...(st.twist ?? []), why];
}

function twistOfFate(ctx: Ctx, player: PlayerId): void {
  const pending = readState(ctx.s, player).twist ?? [];
  if (pending.length === 0) return;
  delete stateOf(ctx.s, player).twist;
  for (const why of pending) {
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: `Twist of Fate (${why})`, dice: [roll] });
    if (roll >= TWIST_ROLL) gainFate(ctx, player, 1, `Twist of Fate after ${why}`);
  }
}

// Hideous Unpredictability (Mutants and Mad Things), Once Per Turn (Army), Your Movement Phase: a
// unit masked by illusion is set up wholly within 6" of a battlefield edge and more than 9" from
// all enemy units. Asked at the start of your movement phase (I510).

registerAbility({
  id: HIDEOUS_UNPREDICTABILITY_ID,
  name: 'Hideous Unpredictability',
  kind: 'activated',
  bsdata: true,
});

function askHideous(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'movement' || s.active !== player) return;
  if (!hasFormation(scenario, player, HIDEOUS_UNPREDICTABILITY_ID)) return;
  if (armyUsed(s, player, HIDEOUS_UNPREDICTABILITY_ID)) return;
  const masked = maskedUnits(s, player);
  if (masked.length === 0) return;
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player,
    key: HIDEOUS_KEY,
    title: 'Hideous Unpredictability',
    prompt:
      'Pick a unit masked by illusion to set up wholly within 6" of a battlefield edge and more than 9" from all enemy units, or none.',
    options: masked.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    defaults: [],
  });
}

function useHideous(ctx: Ctx, player: PlayerId, unitId: string | undefined): void {
  const { s } = ctx;
  if (!unitId) return;
  const unit = maskedUnits(s, player).find((u) => u.id === unitId);
  if (!unit) illegal('Hideous Unpredictability: pick a unit masked by illusion.');
  markArmyUsed(s, player, HIDEOUS_UNPREDICTABILITY_ID);
  stateOf(s, player).hideous = unit.id;
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_ENEMY_GAP,
    relocate: { kind: 'edge', reach: HIDEOUS_EDGE },
  });
}

/** Once the unit has been set up (or not): no longer masked, or the ability is not used. */
function settleHideous(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const id = readState(s, player).hideous;
  if (!id || placing(s, id)) return;
  const st = stateOf(s, player);
  delete st.hideous;
  const unit = s.units[id]!;
  if (unit.status !== 'battlefield') {
    unmarkArmyUsed(s, player, HIDEOUS_UNPREDICTABILITY_ID);
    note(ctx, `Hideous Unpredictability: ${unit.name} stays masked by illusion.`);
    return;
  }
  st.masked = (st.masked ?? []).filter((u) => u !== id);
  note(ctx, `Hideous Unpredictability: ${unit.name} is set up near a battlefield edge.`);
}

// ─── DT5: heroic traits ───────────────────────────────────────────────────────────

// Silver Summoner, a command (1 CP), Your Movement Phase: a destroyed friendly Arcanite unit that
// is not Warflock comes back with half its models, more than 9" from all enemy units and wholly
// within 12" of a friendly Argent Shard visible to the bearer (I511).

registerAbility({
  id: SILVER_SUMMONER_ID,
  name: 'Silver Summoner',
  kind: 'command',
  bsdata: true,
});

/** Silver Summoner's targets: destroyed friendly Arcanite units that are not Warflock (I511). */
export function summonerTargets(scenario: Scenario, state: GameState, player: PlayerId) {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        u.status === 'destroyed' &&
        !u.replaced &&
        isArmyUnit(scenario, u) &&
        hasKeyword(scenario, u, 'ARCANITE') &&
        !hasKeyword(scenario, u, 'WARFLOCK'),
    );
}

/** The friendly Argent Shards visible to `bearer`. */
export const visibleShards = (scenario: Scenario, state: GameState, bearer: UnitState) =>
  shardsOf(state, bearer.owner).filter((sh) => isUnitVisible(scenario, state, bearer, sh));

function summonerOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit.owner, decision, 'movement')) return [];
  if (!carries(scenario, unit, SILVER_SUMMONER_ID)) return [];
  if (commandBlocker(scenario, state, unit.owner, 'silverSummoner', unit)) return [];
  const targets = summonerTargets(scenario, state, unit.owner);
  if (targets.length === 0 || visibleShards(scenario, state, unit).length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: SILVER_SUMMONER_ID,
      name: 'Silver Summoner (1 CP)',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

export function useSilverSummoner(ctx: Ctx, bearerId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const bearer = s.units[bearerId];
  const decision: Decision = { kind: 'main', player: s.active, phase: s.phase };
  const option = bearer ? summonerOption(scenario, s, bearer, decision)[0] : undefined;
  if (!bearer || option?.t !== 'ability' || !targetId || !option.targets.includes(targetId)) {
    illegal('Silver Summoner: pick a destroyed friendly non-Warflock Arcanite unit.');
  }
  const target = s.units[targetId]!;
  const shards = visibleShards(scenario, s, bearer);
  // Recorded before the snapshot, so that a set-up passed (and undone) still finds it.
  stateOf(s, bearer.owner).summoned = { unit: target.id, bearer: bearer.id };
  const undo = {
    unit: JSON.parse(JSON.stringify(target)) as UnitState,
    player: JSON.parse(JSON.stringify(s.players[bearer.owner])) as PlayerState,
  };
  if (!useCommandOn(ctx, 'silverSummoner', bearer)) {
    delete stateOf(s, bearer.owner).summoned;
    return;
  }
  const keep = Math.ceil(target.models.length / 2);
  target.models.forEach((m, i) => {
    m.alive = i < keep;
  });
  target.damage = 0;
  target.maxModels = keep;
  // Core 24.2: a replacement unit cannot be replaced again.
  target.replaced = true;
  // Start the set-up beside the first Shard.
  const at = shards[0]!.models[0]!;
  target.models.forEach((m) => Object.assign(m, { x: at.x, y: at.y }));
  note(
    ctx,
    `Silver Summoner: ${target.name} returns with ${plural(keep, 'model')} wholly within ${SUMMONER_RANGE}" of an Argent Shard.`,
  );
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_ENEMY_GAP,
    replacement: {
      undo,
      near: { units: shards.map((u) => u.id), range: SUMMONER_RANGE, wholly: true },
    },
  });
}

/** A replacement that was passed is undone with its cost: the bearer may command again. */
function settleSummoner(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const pending = readState(s, player).summoned;
  if (!pending || placing(s, pending.unit)) return;
  delete stateOf(s, player).summoned;
  if (s.units[pending.unit]?.status === 'battlefield') return;
  const bearer = s.units[pending.bearer];
  if (bearer) bearer.commandUsed = null;
}

// Grand Illusionist, Any Hero Phase: a unit set up this turn can move D3", not through or into the
// combat range of an enemy unit (I512).

registerAbility({
  id: GRAND_ILLUSIONIST_ID,
  name: 'Grand Illusionist',
  kind: 'activated',
  bsdata: true,
});

const canIllusionist = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  state.phase === 'hero' &&
  unit.status === 'battlefield' &&
  unit.setUpThisTurn === true &&
  carries(scenario, unit, GRAND_ILLUSIONIST_ID) &&
  !usedThisPhase(state, unit, GRAND_ILLUSIONIST_ID) &&
  !inCombat(scenario, state, unit);

function useIllusionist(ctx: Ctx, unitId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canIllusionist(scenario, s, unit)) illegal('Grand Illusionist cannot be used now.');
  markPhaseUsed(s, unit, GRAND_ILLUSIONIST_ID);
  const roll = rollD3(ctx, unit.owner, 'Grand Illusionist');
  note(ctx, `Grand Illusionist: ${unit.name} can move up to ${roll}".`);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: roll,
    dice: [roll],
    extraMove: true,
    neverInCombat: true,
  });
}

// Devolving Aura, Any Hero Phase: a visible enemy unit within 12"; a dice (+1 if damage points
// were allocated to it this phase), on a 3+ its control score is at most 1 until the start of
// your next turn (I513).

registerAbility({
  id: DEVOLVING_AURA_ID,
  name: 'Devolving Aura',
  kind: 'activated',
  bsdata: true,
  effectMaxControlScore: (eff, unit) => (unit.id === eff.targetUnit ? 1 : undefined),
});

export function devolvingTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (state.phase !== 'hero' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, DEVOLVING_AURA_ID) || usedThisPhase(state, unit, DEVOLVING_AURA_ID))
    return [];
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      isArmyUnit(scenario, e) &&
      unitsWithin(scenario, unit, e, DEVOLVING_RANGE) &&
      isUnitVisible(scenario, state, unit, e),
  );
}

function useDevolving(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target = unit
    ? devolvingTargets(scenario, s, unit).find((u) => u.id === targetId)
    : undefined;
  if (!unit || !target) illegal('Devolving Aura: pick a visible enemy unit within 12".');
  markPhaseUsed(s, unit, DEVOLVING_AURA_ID);
  const roll = rollD6(ctx);
  const damaged = (s.damagedInPhases?.[target.id] ?? []).includes(s.phase);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Devolving Aura', dice: [roll] });
  const total = roll + (damaged ? 1 : 0);
  if (total < DEVOLVING_ROLL) {
    note(ctx, `Devolving Aura: ${total}, no effect on ${target.name}.`);
    return;
  }
  addEffect(s, {
    id: DEVOLVING_AURA_ID,
    name: 'Devolving Aura',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  note(
    ctx,
    `Devolving Aura: ${target.name} has a maximum control score of 1 until the start of your next turn.`,
  );
}

// ─── DT5: artefacts of power ──────────────────────────────────────────────────────

/**
 * Tome of Scorched Insight, Reaction: you declared a non-Summon Spell for the bearer. Its casting
 * roll is 12, not modified, it cannot be unbound, and the bearer cannot use it again (I514).
 */
registerAbility({
  id: TOME_OF_SCORCHED_INSIGHT_ID,
  name: 'Tome of Scorched Insight',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (_scenario, state, holder, actor, abilityId) =>
      holder.id === actor.id &&
      !!abilityId &&
      getAbility(abilityId)?.kind === 'spell' &&
      !usedThisPhase(state, holder, TOME_OF_SCORCHED_INSIGHT_ID),
    fixedRoll: SCORCHED_VALUE,
    cannotBeUnbound: true,
    use: (ctx, holder, _actor, _amount, abilityId) => {
      markPhaseUsed(ctx.s, holder, TOME_OF_SCORCHED_INSIGHT_ID);
      // Barred once the spell has been cast (it is being declared now).
      if (abilityId) {
        const st = stateOf(ctx.s, holder.owner);
        st.scorched = [...(st.scorched ?? []), { unit: holder.id, spell: abilityId }];
      }
      note(
        ctx,
        `Tome of Scorched Insight: ${holder.name}'s casting roll is ${SCORCHED_VALUE}, the spell cannot be unbound, and ${holder.name} cannot cast it again this battle.`,
      );
      return 0;
    },
  },
});

/** Tome of Scorched Insight: the spell is barred once its declaration is over. */
function settleScorched(ctx: Ctx, player: PlayerId): void {
  const pending = readState(ctx.s, player).scorched;
  if (!pending?.length || ctx.s.stack.some((f) => f.t === 'castReact')) return;
  delete stateOf(ctx.s, player).scorched;
  for (const { unit, spell } of pending) {
    const u = ctx.s.units[unit];
    if (u && !(u.barredSpells ?? []).includes(spell))
      u.barredSpells = [...(u.barredSpells ?? []), spell];
  }
}

/**
 * The Searing Eye, Reaction: you declared a Spell for a Disciples of Tzeentch unit wholly within
 * 12" of the bearer. 1 rage dice; then a dice: the same as a casting dice, a miscast; otherwise
 * it is added to the casting roll (I515).
 */
registerAbility({
  id: SEARING_EYE_ID,
  name: 'The Searing Eye',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, state, holder, actor) =>
      (state.players[holder.owner].rageDice ?? 0) > 0 &&
      isTzeentch(scenario, actor) &&
      !usedThisPhase(state, holder, SEARING_EYE_ID) &&
      (holder.id === actor.id || unitWhollyWithin(scenario, holder, actor, SEARING_RANGE)),
    use: (ctx, holder, actor) => {
      markPhaseUsed(ctx.s, holder, SEARING_EYE_ID);
      const me = ctx.s.players[holder.owner];
      me.rageDice = Math.max(0, (me.rageDice ?? 0) - 1);
      const them = ctx.s.players[opponent(holder.owner)];
      const raised = (them.furyLevel ?? 0) < (me.furyLevel ?? 0);
      if (raised) them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
      note(
        ctx,
        `The Searing Eye (${holder.name}): 1 rage dice spent for ${actor.name}'s spell` +
          (raised ? `; the opponent's fury level rises to ${them.furyLevel}.` : '.'),
      );
      return 0;
    },
    afterCastDice: (ctx, holder, _actor, dice) => {
      const roll = rollD6(ctx);
      ctx.events.push({ t: 'roll', player: holder.owner, label: 'The Searing Eye', dice: [roll] });
      if (roll === dice[0] || roll === dice[1]) {
        note(ctx, `The Searing Eye: ${roll} matches a casting dice; the spell is miscast.`);
        return { bonus: 0, miscast: true };
      }
      note(ctx, `The Searing Eye: +${roll} to the casting roll.`);
      return { bonus: roll, miscast: false };
    },
  },
});

registerAbility({
  id: FIVE_VERSES_ID,
  name: 'The Five Verses of Volarian',
  kind: 'passive',
  bsdata: true,
  // A Move characteristic of 14" (other modifiers still apply) and FLY.
  passiveGrants: (unit, scenario) => {
    const move = profileOf(scenario, unit).move;
    return { keywords: ['FLY'], ...(move > 0 ? { moveBonus: VOLARIAN_MOVE - move } : {}) };
  },
});

/**
 * Kairic Tome, Reaction: you declared a Spell for a Disciples of Tzeentch unit wholly within 6" of
 * the bearer. +1 or -1 to its casting roll; any number of times a phase, once per Spell (I516).
 */
registerAbility({
  id: KAIRIC_TOME_ID,
  name: 'Kairic Tome',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, _state, holder, actor) =>
      isTzeentch(scenario, actor) &&
      (holder.id === actor.id || unitWhollyWithin(scenario, holder, actor, KAIRIC_RANGE)),
    amounts: () => [1, -1],
    amountLabel: (n) => `Kairic Tome: ${n > 0 ? '+1 to' : '-1 from'} the casting roll`,
    use: (ctx, holder, actor, amount) => {
      const n = amount ?? 0;
      note(
        ctx,
        `Kairic Tome (${holder.name}): ${n > 0 ? '+1 to' : '-1 from'} ${actor.name}'s casting roll.`,
      );
      return n;
    },
  },
});

// Fate Slicer, End of Any Turn: 1 fate point if any models were slain by the bearer this turn.
// Used for you (I517).

registerAbility({ id: FATE_SLICER_ID, name: 'Fate Slicer', kind: 'activated', bsdata: true });

/**
 * Records which Fate Slicer bearers slew models this turn: damage from their attacks (the damage
 * source names the attacker, and its attacks this turn name the target) or from their spells.
 */
function recordSlain(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!armyCarries(scenario, player, FATE_SLICER_ID)) return;
  const bearers = s.unitOrder
    .map((id) => s.units[id]!)
    .filter((u) => u.owner === player && carries(scenario, u, FATE_SLICER_ID));
  if (bearers.length === 0) return;
  const turn = turnSerial(s);
  let st = readState(s, player).slicer;
  if (st?.turn !== turn) st = { turn, hits: [], spells: [], slew: [] };
  const fresh = { ...st, hits: [...st.hits], spells: [...st.spells], slew: [...st.slew] };
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    for (const b of bearers) {
      if (ev.t === 'attacks' && ev.attacker === b.id) {
        const key = `${b.id}>${ev.target}`;
        if (!fresh.hits.includes(key)) fresh.hits.push(key);
      } else if (ev.t === 'cast' && ev.unit === b.id && ev.success) {
        const key = `${b.id}~${ev.ability}`;
        if (!fresh.spells.includes(key)) fresh.spells.push(key);
      } else if (ev.t === 'damage' && ev.slain > 0 && !fresh.slew.includes(b.id)) {
        const byAttack =
          (ev.source === `${b.name} (fight)` || ev.source === `${b.name} (shoot)`) &&
          fresh.hits.includes(`${b.id}>${ev.unit}`);
        const bySpell = fresh.spells.includes(`${b.id}~${ev.source}`);
        if (byAttack || bySpell) fresh.slew.push(b.id);
      }
    }
  }
  stateOf(s, player).slicer = fresh;
}

/** Fate Slicer: each bearer on the battlefield that slew models this turn gains 1 fate point. */
function useFateSlicer(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  recordSlain(ctx, player);
  const st = readState(s, player).slicer;
  if (!st || st.turn !== turnSerial(s)) return;
  for (const u of carriersOf(scenario, s, player, FATE_SLICER_ID)) {
    if (st.slew.includes(u.id))
      gainFate(ctx, player, 1, `Fate Slicer: ${u.name} slew models this turn`);
  }
}

registerAbility({
  id: CLOAKED_IN_WYRDFLAME_ID,
  name: 'Cloaked in Wyrdflame',
  kind: 'passive',
  bsdata: true,
  defenceModifiers: (self, sit) =>
    sit.target.id === self.id ? [{ stat: 'wound', value: -1, source: 'Cloaked in Wyrdflame' }] : [],
});

// ─── DT5: Visions of Fate ─────────────────────────────────────────────────────────

// Vision of Defiant Supremacy, Once Per Battle, Any Hero Phase: Strike-first for the rest of the
// turn, if you won the priority roll this round and gave your opponent the first turn, or your
// opponent seized the initiative this round (I518).

registerAbility({
  id: DEFIANT_SUPREMACY_ID,
  name: 'Vision of Defiant Supremacy',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: ['STRIKE-FIRST'] } : {}),
});

/** Whether `player` let the opponent go first this round, or the opponent seized the initiative. */
export function defiantRound(state: GameState, player: PlayerId): boolean {
  const enemy = opponent(player);
  if (state.seizedThisRound === enemy) return true;
  const prio = readState(state, player).priority;
  return prio?.round === state.round && prio.winner === player && state.firstPlayer === enemy;
}

const canDefiant = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  state.phase === 'hero' &&
  unit.status === 'battlefield' &&
  carries(scenario, unit, DEFIANT_SUPREMACY_ID) &&
  !usedThisBattle(state, unit, DEFIANT_SUPREMACY_ID) &&
  defiantRound(state, unit.owner);

function useDefiant(ctx: Ctx, unitId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canDefiant(scenario, s, unit)) {
    illegal('Vision of Defiant Supremacy cannot be used now.');
  }
  markBattleUsed(s, unit, DEFIANT_SUPREMACY_ID);
  addEffect(s, {
    id: DEFIANT_SUPREMACY_ID,
    name: 'Vision of Defiant Supremacy',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Vision of Defiant Supremacy: ${unit.name} has Strike-first for the rest of the turn.`);
}

/** The priority roll's winner of this round, for Vision of Defiant Supremacy. */
function notePriority(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t === 'priority')
      stateOf(ctx.s, player).priority = { round: ctx.s.round, winner: e.winner };
  }
}

// Vision of Destined Conquest, Once Per Battle, Start of Your Turn: while the bearer contests an
// objective you control wholly outside friendly territory, fate points for your command points.
// Used for you when it applies (I519).

registerAbility({
  id: DESTINED_CONQUEST_ID,
  name: 'Vision of Destined Conquest',
  kind: 'activated',
  bsdata: true,
});

/** Whether `unit` contests an objective `player` controls that is wholly outside friendly territory. */
export function conquestHolds(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  return unit.models.some((m, i) => {
    if (!m.alive) return false;
    const o = contestedObjective(scenario, unit, i, state);
    return (
      !!o &&
      state.objectives.find((x) => x.id === o.id)?.controller === unit.owner &&
      objectiveWhollyOutsideFriendlyTerritory(scenario, unit.owner, o)
    );
  });
}

function useConquest(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.active !== player) return;
  const cp = s.players[player].cp;
  if (cp <= 0 || fatePoints(s, player) >= MAX_FATE) return;
  for (const u of carriersOf(scenario, s, player, DESTINED_CONQUEST_ID)) {
    if (usedThisBattle(s, u, DESTINED_CONQUEST_ID) || !conquestHolds(scenario, s, u)) continue;
    markBattleUsed(s, u, DESTINED_CONQUEST_ID);
    if (underdog(s) === player) {
      gainFate(
        ctx,
        player,
        cp,
        `Vision of Destined Conquest: the underdog's ${plural(cp, 'command point')}`,
      );
      return;
    }
    const dice = d6s(ctx, cp);
    ctx.events.push({ t: 'roll', player, label: 'Vision of Destined Conquest', dice });
    const n = dice.filter((d) => d >= CONQUEST_ROLL).length;
    if (n > 0) gainFate(ctx, player, n, `Vision of Destined Conquest: ${n} of ${cp} dice`);
    else note(ctx, 'Vision of Destined Conquest: no fate points.');
    return;
  }
}

// Vision of Arcane Sacrifice, Passive: units within 6" of the bearer (both armies) have +1 to
// unbinding rolls and miscast on an unmodified casting roll of 4 or less; the first time the
// bearer is destroyed, D6 fate points (I520).

registerAbility({
  id: ARCANE_SACRIFICE_ID,
  name: 'Vision of Arcane Sacrifice',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    source.status === 'battlefield' &&
    unit.status === 'battlefield' &&
    unitsWithin(scenario, source, unit, SACRIFICE_RANGE)
      ? { unbindBonus: 1, miscastUpTo: SACRIFICE_MISCAST }
      : {},
});

function arcaneSacrifice(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (!armyCarries(scenario, player, ARCANE_SACRIFICE_ID)) return;
  for (const e of [...ctx.events]) {
    if (e.t !== 'damage' || !e.destroyed) continue;
    const u = s.units[e.unit];
    if (!u || u.owner !== player || !carries(scenario, u, ARCANE_SACRIFICE_ID)) continue;
    const st = stateOf(s, player);
    if ((st.sacrificed ?? []).includes(u.id)) continue;
    st.sacrificed = [...(st.sacrificed ?? []), u.id];
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: 'Vision of Arcane Sacrifice', dice: [roll] });
    gainFate(ctx, player, roll, `Vision of Arcane Sacrifice: ${u.name} was destroyed`);
  }
}

// ─── DT5: hero-phase options ──────────────────────────────────────────────────────

function heroOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit.owner, decision, 'hero')) return [];
  const out: UnitOption[] = [];
  if (canIllusionist(scenario, state, unit)) {
    out.push({
      t: 'ability',
      abilityId: GRAND_ILLUSIONIST_ID,
      name: 'Grand Illusionist',
      kind: 'activated',
      targets: [],
    });
  }
  const devolving = devolvingTargets(scenario, state, unit);
  if (devolving.length > 0) {
    out.push({
      t: 'ability',
      abilityId: DEVOLVING_AURA_ID,
      name: 'Devolving Aura',
      kind: 'activated',
      targets: devolving.map((u) => u.id),
    });
  }
  if (canDefiant(scenario, state, unit)) {
    out.push({
      t: 'ability',
      abilityId: DEFIANT_SUPREMACY_ID,
      name: 'Vision of Defiant Supremacy',
      kind: 'activated',
      targets: [],
    });
  }
  return out;
}

/** The DT5 "Any Hero Phase" abilities in the opponent's hero phase, once they have finished it. */
function heroReactions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player || state.phase !== 'hero') return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    if (canIllusionist(scenario, state, u)) {
      out.push({
        ability: 'pack',
        abilityId: GRAND_ILLUSIONIST_ID,
        name: 'Grand Illusionist',
        unit: u.id,
        cost: 0,
      });
    }
    const devolving = devolvingTargets(scenario, state, u);
    if (devolving.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: DEVOLVING_AURA_ID,
        name: 'Devolving Aura',
        unit: u.id,
        cost: 0,
        targets: devolving.map((t) => t.id),
      });
    }
    if (canDefiant(scenario, state, u)) {
      out.push({
        ability: 'pack',
        abilityId: DEFIANT_SUPREMACY_ID,
        name: 'Vision of Defiant Supremacy',
        unit: u.id,
        cost: 0,
      });
    }
  }
  return out;
}

// ─── DT6: the warscrolls of the built-in list ─────────────────────────────────────

export const BATTLE_DAMAGED_ID = 'b434-af4d-9572-8e93';
export const SUMMON_DAEMONS_ID = '54ed-e5a1-df72-8177';
export const TEMPORAL_MANIPULATION_ID = '2591-cb94-c62f-6a73';
export const LOCUS_OF_IMPOSSIBILITY_ID = '767a-ee51-b8df-8906';
export const A_TWISTED_FATE_ID = 'e95-6d4d-5ba6-1831';
export const WAVES_OF_MUTATION_ID = 'ffd1-2932-cb8-835e';
export const BOUND_RETINUE_ID = '51fa-9ee8-93ef-b276';
export const LONG_IN_THE_PLANNING_ID = '16ec-7820-d137-e504';
export const ELDRITCH_RAIDERS_ID = '21ba-e079-b3c5-ca5a';
export const ARMOUR_BANE_CURSE_ID = '6773-1db-97-9e66';
export const WITH_SPELL_AND_SWORD_ID = 'e140-c6f7-53fd-280e';
export const DRIVEN_BY_DESTINY_ID = '4789-4b73-3cfb-5eca';
export const FUEL_FOR_THE_FLAMES_ID = '3950-53af-2a88-b1a5';
export const SPREAD_THE_INFERNO_ID = '179f-c740-2a6a-44fb';
export const FIERY_DEATH_ID = '905d-414-b123-f570';
export const IMPERILLING_SLASHES_ID = 'f1f1-2fc8-fbe1-71c3';
/** Beast (Chaos Spawn, Screamers): written for Ogor Mawtribes, keyed by id. */
export { BEAST_ID };

/** Battle Damaged: "While this unit has 10 or more damage points". */
export const BATTLE_DAMAGED_AT = 10;
/** Summon Daemons of Tzeentch: "wholly within 12\" of this unit". */
export const SUMMON_DAEMONS_RANGE = 12;
/** Temporal Manipulation: "wholly within 18\" of this unit". */
export const TEMPORAL_RANGE = 18;
/** Locus of Impossibility: "wholly within 12\" of this unit". */
export const LOCUS_RANGE = 12;
/** Bound Retinue: "wholly within 6\" of this unit". */
export const RETINUE_RANGE = 6;
/** Long in the Planning: 2 fate points, a target wholly within 12", a charge ending within 3". */
export const PLANNING_COST = 2;
export const PLANNING_RANGE = 12;
export const PLANNING_CHARGE_RANGE = 3;
/** Armour-bane Curse: "within 12\" of this unit". */
export const ARMOUR_BANE_RANGE = 12;
/** Driven by Destiny: "more than 6\" from all enemy units". */
export const DESTINY_ENEMY_GAP = 6;
/** Fuel for the Flames: "wholly within 12\" of this unit". */
export const FUEL_RANGE = 12;
/** Spread the Inferno: "wholly within 12\" of this unit". */
export const INFERNO_RANGE = 12;
/** Fiery Death From Above: "within 1\" of it". */
export const FIERY_RANGE = 1;

const RETINUE_KEY = 'bound-retinue';
const PLANNING_KEY = 'long-in-the-planning';
const FIERY_KEY = 'fiery-death-from-above';
const FIERY_RETREAT_ID = `${FIERY_DEATH_ID}:retreat`;
const WITH_SPELL_AND_SWORD = 'With Spell and Sword';

/** Whether `unit`'s own warscroll has the ability `id` (a cheap check, no enhancements). */
export const onWarscroll = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  profileOf(scenario, unit).abilities.some((a) => a.id === id);

/** `target` is `unit` itself, or visible to it. */
export const seenBy = (scenario: Scenario, state: GameState, unit: UnitState, target: UnitState) =>
  target.id === unit.id || isUnitVisible(scenario, state, unit, target);

// Battle Damaged (Lord of Change), Passive: -1 to its power level at 10 or more damage points.

registerAbility({
  id: BATTLE_DAMAGED_ID,
  name: 'Battle Damaged',
  kind: 'passive',
  bsdata: true,
  powerLevelPenalty: (unit) => (unit.damage >= BATTLE_DAMAGED_AT ? 1 : 0),
});

// Summon Daemons of Tzeentch (Lord of Change), a command (1 CP), Once Per Turn (Army), Your
// Movement Phase: a destroyed friendly non-Hero non-Unique Disciples of Tzeentch Daemon unit comes
// back with half its models, wholly within 12" of the Lord and more than 9" from all enemy units
// (I521).

registerAbility({
  id: SUMMON_DAEMONS_ID,
  name: 'Summon Daemons of Tzeentch',
  kind: 'command',
  bsdata: true,
});

/** Summon Daemons of Tzeentch's targets (I521). */
export function summonDaemonsTargets(scenario: Scenario, state: GameState, player: PlayerId) {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        u.status === 'destroyed' &&
        !u.replaced &&
        isArmyUnit(scenario, u) &&
        isTzeentch(scenario, u) &&
        hasKeyword(scenario, u, 'DAEMON') &&
        !hasKeyword(scenario, u, 'HERO') &&
        !hasKeyword(scenario, u, 'UNIQUE'),
    );
}

function summonDaemonsOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit.owner, decision, 'movement')) return [];
  if (!carries(scenario, unit, SUMMON_DAEMONS_ID)) return [];
  if (armyUsed(state, unit.owner, SUMMON_DAEMONS_ID)) return [];
  if (commandBlocker(scenario, state, unit.owner, 'summonDaemonsOfTzeentch', unit)) return [];
  const targets = summonDaemonsTargets(scenario, state, unit.owner);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: SUMMON_DAEMONS_ID,
      name: 'Summon Daemons of Tzeentch (1 CP)',
      kind: 'activated',
      targets: targets.map((u) => u.id),
    },
  ];
}

function useSummonDaemons(ctx: Ctx, lordId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const lord = s.units[lordId];
  const decision: Decision = { kind: 'main', player: s.active, phase: s.phase };
  const option = lord ? summonDaemonsOption(scenario, s, lord, decision)[0] : undefined;
  if (!lord || option?.t !== 'ability' || !targetId || !option.targets.includes(targetId)) {
    illegal('Summon Daemons of Tzeentch: pick a destroyed friendly non-Hero Daemon unit.');
  }
  const target = s.units[targetId]!;
  // Recorded before the snapshot, so that a set-up passed (and undone) still finds it.
  stateOf(s, lord.owner).daemons = { unit: target.id, lord: lord.id };
  const undo = {
    unit: JSON.parse(JSON.stringify(target)) as UnitState,
    player: JSON.parse(JSON.stringify(s.players[lord.owner])) as PlayerState,
  };
  if (!useCommandOn(ctx, 'summonDaemonsOfTzeentch', lord)) {
    delete stateOf(s, lord.owner).daemons;
    return;
  }
  markArmyUsed(s, lord.owner, SUMMON_DAEMONS_ID);
  // Immolation: the Brimstone Horrors do not count, and none are set up.
  dropAddedModels(target);
  const keep = Math.ceil(target.models.length / 2);
  target.models.forEach((m, i) => {
    m.alive = i < keep;
  });
  target.damage = 0;
  target.maxModels = keep;
  // Core 24.2: a replacement unit cannot be replaced again.
  target.replaced = true;
  const at = lord.models.find((m) => m.alive) ?? lord.models[0]!;
  target.models.forEach((m) => Object.assign(m, { x: at.x, y: at.y }));
  note(
    ctx,
    `Summon Daemons of Tzeentch: ${target.name} returns with ${plural(keep, 'model')} wholly within ${SUMMON_DAEMONS_RANGE}" of ${lord.name}.`,
  );
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_ENEMY_GAP,
    replacement: {
      undo,
      near: { units: [lord.id], range: SUMMON_DAEMONS_RANGE, wholly: true },
    },
  });
}

/** A replacement that was passed is undone with its cost (and its use): the Lord may command again. */
function settleDaemons(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const pending = readState(s, player).daemons;
  if (!pending || placing(s, pending.unit)) return;
  delete stateOf(s, player).daemons;
  if (s.units[pending.unit]?.status === 'battlefield') return;
  const lord = s.units[pending.lord];
  if (lord) lord.commandUsed = null;
}

// Temporal Manipulation (Lord of Change), Spell (6), Your Hero Phase: another visible friendly
// Disciples of Tzeentch unit not set up this turn, wholly within 18", makes a Normal Move that
// must end closer to the Lord (I522).

registerAbility({
  id: TEMPORAL_MANIPULATION_ID,
  name: 'Temporal Manipulation',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  target: {
    side: 'friendly',
    range: TEMPORAL_RANGE,
    whollyWithin: true,
    keywords: [DOT],
    filter: (scenario, state, source, t) =>
      t.id !== source.id &&
      !t.setUpThisTurn &&
      isArmyUnit(scenario, t) &&
      moveOf(scenario, state, t) > 0 &&
      !inCombat(scenario, state, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (target) temporalManipulation(ctx, unit, target);
  },
});

export function temporalManipulation(ctx: Ctx, caster: UnitState, target: UnitState): void {
  const { scenario, s } = ctx;
  if (target.status !== 'battlefield' || caster.status !== 'battlefield') return;
  if (inCombat(scenario, s, target)) {
    note(ctx, `Temporal Manipulation: ${target.name} is in combat and cannot make a Normal Move.`);
    return;
  }
  const gap = unitDistance(scenario, caster, target);
  const move = moveOf(scenario, s, target);
  note(
    ctx,
    `Temporal Manipulation: ${target.name} can make a Normal Move of up to ${move}", ending closer to ${caster.name}.`,
  );
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'normal',
    allowance: move,
    dice: [],
    extraMove: true,
    noFurtherFrom: { unit: caster.id, gap, closer: true },
  });
}

// Locus of Impossibility (Lord of Change), Passive: +1 to its casting rolls; -1 to hit rolls for
// attacks that target friendly Disciples of Tzeentch Daemon units wholly within 12" of it.

registerAbility({
  id: LOCUS_OF_IMPOSSIBILITY_ID,
  name: 'Locus of Impossibility',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ castingRollBonus: 1 }),
  auraDefenceModifiers: (source, sit, scenario) =>
    sit.target.owner === source.owner &&
    isTzeentch(scenario, sit.target) &&
    hasKeyword(scenario, sit.target, 'DAEMON') &&
    unitWhollyWithin(scenario, source, sit.target, LOCUS_RANGE)
      ? [{ stat: 'hit', value: -1, source: 'Locus of Impossibility' }]
      : [],
});

// A Twisted Fate (Chaos Spawn), Deployment Phase: deployed in reserve masked by illusion. A Spawn
// still on the battlefield when the armies are set up is masked then (I523).

registerAbility({ id: A_TWISTED_FATE_ID, name: 'A Twisted Fate', kind: 'activated', bsdata: true });

registerReserveDeploy(A_TWISTED_FATE_ID, {
  label: 'A Twisted Fate: set up in reserve masked by illusion',
  note: '{unit} is set up in reserve masked by illusion (A Twisted Fate).',
  after: (ctx, unit) => mask(ctx, unit),
});

/** "This unit must be deployed using this ability": a Spawn on the battlefield is masked (I523). */
function twistedFate(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const u of unitsOf(s, player)) {
    if (!onWarscroll(scenario, u, A_TWISTED_FATE_ID)) continue;
    mask(ctx, u);
    note(ctx, `A Twisted Fate: ${u.name} is set up in reserve masked by illusion.`);
  }
}

// Waves of Mutation (Chaos Spawn), Passive: each time it is destroyed, a replacement unit is set up
// in reserve masked by illusion, any number of times (I524).

registerAbility({
  id: WAVES_OF_MUTATION_ID,
  name: 'Waves of Mutation',
  kind: 'passive',
  bsdata: true,
});

function wavesOfMutation(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const e of [...ctx.events]) {
    if (e.t !== 'damage' || !e.destroyed) continue;
    const u = s.units[e.unit];
    if (!u || u.owner !== player || u.status !== 'destroyed') continue;
    if (!onWarscroll(scenario, u, WAVES_OF_MUTATION_ID)) continue;
    // Masked units destroyed at the end of the fifth round: the battle is over (I524).
    if (e.source === 'Eldritch Illusions') continue;
    for (const m of u.models) m.alive = true;
    u.damage = 0;
    u.moved = null;
    u.charged = false;
    u.shot = false;
    u.fought = false;
    u.chargeDeclared = false;
    u.commandUsed = null;
    u.abilitiesUsed = [];
    u.castsUsed = 0;
    u.setUpThisTurn = false;
    // The replacement is a new unit: nothing that was on the destroyed one stays on it.
    s.effects = (s.effects ?? []).filter((eff) => eff.targetUnit !== u.id);
    mask(ctx, u);
    note(
      ctx,
      `Waves of Mutation: a replacement ${u.name} is set up in reserve masked by illusion.`,
    );
  }
}

// Beast (Chaos Spawn, Screamers) and Spread the Inferno (Fateskimmer): effects laid on the units
// whose warscrolls have them, for the battle.

/** Lays the effects that carry the army's Beast and Spread the Inferno passives. */
function ensureWarscrollEffects(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const id of s.unitOrder) {
    const u = s.units[id]!;
    if (u.owner !== player || u.status === 'destroyed') continue;
    for (const [abilityId, name] of [
      [BEAST_ID, 'Beast'],
      [SPREAD_THE_INFERNO_ID, 'Spread the Inferno'],
      [FATES_CONVERGE_ID, 'Fates Converge'],
      [LORD_OF_FATE_ID, 'Lord of Fate'],
    ] as const) {
      if (!onWarscroll(scenario, u, abilityId)) continue;
      if (effectsOnUnit(s, u.id).some((e) => e.id === abilityId)) continue;
      addEffect(s, {
        id: abilityId,
        name,
        sourceUnit: u.id,
        targetUnit: u.id,
        owner: player,
        expires: 'battle',
      });
    }
  }
}

// Bound Retinue (Fatemaster), Once Per Turn (Army), Your Movement Phase: the masked Fatemaster is
// set up more than 9" from all enemy units, then up to 1 other masked unit wholly within 6" of it
// and more than 9" from all enemy units. Asked at the start of your movement phase (I525).

registerAbility({ id: BOUND_RETINUE_ID, name: 'Bound Retinue', kind: 'activated', bsdata: true });

function askRetinue(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'movement' || s.active !== player) return;
  if (armyUsed(s, player, BOUND_RETINUE_ID)) return;
  const masked = maskedUnits(s, player);
  const leaders = masked.filter((u) => carries(scenario, u, BOUND_RETINUE_ID));
  if (leaders.length === 0) return;
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player,
    key: RETINUE_KEY,
    title: 'Bound Retinue',
    prompt: `Set up a masked unit more than ${SET_UP_ENEMY_GAP}" from all enemy units, then up to 1 other masked unit wholly within ${RETINUE_RANGE}" of it and more than ${SET_UP_ENEMY_GAP}" from all enemy units, or neither.`,
    options: leaders.flatMap((f) => [
      { id: f.id, label: `${f.name} alone` },
      ...masked
        .filter((t) => t.id !== f.id)
        .map((t) => ({ id: `${f.id}>${t.id}`, label: `${f.name} with ${t.name}` })),
    ]),
    min: 0,
    max: 1,
    defaults: [],
  });
}

function useRetinue(ctx: Ctx, player: PlayerId, pick: string | undefined): void {
  const { scenario, s } = ctx;
  if (!pick) return;
  const [leaderId, targetId] = pick.split('>');
  const masked = maskedUnits(s, player);
  const leader = masked.find((u) => u.id === leaderId);
  const target = targetId ? masked.find((u) => u.id === targetId) : undefined;
  if (
    !leader ||
    !carries(scenario, leader, BOUND_RETINUE_ID) ||
    (targetId && (!target || target.id === leader.id))
  ) {
    illegal('Bound Retinue: pick a masked unit with the ability and up to 1 other masked unit.');
  }
  markArmyUsed(s, player, BOUND_RETINUE_ID);
  stateOf(s, player).retinue = target
    ? { leader: leader.id, target: target.id }
    : { leader: leader.id };
  if (target) {
    s.stack.push({
      t: 'place',
      unit: target.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: SET_UP_ENEMY_GAP,
      relocate: { kind: 'emerge', target: leader.id, reach: RETINUE_RANGE },
    });
  }
  s.stack.push({
    t: 'place',
    unit: leader.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_ENEMY_GAP,
    relocate: { kind: 'chameleon' },
  });
}

/** Once the units are set up (or not): no longer masked; nothing happens if the leader stays. */
function settleRetinue(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const pending = readState(s, player).retinue;
  if (!pending || placing(s, pending.leader)) return;
  const st = stateOf(s, player);
  const leader = s.units[pending.leader]!;
  if (leader.status !== 'battlefield') {
    delete st.retinue;
    s.stack = s.stack.filter((f) => !(f.t === 'place' && f.unit === pending.target));
    unmarkArmyUsed(s, player, BOUND_RETINUE_ID);
    note(ctx, `Bound Retinue: ${leader.name} stays masked by illusion.`);
    return;
  }
  if (pending.target && placing(s, pending.target)) return;
  delete st.retinue;
  const placed = [leader, ...(pending.target ? [s.units[pending.target]!] : [])].filter(
    (u) => u.status === 'battlefield',
  );
  st.masked = (st.masked ?? []).filter((id) => !placed.some((u) => u.id === id));
  note(ctx, `Bound Retinue: ${placed.map((u) => u.name).join(' and ')} set up on the battlefield.`);
}

// Long in the Planning (Fatemaster), fate (2), Once Per Turn (Army), Enemy Hero Phase: a visible
// friendly Arcanite unit wholly within 12"; the first time this turn an enemy unit ends a charge
// move within 3" of it, it can be set up in reserve masked by illusion (I526).

registerAbility({
  id: LONG_IN_THE_PLANNING_ID,
  name: 'Long in the Planning',
  kind: 'activated',
  bsdata: true,
});

export function planningTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  if (unit.status !== 'battlefield' || !carries(scenario, unit, LONG_IN_THE_PLANNING_ID)) return [];
  return unitsOf(state, unit.owner).filter(
    (t) =>
      isArmyUnit(scenario, t) &&
      hasKeyword(scenario, t, 'ARCANITE') &&
      seenBy(scenario, state, unit, t) &&
      unitWhollyWithin(scenario, unit, t, PLANNING_RANGE),
  );
}

function planningReactions(scenario: Scenario, state: GameState, player: PlayerId) {
  if (state.active === player || state.phase !== 'hero') return [];
  if (armyUsed(state, player, LONG_IN_THE_PLANNING_ID)) return [];
  if (fatePoints(state, player) < PLANNING_COST) return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    const targets = planningTargets(scenario, state, u);
    if (targets.length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: LONG_IN_THE_PLANNING_ID,
      name: `Long in the Planning (${PLANNING_COST} fate points)`,
      unit: u.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  return out;
}

function usePlanning(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target = targetId ? s.units[targetId] : undefined;
  if (
    !unit ||
    !target ||
    !planningReactions(scenario, s, unit.owner).some(
      (o) => o.unit === unit.id && o.targets?.includes(target.id),
    )
  ) {
    illegal('Long in the Planning: pick a friendly Arcanite unit wholly within 12".');
  }
  markArmyUsed(s, unit.owner, LONG_IN_THE_PLANNING_ID);
  spendFate(ctx, unit.owner, PLANNING_COST, 'Long in the Planning');
  owe(ctx, unit.owner, 'Long in the Planning');
  stateOf(s, unit.owner).planning = { turn: turnSerial(s), unit: target.id };
  note(
    ctx,
    `Long in the Planning: the first time an enemy unit ends a charge move within ${PLANNING_CHARGE_RANGE}" of ${target.name} this turn, it can be masked by illusion.`,
  );
}

/** The first enemy charge move ending within 3" of the target this turn: asked whether to mask it. */
function planningChoice(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const pending = readState(s, player).planning;
  if (!pending) return;
  const target = s.units[pending.unit];
  if (pending.turn !== turnSerial(s) || target?.status !== 'battlefield') {
    delete stateOf(s, player).planning;
    return;
  }
  const charger = ctx.events.find((e) => {
    if (e.t !== 'moved' || e.kind !== 'charge') return false;
    const u = s.units[e.unit];
    return (
      !!u &&
      u.owner !== player &&
      u.status === 'battlefield' &&
      unitsWithin(scenario, u, target, PLANNING_CHARGE_RANGE)
    );
  });
  if (!charger || charger.t !== 'moved') return;
  delete stateOf(s, player).planning;
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player,
    key: PLANNING_KEY,
    title: 'Long in the Planning',
    prompt: `${s.units[charger.unit]!.name} ended a charge move within ${PLANNING_CHARGE_RANGE}" of ${target.name}. Remove ${target.name} from the battlefield and set it up in reserve masked by illusion?`,
    options: [
      { id: 'mask', label: `Mask ${target.name}` },
      { id: 'stay', label: 'Stay' },
    ],
    min: 1,
    max: 1,
    defaults: ['mask'],
    data: { unit: target.id },
  });
}

function answerPlanning(ctx: Ctx, unitId: string, pick: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (pick !== 'mask' || unit?.status !== 'battlefield') return;
  mask(ctx, unit);
  note(ctx, `Long in the Planning: ${unit.name} is set up in reserve masked by illusion.`);
}

// Eldritch Raiders (Tzaangors), Passive: +1 to wound rolls while wholly within enemy territory.

registerAbility({
  id: ELDRITCH_RAIDERS_ID,
  name: 'Eldritch Raiders',
  kind: 'passive',
  bsdata: true,
  offenceModifiers: (self, _sit, scenario) =>
    unitWhollyWithinPolygons(scenario, self, enemyTerritories(scenario, self.owner))
      ? [{ stat: 'wound', value: 1, source: 'Eldritch Raiders' }]
      : [],
});

// Armour-bane Curse (Curseling), Spell (6), Your Hero Phase: -1 to save rolls for combat attacks
// that target a visible enemy unit within 12", until the start of your next turn.

registerAbility({
  id: ARMOUR_BANE_CURSE_ID,
  name: 'Armour-bane Curse',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  target: {
    side: 'enemy',
    range: ARMOUR_BANE_RANGE,
    filter: (scenario, _state, _source, t) => isArmyUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    addEffect(ctx.s, {
      id: ARMOUR_BANE_CURSE_ID,
      name: 'Armour-bane Curse',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
    });
    note(
      ctx,
      `Armour-bane Curse: -1 to save rolls for combat attacks that target ${target.name} until ${unit.name}'s next turn.`,
    );
  },
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.target.id === eff.targetUnit
      ? [{ stat: 'save', value: -1, source: 'Armour-bane Curse' }]
      : [],
});

// With Spell and Sword (Curseling), Once Per Turn (Army), Any Combat Phase: in combat, a
// non-Summon Spell as if it were your hero phase, as if Unlimited and as if the unit had cast no
// spells this turn. Offered in the start-of-combat window (I527).

registerAbility({
  id: WITH_SPELL_AND_SWORD_ID,
  name: WITH_SPELL_AND_SWORD,
  kind: 'activated',
  bsdata: true,
});

/** Whether `unit` has a spell it could cast now with With Spell and Sword. */
function spellSwordSpells(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  const view: GameState = {
    ...state,
    stack: [
      ...state.stack,
      { t: 'magicalIntervention', unit: unit.id, free: WITH_SPELL_AND_SWORD },
    ],
  };
  return magicOptionsForUnit(scenario, view, unit).some((o) => o.t === 'ability');
}

function spellSwordOptions(scenario: Scenario, state: GameState, player: PlayerId) {
  if (armyUsed(state, player, WITH_SPELL_AND_SWORD_ID)) return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    if (!carries(scenario, u, WITH_SPELL_AND_SWORD_ID)) continue;
    if (!inCombat(scenario, state, u) || !spellSwordSpells(scenario, state, u)) continue;
    out.push({
      ability: 'pack',
      abilityId: WITH_SPELL_AND_SWORD_ID,
      name: WITH_SPELL_AND_SWORD,
      unit: u.id,
      cost: 0,
    });
  }
  return out;
}

function useSpellSword(ctx: Ctx, unitId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !spellSwordOptions(scenario, s, unit.owner).some((o) => o.unit === unit.id)) {
    illegal('With Spell and Sword: pick a friendly unit with the ability in combat.');
  }
  markArmyUsed(s, unit.owner, WITH_SPELL_AND_SWORD_ID);
  note(ctx, `With Spell and Sword: ${unit.name} can cast a spell as if it were its hero phase.`);
  s.stack.push({ t: 'magicalIntervention', unit: unit.id, free: WITH_SPELL_AND_SWORD });
}

// Driven by Destiny (Kairic Acolytes), Once Per Turn (Army), Enemy Movement Phase: more than 6"
// from all enemy units, it moves up to X" (X: the fate points), never into combat (I528).

registerAbility({
  id: DRIVEN_BY_DESTINY_ID,
  name: 'Driven by Destiny',
  kind: 'activated',
  bsdata: true,
});

function destinyReactions(scenario: Scenario, state: GameState, player: PlayerId) {
  if (state.active === player || state.phase !== 'movement') return [];
  if (armyUsed(state, player, DRIVEN_BY_DESTINY_ID)) return [];
  const fate = fatePoints(state, player);
  if (fate < 1) return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    if (!carries(scenario, u, DRIVEN_BY_DESTINY_ID)) continue;
    if (enemiesWithin(scenario, state, u, DESTINY_ENEMY_GAP).length > 0) continue;
    out.push({
      ability: 'pack',
      abilityId: DRIVEN_BY_DESTINY_ID,
      name: `Driven by Destiny (${fate}")`,
      unit: u.id,
      cost: 0,
    });
  }
  return out;
}

function useDestiny(ctx: Ctx, unitId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !destinyReactions(scenario, s, unit.owner).some((o) => o.unit === unit.id)) {
    illegal('Driven by Destiny: pick a friendly unit more than 6" from all enemy units.');
  }
  const fate = fatePoints(s, unit.owner);
  markArmyUsed(s, unit.owner, DRIVEN_BY_DESTINY_ID);
  note(ctx, `Driven by Destiny: ${unit.name} can move up to ${fate}", not into combat.`);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: fate,
    dice: [],
    extraMove: true,
    neverInCombat: true,
  });
}

// Fuel for the Flames (Fateskimmer), Once Per Turn (Army), Any Hero Phase: a visible friendly
// Disciples of Tzeentch unit wholly within 12"; if it is destroyed this turn, 1 fate point (I529).

registerAbility({
  id: FUEL_FOR_THE_FLAMES_ID,
  name: 'Fuel for the Flames',
  kind: 'activated',
  bsdata: true,
});

export function fuelTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  if (state.phase !== 'hero' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, FUEL_FOR_THE_FLAMES_ID)) return [];
  if (armyUsed(state, unit.owner, FUEL_FOR_THE_FLAMES_ID)) return [];
  return unitsOf(state, unit.owner).filter(
    (t) =>
      isArmyUnit(scenario, t) &&
      isTzeentch(scenario, t) &&
      seenBy(scenario, state, unit, t) &&
      unitWhollyWithin(scenario, unit, t, FUEL_RANGE),
  );
}

function useFuel(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId ? fuelTargets(scenario, s, unit).find((t) => t.id === targetId) : undefined;
  if (!unit || !target) {
    illegal('Fuel for the Flames: pick a friendly Disciples of Tzeentch unit wholly within 12".');
  }
  markArmyUsed(s, unit.owner, FUEL_FOR_THE_FLAMES_ID);
  stateOf(s, unit.owner).fuel = { turn: turnSerial(s), unit: target.id };
  note(
    ctx,
    `Fuel for the Flames: if ${target.name} is destroyed this turn, you gain 1 fate point.`,
  );
}

/** 1 fate point when the target is destroyed in the turn it was picked; it lapses after that. */
function settleFuel(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const pending = readState(s, player).fuel;
  if (!pending) return;
  const now = turnSerial(s);
  let turn = now - ctx.events.filter((e) => e.t === 'turnStart').length;
  for (const e of ctx.events) {
    if (e.t === 'turnStart') turn++;
    else if (e.t === 'damage' && e.destroyed && e.unit === pending.unit && turn === pending.turn) {
      delete stateOf(s, player).fuel;
      gainFate(ctx, player, 1, `Fuel for the Flames: ${s.units[e.unit]!.name} was destroyed`);
      return;
    }
  }
  if (pending.turn < now) delete stateOf(s, player).fuel;
}

// Spread the Inferno (Fateskimmer), Passive: Companion weapons of friendly Disciples of Tzeentch
// units wholly within 12" have Crit (2 Hits) (I530).

registerAbility({
  id: SPREAD_THE_INFERNO_ID,
  name: 'Spread the Inferno',
  kind: 'passive',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon, scenario, state) => {
    if (!isCompanion(weapon) || weapon.abilities.some((a) => a.t === 'crit2Hits')) return weapon;
    const source = state.units[eff.sourceUnit];
    if (
      !source ||
      source.status !== 'battlefield' ||
      unit.owner !== eff.owner ||
      unit.status !== 'battlefield' ||
      !isTzeentch(scenario, unit) ||
      !unitWhollyWithin(scenario, source, unit, INFERNO_RANGE)
    ) {
      return weapon;
    }
    // A weapon with another Crit ability keeps it too; the better one is used (I300).
    return {
      ...weapon,
      abilities: [...weapon.abilities, { t: 'crit2Hits' }],
      abilityText: [...weapon.abilityText, 'Crit (2 Hits)'],
    };
  },
});

// Fiery Death From Above (Burning Chariot) and Imperilling Slashes (Screamers), Once Per Turn
// (Army), Any Charge Phase, if the unit charged this turn (I531, I532).

registerAbility({
  id: FIERY_DEATH_ID,
  name: 'Fiery Death From Above',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: FIERY_RETREAT_ID,
  name: 'Fiery Death From Above (Retreat)',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { noRetreatDamage: true } : {}),
});
registerAbility({
  id: IMPERILLING_SLASHES_ID,
  name: 'Imperilling Slashes',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.target.id === eff.targetUnit
      ? [{ stat: 'save', value: -1, source: 'Imperilling Slashes' }]
      : [],
});

/** The targets of a charged unit's "Any Charge Phase" ability `id` now, if it has it. */
export function chargeAbilityTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  id: typeof FIERY_DEATH_ID | typeof IMPERILLING_SLASHES_ID,
): UnitState[] {
  if (state.phase !== 'charge' || unit.status !== 'battlefield' || !unit.charged) return [];
  if (!carries(scenario, unit, id) || armyUsed(state, unit.owner, id)) return [];
  if (id === FIERY_DEATH_ID) {
    return enemiesWithin(scenario, state, unit, FIERY_RANGE).filter(
      (e) => isArmyUnit(scenario, e) && isUnitVisible(scenario, state, unit, e),
    );
  }
  return enemiesInCombat(scenario, state, unit).filter((e) => isArmyUnit(scenario, e));
}

const CHARGE_ABILITIES = [
  [FIERY_DEATH_ID, 'Fiery Death From Above'],
  [IMPERILLING_SLASHES_ID, 'Imperilling Slashes'],
] as const;

function useFiery(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId
      ? chargeAbilityTargets(scenario, s, unit, FIERY_DEATH_ID).find((t) => t.id === targetId)
      : undefined;
  if (!unit || !target) illegal('Fiery Death From Above: pick a visible enemy unit within 1".');
  markArmyUsed(s, unit.owner, FIERY_DEATH_ID);
  const roll = rollD3(ctx, unit.owner, 'Fiery Death From Above');
  if (roll === 1) {
    gainFate(ctx, unit.owner, 1, 'Fiery Death From Above rolled a 1');
    return;
  }
  // Asked once the mortal damage has been allocated (the question waits under it).
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player: unit.owner,
    key: FIERY_KEY,
    title: 'Fiery Death From Above',
    prompt: `${unit.name} can Retreat now, with no mortal damage.`,
    options: [{ id: 'retreat', label: 'Retreat' }],
    min: 0,
    max: 1,
    defaults: [],
    data: { unit: unit.id },
  });
  inflictMortalDamage(ctx, target, roll, 'Fiery Death From Above');
}

function answerFiery(ctx: Ctx, unitId: string, ids: string[]): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !ids.includes('retreat') || unit.status !== 'battlefield') return;
  if (!inCombat(scenario, s, unit)) {
    note(ctx, `Fiery Death From Above: ${unit.name} is no longer in combat and does not Retreat.`);
    return;
  }
  addEffect(s, {
    id: FIERY_RETREAT_ID,
    name: 'Fiery Death From Above (Retreat)',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
  });
  note(ctx, `Fiery Death From Above: ${unit.name} Retreats.`);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'retreat',
    allowance: moveOf(scenario, s, unit),
    dice: [],
  });
}

function useSlashes(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId
      ? chargeAbilityTargets(scenario, s, unit, IMPERILLING_SLASHES_ID).find(
          (t) => t.id === targetId,
        )
      : undefined;
  if (!unit || !target) illegal('Imperilling Slashes: pick an enemy unit in combat with it.');
  markArmyUsed(s, unit.owner, IMPERILLING_SLASHES_ID);
  addEffect(s, {
    id: IMPERILLING_SLASHES_ID,
    name: 'Imperilling Slashes',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Imperilling Slashes: -1 to save rolls for ${target.name} for the rest of the turn.`);
}

// ─── DT6: options and reactions ───────────────────────────────────────────────────

function dt6Options(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  const out: UnitOption[] = [...summonDaemonsOption(scenario, state, unit, decision)];
  if (ownMain(state, unit.owner, decision, 'hero')) {
    const fuel = fuelTargets(scenario, state, unit);
    if (fuel.length > 0) {
      out.push({
        t: 'ability',
        abilityId: FUEL_FOR_THE_FLAMES_ID,
        name: 'Fuel for the Flames',
        kind: 'activated',
        targets: fuel.map((t) => t.id),
      });
    }
  }
  if (ownMain(state, unit.owner, decision, 'charge')) {
    for (const [id, name] of CHARGE_ABILITIES) {
      const targets = chargeAbilityTargets(scenario, state, unit, id);
      if (targets.length > 0) {
        out.push({
          t: 'ability',
          abilityId: id,
          name,
          kind: 'activated',
          targets: targets.map((t) => t.id),
        });
      }
    }
  }
  return out;
}

/** DT6's "Any Hero Phase", "Enemy Hero Phase" and "Any Charge Phase" abilities in the enemy turn. */
function dt6Reactions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player) return [];
  const out: ReactionOption[] = [...planningReactions(scenario, state, player)];
  for (const u of unitsOf(state, player)) {
    const fuel = fuelTargets(scenario, state, u);
    if (fuel.length > 0) {
      out.push({
        ability: 'pack',
        abilityId: FUEL_FOR_THE_FLAMES_ID,
        name: 'Fuel for the Flames',
        unit: u.id,
        cost: 0,
        targets: fuel.map((t) => t.id),
      });
    }
    for (const [id, name] of CHARGE_ABILITIES) {
      const targets = chargeAbilityTargets(scenario, state, u, id);
      if (targets.length > 0) {
        out.push({
          ability: 'pack',
          abilityId: id,
          name,
          unit: u.id,
          cost: 0,
          targets: targets.map((t) => t.id),
        });
      }
    }
  }
  return out;
}

// ─── DT6b: the Arcanite heroes ────────────────────────────────────────────────────

export const SPELLMASTER_ID = '1a76-ffdf-fbdf-53e4';
export const SPELLMASTER_DISC_ID = 'ecf1-d6ea-5105-440e';
export const IMBUED_WITH_ARCANE_FIRE_ID = '3e6f-da68-d94c-4f51';
export const FATES_CONVERGE_ID = '4d85-25d8-a8b-e602';
export const SOULBOUND_SHIELD_ID = 'd869-3ff5-ffd9-4ae1';
export const LORD_OF_FATE_ID = 'f101-9721-3aa1-3d94';
export const AVIAN_SWIFTNESS_ID = '2dad-e15d-3623-46d4';
export const WIT_OF_BEASTS_ID = '6d13-419c-32d2-feb2';
export const ARCANE_ABSORPTION_ID = '67ad-473b-124f-bbaf';
export const THAUMATURGIC_HUNGER_ID = '265b-b879-3cf-7839';
export const SOUL_DEEP_DEVOTION_ID = 'cc34-50a3-2104-3991';
export const WRATH_OF_THE_THAUMATURGE_ID = '769c-6c6c-9529-6a43';

/** Spellmaster: "a Wizard within 30\" of this unit". */
export const SPELLMASTER_RANGE = 30;
/** Imbued with Arcane Fire: "wholly within 12\" of this unit". */
export const IMBUED_RANGE = 12;
/** Fates Converge: "while you have 6 or more fate points", "wholly within 12\"". */
export const FATES_CONVERGE_AT = 6;
export const FATES_CONVERGE_RANGE = 12;
/** Soulbound Shield: "On a 4+". */
export const SOULBOUND_ROLL = 4;
/** Lord of Fate: "wholly within 12\" of this unit". */
export const LORD_OF_FATE_RANGE = 12;
/** Avian Swiftness: "wholly within 12\"", "On a 3+". */
export const AVIAN_RANGE = 12;
export const AVIAN_ROLL = 3;
/** Wit of Beasts: "within 6\"". */
export const WIT_RANGE = 6;
/** Arcane Absorption: "Heal (7) this unit". */
export const ABSORPTION_HEAL = 7;
/** Thaumaturgic Hunger: "a unit within 30\" of this unit", "move 6\"". */
export const HUNGER_RANGE = 30;
export const HUNGER_MOVE = 6;
/** Soul-Deep Devotion: "Ward (4+)". */
export const DEVOTION_WARD = 4;
/** Wrath of the Thaumaturge: "within 1\" of the target". */
export const WRATH_RANGE = 1;

/** Spellmaster's use, shared by the Magister's and the Magister on Disc's (I533). */
const SPELLMASTER_KEY = 'spellmaster';
const SPELLMASTER_BONUS_ID = `${SPELLMASTER_ID}:bonus`;
const HUNGER_KEY = 'thaumaturgic-hunger';
const ARCANITE = 'ARCANITE';

const isArcanite = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, ARCANITE);

/** A unit of `owner`'s army on the battlefield, Arcanite, wholly within `range` of `source`. */
const arcaniteNear = (
  scenario: Scenario,
  source: UnitState,
  unit: UnitState,
  owner: PlayerId,
  range: number,
): boolean =>
  source.status === 'battlefield' &&
  unit.status === 'battlefield' &&
  unit.owner === owner &&
  isArcanite(scenario, unit) &&
  unitWhollyWithin(scenario, source, unit, range);

/**
 * The first effect `id` in play whose source passes `holds`: an aura that several units give does
 * not stack (I535).
 */
function firstSource(
  state: GameState,
  id: string,
  holds: (eff: ActiveEffect) => boolean,
): ActiveEffect | undefined {
  return (state.effects ?? []).find((e) => e.id === id && holds(e));
}

// Spellmaster (Magister, Magister on Disc), Once Per Turn (Army), Reaction: you declared a Spell
// for a Wizard within 30", it met its casting value and was not unbound. Asked once the opponent
// has passed its unbind; 2D6 that unbind the spell if more than the casting roll (the Magister's)
// or the casting value (the Disc's). An unbound spell earns a fate point as any other, and +1 to
// the Magister's casting rolls for the rest of the phase (I533).

for (const [id, against] of [
  [SPELLMASTER_ID, 'roll'],
  [SPELLMASTER_DISC_ID, 'value'],
] as const) {
  registerAbility({
    id,
    name: 'Spellmaster',
    kind: 'activated',
    bsdata: true,
    ownUnbind: {
      against,
      offer: (scenario, state, holder, caster) =>
        holder.status === 'battlefield' &&
        caster.status === 'battlefield' &&
        onWarscroll(scenario, holder, id) &&
        hasKeyword(scenario, caster, 'WIZARD') &&
        !armyUsed(state, holder.owner, SPELLMASTER_KEY) &&
        unitsWithin(scenario, holder, caster, SPELLMASTER_RANGE),
      after: (ctx, holder, unbound) => {
        markArmyUsed(ctx.s, holder.owner, SPELLMASTER_KEY);
        if (!unbound) {
          note(ctx, `Spellmaster: ${holder.name} fails to unbind the spell.`);
          return;
        }
        addEffect(ctx.s, {
          id: SPELLMASTER_BONUS_ID,
          name: 'Spellmaster',
          sourceUnit: holder.id,
          targetUnit: holder.id,
          owner: holder.owner,
          expires: 'phase',
        });
        note(ctx, `Spellmaster: +1 to casting rolls for ${holder.name} for the rest of the phase.`);
      },
    },
  });
}
registerAbility({
  id: SPELLMASTER_BONUS_ID,
  name: 'Spellmaster',
  kind: 'passive',
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { castingRollBonus: 1 } : {}),
});

// Imbued with Arcane Fire (Magister), a command (1), Once Per Turn (Army), Any Combat Phase: a
// visible friendly Arcanite unit wholly within 12" has Crit (Mortal) on its melee weapons until
// the start of your next turn. Offered in the start-of-combat window (I534).

registerAbility({
  id: IMBUED_WITH_ARCANE_FIRE_ID,
  name: 'Imbued with Arcane Fire',
  kind: 'command',
  bsdata: true,
  // A weapon with another Crit ability keeps it too; the better one is used (I300).
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit &&
    weapon.kind === 'melee' &&
    !weapon.abilities.some((a) => a.t === 'critMortal')
      ? {
          ...weapon,
          abilities: [...weapon.abilities, { t: 'critMortal' }],
          abilityText: [...weapon.abilityText, 'Crit (Mortal)'],
        }
      : weapon,
});

export function imbuedTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (unit.status !== 'battlefield' || !carries(scenario, unit, IMBUED_WITH_ARCANE_FIRE_ID)) {
    return [];
  }
  return unitsOf(state, unit.owner).filter(
    (t) =>
      isArmyUnit(scenario, t) &&
      arcaniteNear(scenario, unit, t, unit.owner, IMBUED_RANGE) &&
      seenBy(scenario, state, unit, t),
  );
}

function imbuedOptions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.phase !== 'combat' || armyUsed(state, player, IMBUED_WITH_ARCANE_FIRE_ID)) return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    const targets = imbuedTargets(scenario, state, u);
    if (targets.length === 0) continue;
    if (commandBlocker(scenario, state, player, 'imbuedWithArcaneFire', u)) continue;
    out.push({
      ability: 'pack',
      abilityId: IMBUED_WITH_ARCANE_FIRE_ID,
      name: 'Imbued with Arcane Fire (1 CP)',
      unit: u.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  return out;
}

function useImbued(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const option = unit
    ? imbuedOptions(scenario, s, unit.owner).find((o) => o.unit === unit.id)
    : undefined;
  if (!unit || !option || !targetId || !option.targets?.includes(targetId)) {
    illegal('Imbued with Arcane Fire: pick a visible friendly Arcanite unit wholly within 12".');
  }
  const target = s.units[targetId]!;
  markArmyUsed(s, unit.owner, IMBUED_WITH_ARCANE_FIRE_ID);
  if (!useCommandOn(ctx, 'imbuedWithArcaneFire', unit)) return;
  addEffect(s, {
    id: IMBUED_WITH_ARCANE_FIRE_ID,
    name: 'Imbued with Arcane Fire',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  note(
    ctx,
    `Imbued with Arcane Fire: ${target.name}'s melee weapons have Crit (Mortal) until the start of your next turn.`,
  );
}

// Fates Converge (Magister on Disc), Passive: with 6 or more fate points, +1 Attacks to the melee
// weapons (not Companion weapons, I9) of friendly Arcanite units wholly within 12". Lord of Fate
// (Fatemaster on Disc), Passive: +1 to wound rolls for attacks by friendly Arcanite units wholly
// within 12". Several such units do not add more (I535).

registerAbility({
  id: FATES_CONVERGE_ID,
  name: 'Fates Converge',
  kind: 'passive',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon, scenario, state) => {
    if (weapon.kind !== 'melee' || isCompanion(weapon)) return weapon;
    if (fatePoints(state, eff.owner) < FATES_CONVERGE_AT) return weapon;
    const near = (e: ActiveEffect): boolean => {
      const source = state.units[e.sourceUnit];
      return !!source && arcaniteNear(scenario, source, unit, e.owner, FATES_CONVERGE_RANGE);
    };
    if (firstSource(state, FATES_CONVERGE_ID, near)?.sourceUnit !== eff.sourceUnit) return weapon;
    return { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } };
  },
});

registerAbility({
  id: LORD_OF_FATE_ID,
  name: 'Lord of Fate',
  kind: 'passive',
  bsdata: true,
  effectModifiers: (eff, sit, scenario, state) => {
    const near = (e: ActiveEffect): boolean => {
      const source = state.units[e.sourceUnit];
      return !!source && arcaniteNear(scenario, source, sit.attacker, e.owner, LORD_OF_FATE_RANGE);
    };
    return firstSource(state, LORD_OF_FATE_ID, near)?.sourceUnit === eff.sourceUnit
      ? [{ stat: 'wound', value: 1, source: 'Lord of Fate' }]
      : [];
  },
});

// Soulbound Shield (Fatemaster on Disc), Reaction: opponent declared a Spell that picked it as a
// target: on a 4+, the spell has no effect on it. Always used (I536).

registerAbility({
  id: SOULBOUND_SHIELD_ID,
  name: 'Soulbound Shield',
  kind: 'activated',
  bsdata: true,
  shrugsOffAbility: (ctx, self, source, abilityId) => {
    if (source.owner === self.owner || getAbility(abilityId)?.kind !== 'spell') return false;
    if (!onWarscroll(ctx.scenario, self, SOULBOUND_SHIELD_ID)) return false;
    const die = rollD6(ctx);
    ctx.events.push({
      t: 'roll',
      player: self.owner,
      label: `Soulbound Shield (${SOULBOUND_ROLL}+)`,
      dice: [die],
    });
    if (die < SOULBOUND_ROLL) return false;
    note(ctx, `Soulbound Shield: the spell has no effect on ${self.name}.`);
    return true;
  },
});

// Avian Swiftness (Tzaangor Shaman), Your Hero Phase: a visible friendly Arcanite unit wholly
// within 12"; on a 3+ it can use Charge abilities this turn even if it used a Run ability (I537).

registerAbility({
  id: AVIAN_SWIFTNESS_ID,
  name: 'Avian Swiftness',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { runAndCharge: true } : {}),
});

export function avianTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (unit.status !== 'battlefield' || !carries(scenario, unit, AVIAN_SWIFTNESS_ID)) return [];
  if (usedThisPhase(state, unit, AVIAN_SWIFTNESS_ID)) return [];
  return unitsOf(state, unit.owner).filter(
    (t) =>
      isArmyUnit(scenario, t) &&
      arcaniteNear(scenario, unit, t, unit.owner, AVIAN_RANGE) &&
      seenBy(scenario, state, unit, t),
  );
}

function useAvian(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId && s.phase === 'hero' && s.active === unit.owner
      ? avianTargets(scenario, s, unit).find((t) => t.id === targetId)
      : undefined;
  if (!unit || !target) {
    illegal('Avian Swiftness: pick a visible friendly Arcanite unit wholly within 12".');
  }
  markPhaseUsed(s, unit, AVIAN_SWIFTNESS_ID);
  const roll = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Avian Swiftness (${AVIAN_ROLL}+)`,
    dice: [roll],
  });
  if (roll < AVIAN_ROLL) {
    note(ctx, `Avian Swiftness: ${roll}, no effect.`);
    return;
  }
  addEffect(s, {
    id: AVIAN_SWIFTNESS_ID,
    name: 'Avian Swiftness',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Avian Swiftness: ${target.name} can charge this turn even if it runs.`);
}

// Wit of Beasts (Tzaangor Shaman), Once Per Turn (Army), Any Combat Phase: a visible enemy Monster
// or Cavalry unit within 6" of the Shaman; its melee weapons have Companion for the rest of the
// turn. Offered in the start-of-combat window (I538).

registerAbility({
  id: WIT_OF_BEASTS_ID,
  name: 'Wit of Beasts',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee' && !isCompanion(weapon)
      ? {
          ...weapon,
          abilities: [...weapon.abilities, { t: 'companion' }],
          abilityText: [...weapon.abilityText, 'Companion'],
        }
      : weapon,
});

export function witTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, WIT_OF_BEASTS_ID) || armyUsed(state, unit.owner, WIT_OF_BEASTS_ID)) {
    return [];
  }
  return enemiesWithin(scenario, state, unit, WIT_RANGE).filter(
    (e) =>
      isArmyUnit(scenario, e) &&
      (hasKeyword(scenario, e, 'MONSTER') || hasKeyword(scenario, e, 'CAVALRY')) &&
      isUnitVisible(scenario, state, unit, e),
  );
}

function witOptions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    const targets = witTargets(scenario, state, u);
    if (targets.length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: WIT_OF_BEASTS_ID,
      name: 'Wit of Beasts',
      unit: u.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  return out;
}

function useWit(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId ? witTargets(scenario, s, unit).find((t) => t.id === targetId) : undefined;
  if (!unit || !target) {
    illegal('Wit of Beasts: pick a visible enemy Monster or Cavalry unit within 6".');
  }
  markArmyUsed(s, unit.owner, WIT_OF_BEASTS_ID);
  addEffect(s, {
    id: WIT_OF_BEASTS_ID,
    name: 'Wit of Beasts',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(
    ctx,
    `Wit of Beasts: ${target.name}'s melee weapons have Companion for the rest of the turn.`,
  );
}

// Arcane Absorption (Ogroid Thaumaturge), End of Any Turn: damage points allocated this turn by
// its attacks to an enemy Wizard or Priest that has been destroyed: Heal (7) and +1 to its power
// level for the rest of the battle, once for each such enemy unit (I539).

registerAbility({
  id: ARCANE_ABSORPTION_ID,
  name: 'Arcane Absorption',
  kind: 'activated',
  bsdata: true,
});

const isSpellcaster = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, 'WIZARD') || hasKeyword(scenario, unit, 'PRIEST');

/** This action's attacks by a Thaumaturge that put damage points on an enemy Wizard or Priest. */
function recordAbsorbed(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const turn = turnSerial(s);
  let st = readState(s, player).absorbed;
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t !== 'attacks' || ev.damage <= 0) continue;
    const attacker = s.units[ev.attacker];
    const target = s.units[ev.target];
    if (!attacker || attacker.owner !== player || !target || target.owner === player) continue;
    if (!onWarscroll(scenario, attacker, ARCANE_ABSORPTION_ID)) continue;
    if (!isSpellcaster(scenario, target)) continue;
    if (st?.turn !== turn) st = { turn, hits: [] };
    const key = `${attacker.id}>${target.id}`;
    if (!st.hits.includes(key)) st = { turn, hits: [...st.hits, key] };
    stateOf(s, player).absorbed = st;
  }
}

function arcaneAbsorption(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  recordAbsorbed(ctx, player);
  const st = readState(s, player).absorbed;
  if (!st) return;
  delete stateOf(s, player).absorbed;
  if (st.turn !== turnSerial(s)) return;
  for (const key of st.hits) {
    const [attackerId, targetId] = key.split('>') as [string, string];
    const unit = s.units[attackerId];
    const target = s.units[targetId];
    if (unit?.status !== 'battlefield' || target?.status !== 'destroyed') continue;
    healUnit(ctx, unit, ABSORPTION_HEAL, 'Arcane Absorption');
    unit.powerLevelBonus = (unit.powerLevelBonus ?? 0) + 1;
    note(
      ctx,
      `Arcane Absorption: ${unit.name} absorbs ${target.name}'s power (+1 to its power level for the rest of the battle).`,
    );
  }
}

// Thaumaturgic Hunger (Ogroid Thaumaturge), Reaction: opponent declared a Spell for a unit within
// 30". Asked once the casting roll is made (as Loathe the Arcane, I453): a 6" move that can go
// into combat, ending closer to the caster, and in combat if it began in combat (I540).

registerAbility({
  id: THAUMATURGIC_HUNGER_ID,
  name: 'Thaumaturgic Hunger',
  kind: 'activated',
  bsdata: true,
});

function askHunger(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const casts = ctx.events.filter(
    (e): e is Extract<GameEvent, { t: 'cast' }> =>
      e.t === 'cast' && s.units[e.unit]?.owner === opponent(player),
  );
  if (casts.length === 0) return;
  const caster = treatedAsCaster(s, s.units[casts[casts.length - 1]!.unit]!);
  if (caster.status !== 'battlefield') return;
  for (const unit of unitsOf(s, player)) {
    if (!onWarscroll(scenario, unit, THAUMATURGIC_HUNGER_ID)) continue;
    if (usedThisPhase(s, unit, THAUMATURGIC_HUNGER_ID)) continue;
    if (!unitsWithin(scenario, unit, caster, HUNGER_RANGE)) continue;
    pushPackChoice(ctx, {
      packId: TZEENTCH_PACK_ID,
      player,
      key: HUNGER_KEY,
      title: 'Thaumaturgic Hunger',
      prompt: `${caster.name} declared a spell: move ${unit.name} ${HUNGER_MOVE}", ending closer to it?`,
      options: [
        { id: 'move', label: 'Move' },
        { id: 'stay', label: 'Stay' },
      ],
      min: 1,
      max: 1,
      defaults: ['stay'],
      data: { unit: unit.id, caster: caster.id },
    });
  }
}

export function useHunger(ctx: Ctx, unitId: string, casterId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const caster = s.units[casterId];
  if (unit?.status !== 'battlefield' || caster?.status !== 'battlefield') return;
  if (usedThisPhase(s, unit, THAUMATURGIC_HUNGER_ID)) return;
  markPhaseUsed(s, unit, THAUMATURGIC_HUNGER_ID);
  const fighting = inCombat(scenario, s, unit);
  note(
    ctx,
    `Thaumaturgic Hunger: ${unit.name} moves up to ${HUNGER_MOVE}" towards ${caster.name}.`,
  );
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: HUNGER_MOVE,
    dice: [],
    extraMove: true,
    throughCombat: true,
    ...(fighting ? { endInCombat: true } : {}),
    noFurtherFrom: { unit: caster.id, gap: unitDistance(scenario, unit, caster), closer: true },
  });
}

// Soul-Deep Devotion (Ogroid Thaumaturge, Scourge of Aqshy), Passive: within the combat range of a
// friendly non-Hero Arcanite unit, Ward (4+); each successful ward roll puts 1 damage point (no
// ward rolls) on such a unit once the damage has been allocated, the one with the most health
// left (I541).

/** The friendly non-Hero Arcanite units whose combat range `unit` is within. */
export function devotionPartners(scenario: Scenario, state: GameState, unit: UnitState) {
  if (unit.status !== 'battlefield') return [];
  return unitsOf(state, unit.owner).filter(
    (u) =>
      u.id !== unit.id &&
      isArmyUnit(scenario, u) &&
      isArcanite(scenario, u) &&
      !hasKeyword(scenario, u, 'HERO') &&
      unitsWithin(scenario, u, unit, COMBAT_RANGE),
  );
}

registerAbility({
  id: SOUL_DEEP_DEVOTION_ID,
  name: 'Soul-Deep Devotion',
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit, scenario, state) =>
    devotionPartners(scenario, state, unit).length > 0 ? { ward: DEVOTION_WARD } : {},
  onWardsSaved: (ctx, unit, saved) => {
    if (!onWarscroll(ctx.scenario, unit, SOUL_DEEP_DEVOTION_ID)) return;
    if (devotionPartners(ctx.scenario, ctx.s, unit).length === 0) return;
    const st = stateOf(ctx.s, unit.owner);
    st.devotion = { ...st.devotion, [unit.id]: (st.devotion?.[unit.id] ?? 0) + saved };
  },
});

function settleDevotion(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const pending = readState(s, player).devotion;
  if (!pending) return;
  delete stateOf(s, player).devotion;
  for (const [id, points] of Object.entries(pending)) {
    const unit = s.units[id];
    if (!unit) continue;
    for (let i = 0; i < points; i++) {
      const partners = devotionPartners(scenario, s, unit);
      if (partners.length === 0) break;
      const pick = [...partners].sort(
        (a, b) => healthLeft(scenario, b) - healthLeft(scenario, a),
      )[0]!;
      note(ctx, `Soul-Deep Devotion: 1 damage point on ${pick.name}.`);
      inflictMortalDamage(ctx, pick, 1, 'Soul-Deep Devotion', { immediate: true, noWard: true });
    }
  }
}

// Wrath of the Thaumaturge (Ogroid Thaumaturge, Scourge of Aqshy), Once Per Turn (Army), Any
// Charge Phase, a Charge ability: not in combat, it is set up again within 1" of a friendly
// Arcanite unit in combat and in combat itself, and has charged (I542).

registerAbility({
  id: WRATH_OF_THE_THAUMATURGE_ID,
  name: 'Wrath of the Thaumaturge',
  kind: 'activated',
  bsdata: true,
});

export function wrathTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'charge' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, WRATH_OF_THE_THAUMATURGE_ID)) return [];
  if (armyUsed(state, unit.owner, WRATH_OF_THE_THAUMATURGE_ID)) return [];
  if (unit.chargeDeclared || unit.charged || inCombat(scenario, state, unit)) return [];
  const grants = unitGrants(scenario, state, unit);
  if (grants.cannotCharge) return [];
  if (unit.moved === 'run' && !grants.runAndCharge) return [];
  if (unit.moved === 'retreat' && !grants.retreatAndCharge) return [];
  return unitsOf(state, unit.owner).filter(
    (t) =>
      t.id !== unit.id &&
      isArmyUnit(scenario, t) &&
      isArcanite(scenario, t) &&
      inCombat(scenario, state, t),
  );
}

function useWrath(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId ? wrathTargets(scenario, s, unit).find((t) => t.id === targetId) : undefined;
  if (!unit || !target)
    illegal('Wrath of the Thaumaturge: pick a friendly Arcanite unit in combat.');
  markArmyUsed(s, unit.owner, WRATH_OF_THE_THAUMATURGE_ID);
  unit.chargeDeclared = true;
  note(ctx, `Wrath of the Thaumaturge: ${unit.name} is set up again by ${target.name}, in combat.`);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: 0,
    relocate: { kind: 'wrath', target: target.id, reach: WRATH_RANGE },
  });
}

// ─── DT6c: the Arcanite units ─────────────────────────────────────────────────────

export const ALL_TOO_PREDICTABLE_ID = '8da0-82ad-ff90-9756';
export const VICIOUS_PROTECTORS_ID = '6b25-8516-5c2f-bee0';
export const GUIDED_BY_THE_FUTURE_ID = 'daa8-a3b2-fe1a-c8b';
export const DESTINED_QUARRY_ID = 'bcc2-dfdb-3c7b-3c71';
export const SILVER_MONOLITHS_ID = '417c-a7e9-8173-8504';
export const IDOLARC_ID = '4012-a5a1-b555-1e4f';
export const CHOSEN_BY_THE_STONE_ID = 'a680-da5e-b884-307d';
export const BRIMSTONE_HORROR_ID = 'd5f8-8f27-c239-f421';

/** All Too Predictable's two effects (`abilityId#choice` in the start-of-combat window). */
export const PREDICTABLE_CRIT = 'crit';
export const PREDICTABLE_REND = 'rend';
const PREDICTABLE_WEAPON = 'Tzeentchian Spear and Vicious Beak';
/** Silver Monoliths: "wholly within 12\" of a friendly Argent Shard". */
export const MONOLITHS_RANGE = 12;
/** Chosen by the Stone: "within 18\" of this unit", "On a 3+". */
export const CHOSEN_RANGE = 18;
export const CHOSEN_ROLL = 3;
const BOLT_WEAPON = 'Mighty Sorcerous Bolt';

// All Too Predictable (Tzaangor Enlightened), Any Combat Phase: if it charged this turn, its
// Tzeentchian Spear and Vicious Beak has Crit (2 Hits) or +1 Rend for the rest of the turn.
// Offered in the start-of-combat window (I543).

registerAbility({
  id: ALL_TOO_PREDICTABLE_ID,
  name: 'All Too Predictable',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) => {
    if (unit.id !== eff.targetUnit || weapon.name !== PREDICTABLE_WEAPON) return weapon;
    if (eff.data?.choice === PREDICTABLE_REND) return { ...weapon, rend: weapon.rend + 1 };
    if (weapon.abilities.some((a) => a.t === 'crit2Hits')) return weapon;
    return {
      ...weapon,
      abilities: [...weapon.abilities, { t: 'crit2Hits' }],
      abilityText: [...weapon.abilityText, 'Crit (2 Hits)'],
    };
  },
});

const canPredictable = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  state.phase === 'combat' &&
  unit.status === 'battlefield' &&
  unit.charged &&
  carries(scenario, unit, ALL_TOO_PREDICTABLE_ID) &&
  !usedThisPhase(state, unit, ALL_TOO_PREDICTABLE_ID);

function predictableOptions(scenario: Scenario, state: GameState, player: PlayerId) {
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    if (!canPredictable(scenario, state, u)) continue;
    out.push(
      {
        ability: 'pack',
        abilityId: `${ALL_TOO_PREDICTABLE_ID}#${PREDICTABLE_CRIT}`,
        name: 'All Too Predictable: Crit (2 Hits)',
        unit: u.id,
        cost: 0,
      },
      {
        ability: 'pack',
        abilityId: `${ALL_TOO_PREDICTABLE_ID}#${PREDICTABLE_REND}`,
        name: 'All Too Predictable: +1 Rend',
        unit: u.id,
        cost: 0,
      },
    );
  }
  return out;
}

function usePredictable(ctx: Ctx, unitId: string, choice: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canPredictable(scenario, s, unit)) {
    illegal('All Too Predictable: pick a unit with the ability that charged this turn.');
  }
  if (choice !== PREDICTABLE_CRIT && choice !== PREDICTABLE_REND) {
    illegal('All Too Predictable: pick Crit (2 Hits) or +1 Rend.');
  }
  markPhaseUsed(s, unit, ALL_TOO_PREDICTABLE_ID);
  addEffect(s, {
    id: ALL_TOO_PREDICTABLE_ID,
    name: 'All Too Predictable',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
    data: { choice },
  });
  note(
    ctx,
    `All Too Predictable: ${unit.name}'s ${PREDICTABLE_WEAPON} has ${choice === PREDICTABLE_CRIT ? 'Crit (2 Hits)' : '+1 Rend'} for the rest of the turn.`,
  );
}

// Vicious Protectors (Tzaangor Enlightened on Foot), Passive: while a visible friendly Arcanite
// Hero is within its combat range, -1 to hit for combat attacks that target that Hero and +1 to
// hit for its own combat attacks (I544).

/** Whether a visible friendly Arcanite Hero is within `unit`'s combat range. */
const guardsHero = (scenario: Scenario, state: GameState, unit: UnitState, hero: UnitState) =>
  hero.id !== unit.id &&
  hero.owner === unit.owner &&
  hero.status === 'battlefield' &&
  hasKeyword(scenario, hero, 'HERO') &&
  isArcanite(scenario, hero) &&
  unitsWithin(scenario, unit, hero, COMBAT_RANGE) &&
  isUnitVisible(scenario, state, unit, hero);

registerAbility({
  id: VICIOUS_PROTECTORS_ID,
  name: 'Vicious Protectors',
  kind: 'passive',
  bsdata: true,
  offenceModifiers: (self, sit, scenario, state) =>
    sit.mode === 'fight' &&
    unitsOf(state, self.owner).some((h) => guardsHero(scenario, state, self, h))
      ? [{ stat: 'hit', value: 1, source: 'Vicious Protectors' }]
      : [],
  auraDefenceModifiers: (source, sit, scenario, state) =>
    sit.mode === 'fight' && guardsHero(scenario, state, source, sit.target)
      ? [{ stat: 'hit', value: -1, source: 'Vicious Protectors' }]
      : [],
});

// Guided by the Future (Tzaangor Skyfires), Passive: negative modifiers to hit and wound rolls are
// ignored for its shooting attacks (I545).

registerAbility({
  id: GUIDED_BY_THE_FUTURE_ID,
  name: 'Guided by the Future',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ ignoreNegativeShootingHitWound: true }),
});

// Destined Quarry (Tzaangor Skyfires), Your Shooting Phase: an enemy unit its attacks put damage
// points on this phase; +1 to hit for combat attacks by friendly Warflock units that target it for
// the rest of the turn (I546).

registerAbility({
  id: DESTINED_QUARRY_ID,
  name: 'Destined Quarry',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit, scenario) =>
    sit.mode === 'fight' &&
    sit.target.id === eff.targetUnit &&
    sit.attacker.owner === eff.owner &&
    hasKeyword(scenario, sit.attacker, 'WARFLOCK')
      ? [{ stat: 'hit', value: 1, source: 'Destined Quarry' }]
      : [],
});

const phaseSerial = (s: GameState): string => `${turnSerial(s)}:${s.phase}`;

/** This action's attacks by a unit with Destined Quarry that put damage points on an enemy. */
function recordQuarry(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'shooting' || s.active !== player) return;
  const key = phaseSerial(s);
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.damage <= 0) continue;
    const attacker = s.units[ev.attacker];
    if (attacker?.owner !== player || s.units[ev.target]?.owner === player) continue;
    if (!onWarscroll(scenario, attacker, DESTINED_QUARRY_ID)) continue;
    let st = readState(s, player).quarry;
    if (st?.key !== key) st = { key, hits: [] };
    const hit = `${attacker.id}>${ev.target}`;
    if (!st.hits.includes(hit)) stateOf(s, player).quarry = { key, hits: [...st.hits, hit] };
  }
}

export function quarryTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'shooting' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, DESTINED_QUARRY_ID)) return [];
  if (usedThisPhase(state, unit, DESTINED_QUARRY_ID)) return [];
  const st = readState(state, unit.owner).quarry;
  if (st?.key !== phaseSerial(state)) return [];
  return st.hits.flatMap((h) => {
    const [a, t] = h.split('>') as [string, string];
    const target = state.units[t];
    return a === unit.id && target?.status === 'battlefield' ? [target] : [];
  });
}

function useQuarry(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId && s.active === unit.owner
      ? quarryTargets(scenario, s, unit).find((t) => t.id === targetId)
      : undefined;
  if (!unit || !target) {
    illegal('Destined Quarry: pick an enemy unit its attacks damaged this phase.');
  }
  markPhaseUsed(s, unit, DESTINED_QUARRY_ID);
  addEffect(s, {
    id: DESTINED_QUARRY_ID,
    name: 'Destined Quarry',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(
    ctx,
    `Destined Quarry: +1 to hit for combat attacks by friendly Warflock units that target ${target.name} this turn.`,
  );
}

// Silver Monoliths (Jade Obelisk), Passive: -1 to Rend for attacks that target it while it is
// wholly within 12" of a friendly Argent Shard.

registerAbility({
  id: SILVER_MONOLITHS_ID,
  name: 'Silver Monoliths',
  kind: 'passive',
  bsdata: true,
  defenceModifiers: (self, sit, scenario, state) =>
    sit.target.id === self.id &&
    shardsOf(state, self.owner).some((shard) =>
      unitWhollyWithin(scenario, shard, self, MONOLITHS_RANGE),
    )
      ? [{ stat: 'rend', value: -1, source: 'Silver Monoliths' }]
      : [],
});

// Idolarc and Chosen by the Stone (Jade Obelisk): the Idolarc token stands next to its unit until
// Chosen by the Stone (Once Per Turn (Army), Your Shooting Phase; every Jade Obelisk is taken to
// carry Antithete Bows) places it next to a visible enemy unit within 18" on a 3+, the others'
// coming back to their units. While a friendly Idolarc is next to an enemy unit, its Move is cut
// by 1" for each fate point, to half its unmodified Move at most; two Idolarcs do not add (I547).

registerAbility({
  id: IDOLARC_ID,
  name: 'Idolarc',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario, state) => {
    if (unit.owner === source.owner || unit.status !== 'battlefield') return {};
    const marks = readState(state, source.owner).idolarcs ?? {};
    if (marks[source.id] !== unit.id) return {};
    const first = unitsOf(state, source.owner).find(
      (o) => marks[o.id] === unit.id && onWarscroll(scenario, o, IDOLARC_ID),
    );
    if (first?.id !== source.id) return {};
    const move = profileOf(scenario, unit).move;
    const cut = Math.min(fatePoints(state, source.owner), move / 2);
    return cut > 0 ? { moveBonus: -cut } : {};
  },
});
registerAbility({
  id: CHOSEN_BY_THE_STONE_ID,
  name: 'Chosen by the Stone',
  kind: 'activated',
  bsdata: true,
});

/** The enemy unit `obelisk`'s Idolarc stands next to, if it is not next to its own unit. */
export function idolarcAt(state: GameState, obelisk: UnitState): UnitState | undefined {
  const at = readState(state, obelisk.owner).idolarcs?.[obelisk.id];
  const target = at ? state.units[at] : undefined;
  return target?.status === 'battlefield' ? target : undefined;
}

export function chosenTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'shooting' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, CHOSEN_BY_THE_STONE_ID)) return [];
  if (armyUsed(state, unit.owner, CHOSEN_BY_THE_STONE_ID)) return [];
  return enemiesWithin(scenario, state, unit, CHOSEN_RANGE).filter(
    (e) => isArmyUnit(scenario, e) && isUnitVisible(scenario, state, unit, e),
  );
}

function useChosen(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId && s.active === unit.owner
      ? chosenTargets(scenario, s, unit).find((t) => t.id === targetId)
      : undefined;
  if (!unit || !target) illegal('Chosen by the Stone: pick a visible enemy unit within 18".');
  markArmyUsed(s, unit.owner, CHOSEN_BY_THE_STONE_ID);
  const roll = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Chosen by the Stone (${CHOSEN_ROLL}+)`,
    dice: [roll],
  });
  if (roll < CHOSEN_ROLL) {
    note(ctx, `Chosen by the Stone: ${roll}, the Idolarc stays where it is.`);
    return;
  }
  stateOf(s, unit.owner).idolarcs = { [unit.id]: target.id };
  note(
    ctx,
    `Chosen by the Stone: ${unit.name}'s Idolarc is placed next to ${target.name} (-1" Move for each fate point).`,
  );
}

// Brimstone Horror (Eyes of the Nine), Passive: the token is placed when the Blue Horror (the
// unit's fifth model, on a 25mm base) is slain; +1 Damage to the Mighty Sorcerous Bolt while it is
// on the battlefield; an unmodified save roll of 1 for the unit removes it (I548).

registerAbility({
  id: BRIMSTONE_HORROR_ID,
  name: 'Brimstone Horror',
  kind: 'passive',
  bsdata: true,
  weaponFor: (unit, weapon, _scenario, state) =>
    weapon.name === BOLT_WEAPON && readState(state, unit.owner).brimstone?.[unit.id] === 'on'
      ? { ...weapon, damage: { ...weapon.damage, plus: weapon.damage.plus + 1 } }
      : weapon,
});

/** The Blue Horror's model index in Eyes of the Nine (the warscroll lists it last). */
const BLUE_HORROR = 4;

/** Whether the Brimstone Horror of `unit` (Eyes of the Nine) is on the battlefield. */
export const brimstoneOn = (state: GameState, unit: UnitState): boolean =>
  readState(state, unit.owner).brimstone?.[unit.id] === 'on';

function settleBrimstone(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    const id = ev.t === 'attacks' ? ev.target : ev.t === 'damage' ? ev.unit : undefined;
    const unit = id ? s.units[id] : undefined;
    if (!unit || unit.owner !== player || !onWarscroll(scenario, unit, BRIMSTONE_HORROR_ID)) {
      continue;
    }
    const st = stateOf(s, player);
    const now = st.brimstone?.[unit.id];
    if (ev.t === 'attacks' && now === 'on' && ev.dice.save.includes(1)) {
      st.brimstone = { ...st.brimstone, [unit.id]: 'off' };
      note(ctx, `Brimstone Horror: a save roll of 1, ${unit.name}'s Brimstone Horror is removed.`);
    } else if (
      ev.t === 'damage' &&
      now === undefined &&
      ev.slain > 0 &&
      unit.models[BLUE_HORROR]?.alive === false &&
      unit.status === 'battlefield'
    ) {
      st.brimstone = { ...st.brimstone, [unit.id]: 'on' };
      note(ctx, `Brimstone Horror: the Blue Horror is slain, its Brimstone Horror is placed.`);
    }
  }
}

// ─── DT6b and DT6c: options and reactions ─────────────────────────────────────────

function dt6bOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  const out: UnitOption[] = [];
  const offer = (abilityId: string, name: string, targets: UnitState[]): void => {
    if (targets.length === 0) return;
    out.push({
      t: 'ability',
      abilityId,
      name,
      kind: 'activated',
      targets: targets.map((t) => t.id),
    });
  };
  if (ownMain(state, unit.owner, decision, 'hero')) {
    offer(AVIAN_SWIFTNESS_ID, 'Avian Swiftness', avianTargets(scenario, state, unit));
  }
  if (ownMain(state, unit.owner, decision, 'charge')) {
    offer(
      WRATH_OF_THE_THAUMATURGE_ID,
      'Wrath of the Thaumaturge',
      wrathTargets(scenario, state, unit),
    );
  }
  if (ownMain(state, unit.owner, decision, 'shooting')) {
    offer(DESTINED_QUARRY_ID, 'Destined Quarry', quarryTargets(scenario, state, unit));
    offer(CHOSEN_BY_THE_STONE_ID, 'Chosen by the Stone', chosenTargets(scenario, state, unit));
  }
  return out;
}

/** Wrath of the Thaumaturge in the enemy's charge phase, once they have finished it. */
function dt6bReactions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player || state.phase !== 'charge') return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    const targets = wrathTargets(scenario, state, u);
    if (targets.length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: WRATH_OF_THE_THAUMATURGE_ID,
      name: 'Wrath of the Thaumaturge',
      unit: u.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  return out;
}

// ─── DT6d: the Daemon heroes ──────────────────────────────────────────────────────

export const KAIROS_BATTLE_DAMAGED_ID = 'bb64-e4a2-79c-243c';
export const MASTERY_OF_MAGIC_ID = '3190-ba6f-d691-6ee7';
export const FATEFUL_REVERSE_ID = '4ea0-d922-2fce-abab';
export const BEACON_OF_SORCERY_ID = 'fd9f-effb-821e-ae2c';
export const LEADEN_LIMBS_ID = '80a-b87-549e-bb08';
export const SILVER_TOWERS_ID = '52ed-0540-9465-91c0';
export const SILVER_TOWERS_DISC_ID = '65d7-7943-73eb-eff1';
export const ALL_BELONGS_ID = '156c-f17a-1a1d-eaea';
export const ALL_BELONGS_DISC_ID = '94eb-13e1-e74-a9b6';
export const ARCANE_IMPRISONMENT_ID = 'bfd6-8c94-ffde-524c';
export const LOCUS_OF_COMMAND_ID = '11e7-b989-4a01-aa77';
export const WEAPON_CURSE_ID = '47c4-4f07-320b-2374';
export const ARCANE_TOME_ID = 'a74a-3a6a-39a9-e0f1';
export const MASTER_OF_DESTINY_ID = '632c-3ca6-184a-3150';
export const ARCH_DECEIVER_ID = '1c6b-97d0-ebea-f49c';
export const PUCKISH_MISDIRECTION_ID = '2d39-8af0-b6f3-567e';
export const WHISPERS_OF_TREACHERY_ID = '1b63-b0b4-f62b-d5be';
export const TREACHEROUS_BOND_ID = '447e-48cc-0bee-0e9c';
export const SCROLLS_OF_SORCERY_ID = '00b1-47b7-8351-0407';

/** Fateful Reverse: "within 18\"". */
export const FATEFUL_REVERSE_RANGE = 18;
/** Beacon of Sorcery: "wholly within 12\" of this unit". */
export const BEACON_RANGE = 12;
/** Leaden Limbs: "within 18\"". */
export const LEADEN_LIMBS_RANGE = 18;
/** Locus of Command: "wholly within 12\"", "3 additional rally rolls". */
export const LOCUS_OF_COMMAND_RANGE = 12;
export const LOCUS_OF_COMMAND_ROLLS = 3;
/** Weapon Curse: "wholly within 12\"", "On a 3+". */
export const WEAPON_CURSE_RANGE = 12;
export const WEAPON_CURSE_ROLL = 3;
/** Puckish Misdirection: "wholly within 12\" of this unit". */
export const PUCKISH_RANGE = 12;
/** Whispers of Treachery: "within 18\"", "For each 5+". */
export const WHISPERS_RANGE = 18;
export const WHISPERS_ROLL = 5;
/** Treacherous Bond: "Ward (4+)", "an unmodified ward roll of 1-3". */
export const BOND_WARD = 4;
export const BOND_ROLL_MAX = 3;
/** Scrolls of Sorcery: "On a 2+". */
export const SCROLLS_ROLL = 2;

const BEACON_FREE_ID = `${BEACON_OF_SORCERY_ID}:free`;
const SCROLLS_EFFECT_ID = `${SCROLLS_OF_SORCERY_ID}:next`;
const ALL_BELONGS_KEY = 'all-belongs-to-tzeentch';
const ALL_BELONGS_USED = 'all-belongs-to-tzeentch';

export const isWizard = (scenario: Scenario, unit: UnitState): boolean =>
  hasKeyword(scenario, unit, 'WIZARD');

/** `unit` is a friendly Disciples of Tzeentch unit of `source`'s army, wholly within `range`. */
export const tzeentchNear = (
  scenario: Scenario,
  source: UnitState,
  unit: UnitState,
  range: number,
): boolean =>
  unit.owner === source.owner &&
  unit.status === 'battlefield' &&
  isTzeentch(scenario, unit) &&
  isArmyUnit(scenario, unit) &&
  unitWhollyWithin(scenario, source, unit, range);

// Battle Damaged (Kairos Fateweaver), Passive: -1 to its power level at 10 or more damage points.

registerAbility({
  id: KAIROS_BATTLE_DAMAGED_ID,
  name: 'Battle Damaged',
  kind: 'passive',
  bsdata: true,
  powerLevelPenalty: (unit) => (unit.damage >= BATTLE_DAMAGED_AT ? 1 : 0),
});

// Mastery of Magic (Kairos Fateweaver), Passive: the lowest casting dice is changed to match the
// highest, always (it never makes a casting roll worse) (I549).

registerAbility({
  id: MASTERY_OF_MAGIC_ID,
  name: 'Mastery of Magic',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ castMatchHighest: 'Mastery of Magic' }),
});

// Fateful Reverse (Kairos Fateweaver), Spell (8), Your Hero Phase: a visible enemy unit within
// 18"; until the start of your next turn, if it charged in the same turn, friendly Disciples of
// Tzeentch units in combat with it have Strike-first, and its weapons lose Charge (+1 Damage)
// (I550).

registerAbility({
  id: FATEFUL_REVERSE_ID,
  name: 'Fateful Reverse',
  kind: 'spell',
  bsdata: true,
  castingValue: 8,
  target: {
    side: 'enemy',
    range: FATEFUL_REVERSE_RANGE,
    filter: (scenario, _state, _source, t) => isArmyUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    addEffect(ctx.s, {
      id: FATEFUL_REVERSE_ID,
      name: 'Fateful Reverse',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
    });
    note(
      ctx,
      `Fateful Reverse: until ${unit.name}'s next turn, if ${target.name} charges, friendly Disciples of Tzeentch units in combat with it have Strike-first; its weapons lose Charge (+1 Damage).`,
    );
  },
  effectAuraGrants: (eff, unit, scenario, state) => {
    if (unit.owner !== eff.owner || unit.status !== 'battlefield') return {};
    const target = state.units[eff.targetUnit];
    if (!target?.charged || target.status !== 'battlefield') return {};
    if (!isTzeentch(scenario, unit) || !unitsWithin(scenario, unit, target, COMBAT_RANGE)) {
      return {};
    }
    return { keywords: ['STRIKE-FIRST'] };
  },
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.abilities.some((a) => a.t === 'chargeDamage')
      ? {
          ...weapon,
          abilities: weapon.abilities.filter((a) => a.t !== 'chargeDamage'),
          abilityText: weapon.abilityText.filter((t) => !/^charge/i.test(t)),
        }
      : weapon,
});

// Beacon of Sorcery (Kairos Fateweaver), Passive: +1 to casting and unbinding rolls for friendly
// Disciples of Tzeentch Wizards wholly within 12", Kairos included; such a Wizard that unbinds a
// spell uses the 'Magical Intervention' command for no command points for the rest of that phase
// (I551).

const beaconHolds = (scenario: Scenario, source: UnitState, unit: UnitState): boolean =>
  source.status === 'battlefield' &&
  isWizard(scenario, unit) &&
  tzeentchNear(scenario, source, unit, BEACON_RANGE);

registerAbility({
  id: BEACON_OF_SORCERY_ID,
  name: 'Beacon of Sorcery',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    beaconHolds(scenario, source, unit) ? { castingRollBonus: 1, unbindBonus: 1 } : {},
});
registerAbility({
  id: BEACON_FREE_ID,
  name: 'Beacon of Sorcery',
  kind: 'passive',
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit ? { freeCommands: ['magicalIntervention'] } : {},
});

/** Beacon of Sorcery: a friendly Wizard near Kairos unbound a spell in this action. */
function settleBeacon(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const e of ctx.events) {
    if (e.t !== 'unbind' || !e.unbound) continue;
    const wizard = s.units[e.unit];
    if (wizard?.owner !== player || wizard.status !== 'battlefield') continue;
    if (effectsOnUnit(s, wizard.id).some((eff) => eff.id === BEACON_FREE_ID)) continue;
    const kairos = unitsOf(s, player).find(
      (u) => onWarscroll(scenario, u, BEACON_OF_SORCERY_ID) && beaconHolds(scenario, u, wizard),
    );
    if (!kairos) continue;
    addEffect(s, {
      id: BEACON_FREE_ID,
      name: 'Beacon of Sorcery',
      sourceUnit: kairos.id,
      targetUnit: wizard.id,
      owner: player,
      expires: 'phase',
    });
    note(
      ctx,
      `Beacon of Sorcery: ${wizard.name} can use 'Magical Intervention' for no command points this phase.`,
    );
  }
}

// Leaden Limbs (Gaunt Summoner), Spell (7), Your Hero Phase: a visible enemy unit within 18";
// until the start of your next turn its Move is halved (its unmodified Move) and Fly does not
// apply to it (I552).

registerAbility({
  id: LEADEN_LIMBS_ID,
  name: 'Leaden Limbs',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'enemy',
    range: LEADEN_LIMBS_RANGE,
    filter: (scenario, _state, _source, t) => isArmyUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    addEffect(ctx.s, {
      id: LEADEN_LIMBS_ID,
      name: 'Leaden Limbs',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
    });
    note(
      ctx,
      `Leaden Limbs: ${target.name}'s Move is halved and it cannot fly until ${unit.name}'s next turn.`,
    );
  },
  effectGrants: (eff, unit, scenario) => {
    if (unit.id !== eff.targetUnit) return {};
    const move = profileOf(scenario, unit).move;
    return move > 0 ? { moveBonus: -move / 2 } : {};
  },
  effectRemovesKeywords: ['FLY'],
});

// Masters of the Silver Towers (Gaunt Summoner, on foot and on Disc), Passive: any number of
// friendly Argent Shards can use Sorcerous Duplication in the same phase (I1250; the December 2026
// text, `src/data/rulesUpdate.ts`). `duplicationLeft` asks for it.

for (const id of [SILVER_TOWERS_ID, SILVER_TOWERS_DISC_ID]) {
  registerAbility({
    id,
    name: 'Masters of the Silver Towers',
    kind: 'passive',
    bsdata: true,
  });
}

/** Whether a Gaunt Summoner of `player` is on the battlefield. */
function mastersOfTheSilverTowers(scenario: Scenario, state: GameState, player: PlayerId): boolean {
  return unitsOf(state, player).some(
    (u) =>
      onWarscroll(scenario, u, SILVER_TOWERS_ID) || onWarscroll(scenario, u, SILVER_TOWERS_DISC_ID),
  );
}

// All Belongs to Tzeentch (Gaunt Summoner, on foot and on Disc), Once Per Battle (Army), Start of
// Any Turn: an objective the army does not control and controlled earlier in the battle; the army
// controls it. One use for the army, whichever Summoner uses it; asked at the start of each turn
// while a Summoner is on the battlefield (I553).

for (const id of [ALL_BELONGS_ID, ALL_BELONGS_DISC_ID]) {
  registerAbility({ id, name: 'All Belongs to Tzeentch', kind: 'activated', bsdata: true });
}

/** The objectives `player` controls now, added to those it has controlled in the battle. */
function recordHeld(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  if (!isTzeentchArmy(ctx.scenario, player)) return;
  const st = readState(s, player);
  const now = s.objectives.filter((o) => o.controller === player).map((o) => o.id);
  const fresh = now.filter((id) => !(st.held ?? []).includes(id));
  if (fresh.length > 0) stateOf(s, player).held = [...(st.held ?? []), ...fresh];
}

/** The objectives All Belongs to Tzeentch can take now. */
export function allBelongsTargets(scenario: Scenario, state: GameState, player: PlayerId) {
  const p = state.players[player];
  if ((p.usedOncePerBattle ?? []).includes(ALL_BELONGS_USED)) return [];
  const summoner = unitsOf(state, player).some(
    (u) =>
      onWarscroll(scenario, u, ALL_BELONGS_ID) || onWarscroll(scenario, u, ALL_BELONGS_DISC_ID),
  );
  if (!summoner) return [];
  const held = readState(state, player).held ?? [];
  return state.objectives.filter((o) => o.controller !== player && held.includes(o.id));
}

function askAllBelongs(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  recordHeld(ctx, player);
  const targets = allBelongsTargets(scenario, s, player);
  if (targets.length === 0) return;
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player,
    key: ALL_BELONGS_KEY,
    title: 'All Belongs to Tzeentch',
    prompt: 'Once per battle: take control of an objective you controlled earlier in the battle?',
    options: targets.map((o) => ({ id: o.id, label: `Objective ${o.id}` })),
    min: 0,
    max: 1,
    defaults: [targets[0]!.id],
  });
}

function useAllBelongs(ctx: Ctx, player: PlayerId, objectiveId: string | undefined): void {
  const { scenario, s } = ctx;
  const target = allBelongsTargets(scenario, s, player).find((o) => o.id === objectiveId);
  if (!target) return;
  const p = s.players[player];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), ALL_BELONGS_USED];
  target.controller = player;
  ctx.events.push({ t: 'objective', objective: target.id, controller: player });
  note(ctx, `All Belongs to Tzeentch: you control objective ${target.id}.`);
}

// Arcane Imprisonment (Gaunt Summoner on Disc), Spell (7), Your Hero Phase: an enemy Hero in
// combat with it; if the unmodified casting roll exceeds the target's Health, it is destroyed and
// cannot be replaced. A casting roll set by another ability counts as unmodified (I554).

/** The unmodified casting roll of `ev`: its dice, or the value set in their place. */
const unmodifiedCast = (ev: Extract<GameEvent, { t: 'cast' }>): number =>
  ev.fixed ? ev.total : ev.dice[0] + ev.dice[1];

registerAbility({
  id: ARCANE_IMPRISONMENT_ID,
  name: 'Arcane Imprisonment',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'enemy',
    range: COMBAT_RANGE,
    keywords: ['HERO'],
    filter: (scenario, _state, _source, t) => isArmyUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    const cast = [...ctx.events]
      .reverse()
      .find(
        (e): e is Extract<GameEvent, { t: 'cast' }> =>
          e.t === 'cast' && e.unit === unit.id && e.ability === 'Arcane Imprisonment',
      );
    const roll = cast
      ? unmodifiedCast(cast)
      : (readState(ctx.s, unit.owner).imprisonment?.[unit.id] ?? 0);
    const health = profileOf(ctx.scenario, target).health;
    if (roll <= health) {
      note(
        ctx,
        `Arcane Imprisonment: an unmodified casting roll of ${roll} does not exceed ${target.name}'s Health of ${health}.`,
      );
      return;
    }
    note(ctx, `Arcane Imprisonment: ${target.name} is imprisoned and cannot be replaced.`);
    destroyUnit(ctx, target, 'Arcane Imprisonment');
    target.replaced = true;
  },
});

/** Arcane Imprisonment: the unmodified casting roll, kept for a spell resolved after an unbind. */
function recordImprisonment(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t !== 'cast' || e.ability !== 'Arcane Imprisonment' || !e.success) continue;
    if (ctx.s.units[e.unit]?.owner !== player) continue;
    const st = stateOf(ctx.s, player);
    st.imprisonment = { ...st.imprisonment, [e.unit]: unmodifiedCast(e) };
  }
}

// Locus of Command (Changecaster), Passive: 3 more rally rolls for a friendly Disciples of
// Tzeentch Daemon unit wholly within 12" that uses the 'Rally' command (two Changecasters do not
// add, I300).

registerAbility({
  id: LOCUS_OF_COMMAND_ID,
  name: 'Locus of Command',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    hasKeyword(scenario, unit, 'DAEMON') &&
    tzeentchNear(scenario, source, unit, LOCUS_OF_COMMAND_RANGE)
      ? { extraRallyRolls: LOCUS_OF_COMMAND_ROLLS }
      : {},
});

// Weapon Curse (Changecaster), Once Per Turn (Army), Your Hero Phase: a visible friendly Disciples
// of Tzeentch Daemon unit wholly within 12"; a dice, +1 if it was set up this turn; on a 3+, until
// the start of your next turn weapon abilities other than Companion have no effect for attacks
// that target it.

registerAbility({
  id: WEAPON_CURSE_ID,
  name: 'Weapon Curse',
  kind: 'activated',
  bsdata: true,
  effectWeaponAgainst: (eff, sit) => {
    if (sit.target.id !== eff.targetUnit) return undefined;
    if (sit.weapon.abilities.every((a) => a.t === 'companion')) return undefined;
    return {
      ...sit.weapon,
      abilities: sit.weapon.abilities.filter((a) => a.t === 'companion'),
      abilityText: sit.weapon.abilityText.filter((t) => /^companion/i.test(t)),
    };
  },
});

export function curseTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'hero' || unit.status !== 'battlefield') return [];
  if (!onWarscroll(scenario, unit, WEAPON_CURSE_ID)) return [];
  if (armyUsed(state, unit.owner, WEAPON_CURSE_ID)) return [];
  return unitsOf(state, unit.owner).filter(
    (t) =>
      hasKeyword(scenario, t, 'DAEMON') &&
      tzeentchNear(scenario, unit, t, WEAPON_CURSE_RANGE) &&
      seenBy(scenario, state, unit, t),
  );
}

function useCurse(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId && s.active === unit.owner
      ? curseTargets(scenario, s, unit).find((t) => t.id === targetId)
      : undefined;
  if (!unit || !target) {
    illegal('Weapon Curse: pick a visible friendly Disciples of Tzeentch Daemon unit within 12".');
  }
  markArmyUsed(s, unit.owner, WEAPON_CURSE_ID);
  const die = rollD6(ctx);
  const bonus = target.setUpThisTurn ? 1 : 0;
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Weapon Curse (${WEAPON_CURSE_ROLL}+${bonus ? ', +1' : ''})`,
    dice: [die],
  });
  if (die + bonus < WEAPON_CURSE_ROLL) {
    note(ctx, `Weapon Curse: ${die + bonus}, no effect.`);
    return;
  }
  addEffect(s, {
    id: WEAPON_CURSE_ID,
    name: 'Weapon Curse',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  note(
    ctx,
    `Weapon Curse: weapon abilities other than Companion have no effect for attacks that target ${target.name} until ${unit.name}'s next turn.`,
  );
}

// Arcane Tome (Fluxmaster), Once Per Turn (Army), Reaction: you declared a Spell for this unit;
// 1 of the casting dice is re-rolled, the lowest, when the casting roll would otherwise fail or be
// a miscast. Taken with the declaration, it is spent whether or not a re-roll is needed (I555).

registerAbility({
  id: ARCANE_TOME_ID,
  name: 'Arcane Tome',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, state, holder, actor) =>
      holder.id === actor.id &&
      onWarscroll(scenario, holder, ARCANE_TOME_ID) &&
      !armyUsed(state, holder.owner, ARCANE_TOME_ID),
    use: (ctx, holder) => {
      markArmyUsed(ctx.s, holder.owner, ARCANE_TOME_ID);
      return 0;
    },
    rerollOneDie: true,
  },
});

// Puckish Misdirection (The Changeling), Passive: friendly Disciples of Tzeentch units wholly
// within 12" can use the 'Redeploy' command even if they were set up in the same turn.

registerAbility({
  id: PUCKISH_MISDIRECTION_ID,
  name: 'Puckish Misdirection',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    unit.setUpThisTurn && tzeentchNear(scenario, source, unit, PUCKISH_RANGE)
      ? { redeployAfterSetUp: true }
      : {},
});

// Whispers of Treachery (The Changeling), Spell (7), Your Hero Phase: a visible enemy unit within
// 18"; a dice for each of its models, 1 mortal damage for each 5+.

registerAbility({
  id: WHISPERS_OF_TREACHERY_ID,
  name: 'Whispers of Treachery',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'enemy',
    range: WHISPERS_RANGE,
    filter: (scenario, _state, _source, t) => isArmyUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    const dice = d6s(ctx, aliveCount(target));
    ctx.events.push({
      t: 'roll',
      player: unit.owner,
      label: `Whispers of Treachery (${WHISPERS_ROLL}+)`,
      dice,
    });
    const n = dice.filter((d) => d >= WHISPERS_ROLL).length;
    if (n === 0) {
      note(ctx, `Whispers of Treachery: no mortal damage on ${target.name}.`);
      return;
    }
    inflictMortalDamage(ctx, target, n, 'Whispers of Treachery');
  },
});

// Treacherous Bond (The Blue Scribes), Spell (5), Your Hero Phase: another friendly unit within
// its combat range; until the start of your next turn the Scribes have Ward (4+), and each
// unmodified ward roll of 1-3 for them puts 1 damage point on the target once the damage has been
// allocated (no ward rolls) (I556).

registerAbility({
  id: TREACHEROUS_BOND_ID,
  name: 'Treacherous Bond',
  kind: 'spell',
  bsdata: true,
  castingValue: 5,
  target: {
    side: 'friendly',
    range: COMBAT_RANGE,
    filter: (scenario, _state, source, t) => t.id !== source.id && isArmyUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    ctx.s.effects = (ctx.s.effects ?? []).filter(
      (e) => !(e.id === TREACHEROUS_BOND_ID && e.targetUnit === unit.id),
    );
    addEffect(ctx.s, {
      id: TREACHEROUS_BOND_ID,
      name: 'Treacherous Bond',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
      data: { target: target.id },
    });
    note(
      ctx,
      `Treacherous Bond: ${unit.name} has Ward (4+) until its next turn; each ward roll of 1-3 puts 1 damage point on ${target.name}.`,
    );
  },
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { ward: BOND_WARD } : {}),
  onWardRolls: (ctx, unit, dice) => {
    const eff = effectsOnUnit(ctx.s, unit.id).find((e) => e.id === TREACHEROUS_BOND_ID);
    const target = typeof eff?.data?.target === 'string' ? eff.data.target : undefined;
    if (!target) return;
    const n = dice.filter((d) => d <= BOND_ROLL_MAX).length;
    if (n === 0) return;
    const st = stateOf(ctx.s, unit.owner);
    st.bond = { ...st.bond, [target]: (st.bond?.[target] ?? 0) + n };
  },
});

function settleBond(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const pending = readState(s, player).bond;
  if (!pending) return;
  delete stateOf(s, player).bond;
  for (const [id, points] of Object.entries(pending)) {
    const target = s.units[id];
    if (target?.status !== 'battlefield') continue;
    note(ctx, `Treacherous Bond: ${plural(points, 'damage point')} on ${target.name}.`);
    inflictMortalDamage(ctx, target, points, 'Treacherous Bond', { noWard: true });
  }
}

// Scrolls of Sorcery (The Blue Scribes), Your Hero Phase: its next non-Summon spell this phase
// makes no casting roll; a dice instead, and on a 2+ the spell is cast and cannot be unbound.

registerAbility({
  id: SCROLLS_OF_SORCERY_ID,
  name: 'Scrolls of Sorcery',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: SCROLLS_EFFECT_ID,
  name: 'Scrolls of Sorcery',
  kind: 'passive',
  effectDiceCast: SCROLLS_ROLL,
});

export function canScrolls(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    state.phase === 'hero' &&
    unit.status === 'battlefield' &&
    onWarscroll(scenario, unit, SCROLLS_OF_SORCERY_ID) &&
    !usedThisPhase(state, unit, SCROLLS_OF_SORCERY_ID)
  );
}

function useScrolls(ctx: Ctx, unitId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || s.active !== unit.owner || !canScrolls(scenario, s, unit)) {
    illegal('Scrolls of Sorcery cannot be used now.');
  }
  markPhaseUsed(s, unit, SCROLLS_OF_SORCERY_ID);
  addEffect(s, {
    id: SCROLLS_EFFECT_ID,
    name: 'Scrolls of Sorcery',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
  });
  note(
    ctx,
    `Scrolls of Sorcery: ${unit.name}'s next spell this phase is cast on a ${SCROLLS_ROLL}+ and cannot be unbound.`,
  );
}

// ─── DT6e: the Daemon units ───────────────────────────────────────────────────────

export const CAPRICIOUS_WYRDFLAME_ID = '42b3-f56-7cfc-732c';
export const LINGERING_BURNS_ID = '8238-83a5-ff30-fc34';
export const UNNATURAL_HEAT_ID = 'd88d-41d0-d5a6-7a7a';
export const HEART_OF_THE_INFERNO_ID = '5a44-65da-9087-8d85';
export const DRAWN_TO_MAGIC_ID = 'c684-62c5-67a7-5254';
export const POWER_LEECH_ID = 'e145-3ad5-f780-3624';
export const KEEPER_OF_THE_PANDAEMONIUM_ID = 'eacf-6ed8-4f05-6617';
/** The Flamers of Tzeentch's warscroll id (Heart of the Inferno's targets). */
export const FLAMERS_ID = '734-1521-c440-d919';

/** Unnatural Heat: "On a 5+". */
export const HEAT_ROLL = 5;
/** Heart of the Inferno: "up to 2", "wholly within 12\"". */
export const HEART_TARGETS = 2;
export const HEART_RANGE = 12;
/** Drawn to Magic: "a charge roll of 3D6". */
export const DRAWN_DICE = 3;
/** Power Leech: "add 2 to the Attacks characteristic". */
export const LEECH_ATTACKS = 2;
export const BURNING = 'BURNING';

const DRAWN_CHARGE_ID = `${DRAWN_TO_MAGIC_ID}:charge`;

// Capricious Wyrdflame (Flamers), Unnatural Heat (Exalted Flamer): this turn's shooting attacks
// by the army's units, with the damage points they allocated. Only the army's own shooting phase
// has shooting attacks to read (I557).

/** This action's shooting attacks by `player`'s units, for the shooting abilities above. */
function recordShots(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'shooting') return;
  const turn = turnSerial(s);
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'shoot') continue;
    const attacker = s.units[ev.attacker];
    if (attacker?.owner !== player || s.units[ev.target]?.owner === player) continue;
    if (isFactionTerrainUnit(scenario, s.units[ev.target]!)) continue;
    if (
      !onWarscroll(scenario, attacker, CAPRICIOUS_WYRDFLAME_ID) &&
      !onWarscroll(scenario, attacker, UNNATURAL_HEAT_ID)
    ) {
      continue;
    }
    let st = readState(s, player).shots;
    if (st?.turn !== turn) st = { turn, hits: {} };
    const key = `${attacker.id}>${ev.target}`;
    stateOf(s, player).shots = {
      turn,
      hits: { ...st.hits, [key]: (st.hits[key] ?? 0) + ev.damage },
    };
  }
}

/** The enemy units `unit`'s shooting attacks targeted this turn, with their damage points. */
function shotsBy(state: GameState, unit: UnitState): [UnitState, number][] {
  const st = readState(state, unit.owner).shots;
  if (st?.turn !== turnSerial(state)) return [];
  return Object.entries(st.hits).flatMap(([key, damage]) => {
    const [a, t] = key.split('>') as [string, string];
    const target = state.units[t];
    return a === unit.id && target?.status === 'battlefield' ? [[target, damage]] : [];
  });
}

// Capricious Wyrdflame (Flamers), Once Per Turn (Army), Any Shooting Phase: an enemy unit that had
// damage points allocated to it this turn by this unit's shooting attacks has Burning for the
// rest of the battle.

const isBurning = (state: GameState, unit: UnitState, owner: PlayerId): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === CAPRICIOUS_WYRDFLAME_ID && e.owner === owner);

registerAbility({
  id: CAPRICIOUS_WYRDFLAME_ID,
  name: 'Capricious Wyrdflame',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { keywords: [BURNING] } : {}),
});

export function wyrdflameTargets(scenario: Scenario, state: GameState, unit: UnitState) {
  if (state.phase !== 'shooting' || unit.status !== 'battlefield') return [];
  if (!onWarscroll(scenario, unit, CAPRICIOUS_WYRDFLAME_ID)) return [];
  if (armyUsed(state, unit.owner, CAPRICIOUS_WYRDFLAME_ID)) return [];
  return shotsBy(state, unit)
    .filter(([t, damage]) => damage > 0 && !isBurning(state, t, unit.owner))
    .map(([t]) => t);
}

function useWyrdflame(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId && s.active === unit.owner
      ? wyrdflameTargets(scenario, s, unit).find((t) => t.id === targetId)
      : undefined;
  if (!unit || !target) {
    illegal('Capricious Wyrdflame: pick an enemy unit its shooting attacks damaged this turn.');
  }
  markArmyUsed(s, unit.owner, CAPRICIOUS_WYRDFLAME_ID);
  addEffect(s, {
    id: CAPRICIOUS_WYRDFLAME_ID,
    name: 'Burning',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'battle',
  });
  note(ctx, `Capricious Wyrdflame: ${target.name} is Burning for the rest of the battle.`);
}

// Lingering Burns (Flamers), Once Per Turn (Army), End of Any Turn, even if destroyed or in
// reserve: each Burning enemy unit, a D3; on a 1 it is no longer Burning, on a 2+ that much mortal
// damage. Used for every Burning enemy unit at the end of each turn (I558).

registerAbility({
  id: LINGERING_BURNS_ID,
  name: 'Lingering Burns',
  kind: 'activated',
  bsdata: true,
});

function lingeringBurns(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (armyUsed(s, player, LINGERING_BURNS_ID)) return;
  const flamers = s.unitOrder.some((id) => {
    const u = s.units[id]!;
    return u.owner === player && onWarscroll(scenario, u, LINGERING_BURNS_ID);
  });
  if (!flamers) return;
  const targets = unitsOf(s, opponent(player)).filter((u) => isBurning(s, u, player));
  if (targets.length === 0) return;
  markArmyUsed(s, player, LINGERING_BURNS_ID);
  for (const t of targets) {
    const roll = rollD3(ctx, player, `Lingering Burns: ${t.name}`);
    if (roll === 1) {
      s.effects = (s.effects ?? []).filter(
        (e) => !(e.id === CAPRICIOUS_WYRDFLAME_ID && e.targetUnit === t.id),
      );
      note(ctx, `Lingering Burns: ${t.name} is no longer Burning.`);
      continue;
    }
    inflictMortalDamage(ctx, t, roll, 'Lingering Burns');
  }
}

// Unnatural Heat (Exalted Flamer), Once Per Turn (Army), Any Shooting Phase: an enemy unit its
// shooting attacks targeted this phase; a dice plus the damage points they allocated to it; on a
// 5+, -1 to save rolls for the target for the rest of the turn.

registerAbility({
  id: UNNATURAL_HEAT_ID,
  name: 'Unnatural Heat',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.target.id === eff.targetUnit ? [{ stat: 'save', value: -1, source: 'Unnatural Heat' }] : [],
});

export function heatTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'shooting' || unit.status !== 'battlefield') return [];
  if (!onWarscroll(scenario, unit, UNNATURAL_HEAT_ID)) return [];
  if (armyUsed(state, unit.owner, UNNATURAL_HEAT_ID)) return [];
  return shotsBy(state, unit).map(([t]) => t);
}

function useHeat(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const found =
    unit && targetId && s.active === unit.owner
      ? shotsBy(s, unit).find(([t]) => t.id === targetId)
      : undefined;
  if (!unit || !found || !heatTargets(scenario, s, unit).includes(found[0])) {
    illegal('Unnatural Heat: pick an enemy unit its shooting attacks targeted this phase.');
  }
  const [target, damage] = found;
  markArmyUsed(s, unit.owner, UNNATURAL_HEAT_ID);
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Unnatural Heat (${HEAT_ROLL}+, +${damage})`,
    dice: [die],
  });
  if (die + damage < HEAT_ROLL) {
    note(ctx, `Unnatural Heat: ${die + damage}, no effect.`);
    return;
  }
  addEffect(s, {
    id: UNNATURAL_HEAT_ID,
    name: 'Unnatural Heat',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Unnatural Heat: -1 to save rolls for ${target.name} for the rest of the turn.`);
}

// Heart of the Inferno (Exalted Flamer), Once Per Turn (Army), Your Shooting Phase: up to 2
// visible Flamers of Tzeentch units wholly within 12"; +1 to wound rolls for their shooting attacks
// for the rest of the turn.

registerAbility({
  id: HEART_OF_THE_INFERNO_ID,
  name: 'Heart of the Inferno',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.mode === 'shoot' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'wound', value: 1, source: 'Heart of the Inferno' }]
      : [],
});

export function heartTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'shooting' || unit.status !== 'battlefield') return [];
  if (!onWarscroll(scenario, unit, HEART_OF_THE_INFERNO_ID)) return [];
  if (armyUsed(state, unit.owner, HEART_OF_THE_INFERNO_ID)) return [];
  return unitsOf(state, unit.owner).filter(
    (t) =>
      t.profileId === FLAMERS_ID &&
      unitWhollyWithin(scenario, unit, t, HEART_RANGE) &&
      seenBy(scenario, state, unit, t),
  );
}

function useHeart(ctx: Ctx, unitId: string, ids: string[]): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const legal = unit && s.active === unit.owner ? heartTargets(scenario, s, unit) : [];
  const picked = [...new Set(ids)];
  const targets = picked.flatMap((id) => legal.filter((t) => t.id === id));
  if (
    !unit ||
    targets.length === 0 ||
    targets.length !== picked.length ||
    picked.length > HEART_TARGETS
  ) {
    illegal('Heart of the Inferno: pick up to 2 visible Flamers of Tzeentch units within 12".');
  }
  markArmyUsed(s, unit.owner, HEART_OF_THE_INFERNO_ID);
  for (const t of targets) {
    addEffect(s, {
      id: HEART_OF_THE_INFERNO_ID,
      name: 'Heart of the Inferno',
      sourceUnit: unit.id,
      targetUnit: t.id,
      owner: unit.owner,
      expires: 'turn',
    });
  }
  note(
    ctx,
    `Heart of the Inferno: +1 to wound rolls for ${targets.map((t) => t.name).join(' and ')}'s shooting attacks this turn.`,
  );
}

// Drawn to Magic (Screamers), Once Per Turn (Army), Any Charge Phase, a Charge ability: not in
// combat, an enemy Manifestation; a charge roll of 3D6 and a move up to that through combat
// ranges, ending within 1/2" of the target (then it has charged); then, if it charged this turn,
// D3 mortal damage on each enemy Manifestation in combat with it. The roll is not one of the
// charge rolls other abilities read (I559).

registerAbility({ id: DRAWN_TO_MAGIC_ID, name: 'Drawn to Magic', kind: 'activated', bsdata: true });
registerAbility({ id: DRAWN_CHARGE_ID, name: 'Drawn to Magic', kind: 'passive' });

export function drawnTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (state.phase !== 'charge' || unit.status !== 'battlefield') return [];
  if (!onWarscroll(scenario, unit, DRAWN_TO_MAGIC_ID)) return [];
  if (armyUsed(state, unit.owner, DRAWN_TO_MAGIC_ID)) return [];
  if (unit.chargeDeclared || unit.charged || inCombat(scenario, state, unit)) return [];
  const grants = unitGrants(scenario, state, unit);
  if (grants.cannotCharge) return [];
  if (unit.moved === 'run' && !grants.runAndCharge) return [];
  if (unit.moved === 'retreat' && !grants.retreatAndCharge) return [];
  return unitsOf(state, opponent(unit.owner)).filter(
    (m) => m.isManifestation && unitsWithin(scenario, unit, m, DRAWN_DICE * 6 + CHARGE_END_RANGE),
  );
}

function useDrawn(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  const target =
    unit && targetId ? drawnTargets(scenario, s, unit).find((t) => t.id === targetId) : undefined;
  if (!unit || !target) illegal('Drawn to Magic: pick an enemy Manifestation.');
  markArmyUsed(s, unit.owner, DRAWN_TO_MAGIC_ID);
  unit.chargeDeclared = true;
  const dice = d6s(ctx, DRAWN_DICE);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Drawn to Magic (3D6)', dice });
  const roll = Math.max(
    0,
    dice.reduce((a, b) => a + b, 0) + unitGrants(scenario, s, unit).chargeRollModifier,
  );
  if (unitDistance(scenario, unit, target) > roll + CHARGE_END_RANGE) {
    note(ctx, `Drawn to Magic: a charge roll of ${roll} does not reach ${target.name}.`);
    return;
  }
  note(ctx, `Drawn to Magic: ${unit.name} can move up to ${roll}" to ${target.name}.`);
  addEffect(s, {
    id: DRAWN_CHARGE_ID,
    name: 'Drawn to Magic',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
    data: { chargeOnly: target.id },
  });
  stateOf(s, unit.owner).drawn = unit.id;
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'charge',
    allowance: roll,
    dice,
    throughCombat: true,
  });
}

/** Drawn to Magic: once the move is over, D3 mortal damage on each Manifestation in combat. */
function settleDrawn(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const id = readState(s, player).drawn;
  if (!id) return;
  if (s.stack.some((f) => f.t === 'place' && f.unit === id)) return;
  delete stateOf(s, player).drawn;
  s.effects = (s.effects ?? []).filter((e) => !(e.id === DRAWN_CHARGE_ID && e.targetUnit === id));
  const unit = s.units[id];
  if (!unit?.charged || unit.status !== 'battlefield') return;
  for (const m of enemiesInCombat(scenario, s, unit)) {
    if (!m.isManifestation) continue;
    const roll = rollD3(ctx, player, `Drawn to Magic: ${m.name}`);
    inflictMortalDamage(ctx, m, roll, 'Drawn to Magic');
  }
}

// Power Leech (Ephilim's Pandaemonium), Once Per Turn, Any Shooting Phase: D3 damage points on
// this unit (no ward rolls), then +2 Attacks to its ranged weapons for the rest of the turn.
// Offered in the army's own shooting phase, the only one in which it shoots (I560).

registerAbility({
  id: POWER_LEECH_ID,
  name: 'Power Leech',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'ranged'
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + LEECH_ATTACKS } }
      : weapon,
});

export function canLeech(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    state.phase === 'shooting' &&
    unit.status === 'battlefield' &&
    onWarscroll(scenario, unit, POWER_LEECH_ID) &&
    !usedThisPhase(state, unit, POWER_LEECH_ID)
  );
}

function useLeech(ctx: Ctx, unitId: string): void {
  const { scenario, s } = ctx;
  const unit = s.units[unitId];
  if (!unit || s.active !== unit.owner || !canLeech(scenario, s, unit)) {
    illegal('Power Leech cannot be used now.');
  }
  markPhaseUsed(s, unit, POWER_LEECH_ID);
  const roll = rollD3(ctx, unit.owner, 'Power Leech');
  addEffect(s, {
    id: POWER_LEECH_ID,
    name: 'Power Leech',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  note(ctx, `Power Leech: +${LEECH_ATTACKS} Attacks to ${unit.name}'s ranged weapons this turn.`);
  inflictMortalDamage(ctx, unit, roll, 'Power Leech', { noWard: true });
}

// Keeper of the Pandaemonium (Ephilim's Pandaemonium), Passive: D3 slain models return to the
// unit. The ability gives no time; it is used at the end of each turn, once, while the unit is on
// the battlefield with slain models (I561).

registerAbility({
  id: KEEPER_OF_THE_PANDAEMONIUM_ID,
  name: 'Keeper of the Pandaemonium',
  kind: 'passive',
  bsdata: true,
});

function keeperOfThePandaemonium(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const unit of unitsOf(s, player)) {
    if (!onWarscroll(scenario, unit, KEEPER_OF_THE_PANDAEMONIUM_ID)) continue;
    const slain = unit.models.flatMap((m, i) => (m.alive ? [] : [i]));
    if (slain.length === 0) continue;
    const roll = rollD3(ctx, player, 'Keeper of the Pandaemonium');
    let back = 0;
    for (const i of slain.slice(0, roll)) {
      const at = returnPosition(scenario, s, unit, i);
      if (!at) break;
      Object.assign(unit.models[i]!, at, { alive: true });
      back++;
    }
    note(ctx, `Keeper of the Pandaemonium: ${plural(back, 'slain model')} return to ${unit.name}.`);
  }
}

// ─── DT6d and DT6e: options and reactions ─────────────────────────────────────────

function dt6dOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  const out: UnitOption[] = [];
  const offer = (abilityId: string, name: string, targets: UnitState[], max?: number): void => {
    if (targets.length === 0) return;
    out.push({
      t: 'ability',
      abilityId,
      name,
      kind: 'activated',
      targets: targets.map((t) => t.id),
      ...(max ? { maxTargets: max } : {}),
    });
  };
  const plain = (abilityId: string, name: string): void => {
    out.push({ t: 'ability', abilityId, name, kind: 'activated', targets: [] });
  };
  if (ownMain(state, unit.owner, decision, 'hero')) {
    offer(WEAPON_CURSE_ID, 'Weapon Curse', curseTargets(scenario, state, unit));
    if (canScrolls(scenario, state, unit)) plain(SCROLLS_OF_SORCERY_ID, 'Scrolls of Sorcery');
  }
  if (ownMain(state, unit.owner, decision, 'shooting')) {
    offer(CAPRICIOUS_WYRDFLAME_ID, 'Capricious Wyrdflame', wyrdflameTargets(scenario, state, unit));
    offer(UNNATURAL_HEAT_ID, 'Unnatural Heat', heatTargets(scenario, state, unit));
    offer(
      HEART_OF_THE_INFERNO_ID,
      'Heart of the Inferno',
      heartTargets(scenario, state, unit),
      HEART_TARGETS,
    );
    if (canLeech(scenario, state, unit)) plain(POWER_LEECH_ID, 'Power Leech');
  }
  if (ownMain(state, unit.owner, decision, 'charge')) {
    offer(DRAWN_TO_MAGIC_ID, 'Drawn to Magic', drawnTargets(scenario, state, unit));
  }
  return out;
}

/** Drawn to Magic in the enemy's charge phase, once they have finished it. */
function dt6dReactions(scenario: Scenario, state: GameState, player: PlayerId): ReactionOption[] {
  if (state.active === player || state.phase !== 'charge') return [];
  const out: ReactionOption[] = [];
  for (const u of unitsOf(state, player)) {
    const targets = drawnTargets(scenario, state, u);
    if (targets.length === 0) continue;
    out.push({
      ability: 'pack',
      abilityId: DRAWN_TO_MAGIC_ID,
      name: 'Drawn to Magic',
      unit: u.id,
      cost: 0,
      targets: targets.map((t) => t.id),
    });
  }
  return out;
}

// ─── DT7: the Lore of Fate, the Lore of Change and Manifestations of Tzeentch ─────

export const SHIELD_OF_FATE_ID = '4312-c1f4-bd9-b99f';
export const WYRDFLAME_HAZE_ID = 'bb2c-e4ec-f732-bfe8';
export const INFERNAL_GATEWAY_ID = '8b94-2e2f-f247-3305';
export const BOLT_OF_TZEENTCH_ID = 'ccce-99b1-df36-6f2';
export const FOLD_REALITY_ID = 'c824-1201-79f4-614c';
export const TRANSFORMED_TO_SPAWN_ID = '405e-94ad-65b3-c0c9';
export const SUMMON_BURNING_SIGIL_ID = 'a9ac-1823-79c8-6a43';
export const SUMMON_DAEMONIC_SIMULACRUM_ID = '9b00-03ef-247b-32c8';
export const SUMMON_TOME_OF_EYES_ID = 'fcf4-d662-34f1-e76e';
export const RADIANT_TRANSMOGRIFICATION_ID = '1410-170-6d8d-9dfe';
export const JAWS_OF_FATE_ID = '4e71-d4c4-4db6-dd47';
export const COMPENDIUM_OF_DARKNESS_ID = '199-21e8-f95c-535f';
/** The manifestations' warscroll ids. */
export const BURNING_SIGIL_WARSCROLL = 'b7b4-bdb1-8453-27a0';
export const DAEMONIC_SIMULACRUM_WARSCROLL = '18b7-6de-cb9-ddfb';
export const TOME_OF_EYES_WARSCROLL = '19fa-7d20-3f5f-28d';
/** The Chaos Spawn of Tzeentch's warscroll id (Transformed to Spawn). */
export const CHAOS_SPAWN_WARSCROLL = 'd804-1f1-49e2-880';
/** The Daemonic Simulacrum's Snapping Jaws (Jaws of Fate). */
export const SNAPPING_JAWS_ID = '8a11-18e3-eaf1-c50f';

export const LORE_OF_FATE_IDS: readonly string[] = [
  SHIELD_OF_FATE_ID,
  WYRDFLAME_HAZE_ID,
  INFERNAL_GATEWAY_ID,
];
export const LORE_OF_CHANGE_IDS: readonly string[] = [
  BOLT_OF_TZEENTCH_ID,
  FOLD_REALITY_ID,
  TRANSFORMED_TO_SPAWN_ID,
];

/** Shield of Fate: "wholly within 12\" of them", Ward (5+). */
export const SHIELD_RANGE = 12;
export const SHIELD_WARD = 5;
/** Wyrdflame Haze: "more than 12\"" and "wholly within 12\"". */
export const HAZE_RANGE = 12;
/** Infernal Gateway, Bolt of Tzeentch and Transformed to Spawn: "within 18\" of them". */
export const LORE_ENEMY_RANGE = 18;
/** Infernal Gateway: "Roll either 5 dice or ...", "For each 4+". */
export const GATEWAY_DICE = 5;
export const GATEWAY_HIT = 4;
/** Fold Reality: "wholly within 12\" of the caster" (the target and the unit set up). */
export const FOLD_RANGE = 12;
/** Radiant Transmogrification: "each unit ... within 9\"". */
export const SIGIL_RANGE = 9;
/** Jaws of Fate: "Add 2 to the Attacks characteristic ... for each fate point". */
export const JAWS_PER_FATE = 2;
/** Compendium of Darkness: "within 3\" of this Manifestation". */
export const COMPENDIUM_RANGE = 3;

const FOLD_MASK_KEY = 'fold-reality-mask';
const FOLD_SET_KEY = 'fold-reality-set-up';
const SPAWN_KEY = 'transformed-to-spawn';
const SIGIL_KEY = 'radiant-transmogrification';

/** "Pick a friendly Disciples of Tzeentch Wizard to cast this spell". */
const tzeentchCaster = (scenario: Scenario, _state: GameState, unit: UnitState): boolean =>
  isTzeentch(scenario, unit);

/** Lays a lore effect on `target` until the start of the caster's next turn. */
function loreEffect(
  ctx: Ctx,
  id: string,
  name: string,
  caster: UnitState,
  target: UnitState,
  data?: ActiveEffect['data'],
): void {
  addEffect(ctx.s, {
    id,
    name,
    sourceUnit: caster.id,
    targetUnit: target.id,
    owner: caster.owner,
    expires: 'startOfNextTurn',
    ...(data ? { data } : {}),
  });
}

/** The units picked as `spell`'s target this turn (Bolt of Tzeentch, Infernal Gateway). */
function pickedThisTurn(state: GameState, player: PlayerId, spell: string): string[] {
  const picked = readState(state, player).picked;
  return picked?.turn === turnSerial(state) ? (picked.ids[spell] ?? []) : [];
}

function markPicked(ctx: Ctx, player: PlayerId, spell: string, target: UnitState | undefined) {
  if (!target) return;
  const st = stateOf(ctx.s, player);
  const turn = turnSerial(ctx.s);
  const ids = st.picked?.turn === turn ? st.picked.ids : {};
  st.picked = { turn, ids: { ...ids, [spell]: [...(ids[spell] ?? []), target.id] } };
}

/** A visible enemy unit within 18" that has not been picked as this spell's target this turn. */
const unpickedEnemy = (spell: string) => ({
  side: 'enemy' as const,
  range: LORE_ENEMY_RANGE,
  filter: (scenario: Scenario, state: GameState, source: UnitState, t: UnitState) =>
    isArmyUnit(scenario, t) && !pickedThisTurn(state, source.owner, spell).includes(t.id),
});

// Shield of Fate (Lore of Fate), Spell (7), Your Hero Phase: a visible friendly Disciples of
// Tzeentch unit wholly within 12" has Ward (5+), and -1 to hit rolls for attacks that target it,
// until the start of your next turn.

registerAbility({
  id: SHIELD_OF_FATE_ID,
  name: 'Shield of Fate',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: tzeentchCaster,
  target: {
    side: 'friendly',
    range: SHIELD_RANGE,
    whollyWithin: true,
    keywords: [DOT],
    filter: (scenario, _state, _source, t) => isArmyUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    loreEffect(ctx, SHIELD_OF_FATE_ID, 'Shield of Fate', unit, target);
    note(
      ctx,
      `Shield of Fate: ${target.name} has Ward (${SHIELD_WARD}+), and -1 to hit rolls for attacks that target it, until your next turn.`,
    );
  },
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { ward: SHIELD_WARD } : {}),
  effectModifiers: (eff, sit) =>
    sit.target.id === eff.targetUnit ? [{ stat: 'hit', value: -1, source: 'Shield of Fate' }] : [],
});

// Wyrdflame Haze (Lore of Fate), Spell (6), Your Hero Phase: until the start of your next turn,
// friendly Disciples of Tzeentch units are not visible to enemy units more than 12" away while
// they are wholly within 12" of a friendly Disciples of Tzeentch unit set up in the turn the spell
// was cast (I567). An effect on each friendly unit, kept up as units arrive.

registerAbility({
  id: WYRDFLAME_HAZE_ID,
  name: 'Wyrdflame Haze',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  canUse: tzeentchCaster,
  resolve: ({ ctx, unit }) => {
    const st = stateOf(ctx.s, unit.owner);
    const turn = turnSerial(ctx.s);
    st.haze = { turn, anchors: st.haze?.turn === turn ? st.haze.anchors : [] };
    for (const u of unitsOf(ctx.s, unit.owner)) {
      if (!isTzeentch(ctx.scenario, u) || isFactionTerrainUnit(ctx.scenario, u)) continue;
      if (hazed(ctx.s, u)) continue;
      loreEffect(ctx, WYRDFLAME_HAZE_ID, 'Wyrdflame Haze', unit, u);
    }
    keepHaze(ctx, unit.owner);
    note(
      ctx,
      `Wyrdflame Haze: until your next turn, friendly Disciples of Tzeentch units wholly within ${HAZE_RANGE}" of a friendly Disciples of Tzeentch unit set up this turn are not visible to enemy units more than ${HAZE_RANGE}" away.`,
    );
  },
  effectHidesUnit: (eff, attacker, target, scenario, state) => {
    if (target.id !== eff.targetUnit || attacker.owner === eff.owner) return false;
    if (unitDistance(scenario, attacker, target) <= HAZE_RANGE) return false;
    const anchors = readState(state, eff.owner).haze?.anchors ?? [];
    return anchors.some((id) => {
      const a = state.units[id];
      return (
        !!a &&
        a.status === 'battlefield' &&
        isTzeentch(scenario, a) &&
        unitWhollyWithin(scenario, a, target, HAZE_RANGE)
      );
    });
  },
});

const hazed = (state: GameState, unit: UnitState): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === WYRDFLAME_HAZE_ID);

/**
 * Wyrdflame Haze: in the turn it was cast, the units set up become anchors; while it lasts, a
 * friendly Disciples of Tzeentch unit that arrives on the battlefield is covered too.
 */
function keepHaze(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const haze = (s.effects ?? []).find((e) => e.id === WYRDFLAME_HAZE_ID && e.owner === player);
  if (!haze) return;
  const st = readState(s, player).haze;
  if (st && st.turn === turnSerial(s)) {
    const arrived = unitsOf(s, player).filter(
      (u) =>
        u.setUpThisTurn &&
        isTzeentch(scenario, u) &&
        !isFactionTerrainUnit(scenario, u) &&
        !st.anchors.includes(u.id),
    );
    if (arrived.length > 0) {
      stateOf(s, player).haze = {
        turn: st.turn,
        anchors: [...st.anchors, ...arrived.map((u) => u.id)],
      };
    }
  }
  for (const u of unitsOf(s, player)) {
    if (!isTzeentch(scenario, u) || isFactionTerrainUnit(scenario, u) || hazed(s, u)) continue;
    addEffect(s, { ...haze, targetUnit: u.id });
  }
}

// Infernal Gateway (Lore of Fate), Spell (6), Unlimited, Your Hero Phase: a visible enemy unit
// within 18" not yet picked as its target this turn; 5 dice or as many dice as you have fate
// points, the more of the two (I565); 1 mortal damage for each 4+.

registerAbility({
  id: INFERNAL_GATEWAY_ID,
  name: 'Infernal Gateway',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  unlimited: true,
  canUse: tzeentchCaster,
  target: unpickedEnemy(INFERNAL_GATEWAY_ID),
  onDeclare: (ctx, caster, target) => markPicked(ctx, caster.owner, INFERNAL_GATEWAY_ID, target),
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    const n = Math.max(GATEWAY_DICE, fatePoints(ctx.s, unit.owner));
    const dice = d6s(ctx, n);
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Infernal Gateway (4+)', dice });
    const hits = dice.filter((d) => d >= GATEWAY_HIT).length;
    note(ctx, `Infernal Gateway: ${plural(hits, 'mortal damage point')} on ${target.name}.`);
    if (hits > 0) inflictMortalDamage(ctx, target, hits, 'Infernal Gateway');
  },
});

// Bolt of Tzeentch (Lore of Change), Spell (7), Unlimited, Your Hero Phase: a visible enemy unit
// within 18" not yet picked as its target this turn; D3 mortal damage, and -1 to wound rolls for
// its attacks until the start of your next turn.

registerAbility({
  id: BOLT_OF_TZEENTCH_ID,
  name: 'Bolt of Tzeentch',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  unlimited: true,
  canUse: tzeentchCaster,
  target: unpickedEnemy(BOLT_OF_TZEENTCH_ID),
  onDeclare: (ctx, caster, target) => markPicked(ctx, caster.owner, BOLT_OF_TZEENTCH_ID, target),
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    loreEffect(ctx, BOLT_OF_TZEENTCH_ID, 'Bolt of Tzeentch', unit, target);
    const roll = rollD3(ctx, unit.owner, 'Bolt of Tzeentch');
    note(
      ctx,
      `Bolt of Tzeentch: ${plural(roll, 'mortal damage point')} on ${target.name}, and -1 to wound rolls for its attacks until your next turn.`,
    );
    inflictMortalDamage(ctx, target, roll, 'Bolt of Tzeentch');
  },
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [{ stat: 'wound', value: -1, source: 'Bolt of Tzeentch' }]
      : [],
});

// Fold Reality (Lore of Change), Spell (6), Your Hero Phase: a friendly non-MONSTER Disciples of
// Tzeentch unit wholly within 12" of the caster can be set up in reserve masked by illusion; then a
// masked unit can be set up wholly within 12" of the caster or a friendly Argent Shard and more than
// 9" from all enemy units. Both parts are asked once the spell is cast (I566).

/** Fold Reality's targets: the units it can mask (the caster too, I566). */
export function foldTargets(scenario: Scenario, state: GameState, caster: UnitState) {
  if (caster.status !== 'battlefield') return [];
  return unitsOf(state, caster.owner).filter(
    (u) => maskable(scenario, u) && unitWhollyWithin(scenario, caster, u, FOLD_RANGE),
  );
}

/** Where Fold Reality can set a masked unit up: by the caster, or by a friendly Argent Shard. */
function foldAnchors(state: GameState, caster: UnitState): UnitState[] {
  // Arch-Deceiver: the unit the caster in reserve casts from stands in for it.
  const from = caster.aboard ? state.units[caster.aboard.on] : caster;
  return [...(from?.status === 'battlefield' ? [from] : []), ...shardsOf(state, caster.owner)];
}

registerAbility({
  id: FOLD_REALITY_ID,
  name: 'Fold Reality',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  canUse: (scenario, state, unit) =>
    isTzeentch(scenario, unit) &&
    (foldTargets(scenario, state, unit).length > 0 || maskedUnits(state, unit.owner).length > 0),
  resolve: ({ ctx, unit }) => askFoldMask(ctx, unit),
});

function askFoldMask(ctx: Ctx, caster: UnitState): void {
  const targets = foldTargets(ctx.scenario, ctx.s, caster);
  if (targets.length === 0) {
    askFoldSetUp(ctx, caster);
    return;
  }
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player: caster.owner,
    key: FOLD_MASK_KEY,
    title: 'Fold Reality',
    prompt: `Pick a unit wholly within ${FOLD_RANGE}" of ${caster.name} to set up in reserve masked by illusion, or none.`,
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [],
    data: { caster: caster.id },
  });
}

function answerFoldMask(ctx: Ctx, casterId: string, pick: string | undefined): void {
  const unit = ctx.s.units[casterId];
  if (!unit) return;
  const caster = castPoint(ctx.s, unit);
  if (pick) {
    const target = foldTargets(ctx.scenario, ctx.s, caster).find((u) => u.id === pick);
    if (!target) illegal(`Fold Reality: pick a unit wholly within ${FOLD_RANGE}" of the caster.`);
    mask(ctx, target);
    note(ctx, `Fold Reality: ${target.name} is set up in reserve masked by illusion.`);
  }
  askFoldSetUp(ctx, caster);
}

function askFoldSetUp(ctx: Ctx, caster: UnitState): void {
  const masked = maskedUnits(ctx.s, caster.owner);
  const anchors = foldAnchors(ctx.s, caster);
  if (masked.length === 0 || anchors.length === 0) return;
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player: caster.owner,
    key: FOLD_SET_KEY,
    title: 'Fold Reality',
    prompt: `Set up a unit masked by illusion wholly within ${FOLD_RANGE}" of ${caster.name} or a friendly Argent Shard and more than ${SET_UP_ENEMY_GAP}" from all enemy units, or none.`,
    options: masked.flatMap((m) =>
      anchors.map((a) => ({ id: `${m.id}>${a.id}`, label: `${m.name} by ${a.name}` })),
    ),
    min: 0,
    max: 1,
    defaults: [],
    data: { caster: caster.id },
  });
}

function answerFoldSetUp(ctx: Ctx, casterId: string, pick: string | undefined): void {
  const { s } = ctx;
  const by = s.units[casterId];
  if (!pick || !by) return;
  const caster = castPoint(s, by);
  const [unitId, anchorId] = pick.split('>');
  const unit = maskedUnits(s, caster.owner).find((u) => u.id === unitId);
  const anchor = foldAnchors(s, caster).find((u) => u.id === anchorId);
  if (!unit || !anchor) {
    illegal('Fold Reality: pick a masked unit, and the caster or a friendly Argent Shard.');
  }
  stateOf(s, caster.owner).rising = unit.id;
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_ENEMY_GAP,
    relocate: { kind: 'emerge', target: anchor.id, reach: FOLD_RANGE },
  });
}

/** A masked unit set up by Fold Reality or Transformed to Spawn is no longer masked. */
function settleRising(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const id = readState(s, player).rising;
  if (!id || placing(s, id)) return;
  const st = stateOf(s, player);
  delete st.rising;
  const unit = s.units[id];
  if (unit?.status !== 'battlefield') return;
  st.masked = (st.masked ?? []).filter((m) => m !== id);
  note(ctx, `${unit.name} is set up on the battlefield and is no longer masked by illusion.`);
}

// Transformed to Spawn (Lore of Change), Spell (6), Your Hero Phase: D3 mortal damage on a visible
// enemy unit within 18"; if any models are slain, a masked Chaos Spawn of Tzeentch can be set up in
// combat with the target and with no other enemy unit, asked once the damage is allocated (I568).

registerAbility({
  id: TRANSFORMED_TO_SPAWN_ID,
  name: 'Transformed to Spawn',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  canUse: tzeentchCaster,
  target: {
    side: 'enemy',
    range: LORE_ENEMY_RANGE,
    filter: (scenario, _state, _source, t) => isArmyUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target || target.status !== 'battlefield') return;
    const roll = rollD3(ctx, unit.owner, 'Transformed to Spawn');
    stateOf(ctx.s, unit.owner).spawn = {
      turn: turnSerial(ctx.s),
      target: target.id,
      caster: unit.id,
    };
    note(ctx, `Transformed to Spawn: ${plural(roll, 'mortal damage point')} on ${target.name}.`);
    inflictMortalDamage(ctx, target, roll, 'Transformed to Spawn');
  },
});

const isChaosSpawn = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).warscrollId === CHAOS_SPAWN_WARSCROLL;

/** Transformed to Spawn: once its damage is allocated, a masked Chaos Spawn if models were slain. */
function askSpawn(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const pending = readState(s, player).spawn;
  if (!pending) return;
  if (pending.turn !== turnSerial(s)) {
    delete stateOf(s, player).spawn;
    return;
  }
  const hit = ctx.events.find(
    (e) => e.t === 'damage' && e.unit === pending.target && e.source === 'Transformed to Spawn',
  );
  if (!hit || hit.t !== 'damage') return;
  delete stateOf(s, player).spawn;
  const target = s.units[pending.target]!;
  const spawns = maskedUnits(s, player).filter((u) => isChaosSpawn(scenario, u));
  if (hit.slain === 0 || target.status !== 'battlefield' || spawns.length === 0) return;
  pushPackChoice(ctx, {
    packId: TZEENTCH_PACK_ID,
    player,
    key: SPAWN_KEY,
    title: 'Transformed to Spawn',
    prompt: `Models of ${target.name} were slain. Set up a Chaos Spawn of Tzeentch masked by illusion in combat with ${target.name} and with no other enemy unit?`,
    options: spawns.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [spawns[0]!.id],
    data: { target: target.id },
  });
}

function answerSpawn(ctx: Ctx, player: PlayerId, targetId: string, pick: string | undefined) {
  const { scenario, s } = ctx;
  if (!pick) return;
  const spawn = maskedUnits(s, player).find((u) => u.id === pick && isChaosSpawn(scenario, u));
  const target = s.units[targetId];
  if (!spawn) illegal('Transformed to Spawn: pick a Chaos Spawn of Tzeentch masked by illusion.');
  if (target?.status !== 'battlefield') return;
  stateOf(s, player).rising = spawn.id;
  s.stack.push({
    t: 'place',
    unit: spawn.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: 0,
    relocate: { kind: 'duel', target: target.id },
  });
}

// Manifestations of Tzeentch: Summon Burning Sigil of Tzeentch (6), wholly within 18" and visible;
// Summon Daemonic Simulacrum (7), wholly within 12", visible, more than 9" from all enemy units;
// Summon Tome of Eyes (5), wholly within 18", visible, more than 9" from all enemy units. Each
// only while there is no friendly manifestation of that warscroll on the battlefield.

registerAbility({
  id: SUMMON_BURNING_SIGIL_ID,
  name: 'Summon Burning Sigil of Tzeentch',
  kind: 'summon',
  bsdata: true,
  castingValue: 6,
  canUse: tzeentchCaster,
  summonWarscrollId: BURNING_SIGIL_WARSCROLL,
  summonRange: 18,
  summonMinEnemyGap: 0,
});

registerAbility({
  id: SUMMON_DAEMONIC_SIMULACRUM_ID,
  name: 'Summon Daemonic Simulacrum',
  kind: 'summon',
  bsdata: true,
  castingValue: 7,
  canUse: tzeentchCaster,
  summonWarscrollId: DAEMONIC_SIMULACRUM_WARSCROLL,
  summonRange: 12,
  summonMinEnemyGap: 9,
});

registerAbility({
  id: SUMMON_TOME_OF_EYES_ID,
  name: 'Summon Tome of Eyes',
  kind: 'summon',
  bsdata: true,
  castingValue: 5,
  canUse: tzeentchCaster,
  summonWarscrollId: TOME_OF_EYES_WARSCROLL,
  summonRange: 18,
  summonMinEnemyGap: 9,
});

// Radiant Transmogrification (Burning Sigil of Tzeentch), Any Hero Phase, used in each hero phase:
// 2 dice, the Sigil's player picks one, and each unit within 9" takes that result's effect for the
// rest of the turn. Used at the start of each hero phase, or as soon as the Sigil is set up in one
// (I569).

const SIGIL_RESULTS: Record<number, string> = {
  1: 'no effect',
  2: 'heal friendly units (D3), D3 mortal damage on enemy units',
  3: 'heal friendly units (D3), D3 mortal damage on enemy units',
  4: 'friendly units can charge after running, enemy units cannot run',
  5: '+1 to hit for friendly units, -1 to hit for enemy units',
  6: '+1 to wound for friendly units, -1 to wound for enemy units',
};

registerAbility({
  id: RADIANT_TRANSMOGRIFICATION_ID,
  name: 'Radiant Transmogrification',
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff, unit) => {
    if (unit.id !== eff.targetUnit || eff.data?.result !== 4) return {};
    return eff.data.foe === true ? { cannotRun: true } : { runAndCharge: true };
  },
  effectModifiers: (eff, sit) => {
    if (sit.attacker.id !== eff.targetUnit) return [];
    const result = eff.data?.result;
    if (result !== 5 && result !== 6) return [];
    return [
      {
        stat: result === 5 ? 'hit' : 'wound',
        value: eff.data?.foe === true ? -1 : 1,
        source: 'Radiant Transmogrification',
      },
    ];
  },
});

const isBurningSigil = (scenario: Scenario, unit: UnitState): boolean =>
  !!unit.isManifestation && profileOf(scenario, unit).warscrollId === BURNING_SIGIL_WARSCROLL;

/** Radiant Transmogrification's targets: each other unit within 9" (not faction terrain). */
export function sigilTargets(scenario: Scenario, state: GameState, sigil: UnitState): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.id !== sigil.id &&
        u.status === 'battlefield' &&
        !isFactionTerrainUnit(scenario, u) &&
        unitsWithin(scenario, sigil, u, SIGIL_RANGE),
    );
}

/** Rolls the 2 dice for each Burning Sigil of `player` that has not used the ability this turn. */
function askSigil(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (s.phase !== 'hero') return;
  for (const sigil of unitsOf(s, player)) {
    if (
      !isBurningSigil(scenario, sigil) ||
      !onWarscroll(scenario, sigil, RADIANT_TRANSMOGRIFICATION_ID)
    ) {
      continue;
    }
    const turn = turnSerial(s);
    if (readState(s, player).sigil?.[sigil.id] === turn) continue;
    const st = stateOf(s, player);
    st.sigil = { ...st.sigil, [sigil.id]: turn };
    const dice = d6s(ctx, 2);
    ctx.events.push({ t: 'roll', player, label: 'Radiant Transmogrification', dice });
    const results = [...new Set(dice)].sort((a, b) => b - a);
    pushPackChoice(ctx, {
      packId: TZEENTCH_PACK_ID,
      player,
      key: SIGIL_KEY,
      title: 'Radiant Transmogrification',
      prompt: `${sigil.name} rolled ${dice.join(' and ')}. Pick either result for each unit within ${SIGIL_RANGE}" for the rest of the turn.`,
      options: results.map((r) => ({ id: String(r), label: `${r}: ${SIGIL_RESULTS[r]}` })),
      min: 1,
      max: 1,
      defaults: [String(results[0])],
      data: { sigil: sigil.id, dice: dice.join(',') },
    });
  }
}

function answerSigil(ctx: Ctx, sigilId: string, rolled: string, pick: string | undefined): void {
  const { scenario, s } = ctx;
  const sigil = s.units[sigilId];
  const result = Number(pick);
  if (!rolled.split(',').includes(String(result))) {
    illegal('Radiant Transmogrification: pick one of the two dice.');
  }
  if (!sigil || sigil.status !== 'battlefield') return;
  const targets = sigilTargets(scenario, s, sigil);
  const friends = targets.filter((u) => u.owner === sigil.owner && isTzeentch(scenario, u));
  const foes = targets.filter((u) => u.owner !== sigil.owner);
  note(ctx, `Radiant Transmogrification: ${result}, ${SIGIL_RESULTS[result]}.`);
  if (result === 2 || result === 3) {
    for (const u of friends) {
      const heal = rollD3(ctx, sigil.owner, `Radiant Transmogrification: heal ${u.name}`);
      healUnit(ctx, u, heal, 'Radiant Transmogrification');
    }
    for (const u of foes) {
      const dmg = rollD3(ctx, sigil.owner, `Radiant Transmogrification on ${u.name}`);
      inflictMortalDamage(ctx, u, dmg, 'Radiant Transmogrification');
    }
    return;
  }
  if (result < 4) return;
  for (const u of [...friends, ...foes]) {
    addEffect(s, {
      id: RADIANT_TRANSMOGRIFICATION_ID,
      name: `Radiant Transmogrification (${result})`,
      sourceUnit: sigil.id,
      targetUnit: u.id,
      owner: sigil.owner,
      expires: 'turn',
      data: { result, foe: u.owner !== sigil.owner },
    });
  }
}

// Jaws of Fate (Daemonic Simulacrum), Passive: +2 Attacks to its Snapping Jaws for each fate point
// you have.

registerAbility({
  id: JAWS_OF_FATE_ID,
  name: 'Jaws of Fate',
  kind: 'passive',
  bsdata: true,
  weaponFor: (unit, weapon, _scenario, state) => {
    const fate = fatePoints(state, unit.owner);
    if (weapon.id !== SNAPPING_JAWS_ID || fate === 0) return weapon;
    return {
      ...weapon,
      attacks: { ...weapon.attacks, plus: weapon.attacks.plus + JAWS_PER_FATE * fate },
    };
  },
});

// Compendium of Darkness (Tome of Eyes), Your Hero Phase: a visible friendly Disciples of Tzeentch
// Wizard within 3" can at once cast a spell from the Lore of Change or the Lore of Fate, which does
// not count towards the spells it can cast this phase (I570).

registerAbility({
  id: COMPENDIUM_OF_DARKNESS_ID,
  name: 'Compendium of Darkness',
  kind: 'activated',
  bsdata: true,
});

/** Compendium of Darkness's targets: visible friendly Disciples of Tzeentch Wizards within 3". */
export function compendiumTargets(scenario: Scenario, state: GameState, tome: UnitState) {
  if (tome.status !== 'battlefield') return [];
  return unitsOf(state, tome.owner).filter(
    (u) =>
      u.id !== tome.id &&
      isTzeentch(scenario, u) &&
      (profileOf(scenario, u).wizard ?? 0) > 0 &&
      !u.miscast &&
      unitsWithin(scenario, tome, u, COMPENDIUM_RANGE) &&
      seenBy(scenario, state, tome, u),
  );
}

function compendiumOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit.owner, decision, 'hero')) return [];
  if (!onWarscroll(scenario, unit, COMPENDIUM_OF_DARKNESS_ID)) return [];
  if (usedThisPhase(state, unit, COMPENDIUM_OF_DARKNESS_ID)) return [];
  const targets = compendiumTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: COMPENDIUM_OF_DARKNESS_ID,
      name: 'Compendium of Darkness',
      kind: 'activated',
      targets,
    },
  ];
}

function useCompendium(ctx: Ctx, tomeId: string, targetId: string | undefined): void {
  const { scenario, s } = ctx;
  const tome = s.units[tomeId];
  const decision: Decision = { kind: 'main', player: s.active, phase: s.phase };
  const option = tome ? compendiumOption(scenario, s, tome, decision)[0] : undefined;
  if (!tome || option?.t !== 'ability') illegal('Compendium of Darkness cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal(`Compendium of Darkness: pick a visible friendly Wizard within ${COMPENDIUM_RANGE}".`);
  }
  markPhaseUsed(s, tome, COMPENDIUM_OF_DARKNESS_ID);
  const target = s.units[targetId]!;
  note(
    ctx,
    `Compendium of Darkness: ${target.name} can cast a spell from the Lore of Change or the Lore of Fate now.`,
  );
  s.stack.push({
    t: 'magicalIntervention',
    unit: target.id,
    free: 'Compendium of Darkness',
    spells: [...LORE_OF_CHANGE_IDS, ...LORE_OF_FATE_IDS],
    uncounted: true,
  });
}

/** DT7: the manifestations' abilities in the hero phase. */
function dt7Options(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!unit.isManifestation) return [];
  return compendiumOption(scenario, state, unit, decision);
}

// ─── The extension ────────────────────────────────────────────────────────────────

/** `abilityId#suffix` (an amount or a choice offered as a reaction). */
export function splitId(id: string): [string, string | undefined] {
  const i = id.indexOf('#');
  return i < 0 ? [id, undefined] : [id.slice(0, i), id.slice(i + 1)];
}

export const DISCIPLES_OF_TZEENTCH_EXTENSION: EngineExtension = {
  packId: TZEENTCH_PACK_ID,
  factions: [TZEENTCH_FACTION],
  initArmy(_scenario, state) {
    return { fate: 0, objNow: controllers(state) };
  },
  startOfRound(ctx, player) {
    askDeployment(ctx, player);
  },
  startOfTurn(ctx, player) {
    snapshotObjectives(ctx, player);
    useConquest(ctx, player);
    askEnding(ctx, player);
    askAllBelongs(ctx, player);
  },
  startOfPhase(ctx, player) {
    askHideous(ctx, player);
    askRetinue(ctx, player);
    askSigil(ctx, player);
  },
  endOfRound(ctx, player) {
    destroyMasked(ctx, player);
  },
  turnEndChoices(ctx, player) {
    useFateSlicer(ctx, player);
    arcaneAbsorption(ctx, player);
    lingeringBurns(ctx, player);
    keeperOfThePandaemonium(ctx, player);
  },
  afterAction(ctx, player) {
    notePriority(ctx, player);
    earnFate(ctx, player);
    settleSmoke(ctx, player);
    settleShard(ctx, player);
    settleHideous(ctx, player);
    settleSummoner(ctx, player);
    settleDaemons(ctx, player);
    settleRetinue(ctx, player);
    settleScorched(ctx, player);
    comethTheHour(ctx, player);
    settleEnding(ctx, player, false);
    recordSlain(ctx, player);
    arcaneSacrifice(ctx, player);
    settleFuel(ctx, player);
    wavesOfMutation(ctx, player);
    ensureWarscrollEffects(ctx, player);
    recordAbsorbed(ctx, player);
    recordQuarry(ctx, player);
    settleDevotion(ctx, player);
    settleBrimstone(ctx, player);
    recordHeld(ctx, player);
    recordImprisonment(ctx, player);
    settleBeacon(ctx, player);
    settleBond(ctx, player);
    recordShots(ctx, player);
    settleDrawn(ctx, player);
    settleRising(ctx, player);
    keepHaze(ctx, player);
    twistOfFate(ctx, player);
  },
  afterActionChoices(ctx, player) {
    planningChoice(ctx, player);
    askHunger(ctx, player);
    askSpawn(ctx, player);
    // Radiant Transmogrification: a Burning Sigil set up in a hero phase uses it at once.
    if (ctx.s.stack.length === 0) askSigil(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...smokeUnitOption(scenario, state, unit, decision),
      ...focusOption(state, unit, decision),
      ...duplicationOptions(scenario, state, unit, decision),
      ...summonerOption(scenario, state, unit, decision),
      ...heroOptions(scenario, state, unit, decision),
      ...dt6Options(scenario, state, unit, decision),
      ...dt6bOptions(scenario, state, unit, decision),
      ...dt6dOptions(scenario, state, unit, decision),
      ...dt7Options(scenario, state, unit, decision),
    ];
  },
  endOfPhaseOptions(scenario, state, player) {
    return [
      ...smokeReactions(scenario, state, player),
      ...heroReactions(scenario, state, player),
      ...dt6Reactions(scenario, state, player),
      ...dt6bReactions(scenario, state, player),
      ...dt6dReactions(scenario, state, player),
    ];
  },
  endOfMovementOptions(scenario, state, player) {
    return [
      ...duplicationReactions(scenario, state, player),
      ...destinyReactions(scenario, state, player),
    ];
  },
  startOfCombatOptions(scenario, state, player) {
    return [
      ...spellSwordOptions(scenario, state, player),
      ...imbuedOptions(scenario, state, player),
      ...witOptions(scenario, state, player),
      ...predictableOptions(scenario, state, player),
    ];
  },
  ownChargeOptions(scenario, state, charger) {
    return battleOptions(scenario, state, charger);
  },
  useAbility(ctx, action: Extract<Action, { t: 'ability' }>) {
    const [id, suffix] = splitId(action.abilityId);
    switch (id) {
      case SMOKE_AND_MIRRORS_ID:
        useSmoke(ctx, action.unit, action.target);
        return true;
      case MAGICAL_FOCUS_ID:
        useFocus(ctx, action.unit);
        return true;
      case SORCEROUS_DUPLICATION_ID:
        useDuplication(ctx, action.unit, action.choice ?? suffix);
        return true;
      case DESTINED_FOR_BATTLE_ID:
        useBattle(ctx, action.unit, Number(suffix));
        return true;
      case SILVER_SUMMONER_ID:
        useSilverSummoner(ctx, action.unit, action.target);
        return true;
      case GRAND_ILLUSIONIST_ID:
        useIllusionist(ctx, action.unit);
        return true;
      case DEVOLVING_AURA_ID:
        useDevolving(ctx, action.unit, action.target);
        return true;
      case DEFIANT_SUPREMACY_ID:
        useDefiant(ctx, action.unit);
        return true;
      case SUMMON_DAEMONS_ID:
        useSummonDaemons(ctx, action.unit, action.target);
        return true;
      case LONG_IN_THE_PLANNING_ID:
        usePlanning(ctx, action.unit, action.target);
        return true;
      case WITH_SPELL_AND_SWORD_ID:
        useSpellSword(ctx, action.unit);
        return true;
      case DRIVEN_BY_DESTINY_ID:
        useDestiny(ctx, action.unit);
        return true;
      case FUEL_FOR_THE_FLAMES_ID:
        useFuel(ctx, action.unit, action.target);
        return true;
      case FIERY_DEATH_ID:
        useFiery(ctx, action.unit, action.target);
        return true;
      case IMPERILLING_SLASHES_ID:
        useSlashes(ctx, action.unit, action.target);
        return true;
      case IMBUED_WITH_ARCANE_FIRE_ID:
        useImbued(ctx, action.unit, action.target);
        return true;
      case AVIAN_SWIFTNESS_ID:
        useAvian(ctx, action.unit, action.target);
        return true;
      case WIT_OF_BEASTS_ID:
        useWit(ctx, action.unit, action.target);
        return true;
      case WRATH_OF_THE_THAUMATURGE_ID:
        useWrath(ctx, action.unit, action.target);
        return true;
      case ALL_TOO_PREDICTABLE_ID:
        usePredictable(ctx, action.unit, action.choice ?? suffix);
        return true;
      case DESTINED_QUARRY_ID:
        useQuarry(ctx, action.unit, action.target);
        return true;
      case CHOSEN_BY_THE_STONE_ID:
        useChosen(ctx, action.unit, action.target);
        return true;
      case WEAPON_CURSE_ID:
        useCurse(ctx, action.unit, action.target);
        return true;
      case SCROLLS_OF_SORCERY_ID:
        useScrolls(ctx, action.unit);
        return true;
      case CAPRICIOUS_WYRDFLAME_ID:
        useWyrdflame(ctx, action.unit, action.target);
        return true;
      case UNNATURAL_HEAT_ID:
        useHeat(ctx, action.unit, action.target);
        return true;
      case HEART_OF_THE_INFERNO_ID:
        useHeart(ctx, action.unit, action.targets ?? (action.target ? [action.target] : []));
        return true;
      case DRAWN_TO_MAGIC_ID:
        useDrawn(ctx, action.unit, action.target);
        return true;
      case POWER_LEECH_ID:
        useLeech(ctx, action.unit);
        return true;
      case COMPENDIUM_OF_DARKNESS_ID:
        useCompendium(ctx, action.unit, action.target);
        return true;
      default:
        return false;
    }
  },
  onChoice(ctx, frame, ids) {
    switch (frame.key) {
      case ILLUSIONS_KEY:
        useIllusions(ctx, frame.player, ids);
        return;
      case SIMULACRUM_KEY:
        if (ids[0] === 'yes') useSimulacrum(ctx, frame.player);
        return;
      case SERVE_KEY:
        answerServe(ctx, frame.player, String(frame.data?.unit ?? ''), ids[0] ?? '0');
        return;
      case ENDING_KEY:
        useEnding(ctx, frame.player, ids[0]);
        return;
      case HIDEOUS_KEY:
        useHideous(ctx, frame.player, ids[0]);
        return;
      case RETINUE_KEY:
        useRetinue(ctx, frame.player, ids[0]);
        return;
      case PLANNING_KEY:
        answerPlanning(ctx, String(frame.data?.unit ?? ''), ids[0]);
        return;
      case FIERY_KEY:
        answerFiery(ctx, String(frame.data?.unit ?? ''), ids);
        return;
      case ALL_BELONGS_KEY:
        useAllBelongs(ctx, frame.player, ids[0]);
        return;
      case HUNGER_KEY:
        if (ids[0] === 'move') {
          useHunger(ctx, String(frame.data?.unit ?? ''), String(frame.data?.caster ?? ''));
        }
        return;
      case FOLD_MASK_KEY:
        answerFoldMask(ctx, String(frame.data?.caster ?? ''), ids[0]);
        return;
      case FOLD_SET_KEY:
        answerFoldSetUp(ctx, String(frame.data?.caster ?? ''), ids[0]);
        return;
      case SPAWN_KEY:
        answerSpawn(ctx, frame.player, String(frame.data?.target ?? ''), ids[0]);
        return;
      case SIGIL_KEY:
        answerSigil(ctx, String(frame.data?.sigil ?? ''), String(frame.data?.dice ?? ''), ids[0]);
        return;
    }
  },
};

registerExtension(DISCIPLES_OF_TZEENTCH_EXTENSION);

// ─── DT8: the NPC plays Disciples of Tzeentch ─────────────────────────────────────

/** Fate points the NPC keeps back for Destined to Serve when it spends some on a roll (I571). */
export const NPC_FATE_RESERVE = 1;
/** Destined Arcana: the NPC buys its casting roll down to this on the dice (I571). */
export const NPC_ARCANA_DICE = 6;
/** Destined for Battle: the NPC buys its charge roll down to this on the dice (I571). */
export const NPC_BATTLE_DICE = 7;
/** Destined to Serve: the most fate points the NPC spends to save a unit that is not a Hero. */
export const NPC_SERVE_MAX = 3;
/** Smoke and Mirrors and Fold Reality rescue a unit in combat with at most this share left. */
export const NPC_RESCUE_SHARE = 0.5;
/** Long in the Planning: an enemy unit this close to the target may charge it (I573). */
export const NPC_PLANNING_THREAT = 12;

/** Abilities the NPC leaves alone, or uses only through its own rules below (I571 to I574). */
const NPC_OWN_RULES: readonly string[] = [
  ARCH_DECEIVER_ID,
  SMOKE_AND_MIRRORS_ID,
  SORCEROUS_DUPLICATION_ID,
  MAGICAL_FOCUS_ID,
  DESTINED_FOR_BATTLE_ID,
  LONG_IN_THE_PLANNING_ID,
  FUEL_FOR_THE_FLAMES_ID,
  GRAND_ILLUSIONIST_ID,
];

export const npcPoints = (scenario: Scenario, unit: UnitState): number =>
  profileOf(scenario, unit).points ?? 0;

export const npcByPoints =
  (scenario: Scenario) =>
  (a: UnitState, b: UnitState): number =>
    npcPoints(scenario, b) - npcPoints(scenario, a) || (a.id < b.id ? -1 : 1);

/** The health a unit started with: its models' Health. */
const startHealth = (scenario: Scenario, unit: UnitState): number =>
  unit.models.length * profileOf(scenario, unit).health;

/** True when one of the unit's models contests an objective. */
function npcContests(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return unit.models.some((m, i) => m.alive && contestedObjective(scenario, unit, i, state));
}

/** The gap from `unit` to the nearest enemy army unit on the battlefield. */
function npcEnemyGap(scenario: Scenario, state: GameState, unit: UnitState): number {
  let gap = Infinity;
  for (const e of unitsOf(state, opponent(unit.owner))) {
    if (!isArmyUnit(scenario, e)) continue;
    gap = Math.min(gap, unitDistance(scenario, unit, e));
  }
  return gap;
}

/**
 * A unit the NPC rescues with Smoke and Mirrors or Fold Reality: in combat, with half its health
 * or less left, before the fifth round (a masked unit is destroyed at its end) (I572).
 */
function npcNeedsRescue(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    state.round < MASKED_DESTROYED_ROUND &&
    unit.status === 'battlefield' &&
    inCombat(scenario, state, unit) &&
    healthLeft(scenario, unit) <= startHealth(scenario, unit) * NPC_RESCUE_SHARE
  );
}

/** How much the NPC wants `target` for an ability: enemy points; a friend in combat first. */
export function npcTargetScore(scenario: Scenario, state: GameState, player: PlayerId, id: string) {
  const target = state.units[id];
  if (!target) return 0;
  const pts = npcPoints(scenario, target);
  if (target.owner !== player || target.status !== 'battlefield') return pts;
  return (inCombat(scenario, state, target) ? 100000 : 0) + pts;
}

function npcBest(scenario: Scenario, state: GameState, player: PlayerId, ids: readonly string[]) {
  return [...ids].sort(
    (a, b) =>
      npcTargetScore(scenario, state, player, b) - npcTargetScore(scenario, state, player, a) ||
      (a < b ? -1 : 1),
  )[0];
}

/** The masked unit worth the most points among `ids`. */
function npcMaskedPick(scenario: Scenario, state: GameState, ids: readonly string[]) {
  return ids
    .map((id) => state.units[id])
    .filter((u): u is UnitState => !!u)
    .sort(npcByPoints(scenario))[0];
}

/**
 * Eldritch Illusions (I573): the NPC masks the unit that carries Bound Retinue (the Fatemaster),
 * which brings itself and one other masked unit back in the movement phase, wherever it likes more
 * than 9" from the enemy; nothing without one.
 */
export function npcIllusionPicks(
  scenario: Scenario,
  state: GameState,
  ids: readonly string[],
): string[] {
  const leader = ids
    .map((id) => state.units[id]!)
    .filter((u) => carries(scenario, u, BOUND_RETINUE_ID))
    .sort(npcByPoints(scenario))[0];
  // The Changeling casts from reserve (Arch-Deceiver) and is safe there.
  const deceiver = NPC_MASKS.changeling
    ? ids.find((id) => onWarscroll(scenario, state.units[id]!, ARCH_DECEIVER_ID))
    : undefined;
  return [...(leader ? [leader.id] : []), ...(deceiver ? [deceiver] : [])];
}

/** Which units the NPC masks at deployment, for measuring it. */
export const NPC_MASKS = { changeling: true };

/**
 * Destined to Serve (I571): the fate points that keep the unit from being destroyed by the damage
 * waiting for it, when it has that many (at most 3 for a unit that is not a Hero); else none.
 */
export function npcServeSpend(
  scenario: Scenario,
  unit: UnitState,
  amount: number,
  fate: number,
): number {
  const left = healthLeft(scenario, unit);
  if (amount < left) return 0;
  const n = amount - left + 1;
  if (n > fate || (!hasKeyword(scenario, unit, 'HERO') && n > NPC_SERVE_MAX)) return 0;
  return n;
}

/**
 * Destined Arcana (I571): before the roll, the fate points that let the casting roll succeed on
 * 6 or more on the dice, while 1 fate point is left over for Destined to Serve; else none.
 */
export function npcArcanaSpend(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  abilityId: string,
): number {
  const cv = getAbility(abilityId)?.castingValue;
  if (cv === undefined) return 0;
  const bonus = unitGrants(scenario, state, caster).castingRollBonus ?? 0;
  const n = cv - bonus - NPC_ARCANA_DICE;
  return n >= 1 && n <= fatePoints(state, caster.owner) - NPC_FATE_RESERVE ? n : 0;
}

/**
 * Destined for Battle (I571): before the roll, the fate points that let the charge reach the
 * nearest enemy unit on 7 or more, while 1 fate point is left over; else none.
 */
export function npcBattleSpend(scenario: Scenario, state: GameState, charger: UnitState): number {
  const gap = npcEnemyGap(scenario, state, charger);
  if (!Number.isFinite(gap)) return 0;
  const roll = Math.max(2, Math.ceil(gap - CHARGE_END_RANGE - 1e-9));
  const n = roll - NPC_BATTLE_DICE;
  return n >= 1 && n <= fatePoints(state, charger.owner) - NPC_FATE_RESERVE ? n : 0;
}

/**
 * Radiant Transmogrification (I574): the result worth the most for the units within 9" of the
 * Sigil: on a 2 or 3, 2 for each enemy unit (D3 mortal damage) and 1 for each hurt friendly unit;
 * on a 4, a half for each friendly unit out of combat in your turn (it can run and charge), or each
 * enemy one in theirs; on a 5 or 6, 1 for each unit there in combat or within 12" of an enemy.
 * The higher dice on a tie.
 */
export function npcSigilPick(
  scenario: Scenario,
  state: GameState,
  sigil: UnitState,
  results: readonly number[],
): number {
  const targets = sigilTargets(scenario, state, sigil);
  const friends = targets.filter((u) => u.owner === sigil.owner && isTzeentch(scenario, u));
  const foes = targets.filter((u) => u.owner !== sigil.owner);
  const busy = (u: UnitState) =>
    inCombat(scenario, state, u) || npcEnemyGap(scenario, state, u) <= 12;
  const value = (r: number): number => {
    if (r === 2 || r === 3) {
      return (
        foes.filter((u) => isArmyUnit(scenario, u)).length * 2 +
        friends.filter((u) => u.damage > 0).length
      );
    }
    if (r === 4) {
      const own = state.active === sigil.owner;
      return (own ? friends : foes).filter((u) => !inCombat(scenario, state, u)).length * 0.5;
    }
    if (r === 5 || r === 6) return [...friends, ...foes].filter(busy).length;
    return 0;
  };
  return [...results].sort((a, b) => value(b) - value(a) || b - a)[0]!;
}

/**
 * Wyrdflame Haze is worth it: a unit set up this turn (or a masked Bound Retinue to come), and
 * enemy shooting or spells to hide from (I572).
 */
function npcHazeWorth(scenario: Scenario, state: GameState, player: PlayerId): boolean {
  const anchor = unitsOf(state, player).some(
    (u) => u.setUpThisTurn && isTzeentch(scenario, u) && !isFactionTerrainUnit(scenario, u),
  );
  const retinue =
    state.active === player &&
    state.phase === 'hero' &&
    !armyUsed(state, player, BOUND_RETINUE_ID) &&
    maskedUnits(state, player).some((u) => carries(scenario, u, BOUND_RETINUE_ID));
  if (!anchor && !retinue) return false;
  return unitsOf(state, opponent(player)).some((u) => {
    if (!isArmyUnit(scenario, u)) return false;
    const p = profileOf(scenario, u);
    return (p.wizard ?? 0) > 0 || p.weapons.some((w) => w.kind === 'ranged');
  });
}

/** Fold Reality is worth it: a unit to rescue by the caster, or a masked unit to bring back (I572). */
function npcFoldWorth(scenario: Scenario, state: GameState, caster: UnitState): boolean {
  if (foldTargets(scenario, state, caster).some((u) => npcNeedsRescue(scenario, state, u))) {
    return true;
  }
  return maskedUnits(state, caster.owner).length > 0 && foldAnchors(state, caster).length > 0;
}

/** The first Wizard of `player` that casts spell `id` now, given `worth` for its caster. */
function npcCast(
  engine: Engine,
  state: GameState,
  casters: readonly UnitState[],
  id: string,
  worth: (caster: UnitState) => boolean,
): Action | null {
  for (const unit of casters) {
    const option = engine
      .unitOptions(state, unit.id)
      .find((o) => o.t === 'ability' && o.abilityId === id);
    if (option?.t !== 'ability' || !worth(unit)) continue;
    const action: Action = { t: 'ability', unit: unit.id, abilityId: id };
    try {
      engine.apply(state, action);
    } catch {
      continue;
    }
    return action;
  }
  return null;
}

/** Fold Reality, then Wyrdflame Haze, when they help (a free cast too: Compendium of Darkness). */
function npcLoreSpells(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  casters: readonly UnitState[],
): Action | null {
  const { scenario } = engine;
  return (
    npcCast(engine, state, casters, FOLD_REALITY_ID, (c) => npcFoldWorth(scenario, state, c)) ??
    npcCast(engine, state, casters, WYRDFLAME_HAZE_ID, () => npcHazeWorth(scenario, state, player))
  );
}

/** Magical Focus once no summon is left to cast and a Wizard has a spell with a target (I572). */
function npcFocus(engine: Engine, state: GameState, player: PlayerId, d: Decision): Action | null {
  const { scenario } = engine;
  const shard = shardsOf(state, player).find((u) => focusOption(state, u, d).length > 0);
  if (!shard) return null;
  let spell = false;
  for (const unit of unitsOf(state, player)) {
    if ((profileOf(scenario, unit).wizard ?? 0) === 0 || !isTzeentch(scenario, unit)) continue;
    for (const o of engine.unitOptions(state, unit.id)) {
      if (o.t !== 'ability') continue;
      if (o.kind === 'summon') return null;
      if (o.kind === 'spell' && o.targets.length > 0) spell = true;
    }
  }
  return spell ? { t: 'ability', unit: shard.id, abilityId: MAGICAL_FOCUS_ID } : null;
}

/** Fuel for the Flames' target: the friendly unit likeliest to be destroyed this turn. */
function npcFuelTarget(scenario: Scenario, state: GameState, ids: readonly string[]) {
  const score = (u: UnitState) =>
    (inCombat(scenario, state, u) ? 0 : 1000) + healthLeft(scenario, u);
  return ids
    .map((id) => state.units[id]!)
    .sort((a, b) => score(a) - score(b) || (a.id < b.id ? -1 : 1))[0]?.id;
}

/** Long in the Planning's target: an Arcanite unit an enemy unit can charge, the most points (I573). */
function npcPlanningTarget(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  ids: readonly string[],
) {
  if (state.round >= MASKED_DESTROYED_ROUND) return undefined;
  if (fatePoints(state, player) < PLANNING_COST + NPC_FATE_RESERVE) return undefined;
  return ids
    .map((id) => state.units[id]!)
    .filter((u) => npcEnemyGap(scenario, state, u) <= NPC_PLANNING_THREAT)
    .sort(npcByPoints(scenario))[0]?.id;
}

/** Whether the NPC uses a pack ability by its general rule now (the others' own rules aside). */
function npcGeneralUse(scenario: Scenario, state: GameState, unit: UnitState, id: string): boolean {
  if (NPC_OWN_RULES.includes(splitId(id)[0])) return false;
  if (getAbility(id)?.rollReaction) return false;
  if (id === DEFIANT_SUPREMACY_ID) {
    return inCombat(scenario, state, unit) || npcEnemyGap(scenario, state, unit) <= 12;
  }
  if (id === POWER_LEECH_ID) return healthLeft(scenario, unit) > 3;
  return true;
}

/** The action for a pack option by the general rule: its best target(s), friendly in combat first. */
function npcGeneralAction(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  unit: string,
  abilityId: string,
  targets: readonly string[],
  maxTargets = 1,
  choice?: string,
): Action | null {
  const base = {
    t: 'ability' as const,
    unit,
    abilityId,
    ...(choice !== undefined ? { choice } : {}),
  };
  let ids = targets;
  // Avian Swiftness helps a unit out of combat (it can then run and charge).
  if (abilityId === AVIAN_SWIFTNESS_ID) {
    ids = ids.filter((id) => !inCombat(scenario, state, state.units[id]!));
  }
  if (targets.length === 0) return base;
  if (ids.length === 0) return null;
  if (maxTargets > 1) {
    const ranked = [...ids].sort(
      (a, b) =>
        npcTargetScore(scenario, state, player, b) - npcTargetScore(scenario, state, player, a) ||
        (a < b ? -1 : 1),
    );
    return { ...base, targets: ranked.slice(0, maxTargets) };
  }
  return { ...base, target: npcBest(scenario, state, player, ids)! };
}

/**
 * The NPC's own set-up for a unit of `player` that one of the army's abilities sets up (I573): a
 * second Argent Shard (Silver Simulacrum, Sorcerous Duplication), the masked unit Smoke and Mirrors
 * swaps in, and the unit Silver Summoner or Summon Daemons of Tzeentch brings back; searched around
 * the unit or units it must be set up by (else over the battlefield), the legal spot nearest the
 * enemy, or null (no room: the baseline NPC's set-up passes).
 */
function npcSpot(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const frame = state.stack[state.stack.length - 1];
  if (frame?.t !== 'place') return null;
  const unit = state.units[frame.unit];
  if (!unit || unit.owner !== player) return null;
  const st = readState(state, player);
  const kind = frame.reason === 'relocate' ? frame.relocate?.kind : undefined;
  const shard = kind === 'terrainSetUp' && isArgentShard(unit);
  const smoke = kind === 'maw' && st.smoke?.substitute === unit.id;
  const returning =
    frame.reason === 'replacement' &&
    (st.summoned?.unit === unit.id || st.daemons?.unit === unit.id);
  if (!shard && !smoke && !returning) return null;
  const anchors: { id: string; reach: number }[] = [];
  if (returning) {
    const near = frame.replacement?.near;
    for (const id of near?.units ?? []) anchors.push({ id, reach: near!.range });
  } else if (frame.relocate?.target) {
    anchors.push({ id: frame.relocate.target, reach: frame.relocate.reach ?? DUPLICATION_RANGE });
  }
  const { width, height } = scenario.battlefield;
  const points: { x: number; y: number }[] = [];
  for (const { id, reach } of anchors) {
    const around = state.units[id];
    if (!around) continue;
    const c = unitCentre(around);
    points.push(c);
    for (let r = 1; r <= reach; r += 1) {
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        points.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
      }
    }
  }
  if (anchors.length === 0) {
    for (let x = 2; x < width; x += 2) for (let y = 2; y < height; y += 2) points.push({ x, y });
  }
  const foes = unitsOf(state, opponent(player)).filter((u) => isArmyUnit(scenario, u));
  const gap = (p: { x: number; y: number }) =>
    foes.reduce((m, u) => {
      const c = unitCentre(u);
      return Math.min(m, Math.hypot(c.x - p.x, c.y - p.y));
    }, Infinity);
  const ranked = points
    .filter((p) => p.x > 0 && p.y > 0 && p.x < width && p.y < height)
    .map((p) => ({ p, g: gap(p) }))
    .sort((a, b) => a.g - b.g);
  for (const { p } of ranked) {
    for (const facing of [0, 90]) {
      const placement = formPlacement(scenario, unit, p, facing);
      if (engine.checkPlacement(state, placement).length === 0) return { t: 'place', placement };
    }
  }
  return null;
}

/**
 * True when `action` is legal, every unit it has the NPC set up (see `npcSpot`) finds a spot, and
 * the same option is not offered again afterwards: so that the NPC never takes an ability that
 * then lapses and is offered again, over and over.
 */
export function npcTakes(engine: Engine, state: GameState, action: Action): boolean {
  if (action.t !== 'ability') return false;
  const player = state.units[action.unit]?.owner;
  if (player === undefined) return false;
  try {
    let next = engine.apply(state, action).state;
    for (let i = 0; i < 4; i++) {
      const frame = next.stack[next.stack.length - 1];
      if (frame?.t !== 'place' || next.units[frame.unit]?.owner !== player) break;
      if (frame.reason !== 'relocate' && frame.reason !== 'replacement') break;
      const spot = npcSpot(engine, next, player);
      if (!spot) {
        // A set-up the NPC leaves to the baseline: fine, unless it is one of its own.
        if (npcOwnSetUp(next, player, frame.unit)) return false;
        break;
      }
      next = engine.apply(next, spot).state;
    }
    return !engine
      .unitOptions(next, action.unit)
      .some(
        (o) =>
          o.t === 'ability' &&
          o.abilityId === action.abilityId &&
          (o.choice ?? '') === (action.choice ?? ''),
      );
  } catch {
    return false;
  }
}

/** True when the unit is one that `npcSpot` sets up (it found no room for it). */
function npcOwnSetUp(state: GameState, player: PlayerId, unitId: string): boolean {
  const st = readState(state, player);
  const unit = state.units[unitId];
  return (
    (!!unit && isArgentShard(unit)) ||
    st.smoke?.substitute === unitId ||
    st.summoned?.unit === unitId ||
    st.daemons?.unit === unitId
  );
}

/** The army's own options in its turn (`main`): the pack's, then its spells. */
function npcMain(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  d: Extract<Decision, { kind: 'main' }>,
): Action | null {
  const { scenario } = engine;
  const top = state.stack[state.stack.length - 1];
  // A free cast (Compendium of Darkness, With Spell and Sword) or Magical Intervention.
  if (top?.t === 'magicalIntervention') {
    const caster = state.units[top.unit];
    return caster ? npcLoreSpells(engine, state, player, [caster]) : null;
  }
  if (state.stack.length !== 0 || state.active !== player) return null;
  const units = unitsOf(state, player);
  if (d.phase === 'hero') {
    // Smoke and Mirrors: a unit in combat with half its health or less swaps with a masked one.
    for (const unit of units) {
      const option = smokeUnitOption(scenario, state, unit, d)[0];
      if (option?.t !== 'ability' || !npcNeedsRescue(scenario, state, unit)) continue;
      const sub = npcMaskedPick(scenario, state, option.targets);
      if (!sub) continue;
      const action: Action = {
        t: 'ability',
        unit: unit.id,
        abilityId: SMOKE_AND_MIRRORS_ID,
        target: sub.id,
      };
      if (npcTakes(engine, state, action)) return action;
    }
    for (const unit of units) {
      for (const option of dt6Options(scenario, state, unit, d)) {
        if (option.t !== 'ability' || option.abilityId !== FUEL_FOR_THE_FLAMES_ID) continue;
        const target = npcFuelTarget(scenario, state, option.targets);
        const action: Action = {
          t: 'ability',
          unit: unit.id,
          abilityId: FUEL_FOR_THE_FLAMES_ID,
          ...(target ? { target } : {}),
        };
        if (target && npcTakes(engine, state, action)) return action;
      }
    }
  }
  if (d.phase === 'movement') {
    for (const shard of shardsOf(state, player)) {
      if (!duplicationChoices(scenario, state, shard).includes(DUPLICATE)) continue;
      const action: Action = {
        t: 'ability',
        unit: shard.id,
        abilityId: SORCEROUS_DUPLICATION_ID,
        choice: DUPLICATE,
      };
      if (npcTakes(engine, state, action)) return action;
    }
  }
  for (const unit of units) {
    if (unit.status !== 'battlefield') continue;
    for (const option of DISCIPLES_OF_TZEENTCH_EXTENSION.unitOptions!(scenario, state, unit, d)) {
      if (option.t !== 'ability' || !npcGeneralUse(scenario, state, unit, option.abilityId))
        continue;
      const action = npcGeneralAction(
        scenario,
        state,
        player,
        unit.id,
        option.abilityId,
        option.targets,
        option.maxTargets,
        option.choice,
      );
      if (action && npcTakes(engine, state, action)) return action;
    }
  }
  if (d.phase !== 'hero') return null;
  const wizards = units.filter(
    (u) => isTzeentch(scenario, u) && (profileOf(scenario, u).wizard ?? 0) > 0,
  );
  return npcLoreSpells(engine, state, player, wizards) ?? npcFocus(engine, state, player, d);
}

/** The army's reactions: the fate abilities, the rescue swaps and the free "any phase" abilities. */
function npcReaction(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  options: readonly ReactionOption[],
): Action | null {
  const { scenario } = engine;
  for (const o of options) {
    if (o.ability !== 'pack' || !o.abilityId || !o.unit) continue;
    const unit = state.units[o.unit];
    if (!unit || unit.owner !== player) continue;
    const [id, suffix] = splitId(o.abilityId);
    const targets = o.targets ?? [];
    let action: Action | null = null;
    switch (id) {
      case DESTINED_ARCANA_ID: {
        const frame = state.stack[state.stack.length - 2];
        if (frame?.t !== 'castReact') break;
        const n = npcArcanaSpend(scenario, state, unit, frame.action.abilityId);
        if (n > 0 && suffix === String(n))
          action = { t: 'ability', unit: o.unit, abilityId: o.abilityId };
        break;
      }
      case DESTINED_FOR_BATTLE_ID: {
        const n = npcBattleSpend(scenario, state, unit);
        if (n > 0 && suffix === String(n))
          action = { t: 'ability', unit: o.unit, abilityId: o.abilityId };
        break;
      }
      case SMOKE_AND_MIRRORS_ID: {
        const sub = npcMaskedPick(scenario, state, targets);
        const swap: Action = { t: 'ability', unit: o.unit, abilityId: id, target: sub?.id ?? '' };
        if (sub && npcNeedsRescue(scenario, state, unit) && npcTakes(engine, state, swap)) {
          action = swap;
        }
        break;
      }
      case LONG_IN_THE_PLANNING_ID: {
        const target = npcPlanningTarget(scenario, state, player, targets);
        if (target) action = { t: 'ability', unit: o.unit, abilityId: id, target };
        break;
      }
      case SORCEROUS_DUPLICATION_ID: {
        const use: Action = { t: 'ability', unit: o.unit, abilityId: o.abilityId };
        if (suffix === DUPLICATE && npcTakes(engine, state, use)) action = use;
        break;
      }
      case FUEL_FOR_THE_FLAMES_ID: {
        const target = npcFuelTarget(scenario, state, targets);
        if (target) action = { t: 'ability', unit: o.unit, abilityId: id, target };
        break;
      }
      case DRIVEN_BY_DESTINY_ID:
        // A free move, but not off an objective it contests.
        if (!npcContests(scenario, state, unit))
          action = { t: 'ability', unit: o.unit, abilityId: id };
        break;
      default:
        if (!npcGeneralUse(scenario, state, unit, id)) break;
        action = npcGeneralAction(scenario, state, player, o.unit, o.abilityId, targets);
    }
    if (!action) continue;
    try {
      engine.apply(state, action);
    } catch {
      continue;
    }
    return action;
  }
  return null;
}

/** The answers to the army's questions that the NPC does not leave to their defaults. */
function npcChoice(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const frame = state.stack[state.stack.length - 1];
  if (frame?.t !== 'packChoice' || frame.packId !== TZEENTCH_PACK_ID || frame.player !== player) {
    return null;
  }
  const ids = frame.options.map((o) => o.id);
  const stillMasked = (id: string): boolean => {
    const unit = state.units[id];
    return !!unit && unit.owner === player && isMasked(state, unit);
  };
  const pick = (picked: readonly string[]): Action =>
    picked.length > 0 ? { t: 'choose', value: picked.join(',') } : { t: 'pass' };
  switch (frame.key) {
    case ILLUSIONS_KEY:
      return pick(npcIllusionPicks(scenario, state, ids));
    case SIMULACRUM_KEY:
      return { t: 'choose', value: 'yes' };
    case SERVE_KEY: {
      const unit = state.units[String(frame.data?.unit ?? '')];
      const allocate = state.stack[state.stack.length - 2];
      const amount = allocate?.t === 'allocate' ? (allocate.pending[0]?.amount ?? 0) : 0;
      if (!unit) return null;
      const n = npcServeSpend(scenario, unit, amount, fatePoints(state, player));
      return { t: 'choose', value: ids.includes(String(n)) ? String(n) : '0' };
    }
    case HIDEOUS_KEY: {
      // Only a unit still masked (another question may have brought one back since).
      const unit = npcMaskedPick(scenario, state, ids.filter(stillMasked));
      return pick(unit ? [unit.id] : []);
    }
    case RETINUE_KEY: {
      // The leader with the masked unit worth the most points, else alone.
      const open = ids.filter((id) => id.split('>').every(stillMasked));
      const best = open
        .filter((id) => id.includes('>'))
        .map((id) => ({ id, u: state.units[id.split('>')[1]!]! }))
        .sort((a, b) => npcByPoints(scenario)(a.u, b.u))[0];
      const leader = best?.id ?? open[0];
      return pick(leader ? [leader] : []);
    }
    case FOLD_MASK_KEY: {
      const rescue = ids
        .map((id) => state.units[id]!)
        .filter((u) => npcNeedsRescue(scenario, state, u))
        .sort(npcByPoints(scenario))[0];
      return pick(rescue ? [rescue.id] : []);
    }
    case FOLD_SET_KEY: {
      // The masked unit worth the most points, by the anchor nearest the enemy.
      const pairs = ids.map((id) => {
        const [m, a] = id.split('>');
        return { id, m: state.units[m!]!, a: state.units[a!]! };
      });
      const best = pairs.sort(
        (x, y) =>
          npcPoints(scenario, y.m) - npcPoints(scenario, x.m) ||
          npcEnemyGap(scenario, state, x.a) - npcEnemyGap(scenario, state, y.a) ||
          (x.id < y.id ? -1 : 1),
      )[0];
      return pick(best ? [best.id] : []);
    }
    case SIGIL_KEY: {
      const sigil = state.units[String(frame.data?.sigil ?? '')];
      if (!sigil) return null;
      const r = npcSigilPick(scenario, state, sigil, ids.map(Number));
      return { t: 'choose', value: String(r) };
    }
    default:
      return null;
  }
}

/**
 * The NPC plays Disciples of Tzeentch (DT8, I571 to I574). It spends fate points on Destined to
 * Serve to keep a unit from being destroyed, on Destined Arcana to buy a casting roll down to 6 on
 * the dice and on Destined for Battle to buy a charge to the nearest enemy down to 7, keeping 1
 * back for Destined to Serve. It masks the Fatemaster at deployment, so that Bound Retinue brings
 * it back with the masked unit worth the most points (the Chaos Spawn of A Twisted Fate), uses
 * Smoke and Mirrors and Fold Reality to rescue a unit in combat with half its health or less, and
 * Fold Reality to bring a masked unit back. It casts Wyrdflame Haze when a unit was set up this
 * turn and the enemy shoots or casts, picks the Radiant Transmogrification result worth the most,
 * takes a second Argent Shard (Silver Simulacrum, Sorcerous Duplication) set up as near the enemy
 * as it may go, uses Magical Focus once no summon is left, Fuel for the Flames on the unit likeliest
 * to be destroyed, Long in the Planning on an Arcanite unit the enemy can charge, and every other
 * activated ability of the army against the target worth the most points (a friend in combat
 * first). Other questions keep their defaults.
 */
export const DISCIPLES_OF_TZEENTCH_NPC: NpcHook = {
  packId: TZEENTCH_PACK_ID,
  factions: [TZEENTCH_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    if (!d || d.player !== player || !isTzeentchArmy(engine.scenario, player)) return null;
    switch (d.kind) {
      case 'packChoice':
        return npcChoice(engine, state, player);
      case 'reaction':
        return npcReaction(engine, state, player, d.options);
      case 'place':
        return npcSpot(engine, state, player);
      case 'main':
        return npcMain(engine, state, player, d);
      default:
        return null;
    }
  },
};

registerNpcHook(DISCIPLES_OF_TZEENTCH_NPC);
