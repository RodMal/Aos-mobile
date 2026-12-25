/**
 * Kruleboyz: the Heroes' warscrolls. Readings are I1200 onward (`docs/rulings/I1200-I1249.md`).
 */
import { registerAbility, unitGrants } from '../../engine/abilities/effects.js';
import { rollD3, rollD6, type Ctx } from '../../engine/ctx.js';
import { destroyUnit, healUnit, inflictMortalDamage, slayOneModel } from '../../engine/damage.js';
import { rawEligibleFighters } from '../../engine/eligibility.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  currentPlacement,
  enemiesInCombat,
  enemiesWithin,
  footprintsWithin,
  opponent,
  profileOf,
  shiftPlacement,
  unitBounds,
  unitFootprints,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import { checkPlacement } from '../../engine/decisions.js';
import { edgeStrips } from '../../engine/movement.js';
import type { GameState, Placement, Scenario, UnitState } from '../../engine/types.js';
import { footprintInsidePolygon } from '../../geom/index.js';
import { contestedObjective } from '../core/objectives.js';
import {
  carriers,
  isWarscroll,
  layTurn,
  markUsedThisTurn,
  pushMove,
  usedThisTurn,
} from './factionCore.js';
import {
  has,
  hasRage,
  isArmyUnit,
  isCompanion,
  lay,
  note,
  plusAttacks,
  spendRage,
} from './khazaliteCore.js';
import { abilityRoll, battleDamaged, fightNow, part } from './khazaliteWarscrolls.js';
import { mortalOn } from './idoneth.js';
import { foesFought, rampage } from './kruleboyz.js';
import {
  activated,
  ANSWERS,
  ask,
  askUnits,
  auraUnits,
  chargeRollOf,
  damagedBy,
  DEPLOYMENT,
  FIGHT_DECLARED,
  FIGHT_DONE,
  GUTRIPPAZ_WARSCROLL,
  hasGrot,
  HERO,
  HOOKS,
  inAura,
  INFANTRY,
  isKrewInfantry,
  isKruleboy,
  krewUnits,
  loseGrot,
  MONSTER,
  oncePerBattle,
  passive,
  readState,
  SLITTAZ_WARSCROLL,
  standing,
  stateOf,
  turnNumber,
} from './kruleboyzCore.js';
import { byPoints, critMortal, isOwnMelee } from './nighthaunt.js';

const AURA = 12;

/** Slays 1 model of `target` when a roll is over its Health characteristic. */
function snatchModel(ctx: Ctx, unit: UnitState, target: UnitState, name: string): void {
  if (abilityRoll(ctx, unit.owner, name) > profileOf(ctx.scenario, target).health) {
    slayOneModel(ctx, target, name);
  }
}

// ─── Heroes a unit fights straight after ──────────────────────────────────────────

export const KOMPANY_TAKTIKZ_ID = 'f234-2bbf-4307-20f9';
export const JUMP_EM_ID = '5a7b-b023-56e6-373a';
const FOLLOW_KEY = 'kbFollow';

interface Follow {
  id: string;
  name: string;
  next: readonly string[];
  /** What the unit gets for the rest of the turn, in words and as an effect. */
  text: string;
  effect: string;
  oncePerTurn?: true;
}
const FOLLOWS: Follow[] = [];
function followedBy(def: Follow): void {
  passive(def.id, def.name, { kind: 'activated' });
  FOLLOWS.push(def);
}

followedBy({
  id: KOMPANY_TAKTIKZ_ID,
  name: 'Kompany Taktikz',
  next: [SLITTAZ_WARSCROLL],
  text: '+1 to wound',
  effect: part(KOMPANY_TAKTIKZ_ID, 'follow', 'Kompany Taktikz', {
    effectModifiers: (eff, { attacker }) =>
      attacker.id === eff.targetUnit
        ? [{ stat: 'wound', value: 1, source: 'Kompany Taktikz' }]
        : [],
  }),
});
followedBy({
  id: JUMP_EM_ID,
  name: "Jump 'Em, Ladz, Or Else!",
  next: [GUTRIPPAZ_WARSCROLL, SLITTAZ_WARSCROLL],
  text: '+1 Attacks for its melee weapons',
  effect: part(JUMP_EM_ID, 'follow', "Jump 'Em, Ladz, Or Else!", {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && isOwnMelee(weapon) ? plusAttacks(weapon, 1) : weapon,
  }),
  oncePerTurn: true,
});

