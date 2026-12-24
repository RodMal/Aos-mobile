import { UNIVERSAL, factionOf } from '../data/catalog.js';
import { INTO_THE_FIRE, type Battlefield } from '../data/battlefield.js';
import { resolveArmy, type ArmyList } from '../data/lists.js';
import type { Side } from '../data/map-schema.js';
import { buildProfile, NEXUS_PIECES, type UnitProfile } from '../data/profile.js';
import { WYLDWOOD_PIECES } from '../data/wyldwood.js';
import { hasTwoPieces, joinedPiecesId, MULTIPLE_PARTS } from './abilities/manifestations.js';
import { getAbility } from './abilities/effects.js';
import { addedModelProfiles } from './addedModels.js';
import type { Scenario } from './types.js';

/** Manifestations a faction's units set up outside its manifestation lore (the Avatar of Khaine). */
const UNIT_SUMMONS: Partial<Record<string, readonly string[]>> = {
  'daughters-of-khaine': ['b4e1-75b3-227b-1a8d'],
  // The Abyssal Tendrils, set up by the Incarnate of the Deep.
  'idoneth-deepkin': ['dab7-b1f5-b4ae-ecba'],
};

export interface ScenarioOptions {
  battlefield?: Battlefield;
  /** Which player is the attacker (takes the battlefield's attacker side). Default 0. */
  attacker?: 0 | 1;
  rounds?: number;
}

const HANDS_OF_THE_EVERQUEEN_ID = '95a7-7f72-7aee-d38c';

/** The profile a battlefield terrain feature has while a spell is measured from it. */
export const terrainFocusProfileId = (featureId: string): string => `terrain:${featureId}`;

/** `like`'s profile with nothing but the outline of terrain feature `t` as its base. */
const terrainFocusProfile = (
  like: UnitProfile,
  t: Battlefield['terrain'][number],
): UnitProfile => ({
  ...like,
  id: terrainFocusProfileId(t.id),
  warscrollId: terrainFocusProfileId(t.id),
  name: t.name,
  keywords: [],
  weapons: [],
  abilities: [],
  wizard: 0,
  priest: 0,
  ward: null,
  points: 0,
  isHero: false,
  models: [
    {
      ...like.models[0]!,
      base: {
        kind: 'outline',
        points: t.polygon.map(([x, y]) => [x - t.centre[0], y - t.centre[1]] as const),
      },
    },
  ],
});

/** Builds the static description of a game from two army lists. */
export function createScenario(
  lists: [ArmyList, ArmyList],
  options: ScenarioOptions = {},
): Scenario {
  const battlefield = options.battlefield ?? INTO_THE_FIRE;
  const armies: Scenario['armies'] = [resolveArmy(lists[0]), resolveArmy(lists[1])];
  const profiles: Record<string, UnitProfile> = {};
  for (const army of armies) {
    for (const unit of army.units) {
      // Innate Resonance: an enhancement that changes the profile gives the unit one of its own.
      for (const e of unit.enhancements) {
        const enhance = getAbility(e.ability.id)?.enhancesProfile;
        if (enhance) unit.profile = { ...enhance(unit.profile), id: `${unit.profile.id}:enhanced` };
      }
    }
    for (const unit of army.units) {
      profiles[unit.profile.id] = unit.profile;
      for (const p of addedModelProfiles(unit.profile)) profiles[p.id] = p;
    }
    if (army.factionTerrain) {
      const ft = army.factionTerrain;
      profiles[ft.id] = ft;
      // Further Awakened Wyldwood pieces use the other two traced outlines (src/data/wyldwood.ts),
      // and further Nexuses of Grief the other two pieces of their kit.
      const pieces = { 'Awakened Wyldwood': WYLDWOOD_PIECES, 'Nexus of Grief': NEXUS_PIECES }[
        ft.name
      ];
      // A Gloomtide Shipwreck whose two pieces are 1 terrain feature: both models, twice the Health.
      if (hasTwoPieces(ft)) {
        const id = joinedPiecesId(ft.id);
        profiles[id] = {
          ...ft,
          id,
          health: ft.health * 2,
          models: [ft.models[0]!, ft.models[0]!],
        };
      }
      if (pieces) {
        for (const piece of [2, 3]) {
          profiles[`${ft.id}:piece${piece}`] = {
            ...ft,
            id: `${ft.id}:piece${piece}`,
            models: [
              {
                ...ft.models[0]!,
                base: pieces[piece - 1]!,
              },
            ],
          };
        }
      }
    }
  }
  // A faction's own manifestations: those summoned through its lore (Manifestations of Khaine),
  // and those its units set up themselves (the Avatar of Khaine, set up by a Bloodwrack Shrine
  // or a hero with Murder Manifested).
  for (const army of armies) {
    const summoned = new Set((army.manifestationLore?.summons ?? []).map((m) => m.warscrollId));
    for (const id of UNIT_SUMMONS[army.faction] ?? []) summoned.add(id);
    if (summoned.size === 0) continue;
    for (const ws of factionOf(army.faction).warscrolls) {
      if (ws.isManifestation && summoned.has(ws.id) && !profiles[ws.id]) {
        const profile = buildProfile(ws);
        // Multiple Parts (Hexgorger Skulls): one model for each of the parts.
        const parts = ws.abilities.map((a) => MULTIPLE_PARTS[a.id]).find((p) => p !== undefined);
        if (parts && profile.models[0]) {
          profile.models = Array.from({ length: parts.parts }, () => profile.models[0]!);
        }
        profiles[ws.id] = profile;
      }
    }
  }
  for (const ws of UNIVERSAL.warscrolls) {
    if (ws.isManifestation && !profiles[ws.id]) {
      const profile = buildProfile(ws);
      // Multiple Parts: one model for each of the parts.
      const parts = ws.abilities.map((a) => MULTIPLE_PARTS[a.id]).find((p) => p !== undefined);
      if (parts && profile.models[0]) {
        profile.models = Array.from({ length: parts.parts }, () => profile.models[0]!);
      }
      profiles[ws.id] = profile;
    }
  }
  // Hands Of The Everqueen: a spell measured from a terrain feature, standing in as a unit.
  for (const army of armies) {
    const lady = army.units.find((u) =>
      u.profile.abilities.some((a) => a.id === HANDS_OF_THE_EVERQUEEN_ID),
    );
    if (!lady) continue;
    for (const t of battlefield.terrain) {
      profiles[terrainFocusProfileId(t.id)] = terrainFocusProfile(lady.profile, t);
    }
  }
  const attackerSide = battlefield.attackerSide;
  const defenderSide: Side = attackerSide === 'A' ? 'B' : 'A';
  const attacker = options.attacker ?? 0;
  return {
    battlefield,
    armies,
    sides: attacker === 0 ? [attackerSide, defenderSide] : [defenderSide, attackerSide],
    profiles,
    rounds: options.rounds ?? 5,
  };
}
