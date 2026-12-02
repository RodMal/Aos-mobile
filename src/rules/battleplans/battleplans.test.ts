import { describe, expect, it } from 'vitest';
import {
  BATTLEPLAN_IDS,
  BATTLEPLANS,
  INTO_THE_FIRE,
  battlefieldFor,
  hasTerrain,
  type BattleplanId,
} from '../../data/battlefield.js';
import { pointInPolygon } from '../../geom/polygon.js';
import { battlefieldForPlan, battleplanRules, hasBattleplanRules } from './index.js';

interface ExpectedObjective {
  kind: string;
  x: number;
  y: number;
}

interface ExpectedPlanSpec {
  id: BattleplanId;
  /** Attacker cells on the 4x4 grid of 15" x 11" cells: [col 0..3, row 0..3]. */
  attackerCells: readonly (readonly [number, number])[];
  objectives: readonly ExpectedObjective[];
}

/**
 * Expected attacker territories and objectives from `docs/research/ghb-2026-27-battleplans.md`.
 */
const EXPECTED_PLANS: readonly ExpectedPlanSpec[] = [
  {
    id: 'into-the-fire',
    attackerCells: [
      [0, 0],
      [0, 1],
      [1, 1],
      [0, 2],
      [1, 2],
    ],
    objectives: [
      { kind: 'sun-seekers', x: 30, y: 5.5 },
      { kind: 'golden-lions', x: 15, y: 22 },
      { kind: 'golden-lions', x: 45, y: 22 },
      { kind: 'scions-of-the-comet', x: 30, y: 22 },
      { kind: 'heldenhain', x: 30, y: 38.5 },
    ],
  },
  {
    id: 'bloodstained-coasts',
    attackerCells: [
      [1, 0],
      [2, 0],
      [3, 0],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
    objectives: [
      { kind: 'golden-lions', x: 46, y: 11 },
      { kind: 'golden-lions', x: 46, y: 33 },
      { kind: 'sun-seekers', x: 30, y: 17 },
      { kind: 'sun-seekers', x: 30, y: 27.5 },
      { kind: 'scions-of-the-comet', x: 15, y: 22 },
      { kind: 'heldenhain', x: 46, y: 22 },
    ],
  },
  {
    id: 'avalanche-of-ash',
    attackerCells: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [0, 2],
      [1, 2],
    ],
    objectives: [
      { kind: 'golden-lions', x: 15, y: 11 },
      { kind: 'golden-lions', x: 45, y: 33 },
      { kind: 'heldenhain', x: 30, y: 11 },
      { kind: 'sun-seekers', x: 45, y: 11 },
      { kind: 'sun-seekers', x: 15, y: 33 },
      { kind: 'scions-of-the-comet', x: 30, y: 33 },
    ],
  },
  {
    id: 'caverns-of-slaughter',
    attackerCells: [
      [0, 1],
      [1, 1],
      [0, 2],
      [1, 2],
    ],
    objectives: [
      { kind: 'golden-lions', x: 15, y: 11 },
      { kind: 'golden-lions', x: 30, y: 33 },
      { kind: 'sun-seekers', x: 30, y: 11 },
      { kind: 'sun-seekers', x: 45, y: 33 },
      { kind: 'scions-of-the-comet', x: 30, y: 22 },
    ],
  },
  {
    id: 'whats-yours-is-ours',
    attackerCells: [
      [0, 0],
      [1, 0],
      [3, 0],
      [0, 1],
      [1, 1],
    ],
    objectives: [
      { kind: 'sun-seekers', x: 45, y: 11 },
      { kind: 'sun-seekers', x: 45, y: 33 },
      { kind: 'golden-lions', x: 15, y: 22 },
      { kind: 'golden-lions', x: 45, y: 22 },
      { kind: 'scions-of-the-comet', x: 30, y: 22 },
    ],
  },
  {
    id: 'hidden-under-ash-clouds',
    attackerCells: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [0, 1],
      [3, 1],
    ],
    objectives: [
      { kind: 'golden-lions', x: 37.5, y: 11 },
      { kind: 'golden-lions', x: 22.5, y: 33 },
      { kind: 'sun-seekers', x: 15, y: 22 },
      { kind: 'sun-seekers', x: 45, y: 22 },
      { kind: 'scions-of-the-comet', x: 30, y: 22 },
    ],
  },
  {
    id: 'warped-ruins',
    attackerCells: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
    objectives: [
      { kind: 'sun-seekers', x: 22.5, y: 11 },
      { kind: 'sun-seekers', x: 37.5, y: 33 },
      { kind: 'golden-lions', x: 37.5, y: 11 },
      { kind: 'golden-lions', x: 22.5, y: 33 },
      { kind: 'heldenhain', x: 15, y: 22 },
      { kind: 'scions-of-the-comet', x: 45, y: 22 },
    ],
  },
  {
    id: 'curse-of-the-gnaw',
    attackerCells: [
      [0, 1],
      [0, 2],
      [1, 2],
      [0, 3],
      [1, 3],
      [2, 3],
    ],
    objectives: [
      { kind: 'golden-lions', x: 15, y: 11 },
      { kind: 'heldenhain', x: 22.5, y: 22 },
      { kind: 'scions-of-the-comet', x: 37.5, y: 22 },
      { kind: 'sun-seekers', x: 45, y: 33 },
    ],
  },
  {
    id: 'seize-the-embers',
    attackerCells: [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 2],
      [2, 2],
      [0, 3],
      [1, 3],
      [2, 3],
    ],
    objectives: [
      { kind: 'sun-seekers', x: 15, y: 11 },
      { kind: 'sun-seekers', x: 45, y: 33 },
      { kind: 'golden-lions', x: 45, y: 11 },
      { kind: 'golden-lions', x: 15, y: 33 },
      { kind: 'heldenhain', x: 30, y: 22 },
    ],
  },
  {
    id: 'treacherous-ground',
    attackerCells: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [1, 1],
      [2, 1],
    ],
    objectives: [
      { kind: 'sun-seekers', x: 15, y: 11 },
      { kind: 'sun-seekers', x: 45, y: 11 },
      { kind: 'scions-of-the-comet', x: 7.5, y: 22 },
      { kind: 'heldenhain', x: 52.5, y: 22 },
      { kind: 'golden-lions', x: 15, y: 33 },
      { kind: 'golden-lions', x: 45, y: 33 },
    ],
  },
  {
    id: 'escape-from-the-coast',
    attackerCells: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [0, 1],
      [1, 1],
    ],
    objectives: [
      { kind: 'golden-lions', x: 7.5, y: 11 },
      { kind: 'golden-lions', x: 7.5, y: 33 },
      { kind: 'sun-seekers', x: 45, y: 11 },
      { kind: 'sun-seekers', x: 45, y: 33 },
      { kind: 'scions-of-the-comet', x: 22.5, y: 22 },
      { kind: 'heldenhain', x: 45, y: 22 },
    ],
  },
  {
    id: 'power-of-the-realms',
    attackerCells: [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
    objectives: [
      { kind: 'golden-lions', x: 30, y: 11 },
      { kind: 'golden-lions', x: 30, y: 33 },
      { kind: 'scions-of-the-comet', x: 15, y: 22 },
      { kind: 'sun-seekers', x: 30, y: 22 },
      { kind: 'heldenhain', x: 45, y: 22 },
    ],
  },
];

