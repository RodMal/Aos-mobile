/**
 * Daughters of Khaine battle traits (task DK4), from data/factions/daughters-of-khaine.json:
 *
 * - Blood Rites (b2e7-4a1d-66ea-7f25): a blood rite is performed when a unit is destroyed in one
 *   of five ways (see `riteReason`); one per unit destroyed.
 * - Anointed Ritualist (948c-50c9-18a0-6cff), Start of First Battle Round: if no friendly
 *   anointed unit is on the battlefield, a friendly non-Unique DAUGHTERS OF KHAINE Hero becomes
 *   anointed for the rest of the battle. The Exalted part waits for the first Exalted ability
 *   (DK5): `destroyedAnointed` lists the anointed units that have been destroyed.
 * - Bloody Succession (da12-e0a7-269e-adb3): when a friendly anointed unit is destroyed, Anointed
 *   Ritualist may be used again.
 * - Blessings of Khaine (d9a6-6eaf-8458-401b), Once Per Turn (Army), End of Any Turn: after any
 *   blood rite this turn, one blessing that is not active becomes active; active blessings help
 *   every friendly DAUGHTERS OF KHAINE unit for the rest of the battle.
 * - Call to Murder (f446-3f19-4fb8-cc45, Shrine of Dark Tribute), Your Hero Phase: one active
 *   blessing ends and one that is not active becomes active.
 * - Strident War Cry (c19d-2494-b627-4745, DK4b): once an anointed unit's charge is made, a
 *   nearby non-Hero unit may charge at once, re-rolling a failed charge roll.
 * - The Breath of Khaine (0dbf-063e-65b5-3879, Coven of Blood formation): a unit holding an
 *   objective you control is not visible to enemy models more than 9" away.
 * - In Dark Communion (2d88-1c36-2e54-f934, Shrine of Dark Tribute): a Wizard or Priest within
 *   3" re-rolls 1 failed casting roll or chanting roll of 1 each turn.
 *
 * Warscroll abilities (DK5): Surge of Hatred and Divine Matriarch (Morathi-Khaine), Battle
 * Damaged (The Shadow Queen) and Fanatical Blademaster (Slaughter Queen, Exalted).
 *
 * The faction is a core `EngineExtension` (pack id `daughters-of-khaine`): its state lives in
 * `PlayerState.ext` and its questions use `pushPackChoice`, so the UI shows them with the
 * generic prompt. Readings are I151 to I164 in docs/RULES-DECISIONS.md.
 */
import {
  abilitiesOf,
  addEffect,
  effectsOnUnit,
  hasEffectiveKeyword,
  healingPrevented,
  legalTargetsForSpec,
  unitGrants,
  registerAbility,
} from '../../engine/abilities/effects.js';
import { battleDamaged } from '../../engine/abilities/sylvaneth.js';
import type { UnitGrants } from '../../engine/abilities/types.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal, rollD3, rollD6 } from '../../engine/ctx.js';
import { currentFightTier, eligibleFighters } from '../../engine/eligibility.js';
import { decision as decisionOf } from '../../engine/decisions.js';
import {
  destroyUnit,
  healUnit,
  inflictMortalDamage,
  modelRoom,
  returnPosition,
} from '../../engine/damage.js';
import { moveOf } from './seraphon.js';
import { silencedByRoar } from './thunderousRoar.js';
import {
  isManifestationInPlayOrBanished,
  setUpManifestation,
} from '../../engine/abilities/magic.js';
import { hasMovedThisPhase, IRON_HEART_GAP, SHADOW_LEAP_GAP } from '../../engine/relocate.js';
import { HIDDEN_AGENT_ID } from '../../engine/reserve.js';
import {
  armyPackState,
  pushPackChoice,
  registerExtension,
  registerNpcHook,
  type EngineExtension,
  type NpcHook,
  type PackState,
} from '../../engine/extensions.js';
import { footprintGap } from '../../geom/geometry.js';
import { pointFootprint } from '../../geom/measure.js';
import type { Weapon } from '../../data/profile.js';
import {
  COMBAT_RANGE,
  DIST_EPS,
  hasKeyword,
  modelFootprint,
  opponent,
  enemiesInCombat,
  inCombat,
  profileOf,
  unitsOf,
  currentPlacement,
  formPlacement,
  footprintsDistance,
  shiftPlacement,
  unitDistance,
  unitCentre,
  unitFootprints,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import { rollAndPushCharge } from '../../engine/commands.js';
import { PILE_IN_DISTANCE } from '../../engine/movement.js';
import { isUnitVisible, PLACE_OF_POWER_RANGE, unitWithinTerrain } from '../../engine/terrain.js';
import type {
  Action,
  Decision,
  Engine,
  GameState,
  PlayerId,
  Placement,
  PlayerState,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import type { Modifier } from '../core/modifiers.js';
import { contestedObjective } from '../core/objectives.js';
import { clampFury } from '../core/fury.js';

export const DOK_PACK_ID = 'daughters-of-khaine';
export const DOK_FACTION = 'daughters-of-khaine';
export const BLOOD_RITES_ID = 'b2e7-4a1d-66ea-7f25';
export const ANOINTED_RITUALIST_ID = '948c-50c9-18a0-6cff';
export const BLOODY_SUCCESSION_ID = 'da12-e0a7-269e-adb3';
export const BLESSINGS_OF_KHAINE_ID = 'd9a6-6eaf-8458-401b';
export const CALL_TO_MURDER_ID = 'f446-3f19-4fb8-cc45';
export const BREATH_OF_KHAINE_ID = '0dbf-063e-65b5-3879';
export const IN_DARK_COMMUNION_ID = '2d88-1c36-2e54-f934';
export const STRIDENT_WAR_CRY_ID = 'c19d-2494-b627-4745';
export const SURGE_OF_HATRED_ID = '2925-df8c-f180-1ab2';
export const DIVINE_MATRIARCH_ID = 'ff03-c010-4749-0b58';
export const FANATICAL_BLADEMASTER_ID = 'd5b5-053a-4b14-e10b';
export const SHADOW_QUEEN_BATTLE_DAMAGED_ID = '4a6f-037a-8356-36f9';
export const COILS_OF_THE_SHADOW_ID = '45b1-996a-ba6-aef1';
export const CROWN_OF_SERPENTS_ID = 'deb0-8004-bd3d-3e2f';
export const IRON_HEART_ID = 'f064-3a5e-fb26-e0bc';
export const TWO_BODIES_ID = '69ea-11cf-7610-62bb';
export const MORATHI = 'Morathi-Khaine';
// DK10: the other formations, heroic traits and artefacts.
export const HERETICS_BANE_ID = 'c41e-7f4c-74b8-0227';
export const BLOODY_HANDED_ID = '4b6f-c471-9ca3-9813';
export const FINAL_FRENZY_ID = '7791-117b-28d4-bc4a';
export const SHADOW_BLOODED_ID = '5aa7-571c-650e-163f';
export const MURDEROUS_DUELLIST_ID = 'b195-c019-848e-623c';
export const LOYAL_UNTO_DEATH_ID = 'e431-4017-ce60-06fb';
export const HONOURED_AMONG_SECTS_ID = '59e3-9378-5f61-5318';
export const CRIMSON_DRAUGHT_ID = '22f2-cf35-15a5-2c6f';
export const DARKLING_ELIXIR_ID = '5465-2004-d248-90f1';
// DK11: Boons of Shadow and the Scourge of Aqshy units.
export const ULGUAN_REACTIONS_ID = 'b477-f5f7-e023-5f86';
export const TALISMANS_OF_SHADOW_ID = '283d-e0bd-3f39-c068';
export const TENEBROUS_AURA_ID = '6213-a05c-ccfc-4e7c';
export const FRENZIED_SLAUGHTER_ID = 'f867-1ae2-c487-1e5c';
export const SHADOW_LARIAT_ID = 'f1ba-8868-3655-6ce5';
// DK12: the other matched-play warscrolls.
export const DANCE_OF_DEATH_ID = '1c60-805d-725e-7ed2';
export const OUTMANOEUVRE_ID = '7691-e6cc-d272-6d02';
export const HEARTSEEKERS_ID = 'f16d-95a0-bfc6-b0e7';
export const EXSANGUINATING_GLARE_ID = 'c9e5-4ff8-bf47-fc58';
export const ARCANE_RESONANCE_ID = '734f-48a5-13ca-61e0';
export const IRONSCALES_FURY_ID = '0abd-128d-c3c6-bd17';
export const FRENZIED_FERVOUR_ID = '1f03-da3d-a7b1-f0e6';
// DK13: the cauldrons, the Bloodwrack Shrines and the Avatar of Khaine.
export const CONSECRATED_REVULSION_ID = '0caa-e1d5-64e7-a67d';
export const ICON_OF_SLAUGHTER_ID = '1bc5-76b1-223d-8394';
export const WRATHFUL_REPULSION_ID = '556d-e927-533f-1b86';
export const ROARING_IDOL_ID = 'f16c-01bc-b26c-c34d';
export const LORD_OF_MURDER_ID = 'f592-56ee-d945-b9c4';
export const WRATH_OF_KHAINE_ID = '0706-e010-8165-e043';
export const AGONISING_SPASMS_ID = '43ce-1903-7fc9-bf04';
export const WRACKING_GAZE_ID = 'a4c5-a298-e0c6-8c30';
export const BORN_OF_SLAUGHTER_ID = 'b21f-9739-5c53-7860';
export const MURDER_MANIFESTED_ID = '3f6d-6cdf-0c23-0943';
export const AURA_OF_AGONY_ID = '93af-9bbf-edc6-456e';
export const REFLECTED_AGONY_ID = '2375-69bd-ca6c-f3a1';
/** The Avatar of Khaine's warscroll. */
export const AVATAR_WARSCROLL = 'b4e1-75b3-227b-1a8d';
const SHADOW_QUEEN = 'The Shadow Queen';
const WARSCROLL_RANGE = 12;
const WAR_CRY_RANGE = 12;
const COMMUNION_RANGE = 3;
export const BREATH_RANGE = 9;

const DOK = 'DAUGHTERS OF KHAINE';

export type Blessing =
  'ruthlessness' | 'hatred' | 'haste' | 'zeal' | 'shadow' | 'cruelty' | 'clarity';

/** The blessings, in the NPC's order of preference (Hatred, Ruthlessness, Zeal, Haste first). */
export const BLESSINGS: readonly { id: Blessing; label: string; detail: string }[] = [
  { id: 'hatred', label: 'Blessing of Hatred', detail: '+1 to wound for combat attacks.' },
  {
    id: 'ruthlessness',
    label: 'Blessing of Ruthlessness',
    detail: '+1 to hit for combat attacks.',
  },
  { id: 'zeal', label: 'Blessing of Zeal', detail: 'Ward (5+) for the turn after charging.' },
  { id: 'haste', label: 'Blessing of Haste', detail: '+3" Move.' },
  {
    id: 'shadow',
    label: 'Blessing of Shadow',
    detail: '-1 to hit for shooting attacks against them.',
  },
  { id: 'clarity', label: 'Blessing of Clarity', detail: '+1 to casting and chanting rolls.' },
  {
    id: 'cruelty',
    label: 'Blessing of Cruelty',
    detail: 'May charge and shoot after retreating.',
  },
];

const blessingLabel = (id: string): string => BLESSINGS.find((b) => b.id === id)?.label ?? id;

/** The army's Daughters of Khaine state (`player.ext['daughters-of-khaine']`). */
interface DokState extends PackState {
  /** Anointed unit ids, in order, destroyed ones included. */
  anointed: string[];
  /** Active blessings. */
  blessings: string[];
  /** Blood rites performed this turn. */
  rites: number;
  /** Blood rites performed this battle. */
  ritesTotal: number;
  /** Units whose destruction gave a blood rite this turn (one rite per unit destroyed). */
  rited: string[];
  /** Enemy units that took damage from a friendly anointed unit's combat attacks this turn. */
  anointedHit: string[];
  /** Friendly units contesting an objective this army controls, as of the last action. */
  mineContest: string[];
  /** Enemy units that contested an objective this army does not control during this phase. */
  enemyContest: string[];
  /** Units (either army) within 3" of a Place of Power at the start of this phase. */
  nearPlace: string[];
  /** Bloody Succession is waiting to be asked. */
  succession: boolean;
  /** In Dark Communion: each Shrine of Dark Tribute's unit id and the unit it holds in communion. */
  communion: { shrine: string; target: string }[];
  /** Strident War Cry has been used this turn (Once Per Turn (Army)). */
  warCryUsed: boolean;
  /**
   * An anointed unit declared a charge: the units that could be picked then. Asked once that
   * charge has been resolved, if the anointed unit charged.
   */
  warCryPending: { anointed: string; candidates: string[] } | null;
  /** The Strident War Cry target and the phase (`phaseKey`) its charge rolls are re-rolled in. */
  warCry: { target: string; phase: string } | null;
  /** Times the Blessings of Khaine ability has been used this battle (DK5). */
  blessingsUsed: number;
  /** Fanatical Blademaster: blessings that apply to one unit until the start of your next turn. */
  fanatical: { target: string; blessings: string[] }[];
  /** Fanatical Blademaster has been used this turn (Once Per Turn (Army)). */
  blademasterUsed: boolean;
  /** Fanatical Blademaster's target while its blessings are being picked. */
  blademasterTarget: string | null;
  /** Coils of the Shadow has been used this turn (Once Per Turn (Army)). */
  coilsUsed: boolean;
  /** Crown of Serpents effects picked this turn (each once per turn). */
  crownPicked: string[];
  /** Crown of Serpents' target while its effects are being picked. */
  crownTarget: string | null;
  /** Blood rites whose Iron Heart of Khaine effect is still to be picked. */
  ironHeart: number;
  /** Two Bodies, One Soul has been used (Once Per Battle (Army)). */
  twoBodiesUsed: boolean;
  /** Units asked about Fire and Flight this turn. */
  fireFlightAsked: string[];
  /** Units whose Fight ability has been resolved this phase (Catechisms, Hand of Khaine). */
  fightsSeen: string[];
  /** The unit that slew a Hero with Hand of Khaine this phase and may fight twice. */
  handFights: string | null;
  /** A Blood Hags unit's combat attacks destroyed an enemy unit this turn (Crimson Offerings). */
  crimson: boolean;
  /** Loyal Unto Death: each guard and the Hero it protects. */
  loyal: { guard: string; target: string }[];
  /** Bloody-Handed Worshippers: anointed fights asked about this phase, and the unit to fight next. */
  worshippers: { asked: string[]; next: string | null; after: string | null };
  /** The Croneseer: prophecy tokens by unit id (DK14). */
  prophecy: Record<string, number>;
  /** Enemy units under Prophecy of Exile until the start of this army's next turn. */
  exiled: string[];
  /** The Krethusa whose Omens of Doom effects are being picked. */
  omensBy: string | null;
  /** Gift of Foresight has been used (Once Per Battle). */
  giftUsed: boolean;
  /** Units in hiding whose next Strike from the Shadows roll passes automatically (DK15b). */
  shadowsAuto: string[];
  /** The Blood Ritual whose effect is being picked. */
  ritual: { caster: string; target: string } | null;
}

function dok(s: GameState, player: PlayerId): DokState | undefined {
  return armyPackState(s, player, DOK_PACK_ID) as DokState | undefined;
}

/** The blessings active for `player`'s army (none for other factions). */
export function activeBlessings(state: GameState, player: PlayerId): string[] {
  return dok(state, player)?.blessings ?? [];
}

/** Whether `unit` is anointed. */
export function isAnointed(state: GameState, unit: UnitState): boolean {
  return dok(state, unit.owner)?.anointed.includes(unit.id) ?? false;
}

/** The friendly anointed units that have been destroyed (for Exalted abilities, DK5). */
export function destroyedAnointed(state: GameState, player: PlayerId): UnitState[] {
  return (dok(state, player)?.anointed ?? [])
    .map((id) => state.units[id])
    .filter((u): u is UnitState => u !== undefined && u.status === 'destroyed');
}

/** Blood rites `player`'s army has performed this turn. */
export function bloodRitesThisTurn(state: GameState, player: PlayerId): number {
  return dok(state, player)?.rites ?? 0;
}

/** The blessings Fanatical Blademaster gave `unit` (they apply to it as if they were active). */
function fanaticalBlessings(state: GameState, unit: UnitState): string[] {
  return (dok(state, unit.owner)?.fanatical ?? [])
    .filter((f) => f.target === unit.id)
    .flatMap((f) => f.blessings);
}

/** Honoured Among Sects: an anointed Hero with it has every blessing's effect. */
const honoured = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  isAnointed(state, unit) && carries(scenario, unit, HONOURED_AMONG_SECTS_ID);

const isBlessed = (scenario: Scenario, state: GameState, unit: UnitState, b: Blessing): boolean =>
  activeBlessings(state, unit.owner).includes(b) ||
  fanaticalBlessings(state, unit).includes(b) ||
  honoured(scenario, state, unit);

// ─── Anointed Ritualist and Bloody Succession ───────────────────────────────────

/** Friendly non-Unique DAUGHTERS OF KHAINE heroes on the battlefield that may be anointed. */
export function anointCandidates(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] {
  return unitsOf(state, player).filter((u) => {
    const p = profileOf(scenario, u);
    return (
      !u.isManifestation &&
      !p.isFactionTerrain &&
      hasKeyword(scenario, u, DOK) &&
      hasKeyword(scenario, u, 'HERO') &&
      !hasKeyword(scenario, u, 'UNIQUE')
    );
  });
}

/** The NPC's pick: the candidate worth the most points (the first on a tie). */
export function npcAnointPick(scenario: Scenario, candidates: readonly UnitState[]): UnitState {
  let best = candidates[0]!;
  for (const u of candidates) {
    if (profileOf(scenario, u).points > profileOf(scenario, best).points) best = u;
  }
  return best;
}

function askAnointed(ctx: Ctx, player: PlayerId, why: string): void {
  const st = dok(ctx.s, player);
  if (!st) return;
  const onField = st.anointed.some((id) => ctx.s.units[id]?.status === 'battlefield');
  if (onField) return;
  const candidates = anointCandidates(ctx.scenario, ctx.s, player);
  if (candidates.length === 0) return;
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'anointed',
    title: 'Anointed Ritualist',
    prompt: `${why}: pick a Hero to be anointed for the rest of the battle.`,
    options: candidates.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [npcAnointPick(ctx.scenario, candidates).id],
  });
}

// ─── Blood Rites ────────────────────────────────────────────────────────────────

/** Each battlefield unit's contested objective id, if any. */
function contesting(scenario: Scenario, state: GameState): Map<string, string> {
  const out = new Map<string, string>();
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (u.status !== 'battlefield' || u.isManifestation) continue;
    if (profileOf(scenario, u).isFactionTerrain) continue;
    for (let i = 0; i < u.models.length; i++) {
      if (!u.models[i]!.alive) continue;
      const o = contestedObjective(scenario, u, i, state);
      if (o) {
        out.set(u.id, o.id);
        break;
      }
    }
  }
  return out;
}

function controllerOf(state: GameState, objectiveId: string): PlayerId | null {
  return state.objectives.find((o) => o.id === objectiveId)?.controller ?? null;
}

/** Updates the contest snapshots; `freshPhase` starts the phase's enemy list over. */
function snapshot(ctx: Ctx, player: PlayerId, freshPhase: boolean): void {
  const st = dok(ctx.s, player);
  if (!st) return;
  const { s, scenario } = ctx;
  const contest = contesting(scenario, s);
  const mine: string[] = [];
  const enemy = new Set(freshPhase ? [] : st.enemyContest);
  for (const [unitId, objectiveId] of contest) {
    const u = s.units[unitId]!;
    const ctrl = controllerOf(s, objectiveId);
    if (u.owner === player && ctrl === player) mine.push(unitId);
    if (u.owner !== player && ctrl !== player) enemy.add(unitId);
  }
  st.mineContest = mine;
  st.enemyContest = [...enemy];
}

function snapshotPlaces(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st) return;
  const places = ctx.scenario.battlefield.terrain.filter((t) => t.traits.includes('placeOfPower'));
  st.nearPlace =
    places.length === 0
      ? []
      : ctx.s.unitOrder.filter((id) => {
          const u = ctx.s.units[id]!;
          return (
            u.status === 'battlefield' &&
            places.some((t) => unitWithinTerrain(ctx.scenario, u, t, PLACE_OF_POWER_RANGE))
          );
        });
}

/** Why `unit`'s destruction is a blood rite for `player`, or null. */
function riteReason(
  st: DokState,
  player: PlayerId,
  unit: UnitState,
  attackedByDok: ReadonlySet<string>,
): string | null {
  const enemy = unit.owner !== player;
  if (enemy && st.anointedHit.includes(unit.id)) return 'struck by an anointed unit';
  if (!enemy && st.anointed.includes(unit.id)) return 'an anointed unit fell';
  if (!enemy && st.mineContest.includes(unit.id)) return 'it held an objective';
  if (enemy && attackedByDok.has(unit.id) && st.enemyContest.includes(unit.id)) {
    return 'slain on an objective';
  }
  if (st.nearPlace.includes(unit.id)) return 'slain at a Place of Power';
  return null;
}

function countRites(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st) return;
  const { s, scenario } = ctx;
  const attackedByDok = new Set<string>();
  for (const e of ctx.events) {
    if (e.t !== 'attacks') continue;
    const attacker = s.units[e.attacker];
    if (!attacker || attacker.owner !== player) continue;
    if (hasKeyword(scenario, attacker, DOK)) attackedByDok.add(e.target);
    if (e.mode === 'fight' && e.damage > 0 && st.anointed.includes(attacker.id)) {
      if (!st.anointedHit.includes(e.target)) st.anointedHit.push(e.target);
    }
  }
  for (const e of ctx.events) {
    if (e.t !== 'damage' || !e.destroyed) continue;
    const unit = s.units[e.unit];
    if (!unit || st.rited.includes(unit.id)) continue;
    const why = riteReason(st, player, unit, attackedByDok);
    if (unit.owner === player && st.anointed.includes(unit.id)) st.succession = true;
    if (!why) continue;
    st.rited.push(unit.id);
    st.rites += 1;
    st.ritesTotal += 1;
    if (ironHeartOf(scenario, s, player)) st.ironHeart += 1;
    giveProphecy(ctx, player, st);
    ctx.events.push({
      t: 'note',
      text: `Blood Rites: ${unit.name} is destroyed (${why}), a blood rite (${st.rites} this turn).`,
    });
  }
}

// ─── Blessings of Khaine and Call to Murder ─────────────────────────────────────

const inactive = (st: DokState): Blessing[] =>
  BLESSINGS.map((b) => b.id).filter((b) => !st.blessings.includes(b));

/** The NPC's order of preference among `ids`. */
const byPreference = (ids: readonly string[]): string[] =>
  BLESSINGS.map((b) => b.id).filter((b) => ids.includes(b));

function blessingOptions(ids: readonly string[]) {
  return byPreference(ids).map((id) => {
    const b = BLESSINGS.find((x) => x.id === id)!;
    return { id: b.id, label: b.label, detail: b.detail };
  });
}

function askBlessing(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st || st.rites <= 0) return;
  const open = inactive(st);
  if (open.length === 0) return;
  // Crimson Offerings (I166): 2 blessings once a Blood Hags unit's combat attacks destroyed a unit.
  const max = open.length >= 2 && crimsonOffering(ctx, player) ? 2 : 1;
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'blessing',
    title: 'Blessings of Khaine',
    prompt:
      max === 2
        ? `You performed ${st.rites} blood rite${st.rites === 1 ? '' : 's'} this turn: pick up to 2 blessings (Crimson Offerings) to make active for the rest of the battle.`
        : `You performed ${st.rites} blood rite${st.rites === 1 ? '' : 's'} this turn: pick a blessing to make active for the rest of the battle.`,
    options: blessingOptions(open),
    min: 0,
    max,
    defaults: byPreference(open).slice(0, max),
  });
}

function activate(ctx: Ctx, player: PlayerId, id: string, source: string): void {
  const st = dok(ctx.s, player)!;
  if (st.blessings.includes(id)) illegal(`${blessingLabel(id)} is already active.`);
  st.blessings.push(id);
  ctx.events.push({ t: 'note', text: `${source}: ${blessingLabel(id)} is now active.` });
}

/** The army's Shrine of Dark Tribute when it may use Call to Murder now. */
function callToMurderOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'hero') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield') return [];
  if (!profileOf(scenario, unit).abilities.some((a) => a.id === CALL_TO_MURDER_ID)) return [];
  if ((unit.abilitiesUsed ?? []).includes(CALL_TO_MURDER_ID)) return [];
  const st = dok(state, unit.owner);
  if (!st || st.blessings.length === 0 || inactive(st).length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: CALL_TO_MURDER_ID,
      name: 'Call to Murder',
      kind: 'activated',
      targets: [],
    },
  ];
}

// ─── In Dark Communion (Shrine of Dark Tribute) ─────────────────────────────────

/** Friendly DAUGHTERS OF KHAINE WIZARDs and PRIESTs within 3" of `shrine`. */
export function communionTargets(
  scenario: Scenario,
  state: GameState,
  shrine: UnitState,
): UnitState[] {
  return unitsOf(state, shrine.owner).filter(
    (u) =>
      u.id !== shrine.id &&
      !u.isManifestation &&
      hasKeyword(scenario, u, DOK) &&
      (hasKeyword(scenario, u, 'WIZARD') || hasKeyword(scenario, u, 'PRIEST')) &&
      unitsWithin(scenario, shrine, u, COMMUNION_RANGE),
  );
}

/** The army's Shrine of Dark Tribute when it may use In Dark Communion now. */
function communionOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'hero') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield') return [];
  if (!profileOf(scenario, unit).abilities.some((a) => a.id === IN_DARK_COMMUNION_ID)) return [];
  if ((unit.abilitiesUsed ?? []).includes(IN_DARK_COMMUNION_ID)) return [];
  if (!dok(state, unit.owner)) return [];
  const targets = communionTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: IN_DARK_COMMUNION_ID,
      name: 'In Dark Communion',
      kind: 'activated',
      targets,
    },
  ];
}

function useCommunion(ctx: Ctx, shrineId: string, targetId: string | undefined): void {
  const shrine = ctx.s.units[shrineId];
  if (!shrine) illegal('No such unit.');
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = communionOption(ctx.scenario, ctx.s, shrine, decision)[0];
  if (option?.t !== 'ability') illegal('In Dark Communion cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick a friendly Daughters of Khaine Wizard or Priest within 3" of the shrine.');
  }
  shrine.abilitiesUsed = [...(shrine.abilitiesUsed ?? []), IN_DARK_COMMUNION_ID];
  const st = dok(ctx.s, shrine.owner)!;
  st.communion = [
    ...st.communion.filter((c) => c.shrine !== shrine.id),
    { shrine: shrine.id, target: targetId },
  ];
  ctx.events.push({
    t: 'note',
    text: `In Dark Communion: ${ctx.s.units[targetId]!.name} is in dark communion with ${shrine.name}.`,
  });
}

