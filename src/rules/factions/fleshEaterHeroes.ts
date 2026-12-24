/**
 * Flesh-eater Courts: the Heroes' warscrolls. Readings are I1000 onward
 * (`docs/factions/flesh-eater-courts.md`).
 */
import { warscrollById } from '../../data/catalog.js';
import { footprintInsidePolygon } from '../../geom/geometry.js';
import type { Weapon } from '../../data/profile.js';
import { registerAbility } from '../../engine/abilities/effects.js';
import { expectedWeaponDamage, resolveAttacks, usedWeapon } from '../../engine/combat.js';
import { rollD3, rollD6, type Ctx } from '../../engine/ctx.js';
import { destroyUnit, healUnit, inflictMortalDamage, slayOneModel } from '../../engine/damage.js';
import { noteDeployed } from '../../engine/deployment.js';
import { rawEligibleFighters } from '../../engine/eligibility.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  enemiesInCombat,
  enemiesWithin,
  modelsWithinRangeOf,
  opponent,
  profileOf,
  unitFootprints,
  unitsOf,
  unitsWithin,
} from '../../engine/query.js';
import { registerReserveDeploy, undeployed } from '../../engine/reserve.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { startRound } from '../../engine/turns.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { contestedObjective } from '../core/objectives.js';
import { friendlyTerritories } from '../core/tactics/shared.js';
import {
  carriers,
  isWarscroll,
  layTurn,
  markUsedThisTurn,
  pushMove,
  usedThisTurn,
} from './factionCore.js';
import { bringBack, EPICENTRE_ID, musterable, rampage } from './fleshEater.js';
import {
  activated,
  ANSWERS,
  ask,
  askUnits,
  ATTACK_LIMITS,
  auraUnits,
  believes,
  courtUnits,
  courtWith,
  damagedBy,
  delusion,
  deluded,
  FIGHT_DECLARED,
  FIGHT_DONE,
  HERO,
  HOOKS,
  inAura,
  INFANTRY,
  isCourtier,
  isKnights,
  isMenagerie,
  isSerfs,
  isWounded,
  KNIGHTS,
  MONSTER,
  moreAttacks,
  nearHero,
  passive,
  readState,
  SERFS,
  standing,
  stateOf,
  UTTER_CONTEMPT_ID,
} from './fleshEaterCore.js';
import {
  has,
  hasRage,
  isArmyUnit,
  isCompanion,
  lay,
  note,
  returnModels,
  spendRage,
  unitChoices,
} from './khazaliteCore.js';
import { objectiveName, objectivesNear } from './khazaliteHolds.js';
import { abilityRoll, battleDamaged, fightNow, foesNear, part } from './khazaliteWarscrolls.js';
import { byPoints, isOwnMelee, withWeaponAbility } from './nighthaunt.js';
import { fallen, replaceUnit } from './nighthauntHeroes.js';

const AURA = 12;
const DAMAGED_AT = 10;

const foesFought = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(scenario, enemiesInCombat(scenario, state, unit));

/** The enemies of an army within `range` that `unit` sees, the most points first. */
const foesSeen = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
): UnitState[] =>
  byPoints(
    scenario,
    foesNear(scenario, state, unit, range, (e) => isArmyUnit(scenario, e)),
  );

// ─── FE5: Heroes a unit fights straight after ─────────────────────────────────────

export const MARSHAL_ID = '8bd9-8cd1-5095-df2a';
export const EXEMPLAR_ID = 'dbf8-5058-73b6-b674';
export const VASSALS_ID = '85af-67ff-23e7-b2fb';
export const ENTOURAGE_ID = 'c380-6fdd-ca11-1f5';
export const GHOULS_WARSCROLL = 'cf8e-f1fc-81a2-c101';
export const HORRORS_WARSCROLL = 'bda3-d9b7-ac69-2c8a';
const FOLLOW_KEY = 'feFollow';

interface Follow {
  id: string;
  name: string;
  /** Who can fight next. */
  next: (scenario: Scenario, unit: UnitState) => boolean;
  /** What it gets for the rest of the turn, in words and as an effect. */
  text: string;
  effect: string;
  oncePerTurn?: true;
}
const FOLLOWS: Follow[] = [];
function followedBy(def: Follow): void {
  passive(def.id, def.name, { kind: 'activated' });
  FOLLOWS.push(def);
}

const rollsBetter = (id: string, stat: 'hit' | 'wound', name: string): string =>
  part(id, 'follow', name, {
    effectModifiers: (eff, { attacker }) =>
      attacker.id === eff.targetUnit ? [{ stat, value: 1, source: name }] : [],
  });

followedBy({
  id: MARSHAL_ID,
  name: 'Marshal of the Peasantry',
  next: (scenario, u) => isWarscroll(scenario, u, GHOULS_WARSCROLL),
  text: '+1 to hit',
  effect: rollsBetter(MARSHAL_ID, 'hit', 'Marshal of the Peasantry'),
});
followedBy({
  id: EXEMPLAR_ID,
  name: 'Knightly Exemplar',
  next: (scenario, u) => isWarscroll(scenario, u, HORRORS_WARSCROLL),
  text: '+1 to hit',
  effect: rollsBetter(EXEMPLAR_ID, 'hit', 'Knightly Exemplar'),
});
followedBy({
  id: VASSALS_ID,
  name: 'Vassals, to Arms!',
  next: isSerfs,
  text: '+1 to wound',
  effect: rollsBetter(VASSALS_ID, 'wound', 'Vassals, to Arms!'),
  oncePerTurn: true,
});
followedBy({
  id: ENTOURAGE_ID,
  name: "Executioner's Entourage",
  next: isSerfs,
  text: 'Crit (2 Hits) for its melee weapons',
  effect: part(ENTOURAGE_ID, 'follow', "Executioner's Entourage", {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && isOwnMelee(weapon)
        ? withWeaponAbility(weapon, { t: 'crit2Hits' })
        : weapon,
  }),
});

