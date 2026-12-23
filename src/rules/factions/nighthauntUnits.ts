/** Nighthaunt units that are not Heroes (task NH6). Readings are in docs/factions/nighthaunt.md. */
import type { Ctx } from '../../engine/ctx.js';
import { rollD3 } from '../../engine/ctx.js';
import { d6s } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import {
  aliveCount,
  aliveIndices,
  combatTargets,
  COMBAT_RANGE,
  enemiesInCombat,
  enemiesOrTerrainWithin,
  enemiesWithin,
  footprintsWithin,
  inCombat,
  modelFootprint,
  profileOf,
  unitFootprints,
  unitsWithin,
} from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { activeObjectives } from '../core/objectives.js';
import { unitContestsObjective } from '../core/tactics/shared.js';
import { has, hasRage, lay, note, plusDamage, spendRage } from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import { byPoints, critMortal, DEPLOYMENT, isOwnMelee } from './nighthaunt.js';
import {
  activated,
  ANSWERS,
  ask,
  askUnits,
  AURA,
  carriers,
  damagedBy,
  HOOKS,
  inAura,
  isNighthaunt,
  isWarscroll,
  isWizard,
  layTurn,
  moveDistance,
  nighthauntUnits,
  NIGHTHAUNT_PACK_ID,
  passive,
  pushMove,
  standing,
  translocate,
} from './nighthauntCore.js';
import { fallen, replaceUnit } from './nighthauntHeroes.js';

/** "Roll a D3. On a 2+, inflict that much mortal damage on the target." */
export function d3Strike(ctx: Ctx, player: PlayerId, target: UnitState, name: string): number {
  const roll = rollD3(ctx, player, name);
  if (roll < 2) return 0;
  inflictMortalDamage(ctx, target, roll, name);
  return roll;
}

// ─── Dreadscythe Harridans and Grimghast Reapers ──────────────────────────────────

export const HARROWING_SHRIEKS_ID = '95cd-58f8-7af3-bfb1';
export const REAPED_LIKE_CORN_ID = '3925-6ca6-264e-4f4c';
const REAPING_MODELS = 5;
const REAPED_CROWD = 20;

passive(HARROWING_SHRIEKS_ID, 'Harrowing Shrieks', {
  auraGrants: (source, unit, scenario) =>
    unit.owner !== source.owner && unitsWithin(scenario, source, unit, COMBAT_RANGE)
      ? { cannotBeHealed: true }
      : {},
});

/** How many of `unit`'s models have `target` within their combat ranges. */
const modelsReaching = (sc: Scenario, unit: UnitState, target: UnitState): number => {
  const them = unitFootprints(sc, target);
  return aliveIndices(unit).filter((i) =>
    footprintsWithin([modelFootprint(sc, unit, i)], them, COMBAT_RANGE),
  ).length;
};

activated({
  id: REAPED_LIKE_CORN_ID,
  name: 'Reaped Like Corn',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  targets: (sc, s, unit) =>
    combatTargets(sc, s, unit)
      .filter((e) => modelsReaching(sc, unit, e) >= REAPING_MODELS)
      .sort((a, b) => aliveCount(b) - aliveCount(a)),
  use: (ctx, unit, target) => {
    const n = aliveCount(target);
    const dice = d6s(ctx, n);
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Reaped Like Corn', dice });
    const hits = dice.filter((d) => d >= (n >= REAPED_CROWD ? 5 : 6)).length;
    if (hits > 0) inflictMortalDamage(ctx, target, hits, 'Reaped Like Corn');
  },
});

// ─── The Black Coaches ────────────────────────────────────────────────────────────

export const RUNAWAY_COACH_ID = '8e30-3a62-8d8d-689e';
export const NIMBUS_ID = 'bcd8-1993-c889-100b';
export const EVOCATION_ID = '2e01-d5f2-5c3b-ff14';
export const SPECTRAL_ATTENDANTS_ID = 'a8c9-bdea-e8c8-1ab6';
export const ONE_STOP_ID = '9537-43c5-c74f-049c';
export const SPECTRAL_CARRIAGE_ID = '0f48-4421-1fee-2287';
export const SPECTRAL_HUNTERS_ID = '614a-65a5-911d-56f4';
const ATTENDANTS_KEY = 'nhAttendants';
const ONE_STOP_KEY = 'nhOneStop';

