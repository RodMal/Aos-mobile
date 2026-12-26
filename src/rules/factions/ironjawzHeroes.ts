/**
 * Ironjawz: the Heroes' warscrolls (Kragnos is in `warclans.ts`). Readings are I1150 onward
 * (`docs/rulings/I1150-I1199.md`).
 */
import type { Weapon, WeaponAbility } from '../../data/profile.js';
import { registerAbility, ritualPointsBarred, unitGrants } from '../../engine/abilities/effects.js';
import { battleDamaged } from '../../engine/abilities/sylvaneth.js';
import { rollD3, rollD6, type Ctx } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { rawEligibleFighters } from '../../engine/eligibility.js';
import { registerModelWeapons } from '../../engine/modelWeapons.js';
import {
  aliveCount,
  COMBAT_RANGE,
  enemiesInCombat,
  opponent,
  profileOf,
  unitsWithin,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import {
  carriers,
  isWarscroll,
  layTurn,
  markUsedThisBattle,
  pushMove,
  usedThisBattle,
  usedThisTurn,
} from './factionCore.js';
import {
  canDestroy,
  MIGHTY_DESTROYERS_ID,
  SECOND_TARGET,
  VOICE_OF_GORK_ID,
  WHEN_WAAAGH,
} from './ironjawz.js';
import {
  activated,
  addMomentum,
  ANSWERS,
  ask,
  askUnits,
  auraUnits,
  BRUTE,
  carries,
  damagedBy,
  FIGHT_DECLARED,
  FIGHT_DONE,
  HOOKS,
  inAura,
  INFANTRY,
  isIronjawz,
  jawzUnits,
  MAW_GRUNTA,
  momentumOf,
  MONSTER,
  MOST_MOMENTUM,
  MOST_TOKENS,
  passive,
  rampage,
  readState,
  standing,
  stateOf,
  tokensOf,
} from './ironjawzCore.js';
import {
  addTo,
  has,
  hasRage,
  isCompanion,
  lay,
  note,
  plusAttacks,
  plusDamage,
  spendRage,
  turnKey,
} from './khazaliteCore.js';
import { abilityRoll, fightNow, part } from './khazaliteWarscrolls.js';
import { byPoints, isOwnMelee, withWeaponAbility } from './nighthaunt.js';

const WIDE_AURA = 18;

const foesFought = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(scenario, enemiesInCombat(scenario, state, unit));

/** `weapon` with a weapon ability it did not have yet; Companion weapons gain them too (I291). */
export const gains = (weapon: Weapon, ability: WeaponAbility): Weapon =>
  weapon.kind !== 'melee' || weapon.abilities.some((a) => a.t === ability.t)
    ? weapon
    : withWeaponAbility(weapon, ability);

// ─── IJ5: Ardboy Big Boss ─────────────────────────────────────────────────────────

export const ARDBOYZ_WARSCROLL = 'f757-3f6b-a13a-546a';
export const IRON_FISTED_ID = '4571-de81-edd8-8e28';
export const GET_BASHIN_ID = '1cd9-9771-5fc7-bf76';
const MORE_RALLY = 3;

/** `unit` is a friendly Ardboyz unit wholly within 12" of `boss`. */
const drilled = (scenario: Scenario, boss: UnitState, unit: UnitState): boolean =>
  isWarscroll(scenario, unit, ARDBOYZ_WARSCROLL) && inAura(scenario, boss, unit);

passive(IRON_FISTED_ID, 'Iron-fisted Commander', {
  auraGrants: (boss, unit, scenario) =>
    drilled(scenario, boss, unit) ? { extraRallyRolls: MORE_RALLY } : {},
});
passive(GET_BASHIN_ID, "Get Bashin'!");
/** What a shield bash of `unit` adds to its rolls. */
export const bashBonus = (scenario: Scenario, state: GameState, unit: UnitState): number =>
  carriers(scenario, state, unit.owner, GET_BASHIN_ID).some((b) => drilled(scenario, b, unit))
    ? 1
    : 0;

// ─── IJ5: Strength From Victory ───────────────────────────────────────────────────

export const GORDRAKK_STRENGTH_ID = '36e6-77c0-2f4-8cab';
export const MEGABOSS_STRENGTH_ID = 'fe7-6e6c-e3d5-cec8';
export const MAW_KRUSHA_STRENGTH_ID = '232-55a0-317f-f9cf';
const STRENGTH_IDS = [GORDRAKK_STRENGTH_ID, MEGABOSS_STRENGTH_ID, MAW_KRUSHA_STRENGTH_ID];

// The Attacks last until the end of the next turn, when the ability is used again (as I711).
for (const id of STRENGTH_IDS) {
  passive(id, 'Strength From Victory', {
    kind: 'activated',
    weaponFor: (unit, weapon, _scenario, state) =>
      isCompanion(weapon) ? weapon : plusAttacks(weapon, tokensOf(state, unit)),
  });
}
HOOKS.turnEndChoices.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const unit of STRENGTH_IDS.flatMap((id) => carriers(scenario, s, player, id))) {
    const had = tokensOf(s, unit);
    if (had >= MOST_TOKENS) continue;
    if (!damagedBy(s, unit, 'fought').some((e) => e.status === 'destroyed')) continue;
    const st = stateOf(s, player);
    st.tokens = { ...st.tokens, [unit.id]: had + 1 };
    note(
      ctx,
      `Strength From Victory: ${unit.name} has ${had + 1} Waaagh! token(s), each +1 Attacks.`,
    );
  }
});

