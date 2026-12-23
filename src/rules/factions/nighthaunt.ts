/**
 * Nighthaunt, from data/factions/nighthaunt.json (tasks NH4 to NH8 in docs/factions/nighthaunt.md):
 * the battle traits, the Nexus of Grief, the battle formations and the enhancements. Readings are
 * I900 onward, in that plan.
 */

import type { Ctx } from '../../engine/ctx.js';
import { resolveAttacks } from '../../engine/combat.js';
import { rollD3, rollD6 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { commandBlocker } from '../../engine/eligibility.js';
import { useCommandOn } from '../../engine/commands.js';
import {
  aliveCount,
  combatTargets,
  enemiesInCombat,
  inCombat,
  opponent,
  profileOf,
  unitsOf,
  unitsWithin,
} from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import type { Weapon, WeaponAbility } from '../../data/profile.js';
import {
  frameOf,
  has,
  hasRage,
  isAlone,
  isCompanion,
  isPriest,
  lay,
  note,
  plusAttacks,
  returnModels,
  spendRage,
} from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import {
  activated,
  ANSWERS,
  ask,
  askUnits,
  AURA,
  auraUnits,
  carriers,
  FIGHT_DONE,
  HOOKS,
  inAura,
  isHurt,
  isNighthaunt,
  isWarscroll,
  isWizard,
  layTurn,
  markUsedThisBattle,
  moveDistance,
  NAGASH_WARSCROLL,
  nexusesOf,
  nighthauntUnits,
  passive,
  pushMove,
  readState,
  standing,
  stateOf,
  translocate,
} from './nighthauntCore.js';
export * from './nighthauntCore.js';

export const withWeaponAbility = (weapon: Weapon, ability: WeaponAbility): Weapon => ({
  ...weapon,
  abilities: [...weapon.abilities, ability],
});

/** A melee weapon that friendly abilities can change. */
export const isOwnMelee = (weapon: Weapon): boolean =>
  weapon.kind === 'melee' && !isCompanion(weapon);

/** Crit (Mortal) in place of the weapon's other Crit abilities. */
export const critMortal = (weapon: Weapon): Weapon => ({
  ...weapon,
  abilities: [
    ...weapon.abilities.filter((a) => a.t !== 'critAutoWound' && a.t !== 'crit2Hits'),
    { t: 'critMortal' },
  ],
});

/** Heal (`amount`) for a damaged unit, else slain models worth up to `amount` come back. */
export function restore(ctx: Ctx, unit: UnitState, amount: number, source: string): void {
  if (unit.damage > 0) {
    healUnit(ctx, unit, amount, source);
    return;
  }
  const n = returnModels(ctx, unit, amount);
  note(ctx, `${source}: ${n} slain model(s) return to ${unit.name}.`);
}

/** The most useful of `units` first: the most points. */
export const byPoints = (scenario: Scenario, units: readonly UnitState[]): UnitState[] =>
  [...units].sort((a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points);

/** Hurt units, those with the most Health to win back first. */
const mostHurt = (scenario: Scenario, units: readonly UnitState[]): UnitState[] => {
  const lost = (u: UnitState): number =>
    u.damage > 0 ? u.damage : (u.models.length - aliveCount(u)) * profileOf(scenario, u).health;
  return units.filter(isHurt).sort((a, b) => lost(b) - lost(a));
};

// ─── Battle traits ────────────────────────────────────────────────────────────────

export const ETHEREAL_ID = 'ca03-ec11-f370-b66d';
export const ETHEREAL_TRANSLOCATION_ID = 'c6d2-2b92-5367-7b43';
export const MOUNTING_DREAD_ID = 'fc5b-13e9-6116-364b';
export const SEPULCHRAL_APPARITIONS_ID = '67e0-33db-1c0a-6797';

/** Rend is a negative modifier to the save roll, so it is ignored too (I903). */
passive(ETHEREAL_ID, 'Ethereal', {
  battleTraitGrants: (unit, scenario) =>
    isNighthaunt(scenario, unit) && !isWarscroll(scenario, unit, NAGASH_WARSCROLL)
      ? { ignoreNegativeSaveModifiers: true }
      : {},
});

activated(
  {
    id: ETHEREAL_TRANSLOCATION_ID,
    name: 'Ethereal Translocation',
    phase: 'movement',
    turn: 'your',
    limit: 'armyTurn',
    users: (sc, s, player) =>
      nighthauntUnits(sc, s, player).filter(
        (u) =>
          !inCombat(sc, s, u) && !commandBlocker(sc, s, player, 'etherealTranslocation', u, false),
      ),
    use: (ctx, unit) => {
      if (useCommandOn(ctx, 'etherealTranslocation', unit)) translocate(ctx, unit);
    },
  },
  { kind: 'command' },
);

standing(MOUNTING_DREAD_ID, 'Mounting Dread', {
  effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
    unit.owner !== eff.owner &&
    enemiesInCombat(scenario, state, unit).some((u) => isNighthaunt(scenario, u))
      ? -state.round
      : 0,
});

// Sepulchral Apparitions: up to 2 more Nexuses of Grief once the armies are deployed (I904).

const APPARITIONS_KEY = 'nhApparitions';
const NEXUS_OBJECTIVE_GAP = 3;
const NEXUS_APART = 12;
const MOST_NEXUSES = 3;

passive(SEPULCHRAL_APPARITIONS_ID, 'Sepulchral Apparitions', { kind: 'activated' });

function askApparitions(ctx: Ctx, player: PlayerId): void {
  if (nexusesOf(ctx.scenario, ctx.s, player).length === 0) return;
  ask(ctx, player, APPARITIONS_KEY, {
    title: 'Sepulchral Apparitions',
    prompt:
      'Set up more Nexuses of Grief? Each goes wholly outside enemy territory, more than 3" from objectives and other terrain features and more than 12" from your other Nexuses.',
    options: [
      { id: '2', label: '2 more' },
      { id: '1', label: '1 more' },
    ],
    min: 0,
    max: 1,
    defaults: ['2'],
  });
}

/**
 * The profile of a new Nexus: a piece of the kit that no other Nexus of the player uses now. The
 * second one has the second piece, and one set up after another was demolished has its piece.
 */
function sparePiece(ctx: Ctx, from: UnitState): string {
  const first = firstNexus(ctx.scenario, ctx.s, from.owner)?.profileId ?? from.profileId;
  const used = allNexusIds(ctx.s, from.owner)
    .map((id) => ctx.s.units[id]!)
    .filter((u) => u.status === 'battlefield' || u.status === 'reserve')
    .map((u) => u.profileId);
  const pieces = [`${first}:piece2`, `${first}:piece3`, first];
  return pieces.find((id) => ctx.scenario.profiles[id] && !used.includes(id)) ?? from.profileId;
}

/** A new Nexus of Grief, in reserve where `from` stands, waiting to be set up. */
function newNexus(ctx: Ctx, from: UnitState, ability: string): UnitState {
  const st = stateOf(ctx.s, from.owner);
  const n = (st.nexuses ?? 1) + 1;
  st.nexuses = n;
  const id = `${from.owner}:nexus${n}`;
  const unit: UnitState = {
    id,
    owner: from.owner,
    profileId: sparePiece(ctx, from),
    name: `${from.name} ${n}`,
    armyIndex: from.armyIndex,
    models: from.models.map((m) => ({ x: m.x, y: m.y, rot: m.rot, alive: true })),
    damage: 0,
    status: 'reserve',
    moved: null,
    charged: false,
    shot: false,
    fought: false,
  };
  ctx.s.units[id] = unit;
  ctx.s.unitOrder.push(id);
  st.settingUp = [...(st.settingUp ?? []), { unit: id, ability }];
  return unit;
}

ANSWERS.set(APPARITIONS_KEY, (ctx, player, ids) => {
  const n = Number(ids[0] ?? 0);
  const from = nexusesOf(ctx.scenario, ctx.s, player)[0];
  if (n === 0 || !from) return;
  markUsedThisBattle(ctx.s, player, SEPULCHRAL_APPARITIONS_ID);
  for (let i = 0; i < n; i++) {
    const nexus = newNexus(ctx, from, SEPULCHRAL_APPARITIONS_ID);
    ctx.s.stack.push({
      t: 'place',
      unit: nexus.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 0,
      relocate: {
        kind: 'terrainSetUp',
        terrainGap: NEXUS_OBJECTIVE_GAP,
        objectiveGap: NEXUS_OBJECTIVE_GAP,
        outsideEnemyTerritory: true,
        apart: { units: allNexusIds(ctx.s, player), range: NEXUS_APART },
      },
    });
  }
});

/** Every Nexus the army has had: the limits skip those not on the battlefield. */
const allNexusIds = (state: GameState, player: PlayerId): string[] => {
  const n = readState(state, player).nexuses ?? 1;
  const first = state.unitOrder.filter((id) => {
    const u = state.units[id]!;
    return u.owner === player && u.name === 'Nexus of Grief';
  });
  return [...first, ...Array.from({ length: n }, (_, i) => `${player}:nexus${i + 1}`)].filter(
    (id) => state.units[id],
  );
};

/** A new Nexus left in reserve once its set-up is over never came. */
function settleNexuses(ctx: Ctx, player: PlayerId): void {
  const { s } = ctx;
  const pending = readState(s, player).settingUp;
  if (!pending) return;
  const waiting = pending.filter((p) => s.stack.some((f) => frameOf(f, p.unit)));
  for (const p of pending) {
    if (waiting.includes(p) || s.units[p.unit]?.status !== 'reserve') continue;
    s.units = Object.fromEntries(Object.entries(s.units).filter(([id]) => id !== p.unit));
    s.unitOrder = s.unitOrder.filter((id) => id !== p.unit);
    if (p.ability === TOME_ID) {
      const me = s.players[player];
      me.usedOncePerBattle = (me.usedOncePerBattle ?? []).filter((k) => k !== `army:${TOME_ID}`);
    }
  }
  const st = stateOf(s, player);
  if (waiting.length > 0) st.settingUp = waiting;
  else delete st.settingUp;
}
HOOKS.afterAction.push(settleNexuses);

/** The Deployment Phase abilities, asked once the armies are set up as round 1 starts. */
export const DEPLOYMENT: ((ctx: Ctx, player: PlayerId) => void)[] = [askApparitions];

HOOKS.startOfRound.push((ctx, player) => {
  if (ctx.s.round !== 1 || readState(ctx.s, player).deployed) return;
  stateOf(ctx.s, player).deployed = true;
  for (const fn of DEPLOYMENT) fn(ctx, player);
});

// ─── Nexus of Grief ───────────────────────────────────────────────────────────────

export const AWFUL_REFASHIONING_ID = '4b77-1a79-0b84-2646';
export const SCREAMS_OF_THE_PENITENT_ID = '391a-f304-cc8f-56b0';
export const HUNGRY_CRYPTS_ID = '53a0-0c1a-5694-33a3';
const REFASHION_KEY = 'nhRefashion';
const REFASHION_TARGETS = 3;
const SCREAMS_RANGE = 3;

activated({
  id: AWFUL_REFASHIONING_ID,
  name: 'Awful Refashioning',
  phase: 'end',
  turn: 'any',
  limit: 'armyTurn',
  // The Nexus with the most hurt units near it is asked about first.
  users: (sc, s, player) =>
    nexusesOf(sc, s, player)
      .map((n) => ({ n, hurt: auraUnits(sc, s, n).filter(isHurt).length }))
      .filter((x) => x.hurt > 0)
      .sort((a, b) => b.hurt - a.hurt)
      .map((x) => x.n),
  prompt:
    'use this Nexus? Up to 3 Nighthaunt units wholly within 12" of it Heal (D3), or have slain models returned if they are not damaged.',
  use: (ctx, nexus) => {
    const units = mostHurt(ctx.scenario, auraUnits(ctx.scenario, ctx.s, nexus));
    askUnits(
      ctx,
      nexus.owner,
      REFASHION_KEY,
      'Awful Refashioning',
      'Pick up to 3 units. A damaged unit heals D3; otherwise slain models worth up to D3 Health return.',
      units,
      { min: 1, max: REFASHION_TARGETS },
    );
  },
});
ANSWERS.set(REFASHION_KEY, (ctx, player, ids) => {
  for (const id of ids) {
    const unit = ctx.s.units[id]!;
    restore(ctx, unit, rollD3(ctx, player, 'Awful Refashioning'), 'Awful Refashioning');
  }
});

passive(SCREAMS_OF_THE_PENITENT_ID, 'Screams of the Penitent', {
  auraGrants: (source, unit, scenario) =>
    unit.owner !== source.owner && unitsWithin(scenario, source, unit, SCREAMS_RANGE)
      ? { cannotUseCommands: true }
      : {},
});

/** Within 3" of a friendly unit, 3" from objectives and enemies, 1" from terrain, 12" apart. */
const cryptLimits = (ctx: Ctx, player: PlayerId): Partial<PlaceNexus> => ({
  minEnemyGap: 3,
  relocate: {
    kind: 'terrainSetUp',
    terrainGap: 1,
    objectiveGap: NEXUS_OBJECTIVE_GAP,
    nearAny: { units: nighthauntUnits(ctx.scenario, ctx.s, player).map((u) => u.id), range: 3 },
    apart: { units: allNexusIds(ctx.s, player), range: NEXUS_APART },
  },
});
type PlaceNexus = Extract<GameState['stack'][number], { t: 'place' }>;

activated({
  id: HUNGRY_CRYPTS_ID,
  name: 'Hungry Crypts',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  users: nexusesOf,
  can: (sc, s, nexus) => nighthauntUnits(sc, s, nexus.owner).length > 0,
  use: (ctx, nexus) =>
    ctx.s.stack.push({
      t: 'place',
      unit: nexus.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      ...cryptLimits(ctx, nexus.owner),
    }),
});

// ─── Battle formations ────────────────────────────────────────────────────────────

export const VANISH_ID = 'cdeb-961b-c43f-5603';
export const NO_ESCAPE_ID = '4d0f-d04f-9fa4-4e8d';
export const LETHAL_RANCOUR_ID = '974a-2312-95e2-bfb2';
export const PETRIFY_ID = 'cd6d-ac39-652b-f9ee';
const RANCOUR_KEY = 'nhRancour';

/** The unit that uses a formation's ability for the army: its first unit on the battlefield. */
const formationUser =
  (id: string) =>
  (sc: Scenario, s: GameState, player: PlayerId): UnitState[] =>
    sc.armies[player].formation.abilities.some((a) => a.id === id)
      ? nighthauntUnits(sc, s, player).slice(0, 1)
      : [];

activated({
  id: VANISH_ID,
  name: 'Vanish and Reappear',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  users: (sc, s, player) =>
    formationUser(VANISH_ID)(sc, s, player).length === 0
      ? []
      : nighthauntUnits(sc, s, player).filter(
          (u) => u.moved === null && !u.setUpThisTurn && inCombat(sc, s, u),
        ),
  use: (ctx, unit) => {
    const roll = abilityRoll(ctx, unit.owner, 'Vanish and Reappear');
    // A MOVE ability: the unit has moved once it is used, whether or not it goes anywhere.
    unit.moved = 'normal';
    pushMove(ctx, unit, moveDistance(ctx, unit) + roll, { dice: [roll], throughCombat: true });
  },
});

activated(
  {
    id: NO_ESCAPE_ID,
    name: 'There Is No Escape',
    phase: 'hero',
    turn: 'any',
    limit: 'armyTurn',
    users: formationUser(NO_ESCAPE_ID),
    can: (_sc, s, unit) =>
      !(s.effects ?? []).some(
        (e) =>
          e.id === NO_ESCAPE_ID &&
          e.owner === unit.owner &&
          s.units[e.targetUnit]?.status === 'battlefield',
      ),
    targets: (sc, s, unit) => byPoints(sc, unitsOf(s, opponent(unit.owner))),
    use: (ctx, unit, target) => {
      lay(ctx, unit, target.id, NO_ESCAPE_ID, 'There Is No Escape', 'battle');
      note(ctx, `There Is No Escape: ${target.name} is condemned for the rest of the battle.`);
    },
  },
  {
    effectModifiers: (eff, sit, scenario) =>
      sit.target.id === eff.targetUnit &&
      sit.attacker.owner === eff.owner &&
      sit.mode === 'fight' &&
      isNighthaunt(scenario, sit.attacker)
        ? [{ stat: 'rend', value: 1, source: 'There Is No Escape' }]
        : [],
  },
);

activated(
  {
    id: LETHAL_RANCOUR_ID,
    name: 'Lethal Rancour',
    phase: 'hero',
    turn: 'enemy',
    limit: 'armyTurn',
    users: formationUser(LETHAL_RANCOUR_ID),
    use: (ctx, unit) => {
      const units = byPoints(ctx.scenario, nighthauntUnits(ctx.scenario, ctx.s, unit.owner));
      askUnits(
        ctx,
        unit.owner,
        RANCOUR_KEY,
        'Lethal Rancour',
        'Pick up to 2 units. Their melee weapons have Anti-charge (+1 Rend) this turn.',
        units,
        { min: 1, max: 2 },
        { unit: unit.id },
      );
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && isOwnMelee(weapon)
        ? withWeaponAbility(weapon, { t: 'anti', keyword: 'CHARGE', rend: 1 })
        : weapon,
  },
);
ANSWERS.set(RANCOUR_KEY, (ctx, _player, ids, data) => {
  const source = ctx.s.units[String(data['unit'])]!;
  for (const id of ids) layTurn(ctx, source, ctx.s.units[id]!, LETHAL_RANCOUR_ID, 'Lethal Rancour');
  note(ctx, `Lethal Rancour: ${ids.map((id) => ctx.s.units[id]!.name).join(', ')}.`);
});

activated(
  {
    id: PETRIFY_ID,
    name: 'Petrify',
    phase: 'hero',
    turn: 'enemy',
    limit: 'armyTurn',
    users: formationUser(PETRIFY_ID),
    targets: (sc, s, unit) =>
      nighthauntUnits(sc, s, unit.owner)
        .filter((u) => has(sc, u, 'HERO'))
        .sort((a, b) => enemiesInCombat(sc, s, b).length - enemiesInCombat(sc, s, a).length),
    use: (ctx, unit, target) => {
      layTurn(ctx, unit, target, PETRIFY_ID, 'Petrify');
      note(ctx, `Petrify: enemy units in combat with ${target.name} cannot retreat this turn.`);
    },
  },
  {
    effectAuraGrants: (eff, unit, scenario, state) => {
      const hero = state.units[eff.targetUnit];
      return unit.owner !== eff.owner &&
        hero?.status === 'battlefield' &&
        enemiesInCombat(scenario, state, hero).some((e) => e.id === unit.id)
        ? { cannotRetreat: true }
        : {};
    },
  },
);

// ─── Heroic traits ────────────────────────────────────────────────────────────────

export const DEATHLY_POSSESSOR_ID = '3803-8726-ccc5-b2a2';
export const RULER_ID = 'f5f1-dc77-3a1c-e173';
export const SHADOWY_AURA_ID = '1145-27b4-48a1-261b';
const VICTIM_KEY = 'nhVictim';
const BLADE_KEY = 'nhPossessedBlade';
const RULER_KEY = 'nhRuler';

/** The other units of `hero`'s army within its combat range: faction terrain is a unit too (I833). */
const victimsOf = (sc: Scenario, s: GameState, hero: UnitState): UnitState[] =>
  unitsOf(s, hero.owner).filter((u) => u.id !== hero.id && unitsWithin(sc, hero, u, 3));

activated({
  id: DEATHLY_POSSESSOR_ID,
  name: 'Deathly Possessor',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  targets: (sc, s, unit) =>
    byPoints(
      sc,
      enemiesInCombat(sc, s, unit).filter(
        (e) => has(sc, e, 'HERO') && victimsOf(sc, s, e).length > 0,
      ),
    ),
  use: (ctx, unit, hero) =>
    askUnits(
      ctx,
      unit.owner,
      VICTIM_KEY,
      'Deathly Possessor',
      `Pick the unit that ${hero.name} attacks on a 3+.`,
      byPoints(ctx.scenario, victimsOf(ctx.scenario, ctx.s, hero)),
      { min: 1, max: 1 },
      { hero: hero.id, unit: unit.id },
    ),
});
ANSWERS.set(VICTIM_KEY, (ctx, player, ids, data) => {
  const hero = ctx.s.units[String(data['hero'])]!;
  if (abilityRoll(ctx, player, 'Deathly Possessor') < 3) return;
  const blades = profileOf(ctx.scenario, hero).weapons.filter((w) => w.kind === 'melee');
  if (blades.length === 0) return;
  const worth = (w: Weapon): number =>
    ((w.attacks.n * (w.attacks.sides + 1)) / 2 + w.attacks.plus) *
    ((w.damage.n * (w.damage.sides + 1)) / 2 + w.damage.plus) *
    (7 - w.hit) *
    (7 - w.wound);
  const best = [...blades].sort((a, b) => worth(b) - worth(a));
  const strike = { hero: hero.id, victim: ids[0]! };
  if (best.length === 1) return possess(ctx, strike.hero, strike.victim, best[0]!.id);
  ask(ctx, player, BLADE_KEY, {
    title: 'Deathly Possessor',
    prompt: `Pick the weapon ${hero.name} attacks with.`,
    options: best.map((w) => ({ id: w.id, label: w.name })),
    min: 1,
    max: 1,
    defaults: [best[0]!.id],
    data: strike,
  });
});
ANSWERS.set(BLADE_KEY, (ctx, _player, ids, data) =>
  possess(ctx, String(data['hero']), String(data['victim']), ids[0]!),
);

/** The enemy Hero's combat attacks with one weapon, against a unit of its own army. */
function possess(ctx: Ctx, hero: string, victim: string, weaponId: string): void {
  note(ctx, `Deathly Possessor: ${ctx.s.units[hero]!.name} turns on ${ctx.s.units[victim]!.name}.`);
  resolveAttacks(ctx, {
    t: 'resolve',
    unit: hero,
    mode: 'fight',
    allocations: [{ weaponId, target: victim }],
    allOutAttack: false,
    defended: [],
  });
}

activated({
  id: RULER_ID,
  name: 'Ruler of the Spectral Hosts',
  phase: 'hero',
  turn: 'your',
  limit: 'armyTurn',
  can: (sc, s, unit) =>
    auraUnits(sc, s, unit).some((u) => u.id !== unit.id && !has(sc, u, 'HERO') && isHurt(u)),
  use: (ctx, unit) =>
    askUnits(
      ctx,
      unit.owner,
      RULER_KEY,
      'Ruler of the Spectral Hosts',
      'Pick up to 3 units. On a D3 roll of 2+, a damaged unit heals that much; otherwise slain models worth up to that much Health return.',
      mostHurt(
        ctx.scenario,
        auraUnits(ctx.scenario, ctx.s, unit).filter((u) => !has(ctx.scenario, u, 'HERO')),
      ),
      { min: 1, max: 3 },
    ),
});
ANSWERS.set(RULER_KEY, (ctx, player, ids) => {
  for (const id of ids) {
    const x = rollD3(ctx, player, 'Ruler of the Spectral Hosts');
    if (x >= 2) restore(ctx, ctx.s.units[id]!, x, 'Ruler of the Spectral Hosts');
  }
});

standing(SHADOWY_AURA_ID, 'Shadowy Aura', {
  effectAuraHidesUnit: (eff, attacker, target, scenario, state) =>
    attacker.owner !== eff.owner &&
    target.owner === eff.owner &&
    isNighthaunt(scenario, target) &&
    (has(scenario, target, 'INFANTRY') || has(scenario, target, 'CAVALRY')) &&
    !unitsWithin(scenario, attacker, target, 9) &&
    carriers(scenario, state, eff.owner, SHADOWY_AURA_ID).some((h) =>
      inAura(scenario, h, target, 6),
    ),
});

// ─── Artefacts of power ───────────────────────────────────────────────────────────

export const TOME_ID = 'e16d-c57a-5652-128d';
export const FETTERS_ID = 'a1bc-5368-5f2d-b25f';
export const URN_ID = '04f0-d275-ecd9-b826';
export const LIGHTSHARD_ID = '186d-860-b630-de91';
export const MIRROR_ID = '2522-ecf2-4b2c-8fce';
export const BRAZIER_ID = '33ec-3999-fe8b-9dce';
const URN_KEY = 'nhUrn';

activated({
  id: TOME_ID,
  name: 'Tome of the Restless Crypts',
  phase: 'movement',
  turn: 'your',
  limit: 'armyBattle',
  can: (sc, s, unit) => {
    const standingNow = nexusesOf(sc, s, unit.owner).length;
    return standingNow < MOST_NEXUSES && firstNexus(sc, s, unit.owner) !== undefined;
  },
  use: (ctx, unit) => {
    const nexus = newNexus(ctx, firstNexus(ctx.scenario, ctx.s, unit.owner)!, TOME_ID);
    ctx.s.stack.push({
      t: 'place',
      unit: nexus.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      ...cryptLimits(ctx, unit.owner),
    });
  },
});

/** The army's own Nexus of Grief, standing or demolished: the pattern for a new one. */
const firstNexus = (sc: Scenario, s: GameState, player: PlayerId): UnitState | undefined =>
  s.unitOrder
    .map((id) => s.units[id]!)
    .find((u) => u.owner === player && nexusProfile(sc, u) && !u.id.includes('nexus'));
const nexusProfile = (sc: Scenario, u: UnitState): boolean =>
  profileOf(sc, u).name === 'Nexus of Grief';

activated(
  {
    id: FETTERS_ID,
    name: 'Ethereal Fetters',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    targets: (sc, s, unit) => byPoints(sc, combatTargets(sc, s, unit)),
    use: (ctx, unit, target) => {
      layTurn(ctx, unit, target, FETTERS_ID, 'Ethereal Fetters');
      note(ctx, `Ethereal Fetters: ${target.name} must pile in toward ${unit.name} this turn.`);
    },
  },
  {
    effectPileInTarget: (eff, unit, _scenario, state) =>
      unit.id === eff.targetUnit && state.units[eff.sourceUnit]?.status === 'battlefield'
        ? eff.sourceUnit
        : undefined,
  },
);

/** Enemy units that are damaged or below their starting size. */
const wounded = (s: GameState, player: PlayerId): UnitState[] =>
  unitsOf(s, opponent(player)).filter(isHurt);

activated({
  id: URN_ID,
  name: 'Urn of Despondency',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  can: (sc, s, unit) =>
    hasRage(s, unit.owner) &&
    wounded(s, unit.owner).some(
      (e) => !has(sc, e, 'FACTION TERRAIN') && unitsWithin(sc, unit, e, 21),
    ),
  use: (ctx, unit) => {
    const most = Math.min(3, ctx.s.players[unit.owner].rageDice ?? 0);
    ask(ctx, unit.owner, URN_KEY, {
      title: 'Urn of Despondency',
      prompt:
        'How many rage dice do you spend? The unit moves up to that many D6 into combat with a hurt enemy unit.',
      options: Array.from({ length: most }, (_, i) => ({
        id: String(i + 1),
        label: String(i + 1),
      })),
      min: 1,
      max: 1,
      defaults: ['1'],
      data: { unit: unit.id },
    });
  },
});
ANSWERS.set(URN_KEY, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const x = Number(ids[0]);
  const me = ctx.s.players[player];
  // The first of them raises the opponent's fury level, if it is lower.
  me.rageDice = (me.rageDice ?? 0) - (x - 1);
  spendRage(ctx, player, 'Urn of Despondency');
  const dice = Array.from({ length: x }, () => rollD6(ctx));
  ctx.events.push({ t: 'roll', player, label: 'Urn of Despondency', dice });
  pushMove(
    ctx,
    unit,
    dice.reduce((a, b) => a + b, 0),
    { dice, throughCombat: true, endInCombatWith: wounded(ctx.s, player).map((u) => u.id) },
  );
});

activated(
  {
    id: LIGHTSHARD_ID,
    name: 'Lightshard of the Harvest Moon',
    phase: 'combat',
    turn: 'any',
    limit: 'armyBattle',
    can: inCombat,
    use: (ctx, unit) => {
      layTurn(ctx, unit, unit, LIGHTSHARD_ID, 'Lightshard of the Harvest Moon');
      note(
        ctx,
        `Lightshard of the Harvest Moon: +1 Attacks for Nighthaunt units wholly within 12" of ${unit.name} this turn.`,
      );
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon, scenario, state) =>
      isOwnMelee(weapon) &&
      unit.owner === eff.owner &&
      inAura(scenario, state.units[eff.sourceUnit]!, unit)
        ? plusAttacks(weapon, 1)
        : weapon,
  },
);

// Mirror of Echoing Failures: used on the first enemy Spell or Prayer of the phase (I905).
const MIRRORED = part(MIRROR_ID, 'echo', 'Mirror of Echoing Failures', {
  effectGrants: (eff, unit) => (unit.id === eff.targetUnit ? { castingBonus: -1 } : {}),
});
passive(MIRROR_ID, 'Mirror of Echoing Failures', {
  kind: 'activated',
  onEnemyMagicDeclared: (ctx, holder, caster) => {
    const { scenario, s } = ctx;
    const key = `${MIRROR_ID}:${s.phase}`;
    if ((holder.abilitiesUsed ?? []).includes(key)) return;
    if (!unitsWithin(scenario, holder, caster, AURA)) return;
    holder.abilitiesUsed = [...(holder.abilitiesUsed ?? []), key];
    if (rollD3(ctx, holder.owner, 'Mirror of Echoing Failures') < 2) return;
    for (const e of unitsOf(s, caster.owner)) {
      if (!isWizard(scenario, e) && !isPriest(scenario, e)) continue;
      if (unitsWithin(scenario, holder, e, AURA))
        lay(ctx, holder, e.id, MIRRORED, 'Mirror of Echoing Failures', 'phase');
    }
  },
});
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  for (const ev of [...ctx.events]) {
    // A prayer that is not answered has not been chanted, points kept or not (I905).
    if (ev.t !== 'cast' && ev.t !== 'chant') continue;
    if (ev.t === 'cast' ? ev.success : ev.answered) continue;
    const mirrored = (s.effects ?? []).some(
      (e) => e.id === MIRRORED && e.owner === player && e.targetUnit === ev.unit,
    );
    const unit = s.units[ev.unit];
    if (mirrored && unit?.status === 'battlefield')
      inflictMortalDamage(ctx, unit, 1, 'Mirror of Echoing Failures');
  }
});

