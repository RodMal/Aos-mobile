/**
 * Ironjawz: the battle traits, the Bossrokk Tower, the battle formations and the enhancements.
 * Readings are I1150 onward (`docs/rulings/I1150-I1199.md`).
 */
import type { Weapon } from '../../data/profile.js';
import { unitGrants } from '../../engine/abilities/effects.js';
import { rollD3, type Ctx } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import {
  COMBAT_RANGE,
  enemiesInCombat,
  enemiesOrTerrainWithin,
  inCombat,
  profileOf,
  unitsWithin,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import {
  armyHas,
  carriers,
  dullPower,
  isWarscroll,
  isWizard,
  layTurn,
  moveDistance,
  pushMove,
} from './factionCore.js';
import { mortalOn } from './idoneth.js';
import {
  activated,
  ANSWERS,
  ask,
  carries,
  chargeRollOf,
  FIGHT_DECLARED,
  HERO,
  HOOKS,
  inAura,
  INFANTRY,
  IRONJAWZ,
  IRONJAWZ_CORE,
  isIronjawz,
  isPriest,
  jawzUnits,
  jawzWith,
  MAW_GRUNTA,
  passive,
  plusRend,
  readState,
  standing,
  stateOf,
} from './ironjawzCore.js';
import { has, isArmyUnit, isCompanion, lay, note, plusAttacks, turnKey } from './khazaliteCore.js';
import { abilityRoll, foesNear, part } from './khazaliteWarscrolls.js';
import { fewerAttacks } from './lumineth.js';
import { byPoints, isOwnMelee } from './nighthaunt.js';
import { addKragnos, addShoutyBoss } from './warclans.js';

const AURA = 12;
const WAAAGH_AURA = 18;

addKragnos(IRONJAWZ_CORE);

// ─── IJ4: battle traits ───────────────────────────────────────────────────────────

export const WAAAGH_ID = '618e-f241-f5d4-a04b';
export const MIGHTY_DESTROYERS_ID = 'a85a-85d4-514a-44a3';
export const HORN_ID = 'fa5b-e552-8790-76e7';
export const VOICE_OF_GORK_ID = 'e1e8-a426-8ad3-64a2';
/** Get In There And Wallop 'Em! marks the unit that Mighty Destroyers can also pick. */
export const SECOND_TARGET = 'c29b-21ae-4345-b102:second';
const SECOND_KEY = 'ijSecond';
const DESTROYERS_MOVE = 3;

/** `unit` is a friendly Ironjawz unit wholly within 18" of the target of an effect still standing. */
const near18 = (
  scenario: Scenario,
  state: GameState,
  eff: { owner: PlayerId; targetUnit: string },
  unit: UnitState,
): boolean =>
  unit.owner === eff.owner && inAura(scenario, state.units[eff.targetUnit]!, unit, WAAAGH_AURA);

/** Reactions to a Waaagh! being declared (Voice of Gork), each asked of its player. */
export const WHEN_WAAAGH: ((ctx: Ctx, player: PlayerId) => void)[] = [];

const waaaghed = (state: GameState, player: PlayerId): string[] =>
  readState(state, player).waaaghed ?? [];

activated(
  {
    id: WAAAGH_ID,
    name: 'Ironjawz Waaagh!',
    phase: 'charge',
    turn: 'your',
    limit: 'armyTurn',
    users: (scenario, state, player) =>
      jawzWith(scenario, state, player, HERO).filter(
        (u) => !waaaghed(state, player).includes(u.id),
      ),
    use: (ctx, unit) => {
      stateOf(ctx.s, unit.owner).waaaghed = [...waaaghed(ctx.s, unit.owner), unit.id];
      layTurn(ctx, unit, unit, WAAAGH_ID, 'Ironjawz Waaagh!');
      note(
        ctx,
        `Ironjawz Waaagh!: +1 to charge rolls and +1 Attacks in combat wholly within 18" of ${unit.name} this turn.`,
      );
      if (carries(ctx.scenario, ctx.s, unit, HORN_ID)) {
        layTurn(ctx, unit, unit, HORN_ID, 'Horn of Shattatusk');
        note(ctx, `Horn of Shattatusk: +1 Attacks for Companion weapons there too.`);
      }
      for (const react of WHEN_WAAAGH) react(ctx, unit.owner);
    },
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) =>
      near18(scenario, state, eff, unit) ? { chargeRollModifier: 1 } : {},
    effectWeaponFor: (eff, unit, weapon, scenario, state) =>
      isOwnMelee(weapon) && near18(scenario, state, eff, unit) ? plusAttacks(weapon, 1) : weapon,
  },
);

