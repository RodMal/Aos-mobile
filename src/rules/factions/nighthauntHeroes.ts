/** Nighthaunt Heroes (task NH5), Nagash included. Readings are in docs/factions/nighthaunt.md. */
import {
  pileInPrevented,
  rampagePrevented,
  registerAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { mayShoot, weaponTargets } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { rollD3 } from '../../engine/ctx.js';
import { allocateDamage, destroyUnit, healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { rawEligibleFighters } from '../../engine/eligibility.js';
import { pileInDistance } from '../../engine/movement.js';
import { startAttacks } from '../../engine/placing.js';
import {
  COMBAT_RANGE,
  combatTargets,
  enemiesInCombat,
  enemiesWithin,
  inCombat,
  isFactionTerrainUnit,
  profileOf,
  unitsOf,
  unitsWithin,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type {
  Allocation,
  GameState,
  PlayerId,
  PlayerState,
  Scenario,
  UnitState,
} from '../../engine/types.js';
import {
  has,
  isArmyUnit,
  isPriest,
  lay,
  note,
  plusAttacks,
  returnModels,
  turnKey,
} from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import { byPoints, critMortal, isOwnMelee } from './nighthaunt.js';
import {
  activated,
  ANSWERS,
  ask,
  askUnits,
  AURA,
  auraUnits,
  carriers,
  damagedBy,
  FIGHT_DECLARED,
  FIGHT_DONE,
  HOOKS,
  inAura,
  isNighthaunt,
  isWarscroll,
  isWizard,
  layTurn,
  moveDistance,
  nighthauntUnits,
  passive,
  pushMove,
  readState,
  standing,
  stateOf,
} from './nighthauntCore.js';

/** A Normal Move, or a Retreat for a unit in combat, as if it were your movement phase (I906). */
export function moveNow(ctx: Ctx, unit: UnitState): void {
  if (!inCombat(ctx.scenario, ctx.s, unit)) {
    pushMove(ctx, unit, moveDistance(ctx, unit));
    return;
  }
  const grants = unitGrants(ctx.scenario, ctx.s, unit);
  if (grants.cannotRetreat) return;
  if (!grants.retreatAndCharge) layTurn(ctx, unit, unit, RETREATED, 'Retreated');
  pushMove(ctx, unit, moveDistance(ctx, unit), { reason: 'retreat' });
}
/** A unit that has retreated cannot charge in the same turn. */
const RETREATED = part('nighthaunt', 'retreated', 'Retreated', {
  effectGrants: () => ({ cannotCharge: true }),
});

/** Brings a destroyed unit back at full strength, wholly within 12" of `near`. */
export function replaceUnit(
  ctx: Ctx,
  target: UnitState,
  near: UnitState,
  rules: { gap: number; combatOnlyWith?: string[] },
): void {
  const { s } = ctx;
  const undo = {
    unit: JSON.parse(JSON.stringify(target)) as UnitState,
    player: JSON.parse(JSON.stringify(s.players[target.owner])) as PlayerState,
  };
  const at = near.models.find((m) => m.alive)!;
  for (const m of target.models) Object.assign(m, { alive: true, x: at.x, y: at.y });
  target.damage = 0;
  // Core 24.2: a replacement unit cannot be replaced again.
  target.replaced = true;
  s.stack.push({
    t: 'place',
    unit: target.id,
    reason: 'replacement',
    allowance: 0,
    dice: [],
    minEnemyGap: rules.gap,
    replacement: {
      undo,
      near: { units: [near.id], range: AURA, wholly: true },
      ...(rules.combatOnlyWith ? { combatOnlyWith: rules.combatOnlyWith } : {}),
    },
  });
}

/** Destroyed friendly units that can come back as a replacement unit. */
export const fallen = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  filter: (unit: UnitState) => boolean,
): UnitState[] =>
  byPoints(
    scenario,
    state.unitOrder
      .map((id) => state.units[id]!)
      .filter(
        (u) =>
          u.owner === player &&
          u.status === 'destroyed' &&
          !u.replaced &&
          isArmyUnit(scenario, u) &&
          !has(scenario, u, 'UNIQUE') &&
          filter(u),
      ),
  );

// ─── Lord Vitriolic ───────────────────────────────────────────────────────────────

export const SPECTRAL_ALCHEMY_ID = 'cce3-8b7f-aef3-62de';
const ALCHEMY_KEY = 'nhAlchemy';
const NO_WARD = part(SPECTRAL_ALCHEMY_ID, 'ward', 'Unholy Prescription', {
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { disableWard: true } : {}),
});
const CHOKED = part(SPECTRAL_ALCHEMY_ID, 'choke', 'Choking Vapours', {});

/** The effects that would do something to `target`, the most useful first. */
function brews(ctx: Ctx, target: UnitState): { id: string; label: string }[] {
  const { scenario, s } = ctx;
  const near = brewNeighbours(scenario, s, target);
  const fixed = profileOf(scenario, target).move <= 0;
  return [
    ...(fixed ? [{ id: 'solvent', label: 'Phantasmal Solvent: 6 mortal damage' }] : []),
    { id: 'fug', label: 'Acidic Fug: D3 mortal damage' },
    ...(near.length > 0
      ? [{ id: 'mist', label: `Corrosive Mist: 1 mortal damage on ${near.length} unit(s) near it` }]
      : []),
    ...(isWizard(scenario, target)
      ? [{ id: 'choke', label: 'Choking Vapours: -1 power level until your next turn' }]
      : []),
    ...(isPriest(scenario, target)
      ? [{ id: 'fear', label: 'Fear-laced Hallucinogen: it loses D3 ritual points' }]
      : []),
    { id: 'ward', label: 'Unholy Prescription: no ward rolls this turn' },
  ];
}
const brewNeighbours = (sc: Scenario, s: GameState, target: UnitState): UnitState[] =>
  unitsOf(s, target.owner).filter(
    (u) =>
      u.id !== target.id &&
      !isFactionTerrainUnit(sc, u) &&
      unitsWithin(sc, target, u, COMBAT_RANGE),
  );

activated({
  id: SPECTRAL_ALCHEMY_ID,
  name: 'Spectral Alchemy',
  phase: 'shooting',
  turn: 'your',
  limit: 'armyTurn',
  targets: (sc, s, unit) => {
    const hit = damagedBy(s, unit, 'shot');
    return byPoints(sc, enemiesWithin(sc, s, unit, 10)).sort(
      (a, b) => Number(hit.includes(b)) - Number(hit.includes(a)),
    );
  },
  use: (ctx, unit, target) => {
    const splashed = damagedBy(ctx.s, unit, 'shot').some((e) => e.id === target.id);
    if (!splashed && abilityRoll(ctx, unit.owner, 'Spectral Alchemy') < 3) return;
    const options = brews(ctx, target);
    ask(ctx, unit.owner, ALCHEMY_KEY, {
      title: 'Spectral Alchemy',
      prompt: `Pick what the vial does to ${target.name}.`,
      options,
      min: 1,
      max: 1,
      defaults: [options[0]!.id],
      data: { unit: unit.id, target: target.id },
    });
  },
});
ANSWERS.set(ALCHEMY_KEY, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  switch (ids[0]) {
    case 'solvent':
      inflictMortalDamage(ctx, target, 6, 'Phantasmal Solvent');
      break;
    case 'fug':
      inflictMortalDamage(ctx, target, rollD3(ctx, player, 'Acidic Fug'), 'Acidic Fug');
      break;
    case 'mist':
      for (const u of brewNeighbours(ctx.scenario, ctx.s, target))
        inflictMortalDamage(ctx, u, 1, 'Corrosive Mist');
      break;
    case 'choke':
      target.powerLevelPenalty = (target.powerLevelPenalty ?? 0) + 1;
      lay(ctx, unit, target.id, CHOKED, 'Choking Vapours', 'battle');
      note(ctx, `Choking Vapours: ${target.name}'s power level is 1 lower until your next turn.`);
      break;
    case 'fear': {
      const n = rollD3(ctx, player, 'Fear-laced Hallucinogen');
      target.ritualPoints = Math.max(0, (target.ritualPoints ?? 0) - n);
      note(ctx, `Fear-laced Hallucinogen: ${target.name} loses ${n} ritual point(s).`);
      break;
    }
    case 'ward':
      layTurn(ctx, unit, target, NO_WARD, 'Unholy Prescription');
      note(ctx, `Unholy Prescription: ${target.name} makes no ward rolls this turn.`);
  }
});
/** The start of your turn: enemy Wizards get back the power level taken by Choking Vapours. */
HOOKS.startOfTurn.push((ctx, player) => {
  const { s } = ctx;
  if (s.active !== player) return;
  const over = (s.effects ?? []).filter((e) => e.id === CHOKED && e.owner === player);
  if (over.length === 0) return;
  for (const e of over) {
    const unit = s.units[e.targetUnit];
    if (!unit?.powerLevelPenalty) continue;
    if (unit.powerLevelPenalty > 1) unit.powerLevelPenalty -= 1;
    else delete unit.powerLevelPenalty;
  }
  s.effects = s.effects!.filter((e) => !over.includes(e));
});

