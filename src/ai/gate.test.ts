import { describe, expect, it } from 'vitest';
import {
  CI_SEARCH_NODES,
  CLEARLY_WORSE,
  GATE_SEEDS,
  MIN_WIN_RATE_VS_MAIN,
  judge as judgeGate,
  lostJobs,
  mainMatchup,
  marginByArmy,
  pairedMargin,
  resolveMainChampion,
  tally,
  versionBumped,
  withCiBudget,
  type GameResult,
  type LadderEntry,
  type LostResult,
  type Matchup,
} from './gate.js';
import { BUILT_IN_LISTS } from '../data/lists.js';
import { loadChampion } from './index.js';

const games = (matchup: Matchup, wins: number, margin: number): GameResult[] =>
  Array.from({ length: GATE_SEEDS * 2 }, (_, i) => ({
    matchup,
    seed: (i >> 1) + 1,
    swapped: i % 2 === 1,
    winner: i < wins ? 'A' : 'B',
    margin,
  }));

/** Every lost-position job: `margin` gained from lost positions and `whole` in whole games. */
const lostBy = (margin: number, whole = 0): LostResult[] =>
  lostJobs().map((_, i) => {
    const row = (m: number) => ({ matchup: 'a:b', margin: m + (i % 2 ? 0.5 : -0.5), wins: 0 });
    return { lost: row(margin), whole: row(whole) };
  });