/** The units that can make the 3" move of Mighty Destroyers. */
export const canDestroy = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  unit.status === 'battlefield' &&
  !unit.setUpThisTurn &&
  !unitGrants(scenario, state, unit).cannotMove;

const destroyersMove = (ctx: Ctx, unit: UnitState): void =>
  pushMove(ctx, unit, DESTROYERS_MOVE, {
    throughCombat: true,
    ...(inCombat(ctx.scenario, ctx.s, unit) ? { endInCombat: true } : {}),
  });

activated({
  id: MIGHTY_DESTROYERS_ID,
  name: 'Mighty Destroyers',
  phase: 'hero',
  turn: 'any',
  limit: 'armyTurn',
  users: (scenario, state, player) =>
    byPoints(
      scenario,
      jawzUnits(scenario, state, player).filter((u) => canDestroy(scenario, state, u)),
    ),
  use: (ctx, unit) => {
    const second = ctx.s.effects?.find(
      (e) => e.id === SECOND_TARGET && e.owner === unit.owner && e.targetUnit !== unit.id,
    );
    const other = second ? ctx.s.units[second.targetUnit] : undefined;
    if (other && canDestroy(ctx.scenario, ctx.s, other)) {
      ask(ctx, unit.owner, SECOND_KEY, {
        title: "Get In There And Wallop 'Em!",
        prompt: `Mighty Destroyers can also move ${other.name} up to 3".`,
        options: [{ id: other.id, label: `Move ${other.name}` }],
        min: 0,
        max: 1,
        units: true,
        defaults: [other.id],
      });
    }
    destroyersMove(ctx, unit);
  },
});
ANSWERS.set(SECOND_KEY, (ctx, _player, ids) => {
  const unit = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (unit && canDestroy(ctx.scenario, ctx.s, unit)) destroyersMove(ctx, unit);
});

// ─── IJ4: Bossrokk Tower ──────────────────────────────────────────────────────────

export const BOSSROKK_WARSCROLL = '092c-1ddc-6678-db32';
export const MAN_DA_TOWER_ID = 'f22e-a187-3eba-0a67';
export const UP_WE_GO_ID = 'd236-0df7-ff07-1e20';
export const AGGRESSIVELY_BOSSY_ID = '40ac-68ad-a4eb-ea6a';
export const IM_OFF_ID = 'fb9e-5498-9c49-7f52';
const BOSSY_KEY = 'ijBossy';
const BOSSY_RANGE = 18;
const BOSSY_ROLL = 4;
const BOSSY_CONTROL = 3;

export const {
  terrainOf: towerOf,
  users: towerUsers,
  bossOf,
} = addShoutyBoss(IRONJAWZ_CORE, {
  warscroll: BOSSROKK_WARSCROLL,
  terrain: 'Bossrokk Tower',
  keyword: IRONJAWZ,
  man: { id: MAN_DA_TOWER_ID, name: 'Man da Tower!' },
  up: UP_WE_GO_ID,
  off: IM_OFF_ID,
});

