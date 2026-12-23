/**
 * Idoneth Deepkin lores and manifestations (ID7): the Lore of the Deeps and the Lore of the Abyss.
 * Readings are I975 onward (`docs/factions/idoneth-deepkin.md`).
 */
import { registerAbility } from '../../engine/abilities/effects.js';
import { manifestationUnitId, setUpManifestation } from '../../engine/abilities/magic.js';
import { WILD_FORM_IDS } from '../../engine/abilities/manifestations.js';
import type { Ctx } from '../../engine/ctx.js';
import { destroyUnit } from '../../engine/damage.js';
import { aliveCount, enemiesInCombat, hasKeyword, profileOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { AURA, isWizard, layTurn } from './factionCore.js';
import { lay, note } from './khazaliteCore.js';
import { abilityRoll } from './khazaliteWarscrolls.js';
import { canBeCarried, carry, mortalOn } from './idoneth.js';
import { activated, ANSWERS, askUnits, IDONETH, isIdoneth, passive } from './idonethCore.js';

/** "Pick a friendly Idoneth Deepkin Wizard to cast this spell." */
export const byIdoneth = (scenario: Scenario, _state: GameState, unit: UnitState): boolean =>
  isIdoneth(scenario, unit) && isWizard(scenario, unit);

// ─── Lore of the Deeps ────────────────────────────────────────────────────────────

export const COUNTER_CURRENT_ID = '778c-2469-85cc-1214';
export const PRESSURE_OF_THE_DEEP_ID = 'd6cf-bfd1-e0eb-86fb';
export const STEED_OF_TIDES_ID = '87cb-8bfd-ab34-9bc3';
const SPELL_RANGE = 18;

registerAbility({
  id: COUNTER_CURRENT_ID,
  name: 'Counter-current',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: byIdoneth,
  target: { side: 'enemy', range: SPELL_RANGE },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, COUNTER_CURRENT_ID, 'Counter-current', 'startOfNextTurn');
    note(ctx, `Counter-current: ${target.name}'s run and charge rolls are halved.`);
  },
  effectGrants: () => ({ halvesMoveRolls: 'Counter-current' }),
});

registerAbility({
  id: PRESSURE_OF_THE_DEEP_ID,
  name: 'Pressure of the Deep',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: byIdoneth,
  target: { side: 'enemy', range: SPELL_RANGE },
  resolve: ({ ctx, unit, target }) => {
    if (target) mortalOn(ctx, unit, target, 'Pressure of the Deep', aliveCount(target), 5);
  },
});

registerAbility({
  id: STEED_OF_TIDES_ID,
  name: 'Steed of Tides',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  unlimited: true,
  canUse: byIdoneth,
  target: {
    side: 'friendly',
    range: AURA,
    whollyWithin: true,
    filter: (scenario, state, _source, target) => canBeCarried(scenario, state, target),
  },
  resolve: ({ ctx, unit, target }) => {
    if (target) carry(ctx, unit.owner, [target.id], 'anywhere');
  },
});

// ─── Lore of the Abyss: the Incarnate of the Deep and its Tendrils ────────────────

export const SUMMON_INCARNATE_ID = 'a3c1-5eef-3417-080f';
export const SURRENDER_TO_THE_SEA_ID = '32a1-55c0-e4b3-fe71';
export const GRASPING_TENDRILS_ID = '7496-ba44-98bd-da2f';
export const CRUSHING_COIL_ID = '3998-27ac-3099-5966';
export const WATERY_CLUTCH_ID = '6024-5e68-fd77-b0d2';
export const INCARNATE_WARSCROLL = '57e2-8574-3a89-5b81';
export const TENDRIL_WARSCROLL = 'dab7-b1f5-b4ae-ecba';
const TENDRILS = 2;
const TENDRIL_REACH = 9;

registerAbility({
  id: SUMMON_INCARNATE_ID,
  name: 'Summon Incarnate of the Deep',
  kind: 'summon',
  bsdata: true,
  castingValue: 8,
  canUse: byIdoneth,
  summonWarscrollId: INCARNATE_WARSCROLL,
  summonRange: AURA,
  summonMinEnemyGap: 9,
});

