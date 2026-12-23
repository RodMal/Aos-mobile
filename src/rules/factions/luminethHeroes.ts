/**
 * Lumineth Realm-lords: the Heroes' warscrolls (LR5). Readings are I950 to I999
 * (`docs/factions/lumineth-realm-lords.md`).
 */
import {
  getAbility,
  hasEffectiveKeyword,
  registerAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import {
  castAgain,
  isUnlimited,
  priestLevelOf,
  spellTargets,
} from '../../engine/abilities/magic.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import { useCommandOn } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, rollD3, rollD6 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { settle } from '../../engine/declare.js';
import { commandBlocker } from '../../engine/eligibility.js';
import {
  aliveCount,
  COMBAT_RANGE,
  combatTargets,
  enemiesOrTerrainWithin,
  enemiesWithin,
  inCombat,
  modelsWithinRangeOf,
  opponent,
  profileOf,
  unitsWithin,
} from '../../engine/query.js';
import { isUnitVisible, unitWithinTerrain } from '../../engine/terrain.js';
import type { Frame, GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { clampFury } from '../core/fury.js';
import { unitsContestingObjective } from '../core/objectives.js';
import {
  AURA,
  carriers,
  isWarscroll,
  isWizard,
  layTurn,
  markUsedThisBattle,
  markUsedThisTurn,
  pushMove,
  translocate,
  usedThisBattle,
  usedThisTurn,
} from './factionCore.js';
import {
  has,
  lay,
  note,
  plusAttacks,
  plusDamage,
  turnEventsFrom,
  turnKey,
} from './khazaliteCore.js';
import { objectiveName, objectivesNear } from './khazaliteHolds.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import {
  DEPLOYMENT,
  depict,
  isDepictedOn,
  pickableRunes,
  refreshRuneQuestion,
  ROUND_START,
  SCRIPTURE_QUESTIONS,
} from './lumineth.js';
import {
  activated,
  ANSWERS,
  ask,
  askUnits,
  depictions,
  HOOKS,
  inAura,
  isLumineth,
  LENT_RUNES,
  LUMINETH_EXTENSION,
  luminethUnits,
  passive,
  readState,
  type Rune,
  runeName,
  RUNES,
  runesFor,
  stateOf,
} from './luminethCore.js';
import { byLumineth, LORE_OF_HYSH, LORE_OF_THE_AWAKENED_REALMS } from './luminethLores.js';
import { byPoints } from './nighthaunt.js';

// ─── Shared ───────────────────────────────────────────────────────────────────────

/** Visible enemy units within `range`, the most points first. */
export const visibleFoes = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
): UnitState[] =>
  byPoints(
    scenario,
    enemiesWithin(scenario, state, unit, range).filter((e) =>
      isUnitVisible(scenario, state, unit, e),
    ),
  );

/** The same for a combat phase ability, which can pick enemy faction terrain too (I833). */
const foesInReach = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  range: number,
): UnitState[] =>
  byPoints(
    scenario,
    enemiesOrTerrainWithin(scenario, state, unit, range).filter((e) =>
      isUnitVisible(scenario, state, unit, e),
    ),
  );

/** Battle Damaged: `weaponName` has `attacks` Attacks while the unit has 10 or more damage points. */
export const damagedAttacks = (id: string, weaponName: string, attacks: number): void =>
  passive(id, 'Battle Damaged', {
    weaponFor: (unit, weapon) =>
      unit.damage >= 10 && weapon.name === weaponName
        ? { ...weapon, attacks: { n: 0, sides: 0, plus: attacks } }
        : weapon,
  });

/** With the Force of a Landslide: +1 Attacks for each instance of the Rune of the Mountain. */
export const landslide = (id: string, weaponName: string): void =>
  passive(id, 'With the Force of a Landslide', {
    weaponFor: (unit, weapon, scenario, state) =>
      weapon.name === weaponName
        ? plusAttacks(weapon, runesFor(scenario, state, unit, 'mountain'))
        : weapon,
  });

/** Spirit of the Wind: D6" +2" for each Rune of the Wind after shooting, never into combat. */
export const spiritOfTheWind = (id: string): void =>
  activated({
    id,
    name: 'Spirit of the Wind',
    phase: 'shooting',
    turn: 'any',
    limit: 'armyTurn',
    can: (scenario, state, unit) =>
      unit.shot === true && !unitGrants(scenario, state, unit).cannotMove,
    use: (ctx, unit) => {
      const roll = abilityRoll(ctx, unit.owner, 'Spirit of the Wind');
      const wind = runesFor(ctx.scenario, ctx.s, unit, 'wind');
      pushMove(ctx, unit, roll + 2 * wind, {
        dice: [roll],
        throughCombat: true,
        endCombatOnlyWith: [],
      });
    },
  });

/** A Hero that lends a rune to the units of one keyword near it (I952). */
function lender(id: string, name: string, rune: Rune, keyword: string): void {
  passive(id, name);
  LENT_RUNES.push({ id, rune, keyword });
}

/** Lays an effect at an objective `caster` picks, once a spell that targets one is cast (I961). */
export function objectiveSpell(def: {
  id: string;
  name: string;
  castingValue: number;
  text: string;
  range: number;
  /** Which objectives can be picked; all when unset. */
  open?: (state: GameState, caster: UnitState, objective: string) => boolean;
  hooks: Partial<AbilityDefinition>;
}): void {
  const { id, name, castingValue, text, range, open, hooks } = def;
  const near = (scenario: Scenario, state: GameState, caster: UnitState): string[] =>
    objectivesNear(scenario, state, caster, range)
      .map((o) => o.id)
      .filter((o) => open?.(state, caster, o) ?? true)
      .sort((a, b) => interest(state, caster, b) - interest(state, caster, a));
  const settle = (ctx: Ctx, caster: UnitState, objective: string): void => {
    lay(ctx, caster, `${caster.owner}:${id}`, id, name, 'startOfNextTurn', { objective });
    note(ctx, `${name}: ${objectiveName(objective)}, until your next turn.`);
  };
  registerAbility({
    id,
    name,
    kind: 'spell',
    bsdata: true,
    castingValue,
    canUse: (scenario, state, unit) =>
      byLumineth(scenario, state, unit) && near(scenario, state, unit).length > 0,
    resolve: ({ ctx, unit }) => {
      const options = near(ctx.scenario, ctx.s, unit);
      if (options.length === 0) return;
      if (options.length === 1) return settle(ctx, unit, options[0]!);
      ask(ctx, unit.owner, id, {
        title: name,
        prompt: `Pick an objective: ${text}`,
        options: options.map((o) => ({ id: o, label: objectiveName(o) })),
        min: 1,
        max: 1,
        defaults: [options[0]!],
        data: { unit: unit.id },
      });
    },
    ...hooks,
  });
  ANSWERS.set(id, (ctx, _player, ids, data) =>
    settle(ctx, ctx.s.units[String(data['unit'])]!, ids[0]!),
  );
}
/** An objective the opponent holds first, then one nobody holds. */
const interest = (state: GameState, caster: UnitState, objective: string): number => {
  const held = state.objectives.find((o) => o.id === objective)?.controller ?? null;
  return held === null ? 1 : held === caster.owner ? 0 : 2;
};

