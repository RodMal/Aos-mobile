import { rallyPoints, rallySpend, RALLY_ROLLS } from '../rules/core/rally.js';
import { moveOf } from '../rules/factions/seraphon.js';
import {
  chargeDiceCount,
  commandNegated,
  healingPrevented,
  unitGrants,
} from './abilities/effects.js';
import { d6, d6s, illegal, rollD3, type Ctx } from './ctx.js';
import { arcanePredatorPrey } from './abilities/manifestations.js';
import { slainModels } from './addedModels.js';
import { inflictMortalDamage, returnPosition } from './damage.js';
import {
  CHARGE_END_RANGE,
  enemiesInCombat,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitById,
  unitsOf,
  unitsWithin,
} from './query.js';
import {
  WYLDWOOD_SETUP_ID,
  nextWyldwoodPiece,
  remainingWyldwoodPieces,
  suggestWyldwoodSetUp,
} from './wyldwood.js';
import { addEffect } from './abilities/effects.js';
import { FURY_OF_THE_FOREST_ID } from './abilities/commands.js';
import {
  type CommandId,
  type Frame,
  type GameState,
  type MoveKind,
  type PlayerState,
  type Scenario,
  type UnitId,
  type UnitState,
} from './types.js';
import {
  GODDESS_OF_LIFE_DAMAGE,
  canCounterCharge,
  canFuryOfTheForest,
  canMagicalIntervention,
  canRally,
  canRedeploy,
  commandBlocker,
  coveringFireAllocations,
  goddessOfLifeUnits,
  landAwakensTargets,
  payCommand,
  powerThroughTargets,
} from './eligibility.js';
import { unitOptions } from './decisions.js';
import { chargeRestriction, guardianAvailable } from './relocate.js';
import { startAttacks } from './placing.js';

// ─── Actions ──────────────────────────────────────────────────────────────────

/**
 * Pays for `command` and records it. False when the command has no effect (Mantle of Entrails):
 * it still counts as used and the command points are still spent, so the caller stops there.
 */
export function useCommandOn(ctx: Ctx, command: CommandId, unit: UnitState): boolean {
  const blocker = commandBlocker(ctx.scenario, ctx.s, unit.owner, command, unit);
  if (blocker) illegal(blocker);
  payCommand(ctx.scenario, ctx.s, unit.owner, command, unit);
  ctx.events.push({ t: 'command', player: unit.owner, command, unit: unit.id });
  return !commandNegated(ctx, unit, command);
}

export function declareMove(ctx: Ctx, unitId: UnitId, kind: MoveKind, atTheDouble = false): void {
  const { s } = ctx;
  const option = unitOptions(ctx.scenario, s, unitId).find(
    (o) => o.t === 'move' && o.kind === kind,
  );
  if (!option || option.t !== 'move') illegal(`That unit cannot ${kind} now.`);
  const unit = s.units[unitId]!;
  const dice: number[] = [];
  let allowance = option.allowance;
  if (atTheDouble) {
    if (kind !== 'run') illegal('At the Double is used with a run.');
  }
  // Mantle of Entrails: At the Double with no effect leaves an ordinary run.
  if (atTheDouble && useCommandOn(ctx, 'atTheDouble', unit)) {
    dice.push(6);
    allowance += 6;
    unit.moved = 'run';
  } else if (kind === 'run') {
    const grants = unitGrants(ctx.scenario, s, unit);
    let roll = d6(ctx);
    ctx.events.push({ t: 'roll', player: s.active, label: 'Run', dice: [roll] });
    // Surge Forward: a run roll below the average is re-rolled.
    if (grants.runReroll && roll <= 3) {
      roll = d6(ctx);
      ctx.events.push({
        t: 'note',
        text: `${unit.name} re-rolls its run roll (${grants.runReroll}).`,
      });
      ctx.events.push({ t: 'roll', player: s.active, label: 'Run', dice: [roll] });
    }
    dice.push(roll);
    const mod = grants.runRollModifier ?? 0;
    // A Splendid Pageant: a roll of 1-3 can be used as 4.
    const used = Math.max(roll, grants.runMinimum ?? 0);
    if (used > roll) {
      ctx.events.push({ t: 'note', text: `${unit.name} uses ${used} for its run roll.` });
    }
    // Counter-current: the roll is halved, rounding up, before modifiers.
    const base = grants.halvesMoveRolls ? Math.ceil(used / 2) : used;
    allowance += Math.max(0, base + mod);
    // A run is committed once the die is rolled, whether or not the unit then moves.
    unit.moved = 'run';
    if (grants.halvesMoveRolls) {
      ctx.events.push({
        t: 'note',
        text: `${grants.halvesMoveRolls}: the run roll is halved to ${base}.`,
      });
    }
    if (mod) {
      ctx.events.push({
        t: 'note',
        text: `Run roll ${mod > 0 ? '+' : ''}${mod}: ${Math.max(0, base + mod)}.`,
      });
    }
  }
  s.stack.push({ t: 'place', unit: unitId, reason: kind, allowance, dice });
}

