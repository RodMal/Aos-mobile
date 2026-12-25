import { describe, expect, it } from 'vitest';
import '../core/modifiers.js';
import { FACTIONS, findLore } from '../../data/catalog.js';
import { getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { unitDistance } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import { IM_OFF_ID, MAN_DA_TOWER_ID, SINISTER_STARE_ID, UP_WE_GO_ID } from './kruleboyz.js';
import { staredAt } from './kruleboyzCore.js';
import { krewKit } from './kruleboyz.fixtures.js';
import { SUMMON_FOOT_ID, SUMMON_MARSH_ID, SUMMON_ROARA_ID } from './kruleboyzLores.js';
import {
  BELLOWING_ID,
  FOOT_WARSCROLL,
  GRASPING_GUNGE_ID,
  MARSH_WARSCROLL,
  MULTIPLE_PARTS_ID,
  ROARA_WARSCROLL,
  TRICKSY_FOOTING_ID,
  WANDERING_DESTRUCTION_ID,
  WARCLAN_KRAGNOS,
} from './warclans.js';

/** What Kruleboyz share with the Ironjawz (`warclans.ts`) works for this army too. */
describe('Kruleboyz and the shared orruk rules (KB7)', () => {
  const kit = krewKit(
    [
      { name: 'Kragnos, the End of Empires', regiment: 0, general: true },
      { name: 'Swampcalla Shaman with Pot-grot', regiment: 0 },
      { name: 'Gutrippaz', regiment: 0 },
      { name: 'Breaka-boss on Mirebrute Troggoth', regiment: 0 },
    ],
    { factionTerrain: 'Skaregob Totem' },
  );
  const { scenario } = kit;
  const [KRAGNOS, SHAMAN, GUTRIPPAZ, BREAKA] = ['0:0', '0:1', '0:2', '0:3'] as const;
  const DURTHU = '1:2';
  const TOTEM = '0:terrain';

  it('every ability of Kragnos, the Totem and the manifestations is registered', () => {
    const f = FACTIONS.kruleboyz;
    const ids = f.warscrolls
      .filter((w) =>
        [
          'Kragnos, the End of Empires',
          'Skaregob Totem',
          'Gork-Roara',
          'Foot of Gork',
          'Morkspit Marsh',
        ].includes(w.name),
      )
      .flatMap((w) => w.abilities.map((a) => a.id));
    expect(ids.sort()).toEqual(
      [
        ...Object.values(WARCLAN_KRAGNOS),
        MAN_DA_TOWER_ID,
        UP_WE_GO_ID,
        IM_OFF_ID,
        SINISTER_STARE_ID,
        BELLOWING_ID,
        WANDERING_DESTRUCTION_ID,
        MULTIPLE_PARTS_ID,
        TRICKSY_FOOTING_ID,
        GRASPING_GUNGE_ID,
      ].sort(),
    );
    for (const id of ids) expect(getAbility(id), id).toBeDefined();
  });

  it('the summon spells are the army’s own, for its Wizards', () => {
    const s = kit.fresh([SHAMAN, KRAGNOS]);
    const lore = findLore('kruleboyz', 'Manifestations of Gorkamorka');
    expect(lore.abilities.map((a) => a.id).sort()).toEqual(
      [SUMMON_FOOT_ID, SUMMON_MARSH_ID, SUMMON_ROARA_ID].sort(),
    );
    for (const [id, warscroll] of [
      [SUMMON_FOOT_ID, FOOT_WARSCROLL],
      [SUMMON_ROARA_ID, ROARA_WARSCROLL],
      [SUMMON_MARSH_ID, MARSH_WARSCROLL],
    ] as const) {
      const def = getAbility(id)!;
      expect(def.summonWarscrollId).toBe(warscroll);
      expect(FACTIONS.kruleboyz.warscrolls.some((w) => w.id === warscroll)).toBe(true);
      expect(def.canUse!(scenario, s, s.units[SHAMAN]!)).toBe(true);
      expect(def.canUse!(scenario, s, s.units[KRAGNOS]!)).toBe(false);
    }
  });

  it('The End of Empires and Rampaging Destruction: Kragnos uses them for this army', () => {
    const s = kit.fresh([KRAGNOS, BREAKA, DURTHU], 'charge');
    expect(kit.offered(s, KRAGNOS)).toContain(WARCLAN_KRAGNOS.empires);
    kit.near(s, KRAGNOS, DURTHU, 0.4);
    expect(kit.offered(s, KRAGNOS)).not.toContain(WARCLAN_KRAGNOS.rampaging);
    s.units[KRAGNOS]!.charged = true;
    kit.use(s, KRAGNOS, WARCLAN_KRAGNOS.rampaging);
    const ctx = kit.ctx(s, [6, 5]);
    kit.answer(ctx, DURTHU);
    expect(kit.hurt(s, DURTHU)).toBeGreaterThan(0);
  });

  it('Up We Go! and I’m Off!: the Shouty Boss of the Skaregob Totem', () => {
    const s = kit.fresh([SHAMAN, GUTRIPPAZ, TOTEM, DURTHU]);
    placeUnit(scenario, s, DURTHU, 37, 22);
    placeUnit(scenario, s, TOTEM, 20, 22);
    placeUnit(scenario, s, GUTRIPPAZ, 20, 37);
    const t = s.units[TOTEM]!;
    for (let y = 22; y < 40 && unitDistance(scenario, t, s.units[SHAMAN]!) < 1; y += 0.5)
      placeUnit(scenario, s, SHAMAN, 20, y);
    expect(kit.targetsOf(s, TOTEM, UP_WE_GO_ID)).toEqual([SHAMAN]);
    const stared = () => staredAt(scenario, s, 0, s.units[DURTHU]!);
    expect(stared()).toBe(false);
    kit.use(s, TOTEM, UP_WE_GO_ID, SHAMAN);
    expect(s.units[SHAMAN]!.aboard?.on).toBe(TOTEM);
    expect(unitGrants(scenario, s, s.units[SHAMAN]!).cannotMove).toBe(true);
    // Sinister Stare now reaches 18".
    expect(stared()).toBe(true);
    s.phase = 'movement';
    expect(kit.offered(s, TOTEM)).not.toContain(IM_OFF_ID);
    s.round += 1;
    kit.use(s, TOTEM, IM_OFF_ID);
    expect(s.units[SHAMAN]!.aboard).toBeUndefined();
    expect(s.stack[s.stack.length - 1]).toMatchObject({
      t: 'place',
      unit: SHAMAN,
      relocate: { kind: 'maw', target: TOTEM, reach: 6 },
    });
  });
});
