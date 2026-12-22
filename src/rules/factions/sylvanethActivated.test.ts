/**
 * SY2: the Sylvaneth abilities a player chooses to use in the hero, shooting and combat phases
 * and at the end of a turn, from data/factions/sylvaneth.json; readings from I802.
 */
import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  effectsOnUnit,
  slainRetaliationDice,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { endOfPhaseAbilities, startOfCombatAbilities } from '../../engine/anyPhase.js';
import { weaponMods, weaponTargets } from '../../engine/combat.js';
import { allocateDamage } from '../../engine/damage.js';
import type { GameState } from '../../engine/index.js';
import { modelsWithinRangeOf, profileOf } from '../../engine/query.js';
import { applyUntil, enterCombat, weapon } from '../../engine/test-helpers.js';
import type { Action, GameEvent, StepResult, UnitId } from '../../engine/types.js';
import { spendRageToNegateDamage } from '../core/fury.js';
import {
  activatedTurnEnd,
  AMULET_ID,
  ANGER_THE_HIVE_ID,
  askLashAfterCoveringFire,
  CRASHING_IMPACT_ID,
  DARK_FOREST_ID,
  DEAFENING_DRONE_ID,
  ELDEST_ID,
  GLAIVE_ID,
  IRONBARK_ID,
  LASH_AND_TANGLE_ID,
  memoriesStartOfTurn,
  MEMORIES_ID,
  NECTAR_ID,
  PARASPITES_ID,
  recordDamage,
  recordFallen,
  SACRED_QUARRY_ID,
  SLAY_THE_TRESPASSERS_ID,
  SOULSHRIEK_ID,
  STEADY_AIM_ID,
  STRANGLING_GRASP_ID,
  TANGLETHORN_ID,
} from './sylvanethActivated.js';
import { SYLVANETH_EXTENSION } from './sylvanethExtension.js';
import { notesOf, sylvanethSetup, type SylvanethName } from './sylvaneth.fixtures.js';

const base = sylvanethSetup();
const { scenario, engine, idOf } = base;
const KROAK = '1:0';
const KROXIGOR = '1:2';
const LANCERS = '1:4';
const SKINKS = '1:7';

type Setup = typeof base;

const has = (s: GameState, unit: UnitId, id: string): boolean =>
  effectsOnUnit(s, unit).some((e) => e.id === id);

/** The start-of-combat options of `player` for one ability, by unit. */
const combat = (x: Setup, s: GameState, id: string, player: 0 | 1 = 0) =>
  startOfCombatAbilities(x.scenario, s, player).filter((o) => o.abilityId === id);

/** Uses a combat ability from the open window, on a die that `accept` likes. */
function useInCombat(
  x: Setup,
  s: GameState,
  action: Omit<Extract<Action, { t: 'ability' }>, 't'>,
  accept: (r: StepResult) => boolean = () => true,
): StepResult {
  return applyUntil(x.engine, s, { t: 'ability', ...action }, accept);
}

const attack = (id: UnitId, target: UnitId, name: string, mode: 'shoot' | 'fight'): GameEvent => ({
  t: 'attacks',
  attacker: id,
  target,
  weapon: name,
  mode,
  attacks: 1,
  hits: 1,
  crits: 0,
  wounds: 1,
  unsaved: 1,
  mortal: 0,
  damage: 1,
  warded: 0,
  dice: { hit: [], wound: [], save: [], ward: [] },
});