/** Runaway Coach and Spectral Hunters: once this unit has charged, an enemy within 1". */
for (const [id, name] of [
  [RUNAWAY_COACH_ID, 'Runaway Coach'],
  [SPECTRAL_HUNTERS_ID, 'Spectral Hunters'],
] as const) {
  activated({
    id,
    name,
    phase: 'charge',
    turn: 'any',
    limit: 'unitTurn',
    can: (_sc, _s, unit) => unit.charged,
    targets: (sc, s, unit) => byPoints(sc, enemiesWithin(sc, s, unit, 1)),
    use: (ctx, unit, target) => void d3Strike(ctx, unit.owner, target, name),
  });
}

activated({
  id: NIMBUS_ID,
  name: 'Nimbus of Power',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  can: (sc, s, unit) => !inCombat(sc, s, unit) && unit.moved === null,
  use: (ctx, unit) => translocate(ctx, unit),
});

activated({
  id: EVOCATION_ID,
  name: 'Evocation of Death',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'pick a destroyed Hero to come back wholly within 12" of it.',
  can: (_sc, s, unit) => damagedBy(s, unit, 'fought').some((e) => e.status === 'destroyed'),
  targets: (sc, s, unit) =>
    fallen(sc, s, unit.owner, (u) => isNighthaunt(sc, u) && has(sc, u, 'HERO')),
  use: (ctx, unit, target) =>
    replaceUnit(ctx, target, unit, {
      gap: 0,
      combatOnlyWith: enemiesInCombat(ctx.scenario, ctx.s, unit).map((e) => e.id),
    }),
});

// Black Coach (Scourge of Aqshy).

activated(
  {
    id: SPECTRAL_ATTENDANTS_ID,
    name: 'Spectral Attendants',
    phase: 'hero',
    turn: 'any',
    limit: 'armyTurn',
    use: (ctx, unit) =>
      ask(ctx, unit.owner, ATTENDANTS_KEY, {
        title: 'Spectral Attendants',
        prompt: 'Pick what the attendants carry this turn.',
        options: [
          { id: 'blade', label: 'Noble Blade: Crit (Mortal) for its melee weapons' },
          { id: 'grail', label: 'Unholy Grail: 3 more rally points for units within 12"' },
          ...(isWizard(ctx.scenario, unit)
            ? []
            : [{ id: 'tome', label: 'Tome of Undead Lore: Wizard (1)' }]),
        ],
        min: 1,
        max: 1,
        defaults: ['blade'],
        data: { unit: unit.id },
      }),
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && eff.data?.['item'] === 'blade' && weapon.kind === 'melee'
        ? critMortal(weapon)
        : weapon,
    effectAuraGrants: (eff, unit, scenario, state) =>
      eff.data?.['item'] === 'grail' && inAura(scenario, state.units[eff.targetUnit]!, unit)
        ? { extraRallyPoints: 3 }
        : {},
    wizardLevel: (unit) => (coachExt(unit)?.['tome'] ? 1 : 0),
  },
);
const coachExt = (unit: UnitState) => unit.ext?.[NIGHTHAUNT_PACK_ID];
ANSWERS.set(ATTENDANTS_KEY, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const item = ids[0]!;
  const effect = [unit, unit.id, SPECTRAL_ATTENDANTS_ID, 'Spectral Attendants', 'turn'] as const;
  lay(ctx, ...effect, { item });
  if (item === 'tome') {
    unit.ext = { ...unit.ext, [NIGHTHAUNT_PACK_ID]: { ...coachExt(unit), tome: true } };
  }
});
HOOKS.endOfTurn.push((ctx, player) => {
  for (const unit of carriers(ctx.scenario, ctx.s, player, SPECTRAL_ATTENDANTS_ID)) {
    const ext = coachExt(unit);
    if (ext) delete ext['tome'];
  }
});