FIGHT_DECLARED.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  const abilities = profileOf(scenario, unit).abilities.map((a) => a.id);
  const follow = FOLLOWS.find((f) => abilities.includes(f.id));
  if (!follow || (follow.oncePerTurn && usedThisTurn(s, player, follow.id))) return;
  const units = byPoints(
    scenario,
    rawEligibleFighters(scenario, s, player).filter(
      (u) =>
        u.id !== unit.id &&
        !u.fought &&
        isCourtier(scenario, u) &&
        follow.next(scenario, u) &&
        unitsWithin(scenario, unit, u, COMBAT_RANGE),
    ),
  );
  if (units.length === 0) return;
  askUnits(
    ctx,
    player,
    FOLLOW_KEY,
    follow.name,
    `Pick a unit to fight straight after ${unit.name}, with ${follow.text} this turn.`,
    units,
    { min: 0, max: 1 },
    { after: unit.id, ability: follow.id },
  );
});
ANSWERS.set(FOLLOW_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  const def = FOLLOWS.find((f) => f.id === data['ability'])!;
  if (def.oncePerTurn) markUsedThisTurn(ctx.s, player, def.id);
  stateOf(ctx.s, player).follow = {
    after: String(data['after']),
    next: ids[0],
    effect: def.effect,
    name: def.name,
  };
  note(ctx, `${def.name}: ${ctx.s.units[ids[0]]!.name} will fight next.`);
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
  layTurn(ctx, unit, next, pair.effect, pair.name);
  note(ctx, `${pair.name}: ${next.name} fights next.`);
  fightNow(ctx, next);
});

// ─── FE5: Royal Decapitators ──────────────────────────────────────────────────────

export const OFF_WITH_THEIR_HEAD_ID = '770f-2e90-da03-17fa';
export const EXECUTIONER_ID = '9df6-3720-c64a-3adb';
export const HEADS_ON_PIKES_ID = '97d5-fb09-a091-6598';
const HEAD_KEY = 'feHead';
const PIKES_KEY = 'fePikes';
const PIKES_RANGE = 6;
const PIKES_CONTROL = 5;

passive(OFF_WITH_THEIR_HEAD_ID, 'Off With Their Head!', { kind: 'activated' });
function behead(ctx: Ctx, unit: UnitState, target: UnitState): void {
  if (target.status !== 'battlefield') return;
  const dice = [rollD6(ctx), rollD6(ctx)];
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Off With Their Head!', dice });
  if (dice[0]! + dice[1]! > profileOf(ctx.scenario, target).health) {
    destroyUnit(ctx, target, 'Off With Their Head!');
  }
}
FIGHT_DONE.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  if (!carriers(scenario, s, player, OFF_WITH_THEIR_HEAD_ID).some((u) => u.id === unit.id)) return;
  const heroes = foesFought(scenario, s, unit).filter((e) => has(scenario, e, HERO, INFANTRY));
  if (heroes.length === 0) return;
  if (heroes.length === 1) return behead(ctx, unit, heroes[0]!);
  askUnits(
    ctx,
    player,
    HEAD_KEY,
    'Off With Their Head!',
    'Pick an enemy Infantry Hero: 2D6 over its Health destroys it.',
    heroes,
    { min: 1, max: 1 },
    { unit: unit.id },
  );
});
ANSWERS.set(HEAD_KEY, (ctx, _player, ids, data) =>
  behead(ctx, ctx.s.units[String(data['unit'])]!, ctx.s.units[ids[0]!]!),
);

activated(
  {
    id: EXECUTIONER_ID,
    name: 'Executioner and Enforcer',
    phase: 'hero',
    turn: 'your',
    limit: 'armyTurn',
    targets: (scenario, state, unit) =>
      courtWith(scenario, state, unit.owner, INFANTRY)
        .filter((u) => u.id !== unit.id && unitsWithin(scenario, unit, u, COMBAT_RANGE))
        .sort((a, b) => aliveIndices(b).length - aliveIndices(a).length),
    use: (ctx, unit, target) => {
      slayOneModel(ctx, target, 'Executioner and Enforcer');
      lay(ctx, unit, unit.id, EXECUTIONER_ID, 'Executioner and Enforcer', 'startOfNextTurn');
      note(
        ctx,
        `Executioner and Enforcer: 1 model of ${target.name} is slain. Units near ${unit.name} ignore the first damage point of each phase.`,
      );
    },
  },
  {
    ignoresFirstDamage: (scenario, state, unit) =>
      (state.effects ?? []).some(
        (e) =>
          e.id === EXECUTIONER_ID &&
          e.owner === unit.owner &&
          inAura(scenario, state.units[e.targetUnit]!, unit),
      ),
  },
);

activated(
  {
    id: HEADS_ON_PIKES_ID,
    name: 'Heads on Pikes',
    phase: 'end',
    turn: 'any',
    limit: 'armyTurn',
    prompt: 'spend 1 rage dice to take 5 from enemy control scores at an objective this turn?',
    can: (scenario, state, unit) =>
      hasRage(state, unit.owner) &&
      objectivesNear(scenario, state, unit, PIKES_RANGE).length > 0 &&
      damagedBy(state, unit, 'fought').some(
        (e) => e.status === 'destroyed' && has(scenario, e, HERO),
      ),
    use: (ctx, unit) => {
      spendRage(ctx, unit.owner, 'Heads on Pikes');
      const near = objectivesNear(ctx.scenario, ctx.s, unit, PIKES_RANGE);
      if (near.length === 1) return plantPikes(ctx, unit, near[0]!.id);
      ask(ctx, unit.owner, PIKES_KEY, {
        title: 'Heads on Pikes',
        prompt: 'Pick the objective.',
        options: near.map((o) => ({ id: o.id, label: objectiveName(o.id) })),
        min: 1,
        max: 1,
        defaults: [near[0]!.id],
        data: { unit: unit.id },
      });
    },
  },
  {
    effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
      unit.owner !== eff.owner &&
      aliveIndices(unit).some(
        (i) => contestedObjective(scenario, unit, i, state)?.id === eff.data?.['objective'],
      )
        ? -PIKES_CONTROL
        : 0,
  },
);
function plantPikes(ctx: Ctx, unit: UnitState, objective: string): void {
  const target = `${unit.owner}:${HEADS_ON_PIKES_ID}`;
  lay(ctx, unit, target, HEADS_ON_PIKES_ID, 'Heads on Pikes', 'turn', { objective });
  note(ctx, `Heads on Pikes: enemy control scores are 5 lower at ${objectiveName(objective)}.`);
}
ANSWERS.set(PIKES_KEY, (ctx, _player, ids, data) =>
  plantPikes(ctx, ctx.s.units[String(data['unit'])]!, ids[0]!),
);

// ─── FE5: Abhorrant Cardinal ──────────────────────────────────────────────────────

export const CONTEMPLATIONS_ID = '2856-e35e-d2dc-9241';
export const BANISHING_LITURGY_ID = 'd5d4-b625-9673-80ba';
const CONTEMPLATION_RANGE = 6;