/** Whether `unit` is in dark communion with a Shrine of Dark Tribute still on the battlefield. */
export function inDarkCommunion(state: GameState, unit: UnitState): boolean {
  return (dok(state, unit.owner)?.communion ?? []).some(
    (c) => c.target === unit.id && state.units[c.shrine]?.status === 'battlefield',
  );
}

/** The NPC's pick: a Wizard before a Priest, then the most points. */
function npcCommunionPick(scenario: Scenario, targets: readonly UnitState[]): UnitState {
  const score = (u: UnitState): number =>
    (hasKeyword(scenario, u, 'WIZARD') ? 10000 : 0) + profileOf(scenario, u).points;
  let best = targets[0]!;
  for (const u of targets) if (score(u) > score(best)) best = u;
  return best;
}

/**
 * The NPC uses In Dark Communion at the start of its hero phase when the shrine's current
 * target is gone or no longer the best pick.
 */
export const DAUGHTERS_OF_KHAINE_NPC: NpcHook = {
  packId: DOK_PACK_ID,
  factions: [DOK_FACTION],
  chooseAction(engine, state, player) {
    const d = engine.decision(state);
    // DK8: start-of-combat abilities, the flights and Shadow Leap.
    const dk8 = d ? npcDk8(engine, state, player, d) : null;
    if (dk8) return dk8;
    if (d?.kind !== 'main' || d.phase !== 'hero' || state.active !== player) return null;
    const st = dok(state, player);
    if (!st) return null;
    const { scenario } = engine;
    for (const shrine of unitsOf(state, player)) {
      const option = communionOption(scenario, state, shrine, d)[0];
      if (option?.t !== 'ability') continue;
      const pick = npcCommunionPick(
        scenario,
        option.targets.map((id) => state.units[id]!),
      );
      const held = st.communion.find((c) => c.shrine === shrine.id)?.target;
      if (held === pick.id) continue;
      return { t: 'ability', unit: shrine.id, abilityId: IN_DARK_COMMUNION_ID, target: pick.id };
    }
    // DK5: Divine Matriarch on the best Wizard, else Priest; Fanatical Blademaster on the unit
    // worth the most points, one in combat first.
    for (const unit of unitsOf(state, player)) {
      const matriarch = matriarchOption(scenario, state, unit, d)[0];
      if (matriarch?.t === 'ability') {
        const pick = npcCommunionPick(
          scenario,
          matriarch.targets.map((id) => state.units[id]!),
        );
        return { t: 'ability', unit: unit.id, abilityId: DIVINE_MATRIARCH_ID, target: pick.id };
      }
      const blademaster = blademasterOption(scenario, state, unit, d)[0];
      if (blademaster?.t === 'ability') {
        const score = (u: UnitState): number =>
          (inCombat(scenario, state, u) ? 100000 : 0) + profileOf(scenario, u).points;
        let best = state.units[blademaster.targets[0]!]!;
        for (const id of blademaster.targets) {
          if (score(state.units[id]!) > score(best)) best = state.units[id]!;
        }
        return {
          t: 'ability',
          unit: unit.id,
          abilityId: FANATICAL_BLADEMASTER_ID,
          target: best.id,
        };
      }
    }
    // DK6: Paragon of Slaughter and Witchbrew on the unit worth the most points, one in combat
    // first (Shadow Leap waits for DK9).
    const npcScore = (u: UnitState): number =>
      (inCombat(scenario, state, u) ? 100000 : 0) + profileOf(scenario, u).points;
    // DK11: Frenzied Slaughter whenever the fury level is 2 or more, on the same pick.
    if ((state.players[player].furyLevel ?? 0) >= 2) {
      for (const unit of unitsOf(state, player)) {
        const option = frenziedOption(scenario, state, unit, d)[0];
        if (option?.t !== 'ability') continue;
        const best = option.targets
          .map((id) => state.units[id]!)
          .sort((a, b) => npcScore(b) - npcScore(a))[0]!;
        return { t: 'ability', unit: unit.id, abilityId: FRENZIED_SLAUGHTER_ID, target: best.id };
      }
    }
    for (const unit of unitsOf(state, player)) {
      for (const option of [
        ...paragonOption(scenario, state, unit, d),
        ...witchbrewOption(scenario, state, unit, d),
        ...bladeBrewOption(scenario, state, unit, d),
        ...ritualsOption(scenario, state, unit, d),
      ]) {
        if (option.t !== 'ability') continue;
        if (option.targets.length === 0) {
          return { t: 'ability', unit: unit.id, abilityId: option.abilityId };
        }
        const best = option.targets
          .map((id) => state.units[id]!)
          .sort((a, b) => npcScore(b) - npcScore(a))[0]!;
        return { t: 'ability', unit: unit.id, abilityId: option.abilityId, target: best.id };
      }
    }
    // DK5d: Two Bodies, One Soul whenever it can, bringing back the one worth the most points.
    for (const unit of unitsOf(state, player)) {
      const option = twoBodiesOption(scenario, state, unit, d)[0];
      if (option?.t !== 'ability') continue;
      const best = option.targets
        .map((id) => state.units[id]!)
        .sort((a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points)[0]!;
      const action: Action = {
        t: 'ability',
        unit: unit.id,
        abilityId: TWO_BODIES_ID,
        target: best.id,
      };
      // Only with a legal spot, so it never declares a use it then takes back.
      if (nearReplacementPlacement(engine, engine.apply(state, action).state)) return action;
    }
    // DK8: the buff spells and prayers the core NPC does not cast.
    return npcBuffSpell(engine, state, player, d);
  },
};

// ─── Strident War Cry ───────────────────────────────────────────────────────────

/** A key for the current phase of the current turn. */
const phaseKey = (s: GameState): string => `${s.round}:${s.turnIndex}:${s.phase}`;

const chargePlaceOnStack = (s: GameState, unitId: string): boolean =>
  s.stack.some((f) => f.t === 'place' && f.unit === unitId && f.reason === 'charge');

/**
 * Friendly non-Hero DAUGHTERS OF KHAINE units not in combat, wholly within 12" of `anointed`,
 * that have not charged this turn.
 */
export function warCryCandidates(
  scenario: Scenario,
  state: GameState,
  anointed: UnitState,
): UnitState[] {
  return unitsOf(state, anointed.owner).filter((u) => {
    if (u.id === anointed.id || u.isManifestation) return false;
    if (profileOf(scenario, u).isFactionTerrain) return false;
    if (!hasKeyword(scenario, u, DOK) || hasKeyword(scenario, u, 'HERO')) return false;
    if (u.charged || u.chargeDeclared) return false;
    if (inCombat(scenario, state, u)) return false;
    return unitWhollyWithin(scenario, anointed, u, WAR_CRY_RANGE);
  });
}

/** An anointed unit has just declared a charge: note who could be picked (the reaction's timing). */
function noteWarCryCharge(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st || st.warCryUsed || st.warCryPending) return;
  for (const id of st.anointed) {
    const u = ctx.s.units[id];
    if (!u || u.status !== 'battlefield' || !u.chargeDeclared || u.charged) continue;
    if (!chargePlaceOnStack(ctx.s, id)) continue;
    const candidates = warCryCandidates(ctx.scenario, ctx.s, u).map((c) => c.id);
    if (candidates.length === 0) return;
    st.warCryPending = { anointed: id, candidates };
    return;
  }
}

/** Once the anointed unit's charge has been resolved: asks for the target if it charged. */
function askWarCry(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  const pending = st?.warCryPending;
  if (!st || !pending) return;
  if (chargePlaceOnStack(ctx.s, pending.anointed)) return;
  st.warCryPending = null;
  const anointed = ctx.s.units[pending.anointed];
  if (!anointed?.charged) return;
  const options = pending.candidates
    .map((id) => ctx.s.units[id])
    .filter(
      (u): u is UnitState =>
        u !== undefined && u.status === 'battlefield' && !u.charged && !u.chargeDeclared,
    );
  if (options.length === 0) return;
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'warCry',
    title: 'Strident War Cry',
    prompt: `${anointed.name} charged: pick a unit to charge now. A failed charge roll is re-rolled.`,
    options: options.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [npcAnointPick(ctx.scenario, options).id],
  });
}

function startWarCryCharge(ctx: Ctx, player: PlayerId, targetId: string): void {
  const st = dok(ctx.s, player)!;
  const target = ctx.s.units[targetId];
  if (!target || target.status !== 'battlefield') illegal('That unit cannot charge now.');
  st.warCryUsed = true;
  st.warCry = { target: target.id, phase: phaseKey(ctx.s) };
  ctx.events.push({ t: 'note', text: `Strident War Cry: ${target.name} charges.` });
  target.chargeDeclared = true;
  rollAndPushCharge(ctx, target);
}

/** Whether `unit` re-rolls its charge rolls this phase (Strident War Cry). */
function warCryReroll(state: GameState, unit: UnitState): boolean {
  const w = dok(state, unit.owner)?.warCry;
  return w !== null && w !== undefined && w.target === unit.id && w.phase === phaseKey(state);
}

// ─── The extension ──────────────────────────────────────────────────────────────

// ─── Warscroll abilities (DK5) ──────────────────────────────────────────────────

const hasAbility = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  profileOf(scenario, unit).abilities.some((a) => a.id === id);

/**
 * Whether `unit` may use the Exalted ability `id`: it is on its warscroll, or `unit` is an
 * anointed unit on the battlefield and a destroyed friendly anointed unit has it (Anointed
 * Ritualist).
 */
export function hasExalted(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  id: string,
): boolean {
  if (hasAbility(scenario, unit, id)) return true;
  return (
    isAnointed(state, unit) &&
    destroyedAnointed(state, unit.owner).some((d) => hasAbility(scenario, d, id))
  );
}

const ownHeroPhase = (state: GameState, unit: UnitState, decision: Decision): boolean =>
  decision.kind === 'main' &&
  decision.phase === 'hero' &&
  state.active === unit.owner &&
  unit.status === 'battlefield' &&
  state.stack.length === 0;

const usedThisTurn = (unit: UnitState, id: string): boolean =>
  (unit.abilitiesUsed ?? []).includes(id);

/** Divine Matriarch's targets: visible friendly DAUGHTERS OF KHAINE PRIESTs or WIZARDs wholly within 12". */
export function matriarchTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return legalTargetsForSpec(scenario, state, unit, {
    side: 'friendly',
    range: WARSCROLL_RANGE,
    whollyWithin: true,
    keywords: [DOK],
    filter: (sc, _st, _src, t) =>
      !t.isManifestation && (hasKeyword(sc, t, 'WIZARD') || hasKeyword(sc, t, 'PRIEST')),
  });
}

function matriarchOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownHeroPhase(state, unit, decision)) return [];
  if (!hasAbility(scenario, unit, DIVINE_MATRIARCH_ID)) return [];
  if (usedThisTurn(unit, DIVINE_MATRIARCH_ID)) return [];
  const targets = matriarchTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: DIVINE_MATRIARCH_ID,
      name: 'Divine Matriarch',
      kind: 'activated',
      targets,
    },
  ];
}

function useMatriarch(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (!unit) illegal('No such unit.');
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = matriarchOption(ctx.scenario, ctx.s, unit, decision)[0];
  if (option?.t !== 'ability') illegal('Divine Matriarch cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick a visible friendly Daughters of Khaine Priest or Wizard wholly within 12".');
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), DIVINE_MATRIARCH_ID];
  addEffect(ctx.s, {
    id: DIVINE_MATRIARCH_ID,
    name: 'Divine Matriarch',
    sourceUnit: unit.id,
    targetUnit: targetId,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Divine Matriarch: add 1 to casting and chanting rolls for ${ctx.s.units[targetId]!.name} until your next turn.`,
  });
}

/** Fanatical Blademaster's targets: visible friendly DAUGHTERS OF KHAINE units wholly within 12". */
export function blademasterTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return legalTargetsForSpec(scenario, state, unit, {
    side: 'friendly',
    range: WARSCROLL_RANGE,
    whollyWithin: true,
    keywords: [DOK],
    filter: (_sc, _st, _src, t) => !t.isManifestation,
  });
}

function blademasterOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownHeroPhase(state, unit, decision)) return [];
  if (!hasExalted(scenario, state, unit, FANATICAL_BLADEMASTER_ID)) return [];
  const st = dok(state, unit.owner);
  if (!st || st.blademasterUsed || inactive(st).length === 0) return [];
  const targets = blademasterTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: FANATICAL_BLADEMASTER_ID,
      name: 'Fanatical Blademaster',
      kind: 'activated',
      targets,
    },
  ];
}

/** How many blessings Fanatical Blademaster may pick: 2 once Blessings of Khaine was used 3 times. */
const blademasterPicks = (st: DokState): number => ((st.blessingsUsed ?? 0) >= 3 ? 2 : 1);

function useBlademaster(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (!unit) illegal('No such unit.');
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = blademasterOption(ctx.scenario, ctx.s, unit, decision)[0];
  if (option?.t !== 'ability') illegal('Fanatical Blademaster cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick a visible friendly Daughters of Khaine unit wholly within 12".');
  }
  const st = dok(ctx.s, unit.owner)!;
  st.blademasterUsed = true;
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: 'Fanatical Blademaster (3+)',
    dice: [die],
  });
  if (die < 3) return;
  const open = byPreference(inactive(st));
  const max = Math.min(blademasterPicks(st), open.length);
  st.blademasterTarget = targetId;
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player: unit.owner,
    key: 'blademaster',
    title: 'Fanatical Blademaster',
    prompt: `Pick ${max === 1 ? 'a blessing' : 'up to 2 blessings'} that ${max === 1 ? 'is' : 'are'} not active: ${max === 1 ? 'it applies' : 'they apply'} to ${ctx.s.units[targetId]!.name} until your next turn.`,
    options: blessingOptions(open),
    min: 1,
    max,
    defaults: open.slice(0, max),
  });
}

function applyBlademaster(ctx: Ctx, player: PlayerId, ids: string[]): void {
  const st = dok(ctx.s, player)!;
  const target = st.blademasterTarget;
  st.blademasterTarget = null;
  if (!target || ids.length === 0) return;
  st.fanatical = [...(st.fanatical ?? []), { target, blessings: ids }];
  ctx.events.push({
    t: 'note',
    text: `Fanatical Blademaster: ${ids.map(blessingLabel).join(' and ')} ${ids.length === 1 ? 'applies' : 'apply'} to ${ctx.s.units[target]?.name ?? target} until your next turn.`,
  });
}

/** Whether `unit` is The Shadow Queen. */
export const isShadowQueen = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).name === SHADOW_QUEEN;

// ─── The Shadow Queen in combat (DK5b) ──────────────────────────────────────────

const sqUsable = (scenario: Scenario, state: GameState, unit: UnitState, id: string): boolean =>
  state.phase === 'combat' &&
  unit.status === 'battlefield' &&
  hasAbility(scenario, unit, id) &&
  !usedThisTurn(unit, id);

/** Coils of the Shadow's targets: enemy HEROes or MONSTERs in combat with `unit`. */
export function coilsTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return enemiesInCombat(scenario, state, unit).filter(
    (e) =>
      !e.isManifestation &&
      !profileOf(scenario, e).isFactionTerrain &&
      (hasKeyword(scenario, e, 'HERO') || hasKeyword(scenario, e, 'MONSTER')),
  );
}

function coilsOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (!sqUsable(scenario, state, unit, COILS_OF_THE_SHADOW_ID)) return [];
  const st = dok(state, unit.owner);
  if (!st || st.coilsUsed) return [];
  const targets = coilsTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: COILS_OF_THE_SHADOW_ID,
      name: 'Coils of the Shadow (3+: constricted)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useCoils(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (!unit || coilsOption(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Coils of the Shadow cannot be used now.');
  }
  const targets = coilsTargets(ctx.scenario, ctx.s, unit).map((u) => u.id);
  if (!targetId || !targets.includes(targetId)) {
    illegal('Pick an enemy Hero or Monster in combat with the Shadow Queen.');
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), COILS_OF_THE_SHADOW_ID];
  dok(ctx.s, unit.owner)!.coilsUsed = true;
  // Enemy units that are constricted are no longer constricted.
  ctx.s.effects = (ctx.s.effects ?? []).filter(
    (e) => !(e.id === COILS_OF_THE_SHADOW_ID && e.owner === unit.owner),
  );
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: 'Coils of the Shadow (3+)',
    dice: [die],
  });
  if (die < 3) return;
  const target = ctx.s.units[targetId]!;
  addEffect(ctx.s, {
    id: COILS_OF_THE_SHADOW_ID,
    name: 'Constricted',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Coils of the Shadow: ${target.name} is constricted while in combat with ${unit.name}.`,
  });
}

/** Whether `unit` is constricted: picked by Coils of the Shadow, and in combat with that unit. */
export function isConstricted(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (state.effects ?? []).some((e) => {
    if (e.id !== COILS_OF_THE_SHADOW_ID || e.targetUnit !== unit.id) return false;
    const source = state.units[e.sourceUnit];
    return (
      source?.status === 'battlefield' &&
      unit.status === 'battlefield' &&
      unitsWithin(scenario, source, unit, COMBAT_RANGE)
    );
  });
}

export const CROWN_EFFECTS: readonly { id: string; label: string; detail: string }[] = [
  {
    id: 'hit',
    label: '-1 to hit',
    detail: "Subtract 1 from hit rolls for the target's combat attacks for the rest of the turn.",
  },
  { id: 'mortal', label: 'D3 mortal damage', detail: 'Inflict D3 mortal damage on the target.' },
  {
    id: 'wound',
    label: '-1 to wound',
    detail: "Subtract 1 from wound rolls for the target's combat attacks for the rest of the turn.",
  },
  {
    id: 'damage',
    label: 'Damage rolls are 1s',
    detail:
      "Random Damage characteristic rolls for the target's melee weapons are unmodified 1s for the rest of the turn.",
  },
  {
    id: 'heal',
    label: 'No healing',
    detail:
      'The target cannot be healed or have slain models returned to it for the rest of the turn.',
  },
];
const CROWN_EFFECT_ID = (id: string): string => `${CROWN_OF_SERPENTS_ID}:${id}`;

function crownOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (!sqUsable(scenario, state, unit, CROWN_OF_SERPENTS_ID)) return [];
  const st = dok(state, unit.owner);
  if (!st || CROWN_EFFECTS.every((c) => st.crownPicked.includes(c.id))) return [];
  const targets = enemiesInCombat(scenario, state, unit)
    .filter((e) => !profileOf(scenario, e).isFactionTerrain)
    .map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: CROWN_OF_SERPENTS_ID,
      name: 'Crown of Serpents',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useCrown(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? crownOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option) illegal('Crown of Serpents cannot be used now.');
  if (!targetId || !option.targets?.includes(targetId)) {
    illegal('Pick an enemy unit in combat with the Shadow Queen.');
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), CROWN_OF_SERPENTS_ID];
  const target = ctx.s.units[targetId]!;
  const plus = isConstricted(ctx.scenario, ctx.s, target) ? 2 : 0;
  const dice = d6s(ctx, 5);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: plus ? 'Crown of Serpents (5+, +2: constricted)' : 'Crown of Serpents (5+)',
    dice,
  });
  const st = dok(ctx.s, unit.owner)!;
  const open = CROWN_EFFECTS.filter((c) => !st.crownPicked.includes(c.id));
  const picks = Math.min(dice.filter((d) => d + plus >= 5).length, open.length);
  if (picks === 0) return;
  st.crownTarget = target.id;
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player: unit.owner,
    key: 'crown',
    title: 'Crown of Serpents',
    prompt: `Pick ${picks} effect${picks === 1 ? '' : 's'} for ${target.name}.`,
    options: open.map((c) => ({ id: c.id, label: c.label, detail: c.detail })),
    min: picks,
    max: picks,
    defaults: open.slice(0, picks).map((c) => c.id),
  });
}

function applyCrown(ctx: Ctx, player: PlayerId, ids: string[]): void {
  const st = dok(ctx.s, player)!;
  const target = st.crownTarget ? ctx.s.units[st.crownTarget] : undefined;
  st.crownTarget = null;
  if (!target) return;
  st.crownPicked = [...st.crownPicked, ...ids];
  for (const id of ids) {
    const label = CROWN_EFFECTS.find((c) => c.id === id)!.label;
    ctx.events.push({ t: 'note', text: `Crown of Serpents on ${target.name}: ${label}.` });
    if (id === 'mortal') {
      const roll = rollD3(ctx, player, 'Crown of Serpents');
      if (target.status === 'battlefield')
        inflictMortalDamage(ctx, target, roll, 'Crown of Serpents');
      continue;
    }
    addEffect(ctx.s, {
      id: CROWN_EFFECT_ID(id),
      name: `Crown of Serpents (${label})`,
      sourceUnit: target.id,
      targetUnit: target.id,
      owner: player,
      expires: 'turn',
    });
  }
}

// ─── The Iron Heart of Khaine (DK5c) ────────────────────────────────────────────

/** `player`'s Morathi-Khaine on the battlefield with The Iron Heart of Khaine, if any. */
function ironHeartOf(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined {
  return unitsOf(state, player).find((u) => hasAbility(scenario, u, IRON_HEART_ID));
}

/** `player`'s Shadow Queens on the battlefield. */
const shadowQueens = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player).filter((u) => isShadowQueen(scenario, u));

/** Frames that mean the ability that destroyed a unit is still being resolved. */
const RESOLVING: ReadonlySet<string> = new Set([
  'resolve',
  'allocate',
  'targets',
  'place',
  'spell',
  'prayer',
  'castReact',
  'chantReact',
  'ability',
  'sweep',
  'vengeance',
]);

export const IRON_HEART_EFFECTS: readonly { id: string; label: string; detail: string }[] = [
  {
    id: 'veil',
    label: 'Unseen',
    detail:
      'Until the start of your next turn, Morathi-Khaine is only visible to enemy units within her combat range.',
  },
  { id: 'heal', label: 'Heal Morathi-Khaine', detail: 'Heal (D6) Morathi-Khaine.' },
  { id: 'healQueen', label: 'Heal the Shadow Queen', detail: 'Heal (D6) the Shadow Queen.' },
  {
    id: 'move',
    label: 'The Shadow Queen moves',
    detail:
      'The Shadow Queen uses Normal Move, or Retreat if she is in combat, as if it were your movement phase. After a Retreat in the combat phase she cannot fight this phase.',
  },
  {
    id: 'redeploy',
    label: 'Set Morathi-Khaine up again',
    detail: 'Remove Morathi-Khaine and set her up again more than 9" from all enemy units.',
  },
  {
    id: 'control',
    label: 'Control 5 and 15',
    detail: "For the rest of the turn, Morathi-Khaine's Control is 5 and the Shadow Queen's is 15.",
  },
];
const IRON_HEART_EFFECT_ID = (id: string): string => `${IRON_HEART_ID}:${id}`;

function ironHeartOptions(scenario: Scenario, state: GameState, morathi: UnitState): string[] {
  const queens = shadowQueens(scenario, state, morathi.owner);
  return IRON_HEART_EFFECTS.map((e) => e.id).filter((id) => {
    switch (id) {
      case 'heal':
        return morathi.damage > 0;
      case 'healQueen':
        return queens.some((q) => q.damage > 0);
      case 'move':
        return queens.some((q) => profileOf(scenario, q).move > 0);
      default:
        return true;
    }
  });
}

/** The NPC's pick: heal Morathi-Khaine or the Shadow Queen if wounded, else stay unseen. */
function npcIronHeart(
  scenario: Scenario,
  state: GameState,
  morathi: UnitState,
  options: string[],
): string {
  const queen = shadowQueens(scenario, state, morathi.owner)[0];
  if (options.includes('heal') && morathi.damage >= 3) return 'heal';
  if (options.includes('healQueen') && (queen?.damage ?? 0) >= 3) return 'healQueen';
  return 'veil';
}

function askIronHeart(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st || st.ironHeart <= 0) return;
  if (ctx.s.stack.some((f) => RESOLVING.has(f.t))) return;
  const morathi = ironHeartOf(ctx.scenario, ctx.s, player);
  if (!morathi) {
    st.ironHeart = 0;
    return;
  }
  st.ironHeart -= 1;
  const ids = ironHeartOptions(ctx.scenario, ctx.s, morathi);
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'ironHeart',
    title: 'The Iron Heart of Khaine',
    prompt: 'You performed a blood rite: pick 1 effect.',
    options: ids.map((id) => {
      const e = IRON_HEART_EFFECTS.find((x) => x.id === id)!;
      return { id, label: e.label, detail: e.detail };
    }),
    min: 1,
    max: 1,
    defaults: [npcIronHeart(ctx.scenario, ctx.s, morathi, ids)],
  });
}

function applyIronHeart(ctx: Ctx, player: PlayerId, id: string | undefined): void {
  const { s, scenario } = ctx;
  const morathi = ironHeartOf(scenario, s, player);
  if (!morathi || !id) return;
  const queens = shadowQueens(scenario, s, player);
  const label = IRON_HEART_EFFECTS.find((e) => e.id === id)?.label ?? id;
  ctx.events.push({ t: 'note', text: `The Iron Heart of Khaine: ${label}.` });
  const effect = (key: string, target: UnitState, expires: 'turn' | 'startOfNextTurn') =>
    addEffect(s, {
      id: IRON_HEART_EFFECT_ID(key),
      name: `The Iron Heart of Khaine (${label})`,
      sourceUnit: morathi.id,
      targetUnit: target.id,
      owner: player,
      expires,
    });
  switch (id) {
    case 'veil':
      effect('veil', morathi, 'startOfNextTurn');
      return;
    case 'heal':
    case 'healQueen': {
      const target = id === 'heal' ? morathi : queens.find((q) => q.damage > 0);
      if (!target) return;
      const roll = rollD6(ctx);
      ctx.events.push({
        t: 'roll',
        player,
        label: 'The Iron Heart of Khaine: Heal (D6)',
        dice: [roll],
      });
      healUnit(ctx, target, roll, 'The Iron Heart of Khaine');
      return;
    }
    case 'move': {
      const queen = queens[0];
      if (!queen) return;
      const engaged = inCombat(scenario, s, queen);
      // Designer's note: after a Retreat in the combat phase she cannot fight this phase.
      if (engaged && s.phase === 'combat') queen.fought = true;
      s.stack.push({
        t: 'place',
        unit: queen.id,
        reason: engaged ? 'retreat' : 'normal',
        allowance: profileOf(scenario, queen).move,
        dice: [],
      });
      return;
    }
    case 'redeploy':
      s.stack.push({
        t: 'place',
        unit: morathi.id,
        reason: 'relocate',
        allowance: 0,
        dice: [],
        minEnemyGap: IRON_HEART_GAP,
        relocate: { kind: 'ironHeart' },
      });
      return;
    case 'control':
      effect('control5', morathi, 'turn');
      for (const q of queens) effect('control15', q, 'turn');
      return;
  }
}

// ─── Two Bodies, One Soul (DK5d) ────────────────────────────────────────────────

