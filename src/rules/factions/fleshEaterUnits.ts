/**
 * Flesh-eater Courts: the warscrolls of the units that are not Heroes. Readings are I1000 onward
 * (`docs/factions/flesh-eater-courts.md`).
 */
import { effectsOnUnit, unitGrants } from '../../engine/abilities/effects.js';
import { rollD3, rollD6 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage, registerDamageFollowUp } from '../../engine/damage.js';
import { registerModelWeapons } from '../../engine/modelWeapons.js';
import {
  aliveCount,
  enemiesInCombat,
  inCombat,
  opponent,
  profileOf,
  unitsWithin,
  COMBAT_RANGE,
} from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { carriers, layTurn, moveDistance, pushMove, translocate } from './factionCore.js';
import { rampage } from './fleshEater.js';
import {
  DRAGON_CLAWS,
  necromanticLimits,
  TERRORGHEIST_TALONS,
  TO_OUR_LIEGE_ID,
  wickedPredator,
} from './fleshEaterHeroes.js';
import {
  ABHORRANT,
  activated,
  ANSWERS,
  askUnits,
  auraUnits,
  BEAST,
  courtUnits,
  courtWith,
  HERO,
  HOOKS,
  inAura,
  INFANTRY,
  isCourtier,
  MONSTER,
  NOBLE,
  passive,
  plusRend,
  readState,
  standing,
  stateOf,
  without,
} from './fleshEaterCore.js';
import { mortalOn } from './idoneth.js';
import { addTo, has, lay, note, turnKey } from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import { byPoints } from './nighthaunt.js';
import { BEAST_ID } from './ogorMawtribes.js';

const AURA = 12;

const foesFought = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(scenario, enemiesInCombat(scenario, state, unit));

const isPrey = (scenario: Scenario, unit: UnitState): boolean =>
  has(scenario, unit, MONSTER) || has(scenario, unit, BEAST);

/** Whether an ability can take `unit` off the battlefield to set it up again. */
const canBeSetUpAgain = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere;

// ─── FE6: The Grymwatch and The Skinnerkin ────────────────────────────────────────

export const GRYMWATCH_WARSCROLL = '17d4-5f91-75cc-376f';
export const SKINNERKIN_WARSCROLL = 'c933-7c55-522d-510b';
export const QUEST_ID = '007e-84e1-ce35-4324';
export const PRIME_CUTS_ID = '178e-757b-e058-20ef';
export const DINNER_ID = '7c44-def8-c312-d5c8';
const MOST_CUTS = 6;

// Their warscrolls print one weapon for each model, in the order of the models.
for (const id of [GRYMWATCH_WARSCROLL, SKINNERKIN_WARSCROLL]) {
  registerModelWeapons(
    id,
    (scenario, unit, weapon) =>
      new Set([profileOf(scenario, unit).weapons.findIndex((w) => w.id === weapon.id)]),
  );
}

const preyFought = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  enemiesInCombat(scenario, state, unit).some((e) => isPrey(scenario, e));

activated(
  {
    id: QUEST_ID,
    name: 'Quest to Slay the Monster',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    can: preyFought,
    use: (ctx, unit) => {
      layTurn(ctx, unit, unit, QUEST_ID, 'Quest to Slay the Monster');
      note(
        ctx,
        `Quest to Slay the Monster: ${unit.name} strikes first against Monsters and Beasts, and attacks nothing else beside them.`,
      );
    },
  },
  {
    effectGrants: (_eff, unit, scenario, state) =>
      preyFought(scenario, state, unit) ? { keywords: ['STRIKE-FIRST'] } : {},
    effectFightTargets: (_eff, _attacker, targets, scenario) => {
      const prey = targets.filter((t) => isPrey(scenario, t));
      return prey.length > 0 ? prey : targets;
    },
  },
);