const OURS = part(AGGRESSIVELY_BOSSY_ID, 'ours', "Dat's Ours, Ya Git!", {
  effectControlScoreBonus: (eff, unit) => (unit.id === eff.targetUnit ? -BOSSY_CONTROL : 0),
});
const ZOG_OFF = part(AGGRESSIVELY_BOSSY_ID, 'magic', 'Zog Off Wiv Ya Magic!', {
  effectGrants: () => ({ castingBonus: -1 }),
});
const HOLD_IT = part(AGGRESSIVELY_BOSSY_ID, 'charge', 'Oi! Hold it!', {
  effectGrants: () => ({ chargeDiceFewer: 1 }),
});
const BOSSY = [
  { id: OURS, label: "Dat's Ours, Ya Git!: -3 to its control score" },
  { id: ZOG_OFF, label: 'Zog Off Wiv Ya Magic!: -1 to its casting and chanting rolls' },
  { id: HOLD_IT, label: 'Oi! Hold it!: it rolls 1 fewer charge dice' },
];

activated({
  id: AGGRESSIVELY_BOSSY_ID,
  name: 'Aggressively Bossy',
  phase: 'hero',
  turn: 'your',
  limit: 'unitTurn',
  users: towerUsers,
  targets: (scenario, state, tower) =>
    byPoints(
      scenario,
      foesNear(scenario, state, tower, BOSSY_RANGE, (e) => isArmyUnit(scenario, e)),
    ),
  use: (ctx, tower, target) => {
    const boss = bossOf(ctx.s, tower.owner) ? 1 : 0;
    if (abilityRoll(ctx, tower.owner, 'Aggressively Bossy') + boss < BOSSY_ROLL) return;
    const { scenario } = ctx;
    const magic = isWizard(scenario, target) || isPriest(scenario, target);
    ask(ctx, tower.owner, BOSSY_KEY, {
      title: 'Aggressively Bossy',
      prompt: `Pick what happens to ${target.name} until the start of your next turn.`,
      options: BOSSY.filter((o) => o.id !== ZOG_OFF || magic),
      min: 1,
      max: 1,
      defaults: [inCombat(scenario, ctx.s, target) ? OURS : HOLD_IT],
      data: { unit: tower.id, target: target.id },
    });
  },
});
ANSWERS.set(BOSSY_KEY, (ctx, _player, ids, data) => {
  const tower = ctx.s.units[String(data['unit'])]!;
  const [name] = BOSSY.find((o) => o.id === ids[0])!.label.split(':');
  lay(ctx, tower, String(data['target']), ids[0]!, name!, 'startOfNextTurn');
  note(ctx, `${BOSSY.find((o) => o.id === ids[0])!.label}, until your next turn.`);
});

// ─── IJ4: battle formations ───────────────────────────────────────────────────────

export const SPIRIT_OF_GORK_ID = 'ceee-4e37-3ed9-db91';
export const NATURAL_DISASTER_ID = '139f-8795-6ff6-1204';
export const ERE_WE_COME_ID = '55e5-a125-a050-8f2e';
export const SMASHIN_ID = 'f09a-2ca5-3a3c-3cc0';
export const GORE_GRUNTAS_WARSCROLL = 'f4bd-9f1c-cc46-5b5e';
const BIG_CHARGE = 8;
const MOST_MOVE = 4;

standing(SPIRIT_OF_GORK_ID, 'Spirit of Gork', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    isIronjawz(scenario, unit) &&
    has(scenario, unit, INFANTRY) &&
    jawzUnits(scenario, state, eff.owner).some(
      (u) => (isWizard(scenario, u) || isPriest(scenario, u)) && inAura(scenario, u, unit),
    )
      ? { ward: 6 }
      : {},
});

standing(NATURAL_DISASTER_ID, 'Natural Disaster', {
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner &&
    isOwnMelee(weapon) &&
    chargeRollOf(state, unit) >= BIG_CHARGE &&
    isIronjawz(scenario, unit) &&
    !has(scenario, unit, HERO)
      ? plusAttacks(weapon, 1)
      : weapon,
});

