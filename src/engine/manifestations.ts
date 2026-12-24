/**
 * Manifestation abilities that need the engine (M4l): Mechanisms of Time (Chronomantic Cogs) and
 * the charge re-roll it gives, Bound for the Great Oubliette (Soulsnare Shackles) and Morbid
 * Detonation (Malevolent Maelstrom). Modifiers (Pull of the Nadir, Dancing Blades, Decrease Time
 * Flow) live in `abilities/manifestations.ts`. Printed text is in data/factions/universal.json;
 * readings in docs/RULES-DECISIONS.md S13 and I116 to I118.
 */
import {
  ARCANE_PASSAGE_ID,
  PASSAGE_RANGE,
  DEATHLY_PASSAGE_ID,
  DEATHLY_PASSAGE_RANGE,
  HARBINGER_ID,
  TRANSLOCATION_ID,
  TRAVERSE_ID,
  TRAVERSE_RANGE,
  BOUNTEOUS_HEALING_ID,
  BOUNTEOUS_RANGE,
  BURNING_UP_ID,
  DEVOURER_OF_MAGICS_ID,
  RAVENING_HUNGER_ID,
  RAVENING_RANGE,
  RESTORED_VIGOUR_ID,
  BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
  DETONATION_RANGE,
  hasManifestationAbility,
  MAELSTROM_POINTS_MAX,
  MECHANISMS_AREA,
  MECHANISMS_OF_TIME_ID,
  MECHANISMS_WIZARD_RANGE,
  MORBID_DETONATION_ID,
  OUBLIETTE_RANGE,
  TIME_FLOW_CHOICES,
  type TimeFlow,
} from './abilities/manifestations.js';
import { addEffect } from './abilities/effects.js';
import { d6, illegal, rollD3, type Ctx } from './ctx.js';
import { allocateDamage, destroyUnit, healUnit, inflictMortalDamage } from './damage.js';
import {
  aliveIndices,
  footprintWhollyWithin,
  hasKeyword,
  modelFootprint,
  opponent,
  footprintsWithin,
  profileOf,
  unitFootprints,
  unitWhollyWithin,
  unitsOf,
  unitsWithin,
} from './query.js';
import { rollAndPushCharge } from './commands.js';
import { relocateGap } from './relocate.js';
import { rollAndPushAmbush, settingUpAmbush } from './relocating.js';
import type { Action, GameState, Scenario, UnitId, UnitOption, UnitState } from './types.js';

/** The ability actions of these manifestations that are one `ability` action by the unit itself. */
export const MANIFESTATION_ACTIVATED_IDS: readonly string[] = [
  MECHANISMS_OF_TIME_ID,
  BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
];

/** The `ability` action of a charging unit that re-rolls its charge roll (Increase Time Flow). */
export const TIME_FLOW_REROLL_ID = 'time-flow-reroll';

type AbilityAction = Extract<Action, { t: 'ability' }>;

const usableManifestation = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  unit.status === 'battlefield' && hasManifestationAbility(scenario, unit, id);

/** Your own hero phase, nothing else going on: when a unit's own ability can be used. */
const inOwnHeroPhase = (state: GameState, unit: UnitState): boolean =>
  state.phase === 'hero' && state.active === unit.owner && state.stack.length === 0;

// ─── Mechanisms of Time ─────────────────────────────────────────────────────────

/** Friendly Wizards within 3" of the Cogs. */
export function wizardsNearCogs(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  return unitsOf(state, unit.owner).filter(
    (w) =>
      w.id !== unit.id &&
      hasKeyword(scenario, w, 'WIZARD') &&
      unitsWithin(scenario, unit, w, MECHANISMS_WIZARD_RANGE),
  );
}

/**
 * Mechanisms of Time, once per turn in your hero phase when a friendly Wizard is within 3": one
 * option for each of the two effects, so the player picks one (I116).
 */
export function mechanismsOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  if (!usableManifestation(scenario, unit, MECHANISMS_OF_TIME_ID)) return [];
  if (!inOwnHeroPhase(state, unit)) return [];
  if ((unit.abilitiesUsed ?? []).includes(MECHANISMS_OF_TIME_ID)) return [];
  if (wizardsNearCogs(scenario, state, unit).length === 0) return [];
  return (Object.keys(TIME_FLOW_CHOICES) as TimeFlow[]).map((choice) => ({
    t: 'ability',
    abilityId: MECHANISMS_OF_TIME_ID,
    name: TIME_FLOW_CHOICES[choice],
    kind: 'activated',
    choice,
    targets: [],
  }));
}

