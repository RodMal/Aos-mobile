/**
 * The 2026 Seraphon spells and prayers (task D1f), from data/lores.json. Registered by the
 * Seraphon extension (`seraphonExtension.ts`). Each effect is registered under its spell's or
 * prayer's own id, so Expert Beasthandlers (I285) reaches them.
 *
 * Prayers to the Old Ones:
 * - Bite of Chotec, chanting value 4, Unlimited: a visible friendly Seraphon unit wholly within
 *   12" of the chanter (and on 8+ a second one); until the start of the chanter's next hero
 *   phase the targets' melee weapons have Crit (2 Hits), Companion weapons included (I291).
 */
import { addEffect, registerAbility } from '../../engine/abilities/effects.js';
import type { AbilityTargetSpec } from '../../engine/abilities/types.js';
import type { Weapon } from '../../data/profile.js';
import type { GameState, Scenario, UnitState } from '../../engine/types.js';

export const BITE_OF_CHOTEC_ID = '8fd4-abe8-9d27-7a89';

/** The range of the Seraphon spells and prayers that pick a friendly unit. */
const LORE_RANGE = 12;

/** A visible friendly SERAPHON unit wholly within 12" of the caster or chanter. */
const FRIENDLY_SERAPHON: AbilityTargetSpec = {
  side: 'friendly',
  range: LORE_RANGE,
  whollyWithin: true,
  keywords: ['SERAPHON'],
  filter: (_scenario: Scenario, _state: GameState, _source: UnitState, t: UnitState) =>
    !t.isManifestation,
};

/** `weapon` with Crit (2 Hits), if it is a melee weapon that lacks it. */
function withCrit2Hits(weapon: Weapon): Weapon {
  if (weapon.kind !== 'melee' || weapon.abilities.some((a) => a.t === 'crit2Hits')) return weapon;
  return {
    ...weapon,
    abilities: [...weapon.abilities, { t: 'crit2Hits' }],
    abilityText: [...weapon.abilityText, 'Crit (2 Hits)'],
  };
}

/**
 * Bite of Chotec: Crit (2 Hits) on the targets' melee weapons until the start of the chanter's
 * next turn (its hero phase opens it). A weapon ability, not a modifier, so the Companion rule
 * does not hold it back (as Itzl the Tamer, I80); a weapon with another Crit ability picks the
 * better one, as any weapon with two (I291).
 */
registerAbility({
  id: BITE_OF_CHOTEC_ID,
  name: 'Bite of Chotec',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: 8,
  unlimited: true,
  target: FRIENDLY_SERAPHON,
  resolve: ({ ctx, unit, target, secondTarget, roll }) => {
    const targets = [target];
    if ((roll ?? 0) >= 8 && secondTarget && secondTarget.id !== target?.id) {
      targets.push(secondTarget);
    }
    for (const t of targets) {
      if (!t) continue;
      addEffect(ctx.s, {
        id: BITE_OF_CHOTEC_ID,
        name: 'Bite of Chotec',
        sourceUnit: unit.id,
        targetUnit: t.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
    }
  },
  effectWeaponFor: (eff, unit, weapon) =>
    eff.targetUnit === unit.id ? withCrit2Hits(weapon) : weapon,
});
