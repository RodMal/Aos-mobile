/**
 * Khazalite Holds warscroll abilities (tasks KH6a to KH6e), on the core in `khazaliteCore.ts`.
 *
 * KH6a: the Kromdron infantry and artillery (Clanshields, both Valayan Guardians, both
 * Clangunners, the Stonebreaker Mortar and the Oathkeeper Cannon).
 */
import {
  abilitiesOf,
  effectsOnUnit,
  hasEffectiveKeyword,
  pileInPrevented,
  registerAbility,
} from '../../engine/abilities/effects.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, roll2D6, rollD3, rollD6 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { canCharge, rawEligibleFighters } from '../../engine/eligibility.js';
import { declareCharge } from '../../engine/placing.js';
import { boardPolygon, pileInDistance } from '../../engine/movement.js';
import {
  aliveIndices,
  COMBAT_RANGE,
  DIST_EPS,
  enemiesInCombat,
  enemiesWithin,
  inCombat,
  isFactionTerrainUnit,
  modelFootprint,
  modelsWithinRangeOf,
  opponent,
  profileOf,
  unitFootprints,
  unitsOf,
  unitsWithin,
  unitWhollyWithin,
  combatTargets,
  enemiesOrTerrainWithin,
} from '../../engine/query.js';
import { relocateGap } from '../../engine/relocate.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type { ActiveEffect, GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { footprintInsidePolygon, footprintsOverlap } from '../../geom/index.js';
import type { Weapon, WeaponAbility } from '../../data/profile.js';
import type { AttackSituation } from '../core/modifiers.js';
import { activeObjectives, footprintToPoint } from '../core/objectives.js';
import {
  activated,
  ANSWERS,
  armyHas,
  ask,
  FIGHT_DECLARED,
  FIGHT_DONE,
  friendsNear,
  GHOLEM,
  giveMark,
  GRIMMDRON,
  grudgeMarks,
  has,
  HERO,
  HERO_AURA,
  HOOKS,
  INDIFFERENT_ID,
  INFANTRY,
  isArmyUnit,
  isCompanion,
  isGrudging,
  isKhazalite,
  khazaliteUnits,
  KROMDRON,
  lay,
  layForRound,
  MARK_EFFECTS,
  markUsedThisBattle,
  MONSTER,
  note,
  passive,
  plusAttacks,
  readState,
  ROUND_EFFECTS,
  standing,
  stateOf,
  thisTurn,
  underAura,
  unitChoices,
  usedThisBattle,
  VALAYAN,
  visibleInAura,
  WAR_MACHINE,
  withAbility,
} from './khazaliteCore.js';

// ─── Shared ───────────────────────────────────────────────────────────────────────

/** An effect of an ability that has more than one: `<ability id>:<part>`. */
export const part = (
  id: string,
  suffix: string,
  name: string,
  hooks: Partial<AbilityDefinition>,
): string => {
  const partId = `${id}:${suffix}`;
  registerAbility({ id: partId, name, kind: 'passive', ...hooks });
  return partId;
};

/** Rolls a dice for an ability and logs it. */
export function abilityRoll(ctx: Ctx, player: PlayerId, label: string): number {
  const die = rollD6(ctx);
  ctx.events.push({ t: 'roll', player, label, dice: [die] });
  return die;
}

/** `sit` is an attack by `unit` in `mode` (either when unset). */
const attacksWith = (sit: AttackSituation, unit: UnitState, mode?: 'fight' | 'shoot'): boolean =>
  sit.attacker.id === unit.id && (!mode || sit.mode === mode);

/** Enemy units on the battlefield that this unit's shooting damaged this turn (never terrain, I832). */
export const shotThisTurn = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  (thisTurn(state, unit.owner)?.shot[unit.id] ?? []).flatMap((id) => {
    const target = state.units[id];
    return target?.status === 'battlefield' && !isFactionTerrainUnit(scenario, target)
      ? [target]
      : [];
  });

export const foesInCombat = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  enemiesInCombat(scenario, state, unit);

/** The enemies a combat phase ability can pick: `foesInCombat` and enemy faction terrain (I833). */
export const foesToStrike = combatTargets;

/** +`value` to a roll of the unit's own attacks while it has any grudge marks. */
export const whileGrudging = (
  id: string,
  name: string,
  stat: 'hit' | 'wound',
  mode?: 'fight' | 'shoot',
): void =>
  passive(id, name, {
    offenceModifiers: (self, sit, scenario, state) =>
      attacksWith(sit, self, mode) && isGrudging(scenario, state, self)
        ? [{ stat, value: 1, source: name }]
        : [],
  });

const withWeaponAbility = (weapon: Weapon, ability: WeaponAbility): Weapon =>
  weapon.abilities.some((a) => a.t === ability.t)
    ? weapon
    : { ...weapon, abilities: [...weapon.abilities, ability] };

/** Asks the player to pick one of an ability's effects. */
export function askEffect(
  ctx: Ctx,
  player: PlayerId,
  key: string,
  title: string,
  prompt: string,
  options: { id: string; label: string }[],
  data: Record<string, string | number>,
): void {
  ask(ctx, player, key, {
    title,
    prompt,
    options,
    min: 1,
    max: 1,
    defaults: [options[0]!.id],
    data,
  });
}

// ─── KH6a: Clanshields ────────────────────────────────────────────────────────────

export const TOUGH_AS_STONE_ID = '457e-868f-8215-30f1';
export const REMEMBER_THEIR_NAMES_ID = '384d-37d2-5abc-3959';

passive(TOUGH_AS_STONE_ID, 'Tough as Stone', {
  defenceModifiers: (self, sit, scenario, state) =>
    sit.mode === 'fight' &&
    activeObjectives(scenario, state).some(
      (o) =>
        state.objectives.find((x) => x.id === o.id)?.controller === self.owner &&
        aliveIndices(self).every(
          (i) =>
            footprintToPoint(modelFootprint(scenario, self, i), o.x, o.y) <= o.radius + DIST_EPS,
        ),
    )
      ? [{ stat: 'rend', value: -1, source: 'Tough as Stone' }]
      : [],
});

whileGrudging(REMEMBER_THEIR_NAMES_ID, 'Remember Their Names', 'wound');

// ─── KH6a: Valayan Guardians ──────────────────────────────────────────────────────

export const WARRIORS_OF_THE_HEARTH_ID = 'bcd3-995f-748b-539d';
export const SHIELD_MAIDENS_ID = '3f38-2449-8bcc-9daf';
export const PROTECTION_OF_VALAYA_ID = '0c6d-db7e-db7b-296a';
const HEARTH = 'Warriors of the Hearth';
const HEARTH_KEY = 'khHearth';
const VALAYA_WARD = 5;
const VALAYA_RANGE = 6;

// Warriors of the Hearth: a Charge ability of its own, which passes across enemy models (I714).
activated(
  {
    id: WARRIORS_OF_THE_HEARTH_ID,
    name: HEARTH,
    phase: 'charge',
    turn: 'your',
    limit: 'armyTurn',
    can: canCharge,
    use: (ctx, unit) => {
      lay(ctx, unit, unit.id, WARRIORS_OF_THE_HEARTH_ID, HEARTH, 'phase');
      declareCharge(ctx, unit.id);
    },
  },
  {
    tracksPassedAcross: true,
    effectPassesThroughEnemyModels: true,
    effectGrants: (_eff, unit, scenario, state) =>
      isGrudging(scenario, state, unit) ? { chargeReroll: HEARTH } : {},
  },
);

HOOKS.afterActionChoices.push((ctx, player) => {
  const { s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'moved' || ev.kind !== 'charge') continue;
    const unit = s.units[ev.unit]!;
    if (unit.owner !== player || unit.status !== 'battlefield') continue;
    if (!effectsOnUnit(s, unit.id).some((e) => e.id === WARRIORS_OF_THE_HEARTH_ID)) continue;
    const crossed = (unit.passedAcross ?? []).flatMap((id) =>
      s.units[id]?.status === 'battlefield' ? [s.units[id]!] : [],
    );
    if (crossed.length === 0) continue;
    ask(ctx, player, HEARTH_KEY, {
      title: HEARTH,
      prompt: `Pick an enemy unit that ${unit.name} passed across: it suffers D3 mortal damage.`,
      options: unitChoices(crossed),
      min: 1,
      max: 1,
      units: true,
      defaults: [crossed[0]!.id],
    });
  }
});