activated(
  {
    id: ONE_STOP_ID,
    name: 'One Stop, No Return',
    phase: 'hero',
    turn: 'any',
    limit: 'armyTurn',
    can: (sc, s, unit) => openObjectives(sc, s, unit.owner).length > 0,
    use: (ctx, unit) => {
      const ids = openObjectives(ctx.scenario, ctx.s, unit.owner);
      ask(ctx, unit.owner, ONE_STOP_KEY, {
        title: 'One Stop, No Return',
        prompt:
          'Pick an objective you do not control. Enemy units contesting it score no critical hits while the Coach contests it too.',
        options: ids.map((id, i) => ({ id, label: `Objective ${i + 1}` })),
        min: 1,
        max: 1,
        defaults: [nearestObjective(ctx, unit, ids)],
        data: { unit: unit.id },
      });
    },
  },
  {
    effectNoCrits: (eff, sit, scenario, state) => {
      const coach = state.units[eff.targetUnit];
      const objective = activeObjectives(scenario, state).find(
        (o) => o.id === eff.data?.['objective'],
      );
      return (
        !!coach &&
        !!objective &&
        sit.attacker.owner !== eff.owner &&
        unitContestsObjective(scenario, coach, objective) &&
        unitContestsObjective(scenario, sit.attacker, objective)
      );
    },
  },
);
const openObjectives = (sc: Scenario, s: GameState, player: PlayerId): string[] =>
  activeObjectives(sc, s)
    .filter((o) => s.objectives.find((x) => x.id === o.id)?.controller !== player)
    .map((o) => o.id);
function nearestObjective(ctx: Ctx, unit: UnitState, ids: string[]): string {
  const at = unit.models[0]!;
  const gap = (id: string): number => {
    const o = activeObjectives(ctx.scenario, ctx.s).find((x) => x.id === id)!;
    return Math.hypot(o.x - at.x, o.y - at.y);
  };
  return [...ids].sort((a, b) => gap(a) - gap(b))[0]!;
}
ANSWERS.set(ONE_STOP_KEY, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  lay(ctx, unit, unit.id, ONE_STOP_ID, 'One Stop, No Return', 'turn', { objective: ids[0]! });
});

activated(
  {
    id: SPECTRAL_CARRIAGE_ID,
    name: 'Spectral Carriage',
    phase: 'charge',
    turn: 'your',
    limit: 'unitTurn',
    can: (_sc, _s, unit) => !unit.charged && !unit.chargeDeclared,
    use: (ctx, unit) => lay(ctx, unit, unit.id, SPECTRAL_CARRIAGE_ID, 'Spectral Carriage', 'phase'),
  },
  {
    effectGrants: (eff, u) =>
      u.id === eff.targetUnit ? { chargeExtraDie: 'Spectral Carriage' } : {},
  },
);

// ─── Thorns of the Briar Queen, Glaivewraith Stalkers, Chainghasts ────────────────

export const THORNS_HOWL_ID = '78b3-2e70-8703-9144';
export const BRIAR_QUEEN_ID = '5bcd-6381-e3d7-6c27';
export const UNERRING_HUNTERS_ID = '5def-dc87-cebd-f8bb';
export const LINK_IN_THE_CHAIN_ID = 'ab3a-556-1d70-684';
const BRIAR_QUEEN_MODEL = 1;
const SPIRIT_TORMENT = 'da26-4319-1b6a-9f32';

activated(
  {
    id: THORNS_HOWL_ID,
    name: 'Ghostly Howl',
    phase: 'shooting',
    turn: 'any',
    limit: 'armyTurn',
    targets: (sc, s, unit) =>
      byPoints(
        sc,
        damagedBy(s, unit, 'shot').filter((e) => e.status === 'battlefield'),
      ),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Ghostly Howl') < 2) return;
      lay(ctx, unit, target.id, THORNS_HOWL_ID, 'Ghostly Howl', 'startOfNextTurn');
      note(ctx, `Ghostly Howl: ${target.name} cannot use commands until your next turn.`);
    },
  },
  { effectGrants: (eff, u) => (u.id === eff.targetUnit ? { cannotUseCommands: true } : {}) },
);

passive(BRIAR_QUEEN_ID, 'The Briar Queen', {
  keepsModel: BRIAR_QUEEN_MODEL,
  wizardLevel: (unit) =>
    unit.status === 'battlefield' && unit.models[BRIAR_QUEEN_MODEL]?.alive ? 1 : 0,
});

