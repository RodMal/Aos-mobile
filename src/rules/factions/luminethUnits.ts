/**
 * Lumineth Realm-lords: the other units' warscrolls (LR6). Readings are I950 to I999
 * (`docs/factions/lumineth-realm-lords.md`).
 */
import { unitGrants } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, rollD3 } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { registerModelWeapons } from '../../engine/modelWeapons.js';
import {
  COMBAT_RANGE,
  combatTargets,
  inCombat,
  profileOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import type { GameState, Scenario, UnitState } from '../../engine/types.js';
import { unitsContestingObjective } from '../core/objectives.js';
import { isWarscroll, layTurn, pushMove, translocate } from './factionCore.js';
import { has, lay, note, turnEventsFrom, turnKey } from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import { pickedThisRound } from './lumineth.js';
import {
  activated,
  damagedBy,
  HOOKS,
  inAura,
  LUMINETH_PACK_ID,
  luminethUnits,
  passive,
  readState,
  runesFor,
  stateOf,
} from './luminethCore.js';
import { damagedAttacks, landslide, objectiveSpell, spiritOfTheWind } from './luminethHeroes.js';
import { byPoints } from './nighthaunt.js';

/** Units on the battlefield, the most points first. */
const standing = (scenario: Scenario, units: readonly UnitState[]): UnitState[] =>
  byPoints(
    scenario,
    units.filter((u) => u.status === 'battlefield'),
  );

// ─── The units with a leader who has weapons of their own ─────────────────────────

const ZEPHYRITES = '6e66-e327-cb1e-1d63';
const PURIFIERS = 'aaa4-905e-4992-feca';
/** Thyrielle and Myari Lightcaller: the champion is a unit's first model. */
const LEADER = 0;

// The warscroll lists the weapons of each model in turn, the leader's last.
registerModelWeapons(ZEPHYRITES, (scenario, unit, weapon) => {
  const pair = Math.floor(
    profileOf(scenario, unit).weapons.findIndex((w) => w.id === weapon.id) / 2,
  );
  return new Set([pair === 3 ? LEADER : pair + 1]);
});
registerModelWeapons(PURIFIERS, (scenario, unit, weapon) => {
  // Senaela has the bow and the first of the four Purifier Weapons.
  const at = profileOf(scenario, unit).weapons.findIndex((w) => w.id === weapon.id);
  return new Set([at === 0 ? 1 : at === 4 ? LEADER : at]);
});
const leaderLives = (unit: UnitState): boolean =>
  unit.status === 'battlefield' && unit.models[LEADER]?.alive === true;

// ─── Hurakan ──────────────────────────────────────────────────────────────────────

export const GUIDED_BY_THE_WINDS_ID = '4fe5-37cf-a30c-9ccb';
export const HUNTERS_ID = '965b-3fe1-c946-840';
export const SPIRIT_OF_THE_WIND_ID = 'bbae-ee18-f5c3-dcfb';
export const HURRICANE_WINDS_ID = '72a2-7f6c-d0f1-17ab';
export const MASTERS_OF_THE_ZEPHYR_ID = '7aed-2f34-7736-ff5a';
export const ONE_WITH_THE_WIND_ID = '7f0e-1612-ef0d-39c6';
export const THE_LIVING_GALE_ID = 'c870-8a19-5527-46b7';
const LONGER_RANGE = 6;

passive(GUIDED_BY_THE_WINDS_ID, 'Guided by the Winds', {
  weaponFor: (unit, weapon, scenario, state) =>
    weapon.name === 'Windcharger Bow' && runesFor(scenario, state, unit, 'wind') >= 2
      ? { ...weapon, range: weapon.range + LONGER_RANGE }
      : weapon,
});

// A Damage characteristic of 3 in place of 2.
passive(HUNTERS_ID, 'Hunters of Majestic Beasts', {
  offenceModifiers: (_self, sit, scenario) =>
    sit.weapon.name === "Bow of the Wind's Vengeance" && has(scenario, sit.target, 'MONSTER')
      ? [{ stat: 'damage', value: 1, source: 'Hunters of Majestic Beasts' }]
      : [],
});
spiritOfTheWind(SPIRIT_OF_THE_WIND_ID);
activated(
  {
    id: HURRICANE_WINDS_ID,
    name: 'Hurricane Winds',
    phase: 'shooting',
    turn: 'any',
    limit: 'armyTurn',
    targets: (scenario, state, unit) => standing(scenario, damagedBy(state, unit, 'shot')),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Hurricane Winds') < 3) return;
      layTurn(ctx, unit, target, HURRICANE_WINDS_ID, 'Hurricane Winds');
      note(ctx, `Hurricane Winds: ${target.name} has Strike-last this turn.`);
    },
  },
  { effectGrants: () => ({ keywords: ['STRIKE-LAST'] }) },
);