passive(BRAZIER_ID, 'Brazier of Nagashizzar', {
  kind: 'activated',
  auraGrants: (source, unit, scenario) =>
    has(scenario, unit, 'INFANTRY') && inAura(scenario, source, unit) ? { redeployMinimum: 4 } : {},
});

// ─── Crimes of the Condemned ──────────────────────────────────────────────────────

export const DEFAMERS_ID = 'bff3-8aa6-bc06-97b8';
export const BETRAYERS_ID = '2ec6-e947-a62c-2440';
export const COWARDS_ID = 'eb55-58eb-4178-023f';
const COWARDS_KEY = 'nhCowards';

passive(DEFAMERS_ID, 'Vociferous Defamers', {
  auraGrants: (source, unit, scenario, state) => {
    if (!isWizard(scenario, unit) || !inAura(scenario, source, unit)) return {};
    const jeering = enemiesInCombat(scenario, state, source).some(
      (e) => isWizard(scenario, e) || isPriest(scenario, e),
    );
    return { castingRollBonus: jeering ? 2 : 1 };
  },
});

standing(BETRAYERS_ID, 'Backstabbing Betrayers', {
  effectWeaponFor: (eff, unit, weapon, scenario, state) =>
    unit.owner === eff.owner &&
    isOwnMelee(weapon) &&
    carriers(scenario, state, eff.owner, BETRAYERS_ID).some((u) => u.id === unit.id) &&
    isAlone(scenario, state, unit, AURA)
      ? plusAttacks(weapon, 1)
      : weapon,
});