FIGHT_DECLARED.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  const abilities = profileOf(scenario, unit).abilities.map((a) => a.id);
  const follow = FOLLOWS.find((f) => abilities.includes(f.id));
  if (!follow || (follow.oncePerTurn && usedThisTurn(s, player, follow.id))) return;
  const units = byPoints(
    scenario,
    rawEligibleFighters(scenario, s, player).filter(
      (u) =>
        u.id !== unit.id &&
        !u.fought &&
        follow.next.some((id) => isWarscroll(scenario, u, id)) &&
        unitsWithin(scenario, unit, u, COMBAT_RANGE),
    ),
  );
  if (units.length === 0) return;
  askUnits(
    ctx,
    player,
    FOLLOW_KEY,
    follow.name,
    `Pick a unit to fight straight after ${unit.name}, with ${follow.text} this turn.`,
    units,
    { min: 0, max: 1 },
    { after: unit.id, ability: follow.id },
  );
});
ANSWERS.set(FOLLOW_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  const def = FOLLOWS.find((f) => f.id === data['ability'])!;
  if (def.oncePerTurn) markUsedThisTurn(ctx.s, player, def.id);
  stateOf(ctx.s, player).follow = {
    after: String(data['after']),
    next: ids[0],
    effect: def.effect,
    name: def.name,
  };
  note(ctx, `${def.name}: ${ctx.s.units[ids[0]]!.name} will fight next.`);
});
FIGHT_DONE.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  const pair = readState(s, player).follow;
  if (pair?.after !== unit.id) return;
  delete stateOf(s, player).follow;
  const next = s.units[pair.next]!;
  if (next.fought || !rawEligibleFighters(scenario, s, player).some((u) => u.id === next.id)) {
    return;
  }
  layTurn(ctx, unit, next, pair.effect, pair.name);
  note(ctx, `${pair.name}: ${next.name} fights next.`);
  fightNow(ctx, next);
});

// ─── Killaboss with Stab-grot ─────────────────────────────────────────────────────

export const KEEP_EM_IN_LINE_ID = '7a89-1ae3-bc61-18af';
export const UNLEASH_ID = '16be-7a64-3d36-29ad';
export const STAB_GROT_ID = '68ce-eda-1202-2c09';
const SHIV = "Stab-grot's Shiv";

// A reaction with no cost and no choice worth asking about: it is always used.
standing(KEEP_EM_IN_LINE_ID, "Keep 'Em in Line", {
  effectModifiers: (eff, { attacker, mode, allOutAttack }, scenario, state) =>
    allOutAttack &&
    mode === 'fight' &&
    attacker.owner === eff.owner &&
    isKrewInfantry(scenario, attacker) &&
    carriers(scenario, state, eff.owner, KEEP_EM_IN_LINE_ID).some((boss) =>
      unitWhollyWithin(scenario, attacker, boss, AURA),
    )
      ? [{ stat: 'wound', value: 1, source: "Keep 'Em in Line" }]
      : [],
});

passive(STAB_GROT_ID, 'Stab-grot', {
  weaponFor: (unit, weapon, _scenario, state) =>
    weapon.name === SHIV && !hasGrot(state, unit)
      ? { ...weapon, attacks: { n: 0, sides: 0, plus: 0 } }
      : weapon,
});

const UNLEASHED = part(UNLEASH_ID, 'ward', 'Unleash the Stab-grot!', {
  effectGrants: () => ({ ward: 5 }),
});
const WARD_CHOICE = 'ward';
oncePerBattle({
  id: UNLEASH_ID,
  name: 'Unleash the Stab-grot!',
  phase: 'combat',
  turn: 'any',
  can: (_scenario, state, unit) => hasGrot(state, unit),
  use: (ctx, unit) => {
    const foes = foesFought(ctx.scenario, ctx.s, unit);
    ask(ctx, unit.owner, UNLEASH_ID, {
      title: 'Unleash the Stab-grot!',
      prompt: 'Pick an enemy unit for D3 mortal damage, or Ward (5+) this turn. The grot is lost.',
      options: [
        ...foes.map((e) => ({ id: e.id, label: `D3 mortal damage: ${e.name}` })),
        { id: WARD_CHOICE, label: `Ward (5+) for ${unit.name}` },
      ],
      min: 1,
      max: 1,
      defaults: [foes[0]?.id ?? WARD_CHOICE],
      data: { unit: unit.id },
    });
  },
});
ANSWERS.set(UNLEASH_ID, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  loseGrot(ctx, unit, 'Stab-grot');
  if (ids[0] === WARD_CHOICE) {
    layTurn(ctx, unit, unit, UNLEASHED, 'Unleash the Stab-grot! (Ward 5+)');
    return;
  }
  const n = rollD3(ctx, player, 'Unleash the Stab-grot!');
  inflictMortalDamage(ctx, ctx.s.units[ids[0]!]!, n, 'Unleash the Stab-grot!');
});