/** The enemy unit the Zephyrites' Tzul is next to; undefined while it is with them (I964). */
export function tzulAt(state: GameState, unit: UnitState): UnitState | undefined {
  const id = unit.ext?.[LUMINETH_PACK_ID]?.['tzul'];
  const at = id ? state.units[String(id)] : undefined;
  return at?.status === 'battlefield' ? at : undefined;
}
/** Shows on the enemy unit that Tzul is next to it. */
const TZUL = part(ONE_WITH_THE_WIND_ID, 'tzul', 'Tzul', {});
function sendTzul(ctx: Ctx, unit: UnitState, to?: UnitState): void {
  unit.ext = { ...unit.ext, [LUMINETH_PACK_ID]: to ? { tzul: to.id } : {} };
  ctx.s.effects = (ctx.s.effects ?? []).filter((e) => e.id !== TZUL || e.sourceUnit !== unit.id);
  if (to) lay(ctx, unit, to.id, TZUL, 'Tzul', 'battle');
}
passive(MASTERS_OF_THE_ZEPHYR_ID, 'Masters of the Zephyr', {
  keepsModel: LEADER,
  wizardLevel: (unit) => (leaderLives(unit) ? 1 : 0),
  passiveGrants: (unit, _scenario, state) => (tzulAt(state, unit) ? {} : { keywords: ['FLY'] }),
  tracksPassedAcross: true,
});
activated({
  id: ONE_WITH_THE_WIND_ID,
  name: 'One with the Wind',
  phase: 'movement',
  turn: 'your',
  limit: 'unitTurn',
  can: (_scenario, state, unit) => !tzulAt(state, unit),
  targets: (scenario, state, unit) =>
    standing(
      scenario,
      (unit.passedAcross ?? [])
        .map((id) => state.units[id]!)
        .filter((e) => has(scenario, e, 'INFANTRY') || has(scenario, e, 'CAVALRY')),
    ),
  use: (ctx, unit, target) => {
    sendTzul(ctx, unit, target);
    note(ctx, `One with the Wind: Tzul is now next to ${target.name}.`);
  },
});
// "Passed across this phase": what an earlier phase's move crossed no longer counts.
HOOKS.startOfPhase.push((ctx, player) => {
  if (ctx.s.phase !== 'movement') return;
  for (const u of luminethUnits(ctx.scenario, ctx.s, player)) {
    if (isWarscroll(ctx.scenario, u, ZEPHYRITES)) delete u.passedAcross;
  }
});
activated({
  id: THE_LIVING_GALE_ID,
  name: 'The Living Gale',
  phase: 'shooting',
  turn: 'any',
  limit: 'unitTurn',
  targets: (_scenario, state, unit) => [tzulAt(state, unit) ?? []].flat(),
  use: (ctx, unit, target) => {
    sendTzul(ctx, unit);
    const roll = rollD3(ctx, unit.owner, `The Living Gale moves ${target.name}`);
    stateOf(ctx.s, unit.owner).gale = { unit: unit.id, target: target.id };
    pushMove(ctx, target, roll + 2 * runesFor(ctx.scenario, ctx.s, unit, 'wind'), {
      dice: [roll],
      throughCombat: true,
      by: unit.owner,
    });
  },
});
/** Once the target has been moved (or left): the Zephyrites' own move, when within 6" of it. */
HOOKS.afterActionChoices.push((ctx, player) => {
  const { scenario, s } = ctx;
  const { gale } = readState(s, player);
  if (!gale || s.stack.some((f) => f.t === 'place' && f.unit === gale.target)) return;
  delete stateOf(s, player).gale;
  const unit = s.units[gale.unit]!;
  const target = s.units[gale.target]!;
  if (unit.status !== 'battlefield' || target.status !== 'battlefield') return;
  if (!unitsWithin(scenario, unit, target, 6) || unitGrants(scenario, s, unit).cannotMove) return;
  const roll = abilityRoll(ctx, player, `The Living Gale moves ${unit.name}`);
  pushMove(ctx, unit, roll + 2 * runesFor(scenario, s, unit, 'wind'), {
    dice: [roll],
    throughCombat: true,
    endCombatOnlyWith: [],
  });
});

