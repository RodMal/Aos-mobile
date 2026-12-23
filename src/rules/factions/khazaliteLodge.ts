/**
 * Khazalite Holds warscroll abilities of the Grimmdron lodges (tasks KH6c to KH6e), on the core
 * in `khazaliteCore.ts` and the shared helpers in `khazaliteWarscrolls.ts`.
 *
 * KH6c: the infantry and the Grimhold Exile. KH6d: the heroes on foot. KH6e: the Magmadroths.
 */
import { abilitiesOf, effectsOnUnit } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, roll2D6, rollD3 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { registerModelWeapons } from '../../engine/modelWeapons.js';
import {
  aliveCount,
  COMBAT_RANGE,
  inCombat,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitDistance,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import type { ActiveEffect, GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import type { Weapon } from '../../data/profile.js';
import {
  activated,
  addTo,
  ANSWERS,
  ask,
  FIGHT_DONE,
  friendsNear,
  giveMark,
  GRIMMDRON,
  has,
  hasRage,
  heldMarks,
  HERO,
  HERO_AURA,
  HOOKS,
  INFANTRY,
  isAlone,
  isArmyUnit,
  isCompanion,
  isGrudging,
  isKhazalite,
  khazaliteUnits,
  KROMDRON,
  lay,
  markUsedThisBattle,
  MONSTER,
  note,
  passive,
  plusAttacks,
  plusDamage,
  readState,
  removeMark,
  spendRage,
  standing,
  stateOf,
  turnKey,
  underAura,
  unitChoices,
  usedThisBattle,
  withAbility,
} from './khazaliteCore.js';
import {
  abilityRoll,
  askEffect,
  battleDamaged,
  carries,
  foesInCombat,
  foesToStrike,
  foesNear,
  nearSource,
  part,
  shotThisTurn,
  shoulderToShoulder,
  WHEN_DESTROYED,
  whileGrudging,
} from './khazaliteWarscrolls.js';
import { hasIchor } from './khazaliteLores.js';

// ─── Units whose models carry different weapons ───────────────────────────────────

const ORMYR = '7765-aa23-d128-c08f';
const CHOSEN_AXES = '79e4-f929-c8d1-d8cf';
const FLAMESEEKERS = 'ba69-a5f9-5a0e-68a7';
const FLAMESEEKERS_SOA = 'f12e-95c3-ff6e-e5e2';
/** Ormyr is the first model of his unit, Ashtongue the second. */
const ASHTONGUE = 1;

const indices = (from: number, to: number): Set<number> =>
  new Set(Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i));

registerModelWeapons(ORMYR, (_sc, _unit, weapon) =>
  isCompanion(weapon) ? new Set([ASHTONGUE]) : new Set([0]),
);

// Fjul-Grimnir (the champion, so the first model) has the grandaxe, and each of the others one
// of the three Fyresteel entries.
registerModelWeapons(CHOSEN_AXES, (scenario, unit, weapon) => {
  if (weapon.name.trim() === 'Latchkey Grandaxe') return new Set([0]);
  const fyresteel = profileOf(scenario, unit).weapons.filter(
    (w) => w.name.trim() !== 'Latchkey Grandaxe',
  );
  return new Set([1 + fyresteel.findIndex((w) => w.id === weapon.id)]);
});

// The Runefathers come first, then as many Kyndledroths, then the Flameseekers. The two entries
// for Vulkyn Weapons are the Runefather's and the Flameseekers'.
for (const id of [FLAMESEEKERS, FLAMESEEKERS_SOA]) {
  registerModelWeapons(id, (scenario, unit, weapon) => {
    const { models, weapons } = profileOf(scenario, unit);
    const fathers = models.filter((m) => m.champion).length;
    if (isCompanion(weapon)) return indices(fathers, 2 * fathers);
    const first = weapons.find((w) => !isCompanion(w))!;
    return weapon.id === first.id ? indices(0, fathers) : indices(2 * fathers, models.length);
  });
}

// ─── Shared ───────────────────────────────────────────────────────────────────────

/** `weapon` with `n` fewer Attacks; a fixed Attacks characteristic stays at 1 or more (I226). */
const fewerAttacks = (weapon: Weapon, n: number): Weapon => {
  const { n: dice, plus } = weapon.attacks;
  return {
    ...weapon,
    attacks: { ...weapon.attacks, plus: dice === 0 ? Math.max(1, plus - n) : plus - n },
  };
};

const isGrimmdronInfantry = (scenario: Scenario, unit: UnitState): boolean =>
  has(scenario, unit, GRIMMDRON, INFANTRY);

/** The friendly units an ability "wholly within 12\"" of `unit` can pick, itself included. */
const reachable = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  filter: (u: UnitState) => boolean,
): UnitState[] => [
  ...(filter(unit) ? [unit] : []),
  ...friendsNear(scenario, state, unit, HERO_AURA, filter),
];

/** An effect on one unit, chosen by its own hooks. */
const effectOn = (
  ctx: Ctx,
  source: UnitState,
  target: UnitState,
  id: string,
  name: string,
  expires: ActiveEffect['expires'],
  text: string,
  data?: ActiveEffect['data'],
): void => {
  lay(ctx, source, target.id, id, name, expires, data);
  note(ctx, `${name}: ${text}`);
};

/** The unit's marks kept until now, as a cost that can be paid. */
const canPayMark = (_sc: Scenario, _s: GameState, unit: UnitState): boolean => heldMarks(unit) > 0;

/** The army's units with `id` that reach `unit`: the ability counts once, however many do. */
const anyHolder = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  id: string,
  test: (holder: UnitState) => boolean,
): boolean => withAbility(scenario, state, player, id).some(test);

/** Fury of Grimnir and Relentless Wrath: a D6" move in the enemy movement phase (I726). */
function stalk(id: string, name: string): void {
  activated({
    id,
    name,
    phase: 'movement',
    turn: 'enemy',
    limit: 'armyTurn',
    can: (sc, s, unit) => isGrudging(sc, s, unit) && !inCombat(sc, s, unit),
    use: (ctx, unit) => {
      const { scenario, s } = ctx;
      const die = abilityRoll(ctx, unit.owner, name);
      const near = unitsOf(s, opponent(unit.owner))
        .filter((e) => !isFactionTerrainUnit(scenario, e))
        .map((e) => ({ unit: e.id, gap: unitDistance(scenario, unit, e) }))
        .sort((a, b) => a.gap - b.gap)[0];
      s.stack.push({
        t: 'place',
        unit: unit.id,
        reason: 'normal',
        allowance: die,
        dice: [die],
        extraMove: true,
        leaveCombat: true,
        ...(near ? { noFurtherFrom: near } : {}),
      });
    },
  });
}