passive(PRIME_CUTS_ID, 'Prime Cuts');
/** The prime cut points `unit` holds. */
export const primeCuts = (state: GameState, unit: UnitState): number =>
  readState(state, unit.owner).cuts?.[unit.id] ?? 0;
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const unit of carriers(scenario, s, player, PRIME_CUTS_ID)) {
    const crits = ctx.events.reduce(
      (n, e) =>
        n + (e.t === 'attacks' && e.mode === 'fight' && e.attacker === unit.id ? e.crits : 0),
      0,
    );
    if (crits === 0) continue;
    const st = stateOf(s, player);
    const points = Math.min(MOST_CUTS, primeCuts(s, unit) + crits);
    st.cuts = { ...st.cuts, [unit.id]: points };
    note(ctx, `Prime Cuts: ${unit.name} has ${points} prime cut point(s).`);
  }
});
activated({
  id: DINNER_ID,
  name: 'Dinner is Served',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'pick a Hero to heal by its prime cut points, which it then loses?',
  can: (_scenario, state, unit) => primeCuts(state, unit) > 0,
  targets: (scenario, state, unit) =>
    auraUnits(scenario, state, unit)
      .filter((u) => has(scenario, u, HERO) && u.damage > 0)
      .sort((a, b) => b.damage - a.damage),
  use: (ctx, unit, target) => {
    healUnit(ctx, target, primeCuts(ctx.s, unit), 'Dinner is Served');
    const st = stateOf(ctx.s, unit.owner);
    st.cuts = without(st.cuts!, unit.id);
  },
});

// ─── FE6: Morbheg Knights ─────────────────────────────────────────────────────────

export const PREDATOR_KNIGHTS_ID = '330c-8364-7d14-c770';

activated(
  {
    id: PREDATOR_KNIGHTS_ID,
    name: 'Predator Knights',
    phase: 'end',
    turn: 'enemy',
    limit: 'armyTurn',
    prompt: 'inflict D3 mortal damage on an enemy unit in combat with it, then retreat unharmed?',
    targets: foesFought,
    use: (ctx, unit, target) => {
      const n = rollD3(ctx, unit.owner, 'Predator Knights');
      inflictMortalDamage(ctx, target, n, 'Predator Knights');
      const grants = unitGrants(ctx.scenario, ctx.s, unit);
      if (grants.cannotRetreat || grants.cannotMove) return;
      layTurn(ctx, unit, unit, PREDATOR_KNIGHTS_ID, 'Predator Knights');
      pushMove(ctx, unit, moveDistance(ctx, unit), { reason: 'retreat' });
    },
  },
  { effectGrants: () => ({ noRetreatDamage: true }) },
);

// ─── FE6: Cryptguard ──────────────────────────────────────────────────────────────

export const ROYAL_BODYGUARD_ID = '592d-2d0-99bd-35cf';
export const ELITE_GUARDIANS_ID = '1773-34d0-98c0-2136';

/** The non-Monster Heroes wholly within the combat range of `guard`. */
const guardedHeroes = (scenario: Scenario, state: GameState, guard: UnitState): UnitState[] =>
  courtWith(scenario, state, guard.owner, HERO).filter(
    (h) => !has(scenario, h, MONSTER) && inAura(scenario, guard, h, COMBAT_RANGE),
  );
standing(ROYAL_BODYGUARD_ID, 'Royal Bodyguard', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    isCourtier(scenario, unit) &&
    carriers(scenario, state, eff.owner, ROYAL_BODYGUARD_ID).some((guard) => {
      if (guard.id === unit.id) return guardedHeroes(scenario, state, guard).length > 0;
      return (
        has(scenario, unit, HERO) &&
        !has(scenario, unit, MONSTER) &&
        inAura(scenario, guard, unit, COMBAT_RANGE)
      );
    })
      ? { ward: 5 }
      : {},
});

const ELITE = part(ELITE_GUARDIANS_ID, 'first', 'Elite Guardians', {
  effectGrants: () => ({ keywords: ['STRIKE-FIRST'], disableWard: true }),
});
activated({
  id: ELITE_GUARDIANS_ID,
  name: 'Elite Guardians',
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  can: (scenario, state, unit) => enemiesInCombat(scenario, state, unit).some((e) => e.charged),
  use: (ctx, unit) => {
    if (abilityRoll(ctx, unit.owner, 'Elite Guardians') < 3) return;
    layTurn(ctx, unit, unit, ELITE, 'Elite Guardians');
    note(ctx, `Elite Guardians: ${unit.name} has Strike-first and no ward rolls this turn.`);
  },
});