// ─── Lyrior Uthralle ──────────────────────────────────────────────────────────────

export const FOCUSED_FURY_ID = '9488-f9c5-3b53-9c80';
export const LORD_PHOENIX_ID = '748e-d141-8078-193f';

registerAbility({
  id: FOCUSED_FURY_ID,
  name: 'Focused Fury',
  kind: 'spell',
  bsdata: true,
  castingValue: 5,
  canUse: byLumineth,
  castingRollBonus: (caster, scenario, state) => (inCombat(scenario, state, caster) ? 2 : 0),
  resolve: ({ ctx, unit }) => {
    layTurn(ctx, unit, unit, FOCUSED_FURY_ID, 'Focused Fury');
    note(ctx, `Focused Fury: ${unit.name} has Strike-first this turn.`);
  },
  effectGrants: () => ({ keywords: ['STRIKE-FIRST'] }),
});
lender(LORD_PHOENIX_ID, 'Champion of the Lord Phoenix', 'strength', 'VANARI');

// ─── Vanari Bannerblade and the Lord Regents ──────────────────────────────────────

export const WORLD_BANNER_ID = '1317-908b-4b7c-985a';
export const LEAD_THE_CHARGE_ID = '86ff-4710-5192-752e';
export const PUREST_AETHERQUARTZ_ID = 'c2bf-62a8-5c30-a94c';
export const SHINING_EXAMPLE_ID = '6b0c-5e08-a9d0-0b64';
export const WALL_OF_BLADES_ID = '58df-0773-db4d-95e3';
const WARDENS_WARSCROLL = 'b62e-acea-4717-14bd';
const CHARGE_AURA = 6;
const SHINING_ROLLS = 3;

passive(WORLD_BANNER_ID, 'World Banner', {
  auraGrants: (source, unit, scenario) =>
    inAura(scenario, source, unit) ? { rallyInCombat: true } : {},
});

passive(LEAD_THE_CHARGE_ID, 'Lead the Charge', {
  auraGrants: (source, unit, scenario) =>
    inAura(scenario, source, unit, CHARGE_AURA) ? { chargeReroll: 'Lead the Charge' } : {},
});

activated(
  {
    id: PUREST_AETHERQUARTZ_ID,
    name: 'Purest Aetherquartz',
    phase: 'hero',
    turn: 'your',
    limit: 'armyBattle',
    use: (ctx, unit) => {
      layTurn(ctx, unit, unit, PUREST_AETHERQUARTZ_ID, 'Purest Aetherquartz');
      note(ctx, `Purest Aetherquartz: ${unit.name} hits better and is hit less this turn.`);
    },
  },
  {
    effectModifiers: (eff, sit) => {
      if (sit.attacker.id === eff.targetUnit) {
        return [{ stat: 'hit', value: 1, source: 'Purest Aetherquartz' }];
      }
      return sit.target.id === eff.targetUnit
        ? [{ stat: 'hit', value: -1, source: 'Purest Aetherquartz' }]
        : [];
    },
  },
);

passive(SHINING_EXAMPLE_ID, 'Shining Example', {
  auraGrants: (source, unit, scenario) =>
    inAura(scenario, source, unit) ? { extraRallyRolls: SHINING_ROLLS } : {},
});

/** The Wardens near the Lord Regent with the most models in reach of `target` (none: undefined). */
function wallOf(
  scenario: Scenario,
  state: GameState,
  regent: UnitState,
  target: UnitState,
): { wall: UnitState; blades: number } | undefined {
  return luminethUnits(scenario, state, regent.owner)
    .filter((u) => isWarscroll(scenario, u, WARDENS_WARSCROLL) && inAura(scenario, regent, u))
    .map((wall) => ({
      wall,
      blades: modelsWithinRangeOf(scenario, wall, target, COMBAT_RANGE).length,
    }))
    .filter((w) => w.blades > 0)
    .sort((a, b) => b.blades - a.blades)[0];
}
activated({
  id: WALL_OF_BLADES_ID,
  name: 'Wall of Blades',
  phase: 'combat',
  turn: 'any',
  limit: 'armyTurn',
  // The enemy unit is picked; the wall of blades is the Wardens with the most models near it.
  targets: (scenario, state, unit) =>
    byPoints(
      scenario,
      enemiesOrTerrainWithin(scenario, state, unit, AURA + 6).filter((e) =>
        wallOf(scenario, state, unit, e),
      ),
    ),
  use: (ctx, unit, target) => {
    const { wall, blades } = wallOf(ctx.scenario, ctx.s, unit, target)!;
    const dice = d6s(ctx, blades);
    ctx.events.push({ t: 'roll', player: unit.owner, label: `Wall of Blades: ${wall.name}`, dice });
    const mortal = dice.filter((d) => d >= 5).length;
    if (mortal > 0) inflictMortalDamage(ctx, target, mortal, 'Wall of Blades');
  },
});

// ─── Scinari Loreseekers ──────────────────────────────────────────────────────────

