/**
 * Flesh-eater Courts: the battle traits and their Delusions, the Charnel Throne, the battle
 * formations and the enhancements. Readings are I1000 onward (`docs/factions/flesh-eater-courts.md`).
 */
import { warscrollById } from '../../data/catalog.js';
import {
  isRampageAbility,
  pileInPrevented,
  rampagePrevented,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { useCommandOn } from '../../engine/commands.js';
import { rollD3, type Ctx } from '../../engine/ctx.js';
import { destroyUnit, healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { commandBlocker } from '../../engine/eligibility.js';
import { pileInDistance } from '../../engine/movement.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  enemiesInCombat,
  enemiesWithin,
  footprintWhollyWithin,
  inCombat,
  modelFootprint,
  profileOf,
  unitFootprints,
  unitsWithin,
} from '../../engine/query.js';
import type { GameState, PlayerId, PlayerState, Scenario, UnitState } from '../../engine/types.js';
import { contestedObjective } from '../core/objectives.js';
import {
  carriers,
  isWarscroll,
  layTurn,
  markUsedThisTurn,
  pushMove,
  usedThisTurn,
} from './factionCore.js';
import {
  ABHORRANT,
  activated,
  ANSWERS,
  ask,
  auraUnits,
  believes,
  chargeRollOf,
  courtHas,
  courtUnits,
  courtWith,
  DELUSIONS,
  type Delusion,
  delusion,
  deluded,
  dullPower,
  HERO,
  HOOKS,
  inAura,
  INFANTRY,
  isKnights,
  isMenagerie,
  isSerfs,
  KNIGHTS,
  moreAttacks,
  nearHero,
  NOBLE,
  openDelusions,
  passive,
  plusRend,
  readState,
  returnUpTo,
  SERFS,
  spokesman,
  standing,
  stateOf,
  THRONE_WARSCROLL,
  turnNumber,
} from './fleshEaterCore.js';
import { mortalOn } from './idoneth.js';
import {
  has,
  hasRage,
  isArmyUnit,
  lay,
  note,
  spendRage,
  turnKey,
  unitChoices,
} from './khazaliteCore.js';
import { objectiveName, objectivesNear } from './khazaliteHolds.js';
import { abilityRoll, foesNear, part } from './khazaliteWarscrolls.js';
import { byPoints, isOwnMelee } from './nighthaunt.js';
import { fallen } from './nighthauntHeroes.js';

const AURA = 12;

// ─── FE4: battle traits ───────────────────────────────────────────────────────────

export const ROYAL_BLOOD_ID = '553c-b735-f1c2-3160';
export const SUMMON_SUBJECTS_ID = '90f3-2f42-7021-6c34';
export const MUSTER_GUARD_ID = '4800-bf55-2c3e-a583';
export const FEEDING_FRENZY_ID = '1e44-2af5-e615-9adc';
export const KINGDOM_DELUDED_ID = '616a-b307-3551-d5ee';
export const GLORIOUS_BANQUET_ID = 'c124-d108-88cd-cc6f';
export const SPLENDID_PAGEANT_ID = 'b76f-37ac-6e07-8d4e';
const MUSTER_KEY = 'feMuster';
export const DELUSION_KEY = 'feDelusion';
const EDGE_REACH = 6;
const SET_UP_GAP = 9;
const SERFS_BACK = 3;
const KNIGHTS_BACK = 1;
const PAGEANT_RUN = 4;
const PAGEANT_SIGHT = 6;
const PAGEANT_MODELS = 5;

const hurtAbhorrants = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  courtWith(scenario, state, player, ABHORRANT).filter((u) => u.damage > 0);

activated({
  id: ROYAL_BLOOD_ID,
  name: 'Royal Blood',
  phase: 'hero',
  turn: 'your',
  limit: 'armyTurn',
  users: (scenario, state, player) => spokesman(scenario, hurtAbhorrants(scenario, state, player)),
  use: (ctx, user) => {
    for (const unit of hurtAbhorrants(ctx.scenario, ctx.s, user.owner)) {
      const n = rollD3(ctx, user.owner, `Royal Blood: ${unit.name}`);
      healUnit(ctx, unit, n, 'Royal Blood');
    }
  },
});

activated(
  {
    id: SUMMON_SUBJECTS_ID,
    name: 'Summon Loyal Subjects (1 CP)',
    phase: 'movement',
    turn: 'your',
    limit: 'armyTurn',
    users: (scenario, state, player) =>
      spokesman(
        scenario,
        courtWith(scenario, state, player, ABHORRANT).filter(
          (u) => !commandBlocker(scenario, state, player, 'summonLoyalSubjects', u),
        ),
      ),
    targets: (scenario, state, unit) =>
      fallen(scenario, state, unit.owner, (u) => isSerfs(scenario, u) || isKnights(scenario, u)),
    use: summonSubjects,
  },
  { name: 'Summon Loyal Subjects', kind: 'command' },
);
function summonSubjects(ctx: Ctx, user: UnitState, target: UnitState): void {
  const { s } = ctx;
  const player = JSON.parse(JSON.stringify(s.players[user.owner])) as PlayerState;
  // Declining to set the unit up takes the command back, its use included.
  player.usedOncePerTurn = (player.usedOncePerTurn ?? []).filter((id) => id !== SUMMON_SUBJECTS_ID);
  const undo = { unit: JSON.parse(JSON.stringify(target)) as UnitState, player };
  if (!useCommandOn(ctx, 'summonLoyalSubjects', user)) return;
  const keep = Math.ceil(target.models.length / 2);
  target.models.forEach((m, i) => {
    m.alive = i < keep;
  });
  target.damage = 0;
  target.maxModels = keep;
  // Core 24.2: a replacement unit cannot be replaced again.
  target.replaced = true;
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    minEnemyGap: SET_UP_GAP,
    replacement: { undo, edge: EDGE_REACH },
  });
}