passive(CONTEMPLATIONS_ID, 'Insular Contemplations', {
  passiveGrants: (unit, scenario, state) =>
    enemiesWithin(scenario, state, unit, CONTEMPLATION_RANGE).length === 0
      ? { chantingBonus: 1 }
      : {},
});

delusion(
  {
    id: BANISHING_LITURGY_ID,
    name: 'Banishing Liturgy',
    text: '+2 to banishment rolls; Ward (4+) against spells, prayers and manifestations’ abilities',
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) =>
      believes(state, eff.owner, eff.id) && deluded(scenario, eff.owner, unit)
        ? { banishBonus: 2, magicWard: 4 }
        : {},
  },
);

// ─── FE5: Abhorrant Gorewarden ────────────────────────────────────────────────────

export const LORD_OF_THE_MARCHES_ID = '7577-bbdc-9dfd-5860';
export const TRESPASSERS_ID = '4b69-8151-5ae5-a8f4';
export const DEFENDERS_ID = '6d29-f54b-6066-392c';
export const PATROL_KEY = 'fePatrol';
export const TRESPASS_KEY = 'feTrespass';
const PATROL_SIZE = 2;
const TARGET_GAP = 6;
const OTHERS_GAP = 9;

const regimentOf = (scenario: Scenario, unit: UnitState): number | undefined =>
  scenario.armies[unit.owner].units[unit.armyIndex]?.regiment;

/** Units of the Gorewarden's regiment that have not been deployed. */
const patrolMates = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(
    scenario,
    undeployed(state, unit).filter(
      (u) => isCourtier(scenario, u) && regimentOf(scenario, u) === regimentOf(scenario, unit),
    ),
  );

passive(LORD_OF_THE_MARCHES_ID, 'Lord of the Marches', { kind: 'activated' });
registerReserveDeploy(LORD_OF_THE_MARCHES_ID, {
  label: 'Lord of the Marches: set up in reserve patrolling the borders',
  note: '{unit} is set up in reserve patrolling the borders (Lord of the Marches).',
  after: (ctx, unit) => {
    stateOf(ctx.s, unit.owner).patrol = [unit.id];
    const units = patrolMates(ctx.scenario, ctx.s, unit);
    if (units.length === 0) return;
    askUnits(
      ctx,
      unit.owner,
      PATROL_KEY,
      'Lord of the Marches',
      `Pick up to ${PATROL_SIZE} units of its regiment to patrol the borders with ${unit.name}.`,
      units,
      { min: 0, max: PATROL_SIZE },
    );
  },
});
ANSWERS.set(PATROL_KEY, (ctx, player, ids) => {
  const { scenario, s } = ctx;
  stateOf(s, player).patrol!.push(...ids);
  for (const id of ids) {
    const unit = s.units[id]!;
    unit.inAmbush = true;
    s.stack = s.stack.filter((f) => !(f.t === 'place' && f.reason === 'deploy' && f.unit === id));
    noteDeployed(scenario, s, unit);
    note(ctx, `${unit.name} patrols the borders too (Lord of the Marches).`);
  }
  const more = s.stack.some(
    (f) => f.t === 'place' && f.reason === 'deploy' && s.units[f.unit]?.owner === player,
  );
  if (!more && s.deploymentFinishedFirst == null) s.deploymentFinishedFirst = player;
  if (s.stack.length === 0) startRound(ctx);
});

/** The Gorewarden patrolling the borders, still in reserve. */
export const patrolLeader = (state: GameState, player: PlayerId): UnitState | undefined => {
  const id = readState(state, player).patrol?.[0];
  const unit = id ? state.units[id] : undefined;
  return unit?.status === 'reserve' ? unit : undefined;
};

passive(TRESPASSERS_ID, 'Trespassers!', { kind: 'activated' });
/** Your movement phase: the patrol can arrive, asked as the phase starts. */
HOOKS.startOfPhase.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (s.phase !== 'movement' || s.active !== player) return;
  const leader = patrolLeader(s, player);
  const foes = byPoints(
    scenario,
    unitsOf(s, opponent(player)).filter((e) => isArmyUnit(scenario, e)),
  );
  if (!leader || foes.length === 0) return;
  ask(ctx, player, TRESPASS_KEY, {
    title: 'Trespassers!',
    prompt: `${leader.name} can arrive now: pick the enemy unit it can be set up more than 6" from (9" from the others), or none to keep patrolling.`,
    options: unitChoices(foes),
    min: 0,
    max: 1,
    units: true,
    defaults: s.round >= 2 ? [foes[0]!.id] : [],
    data: { unit: leader.id },
  });
});
ANSWERS.set(TRESPASS_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  const { s } = ctx;
  const leader = s.units[String(data['unit'])]!;
  // The last frame pushed is resolved first: the Gorewarden, then its patrol.
  for (const id of readState(s, player).patrol!.slice(1).reverse()) {
    if (s.units[id]?.status !== 'reserve') continue;
    s.stack.push({
      t: 'place',
      unit: id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: OTHERS_GAP,
      relocate: { kind: 'emerge', target: leader.id, reach: AURA },
    });
  }
  s.stack.push({
    t: 'place',
    unit: leader.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: OTHERS_GAP,
    nearerGap: { unit: ids[0], gap: TARGET_GAP },
    relocate: { kind: 'chameleon' },
  });
});

/** The Gorewarden is on the battlefield; a destroyed one counts as if it were (I1005). */
const marchesHeld = (scenario: Scenario, state: GameState, player: PlayerId): boolean =>
  carriers(scenario, state, player, DEFENDERS_ID).length > 0 || !patrolLeader(state, player);

delusion(
  {
    id: DEFENDERS_ID,
    name: 'Defenders of the Kingdom',
    text: '+1 to charge rolls near your Heroes, +2 for units set up this turn',
    inReserve: true,
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) =>
      believes(state, eff.owner, eff.id) &&
      deluded(scenario, eff.owner, unit) &&
      marchesHeld(scenario, state, eff.owner) &&
      nearHero(scenario, state, unit)
        ? { chargeRollModifier: unit.setUpThisTurn ? 2 : 1 }
        : {},
  },
);

// ─── FE5: Crypt Infernal Courtier ─────────────────────────────────────────────────

export const CACOPHONY_ID = 'eec2-25e0-52dd-c54d';
export const WINGED_STEEDS_ID = 'e681-b2b3-a842-597d';
export const TO_OUR_LIEGE_ID = 'fe3f-6a86-5416-d351';
export const FLAYERS_WARSCROLL = '483a-7f4e-15c1-de78';
const STEEDS_RANGE = 9;

