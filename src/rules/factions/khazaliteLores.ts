/**
 * Khazalite Holds lores and manifestations (task KH7): the two rune lores, the Ancestor God
 * Recitations, the Vulkyn Gifts, the Magmic Invocations and the three invocations' abilities.
 */
import { effectsOnUnit, registerAbility, unitGrants } from '../../engine/abilities/effects.js';
import {
  findSummonPlacement,
  isManifestationInPlayOrBanished,
  setUpManifestation,
} from '../../engine/abilities/magic.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import type { Ctx } from '../../engine/ctx.js';
import { rollD3 } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import {
  enemiesWithin,
  inCombat,
  isFactionTerrainUnit,
  profileOf,
  unitsOf,
  unitsWithin,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type { ActiveEffect, GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import {
  activated,
  ANSWERS,
  ask,
  frameOf,
  friendsNear,
  GRIMMDRON,
  has,
  HOOKS,
  isCompanion,
  isGrudging,
  isKhazalite,
  isPriest,
  KHAZALITE,
  lay,
  MONSTER,
  note,
  passive,
  plusAttacks,
  readState,
  stateOf,
  thisTurn,
  underAura,
  unitChoices,
} from './khazaliteCore.js';
import { abilityRoll, rune } from './khazaliteWarscrolls.js';

// ─── The rune lores ───────────────────────────────────────────────────────────────

export const RUNE_OF_MIGHT_ID = 'ee0a-63f2-e4e5-2da9';
export const RUNE_OF_SANCTUARY_ID = 'a445-bf6d-6d8a-9666';
export const RUNE_OF_WARDING_ID = '200d-563d-8d04-f390';
export const RUNE_OF_DISMAY_ID = '24b1-ff27-f0f4-14cd';
export const RUNE_OF_COURAGE_ID = 'f4bf-03c0-aa4f-64ca';
export const RUNE_OF_THE_FURNACE_ID = '2292-2f84-362a-679f';
/** Rune of Sanctuary: the units it covers are hidden from enemies further away than this. */
const SANCTUARY_SIGHT = 12;

/** The caster of a rune that is still in play, with the reach it was cast at. */
const runeSource = (
  eff: ActiveEffect,
  state: GameState,
): { caster: UnitState; range: number } | undefined => {
  const caster = state.units[eff.sourceUnit];
  return caster?.status === 'battlefield'
    ? { caster, range: Number(eff.data?.['range'] ?? 0) }
    : undefined;
};

/** A rune that lasts until the start of your next turn around its caster. */
function lastingRune(
  id: string,
  name: string,
  value: number,
  range: number,
  extra: Partial<AbilityDefinition>,
): void {
  rune(
    id,
    name,
    value,
    range,
    (ctx, caster, reach) => {
      lay(ctx, caster, caster.id, id, name, 'startOfNextTurn', { range: reach });
      note(ctx, `${name}: it reaches ${reach}" from ${caster.name} until your next turn.`);
    },
    extra,
  );
}

lastingRune(RUNE_OF_MIGHT_ID, 'Rune of Might', 6, 3, {
  unlimited: true,
  effectWeaponFor: (eff, unit, weapon, scenario, state) => {
    const from = runeSource(eff, state);
    return from &&
      unit.owner === eff.owner &&
      weapon.kind === 'melee' &&
      !isCompanion(weapon) &&
      isKhazalite(scenario, unit) &&
      unitsWithin(scenario, from.caster, unit, from.range)
      ? { ...weapon, rend: weapon.rend + 1 }
      : weapon;
  },
});

lastingRune(RUNE_OF_SANCTUARY_ID, 'Rune of Sanctuary', 7, 12, {
  effectAuraHidesUnit: (eff, attacker, target, scenario, state) => {
    if (target.owner !== eff.owner || attacker.owner === eff.owner) return false;
    const from = runeSource(eff, state);
    return (
      from !== undefined &&
      isKhazalite(scenario, target) &&
      underAura(scenario, from.caster, target, from.range) &&
      !unitsWithin(scenario, attacker, target, SANCTUARY_SIGHT)
    );
  },
});

lastingRune(RUNE_OF_WARDING_ID, 'Rune of Warding', 7, 12, {
  effectNoCrits: (eff, sit, scenario, state) => {
    if (sit.attacker.owner === eff.owner) return false;
    const from = runeSource(eff, state);
    return from !== undefined && unitsWithin(scenario, from.caster, sit.attacker, from.range);
  },
});

lastingRune(RUNE_OF_DISMAY_ID, 'Rune of Dismay', 6, 6, {
  unlimited: true,
  effectWeaponFor: (eff, unit, weapon, scenario, state) => {
    if (unit.owner === eff.owner || weapon.kind !== 'melee') return weapon;
    const from = runeSource(eff, state);
    if (!from || !unitsWithin(scenario, from.caster, unit, from.range)) return weapon;
    // A fixed Attacks characteristic stays at 1 or more (I226).
    const { n, plus } = weapon.attacks;
    return {
      ...weapon,
      attacks: { ...weapon.attacks, plus: n === 0 ? Math.max(1, plus - 1) : plus - 1 },
    };
  },
});

lastingRune(RUNE_OF_COURAGE_ID, 'Rune of Courage', 6, 12, {
  effectAuraGrants: (eff, unit, scenario, state) => {
    if (unit.owner !== eff.owner) return {};
    const from = runeSource(eff, state);
    return from && isKhazalite(scenario, unit) && underAura(scenario, from.caster, unit, from.range)
      ? { chargeReroll: 'Rune of Courage' }
      : {};
  },
});

rune(RUNE_OF_THE_FURNACE_ID, 'Rune of the Furnace', 8, 12, (ctx, caster, reach) => {
  const foes = enemiesWithin(ctx.scenario, ctx.s, caster, reach).filter((e) =>
    isUnitVisible(ctx.scenario, ctx.s, caster, e),
  );
  for (const e of foes) {
    if (e.status !== 'battlefield') continue;
    const n = rollD3(ctx, caster.owner, `Rune of the Furnace (${e.name})`);
    inflictMortalDamage(ctx, e, n, 'Rune of the Furnace');
  }
});

// ─── Prayers ──────────────────────────────────────────────────────────────────────

export const TO_VALAYA_ID = '5420-f97f-7e56-71e1';
export const TO_GAZUL_ID = '6dfb-c535-0213-7da7';
export const TO_GRIMNIR_ID = '0841-2f14-ea7c-0310';
export const FURY_OF_VULCATRIX_ID = 'c658-f8c4-2b8b-80cf';
export const ICHOR_ID = '55c3-be96-fd2d-d801';
export const BLAZING_IMPETUS_ID = '53d6-9419-fff1-4e76';
const PRAYER_RANGE = 12;
const SECOND_KEY = 'khSecondTarget';

const isGrimmdronPriest = (scenario: Scenario, unit: UnitState): boolean =>
  has(scenario, unit, GRIMMDRON) && isPriest(scenario, unit);

interface Blessing {
  id: string;
  name: string;
  value: number;
  /** The keyword of the friendly units it can be chanted for. */
  keyword: string;
  can?: (unit: UnitState) => boolean;
  /** The chanting roll from which a second unit can be picked. */
  second?: number;
  bless: (ctx: Ctx, chanter: UnitState, target: UnitState, roll: number) => void;
}
const BLESSINGS = new Map<string, Blessing>();

/** The other units a blessing can reach once its first target is known. */
const secondTargets = (
  scenario: Scenario,
  state: GameState,
  chanter: UnitState,
  first: UnitState,
  b: Blessing,
): UnitState[] =>
  [chanter, ...friendsNear(scenario, state, chanter, PRAYER_RANGE, () => true)].filter(
    (u) => u.id !== first.id && has(scenario, u, b.keyword) && (b.can?.(u) ?? true),
  );

/** A prayer for a visible friendly unit wholly within 12" of the chanter, and perhaps a second. */
function blessing(b: Blessing, extra: Partial<AbilityDefinition> = {}): void {
  BLESSINGS.set(b.id, b);
  const grimmdron = b.keyword === GRIMMDRON;
  registerAbility({
    id: b.id,
    name: b.name,
    kind: 'prayer',
    bsdata: true,
    chantingValue: b.value,
    ...(grimmdron ? { canUse: (sc, _s, unit) => isGrimmdronPriest(sc, unit) } : {}),
    target: {
      side: 'friendly',
      range: PRAYER_RANGE,
      whollyWithin: true,
      keywords: [b.keyword],
      filter: (_sc, _s, _source, t) => !t.isManifestation && (b.can?.(t) ?? true),
    },
    resolve: ({ ctx, unit, target, roll }) => {
      if (!target) return;
      const total = roll ?? 0;
      const others =
        b.second !== undefined && total >= b.second
          ? secondTargets(ctx.scenario, ctx.s, unit, target, b)
          : [];
      b.bless(ctx, unit, target, total);
      if (others.length === 0) return;
      ask(ctx, unit.owner, SECOND_KEY, {
        title: b.name,
        prompt: `The chanting roll was ${b.second}+: you can pick a second unit.`,
        options: unitChoices(others),
        min: 0,
        max: 1,
        units: true,
        defaults: [others[0]!.id],
        data: { prayer: b.id, unit: unit.id, roll: total },
      });
    },
    ...extra,
  });
}

ANSWERS.set(SECOND_KEY, (ctx, _player, ids, data) => {
  if (!ids[0]) return;
  BLESSINGS.get(String(data['prayer']))!.bless(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    ctx.s.units[ids[0]]!,
    Number(data['roll']),
  );
});

/** Lays the prayer's own effect on its target until the start of your next turn. */
const untilNextTurn =
  (id: string, name: string, data?: (roll: number) => ActiveEffect['data']): Blessing['bless'] =>
  (ctx, chanter, target, roll) =>
    lay(ctx, chanter, target.id, id, name, 'startOfNextTurn', data?.(roll));

blessing(
  {
    id: TO_VALAYA_ID,
    name: 'Recitation to Valaya',
    value: 4,
    keyword: KHAZALITE,
    second: 8,
    bless: untilNextTurn(TO_VALAYA_ID, 'Recitation to Valaya'),
  },
  {
    unlimited: true,
    effectModifiers: (eff, sit) =>
      sit.target.id === eff.targetUnit
        ? [{ stat: 'wound', value: -1, source: 'Recitation to Valaya', appliesToCompanion: true }]
        : [],
  },
);

registerAbility({
  id: TO_GAZUL_ID,
  name: 'Recitation to Gazul',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: 9,
  resolve: ({ ctx, unit, roll }) => {
    const range = (roll ?? 0) >= 9 ? 18 : 12;
    lay(ctx, unit, unit.id, TO_GAZUL_ID, 'Recitation to Gazul', 'startOfNextTurn', { range });
    note(ctx, `Recitation to Gazul: no enemy can be set up within ${range}" of ${unit.name}.`);
  },
  effectGrants: (eff) => ({
    setUpExclusion: { range: Number(eff.data?.['range'] ?? 12), units: true },
  }),
});

// Recitation to Grimnir: mortal damage each time the target has used a Core ability (I721).

registerAbility({
  id: TO_GRIMNIR_ID,
  name: 'Recitation to Grimnir',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 5,
  highChantThreshold: 10,
  target: {
    side: 'enemy',
    range: 18,
    filter: (scenario, _state, _source, t) => !isFactionTerrainUnit(scenario, t),
  },
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const high = (roll ?? 0) >= 10;
    lay(ctx, unit, target.id, TO_GRIMNIR_ID, 'Recitation to Grimnir', 'startOfNextTurn', { high });
    note(
      ctx,
      `Recitation to Grimnir: ${target.name} suffers ${high ? 'D3' : '1'} mortal damage each time it moves, charges, shoots or fights.`,
    );
  },
});

/** Moves that are Core abilities (Redeploy moves are `normal` ones); a charge is counted by its roll. */
const MOVES: readonly string[] = ['normal', 'run', 'retreat', 'powerThrough'];

HOOKS.afterActionChoices.push((ctx, player) => {
  const { s } = ctx;
  const curseOn = (id: string): ActiveEffect | undefined =>
    effectsOnUnit(s, id).find((e) => e.id === TO_GRIMNIR_ID && e.owner === player);
  const now = [...(readState(s, player).cursed ?? [])];
  if (now.length === 0 && !s.effects?.some((e) => e.id === TO_GRIMNIR_ID && e.owner === player)) {
    return;
  }
  const add = (unit: string, what: (typeof now)[number]['what']): void => {
    if (curseOn(unit) && !now.some((c) => c.unit === unit && c.what === what)) {
      now.push({ unit, what });
    }
  };
  for (const ev of ctx.events) {
    if (ev.t === 'moved' && MOVES.includes(ev.kind)) add(ev.unit, 'move');
    else if (ev.t === 'chargeRoll') add(ev.unit, 'charge');
    else if (ev.t === 'attacks' && ev.mode === 'shoot') add(ev.attacker, 'shoot');
  }
  for (const f of s.stack) if (f.t === 'targets' && f.mode === 'fight') add(f.unit, 'fight');
  // Each is over once nothing about the unit is left to resolve.
  const open = now.filter((c) => s.stack.some((f) => frameOf(f, c.unit)));
  const st = stateOf(s, player);
  if (open.length > 0) st.cursed = open;
  else delete st.cursed;
  for (const c of now) {
    if (open.includes(c)) continue;
    const curse = curseOn(c.unit);
    const unit = s.units[c.unit]!;
    if (!curse || unit.status !== 'battlefield') continue;
    const n = curse.data?.['high'] === true ? rollD3(ctx, player, 'Recitation to Grimnir') : 1;
    inflictMortalDamage(ctx, unit, n, 'Recitation to Grimnir');
  }
});

blessing(
  {
    id: FURY_OF_VULCATRIX_ID,
    name: 'Fury of Vulcatrix',
    value: 4,
    keyword: GRIMMDRON,
    bless: untilNextTurn(FURY_OF_VULCATRIX_ID, 'Fury of Vulcatrix', (roll) => ({
      high: roll >= 8,
    })),
  },
  {
    highChantThreshold: 8,
    effectModifiers: (eff, sit) =>
      sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
        ? [{ stat: 'hit', value: 1, source: 'Fury of Vulcatrix', appliesToCompanion: true }]
        : [],
    effectWeaponFor: (eff, unit, weapon) =>
      eff.data?.['high'] === true && unit.id === eff.targetUnit && weapon.kind === 'melee'
        ? plusAttacks(weapon, 1)
        : weapon,
  },
);

/** Whether the Ichor of the Ur-Salamander is on `unit` (Volcanic Blood then does D3 damage). */
export const hasIchor = (state: GameState, unit: UnitState): boolean =>
  effectsOnUnit(state, unit.id).some((e) => e.id === ICHOR_ID);

blessing(
  {
    id: ICHOR_ID,
    name: 'Ichor of the Ur-Salamander',
    value: 3,
    keyword: GRIMMDRON,
    second: 6,
    bless: untilNextTurn(ICHOR_ID, 'Ichor of the Ur-Salamander'),
  },
  {
    unlimited: true,
    effectSaveRollsHurt: (ctx, _eff, unit, dice) =>
      has(ctx.scenario, unit, MONSTER) ? 0 : dice.filter((d) => d === 1).length,
  },
);

// Blazing Impetus: a normal move, or a retreat out of combat, in the hero phase. It is no move of
// the movement phase, so the unit can still move there; after a retreat it cannot shoot or charge
// this turn (I722).
const RETREATED = 'khazalite-impetus:retreated';
registerAbility({
  id: RETREATED,
  name: 'Blazing Impetus (retreated)',
  kind: 'passive',
  effectGrants: () => ({ cannotCharge: true }),
});

blessing(
  {
    id: BLAZING_IMPETUS_ID,
    name: 'Blazing Impetus',
    value: 5,
    keyword: GRIMMDRON,
    can: (unit) => !unit.setUpThisTurn,
    second: 10,
    bless: (ctx, chanter, target) => {
      const { scenario, s } = ctx;
      const grants = unitGrants(scenario, s, target);
      const retreat = inCombat(scenario, s, target);
      if (grants.cannotMove || (retreat && grants.cannotRetreat)) {
        note(ctx, `Blazing Impetus: ${target.name} cannot move.`);
        return;
      }
      if (retreat) {
        if (!grants.retreatAndShoot) target.shot = true;
        if (!grants.retreatAndCharge) {
          lay(ctx, chanter, target.id, RETREATED, 'Blazing Impetus (retreated)', 'turn');
        }
      }
      s.stack.push({
        t: 'place',
        unit: target.id,
        reason: retreat ? 'retreat' : 'normal',
        allowance: profileOf(scenario, target).move + (grants.moveBonus ?? 0),
        dice: [],
        extraMove: true,
      });
    },
  },
  {},
);

// ─── The Magmic Invocations ───────────────────────────────────────────────────────

export const SUMMON_INFERNOTH_ID = '72b6-bec1-46fa-a02d';
export const SUMMON_FYREWALL_ID = 'aa6f-7670-c51c-2cf';
export const SUMMON_FLAME_SPITTER_ID = '77-e88f-355b-645f';
export const INFERNOTH_WARSCROLL = 'bc11-e1c6-f5de-ed0b';
export const FYREWALL_WARSCROLL = '62d9-5397-25fb-ec2';
export const FLAME_SPITTER_WARSCROLL = 'f214-324b-6674-cf4';
const INVOCATION_RANGE = 12;

/** A summon chanted by a Grimmdron Priest, as a prayer (as for the Judgements of Khorne, I468). */
function invocation(id: string, name: string, warscroll: string, value: number, gap: number): void {
  registerAbility({
    id,
    name,
    kind: 'prayer',
    bsdata: true,
    chantingValue: value,
    canUse: (sc, state, unit) =>
      isGrimmdronPriest(sc, unit) &&
      !isManifestationInPlayOrBanished(state, unit.owner, warscroll) &&
      findSummonPlacement(sc, state, unit, warscroll, INVOCATION_RANGE, gap) !== null,
    resolve: ({ ctx, unit }) => {
      if (!setUpManifestation(ctx, unit, warscroll, INVOCATION_RANGE, gap)) {
        note(ctx, `${name}: there is no room to set it up.`);
      }
    },
  });
}
invocation(SUMMON_INFERNOTH_ID, 'Summon Molten Infernoth', INFERNOTH_WARSCROLL, 6, 9);
invocation(SUMMON_FYREWALL_ID, 'Summon Runic Fyrewall', FYREWALL_WARSCROLL, 4, 0);
invocation(
  SUMMON_FLAME_SPITTER_ID,
  'Summon Zharrgron Flame-spitter',
  FLAME_SPITTER_WARSCROLL,
  4,
  0,
);

export const ROARING_RUNE_FIRE_ID = 'ceca-c01c-a505-e490';
export const FLAMESCARRED_ID = '6786-1165-b1e6-b28f';
export const MAGMA_BLAST_ID = '97c7-796b-448b-db56';
const RUNE_FIRE = 'Roaring Rune-fire';
const FIRE_KEY = 'khRuneFire';
const FIRE_ROLL_KEY = 'khRuneFireRoll';
const FIRE_RANGE = 6;
const FIRE_TARGETS = 3;
const FLAMESCARRED_KEY = 'khFlamescarred';

/** Whether the unit that summoned this manifestation has any grudge marks. */
const summonerGrudging = (scenario: Scenario, state: GameState, unit: UnitState): boolean => {
  const by = unit.summonedBy ? state.units[unit.summonedBy] : undefined;
  return by?.status === 'battlefield' && isGrudging(scenario, state, by);
};

/** The army's manifestations on the battlefield with ability `id`. */
const invocations = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  id: string,
): UnitState[] =>
  unitsOf(state, player).filter(
    (u) => u.isManifestation && profileOf(scenario, u).abilities.some((a) => a.id === id),
  );