/** The enemy units destroyed this battle, not counting terrain and manifestations (as I729). */
export const enemiesDestroyed = (state: GameState, player: PlayerId): number =>
  readState(state, player).kills?.count ?? 0;
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (!armyHas(scenario, player, ERE_WE_COME_ID)) return;
  const gone = Object.values(s.units)
    .filter((u) => u.owner !== player && u.status === 'destroyed' && isArmyUnit(scenario, u))
    .map((u) => u.id);
  const was = readState(s, player).kills;
  const count = (was?.count ?? 0) + gone.filter((id) => !was?.gone.includes(id)).length;
  if (gone.length > 0 || was) stateOf(s, player).kills = { count, gone };
});
standing(ERE_WE_COME_ID, "'Ere We Come", {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    (isWarscroll(scenario, unit, GORE_GRUNTAS_WARSCROLL) || has(scenario, unit, MAW_GRUNTA))
      ? { moveBonus: Math.min(MOST_MOVE, enemiesDestroyed(state, eff.owner)) }
      : {},
});

const BASHIN = part(SMASHIN_ID, 'hit', "Smashin' and Bashin'", {
  effectModifiers: (eff, { attacker, mode }) =>
    mode === 'fight' && attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: 1, source: "Smashin' and Bashin'" }]
      : [],
});
passive(SMASHIN_ID, "Smashin' and Bashin'");
/** After each action: the first enemy unit a Fight ability destroys each turn. */
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  const id = readState(s, player).fight?.unit;
  if (!id || !armyHas(scenario, player, SMASHIN_ID) || !isIronjawz(scenario, s.units[id]!)) return;
  if (readState(s, player).bash?.turn === turnKey(s)) return;
  const source = `${s.units[id]!.name} (fight)`;
  const killed = ctx.events.some(
    (e) =>
      e.t === 'damage' && e.destroyed && e.source === source && s.units[e.unit]?.owner !== player,
  );
  if (!killed) return;
  stateOf(s, player).bash = { turn: turnKey(s) };
  note(ctx, `Smashin' and Bashin': the next Ironjawz unit to fight this turn has +1 to hit.`);
});
FIGHT_DECLARED.push((ctx, player, unit) => {
  const { s } = ctx;
  const now = readState(s, player).bash;
  if (now?.turn !== turnKey(s) || now.used || !isIronjawz(ctx.scenario, unit)) return;
  stateOf(s, player).bash = { ...now, used: true };
  layTurn(ctx, unit, unit, BASHIN, "Smashin' and Bashin'");
  note(ctx, `Smashin' and Bashin': ${unit.name} has +1 to hit in combat this turn.`);
});

// ─── IJ4: heroic traits ───────────────────────────────────────────────────────────

export const HULKING_BRUTE_ID = '26e9-2561-78fd-e0cd';
export const MEGA_BOSSY_ID = 'a9bd-4aa3-da30-fa5e';
export const EYE_FOR_DA_FIGHT_ID = '1112-2947-e137-99f1';
const LEAST_REDEPLOY = 4;

/** Enemy units within 1" to be struck by an ability of the charge phase, terrain last (I831). */
export const rammed = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  enemiesOrTerrainWithin(scenario, state, unit, 1);

activated({
  id: HULKING_BRUTE_ID,
  name: 'Hulking Brute',
  phase: 'charge',
  turn: 'any',
  limit: 'unitTurn',
  can: (_scenario, _state, unit) => unit.charged,
  targets: rammed,
  use: (ctx, unit, target) => {
    const roll =
      chargeRollOf(ctx.s, unit) >= BIG_CHARGE
        ? abilityRoll(ctx, unit.owner, 'Hulking Brute')
        : rollD3(ctx, unit.owner, 'Hulking Brute');
    if (roll >= 2) inflictMortalDamage(ctx, target, roll, 'Hulking Brute');
  },
});

standing(MEGA_BOSSY_ID, 'Mega Bossy', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    carriers(scenario, state, eff.owner, MEGA_BOSSY_ID).some(
      (u) => u.charged && inAura(scenario, u, unit, WAAAGH_AURA),
    )
      ? { chargeRollModifier: 1 }
      : {},
});

