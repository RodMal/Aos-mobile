/**
 * Lumineth Realm-lords lores and manifestations (LR7): the Lore of Hysh, the Lore of the Awakened
 * Realms and the Manifestations of Hysh.
 */
import { SANCTUM_INNER } from '../../data/profile.js';
import { registerAbility, saveOf, unitGrants } from '../../engine/abilities/effects.js';
import { manifestationUnitId } from '../../engine/abilities/magic.js';
import type { AbilityDefinition, AbilityTargetSpec } from '../../engine/abilities/types.js';
import { d6s, rollD3 } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import {
  aliveCount,
  COMBAT_RANGE,
  enemiesWithin,
  inCombat,
  profileOf,
  unitFootprints,
  unitsWithin,
} from '../../engine/query.js';
import { boundingRadius } from '../../geom/index.js';
import type { GameState, Scenario, UnitState } from '../../engine/types.js';
import {
  armyHas,
  AURA,
  isWizard,
  layTurn,
  markUsedThisTurn,
  pushMove,
  usedThisTurn,
} from './factionCore.js';
import { has, lay, note } from './khazaliteCore.js';
import { abilityRoll } from './khazaliteWarscrolls.js';
import { ARCANE_FOCUS_ID } from './lumineth.js';
import {
  activated,
  HOOKS,
  inAura,
  isLumineth,
  LUMINETH_EXTENSION,
  LUMINETH_PACK_ID,
  passive,
  readState,
  stateOf,
} from './luminethCore.js';

/** "Pick a friendly Lumineth Realm-lords Wizard to cast this spell." */
export const byLumineth = (scenario: Scenario, _state: GameState, unit: UnitState): boolean =>
  isLumineth(scenario, unit) && isWizard(scenario, unit);

// ─── The two spell lores ──────────────────────────────────────────────────────────

export const OVERWHELMING_HEAT_ID = '9f07-7aba-d200-7a8b';
export const PIERCING_REFRACTION_ID = 'f9f0-b8e9-fb88-492f';
export const BEACON_OF_HYSH_ID = '140b-bb5e-46e-b863';
export const ELEMENTAL_PUSH_ID = '3342-08e9-3f0e-8618';
export const REALMSHIELD_ID = '2902-8773-bf13-1d72';
export const FOCUSED_EROSION_ID = '25bd-1411-50ad-55f5';
export const LORE_OF_HYSH = [OVERWHELMING_HEAT_ID, PIERCING_REFRACTION_ID, BEACON_OF_HYSH_ID];
export const LORE_OF_THE_AWAKENED_REALMS = [ELEMENTAL_PUSH_ID, REALMSHIELD_ID, FOCUSED_EROSION_ID];
const SPELL_RANGE = 18;
const PUSH_MOVE = 5;

/** Arcane Focus works for `caster`'s army. */
const focused = (scenario: Scenario, caster: UnitState): boolean =>
  armyHas(scenario, caster.owner, ARCANE_FOCUS_ID);

/** Arcane Focus: the units each spell was cast at this turn, as `spell unit`. */
const castAt = (state: GameState, caster: UnitState, spell: string, target: UnitState): boolean =>
  (state.players[caster.owner].usedOncePerTurn ?? []).includes(`${spell} ${target.id}`);

/** A spell of one of the two lores: Unlimited with Arcane Focus, but never twice at one unit. */
function loreSpell(
  def: Pick<AbilityDefinition, 'id' | 'name' | 'castingValue' | 'resolve'> &
    Partial<AbilityDefinition>,
): void {
  const { target, onDeclare, ...rest } = def;
  const spec: AbilityTargetSpec | undefined = target && {
    ...target,
    filter: (scenario, state, source, unit) =>
      (target.filter?.(scenario, state, source, unit) ?? true) &&
      !(focused(scenario, source) && castAt(state, source, def.id, unit)),
  };
  registerAbility({
    kind: 'spell',
    bsdata: true,
    canUse: byLumineth,
    unlimitedFor: (caster, scenario) => focused(scenario, caster),
    ...(spec ? { target: spec } : {}),
    onDeclare: (ctx, caster, unit) => {
      if (unit && focused(ctx.scenario, caster)) {
        markUsedThisTurn(ctx.s, caster.owner, `${def.id} ${unit.id}`);
      }
      onDeclare?.(ctx, caster, unit);
    },
    ...rest,
  });
}