export const ARCANE_DISCOVERY_ID = '57de-a9ce-2216-b1ed';
export const INDEPENDENT_OPERATIVE_ID = 'bd1-7b93-5cef-da';
export const ARCANE_NULLIFICATION_ID = '92d3-dbc4-c430-6bdd';
export const LEASHED_FURY_ID = 'c7a9-83a3-a796-8d4c';
const DISCOVERY_RANGE = 3;
const OPERATIVE_KEY = 'lrOperative';

const terrainNear = (scenario: Scenario, unit: UnitState) =>
  scenario.battlefield.terrain.filter((t) => unitWithinTerrain(scenario, unit, t, DISCOVERY_RANGE));
activated(
  {
    id: ARCANE_DISCOVERY_ID,
    name: 'Arcane Discovery',
    phase: 'movement',
    turn: 'your',
    limit: 'armyBattle',
    can: (scenario, _state, unit) => terrainNear(scenario, unit).length > 0,
    use: (ctx, unit) => {
      const near = terrainNear(ctx.scenario, unit);
      if (near.length === 1) return discover(ctx, unit, near[0]!.id);
      ask(ctx, unit.owner, ARCANE_DISCOVERY_ID, {
        title: 'Arcane Discovery',
        prompt: 'Pick a terrain feature: +1 to casting rolls within 3" of it for the whole battle.',
        options: near.map((t) => ({ id: t.id, label: t.name })),
        min: 1,
        max: 1,
        defaults: [near[0]!.id],
        data: { unit: unit.id },
      });
    },
  },
  {
    // Units of both sides get the bonus.
    effectAuraGrants: (eff, unit, scenario) => {
      const t = scenario.battlefield.terrain.find((x) => x.id === eff.data?.['terrain']);
      return t && unitWithinTerrain(scenario, unit, t, DISCOVERY_RANGE)
        ? { castingRollBonus: 1 }
        : {};
    },
  },
);
function discover(ctx: Ctx, unit: UnitState, terrain: string): void {
  const { name } = ctx.scenario.battlefield.terrain.find((t) => t.id === terrain)!;
  lay(ctx, unit, `${unit.owner}:discovery`, ARCANE_DISCOVERY_ID, 'Arcane Discovery', 'battle', {
    terrain,
  });
  note(ctx, `Arcane Discovery: +1 to casting rolls within 3" of ${name}.`);
}
ANSWERS.set(ARCANE_DISCOVERY_ID, (ctx, _player, ids, data) =>
  discover(ctx, ctx.s.units[String(data['unit'])]!, ids[0]!),
);

passive(INDEPENDENT_OPERATIVE_ID, 'Independent Operative', { kind: 'activated' });
DEPLOYMENT.push((ctx, player) => {
  const units = carriers(ctx.scenario, ctx.s, player, INDEPENDENT_OPERATIVE_ID);
  if (units.length === 0) return;
  askUnits(
    ctx,
    player,
    OPERATIVE_KEY,
    'Independent Operative',
    'Set your Loreseeker up again, more than 9" from all enemy units?',
    units,
    { min: 0, max: 1 },
    {},
    [],
  );
});
ANSWERS.set(OPERATIVE_KEY, (ctx, _player, ids) => {
  if (ids[0]) translocate(ctx, ctx.s.units[ids[0]]!);
});

const hasArtefact = (scenario: Scenario, unit: UnitState): boolean =>
  !unit.enhancementsLost &&
  (scenario.armies[unit.owner].units[unit.armyIndex]?.enhancements ?? []).some((e) =>
    /artefact/i.test(e.group),
  );
activated(
  {
    id: ARCANE_NULLIFICATION_ID,
    name: 'Arcane Nullification',
    phase: 'hero',
    turn: 'your',
    limit: 'armyTurn',
    targets: (scenario, state, unit) =>
      visibleFoes(scenario, state, unit, AURA).filter((e) => has(scenario, e, 'HERO')),
    use: (ctx, unit, target) => {
      const { scenario, s } = ctx;
      const near = unitsWithin(scenario, unit, target, COMBAT_RANGE);
      if (!near && abilityRoll(ctx, unit.owner, 'Arcane Nullification') < 3) return;
      const artefact = hasArtefact(scenario, target);
      if (artefact) {
        target.artefactOff = true;
        stateOf(s, unit.owner).nullified = target.id;
      }
      lay(
        ctx,
        unit,
        target.id,
        artefact ? ARTEFACT_OFF : ARCANE_NULLIFICATION_ID,
        'Arcane Nullification',
        'startOfNextTurn',
      );
      note(
        ctx,
        artefact
          ? `Arcane Nullification: ${target.name}'s artefact of power has no effect until your next turn.`
          : `Arcane Nullification: ${target.name}'s combat weapon abilities have no effect until your next turn.`,
      );
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.kind === 'melee'
        ? { ...weapon, abilities: weapon.abilities.filter((a) => a.t === 'companion') }
        : weapon,
  },
);
/** Shows that the target's artefact of power is off; `UnitState.artefactOff` does it. */
const ARTEFACT_OFF = part(ARCANE_NULLIFICATION_ID, 'artefact', 'Arcane Nullification', {});

activated(
  {
    id: LEASHED_FURY_ID,
    name: 'Leashed Fury',
    phase: 'end',
    turn: 'any',
    limit: 'armyTurn',
    prompt:
      'raise your opponent’s fury level by 1 if it is lower than yours? Its Eruption of Fury then counts 1 rage dice as 3 this turn.',
    use: (ctx, unit) => {
      const me = ctx.s.players[unit.owner];
      const them = ctx.s.players[opponent(unit.owner)];
      if ((them.furyLevel ?? 0) < (me.furyLevel ?? 0)) {
        them.furyLevel = clampFury((them.furyLevel ?? 0) + 1);
        note(ctx, `Leashed Fury raises the opponent's fury level to ${them.furyLevel}.`);
      }
      layTurn(ctx, unit, unit, LEASHED_FURY_ID, 'Leashed Fury');
    },
  },
  { effectGrants: () => ({ leashedFury: true }) },
);

// ─── Scinari Calligrave ───────────────────────────────────────────────────────────

export const REALMSCRIBE_ID = 'bc86-8dd5-7f16-d5cb';
const REALMSCRIBE_KEY = 'lrRealmscribe';
const REPLACE_KEY = 'lrReplaceRune';

passive(REALMSCRIBE_ID, 'Realmscribe', { kind: 'activated' });
const scribeQuestion = (state: GameState, player: PlayerId) => ({
  title: 'Realmscribe',
  prompt:
    'Replace a rune on your battle scripture? Once per battle, before you depict this round’s.',
  options: RUNES.filter((r) => depictions(state, player, r.id) > 0).map((r) => ({
    id: r.id,
    label: `Replace ${r.name}`,
    detail: '',
  })),
  min: 0,
  max: 1,
  defaults: [] as Rune[],
});
SCRIPTURE_QUESTIONS.set(REALMSCRIBE_KEY, scribeQuestion);
ROUND_START.push({
  order: 8,
  run: (ctx, player) => {
    const { scenario, s } = ctx;
    if (carriers(scenario, s, player, REALMSCRIBE_ID).length === 0) return;
    if (usedThisBattle(s, player, REALMSCRIBE_ID)) return;
    if ((readState(s, player).scripture ?? []).length === 0) return;
    ask(ctx, player, REALMSCRIBE_KEY, scribeQuestion(s, player));
  },
});
ANSWERS.set(REALMSCRIBE_KEY, (ctx, player, ids) => {
  const old = ids[0] as Rune | undefined;
  if (!old) return;
  const runes = pickableRunes(ctx.s, player).filter((r) => r !== 'zenith' && r !== old);
  ask(ctx, player, REPLACE_KEY, {
    title: 'Realmscribe',
    prompt: `Replace ${runeName(old)} with which rune?`,
    options: runes.map((r) => ({ id: r, label: runeName(r) })),
    min: 0,
    max: 1,
    defaults: [runes[0]!],
    data: { old },
  });
});
ANSWERS.set(REPLACE_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  const st = stateOf(ctx.s, player);
  const old = data['old'] as Rune;
  const at = (st.scripture ?? []).indexOf(old);
  if (at < 0) return;
  st.scripture = st.scripture!.map((r, i) => (i === at ? (ids[0] as Rune) : r));
  markUsedThisBattle(ctx.s, player, REALMSCRIBE_ID);
  note(ctx, `Realmscribe: ${runeName(old)} becomes ${runeName(ids[0] as Rune)}.`);
  refreshRuneQuestion(ctx, player);
});

