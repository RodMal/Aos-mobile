/**
 * Idoneth Deepkin: the other units' warscrolls (ID6). Readings are I975 onward
 * (`docs/factions/idoneth-deepkin.md`).
 */
import { effectiveWard } from '../../engine/abilities/effects.js';
import { inflictMortalDamage, slayOneModel } from '../../engine/damage.js';
import { registerModelWeapons } from '../../engine/modelWeapons.js';
import { aliveCount, enemiesInCombat, enemiesWithin, profileOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { layTurn, markUsedThisTurn, usedThisTurn } from './factionCore.js';
import { addTo, has, lay, note, plusAttacks, turnKey, withAbility } from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import { mortalOn } from './idoneth.js';
import {
  activated,
  ANSWERS,
  ask,
  chargedInto,
  damagedBy,
  FIGHT_DONE,
  HOOKS,
  inAura,
  passive,
  readState,
  SHOT_DONE,
  stateOf,
} from './idonethCore.js';
import { lurelight, strikeLast } from './idonethHeroes.js';
import { fewerAttacks } from './lumineth.js';
import { damagedAttacks } from './luminethHeroes.js';
import { byPoints } from './nighthaunt.js';

const onBoard = (scenario: Scenario, units: readonly UnitState[]): UnitState[] =>
  byPoints(
    scenario,
    units.filter((u) => u.status === 'battlefield'),
  );
const modelLives = (unit: UnitState, index: number): boolean =>
  unit.status === 'battlefield' && unit.models[index]?.alive === true;

// ─── Units whose models carry weapons of their own ────────────────────────────────

const SOULRAID = '460b-a097-4b5f-3376';
const RAZORS = 'dae7-8e98-2728-4890';
const ALLOPEX = '91f6-6340-d95c-b89d';
/** The champion is a unit's first model: Elathain, and Cyreni. */
const LEADER = 0;
/** Cephanyr, the octopus of Cyreni's Razors, is its last model. */
const CEPHANYR = 3;

/** Which model carries each weapon: Tammael 1, Spinefin 2, Fuirann 3, Duinclaw 4. */
const SOULRAID_WEAPONS: Record<string, number> = {
  '95c6-63a9-ae2f-f308': 1,
  '49b7-d6f6-8f6c-125c': 1,
  '6654-8838-5891-c8d3': LEADER,
  '4328-2c94-afad-2c23': 2,
  '98c3-d8dc-e1b9-41ee': 3,
  '38b4-46d4-dfef-d1e0': 4,
};
/** Alathyrr 1, Renglaith 2, Cephanyr 3. */
const RAZORS_WEAPONS: Record<string, number> = {
  '46a3-d0e3-af5b-4f96': 1,
  '1b50-d5d6-d9dd-e2c6': 2,
  '7a93-63b3-ea66-83cb': CEPHANYR,
  '053b-f750-a475-6cd2': LEADER,
};
registerModelWeapons(SOULRAID, (_scenario, _unit, w) => new Set([SOULRAID_WEAPONS[w.id]!]));
registerModelWeapons(RAZORS, (_scenario, _unit, w) => new Set([RAZORS_WEAPONS[w.id]!]));

const NET_LAUNCHER = 'Retarius Net Launcher';
// An Allopex has a Razorshell Harpoon, or the net launcher in its place when its list says so.
registerModelWeapons(ALLOPEX, (scenario, unit, w) => {
  if (w.kind !== 'ranged') return null;
  const list = scenario.armies[unit.owner].list.units[unit.armyIndex];
  return Boolean(list?.weapons?.[NET_LAUNCHER]) === (w.name === NET_LAUNCHER) ? null : new Set();
});

// ─── Elathain's Soulraid ──────────────────────────────────────────────────────────

export const ELATHAINS_LURELIGHT_ID = 'b043-a50b-d1ab-a517';
export const SOULNET_ID = '8c00-1552-e3f6-0e35';

activated({
  id: ELATHAINS_LURELIGHT_ID,
  name: "Elathain's Lurelight",
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'return D3 slain models to it, on a 2+?',
  can: (_scenario, _state, unit) => unit.models.some((m) => !m.alive),
  use: (ctx, unit) => lurelight(ctx, unit, unit, "Elathain's Lurelight"),
});
activated({
  id: SOULNET_ID,
  name: 'Soulnet',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  can: (_scenario, _state, unit) => modelLives(unit, LEADER),
  // The most Health a dice can still reach first.
  targets: (scenario, state, unit) =>
    enemiesInCombat(scenario, state, unit)
      .filter((e) => has(scenario, e, 'INFANTRY') && profileOf(scenario, e).health <= 6)
      .sort((a, b) => netted(scenario, b) - netted(scenario, a)),
  use: (ctx, unit, target) => {
    if (abilityRoll(ctx, unit.owner, 'Soulnet') < profileOf(ctx.scenario, target).health) return;
    note(ctx, `Soulnet: 1 model in ${target.name} is slain.`);
    slayOneModel(ctx, target, 'Soulnet');
  },
});
/** The Health a Soulnet takes from `target` on average. */
const netted = (scenario: Scenario, target: UnitState): number => {
  const { health } = profileOf(scenario, target);
  return (health * (7 - health)) / 6;
};

// ─── Akhelian Ishlaen Guard and Morrsarr Guard ────────────────────────────────────

export const BIOVOLTAIC_BARRIER_ID = '67fa-3db5-3c43-c34f';
export const GALV_SHIELDS_ID = '4274-ed8e-5815-d0fe';
export const BIOVOLTAIC_BLAST_ID = 'd3ed-4483-2a5c-a44a';

activated(
  {
    id: BIOVOLTAIC_BARRIER_ID,
    name: 'Biovoltaic Barrier',
    phase: 'combat',
    turn: 'any',
    limit: 'unitTurn',
    targets: (scenario, state, unit) => byPoints(scenario, enemiesInCombat(scenario, state, unit)),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Biovoltaic Barrier') < 3) return;
      layTurn(ctx, unit, target, BIOVOLTAIC_BARRIER_ID, 'Biovoltaic Barrier');
      note(ctx, `Biovoltaic Barrier: -1 Attacks for ${target.name}'s weapons this turn.`);
    },
  },
  {
    effectWeaponFor: (eff, unit, weapon) =>
      unit.id === eff.targetUnit ? fewerAttacks(weapon, 1) : weapon,
  },
);
passive(GALV_SHIELDS_ID, 'Galv-shields', {
  passiveGrants: (unit) => (unit.charged ? { ward: 5 } : {}),
});
activated({
  id: BIOVOLTAIC_BLAST_ID,
  name: 'Biovoltaic Blast',
  phase: 'charge',
  turn: 'any',
  limit: 'unitTurn',
  targets: chargedInto,
  use: (ctx, unit, target) => {
    const n = aliveCount(unit);
    const bonus = aliveCount(target) > n ? 1 : 0;
    mortalOn(ctx, unit, target, 'Biovoltaic Blast', n, 3 - bonus);
  },
});

