/**
 * SY1: the always-on Sylvaneth abilities outside the built-in list, from
 * data/factions/sylvaneth.json; readings from I800.
 */
import { describe, expect, it } from 'vitest';
import {
  abilitiesOf,
  abilityWeapon,
  coherencyRangeOf,
  unitGrants,
} from '../../engine/abilities/effects.js';
import {
  canCastSpells,
  eligibleUnbinders,
  magicOptionsForUnit,
  remainingPowerLevel,
  wizardLevelOf,
} from '../../engine/abilities/magic.js';
import { mayShoot, weaponMods } from '../../engine/combat.js';
import { casualtyOrder, restoreCoherency } from '../../engine/damage.js';
import { checkMovePlacement } from '../../engine/movement.js';
import { currentPlacement, profileOf } from '../../engine/query.js';
import { weapon } from '../../engine/test-helpers.js';
import type { GameState, UnitState } from '../../engine/types.js';
import { creepingDreadHeroRange, creepingDreadSurcharge } from './seasons.js';
import {
  BITTERNESS_ID,
  FLEET_OF_FOOT_ID,
  FOREST_FIGHTERS_IDS,
  GRACEFUL_LEAPS_ID,
  HUNTERS_ENDURANCE_IDS,
  KARTHAEN_MODEL,
  SWEEPING_BLOWS_DAMAGED_IDS,
  YLTHARI_MODEL,
} from './sylvanethWarscrolls.js';
import { sylvanethSetup, type SylvanethName } from './sylvaneth.fixtures.js';

const { scenario, engine, arena, unit, summon } = sylvanethSetup();
const KROAK = '1:0';
const GUARD = '1:1';
const KROXIGOR = '1:2';
const SKINKS = '1:7';

const has = (u: UnitState, id: string): boolean =>
  abilitiesOf(scenario, u).some((a) => a.id === id);

describe("Hunter's Endurance (all four Kurnoth Hunters; I800)", () => {
  const names: SylvanethName[] = [
    'Kurnoth Hunters with Kurnoth Scythes',
    'Kurnoth Hunters with Kurnoth Greatswords',
    'Kurnoth Hunters with Kurnoth Greatbows',
    'Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy)',
  ];
  const rend = (s: GameState, name: SylvanethName): number =>
    weaponMods(scenario, s, unit(s, GUARD), unit(s, name), weapon({ rend: 2 }), 'fight').rend;

  it.each(names.map((n, i) => [n, HUNTERS_ENDURANCE_IDS[i]!] as const))(
    '%s: -1 Rend against it while wholly within the overgrowth',
    (name, id) => {
      const inside = arena(
        [
          [name, 30, 22],
          [GUARD, 30, 27],
        ],
        'combat',
        { overgrown: true },
      );
      expect(has(unit(inside, name), id)).toBe(true);
      expect(rend(inside, name)).toBe(-1);
      expect(
        rend(
          arena(
            [
              [name, 30, 22],
              [GUARD, 30, 27],
            ],
            'combat',
          ),
          name,
        ),
      ).toBe(0);
    },
  );
});

describe('Battle Damaged (Sweeping Blows: Treelord Ancient ×2, Treelord)', () => {
  const names: SylvanethName[] = [
    'Treelord Ancient',
    'Treelord Ancient (Scourge of Aqshy)',
    'Treelord',
  ];
  it.each(names.map((n, i) => [n, SWEEPING_BLOWS_DAMAGED_IDS[i]!] as const))(
    '%s: 3 Attacks at 10 damage points or more',
    (name, id) => {
      const s = arena([[name, 30, 22]], 'combat');
      const u = unit(s, name);
      expect(has(u, id)).toBe(true);
      const blows = profileOf(scenario, u).weapons.find((w) => w.name === 'Sweeping Blows')!;
      const talons = profileOf(scenario, u).weapons.find((w) => w.name.startsWith('Massive'))!;
      u.damage = 9;
      expect(abilityWeapon(scenario, s, u, blows).attacks.plus).toBe(5);
      u.damage = 10;
      expect(abilityWeapon(scenario, s, u, blows).attacks.plus).toBe(3);
      expect(abilityWeapon(scenario, s, u, talons).attacks.plus).toBe(2);
    },
  );
});