describe('GHB 2026-27 ported battleplan maps (BP1)', () => {
  it('covers all 12 battleplan ids', () => {
    expect(EXPECTED_PLANS.map((p) => p.id)).toEqual([...BATTLEPLAN_IDS]);
  });

  for (const spec of EXPECTED_PLANS) {
    it(`${spec.id}: attacker territory is side B matching listed attacker cells, and objectives match within 1.5"`, () => {
      const bf = battlefieldFor(spec.id);
      expect(bf.width).toBe(60);
      expect(bf.height).toBe(44);
      expect(bf.attackerSide).toBe('B');

      const expectedSet = new Set(spec.attackerCells.map(([c, r]) => `${c},${r}`));
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const pt = [c * 15 + 7.5, r * 11 + 5.5] as const;
          const inAttacker = bf.territories.B.some((poly) => pointInPolygon(pt, poly));
          expect(inAttacker, `${spec.id} cell (${c},${r}) at (${pt[0]},${pt[1]})`).toBe(
            expectedSet.has(`${c},${r}`),
          );
          if (expectedSet.has(`${c},${r}`)) {
            const inDefender = bf.territories.A.some((poly) => pointInPolygon(pt, poly));
            expect(inDefender, `${spec.id} attacker cell (${c},${r}) must not be in side A`).toBe(
              false,
            );
          }
        }
      }

      expect(bf.objectives).toHaveLength(spec.objectives.length);
      const unmatched = [...bf.objectives];
      for (const exp of spec.objectives) {
        const idx = unmatched.findIndex(
          (o) => o.kind === exp.kind && Math.hypot(o.x - exp.x, o.y - exp.y) <= 1.5,
        );
        expect(
          idx,
          `${spec.id} missing objective ${exp.kind} near (${exp.x}, ${exp.y})`,
        ).toBeGreaterThanOrEqual(0);
        unmatched.splice(idx, 1);
      }
      expect(unmatched).toHaveLength(0);
    });
  }
});

describe('battleplan registry and metadata (BP1)', () => {
  it('lists all 12 plans with implemented matching having both terrain and rules', () => {
    expect(BATTLEPLANS).toHaveLength(12);
    for (const plan of BATTLEPLANS) {
      expect(plan.implemented).toBe(hasTerrain(plan.id) && hasBattleplanRules(plan.id));
    }
    expect(BATTLEPLANS.find((p) => p.id === 'into-the-fire')?.implemented).toBe(true);
  });

  it('builds INTO_THE_FIRE identically via battlefieldForPlan', () => {
    expect(battlefieldForPlan('into-the-fire')).toEqual(INTO_THE_FIRE);
  });

  it('throws for unknown or unimplemented battleplan ids instead of falling back', () => {
    expect(() => battleplanRules('no-such-plan')).toThrow();
    expect(() => battleplanRules('caverns-of-slaughter')).toThrow();
    expect(() => battlefieldFor('no-such-plan')).toThrow();
  });
});
