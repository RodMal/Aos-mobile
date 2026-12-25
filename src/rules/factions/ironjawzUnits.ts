/**
 * Ironjawz: the warscrolls of the units that are not Heroes. Readings are I1150 onward
 * (`docs/rulings/I1150-I1199.md`).
 */
import { unitGrants } from '../../engine/abilities/effects.js';
import { rollD3, rollD6 } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { registerModelWeapons } from '../../engine/modelWeapons.js';
import {
  COMBAT_RANGE,
  enemiesWithin,
  inCombat,
  modelsWithinRangeOf,
  opponent,
  profileOf,
  unitsWithin,
} from '../../engine/query.js';
import type { ReactionOption } from '../../engine/types.js';
import { carriers, layTurn, moveDistance, usedThisTurn, markUsedThisTurn } from './factionCore.js';
import { rammed } from './ironjawz.js';
import { bashBonus, TUSKS } from './ironjawzHeroes.js';
import {
  activated,
  addMomentum,
  HOOKS,
  IRONJAWZ_EXTENSION,
  momentumOf,
  MONSTER,
  passive,
  rampage,
  readState,
  standing,
  stateOf,
} from './ironjawzCore.js';
import { has, isArmyUnit, lay, note, plusDamage } from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import { byPoints } from './nighthaunt.js';

// ─── IJ6: the models' weapons ─────────────────────────────────────────────────────

export const BRUTES_WARSCROLLS = ['f330-c2f2-f018-d93b', '9e76-1d70-7eea-03b6'];
export const BOYZ_WARSCROLL = 'fd56-6594-4cd4-c765';
export const KRUSHAS_WARSCROLL = '5e0d-b8d1-f5e7-f1df';
const GORE_CHOPPA = 'Gore-choppa';
const BRUTES_PER_CHOPPA = 5;

// 1 in 5 Brutes can have a Gore-choppa in place of its Brute Weapons: as many as can, unless the
// list says otherwise. They stand behind the leader (the first model).
for (const id of BRUTES_WARSCROLLS) {
  registerModelWeapons(id, (scenario, unit, weapon) => {
    const most = Math.floor(unit.models.length / BRUTES_PER_CHOPPA);
    const list = scenario.armies[unit.owner].list.units[unit.armyIndex];
    const n = Math.min(most, list?.weapons?.[GORE_CHOPPA] ?? most);
    const isBig = (i: number): boolean => i >= 1 && i <= n;
    return new Set(
      [...unit.models.keys()].filter((i) => isBig(i) === (weapon.name === GORE_CHOPPA)),
    );
  });
}
// These warscrolls print one weapon for each model, in the order of the models.
for (const id of [BOYZ_WARSCROLL, KRUSHAS_WARSCROLL]) {
  registerModelWeapons(
    id,
    (scenario, unit, weapon) =>
      new Set([profileOf(scenario, unit).weapons.findIndex((w) => w.id === weapon.id)]),
  );
}

// ─── IJ6: Ardboyz ─────────────────────────────────────────────────────────────────

export const SHIELD_BASH_ID = 'bbd6-2236-da77-3f8b';
const BASH_REACH = 3;

activated({
  id: SHIELD_BASH_ID,
  name: 'Shield Bash',
  phase: 'combat',
  turn: 'any',
  limit: 'unitTurn',
  targets: rammed,
  use: (ctx, unit, target) => {
    const n = modelsWithinRangeOf(ctx.scenario, unit, target, BASH_REACH).length;
    const dice = Array.from({ length: n }, () => rollD6(ctx));
    ctx.events.push({ t: 'roll', player: unit.owner, label: 'Shield Bash', dice });
    const bonus = bashBonus(ctx.scenario, ctx.s, unit);
    const mortal = dice.filter((d) => d + bonus >= 6).length;
    if (mortal > 0) inflictMortalDamage(ctx, target, mortal, 'Shield Bash');
  },
});

// ─── IJ6: Brutes, Brute Ragerz and Weirdbrute Wrekkaz ─────────────────────────────

export const RAGERZ_BERSERKERS_ID = '36a5-7fc-75d-9580';
export const UNLEASHED_RAGE_ID = 'aacf-23e5-8cdb-69ee';
export const WREKKAZ_BERSERKERS_ID = 'ad49-204b-11d9-ff4a';
export const YOU_MESSIN_ID = '84e0-ee80-ff6f-2999';
export const CALL_DAT_A_PUNCH_ID = '025a-75c4-304c-63fb';
const SMALL_HEALTH = 2;

for (const id of [RAGERZ_BERSERKERS_ID, WREKKAZ_BERSERKERS_ID]) {
  passive(id, 'Berserkers', { passiveGrants: () => ({ runAndCharge: true }) });
}
passive(UNLEASHED_RAGE_ID, 'Unleashed Rage', {
  passiveGrants: (unit) => (unit.charged ? { keywords: ['STRIKE-FIRST'] } : {}),
});