export function rally(ctx: Ctx, unitId: UnitId): void {
  const { s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canRally(ctx.scenario, s, unit)) illegal('That unit cannot rally now.');
  if (!useCommandOn(ctx, 'rally', unit)) return;
  const grants = unitGrants(ctx.scenario, s, unit);
  const dice = d6s(ctx, RALLY_ROLLS + (grants.extraRallyRolls ?? 0));
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Rally', dice });
  // Icon of Slaughter with a Hag Queen: D3 more rally points.
  const extra =
    (grants.rallyPointsD3 ? rollD3(ctx, unit.owner, 'Icon of Slaughter') : 0) +
    (grants.extraRallyPoints ?? 0);
  const health = profileOf(ctx.scenario, unit).health;
  const dead = slainModels(unit);
  // Crown of Serpents: no healing and no slain models returned.
  let points = healingPrevented(s, unit, ctx.scenario) ? 0 : rallyPoints(dice) + extra;
  const spend = rallySpend(points, health, dead.length, unit.damage);
  let returned = 0;
  for (const i of dead.slice(0, spend.returnModels)) {
    const at = returnPosition(ctx.scenario, s, unit, i);
    if (!at) break;
    Object.assign(unit.models[i]!, at, { alive: true });
    points -= health;
    returned++;
  }
  const healed = Math.min(points, unit.damage);
  unit.damage -= healed;
  ctx.events.push({
    t: 'note',
    text: `${unit.name} rallies: ${returned} model(s) returned, ${healed} damage healed.`,
  });
}

export function redeploy(ctx: Ctx, unitId: UnitId): void {
  const { s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canRedeploy(ctx.scenario, s, unit)) illegal('That unit cannot redeploy now.');
  if (!useCommandOn(ctx, 'redeploy', unit)) return;
  const roll = d6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Redeploy', dice: [roll] });
  // Shadow-Blooded: a roll of 1-3 can be used as 4.
  const least = unitGrants(ctx.scenario, s, unit).redeployMinimum ?? 0;
  const distance = Math.max(roll, least);
  if (distance > roll) {
    ctx.events.push({ t: 'note', text: `${unit.name} uses ${distance} for its Redeploy roll.` });
  }
  // A Redeploy is a run ability (owner's ruling, 2026-11-12): the unit counts as having run.
  unit.moved = 'run';
  s.stack.push({ t: 'place', unit: unit.id, reason: 'normal', allowance: distance, dice: [roll] });
}

export function coveringFire(ctx: Ctx, unitId: UnitId): void {
  const { s } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('Unknown unit.');
  const allocations = coveringFireAllocations(ctx.scenario, s, unit);
  if (allocations.length === 0) illegal('That unit cannot use Covering Fire now.');
  if (!useCommandOn(ctx, 'coveringFire', unit)) return;
  unit.shot = true;
  startAttacks(ctx, unit, 'shoot', allocations, false, true);
}

