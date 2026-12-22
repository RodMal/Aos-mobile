import { describe, expect, it } from 'vitest';
import type { BattleplanId } from '../../data/battlefield.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  BUILT_IN_LISTS,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  OGOR_MAWTRIBES_LVO_2026,
  SIM_LISTS,
  type ArmyList,
} from '../../data/lists.js';
import { SCHEMA_VERSION } from '../../data/schema/common.js';
import type { Action, GameState } from '../../engine/index.js';
import type { GameRecord } from '../../ui/game/session.js';
import { RULES_VERSION } from '../../ui/game/rulesVersion.js';
import { chooseAction } from '../baseline.js';
import { loadChampion } from '../index.js';
import { everyMatchup, matchupEngine, matchupOf } from './engines.js';
import {
  fitWeights,
  ownerGamePositions,
  parseOwnerGames,
  selfPlayPositions,
  type Position,
} from './index.js';

const engine = matchupEngine(SIM_LISTS);

/** A finished game of two lists, as the app records it. */
function played(
  lists: [ArmyList, ArmyList],
  battleplan: BattleplanId,
  deploy: boolean,
): { record: GameRecord; end: GameState } {
  const on = matchupEngine(lists, battleplan);
  let state = on.newGame(11, deploy ? { deploy: true } : undefined);
  const actions: Action[] = [];
  while (on.decision(state)) {
    const action = chooseAction(on, state);
    actions.push(action);
    state = on.apply(state, action).state;
  }
  const record: GameRecord = {
    v: 1,
    rules: RULES_VERSION,
    seed: 11,
    humanPlayer: 0,
    ...(deploy ? { deploy: true as const } : {}),
    battleplan,
    lists,
    actions,
  };
  return { record, end: state };
}

/** What the app sends for a finished game (`UploadBody` in `src/ui/game/upload.ts`). */
const envelope = (record: GameRecord) => ({
  schemaVersion: SCHEMA_VERSION,
  rulesVersion: record.rules,
  npcVersion: 4,
  deviceId: '00000000-0000-4000-8000-000000000000',
  record,
});

const load = (games: unknown[]) => parseOwnerGames(JSON.parse(JSON.stringify(games)));

describe("players' games of any faction (RG2)", () => {
  const khaine = played(
    [DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD, BLADES_OF_KHORNE_KHORNATE_LEGION],
    'treacherous-ground',
    true,
  );

  it('replays each game on its own lists and battleplan, as the app sent it', () => {
    const ogors = played([SIM_LISTS[1], OGOR_MAWTRIBES_LVO_2026], 'into-the-fire', false);
    const result = ownerGamePositions(
      engine,
      load([envelope(khaine.record), envelope(ogors.record)]),
      RULES_VERSION,
    );
    expect(result).toMatchObject({
      used: 2,
      skipped: 0,
      reasons: { rules: 0, pack: 0, setup: 0, replay: 0 },
    });
    // The labels are the results of the games that were played.
    for (const [matchup, end] of [
      ['daughters-of-khaine:blades-of-khorne', khaine.end],
      ['seraphon:ogor-mawtribes', ogors.end],
    ] as const) {
      const first = result.positions.find((p) => p.matchup === matchup && p.side === 1)!;
      expect(first.margin).toBe(end.players[0].vp - end.players[1].vp);
      expect(first.outcome).toBe(end.winner === 0 ? 1 : end.winner === 1 ? 0 : 0.5);
    }
  }, 60_000);

  it('says why it leaves a game out', () => {
    const { record } = khaine;
    const [a, b] = record.lists!;
    const result = ownerGamePositions(
      engine,
      load([
        { ...record, rules: RULES_VERSION - 1 },
        { ...record, packs: [{ id: 'some-pack', version: 1 }] },
        { ...record, battleplan: 'no-such-plan' },
        { ...record, lists: [{ ...a, faction: 'no-such-faction' }, b] },
        // Not a legal list: every unit twice is over the points limit.
        { ...record, lists: [{ ...a, units: [...a.units, ...a.units] }, b] },
        // Another battleplan than the one played, and a game that stops early.
        { ...record, battleplan: 'into-the-fire' },
        { ...record, actions: record.actions.slice(0, 40) },
      ]),
      RULES_VERSION,
    );
    expect(result).toEqual({
      positions: [],
      used: 0,
      skipped: 7,
      reasons: { rules: 1, pack: 1, setup: 3, replay: 2 },
    });
  }, 60_000);
});

describe('self-play over every faction (RG2)', () => {
  it('pairs every list with every other, from both seats', () => {
    const pairs = everyMatchup(BUILT_IN_LISTS);
    const n = BUILT_IN_LISTS.length;
    expect(pairs).toHaveLength(n * (n - 1));
    expect(new Set(pairs.map(([a, b]) => `${a.id}:${b.id}`)).size).toBe(n * (n - 1));
    expect(pairs.every(([a, b]) => a !== b)).toBe(true);
  });

  it('rotates the games over the matchups it is given', () => {
    const engines = everyMatchup([
      DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
      BLADES_OF_KHORNE_KHORNATE_LEGION,
    ]).map((p) => matchupEngine(p));
    const champion = { ...loadChampion(), features: {} };
    const positions = selfPlayPositions(engine, {
      seed: 5,
      games: 2,
      champion,
      explore: 0,
      engines,
    });
    expect([...new Set(positions.map((p) => p.matchup))]).toEqual(engines.map(matchupOf));
  }, 60_000);

  it("does not take an army's win rate for the value of a feature", () => {
    // In each matchup `lead` says nothing about the result; the strong army just has more of it on average.
    const positions: Position[] = [];
    for (const [matchup, lead, wins] of [
      ['a:b', 5, 9],
      ['c:d', -5, 1],
    ] as const) {
      for (let i = 0; i < 200; i++) {
        const outcome = i % 10 < wins ? 1 : 0;
        const x = [lead + (i % 20 < 10 ? 6 : -6), 0, 0, 0, 0, 0];
        const margin = 10 * (2 * outcome - 1);
        positions.push(
          { x, side: 1, outcome, margin, matchup },
          { x: x.map((v) => -v), side: -1, outcome: 1 - outcome, margin: -margin, matchup },
        );
      }
    }
    const pooled = positions.map(({ matchup: _, ...p }) => p);
    const apart = Math.abs(fitWeights(positions).weights.vpDiff!);
    const together = Math.abs(fitWeights(pooled).weights.vpDiff!);
    expect(together).toBeGreaterThan(0.5);
    expect(apart).toBeLessThan(together / 4);
  });
});
