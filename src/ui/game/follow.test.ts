import { beforeAll, describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { engine, scenario } from '../../game.js';
import type { GameEvent, GameState } from '../../engine/index.js';
import { follow, recap } from './follow.js';
import { phaseKey } from './reactionSkip.js';
import type { HistoryEntry } from './session.js';

describe('following the battle', () => {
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
    const n = after(
      (e, s) => e.t === 'damage' && / \(shoot\)$/.test(e.source) && s.units[e.unit]!.owner === 0,
    );
    const { strikes } = follow(scenario, at(n), 1);
    expect(strikes.length).toBeGreaterThan(0);
    expect(strikes.every((s) => s.owner === 1)).toBe(true);
    const total = history[n - 1]!.events.reduce(
      (sum, e) => sum + (e.t === 'damage' && / \((shoot|fight)\)$/.test(e.source) ? e.amount : 0),
      0,
    );
    expect(strikes.reduce((sum, s) => sum + s.damage, 0)).toBe(total);
  });

  it("draws the player's own attacks too, whoever's turn is followed", () => {
    const n = after((e, s) => e.t === 'attacks' && s.units[e.attacker]!.owner === 0);
    const { strikes } = follow(scenario, at(n), 1);
    expect(strikes.length).toBeGreaterThan(0);
    expect(strikes.every((s) => s.owner === 0)).toBe(true);
  });

  it('marks a destroyed unit where it stood, until the next phase', () => {
    const n = after((e) => e.t === 'damage' && e.destroyed);
    const dead = history[n - 1]!.events.find((e) => e.t === 'damage' && e.destroyed);
    const { falls } = follow(scenario, at(n), 1);
    expect(falls.map((f) => f.unit)).toContain((dead as { unit: string }).unit);
    const later = history.findIndex(
      (h, i) =>
        i >= n &&
        !['combat', 'end'].includes(h.before.phase) &&
        i > 0 &&
        phaseKey(h.before) !== phaseKey(history[n - 1]!.before),
    );
    expect(follow(scenario, at(later), 1).falls).toEqual([]);
  });

  it('starts afresh with each phase', () => {
    const n = history.findIndex((h, i) => phaseKey(states[i]!) !== phaseKey(h.before)) + 1;
    expect(follow(scenario, at(n), 1)).toEqual({ trails: [], strikes: [], falls: [] });
  });

  it('keeps a shot fired back at the end of a phase until something else happens', () => {
    const n = after((e, s) => e.t === 'attacks' && s.units[e.attacker]!.owner !== s.active);
    // Without such a shot in the game played, take an attack and hand its turn to the other side.
    const i = n > 0 ? n - 1 : history.findIndex((h) => h.events.some((e) => e.t === 'attacks'));
    const shot = history[i]!;
    const attack = shot.events.find((e) => e.t === 'attacks') as { attacker: string };
    const owner = shot.before.units[attack.attacker]!.owner;
    const before: GameState = { ...shot.before, active: owner === 0 ? 1 : 0, phase: 'shooting' };
    const state: GameState = { ...states[i]!, active: before.active, phase: 'charge', stack: [] };
    const fired = { ...shot, before };
    const seen = follow(scenario, { history: [fired], state }, before.active);
    expect(seen.strikes.map((s) => s.attacker)).toContain(attack.attacker);
    // The same shot in the shooter's own turn goes with its phase.
    const own = { ...fired, before: { ...before, active: owner } };
    expect(follow(scenario, { history: [own], state }, before.active).strikes).toEqual([]);
    // The next move wipes it.
    const moved: HistoryEntry = {
      action: { t: 'pass' },
      actor: before.active,
      before: state,
      events: [{ t: 'moved', unit: attack.attacker, kind: 'charge', dice: [1, 2], distance: 3 }],
    };
    expect(follow(scenario, { history: [fired, moved], state }, before.active).strikes).toEqual([]);
  });

  it('tells a turn in a few lines, naming every unit destroyed', () => {
    for (const round of [1, 2])
      for (const player of [0, 1] as const) {
        const lines = recap(history, round, player, 0).map((l) => l.text);
        if (player === 1) expect(lines.length).toBeGreaterThan(0);
        expect(lines.join(' ')).not.toMatch(/undefined|\b\d:\d/);
        const dead = history
          .filter((h) => h.before.round === round && h.before.active === player)
          .flatMap((h) => h.events.filter((e) => e.t === 'damage' && e.destroyed));
        expect(lines.filter((l) => l.includes('destroyed'))).toHaveLength(dead.length);
      }
    expect(recap(history, 9, 1, 0)).toEqual([]);
  });

  describe('the recap', () => {
    const units = {
      '0:1': { name: 'Dryads', owner: 0 },
      '0:2': { name: 'Alarielle', owner: 0 },
      '1:1': { name: 'Mortar', owner: 1 },
      '1:2': { name: 'Wrathmongers', owner: 1 },
      '1:3': { name: 'Wrathmongers', owner: 1 },
    };
    const before = (active: 0 | 1) =>
      ({
        round: 2,
        active,
        units: Object.fromEntries(Object.entries(units).map(([id, u]) => [id, { id, ...u }])),
        unitOrder: Object.keys(units),
      }) as unknown as GameState;
    const hit = (attacker: string, target: string, damage: number) =>
      ({ t: 'attacks', attacker, target, damage }) as GameEvent;
    const hurt = (
      unit: string,
      amount: number,
      slain: number,
      destroyed: boolean,
      source: string,
    ): GameEvent => ({ t: 'damage', unit, amount, slain, destroyed, source });
    const entry = (active: 0 | 1, events: GameEvent[]): HistoryEntry => ({
      action: { t: 'pass' },
      actor: active,
      before: before(active),
      events,
    });
    const texts = (history: HistoryEntry[], player: 0 | 1) =>
      recap(history, 2, player, 0).map((l) => l.text);

    it('names who was hit, by whom, and the destroyed first', () => {
      const events: GameEvent[] = [
        { t: 'moved', unit: '1:2', kind: 'charge', dice: [3, 4], distance: 6 },
        hit('1:1', '0:2', 3),
        hurt('0:2', 3, 0, false, 'Mortar (shoot)'),
        hit('1:2', '0:1', 9),
        hurt('0:1', 9, 9, true, 'Wrathmongers (fight)'),
      ];
      expect(texts([entry(1, events)], 1)).toEqual([
        'Charged with Wrathmongers 1.',
        'Dryads: destroyed by Wrathmongers 1.',
        'Alarielle: 3 damage from Mortar.',
      ]);
    });

    it('credits each source with its own damage, also when it lands an entry later', () => {
      const turn = [
        entry(1, [hit('1:3', '0:2', 9)]),
        // Fight Through the Pain took one off.
        entry(1, [hurt('0:2', 8, 0, false, 'Wrathmongers (fight)')]),
        entry(1, [hurt('0:2', 6, 0, false, 'Bloodfury')]),
      ];
      expect(texts(turn, 1)).toEqual([
        'Alarielle: 14 damage, 8 from Wrathmongers 2 and 6 from Bloodfury.',
      ]);
    });

    it("lists both sides' losses in the player's own turn, not the player's moves", () => {
      const turn = [
        entry(0, [
          { t: 'moved', unit: '0:2', kind: 'charge', dice: [3, 4], distance: 6 },
          hit('0:2', '1:2', 19),
          hurt('1:2', 19, 5, true, 'Alarielle (fight)'),
          hit('1:3', '0:1', 2),
          hurt('0:1', 2, 2, false, 'Wrathmongers (fight)'),
          hurt('1:1', 0, 1, true, 'Banish Manifestation'),
        ]),
      ];
      expect(recap(turn, 2, 0, 0)).toEqual([
        { owner: 1, text: 'Wrathmongers 1: destroyed by Alarielle.' },
        { owner: 1, text: 'Mortar: destroyed by Banish Manifestation.' },
        { owner: 0, text: 'Dryads: 2 models lost to Wrathmongers 2.' },
      ]);
    });
  });
});
