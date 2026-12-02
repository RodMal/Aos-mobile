import avalancheOfAshMap from '../../data/maps/avalanche-of-ash.json';
import bloodstainedCoastsMap from '../../data/maps/bloodstained-coasts.json';
import cavernsOfSlaughterMap from '../../data/maps/caverns-of-slaughter.json';
import curseOfTheGnawMap from '../../data/maps/curse-of-the-gnaw.json';
import escapeFromTheCoastMap from '../../data/maps/escape-from-the-coast.json';
import hiddenUnderAshCloudsMap from '../../data/maps/hidden-under-ash-clouds.json';
import intoTheFireMap from '../../data/maps/into-the-fire.json';
import powerOfTheRealmsMap from '../../data/maps/power-of-the-realms.json';
import seizeTheEmbersMap from '../../data/maps/seize-the-embers.json';
import treacherousGroundMap from '../../data/maps/treacherous-ground.json';
import warpedRuinsMap from '../../data/maps/warped-ruins.json';
import whatsYoursIsOursMap from '../../data/maps/whats-yours-is-ours.json';
import avalancheOfAshTerrain from '../../data/terrain/avalanche-of-ash.json';
import bloodstainedCoastsTerrain from '../../data/terrain/bloodstained-coasts.json';
import cavernsOfSlaughterTerrain from '../../data/terrain/caverns-of-slaughter.json';
import curseOfTheGnawTerrain from '../../data/terrain/curse-of-the-gnaw.json';
import escapeFromTheCoastTerrain from '../../data/terrain/escape-from-the-coast.json';
import hiddenUnderAshCloudsTerrain from '../../data/terrain/hidden-under-ash-clouds.json';
import intoTheFireTerrain from '../../data/terrain/into-the-fire.json';
import powerOfTheRealmsTerrain from '../../data/terrain/power-of-the-realms.json';
import seizeTheEmbersTerrain from '../../data/terrain/seize-the-embers.json';
import treacherousGroundTerrain from '../../data/terrain/treacherous-ground.json';
import warpedRuinsTerrain from '../../data/terrain/warped-ruins.json';
import whatsYoursIsOursTerrain from '../../data/terrain/whats-yours-is-ours.json';
import {
  polygonDistance,
  shapeToPolygon,
  type Polygon,
  type ReadonlyPoint,
} from '../geom/polygon.js';
import { BattleMapSchema, objectiveRadius, territoriesFor, type Side } from './map-schema.js';

export type TerrainKind = 'ruin' | 'spire' | 'outcrop';

/** Universal terrain abilities a feature has. */
export type TerrainTrait = 'cover' | 'obscuring' | 'unstable' | 'placeOfPower';

export interface TerrainFeature {
  id: string;
  name: string;
  kind: TerrainKind;
  /** Footprint in inches, clockwise on screen. */
  polygon: Polygon;
  centre: ReadonlyPoint;
  traits: TerrainTrait[];
}

export interface ObjectiveSpec {
  id: string;
  /** Realm objective type, e.g. "golden-lions". */
  kind: string;
  x: number;
  y: number;
  /** Control range from the centre in inches (3" plus the 40mm marker's radius). */
  radius: number;
}

/**
 * A battleplan's table: board, territories, objectives and terrain. Coordinates are inches
 * with the origin at the top-left corner, x to the right (0..60) and y down (0..44).
 */
export interface Battlefield {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Territory polygons per map side. The attacker takes `attackerSide`. */
  territories: Record<Side, Polygon[]>;
  attackerSide: Side;
  /** Units deploy wholly within their territory and at least this far from enemy territory. */
  deployGapFromEnemyTerritory: number;
  objectives: ObjectiveSpec[];
  terrain: TerrainFeature[];
  /**
   * Terrain kinds models may stand on, for tests that try the other ruling. Leave it out to
   * use `LOW_TERRAIN_KINDS`.
   */
  lowTerrainKinds?: readonly TerrainKind[];
}

/** All 12 GHB 2026-27 battleplan ids, in book order. */
export const BATTLEPLAN_IDS = [
  'into-the-fire',
  'bloodstained-coasts',
  'avalanche-of-ash',
  'caverns-of-slaughter',
  'whats-yours-is-ours',
  'hidden-under-ash-clouds',
  'warped-ruins',
  'curse-of-the-gnaw',
  'seize-the-embers',
  'treacherous-ground',
  'escape-from-the-coast',
  'power-of-the-realms',
] as const;

export type BattleplanId = (typeof BATTLEPLAN_IDS)[number];

export const DEFAULT_BATTLEPLAN_ID: BattleplanId = 'into-the-fire';

export interface BattleplanInfo {
  id: BattleplanId;
  name: string;
  /** True only when both an authored terrain layout and rules implementation exist. */
  implemented: boolean;
}