activated(
  {
    id: CACOPHONY_ID,
    name: 'Mind-shattering Cacophony',
    phase: 'shooting',
    turn: 'your',
    limit: 'armyTurn',
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        damagedBy(state, unit, 'shot').filter((e) => e.status === 'battlefield'),
      ),
    use: (ctx, unit, target) =>
      layTurn(ctx, unit, target, CACOPHONY_ID, 'Mind-shattering Cacophony'),
  },
  {
    effectModifiers: (eff, { attacker, target, mode }, scenario) =>
      mode === 'shoot' &&
      target.id === eff.targetUnit &&
      attacker.owner === eff.owner &&
      isWarscroll(scenario, attacker, FLAYERS_WARSCROLL)
        ? [{ stat: 'damage', value: 1, source: 'Mind-shattering Cacophony' }]
        : [],
  },
);

activated({
  id: WINGED_STEEDS_ID,
  name: 'On Winged Steeds',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  targets: (scenario, state, unit) =>
    auraUnits(scenario, state, unit, STEEDS_RANGE).filter(
      (u) =>
        isWarscroll(scenario, u, FLAYERS_WARSCROLL) &&
        (u.abilitiesUsed ?? []).includes(TO_OUR_LIEGE_ID),
    ),
  use: (ctx, unit, target) =>
    pushMove(ctx, target, rollD3(ctx, unit.owner, 'On Winged Steeds'), { neverInCombat: true }),
});

// ─── FE5: Crypt Haunter Courtier ──────────────────────────────────────────────────

export const BLESSED_BLOOD_ID = 'fd68-a431-db8f-6b77';

activated({
  id: BLESSED_BLOOD_ID,
  name: 'Blessed Blood',
  phase: 'hero',
  turn: 'your',
  limit: 'unitTurn',
  can: (_scenario, _state, unit) => unit.damage > 0,
  use: (ctx, unit) =>
    void healUnit(ctx, unit, rollD3(ctx, unit.owner, 'Blessed Blood'), 'Blessed Blood'),
});

// ─── FE5: Grand Justice Gormayne ──────────────────────────────────────────────────

export const ARREST_ID = '6eb7-28db-b87-d03';
export const REGICIDE_ID = '4922-0ec9-fac1-4b3f';
const ARREST_RANGE = 18;

/** `enemy` is in combat with a friendly Hero and with friendly Serfs or Knights. */
const surrounded = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  enemy: UnitState,
): boolean => {
  const near = courtUnits(scenario, state, player).filter((u) =>
    unitsWithin(scenario, u, enemy, COMBAT_RANGE),
  );
  return (
    near.some((u) => has(scenario, u, HERO)) &&
    near.some((u) => has(scenario, u, SERFS) || has(scenario, u, KNIGHTS))
  );
};

activated(
  {
    id: ARREST_ID,
    name: 'Arrest those Miscreants',
    phase: 'charge',
    turn: 'your',
    limit: 'unitTurn',
    targets: (scenario, state, unit) => foesSeen(scenario, state, unit, ARREST_RANGE),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Arrest those Miscreants') < 3) return;
      const name = 'Arrest those Miscreants';
      lay(ctx, unit, target.id, ARREST_ID, name, 'startOfNextTurn');
      note(ctx, `${name}: ${target.name} strikes last against a Hero with Serfs or Knights.`);
    },
  },
  {
    effectGrants: (eff, unit, scenario, state) =>
      surrounded(scenario, state, eff.owner, unit) ? { keywords: ['STRIKE-LAST'] } : {},
  },
);

delusion(
  {
    id: REGICIDE_ID,
    name: 'Accusations of Regicide',
    text: '+1 Damage in combat for Serfs and Knights near a Hero that was hurt this turn',
  },
  {
    effectModifiers: (eff, { attacker, mode }, scenario, state) =>
      mode === 'fight' &&
      believes(state, eff.owner, eff.id) &&
      deluded(scenario, eff.owner, attacker) &&
      (isSerfs(scenario, attacker) || isKnights(scenario, attacker)) &&
      nearHero(scenario, state, attacker, (h) => isWounded(state, h))
        ? [{ stat: 'damage', value: 1, source: 'Accusations of Regicide' }]
        : [],
  },
);

// ─── FE5: High Falconer Felgryn ───────────────────────────────────────────────────

export const BE_MINE_EYES_ID = '5771-7434-855d-8d3c';
export const RECONNOITRER_ID = '4cba-3e08-1919-7290';
export const FELGRYN_ABROAD_ID = '0bb1-dd2e-dad0-f89f';
const GRYPE_RANGE = 18;
const FELGRYN_CONTROL = 10;

/** Felgryn's Grype is on a unit as an effect that lasts until it is placed again (I1006). */
const grypeOf = (state: GameState, unit: UnitState) =>
  (state.effects ?? []).find((e) => e.id === BE_MINE_EYES_ID && e.sourceUnit === unit.id);

activated(
  {
    id: BE_MINE_EYES_ID,
    name: 'Be Mine Eyes',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    can: (_scenario, state, unit) => {
      const now = grypeOf(state, unit);
      return !now || state.units[now.targetUnit]?.status !== 'battlefield';
    },
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        enemiesWithin(scenario, state, unit, GRYPE_RANGE).filter(
          (e) => isArmyUnit(scenario, e) && enemiesInCombat(scenario, state, e).length === 0,
        ),
      ),
    use: (ctx, unit, target) => {
      const gone = grypeOf(ctx.s, unit);
      if (gone) ctx.s.effects = ctx.s.effects!.filter((e) => e !== gone);
      lay(ctx, unit, target.id, BE_MINE_EYES_ID, 'Grype', 'battle');
      note(ctx, `Be Mine Eyes: Grype watches ${target.name}.`);
    },
  },
  {
    // Winged Reconnoitrer.
    effectIgnoresWards: (eff, { attacker, target, mode }, scenario) =>
      mode === 'fight' &&
      target.id === eff.targetUnit &&
      attacker.owner === eff.owner &&
      (attacker.id === eff.sourceUnit || isSerfs(scenario, attacker)),
  },
);
passive(RECONNOITRER_ID, 'Winged Reconnoitrer');

delusion(
  {
    id: FELGRYN_ABROAD_ID,
    name: 'Sir Felgryn is Abroad!',
    text: '-10 to enemy control scores in combat with your Serfs, or your non-Hero Monsters and Beasts',
  },
  {
    effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
      unit.owner !== eff.owner &&
      believes(state, eff.owner, eff.id) &&
      courtUnits(scenario, state, eff.owner).some(
        (u) =>
          (isSerfs(scenario, u) || isMenagerie(scenario, u)) &&
          unitsWithin(scenario, u, unit, COMBAT_RANGE),
      )
        ? -FELGRYN_CONTROL
        : 0,
  },
);

