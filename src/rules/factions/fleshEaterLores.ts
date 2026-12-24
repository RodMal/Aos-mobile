/**
 * Flesh-eater Courts: the Rites of Delusion, the Lore of Madness and the manifestations of
 * Manifested Insanity. Readings are I1000 onward (`docs/factions/flesh-eater-courts.md`).
 */
import { addEffect, effectsOnUnit, registerAbility } from '../../engine/abilities/effects.js';
import { manifestationUnitId } from '../../engine/abilities/magic.js';
import { rollD3, rollD6, type Ctx } from '../../engine/ctx.js';
import { inflictMortalDamage, registerDamageFollowUp } from '../../engine/damage.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { COMBAT_RANGE, opponent, profileOf, unitsOf, unitsWithin } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { carriers, isWizard, layTurn, pushMove } from './factionCore.js';
import {
  activated,
  ANSWERS,
  ask,
  courtWith,
  FIGHT_DONE,
  FLESH_EATER_PACK_ID,
  HERO,
  HOOKS,
  INFANTRY,
  isCourtier,
  passive,
  readState,
  returnUpTo,
  SERFS,
  stateOf,
  without,
} from './fleshEaterCore.js';
import { canGetBack } from './fleshEater.js';
import { frameOf, has, lay, note, plusAttacks } from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import { byPoints } from './nighthaunt.js';

const NEAR = 12;
const FAR = 18;
const HIGH = 10;

/** "Pick a friendly Flesh-eater Courts Wizard to cast this spell." */
const byCourtWizard = (scenario: Scenario, _state: GameState, unit: UnitState): boolean =>
  isCourtier(scenario, unit) && isWizard(scenario, unit);
const byCourtPriest = (scenario: Scenario, _state: GameState, unit: UnitState): boolean =>
  isCourtier(scenario, unit) && profileOf(scenario, unit).priest > 0;

// ─── Rites of Delusion ────────────────────────────────────────────────────────────

export const EXCOMMUNICATION_ID = 'c515-4f1c-c283-d27c';
export const CHARNEL_CONVICTION_ID = 'a24f-fea1-66c8-3df';
export const SUMMERKINGS_FAVOUR_ID = 'a51c-6b0e-b9d6-e4ab';
const NAGASH = 'Nagash, Supreme Lord of the Undead';

registerAbility({
  id: EXCOMMUNICATION_ID,
  name: 'Excommunication',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: HIGH,
  unlimited: true,
  canUse: byCourtPriest,
  target: { side: 'enemy', range: FAR },
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    const high = (roll ?? 0) >= HIGH;
    lay(ctx, unit, target.id, EXCOMMUNICATION_ID, 'Excommunication', 'startOfNextTurn', { high });
    note(
      ctx,
      `Excommunication: positive modifiers to ${target.name}'s save rolls are ignored${high ? ', and it cannot make ward rolls' : ''}.`,
    );
  },
  effectGrants: (eff) => ({
    ignorePositiveSaveModifiers: true,
    ...(eff.data?.['high'] === true ? { disableWard: true } : {}),
  }),
});

registerAbility({
  id: CHARNEL_CONVICTION_ID,
  name: 'Charnel Conviction',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: HIGH,
  highChantSecondTarget: true,
  canUse: byCourtPriest,
  target: {
    side: 'friendly',
    range: NEAR,
    whollyWithin: true,
    filter: (scenario, _state, _source, t) => isCourtier(scenario, t),
  },
  resolve: ({ ctx, unit, target, secondTarget, roll }) => {
    for (const u of [target, (roll ?? 0) >= HIGH ? secondTarget : undefined]) {
      if (!u) continue;
      lay(ctx, unit, u.id, CHARNEL_CONVICTION_ID, 'Charnel Conviction', 'startOfNextTurn');
      note(ctx, `Charnel Conviction: ${u.name} has Ward (5+).`);
    }
  },
  effectGrants: () => ({ ward: 5 }),
});