/**
 * THE switch for standing on terrain. Terrain kinds no more than 1" high, which models may
 * be set up on and may end any move on (owner's standing ruling: models may stand on terrain
 * 1" high or less; ruins and outcrops are assumed that low, awaiting the owner's answer).
 * Every other kind (the spires, which are the Places of Power) blocks models entirely: no
 * part of a base may end a move, a charge, a pile-in, a summon or a set-up on it.
 * If the owner rules that ruins and outcrops block too, change this line to `[]`.
 */
export const LOW_TERRAIN_KINDS: readonly TerrainKind[] = ['ruin', 'outcrop'];

/**
 * Heights in inches. Core 15.2: terrain 1" high or less is ignored; a model climbing taller
 * terrain counts the vertical distance up and down toward its move unless it has FLY. Ruins and
 * outcrops are 1" or less (owner, 2026-11-22). The spire height is an assumption (I57).
 */
export const TERRAIN_HEIGHT: Record<TerrainKind, number> = { ruin: 1, outcrop: 1, spire: 4 };

/** Terrain no taller than this is moved over as if it were not there (Core 15.2). */
export const CLIMB_FREE_HEIGHT = 1;

/** The height a model climbs to cross this feature, or 0 when it is 1" or less. */
export function climbHeight(feature: TerrainFeature): number {
  const h = TERRAIN_HEIGHT[feature.kind];
  return h > CLIMB_FREE_HEIGHT ? h : 0;
}

/** True when models may stand on this feature (it is 1" high or less). */
export function allowsSetUpOn(
  feature: TerrainFeature,
  lowKinds: readonly TerrainKind[] = LOW_TERRAIN_KINDS,
): boolean {
  return lowKinds.includes(feature.kind);
}

/** True when models may stand on this feature of this battlefield. */
export function canStandOn(battlefield: Battlefield, feature: TerrainFeature): boolean {
  return allowsSetUpOn(feature, battlefield.lowTerrainKinds ?? LOW_TERRAIN_KINDS);
}

const TRAITS: Record<TerrainKind, TerrainTrait[]> = {
  ruin: ['cover', 'unstable'],
  spire: ['obscuring', 'placeOfPower'],
  outcrop: ['cover', 'obscuring'],
};

interface TerrainJson {
  id: string;
  name: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}

export interface TerrainFile {
  battleplan: string;
  note?: string;
  features: TerrainJson[];
}

const MAPS_BY_ID: Record<BattleplanId, { name: string }> = {
  'into-the-fire': intoTheFireMap,
  'bloodstained-coasts': bloodstainedCoastsMap,
  'avalanche-of-ash': avalancheOfAshMap,
  'caverns-of-slaughter': cavernsOfSlaughterMap,
  'whats-yours-is-ours': whatsYoursIsOursMap,
  'hidden-under-ash-clouds': hiddenUnderAshCloudsMap,
  'warped-ruins': warpedRuinsMap,
  'curse-of-the-gnaw': curseOfTheGnawMap,
  'seize-the-embers': seizeTheEmbersMap,
  'treacherous-ground': treacherousGroundMap,
  'escape-from-the-coast': escapeFromTheCoastMap,
  'power-of-the-realms': powerOfTheRealmsMap,
};

const TERRAIN_BY_ID: Partial<Record<BattleplanId, TerrainFile>> = {
  'into-the-fire': intoTheFireTerrain,
  'bloodstained-coasts': bloodstainedCoastsTerrain,
  'avalanche-of-ash': avalancheOfAshTerrain,
  'caverns-of-slaughter': cavernsOfSlaughterTerrain,
  'whats-yours-is-ours': whatsYoursIsOursTerrain,
  'hidden-under-ash-clouds': hiddenUnderAshCloudsTerrain,
  'warped-ruins': warpedRuinsTerrain,
  'curse-of-the-gnaw': curseOfTheGnawTerrain,
  'seize-the-embers': seizeTheEmbersTerrain,
  'treacherous-ground': treacherousGroundTerrain,
  'escape-from-the-coast': escapeFromTheCoastTerrain,
  'power-of-the-realms': powerOfTheRealmsTerrain,
};

/** Battleplans whose rules are implemented (kept in lockstep with `src/rules/battleplans`). */
const RULES_IMPLEMENTED = new Set<BattleplanId>([
  'into-the-fire',
  'bloodstained-coasts',
  'avalanche-of-ash',
  'caverns-of-slaughter',
  'whats-yours-is-ours',
  'hidden-under-ash-clouds',
  'warped-ruins',
  'curse-of-the-gnaw',
  'seize-the-embers',
  'treacherous-ground',
  'escape-from-the-coast',
  'power-of-the-realms',
]);

