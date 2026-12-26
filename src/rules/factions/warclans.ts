/**
 * What the Orruk Warclans armies (Ironjawz and Kruleboyz) share: Kragnos, the Manifestations of
 * Gorkamorka, and the Shouty Boss of their faction terrain. The data prints the warscrolls of
 * Kragnos and the three manifestations in both armies with the same ids, so each ability is
 * registered here once; `addKragnos`, `addGorkamorka` and `addShoutyBoss` put the activated ones,
 * the questions and the hooks into the core of one army (`factionCore.ts`). Readings are I1150
 * onward (`docs/rulings/I1150-I1199.md`).
 */
import {
  isRampageAbility,
  rampagePrevented,
  registerAbility,
} from '../../engine/abilities/effects.js';
import { manifestationUnitId } from '../../engine/abilities/magic.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import { rollD3, rollD6, type Ctx } from '../../engine/ctx.js';
import { allocateDamage, destroyUnit, inflictMortalDamage } from '../../engine/damage.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  enemiesInCombat,
  enemiesWithin,
  footprintsWithin,
  footprintWhollyWithin,
  inCombat,
  modelFootprint,
  opponent,
  profileOf,
  unitFootprints,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import {
  isWarscroll,
  isWizard,
  type Activated,
  type CoreState,
  type FactionCore,
} from './factionCore.js';
import { has, isArmyUnit, lay, note, turnKey } from './khazaliteCore.js';
import { part } from './khazaliteWarscrolls.js';
import { byPoints } from './nighthaunt.js';
import { EMPIRES_EFFECT_ID, kragnosPassives } from './ogorMawtribes.js';

export const IRONJAWZ = 'IRONJAWZ';
export const KRULEBOYZ = 'KRULEBOYZ';

/** What the shared rules keep for an army; the state of Ironjawz and Kruleboyz extends it. */
export interface WarclanState extends CoreState {
  /** The Shouty Boss, and the turn it was placed on the faction terrain. */
  boss?: { unit: string; turn: string };
  /** A former Shouty Boss being set up beside the destroyed terrain. */
  leaving?: string;
  /** The Foot of Gork being set up again, and where its parts stood before. */
  stomp?: { unit: string; was: { x: number; y: number }[] };
}

/** A friendly unit of either warclan ("friendly Ironjawz or Kruleboyz units"). */
export const isWarclan = (scenario: Scenario, unit: UnitState): boolean =>
  isArmyUnit(scenario, unit) && (has(scenario, unit, IRONJAWZ) || has(scenario, unit, KRULEBOYZ));

/**
 * A RAMPAGE ability of `core`'s army: once per turn for the army, and a unit uses 1 such ability a
 * turn at most (as I437). Its definition is registered by the caller.
 */
export function pushRampage<T extends CoreState>(
  core: FactionCore<T>,
  def: Omit<Activated, 'limit'>,
): void {
  core.ACTIVATED.push({
    ...def,
    limit: 'armyTurn',
    can: (scenario, state, unit) =>
      (def.can?.(scenario, state, unit) ?? true) &&
      !rampagePrevented(scenario, state, unit) &&
      !(unit.abilitiesUsed ?? []).some((id) => isRampageAbility(scenario, unit, id)),
    use: (ctx, unit, target) => {
      unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), def.id];
      def.use(ctx, unit, target);
    },
  });
}

const define = (id: string, name: string, hooks: Partial<AbilityDefinition> = {}): void =>
  registerAbility({ id, name, kind: 'activated', bsdata: true, ...hooks });

// ─── Kragnos, the End of Empires ──────────────────────────────────────────────────

export const KRAGNOS_WARSCROLL = '2a45-46b2-62f9-63cc';
export const WARCLAN_KRAGNOS = {
  damaged: 'd590-353e-2fe2-e54d',
  avatar: '1682-108e-330e-4da0',
  rampaging: '1295-7f6e-c910-5c9d',
  empires: 'e5b8-2d37-259d-87a6',
  shield: 'ec2f-e8e-94ff-9aa0',
} as const;
const RAMPAGING_KEY = 'wcRampaging';
const RAMPAGE_RANGE = 1;
const RAMPAGE_BLANK = 7;

kragnosPassives(WARCLAN_KRAGNOS);
define(WARCLAN_KRAGNOS.rampaging, 'Rampaging Destruction');
define(WARCLAN_KRAGNOS.empires, 'The End of Empires');