const FAVOUR = "The Summerking's Favour";
const RENOWNED_MIGHT = part(SUMMERKINGS_FAVOUR_ID, 'might', 'Renowned Might', {
  effectModifiers: (eff, { attacker, mode }) =>
    mode === 'fight' && attacker.id === eff.targetUnit
      ? [{ stat: 'damage', value: 1, source: 'Renowned Might' }]
      : [],
});
const TENACITY = part(SUMMERKINGS_FAVOUR_ID, 'tenacity', 'Righteous Tenacity', {});
const TENACITY_SPENT = part(SUMMERKINGS_FAVOUR_ID, 'last', 'Righteous Tenacity (Strike-last)', {
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});

registerAbility({
  id: SUMMERKINGS_FAVOUR_ID,
  name: FAVOUR,
  kind: 'prayer',
  bsdata: true,
  chantingValue: 5,
  highChantThreshold: HIGH,
  canUse: byCourtPriest,
  target: {
    side: 'friendly',
    range: NEAR,
    whollyWithin: true,
    filter: (scenario, _state, _source, t) =>
      isCourtier(scenario, t) && has(scenario, t, HERO) && t.name !== NAGASH,
  },
  resolve: ({ ctx, unit, target, roll }) => {
    if (!target) return;
    if ((roll ?? 0) < HIGH) return favour(ctx, unit, target, 'might');
    ask(ctx, unit.owner, SUMMERKINGS_FAVOUR_ID, {
      title: FAVOUR,
      prompt: `Pick the favour for ${target.name}.`,
      options: [
        { id: 'might', label: 'Renowned Might: +1 Damage to its melee weapons this turn' },
        {
          id: 'tenacity',
          label: 'Righteous Tenacity: fights twice this turn, with Strike-last after the first',
        },
      ],
      min: 1,
      max: 1,
      defaults: ['tenacity'],
      data: { unit: unit.id, target: target.id },
    });
  },
});
function favour(ctx: Ctx, unit: UnitState, target: UnitState, which: string): void {
  if (which === 'might') {
    layTurn(ctx, unit, target, RENOWNED_MIGHT, 'Renowned Might');
    note(ctx, `Renowned Might: +1 Damage for ${target.name}'s melee weapons this turn.`);
  } else {
    layTurn(ctx, unit, target, TENACITY, 'Righteous Tenacity');
    note(ctx, `Righteous Tenacity: ${target.name} can fight twice this turn.`);
  }
}
ANSWERS.set(SUMMERKINGS_FAVOUR_ID, (ctx, _player, ids, data) =>
  favour(
    ctx,
    ctx.s.units[String(data['unit'])]!,
    ctx.s.units[String(data['target'])]!,
    ids[0] ?? 'might',
  ),
);
FIGHT_DONE.push((ctx, _player, unit) => {
  const { s } = ctx;
  const twice = s.effects?.find((e) => e.id === TENACITY && e.targetUnit === unit.id);
  if (!twice || unit.status !== 'battlefield') return;
  s.effects = s.effects!.filter((e) => e !== twice);
  layTurn(ctx, unit, unit, TENACITY_SPENT, 'Righteous Tenacity (Strike-last)');
  unit.fought = false;
  note(ctx, `Righteous Tenacity: ${unit.name} can fight again this turn, with Strike-last.`);
});

// ─── Lore of Madness ──────────────────────────────────────────────────────────────

export const CHARNEL_FEAST_ID = 'c331-211f-d9d-887b';
export const DERANGED_TRANSFORMATION_ID = 'a80d-5b7e-37bb-e246';
export const MIASMA_ID = '2f2b-8132-cfae-f92d';
const RANKS_RANGE = 6;

/** The Serfs units that can be the raised ranks of a Charnel Feast on `target`. */
export const raisedRanks = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  target: UnitState,
): UnitState[] =>
  courtWith(scenario, state, player, SERFS)
    .filter((u) => canGetBack(u) && unitsWithin(scenario, u, target, RANKS_RANGE))
    .sort((a, b) => missing(b) - missing(a));