// ─── Killaboss with Stab-grot (Scourge of Aqshy) ──────────────────────────────────

export const KEEP_STABBIN_ID = '97ed-b5da-5648-b006';

activated({
  id: KEEP_STABBIN_ID,
  name: "Just Keep Stabbin'",
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  can: (_scenario, state, unit) => (state.players[unit.owner].furyLevel ?? 0) > 0,
  targets: foesFought,
  use: (ctx, unit, target) => {
    const data = { unit: unit.id, target: target.id };
    if (!hasRage(ctx.s, unit.owner)) return stab(ctx, data, false);
    ask(ctx, unit.owner, KEEP_STABBIN_ID, {
      title: "Just Keep Stabbin'",
      prompt: 'Spend 1 rage dice so that each dice hurts on 2+ instead of 3+?',
      options: [{ id: 'spend', label: 'Spend 1 rage dice' }],
      min: 0,
      max: 1,
      defaults: [],
      data,
    });
  },
});
function stab(ctx: Ctx, data: Readonly<Record<string, unknown>>, spend: boolean): void {
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  if (spend) spendRage(ctx, unit.owner, "Just Keep Stabbin'");
  const dice = ctx.s.players[unit.owner].furyLevel ?? 0;
  mortalOn(ctx, unit, target, "Just Keep Stabbin'", dice, spend ? 2 : 3);
}
ANSWERS.set(KEEP_STABBIN_ID, (ctx, _player, ids, data) => stab(ctx, data, ids.length > 0));

// ─── Hobgrot Slittaboss ───────────────────────────────────────────────────────────

export const TOXIC_STASH_ID = '4eff-2023-8e44-9886';

oncePerBattle({
  id: TOXIC_STASH_ID,
  name: 'Toxic Stash',
  phase: 'combat',
  turn: 'any',
  targets: (scenario, state, unit) =>
    foesFought(scenario, state, unit).filter((e) => has(scenario, e, INFANTRY, HERO)),
  use: (ctx, unit, target) => {
    const dice = [rollD6(ctx), rollD6(ctx)];
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Toxic Stash', dice });
    if (dice[0]! + dice[1]! > profileOf(ctx.scenario, target).health) {
      destroyUnit(ctx, target, 'Toxic Stash');
    }
  },
});

// ─── Murknob with Belcha-banna ────────────────────────────────────────────────────

export const POWER_OF_KRAGNOS_ID = 'e6a7-d54f-3591-683e';
export const MIRE_DRAKES_ID = '7c4e-3496-5fcb-7b90';

passive(POWER_OF_KRAGNOS_ID, 'Power of Kragnos', {
  auraGrants: (source, unit, scenario) => (inAura(scenario, source, unit) ? { ward: 6 } : {}),
});

activated({
  id: MIRE_DRAKES_ID,
  name: 'Breath of the Mire-drakes',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  can: (scenario, state, unit) => foesFought(scenario, state, unit).length > 0,
  use: (ctx, unit) => {
    const name = 'Breath of the Mire-drakes';
    for (const target of foesFought(ctx.scenario, ctx.s, unit)) {
      const roll = abilityRoll(ctx, unit.owner, `${name}: ${target.name}`);
      if (roll === 1) continue;
      inflictMortalDamage(ctx, target, roll === 6 ? rollD3(ctx, unit.owner, name) : 1, name);
    }
  },
});

// ─── Breaka-boss on Mirebrute Troggoth ────────────────────────────────────────────

export const TEAR_LIMB_ID = 'd00e-94c4-5a1d-1f0b';
export const BREAKA_HARNESS_ID = '31be-22a2-7fc7-fd49';
export const TROGGOTH_REGENERATION_ID = 'a8eb-326-e2dc-155c';
const CLUBS = "Mirebrute's Clubs";
const TEAR_RANGE = 1;