export function counterCharge(ctx: Ctx, unitId: UnitId): void {
  const { s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canCounterCharge(ctx.scenario, s, unit)) {
    illegal('That unit cannot use Counter-charge now.');
  }
  if (!useCommandOn(ctx, 'counterCharge', unit)) return;
  unit.chargeDeclared = true;
  // Guardian Of The Glades is a reaction to any Charge ability, a Counter-charge too: asked before
  // the roll.
  if (guardianAvailable(ctx.scenario, s, unit)) {
    s.stack.push({ t: 'chargeRoll', unit: unit.id });
    s.stack.push({
      t: 'reaction',
      player: unit.owner,
      options: [{ ability: 'guardianOfTheGlades', unit: unit.id, cost: 0 }],
      trigger: `ownCharge:${unit.id}`,
    });
    return;
  }
  rollAndPushCharge(ctx, unit);
}

export function magicalIntervention(ctx: Ctx, unitId: UnitId): void {
  const { s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !canMagicalIntervention(ctx.scenario, s, unit)) {
    illegal('That unit cannot use Magical Intervention now.');
  }
  if (!useCommandOn(ctx, 'magicalIntervention', unit)) return;
  unit.magicalIntervention = true;
  s.stack.push({ t: 'magicalIntervention', unit: unit.id });
}

export function powerThrough(ctx: Ctx, unitId: UnitId, targetId?: UnitId): void {
  const { s } = ctx;
  const unit = s.units[unitId];
  if (!unit) illegal('Unknown unit.');
  const targets = powerThroughTargets(ctx.scenario, s, unit);
  if (targets.length === 0) illegal('That unit cannot use Power Through now.');
  const chosenId = targetId ?? targets[0]!;
  if (!targets.includes(chosenId)) {
    illegal('Power Through must target an engaged enemy unit with a lower Health characteristic.');
  }
  const target = unitById(s, chosenId);
  if (!useCommandOn(ctx, 'powerThrough', unit)) return;
  const dmg = rollD3(ctx, unit.owner, 'Power Through (D3 mortal damage)');
  inflictMortalDamage(ctx, target, dmg, 'Power Through');
  const allowance = moveOf(ctx.scenario, s, unit);
  // It may stay in combat with the units it is in combat with now, but no others
  // (owner's ruling, 2026-11-11).
  const engagedWith = enemiesInCombat(ctx.scenario, s, unit).map((e) => e.id);
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'powerThrough',
    allowance,
    dice: [],
    engagedWith,
  });
}

export function forwardToVictory(ctx: Ctx, unitId: UnitId): void {
  const { s } = ctx;
  const unit = s.units[unitId];
  if (!unit || !unit.chargeDeclared || unit.charged) {
    illegal('Forward to Victory can only be used after a charge roll.');
  }
  // A roll is re-rolled once only (Increase Time Flow is the other re-roll).
  if (unit.chargeRerolled) illegal('That charge roll has already been re-rolled.');
  if (!useCommandOn(ctx, 'forwardToVictory', unit)) return;
  unit.chargeRerolled = true;
  const top = s.stack[s.stack.length - 1];
  if (top?.t === 'place' && top.unit === unitId && top.reason === 'charge') {
    s.stack.pop();
  }
  rollAndPushCharge(ctx, unit);
}

/**
 * Rolls `unit`'s charge dice: 2D6, or 1 die when its charge rolls use a die fewer (Heartseekers),
 * the second then 0.
 */