/** Morathi-Khaine or the Shadow Queen. */
const isMorathiOrQueen = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).name === MORATHI || isShadowQueen(scenario, unit);

const TWO_BODIES_RANGE = 3;

/**
 * Two Bodies, One Soul's targets for `player`: a destroyed friendly Morathi-Khaine or Shadow
 * Queen not yet replaced, once Blessings of Khaine has been used 3 or more times, if the army
 * has the ability (even on a destroyed unit) and has not used it this battle.
 */
export function twoBodiesTargets(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] {
  const st = dok(state, player);
  if (!st || st.twoBodiesUsed || st.blessingsUsed < 3) return [];
  const mine = state.unitOrder.map((id) => state.units[id]!).filter((u) => u.owner === player);
  if (!mine.some((u) => hasAbility(scenario, u, TWO_BODIES_ID))) return [];
  return mine.filter(
    (u) => u.status === 'destroyed' && !u.replaced && isMorathiOrQueen(scenario, u),
  );
}

/** Offered on a friendly Morathi-Khaine or Shadow Queen on the battlefield: the set-up is near her. */
function twoBodiesOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownHeroPhase(state, unit, decision) || !isMorathiOrQueen(scenario, unit)) return [];
  const targets = twoBodiesTargets(scenario, state, unit.owner).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: TWO_BODIES_ID,
      name: 'Two Bodies, One Soul',
      kind: 'activated',
      targets,
    },
  ];
}

/**
 * A legal spot for the replacement on top of the stack when it must be set up near other units
 * (Two Bodies, One Soul): rings around each of them, nearest first. Null if none is found.
 */
export function nearReplacementPlacement(engine: Engine, state: GameState): Placement | null {
  const top = state.stack[state.stack.length - 1];
  const near = top?.t === 'place' && top.reason === 'replacement' ? top.replacement?.near : null;
  if (!near || top?.t !== 'place') return null;
  const unit = state.units[top.unit]!;
  for (const id of near.units) {
    const anchor = state.units[id];
    if (anchor?.status !== 'battlefield' || anchor.id === unit.id) continue;
    const c = unitCentre(anchor);
    for (let r = 1; r <= 10; r += 0.5) {
      for (let a = 0; a < 360; a += 30) {
        const centre = {
          x: c.x + Math.cos((a * Math.PI) / 180) * r,
          y: c.y + Math.sin((a * Math.PI) / 180) * r,
        };
        const p = formPlacement(engine.scenario, unit, centre, a + 180);
        if (engine.checkPlacement(state, p).length === 0) return p;
      }
    }
  }
  return null;
}

function useTwoBodies(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  const decision: Decision = { kind: 'main', player: s.active, phase: s.phase };
  const option = unit ? twoBodiesOption(scenario, s, unit, decision)[0] : undefined;
  if (!unit || option?.t !== 'ability') illegal('Two Bodies, One Soul cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick a destroyed Morathi-Khaine or Shadow Queen.');
  }
  const target = s.units[targetId]!;
  const undo = {
    unit: JSON.parse(JSON.stringify(target)) as UnitState,
    player: JSON.parse(JSON.stringify(s.players[target.owner])) as PlayerState,
  };
  dok(s, target.owner)!.twoBodiesUsed = true;
  // An identical unit: every model, no damage. Core 24.2: it cannot be replaced again.
  for (const m of target.models) m.alive = true;
  target.damage = 0;
  target.maxModels = target.models.length;
  target.replaced = true;
  const anchors = unitsOf(s, target.owner)
    .filter((u) => isMorathiOrQueen(scenario, u))
    .map((u) => u.id);
  // Start the set-up beside the unit that used the ability.
  const at = unit.models.find((m) => m.alive)!;
  target.models.forEach((m) => Object.assign(m, { x: at.x, y: at.y }));
  ctx.events.push({
    t: 'note',
    text: `Two Bodies, One Soul: ${target.name} returns within ${TWO_BODIES_RANGE}" of ${unit.name}.`,
  });
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    minEnemyGap: 0,
    replacement: { undo, near: { units: anchors, range: TWO_BODIES_RANGE } },
  });
}

// ─── Warscroll abilities and enhancements (DK6) ─────────────────────────────────

export const PARAGON_OF_SLAUGHTER_ID = '5a00-c86a-30ba-19c0';
export const WITCHBREW_ID = '4966-071f-46db-2e0e';
export const WICKED_WARDENS_ID = 'c80d-5335-62e3-479c';
export const CRYSTAL_TOUCH_ID = '2b25-1514-4bd8-1438';
export const SHADOW_LEAP_ID = '1e1a-84ff-c9f6-9f05';
/** The units whose cauldron Wicked Wardens is measured from. */
const WARDEN_SOURCES = [
  'Hag Queen on Cauldron of Blood',
  'Slaughter Queen on Cauldron of Blood',
  'Shrine of Dark Tribute',
];

/** "Once Per Turn (Army)": recorded on the player, cleared at the start of each turn. */
const armyUsedThisTurn = (state: GameState, player: PlayerId, id: string): boolean =>
  (state.players[player].usedOncePerTurn ?? []).includes(id);

function markUsed(ctx: Ctx, unit: UnitState, id: string, army: boolean): void {
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), id];
  if (!army) return;
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
}

/** Whether the enhancements `unit` carries include `id`. */
const carries = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

/** Paragon of Slaughter's targets: visible friendly DAUGHTERS OF KHAINE INFANTRY wholly within 12". */
export function paragonTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return legalTargetsForSpec(scenario, state, unit, {
    side: 'friendly',
    range: WARSCROLL_RANGE,
    whollyWithin: true,
    keywords: [DOK, 'INFANTRY'],
    filter: (_sc, _st, _src, t) => !t.isManifestation,
  });
}

function paragonOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownHeroPhase(state, unit, decision)) return [];
  if (!hasExalted(scenario, state, unit, PARAGON_OF_SLAUGHTER_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, PARAGON_OF_SLAUGHTER_ID)) return [];
  const targets = paragonTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  const sure = inCombat(scenario, state, unit);
  return [
    {
      t: 'ability',
      abilityId: PARAGON_OF_SLAUGHTER_ID,
      name: sure ? 'Paragon of Slaughter (+1 Rend)' : 'Paragon of Slaughter (3+: +1 Rend)',
      kind: 'activated',
      targets,
    },
  ];
}

function useParagon(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (!unit) illegal('No such unit.');
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = paragonOption(ctx.scenario, ctx.s, unit, decision)[0];
  if (option?.t !== 'ability') illegal('Paragon of Slaughter cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick a visible friendly Daughters of Khaine Infantry unit wholly within 12".');
  }
  markUsed(ctx, unit, PARAGON_OF_SLAUGHTER_ID, true);
  const target = ctx.s.units[targetId]!;
  if (!inCombat(ctx.scenario, ctx.s, unit)) {
    const die = rollD6(ctx);
    ctx.events.push({
      t: 'roll',
      player: unit.owner,
      label: 'Paragon of Slaughter (3+)',
      dice: [die],
    });
    if (die < 3) return;
  }
  addEffect(ctx.s, {
    id: PARAGON_OF_SLAUGHTER_ID,
    name: 'Paragon of Slaughter',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Paragon of Slaughter: +1 Rend for ${target.name}'s melee weapons this turn.`,
  });
}

/** Witchbrew's targets: visible friendly non-UNIQUE DAUGHTERS OF KHAINE units wholly within 12". */
export function witchbrewTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return legalTargetsForSpec(scenario, state, unit, {
    side: 'friendly',
    range: WARSCROLL_RANGE,
    whollyWithin: true,
    keywords: [DOK],
    excludeKeywords: ['UNIQUE'],
    filter: (_sc, _st, _src, t) => !t.isManifestation,
  });
}

function witchbrewOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownHeroPhase(state, unit, decision)) return [];
  if (!carries(scenario, unit, WITCHBREW_ID) || usedThisTurn(unit, WITCHBREW_ID)) return [];
  const targets = witchbrewTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: WITCHBREW_ID,
      name: 'Witchbrew (3+: ignore negative save modifiers)',
      kind: 'activated',
      targets,
    },
  ];
}

function useWitchbrew(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (!unit) illegal('No such unit.');
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = witchbrewOption(ctx.scenario, ctx.s, unit, decision)[0];
  if (option?.t !== 'ability') illegal('Witchbrew cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick a visible friendly non-Unique Daughters of Khaine unit wholly within 12".');
  }
  markUsed(ctx, unit, WITCHBREW_ID, false);
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Witchbrew (3+)', dice: [die] });
  if (die < 3) return;
  const target = ctx.s.units[targetId]!;
  addEffect(ctx.s, {
    id: WITCHBREW_ID,
    name: 'Witchbrew',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Witchbrew: ${target.name} ignores negative modifiers to its save rolls until your next turn.`,
  });
}

/** Wicked Wardens: wholly within 12" of a friendly cauldron (or Shrine of Dark Tribute). */
export function wardensActive(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  return unitsOf(state, unit.owner).some(
    (src) =>
      src.status === 'battlefield' &&
      WARDEN_SOURCES.includes(profileOf(scenario, src).name) &&
      unitWhollyWithin(scenario, src, unit, WARSCROLL_RANGE),
  );
}

/** Crystal Touch's targets: enemy INFANTRY or CAVALRY units in combat with `unit`. */
export function crystalTouchTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return enemiesInCombat(scenario, state, unit).filter(
    (e) =>
      !e.isManifestation &&
      (hasKeyword(scenario, e, 'INFANTRY') || hasKeyword(scenario, e, 'CAVALRY')),
  );
}

function crystalTouchOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!hasAbility(scenario, unit, CRYSTAL_TOUCH_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, CRYSTAL_TOUCH_ID)) return [];
  const targets = crystalTouchTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: CRYSTAL_TOUCH_ID,
      name: 'Crystal Touch (roll up to Health: Strike-last)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useCrystalTouch(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (!unit || crystalTouchOption(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Crystal Touch cannot be used now.');
  }
  const targets = crystalTouchTargets(ctx.scenario, ctx.s, unit).map((u) => u.id);
  if (!targetId || !targets.includes(targetId)) {
    illegal('Pick an enemy Infantry or Cavalry unit in combat with this unit.');
  }
  markUsed(ctx, unit, CRYSTAL_TOUCH_ID, true);
  const target = ctx.s.units[targetId]!;
  const health = profileOf(ctx.scenario, target).health;
  const die = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Crystal Touch (${health} or less)`,
    dice: [die],
  });
  if (die > health) return;
  addEffect(ctx.s, {
    id: CRYSTAL_TOUCH_ID,
    name: 'Crystal Touch',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Crystal Touch: ${target.name} has Strike-last for the rest of the turn.`,
  });
}

function shadowLeapOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'movement') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield' || state.stack.length > 0) {
    return [];
  }
  // The Shadeborn's Shadow Leap is not once per turn for the army (I204).
  const id = hasAbility(scenario, unit, SHADOW_LEAP_ID)
    ? SHADOW_LEAP_ID
    : hasOwn(scenario, unit, SHADEBORN_LEAP_ID)
      ? SHADEBORN_LEAP_ID
      : null;
  if (!id || hasMovedThisPhase(unit)) return [];
  if (id === SHADOW_LEAP_ID && armyUsedThisTurn(state, unit.owner, SHADOW_LEAP_ID)) return [];
  return [
    {
      t: 'ability',
      abilityId: id,
      name: 'Shadow Leap (set up again more than 9" away)',
      kind: 'activated',
      targets: [],
    },
  ];
}

function useShadowLeap(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (!unit || shadowLeapOption(ctx.scenario, ctx.s, unit, decision).length === 0) {
    illegal('Shadow Leap cannot be used now.');
  }
  // Skipping the set-up takes the use back (as Shadowcreep, I103).
  const undo = JSON.parse(JSON.stringify(ctx.s.players[unit.owner])) as PlayerState;
  const option = shadowLeapOption(ctx.scenario, ctx.s, unit, decision)[0];
  if (option?.t === 'ability' && option.abilityId === SHADOW_LEAP_ID) {
    markUsed(ctx, unit, SHADOW_LEAP_ID, true);
  }
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: SHADOW_LEAP_GAP,
    relocate: { kind: 'shadowLeap', undo },
  });
}

// ─── Warscroll abilities and Hand of Khaine (DK6b) ──────────────────────────────

export const FIRE_AND_FLIGHT_ID = 'a454-bea2-61a4-a2c0';
export const FIGHT_AND_FLIGHT_ID = '73b1-d6ce-3015-d404';
export const CATECHISMS_ID = '14e2-ceb9-c771-8206';
export const CRIMSON_OFFERINGS_ID = '863b-54a7-0844-dbeb';
export const HAND_OF_KHAINE_ID = 'dba4-17a7-3f99-7253';
const FIGHT_AND_FLIGHT_MOVE = 12;

/** Whether no ability, attack or move is still being resolved. */
const settled = (s: GameState): boolean => !s.stack.some((f) => RESOLVING.has(f.t));

// Fire and Flight (Khinerai Heartrenders)

/** Asks a unit that has shot, once its Shoot ability is resolved, whether to move 2D6". */
function askFireAndFlight(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st || !settled(ctx.s)) return;
  if (armyUsedThisTurn(ctx.s, player, FIRE_AND_FLIGHT_ID)) return;
  const asked = st.fireFlightAsked ?? [];
  const unit = unitsOf(ctx.s, player).find(
    (u) =>
      u.shot &&
      u.status === 'battlefield' &&
      !asked.includes(u.id) &&
      hasAbility(ctx.scenario, u, FIRE_AND_FLIGHT_ID),
  );
  if (!unit) return;
  st.fireFlightAsked = [...asked, unit.id];
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'fireFlight',
    title: 'Fire and Flight',
    prompt: `${unit.name} has shot: move it 2D6" (not into combat at any point of the move)?`,
    options: [{ id: unit.id, label: 'Move 2D6"', detail: 'Once per turn for the army.' }],
    min: 0,
    max: 1,
    defaults: [],
  });
}

function startFireAndFlight(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  if (!unit || unit.status !== 'battlefield') return;
  markUsed(ctx, unit, FIRE_AND_FLIGHT_ID, true);
  const dice = d6s(ctx, 2);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Fire and Flight (2D6")', dice });
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: dice[0]! + dice[1]!,
    dice,
    neverInCombat: true,
  });
}

// Fight and Flight (Khinerai Lifetakers): a FIGHT ability, offered while fighters are picked

function fightAndFlightOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'fightPick' || decision.player !== unit.owner) return [];
  if (!hasAbility(scenario, unit, FIGHT_AND_FLIGHT_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, FIGHT_AND_FLIGHT_ID)) return [];
  if (!inCombat(scenario, state, unit)) return [];
  if (!eligibleFighters(scenario, state, unit.owner).some((u) => u.id === unit.id)) return [];
  return [
    {
      t: 'ability',
      abilityId: FIGHT_AND_FLIGHT_ID,
      name: 'Fight and Flight (move 12" out of combat)',
      kind: 'activated',
      targets: [],
    },
  ];
}

function useFightAndFlight(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  const decision = unit ? decisionOf(ctx.scenario, ctx.s) : null;
  if (
    !unit ||
    !decision ||
    fightAndFlightOption(ctx.scenario, ctx.s, unit, decision).length === 0
  ) {
    illegal('Fight and Flight cannot be used now.');
  }
  markUsed(ctx, unit, FIGHT_AND_FLIGHT_ID, true);
  // It is the unit's Fight ability for the phase, picked in turn like any fight.
  ctx.s.fightTier = currentFightTier(ctx.scenario, ctx.s);
  ctx.s.fightPicker = opponent(unit.owner);
  unit.fought = true;
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance: FIGHT_AND_FLIGHT_MOVE,
    dice: [],
    leaveCombat: true,
    crossDamage: 'Fight and Flight',
  });
}

// Catechisms of Violence (Hag Queen, Exalted) and Hand of Khaine (heroic trait)

function catechismsOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!hasExalted(scenario, state, unit, CATECHISMS_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, CATECHISMS_ID)) return [];
  return [
    {
      ability: 'pack',
      abilityId: CATECHISMS_ID,
      name: 'Catechisms of Violence (ritual points after fights)',
      unit: unit.id,
      cost: 0,
      targets: [],
    },
  ];
}

function useCatechisms(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  if (!unit || catechismsOption(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Catechisms of Violence cannot be used now.');
  }
  markUsed(ctx, unit, CATECHISMS_ID, true);
  addEffect(ctx.s, {
    id: CATECHISMS_ID,
    name: 'Catechisms of Violence',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Catechisms of Violence: each fight by a Daughters of Khaine unit wholly within 12" of ${unit.name} gives a Priest a ritual point this turn.`,
  });
}

/** The Priests a Catechisms of Violence of `hag` can give a ritual point to. */
export function catechismPriests(
  scenario: Scenario,
  state: GameState,
  hag: UnitState,
): UnitState[] {
  return legalTargetsForSpec(scenario, state, hag, {
    side: 'friendly',
    range: WARSCROLL_RANGE,
    whollyWithin: true,
    keywords: [DOK, 'PRIEST'],
    filter: (_sc, _st, _src, t) => !t.isManifestation,
  });
}

export function handOfKhaineTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return enemiesInCombat(scenario, state, unit).filter(
    (e) => !e.isManifestation && hasKeyword(scenario, e, 'HERO'),
  );
}

function handOfKhaineOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, HAND_OF_KHAINE_ID) || usedThisTurn(unit, HAND_OF_KHAINE_ID)) {
    return [];
  }
  const targets = handOfKhaineTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: HAND_OF_KHAINE_ID,
      name: 'Hand of Khaine (2D6 above Health: slain)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useHandOfKhaine(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (!unit || handOfKhaineOption(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Hand of Khaine cannot be used now.');
  }
  const targets = handOfKhaineTargets(ctx.scenario, ctx.s, unit).map((u) => u.id);
  if (!targetId || !targets.includes(targetId)) {
    illegal('Pick an enemy Hero in combat with this unit.');
  }
  markUsed(ctx, unit, HAND_OF_KHAINE_ID, false);
  const target = ctx.s.units[targetId]!;
  const health = profileOf(ctx.scenario, target).health;
  const dice = d6s(ctx, 2);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Hand of Khaine (above ${health})`,
    dice,
  });
  if (dice[0]! + dice[1]! <= health) return;
  destroyUnit(ctx, target, 'Hand of Khaine');
  dok(ctx.s, unit.owner)!.handFights = unit.id;
  ctx.events.push({
    t: 'note',
    text: `Hand of Khaine: ${target.name} is slain, and ${unit.name} can fight twice this phase.`,
  });
}

/**
 * Once a unit's Fight ability is resolved: Hand of Khaine lets it fight again (with Strike-last),
 * and each Catechisms of Violence in play may give a Priest a ritual point.
 */
function afterFights(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st || ctx.s.phase !== 'combat' || !settled(ctx.s)) return;
  const { s, scenario } = ctx;
  for (const unit of unitsOf(s, player)) {
    const seen = st.fightsSeen ?? [];
    if (!unit.fought || seen.includes(unit.id)) continue;
    st.fightsSeen = [...seen, unit.id];
    worshippersFight(ctx, unit);
    if (st.handFights === unit.id) {
      st.handFights = null;
      st.fightsSeen = st.fightsSeen.filter((id) => id !== unit.id);
      if (st.worshippers) {
        st.worshippers.asked = st.worshippers.asked.filter((id) => id !== unit.id);
      }
      if (unit.status === 'battlefield') {
        unit.fought = false;
        addEffect(s, {
          id: HAND_OF_KHAINE_ID,
          name: 'Hand of Khaine (Strike-last)',
          sourceUnit: unit.id,
          targetUnit: unit.id,
          owner: unit.owner,
          expires: 'turn',
        });
        ctx.events.push({
          t: 'note',
          text: `Hand of Khaine: ${unit.name} can fight again this phase, with Strike-last.`,
        });
      }
    } else if (danceAgain(s, unit)) {
      st.fightsSeen = st.fightsSeen.filter((id) => id !== unit.id);
      if (st.worshippers) {
        st.worshippers.asked = st.worshippers.asked.filter((id) => id !== unit.id);
      }
      unit.fought = false;
      addEffect(s, {
        id: DANCE_LAST_ID,
        name: 'Dance of Doom (Strike-last)',
        sourceUnit: unit.id,
        targetUnit: unit.id,
        owner: unit.owner,
        expires: 'turn',
      });
      ctx.events.push({
        t: 'note',
        text: `Dance of Doom: ${unit.name} can fight again this phase, with Strike-last.`,
      });
    }
    if (!hasKeyword(scenario, unit, DOK)) continue;
    for (const eff of s.effects ?? []) {
      if (eff.id !== CATECHISMS_ID || eff.owner !== player) continue;
      const hag = s.units[eff.sourceUnit];
      if (!hag || hag.status !== 'battlefield') continue;
      const near =
        unit.status === 'battlefield' &&
        unitWhollyWithin(scenario, hag, unit, WARSCROLL_RANGE) &&
        isUnitVisible(scenario, s, hag, unit);
      if (!near) continue;
      const priests = catechismPriests(scenario, s, hag);
      if (priests.length === 0) continue;
      pushPackChoice(ctx, {
        packId: DOK_PACK_ID,
        player,
        key: 'catechism',
        title: 'Catechisms of Violence',
        prompt: `${unit.name} has fought: pick a Priest to gain 1 ritual point.`,
        options: priests.map((p) => ({ id: p.id, label: p.name })),
        min: 0,
        max: 1,
        defaults: [priests[0]!.id],
      });
    }
  }
}

// Crimson Offerings (Blood Hags)

/** Notes when a Blood Hags unit's combat attacks destroy an enemy unit this turn. */
function noteCrimson(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st || st.crimson) return;
  const { s, scenario } = ctx;
  const struck = new Set<string>();
  for (const e of ctx.events) {
    if (e.t !== 'attacks' || e.mode !== 'fight') continue;
    const attacker = s.units[e.attacker];
    if (attacker?.owner === player && hasAbility(scenario, attacker, CRIMSON_OFFERINGS_ID)) {
      struck.add(e.target);
    }
  }
  if (struck.size === 0) return;
  for (const e of ctx.events) {
    if (e.t === 'damage' && e.destroyed && struck.has(e.unit)) {
      st.crimson = true;
      return;
    }
  }
}

/** Blessings of Khaine picks 2 when Crimson Offerings can be used. */
function crimsonOffering(ctx: Ctx, player: PlayerId): boolean {
  const st = dok(ctx.s, player);
  return (
    !!st?.crimson &&
    !armyUsedThisTurn(ctx.s, player, CRIMSON_OFFERINGS_ID) &&
    unitsOf(ctx.s, player).some((u) => hasAbility(ctx.scenario, u, CRIMSON_OFFERINGS_ID))
  );
}

export const DAUGHTERS_OF_KHAINE_EXTENSION: EngineExtension = {
  packId: DOK_PACK_ID,
  factions: [DOK_FACTION],
  initArmy(): DokState {
    return {
      anointed: [],
      blessings: [],
      rites: 0,
      ritesTotal: 0,
      rited: [],
      anointedHit: [],
      mineContest: [],
      enemyContest: [],
      nearPlace: [],
      succession: false,
      communion: [],
      warCryUsed: false,
      warCryPending: null,
      warCry: null,
      blessingsUsed: 0,
      fanatical: [],
      blademasterUsed: false,
      blademasterTarget: null,
      coilsUsed: false,
      crownPicked: [],
      crownTarget: null,
      ironHeart: 0,
      twoBodiesUsed: false,
      fireFlightAsked: [],
      fightsSeen: [],
      handFights: null,
      crimson: false,
      loyal: [],
      worshippers: { asked: [], next: null, after: null },
      prophecy: {},
      exiled: [],
      omensBy: null,
      giftUsed: false,
      shadowsAuto: [],
      ritual: null,
    };
  },
  startOfRound(ctx, player) {
    if (ctx.s.round === 1) {
      askLoyal(ctx, player);
      askAnointed(ctx, player, 'The first battle round begins');
    }
  },
  startOfTurn(ctx, player) {
    const st = dok(ctx.s, player);
    if (!st) return;
    st.rites = 0;
    st.rited = [];
    st.anointedHit = [];
    st.warCryUsed = false;
    st.warCryPending = null;
    st.blademasterUsed = false;
    st.coilsUsed = false;
    st.crownPicked = [];
    if (st.fireFlightAsked) st.fireFlightAsked = [];
    if (st.crimson) st.crimson = false;
    // Fanatical Blademaster lasts until the start of its army's next turn.
    if (player === ctx.s.active) {
      st.fanatical = [];
      endExile(ctx, st);
    } else askHereticsBane(ctx, player);
    askTenebrous(ctx, player);
  },
  startOfPhase(ctx, player) {
    croneseerPoints(ctx, player);
    offerBladeBrew(ctx, player);
    snapshot(ctx, player, true);
    snapshotPlaces(ctx, player);
    const st = dok(ctx.s, player);
    if (st?.fightsSeen?.length) st.fightsSeen = [];
    if (st?.handFights) st.handFights = null;
    if (st?.worshippers?.asked.length) st.worshippers = { asked: [], next: null, after: null };
    if (st?.succession) {
      st.succession = false;
      askAnointed(ctx, player, 'Bloody Succession');
    }
  },
  afterAction(ctx, player) {
    countRites(ctx, player);
    snapshot(ctx, player, false);
    noteWarCryCharge(ctx, player);
    noteCrimson(ctx, player);
    noteEdge(ctx, player);
    noteHeartseekers(ctx, player);
    noteSpasms(ctx, player);
  },
  afterActionChoices(ctx, player) {
    askWarCry(ctx, player);
    askIronHeart(ctx, player);
    askWorshippers(ctx, player);
    afterFights(ctx, player);
    askFireAndFlight(ctx, player);
    askRepulsion(ctx, player);
  },
  turnEndChoices(ctx, player) {
    finalFrenzy(ctx, player);
    askDarklingElixir(ctx, player);
    askLariat(ctx, player);
    askBlessing(ctx, player);
    const st = dok(ctx.s, player);
    if (st?.succession) {
      st.succession = false;
      askAnointed(ctx, player, 'Bloody Succession');
    }
  },
  unitOptions(scenario, state, unit, decision) {
    return [
      ...communionOption(scenario, state, unit, decision),
      ...callToMurderOption(scenario, state, unit, decision),
      ...matriarchOption(scenario, state, unit, decision),
      ...blademasterOption(scenario, state, unit, decision),
      ...twoBodiesOption(scenario, state, unit, decision),
      ...paragonOption(scenario, state, unit, decision),
      ...fightAndFlightOption(scenario, state, unit, decision),
      ...witchbrewOption(scenario, state, unit, decision),
      ...shadowLeapOption(scenario, state, unit, decision),
      ...frenziedOption(scenario, state, unit, decision),
      ...glareOption(scenario, state, unit, decision),
      ...idolOption(scenario, state, unit, decision),
      ...gazeOption(scenario, state, unit, decision),
      ...auraOption(scenario, state, unit, decision),
      ...giftOption(scenario, state, unit, decision),
      ...ritualsOption(scenario, state, unit, decision),
      ...bladeBrewOption(scenario, state, unit, decision),
    ];
  },
  startOfCombatOptions(scenario, state, player) {
    return unitsOf(state, player)
      .flatMap((u) => [
        ...coilsOption(scenario, state, u),
        ...crownOption(scenario, state, u),
        ...crystalTouchOption(scenario, state, u),
        ...handOfKhaineOption(scenario, state, u),
        ...catechismsOption(scenario, state, u),
        ...edgeOption(scenario, state, u),
        ...coilsOfViperOption(scenario, state, u),
        ...duellistOption(scenario, state, u),
        ...danceOption(scenario, state, u),
        ...ironscaleOption(scenario, state, u),
        ...acrobaticOption(scenario, state, u),
        ...maskOption(scenario, state, u),
      ])
      .concat(
        hiddenUnits(scenario, state, player).flatMap((u) => shadowsOption(scenario, state, u)),
      );
  },
  useAbility(ctx, action) {
    if (action.abilityId === IN_DARK_COMMUNION_ID) {
      useCommunion(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === DIVINE_MATRIARCH_ID) {
      useMatriarch(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === FANATICAL_BLADEMASTER_ID) {
      useBlademaster(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === COILS_OF_THE_SHADOW_ID) {
      useCoils(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === CROWN_OF_SERPENTS_ID) {
      useCrown(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === TWO_BODIES_ID) {
      useTwoBodies(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === PARAGON_OF_SLAUGHTER_ID) {
      useParagon(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === WITCHBREW_ID) {
      useWitchbrew(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === CRYSTAL_TOUCH_ID) {
      useCrystalTouch(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === UNNATURAL_EDGE_ID) {
      useEdge(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === CRUSHING_COILS_ID) {
      useCrushingCoils(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === SHADOW_LEAP_ID || action.abilityId === SHADEBORN_LEAP_ID) {
      useShadowLeap(ctx, action.unit);
      return true;
    }
    if (action.abilityId === ACROBATIC_BLOODSHED_ID) {
      useAcrobatic(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === RITUALS_OF_PROPHECY_ID) {
      useRituals(ctx, action.unit);
      return true;
    }
    if (action.abilityId === MORGWAETH_WITCHBREW_ID) {
      useBladeBrew(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === STRIKE_FROM_SHADOWS_ID) {
      useShadows(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === MASK_OF_MIRRORS_ID) {
      useMask(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === FIGHT_AND_FLIGHT_ID) {
      useFightAndFlight(ctx, action.unit);
      return true;
    }
    if (action.abilityId === CATECHISMS_ID) {
      useCatechisms(ctx, action.unit);
      return true;
    }
    if (action.abilityId === MURDEROUS_DUELLIST_ID) {
      useDuellist(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === ROARING_IDOL_ID) {
      useIdol(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === WRACKING_GAZE_ID) {
      useGaze(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === GIFT_OF_FORESIGHT_ID) {
      useGift(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === AURA_OF_AGONY_ID) {
      useAura(ctx, action.unit);
      return true;
    }
    if (action.abilityId === DANCE_OF_DEATH_ID) {
      useDance(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === IRONSCALES_FURY_ID) {
      useIronscale(ctx, action.unit);
      return true;
    }
    if (action.abilityId === EXSANGUINATING_GLARE_ID) {
      useGlare(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === FRENZIED_SLAUGHTER_ID) {
      useFrenzied(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId === HAND_OF_KHAINE_ID) {
      useHandOfKhaine(ctx, action.unit, action.target);
      return true;
    }
    if (action.abilityId !== CALL_TO_MURDER_ID) return false;
    const unit = ctx.s.units[action.unit];
    if (!unit) illegal('No such unit.');
    const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
    if (callToMurderOption(ctx.scenario, ctx.s, unit, decision).length === 0) {
      illegal('Call to Murder cannot be used now.');
    }
    unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), CALL_TO_MURDER_ID];
    const st = dok(ctx.s, unit.owner)!;
    const active = byPreference(st.blessings);
    pushPackChoice(ctx, {
      packId: DOK_PACK_ID,
      player: unit.owner,
      key: 'murderEnd',
      title: 'Call to Murder',
      prompt: 'Pick an active blessing to end.',
      options: blessingOptions(active),
      min: 1,
      max: 1,
      defaults: [active[active.length - 1]!],
    });
    return true;
  },
  onChoice(ctx, frame, ids) {
    const player = frame.player;
    const st = dok(ctx.s, player);
    if (!st) return;
    const id = ids[0];
    switch (frame.key) {
      case 'anointed': {
        if (!id) return;
        st.anointed.push(id);
        ctx.events.push({
          t: 'note',
          text: `Anointed Ritualist: ${ctx.s.units[id]?.name ?? id} is anointed.`,
        });
        return;
      }
      case 'blessing':
        if (!id) return;
        for (const b of ids) activate(ctx, player, b, 'Blessings of Khaine');
        if (ids.length > 1) {
          const p = ctx.s.players[player];
          p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), CRIMSON_OFFERINGS_ID];
          ctx.events.push({ t: 'note', text: 'Crimson Offerings: 2 blessings are picked.' });
        }
        st.blessingsUsed = (st.blessingsUsed ?? 0) + 1;
        return;
      case 'fireFlight':
        if (id) startFireAndFlight(ctx, id);
        return;
      case 'catechism': {
        const priest = id ? ctx.s.units[id] : undefined;
        if (!priest || priest.status !== 'battlefield') return;
        priest.ritualPoints = (priest.ritualPoints ?? 0) + 1;
        ctx.events.push({
          t: 'note',
          text: `Catechisms of Violence: ${priest.name} gains 1 ritual point (${priest.ritualPoints}).`,
        });
        return;
      }
      case 'blademaster':
        applyBlademaster(ctx, player, ids);
        return;
      case 'crown':
        applyCrown(ctx, player, ids);
        return;
      case 'ironHeart':
        applyIronHeart(ctx, player, ids[0]);
        return;
      case 'murderEnd': {
        if (!id) return;
        st.blessings = st.blessings.filter((b) => b !== id);
        ctx.events.push({ t: 'note', text: `Call to Murder: ${blessingLabel(id)} ends.` });
        const open = inactive(st);
        const preferred = byPreference(open.filter((b) => b !== id));
        pushPackChoice(ctx, {
          packId: DOK_PACK_ID,
          player,
          key: 'murderStart',
          title: 'Call to Murder',
          prompt: 'Pick a blessing that is not active to make it active.',
          options: blessingOptions(open),
          min: 1,
          max: 1,
          defaults: [preferred[0] ?? id],
        });
        return;
      }
      case 'murderStart':
        if (id) activate(ctx, player, id, 'Call to Murder');
        return;
      case 'warCry':
        if (id) startWarCryCharge(ctx, player, id);
        return;
      case 'hereticsBane':
        if (id) applyHereticsBane(ctx, player, id);
        return;
      case 'worshippers':
        if (id && st.worshippers) st.worshippers.next = id;
        return;
      case 'darkling':
        if (id) applyDarklingElixir(ctx, player, id);
        return;
      case 'loyal':
        if (id) applyLoyal(ctx, player, id);
        return;
      case 'tenebrous':
        if (id) applyTenebrous(ctx, player, id);
        return;
      case 'lariat':
        if (id) applyLariat(ctx, player, id);
        return;
      case 'repulsion':
        applyRepulsion(ctx, player, ids);
        return;
      case 'omens':
        applyOmens(ctx, st, ids);
        return;
      case 'bladeBrew':
        answerBladeBrew(ctx, id);
        return;
      case 'bloodRitual':
        answerRitual(ctx, st, id);
        return;
    }
  },
};

registerExtension(DAUGHTERS_OF_KHAINE_EXTENSION);
registerNpcHook(DAUGHTERS_OF_KHAINE_NPC);

// ─── Blessing effects ───────────────────────────────────────────────────────────

/**
 * Blessings of Khaine's effects, for friendly DAUGHTERS OF KHAINE units of an army with the
 * battle trait: grants (Haste, Zeal, Cruelty, Clarity) and attack modifiers (Ruthlessness,
 * Hatred, Shadow). Every Daughters of Khaine army has the trait, so its grants also carry the
 * In Dark Communion and Strident War Cry re-rolls.
 */
registerAbility({
  id: BLESSINGS_OF_KHAINE_ID,
  name: 'Blessings of Khaine',
  kind: 'activated',
  bsdata: true,
  battleTraitGrants: (unit, scenario, state) => {
    const communion = {
      ...(inDarkCommunion(state, unit) ? { castOrChantReroll: 'In Dark Communion' } : {}),
      ...(warCryReroll(state, unit) ? { chargeReroll: 'Strident War Cry' } : {}),
      ...iconGrants(scenario, state, unit),
    };
    if (
      (activeBlessings(state, unit.owner).length === 0 &&
        fanaticalBlessings(state, unit).length === 0 &&
        !honoured(scenario, state, unit)) ||
      !hasKeyword(scenario, unit, DOK)
    ) {
      return communion;
    }
    return {
      ...communion,
      ...(isBlessed(scenario, state, unit, 'haste') ? { moveBonus: 3 } : {}),
      ...(isBlessed(scenario, state, unit, 'zeal') && unit.charged ? { ward: 5 } : {}),
      ...(isBlessed(scenario, state, unit, 'cruelty')
        ? { retreatAndShoot: true, retreatAndCharge: true }
        : {}),
      ...(isBlessed(scenario, state, unit, 'clarity') ? { castingBonus: 1 } : {}),
    };
  },
  battleTraitModifiers: (sit, scenario, state) => {
    const out: Modifier[] = [];
    const { attacker, target } = sit;
    if (sit.mode === 'fight' && hasKeyword(scenario, attacker, DOK)) {
      if (isBlessed(scenario, state, attacker, 'ruthlessness')) {
        out.push({ stat: 'hit', value: 1, source: 'Blessing of Ruthlessness' });
      }
      if (isBlessed(scenario, state, attacker, 'hatred')) {
        out.push({ stat: 'wound', value: 1, source: 'Blessing of Hatred' });
      }
    }
    if (
      sit.mode === 'shoot' &&
      target.owner === opponent(attacker.owner) &&
      hasKeyword(scenario, target, DOK) &&
      isBlessed(scenario, state, target, 'shadow')
    ) {
      out.push({ stat: 'hit', value: -1, source: 'Blessing of Shadow' });
    }
    if (revulsion(scenario, state, target)) {
      out.push({ stat: 'save', value: 1, source: 'Consecrated Revulsion' });
    }
    return out;
  },
});

// ─── The Breath of Khaine (Coven of Blood) ──────────────────────────────────────

/** True when every living model of `unit` contests an objective its army controls. */
export function breathesKhaine(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield' || !hasKeyword(scenario, unit, DOK)) return false;
  let any = false;
  for (let i = 0; i < unit.models.length; i++) {
    if (!unit.models[i]!.alive) continue;
    const o = contestedObjective(scenario, unit, i, state);
    if (!o || controllerOf(state, o.id) !== unit.owner) return false;
    any = true;
  }
  return any;
}

/**
 * The Breath of Khaine (I155): while each model of a friendly DAUGHTERS OF KHAINE unit contests
 * an objective its army controls, its models are not visible to enemy models more than 9" away
 * (measured model to model).
 */
registerAbility({
  id: BREATH_OF_KHAINE_ID,
  name: 'The Breath of Khaine',
  kind: 'passive',
  bsdata: true,
  formationHidesModel: (scenario, state, attacker, attackerIdx, target, targetIdx) => {
    if (!breathesKhaine(scenario, state, target)) return false;
    const gap = footprintGap(
      modelFootprint(scenario, attacker, attackerIdx),
      modelFootprint(scenario, target, targetIdx),
    );
    return gap > BREATH_RANGE + DIST_EPS;
  },
});

// ─── Warscroll effects (DK5) ────────────────────────────────────────────────────

/** Battle Damaged (The Shadow Queen): at 10 or more damage points, Heartrender has 5 attacks. */
registerAbility(battleDamaged(SHADOW_QUEEN_BATTLE_DAMAGED_ID, 'Heartrender', 5));

/** Divine Matriarch (Morathi-Khaine): +1 to the target's casting and chanting rolls. */
registerAbility({
  id: DIVINE_MATRIARCH_ID,
  name: 'Divine Matriarch',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ castingBonus: 1 }),
});

/**
 * Surge of Hatred (Morathi-Khaine), casting value 7, Your Hero Phase: a friendly Shadow Queen
 * wholly within 12" and in combat fights at once as if it were your combat phase (pile in, then
 * attack), or each enemy unit in combat with a visible friendly non-Hero DAUGHTERS OF KHAINE
 * unit wholly within 12" takes D3 mortal damage (I158).
 */
registerAbility({
  id: SURGE_OF_HATRED_ID,
  name: 'Surge of Hatred',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'friendly',
    range: WARSCROLL_RANGE,
    whollyWithin: true,
    keywords: [DOK],
    filter: (scenario, state, _source, t) =>
      !t.isManifestation &&
      (isShadowQueen(scenario, t) || !hasKeyword(scenario, t, 'HERO')) &&
      inCombat(scenario, state, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    if (isShadowQueen(ctx.scenario, target)) {
      ctx.events.push({
        t: 'note',
        text: `Surge of Hatred: ${target.name} fights as if it were your combat phase.`,
      });
      // The Fight ability: pile in, then pick targets. Not marked as fought: it is not the combat phase.
      ctx.s.stack.push({ t: 'targets', unit: target.id, mode: 'fight' });
      ctx.s.stack.push({
        t: 'place',
        unit: target.id,
        reason: 'pileIn',
        allowance: PILE_IN_DISTANCE,
        dice: [],
      });
      return;
    }
    for (const enemy of enemiesInCombat(ctx.scenario, ctx.s, target)) {
      const roll = rollD3(ctx, unit.owner, `Surge of Hatred on ${enemy.name}`);
      inflictMortalDamage(ctx, enemy, roll, 'Surge of Hatred');
    }
  },
});

/**
 * Coils of the Shadow (The Shadow Queen), Once Per Turn (Army), Any Combat Phase: on a 3+ an
 * enemy Hero or Monster in combat with it is constricted until your next turn, while in combat
 * with it; its combat attacks on a constricted unit score critical hits on unmodified 5+ (I161).
 */
registerAbility({
  id: COILS_OF_THE_SHADOW_ID,
  name: 'Coils of the Shadow',
  kind: 'activated',
  bsdata: true,
  effectCritOn: (eff, sit, scenario, state) =>
    sit.mode === 'fight' &&
    sit.attacker.id === eff.sourceUnit &&
    sit.target.id === eff.targetUnit &&
    isConstricted(scenario, state, sit.target)
      ? 5
      : undefined,
});

/** Crown of Serpents (The Shadow Queen), Any Combat Phase: 5 dice, an effect for each 5+ (I162). */
registerAbility({
  id: CROWN_OF_SERPENTS_ID,
  name: 'Crown of Serpents',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: CROWN_EFFECT_ID('hit'),
  name: 'Crown of Serpents (-1 to hit)',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: -1, source: 'Crown of Serpents' }]
      : [],
});
registerAbility({
  id: CROWN_EFFECT_ID('wound'),
  name: 'Crown of Serpents (-1 to wound)',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'wound', value: -1, source: 'Crown of Serpents' }]
      : [],
});
registerAbility({
  id: CROWN_EFFECT_ID('damage'),
  name: 'Crown of Serpents (Damage rolls are 1s)',
  kind: 'passive',
  effectWeaponFor: (eff, unit, weapon) => {
    if (unit.id !== eff.targetUnit || weapon.kind !== 'melee' || weapon.damage.n === 0) {
      return weapon;
    }
    const { n, plus } = weapon.damage;
    return { ...weapon, damage: { n: 0, sides: 0, plus: plus + n } };
  },
});
registerAbility({
  id: CROWN_EFFECT_ID('heal'),
  name: 'Crown of Serpents (no healing)',
  kind: 'passive',
  effectPreventsHealing: true,
});

/**
 * The Iron Heart of Khaine (Morathi-Khaine): after each blood rite, once the ability that
 * destroyed the unit has been resolved, pick 1 effect (I163).
 */
registerAbility({
  id: IRON_HEART_ID,
  name: 'The Iron Heart of Khaine',
  kind: 'passive',
  bsdata: true,
});
registerAbility({
  id: IRON_HEART_EFFECT_ID('veil'),
  name: 'The Iron Heart of Khaine (unseen)',
  kind: 'passive',
  effectHidesUnit: (_eff, attacker, target, scenario) =>
    !unitsWithin(scenario, attacker, target, COMBAT_RANGE),
});
registerAbility({
  id: IRON_HEART_EFFECT_ID('control5'),
  name: 'The Iron Heart of Khaine (Control 5)',
  kind: 'passive',
  effectControl: () => 5,
});
registerAbility({
  id: IRON_HEART_EFFECT_ID('control15'),
  name: 'The Iron Heart of Khaine (Control 15)',
  kind: 'passive',
  effectControl: () => 15,
});

/** Two Bodies, One Soul (The Shadow Queen), Once Per Battle (Army), Your Hero Phase (I164). */
registerAbility({
  id: TWO_BODIES_ID,
  name: 'Two Bodies, One Soul',
  kind: 'activated',
  bsdata: true,
});

// ─── Warscroll and enhancement effects (DK6) ────────────────────────────────────

/** Paragon of Slaughter (High Gladiatrix, Exalted): +1 Rend for the target's melee weapons (I165). */
registerAbility({
  id: PARAGON_OF_SLAUGHTER_ID,
  name: 'Paragon of Slaughter',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.weapon.kind === 'melee'
      ? [{ stat: 'rend', value: 1, source: 'Paragon of Slaughter' }]
      : [],
});

/** Witchbrew (artefact): on a 3+ the target ignores negative save modifiers (I165). */
registerAbility({
  id: WITCHBREW_ID,
  name: 'Witchbrew',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ ignoreNegativeSaveModifiers: true }),
});

/** Wicked Wardens (Blood Hags): Anti-charge (+1 Rend) near a cauldron or the Shrine (I165). */
registerAbility({
  id: WICKED_WARDENS_ID,
  name: 'Wicked Wardens',
  kind: 'passive',
  bsdata: true,
  weaponFor: (unit, weapon, scenario, state) =>
    weapon.kind === 'melee' && wardensActive(scenario, state, unit)
      ? { ...weapon, abilities: [...weapon.abilities, { t: 'anti', keyword: 'CHARGE', rend: 1 }] }
      : weapon,
});

/** Crystal Touch (Blood Sisters): on a roll up to the target's Health, it has Strike-last (I165). */
registerAbility({
  id: CRYSTAL_TOUCH_ID,
  name: 'Crystal Touch',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});

/** Shadow Leap (Khainite Shadowstalkers): set up again more than 9" from all enemy units (I165). */
registerAbility({
  id: SHADOW_LEAP_ID,
  name: 'Shadow Leap',
  kind: 'activated',
  bsdata: true,
});

/** Fire and Flight (Khinerai Heartrenders): a 2D6" move after shooting, never within combat range (I166). */
registerAbility({
  id: FIRE_AND_FLIGHT_ID,
  name: 'Fire and Flight',
  kind: 'activated',
  bsdata: true,
});

/** Fight and Flight (Khinerai Lifetakers): a 12" move out of combat after fighting (I166). */
registerAbility({
  id: FIGHT_AND_FLIGHT_ID,
  name: 'Fight and Flight',
  kind: 'activated',
  bsdata: true,
});

/** Catechisms of Violence (Hag Queen): nearby fights feed a Priest's ritual points (I166). */
registerAbility({
  id: CATECHISMS_ID,
  name: 'Catechisms of Violence',
  kind: 'activated',
  bsdata: true,
});

/** Crimson Offerings (Blood Hags): a second blessing after a kill in combat (I166). */
registerAbility({
  id: CRIMSON_OFFERINGS_ID,
  name: 'Crimson Offerings',
  kind: 'passive',
  bsdata: true,
});

/** Hand of Khaine: slay a Hero, then fight again with Strike-last (I166). */
registerAbility({
  id: HAND_OF_KHAINE_ID,
  name: 'Hand of Khaine',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});

// ─── Lore of Shadows and Prayers of the Khainite Cult (DK7) ─────────────────────

export const STEED_OF_SHADOWS_ID = 'dd4e-5747-8540-1cda';
export const MINDRAZOR_ID = '369e-cd86-ce81-6e';
export const BLACK_HORROR_ID = '92c2-a6ed-cab3-1aa1';
export const COVENANT_ID = '53de-3171-59b5-71ac';
export const CATECHISM_OF_MURDER_ID = 'a2fe-655d-a868-0f44';
export const DANCE_OF_DOOM_ID = 'e7bd-f4e3-ed88-24b6';
/** Strike-last after Dance of Doom's first fight (not a BSData id). */
const DANCE_LAST_ID = `${DANCE_OF_DOOM_ID}:last`;
/** Black Horror of Ulgu: the point is within 18" of the caster, the targets within 3" of it. */
const BLACK_HORROR_REACH = 18;
const BLACK_HORROR_SPREAD = 3;

/** A visible friendly DAUGHTERS OF KHAINE unit wholly within 12" of the caster or chanter. */
const FRIENDLY_DOK = {
  side: 'friendly' as const,
  range: WARSCROLL_RANGE,
  whollyWithin: true,
  keywords: [DOK],
  filter: (_scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
    !t.isManifestation,
};

/** An effect from a spell or prayer on `target`, from `unit`. */
function castOn(
  ctx: Ctx,
  id: string,
  name: string,
  unit: UnitState,
  target: UnitState,
  expires: 'turn' | 'startOfNextTurn',
  data?: Record<string, number | string | boolean>,
): void {
  addEffect(ctx.s, {
    id,
    name,
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires,
    ...(data ? { data } : {}),
  });
}

/** `weapon` with `extra` added to its abilities, if it is a melee weapon. */
function meleeWith(weapon: Weapon, extra: Weapon['abilities'][number], text: string): Weapon {
  if (weapon.kind !== 'melee') return weapon;
  return {
    ...weapon,
    abilities: [...weapon.abilities, extra],
    abilityText: [...weapon.abilityText, text],
  };
}

/** Whether Dance of Doom (10+) lets `unit` fight again: it has fought once and not twice. */
function danceAgain(s: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  const effects = effectsOnUnit(s, unit.id);
  return (
    effects.some((e) => e.id === DANCE_OF_DOOM_ID && e.data?.twice === true) &&
    !effects.some((e) => e.id === DANCE_LAST_ID || e.id === HAND_OF_KHAINE_ID)
  );
}

/**
 * Whether one point within 18" of `caster` is within 3" of every unit in `targets` (Black
 * Horror of Ulgu). The points tried are on a half-inch grid around the targets.
 */
export function blackHorrorFits(
  scenario: Scenario,
  caster: UnitState,
  targets: readonly UnitState[],
): boolean {
  const fps = targets.map((t) => unitFootprints(scenario, t));
  const own = unitFootprints(scenario, caster);
  const xs = targets.flatMap((t) => t.models.filter((m) => m.alive).map((m) => m.x));
  const ys = targets.flatMap((t) => t.models.filter((m) => m.alive).map((m) => m.y));
  if (xs.length === 0) return false;
  const pad = BLACK_HORROR_SPREAD + 2;
  for (let x = Math.min(...xs) - pad; x <= Math.max(...xs) + pad; x += 0.5) {
    for (let y = Math.min(...ys) - pad; y <= Math.max(...ys) + pad; y += 0.5) {
      const p = [pointFootprint(x, y)];
      if (footprintsDistance(p, own) > BLACK_HORROR_REACH) continue;
      if (fps.every((fp) => footprintsDistance(p, fp) <= BLACK_HORROR_SPREAD)) return true;
    }
  }
  return false;
}

/** Steed of Shadows, casting value 6, Unlimited: the target can charge after running (I167). */
registerAbility({
  id: STEED_OF_SHADOWS_ID,
  name: 'Steed of Shadows',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  unlimited: true,
  target: FRIENDLY_DOK,
  resolve: ({ ctx, unit, target }) => {
    if (target) castOn(ctx, STEED_OF_SHADOWS_ID, 'Steed of Shadows', unit, target, 'turn');
  },
  effectGrants: () => ({ runAndCharge: true }),
});

/** Mindrazor, casting value 7: Charge (+1 Damage) on the target's melee weapons (I167). */
registerAbility({
  id: MINDRAZOR_ID,
  name: 'Mindrazor',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: FRIENDLY_DOK,
  resolve: ({ ctx, unit, target }) => {
    if (target) castOn(ctx, MINDRAZOR_ID, 'Mindrazor', unit, target, 'startOfNextTurn');
  },
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id
      ? meleeWith(weapon, { t: 'chargeDamage', value: 1 }, 'Charge (+1 Damage)')
      : weapon,
});

/**
 * Black Horror of Ulgu, casting value 6: up to 3 enemy units within 3" of a point within 18" of
 * the caster cannot run until the start of your next turn (I167).
 */
registerAbility({
  id: BLACK_HORROR_ID,
  name: 'Black Horror of Ulgu',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  maxTargets: 3,
  target: { side: 'enemy', range: BLACK_HORROR_REACH + BLACK_HORROR_SPREAD },
  targetsTogether: (scenario, _state, caster, targets) =>
    blackHorrorFits(scenario, caster, targets),
  resolve: ({ ctx, unit, target, targets }) => {
    for (const t of targets ?? (target ? [target] : [])) {
      castOn(ctx, BLACK_HORROR_ID, 'Black Horror of Ulgu', unit, t, 'startOfNextTurn');
    }
  },
  effectGrants: () => ({ cannotRun: true }),
});

/**
 * Covenant of the Iron Heart, chanting value 3: +10 control score until the start of your next
 * turn; on 6+ the first damage point allocated to the target each phase is ignored (I167).
 */
registerAbility({
  id: COVENANT_ID,
  name: 'Covenant of the Iron Heart',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  highChantThreshold: 6,
  target: FRIENDLY_DOK,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const control = profileOf(ctx.scenario, target).control + 10;
    castOn(ctx, COVENANT_ID, 'Covenant of the Iron Heart', unit, target, 'startOfNextTurn', {
      control,
      ...((roll ?? 0) >= 6 ? { ignoreFirstDamage: true } : {}),
    });
  },
  effectControl: (eff, unit) =>
    eff.targetUnit === unit.id && typeof eff.data?.control === 'number'
      ? eff.data.control
      : undefined,
});

/**
 * Catechism of Murder, chanting value 3, Unlimited: Crit (Auto-wound) on the target's melee
 * weapons until the start of your next turn; on 7+ its combat attacks score critical hits on
 * unmodified 5+ (I167).
 */
registerAbility({
  id: CATECHISM_OF_MURDER_ID,
  name: 'Catechism of Murder',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  highChantThreshold: 7,
  unlimited: true,
  target: FRIENDLY_DOK,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    castOn(ctx, CATECHISM_OF_MURDER_ID, 'Catechism of Murder', unit, target, 'startOfNextTurn', {
      high: (roll ?? 0) >= 7,
    });
  },
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id
      ? meleeWith(weapon, { t: 'critAutoWound' }, 'Crit (Auto-wound)')
      : weapon,
  effectCritOn: (eff, sit) =>
    eff.data?.high === true && eff.targetUnit === sit.attacker.id && sit.mode === 'fight'
      ? 5
      : undefined,
});

/**
 * Dance of Doom, chanting value 4: +1 Attacks on a non-Unique target's melee weapons for the
 * rest of the turn; on 10+ it can fight twice, with Strike-last after the first (I167).
 */
registerAbility({
  id: DANCE_OF_DOOM_ID,
  name: 'Dance of Doom',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: 10,
  target: {
    ...FRIENDLY_DOK,
    excludeKeywords: ['UNIQUE'],
  },
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    castOn(ctx, DANCE_OF_DOOM_ID, 'Dance of Doom', unit, target, 'turn', {
      twice: (roll ?? 0) >= 10,
    });
  },
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id && weapon.kind === 'melee'
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

/** Dance of Doom's Strike-last after the first fight. */
registerAbility({
  id: DANCE_LAST_ID,
  name: 'Dance of Doom (Strike-last)',
  kind: 'activated',
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});

// ─── Manifestations of Khaine (DK7b) ────────────────────────────────────────────

export const SUMMON_BLADEWIND_ID = '493d-2026-920c-4789';
export const SUMMON_VIPER_ID = 'da66-3e89-b90a-a1bf';
export const SUMMON_HEART_ID = '1331-7d9d-0431-044f';
export const UNNATURAL_EDGE_ID = '691a-d5ae-709-24cb';
export const CRUSHING_COILS_ID = 'abf4-806d-a81e-92e4';
export const BIND_AND_BITE_ID = 'dd01-00e4-35dc-2d36';
export const LOCUS_ID = 'cdc6-d70f-4f4a-8f50';
/** The effect Unnatural Edge leaves: no ward rolls for the rest of the battle (not a BSData id). */
const EDGE_NO_WARD_ID = `${UNNATURAL_EDGE_ID}:noWard`;
const BLADEWIND_WARSCROLL = 'a031-d36-2ec0-9f6a';
const VIPER_WARSCROLL = '263f-60be-7369-dedb';
const HEART_WARSCROLL = 'e3eb-4f22-cd25-b6d7';

/** Summon Bladewind, casting value 6: wholly within 12", more than 9" from enemies (I168). */
registerAbility({
  id: SUMMON_BLADEWIND_ID,
  name: 'Summon Bladewind',
  kind: 'summon',
  bsdata: true,
  castingValue: 6,
  summonWarscrollId: BLADEWIND_WARSCROLL,
  summonRange: 12,
  summonMinEnemyGap: 9,
});

/** Summon Bloodwrack Viper, casting value 6: wholly within 12", more than 9" from enemies (I168). */
registerAbility({
  id: SUMMON_VIPER_ID,
  name: 'Summon Bloodwrack Viper',
  kind: 'summon',
  bsdata: true,
  castingValue: 6,
  summonWarscrollId: VIPER_WARSCROLL,
  summonRange: 12,
  summonMinEnemyGap: 9,
});

/** Summon Heart of Fury, casting value 6: wholly within 18" (I168). */
registerAbility({
  id: SUMMON_HEART_ID,
  name: 'Summon Heart of Fury',
  kind: 'summon',
  bsdata: true,
  castingValue: 6,
  summonWarscrollId: HEART_WARSCROLL,
  summonRange: 18,
  summonMinEnemyGap: 0,
});

/** Unnatural Edge (Bladewind): offered at the start of combat when it charged this turn (I168). */
function edgeOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield' || !unit.charged) return [];
  if (!hasAbility(scenario, unit, UNNATURAL_EDGE_ID) || usedThisTurn(unit, UNNATURAL_EDGE_ID)) {
    return [];
  }
  const targets = enemiesInCombat(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: UNNATURAL_EDGE_ID,
      name: 'Unnatural Edge (damage: no ward rolls)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useEdge(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? edgeOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option) illegal('Unnatural Edge cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick an enemy unit in combat with the Bladewind.');
  }
  markUsed(ctx, unit, UNNATURAL_EDGE_ID, false);
  const target = ctx.s.units[targetId]!;
  addEffect(ctx.s, {
    id: UNNATURAL_EDGE_ID,
    name: 'Unnatural Edge',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'phase',
  });
  ctx.events.push({
    t: 'note',
    text: `Unnatural Edge: if ${unit.name} damages ${target.name} this phase, it loses its ward rolls.`,
  });
}

/** Unnatural Edge: once the Bladewind's combat attacks allocate damage to the target. */
function noteEdge(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const marks = (s.effects ?? []).filter((e) => e.id === UNNATURAL_EDGE_ID && e.owner === player);
  for (const mark of marks) {
    const hit = ctx.events.some(
      (e) =>
        e.t === 'attacks' &&
        e.mode === 'fight' &&
        e.attacker === mark.sourceUnit &&
        e.target === mark.targetUnit &&
        e.damage > 0,
    );
    if (!hit) continue;
    const target = s.units[mark.targetUnit];
    if (!target || effectsOnUnit(s, target.id).some((e) => e.id === EDGE_NO_WARD_ID)) continue;
    addEffect(s, {
      id: EDGE_NO_WARD_ID,
      name: 'Unnatural Edge (no ward rolls)',
      sourceUnit: mark.sourceUnit,
      targetUnit: target.id,
      owner: player,
      expires: 'battle',
    });
    ctx.events.push({
      t: 'note',
      text: `Unnatural Edge: ${target.name} cannot make ward rolls for the rest of the battle.`,
    });
  }
}

registerAbility({
  id: UNNATURAL_EDGE_ID,
  name: 'Unnatural Edge',
  kind: 'activated',
  bsdata: true,
});

registerAbility({
  id: EDGE_NO_WARD_ID,
  name: 'Unnatural Edge (no ward rolls)',
  kind: 'activated',
  effectGrants: () => ({ disableWard: true }),
});

/** Crushing Coils' targets: enemy Heroes and Monsters in combat with the Bloodwrack Viper. */
function crushingCoilsTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return enemiesInCombat(scenario, state, unit).filter(
    (e) => hasKeyword(scenario, e, 'HERO') || hasKeyword(scenario, e, 'MONSTER'),
  );
}

/** Crushing Coils (Bloodwrack Viper): at the start of combat, on 3+ the target has Strike-last (I168). */
function coilsOfViperOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!hasAbility(scenario, unit, CRUSHING_COILS_ID) || usedThisTurn(unit, CRUSHING_COILS_ID)) {
    return [];
  }
  const targets = crushingCoilsTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: CRUSHING_COILS_ID,
      name: 'Crushing Coils (3+: Strike-last)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useCrushingCoils(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? coilsOfViperOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option) illegal('Crushing Coils cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick an enemy Hero or Monster in combat with the Bloodwrack Viper.');
  }
  markUsed(ctx, unit, CRUSHING_COILS_ID, false);
  const target = ctx.s.units[targetId]!;
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Crushing Coils (3+)', dice: [die] });
  if (die < 3) return;
  addEffect(ctx.s, {
    id: CRUSHING_COILS_ID,
    name: 'Crushing Coils (Strike-last)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({ t: 'note', text: `Crushing Coils: ${target.name} has Strike-last this turn.` });
}

registerAbility({
  id: CRUSHING_COILS_ID,
  name: 'Crushing Coils',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});

/** Bind and Bite (Bloodwrack Viper): combat attacks crit on 4+ against a Strike-last target (I168). */
registerAbility({
  id: BIND_AND_BITE_ID,
  name: 'Bind and Bite',
  kind: 'passive',
  bsdata: true,
  critOn: (_self, sit, scenario, state) =>
    sit.mode === 'fight' && hasEffectiveKeyword(scenario, state, sit.target, 'STRIKE-LAST')
      ? 4
      : undefined,
});

/**
 * Locus of the Murder God (Heart of Fury): -1 to wound for attacks that target friendly
 * Daughters of Khaine Infantry wholly within 12" of it (I168).
 */
registerAbility({
  id: LOCUS_ID,
  name: 'Locus of the Murder God',
  kind: 'passive',
  bsdata: true,
  areaModifiers: (source, sit, scenario) =>
    sit.target.owner === source.owner &&
    source.status === 'battlefield' &&
    hasKeyword(scenario, sit.target, DOK) &&
    hasKeyword(scenario, sit.target, 'INFANTRY') &&
    unitWhollyWithin(scenario, source, sit.target, WARSCROLL_RANGE)
      ? [{ stat: 'wound', value: -1, source: 'Locus of the Murder God' }]
      : [],
});

// ─── The NPC plays Daughters of Khaine (DK8) ────────────────────────────────────

/** The start-of-combat abilities, in the order the NPC uses them. */
/** In a function: the later batches' ids are declared further down the file. */
const npcCombatOrder = (): string[] => [
  HAND_OF_KHAINE_ID,
  MURDEROUS_DUELLIST_ID,
  COILS_OF_THE_SHADOW_ID,
  CRUSHING_COILS_ID,
  UNNATURAL_EDGE_ID,
  CRYSTAL_TOUCH_ID,
  CROWN_OF_SERPENTS_ID,
  CATECHISMS_ID,
  DANCE_OF_DEATH_ID,
  IRONSCALES_FURY_ID,
  STRIKE_FROM_SHADOWS_ID,
  ACROBATIC_BLOODSHED_ID,
  MASK_OF_MIRRORS_ID,
];

/** The enemy units of `unit` on the battlefield, nearest first. */
function enemiesByDistance(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return unitsOf(state, opponent(unit.owner))
    .filter((e) => e.status === 'battlefield' && !profileOf(scenario, e).isFactionTerrain)
    .sort((a, b) => unitDistance(scenario, unit, a) - unitDistance(scenario, unit, b));
}

/**
 * A legal move of up to `allowance` inches straight away from the nearest enemy (Fire and
 * Flight, Fight and Flight): the longest that fits, turning up to 90° either way; null if none.
 */
function awayPlacement(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  allowance: number,
): Placement | null {
  const near = enemiesByDistance(engine.scenario, state, unit)[0];
  if (!near) return null;
  const c = unitCentre(unit);
  const e = unitCentre(near);
  const base = Math.atan2(c.y - e.y, c.x - e.x);
  for (let dist = Math.floor(allowance - 0.5); dist >= 1; dist--) {
    for (const turn of [0, 15, -15, 30, -30, 45, -45, 60, -60, 90, -90]) {
      const a = base + (turn * Math.PI) / 180;
      const p = shiftPlacement(currentPlacement(unit), Math.cos(a) * dist, Math.sin(a) * dist);
      if (engine.checkPlacement(state, p).length === 0) return p;
    }
  }
  return null;
}

/** The legal Shadow Leap spot nearest the nearest enemy unit (more than 9" away), or null. */
function shadowLeapPlacement(engine: Engine, state: GameState, unit: UnitState): Placement | null {
  const near = enemiesByDistance(engine.scenario, state, unit)[0];
  if (!near) return null;
  const c = unitCentre(near);
  const own = unitCentre(unit);
  const toward = Math.atan2(own.y - c.y, own.x - c.x);
  for (let r = 10; r <= 22; r += 1) {
    for (const turn of [0, 20, -20, 40, -40, 60, -60, 90, -90, 120, -120, 180]) {
      const a = toward + (turn * Math.PI) / 180;
      const centre = { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
      const p = formPlacement(engine.scenario, unit, centre, (a * 180) / Math.PI + 180);
      if (engine.checkPlacement(state, p).length === 0) return p;
    }
  }
  return null;
}

/** Whether fewer than half of `unit`'s models are left. */
const battered = (unit: UnitState): boolean =>
  unit.models.filter((m) => m.alive).length * 2 < unit.models.length;

/**
 * The NPC's DK8 answers outside the hero phase: the start-of-combat abilities (Hand of Khaine
 * first, on the enemy worth the most points), Fire and Flight away from a nearby enemy, Fight
 * and Flight for a battered Lifetakers unit, and Shadow Leap toward a far enemy.
 */
function npcDk8(engine: Engine, state: GameState, player: PlayerId, d: Decision): Action | null {
  const { scenario } = engine;
  if (d.kind === 'reaction' && d.player === player) {
    for (const id of npcCombatOrder()) {
      const option = d.options.find((o) => o.ability === 'pack' && o.abilityId === id);
      if (!option?.unit) continue;
      const targets = option.targets ?? [];
      if (targets.length === 0) return { t: 'ability', unit: option.unit, abilityId: id };
      const best = [...targets].sort(
        (a, b) =>
          profileOf(scenario, state.units[b]!).points -
            profileOf(scenario, state.units[a]!).points || (a < b ? -1 : 1),
      )[0]!;
      return { t: 'ability', unit: option.unit, abilityId: id, target: best };
    }
    return null;
  }
  if (d.kind === 'packChoice' && d.player === player && d.key === 'fireFlight') {
    const unit = state.units[d.options[0]?.id ?? ''];
    const threatened =
      unit &&
      enemiesByDistance(scenario, state, unit).some(
        (e) => unitDistance(scenario, unit, e) <= WARSCROLL_RANGE,
      );
    return { t: 'choose', value: threatened ? unit.id : '' };
  }
  const top = state.stack[state.stack.length - 1];
  if (d.kind === 'place' && top?.t === 'place' && top.unit === d.unit) {
    const unit = state.units[d.unit]!;
    if (unit.owner !== player) return null;
    if (top.reason === 'normal' && (top.neverInCombat || top.crossDamage)) {
      const p = awayPlacement(engine, state, unit, top.allowance);
      if (p) return { t: 'place', placement: p };
      const stay = currentPlacement(unit);
      return engine.checkPlacement(state, stay).length === 0
        ? { t: 'place', placement: stay }
        : { t: 'pass' };
    }
    if (top.reason === 'relocate' && top.relocate?.kind === 'shadows') {
      const p = shadowsPlacement(engine, state, unit, top.relocate.target);
      return p ? { t: 'place', placement: p } : { t: 'pass' };
    }
    if (top.reason === 'relocate' && top.relocate?.kind === 'shadowLeap') {
      const p = shadowLeapPlacement(engine, state, unit);
      return p ? { t: 'place', placement: p } : { t: 'pass' };
    }
    return null;
  }
  if (d.kind === 'fightPick' && d.player === player) {
    for (const unit of unitsOf(state, player)) {
      if (!battered(unit) || fightAndFlightOption(scenario, state, unit, d).length === 0) continue;
      const action: Action = { t: 'ability', unit: unit.id, abilityId: FIGHT_AND_FLIGHT_ID };
      const next = engine.apply(state, action).state;
      if (awayPlacement(engine, next, next.units[unit.id]!, 12)) return action;
    }
    return null;
  }
  // DK12: Exsanguinating Glare on the target worth the most points.
  if (d.kind === 'main' && d.phase === 'shooting' && state.active === player) {
    for (const unit of unitsOf(state, player)) {
      const option = glareOption(scenario, state, unit, d)[0];
      if (option?.t !== 'ability') continue;
      const best = [...option.targets].sort(
        (a, b) =>
          profileOf(scenario, state.units[b]!).points -
            profileOf(scenario, state.units[a]!).points || (a < b ? -1 : 1),
      )[0]!;
      return { t: 'ability', unit: unit.id, abilityId: EXSANGUINATING_GLARE_ID, target: best };
    }
  }
  // DK13: Wracking Gaze on the enemy worth the most points; DK13 and DK13b hero phase abilities.
  if (d.kind === 'main' && d.phase === 'shooting' && state.active === player) {
    for (const unit of unitsOf(state, player)) {
      const option = gazeOption(scenario, state, unit, d)[0];
      if (option?.t !== 'ability') continue;
      const best = [...option.targets].sort(
        (a, b) =>
          profileOf(scenario, state.units[b]!).points -
            profileOf(scenario, state.units[a]!).points || (a < b ? -1 : 1),
      )[0]!;
      return { t: 'ability', unit: unit.id, abilityId: WRACKING_GAZE_ID, target: best };
    }
  }
  if (d.kind === 'main' && d.phase === 'hero' && state.active === player) {
    for (const unit of unitsOf(state, player)) {
      const aura = auraOption(scenario, state, unit, d)[0];
      if (aura?.t === 'ability')
        return { t: 'ability', unit: unit.id, abilityId: AURA_OF_AGONY_ID };
      const idol = idolOption(scenario, state, unit, d)[0];
      if (idol?.t === 'ability') {
        return {
          t: 'ability',
          unit: unit.id,
          abilityId: ROARING_IDOL_ID,
          target: idol.targets[0]!,
        };
      }
    }
  }
  if (d.kind === 'main' && d.phase === 'movement' && state.active === player) {
    for (const unit of unitsOf(state, player)) {
      const gift = giftOption(scenario, state, unit, d)[0];
      if (gift?.t !== 'ability') continue;
      // Gift of Foresight: the destroyed unit worth the most points, if it fits at an edge.
      const best = [...gift.targets].sort(
        (a, b) =>
          profileOf(scenario, state.units[b]!).points -
            profileOf(scenario, state.units[a]!).points || (a < b ? -1 : 1),
      )[0]!;
      const action: Action = {
        t: 'ability',
        unit: unit.id,
        abilityId: GIFT_OF_FORESIGHT_ID,
        target: best,
      };
      const next = engine.apply(state, action).state;
      if (edgeReplacementPlacement(engine, next, next.units[best]!, GIFT_EDGE)) return action;
    }
    for (const unit of unitsOf(state, player)) {
      if (shadowLeapOption(scenario, state, unit, d).length === 0) continue;
      if (inCombat(scenario, state, unit)) continue;
      const near = enemiesByDistance(scenario, state, unit)[0];
      if (!near || unitDistance(scenario, unit, near) <= 15) continue;
      const action: Action = { t: 'ability', unit: unit.id, abilityId: SHADOW_LEAP_ID };
      const next = engine.apply(state, action).state;
      if (shadowLeapPlacement(engine, next, next.units[unit.id]!)) return action;
    }
  }
  return null;
}

/** Whether `unit` is in combat or has an enemy unit within 12" (a buff will likely be used). */
function nearFight(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    inCombat(scenario, state, unit) ||
    enemiesByDistance(scenario, state, unit).some(
      (e) => unitDistance(scenario, unit, e) <= WARSCROLL_RANGE,
    )
  );
}

/**
 * The NPC's hero-phase buffs (DK8): Surge of Hatred, then Dance of Doom and Mindrazor on the
 * unit near a fight worth the most points, then Steed of Shadows on one far from the enemy.
 */
function npcBuffSpell(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  d: Decision,
): Action | null {
  if (d.kind !== 'main' || d.phase !== 'hero' || state.active !== player) return null;
  const { scenario } = engine;
  const points = (id: string): number => profileOf(scenario, state.units[id]!).points;
  const order: [string, (id: string) => boolean][] = [
    [SURGE_OF_HATRED_ID, () => true],
    [DANCE_OF_DOOM_ID, (id) => nearFight(scenario, state, state.units[id]!)],
    [MINDRAZOR_ID, (id) => nearFight(scenario, state, state.units[id]!)],
    [
      STEED_OF_SHADOWS_ID,
      (id) => {
        const u = state.units[id]!;
        const near = enemiesByDistance(scenario, state, u)[0];
        return !!near && !inCombat(scenario, state, u) && unitDistance(scenario, u, near) > 12;
      },
    ],
  ];
  for (const [abilityId, wanted] of order) {
    for (const caster of unitsOf(state, player)) {
      const option = engine
        .unitOptions(state, caster.id)
        .find((o) => o.t === 'ability' && o.abilityId === abilityId);
      if (option?.t !== 'ability') continue;
      const already = (id: string) => effectsOnUnit(state, id).some((e) => e.id === abilityId);
      const targets = option.targets.filter((id) => wanted(id) && !already(id));
      if (targets.length === 0) continue;
      const shadowQueen = targets.find((id) => isShadowQueen(scenario, state.units[id]!));
      const best =
        abilityId === SURGE_OF_HATRED_ID && shadowQueen
          ? shadowQueen
          : [...targets].sort((a, b) => points(b) - points(a) || (a < b ? -1 : 1))[0]!;
      return { t: 'ability', unit: caster.id, abilityId, target: best };
    }
  }
  return null;
}

// ─── DK10: formations, heroic traits and artefacts ────────────────────────────────

/** Whether `player`'s army fights in the battle formation that has ability `id`. */
const inFormation = (scenario: Scenario, player: PlayerId, id: string): boolean =>
  scenario.armies[player].formation.abilities.some((a) => a.id === id);

/** The friendly units on the battlefield carrying enhancement `id`. */
const carriersOf = (scenario: Scenario, state: GameState, player: PlayerId, id: string) =>
  unitsOf(state, player).filter((u) => carries(scenario, u, id));

/** Returns up to `n` slain models to `unit`; the number returned. */
function returnSlain(ctx: Ctx, unit: UnitState, n: number): number {
  if (unit.status !== 'battlefield' || healingPrevented(ctx.s, unit)) return 0;
  const dead = unit.models.flatMap((m, i) => (m.alive ? [] : [i])).slice(0, modelRoom(unit));
  let back = 0;
  for (const i of dead.slice(0, n)) {
    const at = returnPosition(ctx.scenario, ctx.s, unit, i);
    if (!at) break;
    Object.assign(unit.models[i]!, at, { alive: true });
    back++;
  }
  return back;
}

/**
 * Heretic's Bane (Frenzied Devotees), Once Per Turn (Army), Start of Enemy Turn: an enemy
 * Wizard or Priest; a dice per objective the army controls, each 3+ is -1 to its casting and
 * chanting rolls for the turn.
 */
function askHereticsBane(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (!inFormation(scenario, player, HERETICS_BANE_ID)) return;
  if (armyUsedThisTurn(s, player, HERETICS_BANE_ID)) return;
  if (!s.objectives.some((o) => o.controller === player)) return;
  const targets = unitsOf(s, opponent(player)).filter(
    (u) =>
      !u.isManifestation &&
      (hasEffectiveKeyword(scenario, s, u, 'WIZARD') ||
        hasEffectiveKeyword(scenario, s, u, 'PRIEST')),
  );
  if (targets.length === 0) return;
  const best = [...targets].sort(
    (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
  )[0]!;
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'hereticsBane',
    title: "Heretic's Bane",
    prompt:
      'Pick an enemy Wizard or Priest: each 3+ (a dice per objective you control) is -1 to its casting and chanting rolls this turn.',
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [best.id],
  });
}

function applyHereticsBane(ctx: Ctx, player: PlayerId, targetId: string): void {
  const { s } = ctx;
  const target = s.units[targetId];
  if (!target || target.status !== 'battlefield') return;
  const p = s.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), HERETICS_BANE_ID];
  const held = s.objectives.filter((o) => o.controller === player).length;
  const dice = d6s(ctx, held);
  ctx.events.push({ t: 'roll', player, label: "Heretic's Bane", dice });
  const n = dice.filter((d) => d >= 3).length;
  if (n === 0) return;
  addEffect(s, {
    id: HERETICS_BANE_ID,
    name: `Heretic's Bane (-${n} to cast and chant)`,
    sourceUnit: target.id,
    targetUnit: target.id,
    owner: player,
    expires: 'turn',
    data: { n },
  });
  ctx.events.push({
    t: 'note',
    text: `Heretic's Bane: -${n} to ${target.name}'s casting and chanting rolls this turn.`,
  });
}