// ─── Muster Guard ───

/** How many models the abilities of the court return to `unit` at a time. */
const backTo = (scenario: Scenario, unit: UnitState): number =>
  isSerfs(scenario, unit) ? SERFS_BACK : KNIGHTS_BACK;

export const canGetBack = (unit: UnitState): boolean =>
  unit.models.some((m) => !m.alive) &&
  unit.models.filter((m) => m.alive).length < (unit.maxModels ?? unit.models.length);

/** Serfs and Knights wholly within 12" of `source` with slain models that can return. */
export const musterable = (scenario: Scenario, state: GameState, source: UnitState): UnitState[] =>
  byPoints(
    scenario,
    auraUnits(scenario, state, source).filter(
      (u) => (isSerfs(scenario, u) || isKnights(scenario, u)) && canGetBack(u),
    ),
  );

/** Returns models to a Serfs unit (up to 3) or a Knights unit (1). */
export function bringBack(ctx: Ctx, unit: UnitState, name: string): void {
  const n = returnUpTo(ctx, unit, backTo(ctx.scenario, unit));
  note(ctx, `${name}: ${n} slain model(s) return to ${unit.name}.`);
}

const musteredNow = (state: GameState, player: PlayerId): string[] => {
  const now = readState(state, player).mustered;
  return now?.turn === turnKey(state) ? now.units : [];
};

const musterFor = (scenario: Scenario, state: GameState, noble: UnitState): UnitState[] =>
  musterable(scenario, state, noble).filter((u) => !musteredNow(state, noble.owner).includes(u.id));

activated({
  id: MUSTER_GUARD_ID,
  name: 'Muster Guard',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  users: (scenario, state, player) =>
    spokesman(
      scenario,
      courtWith(scenario, state, player, NOBLE).filter(
        (n) => musterFor(scenario, state, n).length > 0,
      ),
    ),
  use: (ctx, user) =>
    askMuster(
      ctx,
      user.owner,
      courtWith(ctx.scenario, ctx.s, user.owner, NOBLE).map((n) => n.id),
    ),
});

/** Asks each of `nobles` in turn which unit it brings models back to. */
function askMuster(ctx: Ctx, player: PlayerId, nobles: string[]): void {
  const { scenario, s } = ctx;
  for (const [k, id] of nobles.entries()) {
    const noble = s.units[id]!;
    const units = noble.status === 'battlefield' ? musterFor(scenario, s, noble) : [];
    if (units.length === 0) continue;
    ask(ctx, player, MUSTER_KEY, {
      title: 'Muster Guard',
      prompt: `${noble.name}: return up to 3 models to a Serfs unit or 1 to a Knights unit.`,
      options: unitChoices(units),
      min: 0,
      max: 1,
      units: true,
      defaults: [units[0]!.id],
      data: { rest: nobles.slice(k + 1).join(',') },
    });
    return;
  }
}
ANSWERS.set(MUSTER_KEY, (ctx, player, ids, data) => {
  const unit = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (unit) {
    const units = [...musteredNow(ctx.s, player), unit.id];
    stateOf(ctx.s, player).mustered = { turn: turnKey(ctx.s), units };
    bringBack(ctx, unit, 'Muster Guard');
  }
  askMuster(ctx, player, String(data['rest']).split(',').filter(Boolean));
});

activated(
  {
    id: FEEDING_FRENZY_ID,
    name: 'Feeding Frenzy',
    phase: 'combat',
    turn: 'any',
    limit: 'armyBattle',
    users: (scenario, state, player) =>
      courtWith(scenario, state, player, HERO).filter((h) => inCombat(scenario, state, h)),
    use: (ctx, unit) => layTurn(ctx, unit, unit, FEEDING_FRENZY_ID, 'Feeding Frenzy'),
  },
  {
    effectWeaponFor: (eff, unit, weapon, scenario, state) =>
      unit.owner === eff.owner &&
      weapon.kind === 'melee' &&
      inAura(scenario, state.units[eff.targetUnit]!, unit)
        ? moreAttacks(scenario, unit, weapon, 1)
        : weapon,
  },
);

// ─── A Kingdom Deluded ───

export const EPICENTRE_ID = '83d6-2d7e-fbe8-1e41';

type Bound = 'different' | 'same' | 'any';

/** What a delusion roll allows. */
const bound = (roll: number): Bound => (roll <= 2 ? 'different' : roll <= 4 ? 'same' : 'any');

/** What the roll allows, with Ushoran's 1 more or 1 less when he is there. */
function allowed(ctx: Ctx, player: PlayerId, roll: number): Bound {
  const shifts = carriers(ctx.scenario, ctx.s, player, EPICENTRE_ID).length > 0 ? [-1, 0, 1] : [0];
  const all = new Set(shifts.map((n) => bound(roll + n)));
  // A choice between the same Delusion and another one is a free choice.
  return all.size > 1 ? 'any' : [...all][0]!;
}