/** `judge` with lost positions that pass, unless the test gives its own. */
const judge = (input: Parameters<typeof judgeGate>[0]) => judgeGate({ lost: lostBy(1), ...input });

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
  const ladder: LadderEntry[] = [{ version: 1, ...tally(games('branchVsBaseline', 220, 1)) }];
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
    const v = judge({ branchVersion: 1, bumped: false, results: base(220), ladder });
    expect(v.ok).toBe(true);
    expect(v.rule).toBe('default');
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

  it('on a version bump needs half the games and a positive margin in quick-start and deploy', () => {
    expect(MIN_WIN_RATE_VS_MAIN).toBe(0.5);
    const ok = [...base(220), ...games('vsMain', 200, 2), ...games('vsMainDeploy', 200, 2)];
    const vOk = judge({ branchVersion: 1, bumped: true, results: ok, ladder });
    expect(vOk.ok).toBe(true);
    expect(vOk.rule).toBe('default');

    const lowRate = [...base(220), ...games('vsMain', 199, 2), ...games('vsMainDeploy', 220, 2)];
    expect(judge({ branchVersion: 1, bumped: true, results: lowRate, ladder }).ok).toBe(false);
    const lowDeployRate = [
      ...base(220),
      ...games('vsMain', 220, 2),
      ...games('vsMainDeploy', 199, 2),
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

  it('applies per-version shipRule: noWorse (>=50% and positive VP margin in both game kinds)', () => {
    const mixedLadder: LadderEntry[] = [
      ...ladder,
      { version: 4, ...tally(games('branchVsBaseline', 280, 10)), shipRule: 'noWorse' },
      { version: 5, ...tally(games('branchVsBaseline', 280, 10)) },
    ];

    // Exact 50% (200/400) with positive margin in both game kinds passes under noWorse.
    const passAt50 = [
      ...base(280),
      ...games('vsMain', 200, 0.5),
      ...games('vsMainDeploy', 200, 0.25),
    ];
    const vPass = judge({
      branchVersion: 4,
      bumped: true,
      results: passAt50,
      ladder: mixedLadder,
    });
    expect(vPass.ok).toBe(true);
    expect(vPass.rule).toBe('noWorse');

    // 50% with zero margin in quick-start fails.
    const zeroMargin = [...base(280), ...games('vsMain', 200, 0), ...games('vsMainDeploy', 208, 1)];
    expect(
      judge({ branchVersion: 4, bumped: true, results: zeroMargin, ladder: mixedLadder }).ok,
    ).toBe(false);

    // 50% with negative margin in deploy fails.
    const negDeployMargin = [
      ...base(280),
      ...games('vsMain', 208, 1),
      ...games('vsMainDeploy', 200, -0.5),
    ];
    expect(
      judge({ branchVersion: 4, bumped: true, results: negDeployMargin, ladder: mixedLadder }).ok,
    ).toBe(false);

    // Quick-start below 50% fails even if deploy is strong.
    const lowQuick = [...base(280), ...games('vsMain', 199, 2), ...games('vsMainDeploy', 240, 5)];
    expect(
      judge({ branchVersion: 4, bumped: true, results: lowQuick, ladder: mixedLadder }).ok,
    ).toBe(false);

    // Deploy below 50% fails even if quick-start is strong.
    const lowDeploy = [...base(280), ...games('vsMain', 240, 5), ...games('vsMainDeploy', 199, 2)];
    expect(
      judge({ branchVersion: 4, bumped: true, results: lowDeploy, ladder: mixedLadder }).ok,
    ).toBe(false);

    // Ladder tolerance check is unchanged under noWorse.
    const ladderRegression = [
      ...base(200),
      ...games('vsMain', 210, 2),
      ...games('vsMainDeploy', 210, 2),
    ];
    expect(
      judge({ branchVersion: 4, bumped: true, results: ladderRegression, ladder: mixedLadder }).ok,
    ).toBe(false);
  });
});

describe('a new champion against main with every army (I835)', () => {
  const rules: LadderEntry[] = [
    { version: 1, ...tally(games('branchVsBaseline', 220, 1)) },
    { version: 2, ...tally(games('branchVsBaseline', 220, 1)), shipRule: 'noWorse' },
  ];
  /** Every game won by `mean`, give or take `spread` from seed to seed, plus `extra` for an army. */
  const against = (mean: number, spread: number, extra: Record<string, number> = {}) =>
    (['vsMain', 'vsMainDeploy'] as const).flatMap((m) =>
      games(m, 220, 0).map((g): GameResult => {
        const lists = mainMatchup(g.seed, m === 'vsMainDeploy');
        const armies: [string, string] = [lists[0].faction, lists[1].faction];
        // The first half of the seeds high, the second low: no order that follows the armies.
        const high = g.seed <= GATE_SEEDS / 2;
        const more = armies.reduce((n, a) => n + (extra[a] ?? 0), 0);
        return { ...g, armies, margin: mean + (high ? spread : -spread) + more };
      }),
    );
  const verdict = (branchVersion: number, vsMain: GameResult[]) =>
    judge({
      branchVersion,
      bumped: true,
      results: [
        ...games('branchVsBaseline', 220, 1),
        ...games('branchVsBaselineDeploy', 220, 1),
        ...vsMain,
      ],
      ladder: rules,
    });

  it('plays every army against every other from both seats', () => {
    const seen = new Set<string>();
    for (const deploy of [false, true]) {
      for (let i = 1; i <= GATE_SEEDS; i++) {
        seen.add(
          mainMatchup(i, deploy)
            .map((l) => l.faction)
            .join(':'),
        );
      }
    }
    expect(seen.size).toBe(BUILT_IN_LISTS.length * (BUILT_IN_LISTS.length - 1));
  });

  it('counts the two games of a seed as one', () => {
    const [a, b] = [0, 1].map((k) => ({ ...games('vsMain', 1, 0)[k]!, margin: k ? -10 : 14 }));
    const other = { ...games('vsMain', 1, 0)[2]!, margin: 4 };
    expect(pairedMargin([a!, b!, other])).toMatchObject({ seeds: 2, mean: 3, se: 1 });
  });

  it('must be ahead by two standard errors over all games, unless it ships as noWorse', () => {
    // 400 seeds that swing by 10: a standard error of 0.5, so 1 is needed.
    expect(verdict(1, against(1.1, 10)).ok).toBe(true);
    const close = verdict(1, against(0.9, 10));
    expect(close.problems.join()).toMatch(/not clearly ahead/);
    expect(verdict(2, against(0.9, 10)).ok).toBe(true);
  });

  it('must not be clearly worse with any army', () => {
    const results = against(3, 10, { nighthaunt: -9 });
    const m = marginByArmy(results).get('nighthaunt')!;
    expect(m.mean).toBeLessThan(-CLEARLY_WORSE * m.se);
    expect(verdict(1, results).problems).toEqual([
      expect.stringMatching(/in games with nighthaunt the new champion is clearly worse/),
    ]);
    expect(verdict(2, results).ok).toBe(false);
    expect(verdict(1, against(3, 10, { nighthaunt: -4 })).ok).toBe(true);
  });
});

describe('lost positions in the gate (RG7)', () => {
  const ladder: LadderEntry[] = [
    { version: 1, ...tally(games('branchVsBaseline', 220, 1)) },
    { version: 2, ...tally(games('branchVsBaseline', 220, 1)), shipRule: 'noWorse' },
  ];
  const results = (
    ['branchVsBaseline', 'branchVsBaselineDeploy', 'vsMain', 'vsMainDeploy'] as const
  )
    .map((m) => games(m, 230, 1))
    .flat();
  const verdict = (branchVersion: number, lost: LostResult[], bumped = true) =>
    judgeGate({ branchVersion, bumped, results, lost, ladder }).ok;

  it('a new champion must do better than main from them', () => {
    expect(verdict(1, lostBy(1))).toBe(true);
    expect(verdict(1, lostBy(0))).toBe(false);
    expect(verdict(1, lostBy(-1))).toBe(false);
  });

  it('under noWorse it only must not be clearly worse', () => {
    expect(verdict(2, lostBy(0))).toBe(true);
    expect(verdict(2, lostBy(-0.01))).toBe(true);
    expect(verdict(2, lostBy(-1))).toBe(false);
  });

  it('never lets a champion through that is clearly worse in whole games', () => {
    expect(verdict(1, lostBy(5, -1))).toBe(false);
    expect(verdict(2, lostBy(5, -1))).toBe(false);
    expect(verdict(1, lostBy(5, -0.01))).toBe(true);
  });

  it('needs every job, counts one without a turning point, and asks nothing without a bump', () => {
    expect(verdict(1, lostBy(1).slice(1))).toBe(false);
    expect(
      verdict(
        2,
        lostBy(0).map((r) => ({ ...r, lost: null })),
      ),
    ).toBe(true);
    expect(verdict(1, [], false)).toBe(true);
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