// ─── Namarti Thralls and Reavers ──────────────────────────────────────────────────

export const SWEEPING_BLOWS_ID = '3782-7a87-8350-a8d8';
export const STRIKE_ON_THE_MOVE_ID = 'da90-35ac-6d74-ccf4';
export const MERCILESS_HUNTERS_ID = '2963-3dad-2499-f244';
const HUNTERS_KEY = 'idHunters';

// It has no cost and no choice: always used (I988).
passive(SWEEPING_BLOWS_ID, 'Sweeping Blows', {
  kind: 'activated',
  effectModifiers: (eff, { attacker }) =>
    attacker.id === eff.targetUnit ? [{ stat: 'wound', value: -1, source: 'Sweeping Blows' }] : [],
});
FIGHT_DONE.push((ctx, player, unit, fight) => {
  const { scenario, s } = ctx;
  if (!withAbility(scenario, s, player, SWEEPING_BLOWS_ID).some((u) => u.id === unit.id)) return;
  for (const e of damagedBy(s, unit, 'fought')) {
    if (e.status !== 'battlefield' || !fight.targets.includes(e.id)) continue;
    layTurn(ctx, unit, e, SWEEPING_BLOWS_ID, 'Sweeping Blows');
    note(ctx, `Sweeping Blows: -1 to wound for ${e.name}'s attacks this turn.`);
  }
});

