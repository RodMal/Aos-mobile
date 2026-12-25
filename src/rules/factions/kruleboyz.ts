/**
 * Kruleboyz: the battle traits (Dirty Tricks), the Skaregob Totem's stare, the battle formations and
 * the enhancements. Readings are I1200 onward (`docs/rulings/I1200-I1249.md`).
 */
import type { Weapon } from '../../data/profile.js';
import { controlOf, getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { isUnlimited, resolveSpellOrSummon, spellTargets } from '../../engine/abilities/magic.js';
import { rollD3, type Ctx } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { terrainFeatures, whollyWithinFeature } from '../../engine/overgrowth.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  enemiesInCombat,
  inCombat,
  profileOf,
  unitFootprints,
  unitsOf,
  unitsWithin,
} from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import {
  armyHas,
  carriers,
  isWarscroll,
  isWizard,
  layTurn,
  markUsedThisTurn,
  moveDistance,
  pushMove,
  translocate,
  usedThisTurn,
} from './factionCore.js';
import { has, isArmyUnit, isCompanion, lay, note } from './khazaliteCore.js';
import { abilityRoll, foesNear } from './khazaliteWarscrolls.js';
import {
  activated,
  ANSWERS,
  ask,
  askUnits,
  BOLTBOYZ_WARSCROLL,
  HERO,
  HOOKS,
  INFANTRY,
  inAura,
  isKrewInfantry,
  isKruleboy,
  isTricked,
  KILLBOW_WARSCROLL,
  krewUnits,
  krewWith,
  KRULEBOYZ,
  KRULEBOYZ_CORE,
  KRULEBOYZ_EXTENSION,
  TOTEM_WARSCROLL,
  type KruleboyzState,
  passive,
  readState,
  spokesman,
  standing,
  stateOf,
  STRIKES_LAST,
  trickRoll,
} from './kruleboyzCore.js';
import { addKragnos, addShoutyBoss, pushRampage } from './warclans.js';
import { byPoints, withWeaponAbility } from './nighthaunt.js';

const AURA = 12;

/** The enemy units in combat with `unit`, the most points first. */
export const foesFought = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(scenario, enemiesInCombat(scenario, state, unit));

/** Enemy units in combat with any friendly Kruleboyz unit. */
const foesOfKrew = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] => {
  const ids = new Set(
    krewUnits(scenario, state, player).flatMap((u) =>
      enemiesInCombat(scenario, state, u).map((e) => e.id),
    ),
  );
  return byPoints(
    scenario,
    [...ids].map((id) => state.units[id]!),
  );
};

/** A RAMPAGE ability of a Kruleboyz unit (see `pushRampage`). */
export function rampage(
  def: Parameters<typeof pushRampage<KruleboyzState>>[1],
  extra: Parameters<typeof passive>[2] = {},
): void {
  passive(def.id, def.name, { kind: 'activated', ...extra });
  pushRampage(KRULEBOYZ_CORE, def);
}

addKragnos(KRULEBOYZ_CORE);
export const MAN_DA_TOWER_ID = 'c634-841d-23aa-0f5e';
export const UP_WE_GO_ID = '3217-c0c2-95d5-ce9b';
export const IM_OFF_ID = 'e0d9-25bd-1253-3468';
addShoutyBoss(KRULEBOYZ_CORE, {
  warscroll: TOTEM_WARSCROLL,
  terrain: 'Skaregob Totem',
  keyword: KRULEBOYZ,
  man: { id: MAN_DA_TOWER_ID, name: 'Man da Tower!' },
  up: UP_WE_GO_ID,
  off: IM_OFF_ID,
});

/** Lets `unit` retreat now without mortal damage, "as if it were your movement phase". */
export function slipAway(ctx: Ctx, unit: UnitState): void {
  if (unit.status !== 'battlefield' || !inCombat(ctx.scenario, ctx.s, unit)) return;
  const grants = unitGrants(ctx.scenario, ctx.s, unit);
  if (grants.cannotRetreat || grants.cannotMove) return;
  pushMove(ctx, unit, moveDistance(ctx, unit), { reason: 'retreat', noRetreatDamage: true });
}

// ─── Battle traits: Dirty Tricks ──────────────────────────────────────────────────