/** The army's Abyssal Tendrils on the battlefield. */
export const tendrils = (state: GameState, player: PlayerId): UnitState[] =>
  tendrilIds(player).flatMap((id) =>
    state.units[id]?.status === 'battlefield' ? [state.units[id]!] : [],
  );
const tendrilIds = (player: PlayerId): string[] => {
  const first = manifestationUnitId(player, TENDRIL_WARSCROLL);
  return [first, `${first}:2`];
};

// The Incarnate counts as having summoned its Tendrils, and the engine removes a manifestation with
// the unit that summoned it.
passive(SURRENDER_TO_THE_SEA_ID, 'Surrender to the Sea');
// The rule is in the engine (`WILD_FORM_IDS`).
passive(WILD_FORM_IDS[1]!, 'Wild Form');

activated({
  id: GRASPING_TENDRILS_ID,
  name: 'Grasping Tendrils',
  phase: 'hero',
  turn: 'any',
  limit: 'unitTurn',
  use: (ctx, unit) => {
    const bonus = ctx.s.active === unit.owner ? 1 : 0;
    if (abilityRoll(ctx, unit.owner, 'Grasping Tendrils') + bonus < 4) return;
    const out = tendrils(ctx.s, unit.owner);
    if (out.length === 0) return growTendril(ctx, unit);
    askUnits(
      ctx,
      unit.owner,
      GRASPING_TENDRILS_ID,
      'Grasping Tendrils',
      'Remove an Abyssal Tendril, to set it up again near the Incarnate?',
      out,
      { min: 0, max: 1 },
      { unit: unit.id },
      [],
    );
  },
});
ANSWERS.set(GRASPING_TENDRILS_ID, (ctx, _player, ids, data) => {
  if (ids[0]) destroyUnit(ctx, ctx.s.units[ids[0]]!, 'Grasping Tendrils');
  growTendril(ctx, ctx.s.units[String(data['unit'])]!);
});
function growTendril(ctx: Ctx, incarnate: UnitState): void {
  const { owner } = incarnate;
  const out = tendrils(ctx.s, owner).map((u) => u.id);
  if (out.length >= TENDRILS) return;
  const id = tendrilIds(owner).find((t) => !out.includes(t))!;
  if (setUpManifestation(ctx, incarnate, TENDRIL_WARSCROLL, TENDRIL_REACH, 0, id)) return;
  note(ctx, 'Grasping Tendrils: there is no room for an Abyssal Tendril.');
}

// Works through the ensnared effect below: it needs a Tendril on the battlefield.
passive(CRUSHING_COIL_ID, 'Crushing Coil');
activated(
  {
    id: WATERY_CLUTCH_ID,
    name: 'Watery Clutch',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    // The easiest to ensnare first.
    targets: (scenario, state, unit) =>
      enemiesInCombat(scenario, state, unit)
        .filter((e) => profileOf(scenario, e).health < 6)
        .sort((a, b) => profileOf(scenario, a).health - profileOf(scenario, b).health),
    use: (ctx, unit, target) => {
      const roll = abilityRoll(ctx, unit.owner, 'Watery Clutch');
      if (roll <= profileOf(ctx.scenario, target).health) return;
      layTurn(ctx, unit, target, WATERY_CLUTCH_ID, 'Ensnared (Watery Clutch)');
      note(ctx, `Watery Clutch: ${target.name} is ensnared and cannot use commands this turn.`);
    },
  },
  {
    effectGrants: () => ({ cannotUseCommands: true }),
    effectModifiers: (eff, { attacker, target }, scenario, state) =>
      target.id === eff.targetUnit &&
      attacker.owner === eff.owner &&
      attacker.isManifestation === true &&
      hasKeyword(scenario, attacker, IDONETH) &&
      tendrils(state, eff.owner).length > 0
        ? [{ stat: 'hit', value: 1, source: 'Crushing Coil' }]
        : [],
  },
);
