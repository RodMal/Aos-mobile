/**
 * Idoneth Deepkin: the battle traits (Tides of Death and Twin Tides), the Gloomtide Shipwreck, the
 * battle formations and the enhancements. Readings are I975 onward
 * (`docs/factions/idoneth-deepkin.md`).
 */
import { joinedPiecesId, RISE_FROM_THE_DEPTHS_ID } from '../../engine/abilities/manifestations.js';
import { unitGrants } from '../../engine/abilities/effects.js';
import { mayShoot, weaponTargets } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, rollD3 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { rawEligibleFighters } from '../../engine/eligibility.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  combatTargets,
  inCombat,
  opponent,
  PHANTASMAL_RUIN_ID,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import type { Frame, GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { contestedObjective } from '../core/objectives.js';
import {
  armyHas,
  AURA,
  carriers,
  isWarscroll,
  isWizard,
  layTurn,
  markUsedThisTurn,
  usedThisTurn,
} from './factionCore.js';
import {
  has,
  hasRage,
  isCompanion,
  lay,
  note,
  plusAttacks,
  spendRage,
  turnKey,
  withAbility,
} from './khazaliteCore.js';
import { objectiveName, objectivesNear } from './khazaliteHolds.js';
import { abilityRoll, fightNow, part } from './khazaliteWarscrolls.js';
import {
  activated,
  AKHELIAN,
  ANSWERS,
  ask,
  askUnits,
  damagedBy,
  FIGHT_DECLARED,
  FIGHT_DONE,
  type FollowUp,
  hasFriendNear,
  HOOKS,
  idonethUnits,
  idonethWith,
  inAura,
  isIdoneth,
  ISHARANN,
  NAMARTI,
  passive,
  readState,
  SHOT_DONE,
  standing,
  stateOf,
  tideCaller,
  tideNow,
  tideOf,
  tideThisTurn,
  visibleFoes,
} from './idonethCore.js';
import { byPoints, critMortal, isOwnMelee, withWeaponAbility } from './nighthaunt.js';

// ─── ID4: Tides of Death ──────────────────────────────────────────────────────────

export const CONCEALING_TIDE_ID = 'be04-5479-f37e-a203';
export const SWIFT_TIDE_ID = '0656-4279-7aec-d19b';
export const SEAS_EMBRACE_ID = '12ed-8fb6-93d4-18ac';
export const UNPREDICTABLE_TIDE_ID = 'ad82-dde8-cdb2-9eb5';
export const INEXORABLE_TIDE_ID = '6721-3e17-45cb-be45';
export const STORMS_WRATH_ID = '5c7e-29d4-002d-d8f9';
export const FADE_LIKE_MIST_ID = '75ec-ad60-112f-f8d5';
export const FINDER_OF_WAYS_ID = '56b0-5ffe-baa0-cc9f';
export const TIDE_KEY = 'idTide';
export const CARRIED_KEY = 'idCarried';
const FINDER_KEY = 'idFinder';
const EDGE_REACH = 7;
const SET_UP_GAP = 9;
const FINDER_GAP = 7;

interface Tide {
  id: string;
  name: string;
  /** Any Hero Phase, or only your own. */
  turn: 'any' | 'your';
  /** The tide of the previous battle round it needs; without one it only cannot repeat itself. */
  after?: string;
  text: string;
}

/** The TIDAL abilities, those that follow another first: the default answer is the first usable. */
export const TIDES: readonly Tide[] = [
  {
    id: STORMS_WRATH_ID,
    name: "Storm's Wrath",
    turn: 'your',
    after: INEXORABLE_TIDE_ID,
    text: 'Crit (Mortal) for your melee weapons this turn',
  },
  {
    id: SEAS_EMBRACE_ID,
    name: "Sea's Embrace",
    turn: 'your',
    after: SWIFT_TIDE_ID,
    text: 'Strike-first for your units this turn',
  },
  {
    id: SWIFT_TIDE_ID,
    name: 'Swift Tide',
    turn: 'any',
    after: CONCEALING_TIDE_ID,
    text: 'your units can run and still shoot and charge this battle round. Sea’s Embrace can follow',
  },
  {
    id: INEXORABLE_TIDE_ID,
    name: 'Inexorable Tide',
    turn: 'any',
    after: UNPREDICTABLE_TIDE_ID,
    text: '-1 Rend for attacks at your units this battle round. Storm’s Wrath can follow',
  },
  {
    id: CONCEALING_TIDE_ID,
    name: 'Concealing Tide',
    turn: 'any',
    text: '-1 to hit your units that did not charge, this battle round. Swift Tide can follow',
  },
  {
    id: UNPREDICTABLE_TIDE_ID,
    name: 'Unpredictable Tide',
    turn: 'your',
    text: 'set a unit up again near a battlefield edge. Inexorable Tide can follow',
  },
];

/** Whether `unit` can be taken off the battlefield and set up again: not in combat, not held. */
export const canBeCarried = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  isIdoneth(scenario, unit) &&
  !inCombat(scenario, state, unit) &&
  !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere;

const carriedUnits = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  byPoints(
    scenario,
    idonethUnits(scenario, state, player).filter((u) => canBeCarried(scenario, state, u)),
  );

/** Whether `player` can use the TIDAL ability now (in a hero phase it allows). */
function tideOpen(scenario: Scenario, state: GameState, player: PlayerId, tide: Tide): boolean {
  if (tideOf(state, player, state.round)) return false;
  const before = tideOf(state, player, state.round - 1);
  if (tide.after ? before !== tide.after : before === tide.id) return false;
  return tide.id !== UNPREDICTABLE_TIDE_ID || carriedUnits(scenario, state, player).length > 0;
}

/** The TIDAL abilities `player` can use in this hero phase, the default one first. */
export const openTides = (scenario: Scenario, state: GameState, player: PlayerId): Tide[] =>
  TIDES.filter(
    (t) => (t.turn === 'any' || state.active === player) && tideOpen(scenario, state, player, t),
  );

function useTide(ctx: Ctx, player: PlayerId, id: string): void {
  const { s } = ctx;
  const tide = TIDES.find((t) => t.id === id)!;
  const st = stateOf(s, player);
  st.tides = [...(st.tides ?? []), { round: s.round, id, turn: turnKey(s) }];
  note(ctx, `Tides of Death: ${tide.name}.`);
  if (id !== UNPREDICTABLE_TIDE_ID) return;
  const units = carriedUnits(ctx.scenario, s, player);
  askUnits(
    ctx,
    player,
    CARRIED_KEY,
    tide.name,
    'Pick the unit to set up again: wholly within 7" of a battlefield edge, more than 9" from all enemy units.',
    units,
    { min: 1, max: armyHas(ctx.scenario, player, FADE_LIKE_MIST_ID) ? 2 : 1 },
    {},
    units.slice(0, 1).map((u) => u.id),
  );
}
ANSWERS.set(CARRIED_KEY, (ctx, player, ids) => carry(ctx, player, ids, 'edge'));

/**
 * Sets `ids` up again by 'Unpredictable Tide' (`edge`) or 'Steed of Tides' (`anywhere`), once a
 * Soulscryer that is not among them has been asked about (Finder of Ways).
 */
export function carry(ctx: Ctx, player: PlayerId, ids: string[], where: 'edge' | 'anywhere'): void {
  const guides = withAbility(ctx.scenario, ctx.s, player, FINDER_OF_WAYS_ID).filter(
    (u) => !ids.includes(u.id),
  );
  if (guides.length === 0) return setUpAgain(ctx, ids, where);
  askUnits(
    ctx,
    player,
    FINDER_KEY,
    'Finder of Ways',
    'Set up wholly within 12" of your Soulscryer and more than 7" from all enemy units instead?',
    guides,
    { min: 0, max: 1 },
    { units: ids.join(','), where },
    [],
  );
}
ANSWERS.set(FINDER_KEY, (ctx, _player, ids, data) =>
  setUpAgain(
    ctx,
    String(data['units']).split(','),
    data['where'] as 'edge' | 'anywhere',
    ids[0] ? ctx.s.units[ids[0]] : undefined,
  ),
);
function setUpAgain(ctx: Ctx, ids: string[], where: 'edge' | 'anywhere', guide?: UnitState): void {
  const relocate: Extract<Frame, { t: 'place' }>['relocate'] = guide
    ? { kind: 'emerge', target: guide.id, reach: AURA }
    : where === 'edge'
      ? { kind: 'edge', reach: EDGE_REACH }
      : { kind: 'shadowLeap' };
  // The last set-up pushed is made first.
  for (const id of [...ids].reverse()) {
    ctx.s.stack.push({
      t: 'place',
      unit: id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: guide ? FINDER_GAP : SET_UP_GAP,
      relocate,
    });
  }
}

// A tide is offered as your hero phase starts; one you passed on stays on your general's panel, and
// the Any Hero Phase tides are offered in the enemy hero phase too (I976).
HOOKS.startOfPhase.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (s.phase !== 'hero' || s.active !== player || !tideCaller(scenario, s, player)) return;
  const open = openTides(scenario, s, player);
  if (open.length === 0) return;
  ask(ctx, player, TIDE_KEY, {
    title: 'Tides of Death',
    prompt: 'Pick this battle round’s tide.',
    options: open.map((t) => ({ id: t.id, label: t.name, detail: t.text })),
    min: 0,
    max: 1,
    defaults: [open[0]!.id],
  });
});
ANSWERS.set(TIDE_KEY, (ctx, player, ids) => {
  if (ids[0]) useTide(ctx, player, ids[0]);
});
for (const tide of TIDES) {
  activated({
    id: tide.id,
    name: tide.name,
    phase: 'hero',
    turn: tide.turn,
    limit: 'armyTurn',
    users: (scenario, state, player) => {
      const caller = armyHas(scenario, player, tide.id) && tideCaller(scenario, state, player);
      return caller ? [caller] : [];
    },
    can: (scenario, state, unit) => tideOpen(scenario, state, unit.owner, tide),
    use: (ctx, unit) => useTide(ctx, unit.owner, tide.id),
  });
}