// ─── The Knights of Shrouds ───────────────────────────────────────────────────────

export const STOLEN_HOURS_IDS = ['95a7-816e-af01-723', '9130-aa67-559c-e554'];
export const INFANTRY_OVERSEER_ID = '8ed9-aa42-dcb2-eeda';
export const CAVALRY_OVERSEER_ID = 'ce21-dbec-ab35-2b2f';
const OVERSEER_KEY = 'nhOverseer';

for (const id of STOLEN_HOURS_IDS) passive(id, 'Stolen Hours');
FIGHT_DONE.push((ctx, player, unit, fight) => {
  if (unit.status !== 'battlefield' || fight.damage === 0 || unit.damage === 0) return;
  const has95 = STOLEN_HOURS_IDS.some((id) =>
    carriers(ctx.scenario, ctx.s, player, id).some((u) => u.id === unit.id),
  );
  if (has95) healUnit(ctx, unit, fight.damage, 'Stolen Hours');
});

const OVERSEERS = [
  { id: INFANTRY_OVERSEER_ID, name: 'Infantry Overseer', keywords: ['INFANTRY'] },
  { id: CAVALRY_OVERSEER_ID, name: 'Cavalry Overseer', keywords: ['CAVALRY', 'WAR MACHINE'] },
];
for (const o of OVERSEERS) passive(o.id, o.name, { kind: 'activated' });
const OVERSEEN = part('nighthaunt-overseen', 'hit', 'Overseen', {
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit ? [{ stat: 'hit', value: 1, source: eff.name }] : [],
});