describe('Sacred Quarry (Followers Of Kurnoth, c880-7052-a9f5-e4dd; I802)', () => {
  const x = sylvanethSetup({ formation: 'Followers Of Kurnoth' });
  it('+1 to hit for the picked unit while wholly within 12" of the enemy general', () => {
    const s = x.arena(
      [
        ['Dryads', 30, 22],
        [KROAK, 30, 30],
        [SKINKS, 50, 30],
      ],
      'hero',
    );
    const option = (st: GameState) =>
      x.engine
        .unitOptions(st, x.idOf('Dryads'))
        .filter((o) => o.t === 'ability' && o.abilityId === SACRED_QUARRY_ID);
    expect(option(s)).toHaveLength(1);
    const r = x.engine.apply(s, {
      t: 'ability',
      unit: x.idOf('Dryads'),
      abilityId: SACRED_QUARRY_ID,
    }).state;
    expect(option(r)).toHaveLength(0);
    const hit = (st: GameState) =>
      weaponMods(x.scenario, st, x.unit(st, 'Dryads'), st.units[SKINKS]!, weapon(), 'fight').hit;
    const before = hit(s);
    expect(hit(r) - before).toBe(1);
    // Kroak (the general) further away: no bonus.
    const far = structuredClone(r);
    far.units[KROAK]!.models[0]!.y = 42;
    far.units[KROAK]!.models[0]!.x = 50;
    expect(hit(far)).toBe(before);
    // Other formations do not have it.
    expect(
      engine.unitOptions(base.arena([['Dryads', 30, 22]], 'hero'), idOf('Dryads')),
    ).not.toContainEqual(expect.objectContaining({ abilityId: SACRED_QUARRY_ID }));
  });
});

describe('Memories Of The Fallen (Glade Defenders, 5e1f-17c8-15aa-6e7f; I803)', () => {
  const x = sylvanethSetup({ formation: 'Glade Defenders' });
  it('asks at the start of a turn for as many units as fell in the previous one', () => {
    const s = x.arena(
      [
        ['Dryads', 30, 22],
        ['Tree-Revenants', 20, 22],
        ['Branchwych', 40, 22],
      ],
      'hero',
    );
    const ctx = x.ctxOf(s);
    // Everything the arena removed counts as long gone.
    recordFallen(ctx, 0);
    memoriesStartOfTurn(ctx, 0);
    s.stack = [];
    memoriesStartOfTurn(ctx, 0);
    expect(s.stack).toEqual([]);
    const lost = x.unit(s, 'Branchwych');
    lost.status = 'destroyed';
    recordFallen(ctx, 0);
    memoriesStartOfTurn(ctx, 0);
    expect(s.stack).toHaveLength(1);
    expect(s.stack[0]).toMatchObject({ t: 'packChoice', key: MEMORIES_ID, max: 1 });
    const frame = s.stack.pop();
    if (frame?.t !== 'packChoice') throw new Error('no question');
    SYLVANETH_EXTENSION.onChoice!(ctx, frame, [x.idOf('Tree-Revenants')]);
    const trees = x.unit(s, 'Tree-Revenants');
    const attacks = (w: ReturnType<typeof weapon>) =>
      abilityWeapon(x.scenario, s, trees, w).attacks.plus;
    expect(attacks(weapon())).toBe(2);
    expect(attacks(weapon({ kind: 'ranged' }))).toBe(1);
    expect(attacks(weapon({ abilities: [{ t: 'companion' }] }))).toBe(1);
    // The turn after, nothing fell in the previous turn.
    s.stack = [];
    memoriesStartOfTurn(ctx, 0);
    expect(s.stack).toEqual([]);
  });
});

describe('Soulshriek (Grove Guardian, 59a8-f26c-1cfe-79dc)', () => {
  it('each model of a Revenant unit slain by a combat attack rolls a dice, 5+ hurts the attacker', () => {
    const s = enterCombat(
      engine,
      base.arena(
        [
          ['Grove Guardian', 30, 14],
          ['Tree-Revenants', 30, 20],
          ['Dryads', 38, 16],
          [KROXIGOR, 30, 24],
        ],
        'charge',
      ),
    );
    expect(combat(base, s, SOULSHRIEK_ID)).toHaveLength(1);
    const r = useInCombat(base, s, {
      unit: idOf('Grove Guardian'),
      abilityId: SOULSHRIEK_ID,
    }).state;
    expect(has(r, idOf('Tree-Revenants'), SOULSHRIEK_ID)).toBe(true);
    // The engine rolls these dice for each model slain, 5+ being 1 mortal damage (I181).
    expect(slainRetaliationDice(scenario, r, r.units[idOf('Tree-Revenants')]!)).toEqual([
      { dice: 1, source: 'Soulshriek' },
    ]);
    expect(has(r, idOf('Dryads'), SOULSHRIEK_ID)).toBe(false);
    expect(combat(base, r, SOULSHRIEK_ID)).toHaveLength(0);
  });
});