ANSWERS.set(
  HEARTH_KEY,
  (ctx, player, ids) =>
    void inflictMortalDamage(ctx, ctx.s.units[ids[0]!]!, rollD3(ctx, player, HEARTH), HEARTH),
);

activated({
  id: SHIELD_MAIDENS_ID,
  name: 'Shield Maidens',
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  targets: (sc, s, unit) => foesInCombat(sc, s, unit).filter((e) => e.charged),
  use: (ctx, unit, target) => {
    // Each enemy model in combat with the unit, whichever enemy unit it belongs to.
    const n = foesInCombat(ctx.scenario, ctx.s, unit).reduce(
      (sum, e) => sum + modelsWithinRangeOf(ctx.scenario, e, unit, COMBAT_RANGE).length,
      0,
    );
    const dice = d6s(ctx, n);
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Shield Maidens', dice });
    const mortal = dice.filter((d) => d >= 4).length;
    if (mortal > 0) inflictMortalDamage(ctx, target, mortal, 'Shield Maidens');
  },
});

passive(PROTECTION_OF_VALAYA_ID, 'Protection of Valaya', {
  auraGrants: (source, unit, scenario, state) =>
    unit.owner === source.owner &&
    (has(scenario, unit, INFANTRY) ||
      (has(scenario, unit, WAR_MACHINE) && !has(scenario, unit, GHOLEM))) &&
    isGrudging(scenario, state, source) &&
    underAura(scenario, source, unit, VALAYA_RANGE)
      ? { ward: VALAYA_WARD }
      : {},
});

// ─── KH6a: Clangunners ────────────────────────────────────────────────────────────

export const THRUNDOK_HAIL_ID = 'f01f-989b-4d87-de67';
export const SETTLED_WITH_A_BULLET_ID = '9c4c-5d16-a033-a830';
export const BLASTED_AND_DAZED_ID = '9ab6-cc38-9e46-96bf';
export const GRIM_RETALIATION_ID = '2bb3-a98a-9ba2-cf61';

activated(
  {
    id: THRUNDOK_HAIL_ID,
    name: 'Thrundok Hail',
    phase: 'shooting',
    turn: 'any',
    limit: 'armyTurn',
    targets: shotThisTurn,
    use: (ctx, unit, target) => {
      const { scenario, s } = ctx;
      const light =
        has(scenario, target, 'CAVALRY') || hasEffectiveKeyword(scenario, s, target, 'FLY');
      const bonus = has(scenario, target, MONSTER) ? 2 : light ? 1 : 0;
      if (abilityRoll(ctx, unit.owner, 'Thrundok Hail') + bonus < 4) return;
      lay(ctx, unit, target.id, THRUNDOK_HAIL_ID, 'Thrundok Hail', 'startOfNextTurn');
      note(ctx, `Thrundok Hail: ${target.name}'s Move is halved until your next turn.`);
    },
  },
  {
    // The printed Move is halved, as for Leaden Limbs (I552).
    effectGrants: (_eff, unit, scenario) => ({ moveBonus: -profileOf(scenario, unit).move / 2 }),
  },
);

whileGrudging(SETTLED_WITH_A_BULLET_ID, 'Settled with a Bullet', 'wound', 'shoot');

activated(
  {
    id: BLASTED_AND_DAZED_ID,
    name: 'Blasted and Dazed',
    phase: 'shooting',
    turn: 'any',
    limit: 'armyTurn',
    targets: shotThisTurn,
    use: (ctx, unit, target) => {
      const bonus = hasEffectiveKeyword(ctx.scenario, ctx.s, target, 'FLY') ? 0 : 1;
      if (abilityRoll(ctx, unit.owner, 'Blasted and Dazed') + bonus < 4) return;
      lay(ctx, unit, target.id, BLASTED_AND_DAZED_ID, 'Blasted and Dazed', 'startOfNextTurn');
      note(ctx, `Blasted and Dazed: ${target.name} rolls 1 fewer dice to charge.`);
    },
  },
  { effectGrants: () => ({ chargeDiceFewer: 1 }) },
);

passive(GRIM_RETALIATION_ID, 'Grim Retaliation', {
  weaponFor: (unit, weapon, scenario, state) =>
    weapon.kind === 'ranged' && isGrudging(scenario, state, unit) ? plusAttacks(weapon, 1) : weapon,
});

// ─── KH6a: the Stonebreaker Mortar and the Oathkeeper Cannon ──────────────────────

export const MORTAR_REVENGE_ID = '88fa-d0dc-be16-97f4';
export const CANNON_REVENGE_ID = '1a35-662d-cd6d-ccff';
export const STONEBREAKER_RUNES_ID = '5566-a867-41a4-8baf';
export const OATHKEEPER_RUNES_ID = '2e59-2ef3-4818-bc06';
const RUNES_KEY = 'khRunestriker';

for (const id of [MORTAR_REVENGE_ID, CANNON_REVENGE_ID]) {
  passive(id, "Artillerist's Revenge", {
    weaponFor: (unit, weapon, scenario, state) =>
      weapon.kind === 'ranged' && isGrudging(scenario, state, unit)
        ? withWeaponAbility(weapon, { t: 'crit2Hits' })
        : weapon,
  });
}

interface Rune {
  id: string;
  label: string;
  strike: (ctx: Ctx, unit: UnitState, target: UnitState) => void;
}

/** A rune that is an effect on the target. */
const runeEffect = (
  abilityId: string,
  key: string,
  name: string,
  text: string,
  expires: 'turn' | 'startOfNextTurn',
  hooks: Partial<AbilityDefinition>,
): Rune => {
  const id = part(abilityId, key, name, hooks);
  return {
    id: key,
    label: `${name}: ${text}`,
    strike: (ctx, unit, target) => {
      lay(ctx, unit, target.id, id, name, expires);
      note(ctx, `${name} is struck on ${target.name}.`);
    },
  };
};

const RUNES: Record<string, { name: string; runes: Rune[] }> = {
  [STONEBREAKER_RUNES_ID]: {
    name: 'Stonebreaker Apprentice Runestriker',
    runes: [
      {
        id: 'detonation',
        label: 'Rune of Detonation: D3 mortal damage (not on a 1) to each enemy unit within 3"',
        strike: (ctx, unit, target) => {
          // The target itself is within 3" of the target.
          const near = unitsOf(ctx.s, target.owner).filter(
            (e) =>
              !isFactionTerrainUnit(ctx.scenario, e) &&
              (e.id === target.id || unitsWithin(ctx.scenario, target, e, 3)),
          );
          for (const e of near) {
            const n = rollD3(ctx, unit.owner, `Rune of Detonation (${e.name})`);
            if (n >= 2) inflictMortalDamage(ctx, e, n, 'Rune of Detonation');
          }
        },
      },
      runeEffect(
        STONEBREAKER_RUNES_ID,
        'thunder',
        'Rune of Thunder',
        'a maximum control score of 1 until your next turn',
        'startOfNextTurn',
        { effectMaxControlScore: () => 1 },
      ),
      runeEffect(
        STONEBREAKER_RUNES_ID,
        'earthshaking',
        'Rune of Earthshaking',
        'it cannot run until your next turn',
        'startOfNextTurn',
        { effectGrants: () => ({ cannotRun: true }) },
      ),
    ],
  },
  [OATHKEEPER_RUNES_ID]: {
    name: 'Oathkeeper Apprentice Runestriker',
    runes: [
      runeEffect(
        OATHKEEPER_RUNES_ID,
        'shock',
        'Rune of Shock',
        'it has Strike-last until your next turn',
        'startOfNextTurn',
        { effectGrants: () => ({ keywords: ['STRIKE-LAST'] }) },
      ),
      runeEffect(
        OATHKEEPER_RUNES_ID,
        'burning',
        'Rune of Burning',
        'combat attacks against it score critical hits on 5+ this turn',
        'turn',
        {
          effectCritOn: (eff, sit) =>
            sit.mode === 'fight' && sit.target.id === eff.targetUnit ? 5 : undefined,
        },
      ),
      runeEffect(
        OATHKEEPER_RUNES_ID,
        'sundering',
        'Rune of Sundering',
        '-1 Rend to its melee weapons until your next turn',
        'startOfNextTurn',
        {
          effectModifiers: (eff, sit) =>
            sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
              ? [{ stat: 'rend', value: -1, source: 'Rune of Sundering', appliesToCompanion: true }]
              : [],
        },
      ),
    ],
  },
};