rampage({
  id: TEAR_LIMB_ID,
  name: 'Tear Limb From Limb',
  phase: 'end',
  turn: 'any',
  prompt: 'pick an enemy Infantry unit: a roll over its Health slays 1 model.',
  targets: (scenario, state, unit) =>
    enemiesWithin(scenario, state, unit, TEAR_RANGE)
      .filter((e) => isArmyUnit(scenario, e) && has(scenario, e, INFANTRY))
      // The model worth the most that the roll can slay.
      .sort((a, b) => tearValue(scenario, b) - tearValue(scenario, a)),
  use: (ctx, unit, target) => snatchModel(ctx, unit, target, 'Tear Limb From Limb'),
});
const tearValue = (scenario: Scenario, unit: UnitState): number => {
  const { health } = profileOf(scenario, unit);
  return health * Math.max(0, 6 - health);
};

activated(
  {
    id: BREAKA_HARNESS_ID,
    name: 'Breaka-harness',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    use: (ctx, unit) => {
      const roll = rollD3(ctx, unit.owner, 'Breaka-harness');
      lay(ctx, unit, unit.id, BREAKA_HARNESS_ID, 'Breaka-harness', 'turn', { attacks: 2 * roll });
      note(ctx, `Breaka-harness: +${2 * roll} Attacks for ${unit.name}'s ${CLUBS} this turn.`);
      inflictMortalDamage(ctx, unit, roll, 'Breaka-harness');
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.name === CLUBS
        ? plusAttacks(weapon, Number(eff.data?.['attacks'] ?? 0))
        : weapon,
  },
);

/** Regeneration: Heal (D3) at the start of any turn. */
export function regenerates(id: string): void {
  passive(id, 'Regeneration', { kind: 'activated' });
  HOOKS.startOfTurn.push((ctx, player) => {
    for (const unit of carriers(ctx.scenario, ctx.s, player, id)) {
      if (unit.damage === 0) continue;
      healUnit(ctx, unit, rollD3(ctx, player, `Regeneration: ${unit.name}`), 'Regeneration');
    }
  });
}
regenerates(TROGGOTH_REGENERATION_ID);

// ─── Swampboss Skumdrekk ──────────────────────────────────────────────────────────

export const SKUMDREKK_DAMAGED_ID = 'ada7-b28b-85bc-63f0';
export const KOUNTIN_KREW_ID = '4fd8-d39b-7cf6-52cf';
export const AGGRAVATE_WOUNDS_ID = 'bdd3-1da1-2cd9-4cd6';
export const BET_MASTER_ID = 'd047-3e65-3f04-ee19';
const KNIVES = 'Slitta-knives';

battleDamaged(SKUMDREKK_DAMAGED_ID, "Sloppklaw's Talons");

passive(KOUNTIN_KREW_ID, "Kountin' Krew", {
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.id === eff.targetUnit &&
    weapon.name === KNIVES &&
    inAura(scenario, state.units[eff.sourceUnit]!, unit)
      ? critMortal(weapon)
      : weapon,
});
DEPLOYMENT.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const unit of carriers(scenario, s, player, KOUNTIN_KREW_ID)) {
    const slittaz = krewUnits(scenario, s, player)
      .filter(
        (u) =>
          isWarscroll(scenario, u, SLITTAZ_WARSCROLL) &&
          unitsWithin(scenario, unit, u, COMBAT_RANGE),
      )
      .sort((a, b) => aliveIndices(b).length - aliveIndices(a).length);
    if (slittaz.length === 0) continue;
    askUnits(
      ctx,
      player,
      KOUNTIN_KREW_ID,
      "Kountin' Krew",
      `Pick a unit: its ${KNIVES} have Crit (Mortal) while wholly within 12" of ${unit.name}, all battle.`,
      slittaz,
      { min: 0, max: 1 },
      { unit: unit.id },
    );
  }
});
ANSWERS.set(KOUNTIN_KREW_ID, (ctx, _player, ids, data) => {
  if (!ids[0]) return;
  const unit = ctx.s.units[String(data['unit'])]!;
  lay(ctx, unit, ids[0], KOUNTIN_KREW_ID, "Kountin' Krew", 'battle');
  note(
    ctx,
    `Kountin' Krew: ${ctx.s.units[ids[0]]!.name} fights with Crit (Mortal) near Skumdrekk.`,
  );
});

rampage({
  id: AGGRAVATE_WOUNDS_ID,
  name: 'Aggravate Wounds',
  phase: 'end',
  turn: 'any',
  prompt: 'pick a damaged enemy Monster: a dice for each damage point it has, 5+ is 1 more.',
  targets: (scenario, state, unit) =>
    enemiesInCombat(scenario, state, unit)
      .filter((e) => has(scenario, e, MONSTER) && e.damage > 0)
      .sort((a, b) => b.damage - a.damage),
  use: (ctx, unit, target) =>
    void mortalOn(ctx, unit, target, 'Aggravate Wounds', target.damage, 5),
});