/** Start of every turn: the Delusion for the turn, freely in the first, else by a delusion roll. */
function pickDelusion(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  if (courtUnits(scenario, s, player).length === 0) return;
  const last = readState(s, player).delusion?.id;
  let open = openDelusions(scenario, s, player);
  let prompt = 'Pick the Delusion you believe this turn.';
  if (last) {
    const roll = abilityRoll(ctx, player, 'A Kingdom Deluded');
    const rule = allowed(ctx, player, roll);
    if (rule === 'same') return believe(ctx, player, last);
    const kept = DELUSIONS.find((d) => d.id === last)!;
    if (rule === 'different') open = open.filter((d) => d.id !== last);
    // Ushoran's change to the roll can also make it "the same", even one whose unit is gone.
    else if (canStay(ctx, player, roll) && !open.includes(kept)) open = [...open, kept];
    prompt =
      rule === 'different'
        ? `You rolled ${roll}: pick a different Delusion from last turn's (${kept.name}).`
        : `You rolled ${roll}: pick any Delusion. Last turn's was ${kept.name}.`;
  }
  ask(ctx, player, DELUSION_KEY, {
    title: 'A Kingdom Deluded',
    prompt,
    options: open.map((d) => ({ id: d.id, label: d.name, detail: d.text })),
    min: 1,
    max: 1,
    defaults: [open[0]!.id],
  });
}
const canStay = (ctx: Ctx, player: PlayerId, roll: number): boolean =>
  carriers(ctx.scenario, ctx.s, player, EPICENTRE_ID).length > 0 &&
  [roll - 1, roll, roll + 1].some((r) => bound(r) === 'same');

function believe(ctx: Ctx, player: PlayerId, id: string): void {
  const picked: Delusion = DELUSIONS.find((d) => d.id === id)!;
  stateOf(ctx.s, player).delusion = { id, turn: turnKey(ctx.s) };
  note(ctx, `A Kingdom Deluded: this turn the court believes ${picked.name} (${picked.text}).`);
}
ANSWERS.set(DELUSION_KEY, (ctx, player, ids) => believe(ctx, player, ids[0]!));
passive(KINGDOM_DELUDED_ID, 'A Kingdom Deluded', { kind: 'activated' });
HOOKS.startOfTurn.push(pickDelusion);

delusion(
  {
    id: GLORIOUS_BANQUET_ID,
    name: 'A Glorious Banquet',
    text: '+1 to hit in combat for your units that charged this turn near your Heroes',
    trait: true,
  },
  {
    effectModifiers: (eff, { attacker, mode }, scenario, state) =>
      mode === 'fight' &&
      believes(state, eff.owner, eff.id) &&
      attacker.charged &&
      deluded(scenario, eff.owner, attacker) &&
      nearHero(scenario, state, attacker)
        ? [{ stat: 'hit', value: 1, source: 'A Glorious Banquet' }]
        : [],
  },
);

/** An Infantry unit of 5 or more models, other than the Hero, whose combat range it stands in. */
const hasEscort = (scenario: Scenario, state: GameState, hero: UnitState): boolean =>
  courtWith(scenario, state, hero.owner, INFANTRY).some(
    (u) =>
      u.id !== hero.id &&
      aliveIndices(u).length >= PAGEANT_MODELS &&
      unitsWithin(scenario, u, hero, COMBAT_RANGE),
  );

delusion(
  {
    id: SPLENDID_PAGEANT_ID,
    name: 'A Splendid Pageant',
    text: 'run rolls of 1-3 count as 4 near your Heroes; Infantry Heroes beside your Infantry cannot be seen from more than 6"',
    trait: true,
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) =>
      believes(state, eff.owner, eff.id) &&
      deluded(scenario, eff.owner, unit) &&
      nearHero(scenario, state, unit)
        ? { runMinimum: PAGEANT_RUN }
        : {},
    effectAuraHidesUnit: (eff, attacker, target, scenario, state) =>
      believes(state, eff.owner, eff.id) &&
      attacker.owner !== eff.owner &&
      deluded(scenario, eff.owner, target) &&
      has(scenario, target, INFANTRY, HERO) &&
      !unitsWithin(scenario, attacker, target, PAGEANT_SIGHT) &&
      hasEscort(scenario, state, target),
  },
);

// ─── FE4: Charnel Throne ──────────────────────────────────────────────────────────

export const STEWARD_ID = '823-22aa-15ae-dab6';
export const REIGNING_CHAMPION_ID = 'f90d-bef0-ea99-cb32';
export const RULER_ID = '80a3-549f-ab42-bda6';
export const DUTY_CALLS_ID = 'd97e-2959-16ca-7c7f';
const THRONE_REACH = 3;
const DUTY_REACH = 6;

/** The army's Charnel Throne, on the battlefield or destroyed. */
export const throneOf = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined =>
  Object.values(state.units).find(
    (u) => u.owner === player && isWarscroll(scenario, u, THRONE_WARSCROLL),
  );

/** The Steward while it sits on a Charnel Throne on the battlefield. */
export const stewardOf = (state: GameState, player: PlayerId): UnitState | undefined => {
  const id = readState(state, player).steward?.unit;
  const unit = id ? state.units[id] : undefined;
  return unit?.status === 'battlefield' && unit.aboard ? unit : undefined;
};

const throneUsers = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] => {
  const throne = throneOf(scenario, state, player);
  return throne?.status === 'battlefield' ? [throne] : [];
};