/** Asks a question of the deployment phase as the first battle round starts (I712). */
const atDeployment = (id: string, ask1: (ctx: Ctx, unit: UnitState) => void): void => {
  HOOKS.startOfRound.push((ctx, player) => {
    const { scenario, s } = ctx;
    if (s.round !== 1) return;
    for (const unit of withAbility(scenario, s, player, id)) ask1(ctx, unit);
  });
};

// ─── KH6c: the Berzerkers ─────────────────────────────────────────────────────────

export const BERSERK_FURY_ID = 'dd46-fa2b-4e2a-425f';
export const WHIRLWIND_ID = '49a4-b378-9c61-e300';
export const DUTY_UNTO_DEATH_ID = 'c981-8fcb-77ce-0175';
export const FURY_OF_GRIMNIR_ID = 'b0d8-35e5-f3c0-0eb2';
export const CHOSEN_FURY_ID = '293d-b182-cd03-b142';
export const FJULS_RETINUE_ID = '92cf-c84d-383f-a7bb';
const DUTY_WARD = 5;

passive(BERSERK_FURY_ID, 'Berserk Fury', {
  slainDice: (unit, scenario, state) => ({
    dice: 1,
    on: isGrudging(scenario, state, unit) ? 5 : 6,
  }),
});
passive(CHOSEN_FURY_ID, 'Berserk Fury', { slainDice: () => ({ dice: 1, on: 5 }) });

passive(FJULS_RETINUE_ID, "Fjul's Retinue", {
  ignoresFirstDamage: (scenario, _state, unit) =>
    unit.models[0]?.alive === true &&
    abilitiesOf(scenario, unit).some((a) => a.id === FJULS_RETINUE_ID),
});

passive(WHIRLWIND_ID, 'Whirlwind of Destruction', {
  weaponFor: (unit, weapon, scenario, state) =>
    weapon.kind === 'melee' && isGrudging(scenario, state, unit) ? plusAttacks(weapon, 1) : weapon,
});

/** A Grimmdron Infantry Hero wholly within the combat range of `guard`. */
const guardedBy = (scenario: Scenario, guard: UnitState, hero: UnitState): boolean =>
  hero.owner === guard.owner &&
  hero.status === 'battlefield' &&
  has(scenario, hero, GRIMMDRON, INFANTRY, HERO) &&
  unitWhollyWithin(scenario, guard, hero, COMBAT_RANGE);

passive(DUTY_UNTO_DEATH_ID, 'Duty unto Death', {
  passiveGrants: (unit, scenario, state) =>
    unitsOf(state, unit.owner).some((u) => guardedBy(scenario, unit, u)) ? { ward: DUTY_WARD } : {},
  auraGrants: (source, unit, scenario) =>
    guardedBy(scenario, source, unit) ? { ward: DUTY_WARD } : {},
});

stalk(FURY_OF_GRIMNIR_ID, 'Fury of Grimnir');

// ─── KH6c: the Auric Hearthguard ──────────────────────────────────────────────────

export const FOCUSED_IRE_ID = 'bf8f-2a48-d2da-1503';
export const MOLTEN_ROCKBOLTS_ID = '9fac-26e2-72a9-3f4f';

whileGrudging(FOCUSED_IRE_ID, 'Focused Ire', 'hit', 'shoot');

activated(
  {
    id: MOLTEN_ROCKBOLTS_ID,
    name: 'Molten Rockbolts',
    phase: 'shooting',
    turn: 'any',
    limit: 'armyTurn',
    targets: shotThisTurn,
    use: (ctx, unit, target) =>
      effectOn(
        ctx,
        unit,
        target,
        MOLTEN_ROCKBOLTS_ID,
        'Molten Rockbolts',
        'startOfNextTurn',
        `-1 to hit rolls for ${target.name}'s attacks until your next turn.`,
      ),
  },
  {
    effectModifiers: (eff, sit) =>
      sit.attacker.id === eff.targetUnit
        ? [{ stat: 'hit', value: -1, source: 'Molten Rockbolts', appliesToCompanion: true }]
        : [],
  },
);

// ─── KH6c: the Vulkyn Flameseekers ────────────────────────────────────────────────

export const BLUNT_ID = 'c016-87b7-3d05-74b2';
export const DROTHMASTERS_ID = '4179-503c-2141-c5e9';
export const FIERY_DISPOSITION_ID = '570a-bade-ba41-75b0';
const BLUNTED_ATTACKS = 2;

/** An enemy Monster in combat with a unit of the effect's army that has the ability and a mark. */
const blunted = (
  eff: ActiveEffect,
  unit: UnitState,
  scenario: Scenario,
  state: GameState,
): boolean =>
  unit.owner !== eff.owner &&
  has(scenario, unit, MONSTER) &&
  anyHolder(
    scenario,
    state,
    eff.owner,
    BLUNT_ID,
    (h) => unitsWithin(scenario, h, unit, COMBAT_RANGE) && isGrudging(scenario, state, h),
  );

standing(BLUNT_ID, 'Blunt Their Horns and Fangs!', {
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    weapon.kind === 'melee' && isCompanion(weapon) && blunted(eff, unit, scenario, state)
      ? fewerAttacks(weapon, BLUNTED_ATTACKS)
      : weapon,
  effectAuraPreventsRampage: blunted,
});

activated(
  {
    id: DROTHMASTERS_ID,
    name: 'Drothmasters',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    targets: (sc, s, unit) => foesInCombat(sc, s, unit).filter((e) => has(sc, e, MONSTER)),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Drothmasters') < 3) return;
      effectOn(
        ctx,
        unit,
        target,
        DROTHMASTERS_ID,
        'Drothmasters',
        'turn',
        `-2 Damage to ${target.name}'s Companion melee weapons this turn.`,
      );
    },
  },
  {
    effectModifiers: (eff, sit) =>
      sit.mode === 'fight' && sit.attacker.id === eff.targetUnit && isCompanion(sit.weapon)
        ? [{ stat: 'damage', value: -2, source: 'Drothmasters', appliesToCompanion: true }]
        : [],
  },
);

