/**
 * Idoneth Deepkin: the Heroes' warscrolls (ID5). Readings are I975 onward
 * (`docs/factions/idoneth-deepkin.md`).
 */
import { registerAbility } from '../../engine/abilities/effects.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, rollD3 } from '../../engine/ctx.js';
import { destroyUnit, inflictMortalDamage } from '../../engine/damage.js';
import {
  COMBAT_RANGE,
  combatTargets,
  enemiesInCombat,
  isFactionTerrainUnit,
  profileOf,
  unitsWithin,
  unitWhollyWithin,
} from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import {
  type Activated,
  AURA,
  carriers,
  isWarscroll,
  layTurn,
  markUsedThisBattle,
  markUsedThisTurn,
  usedThisBattle,
  usedThisTurn,
} from './factionCore.js';
import {
  has,
  isArmyUnit,
  isCompanion,
  lay,
  note,
  plusAttacks,
  returnModels,
  turnKey,
  withAbility,
} from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import {
  canFightNext,
  FINDER_OF_WAYS_ID,
  fightsAfter,
  mortalOn,
  tideText,
  wisdom,
} from './idoneth.js';
import {
  activated,
  AKHELIAN,
  ANSWERS,
  ask,
  askUnits,
  auraUnits,
  chargedInto,
  FIGHT_DECLARED,
  FIGHT_DONE,
  HOOKS,
  IDONETH_EXTENSION,
  idonethUnits,
  idonethWith,
  inAura,
  isIdoneth,
  ISHARANN,
  NAMARTI,
  passive,
  readState,
  standing,
  stateOf,
} from './idonethCore.js';
import { byPoints, isOwnMelee, withWeaponAbility } from './nighthaunt.js';

// ─── Shared ───────────────────────────────────────────────────────────────────────

/** Whether `unit` is a friendly Idoneth unit wholly within `range` of a unit with ability `id`. */
export const near = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  id: string,
  opts: { range?: number; others?: boolean } = {},
): boolean =>
  carriers(scenario, state, unit.owner, id).some(
    (h) => inAura(scenario, h, unit, opts.range) && !(opts.others && h.id === unit.id),
  );

/** On a 3+ the target has Strike-last for the rest of the turn. */
export function strikeLast(
  def: Pick<Activated, 'id' | 'name' | 'phase' | 'limit' | 'targets'> & Partial<Activated>,
): void {
  activated(
    {
      turn: 'any',
      ...def,
      use: (ctx, unit, target) => {
        if (abilityRoll(ctx, unit.owner, def.name) < 3) return;
        layTurn(ctx, unit, target, def.id, def.name);
        note(ctx, `${def.name}: ${target.name} has Strike-last this turn.`);
      },
    },
    { effectGrants: () => ({ keywords: ['STRIKE-LAST'] }) },
  );
}

/** A combat phase ability that picks up to 3 friendly units for the rest of the turn. */
function threeTargets(
  def: Pick<Activated, 'id' | 'name' | 'limit'> & {
    text: string;
    units: (scenario: Scenario, state: GameState, unit: UnitState) => UnitState[];
  },
  hooks: Partial<AbilityDefinition>,
): void {
  const { id, name, limit, text, units } = def;
  activated(
    {
      id,
      name,
      phase: 'combat',
      turn: 'any',
      limit,
      can: (scenario, state, unit) => units(scenario, state, unit).length > 0,
      use: (ctx, unit) => {
        const options = units(ctx.scenario, ctx.s, unit);
        askUnits(
          ctx,
          unit.owner,
          id,
          name,
          `Pick up to 3 units: ${text}.`,
          options,
          { min: 1, max: 3 },
          { unit: unit.id },
        );
      },
    },
    hooks,
  );
  ANSWERS.set(id, (ctx, _player, ids, data) => {
    const unit = ctx.s.units[String(data['unit'])]!;
    for (const t of ids) layTurn(ctx, unit, ctx.s.units[t]!, id, name);
    note(ctx, `${name}: ${ids.map((t) => ctx.s.units[t]!.name).join(', ')}.`);
  });
}
/** Units in combat first, then the most points: those an attack bonus helps now. */
const fighters = (scenario: Scenario, state: GameState, units: readonly UnitState[]): UnitState[] =>
  byPoints(scenario, units).sort(
    (a, b) =>
      Number(combatTargets(scenario, state, b).length > 0) -
      Number(combatTargets(scenario, state, a).length > 0),
  );