// ─── Hurakan Windmage ─────────────────────────────────────────────────────────────

export const WINDLEAP_ID = '7627-b97a-d981-e139';
export const TRANSPORTING_VORTEX_ID = '91a9-ff0b-2090-d419';

const leapers = (scenario: Scenario, state: GameState, mage: UnitState): UnitState[] =>
  byPoints(
    scenario,
    luminethUnits(scenario, state, mage.owner).filter(
      (u) => has(scenario, u, 'HURAKAN') && inAura(scenario, mage, u),
    ),
  );
activated(
  {
    id: WINDLEAP_ID,
    name: 'Windleap',
    phase: 'movement',
    turn: 'your',
    limit: 'armyBattle',
    use: (ctx, unit) =>
      askUnits(
        ctx,
        unit.owner,
        WINDLEAP_ID,
        'Windleap',
        'Pick up to 3 Hurakan units: each can run and still shoot and charge this turn.',
        leapers(ctx.scenario, ctx.s, unit),
        { min: 1, max: 3 },
        { unit: unit.id },
      ),
  },
  { effectGrants: () => ({ runAndShoot: true, runAndCharge: true }) },
);
ANSWERS.set(WINDLEAP_ID, (ctx, _player, ids, data) => {
  const mage = ctx.s.units[String(data['unit'])]!;
  for (const id of ids) layTurn(ctx, mage, ctx.s.units[id]!, WINDLEAP_ID, 'Windleap');
});

registerAbility({
  id: TRANSPORTING_VORTEX_ID,
  name: 'Transporting Vortex',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: byLumineth,
  target: {
    side: 'friendly',
    range: AURA,
    whollyWithin: true,
    filter: (scenario, state, _source, target) =>
      isLumineth(scenario, target) &&
      !inCombat(scenario, state, target) &&
      !unitGrants(scenario, state, target).cannotBeSetUpElsewhere,
  },
  resolve: ({ ctx, target }) => {
    if (target) translocate(ctx, target);
  },
});

// ─── Sevireth, Lord of the Seventh Wind ───────────────────────────────────────────

export const CALL_OF_THE_WINDS_ID = 'c11a-28a1-b9ae-21b3';
export const SEARING_WINDS_ID = 'b5d8-e3c9-dc3e-4839';
export const SEVIRETH_WIND_ID = 'a0c0-2a35-9c4e-77c3';
const SEARING_RANGE = 6;

lender(CALL_OF_THE_WINDS_ID, 'Call of the Winds', 'wind', 'HURAKAN');
activated(
  {
    id: SEARING_WINDS_ID,
    name: 'Searing Desert Winds',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    can: (scenario, state, unit) => foesInReach(scenario, state, unit, SEARING_RANGE).length > 0,
    use: (ctx, unit) => {
      const foes = foesInReach(ctx.scenario, ctx.s, unit, SEARING_RANGE);
      if (foes.length <= 1) return sear(ctx, unit, foes);
      askUnits(
        ctx,
        unit.owner,
        SEARING_WINDS_ID,
        'Searing Desert Winds',
        'Pick up to 3 enemy units: a D3 for each, on a 2+ that much mortal damage and -1 to wound.',
        foes,
        { min: 1, max: 3 },
        { unit: unit.id },
      );
    },
  },
  {
    effectModifiers: (eff, sit) =>
      sit.attacker.id === eff.targetUnit
        ? [{ stat: 'wound', value: -1, source: 'Searing Desert Winds' }]
        : [],
  },
);
function sear(ctx: Ctx, unit: UnitState, targets: readonly UnitState[]): void {
  for (const target of targets) {
    const roll = rollD3(ctx, unit.owner, `Searing Desert Winds on ${target.name}`);
    if (roll < 2) continue;
    layTurn(ctx, unit, target, SEARING_WINDS_ID, 'Searing Desert Winds');
    inflictMortalDamage(ctx, target, roll, 'Searing Desert Winds');
  }
}
ANSWERS.set(SEARING_WINDS_ID, (ctx, _player, ids, data) =>
  sear(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    ids.map((id) => ctx.s.units[id]!),
  ),
);
spiritOfTheWind(SEVIRETH_WIND_ID);