passive(STRIKE_ON_THE_MOVE_ID, 'Strike On the Move', {
  passiveGrants: () => ({ runAndShoot: true, retreatAndShoot: true }),
});

const HUNTED_WARD = part(MERCILESS_HUNTERS_ID, 'ward', 'Merciless Hunters', {
  effectGrants: () => ({ wardRollModifier: -1 }),
});
const HUNTED_SAVE = part(MERCILESS_HUNTERS_ID, 'save', 'Merciless Hunters', {
  effectGrants: () => ({ ignorePositiveSaveModifiers: true }),
});
passive(MERCILESS_HUNTERS_ID, 'Merciless Hunters', { kind: 'activated' });
SHOT_DONE.push((ctx, player, unit, shot) => {
  const { scenario, s } = ctx;
  if (usedThisTurn(s, player, MERCILESS_HUNTERS_ID) || shot.targets.length !== 1) return;
  if (!withAbility(scenario, s, player, MERCILESS_HUNTERS_ID).some((u) => u.id === unit.id)) return;
  const target = s.units[shot.targets[0]!]!;
  if (target.status !== 'battlefield' || has(scenario, target, 'FACTION TERRAIN')) return;
  const ward = {
    id: HUNTED_WARD,
    label: '-1 to its ward rolls',
  };
  const save = { id: HUNTED_SAVE, label: 'No positive modifiers to its save rolls' };
  const warded = effectiveWard(scenario, s, target);
  ask(ctx, player, HUNTERS_KEY, {
    title: 'Merciless Hunters',
    prompt: `Pick an effect on ${target.name} for the rest of the turn${shot.slain > 0 ? '' : ' (on a 3+)'}. Once a turn for your army.`,
    options: warded ? [ward, save] : [save],
    min: 0,
    max: 1,
    defaults: [warded ? HUNTED_WARD : HUNTED_SAVE],
    data: { unit: unit.id, target: target.id, slain: shot.slain },
  });
});
ANSWERS.set(HUNTERS_KEY, (ctx, player, ids, data) => {
  if (!ids[0]) return;
  markUsedThisTurn(ctx.s, player, MERCILESS_HUNTERS_ID);
  if (Number(data['slain']) === 0 && abilityRoll(ctx, player, 'Merciless Hunters') < 3) return;
  const unit = ctx.s.units[String(data['unit'])]!;
  const target = ctx.s.units[String(data['target'])]!;
  layTurn(ctx, unit, target, ids[0], 'Merciless Hunters');
  note(
    ctx,
    `Merciless Hunters: ${target.name} has ${ids[0] === HUNTED_WARD ? '-1 to ward rolls' : 'no positive save modifiers'} this turn.`,
  );
});

// ─── Akhelian Leviadon ────────────────────────────────────────────────────────────

export const LEVIADON_DAMAGED_ID = '83ec-58bc-6d33-84ac';
export const CRUSHING_CHARGE_ID = '7cb3-9008-5a96-65a7';
export const VOID_DRUM_ID = '90b2-7571-4a7c-ab17';
const VOID_DRUM_RANGE = 6;
const HORDE = 10;