export function useMechanisms(ctx: Ctx, action: AbilityAction): void {
  const { s, scenario } = ctx;
  const unit = s.units[action.unit];
  if (!unit) illegal('Unknown unit.');
  const option = mechanismsOptions(scenario, s, unit).find(
    (o) => o.t === 'ability' && o.choice === action.choice,
  );
  if (!option || option.t !== 'ability') {
    illegal('Mechanisms of Time: pick Increase Time Flow or Decrease Time Flow, once per turn.');
  }
  const mode = option.choice as TimeFlow;
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), MECHANISMS_OF_TIME_ID];
  addEffect(s, {
    id: MECHANISMS_OF_TIME_ID,
    name: TIME_FLOW_CHOICES[mode],
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'startOfNextTurn',
    data: { mode },
  });
  ctx.events.push({
    t: 'note',
    text:
      mode === 'increase'
        ? `${unit.name}: Increase Time Flow. Charge rolls of friendly units wholly within ${MECHANISMS_AREA}" can be re-rolled until your next turn.`
        : `${unit.name}: Decrease Time Flow. -1 to hit rolls against friendly Wizards wholly within ${MECHANISMS_AREA}" until your next turn.`,
  });
}

/**
 * Increase Time Flow: the Cogs of this unit's owner that give the re-roll to `unit`: a charge
 * roll is re-rolled once only, by a unit wholly within 12" of the Cogs.
 */
export function timeFlowReroll(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (unit.status !== 'battlefield' || unit.isManifestation) return false;
  if (!unit.chargeDeclared || unit.charged || unit.chargeRerolled) return false;
  return (state.effects ?? []).some((e) => {
    if (e.id !== MECHANISMS_OF_TIME_ID || e.data?.mode !== 'increase') return false;
    if (e.owner !== unit.owner) return false;
    const cogs = state.units[e.sourceUnit];
    return (
      !!cogs &&
      cogs.status === 'battlefield' &&
      unitWhollyWithin(scenario, cogs, unit, MECHANISMS_AREA)
    );
  });
}

/** The unit option that re-rolls the charge roll, when it can. */
export function timeFlowRerollOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  return timeFlowReroll(scenario, state, unit)
    ? [
        {
          t: 'ability',
          abilityId: TIME_FLOW_REROLL_ID,
          name: unit.ambushRolled
            ? 'Re-roll Merciless Ambush (Increase Time Flow)'
            : 'Re-roll the charge (Increase Time Flow)',
          kind: 'activated',
          targets: [],
        },
      ]
    : [];
}

/**
 * Re-rolls the charge roll of `unitId` (the place frame of a successful roll is taken back first,
 * as Forward to Victory does). The roll of a Merciless Ambush is re-rolled as one: the unit may be
 * set up again with the new X, also after the player cancelled the first set-up.
 */
export function rerollCharge(ctx: Ctx, unitId: UnitId): void {
  const { s, scenario } = ctx;
  const unit = s.units[unitId];
  if (!unit || !timeFlowReroll(scenario, s, unit)) {
    illegal('That unit cannot re-roll its charge roll now.');
  }
  unit.chargeRerolled = true;
  const top = s.stack[s.stack.length - 1];
  if (
    (top?.t === 'place' && top.unit === unitId && top.reason === 'charge') ||
    settingUpAmbush(s, unitId)
  ) {
    s.stack.pop();
  }
  ctx.events.push({
    t: 'note',
    text: `${unit.name} re-rolls its charge roll (Increase Time Flow).`,
  });
  if (unit.ambushRolled) rollAndPushAmbush(ctx, unit);
  else rollAndPushCharge(ctx, unit);
}

// ─── Bound for the Great Oubliette ──────────────────────────────────────────────

/** Used once per phase: the hero phases of two turns never share the per-turn record. */
const oublietteUsed = (unit: UnitState): boolean =>
  (unit.abilitiesUsed ?? []).includes(BOUND_FOR_THE_GREAT_OUBLIETTE_ID);

