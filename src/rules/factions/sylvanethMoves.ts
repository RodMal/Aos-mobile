/**
 * The Sylvaneth abilities that move a unit, set it up again or bring one back (SY3), outside the
 * built-in list. Hand-written from data/factions/sylvaneth.json and keyed by BSData id; readings
 * from I810 in docs/RULES-DECISIONS.md. The limits on where a unit goes are the engine's: the
 * `fade` and `eldritch` relocations, `endInOvergrowth` and a replacement's `feature`.
 */
import { registerAbility, unitGrants } from '../../engine/abilities/effects.js';
import { weaponTargets } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6, d6s } from '../../engine/ctx.js';
import { pushPackChoice } from '../../engine/extensions.js';
import {
  featureDistance,
  overgrownTokenIds,
  terrainFeatures,
  type OvergrowthFeature,
} from '../../engine/overgrowth.js';
import {
  DIST_EPS,
  hasKeyword,
  inCombat,
  profileOf,
  unitFootprints,
  unitsOf,
  unitWhollyWithin,
  combatTargets,
} from '../../engine/query.js';
import { relocateGap } from '../../engine/relocate.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type {
  Frame,
  GameState,
  PackChoiceFrame,
  PlayerId,
  PlayerState,
  Relocation,
  Scenario,
  UnitId,
  UnitState,
} from '../../engine/types.js';
import { moveOf } from './seraphon.js';
import {
  addPowers,
  carries,
  isArmyUnit,
  layEffect,
  markTurn,
  markUnit,
  note,
  SYLVANETH_PACK_ID,
  usedByUnit,
  usedThisTurn,
} from './sylvanethActivated.js';

export const ZEPHYRSPITES_ID = '6a6c-3a09-92e2-5df3';
export const FIGHT_AND_FLY_ID = '465e-7bf0-f33a-e29';
export const GOSSAMID_COMMANDER_ID = '6dfc-e0b8-16a-f3bb';
export const STRIKE_AND_FADE_ID = 'c97f-e7c2-ff91-af51';
export const VITAL_RANGERS_ID = '6d8e-c7a1-5544-d5f4';
export const AWAKEN_SPIRITS_ID = '3cca-f963-57d-c0a8';
export const ELDRITCH_HUNTERS_ID = 'c76b-8e54-c8b2-6081';

/** Marks a unit that shot and may still use Zephyrspites. */
const ZEPHYR_READY = `${ZEPHYRSPITES_ID}:ready`;
const GOSSAMID_ARCHERS = '7395-623b-7652-b8c6';
const TREELORD = 'a896-d266-a881-f920';
/** Awaken Slumbering Spirits: the damage points on a Treelord that comes back. */
const TREELORD_DAMAGE = 10;
const AWAKEN_REACH = 12;
const AWAKEN_RANGE = 6;
const AWAKEN_GAP = 9;

type PlaceFrame = Extract<Frame, { t: 'place' }>;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Whether a frame still on the stack is about `id` (its attacks, damage or place). */
const mentions = (value: unknown, id: UnitId): boolean => {
  if (value === id) return true;
  if (Array.isArray(value)) return value.some((v) => mentions(v, id));
  return (
    typeof value === 'object' && value !== null && Object.values(value).some((v) => mentions(v, id))
  );
};

const settled = (state: GameState, unit: UnitState): boolean =>
  !state.stack.some((f) => mentions(f, unit.id));

/** A move outside the movement phase that is not the unit's Normal Move. */
function pushMove(
  ctx: Ctx,
  unit: UnitState,
  allowance: number,
  dice: number[],
  limits: Pick<PlaceFrame, 'leaveCombat' | 'neverInCombat' | 'endInOvergrowth'>,
): void {
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'normal',
    allowance,
    dice,
    extraMove: true,
    ...limits,
  });
}

function pushSetUpAgain(
  ctx: Ctx,
  unit: UnitState,
  kind: Relocation['kind'],
  undo: PlayerState,
): void {
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: relocateGap(kind),
    relocate: { kind, undo },
  });
}

const mayMove = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  unit.status === 'battlefield' && !unitGrants(scenario, state, unit).cannotMove;

const maySetUpAgain = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere;

const ownWith = (scenario: Scenario, state: GameState, player: PlayerId, id: string): UnitState[] =>
  unitsOf(state, player).filter((u) => u.status === 'battlefield' && carries(scenario, u, id));

// ─── Zephyrspites and Fight And Fly: reactions to the unit's own Shoot or Fight ────

/** After each action: units with Zephyrspites whose shooting attacks were made. */
export function recordShots(ctx: Ctx, player: PlayerId): void {
  for (const e of ctx.events) {
    if (e.t !== 'attacks' || e.mode !== 'shoot') continue;
    const unit = ctx.s.units[e.attacker];
    if (unit?.owner !== player || !carries(ctx.scenario, unit, ZEPHYRSPITES_ID)) continue;
    markUnit(unit, ZEPHYR_READY);
  }
}