/** An Isharann ritual roll of D6 for `unit`: 3+ (with Wisdom of the Deep's +1). */
function ritual(ctx: Ctx, unit: UnitState, name: string): boolean {
  const bonus = wisdom(ctx.scenario, ctx.s, unit);
  return abilityRoll(ctx, unit.owner, `${name}: ritual roll`) + bonus >= 3;
}

// ─── Isharann Soulscryer ──────────────────────────────────────────────────────────

// Finder of Ways is asked about by `carry` in `idoneth.ts`.
passive(FINDER_OF_WAYS_ID, 'Finder of Ways', { kind: 'activated' });

// ─── Akhelian King ────────────────────────────────────────────────────────────────

export const WAVE_RIDER_ID = 'df2f-c342-ce81-6eb9';
export const CREST_OF_THE_WAVE_ID = 'b5af-fe01-6e8c-7afd';

activated(
  {
    id: WAVE_RIDER_ID,
    name: 'Wave Rider',
    phase: 'charge',
    turn: 'any',
    limit: 'unitTurn',
    targets: chargedInto,
    use: (ctx, unit, target) => {
      const roll = rollD3(ctx, unit.owner, 'Wave Rider');
      if (roll < 2) return;
      layTurn(ctx, unit, target, WAVE_RIDER_ID, 'Wave Rider');
      note(ctx, `Wave Rider: +1 Rend for ${unit.name}'s Royal Weapons at ${target.name}.`);
      inflictMortalDamage(ctx, target, roll, 'Wave Rider');
    },
  },
  {
    effectModifiers: (eff, { attacker, target, weapon }) =>
      attacker.id === eff.sourceUnit &&
      target.id === eff.targetUnit &&
      weapon.name === 'Akhelian Royal Weapons'
        ? [{ stat: 'rend', value: 1, source: 'Wave Rider' }]
        : [],
  },
);

activated(
  {
    id: CREST_OF_THE_WAVE_ID,
    name: 'Crest of the Wave',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    can: (scenario, state, unit) => unit.charged && combatTargets(scenario, state, unit).length > 0,
    use: (ctx, unit) => layTurn(ctx, unit, unit, CREST_OF_THE_WAVE_ID, 'Crest of the Wave'),
  },
  {
    effectModifiers: (eff, { attacker, target, mode }, scenario, state) => {
      const king = state.units[eff.targetUnit]!;
      return mode === 'fight' &&
        attacker.owner === eff.owner &&
        attacker.id !== king.id &&
        king.status === 'battlefield' &&
        isIdoneth(scenario, attacker) &&
        unitsWithin(scenario, king, target, COMBAT_RANGE)
        ? [{ stat: 'rend', value: 1, source: 'Crest of the Wave' }]
        : [];
    },
  },
);

// ─── Eidolon of Mathlann, Aspect of the Storm ─────────────────────────────────────

export const DRENCH_WITH_HATE_ID = 'b507-23d7-e519-69a0';
export const CRASHING_UPON_THE_FOE_ID = '3e12-4a6f-5779-f168';
export const PULLED_INTO_THE_DEPTHS_ID = '916b-d72b-8ac8-efa3';

standing(DRENCH_WITH_HATE_ID, 'Drench With Hate', {
  effectModifiers: (eff, { attacker, mode }, scenario, state) =>
    mode === 'fight' &&
    attacker.owner === eff.owner &&
    near(scenario, state, attacker, DRENCH_WITH_HATE_ID)
      ? [{ stat: 'wound', value: 1, source: 'Drench With Hate' }]
      : [],
});
passive(CRASHING_UPON_THE_FOE_ID, 'Crashing Upon the Foe', {
  passiveGrants: () => ({ retreatAndCharge: true, noRetreatDamage: true }),
});
strikeLast({
  id: PULLED_INTO_THE_DEPTHS_ID,
  name: 'Pulled Into the Depths',
  phase: 'charge',
  limit: 'armyTurn',
  targets: (scenario, state, unit) =>
    byPoints(
      scenario,
      enemiesInCombat(scenario, state, unit).filter((e) => has(scenario, e, 'HERO')),
    ),
});