loreSpell({
  id: OVERWHELMING_HEAT_ID,
  name: 'Overwhelming Heat',
  castingValue: 7,
  target: { side: 'enemy', range: SPELL_RANGE },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, OVERWHELMING_HEAT_ID, 'Overwhelming Heat', 'startOfNextTurn');
    note(ctx, `Overwhelming Heat: ${target.name}'s Move is halved until your next turn.`);
    const roll = abilityRoll(ctx, unit.owner, 'Overwhelming Heat');
    if (roll < saveOf(ctx.scenario, ctx.s, target)) return;
    const mortal = rollD3(ctx, unit.owner, 'Overwhelming Heat: mortal damage');
    inflictMortalDamage(ctx, target, mortal, 'Overwhelming Heat');
  },
  // The printed Move is halved, as for Leaden Limbs (I552).
  effectGrants: (_eff, unit, scenario) => ({ moveBonus: -profileOf(scenario, unit).move / 2 }),
});

loreSpell({
  id: PIERCING_REFRACTION_ID,
  name: 'Piercing Refraction',
  castingValue: 7,
  target: { side: 'enemy', range: SPELL_RANGE },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    const dice = d6s(ctx, aliveCount(target));
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Piercing Refraction', dice });
    const mortal = dice.filter((d) => d >= 5).length;
    if (mortal > 0) inflictMortalDamage(ctx, target, mortal, 'Piercing Refraction');
  },
});

/** A visible friendly Lumineth unit wholly within 12" of the caster. */
const friendly = (filter?: NonNullable<AbilityTargetSpec['filter']>): AbilityTargetSpec => ({
  side: 'friendly',
  range: AURA,
  whollyWithin: true,
  filter: (scenario, state, source, target) =>
    isLumineth(scenario, target) && (filter?.(scenario, state, source, target) ?? true),
});

loreSpell({
  id: BEACON_OF_HYSH_ID,
  name: 'Beacon of Hysh',
  castingValue: 6,
  unlimited: true,
  target: friendly((scenario, _state, _source, target) => !has(scenario, target, 'MONSTER')),
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, BEACON_OF_HYSH_ID, 'Beacon of Hysh', 'startOfNextTurn');
    note(ctx, `Beacon of Hysh: unmodified hit rolls of 1-3 against ${target.name} fail.`);
  },
  effectGrants: () => ({ unmodifiedHitsFailUpTo: 3 }),
});

loreSpell({
  id: ELEMENTAL_PUSH_ID,
  name: 'Elemental Push',
  castingValue: 6,
  target: friendly(
    (scenario, state, _source, target) =>
      !target.setUpThisTurn && !unitGrants(scenario, state, target).cannotMove,
  ),
  onDeclare: (ctx, caster, target) => {
    const st = stateOf(ctx.s, caster.owner);
    if (target && inCombat(ctx.scenario, ctx.s, target)) st.pushingFree = true;
    else delete st.pushingFree;
  },
  castingRollBonus: (caster, _scenario, state) =>
    readState(state, caster.owner).pushingFree ? -1 : 0,
  resolve: ({ ctx, target }) => {
    if (target) {
      pushMove(ctx, target, PUSH_MOVE, { throughCombat: true, endCombatOnlyWith: [] });
    }
  },
});