// ─── IJ5: Gordrakk, the Fist of Gork ──────────────────────────────────────────────

export const GORDRAKK_DAMAGED_ID = 'd06b-5137-75b1-25a7';
export const MONSTER_GRAPPLE_ID = '31ef-8175-88b-13c2';
const GRAPPLE_KEY = 'ijGrapple';
const VOICE_KEY = 'ijVoice';

registerAbility(battleDamaged(GORDRAKK_DAMAGED_ID, "Bigteef's Fists and Tail", 6));

/** Half of `weapon`'s Attacks, rounding up; a dice characteristic halves what it can roll. */
export const halfAttacks = (weapon: Weapon): Weapon => {
  const { n, sides, plus } = weapon.attacks;
  const attacks =
    n > 0 && n % 2 === 0
      ? { n: n / 2, sides, plus: Math.ceil(plus / 2) }
      : { n, sides: Math.ceil(sides / 2), plus: Math.ceil(plus / 2) };
  return { ...weapon, attacks };
};
/** The weapons Monster Grapple can pick: the Companion ones when the target has any. */
export const grappled = (scenario: Scenario, target: UnitState): Weapon[] => {
  const { weapons } = profileOf(scenario, target);
  const beasts = weapons.filter(isCompanion);
  return [...(beasts.length > 0 ? beasts : weapons)].sort((a, b) => punch(b) - punch(a));
};
const mean = (d: Weapon['damage']): number => d.plus + (d.n * (d.sides + 1)) / 2;
/** Roughly what a weapon does, melee weapons first (they are what fights this turn). */
const punch = (w: Weapon): number =>
  mean(w.attacks) * mean(w.damage) * (w.rend + 2) * (w.kind === 'melee' ? 10 : 1);

rampage(
  {
    id: MONSTER_GRAPPLE_ID,
    name: 'Monster Grapple',
    phase: 'combat',
    turn: 'any',
    targets: (scenario, state, unit) =>
      foesFought(scenario, state, unit).filter((e) => has(scenario, e, MONSTER)),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Monster Grapple') < 3) return;
      const weapons = grappled(ctx.scenario, target);
      if (weapons.length === 0) return;
      if (weapons.length === 1) return grapple(ctx, unit, target, weapons[0]!);
      ask(ctx, unit.owner, GRAPPLE_KEY, {
        title: 'Monster Grapple',
        prompt: `Pick a weapon of ${target.name}: its Attacks are halved this turn.`,
        options: weapons.map((w) => ({ id: w.id, label: w.name })),
        min: 1,
        max: 1,
        defaults: [weapons[0]!.id],
        data: { unit: unit.id, target: target.id },
      });
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.id === eff.data?.['weapon']
        ? halfAttacks(weapon)
        : weapon,
  },
);
function grapple(ctx: Ctx, unit: UnitState, target: UnitState, weapon: Weapon): void {
  lay(ctx, unit, target.id, MONSTER_GRAPPLE_ID, 'Monster Grapple', 'turn', { weapon: weapon.id });
  note(
    ctx,
    `Monster Grapple: the Attacks of ${target.name}'s ${weapon.name} are halved this turn.`,
  );
}
ANSWERS.set(GRAPPLE_KEY, (ctx, _player, ids, data) => {
  const target = ctx.s.units[String(data['target'])]!;
  const weapon = grappled(ctx.scenario, target).find((w) => w.id === ids[0])!;
  grapple(ctx, ctx.s.units[String(data['unit'])]!, target, weapon);
});