/** The units that can fight straight after `unit`. */
export function overseenUnits(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  keywords: readonly string[],
): UnitState[] {
  return byPoints(
    scenario,
    rawEligibleFighters(scenario, state, unit.owner).filter(
      (u) =>
        u.id !== unit.id &&
        !u.fought &&
        isNighthaunt(scenario, u) &&
        !has(scenario, u, 'HERO') &&
        keywords.some((k) => has(scenario, u, k)) &&
        unitsWithin(scenario, unit, u, COMBAT_RANGE),
    ),
  );
}

FIGHT_DECLARED.push((ctx, player, unit) => {
  for (const o of OVERSEERS) {
    if (!carriers(ctx.scenario, ctx.s, player, o.id).some((u) => u.id === unit.id)) continue;
    const units = overseenUnits(ctx.scenario, ctx.s, unit, o.keywords);
    if (units.length === 0) continue;
    askUnits(
      ctx,
      player,
      OVERSEER_KEY,
      o.name,
      `Pick a unit to fight straight after ${unit.name}, with +1 to its hit rolls this turn.`,
      units,
      { min: 0, max: 1 },
      { first: unit.id, name: o.name },
    );
    return;
  }
});
ANSWERS.set(OVERSEER_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  stateOf(ctx.s, player).overseen = {
    first: String(data['first']),
    next: ids[0],
    name: String(data['name']),
  };
});
FIGHT_DONE.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  const pair = readState(s, player).overseen;
  if (pair?.first !== unit.id) return;
  delete stateOf(s, player).overseen;
  const next = s.units[pair.next]!;
  if (next.fought || !rawEligibleFighters(scenario, s, player).some((u) => u.id === next.id))
    return;
  layTurn(ctx, unit, next, OVERSEEN, pair.name);
  note(ctx, `${pair.name}: ${next.name} fights next, with +1 to hit rolls this turn.`);
  next.fought = true;
  s.stack.push({ t: 'targets', unit: next.id, mode: 'fight' });
  if (pileInPrevented(s, next)) return;
  s.stack.push({
    t: 'place',
    unit: next.id,
    reason: 'pileIn',
    allowance: pileInDistance(scenario, s, next),
    dice: [],
  });
});

// ─── Guardian of Souls ────────────────────────────────────────────────────────────

export const NIGHTMARE_LANTERN_ID = '9325-4f4a-2b34-573c';
/** Friendly units near `unit` that are in combat first, the most points first. */
const fighters = (sc: Scenario, s: GameState, units: UnitState[]): UnitState[] =>
  byPoints(sc, units).sort((a, b) => Number(inCombat(sc, s, b)) - Number(inCombat(sc, s, a)));

activated(
  {
    id: NIGHTMARE_LANTERN_ID,
    name: 'Nightmare Lantern',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    targets: (sc, s, unit) => fighters(sc, s, auraUnits(sc, s, unit)),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Nightmare Lantern') < 3) return;
      layTurn(ctx, unit, target, NIGHTMARE_LANTERN_ID, 'Nightmare Lantern');
      note(ctx, `Nightmare Lantern: +1 to wound rolls for ${target.name}'s attacks this turn.`);
    },
  },
  {
    effectModifiers: (eff, sit) =>
      sit.attacker.id === eff.targetUnit
        ? [{ stat: 'wound', value: 1, source: 'Nightmare Lantern' }]
        : [],
  },
);

// ─── Lord Executioner ─────────────────────────────────────────────────────────────