const monstersFought = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(
    scenario,
    enemiesInCombat(scenario, state, unit).filter((e) => has(scenario, e, 'MONSTER')),
  );

/** Each enemy unit within 1", its faction terrain not included (as I354). */
const rampageNear = (ctx: Ctx, kragnos: UnitState): void => {
  for (const enemy of enemiesWithin(ctx.scenario, ctx.s, kragnos, RAMPAGE_RANGE)) {
    const die = rollD6(ctx);
    const label = `Rampaging Destruction on ${enemy.name}`;
    ctx.events.push({ t: 'roll', player: kragnos.owner, label, dice: [die] });
    if (die >= 2) inflictMortalDamage(ctx, enemy, die, 'Rampaging Destruction');
  }
};
const rampageMonster = (ctx: Ctx, kragnos: UnitState, monster: UnitState): void => {
  const dice = [rollD6(ctx), rollD6(ctx)] as const;
  const label = `Rampaging Destruction on ${monster.name} (2D6)`;
  ctx.events.push({ t: 'roll', player: kragnos.owner, label, dice: [...dice] });
  if (dice[0] + dice[1] === RAMPAGE_BLANK) {
    note(ctx, 'Rampaging Destruction: a 7, so it has no effect.');
    return;
  }
  inflictMortalDamage(ctx, monster, dice[0] * dice[1], 'Rampaging Destruction');
};

/** Kragnos's activated abilities, for the army of `core`; he reads as in Ogor Mawtribes (I354-I356). */
export function addKragnos<T extends CoreState>(core: FactionCore<T>): void {
  pushRampage(core, {
    id: WARCLAN_KRAGNOS.rampaging,
    name: 'Rampaging Destruction',
    phase: 'charge',
    turn: 'any',
    can: (scenario, state, unit) =>
      unit.charged &&
      (enemiesWithin(scenario, state, unit, RAMPAGE_RANGE).length > 0 ||
        monstersFought(scenario, state, unit).length > 0),
    use: (ctx, unit) => {
      const monsters = monstersFought(ctx.scenario, ctx.s, unit);
      if (monsters.length === 0) return rampageNear(ctx, unit);
      const near = enemiesWithin(ctx.scenario, ctx.s, unit, RAMPAGE_RANGE).length;
      core.ask(ctx, unit.owner, RAMPAGING_KEY, {
        title: 'Rampaging Destruction',
        prompt: `Pick how ${unit.name} rampages.`,
        options: [
          {
            id: 'near',
            label: `Each enemy unit within 1" (${near})`,
            detail: 'A dice for each: on a 2+, that much mortal damage.',
          },
          ...monsters.map((m) => ({
            id: m.id,
            label: m.name,
            detail: '2D6: on a 7 nothing; else the two dice multiplied as mortal damage.',
          })),
        ],
        min: 1,
        max: 1,
        // 2D6 multiplied is 12 on average, against about 3 for each unit.
        defaults: [monsters[0]!.id],
        data: { unit: unit.id },
      });
    },
  });
  core.ANSWERS.set(RAMPAGING_KEY, (ctx, _player, ids, data) => {
    const unit = ctx.s.units[String(data['unit'])]!;
    if (ids[0] === 'near') rampageNear(ctx, unit);
    else rampageMonster(ctx, unit, ctx.s.units[ids[0]!]!);
  });
  core.ACTIVATED.push({
    id: WARCLAN_KRAGNOS.empires,
    name: 'The End of Empires',
    phase: 'charge',
    turn: 'your',
    limit: 'unitTurn',
    use: (ctx, unit) => {
      lay(ctx, unit, unit.id, EMPIRES_EFFECT_ID, 'The End of Empires', 'turn');
      note(
        ctx,
        `The End of Empires: friendly Destruction units wholly within 12" of ${unit.name} roll 1 more charge dice this turn (3 at most).`,
      );
    },
  });
}

// ─── Manifestations of Gorkamorka ─────────────────────────────────────────────────