describe('Forest Fighters (Gossamid Archers, Revenant Seekers, Spiterider Lancers)', () => {
  const names: SylvanethName[] = ['Gossamid Archers', 'Revenant Seekers', 'Spiterider Lancers'];
  /** The unit in a line with `gap` inches between bases, moved 1" by the check. */
  const spread = (name: SylvanethName, gap: number) => {
    const s = arena([[name, 20, 22]], 'movement');
    const u = unit(s, name);
    const width = name === 'Gossamid Archers' ? 32 / 25.4 : 75 / 25.4;
    u.models.forEach((m, i) => Object.assign(m, { x: 12 + i * (width + gap), y: 22, rot: 0 }));
    return { s, u };
  };
  it.each(names.map((n, i) => [n, FOREST_FIGHTERS_IDS[i]!] as const))(
    '%s keeps coherency at 2"',
    (name, id) => {
      const { u } = spread(name, 1.8);
      expect(has(u, id)).toBe(true);
      expect(coherencyRangeOf(scenario, u)).toBe(2);
    },
  );

  it('lets its models move and stay up to 2" apart, and no further', () => {
    const codes = (gap: number) => {
      const { s, u } = spread('Gossamid Archers', gap);
      return checkMovePlacement(scenario, s, u, currentPlacement(u), {
        reason: 'normal',
        allowance: 12,
      }).map((v) => v.code);
    };
    expect(codes(1.9)).not.toContain('COHERENCY');
    expect(codes(2.2)).toContain('COHERENCY');
  });

  it('loses no model for being up to 2" apart, unlike a unit with the usual ½"', () => {
    const { s, u } = spread('Gossamid Archers', 1.9);
    expect(restoreCoherency(scenario, s, u)).toBe(0);
    const t = arena([['Tree-Revenants', 20, 22]], 'movement');
    const trees = unit(t, 'Tree-Revenants');
    trees.models.forEach((m, i) => Object.assign(m, { x: 12 + i * 3.1, y: 22, rot: 0 }));
    expect(restoreCoherency(scenario, t, trees)).toBeGreaterThan(0);
  });
});

describe('Ylthari and Karthaen (Wizard (1) while the model lives; I801)', () => {
  it.each([
    ["Ylthari's Guardians", YLTHARI_MODEL],
    ["Skaeth's Wild Hunt", KARTHAEN_MODEL],
  ] as [SylvanethName, number][])('%s casts and unbinds as Wizard (1)', (name, model) => {
    const s = arena(
      [
        [name, 30, 22],
        [KROAK, 30, 35],
      ],
      'hero',
      { overgrown: true },
    );
    const u = unit(s, name);
    expect(profileOf(scenario, u).wizard).toBe(0);
    expect(wizardLevelOf(scenario, u)).toBe(1);
    expect(remainingPowerLevel(scenario, u)).toBe(1);
    expect(
      magicOptionsForUnit(scenario, s, u).some((o) => o.t === 'ability' && o.kind === 'spell'),
    ).toBe(true);
    expect(eligibleUnbinders(scenario, s, unit(s, KROAK)).map((x) => x.id)).toContain(u.id);
    // The engine takes the other models first.
    expect(casualtyOrder(scenario, s, u).slice(0, -2)).not.toContain(model);
    u.models[model]!.alive = false;
    expect(wizardLevelOf(scenario, u)).toBe(0);
    expect(canCastSpells(scenario, u)).toBe(false);
    expect(eligibleUnbinders(scenario, s, unit(s, KROAK)).map((x) => x.id)).not.toContain(u.id);
  });
});

describe('Bitterness of the Soul (a840-8d30-6631-0323)', () => {
  it('adds 1 Damage to Enchanted Glade Weapons for each slain model still missing', () => {
    const s = arena(
      [
        ["Ylthari's Guardians", 30, 22],
        [GUARD, 30, 26],
      ],
      'combat',
    );
    const u = unit(s, "Ylthari's Guardians");
    expect(has(u, BITTERNESS_ID)).toBe(true);
    const damage = (name: string) =>
      weaponMods(scenario, s, u, unit(s, GUARD), weapon({ name }), 'fight').damage;
    expect(damage('Enchanted Glade Weapons')).toBe(0);
    u.models[0]!.alive = false;
    u.models[1]!.alive = false;
    expect(damage('Enchanted Glade Weapons')).toBe(2);
    expect(damage('Revenant Bow')).toBe(0);
    u.models[0]!.alive = true;
    expect(damage('Enchanted Glade Weapons')).toBe(1);
  });
});