describe('Tanglethorn Thicket and Crashing Impact (Kurnoth Hunters)', () => {
  const field = (name: SylvanethName) =>
    base.arena(
      [
        [name, 30, 20],
        [KROXIGOR, 30, 24.6],
      ],
      'charge',
    );

  it('Tanglethorn Thicket: 3+ on a dice for each model in combat, only against a charger', () => {
    const name: SylvanethName = 'Kurnoth Hunters with Kurnoth Scythes';
    const quiet = enterCombat(engine, field(name));
    expect(combat(base, quiet, TANGLETHORN_ID)).toHaveLength(0);
    const s = field(name);
    s.units[KROXIGOR]!.charged = true;
    const open = enterCombat(engine, s);
    expect(combat(base, open, TANGLETHORN_ID)[0]?.targets).toEqual([KROXIGOR]);
    const models = modelsWithinRangeOf(
      scenario,
      open.units[idOf(name)]!,
      open.units[KROXIGOR]!,
      3,
    ).length;
    const r = useInCombat(base, open, {
      unit: idOf(name),
      abilityId: TANGLETHORN_ID,
      target: KROXIGOR,
    });
    const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Tanglethorn Thicket');
    expect(roll?.t === 'roll' && roll.dice.length).toBe(models);
    const mortal = roll?.t === 'roll' ? roll.dice.filter((d) => d >= 3).length : -1;
    expect(notesOf(r.events)).toContain(`Tanglethorn Thicket: ${mortal} mortal damage`);
    expect(combat(base, r.state, TANGLETHORN_ID)).toHaveLength(0);
  });

  it('Crashing Impact: only when the unit itself charged', () => {
    const name: SylvanethName = 'Kurnoth Hunters with Kurnoth Greatswords';
    expect(combat(base, enterCombat(engine, field(name)), CRASHING_IMPACT_ID)).toHaveLength(0);
    const s = field(name);
    s.units[idOf(name)]!.charged = true;
    const open = enterCombat(engine, s);
    expect(combat(base, open, CRASHING_IMPACT_ID)[0]?.targets).toEqual([KROXIGOR]);
    const r = useInCombat(base, open, {
      unit: idOf(name),
      abilityId: CRASHING_IMPACT_ID,
      target: KROXIGOR,
    });
    expect(notesOf(r.events)).toContain('Crashing Impact');
  });

  it('Crashing Impact can target enemy faction terrain, Tanglethorn Thicket cannot (owner, I831)', () => {
    const terrain = '1:terrain';
    const name: SylvanethName = 'Kurnoth Hunters with Kurnoth Greatswords';
    const s = base.arena(
      [
        [name, 28, 20],
        [terrain, 34, 20],
      ],
      'charge',
    );
    s.units[idOf(name)]!.charged = true;
    const open = enterCombat(engine, s);
    expect(combat(base, open, CRASHING_IMPACT_ID)[0]?.targets).toEqual([terrain]);
    expect(combat(base, open, TANGLETHORN_ID)).toHaveLength(0);
    const r = useInCombat(
      base,
      open,
      { unit: idOf(name), abilityId: CRASHING_IMPACT_ID, target: terrain },
      (x) => x.state.units[terrain]!.damage > 0,
    );
    expect(notesOf(r.events)).toContain('mortal damage to');
  });
});