export const ROARA_WARSCROLL = '4362-f538-078e-fb12';
export const FOOT_WARSCROLL = '6cc6-3227-bf8d-1a1d';
export const MARSH_WARSCROLL = '9500-6054-f472-f184';
export const BELLOWING_ID = '501b-f7fc-4c78-df55';
export const WANDERING_DESTRUCTION_ID = 'c283-48bf-19e6-0911';
export const MULTIPLE_PARTS_ID = 'e24e-51c6-ebf9-ede1';
export const TRICKSY_FOOTING_ID = '46e3-fca7-bc5c-a2ef';
export const GRASPING_GUNGE_ID = 'e55b-cfd0-5ddf-3ef4';
const BELLOWING_KEY = 'wcBellowing';
const ROARA_REACH = 3;
const ROARA_AURA = 12;
const STOMP_RANGE = 3;
const MARSH_RANGE = 6;
const MARSH_CONTROL = 3;

define(BELLOWING_ID, 'Bellowing Waaagh!-Cries');
define(WANDERING_DESTRUCTION_ID, 'Wandering Destruction');
registerAbility({
  id: MULTIPLE_PARTS_ID,
  name: 'Multiple Parts',
  kind: 'passive',
  bsdata: true,
});

const BELLOWED = part(BELLOWING_ID, 'magic', 'Bellowing Waaagh!-Cries', {
  effectGrants: (eff) => ({ castingBonus: Number(eff.data?.['n'] ?? 0) }),
});
const RALLIED = part(BELLOWING_ID, 'charge', 'Bellowing Waaagh!-Cries (charges)', {
  effectAuraGrants: (eff, unit, scenario, state) => {
    const roara = state.units[eff.targetUnit]!;
    return unit.owner === eff.owner &&
      isWarclan(scenario, unit) &&
      roara.status === 'battlefield' &&
      unitWhollyWithin(scenario, roara, unit, ROARA_AURA)
      ? { chargeRollModifier: Number(eff.data?.['n'] ?? 0) }
      : {};
  },
});
const STOMPED = part(WANDERING_DESTRUCTION_ID, 'stomped', 'Stomped', {
  effectGrants: () => ({ chargeDiceFewer: 1 }),
});

const isMarsh = (scenario: Scenario, unit: UnitState): boolean =>
  unit.isManifestation === true && isWarscroll(scenario, unit, MARSH_WARSCROLL);

/** `unit` is an enemy of an army of `player` within 6" of its Morkspit Marsh. */
const inMarsh = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  unit: UnitState,
): boolean => {
  const marsh = state.units[manifestationUnitId(player, MARSH_WARSCROLL)];
  return (
    unit.owner !== player &&
    marsh?.status === 'battlefield' &&
    unitsWithin(scenario, marsh, unit, MARSH_RANGE)
  );
};
registerAbility({
  id: TRICKSY_FOOTING_ID,
  name: 'Tricksy Footing',
  kind: 'passive',
  bsdata: true,
  // Laid on the Marsh as it is summoned (`addGorkamorka`).
  effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
    inMarsh(scenario, state, eff.owner, unit) ? -MARSH_CONTROL : 0,
});
registerAbility({
  id: GRASPING_GUNGE_ID,
  name: 'Grasping Gunge',
  kind: 'passive',
  bsdata: true,
  auraGrants: (source, unit, scenario, state) =>
    isMarsh(scenario, source) && inMarsh(scenario, state, source.owner, unit)
      ? { cannotRun: true }
      : {},
});

/** The part of the Foot that was set up again, or the one with the most enemy units near it. */
function stompingPart(
  scenario: Scenario,
  state: GameState,
  foot: UnitState,
  was: readonly { x: number; y: number }[],
): number {
  const parts = aliveIndices(foot);
  const moved = parts.find((i) => {
    const m = foot.models[i]!;
    return Math.hypot(m.x - was[i]!.x, m.y - was[i]!.y) > 0.01;
  });
  if (moved !== undefined) return moved;
  const near = (i: number): number => stomped(scenario, state, foot, i).length;
  return parts.sort((a, b) => near(b) - near(a))[0]!;
}
/** The enemy units within 3" of a part of the Foot. */
const stomped = (scenario: Scenario, state: GameState, foot: UnitState, i: number): UnitState[] => {
  const at = [modelFootprint(scenario, foot, i)];
  return unitsOf(state, opponent(foot.owner)).filter(
    (e) =>
      !profileOf(scenario, e).isFactionTerrain &&
      footprintsWithin(at, unitFootprints(scenario, e), STOMP_RANGE),
  );
};