standing(YOU_MESSIN_ID, "You Messin'?", {
  effectAuraBarsContesting: (eff, unit, scenario, state) =>
    unit.owner !== eff.owner &&
    isArmyUnit(scenario, unit) &&
    profileOf(scenario, unit).health <= SMALL_HEALTH &&
    carriers(scenario, state, eff.owner, YOU_MESSIN_ID).some((b) =>
      unitsWithin(scenario, b, unit, COMBAT_RANGE),
    ),
});

passive(CALL_DAT_A_PUNCH_ID, 'You Call Dat A Punch?', {
  kind: 'activated',
  effectModifiers: (eff, { attacker, target, mode }) =>
    mode === 'fight' && attacker.id === eff.targetUnit && target.id === eff.data?.['foe']
      ? [
          { stat: 'hit', value: 1, source: 'You Call Dat A Punch?' },
          { stat: 'wound', value: 1, source: 'You Call Dat A Punch?' },
        ]
      : [],
});
/** The Brutes a declared attack targets can answer it, once per turn for the army. */
IRONJAWZ_EXTENSION.enemyAttackOptions = (scenario, state, attacker, _mode, allocations = []) => {
  const player = opponent(attacker.owner);
  if (usedThisTurn(state, player, CALL_DAT_A_PUNCH_ID)) return [];
  if (!isArmyUnit(scenario, attacker) && !attacker.isManifestation) return [];
  return carriers(scenario, state, player, CALL_DAT_A_PUNCH_ID)
    .filter((u) => allocations.some((a) => a.target === u.id))
    .map((u): ReactionOption => ({
      ability: 'pack',
      abilityId: CALL_DAT_A_PUNCH_ID,
      name: `You Call Dat A Punch? (+1 to hit and wound ${attacker.name} this turn)`,
      unit: u.id,
      cost: 0,
      targets: [attacker.id],
    }));
};
const useTable = IRONJAWZ_EXTENSION.useAbility!;
IRONJAWZ_EXTENSION.useAbility = (ctx, action) => {
  if (action.abilityId !== CALL_DAT_A_PUNCH_ID) return useTable(ctx, action);
  const unit = ctx.s.units[action.unit]!;
  const foe = ctx.s.units[action.target ?? action.targets?.[0] ?? '']!;
  markUsedThisTurn(ctx.s, unit.owner, CALL_DAT_A_PUNCH_ID);
  lay(ctx, unit, unit.id, CALL_DAT_A_PUNCH_ID, 'You Call Dat A Punch?', 'turn', { foe: foe.id });
  note(
    ctx,
    `You Call Dat A Punch?: ${unit.name} has +1 to hit and wound ${foe.name} in combat this turn.`,
  );
  return true;
};

// ─── IJ6: Gore-gruntas ────────────────────────────────────────────────────────────

export const GORE_GRUNTA_CHARGE_ID = '3b53-623a-5b3d-8746';

activated({
  id: GORE_GRUNTA_CHARGE_ID,
  name: 'Gore-grunta Charge',
  phase: 'charge',
  turn: 'any',
  limit: 'unitTurn',
  can: (_scenario, _state, unit) => unit.charged,
  targets: rammed,
  use: (ctx, unit, target) => {
    const roll = rollD3(ctx, unit.owner, 'Gore-grunta Charge');
    if (roll < 2) return;
    const more = has(ctx.scenario, target, 'CAVALRY') ? 1 : 0;
    inflictMortalDamage(ctx, target, roll + more, 'Gore-grunta Charge');
  },
});

// ─── IJ6: Maw-gruntas ─────────────────────────────────────────────────────────────

export const GOUGERS_MOMENTUM_ID = 'd1fe-24f3-eecf-2a38';
export const KREW_MOMENTUM_ID = '6d0e-a317-1196-8046';
export const TUSKBOSS_MOMENTUM_ID = 'b59a-39f9-2271-db6e';
export const FLATTENED_ID = '5568-1889-ed04-f4e2';
export const CARVE_A_PATH_ID = 'f45e-d847-eee3-b38';
const MOMENTUM_IDS = [GOUGERS_MOMENTUM_ID, KREW_MOMENTUM_ID, TUSKBOSS_MOMENTUM_ID];

