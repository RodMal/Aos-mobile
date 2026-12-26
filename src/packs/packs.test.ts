/**
 * P1: private faction packs, proved with the committed fake pack
 * (`tests/fixtures/packs/fake-pack`): it loads through the zod schemas and the core registries,
 * shows in the pickers next to the core factions, its ability and hooks fire, the NPC plays it
 * (including the mirror), and game records carry it so a replay without it fails clearly.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import fakePack, { FAKE_PACK_ID } from '../../tests/fixtures/packs/fake-pack/index.js';
import { chooseNpcAction, loadChampion } from '../ai/index.js';
import { factionLabel, factionSlugs, isKnownFaction } from '../data/catalog.js';
import { builtInLists, SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../data/lists.js';
import { cloneState } from '../engine/clone.js';
import { createEngine, createScenario, unitGrants, type GameState } from '../engine/index.js';
import { getAbility, hasKeyword } from '../engine/index.js';
import { seraphonRole } from '../ai/seraphonPlan.js';
import { isCoreSeraphonArmy } from '../rules/factions/seraphon.js';
import { checkList } from '../rules/army/legality.js';
import { pickableLists } from '../ui/lists/savedLists.js';
import { newSession, packProblem, replay, toRecord } from '../ui/game/session.js';
import { installedPacks, installPack, packMismatch, packRefsFor } from './install.js';
import type { FactionPack } from './types.js';

const FAKE_LIST = (): ArmyList => builtInLists().find((l) => l.faction === 'testlings')!;

/** Plays a game to the end with the shipped NPC on both sides; every action it took. */
function playOut(lists: [ArmyList, ArmyList], seed: number) {
  const engine = createEngine(createScenario(lists));
  let state = engine.newGame(seed);
  const seen: { state: GameState; action: ReturnType<typeof chooseNpcAction> }[] = [];
  for (let i = 0; engine.decision(state); i++) {
    const action = chooseNpcAction(engine, state, loadChampion());
    seen.push({ state, action });
    state = engine.apply(state, action).state;
    if (i > 20_000) throw new Error('game did not end');
  }
  return { engine, state, seen };
}

describe('without a pack', () => {
  it('only the core factions are known and nothing is recorded', () => {
    expect(factionSlugs()).toEqual([
      'sylvaneth',
      'seraphon',
      'daughters-of-khaine',
      'cities-of-sigmar',
      'ogor-mawtribes',
      'blades-of-khorne',
      'disciples-of-tzeentch',
      'khazalite-holds',
      'nighthaunt',
      'lumineth-realm-lords',
      'idoneth-deepkin',
      'flesh-eater-courts',
      'ironjawz',
      'kruleboyz',
    ]);
    expect(isKnownFaction('testlings')).toBe(false);
    expect(packRefsFor([SERAPHON_SUNCLAW_STARHOST, SERAPHON_SUNCLAW_STARHOST])).toEqual([]);
    expect(packMismatch(undefined)).toBeNull();
    // A saved list of a pack that is not installed is kept in storage but neither offered nor
    // legal; the faction check comes before any lookup, so nothing throws.
    const orphan: ArmyList = { ...SERAPHON_SUNCLAW_STARHOST, id: 'x', faction: 'testlings' };
    expect(pickableLists([orphan]).some((l) => l.id === 'x')).toBe(false);
    expect(checkList(orphan).problems[0]!.message).toBe(
      'The faction "testlings" is not installed.',
    );
    // A game played with the pack can't be continued here, and says why.
    expect(packProblem({ ...emptyRecord(), packs: [{ id: FAKE_PACK_ID, version: 1 }] })).toBe(
      'This saved game needs the private pack "fake-pack", which is not installed.',
    );
  });
});

function emptyRecord() {
  return { v: 1 as const, rules: 1, seed: 1, humanPlayer: 0 as const, actions: [] };
}

