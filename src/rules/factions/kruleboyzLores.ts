/**
 * Kruleboyz: the Lore of the Swamp. What the Manifestations of Gorkamorka do is in `warclans.ts`. Readings
 * are I1200 onward (`docs/rulings/I1200-I1249.md`).
 */
import { registerAbility } from '../../engine/abilities/effects.js';
import { aliveIndices } from '../../engine/query.js';
import type { GameState, Scenario, UnitState } from '../../engine/types.js';
import { isWizard } from './factionCore.js';
import { mortalOn } from './idoneth.js';
import { lay, note } from './khazaliteCore.js';
import { fewerAttacks } from './lumineth.js';
import { isKruleboy, KRULEBOYZ_CORE } from './kruleboyzCore.js';
import { addGorkamorka } from './warclans.js';

const NEAR = 12;
const FAR = 18;

/** "Pick a friendly Kruleboyz Wizard to cast this spell." */
const bySwampWizard = (scenario: Scenario, _state: GameState, unit: UnitState): boolean =>
  isKruleboy(scenario, unit) && isWizard(scenario, unit);

export const CHOKING_MIST_ID = '1abd-510b-e57-abb9';
export const BLACK_PIT_ID = 'ac40-170e-df46-82eb';
export const MORKS_KUNNIN_ID = '4541-8384-c6b0-23a5';

registerAbility({
  id: CHOKING_MIST_ID,
  name: 'Choking Mist',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: bySwampWizard,
  target: { side: 'enemy', range: NEAR },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, CHOKING_MIST_ID, 'Choking Mist', 'startOfNextTurn');
    note(ctx, `Choking Mist: -1 Attacks for ${target.name}'s weapons until your next turn.`);
  },
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit ? fewerAttacks(weapon, 1) : weapon,
});

registerAbility({
  id: BLACK_PIT_ID,
  name: 'Da Black Pit',
  kind: 'spell',
  bsdata: true,
  castingValue: 5,
  unlimited: true,
  canUse: bySwampWizard,
  target: { side: 'enemy', range: FAR },
  resolve: ({ ctx, unit, target }) => {
    if (target) mortalOn(ctx, unit, target, 'Da Black Pit', aliveIndices(target).length, 6);
  },
});

registerAbility({
  id: MORKS_KUNNIN_ID,
  name: "Mork's Kunnin'",
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  canUse: bySwampWizard,
  target: {
    side: 'friendly',
    range: NEAR,
    whollyWithin: true,
    filter: (scenario, _state, _source, t) => isKruleboy(scenario, t),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, MORKS_KUNNIN_ID, "Mork's Kunnin'", 'startOfNextTurn');
    note(ctx, `Mork's Kunnin': +1 to ${target.name}'s save rolls until your next turn.`);
  },
  effectModifiers: (eff, { target }) =>
    target.id === eff.targetUnit ? [{ stat: 'save', value: 1, source: "Mork's Kunnin'" }] : [],
});

export const SUMMON_FOOT_ID = '47e8-a2b7-7c09-dd3f';
export const SUMMON_ROARA_ID = '0e8f-b4f9-3935-1b8c';
export const SUMMON_MARSH_ID = '0b0b-c191-9cb2-6bbe';
addGorkamorka(KRULEBOYZ_CORE, {
  foot: SUMMON_FOOT_ID,
  roara: SUMMON_ROARA_ID,
  marsh: SUMMON_MARSH_ID,
  canUse: bySwampWizard,
});