// ─── Scinari Cathallar ────────────────────────────────────────────────────────────

export const DARKNESS_OF_THE_SOUL_ID = 'e0f9-31c-a32b-adc0';

activated(
  {
    id: DARKNESS_OF_THE_SOUL_ID,
    name: 'Darkness of the Soul',
    phase: 'hero',
    turn: 'your',
    limit: 'armyTurn',
    targets: (scenario, state, unit) => visibleFoes(scenario, state, unit, 18),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Darkness of the Soul') < 3) return;
      const name = 'Darkness of the Soul';
      lay(ctx, unit, target.id, DARKNESS_OF_THE_SOUL_ID, name, 'startOfNextTurn');
      note(ctx, `Darkness of the Soul: ${target.name} cannot use commands until your next turn.`);
    },
  },
  { effectGrants: () => ({ cannotUseCommands: true }) },
);

// ─── Alarith Stonemages ───────────────────────────────────────────────────────────

export const ELEMENTAL_ENDURANCE_ID = '9755-b38b-e72b-63e1';
export const EARTHS_GRIP_ID = '4e29-54e9-a97d-deb1';
export const STRENGTH_OF_STONE_ID = '900d-e16e-8651-9da4';
export const RAISE_THE_EARTH_ID = '57b3-5b0e-fa2e-7d8c';
const STONEGUARD_WARSCROLL = '4c4-918b-2c8e-d640';
const BREAK_FREE = 7;

passive(ELEMENTAL_ENDURANCE_ID, 'Elemental Endurance', {
  auraGrants: (source, unit, scenario, state) =>
    isDepictedOn(state, source) && inAura(scenario, source, unit) ? { painRoll: 2 } : {},
});

registerAbility({
  id: EARTHS_GRIP_ID,
  name: "Earth's Grip",
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: byLumineth,
  target: {
    side: 'enemy',
    range: 18,
    filter: (_sc, _s, _source, target) => aliveCount(target) === 1,
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    // Only one unit is gripped at a time.
    release(ctx, unit.owner);
    lay(ctx, unit, target.id, EARTHS_GRIP_ID, 'Gripped', 'battle');
    note(ctx, `Earth's Grip: ${target.name} is gripped and may fail to move.`);
  },
});
const release = (ctx: Ctx, player: PlayerId): void => {
  ctx.s.effects = (ctx.s.effects ?? []).filter(
    (e) => e.id !== EARTHS_GRIP_ID || e.owner !== player,
  );
};

type PlaceFrame = Extract<Frame, { t: 'place' }>;
const MOVE_REASONS = ['normal', 'run', 'retreat', 'charge', 'powerThrough'];
/** The Move ability `unit` is about to make (its `place` frame on top of the stack). */
function moveOnTop(state: GameState, unit?: string): PlaceFrame | undefined {
  const top = state.stack[state.stack.length - 1];
  return top?.t === 'place' &&
    MOVE_REASONS.includes(top.reason) &&
    !top.by &&
    (!unit || top.unit === unit)
    ? top
    : undefined;
}

/** A gripped unit about to move: it breaks free on 7+ with its fury level, or stays (I962). */
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  const grip = s.effects?.find((e) => e.id === EARTHS_GRIP_ID && e.owner === player);
  if (!grip) return;
  if (s.units[grip.sourceUnit]?.status !== 'battlefield') return release(ctx, player);
  const move = moveOnTop(s, grip.targetUnit);
  if (!move) return;
  const unit = s.units[grip.targetUnit]!;
  const roll = abilityRoll(ctx, unit.owner, `Earth's Grip: ${unit.name} breaks free`);
  if (roll + (s.players[unit.owner].furyLevel ?? 0) >= BREAK_FREE) {
    release(ctx, player);
    note(ctx, `${unit.name} breaks free of Earth's Grip.`);
    return;
  }
  s.stack.pop();
  if (move.reason === 'charge') unit.chargeRerolled = true;
  else if (move.reason !== 'powerThrough' && !move.extraMove) unit.moved = move.reason as 'run';
  note(ctx, `Earth's Grip holds ${unit.name}: its move has no effect.`);
  // What waited under the move goes on.
  settle(ctx);
});

activated(
  {
    id: STRENGTH_OF_STONE_ID,
    name: 'Strength of Stone',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        luminethUnits(scenario, state, unit.owner).filter(
          (u) => isWarscroll(scenario, u, STONEGUARD_WARSCROLL) && inAura(scenario, unit, u),
        ),
      ).sort((a, b) => Number(inCombat(scenario, state, b)) - Number(inCombat(scenario, state, a))),
    use: (ctx, unit, target) => {
      layTurn(ctx, unit, target, STRENGTH_OF_STONE_ID, 'Strength of Stone');
      note(ctx, `Strength of Stone: +1 Rend for ${target.name}, which cannot pile in this turn.`);
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.kind === 'melee'
        ? { ...weapon, rend: weapon.rend + 1 }
        : weapon,
    effectPreventsPileIn: true,
  },
);

objectiveSpell({
  id: RAISE_THE_EARTH_ID,
  name: 'Raise the Earth',
  castingValue: 7,
  text: 'units without Fly that start a move there suffer D6 mortal damage after it.',
  range: 18,
  hooks: {
    triggerWindow: 'afterMove',
    onTrigger: (eff, ctx, { unit }) => {
      if (!unit || eff.data?.['mover'] !== unit.id) return;
      const roll = rollD6(ctx);
      ctx.events.push({ t: 'roll', player: eff.owner, label: 'Raise the Earth', dice: [roll] });
      inflictMortalDamage(ctx, unit, roll, 'Raise the Earth');
    },
  },
});
/** Whether the unit about to move contests the objective of Raise the Earth, before it does. */
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const eff of s.effects ?? []) {
    if (eff.id !== RAISE_THE_EARTH_ID || eff.owner !== player) continue;
    const move = moveOnTop(s);
    const mover =
      move &&
      !hasEffectiveKeyword(scenario, s, s.units[move.unit]!, 'FLY') &&
      unitsContestingObjective(scenario, s, String(eff.data?.['objective'])).some(
        (u) => u.id === move.unit,
      )
        ? move.unit
        : '';
    eff.data = { ...eff.data, mover };
  }
});

