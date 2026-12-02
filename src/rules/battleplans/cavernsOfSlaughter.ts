/**
 * GHB 2026-27 Caverns of Slaughter (Table 1, section 4):
 * - Twist: Hidden passage tokens are placed on non-Faction-Terrain terrain features.
 *   - Shifting Passages (underdog only, once per battle round at round start): pick 2
 *     non-Faction-Terrain terrain features; remove all hidden passage tokens from the
 *     battlefield, then give each of the 2 a token.
 *   - Navigate the Tunnels (both players, once per turn per army, in your movement phase):
 *     pick a friendly unit wholly within 6" of a terrain feature with a token; remove it and
 *     set it up again wholly within 6" of a different terrain feature with a token and more
 *     than 9" from all enemy units. After using it, the unit may make no further move that
 *     phase (owner, 2026-12-01; enforced via `unit.setUpThisTurn = true`).
 * - Scoring (end of own turn): 3 VP for 1+ objective; 3 VP for 2+; 4 VP if you control any
 *   pair of objectives of the same kind (owner, 2026-12-01).
 */
import type { ObjectiveSpec, TerrainFeature } from '../../data/battlefield.js';
import { illegal } from '../../engine/ctx.js';
import { whollyWithinFeature } from '../../engine/overgrowth.js';
import {
  DIST_EPS,
  formPlacement,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitCentre,
  unitFootprints,
  unitsOf,
} from '../../engine/query.js';
import type {
  Engine,
  GameState,
  Placement,
  PlayerId,
  PlayerState,
  Scenario,
  UnitState,
} from '../../engine/types.js';
import {
  activeObjectives,
  contestedObjective,
  controlledCount,
  isObjectiveRemoved,
} from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const SHIFTING_PASSAGES_KEY = 'shifting-passages';
export const NAVIGATE_THE_TUNNELS_ID = 'bp:navigate-the-tunnels';
export const TUNNEL_RANGE = 6;
export const TUNNEL_GAP = 9;

function snapshotPlayer(p: PlayerState): PlayerState {
  return JSON.parse(JSON.stringify(p)) as PlayerState;
}

/**
 * True when `player` controls at least one pair of active objectives of the same kind
 * (e.g. both Golden Lions or both Sun Seekers; owner ruling, 2026-12-01).
 */
export function controlsSameKindPair(
  state: GameState,
  player: PlayerId,
  scenario?: Scenario,
): boolean {
  const counts = new Map<string, number>();
  for (const o of state.objectives) {
    if (isObjectiveRemoved(state, o.id) || o.controller !== player) continue;
    const kind =
      scenario?.battlefield.objectives.find((spec) => spec.id === o.id)?.kind ??
      o.id.replace(/-\d+$/, '');
    const next = (counts.get(kind) ?? 0) + 1;
    if (next >= 2) return true;
    counts.set(kind, next);
  }
  return false;
}

/** Non-Faction-Terrain features currently bearing a hidden passage token. */
export function hiddenPassageFeatures(scenario: Scenario, state: GameState): TerrainFeature[] {
  const ids = state.hiddenPassageTerrain ?? [];
  if (ids.length === 0) return [];
  return scenario.battlefield.terrain.filter((t) => ids.includes(t.id));
}

/**
 * Token terrain feature IDs that `unit` could legally tunnel TO (each requires a *different*
 * token terrain feature that `unit` is currently wholly within 6" of).
 */
export function tunnelDestinations(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): string[] {
  const tokenFeatures = hiddenPassageFeatures(scenario, state);
  if (tokenFeatures.length < 2) return [];
  const fps = unitFootprints(scenario, unit);
  if (fps.length === 0) return [];
  const sources = tokenFeatures.filter((t) =>
    whollyWithinFeature(
      scenario,
      { id: t.id, name: t.name, polygon: t.polygon },
      fps,
      TUNNEL_RANGE,
    ),
  );
  if (sources.length === 0) return [];
  if (sources.length === 1) {
    return tokenFeatures.filter((t) => t.id !== sources[0]!.id).map((t) => t.id);
  }
  return tokenFeatures.map((t) => t.id);
}

