/** The battlefield: one SVG, one view transform, touch gestures and the camera. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  isFactionTerrainUnit,
  modelFootprint,
  unitCentre,
  drawnFootprints,
  pointInReach,
  type GameState,
} from '../../engine/index.js';
import { scenario, engine } from '../game/engine.js';
import { editDraft } from '../game/draftActions.js';
import { useGame } from '../game/instance.js';
import { useHuman } from '../game/hooks.js';
import { assignAll } from '../game/attackPlan.js';
import { moveModel, translateDraft } from '../game/placementEdit.js';
import { measureTap, toggleAbilityTarget, useUi, type MeasureEnd } from '../game/uiStore.js';
import { ArrowLayer } from './ArrowLayer.js';
import { FollowLayer, StrikeLabels } from './FollowLayer.js';
import { GhostLayer } from './GhostLayer.js';
import { zoomBucket } from './declutter.js';
import type { Footprint } from '../../geom/index.js';
import { adjustDrag, hitTest, pick, snapPoint, type HitTarget } from './hitTest.js';
import {
  Defs,
  LabelsLayer,
  AblazeLayer,
  OptionMarksLayer,
  OvergrowthLayer,
  FlaggedTerrainLayer,
  OvergrowthReachLayer,
  ObjectivesLayer,
  RangeLayer,
  TableLayer,
  UnitsLayer,
} from './layers.js';
import { MeasureLayer } from './MeasureLayer.js';
import { PointPickLayer } from './PointPickLayer.js';
import { useGestures, type GestureHandlers, type GestureRefs } from './useGestures.js';
import {
  centreOn,
  frameView,
  clampScale,
  clampView,
  fitScale,
  fitView,
  isVisible,
  lerpView,
  rotationFor,
  screenToTable,
  svgTransform,
  visibleCentre,
  zoomAbout,
  type Pt,
  type Rot,
  type View,
  type Viewport,
} from './view.js';

/** The width at which styles.css puts the sheet beside the board. */
const WIDE_LAYOUT = '(min-width: 820px)';
const tableSize = () => ({ w: scenario.battlefield.width, h: scenario.battlefield.height });
/** Finger slop for picking, in screen pixels. */
const SLOP_PX = 22;
/** Zoom used when the camera flies to a unit. */
const FOCUS_SCALE = 34;
/** The closest the camera comes when it brings the player's units back into view. */
const HOME_SCALE = 20;
/** Below this many times the whole-table scale, the whole table is the better picture. */
const NEARLY_FIT = 1.25;
/** Room to leave at the edges when units are framed; on a phone, buttons float at the sides. */
const FRAME_PAD = 56;
const SIDE_PAD = 84;
/** How far inside the board, in pixels, a model counts as seen at all. */
const SEEN_PAD = 6;

function placingNow(): boolean {
  const { session } = useGame.getState();
  const d = engine.decision(session.state);
  return !!d && d.kind === 'place' && d.player === session.humanPlayer && !!useUi.getState().draft;
}

/** A terrain feature's outline as a hit-test footprint. */
function terrainFootprint(polygon: readonly (readonly [number, number])[]): Footprint {
  const cx = polygon.reduce((a, p) => a + p[0], 0) / polygon.length;
  const cy = polygon.reduce((a, p) => a + p[1], 0) / polygon.length;
  return { kind: 'polygon', cx, cy, rotation: 0, outline: polygon };
}

/** Every unit on the board as a hit-test target; faction terrain lies under the models. */
function unitTargets(state: GameState): HitTarget<string>[] {
  return state.unitOrder
    .map((id) => state.units[id]!)
    .filter((u) => u.status === 'battlefield')
    .map((u) => ({
      key: u.id,
      footprints: drawnFootprints(scenario, u),
      under: isFactionTerrainUnit(scenario, u),
    }));
}

/** What a measuring tap picks: a unit under it, else an objective or corner nearby, else the point. */
function measureEndAt(state: GameState, at: Pt, slop: number): MeasureEnd {
  const units = unitTargets(state);
  const hit = hitTest(units, at, slop)[0];
  if (hit) return { kind: 'unit', id: hit.key };
  const activeObjs = state.removedObjectives?.length
    ? scenario.battlefield.objectives.filter((o) => !state.removedObjectives!.includes(o.id))
    : scenario.battlefield.objectives;
  const p = snapPoint(tableSize(), activeObjs, at, slop * 1.5);
  return { kind: 'point', x: p.x, y: p.y };
}

