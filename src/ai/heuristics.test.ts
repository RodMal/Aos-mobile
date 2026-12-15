import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { CHAMELEON_AMBUSH_ID } from '../engine/abilities/seraphon.js';
import {
  createEngine,
  createScenario,
  isFactionTerrainUnit,
  profileOf,
  unitCentre,
  unitDistance,
  type Action,
  type Engine,
  type GameState,
  type UnitId,
} from '../engine/index.js';
import { chameleonFrame } from '../engine/reserve.js';
import { editable, keepOnly, passTo, placeUnit, startGame } from '../engine/test-helpers.js';
import { evaluateBattleTactic } from '../rules/core/battleTactics.js';
import {
  BURNING_FOR_VENGEANCE_ID,
  FLANKING_FIRESTORM_ID,
  SIEGE_OF_ASHES_ID,
} from '../rules/core/tactics/shared.js';
import { movementCandidates } from './movementPlan.js';
import { bestAllocations, chooseAction } from './baseline.js';
import { championAction, searchPlan } from './champion.js';
import { nearHurtingEnemyTerrain } from './heuristics.js';
import { loadChampion, type NpcConfig } from './index.js';
import { chargePlacement, pileInPlacement } from './placement.js';
import { chameleonPlacement, npcChameleonAction } from './reserve.js';
import { seraphonGoal } from './seraphonPlan.js';

// Player 0 = Sylvaneth, Player 1 = Seraphon.
// Sylvaneth: 0:0 Alarielle, 0:1 Belthanos, 0:2 Durthu, 0:3 Drycha, 0:4 Spite-Revenants,
//            0:5 Warsong Revenant, 0:6 Dryads, 0:7 Dryads, 0:terrain Awakened Wyldwood.
// Seraphon:  1:0 Lord Kroak, 1:1 Kroxigor (6), 1:2 Sunblood Pack, 1:3 Saurus Guard,
//            1:4 Astrolith Bearer, 1:5 Saurus Warriors, 1:6 Skink Starseer,
//            1:7 Bastiladon, 1:8 Hunters, 1:9 Hunters, 1:terrain Realmshaper Engine.
const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);

const cfg = (features: Record<string, boolean>): NpcConfig => ({
  ...loadChampion(),
  priors: { ...loadChampion().priors, nodes: 6 },
  features,
});

function playMovementPhase(
  e: Engine,
  state: GameState,
  player: 0 | 1,
  choose: (s: GameState) => Action,
): GameState {
  let s = state;
  for (let i = 0; i < 60; i++) {
    const d = e.decision(s);
    if (!d || s.phase !== 'movement' || d.player !== player) return s;
    s = e.apply(s, choose(s)).state;
  }
  throw new Error('movement phase did not finish');
}