passive(VOICE_OF_GORK_ID, 'Voice of Gork', {
  kind: 'activated',
  effectModifiers: (eff, { attacker, mode }, scenario, state) =>
    mode === 'fight' &&
    attacker.owner === eff.owner &&
    inAura(scenario, state.units[eff.targetUnit]!, attacker, WIDE_AURA)
      ? [{ stat: 'hit', value: 1, source: 'Voice of Gork' }]
      : [],
});
WHEN_WAAAGH.push((ctx, player) => {
  const { scenario, s } = ctx;
  const unit = carriers(scenario, s, player, VOICE_OF_GORK_ID)[0];
  if (!unit || usedThisBattle(s, player, VOICE_OF_GORK_ID)) return;
  ask(ctx, player, VOICE_KEY, {
    title: 'Voice of Gork',
    prompt: `Once per battle: +1 to hit in combat for your Ironjawz units wholly within 18" of ${unit.name} until your next turn.`,
    options: [{ id: unit.id, label: 'Use Voice of Gork' }],
    min: 0,
    max: 1,
    defaults: [unit.id],
  });
});
ANSWERS.set(VOICE_KEY, (ctx, player, ids) => {
  if (!ids[0]) return;
  const unit = ctx.s.units[ids[0]]!;
  markUsedThisBattle(ctx.s, player, VOICE_OF_GORK_ID);
  lay(ctx, unit, unit.id, VOICE_OF_GORK_ID, 'Voice of Gork', 'startOfNextTurn');
  note(ctx, `Voice of Gork: +1 to hit in combat near ${unit.name} until your next turn.`);
});

// ─── IJ5: Megaboss ────────────────────────────────────────────────────────────────

export const LEAD_DA_BRUTES_ID = '8557-bf37-78c7-ea5d';
const LEAD_KEY = 'ijLead';

passive(LEAD_DA_BRUTES_ID, 'Lead da Brutes', { kind: 'activated' });
const LED = part(LEAD_DA_BRUTES_ID, 'attacks', 'Lead da Brutes', {
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && isOwnMelee(weapon) ? plusAttacks(weapon, 1) : weapon,
});
FIGHT_DECLARED.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  if (!profileOf(scenario, unit).abilities.some((a) => a.id === LEAD_DA_BRUTES_ID)) return;
  const units = byPoints(
    scenario,
    rawEligibleFighters(scenario, s, player).filter(
      (u) =>
        u.id !== unit.id &&
        !u.fought &&
        isIronjawz(scenario, u) &&
        has(scenario, u, BRUTE) &&
        unitsWithin(scenario, unit, u, COMBAT_RANGE),
    ),
  );
  if (units.length === 0) return;
  askUnits(
    ctx,
    player,
    LEAD_KEY,
    'Lead da Brutes',
    `Pick a Brute unit to fight straight after ${unit.name}, with +1 Attacks this turn.`,
    units,
    { min: 0, max: 1 },
    { after: unit.id },
  );
});
ANSWERS.set(LEAD_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  stateOf(ctx.s, player).follow = { after: String(data['after']), next: ids[0] };
  note(ctx, `Lead da Brutes: ${ctx.s.units[ids[0]]!.name} will fight next.`);
});
FIGHT_DONE.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  const pair = readState(s, player).follow;
  if (pair?.after !== unit.id) return;
  delete stateOf(s, player).follow;
  const next = s.units[pair.next]!;
  if (next.fought || !rawEligibleFighters(scenario, s, player).some((u) => u.id === next.id)) {
    return;
  }
  layTurn(ctx, unit, next, LED, 'Lead da Brutes');
  note(ctx, `Lead da Brutes: ${next.name} fights next, with +1 Attacks.`);
  fightNow(ctx, next);
});

// ─── IJ5: Megaboss (Scourge of Aqshy) ─────────────────────────────────────────────

export const GET_IN_THERE_ID = 'c29b-21ae-4345-b102';
export const SHOW_ME_UP_ID = '255f-26cc-9206-a954';
const BOSS_CHOPPA = 'Boss-choppa';

