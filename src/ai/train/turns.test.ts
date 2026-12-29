import { describe, expect, it } from 'vitest';
import { SIM_LISTS } from '../../data/lists.js';
import { createEngine, createScenario, unitsOf, type GameState } from '../../engine/index.js';
import { chooseAction } from '../baseline.js';
import { championTurn, measureTurn, meanOf, ownTurns, summariseTurns } from './turns.js';
import type { GameDigest } from './digest.js';

const engine = createEngine(createScenario(SIM_LISTS));

function firstTurn(): GameState {
  let s = engine.newGame(3);
  for (let d = engine.decision(s); d?.kind !== 'main'; d = engine.decision(s)) {
    s = engine.apply(s, chooseAction(engine, s)).state;
  }
  return s;
}

describe('the same turn twice', () => {
  const start = firstTurn();
  const turn = championTurn(engine, start, chooseAction, 0);

  it('plays exactly one turn, the same for the same dice number', () => {
    expect(turn.end.active).not.toBe(start.active);
    expect(turn.end.turnIndex).toBe(1);
    expect(championTurn(engine, start, chooseAction, 0).end).toEqual(turn.end);
    expect(championTurn(engine, start, chooseAction, 1).end).not.toEqual(turn.end);
  });

  it('measures what the turn changed, for the player whose turn it was', () => {
    const me = start.active;
    const end = structuredClone(turn.end);
    const enemy = unitsOf(end, me === 0 ? 1 : 0).find(
      (u) => engine.scenario.profiles[u.profileId]!.points > 0,
    )!;
    const before = measureTurn(engine, { ...turn, end });
    enemy.status = 'destroyed';
    end.players[me].vp += 3;
    const actions = { 'movement.move.run': 2, 'charge.charge': 1, 'hero.ability.x': 4 };
    const after = measureTurn(engine, { start, end, actions });
    expect(after['VP scored']).toBe(before['VP scored']! + 3);
    expect(after['enemy points destroyed']).toBe(
      before['enemy points destroyed']! + engine.scenario.profiles[enemy.profileId]!.points,
    );
    expect(after).toMatchObject({ runs: 2, charges: 1, 'abilities used': 4, 'normal moves': 0 });
  });

  it("keeps the person's turns today's engine can play", () => {
    const broken = structuredClone(turn);
    Object.values(broken.start.units)[0]!.profileId = 'gone';
    const digest = { own: [turn, broken] } as unknown as GameDigest;
    expect(ownTurns(engine, digest)).toEqual([turn]);
  });

  it('compares turn by turn', () => {
    expect(meanOf([{ a: 1 }, { a: 3 }])).toEqual({ a: 2 });
    const row = (person: number, champion: number) => ({
      round: 1,
      person: { a: person },
      champion: { a: champion },
    });
    expect(summariseTurns([row(5, 1), row(3, 1)])).toEqual([
      { name: 'a', person: 4, champion: 1, gap: 3, se: 1 },
    ]);
    expect(summariseTurns([])).toEqual([]);
  });
});