const FIERY = 'Fiery Disposition';
const FIERY_KEY = 'khFiery';
const FIERY_EFFECTS = [
  { id: 'move', name: 'Vigour of the Ur-Salamander', text: (x: number) => `+${x}" Move` },
  { id: 'control', name: 'Fiery Determination', text: (x: number) => `+${x} to its control score` },
  { id: 'attacks', name: 'Kyndlewrath', text: (x: number) => `+${x} Attacks to its Emberteeth` },
];

activated(
  {
    id: FIERY_DISPOSITION_ID,
    name: FIERY,
    phase: 'hero',
    turn: 'your',
    limit: 'armyTurn',
    can: (_sc, s, unit) => hasRage(s, unit.owner),
    use: (ctx, unit) => {
      spendRage(ctx, unit.owner, FIERY);
      const x = ctx.s.players[unit.owner].furyLevel ?? 0;
      askEffect(
        ctx,
        unit.owner,
        FIERY_KEY,
        FIERY,
        'Pick 1 effect to last until the start of your next turn.',
        FIERY_EFFECTS.map((e) => ({ id: e.id, label: `${e.name}: ${e.text(x)}` })),
        { unit: unit.id, x },
      );
    },
  },
  {
    effectGrants: (eff) =>
      eff.data?.['kind'] === 'move' ? { moveBonus: Number(eff.data['x']) } : {},
    effectControlScoreBonus: (eff) =>
      eff.data?.['kind'] === 'control' ? Number(eff.data['x']) : 0,
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && eff.data?.['kind'] === 'attacks' && isCompanion(weapon)
        ? plusAttacks(weapon, Number(eff.data['x']))
        : weapon,
  },
);

ANSWERS.set(FIERY_KEY, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const picked = FIERY_EFFECTS.find((e) => e.id === ids[0])!;
  const x = Number(data['x']);
  effectOn(
    ctx,
    unit,
    unit,
    FIERY_DISPOSITION_ID,
    FIERY,
    'startOfNextTurn',
    `${picked.name}, ${picked.text(x)} until your next turn.`,
    { kind: picked.id, x },
  );
});

// ─── KH6c: the Grimhold Exile ─────────────────────────────────────────────────────

export const WRATHFUL_WANDERER_ID = 'ee4a-bbf7-9d7b-1b9b';
export const NEVER_OUTNUMBERED_ID = 'edfb-ab7b-4dbc-0df4';
export const RELENTLESS_WRATH_ID = 'a529-fec1-3b51-c121';
const WANDERER = 'Wrathful Wanderer';
const WANDERER_KEY = 'khWanderer';
const WANDERER_EDGE = 6;
const WANDERER_GAP = 9;
const ALONE_RANGE = 6;

passive(WRATHFUL_WANDERER_ID, WANDERER, { kind: 'activated' });
atDeployment(WRATHFUL_WANDERER_ID, (ctx, unit) => {
  if (usedThisBattle(ctx.s, unit.owner, WRATHFUL_WANDERER_ID)) return;
  ask(ctx, unit.owner, WANDERER_KEY, {
    title: WANDERER,
    prompt: `Set ${unit.name} up again, wholly within 6" of a battlefield edge and more than 9" from all enemy units?`,
    options: [
      { id: 'yes', label: 'Set it up again' },
      { id: 'no', label: 'Leave it where it is' },
    ],
    min: 1,
    max: 1,
    defaults: ['no'],
    data: { unit: unit.id },
  });
});
ANSWERS.set(WANDERER_KEY, (ctx, player, ids, data) => {
  if (ids[0] !== 'yes' || usedThisBattle(ctx.s, player, WRATHFUL_WANDERER_ID)) return;
  markUsedThisBattle(ctx.s, player, WRATHFUL_WANDERER_ID);
  ctx.s.stack.push({
    t: 'place',
    unit: String(data['unit']),
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: WANDERER_GAP,
    relocate: { kind: 'edge', reach: WANDERER_EDGE },
  });
});
/** It was set up in the deployment phase, so it can still move in the first turn. */
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (s.round !== 1 || !usedThisBattle(s, player, WRATHFUL_WANDERER_ID)) return;
  for (const ev of ctx.events) {
    if (ev.t !== 'moved' || ev.kind !== 'relocate') continue;
    const unit = s.units[ev.unit]!;
    if (
      unit.owner === player &&
      abilitiesOf(scenario, unit).some((a) => a.id === WRATHFUL_WANDERER_ID)
    ) {
      unit.setUpThisTurn = false;
    }
  }
});

passive(NEVER_OUTNUMBERED_ID, 'Alone but Never Outnumbered', {
  passiveGrants: (unit, scenario, state) =>
    unit.status === 'battlefield' && isAlone(scenario, state, unit, ALONE_RANGE)
      ? { keywords: ['STRIKE-FIRST'] }
      : {},
});

stalk(RELENTLESS_WRATH_ID, 'Relentless Wrath');

// ─── KH6d: the Auric Flamekeeper ──────────────────────────────────────────────────

export const FIRE_FUELLED_ID = '0277-ee19-a0d2-d50c';
export const RELIGHT_ID = '62a4-251c-e11e-bbcb';
export const MASTERFLAME_ID = '248c-6c85-a8b3-f3f0';
const MASTERFLAME = 'Masterflame Rune';
const MASTERFLAME_KEY = 'khMasterflame';
const RELIGHT_RANGE = 6;
const MASTERFLAMES = [
  { id: 'grit', name: "Grimnir's Grit", text: 'Ward (5+)' },
  { id: 'resolve', name: "Grimnir's Resolve", text: 're-roll its charge rolls' },
  { id: 'vengeance', name: "Grimnir's Vengeance", text: '+1 Damage to its melee weapons' },
];

passive(FIRE_FUELLED_ID, 'Fire-fuelled Anger');
passive(RELIGHT_ID, 'Relight the Fire');