registerAbility({
  id: SECOND_TARGET,
  name: "Get In There And Wallop 'Em!",
  kind: 'passive',
});
activated({
  id: GET_IN_THERE_ID,
  name: "Get In There And Wallop 'Em!",
  phase: 'hero',
  turn: 'any',
  limit: 'unitTurn',
  // Once per battle round, and of no use once Mighty Destroyers has been used this turn.
  can: (_scenario, state, unit) =>
    readState(state, unit.owner).walloped !== state.round &&
    !usedThisTurn(state, unit.owner, MIGHTY_DESTROYERS_ID),
  targets: (scenario, state, unit) =>
    byPoints(
      scenario,
      auraUnits(scenario, state, unit).filter((u) => canDestroy(scenario, state, u)),
    ),
  use: (ctx, unit, target) => {
    stateOf(ctx.s, unit.owner).walloped = ctx.s.round;
    layTurn(ctx, unit, target, SECOND_TARGET, "Get In There And Wallop 'Em!");
    note(
      ctx,
      `Get In There And Wallop 'Em!: Mighty Destroyers can also move ${target.name} this turn.`,
    );
  },
});

activated(
  {
    id: SHOW_ME_UP_ID,
    name: "You Ain't Gonna Show Me Up",
    phase: 'end',
    turn: 'any',
    limit: 'armyTurn',
    prompt: 'spend 1 rage dice for +1 Damage with its Boss-choppa for the rest of the battle?',
    can: (_scenario, state, unit) => hasRage(state, unit.owner) && unit.fought,
    use: (ctx, unit) => {
      spendRage(ctx, unit.owner, "You Ain't Gonna Show Me Up");
      lay(ctx, unit, unit.id, SHOW_ME_UP_ID, "You Ain't Gonna Show Me Up", 'battle');
      note(ctx, `You Ain't Gonna Show Me Up: +1 Damage for ${unit.name}'s Boss-choppa.`);
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.name === BOSS_CHOPPA ? plusDamage(weapon, 1) : weapon,
  },
);

// ─── IJ5: Megaboss on Maw-krusha ──────────────────────────────────────────────────

export const MAW_KRUSHA_DAMAGED_ID = 'f3b4-1a52-be04-b724';
export const DESTRUCTIVE_BULK_ID = '3f1a-a95a-2922-1a97';
const BULK_KEY = 'ijBulk';

registerAbility(battleDamaged(MAW_KRUSHA_DAMAGED_ID, "Maw-krusha's Fists and Tail", 5));

rampage(
  {
    id: DESTRUCTIVE_BULK_ID,
    name: 'Destructive Bulk',
    phase: 'combat',
    turn: 'any',
    can: (scenario, state, unit) => unit.charged && !unitGrants(scenario, state, unit).cannotMove,
    use: (ctx, unit) => {
      const roll = rollD3(ctx, unit.owner, 'Destructive Bulk');
      if (roll < 2) return;
      const dice = [rollD6(ctx), rollD6(ctx)];
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Destructive Bulk: move', dice });
      stateOf(ctx.s, unit.owner).bulk = { unit: unit.id, roll, before: unit.passedAcross ?? [] };
      pushMove(ctx, unit, dice[0]! + dice[1]!, { throughCombat: true, dice });
    },
  },
  { tracksPassedAcross: true },
);
const flatten = (ctx: Ctx, target: UnitState, roll: number): void =>
  void inflictMortalDamage(
    ctx,
    target,
    has(ctx.scenario, target, INFANTRY) ? 2 * roll : roll,
    'Destructive Bulk',
  );
HOOKS.afterActionChoices.push((ctx, player) => {
  const { scenario, s } = ctx;
  const move = readState(s, player).bulk;
  if (!move || s.stack.some((f) => f.t === 'place' && f.unit === move.unit)) return;
  delete stateOf(s, player).bulk;
  const crossed = byPoints(
    scenario,
    (s.units[move.unit]!.passedAcross ?? [])
      .filter((id) => !move.before.includes(id))
      .map((id) => s.units[id]!)
      .filter((e) => e.status === 'battlefield' && e.owner === opponent(player)),
  );
  if (crossed.length === 0) return;
  if (crossed.length === 1) return flatten(ctx, crossed[0]!, move.roll);
  askUnits(
    ctx,
    player,
    BULK_KEY,
    'Destructive Bulk',
    `Pick an enemy unit it passed across: ${move.roll} mortal damage, or ${2 * move.roll} on Infantry.`,
    crossed,
    { min: 1, max: 1 },
    { roll: move.roll },
  );
});
ANSWERS.set(BULK_KEY, (ctx, _player, ids, data) =>
  flatten(ctx, ctx.s.units[ids[0]!]!, Number(data['roll'])),
);

// ─── IJ5: Tuskboss on Maw-grunta ──────────────────────────────────────────────────

export const TUSKBOSS_DAMAGED_ID = 'ac77-f712-7ad8-318c';
export const STAMPEDE_ID = '106-2a7e-b0f5-d29c';
export const TUSKS = "Maw-grunta's Tusks";
const STAMPEDE_KEY = 'ijStampede';
const STAMPEDE_TARGETS = 3;

registerAbility(battleDamaged(TUSKBOSS_DAMAGED_ID, TUSKS, 3));

/** Friendly Maw-gruntas near the Tuskboss that charged this turn and have room for momentum. */
const stampeding = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(
    scenario,
    auraUnits(scenario, state, unit).filter(
      (u) => u.charged && has(scenario, u, MAW_GRUNTA) && momentumOf(state, u) < MOST_MOMENTUM,
    ),
  );
const stampede = (ctx: Ctx, ids: readonly string[]): void => {
  for (const id of ids) addMomentum(ctx, ctx.s.units[id]!, 1, 'Head of the Stampede');
};
rampage({
  id: STAMPEDE_ID,
  name: 'Head of the Stampede',
  phase: 'charge',
  turn: 'any',
  can: (scenario, state, unit) => unit.charged && stampeding(scenario, state, unit).length > 0,
  use: (ctx, unit) => {
    const units = stampeding(ctx.scenario, ctx.s, unit);
    if (units.length <= STAMPEDE_TARGETS) {
      stampede(
        ctx,
        units.map((u) => u.id),
      );
      return;
    }
    askUnits(
      ctx,
      unit.owner,
      STAMPEDE_KEY,
      'Head of the Stampede',
      `Pick up to ${STAMPEDE_TARGETS} Maw-gruntas: each gets 1 momentum point.`,
      units,
      { min: 1, max: STAMPEDE_TARGETS },
    );
  },
});
ANSWERS.set(STAMPEDE_KEY, (ctx, _player, ids) => stampede(ctx, ids));

// ─── IJ5: Warchanter ──────────────────────────────────────────────────────────────

export const RHYTHM_ID = '1bd0-bd40-a9b8-eb02';

/** After each action: the units whose combat attacks slew enemy models this turn. */
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  const id = readState(s, player).fight?.unit;
  if (!id) return;
  const source = `${s.units[id]!.name} (fight)`;
  const slew = ctx.events.some(
    (e) =>
      e.t === 'damage' && e.source === source && e.slain > 0 && s.units[e.unit]?.owner !== player,
  );
  if (!slew) return;
  const st = stateOf(s, player);
  const turn = turnKey(s);
  st.slayers = { turn, units: addTo(st.slayers?.turn === turn ? st.slayers.units : [], id) };
});
passive(RHYTHM_ID, 'Rhythm of Destruction', { kind: 'activated' });
HOOKS.turnEndChoices.push((ctx, player) => {
  const { scenario, s } = ctx;
  const slayers = readState(s, player).slayers;
  if (slayers?.turn !== turnKey(s)) return;
  for (const unit of carriers(scenario, s, player, RHYTHM_ID)) {
    if (!slayers.units.includes(unit.id) || ritualPointsBarred(s, unit)) continue;
    const n = rollD3(ctx, player, 'Rhythm of Destruction');
    unit.ritualPoints = (unit.ritualPoints ?? 0) + n;
    note(
      ctx,
      `Rhythm of Destruction: ${unit.name} is given ${n} ritual point(s) (${unit.ritualPoints}).`,
    );
  }
});