for (const [id, { name, runes }] of Object.entries(RUNES)) {
  activated({
    id,
    name,
    phase: 'shooting',
    turn: 'your',
    limit: 'armyTurn',
    targets: shotThisTurn,
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, name) < 3) return;
      askEffect(
        ctx,
        unit.owner,
        RUNES_KEY,
        name,
        `Pick the rune to strike on ${target.name}.`,
        runes.map((r) => ({ id: r.id, label: r.label })),
        { ability: id, unit: unit.id, target: target.id },
      );
    },
  });
}

ANSWERS.set(RUNES_KEY, (ctx, _player, ids, data) =>
  RUNES[String(data['ability'])]!.runes.find((r) => r.id === ids[0])!.strike(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    ctx.s.units[String(data['target'])]!,
  ),
);

// ─── KH6b: shared by several heroes ───────────────────────────────────────────────

const WAR_COUNCIL_AURA = 12;
const DAMAGED_AT = 10;
const DAMAGED_ATTACKS = 4;

/** Battle Damaged: `weaponName` has 4 Attacks while the unit has 10 or more damage points. */
export const battleDamaged = (id: string, weaponName: string, attacks = DAMAGED_ATTACKS): void =>
  passive(id, 'Battle Damaged', {
    weaponFor: (unit, weapon) =>
      unit.damage >= DAMAGED_AT && weapon.name === weaponName
        ? { ...weapon, attacks: { n: 0, sides: 0, plus: attacks } }
        : weapon,
  });

/** Adds an effect that reaches units near `source` for as long as it lasts. */
export const nearSource = (
  eff: ActiveEffect,
  unit: UnitState,
  scenario: Scenario,
  state: GameState,
  range = WAR_COUNCIL_AURA,
): boolean => {
  const source = state.units[eff.sourceUnit];
  return source?.status === 'battlefield' && underAura(scenario, source, unit, range);
};

/** Visible enemy units within `range`. */
export const foesNear = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
  filter: (enemy: UnitState) => boolean = () => true,
): UnitState[] =>
  enemiesWithin(scenario, state, unit, range).filter(
    (e) => filter(e) && isUnitVisible(scenario, state, unit, e),
  );

// Fight Shoulder to Shoulder and Dauntless Assault: asked when either unit is picked to fight; the
// other then fights as soon as the first is done, with +1 to hit for the turn (I715).

interface Shoulder {
  id: string;
  name: string;
  /** The keyword of the non-Hero Infantry that fight beside the hero. */
  keyword: string;
  oncePerTurn: boolean;
}
const SHOULDERS: Shoulder[] = [];
const SHOULDER_KEY = 'khShoulder';
const SHOULDER_HIT = part('khazalite-shoulder', 'hit', 'Fights straight after', {
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit ? [{ stat: 'hit', value: 1, source: eff.name }] : [],
});

/** The units that can fight straight after `unit` with ability `sh`. */
export function shoulderPartners(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  sh: Shoulder,
): UnitState[] {
  const isHolder = (u: UnitState): boolean => abilitiesOf(scenario, u).some((a) => a.id === sh.id);
  const isMate = (u: UnitState): boolean =>
    has(scenario, u, sh.keyword, INFANTRY) && !has(scenario, u, HERO);
  const wants = isHolder(unit) ? isMate : isMate(unit) ? isHolder : undefined;
  if (!wants) return [];
  return rawEligibleFighters(scenario, state, unit.owner).filter(
    (u) =>
      u.id !== unit.id && !u.fought && wants(u) && unitsWithin(scenario, unit, u, COMBAT_RANGE),
  );
}

export function shoulderToShoulder(sh: Shoulder): void {
  passive(sh.id, sh.name, { kind: 'activated' });
  SHOULDERS.push(sh);
}

FIGHT_DECLARED.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  for (const sh of SHOULDERS) {
    if (sh.oncePerTurn && (s.players[player].usedOncePerTurn ?? []).includes(sh.id)) continue;
    const partners = shoulderPartners(scenario, s, unit, sh);
    if (partners.length === 0) continue;
    ask(ctx, player, SHOULDER_KEY, {
      title: sh.name,
      prompt: `Pick a unit to fight straight after ${unit.name}, adding 1 to hit rolls for its attacks this turn.`,
      options: unitChoices(partners),
      min: 0,
      max: 1,
      units: true,
      defaults: [partners[0]!.id],
      data: { ability: sh.id, first: unit.id },
    });
    return;
  }
});

ANSWERS.set(SHOULDER_KEY, (ctx, player, ids, data) => {
  const sh = SHOULDERS.find((x) => x.id === data['ability'])!;
  const next = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (!next) return;
  if (sh.oncePerTurn) {
    const p = ctx.s.players[player];
    p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), sh.id];
  }
  stateOf(ctx.s, player).shoulder = {
    first: String(data['first']),
    next: next.id,
    name: sh.name,
  };
  note(ctx, `${sh.name}: ${next.name} will fight next.`);
});

/** Has `unit` use a Fight ability now: a pile-in, then its attacks. */
export function fightNow(ctx: Ctx, unit: UnitState): void {
  unit.fought = true;
  ctx.s.stack.push({ t: 'targets', unit: unit.id, mode: 'fight' });
  if (pileInPrevented(ctx.s, unit)) return;
  ctx.s.stack.push({
    t: 'place',
    unit: unit.id,
    reason: 'pileIn',
    allowance: pileInDistance(ctx.scenario, ctx.s, unit),
    dice: [],
  });
}

FIGHT_DONE.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  const pair = readState(s, player).shoulder;
  if (pair?.first !== unit.id) return;
  delete stateOf(s, player).shoulder;
  const next = s.units[pair.next]!;
  if (
    s.phase !== 'combat' ||
    next.fought ||
    !rawEligibleFighters(scenario, s, player).some((u) => u.id === next.id)
  ) {
    return;
  }
  lay(ctx, unit, next.id, SHOULDER_HIT, pair.name, 'turn');
  note(ctx, `${pair.name}: ${next.name} fights next, with +1 to hit rolls this turn.`);
  fightNow(ctx, next);
});

// Forge a Path and Packdroth: a unit is picked as the hero starts to move, taken off the
// battlefield and set up near the hero once the move is over (I716).

interface Carry {
  id: string;
  name: string;
  keyword: string;
  /** `emerge`: more than 9" from enemy units; `maw`: not in combat. */
  gap: 'maw' | 'emerge';
  after?: (ctx: Ctx, hero: UnitState, unit: UnitState) => void;
}
const CARRIES: Carry[] = [];
const CARRY_KEY = 'khCarry';
const CARRY_RANGE = 6;

export function carries(def: Carry): void {
  passive(def.id, def.name, { kind: 'activated' });
  CARRIES.push(def);
}

/** The units a moving hero can take with it. */
export const carryTargets = (
  scenario: Scenario,
  state: GameState,
  hero: UnitState,
  keyword: string,
): UnitState[] =>
  friendsNear(
    scenario,
    state,
    hero,
    CARRY_RANGE,
    (u) => has(scenario, u, keyword, INFANTRY) && !inCombat(scenario, state, u) && !u.setUpThisTurn,
  );