passive(COWARDS_ID, 'Cowards and Deserters', { kind: 'activated' });
FIGHT_DONE.push((ctx, player, unit) => {
  if (unit.status !== 'battlefield') return;
  if (!carriers(ctx.scenario, ctx.s, player, COWARDS_ID).some((u) => u.id === unit.id)) return;
  ask(ctx, player, COWARDS_KEY, {
    title: 'Cowards and Deserters',
    prompt: `${unit.name} has fought. On a 3+ it can move up to its Move, but not end in combat.`,
    options: [
      { id: 'roll', label: 'Roll' },
      ...(hasRage(ctx.s, player) ? [{ id: 'rage', label: 'Spend 1 rage dice: +1' }] : []),
    ],
    min: 0,
    max: 1,
    defaults: ['roll'],
    data: { unit: unit.id },
  });
});
ANSWERS.set(COWARDS_KEY, (ctx, player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  if (!ids[0]) return;
  if (ids[0] === 'rage') spendRage(ctx, player, 'Cowards and Deserters');
  const roll = abilityRoll(ctx, player, 'Cowards and Deserters') + (ids[0] === 'rage' ? 1 : 0);
  if (roll < 3 || unit.status !== 'battlefield') return;
  pushMove(ctx, unit, moveDistance(ctx, unit), { leaveCombat: true });
});
