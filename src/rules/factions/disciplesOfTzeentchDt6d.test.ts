import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import {
  abilityAttackModifiers,
  abilityWeapon,
  chargeExclusions,
  controlScoreCap,
  effectsOnUnit,
  getAbility,
  hasEffectiveKeyword,
  registerAbility,
  rollReactionOptions,
  unitGrants,
  wardRolled,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { manifestationUnitId, remainingPowerLevel } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { canRedeploy, commandBlocker } from '../../engine/eligibility.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { aliveCount, formPlacement, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type {
  Frame,
  GameEvent,
  PackChoiceFrame,
  Placement,
  StepResult,
  UnitId,
} from '../../engine/types.js';
import type { AttackSituation } from '../core/modifiers.js';
import {
  ALL_BELONGS_DISC_ID,
  ALL_BELONGS_ID,
  ARCANE_IMPRISONMENT_ID,
  ARCANE_TOME_ID,
  BEACON_OF_SORCERY_ID,
  BEAST_ID,
  CAPRICIOUS_WYRDFLAME_ID,
  DISCIPLES_OF_TZEENTCH_EXTENSION as EXT,
  DRAWN_TO_MAGIC_ID,
  DUPLICATE,
  FATEFUL_REVERSE_ID,
  HEART_OF_THE_INFERNO_ID,
  KAIROS_BATTLE_DAMAGED_ID,
  KEEPER_OF_THE_PANDAEMONIUM_ID,
  LEADEN_LIMBS_ID,
  LINGERING_BURNS_ID,
  LOCUS_OF_COMMAND_ID,
  MASTERY_OF_MAGIC_ID,
  POWER_LEECH_ID,
  PUCKISH_MISDIRECTION_ID,
  RELOCATE,
  SCROLLS_OF_SORCERY_ID,
  SILVER_TOWERS_DISC_ID,
  SILVER_TOWERS_ID,
  SORCEROUS_DUPLICATION_ID,
  TREACHEROUS_BOND_ID,
  TZEENTCH_PACK_ID,
  UNNATURAL_HEAT_ID,
  WEAPON_CURSE_ID,
  WHISPERS_OF_TREACHERY_ID,
  shardsOf,
  type TzeentchState,
} from './disciplesOfTzeentch.js';
import { moveOf } from './seraphon.js';

/** Every DT6d and DT6e unit on one list (the test list need not be legal; the sims' lists are). */
const LIST: ArmyList = {
  id: 'dt6d-test',
  title: 'DT6d test',
  faction: 'disciples-of-tzeentch',
  formation: 'Malevolent Schemers',
  manifestationLore: 'Manifestations of Tzeentch',
  tacticCards: ['Burning for Vengeance', 'Flanking Firestorm'],
  units: [
    { name: 'Kairos Fateweaver', regiment: 0, general: true },
    { name: 'Gaunt Summoner', regiment: 0 },
    { name: 'Gaunt Summoner on Disc of Tzeentch', regiment: 1 },
    { name: 'Changecaster, Herald of Tzeentch', regiment: 1 },
    { name: 'Fluxmaster, Herald of Tzeentch on Disc', regiment: 2 },
    { name: 'The Changeling', regiment: 2 },
    { name: 'The Blue Scribes', regiment: 3 },
    { name: 'Flamers of Tzeentch', regiment: 0 },
    { name: 'Exalted Flamer of Tzeentch', regiment: 1 },
    { name: 'Screamers of Tzeentch', regiment: 2 },
    { name: "Ephilim's Pandaemonium", regiment: 3 },
  ],
  factionTerrain: 'Argent Shard',
};

const KAIROS = '0:0';
const SUMMONER = '0:1';
const SUMMONER_DISC = '0:2';
const CHANGECASTER = '0:3';
const FLUXMASTER = '0:4';
const CHANGELING = '0:5';
const SCRIBES = '0:6';
const FLAMERS = '0:7';
const EXALTED = '0:8';
const SCREAMERS = '0:9';
const EPHILIM = '0:10';
const SHARD = '0:terrain';
// Sylvaneth.
const DURTHU = '1:2';
const WARSONG = '1:5';
const DRYADS = '1:6';
const SYL_TERRAIN = '1:terrain';

const scenario = createScenario([LIST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

/** A stand-in Spell for the Lore of Fate (its spells are DT7): 18" at an enemy unit. */
const TEST_BOLT_ID = 'dt6d-test-bolt';
registerAbility({
  id: TEST_BOLT_ID,
  name: 'Test Bolt',
  kind: 'spell',
  castingValue: 8,
  target: { side: 'enemy', range: 18 },
  resolve: () => {},
});
const spellScenario = createScenario([LIST, SYLVANETH_LORDS_OF_THE_CLAN]);
spellScenario.armies[0].spellLore = {
  id: 'dt6d-test-lore',
  name: 'Test Lore',
  kind: 'spell',
  abilities: [
    {
      id: TEST_BOLT_ID,
      name: 'Test Bolt',
      kind: 'spell',
      effect: '',
      effectPlain: '',
      keywords: [],
    },
  ],
};
const spellEngine = createEngine(spellScenario);

/** Player 0's `phase` in round 2 with only `ids` (and both armies' terrain) left. */
function fresh(ids: UnitId[], phase: GameState['phase'] = 'hero', fate = 0): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, [...ids, SHARD, SYL_TERRAIN]);
  s.stack = [];
  s.active = 0;
  s.turnIndex = 0;
  s.round = 2;
  s.phase = phase;
  for (const p of s.players) {
    p.cp = 4;
    p.rageDice = 0;
    p.usedOncePerTurn = [];
    p.usedOncePerBattle = [];
    p.spellsAttempted = [];
    p.vp = 0;
  }
  s.players[0].ext![TZEENTCH_PACK_ID] = { fate, deployAsked: true };
  for (const u of Object.values(s.units)) {
    if (u.status === 'reserve' && ids.includes(u.id)) {
      u.status = 'battlefield';
      u.inAmbush = false;
    }
    u.moved = null;
    u.charged = false;
    u.chargeDeclared = false;
    u.shot = false;
    u.fought = false;
    u.abilitiesUsed = [];
    u.castsUsed = 0;
    u.setUpThisTurn = false;
    u.commandUsed = null;
  }
  s.effects = [];
  for (const o of s.objectives) o.controller = null;
  // Keep the units away from each other (and the Sylvaneth terrain) until a test places them.
  ids.forEach((id, i) => placeUnit(scenario, s, id, 8 + 9 * (i % 6), 8 + 14 * Math.floor(i / 6)));
  return s;
}