const scorched = (scenario: Scenario, state: GameState, wall: UnitState): UnitState[] =>
  enemiesWithin(scenario, state, wall, FIRE_RANGE);

activated(
  {
    id: ROARING_RUNE_FIRE_ID,
    name: RUNE_FIRE,
    phase: 'movement',
    turn: 'enemy',
    limit: 'unitTurn',
    users: (sc, s, player) => invocations(sc, s, player, ROARING_RUNE_FIRE_ID),
    can: (sc, s, unit) => scorched(sc, s, unit).length > 0,
    use: (ctx, unit) => {
      const foes = scorched(ctx.scenario, ctx.s, unit);
      const max = Math.min(FIRE_TARGETS, foes.length);
      ask(ctx, unit.owner, FIRE_KEY, {
        title: RUNE_FIRE,
        prompt: `Pick up to ${max} enemy unit(s) within 6" of ${unit.name}. On a 1-3, -3 control score this turn; on a 4-6, 2 mortal damage.`,
        options: unitChoices(foes),
        min: 1,
        max,
        units: true,
        defaults: foes.slice(0, max).map((u) => u.id),
        data: { unit: unit.id },
      });
    },
  },
  { effectControlScoreBonus: () => -3 },
);

/** Applies one roll of Roaring Rune-fire. */
function runeFire(ctx: Ctx, wall: UnitState, target: UnitState, roll: number): void {
  if (target.status !== 'battlefield') return;
  if (roll >= 4) inflictMortalDamage(ctx, target, 2, RUNE_FIRE);
  else {
    lay(ctx, wall, target.id, ROARING_RUNE_FIRE_ID, RUNE_FIRE, 'turn');
    note(ctx, `${RUNE_FIRE}: -3 to ${target.name}'s control score this turn.`);
  }
}