describe('Fleet of Foot (6701-0849-f9de-e747)', () => {
  it('shoots and charges after a Run or a Retreat', () => {
    const s = arena(
      [
        ["Skaeth's Wild Hunt", 30, 22],
        [GUARD, 30, 32],
      ],
      'shooting',
    );
    const u = unit(s, "Skaeth's Wild Hunt");
    expect(has(u, FLEET_OF_FOOT_ID)).toBe(true);
    for (const moved of ['run', 'retreat'] as const) {
      u.moved = moved;
      const g = unitGrants(scenario, s, u);
      expect(mayShoot(u, g.runAndShoot, g.retreatAndShoot)).toBe(true);
      s.phase = 'shooting';
      expect(engine.unitOptions(s, u.id).some((o) => o.t === 'shoot')).toBe(true);
      s.phase = 'charge';
      expect(engine.unitOptions(s, u.id).some((o) => o.t === 'charge')).toBe(true);
    }
  });
});

describe('Graceful Leaps (66e3-fc63-291a-5e1b)', () => {
  it('piles in up to 6" and through enemy models; other units only 3" and round them', () => {
    const s = arena(
      [
        ["Kurnoth's Heralds", 30, 20],
        [GUARD, 30, 24.5],
      ],
      'combat',
    );
    const u = unit(s, "Kurnoth's Heralds");
    expect(has(u, GRACEFUL_LEAPS_ID)).toBe(true);
    s.fightPicker = 0;
    const r = engine.apply(s, { t: 'fight', unit: u.id });
    const d = engine.decision(r.state);
    expect(d).toMatchObject({ kind: 'place', reason: 'pileIn', allowance: 6 });

    // A lone Skink stands between the Heralds and the far side: they pass through its models.
    const t = arena(
      [
        ["Kurnoth's Heralds", 30, 20],
        [SKINKS, 30, 22.6],
      ],
      'combat',
    );
    const h = unit(t, "Kurnoth's Heralds");
    const over = currentPlacement(h);
    const codes = (reason: 'pileIn' | 'normal') =>
      checkMovePlacement(
        scenario,
        t,
        h,
        { ...over, models: over.models.map((m) => ({ ...m, y: m.y + 5.9 })) },
        { reason, allowance: 6 },
      ).map((v) => v.code);
    expect(codes('pileIn')).not.toContain('BLOCKED');
    expect(codes('normal')).toContain('BLOCKED');
  });
});

describe('Pain-Induced Frenzy (3fa7-6b88-bc43-4613)', () => {
  it('gives melee weapons Crit (2 Hits) on a turn the unit charged', () => {
    const s = arena([['The Twistweald', 30, 22]], 'combat');
    const u = unit(s, 'The Twistweald');
    const crit = (kind: 'melee' | 'ranged') =>
      abilityWeapon(scenario, s, u, weapon({ kind })).abilities.some((a) => a.t === 'crit2Hits');
    expect(crit('melee')).toBe(false);
    u.charged = true;
    expect(crit('melee')).toBe(true);
    expect(crit('ranged')).toBe(false);
  });
});

describe("Waypiper's Dance (cfe2-4d56-64ae-1b9a)", () => {
  it('adds 1 Damage in combat when the unit did not charge this turn', () => {
    const at = (gap: number) =>
      arena(
        [
          ['Tree-Revenants', 30, 20],
          [GUARD, 30, 20 + gap],
        ],
        'combat',
      );
    const damage = (s: GameState) =>
      weaponMods(scenario, s, unit(s, 'Tree-Revenants'), unit(s, GUARD), weapon(), 'fight').damage;
    const near = at(4);
    expect(damage(near)).toBe(1);
    unit(near, 'Tree-Revenants').charged = true;
    expect(damage(near)).toBe(0);
    expect(damage(at(14))).toBe(0);
  });
});