// ─── Volturnos, High King of the Deep ─────────────────────────────────────────────

export const FIRST_AMONG_AKHELIANS_ID = '97b1-a57f-b683-7dcb';
export const CEALITH_ID = '349-2ec8-553b-a79f';
export const SUPREME_LORD_OF_TIDES_ID = '4a58-cfb1-b050-ea5f';

standing(FIRST_AMONG_AKHELIANS_ID, 'First Among Akhelians', {
  effectModifiers: (eff, { attacker, mode }, scenario, state) =>
    mode === 'fight' &&
    attacker.owner === eff.owner &&
    has(scenario, attacker, AKHELIAN) &&
    near(scenario, state, attacker, FIRST_AMONG_AKHELIANS_ID, { others: true })
      ? [{ stat: 'hit', value: 1, source: 'First Among Akhelians' }]
      : [],
});
passive(CEALITH_ID, "Cealith, the High King's Shield", {
  passiveGrants: () => ({ magicWard: 3 }),
});
threeTargets(
  {
    id: SUPREME_LORD_OF_TIDES_ID,
    name: 'Supreme Lord of Tides',
    limit: 'armyBattle',
    text: '+1 Attacks for their melee weapons this turn',
    units: (scenario, state, unit) =>
      fighters(
        scenario,
        state,
        auraUnits(scenario, state, unit).filter((u) => u.id !== unit.id),
      ),
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && isOwnMelee(weapon) ? plusAttacks(weapon, 1) : weapon,
  },
);

// ─── Lotann, Warden of the Soul Ledgers ───────────────────────────────────────────

export const FOUNT_OF_WILLPOWER_ID = '9b53-a348-d9e3-1988';
export const CATALOGUE_OF_SOULS_ID = '2bdb-3ae0-8d10-2ab0';
export const EMPOWERED_BY_MEMORY_ID = '8df6-a78f-8299-c7c6';

/** Lotann's soul-quota tokens. */
export const soulTokens = (state: GameState, player: PlayerId): number =>
  readState(state, player).souls ?? 0;

/** What `unit`'s panel shows: this battle round's tide, and Lotann's tokens. */
export function tidesOf(scenario: Scenario, state: GameState, unit: UnitState): string[] {
  const tide = tideText(scenario, state, unit);
  const lotann =
    unit.status === 'battlefield' &&
    withAbility(scenario, state, unit.owner, CATALOGUE_OF_SOULS_ID).some((u) => u.id === unit.id);
  return [
    ...(tide ? [tide] : []),
    ...(lotann ? [`Soul-quota tokens: ${soulTokens(state, unit.owner)}`] : []),
  ];
}

// A casting roll that would fail or miscast is re-rolled (as I156).
passive(FOUNT_OF_WILLPOWER_ID, 'Fount of Willpower', { kind: 'activated' });
IDONETH_EXTENSION.castReroll = (ctx, caster) => {
  const { scenario, s } = ctx;
  const { owner } = caster;
  if (
    soulTokens(s, owner) < 1 ||
    usedThisTurn(s, owner, FOUNT_OF_WILLPOWER_ID) ||
    !has(scenario, caster, ISHARANN) ||
    !near(scenario, s, caster, FOUNT_OF_WILLPOWER_ID)
  ) {
    return null;
  }
  markUsedThisTurn(s, owner, FOUNT_OF_WILLPOWER_ID);
  stateOf(s, owner).souls = soulTokens(s, owner) - 1;
  return 'Fount of Willpower';
};

passive(CATALOGUE_OF_SOULS_ID, 'Catalogue of Souls');
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  const slain = ctx.events.filter((e) => {
    if (e.t !== 'damage' || !e.destroyed) return false;
    const unit = s.units[e.unit];
    return unit !== undefined && unit.owner !== player && isArmyUnit(scenario, unit);
  }).length;
  if (slain === 0 || carriers(scenario, s, player, CATALOGUE_OF_SOULS_ID).length === 0) return;
  stateOf(s, player).souls = soulTokens(s, player) + slain;
  note(ctx, `Catalogue of Souls: Lotann has ${soulTokens(s, player)} soul-quota tokens.`);
});

