/**
 * Ironjawz: the Lore of the Weird, the Warbeats and the spells of the Manifestations of Gorkamorka
 * (whose abilities are in `warclans.ts`). Readings are I1150 onward
 * (`docs/rulings/I1150-I1199.md`).
 */
import { registerAbility, unitGrants } from '../../engine/abilities/effects.js';
import type { AbilityTargetSpec } from '../../engine/abilities/types.js';
import { rollD3, rollD6 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { inCombat } from '../../engine/query.js';
import type { GameState, Scenario, UnitState } from '../../engine/types.js';
import { isWizard } from './factionCore.js';
import { IRONJAWZ_CORE, isIronjawz, isPriest } from './ironjawzCore.js';
import { gains } from './ironjawzHeroes.js';
import { isArmyUnit, lay, note } from './khazaliteCore.js';
import { addGorkamorka } from './warclans.js';

const NEAR = 12;
const FAR = 18;
const HAND_REACH = 24;
const HAND_GAP = 9;

/** "Pick a friendly Ironjawz Wizard to cast this spell." */
const byJawzWizard = (scenario: Scenario, _state: GameState, unit: UnitState): boolean =>
  isIronjawz(scenario, unit) && isWizard(scenario, unit);
const byJawzPriest = (scenario: Scenario, _state: GameState, unit: UnitState): boolean =>
  isIronjawz(scenario, unit) && isPriest(scenario, unit);

const nearJawz: AbilityTargetSpec = {
  side: 'friendly',
  range: NEAR,
  whollyWithin: true,
  filter: (scenario, _state, _source, t) => isIronjawz(scenario, t),
};

// ─── Lore of the Weird ────────────────────────────────────────────────────────────

export const BASH_EM_ID = 'ea0c-5e7-77ba-167d';
export const GREEN_HAND_ID = 'd612-3e23-847d-c58b';
export const EADBUTT_ID = 'd016-5f8d-9e32-4df0';

registerAbility({
  id: BASH_EM_ID,
  name: "Bash 'Em, Ladz",
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  unlimited: true,
  canUse: byJawzWizard,
  target: nearJawz,
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, BASH_EM_ID, "Bash 'Em, Ladz", 'startOfNextTurn');
    note(ctx, `Bash 'Em, Ladz: ${target.name}'s melee weapons have Crit (2 Hits).`);
  },
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit ? gains(weapon, { t: 'crit2Hits' }) : weapon,
});

registerAbility({
  id: GREEN_HAND_ID,
  name: 'Da Great Big Green Hand of Gork',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: byJawzWizard,
  target: {
    side: 'friendly',
    range: NEAR,
    whollyWithin: true,
    // Any friendly unit but the caster, near whom it is set up again (I1152).
    filter: (scenario, state, source, t) =>
      t.id !== source.id &&
      isArmyUnit(scenario, t) &&
      !inCombat(scenario, state, t) &&
      !unitGrants(scenario, state, t).cannotBeSetUpElsewhere,
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    ctx.s.stack.push({
      t: 'place',
      unit: target.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: HAND_GAP,
      relocate: { kind: 'emerge', target: unit.id, reach: HAND_REACH },
    });
  },
});

registerAbility({
  id: EADBUTT_ID,
  name: "Mighty 'Eadbutt",
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  canUse: byJawzWizard,
  target: { side: 'enemy', range: FAR },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    const n = isWizard(ctx.scenario, target) ? 3 : rollD3(ctx, unit.owner, "Mighty 'Eadbutt");
    inflictMortalDamage(ctx, target, n, "Mighty 'Eadbutt");
  },
});

// ─── Warbeats ─────────────────────────────────────────────────────────────────────

export const FIXIN_BEAT_ID = '5606-7489-d49f-e84';
export const GET_EM_BEAT_ID = '8b84-cf49-aa4c-7814';
export const KILLA_BEAT_ID = '55b0-9f01-4604-6322';
const LOUD = 8;
const LOUDEST = 10;

registerAbility({
  id: FIXIN_BEAT_ID,
  name: "Fixin' Beat",
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: LOUD,
  canUse: byJawzPriest,
  target: nearJawz,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    if ((roll ?? 0) >= LOUD) {
      healUnit(ctx, target, rollD3(ctx, unit.owner, "Fixin' Beat (+3)") + 3, "Fixin' Beat");
      return;
    }
    const die = rollD6(ctx);
    ctx.events.push({ t: 'roll', player: unit.owner, label: "Fixin' Beat", dice: [die] });
    healUnit(ctx, target, die, "Fixin' Beat");
  },
});

registerAbility({
  id: GET_EM_BEAT_ID,
  name: "Get 'Em Beat",
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: LOUD,
  unlimited: true,
  canUse: byJawzPriest,
  target: nearJawz,
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const loud = (roll ?? 0) >= LOUD;
    lay(ctx, unit, target.id, GET_EM_BEAT_ID, "Get 'Em Beat", 'turn', { loud });
    note(
      ctx,
      `Get 'Em Beat: ${target.name} has +1 to charge rolls${loud ? ' and rolls 1 more charge dice' : ''} this turn.`,
    );
  },
  effectGrants: (eff) => ({
    chargeRollModifier: 1,
    ...(eff.data?.['loud'] === true ? { chargeExtraDie: "Get 'Em Beat" } : {}),
  }),
});

registerAbility({
  id: KILLA_BEAT_ID,
  name: 'Killa Beat',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 5,
  highChantThreshold: LOUDEST,
  highChantSecondTarget: true,
  canUse: byJawzPriest,
  target: nearJawz,
  resolve: ({ ctx, unit, target, secondTarget, roll }) => {
    for (const u of [target, (roll ?? 0) >= LOUDEST ? secondTarget : undefined]) {
      if (!u) continue;
      lay(ctx, unit, u.id, KILLA_BEAT_ID, 'Killa Beat', 'startOfNextTurn');
      note(ctx, `Killa Beat: +1 Damage for ${u.name}'s melee weapons until your next turn.`);
    }
  },
  effectModifiers: (eff, { attacker, mode }) =>
    mode === 'fight' && attacker.id === eff.targetUnit
      ? [{ stat: 'damage', value: 1, source: 'Killa Beat' }]
      : [],
});

// ─── Manifestations of Gorkamorka ─────────────────────────────────────────────────

export const SUMMON_MARSH_ID = 'e7c6-5130-337a-e53a';
export const SUMMON_FOOT_ID = 'bc27-b93a-7330-3b40';
export const SUMMON_ROARA_ID = '5404-e3c5-139c-3288';

addGorkamorka(IRONJAWZ_CORE, {
  marsh: SUMMON_MARSH_ID,
  foot: SUMMON_FOOT_ID,
  roara: SUMMON_ROARA_ID,
  canUse: byJawzWizard,
});