describe('G2 NPC behaviours (each behind its switch)', () => {
  // ─── 1. Targets: deprioritise enemy faction terrain ─────────────────────────

  it('1. deprioritiseTerrain: ranks enemy faction terrain last for attacks and pile-ins', () => {
    const s = editable(startGame(engine, 1));
    const wyldwoodId = Object.keys(s.units).find(
      (id) => s.units[id]!.owner === 0 && isFactionTerrainUnit(scenario, s.units[id]!),
    )!;
    keepOnly(s, ['1:1', '0:2', wyldwoodId]);
    // Place Durthu (3+ save) and Awakened Wyldwood (softer save, closer) both in combat with Kroxigor.
    placeUnit(scenario, s, '1:1', 30, 22);
    placeUnit(scenario, s, '0:2', 26, 22); // Durthu ~2" west
    placeUnit(scenario, s, wyldwoodId, 34, 22); // Wyldwood ~1.5" east

    const combat = passTo(engine, s, 'combat');
    // Without switch: raw expectedDamage hits the softer Wyldwood.
    const offAlloc = bestAllocations(engine, combat, combat.units['1:1']!, 'fight');
    expect(offAlloc.allocations.some((a) => a.target === wyldwoodId)).toBe(true);

    // With switch: attacks the real enemy unit (Durthu) instead of terrain.
    const onAlloc = bestAllocations(engine, combat, combat.units['1:1']!, 'fight', {
      deprioritiseTerrain: true,
    });
    expect(onAlloc.allocations.length).toBeGreaterThan(0);
    expect(onAlloc.allocations.every((a) => a.target === '0:2')).toBe(true);

    // Pile-in: when Wyldwood is closer than Durthu, switch ON piles towards Durthu, not Wyldwood.
    const pileState = editable(combat);
    placeUnit(scenario, pileState, '0:2', 23.5, 22);
    placeUnit(scenario, pileState, wyldwoodId, 34.5, 22);
    pileState.stack = [{ t: 'place', unit: '1:1', reason: 'pileIn', allowance: 3, dice: [] }];
    const pileOn = pileInPlacement(engine, pileState, '1:1', { deprioritiseTerrain: true })!;
    expect(pileOn).not.toBeNull();
    expect(engine.checkPlacement(pileState, pileOn)).toEqual([]);
    const movedX = pileOn.models.reduce((acc, m) => acc + m.x, 0) / pileOn.models.length;
    expect(movedX).toBeLessThan(unitCentre(pileState.units['1:1']!).x);

    // When NO real enemy unit is in reach, terrain is still attacked.
    const onlyTerrain = editable(combat);
    keepOnly(onlyTerrain, ['1:1', wyldwoodId]);
    const terrainAlloc = bestAllocations(engine, onlyTerrain, onlyTerrain.units['1:1']!, 'fight', {
      deprioritiseTerrain: true,
    });
    expect(terrainAlloc.allocations.length).toBeGreaterThan(0);
    expect(terrainAlloc.allocations.every((a) => a.target === wyldwoodId)).toBe(true);
  });

  // ─── 2. Charge placement: re-forming and obstacle routing ───────────────────

  it('2. smartCharge: succeeds around a blocking model where straight-line sliding fails', () => {
    const s = editable(startGame(engine, 1));
    // Kroxigor (6 models, 50mm bases) charging Dryads ~9" east, with a friendly Astrolith Bearer
    // sitting right on the straight line between them (blocking rigid ±20° slides).
    keepOnly(s, ['1:1', '1:4', '0:6']);
    placeUnit(scenario, s, '1:1', 16, 22);
    placeUnit(scenario, s, '1:4', 22.5, 22); // blocks straight path!
    placeUnit(scenario, s, '0:6', 28.5, 22);
    s.active = 1;
    s.phase = 'charge';
    s.stack = [{ t: 'place', unit: '1:1', reason: 'charge', allowance: 12, dice: [6, 6] }];

    // Baseline rigid straight-line slide fails because of the blocking model.
    expect(chargePlacement(engine, s, '1:1')).toBeNull();

    // smartCharge re-forms / routes around the blocking model and finds a legal charge placement!
    const smart = chargePlacement(engine, s, '1:1', { smartCharge: true });
    expect(smart).not.toBeNull();
    expect(engine.checkPlacement(s, smart!)).toEqual([]);
  });

  it('2b. smartCharge: succeeds around a tall terrain piece (spire) where straight-line sliding fails', () => {
    const s = editable(startGame(engine, 1));
    // Place Kroxigor just south-west of spire-e (x=53, y=17, 5x5) and Dryads north-west of it,
    // so straight-line sliding clips the spire (failing climb/overlap) while re-forming along the
    // open west side of the spire succeeds legally within 12".
    const spire = scenario.battlefield.terrain.find((t) => t.id === 'spire-e')!;
    const [sx, sy] = spire.centre;
    keepOnly(s, ['1:1', '0:6']);
    placeUnit(scenario, s, '1:1', sx - 3.2, sy + 4.8);
    placeUnit(scenario, s, '0:6', sx - 1.5, sy - 5.2);
    s.active = 1;
    s.phase = 'charge';
    s.stack = [{ t: 'place', unit: '1:1', reason: 'charge', allowance: 12, dice: [6, 6] }];

    expect(chargePlacement(engine, s, '1:1')).toBeNull();
    const smart = chargePlacement(engine, s, '1:1', { smartCharge: true });
    expect(smart).not.toBeNull();
    expect(engine.checkPlacement(s, smart!)).toEqual([]);
  });

  // ─── 3. Movement and objectives: battle tactics ─────────────────────────────

  it('3a. tacticMovement: plans Burning for Vengeance "Search Every Inch" across all 4 quarters', () => {
    const s = editable(startGame(engine, 1));
    // Sylvaneth has Burning for Vengeance on affray ("Search Every Inch").
    // Put 3 units already in NW, SW, NE quarters (>9" from centre 30,22), and Dryads near the
    // border of SE quarter so a move completes all 4 quarters. Keep enemy far away.
    keepOnly(s, ['0:4', '0:5', '0:6', '0:7', '1:0']);
    placeUnit(scenario, s, '0:4', 10, 8); // NW
    placeUnit(scenario, s, '0:5', 10, 36); // SW
    placeUnit(scenario, s, '0:7', 48, 8); // NE
    placeUnit(scenario, s, '0:6', 31, 31); // near SE border (within 9" or straddling x=30)
    placeUnit(scenario, s, '1:0', 55, 22);
    s.players[0].cp = 0;
    const mov = passTo(engine, s, 'movement');

    expect(evaluateBattleTactic(scenario, mov, 0, BURNING_FOR_VENGEANCE_ID, 'affray')).toBe(false);

    const withTactic = playMovementPhase(engine, mov, 0, (st) =>
      championAction(engine, st, cfg({ movement: true, tacticMovement: true })),
    );
    expect(evaluateBattleTactic(scenario, withTactic, 0, BURNING_FOR_VENGEANCE_ID, 'affray')).toBe(
      true,
    );
  });

  it('3b. tacticMovement: plans Siege of Ashes "Form a Wall" with two coordinating units', () => {
    const s = editable(startGame(engine, 1));
    // Player 1 (Seraphon) has Siege of Ashes on affray ("Form a Wall"):
    // 2+ units wholly outside friendly territory (Side A: x>=30, y in 11..33), wholly within 6"
    // of friendly territory (x in 24..30), and within 3" of each other.
    keepOnly(s, ['1:4', '1:6', '0:0']);
    placeUnit(scenario, s, '1:4', 31.5, 20); // Astrolith Bearer just inside friendly territory
    placeUnit(scenario, s, '1:6', 31.5, 24); // Skink Starseer just inside friendly territory
    placeUnit(scenario, s, '0:0', 8, 22); // Enemy far west
    s.active = 1;
    s.phase = 'movement';
    s.stack = [];
    s.players[1].cp = 0;

    expect(evaluateBattleTactic(scenario, s, 1, SIEGE_OF_ASHES_ID, 'affray')).toBe(false);

    const withTactic = playMovementPhase(engine, s, 1, (st) =>
      championAction(engine, st, cfg({ movement: true, tacticMovement: true })),
    );
    expect(evaluateBattleTactic(scenario, withTactic, 1, SIEGE_OF_ASHES_ID, 'affray')).toBe(true);
  });

  // ─── 4. Exposure: protect the main hammer in turn 1 ─────────────────────────

  it('4. protectHammer: holds Kroxigor hammer back in turn 1 when multiple Monsters can reach it unscreened', () => {
    const s = editable(startGame(engine, 1));
    // Round 1, Seraphon's Kroxigor alone facing Alarielle + Belthanos + Durthu in range of advancing.
    keepOnly(s, ['1:1', '0:0', '0:1', '0:2']);
    // At 43" (not 42"): the Kroxigor's Move is 6" in the 2026 battletome, and one inch nearer it
    // could charge this turn, when holding back no longer applies.
    placeUnit(scenario, s, '1:1', 43, 22);
    placeUnit(scenario, s, '0:0', 22, 18); // Alarielle (Move 14)
    placeUnit(scenario, s, '0:1', 22, 22); // Belthanos (Move 12 + 2 War-horn = 14)
    placeUnit(scenario, s, '0:2', 24, 26); // Durthu (Move 6 + shooting 12)
    s.round = 1;
    s.active = 1;
    s.phase = 'movement';
    s.stack = [];

    // Switch OFF: hammer walks forward alone toward the Monsters.
    const offGoal = seraphonGoal(scenario, s, s.units['1:1']!);
    expect(offGoal).not.toBeNull();
    expect(offGoal!.x).toBeLessThan(43);

    // Switch ON: hammer refuses to advance alone into the multi-Monster kill zone (holds or steps back).
    const onGoal = seraphonGoal(scenario, s, s.units['1:1']!, { protectHammer: true });
    expect(onGoal === null || (onGoal !== undefined && onGoal.x >= 43)).toBe(true);
  });

  // ─── 5. Threat focus: focus teleport-away threats (Belthanos) ───────────────

  it('5. focusTeleporters: focuses Belthanos (Huntmaster Strike) over a softer adjacent unit', () => {
    const s = editable(startGame(engine, 1));
    // Kroxigor in combat with both Belthanos (3+ save, Huntmaster's Strike, charged) and
    // Spite-Revenants (5+ save, higher raw expectedDamage).
    keepOnly(s, ['1:1', '0:1', '0:4']);
    placeUnit(scenario, s, '1:1', 30, 22);
    placeUnit(scenario, s, '0:1', 27.5, 22); // Belthanos
    placeUnit(scenario, s, '0:4', 32.5, 22); // Spite-Revenants
    s.units['0:1']!.charged = true;
    const combat = passTo(engine, s, 'combat');

    const offAlloc = bestAllocations(engine, combat, combat.units['1:1']!, 'fight');
    expect(offAlloc.allocations.every((a) => a.target === '0:4')).toBe(true);

    const onAlloc = bestAllocations(engine, combat, combat.units['1:1']!, 'fight', {
      focusTeleporters: true,
    });
    expect(onAlloc.allocations.every((a) => a.target === '0:1')).toBe(true);
  });

  // ─── 6. Lone heroes: support heroes don't charge alone into lethal units ────

  it('6. safeHeroes: Starseer, Astrolith and Warsong Revenant do not charge alone into lethal units', () => {
    // Seraphon support heroes (Starseer, Astrolith): champion's chargePlan offers them as
    // charge candidates when safeHeroes is off, and excludes them when safeHeroes is on.
    for (const heroId of ['1:6', '1:4'] as UnitId[]) {
      const s = editable(startGame(engine, 1));
      keepOnly(s, [heroId, '0:2']); // Starseer or Astrolith alone vs Spirit of Durthu
      placeUnit(scenario, s, heroId, 30, 22);
      placeUnit(scenario, s, '0:2', 22, 22); // ~4.9" away, out of combat and within CHARGE_GAP
      s.active = 1;
      s.phase = 'charge';
      s.stack = [];

      const offPlan = searchPlan(engine, s, cfg({ charges: true }), { t: 'pass' });
      expect(offPlan?.candidates.some((a) => a.t === 'charge' && a.unit === heroId)).toBe(true);

      const onPlan = searchPlan(engine, s, cfg({ charges: true, safeHeroes: true }), { t: 'pass' });
      expect(onPlan?.candidates.some((a) => a.t === 'charge' && a.unit === heroId)).toBe(false);
      expect(championAction(engine, s, cfg({ charges: true, safeHeroes: true }))).toEqual({
        t: 'pass',
      });
    }

    // Non-Seraphon support hero (Warsong Revenant vs Kroxigor): baseline charges when safeHeroes
    // is off, and passes when safeHeroes is on.
    const w = editable(startGame(engine, 1));
    keepOnly(w, ['0:5', '1:1']);
    placeUnit(scenario, w, '0:5', 20, 22);
    placeUnit(scenario, w, '1:1', 31, 22);
    w.active = 0;
    w.phase = 'charge';
    w.stack = [];
    expect(chooseAction(engine, w)).toEqual({ t: 'charge', unit: '0:5' });
    expect(chooseAction(engine, w, { safeHeroes: true })).toEqual({ t: 'pass' });
  });

  // ─── 7. Ambush: earlier arrival & avoiding Vengeful Forest Spirits ──────────

  it('7a. smartAmbush: Hidden Hunters arrive in round 1 when a good spot exists', () => {
    const s = editable(startGame(engine, 1));
    keepOnly(s, ['1:8', '0:0']);
    Object.assign(s.units['1:8']!, { status: 'reserve', inAmbush: true });
    placeUnit(scenario, s, '0:0', 10, 22);
    s.round = 1;
    s.active = 1;
    s.phase = 'movement';
    s.stack = [];

    // Switch OFF: waits until round 2+.
    expect(npcChameleonAction(engine, s, 1)).toBeNull();

    // Switch ON: comes in on round 1 onto an unheld objective.
    const act = npcChameleonAction(engine, s, 1, { smartAmbush: true });
    expect(act).toEqual({ t: 'ability', unit: '1:8', abilityId: CHAMELEON_AMBUSH_ID });
  });

  it('7b. smartAmbush: never sets up within 3" of an enemy Awakened Wyldwood (Vengeful Forest Spirits)', () => {
    const s = editable(startGame(engine, 1));
    const wyldwoodId = Object.keys(s.units).find(
      (id) => s.units[id]!.owner === 0 && isFactionTerrainUnit(scenario, s.units[id]!),
    )!;
    keepOnly(s, ['1:8', '0:0', wyldwoodId]);
    Object.assign(s.units['1:8']!, { status: 'reserve', inAmbush: true });
    // Put enemy Wyldwood right next to the central objective (30, 22), enemy Alarielle far away.
    placeUnit(scenario, s, wyldwoodId, 30, 22);
    placeUnit(scenario, s, '0:0', 8, 8);
    // Mark all other objectives as already held by player 1 so central objective is the wanted one.
    for (const o of s.objectives) {
      o.controller = o.id === 'center' ? 0 : 1;
    }
    s.round = 2;
    s.active = 1;
    s.phase = 'movement';
    s.stack = [chameleonFrame('1:8')];

    const smart = chameleonPlacement(engine, s, s.units['1:8']!, false, { smartAmbush: true });
    expect(smart).not.toBeNull();
    expect(engine.checkPlacement(s, smart!)).toEqual([]);
    expect(nearHurtingEnemyTerrain(scenario, s, s.units['1:8']!, smart!)).toBe(false);
    const after = engine.apply(s, { t: 'place', placement: smart! }).state;
    expect(unitDistance(scenario, after.units['1:8']!, after.units[wyldwoodId]!)).toBeGreaterThan(
      3,
    );
  });

  // ─── 8. CP spending: no Magical Intervention on low-odds banishes ───────────

  it('8. smartIntervention: skips Magical Intervention when only a low-odds banish is available, allows high-odds banish', () => {
    const s = editable(startGame(engine, 1));
    // Place Starseer (0 banish bonus) and an enemy manifestation (banishment 7+ -> 58.3% < 65%).
    // Put an own Maelstrom within 12" of Starseer (or out of spell range) so banish is the only option.
    keepOnly(s, ['1:6', '0:0']);
    placeUnit(scenario, s, '1:6', 50, 22);
    placeUnit(scenario, s, '0:0', 6, 22); // Alarielle 44" away (out of all Starseer spell ranges)
    // Add an enemy Aethervoid Pendulum (banishment 7+) 20" from Starseer (within 30" banish range).
    const pendWs = 'fcb6-ae80-2e58-aadb';
    const pendProfile = scenario.profiles[pendWs]!;
    const pendId = `m:0:${pendWs}`;
    s.units[pendId] = {
      id: pendId,
      owner: 0,
      profileId: pendWs,
      name: pendProfile.name,
      armyIndex: -1,
      models: [{ x: 32, y: 22, rot: 0, alive: true }],
      damage: 0,
      status: 'battlefield',
      moved: null,
      charged: false,
      shot: false,
      fought: false,
      chargeDeclared: false,
      commandUsed: null,
      allOutAttack: false,
      isManifestation: true,
    };
    s.unitOrder = [...s.unitOrder, pendId];
    // Prevent Starseer from summoning manifestations by filling its own spellsAttempted or keeping
    // enemy Alarielle/pendulum within 9" of caster? Simpler: mark all spells/summons as attempted.
    const army = scenario.armies[1];
    s.players[1].spellsAttempted = [
      ...(army.spellLore?.abilities.map((a) => a.id) ?? []),
      ...(army.manifestationLore?.summons?.map((m) => m.abilityId) ?? []),
      ...profileOf(scenario, s.units['1:6']!).abilities.map((a) => a.id),
    ];
    s.players[1].cp = 4;
    s.active = 0;
    s.phase = 'hero';
    s.stack = [
      {
        t: 'reaction',
        player: 1,
        trigger: 'phase:hero',
        options: [{ command: 'magicalIntervention', unit: '1:6', cost: 1 }],
      },
    ];

    // Switch OFF: baseline spends CP on Magical Intervention for the 58.3% banish.
    expect(chooseAction(engine, s)).toEqual({
      t: 'command',
      command: 'magicalIntervention',
      unit: '1:6',
    });

    // Switch ON: both baseline and heroPlan pass instead of spending CP on a low-odds banish!
    expect(chooseAction(engine, s, { smartIntervention: true })).toEqual({ t: 'pass' });
    expect(championAction(engine, s, cfg({ heroPhase: true, smartIntervention: true }))).toEqual({
      t: 'pass',
    });

    // Contrast: Lord Kroak (+1 to banish -> 6+ = 72.2% >= 65%) IS allowed to intervene!
    const kroakState = editable(s);
    kroakState.units['1:0']!.status = 'battlefield';
    placeUnit(scenario, kroakState, '1:0', 50, 28);
    kroakState.stack = [
      {
        t: 'reaction',
        player: 1,
        trigger: 'phase:hero',
        options: [{ command: 'magicalIntervention', unit: '1:0', cost: 1 }],
      },
    ];
    expect(chooseAction(engine, kroakState, { smartIntervention: true })).toEqual({
      t: 'command',
      command: 'magicalIntervention',
      unit: '1:0',
    });
  });
});