passive(BET_MASTER_ID, 'Bet-master', {
  kind: 'activated',
  effectModifiers: (eff, { attacker, target }, scenario) =>
    target.id === eff.targetUnit &&
    (attacker.id === eff.sourceUnit ||
      (attacker.owner === eff.owner && isWarscroll(scenario, attacker, SLITTAZ_WARSCROLL)))
      ? [{ stat: 'wound', value: 1, source: 'Bet-master' }]
      : [],
});
DEPLOYMENT.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const unit of carriers(scenario, s, player, BET_MASTER_ID)) {
    const foes = byPoints(
      scenario,
      unitsOf(s, opponent(player)).filter(
        (e) => e.status === 'battlefield' && isArmyUnit(scenario, e),
      ),
    );
    if (foes.length === 0) continue;
    askUnits(
      ctx,
      player,
      BET_MASTER_ID,
      'Bet-master',
      `Pick the bet: +1 to wound for ${unit.name} and your Hobgrot Slittaz against it, all battle.`,
      foes,
      { min: 1, max: 1 },
      { unit: unit.id },
    );
  }
});
ANSWERS.set(BET_MASTER_ID, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  lay(ctx, unit, ids[0]!, BET_MASTER_ID, 'The bet', 'battle');
  note(ctx, `Bet-master: ${ctx.s.units[ids[0]!]!.name} is the bet.`);
});

// ─── Swampcalla Shaman with Pot-grot ──────────────────────────────────────────────

export const POT_GROT_ID = 'd363-4b83-3336-23e7';
export const FOUL_ELIXIRS_ID = '1e3f-fdab-17f2-4d47';
const POT_LOST_ON = 4;

passive(POT_GROT_ID, 'Pot-grot', {
  passiveGrants: (unit, _scenario, state) => (hasGrot(state, unit) ? { castingRollBonus: 1 } : {}),
});
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    // A set value is no casting roll that was made.
    if (ev.t !== 'cast' || ev.fixed || ev.dice[0] + ev.dice[1] > POT_LOST_ON) continue;
    const unit = s.units[ev.unit];
    if (unit?.owner !== player) continue;
    if (profileOf(scenario, unit).abilities.some((a) => a.id === POT_GROT_ID)) {
      loseGrot(ctx, unit, 'Pot-grot');
    }
  }
});

activated(
  {
    id: FOUL_ELIXIRS_ID,
    name: 'Foul Elixirs',
    phase: 'hero',
    turn: 'your',
    limit: 'armyTurn',
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        auraUnits(scenario, state, unit).filter((u) => has(scenario, u, INFANTRY)),
      ),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Foul Elixirs') === 1) {
        const n = rollD3(ctx, unit.owner, 'Foul Elixirs');
        inflictMortalDamage(ctx, target, n, 'Foul Elixirs');
        return;
      }
      layTurn(ctx, unit, target, FOUL_ELIXIRS_ID, 'Foul Elixirs');
      note(ctx, `Foul Elixirs: +1 to ${target.name}'s save rolls this turn.`);
    },
  },
  {
    effectModifiers: (eff, { target }) =>
      target.id === eff.targetUnit ? [{ stat: 'save', value: 1, source: 'Foul Elixirs' }] : [],
  },
);

// ─── Snatchaboss on Sludgeraker Beast ─────────────────────────────────────────────

export const SNATCHABOSS_DAMAGED_ID = '9f84-fee7-77d9-c7a7';
export const FESTERING_WOUNDS_ID = '870a-823c-3227-9fd9';
export const SLUDGERAKER_VENOM_ID = '1330-92f4-62d7-e0fc';
export const VENOM_KEYWORD = 'SLUDGERAKER VENOM';
const FESTERING_TARGETS = 3;

battleDamaged(SNATCHABOSS_DAMAGED_ID, "Sludgeraker's Talons");

activated(
  {
    id: SLUDGERAKER_VENOM_ID,
    name: 'Sludgeraker Venom',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    targets: (scenario, state, unit) => byPoints(scenario, auraUnits(scenario, state, unit)),
    use: (ctx, unit, target) => {
      layTurn(ctx, unit, target, SLUDGERAKER_VENOM_ID, 'Sludgeraker Venom');
      note(ctx, `Sludgeraker Venom: ${target.name}'s wounds fester this turn.`);
    },
  },
  { effectGrants: () => ({ keywords: [VENOM_KEYWORD] }) },
);

