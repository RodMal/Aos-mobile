/**
 * Warscroll abilities of the universal manifestations other than their movement abilities (M4l):
 * Chronomantic Cogs (Mechanisms of Time), Quicksilver Swords (Dancing Blades), Purple Sun of
 * Shyish (Pull of the Nadir), Malevolent Maelstrom (Morbid Detonation, Necrotic Vortex) and
 * Soulsnare Shackles (Bound for the Great Oubliette, Multiple Parts). Printed text is in
 * `data/factions/universal.json`; readings in docs/RULES-DECISIONS.md S13 and I116 to I118.
 * The registered definitions are in `manifestation-defs.ts`; the behaviour that is more than a
 * modifier lives in `src/engine/manifestations.ts`.
 */
import {
  distancePointToSegment,
  footprintPolygon,
  pointInPolygon,
  segmentsIntersect,
} from '../../geom/index.js';
import {
  aliveIndices,
  footprintsWithin,
  modelFootprint,
  profileOf,
  unitFootprints,
  unitsWithin,
  opponent,
  unitsOf,
} from '../query.js';
import type { UnitProfile } from '../../data/profile.js';
import type { Footprint } from '../../geom/index.js';
import type { GameState, Scenario, UnitId, UnitState } from '../types.js';

export const MECHANISMS_OF_TIME_ID = 'ad92-932-6f56-1d97';
export const DANCING_BLADES_ID = '7b11-c623-fc14-4639';
export const PULL_OF_THE_NADIR_ID = 'c99-9240-9da1-d029';
export const MORBID_DETONATION_ID = 'b8a4-541-b62-cf62';
export const NECROTIC_VORTEX_ID = 'c711-ce6-1fb6-7abc';
export const BOUND_FOR_THE_GREAT_OUBLIETTE_ID = '6817-e507-443e-1ff4';
export const MULTIPLE_PARTS_ID = '9e13-160b-4a87-da4e';

/** Primal Energy and Krondspine Incarnate (DK16, I207 to I209). */
export const BURNING_UP_ID = 'c08-79dc-f4d5-dc9f';
export const RESTORED_VIGOUR_ID = '2899-7afa-38bc-a40e';
export const BOUNTEOUS_HEALING_ID = '5d6d-9bfb-60e3-db42';
export const RAVENING_HUNGER_ID = '9b8b-617a-3c69-2af9';
export const DEVOURER_OF_MAGICS_ID = '61af-1ae8-5d5e-d349';
export const ARCANE_PREDATOR_ID = '9456-22b9-7885-e464';
export const WILD_FORM_ID = '4f4-6041-9f7e-2585';
/** Wild Form on the Incarnate of the Deep (Idoneth Deepkin) too. */
export const WILD_FORM_IDS = [WILD_FORM_ID, 'cf59-e609-1520-5a5c'];
/** Bounteous Healing reaches friendly units within 3"; Ravening Hunger enemy units within 1". */
export const BOUNTEOUS_RANGE = 3;
export const RAVENING_RANGE = 1;

/** Mechanisms of Time: the two effects (`ActiveEffect.data.mode`). */
export type TimeFlow = 'increase' | 'decrease';
/** The `choice` of the `ability` action that uses Mechanisms of Time. */
export const TIME_FLOW_CHOICES: Record<TimeFlow, string> = {
  increase: 'Increase Time Flow',
  decrease: 'Decrease Time Flow',
};

/** Mechanisms of Time's reach: Wizards within 3" of it start the ability, 12" is the area. */
export const MECHANISMS_WIZARD_RANGE = 3;
export const MECHANISMS_AREA = 12;
/** Pull of the Nadir's reach. */
export const NADIR_RANGE = 3;
/** Morbid Detonation: the points it needs, and its blast. */
export const MAELSTROM_POINTS_MAX = 6;
export const DETONATION_RANGE = 9;
/** Necrotic Vortex counts casts and slain models within this range. */
export const VORTEX_RANGE = 12;
/** Bound for the Great Oubliette: a part's reach, and the number of parts. */
export const OUBLIETTE_RANGE = 3;
export const SOULSNARE_PARTS = 3;
/** Multiple Parts: each part must be set up within 3" of at least 1 other part. */
export const PARTS_RANGE = 3;