/** On the Steward while it is one: it cannot move and is attacked through the Throne (as I953). */
const SEATED = part(STEWARD_ID, 'steward', 'Steward of the Realm', {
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
passive(STEWARD_ID, 'Steward of the Realm');

/** Puts the Steward where the Throne stands. */
function seat(steward: UnitState, throne: UnitState): void {
  const at = throne.models[0]!;
  for (const i of aliveIndices(steward)) {
    Object.assign(steward.models[i]!, { x: at.x, y: at.y, rot: at.rot });
  }
}

/** The unit is no longer the Steward. */
function unseat(ctx: Ctx, player: PlayerId): void {
  const st = stateOf(ctx.s, player);
  const unit = st.steward ? ctx.s.units[st.steward.unit] : undefined;
  delete st.steward;
  if (!unit) return;
  delete unit.aboard;
  ctx.s.effects = (ctx.s.effects ?? []).filter(
    (e) => !(e.id === SEATED && e.targetUnit === unit.id),
  );
}

activated({
  id: REIGNING_CHAMPION_ID,
  name: 'Reigning Champion',
  phase: 'hero',
  turn: 'your',
  limit: 'unitTurn',
  users: throneUsers,
  can: (_scenario, state, throne) => !stewardOf(state, throne.owner),
  targets: (scenario, state, throne) =>
    byPoints(
      scenario,
      courtWith(scenario, state, throne.owner, INFANTRY, HERO).filter(
        (u) => unitsWithin(scenario, u, throne, THRONE_REACH) && !inCombat(scenario, state, u),
      ),
    ),
  use: (ctx, throne, hero) => {
    const st = stateOf(ctx.s, throne.owner);
    st.steward = { unit: hero.id, turn: turnKey(ctx.s) };
    delete st.leaving;
    hero.aboard = { on: throne.id, profileId: throne.profileId };
    seat(hero, throne);
    lay(ctx, throne, hero.id, SEATED, 'Steward of the Realm', 'battle');
    note(ctx, `Reigning Champion: ${hero.name} is now the Steward of the Charnel Throne.`);
  },
});

activated({
  id: RULER_ID,
  name: 'Ruler of All They Survey',
  phase: 'movement',
  turn: 'your',
  limit: 'unitTurn',
  users: throneUsers,
  can: (_scenario, state, throne) => stewardOf(state, throne.owner) !== undefined,
  targets: (scenario, state, throne) =>
    byPoints(
      scenario,
      courtUnits(scenario, state, throne.owner).filter(
        (u) =>
          !has(scenario, u, HERO) &&
          !inCombat(scenario, state, u) &&
          !unitGrants(scenario, state, u).cannotMove,
      ),
    ),
  use: (ctx, throne, target) => {
    const inches = target.setUpThisTurn
      ? abilityRoll(ctx, throne.owner, 'Ruler of All They Survey')
      : rollD3(ctx, throne.owner, 'Ruler of All They Survey');
    pushMove(ctx, target, inches, { neverInCombat: true });
  },
});

/** Sets the former Steward up wholly within `reach` of the Throne and not in combat. */
function setDown(ctx: Ctx, unit: UnitState, throne: UnitState, reach: number): void {
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: COMBAT_RANGE,
    relocate: { kind: 'maw', target: throne.id, reach },
  });
}

activated({
  id: DUTY_CALLS_ID,
  name: 'Duty Calls',
  phase: 'movement',
  turn: 'your',
  limit: 'unitTurn',
  users: throneUsers,
  can: (_scenario, state, throne) =>
    stewardOf(state, throne.owner) !== undefined &&
    readState(state, throne.owner).steward!.turn !== turnKey(state),
  use: (ctx, throne) => {
    const unit = stewardOf(ctx.s, throne.owner)!;
    unseat(ctx, throne.owner);
    note(ctx, `Duty Calls: ${unit.name} leaves the Charnel Throne.`);
    setDown(ctx, unit, throne, DUTY_REACH);
  },
});

/** Whether `unit` stands where it could be set up beside the Throne. */
const standsBeside = (ctx: Ctx, unit: UnitState, throne: UnitState): boolean => {
  const fps = throne.models.map((_, i) => modelFootprint(ctx.scenario, throne, i));
  return (
    unitFootprints(ctx.scenario, unit).every((fp) =>
      footprintWhollyWithin(fp, fps, THRONE_REACH),
    ) && !inCombat(ctx.scenario, ctx.s, unit)
  );
};

/**
 * After each action: a Steward whose Throne was destroyed suffers D3 mortal damage and is set up
 * beside it, or is slain when it cannot be (as I955).
 */
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  const st = readState(s, player);
  if (!st.steward && !st.leaving) return;
  const throne = throneOf(scenario, s, player);
  if (!throne) return;
  if (st.steward) {
    const unit = stewardOf(s, player);
    if (!unit) return unseat(ctx, player);
    if (throne.status === 'battlefield') return seat(unit, throne);
    const roll = rollD3(ctx, player, `${unit.name} falls from the Charnel Throne`);
    inflictMortalDamage(ctx, unit, roll, 'Steward of the Realm', { immediate: true });
    unseat(ctx, player);
    if (unit.status !== 'battlefield') return;
    stateOf(s, player).leaving = unit.id;
    setDown(ctx, unit, throne, THRONE_REACH);
    return;
  }
  const unit = s.units[st.leaving!]!;
  if (s.stack.some((f) => f.t === 'place' && f.unit === unit.id)) return;
  delete stateOf(s, player).leaving;
  if (unit.status !== 'battlefield' || standsBeside(ctx, unit, throne)) return;
  note(ctx, `${unit.name} could not be set up by the destroyed Charnel Throne and is slain.`);
  destroyUnit(ctx, unit, 'Steward of the Realm');
});

