/**
 * Kruleboyz: the warscrolls of units that are not Heroes. Readings are I1200 onward
 * (`docs/rulings/I1200-I1249.md`).
 */
import { registerExclusiveWeapons, registerModelWeapons } from '../../engine/modelWeapons.js';
import { inflictMortalDamage, slayOneModel } from '../../engine/damage.js';
import { registerRampageSwallow } from '../../engine/rampage.js';
import { isDamaged, profileOf, unitsOf, unitsWithin } from '../../engine/query.js';
import { carriers, layTurn } from './factionCore.js';
import { has, note } from './khazaliteCore.js';
import { abilityRoll } from './khazaliteWarscrolls.js';
import { fewerAttacks } from './lumineth.js';
import { foesFought, slipAway } from './kruleboyz.js';
import { regenerates } from './kruleboyzHeroes.js';
import {
  activated,
  hasGrot,
  HERO,
  inAura,
  INFANTRY,
  loseGrot,
  MONSTER,
  passive,
  STRIKES_LAST,
} from './kruleboyzCore.js';

// ─── Monsta-killaz ────────────────────────────────────────────────────────────────

export const KLUTCHA_GROT_ID = 'c0eb-bb8b-e980-51da';
export const BAIT_AND_TRAP_ID = 'e436-a009-b0b4-d00c';
export const TOUGH_GROT_ID = '6eef-d172-7702-69c1';
const SWALLOW_RANGE = 6;

passive(KLUTCHA_GROT_ID, 'Klutcha-grot');

activated({
  id: BAIT_AND_TRAP_ID,
  name: 'Bait and Trap',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  targets: (scenario, state, unit) =>
    foesFought(scenario, state, unit).filter((e) => has(scenario, e, MONSTER)),
  use: (ctx, unit, target) => {
    const bonus = isDamaged(target) ? 1 : 0;
    if (abilityRoll(ctx, unit.owner, 'Bait and Trap') + bonus < 3) return;
    layTurn(ctx, unit, target, STRIKES_LAST, 'Bait and Trap (Strike-last)');
    note(ctx, `Bait and Trap: ${target.name} has Strike-last this turn.`);
  },
});

passive(TOUGH_GROT_ID, 'A Tough Grot to Swallow', { kind: 'activated' });
// A Rampage ability of an enemy Monster within 6": always answered, since it costs nothing (I1209).
registerRampageSwallow((ctx, rampager) => {
  const { scenario, s } = ctx;
  if (!has(scenario, rampager, MONSTER)) return false;
  const player = rampager.owner === 0 ? 1 : 0;
  const ladz = carriers(scenario, s, player, TOUGH_GROT_ID).find(
    (u) =>
      hasGrot(s, u) &&
      !(u.abilitiesUsed ?? []).includes(TOUGH_GROT_ID) &&
      unitsWithin(scenario, u, rampager, SWALLOW_RANGE),
  );
  if (!ladz) return false;
  ladz.abilitiesUsed = [...(ladz.abilitiesUsed ?? []), TOUGH_GROT_ID];
  if (abilityRoll(ctx, player, 'A Tough Grot to Swallow') >= 2) {
    note(ctx, `A Tough Grot to Swallow: the Rampage ability of ${rampager.name} has no effect.`);
    return true;
  }
  loseGrot(ctx, ladz, 'Klutcha-grot');
  return false;
});

// ─── Gutrippaz ────────────────────────────────────────────────────────────────────

export const SCARE_TAKTIKZ_ID = 'f123-5770-3387-a197';

activated(
  {
    id: SCARE_TAKTIKZ_ID,
    name: 'Scare Taktikz',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    can: (scenario, state, unit) => foesFought(scenario, state, unit).length > 0,
    use: (ctx, unit) => {
      if (abilityRoll(ctx, unit.owner, 'Scare Taktikz') < 3) return;
      layTurn(ctx, unit, unit, SCARE_TAKTIKZ_ID, 'Scare Taktikz');
      note(ctx, `Scare Taktikz: non-Hero units have -1 to hit ${unit.name} this turn.`);
    },
  },
  {
    effectModifiers: (eff, { attacker, target }, scenario) =>
      target.id === eff.targetUnit && !has(scenario, attacker, HERO)
        ? [{ stat: 'hit', value: -1, source: 'Scare Taktikz' }]
        : [],
  },
);

// ─── Hobgrot Slittaz ──────────────────────────────────────────────────────────────

export const SCRAP_BANG_ID = 'c354-efa6-4436-3f28';

activated({
  id: SCRAP_BANG_ID,
  name: 'Scrap-bang',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt:
    'pick an enemy unit in combat with it: on a 3+, 1 mortal damage, and it can retreat unharmed.',
  targets: foesFought,
  use: (ctx, unit, target) => {
    if (abilityRoll(ctx, unit.owner, 'Scrap-bang') < 3) return;
    inflictMortalDamage(ctx, target, 1, 'Scrap-bang');
    slipAway(ctx, unit);
  },
});

