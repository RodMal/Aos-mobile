/** The per-step invariants of a full game (shared by `tests/sim` and `tests/strength`). */
import { expect } from 'vitest';
import {
  blockingFootprints,
  profileOf,
  unitFootprints,
  type Engine,
  type GameState,
  type UnitId,
} from '../../src/engine/index.js';
import {
  boundingRadius,
  checkCoherencyFootprints,
  footprintInsidePolygon,
  footprintOverlapsPolygon,
  footprintsOverlap,
  type Footprint,
} from '../../src/geom/index.js';
import { canStandOn } from '../../src/data/battlefield.js';
import { partsOf } from '../../src/engine/abilities/manifestations.js';

/**
 * Checks the invariants after each step. Geometry is only re-checked for units whose models
 * changed since the previous step (moved, slain or returned), and base overlaps use a
 * bounding-circle test before the exact one.
 */
export class InvariantChecker {
  private readonly seen = new Map<UnitId, string>();
  private readonly board: readonly (readonly [number, number])[];

  constructor(private readonly engine: Engine) {
    const { width, height } = engine.scenario.battlefield;
    this.board = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ];
  }

  check(state: GameState, full = false): void {
    const { scenario } = this.engine;
    const fps = new Map<UnitId, Footprint[]>();
    const changed: UnitId[] = [];
    for (const id of state.unitOrder) {
      const unit = state.units[id]!;
      const health = profileOf(scenario, unit).health;
      expect(unit.damage, `${unit.name} damage below Health`).toBeLessThan(health);
      expect(unit.damage).toBeGreaterThanOrEqual(0);
      if (unit.status === 'reserve') continue;
      if (unit.status !== 'battlefield') {
        // A replacement unit (The Land Awakens, The Goddess Of Life) awaits its set-up with
        // living models while still marked destroyed; passing the set-up undoes it.
        if (
          state.stack.some((f) => f.t === 'place' && f.reason === 'replacement' && f.unit === id)
        ) {
          continue;
        }
        expect(
          unit.models.some((m) => m.alive),
          `${unit.name} destroyed with living models`,
        ).toBe(false);
        continue;
      }
      const sig = unit.models.map((m) => (m.alive ? `${m.x},${m.y},${m.rot}` : '-')).join('|');
      const unitFps = unitFootprints(scenario, unit);
      fps.set(id, unitFps);
      if (!full && this.seen.get(id) === sig) continue;
      this.seen.set(id, sig);
      changed.push(id);
      expect(unitFps.length, `${unit.name} has living models`).toBeGreaterThan(0);
      // Multiple Parts: each part within its range of another part, not the unit's ½" (I118, I210).
      const parts = partsOf(scenario, unit);
      expect(
        checkCoherencyFootprints(unitFps, parts?.range).coherent,
        `${unit.name} coherency`,
      ).toBe(true);
      const { battlefield } = scenario;
      for (const fp of unitFps) {
        expect(footprintInsidePolygon(fp, this.board), `${unit.name} on board`).toBe(true);
        for (const t of battlefield.terrain) {
          if (canStandOn(battlefield, t)) continue;
          expect(footprintOverlapsPolygon(fp, t.polygon), `${unit.name} on ${t.id}`).toBe(false);
        }
      }
    }
    for (const id of state.unitOrder) {
      if (!fps.has(id)) this.seen.delete(id);
    }
    // Overlaps: each changed unit's bases against every other base on the battlefield.
    // Models may stand on an Awakened Wyldwood except at its trunk.
    const blocking = new Map<UnitId, Footprint[]>(
      [...fps.keys()].map((id) => [id, blockingFootprints(scenario, state.units[id]!)]),
    );
    // A Shrine Guardian stands on its Shrine: only the Shrine's own footprint counts.
    for (const id of blocking.keys()) if (state.units[id]!.aboard) blocking.delete(id);
    const all = [...blocking.entries()].flatMap(([id, list]) => list.map((fp) => ({ id, fp })));
    for (const id of changed) {
      const mine = blocking.get(id) ?? [];
      for (let a = 0; a < mine.length; a++) {
        const fa = mine[a]!;
        const ra = boundingRadius(fa);
        for (const { id: other, fp: fb } of all) {
          if (fb === fa || (other === id && mine.indexOf(fb) < a)) continue;
          if (Math.hypot(fa.cx - fb.cx, fa.cy - fb.cy) >= ra + boundingRadius(fb)) continue;
          expect(footprintsOverlap(fa, fb), `bases overlap (${id}, ${other})`).toBe(false);
        }
      }
    }
    for (const p of state.players) {
      expect(p.cp).toBeGreaterThanOrEqual(0);
      expect(p.vp).toBeGreaterThanOrEqual(0);
    }
    if (full) expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    // Every reaction can be answered: faction terrain is offered only its own warscroll's
    // abilities (I74, M4m: Vengeful Forest Spirits; DT4: Sorcerous Duplication), and the default
    // action (what the UI falls back to) is legal.
    const d = this.engine.decision(state);
    if (d?.kind === 'reaction') {
      for (const o of d.options) {
        const u = state.units[o.unit]!;
        const profile = profileOf(scenario, u);
        const ownAbility =
          o.ability === 'vengefulForestSpirits' ||
          (o.ability === 'pack' &&
            profile.abilities.some((a) => a.id === (o.abilityId ?? '').split('#')[0]));
        expect(
          profile.isFactionTerrain && !ownAbility,
          `reaction for ${u.name}: ${o.name ?? o.ability}`,
        ).toBe(false);
      }
      expect(() => this.engine.apply(state, this.engine.defaultAction(state))).not.toThrow();
    }
  }
}