loreSpell({
  id: REALMSHIELD_ID,
  name: 'Realmshield',
  castingValue: 7,
  resolve: ({ ctx, unit }) => {
    lay(ctx, unit, unit.id, REALMSHIELD_ID, 'Realmshield', 'startOfNextTurn');
    note(ctx, `Realmshield: Ward (5+) for friendly Lumineth units near ${unit.name}.`);
  },
  effectAuraGrants: (eff, unit, scenario, state) =>
    inAura(scenario, state.units[eff.targetUnit]!, unit) ? { ward: 5 } : {},
});

loreSpell({
  id: FOCUSED_EROSION_ID,
  name: 'Focused Erosion',
  castingValue: 6,
  unlimited: true,
  target: { side: 'enemy', range: SPELL_RANGE },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, FOCUSED_EROSION_ID, 'Focused Erosion', 'startOfNextTurn');
    note(ctx, `Focused Erosion: -1 Rend for ${target.name}'s weapons until your next turn.`);
  },
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit && sit.weapon.rend > 0
      ? [{ stat: 'rend', value: -1, source: 'Focused Erosion' }]
      : [],
});

// ─── Manifestations of Hysh ───────────────────────────────────────────────────────

export const SANCTUM_WARSCROLL = '1d94-ac1b-95cf-31dd';
export const PETRIFICATION_WARSCROLL = '9e4d-5fdc-593b-95d5';
export const TWINSTONES_WARSCROLL = 'a184-fc56-cfb6-b37b';
export const SUMMONS = [
  ['5485-9ccc-165a-8cb0', 'Summon Hyshian Twinstones', TWINSTONES_WARSCROLL, 6, 18, 9],
  ['58a2-484d-c4f4-e82', 'Summon Rune of Petrification', PETRIFICATION_WARSCROLL, 7, 12, 0],
  ['9afc-11e3-b867-b8f5', 'Summon Sanctum of Amyntok', SANCTUM_WARSCROLL, 7, 12, 3],
] as const;
for (const [id, name, warscroll, castingValue, range, gap] of SUMMONS) {
  registerAbility({
    id,
    name,
    kind: 'summon',
    bsdata: true,
    castingValue,
    canUse: byLumineth,
    summonWarscrollId: warscroll,
    summonRange: range,
    summonMinEnemyGap: gap,
  });
}

// Hyshian Twinstones: an arcane charge point for each spell cast near it, up to 6.

export const RESERVOIR_ID = 'bcc3-492a-e846-cab3';
export const RELEASE_ID = 'de6f-2a80-b2af-97d0';
const MOST_CHARGE = 6;
const RELEASE_RANGE = 3;

export const chargePoints = (stones: UnitState): number =>
  Number(stones.ext?.[LUMINETH_PACK_ID]?.['charge'] ?? 0);
const setCharge = (stones: UnitState, charge: number): void => {
  stones.ext = { ...stones.ext, [LUMINETH_PACK_ID]: { charge } };
};
/** The army's manifestation of that warscroll while it is on the battlefield. */
const inPlay = (state: GameState, player: 0 | 1, warscroll: string): UnitState | undefined => {
  const unit = state.units[manifestationUnitId(player, warscroll)];
  return unit?.status === 'battlefield' ? unit : undefined;
};

passive(RESERVOIR_ID, 'Reservoir of Power');
LUMINETH_EXTENSION.onSpellCast = (ctx, player, caster) => {
  const stones = inPlay(ctx.s, player, TWINSTONES_WARSCROLL);
  if (!stones || !unitsWithin(ctx.scenario, stones, caster, AURA)) return;
  setCharge(stones, Math.min(MOST_CHARGE, chargePoints(stones) + 1));
  note(ctx, `Reservoir of Power: ${chargePoints(stones)} arcane charge points.`);
};
passive(RELEASE_ID, 'Release Arcane Charge', {
  kind: 'activated',
  rollReaction: {
    kinds: ['cast', 'unbind'],
    offer: (scenario, state, holder, actor) =>
      chargePoints(holder) > 0 &&
      !usedThisTurn(state, holder.owner, RELEASE_ID) &&
      byLumineth(scenario, state, actor) &&
      unitsWithin(scenario, holder, actor, RELEASE_RANGE),
    use: (ctx, holder) => {
      const points = chargePoints(holder);
      setCharge(holder, 0);
      markUsedThisTurn(ctx.s, holder.owner, RELEASE_ID);
      note(ctx, `Release Arcane Charge: +${points} to the roll.`);
      return points;
    },
  },
});