// ─── FE4: battle formations ───────────────────────────────────────────────────────

export const INDULGE_ID = '251-e2-1282-4e44';
export const SOUND_THE_CHARGE_ID = 'ef22-66e4-2c51-1883';
export const SNAPPING_HOUNDS_ID = 'dd54-f265-45a3-561d';
export const RAISE_THE_BANNERS_ID = '26f0-7ab2-5f8e-28fa';
const HOUNDS_KEY = 'feHounds';
const INDULGED_CHARGE = 9;

/** `unit` is a non-Hero Monster or Beast indulged by the Royal Menagerie now. */
export const isIndulged = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  courtHas(scenario, unit.owner, INDULGE_ID) &&
  isMenagerie(scenario, unit) &&
  nearHero(scenario, state, unit);

// The other half, on RAMPAGE abilities, is in `rampage` below.
standing(INDULGE_ID, 'Indulge, My Pretties', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    chargeRollOf(state, unit) >= INDULGED_CHARGE &&
    isIndulged(scenario, state, unit)
      ? { keywords: ['STRIKE-FIRST'] }
      : {},
});

/**
 * A RAMPAGE ability: once per turn for the army, but for a Monster the Royal Menagerie indulges;
 * a unit uses 1 such ability a turn at most (as I437).
 */
export function rampage(
  def: Omit<Parameters<typeof activated>[0], 'limit'>,
  extra: Parameters<typeof activated>[1] = {},
): void {
  activated(
    {
      ...def,
      limit: 'unitTurn',
      can: (scenario, state, unit) =>
        (def.can?.(scenario, state, unit) ?? true) &&
        !rampagePrevented(scenario, state, unit) &&
        !(unit.abilitiesUsed ?? []).some((id) => isRampageAbility(scenario, unit, id)) &&
        (!usedThisTurn(state, unit.owner, def.id) || isIndulged(scenario, state, unit)),
      use: (ctx, unit, target) => {
        markUsedThisTurn(ctx.s, unit.owner, def.id);
        def.use(ctx, unit, target);
      },
    },
    extra,
  );
}

standing(SOUND_THE_CHARGE_ID, 'Sound the Charge', {
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner &&
    unit.charged &&
    isOwnMelee(weapon) &&
    isKnights(scenario, unit) &&
    nearHero(scenario, state, unit)
      ? plusRend(weapon, 1)
      : weapon,
});

const hounds = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  courtHas(scenario, player, SNAPPING_HOUNDS_ID)
    ? courtWith(scenario, state, player, SERFS).filter(
        (u) => enemiesInCombat(scenario, state, u).length > 0,
      )
    : [];

activated({
  id: SNAPPING_HOUNDS_ID,
  name: 'Like Snapping Hounds',
  phase: 'end',
  turn: 'any',
  limit: 'armyTurn',
  prompt: 'each of your Serfs units in combat piles in, then may hurt an enemy unit it fights?',
  users: (scenario, state, player) => spokesman(scenario, hounds(scenario, state, player)),
  use: (ctx, user) =>
    askHounds(
      ctx,
      user.owner,
      hounds(ctx.scenario, ctx.s, user.owner).map((u) => u.id),
    ),
});

/** The first of `serfs` still in combat piles in, then picks an enemy unit; the rest follow. */
function askHounds(ctx: Ctx, player: PlayerId, serfs: string[]): void {
  const { scenario, s } = ctx;
  for (const [k, id] of serfs.entries()) {
    const unit = s.units[id]!;
    const foes = unit.status === 'battlefield' ? enemiesInCombat(scenario, s, unit) : [];
    if (foes.length === 0) continue;
    ask(ctx, player, HOUNDS_KEY, {
      ...houndPicks(scenario, foes),
      title: 'Like Snapping Hounds',
      prompt: `${unit.name}: pick an enemy unit in combat with it. A D3 of 2 or more is that much mortal damage.`,
      max: 1,
      units: true,
      data: { unit: id, rest: serfs.slice(k + 1).join(',') },
    });
    if (pileInPrevented(s, unit)) return;
    s.stack.push({
      t: 'place',
      unit: id,
      reason: 'pileIn',
      allowance: pileInDistance(scenario, s, unit),
      dice: [],
    });
    return;
  }
}
const houndPicks = (scenario: Scenario, foes: readonly UnitState[]) => {
  const units = byPoints(scenario, foes);
  return {
    options: unitChoices(units),
    min: Math.min(1, units.length),
    defaults: units.slice(0, 1).map((u) => u.id),
  };
};
ANSWERS.set(HOUNDS_KEY, (ctx, player, ids, data) => {
  const target = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (target?.status === 'battlefield') {
    const roll = rollD3(ctx, player, `Like Snapping Hounds: ${target.name}`);
    if (roll >= 2) inflictMortalDamage(ctx, target, roll, 'Like Snapping Hounds');
  }
  askHounds(ctx, player, String(data['rest']).split(',').filter(Boolean));
});
// A pile-in can change which enemy units the unit is in combat with.
HOOKS.afterAction.push((ctx, player) => {
  for (const f of ctx.s.stack) {
    if (f.t !== 'packChoice' || f.player !== player || f.key !== HOUNDS_KEY) continue;
    const unit = ctx.s.units[String(f.data?.['unit'])]!;
    Object.assign(f, houndPicks(ctx.scenario, enemiesInCombat(ctx.scenario, ctx.s, unit)));
  }
});