/** Friendly units near where `gone` stood when it was destroyed. */
const nearTheFallen = (
  ctx: Ctx,
  gone: UnitState,
  near: UnitState,
  range: number,
  filter: (u: UnitState) => boolean,
): UnitState[] =>
  khazaliteUnits(ctx.scenario, ctx.s, gone.owner).filter(
    (u) => filter(u) && unitsWithin(ctx.scenario, standingAgain(near), u, range),
  );

/** `unit` as it stood, every model on its feet: a destroyed unit keeps its models' places. */
const standingAgain = (unit: UnitState): UnitState => ({
  ...unit,
  status: 'battlefield',
  models: unit.models.map((m) => ({ ...m, alive: true })),
});

WHEN_DESTROYED.set(RELIGHT_ID, (ctx, unit) => {
  for (const u of nearTheFallen(ctx, unit, unit, RELIGHT_RANGE, (x) =>
    has(ctx.scenario, x, GRIMMDRON),
  )) {
    giveMark(ctx, u, 'Relight the Fire');
  }
});

/** The friendly Khazalite Holds units destroyed so far this battle. */
export const lostUnits = (scenario: Scenario, state: GameState, player: PlayerId): number =>
  Object.values(state.units).filter(
    (u) => u.owner === player && u.status === 'destroyed' && isArmyUnit(scenario, u),
  ).length;

activated(
  {
    id: MASTERFLAME_ID,
    name: MASTERFLAME,
    phase: 'hero',
    turn: 'your',
    limit: 'armyTurn',
    targets: (sc, s, unit) => reachable(sc, s, unit, (u) => isGrimmdronInfantry(sc, u)),
    use: (ctx, unit, target) => {
      const { scenario, s } = ctx;
      const anger =
        abilitiesOf(scenario, unit).some((a) => a.id === FIRE_FUELLED_ID) &&
        isGrudging(scenario, s, unit);
      const roll = Math.max(1, abilityRoll(ctx, unit.owner, MASTERFLAME) - (anger ? 2 : 0));
      if (roll > Math.max(1, lostUnits(scenario, s, unit.owner))) {
        note(ctx, `${MASTERFLAME}: the rune stays dark.`);
        return;
      }
      askEffect(
        ctx,
        unit.owner,
        MASTERFLAME_KEY,
        MASTERFLAME,
        `Pick 1 effect on ${target.name} until the start of your next turn.`,
        MASTERFLAMES.map((m) => ({ id: m.id, label: `${m.name}: ${m.text}` })),
        { unit: unit.id, target: target.id },
      );
    },
  },
  {
    effectGrants: (eff) =>
      eff.data?.['kind'] === 'grit'
        ? { ward: 5 }
        : eff.data?.['kind'] === 'resolve'
          ? { chargeReroll: MASTERFLAME }
          : {},
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit &&
      eff.data?.['kind'] === 'vengeance' &&
      weapon.kind === 'melee' &&
      !isCompanion(weapon)
        ? plusDamage(weapon, 1)
        : weapon,
  },
);

ANSWERS.set(MASTERFLAME_KEY, (ctx, _player, ids, data) => {
  const picked = MASTERFLAMES.find((m) => m.id === ids[0])!;
  const target = ctx.s.units[String(data['target'])]!;
  effectOn(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    target,
    MASTERFLAME_ID,
    MASTERFLAME,
    'startOfNextTurn',
    `${picked.name} on ${target.name}, ${picked.text} until your next turn.`,
    { kind: picked.id },
  );
});

// ─── KH6d: the Auric Runeson ──────────────────────────────────────────────────────

export const FEARLESS_CHARGE_ID = 'bdff-c0b5-9b20-d84f';
export const DAUNTLESS_ASSAULT_ID = 'e94f-9e58-3cf5-bc5e';

// The best Runeson in reach counts: two do not add up (I708).
standing(FEARLESS_CHARGE_ID, 'Fearless Charge', {
  effectAuraGrants: (eff, unit, scenario, state) => {
    if (unit.owner !== eff.owner || state.phase !== 'charge') return {};
    if (!isKhazalite(scenario, unit) || !has(scenario, unit, INFANTRY)) return {};
    const near = withAbility(scenario, state, eff.owner, FEARLESS_CHARGE_ID).filter((h) =>
      underAura(scenario, h, unit, HERO_AURA),
    );
    if (near.length === 0) return {};
    return { chargeRollModifier: near.some((h) => isGrudging(scenario, state, h)) ? 2 : 1 };
  },
});

shoulderToShoulder({
  id: DAUNTLESS_ASSAULT_ID,
  name: 'Dauntless Assault',
  keyword: GRIMMDRON,
  oncePerTurn: false,
});

// ─── KH6d: the Auric Runefather ───────────────────────────────────────────────────

export const ROYAL_RETINUE_ID = 'bd10-4cd6-0321-9e06';
export const COMMANDING_PRESENCE_ID = '3db7-8f95-1912-ac91';
const RETINUE = 'Royal Retinue';
const RETINUE_KEY = 'khRetinue';
const RETINUE_RANGE = 6;
const RETINUE_WARD = 4;

/** The royal retinue is wholly within 6" of its Runefather, both on the battlefield. */
const retinueNear = (eff: ActiveEffect, scenario: Scenario, state: GameState): boolean => {
  const father = state.units[eff.sourceUnit];
  const retinue = state.units[eff.targetUnit];
  return (
    father?.status === 'battlefield' &&
    retinue?.status === 'battlefield' &&
    unitWhollyWithin(scenario, father, retinue, RETINUE_RANGE)
  );
};

passive(ROYAL_RETINUE_ID, RETINUE, {
  kind: 'activated',
  effectModifiers: (eff, sit, scenario, state) =>
    sit.attacker.id === eff.targetUnit && retinueNear(eff, scenario, state)
      ? [{ stat: 'hit', value: 1, source: RETINUE }]
      : [],
  passiveGrants: (unit, scenario, state) =>
    (state.effects ?? []).some(
      (e) =>
        e.id === ROYAL_RETINUE_ID && e.sourceUnit === unit.id && retinueNear(e, scenario, state),
    )
      ? { ward: RETINUE_WARD }
      : {},
  effectGrants: (eff, _unit, scenario, state) => {
    const father = state.units[eff.sourceUnit];
    return father &&
      retinueNear(eff, scenario, state) &&
      abilitiesOf(scenario, father).some((a) => a.id === COMMANDING_PRESENCE_ID) &&
      isGrudging(scenario, state, father)
      ? { ward: RETINUE_WARD }
      : {};
  },
});
passive(COMMANDING_PRESENCE_ID, 'Commanding Presence');