// ─── IJ5: Weirdnob Shaman ─────────────────────────────────────────────────────────

export const BRUTAL_POWER_ID = '73a6-66b9-f6f-4cf7';
const BIG_MOB = 10;

passive(BRUTAL_POWER_ID, 'Brutal Power');
/** Keeps the power level of each Shaman 1 higher while a unit of 10 or more models is near it. */
const feelPower = (ctx: Ctx, player: PlayerId): void => {
  const { scenario, s } = ctx;
  const shamans = carriers(scenario, s, player, BRUTAL_POWER_ID);
  const had = readState(s, player).brutal ?? [];
  if (shamans.length === 0 && had.length === 0) return;
  const mobs = jawzUnits(scenario, s, player).filter((u) => aliveCount(u) >= BIG_MOB);
  const now = shamans
    .filter((shaman) => mobs.some((u) => inAura(scenario, shaman, u)))
    .map((shaman) => shaman.id);
  for (const id of now) {
    if (!had.includes(id)) s.units[id]!.powerLevelBonus = (s.units[id]!.powerLevelBonus ?? 0) + 1;
  }
  for (const id of had) {
    if (now.includes(id)) continue;
    const unit = s.units[id]!;
    const left = (unit.powerLevelBonus ?? 0) - 1;
    if (left > 0) unit.powerLevelBonus = left;
    else delete unit.powerLevelBonus;
  }
  if (now.length > 0 || had.length > 0) stateOf(s, player).brutal = now;
};
HOOKS.startOfRound.push(feelPower);
HOOKS.afterAction.push(feelPower);