export const DIRTY_TRICKS_ID = 'ea37-80a7-5d13-d70f';
export const VENOM_WEAPONS_ID = 'd85b-8581-433c-efdf';
export const LETHAL_SURPRISE_ID = '776e-e29d-64b8-2aa1';
export const SNEAKY_SNEAKIN_ID = '5ffc-eff8-8d98-90bc';
export const NOISY_RACKET_ID = 'c77c-69ee-70f7-22e1';
export const DED_SNEAKY_ID = '5702-b33-7b98-e166';
const VENOM_CRIT = 5;
const SNEAKIN_MODELS = 10;
const SNEAKIN_REACH = 3;
const SET_UP_GAP = 9;

passive(DIRTY_TRICKS_ID, 'Dirty Tricks');

activated(
  {
    id: VENOM_WEAPONS_ID,
    name: 'Venom-encrusted Weapons',
    phase: 'hero',
    turn: 'any',
    limit: 'armyTurn',
    users: spokesman,
    targets: (scenario, state, unit) =>
      byPoints(scenario, krewWith(scenario, state, unit.owner, INFANTRY)),
    use: (ctx, unit, target) => {
      if (!trickRoll(ctx, unit.owner, 'Venom-encrusted Weapons', target)) return;
      lay(ctx, unit, target.id, VENOM_WEAPONS_ID, 'Venom-encrusted Weapons', 'startOfNextTurn');
      note(ctx, `Venom-encrusted Weapons: ${target.name} scores critical hits on 5+.`);
    },
  },
  {
    effectCritOn: (eff, { attacker, weapon }) =>
      attacker.id === eff.targetUnit && !isCompanion(weapon) ? VENOM_CRIT : undefined,
  },
);

