/** SY4: the computer opponent uses the Sylvaneth abilities outside the built-in list. */
import { describe, expect, it } from 'vitest';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { hasOvergrownToken } from '../engine/overgrowth.js';
import { unitCentre } from '../engine/query.js';
import type { Action, UnitId } from '../engine/types.js';
import { SERAPHON_PLACEHOLDER, type ArmyList } from '../data/lists.js';
import { SACRED_QUARRY_ID } from '../rules/factions/sylvanethActivated.js';
import { sylvanethSetup } from '../rules/factions/sylvaneth.fixtures.js';
import {
  ARCANE_OSMOSIS_ID,
  HANDS_ID,
  PROTECTION_ID,
  REGENESIS_ID,
} from '../rules/factions/sylvanethMagic.js';
import {
  AWAKEN_SPIRITS_ID,
  ELDRITCH_HUNTERS_ID,
  GOSSAMID_COMMANDER_ID,
  movesTurnEnd,
  STRIKE_AND_FADE_ID,
  VITAL_RANGERS_ID,
} from '../rules/factions/sylvanethMoves.js';
import { chooseNpcAction, loadChampion, NpcConfigSchema } from './index.js';
import { playMatch } from './selfplay.js';
import { SYLVANETH_NPC } from './sylvanethNpc.js';

const x = sylvanethSetup();
const { engine, idOf } = x;
const KROAK = '1:0';
const GUARD = '1:1';
const KROXIGOR = '1:2';
const config = loadChampion();

/** Plays the hook's answers until it has none; the actions it took. */
function run(state: GameState, max = 12): { state: GameState; actions: Action[] } {
  let s = state;
  const actions: Action[] = [];
  for (let i = 0; i < max; i++) {
    const a = SYLVANETH_NPC.chooseAction(engine, s, 0);
    if (!a) break;
    actions.push(a);
    s = engine.apply(s, a).state;
  }
  return { state: s, actions };
}
const used = (actions: readonly Action[]): string[] =>
  actions.flatMap((a) => (a.t === 'ability' ? [a.abilityId] : []));