/** Enemy units within 3" of each living part of the manifestation, not yet picked this turn. */
export function oubliettePartTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitId[][] {
  const taken = unit.oublietteTargets ?? [];
  const enemies = state.unitOrder
    .map((id) => state.units[id]!)
    .filter(
      (e) =>
        e.owner !== unit.owner &&
        e.status === 'battlefield' &&
        !taken.includes(e.id) &&
        !profileOf(scenario, e).isFactionTerrain &&
        aliveIndices(e).length > 0,
    );
  const fps = new Map(enemies.map((e) => [e.id, unitFootprints(scenario, e)]));
  return aliveIndices(unit).map((i) => {
    const part = modelFootprint(scenario, unit, i);
    return enemies
      .filter((e) => footprintsWithin([part], fps.get(e.id)!, OUBLIETTE_RANGE))
      .map((e) => e.id);
  });
}

/** Every unit that some part could pick. */
export function oublietteTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitId[] {
  const seen = new Set<UnitId>();
  for (const part of oubliettePartTargets(scenario, state, unit))
    for (const id of part) seen.add(id);
  return [...seen];
}

/**
 * True when each of `ids` can be given its own part: "for each part, pick an enemy unit within 3"
 * of that part", and the same unit only once.
 */
export function oublietteAssignable(parts: readonly UnitId[][], ids: readonly UnitId[]): boolean {
  if (new Set(ids).size !== ids.length || ids.length > parts.length) return false;
  const used = new Set<number>();
  const assign = (k: number): boolean => {
    if (k === ids.length) return true;
    for (let p = 0; p < parts.length; p++) {
      if (used.has(p) || !parts[p]!.includes(ids[k]!)) continue;
      used.add(p);
      if (assign(k + 1)) return true;
      used.delete(p);
    }
    return false;
  };
  return assign(0);
}

/** The most targets: one for each living part (at least one when it has targets at all). */
export function oublietteMax(scenario: Scenario, state: GameState, unit: UnitState): number {
  const parts = oubliettePartTargets(scenario, state, unit);
  const ids = oublietteTargets(scenario, state, unit);
  for (let n = Math.min(parts.length, ids.length); n > 0; n--) {
    // The largest set of distinct units the parts can be given.
    const pick = largestAssignable(parts, ids, n);
    if (pick) return n;
  }
  return 0;
}

function largestAssignable(
  parts: readonly UnitId[][],
  ids: readonly UnitId[],
  n: number,
): UnitId[] | null {
  const go = (from: number, chosen: UnitId[]): UnitId[] | null => {
    if (chosen.length === n) return oublietteAssignable(parts, chosen) ? chosen : null;
    for (let k = from; k < ids.length; k++) {
      const found = go(k + 1, [...chosen, ids[k]!]);
      if (found) return found;
    }
    return null;
  };
  return go(0, []);
}

/** Bound for the Great Oubliette, used in your own hero phase (in the opponent's it is a reaction). */
export function oublietteOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  if (!usableManifestation(scenario, unit, BOUND_FOR_THE_GREAT_OUBLIETTE_ID)) return [];
  if (!inOwnHeroPhase(state, unit)) return [];
  if (oublietteUsed(unit)) return [];
  const targets = oublietteTargets(scenario, state, unit);
  if (targets.length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
      name: 'Bound for the Great Oubliette',
      kind: 'activated',
      targets,
      maxTargets: oublietteMax(scenario, state, unit),
      partTargets: oubliettePartTargets(scenario, state, unit),
    },
  ];
}

/**
 * Bound for the Great Oubliette in "any hero phase": offered to the player who is not active, as
 * a reaction after the active player has finished the phase (Core 13.0). Null when it has no
 * target.
 */
export function oublietteReaction(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): { targets: UnitId[]; max: number; parts: UnitId[][] } | null {
  if (!usableManifestation(scenario, unit, BOUND_FOR_THE_GREAT_OUBLIETTE_ID)) return null;
  if (oublietteUsed(unit)) return null;
  const targets = oublietteTargets(scenario, state, unit);
  return targets.length === 0
    ? null
    : {
        targets,
        max: oublietteMax(scenario, state, unit),
        parts: oubliettePartTargets(scenario, state, unit),
      };
}