export const GHASTLY_DESCENT_ID = '992a-6d5c-2c0a-6089';
export const STARING_DEATH_ID = 'd6e0-77e0-67c5-a989';

activated({
  id: GHASTLY_DESCENT_ID,
  name: 'Ghastly Descent',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'pick a Hero it damaged this turn. On a 5+ (4+ if Sentenced) that Hero is destroyed.',
  targets: (sc, s, unit) =>
    byPoints(
      sc,
      damagedBy(s, unit).filter(
        (e) =>
          e.status === 'battlefield' &&
          has(sc, e, 'HERO') &&
          (has(sc, e, 'INFANTRY') || has(sc, e, 'CAVALRY')),
      ),
    ),
  use: (ctx, unit, target) => {
    const roll = abilityRoll(ctx, unit.owner, 'Ghastly Descent');
    if (roll + (isSentenced(ctx.s, target) ? 1 : 0) >= 5)
      destroyUnit(ctx, target, 'Ghastly Descent');
  },
});

activated(
  {
    id: STARING_DEATH_ID,
    name: 'Staring Death in the Face',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    targets: (sc, s, unit) => byPoints(sc, combatTargets(sc, s, unit)),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Staring Death in the Face') < 2) return;
      const hero = has(ctx.scenario, target, 'HERO');
      lay(ctx, unit, target.id, STARING_DEATH_ID, 'Staring Death in the Face', 'turn', { hero });
      note(ctx, `Staring Death in the Face: -1 Attacks for ${target.name}'s melee weapons.`);
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.kind === 'melee' ? plusAttacks(weapon, -1) : weapon,
    effectControlScoreBonus: (eff) => (eff.data?.['hero'] ? -5 : 0),
  },
);

// ─── Kurdoss Valentian ────────────────────────────────────────────────────────────

export const HAIL_KURDOSS_ID = '7b27-efd7-5737-650a';
export const NONE_SHALL_RULE_ID = '20f8-9166-47fb-43d9';
const HAIL_KEY = 'nhHail';
const CRAVENTHRONE = '88e9-d216-bef6-b4fe';

const shotsAt = (sc: Scenario, s: GameState, guard: UnitState, enemy: UnitState): Allocation[] =>
  weaponTargets(sc, s, guard, 'shoot')
    .filter((w) => w.targets.some((t) => t.unit === enemy.id))
    .map((w) => ({ weaponId: w.weaponId, target: enemy.id }));
const hailed = (sc: Scenario, s: GameState, king: UnitState, guard: UnitState): UnitState[] =>
  byPoints(
    sc,
    enemiesInCombat(sc, s, king).filter((e) => shotsAt(sc, s, guard, e).length > 0),
  );

activated({
  id: HAIL_KURDOSS_ID,
  name: 'Hail Kurdoss! King of Nothing!',
  phase: 'charge',
  turn: 'your',
  limit: 'unitTurn',
  can: (_sc, _s, unit) => unit.charged,
  targets: (sc, s, unit) =>
    nighthauntUnits(sc, s, unit.owner).filter(
      (g) =>
        isWarscroll(sc, g, CRAVENTHRONE) &&
        !inCombat(sc, s, g) &&
        mayShoot({ ...g, shot: false }) &&
        hailed(sc, s, unit, g).length > 0,
    ),
  use: (ctx, unit, guard) => {
    const foes = hailed(ctx.scenario, ctx.s, unit, guard);
    if (foes.length === 1) return volley(ctx, guard, foes[0]!);
    askUnits(
      ctx,
      unit.owner,
      HAIL_KEY,
      'Hail Kurdoss! King of Nothing!',
      `Pick the enemy unit in combat with ${unit.name} that ${guard.name} shoots.`,
      foes,
      { min: 1, max: 1 },
      { guard: guard.id },
    );
  },
});
ANSWERS.set(HAIL_KEY, (ctx, _player, ids, data) =>
  volley(ctx, ctx.s.units[String(data['guard'])]!, ctx.s.units[ids[0]!]!),
);
function volley(ctx: Ctx, guard: UnitState, enemy: UnitState): void {
  layTurn(ctx, guard, guard, RETREATED, 'Hail Kurdoss! King of Nothing!');
  startAttacks(ctx, guard, 'shoot', shotsAt(ctx.scenario, ctx.s, guard, enemy), false);
}

/**
 * If I Cannot Rule, None Shall Rule! is used on the first enemy command each turn near Kurdoss;
 * the opponent pays the extra command point whenever they have one (I907).
 */