/** This battle round's tide in a few words, for `unit`'s panel; empty for other units. */
export const tideText = (scenario: Scenario, state: GameState, unit: UnitState): string =>
  isIdoneth(scenario, unit)
    ? (TIDES.find((t) => t.id === tideOf(state, unit.owner, state.round))?.name ?? '')
    : '';

const TIDE_EFFECTS = part(CONCEALING_TIDE_ID, 'effects', 'Tides of Death', {
  effectModifiers: (eff, { attacker, target, weapon }, scenario, state) => {
    if (attacker.owner === eff.owner || target.owner !== eff.owner) return [];
    if (!isIdoneth(scenario, target)) return [];
    if (tideNow(state, eff.owner, CONCEALING_TIDE_ID)) {
      return target.charged || target.chargeDeclared
        ? []
        : [{ stat: 'hit', value: -1, source: 'Concealing Tide' }];
    }
    return tideNow(state, eff.owner, INEXORABLE_TIDE_ID) && weapon.rend > 0
      ? [{ stat: 'rend', value: -1, source: 'Inexorable Tide' }]
      : [];
  },
  effectAuraGrants: (eff, unit, scenario, state) => {
    if (unit.owner !== eff.owner || !isIdoneth(scenario, unit)) return {};
    if (tideNow(state, eff.owner, SWIFT_TIDE_ID)) return { runAndShoot: true, runAndCharge: true };
    return tideThisTurn(state, eff.owner, SEAS_EMBRACE_ID) ? { keywords: ['STRIKE-FIRST'] } : {};
  },
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner &&
    weapon.kind === 'melee' &&
    isIdoneth(scenario, unit) &&
    tideThisTurn(state, eff.owner, STORMS_WRATH_ID)
      ? critMortal(weapon)
      : weapon,
});
/** The effects of the tides, laid once for the army. */
export function layTides(ctx: Ctx, player: PlayerId): void {
  if (ctx.s.effects?.some((e) => e.id === TIDE_EFFECTS && e.owner === player)) return;
  const army = `${player}:idoneth-tides`;
  const source = { id: army, owner: player } as UnitState;
  lay(ctx, source, army, TIDE_EFFECTS, 'Tides of Death', 'battle');
}
HOOKS.startOfRound.push(layTides);

