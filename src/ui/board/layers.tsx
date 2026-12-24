/** The board's SVG layers, all drawn in table inches inside the view transform. */
import { memo, useMemo } from 'react';
import {
  aliveCount,
  overgrownTokenIds,
  overgrowthReach,
  profileOf,
  terrainFeatures,
  unitCentre,
  drawnFootprints,
  unitFootprints,
  unitTrunks,
  type GameState,
  type UnitState,
} from '../../engine/index.js';
import { boundingRadius, footprintPolygon, type Footprint } from '../../geom/index.js';
import { startingSize } from '../../engine/addedModels.js';
import { engine, scenario } from '../game/engine.js';
import { useDecision, useGameState, useHuman } from '../game/hooks.js';
import { moveOf } from '../../rules/factions/seraphon.js';
import { targetSummary } from '../game/attackPlan.js';
import { useUi } from '../game/uiStore.js';
import { objectiveLabel } from '../game/eventText.js';
import { OBJECTIVE_KINDS } from '../battleplans/battleplanText.js';
import { ObjectiveGlyph } from '../battleplans/ObjectiveGlyph.js';
import { fightWord } from '../game/fightStatus.js';
import { rotate, unrotate, type Rot } from './view.js';
import {
  estimateTextWidth,
  placeLabels,
  unitCodes,
  unitNames,
  type Box,
  type LabelRequest,
} from './declutter.js';
import { Shape } from './Shape.js';
import groundUrl from './art/ground.webp';
import { TerrainArt } from './art/TerrainArt.js';
import { glyphFor, markRoom, UnitGlyph } from './art/UnitGlyph.js';

function points(poly: readonly (readonly [number, number])[]): string {
  return poly.map((p) => `${p[0]},${p[1]}`).join(' ');
}

export function Defs() {
  const { battlefield } = scenario;
  return (
    <defs>
      <clipPath id="table-clip">
        <rect x={0} y={0} width={battlefield.width} height={battlefield.height} />
      </clipPath>
      <pattern
        id="hatch-enemy"
        width="0.45"
        height="0.45"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width="0.45" height="0.45" className="hatch-bg" />
        <line x1="0" y1="0" x2="0" y2="0.45" className="hatch-line" />
      </pattern>
      <pattern id="slabs" width="1.6" height="1.2" patternUnits="userSpaceOnUse">
        <rect width="1.6" height="1.2" className="slab" />
        <path d="M0 0 H1.6 M0 .6 H1.6 M.5 0 V.6 M1.3 .6 V1.2" className="slab-joint" />
      </pattern>
      <radialGradient id="spire-glow">
        <stop offset="0" className="spire-stop-0" />
        <stop offset="1" className="spire-stop-1" />
      </radialGradient>
      <radialGradient id="coin" cx="0.5" cy="0.5" r="0.6" fx="0.35" fy="0.3">
        <stop offset="0" className="coin-stop-0" />
        <stop offset="1" className="coin-stop-1" />
      </radialGradient>
      {/* Arrowheads: as wide as the line they end, so they keep their size on the screen. */}
      {(['friendly', 'enemy', 'strike'] as const).map((side) => (
        <marker
          key={side}
          id={`arrow-${side}`}
          className={`arrow-head ${side}`}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="4.5"
          markerHeight="4.5"
          orient="auto"
        >
          <path d="M0 0L10 5L0 10Z" />
        </marker>
      ))}
      {/* Light from the top left over any base: a shine, then a darker rim (GH225). */}
      <radialGradient id="base-shade" cx="0.5" cy="0.5" r="0.62" fx="0.32" fy="0.28">
        <stop offset="0" className="shade-stop-0" />
        <stop offset="0.45" className="shade-stop-1" />
        <stop offset="1" className="shade-stop-2" />
      </radialGradient>
    </defs>
  );
}