/** True when the unit's warscroll has ability `id`. */
export function hasManifestationAbility(scenario: Scenario, unit: UnitState, id: string): boolean {
  return (
    unit.isManifestation === true && profileOf(scenario, unit).abilities.some((a) => a.id === id)
  );
}

/** Rise from the Depths: faction terrain of two scenery pieces, set up as 1 feature or as 2. */
export const RISE_FROM_THE_DEPTHS_ID = '85e9-b38c-d016-840b';
export const hasTwoPieces = (profile: Pick<UnitProfile, 'abilities'>): boolean =>
  profile.abilities.some((a) => a.id === RISE_FROM_THE_DEPTHS_ID);
/** The profile of the two pieces of faction terrain `profileId` as 1 feature. */
export const joinedPiecesId = (profileId: string): string => `${profileId}:joined`;

/**
 * Multiple Parts, by the warscroll's own ability id: how many parts, and how close each part
 * must be to another (the Soulsnare Shackles, I118; the two-part manifestations, I210).
 */
export const MULTIPLE_PARTS: Readonly<Record<string, { parts: number; range: number }>> = {
  [MULTIPLE_PARTS_ID]: { parts: SOULSNARE_PARTS, range: PARTS_RANGE },
  'ba4a-41ff-85b6-17e7': { parts: 2, range: 9 }, // Umbral Spellportal
  '7f8e-f2c5-2638-f35d': { parts: 2, range: 9 }, // Geminids of Uhl-Gysh
  '676c-91fa-8432-ee8d': { parts: 2, range: 9 }, // Soulscream Bridge
  '86da-767f-a1d7-9b8a': { parts: 2, range: 9 }, // Shards of Valagharr
  '2885-e482-ada4-9ce2': { parts: 2, range: 8 }, // Hexgorger Skulls (Blades of Khorne)
  'e24e-51c6-ebf9-ede1': { parts: 2, range: 9 }, // Foot of Gork (Ironjawz and Kruleboyz)
  [RISE_FROM_THE_DEPTHS_ID]: { parts: 2, range: PARTS_RANGE }, // Gloomtide Shipwreck (I977)
};

/** The parts of a manifestation (or faction terrain) with Multiple Parts, else null. */
export function partsOf(
  scenario: Scenario,
  unit: UnitState,
): { parts: number; range: number } | null {
  const profile = profileOf(scenario, unit);
  if (unit.isManifestation !== true && !profile.isFactionTerrain) return null;
  for (const a of profile.abilities) {
    const parts = MULTIPLE_PARTS[a.id];
    if (parts) return parts;
  }
  return null;
}

/** True for a manifestation of several parts that stand and fall together. */
export const hasMultipleParts = (scenario: Scenario, unit: UnitState): boolean =>
  partsOf(scenario, unit) !== null;

// ─── Necrotic Vortex: maelstrom points ──────────────────────────────────────────

/** The battlefield manifestations that have Necrotic Vortex. */
function vortexes(scenario: Scenario, state: GameState): UnitState[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.isManifestation &&
        u.status === 'battlefield' &&
        hasManifestationAbility(scenario, u, NECROTIC_VORTEX_ID),
    );
}

/** One maelstrom point for `unit`, never more than 6 at once. */
export function addMaelstromPoint(unit: UnitState): void {
  unit.maelstrom = Math.min(MAELSTROM_POINTS_MAX, (unit.maelstrom ?? 0) + 1);
}