// ─── ID4: Twin Tides, and units that attack straight after another ────────────────

export const TWIN_TIDES_ID = '1fbe-750e-1ee9-8f54';
export const TWIN_FIGHT_KEY = 'idTwinFight';
export const TWIN_SHOT_KEY = 'idTwinShot';
/** The pile-in and combat range within which a second unit can still reach a damaged enemy unit. */
const TWIN_REACH = 2 * COMBAT_RANGE;

/** Whether `unit` can be picked to fight now. */
export const canFightNext = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  !unit.fought && rawEligibleFighters(scenario, state, unit.owner).some((u) => u.id === unit.id);

/** Has `next` fight straight after `after`, unless it already waits to (I979). */
export function fightsAfter(ctx: Ctx, player: PlayerId, follow: FollowUp): boolean {
  const st = stateOf(ctx.s, player);
  if (st.follow?.some((f) => f.next === follow.next)) return false;
  st.follow = [...(st.follow ?? []), follow];
  return true;
}

passive(TWIN_TIDES_ID, 'Twin Tides', { kind: 'activated' });
const TWIN_FIGHT = part(TWIN_TIDES_ID, 'fight', 'Twin Tides', {
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && isOwnMelee(weapon) ? plusAttacks(weapon, 1) : weapon,
  effectFightTargets: (eff, _attacker, targets) => {
    const only = String(eff.data?.['only'] ?? '').split(',');
    return targets.filter((t) => only.includes(t.id));
  },
});
FIGHT_DECLARED.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  if (!armyHas(scenario, player, TWIN_TIDES_ID) || !has(scenario, unit, AKHELIAN)) return;
  if (s.phase !== 'combat' || usedThisTurn(s, player, TWIN_TIDES_ID)) return;
  const units = byPoints(
    scenario,
    idonethWith(scenario, s, player, NAMARTI).filter(
      (u) => u.id !== unit.id && canFightNext(scenario, s, u),
    ),
  );
  if (units.length === 0) return;
  const foes = combatTargets(scenario, s, unit);
  const beside = units.find((u) => combatTargets(scenario, s, u).some((e) => foes.includes(e)));
  askUnits(
    ctx,
    player,
    TWIN_FIGHT_KEY,
    'Twin Tides',
    `Pick a Namarti unit to fight straight after ${unit.name}, with +1 Attacks, at the enemy units ${unit.name} damages.`,
    units,
    { min: 0, max: 1 },
    { after: unit.id },
    beside ? [beside.id] : [],
  );
});
ANSWERS.set(TWIN_FIGHT_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  const follow: FollowUp = { after: String(data['after']), next: ids[0], by: 'twinTides' };
  if (fightsAfter(ctx, player, follow)) markUsedThisTurn(ctx.s, player, TWIN_TIDES_ID);
});
FIGHT_DONE.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  const all = readState(s, player).follow ?? [];
  const waiting = all.filter((f) => f.after === unit.id);
  if (waiting.length === 0) return;
  stateOf(s, player).follow = all.filter((f) => f.after !== unit.id);
  if (s.phase !== 'combat') return;
  const hurt = damagedBy(s, unit, 'fought').filter((e) => e.status === 'battlefield');
  while (waiting.length > 0) {
    const f = waiting.shift()!;
    const next = s.units[f.next]!;
    if (f.by === 'twinTides') f.only ??= hurt.map((e) => e.id);
    const reachable =
      !f.only ||
      f.only.some(
        (id) =>
          s.units[id]!.status === 'battlefield' &&
          unitsWithin(scenario, next, s.units[id]!, TWIN_REACH),
      );
    if (!reachable || !canFightNext(scenario, s, next)) continue;
    if (f.only) {
      const data = { only: f.only.join(',') };
      lay(ctx, unit, next.id, TWIN_FIGHT, 'Twin Tides', 'phase', data);
    }
    const name = f.by === 'twinTides' ? 'Twin Tides' : 'Thrallmaster';
    note(ctx, `${name}: ${next.name} fights next.`);
    // Any other unit that was to follow `unit` follows this one.
    stateOf(s, player).follow = [
      ...(stateOf(s, player).follow ?? []),
      ...waiting.map((w) => ({
        ...w,
        after: next.id,
        ...(w.by === 'twinTides' ? { only: w.only ?? hurt.map((e) => e.id) } : {}),
      })),
    ];
    fightNow(ctx, next);
    return;
  }
});
HOOKS.startOfPhase.push((ctx, player) => {
  if (readState(ctx.s, player).follow) delete stateOf(ctx.s, player).follow;
});

