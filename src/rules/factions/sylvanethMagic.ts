/**
 * The Sylvaneth spells, prayers, summons and abilities about magic and overgrown tokens (SY3),
 * outside the built-in list. Hand-written from data/factions/sylvaneth.json and keyed by BSData
 * id; readings from I817 in docs/RULES-DECISIONS.md.
 */
import { registerAbility } from '../../engine/abilities/effects.js';
import { wizardLevelOf } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { rollD3 } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage, modelRoom, returnPosition } from '../../engine/damage.js';
import {
  giveOvergrownToken,
  inCreepingOvergrowth,
  isAwakenedWyldwood,
  overgrownTokenIds,
  terrainFeatures,
} from '../../engine/overgrowth.js';
import { hasKeyword, profileOf, unitWhollyWithin } from '../../engine/query.js';
import { terrainFocusProfileId } from '../../engine/scenario.js';
import type {
  ActiveEffect,
  GameState,
  PackChoiceFrame,
  PlayerId,
  Scenario,
  UnitState,
} from '../../engine/types.js';
import {
  addPowers,
  carries,
  isArmyUnit,
  isSylvaneth,
  layEffect,
  markBattle,
  markTurn,
  note,
} from './sylvanethActivated.js';
import { askFeature, featuresNear } from './sylvanethMoves.js';

export const REGENESIS_ID = '4b21-6a1c-2faf-d1a3';
export const VERDIAN_CROWN_ID = '43d-79ea-b852-4898';
export const PROTECTION_ID = 'b3f2-fbf6-5483-7d40';
export const HANDS_ID = '95a7-7f72-7aee-d38c';
export const JADE_ABJURATION_ID = '785b-fba3-5f14-325b';
export const ARCANE_OSMOSIS_ID = '36d9-3025-a8eb-ff1f';
export const MYSTIFLIES_ID = '5a9b-9618-4c4a-ffde';
export const SUMMON_GLADEWYRM_ID = '1c26-1011-7945-e83b';
export const SUMMON_SPITESWARM_ID = 'd13f-a446-86b8-7e66';
export const SUMMON_SKULLROOT_ID = '7395-d2db-354b-7576';

const DRYADS = 'ccce-ab0c-7c1-bbc2';
/** Verdian Crown and Hands Of The Everqueen: how far the terrain feature may be. */
const LADY_REACH = 18;

// ─── Regenesis (Grove Guardian) ───────────────────────────────────────────────────

/** "A non-Hero Revenant Infantry or Dryads unit": it gets slain models back, others heal. */
const regrows = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).warscrollId === DRYADS ||
  (hasKeyword(scenario, unit, 'REVENANT') &&
    hasKeyword(scenario, unit, 'INFANTRY') &&
    !hasKeyword(scenario, unit, 'HERO'));

function regenesis(ctx: Ctx, unit: UnitState, target: UnitState): void {
  if (!regrows(ctx.scenario, target)) {
    healUnit(ctx, target, 3, 'Regenesis');
    return;
  }
  const n = rollD3(ctx, unit.owner, `Regenesis on ${target.name} (D3 models)`);
  const slain = target.models.flatMap((m, i) => (m.alive ? [] : [i]));
  let back = 0;
  for (const i of slain.slice(0, Math.min(n, modelRoom(target)))) {
    const at = returnPosition(ctx.scenario, ctx.s, target, i);
    if (!at) break;
    Object.assign(target.models[i]!, at, { alive: true });
    back++;
  }
  note(ctx, `Regenesis: ${back} slain model${back === 1 ? '' : 's'} back in ${target.name}.`);
}

registerAbility({
  id: REGENESIS_ID,
  name: 'Regenesis',
  kind: 'prayer',
  bsdata: true,
  chantingValue: 4,
  highChantThreshold: 6,
  highChantSecondTarget: true,
  target: {
    side: 'friendly',
    range: 12,
    whollyWithin: true,
    keywords: ['SYLVANETH'],
    allowCreepingOvergrowth: true,
  },
  resolve: ({ ctx, unit, target, secondTarget, roll }) => {
    if (target) regenesis(ctx, unit, target);
    if ((roll ?? 0) >= 6 && secondTarget && secondTarget.id !== target?.id) {
      regenesis(ctx, unit, secondTarget);
    }
  },
});

// ─── The Lady of Vines: Protection, Verdian Crown and Hands Of The Everqueen ──────