registerAbility({
  id: HERETICS_BANE_ID,
  name: "Heretic's Bane",
  kind: 'activated',
  bsdata: true,
  effectGrants: (eff) => ({ castingBonus: -Number(eff.data?.n ?? 0) }),
});

/**
 * Bloody-Handed Worshippers (Cold-Hearted Murderers): when an anointed unit is picked to fight,
 * a friendly non-Hero Daughters of Khaine unit in its combat range that has not fought can fight
 * right after it, with Crit (Auto-wound), or Crit (Mortal) if it has that already (I172).
 */
export function worshipperCandidates(
  scenario: Scenario,
  state: GameState,
  anointed: UnitState,
): UnitState[] {
  return unitsOf(state, anointed.owner).filter(
    (u) =>
      u.id !== anointed.id &&
      !u.fought &&
      !u.isManifestation &&
      hasKeyword(scenario, u, DOK) &&
      !hasKeyword(scenario, u, 'HERO') &&
      (inCombat(scenario, state, u) || u.charged) &&
      unitDistance(scenario, anointed, u) <= COMBAT_RANGE + DIST_EPS,
  );
}

function askWorshippers(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  const st = dok(s, player);
  if (!st || s.phase !== 'combat' || !inFormation(scenario, player, BLOODY_HANDED_ID)) return;
  st.worshippers ??= { asked: [], next: null, after: null };
  const w = st.worshippers;
  for (const id of st.anointed) {
    const unit = s.units[id];
    if (!unit || unit.status !== 'battlefield' || !unit.fought) continue;
    if (w.asked.includes(id) || (st.fightsSeen ?? []).includes(id)) continue;
    w.asked = [...w.asked, id];
    const options = worshipperCandidates(scenario, s, unit);
    if (options.length === 0) continue;
    const best = [...options].sort(
      (a, b) =>
        Number(inCombat(scenario, s, b)) - Number(inCombat(scenario, s, a)) ||
        profileOf(scenario, b).points - profileOf(scenario, a).points,
    )[0]!;
    w.after = id;
    pushPackChoice(ctx, {
      packId: DOK_PACK_ID,
      player,
      key: 'worshippers',
      title: 'Bloody-Handed Worshippers',
      prompt: `${unit.name} fights: pick a unit to fight right after it, with Crit (Auto-wound).`,
      options: options.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [best.id],
    });
    return;
  }
}