registerAbility({
  id: EMPOWERED_BY_MEMORY_ID,
  name: 'Empowered by Memory',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'friendly',
    range: 18,
    whollyWithin: true,
    filter: (scenario, _state, _source, target) => isIdoneth(scenario, target),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    layTurn(ctx, unit, target, EMPOWERED_BY_MEMORY_ID, 'Empowered by Memory');
    note(ctx, `Empowered by Memory: Crit (Auto-wound) for ${target.name}'s melee weapons.`);
  },
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.kind === 'melee'
      ? withWeaponAbility(weapon, { t: 'critAutoWound' })
      : weapon,
});

// ─── Ikon of the Sea ──────────────────────────────────────────────────────────────

export const THE_SURGING_SEA_ID = 'ce62-bd37-6e12-5a87';
export const RAPID_APPROACH_ID = 'a726-0d53-4693-99cc';

/** Friendly units beside the Ikon that have yet to charge. */
const surging = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] =>
  byPoints(
    scenario,
    idonethUnits(scenario, state, unit.owner).filter(
      (u) => u.id !== unit.id && !u.chargeDeclared && unitsWithin(scenario, unit, u, COMBAT_RANGE),
    ),
  );
activated(
  {
    id: THE_SURGING_SEA_ID,
    name: 'The Surging Sea',
    phase: 'charge',
    turn: 'your',
    limit: 'armyTurn',
    use: (ctx, unit) => {
      layTurn(ctx, unit, unit, THE_SURGING_SEA_ID, 'The Surging Sea');
      const units = surging(ctx.scenario, ctx.s, unit);
      if (units.length === 0) return;
      askUnits(
        ctx,
        unit.owner,
        THE_SURGING_SEA_ID,
        'The Surging Sea',
        'Pick another unit to roll 1 more dice for its charge rolls this turn.',
        units,
        { min: 0, max: 1 },
        { unit: unit.id },
      );
    },
  },
  { effectGrants: () => ({ chargeExtraDie: 'The Surging Sea' }) },
);
ANSWERS.set(THE_SURGING_SEA_ID, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  for (const id of ids) {
    layTurn(ctx, unit, ctx.s.units[id]!, THE_SURGING_SEA_ID, 'The Surging Sea');
  }
});
passive(RAPID_APPROACH_ID, 'Rapid Approach', { passiveGrants: () => ({ runAndCharge: true }) });

// ─── The two Isharann Tidecasters ─────────────────────────────────────────────────

/** Master of the Ethersea: the Scourge of Aqshy warscroll's, on 1 unit. */
export const ETHERSEA_UNIT_ID = '09c1-5b91-87c6-292c';
/** Master of the Ethersea: the battletome warscroll's, on the whole army. */
export const ETHERSEA_ARMY_ID = 'f8b2-2fb-40e5-2523';
const ETHERSEA = 'Master of the Ethersea';
/** The two warscrolls' abilities have one name, so the army uses one of them a turn (I985). */
const etherseaUsed = (state: GameState, player: PlayerId): boolean =>
  usedThisTurn(state, player, ETHERSEA_UNIT_ID) || usedThisTurn(state, player, ETHERSEA_ARMY_ID);

const TORRENT = part(ETHERSEA_UNIT_ID, 'torrent', 'Torrent of Blows', {
  effectWeaponFor: (eff, unit, weapon) =>
    unit.id === eff.targetUnit && weapon.id === eff.data?.['weapon']
      ? withWeaponAbility(weapon, { t: 'crit2Hits' })
      : weapon,
});
const PROTECTION = part(ETHERSEA_UNIT_ID, 'protection', 'Protection of the Waves', {
  effectAuraGrants: (eff, unit, scenario, state) => {
    if (unit.id !== eff.targetUnit && unit.id !== eff.sourceUnit) return {};
    const [a, b] = [state.units[eff.sourceUnit]!, state.units[eff.targetUnit]!];
    return a.status === 'battlefield' &&
      b.status === 'battlefield' &&
      unitsWithin(scenario, a, b, COMBAT_RANGE)
      ? { ward: 5 }
      : {};
  },
});
const FRENZY = part(ETHERSEA_UNIT_ID, 'frenzy', 'Frenzy of the Ethersea', {
  effectHitRetaliation: (_eff, _target, _attacker, mode, hitDice) =>
    mode === 'fight' ? hitDice.filter((d) => d === 1).length : 0,
});