// ─── FE6: Crypt Flayers ───────────────────────────────────────────────────────────

const LIEGE_GAP = 9;

activated({
  id: TO_OUR_LIEGE_ID,
  name: 'To Our Liege',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  can: (scenario, state, unit) =>
    !inCombat(scenario, state, unit) && canBeSetUpAgain(scenario, state, unit),
  // The Hero it is set up near.
  targets: (scenario, state, unit) =>
    byPoints(scenario, courtWith(scenario, state, unit.owner, HERO)),
  use: (ctx, unit, hero) => {
    // On Winged Steeds asks for a unit that has used it.
    unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), TO_OUR_LIEGE_ID];
    ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: LIEGE_GAP,
      relocate: { kind: 'emerge', target: hero.id, reach: AURA },
    });
  },
});

// ─── FE6: Crypt Horrors and Crypt Ghouls ──────────────────────────────────────────

export const HOLY_BLADES_ID = '4afc-66af-5f93-93c6';
export const ROYAL_APPROVAL_ID = 'e9d9-c567-6a24-2531';

activated({
  id: HOLY_BLADES_ID,
  name: 'Holy Blades of Bone',
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  targets: foesFought,
  use: (ctx, unit, target) =>
    void mortalOn(
      ctx,
      unit,
      target,
      'Holy Blades of Bone',
      2 * aliveCount(unit),
      has(ctx.scenario, target, 'CAVALRY') ? 3 : 5,
    ),
});

passive(ROYAL_APPROVAL_ID, 'Royal Approval', {
  weaponFor: (unit, weapon, scenario, state) =>
    weapon.kind === 'melee' &&
    courtUnits(scenario, state, unit.owner).some(
      (u) => (has(scenario, u, NOBLE) || has(scenario, u, ABHORRANT)) && inAura(scenario, u, unit),
    )
      ? plusRend(weapon, 1)
      : weapon,
});

// ─── FE6: Royal Beastflayers ──────────────────────────────────────────────────────

export const HUNTERS_INSTINCTS_ID = '9c71-857a-1816-a766';

/** `enemy` is in combat with a Royal Beastflayers unit of `player`. */
const hunted = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  enemy: UnitState,
): boolean =>
  enemy.owner !== player &&
  carriers(scenario, state, player, HUNTERS_INSTINCTS_ID).some((u) =>
    unitsWithin(scenario, u, enemy, COMBAT_RANGE),
  );
standing(HUNTERS_INSTINCTS_ID, "Hunter's Instincts", {
  effectAuraPreventsRampage: (eff, unit, scenario, state) =>
    has(scenario, unit, MONSTER) && hunted(scenario, state, eff.owner, unit),
  effectModifiers: (eff, { attacker, mode }, scenario, state) =>
    mode === 'fight' && isPrey(scenario, attacker) && hunted(scenario, state, eff.owner, attacker)
      ? [{ stat: 'damage', value: -1, source: "Hunter's Instincts", appliesToCompanion: true }]
      : [],
});

// ─── FE6: Varghulf Courtiers ──────────────────────────────────────────────────────

export const VICTORY_FEAST_ID = 'c391-9ffc-ac7a-a713';
export const VARGHULF_BEAST_ID = BEAST_ID;
export const SOA_BEAST_ID = 'be82-468c-a7c1-dfdb';
export const HOWLING_SAINT_ID = 'dd31-22bb-6160-61a4';
const FEAST_MOVE = 10;
const SAINT_RANGE = 18;