standing(NONE_SHALL_RULE_ID, 'If I Cannot Rule, None Shall Rule!', {
  effectAuraNegatesCommand: (ctx, eff, unit) => {
    const { scenario, s } = ctx;
    if (unit.owner === eff.owner || readState(s, eff.owner).silenced === turnKey(s)) return false;
    const king = carriers(scenario, s, eff.owner, NONE_SHALL_RULE_ID).find((k) =>
      unitsWithin(scenario, k, unit, AURA),
    );
    if (!king) return false;
    stateOf(s, eff.owner).silenced = turnKey(s);
    if (abilityRoll(ctx, eff.owner, 'If I Cannot Rule, None Shall Rule!') < 3) return false;
    const them = s.players[unit.owner];
    if (them.cp > 0) {
      them.cp -= 1;
      note(ctx, 'If I Cannot Rule, None Shall Rule!: 1 more command point is spent.');
      return false;
    }
    note(ctx, 'If I Cannot Rule, None Shall Rule!: the command has no effect.');
    return true;
  },
});

// ─── Scriptor Mortis ──────────────────────────────────────────────────────────────

export const SENTENCED_ID = 'c18c-b122-75cf-8a50';
export const JUDGE_ID = '66a6-ad62-8655-a1d2';

export const isSentenced = (state: GameState, unit: UnitState): boolean =>
  (state.effects ?? []).some((e) => e.id === SENTENCED_ID && e.targetUnit === unit.id);

activated(
  {
    id: SENTENCED_ID,
    name: 'Sentenced to Eternal Torment',
    phase: 'hero',
    turn: 'your',
    limit: 'armyTurn',
    targets: (sc, s, unit) =>
      byPoints(
        sc,
        enemiesWithin(sc, s, unit, 18).filter((e) => isUnitVisible(sc, s, unit, e)),
      ).sort((a, b) => Number(isSentenced(s, a)) - Number(isSentenced(s, b))),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Sentenced to Eternal Torment') < 3) return;
      if (!isSentenced(ctx.s, target))
        lay(ctx, unit, target.id, SENTENCED_ID, 'Sentenced', 'battle');
      note(ctx, `${target.name} is Sentenced for the rest of the battle.`);
      inflictMortalDamage(ctx, target, 1, 'Sentenced to Eternal Torment');
    },
  },
  { effectGrants: (eff, u) => (u.id === eff.targetUnit ? { keywords: ['SENTENCED'] } : {}) },
);

/** Whether the attacks `unit` is making (if any) all target the same unit. */
export function oneTarget(state: GameState, unit: UnitState): boolean {
  const frame = state.stack.findLast(
    (f) => f.t === 'resolve' && f.unit === unit.id && f.mode === 'fight',
  );
  return frame?.t !== 'resolve' || new Set(frame.allocations.map((a) => a.target)).size <= 1;
}

standing(JUDGE_ID, 'Judge, Jury and Executioner', {
  effectWeaponAgainst: (eff, sit, scenario, state) =>
    sit.mode === 'fight' &&
    sit.attacker.owner === eff.owner &&
    isOwnMelee(sit.weapon) &&
    isNighthaunt(scenario, sit.attacker) &&
    has(scenario, sit.attacker, 'INFANTRY') &&
    isSentenced(state, sit.target) &&
    carriers(scenario, state, eff.owner, JUDGE_ID).length > 0 &&
    oneTarget(state, sit.attacker)
      ? critMortal(sit.weapon)
      : undefined,
});

// ─── Tomb Banshee ─────────────────────────────────────────────────────────────────

export const CACOPHONY_ID = 'e3c-ba6c-2693-5bc8';
export const TOMB_HOWL_ID = 'c836-c495-ab8-9bb0';
const MYRMOURN = 'ca83-a38b-b1c6-f4e6';

passive(CACOPHONY_ID, 'Cacophony of Sorrow', {
  auraGrants: (source, unit, scenario, state) =>
    unit.owner !== source.owner &&
    unitsWithin(scenario, source, unit, AURA) &&
    unitsOf(state, source.owner).some(
      (m) => isWarscroll(scenario, m, MYRMOURN) && inAura(scenario, source, m),
    )
      ? { ignorePositiveControlScore: true }
      : {},
});

activated(
  {
    id: TOMB_HOWL_ID,
    name: 'Ghostly Howl',
    phase: 'shooting',
    turn: 'any',
    limit: 'armyBattle',
    targets: (sc, s, unit) => byPoints(sc, enemiesInCombat(sc, s, unit)),
    use: (ctx, unit, target) =>
      void inflictMortalDamage(
        ctx,
        target,
        rollD3(ctx, unit.owner, 'Ghostly Howl'),
        'Ghostly Howl',
        {
          followUp: {
            kind: 'ifSlainEffect',
            effect: {
              id: TOMB_HOWL_ID,
              name: 'Ghostly Howl',
              sourceUnit: unit.id,
              targetUnit: target.id,
              owner: unit.owner,
              expires: 'turn',
            },
          },
        },
      ),
  },
  { effectGrants: (eff, u) => (u.id === eff.targetUnit ? { cannotUseCommands: true } : {}) },
);