activated({
  id: ETHERSEA_UNIT_ID,
  name: ETHERSEA,
  phase: 'hero',
  turn: 'your',
  limit: 'armyTurn',
  can: (_scenario, state, unit) => !etherseaUsed(state, unit.owner),
  targets: (scenario, state, unit) => byPoints(scenario, auraUnits(scenario, state, unit)),
  use: (ctx, unit, target) => {
    if (!has(ctx.scenario, target, NAMARTI) && !ritual(ctx, unit, ETHERSEA)) return;
    const blades = profileOf(ctx.scenario, target).weapons.filter((w) => w.kind === 'melee');
    const blows = blades.map((w) => ({
      id: `torrent#${w.id}`,
      label: `Torrent of Blows: ${w.name}`,
      detail: 'Crit (2 Hits)',
    }));
    const waves = {
      id: 'protection',
      label: 'Protection of the Waves',
      detail: 'Ward (5+) for both units while they are within 3" of each other',
    };
    const options = [
      ...blows,
      ...(target.id === unit.id ? [] : [waves]),
      {
        id: 'frenzy',
        label: 'Frenzy of the Ethersea',
        detail: '1 mortal damage on the attacker for each unmodified hit roll of 1 in combat',
      },
    ];
    ask(ctx, unit.owner, ETHERSEA_UNIT_ID, {
      title: ETHERSEA,
      prompt: `Pick an effect for ${target.name}, until your next turn.`,
      options,
      min: 1,
      max: 1,
      defaults: [options[0]!.id],
      data: { unit: unit.id, target: target.id },
    });
  },
});
ANSWERS.set(ETHERSEA_UNIT_ID, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  const [kind, weapon] = ids[0]!.split('#');
  const [id, name] =
    kind === 'torrent'
      ? [TORRENT, 'Torrent of Blows']
      : kind === 'protection'
        ? [PROTECTION, 'Protection of the Waves']
        : [FRENZY, 'Frenzy of the Ethersea'];
  lay(ctx, unit, target.id, id, name, 'startOfNextTurn', weapon ? { weapon } : {});
  note(ctx, `${name}: ${target.name}, until your next turn.`);
});

const MIST = part(ETHERSEA_ARMY_ID, 'mist', 'Creeping Mist', {
  effectAuraGrants: (eff, unit, scenario) =>
    unit.owner === eff.owner && isIdoneth(scenario, unit) ? { shotOnlyWithin: AURA } : {},
});
const STREAM = part(ETHERSEA_ARMY_ID, 'stream', 'Surging Stream', {
  effectAuraGrants: (eff, unit, scenario) =>
    unit.owner === eff.owner && isIdoneth(scenario, unit)
      ? { runRollModifier: 1, chargeRollModifier: 1 }
      : {},
});
const RIPTIDE = part(ETHERSEA_ARMY_ID, 'riptide', 'Spiteful Riptide', {
  triggerWindow: 'afterMove',
  onTrigger: (eff, ctx, { unit, moveKind }) => {
    if (!unit || unit.owner === eff.owner || moveKind !== 'retreat') return;
    const roll = rollD3(ctx, eff.owner, `Spiteful Riptide on ${unit.name}`);
    inflictMortalDamage(ctx, unit, roll, 'Spiteful Riptide');
  },
});
const ARMY_EFFECTS = [
  {
    id: STREAM,
    label: 'Surging Stream',
    detail: '+1 to run and charge rolls for your units',
  },
  {
    id: MIST,
    label: 'Creeping Mist',
    detail: 'your units cannot be shot from more than 12" away',
  },
  {
    id: RIPTIDE,
    label: 'Spiteful Riptide',
    detail: 'D3 mortal damage on each enemy unit that retreats',
  },
];
activated({
  id: ETHERSEA_ARMY_ID,
  name: ETHERSEA,
  phase: 'hero',
  turn: 'your',
  limit: 'armyTurn',
  can: (_scenario, state, unit) => !etherseaUsed(state, unit.owner),
  use: (ctx, unit) => {
    if (!ritual(ctx, unit, ETHERSEA)) return;
    ask(ctx, unit.owner, ETHERSEA_ARMY_ID, {
      title: ETHERSEA,
      prompt: 'Pick an effect for your army, until your next turn.',
      options: ARMY_EFFECTS,
      min: 1,
      max: 1,
      defaults: [ARMY_EFFECTS[0]!.id],
      data: { unit: unit.id },
    });
  },
});
ANSWERS.set(ETHERSEA_ARMY_ID, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const { id, label } = ARMY_EFFECTS.find((e) => e.id === ids[0])!;
  lay(ctx, unit, `${player}:${ETHERSEA_ARMY_ID}`, id, label, 'startOfNextTurn');
  note(ctx, `${label}, until your next turn.`);
});