/** The spells that summon the three manifestations have ids of their own in each army. */
export interface GorkamorkaSpells {
  roara: string;
  foot: string;
  marsh: string;
  /** Who can cast them: "a friendly Ironjawz Wizard". */
  canUse: NonNullable<AbilityDefinition['canUse']>;
}

/** The Manifestations of Gorkamorka and what they do, for the army of `core`. */
export function addGorkamorka<T extends WarclanState>(
  core: FactionCore<T>,
  spells: GorkamorkaSpells,
): void {
  for (const [id, name, summonWarscrollId, castingValue, summonRange, summonMinEnemyGap] of [
    [spells.marsh, 'Summon Morkspit Marsh', MARSH_WARSCROLL, 5, 18, 0],
    [spells.foot, 'Summon Foot of Gork', FOOT_WARSCROLL, 7, 12, 9],
    [spells.roara, 'Summon Gork-Roara', ROARA_WARSCROLL, 5, 12, 9],
  ] as const) {
    registerAbility({
      id,
      name,
      kind: 'summon',
      bsdata: true,
      castingValue,
      canUse: spells.canUse,
      summonWarscrollId,
      summonRange,
      summonMinEnemyGap,
    });
  }

  core.ACTIVATED.push({
    id: BELLOWING_ID,
    name: 'Bellowing Waaagh!-Cries',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        unitsOf(state, unit.owner).filter(
          (u) =>
            isWarclan(scenario, u) &&
            (isWizard(scenario, u) || profileOf(scenario, u).priest > 0) &&
            unitsWithin(scenario, unit, u, ROARA_REACH),
        ),
      ),
    use: (ctx, unit, target) =>
      core.ask(ctx, unit.owner, BELLOWING_KEY, {
        title: 'Bellowing Waaagh!-Cries',
        prompt: `Add 1 or 2 to ${target.name}'s casting and chanting rolls until your next turn. You roll as many dice: each 1-2 is a damage point on it, each 5+ is +1 to charge rolls near the Gork-Roara.`,
        options: [
          { id: '1', label: '+1, and roll 1 dice' },
          { id: '2', label: '+2, and roll 2 dice' },
        ],
        min: 1,
        max: 1,
        defaults: ['2'],
        data: { unit: unit.id, target: target.id },
      }),
  });
  core.ANSWERS.set(BELLOWING_KEY, (ctx, player, ids, data) => {
    const unit = ctx.s.units[String(data['unit'])]!;
    const target = ctx.s.units[String(data['target'])]!;
    const n = Number(ids[0]);
    const name = 'Bellowing Waaagh!-Cries';
    lay(ctx, unit, target.id, BELLOWED, name, 'startOfNextTurn', { n });
    const dice = Array.from({ length: n }, () => rollD6(ctx));
    ctx.events.push({ t: 'roll', player, label: name, dice });
    const hurt = dice.filter((d) => d <= 2).length;
    if (hurt > 0) allocateDamage(ctx, target, hurt, name);
    const cries = dice.filter((d) => d >= 5).length;
    if (cries === 0) return;
    lay(ctx, unit, unit.id, RALLIED, name, 'startOfNextTurn', { n: cries });
    note(ctx, `${name}: +${cries} to charge rolls wholly within 12" of ${unit.name}.`);
  });

  core.ACTIVATED.push({
    id: WANDERING_DESTRUCTION_ID,
    name: 'Wandering Destruction',
    phase: 'movement',
    turn: 'your',
    limit: 'unitTurn',
    use: (ctx, unit) => {
      core.stateOf(ctx.s, unit.owner).stomp = {
        unit: unit.id,
        was: unit.models.map((m) => ({ x: m.x, y: m.y })),
      };
      ctx.s.stack.push({
        t: 'place',
        unit: unit.id,
        reason: 'relocate',
        allowance: 0,
        dice: [],
        minEnemyGap: 0,
        relocate: { kind: 'translocation', nearEnemies: true },
      });
    },
  });
  core.HOOKS.afterAction.push((ctx, player) => {
    const { scenario, s } = ctx;
    const move = core.readState(s, player).stomp;
    if (!move || s.stack.some((f) => f.t === 'place' && f.unit === move.unit)) return;
    delete core.stateOf(s, player).stomp;
    const foot = s.units[move.unit]!;
    if (foot.status !== 'battlefield') return;
    for (const enemy of stomped(scenario, s, foot, stompingPart(scenario, s, foot, move.was))) {
      const roll = rollD3(ctx, player, `Wandering Destruction: ${enemy.name}`);
      if (roll < 2) continue;
      inflictMortalDamage(ctx, enemy, roll, 'Wandering Destruction');
      lay(ctx, foot, enemy.id, STOMPED, 'Stomped', 'startOfNextTurn');
      note(ctx, `${enemy.name} is Stomped: it rolls 1 fewer charge dice until your next turn.`);
    }
  });

  core.HOOKS.afterAction.push((ctx, player) => {
    const { s } = ctx;
    const id = manifestationUnitId(player, MARSH_WARSCROLL);
    if (!ctx.events.some((e) => e.t === 'moved' && e.unit === id && e.kind === 'summon')) return;
    if (s.effects?.some((e) => e.id === TRICKSY_FOOTING_ID && e.owner === player)) return;
    lay(ctx, s.units[id]!, id, TRICKSY_FOOTING_ID, 'Tricksy Footing', 'battle');
  });
}