/** Once the Shoot or Fight is resolved: the unit's move, which its player may pass. */
export function moveAfterAttacks(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const unit of ownWith(scenario, s, player, ZEPHYRSPITES_ID)) {
    if (!usedByUnit(unit, ZEPHYR_READY) || !settled(s, unit)) continue;
    unit.abilitiesUsed = unit.abilitiesUsed!.filter((x) => x !== ZEPHYR_READY);
    if (!mayMove(scenario, s, unit)) continue;
    const roll = d6(ctx);
    ctx.events.push({ t: 'roll', player, label: 'Zephyrspites (D6")', dice: [roll] });
    note(ctx, `Zephyrspites: ${unit.name} can move up to ${roll}", not into combat.`);
    pushMove(
      ctx,
      unit,
      roll,
      [roll],
      inCombat(scenario, s, unit) ? { leaveCombat: true } : { neverInCombat: true },
    );
    return;
  }
  if (s.phase !== 'combat') return;
  for (const unit of ownWith(scenario, s, player, FIGHT_AND_FLY_ID)) {
    if (!unit.fought || !unit.charged || usedByUnit(unit, FIGHT_AND_FLY_ID)) continue;
    if (!settled(s, unit)) continue;
    markUnit(unit, FIGHT_AND_FLY_ID);
    if (!mayMove(scenario, s, unit)) continue;
    const dice = d6s(ctx, 2);
    const inches = dice[0]! + dice[1]!;
    ctx.events.push({ t: 'roll', player, label: 'Fight And Fly (2D6")', dice });
    note(ctx, `Fight And Fly: ${unit.name} can move up to ${inches}" and cannot end in combat.`);
    pushMove(ctx, unit, inches, dice, { leaveCombat: true });
    return;
  }
}

// ─── Gossamid Commander (Arch-Revenant) ───────────────────────────────────────────

/** The enemy units in combat with `unit` that the archers could shoot now. */
export function commandedTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  archers: UnitState,
): UnitState[] {
  // "As if it were your shooting phase": having shot in the shooting phase does not matter.
  const fresh = { ...archers, shot: false };
  const at: GameState = { ...state, units: { ...state.units, [archers.id]: fresh } };
  const reach = new Set(
    weaponTargets(scenario, at, fresh, 'shoot').flatMap((w) => w.targets.map((t) => t.unit)),
  );
  return combatTargets(scenario, state, unit).filter((e) => reach.has(e.id));
}

function commandShot(ctx: Ctx, unit: UnitState, archers: UnitState, target: UnitState): void {
  layEffect(ctx, GOSSAMID_COMMANDER_ID, 'Gossamid Commander', unit, archers, 'phase', {
    target: target.id,
  });
  archers.shot = false;
  note(ctx, `Gossamid Commander: ${archers.name} shoot at ${target.name}.`);
  ctx.s.stack.push({ t: 'targets', unit: archers.id, mode: 'shoot' });
}

registerAbility({
  id: GOSSAMID_COMMANDER_ID,
  name: 'Gossamid Commander',
  kind: 'activated',
  bsdata: true,
  effectForcedShootTarget: (eff, attacker) =>
    attacker.id === eff.targetUnit && typeof eff.data?.target === 'string'
      ? eff.data.target
      : undefined,
});

// ─── Awaken Slumbering Spirits (Treelord Ancient) ─────────────────────────────────

/** Terrain features within `range` of `unit`, nearest first. A feature is always visible. */
export function featuresNear(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
): { feature: OvergrowthFeature; distance: number }[] {
  const fps = unitFootprints(scenario, unit);
  return terrainFeatures(scenario, state)
    .map((feature) => ({ feature, distance: featureDistance(scenario, feature, fps) }))
    .filter((f) => f.distance <= range + DIST_EPS)
    .sort((a, b) => a.distance - b.distance);
}

/** Asks for one of `features`; the answer comes back to the ability's `onChoice` branch. */
export function askFeature(
  ctx: Ctx,
  key: string,
  title: string,
  prompt: string,
  unit: UnitState,
  features: { feature: OvergrowthFeature; distance: number }[],
): void {
  pushPackChoice(ctx, {
    packId: SYLVANETH_PACK_ID,
    key,
    player: unit.owner,
    title,
    prompt,
    options: features.map(({ feature, distance }) => ({
      id: feature.id,
      label: feature.name,
      detail: `${Math.round(distance * 10) / 10}" from ${unit.name}`,
    })),
    min: 0,
    max: 1,
    defaults: [features[0]!.feature.id],
    data: { unit: unit.id },
  });
}