const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});

const top = (s: GameState): Frame | undefined => s.stack[s.stack.length - 1];

const st = (s: GameState): TzeentchState =>
  (s.players[0].ext?.[TZEENTCH_PACK_ID] ?? {}) as TzeentchState;

const optionOf = (s: GameState, unit: UnitId, id: string) =>
  engine.unitOptions(s, unit).find((o) => o.t === 'ability' && o.abilityId === id);

const targetsOf = (s: GameState, unit: UnitId, id: string): UnitId[] => {
  const o = optionOf(s, unit, id);
  return o?.t === 'ability' ? o.targets : [];
};

/** Sets `b` up `gap` inches (or a little more) from `a`, along the y axis. */
function placeGap(s: GameState, a: UnitId, b: UnitId, gap: number, x = 30, y = 20): void {
  placeUnit(scenario, s, a, x, y);
  for (let d = 0; d < 40; d += 0.25) {
    placeUnit(scenario, s, b, x, y + d);
    if (unitDistance(scenario, s.units[a]!, s.units[b]!) >= gap) return;
  }
}

/** The `place` decision's first legal placement around points near (x, y), else throws. */
function placeSomewhere(s: GameState, around: { x: number; y: number }, radius = 14): StepResult {
  const frame = top(s);
  if (frame?.t !== 'place') throw new Error('no place frame');
  const unit = s.units[frame.unit]!;
  for (let r = 0; r <= radius; r += 0.5) {
    for (let a = 0; a < 360; a += 30) {
      const x = around.x + r * Math.cos((a * Math.PI) / 180);
      const y = around.y + r * Math.sin((a * Math.PI) / 180);
      const placement: Placement = formPlacement(scenario, unit, { x, y }, 0);
      try {
        return engine.apply(s, { t: 'place', placement });
      } catch {
        // not legal here: try the next point
      }
      if (r === 0) break;
    }
  }
  throw new Error('no legal placement found');
}

const sit = (
  s: GameState,
  attacker: UnitId,
  target: UnitId,
  mode: 'fight' | 'shoot' = 'fight',
): AttackSituation => ({
  attacker: s.units[attacker]!,
  target: s.units[target]!,
  weapon: profileOf(scenario, s.units[attacker]!).weapons.find(
    (w) => w.kind === (mode === 'fight' ? 'melee' : 'ranged'),
  )!,
  mode,
});

const shotEvent = (attacker: UnitId, target: UnitId, damage: number): GameEvent => ({
  t: 'attacks',
  attacker,
  target,
  weapon: 'test',
  mode: 'shoot',
  attacks: 2,
  hits: 2,
  crits: 0,
  wounds: 2,
  unsaved: damage,
  mortal: 0,
  damage,
  warded: 0,
  dice: { hit: [4, 4], wound: [4, 4], save: [], ward: [] },
});

/** Resolves spell `id` for `caster` on `target` as if it had been cast, with `events` so far. */
function resolveSpell(
  s: GameState,
  id: string,
  caster: UnitId,
  target: UnitId,
  events: GameEvent[] = [],
): Ctx {
  const ctx = ctxOf(s, events);
  getAbility(id)!.resolve!({ ctx, unit: s.units[caster]!, target: s.units[target]! });
  return ctx;
}

/** Applies `action` for each RNG state until `accept` holds for the result. */
function applyUntil(
  s: GameState,
  action: Parameters<typeof engine.apply>[1],
  accept: (r: StepResult) => boolean,
  eng = engine,
): StepResult {
  for (let rng = 1; rng < 600; rng++) {
    const r = eng.apply({ ...s, rng }, action);
    if (accept(r)) return r;
  }
  throw new Error('no RNG state gave the wanted outcome');
}

const castOf = (r: StepResult) => {
  const e = r.events.find((x) => x.t === 'cast');
  return e?.t === 'cast' ? e : undefined;
};