activated(
  {
    id: LETHAL_SURPRISE_ID,
    name: 'Lethal Surprise',
    phase: 'charge',
    turn: 'any',
    limit: 'armyTurn',
    users: spokesman,
    targets: (scenario, state, unit) =>
      foesOfKrew(scenario, state, unit.owner).filter((e) => e.charged),
    use: (ctx, unit, target) => {
      if (!trickRoll(ctx, unit.owner, 'Lethal Surprise', target)) return;
      layTurn(ctx, unit, target, LETHAL_SURPRISE_ID, 'Lethal Surprise');
      note(ctx, `Lethal Surprise: no Charge (+1 Damage) for ${target.name} this turn.`);
      const n = rollD3(ctx, unit.owner, 'Lethal Surprise');
      inflictMortalDamage(ctx, target, n, 'Lethal Surprise');
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.abilities.some((a) => a.t === 'chargeDamage')
        ? { ...weapon, abilities: weapon.abilities.filter((a) => a.t !== 'chargeDamage') }
        : weapon,
  },
);

const SECOND_SNEAK = `${SNEAKY_SNEAKIN_ID}:2`;

activated({
  id: SNEAKY_SNEAKIN_ID,
  name: "Sneaky Sneakin'",
  phase: 'hero',
  turn: 'any',
  limit: 'armyTurn',
  users: spokesman,
  targets: (scenario, state, unit) =>
    byPoints(
      scenario,
      krewWith(scenario, state, unit.owner, INFANTRY).filter(
        (u) =>
          aliveIndices(u).length <= SNEAKIN_MODELS &&
          !u.aboard &&
          !inCombat(scenario, state, u) &&
          !isTricked(state, u) &&
          !unitGrants(scenario, state, u).cannotBeSetUpElsewhere,
      ),
    ),
  use: (ctx, unit, target) => {
    const { s } = ctx;
    // Ded Sneaky: it can be used once more this turn.
    if (
      armyHas(ctx.scenario, unit.owner, DED_SNEAKY_ID) &&
      !usedThisTurn(s, unit.owner, SECOND_SNEAK)
    ) {
      const p = s.players[unit.owner];
      p.usedOncePerTurn = (p.usedOncePerTurn ?? []).filter((id) => id !== SNEAKY_SNEAKIN_ID);
      markUsedThisTurn(s, unit.owner, SECOND_SNEAK);
    }
    if (!trickRoll(ctx, unit.owner, "Sneaky Sneakin'", target)) return;
    s.stack.push({
      t: 'place',
      unit: target.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: SET_UP_GAP,
      relocate: { kind: 'frosts', reach: SNEAKIN_REACH },
    });
  },
});

activated({
  id: NOISY_RACKET_ID,
  name: 'Noisy Racket',
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  users: spokesman,
  targets: (scenario, state, unit) => foesOfKrew(scenario, state, unit.owner),
  use: (ctx, unit, target) => {
    if (!trickRoll(ctx, unit.owner, 'Noisy Racket', target)) return;
    layTurn(ctx, unit, target, STRIKES_LAST, 'Noisy Racket (Strike-last)');
    note(ctx, `Noisy Racket: ${target.name} has Strike-last this turn.`);
  },
});

// ─── Faction terrain ──────────────────────────────────────────────────────────────

export const SINISTER_STARE_ID = '912f-1155-0af4-2a0b';

// The +1 is in `trickRoll`; the Shouty Boss itself is in `warclans.ts`.
passive(SINISTER_STARE_ID, 'Sinister Stare');

// ─── Battle formations ────────────────────────────────────────────────────────────

export const MEANEST_BEASTS_ID = 'b92a-887c-cad2-e41f';
export const SWAMP_SHROUD_ID = 'c8cf-f1c4-ebc8-3999';
export const FAR_KILLA_BOLTS_ID = '91d7-bba-41e8-de66';
const SHROUD_TERRAIN = 3;
const SHROUD_SIGHT = 12;
const BOLT_UNITS = 3;
const BOLT_RANGE = 3;

// It works through Sneaky Sneakin' above.
passive(DED_SNEAKY_ID, 'Ded Sneaky');

standing(MEANEST_BEASTS_ID, 'Meanest Beasts', {
  effectWeaponFor: (eff, unit, weapon, scenario) =>
    unit.owner === eff.owner && isCompanion(weapon) && isKruleboy(scenario, unit)
      ? withWeaponAbility(weapon, { t: 'crit2Hits' })
      : weapon,
});

standing(SWAMP_SHROUD_ID, 'Swamp Shroud', {
  effectAuraHidesUnit: (eff, attacker, target, scenario, state) =>
    attacker.owner !== eff.owner &&
    target.owner === eff.owner &&
    isKruleboy(scenario, target) &&
    !unitsWithin(scenario, attacker, target, SHROUD_SIGHT) &&
    terrainFeatures(scenario, state).some((f) =>
      whollyWithinFeature(scenario, f, unitFootprints(scenario, target), SHROUD_TERRAIN),
    ),
});

const archers = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  byPoints(
    scenario,
    krewUnits(scenario, state, player).filter(
      (u) =>
        isWarscroll(scenario, u, BOLTBOYZ_WARSCROLL) || isWarscroll(scenario, u, KILLBOW_WARSCROLL),
    ),
  );

activated(
  {
    id: FAR_KILLA_BOLTS_ID,
    name: 'Far-killa Bolts',
    phase: 'shooting',
    turn: 'your',
    limit: 'armyTurn',
    users: (scenario, state, player) =>
      armyHas(scenario, player, FAR_KILLA_BOLTS_ID)
        ? archers(scenario, state, player).slice(0, 1)
        : [],
    use: (ctx, unit) => {
      const units = archers(ctx.scenario, ctx.s, unit.owner);
      if (units.length <= BOLT_UNITS) return lengthen(ctx, unit, units);
      askUnits(
        ctx,
        unit.owner,
        FAR_KILLA_BOLTS_ID,
        'Far-killa Bolts',
        `Pick up to ${BOLT_UNITS} units: +${BOLT_RANGE}" Range for their ranged weapons this turn.`,
        units,
        { min: 1, max: BOLT_UNITS },
        { unit: unit.id },
      );
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.kind === 'ranged'
        ? { ...weapon, range: weapon.range + BOLT_RANGE }
        : weapon,
  },
);
function lengthen(ctx: Ctx, unit: UnitState, units: readonly UnitState[]): void {
  for (const u of units) layTurn(ctx, unit, u, FAR_KILLA_BOLTS_ID, 'Far-killa Bolts');
  note(ctx, `Far-killa Bolts: +${BOLT_RANGE}" Range for ${units.map((u) => u.name).join(', ')}.`);
}
ANSWERS.set(FAR_KILLA_BOLTS_ID, (ctx, _player, ids, data) =>
  lengthen(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    ids.map((id) => ctx.s.units[id]!),
  ),
);

// ─── Heroic traits ────────────────────────────────────────────────────────────────

export const SLIPPERY_SKUMBAG_ID = 'afbd-a16a-b92c-e487';
export const EGOMANIAK_ID = '998a-1108-d792-10ae';
export const BACKSTABBA_ID = '7b8a-e08e-4c28-a277';
const EGO_WARD = 4;

activated({
  id: SLIPPERY_SKUMBAG_ID,
  name: 'Slippery Skumbag',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  can: (scenario, state, unit) => inCombat(scenario, state, unit),
  use: (ctx, unit) => {
    if (abilityRoll(ctx, unit.owner, 'Slippery Skumbag') >= 3) slipAway(ctx, unit);
  },
});

/** The friendly non-Hero Infantry units whose combat range `unit` is within. */
export const underlings = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  unit.status === 'battlefield'
    ? unitsOf(state, unit.owner).filter(
        (u) =>
          u.id !== unit.id &&
          isKrewInfantry(scenario, u) &&
          !has(scenario, u, HERO) &&
          unitsWithin(scenario, u, unit, COMBAT_RANGE),
      )
    : [];

passive(EGOMANIAK_ID, 'Egomaniak', {
  passiveGrants: (unit, scenario, state) =>
    underlings(scenario, state, unit).length > 0 ? { ward: EGO_WARD } : {},
  onWardsSaved: (ctx, unit, saved) => {
    if (underlings(ctx.scenario, ctx.s, unit).length === 0) return;
    const st = stateOf(ctx.s, unit.owner);
    st.ego = { ...st.ego, [unit.id]: (st.ego?.[unit.id] ?? 0) + saved };
  },
});
/** Once the damage is allocated: 1 point each, on the unit with the most health left (as I541). */
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  const waiting = readState(s, player).ego;
  if (!waiting) return;
  delete stateOf(s, player).ego;
  const left = (u: UnitState): number =>
    aliveIndices(u).length * profileOf(scenario, u).health - u.damage;
  for (const [id, points] of Object.entries(waiting)) {
    for (let i = 0; i < points; i++) {
      const [pick] = underlings(scenario, s, s.units[id]!).sort((a, b) => left(b) - left(a));
      if (!pick) break;
      note(ctx, `Egomaniak: 1 damage point on ${pick.name}.`);
      inflictMortalDamage(ctx, pick, 1, 'Egomaniak', { immediate: true, noWard: true });
    }
  }
});