/** Bound for the Great Oubliette: each target gets a D3; on a 2+ mortal damage and -Move. */
export function useOubliette(ctx: Ctx, unit: UnitState, ids: readonly UnitId[]): void {
  const { s, scenario } = ctx;
  if (!usableManifestation(scenario, unit, BOUND_FOR_THE_GREAT_OUBLIETTE_ID)) {
    illegal('That unit cannot use Bound for the Great Oubliette.');
  }
  if (oublietteUsed(unit)) illegal('Bound for the Great Oubliette is used once per phase.');
  if (ids.length === 0) illegal('Pick at least one enemy unit.');
  if (!oublietteAssignable(oubliettePartTargets(scenario, s, unit), ids)) {
    illegal(
      'Each target must be an enemy unit within 3" of its own part, and a unit can be picked once per turn.',
    );
  }
  unit.oublietteTargets = [...(unit.oublietteTargets ?? []), ...ids];
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), BOUND_FOR_THE_GREAT_OUBLIETTE_ID];
  for (const id of ids) {
    const target = s.units[id]!;
    if (target.status !== 'battlefield') continue;
    const roll = rollD3(ctx, unit.owner, 'Bound for the Great Oubliette');
    if (roll < 2) continue;
    addEffect(s, {
      id: BOUND_FOR_THE_GREAT_OUBLIETTE_ID,
      name: `Bound for the Great Oubliette (-${roll}" Move)`,
      sourceUnit: unit.id,
      targetUnit: target.id,
      owner: unit.owner,
      expires: 'turn',
      data: { amount: roll },
    });
    inflictMortalDamage(ctx, target, roll, 'Bound for the Great Oubliette');
  }
}

/**
 * The NPC's Bound for the Great Oubliette targets: units from `ranked` (best first) while each
 * can still be given a part of its own (the player chooses; the NPC picks automatically, I113).
 */
export function npcOubliettePicks(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  ranked: readonly UnitId[],
): UnitId[] {
  const parts = oubliettePartTargets(scenario, state, unit);
  const picks: UnitId[] = [];
  for (const id of ranked) {
    if (oublietteAssignable(parts, [...picks, id])) picks.push(id);
  }
  return picks;
}

/**
 * The NPC's Mechanisms of Time: Increase Time Flow when a friendly unit wholly within 12" has an
 * enemy within 18" to charge, otherwise Decrease Time Flow.
 */
export function npcTimeFlow(scenario: Scenario, state: GameState, cogs: UnitState): TimeFlow {
  const enemies = unitsOf(state, cogs.owner === 0 ? 1 : 0);
  const chargers = unitsOf(state, cogs.owner).filter(
    (u) =>
      !u.isManifestation &&
      unitWhollyWithin(scenario, cogs, u, MECHANISMS_AREA) &&
      enemies.some((e) => unitsWithin(scenario, u, e, 18)),
  );
  return chargers.length > 0 ? 'increase' : 'decrease';
}

// ─── Morbid Detonation ──────────────────────────────────────────────────────────

/**
 * End of any turn: each Malevolent Maelstrom with 6 maelstrom points must detonate: a dice for
 * each other unit within 9", friendly and enemy; on a 2+ that much mortal damage; then it is
 * destroyed.
 */
export function morbidDetonations(ctx: Ctx): void {
  const { s, scenario } = ctx;
  for (const id of [...s.unitOrder]) {
    const unit = s.units[id]!;
    if (!usableManifestation(scenario, unit, MORBID_DETONATION_ID)) continue;
    if ((unit.maelstrom ?? 0) < MAELSTROM_POINTS_MAX) continue;
    const targets = s.unitOrder
      .map((t) => s.units[t]!)
      .filter(
        (t) =>
          t.id !== unit.id &&
          t.status === 'battlefield' &&
          !profileOf(scenario, t).isFactionTerrain &&
          aliveIndices(t).length > 0 &&
          unitsWithin(scenario, unit, t, DETONATION_RANGE),
      );
    ctx.events.push({ t: 'note', text: `${unit.name} detonates (Morbid Detonation).` });
    for (const target of targets) {
      const roll = d6(ctx);
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Morbid Detonation', dice: [roll] });
      if (roll >= 2 && target.status === 'battlefield') {
        inflictMortalDamage(ctx, target, roll, 'Morbid Detonation');
      }
    }
    destroyUnit(ctx, unit, 'Morbid Detonation');
  }
}