/** Enemy units hurt this turn by attacks of `unit` or of a unit with the Venom keyword. */
const festering = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] => {
  const by = [
    unit,
    ...(state.effects ?? [])
      .filter((e) => e.id === SLUDGERAKER_VENOM_ID && e.owner === unit.owner)
      .flatMap((e) => state.units[e.targetUnit] ?? []),
  ];
  return byPoints(
    scenario,
    [...new Set(by.flatMap((u) => damagedBy(state, u)))].filter((e) => e.status === 'battlefield'),
  );
};

const FESTERS = part(FESTERING_WOUNDS_ID, 'festers', 'Festering Wounds', {
  effectModifiers: (eff, { attacker }, _scenario, state) =>
    attacker.id === eff.targetUnit && turnNumber(state) <= Number(eff.data?.['until'])
      ? [{ stat: 'wound', value: -1, source: 'Festering Wounds' }]
      : [],
});
rampage({
  id: FESTERING_WOUNDS_ID,
  name: 'Festering Wounds',
  phase: 'end',
  turn: 'any',
  prompt: `use it on up to ${FESTERING_TARGETS} enemy units its attacks, or its venom, hurt this turn?`,
  can: (scenario, state, unit) => festering(scenario, state, unit).length > 0,
  use: (ctx, unit) => {
    const foes = festering(ctx.scenario, ctx.s, unit);
    if (foes.length <= FESTERING_TARGETS) return fester(ctx, unit, foes);
    askUnits(
      ctx,
      unit.owner,
      FESTERING_WOUNDS_ID,
      'Festering Wounds',
      `Pick up to ${FESTERING_TARGETS} enemy units: a D3 of 2 or more is that much mortal damage, and -1 to wound.`,
      foes,
      { min: 1, max: FESTERING_TARGETS },
      { unit: unit.id },
    );
  },
});
function fester(ctx: Ctx, unit: UnitState, targets: readonly UnitState[]): void {
  for (const target of targets) {
    const roll = rollD3(ctx, unit.owner, `Festering Wounds: ${target.name}`);
    if (roll < 2) continue;
    // "Until the end of the next turn."
    const until = turnNumber(ctx.s) + 1;
    lay(ctx, unit, target.id, FESTERS, 'Festering Wounds', 'battle', { until });
    inflictMortalDamage(ctx, target, roll, 'Festering Wounds');
  }
}
ANSWERS.set(FESTERING_WOUNDS_ID, (ctx, _player, ids, data) =>
  fester(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    ids.map((id) => ctx.s.units[id]!),
  ),
);
HOOKS.startOfTurn.push((ctx, player) => {
  const { s } = ctx;
  if (!s.effects?.some((e) => e.id === FESTERS)) return;
  s.effects = s.effects.filter(
    (e) => e.id !== FESTERS || e.owner !== player || turnNumber(s) <= Number(e.data?.['until']),
  );
});

// ─── Killaboss on Great Gnashtoof (Scourge of Aqshy) ──────────────────────────────

export const PROWLING_ID = 'd9b0-7c66-0260-c4f5';
export const DRAG_EM_OUT_ID = '2649-d138-6ce6-4385';
const EDGE_REACH = 6;
const SET_UP_GAP = 9;
const DRAG_REACH = 1;
const DRAG_BEARINGS = 48;

const byTheEdge = (scenario: Scenario, unit: UnitState): boolean => {
  const fps = unitFootprints(scenario, unit);
  return edgeStrips(scenario, EDGE_REACH).some((strip) =>
    fps.every((fp) => footprintInsidePolygon(fp, strip)),
  );
};

activated({
  id: PROWLING_ID,
  name: 'Prowling the Flanks',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  can: (scenario, state, unit) =>
    byTheEdge(scenario, unit) && !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere,
  use: (ctx, unit) =>
    void ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: SET_UP_GAP,
      relocate: { kind: 'edge', reach: EDGE_REACH },
    }),
});