passive(RAISE_THE_BANNERS_ID, 'Raise the Banners');
const alive = (unit: UnitState): number => aliveIndices(unit).length;
/** After each action: a unit that got slain models back can get 1 more (I1003). */
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (!courtHas(scenario, player, RAISE_THE_BANNERS_ID)) return;
  const st = stateOf(s, player);
  const before = st.models ?? {};
  for (const unit of courtUnits(scenario, s, player)) {
    const was = before[unit.id];
    if (was === undefined || alive(unit) <= was || !canGetBack(unit)) continue;
    if (inCombat(scenario, s, unit)) continue;
    const serfs = isSerfs(scenario, unit);
    if (!serfs && !isKnights(scenario, unit)) continue;
    if (!serfs && abilityRoll(ctx, player, `Raise the Banners: ${unit.name}`) < 4) continue;
    const n = returnUpTo(ctx, unit, 1);
    if (n > 0) note(ctx, `Raise the Banners: 1 more slain model returns to ${unit.name}.`);
  }
  st.models = Object.fromEntries(
    courtUnits(scenario, s, player).map((u) => [u.id, alive(u)] as const),
  );
});

// ─── FE4: heroic traits ───────────────────────────────────────────────────────────

export const CRUEL_TASKMASTER_ID = '1e2e-6527-227e-9c12';
export const STRONGER_IN_MADNESS_ID = 'a16b-19c-cacb-2d6e';
export const SAVAGE_ID = '16fd-e79c-b264-dc22';

/** Friendly non-Hero units wholly within 12" of `unit`. */
const commoners = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(
    scenario,
    auraUnits(scenario, state, unit).filter((u) => !has(scenario, u, HERO)),
  );

activated(
  {
    id: CRUEL_TASKMASTER_ID,
    name: 'Cruel Taskmaster',
    phase: 'charge',
    turn: 'your',
    limit: 'unitTurn',
    targets: (scenario, state, unit) =>
      commoners(scenario, state, unit).filter((u) => !u.chargeDeclared && !u.charged),
    use: (ctx, unit, target) => layTurn(ctx, unit, target, CRUEL_TASKMASTER_ID, 'Cruel Taskmaster'),
  },
  { effectGrants: () => ({ chargeReroll: 'Cruel Taskmaster' }) },
);

const carries = (scenario: Scenario, state: GameState, unit: UnitState, id: string): boolean =>
  carriers(scenario, state, unit.owner, id).some((u) => u.id === unit.id);

standing(STRONGER_IN_MADNESS_ID, 'Stronger in Madness', {
  ignoresFirstDamage: (scenario, state, unit) =>
    carries(scenario, state, unit, STRONGER_IN_MADNESS_ID),
  effectWeaponAgainst: (eff, { target, weapon, mode }, scenario, state) =>
    mode === 'fight' &&
    target.owner === eff.owner &&
    weapon.abilities.some((a) => a.t !== 'companion') &&
    carries(scenario, state, target, STRONGER_IN_MADNESS_ID)
      ? { ...weapon, abilities: weapon.abilities.filter((a) => a.t === 'companion') }
      : undefined,
});

/** Savage Beyond Reason: 2 before its first Fight ability, 1 after a turn without one (I1004). */
export const savagery = (state: GameState, unit: UnitState): number => {
  const last = readState(state, unit.owner).fights?.[unit.id];
  if (last === undefined) return 2;
  return last === turnNumber(state) - 1 ? 0 : 1;
};
standing(SAVAGE_ID, 'Savage Beyond Reason', {
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner && weapon.kind === 'melee' && carries(scenario, state, unit, SAVAGE_ID)
      ? moreAttacks(scenario, unit, weapon, savagery(state, unit))
      : weapon,
});

// ─── FE4: artefacts of power ──────────────────────────────────────────────────────

export const FOOLS_CAP_ID = '786b-14e0-c9d8-c0bf';
export const FLAYED_FLAGS_ID = '7737-007a-f7f3-443e';
export const RING_ID = '4feb-2469-ed59-7494';
export const VESTMENTS_ID = '7118-9953-dcb9-ec3';
export const PENNANT_ID = '1afe-7b26-f6c5-ab1d';
export const FEMUR_ID = '96b4-989e-8ca0-5867';
const FLAGS_KEY = 'feFlags';
const FEMUR_KEY = 'feFemur';
const FLAGS_RANGE = 18;

activated(
  {
    id: FOOLS_CAP_ID,
    name: "Fool's Cap",
    phase: 'movement',
    turn: 'any',
    limit: 'unitTurn',
    can: (_scenario, state, unit) => hasRage(state, unit.owner),
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        foesNear(scenario, state, unit, AURA, (e) => isArmyUnit(scenario, e)),
      ),
    use: (ctx, unit, target) => {
      spendRage(ctx, unit.owner, "Fool's Cap");
      lay(ctx, unit, target.id, FOOLS_CAP_ID, "Fool's Cap", 'turn', {
        chargeOnly: unit.id,
        ifPossible: true,
      });
      note(ctx, `Fool's Cap: ${target.name} has to go for ${unit.name} this turn if it can.`);
    },
  },
  {
    effectGrants: () => ({ chargeRollModifier: 1 }),
    effectModifiers: (eff, { attacker, target, mode }, scenario, state) =>
      mode === 'fight' &&
      attacker.id === eff.targetUnit &&
      target.id !== eff.sourceUnit &&
      state.units[eff.sourceUnit]?.status === 'battlefield' &&
      unitsWithin(scenario, attacker, state.units[eff.sourceUnit]!, COMBAT_RANGE)
        ? [{ stat: 'hit', value: -1, source: "Fool's Cap" }]
        : [],
  },
);