describe('Eldest Of Elders (Treelord Ancient, e098-e999-62c9-9fdb)', () => {
  it('each Forest Elder in its combat range, itself included, gets +1 to hit on a 3+', () => {
    const s = enterCombat(
      engine,
      base.arena(
        [
          ['Treelord Ancient', 28, 20],
          ['Treelord', 33, 20],
          [KROXIGOR, 30, 26],
        ],
        'charge',
      ),
    );
    const r = useInCombat(
      base,
      s,
      { unit: idOf('Treelord Ancient'), abilityId: ELDEST_ID },
      (x) =>
        has(x.state, idOf('Treelord'), ELDEST_ID) &&
        has(x.state, idOf('Treelord Ancient'), ELDEST_ID),
    ).state;
    const hit = (st: GameState, mode: 'fight' | 'shoot') =>
      weaponMods(scenario, st, st.units[idOf('Treelord')]!, st.units[KROXIGOR]!, weapon(), mode)
        .hit;
    expect(hit(r, 'fight') - hit(s, 'fight')).toBe(1);
    expect(hit(r, 'shoot') - hit(s, 'shoot')).toBe(0);
    expect(combat(base, r, ELDEST_ID)).toHaveLength(0);
  });
});

describe('Deafening Drone (Revenant Seekers, 5619-8dcb-deb0-fc9)', () => {
  it('-1 Attacks for an enemy in combat, unless the Seekers charged; never below 1', () => {
    const at = () =>
      base.arena(
        [
          ['Revenant Seekers', 30, 20],
          [KROXIGOR, 30, 25],
        ],
        'charge',
      );
    const charged = at();
    charged.units[idOf('Revenant Seekers')]!.charged = true;
    expect(combat(base, enterCombat(engine, charged), DEAFENING_DRONE_ID)).toHaveLength(0);
    const r = useInCombat(base, enterCombat(engine, at()), {
      unit: idOf('Revenant Seekers'),
      abilityId: DEAFENING_DRONE_ID,
      target: KROXIGOR,
    }).state;
    const attacks = (plus: number) =>
      abilityWeapon(scenario, r, r.units[KROXIGOR]!, weapon({ attacks: { n: 0, sides: 0, plus } }))
        .attacks.plus;
    expect(attacks(4)).toBe(3);
    expect(attacks(1)).toBe(1);
  });
});

describe('Strangling Grasp (Treelord, 8fb-4487-5931-ee4)', () => {
  it('slays 1 model when the dice beats the Health of a visible enemy within 10"', () => {
    const s = enterCombat(
      engine,
      base.arena(
        [
          ['Treelord', 30, 16],
          [SKINKS, 30, 26],
          [KROAK, 50, 40],
        ],
        'charge',
      ),
    );
    expect(combat(base, s, STRANGLING_GRASP_ID)[0]?.targets).toEqual([SKINKS]);
    const alive = (st: GameState) => st.units[SKINKS]!.models.filter((m) => m.alive).length;
    const use = { unit: idOf('Treelord'), abilityId: STRANGLING_GRASP_ID, target: SKINKS };
    const hit = useInCombat(base, s, use, (r) => notesOf(r.events).includes('is slain'));
    expect(alive(hit.state)).toBe(alive(s) - 1);
    const miss = useInCombat(base, s, use, (r) => notesOf(r.events).includes('not above'));
    expect(alive(miss.state)).toBe(alive(s));
  });
});