/** Table, grid, territories and terrain: never changes during a game. */
export const TableLayer = memo(function TableLayer({
  human,
  battlefieldId,
}: {
  human: 0 | 1;
  battlefieldId: string;
}) {
  void battlefieldId;
  const { battlefield } = scenario;
  const grid: number[] = [];
  for (let x = 6; x < battlefield.width; x += 6) grid.push(x);
  const gridY: number[] = [];
  for (let y = 6; y < battlefield.height; y += 6) gridY.push(y);
  return (
    <g className="layer-table">
      <rect
        x={-0.7}
        y={-0.7}
        width={battlefield.width + 1.4}
        height={battlefield.height + 1.4}
        rx={0.5}
        className="table-frame"
      />
      <rect width={battlefield.width} height={battlefield.height} className="table" />
      <image
        href={groundUrl}
        width={battlefield.width}
        height={battlefield.height}
        preserveAspectRatio="none"
        className="table-ground"
      />
      {([0, 1] as const).map((p) =>
        battlefield.territories[scenario.sides[p]].map((poly, i) => (
          <polygon
            key={`${p}-${i}`}
            points={points(poly)}
            className={`territory ${p === human ? 'friendly' : 'enemy'}`}
          />
        )),
      )}
      <g className="grid">
        {grid.map((x) => (
          <line key={`x${x}`} x1={x} y1={0} x2={x} y2={battlefield.height} />
        ))}
        {gridY.map((y) => (
          <line key={`y${y}`} x1={0} y1={y} x2={battlefield.width} y2={y} />
        ))}
      </g>
      {battlefield.terrain.map((t) => (
        <g key={t.id} className={`terrain terrain-${t.kind}`} data-terrain={t.kind}>
          <TerrainArt t={t} />
          <polygon points={points(t.polygon)} className="terrain-outline" />
        </g>
      ))}
      <rect width={battlefield.width} height={battlefield.height} className="table-edge" />
    </g>
  );
});

/**
 * The objectives, each with the mark and the colour of its type (some battleplans score a type,
 * such as the Golden Lions); the ring shows who controls it. The names are in `LabelsLayer`.
 */
export function ObjectivesLayer({ rot }: { rot: Rot }) {
  const { battlefield } = scenario;
  const state = useGameState();
  const { objectives, removedObjectives } = state;
  const human = useHuman();
  return (
    <g className="layer-objectives">
      {battlefield.objectives
        .filter((o) => !removedObjectives?.includes(o.id))
        .map((o) => {
          const objState = objectives.find((s) => s.id === o.id);
          const controller = objState?.controller ?? null;
          const cls = controller === null ? 'neutral' : controller === human ? 'friendly' : 'enemy';
          const unstable = objState?.stable === false;
          const primary = objState?.primary === true;
          return (
            <g
              key={o.id}
              className={`objective kind-${o.kind} ${cls}${unstable ? ' unstable' : ''}${primary ? ' primary' : ''}`}
              data-objective={o.id}
              data-stable={objState?.stable !== undefined ? String(objState.stable) : undefined}
              data-primary={objState?.primary !== undefined ? String(objState.primary) : undefined}
            >
              <circle cx={o.x} cy={o.y} r={o.radius} className="objective-range" />
              <circle cx={o.x} cy={o.y} r={0.787} className="objective-marker" />
              <g transform={`translate(${o.x} ${o.y}) rotate(${-rot})`}>
                <g transform="scale(0.56)">
                  <ObjectiveGlyph kind={o.kind} />
                </g>
              </g>
            </g>
          );
        })}
    </g>
  );
}

/**
 * A marker on every terrain feature that has an overgrown token (either player's). Drawn twice:
 * under the units for battlefield terrain, and over them (`onUnits`) for faction terrain, whose
 * badge would otherwise be covered by the piece.
 */