standing(EYE_FOR_DA_FIGHT_ID, 'An Eye for da Fight', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    carriers(scenario, state, eff.owner, EYE_FOR_DA_FIGHT_ID).some((u) => inAura(scenario, u, unit))
      ? { redeployMinimum: LEAST_REDEPLOY }
      : {},
});

// ─── IJ4: artefacts of power ──────────────────────────────────────────────────────

export const CHIMERIC_MANTLE_ID = '0038-efd1-8bb3-ffdb';
export const WEIRD_SKULLZ_ID = 'c91e-3aa7-01d7-d272';
export const TROPHY_SKULLS_ID = '5883-f5fe-1170-3995';
export const ARMOUR_OF_GORK_ID = '6d30-bd08-16b4-dd13';
export const WHETSTONE_ID = 'f1a0-d4ca-7c79-caf';
const WHETSTONE_KEY = 'ijWhetstone';
const SKULLZ_RANGE = 18;
const TROPHY_CONTROL = 10;

const hasCompanion = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).weapons.some(isCompanion);

activated(
  {
    id: CHIMERIC_MANTLE_ID,
    name: 'Chimeric Mantle',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        enemiesInCombat(scenario, state, unit).filter((e) => hasCompanion(scenario, e)),
      ),
    use: (ctx, unit, target) => {
      const minus = rollD3(ctx, unit.owner, 'Chimeric Mantle');
      lay(ctx, unit, target.id, CHIMERIC_MANTLE_ID, 'Chimeric Mantle', 'turn', { minus });
      note(
        ctx,
        `Chimeric Mantle: ${target.name}'s Companion weapons have ${minus} fewer Attacks this turn while it is in combat with ${unit.name}.`,
      );
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon, scenario, state) => {
      const bearer = state.units[eff.sourceUnit]!;
      return unit.id === eff.targetUnit &&
        isCompanion(weapon) &&
        bearer.status === 'battlefield' &&
        unitsWithin(scenario, unit, bearer, COMBAT_RANGE)
        ? fewerAttacks(weapon, Number(eff.data?.['minus'] ?? 0))
        : weapon;
    },
  },
);

const SKULLED = part(WEIRD_SKULLZ_ID, 'dulled', 'Weird Skullz', {});
activated({
  id: WEIRD_SKULLZ_ID,
  name: 'Weird Skullz',
  phase: 'shooting',
  turn: 'your',
  limit: 'unitTurn',
  targets: (scenario, state, unit) =>
    byPoints(scenario, foesNear(scenario, state, unit, SKULLZ_RANGE)),
  use: (ctx, unit, target) => {
    const { scenario } = ctx;
    const close = unitsWithin(scenario, unit, target, AURA) ? 1 : 0;
    if (abilityRoll(ctx, unit.owner, 'Weird Skullz') + close < 4) return;
    inflictMortalDamage(ctx, target, 1, 'Weird Skullz');
    if (target.status !== 'battlefield') return;
    if (!isWizard(scenario, target) && !isPriest(scenario, target)) return;
    dullPower(ctx, unit, target, SKULLED, 'Weird Skullz');
    note(ctx, `Weird Skullz: ${target.name}'s power level is 1 lower until your next turn.`);
  },
});

// Horn of Shattatusk is used with every Waaagh! its bearer is picked for (see above).
passive(HORN_ID, 'Horn of Shattatusk', {
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    weapon.kind === 'melee' && isCompanion(weapon) && near18(scenario, state, eff, unit)
      ? plusAttacks(weapon, 1)
      : weapon,
});

passive(TROPHY_SKULLS_ID, 'Trophy Skulls', { controlScoreBonus: () => TROPHY_CONTROL });
passive(ARMOUR_OF_GORK_ID, 'Armour of Gork', { passiveGrants: () => ({ ward: 6 }) });