describe('Slay The Trespassers! (Branchwych, b66d-c010-9494-b5b4)', () => {
  const target = (s: GameState) =>
    engine
      .unitOptions(s, idOf('Branchwych'))
      .flatMap((o) =>
        o.t === 'ability' && o.abilityId === SLAY_THE_TRESPASSERS_ID ? o.targets : [],
      );

  it('an enemy in the overgrowth: +1 to wound for combat attacks on a 3+', () => {
    const s = base.arena(
      [
        ['Branchwych', 30, 14],
        [KROXIGOR, 30, 30],
      ],
      'hero',
      { overgrown: true },
    );
    expect(target(s)).toEqual([KROXIGOR]);
    const r = applyUntil(
      engine,
      s,
      {
        t: 'ability',
        unit: idOf('Branchwych'),
        abilityId: SLAY_THE_TRESPASSERS_ID,
        target: KROXIGOR,
      },
      (x) => has(x.state, KROXIGOR, SLAY_THE_TRESPASSERS_ID),
    ).state;
    const wound = (mode: 'fight' | 'shoot') =>
      weaponMods(scenario, r, r.units[idOf('Branchwych')]!, r.units[KROXIGOR]!, weapon(), mode)
        .wound;
    expect(wound('fight')).toBe(1);
    expect(wound('shoot')).toBe(0);
    expect(target(r)).toEqual([]);
  });

  it('otherwise an enemy it can see in friendly territory', () => {
    // Player 0's territory is the west side of the table.
    const at = (x: number) =>
      target(
        base.arena(
          [
            ['Branchwych', 40, 22],
            [KROXIGOR, x, 24],
          ],
          'hero',
        ),
      );
    expect(at(24)).toEqual([KROXIGOR]);
    expect(at(50)).toEqual([]);
  });
});

describe('Spirit of The Dark Forest and Amberglade Nectar (enhancements; I804)', () => {
  const x = sylvanethSetup({
    enhancements: { 'Arch-Revenant': ['Spirit of The Dark Forest', 'Amberglade Nectar'] },
  });

  it('Spirit of The Dark Forest: halves an enemy Hero’s Move, once, in the enemy hero phase', () => {
    const s = x.arena(
      [
        ['Arch-Revenant', 30, 14],
        [KROAK, 30, 30],
        [SKINKS, 40, 30],
      ],
      'hero',
      {
        active: 1,
      },
    );
    const offers = (st: GameState) =>
      endOfPhaseAbilities(x.scenario, st, 0).filter((o) => o.abilityId === DARK_FOREST_ID);
    expect(offers(s)[0]?.targets).toEqual([KROAK]);
    const ctx = x.ctxOf(s);
    SYLVANETH_EXTENSION.useAbility!(ctx, {
      t: 'ability',
      unit: x.idOf('Arch-Revenant'),
      abilityId: DARK_FOREST_ID,
      target: KROAK,
    });
    const move = profileOf(x.scenario, s.units[KROAK]!).move;
    expect(unitGrants(x.scenario, s, s.units[KROAK]!).moveBonus).toBe(-move / 2);
    expect(offers(s)).toHaveLength(0);
    // Not in the player's own hero phase.
    expect(
      x.engine.unitOptions(
        x.arena(
          [
            ['Arch-Revenant', 30, 14],
            [KROAK, 30, 30],
          ],
          'hero',
        ),
        x.idOf('Arch-Revenant'),
      ),
    ).not.toContainEqual(expect.objectContaining({ abilityId: DARK_FOREST_ID }));
  });

  it('Amberglade Nectar: +1 Damage for Companion weapons attacking the target, others none', () => {
    const s = enterCombat(
      x.engine,
      x.arena(
        [
          ['Arch-Revenant', 30, 18],
          ['Spiterider Lancers', 40, 22],
          [KROXIGOR, 30, 24],
        ],
        'charge',
      ),
    );
    const r = useInCombat(x, s, {
      unit: x.idOf('Arch-Revenant'),
      abilityId: NECTAR_ID,
      target: KROXIGOR,
    }).state;
    const damage = (companion: boolean) =>
      weaponMods(
        x.scenario,
        r,
        r.units[x.idOf('Spiterider Lancers')]!,
        r.units[KROXIGOR]!,
        weapon(companion ? { abilities: [{ t: 'companion' }] } : {}),
        'fight',
      ).damage;
    expect(damage(true)).toBe(1);
    expect(damage(false)).toBe(0);
  });
});