/** True when `unit` may use Navigate the Tunnels right now. */
export function canUseNavigateTheTunnels(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): boolean {
  if (state.phase !== 'movement' || state.stack.length > 0) return false;
  if (state.active !== unit.owner) return false;
  if (
    unit.status !== 'battlefield' ||
    unit.isManifestation ||
    isFactionTerrainUnit(scenario, unit)
  ) {
    return false;
  }
  if (unit.setUpThisTurn) return false;
  if (state.players[unit.owner].usedOncePerTurn?.includes(NAVIGATE_THE_TUNNELS_ID)) return false;
  return tunnelDestinations(scenario, state, unit).length > 0;
}

function wantedObjectivesFor(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ObjectiveSpec[] {
  const active = activeObjectives(scenario, state);
  const ownedKinds = new Set<string>();
  for (const o of active) {
    if (state.objectives.find((x) => x.id === o.id)?.controller === player) {
      ownedKinds.add(o.kind);
    }
  }
  return active
    .filter((o) => state.objectives.find((x) => x.id === o.id)?.controller !== player)
    .sort((a, b) => {
      const pairA = ownedKinds.has(a.kind) ? 1 : 0;
      const pairB = ownedKinds.has(b.kind) ? 1 : 0;
      if (pairB !== pairA) return pairB - pairA;
      return a.id < b.id ? -1 : 1;
    });
}

function unitContestsHeldObjective(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  return unit.models.some((m, i) => {
    if (!m.alive) return false;
    const obj = contestedObjective(scenario, unit, i, state);
    if (!obj) return false;
    return state.objectives.find((o) => o.id === obj.id)?.controller === unit.owner;
  });
}

function nearestWantedDist(wanted: readonly ObjectiveSpec[], pt: { x: number; y: number }): number {
  let best = Infinity;
  for (const o of wanted) {
    const d = Math.hypot(o.x - pt.x, o.y - pt.y);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Finds the best legal tunnel set-up placement for `unit` around its allowed token features,
 * preferring spots closest to an objective the player does not control.
 */
function findTunnelPlacement(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  allowedIds: readonly string[],
): { placement: Placement; distToWanted: number } | null {
  const { scenario } = engine;
  const wanted = wantedObjectivesFor(scenario, state, unit.owner);
  const targets = wanted.length > 0 ? wanted : activeObjectives(scenario, state);
  const features = scenario.battlefield.terrain.filter((t) => allowedIds.includes(t.id));
  if (features.length === 0) return null;

  let best: { placement: Placement; distToWanted: number } | null = null;
  const radii = [2.5, 4, 5.2, 1.5];
  for (const f of features) {
    const [fx, fy] = f.centre;
    for (const r of radii) {
      for (let deg = 0; deg < 360; deg += 30) {
        const rad = (deg * Math.PI) / 180;
        const centre = { x: fx + Math.cos(rad) * r, y: fy + Math.sin(rad) * r };
        const d = nearestWantedDist(targets, centre);
        if (best && d >= best.distToWanted - DIST_EPS) continue;
        const facing = unit.owner === 0 ? 0 : 180;
        const placement = formPlacement(scenario, unit, centre, facing);
        if (engine.checkPlacement(state, placement).length === 0) {
          best = { placement, distToWanted: d };
        }
      }
    }
  }
  return best;
}

/** Net value (inches of progress) the NPC needs from a token pair before it places tokens. */
export const SHIFTING_PASSAGES_MIN_NET = 4;
const TUNNEL_MIN_PROGRESS = 4;
/** Distance within which a tunnelled unit threatens a charge (6" move gap + 12" charge). */
const TUNNEL_THREAT_RANGE = 18;
const TUNNEL_THREAT_VALUE = 4;

/**
 * What `player` gains if the hidden passage tokens sit on `pair`: for each of its units wholly
 * within 6" of a token feature, the best progress (in inches) toward an objective it does not
 * control by tunnelling to the other token feature, if at least 4", plus a bonus for each enemy
 * unit it would newly bring within charge reach. Tunnels serve both players, so the NPC scores a
 * pair as its own gain minus the opponent's gain.
 */
function tunnelGain(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  pair: readonly [TerrainFeature, TerrainFeature],
): number {
  const wanted = wantedObjectivesFor(scenario, state, player);
  const foes = unitsOf(state, opponent(player)).filter(
    (u) => !u.isManifestation && !isFactionTerrainUnit(scenario, u),
  );
  let total = 0;
  for (const unit of unitsOf(state, player)) {
    if (unit.isManifestation || isFactionTerrainUnit(scenario, unit)) continue;
    const fps = unitFootprints(scenario, unit);
    if (fps.length === 0) continue;
    const sources = pair.filter((t) =>
      whollyWithinFeature(
        scenario,
        { id: t.id, name: t.name, polygon: t.polygon },
        fps,
        TUNNEL_RANGE,
      ),
    );
    if (sources.length === 0) continue;
    const dests = sources.length === 1 ? pair.filter((t) => t.id !== sources[0]!.id) : [...pair];
    const c = unitCentre(unit);
    const cur = nearestWantedDist(wanted, c);
    let best = 0;
    for (const dest of dests) {
      const at = { x: dest.centre[0], y: dest.centre[1] };
      let value = 0;
      const progress = cur - nearestWantedDist(wanted, at);
      if (wanted.length > 0 && progress >= TUNNEL_MIN_PROGRESS) value += progress;
      for (const foe of foes) {
        const f = unitCentre(foe);
        if (
          Math.hypot(f.x - at.x, f.y - at.y) <= TUNNEL_THREAT_RANGE &&
          Math.hypot(f.x - c.x, f.y - c.y) > TUNNEL_THREAT_RANGE
        ) {
          value += TUNNEL_THREAT_VALUE;
        }
      }
      best = Math.max(best, value);
    }
    total += best;
  }
  return total;
}

/**
 * The pair of terrain features with the best (own gain - opponent gain) for `player`, or null
 * when none reaches `SHIFTING_PASSAGES_MIN_NET` (the NPC then places no tokens). Deterministic:
 * ties break on feature ids.
 */
export function bestTokenPair(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): [string, string] | null {
  const features = [...scenario.battlefield.terrain].sort((a, b) => (a.id < b.id ? -1 : 1));
  let best: [string, string] | null = null;
  let bestNet = SHIFTING_PASSAGES_MIN_NET - DIST_EPS;
  for (let i = 0; i < features.length; i++) {
    for (let j = i + 1; j < features.length; j++) {
      const pair = [features[i]!, features[j]!] as const;
      const net =
        tunnelGain(scenario, state, player, pair) -
        tunnelGain(scenario, state, opponent(player), pair);
      if (net > bestNet) {
        bestNet = net;
        best = [pair[0].id, pair[1].id];
      }
    }
  }
  return best;
}

export const CAVERNS_OF_SLAUGHTER_RULES: BattleplanRules = {
  id: 'caverns-of-slaughter',
  name: 'Caverns of Slaughter',
  terrainId: 'caverns-of-slaughter',

  initState(_scenario, state) {
    state.hiddenPassageTerrain = [];
  },

  startOfRound(ctx) {
    const ud = underdog(ctx.s);
    if (ud === null) return;
    const features = ctx.scenario.battlefield.terrain;
    if (features.length < 2) return;
    const current = new Set(ctx.s.hiddenPassageTerrain ?? []);

    pushBattleplanChoice(ctx, {
      battleplanId: 'caverns-of-slaughter',
      player: ud,
      key: SHIFTING_PASSAGES_KEY,
      title: 'Shifting Passages',
      prompt:
        'As the underdog, you may pick 2 terrain features to receive hidden passage tokens (all existing hidden passage tokens are removed).',
      options: features.map((t) => ({
        id: t.id,
        label: `${t.name} (${t.id})`,
        detail: `(${t.centre[0]}", ${t.centre[1]}")${current.has(t.id) ? ' · has token' : ''}`,
      })),
      min: 0,
      max: 2,
    });
  },

  onChoice(ctx, frame, ids) {
    if (frame.key !== SHIFTING_PASSAGES_KEY) return;
    if (ids.length === 0) {
      ctx.events.push({
        t: 'note',
        text: 'Shifting Passages: declined (hidden passage tokens unchanged).',
      });
      return;
    }
    if (ids.length !== 2) {
      illegal('Shifting Passages: pick exactly 2 terrain features, or pass.');
    }
    const valid = new Set(ctx.scenario.battlefield.terrain.map((t) => t.id));
    for (const id of ids) {
      if (!valid.has(id)) illegal(`Shifting Passages: "${id}" is not a terrain feature.`);
    }
    ctx.s.hiddenPassageTerrain = [...ids];
    ctx.events.push({
      t: 'note',
      text: `Shifting Passages: hidden passage tokens placed on ${ids[0]} and ${ids[1]}.`,
    });
  },

  unitOptions(scenario, state, unit, d) {
    if (
      d.kind === 'main' &&
      d.phase === 'movement' &&
      canUseNavigateTheTunnels(scenario, state, unit)
    ) {
      return [
        {
          t: 'ability',
          abilityId: NAVIGATE_THE_TUNNELS_ID,
          name: 'Navigate the Tunnels',
          kind: 'activated',
          targets: [],
        },
      ];
    }
    return [];
  },

  useAbility(ctx, action) {
    if (action.abilityId !== NAVIGATE_THE_TUNNELS_ID) return false;
    const { s, scenario } = ctx;
    const unit = s.units[action.unit];
    if (!unit || !canUseNavigateTheTunnels(scenario, s, unit)) {
      illegal('Navigate the Tunnels cannot be used on that unit now.');
    }
    const allowedTerrains = tunnelDestinations(scenario, s, unit);
    const undo = snapshotPlayer(s.players[unit.owner]);
    s.players[unit.owner].usedOncePerTurn = [
      ...(s.players[unit.owner].usedOncePerTurn ?? []),
      NAVIGATE_THE_TUNNELS_ID,
    ];
    s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: TUNNEL_GAP,
      relocate: { kind: 'tunnel', undo, allowedTerrains },
    });
    ctx.events.push({
      t: 'note',
      text: `Navigate the Tunnels: ${unit.name} enters a hidden passage.`,
    });
    return true;
  },

  endOfTurnScore(state, player, scenario) {
    const mine = controlledCount(state, player);
    const out: ScoreLine[] = [];
    const held = `${mine} held`;
    if (mine >= 1) out.push({ vp: 3, reason: `Controlled at least 1 objective (${held})` });
    if (mine >= 2) out.push({ vp: 3, reason: `Controlled 2 or more objectives (${held})` });
    if (controlsSameKindPair(state, player, scenario)) {
      out.push({ vp: 4, reason: 'Controlled a pair of objectives of the same kind' });
    }
    return out;
  },

  npcAction(engine, state, d) {
    const { scenario } = engine;

    if (d.kind === 'battleplanChoice' && d.key === SHIFTING_PASSAGES_KEY) {
      const pick = bestTokenPair(scenario, state, d.player);
      return pick ? { t: 'choose', value: pick.join(',') } : { t: 'pass' };
    }

    if (d.kind === 'place' && d.reason === 'relocate') {
      const top = state.stack[state.stack.length - 1];
      if (top?.t === 'place' && top.relocate?.kind === 'tunnel') {
        const unit = state.units[d.unit]!;
        const found = findTunnelPlacement(engine, state, unit, top.relocate.allowedTerrains ?? []);
        return found ? { t: 'place', placement: found.placement } : { t: 'pass' };
      }
    }

    if (d.kind === 'main' && d.phase === 'movement' && state.stack.length === 0) {
      if (state.players[d.player].usedOncePerTurn?.includes(NAVIGATE_THE_TUNNELS_ID)) return null;
      if ((state.hiddenPassageTerrain?.length ?? 0) < 2) return null;
      const wanted = wantedObjectivesFor(scenario, state, d.player);
      if (wanted.length === 0) return null;

      for (const unit of unitsOf(state, d.player)) {
        if (!canUseNavigateTheTunnels(scenario, state, unit)) continue;
        if (unitContestsHeldObjective(scenario, state, unit)) continue;
        const curDist = nearestWantedDist(wanted, unitCentre(unit));
        const move = profileOf(scenario, unit).move;
        if (curDist <= move + 1) continue;
        const action = {
          t: 'ability' as const,
          unit: unit.id,
          abilityId: NAVIGATE_THE_TUNNELS_ID,
        };
        const declared = engine.apply(state, action).state;
        const top = declared.stack[declared.stack.length - 1];
        if (top?.t !== 'place' || top.relocate?.kind !== 'tunnel') continue;
        const found = findTunnelPlacement(
          engine,
          declared,
          declared.units[unit.id]!,
          top.relocate.allowedTerrains ?? [],
        );
        if (found && found.distToWanted + 4 < curDist) {
          return action;
        }
      }
    }

    return null;
  },
};