// ─── Marshcrawla Sloggoth ─────────────────────────────────────────────────────────

export const ON_DA_MARCH_ID = 'dc87-5981-922e-94ac';
export const SLOGGOTH_REGENERATION_ID = 'c76d-54eb-1e64-fc7d';

passive(ON_DA_MARCH_ID, 'On da March', {
  auraGrants: (source, unit, scenario) =>
    has(scenario, unit, INFANTRY) && inAura(scenario, source, unit) ? { runAndCharge: true } : {},
});
regenerates(SLOGGOTH_REGENERATION_ID);

// ─── Man-skewer Boltboyz and Beast-skewer Killbow ─────────────────────────────────

export const MAN_SKEWER_ID = 'c563-5e53-cb13-50e8';
export const PICK_EM_OFF_IDS = ['f8a-df8a-b4fb-2217', 'dd15-94d4-b0fd-4888'] as const;
export const SKEWERING_BOLTS_ID = '277f-ed6-3f9b-1e19';
export const HASTY_SHOT = '4b9a-6273-7fd3-d981';
export const AIMED_SHOT = '219b-f3d4-9ae-acc6';
const BOLTS = 'Beast-skewer Bolts';

passive(MAN_SKEWER_ID, 'Man-skewer Crossbows');
registerExclusiveWeapons('Man-skewer Crossbows', [HASTY_SHOT, AIMED_SHOT]);

// "Your Shooting Phase", with no cost and no choice: it is always used (I1210).
for (const id of PICK_EM_OFF_IDS) {
  passive(id, "Pick 'Em Off", {
    kind: 'activated',
    offenceModifiers: (self, { mode }, _scenario, state) =>
      mode === 'shoot' &&
      state.phase === 'shooting' &&
      state.active === self.owner &&
      !self.moved &&
      !self.setUpThisTurn
        ? [{ stat: 'hit', value: 1, source: "Pick 'Em Off" }]
        : [],
  });
}

activated(
  {
    id: SKEWERING_BOLTS_ID,
    name: 'Skewering Bolts',
    phase: 'shooting',
    turn: 'your',
    limit: 'armyTurn',
    can: (scenario, state, unit) =>
      !unit.shot &&
      unitsOf(state, unit.owner === 0 ? 1 : 0).some(
        (e) => e.status === 'battlefield' && has(scenario, e, MONSTER),
      ),
    use: (ctx, unit) => layTurn(ctx, unit, unit, SKEWERING_BOLTS_ID, 'Skewering Bolts'),
  },
  {
    effectWeaponAgainst: (eff, { attacker, target, weapon }, scenario) =>
      attacker.id === eff.targetUnit && weapon.name === BOLTS && has(scenario, target, MONSTER)
        ? { ...weapon, damage: { n: 0, sides: 0, plus: 6 } }
        : undefined,
  },
);

// ─── Daggok's Stab-ladz and Da Kunnin' Krew ───────────────────────────────────────

export const ROAR_OF_KRAGNOS_ID = '07c7-4280-e92b-aa25';
export const EASY_MEAT_ID = 'de3b-3124-d09c-48ea';
export const DAGGOK_WARSCROLL = '5462-e249-ce89-3c82';
export const KREW_WARSCROLL = '7d2e-ce9a-1dd6-1aad';
/** Hurrk da Howla is the first model of Daggok's Stab-ladz. */
const HURRK = 0;

// Each model has a weapon of its own, printed once per model, in the same order.
for (const warscroll of [DAGGOK_WARSCROLL, KREW_WARSCROLL]) {
  registerModelWeapons(warscroll, (scenario, unit, weapon) => {
    const at = profileOf(scenario, unit).weapons.findIndex((w) => w.id === weapon.id);
    return at < 0 ? null : new Set([at]);
  });
}

activated(
  {
    id: ROAR_OF_KRAGNOS_ID,
    name: 'Roar of Kragnos',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    can: (_scenario, _state, unit) => unit.models[HURRK]!.alive,
    targets: foesFought,
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Roar of Kragnos') < 3) return;
      layTurn(ctx, unit, target, ROAR_OF_KRAGNOS_ID, 'Roar of Kragnos');
      note(ctx, `Roar of Kragnos: -1 Attacks for ${target.name}'s melee weapons this turn.`);
    },
  },
  {
    keepsModel: HURRK,
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.kind === 'melee' ? fewerAttacks(weapon, 1) : weapon,
  },
);

activated({
  id: EASY_MEAT_ID,
  name: 'Easy Meat',
  phase: 'hero',
  turn: 'enemy',
  limit: 'armyTurn',
  targets: (scenario, state, unit) =>
    foesFought(scenario, state, unit).filter((e) => profileOf(scenario, e).health <= 3),
  use: (ctx, unit, target) => {
    const roll = abilityRoll(ctx, unit.owner, 'Easy Meat');
    if (roll >= 2 * profileOf(ctx.scenario, target).health) slayOneModel(ctx, target, 'Easy Meat');
  },
});