describe('Steady Aim (Kurnoth Greatbows, ff9f-8de9-ac4b-806f)', () => {
  const bows: SylvanethName = 'Kurnoth Hunters with Kurnoth Greatbows';
  it('+1 to hit shooting for a unit that has not moved or been set up this turn', () => {
    const s = base.arena(
      [
        [bows, 30, 14],
        [KROXIGOR, 30, 30],
      ],
      'shooting',
    );
    const offers = (st: GameState) =>
      engine
        .unitOptions(st, idOf(bows))
        .filter((o) => o.t === 'ability' && o.abilityId === STEADY_AIM_ID);
    expect(offers(s)).toHaveLength(1);
    const moved = structuredClone(s);
    moved.units[idOf(bows)]!.moved = 'normal';
    expect(offers(moved)).toHaveLength(0);
    const arrived = structuredClone(s);
    arrived.units[idOf(bows)]!.setUpThisTurn = true;
    expect(offers(arrived)).toHaveLength(0);
    const r = engine.apply(s, { t: 'ability', unit: idOf(bows), abilityId: STEADY_AIM_ID }).state;
    const hit = (st: GameState) =>
      weaponMods(
        scenario,
        st,
        st.units[idOf(bows)]!,
        st.units[KROXIGOR]!,
        weapon({ kind: 'ranged' }),
        'shoot',
      ).hit;
    expect(hit(r) - hit(s)).toBe(1);
  });
});

describe('Anger The Hive (Spiteswarm Hive, 78bc-c21d-2d75-b7e7)', () => {
  it('10 more ranged attacks, all at one enemy within 9"', () => {
    const s = base.arena(
      [
        ['Branchwych', 26, 14],
        [KROXIGOR, 30, 28],
        [SKINKS, 38, 30],
      ],
      'shooting',
    );
    const hive = base.summon(s, 'e068-6ce6-9de4-be7e', 30, 21);
    const option = engine
      .unitOptions(s, hive.id)
      .find((o) => o.t === 'ability' && o.abilityId === ANGER_THE_HIVE_ID);
    expect(option?.t === 'ability' && option.targets).toContain(KROXIGOR);
    const r = engine.apply(s, {
      t: 'ability',
      unit: hive.id,
      abilityId: ANGER_THE_HIVE_ID,
      target: KROXIGOR,
    }).state;
    const u = r.units[hive.id]!;
    const swarm = profileOf(scenario, u).weapons.find((w) => w.kind === 'ranged')!;
    expect(abilityWeapon(scenario, r, u, swarm).attacks.plus).toBe(15);
    const targets = weaponTargets(scenario, r, u, 'shoot').flatMap((w) =>
      w.targets.map((t) => t.unit),
    );
    expect(new Set(targets)).toEqual(new Set([KROXIGOR]));
    hive.setUpThisTurn = true;
    expect(engine.unitOptions(s, hive.id)).not.toContainEqual(
      expect.objectContaining({ abilityId: ANGER_THE_HIVE_ID }),
    );
  });
});

describe('Lash And Tangle (Treelord, 34c7-4f3e-b37f-8155; I805)', () => {
  const field = (active: 0 | 1) => {
    const s = base.arena(
      [
        ['Treelord', 30, 16],
        [KROXIGOR, 30, 24],
        [SKINKS, 44, 24],
      ],
      'shooting',
      {
        active,
      },
    );
    const ctx = base.ctxOf(s, [
      attack(idOf('Treelord'), KROXIGOR, 'Strangleroots', 'shoot'),
      attack(idOf('Treelord'), SKINKS, 'Other Weapon', 'shoot'),
    ]);
    recordDamage(ctx, 0);
    return { s, ctx };
  };

  it('in your shooting phase: -1 to hit for an enemy its Strangleroots damaged', () => {
    const { s } = field(0);
    const option = engine
      .unitOptions(s, idOf('Treelord'))
      .find((o) => o.t === 'ability' && o.abilityId === LASH_AND_TANGLE_ID);
    expect(option?.t === 'ability' && option.targets).toEqual([KROXIGOR]);
    const r = applyUntil(
      engine,
      s,
      { t: 'ability', unit: idOf('Treelord'), abilityId: LASH_AND_TANGLE_ID, target: KROXIGOR },
      (x) => has(x.state, KROXIGOR, LASH_AND_TANGLE_ID),
    ).state;
    const hit = (st: GameState) =>
      weaponMods(scenario, st, st.units[KROXIGOR]!, st.units[idOf('Treelord')]!, weapon(), 'fight')
        .hit;
    expect(hit(r)).toBe(-1);
  });

  it('asks right after Covering Fire in the opponent’s shooting phase', () => {
    const { s, ctx } = field(1);
    askLashAfterCoveringFire(ctx, 0);
    expect(s.stack[0]).toMatchObject({ t: 'packChoice', key: LASH_AND_TANGLE_ID, player: 0 });
  });
});