// ─── FE5: Ushoran, Mortarch of Delusion ───────────────────────────────────────────

export const USHORAN_DAMAGED_ID = 'ad57-f96d-b74c-32ef';
export const SHROUDCAGE_ID = 'f4e7-62d2-5c6-97ff';
export const GLIMPSE_ID = '510c-b21a-1880-adfd';
export const ONE_TRUE_KING_ID = 'f935-33a5-da35-3c7c';
const SHROUDCAGE_KEY = 'feShroudcage';
const GLIMPSE_KEY = 'feGlimpse';
const SHROUDCAGE_TARGETS = 3;
const GLIMPSE_RANGE = 18;
const ANTI_CHARGE = { t: 'anti', keyword: 'CHARGE', rend: 1 } as const;

battleDamaged(USHORAN_DAMAGED_ID, 'Monstrous Talons');

/** Rolls over a unit's Control characteristic. */
const beatsControl = (ctx: Ctx, player: PlayerId, target: UnitState, name: string): boolean =>
  abilityRoll(ctx, player, `${name}: ${target.name}`) > profileOf(ctx.scenario, target).control;

const LAST = part(SHROUDCAGE_ID, 'last', 'Shroudcage Fragment', {
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});
function shroud(ctx: Ctx, unit: UnitState, ids: readonly string[]): void {
  for (const id of ids) {
    const target = ctx.s.units[id]!;
    if (!beatsControl(ctx, unit.owner, target, 'Shroudcage Fragment')) continue;
    layTurn(ctx, unit, target, LAST, 'Shroudcage Fragment (Strike-last)');
    note(ctx, `Shroudcage Fragment: ${target.name} has Strike-last this turn.`);
  }
}
rampage({
  id: SHROUDCAGE_ID,
  name: 'Shroudcage Fragment',
  phase: 'combat',
  turn: 'any',
  can: (scenario, state, unit) => foesFought(scenario, state, unit).length > 0,
  use: (ctx, unit) => {
    const foes = foesFought(ctx.scenario, ctx.s, unit);
    if (foes.length <= SHROUDCAGE_TARGETS) {
      return shroud(
        ctx,
        unit,
        foes.map((e) => e.id),
      );
    }
    askUnits(
      ctx,
      unit.owner,
      SHROUDCAGE_KEY,
      'Shroudcage Fragment',
      `Pick up to ${SHROUDCAGE_TARGETS} enemy units: a roll over its Control gives it Strike-last.`,
      foes,
      { min: 1, max: SHROUDCAGE_TARGETS },
      { unit: unit.id },
    );
  },
});
ANSWERS.set(SHROUDCAGE_KEY, (ctx, _player, ids, data) =>
  shroud(ctx, ctx.s.units[String(data['unit'])]!, ids),
);

// It works through the delusion roll (`fleshEater.ts`).
passive(EPICENTRE_ID, 'Epicentre of Delusion');

// ─── Glimpse of Delusion ───

/** The enemy units a model of `target` can be made to strike: others in its combat range, or its own. */
const victimsOf = (scenario: Scenario, state: GameState, target: UnitState): UnitState[] =>
  byPoints(scenario, [
    ...unitsOf(state, target.owner).filter(
      (u) =>
        u.id !== target.id &&
        !profileOf(scenario, u).isFactionTerrain &&
        unitsWithin(scenario, target, u, COMBAT_RANGE) &&
        isUnitVisible(scenario, state, target, u),
    ),
    ...(aliveIndices(target).length >= 2 ? [target] : []),
  ]);

/** The model and weapon of `target` that hurt `victim` most. */
function bestStrike(
  scenario: Scenario,
  state: GameState,
  target: UnitState,
  victim: UnitState,
): { model: number; weapon: Weapon; damage: number } | undefined {
  const models = modelsWithinRangeOf(scenario, target, victim, COMBAT_RANGE);
  const champion = models.find((i) => profileOf(scenario, target).models[i]!.champion);
  const model = champion ?? models[0];
  if (model === undefined) return undefined;
  return profileOf(scenario, target)
    .weapons.filter((w) => w.kind === 'melee')
    .map((weapon) => {
      const used = usedWeapon(scenario, state, target, weapon);
      const damage = expectedWeaponDamage(scenario, state, target, victim, used, 'fight', [model]);
      return { model, weapon, damage };
    })
    .sort((a, b) => b.damage - a.damage)[0];
}

registerAbility({
  id: GLIMPSE_ID,
  name: 'Glimpse of Delusion',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'enemy',
    range: GLIMPSE_RANGE,
    filter: (scenario, state, _source, target) =>
      isArmyUnit(scenario, target) &&
      profileOf(scenario, target).weapons.some((w) => w.kind === 'melee') &&
      victimsOf(scenario, state, target).length > 0,
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    const { scenario, s } = ctx;
    const victims = victimsOf(scenario, s, target)
      .flatMap((v) => {
        const strike = bestStrike(scenario, s, target, v);
        return strike ? [{ v, damage: strike.damage }] : [];
      })
      .sort((a, b) => b.damage - a.damage)
      .map((x) => x.v);
    if (victims.length === 0) return;
    if (victims.length === 1) return glimpse(ctx, target, victims[0]!);
    askUnits(
      ctx,
      unit.owner,
      GLIMPSE_KEY,
      'Glimpse of Delusion',
      `Pick the enemy unit that a model of ${target.name} attacks.`,
      victims,
      { min: 1, max: 1 },
      { target: target.id },
    );
  },
});
function glimpse(ctx: Ctx, target: UnitState, victim: UnitState): void {
  const strike = bestStrike(ctx.scenario, ctx.s, target, victim);
  if (!strike) return;
  const { model, weapon } = strike;
  note(
    ctx,
    `Glimpse of Delusion: a model of ${target.name} attacks ${victim.name} with its ${weapon.name}.`,
  );
  resolveAttacks(ctx, {
    t: 'resolve',
    unit: target.id,
    mode: 'fight',
    allocations: [{ weaponId: weapon.id, target: victim.id }],
    allOutAttack: false,
    defended: [],
    onlyModels: [model],
  });
}
ANSWERS.set(GLIMPSE_KEY, (ctx, _player, ids, data) =>
  glimpse(ctx, ctx.s.units[String(data['target'])]!, ctx.s.units[ids[0]!]!),
);

