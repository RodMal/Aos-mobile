import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import {
  aliveCount,
  createEngine,
  createScenario,
  profileOf,
  type Decision,
  type GameState,
  type ReactionOption,
} from '../../engine/index.js';
import { editable, startGame } from '../../engine/test-helpers.js';
import {
  afterPain,
  couldMatter,
  mute,
  painQuestions,
  phaseKey,
  plannedPain,
  skipsReaction,
  type PainPlan,
} from './reactionSkip.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const ATTACKER = '1:0';

function game(): GameState {
  const s = editable(startGame(engine, 1));
  s.players[0].cp = 2;
  return s;
}

/** Player 0's units, by what the tests need of them. */
function mine(s: GameState, ok: (id: string) => boolean): string {
  const id = s.unitOrder.find(
    (u) => s.units[u]!.owner === 0 && s.units[u]!.status === 'battlefield' && ok(u),
  );
  if (!id) throw new Error('no such unit in the list');
  return id;
}

function reaction(
  trigger: string,
  options: ReactionOption[],
): Extract<Decision, { kind: 'reaction' }> {
  return { kind: 'reaction', player: 0, options, trigger };
}

/** `s` with `options` offered over `under` (attacks, a spell, damage). */
function waiting(s: GameState, under: unknown, options: ReactionOption[]): GameState {
  s.stack = [under, { t: 'reaction', player: 0, options, trigger: '' }] as GameState['stack'];
  return s;
}

const pain = (unit: string, damage: number, maxRageDice: number): ReactionOption => ({
  ability: 'fightThroughThePain',
  unit,
  cost: 0,
  damage,
  maxRageDice,
});

describe('couldMatter', () => {
  it('is false for a command that cannot be paid for', () => {
    const s = game();
    const o: ReactionOption = { command: 'redeploy', unit: mine(s, () => true), cost: 1 };
    expect(couldMatter(scenario, s, 0, o)).toBe(true);
    s.players[0].cp = 0;
    expect(couldMatter(scenario, s, 0, o)).toBe(false);
  });

  it('is false for rage dice that cannot keep the last model alive', () => {
    const s = game();
    const unit = mine(s, () => true);
    const u = s.units[unit]!;
    const health = aliveCount(u) * profileOf(scenario, u).health - u.damage;
    const under = { t: 'allocate', attacker: ATTACKER, mode: 'fight', pending: [] };
    const asks = (damage: number, dice: number) =>
      couldMatter(scenario, waiting(s, under, []), 0, pain(unit, damage, dice));
    expect(asks(1, 1)).toBe(true);
    expect(asks(health, 1)).toBe(true);
    expect(asks(health + 1, 1)).toBe(false);
    expect(asks(health + 1, 2)).toBe(true);
  });

  it('is false for an unbind that cannot beat the casting roll', () => {
    const s = game();
    const o: ReactionOption = { ability: 'unbind', unit: mine(s, () => true), cost: 0 };
    const cast = (roll: number) =>
      couldMatter(scenario, waiting(s, { t: 'spell', unit: ATTACKER, roll }, [o]), 0, o);
    expect(cast(11)).toBe(true);
    expect(cast(20)).toBe(false);
  });

  it('is false for All-out Defence that saves next to nothing on a unit in no danger', () => {
    const s = game();
    // A big unit with a save, attacked by the enemy general's melee weapons.
    const unit = mine(s, (id) => profileOf(scenario, s.units[id]!).save <= 4);
    const attacker = s.units[ATTACKER]!;
    const o: ReactionOption = { command: 'allOutDefence', unit, cost: 1 };
    const asks = (weapons: number) => {
      const melee = profileOf(scenario, attacker).weapons.filter((w) => w.kind === 'melee');
      const under = {
        t: 'resolve',
        unit: ATTACKER,
        mode: 'fight',
        allocations: Array.from({ length: weapons }, () => ({
          weaponId: melee[0]!.id,
          target: unit,
        })),
        allOutAttack: false,
        defended: [],
      };
      return couldMatter(scenario, waiting(s, under, [o]), 0, o);
    };
    expect(asks(20)).toBe(true);
    expect(asks(0)).toBe(false);
    // The same light attack matters to a unit about to fall.
    const real = scenario.profiles[s.units[unit]!.profileId]!;
    const health = (n: number) => {
      scenario.profiles[s.units[unit]!.profileId] = { ...real, health: n };
    };
    try {
      health(1000);
      const light = asks(1);
      health(1);
      s.units[unit]!.models.forEach((m, i) => (m.alive = i === 0));
      expect(asks(1)).toBe(true);
      expect(light).toBe(false);
    } finally {
      scenario.profiles[s.units[unit]!.profileId] = real;
    }
  });
});

