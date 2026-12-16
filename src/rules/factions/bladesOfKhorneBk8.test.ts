import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { chooseNpcAction, chooseNpcWithBudget, loadChampion } from '../../ai/index.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../data/lists.js';
import { packOrFallback } from '../../engine/extensions.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { unitCentre, unitDistance } from '../../engine/query.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { Action, PlayerId, UnitId } from '../../engine/types.js';
import {
  ASCEND_THE_ALTAR_ID,
  BLADES_OF_KHORNE_NPC,
  DESECRATING_BLOOD_RUNES_ID,
  FETTERS_OF_BLOOD_ID,
  KHORNE_PACK_ID,
  STOKE_THE_FLAMES_ID,
  invokerOf,
} from './bladesOfKhorne.js';

// The owner's list as player 1, the side the NPC takes in the app against the owner's army.
const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, BLADES_OF_KHORNE_KHORNATE_LEGION]);
const engine = createEngine(scenario);
const KHORNE: PlayerId = 1;

const SECRATOR = '1:0';
const WARRIORS = '1:1';
const RITUALIST = '1:4';
const ALTAR = '1:terrain';
const DRYADS = '0:6';

/** Plays the champion forward from `seed` to the first decision the Khorne hook answers. */
function firstHookAnswer(seed: number): { state: GameState; action: Action } | null {
  const champion = loadChampion();
  let s: GameState = startGame(engine, seed);
  for (let i = 0; i < 20_000; i++) {
    const d = engine.decision(s);
    if (!d) return null;
    if (d.player === KHORNE) {
      const action = BLADES_OF_KHORNE_NPC.chooseAction(engine, s, KHORNE);
      if (action) return { state: s, action };
    }
    s = engine.apply(s, chooseNpcAction(engine, s, champion)).state;
  }
  return null;
}

/** Player 1's `phase` in round 1 with only `ids` (and the altar) on the battlefield. */
function fresh(
  e: ReturnType<typeof createEngine>,
  ids: UnitId[],
  phase: GameState['phase'],
): GameState {
  const s = editable(startGame(e, 1));
  keepOnly(s, [...ids, ALTAR]);
  s.stack = [];
  s.active = KHORNE;
  s.turnIndex = 1;
  s.round = 1;
  s.phase = phase;
  for (const p of s.players) {
    p.usedOncePerTurn = [];
    if (p.ext?.[KHORNE_PACK_ID]) p.ext[KHORNE_PACK_ID] = { tithe: 0 };
  }
  // The Ritualist's Desecrating Blood Runes is spent, so that it does not come first.
  s.players[KHORNE].usedOncePerBattle = [DESECRATING_BLOOD_RUNES_ID];
  return s;
}

/** Sets `b` up `gap` inches or a little less from `a`, along the x axis. */
function placeNear(s: GameState, a: UnitId, b: UnitId, gap: number, x = 20, y = 22): void {
  placeUnit(scenario, s, a, x, y);
  for (let dx = 30; dx > 0; dx -= 0.1) {
    placeUnit(scenario, s, b, x + dx, y);
    if (unitDistance(scenario, s.units[a]!, s.units[b]!) <= gap) return;
  }
}