// ─── The Shouty Boss (Bossrokk Tower, Skaregob Totem) ─────────────────────────────

export interface ShoutyBoss {
  /** The faction terrain's warscroll and name. */
  warscroll: string;
  terrain: string;
  /** The keyword of the Infantry Heroes that can be placed on it. */
  keyword: string;
  /** The ids of "Man da ...!", "Up We Go!" and "I'm Off!", and the first one's name. */
  man: { id: string; name: string };
  up: string;
  off: string;
}

/** The army's faction terrain with a Shouty Boss, and the boss on it now. */
export interface ShoutyBossRules {
  terrainOf(scenario: Scenario, state: GameState, player: PlayerId): UnitState | undefined;
  /** The terrain as the user of its abilities: itself while it is on the battlefield. */
  users(scenario: Scenario, state: GameState, player: PlayerId): UnitState[];
  bossOf(state: GameState, player: PlayerId): UnitState | undefined;
}

const TERRAIN_REACH = 3;
const OFF_REACH = 6;

/** The Shouty Boss of `core`'s faction terrain: it works as the Steward of a Charnel Throne. */
export function addShoutyBoss<T extends WarclanState>(
  core: FactionCore<T>,
  def: ShoutyBoss,
): ShoutyBossRules {
  const { stateOf, readState } = core;
  const MAN = def.man.name;
  define(def.man.id, MAN, { kind: 'passive' });
  define(def.up, 'Up We Go!');
  define(def.off, "I'm Off!");

  const terrainOf: ShoutyBossRules['terrainOf'] = (scenario, state, player) =>
    Object.values(state.units).find(
      (u) => u.owner === player && isWarscroll(scenario, u, def.warscroll),
    );
  const users: ShoutyBossRules['users'] = (scenario, state, player) => {
    const terrain = terrainOf(scenario, state, player);
    return terrain?.status === 'battlefield' ? [terrain] : [];
  };
  const bossOf: ShoutyBossRules['bossOf'] = (state, player) => {
    const id = readState(state, player).boss?.unit;
    const unit = id ? state.units[id] : undefined;
    return unit?.status === 'battlefield' && unit.aboard ? unit : undefined;
  };

  /** On the boss while it is one: it cannot move and is attacked through the terrain. */
  const SHOUTY = part(def.man.id, 'boss', 'Shouty Boss', {
    effectGrants: () => ({
      cannotMove: true,
      cannotRun: true,
      cannotRetreat: true,
      cannotCharge: true,
      cannotBeSetUpElsewhere: true,
      notTargetableByEnemyAttacks: true,
    }),
    effectPreventsPileIn: true,
  });

  /** Puts the boss where the terrain stands. */
  const seat = (boss: UnitState, terrain: UnitState): void => {
    const { x, y, rot } = terrain.models[0]!;
    for (const i of aliveIndices(boss)) Object.assign(boss.models[i]!, { x, y, rot });
  };
  /** The unit is no longer the Shouty Boss. */
  const unseat = (ctx: Ctx, player: PlayerId): void => {
    const st = stateOf(ctx.s, player);
    const unit = st.boss ? ctx.s.units[st.boss.unit] : undefined;
    delete st.boss;
    if (!unit) return;
    delete unit.aboard;
    ctx.s.effects = (ctx.s.effects ?? []).filter(
      (e) => !(e.id === SHOUTY && e.targetUnit === unit.id),
    );
  };
  /** Sets the former boss up wholly within `reach` of the terrain and not in combat. */
  const setDown = (ctx: Ctx, unit: UnitState, terrain: UnitState, reach: number): void => {
    ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: COMBAT_RANGE,
      relocate: { kind: 'maw', target: terrain.id, reach },
    });
  };
  /** Whether `unit` stands where it could be set up beside the terrain. */
  const standsBeside = (ctx: Ctx, unit: UnitState, terrain: UnitState): boolean => {
    const fps = terrain.models.map((_, i) => modelFootprint(ctx.scenario, terrain, i));
    return (
      unitFootprints(ctx.scenario, unit).every((fp) =>
        footprintWhollyWithin(fp, fps, TERRAIN_REACH),
      ) && !inCombat(ctx.scenario, ctx.s, unit)
    );
  };

  core.ACTIVATED.push({
    id: def.up,
    name: 'Up We Go!',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    users,
    can: (_scenario, state, terrain) => !bossOf(state, terrain.owner),
    targets: (scenario, state, terrain) =>
      byPoints(
        scenario,
        unitsOf(state, terrain.owner).filter(
          (u) =>
            isArmyUnit(scenario, u) &&
            has(scenario, u, def.keyword, 'INFANTRY', 'HERO') &&
            unitsWithin(scenario, u, terrain, TERRAIN_REACH) &&
            !inCombat(scenario, state, u),
        ),
      ),
    use: (ctx, terrain, hero) => {
      const st = stateOf(ctx.s, terrain.owner);
      st.boss = { unit: hero.id, turn: turnKey(ctx.s) };
      delete st.leaving;
      hero.aboard = { on: terrain.id, profileId: terrain.profileId };
      seat(hero, terrain);
      lay(ctx, terrain, hero.id, SHOUTY, 'Shouty Boss', 'battle');
      note(ctx, `Up We Go!: ${hero.name} is now the Shouty Boss of the ${def.terrain}.`);
    },
  });
  core.ACTIVATED.push({
    id: def.off,
    name: "I'm Off!",
    phase: 'movement',
    turn: 'your',
    limit: 'unitTurn',
    users,
    can: (_scenario, state, terrain) =>
      bossOf(state, terrain.owner) !== undefined &&
      readState(state, terrain.owner).boss!.turn !== turnKey(state),
    use: (ctx, terrain) => {
      const unit = bossOf(ctx.s, terrain.owner)!;
      unseat(ctx, terrain.owner);
      note(ctx, `I'm Off!: ${unit.name} leaves the ${def.terrain}.`);
      setDown(ctx, unit, terrain, OFF_REACH);
    },
  });

  // After each action: a boss whose terrain was destroyed suffers D3 mortal damage and is set up
  // beside it, or is slain when it cannot be (as I955).
  core.HOOKS.afterAction.push((ctx, player) => {
    const { scenario, s } = ctx;
    const st = readState(s, player);
    if (!st.boss && !st.leaving) return;
    const terrain = terrainOf(scenario, s, player);
    if (!terrain) return;
    if (st.boss) {
      const unit = bossOf(s, player);
      if (!unit) return unseat(ctx, player);
      if (terrain.status === 'battlefield') return seat(unit, terrain);
      const roll = rollD3(ctx, player, `${unit.name} falls from the ${def.terrain}`);
      inflictMortalDamage(ctx, unit, roll, MAN, { immediate: true });
      unseat(ctx, player);
      if (unit.status !== 'battlefield') return;
      stateOf(s, player).leaving = unit.id;
      setDown(ctx, unit, terrain, TERRAIN_REACH);
      return;
    }
    const unit = s.units[st.leaving!]!;
    if (s.stack.some((f) => f.t === 'place' && f.unit === unit.id)) return;
    delete stateOf(s, player).leaving;
    if (unit.status !== 'battlefield' || standsBeside(ctx, unit, terrain)) return;
    note(ctx, `${unit.name} could not be set up by the destroyed ${def.terrain} and is slain.`);
    destroyUnit(ctx, unit, MAN);
  });
  return { terrainOf, users, bossOf };
}
