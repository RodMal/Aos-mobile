import { describe, expect, it } from 'vitest';
import { BUILT_IN_LISTS, SIM_LISTS } from '../../data/lists.js';
import type { Action, GameState } from '../../engine/index.js';
import { chooseAction } from '../baseline.js';
import { carryForward } from './carry.js';
import { digestGame, type DigestInput, type GameDigest } from './digest.js';
import { matchupEngine, type ListPair } from './engines.js';
import { replayCommits } from './versions.js';

/** A finished game, as the app records it, and its final state. */
function played(lists: ListPair, seed: number): { game: DigestInput; end: GameState } {
  const engine = matchupEngine(lists);
  let state = engine.newGame(seed, { deploy: true });
  const actions: Action[] = [];
  while (engine.decision(state)) {
    actions.push(chooseAction(engine, state));
    state = engine.apply(state, actions.at(-1)!).state;
  }
  // An older version's number: the digest does not care, the caller picks the commit.
  return { game: { rules: 1, seed, humanPlayer: 0, deploy: true, lists, actions }, end: state };
}

const { game, end } = played(SIM_LISTS, 11);
const digest = digestGame(game, BUILT_IN_LISTS.slice(0, 2)) as GameDigest;

describe('digestGame', () => {
  it("gets the game's result, armies and score right", () => {
    expect(digest).toMatchObject({
      rules: 1,
      battleplan: 'into-the-fire',
      deploy: true,
      factions: ['sylvaneth', 'seraphon'],
      winner: end.winner,
      vp: [end.players[0].vp, end.players[1].vp],
    });
    const scored = (p: 0 | 1) =>
      digest.scores.filter((s) => s.player === p).reduce((sum, s) => sum + s.vp, 0);
    expect([scored(0), scored(1)]).toEqual(digest.vp);
  });

  it('writes down every turn, each once, with the VP before it', () => {
    const turns = digest.turns.map((t) => `${t.round}:${t.turnIndex}`);
    expect(new Set(turns).size).toBe(turns.length);
    expect(turns.length).toBe(10);
    expect(digest.turns[0]).toMatchObject({ round: 1, turnIndex: 0, vp: [0, 0], held: [0, 0] });
    // Features are differences seen from player 0; the first is the VP difference.
    for (const t of digest.turns) expect(t.x[0]).toBe(t.vp[0] - t.vp[1]);
  });

  it('counts the units lost and the actions of both sides', () => {
    const gone = Object.values(end.units).filter((u) => u.status === 'destroyed' && u.owner === 1);
    const lost = new Set(digest.losses.filter((l) => l.owner === 1).map((l) => l.unit));
    for (const u of gone) expect(lost).toContain(u.name);
    const total = digest.actions.flatMap((a) => Object.values(a)).reduce((a, b) => a + b, 0);
    expect(total).toBe(game.actions.length);
  });

  it('says why a game has no digest', () => {
    const cut = { ...game, actions: game.actions.slice(0, 50) };
    expect(digestGame(cut, SIM_LISTS)).toMatchObject({ error: /not over/ });
    const wrong = { ...game, actions: [{ t: 'fight', unit: 'nobody' }] };
    expect(digestGame(wrong, SIM_LISTS)).toMatchObject({ error: /^action 0 of 1/ });
    expect(digestGame({ ...game, battleplan: 'nowhere' }, SIM_LISTS)).toHaveProperty('error');
  });
});

describe('carryForward', () => {
  it("offers the NPC's turns of the first three rounds as positions", () => {
    const carried = carryForward(digest)!;
    expect(carried.matchup).toBe('sylvaneth:seraphon');
    expect(carried.positions.map((p) => p.state.round)).toEqual([1, 2, 3]);
    for (const p of carried.positions) {
      expect(p.loser).toBe(1);
      expect(carried.engine.decision(p.state)).toMatchObject({ kind: 'main', player: 1 });
    }
  });

  it('leaves out a game whose units or lists no longer exist', () => {
    const starts = digest.starts.map((s) => {
      const units = Object.entries(s.units).map(([id, u]) => [id, { ...u, profileId: 'gone' }]);
      return { ...s, units: Object.fromEntries(units) as GameState['units'] };
    });
    expect(carryForward({ ...digest, starts })).toBeNull();
    const [a, b] = SIM_LISTS;
    expect(
      carryForward({ ...digest, lists: [{ ...a, units: [...a.units, ...a.units] }, b] }),
    ).toBeNull();
  });
});

describe('replayCommits', () => {
  it('replays each version at the last commit of main that had it', () => {
    const history = [
      { commit: 'e', parent: 'd', version: 102 },
      // Touched the file without raising the version.
      { commit: 'c', parent: 'b', version: 101 },
      { commit: 'a', parent: 'z', version: 101 },
    ];
    const commits = replayCommits(history, 'head');
    expect(Object.fromEntries(commits)).toEqual({ 101: 'd', 102: 'head' });
    expect(commits.get(100)).toBeUndefined();
  });
});
