import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { engine, scenario } from '../../game.js';
import { profileOf, type GameState } from '../../engine/index.js';
import { attackRisks, healthLeft, painSaves, percent } from './danger.js';

/** The first moment of a game played by the computer that `ok` picks. */
function moment(seed: number, ok: (s: GameState) => boolean): GameState {
  let s = engine.newGame(seed);
  while (engine.decision(s)) {
    if (ok(s)) return s;
    s = engine.apply(s, chooseAction(engine, s)).state;
  }
  throw new Error('never reached');
}

describe('danger', () => {
  it('counts the health of every model left', () => {
    const s = engine.newGame(1);
    const unit = Object.values(s.units).find((u) => u.models.length > 1)!;
    const { health } = profileOf(scenario, unit);
    expect(healthLeft(scenario, { ...unit, damage: 1 })).toBe(unit.models.length * health - 1);
  });

  it('gives the chance that rage dice save a unit', () => {
    const s = engine.newGame(1);
    const alone = Object.values(s.units).find((u) => u.models.length === 1)!;
    const { health } = profileOf(scenario, alone);
    const unit = { ...alone, damage: health - 7 };
    // Seven health left against seven damage: one 3+ among four dice is enough.
    expect(painSaves(scenario, s, unit, 7, 4)).toBeCloseTo(1 - (1 / 3) ** 4);
    expect(painSaves(scenario, s, unit, 9, 3)).toBeCloseTo((2 / 3) ** 3);
    expect(painSaves(scenario, s, unit, 10, 3)).toBe(0);
    expect(painSaves(scenario, s, unit, 7, 0)).toBe(0);
  });

  it('gives the risk of the waiting attacks, lower with All-out Defence', () => {
    const waits = (s: GameState) => {
      const d = engine.decision(s);
      return d?.kind === 'reaction' && s.stack[s.stack.length - 2]?.t === 'resolve' ? d : null;
    };
    const defended = (s: GameState) =>
      waits(s)!.options.flatMap((o) => (o.command === 'allOutDefence' ? [o.unit] : []));
    const s = moment(1, (now) => {
      const d = waits(now);
      return !!d && attackRisks(engine, now, d.player, defended(now)).some((r) => r.risk > 0.3);
    });
    const before = JSON.stringify(s);
    const r = attackRisks(engine, s, waits(s)!.player, defended(s))[0]!;
    expect(r.left).toBe(healthLeft(scenario, s.units[r.unit]!));
    expect(r.risk).toBeLessThanOrEqual(1);
    expect(r.defended).toBeLessThan(r.risk);
    // Thrown on copies: the game itself has not moved.
    expect(JSON.stringify(s)).toBe(before);
    expect(attackRisks(engine, s, waits(s)!.player, [])[0]!.defended).toBeNull();
  });

  it('is empty when no attack waits', () => {
    expect(attackRisks(engine, engine.newGame(1), 0, [])).toEqual([]);
  });

  it('puts a chance in words', () => {
    expect(percent(0.988)).toBe('99%');
    expect(percent(0.999)).toBe('over 99%');
    expect(percent(0.36, 5)).toBe('35%');
    expect(percent(0.01, 5)).toBe('under 5%');
    expect(percent(0.99, 5)).toBe('over 95%');
    expect(percent(1, 5)).toBe('100%');
  });
});