// In your own shooting phase every unit can shoot anyway: the shot is offered when an Akhelian unit
// shoots at another time, with Covering Fire (I980).
SHOT_DONE.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  if (!armyHas(scenario, player, TWIN_TIDES_ID) || !has(scenario, unit, AKHELIAN)) return;
  if (usedThisTurn(s, player, TWIN_TIDES_ID)) return;
  if (s.active === player && s.phase === 'shooting') return;
  const units = byPoints(
    scenario,
    idonethWith(scenario, s, player, NAMARTI).filter((u) => {
      const grants = unitGrants(scenario, s, u);
      return (
        u.id !== unit.id &&
        mayShoot(u, grants.runAndShoot, grants.retreatAndShoot) &&
        weaponTargets(scenario, s, u, 'shoot').length > 0
      );
    }),
  );
  if (units.length === 0) return;
  askUnits(
    ctx,
    player,
    TWIN_SHOT_KEY,
    'Twin Tides',
    `Pick a Namarti unit to shoot straight after ${unit.name}.`,
    units,
    { min: 0, max: 1 },
  );
});
ANSWERS.set(TWIN_SHOT_KEY, (ctx, player, ids) => {
  if (!ids[0]) return;
  markUsedThisTurn(ctx.s, player, TWIN_TIDES_ID);
  note(ctx, `Twin Tides: ${ctx.s.units[ids[0]]!.name} shoots next.`);
  ctx.s.stack.push({ t: 'targets', unit: ids[0], mode: 'shoot' });
});