// ─── Krulghast Cruciator, Spirit Torment and Cairn Wraith ─────────────────────────

export const EXCRUCIATION_ID = '3320-cf43-9061-7602';
export const CAPTURED_SOUL_ID = '2b8c-5e87-fcec-9686';
export const DEATH_DEALERS_ID = 'aacb-5601-8d3f-91df';
const REAPERS = '1cc8-87db-4e0c-223e';

passive(EXCRUCIATION_ID, 'Empowered Through Excruciation', {
  ignoresFirstDamage: (scenario, state, unit) =>
    isNighthaunt(scenario, unit) &&
    carriers(scenario, state, unit.owner, EXCRUCIATION_ID).some((k) => inAura(scenario, k, unit)),
});

passive(CAPTURED_SOUL_ID, 'Captured Soul Energy', {
  auraGrants: (source, unit, scenario) =>
    inAura(scenario, source, unit) ? { extraRallyRolls: 3 } : {},
});

activated(
  {
    id: DEATH_DEALERS_ID,
    name: 'Eager Death-Dealers',
    phase: 'combat',
    turn: 'any',
    limit: 'armyBattle',
    targets: (sc, s, unit) =>
      fighters(
        sc,
        s,
        auraUnits(sc, s, unit).filter((u) => isWarscroll(sc, u, REAPERS)),
      ),
    use: (ctx, unit, target) => {
      layTurn(ctx, unit, target, DEATH_DEALERS_ID, 'Eager Death-Dealers');
      note(ctx, `Eager Death-Dealers: +1 to wound rolls for ${target.name}'s combat attacks.`);
    },
  },
  {
    effectModifiers: (eff, sit) =>
      sit.attacker.id === eff.targetUnit && sit.mode === 'fight'
        ? [{ stat: 'wound', value: 1, source: 'Eager Death-Dealers' }]
        : [],
  },
);

// ─── Awlrach the Drowner ──────────────────────────────────────────────────────────

export const SPECTRAL_TIDES_ID = 'd455-67e0-aa4e-ad3a';
export const PASSAGE_ID = '859a-f549-5b04-032d';

activated({
  id: SPECTRAL_TIDES_ID,
  name: 'Drifting on Spectral Tides',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'on a 3+ it can move as if it were your movement phase (a Retreat if it is in combat).',
  use: (ctx, unit) => {
    if (abilityRoll(ctx, unit.owner, 'Drifting on Spectral Tides') >= 3) moveNow(ctx, unit);
  },
});

activated({
  id: PASSAGE_ID,
  name: 'Passage Through the Underworlds',
  phase: 'movement',
  turn: 'your',
  limit: 'armyBattle',
  can: (sc, s, unit) => !inCombat(sc, s, unit),
  targets: (sc, s, unit) =>
    byPoints(
      sc,
      auraUnits(sc, s, unit).filter(
        (u) => u.id !== unit.id && !has(sc, u, 'HERO') && !inCombat(sc, s, u),
      ),
    ),
  use: (ctx, unit, target) => {
    // Awlrach is set up first, then the other unit within 6" of him.
    ctx.s.stack.push({
      t: 'place',
      unit: target.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 7,
      relocate: { kind: 'emerge', target: unit.id, reach: 6, mutual: true },
    });
    ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 7,
      relocate: { kind: 'shadowLeap' },
    });
  },
});

// ─── Reikenor the Grimhailer ──────────────────────────────────────────────────────

export const CORPSE_CANDLES_ID = '3698-696e-ea48-4852';
export const GRIM_JUSTICE_ID = '4638-69e1-b541-7746';
export const WRAITHSTORM_ID = 'd09b-1ffa-f0e5-636b';
const CANDLE_POWER = part(CORPSE_CANDLES_ID, 'power', 'Corpse Candles: power level', {});