const missing = (unit: UnitState): number => unit.models.filter((m) => !m.alive).length;

registerDamageFollowUp(CHARNEL_FEAST_ID, (ctx, res, _target, data) => {
  const ranks = ctx.s.units[data['ranks'] ?? ''];
  if (res.taken === 0 || ranks?.status !== 'battlefield') return;
  const n = returnUpTo(ctx, ranks, res.taken);
  if (n > 0) note(ctx, `Charnel Feast: ${n} slain model(s) return to ${ranks.name}.`);
});
registerAbility({
  id: CHARNEL_FEAST_ID,
  name: 'Charnel Feast',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  canUse: byCourtWizard,
  target: { side: 'enemy', range: FAR },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    const ranks = raisedRanks(ctx.scenario, ctx.s, unit.owner, target);
    if (ranks.length < 2) return feast(ctx, unit.owner, target, ranks[0]);
    ask(ctx, unit.owner, CHARNEL_FEAST_ID, {
      title: 'Charnel Feast',
      prompt: 'Pick the raised ranks: 1 slain model returns for each damage point allocated.',
      options: ranks.map((u) => ({ id: u.id, label: u.name })),
      units: true,
      min: 0,
      max: 1,
      defaults: [ranks[0]!.id],
      data: { target: target.id },
    });
  },
});
function feast(ctx: Ctx, player: PlayerId, target: UnitState, ranks?: UnitState): void {
  const n = rollD3(ctx, player, 'Charnel Feast');
  inflictMortalDamage(ctx, target, n, 'Charnel Feast', {
    followUp: { kind: 'ability', id: CHARNEL_FEAST_ID, data: { ranks: ranks?.id ?? '' } },
  });
}
ANSWERS.set(CHARNEL_FEAST_ID, (ctx, player, ids, data) =>
  feast(
    ctx,
    player,
    ctx.s.units[String(data['target'])]!,
    ids[0] ? ctx.s.units[ids[0]] : undefined,
  ),
);

registerAbility({
  id: DERANGED_TRANSFORMATION_ID,
  name: 'Deranged Transformation',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  unlimited: true,
  canUse: byCourtWizard,
  target: {
    side: 'friendly',
    range: NEAR,
    whollyWithin: true,
    filter: (scenario, _state, _source, t) =>
      isCourtier(scenario, t) && (has(scenario, t, INFANTRY) || has(scenario, t, 'CAVALRY')),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(
      ctx,
      unit,
      target.id,
      DERANGED_TRANSFORMATION_ID,
      'Deranged Transformation',
      'startOfNextTurn',
    );
    note(ctx, `Deranged Transformation: ${target.name} has +2" Move and +1 to wound in combat.`);
  },
  effectGrants: () => ({ moveBonus: 2 }),
  effectModifiers: (eff, { attacker, mode }) =>
    mode === 'fight' && attacker.id === eff.targetUnit
      ? [{ stat: 'wound', value: 1, source: 'Deranged Transformation' }]
      : [],
});

registerAbility({
  id: MIASMA_ID,
  name: 'Miasma of Madness',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: byCourtWizard,
  target: { side: 'enemy', range: FAR },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, MIASMA_ID, 'Miasma of Madness', 'startOfNextTurn');
    note(ctx, `Miasma of Madness: ${target.name} is hurt by its own hit rolls of 1 in combat.`);
  },
});
/** Counts the hit rolls of 1 as they are made; the damage comes once the Fight ability is over. */
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  for (const ev of ctx.events) {
    if (ev.t !== 'attacks' || ev.mode !== 'fight') continue;
    if (!effectsOnUnit(s, ev.attacker).some((e) => e.id === MIASMA_ID && e.owner === player)) {
      continue;
    }
    const ones = ev.dice.hit.filter((d) => d === 1).length;
    if (ones === 0) continue;
    const st = stateOf(s, player);
    st.miasma = { ...st.miasma, [ev.attacker]: (st.miasma?.[ev.attacker] ?? 0) + ones };
  }
  for (const [id, n] of Object.entries(readState(s, player).miasma ?? {})) {
    if (s.stack.some((f) => frameOf(f, id))) continue;
    const st = stateOf(s, player);
    st.miasma = without(st.miasma!, id);
    const unit = s.units[id]!;
    if (unit.status === 'battlefield') inflictMortalDamage(ctx, unit, n, 'Miasma of Madness');
  }
});

