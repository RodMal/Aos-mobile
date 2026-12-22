/** Nighthaunt lores and manifestations (task NH7): the Underworlds and the Infernal Sorceries. */
import { registerAbility } from '../../engine/abilities/effects.js';
import type { AbilityDefinition } from '../../engine/abilities/types.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage } from '../../engine/damage.js';
import {
  enemiesWithin,
  footprintsWithin,
  modelFootprint,
  unitFootprints,
  unitsWithin,
} from '../../engine/query.js';
import type { PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { has, lay, note, plusAttacks } from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import { byPoints } from './nighthaunt.js';
import {
  activated,
  ANSWERS,
  ask,
  AURA,
  carriers,
  FIGHT_DONE,
  HOOKS,
  isNighthaunt,
  isWizard,
  layTurn,
  nighthauntUnits,
  NIGHTHAUNT_PACK_ID,
  passive,
  readState,
  stateOf,
} from './nighthauntCore.js';
import { moveNow } from './nighthauntHeroes.js';

/** "Pick a friendly Nighthaunt Wizard to cast this spell." */
const byNighthaunt: AbilityDefinition['canUse'] = (scenario, _state, unit) =>
  isNighthaunt(scenario, unit) && isWizard(scenario, unit);

// ─── Lore of the Underworlds ──────────────────────────────────────────────────────

export const FELL_BLADES_ID = '304-da2-5490-bc0d';
export const WRENCH_SOULS_ID = 'd1e3-4be0-e6ae-c935';
export const CHAINS_OF_DEATH_ID = '5b6a-4854-9dab-aca2';

const FELL_WOUND = part(FELL_BLADES_ID, 'save', 'Fell Blades', {
  effectModifiers: (eff, sit) =>
    sit.target.id === eff.targetUnit ? [{ stat: 'save', value: -1, source: 'Fell Blades' }] : [],
});

registerAbility({
  id: FELL_BLADES_ID,
  name: 'Fell Blades',
  kind: 'spell',
  bsdata: true,
  unlimited: true,
  castingValue: 6,
  canUse: byNighthaunt,
  target: {
    side: 'friendly',
    range: AURA,
    whollyWithin: true,
    filter: (scenario, _state, _source, target) => isNighthaunt(scenario, target),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    lay(ctx, unit, target.id, FELL_BLADES_ID, 'Fell Blades', 'startOfNextTurn');
    note(ctx, `Fell Blades: an enemy unit that ${target.name} fights alone has -1 to saves after.`);
  },
});
FIGHT_DONE.push((ctx, player, unit, fight) => {
  const { s } = ctx;
  if (fight.targets.length !== 1) return;
  if (!s.effects?.some((e) => e.id === FELL_BLADES_ID && e.targetUnit === unit.id)) return;
  const enemy = s.units[fight.targets[0]!];
  if (enemy?.status !== 'battlefield' || enemy.owner === player) return;
  layTurn(ctx, unit, enemy, FELL_WOUND, 'Fell Blades');
  note(ctx, `Fell Blades: -1 to save rolls for ${enemy.name} this turn.`);
});

registerAbility({
  id: WRENCH_SOULS_ID,
  name: 'Wrench Souls',
  kind: 'spell',
  bsdata: true,
  castingValue: 6,
  canUse: byNighthaunt,
  target: {
    side: 'friendly',
    range: AURA,
    whollyWithin: true,
    filter: (scenario, _state, _source, target) =>
      isNighthaunt(scenario, target) &&
      has(scenario, target, 'INFANTRY') &&
      !has(scenario, target, 'HERO'),
  },
  resolve: ({ ctx, target }) => {
    if (target) moveNow(ctx, target);
  },
});

registerAbility({
  id: CHAINS_OF_DEATH_ID,
  name: 'Chains of Death',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  canUse: byNighthaunt,
  target: { side: 'enemy', range: 18, keywords: ['HERO'] },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    layTurn(ctx, unit, target, CHAINS_OF_DEATH_ID, 'Chains of Death');
    note(ctx, `Chains of Death: ${target.name} has Strike-last this turn.`);
  },
  effectGrants: (eff, u) => (u.id === eff.targetUnit ? { keywords: ['STRIKE-LAST'] } : {}),
});

// ─── Infernal Sorceries ───────────────────────────────────────────────────────────

export const TERMINEXUS_WARSCROLL = '68d8-b0b8-90b9-d60d';
export const REAPER_WARSCROLL = '8fe3-71b-c0fd-506b';
export const VAULT_WARSCROLL = '4225-5446-8a69-146b';
export const SUMMONS = [
  ['a55e-78c4-f919-4da7', 'Summon Mortalis Terminexus', TERMINEXUS_WARSCROLL, 18, 0],
  ['fdf9-753f-fa76-56f1', 'Summon Shyish Reaper', REAPER_WARSCROLL, 12, 9],
  ['394a-a98e-993e-958', 'Summon Vault of Souls', VAULT_WARSCROLL, 18, 0],
] as const;
for (const [id, name, warscroll, range, gap] of SUMMONS) {
  registerAbility({
    id,
    name,
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    canUse: byNighthaunt,
    summonWarscrollId: warscroll,
    summonRange: range,
    summonMinEnemyGap: gap,
  });
}