export function rollChargeDice(
  ctx: Ctx,
  unit: UnitState,
): { dice: [number, number]; oneDie: boolean } {
  const oneDie = chargeDiceCount(ctx.scenario, ctx.s, unit) === 1;
  const dice: [number, number] = [d6(ctx), oneDie ? 0 : d6(ctx)];
  // Sound the Attack: the lowest die is changed to match the highest.
  if (!oneDie && dice[0] !== dice[1] && unitGrants(ctx.scenario, ctx.s, unit).chargeMatchHighest) {
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Charge roll', dice: [...dice] });
    const high = Math.max(dice[0], dice[1]);
    dice[0] = high;
    dice[1] = high;
    ctx.events.push({
      t: 'note',
      text: `Sound the Attack: ${unit.name}'s lowest charge die becomes a ${high}.`,
    });
  }
  return { dice, oneDie };
}

const chargeEvent = (unit: UnitState, dice: [number, number], oneDie: boolean, success: boolean) =>
  ({
    t: 'chargeRoll',
    unit: unit.id,
    dice,
    success,
    ...(oneDie ? { oneDie: true } : {}),
  }) as const;

/**
 * True when a charge roll of `roll` lets `unit` end its charge move within combat range of an
 * enemy unit it may charge (not faction terrain; Guardian Of The Glades: only those it names).
 */
export function chargeReaches(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  roll: number,
): boolean {
  const only = chargeRestriction(scenario, state, unit, roll);
  return (
    roll > 0 &&
    unitsOf(state, opponent(unit.owner))
      .filter((e) => !isFactionTerrainUnit(scenario, e) && (!only || only.includes(e.id)))
      .some((e) => unitsWithin(scenario, unit, e, roll + CHARGE_END_RANGE))
  );
}

/**
 * Rolls `unit`'s charge roll and, when it reaches an enemy unit, asks for the charge move.
 * Returns the final roll unmodified: the sum of its dice (Gauntlet of Serpents).
 */
export function rollAndPushCharge(ctx: Ctx, unit: UnitState): number {
  const { s } = ctx;
  let { dice, oneDie } = rollChargeDice(ctx, unit);
  const grants = unitGrants(ctx.scenario, s, unit);
  const mod = grants.chargeRollModifier;
  const reaches = (roll: number): boolean => chargeReaches(ctx.scenario, s, unit, roll);
  // Arcane Predator (I214): a third die while an enemy manifestation is within 18".
  const predator = arcanePredatorPrey(ctx.scenario, s, unit) !== null;
  const extraDie = (): number => {
    if (!predator) return 0;
    const die = d6(ctx);
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Arcane Predator', dice: [die] });
    return die;
  };
  // Stegadon Charge (D1b): 1 more dice, to a maximum of 3 dice in all. Beckon the Hunt: the same,
  // and then 1 dice is discarded, the lowest.
  const moreLabel = grants.chargeExtraDie ?? grants.chargeDiscardDie;
  const more = Boolean(moreLabel) && (oneDie ? 1 : 2) + (predator ? 1 : 0) < 3;
  const discard = more && !grants.chargeExtraDie && Boolean(grants.chargeDiscardDie);
  const moreDie = (): number => {
    if (!more) return 0;
    const die = d6(ctx);
    ctx.events.push({ t: 'roll', player: unit.owner, label: moreLabel!, dice: [die] });
    return die;
  };
  // The dice the charge roll keeps (all of them, unless one is discarded).
  const kept = (): number[] => {
    const all = [
      ...(oneDie ? [dice[0]] : dice),
      ...(predator ? [extra] : []),
      ...(more ? [third] : []),
    ];
    if (!discard) return all;
    const low = all.indexOf(Math.min(...all));
    return all.filter((_, i) => i !== low);
  };
  const diceSum = (): number =>
    discard ? kept().reduce((a, b) => a + b, 0) : dice[0] + dice[1] + extra + third;
  // Counter-current: the roll is halved, rounding up, before modifiers.
  const keptSum = (): number => (grants.halvesMoveRolls ? Math.ceil(diceSum() / 2) : diceSum());
  let extra = extraDie();
  let third = moreDie();
  let roll = Math.max(0, keptSum() + mod);
  let success = reaches(roll);
  // Strident War Cry (I157): a failed charge roll is re-rolled, once.
  if (!success && grants.chargeReroll && !unit.chargeRerolled) {
    ctx.events.push(chargeEvent(unit, dice, oneDie, success));
    ctx.events.push({
      t: 'note',
      text: `${unit.name} re-rolls its charge roll (${grants.chargeReroll}).`,
    });
    unit.chargeRerolled = true;
    ({ dice, oneDie } = rollChargeDice(ctx, unit));
    extra = extraDie();
    third = moreDie();
    roll = Math.max(0, keptSum() + mod);
    success = reaches(roll);
  }
  // Pitiless Warlord: 1 dice of a failed charge roll is re-rolled, the lowest, once per charge.
  if (!success && grants.chargeDieReroll && !unit.chargeDieRerolled) {
    unit.chargeDieRerolled = true;
    const slots = [0, ...(oneDie ? [] : [1]), ...(more ? [2] : [])];
    const value = (i: number): number => (i === 2 ? third : dice[i as 0 | 1]);
    const low = slots.reduce((a, b) => (value(b) < value(a) ? b : a));
    const die = d6(ctx);
    ctx.events.push({
      t: 'note',
      text: `${unit.name} re-rolls a charge dice of ${value(low)} (${grants.chargeDieReroll}): ${die}.`,
    });
    if (low === 2) third = die;
    else dice = (low === 0 ? [die, dice[1]] : [dice[0], die]) as [number, number];
    roll = Math.max(0, keptSum() + mod);
    success = reaches(roll);
  }
  ctx.events.push(chargeEvent(unit, dice, oneDie, success));
  if (grants.halvesMoveRolls) {
    ctx.events.push({
      t: 'note',
      text: `${grants.halvesMoveRolls}: ${unit.name}'s charge roll is halved to ${keptSum()}.`,
    });
  }
  if (success) {
    s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'charge',
      allowance: roll,
      dice: kept(),
    });
  }
  if (discard) {
    ctx.events.push({
      t: 'note',
      text: `${unit.name} keeps ${kept().join(' and ')} for its charge roll (${grants.chargeDiscardDie}).`,
    });
  }
  return keptSum();
}