// ─── Manifested Insanity ──────────────────────────────────────────────────────────

export const BARRICADE_WARSCROLL = '2f87-d732-919c-1bf9';
export const CHALICE_WARSCROLL = 'b10-314a-41f8-d8b7';
export const STAMPEDE_WARSCROLL = '95b3-ea5e-9e7-7f69';

for (const [id, name, summonWarscrollId, summonRange, summonMinEnemyGap] of [
  ['4d2d-a175-8501-8810', 'Summon Cadaverous Barricade', BARRICADE_WARSCROLL, FAR, 0],
  ['4025-9e6d-8230-449b', 'Summon Chalice of Ushoran', CHALICE_WARSCROLL, NEAR, 0],
  ['e8dd-a418-d240-fa51', 'Summon Corpsemare Stampede', STAMPEDE_WARSCROLL, NEAR, 9],
] as const) {
  registerAbility({
    id,
    name,
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    canUse: byCourtWizard,
    summonWarscrollId,
    summonRange,
    summonMinEnemyGap,
  });
}

export const GRASPING_HANDS_ID = '3c2b-4cd7-d9eb-21a0';
// The effect is the army's, laid once the Barricade is summoned: it does nothing without one.
passive(GRASPING_HANDS_ID, 'Grasping Hands', {
  effectAuraGrants: (eff, unit, scenario, state) =>
    unit.owner !== eff.owner &&
    carriers(scenario, state, eff.owner, GRASPING_HANDS_ID).some((m) =>
      unitsWithin(scenario, m, unit, COMBAT_RANGE),
    )
      ? {
          cannotRun: true,
          cannotRetreat: true,
          moveBonus: -Math.floor(profileOf(scenario, unit).move / 2),
        }
      : {},
});
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  const id = manifestationUnitId(player, BARRICADE_WARSCROLL);
  if (!ctx.events.some((e) => e.t === 'moved' && e.unit === id && e.kind === 'summon')) return;
  if (s.effects?.some((e) => e.id === GRASPING_HANDS_ID && e.owner === player)) return;
  const target = `${player}:${FLESH_EATER_PACK_ID}-army`;
  addEffect(s, {
    id: GRASPING_HANDS_ID,
    name: 'Grasping Hands',
    sourceUnit: target,
    targetUnit: target,
    owner: player,
    expires: 'battle',
  });
});