export const SOULREAPER_ID = 'f8ec-75b-4aa5-6c26';
export const KEEPER_ID = '1b08-cd77-eb24-4648';
export const SIPHON_ID = 'e9c3-54ad-5080-a0f5';
export const ERUPTION_ID = 'baa8-76f2-219a-5778';
const KEEPER_KEY = 'nhKeeper';
const MOST_SOULS = 6;

passive(SOULREAPER_ID, 'Soulreaper', {
  weaponFor: (unit, weapon) =>
    weapon.name === 'Almighty Reap' && unit.charged ? plusAttacks(weapon, 2) : weapon,
});

activated(
  {
    id: KEEPER_ID,
    name: 'Keeper of Mortality',
    phase: 'hero',
    turn: 'your',
    limit: 'unitTurn',
    targets: (sc, s, unit) =>
      byPoints(
        sc,
        nighthauntUnits(sc, s, unit.owner).filter((u) => unitsWithin(sc, unit, u, 3)),
      ),
    use: (ctx, unit, target) => {
      if (abilityRoll(ctx, unit.owner, 'Keeper of Mortality') < 2) return;
      ask(ctx, unit.owner, KEEPER_KEY, {
        title: 'Keeper of Mortality',
        prompt: `Pick the effect on ${target.name}.`,
        options: [
          { id: 'speed', label: '+1 to run rolls and charge rolls this turn' },
          { id: 'heal', label: 'Heal (3)' },
        ],
        min: 1,
        max: 1,
        defaults: [target.damage >= 2 ? 'heal' : 'speed'],
        data: { unit: unit.id, target: target.id },
      });
    },
  },
  {
    effectGrants: (eff, u) =>
      u.id === eff.targetUnit ? { runRollModifier: 1, chargeRollModifier: 1 } : {},
  },
);
ANSWERS.set(KEEPER_KEY, (ctx, _player, ids, data) => {
  const target = ctx.s.units[String(data['target'])]!;
  if (ids[0] === 'heal') healUnit(ctx, target, 3, 'Keeper of Mortality');
  else layTurn(ctx, ctx.s.units[String(data['unit'])]!, target, KEEPER_ID, 'Keeper of Mortality');
});

// The Vault of Souls: a soul point for each model slain within 12" of it, up to 6.

export const soulPoints = (vault: UnitState): number =>
  Number(vault.ext?.[NIGHTHAUNT_PACK_ID]?.['souls'] ?? 0);
const setSouls = (vault: UnitState, souls: number): void => {
  vault.ext = { ...vault.ext, [NIGHTHAUNT_PACK_ID]: { souls } };
};
passive(SIPHON_ID, 'Siphon Souls');

const alive = (unit: UnitState): string => unit.models.map((m) => (m.alive ? '1' : '0')).join('');

/** The models of `unit` that were alive in `before` and are slain now, within 12" of `vault`. */
function slainNear(sc: Scenario, unit: UnitState, before: string, vault: UnitState): number {
  const there = unitFootprints(sc, vault);
  return unit.models.filter(
    (m, i) =>
      before[i] === '1' && !m.alive && footprintsWithin([modelFootprint(sc, unit, i)], there, AURA),
  ).length;
}

function siphon(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  const vaults = carriers(scenario, s, player, SIPHON_ID);
  if (vaults.length === 0) {
    if (readState(s, player).living) delete stateOf(s, player).living;
    return;
  }
  const st = stateOf(s, player);
  const before = st.living;
  if (before) {
    for (const ev of ctx.events) {
      if (ev.t !== 'damage' || ev.slain === 0) continue;
      const unit = s.units[ev.unit];
      const was = before[ev.unit];
      if (!unit || !was || unit.isManifestation) continue;
      for (const vault of vaults) {
        const n = slainNear(scenario, unit, was, vault);
        if (n > 0) setSouls(vault, Math.min(MOST_SOULS, soulPoints(vault) + n));
      }
      before[ev.unit] = alive(unit);
    }
  }
  st.living = Object.fromEntries(
    s.unitOrder
      .map((id) => s.units[id]!)
      .filter((u) => u.status === 'battlefield' && !u.isManifestation)
      .map((u) => [u.id, alive(u)]),
  );
}
HOOKS.afterAction.push(siphon);

activated({
  id: ERUPTION_ID,
  name: 'Soul Eruption',
  phase: 'end',
  turn: 'any',
  limit: 'unitTurn',
  prompt: 'spend its 6 soul points: 6 dice for each enemy unit within 6", 1 mortal damage per 4+.',
  can: (sc, s, unit) =>
    soulPoints(unit) >= MOST_SOULS && enemiesWithin(sc, s, unit, MOST_SOULS).length > 0,
  use: (ctx, unit) => {
    setSouls(unit, 0);
    for (const enemy of enemiesWithin(ctx.scenario, ctx.s, unit, MOST_SOULS)) {
      const dice = d6s(ctx, MOST_SOULS);
      const label = `Soul Eruption on ${enemy.name}`;
      ctx.events.push({ t: 'roll', player: unit.owner, label, dice });
      const n = dice.filter((d) => d >= 4).length;
      if (n > 0) inflictMortalDamage(ctx, enemy, n, 'Soul Eruption');
    }
  },
});