// ─── Akhelian Thrallmaster ────────────────────────────────────────────────────────

export const THRALLMASTER_ID = '288-aa7c-ea43-2b67';
export const AKHELIAN_INSIGHTS_ID = '25-a26-e82a-5d1a';
export const THRALLS_WARSCROLL = '719d-2822-d67a-2ec8';

passive(THRALLMASTER_ID, 'Thrallmaster', { kind: 'activated' });
FIGHT_DECLARED.push((ctx, player, unit) => {
  const { scenario, s } = ctx;
  if (!withAbility(scenario, s, player, THRALLMASTER_ID).some((u) => u.id === unit.id)) return;
  const units = byPoints(
    scenario,
    idonethWith(scenario, s, player, NAMARTI).filter(
      (u) =>
        isWarscroll(scenario, u, THRALLS_WARSCROLL) &&
        unitsWithin(scenario, unit, u, COMBAT_RANGE) &&
        canFightNext(scenario, s, u),
    ),
  );
  if (units.length === 0) return;
  askUnits(
    ctx,
    player,
    THRALLMASTER_ID,
    'Thrallmaster',
    `Pick a Namarti Thralls unit to fight straight after ${unit.name}.`,
    units,
    { min: 0, max: 1 },
    { after: unit.id },
  );
});
ANSWERS.set(THRALLMASTER_ID, (ctx, player, ids, data) => {
  if (ids[0])
    fightsAfter(ctx, player, { after: String(data['after']), next: ids[0], by: 'thrallmaster' });
});

// It costs nothing and has no choice, so it is used for you in every combat phase (I986).
standing(AKHELIAN_INSIGHTS_ID, 'Akhelian Insights', {
  kind: 'activated',
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    state.phase === 'combat' &&
    unit.owner === eff.owner &&
    weapon.kind === 'melee' &&
    has(scenario, unit, NAMARTI) &&
    near(scenario, state, unit, AKHELIAN_INSIGHTS_ID)
      ? withWeaponAbility(weapon, { t: 'crit2Hits' })
      : weapon,
});

// ─── Eidolon of Mathlann, Aspect of the Sea ───────────────────────────────────────

export const DORMANT_ENERGIES_ID = 'ea29-2d7a-119b-1f55';
export const TRANQUILLITY_ID = 'bdc5-8eff-df89-9964';
export const VENGEFUL_WAVES_ID = 'e4e4-d59c-32a1-ed71';
export const TSUNAMI_OF_TERROR_ID = 'd4b3-bede-2080-6771';

passive(DORMANT_ENERGIES_ID, 'Dormant Energies', {
  passiveGrants: () => ({ castingRollBonus: 1 }),
});
passive(TRANQUILLITY_ID, 'Tranquillity of the Abyss', {
  auraGrants: (source, unit, scenario) =>
    inAura(scenario, source, unit) ? { ignoreNegativeControlScore: true } : {},
});
activated(
  {
    id: VENGEFUL_WAVES_ID,
    name: 'Vengeful Waves',
    phase: 'charge',
    turn: 'any',
    limit: 'armyTurn',
    can: (_scenario, _state, unit) => !unit.charged,
    targets: (scenario, state, unit) => byPoints(scenario, enemiesInCombat(scenario, state, unit)),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Vengeful Waves') < 3) return;
      layTurn(ctx, unit, target, VENGEFUL_WAVES_ID, 'Vengeful Waves');
      note(ctx, `Vengeful Waves: ${target.name} cannot use commands this turn.`);
    },
  },
  { effectGrants: () => ({ cannotUseCommands: true }) },
);
registerAbility({
  id: TSUNAMI_OF_TERROR_ID,
  name: 'Tsunami of Terror',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: { side: 'enemy', range: AURA },
  maxTargets: 3,
  resolve: ({ ctx, unit, target, targets }) => {
    for (const t of targets ?? (target ? [target] : [])) {
      lay(ctx, unit, t.id, TSUNAMI_OF_TERROR_ID, 'Tsunami of Terror', 'startOfNextTurn');
      note(ctx, `Tsunami of Terror: -1 to save rolls for ${t.name} in combat.`);
    }
  },
  effectModifiers: (eff, { target, mode }) =>
    mode === 'fight' && target.id === eff.targetUnit
      ? [{ stat: 'save', value: -1, source: 'Tsunami of Terror' }]
      : [],
});