describe('Aspect of Harvestboon and Spellsinger (enhancements)', () => {
  const x = sylvanethSetup({
    enhancements: {
      Dryads: ['Aspect of Harvestboon'],
      Branchwych: ['Spellsinger'],
      'Arch-Revenant': ['Spellsinger'],
    },
  });

  it('Aspect of Harvestboon: +2" Move wholly within the overgrowth', () => {
    const bonus = (overgrown: boolean) => {
      const s = x.arena([['Dryads', 30, 22]], 'movement', { overgrown });
      return x.engine
        .unitOptions(s, x.idOf('Dryads'))
        .flatMap((o) => (o.t === 'move' ? [o.allowance] : []))[0];
    };
    expect(bonus(true)).toBe(8);
    expect(bonus(false)).toBe(6);
  });

  it('Spellsinger: +1 to a Wizard’s casting rolls; another unit unbinds as Wizard (1)', () => {
    const s = x.arena(
      [
        ['Branchwych', 25, 22],
        ['Arch-Revenant', 35, 22],
        [KROAK, 30, 35],
      ],
      'hero',
      { active: 1 },
    );
    expect(unitGrants(x.scenario, s, x.unit(s, 'Branchwych')).castingRollBonus).toBe(1);
    const arch = x.unit(s, 'Arch-Revenant');
    expect(unitGrants(x.scenario, s, arch).castingRollBonus).toBeUndefined();
    const unbinders = () => eligibleUnbinders(x.scenario, s, x.unit(s, KROAK)).map((u) => u.id);
    expect(unbinders()).toContain(arch.id);
    arch.castsUsed = 1;
    expect(unbinders()).not.toContain(arch.id);
    // It unbinds only: no spells.
    expect(canCastSpells(x.scenario, arch)).toBe(false);
  });
});

describe('Fear of The Deepwoods (Outcasts, f18a-6e1-a8c9-c743)', () => {
  it('needs a Hero wholly within 6", not 12", to escape Creeping Dread', () => {
    const outcasts = sylvanethSetup({ formation: 'Outcasts' });
    expect(creepingDreadHeroRange(outcasts.scenario, 0)).toBe(6);
    expect(creepingDreadHeroRange(scenario, 0)).toBe(12);
    const surcharge = (x: typeof outcasts, gap: number) => {
      const s = x.arena(
        [
          ['Dryads', 10, 10],
          [SKINKS, 30, 22],
          [KROAK, 30, 22 + gap],
        ],
        'hero',
      );
      s.creepingDread = { player: 0, targets: [SKINKS], spent: [] };
      return creepingDreadSurcharge(x.scenario, s, x.unit(s, SKINKS));
    };
    expect(surcharge({ scenario, engine, arena, unit, summon } as typeof outcasts, 9)).toBe(0);
    expect(surcharge(outcasts, 9)).toBe(1);
    expect(surcharge(outcasts, 4)).toBe(0);
  });
});

describe('Manifestation passives', () => {
  it('Vengeful Terrors: -1 to hit for enemy units within 6" of the Skullroot', () => {
    const s = arena(
      [
        ['Dryads', 48, 28],
        [KROXIGOR, 30, 22],
      ],
      'combat',
    );
    const hit = (attacker: string, target: string) =>
      weaponMods(scenario, s, unit(s, attacker), unit(s, target), weapon(), 'fight').hit;
    const ours = hit('Dryads', KROXIGOR);
    const root = summon(s, '84dc-2eda-87f2-5b53', 30, 29);
    expect(hit(KROXIGOR, 'Dryads')).toBe(-1);
    expect(hit('Dryads', KROXIGOR)).toBe(ours);
    root.models[0]!.y = 40;
    expect(hit(KROXIGOR, 'Dryads')).toBe(0);
  });

  it('Feed on Eldritch Energy: -1 to magic rolls of enemy units in combat with the Gladewyrm', () => {
    const s = arena(
      [
        ['Branchwych', 26, 22],
        [KROAK, 30, 22],
      ],
      'hero',
    );
    const wyrm = summon(s, 'e02f-38d3-f495-6509', 30, 27);
    expect(unitGrants(scenario, s, unit(s, KROAK))).toMatchObject({
      castingRollBonus: -1,
      unbindBonus: -1,
      chantingBonus: -1,
      banishBonus: -1,
    });
    expect(unitGrants(scenario, s, unit(s, 'Branchwych')).castingRollBonus).toBeUndefined();
    wyrm.models[0]!.y = 38;
    expect(unitGrants(scenario, s, unit(s, KROAK)).castingRollBonus).toBeUndefined();
  });
});