activated(
  {
    id: CORPSE_CANDLES_ID,
    name: 'Corpse Candles',
    phase: 'hero',
    turn: 'any',
    limit: 'unitTurn',
    targets: (sc, s, unit) => [
      ...byPoints(
        sc,
        enemiesWithin(sc, s, unit, AURA).filter((e) => isUnitVisible(sc, s, unit, e)),
      ),
      unit,
    ],
    use: (ctx, unit, target) => {
      if (target.id === unit.id) {
        layTurn(ctx, unit, unit, CORPSE_CANDLES_ID, 'Corpse Candles');
        allocateDamage(ctx, unit, 1, 'Corpse Candles');
        return;
      }
      if (abilityRoll(ctx, unit.owner, 'Corpse Candles') < 3) return;
      layTurn(ctx, unit, unit, CORPSE_CANDLES_ID, 'Corpse Candles');
      layTurn(ctx, unit, unit, CANDLE_POWER, 'Corpse Candles');
      unit.powerLevelBonus = (unit.powerLevelBonus ?? 0) + 1;
      note(ctx, `Corpse Candles: ${unit.name} has +1 to casting rolls and power level this turn.`);
      inflictMortalDamage(ctx, target, 1, 'Corpse Candles');
    },
  },
  { effectGrants: (eff, u) => (u.id === eff.targetUnit ? { castingRollBonus: 1 } : {}) },
);
HOOKS.endOfTurn.push((ctx, player) => {
  const { s } = ctx;
  const over = (s.effects ?? []).filter((e) => e.id === CANDLE_POWER && e.owner === player);
  for (const e of over) {
    const unit = s.units[e.targetUnit]!;
    const left = (unit.powerLevelBonus ?? 0) - 1;
    if (left > 0) unit.powerLevelBonus = left;
    else delete unit.powerLevelBonus;
  }
  if (over.length > 0) s.effects = s.effects!.filter((e) => !over.includes(e));
});

passive(GRIM_JUSTICE_ID, 'Grim Justice', {
  offenceModifiers: (self, sit, scenario) =>
    sit.attacker.id === self.id &&
    sit.weapon.name === 'Fellreaper' &&
    (isWizard(scenario, sit.target) || isPriest(scenario, sit.target))
      ? [
          { stat: 'hit', value: 1, source: 'Grim Justice' },
          { stat: 'wound', value: 1, source: 'Grim Justice' },
        ]
      : [],
});

registerAbility({
  id: WRAITHSTORM_ID,
  name: 'Wraithstorm',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: { side: 'enemy', range: AURA },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    inflictMortalDamage(ctx, target, rollD3(ctx, unit.owner, 'Wraithstorm'), 'Wraithstorm', {
      followUp: {
        kind: 'ifSlain',
        amount: rollD3(ctx, unit.owner, 'Wraithstorm (if a model is slain)'),
        source: 'Wraithstorm',
      },
    });
  },
});

// ─── Lady Olynder ─────────────────────────────────────────────────────────────────

export const NO_REST_ID = 'f367-31f5-d9dc-6d28';
export const MORTARCH_ID = '608b-2465-cbf2-96b5';
export const GRIEF_STRICKEN_ID = 'ffa7-4783-5327-9adb';
const NO_REST_KEY = 'nhNoRest';

const depleted = (sc: Scenario, s: GameState, player: PlayerId): UnitState[] =>
  byPoints(
    sc,
    nighthauntUnits(sc, s, player).filter((u) => u.models.some((m) => !m.alive)),
  );

activated({
  id: NO_REST_ID,
  name: 'No Rest for the Wicked',
  phase: 'hero',
  turn: 'your',
  limit: 'armyBattle',
  can: (sc, s, unit) => depleted(sc, s, unit.owner).length > 0,
  use: (ctx, unit) => {
    const units = depleted(ctx.scenario, ctx.s, unit.owner);
    askUnits(
      ctx,
      unit.owner,
      NO_REST_KEY,
      'No Rest for the Wicked',
      'Pick any number of units. Slain models worth up to D3+3 Health return to each.',
      units,
      { min: 1, max: units.length },
    );
  },
});
ANSWERS.set(NO_REST_KEY, (ctx, player, ids) => {
  for (const id of ids) {
    const unit = ctx.s.units[id]!;
    const n = returnModels(ctx, unit, rollD3(ctx, player, 'No Rest for the Wicked') + 3);
    note(ctx, `No Rest for the Wicked: ${n} slain model(s) return to ${unit.name}.`);
  }
});

passive(MORTARCH_ID, 'Mortarch of Grief', {
  passiveGrants: () => ({ unmodifiedHitsFailUpTo: 4, unmodifiedWoundsFailUpTo: 4 }),
});

registerAbility({
  id: GRIEF_STRICKEN_ID,
  name: 'Grief-stricken',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  target: { side: 'enemy', range: 18 },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    layTurn(ctx, unit, target, GRIEF_STRICKEN_ID, 'Grief-stricken');
    note(ctx, `Grief-stricken: positive modifiers do nothing for ${target.name} this turn.`);
  },
  effectGrants: (eff, u) =>
    u.id === eff.targetUnit
      ? {
          ignorePositiveControlScore: true,
          ignorePositiveHitWound: true,
          ignorePositiveSaveModifiers: true,
        }
      : {},
});

// ─── Nagash ───────────────────────────────────────────────────────────────────────