export function isBattleplanId(id: string): id is BattleplanId {
  return Object.prototype.hasOwnProperty.call(MAPS_BY_ID, id);
}

export function hasTerrain(id: string): boolean {
  return isBattleplanId(id) && TERRAIN_BY_ID[id] !== undefined;
}

/** Every GHB 2026-27 battleplan with its name and whether it is playable (terrain + rules). */
export const BATTLEPLANS: readonly BattleplanInfo[] = BATTLEPLAN_IDS.map((id) => ({
  id,
  name: MAPS_BY_ID[id].name,
  implemented: TERRAIN_BY_ID[id] !== undefined && RULES_IMPLEMENTED.has(id),
}));

function rotatedRect(f: TerrainJson): Polygon {
  const t = (f.rot * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const corners: [number, number][] = [
    [-f.w / 2, -f.h / 2],
    [f.w / 2, -f.h / 2],
    [f.w / 2, f.h / 2],
    [-f.w / 2, f.h / 2],
  ];
  return corners.map(([lx, ly]) => [f.x + lx * c - ly * s, f.y + lx * s + ly * c] as const);
}

function buildTerrain(file: TerrainFile | undefined): TerrainFeature[] {
  if (!file) return [];
  return file.features.map((f) => {
    const kind = f.kind as TerrainKind;
    return {
      id: f.id,
      name: f.name,
      kind,
      polygon: rotatedRect(f),
      centre: [f.x, f.y] as const,
      traits: TRAITS[kind],
    };
  });
}

/**
 * Warped Ruins terrain set-up rule (GHB 2026-27 section 7): each non-Faction-Terrain feature
 * must be set up within 12" of at least one other non-Faction-Terrain feature. Returns the IDs
 * of features that violate the rule (empty when legal, or when no features are placed).
 */
export const WARPED_RUINS_TERRAIN_GAP = 12;

export function warpedRuinsTerrainViolations(terrain: readonly TerrainFeature[]): string[] {
  if (terrain.length === 0) return [];
  if (terrain.length === 1) return [terrain[0]!.id];
  const bad: string[] = [];
  for (const f of terrain) {
    const hasNeighbour = terrain.some(
      (o) => o.id !== f.id && polygonDistance(f.polygon, o.polygon) <= WARPED_RUINS_TERRAIN_GAP + 1e-6,
    );
    if (!hasNeighbour) bad.push(f.id);
  }
  return bad;
}

/**
 * Checks battleplan-specific terrain set-up rules on `terrain` for battleplan `id`, throwing
 * if a terrain feature breaks the battleplan's set-up constraints.
 */
export function checkBattleplanTerrainSetup(
  id: BattleplanId,
  terrain: readonly TerrainFeature[],
): void {
  if (id === 'warped-ruins' && terrain.length > 0) {
    const isolated = warpedRuinsTerrainViolations(terrain);
    if (isolated.length > 0) {
      throw new Error(
        `Warped Ruins terrain setup invalid: feature(s) ${isolated.join(', ')} not within ${WARPED_RUINS_TERRAIN_GAP}" of another terrain feature.`,
      );
    }
  }
}

/**
 * Builds a `Battlefield` for any of the 12 GHB 2026-27 battleplan ids from its ported map
 * plus an optional terrain layout (`data/terrain/<id>.json`). Pass `terrainId: null` to build
 * without terrain, or a specific id to pick a different terrain file.
 */
export function battlefieldFor(id: string, terrainId?: string | null): Battlefield {
  if (!isBattleplanId(id)) {
    throw new Error(`Unknown battleplan id: "${id}"`);
  }
  const map = BattleMapSchema.parse(MAPS_BY_ID[id]);
  const side = (s: Side): Polygon[] => territoriesFor(map, s).map((shape) => shapeToPolygon(shape));
  const terrainKey = terrainId === undefined ? id : terrainId;
  const terrainFile =
    terrainKey !== null && isBattleplanId(terrainKey) ? TERRAIN_BY_ID[terrainKey] : undefined;
  const terrain = buildTerrain(terrainFile);
  checkBattleplanTerrainSetup(id, terrain);
  return {
    id,
    name: map.name,
    width: map.board.width,
    height: map.board.height,
    territories: { A: side('A'), B: side('B') },
    attackerSide: map.deploymentRules?.attackerSide ?? 'B',
    deployGapFromEnemyTerritory: map.deploymentRules?.minDistanceFromEnemyTerritory ?? 9,
    objectives: map.objectives.map((o) => ({
      id: o.id,
      kind: o.kind ?? 'objective',
      x: o.x,
      y: o.y,
      radius: objectiveRadius(o),
    })),
    terrain,
  };
}

/** GHB 2026-27 battleplan "Into the Fire" with an authored terrain layout. */
export const INTO_THE_FIRE: Battlefield = battlefieldFor('into-the-fire');