export function OvergrowthLayer({ onUnits = false }: { onUnits?: boolean }) {
  const state = useGameState();
  const human = useHuman();
  const marks: { key: string; owner: 0 | 1; x: number; y: number; outline: string[] }[] = [];
  for (const owner of [0, 1] as const) {
    const ids = new Set(overgrownTokenIds(scenario, state, owner));
    if (ids.size === 0) continue;
    for (const f of terrainFeatures(scenario, state)) {
      if (!ids.has(f.id)) continue;
      if (f.polygon && !onUnits) {
        const n = f.polygon.length;
        marks.push({
          key: `${owner}-${f.id}`,
          owner,
          x: f.polygon.reduce((a, p) => a + p[0], 0) / n,
          y: f.polygon.reduce((a, p) => a + p[1], 0) / n,
          outline: [points(f.polygon)],
        });
      } else if (f.unit && onUnits) {
        const c = unitCentre(f.unit);
        marks.push({ key: `${owner}-${f.id}`, owner, x: c.x, y: c.y, outline: [] });
      }
    }
  }
  return (
    <g className="layer-overgrowth" pointerEvents="none">
      {marks.map((m) => (
        <g
          key={m.key}
          className={`overgrown ${m.owner === human ? 'friendly' : 'enemy'}`}
          data-testid="overgrown-mark"
          data-overgrown={m.key.slice(2)}
        >
          {m.outline.map((pts, i) => (
            <polygon key={i} points={pts} className="overgrown-outline" />
          ))}
          <circle cx={m.x} cy={m.y} r={0.9} className="overgrown-badge" />
          <path
            d={`M${m.x} ${m.y + 0.5} Q${m.x - 0.7} ${m.y - 0.1} ${m.x} ${m.y - 0.6} Q${m.x + 0.7} ${m.y - 0.1} ${m.x} ${m.y + 0.5} Z`}
            className="overgrown-leaf"
          />
        </g>
      ))}
    </g>
  );
}

/** Where a mark goes for a terrain feature or an objective (just above its token), by id. */
function burnableSpot(
  battlefield: typeof scenario.battlefield,
  id: string,
): { x: number; y: number; pts: string | null } | null {
  const t = battlefield.terrain.find((f) => f.id === id);
  if (t) return { x: t.centre[0], y: t.centre[1], pts: points(t.polygon) };
  const o = battlefield.objectives.find((f) => f.id === id);
  return o ? { x: o.x, y: o.y - 1.7, pts: null } : null;
}

/** The numbers of a question's options on the board (Set Ablaze), the picked ones filled. */
export function OptionMarksLayer() {
  const marks = useUi((s) => s.optionMarks);
  if (marks.length === 0) return null;
  return (
    <g className="layer-option-marks" pointerEvents="none">
      {marks.map((m) => {
        const at = burnableSpot(scenario.battlefield, m.id);
        return (
          at && (
            <g
              key={m.id}
              className={`option-mark ${m.picked ? 'picked' : ''}`}
              data-testid="option-mark"
              data-option={m.id}
            >
              {at.pts && <polygon points={at.pts} className="terrain-flag" />}
              <circle cx={at.x} cy={at.y} r={1.3} />
              <text x={at.x} y={at.y} textAnchor="middle" dominantBaseline="central">
                {m.n}
              </text>
            </g>
          )
        );
      })}
    </g>
  );
}

/**
 * A flame on everything set ablaze (Scorched Earth): in the colour of the player who did it, side
 * by side where both have.
 */
export function AblazeLayer() {
  const state = useGameState();
  const human = useHuman();
  const { battlefield } = scenario;
  const marks = ([0, 1] as const).flatMap((owner) =>
    (state.players[owner].ablaze ?? []).flatMap((id) => {
      const at = state.removedObjectives?.includes(id) ? null : burnableSpot(battlefield, id);
      return at ? [{ id, owner, ...at, x: at.x + (owner === human ? -0.9 : 0.9) }] : [];
    }),
  );
  if (marks.length === 0) return null;
  return (
    <g className="layer-ablaze" pointerEvents="none">
      {marks.map((m) => (
        <g
          key={`${m.owner}-${m.id}`}
          className={`ablaze ${m.owner === human ? 'friendly' : 'enemy'}`}
          data-testid="ablaze-mark"
          data-ablaze={m.id}
        >
          {m.pts && <polygon points={m.pts} className="ablaze-outline" />}
          <circle cx={m.x} cy={m.y} r={0.85} className="ablaze-badge" />
          <path
            d={`M${m.x} ${m.y - 0.65} Q${m.x + 0.6} ${m.y - 0.05} ${m.x + 0.38} ${m.y + 0.3} Q${m.x} ${m.y + 0.75} ${m.x - 0.38} ${m.y + 0.3} Q${m.x - 0.5} ${m.y - 0.1} ${m.x - 0.15} ${m.y - 0.15} Z`}
            className="ablaze-flame"
          />
        </g>
      ))}
    </g>
  );
}