HOOKS.startOfRound.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (s.round !== 1) return;
  const pairs = withAbility(scenario, s, player, ROYAL_RETINUE_ID).flatMap((father) =>
    friendsNear(
      scenario,
      s,
      father,
      Infinity,
      (u) =>
        isGrimmdronInfantry(scenario, u) &&
        !has(scenario, u, HERO) &&
        unitsWithin(scenario, father, u, COMBAT_RANGE),
    ).map((u) => ({ id: `${father.id}>${u.id}`, label: `${u.name} for ${father.name}` })),
  );
  if (pairs.length === 0) return;
  ask(ctx, player, RETINUE_KEY, {
    title: RETINUE,
    prompt:
      'Pick the royal retinue for the battle. Wholly within 6" of the Runefather, it adds 1 to hit rolls and he has Ward (4+).',
    options: pairs,
    min: 0,
    max: 1,
    defaults: [pairs[0]!.id],
  });
});
ANSWERS.set(RETINUE_KEY, (ctx, _player, ids) => {
  if (!ids[0]) return;
  const [father, retinue] = ids[0].split('>') as [string, string];
  const unit = ctx.s.units[retinue]!;
  effectOn(
    ctx,
    ctx.s.units[father]!,
    unit,
    ROYAL_RETINUE_ID,
    RETINUE,
    'battle',
    `${unit.name} is the royal retinue.`,
  );
});

// ─── KH6d: the Auric Runemaster ───────────────────────────────────────────────────

export const HIGH_PRIEST_ID = 'c6dd-9538-6a32-6caf';
export const MASTER_OF_RUNES_ID = '76ea-5105-5f92-b035';

passive(HIGH_PRIEST_ID, 'High Priest of the Zharrgrim');
HOOKS.afterAction.push((ctx, player) => {
  for (const ev of ctx.events) {
    if (ev.t !== 'chant' || !ev.answered) continue;
    const unit = ctx.s.units[ev.unit]!;
    if (unit.owner !== player || unit.status !== 'battlefield') continue;
    if (!abilitiesOf(ctx.scenario, unit).some((a) => a.id === HIGH_PRIEST_ID)) continue;
    if (abilityRoll(ctx, player, 'High Priest of the Zharrgrim') >= 5) {
      giveMark(ctx, unit, 'High Priest of the Zharrgrim');
    }
  }
});

activated(
  {
    id: MASTER_OF_RUNES_ID,
    name: 'Master of the Runes',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    can: canPayMark,
    use: (ctx, unit) => {
      removeMark(ctx, unit, 'Master of the Runes');
      effectOn(
        ctx,
        unit,
        unit,
        MASTER_OF_RUNES_ID,
        'Master of the Runes',
        'turn',
        '+1 to save rolls for Grimmdron Infantry wholly within 12" this turn.',
      );
    },
  },
  {
    effectModifiers: (eff, sit, scenario, state) =>
      sit.target.owner === eff.owner &&
      isGrimmdronInfantry(scenario, sit.target) &&
      nearSource(eff, sit.target, scenario, state, HERO_AURA)
        ? [{ stat: 'save', value: 1, source: 'Master of the Runes' }]
        : [],
  },
);

// ─── KH6d: the Battlesmith ────────────────────────────────────────────────────────

export const ICON_OF_GRIMNIR_ID = '584c-239c-7827-9917';
export const BARD_OF_THE_LODGE_ID = '6ede-4330-7744-88e4';
const ICON_CONTROL = 3;
const BARD_ROLLS = 3;

standing(ICON_OF_GRIMNIR_ID, 'Icon of Grimnir', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    has(scenario, unit, GRIMMDRON) &&
    anyHolder(scenario, state, eff.owner, ICON_OF_GRIMNIR_ID, (h) =>
      underAura(scenario, h, unit, HERO_AURA),
    )
      ? { ignoreNegativeControlScore: true }
      : {},
  effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    has(scenario, unit, GRIMMDRON) &&
    anyHolder(
      scenario,
      state,
      eff.owner,
      ICON_OF_GRIMNIR_ID,
      (h) => underAura(scenario, h, unit, HERO_AURA) && isGrudging(scenario, state, h),
    )
      ? ICON_CONTROL
      : 0,
});

passive(BARD_OF_THE_LODGE_ID, 'Bard of the Lodge', {
  auraGrants: (source, unit, scenario) =>
    unit.owner === source.owner &&
    has(scenario, unit, GRIMMDRON) &&
    underAura(scenario, source, unit, HERO_AURA)
      ? { extraRallyRolls: BARD_ROLLS }
      : {},
});

// ─── KH6d: the Doomseeker ─────────────────────────────────────────────────────────

export const RUNIC_POWER_ID = 'bcaf-b5e9-a0ed-7029';
export const OATHBOUND_ID = '9ee5-34c9-0bd9-056a';
const OATHBOUND = 'Oathbound';
const OATHBOUND_KEY = 'khOathbound';
const OATHBOUND_RANGE = 12;

passive(RUNIC_POWER_ID, 'Runic Power', {
  weaponFor: (unit, weapon) =>
    weapon.kind === 'melee' ? plusDamage(weapon, Math.min(2, unit.damage)) : weapon,
});