// ─── Ellania and Ellathor ─────────────────────────────────────────────────────────

export const TOTAL_ECLIPSE_ID = 'f3bc-390c-fa13-42f1';
export const EQUAL_PRODIGIES_ID = '7554-33eb-d12a-df05';
export const SUDDEN_TRANSLOCATION_ID = '819c-d248-d0cc-e6fa';
const ECLIPSE_RANGE = 18;

registerAbility({
  id: TOTAL_ECLIPSE_ID,
  name: 'Total Eclipse',
  kind: 'spell',
  bsdata: true,
  castingValue: 8,
  canUse: byLumineth,
  resolve: ({ ctx, unit }) => {
    lay(ctx, unit, unit.id, TOTAL_ECLIPSE_ID, 'Total Eclipse', 'startOfNextTurn');
    note(ctx, `Total Eclipse: the next enemy command within 18" of ${unit.name} costs 1 more.`);
  },
  // The opponent pays the extra command point whenever they have one (as I907).
  effectAuraNegatesCommand: (ctx, eff, unit) => {
    const { scenario, s } = ctx;
    const source = s.units[eff.targetUnit];
    if (unit.owner === eff.owner || eff.data?.['spent'] || source?.status !== 'battlefield') {
      return false;
    }
    if (!unitsWithin(scenario, source, unit, ECLIPSE_RANGE)) return false;
    eff.data = { ...eff.data, spent: true };
    const them = s.players[unit.owner];
    if (them.cp > 0) {
      them.cp -= 1;
      note(ctx, 'Total Eclipse: 1 more command point is spent.');
      return false;
    }
    note(ctx, 'Total Eclipse: the command has no effect.');
    return true;
  },
});

activated(
  {
    id: EQUAL_PRODIGIES_ID,
    name: 'Equal Prodigies',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    use: (ctx, unit) =>
      ask(ctx, unit.owner, EQUAL_PRODIGIES_ID, {
        title: 'Equal Prodigies',
        prompt: 'Pick who leads until the start of your next turn.',
        options: [
          { id: 'ellania', label: 'Ellania: +1 power level and Ward (4+)' },
          { id: 'ellathor', label: `Ellathor: +${ctx.s.round} Damage for Altairi` },
        ],
        min: 1,
        max: 1,
        defaults: [inCombat(ctx.scenario, ctx.s, unit) ? 'ellathor' : 'ellania'],
        data: { unit: unit.id },
      }),
  },
  {
    effectGrants: (eff) => (eff.data?.['leads'] === 'ellania' ? { ward: 4 } : {}),
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && eff.data?.['leads'] === 'ellathor' && weapon.name === 'Altairi'
        ? plusDamage(weapon, Number(eff.data['round']))
        : weapon,
  },
);
ANSWERS.set(EQUAL_PRODIGIES_ID, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const leads = ids[0]!;
  const name = leads === 'ellania' ? 'Ellania leads' : 'Ellathor leads';
  lay(ctx, unit, unit.id, EQUAL_PRODIGIES_ID, name, 'startOfNextTurn', {
    leads,
    round: ctx.s.round,
  });
  if (leads !== 'ellania') return;
  unit.powerLevelBonus = (unit.powerLevelBonus ?? 0) + 1;
  stateOf(ctx.s, player).prodigy = unit.id;
});

/** Notes whose combat attacks slew enemy models this turn. */
function recordSlayers(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const mine = carriers(scenario, s, player, SUDDEN_TRANSLOCATION_ID);
  if (mine.length === 0) return;
  const turn = turnKey(s);
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    if (ev.t !== 'damage' || ev.slain === 0 || s.units[ev.unit]?.owner === player) continue;
    const by = mine.find((u) => ev.source === `${u.name} (fight)`);
    if (!by) continue;
    const st = stateOf(s, player);
    const units = st.slayers?.turn === turn ? st.slayers.units : [];
    if (!units.includes(by.id)) st.slayers = { turn, units: [...units, by.id] };
  }
}
HOOKS.afterAction.push(recordSlayers);
HOOKS.turnEndChoices.unshift(recordSlayers);
activated({
  id: SUDDEN_TRANSLOCATION_ID,
  name: 'Sudden Translocation',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'heal D6, then set it up again more than 9" from all enemy units?',
  can: (scenario, state, unit) => {
    const record = readState(state, unit.owner).slayers;
    return (
      record?.turn === turnKey(state) &&
      record.units.includes(unit.id) &&
      !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere
    );
  },
  use: (ctx, unit) => {
    const heal = abilityRoll(ctx, unit.owner, 'Sudden Translocation: Heal (D6)');
    healUnit(ctx, unit, heal, 'Sudden Translocation');
    translocate(ctx, unit);
  },
});

// ─── Archmage Teclis and Celennar ─────────────────────────────────────────────────

export const TECLIS_DAMAGED_ID = 'b80d-a5c8-40eb-e907';
export const AURA_OF_CELENNAR_ID = 'e528-7901-d649-e45a';
export const ARCHMAGE_ID = '29d1-1e69-16f6-d780';
export const DISCS_ID = '599f-e356-c903-3bf1';
export const LIGHT_OF_TRUTH_ID = '70fe-927c-e02c-51c8';
const DRAIN_RANGE = 18;
const SUPREMACY_VALUE = 12;
/** "Any number of targets": more than an army has units. */
const ANY_NUMBER = 40;

damagedAttacks(TECLIS_DAMAGED_ID, "Celennar's Moonbright Talons", 3);
passive(AURA_OF_CELENNAR_ID, 'Aura of Celennar', {
  auraGrants: (source, unit, scenario) =>
    isWizard(scenario, unit) && inAura(scenario, source, unit)
      ? { castingRollBonus: 1, banishBonus: 1 }
      : {},
  knowsSpells: (scenario, state, unit) => [
    ...LORE_OF_HYSH,
    ...LORE_OF_THE_AWAKENED_REALMS,
    ...luminethUnits(scenario, state, unit.owner)
      .filter((u) => isWizard(scenario, u))
      .flatMap((u) =>
        profileOf(scenario, u).abilities.flatMap((a) => (a.kind === 'spell' ? [a.id] : [])),
      ),
  ],
});