/** Hero phase: sets up a further Awakened Wyldwood (the piece in `choice`, else the next) at a suggested legal spot, then places it. */
export function setUpWyldwood(ctx: Ctx, handleId: UnitId, choice?: string): void {
  const { s } = ctx;
  const handle = s.units[handleId]!;
  if (
    !unitOptions(ctx.scenario, s, handleId).some(
      (o) => o.t === 'ability' && o.abilityId === WYLDWOOD_SETUP_ID,
    )
  ) {
    illegal('No further Awakened Wyldwood can be set up now.');
  }
  const number = choice === undefined ? undefined : Number(choice);
  if (
    number !== undefined &&
    !remainingWyldwoodPieces(ctx.scenario, s, handle.owner).some((p) => p.piece === number)
  ) {
    illegal('That Wyldwood piece is already on the battlefield.');
  }
  const piece = nextWyldwoodPiece(ctx.scenario, s, handle.owner, number);
  const spot = suggestWyldwoodSetUp(ctx.scenario, s, piece);
  if (!spot) illegal('There is no room to set up another Awakened Wyldwood.');
  const m = spot.models[0]!;
  piece.models[0] = { x: m.x, y: m.y, rot: m.rot, alive: true };
  s.units[piece.id] = piece;
  s.unitOrder.push(piece.id);
  s.players[handle.owner].wyldwoodSetUpTurn = `${s.round}:${s.turnIndex}`;
  s.stack.push({ t: 'place', unit: piece.id, reason: 'setUp', allowance: 0, dice: [] });
}