// ─── Isharann Soulrender ──────────────────────────────────────────────────────────

export const LURELIGHT_ID = '6822-231b-cd10-d7f0';
export const HANGMANS_KNOT_ID = '15ce-dda6-8aec-5f94';
const LURED_AT_ONCE = 3;

/** `unit` rolls a D3 (plus `bonus`): on a 2+ that many slain models return to `target`. */
export function lurelight(
  ctx: Ctx,
  unit: UnitState,
  target: UnitState,
  name: string,
  bonus = 0,
): void {
  const roll = rollD3(ctx, unit.owner, `${name}: ${target.name}`) + bonus;
  if (roll < 2) return;
  const back = returnModels(ctx, target, roll * profileOf(ctx.scenario, target).health);
  note(ctx, `${name}: ${back} slain model(s) return to ${target.name}.`);
}
const slainModels = (unit: UnitState): number => unit.models.filter((m) => !m.alive).length;
/** The Namarti units a Lurelight can still help this turn, the most slain models first. */
const lurable = (scenario: Scenario, state: GameState, unit: UnitState): UnitState[] => {
  const { lured } = readState(state, unit.owner);
  const done = lured?.turn === turnKey(state) ? lured.units : [];
  return auraUnits(scenario, state, unit)
    .filter((u) => has(scenario, u, NAMARTI) && slainModels(u) > 0 && !done.includes(u.id))
    .sort((a, b) => slainModels(b) - slainModels(a));
};
activated({
  id: LURELIGHT_ID,
  name: 'Lurelight',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'return slain models to up to 3 Namarti units wholly within 12"?',
  can: (scenario, state, unit) => lurable(scenario, state, unit).length > 0,
  use: (ctx, unit) => {
    const units = lurable(ctx.scenario, ctx.s, unit);
    if (units.length <= LURED_AT_ONCE) {
      return lure(
        ctx,
        unit,
        units.map((u) => u.id),
      );
    }
    askUnits(
      ctx,
      unit.owner,
      LURELIGHT_ID,
      'Lurelight',
      'Pick up to 3 Namarti units to return slain models to.',
      units,
      { min: 0, max: LURED_AT_ONCE },
      { unit: unit.id },
    );
  },
});
function lure(ctx: Ctx, unit: UnitState, ids: string[]): void {
  const st = stateOf(ctx.s, unit.owner);
  const turn = turnKey(ctx.s);
  st.lured = { turn, units: [...(st.lured?.turn === turn ? st.lured.units : []), ...ids] };
  const bonus = wisdom(ctx.scenario, ctx.s, unit);
  for (const id of ids) lurelight(ctx, unit, ctx.s.units[id]!, 'Lurelight', bonus);
}
ANSWERS.set(LURELIGHT_ID, (ctx, _player, ids, data) =>
  lure(ctx, ctx.s.units[String(data['unit'])]!, ids),
);

activated({
  id: HANGMANS_KNOT_ID,
  name: "Hangman's Knot",
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  // The Hero it is likeliest to destroy first.
  targets: (scenario, state, unit) =>
    enemiesInCombat(scenario, state, unit)
      .filter((e) => has(scenario, e, 'HERO') && profileOf(scenario, e).health < 12)
      .sort((a, b) => profileOf(scenario, a).health - profileOf(scenario, b).health),
  use: (ctx, unit, target) => {
    const dice = d6s(ctx, 2);
    ctx.events.push({ t: 'roll', player: unit.owner, label: "Hangman's Knot", dice });
    if (dice[0]! + dice[1]! <= profileOf(ctx.scenario, target).health) return;
    note(ctx, `Hangman's Knot: ${target.name} is destroyed.`);
    destroyUnit(ctx, target, "Hangman's Knot");
  },
});

// ─── Mathaela, Oracle of the Abyss ────────────────────────────────────────────────