HOOKS.afterActionChoices.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (s.active !== player || s.phase !== 'movement') return;
  const top = s.stack[s.stack.length - 1];
  if (
    top?.t !== 'place' ||
    top.extraMove ||
    !['normal', 'run', 'retreat'].includes(top.reason) ||
    readState(s, player).carried
  ) {
    return;
  }
  const hero = s.units[top.unit]!;
  if (hero.owner !== player) return;
  for (const def of CARRIES) {
    if (!abilitiesOf(scenario, hero).some((a) => a.id === def.id)) continue;
    const used = s.players[player].usedOncePerTurn ?? [];
    // Asked once per move: a declined question is not asked again for this unit this turn.
    if (used.includes(def.id) || hero.abilitiesUsed?.includes(def.id)) continue;
    const units = carryTargets(scenario, s, hero, def.keyword);
    if (units.length === 0) continue;
    hero.abilitiesUsed = [...(hero.abilitiesUsed ?? []), def.id];
    ask(ctx, player, CARRY_KEY, {
      title: def.name,
      prompt: `Pick a unit to go with ${hero.name}: it is set up again wholly within 6" of it after the move${def.gap === 'emerge' ? ', more than 9" from all enemy units' : ', not in combat'}.`,
      options: unitChoices(units),
      min: 0,
      max: 1,
      units: true,
      defaults: [],
      data: { ability: def.id, hero: hero.id },
    });
    return;
  }
});

ANSWERS.set(CARRY_KEY, (ctx, player, ids, data) => {
  const def = CARRIES.find((c) => c.id === data['ability'])!;
  const unit = ids[0] ? ctx.s.units[ids[0]] : undefined;
  if (!unit) return;
  const p = ctx.s.players[player];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), def.id];
  stateOf(ctx.s, player).carried = {
    by: String(data['hero']),
    unit: unit.id,
    name: def.name,
    gap: def.gap,
  };
  unit.status = 'reserve';
  note(ctx, `${def.name}: ${unit.name} goes with ${ctx.s.units[String(data['hero'])]!.name}.`);
});

/** Puts a carried unit that was not set up back where it stood, or beside where there is room. */
function putBack(ctx: Ctx, unit: UnitState): void {
  const { scenario, s } = ctx;
  unit.status = 'battlefield';
  const others = unitsOf(s, unit.owner)
    .concat(unitsOf(s, opponent(unit.owner)))
    .filter((u) => u.id !== unit.id)
    .flatMap((u) => unitFootprints(scenario, u));
  const from = unit.models.map((m) => ({ x: m.x, y: m.y }));
  for (let ring = 0; ring <= 20; ring++) {
    for (let k = 0; k < (ring === 0 ? 1 : 16); k++) {
      const a = (k * Math.PI) / 8;
      unit.models.forEach((m, i) => {
        m.x = from[i]!.x + Math.cos(a) * ring;
        m.y = from[i]!.y + Math.sin(a) * ring;
      });
      const fps = unitFootprints(scenario, unit);
      if (
        fps.every((fp) => footprintInsidePolygon(fp, boardPolygon(scenario))) &&
        !fps.some((fp) => others.some((o) => footprintsOverlap(fp, o))) &&
        !inCombat(scenario, s, unit)
      ) {
        return;
      }
    }
  }
  unit.models.forEach((m, i) => Object.assign(m, from[i]));
}

HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  const carried = readState(s, player).carried;
  if (!carried) return;
  const unit = s.units[carried.unit]!;
  if (s.stack.some((f) => f.t === 'place' && (f.unit === carried.by || f.unit === unit.id))) return;
  const hero = s.units[carried.by]!;
  const moved = ctx.events.some((e) => e.t === 'moved' && e.unit === hero.id);
  if (moved && hero.status === 'battlefield' && unit.status === 'reserve') {
    s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: relocateGap(carried.gap),
      relocate: { kind: carried.gap, reach: CARRY_RANGE, target: hero.id },
    });
    return;
  }
  delete stateOf(s, player).carried;
  if (unit.status === 'reserve') {
    putBack(ctx, unit);
    note(ctx, `${carried.name}: ${unit.name} stays where it was.`);
    return;
  }
  const def = CARRIES.find((c) => c.name === carried.name);
  if (hero.status === 'battlefield' || moved) def?.after?.(ctx, hero, unit);
});

// ─── KH6b: Thrynn ─────────────────────────────────────────────────────────────────

export const STEADFAST_ID = '79e1-a049-280e-a34e';
export const SHOULDER_ID = '49c0-f310-4b87-fe31';
const STEADFAST_RANGE = 6;
const STEADFAST_MAX = 3;

const markedNear = (scenario: Scenario, state: GameState, unit: UnitState): number =>
  friendsNear(scenario, state, unit, STEADFAST_RANGE, (u) => isGrudging(scenario, state, u)).length;

activated(
  {
    id: STEADFAST_ID,
    name: 'Steadfast Retribution',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    can: (sc, s, unit) => inCombat(sc, s, unit) && markedNear(sc, s, unit) > 0,
    use: (ctx, unit) => {
      const n = Math.min(STEADFAST_MAX, markedNear(ctx.scenario, ctx.s, unit));
      lay(ctx, unit, unit.id, STEADFAST_ID, 'Steadfast Retribution', 'phase', { n });
      note(ctx, `Steadfast Retribution: +${n} Attacks to ${unit.name}'s melee weapons.`);
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.kind === 'melee' && !isCompanion(weapon)
        ? plusAttacks(weapon, Number(eff.data?.['n'] ?? 0))
        : weapon,
  },
);

shoulderToShoulder({
  id: SHOULDER_ID,
  name: 'Fight Shoulder to Shoulder',
  keyword: KROMDRON,
  oncePerTurn: true,
});

// ─── KH6b: the Runewright ─────────────────────────────────────────────────────────

export const GRUDGEMENT_ID = '97e1-b905-4bd8-7852';
export const RHYTHMIC_HAMMERING_ID = '521b-7c6e-e8bb-e666';
const HAMMERING = 'Rhythmic Hammering';
const HAMMER_KEY = 'khHammer';
const HAMMER_RANGE = 3;
const RUNE_LORES = ['Reverberations of the Runes', 'Resonance of the Runes'];

passive(GRUDGEMENT_ID, 'Grudgement of the Forge', {
  passiveGrants: (unit, scenario, state) =>
    isGrudging(scenario, state, unit) ? { unbindBonus: 1, banishBonus: 1 } : {},
});

/** Whether the spell `id` belongs to one of the two rune lores. */
const isRune = (scenario: Scenario, player: PlayerId, id: string | undefined): boolean => {
  const lore = scenario.armies[player].spellLore;
  return !!lore && RUNE_LORES.includes(lore.name) && lore.abilities.some((a) => a.id === id);
};

const HAMMERED = part(RHYTHMIC_HAMMERING_ID, 'declared', HAMMERING, {});

// Declared with the spell; the first roll is then made once the spell is cast, and each further
// one is asked about (I717).
passive(RHYTHMIC_HAMMERING_ID, HAMMERING, {
  kind: 'activated',
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, _state, holder, actor, abilityId) =>
      holder.id === actor.id && isRune(scenario, holder.owner, abilityId),
    use: (ctx, holder) => {
      lay(ctx, holder, holder.id, HAMMERED, HAMMERING, 'phase');
      return 0;
    },
  },
});

/** Drops the declaration once the spell it was made for is over. */
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  if (!s.effects?.some((e) => e.id === HAMMERED && e.owner === player)) return;
  if (s.stack.length === 0) s.effects = s.effects.filter((e) => e.id !== HAMMERED);
});

/** What a rune does once it is cast, at the range it has then. */
type RuneEffect = (ctx: Ctx, caster: UnitState, range: number) => void;
const CAST_RUNES = new Map<
  string,
  { range: number; value: number; name: string; use: RuneEffect }
>();

/** Registers a spell of the rune lores: it reaches `range` from its caster, more when hammered. */
export function rune(
  id: string,
  name: string,
  value: number,
  range: number,
  use: RuneEffect,
  extra: Partial<AbilityDefinition> = {},
): void {
  CAST_RUNES.set(id, { range, value, name, use });
  registerAbility({
    id,
    name,
    kind: 'spell',
    bsdata: true,
    castingValue: value,
    resolve: ({ ctx, unit }) => {
      const hammered = effectsOnUnit(ctx.s, unit.id).some((e) => e.id === HAMMERED);
      if (hammered) hammer(ctx, unit, id, range);
      else use(ctx, unit, range);
    },
    ...extra,
  });
}