/** After each action: the units whose combat attacks slew enemy models this turn. */
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  const id = readState(s, player).fight?.unit;
  if (!id) return;
  const source = `${s.units[id]!.name} (fight)`;
  const slew = ctx.events.some(
    (e) =>
      e.t === 'damage' && e.source === source && e.slain > 0 && s.units[e.unit]?.owner !== player,
  );
  if (!slew) return;
  const st = stateOf(s, player);
  const turn = turnKey(s);
  st.slayers = { turn, units: addTo(st.slayers?.turn === turn ? st.slayers.units : [], id) };
});
const hasSlain = (state: GameState, unit: UnitState): boolean => {
  const now = readState(state, unit.owner).slayers;
  return now?.turn === turnKey(state) && now.units.includes(unit.id);
};

activated({
  id: VICTORY_FEAST_ID,
  name: 'Victory Feast',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'heal D6 and move up to 10"?',
  can: (_scenario, state, unit) => hasSlain(state, unit),
  use: (ctx, unit) => {
    const roll = rollD6(ctx);
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Victory Feast', dice: [roll] });
    healUnit(ctx, unit, roll, 'Victory Feast');
    if (unitGrants(ctx.scenario, ctx.s, unit).cannotMove) return;
    const foes = enemiesInCombat(ctx.scenario, ctx.s, unit);
    pushMove(
      ctx,
      unit,
      FEAST_MOVE,
      foes.length > 0
        ? { throughCombat: true, stayInCombatWith: foes.map((e) => e.id) }
        : { leaveCombat: true },
    );
  },
});

// The two Varghulfs print Beast under two ids; the shared one's effect caps the control score.
passive(SOA_BEAST_ID, 'Beast');
HOOKS.startOfRound.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const unit of [VARGHULF_BEAST_ID, SOA_BEAST_ID].flatMap((id) =>
    carriers(scenario, s, player, id),
  )) {
    if (effectsOnUnit(s, unit.id).some((e) => e.id === VARGHULF_BEAST_ID)) continue;
    lay(ctx, unit, unit.id, VARGHULF_BEAST_ID, 'Beast', 'battle');
  }
});

activated(
  {
    id: HOWLING_SAINT_ID,
    name: 'The Howling Saint',
    phase: 'hero',
    turn: 'any',
    limit: 'armyTurn',
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        auraUnits(scenario, state, unit, SAINT_RANGE).filter(
          (u) => profileOf(scenario, u).priest > 0,
        ),
      ),
    use: (ctx, unit, target) => {
      lay(ctx, unit, target.id, HOWLING_SAINT_ID, 'The Howling Saint', 'phase');
      note(
        ctx,
        `The Howling Saint: ${target.name}'s next prayer this phase gets +1 to its roll and can be measured from ${unit.name}.`,
      );
    },
  },
  { effectPrayerFocus: true, effectGrants: () => ({ chantingBonus: 1 }) },
);
HOOKS.afterAction.push((ctx, player) => {
  for (const ev of ctx.events) {
    if (ev.t !== 'chant' || ctx.s.units[ev.unit]?.owner !== player) continue;
    ctx.s.effects = (ctx.s.effects ?? []).filter(
      (e) => !(e.id === HOWLING_SAINT_ID && e.targetUnit === ev.unit),
    );
  }
});

// ─── FE6: Royal Terrorgheist and Royal Zombie Dragon ──────────────────────────────

export const TERRORGHEIST_WARSCROLL = 'e563-1cc8-a03a-d776';
export const ZOMBIE_DRAGON_WARSCROLL = '6419-9fb3-d882-9e33';
export const TERROR_LIMITS_ID = '81d8-888e-2a03-d4e6';
export const TERROR_PREDATOR_ID = '8e6b-51f9-5c2e-9ea8';
export const SHRIEK_ID = 'ec49-1863-79f7-85f0';
export const DRAGON_LIMITS_ID = '6888-4b30-b09c-17e6';
export const SOARING_TERROR_ID = '375-ad1a-c0ec-cb9';
export const ROTTEN_WINGS_ID = '3cc-184-3478-d347';
const SOARING_KEY = 'feSoaring';
const SHRIEK_FEAR = 3;

