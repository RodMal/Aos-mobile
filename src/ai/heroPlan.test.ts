import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  unitDistance,
  type GameState,
  type UnitId,
} from '../engine/index.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  passTo,
  placeUnit,
  startGame,
} from '../engine/test-helpers.js';
import { chooseAction } from './baseline.js';
import { createTurnBudget } from './budget.js';
import { championAction } from './champion.js';
import { chooseNpcWithBudget, loadChampion, type NpcConfig } from './index.js';
import { CELESTIAL_DOOM_ID } from './seraphonMagic.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);

const heroOnly = (extra: Partial<NpcConfig> = {}): NpcConfig => ({
  ...loadChampion(),
  features: { heroPhase: true },
  ...extra,
  priors: {
    ...loadChampion().priors,
    heroMagicMargin: 0,
    heroCommandMargin: 0,
    heroMargin: 0,
    ...(extra.priors ?? {}),
  },
});

function heroState(spots: Record<UnitId, [number, number]>, active: 0 | 1 = 0, cp = 4): GameState {
  let s = editable(startGame(engine, 1));
  if (active === 1) {
    // Advance through player 0's turn to player 1's hero phase.
    s = passTo(engine, s, 'end');
    while (engine.decision(s) && s.active === 0) {
      s = engine.apply(s, { t: 'pass' }).state;
    }
    s = editable(s);
    while (engine.decision(s)?.kind !== 'main') {
      s = engine.apply(s, chooseAction(engine, s)).state;
    }
    s = editable(s);
  }
  keepOnly(s, Object.keys(spots));
  for (const [id, [x, y]] of Object.entries(spots)) placeUnit(scenario, s, id, x, y);
  s.players[0].cp = cp;
  s.players[1].cp = cp;
  s.stack = [];
  s.phase = 'hero';
  return s;
}