const flagObjectives = (scenario: Scenario, state: GameState, unit: UnitState) =>
  objectivesNear(scenario, state, unit, FLAGS_RANGE).filter(
    (o) => state.objectives.find((x) => x.id === o.id)?.controller !== unit.owner,
  );
activated(
  {
    id: FLAYED_FLAGS_ID,
    name: 'Flayed Flags',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    can: (scenario, state, unit) => flagObjectives(scenario, state, unit).length > 0,
    use: (ctx, unit) => {
      const near = flagObjectives(ctx.scenario, ctx.s, unit);
      if (near.length === 1) return plantFlags(ctx, unit, near[0]!.id);
      ask(ctx, unit.owner, FLAGS_KEY, {
        title: 'Flayed Flags',
        prompt:
          'Pick an objective: enemy units contesting it cannot use Fight Through the Pain until your next turn.',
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
      isArmyUnit(scenario, unit) &&
      aliveIndices(unit).some(
        (i) => contestedObjective(scenario, unit, i, state)?.id === eff.data?.['objective'],
      )
        ? { noFightThroughThePain: true }
        : {},
  },
);
function plantFlags(ctx: Ctx, unit: UnitState, objective: string): void {
  const target = `${unit.owner}:${FLAYED_FLAGS_ID}`;
  lay(ctx, unit, target, FLAYED_FLAGS_ID, 'Flayed Flags', 'startOfNextTurn', { objective });
  note(
    ctx,
    `Flayed Flags: no Fight Through the Pain for the enemy at ${objectiveName(objective)}.`,
  );
}
ANSWERS.set(FLAGS_KEY, (ctx, _player, ids, data) =>
  plantFlags(ctx, ctx.s.units[String(data['unit'])]!, ids[0]!),
);

activated({
  id: RING_ID,
  name: 'Ring of Nightmarish Visions',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  can: (_scenario, state, unit) => (state.players[unit.owner].furyLevel ?? 0) > 0,
  targets: (scenario, state, unit) => byPoints(scenario, enemiesInCombat(scenario, state, unit)),
  use: (ctx, unit, target) =>
    void mortalOn(
      ctx,
      unit,
      target,
      'Ring of Nightmarish Visions',
      ctx.s.players[unit.owner].furyLevel ?? 0,
      unit.charged ? 3 : 4,
    ),
});

passive(VESTMENTS_ID, 'Charnel Vestments', {
  enhancesProfile: (profile) =>
    profile.priest > 0
      ? profile
      : {
          ...profile,
          priest: 1,
          keywords: [...new Set([...profile.keywords, 'PRIEST'])],
        },
  passiveGrants: (unit, scenario) => (wasPriest(scenario, unit) ? { chantingBonus: 1 } : {}),
});
/** Whether `unit` is a Priest on its warscroll. */
const wasPriest = (scenario: Scenario, unit: UnitState): boolean =>
  warscrollById(profileOf(scenario, unit).warscrollId).keywords.some((k) =>
    k.toUpperCase().startsWith('PRIEST'),
  );

const PENNANT_ON = part(PENNANT_ID, 'shamed', 'The Grisly Pennant', {
  effectModifiers: (eff, { attacker, target, mode }) => {
    if (mode !== 'fight') return [];
    if (attacker.id === eff.targetUnit) {
      return [{ stat: 'hit', value: -1, source: 'The Grisly Pennant' }];
    }
    return target.id === eff.targetUnit && attacker.owner === eff.owner
      ? [{ stat: 'hit', value: 1, source: 'The Grisly Pennant' }]
      : [];
  },
});
activated({
  id: PENNANT_ID,
  name: 'The Grisly Pennant',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  can: (_scenario, _state, unit) => unit.charged,
  targets: (scenario, state, unit) => byPoints(scenario, enemiesInCombat(scenario, state, unit)),
  use: (ctx, unit, target) => {
    const roll = abilityRoll(ctx, unit.owner, 'The Grisly Pennant');
    if (roll < 6 && roll <= profileOf(ctx.scenario, target).control) return;
    layTurn(ctx, unit, target, PENNANT_ON, 'The Grisly Pennant');
    note(ctx, `The Grisly Pennant: ${target.name} fights at -1 to hit, and is hit at +1.`);
  },
});

const DULLED = part(FEMUR_ID, 'dulled', 'The Splintered Femur', {});
activated({
  id: FEMUR_ID,
  name: 'The Splintered Femur',
  phase: 'end',
  turn: 'your',
  limit: 'unitTurn',
  prompt: 'pick an enemy unit in combat with it?',
  targets: (scenario, state, unit) =>
    byPoints(scenario, enemiesWithin(scenario, state, unit, COMBAT_RANGE)),
  use: (ctx, unit, target) => {
    const roll = rollD3(ctx, unit.owner, 'The Splintered Femur');
    if (roll < 2) return;
    const { wizard, priest } = profileOf(ctx.scenario, target);
    const options = [
      ...(target.isManifestation ? [{ id: 'banish', label: 'Banish it' }] : []),
      { id: 'hurt', label: `Inflict ${roll} mortal damage` },
      ...(wizard + priest > 0
        ? [{ id: 'dull', label: 'Take 1 from its power level until your next turn' }]
        : []),
    ];
    const data = { unit: unit.id, target: target.id, roll };
    if (options.length === 1) return splinter(ctx, 'hurt', data);
    ask(ctx, unit.owner, FEMUR_KEY, {
      title: 'The Splintered Femur',
      prompt: `You rolled ${roll}. Pick what happens to ${target.name}.`,
      options,
      min: 1,
      max: 1,
      defaults: [options[0]!.id],
      data,
    });
  },
});
function splinter(ctx: Ctx, effect: string, data: Readonly<Record<string, unknown>>): void {
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  if (effect === 'hurt') {
    inflictMortalDamage(ctx, target, Number(data['roll']), 'The Splintered Femur');
  } else if (effect === 'banish') {
    destroyUnit(ctx, target, 'The Splintered Femur');
  } else {
    dullPower(ctx, unit, target, DULLED, 'The Splintered Femur');
    note(
      ctx,
      `The Splintered Femur: ${target.name}'s power level is 1 lower until your next turn.`,
    );
  }
}
ANSWERS.set(FEMUR_KEY, (ctx, _player, ids, data) => splinter(ctx, ids[0]!, data));

// ─── FE4: Noble Pursuits ──────────────────────────────────────────────────────────

export const HOMAGE_ID = 'bad6-4fb5-e79a-2c36';
export const CHIVALRY_ID = '3ffa-8f3c-9827-5c77';
export const LOYAL_SQUIRES_ID = '3062-722d-a4c7-9db0';
export const VARGHULF_WARSCROLLS = ['9840-3911-50d4-532d', 'a128-61d2-15ef-31d9'];
const HOMAGE_KEY = 'feHomage';
const HOMAGE_RANGE = 3;
const FULL_FURY = 7;

/** The units Homage and Fealty can pick for `unit`: Serfs for Knights, and Knights for Serfs. */
const homageTargets = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(
    scenario,
    auraUnits(scenario, state, unit).filter(
      (u) =>
        u.id !== unit.id &&
        ((has(scenario, unit, KNIGHTS) && isSerfs(scenario, u)) ||
          (has(scenario, unit, SERFS) && isKnights(scenario, u))),
    ),
  );

passive(HOMAGE_ID, 'Homage and Fealty', {
  kind: 'activated',
  effectModifiers: (eff, { target }, scenario, state) => {
    const [a, b] = [state.units[eff.sourceUnit]!, state.units[eff.targetUnit]!];
    return (target.id === a.id || target.id === b.id) &&
      a.status === 'battlefield' &&
      b.status === 'battlefield' &&
      unitsWithin(scenario, a, b, HOMAGE_RANGE)
      ? [{ stat: 'save', value: 1, source: 'Homage and Fealty' }]
      : [];
  },
});
/** The Deployment Phase abilities, asked once the armies are set up as round 1 starts. */
export const DEPLOYMENT: ((ctx: Ctx, player: PlayerId) => void)[] = [
  (ctx, player) => {
    for (const unit of carriers(ctx.scenario, ctx.s, player, HOMAGE_ID)) {
      const units = homageTargets(ctx.scenario, ctx.s, unit);
      if (units.length === 0) continue;
      ask(ctx, player, HOMAGE_KEY, {
        title: 'Homage and Fealty',
        prompt: `Pick a unit for ${unit.name}: both get +1 to save rolls all battle while they are within 3" of each other.`,
        options: unitChoices(units),
        min: 0,
        max: 1,
        units: true,
        defaults: [units[0]!.id],
        data: { unit: unit.id },
      });
    }
  },
];
ANSWERS.set(HOMAGE_KEY, (ctx, _player, ids, data) => {
  if (!ids[0]) return;
  const unit = ctx.s.units[String(data['unit'])]!;
  lay(ctx, unit, ids[0], HOMAGE_ID, 'Homage and Fealty', 'battle');
  note(ctx, `Homage and Fealty: ${unit.name} and ${ctx.s.units[ids[0]]!.name}.`);
});
HOOKS.startOfRound.push((ctx, player) => {
  if (ctx.s.round !== 1 || readState(ctx.s, player).deployed) return;
  stateOf(ctx.s, player).deployed = true;
  for (const fn of DEPLOYMENT) fn(ctx, player);
});

standing(CHIVALRY_ID, 'Defenders of Chivalry', {
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner &&
    isOwnMelee(weapon) &&
    state.players[unit.owner].furyLevel === FULL_FURY &&
    carries(scenario, state, unit, CHIVALRY_ID)
      ? plusRend(weapon, 1)
      : weapon,
});

const varghulfs = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  courtUnits(scenario, state, player).filter((u) =>
    VARGHULF_WARSCROLLS.includes(profileOf(scenario, u).warscrollId),
  );
activated(
  {
    id: LOYAL_SQUIRES_ID,
    name: 'Loyal Squires',
    phase: 'charge',
    turn: 'any',
    limit: 'unitTurn',
    can: (_scenario, _state, unit) => !unit.charged && !unit.chargeDeclared,
    targets: (scenario, state, unit) => [
      ...new Set(
        varghulfs(scenario, state, unit.owner).flatMap((v) => enemiesInCombat(scenario, state, v)),
      ),
    ],
    use: (ctx, unit, target) =>
      lay(ctx, unit, unit.id, LOYAL_SQUIRES_ID, 'Loyal Squires', 'phase', {
        chargeOnly: target.id,
      }),
  },
  { effectGrants: () => ({ chargeRollModifier: 2 }) },
);