/** One rhythmic hammering roll: lower than the casting value, the spell fails. */
function hammer(ctx: Ctx, unit: UnitState, id: string, range: number): void {
  const spell = CAST_RUNES.get(id)!;
  const bonus = isGrudging(ctx.scenario, ctx.s, unit) ? 1 : 0;
  const dice = roll2D6(ctx);
  ctx.events.push({ t: 'roll', player: unit.owner, label: HAMMERING, dice });
  if (dice[0] + dice[1] + bonus < spell.value) {
    note(
      ctx,
      `${HAMMERING}: ${dice[0] + dice[1] + bonus} is lower than ${spell.value}, ${spell.name} fails.`,
    );
    return;
  }
  const reach = range + HAMMER_RANGE;
  ask(ctx, unit.owner, HAMMER_KEY, {
    title: HAMMERING,
    prompt: `${spell.name} now reaches ${reach}". Hammer again for 3" more? On a roll lower than ${spell.value}${bonus ? ' (you add 1)' : ''} the spell fails.`,
    options: [
      { id: 'stop', label: `Cast it at ${reach}"` },
      { id: 'again', label: 'Hammer again' },
    ],
    min: 1,
    max: 1,
    defaults: ['stop'],
    data: { unit: unit.id, spell: id, range: reach },
  });
}

ANSWERS.set(HAMMER_KEY, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const id = String(data['spell']);
  const range = Number(data['range']);
  if (ids[0] === 'again') hammer(ctx, unit, id, range);
  else CAST_RUNES.get(id)!.use(ctx, unit, range);
});

// ─── KH6b: Hjulda Drakkblud ───────────────────────────────────────────────────────

export const BOOK_ID = '8670-ada2-59da-a8f6';
export const TALISMAN_ID = 'ba60-9726-bbaa-be97';
export const LAST_OF_HER_CLAN_ID = 'beba-290b-51b8-197d';
const BOOK_KEY = 'khBook';
const BOOK_CONTROL = 3;
const LAST_KEY = 'khLastOfHerClan';
const LAST_TARGETS = 2;

const holdersOf = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  id: string,
): UnitState[] => withAbility(scenario, state, player, id);

standing(BOOK_ID, 'Book of Fallen Holds', {
  kind: 'activated',
  effectAuraGrants: (eff, unit, scenario, state) => {
    const foe = state.units[readState(state, eff.owner).grudged ?? ''];
    if (state.phase !== 'charge' || unit.owner !== eff.owner || foe?.status !== 'battlefield') {
      return {};
    }
    return holdersOf(scenario, state, eff.owner, BOOK_ID).some(
      (h) =>
        underAura(scenario, h, unit, HERO_AURA) &&
        unitsWithin(scenario, h, foe, HERO_AURA) &&
        visibleInAura(scenario, state, h, foe),
    )
      ? { chargeReroll: 'Book of Fallen Holds' }
      : {};
  },
  effectAuraControlScoreBonus: (eff, unit, scenario, state) => {
    const id = readState(state, eff.owner).grudged;
    if (!id || state.units[id]?.status === 'battlefield' || unit.owner !== eff.owner) return 0;
    return holdersOf(scenario, state, eff.owner, BOOK_ID).some((h) =>
      underAura(scenario, h, unit, HERO_AURA),
    )
      ? BOOK_CONTROL
      : 0;
  },
});

/** Book of Fallen Holds, Start of First Battle Round: an enemy unit, in reserve too. */
HOOKS.startOfRound.push((ctx, player) => {
  const { scenario, s } = ctx;
  if (s.round !== 1 || !armyHas(scenario, player, BOOK_ID)) return;
  const foes = s.unitOrder
    .map((id) => s.units[id]!)
    .filter((u) => u.owner !== player && u.status !== 'destroyed' && isArmyUnit(scenario, u))
    .sort((a, b) => (profileOf(scenario, b).points ?? 0) - (profileOf(scenario, a).points ?? 0));
  if (foes.length === 0) return;
  ask(ctx, player, BOOK_KEY, {
    title: 'Book of Fallen Holds',
    prompt:
      'Pick an enemy unit to be grudged. Near it, units around Hjulda can re-roll charge rolls; once it is off the battlefield they add 3 to their control scores.',
    options: unitChoices(foes),
    min: 1,
    max: 1,
    units: true,
    defaults: [foes[0]!.id],
  });
});

ANSWERS.set(BOOK_KEY, (ctx, player, ids) => {
  stateOf(ctx.s, player).grudged = ids[0]!;
  note(ctx, `Book of Fallen Holds: ${ctx.s.units[ids[0]!]!.name} is grudged.`);
});

standing(TALISMAN_ID, 'Talisman of the Lost Karak', {
  effectModifiers: (eff, sit, scenario, state) =>
    sit.mode === 'fight' &&
    sit.attacker.owner === eff.owner &&
    isKhazalite(scenario, sit.attacker) &&
    has(scenario, sit.attacker, INFANTRY) &&
    !has(scenario, sit.attacker, HERO) &&
    holdersOf(scenario, state, eff.owner, TALISMAN_ID).some(
      (h) => unitsWithin(scenario, h, sit.attacker, 3) && inCombat(scenario, state, h),
    )
      ? [{ stat: 'hit', value: 1, source: 'Talisman of the Lost Karak' }]
      : [],
});

const LAST_EFFECT = part(LAST_OF_HER_CLAN_ID, 'ward', 'Last of Her Clan', {
  ignoresFirstDamage: (_scenario, state, unit) =>
    effectsOnUnit(state, unit.id).some((e) => e.id === `${LAST_OF_HER_CLAN_ID}:ward`),
});

activated({
  id: LAST_OF_HER_CLAN_ID,
  name: 'Last of Her Clan',
  phase: 'hero',
  turn: 'your',
  limit: 'unitTurn',
  use: (ctx, unit) => {
    const others = friendsNear(
      ctx.scenario,
      ctx.s,
      unit,
      HERO_AURA,
      (u) => !has(ctx.scenario, u, HERO),
    );
    if (others.length === 0) {
      protectClan(ctx, unit, []);
      return;
    }
    ask(ctx, unit.owner, LAST_KEY, {
      title: 'Last of Her Clan',
      prompt: `Pick up to 2 units to protect with ${unit.name}: until your next turn the first damage point each phase is ignored${isGrudging(ctx.scenario, ctx.s, unit) ? '' : ' (on a 3+ for each)'}.`,
      options: unitChoices(others),
      min: 0,
      max: Math.min(LAST_TARGETS, others.length),
      units: true,
      defaults: others.slice(0, LAST_TARGETS).map((u) => u.id),
      data: { unit: unit.id },
    });
  },
});

function protectClan(ctx: Ctx, unit: UnitState, others: string[]): void {
  const sure = isGrudging(ctx.scenario, ctx.s, unit);
  for (const id of [unit.id, ...others]) {
    const target = ctx.s.units[id]!;
    if (!sure && abilityRoll(ctx, unit.owner, `Last of Her Clan (${target.name})`) < 3) continue;
    lay(ctx, unit, id, LAST_EFFECT, 'Last of Her Clan', 'startOfNextTurn');
    note(ctx, `Last of Her Clan: ${target.name} ignores the first damage point each phase.`);
  }
}

ANSWERS.set(LAST_KEY, (ctx, _player, ids, data) =>
  protectClan(ctx, ctx.s.units[String(data['unit'])]!, ids),
);

// ─── KH6b: the two War Thrones ────────────────────────────────────────────────────

export const THRONE_DAMAGED_ID = '51c5-7b2c-4b7b-e84c';
export const HIGH_THRONE_DAMAGED_ID = '7a09-7da1-3ddf-2577';
export const DEFEND_THRONE_ID = '7821-32c9-2f83-45fb';
export const DEFEND_HIGH_THRONE_ID = '4f9a-5a71-db8a-07c2';
export const KARAK_COUNCIL_ID = '303f-3bcb-43a4-8913';
export const HIGH_COUNCIL_ID = 'f9e6-6ec4-f558-f944';
export const FORGE_A_PATH_ID = '2995-2839-d984-3db1';
export const TECTONIC_IMPACT_ID = '6b88-9234-796e-c088';
export const HIGH_KYNGS_IRE_ID = 'cc0c-d7b6-0035-1c10';
export const TIDE_OF_STONE_ID = '8be3-1e86-f39c-f737';

