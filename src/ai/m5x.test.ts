/** M5x: the Carnosaur and Seraphon reaction switches (`bloodFrenzy`, `doomedRage`, `powerThroughTag`). */
import { describe, expect, it } from 'vitest';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../data/lists.js';
import { BLOOD_FRENZY_ID } from '../engine/abilities/seraphon.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { editable, enterCombat, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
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
    expect(probe(on('doomedRage'))).toBe(3);
    expect(probe(on('doomedRage'))).toBeGreaterThanOrEqual(probe());
  });
});