activated({
  id: DRAG_EM_OUT_ID,
  name: "Drag 'Em Out",
  phase: 'combat',
  turn: 'your',
  limit: 'armyTurn',
  targets: (scenario, state, unit) =>
    foesFought(scenario, state, unit).filter(
      (e) =>
        has(scenario, e, INFANTRY, HERO) &&
        !e.aboard &&
        !unitGrants(scenario, state, e).cannotBeSetUpElsewhere,
    ),
  use: (ctx, unit, target) => {
    const dice = [rollD6(ctx), rollD6(ctx)];
    ctx.events.push({ t: 'roll', player: unit.owner, label: "Drag 'Em Out", dice });
    stateOf(ctx.s, unit.owner).dragged = { by: unit.id, target: target.id };
    pushMove(ctx, unit, dice[0]! + dice[1]!, { dice, throughCombat: true });
  },
});
/** Once the Killaboss has moved (or stayed), the target is set up within 1" of it. */
HOOKS.afterActionChoices.push((ctx, player) => {
  const { scenario, s } = ctx;
  const { dragged } = readState(s, player);
  if (!dragged || s.stack.some((f) => f.t === 'place' && f.unit === dragged.by)) return;
  delete stateOf(s, player).dragged;
  const unit = s.units[dragged.by]!;
  const target = s.units[dragged.target]!;
  if (unit.status !== 'battlefield' || target.status !== 'battlefield') return;
  if (beside(scenario, target, unit)) return;
  const spot = dragSpot(ctx, unit, target);
  if (!spot) {
    note(ctx, `Drag 'Em Out: there is no room to set ${target.name} up within 1" of ${unit.name}.`);
    return;
  }
  for (const m of spot.models) Object.assign(target.models[m.i]!, { x: m.x, y: m.y });
  target.setUpThisTurn = true;
  note(ctx, `Drag 'Em Out: ${target.name} is dragged to within 1" of ${unit.name}.`);
});

const beside = (scenario: Scenario, target: UnitState, unit: UnitState): boolean =>
  footprintsWithin(unitFootprints(scenario, target), unitFootprints(scenario, unit), DRAG_REACH);

/** The legal place within 1" of `unit` nearest to where `target` stands (I1207). */
function dragSpot(ctx: Ctx, unit: UnitState, target: UnitState): Placement | undefined {
  const { scenario, s } = ctx;
  const boss = unitBounds(scenario, unit);
  const own = unitBounds(scenario, target);
  const spots = [];
  for (let r = boss.r / 2; r <= boss.r + own.r + DRAG_REACH; r += 0.5) {
    for (let k = 0; k < DRAG_BEARINGS; k++) {
      const at = (2 * Math.PI * k) / DRAG_BEARINGS;
      spots.push({
        dx: boss.x + r * Math.cos(at) - own.x,
        dy: boss.y + r * Math.sin(at) - own.y,
      });
    }
  }
  spots.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
  const probe: GameState = {
    ...s,
    stack: [
      ...s.stack,
      {
        t: 'place',
        unit: target.id,
        reason: 'relocate',
        allowance: 0,
        dice: [],
        minEnemyGap: 0,
        relocate: { kind: 'rhythm', target: unit.id },
      },
    ],
  };
  return spots
    .map(({ dx, dy }) => shiftPlacement(currentPlacement(target), dx, dy))
    .find((placement) => checkPlacement(scenario, probe, placement).length === 0);
}

// ─── Killaboss on Great Gnashtoof ─────────────────────────────────────────────────

export const THATS_OURS_ID = '82eb-4034-2f5f-7e38';
export const PART_OF_DA_PLAN_ID = '302a-3890-a15-933f';
const PLAN_RANGE = 9;
const PLAN_CONTROL = 3;

/** `unit` contests an objective its army does not control. */
const wantsObjective = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  aliveIndices(unit).some((i) => {
    const at = contestedObjective(scenario, unit, i, state);
    return !!at && state.objectives.find((o) => o.id === at.id)?.controller !== unit.owner;
  });

standing(THATS_OURS_ID, "That's Ours, Ya Gitz", {
  effectModifiers: (eff, { attacker, mode, weapon }, scenario, state) =>
    mode === 'fight' &&
    attacker.owner === eff.owner &&
    !isCompanion(weapon) &&
    isKruleboy(scenario, attacker) &&
    carriers(scenario, state, eff.owner, THATS_OURS_ID).some(
      (boss) => inAura(scenario, boss, attacker) && wantsObjective(scenario, state, boss),
    )
      ? [{ stat: 'hit', value: 1, source: "That's Ours, Ya Gitz" }]
      : [],
});

activated(
  {
    id: PART_OF_DA_PLAN_ID,
    name: 'All Part of da Plan',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        auraUnits(scenario, state, unit, PLAN_RANGE).filter((u) => u.id !== unit.id),
      ),
    use: (ctx, unit, target) => {
      lay(ctx, unit, target.id, PART_OF_DA_PLAN_ID, 'All Part of da Plan', 'startOfNextTurn');
      note(ctx, `All Part of da Plan: +${PLAN_CONTROL} to ${target.name}'s control score.`);
    },
  },
  { effectControlScoreBonus: () => PLAN_CONTROL },
);