const awakenFeatures = (scenario: Scenario, state: GameState, unit: UnitState) => {
  const tokens = overgrownTokenIds(scenario, state, unit.owner);
  return featuresNear(scenario, state, unit, AWAKEN_REACH).filter((f) =>
    tokens.includes(f.feature.id),
  );
};

/** Destroyed friendly non-Unique Kurnothi and Treelord units that were not replaced before. */
export const slumberingUnits = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] =>
  state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (u) =>
        u.owner === player &&
        u.status === 'destroyed' &&
        !u.replaced &&
        isArmyUnit(scenario, u) &&
        (profileOf(scenario, u).warscrollId === TREELORD ||
          (hasKeyword(scenario, u, 'KURNOTHI') && !hasKeyword(scenario, u, 'UNIQUE'))),
    );

function askSlumbering(ctx: Ctx, unit: UnitState, featureId: string): void {
  const { scenario, s } = ctx;
  const units = slumberingUnits(scenario, s, unit.owner);
  if (units.length === 0) return;
  const best = [...units].sort(
    (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
  )[0]!;
  pushPackChoice(ctx, {
    packId: SYLVANETH_PACK_ID,
    key: `${AWAKEN_SPIRITS_ID}:unit`,
    player: unit.owner,
    title: 'Awaken Slumbering Spirits',
    prompt: 'Pick a destroyed unit: 1 of its models comes back as a replacement unit.',
    options: units.map((u) => ({
      id: u.id,
      label: u.name,
      ...(profileOf(scenario, u).warscrollId === TREELORD
        ? { detail: `Comes back with ${TREELORD_DAMAGE} damage points` }
        : {}),
    })),
    min: 0,
    max: 1,
    defaults: [best.id],
    data: { unit: unit.id, feature: featureId },
  });
}

/** Sets up 1 model of `target` near the feature; passing the set-up takes everything back. */
function awaken(ctx: Ctx, unit: UnitState, target: UnitState, featureId: string): void {
  const { scenario, s } = ctx;
  const undo = { unit: copy(target), player: copy(s.players[target.owner]) };
  markTurn(s, unit.owner, AWAKEN_SPIRITS_ID);
  target.models.forEach((m, i) => {
    m.alive = i === 0;
  });
  target.damage = 0;
  target.maxModels = 1;
  // Core 24.2: a replacement unit cannot be replaced again.
  target.replaced = true;
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    minEnemyGap: AWAKEN_GAP,
    replacement: {
      undo,
      feature: { id: featureId, range: AWAKEN_RANGE },
      ...(profileOf(scenario, target).warscrollId === TREELORD ? { damage: TREELORD_DAMAGE } : {}),
    },
  });
}

addPowers([
  {
    id: GOSSAMID_COMMANDER_ID,
    name: 'Gossamid Commander',
    window: 'combat',
    once: 'turn',
    targets: (scenario, state, unit) =>
      unit.charged
        ? unitsOf(state, unit.owner).filter(
            (u) =>
              u.status === 'battlefield' &&
              profileOf(scenario, u).warscrollId === GOSSAMID_ARCHERS &&
              !inCombat(scenario, state, u) &&
              unitWhollyWithin(scenario, unit, u, 18) &&
              isUnitVisible(scenario, state, unit, u) &&
              commandedTargets(scenario, state, unit, u).length > 0,
          )
        : [],
    use: (ctx, unit, archers) => {
      const enemies = commandedTargets(ctx.scenario, ctx.s, unit, archers);
      if (enemies.length === 1) return commandShot(ctx, unit, archers, enemies[0]!);
      pushPackChoice(ctx, {
        packId: SYLVANETH_PACK_ID,
        key: GOSSAMID_COMMANDER_ID,
        player: unit.owner,
        title: 'Gossamid Commander',
        prompt: `Pick the enemy unit in combat with ${unit.name} that ${archers.name} shoot at.`,
        options: enemies.map((e) => ({ id: e.id, label: e.name })),
        units: true,
        min: 1,
        max: 1,
        data: { unit: unit.id, archers: archers.id },
      });
    },
  },
  {
    id: AWAKEN_SPIRITS_ID,
    name: 'Awaken Slumbering Spirits',
    window: 'yourMovement',
    once: 'turn',
    noTarget: true,
    asksFirst: true,
    targets: (scenario, state, unit) =>
      slumberingUnits(scenario, state, unit.owner).length > 0 &&
      awakenFeatures(scenario, state, unit).length > 0
        ? [unit]
        : [],
    use: (ctx, unit) => {
      const features = awakenFeatures(ctx.scenario, ctx.s, unit);
      askFeature(
        ctx,
        AWAKEN_SPIRITS_ID,
        'Awaken Slumbering Spirits',
        'Pick a terrain feature with your overgrown token. It loses the token.',
        unit,
        features,
      );
    },
  },
  {
    id: ELDRITCH_HUNTERS_ID,
    name: 'Eldritch Hunters',
    window: 'yourMovement',
    once: 'turn',
    noTarget: true,
    asksFirst: true,
    // The turn it was summoned does not stop it (owner, 2026-12-22, I816); a move does.
    targets: (scenario, state, unit) =>
      unit.moved === null &&
      !inCombat(scenario, state, unit) &&
      maySetUpAgain(scenario, state, unit)
        ? [unit]
        : [],
    // Used once a turn, and it cannot move after it (R20); passing costs nothing.
    use: (ctx, unit) => {
      const undo = copy(ctx.s.players[unit.owner]);
      markTurn(ctx.s, unit.owner, ELDRITCH_HUNTERS_ID);
      pushSetUpAgain(ctx, unit, 'eldritch', undo);
    },
  },
]);