describe('the NPC with the rest of the Sylvaneth range', () => {
  it('hero phase: heals the most hurt unit, protects its army and keeps the caster still', () => {
    const s = x.arena(
      [
        ['Grove Guardian', 26, 22],
        ['Treelord', 24, 30],
        ['The Lady of Vines', 34, 22],
        ['Treelord Ancient (Scourge of Aqshy)', 40, 30],
        [KROXIGOR, 52, 8],
      ],
      'hero',
    );
    const treelord = s.units[idOf('Treelord')]!;
    treelord.damage = 6;
    const { actions } = run(s, 6);
    expect(used(actions)).toContain(PROTECTION_ID);
    expect(actions).toContainEqual(
      expect.objectContaining({ abilityId: REGENESIS_ID, target: treelord.id }),
    );
    // In combat, so holding still costs it nothing.
    const elder = s.units[idOf('Treelord Ancient (Scourge of Aqshy)')]!;
    Object.assign(s.units[KROXIGOR]!.models[0]!, { x: elder.models[0]!.x, y: 34 });
    expect(used(run(s, 8).actions)).toContain(ARCANE_OSMOSIS_ID);
  });

  it('Hands Of The Everqueen only when it opens a target for her spells', () => {
    const s = x.arena(
      [
        ['The Lady of Vines', 18, 26],
        [GUARD, 51, 29],
      ],
      'hero',
    );
    s.effects = [
      {
        id: PROTECTION_ID,
        name: 'Protection Of The Everqueen',
        sourceUnit: idOf('The Lady of Vines'),
        targetUnit: idOf('The Lady of Vines'),
        owner: 0,
        expires: 'startOfNextTurn',
      },
    ];
    s.players[0].usedOncePerBattle = ['43d-79ea-b852-4898'];
    s.overgrown = [['outcrop-e'], []];
    const { state, actions } = run(s, 2);
    expect(used(actions)).toEqual([HANDS_ID]);
    expect(state.effects?.some((e) => e.id === HANDS_ID)).toBe(true);
    s.overgrown = [['outcrop-w'], []];
    expect(run(s, 2).actions).toEqual([]);
  });

  it('Sacred Quarry on a unit near the enemy general', () => {
    const y = sylvanethSetup({ formation: 'Followers Of Kurnoth' });
    const s = y.arena(
      [
        ['Tree-Revenants', 10, 10],
        ['Dryads', 40, 22],
        [KROAK, 46, 22],
      ],
      'hero',
    );
    expect(SYLVANETH_NPC.chooseAction(y.engine, s, 0)).toMatchObject({
      abilityId: SACRED_QUARRY_ID,
      unit: idOf('Dryads'),
    });
  });

  it('movement phase: brings a destroyed Treelord back and sets it up', () => {
    const s = x.arena(
      [
        ['Treelord Ancient', 15, 12],
        [GUARD, 45, 40],
      ],
      'movement',
    );
    s.overgrown = [['ruin-nw'], []];
    const { state, actions } = run(s);
    expect(used(actions)).toEqual([AWAKEN_SPIRITS_ID]);
    expect(actions[actions.length - 1]!.t).toBe('place');
    expect(hasOvergrownToken(x.scenario, state, 0, 'ruin-nw')).toBe(false);
    // With no room for the unit it is not started, so the phase cannot loop.
    for (const id of state.unitOrder)
      if (state.units[id]!.owner === 0) s.units[id]!.replaced = true;
    expect(run(s).actions).toEqual([]);
  });

  it('movement phase: a Gladewyrm with no enemy in reach is set up by one', () => {
    const s = x.arena(
      [
        ['Dryads', 6, 40],
        [GUARD, 54, 8],
      ],
      'movement',
    );
    const wyrm = x.summon(s, 'e02f-38d3-f495-6509', 10, 36);
    const { state, actions } = run(s);
    expect(used(actions)).toEqual([ELDRITCH_HUNTERS_ID]);
    const c = unitCentre(state.units[wyrm.id]!);
    const g = unitCentre(state.units[GUARD]!);
    expect(Math.hypot(c.x - g.x, c.y - g.y)).toBeLessThan(15);
    // So is one summoned this turn (I816).
    s.units[wyrm.id]!.setUpThisTurn = true;
    expect(used(run(s).actions)).toEqual([ELDRITCH_HUNTERS_ID]);
  });

  it('start of combat: the Gossamid Archers shoot for the Arch-Revenant', () => {
    const s = x.arena(
      [
        ['Arch-Revenant', 30, 20],
        ['Gossamid Archers', 30, 12],
        [KROXIGOR, 30, 24],
      ],
      'combat',
    );
    s.units[idOf('Arch-Revenant')]!.charged = true;
    s.stack = [{ t: 'reaction', player: 0, options: [], trigger: 'start:combat', window: true }];
    expect(chooseNpcAction(engine, s, config)).toMatchObject({
      abilityId: GOSSAMID_COMMANDER_ID,
      target: idOf('Gossamid Archers'),
    });
  });

  it('end of a turn: units that hold no objective move, or are set up, towards one', () => {
    const HUNTERS = idOf('Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy)');
    const RIDERS = idOf('Spiterider Lancers');
    const s = x.arena(
      [
        ['Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy)', 14, 11],
        ['Spiterider Lancers', 44, 30],
        [GUARD, 45, 36],
      ],
      'end',
      { overgrown: true },
    );
    s.units[RIDERS]!.charged = true;
    movesTurnEnd(x.ctxOf(s), 0);
    let r = s;
    const took: Action[] = [];
    for (let i = 0; i < 6 && r.stack.length > 0; i++) {
      const a = chooseNpcAction(engine, r, config);
      took.push(a);
      r = engine.apply(r, a).state;
    }
    const at = (st: GameState, id: UnitId) => unitCentre(st.units[id]!);
    expect(at(r, HUNTERS)).not.toEqual(at(s, HUNTERS));
    expect(at(r, RIDERS)).not.toEqual(at(s, RIDERS));
    expect(r.players[0].usedOncePerTurn).toEqual(
      expect.arrayContaining([STRIKE_AND_FADE_ID, VITAL_RANGERS_ID]),
    );
    expect(took.filter((a) => a.t === 'place')).toHaveLength(2);
  });

  it('plays a whole game with a list of these units', { timeout: 120_000 }, () => {
    const list: ArmyList = {
      id: 'sy4-test',
      title: 'Sylvaneth: the rest of the range (test)',
      faction: 'sylvaneth',
      formation: 'Glade Defenders',
      spellLore: 'Lore of the Deepwood',
      prayerLore: 'Lore of the Spirit-Song',
      manifestationLore: 'Manifestations of the Deepwood',
      tacticCards: ['Flanking Firestorm', 'Burning for Vengeance'],
      factionTerrain: 'Awakened Wyldwood',
      units: [
        { name: 'Treelord Ancient (Scourge of Aqshy)', regiment: 0, general: true },
        { name: 'Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy)', regiment: 0 },
        { name: 'The Twistweald', regiment: 0 },
        { name: 'Arch-Revenant', regiment: 1, enhancements: ['Dancing Mystiflies'] },
        { name: 'Gossamid Archers', regiment: 1 },
        { name: 'Spiterider Lancers', regiment: 1 },
        { name: 'The Lady of Vines', regiment: 2 },
        { name: 'Dryads', regiment: 2 },
        { name: 'Grove Guardian', regiment: 3 },
      ],
    };
    const full = createEngine(createScenario([list, SERAPHON_PLACEHOLDER]));
    // With no feature switched on: the hook and the baseline, without the slow look-ahead.
    const quick = NpcConfigSchema.parse({
      ...config,
      features: Object.fromEntries(Object.keys(config.features).map((k) => [k, false])),
    });
    const r = playMatch(full, 3, [quick, quick]);
    expect(r.truncated).toBe(false);
    expect(r.finalState.status).toBe('ended');
  });
});