/** On Teclis: the next spell uses a value of 12. */
const SUPREMACY = part(ARCHMAGE_ID, 'supreme', 'Magical Supremacy', {
  effectFixedCast: SUPREMACY_VALUE,
});
const drainable = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  visibleFoes(scenario, state, unit, DRAIN_RANGE).filter(
    (e) => isWizard(scenario, e) || priestLevelOf(scenario, e) > 0,
  );
activated({
  id: ARCHMAGE_ID,
  name: 'Archmage',
  phase: 'hero',
  turn: 'your',
  limit: 'unitTurn',
  use: (ctx, unit) =>
    ask(ctx, unit.owner, ARCHMAGE_ID, {
      title: 'Archmage',
      prompt: 'Pick 1.',
      options: [
        { id: 'supreme', label: 'Magical Supremacy: a casting value of 12 for the next spell' },
        ...drainable(ctx.scenario, ctx.s, unit).map((e) => ({
          id: e.id,
          label: `Drain Power: -1 power level for ${e.name} until your next turn`,
        })),
      ],
      min: 1,
      max: 1,
      defaults: ['supreme'],
      data: { unit: unit.id },
    }),
});
const DRAINED = part(ARCHMAGE_ID, 'drained', 'Drain Power', {});
ANSWERS.set(ARCHMAGE_ID, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  if (ids[0] === 'supreme') {
    layTurn(ctx, unit, unit, SUPREMACY, 'Magical Supremacy');
    note(ctx, `Magical Supremacy: ${unit.name}'s next spell uses a value of 12.`);
    return;
  }
  const target = ctx.s.units[ids[0]!]!;
  target.powerLevelPenalty = (target.powerLevelPenalty ?? 0) + 1;
  const st = stateOf(ctx.s, player);
  st.drained = [...(st.drained ?? []), target.id];
  lay(ctx, unit, target.id, DRAINED, 'Drain Power', 'startOfNextTurn');
  note(ctx, `Drain Power: ${target.name}'s power level is 1 lower until your next turn.`);
});

/** The start of your turn: what lasted until then and is kept on the units themselves. */
HOOKS.startOfTurn.push((ctx, player) => {
  const { s } = ctx;
  const st = readState(s, player);
  if (s.active !== player || !(st.drained || st.prodigy || st.nullified)) return;
  const lower = (id: string | undefined, key: 'powerLevelPenalty' | 'powerLevelBonus'): void => {
    const unit = id ? s.units[id] : undefined;
    if (unit?.[key]) unit[key] -= 1;
  };
  for (const id of st.drained ?? []) lower(id, 'powerLevelPenalty');
  lower(st.prodigy, 'powerLevelBonus');
  if (st.nullified) delete s.units[st.nullified]?.artefactOff;
  const mine = stateOf(s, player);
  delete mine.drained;
  delete mine.prodigy;
  delete mine.nullified;
});

passive(DISCS_ID, 'Discs of the Aelementiri', { kind: 'activated' });
const discsQuestion = (state: GameState, player: PlayerId) => ({
  title: 'Discs of the Aelementiri',
  prompt:
    'Depict an extra rune on your battle scripture? Once per battle, with no effect of its own.',
  options: pickableRunes(state, player).map((r) => ({ id: r, label: runeName(r), detail: '' })),
  min: 0,
  max: 1,
  defaults: [] as Rune[],
});
SCRIPTURE_QUESTIONS.set(DISCS_ID, discsQuestion);
ROUND_START.push({
  order: 6,
  run: (ctx, player) => {
    const { scenario, s } = ctx;
    if (s.round < 2 || usedThisBattle(s, player, DISCS_ID)) return;
    if (carriers(scenario, s, player, DISCS_ID).length === 0) return;
    ask(ctx, player, DISCS_ID, discsQuestion(s, player));
  },
});
ANSWERS.set(DISCS_ID, (ctx, player, ids) => {
  if (!ids[0]) return;
  markUsedThisBattle(ctx.s, player, DISCS_ID);
  depict(ctx, player, ids[0] as Rune, 'Discs of the Aelementiri');
  refreshRuneQuestion(ctx, player);
});

registerAbility({
  id: LIGHT_OF_TRUTH_ID,
  name: 'The Light of Truth',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: byLumineth,
  target: { side: 'enemy', range: 18 },
  maxTargets: ANY_NUMBER,
  resolve: ({ ctx, unit, target, targets }) => {
    for (const enemy of targets ?? (target ? [target] : [])) {
      const roll = rollD3(ctx, unit.owner, `The Light of Truth on ${enemy.name}`);
      inflictMortalDamage(ctx, enemy, roll, 'The Light of Truth');
    }
  },
});

// ─── Scinari Enlightener ──────────────────────────────────────────────────────────

export const RUNE_OF_ENTHLAI_ID = '6c57-5aa5-62dc-3159';
export const CLARITY_OF_THOUGHT_ID = 'c834-b51f-1c56-d710';