necromanticLimits(TERROR_LIMITS_ID, TERRORGHEIST_WARSCROLL, TERRORGHEIST_TALONS, 4);
necromanticLimits(DRAGON_LIMITS_ID, ZOMBIE_DRAGON_WARSCROLL, DRAGON_CLAWS, 5);
wickedPredator(TERROR_PREDATOR_ID);

const SHAKEN = part(SHRIEK_ID, 'hit', 'Shriek of Terror', {
  effectModifiers: (eff, { attacker }) =>
    attacker.id === eff.targetUnit ? [{ stat: 'hit', value: -1, source: 'Shriek of Terror' }] : [],
});
registerDamageFollowUp(SHRIEK_ID, (ctx, res, target, data) => {
  if (res.taken < SHRIEK_FEAR || target.status !== 'battlefield') return;
  layTurn(ctx, ctx.s.units[data['unit']!]!, target, SHAKEN, 'Shriek of Terror');
  note(ctx, `Shriek of Terror: -1 to hit for ${target.name} this turn.`);
});
rampage({
  id: SHRIEK_ID,
  name: 'Shriek of Terror',
  phase: 'combat',
  turn: 'any',
  targets: (scenario, state, unit) =>
    foesFought(scenario, state, unit)
      .filter((e) => has(scenario, e, INFANTRY))
      .sort((a, b) => aliveCount(b) - aliveCount(a)),
  use: (ctx, unit, target) => {
    const dice = Array.from({ length: aliveCount(target) }, () => rollD6(ctx));
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Shriek of Terror', dice });
    const mortal = dice.filter((d) => d === 6).length;
    if (mortal === 0) return;
    inflictMortalDamage(ctx, target, mortal, 'Shriek of Terror', {
      followUp: { kind: 'ability', id: SHRIEK_ID, data: { unit: unit.id } },
    });
  },
});

rampage(
  {
    id: SOARING_TERROR_ID,
    name: 'Soaring Terror',
    phase: 'combat',
    turn: 'any',
    can: (scenario, state, unit) =>
      unit.charged &&
      foesFought(scenario, state, unit).length > 0 &&
      !unitGrants(scenario, state, unit).cannotMove,
    use: (ctx, unit) => {
      if (abilityRoll(ctx, unit.owner, 'Soaring Terror') < 3) return;
      const dice = [rollD6(ctx), rollD6(ctx)];
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Soaring Terror: move', dice });
      stateOf(ctx.s, unit.owner).soaring = { unit: unit.id, before: unit.passedAcross ?? [] };
      pushMove(ctx, unit, dice[0]! + dice[1]!, { throughCombat: true, endInCombat: true, dice });
    },
  },
  { tracksPassedAcross: true },
);
HOOKS.afterActionChoices.push((ctx, player) => {
  const { scenario, s } = ctx;
  const move = readState(s, player).soaring;
  if (!move || s.stack.some((f) => f.t === 'place' && f.unit === move.unit)) return;
  delete stateOf(s, player).soaring;
  const crossed = byPoints(
    scenario,
    (s.units[move.unit]!.passedAcross ?? [])
      .filter((id) => !move.before.includes(id))
      .map((id) => s.units[id]!)
      .filter((e) => e.status === 'battlefield' && e.owner === opponent(player)),
  );
  if (crossed.length === 0) return;
  askUnits(
    ctx,
    player,
    SOARING_KEY,
    'Soaring Terror',
    'Pick an enemy unit it passed across: it suffers D3 mortal damage.',
    crossed,
    { min: 1, max: 1 },
  );
});
ANSWERS.set(SOARING_KEY, (ctx, player, ids) => {
  const n = rollD3(ctx, player, 'Soaring Terror');
  inflictMortalDamage(ctx, ctx.s.units[ids[0]!]!, n, 'Soaring Terror');
});

activated({
  id: ROTTEN_WINGS_ID,
  name: 'On Rotten Wings',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  can: (scenario, state, unit) => canBeSetUpAgain(scenario, state, unit),
  use: (ctx, unit) => translocate(ctx, unit),
});