/** The friendly Kruleboyz units in combat with `enemy`. */
const attackersOf = (scenario: Scenario, state: GameState, player: PlayerId, enemy: UnitState) =>
  krewUnits(scenario, state, player).filter((u) =>
    enemiesInCombat(scenario, state, u).some((e) => e.id === enemy.id),
  );

activated({
  id: BACKSTABBA_ID,
  name: 'Backstabba',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'pick an enemy Hero to inflict D3 mortal damage on, and 1 more for each extra unit.',
  targets: (scenario, state, unit) =>
    foesFought(scenario, state, unit).filter(
      (e) => has(scenario, e, HERO) && attackersOf(scenario, state, unit.owner, e).length >= 2,
    ),
  use: (ctx, unit, target) => {
    const more = attackersOf(ctx.scenario, ctx.s, unit.owner, target).length - 2;
    const n = rollD3(ctx, unit.owner, 'Backstabba') + more;
    inflictMortalDamage(ctx, target, n, 'Backstabba');
  },
});

// ─── Artefacts of power ───────────────────────────────────────────────────────────

export const TATTERMASK_ID = 'e6b4-66e7-8f29-7f3f';
export const SPELL_IN_A_RATTLE_ID = '6ed3-490a-1e11-6145';
export const WOGGLY_BOGSTIKK_ID = 'cee2-932d-6543-6091';
export const SWAMP_STAFF_ID = '1e3d-eb5d-76f1-abcc';
export const EYE_PEBBLE_ID = 'd304-7a7a-aac2-c1a3';
export const EYE_BITER_ASH_ID = 'dc45-4c14-ecee-474c';
const RATTLE_ROLL = 9;
const RATTLE_SPELL_KEY = 'kbRattle';
const RATTLE_TARGET_KEY = 'kbRattleTarget';