ANSWERS.set(FIRE_KEY, (ctx, player, ids, data) => {
  const wall = ctx.s.units[String(data['unit'])]!;
  const choice = summonerGrudging(ctx.scenario, ctx.s, wall);
  for (const id of ids) {
    const target = ctx.s.units[id]!;
    const roll = abilityRoll(ctx, player, `${RUNE_FIRE} (${target.name})`);
    // Adding or subtracting 1 only matters on a 3 or a 4 (I723).
    if (!choice || (roll !== 3 && roll !== 4)) {
      runeFire(ctx, wall, target, roll);
      continue;
    }
    ask(ctx, player, FIRE_ROLL_KEY, {
      title: RUNE_FIRE,
      prompt: `The roll for ${target.name} is a ${roll}, and you can change it by 1.`,
      options: [
        { id: '4', label: '2 mortal damage' },
        { id: '3', label: '-3 control score this turn' },
      ],
      min: 1,
      max: 1,
      defaults: ['4'],
      data: { unit: wall.id, target: id },
    });
  }
});

ANSWERS.set(FIRE_ROLL_KEY, (ctx, _player, ids, data) =>
  runeFire(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    ctx.s.units[String(data['target'])]!,
    Number(ids[0]),
  ),
);

// Flamescarred, End of Any Turn: -1 to wound for the target's combat attacks until the end of
// your next turn, so the effect holds the turn after which it ends.
passive(FLAMESCARRED_ID, 'Flamescarred', {
  kind: 'activated',
  effectModifiers: (eff, sit) =>
    sit.mode === 'fight' && sit.attacker.id === eff.targetUnit
      ? [{ stat: 'wound', value: -1, source: 'Flamescarred', appliesToCompanion: true }]
      : [],
});

