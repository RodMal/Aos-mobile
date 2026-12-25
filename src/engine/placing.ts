import {
  abilitiesOf,
  addEffect,
  fireTriggers,
  getAbility,
  unitGrants,
} from './abilities/effects.js';
import { SHADOWCREEP_ID } from './abilities/sylvaneth.js';
import { resolveAttacks } from './combat.js';
import { d6, d6s, illegal, rollD3, type Ctx } from './ctx.js';
import { allocateDamage, doomedByQueuedDamage, inflictMortalDamage } from './damage.js';
import { noteDeployed } from './deployment.js';
import { placementDistance } from './movement.js';
import {
  aliveIndices,
  enemiesInCombat,
  isFactionTerrainUnit,
  opponent,
  profileOf,
} from './query.js';
import {
  autoSweepPicks,
  crossesFeature,
  passedAcross,
  SCYTHING_REACH,
  sweepKind,
  type SweepKind,
} from './sweep.js';
import { dwindling } from '../rules/factions/seasons.js';
import {
  type Allocation,
  type AttackMode,
  type Frame,
  type Placement,
  type ReactionOption,
  type UnitId,
  type UnitState,
} from './types.js';
import { commandBlocker } from './eligibility.js';
import { removeOvergrownToken } from './overgrowth.js';
import { startRound } from './turns.js';
import { checkPlacement, unitOptions } from './decisions.js';
import {
  canHiddenHunters,
  HIDDEN_AGENT_ID,
  reserveDeployAbility,
  reserveDeployDef,
} from './reserve.js';
import { rollAndPushCharge, useCommandOn } from './commands.js';
import {
  packEnemyAttackOptions,
  packOwnAttackOptions,
  packEnemyChargeOptions,
  packOwnChargeOptions,
} from './extensions.js';

/** Placements that set a unit up rather than move it. */
const SET_UPS: ReadonlySet<string> = new Set([
  'summon',
  'deploy',
  'setUp',
  'replacement',
  'relocate',
]);

