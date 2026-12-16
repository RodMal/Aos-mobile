/** Blades of Khorne manifestation lore (BK7b): Judgements of Khorne, chanted by Priests. */
import { describe, expect, it } from 'vitest';
import { LORES } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import {
  abilityWeapon,
  effectsOnUnit,
  getAbility,
  unitGrants,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { magicOptionsForUnit, manifestationUnitId } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import {
  aliveCount,
  enemiesInCombat,
  modelFootprint,
  profileOf,
  unitDistance,
  unitWhollyWithin,
} from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame, weapon } from '../../engine/test-helpers.js';
import type { GameEvent, UnitId } from '../../engine/types.js';
import { footprintGap } from '../../geom/index.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  BLEEDING_ICON_WARSCROLL,
  BLOOD_TITHE_COSTS,
  CLEAVE_WIDE_ID,
  GLORIOUS_COMBAT_ID,
  HATREDS_EDGE_ID,
  HEXGORGER_PARTS_ID,
  HEXGORGER_SKULLS_WARSCROLL,
  HEXGORGERS_ID,
  KHORNE_PACK_ID,
  REVEL_IN_BATTLE_ID,
  SIGIL_OF_DOOM_ID,
  SLAUGHTER_TRIUMPHANT_ID,
  SUMMON_BLEEDING_ICON_ID,
  SUMMON_HEXGORGER_SKULLS_ID,
  SUMMON_WRATH_AXE_ID,
  WRATH_AXE_WARSCROLL,
} from './bladesOfKhorne.js';

const SUMMONS = [SUMMON_BLEEDING_ICON_ID, SUMMON_HEXGORGER_SKULLS_ID, SUMMON_WRATH_AXE_ID];

/** A Priest and three units, with Judgements of Khorne (the test list need not be legal). */
const list = (judgements: boolean): ArmyList => ({
  id: 'bk7b-test',
  title: 'BK7b test',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: 'Proclamations of Murder',
  ...(judgements ? { manifestationLore: 'Judgements of Khorne' } : {}),
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Slaughterpriest', regiment: 0, general: true },
    { name: 'Blood Warriors', regiment: 0 },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Bloodreavers', regiment: 0 },
  ],
});

const PRIEST = '0:0';
const WARRIORS = '0:1';
const LETTERS = '0:2';
const DURTHU = '1:2';
const DRYCHA = '1:3';
const WARSONG = '1:5';
const DRYADS = '1:6';
const ICON = manifestationUnitId(0, BLEEDING_ICON_WARSCROLL);
const SKULLS = manifestationUnitId(0, HEXGORGER_SKULLS_WARSCROLL);
const AXE = manifestationUnitId(0, WRATH_AXE_WARSCROLL);

const scenario = createScenario([list(true), SYLVANETH_LORDS_OF_THE_CLAN]);
const plain = createScenario([list(false), SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);
const HERO = { kind: 'main' as const, player: 0 as const, phase: 'hero' as const };

/** Your hero phase with only `ids` on the battlefield: the Priest at (20, 22). */
function fresh(ids: UnitId[], seed = 1): GameState {
  const s = editable(startGame(engine, seed));
  keepOnly(s, ids);
  s.stack = [];
  s.active = 0;
  s.turnIndex = 0;
  s.phase = 'hero';
  for (const p of s.players) {
    p.rageDice = 0;
    if (p.ext?.[KHORNE_PACK_ID]) p.ext[KHORNE_PACK_ID] = { tithe: 0 };
  }
  s.effects = [];
  placeUnit(scenario, s, PRIEST, 20, 22);
  return s;
}

const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});

/** Chants the summon `id` (its effect), as if the Priest's chanting roll succeeded. */
function summon(s: GameState, id: string): Ctx {
  const ctx = ctxOf(s);
  getAbility(id)!.resolve!({ ctx, unit: s.units[PRIEST]!, roll: 4 });
  // The engine lets the player move the manifestation from where it was set up; keep it there.
  s.stack = s.stack.filter((f) => f.t !== 'place');
  return ctx;
}

/** Sets `b` up `gap` inches or a little less from `a`, along the x axis. */
function placeNear(s: GameState, a: UnitId, b: UnitId, gap: number, x = 20, y = 22): void {
  placeUnit(scenario, s, a, x, y);
  for (let dx = 30; dx > 0; dx -= 0.1) {
    placeUnit(scenario, s, b, x + dx, y);
    if (unitDistance(scenario, s.units[a]!, s.units[b]!) <= gap) return;
  }
}