registerAbility({
  id: PROTECTION_ID,
  name: 'Protection Of The Everqueen',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  castingRollBonus: (caster, scenario, state) =>
    inCreepingOvergrowth(scenario, state, caster, caster.owner, true) ? 1 : 0,
  resolve: ({ ctx, unit }) => {
    layEffect(ctx, PROTECTION_ID, 'Protection Of The Everqueen', unit, unit, 'startOfNextTurn');
    note(
      ctx,
      `Protection Of The Everqueen: Ward (5+) for friendly Sylvaneth units wholly within 12" of ${unit.name}.`,
    );
  },
  effectAuraGrants: (eff, unit, scenario, state) => {
    if (unit.owner !== eff.owner || unit.status !== 'battlefield') return {};
    if (!isArmyUnit(scenario, unit) && !unit.isManifestation) return {};
    if (!isSylvaneth(scenario, unit)) return {};
    const lady = state.units[eff.sourceUnit];
    if (lady?.status !== 'battlefield') return {};
    return lady.id === unit.id || unitWhollyWithin(scenario, lady, unit, 12) ? { ward: 5 } : {};
  },
});

const crownFeatures = (scenario: Scenario, state: GameState, unit: UnitState) => {
  const tokens = overgrownTokenIds(scenario, state, unit.owner);
  return featuresNear(scenario, state, unit, LADY_REACH).filter(
    (f) => !tokens.includes(f.feature.id),
  );
};

const handsFeatures = (scenario: Scenario, state: GameState, unit: UnitState) => {
  const tokens = overgrownTokenIds(scenario, state, unit.owner);
  return featuresNear(scenario, state, unit, LADY_REACH).filter((f) =>
    tokens.includes(f.feature.id),
  );
};

/** The terrain feature a spell is measured from, as a unit of `owner`'s side. */
function terrainFocus(
  scenario: Scenario,
  state: GameState,
  owner: PlayerId,
  featureId: string,
): UnitState | null {
  const feature = terrainFeatures(scenario, state).find((f) => f.id === featureId);
  if (!feature) return null;
  if (feature.unit) return { ...feature.unit, owner };
  const t = scenario.battlefield.terrain.find((f) => f.id === featureId)!;
  const profileId = terrainFocusProfileId(featureId);
  if (!scenario.profiles[profileId]) return null;
  return {
    id: profileId,
    owner,
    profileId,
    name: t.name,
    armyIndex: -1,
    models: [{ x: t.centre[0], y: t.centre[1], rot: 0, alive: true }],
    damage: 0,
    status: 'battlefield',
    moved: null,
    charged: false,
    shot: false,
    fought: false,
  };
}

registerAbility({
  id: HANDS_ID,
  name: 'Hands Of The Everqueen',
  kind: 'activated',
  bsdata: true,
  effectSpellFocus: (_scenario, _state, caster, eff) => caster.id === eff.targetUnit,
  effectSpellFocusFrom: (eff: ActiveEffect, scenario, state) =>
    terrainFocus(scenario, state, eff.owner, String(eff.data?.feature)),
  effectSpellFocusNotSummons: true,
});
registerAbility({ id: VERDIAN_CROWN_ID, name: 'Verdian Crown', kind: 'activated', bsdata: true });

// ─── Treelord Ancient (Scourge of Aqshy): Jade Abjuration and Arcane Osmosis ─────

registerAbility({
  id: JADE_ABJURATION_ID,
  name: 'Jade Abjuration',
  kind: 'spell',
  bsdata: true,
  castingValue: 7,
  target: {
    side: 'friendly',
    range: 12,
    whollyWithin: true,
    allowFactionTerrain: true,
    filter: (scenario, _state, source, target) =>
      target.id === source.id || isAwakenedWyldwood(scenario, target),
  },
  resolve: ({ ctx, unit, target }) => {
    if (!target) return;
    layEffect(ctx, JADE_ABJURATION_ID, 'Jade Abjuration', unit, target, 'startOfNextTurn');
    note(
      ctx,
      `Jade Abjuration: units within 6" of ${target.name} ignore enemy spells until your next turn.`,
    );
  },
  effectSpellShield: 6,
});

registerAbility({
  id: ARCANE_OSMOSIS_ID,
  name: 'Arcane Osmosis',
  kind: 'activated',
  bsdata: true,
  effectGrants: () => ({
    castingRollD3: 'Arcane Osmosis',
    cannotMove: true,
    cannotCharge: true,
    cannotBeSetUpElsewhere: true,
  }),
  effectPreventsPileIn: true,
});