// ─── ID4: Gloomtide Shipwreck ─────────────────────────────────────────────────────

export const GUARDIANS_OF_THE_DEEP_ID = 'f97b-a741-5349-16e4';
export const SHIPWRECK_WARSCROLL = 'cdd1-4012-45ab-ed95';
const GUARDIANS_RANGE = 6;

/** The army's Gloomtide Shipwrecks on the battlefield: 1 of two pieces, or 2. */
export const shipwrecks = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  Object.values(state.units).filter(
    (u) =>
      u.owner === player &&
      u.status === 'battlefield' &&
      isWarscroll(scenario, u, SHIPWRECK_WARSCROLL),
  );

// Both pieces are set up as faction terrain is; two within 3" of each other are then 1 terrain
// feature with a Health of 14 (I977).
passive(RISE_FROM_THE_DEPTHS_ID, 'Rise from the Depths', { kind: 'activated' });
HOOKS.startOfRound.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (s.round !== 1) return;
  const [first, second] = shipwrecks(scenario, s, player);
  if (!first || !second || !unitsWithin(scenario, first, second, COMBAT_RANGE)) return;
  first.models = [...first.models, ...second.models];
  first.profileId = joinedPiecesId(first.profileId);
  s.units = Object.fromEntries(Object.entries(s.units).filter(([id]) => id !== second.id));
  s.unitOrder = s.unitOrder.filter((id) => id !== second.id);
  note(ctx, 'Rise from the Depths: the two pieces are 1 terrain feature with a Health of 14.');
});

standing(GUARDIANS_OF_THE_DEEP_ID, 'Guardians of the Deep', {
  effectModifiers: (eff, { target }, scenario, state) =>
    target.owner === eff.owner &&
    isIdoneth(scenario, target) &&
    (has(scenario, target, 'INFANTRY') || has(scenario, target, 'CAVALRY')) &&
    shipwrecks(scenario, state, eff.owner).some((w) =>
      unitWhollyWithin(scenario, w, target, GUARDIANS_RANGE),
    )
      ? [{ stat: 'save', value: 1, source: 'Guardians of the Deep' }]
      : [],
});

passive(PHANTASMAL_RUIN_ID, 'Phantasmal Ruin', {
  onPassedAcross: (ctx, terrain, unit) => {
    const roll = rollD3(ctx, terrain.owner, `Phantasmal Ruin on ${unit.name}`);
    if (roll >= 2) inflictMortalDamage(ctx, unit, roll, 'Phantasmal Ruin');
  },
});

// ─── ID4: battle formations ───────────────────────────────────────────────────────

export const SURGE_FORWARD_ID = 'f4cc-a442-af58-79e3';
export const WISDOM_OF_THE_DEEP_ID = 'f7d1-e7a5-a821-195c';
export const FEROCIOUS_PREDATORS_ID = 'd772-f817-c14b-cc40';

// Fade Like Mist works through 'Unpredictable Tide' above.
passive(FADE_LIKE_MIST_ID, 'Fade Like Mist');

standing(SURGE_FORWARD_ID, 'Surge Forward', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    isIdoneth(scenario, unit) &&
    has(scenario, unit, NAMARTI) &&
    idonethWith(scenario, state, eff.owner, AKHELIAN).some((a) => inAura(scenario, a, unit))
      ? { runReroll: 'Surge Forward', chargeReroll: 'Surge Forward' }
      : {},
});

/** Wisdom of the Deep: 1 for an Isharann unit in the combat range of another, else 0. */
export const wisdom = (scenario: Scenario, state: GameState, unit: UnitState): number =>
  armyHas(scenario, unit.owner, WISDOM_OF_THE_DEEP_ID) &&
  isIdoneth(scenario, unit) &&
  has(scenario, unit, ISHARANN) &&
  hasFriendNear(scenario, state, unit, ISHARANN, COMBAT_RANGE)
    ? 1
    : 0;
standing(WISDOM_OF_THE_DEEP_ID, 'Wisdom of the Deep', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner && wisdom(scenario, state, unit) > 0 ? { castingRollBonus: 1 } : {},
});

standing(FEROCIOUS_PREDATORS_ID, 'Ferocious Predators', {
  effectModifiers: (eff, { attacker, mode, weapon }, scenario) =>
    mode === 'fight' &&
    attacker.owner === eff.owner &&
    isCompanion(weapon) &&
    isIdoneth(scenario, attacker) &&
    has(scenario, attacker, AKHELIAN)
      ? [{ stat: 'hit', value: 1, source: 'Ferocious Predators', appliesToCompanion: true }]
      : [],
});