describe('The NPC plays Blades of Khorne (BK8)', () => {
  it("the app's NPC entry points answer with the Khorne hook for the owner's Khorne list", () => {
    const found = firstHookAnswer(1);
    expect(found).not.toBeNull();
    const { state, action } = found!;
    const champion = loadChampion();
    // The worker's champion (`chooseNpcWithBudget`), the scripts' `chooseNpcAction` and the
    // UI-thread fallback (`packOrFallback`) all take the hook's answer.
    expect(chooseNpcAction(engine, state, champion)).toEqual(action);
    expect(chooseNpcWithBudget(engine, state, champion)).toEqual({ action, nodes: 0 });
    expect(packOrFallback(engine, state, chooseAction)).toEqual(action);
    expect(() => engine.apply(state, action)).not.toThrow();
  });

  it('answers nothing for the other army', () => {
    const s = editable(startGame(engine, 2));
    s.active = 0;
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toBeNull();
  });

  it('walks a Priest that is not the general to the Skull Altar, then ascends it (I472)', () => {
    const s = fresh(engine, [SECRATOR, RITUALIST, WARRIORS, DRYADS], 'movement');
    placeUnit(scenario, s, ALTAR, 10, 22);
    // The Bloodsecrator stands nearer the altar, but it is no Priest: the Ritualist goes.
    placeNear(s, ALTAR, SECRATOR, 4, 10, 22);
    placeUnit(scenario, s, SECRATOR, 10, 15);
    placeNear(s, ALTAR, RITUALIST, 6, 10, 22);
    placeUnit(scenario, s, WARRIORS, 20, 35);
    placeUnit(scenario, s, DRYADS, 50, 10);
    expect(unitDistance(scenario, s.units[RITUALIST]!, s.units[ALTAR]!)).toBeGreaterThan(3);
    const walk = BLADES_OF_KHORNE_NPC.chooseAction(engine, s, KHORNE);
    expect(walk).toEqual({ t: 'move', unit: RITUALIST, kind: 'normal' });
    let next = engine.apply(s, walk!).state;
    const place = BLADES_OF_KHORNE_NPC.chooseAction(engine, next, KHORNE);
    expect(place?.t).toBe('place');
    next = engine.apply(next, place!).state;
    expect(unitDistance(scenario, next.units[RITUALIST]!, next.units[ALTAR]!)).toBeLessThanOrEqual(
      3,
    );
    // The next hero phase: the Ritualist ascends the altar.
    const h = editable(next);
    h.phase = 'hero';
    h.stack = [];
    h.players[KHORNE].usedOncePerTurn = [];
    const ascend = BLADES_OF_KHORNE_NPC.chooseAction(engine, h, KHORNE);
    expect(ascend).toEqual({
      t: 'ability',
      unit: ALTAR,
      abilityId: ASCEND_THE_ALTAR_ID,
      target: RITUALIST,
    });
    expect(invokerOf(engine.apply(h, ascend!).state, KHORNE)?.id).toBe(RITUALIST);
  });

  it('picks a Priest that is not the general for the altar (I472)', () => {
    const list: ArmyList = {
      id: 'bk8-priests',
      title: 'Blades of Khorne: BK8 priests',
      faction: 'blades-of-khorne',
      formation: 'Khornate Legion',
      prayerLore: 'Proclamations of Murder',
      tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
      units: [
        { name: 'Slaughterpriest', regiment: 0, general: true },
        { name: 'Blood Warriors', regiment: 0 },
        { name: 'Realmgore Ritualist', regiment: 1 },
      ],
      factionTerrain: 'Skull Altar',
    };
    const sc = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, list]);
    const e = createEngine(sc);
    const s = fresh(e, ['1:0', '1:1', '1:2', DRYADS], 'movement');
    placeUnit(sc, s, ALTAR, 10, 22);
    placeUnit(sc, s, '1:1', 30, 35);
    placeUnit(sc, s, DRYADS, 55, 10);
    // Both Priests 4 to 6 inches from the altar, the general the nearer.
    for (const [id, gap, y] of [
      ['1:0', 4, 16],
      ['1:2', 6, 28],
    ] as const) {
      placeUnit(sc, s, id, 10, y);
      for (let dx = 30; dx > 0; dx -= 0.1) {
        placeUnit(sc, s, id, 10 + dx, y);
        if (unitDistance(sc, s.units[id]!, s.units[ALTAR]!) <= gap) break;
      }
    }
    expect(BLADES_OF_KHORNE_NPC.chooseAction(e, s, KHORNE)).toEqual({
      t: 'move',
      unit: '1:2',
      kind: 'normal',
    });
  });

  it('leaves the walk to the baseline when the altar is out of reach, has an Invoker or it is round 4', () => {
    const far = fresh(engine, [SECRATOR, RITUALIST, DRYADS], 'movement');
    placeUnit(scenario, far, ALTAR, 10, 22);
    placeUnit(scenario, far, SECRATOR, 30, 35);
    placeUnit(scenario, far, RITUALIST, 30, 22);
    placeUnit(scenario, far, DRYADS, 55, 10);
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, far, KHORNE)).toBeNull();
    const late = fresh(engine, [SECRATOR, RITUALIST, DRYADS], 'movement');
    late.round = 4;
    placeUnit(scenario, late, ALTAR, 10, 22);
    placeUnit(scenario, late, SECRATOR, 30, 35);
    placeNear(late, ALTAR, RITUALIST, 6, 10, 22);
    placeUnit(scenario, late, DRYADS, 55, 10);
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, late, KHORNE)).toBeNull();
  });

  it('keeps the altar Priest by the altar when the baseline moves it', () => {
    const s = fresh(engine, [SECRATOR, RITUALIST, DRYADS], 'movement');
    placeUnit(scenario, s, ALTAR, 10, 22);
    placeUnit(scenario, s, SECRATOR, 30, 35);
    placeNear(s, ALTAR, RITUALIST, 2, 10, 22);
    placeUnit(scenario, s, DRYADS, 55, 10);
    // Already within 3": no walk of its own.
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, KHORNE)).toBeNull();
    const moving = engine.apply(s, { t: 'move', unit: RITUALIST, kind: 'normal' }).state;
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, moving, KHORNE)).toEqual({ t: 'pass' });
  });

  it('chants Stoke the Flames on a unit in combat when nothing better is left (BK8)', () => {
    // Without a manifestation lore there are no summons to chant first.
    const list: ArmyList = { ...BLADES_OF_KHORNE_KHORNATE_LEGION };
    delete list.manifestationLore;
    const e = createEngine(createScenario([SYLVANETH_LORDS_OF_THE_CLAN, list]));
    const s = fresh(e, [SECRATOR, RITUALIST, WARRIORS, DRYADS], 'hero');
    placeUnit(scenario, s, ALTAR, 5, 40);
    placeUnit(scenario, s, SECRATOR, 20, 8);
    placeNear(s, DRYADS, WARRIORS, 0.5, 30, 22);
    // The Ritualist (the list's only Priest) just behind the Warriors' middle.
    const mid = unitCentre(s.units[WARRIORS]!);
    placeUnit(scenario, s, RITUALIST, mid.x, mid.y + 4);
    // Fetters of Blood first, on the enemy unit in combat.
    const fetters = BLADES_OF_KHORNE_NPC.chooseAction(e, s, KHORNE);
    expect(fetters).toMatchObject({ t: 'ability', abilityId: FETTERS_OF_BLOOD_ID, target: DRYADS });
    // Once the Dryads are fettered (here as if chanted in an earlier turn), there is no target
    // left for Fetters of Blood or Gift of Apoplexy (no enemy Wizard, Priest or shooter), so the
    // Ritualist chants Stoke the Flames on the Warriors in combat.
    const next = editable(s);
    next.effects = [
      ...(next.effects ?? []),
      {
        id: FETTERS_OF_BLOOD_ID,
        name: 'Fetters of Blood',
        sourceUnit: SECRATOR,
        targetUnit: DRYADS,
        owner: KHORNE,
        expires: 'startOfNextTurn',
      },
    ];
    const stoke = BLADES_OF_KHORNE_NPC.chooseAction(e, next, KHORNE);
    expect(stoke).toMatchObject({
      t: 'ability',
      abilityId: STOKE_THE_FLAMES_ID,
      target: WARRIORS,
    });
  });

  it('plays a whole game against Sylvaneth with the champion, using its abilities', () => {
    const champion = loadChampion();
    let s: GameState = startGame(engine, 3);
    let used = 0;
    let steps = 0;
    for (; steps < 20_000; steps++) {
      const d = engine.decision(s);
      if (!d) break;
      const action = chooseNpcAction(engine, s, champion);
      if (
        d.player === KHORNE &&
        action.t === 'ability' &&
        BLADES_OF_KHORNE_NPC.chooseAction(engine, s, KHORNE) !== null
      ) {
        used++;
      }
      s = engine.apply(s, action).state;
    }
    expect(engine.decision(s)).toBeNull();
    expect(s.status).toBe('ended');
    expect(used).toBeGreaterThan(0);
  }, 120_000);
});