addPowers([
  {
    id: ARCANE_OSMOSIS_ID,
    name: 'Arcane Osmosis',
    window: 'yourHero',
    once: 'turn',
    noTarget: true,
    targets: (_scenario, _state, unit) => [unit],
    use: (ctx, unit) => {
      layEffect(ctx, ARCANE_OSMOSIS_ID, 'Arcane Osmosis', unit, unit, 'turn');
      note(
        ctx,
        `Arcane Osmosis: +D3 to ${unit.name}'s casting rolls this turn, and it cannot move.`,
      );
    },
  },
  {
    id: VERDIAN_CROWN_ID,
    name: 'Verdian Crown',
    window: 'anyHero',
    once: 'battle',
    noTarget: true,
    asksFirst: true,
    targets: (scenario, state, unit) =>
      crownFeatures(scenario, state, unit).length > 0 ? [unit] : [],
    use: (ctx, unit) =>
      askFeature(
        ctx,
        VERDIAN_CROWN_ID,
        'Verdian Crown',
        'Pick a terrain feature without your overgrown token: it is given one.',
        unit,
        crownFeatures(ctx.scenario, ctx.s, unit),
      ),
  },
  {
    id: HANDS_ID,
    name: 'Hands Of The Everqueen',
    window: 'anyHero',
    once: 'turn',
    noTarget: true,
    asksFirst: true,
    targets: (scenario, state, unit) =>
      handsFeatures(scenario, state, unit).length > 0 ? [unit] : [],
    use: (ctx, unit) =>
      askFeature(
        ctx,
        HANDS_ID,
        'Hands Of The Everqueen',
        `Pick a terrain feature with your overgrown token: ${unit.name}'s next spell this phase, if it is not a Summon, can be measured from it.`,
        unit,
        handsFeatures(ctx.scenario, ctx.s, unit),
      ),
  },
]);

/** Answers this file's questions; true when `frame` was one of them. */
export function magicOnChoice(ctx: Ctx, frame: PackChoiceFrame, ids: string[]): boolean {
  const { scenario, s } = ctx;
  if (frame.key !== VERDIAN_CROWN_ID && frame.key !== HANDS_ID) return false;
  const unit = s.units[String(frame.data?.unit ?? '')];
  const feature = terrainFeatures(scenario, s).find((f) => f.id === ids[0]);
  if (!unit || !feature) return true;
  if (frame.key === VERDIAN_CROWN_ID) {
    markBattle(s, frame.player, VERDIAN_CROWN_ID);
    giveOvergrownToken(s, frame.player, feature.id);
    note(ctx, `Verdian Crown: ${feature.name} has an overgrown token.`);
  } else {
    markTurn(s, frame.player, HANDS_ID);
    layEffect(ctx, HANDS_ID, 'Hands Of The Everqueen', unit, unit, 'phase', {
      feature: feature.id,
    });
    note(
      ctx,
      `Hands Of The Everqueen: ${unit.name}'s next spell can be measured from ${feature.name}.`,
    );
  }
  return true;
}

// ─── Dancing Mystiflies (artefact of power) ───────────────────────────────────────

registerAbility({
  id: MYSTIFLIES_ID,
  name: 'Dancing Mystiflies',
  kind: 'activated',
  bsdata: true,
  // One more unbind than its power level gives; as Wizard (1) when it is no Wizard.
  unbindLevel: (unit, scenario) =>
    Math.max(
      0,
      wizardLevelOf(scenario, unit) + (unit.powerLevelBonus ?? 0) - (unit.powerLevelPenalty ?? 0),
    ) + 1,
});

/** After each action: spells its bearer unbound whose caster is in the creeping overgrowth. */
export function mystifliesUnbind(ctx: Ctx, player: PlayerId): void {
  const { scenario, s } = ctx;
  for (const e of [...ctx.events]) {
    if (e.t !== 'unbind' || !e.unbound) continue;
    const bearer = s.units[e.unit];
    const caster = s.units[e.caster];
    if (!bearer || !caster || bearer.owner !== player || caster.owner === player) continue;
    if (!carries(scenario, bearer, MYSTIFLIES_ID)) continue;
    if (!inCreepingOvergrowth(scenario, s, caster, player)) continue;
    const amount = Math.min(6, e.total - e.castTotal);
    note(ctx, `Dancing Mystiflies: ${amount} mortal damage to ${caster.name}.`);
    inflictMortalDamage(ctx, caster, amount, 'Dancing Mystiflies', { immediate: true });
  }
}

// ─── Manifestations of the Deepwood ───────────────────────────────────────────────

for (const [id, name, warscroll, gap] of [
  [SUMMON_GLADEWYRM_ID, 'Summon Gladewyrm', 'e02f-38d3-f495-6509', 9],
  [SUMMON_SPITESWARM_ID, 'Summon Spiteswarm Hive', 'e068-6ce6-9de4-be7e', 0],
  [SUMMON_SKULLROOT_ID, 'Summon Vengeful Skullroot', '84dc-2eda-87f2-5b53', 9],
] as const) {
  registerAbility({
    id,
    name,
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    canUse: (scenario, _state, caster) => isSylvaneth(scenario, caster),
    summonWarscrollId: warscroll,
    summonRange: 12,
    summonMinEnemyGap: gap,
  });
}