// ─── Primal Energy and Krondspine Incarnate (DK16) ──────────────────────────────

/** Marks a Krondspine that destroyed an enemy manifestation this turn (Devourer of Magics). */
export const DEVOURER_FED = 'devourer-fed';

const notUsed = (unit: UnitState, id: string): boolean => !(unit.abilitiesUsed ?? []).includes(id);

/** Your own `phase`, nothing else going on: when a unit's own ability can be used. */
const inOwnPhase = (state: GameState, unit: UnitState, phase: GameState['phase']): boolean =>
  state.phase === phase && state.active === unit.owner && state.stack.length === 0;

const notTerrain = (scenario: Scenario, u: UnitState): boolean =>
  !profileOf(scenario, u).isFactionTerrain;

/** Bounteous Healing: the friendly units within 3" of the Lifeswarm, not the Lifeswarm itself. */
export function bounteousTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitId[] {
  return unitsOf(state, unit.owner)
    .filter(
      (u) =>
        u.id !== unit.id &&
        notTerrain(scenario, u) &&
        unitsWithin(scenario, unit, u, BOUNTEOUS_RANGE),
    )
    .map((u) => u.id);
}

/** Bounteous Healing, once in your movement phase: Heal (3) a friendly unit within 3" (I208). */
export function bounteousOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  if (!usableManifestation(scenario, unit, BOUNTEOUS_HEALING_ID)) return [];
  if (!inOwnPhase(state, unit, 'movement') || !notUsed(unit, BOUNTEOUS_HEALING_ID)) return [];
  const targets = bounteousTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: BOUNTEOUS_HEALING_ID,
          name: 'Bounteous Healing',
          kind: 'activated',
          targets,
        },
      ];
}

/** Ravening Hunger: the enemy units within 1" of the Jaws once they have charged this turn. */
export function raveningOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  if (!usableManifestation(scenario, unit, RAVENING_HUNGER_ID)) return [];
  if (!inOwnPhase(state, unit, 'charge') || !unit.charged) return [];
  if (!notUsed(unit, RAVENING_HUNGER_ID)) return [];
  const targets = unitsOf(state, opponent(unit.owner))
    .filter((u) => notTerrain(scenario, u) && unitsWithin(scenario, unit, u, RAVENING_RANGE))
    .map((u) => u.id);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: RAVENING_HUNGER_ID,
          name: 'Ravening Hunger',
          kind: 'activated',
          targets,
        },
      ];
}

/** Uses Bounteous Healing or Ravening Hunger on `action.target`. */
export function usePrimalAbility(ctx: Ctx, action: AbilityAction): void {
  const { s, scenario } = ctx;
  const unit = s.units[action.unit];
  if (!unit) illegal('Unknown unit.');
  const option = [
    ...bounteousOptions(scenario, s, unit),
    ...raveningOptions(scenario, s, unit),
  ].find((o) => o.t === 'ability' && o.abilityId === action.abilityId);
  if (!option || option.t !== 'ability') illegal('That ability cannot be used now.');
  const target = action.target ? s.units[action.target] : undefined;
  if (!target || !option.targets.includes(target.id)) illegal(`${option.name}: pick a target.`);
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), action.abilityId];
  if (action.abilityId === BOUNTEOUS_HEALING_ID) {
    healUnit(ctx, target, 3, 'Bounteous Healing');
    return;
  }
  const dice = Array.from({ length: 10 }, () => d6(ctx));
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Ravening Hunger', dice });
  const hits = dice.filter((d) => d >= 5).length;
  if (hits > 0) inflictMortalDamage(ctx, target, hits, 'Ravening Hunger');
}

/** Burning Up: after the Burning Head shoots, 1 damage point on itself, with no ward roll. */
export function burningUp(ctx: Ctx, unit: UnitState): void {
  if (!usableManifestation(ctx.scenario, unit, BURNING_UP_ID)) return;
  allocateDamage(ctx, unit, 1, 'Burning Up');
}