/** Outlines the battlefield terrain a prompt points out (The Burgeoning's candidates). */
export function FlaggedTerrainLayer() {
  const { battlefield } = scenario;
  const ids = useUi((s) => s.flaggedTerrain);
  if (ids.length === 0) return null;
  return (
    <g className="layer-flagged-terrain" pointerEvents="none">
      {battlefield.terrain
        .filter((t) => ids.includes(t.id))
        .map((t) => (
          <polygon
            key={t.id}
            points={points(t.polygon)}
            className="terrain-flag"
            data-testid="terrain-flag"
            data-terrain-id={t.id}
          />
        ))}
    </g>
  );
}

/**
 * Light shading of where each player's creeping overgrowth reaches: every feature with a token,
 * grown outwards by the range (a thick round-joined stroke), clipped to the table. One group per
 * player with a single opacity, so overlapping reaches do not darken.
 */
export function OvergrowthReachLayer() {
  const { battlefield } = scenario;
  const state = useGameState();
  const human = useHuman();
  const show = useUi((s) => s.showOvergrowth);
  if (!show) return null;
  return (
    <g className="layer-overgrowth-reach" pointerEvents="none" clipPath="url(#table-clip)">
      {([0, 1] as const).map((owner) => {
        const { range, features } = overgrowthReach(scenario, state, owner);
        if (features.length === 0) return null;
        const polys = features.flatMap((f) =>
          f.polygon
            ? [f.polygon]
            : unitFootprints(scenario, f.unit!).map((fp) => footprintPolygon(fp)),
        );
        return (
          <g
            key={owner}
            className={`overgrowth-reach ${owner === human ? 'friendly' : 'enemy'}`}
            data-testid="overgrowth-reach"
            data-owner={owner}
            data-range={range === Infinity ? 'all' : range}
          >
            {range === Infinity ? (
              <rect x={0} y={0} width={battlefield.width} height={battlefield.height} />
            ) : (
              polys.map((poly, i) => (
                <polygon key={i} points={points(poly)} strokeWidth={range * 2} />
              ))
            )}
          </g>
        );
      })}
    </g>
  );
}

function unitClasses(unit: UnitState, human: 0 | 1): string {
  return `unit p${unit.owner} ${unit.owner === human ? 'friendly' : 'enemy'}`;
}

/** Units the human could act with right now (fight picks), and attack targets. */
function useHighlights(state: GameState) {
  const decision = useDecision();
  const human = useHuman();
  const attack = useUi((s) => s.attack);
  const abilityPick = useUi((s) => s.abilityPick);
  return useMemo(() => {
    const canAct = new Set<string>();
    if (decision && decision.player === human && decision.kind === 'fightPick') {
      for (const id of state.unitOrder) {
        if (engine.unitOptions(state, id).some((o) => o.t === 'fight')) canAct.add(id);
      }
    }
    const targets = attack ? targetSummary(attack.options) : new Map<string, number>();
    const assigned = new Set(
      attack ? Object.values(attack.plan).filter((t): t is string => !!t) : [],
    );
    // An ability being aimed: its legal targets, and the one chosen so far.
    const aimed = new Set(abilityPick?.option.targets ?? []);
    if (abilityPick?.target) assigned.add(abilityPick.target);
    for (const id of abilityPick?.targets ?? []) assigned.add(id);
    return { canAct, targets, assigned, aimed };
  }, [decision, human, attack, abilityPick, state]);
}