// ─── Alarith ──────────────────────────────────────────────────────────────────────

export const FORTITUDE_ID = '5231-14f6-329-5ebf';
export const MOUNTAIN_DAMAGED_ID = 'ebe4-5140-d5bd-1f50';
export const RAIN_OF_STONE_ID = '6991-4501-7520-7dca';
export const MOUNTAIN_LANDSLIDE_ID = '0405-956c-eb14-4cfe';

passive(FORTITUDE_ID, 'Fortitude of the Earth', {
  passiveGrants: (unit, scenario, state) =>
    runesFor(scenario, state, unit, 'mountain') >= 2 ? { saveCharacteristic: 3 } : {},
});
damagedAttacks(MOUNTAIN_DAMAGED_ID, 'Stoneheart Worldhammer', 3);
activated({
  id: RAIN_OF_STONE_ID,
  name: 'Rain of Stone',
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  targets: (scenario, state, unit) =>
    byPoints(scenario, combatTargets(scenario, state, unit)).sort(
      (a, b) => Number(b.charged) - Number(a.charged),
    ),
  use: (ctx, unit, target) => {
    const roll = rollD3(ctx, unit.owner, 'Rain of Stone') + (target.charged ? 2 : 0);
    if (roll >= 2) inflictMortalDamage(ctx, target, roll, 'Rain of Stone');
  },
});
landslide(MOUNTAIN_LANDSLIDE_ID, 'Stoneheart Worldhammer');

// ─── Ydrilan Riverblades ──────────────────────────────────────────────────────────

export const RELENTLESS_ID = 'd2a4-c3b8-7540-3ede';
export const WATERWAYS_ID = 'dcb0-8779-2edb-4133';
const WATERWAYS_EDGE = 6;

activated(
  {
    id: RELENTLESS_ID,
    name: 'Relentless as the Driving Current',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    can: (scenario, state, unit) =>
      inCombat(scenario, state, unit) && !unitGrants(scenario, state, unit).cannotMove,
    use: (ctx, unit) => {
      const dice = d6s(ctx, 2);
      ctx.events.push({
        t: 'roll',
        player: unit.owner,
        label: 'Relentless as the Driving Current',
        dice,
      });
      layTurn(ctx, unit, unit, RELENTLESS_ID, 'Relentless as the Driving Current');
      pushMove(ctx, unit, dice[0]! + dice[1]!, { dice, throughCombat: true, endInCombat: true });
    },
  },
  { effectPassesThroughEnemyModels: true },
);
/** The unit passes through enemy models in that move only. */
HOOKS.afterAction.push(({ s }, player) => {
  const flowing = s.effects?.find((e) => e.id === RELENTLESS_ID && e.owner === player);
  if (!flowing || s.stack.some((f) => f.t === 'place' && f.unit === flowing.targetUnit)) return;
  s.effects = s.effects!.filter((e) => e !== flowing);
});

