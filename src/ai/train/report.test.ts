import { describe, expect, it } from 'vitest';
import { MIN_GAMES, reportGames, reportText, wilson, type DigestEntry } from './report.js';

type Game = Exclude<DigestEntry, { error: string }>;

const LIST = { formation: 'Grove', units: [{ name: 'Dryads' }, { name: 'Dryads' }] };

/** A lost game: the person is player 0 and takes three objectives in their first turn. */
function game(over: Partial<Game> = {}): Game {
  return {
    rules: 1,
    seed: 1,
    battleplan: 'into-the-fire',
    deploy: true,
    humanPlayer: 0,
    lists: [LIST, { units: [] }],
    factions: ['sylvaneth', 'seraphon'],
    winner: 0,
    vp: [40, 10],
    turns: [
      { round: 1, turnIndex: 0, active: 1, x: [0, 0, 0, 0, 0], vp: [0, 0], held: [0, 0] },
      { round: 1, turnIndex: 1, active: 0, x: [0, -5, 0, 0, 0], vp: [0, 0], held: [0, 1] },
      { round: 2, turnIndex: 0, active: 1, x: [10, 15, 0, 1, 0], vp: [10, 0], held: [3, 1] },
    ],
    losses: [
      { unit: 'Saurus', owner: 1, points: 200, round: 1, active: 0, phase: 'combat' },
      { unit: 'Skinks', owner: 1, points: 80, round: 2, active: 1, phase: 'combat' },
      { unit: 'Dryads', owner: 0, points: 100, round: 2, active: 1, phase: 'combat' },
    ],
    scores: [
      { player: 0, round: 1, vp: 5, reason: 'Flanking Firestorm — Affray: Ambuscade' },
      { player: 0, round: 1, vp: 5, reason: 'Controlled 2 or more objectives (3)' },
      { player: 1, round: 2, vp: 3, reason: 'Controlled 2 or more objectives (2)' },
    ],
    actions: [
      { '1.movement.move.run': 3, '1.movement.place': 9, '1.charge.charge': 1 },
      { '1.movement.move.run': 1, '1.charge.charge': 2, '1.hero.ability.x': 1 },
    ],
    starts: [],
    own: [],
    heldOut: false,
    champion: 6,
    device: 1,
    ...over,
  };
}
/** The same game with the seats changed: the person is player 1. */
function mirrored(): Game {
  const g = game();
  const flip = (p: 0 | 1) => (1 - p) as 0 | 1;
  return {
    ...g,
    humanPlayer: 1,
    lists: [{ units: [] }, LIST],
    factions: ['seraphon', 'sylvaneth'],
    winner: 1,
    vp: [10, 40],
    turns: g.turns.map((t) => ({
      ...t,
      active: flip(t.active),
      x: t.x.map((v) => -v),
      held: [t.held[1], t.held[0]],
    })),
    losses: g.losses.map((l) => ({ ...l, owner: flip(l.owner), active: flip(l.active) })),
    scores: g.scores.map((s) => ({ ...s, player: flip(s.player) })),
    actions: [g.actions[1], g.actions[0]],
  };
}

const weights = { vpDiff: 1, objectiveVpToCome: 0.8, tacticProgress: 1 };
const report = (...games: DigestEntry[]) => reportGames(games, weights);
const named = <T extends { name: string }>(rows: readonly T[], name: string) =>
  rows.find((r) => r.name === name);

describe('reportGames', () => {
  it("counts the NPC's results by group, a game without a digest apart", () => {
    const r = report(
      game(),
      game({ winner: 1, vp: [10, 30], factions: ['sylvaneth', 'khazalite-holds'], device: 2 }),
      game({ winner: 'draw', vp: [20, 20], champion: 5 }),
      { error: 'too old' },
    );
    expect(r).toMatchObject({ games: 4, unread: 1, devices: 2, lost: 1 });
    expect(r.all).toMatchObject({ games: 3, wins: 1, draws: 1, losses: 1, enough: false });
    expect(r.all.margin).toBeCloseTo((-30 + 20 + 0) / 3);
    const of = (title: string) => r.groups.find((g) => g.title === title)!.results;
    expect(of("The NPC's army").map((g) => [g.name, g.games])).toEqual([
      ['seraphon', 2],
      ['khazalite-holds', 1],
    ]);
    expect(of("The NPC's version").map((g) => g.name)).toEqual(['v6', 'v5']);
    const styled = report(game(), game({ style: 'bold' })).groups;
    expect(styled.find((g) => g.title === "The NPC's version")!.results.map((g) => g.name)).toEqual(
      ['v6', 'v6 bold'],
    );
    expect(of("The player's list")[0]!.name).toBe('sylvaneth (Grove): 2 Dryads');
  });

  it('finds the turn a game turned, what fell, and the phase its army broke', () => {
    const r = report(game());
    expect(r.turned).toEqual([
      {
        where: "round 1, the player's turn",
        games: 1,
        // The VP, the objectives (0.8 of 20) and the tactic step lost in that turn.
        fall: 10 + 16 + 1,
        parts: [
          { name: 'objectives held', fall: 16 },
          { name: 'VP', fall: 10 },
          { name: 'Battle Tactics', fall: 1 },
        ],
      },
    ]);
    expect(r.broke).toEqual([
      { where: "round 1, the player's combat phase", games: 1, points: 200 },
    ]);
  });

  it('says what players did more than the NPC in the games they won', () => {
    const r = report(game(), game({ winner: 1 }));
    expect(named(r.scores, 'Battle Tactics')).toMatchObject({ player: 5, npc: 0, playerMore: 1 });
    expect(named(r.scores, 'Controlled 2 or more objectives')).toMatchObject({ player: 5, npc: 3 });
    expect(named(r.unitsLost, 'whole game')).toMatchObject({ player: 100, npc: 280 });
    expect(named(r.objectives, 'start of round 2')).toMatchObject({ player: 3, npc: 1 });
    expect(named(r.actions, 'run')).toMatchObject({ player: 3, npc: 1 });
    expect(named(r.actions, 'charge')).toMatchObject({ player: 1, npc: 2, playerMore: 0 });
    // Setting models down is part of the move, not an action of its own.
    expect(r.actions.map((a) => a.name)).not.toContain('place');
  });

  it('reads the same whichever seat the person took', () => {
    const [a, b] = [report(game()), report(mirrored())];
    expect(b).toEqual(a);
  });

  it('gives a range for a win rate and marks groups too small to read', () => {
    expect(wilson(0, 10)[0]).toBe(0);
    expect(wilson(0, 10)[1]).toBeCloseTo(0.278, 2);
    expect(wilson(50, 100)[0]).toBeCloseTo(0.404, 2);
    const many = Array.from({ length: MIN_GAMES }, () => game());
    expect(report(...many).all.enough).toBe(true);
    expect(reportText(report(...many))).toContain('true win rate between 0% and 28%');
    expect(reportText(report(...many.slice(1)))).toContain('too few games to read');
    expect(reportText(report(game({ winner: 1 })))).toContain('lost none');
  });
});