/**
 * The units on the board: faction terrain (`scenery`) in one layer, everything else in another
 * above it, because models may stand on it (an Awakened Wyldwood) and a piece set up late in the
 * game is last in `unitOrder`.
 */
export function UnitsLayer({ rot, scenery = false }: { rot: Rot; scenery?: boolean }) {
  const state = useGameState();
  const human = useHuman();
  const selected = useUi((s) => s.selected);
  const draftUnit = useUi((s) => s.draft?.unit ?? null);
  const flagged = useUi((s) => s.flagged);
  const bucket = useUi((s) => s.zoomBucket);
  const codes = useUnitCodes(state);
  const { canAct, targets, assigned, aimed } = useHighlights(state);
  // Every base casts its shadow down and right on the screen, however the table is turned.
  const shadow = unrotate(rot, { x: 0.09, y: 0.13 });
  return (
    <g className={scenery ? 'layer-units layer-scenery' : 'layer-units'}>
      {state.unitOrder.map((id) => {
        const unit = state.units[id]!;
        if (unit.status !== 'battlefield') return null;
        const profile = profileOf(scenario, unit);
        if (Boolean(profile.isFactionTerrain) !== scenery) return null;
        const fps = drawnFootprints(scenario, unit);
        const keywords = profile.isFactionTerrain ? [] : (profile.keywords ?? []);
        const glyph = glyphFor(keywords);
        const alive = unit.models.flatMap((m, i) => (m.alive ? [i] : []));
        const code = codeOnBase(unit, fps, bucket) ? codes.get(id) : undefined;
        const cls = [
          unitClasses(unit, human),
          id === selected ? 'selected' : '',
          canAct.has(id) ? 'can-act' : '',
          targets.has(id) || aimed.has(id) ? 'target' : '',
          assigned.has(id) ? 'assigned' : '',
          id === draftUnit ? 'drafting' : '',
          state.phase === 'combat' && unit.fought ? 'fought' : '',
          flagged.includes(id) ? 'flagged' : '',
        ].join(' ');
        return (
          <g key={id} data-unit-id={id} className={cls}>
            <title>{unit.name}</title>
            <g className="base-shadow" transform={`translate(${shadow.x} ${shadow.y})`}>
              {fps.map((fp, k) => (
                <Shape key={k} fp={fp} />
              ))}
            </g>
            {((id === selected && id !== draftUnit) ||
              canAct.has(id) ||
              targets.has(id) ||
              aimed.has(id) ||
              flagged.includes(id)) &&
              fps.map((fp, k) => <Shape key={`h${k}`} fp={fp} grow={0.12} className="halo" />)}
            {fps.map((fp, k) => (
              <Shape key={alive[k]} fp={fp} data-model={alive[k]} className="model" />
            ))}
            {profile.isFactionTerrain
              ? fps.map((fp, k) => (
                  // A piece of scenery, not a base: stone (or leaves) inside the owner's colour.
                  <Shape
                    key={`s${k}`}
                    fp={fp}
                    grow={-0.35}
                    className={fp.kind === 'polygon' ? 'grove' : 'plinth'}
                  />
                ))
              : fps.map((fp, k) => <Shape key={`s${k}`} fp={fp} className="base-shade" />)}
            {code && (
              <g
                transform={`translate(${fps[0]!.cx} ${fps[0]!.cy}) rotate(${-rot})`}
                className={`base-code${keywords.includes('HERO') ? ' hero' : ''}`}
              >
                <text
                  textAnchor="middle"
                  dy="0.36em"
                  fontSize={(markRoom(fps[0]!) * 1.9) / Math.max(2, code.length)}
                >
                  {code}
                </text>
              </g>
            )}
            {glyph &&
              !code &&
              fps.map((fp, k) => (
                <UnitGlyph
                  key={`g${k}`}
                  fp={fp}
                  kind={glyph}
                  hero={keywords.includes('HERO')}
                  rot={rot}
                />
              ))}
            {/* The Awakened Wyldwood's tree trunk: the part models cannot stand on. */}
            {unitTrunks(scenario, unit).map((fp, k) => (
              <Shape key={`t${k}`} fp={fp} className="trunk" data-testid="wyldwood-trunk" />
            ))}
          </g>
        );
      })}
    </g>
  );
}