/** Devourer of Magics: `attacker` destroyed `target`; a Krondspine remembers an enemy manifestation. */
export function devourerFed(scenario: Scenario, attacker: UnitState, target: UnitState): void {
  if (!target.isManifestation || target.owner === attacker.owner) return;
  if (!usableManifestation(scenario, attacker, DEVOURER_OF_MAGICS_ID)) return;
  if (notUsed(attacker, DEVOURER_FED)) {
    attacker.abilitiesUsed = [...(attacker.abilitiesUsed ?? []), DEVOURER_FED];
  }
}

/** End of any turn: Restored Vigour heals the Lifeswarm 3; a fed Krondspine heals 6 (I207, I209). */
export function primalEndOfTurn(ctx: Ctx): void {
  const { s, scenario } = ctx;
  for (const id of [...s.unitOrder]) {
    const unit = s.units[id]!;
    if (usableManifestation(scenario, unit, RESTORED_VIGOUR_ID)) {
      healUnit(ctx, unit, 3, 'Restored Vigour');
    }
    if (
      usableManifestation(scenario, unit, DEVOURER_OF_MAGICS_ID) &&
      !notUsed(unit, DEVOURER_FED)
    ) {
      healUnit(ctx, unit, 6, 'Devourer of Magics');
    }
  }
}

// ─── Umbral Spellportal: Arcane Passage (DK16b) ─────────────────────────────────

/**
 * Arcane Passage, once in your hero phase: pick a friendly Wizard within 3" of the Spellportal;
 * its next non-Summon spell this phase is measured from either part, at +1 casting value (I213).
 */
export function passageOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  if (!usableManifestation(scenario, unit, ARCANE_PASSAGE_ID)) return [];
  if (!inOwnHeroPhase(state, unit) || !notUsed(unit, ARCANE_PASSAGE_ID)) return [];
  const targets = unitsOf(state, unit.owner)
    .filter(
      (w) =>
        w.id !== unit.id &&
        hasKeyword(scenario, w, 'WIZARD') &&
        unitsWithin(scenario, unit, w, PASSAGE_RANGE),
    )
    .map((w) => w.id);
  return targets.length === 0
    ? []
    : [
        {
          t: 'ability',
          abilityId: ARCANE_PASSAGE_ID,
          name: 'Arcane Passage',
          kind: 'activated',
          targets,
        },
      ];
}

export function usePassage(ctx: Ctx, action: AbilityAction): void {
  const { s, scenario } = ctx;
  const unit = s.units[action.unit];
  if (!unit) illegal('Unknown unit.');
  const option = passageOptions(scenario, s, unit)[0];
  if (!option || option.t !== 'ability') illegal('Arcane Passage cannot be used now.');
  const target = action.target ? s.units[action.target] : undefined;
  if (!target || !option.targets.includes(target.id)) {
    illegal('Arcane Passage: pick a friendly Wizard within 3".');
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), ARCANE_PASSAGE_ID];
  addEffect(s, {
    id: ARCANE_PASSAGE_ID,
    name: 'Arcane Passage',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'phase',
  });
  ctx.events.push({
    t: 'note',
    text: `${target.name}: its next spell this phase can be measured from either part of the Spellportal, at +1 casting value.`,
  });
}

// ─── Forbidden Power (DK16c) ────────────────────────────────────────────────────

/** Lauchon's move as part of Traverse the Tides of Death. */
export const LAUCHON_MOVE = 12;