activated({
  id: WATERWAYS_ID,
  name: 'Travel the Waterways',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  can: (scenario, state, unit) => !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere,
  use: (ctx, unit) => {
    // With the Rune of the River picked this battle round it can go anywhere.
    if (pickedThisRound(ctx.s, unit.owner, 'river')) return translocate(ctx, unit);
    ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 9,
      relocate: { kind: 'edge', reach: WATERWAYS_EDGE },
    });
  },
});

// ─── Vanari ───────────────────────────────────────────────────────────────────────

export const LOFTED_SHOTS_ID = '2704-8af1-c649-a984';
export const DAWNRIDER_CHARGE_ID = '9151-ceda-9ecf-de24';
export const LIGHTCALLER_ID = '64e8-a333-6ce7-6f27';
export const DAZZLING_LIGHT_ID = 'e4ce-87d6-131f-0be6';
export const BLINDING_BOLTS_ID = '828b-2328-c7a1-20aa';
export const SCRYHAWKS_ID = 'c482-2503-bb47-ebe6';
export const MASTERS_OF_COMBAT_ID = '5147-da36-b105-675b';
export const GUARDIANS_OF_THE_SCINARI_ID = '3dd8-7bf5-1be7-fdac';
export const ANTICIPATED_STRIKE_ID = 'b19f-515c-7a11-3fd9';
const SENTINELS_WARSCROLL = '49b1-940c-50a1-24c9';