// ─── ID4: heroic traits ───────────────────────────────────────────────────────────

export const FANGMORA_ID = '747c-225e-79b5-2c16';
export const NIGHTMARE_LEGACY_ID = 'aa8e-356f-d05e-c83';
export const HUNTER_OF_SOULS_ID = 'dd1b-63d0-f7bb-a019';
export const ABYSSAL_DWELLER_ID = '833d-c45f-18dd-7233';
export const CURSED_LINEAGE_ID = '9509-14ba-a28f-9fb0';
export const KIR_NADARR_ID = '5184-cf50-543b-115c';
const HUNTER_KEY = 'idHunter';
export const DWELLER_KEY = 'idDweller';
const KIR_NADARR_KEY = 'idKirNadarr';
const LEGACY_RANGE = 6;
const LEGACY_CONTROL = -3;
const DWELLER_RANGE = 18;

passive(FANGMORA_ID, 'Form of the Fangmora', {
  passiveGrants: () => ({ unmodifiedHitsFailUpTo: 3 }),
});

standing(NIGHTMARE_LEGACY_ID, 'Nightmare Legacy', {
  effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
    unit.owner !== eff.owner &&
    carriers(scenario, state, eff.owner, NIGHTMARE_LEGACY_ID).some((h) =>
      unitsWithin(scenario, h, unit, LEGACY_RANGE),
    )
      ? LEGACY_CONTROL
      : 0,
});

const PREY = ['CAVALRY', 'INFANTRY', 'MONSTER'] as const;
passive(HUNTER_OF_SOULS_ID, 'Hunter of Souls', {
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee'
      ? withWeaponAbility(weapon, {
          t: 'anti',
          keyword: String(eff.data?.['prey']),
          rend: 1,
        })
      : weapon,
});
/** Asked as the first battle round starts, with the opponent's army in view. */
HOOKS.startOfRound.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (s.round !== 1 || readState(s, player).deployed) return;
  stateOf(s, player).deployed = true;
  const [bearer] = carriers(scenario, s, player, HUNTER_OF_SOULS_ID);
  if (!bearer) return;
  const points = (prey: string): number =>
    scenario.armies[opponent(player)].units.reduce(
      (n, u) => n + (u.profile.keywords.includes(prey) ? u.profile.points : 0),
      0,
    );
  const best = [...PREY].sort((a, b) => points(b) - points(a))[0]!;
  const label = (prey: string): string => prey[0]! + prey.slice(1).toLowerCase();
  ask(ctx, player, HUNTER_KEY, {
    title: 'Hunter of Souls',
    prompt: `Pick what ${bearer.name}’s melee weapons have +1 Rend against for the whole battle.`,
    options: PREY.map((p) => ({ id: p, label: label(p) })),
    min: 1,
    max: 1,
    defaults: [best],
    data: { unit: bearer.id },
  });
});
ANSWERS.set(HUNTER_KEY, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const prey = ids[0]!;
  lay(ctx, unit, unit.id, HUNTER_OF_SOULS_ID, `Hunter of Souls: ${prey.toLowerCase()}`, 'battle', {
    prey,
  });
});

activated(
  {
    id: ABYSSAL_DWELLER_ID,
    name: 'Abyssal Dweller',
    phase: 'hero',
    turn: 'any',
    limit: 'armyBattle',
    can: (scenario, state, unit) => objectivesNear(scenario, state, unit, DWELLER_RANGE).length > 0,
    use: (ctx, unit) => {
      const near = objectivesNear(ctx.scenario, ctx.s, unit, DWELLER_RANGE);
      ask(ctx, unit.owner, DWELLER_KEY, {
        title: 'Abyssal Dweller',
        prompt:
          'Pick an objective: enemy units contesting it cannot run, retreat or charge for the rest of the battle.',
        options: near.map((o) => ({ id: o.id, label: objectiveName(o.id) })),
        min: 1,
        max: 1,
        defaults: [near[0]!.id],
        data: { unit: unit.id },
      });
    },
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) =>
      unit.owner !== eff.owner &&
      !unit.isManifestation &&
      aliveIndices(unit).some(
        (i) => contestedObjective(scenario, unit, i, state)?.id === eff.data?.['objective'],
      )
        ? { cannotRun: true, cannotRetreat: true, cannotCharge: true }
        : {},
  },
);
ANSWERS.set(DWELLER_KEY, (ctx, player, ids, data) => {
  const objective = ids[0]!;
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = `${player}:${ABYSSAL_DWELLER_ID}`;
  lay(ctx, unit, target, ABYSSAL_DWELLER_ID, 'Abyssal Dweller', 'battle', { objective });
  note(ctx, `Abyssal Dweller: enemy units are held at ${objectiveName(objective)}.`);
});