describe('Judgements of Khorne (BK7b)', () => {
  it('registers each summon as a prayer with its BSData id, name and chanting value', () => {
    const lore = LORES.find((l) => l.name === 'Judgements of Khorne')!;
    for (const id of SUMMONS) {
      const data = lore.abilities.find((a) => a.id === id)!;
      const def = getAbility(id)!;
      expect(def.bsdata).toBe(true);
      expect(def.kind).toBe('prayer');
      expect(def.name).toBe(data.name);
      expect(String(def.chantingValue)).toBe(data.chantingValue);
    }
    for (const id of [HATREDS_EDGE_ID, HEXGORGERS_ID, HEXGORGER_PARTS_ID, SIGIL_OF_DOOM_ID]) {
      expect(getAbility(id)?.bsdata).toBe(true);
    }
    // The Hexgorger Skulls have 2 parts.
    expect(scenario.profiles[HEXGORGER_SKULLS_WARSCROLL]!.models).toHaveLength(2);
  });

  it('offers the summons to a Priest of an army with the lore, while none is on the battlefield (I468)', () => {
    const offered = (sc: typeof scenario, s: GameState) =>
      magicOptionsForUnit(sc, s, s.units[PRIEST]!).flatMap((o) =>
        o.t === 'ability' ? [o.abilityId] : [],
      );
    const s = fresh([PRIEST, WARRIORS, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 40);
    expect(offered(scenario, s)).toEqual(expect.arrayContaining(SUMMONS));
    const p = editable(startGame(createEngine(plain), 1));
    keepOnly(p, [PRIEST, WARRIORS, DRYADS]);
    p.stack = [];
    p.active = 0;
    p.phase = 'hero';
    expect(offered(plain, p).filter((id) => SUMMONS.includes(id))).toEqual([]);
    summon(s, SUMMON_BLEEDING_ICON_ID);
    expect(offered(scenario, s)).not.toContain(SUMMON_BLEEDING_ICON_ID);
    expect(offered(scenario, s)).toContain(SUMMON_WRATH_AXE_ID);
  });

  it('sets each manifestation up where its summon says', () => {
    const s = fresh([PRIEST, WARRIORS, DRYADS]);
    placeUnit(scenario, s, DRYADS, 44, 22);
    for (const id of SUMMONS) summon(s, id);
    const priest = s.units[PRIEST]!;
    const icon = s.units[ICON]!;
    const skulls = s.units[SKULLS]!;
    const axe = s.units[AXE]!;
    expect(unitWhollyWithin(scenario, priest, icon, 18)).toBe(true);
    expect(unitWhollyWithin(scenario, priest, skulls, 12)).toBe(true);
    expect(unitWhollyWithin(scenario, priest, axe, 12)).toBe(true);
    for (const m of [skulls, axe]) {
      expect(unitDistance(scenario, m, s.units[DRYADS]!)).toBeGreaterThan(9);
    }
    // The 2 parts of the Hexgorger Skulls within 8" of each other.
    expect(skulls.models).toHaveLength(2);
    const gap = footprintGap(
      modelFootprint(scenario, skulls, 0),
      modelFootprint(scenario, skulls, 1),
    );
    expect(gap).toBeLessThanOrEqual(8);
  });

  it('Hexgorgers: -1 to casting rolls of a Wizard for each part within 8" (I470)', () => {
    const s = fresh([PRIEST, WARRIORS, DRYCHA, WARSONG]);
    placeUnit(scenario, s, DRYCHA, 50, 40);
    placeUnit(scenario, s, WARSONG, 60, 10);
    summon(s, SUMMON_HEXGORGER_SKULLS_ID);
    const skulls = s.units[SKULLS]!;
    const bonus = (id: UnitId) => unitGrants(scenario, s, s.units[id]!).castingRollBonus;
    expect(bonus(DRYCHA)).toBeUndefined();
    // Both parts close to Drycha Hamadreth (a Wizard): -2; one part only: -1.
    skulls.models[0] = { ...skulls.models[0]!, x: 44, y: 40 };
    skulls.models[1] = { ...skulls.models[1]!, x: 44, y: 44 };
    expect(bonus(DRYCHA)).toBe(-2);
    skulls.models[1] = { ...skulls.models[1]!, x: 30, y: 44 };
    expect(bonus(DRYCHA)).toBe(-1);
    // Not a Priest that is not a Wizard, and not chanting rolls (no general casting bonus).
    skulls.models[0] = { ...skulls.models[0]!, x: 56, y: 10 };
    expect(bonus(WARSONG)).toBeUndefined();
    expect(unitGrants(scenario, s, s.units[DRYCHA]!).castingBonus).toBeUndefined();
  });

  it("Hatred's Edge: if the Wrath-axe charged, 2D6 against an enemy of 2+ models; 8+ slays one", () => {
    const base = fresh([PRIEST, WARRIORS, DRYADS, DURTHU]);
    placeUnit(scenario, base, DRYADS, 50, 40);
    placeUnit(scenario, base, DURTHU, 60, 10);
    summon(base, SUMMON_WRATH_AXE_ID);
    base.phase = 'combat';
    const axe = base.units[AXE]!;
    placeNear(base, AXE, DRYADS, 1, axe.models[0]!.x, axe.models[0]!.y);
    expect(enemiesInCombat(scenario, base, base.units[AXE]!).map((u) => u.id)).toEqual([DRYADS]);
    // Not unless it charged this turn.
    expect(EXT.startOfCombatOptions!(scenario, base, 0)).toEqual([]);
    base.units[AXE]!.charged = true;
    const options = EXT.startOfCombatOptions!(scenario, base, 0);
    expect(options).toMatchObject([{ abilityId: HATREDS_EDGE_ID, unit: AXE, targets: [DRYADS] }]);
    // The NPC uses it on the target worth the most points.
    const w = editable(base);
    w.stack = [{ t: 'reaction', player: 0, options, trigger: 'start:combat', window: true }];
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, w, 0)).toMatchObject({
      unit: AXE,
      abilityId: HATREDS_EDGE_ID,
      target: DRYADS,
    });
    let slain = false;
    let failed = false;
    for (let rng = 1; rng < 60 && !(slain && failed); rng++) {
      const s = editable(base);
      s.rng = rng;
      const ctx = ctxOf(s);
      const before = aliveCount(s.units[DRYADS]!);
      EXT.useAbility!(ctx, { t: 'ability', unit: AXE, abilityId: HATREDS_EDGE_ID, target: DRYADS });
      const roll = ctx.events.find((e) => e.t === 'roll' && e.label === "Hatred's Edge");
      const total = roll?.t === 'roll' ? roll.dice[0]! + roll.dice[1]! : 0;
      const lost = before - aliveCount(s.units[DRYADS]!);
      expect(lost).toBe(total >= 8 ? 1 : 0);
      if (lost) slain = true;
      else failed = true;
      // Once a phase.
      expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
    }
    expect(slain && failed).toBe(true);
    // A unit that started with 1 model cannot be picked.
    const t = editable(base);
    placeUnit(scenario, t, DRYADS, 60, 40);
    placeNear(t, AXE, DURTHU, 1, t.units[AXE]!.models[0]!.x, t.units[AXE]!.models[0]!.y);
    expect(EXT.startOfCombatOptions!(scenario, t, 0)).toEqual([]);
  });

  it('Sigil of Doom: lends a passive Blood Tithe ability not unlocked on a dice equal to or above its cost (I469)', () => {
    const base = fresh([PRIEST, WARRIORS, LETTERS, DRYADS]);
    placeUnit(scenario, base, DRYADS, 60, 40);
    placeUnit(scenario, base, WARRIORS, 8, 8);
    summon(base, SUMMON_BLEEDING_ICON_ID);
    const icon = base.units[ICON]!;
    placeUnit(scenario, base, LETTERS, icon.models[0]!.x + 5, icon.models[0]!.y);
    const options = EXT.unitOptions!(scenario, base, base.units[ICON]!, HERO);
    expect(options.map((o) => (o.t === 'ability' ? o.choice : ''))).toEqual([
      GLORIOUS_COMBAT_ID,
      REVEL_IN_BATTLE_ID,
      SLAUGHTER_TRIUMPHANT_ID,
      CLEAVE_WIDE_ID,
    ]);
    // Only Blades of Khorne units wholly within 8" of the Icon.
    expect(options[0]?.t === 'ability' ? options[0].targets : []).toEqual([LETTERS]);
    let lent: GameState | undefined;
    let missed = false;
    for (let rng = 1; rng < 60 && !(lent && missed); rng++) {
      const s = editable(base);
      s.rng = rng;
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: ICON,
        abilityId: SIGIL_OF_DOOM_ID,
        target: LETTERS,
        choice: CLEAVE_WIDE_ID,
      });
      const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Sigil of Doom');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const effects = effectsOnUnit(s, LETTERS).filter((e) => e.id === SIGIL_OF_DOOM_ID);
      expect(effects.length).toBe(die >= BLOOD_TITHE_COSTS[CLEAVE_WIDE_ID]! ? 1 : 0);
      if (effects.length) lent = s;
      else missed = true;
      // Once a turn for the Icon.
      expect(EXT.unitOptions!(scenario, s, s.units[ICON]!, HERO)).toEqual([]);
    }
    expect(missed).toBe(true);
    const s = lent!;
    // Cleave Wide: +1 to hit for the target's combat attacks, not another unit's.
    const sit = (attacker: UnitId) => ({
      attacker: s.units[attacker]!,
      target: s.units[DRYADS]!,
      weapon: weapon(),
      mode: 'fight' as const,
    });
    const cleave = (attacker: UnitId) =>
      attackModifiers(scenario, s, sit(attacker)).filter(
        (m) => m.source === 'Cleave Wide the Grin of Khorne',
      );
    expect(cleave(LETTERS)).toMatchObject([{ stat: 'hit', value: 1 }]);
    expect(cleave(WARRIORS)).toEqual([]);

    // The other three, lent directly.
    const lend = (tithe: string): GameState => {
      const t = editable(base);
      t.effects = [
        {
          id: SIGIL_OF_DOOM_ID,
          name: 'Sigil of Doom',
          sourceUnit: ICON,
          targetUnit: LETTERS,
          owner: 0,
          expires: 'startOfNextTurn',
          data: { tithe },
        },
      ];
      return t;
    };
    const g = lend(GLORIOUS_COMBAT_ID);
    const shot = (target: UnitId) =>
      attackModifiers(scenario, g, {
        attacker: g.units[DRYADS]!,
        target: g.units[target]!,
        weapon: weapon({ kind: 'ranged', range: 18 }),
        mode: 'shoot',
      }).filter((m) => m.source === 'Glorious Combat or Naught');
    expect(shot(LETTERS)).toMatchObject([{ stat: 'hit', value: -1 }]);
    expect(shot(WARRIORS)).toEqual([]);

    const r = lend(REVEL_IN_BATTLE_ID);
    r.units[DRYADS]!.charged = true;
    const against = (target: UnitId) =>
      weaponAgainst(scenario, r, {
        attacker: r.units[DRYADS]!,
        target: r.units[target]!,
        weapon: weapon({ abilities: [{ t: 'critMortal' }, { t: 'companion' }] }),
        mode: 'fight',
      }).abilities;
    expect(against(LETTERS)).toEqual([{ t: 'companion' }]);
    expect(against(WARRIORS)).toHaveLength(2);

    const t = lend(SLAUGHTER_TRIUMPHANT_ID);
    const letters = t.units[LETTERS]!;
    const blade = profileOf(scenario, letters).weapons[0]!;
    letters.charged = true;
    t.units[WARRIORS]!.charged = true;
    expect(abilityWeapon(scenario, t, letters, blade).attacks.plus).toBe(blade.attacks.plus + 1);
    const goreblade = profileOf(scenario, t.units[WARRIORS]!).weapons[0]!;
    expect(abilityWeapon(scenario, t, t.units[WARRIORS]!, goreblade).attacks.plus).toBe(
      goreblade.attacks.plus,
    );
  });

  it('the NPC chants a summon, then uses Sigil of Doom', () => {
    const s = fresh([PRIEST, WARRIORS, LETTERS, DRYADS]);
    placeUnit(scenario, s, DRYADS, 60, 40);
    placeUnit(scenario, s, WARRIORS, 8, 8);
    const first = BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0);
    expect(first).toEqual({ t: 'ability', unit: PRIEST, abilityId: SUMMON_WRATH_AXE_ID });
    summon(s, SUMMON_BLEEDING_ICON_ID);
    const icon = s.units[ICON]!;
    placeUnit(scenario, s, LETTERS, icon.models[0]!.x + 5, icon.models[0]!.y);
    // The Bloodletters are far from the enemy: Glorious Combat or Naught.
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: ICON,
      abilityId: SIGIL_OF_DOOM_ID,
      target: LETTERS,
      choice: GLORIOUS_COMBAT_ID,
    });
  });
});