activated(
  {
    id: LOFTED_SHOTS_ID,
    name: 'Lofted Shots',
    phase: 'shooting',
    turn: 'your',
    limit: 'unitTurn',
    can: (_scenario, _state, unit) => !unit.shot,
    use: (ctx, unit) => {
      layTurn(ctx, unit, unit, LOFTED_SHOTS_ID, 'Lofted Shots');
      note(ctx, `Lofted Shots: ${unit.name} shoots 6" further, with -1 to hit, this turn.`);
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.name === 'Auralan Bow'
        ? { ...weapon, range: weapon.range + LONGER_RANGE }
        : weapon,
    effectModifiers: (eff, sit) =>
      sit.mode === 'shoot' && sit.attacker.id === eff.targetUnit
        ? [{ stat: 'hit', value: -1, source: 'Lofted Shots' }]
        : [],
  },
);

passive(DAWNRIDER_CHARGE_ID, 'Dawnrider Charge', {
  weaponFor: (unit, weapon) =>
    unit.charged && weapon.name === 'Dawnrider Lances and Blades'
      ? { ...weapon, rend: weapon.rend + 1 }
      : weapon,
});

passive(LIGHTCALLER_ID, 'Myari Lightcaller', {
  keepsModel: LEADER,
  wizardLevel: (unit) => (leaderLives(unit) ? 1 : 0),
  passiveGrants: (unit) => (leaderLives(unit) ? { keywords: ['SCINARI'] } : {}),
});
objectiveSpell({
  id: DAZZLING_LIGHT_ID,
  name: 'Dazzling Light',
  castingValue: 6,
  text: '-1 to hit for enemy units contesting it.',
  range: 18,
  open: (state, caster, objective) =>
    state.objectives.find((o) => o.id === objective)?.controller !== caster.owner,
  hooks: {
    effectModifiers: (eff, sit, scenario, state) =>
      sit.attacker.owner !== eff.owner &&
      unitsContestingObjective(scenario, state, String(eff.data?.['objective'])).some(
        (u) => u.id === sit.attacker.id,
      )
        ? [{ stat: 'hit', value: -1, source: 'Dazzling Light' }]
        : [],
  },
});

/** The only enemy unit that all of `unit`'s shooting attacks targeted this turn, if there is one. */
function boltTarget(state: GameState, unit: UnitState): UnitState[] {
  const { bolts } = readState(state, unit.owner);
  const at = bolts?.turn === turnKey(state) ? (bolts.at[unit.id] ?? []) : [];
  return at.length === 1 ? [state.units[at[0]!]!] : [];
}
/** Notes which enemy units each Ballista shot at this turn. */
HOOKS.afterAction.push((ctx: Ctx, player) => {
  const { scenario, s } = ctx;
  const turn = turnKey(s);
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t !== 'attacks' || ev.mode !== 'shoot') continue;
    const unit = s.units[ev.attacker];
    if (unit?.owner !== player || unit.isManifestation) continue;
    if (!profileOf(scenario, unit).abilities.some((a) => a.id === BLINDING_BOLTS_ID)) continue;
    const st = stateOf(s, player);
    if (st.bolts?.turn !== turn) st.bolts = { turn, at: {} };
    const at = (st.bolts.at[unit.id] ??= []);
    if (!at.includes(ev.target)) at.push(ev.target);
  }
});
activated(
  {
    id: BLINDING_BOLTS_ID,
    name: 'Blinding Bolts',
    phase: 'shooting',
    turn: 'any',
    limit: 'armyTurn',
    targets: (scenario, state, unit) => standing(scenario, boltTarget(state, unit)),
    use: (ctx, unit, target) => {
      const bonus = has(ctx.scenario, target, 'MONSTER') ? 1 : 0;
      if (abilityRoll(ctx, unit.owner, 'Blinding Bolts') + bonus < 3) return;
      layTurn(ctx, unit, target, BLINDING_BOLTS_ID, 'Blinding Bolts');
      note(ctx, `Blinding Bolts: -1 to hit for ${target.name}'s attacks this turn.`);
    },
  },
  {
    effectModifiers: (eff, sit) =>
      sit.attacker.id === eff.targetUnit
        ? [{ stat: 'hit', value: -1, source: 'Blinding Bolts' }]
        : [],
  },
);
passive(SCRYHAWKS_ID, 'Scryhawks', {
  weaponFor: (unit, weapon, scenario, state) =>
    weapon.name === 'Starshard Bolts' &&
    luminethUnits(scenario, state, unit.owner).some(
      (u) => isWarscroll(scenario, u, SENTINELS_WARSCROLL) && inAura(scenario, u, unit),
    )
      ? { ...weapon, range: weapon.range + LONGER_RANGE }
      : weapon,
});

passive(MASTERS_OF_COMBAT_ID, 'Masters of Combat', {
  weaponFor: (unit, weapon, scenario, state) =>
    weapon.kind === 'melee'
      ? { ...weapon, rend: weapon.rend + runesFor(scenario, state, unit, 'strength') }
      : weapon,
});
passive(GUARDIANS_OF_THE_SCINARI_ID, 'Guardians of the Scinari', {
  auraGrants: (source, unit, scenario, state) => {
    if (unit.owner !== source.owner) return {};
    const guards = (hero: UnitState): boolean =>
      has(scenario, hero, 'SCINARI', 'HERO') &&
      unitWhollyWithin(scenario, source, hero, COMBAT_RANGE);
    const covered =
      unit.id === source.id
        ? luminethUnits(scenario, state, source.owner).some(guards)
        : guards(unit);
    return covered ? { ward: 5 } : {};
  },
});

passive(ANTICIPATED_STRIKE_ID, 'Anticipated Strike', {
  // Takes back what the weapon's Charge (+1 Damage) adds (`chargeDamage` in modifiers.ts).
  defenceModifiers: (self, sit) => {
    if (self.charged || sit.mode !== 'fight' || !sit.attacker.charged) return [];
    const extra = sit.weapon.abilities.reduce(
      (n, a) => n + (a.t === 'chargeDamage' ? a.value : 0),
      0,
    );
    return extra > 0
      ? [{ stat: 'damage', value: -extra, source: 'Anticipated Strike', appliesToCompanion: true }]
      : [];
  },
});