export const TURN_TO_STONE_ID = '8d31-9528-3294-eb2f';
const STONE_RANGE = 6;
activated(
  {
    id: TURN_TO_STONE_ID,
    name: 'Turn to Stone',
    phase: 'hero',
    turn: 'any',
    limit: 'unitTurn',
    can: (scenario, state, unit) => enemiesWithin(scenario, state, unit, STONE_RANGE).length > 0,
    use: (ctx, unit) => {
      for (const enemy of enemiesWithin(ctx.scenario, ctx.s, unit, STONE_RANGE)) {
        const roll = rollD3(ctx, unit.owner, `Turn to Stone on ${enemy.name}`);
        if (roll < 2) continue;
        inflictMortalDamage(ctx, enemy, roll, 'Turn to Stone');
        if (roll < 3 || enemy.status !== 'battlefield') continue;
        layTurn(ctx, unit, enemy, TURN_TO_STONE_ID, 'Turn to Stone');
        note(ctx, `Turn to Stone: ${enemy.name} has Strike-last this turn.`);
      }
    },
  },
  { effectGrants: () => ({ keywords: ['STRIKE-LAST'] }) },
);

// Sanctum of Amyntok: a ring that hides the friendly unit inside it (I957).

export const SANCTUM_PARTS_ID = 'b3e9-77f2-4a1c-8d05';
export const SIGIL_OF_YNGRA_ID = '124f-cb83-7925-536d';
const SHELTERED_HEALTH = 10;

/** Whether `unit` is wholly inside the friendly Sanctum of Amyntok's ring, small enough for it. */
export function sheltered(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  const ring = inPlay(state, unit.owner, SANCTUM_WARSCROLL)?.models[0];
  if (!ring || unit.isManifestation || !has(scenario, unit)) return false;
  return (
    profileOf(scenario, unit).health <= SHELTERED_HEALTH &&
    unitFootprints(scenario, unit).every(
      (fp) => Math.hypot(fp.cx - ring.x, fp.cy - ring.y) + boundingRadius(fp) <= SANCTUM_INNER,
    )
  );
}

// Its three parts are one ring here, so they stand and fall together.
passive(SANCTUM_PARTS_ID, 'Multiple Parts');
// The effect is the army's, laid as each battle round starts: it does nothing without a Sanctum.
passive(SIGIL_OF_YNGRA_ID, 'Sigil of Yngra', {
  effectAuraHidesUnit: (eff, attacker, target, scenario, state) =>
    target.owner === eff.owner &&
    attacker.owner !== target.owner &&
    sheltered(scenario, state, target) &&
    !unitsWithin(scenario, attacker, target, COMBAT_RANGE),
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner && sheltered(scenario, state, unit)
      ? { notTargetableByEnemyAttacks: true, notTargetableByEnemyShootingOrSpells: true }
      : {},
});
HOOKS.startOfRound.push((ctx, player) => {
  if (!ctx.scenario.profiles[SANCTUM_WARSCROLL]) return;
  if (ctx.s.effects?.some((e) => e.id === SIGIL_OF_YNGRA_ID && e.owner === player)) return;
  const target = `${player}:${LUMINETH_PACK_ID}-army`;
  ctx.s.effects = [
    ...(ctx.s.effects ?? []),
    {
      id: SIGIL_OF_YNGRA_ID,
      name: 'Sigil of Yngra',
      sourceUnit: target,
      targetUnit: target,
      owner: player,
      expires: 'battle',
    },
  ];
});