passive(OATHBOUND_ID, OATHBOUND, {
  kind: 'activated',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.sourceUnit && sit.target.id === eff.targetUnit
      ? [
          { stat: 'hit', value: 1, source: OATHBOUND },
          { stat: 'wound', value: 1, source: OATHBOUND },
        ]
      : [],
});
atDeployment(OATHBOUND_ID, (ctx, unit) => {
  const { scenario, s } = ctx;
  if (usedThisBattle(s, unit.owner, OATHBOUND_ID)) return;
  const foes = s.unitOrder
    .map((id) => s.units[id]!)
    .filter((u) => u.owner !== unit.owner && u.status !== 'destroyed' && isArmyUnit(scenario, u))
    .sort((a, b) => (profileOf(scenario, b).points ?? 0) - (profileOf(scenario, a).points ?? 0));
  if (foes.length === 0) return;
  ask(ctx, unit.owner, OATHBOUND_KEY, {
    title: OATHBOUND,
    prompt: `Pick ${unit.name}'s quarry: +1 to hit and wound rolls for its attacks against that unit.`,
    options: unitChoices(foes),
    min: 0,
    max: 1,
    units: true,
    defaults: [foes[0]!.id],
    data: { unit: unit.id },
  });
});
ANSWERS.set(OATHBOUND_KEY, (ctx, player, ids, data) => {
  if (!ids[0] || usedThisBattle(ctx.s, player, OATHBOUND_ID)) return;
  markUsedThisBattle(ctx.s, player, OATHBOUND_ID);
  const unit = ctx.s.units[String(data['unit'])]!;
  const quarry = ctx.s.units[ids[0]]!;
  effectOn(
    ctx,
    unit,
    quarry,
    OATHBOUND_ID,
    OATHBOUND,
    'battle',
    `${quarry.name} is ${unit.name}'s quarry.`,
  );
});
WHEN_DESTROYED.set(OATHBOUND_ID, (ctx, unit) => {
  const oath = (ctx.s.effects ?? []).find((e) => e.id === OATHBOUND_ID && e.sourceUnit === unit.id);
  const quarry = oath ? ctx.s.units[oath.targetUnit] : undefined;
  if (quarry?.status !== 'battlefield') return;
  if (!unitsWithin(ctx.scenario, standingAgain(unit), quarry, COMBAT_RANGE)) return;
  for (const u of nearTheFallen(ctx, unit, quarry, OATHBOUND_RANGE, (x) =>
    has(ctx.scenario, x, GRIMMDRON),
  )) {
    giveMark(ctx, u, OATHBOUND);
  }
});

// ─── KH6d: the Grimwrath Berzerker ────────────────────────────────────────────────

export const GRIMWRATH_OATHS_ID = '1f53-016c-e39e-d3ed';
export const BATTLE_FURY_ID = '3dda-c01e-4b62-5887';
const OATHS = 'Grimwrath Oaths';
const OATHS_KEY = 'khOaths';
const OATHS_RANGE = 6;

passive(GRIMWRATH_OATHS_ID, OATHS, { kind: 'activated' });

/** Remembers the Berzerkers near each friendly Grimmdron unit as it is destroyed. */
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'damage' || !ev.destroyed) continue;
    const gone = s.units[ev.unit];
    if (gone?.owner !== player || !has(scenario, gone, GRIMMDRON)) continue;
    const st = stateOf(s, player);
    const key = turnKey(s);
    const near = withAbility(scenario, s, player, GRIMWRATH_OATHS_ID).filter((h) =>
      unitsWithin(scenario, h, standingAgain(gone), OATHS_RANGE),
    );
    let ids = st.oaths?.turn === key ? st.oaths.ids : [];
    for (const h of near) ids = addTo(ids, h.id);
    if (ids.length > 0) st.oaths = { turn: key, ids };
  }
});

HOOKS.turnEndChoices.push((ctx, player) => {
  const { s } = ctx;
  const oaths = readState(s, player).oaths;
  if (oaths?.turn !== turnKey(s)) return;
  const able = oaths.ids.map((id) => s.units[id]!).filter((u) => u.status === 'battlefield');
  if (able.length === 0) return;
  ask(ctx, player, OATHS_KEY, {
    title: OATHS,
    prompt: 'A friendly Grimmdron unit was destroyed nearby: give 1 grudge mark?',
    options: unitChoices(able),
    min: 0,
    max: 1,
    units: true,
    defaults: [able[0]!.id],
  });
});
ANSWERS.set(OATHS_KEY, (ctx, _player, ids) => {
  if (ids[0]) giveMark(ctx, ctx.s.units[ids[0]]!, OATHS);
});

const BATTLE_FURY_LAST = part(BATTLE_FURY_ID, 'last', 'Battle-fury (Strike-last)', {
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});
activated({
  id: BATTLE_FURY_ID,
  name: 'Battle-fury',
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  can: (sc, s, unit) => canPayMark(sc, s, unit) && inCombat(sc, s, unit),
  use: (ctx, unit) => {
    removeMark(ctx, unit, 'Battle-fury');
    effectOn(
      ctx,
      unit,
      unit,
      BATTLE_FURY_ID,
      'Battle-fury',
      'phase',
      `${unit.name} can fight twice this phase.`,
    );
  },
});
FIGHT_DONE.push((ctx, _player, unit) => {
  const { s } = ctx;
  if (s.phase !== 'combat' || unit.status !== 'battlefield') return;
  if (!effectsOnUnit(s, unit.id).some((e) => e.id === BATTLE_FURY_ID)) return;
  s.effects = (s.effects ?? []).filter((e) => e.id !== BATTLE_FURY_ID || e.targetUnit !== unit.id);
  unit.fought = false;
  effectOn(
    ctx,
    unit,
    unit,
    BATTLE_FURY_LAST,
    'Battle-fury',
    'phase',
    `${unit.name} can fight again this phase, with Strike-last.`,
  );
});

// ─── KH6d: Ormyr and Ashtongue ────────────────────────────────────────────────────

export const VULCATRIXS_FURY_ID = '5009-7584-9a6e-acc3';
export const DROTHMASTER_AT_HEART_ID = '07ea-1de9-417a-3f48';
export const SMOKE_AND_ASH_ID = '5999-0c49-ca4c-f481';
const SMOKE_SIGHT = 6;
const SMOKE_RANGE = 9;

standing(VULCATRIXS_FURY_ID, "Vulcatrix's Fury", {
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner &&
    isCompanion(weapon) &&
    isKhazalite(scenario, unit) &&
    anyHolder(
      scenario,
      state,
      eff.owner,
      VULCATRIXS_FURY_ID,
      (h) => underAura(scenario, h, unit, HERO_AURA) && isGrudging(scenario, state, h),
    )
      ? plusAttacks(weapon, 1)
      : weapon,
});