/** Harbinger of Horror: after the Horrorghast's shooting attacks slay models of `target` (I215). */
export function harbingerOfHorror(
  ctx: Ctx,
  attacker: UnitState,
  target: UnitState,
  slain: number,
): void {
  if (slain <= 0 || target.status !== 'battlefield') return;
  if (!hasManifestationAbility(ctx.scenario, attacker, HARBINGER_ID)) return;
  const roll = d6(ctx);
  ctx.events.push({
    t: 'roll',
    player: attacker.owner,
    label: 'Harbinger of Horror',
    dice: [roll],
  });
  if (roll >= slain) return;
  addEffect(ctx.s, {
    id: HARBINGER_ID,
    name: 'Harbinger of Horror',
    sourceUnit: attacker.id,
    targetUnit: target.id,
    owner: attacker.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Harbinger of Horror: ${target.name} cannot use commands for the rest of the turn.`,
  });
}

/** Deathly Passage: the Bridge part the unit is wholly within 6" of, or null. */
function passageStart(scenario: Scenario, bridge: UnitState, unit: UnitState): number | null {
  const fps = unitFootprints(scenario, unit);
  for (const i of aliveIndices(bridge)) {
    const part = [modelFootprint(scenario, bridge, i)];
    if (fps.every((fp) => footprintWhollyWithin(fp, part, DEATHLY_PASSAGE_RANGE))) return i;
  }
  return null;
}

/** The movement-phase abilities of the Forbidden Power manifestations (I216, I218, I219). */
export function forbiddenOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitOption[] {
  if (!unit.isManifestation || !inOwnPhase(state, unit, 'movement')) return [];
  const out: UnitOption[] = [];
  if (usableManifestation(scenario, unit, TRAVERSE_ID) && notUsed(unit, TRAVERSE_ID)) {
    const targets = unitsOf(state, unit.owner)
      .filter(
        (w) =>
          hasKeyword(scenario, w, 'INFANTRY') &&
          hasKeyword(scenario, w, 'WIZARD') &&
          hasKeyword(scenario, w, 'HERO') &&
          unitsWithin(scenario, unit, w, TRAVERSE_RANGE),
      )
      .map((w) => w.id);
    if (targets.length > 0) {
      out.push({
        t: 'ability',
        abilityId: TRAVERSE_ID,
        name: 'Traverse the Tides of Death',
        kind: 'activated',
        targets,
      });
    }
  }
  if (usableManifestation(scenario, unit, TRANSLOCATION_ID) && notUsed(unit, TRANSLOCATION_ID)) {
    out.push({
      t: 'ability',
      abilityId: TRANSLOCATION_ID,
      name: 'Phantasmal Translocation',
      kind: 'activated',
      targets: [],
    });
  }
  if (
    usableManifestation(scenario, unit, DEATHLY_PASSAGE_ID) &&
    notUsed(unit, DEATHLY_PASSAGE_ID) &&
    aliveIndices(unit).length > 1
  ) {
    const targets = unitsOf(state, unit.owner)
      .filter(
        (u) =>
          !u.isManifestation &&
          !profileOf(scenario, u).isFactionTerrain &&
          passageStart(scenario, unit, u) !== null,
      )
      .map((u) => u.id);
    if (targets.length > 0) {
      out.push({
        t: 'ability',
        abilityId: DEATHLY_PASSAGE_ID,
        name: 'Deathly Passage',
        kind: 'activated',
        targets,
      });
    }
  }
  return out;
}

export function useForbidden(ctx: Ctx, action: AbilityAction): void {
  const { s, scenario } = ctx;
  const unit = s.units[action.unit];
  if (!unit) illegal('Unknown unit.');
  const option = forbiddenOptions(scenario, s, unit).find(
    (o) => o.t === 'ability' && o.abilityId === action.abilityId,
  );
  if (!option || option.t !== 'ability') illegal('That ability cannot be used now.');
  const target = action.target ? s.units[action.target] : undefined;
  if (option.targets.length > 0 && (!target || !option.targets.includes(target.id))) {
    illegal(`${option.name}: pick one of the highlighted units.`);
  }
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), action.abilityId];
  if (action.abilityId === TRAVERSE_ID) {
    // The Wizard is set up after Lauchon's move, so its frame goes under the move's (I216).
    s.stack.push({
      t: 'place',
      unit: target!.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 0,
      relocate: { kind: 'traverse', target: unit.id },
    });
    s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'normal',
      allowance: LAUCHON_MOVE,
      dice: [],
    });
    return;
  }
  if (action.abilityId === TRANSLOCATION_ID) {
    s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 0,
      relocate: { kind: 'translocation' },
    });
    return;
  }
  const start = passageStart(scenario, unit, target!)!;
  const part = aliveIndices(unit).find((i) => i !== start)!;
  s.stack.push({
    t: 'place',
    unit: target!.id,
    reason: 'relocate',
    allowance: 0,
    dice: [],
    minEnemyGap: relocateGap('deathlyPassage'),
    relocate: { kind: 'deathlyPassage', target: unit.id, part },
  });
}