activated(
  {
    id: UNERRING_HUNTERS_ID,
    name: 'Unerring Hunters',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    use: (ctx, unit) => {
      layTurn(ctx, unit, unit, UNERRING_HUNTERS_ID, 'Unerring Hunters');
      note(ctx, `Unerring Hunters: ${unit.name} piles in 3" further this turn.`);
    },
  },
  { effectGrants: (eff, u) => (u.id === eff.targetUnit ? { pileInBonus: 3 } : {}) },
);

activated(
  {
    id: LINK_IN_THE_CHAIN_ID,
    name: 'Another Link in the Chain',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    use: (ctx, unit) => {
      const torment = nighthauntUnits(ctx.scenario, ctx.s, unit.owner).some(
        (t) => isWarscroll(ctx.scenario, t, SPIRIT_TORMENT) && inAura(ctx.scenario, t, unit),
      );
      const roll = abilityRoll(ctx, unit.owner, 'Another Link in the Chain') + (torment ? 1 : 0);
      if (roll < 3) return;
      layTurn(ctx, unit, unit, LINK_IN_THE_CHAIN_ID, 'Another Link in the Chain');
      note(ctx, `Another Link in the Chain: +1 to hit rolls in combat within 12" of ${unit.name}.`);
    },
  },
  {
    effectModifiers: (eff, sit, scenario, state) =>
      sit.mode === 'fight' && inAura(scenario, state.units[eff.targetUnit]!, sit.attacker)
        ? [{ stat: 'hit', value: 1, source: 'Another Link in the Chain' }]
        : [],
  },
);

// ─── Bladegheist Revenants, Chainrasps and Pyregheists ────────────────────────────

export const THRASHING_ID = 'e484-2485-5950-b4ba';
export const CHILLING_HORDE_ID = '6179-3fc4-8e4-7fcd';
export const LIGHT_A_PYRE_ID = '7d8b-56c2-1f81-1c04';
const HORDE_KEY = 'nhChillingHorde';
const HORDE_MOVE = 6;
const THRASHING_ROLL = 7;

passive(THRASHING_ID, 'Thrashing Desperation', {
  chargeEndExclusion: (source, charger, scenario, state) => {
    const frame = state.stack.findLast(
      (f) => f.t === 'place' && f.reason === 'charge' && f.unit === charger.id,
    );
    if (frame?.t !== 'place' || frame.dice.reduce((a, b) => a + b, 0) >= THRASHING_ROLL) return [];
    return activeObjectives(scenario, state).some(
      (o) =>
        state.objectives.find((x) => x.id === o.id)?.controller === source.owner &&
        unitContestsObjective(scenario, source, o),
    )
      ? [source]
      : [];
  },
});

passive(CHILLING_HORDE_ID, 'Chilling Horde', { kind: 'activated' });
DEPLOYMENT.push((ctx, player) => {
  const units = carriers(ctx.scenario, ctx.s, player, CHILLING_HORDE_ID);
  if (units.length === 0) return;
  askUnits(
    ctx,
    player,
    HORDE_KEY,
    'Chilling Horde',
    'Pick up to 3 Chainrasps units. Each can move 6" before the first turn, but not into combat.',
    units,
    { min: 0, max: 3 },
  );
});
ANSWERS.set(HORDE_KEY, (ctx, _player, ids) => {
  for (const id of [...ids].reverse())
    pushMove(ctx, ctx.s.units[id]!, HORDE_MOVE, { neverInCombat: true });
});

/** Its data gives no phase: used in any combat phase (I909). */
activated(
  {
    id: LIGHT_A_PYRE_ID,
    name: 'Light a Pyre',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    can: (sc, s, unit) => activeObjectives(sc, s).some((o) => unitContestsObjective(sc, unit, o)),
    targets: (sc, s, unit) =>
      byPoints(
        sc,
        enemiesOrTerrainWithin(sc, s, unit, 6).filter((e) => isUnitVisible(sc, s, unit, e)),
      ),
    use: (ctx, unit, target) => {
      const roll = d3Strike(ctx, unit.owner, target, 'Light a Pyre');
      if (roll === 0) return;
      lay(ctx, unit, unit.id, LIGHT_A_PYRE_ID, 'Light a Pyre', 'turn', { roll });
      note(ctx, `Light a Pyre: +${roll} to ${unit.name}'s control score this turn.`);
    },
  },
  { effectControlScoreBonus: (eff) => Number(eff.data?.['roll'] ?? 0) },
);