const isFlameseekers = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).name.startsWith('Vulkyn Flameseekers');

activated(
  {
    id: DROTHMASTER_AT_HEART_ID,
    name: 'Drothmaster at Heart',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    targets: (sc, s, unit) =>
      reachable(sc, s, unit, (u) => isFlameseekers(sc, u) || has(sc, u, GRIMMDRON, MONSTER)),
    use: (ctx, unit, target) => {
      const infantry = isFlameseekers(ctx.scenario, target);
      effectOn(
        ctx,
        unit,
        target,
        DROTHMASTER_AT_HEART_ID,
        'Drothmaster at Heart',
        'startOfNextTurn',
        infantry
          ? `${target.name} ignores negative modifiers to hit and wound in combat and to its control score.`
          : `+1 to hit rolls for ${target.name}'s Companion weapons.`,
        { infantry },
      );
    },
  },
  {
    effectGrants: (eff) =>
      eff.data?.['infantry'] === true
        ? { ignoreNegativeCombatHitWound: true, ignoreNegativeControlScore: true }
        : {},
    effectModifiers: (eff, sit) =>
      eff.data?.['infantry'] === false &&
      sit.attacker.id === eff.targetUnit &&
      isCompanion(sit.weapon)
        ? [{ stat: 'hit', value: 1, source: 'Drothmaster at Heart', appliesToCompanion: true }]
        : [],
  },
);

activated(
  {
    id: SMOKE_AND_ASH_ID,
    name: 'Smoke and Ash',
    phase: 'shooting',
    turn: 'your',
    limit: 'unitTurn',
    can: (_sc, _s, unit) => unit.models[ASHTONGUE]?.alive === true,
    targets: (sc, s, unit) => foesNear(sc, s, unit, SMOKE_RANGE),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Smoke and Ash') < 3) return;
      effectOn(
        ctx,
        unit,
        target,
        SMOKE_AND_ASH_ID,
        'Smoke and Ash',
        'startOfNextTurn',
        `${target.name} sees nothing more than 6" away until your next turn.`,
      );
    },
  },
  {
    effectAuraHidesUnit: (eff, attacker, target, scenario) =>
      attacker.id === eff.targetUnit && !unitsWithin(scenario, attacker, target, SMOKE_SIGHT),
  },
);

// ─── KH6e: the Magmadroths ────────────────────────────────────────────────────────

export const WARRIOR_KINGS_ID = 'cf4c-fa5b-4de6-d7b8';
export const RAGING_INFERNO_ID = '1f23-5a5f-4eb0-4dd6';
export const RUNIC_EMPOWERMENT_ID = 'e89b-36e7-1f65-8ff1';
export const LASHING_TAIL_ID = '76df-fcd7-4867-63c8';
export const PACKDROTH_ID = '0d0b-192c-89fe-15d9';
export const CALAMITOUS_CRASH_ID = 'c348-537a-2eae-f904';
export const FIRE_BLOOD_ID = '00ad-f195-2c54-6f8a';
export const SEEING_RED_ID = '84f8-3464-54eb-80ef';
export const VOLCANIC_BLOOD_IDS = [
  'ba56-25f9-f400-8bd2',
  '35be-f798-d2ec-5021',
  'd310-571d-ec8e-0554',
  '29fd-d9d1-fbb5-4777',
];
export const MAGMADROTH_DAMAGED: readonly [string, string][] = [
  ['a639-ae9a-e13c-8aa8', "Magmadroth's Maw, Claws and Horns"],
  ['6894-a125-ad09-3624', "Magmadroth's Maw, Claws and Horns"],
  ['15b2-1dd7-ab77-9885', "Magmadroth's Maw, Claws and Horns"],
  ['f9ef-6906-3fe8-27d8', "Magmadroth's Claws and Horns"],
];
const MAGMADROTH_FATHER = 'Auric Runefather on Magmadroth';

for (const [id, weapon] of MAGMADROTH_DAMAGED) battleDamaged(id, weapon);

for (const id of VOLCANIC_BLOOD_IDS) {
  passive(id, 'Volcanic Blood', {
    saveRollsHurt: (ctx, unit, dice) => {
      const ones = dice.filter((d) => d === 1).length;
      if (!hasIchor(ctx.s, unit)) return ones;
      let total = 0;
      for (let i = 0; i < ones; i++) total += rollD3(ctx, unit.owner, 'Volcanic Blood (Ichor)');
      return total;
    },
  });
}

activated(
  {
    id: WARRIOR_KINGS_ID,
    name: 'Warrior-kings',
    phase: 'combat',
    turn: 'your',
    limit: 'armyBattle',
    use: (ctx, unit) => {
      const all = isGrudging(ctx.scenario, ctx.s, unit);
      effectOn(
        ctx,
        unit,
        unit,
        WARRIOR_KINGS_ID,
        'Warrior-kings',
        'turn',
        `+1 Attacks to melee weapons of Grimmdron units${all ? ' and Kromdron Infantry' : ''} wholly within 12" this turn.`,
        { all },
      );
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon, scenario, state) =>
      unit.owner === eff.owner &&
      weapon.kind === 'melee' &&
      !isCompanion(weapon) &&
      (has(scenario, unit, GRIMMDRON) ||
        (eff.data?.['all'] === true && has(scenario, unit, KROMDRON, INFANTRY))) &&
      nearSource(eff, unit, scenario, state, HERO_AURA)
        ? plusAttacks(weapon, 1)
        : weapon,
  },
);

activated(
  {
    id: RAGING_INFERNO_ID,
    name: 'Raging Inferno',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    targets: foesToStrike,
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Raging Inferno') < 3) return;
      effectOn(
        ctx,
        unit,
        target,
        RAGING_INFERNO_ID,
        'Raging Inferno',
        'turn',
        `-1 to save rolls for ${target.name} this turn.`,
      );
    },
  },
  {
    effectModifiers: (eff, sit) =>
      sit.target.id === eff.targetUnit
        ? [{ stat: 'save', value: -1, source: 'Raging Inferno', appliesToCompanion: true }]
        : [],
  },
);