export function place(ctx: Ctx, placement: Placement): void {
  const { s } = ctx;
  const frame = s.stack[s.stack.length - 1];
  if (!frame || frame.t !== 'place') illegal('No unit is being placed right now.');
  const violations = checkPlacement(ctx.scenario, s, placement);
  if (violations.length > 0) illegal(violations[0]!.message, violations);
  const unit = s.units[frame.unit]!;
  const distance =
    frame.reason === 'summon' ||
    frame.reason === 'deploy' ||
    frame.reason === 'setUp' ||
    frame.reason === 'replacement' ||
    frame.reason === 'relocate'
      ? 0
      : placementDistance(unit, placement);
  // A manifestation's movement ability: the units it passes across, found before it moves.
  const sweep = frame.reason === 'normal' ? sweepKind(ctx.scenario, unit) : null;
  const swept = sweep
    ? passedAcross(ctx.scenario, s, unit, placement, sweep === 'scything' ? SCYTHING_REACH : 0)
    : [];
  // Fight and Flight: the enemy units the move passes across, found before it moves.
  const crossed =
    frame.crossDamage && unit.status === 'battlefield'
      ? passedAcross(ctx.scenario, s, unit, placement)
      : [];
  // Phantasmal Ruin: the enemy faction terrain a move (not a set-up) passes across.
  const features =
    unit.status === 'battlefield' && !SET_UPS.has(frame.reason)
      ? s.unitOrder
          .map((id) => s.units[id]!)
          .filter(
            (t) =>
              t.owner !== unit.owner &&
              t.status === 'battlefield' &&
              isFactionTerrainUnit(ctx.scenario, t) &&
              abilitiesOf(ctx.scenario, t).some((a) => getAbility(a.id)?.onPassedAcross) &&
              crossesFeature(ctx.scenario, unit, placement, t),
          )
      : [];
  // Guild Bombs: the enemy units a MOVE or charge passes across this turn, found before it moves.
  if (
    (frame.reason === 'normal' ||
      frame.reason === 'run' ||
      frame.reason === 'retreat' ||
      frame.reason === 'charge') &&
    unit.status === 'battlefield' &&
    abilitiesOf(ctx.scenario, unit).some((a) => getAbility(a.id)?.tracksPassedAcross)
  ) {
    const ids = passedAcross(ctx.scenario, s, unit, placement).map((e) => e.id);
    unit.passedAcross = [...new Set([...(unit.passedAcross ?? []), ...ids])];
  }
  for (const m of placement.models) {
    const model = unit.models[m.i]!;
    model.x = m.x;
    model.y = m.y;
    model.rot = m.rot;
  }
  if (frame.reason === 'deploy') {
    unit.status = 'battlefield';
    unit.setUpThisTurn = true;
  }
  if (
    (frame.reason === 'normal' || frame.reason === 'run' || frame.reason === 'retreat') &&
    !frame.extraMove
  ) {
    // A Redeploy placement (a `normal` frame on a unit already marked as run) stays a run.
    if (!(frame.reason === 'normal' && unit.moved === 'run')) unit.moved = frame.reason;
  }
  if (frame.reason === 'charge') unit.charged = true;
  if (frame.reason === 'relocate') {
    // Chameleon Ambush: the unit leaves reserve and is on the battlefield from here.
    if (unit.status === 'reserve') {
      unit.status = 'battlefield';
      unit.inAmbush = false;
    }
    // Core 24.0: a unit set up other than in the deployment phase cannot use MOVE abilities in
    // the movement phase of the same turn (owner, 2026-11-20). A pile-in is not a MOVE ability.
    // The Sphere Celestial is an exception (I261).
    if (frame.relocate?.kind !== 'sphere') unit.setUpThisTurn = true;
    // Set up again: not a move. Merciless Ambush counts as a charge; Shadowcreep adds 1 to charges.
    if (frame.relocate?.kind === 'ambush') unit.charged = true;
    // Sally Forth: a passenger set up in combat has charged (I262).
    if (frame.relocate?.kind === 'sally' && enemiesInCombat(ctx.scenario, s, unit).length > 0) {
      unit.charged = true;
    }
    // Wrath of the Thaumaturge: set up in combat, the unit has charged.
    if (frame.relocate?.kind === 'wrath') unit.charged = true;
    // Traverse the Tides of Death: 1 mortal damage once the Wizard is set up again (I216).
    if (frame.relocate?.kind === 'traverse') {
      inflictMortalDamage(ctx, unit, 1, 'Traverse the Tides of Death');
    }
    if (frame.relocate?.kind === 'shadowcreep') {
      addEffect(s, {
        id: SHADOWCREEP_ID,
        name: 'Shadowcreep',
        sourceUnit: unit.id,
        targetUnit: unit.id,
        owner: unit.owner,
        expires: 'turn',
      });
    }
  }
  if (frame.reason === 'replacement') {
    // The replacement is a new unit on the battlefield: it has done nothing this turn.
    unit.status = 'battlefield';
    unit.setUpThisTurn = true;
    unit.moved = null;
    unit.charged = false;
    unit.shot = false;
    unit.fought = false;
    unit.chargeDeclared = false;
    // Core 24.2: nothing the destroyed unit did or had carries over to the replacement.
    delete unit.declinedTerrainFight;
    delete unit.commandUsed;
    delete unit.allOutAttack;
    delete unit.castsUsed;
    delete unit.powerLevelPenalty;
    delete unit.miscast;
    delete unit.ritualPoints;
    delete unit.abilitiesUsed;
    delete unit.magicalIntervention;
    delete unit.inAmbush;
    unit.enhancementsLost = true;
    const used = s.players[unit.owner].usedOncePerBattle;
    if (used)
      s.players[unit.owner].usedOncePerBattle = used.filter((u) => !u.startsWith(`${unit.id}:`));
    // A new unit: no effect on the unit it replaces carries over.
    if (s.effects) s.effects = s.effects.filter((e) => e.targetUnit !== unit.id);
    const damage = frame.replacement?.damage ?? 0;
    if (damage > 0) {
      // "Ward rolls cannot be made for those damage points": allocated as they are.
      const health = profileOf(ctx.scenario, unit).health;
      const source = frame.replacement?.feature
        ? 'Awaken Slumbering Spirits'
        : 'The Goddess Of Life';
      if (damage >= health) allocateDamage(ctx, unit, damage, source);
      else unit.damage = damage;
    }
    // Awaken Slumbering Spirits: the terrain feature loses its overgrown token.
    const feature = frame.replacement?.feature;
    if (feature) removeOvergrownToken(ctx.scenario, s, unit.owner, feature.id);
    ctx.events.push({
      t: 'note',
      text: `${unit.name} is set up as a replacement unit${damage > 0 ? ` with ${damage} damage points` : ''}.`,
    });
  }
  s.stack.pop();
  if (frame.reason === 'deploy' && s.deploymentFinishedFirst == null) {
    const more = s.stack.some(
      (f) => f.t === 'place' && f.reason === 'deploy' && s.units[f.unit]?.owner === unit.owner,
    );
    if (!more) s.deploymentFinishedFirst = unit.owner;
  }
  if (frame.reason === 'deploy') noteDeployed(ctx.scenario, s, unit);
  ctx.events.push({ t: 'moved', unit: unit.id, kind: frame.reason, dice: frame.dice, distance });
  if (frame.reason === 'deploy' && s.stack.length === 0) {
    startRound(ctx);
  }
  if (sweep) startSweep(ctx, unit, sweep, swept);
  for (const enemy of crossed) {
    if (enemy.status !== 'battlefield') continue;
    const roll = rollD3(ctx, unit.owner, `${frame.crossDamage} on ${enemy.name}`);
    if (roll >= 2) inflictMortalDamage(ctx, enemy, roll, frame.crossDamage!);
  }
  for (const terrain of features) {
    for (const a of abilitiesOf(ctx.scenario, terrain)) {
      if (unit.status === 'battlefield') getAbility(a.id)?.onPassedAcross?.(ctx, terrain, unit);
    }
  }
  if (frame.reason === 'retreat' && dwindling(ctx.scenario, s, unit)) {
    ctx.events.push({ t: 'note', text: `The Dwindling: ${unit.name} retreats unharmed.` });
  } else if (
    frame.reason === 'retreat' &&
    (frame.noRetreatDamage || unitGrants(ctx.scenario, s, unit).noRetreatDamage)
  ) {
    ctx.events.push({ t: 'note', text: `${unit.name} retreats unharmed.` });
  } else if (frame.reason === 'retreat') {
    const roll = ctx.rng.int(1, 3);
    ctx.events.push({
      t: 'roll',
      player: unit.owner,
      label: 'Retreat (D3 mortal damage)',
      dice: [roll],
    });
    inflictMortalDamage(ctx, unit, roll, 'Retreat');
  }

  // "After a Move ability": normal moves, runs, retreats, charges and Power Through moves.
  // A pile-in has no Move keyword (owner's ruling, 2026-11-11), nor do set-ups.
  if (
    frame.reason !== 'summon' &&
    frame.reason !== 'deploy' &&
    frame.reason !== 'setUp' &&
    frame.reason !== 'replacement' &&
    frame.reason !== 'relocate' &&
    frame.reason !== 'pileIn' &&
    unit.status === 'battlefield' &&
    !doomedByQueuedDamage(ctx, unit)
  ) {
    fireTriggers(ctx, 'afterMove', {
      unit,
      moveKind:
        frame.reason === 'normal' || frame.reason === 'run' || frame.reason === 'retreat'
          ? frame.reason
          : undefined,
    });
  }
}