passive(WHETSTONE_ID, 'Amberbone Whetstone', {
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.id === eff.targetUnit &&
    weapon.id === eff.data?.['weapon'] &&
    carries(scenario, state, unit, WHETSTONE_ID)
      ? plusRend(weapon, 1)
      : weapon,
});
/** The weapons the Whetstone can sharpen (a Companion weapon ignores it), the strongest first. */
const sharpenable = (scenario: Scenario, unit: UnitState): Weapon[] =>
  profileOf(scenario, unit)
    .weapons.filter((w) => !isCompanion(w))
    .sort((a, b) => punch(b) - punch(a));
const punch = (w: Weapon): number =>
  (w.attacks.plus + (w.attacks.n * (w.attacks.sides + 1)) / 2) *
  (w.damage.plus + (w.damage.n * (w.damage.sides + 1)) / 2);

/** The Deployment Phase abilities, asked once the armies are set up as round 1 starts (as I712). */
export const DEPLOYMENT: ((ctx: Ctx, player: PlayerId) => void)[] = [
  (ctx, player) => {
    for (const unit of carriers(ctx.scenario, ctx.s, player, WHETSTONE_ID)) {
      const weapons = sharpenable(ctx.scenario, unit);
      if (weapons.length === 0) continue;
      if (weapons.length === 1) {
        sharpen(ctx, unit, weapons[0]!);
        continue;
      }
      ask(ctx, player, WHETSTONE_KEY, {
        title: 'Amberbone Whetstone',
        prompt: `Pick a weapon of ${unit.name}: it has +1 Rend all battle.`,
        options: weapons.map((w) => ({ id: w.id, label: w.name })),
        min: 1,
        max: 1,
        defaults: [weapons[0]!.id],
        data: { unit: unit.id },
      });
    }
  },
];
function sharpen(ctx: Ctx, unit: UnitState, weapon: Weapon): void {
  lay(ctx, unit, unit.id, WHETSTONE_ID, 'Amberbone Whetstone', 'battle', { weapon: weapon.id });
  note(ctx, `Amberbone Whetstone: +1 Rend for ${unit.name}'s ${weapon.name}.`);
}
ANSWERS.set(WHETSTONE_KEY, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  sharpen(
    ctx,
    unit,
    sharpenable(ctx.scenario, unit).find((w) => w.id === ids[0])!,
  );
});
HOOKS.startOfRound.push((ctx, player) => {
  if (ctx.s.round !== 1 || readState(ctx.s, player).deployed) return;
  stateOf(ctx.s, player).deployed = true;
  for (const fn of DEPLOYMENT) fn(ctx, player);
});

// ─── IJ4: monstrous traits ────────────────────────────────────────────────────────

export const BIG_UN_ID = 'b4f3-ada5-ed55-061c';
export const ANGRY_UN_ID = 'b902-3e3c-bad2-f51d';
export const FAST_UN_ID = '1d7a-9792-0b2c-35b4';

standing(BIG_UN_ID, "Big 'Un", {
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner && isCompanion(weapon) && carries(scenario, state, unit, BIG_UN_ID)
      ? plusRend(weapon, 1)
      : weapon,
});

activated({
  id: ANGRY_UN_ID,
  name: "Angry 'Un",
  phase: 'charge',
  turn: 'any',
  limit: 'unitTurn',
  can: (_scenario, state, unit) => unit.charged && (state.players[unit.owner].furyLevel ?? 0) > 0,
  targets: (scenario, state, unit) =>
    rammed(scenario, state, unit).filter((e) => isUnitVisible(scenario, state, unit, e)),
  use: (ctx, unit, target) =>
    void mortalOn(ctx, unit, target, "Angry 'Un", ctx.s.players[unit.owner].furyLevel ?? 0, 3),
});

activated({
  id: FAST_UN_ID,
  name: "Fast 'Un",
  phase: 'hero',
  turn: 'your',
  limit: 'armyBattle',
  can: (scenario, state, unit) =>
    canDestroy(scenario, state, unit) && !inCombat(scenario, state, unit),
  use: (ctx, unit) => pushMove(ctx, unit, moveDistance(ctx, unit)),
});