for (const id of [THRONE_DAMAGED_ID, HIGH_THRONE_DAMAGED_ID]) {
  battleDamaged(id, "Karak War Council's Armoury");
}

// Defend the Throne! and Defend the High Throne!, Start of Any Turn: 1 unit, and 1 more for each
// grudge mark the throne has. The reach grows with its marks too.

const DEFEND_KEY = 'khDefend';
const DEFEND_REACH = 6;
const DEFEND_REACH_PER_MARK = 3;
const DEFENCES: { id: string; name: string }[] = [
  { id: DEFEND_THRONE_ID, name: 'Defend the Throne!' },
  { id: DEFEND_HIGH_THRONE_ID, name: 'Defend the High Throne!' },
];

const defended = (
  eff: ActiveEffect,
  unit: UnitState,
  scenario: Scenario,
  state: GameState,
): boolean => {
  const throne = state.units[eff.sourceUnit];
  return (
    unit.id === eff.targetUnit &&
    throne?.status === 'battlefield' &&
    unitWhollyWithin(
      scenario,
      throne,
      unit,
      DEFEND_REACH + DEFEND_REACH_PER_MARK * grudgeMarks(scenario, state, throne),
    )
  );
};

for (const { id, name } of DEFENCES) {
  passive(id, name, {
    kind: 'activated',
    effectWeaponFor: (eff, unit, weapon, scenario, state) =>
      weapon.kind === 'melee' && !isCompanion(weapon) && defended(eff, unit, scenario, state)
        ? {
            ...weapon,
            abilities: [...weapon.abilities, { t: 'anti', keyword: 'CHARGE', rend: 1 }],
          }
        : weapon,
  });
}
MARK_EFFECTS.set(DEFEND_HIGH_THRONE_ID, (eff, unit, marks, scenario, state) =>
  marks === 0 && defended(eff, unit, scenario, state) ? 1 : marks,
);

HOOKS.startOfTurn.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const { id, name } of DEFENCES) {
    for (const throne of withAbility(scenario, s, player, id)) {
      const units = friendsNear(scenario, s, throne, HERO_AURA, () => true);
      if (units.length === 0) continue;
      const max = Math.min(units.length, 1 + grudgeMarks(scenario, s, throne));
      const picks = [...units].sort(
        (a, b) => Number(has(scenario, a, HERO)) - Number(has(scenario, b, HERO)),
      );
      ask(ctx, player, DEFEND_KEY, {
        title: name,
        prompt: `Pick up to ${max} unit(s) near ${throne.name}: this turn, while near it, their melee weapons have Anti-charge (+1 Rend)${id === DEFEND_HIGH_THRONE_ID ? ', and a unit with no grudge marks counts as having 1' : ''}.`,
        options: unitChoices(units),
        min: 0,
        max,
        units: true,
        defaults: picks.slice(0, max).map((u) => u.id),
        data: { ability: id, throne: throne.id },
      });
    }
  }
});

ANSWERS.set(DEFEND_KEY, (ctx, _player, ids, data) => {
  const def = DEFENCES.find((d) => d.id === data['ability'])!;
  const throne = ctx.s.units[String(data['throne'])]!;
  for (const id of ids) lay(ctx, throne, id, def.id, def.name, 'turn');
});

// The war councils, Your Hero Phase: 1 of 3 effects until the start of your next turn.

const COUNCIL_KEY = 'khCouncil';
const COUNCIL_TARGET_KEY = 'khCouncilTarget';

interface Counsel {
  id: string;
  name: string;
  text: string;
  /** The effect it lays, on the throne itself or on its target. */
  effect: string;
  targets?: (scenario: Scenario, state: GameState, throne: UnitState) => UnitState[];
  /** The dice roll it needs, if any. */
  roll?: number;
}

const PASSAGE: Counsel = {
  id: 'passage',
  name: "Stonesmith's Passage",
  text: '+2" Move to Infantry wholly within 12", and no damage from their retreats',
  effect: part(KARAK_COUNCIL_ID, 'passage', "Stonesmith's Passage", {
    effectAuraGrants: (eff, unit, scenario, state) =>
      unit.owner === eff.owner &&
      has(scenario, unit, INFANTRY) &&
      nearSource(eff, unit, scenario, state)
        ? { moveBonus: 2, noRetreatDamage: true }
        : {},
  }),
};
const ACCUSATION: Counsel = {
  id: 'accusation',
  name: "Grudgebearer's Accusation",
  text: 'your Infantry ignore Guarded Hero on an enemy Hero within 18" when picking targets to shoot',
  effect: part(KARAK_COUNCIL_ID, 'accusation', "Grudgebearer's Accusation", {
    effectIgnoresGuardedHero: (eff, attacker, scenario) =>
      attacker.owner === eff.owner &&
      isKhazalite(scenario, attacker) &&
      has(scenario, attacker, INFANTRY),
  }),
  targets: (sc, s, throne) => foesNear(sc, s, throne, 18, (e) => has(sc, e, HERO)),
};
const PROTECTION: Counsel = {
  id: 'protection',
  name: "Holdseeker's Protection",
  text: 'on a 3+, weapon abilities do nothing in attacks against a unit wholly within 12"',
  effect: part(KARAK_COUNCIL_ID, 'protection', "Holdseeker's Protection", {
    effectWeaponAgainst: (eff, sit) =>
      sit.target.id === eff.targetUnit
        ? { ...sit.weapon, abilities: sit.weapon.abilities.filter((a) => a.t === 'companion') }
        : undefined,
  }),
  targets: (sc, s, throne) => friendsNear(sc, s, throne, HERO_AURA, () => true),
  roll: 3,
};
const DISRUPTION: Counsel = {
  id: 'disruption',
  name: "Stonesmith's Disruption",
  text: 'an enemy unit within 12" has a maximum control score of 1',
  effect: part(HIGH_COUNCIL_ID, 'disruption', "Stonesmith's Disruption", {
    effectMaxControlScore: () => 1,
  }),
  targets: (sc, s, throne) => foesNear(sc, s, throne, 12),
};
const DENUNCIATION: Counsel = {
  id: 'denunciation',
  name: "Grudgebearer's Denunciation",
  text: 'units wholly within 12" can charge after a retreat, and their retreats do no damage',
  effect: part(HIGH_COUNCIL_ID, 'denunciation', "Grudgebearer's Denunciation", {
    effectAuraGrants: (eff, unit, scenario, state) =>
      unit.owner === eff.owner && nearSource(eff, unit, scenario, state)
        ? { retreatAndCharge: true, noRetreatDamage: true }
        : {},
  }),
};
const GUIDANCE: Counsel = {
  id: 'guidance',
  name: "Holdseeker's Guidance",
  text: '+1 to casting, chanting and banishment rolls for units wholly within 12"',
  effect: part(HIGH_COUNCIL_ID, 'guidance', "Holdseeker's Guidance", {
    effectAuraGrants: (eff, unit, scenario, state) =>
      unit.owner === eff.owner && nearSource(eff, unit, scenario, state)
        ? { castingBonus: 1, banishBonus: 1 }
        : {},
  }),
};
const COUNSELS = [PASSAGE, ACCUSATION, PROTECTION, DISRUPTION, DENUNCIATION, GUIDANCE];

const council = (
  id: string,
  name: string,
  limit: 'armyTurn' | 'unitTurn',
  counsels: Counsel[],
): void =>
  activated({
    id,
    name,
    phase: 'hero',
    turn: 'your',
    limit,
    use: (ctx, throne) => {
      const open = counsels.filter(
        (c) => !c.targets || c.targets(ctx.scenario, ctx.s, throne).length > 0,
      );
      askEffect(
        ctx,
        throne.owner,
        COUNCIL_KEY,
        name,
        'Pick 1 effect to last until the start of your next turn.',
        open.map((c) => ({ id: c.id, label: `${c.name}: ${c.text}` })),
        { unit: throne.id },
      );
    },
  });