/** `unit` stands wholly inside its own side's territory. */
const atHome = (scenario: Scenario, unit: UnitState): boolean => {
  const home = friendlyTerritories(scenario, unit.owner);
  return unitFootprints(scenario, unit).every((fp) =>
    home.some((poly) => footprintInsidePolygon(fp, poly)),
  );
};

delusion(
  {
    id: ONE_TRUE_KING_ID,
    name: 'The One True King',
    text: '+1 to your run and charge rolls and -1 to the enemy’s; Anti-charge (+1 Rend) for Serfs at home that did not charge',
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) => {
      if (!believes(state, eff.owner, eff.id)) return {};
      if (unit.owner !== eff.owner) return { runRollModifier: -1, chargeRollModifier: -1 };
      return deluded(scenario, eff.owner, unit)
        ? { runRollModifier: 1, chargeRollModifier: 1 }
        : {};
    },
    effectWeaponFor: (eff, unit, weapon, scenario, state) =>
      unit.owner === eff.owner &&
      believes(state, eff.owner, eff.id) &&
      isOwnMelee(weapon) &&
      isSerfs(scenario, unit) &&
      !unit.charged &&
      atHome(scenario, unit)
        ? withWeaponAbility(weapon, ANTI_CHARGE)
        : weapon,
  },
);

// ─── FE5: Abhorrant Ghoul Kings and their mounts ──────────────────────────────────

export const TERRORGHEIST_TALONS = "Terrorgheist's Skeletal Talons";
export const DRAGON_CLAWS = 'Draconic Claws';
export const GK_TERROR_LIMITS_ID = '5094-3614-8694-7a1e';
export const GK_TERROR_PREDATOR_ID = 'e85d-bb17-3072-5e55';
export const FEROCIOUS_HUNGER_ID = 'bf1b-63f8-a773-7305';
export const MENAGERIE_ID = 'eaea-c407-37ea-0dd2';
export const GK_DRAGON_LIMITS_ID = 'b2a-6b78-4f3c-50e9';
export const MONSTROUS_HUNGER_ID = '1c3-f4fe-657a-d595';
export const DRACONIC_TERROR_ID = '9d6b-e632-39f1-4b1b';
export const FOR_THE_KINGDOM_ID = 'a76d-9719-4405-b0ce';
export const GK_TERROR_WARSCROLL = 'c3e8-13a9-161d-1573';
export const GK_DRAGON_WARSCROLL = 'eac0-ccfe-4b67-34a';
const MOST_ATTACKS = 10;

/** Necromantic Limits: at most 10 Attacks, and `damaged` with 10 or more damage points. */
export function necromanticLimits(
  id: string,
  warscroll: string,
  weaponName: string,
  damaged: number,
): void {
  ATTACK_LIMITS.set(`${warscroll}:${weaponName}`, MOST_ATTACKS);
  passive(id, 'Necromantic Limits', {
    weaponFor: (unit, weapon) =>
      unit.damage >= DAMAGED_AT && weapon.name === weaponName
        ? { ...weapon, attacks: { n: 0, sides: 0, plus: damaged } }
        : weapon,
  });
}
necromanticLimits(GK_TERROR_LIMITS_ID, GK_TERROR_WARSCROLL, TERRORGHEIST_TALONS, 4);
necromanticLimits(GK_DRAGON_LIMITS_ID, GK_DRAGON_WARSCROLL, DRAGON_CLAWS, 5);

/** The champions, standard bearers and musicians left in `unit` (I1007). */
export function commandModels(scenario: Scenario, unit: UnitState): number {
  const { models, warscrollId } = profileOf(scenario, unit);
  const alive = aliveIndices(unit).length;
  const champions = aliveIndices(unit).filter((i) => models[i]!.champion).length;
  const bearers = warscrollById(warscrollId).keywords.reduce((n, k) => {
    const share = /^(?:STANDARD BEARER|MUSICIAN)(?: \((\d+)\/(\d+)\))?$/i.exec(k.trim());
    if (!share) return n;
    const each = share[2] ? Number(share[1]) / Number(share[2]) : 0;
    return n + (each > 0 ? Math.floor(models.length * each + 0.001) : 1);
  }, 0);
  return Math.min(alive, champions + bearers);
}

/** Wicked Predator: more Attacks for the Skeletal Talons against 1 enemy unit. */
export function wickedPredator(id: string): void {
  activated(
    {
      id,
      name: 'Wicked Predator',
      phase: 'combat',
      turn: 'any',
      limit: 'armyTurn',
      targets: (scenario, state, unit) =>
        foesFought(scenario, state, unit)
          .filter((e) => commandModels(scenario, e) > 0)
          .sort((a, b) => commandModels(scenario, b) - commandModels(scenario, a)),
      use: (ctx, unit, target) => {
        const attacks = commandModels(ctx.scenario, target);
        lay(ctx, unit, target.id, id, 'Wicked Predator', 'phase', { attacks });
        note(ctx, `Wicked Predator: +${attacks} Attacks for the Talons against ${target.name}.`);
      },
    },
    {
      effectWeaponAgainst: (eff, { attacker, target, weapon }, scenario) =>
        attacker.id === eff.sourceUnit &&
        target.id === eff.targetUnit &&
        weapon.name === TERRORGHEIST_TALONS
          ? moreAttacks(scenario, attacker, weapon, Number(eff.data?.['attacks']))
          : undefined,
    },
  );
}
wickedPredator(GK_TERROR_PREDATOR_ID);

const FEROCIOUS = part(FEROCIOUS_HUNGER_ID, 'hit', 'Ferocious Hunger', {
  effectModifiers: (eff, { attacker, weapon, mode }) =>
    mode === 'fight' && attacker.id === eff.targetUnit && isCompanion(weapon)
      ? [{ stat: 'hit', value: 1, source: 'Ferocious Hunger', appliesToCompanion: true }]
      : [],
});
rampage({
  id: FEROCIOUS_HUNGER_ID,
  name: 'Ferocious Hunger',
  phase: 'combat',
  turn: 'any',
  can: (scenario, state, unit) => foesFought(scenario, state, unit).length > 0,
  use: (ctx, unit) => {
    if (abilityRoll(ctx, unit.owner, 'Ferocious Hunger') < 3) return;
    layTurn(ctx, unit, unit, FEROCIOUS, 'Ferocious Hunger');
    note(ctx, `Ferocious Hunger: +1 to hit for the Companion weapons of ${unit.name}.`);
  },
});