damagedAttacks(LEVIADON_DAMAGED_ID, "Leviadon's Scythed Fins and Crushing Jaws", 5);
activated({
  id: CRUSHING_CHARGE_ID,
  name: 'Crushing Charge',
  phase: 'charge',
  turn: 'any',
  limit: 'armyTurn',
  targets: (scenario, state, unit) =>
    chargedInto(scenario, state, unit).filter((e) => has(scenario, e, 'INFANTRY')),
  use: (ctx, unit, target) => {
    const roll =
      abilityRoll(ctx, unit.owner, 'Crushing Charge') + (aliveCount(target) > HORDE ? 1 : 0);
    if (roll >= 3) inflictMortalDamage(ctx, target, roll, 'Crushing Charge');
  },
});
passive(VOID_DRUM_ID, 'Void Drum', {
  auraGrants: (source, unit, scenario) =>
    inAura(scenario, source, unit, VOID_DRUM_RANGE) ? { ward: 5 } : {},
});

// ─── Akhelian Allopex ─────────────────────────────────────────────────────────────

export const BLOODTHIRSTY_PREDATORS_ID = '18ca-bbfb-252e-5c71';
export const ENSNARED_ID = 'cfad-ba76-9875-dd41';
const BLOOD_RANGE = 6;

/** Notes the enemy units that had models slain this turn, by any means. */
HOOKS.afterAction.push(({ s, events }, player) => {
  const turn = turnKey(s);
  for (const ev of events) {
    if (ev.t !== 'damage' || ev.slain <= 0) continue;
    if (!s.units[ev.unit] || s.units[ev.unit]!.owner === player) continue;
    const st = stateOf(s, player);
    const before = st.bloodied?.turn === turn ? st.bloodied.units : [];
    st.bloodied = { turn, units: addTo(before, ev.unit) };
  }
});
/** Whether `enemy` is damaged, or had models slain this turn. */
export const isBleeding = (state: GameState, player: PlayerId, enemy: UnitState): boolean => {
  const { bloodied } = readState(state, player);
  return (
    enemy.damage > 0 || (bloodied?.turn === turnKey(state) && bloodied.units.includes(enemy.id))
  );
};
passive(BLOODTHIRSTY_PREDATORS_ID, 'Bloodthirsty Predators', {
  weaponFor: (unit, weapon, scenario, state) =>
    weapon.name === "Allopex's Ferocious Bite" &&
    enemiesWithin(scenario, state, unit, BLOOD_RANGE).some((e) => isBleeding(state, unit.owner, e))
      ? plusAttacks(weapon, 1)
      : weapon,
});
activated(
  {
    id: ENSNARED_ID,
    name: 'Ensnared',
    phase: 'shooting',
    turn: 'any',
    limit: 'unitTurn',
    targets: (scenario, state, unit) =>
      onBoard(
        scenario,
        damagedBy(state, unit, 'shot').filter(
          (e) => has(scenario, e, 'MONSTER') || has(scenario, e, 'CAVALRY'),
        ),
      ),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Ensnared') < 3) return;
      lay(ctx, unit, target.id, ENSNARED_ID, 'Ensnared', 'startOfNextTurn');
      note(ctx, `Ensnared: ${target.name} rolls 1 fewer dice to charge until your next turn.`);
    },
  },
  { effectGrants: () => ({ chargeDiceFewer: 1 }) },
);

// ─── Cyreni's Razors ──────────────────────────────────────────────────────────────

export const PHASE_INK_ID = 'ce1e-533b-1fb6-8082';
export const CYRENI_ID = '70c4-30c9-c5eb-247b';

strikeLast({
  id: PHASE_INK_ID,
  name: 'Phase Ink',
  phase: 'combat',
  limit: 'unitTurn',
  can: (_scenario, _state, unit) => modelLives(unit, CEPHANYR),
  targets: (scenario, state, unit) => byPoints(scenario, enemiesInCombat(scenario, state, unit)),
});
passive(CYRENI_ID, 'Cyreni of the Abyss', {
  // Cyreni is the unit's champion, so she is removed last with Cephanyr.
  keepsModel: CEPHANYR,
  wizardLevel: (unit) => (modelLives(unit, LEADER) ? 1 : 0),
});