for (const id of MOMENTUM_IDS) {
  passive(id, 'Unstoppable Momentum', {
    weaponFor: (unit, weapon, _scenario, state) =>
      weapon.name === TUSKS ? plusDamage(weapon, momentumOf(state, unit)) : weapon,
  });
}
/** After each action: 1 point for a charge, 2 for a run or a Redeploy (a Run ability, I64). */
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const ev of ctx.events) {
    const n =
      ev.t === 'moved'
        ? ev.kind === 'charge'
          ? 1
          : ev.kind === 'run'
            ? 2
            : 0
        : ev.t === 'command' && ev.command === 'redeploy'
          ? 2
          : 0;
    if (n === 0) continue;
    const unit = s.units[(ev as { unit: string }).unit]!;
    if (unit.owner !== player || unit.status !== 'battlefield') continue;
    if (!profileOf(scenario, unit).abilities.some((a) => MOMENTUM_IDS.includes(a.id))) continue;
    addMomentum(ctx, unit, n, 'Unstoppable Momentum');
  }
});
IRONJAWZ_EXTENSION.endOfRound = (ctx, player) => {
  for (const id of Object.keys(readState(ctx.s, player).momentum ?? {})) {
    const unit = ctx.s.units[id]!;
    if (unit.status === 'battlefield') addMomentum(ctx, unit, -1, 'End of the battle round');
  }
};

const FLATTENED = part(FLATTENED_ID, 'last', 'Flattened into the Mud', {
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});
rampage({
  id: FLATTENED_ID,
  name: 'Flattened into the Mud',
  phase: 'combat',
  turn: 'any',
  can: (_scenario, _state, unit) => unit.charged,
  targets: (scenario, state, unit) =>
    byPoints(
      scenario,
      enemiesWithin(scenario, state, unit, 1).filter((e) => isArmyUnit(scenario, e)),
    ),
  use: (ctx, unit, target) => {
    const roll = abilityRoll(ctx, unit.owner, 'Flattened into the Mud');
    if (roll + momentumOf(ctx.s, unit) < 5) return;
    layTurn(ctx, unit, target, FLATTENED, 'Flattened into the Mud');
    note(ctx, `Flattened into the Mud: ${target.name} has Strike-last this turn.`);
  },
});

const CARVING = part(CARVE_A_PATH_ID, 'move', 'Carve a Path', { effectPassesThroughModels: true });
rampage({
  id: CARVE_A_PATH_ID,
  name: 'Carve a Path',
  phase: 'movement',
  turn: 'your',
  can: (scenario, state, unit) =>
    !unit.moved &&
    !unit.setUpThisTurn &&
    inCombat(scenario, state, unit) &&
    !unitGrants(scenario, state, unit).cannotMove,
  use: (ctx, unit) => {
    stateOf(ctx.s, unit.owner).carving = unit.id;
    layTurn(ctx, unit, unit, CARVING, 'Carve a Path');
    // Its Core move of the phase: a D3 for each enemy unit it passes across, and it leaves combat.
    ctx.s.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'normal',
      allowance: moveDistance(ctx, unit),
      dice: [],
      leaveCombat: true,
      crossDamage: 'Carve a Path',
    });
  },
});
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  const id = readState(s, player).carving;
  if (!id || s.stack.some((f) => f.t === 'place' && f.unit === id)) return;
  delete stateOf(s, player).carving;
  s.effects = (s.effects ?? []).filter((e) => !(e.id === CARVING && e.targetUnit === id));
  const unit = s.units[id]!;
  unit.moved ??= 'normal';
  if (unit.status === 'battlefield') addMomentum(ctx, unit, 2, 'Carve a Path');
});

// ─── IJ6: Ironskull's Boyz and Morgok's Krushas ───────────────────────────────────

export const DEAD_ARD_ID = 'e848-94c5-1e49-8a4d';
export const IN_THEIR_ELEMENT_ID = '11d6-76d4-3745-26b0';

passive(DEAD_ARD_ID, "Dead 'Ard", {
  defenceModifiers: () => [{ stat: 'wound', value: -1, source: "Dead 'Ard" }],
});

passive(IN_THEIR_ELEMENT_ID, 'In Their Element', {
  effectModifiers: (eff, { attacker }) =>
    attacker.id === eff.targetUnit ? [{ stat: 'wound', value: 1, source: 'In Their Element' }] : [],
});
HOOKS.afterAction.push((ctx, player) => {
  const { scenario, s } = ctx;
  for (const unit of carriers(scenario, s, player, IN_THEIR_ELEMENT_ID)) {
    if (s.effects?.some((e) => e.id === IN_THEIR_ELEMENT_ID && e.targetUnit === unit.id)) continue;
    const slew = ctx.events.some(
      (e) =>
        e.t === 'damage' &&
        e.destroyed &&
        e.source === `${unit.name} (fight)` &&
        s.units[e.unit]!.owner !== player &&
        has(scenario, s.units[e.unit]!, MONSTER),
    );
    if (!slew) continue;
    lay(ctx, unit, unit.id, IN_THEIR_ELEMENT_ID, 'In Their Element', 'battle');
    note(ctx, `In Their Element: ${unit.name} has +1 to wound for the rest of the battle.`);
  }
});