describe('hero phase, commands and reactions planning (M5j)', () => {
  it('spell target: aims Comet’s Call at a 10-model unit rather than a 1-model hero worth more points', () => {
    // Skink Starseer (1:6, Wizard 1) within 18" of both Spirit of Durthu (0:2, 330 pts, 1 model)
    // and Dryads (0:6, 100 pts, 10 models). Comet's Call rolls 1 D6 per living model (5+ = 1
    // mortal): baseline picks Durthu by points, search picks Dryads for ~10x more mortal damage.
    const s = heroState({ '1:6': [18, 20], '0:2': [33, 18], '0:6': [33, 24] }, 1);
    s.players[1].spellsAttempted = [
      '1b29-60f4-48d2-a6bb',
      '1f2c-ca29-2c5b-24ba',
      'ee70-f212-c079-a752',
      '36e0-4b94-aeb-67ac',
      '6086-ce9b-38be-28b2',
      '2209-9b15-d3f-15ed',
    ];
    s.units['1:6']!.abilitiesUsed = ['e0c2-6f59-3b19-9e51'];
    const base = chooseAction(engine, s);
    const act = championAction(engine, s, heroOnly({ priors: { heroSamples: 6 } }));
    expect(base).toMatchObject({ t: 'ability', abilityId: '78d-5a7e-a6c9-7674', target: '0:2' });
    expect(act).toMatchObject({ t: 'ability', abilityId: '78d-5a7e-a6c9-7674', target: '0:6' });
  });

  it('prayer target: chants Song Of War on the unit in combat rather than an unengaged higher-points unit', () => {
    // Warsong Revenant (0:5, Priest 1) near both Durthu (0:2, out of reach of enemies) and Dryads
    // (0:6, in combat with Saurus Warriors 1:5). Isolate Song Of War (1b5b-a2e8-6dd3-17fb).
    const s = heroState({ '0:5': [22, 20], '0:2': [12, 20], '0:6': [31, 20], '1:5': [33.5, 20] });
    // Bank enough ritual points so Song Of War answers reliably on forked dice.
    s.units['0:5']!.ritualPoints = 5;
    // Mark all spells, summons and other prayers as used so only Song Of War is available.
    s.players[0].spellsAttempted = [
      '4ea1-b08a-3684-8d35',
      '77cf-59bd-fc8e-f6c7',
      'b4bf-ef71-9dfe-e837',
      'a924-fd6e-9278-4d4c',
      '678b-96e1-66bb-1de8',
      'c402-d205-c59f-e84b',
      'd4da-e543-192d-84ae',
      '4c37-4bd5-f9d5-170a',
    ];
    s.units['0:5']!.abilitiesUsed = ['97df-e136-9fb4-5aca', 'a865-102f-ce95-480c'];
    const base = chooseAction(engine, s);
    const act = championAction(engine, s, heroOnly({ priors: { heroSamples: 4 } }));
    expect(base).toMatchObject({ t: 'ability', abilityId: '1b5b-a2e8-6dd3-17fb', target: '0:2' });
    expect(act).toMatchObject({ t: 'ability', abilityId: '1b5b-a2e8-6dd3-17fb', target: '0:6' });
  });

  it('cast order: casts Celestial Doom before mortal-wound spells against a warded target', () => {
    // Give Durthu (0:2) a 4+ ward via a local scenario copy so stripping the ward before Kroak's
    // three Celestial Deliverance casts doubles the mortal damage.
    const sc = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
    const durthuProfileId = startGame(engine, 1).units['0:2']!.profileId;
    sc.profiles[durthuProfileId] = { ...sc.profiles[durthuProfileId]!, ward: 4 };
    const e = createEngine(sc);
    let s = editable(startGame(e, 1));
    s = passTo(e, s, 'end');
    while (e.decision(s) && s.active === 0) s = e.apply(s, { t: 'pass' }).state;
    s = editable(s);
    while (e.decision(s)?.kind !== 'main') s = e.apply(s, chooseAction(e, s)).state;
    s = editable(s);
    keepOnly(s, ['1:0', '1:6', '0:2']);
    placeUnit(sc, s, '1:0', 18, 20);
    placeUnit(sc, s, '1:6', 18, 24);
    placeUnit(sc, s, '0:2', 33, 20);
    s.stack = [];
    s.phase = 'hero';
    s.players[1].spellsAttempted = [
      '1b29-60f4-48d2-a6bb',
      '1f2c-ca29-2c5b-24ba',
      'ee70-f212-c079-a752',
      '36e0-4b94-aeb-67ac',
      '6086-ce9b-38be-28b2',
      '78d-5a7e-a6c9-7674',
    ];
    s.units['1:0']!.abilitiesUsed = ['e0c2-6f59-3b19-9e51'];
    s.units['1:6']!.abilitiesUsed = ['e0c2-6f59-3b19-9e51'];
    const act = championAction(e, s, heroOnly({ priors: { heroSamples: 6 } }));
    expect(act).toMatchObject({ t: 'ability', abilityId: CELESTIAL_DOOM_ID, target: '0:2' });
  });

  it('manifestation summon: summons a high-value manifestation and never summons Malevolent Maelstrom', () => {
    // Lord Kroak (1:0) with only Morbid Conjuration summons available (all lore spells spent),
    // enemy 25" away. Must summon a valid manifestation and never Malevolent Maelstrom (I130).
    const s = heroState({ '1:0': [18, 20], '0:6': [42, 20] }, 1);
    s.players[1].spellsAttempted = [
      '78d-5a7e-a6c9-7674',
      '2209-9b15-d3f-15ed',
      '6086-ce9b-38be-28b2',
      'e0c2-6f59-3b19-9e51',
    ];
    // Banish / repeat spells: keep Kroak out of 18" of enemy so only summons are available.
    const act = championAction(engine, s, heroOnly({ priors: { heroSamples: 3 } }));
    expect(act.t).toBe('ability');
    if (act.t === 'ability') {
      expect(act.abilityId).not.toBe('1f2c-ca29-2c5b-24ba'); // Malevolent Maelstrom off (I130)
      expect([
        '1b29-60f4-48d2-a6bb', // Purple Sun
        'ee70-f212-c079-a752', // Soulsnare Shackles
        '36e0-4b94-aeb-67ac', // Suffocating Gravetide
      ]).toContain(act.abilityId);
    }
  });

  it('rally: spends even the last CP to rally a heavily damaged high-value hero', () => {
    // Spirit of Durthu (0:2, 330 pts, 14 wounds) damaged by 10 wounds, not in combat, with only
    // 1 CP (baseline refuses rally below SPARE_CP = 2).
    const s = heroState({ '0:2': [15, 20], '1:5': [45, 20] }, 0, 1);
    s.units['0:2']!.damage = 10;
    const base = chooseAction(engine, s);
    const act = championAction(engine, s, heroOnly({ priors: { cpValue: 0.3, heroSamples: 4 } }));
    expect(base).toEqual({ t: 'pass' });
    expect(act).toEqual({ t: 'command', command: 'rally', unit: '0:2' });
  });

  it('all-out attack: spends the last CP on All-out Attack in combat when damage gain beats cpValue', () => {
    // Spirit of Durthu (0:2) in combat with Kroxigor (1:1), 1 CP in hand (baseline skips AoA at
    // 1 CP due to SPARE_CP = 2).
    const s = heroState({ '0:2': [20, 20], '1:1': [22.5, 20] }, 0, 1);
    let c = enterCombat(engine, s);
    // Advance to fightPick and declare Durthu fighting, then pile-in to reach `targets`.
    while (engine.decision(c)?.kind === 'reaction') c = engine.apply(c, { t: 'pass' }).state;
    c = engine.apply(c, { t: 'fight', unit: '0:2' }).state;
    if (engine.decision(c)?.kind === 'place') c = engine.apply(c, { t: 'pass' }).state;
    // Mark Kroxigor as already fought so -1 save strike-back doesn't confound the AoA gain.
    const edited = editable(c);
    edited.units['1:1']!.fought = true;
    expect(engine.decision(edited)?.kind).toBe('targets');

    const base = chooseAction(engine, edited);
    const act = championAction(
      engine,
      edited,
      heroOnly({ priors: { cpValue: 0.1, heroAttackSamples: 6 } }),
    );
    expect(base).toMatchObject({ t: 'targets' });
    expect(base.t === 'targets' && base.allOutAttack).toBeFalsy();
    expect(act).toMatchObject({ t: 'targets', allOutAttack: true });
  });

  it('all-out defence: uses All-out Defence at 1 CP against heavy incoming attacks', () => {
    // Kroxigor (1:1) attacking Alarielle (0:0), who has 1 CP (baseline skips AoD below 2 CP).
    const s = heroState({ '0:0': [20, 20], '1:1': [23, 20] }, 1, 1);
    let c = enterCombat(engine, s);
    while (engine.decision(c)?.kind === 'reaction') c = engine.apply(c, { t: 'pass' }).state;
    c = engine.apply(c, { t: 'fight', unit: '1:1' }).state;
    if (engine.decision(c)?.kind === 'place') c = engine.apply(c, { t: 'pass' }).state;
    // Declare Kroxigor's full melee attacks against Alarielle -> opens All-out Defence reaction!
    const atk = chooseAction(engine, c);
    c = engine.apply(c, atk).state;
    const d = engine.decision(c);
    expect(d?.kind).toBe('reaction');
    if (d?.kind === 'reaction') {
      expect(d.options.some((o) => o.command === 'allOutDefence')).toBe(true);
    }
    const base = chooseAction(engine, c);
    const act = championAction(
      engine,
      c,
      heroOnly({ priors: { cpValue: 0.1, heroDefenseSamples: 6 } }),
    );
    expect(base).toEqual({ t: 'pass' });
    expect(act).toEqual({ t: 'command', command: 'allOutDefence', unit: '0:0' });
  });

  it('counter-charge: declines wasting 2 CP counter-charging a fragile wizard from far away', () => {
    // Player 0 ends charge phase -> Player 1 (Seraphon) offered Counter-charge with Lord Kroak
    // (1:0, 450 pts) 11" away from Spirit of Durthu (0:2). Baseline counter-charges Kroak!
    const s = heroState({ '0:2': [20, 20], '1:0': [33, 20] }, 0, 2);
    const chargeEnd = passTo(engine, s, 'charge');
    const react = engine.apply(chargeEnd, { t: 'pass' }).state;
    const d = engine.decision(react);
    expect(d?.kind).toBe('reaction');
    if (d?.kind === 'reaction') {
      expect(d.options.some((o) => o.command === 'counterCharge')).toBe(true);
    }
    const base = chooseAction(engine, react);
    const act = championAction(
      engine,
      react,
      heroOnly({ priors: { cpValue: 0.3, heroChargeSamples: 4 } }),
    );
    expect(base).toEqual({ t: 'command', command: 'counterCharge', unit: '1:0' });
    expect(act).toEqual({ t: 'pass' });
  });

  it('redeploy: moves a threatened unit away from an approaching enemy charger', () => {
    // Player 0 ends movement phase with Durthu (0:2) 5" away from Lord Kroak (1:0).
    // Player 1 is offered Redeploy. Verify heroPlan chooses redeploy and places Kroak FURTHER away.
    const s = heroState({ '0:2': [20, 20], '1:0': [28, 20] }, 0, 2);
    const moveEnd = passTo(engine, s, 'movement');
    const react = engine.apply(moveEnd, { t: 'pass' }).state;
    const d = engine.decision(react);
    expect(d?.kind).toBe('reaction');
    const beforeGap = unitDistance(scenario, react.units['0:2']!, react.units['1:0']!);
    const act = championAction(
      engine,
      react,
      heroOnly({ priors: { cpValue: 0.05, heroSamples: 4 } }),
    );
    expect(act).toEqual({ t: 'command', command: 'redeploy', unit: '1:0' });
    const afterDecl = engine.apply(react, act).state;
    const placeDec = engine.decision(afterDecl);
    expect(placeDec?.kind).toBe('place');
    const placeAct = championAction(engine, afterDecl, heroOnly());
    const afterPlace = engine.apply(afterDecl, placeAct).state;
    const afterGap = unitDistance(scenario, afterPlace.units['0:2']!, afterPlace.units['1:0']!);
    expect(afterGap).toBeGreaterThan(beforeGap);
  });

  it('power through: spends the last CP at the end of turn 1 (before unused CP expire)', () => {
    // Spirit of Durthu (0:2, Health 14, charged=true) in combat with wounded Saurus Warriors
    // (1:5, Health 2) in turnIndex 1 end phase with 1 CP (baseline skips below SPARE_CP = 2).
    const s = heroState({ '0:2': [20, 20], '1:5': [23, 20] }, 0, 1);
    s.turnIndex = 1;
    s.phase = 'end';
    s.players[0].rageDice = 0; // isolate Power Through from Eruption of Fury
    s.units['0:2']!.charged = true;
    const base = chooseAction(engine, s);
    const act = championAction(engine, s, heroOnly({ priors: { cpValue: 0.3, heroSamples: 4 } }));
    expect(base).toEqual({ t: 'pass' });
    expect(act).toEqual({ t: 'command', command: 'powerThrough', unit: '0:2', target: '1:5' });
  });

  it('CP kept: compares spending against priors.cpValue (spends when low, keeps when high)', () => {
    // Spirit of Durthu (0:2) damaged by 8 wounds in turn 0 hero phase with 2 CP:
    // low cpValue -> Rally; high cpValue -> keep CP (pass).
    const s = heroState({ '0:2': [15, 20], '1:5': [45, 20] }, 0, 2);
    s.units['0:2']!.damage = 8;
    const spend = championAction(
      engine,
      s,
      heroOnly({ priors: { cpValue: 0.05, heroSamples: 4 } }),
    );
    const keep = championAction(engine, s, heroOnly({ priors: { cpValue: 5, heroSamples: 4 } }));
    expect(spend).toEqual({ t: 'command', command: 'rally', unit: '0:2' });
    expect(keep).toEqual({ t: 'pass' });
  });

  it('reaction choice: chooses between multiple offered start-of-combat reactions legally', () => {
    // Spirit of Durthu (0:2, Groundshaker) and Belthanos (0:1) in combat with Kroxigor (1:1)
    // and Dryads/Saurus (1:5): at start of combat, Durthu can Groundshaker the Kroxigor hammer
    // (1:1, 420 pts) rather than the weaker Saurus Warriors (1:5, 160 pts).
    const s = heroState({ '0:2': [20, 20], '1:1': [22.5, 20], '1:5': [17.5, 20] }, 0, 2);
    const c = enterCombat(engine, s);
    const d = engine.decision(c);
    expect(d?.kind).toBe('reaction');
    const act = championAction(engine, c, heroOnly({ priors: { heroSamples: 4 } }));
    expect(act).toMatchObject({ t: 'ability', unit: '0:2', target: '1:1' });
    expect(() => engine.apply(c, act)).not.toThrow();
  });

  it('switch off gives the exact same action as before', () => {
    const off: NpcConfig = {
      ...loadChampion(),
      features: { ...loadChampion().features, heroPhase: false },
    };
    const without: NpcConfig = { ...loadChampion() };
    delete without.features.heroPhase;
    let s = startGame(engine, 2);
    for (let i = 0; i < 200 && engine.decision(s); i++) {
      const a = championAction(engine, s, off);
      const b = championAction(engine, s, without);
      expect(a).toEqual(b);
      s = engine.apply(s, a).state;
    }
  }, 30_000); // up to 200 champion decisions, twice each

  it('never reads state.rng and never mutates the state it is given', () => {
    const on = heroOnly({ priors: { heroSamples: 2, nodes: 6 } });
    let s = startGame(engine, 3);
    let checked = 0;
    for (let i = 0; i < 4000 && engine.decision(s) && checked < 10; i++) {
      const d = engine.decision(s)!;
      if (
        (d.kind === 'main' &&
          (d.phase === 'hero' || d.phase === 'shooting' || d.phase === 'end')) ||
        d.kind === 'reaction' ||
        d.kind === 'targets'
      ) {
        const copy = JSON.parse(JSON.stringify(s)) as GameState;
        const a = championAction(engine, s, on);
        expect(s).toEqual(copy);
        expect(championAction(engine, { ...s, rng: s.rng ^ 0x5bd1e995 }, on)).toEqual(a);
        checked++;
      }
      s = engine.apply(s, chooseAction(engine, s)).state;
    }
    expect(checked).toBeGreaterThan(0);
  }, 60_000);

  it('counts every rollout step against the shared StepMeter / TurnBudget', () => {
    // Spirit of Durthu (0:2) damaged by 10 wounds in hero phase with 1 CP: searching rally vs pass
    // consumes nodes from the turn budget and respects a tight decision cap.
    const s = heroState({ '0:2': [15, 20], '1:5': [45, 20] }, 0, 1);
    s.units['0:2']!.damage = 10;
    const budget = createTurnBudget(6, 12);
    const { action, nodes } = chooseNpcWithBudget(
      engine,
      s,
      heroOnly({ priors: { cpValue: 0.3, heroSamples: 4 } }),
      budget,
    );
    expect(action).toEqual({ t: 'command', command: 'rally', unit: '0:2' });
    expect(nodes).toBeGreaterThan(0);
    expect(nodes).toBeLessThanOrEqual(6);
    expect(budget.remaining(s)).toBe(12 - nodes);
  });

  it('no casting near own Maelstrom (M5w2): skips spells within 12" and casts outside 12"', () => {
    const setupWithMaelstrom = (mx: number, my: number): GameState => {
      const s = heroState({ '1:0': [18, 20], '0:6': [42, 20] }, 1);
      const summoned = applyUntil(
        engine,
        s,
        { t: 'ability', unit: '1:0', abilityId: '1f2c-ca29-2c5b-24ba' },
        (r) => r.state.unitOrder.some((u) => u.endsWith('e699-49b7-d2b8-d5fc')),
      ).state;
      const placed = editable(engine.apply(summoned, chooseAction(engine, summoned)).state);
      const mid = placed.unitOrder.find((u) => u.endsWith('e699-49b7-d2b8-d5fc'))!;
      placeUnit(scenario, placed, '0:6', 30, 20);
      placeUnit(scenario, placed, mid, mx, my);
      placed.units['1:0']!.castsUsed = 0;
      placed.units['1:0']!.abilitiesUsed = [];
      placed.players[1].spellsAttempted = [];
      placed.stack = [];
      placed.phase = 'hero';
      placed.active = 1;
      return placed;
    };

    const near = setupWithMaelstrom(26, 20);
    const nearMid = near.unitOrder.find((u) => u.endsWith('e699-49b7-d2b8-d5fc'))!;
    expect(unitDistance(scenario, near.units['1:0']!, near.units[nearMid]!)).toBeLessThanOrEqual(
      12,
    );
    expect(championAction(engine, near, heroOnly())).toEqual({ t: 'pass' });

    const far = setupWithMaelstrom(38, 20);
    const farMid = far.unitOrder.find((u) => u.endsWith('e699-49b7-d2b8-d5fc'))!;
    expect(unitDistance(scenario, far.units['1:0']!, far.units[farMid]!)).toBeGreaterThan(12);
    expect(championAction(engine, far, heroOnly())).toMatchObject({ t: 'ability', unit: '1:0' });
  });
});