passive(TATTERMASK_ID, 'Tattermask', { passiveGrants: () => ({ unmodifiedHitsFailUpTo: 3 }) });

/** The spells of the army's lore that can be cast from the rattle now, each with its targets. */
const rattleSpells = (scenario: Scenario, state: GameState, unit: UnitState) =>
  (scenario.armies[unit.owner].spellLore?.abilities ?? []).flatMap((a) => {
    const def = getAbility(a.id);
    if (def?.kind !== 'spell') return [];
    const cast = (state.players[unit.owner].spellsAttempted ?? []).includes(a.id);
    if (cast && !isUnlimited(scenario, unit, def)) return [];
    const targets = byPoints(scenario, spellTargets(scenario, state, unit, def));
    return targets.length > 0 ? [{ def, targets }] : [];
  });

activated({
  id: SPELL_IN_A_RATTLE_ID,
  name: 'Spell in a Rattle',
  phase: 'hero',
  turn: 'any',
  limit: 'armyBattle',
  can: (scenario, state, unit) => rattleSpells(scenario, state, unit).length > 0,
  use: (ctx, unit) => {
    const spells = rattleSpells(ctx.scenario, ctx.s, unit);
    ask(ctx, unit.owner, RATTLE_SPELL_KEY, {
      title: 'Spell in a Rattle',
      prompt: 'Pick the spell to cast: its casting roll is 9, and it cannot be unbound.',
      options: spells.map(({ def }) => ({ id: def.id, label: def.name })),
      min: 1,
      max: 1,
      defaults: [spells[0]!.def.id],
      data: { unit: unit.id },
    });
  },
});
ANSWERS.set(RATTLE_SPELL_KEY, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const spell = rattleSpells(ctx.scenario, ctx.s, unit).find((x) => x.def.id === ids[0]);
  if (!spell) return;
  askUnits(
    ctx,
    player,
    RATTLE_TARGET_KEY,
    'Spell in a Rattle',
    `Pick the target of ${spell.def.name}.`,
    spell.targets,
    { min: 1, max: 1 },
    { unit: unit.id, spell: spell.def.id },
  );
});
ANSWERS.set(RATTLE_TARGET_KEY, (ctx, player, ids, data) => {
  const { s } = ctx;
  const unit = s.units[String(data['unit'])]!;
  const def = getAbility(String(data['spell']))!;
  if (!isUnlimited(ctx.scenario, unit, def)) {
    const p = s.players[player];
    p.spellsAttempted = [...(p.spellsAttempted ?? []), def.id];
  }
  note(ctx, `Spell in a Rattle: ${unit.name} casts ${def.name} on a 9.`);
  resolveSpellOrSummon(ctx, unit, def, s.units[ids[0]!], RATTLE_ROLL);
});

activated({
  id: WOGGLY_BOGSTIKK_ID,
  name: 'Woggly Bogstikk',
  phase: 'hero',
  turn: 'your',
  limit: 'unitTurn',
  targets: (scenario, state, unit) =>
    byPoints(
      scenario,
      foesNear(scenario, state, unit, AURA, (e) => isArmyUnit(scenario, e)),
    ),
  use: (ctx, unit, target) => {
    const roll = abilityRoll(ctx, unit.owner, 'Woggly Bogstikk');
    if (roll > controlOf(ctx.scenario, ctx.s, target)) {
      inflictMortalDamage(ctx, target, roll, 'Woggly Bogstikk');
    }
  },
});

passive(SWAMP_STAFF_ID, 'Swamp Staff', {
  unbindLevel: (unit, scenario) => (isWizard(scenario, unit) ? 0 : 1),
  enhancesProfile: (profile) =>
    profile.wizard > 0 ? { ...profile, wizard: profile.wizard + 1 } : profile,
});