describe('Latching Paraspites (The Twistweald, 2d25-2464-ce12-1c8a; I806)', () => {
  it('asks at the end of any turn; the Infested unit moves 6" at most, but charges as usual', () => {
    const s = base.arena(
      [
        ['The Twistweald', 30, 20],
        [LANCERS, 30, 25],
      ],
      'end',
    );
    const ctx = base.ctxOf(s);
    activatedTurnEnd(ctx, 0);
    const frame = s.stack.pop();
    expect(frame).toMatchObject({ t: 'packChoice', key: PARASPITES_ID });
    if (frame?.t !== 'packChoice') return;
    SYLVANETH_EXTENSION.onChoice!(ctx, frame, [LANCERS]);
    expect(unitGrants(scenario, s, s.units[LANCERS]!).keywords).toContain('INFESTED');
    // Away from the Twistweald, in its own movement phase.
    const t = structuredClone(s);
    for (const m of t.units[idOf('The Twistweald')]!.models) m.y -= 14;
    t.active = 1;
    t.phase = 'movement';
    const allowance = (kind: string) =>
      engine
        .unitOptions(t, LANCERS)
        .flatMap((o) => (o.t === 'move' && o.kind === kind ? [o.allowance] : []))[0];
    expect(allowance('normal')).toBe(6);
    const run = engine.apply(t, { t: 'move', unit: LANCERS, kind: 'run' }).state;
    expect(engine.decision(run)).toMatchObject({ kind: 'place', reason: 'run', allowance: 6 });
  });
});

describe('Wychwood Glaive (f04-8155-a9be-9320; I807)', () => {
  const x = sylvanethSetup({ enhancements: { 'Arch-Revenant': ['Wychwood Glaive'] } });
  it('-1 to save rolls for the battle, even when its bearer has been destroyed', () => {
    const s = x.arena(
      [
        ['Arch-Revenant', 30, 20],
        [KROXIGOR, 30, 24],
      ],
      'combat',
    );
    const arch = x.unit(s, 'Arch-Revenant');
    const ctx = x.ctxOf(s, [attack(arch.id, KROXIGOR, 'Revenant’s Glaive', 'fight')]);
    recordDamage(ctx, 0);
    arch.status = 'destroyed';
    for (const m of arch.models) m.alive = false;
    activatedTurnEnd(ctx, 0);
    const frame = s.stack.pop();
    expect(frame).toMatchObject({ t: 'packChoice', key: GLAIVE_ID });
    if (frame?.t !== 'packChoice') return;
    const save = () =>
      weaponMods(x.scenario, s, x.unit(s, 'Dryads'), s.units[KROXIGOR]!, weapon(), 'fight').save;
    const before = save();
    SYLVANETH_EXTENSION.onChoice!(ctx, frame, [KROXIGOR]);
    expect(save() - before).toBe(-1);
    // The same unit is not offered again.
    activatedTurnEnd(ctx, 0);
    expect(s.stack).toEqual([]);
  });
});

