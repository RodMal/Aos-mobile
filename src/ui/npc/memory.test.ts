/**
 * M5m: the device memory (`aos.npc.memory`), learning at game end, the record's `npc` stamp,
 * and replays that never consult the NPC.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { withCiBudget } from '../../ai/gate.js';
import { chooseAction } from '../../ai/baseline.js';
import { chooseNpcAction, loadChampion } from '../../ai/index.js';
import { adaptedNpc, memoryHash, type NpcMemory } from '../../ai/memory.js';
import { engine } from '../../game.js';
import { learnFromGame } from '../../worker/learn.js';
import { RULES_VERSION } from '../game/rulesVersion.js';
import { applyToSession, newSession, replay, toRecord, type Session } from '../game/session.js';
import {
  GAME_MEMORY_KEY,
  MEMORY_KEY,
  beginGameMemory,
  currentGameMemory,
  learnFinished,
  readMemory,
  rememberedGames,
  type Learn,
} from './memory.js';

class MemStore implements Storage {
  m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

/** Learning as the worker does it, on this thread. */
const learnHere: Learn = (req) => Promise.resolve(learnFromGame(req));

/** Plays `n` actions of seed `seed`: the NPC (player 1) by `npc`, the owner by the baseline. */
function play(seed: number, n: number, memory: NpcMemory | null, stamp = true): Session {
  const { config, opponent } = adaptedNpc(withCiBudget(loadChampion()), memory);
  let session = newSession(engine, seed, 0);
  if (stamp && memory) {
    session = { ...session, npc: { version: config.version, memoryHash: memoryHash(memory) } };
  }
  for (let i = 0; i < n && engine.decision(session.state); i++) {
    const d = engine.decision(session.state)!;
    const action =
      d.player === 1
        ? chooseNpcAction(engine, session.state, config, opponent)
        : chooseAction(engine, session.state);
    session = applyToSession(engine, session, action).session;
  }
  return session;
}

/** A session marked finished (as the app sees a game end). */
const finished = (s: Session, winner: 0 | 1 = 0): Session => ({
  ...s,
  state: { ...s.state, winner },
});

let store: MemStore;
beforeEach(() => {
  store = new MemStore();
});

describe('the device memory', () => {
  it('starts empty, and a game start stamps the record with the champion and memory hash', () => {
    expect(readMemory(store).games).toEqual([]);
    const stamp = beginGameMemory(store);
    expect(stamp.version).toBe(loadChampion().version);
    expect(stamp.memoryHash).toBe(memoryHash(currentGameMemory()!));
    // Nothing stored until a game is learned.
    expect(store.getItem(MEMORY_KEY)).toBeNull();
  });

  it('learns a finished game once, and the memory exists afterwards', async () => {
    const s = finished(play(5, 120, null));
    expect(await learnFinished(s, learnHere, store)).toBe(true);
    expect(await learnFinished(s, learnHere, store)).toBe(false);
    const stored = JSON.parse(store.getItem(MEMORY_KEY)!) as NpcMemory;
    expect(Object.keys(stored)).toEqual(
      expect.arrayContaining([
        'npcVersion',
        'rulesVersion',
        'games',
        'opponentModel',
        'weightDelta',
      ]),
    );
    expect(stored.games).toHaveLength(1);
    expect(rememberedGames(store)).toBe(1);
  }, 60_000);

  it('does not learn a game in progress', async () => {
    expect(await learnFinished(play(6, 20, null), learnHere, store)).toBe(false);
    expect(store.getItem(MEMORY_KEY)).toBeNull();
  });

  it('migrates a stored memory of an older champion when a game starts, keeping its games', async () => {
    await learnFinished(finished(play(5, 120, null)), learnHere, store);
    const old = JSON.parse(store.getItem(MEMORY_KEY)!) as NpcMemory;
    store.setItem(MEMORY_KEY, JSON.stringify({ ...old, npcVersion: old.npcVersion - 1 }));
    beginGameMemory(store);
    const now = JSON.parse(store.getItem(MEMORY_KEY)!) as NpcMemory;
    expect(now.npcVersion).toBe(loadChampion().version);
    expect(now.rulesVersion).toBe(RULES_VERSION);
    expect(now.games).toEqual(old.games);
  }, 60_000);
});

describe('the memory stays fixed for a game across a reload', () => {
  it('a game learned after B started does not change B when B is resumed', async () => {
    await learnFinished(finished(play(5, 120, null)), learnHere, store);
    // Game A ends; B starts before A has been learned.
    const gameA = finished(play(9, 150, null));
    const stampB = beginGameMemory(store);
    const memoryB = currentGameMemory()!;
    expect(memoryB.games).toHaveLength(1);
    // A's learning writes after B started.
    expect(await learnFinished(gameA, learnHere, store)).toBe(true);
    expect(readMemory(store).games).toHaveLength(2);
    // Reload mid-game B: resume with B's stamp.
    const resumed = beginGameMemory(store, stampB);
    expect(resumed).toEqual(stampB);
    expect(memoryHash(currentGameMemory()!)).toBe(stampB.memoryHash);
    expect(currentGameMemory()).toEqual(memoryB);
  }, 60_000);

  it('without the snapshot, a resumed game plays the current memory and is re-stamped', async () => {
    await learnFinished(finished(play(5, 120, null)), learnHere, store);
    const stamp = beginGameMemory(store);
    store.removeItem(GAME_MEMORY_KEY);
    await learnFinished(finished(play(9, 150, null)), learnHere, store);
    const resumed = beginGameMemory(store, { ...stamp, style: 'bold' });
    expect(resumed.style).toBe('bold');
    expect(resumed.memoryHash).not.toBe(stamp.memoryHash);
    expect(memoryHash(currentGameMemory()!)).toBe(resumed.memoryHash);
    expect(currentGameMemory()!.games).toHaveLength(2);
  }, 60_000);
});

describe('replays never consult the NPC', () => {
  it('a save replays to the same game after the memory has changed', async () => {
    // A first game gives the NPC a memory; the second is played with it.
    await learnFinished(finished(play(9, 150, null)), learnHere, store);
    beginGameMemory(store);
    const memory = currentGameMemory()!;
    expect(memory.games).toHaveLength(1);
    const game = play(11, 250, memory);
    const record = JSON.parse(JSON.stringify(toRecord(game))) as ReturnType<typeof toRecord>;
    expect(record.npc).toEqual({ version: loadChampion().version, memoryHash: memoryHash(memory) });

    // The memory changes (another game learned) before the save is loaded.
    await learnFinished(finished(play(12, 150, null), 1), learnHere, store);
    beginGameMemory(store);
    expect(memoryHash(currentGameMemory()!)).not.toBe(record.npc!.memoryHash);

    const replayed = replay(engine, record);
    expect(replayed.state).toEqual(game.state);
    expect(replayed.npc).toEqual(record.npc);
    expect(toRecord(replayed)).toEqual(record);
  }, 120_000);
});