// ─── Dreadblade Harrows and Craventhrone Guard ────────────────────────────────────

export const CURSE_OF_LOYALTY_ID = '3dff-20f4-7cb0-218e';
export const DISCORPORATION_ID = 'f784-69a6-d7fa-a95d';
export const LACKEYS_ID = '853d-cca-6173-554a';

standing(CURSE_OF_LOYALTY_ID, 'Curse of Loyalty', {
  effectAuraControlScoreBonus: (eff, unit, scenario, state) =>
    unit.owner === eff.owner &&
    carriers(scenario, state, eff.owner, CURSE_OF_LOYALTY_ID).some(
      (h) => h.charged && inAura(scenario, h, unit),
    )
      ? 3
      : 0,
});

activated({
  id: DISCORPORATION_ID,
  name: 'Phantasmal Discorporation',
  phase: 'movement',
  turn: 'your',
  limit: 'armyTurn',
  can: (_sc, _s, unit) => unit.moved === null,
  use: (ctx, unit) => translocate(ctx, unit),
});

activated(
  {
    id: LACKEYS_ID,
    name: 'Black-hearted Lackeys',
    phase: 'movement',
    turn: 'your',
    limit: 'armyTurn',
    can: (_sc, _s, unit) => unit.moved === null && !unit.setUpThisTurn,
    targets: (sc, s, unit) => byPoints(sc, enemiesInCombat(sc, s, unit)),
    use: (ctx, unit, target) => {
      const roll = rollD3(ctx, unit.owner, 'Black-hearted Lackeys');
      if (roll < 2) return;
      lay(ctx, unit, unit.id, LACKEYS_ID, 'Black-hearted Lackeys', 'phase');
      pushMove(ctx, unit, moveDistance(ctx, unit), { reason: 'retreat' });
      // A true Retreat ability: the unit counts as having retreated.
      const frame = ctx.s.stack[ctx.s.stack.length - 1];
      if (frame?.t === 'place') delete frame.extraMove;
      inflictMortalDamage(ctx, target, roll, 'Black-hearted Lackeys');
    },
  },
  { effectGrants: (eff, u) => (u.id === eff.targetUnit ? { noRetreatDamage: true } : {}) },
);

// ─── The Headsmen's Curse and Myrmourn Banshees ───────────────────────────────────

export const FURIOUS_INDICTMENT_ID = 'b0e9-1970-20bf-402f';
export const SPELL_EATERS_ID = '76fb-c07-6db8-e350';

activated(
  {
    id: FURIOUS_INDICTMENT_ID,
    name: 'Furious Indictment',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    targets: (sc, s, unit) => byPoints(sc, enemiesWithin(sc, s, unit, AURA)),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Furious Indictment') < 3) return;
      const name = 'Furious Indictment';
      lay(ctx, unit, target.id, FURIOUS_INDICTMENT_ID, name, 'startOfNextTurn');
      note(ctx, `Furious Indictment: ${target.name} is condemned until your next turn.`);
    },
  },
  {
    // The printed Move is halved, as for Leaden Limbs (I552).
    effectGrants: (eff, u, scenario) =>
      u.id === eff.targetUnit
        ? { moveBonus: -profileOf(scenario, u).move / 2, cannotRetreat: true, chargeDiceFewer: 1 }
        : {},
  },
);

passive(SPELL_EATERS_ID, 'Spell-eaters', {
  kind: 'activated',
  unbindsSpellAt: {
    can: (scenario, _state, unit, targets) =>
      targets.some((t) => t.owner === unit.owner && inAura(scenario, unit, t)),
    bonus: 1,
    after: (ctx, unit, caster) =>
      void inflictMortalDamage(
        ctx,
        caster,
        rollD3(ctx, unit.owner, 'Spell-eaters'),
        'Spell-eaters',
      ),
  },
});

// ─── Spirit Hosts ─────────────────────────────────────────────────────────────────

