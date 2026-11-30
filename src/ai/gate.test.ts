import { describe, expect, it } from 'vitest';
import {
  CI_SEARCH_NODES,
  GATE_SEEDS,
  judge,
  resolveMainChampion,
  tally,
  versionBumped,
  withCiBudget,
  type GameResult,
  type Matchup,
} from './gate.js';
import { loadChampion } from './index.js';

const games = (matchup: Matchup, wins: number, margin: number): GameResult[] =>
  Array.from({ length: GATE_SEEDS * 2 }, (_, i) => ({
    matchup,
    seed: (i >> 1) + 1,
    swapped: i % 2 === 1,
    winner: i < wins ? 'A' : 'B',
    margin,
  }));

describe('versionBumped', () => {
  it('detects a different champion version', () => {
    expect(versionBumped({ version: 1 }, { version: 0 })).toBe(true);
    expect(versionBumped({ version: 0 }, { version: 0 })).toBe(false);
  });
  it('is false when main has no champion to compare with', () => {
    expect(versionBumped({ version: 1 }, null)).toBe(false);
  });
});

describe('withCiBudget', () => {
  it('caps the search nodes and never raises them', () => {
    const c = loadChampion();
    expect(withCiBudget({ ...c, priors: { ...c.priors, nodes: 99 } }).priors.nodes).toBe(
      CI_SEARCH_NODES,
    );
    expect(withCiBudget({ ...c, priors: { ...c.priors, nodes: 2 } }).priors.nodes).toBe(2);
  });
});

describe('tally and judge', () => {
  const ladder = [{ version: 1, ...tally(games('branchVsBaseline', 220, 1)) }];
  const base = (wins: number) => [
    ...games('branchVsBaseline', wins, 1),
    ...games('branchVsBaselineDeploy', wins, 1),
  ];

  it('counts wins, draws and the mean margin', () => {
    const t = tally([
      { matchup: 'vsMain', seed: 1, swapped: false, winner: 'A', margin: 4 },
      { matchup: 'vsMain', seed: 1, swapped: true, winner: 'draw', margin: 0 },
    ]);
    expect(t).toMatchObject({ games: 2, wins: 1, draws: 1, losses: 0, meanVpMargin: 2 });
  });

  it('passes a champion that holds its ladder score and needs no main comparison', () => {
    expect(judge({ branchVersion: 1, bumped: false, results: base(220), ladder }).ok).toBe(true);
  });

  it('does not gate deploy branch-vs-baseline against ladder.json, but requires full game count', () => {
    const lowDeploy = [
      ...games('branchVsBaseline', 220, 1),
      ...games('branchVsBaselineDeploy', 120, -1),
    ];
    expect(judge({ branchVersion: 1, bumped: false, results: lowDeploy, ladder }).ok).toBe(true);
    const missingDeploy = games('branchVsBaseline', 220, 1);
    expect(judge({ branchVersion: 1, bumped: false, results: missingDeploy, ladder }).ok).toBe(
      false,
    );
  });

  it('fails below the recorded score minus the tolerance', () => {
    expect(judge({ branchVersion: 1, bumped: false, results: base(150), ladder }).ok).toBe(false);
  });

  it('fails when the ladder has no entry for the version', () => {
    expect(judge({ branchVersion: 2, bumped: false, results: base(220), ladder }).ok).toBe(false);
  });

  it('on a version bump needs 55% and a positive margin against main in quick-start and deploy', () => {
    const ok = [...base(220), ...games('vsMain', 220, 2), ...games('vsMainDeploy', 220, 2)];
    expect(judge({ branchVersion: 1, bumped: true, results: ok, ladder }).ok).toBe(true);
    const lowRate = [...base(220), ...games('vsMain', 215, 2), ...games('vsMainDeploy', 220, 2)];
    expect(judge({ branchVersion: 1, bumped: true, results: lowRate, ladder }).ok).toBe(false);
    const lowDeployRate = [
      ...base(220),
      ...games('vsMain', 220, 2),
      ...games('vsMainDeploy', 215, 2),
    ];
    expect(judge({ branchVersion: 1, bumped: true, results: lowDeployRate, ladder }).ok).toBe(
      false,
    );
    const noMargin = [...base(220), ...games('vsMain', 300, 0), ...games('vsMainDeploy', 220, 2)];
    expect(judge({ branchVersion: 1, bumped: true, results: noMargin, ladder }).ok).toBe(false);
    const noDeployMargin = [
      ...base(220),
      ...games('vsMain', 220, 2),
      ...games('vsMainDeploy', 300, 0),
    ];
    expect(judge({ branchVersion: 1, bumped: true, results: noDeployMargin, ladder }).ok).toBe(
      false,
    );
    const missingDeployMain = [...base(220), ...games('vsMain', 220, 2)];
    expect(judge({ branchVersion: 1, bumped: true, results: missingDeployMain, ladder }).ok).toBe(
      false,
    );
    expect(judge({ branchVersion: 1, bumped: true, results: base(220), ladder }).ok).toBe(false);
  });
});

describe('resolveMainChampion', () => {
  const missing = () => {
    throw new Error('fatal: invalid object name origin/main');
  };
  it('fails in CI when main cannot be read', () => {
    expect(() => resolveMainChampion(missing, true)).toThrow(/CI must fetch origin\/main/);
  });
  it('warns and skips locally', () => {
    const warnings: string[] = [];
    expect(resolveMainChampion(missing, false, (m) => warnings.push(m))).toBeNull();
    expect(warnings).toHaveLength(1);
  });
  it('returns main champion when readable', () => {
    const c = loadChampion();
    expect(resolveMainChampion(() => c, true)).toBe(c);
  });
});