/** Cancels a pending Wyldwood set-up: the piece is taken away and may be set up later. */
export function cancelWyldwood(ctx: Ctx, unitId: UnitId): void {
  const { s } = ctx;
  const unit = s.units[unitId]!;
  s.units = Object.fromEntries(Object.entries(s.units).filter(([id]) => id !== unitId));
  s.unitOrder = s.unitOrder.filter((id) => id !== unitId);
  delete s.players[unit.owner].wyldwoodSetUpTurn;
}

/** Fury of The Forest: the unit has Strike-first for the rest of the turn. */
export function furyOfTheForest(ctx: Ctx, unitId: UnitId): void {
  const unit = ctx.s.units[unitId];
  if (!unit || !canFuryOfTheForest(ctx.scenario, ctx.s, unit)) {
    illegal('That unit cannot use Fury of The Forest now.');
  }
  if (!useCommandOn(ctx, 'furyOfTheForest', unit)) return;
  addEffect(ctx.s, {
    id: FURY_OF_THE_FOREST_ID,
    name: 'Fury of The Forest',
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({ t: 'note', text: `${unit.name} has Strike-first for the rest of the turn.` });
}

/**
 * Pays for a replacement command and starts the set-up: the unit keeps `keep` models (the
 * others stay slain), its damage is cleared and a `place` frame follows. Passing the frame
 * undoes everything (`undoReplacement`).
 */
function startReplacement(
  ctx: Ctx,
  command: CommandId,
  unit: UnitState,
  keep: number,
  damage?: number,
): void {
  const { s } = ctx;
  const blocker = commandBlocker(ctx.scenario, s, unit.owner, command, unit, true);
  if (blocker) illegal(blocker);
  const undo = {
    unit: JSON.parse(JSON.stringify(unit)) as UnitState,
    player: JSON.parse(JSON.stringify(s.players[unit.owner])) as PlayerState,
  };
  payCommand(ctx.scenario, s, unit.owner, command, unit);
  ctx.events.push({ t: 'command', player: unit.owner, command, unit: unit.id });
  unit.models.forEach((m, i) => {
    m.alive = i < keep;
  });
  unit.damage = 0;
  unit.maxModels = keep;
  // Core 24.2: replaced once only; a replacement unit cannot be replaced again.
  unit.replaced = true;
  s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    replacement: { undo, ...(damage !== undefined ? { damage } : {}) },
  });
}

/** The Land Awakens: a destroyed unit comes back with half its models, rounded up. */
export function landAwakens(ctx: Ctx, handleId: UnitId, targetId?: UnitId): void {
  const { s } = ctx;
  const target = s.units[targetId ?? handleId];
  if (!target || !landAwakensTargets(ctx.scenario, s, target.owner).includes(target.id)) {
    illegal('The Land Awakens needs a destroyed non-Hero Revenant Infantry or Dryads unit.');
  }
  startReplacement(ctx, 'landAwakens', target, Math.ceil(target.models.length / 2));
}

/** The Goddess Of Life: a replacement unit with 8 damage points (no ward rolls). */
export function goddessOfLife(ctx: Ctx, handleId: UnitId, targetId?: UnitId): void {
  const { s } = ctx;
  const target = s.units[targetId ?? handleId];
  if (!target || !goddessOfLifeUnits(ctx.scenario, s, target.owner).includes(target.id)) {
    illegal('That unit cannot use The Goddess Of Life now.');
  }
  startReplacement(ctx, 'goddessOfLife', target, target.models.length, GODDESS_OF_LIFE_DAMAGE);
  s.players[target.owner].goddessOfLifeUsed = true;
}

/** Declining to set up a replacement unit: the command is taken back, its cost refunded. */
export function undoReplacement(ctx: Ctx, frame: Extract<Frame, { t: 'place' }>): void {
  const undo = frame.replacement?.undo;
  if (!undo) return;
  // Frames are copied shallowly between states: copy the snapshot before it is edited.
  const copy = JSON.parse(JSON.stringify(undo)) as typeof undo;
  ctx.s.units[copy.unit.id] = copy.unit;
  ctx.s.players[copy.unit.owner] = copy.player;
}