/** Where a label sits: at the unit's edge towards the top of the screen, or (`side` -1) the bottom. */
export function labelAnchor(
  fps: readonly Footprint[],
  rot: Rot,
  side: 1 | -1 = 1,
): { x: number; y: number } {
  const up = unrotate(rot, { x: 0, y: -side });
  let cx = 0;
  let cy = 0;
  for (const f of fps) {
    cx += f.cx;
    cy += f.cy;
  }
  cx /= fps.length || 1;
  cy /= fps.length || 1;
  let reach = 0;
  for (const f of fps)
    reach = Math.max(reach, (f.cx - cx) * up.x + (f.cy - cy) * up.y + boundingRadius(f));
  return { x: cx + up.x * reach, y: cy + up.y * reach };
}

/** From this zoom (pixels per inch) on, units show their full names and what kind they are. */
const NAMES_FROM = 24;
/** With more units than this picked out, their codes stay: names would cover each other. */
const NAMED_FLAGS = 3;
/** The smallest letters that can be read on a base, in pixels. */
const READABLE_PX = 9.5;

/** Short codes for every unit of the game, destroyed ones included, so they never change. */
function useUnitCodes(state: GameState): Map<string, string> {
  const { unitOrder, units } = state;
  return useMemo(() => unitCodes(unitOrder.map((id) => units[id]!)), [unitOrder, units]);
}

/** Every unit's name, with its number where the army has several alike. */
export function useUnitNames(state: GameState): Map<string, string> {
  const { unitOrder, units } = state;
  return useMemo(() => unitNames(unitOrder.map((id) => units[id]!)), [unitOrder, units]);
}

/** What damage has done to a unit: the health a lone model has left, or the points on a unit of many. */
function woundText(unit: UnitState): string {
  if (unit.damage <= 0) return '';
  return unit.models.length === 1
    ? `${profileOf(scenario, unit).health - unit.damage} HP`
    : `${unit.damage} dmg`;
}

/** True when a unit's code is written on its base: a lone model big enough to read it on. */
function codeOnBase(unit: UnitState, fps: readonly Footprint[], bucket: number): boolean {
  return (
    bucket < NAMES_FROM &&
    unit.models.length === 1 &&
    fps.length === 1 &&
    markRoom(fps[0]!) * 0.95 * bucket >= READABLE_PX
  );
}

interface LabelSpec {
  id: string;
  fps: Footprint[];
  name: string;
  /** Its code, unless the base shows it. */
  code: string;
  /** Models left. */
  count: string;
  /** Damage, and whether it has fought. */
  badge: string;
  owner: 0 | 1;
}

interface Placed {
  x: number;
  y: number;
  text: string;
  badge: string;
  pill: boolean;
}

const NAME_PX = 12;
const PILL_PX = 11.5;
const PILL_H = 17;

function pillWidth(text: string, badge: string): number {
  return estimateTextWidth(badge ? `${text} ${badge}` : text, PILL_PX) + 14;
}

/**
 * The names of objectives and units, over everything else. An objective's name is always there and
 * the unit labels keep clear of it. A unit has a tag with its code and the models left ("SR 5"),
 * and its full name when it is selected, pointed out or the board is zoomed in.
 */