passive(RUNE_OF_ENTHLAI_ID, 'Rune of Enthlai', {
  kind: 'activated',
  rollReaction: {
    kinds: ['cast'],
    offer: (scenario, state, holder, actor, abilityId) => {
      const def = abilityId ? getAbility(abilityId) : undefined;
      return (
        holder.id === actor.id &&
        def?.kind === 'spell' &&
        isUnlimited(scenario, actor, def) &&
        !usedThisTurn(state, holder.owner, RUNE_OF_ENTHLAI_ID)
      );
    },
    use: (ctx, holder, _actor, _amount, abilityId) => {
      markUsedThisTurn(ctx.s, holder.owner, RUNE_OF_ENTHLAI_ID);
      stateOf(ctx.s, holder.owner).enthlai = { unit: holder.id, spell: abilityId! };
      return 0;
    },
  },
});
const spellCast = LUMINETH_EXTENSION.onSpellCast!;
LUMINETH_EXTENSION.onSpellCast = (ctx, player, caster, abilityId, roll) => {
  spellCast(ctx, player, caster, abilityId, roll);
  const st = readState(ctx.s, player);
  const { enthlai } = st;
  if (enthlai?.unit !== caster.id || enthlai.spell !== abilityId || enthlai.roll) return;
  if (abilityRoll(ctx, player, 'Rune of Enthlai') >= 4) enthlai.roll = roll;
  else delete stateOf(ctx.s, player).enthlai;
};
/** Once the spell's effect is resolved: the second cast, at a target picked now (I963). */
HOOKS.afterActionChoices.push((ctx, player) => {
  const { scenario, s } = ctx;
  const { enthlai } = readState(s, player);
  if (!enthlai || s.stack.length > 0) return;
  delete stateOf(s, player).enthlai;
  const caster = s.units[enthlai.unit]!;
  if (enthlai.roll === undefined || caster.status !== 'battlefield') return;
  const def = getAbility(enthlai.spell)!;
  const data = { unit: caster.id, spell: def.id, roll: enthlai.roll };
  const prompt = `${caster.name} can cast ${def.name} again at once, with the same casting roll.`;
  if (!def.target) {
    ask(ctx, player, RUNE_OF_ENTHLAI_ID, {
      title: 'Rune of Enthlai',
      prompt,
      options: [{ id: 'yes', label: `Cast ${def.name} again` }],
      min: 0,
      max: 1,
      defaults: ['yes'],
      data,
    });
    return;
  }
  const units = byPoints(scenario, spellTargets(scenario, s, caster, def));
  if (units.length === 0) return;
  const fresh = units.filter(
    (u) => !s.effects?.some((e) => e.id === def.id && e.targetUnit === u.id),
  );
  askUnits(
    ctx,
    player,
    RUNE_OF_ENTHLAI_ID,
    'Rune of Enthlai',
    prompt,
    units,
    { min: 0, max: 1 },
    data,
    (fresh.length > 0 ? fresh : units).slice(0, 1).map((u) => u.id),
  );
});
ANSWERS.set(RUNE_OF_ENTHLAI_ID, (ctx, _player, ids, data) => {
  if (!ids[0]) return;
  const caster = ctx.s.units[String(data['unit'])]!;
  const def = getAbility(String(data['spell']))!;
  note(ctx, `Rune of Enthlai: ${caster.name} casts ${def.name} a second time.`);
  castAgain(ctx, caster, def, ctx.s.units[ids[0]], Number(data['roll']));
});

registerAbility({
  id: CLARITY_OF_THOUGHT_ID,
  name: 'Clarity of Thought',
  kind: 'spell',
  bsdata: true,
  unlimited: true,
  castingValue: 7,
  canUse: byLumineth,
  target: {
    side: 'friendly',
    range: AURA,
    whollyWithin: true,
    filter: (scenario, _state, _source, target) =>
      isLumineth(scenario, target) && has(scenario, target, 'INFANTRY'),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, CLARITY_OF_THOUGHT_ID, 'Clarity of Thought', 'startOfNextTurn');
    note(ctx, `Clarity of Thought: no critical hits against ${target.name} until your next turn.`);
  },
  effectNoCrits: (eff, sit) => sit.target.id === eff.targetUnit,
});

// ─── The Light of Eltharion ───────────────────────────────────────────────────────

export const SUPREME_SWORDMASTER_ID = '74ce-4351-6098-e240';
export const VALOROUS_INTERVENTION_ID = 'ad4-642e-e6f1-aa39';

passive(SUPREME_SWORDMASTER_ID, 'Supreme Swordmaster', {
  passiveGrants: () => ({
    ignoreNegativeCombatHitWound: true,
    ignoreNegativeShootingHitWound: true,
  }),
});
activated(
  {
    id: VALOROUS_INTERVENTION_ID,
    name: 'Valorous Intervention',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    can: (scenario, state, unit) =>
      !inCombat(scenario, state, unit) &&
      !unitGrants(scenario, state, unit).cannotBeSetUpElsewhere &&
      !commandBlocker(scenario, state, unit.owner, 'valorousIntervention', unit),
    targets: (scenario, state, unit) =>
      byPoints(
        scenario,
        luminethUnits(scenario, state, unit.owner).filter(
          (u) => u.id !== unit.id && inCombat(scenario, state, u),
        ),
      ),
    use: (ctx, unit, target) => {
      if (!useCommandOn(ctx, 'valorousIntervention', unit)) return;
      note(ctx, `Valorous Intervention: ${unit.name} is set up again beside ${target.name}.`);
      ctx.s.stack.push({
        t: 'place',
        unit: unit.id,
        reason: 'relocate',
        allowance: 0,
        dice: [],
        minEnemyGap: 0,
        relocate: { kind: 'wrath', target: target.id, reach: 1, enemyReach: 1 },
      });
    },
  },
  { kind: 'command' },
);

// ─── Avalenor, the Stoneheart King ────────────────────────────────────────────────

export const AVALENOR_DAMAGED_ID = 'dc5b-fe73-4964-3e30';
export const CALL_OF_THE_MOUNTAINS_ID = '144b-b2e8-1747-bfb';
export const UNBREAKABLE_BULWARK_ID = '9158-802e-d799-61b6';
export const AVALENOR_LANDSLIDE_ID = '8336-535a-b79f-460e';

damagedAttacks(AVALENOR_DAMAGED_ID, 'Firestealer Hammers', 4);
lender(CALL_OF_THE_MOUNTAINS_ID, 'Call of the Mountains', 'mountain', 'ALARITH');
activated(
  {
    id: UNBREAKABLE_BULWARK_ID,
    name: 'Unbreakable Bulwark',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    can: (_scenario, _state, unit) => !unit.charged,
    targets: (scenario, state, unit) => byPoints(scenario, combatTargets(scenario, state, unit)),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Unbreakable Bulwark') < 3) return;
      layTurn(ctx, unit, target, UNBREAKABLE_BULWARK_ID, 'Unbreakable Bulwark');
      note(ctx, `Unbreakable Bulwark: ${target.name} must target ${unit.name} this turn.`);
    },
  },
  {
    effectForcedFightTarget: (eff, attacker) =>
      attacker.id === eff.targetUnit ? eff.sourceUnit : undefined,
  },
);
landslide(AVALENOR_LANDSLIDE_ID, 'Firestealer Hammers');
