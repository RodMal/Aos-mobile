/** M5x: the Carnosaur and Seraphon reaction switches (`bloodFrenzy`, `doomedRage`, `powerThroughTag`). */
import { describe, expect, it } from 'vitest';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../data/lists.js';
import { BLOOD_FRENZY_ID } from '../engine/abilities/seraphon.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import {
  editable,
  enterCombat,
  keepOnly,
  passTo,
  placeUnit,
  startGame,
} from '../engine/test-helpers.js';
import { SERAPHON_SUNCLAW_STARHOST } from '../data/lists.js';
import { championAction } from './champion.js';
import { chooseAction, eruptionAction } from './baseline.js';
import { behaviourOpts } from './heuristics.js';
import { loadChampion } from './index.js';

const FIXTURE: ArmyList = {
  id: 'm5x-fixture',
  title: 'M5x fixture',
  faction: 'seraphon',
  formation: 'Sunclaw Starhost',
  spellLore: 'Lore of Celestial Manipulation',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: [
    { name: 'Saurus Oldblood on Carnosaur', regiment: 0, general: true },
    { name: 'Saurus Warriors', regiment: 1 },
  ],
  placeholder: true,
};
const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, FIXTURE]);
const engine = createEngine(scenario);
const ALARIELLE = '0:0';
const OLDBLOOD = '1:0';

const on = (name: string) => behaviourOpts({ ...loadChampion(), features: { [name]: true } });

describe('M5x switches', () => {
  it('are off in a config that does not set them', () => {
    const o = behaviourOpts(loadChampion());
    expect(o.bloodFrenzy || o.doomedRage || o.powerThroughTag || o.tempoCounterCharge).toBe(false);
  });

  it('bloodFrenzy: the baseline uses Blood Frenzy against a damaged Monster only when on', () => {
    const s: GameState = editable(startGame(engine, 1));
    const at: Record<string, [number, number]> = { [ALARIELLE]: [30, 28], [OLDBLOOD]: [30, 22] };
    keepOnly(s, Object.keys(at));
    for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
    s.active = 1;
    s.units[ALARIELLE]!.damage = 30;
    let w = enterCombat(engine, s);
    for (let i = 0; i < 4; i++) {
      const d = engine.decision(w);
      if (d?.kind === 'reaction' && d.options.some((o) => o.ability === 'bloodFrenzy')) break;
      w = engine.apply(w, { t: 'pass' }).state;
    }
    const use = { t: 'ability', unit: OLDBLOOD, abilityId: BLOOD_FRENZY_ID };
    expect(chooseAction(engine, w, on('bloodFrenzy'))).toEqual(use);
    expect(chooseAction(engine, w)).not.toEqual(use);
  });

  it('doomedRage: a unit about to die spends every rage die it may', () => {
    const s: GameState = editable(startGame(engine, 1));
    keepOnly(s, [ALARIELLE, OLDBLOOD]);
    placeUnit(scenario, s, ALARIELLE, 30, 28);
    placeUnit(scenario, s, OLDBLOOD, 30, 22);
    const hp = s.units[ALARIELLE]!;
    hp.damage = 100;
    const opt = { t: 'ability', targets: [OLDBLOOD], maxRageDice: 3 } as never;
    const wounds = (a: unknown) => (a as { rageDice: number }).rageDice;
    const probe = (opts?: ReturnType<typeof behaviourOpts>) =>
      wounds(eruptionAction(engine, s, hp, opt, opts));
    // Whatever the unit has left, the switch never spends fewer dice than the default.
    expect(probe()).toBe(1);
    expect(probe(on('doomedRage'))).toBe(3);
    expect(probe(on('doomedRage'))).toBeGreaterThanOrEqual(probe());
  });

  describe('with the Sunclaw list', () => {
    const sc = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
    const eng = createEngine(sc);
    const base = (): GameState => {
      const st = editable(startGame(eng, 1));
      st.players[0].cp = 4;
      st.players[1].cp = 4;
      return st;
    };

    it('powerThroughTag: Power Through targets the shooter, not targets[0]', () => {
      const probeTarget = (name: string | null) => {
        const st = base();
        const spots = { '0:2': [20, 20], '1:5': [23, 20], '1:8': [20, 24] } as const;
        keepOnly(st, Object.keys(spots));
        for (const [id, [x, y]] of Object.entries(spots)) placeUnit(sc, st, id, x, y);
        st.stack = [];
        st.turnIndex = 1;
        st.phase = 'end';
        st.players[0].rageDice = 0;
        st.units['0:2']!.charged = true;
        const opts = name ? on(name) : undefined;
        return chooseAction(eng, st, opts) as { target?: string };
      };
      const off = probeTarget(null);
      const tagged = probeTarget('powerThroughTag');
      expect(off.target).toBe('1:5');
      expect(tagged.target).toBe('1:8');
    });

    it('tempoCounterCharge: a melee unit 9" away is a counter-charge candidate only when on', () => {
      const run = (feature: boolean) => {
        const st = base();
        const spots = { '0:2': [20, 20], '1:0': [20, 6], '1:5': [20, 20 + 12.5] } as const;
        keepOnly(st, Object.keys(spots));
        for (const [id, [x, y]] of Object.entries(spots)) placeUnit(sc, st, id, x, y);
        st.stack = [];
        st.phase = 'hero';
        st.players[0].cp = 2;
        st.players[1].cp = 2;
        const react = eng.apply(passTo(eng, st, 'charge'), { t: 'pass' }).state;
        // Count the counter-charges the search tries out (candidates it rolls out).
        const tried = new Set<string>();
        const spy = {
          ...eng,
          apply: (state: GameState, a: Parameters<typeof eng.apply>[1]) => {
            if (a.t === 'command' && a.command === 'counterCharge') tried.add(a.unit);
            return eng.apply(state, a);
          },
        } as typeof eng;
        const cfg = {
          ...loadChampion(),
          features: { heroPhase: true, tempoCounterCharge: feature },
          priors: {
            ...loadChampion().priors,
            cpValue: 0.01,
            heroChargeSamples: 6,
            heroCommandMargin: 0,
          },
        };
        return { d: eng.decision(react), act: championAction(spy, react, cfg), tried };
      };
      const off = run(false);
      const on_ = run(true);
      expect(off.d?.kind).toBe('reaction');
      // The baseline counter-charges with the unit worth most (far Lord Kroak); the switch also
      // puts the Warriors, 9" away, among the candidates.
      expect(off.tried.has('1:5')).toBe(false);
      expect(on_.tried.has('1:5')).toBe(true);
    });
  });
});