/** Where the models of these units stand, for the camera; units off the board have none. */
function modelsOf(ids: readonly string[]): Pt[] {
  const { units } = useGame.getState().session.state;
  return ids.flatMap((id) => {
    const u = units[id];
    return u?.status === 'battlefield' ? u.models.filter((m) => m.alive) : [];
  });
}

export function Board() {
  const human = useHuman();
  const draft = useUi((s) => s.draft);
  // On a wide window the table is shown the way it is laid out (60" across the screen) instead
  // of turned to run down a portrait phone; the phone layout never takes this branch.
  const [landscape, setLandscape] = useState(false);
  const rot: Rot = landscape ? 0 : rotationFor(human);
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const viewRef = useRef<View | null>(null);
  const vpRef = useRef<Viewport | null>(null);
  const handlersRef = useRef<GestureHandlers | null>(null);
  const frame = useRef(0);
  const anim = useRef(0);
  const userMoved = useRef(false);
  const pendingDrag = useRef({ kind: 'ghost' as 'ghost' | 'model', dx: 0, dy: 0, raf: 0 });

  const battlefieldId = scenario.battlefield.id;
  const table = useMemo(
    () => ({ w: scenario.battlefield.width, h: scenario.battlefield.height }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [battlefieldId],
  );
  const refs = useMemo<GestureRefs>(() => {
    const apply = () => {
      frame.current = 0;
      const v = viewRef.current;
      const g = gRef.current;
      const svg = svgRef.current;
      if (!v || !g || !svg) return;
      g.setAttribute('transform', svgTransform(v));
      svg.style.setProperty('--k', String(1 / v.scale));
      svg.dataset.scale = v.scale.toFixed(3);
      const bucket = zoomBucket(v.scale);
      if (useUi.getState().zoomBucket !== bucket) useUi.setState({ zoomBucket: bucket });
    };
    return {
      view: viewRef,
      viewport: vpRef,
      table,
      handlers: handlersRef,
      schedule: () => {
        if (!frame.current) frame.current = requestAnimationFrame(apply);
      },
    };
  }, [table]);

  const setView = (v: View, animate = false) => {
    cancelAnimationFrame(anim.current);
    const vp = vpRef.current;
    const target = vp ? clampView(v, vp, table) : v;
    const from = viewRef.current;
    if (!animate || !from || useGame.getState().fast) {
      viewRef.current = target;
      refs.schedule();
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      // A late frame can carry a time before t0: never run backwards, it throws the table away.
      const t = Math.max(0, Math.min(1, (now - t0) / 280));
      const e = 1 - (1 - t) ** 3;
      viewRef.current = lerpView(from, target, e);
      refs.schedule();
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };

  // Gestures talk to the stores through these handlers (they only read refs and stores).
  useLayoutEffect(() => {
    handlersRef.current = {
      dragKindAt(p: Pt) {
        if (!placingNow()) return 'pan';
        const draft = useUi.getState().draft!;
        if (!draft.adjust) return 'ghost';
        const v = viewRef.current!;
        const unit = useGame.getState().session.state.units[draft.unit]!;
        const targets: HitTarget<number>[] = draft.placement.models.map((m) => ({
          key: m.i,
          footprints: [modelFootprint(scenario, unit, m.i, m)],
        }));
        const choice = adjustDrag(hitTest(targets, screenToTable(v, p), SLOP_PX / v.scale));
        if (choice.kind === 'pan') return 'pan';
        useUi.getState().setDraft({ ...draft, activeModel: choice.key });
        return 'model';
      },
      onDrag(kind, dx, dy) {
        const pd = pendingDrag.current;
        pd.kind = kind;
        pd.dx += dx;
        pd.dy += dy;
        if (pd.raf) return;
        pd.raf = requestAnimationFrame(() => {
          const { dx: x, dy: y, kind: k } = pd;
          pd.dx = 0;
          pd.dy = 0;
          pd.raf = 0;
          editDraft((d) =>
            k === 'model' && d.activeModel !== null
              ? moveModel(d, d.activeModel, x, y)
              : translateDraft(d, x, y),
          );
        });
      },
      onDragEnd() {},
      onPointerDown() {
        cancelAnimationFrame(anim.current);
      },
      onUserView() {
        userMoved.current = true;
        cancelAnimationFrame(anim.current);
      },
      onTap(p) {
        const v = viewRef.current;
        if (!v) return;
        const at = screenToTable(v, p);
        const slop = SLOP_PX / v.scale;
        const ui = useUi.getState();
        const state = useGame.getState().session.state;
        if (ui.measure.on) {
          ui.setMeasure(measureTap(ui.measure, measureEndAt(state, at, slop)));
          return;
        }
        if (placingNow()) {
          const draft = ui.draft!;
          if (!draft.adjust) return;
          const unit = state.units[draft.unit]!;
          const hits = hitTest(
            draft.placement.models.map((m) => ({
              key: m.i,
              footprints: [modelFootprint(scenario, unit, m.i, m)],
            })),
            at,
            slop,
          );
          if (hits.length > 0) ui.setDraft({ ...draft, activeModel: hits[0]!.key });
          return;
        }
        const units = unitTargets(state);
        if (ui.terrainPick) {
          // Tap-to-pick terrain (The Burgeoning): faction terrain is a unit, the rest is authored.
          const wanted = new Set(ui.terrainPick.candidates);
          const targets: HitTarget<string>[] = [
            ...units.filter((u) => wanted.has(u.key)),
            ...scenario.battlefield.terrain
              .filter((t) => wanted.has(t.id))
              .map((t) => ({ key: t.id, footprints: [terrainFootprint(t.polygon)] })),
          ];
          const hit = hitTest(targets, at, slop)[0];
          if (hit) ui.terrainPick.onPick(hit.key);
          return;
        }
        if (ui.promptPick && !ui.promptHidden) {
          // A reaction waits in the sheet: a unit it offers is picked, any other one is shown.
          const wanted = new Set(ui.promptPick.candidates);
          const hit = hitTest(
            units.filter((u) => wanted.has(u.key)),
            at,
            slop,
          )[0];
          if (hit) {
            ui.promptPick.onPick(hit.key);
            return;
          }
          const other = hitTest(units, at, slop)[0];
          if (other) {
            ui.select(other.key);
            ui.setPromptHidden(true);
          }
          return;
        }
        if (ui.attack) {
          const attack = ui.attack;
          const legal = new Set(attack.options.flatMap((o) => o.targets.map((t) => t.unit)));
          const hits = hitTest(
            units.filter((u) => legal.has(u.key)),
            at,
            slop,
          );
          if (hits.length > 0)
            ui.setAttack({ ...attack, plan: assignAll(attack.plan, attack.options, hits[0]!.key) });
          return;
        }
        if (ui.abilityPick) {
          const picking = ui.abilityPick;
          // A point on the battlefield (Crest of Chotec): any spot within the ability's range.
          if (picking.option.t === 'ability' && picking.option.pointRange !== undefined) {
            const caster = state.units[picking.unit];
            if (caster && pointInReach(scenario, caster, at.x, at.y, picking.option.pointRange)) {
              ui.setAbilityPick({ ...picking, point: { x: at.x, y: at.y } });
            }
            return;
          }
          const legal = new Set(picking.option.targets ?? []);
          const hits = hitTest(
            units.filter((u) => legal.has(u.key)),
            at,
            slop,
          );
          if (hits.length > 0) {
            const multi = picking.option.t === 'ability' && (picking.option.maxTargets ?? 1) > 1;
            ui.setAbilityPick(
              multi
                ? toggleAbilityTarget(picking, hits[0]!.key)
                : { ...picking, target: hits[0]!.key },
            );
          }
          return;
        }
        const result = pick(hitTest(units, at, slop));
        if (result.t === 'one') ui.select(result.key);
        else if (result.t === 'choose') ui.setChooser({ units: result.keys, x: p.x, y: p.y });
        else ui.select(null);
      },
    };
  }, []);

  useGestures(svgRef, refs);

  // Landscape when the sheet sits beside the board (the wide layout) and the board is wider
  // than tall; the margin keeps it from flipping back and forth around a square window.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const check = () => {
      const r = svg.getBoundingClientRect();
      const wide = window.matchMedia(WIDE_LAYOUT).matches;
      setLandscape((was) => wide && r.width > 0 && r.width / r.height >= (was ? 1.0 : 1.15));
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);

  // Size: fit on first layout and keep the view valid as the viewport changes.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const r = svg.getBoundingClientRect();
      const prevVp = vpRef.current;
      const vp: Viewport = {
        w: r.width,
        h: r.height,
        insetTop: 0,
        insetBottom: useUi.getState().sheetHeight,
      };
      vpRef.current = vp;
      const v = viewRef.current;
      if (!v || !userMoved.current || v.rot !== rot) {
        viewRef.current = fitView(vp, table, rot);
      } else if (prevVp && (Math.abs(prevVp.w - vp.w) > 1 || Math.abs(prevVp.h - vp.h) > 1)) {
        const focus = screenToTable(v, visibleCentre(prevVp));
        const ratio = fitScale(vp, table, rot) / Math.max(1e-6, fitScale(prevVp, table, rot));
        const scale = clampScale(v.scale * ratio, vp, table, rot);
        viewRef.current = clampView(centreOn(v, focus, vp, scale), vp, table);
      } else {
        viewRef.current = clampView(
          { ...v, scale: clampScale(v.scale, vp, table, rot) },
          vp,
          table,
        );
      }
      refs.schedule();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(svg);
    const unsub = useUi.subscribe((s, prev) => {
      if (s.sheetHeight !== prev.sheetHeight) measure();
    });
    return () => {
      ro.disconnect();
      unsub();
    };
  }, [rot, refs, table]);

  // Camera requests from the rest of the UI.
  const camera = useUi((s) => s.camera);
  useEffect(() => {
    const v = viewRef.current;
    const vp = vpRef.current;
    if (!camera || !v || !vp) return;
    const side = rot === 0 ? FRAME_PAD : SIDE_PAD;
    if (camera.kind === 'fit') {
      userMoved.current = false;
      setView(fitView(vp, table, rot), true);
    } else if (camera.kind === 'zoom') {
      userMoved.current = true;
      setView(zoomAbout(v, camera.factor, visibleCentre(vp), vp, table), true);
    } else if (camera.kind === 'frame') {
      const points = modelsOf(camera.units);
      if (points.length === 0) return;
      // On a wide window the whole table is big enough to pick from: nothing to zoom in for.
      if ((camera.onlyIfHidden || rot === 0) && points.every((p) => isVisible(v, p, vp, SEEN_PAD)))
        return;
      userMoved.current = true;
      const framed = frameView(v, points, vp, FOCUS_SCALE, FRAME_PAD, side);
      const scale = clampScale(framed.scale, vp, table, rot);
      // Clamping can only zoom in (to the minimum scale); re-centre on the same middle point.
      setView(scale === framed.scale ? framed : frameView(v, points, vp, scale, 0), true);
    } else if (camera.kind === 'home') {
      const own = modelsOf(camera.units);
      const seen = own.filter((p) => isVisible(v, p, vp, SEEN_PAD)).length;
      if (camera.enough === 'one' ? seen > 0 : seen === own.length) return;
      const framed = frameView(
        v,
        [...own, ...modelsOf(camera.near)],
        vp,
        HOME_SCALE,
        FRAME_PAD,
        side,
      );
      const nearlyFit = framed.scale < fitScale(vp, table, rot) * NEARLY_FIT;
      userMoved.current = !nearlyFit;
      setView(nearlyFit ? fitView(vp, table, rot) : framed, true);
    } else {
      const unit = useGame.getState().session.state.units[camera.unit];
      if (!unit || unit.status !== 'battlefield') return;
      const c = unitCentre(unit);
      if (camera.onlyIfHidden && isVisible(v, c, vp)) return;
      userMoved.current = true;
      const scale = camera.zoom
        ? clampScale(Math.max(v.scale, FOCUS_SCALE), vp, table, rot)
        : v.scale;
      setView(centreOn(v, c, vp, scale), true);
    }
    // setView only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, rot, table]);

  return (
    <svg
      ref={svgRef}
      className={`board ${draft ? 'placing' : ''}`}
      data-testid="board"
      data-rot={rot}
      role="application"
      aria-label="Battlefield"
    >
      <Defs />
      <g ref={gRef}>
        <TableLayer human={human} battlefieldId={battlefieldId} />
        <ObjectivesLayer rot={rot} />
        <OvergrowthReachLayer />
        <OvergrowthLayer />
        <RangeLayer />
        <UnitsLayer rot={rot} scenery />
        <OvergrowthLayer onUnits />
        <AblazeLayer />
        <OptionMarksLayer />
        <UnitsLayer rot={rot} />
        <FlaggedTerrainLayer />
        <GhostLayer rot={rot} />
        <FollowLayer />
        <ArrowLayer />
        <LabelsLayer rot={rot} />
        <StrikeLabels rot={rot} />
        <PointPickLayer />
        <MeasureLayer rot={rot} />
      </g>
    </svg>
  );
}