/**
 * Scything Blade, End Given Form and Pulled to the Grave, after the move: mortal damage to the
 * enemy units it passed across, up to the ability's limit (3, or 1 for Pulled to the Grave).
 * When more were passed across than it may pick, the owner picks (`chooseSweep`, I115); with
 * no choice to make, every one is hit. The NPC and `defaultAction` take the units with the most
 * models.
 */
function startSweep(
  ctx: Ctx,
  unit: UnitState,
  kind: SweepKind,
  passed: readonly UnitState[],
): void {
  const max = kind === 'pulled' ? 1 : 3;
  if (passed.length > max) {
    ctx.s.stack.push({
      t: 'sweep',
      player: unit.owner,
      unit: unit.id,
      kind,
      units: passed.map((u) => u.id),
      max,
    });
  } else {
    const ids = autoSweepPicks(
      ctx.s,
      passed.map((u) => u.id),
      max,
    );
    resolveSweep(
      ctx,
      unit,
      kind,
      ids.map((id) => ctx.s.units[id]!),
    );
  }
}

/** Answers the sweep pick: `value` is 1 to `max` unit ids joined by commas. */
export function chooseSweep(ctx: Ctx, value: string): void {
  const { s } = ctx;
  const frame = s.stack[s.stack.length - 1];
  if (frame?.t !== 'sweep') illegal('There is no manifestation move to pick targets for.');
  const picks = [
    ...new Set(
      value
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
  if (picks.length < 1 || picks.length > frame.max) {
    illegal(`Pick ${frame.max === 1 ? 'one unit' : `1 to ${frame.max} units`}.`);
  }
  if (picks.some((id) => !frame.units.includes(id))) {
    illegal('Pick a unit the manifestation passed across.');
  }
  s.stack.pop();
  // Resolved most models first, whatever the order they were picked in.
  const ordered = autoSweepPicks(s, picks, picks.length);
  resolveSweep(
    ctx,
    s.units[frame.unit]!,
    frame.kind,
    ordered.map((id) => s.units[id]!),
  );
}

function resolveSweep(
  ctx: Ctx,
  unit: UnitState,
  kind: SweepKind,
  targets: readonly UnitState[],
): void {
  const source =
    kind === 'scything'
      ? 'Scything Blade'
      : kind === 'endGivenForm'
        ? 'End Given Form'
        : 'Pulled to the Grave';
  for (const target of targets) {
    if (target.status !== 'battlefield') continue;
    if (kind === 'pulled') {
      const dice = d6s(ctx, aliveIndices(target).length);
      ctx.events.push({ t: 'roll', player: unit.owner, label: source, dice });
      const hits = dice.filter((d) => d >= 5).length;
      if (hits > 0) inflictMortalDamage(ctx, target, hits, source);
    } else {
      const roll = kind === 'scything' ? d6(ctx) : rollD3(ctx, unit.owner);
      ctx.events.push({ t: 'roll', player: unit.owner, label: source, dice: [roll] });
      if (roll >= 2) inflictMortalDamage(ctx, target, roll, source);
    }
  }
}

/**
 * Hidden Hunters, used in place of deploying the unit: it is set up in reserve in ambush and has
 * now been deployed (the deployment goes on as if it had been placed).
 */
export function hiddenHunters(ctx: Ctx, unitId: UnitId): void {
  const { s } = ctx;
  const frame = s.stack[s.stack.length - 1];
  const unit = s.units[unitId];
  if (
    !unit ||
    frame?.t !== 'place' ||
    frame.unit !== unitId ||
    !canHiddenHunters(ctx.scenario, s, unit)
  ) {
    illegal('That unit cannot use Hidden Hunters now.');
  }
  s.stack.pop();
  unit.inAmbush = true;
  const abilityId = reserveDeployAbility(ctx.scenario, unit, s);
  const def = reserveDeployDef(abilityId);
  const partners = def?.partners?.(ctx.scenario, s, unit) ?? [];
  for (const p of partners) {
    p.inAmbush = true;
    s.stack = s.stack.filter((f) => !(f.t === 'place' && f.reason === 'deploy' && f.unit === p.id));
  }
  def?.after?.(ctx, unit, partners);
  if (s.deploymentFinishedFirst == null) {
    const more = s.stack.some(
      (f) => f.t === 'place' && f.reason === 'deploy' && s.units[f.unit]?.owner === unit.owner,
    );
    if (!more) s.deploymentFinishedFirst = unit.owner;
  }
  noteDeployed(ctx.scenario, s, unit);
  ctx.events.push({
    t: 'note',
    text: def
      ? def.note.replace('{unit}', [unit, ...partners].map((u) => u.name).join(' and '))
      : abilityId === HIDDEN_AGENT_ID
        ? `${unit.name} is set up in reserve in hiding (Hidden Agent).`
        : `${unit.name} is set up in reserve in ambush (Hidden Hunters).`,
  });
  if (s.stack.length === 0) startRound(ctx);
}

export function skipPlace(ctx: Ctx): void {
  const frame = ctx.s.stack.pop();
  if (frame?.t === 'place' && frame.reason === 'charge') {
    ctx.events.push({ t: 'note', text: `${ctx.s.units[frame.unit]!.name}'s charge fails.` });
  }
}

export function declareCharge(ctx: Ctx, unitId: UnitId): void {
  const { s } = ctx;
  if (!unitOptions(ctx.scenario, s, unitId).some((o) => o.t === 'charge'))
    illegal('That unit cannot charge now.');
  const unit = s.units[unitId]!;
  unit.chargeDeclared = true;
  offerChargeReactions(ctx, unit);
}

/**
 * The reactions to the charge `unit` has just declared, a Counter-charge too, then its roll. The
 * charging army's own come first (Destined for Battle, and `core`); the opponent's are offered once
 * they are answered (`answerReaction`).
 */
export function offerChargeReactions(
  ctx: Ctx,
  unit: UnitState,
  core: readonly ReactionOption[] = [],
): void {
  const { s } = ctx;
  const own = [...core, ...packOwnChargeOptions(ctx.scenario, s, unit)];
  if (own.length > 0) {
    s.stack.push({ t: 'chargeRoll', unit: unit.id });
    s.stack.push({
      t: 'reaction',
      player: unit.owner,
      options: own,
      trigger: `ownCharge:${unit.id}`,
    });
    return;
  }
  offerEnemyChargeReactions(ctx, unit);
}

/**
 * The opponent's reactions to `unit`'s declared charge before it is rolled (Bristling Attitude),
 * else the charge roll. A `chargeRoll` frame for the unit may already wait on the stack.
 */
export function offerEnemyChargeReactions(ctx: Ctx, unit: UnitState): void {
  const { s } = ctx;
  const waiting = s.stack[s.stack.length - 1];
  if (waiting?.t === 'chargeRoll' && waiting.unit === unit.id) s.stack.pop();
  const options = packEnemyChargeOptions(ctx.scenario, s, unit);
  if (options.length > 0) {
    s.stack.push({ t: 'chargeRoll', unit: unit.id });
    s.stack.push({
      t: 'reaction',
      player: opponent(unit.owner),
      options,
      trigger: `charge:${unit.id}`,
    });
    return;
  }
  rollAndPushCharge(ctx, unit);
}

/** Pays for All-out Attack, then offers All-out Defence or resolves the attacks. */
export function startAttacks(
  ctx: Ctx,
  unit: UnitState,
  mode: AttackMode,
  allocations: Allocation[],
  allOutAttack: boolean,
  isCoveringFire = false,
): void {
  const { s } = ctx;
  if (allOutAttack) {
    // Mantle of Entrails: All-out Attack with no effect gives no bonus.
    if (useCommandOn(ctx, 'allOutAttack', unit)) unit.allOutAttack = true;
    else allOutAttack = false;
  }
  const frame: Extract<Frame, { t: 'resolve' }> = {
    t: 'resolve',
    unit: unit.id,
    mode,
    allocations,
    allOutAttack,
    defended: [],
    ...(isCoveringFire ? { coveringFire: true } : {}),
  };
  const defender = opponent(unit.owner);
  const options: ReactionOption[] = [];
  for (const id of new Set(allocations.map((a) => a.target))) {
    const target = s.units[id]!;
    if (isFactionTerrainUnit(ctx.scenario, target)) continue; // terrain never acts (owner ruling)
    if (!commandBlocker(ctx.scenario, s, defender, 'allOutDefence', target)) {
      options.push({ command: 'allOutDefence', unit: id, cost: 1 });
    }
  }
  // The defender's pack reactions to the declared attacks (Throngs of the Faithful).
  options.push(...packEnemyAttackOptions(ctx.scenario, s, unit, mode, allocations));
  if (options.length > 0) {
    s.stack.push(frame);
    s.stack.push({ t: 'reaction', player: defender, options, trigger: `${mode}:${unit.id}` });
  } else {
    beginAttacks(ctx, frame);
  }
}

/** The defender has answered: the attacker's army may react to its own attacks, then they are rolled. */
export function beginAttacks(ctx: Ctx, frame: Extract<Frame, { t: 'resolve' }>): void {
  const { s } = ctx;
  const unit = s.units[frame.unit]!;
  const options = packOwnAttackOptions(ctx.scenario, s, unit, frame.mode, frame.allocations);
  if (options.length === 0) {
    resolveAttacks(ctx, frame);
    return;
  }
  s.stack.push(frame);
  s.stack.push({ t: 'reaction', player: unit.owner, options, trigger: `ownAttack:${unit.id}` });
}