/** Once the anointed unit's fight is resolved, the picked worshippers fight. */
function worshippersFight(ctx: Ctx, unit: UnitState): void {
  const { s } = ctx;
  const w = dok(s, unit.owner)?.worshippers;
  if (!w?.next || w.after !== unit.id) return;
  const target = s.units[w.next];
  w.next = null;
  w.after = null;
  if (!target || target.status !== 'battlefield' || target.fought) return;
  target.fought = true;
  addEffect(s, {
    id: BLOODY_HANDED_ID,
    name: 'Bloody-Handed Worshippers',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: target.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Bloody-Handed Worshippers: ${target.name} fights right after ${unit.name}.`,
  });
  s.stack.push({ t: 'targets', unit: target.id, mode: 'fight' });
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'pileIn',
    allowance: PILE_IN_DISTANCE,
    dice: [],
  });
}

registerAbility({
  id: BLOODY_HANDED_ID,
  name: 'Bloody-Handed Worshippers',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) => {
    if (eff.targetUnit !== unit.id || weapon.kind !== 'melee') return weapon;
    if (weapon.abilities.some((a) => a.t === 'critAutoWound')) {
      return {
        ...weapon,
        abilities: [
          ...weapon.abilities.filter((a) => a.t !== 'critAutoWound'),
          { t: 'critMortal' },
        ],
        abilityText: [
          ...weapon.abilityText.filter((t) => t !== 'Crit (Auto-wound)'),
          'Crit (Mortal)',
        ],
      };
    }
    return meleeWith(weapon, { t: 'critAutoWound' }, 'Crit (Auto-wound)');
  },
});

/**
 * Final Frenzy (Fervent Ritualists), Once Per Turn (Army), End of Any Turn: each friendly
 * Daughters of Khaine unit contesting an objective gets back up to D3 slain models (Health 2 or
 * less) or 1 (Health 3 or more). Used whenever a unit has a model to get back (I173).
 */
function finalFrenzy(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (!inFormation(scenario, player, FINAL_FRENZY_ID)) return;
  if (armyUsedThisTurn(s, player, FINAL_FRENZY_ID)) return;
  const contest = contesting(scenario, s);
  const targets = unitsOf(s, player).filter(
    (u) =>
      contest.has(u.id) &&
      hasKeyword(scenario, u, DOK) &&
      modelRoom(u) > 0 &&
      u.models.some((m) => !m.alive) &&
      !healingPrevented(s, u),
  );
  if (targets.length === 0) return;
  const p = s.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), FINAL_FRENZY_ID];
  for (const u of targets) {
    const n =
      profileOf(scenario, u).health <= 2 ? rollD3(ctx, player, `Final Frenzy on ${u.name}`) : 1;
    const back = returnSlain(ctx, u, n);
    ctx.events.push({
      t: 'note',
      text: `Final Frenzy: ${back} slain model(s) return to ${u.name}.`,
    });
  }
}

/** Shadow-Blooded: a friendly Daughters of Khaine unit wholly within 12" redeploys at least 4". */
registerAbility({
  id: SHADOW_BLOODED_ID,
  name: 'Shadow-Blooded',
  kind: 'activated',
  bsdata: true,
  auraGrants: (source, unit, scenario) =>
    source.owner === unit.owner &&
    hasKeyword(scenario, unit, DOK) &&
    unitWhollyWithin(scenario, source, unit, WARSCROLL_RANGE)
      ? { redeployMinimum: 4 }
      : {},
});

/** Crimson Draught: charge rolls for the bearer can be re-rolled. */
registerAbility({
  id: CRIMSON_DRAUGHT_ID,
  name: 'Crimson Draught',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ chargeReroll: 'Crimson Draught' }),
});

/** Honoured Among Sects: read by `isBlessed` and the Blessings of Khaine grants. */
registerAbility({
  id: HONOURED_AMONG_SECTS_ID,
  name: 'Honoured Among Sects',
  kind: 'passive',
  bsdata: true,
});

/**
 * Murderous Duellist, Any Combat Phase: an enemy unit of 1 model in combat with the bearer; on
 * 2D6 at or above its Control, its attacks must all target the bearer while they are in combat.
 */
export function duellistTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return enemiesInCombat(scenario, state, unit).filter(
    (e) => !e.isManifestation && e.models.filter((m) => m.alive).length <= 1,
  );
}

function duellistOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!carries(scenario, unit, MURDEROUS_DUELLIST_ID)) return [];
  if (usedThisTurn(unit, MURDEROUS_DUELLIST_ID)) return [];
  const targets = duellistTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: MURDEROUS_DUELLIST_ID,
      name: 'Murderous Duellist (2D6 at least Control: attacks must target it)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useDuellist(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  if (!unit || duellistOption(ctx.scenario, ctx.s, unit).length === 0) {
    illegal('Murderous Duellist cannot be used now.');
  }
  const targets = duellistTargets(ctx.scenario, ctx.s, unit).map((u) => u.id);
  if (!targetId || !targets.includes(targetId)) {
    illegal('Pick an enemy unit of 1 model in combat with this unit.');
  }
  markUsed(ctx, unit, MURDEROUS_DUELLIST_ID, false);
  const target = ctx.s.units[targetId]!;
  const control = profileOf(ctx.scenario, target).control;
  const dice = d6s(ctx, 2);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: `Murderous Duellist (${control}+)`,
    dice,
  });
  if (dice[0]! + dice[1]! < control) return;
  addEffect(ctx.s, {
    id: MURDEROUS_DUELLIST_ID,
    name: 'Murderous Duellist',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Murderous Duellist: while in combat with ${unit.name}, ${target.name} must attack it.`,
  });
}

registerAbility({
  id: MURDEROUS_DUELLIST_ID,
  name: 'Murderous Duellist',
  kind: 'activated',
  bsdata: true,
  effectForcedFightTarget: (eff, attacker, _scenario, state) =>
    eff.targetUnit === attacker.id && state.units[eff.sourceUnit]?.status === 'battlefield'
      ? eff.sourceUnit
      : undefined,
});

/**
 * Loyal Unto Death, Deployment Phase: another friendly Daughters of Khaine Hero with at least
 * the bearer's Health. Asked at the start of the first round, with Anointed Ritualist (I174).
 */
function askLoyal(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  const st = dok(s, player);
  if (!st) return;
  for (const guard of carriersOf(scenario, s, player, LOYAL_UNTO_DEATH_ID)) {
    if ((st.loyal ?? []).some((l) => l.guard === guard.id)) continue;
    const health = profileOf(scenario, guard).health;
    const options = unitsOf(s, player).filter(
      (u) =>
        u.id !== guard.id &&
        !u.isManifestation &&
        hasKeyword(scenario, u, DOK) &&
        hasKeyword(scenario, u, 'HERO') &&
        profileOf(scenario, u).health >= health,
    );
    if (options.length === 0) continue;
    const best = [...options].sort(
      (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
    )[0]!;
    pushPackChoice(ctx, {
      packId: DOK_PACK_ID,
      player,
      key: 'loyal',
      title: 'Loyal Unto Death',
      prompt: `Pick a Hero for ${guard.name} to give its life for.`,
      options: options.map((u) => ({ id: u.id, label: u.name, detail: guard.id })),
      min: 0,
      max: 1,
      units: true,
      defaults: [best.id],
    });
    return;
  }
}

function applyLoyal(ctx: Ctx, player: PlayerId, targetId: string): void {
  const { s, scenario } = ctx;
  const st = dok(s, player);
  if (!st) return;
  const guard = carriersOf(scenario, s, player, LOYAL_UNTO_DEATH_ID).find(
    (g) => !(st.loyal ?? []).some((l) => l.guard === g.id),
  );
  if (!guard) return;
  st.loyal = [...(st.loyal ?? []), { guard: guard.id, target: targetId }];
  ctx.events.push({
    t: 'note',
    text: `Loyal Unto Death: ${guard.name} will give its life for ${s.units[targetId]?.name ?? targetId}.`,
  });
}

registerAbility({
  id: LOYAL_UNTO_DEATH_ID,
  name: 'Loyal Unto Death',
  kind: 'activated',
  bsdata: true,
  saveFromDestruction: (ctx, unit) => {
    const st = dok(ctx.s, unit.owner);
    const pair = st?.loyal?.find((l) => l.target === unit.id);
    if (!st || !pair) return false;
    const guard = ctx.s.units[pair.guard];
    if (!guard || guard.status !== 'battlefield' || guard.id === unit.id) return false;
    if (unitDistance(ctx.scenario, guard, unit) > COMBAT_RANGE + DIST_EPS) return false;
    st.loyal = (st.loyal ?? []).filter((l) => l !== pair);
    const health = profileOf(ctx.scenario, unit).health;
    unit.damage = health;
    const roll = rollD3(ctx, unit.owner, `Loyal Unto Death: Heal (D3) ${unit.name}`);
    healUnit(ctx, unit, roll, 'Loyal Unto Death');
    if (unit.damage >= health) unit.damage = health - 1;
    ctx.events.push({
      t: 'note',
      text: `Loyal Unto Death: ${guard.name} gives its life, and ${unit.name} is not destroyed.`,
    });
    destroyUnit(ctx, guard, 'Loyal Unto Death');
    return true;
  },
});

/**
 * Darkling Elixir, End of Your Turn: a visible friendly Daughters of Khaine unit wholly within
 * 12" of the bearer; on a 3+ it can Retreat as if it were the movement phase.
 */
export function darklingTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return legalTargetsForSpec(scenario, state, unit, {
    side: 'friendly',
    range: WARSCROLL_RANGE,
    whollyWithin: true,
    keywords: [DOK],
    filter: (sc, st, _src, t) =>
      !t.isManifestation &&
      inCombat(sc, st, t) &&
      !unitGrants(sc, st, t).cannotRetreat &&
      !profileOf(sc, t).isFactionTerrain,
  });
}

function askDarklingElixir(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (player !== s.active) return;
  for (const bearer of carriersOf(scenario, s, player, DARKLING_ELIXIR_ID)) {
    if (usedThisTurn(bearer, DARKLING_ELIXIR_ID)) continue;
    const options = darklingTargets(scenario, s, bearer);
    if (options.length === 0) continue;
    pushPackChoice(ctx, {
      packId: DOK_PACK_ID,
      player,
      key: 'darkling',
      title: 'Darkling Elixir',
      prompt: `${bearer.name}: pick a unit in combat to Retreat on a 3+.`,
      options: options.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      // The NPC keeps its units in combat.
      defaults: [],
    });
    return;
  }
}

function applyDarklingElixir(ctx: Ctx, player: PlayerId, targetId: string): void {
  const { s, scenario } = ctx;
  const bearer = carriersOf(scenario, s, player, DARKLING_ELIXIR_ID).find(
    (b) =>
      !usedThisTurn(b, DARKLING_ELIXIR_ID) &&
      darklingTargets(scenario, s, b).some((t) => t.id === targetId),
  );
  if (!bearer) return;
  markUsed(ctx, bearer, DARKLING_ELIXIR_ID, false);
  const target = s.units[targetId]!;
  const roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player, label: `Darkling Elixir on ${target.name}`, dice: [roll] });
  if (roll < 3) return;
  ctx.events.push({ t: 'note', text: `Darkling Elixir: ${target.name} can Retreat.` });
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'retreat',
    allowance: moveOf(scenario, s, target),
    dice: [],
  });
}

// ─── DK11: Boons of Shadow and the Scourge of Aqshy units ─────────────────────────

/** Whether `unit`'s warscroll has ability `id`. */
const hasOwn = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  profileOf(scenario, unit).abilities.some((a) => a.id === id);

/**
 * Ulguan Reactions (Boons of Shadow): each unmodified save roll of 6 for a combat attack that
 * targets the bearer is 1 mortal damage on the attacking unit once its attacks are resolved (I175).
 */
registerAbility({
  id: ULGUAN_REACTIONS_ID,
  name: 'Ulguan Reactions',
  kind: 'passive',
  bsdata: true,
  saveRetaliation: (mode, dice) => (mode === 'fight' ? dice.filter((d) => d === 6).length : 0),
});

/** Talismans of Shadow: the range from the bearer to the caster, chanter or unbinder. */
export const TALISMANS_RANGE = 3;

/**
 * Talismans of Shadow (Boons of Shadow), Reaction: a friendly unit within 3" of the bearer
 * declares a Spell, Prayer or Unbind. Spend 1 rage dice; if the opponent's fury level is lower,
 * they raise it by 1 (max 7); +1 to that roll (I176).
 */
registerAbility({
  id: TALISMANS_OF_SHADOW_ID,
  name: 'Talismans of Shadow',
  kind: 'activated',
  bsdata: true,
  rollReaction: {
    kinds: ['cast', 'chant', 'unbind'],
    offer: (scenario, state, holder, actor) =>
      (state.players[holder.owner].rageDice ?? 0) > 0 &&
      (holder.id === actor.id || unitsWithin(scenario, holder, actor, TALISMANS_RANGE)),
    use: (ctx, holder, actor) => {
      const me = ctx.s.players[holder.owner];
      me.rageDice = Math.max(0, (me.rageDice ?? 0) - 1);
      const them = ctx.s.players[opponent(holder.owner)];
      const raised = (them.furyLevel ?? 0) < (me.furyLevel ?? 0);
      if (raised) them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
      ctx.events.push({
        t: 'note',
        text:
          `Talismans of Shadow (${holder.name}): 1 rage dice spent, +1 to ${actor.name}'s roll` +
          (raised ? `; the opponent's fury level rises to ${them.furyLevel}.` : '.'),
      });
      return 1;
    },
  },
});

/**
 * Tenebrous Aura (Boons of Shadow), Start of Any Turn: an enemy unit in combat with the bearer
 * cannot Retreat, be healed or have slain models returned for the rest of the turn (I177).
 */
function askTenebrous(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  for (const bearer of carriersOf(scenario, s, player, TENEBROUS_AURA_ID)) {
    if (usedThisTurn(bearer, TENEBROUS_AURA_ID)) continue;
    const targets = enemiesInCombat(scenario, s, bearer).filter((u) => !u.isManifestation);
    if (targets.length === 0) continue;
    const best = [...targets].sort(
      (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
    )[0]!;
    pushPackChoice(ctx, {
      packId: DOK_PACK_ID,
      player,
      key: 'tenebrous',
      title: 'Tenebrous Aura',
      prompt: `${bearer.name}: pick an enemy unit in combat with it. For the rest of the turn it cannot Retreat or be healed.`,
      options: targets.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [best.id],
    });
    return;
  }
}

function applyTenebrous(ctx: Ctx, player: PlayerId, targetId: string): void {
  const { s, scenario } = ctx;
  const bearer = carriersOf(scenario, s, player, TENEBROUS_AURA_ID).find(
    (b) =>
      !usedThisTurn(b, TENEBROUS_AURA_ID) &&
      enemiesInCombat(scenario, s, b).some((t) => t.id === targetId),
  );
  if (!bearer) return;
  markUsed(ctx, bearer, TENEBROUS_AURA_ID, false);
  const target = s.units[targetId]!;
  addEffect(s, {
    id: TENEBROUS_AURA_ID,
    name: 'Tenebrous Aura',
    sourceUnit: bearer.id,
    targetUnit: target.id,
    owner: player,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Tenebrous Aura: ${target.name} cannot Retreat or be healed this turn.`,
  });
}

registerAbility({
  id: TENEBROUS_AURA_ID,
  name: 'Tenebrous Aura',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ cannotRetreat: true }),
  effectPreventsHealing: true,
});

/** Frenzied Slaughter: the range to the friendly target. */
export const FRENZIED_SLAUGHTER_RANGE = 12;

function frenziedTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return legalTargetsForSpec(scenario, state, unit, {
    side: 'friendly',
    range: FRENZIED_SLAUGHTER_RANGE,
    whollyWithin: true,
    keywords: [DOK],
    filter: (_sc, _st, src, t) => t.id !== src.id && !t.isManifestation,
  });
}

/**
 * Frenzied Slaughter (Melusai Ironscale, Scourge of Aqshy), Once Per Turn (Army), Your Hero
 * Phase: a visible friendly DAUGHTERS OF KHAINE unit wholly within 12"; roll a dice (re-rolled
 * when it fails and this unit is in combat); below the fury level, +1 Attacks to the weapons of
 * this unit and the target until the start of the next turn (I178).
 */
function frenziedOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'hero') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield') return [];
  if (!hasOwn(scenario, unit, FRENZIED_SLAUGHTER_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, FRENZIED_SLAUGHTER_ID)) return [];
  const targets = frenziedTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: FRENZIED_SLAUGHTER_ID,
      name: 'Frenzied Slaughter',
      kind: 'activated',
      targets,
    },
  ];
}

function useFrenzied(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('No such unit.');
  const decision: Decision = { kind: 'main', player: s.active, phase: s.phase };
  const option = frenziedOption(scenario, s, unit, decision)[0];
  if (option?.t !== 'ability') illegal('Frenzied Slaughter cannot be used now.');
  if (!targetId || !option.targets.includes(targetId)) {
    illegal('Pick a visible friendly Daughters of Khaine unit wholly within 12".');
  }
  markUsed(ctx, unit, FRENZIED_SLAUGHTER_ID, true);
  const fury = s.players[unit.owner].furyLevel ?? 0;
  let roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Frenzied Slaughter', dice: [roll] });
  if (roll >= fury && inCombat(scenario, s, unit)) {
    roll = rollD6(ctx);
    ctx.events.push({
      t: 'roll',
      player: unit.owner,
      label: 'Frenzied Slaughter (re-roll)',
      dice: [roll],
    });
  }
  const target = s.units[targetId]!;
  if (roll >= fury) {
    ctx.events.push({
      t: 'note',
      text: `Frenzied Slaughter: ${roll} is not below the fury level (${fury}).`,
    });
    return;
  }
  for (const u of [unit, target]) {
    addEffect(s, {
      id: FRENZIED_SLAUGHTER_ID,
      name: 'Frenzied Slaughter (+1 Attacks)',
      sourceUnit: unit.id,
      targetUnit: u.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Frenzied Slaughter: +1 Attacks for ${unit.name} and ${target.name} until your next turn.`,
  });
}

registerAbility({
  id: FRENZIED_SLAUGHTER_ID,
  name: 'Frenzied Slaughter',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + 1 } }
      : weapon,
});

/** Shadow Lariat: the range to the target, and the gap that makes the effect automatic. */
export const SHADOW_LARIAT_RANGE = 12;
export const SHADOW_LARIAT_GAP = 3;

/** An enemy Infantry or Cavalry Hero of 1 model, visible and within 12" (I179). */
function lariatTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return legalTargetsForSpec(scenario, state, unit, {
    side: 'enemy',
    range: SHADOW_LARIAT_RANGE,
    keywords: ['HERO'],
    filter: (sc, _st, _src, t) =>
      !t.isManifestation &&
      (hasKeyword(sc, t, 'INFANTRY') || hasKeyword(sc, t, 'CAVALRY')) &&
      t.models.filter((m) => m.alive).length <= 1,
  });
}

/**
 * Shadow Lariat (Khainite Shadowstalkers, Scourge of Aqshy), Once Per Turn (Army), End of Any
 * Turn: if the unit is not in combat, the target is set up again in combat with it by its owner,
 * at once when it is more than 3" from all its other units, else on a 3+ (I179).
 */
function askLariat(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (armyUsedThisTurn(s, player, SHADOW_LARIAT_ID)) return;
  for (const unit of unitsOf(s, player)) {
    if (!hasOwn(scenario, unit, SHADOW_LARIAT_ID) || inCombat(scenario, s, unit)) continue;
    if (usedThisTurn(unit, SHADOW_LARIAT_ID)) continue;
    const targets = lariatTargets(scenario, s, unit);
    if (targets.length === 0) continue;
    const best = [...targets].sort(
      (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
    )[0]!;
    pushPackChoice(ctx, {
      packId: DOK_PACK_ID,
      player,
      key: 'lariat',
      title: 'Shadow Lariat',
      prompt: `${unit.name}: pick an enemy Hero of 1 model to drag into combat with it.`,
      options: targets.map((u) => ({ id: u.id, label: u.name })),
      min: 0,
      max: 1,
      units: true,
      defaults: [best.id],
    });
    // Asked once per turn end, for the first unit that can use it.
    unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), SHADOW_LARIAT_ID];
    return;
  }
}

function applyLariat(ctx: Ctx, player: PlayerId, targetId: string): void {
  const { s, scenario } = ctx;
  const unit = unitsOf(s, player).find(
    (u) =>
      hasOwn(scenario, u, SHADOW_LARIAT_ID) &&
      usedThisTurn(u, SHADOW_LARIAT_ID) &&
      !inCombat(scenario, s, u) &&
      lariatTargets(scenario, s, u).some((t) => t.id === targetId),
  );
  if (!unit) return;
  const p = s.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), SHADOW_LARIAT_ID];
  const target = s.units[targetId]!;
  const alone = unitsOf(s, target.owner).every(
    (u) =>
      u.id === target.id ||
      profileOf(scenario, u).isFactionTerrain ||
      !unitsWithin(scenario, target, u, SHADOW_LARIAT_GAP),
  );
  if (!alone) {
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: `Shadow Lariat on ${target.name}`, dice: [roll] });
    if (roll < 3) return;
  }
  ctx.events.push({
    t: 'note',
    text: `Shadow Lariat: ${target.name} is set up again in combat with ${unit.name}.`,
  });
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: 0,
    relocate: { kind: 'lariat', target: unit.id },
  });
}

registerAbility({
  id: SHADOW_LARIAT_ID,
  name: 'Shadow Lariat',
  kind: 'activated',
  bsdata: true,
});

// ─── DK12: the other matched-play warscrolls ────────────────────────────────────

/** Dance of Death (Sisters of Slaughter): an enemy unit that charged and is in combat with it. */
function danceOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!hasOwn(scenario, unit, DANCE_OF_DEATH_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, DANCE_OF_DEATH_ID)) return [];
  const targets = enemiesInCombat(scenario, state, unit)
    .filter((e) => e.charged)
    .map((e) => e.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: DANCE_OF_DEATH_ID,
      name: 'Dance of Death (-1 to hit and wound)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useDance(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? danceOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option) illegal('Dance of Death cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick an enemy unit that charged and is in combat with the Sisters of Slaughter.');
  }
  markUsed(ctx, unit, DANCE_OF_DEATH_ID, true);
  const target = ctx.s.units[targetId]!;
  addEffect(ctx.s, {
    id: DANCE_OF_DEATH_ID,
    name: 'Dance of Death',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Dance of Death: subtract 1 from hit and wound rolls for ${target.name}'s combat attacks this turn.`,
  });
}

registerAbility({
  id: DANCE_OF_DEATH_ID,
  name: 'Dance of Death',
  kind: 'activated',
  bsdata: true,
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [
          { stat: 'hit', value: -1, source: 'Dance of Death' },
          { stat: 'wound', value: -1, source: 'Dance of Death' },
        ]
      : [],
});

/** Outmanoeuvre (Doomfire Warlocks): a Redeploy roll of 1-3 counts as 4. */
registerAbility({
  id: OUTMANOEUVRE_ID,
  name: 'Outmanoeuvre',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ redeployMinimum: 4 }),
});

/** Frenzied Fervour (Witch Aelves): +1 Rend for melee weapons in a turn the unit charged. */
registerAbility({
  id: FRENZIED_FERVOUR_ID,
  name: 'Frenzied Fervour',
  kind: 'passive',
  bsdata: true,
  weaponFor: (unit, weapon) =>
    weapon.kind === 'melee' && unit.charged ? { ...weapon, rend: weapon.rend + 1 } : weapon,
});

/** Arcane Resonance (Bloodwrack Medusa): +1 to casting rolls for Summon abilities and to banishment. */
registerAbility({
  id: ARCANE_RESONANCE_ID,
  name: 'Arcane Resonance',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ summonCastingBonus: 1, banishBonus: 1 }),
});

/** Exsanguinating Glare (Bloodwrack Medusa): your shooting phase, once per turn (army). */
function glareTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (inCombat(scenario, state, unit)) return enemiesInCombat(scenario, state, unit);
  return unitsOf(state, opponent(unit.owner)).filter(
    (e) =>
      !profileOf(scenario, e).isFactionTerrain &&
      unitsWithin(scenario, unit, e, WARSCROLL_RANGE) &&
      isUnitVisible(scenario, state, unit, e),
  );
}

function glareOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'shooting') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield') return [];
  if (!hasOwn(scenario, unit, EXSANGUINATING_GLARE_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, EXSANGUINATING_GLARE_ID)) return [];
  const targets = glareTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: EXSANGUINATING_GLARE_ID,
      name: 'Exsanguinating Glare',
      kind: 'activated',
      targets,
    },
  ];
}

function useGlare(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('No such unit.');
  const decision: Decision = { kind: 'main', player: s.active, phase: s.phase };
  const option = glareOption(scenario, s, unit, decision)[0];
  if (option?.t !== 'ability') illegal('Exsanguinating Glare cannot be used now.');
  if (!targetId || !option.targets.includes(targetId)) {
    illegal('Pick an enemy unit in combat with the Medusa, or a visible one within 12".');
  }
  markUsed(ctx, unit, EXSANGUINATING_GLARE_ID, true);
  const target = s.units[targetId]!;
  const roll = rollD3(ctx, unit.owner, 'Exsanguinating Glare');
  if (roll < 2) {
    ctx.events.push({ t: 'note', text: `Exsanguinating Glare: ${roll}, no effect.` });
    return;
  }
  // If a model is slain, mortal damage equal to the target's Health follows (I183).
  inflictMortalDamage(ctx, target, roll, 'Exsanguinating Glare', {
    followUp: {
      kind: 'ifSlain',
      amount: profileOf(scenario, target).health,
      source: 'Exsanguinating Glare',
    },
  });
}

registerAbility({
  id: EXSANGUINATING_GLARE_ID,
  name: 'Exsanguinating Glare',
  kind: 'activated',
  bsdata: true,
});

/** Ironscale's Fury (Melusai Ironscale): any combat phase, the friendly units in its combat range. */
function ironscaleTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      u.id !== unit.id &&
      hasKeyword(scenario, u, DOK) &&
      !profileOf(scenario, u).isManifestation &&
      unitsWithin(scenario, unit, u, COMBAT_RANGE),
  );
}

function ironscaleOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!hasExalted(scenario, state, unit, IRONSCALES_FURY_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, IRONSCALES_FURY_ID)) return [];
  if (ironscaleTargets(scenario, state, unit).length === 0) return [];
  if (!ironscaleTargets(scenario, state, unit).some((u) => inCombat(scenario, state, u))) return [];
  return [
    {
      ability: 'pack',
      abilityId: IRONSCALES_FURY_ID,
      name: "Ironscale's Fury (slain models strike back)",
      unit: unit.id,
      cost: 0,
      targets: [],
    },
  ];
}

