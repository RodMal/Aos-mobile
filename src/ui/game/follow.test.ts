import { beforeAll, describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { engine, scenario } from '../../game.js';
import type { GameEvent, GameState } from '../../engine/index.js';
import { follow, recap } from './follow.js';
import { phaseKey } from './reactionSkip.js';
import type { HistoryEntry } from './session.js';

describe('following the opponent', () => {
  const history: HistoryEntry[] = [];
  const states: GameState[] = [];
  beforeAll(() => {
    let state = engine.newGame(3);
    while (state.round < 3) {
      const d = engine.decision(state);
      if (!d) break;
      const action = chooseAction(engine, state);
      const next = engine.apply(state, action);
      history.push({ action, actor: d.player, before: state, events: next.events });
      state = next.state;
      states.push(state);
    }
  });
  const at = (n: number) => ({ history: history.slice(0, n), state: states[n - 1]! });
  /** The first moment after an event of player 1 that `ok` picks. */
  const after = (ok: (e: GameEvent, before: GameState) => boolean) =>
    history.findIndex((h, i) => {
      const next = states[i]!;
      return h.events.some((e) => ok(e, h.before)) && phaseKey(next) === phaseKey(h.before);
    }) + 1;

  it('draws a trail from where a unit stood to where it stands', () => {
    const n = after(
      (e, s) => e.t === 'moved' && e.kind === 'normal' && s.units[e.unit]!.owner === 1,
    );
    const { trails } = follow(scenario, at(n), 1);
    const last = trails.at(-1)!;
    expect(last.latest).toBe(true);
    expect(trails.filter((t) => t.latest)).toHaveLength(1);
    expect(Math.hypot(last.to.x - last.from.x, last.to.y - last.from.y)).toBeGreaterThan(0.25);
    // The other side's own moves have no trail.
    expect(follow(scenario, at(n), 0).trails).toEqual([]);
  });

  it('draws a line for each unit attacked, with the damage', () => {
    const n = after((e, s) => e.t === 'attacks' && s.units[e.attacker]!.owner === 1);
    const { strikes } = follow(scenario, at(n), 1);
    expect(strikes.length).toBeGreaterThan(0);
    const total = history[n - 1]!.events.reduce(
      (sum, e) => sum + (e.t === 'attacks' ? e.damage : 0),
      0,
    );
    expect(strikes.reduce((sum, s) => sum + s.damage, 0)).toBe(total);
  });

  it('starts afresh with each phase', () => {
    const n = history.findIndex((h, i) => phaseKey(states[i]!) !== phaseKey(h.before)) + 1;
    expect(follow(scenario, at(n), 1)).toEqual({ trails: [], strikes: [] });
  });

  it('tells a turn in at most seven lines', () => {
    for (const round of [1, 2]) {
      const lines = recap(history, round, 1);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.length).toBeLessThanOrEqual(7);
      expect(lines.join(' ')).not.toMatch(/undefined|\b\d:\d/);
    }
    expect(recap(history, 9, 1)).toEqual([]);
  });

  it('names who was hit, by whom, and the worst first', () => {
    const units = {
      '0:1': { name: 'Dryads', owner: 0 },
      '0:2': { name: 'Durthu', owner: 0 },
      '1:1': { name: 'Mortar', owner: 1 },
      '1:2': { name: 'Clanshields', owner: 1 },
      '1:3': { name: 'Clanshields', owner: 1 },
    };
    const before = {
      round: 2,
      active: 1,
      units: Object.fromEntries(Object.entries(units).map(([id, u]) => [id, { id, ...u }])),
      unitOrder: Object.keys(units),
    } as unknown as GameState;
    const hit = (attacker: string, target: string, damage: number) =>
      ({ t: 'attacks', attacker, target, damage }) as GameEvent;
    const hurt = (unit: string, amount: number, slain: number, destroyed: boolean): GameEvent => ({
      t: 'damage',
      unit,
      amount,
      slain,
      destroyed,
      source: '',
    });
    const events: GameEvent[] = [
      { t: 'moved', unit: '1:2', kind: 'charge', dice: [3, 4], distance: 6 },
      hit('1:1', '0:2', 3),
      hurt('0:2', 3, 0, false),
      hit('1:2', '0:1', 9),
      hurt('0:1', 9, 9, true),
    ];
    expect(recap([{ action: { t: 'pass' }, actor: 1, before, events }], 2, 1)).toEqual([
      'Charged with Clanshields 1.',
      'Dryads: destroyed by Clanshields 1.',
      'Durthu: 3 damage from Mortar.',
    ]);
  });
});