council(KARAK_COUNCIL_ID, 'Karak War Council', 'armyTurn', [PASSAGE, ACCUSATION, PROTECTION]);
council(HIGH_COUNCIL_ID, "High Kyng's War Council", 'unitTurn', [
  GUIDANCE,
  DENUNCIATION,
  DISRUPTION,
]);

function takeCounsel(ctx: Ctx, throne: UnitState, counsel: Counsel, target: UnitState): void {
  if (counsel.roll && abilityRoll(ctx, throne.owner, counsel.name) < counsel.roll) return;
  lay(ctx, throne, target.id, counsel.effect, counsel.name, 'startOfNextTurn');
  note(
    ctx,
    `${counsel.name} ${target.id === throne.id ? 'takes effect' : `is used on ${target.name}`} until your next turn.`,
  );
}

ANSWERS.set(COUNCIL_KEY, (ctx, player, ids, data) => {
  const throne = ctx.s.units[String(data['unit'])]!;
  const counsel = COUNSELS.find((c) => c.id === ids[0])!;
  const targets = counsel.targets?.(ctx.scenario, ctx.s, throne);
  if (!targets) {
    takeCounsel(ctx, throne, counsel, throne);
    return;
  }
  ask(ctx, player, COUNCIL_TARGET_KEY, {
    title: counsel.name,
    prompt: `Pick a unit: ${counsel.text}.`,
    options: unitChoices(targets),
    min: 1,
    max: 1,
    units: true,
    defaults: [targets[0]!.id],
    data: { unit: throne.id, counsel: counsel.id },
  });
});

ANSWERS.set(COUNCIL_TARGET_KEY, (ctx, _player, ids, data) =>
  takeCounsel(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    COUNSELS.find((c) => c.id === data['counsel'])!,
    ctx.s.units[ids[0]!]!,
  ),
);

carries({ id: FORGE_A_PATH_ID, name: 'Forge a Path', keyword: KROMDRON, gap: 'emerge' });

activated({
  id: TECTONIC_IMPACT_ID,
  name: 'Tectonic Impact',
  phase: 'charge',
  turn: 'any',
  limit: 'armyTurn',
  can: (_sc, _s, unit) => unit.charged,
  targets: (sc, s, unit) => foesNear(sc, s, unit, 1),
  use: (ctx, unit, target) => {
    const roll = abilityRoll(ctx, unit.owner, 'Tectonic Impact');
    if (roll >= 3) inflictMortalDamage(ctx, target, roll, 'Tectonic Impact');
  },
});

// Stirring the High Kyng's Ire, Start of Battle Round: the opponent chooses for the Hero (I718).

const IRE = "Stirring the High Kyng's Ire";
const IRE_KEY = 'khIre';
const IRE_ANSWER_KEY = 'khIreAnswer';
const ACCEPTED = part(HIGH_KYNGS_IRE_ID, 'accepted', `${IRE} (accepted)`, {
  effectModifiers: (eff, sit, scenario) =>
    sit.mode === 'fight' &&
    sit.target.id === eff.targetUnit &&
    sit.attacker.owner === eff.owner &&
    isKhazalite(scenario, sit.attacker)
      ? [{ stat: 'hit', value: 1, source: IRE }]
      : [],
});
const REJECTED = part(HIGH_KYNGS_IRE_ID, 'rejected', `${IRE} (rejected)`, {
  effectGrants: () => ({ cannotUseCommands: true }),
});
ROUND_EFFECTS.add(ACCEPTED).add(REJECTED);
passive(HIGH_KYNGS_IRE_ID, IRE, { kind: 'activated' });

HOOKS.startOfRound.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const kyng of withAbility(scenario, s, player, HIGH_KYNGS_IRE_ID)) {
    const accused = readState(s, player).accused ?? [];
    const heroes = foesNear(
      scenario,
      s,
      kyng,
      18,
      (e) => has(scenario, e, HERO) && !accused.includes(e.id),
    );
    if (heroes.length === 0) continue;
    ask(ctx, player, IRE_KEY, {
      title: IRE,
      prompt:
        'Pick a visible enemy Hero to accuse. Your opponent chooses: accept (your units add 1 to hit rolls for combat attacks against it) or reject (it cannot use commands), for this battle round.',
      options: unitChoices(heroes),
      min: 0,
      max: 1,
      units: true,
      defaults: [heroes[0]!.id],
      data: { unit: kyng.id },
    });
  }
});

ANSWERS.set(IRE_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  const st = stateOf(ctx.s, player);
  st.accused = [...(st.accused ?? []), ids[0]];
  const target = ctx.s.units[ids[0]]!;
  ask(ctx, opponent(player), IRE_ANSWER_KEY, {
    title: IRE,
    prompt: `${target.name} is accused. For this battle round, accept (enemy units add 1 to hit rolls for combat attacks against it) or reject (it cannot use commands).`,
    options: [
      { id: 'reject', label: 'Reject the accusation' },
      { id: 'accept', label: 'Accept the accusation' },
    ],
    min: 1,
    max: 1,
    defaults: ['reject'],
    data: { unit: String(data['unit']), target: target.id },
  });
});

ANSWERS.set(IRE_ANSWER_KEY, (ctx, _player, ids, data) => {
  const kyng = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  const accepted = ids[0] === 'accept';
  layForRound(ctx, kyng, target.id, accepted ? ACCEPTED : REJECTED, IRE);
  note(ctx, `${IRE}: ${target.name} ${accepted ? 'accepts' : 'rejects'} the accusation.`);
});

// Tide of Stone, Any Movement Phase: 2D6" in your own (its move for the turn), D6" in the
// opponent's. It crosses models and combat ranges like a flying unit (I719).

const TIDE = 'Tide of Stone';
const TIDE_KEY = 'khTide';
const TIDE_FLY = part(TIDE_OF_STONE_ID, 'fly', TIDE, {
  effectGrants: () => ({ keywords: ['FLY'] }),
});

activated(
  {
    id: TIDE_OF_STONE_ID,
    name: TIDE,
    phase: 'movement',
    turn: 'any',
    limit: 'armyTurn',
    can: (_sc, s, unit) => !unit.setUpThisTurn && (s.active !== unit.owner || unit.moved === null),
    use: (ctx, unit) => {
      const own = ctx.s.active === unit.owner;
      const dice = d6s(ctx, own ? 2 : 1);
      ctx.events.push({ t: 'roll', player: unit.owner, label: TIDE, dice });
      if (own) unit.moved = 'normal';
      stateOf(ctx.s, unit.owner).tide = { unit: unit.id, before: unit.passedAcross ?? [] };
      lay(ctx, unit, unit.id, TIDE_FLY, TIDE, 'phase');
      ctx.s.stack.push({
        t: 'place',
        unit: unit.id,
        reason: 'normal',
        allowance: dice.reduce((a, b) => a + b, 0),
        dice,
        extraMove: true,
      });
    },
  },
  { tracksPassedAcross: true },
);

HOOKS.afterActionChoices.push((ctx, player) => {
  const { s } = ctx;
  const tide = readState(s, player).tide;
  if (!tide || s.stack.some((f) => f.t === 'place' && f.unit === tide.unit)) return;
  delete stateOf(s, player).tide;
  const unit = s.units[tide.unit]!;
  s.effects = (s.effects ?? []).filter((e) => e.id !== TIDE_FLY);
  const crossed = (unit.passedAcross ?? [])
    .filter((id) => !tide.before.includes(id))
    .flatMap((id) => (s.units[id]?.status === 'battlefield' ? [s.units[id]!] : []));
  if (crossed.length === 0) return;
  ask(ctx, player, TIDE_KEY, {
    title: TIDE,
    prompt: `Pick an enemy unit that ${unit.name} passed across: on a 3+, it suffers mortal damage equal to the roll.`,
    options: unitChoices(crossed),
    min: 1,
    max: 1,
    units: true,
    defaults: [crossed[0]!.id],
  });
});