function useIronscale(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  if (!unit || ironscaleOption(ctx.scenario, ctx.s, unit).length === 0) {
    illegal("Ironscale's Fury cannot be used now.");
  }
  markUsed(ctx, unit, IRONSCALES_FURY_ID, true);
  const targets = ironscaleTargets(ctx.scenario, ctx.s, unit);
  for (const t of targets) {
    addEffect(ctx.s, {
      id: IRONSCALES_FURY_ID,
      name: "Ironscale's Fury",
      sourceUnit: unit.id,
      targetUnit: t.id,
      owner: unit.owner,
      expires: 'phase',
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Ironscale's Fury: this phase, each model slain by a combat attack in ${targets.map((t) => t.name).join(', ')} strikes back on a 5+.`,
  });
}

/** Blood Sisters and Blood Stalkers roll 2 dice for each slain model. */
const twoDiceUnit = (scenario: Scenario, unit: UnitState): boolean => {
  const name = profileOf(scenario, unit).name;
  return name.startsWith('Blood Sisters') || name.startsWith('Blood Stalkers');
};

registerAbility({
  id: IRONSCALES_FURY_ID,
  name: "Ironscale's Fury",
  kind: 'activated',
  bsdata: true,
  effectSlainDice: (eff, target, scenario) =>
    eff.targetUnit === target.id ? (twoDiceUnit(scenario, target) ? 2 : 1) : 0,
});

/**
 * Heartseekers (Blood Stalkers): once its Shoot ability is resolved, if all its attacks targeted
 * one enemy unit, roll a dice (+1 when another Blood Stalkers unit shot only that unit this turn);
 * on a 3+ the target's charge rolls use a die fewer until your next turn. Used at once (I182).
 */
function noteHeartseekers(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  const shots = new Map<string, Set<string>>();
  for (const e of ctx.events) {
    if (e.t !== 'attacks' || e.mode !== 'shoot') continue;
    const attacker = s.units[e.attacker];
    if (!attacker || attacker.owner !== player) continue;
    if (!hasOwn(scenario, attacker, HEARTSEEKERS_ID)) continue;
    const set = shots.get(attacker.id) ?? new Set<string>();
    set.add(e.target);
    shots.set(attacker.id, set);
  }
  for (const [id, targets] of shots) {
    if (targets.size !== 1) continue;
    const unit = s.units[id]!;
    const targetId = [...targets][0]!;
    const mark = `${HEARTSEEKERS_ID}:${targetId}`;
    const helped = unitsOf(s, player).some(
      (u) => u.id !== unit.id && (u.abilitiesUsed ?? []).includes(mark),
    );
    markUsed(ctx, unit, mark, false);
    const target = s.units[targetId];
    if (!target || target.status !== 'battlefield') continue;
    if (armyUsedThisTurn(s, player, HEARTSEEKERS_ID)) continue;
    markUsed(ctx, unit, HEARTSEEKERS_ID, true);
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: 'Heartseekers', dice: [roll] });
    const total = roll + (helped ? 1 : 0);
    if (total < 3) {
      ctx.events.push({ t: 'note', text: `Heartseekers: ${total}, no effect.` });
      continue;
    }
    addEffect(s, {
      id: HEARTSEEKERS_ID,
      name: 'Heartseekers (1 charge die fewer)',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: player,
      expires: 'startOfNextTurn',
    });
    ctx.events.push({
      t: 'note',
      text: `Heartseekers: ${target.name} rolls 1 die fewer for charge rolls until your next turn.`,
    });
  }
}

registerAbility({
  id: HEARTSEEKERS_ID,
  name: 'Heartseekers',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ chargeDiceFewer: 1 }),
});

// ─── DK13: the cauldrons, the Bloodwrack Shrines and the Avatar of Khaine ───────

const isCauldron = (scenario: Scenario, unit: UnitState, queen: 'Hag' | 'Slaughter'): boolean =>
  profileOf(scenario, unit).name.startsWith(`${queen} Queen on Cauldron of Blood`);

/** Consecrated Revulsion: +1 save for friendly Daughters of Khaine Infantry wholly within 12". */
function revulsion(scenario: Scenario, state: GameState, target: UnitState): boolean {
  if (!hasKeyword(scenario, target, DOK) || !hasKeyword(scenario, target, 'INFANTRY')) return false;
  return unitsOf(state, target.owner).some(
    (u) =>
      hasOwn(scenario, u, CONSECRATED_REVULSION_ID) &&
      unitWhollyWithin(scenario, u, target, WARSCROLL_RANGE),
  );
}

registerAbility({
  id: CONSECRATED_REVULSION_ID,
  name: 'Consecrated Revulsion',
  kind: 'passive',
  bsdata: true,
});

/**
 * Icon of Slaughter: 3 more rally rolls for a friendly Daughters of Khaine unit wholly within 12",
 * and D3 rally points when a friendly Hag Queen on Cauldron of Blood is on the battlefield.
 */
function iconGrants(scenario: Scenario, state: GameState, unit: UnitState): Partial<UnitGrants> {
  if (unit.isManifestation || !hasKeyword(scenario, unit, DOK)) return {};
  const friends = unitsOf(state, unit.owner);
  const icon = friends.some(
    (u) =>
      hasExalted(scenario, state, u, ICON_OF_SLAUGHTER_ID) &&
      unitWhollyWithin(scenario, u, unit, WARSCROLL_RANGE),
  );
  if (!icon) return {};
  const hag = friends.some((u) => isCauldron(scenario, u, 'Hag'));
  return { extraRallyRolls: 3, ...(hag ? { rallyPointsD3: true } : {}) };
}

registerAbility({
  id: ICON_OF_SLAUGHTER_ID,
  name: 'Icon of Slaughter',
  kind: 'passive',
  bsdata: true,
});

/**
 * Wrathful Repulsion (Hag Queen on Cauldron of Blood): in a charge phase, once an enemy unit has
 * charged, a friendly Daughters of Khaine unit in combat with it gets Ward (5+) for the turn; two
 * units with a Slaughter Queen on Cauldron of Blood on the battlefield (I187).
 */
function repulsionTargets(scenario: Scenario, state: GameState, hag: UnitState): UnitState[] {
  return unitsOf(state, hag.owner).filter(
    (u) =>
      hasKeyword(scenario, u, DOK) &&
      !u.isManifestation &&
      unitWhollyWithin(scenario, hag, u, WARSCROLL_RANGE) &&
      isUnitVisible(scenario, state, hag, u) &&
      enemiesInCombat(scenario, state, u).some((e) => e.charged),
  );
}

function repulsionHags(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  if (state.phase !== 'charge') return [];
  return unitsOf(state, player).filter(
    (u) =>
      hasExalted(scenario, state, u, WRATHFUL_REPULSION_ID) &&
      !usedThisTurn(u, WRATHFUL_REPULSION_ID) &&
      repulsionTargets(scenario, state, u).length > 0,
  );
}

function askRepulsion(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  if (!settled(s)) return;
  const hag = repulsionHags(scenario, s, player)[0];
  if (!hag) return;
  const charged = unitsOf(s, opponent(player))
    .filter((e) => e.charged)
    .map((e) => e.id)
    .sort()
    .join(',');
  // Asked again only after another enemy unit has charged.
  const mark = `${WRATHFUL_REPULSION_ID}:asked:${charged}`;
  if (usedThisTurn(hag, mark)) return;
  markUsed(ctx, hag, mark, false);
  const targets = repulsionTargets(scenario, s, hag);
  const two = unitsOf(s, player).some((u) => isCauldron(scenario, u, 'Slaughter'));
  const byPoints = [...targets].sort(
    (a, b) =>
      profileOf(scenario, b).points - profileOf(scenario, a).points || (a.id < b.id ? -1 : 1),
  );
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'repulsion',
    title: 'Wrathful Repulsion',
    prompt: `${hag.name}: give Ward (5+) for the rest of the turn to ${two ? 'up to 2 units' : 'a unit'} in combat with a charging enemy unit.`,
    options: targets.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: two ? 2 : 1,
    units: true,
    defaults: byPoints.slice(0, two ? 2 : 1).map((u) => u.id),
  });
}

function applyRepulsion(ctx: Ctx, player: PlayerId, ids: readonly string[]): void {
  if (ids.length === 0) return;
  const { s, scenario } = ctx;
  const hag = repulsionHags(scenario, s, player).find((h) =>
    ids.every((id) => repulsionTargets(scenario, s, h).some((u) => u.id === id)),
  );
  if (!hag) illegal('Wrathful Repulsion cannot be used on those units.');
  markUsed(ctx, hag, WRATHFUL_REPULSION_ID, false);
  for (const id of ids) {
    addEffect(s, {
      id: WRATHFUL_REPULSION_ID,
      name: 'Wrathful Repulsion (Ward 5+)',
      sourceUnit: hag.id,
      targetUnit: id,
      owner: player,
      expires: 'turn',
    });
  }
  ctx.events.push({
    t: 'note',
    text: `Wrathful Repulsion: ${ids.map((id) => s.units[id]!.name).join(' and ')} have Ward (5+) this turn.`,
  });
}

registerAbility({
  id: WRATHFUL_REPULSION_ID,
  name: 'Wrathful Repulsion',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ ward: 5 }),
});

/** Roaring Idol (Hag Queen on Cauldron of Blood): your hero phase, a friendly manifestation. */
function idolTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      (u.isManifestation || profileOf(scenario, u).isManifestation) &&
      hasKeyword(scenario, u, DOK) &&
      unitWhollyWithin(scenario, unit, u, WARSCROLL_RANGE),
  );
}

function idolOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'hero') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield') return [];
  if (!hasOwn(scenario, unit, ROARING_IDOL_ID) || usedThisTurn(unit, ROARING_IDOL_ID)) return [];
  const targets = idolTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    { t: 'ability', abilityId: ROARING_IDOL_ID, name: 'Roaring Idol', kind: 'activated', targets },
  ];
}

function useIdol(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('No such unit.');
  const option = idolOption(scenario, s, unit, {
    kind: 'main',
    player: s.active,
    phase: s.phase,
  })[0];
  if (option?.t !== 'ability') illegal('Roaring Idol cannot be used now.');
  if (!targetId || !option.targets.includes(targetId)) {
    illegal('Pick a friendly Daughters of Khaine manifestation wholly within 12".');
  }
  markUsed(ctx, unit, ROARING_IDOL_ID, false);
  const target = s.units[targetId]!;
  const roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Roaring Idol', dice: [roll] });
  if (roll < 3) {
    ctx.events.push({ t: 'note', text: `Roaring Idol: ${roll}, no effect.` });
    return;
  }
  addEffect(s, {
    id: ROARING_IDOL_ID,
    name: 'Roaring Idol (cannot be banished)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Roaring Idol: ${target.name} cannot be banished by the enemy until your next turn.`,
  });
}

registerAbility({
  id: ROARING_IDOL_ID,
  name: 'Roaring Idol',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ cannotBeBanished: true }),
});

/**
 * Lord of Murder Incarnate (Avatar of Khaine): the engine already lets the Blessings of Khaine
 * affect every friendly Daughters of Khaine unit, manifestations included (I188).
 */
registerAbility({
  id: LORD_OF_MURDER_ID,
  name: 'Lord of Murder Incarnate',
  kind: 'passive',
  bsdata: true,
});

/** Wrath of Khaine (Avatar of Khaine): +X Attacks for melee weapons, X the blessings used (max 3). */
registerAbility({
  id: WRATH_OF_KHAINE_ID,
  name: 'Wrath of Khaine',
  kind: 'passive',
  bsdata: true,
  weaponFor: (unit, weapon, _scenario, state) => {
    const x = Math.min(3, dok(state, unit.owner)?.blessingsUsed ?? 0);
    return weapon.kind === 'melee' && x > 0
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + x } }
      : weapon;
  },
});

/**
 * Agonising Spasms (Bloodwrack Shrine): once its Shoot ability is resolved, if all its attacks
 * targeted one enemy unit and slew a model of it, on a 3+ that unit's control score is at most 1
 * for the rest of the turn. Used at once (I189).
 */
function noteSpasms(ctx: Ctx, player: PlayerId): void {
  const { s, scenario } = ctx;
  const shots = new Map<string, Set<string>>();
  for (const e of ctx.events) {
    if (e.t !== 'attacks' || e.mode !== 'shoot') continue;
    const attacker = s.units[e.attacker];
    if (!attacker || attacker.owner !== player) continue;
    if (!hasOwn(scenario, attacker, AGONISING_SPASMS_ID)) continue;
    const set = shots.get(attacker.id) ?? new Set<string>();
    set.add(e.target);
    shots.set(attacker.id, set);
  }
  for (const [id, targets] of shots) {
    if (targets.size !== 1) continue;
    const unit = s.units[id]!;
    const targetId = [...targets][0]!;
    const slain = ctx.events.some((e) => e.t === 'damage' && e.unit === targetId && e.slain > 0);
    if (!slain || usedThisTurn(unit, AGONISING_SPASMS_ID)) continue;
    markUsed(ctx, unit, AGONISING_SPASMS_ID, false);
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player, label: 'Agonising Spasms', dice: [roll] });
    const target = s.units[targetId]!;
    if (roll < 3) {
      ctx.events.push({ t: 'note', text: `Agonising Spasms: ${roll}, no effect.` });
      continue;
    }
    addEffect(s, {
      id: AGONISING_SPASMS_ID,
      name: 'Agonising Spasms (control score at most 1)',
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: player,
      expires: 'turn',
    });
    ctx.events.push({
      t: 'note',
      text: `Agonising Spasms: ${target.name}'s control score is at most 1 this turn.`,
    });
  }
}

registerAbility({
  id: AGONISING_SPASMS_ID,
  name: 'Agonising Spasms',
  kind: 'activated',
  bsdata: true,
  effectMaxControlScore: () => 1,
});

/**
 * Wracking Gaze (Bloodwrack Shrine, Scourge of Ghyran): your shooting phase, once per turn (army);
 * a visible enemy unit within 15"; a roll up to its Health re-rolls failed hits on it (I190).
 */
const GAZE_RANGE = 15;

function gazeOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'shooting') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield') return [];
  if (!hasOwn(scenario, unit, WRACKING_GAZE_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, WRACKING_GAZE_ID)) return [];
  const targets = unitsOf(state, opponent(unit.owner))
    .filter(
      (e) =>
        !profileOf(scenario, e).isFactionTerrain &&
        unitsWithin(scenario, unit, e, GAZE_RANGE) &&
        isUnitVisible(scenario, state, unit, e),
    )
    .map((e) => e.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: WRACKING_GAZE_ID,
      name: 'Wracking Gaze',
      kind: 'activated',
      targets,
    },
  ];
}

function useGaze(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('No such unit.');
  const option = gazeOption(scenario, s, unit, {
    kind: 'main',
    player: s.active,
    phase: s.phase,
  })[0];
  if (option?.t !== 'ability') illegal('Wracking Gaze cannot be used now.');
  if (!targetId || !option.targets.includes(targetId)) {
    illegal('Pick a visible enemy unit within 15".');
  }
  markUsed(ctx, unit, WRACKING_GAZE_ID, true);
  const target = s.units[targetId]!;
  const roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Wracking Gaze', dice: [roll] });
  const health = profileOf(scenario, target).health;
  if (roll > health) {
    ctx.events.push({
      t: 'note',
      text: `Wracking Gaze: ${roll} is above ${target.name}'s Health (${health}), no effect.`,
    });
    return;
  }
  addEffect(s, {
    id: WRACKING_GAZE_ID,
    name: 'Wracking Gaze (re-roll failed hits)',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'phase',
    data: { target: target.id },
  });
  ctx.events.push({
    t: 'note',
    text: `Wracking Gaze: ${unit.name} re-rolls failed hit rolls against ${target.name} this phase.`,
  });
}

registerAbility({
  id: WRACKING_GAZE_ID,
  name: 'Wracking Gaze',
  kind: 'activated',
  bsdata: true,
  effectRerollFailedHits: (eff, _attacker, target) => eff.data?.target === target.id,
});

// ─── DK13b: the Avatar of Khaine set up, and the Bloodwrack Shrines' zones ──────────

const AVATAR_GAP = 9;

const isShrine = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).name.startsWith('Bloodwrack Shrine');

/**
 * Born of Slaughter (Bloodwrack Shrine), casting value 6: sets up the Avatar of Khaine wholly
 * within 12", more than 9" from all enemy units, while there are fewer friendly Avatars than
 * Bloodwrack Shrines. Only one Avatar can be on the battlefield (I191).
 */
registerAbility({
  id: BORN_OF_SLAUGHTER_ID,
  name: 'Born of Slaughter',
  kind: 'summon',
  bsdata: true,
  castingValue: 6,
  summonWarscrollId: AVATAR_WARSCROLL,
  summonRange: WARSCROLL_RANGE,
  summonMinEnemyGap: AVATAR_GAP,
  canUse: (scenario, state, unit) => {
    const friends = unitsOf(state, unit.owner);
    const avatars = friends.filter((u) => u.profileId === AVATAR_WARSCROLL).length;
    return avatars < friends.filter((u) => isShrine(scenario, u)).length;
  },
});

/**
 * Murder Manifested (heroic trait): in place of the effect of 'Activate Place of Power', on a 1
 * D3 mortal damage on the hero, on a 2+ the Avatar of Khaine is set up wholly within 12" of it.
 * Offered only while no friendly Avatar is on the battlefield (I192).
 */
registerAbility({
  id: MURDER_MANIFESTED_ID,
  name: 'Murder Manifested',
  kind: 'activated',
  bsdata: true,
  placeOfPowerReplacement: {
    text: 'Roll a dice: on a 1, D3 mortal damage on this hero; on a 2+, set up the Avatar of Khaine wholly within 12".',
    canUse: (scenario, state, unit) =>
      Boolean(scenario.profiles[AVATAR_WARSCROLL]) &&
      !isManifestationInPlayOrBanished(state, unit.owner, AVATAR_WARSCROLL),
    resolve: (ctx, unit) => {
      const roll = rollD6(ctx);
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Murder Manifested', dice: [roll] });
      if (roll === 1) {
        const dmg = rollD3(ctx, unit.owner, 'Murder Manifested (D3 mortal damage)');
        inflictMortalDamage(ctx, unit, dmg, 'Murder Manifested');
        return;
      }
      if (!setUpManifestation(ctx, unit, AVATAR_WARSCROLL, WARSCROLL_RANGE, AVATAR_GAP)) {
        ctx.events.push({
          t: 'note',
          text: 'Murder Manifested: there is no room to set up the Avatar of Khaine.',
        });
      }
    },
  },
});

/** Aura of Agony (Bloodwrack Shrine, Exalted): once per turn (army), your hero phase (I193). */
function auraOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'hero') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield') return [];
  if (!hasExalted(scenario, state, unit, AURA_OF_AGONY_ID)) return [];
  if (armyUsedThisTurn(state, unit.owner, AURA_OF_AGONY_ID)) return [];
  return [
    {
      t: 'ability',
      abilityId: AURA_OF_AGONY_ID,
      name: 'Aura of Agony',
      kind: 'activated',
      targets: [],
    },
  ];
}

function useAura(ctx: Ctx, unitId: string): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('No such unit.');
  if (
    auraOption(scenario, s, unit, { kind: 'main', player: s.active, phase: s.phase }).length === 0
  ) {
    illegal('Aura of Agony cannot be used now.');
  }
  markUsed(ctx, unit, AURA_OF_AGONY_ID, true);
  addEffect(s, {
    id: AURA_OF_AGONY_ID,
    name: 'Aura of Agony',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
  });
  ctx.events.push({
    t: 'note',
    text: `Aura of Agony: no enemy manifestation can be set up within 12" of ${unit.name}, and it has Ward (4+) against mortal damage from spells, prayers and manifestations, until your next turn.`,
  });
}

registerAbility({
  id: AURA_OF_AGONY_ID,
  name: 'Aura of Agony',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ setUpExclusion: { range: 12, units: false }, magicWard: 4 }),
});

/**
 * Reflected Agony (Bloodwrack Shrine, Scourge of Ghyran), casting value 5: until your next turn,
 * no enemy unit or manifestation can be set up within 12" of the caster (I193).
 */
registerAbility({
  id: REFLECTED_AGONY_ID,
  name: 'Reflected Agony',
  kind: 'spell',
  bsdata: true,
  castingValue: 5,
  resolve: ({ ctx, unit }) => {
    addEffect(ctx.s, {
      id: REFLECTED_AGONY_ID,
      name: 'Reflected Agony',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: unit.owner,
      expires: 'startOfNextTurn',
    });
    ctx.events.push({
      t: 'note',
      text: `Reflected Agony: no enemy unit or manifestation can be set up within 12" of ${unit.name} until your next turn.`,
    });
  },
  effectGrants: () => ({ setUpExclusion: { range: 12, units: true } }),
});

// ─── DK14: Krethusa the Croneseer ───────────────────────────────────────────────

export const CRONESEER_ID = 'bd85-101f-cb5e-6fd2';
export const OMENS_OF_DOOM_ID = '3fb5-216c-67ab-895e';
/** The effect Prophecy of Futile Endeavours leaves (not a BSData id). */
export const FUTILE_ENDEAVOURS_ID = `${OMENS_OF_DOOM_ID}:futile`;

/** Prophecy tokens on `unit` (The Croneseer). */
export function prophecyTokens(state: GameState, unit: UnitState): number {
  return dok(state, unit.owner)?.prophecy?.[unit.id] ?? 0;
}

/** Gives each friendly Krethusa on the battlefield 1 prophecy token, after a blood rite. */
function giveProphecy(ctx: Ctx, player: PlayerId, st: DokState): void {
  for (const u of unitsOf(ctx.s, player)) {
    if (!hasOwn(ctx.scenario, u, CRONESEER_ID)) continue;
    st.prophecy = { ...(st.prophecy ?? {}), [u.id]: (st.prophecy?.[u.id] ?? 0) + 1 };
    ctx.events.push({
      t: 'note',
      text: `The Croneseer: ${u.name} has ${st.prophecy[u.id]} prophecy token(s).`,
    });
  }
}

/**
 * The Croneseer: a prophecy token for each blood rite. With 2+ the unit cannot be picked as the
 * target of enemy shooting attacks or spells; with 3+ its unmodified chanting rolls of 1 are
 * re-rolled; with 4+ an unmodified hit roll of 1-4 for an attack that targets it fails (I195).
 */
registerAbility({
  id: CRONESEER_ID,
  name: 'The Croneseer',
  kind: 'passive',
  bsdata: true,
  passiveGrants: (unit, _scenario, state) => {
    const n = prophecyTokens(state, unit);
    return {
      ...(n >= 2 ? { notTargetableByEnemyShootingOrSpells: true } : {}),
      ...(n >= 3 ? { chantRerollOnes: 'The Croneseer' } : {}),
      ...(n >= 4 ? { unmodifiedHitsFailUpTo: 4 } : {}),
    };
  },
});

type Omen = 'exile' | 'wings' | 'futile';
const OMEN_LABEL: Record<Omen, string> = {
  exile: 'Prophecy of Exile',
  wings: 'Prophecy of Dark Wings',
  futile: 'Prophecy of Futile Endeavours',
};

/** Each Omens of Doom effect with the units it could pick, as `effect:unitId` options. */
function omenOptions(ctx: Ctx, kreth: UnitState): { id: string; label: string }[] {
  const { s, scenario } = ctx;
  const out: { id: string; label: string }[] = [];
  const seen = (u: UnitState) => isUnitVisible(scenario, s, kreth, u);
  const enemies = unitsOf(s, opponent(kreth.owner)).filter((u) => !u.isManifestation && seen(u));
  for (const u of enemies) {
    if (!unitsWithin(scenario, kreth, u, 18)) continue;
    const caster =
      hasEffectiveKeyword(scenario, s, u, 'WIZARD') ||
      hasEffectiveKeyword(scenario, s, u, 'PRIEST');
    if (caster) out.push({ id: `exile:${u.id}`, label: `${OMEN_LABEL.exile}: ${u.name}` });
  }
  for (const u of unitsOf(s, kreth.owner)) {
    if (u.isManifestation || !seen(u)) continue;
    if (!hasKeyword(scenario, u, DOK) || !hasKeyword(scenario, u, 'INFANTRY')) continue;
    if (!unitWhollyWithin(scenario, kreth, u, WARSCROLL_RANGE) || inCombat(scenario, s, u))
      continue;
    out.push({ id: `wings:${u.id}`, label: `${OMEN_LABEL.wings}: ${u.name}` });
  }
  for (const u of enemies) {
    if (!unitsWithin(scenario, kreth, u, WARSCROLL_RANGE)) continue;
    out.push({ id: `futile:${u.id}`, label: `${OMEN_LABEL.futile}: ${u.name}` });
  }
  return out;
}

/**
 * Omens of Doom, chanting value 4: 1 effect, or up to 2 different effects on 10+ (I196). The
 * effect and its unit are picked together, after the chant.
 */
registerAbility({
  id: OMENS_OF_DOOM_ID,
  name: 'Omens of Doom',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: 10,
  resolve: ({ ctx, unit, roll }) => {
    const options = omenOptions(ctx, unit);
    if (options.length === 0) {
      ctx.events.push({ t: 'note', text: 'Omens of Doom: no unit can be picked for any effect.' });
      return;
    }
    const st = dok(ctx.s, unit.owner);
    if (st) st.omensBy = unit.id;
    const first = options.find((o) => o.id.startsWith('futile:')) ?? options[0]!;
    pushPackChoice(ctx, {
      packId: DOK_PACK_ID,
      player: unit.owner,
      key: 'omens',
      title: 'Omens of Doom',
      prompt:
        (roll ?? 0) >= 10
          ? 'Pick up to 2 different effects, each with its unit.'
          : 'Pick 1 effect and its unit.',
      options,
      min: 1,
      max: (roll ?? 0) >= 10 ? 2 : 1,
      defaults: [first.id],
    });
  },
});

function applyOmens(ctx: Ctx, st: DokState, ids: string[]): void {
  const { s, scenario } = ctx;
  // Unit ids hold colons too: the effect is the part before the first one.
  const split = (id: string): [Omen, string] => {
    const at = id.indexOf(':');
    return [id.slice(0, at) as Omen, id.slice(at + 1)];
  };
  const effects = ids.map((id) => split(id)[0]);
  if (new Set(effects).size !== effects.length) illegal('Omens of Doom: pick different effects.');
  const kreth = st.omensBy ? s.units[st.omensBy] : undefined;
  st.omensBy = null;
  if (!kreth) return;
  let wings: UnitState | null = null;
  for (const id of ids) {
    const [effect, unitId] = split(id);
    const target = s.units[unitId];
    if (!target || target.status !== 'battlefield') continue;
    ctx.events.push({ t: 'note', text: `Omens of Doom: ${OMEN_LABEL[effect]} on ${target.name}.` });
    if (effect === 'exile') {
      target.powerLevelPenalty = Math.max(target.powerLevelPenalty ?? 0, 1);
      st.exiled = [...(st.exiled ?? []), target.id];
    } else if (effect === 'futile') {
      castOn(ctx, FUTILE_ENDEAVOURS_ID, OMEN_LABEL.futile, kreth, target, 'startOfNextTurn');
    } else wings = target;
  }
  if (wings) {
    // A Normal Move now; the unit counts as having run (the place frame keeps 'run').
    wings.moved = 'run';
    s.stack.push({
      t: 'place',
      unit: wings.id,
      reason: 'normal',
      allowance: moveOf(scenario, s, wings),
      dice: [],
    });
  }
}

/** Prophecy of Futile Endeavours: the unit's attacks cannot score critical hits. */
registerAbility({
  id: FUTILE_ENDEAVOURS_ID,
  name: OMEN_LABEL.futile,
  kind: 'activated',
  effectNoCrits: (eff, sit) => eff.targetUnit === sit.attacker.id,
});

/** Prophecy of Exile lasts until the start of the Krethusa player's next turn. */
function endExile(ctx: Ctx, st: DokState): void {
  for (const id of st.exiled ?? []) {
    const u = ctx.s.units[id];
    if (u) delete u.powerLevelPenalty;
  }
  if (st.exiled?.length) st.exiled = [];
}