/** A unit successfully cast a spell: each Maelstrom within 12" of it gains a point. */
export function vortexCast(scenario: Scenario, state: GameState, caster: UnitState): void {
  for (const vortex of vortexes(scenario, state)) {
    if (vortex.id !== caster.id && unitsWithin(scenario, vortex, caster, VORTEX_RANGE)) {
      addMaelstromPoint(vortex);
    }
  }
}

/** Model `index` of `unit` is slain: each Maelstrom within 12" of it gains a point. */
export function vortexSlain(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  index: number,
): void {
  const found = vortexes(scenario, state).filter((v) => v.id !== unit.id);
  if (found.length === 0) return;
  const fp = modelFootprint(scenario, unit, index);
  for (const vortex of found) {
    if (footprintsWithin([fp], unitFootprints(scenario, vortex), VORTEX_RANGE)) {
      addMaelstromPoint(vortex);
    }
  }
}

// ─── Twilit Sorceries (DK16b) ───────────────────────────────────────────────────

export const TENDRILS_ID = '7752-7084-5da1-812b';
export const BLINDING_LIGHT_ID = 'fc0c-9252-758c-533c';
export const ARCANE_PASSAGE_ID = 'b327-e576-8829-814d';
/** Tendrils of Light and Shadow reach 3" from either part. */
export const TENDRILS_RANGE = 3;
/** Arcane Passage: a friendly Wizard within 3" of the Spellportal. */
export const PASSAGE_RANGE = 3;

const onBattlefieldWith = (scenario: Scenario, state: GameState, id: string): UnitState[] =>
  state.unitOrder
    .map((u) => state.units[u]!)
    .filter(
      (u) =>
        u.isManifestation === true &&
        u.status === 'battlefield' &&
        hasManifestationAbility(scenario, u, id),
    );

/** Tendrils of Light and Shadow: `unit` is within 3" of a part of an enemy Geminids (I211). */
export function inTendrils(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return onBattlefieldWith(scenario, state, TENDRILS_ID).some(
    (g) => g.owner !== unit.owner && unitsWithin(scenario, g, unit, TENDRILS_RANGE),
  );
}

/**
 * Blinding Light: a Prismatic Palisade cannot be targeted by shooting attacks, and neither can a
 * unit when every line from a model of `attacker` to a model of `target` (centre to centre)
 * passes across a Palisade, a wall about 7" by 1.5" (I212).
 */
export function blindingLightBlocks(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  target: UnitState,
): boolean {
  if (hasManifestationAbility(scenario, target, BLINDING_LIGHT_ID)) return true;
  const from = aliveIndices(attacker).map((i) => attacker.models[i]!);
  const to = aliveIndices(target).map((i) => target.models[i]!);
  return onBattlefieldWith(scenario, state, BLINDING_LIGHT_ID).some((p) => {
    if (p.id === attacker.id || p.id === target.id) return false;
    return aliveIndices(p).some((pi) => {
      const fp = modelFootprint(scenario, p, pi);
      return from.every((a) =>
        to.every((b) => segmentCrossesFootprint(fp, [a.x, a.y], [b.x, b.y])),
      );
    });
  });
}

/** True when the segment a-b touches or passes across the footprint `fp` (its outline or inside). */
export function segmentCrossesFootprint(
  fp: Footprint,
  a: readonly [number, number],
  b: readonly [number, number],
): boolean {
  if (fp.kind === 'circle') return distancePointToSegment([fp.cx, fp.cy], a, b) <= fp.r;
  const poly = footprintPolygon(fp);
  if (pointInPolygon(a, poly) || pointInPolygon(b, poly)) return true;
  return poly.some((q, i) => segmentsIntersect(a, b, q, poly[(i + 1) % poly.length]!));
}

/**
 * Arcane Passage: the Spellportal whose passage `wizard` holds this phase (from the effect that
 * the portal's ability put on it), while the portal is on the battlefield (I213).
 */