describe('G2 follow-up switches (champion v4)', () => {
  /** Seraphon's movement phase with only the listed units, at the given spots. */
  function seraphonMovement(spots: Record<UnitId, [number, number]>): GameState {
    const s = editable(startGame(engine, 1));
    keepOnly(s, Object.keys(spots));
    for (const [id, [x, y]] of Object.entries(spots)) placeUnit(scenario, s, id, x, y);
    s.active = 1;
    s.phase = 'movement';
    s.stack = [];
    s.players[1].cp = 0;
    return s;
  }

  it('tacticSpots: offers Siege of Ashes wall spots beside each other near the units', () => {
    // Astrolith Bearer and Starseer by the southern notch of Seraphon territory (x >= 45 for
    // y > 33). G2's four strip anchors are far away; with the switch each gets a strip spot in
    // a normal move, and the two spots together form the wall.
    const s = seraphonMovement({ '1:4': [48, 40], '1:6': [48, 36.5], '0:0': [8, 8] });
    const base = { movement: true, tacticMovement: true };
    const near = (features: Record<string, boolean>, unit: string) =>
      movementCandidates(engine, s, cfg(features), 1).filter(
        (c) => c.unit === unit && c.why === 'tactic' && c.kind === 'normal',
      );
    expect(near(base, '1:4')).toEqual([]);
    expect(near(base, '1:6')).toEqual([]);
    const on = { ...base, tacticSpots: true };
    const a = near(on, '1:4');
    const b = near(on, '1:6');
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    const wall = editable(s);
    placeUnit(scenario, wall, '1:4', a[0]!.at.x, a[0]!.at.y);
    placeUnit(scenario, wall, '1:6', b[0]!.at.x, b[0]!.at.y);
    expect(evaluateBattleTactic(scenario, s, 1, SIEGE_OF_ASHES_ID, 'affray')).toBe(false);
    expect(evaluateBattleTactic(scenario, wall, 1, SIEGE_OF_ASHES_ID, 'affray')).toBe(true);
  });

  it('tacticSpots: contests flank objectives from their far side for Ambuscade', () => {
    // Sylvaneth (Flanking Firestorm on affray) hold the northern and southern objectives
    // (5.5" from their territory). Standing on the far side of each, more than 6" from home,
    // scores Ambuscade.
    const s = editable(startGame(engine, 1));
    keepOnly(s, ['0:4', '0:5', '1:0']);
    placeUnit(scenario, s, '0:5', 27, 6); // Warsong Revenant on sun-seekers (30, 5.5)
    placeUnit(scenario, s, '0:4', 27, 37); // Spite-Revenants on heldenhain (30, 38.5)
    placeUnit(scenario, s, '1:0', 55, 30);
    s.objectives.find((o) => o.id === 'sun-seekers')!.controller = 0;
    s.objectives.find((o) => o.id === 'heldenhain')!.controller = 0;
    s.players[0].cp = 0;
    const mov = passTo(engine, s, 'movement');
    expect(evaluateBattleTactic(scenario, mov, 0, FLANKING_FIRESTORM_ID, 'affray')).toBe(false);
    const base = { movement: true, tacticMovement: true };
    const off = playMovementPhase(engine, mov, 0, (st) => championAction(engine, st, cfg(base)));
    expect(evaluateBattleTactic(scenario, off, 0, FLANKING_FIRESTORM_ID, 'affray')).toBe(false);
    const on = playMovementPhase(engine, mov, 0, (st) =>
      championAction(engine, st, cfg({ ...base, tacticSpots: true })),
    );
    expect(evaluateBattleTactic(scenario, on, 0, FLANKING_FIRESTORM_ID, 'affray')).toBe(true);
  });

  it('seraphonPlanner: units the Seraphon plan moves get the planner candidates too', () => {
    // A Saurus anvil on the home objective, not yet the army's: the plan parks it there.
    const s = seraphonMovement({ '1:5': [45, 22], '1:8': [50, 30], '0:6': [24, 30] });
    const shipped = { movement: true, tacticMovement: true };
    const units = (features: Record<string, boolean>) =>
      new Set(movementCandidates(engine, s, cfg(features), 1).map((c) => c.unit));
    const counts = (features: Record<string, boolean>) =>
      movementCandidates(engine, s, cfg(features), 1).filter((c) => c.unit === '1:5').length;
    expect(units(shipped).has('1:5')).toBe(true);
    expect(counts(shipped)).toBe(1);
    expect(counts({ ...shipped, seraphonPlanner: true })).toBeGreaterThan(1);
  });
});