// ─── Strike And Fade and Vital Rangers: the end of a turn ─────────────────────────

const fading = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  overgrownTokenIds(scenario, state, player).length === 0
    ? []
    : ownWith(scenario, state, player, STRIKE_AND_FADE_ID).filter(
        (u) => u.charged && maySetUpAgain(scenario, state, u),
      );

const ranging = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  state.active !== player || overgrownTokenIds(scenario, state, player).length === 0
    ? []
    : ownWith(scenario, state, player, VITAL_RANGERS_ID).filter(
        (u) => !inCombat(scenario, state, u) && mayMove(scenario, state, u),
      );

/** The end of a turn: which unit uses Vital Rangers, then which uses Strike And Fade. */
export function movesTurnEnd(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const ask = (key: string, title: string, prompt: string, units: UnitState[]): void => {
    if (units.length === 0 || usedThisTurn(s, player, key)) return;
    pushPackChoice(ctx, {
      packId: SYLVANETH_PACK_ID,
      key,
      player,
      title,
      prompt,
      options: units.map((u) => ({ id: u.id, label: u.name })),
      units: true,
      min: 0,
      max: 1,
      defaults: [],
    });
  };
  ask(
    VITAL_RANGERS_ID,
    'Vital Rangers',
    'Pick a unit to move up to its Move. It must end within the creeping overgrowth and not in combat.',
    ranging(scenario, s, player),
  );
  ask(
    STRIKE_AND_FADE_ID,
    'Strike And Fade',
    'Pick a unit that charged: it is set up again wholly within the creeping overgrowth, more than 9" from all enemy units.',
    fading(scenario, s, player),
  );
}

/** Answers this file's questions; true when `frame` was one of them. */
export function movesOnChoice(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): boolean {
  const { scenario, s } = ctx;
  const picked = ids[0];
  const unit = s.units[String(frame.data?.unit ?? '')];
  switch (frame.key) {
    case VITAL_RANGERS_ID: {
      const mover = ranging(scenario, s, frame.player).find((u) => u.id === picked);
      if (!mover) return true;
      markTurn(s, frame.player, VITAL_RANGERS_ID);
      pushMove(ctx, mover, moveOf(scenario, s, mover), [], { endInOvergrowth: true });
      return true;
    }
    case STRIKE_AND_FADE_ID: {
      const rider = fading(scenario, s, frame.player).find((u) => u.id === picked);
      if (!rider) return true;
      const undo = copy(s.players[frame.player]);
      markTurn(s, frame.player, STRIKE_AND_FADE_ID);
      pushSetUpAgain(ctx, rider, 'fade', undo);
      return true;
    }
    case GOSSAMID_COMMANDER_ID: {
      const archers = s.units[String(frame.data?.archers ?? '')];
      const target = picked ? s.units[picked] : undefined;
      if (unit && archers && target) commandShot(ctx, unit, archers, target);
      return true;
    }
    case AWAKEN_SPIRITS_ID:
      if (unit && picked) askSlumbering(ctx, unit, picked);
      return true;
    case `${AWAKEN_SPIRITS_ID}:unit`: {
      const target = picked ? s.units[picked] : undefined;
      if (unit && target) awaken(ctx, unit, target, String(frame.data?.feature));
      return true;
    }
    default:
      return false;
  }
}

for (const [id, name] of [
  [ZEPHYRSPITES_ID, 'Zephyrspites'],
  [FIGHT_AND_FLY_ID, 'Fight And Fly'],
  [STRIKE_AND_FADE_ID, 'Strike And Fade'],
  [VITAL_RANGERS_ID, 'Vital Rangers'],
  [AWAKEN_SPIRITS_ID, 'Awaken Slumbering Spirits'],
  [ELDRITCH_HUNTERS_ID, 'Eldritch Hunters'],
] as const) {
  registerAbility({ id, name, kind: 'activated', bsdata: true });
}