export const OVERFLOWING_GORE_ID = '7f32-94af-b73d-8879';
const GORE_RANGE = 6;
const DRUNK = part(OVERFLOWING_GORE_ID, 'drink', 'Drink Deep from the Chalice', {
  effectGrants: () => ({ weaponAbilitiesOff: true }),
});
const SUFFERING = part(OVERFLOWING_GORE_ID, 'suffer', 'Suffer the Consequences', {
  effectCritOn: (eff, { target, mode }) =>
    mode === 'fight' && target.id === eff.targetUnit ? 5 : undefined,
});
activated({
  id: OVERFLOWING_GORE_ID,
  name: 'Overflowing Gore',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  targets: (scenario, state, unit) =>
    byPoints(
      scenario,
      unitsOf(state, opponent(unit.owner)).filter((e) =>
        unitsWithin(scenario, unit, e, GORE_RANGE),
      ),
    ),
  use: (ctx, unit, target) => {
    if (abilityRoll(ctx, unit.owner, 'Overflowing Gore') < 3) return;
    const armed = profileOf(ctx.scenario, target).weapons.some(
      (w) => w.kind === 'melee' && w.abilities.some((a) => a.t !== 'companion'),
    );
    ask(ctx, opponent(unit.owner), OVERFLOWING_GORE_ID, {
      title: 'Overflowing Gore',
      prompt: `Pick what happens to ${target.name} this turn.`,
      options: [
        {
          id: 'drink',
          label: 'Drink deep: its weapon abilities have no effect (except Companion)',
        },
        { id: 'suffer', label: 'Turn aside: combat attacks against it score critical hits on 5+' },
      ],
      min: 1,
      max: 1,
      defaults: [armed ? 'suffer' : 'drink'],
      data: { unit: unit.id, target: target.id },
    });
  },
});
ANSWERS.set(OVERFLOWING_GORE_ID, (ctx, _player, ids, data) => {
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  if (ids[0] === 'suffer') {
    layTurn(ctx, unit, target, SUFFERING, 'Suffer the Consequences');
    note(ctx, `Overflowing Gore: combat attacks against ${target.name} are critical hits on 5+.`);
  } else {
    layTurn(ctx, unit, target, DRUNK, 'Drink Deep from the Chalice');
    note(ctx, `Overflowing Gore: ${target.name}'s weapon abilities have no effect this turn.`);
  }
});

export const TRAMPLED_UNDERFOOT_ID = '62af-fefd-b71-618f';
const TRAMPLE = 'Corpsemare Trample';
const CHARGE_REACH = 0.5;

const stampedeOf = (state: GameState, player: PlayerId): UnitState | undefined =>
  state.units[manifestationUnitId(player, STAMPEDE_WARSCROLL)];

/** The dice of the stampede roll: 2D6, and 1D6 more for each battle round since it was summoned. */
export const stampedeDice = (state: GameState, player: PlayerId): number =>
  2 + Math.max(0, state.round - (readState(state, player).stampede?.round ?? state.round));

HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  const unit = stampedeOf(s, player);
  if (!unit) return;
  if (ctx.events.some((e) => e.t === 'moved' && e.unit === unit.id && e.kind === 'summon')) {
    stateOf(s, player).stampede = { round: s.round };
  }
  const roll = readState(s, player).stampede?.moving;
  if (roll === undefined || s.stack.some((f) => f.t === 'place' && f.unit === unit.id)) return;
  delete stateOf(s, player).stampede!.moving;
  if (unit.status !== 'battlefield') return;
  const met = unitsOf(s, opponent(player)).some(
    (e) => unitsWithin(scenario, unit, e, CHARGE_REACH) && isUnitVisible(scenario, s, unit, e),
  );
  if (!met) return;
  unit.charged = true;
  lay(ctx, unit, unit.id, TRAMPLED_UNDERFOOT_ID, 'Trampled Underfoot', 'turn', { roll });
  note(ctx, `Trampled Underfoot: ${unit.name} has charged, with ${roll} more Trample attacks.`);
});
activated(
  {
    id: TRAMPLED_UNDERFOOT_ID,
    name: 'Trampled Underfoot',
    phase: 'charge',
    turn: 'your',
    limit: 'unitTurn',
    use: (ctx, unit) => {
      const st = stateOf(ctx.s, unit.owner);
      const dice = Array.from({ length: stampedeDice(ctx.s, unit.owner) }, () => rollD6(ctx));
      const roll = dice.reduce((a, b) => a + b, 0);
      ctx.events.push({ t: 'roll', player: unit.owner, label: 'Trampled Underfoot', dice });
      st.stampede = { round: st.stampede?.round ?? ctx.s.round, moving: roll };
      pushMove(ctx, unit, roll, {
        throughCombat: true,
        combatOnlyTouching: true,
        crossDamage: 'Trampled Underfoot',
        dice,
      });
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit && weapon.name === TRAMPLE
        ? plusAttacks(weapon, Number(eff.data?.['roll'] ?? 0))
        : weapon,
  },
);