export function LabelsLayer({ rot }: { rot: Rot }) {
  const state = useGameState();
  const human = useHuman();
  const selected = useUi((s) => s.selected);
  const attack = useUi((s) => s.attack);
  const flagged = useUi((s) => s.flagged);
  const bucket = useUi((s) => s.zoomBucket);
  const codes = useUnitCodes(state);
  const names = useUnitNames(state);
  const targets = useMemo(() => (attack ? targetSummary(attack.options) : null), [attack]);
  const { battlefield } = scenario;
  const objectives = useMemo(
    () =>
      battlefield.objectives
        .filter((o) => !state.removedObjectives?.includes(o.id))
        .map((o) => {
          const now = state.objectives.find((s) => s.id === o.id);
          const note = now?.primary ? ' (primary)' : now?.stable === false ? ' (unstable)' : '';
          return { o, text: (OBJECTIVE_KINDS[o.kind] ?? objectiveLabel(o.id)) + note };
        }),
    [battlefield, state.removedObjectives, state.objectives],
  );
  const specs = useMemo<LabelSpec[]>(
    () =>
      state.unitOrder.flatMap((id) => {
        const unit = state.units[id]!;
        if (unit.status !== 'battlefield') return [];
        const fps = drawnFootprints(scenario, unit);
        return [
          {
            id,
            fps,
            name: names.get(id)!,
            code: codeOnBase(unit, fps, bucket) ? '' : codes.get(id)!,
            count: unit.models.length > 1 ? String(aliveCount(unit)) : '',
            badge: [
              woundText(unit),
              state.phase === 'combat' && unit.fought ? fightWord(state, unit) : '',
            ]
              .filter(Boolean)
              .join(' · '),
            owner: unit.owner,
          },
        ];
      }),
    [state, bucket, codes, names],
  );
  const placed = useMemo(() => {
    const px = (p: { x: number; y: number }) => {
      const s = rotate(rot, p);
      return { x: s.x * bucket, y: s.y * bucket };
    };
    const taken: Box[] = objectives.flatMap(({ o, text }) => {
      const c = px(o);
      return [
        { ...c, w: 1.4 * bucket, h: 1.4 * bucket },
        { x: c.x, y: c.y + 0.95 * bucket + 6, w: estimateTextWidth(text, 10.5), h: 12 },
      ];
    });
    const labels: LabelRequest<Placed>[] = specs.map((l) => {
      const top = labelAnchor(l.fps, rot);
      const bottom = labelAnchor(l.fps, rot, -1);
      const middle = { x: (top.x + bottom.x) / 2, y: (top.y + bottom.y) / 2 };
      const named =
        bucket >= NAMES_FROM ||
        l.id === selected ||
        (flagged.length <= NAMED_FLAGS && flagged.includes(l.id));
      const options: LabelRequest<Placed>['options'][number][] = [];
      if (named) {
        const badge = [l.count && `${l.count}/${startingSize(state.units[l.id]!)}`, l.badge]
          .filter(Boolean)
          .join(' · ');
        const w = estimateTextWidth(badge ? `${l.name}  ${badge}` : l.name, NAME_PX);
        for (const [spot, dy] of [
          [top, -11],
          [bottom, 13],
        ] as const) {
          const c = px(spot);
          const as = { ...spot, text: l.name, badge, pill: false };
          options.push({ x: c.x, y: c.y + dy, w, h: 15, as: { ...as, y: spot.y } });
        }
      }
      const text = [l.code, l.count].filter(Boolean).join(' ');
      if (text || l.badge) {
        const w = pillWidth(text, l.badge);
        for (const [spot, dy] of [
          [bottom, PILL_H / 2],
          [top, -PILL_H / 2],
          [middle, 0],
        ] as const) {
          const c = px(spot);
          const as = { ...spot, text, badge: l.badge, pill: true };
          options.push({ x: c.x, y: c.y + dy, w, h: PILL_H, as });
        }
      }
      const priority =
        (l.id === selected ? 1000 : 0) +
        (targets?.has(l.id) ? 500 : 0) +
        (flagged.includes(l.id) ? 400 : 0) +
        (/fought|fighting/.test(l.badge) ? 300 : 0) +
        (l.owner === human ? 50 : 0) +
        (state.units[l.id]?.models.length ?? 0);
      return { key: l.id, priority, options };
    });
    return placeLabels(labels, taken);
  }, [specs, objectives, rot, bucket, selected, flagged, targets, human, state]);
  return (
    <g className="layer-labels">
      {objectives.map(({ o, text }) => (
        <g
          key={o.id}
          className={`kind-${o.kind}`}
          data-objective-name={o.id}
          transform={`translate(${o.x} ${o.y}) rotate(${-rot})`}
        >
          <text className="label objective-label" y={0.95} dy="0.85em" textAnchor="middle">
            {text}
          </text>
        </g>
      ))}
      {specs.map((l) => {
        const p = placed.get(l.id);
        const dmg = targets?.get(l.id);
        const top = labelAnchor(l.fps, rot);
        const cls = `label-group ${l.owner === human ? 'friendly' : 'enemy'} ${l.id === selected ? 'selected' : ''}`;
        return (
          <g key={l.id} className={cls} data-label-for={l.id}>
            {p && <LabelMark p={p} rot={rot} fps={l.fps} />}
            {dmg !== undefined && (
              <g transform={`translate(${top.x} ${top.y}) rotate(${-rot})`}>
                <text
                  className="label dmg"
                  textAnchor="middle"
                  dy={p && !p.pill ? '-1.7em' : '-0.5em'}
                >
                  {`≈${dmg.toFixed(1)} dmg`}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

/** A unit's name, or its tag, at the place `placeLabels` found. */
function LabelMark({ p, rot, fps }: { p: Placed; rot: Rot; fps: readonly Footprint[] }) {
  const same = (a: { x: number; y: number }) => a.x === p.x && a.y === p.y;
  const side = same(labelAnchor(fps, rot)) ? -1 : same(labelAnchor(fps, rot, -1)) ? 1 : 0;
  const place = `translate(${p.x} ${p.y}) rotate(${-rot})`;
  if (!p.pill)
    return (
      <text
        transform={place}
        className="label"
        textAnchor="middle"
        dy={side < 0 ? '-0.45em' : '1.2em'}
      >
        {p.text}
        {p.badge && <tspan className="badge">{`  ${p.badge}`}</tspan>}
      </text>
    );
  const w = pillWidth(p.text, p.badge);
  return (
    <g transform={place}>
      {/* Drawn in screen pixels: the class undoes the zoom. */}
      <g className="px">
        <g transform={`translate(0 ${(side * PILL_H) / 2})`}>
          <rect
            x={-w / 2}
            y={-PILL_H / 2}
            width={w}
            height={PILL_H}
            rx={PILL_H / 2}
            className="pill"
          />
          <text className="pill-text" textAnchor="middle" dy="0.35em">
            {p.text}
            {p.badge && <tspan className="badge">{`${p.text ? ' ' : ''}${p.badge}`}</tspan>}
          </text>
        </g>
      </g>
    </g>
  );
}

/** Movement and weapon reach of the selected unit. */
export function RangeLayer() {
  const state = useGameState();
  const selected = useUi((s) => s.selected);
  const drafting = useUi((s) => s.draft !== null);
  if (!selected || drafting) return null;
  const unit = state.units[selected];
  if (!unit || unit.status !== 'battlefield') return null;
  const profile = scenario.profiles[unit.profileId]!;
  const fps = unitFootprints(scenario, unit);
  const range = Math.max(
    0,
    ...profile.weapons.filter((w) => w.kind === 'ranged').map((w) => w.range),
  );
  const c = unitCentre(unit);
  return (
    <g className="layer-range" data-range-for={selected}>
      {range > 0 && (
        <g className="reach shoot">
          {fps.map((fp, k) => (
            <circle key={k} cx={fp.cx} cy={fp.cy} r={boundingRadius(fp) + range} />
          ))}
        </g>
      )}
      {profile.move > 0 && (
        <g className="reach move">
          {fps.map((fp, k) => (
            <circle
              key={k}
              cx={fp.cx}
              cy={fp.cy}
              r={boundingRadius(fp) + moveOf(scenario, state, unit)}
            />
          ))}
        </g>
      )}
      <circle cx={c.x} cy={c.y} r={0.15} className="reach-centre" />
    </g>
  );
}
