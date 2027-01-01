import { afterEach, describe, expect, it, vi } from 'vitest';
import { RULES_VERSION } from './session.js';
import { SERAPHON_SUNCLAW_KROAK, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { chooseAction } from '../../ai/baseline.js';
import { DEFAULT_LISTS, engine } from './engine.js';
import { applyToSession, newSession } from './session.js';
import { SAVE_KEY, buildLog, createGameStore, initialSession, latestLines } from './store.js';

const bare = { seed: null, side: null, fast: true, fresh: false } as const;

function stubStorage(value: unknown): void {
  const data = new Map<string, string>();
  if (value !== undefined) data.set(SAVE_KEY, JSON.stringify(value));
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('initialSession and saved game versions', () => {
  it('a save without a version is outdated: notice, no Continue', () => {
    stubStorage({ v: 1, seed: 5, humanPlayer: 0, actions: [] });
    const s = initialSession(bare);
    expect(s).toMatchObject({ started: false, canContinue: false, outdated: true });
  });

  it('a save of the current version that replays can be continued', () => {
    stubStorage({ v: 1, rules: RULES_VERSION, seed: 5, humanPlayer: 0, actions: [] });
    const s = initialSession(bare);
    expect(s).toMatchObject({ started: false, canContinue: true });
    expect(s.outdated).toBeFalsy();
  });

  it('a save of the current version whose replay throws gets the notice', () => {
    stubStorage({
      v: 1,
      rules: RULES_VERSION,
      seed: 5,
      humanPlayer: 0,
      actions: [{ t: 'nonsense' }],
    });
    expect(initialSession(bare)).toMatchObject({
      started: false,
      canContinue: false,
      outdated: true,
    });
  });

  it('a finished game of an older version is not missed: no notice, no Continue', () => {
    stubStorage({ v: 1, rules: 2, seed: 5, humanPlayer: 0, over: true, actions: [] });
    expect(initialSession(bare)).toMatchObject({
      started: false,
      canContinue: false,
      outdated: false,
    });
  });

  it('no save: no notice', () => {
    stubStorage(undefined);
    expect(initialSession(bare).outdated).toBeFalsy();
  });
});

describe('picked lists (L3)', () => {
  const picked: [typeof SERAPHON_SUNCLAW_KROAK, typeof SYLVANETH_LORDS_OF_THE_CLAN] = [
    SERAPHON_SUNCLAW_KROAK,
    SYLVANETH_LORDS_OF_THE_CLAN,
  ];

  it('a new game plays the picked lists and saves them in the record', () => {
    stubStorage(undefined);
    const store = createGameStore(initialSession(bare), true);
    store.getState().newGame(3, 1, { lists: picked });
    expect(engine.scenario.armies[0].list).toBe(SERAPHON_SUNCLAW_KROAK);
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY)!);
    expect(saved.lists).toEqual(picked);
    store.getState().newGame(3, 1);
    expect(engine.scenario.armies.map((a) => a.list)).toEqual(DEFAULT_LISTS);
  });

  it('saves battleplan in the record and defaults legacy saves without battleplan to into-the-fire', () => {
    stubStorage(undefined);
    const store = createGameStore(initialSession(bare), true);
    store.getState().newGame(3, 0, { battleplan: 'bloodstained-coasts' });
    expect(store.getState().session.battleplan).toBe('bloodstained-coasts');
    expect(engine.scenario.battlefield.id).toBe('bloodstained-coasts');
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY)!);
    expect(saved.battleplan).toBe('bloodstained-coasts');

    // Resuming the saved game restores Bloodstained Coasts.
    const resumedBp = initialSession(bare);
    expect(resumedBp.canContinue).toBe(true);
    expect(resumedBp.session.battleplan).toBe('bloodstained-coasts');
    expect(engine.scenario.battlefield.id).toBe('bloodstained-coasts');

    // Legacy save with no battleplan field still resumes on into-the-fire.
    stubStorage({ v: 1, rules: RULES_VERSION, seed: 5, humanPlayer: 0, actions: [] });
    const resumed = initialSession(bare);
    expect(resumed.canContinue).toBe(true);
    expect(resumed.session.battleplan).toBe('into-the-fire');
    expect(engine.scenario.battlefield.id).toBe('into-the-fire');
  });

  it('a game keeps the computer style picked for it, and the next one starts standard (RG13)', () => {
    stubStorage(undefined);
    const store = createGameStore(initialSession(bare), true);
    store.getState().newGame(3, 0, { style: 'bold' });
    expect(store.getState().session.npc?.style).toBe('bold');
    expect(JSON.parse(localStorage.getItem(SAVE_KEY)!).npc.style).toBe('bold');
    expect(initialSession(bare).session.npc?.style).toBe('bold');
    store.getState().newGame(3, 0);
    expect(store.getState().session.npc).not.toHaveProperty('style');
  });

  it('continuing a saved game plays the lists in its record', () => {
    stubStorage({
      v: 1,
      rules: RULES_VERSION,
      seed: 5,
      humanPlayer: 0,
      lists: picked,
      actions: [],
    });
    const s = initialSession(bare);
    expect(s.canContinue).toBe(true);
    expect(s.session.lists).toEqual(picked);
    expect(engine.scenario.armies[1].list).toEqual(SYLVANETH_LORDS_OF_THE_CLAN);
  });
});

describe('the latest-actions strip (issue 225)', () => {
  it('shows the last things that happened, newest first, as the end of the log', () => {
    let s = newSession(engine, 5, 0);
    for (let i = 0; i < 60; i++) {
      s = applyToSession(engine, s, chooseAction(engine, s.state)).session;
    }
    const lines = latestLines(s, 3);
    expect(lines).toHaveLength(3);
    const log = buildLog(s).filter((l) => l.kind !== 'heading' && !l.quiet);
    expect(lines.map((l) => l.text)).toEqual(
      log
        .slice(-3)
        .reverse()
        .map((l) => l.text),
    );
  });

  it('no longer replaces a message with each action: only errors and notices pop up', () => {
    stubStorage(undefined);
    const store = createGameStore(initialSession(bare), true);
    store.getState().newGame(5, 0);
    const before = store.getState().session;
    store.getState().dispatch(chooseAction(engine, before.state));
    expect(store.getState().session).not.toBe(before);
    expect(store.getState().toast).toBeNull();
    store.getState().dispatch({ t: 'fight', unit: 'nobody' });
    expect(store.getState().toast?.tone).toBe('error');
  });
});