export function passagePortal(state: GameState, wizard: UnitState): UnitState | null {
  const effect = (state.effects ?? []).find(
    (e) => e.id === ARCANE_PASSAGE_ID && e.targetUnit === wizard.id,
  );
  const portal = effect ? state.units[effect.sourceUnit] : undefined;
  return portal && portal.status === 'battlefield' ? portal : null;
}

/** Uses up `wizard`'s Arcane Passage (its next non-Summon spell this phase). */
export function spendPassage(state: GameState, wizard: UnitState): void {
  state.effects = (state.effects ?? []).filter(
    (e) => !(e.id === ARCANE_PASSAGE_ID && e.targetUnit === wizard.id),
  );
}

// ─── Krondspine Incarnate: Arcane Predator (DK16b) ──────────────────────────────

export const ARCANE_PREDATOR_RANGE = 18;

/**
 * Arcane Predator: the enemy manifestations within 18" of a Krondspine about to roll a charge.
 * While there are any, the charge roll gets a third die and the charge must end within 1/2" of
 * one of them (used whenever it can be, I214); else null.
 */
export function arcanePredatorPrey(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitId[] | null {
  if (
    unit.status !== 'battlefield' ||
    !hasManifestationAbility(scenario, unit, ARCANE_PREDATOR_ID)
  ) {
    return null;
  }
  const prey = unitsOf(state, opponent(unit.owner))
    .filter((u) => u.isManifestation && unitsWithin(scenario, unit, u, ARCANE_PREDATOR_RANGE))
    .map((u) => u.id);
  return prey.length > 0 ? prey : null;
}

// ─── Forbidden Power (DK16c) ────────────────────────────────────────────────────

export const HARBINGER_ID = 'a59-1e45-94a8-3c90';
export const TRAVERSE_ID = '2e3f-3b03-af72-7a50';
export const TRANSLOCATION_ID = '425b-721a-d7a1-26d4';
export const SOUL_DRAIN_ID = '9d0c-ae55-1df5-ec0e';
export const DEATHLY_PASSAGE_ID = 'f4c4-3de7-898a-b7d8';
/** Ensnaring Soul-drain reaches 9" from either part of the Shards. */
export const SOUL_DRAIN_RANGE = 9;
/** Traverse the Tides of Death: the Wizard within 3" of Lauchon, set up again within 3" of it. */
export const TRAVERSE_RANGE = 3;
/** Phantasmal Translocation: wholly within 9" of the other part, more than 3" from enemies. */
export const TRANSLOCATION_RANGE = 9;
export const TRANSLOCATION_GAP = 3;
/** Deathly Passage: wholly within 6" of a part, set up more than 9" from enemies. */
export const DEATHLY_PASSAGE_RANGE = 6;
export const DEATHLY_PASSAGE_GAP = 9;

/**
 * Ensnaring Soul-drain: `unit` is within 9" of a part of an enemy Shards of Valagharr, so the
 * effects of Fly do not apply to its moves (I217).
 */
export function ensnared(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return onBattlefieldWith(scenario, state, SOUL_DRAIN_ID).some(
    (sh) => sh.owner !== unit.owner && unitsWithin(scenario, sh, unit, SOUL_DRAIN_RANGE),
  );
}

/** Ensnaring Soul-drain: a model of `owner` set up at `fp` would be within 9" of enemy Shards. */
export function soulDrainBarsSetUp(
  scenario: Scenario,
  state: GameState,
  owner: UnitState['owner'],
  fp: Footprint,
): boolean {
  return onBattlefieldWith(scenario, state, SOUL_DRAIN_ID).some(
    (sh) =>
      sh.owner !== owner && footprintsWithin([fp], unitFootprints(scenario, sh), SOUL_DRAIN_RANGE),
  );
}

/** Harbinger of Horror: `unit` cannot use commands for the rest of the turn (I215). */
export const harbingerStruck = (state: GameState, unit: UnitState): boolean =>
  (state.effects ?? []).some((e) => e.id === HARBINGER_ID && e.targetUnit === unit.id);