// ─── DK14b: Krethusa the Croneseer (Scourge of Ghyran) ─────────────────────────

export const GIFT_OF_FORESIGHT_ID = 'b734-f8f1-4d15-8275';
export const BLOOD_RITUAL_ID = '428f-5c35-4723-56b4';
export const CRONESEER_SOG_ID = 'b205-3423-c4ff-f488';
/** Gift of Foresight: the replacement is set up wholly within this of a battlefield edge. */
export const GIFT_EDGE = 9;

/** Destroyed friendly non-Unique Daughters of Khaine Aelf Infantry or Cavalry, not yet replaced. */
function giftTargets(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        u.status === 'destroyed' &&
        !u.replaced &&
        !u.isManifestation &&
        hasKeyword(scenario, u, DOK) &&
        hasKeyword(scenario, u, 'AELF') &&
        !hasKeyword(scenario, u, 'UNIQUE') &&
        (hasKeyword(scenario, u, 'INFANTRY') || hasKeyword(scenario, u, 'CAVALRY')),
    );
}

function giftOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'movement') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield' || state.stack.length > 0) {
    return [];
  }
  if (!hasOwn(scenario, unit, GIFT_OF_FORESIGHT_ID)) return [];
  const st = dok(state, unit.owner);
  if (!st || st.giftUsed || state.players[unit.owner].cp < 1 || unit.commandUsed) return [];
  if (silencedByRoar(state, unit) || unitGrants(scenario, state, unit).cannotUseCommands) return [];
  const targets = giftTargets(scenario, state, unit.owner).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: GIFT_OF_FORESIGHT_ID,
      name: 'Gift of Foresight (1 CP: half a destroyed unit returns at a battlefield edge)',
      kind: 'activated',
      targets,
    },
  ];
}

/**
 * Gift of Foresight, once per battle, 1 CP: a replacement with half the models (rounded up),
 * wholly within 9" of a battlefield edge and more than 9" from all enemy units (I197).
 */
function useGift(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  const decision: Decision = { kind: 'main', player: s.active, phase: s.phase };
  const option = unit ? giftOption(scenario, s, unit, decision)[0] : undefined;
  if (!unit || option?.t !== 'ability') illegal('Gift of Foresight cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick a destroyed non-Unique Daughters of Khaine Aelf Infantry or Cavalry unit.');
  }
  const target = s.units[targetId]!;
  const undo = {
    unit: JSON.parse(JSON.stringify(target)) as UnitState,
    player: JSON.parse(JSON.stringify(s.players[unit.owner])) as PlayerState,
  };
  dok(s, unit.owner)!.giftUsed = true;
  s.players[unit.owner].cp -= 1;
  const keep = Math.ceil(target.models.length / 2);
  target.models.forEach((m, i) => {
    m.alive = i < keep;
  });
  target.damage = 0;
  target.maxModels = keep;
  // Core 24.2: a replacement unit cannot be replaced again.
  target.replaced = true;
  ctx.events.push({
    t: 'note',
    text: `Gift of Foresight (1 CP): ${target.name} returns with ${keep} models within ${GIFT_EDGE}" of a battlefield edge.`,
  });
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    replacement: { undo, edge: GIFT_EDGE },
  });
}

/**
 * Gift of Foresight: a legal set-up wholly within `range` of a battlefield edge, the one nearest
 * the battlefield's centre. Null if there is none.
 */
export function edgeReplacementPlacement(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  range: number,
): Placement | null {
  const { width: w, height: h } = engine.scenario.battlefield;
  const mid = { x: w / 2, y: h / 2 };
  const d = range / 2;
  const spots: { x: number; y: number }[] = [];
  for (let x = d; x <= w - d; x += 3) spots.push({ x, y: d }, { x, y: h - d });
  for (let y = d; y <= h - d; y += 3) spots.push({ x: d, y }, { x: w - d, y });
  spots.sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y));
  for (const c of spots) {
    const facing = (Math.atan2(mid.y - c.y, mid.x - c.x) * 180) / Math.PI;
    const p = formPlacement(engine.scenario, unit, c, facing);
    if (engine.checkPlacement(state, p).length === 0) return p;
  }
  return null;
}

type Ritual = 'tyranny' | 'shelter' | 'retribution';
const RITUAL_LABEL: Record<Ritual, string> = {
  tyranny: 'Prophecy of Tyranny: enemies in combat with it cannot use commands',
  shelter:
    'Prophecy of Shelter: enemy weapon abilities other than Companion do nothing in combat with it',
  retribution: 'Prophecy of Retribution: -1 to ward rolls against its combat attacks',
};

/**
 * Blood Ritual, chanting value 3: 1 effect on a friendly Daughters of Khaine Aelf Infantry or
 * Cavalry unit until the start of your next turn, or all 3 on 9+ (I198).
 */
registerAbility({
  id: BLOOD_RITUAL_ID,
  name: 'Blood Ritual',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 3,
  highChantThreshold: 9,
  target: {
    ...FRIENDLY_DOK,
    filter: (scenario, _state, _source, t) =>
      !t.isManifestation &&
      hasKeyword(scenario, t, 'AELF') &&
      (hasKeyword(scenario, t, 'INFANTRY') || hasKeyword(scenario, t, 'CAVALRY')),
  },
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    if ((roll ?? 0) >= 9) {
      applyRitual(ctx, unit, target, ['tyranny', 'shelter', 'retribution']);
      return;
    }
    const st = dok(ctx.s, unit.owner);
    if (!st) return;
    st.ritual = { caster: unit.id, target: target.id };
    pushPackChoice(ctx, {
      packId: DOK_PACK_ID,
      player: unit.owner,
      key: 'bloodRitual',
      title: 'Blood Ritual',
      prompt: `Pick the effect on ${target.name} until the start of your next turn.`,
      options: (['shelter', 'retribution', 'tyranny'] as const).map((r) => ({
        id: r,
        label: RITUAL_LABEL[r],
      })),
      min: 1,
      max: 1,
      defaults: ['shelter'],
    });
  },
  effectGrants: (eff) => (eff.data?.retribution === true ? { combatWardPenalty: 1 } : {}),
  effectAuraGrants: (eff, unit, scenario, state) => {
    if (unit.owner === eff.owner || unit.status !== 'battlefield') return {};
    if (eff.data?.tyranny !== true && eff.data?.shelter !== true) return {};
    const target = state.units[eff.targetUnit];
    if (!target || target.status !== 'battlefield') return {};
    if (!unitsWithin(scenario, unit, target, COMBAT_RANGE)) return {};
    return {
      ...(eff.data?.tyranny === true ? { cannotUseCommands: true } : {}),
      ...(eff.data?.shelter === true ? { weaponAbilitiesOff: true } : {}),
    };
  },
});

function applyRitual(ctx: Ctx, caster: UnitState, target: UnitState, picks: Ritual[]): void {
  castOn(
    ctx,
    BLOOD_RITUAL_ID,
    'Blood Ritual',
    caster,
    target,
    'startOfNextTurn',
    Object.fromEntries(picks.map((p) => [p, true])),
  );
  for (const p of picks) {
    ctx.events.push({ t: 'note', text: `Blood Ritual on ${target.name}: ${RITUAL_LABEL[p]}.` });
  }
}

function answerRitual(ctx: Ctx, st: DokState, id: string | undefined): void {
  const ritual = st.ritual;
  st.ritual = null;
  const caster = ritual ? ctx.s.units[ritual.caster] : undefined;
  const target = ritual ? ctx.s.units[ritual.target] : undefined;
  if (!caster || !target || !id) return;
  applyRitual(ctx, caster, target, [id as Ritual]);
}

/** The Croneseer (Scourge of Ghyran): D3 ritual points at the start of each enemy hero phase (I199). */
registerAbility({ id: CRONESEER_SOG_ID, name: 'The Croneseer', kind: 'activated', bsdata: true });

function croneseerPoints(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'hero' || ctx.s.active === player) return;
  for (const u of unitsOf(ctx.s, player)) {
    if (!hasOwn(ctx.scenario, u, CRONESEER_SOG_ID)) continue;
    const n = rollD3(ctx, player, `The Croneseer (${u.name})`);
    u.ritualPoints = (u.ritualPoints ?? 0) + n;
    ctx.events.push({
      t: 'note',
      text: `The Croneseer: ${u.name} gains ${n} ritual point(s) (${u.ritualPoints}).`,
    });
  }
}

// ─── DK15: the Legends units ────────────────────────────────────────────────────

export const ACROBATIC_BLOODSHED_ID = '0b4a-e3e9-278a-f17c';
export const ACROBATIC_STRIKE_LAST_ID = `${ACROBATIC_BLOODSHED_ID}:strikeLast`;
export const VIAL_OF_SECRETS_ID = 'f378-e436-3f43-6557';
export const RITUALS_OF_PROPHECY_ID = '932c-d8b9-92a1-6e79';
export const MORGWAETH_ID = '8426-7a64-2ab4-dd45';
export const MORGWAETH_WITCHBREW_ID = '8c8e-6da2-618c-3421';
export const MASK_OF_MIRRORS_ID = '681f-98d5-f154-1943';
export const SHADEBORN_LEAP_ID = 'c888-c4dc-7003-80f2';

/**
 * Acrobatic Bloodshed (Gryselle's Arenai), any combat phase: an enemy unit in combat with it.
 * While in combat with it, the unit's combat attacks must target it; a critical hit on it gives
 * it Strike-last for the rest of the turn (I200).
 */
function acrobaticOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!hasOwn(scenario, unit, ACROBATIC_BLOODSHED_ID)) return [];
  if (usedThisTurn(unit, ACROBATIC_BLOODSHED_ID)) return [];
  const targets = enemiesInCombat(scenario, state, unit).map((e) => e.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: ACROBATIC_BLOODSHED_ID,
      name: 'Acrobatic Bloodshed (attacks must target it; crits give it Strike-last)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useAcrobatic(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? acrobaticOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option) illegal('Acrobatic Bloodshed cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick an enemy unit in combat with this unit.');
  }
  markUsed(ctx, unit, ACROBATIC_BLOODSHED_ID, false);
  addEffect(ctx.s, {
    id: ACROBATIC_BLOODSHED_ID,
    name: 'Acrobatic Bloodshed',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
    data: { enemy: targetId },
  });
  ctx.events.push({
    t: 'note',
    text: `Acrobatic Bloodshed: ${unit.name}'s combat attacks must target ${ctx.s.units[targetId]!.name}.`,
  });
}

registerAbility({
  id: ACROBATIC_BLOODSHED_ID,
  name: 'Acrobatic Bloodshed',
  kind: 'activated',
  bsdata: true,
  effectForcedFightTarget: (eff, attacker) =>
    eff.targetUnit === attacker.id ? (eff.data?.['enemy'] as string | undefined) : undefined,
  effectOnCritHits: (ctx, eff, attacker, target, mode) => {
    if (mode !== 'fight' || eff.targetUnit !== attacker.id) return;
    if (eff.data?.['enemy'] !== target.id || ctx.s.phase !== 'combat') return;
    const has = (ctx.s.effects ?? []).some(
      (e) => e.id === ACROBATIC_STRIKE_LAST_ID && e.targetUnit === target.id,
    );
    if (has) return;
    addEffect(ctx.s, {
      id: ACROBATIC_STRIKE_LAST_ID,
      name: 'Acrobatic Bloodshed (Strike-last)',
      sourceUnit: attacker.id,
      targetUnit: target.id,
      owner: attacker.owner,
      expires: 'turn',
    });
    ctx.events.push({
      t: 'note',
      text: `Acrobatic Bloodshed: a critical hit gives ${target.name} Strike-last this turn.`,
    });
  },
});

registerAbility({
  id: ACROBATIC_STRIKE_LAST_ID,
  name: 'Acrobatic Bloodshed (Strike-last)',
  kind: 'activated',
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});

/** Vial of Secrets (Maleneth Witchblade): an unmodified hit roll of 1-4 against it fails. */
registerAbility({
  id: VIAL_OF_SECRETS_ID,
  name: 'Vial of Secrets',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ unmodifiedHitsFailUpTo: 4 }),
});

/**
 * Rituals of Prophecy (Knives of the Crone), your hero phase: roll 6 dice. Each 1 is +1 Attacks
 * for its melee weapons, each 3 is +1" Move, and any 6 is +1 to its save rolls, all until the
 * start of your next turn (I201).
 */
function ritualsOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownHeroPhase(state, unit, decision)) return [];
  if (!hasOwn(scenario, unit, RITUALS_OF_PROPHECY_ID)) return [];
  if (usedThisTurn(unit, RITUALS_OF_PROPHECY_ID)) return [];
  return [
    {
      t: 'ability',
      abilityId: RITUALS_OF_PROPHECY_ID,
      name: 'Rituals of Prophecy (roll 6 dice)',
      kind: 'activated',
      targets: [],
    },
  ];
}

function useRituals(ctx: Ctx, unitId: string): void {
  const unit = ctx.s.units[unitId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  if (!unit || ritualsOption(ctx.scenario, ctx.s, unit, decision).length === 0) {
    illegal('Rituals of Prophecy cannot be used now.');
  }
  markUsed(ctx, unit, RITUALS_OF_PROPHECY_ID, false);
  const dice = d6s(ctx, 6);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Rituals of Prophecy', dice });
  const attacks = dice.filter((d) => d === 1).length;
  const move = dice.filter((d) => d === 3).length;
  const save = dice.includes(6) ? 1 : 0;
  if (attacks + move + save === 0) {
    ctx.events.push({ t: 'note', text: 'Rituals of Prophecy: no 1s, 3s or 6s.' });
    return;
  }
  addEffect(ctx.s, {
    id: RITUALS_OF_PROPHECY_ID,
    name: 'Rituals of Prophecy',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
    data: { attacks, move, save },
  });
  const parts = [
    attacks > 0 ? `+${attacks} Attacks for melee weapons` : '',
    move > 0 ? `+${move}" Move` : '',
    save > 0 ? '+1 to save rolls' : '',
  ].filter(Boolean);
  ctx.events.push({
    t: 'note',
    text: `Rituals of Prophecy: ${parts.join(', ')} for ${unit.name} until your next turn.`,
  });
}

const ritualNum = (eff: { data?: Record<string, unknown> }, key: string): number => {
  const v = eff.data?.[key];
  return typeof v === 'number' ? v : 0;
};

registerAbility({
  id: RITUALS_OF_PROPHECY_ID,
  name: 'Rituals of Prophecy',
  kind: 'activated',
  bsdata: true,
  effectWeaponFor: (eff, unit, weapon) => {
    const n = ritualNum(eff, 'attacks');
    return eff.targetUnit === unit.id && weapon.kind === 'melee' && n > 0
      ? { ...weapon, attacks: { ...weapon.attacks, plus: weapon.attacks.plus + n } }
      : weapon;
  },
  effectGrants: (eff) => {
    const n = ritualNum(eff, 'move');
    return n > 0 ? { moveBonus: n } : {};
  },
  effectModifiers: (eff, sit) =>
    sit.target.id === eff.targetUnit && ritualNum(eff, 'save') > 0
      ? [{ stat: 'save', value: 1, source: 'Rituals of Prophecy' }]
      : [],
});

/** True while the unit's Morgwaeth the Bloodied (its champion) is on the battlefield. */
function morgwaethAlive(scenario: Scenario, unit: UnitState): boolean {
  if (unit.status !== 'battlefield') return false;
  return profileOf(scenario, unit).models.some((m, i) => m.champion && unit.models[i]?.alive);
}

/** Morgwaeth the Bloodied: while she is on the battlefield, the unit has Priest (1) (I202). */
registerAbility({
  id: MORGWAETH_ID,
  name: 'Morgwaeth the Bloodied',
  kind: 'passive',
  bsdata: true,
  priestLevel: (unit, scenario) => (morgwaethAlive(scenario, unit) ? 1 : 0),
  passiveGrants: (unit, scenario) =>
    morgwaethAlive(scenario, unit) ? { keywords: ['PRIEST'] } : {},
});

/** Witchbrew (Morgwaeth's Blade-coven): friendly Daughters of Khaine units wholly within 12". */
function bladeBrewTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      !u.isManifestation &&
      hasKeyword(scenario, u, DOK) &&
      (u.id === unit.id || unitWhollyWithin(scenario, unit, u, WARSCROLL_RANGE)),
  );
}

function bladeBrewReady(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return (
    state.phase === 'hero' &&
    unit.status === 'battlefield' &&
    hasOwn(scenario, unit, MORGWAETH_WITCHBREW_ID) &&
    !armyUsedThisTurn(state, unit.owner, MORGWAETH_WITCHBREW_ID)
  );
}

/** In your own hero phase it is a main-decision option; in the enemy's it is asked at its start (I203). */
function bladeBrewOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownHeroPhase(state, unit, decision) || !bladeBrewReady(scenario, state, unit)) return [];
  const targets = bladeBrewTargets(scenario, state, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: MORGWAETH_WITCHBREW_ID,
      name: 'Witchbrew (3+: Ward 5+ this turn)',
      kind: 'activated',
      targets,
    },
  ];
}

function useBladeBrew(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
  const option = unit ? bladeBrewOption(ctx.scenario, ctx.s, unit, decision)[0] : undefined;
  if (!unit || option?.t !== 'ability') illegal('Witchbrew cannot be used now.');
  if (!targetId || !option.targets.includes(targetId)) {
    illegal('Pick a friendly Daughters of Khaine unit wholly within 12".');
  }
  brew(ctx, unit, ctx.s.units[targetId]!);
}

function brew(ctx: Ctx, unit: UnitState, target: UnitState): void {
  markUsed(ctx, unit, MORGWAETH_WITCHBREW_ID, true);
  const roll = rollD6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Witchbrew', dice: [roll] });
  if (roll < 3) {
    ctx.events.push({ t: 'note', text: `Witchbrew: ${roll}, no effect.` });
    return;
  }
  addEffect(ctx.s, {
    id: MORGWAETH_WITCHBREW_ID,
    name: 'Witchbrew (Ward 5+)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({ t: 'note', text: `Witchbrew: ${target.name} has Ward (5+) this turn.` });
}

/** At the start of the enemy hero phase, the owner may use Witchbrew there. */
function offerBladeBrew(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.phase !== 'hero' || ctx.s.active === player) return;
  const unit = unitsOf(ctx.s, player).find((u) => bladeBrewReady(ctx.scenario, ctx.s, u));
  if (!unit) return;
  const targets = bladeBrewTargets(ctx.scenario, ctx.s, unit);
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'bladeBrew',
    title: 'Witchbrew',
    prompt: `Use ${unit.name}'s Witchbrew (3+: Ward 5+ this turn)?`,
    options: [
      ...targets.map((t) => ({ id: `${unit.id}>${t.id}`, label: t.name })),
      { id: 'none', label: 'Do not use it' },
    ],
    min: 1,
    max: 1,
    defaults: [`${unit.id}>${unit.id}`],
  });
}

function answerBladeBrew(ctx: Ctx, id: string | undefined): void {
  if (!id || id === 'none') return;
  const [unitId, targetId] = id.split('>');
  const unit = unitId ? ctx.s.units[unitId] : undefined;
  const target = targetId ? ctx.s.units[targetId] : undefined;
  if (!unit || !target || !bladeBrewReady(ctx.scenario, ctx.s, unit)) return;
  if (!bladeBrewTargets(ctx.scenario, ctx.s, unit).some((u) => u.id === target.id)) {
    illegal('Pick a friendly Daughters of Khaine unit wholly within 12".');
  }
  brew(ctx, unit, target);
}

registerAbility({
  id: MORGWAETH_WITCHBREW_ID,
  name: 'Witchbrew',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ ward: 5 }),
});

/** Mask of Shadowed Mirrors (The Shadeborn), any combat phase: 3+, the target cannot use commands. */
function maskOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || unit.status !== 'battlefield') return [];
  if (!hasOwn(scenario, unit, MASK_OF_MIRRORS_ID)) return [];
  if (usedThisTurn(unit, MASK_OF_MIRRORS_ID)) return [];
  const targets = enemiesInCombat(scenario, state, unit).map((e) => e.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: MASK_OF_MIRRORS_ID,
      name: 'Mask of Shadowed Mirrors (3+: no commands this turn)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useMask(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? maskOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option) illegal('Mask of Shadowed Mirrors cannot be used now.');
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick an enemy unit in combat with this unit.');
  }
  markUsed(ctx, unit, MASK_OF_MIRRORS_ID, false);
  const target = ctx.s.units[targetId]!;
  const roll = rollD6(ctx);
  ctx.events.push({
    t: 'roll',
    player: unit.owner,
    label: 'Mask of Shadowed Mirrors',
    dice: [roll],
  });
  if (roll < 3) {
    ctx.events.push({ t: 'note', text: `Mask of Shadowed Mirrors: ${roll}, no effect.` });
    return;
  }
  addEffect(ctx.s, {
    id: MASK_OF_MIRRORS_ID,
    name: 'Mask of Shadowed Mirrors',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Mask of Shadowed Mirrors: ${target.name} cannot use commands this turn.`,
  });
}

registerAbility({
  id: MASK_OF_MIRRORS_ID,
  name: 'Mask of Shadowed Mirrors',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({ cannotUseCommands: true }),
});

/** Shadow Leap (The Shadeborn): as the Shadowstalkers', but not once per turn for the army (I204). */
registerAbility({ id: SHADEBORN_LEAP_ID, name: 'Shadow Leap', kind: 'activated', bsdata: true });

// ─── DK15b: Maleneth Witchblade in hiding ───────────────────────────────────────

export const STRIKE_FROM_SHADOWS_ID = '5e7f-2e70-8933-5403';
export const STRIKE_FROM_SHADOWS_FIRST_ID = `${STRIKE_FROM_SHADOWS_ID}:strikeFirst`;
const SHADOWS_MIN_MODELS = 5;

/** The units of `player` in reserve in hiding (Hidden Agent) that can use Strike from the Shadows. */
function hiddenUnits(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        u.status === 'reserve' &&
        u.inAmbush === true &&
        hasOwn(scenario, u, STRIKE_FROM_SHADOWS_ID),
    );
}

/** Friendly Infantry units on the battlefield with 5 or more models. */
function shadowsTargets(state: GameState, scenario: Scenario, unit: UnitState): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (u) =>
      hasKeyword(scenario, u, 'INFANTRY') &&
      u.models.filter((m) => m.alive).length >= SHADOWS_MIN_MODELS,
  );
}

/**
 * Strike from the Shadows (Maleneth Witchblade), any combat phase, while in hiding: a friendly
 * Infantry unit with 5 or more models. On 3+ (or at once after a failed roll), Maleneth is set up
 * wholly within 6" of it and in combat, with Strike-first for the rest of the turn (I206).
 */
function shadowsOption(scenario: Scenario, state: GameState, unit: UnitState): ReactionOption[] {
  if (state.phase !== 'combat' || usedThisTurn(unit, STRIKE_FROM_SHADOWS_ID)) return [];
  const targets = shadowsTargets(state, scenario, unit).map((u) => u.id);
  if (targets.length === 0) return [];
  return [
    {
      ability: 'pack',
      abilityId: STRIKE_FROM_SHADOWS_ID,
      name: 'Strike from the Shadows (3+: set up in combat near the target)',
      unit: unit.id,
      cost: 0,
      targets,
    },
  ];
}

function useShadows(ctx: Ctx, unitId: string, targetId: string | undefined): void {
  const unit = ctx.s.units[unitId];
  const option = unit ? shadowsOption(ctx.scenario, ctx.s, unit)[0] : undefined;
  if (!unit || !option || !hiddenUnits(ctx.scenario, ctx.s, unit.owner).includes(unit)) {
    illegal('Strike from the Shadows cannot be used now.');
  }
  if (!targetId || !(option.targets ?? []).includes(targetId)) {
    illegal('Pick a friendly Infantry unit with 5 or more models.');
  }
  markUsed(ctx, unit, STRIKE_FROM_SHADOWS_ID, false);
  const st = dok(ctx.s, unit.owner);
  const auto = st?.shadowsAuto?.includes(unit.id) ?? false;
  if (!auto) {
    const roll = rollD6(ctx);
    ctx.events.push({
      t: 'roll',
      player: unit.owner,
      label: 'Strike from the Shadows',
      dice: [roll],
    });
    if (roll < 3) {
      if (st) st.shadowsAuto = [...(st.shadowsAuto ?? []), unit.id];
      ctx.events.push({
        t: 'note',
        text: `Strike from the Shadows: ${roll}, ${unit.name} stays in hiding; the next roll passes.`,
      });
      return;
    }
  } else if (st) {
    st.shadowsAuto = (st.shadowsAuto ?? []).filter((id) => id !== unit.id);
    ctx.events.push({ t: 'note', text: 'Strike from the Shadows: the roll passes automatically.' });
  }
  addEffect(ctx.s, {
    id: STRIKE_FROM_SHADOWS_FIRST_ID,
    name: 'Strike from the Shadows (Strike-first)',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: 0,
    relocate: { kind: 'shadows', target: targetId },
  });
}

registerAbility({
  id: STRIKE_FROM_SHADOWS_ID,
  name: 'Strike from the Shadows',
  kind: 'activated',
  bsdata: true,
});

registerAbility({
  id: STRIKE_FROM_SHADOWS_FIRST_ID,
  name: 'Strike from the Shadows (Strike-first)',
  kind: 'activated',
  effectGrants: () => ({ keywords: ['STRIKE-FIRST'] }),
});

/** Hidden Agent is wired in the core like Hidden Hunters (src/engine/reserve.ts). */
registerAbility({ id: HIDDEN_AGENT_ID, name: 'Hidden Agent', kind: 'activated', bsdata: true });

/** The NPC's spot for Strike from the Shadows: next to the enemy nearest the target. */
export function shadowsPlacement(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  anchorId: string | undefined,
): Placement | null {
  const anchor = anchorId ? state.units[anchorId] : undefined;
  if (!anchor || anchor.status !== 'battlefield') return null;
  const c = unitCentre(anchor);
  const enemies = unitsOf(state, opponent(unit.owner)).sort(
    (a, b) => unitDistance(engine.scenario, anchor, a) - unitDistance(engine.scenario, anchor, b),
  );
  for (const e of enemies.slice(0, 3)) {
    const ec = unitCentre(e);
    for (let t = 0.2; t <= 1; t += 0.2) {
      for (const off of [0, 1.5, -1.5, 3, -3]) {
        const dx = ec.x - c.x;
        const dy = ec.y - c.y;
        const len = Math.hypot(dx, dy) || 1;
        const centre = { x: c.x + dx * t - (dy / len) * off, y: c.y + dy * t + (dx / len) * off };
        const facing = (Math.atan2(dy, dx) * 180) / Math.PI;
        const p = formPlacement(engine.scenario, unit, centre, facing);
        if (engine.checkPlacement(state, p).length === 0) return p;
      }
    }
  }
  return null;
}