export const SIREN_SONG_ID = '50e1-8aa1-f3a6-c6c5';
export const CRUSHING_PRESSURE_ID = 'ac62-c51d-02e8-6c17';
const MOST_PRESSURE = 10;

threeTargets(
  {
    id: SIREN_SONG_ID,
    name: 'Siren Song of The Abyss',
    limit: 'unitTurn',
    text: '+1 Attacks for their Companion weapons this turn',
    units: (scenario, state, unit) =>
      fighters(
        scenario,
        state,
        auraUnits(scenario, state, unit).filter((u) =>
          profileOf(scenario, u).weapons.some(isCompanion),
        ),
      ),
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && isCompanion(weapon) ? plusAttacks(weapon, 1) : weapon,
  },
);
registerAbility({
  id: CRUSHING_PRESSURE_ID,
  name: 'Crushing Pressure',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: { side: 'enemy', range: 18 },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    const { health } = profileOf(ctx.scenario, target);
    mortalOn(ctx, unit, target, 'Crushing Pressure', Math.min(health, MOST_PRESSURE), 4);
  },
});

// ─── Ikon of the Storm ────────────────────────────────────────────────────────────

export const STORM_OF_BLADES_ID = '20f6-1028-da75-9e2b';
export const WHIRLPOOLS_FURY_ID = '2ebc-7312-3b2a-5b80';

/** After the first of its two fights: Strike-last for the rest of the turn. */
const BLADES_SPENT = part(STORM_OF_BLADES_ID, 'last', 'Storm of Blades (Strike-last)', {
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});
const bladesKey = (unit: UnitState): string => `${STORM_OF_BLADES_ID}:${unit.id}`;
activated({
  id: STORM_OF_BLADES_ID,
  name: 'Storm of Blades',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  can: (scenario, state, unit) =>
    !usedThisBattle(state, unit.owner, bladesKey(unit)) && canFightNext(scenario, state, unit),
  use: (ctx, unit) => {
    markUsedThisBattle(ctx.s, unit.owner, bladesKey(unit));
    lay(ctx, unit, unit.id, STORM_OF_BLADES_ID, 'Storm of Blades', 'phase');
    note(ctx, `Storm of Blades: ${unit.name} can fight twice this phase.`);
  },
});
FIGHT_DONE.push((ctx, _player, unit) => {
  const { s } = ctx;
  const twice = s.effects?.find((e) => e.id === STORM_OF_BLADES_ID && e.targetUnit === unit.id);
  if (!twice || unit.status !== 'battlefield') return;
  s.effects = s.effects!.filter((e) => e !== twice);
  layTurn(ctx, unit, unit, BLADES_SPENT, 'Storm of Blades (Strike-last)');
  unit.fought = false;
  note(ctx, `Storm of Blades: ${unit.name} can fight again this phase, with Strike-last.`);
});

/** On a friendly unit that retreats near the Ikon of the Storm, from its declaration (I987). */
const WHIRLED = part(WHIRLPOOLS_FURY_ID, 'retreat', "Whirlpool's Fury", {
  effectGrants: (_eff, unit, scenario) => ({
    retreatAndShoot: true,
    retreatAndCharge: true,
    ...(isIdoneth(scenario, unit) ? { noRetreatDamage: true } : {}),
  }),
});
standing(WHIRLPOOLS_FURY_ID, "Whirlpool's Fury", {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner !== eff.owner &&
    carriers(scenario, state, eff.owner, WHIRLPOOLS_FURY_ID).some((h) =>
      unitsWithin(scenario, h, unit, COMBAT_RANGE),
    )
      ? { cannotRetreat: true }
      : {},
});
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  const top = s.stack[s.stack.length - 1];
  if (top?.t !== 'place' || top.reason !== 'retreat') return;
  const unit = s.units[top.unit]!;
  if (unit.owner !== player || isFactionTerrainUnit(scenario, unit)) return;
  if (s.effects?.some((e) => e.id === WHIRLED && e.targetUnit === unit.id)) return;
  const ikon = carriers(scenario, s, player, WHIRLPOOLS_FURY_ID).find((h) =>
    unitWhollyWithin(scenario, h, unit, AURA),
  );
  if (ikon) layTurn(ctx, ikon, unit, WHIRLED, "Whirlpool's Fury");
});