describe('with the fake pack', () => {
  beforeAll(() => installPack(fakePack));

  it('loads through the schemas and registries; installing twice is a no-op', () => {
    installPack(fakePack);
    expect(installedPacks()).toEqual([{ id: FAKE_PACK_ID, version: 1 }]);
    expect(isKnownFaction('testlings')).toBe(true);
    expect(checkList(FAKE_LIST()).problems).toEqual([]);
  });

  it('shows the pack faction and its list next to the core ones', () => {
    expect(factionSlugs()).toEqual([
      'sylvaneth',
      'seraphon',
      'daughters-of-khaine',
      'cities-of-sigmar',
      'ogor-mawtribes',
      'blades-of-khorne',
      'disciples-of-tzeentch',
      'khazalite-holds',
      'nighthaunt',
      'lumineth-realm-lords',
      'idoneth-deepkin',
      'flesh-eater-courts',
      'ironjawz',
      'kruleboyz',
      'testlings',
    ]);
    expect(factionSlugs().map(factionLabel)).toEqual([
      'Sylvaneth',
      'Seraphon',
      'Daughters of Khaine',
      'Cities of Sigmar',
      'Ogor Mawtribes',
      'Blades of Khorne',
      'Disciples of Tzeentch',
      'Khazalite Holds',
      'Nighthaunt',
      'Lumineth Realm-lords',
      'Idoneth Deepkin',
      'Flesh-eater Courts',
      'Ironjawz',
      'Kruleboyz',
      'Testlings (fake test pack)',
    ]);
    const titles = pickableLists([]).map((l) => l.title);
    expect(titles).toContain('Seraphon: Raptadon Hunters');
    expect(titles.at(-1)).toBe('Testlings: Practice Formation');
    // The army is named by its label (the top bar and the log).
    const scenario = createScenario([FAKE_LIST(), SERAPHON_SUNCLAW_STARHOST]);
    expect(scenario.armies.map((a) => a.factionName)).toEqual([
      'Testlings (fake test pack)',
      'Seraphon',
    ]);
  });

  it('refuses a pack that collides with the core or is malformed', () => {
    const faction = fakePack.faction as { slug: string; id: string; warscrolls: { id: string }[] };
    const clash = (over: Partial<FactionPack>, data?: object): FactionPack => ({
      ...fakePack,
      id: 'clash-pack',
      lists: [],
      abilities: [],
      ...over,
      faction: { ...faction, slug: 'clash', id: 'clash:faction', ...data },
    });
    expect(() => installPack(clash({}, { slug: 'seraphon' }))).toThrow(/slug "seraphon"/);
    expect(() =>
      installPack(
        clash(
          {},
          { warscrolls: faction.warscrolls.map((w) => ({ ...w, id: 'ffd6-47c8-4137-1f3a' })) },
        ),
      ),
    ).toThrow(/warscroll id "ffd6-47c8-4137-1f3a" is taken/);
    expect(() => installPack(clash({}, { name: 42 }))).toThrow(/does not match the schema/);
    expect(() => installPack(clash({ abilities: fakePack.abilities }))).toThrow(
      /already registered/,
    );
    expect(() => installPack({ ...fakePack })).toThrow(/another pack with this id/);
  });

  it('a pack that fails a check installs nothing (an illegal list)', () => {
    const faction = fakePack.faction as { warscrolls: { id: string; abilities: object[] }[] };
    const before = factionSlugs();
    const bad: FactionPack = {
      ...fakePack,
      id: 'half-pack',
      faction: {
        ...faction,
        slug: 'halflings-test',
        id: 'half-pack:faction',
        warscrolls: faction.warscrolls.map((w) => ({ ...w, id: `half-${w.id}`, abilities: [] })),
      },
      abilities: [{ id: 'half-pack:ability', name: 'Half', kind: 'passive' }],
      // No general: not legal.
      lists: [{ ...FAKE_LIST(), id: 'half-list', faction: 'halflings-test', units: [] }],
    };
    expect(() => installPack(bad)).toThrow(/list "half-list" is not legal/);
    expect(factionSlugs()).toEqual(before);
    expect(isKnownFaction('halflings-test')).toBe(false);
    expect(getAbility('half-pack:ability')).toBeUndefined();
    expect(installedPacks().map((p) => p.id)).toEqual([FAKE_PACK_ID]);
    expect(builtInLists().some((l) => l.id === 'half-list')).toBe(false);
  });

  it("the NPC's core Seraphon plan stays off for a pack army with Seraphon keywords", () => {
    const engine = createEngine(createScenario([FAKE_LIST(), SERAPHON_SUNCLAW_STARHOST]));
    const state = engine.newGame(3);
    const squad = Object.values(state.units).find((u) => u.name === 'Dummy Squad')!;
    expect(hasKeyword(engine.scenario, squad, 'SAURUS')).toBe(true);
    expect(seraphonRole(engine.scenario, state, squad)).toBeNull();
    expect(isCoreSeraphonArmy(engine.scenario, 0)).toBe(false);
    expect(isCoreSeraphonArmy(engine.scenario, 1)).toBe(true);
    const roles = Object.values(state.units)
      .filter((u) => u.owner === 1)
      .map((u) => seraphonRole(engine.scenario, state, u));
    expect(roles.some((r) => r !== null)).toBe(true);
  });

  it("fires the pack's registered ability (Placeholder Bravado: a 5+ ward)", () => {
    const engine = createEngine(createScenario([FAKE_LIST(), SERAPHON_SUNCLAW_STARHOST]));
    const state = engine.newGame(3);
    const master = Object.values(state.units).find((u) => u.name === 'Grand Testmaster')!;
    const squad = Object.values(state.units).find((u) => u.name === 'Dummy Squad')!;
    expect(unitGrants(engine.scenario, state, master).ward).toBe(5);
    expect(unitGrants(engine.scenario, state, squad).ward).toBeUndefined();
  });

  it('keeps per-army and per-unit extension state through the hooks', () => {
    const engine = createEngine(createScenario([SERAPHON_SUNCLAW_STARHOST, FAKE_LIST()]));
    const start = engine.newGame(5);
    expect(start.players[1].ext).toEqual({ [FAKE_PACK_ID]: { turns: start.active === 1 ? 1 : 0 } });
    expect(start.players[0].ext?.[FAKE_PACK_ID]).toBeUndefined();
    // A clone is a deep copy: editing it leaves the original alone.
    const copy = cloneState(start);
    copy.players[1].ext![FAKE_PACK_ID]!.turns = 99;
    expect(start.players[1].ext![FAKE_PACK_ID]!.turns).not.toBe(99);

    const { state } = playOut([SERAPHON_SUNCLAW_STARHOST, FAKE_LIST()], 5);
    expect(state.status).toBe('ended');
    // One per turn of the army: five rounds, one turn each.
    expect(state.players[1].ext![FAKE_PACK_ID]!.turns).toBe(5);
    const tokens = Object.values(state.units)
      .filter((u) => u.owner === 1 && u.ext)
      .map((u) => Number(u.ext![FAKE_PACK_ID]!.tokens));
    expect(tokens.length).toBeGreaterThan(0);
    expect(Object.values(state.units).some((u) => u.owner === 0 && u.ext)).toBe(false);
  }, 20_000); // a whole game with the champion; the sim suite (tests/sim) holds the speed budget

  it("the NPC plays the pack's army with its hook, including the mirror", () => {
    for (const lists of [
      [FAKE_LIST(), SERAPHON_SUNCLAW_STARHOST],
      [FAKE_LIST(), FAKE_LIST()],
    ] as [ArmyList, ArmyList][]) {
      const { engine, state, seen } = playOut(lists, 11);
      expect(state.status).toBe('ended');
      const priority = seen.filter((x) => engine.decision(x.state)?.kind === 'priority');
      for (const { state: before, action } of priority) {
        const who = engine.decision(before)!.player;
        if (lists[who].faction === 'testlings') {
          expect(action).toEqual({ t: 'choose', value: 'second' });
        }
      }
      expect(priority.length).toBeGreaterThan(0);
      // The Great Plan and its Asterisms are keyed by the core battle trait's id: never offered
      // to the pack's army, though its Dummy Squads are SERAPHON SAURUS.
      const asterisms = seen
        .map((x) => engine.decision(x.state)!)
        .filter((d) => d.kind === 'asterism' && lists[d.player].faction === 'testlings');
      expect(asterisms).toEqual([]);
    }
  }, 40_000); // two whole games with the champion; the sim suite (tests/sim) holds the speed budget

  it('records the pack in the game record; replays need it at the same version', () => {
    const engine = createEngine(createScenario([FAKE_LIST(), SERAPHON_SUNCLAW_STARHOST]));
    let session = newSession(engine, 9, 0);
    const record = toRecord(session);
    expect(record.packs).toEqual([{ id: FAKE_PACK_ID, version: 1 }]);
    expect(packProblem(record)).toBeNull();
    session = replay(engine, record);
    expect(session.state.players[0].ext).toEqual(engine.newGame(9).players[0].ext);
    expect(packProblem({ ...record, packs: [{ id: FAKE_PACK_ID, version: 2 }] })).toBe(
      'This saved game was played with version 2 of the private pack "fake-pack"; version 1 is installed.',
    );
    const core = createEngine(
      createScenario([SERAPHON_SUNCLAW_STARHOST, SERAPHON_SUNCLAW_STARHOST]),
    );
    expect(toRecord(newSession(core, 9, 0)).packs).toBeUndefined();
  });
});