delusion(
  {
    id: MENAGERIE_ID,
    name: 'A Majestic Menagerie',
    text: '+1 Attacks for Companion melee weapons near your Heroes',
  },
  {
    effectWeaponFor: (eff, unit, weapon, scenario, state) =>
      weapon.kind === 'melee' &&
      isCompanion(weapon) &&
      believes(state, eff.owner, eff.id) &&
      deluded(scenario, eff.owner, unit) &&
      nearHero(scenario, state, unit)
        ? moreAttacks(scenario, unit, weapon, 1)
        : weapon,
  },
);

standing(MONSTROUS_HUNGER_ID, 'Monstrous Hunger', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    isCourtier(scenario, unit) &&
    has(scenario, unit, MONSTER) &&
    !has(scenario, unit, HERO) &&
    carriers(scenario, state, eff.owner, MONSTROUS_HUNGER_ID).some((h) => inAura(scenario, h, unit))
      ? { runAndCharge: true }
      : {},
});

const TERRIFIED = part(DRACONIC_TERROR_ID, 'commands', 'Draconic Terror', {
  effectGrants: () => ({ cannotUseCommands: true }),
});
rampage({
  id: DRACONIC_TERROR_ID,
  name: 'Draconic Terror',
  phase: 'combat',
  turn: 'any',
  targets: (scenario, state, unit) =>
    foesFought(scenario, state, unit).filter((e) => isArmyUnit(scenario, e)),
  use: (ctx, unit, target) => {
    if (!beatsControl(ctx, unit.owner, target, 'Draconic Terror')) return;
    layTurn(ctx, unit, target, TERRIFIED, 'Draconic Terror (no commands)');
    note(ctx, `Draconic Terror: ${target.name} cannot use commands this turn.`);
  },
});

delusion(
  {
    id: FOR_THE_KINGDOM_ID,
    name: 'For the Kingdom!',
    text: '+1 to charge rolls for Knights and Monsters near your Heroes, +2 near a Ghoul King on Royal Zombie Dragon',
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) => {
      if (
        !believes(state, eff.owner, eff.id) ||
        !deluded(scenario, eff.owner, unit) ||
        !(has(scenario, unit, KNIGHTS) || has(scenario, unit, MONSTER))
      ) {
        return {};
      }
      const dragon = (h: UnitState): boolean => isWarscroll(scenario, h, GK_DRAGON_WARSCROLL);
      if (nearHero(scenario, state, unit, dragon)) return { chargeRollModifier: 2 };
      return nearHero(scenario, state, unit) ? { chargeRollModifier: 1 } : {};
    },
  },
);

export const CODE_OF_HONOUR_ID = '8a5d-ac8-6b1-4248';
delusion(
  {
    id: CODE_OF_HONOUR_ID,
    name: 'Code of Honour',
    text: '+1 Damage for your non-Unique Heroes’ melee weapons against enemy Heroes',
  },
  {
    effectModifiers: (eff, { attacker, target, mode }, scenario, state) =>
      mode === 'fight' &&
      believes(state, eff.owner, eff.id) &&
      deluded(scenario, eff.owner, attacker) &&
      has(scenario, attacker, HERO) &&
      !has(scenario, attacker, 'UNIQUE') &&
      has(scenario, target, HERO)
        ? [{ stat: 'damage', value: 1, source: 'Code of Honour' }]
        : [],
  },
);

// ─── FE5: Abhorrant Archregent ────────────────────────────────────────────────────

export const COUNTLESS_SERVANTS_ID = '4ced-13a-f87-f2e4';
export const MUSICIANS_PLAY_ID = '3bf4-5bf0-6739-68ff';

activated({
  id: COUNTLESS_SERVANTS_ID,
  name: 'Countless Servants',
  phase: 'hero',
  turn: 'your',
  limit: 'armyTurn',
  targets: musterable,
  use: (ctx, unit, target) => {
    if (abilityRoll(ctx, unit.owner, 'Countless Servants') < 3) return;
    bringBack(ctx, target, 'Countless Servants');
  },
});

delusion(
  {
    id: MUSICIANS_PLAY_ID,
    name: 'Musicians, Play!',
    text: '-1 to hit for shooting at your units near your Heroes',
  },
  {
    effectModifiers: (eff, { target, mode }, scenario, state) =>
      mode === 'shoot' &&
      believes(state, eff.owner, eff.id) &&
      deluded(scenario, eff.owner, target) &&
      nearHero(scenario, state, target)
        ? [{ stat: 'hit', value: -1, source: 'Musicians, Play!' }]
        : [],
  },
);

// ─── FE5: Marrowscroll Herald ─────────────────────────────────────────────────────

export const INFECTED_ID = '1a3a-7639-c04-2aa8';
export const ENTREATY_ID = 'a8fc-646f-b789-c54c';
const ENTREATY_KEY = 'feEntreaty';
const ENTREATY_RANGE = 6;
const INFECTED = 'INFECTED';

/** Infected: a 5+ undoes what an Infected enemy unit declares. */
function infectionStrikes(ctx: Ctx, player: PlayerId, enemy: UnitState): boolean {
  if (carriers(ctx.scenario, ctx.s, player, INFECTED_ID).length === 0) return false;
  return abilityRoll(ctx, player, `Infected: ${enemy.name}`) >= 5;
}
const INFECTION = part(INFECTED_ID, 'infected', 'Infected', {
  effectGrants: () => ({ keywords: [INFECTED] }),
  effectNegatesCommand: (ctx, effect, unit) => infectionStrikes(ctx, effect.owner, unit),
});
passive(INFECTED_ID, 'Infected', {
  kind: 'activated',
  // Any number of Heralds roll once for each ability declared (I1008).
  onEnemyMagicDeclared: (ctx, holder, caster) =>
    carriers(ctx.scenario, ctx.s, holder.owner, INFECTED_ID)[0]?.id === holder.id &&
    (ctx.s.effects ?? []).some((e) => e.id === INFECTION && e.targetUnit === caster.id) &&
    infectionStrikes(ctx, holder.owner, caster),
});