// ─── IJ5: Zoggrok Anvilsmasha ─────────────────────────────────────────────────────

export const ZOGGROK_WARSCROLL = 'd4c-6af5-1346-a8ab';
export const KLONK_ID = '2f1e-9a5-dca3-bac8';
export const GREAT_GREEN_GOD_ID = 'be8b-b8e0-cf66-346f';
export const WARD_SMASHING_ID = 'b182-de76-e880-783';
const WARD_SMASHER = 'Ward-smashing Choppa';
const TONGS = 'Grunta-tongs';

/** Zoggrok has his Basha, and the Grunta-tongs unless his list takes the Choppa. */
export const hasTongs = (scenario: Scenario, unit: UnitState): boolean =>
  !scenario.armies[unit.owner].list.units[unit.armyIndex]?.weapons?.[WARD_SMASHER];
registerModelWeapons(ZOGGROK_WARSCROLL, (scenario, unit, weapon) => {
  const other = hasTongs(scenario, unit) ? WARD_SMASHER : TONGS;
  return weapon.name === other ? new Set() : null;
});

passive(KLONK_ID, 'Klonk');
/** Whether Klonk is still with `unit`. */
export const hasKlonk = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  carries(scenario, state, unit, KLONK_ID) &&
  !(readState(state, unit.owner).klonkLost ?? []).includes(unit.id);
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || !ev.dice.save.includes(1)) continue;
    const unit = s.units[ev.target]!;
    if (unit.owner !== player || !hasKlonk(scenario, s, unit)) continue;
    const st = stateOf(s, player);
    st.klonkLost = [...(st.klonkLost ?? []), unit.id];
    note(ctx, `Klonk is removed from the battlefield (a save roll of 1 for ${unit.name}).`);
  }
});

activated(
  {
    id: GREAT_GREEN_GOD_ID,
    name: 'Power of da Great Green God',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        auraUnits(scenario, state, unit).filter(
          (u) => has(scenario, u, INFANTRY) && isUnitVisible(scenario, state, unit, u),
        ),
      ),
    use: (ctx, unit, target) => {
      const name = 'Power of da Great Green God';
      const bonus = hasTongs(ctx.scenario, unit) ? 1 : 0;
      let works = abilityRoll(ctx, unit.owner, name) + bonus >= 4;
      if (!works && hasKlonk(ctx.scenario, ctx.s, unit)) {
        works = abilityRoll(ctx, unit.owner, `${name} (re-rolled with Klonk)`) + bonus >= 4;
      }
      if (!works) return;
      lay(ctx, unit, target.id, GREAT_GREEN_GOD_ID, name, 'startOfNextTurn');
      note(ctx, `${name}: ${target.name}'s melee weapons have Crit (Mortal) until your next turn.`);
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit ? gains(weapon, { t: 'critMortal' }) : weapon,
  },
);

const WARD_SMASHED = part(WARD_SMASHING_ID, 'smashed', 'Ward-smashed', {
  effectGrants: () => ({ disableWard: true }),
});
standing(WARD_SMASHING_ID, WARD_SMASHER, {
  effectIgnoresWards: (eff, { attacker, weapon }) =>
    attacker.owner === eff.owner && weapon.name === WARD_SMASHER,
});
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.weapon !== WARD_SMASHER || ev.hits === 0) continue;
    const [unit, target] = [s.units[ev.attacker]!, s.units[ev.target]!];
    if (unit.owner !== player || target.status !== 'battlefield') continue;
    if (s.effects?.some((e) => e.id === WARD_SMASHED && e.targetUnit === target.id)) continue;
    lay(ctx, unit, target.id, WARD_SMASHED, 'Ward-smashed', 'battle');
    note(ctx, `${WARD_SMASHER}: ${target.name} is Ward-smashed, with no ward rolls this battle.`);
  }
});