describe('skipsReaction', () => {
  const s = game();
  const unit = mine(s, () => true);
  const defence = reaction('fight:1:0', [{ command: 'allOutDefence', unit, cost: 1 }]);

  it('asks by default, and not again this phase once told so', () => {
    expect(skipsReaction(scenario, s, defence, null, false)).toBe(false);
    const muted = mute(null, s, defence);
    expect(skipsReaction(scenario, s, defence, muted, false)).toBe(true);
    // Also when every reaction is asked about: this one was turned down by name.
    expect(skipsReaction(scenario, s, defence, muted, true)).toBe(true);
    const later = { ...s, turnIndex: s.turnIndex + 1 } as GameState;
    expect(skipsReaction(scenario, later, defence, muted, false)).toBe(false);
  });

  it('still asks when something new is on offer', () => {
    const muted = mute(null, s, defence);
    const more = reaction('fight:1:0', [
      ...defence.options,
      { ability: 'pack', abilityId: 'x', name: 'Throngs of the Faithful', unit, cost: 0 },
    ]);
    expect(skipsReaction(scenario, s, more, muted, false)).toBe(false);
    expect(mute(muted, s, more).names).toEqual(['All-out Defence', 'Throngs of the Faithful']);
  });

  it('asks about what cannot matter when the player wants every question, and always about an ambush', () => {
    const broke = { ...s, players: [{ ...s.players[0], cp: 0 }, s.players[1]] } as GameState;
    expect(skipsReaction(scenario, broke, defence, null, false)).toBe(true);
    expect(skipsReaction(scenario, broke, defence, null, true)).toBe(false);
    const ambush = reaction(`ambush:${unit}`, [{ ability: 'mercilessAmbush', unit, cost: 1 }]);
    expect(skipsReaction(scenario, broke, ambush, null, false)).toBe(false);
  });
});

describe('rage dice for several units', () => {
  const s = game();
  const [a, b] = s.unitOrder.filter(
    (id) => s.units[id]!.owner === 0 && s.units[id]!.status === 'battlefield',
  ) as [string, string];
  const under = {
    t: 'allocate',
    attacker: ATTACKER,
    mode: 'fight',
    pending: [
      { target: a, amount: 3 },
      { target: ATTACKER, amount: 2 },
      { target: b, amount: 1 },
    ],
  };
  waiting(s, under, []);

  it('is one question, about the units of the player asked', () => {
    expect(painQuestions(scenario, s, pain(a, 3, 2))).toEqual([
      { unit: a, damage: 3 },
      { unit: b, damage: 1 },
    ]);
  });

  it('answers the later units from the plan, once', () => {
    const plan: PainPlan = {
      phase: phaseKey(s),
      attacker: ATTACKER,
      dice: [{ unit: b, dice: 2 }],
    };
    expect(plannedPain(plan, s, pain(b, 1, 2))).toBe(1);
    expect(plannedPain(plan, s, pain(a, 3, 2))).toBeNull();
    expect(afterPain(plan, b)).toBeNull();
    expect(plannedPain({ ...plan, attacker: '1:1' }, s, pain(b, 1, 2))).toBeNull();
  });
});