const REJECTED = part(ENTREATY_ID, 'last', "The King's Entreaty", {
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});
activated({
  id: ENTREATY_ID,
  name: "The King's Entreaty",
  phase: 'charge',
  turn: 'enemy',
  limit: 'armyTurn',
  targets: (scenario, state, unit) => foesSeen(scenario, state, unit, ENTREATY_RANGE),
  use: (ctx, unit, target) => {
    if (abilityRoll(ctx, unit.owner, "The King's Entreaty") < 3) return;
    ask(ctx, opponent(unit.owner), ENTREATY_KEY, {
      title: "The King's Entreaty",
      prompt: `Does ${target.name} accept the entreaty of ${unit.name}?`,
      options: [
        {
          id: 'reject',
          label: 'Reject',
          detail: 'It has Strike-last for the rest of the turn',
        },
        {
          id: 'accept',
          label: 'Accept',
          detail: 'It is Infected all battle: its commands, spells and prayers fail on a 5+',
        },
      ],
      min: 1,
      max: 1,
      defaults: ['accept'],
      data: { unit: unit.id, target: target.id },
    });
  },
});
ANSWERS.set(ENTREATY_KEY, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  if (ids[0] === 'reject') {
    layTurn(ctx, unit, target, REJECTED, "The King's Entreaty (Strike-last)");
    note(ctx, `${target.name} rejects the entreaty: Strike-last this turn.`);
  } else {
    lay(ctx, unit, target.id, INFECTION, 'Infected', 'battle');
    note(ctx, `${target.name} accepts the entreaty: it is Infected for the rest of the battle.`);
  }
});

// ─── FE5: Nagash, Supreme Lord of the Undead ──────────────────────────────────────

export const NAGASH_DAMAGED_ID = 'e8cf-1618-d6be-a884';
export const STAFF_OF_POWER_ID = 'bfb8-ece1-f289-7057';
export const HAND_OF_DUST_ID = 'ed1e-5b4b-7b3d-133f';
export const SUPREME_LORD_ID = 'c1ea-3098-8940-1e15';
export const INVOCATION_ID = '8a56-829c-c47b-40ec';
const INVOCATION_KEY = 'feInvocation';
const INVOCATION_HEALTH = 3;

passive(NAGASH_DAMAGED_ID, 'Battle Damaged', {
  powerLevelPenalty: (unit) => (unit.damage >= DAMAGED_AT ? 3 : 0),
});

const MISCAST = part(STAFF_OF_POWER_ID, 'miscast', 'The Staff of Power: miscast', {});
const hasMiscast = (state: GameState, unit: UnitState): boolean =>
  (state.effects ?? []).some((e) => e.id === MISCAST && e.targetUnit === unit.id);
passive(STAFF_OF_POWER_ID, 'The Staff of Power', {
  passiveGrants: (unit, _scenario, state) => ({
    castsAfterMiscast: true,
    ...(hasMiscast(state, unit) ? {} : { castingRollBonus: 2 }),
  }),
});
HOOKS.afterAction.push((ctx, player) => {
  for (const ev of [...ctx.events]) {
    if (ev.t !== 'cast' || !ev.miscast) continue;
    const unit = carriers(ctx.scenario, ctx.s, player, STAFF_OF_POWER_ID).find(
      (u) => u.id === ev.unit,
    );
    if (unit && !hasMiscast(ctx.s, unit)) {
      layTurn(ctx, unit, unit, MISCAST, 'The Staff of Power: miscast this turn');
    }
  }
});

rampage({
  id: HAND_OF_DUST_ID,
  name: 'Hand of Dust',
  phase: 'end',
  turn: 'any',
  prompt: 'pick a Hero or Monster in combat with him. On an even roll it is destroyed.',
  targets: (scenario, state, unit) =>
    foesFought(scenario, state, unit).filter(
      (e) =>
        (has(scenario, e, HERO) || has(scenario, e, MONSTER)) &&
        isUnitVisible(scenario, state, unit, e),
    ),
  // Hiding a dice in one of two hands is an even chance, so a dice is rolled (as I908).
  use: (ctx, unit, target) => {
    if (abilityRoll(ctx, unit.owner, 'Hand of Dust') % 2 === 0) {
      destroyUnit(ctx, target, 'Hand of Dust');
    }
  },
});

activated({
  id: SUPREME_LORD_ID,
  name: 'Supreme Lord of the Undead',
  phase: 'hero',
  turn: 'your',
  limit: 'armyBattle',
  targets: (scenario, state, unit) =>
    fallen(
      scenario,
      state,
      unit.owner,
      (u) => has(scenario, u, 'DEATH') && !has(scenario, u, HERO),
    ),
  use: (ctx, unit, target) => replaceUnit(ctx, target, unit, { gap: OTHERS_GAP }),
});

const INVOKED = part(INVOCATION_ID, 'ward', 'Invocation of Nagash', {
  effectGrants: () => ({ ward: 5 }),
});
registerAbility({
  id: INVOCATION_ID,
  name: 'Invocation of Nagash',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  repeatSameUnit: true,
  target: {
    side: 'any',
    range: GLIMPSE_RANGE,
    whollyWithin: true,
    filter: (scenario, state, source, target) =>
      !(state.effects ?? []).some((e) => e.id === INVOCATION_ID && e.targetUnit === target.id) &&
      (target.owner !== source.owner || has(scenario, target, 'DEATH')),
  },
  onDeclare: (ctx, caster, target) => {
    if (target) layTurn(ctx, caster, target, INVOCATION_ID, 'Invocation of Nagash');
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    if (target.owner !== unit.owner) {
      const n = rollD3(ctx, unit.owner, 'Invocation of Nagash');
      inflictMortalDamage(ctx, target, n, 'Invocation of Nagash');
      return;
    }
    if (!target.models.some((m) => !m.alive)) return invoke(ctx, unit, target, 'ward');
    ask(ctx, unit.owner, INVOCATION_KEY, {
      title: 'Invocation of Nagash',
      prompt: `Pick the effect on ${target.name}.`,
      options: [
        { id: 'return', label: 'Return slain models worth up to 3 Health' },
        { id: 'ward', label: 'Ward (5+) until your next turn' },
      ],
      min: 1,
      max: 1,
      defaults: ['return'],
      data: { unit: unit.id, target: target.id },
    });
  },
});
ANSWERS.set(INVOCATION_KEY, (ctx, _player, ids, data) =>
  invoke(ctx, ctx.s.units[String(data['unit'])]!, ctx.s.units[String(data['target'])]!, ids[0]!),
);
function invoke(ctx: Ctx, unit: UnitState, target: UnitState, effect: string): void {
  if (effect === 'ward') {
    lay(ctx, unit, target.id, INVOKED, 'Invocation of Nagash', 'startOfNextTurn');
    note(ctx, `Invocation of Nagash: ${target.name} has Ward (5+) until your next turn.`);
    return;
  }
  const n = returnModels(ctx, target, INVOCATION_HEALTH);
  note(ctx, `Invocation of Nagash: ${n} slain model(s) return to ${target.name}.`);
}

// Every Delusion asks `deluded`, which leaves him out.
passive(UTTER_CONTEMPT_ID, 'Utter Contempt');