export const TERRIFYING_SPECTRES_ID = '5b2b-6faa-8a05-a336';
export const DRAWN_TO_WAR_ID = '9d67-fe07-c2b1-60ec';
const SPECTRES_HERO_KEY = 'nhSpectresHero';
const SPECTRES_RAGE_KEY = 'nhSpectresRage';
const EMBOLDENED = part(TERRIFYING_SPECTRES_ID, 'hero', 'Terrifying Spectres', {
  effectWeaponAgainst: (eff, sit) =>
    sit.attacker.id === eff.targetUnit &&
    sit.target.id === eff.data?.['enemy'] &&
    isOwnMelee(sit.weapon)
      ? plusDamage(sit.weapon, 1)
      : undefined,
});

activated(
  {
    id: TERRIFYING_SPECTRES_ID,
    name: 'Terrifying Spectres',
    phase: 'combat',
    turn: 'any',
    limit: 'armyTurn',
    targets: (sc, s, unit) => byPoints(sc, combatTargets(sc, s, unit)),
    use: (ctx, unit, enemy) => {
      const heroes = nighthauntUnits(ctx.scenario, ctx.s, unit.owner).filter(
        (h) => has(ctx.scenario, h, 'HERO') && unitsWithin(ctx.scenario, h, enemy, COMBAT_RANGE),
      );
      if (heroes.length === 0) return askSpectresRage(ctx, unit, enemy, '');
      askUnits(
        ctx,
        unit.owner,
        SPECTRES_HERO_KEY,
        'Terrifying Spectres',
        `Pick a Hero in combat with ${enemy.name} to have +1 Damage against it, or none.`,
        byPoints(ctx.scenario, heroes),
        { min: 0, max: 1 },
        { unit: unit.id, enemy: enemy.id },
      );
    },
  },
  {
    effectModifiers: (eff, sit) =>
      sit.attacker.id === eff.targetUnit && sit.target.id !== eff.sourceUnit
        ? [{ stat: 'hit', value: -1, source: 'Terrifying Spectres' }]
        : [],
    effectGrants: (eff, u) => (u.id === eff.targetUnit ? { ignorePositiveHit: true } : {}),
  },
);
ANSWERS.set(SPECTRES_HERO_KEY, (ctx, _player, ids, data) =>
  askSpectresRage(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    ctx.s.units[String(data['enemy'])]!,
    ids[0] ?? '',
  ),
);
function askSpectresRage(ctx: Ctx, unit: UnitState, enemy: UnitState, hero: string): void {
  if (!hasRage(ctx.s, unit.owner)) return terrify(ctx, unit, enemy, hero, false);
  ask(ctx, unit.owner, SPECTRES_RAGE_KEY, {
    title: 'Terrifying Spectres',
    prompt: 'Spend 1 rage dice for the effect, or roll for it (3+)?',
    options: [
      { id: 'roll', label: 'Roll' },
      { id: 'rage', label: 'Spend 1 rage dice' },
    ],
    min: 1,
    max: 1,
    defaults: ['roll'],
    data: { unit: unit.id, enemy: enemy.id, hero },
  });
}
ANSWERS.set(SPECTRES_RAGE_KEY, (ctx, _player, ids, data) =>
  terrify(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    ctx.s.units[String(data['enemy'])]!,
    String(data['hero'] ?? ''),
    ids[0] === 'rage',
  ),
);
function terrify(ctx: Ctx, unit: UnitState, enemy: UnitState, hero: string, rage: boolean): void {
  if (rage) spendRage(ctx, unit.owner, 'Terrifying Spectres');
  else if (abilityRoll(ctx, unit.owner, 'Terrifying Spectres') < 3) return;
  layTurn(ctx, unit, enemy, TERRIFYING_SPECTRES_ID, 'Terrifying Spectres');
  if (hero) lay(ctx, unit, hero, EMBOLDENED, 'Terrifying Spectres', 'turn', { enemy: enemy.id });
  note(ctx, `Terrifying Spectres: ${enemy.name} is terrified this turn.`);
}

passive(DRAWN_TO_WAR_ID, 'Drawn to War', {
  auraGrants: (source, unit, scenario) =>
    has(scenario, unit, 'INFANTRY', 'HERO') && inAura(scenario, source, unit, COMBAT_RANGE)
      ? { ward: 4 }
      : {},
});