HOOKS.turnEndChoices.push((ctx, player) => {
  const { scenario, s } = ctx;
  // Your next turn is over: laid in an earlier turn than this one of yours.
  if (s.active === player) {
    s.effects = (s.effects ?? []).filter((e) => e.id !== FLAMESCARRED_ID || e.owner !== player);
  }
  for (const unit of invocations(scenario, s, player, FLAMESCARRED_ID)) {
    const turn = thisTurn(s, player);
    const hurt = [...new Set([...(turn?.shot[unit.id] ?? []), ...(turn?.fought[unit.id] ?? [])])]
      .map((id) => s.units[id]!)
      .filter((u) => u.status === 'battlefield');
    if (hurt.length === 0) continue;
    const max = Math.min(hurt.length, summonerGrudging(scenario, s, unit) ? 2 : 1);
    ask(ctx, player, FLAMESCARRED_KEY, {
      title: 'Flamescarred',
      prompt: `Pick ${max === 2 ? 'up to 2 enemy units' : 'an enemy unit'} that ${unit.name} damaged: -1 to wound rolls for combat attacks until the end of your next turn.`,
      options: unitChoices(hurt),
      min: 0,
      max,
      units: true,
      defaults: hurt.slice(0, max).map((u) => u.id),
      data: { unit: unit.id },
    });
  }
});

ANSWERS.set(FLAMESCARRED_KEY, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  for (const id of ids) lay(ctx, unit, id, FLAMESCARRED_ID, 'Flamescarred', 'battle');
});

passive(MAGMA_BLAST_ID, 'Magma Blast', {
  offenceModifiers: (self, sit, scenario, state) =>
    sit.attacker.id === self.id && sit.mode === 'shoot' && summonerGrudging(scenario, state, self)
      ? [{ stat: 'hit', value: 1, source: 'Magma Blast' }]
      : [],
});