activated({
  id: CURSED_LINEAGE_ID,
  name: 'Cursed Lineage',
  phase: 'end',
  turn: 'your',
  limit: 'unitTurn',
  prompt: 'roll a dice for each point of your opponent’s fury level at an enemy unit?',
  can: (_scenario, state, unit) => (state.players[opponent(unit.owner)].furyLevel ?? 0) > 0,
  targets: (scenario, state, unit) => visibleFoes(scenario, state, unit, AURA),
  use: (ctx, unit, target) =>
    mortalOn(
      ctx,
      unit,
      target,
      'Cursed Lineage',
      ctx.s.players[opponent(unit.owner)].furyLevel ?? 0,
      3,
    ),
});

/** Rolls `n` dice, each of `on` or more 1 mortal damage on `target`; returns how much. */
export function mortalOn(
  ctx: Ctx,
  unit: UnitState,
  target: UnitState,
  label: string,
  n: number,
  on: number,
): number {
  const dice = d6s(ctx, n);
  ctx.events.push({ t: 'roll', player: unit.owner, label, dice });
  const mortal = dice.filter((d) => d >= on).length;
  if (mortal > 0) inflictMortalDamage(ctx, target, mortal, label);
  return mortal;
}

activated(
  {
    id: KIR_NADARR_ID,
    name: 'Adherent of Kir-Nadarr',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    targets: (scenario, state, unit) => visibleFoes(scenario, state, unit, AURA),
    use: (ctx, unit, target) => {
      const data = { unit: unit.id, target: target.id };
      if (!hasRage(ctx.s, unit.owner)) return kirNadarr(ctx, data, false);
      ask(ctx, unit.owner, KIR_NADARR_KEY, {
        title: 'Adherent of Kir-Nadarr',
        prompt: 'Spend 1 rage dice so that it works for certain, or roll for it (3+)?',
        options: [{ id: 'spend', label: 'Spend 1 rage dice' }],
        min: 0,
        max: 1,
        defaults: ['spend'],
        data,
      });
    },
  },
  {
    effectIgnoresNegativeHitWound: (eff, { attacker, target, mode }, scenario) =>
      mode === 'fight' &&
      target.id === eff.targetUnit &&
      attacker.owner === eff.owner &&
      isIdoneth(scenario, attacker),
  },
);
function kirNadarr(ctx: Ctx, data: Readonly<Record<string, unknown>>, spend: boolean): void {
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  if (spend) spendRage(ctx, unit.owner, 'Adherent of Kir-Nadarr');
  else if (abilityRoll(ctx, unit.owner, 'Adherent of Kir-Nadarr') < 3) return;
  layTurn(ctx, unit, target, KIR_NADARR_ID, 'Adherent of Kir-Nadarr');
  note(ctx, `Adherent of Kir-Nadarr: no negative hit or wound modifiers against ${target.name}.`);
}
ANSWERS.set(KIR_NADARR_KEY, (ctx, _player, ids, data) => kirNadarr(ctx, data, ids.length > 0));

// ─── ID4: artefacts of power ──────────────────────────────────────────────────────

export const LIFEKELP_POD_ID = 'd09c-a1b3-e4bc-6a34';
export const DRITCHLEECH_ID = 'e5f2-76b5-1f9f-147';
export const CYTHAI_ID = '22dd-2e7f-97b6-7ecd';
const DRITCHLEECH_RANGE = 18;

/** Damaged Idoneth Cavalry in the bearer's combat range, itself included. */
const kelpUnits = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  idonethWith(scenario, state, unit.owner, 'CAVALRY').filter(
    (u) => u.damage > 0 && unitsWithin(scenario, unit, u, COMBAT_RANGE),
  );
activated({
  id: LIFEKELP_POD_ID,
  name: 'Lifekelp Pod',
  phase: 'movement',
  turn: 'any',
  limit: 'unitTurn',
  can: (scenario, state, unit) => kelpUnits(scenario, state, unit).length > 0,
  use: (ctx, unit) => {
    for (const u of kelpUnits(ctx.scenario, ctx.s, unit)) {
      healUnit(ctx, u, rollD3(ctx, unit.owner, `Lifekelp Pod: ${u.name}`), 'Lifekelp Pod');
    }
  },
});