describe('Disciples of Tzeentch Daemon warscrolls (DT6d, DT6e)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['disciples-of-tzeentch']!;
    const names = new Map<string, string>();
    for (const w of faction.warscrolls) for (const a of w.abilities) names.set(a.id, a.name);
    const ids = [
      KAIROS_BATTLE_DAMAGED_ID,
      MASTERY_OF_MAGIC_ID,
      FATEFUL_REVERSE_ID,
      BEACON_OF_SORCERY_ID,
      LEADEN_LIMBS_ID,
      SILVER_TOWERS_ID,
      SILVER_TOWERS_DISC_ID,
      ALL_BELONGS_ID,
      ALL_BELONGS_DISC_ID,
      ARCANE_IMPRISONMENT_ID,
      LOCUS_OF_COMMAND_ID,
      WEAPON_CURSE_ID,
      ARCANE_TOME_ID,
      PUCKISH_MISDIRECTION_ID,
      WHISPERS_OF_TREACHERY_ID,
      TREACHEROUS_BOND_ID,
      SCROLLS_OF_SORCERY_ID,
      CAPRICIOUS_WYRDFLAME_ID,
      LINGERING_BURNS_ID,
      UNNATURAL_HEAT_ID,
      HEART_OF_THE_INFERNO_ID,
      DRAWN_TO_MAGIC_ID,
      POWER_LEECH_ID,
      KEEPER_OF_THE_PANDAEMONIUM_ID,
    ];
    expect(new Set(ids).size).toBe(24);
    for (const id of ids) {
      expect(names.has(id)).toBe(true);
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it('Battle Damaged (Kairos Fateweaver): -1 to its power level at 10 or more damage points', () => {
    const s = fresh([KAIROS]);
    const kairos = s.units[KAIROS]!;
    kairos.damage = 9;
    expect(remainingPowerLevel(scenario, kairos)).toBe(3);
    kairos.damage = 10;
    expect(remainingPowerLevel(scenario, kairos)).toBe(2);
  });

  it('Mastery of Magic: the lowest casting dice is changed to match the highest (I549)', () => {
    const s = fresh([KAIROS, DURTHU]);
    placeUnit(scenario, s, KAIROS, 30, 14);
    placeUnit(scenario, s, DURTHU, 30, 26);
    expect(unitGrants(scenario, s, s.units[KAIROS]!).castMatchHighest).toBe('Mastery of Magic');
    // Master of Destiny is offered for the roll first (DT6g), and passed.
    const asked = engine.apply(s, {
      t: 'ability',
      unit: KAIROS,
      abilityId: FATEFUL_REVERSE_ID,
      target: DURTHU,
    }).state;
    const r = applyUntil(asked, { t: 'pass' }, (x) =>
      x.events.some((e) => e.t === 'note' && e.text.includes('(Mastery of Magic)')),
    );
    const cast = castOf(r)!;
    expect(cast.dice[0]).toBe(cast.dice[1]);
    // The other Wizards' dice are left as they are.
    expect(unitGrants(scenario, s, s.units[DURTHU]!).castMatchHighest).toBeUndefined();
  });

  it('Fateful Reverse: Strike-first against a target that charged, and no Charge (+1 Damage) for it (I550)', () => {
    const s = fresh([KAIROS, FLAMERS, DURTHU], 'combat');
    placeUnit(scenario, s, KAIROS, 10, 6);
    placeGap(s, FLAMERS, DURTHU, 0.5, 30, 30);
    expect(getAbility(FATEFUL_REVERSE_ID)).toMatchObject({ kind: 'spell', castingValue: 8 });
    resolveSpell(s, FATEFUL_REVERSE_ID, KAIROS, DURTHU);
    expect(effectsOnUnit(s, DURTHU)).toContainEqual(
      expect.objectContaining({ id: FATEFUL_REVERSE_ID, expires: 'startOfNextTurn', owner: 0 }),
    );
    const strikeFirst = (id: UnitId) =>
      unitGrants(scenario, s, s.units[id]!).keywords.includes('STRIKE-FIRST');
    expect(strikeFirst(FLAMERS)).toBe(false);
    s.units[DURTHU]!.charged = true;
    expect(strikeFirst(FLAMERS)).toBe(true);
    // Not a unit out of combat with the target, nor the target itself.
    expect(strikeFirst(KAIROS)).toBe(false);
    expect(strikeFirst(DURTHU)).toBe(false);
    // The target's weapons lose Charge (+1 Damage); other units' weapons keep it.
    const melee = profileOf(scenario, s.units[DURTHU]!).weapons.find((w) => w.kind === 'melee')!;
    const charging = {
      ...melee,
      abilities: [...melee.abilities, { t: 'chargeDamage' as const, value: 1 }],
      abilityText: [...melee.abilityText, 'Charge (+1 Damage)'],
    };
    const def = getAbility(FATEFUL_REVERSE_ID)!;
    const eff = effectsOnUnit(s, DURTHU)[0]!;
    const now = def.effectWeaponFor!(eff, s.units[DURTHU]!, charging, scenario, s);
    expect(now.abilities.some((a) => a.t === 'chargeDamage')).toBe(false);
    expect(now.abilityText).not.toContain('Charge (+1 Damage)');
    const other = def.effectWeaponFor!(
      eff,
      s.units[DRYADS] ?? s.units[FLAMERS]!,
      charging,
      scenario,
      s,
    );
    expect(other.abilities.some((a) => a.t === 'chargeDamage')).toBe(true);
  });

  it('Beacon of Sorcery: +1 to cast and unbind for Wizards wholly within 12", and a free Magical Intervention after an unbind (I551)', () => {
    const s = fresh([KAIROS, CHANGECASTER, FLAMERS, FLUXMASTER, WARSONG]);
    placeUnit(scenario, s, KAIROS, 30, 20);
    placeUnit(scenario, s, CHANGECASTER, 30, 26);
    placeUnit(scenario, s, FLAMERS, 24, 20);
    placeUnit(scenario, s, FLUXMASTER, 30, 48);
    placeUnit(scenario, s, WARSONG, 56, 44);
    const g = (id: UnitId) => unitGrants(scenario, s, s.units[id]!);
    for (const id of [KAIROS, CHANGECASTER]) {
      expect(g(id).castingRollBonus).toBe(1);
      expect(g(id).unbindBonus).toBe(1);
    }
    // Not a unit that is not a Wizard, nor a Wizard out of range, nor the enemy.
    expect(g(FLAMERS).castingRollBonus ?? 0).toBe(0);
    expect(g(FLUXMASTER).castingRollBonus ?? 0).toBe(0);
    expect(g(WARSONG).unbindBonus ?? 0).toBe(0);
    // The Changecaster unbinds a spell: 'Magical Intervention' costs it nothing this phase.
    s.active = 1;
    s.turnIndex = 1;
    s.players[0].cp = 0;
    expect(commandBlocker(scenario, s, 0, 'magicalIntervention', s.units[CHANGECASTER]!)).not.toBe(
      null,
    );
    const unbind = (unit: UnitId): GameEvent => ({
      t: 'unbind',
      unit,
      caster: WARSONG,
      ability: 'A spell',
      dice: [5, 5],
      total: 11,
      castTotal: 8,
      unbound: true,
    });
    EXT.afterAction!(ctxOf(s, [unbind(CHANGECASTER), unbind(FLUXMASTER)]), 0);
    expect(g(CHANGECASTER).freeCommands).toEqual(['magicalIntervention']);
    expect(commandBlocker(scenario, s, 0, 'magicalIntervention', s.units[CHANGECASTER]!)).toBe(
      null,
    );
    expect(effectsOnUnit(s, CHANGECASTER)).toContainEqual(
      expect.objectContaining({ expires: 'phase' }),
    );
    // Not the Fluxmaster, out of range; nor another command.
    expect(g(FLUXMASTER).freeCommands).toBeUndefined();
    expect(commandBlocker(scenario, s, 0, 'rally', s.units[CHANGECASTER]!)).not.toBe(null);
  });

  it("Leaden Limbs: the target's Move is halved and it cannot fly until your next turn (I552)", () => {
    const s = fresh([SUMMONER, DURTHU]);
    expect(getAbility(LEADEN_LIMBS_ID)).toMatchObject({ kind: 'spell', castingValue: 7 });
    const before = moveOf(scenario, s, s.units[DURTHU]!);
    resolveSpell(s, LEADEN_LIMBS_ID, SUMMONER, DURTHU);
    expect(effectsOnUnit(s, DURTHU)).toContainEqual(
      expect.objectContaining({ id: LEADEN_LIMBS_ID, expires: 'startOfNextTurn' }),
    );
    expect(moveOf(scenario, s, s.units[DURTHU]!)).toBe(before / 2);
    expect(getAbility(LEADEN_LIMBS_ID)!.effectRemovesKeywords).toEqual(['FLY']);
    // On a unit that flies, Fly no longer applies.
    const flyer = fresh([SUMMONER, KAIROS]);
    expect(hasEffectiveKeyword(scenario, flyer, flyer.units[KAIROS]!, 'FLY')).toBe(true);
    flyer.effects!.push({
      id: LEADEN_LIMBS_ID,
      name: 'Leaden Limbs',
      sourceUnit: SUMMONER,
      targetUnit: KAIROS,
      owner: 1,
      expires: 'startOfNextTurn',
    });
    expect(hasEffectiveKeyword(scenario, flyer, flyer.units[KAIROS]!, 'FLY')).toBe(false);
  });

  it('Masters of the Silver Towers: each Argent Shard can use Sorcerous Duplication in the same phase', () => {
    const offered = (state: GameState, shard: string): (string | undefined)[] =>
      engine
        .unitOptions(state, shard)
        .filter((o) => o.t === 'ability' && o.abilityId === SORCEROUS_DUPLICATION_ID)
        .map((o) => (o.t === 'ability' ? o.choice : undefined));
    const place = (state: GameState, avoid: number): GameState => {
      const frame = top(state);
      if (frame?.t !== 'place') throw new Error('no place frame');
      const unit = state.units[frame.unit]!;
      for (let x = 4; x < 56; x += 1) {
        for (let y = 4; y < 40; y += 1) {
          const m = unit.models[0]!;
          if (Math.hypot(m.x - x, m.y - y) < avoid) continue;
          try {
            const placement = formPlacement(scenario, unit, { x, y }, 0);
            return engine.apply(state, { t: 'place', placement }).state;
          } catch {
            // not a legal spot
          }
        }
      }
      throw new Error('no legal spot');
    };
    const use = (state: GameState, unit: string, choice: string): GameState =>
      engine.apply(state, {
        t: 'ability',
        unit,
        abilityId: SORCEROUS_DUPLICATION_ID,
        choice,
      }).state;
    for (const summoner of [SUMMONER, SUMMONER_DISC, null]) {
      const s = fresh([...(summoner ? [summoner] : [KAIROS]), DRYADS], 'movement');
      placeUnit(scenario, s, DRYADS, 55, 40);
      // The first Shard sets up a second one, which can then be set up again itself.
      const copied = place(use(s, SHARD, DUPLICATE), 0);
      const copy = shardsOf(copied, 0).find((u) => u.id !== SHARD)!.id;
      expect(offered(copied, SHARD)).toEqual([]);
      expect(offered(copied, copy)).toEqual(summoner ? [RELOCATE] : []);
      // The same in the opponent's movement phase, asked again until no Shard has a use left.
      const enemyTurn = editable(copied);
      enemyTurn.active = 1;
      enemyTurn.turnIndex = 1;
      expect(EXT.endOfMovementOptions!(scenario, enemyTurn, 0).map((o) => o.unit)).toEqual(
        summoner ? [copy] : [],
      );
      if (!summoner) continue;
      const moved = place(use(copied, copy, RELOCATE), 3);
      expect(offered(moved, SHARD)).toEqual([]);
      expect(offered(moved, copy)).toEqual([]);
      // The Summoner must be on the battlefield.
      const gone = editable(copied);
      gone.units[summoner]!.status = 'destroyed';
      expect(offered(gone, copy)).toEqual([]);
      // The old text, on charges near a Shard set up this turn, is gone.
      moved.units[SHARD]!.setUpThisTurn = true;
      expect(chargeExclusions(scenario, moved, moved.units[DRYADS]!)).toEqual([]);
    }
  });

  it('All Belongs to Tzeentch: once per battle, an objective you controlled earlier is yours again (I553)', () => {
    const asked = (state: GameState): boolean =>
      state.stack.some((f) => f.t === 'packChoice' && f.key === 'all-belongs-to-tzeentch');
    const s = fresh([SUMMONER, DRYADS]);
    const [a, b] = s.objectives;
    a!.controller = 0;
    EXT.afterAction!(ctxOf(s), 0);
    expect(st(s).held).toEqual([a!.id]);
    a!.controller = 1;
    const ctx = ctxOf(s);
    EXT.startOfTurn!(ctx, 0);
    const frame = top(s) as PackChoiceFrame;
    expect(frame).toMatchObject({ t: 'packChoice', key: 'all-belongs-to-tzeentch' });
    expect(frame.options.map((o) => o.id)).toEqual([a!.id]);
    expect(frame.defaults).toEqual([a!.id]);
    s.stack.pop();
    // An objective never held is not offered.
    EXT.onChoice!(ctx, frame, [b!.id]);
    expect(b!.controller).toBe(null);
    EXT.onChoice!(ctx, frame, [a!.id]);
    expect(a!.controller).toBe(0);
    expect(ctx.events).toContainEqual({ t: 'objective', objective: a!.id, controller: 0 });
    // Once per battle for the army, either Summoner.
    a!.controller = 1;
    s.stack = [];
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(asked(s)).toBe(false);
    // Not asked without a Summoner on the battlefield.
    const none = fresh([FLAMERS, DRYADS]);
    st(none).held = [a!.id];
    none.objectives[0]!.controller = 1;
    EXT.startOfTurn!(ctxOf(none), 0);
    expect(asked(none)).toBe(false);
  });

  it("Arcane Imprisonment: an unmodified casting roll over the Hero's Health destroys it for good (I554)", () => {
    const s = fresh([SUMMONER_DISC, WARSONG]);
    expect(getAbility(ARCANE_IMPRISONMENT_ID)).toMatchObject({ kind: 'spell', castingValue: 7 });
    expect(getAbility(ARCANE_IMPRISONMENT_ID)!.target).toMatchObject({
      side: 'enemy',
      range: 3,
      keywords: ['HERO'],
    });
    const health = profileOf(scenario, s.units[WARSONG]!).health;
    expect(health).toBeLessThan(12);
    const cast = (total: number): GameEvent => ({
      t: 'cast',
      unit: SUMMONER_DISC,
      ability: 'Arcane Imprisonment',
      dice: [Math.min(6, total - 1), total - Math.min(6, total - 1)],
      total: total + 3,
      targetValue: 7,
      success: true,
      miscast: false,
    });
    // The unmodified roll, not the modified one, is compared.
    resolveSpell(s, ARCANE_IMPRISONMENT_ID, SUMMONER_DISC, WARSONG, [cast(health)]);
    expect(s.units[WARSONG]!.status).toBe('battlefield');
    resolveSpell(s, ARCANE_IMPRISONMENT_ID, SUMMONER_DISC, WARSONG, [cast(health + 1)]);
    expect(s.units[WARSONG]!.status).toBe('destroyed');
    expect(s.units[WARSONG]!.replaced).toBe(true);
    // A spell resolved after the unbind was passed: the roll kept from the cast.
    const later = fresh([SUMMONER_DISC, WARSONG]);
    EXT.afterAction!(ctxOf(later, [cast(health + 1)]), 0);
    expect(st(later).imprisonment).toEqual({ [SUMMONER_DISC]: health + 1 });
    resolveSpell(later, ARCANE_IMPRISONMENT_ID, SUMMONER_DISC, WARSONG);
    expect(later.units[WARSONG]!.status).toBe('destroyed');
  });

  it('Locus of Command: 3 more rally rolls for friendly Daemon units wholly within 12"', () => {
    const s = fresh([CHANGECASTER, FLAMERS, SCREAMERS, DRYADS]);
    placeUnit(scenario, s, CHANGECASTER, 30, 20);
    placeUnit(scenario, s, FLAMERS, 30, 26);
    placeUnit(scenario, s, SCREAMERS, 30, 50);
    placeUnit(scenario, s, DRYADS, 36, 14);
    const rolls = (id: UnitId) => unitGrants(scenario, s, s.units[id]!).extraRallyRolls ?? 0;
    expect(rolls(FLAMERS)).toBe(3);
    expect(rolls(CHANGECASTER)).toBe(3);
    expect(rolls(SCREAMERS)).toBe(0);
    expect(rolls(DRYADS)).toBe(0);
  });

  it('Weapon Curse: on a 3+ (+1 if set up this turn), attacks that target the unit lose their weapon abilities but Companion', () => {
    const s = fresh([CHANGECASTER, FLAMERS, SCREAMERS, DRYADS]);
    placeUnit(scenario, s, CHANGECASTER, 30, 20);
    placeUnit(scenario, s, FLAMERS, 30, 26);
    placeUnit(scenario, s, SCREAMERS, 30, 50);
    placeUnit(scenario, s, DRYADS, 46, 44);
    expect(targetsOf(s, CHANGECASTER, WEAPON_CURSE_ID)).toEqual(
      expect.arrayContaining([CHANGECASTER, FLAMERS]),
    );
    expect(targetsOf(s, CHANGECASTER, WEAPON_CURSE_ID)).not.toContain(SCREAMERS);
    const seen = new Set<boolean>();
    for (const setUp of [false, true]) {
      const t = editable(s);
      t.units[FLAMERS]!.setUpThisTurn = setUp;
      for (let rng = 1; rng < 100; rng++) {
        const r = engine.apply(
          { ...t, rng },
          { t: 'ability', unit: CHANGECASTER, abilityId: WEAPON_CURSE_ID, target: FLAMERS },
        );
        const roll = r.events.find((e) => e.t === 'roll');
        const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
        const ok = die + (setUp ? 1 : 0) >= 3;
        expect(effectsOnUnit(r.state, FLAMERS).some((e) => e.id === WEAPON_CURSE_ID)).toBe(ok);
        expect(r.state.players[0].usedOncePerTurn).toContain(WEAPON_CURSE_ID);
        expect(optionOf(r.state, CHANGECASTER, WEAPON_CURSE_ID)).toBeUndefined();
        if (die === 2) seen.add(setUp);
        if (ok && die === 2) {
          // An attack on the cursed unit: Crit and Rend abilities gone, Companion kept.
          const weapon = {
            ...sit(r.state, DRYADS, FLAMERS).weapon,
            abilities: [{ t: 'critMortal' as const }, { t: 'companion' as const }],
            abilityText: ['Crit (Mortal)', 'Companion'],
          };
          const used = weaponAgainst(scenario, r.state, {
            ...sit(r.state, DRYADS, FLAMERS),
            weapon,
          });
          expect(used.abilities).toEqual([{ t: 'companion' }]);
          expect(used.abilityText).toEqual(['Companion']);
          const other = weaponAgainst(scenario, r.state, {
            ...sit(r.state, DRYADS, CHANGECASTER),
            weapon,
          });
          expect(other.abilities).toHaveLength(2);
        }
      }
    }
    expect(seen).toEqual(new Set([false, true]));
    // Your hero phase only.
    const theirs = editable(s);
    theirs.active = 1;
    expect(optionOf(theirs, CHANGECASTER, WEAPON_CURSE_ID)).toBeUndefined();
  });

  it('Arcane Tome: once per turn, the lowest casting dice is re-rolled when the roll would fail (I555)', () => {
    const s = fresh([FLUXMASTER, KAIROS]);
    const flux = s.units[FLUXMASTER]!;
    expect(rollReactionOptions(scenario, s, flux, 'cast').map((o) => o.abilityId)).toContain(
      ARCANE_TOME_ID,
    );
    // The caster's own: not offered for another Wizard.
    expect(
      rollReactionOptions(scenario, s, s.units[KAIROS]!, 'cast').map((o) => o.abilityId),
    ).not.toContain(ARCANE_TOME_ID);
    // Through the engine, with a stand-in spell: taken with the declaration, once per turn.
    const t = fresh([FLUXMASTER, DURTHU]);
    placeUnit(spellScenario, t, FLUXMASTER, 30, 14);
    placeUnit(spellScenario, t, DURTHU, 30, 26);
    const declared = spellEngine.apply(t, {
      t: 'ability',
      unit: FLUXMASTER,
      abilityId: TEST_BOLT_ID,
      target: DURTHU,
    }).state;
    const reaction = top(declared);
    expect(reaction).toMatchObject({ t: 'reaction', player: 0 });
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 200 && seen.size < 2; rng++) {
      const r = spellEngine.apply(
        { ...declared, rng },
        { t: 'ability', unit: FLUXMASTER, abilityId: ARCANE_TOME_ID },
      );
      expect(r.state.players[0].usedOncePerTurn).toContain(ARCANE_TOME_ID);
      const rerolled = r.events.some((e) => e.t === 'note' && e.text.includes('(Arcane Tome)'));
      const cast = castOf(r)!;
      // Re-rolled only when the first roll failed; the cast event has the dice kept.
      if (!rerolled) expect(cast.success).toBe(true);
      seen.add(rerolled);
    }
    expect(seen).toEqual(new Set([false, true]));
    const after = editable(declared);
    after.players[0].usedOncePerTurn = [ARCANE_TOME_ID];
    expect(
      rollReactionOptions(spellScenario, after, after.units[FLUXMASTER]!, 'cast').map(
        (o) => o.abilityId,
      ),
    ).not.toContain(ARCANE_TOME_ID);
  });

  it('Puckish Misdirection: friendly units wholly within 12" can Redeploy though set up this turn', () => {
    const s = fresh([CHANGELING, FLAMERS, SCREAMERS, DRYADS], 'movement');
    s.active = 1;
    s.turnIndex = 1;
    placeUnit(scenario, s, CHANGELING, 30, 20);
    placeUnit(scenario, s, FLAMERS, 30, 26);
    placeUnit(scenario, s, SCREAMERS, 30, 50);
    placeUnit(scenario, s, DRYADS, 50, 10);
    expect(canRedeploy(scenario, s, s.units[FLAMERS]!)).toBe(true);
    s.units[FLAMERS]!.setUpThisTurn = true;
    s.units[SCREAMERS]!.setUpThisTurn = true;
    expect(unitGrants(scenario, s, s.units[FLAMERS]!).redeployAfterSetUp).toBe(true);
    expect(canRedeploy(scenario, s, s.units[FLAMERS]!)).toBe(true);
    expect(canRedeploy(scenario, s, s.units[SCREAMERS]!)).toBe(false);
  });

  it('Whispers of Treachery: a dice for each model of the target, 1 mortal damage for each 5+', () => {
    expect(getAbility(WHISPERS_OF_TREACHERY_ID)).toMatchObject({ kind: 'spell', castingValue: 7 });
    for (let rng = 1; rng < 6; rng++) {
      const s = fresh([CHANGELING, DRYADS]);
      s.rng = rng;
      const models = aliveCount(s.units[DRYADS]!);
      const ctx = resolveSpell(s, WHISPERS_OF_TREACHERY_ID, CHANGELING, DRYADS);
      const roll = ctx.events.find((e) => e.t === 'roll');
      expect(roll?.t === 'roll' && roll.dice).toHaveLength(models);
      const fives = roll?.t === 'roll' ? roll.dice.filter((d) => d >= 5).length : 0;
      const dealt = ctx.events
        .filter((e) => e.t === 'damage' && e.source === 'Whispers of Treachery')
        .reduce((n, e) => n + (e.t === 'damage' ? e.amount : 0), 0);
      const warded = ctx.events.some((e) => e.t === 'roll' && e.label === 'Ward');
      if (!warded) expect(dealt).toBe(fives);
      else expect(dealt).toBeLessThanOrEqual(fives);
    }
  });

  it('Treacherous Bond: Ward (4+) for the Scribes, and each ward roll of 1-3 puts 1 damage point on the target (I556)', () => {
    const s = fresh([SCRIBES, FLAMERS, DRYADS]);
    placeGap(s, SCRIBES, FLAMERS, 1);
    placeUnit(scenario, s, DRYADS, 56, 44);
    expect(getAbility(TREACHEROUS_BOND_ID)).toMatchObject({ kind: 'spell', castingValue: 5 });
    expect(unitGrants(scenario, s, s.units[SCRIBES]!).ward).toBeUndefined();
    resolveSpell(s, TREACHEROUS_BOND_ID, SCRIBES, FLAMERS);
    expect(effectsOnUnit(s, SCRIBES)).toContainEqual(
      expect.objectContaining({
        id: TREACHEROUS_BOND_ID,
        expires: 'startOfNextTurn',
        data: { target: FLAMERS },
      }),
    );
    expect(unitGrants(scenario, s, s.units[SCRIBES]!).ward).toBe(4);
    const ctx = ctxOf(s);
    wardRolled(ctx, s.units[SCRIBES]!, [1, 3, 4, 6]);
    expect(st(s).bond).toEqual({ [FLAMERS]: 2 });
    EXT.afterAction!(ctx, 0);
    expect(ctx.events).toContainEqual(
      expect.objectContaining({
        t: 'damage',
        unit: FLAMERS,
        amount: 2,
        source: 'Treacherous Bond',
      }),
    );
    expect(st(s).bond).toBeUndefined();
    // Not the Scribes themselves; and no bond without the spell.
    expect(
      getAbility(TREACHEROUS_BOND_ID)!.target!.filter!(
        scenario,
        s,
        s.units[SCRIBES]!,
        s.units[SCRIBES]!,
      ),
    ).toBe(false);
    const none = fresh([SCRIBES, FLAMERS]);
    wardRolled(ctxOf(none), none.units[SCRIBES]!, [1, 2]);
    expect(st(none).bond).toBeUndefined();
  });

  it('Scrolls of Sorcery: the next spell this phase is cast on a 2+ instead of a casting roll and cannot be unbound', () => {
    const s = fresh([SCRIBES, FLAMERS, WARSONG]);
    placeGap(s, SCRIBES, FLAMERS, 1);
    placeUnit(scenario, s, WARSONG, 40, 34);
    expect(optionOf(s, SCRIBES, SCROLLS_OF_SORCERY_ID)).toBeDefined();
    const used = engine.apply(s, {
      t: 'ability',
      unit: SCRIBES,
      abilityId: SCROLLS_OF_SORCERY_ID,
    }).state;
    expect(optionOf(used, SCRIBES, SCROLLS_OF_SORCERY_ID)).toBeUndefined();
    const outcomes = new Set<boolean>();
    for (let rng = 1; rng < 60 && outcomes.size < 2; rng++) {
      const r = engine.apply(
        { ...used, rng },
        { t: 'ability', unit: SCRIBES, abilityId: TREACHEROUS_BOND_ID, target: FLAMERS },
      );
      const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Scrolls of Sorcery');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const cast = castOf(r)!;
      expect(cast).toMatchObject({ fixed: true, dice: [0, 0], success: die >= 2 });
      expect(cast.fixedBy).toContain('Scrolls of Sorcery');
      // The Warsong Revenant is not asked to unbind it.
      expect(r.events.some((e) => e.t === 'unbind')).toBe(false);
      expect(top(r.state)?.t === 'reaction').toBe(false);
      expect(effectsOnUnit(r.state, SCRIBES).some((e) => e.id === TREACHEROUS_BOND_ID)).toBe(
        die >= 2,
      );
      // Used up by the spell.
      expect(effectsOnUnit(r.state, SCRIBES).some((e) => e.name === 'Scrolls of Sorcery')).toBe(
        false,
      );
      outcomes.add(die >= 2);
    }
    expect(outcomes.size).toBe(2);
  });

  it('Capricious Wyrdflame and Lingering Burns: an enemy unit the Flamers damaged is Burning and takes D3 at the end of each turn (I557, I558)', () => {
    const s = fresh([FLAMERS, DRYADS, DURTHU], 'shooting');
    EXT.afterAction!(ctxOf(s, [shotEvent(FLAMERS, DRYADS, 2), shotEvent(FLAMERS, DURTHU, 0)]), 0);
    expect(targetsOf(s, FLAMERS, CAPRICIOUS_WYRDFLAME_ID)).toEqual([DRYADS]);
    const r = engine.apply(s, {
      t: 'ability',
      unit: FLAMERS,
      abilityId: CAPRICIOUS_WYRDFLAME_ID,
      target: DRYADS,
    }).state;
    expect(unitGrants(scenario, r, r.units[DRYADS]!).keywords).toContain('BURNING');
    expect(effectsOnUnit(r, DRYADS)).toContainEqual(
      expect.objectContaining({ id: CAPRICIOUS_WYRDFLAME_ID, expires: 'battle' }),
    );
    expect(optionOf(r, FLAMERS, CAPRICIOUS_WYRDFLAME_ID)).toBeUndefined();
    // Lingering Burns, even with the Flamers destroyed.
    const outcomes = new Set<number>();
    for (let rng = 1; rng < 60 && outcomes.size < 3; rng++) {
      const t = editable(r);
      t.rng = rng;
      t.units[FLAMERS]!.status = 'destroyed';
      const ctx = ctxOf(t);
      EXT.turnEndChoices!(ctx, 0);
      const roll = ctx.events.find((e) => e.t === 'roll' && e.label.startsWith('Lingering Burns'));
      const d3 = roll?.t === 'roll' ? roll.dice[0]! : 0;
      expect(t.players[0].usedOncePerTurn).toContain(LINGERING_BURNS_ID);
      const burning = effectsOnUnit(t, DRYADS).some((e) => e.id === CAPRICIOUS_WYRDFLAME_ID);
      expect(burning).toBe(d3 !== 1);
      const hit = ctx.events.some((e) => e.t === 'damage' && e.source === 'Lingering Burns');
      const warded = ctx.events.some((e) => e.t === 'roll' && e.label === 'Ward');
      if (d3 === 1) expect(hit).toBe(false);
      else expect(hit || warded).toBe(true);
      outcomes.add(d3);
      // Once per turn.
      const again = ctxOf(t);
      EXT.turnEndChoices!(again, 0);
      expect(again.events.some((e) => e.t === 'roll' && e.label.startsWith('Lingering'))).toBe(
        false,
      );
    }
    expect(outcomes.size).toBe(3);
  });

  it('Unnatural Heat: a dice plus the damage points its shooting allocated; on a 5+, -1 to save rolls for the target', () => {
    const s = fresh([EXALTED, DRYADS, DURTHU], 'shooting');
    EXT.afterAction!(ctxOf(s, [shotEvent(EXALTED, DRYADS, 3), shotEvent(EXALTED, DURTHU, 0)]), 0);
    expect(targetsOf(s, EXALTED, UNNATURAL_HEAT_ID)).toEqual([DRYADS, DURTHU]);
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60; rng++) {
      for (const [target, plus] of [
        [DRYADS, 3],
        [DURTHU, 0],
      ] as const) {
        const r = engine.apply(
          { ...s, rng },
          { t: 'ability', unit: EXALTED, abilityId: UNNATURAL_HEAT_ID, target },
        );
        const roll = r.events.find((e) => e.t === 'roll');
        const ok = (roll?.t === 'roll' ? roll.dice[0]! : 0) + plus >= 5;
        const mods = abilityAttackModifiers(scenario, r.state, sit(r.state, FLAMERS, target));
        expect(mods.some((m) => m.source === 'Unnatural Heat' && m.stat === 'save')).toBe(ok);
        seen.add(ok);
      }
    }
    expect(seen.size).toBe(2);
  });

  it('Heart of the Inferno: +1 to wound for the shooting attacks of up to 2 Flamers units wholly within 12"', () => {
    const s = fresh([EXALTED, FLAMERS, SCREAMERS, DRYADS], 'shooting');
    placeUnit(scenario, s, EXALTED, 30, 20);
    placeUnit(scenario, s, FLAMERS, 30, 26);
    placeUnit(scenario, s, SCREAMERS, 24, 20);
    placeUnit(scenario, s, DRYADS, 50, 44);
    expect(targetsOf(s, EXALTED, HEART_OF_THE_INFERNO_ID)).toEqual([FLAMERS]);
    const option = optionOf(s, EXALTED, HEART_OF_THE_INFERNO_ID);
    expect(option?.t === 'ability' && option.maxTargets).toBe(2);
    const r = engine.apply(s, {
      t: 'ability',
      unit: EXALTED,
      abilityId: HEART_OF_THE_INFERNO_ID,
      targets: [FLAMERS],
    }).state;
    const heart = { stat: 'wound', value: 1, source: 'Heart of the Inferno' };
    expect(abilityAttackModifiers(scenario, r, sit(r, FLAMERS, DRYADS, 'shoot'))).toContainEqual(
      heart,
    );
    expect(abilityAttackModifiers(scenario, r, sit(r, FLAMERS, DRYADS))).not.toContainEqual(heart);
    expect(optionOf(r, EXALTED, HEART_OF_THE_INFERNO_ID)).toBeUndefined();
    expect(() =>
      engine.apply(s, {
        t: 'ability',
        unit: EXALTED,
        abilityId: HEART_OF_THE_INFERNO_ID,
        targets: [SCREAMERS],
      }),
    ).toThrow();
  });

  it('Drawn to Magic: a 3D6 charge at an enemy Manifestation, then D3 mortal damage on each in combat (I559)', () => {
    const s = fresh([SCREAMERS, WARSONG], 'charge');
    const warscroll = Object.values(scenario.profiles).find(
      (p) => p.isManifestation && p.models.length === 1,
    )!;
    const id = manifestationUnitId(1, warscroll.warscrollId);
    s.units[id] = {
      id,
      owner: 1,
      profileId: warscroll.warscrollId,
      name: warscroll.name,
      armyIndex: 99,
      models: [{ x: 30, y: 36, rot: 0, alive: true }],
      damage: 0,
      status: 'battlefield',
      moved: null,
      charged: false,
      shot: false,
      fought: false,
      setUpThisTurn: false,
      isManifestation: true,
      summonedBy: WARSONG,
    };
    s.unitOrder.push(id);
    placeUnit(scenario, s, SCREAMERS, 30, 26);
    placeUnit(scenario, s, WARSONG, 56, 6);
    expect(targetsOf(s, SCREAMERS, DRAWN_TO_MAGIC_ID)).toEqual([id]);
    const gap = unitDistance(scenario, s.units[SCREAMERS]!, s.units[id]!);
    const r = applyUntil(
      s,
      { t: 'ability', unit: SCREAMERS, abilityId: DRAWN_TO_MAGIC_ID, target: id },
      (x) => top(x.state)?.t === 'place',
    );
    const roll = r.events.find((e) => e.t === 'roll' && e.label.startsWith('Drawn to Magic'));
    expect(roll?.t === 'roll' && roll.dice).toHaveLength(3);
    expect(top(r.state)).toMatchObject({ t: 'place', unit: SCREAMERS, reason: 'charge' });
    expect(r.state.units[SCREAMERS]!.chargeDeclared).toBe(true);
    expect(r.state.players[0].usedOncePerTurn).toContain(DRAWN_TO_MAGIC_ID);
    expect(gap).toBeGreaterThan(1);
    const m = s.units[id]!.models[0]!;
    const placed = placeSomewhere(r.state, { x: m.x, y: m.y - 3 }, 3);
    expect(placed.state.units[SCREAMERS]!.charged).toBe(true);
    const hit = placed.events.find(
      (e) => e.t === 'roll' && e.label === `Drawn to Magic: ${warscroll.name}`,
    );
    expect(hit).toBeDefined();
    expect(placed.events.some((e) => e.t === 'damage' && e.source === 'Drawn to Magic')).toBe(true);
    expect(st(placed.state).drawn).toBeUndefined();
    // A roll that falls short: no move.
    const short = applyUntil(
      s,
      { t: 'ability', unit: SCREAMERS, abilityId: DRAWN_TO_MAGIC_ID, target: id },
      (x) => top(x.state)?.t !== 'place',
    );
    expect(short.state.units[SCREAMERS]!.charged).toBe(false);
    // In the enemy's charge phase too; not in combat; not with no Manifestation.
    const theirs = editable(s);
    theirs.active = 1;
    theirs.turnIndex = 1;
    expect(EXT.endOfPhaseOptions!(scenario, theirs, 0)).toContainEqual(
      expect.objectContaining({ abilityId: DRAWN_TO_MAGIC_ID, unit: SCREAMERS }),
    );
    const bare = fresh([SCREAMERS, WARSONG], 'charge');
    expect(optionOf(bare, SCREAMERS, DRAWN_TO_MAGIC_ID)).toBeUndefined();
  });

  it('Beast (Screamers): a control score of at most 1', () => {
    const s = fresh([SCREAMERS, FLAMERS]);
    EXT.afterAction!(ctxOf(s), 0);
    expect(effectsOnUnit(s, SCREAMERS).map((e) => e.id)).toContain(BEAST_ID);
    expect(controlScoreCap(s, s.units[SCREAMERS]!, scenario)).toBe(1);
    expect(controlScoreCap(s, s.units[FLAMERS]!, scenario)).toBe(Infinity);
  });

  it('Power Leech: D3 damage points with no ward rolls, then +2 Attacks to its ranged weapons this turn (I560)', () => {
    const s = fresh([EPHILIM, DRYADS], 'shooting');
    expect(optionOf(s, EPHILIM, POWER_LEECH_ID)).toBeDefined();
    const r = engine.apply(s, { t: 'ability', unit: EPHILIM, abilityId: POWER_LEECH_ID });
    const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Power Leech');
    const d3 = roll?.t === 'roll' ? roll.dice[0]! : 0;
    expect(r.events.some((e) => e.t === 'roll' && e.label === 'Ward')).toBe(false);
    expect(r.events).toContainEqual(
      expect.objectContaining({ t: 'damage', unit: EPHILIM, amount: d3, source: 'Power Leech' }),
    );
    const unit = r.state.units[EPHILIM]!;
    for (const w of profileOf(scenario, unit).weapons) {
      const now = abilityWeapon(scenario, r.state, unit, w);
      expect(now.attacks.plus - w.attacks.plus).toBe(w.kind === 'ranged' ? 2 : 0);
    }
    expect(optionOf(r.state, EPHILIM, POWER_LEECH_ID)).toBeUndefined();
    // Not in the hero phase.
    expect(optionOf(fresh([EPHILIM, DRYADS]), EPHILIM, POWER_LEECH_ID)).toBeUndefined();
  });

  it('Keeper of the Pandaemonium: D3 slain models return at the end of each turn (I561)', () => {
    const s = fresh([EPHILIM, DRYADS]);
    placeUnit(scenario, s, EPHILIM, 30, 20);
    const unit = s.units[EPHILIM]!;
    for (const i of [1, 2, 3, 4]) unit.models[i]!.alive = false;
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Keeper of the Pandaemonium');
    const d3 = roll?.t === 'roll' ? roll.dice[0]! : 0;
    expect(aliveCount(unit)).toBe(1 + d3);
    // With no slain models, nothing.
    for (const m of unit.models) m.alive = true;
    const none = ctxOf(s);
    EXT.turnEndChoices!(none, 0);
    expect(none.events.some((e) => e.t === 'roll')).toBe(false);
  });
});