// ─── Killaboss on Corpse-rippa Vulcha ─────────────────────────────────────────────

export const VULCHA_DAMAGED_ID = '28be-296d-d307-d2a6';
export const COMMANDING_VIEW_ID = 'a503-fb02-1b10-63d4';
export const VULCHA_DIVE_ID = '9a83-ae52-a908-fe70';

battleDamaged(VULCHA_DAMAGED_ID, "Vulcha's Talons and Beak", 5);

passive(COMMANDING_VIEW_ID, 'Commanding View', {
  kind: 'activated',
  auraGrants: (source, unit, scenario) =>
    isWarscroll(scenario, unit, GUTRIPPAZ_WARSCROLL) && inAura(scenario, source, unit)
      ? { redeployMinimum: 4 }
      : {},
});

rampage({
  id: VULCHA_DIVE_ID,
  name: 'Vulcha Dive',
  phase: 'charge',
  turn: 'any',
  can: (_scenario, state, unit) => chargeRollOf(state, unit) > 0,
  targets: foesFought,
  use: (ctx, unit, target) =>
    void mortalOn(ctx, unit, target, 'Vulcha Dive', chargeRollOf(ctx.s, unit), 4),
});

// ─── Gobsprakk, the Mouth of Mork ─────────────────────────────────────────────────

export const GOBSPRAKK_DAMAGED_ID = 'ecaf-85de-8ed1-5873';
export const SCREAMIN_MANDRAKK_ID = '92db-5a9a-e94f-1358';
export const CRUSH_TO_DEATH_ID = '8afa-479f-cabb-3389';
export const MORK_SEZ_NO_ID = 'e791-1836-ae72-7ba2';
export const STRANGLE_HEX_ID = '7bbe-474e-6d-c403';
const HEX_RANGE = 18;
const HEX_DICE = 10;
const LOUD_NO = 10;

battleDamaged(GOBSPRAKK_DAMAGED_ID, "Killabeak's Talons and Beak", 5);

passive(SCREAMIN_MANDRAKK_ID, "Screamin' Mandrakk", {
  kind: 'activated',
  rollReaction: {
    kinds: ['unbind'],
    // Its text does not say "more than once per phase", as The Shield Inviolate does.
    offer: (_scenario, _state, holder, actor) =>
      holder.id === actor.id && !(holder.abilitiesUsed ?? []).includes(SCREAMIN_MANDRAKK_ID),
    use: (ctx, holder) => {
      holder.abilitiesUsed = [...(holder.abilitiesUsed ?? []), SCREAMIN_MANDRAKK_ID];
      return abilityRoll(ctx, holder.owner, "Screamin' Mandrakk (third unbinding dice)");
    },
  },
});

rampage({
  id: CRUSH_TO_DEATH_ID,
  name: 'Crush to Death',
  phase: 'combat',
  turn: 'any',
  targets: (scenario, state, unit) =>
    foesFought(scenario, state, unit).sort(
      (a, b) => tearValue(scenario, b) - tearValue(scenario, a),
    ),
  use: (ctx, unit, target) => snatchModel(ctx, unit, target, 'Crush to Death'),
});

passive(MORK_SEZ_NO_ID, 'Mork Sez No!');
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const ev of [...ctx.events]) {
    if (ev.t !== 'unbind' || !ev.unbound || s.units[ev.unit]?.owner !== player) continue;
    const unit = s.units[ev.unit]!;
    const caster = s.units[ev.caster];
    if (caster?.status !== 'battlefield' || caster.owner === player) continue;
    if (!profileOf(scenario, unit).abilities.some((a) => a.id === MORK_SEZ_NO_ID)) continue;
    const n =
      ev.total >= LOUD_NO
        ? abilityRoll(ctx, player, 'Mork Sez No!')
        : rollD3(ctx, player, 'Mork Sez No!');
    inflictMortalDamage(ctx, caster, n, 'Mork Sez No!');
  }
});

registerAbility({
  id: STRANGLE_HEX_ID,
  name: 'Strangle Hex',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  target: { side: 'enemy', range: HEX_RANGE },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    const n = Math.min(HEX_DICE, profileOf(ctx.scenario, target).health);
    mortalOn(ctx, unit, target, 'Strangle Hex', n, 4);
  },
});