export const NAGASH_DAMAGED_ID = '77fd-ea7b-a33a-8355';
export const STAFF_OF_POWER_ID = 'a057-d767-3e60-ad7e';
export const HAND_OF_DUST_ID = 'e02a-729c-d7f3-7445';
export const SUPREME_LORD_ID = 'c991-3cd3-fb95-b2ad';
export const INVOCATION_ID = '5a30-3bcf-8c86-14d';
const INVOCATION_KEY = 'nhInvocation';
const MISCAST = part(STAFF_OF_POWER_ID, 'miscast', 'The Staff of Power: miscast', {});

passive(NAGASH_DAMAGED_ID, 'Battle Damaged', {
  powerLevelPenalty: (unit) => (unit.damage >= 10 ? 3 : 0),
});

passive(STAFF_OF_POWER_ID, 'The Staff of Power', {
  passiveGrants: (unit, _scenario, state) => ({
    castsAfterMiscast: true,
    ...((state.effects ?? []).some((e) => e.id === MISCAST && e.targetUnit === unit.id)
      ? {}
      : { castingRollBonus: 2 }),
  }),
});
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  for (const ev of [...ctx.events]) {
    if (ev.t !== 'cast' || !ev.miscast) continue;
    const unit = carriers(ctx.scenario, s, player, STAFF_OF_POWER_ID).find((u) => u.id === ev.unit);
    if (unit && !s.effects?.some((e) => e.id === MISCAST && e.targetUnit === unit.id))
      layTurn(ctx, unit, unit, MISCAST, 'The Staff of Power: miscast this turn');
  }
});

activated({
  id: HAND_OF_DUST_ID,
  name: 'Hand of Dust',
  phase: 'end',
  turn: 'any',
  limit: 'armyTurn',
  prompt: 'pick a Hero or Monster in combat with him. On an even roll it is destroyed.',
  can: (sc, s, unit) => !rampagePrevented(sc, s, unit),
  targets: (sc, s, unit) =>
    byPoints(
      sc,
      enemiesInCombat(sc, s, unit).filter(
        (e) => (has(sc, e, 'HERO') || has(sc, e, 'MONSTER')) && isUnitVisible(sc, s, unit, e),
      ),
    ),
  // Hiding a dice in one of two hands is an even chance, so a dice is rolled (I908).
  use: (ctx, unit, target) => {
    if (abilityRoll(ctx, unit.owner, 'Hand of Dust') % 2 === 0)
      destroyUnit(ctx, target, 'Hand of Dust');
  },
});

activated({
  id: SUPREME_LORD_ID,
  name: 'Supreme Lord of the Undead',
  phase: 'hero',
  turn: 'your',
  limit: 'armyBattle',
  targets: (sc, s, unit) =>
    fallen(sc, s, unit.owner, (u) => has(sc, u, 'DEATH') && !has(sc, u, 'HERO')),
  use: (ctx, unit, target) => replaceUnit(ctx, target, unit, { gap: 9 }),
});

registerAbility({
  id: INVOCATION_ID,
  name: 'Invocation of Nagash',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  repeatSameUnit: true,
  target: {
    side: 'any',
    range: 18,
    whollyWithin: true,
    filter: (sc, s, source, target) =>
      !(s.effects ?? []).some((e) => e.id === INVOCATION_ID && e.targetUnit === target.id) &&
      (target.owner !== source.owner || has(sc, target, 'DEATH')),
  },
  onDeclare: (ctx, caster, target) => {
    if (target) layTurn(ctx, caster, target, INVOCATION_ID, 'Invocation of Nagash');
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    if (target.owner !== unit.owner) {
      const n = rollD3(ctx, unit.owner, 'Invocation of Nagash');
      inflictMortalDamage(ctx, target, n, 'Invocation of Nagash');
      return;
    }
    const canReturn = target.models.some((m) => !m.alive);
    const canMove = !target.setUpThisTurn && !inCombat(ctx.scenario, ctx.s, target);
    if (canReturn && canMove) {
      ask(ctx, unit.owner, INVOCATION_KEY, {
        title: 'Invocation of Nagash',
        prompt: `Pick the effect on ${target.name}.`,
        options: [
          { id: 'return', label: 'Return slain models worth up to 3 Health' },
          { id: 'move', label: 'Move up to 3"' },
        ],
        min: 1,
        max: 1,
        defaults: ['return'],
        data: { target: target.id },
      });
    } else if (canReturn || canMove) invoke(ctx, target, canReturn ? 'return' : 'move');
  },
});
ANSWERS.set(INVOCATION_KEY, (ctx, _player, ids, data) =>
  invoke(ctx, ctx.s.units[String(data['target'])]!, ids[0]!),
);
function invoke(ctx: Ctx, target: UnitState, effect: string): void {
  if (effect === 'move') return pushMove(ctx, target, 3, { neverInCombat: true });
  const n = returnModels(ctx, target, 3);
  note(ctx, `Invocation of Nagash: ${n} slain model(s) return to ${target.name}.`);
}