describe('Amulet of Resonance and Aspect of Ironbark (I808)', () => {
  const x = sylvanethSetup({
    enhancements: { 'Arch-Revenant': ['Amulet of Resonance'], Dryads: ['Aspect of Ironbark'] },
  });

  it('Amulet of Resonance: a ritual point to Priests near its bearer after rage dice for it', () => {
    const s = x.arena(
      [
        ['Arch-Revenant', 30, 20],
        ['Grove Guardian', 34, 20],
        ['Warsong Revenant', 55, 40],
      ],
      'end',
    );
    const ctx = x.ctxOf(s);
    activatedTurnEnd(ctx, 0);
    expect(x.unit(s, 'Grove Guardian').ritualPoints ?? 0).toBe(0);
    s.players[0].rageDice = 1;
    spendRageToNegateDamage(ctx, 0, 1, 1, x.unit(s, 'Arch-Revenant'));
    activatedTurnEnd(ctx, 0);
    expect(x.unit(s, 'Grove Guardian').ritualPoints).toBe(1);
    expect(x.unit(s, 'Warsong Revenant').ritualPoints ?? 0).toBe(0);
    expect(
      x.scenario.armies[0].units.some((u) =>
        u.enhancements.some((e) => e.ability.id === AMULET_ID),
      ),
    ).toBe(true);
  });

  it('Aspect of Ironbark: failed pain dice are re-rolled until the re-rolls come to 10 or more', () => {
    const s = x.arena([['Dryads', 30, 20]], 'combat');
    let spent = false;
    for (let rng = 1; rng < 400 && !spent; rng++) {
      const t = structuredClone(s);
      t.rng = rng;
      t.players[0].rageDice = 7;
      const events: GameEvent[] = [];
      const ctx = x.ctxOf(t, events);
      const out = spendRageToNegateDamage(ctx, 0, 7, 7, x.unit(t, 'Dryads'));
      const again = events.find((e) => e.t === 'roll' && e.label.startsWith('Aspect of Ironbark'));
      const failed = out.rolls.filter((d) => d < 3).length;
      const dice = again?.t === 'roll' ? again.dice : [];
      expect(dice).toHaveLength(failed);
      expect(out.damageNegated).toBe(out.rolls.length - failed + dice.filter((d) => d >= 3).length);
      const total = dice.reduce((a, b) => a + b, 0);
      const off = (t.players[0].usedOncePerBattle ?? []).some((k) => k.includes(IRONBARK_ID));
      expect(off).toBe(total >= 10);
      spent = off;
      if (off) {
        t.players[0].rageDice = 7;
        events.length = 0;
        spendRageToNegateDamage(ctx, 0, 7, 7, x.unit(t, 'Dryads'));
        expect(events.some((e) => e.t === 'roll' && e.label.startsWith('Aspect'))).toBe(false);
      }
    }
    expect(spent).toBe(true);
  });
});

describe('Seed of Rebirth (903-c2e1-8982-3ae6; I809)', () => {
  const x = sylvanethSetup({ enhancements: { 'Arch-Revenant': ['Seed of Rebirth'] } });
  it('the first time only: 3+ keeps the bearer and heals D3', () => {
    let saved = 0;
    let lost = 0;
    for (let rng = 1; rng <= 40; rng++) {
      const s = x.arena(
        [
          ['Arch-Revenant', 30, 20],
          [KROXIGOR, 30, 40],
        ],
        'combat',
      );
      s.rng = rng;
      const arch = x.unit(s, 'Arch-Revenant');
      const events: GameEvent[] = [];
      const ctx = x.ctxOf(s, events);
      allocateDamage(ctx, arch, 20, 'test');
      const roll = events.find((e) => e.t === 'roll' && e.label === 'Seed of Rebirth');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      if (die >= 3) {
        saved++;
        expect(arch.status).toBe('battlefield');
        expect(arch.damage).toBeGreaterThanOrEqual(3);
        expect(arch.damage).toBeLessThanOrEqual(5);
        allocateDamage(ctx, arch, 20, 'test');
      } else lost++;
      expect(arch.status).toBe('destroyed');
    }
    expect(saved).toBeGreaterThan(0);
    expect(lost).toBeGreaterThan(0);
  });
});