standing(DRITCHLEECH_ID, 'Dritchleech', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner !== eff.owner &&
    isWizard(scenario, unit) &&
    carriers(scenario, state, eff.owner, DRITCHLEECH_ID).some((h) =>
      unitsWithin(scenario, h, unit, DRITCHLEECH_RANGE),
    )
      ? { castingRollBonus: -1 }
      : {},
});
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  const failed = ctx.events.filter(
    (e) => e.t === 'cast' && !e.success && s.units[e.unit]?.owner === opponent(player),
  ).length;
  if (failed === 0) return;
  for (const h of carriers(scenario, s, player, DRITCHLEECH_ID)) {
    healUnit(ctx, h, failed, 'Dritchleech');
  }
});

standing(CYTHAI_ID, 'Armour of the Cythai', {
  effectModifiers: (eff, { attacker, mode }, scenario, state) =>
    mode === 'fight' &&
    attacker.owner !== eff.owner &&
    carriers(scenario, state, eff.owner, CYTHAI_ID).some(
      (h) => !h.charged && unitsWithin(scenario, h, attacker, COMBAT_RANGE),
    )
      ? [{ stat: 'hit', value: -1, source: 'Armour of the Cythai' }]
      : [],
});

// ─── ID4: Ethersea Companions ─────────────────────────────────────────────────────

export const BARNACLES_ID = '32a8-214e-708a-8f7c';
export const ANEMONE_ID = '91d1-e6ed-19c3-869c';
export const SEA_NETTLES_ID = 'ed84-ee53-0b23-db94';

passive(BARNACLES_ID, 'Ironshell Barnacles', {
  defenceModifiers: (self, { weapon }, scenario) => {
    // A fixed Damage characteristic of 1 stays 1 (I983).
    if (has(scenario, self, 'INFANTRY') && (weapon.damage.n > 0 || weapon.damage.plus > 1)) {
      return [
        { stat: 'damage', value: -1, source: 'Ironshell Barnacles', appliesToCompanion: true },
      ];
    }
    return has(scenario, self, 'CAVALRY') && weapon.rend > 0
      ? [{ stat: 'rend', value: -1, source: 'Ironshell Barnacles' }]
      : [];
  },
  passiveGrants: (unit, scenario) =>
    has(scenario, unit, 'MONSTER') ? { ignoreNegativeMoveRolls: true } : {},
});

activated(
  {
    id: ANEMONE_ID,
    name: 'Stonefoot Anemone',
    phase: 'movement',
    turn: 'your',
    limit: 'unitTurn',
    targets: (scenario, state, unit) =>
      visibleFoes(scenario, state, unit, AURA).filter(
        (e) => !unitGrants(scenario, state, e).cannotMove,
      ),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Stonefoot Anemone') < 3) return;
      layTurn(ctx, unit, target, ANEMONE_ID, 'Stonefoot Anemone');
      note(ctx, `Stonefoot Anemone: ${target.name} cannot move this turn.`);
    },
  },
  { effectGrants: () => ({ cannotMove: true }) },
);

/** The unit with the Sea Nettles while its target is in combat with it. */
const stung = (
  scenario: Scenario,
  state: GameState,
  source: string,
  unit: UnitState,
): string | undefined => {
  const bearer = state.units[source];
  return bearer?.status === 'battlefield' && unitsWithin(scenario, bearer, unit, COMBAT_RANGE)
    ? bearer.id
    : undefined;
};
activated(
  {
    id: SEA_NETTLES_ID,
    name: 'Aqshian Sea Nettles (1 rage dice)',
    phase: 'charge',
    turn: 'any',
    limit: 'unitTurn',
    can: (_scenario, state, unit) => hasRage(state, unit.owner),
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        combatTargets(scenario, state, unit).filter((e) => e.charged),
      ),
    use: (ctx, unit, target) => {
      spendRage(ctx, unit.owner, 'Aqshian Sea Nettles');
      layTurn(ctx, unit, target, SEA_NETTLES_ID, 'Aqshian Sea Nettles');
      note(ctx, `Aqshian Sea Nettles: ${target.name} must fight first, at ${unit.name}.`);
    },
  },
  {
    name: 'Aqshian Sea Nettles',
    effectFightsFirst: true,
    effectPileInTarget: (eff, unit, scenario, state) =>
      unit.id === eff.targetUnit ? stung(scenario, state, eff.sourceUnit, unit) : undefined,
    effectForcedFightTarget: (eff, attacker, scenario, state) =>
      attacker.id === eff.targetUnit ? stung(scenario, state, eff.sourceUnit, attacker) : undefined,
  },
);