activated(
  {
    id: RUNIC_EMPOWERMENT_ID,
    name: 'Runic Empowerment',
    phase: 'hero',
    turn: 'your',
    limit: 'armyTurn',
    targets: (sc, s, unit) => {
      const any = isGrudging(sc, s, unit);
      return reachable(sc, s, unit, (u) => any || has(sc, u, GRIMMDRON));
    },
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Runic Empowerment') < 3) return;
      effectOn(
        ctx,
        unit,
        target,
        RUNIC_EMPOWERMENT_ID,
        'Runic Empowerment',
        'turn',
        `+1 to wound rolls for ${target.name}'s combat attacks this turn.`,
      );
    },
  },
  {
    effectModifiers: (eff, sit) =>
      sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
        ? [{ stat: 'wound', value: 1, source: 'Runic Empowerment' }]
        : [],
  },
);

activated({
  id: LASHING_TAIL_ID,
  name: 'Lashing Tail',
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  targets: foesToStrike,
  use: (ctx, unit, target) => {
    const dice = roll2D6(ctx);
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Lashing Tail', dice });
    if (dice[0] + dice[1] > aliveCount(target)) return;
    const n = rollD3(ctx, unit.owner, 'Lashing Tail (D3+3)') + 3;
    inflictMortalDamage(ctx, target, n, 'Lashing Tail');
  },
});

activated({
  id: CALAMITOUS_CRASH_ID,
  name: 'Calamitous Crash',
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  targets: foesToStrike,
  use: (ctx, unit, target) => {
    if (abilityRoll(ctx, unit.owner, 'Calamitous Crash') < 3) return;
    const dice = d6s(ctx, aliveCount(target));
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Calamitous Crash', dice });
    const n = dice.filter((d) => d >= 5).length;
    if (n > 0) inflictMortalDamage(ctx, target, n, 'Calamitous Crash');
  },
});

const PACKED = part(PACKDROTH_ID, 'carried', 'Packdroth (carried)', {
  effectGrants: () => ({ cannotCharge: true }),
});
carries({
  id: PACKDROTH_ID,
  name: 'Packdroth',
  keyword: GRIMMDRON,
  gap: 'maw',
  after: (ctx, hero, unit) => {
    if (isGrudging(ctx.scenario, ctx.s, hero)) return;
    effectOn(
      ctx,
      hero,
      unit,
      PACKED,
      'Packdroth',
      'turn',
      `${unit.name} cannot use Charge abilities this turn.`,
    );
  },
});

// Fire, Blood and Vengeance: the Runefather is picked as the first battle round starts (I712).

const VENGEANCE = 'Fire, Blood and Vengeance';
const VENGEANCE_KEY = 'khVengeance';

passive(FIRE_BLOOD_ID, VENGEANCE, {
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon, scenario, state) => {
    if (unit.id !== eff.sourceUnit || weapon.kind !== 'melee') return weapon;
    const father = state.units[eff.targetUnit];
    const wronged =
      father !== undefined &&
      (father.status === 'destroyed' ||
        father.damage > 0 ||
        (father.status === 'battlefield' && inCombat(scenario, state, father)));
    return wronged ? plusDamage(weapon, 1) : weapon;
  },
});
atDeployment(FIRE_BLOOD_ID, (ctx, unit) => {
  const { scenario, s } = ctx;
  const fathers = khazaliteUnits(scenario, s, unit.owner).filter(
    (u) => profileOf(scenario, u).name === MAGMADROTH_FATHER,
  );
  if (fathers.length === 0) return;
  ask(ctx, unit.owner, VENGEANCE_KEY, {
    title: VENGEANCE,
    prompt: `Pick ${unit.name}'s Runefather: +1 Damage to its melee weapons while he is in combat, damaged or destroyed.`,
    options: unitChoices(fathers),
    min: 0,
    max: 1,
    units: true,
    defaults: [fathers[0]!.id],
    data: { unit: unit.id },
  });
});
ANSWERS.set(VENGEANCE_KEY, (ctx, _player, ids, data) => {
  if (!ids[0]) return;
  const father = ctx.s.units[ids[0]]!;
  effectOn(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    father,
    FIRE_BLOOD_ID,
    VENGEANCE,
    'battle',
    `${father.name} is watched over.`,
  );
});

const SEEING_RED = 'Seeing Red';
const RED_KEY = 'khSeeingRed';

activated(
  {
    id: SEEING_RED_ID,
    name: SEEING_RED,
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    can: (_sc, s, unit) => hasRage(s, unit.owner),
    use: (ctx, unit) => {
      spendRage(ctx, unit.owner, SEEING_RED);
      const x = ctx.s.players[unit.owner].furyLevel ?? 0;
      askEffect(
        ctx,
        unit.owner,
        RED_KEY,
        SEEING_RED,
        'Pick 1 effect.',
        [
          { id: 'ire', label: 'Channelled Ire: +1 Attacks to its Companion melee weapons' },
          { id: 'release', label: `Cathartic Release: ${x} dice, Heal (1) for each 4+` },
          { id: 'shield', label: 'Shield of Anger: Ward (5+)' },
        ],
        { unit: unit.id, x },
      );
    },
  },
  {
    effectGrants: (eff) => (eff.data?.['kind'] === 'shield' ? { ward: 5 } : {}),
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit &&
      eff.data?.['kind'] === 'ire' &&
      weapon.kind === 'melee' &&
      isCompanion(weapon)
        ? plusAttacks(weapon, 1)
        : weapon,
  },
);
ANSWERS.set(RED_KEY, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  if (ids[0] === 'release') {
    const dice = d6s(ctx, Number(data['x']));
    ctx.events.push({ t: 'roll', player, label: 'Cathartic Release', dice });
    const n = dice.filter((d) => d >= 4).length;
    if (n > 0) healUnit(ctx, unit, n, 'Cathartic Release');
    return;
  }
  const kind = ids[0]!;
  effectOn(
    ctx,
    unit,
    unit,
    SEEING_RED_ID,
    SEEING_RED,
    'turn',
    kind === 'ire'
      ? `+1 Attacks to ${unit.name}'s Companion melee weapons this turn.`
      : `${unit.name} has Ward (5+) this turn.`,
    { kind },
  );
});