activated(
  {
    id: EYE_BITER_ASH_ID,
    name: 'Eye-biter Ash',
    phase: 'combat',
    turn: 'any',
    limit: 'armyBattle',
    targets: foesFought,
    use: (ctx, unit, target) => {
      layTurn(ctx, unit, target, EYE_BITER_ASH_ID, 'Eye-biter Ash');
      note(ctx, `Eye-biter Ash: -1 to ${target.name}'s hit and wound rolls this turn.`);
    },
  },
  {
    effectModifiers: (eff, { attacker }) =>
      attacker.id === eff.targetUnit
        ? [
            { stat: 'hit', value: -1, source: 'Eye-biter Ash' },
            { stat: 'wound', value: -1, source: 'Eye-biter Ash' },
          ]
        : [],
  },
);

// ─── Mork's Eye Pebble ───

const PEBBLE_WARD = 5;
const pebbleKey = `army:${EYE_PEBBLE_ID}`;

passive(EYE_PEBBLE_ID, "Mork's Eye Pebble", {
  kind: 'activated',
  effectAuraGrants: (eff, unit, scenario, state) =>
    inAura(scenario, state.units[eff.sourceUnit]!, unit) ? { ward: PEBBLE_WARD } : {},
});
KRULEBOYZ_EXTENSION.enemyAttackOptions = (scenario, state, attacker) => {
  const player = attacker.owner === 0 ? 1 : 0;
  if ((state.players[player].usedOncePerBattle ?? []).includes(pebbleKey)) return [];
  return carriers(scenario, state, player, EYE_PEBBLE_ID).map((u) => ({
    ability: 'pack',
    abilityId: EYE_PEBBLE_ID,
    name: "Mork's Eye Pebble",
    unit: u.id,
    cost: 0,
  }));
};
const useOthers = KRULEBOYZ_EXTENSION.useAbility!.bind(KRULEBOYZ_EXTENSION);
KRULEBOYZ_EXTENSION.useAbility = (ctx, action) => {
  if (action.abilityId !== EYE_PEBBLE_ID) return useOthers(ctx, action);
  const unit = ctx.s.units[action.unit]!;
  const p = ctx.s.players[unit.owner];
  p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), pebbleKey];
  layTurn(ctx, unit, unit, EYE_PEBBLE_ID, "Mork's Eye Pebble");
  note(ctx, `Mork's Eye Pebble: Ward (5+) for Kruleboyz near ${unit.name} this turn.`);
  return true;
};

// ─── Monstrous traits ─────────────────────────────────────────────────────────────

export const SLY_UN_ID = '712b-9ebc-431b-b599';
export const QUICK_UN_ID = '63ba-5003-8264-ceb7';
export const SPITTIN_UN_ID = 'fdf0-6411-14ee-af20';

activated({
  id: SLY_UN_ID,
  name: "Sly 'Un",
  phase: 'end',
  turn: 'any',
  limit: 'armyBattle',
  prompt: 'set it up again more than 9" from all enemy units? Once per battle.',
  can: (scenario, state, unit) => !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere,
  use: (ctx, unit) => translocate(ctx, unit),
});

const fury = (state: GameState, unit: UnitState): number =>
  state.players[unit.owner].furyLevel ?? 0;

passive(QUICK_UN_ID, "Quick 'Un", {
  passiveGrants: (unit, _scenario, state) => {
    const n = Math.ceil(fury(state, unit) / 2);
    return n > 0 ? { runRollModifier: n, chargeRollModifier: n } : {};
  },
});

/** The weapon the trait arms the unit with; its Attacks are the army's fury level. */
export const CAUSTIC_SALIVA: Weapon = {
  id: SPITTIN_UN_ID,
  name: 'Caustic Saliva',
  kind: 'ranged',
  range: 12,
  attacks: { n: 0, sides: 0, plus: 0 },
  hit: 4,
  wound: 3,
  rend: 2,
  damage: { n: 1, sides: 3, plus: 0 },
  abilities: [],
  abilityText: [],
};
standing(SPITTIN_UN_ID, "Spittin' 'Un", {
  enhancesProfile: (profile) => ({ ...profile, weapons: [...profile.weapons, CAUSTIC_SALIVA] }),
  effectWeaponFor: (eff, unit, weapon, _scenario, state) =>
    unit.owner === eff.owner && weapon.id === SPITTIN_UN_ID
      ? { ...weapon, attacks: { n: 0, sides: 0, plus: fury(state, unit) } }
      : weapon,
});