ANSWERS.set(TIDE_KEY, (ctx, player, ids) => {
  const roll = abilityRoll(ctx, player, TIDE);
  if (roll >= 3) inflictMortalDamage(ctx, ctx.s.units[ids[0]!]!, roll, TIDE);
});

// ─── KH6b: the Gholems ────────────────────────────────────────────────────────────

export const RUNES_OF_GAZUL_ID = '772f-2164-abae-36db';
export const ARMOUR_CRUSHING_ID = '568e-10bc-8519-05ce';
export const ICONS_OF_VALAYA_ID = '3e50-7d40-08d0-ad42';
export const SHIELD_STRIKE_ID = 'e96d-7bc9-bd95-8872';
const CRUSHING = 'Armour-crushing Swings';
const CRUSHING_KEY = 'khCrushing';

passive(RUNES_OF_GAZUL_ID, 'Runes of Gazul', {
  passiveGrants: (unit, scenario) => ({
    weaponWardPenalty: Object.fromEntries(
      profileOf(scenario, unit)
        .weapons.filter((w) => w.kind === 'melee')
        .map((w) => [w.name.trim(), 1]),
    ),
  }),
});

const SIDESTEPPED = part(ARMOUR_CRUSHING_ID, 'sidestep', `${CRUSHING} (sidestep)`, {
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [{ stat: 'hit', value: -1, source: `${CRUSHING} (sidestep)` }]
      : [],
});
const CRUSHED = part(ARMOUR_CRUSHING_ID, 'crushed', CRUSHING, {
  effectModifiers: (eff, sit) =>
    sit.target.id === eff.targetUnit ? [{ stat: 'save', value: -1, source: CRUSHING }] : [],
});

activated({
  id: ARMOUR_CRUSHING_ID,
  name: CRUSHING,
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  targets: foesToStrike,
  use: (ctx, unit, target) =>
    ask(ctx, opponent(unit.owner), CRUSHING_KEY, {
      title: CRUSHING,
      prompt: `Will ${target.name} sidestep? If it does, it subtracts 1 from hit rolls for its attacks this turn, but the roll to subtract 1 from its save rolls is 1 lower.`,
      options: [
        { id: 'stand', label: 'Do not sidestep' },
        { id: 'sidestep', label: 'Sidestep' },
      ],
      min: 1,
      max: 1,
      defaults: ['stand'],
      data: { unit: unit.id, target: target.id },
    }),
});

ANSWERS.set(CRUSHING_KEY, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  const stepped = ids[0] === 'sidestep';
  if (stepped) lay(ctx, unit, target.id, SIDESTEPPED, `${CRUSHING} (sidestep)`, 'turn');
  const roll = abilityRoll(ctx, unit.owner, CRUSHING) - (stepped ? 1 : 0);
  if (roll < profileOf(ctx.scenario, target).save) return;
  lay(ctx, unit, target.id, CRUSHED, CRUSHING, 'turn');
  note(ctx, `${CRUSHING}: ${target.name} subtracts 1 from save rolls this turn.`);
});

/** Called for each friendly unit destroyed by an action, before anything else about it. */
export const WHEN_DESTROYED = new Map<string, (ctx: Ctx, unit: UnitState) => void>();

HOOKS.afterAction.push((ctx, player) => {
  for (const ev of ctx.events) {
    if (ev.t !== 'damage' || !ev.destroyed) continue;
    const unit = ctx.s.units[ev.unit];
    if (unit?.owner !== player) continue;
    for (const a of abilitiesOf(ctx.scenario, unit)) WHEN_DESTROYED.get(a.id)?.(ctx, unit);
  }
});

passive(ICONS_OF_VALAYA_ID, 'Icons of Valaya');
WHEN_DESTROYED.set(ICONS_OF_VALAYA_ID, (ctx, unit) => {
  for (const u of khazaliteUnits(ctx.scenario, ctx.s, unit.owner)) {
    if (has(ctx.scenario, u, VALAYAN) && !has(ctx.scenario, u, GHOLEM)) {
      giveMark(ctx, u, 'Icons of Valaya');
    }
  }
});

activated(
  {
    id: SHIELD_STRIKE_ID,
    name: 'Shield Strike',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    can: (_sc, _s, unit) => unit.charged,
    targets: (sc, s, unit) =>
      enemiesOrTerrainWithin(sc, s, unit, 1).filter((e) => isUnitVisible(sc, s, unit, e)),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Shield Strike') < 3) return;
      lay(ctx, unit, target.id, SHIELD_STRIKE_ID, 'Shield Strike', 'turn');
      note(ctx, `Shield Strike: ${target.name} has Strike-last this turn.`);
    },
  },
  { effectGrants: () => ({ keywords: ['STRIKE-LAST'] }) },
);

// ─── KH6c: Gotrek Gurnisson ───────────────────────────────────────────────────────
// Indifferent and Pragmatic is in `khazaliteCore.ts` (`canBeMarked`).

export const TOO_STUBBORN_ID = '9495-7a6c-bd13-3c1d';
export const GLORIOUS_DOOM_ID = 'ec75-89b8-4e9b-beed';
const STUBBORN = 'Too Stubborn to Die';

passive(TOO_STUBBORN_ID, STUBBORN, {
  saveFromDestruction: (ctx, unit) => {
    const { scenario, s } = ctx;
    if (!abilitiesOf(scenario, unit).some((a) => a.id === TOO_STUBBORN_ID)) return false;
    if (usedThisBattle(s, unit.owner, TOO_STUBBORN_ID)) return false;
    markUsedThisBattle(s, unit.owner, TOO_STUBBORN_ID);
    if (abilityRoll(ctx, unit.owner, STUBBORN) < 3) return false;
    // It stood at its last health point, as for Loyal Unto Death (I175).
    const health = profileOf(scenario, unit).health;
    unit.damage = health;
    healUnit(ctx, unit, rollD3(ctx, unit.owner, `${STUBBORN}: Heal (D3)`), STUBBORN);
    if (unit.damage >= health) unit.damage = health - 1;
    note(ctx, `${STUBBORN}: ${unit.name} is not destroyed.`);
    return true;
  },
});

const isDoom = (scenario: Scenario, unit: UnitState): boolean =>
  has(scenario, unit, HERO) || has(scenario, unit, MONSTER);

passive(GLORIOUS_DOOM_ID, 'A Glorious Doom', {
  fightTargets: (scenario, _state, targets) => {
    const dooms = targets.filter((t) => isDoom(scenario, t));
    return dooms.length > 0 ? dooms : targets;
  },
  weaponFor: (unit, weapon, scenario, state) => {
    if (weapon.kind !== 'melee') return weapon;
    const n = foesInCombat(scenario, state, unit).filter((e) => isDoom(scenario, e)).length;
    return n > 0 ? plusAttacks(weapon, 2 * n) : weapon;
  },
});

// ─── KH6d: the Auric Runesmiter ───────────────────────────────────────────────────

export const RIGHTEOUS_WRATH_ID = 'ec48-f123-ba58-612a';
export const MAGMIC_PASSAGE_ID = '7c29-1e80-83a3-e3de';

passive(RIGHTEOUS_WRATH_ID, 'Righteous Wrath', {
  passiveGrants: (unit, scenario, state) =>
    isGrudging(scenario, state, unit) ? { chantingBonus: 1 } : {},
});

activated(
  {
    id: MAGMIC_PASSAGE_ID,
    name: 'Magmic Passage',
    phase: 'movement',
    turn: 'your',
    limit: 'armyTurn',
    targets: (sc, s, unit) =>
      [unit, ...friendsNear(sc, s, unit, HERO_AURA, () => true)].filter((u) =>
        has(sc, u, GRIMMDRON, INFANTRY),
      ),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Magmic Passage') < 3) return;
      lay(ctx, unit, target.id, MAGMIC_PASSAGE_ID, 'Magmic Passage', 'startOfNextTurn');
      note(ctx, `Magmic Passage: +2" Move to ${target.name} until your next turn.`);
    },
  },
  { effectGrants: () => ({ moveBonus: 2 }) },
);

passive(INDIFFERENT_ID, 'Indifferent and Pragmatic');
