import { applyMortalDamage, healUnit } from '../damage.js';
import { d6s, rollD3 } from '../ctx.js';
import {
  aliveCount,
  hasKeyword,
  unitCentre,
  unitFootprints,
  unitsOf,
  unitsWithin,
} from '../query.js';
import { inCreepingOvergrowth } from '../overgrowth.js';
import { addEffect, legalTargetsForSpec, registerAbility } from './effects.js';
import type { AbilityDefinition, AbilityTargetSpec } from './types.js';
import type { Scenario, GameState, UnitState } from '../types.js';

function pickUpToThreeTargets(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  spec: AbilityTargetSpec,
  primary?: UnitState,
  secondary?: UnitState,
): UnitState[] {
  const legal = legalTargetsForSpec(scenario, state, caster, spec);
  const picked: UnitState[] = [];
  if (primary && legal.some((u) => u.id === primary.id)) picked.push(primary);
  if (
    secondary &&
    legal.some((u) => u.id === secondary.id) &&
    !picked.some((u) => u.id === secondary.id)
  ) {
    picked.push(secondary);
  }
  const c = unitCentre(caster);
  const rest = legal
    .filter((u) => !picked.some((p) => p.id === u.id))
    .sort((a, b) => {
      const ca = unitCentre(a);
      const cb = unitCentre(b);
      return Math.hypot(ca.x - c.x, ca.y - c.y) - Math.hypot(cb.x - c.x, cb.y - c.y);
    });
  for (const u of rest) {
    if (picked.length >= 3) break;
    picked.push(u);
  }
  return picked;
}

export const LORE_ABILITIES: AbilityDefinition[] = [
  // ─── Lore of the Deepwood (Sylvaneth Spells) ────────────────────────────────
  {
    id: '97df-e136-9fb4-5aca',
    name: 'Jade Thorns',
    kind: 'spell',
    bsdata: true,
    castingValue: 6,
    unlimited: true,
    target: {
      side: 'friendly',
      range: 12,
      whollyWithin: true,
      keywords: ['SYLVANETH'],
    },
    resolve: ({ ctx, unit, target }) => {
      if (!target) return;
      addEffect(ctx.s, {
        id: '97df-e136-9fb4-5aca',
        name: 'Jade Thorns',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'turn',
      });
    },
    effectModifiers: (eff, sit) => {
      if (eff.targetUnit !== sit.attacker.id || sit.mode !== 'fight') return [];
      return [{ stat: 'wound', value: 1, source: 'Jade Thorns', appliesToCompanion: true }];
    },
  },
  {
    id: '4ea1-b08a-3684-8d35',
    name: 'Zephyrspite Rush',
    kind: 'spell',
    bsdata: true,
    castingValue: 6,
    target: {
      side: 'friendly',
      range: 12,
      whollyWithin: true,
      keywords: ['SYLVANETH'],
    },
    resolve: ({ ctx, unit, target }) => {
      if (!target) return;
      addEffect(ctx.s, {
        id: '4ea1-b08a-3684-8d35',
        name: 'Zephyrspite Rush',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'turn',
      });
    },
    effectGrants: () => ({ runAndCharge: true }),
  },
  {
    id: '77cf-59bd-fc8e-f6c7',
    name: 'Grasping Roots',
    kind: 'spell',
    bsdata: true,
    castingValue: 5,
    target: {
      side: 'enemy',
      range: 18,
    },
    resolve: ({ ctx, unit, target }) => {
      if (!target) return;
      addEffect(ctx.s, {
        id: '77cf-59bd-fc8e-f6c7',
        name: 'Grasping Roots',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
    },
    effectGrants: () => ({ cannotRun: true, chargeRollModifier: -1 }),
  },

  // ─── Lore of the Spirit-Song (Sylvaneth Prayers) ────────────────────────────
  {
    id: 'a865-102f-ce95-480c',
    name: 'Song Of The Lost',
    kind: 'prayer',
    bsdata: true,
    chantingValue: 4,
    highChantThreshold: 8,
    unlimited: true,
    target: {
      side: 'friendly',
      range: 12,
      whollyWithin: true,
      keywords: ['SYLVANETH'],
      allowCreepingOvergrowth: true,
    },
    resolve: ({ ctx, unit, target, roll, choice }) => {
      if (!target) return;
      const high = (roll ?? 0) >= 8;
      const isMonster = hasKeyword(ctx.scenario, target, 'MONSTER');
      const useIgnoreSaveMods =
        high && (choice === 'ignoreSaveMods' || (!choice && target.damage === 0 && !isMonster));
      addEffect(ctx.s, {
        id: 'a865-102f-ce95-480c',
        name: 'Song Of The Lost',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
        data: { ignoreSaveModifiers: useIgnoreSaveMods },
      });
      if (high) {
        const useHeal =
          choice === 'heal' || (choice !== 'ignoreSaveMods' && (target.damage > 0 || isMonster));
        if (useHeal) {
          healUnit(ctx, target, 3, 'Song Of The Lost');
        }
      }
    },
    effectModifiers: (eff, sit) => {
      if (eff.targetUnit !== sit.target.id) return [];
      return [{ stat: 'wound', value: -1, source: 'Song Of The Lost' }];
    },
    effectGrants: (eff, u, scenario) =>
      eff.data?.ignoreSaveModifiers && !hasKeyword(scenario, u, 'MONSTER')
        ? { ignoreSaveModifiers: true }
        : {},
  },
  {
    id: '4c37-4bd5-f9d5-170a',
    name: 'Song Of Dread',
    kind: 'prayer',
    bsdata: true,
    chantingValue: 4,
    highChantThreshold: 8,
    target: {
      side: 'enemy',
      range: 18,
      allowCreepingOvergrowth: true,
      // "an enemy unit that is wholly within the creeping overgrowth or ... within 18""
      creepingOvergrowthWholly: true,
    },
    resolve: ({ ctx, unit, target, secondTarget, roll }) => {
      if (!target) return;
      addEffect(ctx.s, {
        id: '4c37-4bd5-f9d5-170a',
        name: 'Song Of Dread',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
      if ((roll ?? 0) >= 8 && secondTarget && secondTarget.id !== target.id) {
        addEffect(ctx.s, {
          id: '4c37-4bd5-f9d5-170a',
          name: 'Song Of Dread',
          sourceUnit: unit.id,
          targetUnit: secondTarget.id,
          owner: unit.owner,
          expires: 'startOfNextTurn',
        });
      }
    },
    triggerWindow: 'afterMove',
    onTrigger: (eff, ctx, payload) => {
      if (
        !payload.unit ||
        payload.unit.id !== eff.targetUnit ||
        payload.unit.status !== 'battlefield'
      ) {
        return;
      }
      if (inCreepingOvergrowth(ctx.scenario, ctx.s, payload.unit, eff.owner, false)) {
        const d3 = rollD3(ctx, eff.owner, 'Song Of Dread damage');
        applyMortalDamage(ctx, payload.unit, d3, 'Song Of Dread');
      }
    },
  },
  {
    id: '1b5b-a2e8-6dd3-17fb',
    name: 'Song Of War',
    kind: 'prayer',
    bsdata: true,
    chantingValue: 5,
    highChantThreshold: 10,
    target: {
      side: 'friendly',
      range: 12,
      whollyWithin: true,
      keywords: ['SYLVANETH'],
      allowCreepingOvergrowth: true,
    },
    resolve: ({ ctx, unit, target, secondTarget, roll }) => {
      if (!target) return;
      addEffect(ctx.s, {
        id: '1b5b-a2e8-6dd3-17fb',
        name: 'Song Of War',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
      if ((roll ?? 0) >= 10 && secondTarget && secondTarget.id !== target.id) {
        addEffect(ctx.s, {
          id: '1b5b-a2e8-6dd3-17fb',
          name: 'Song Of War',
          sourceUnit: unit.id,
          targetUnit: secondTarget.id,
          owner: unit.owner,
          expires: 'startOfNextTurn',
        });
      }
    },
    effectModifiers: (eff, sit) => {
      if (eff.targetUnit !== sit.attacker.id || sit.mode !== 'fight') return [];
      return [{ stat: 'rend', value: 1, source: 'Song Of War' }];
    },
  },

  // ─── Lore of Celestial Manipulation (Seraphon Spells) ───────────────────────
  {
    id: '78d-5a7e-a6c9-7674',
    name: "Comet's Call",
    kind: 'spell',
    bsdata: true,
    castingValue: 7,
    target: {
      side: 'enemy',
      range: 18,
    },
    resolve: ({ ctx, unit, target }) => {
      if (!target) return;
      const n = aliveCount(target);
      if (n <= 0) return;
      const dice = d6s(ctx, n);
      ctx.events.push({
        t: 'roll',
        player: unit.owner,
        label: "Comet's Call",
        dice,
      });
      const mortal = dice.filter((d) => d >= 5).length;
      if (mortal > 0) {
        applyMortalDamage(ctx, target, mortal, "Comet's Call");
      }
    },
  },
  {
    id: 'e0c2-6f59-3b19-9e51',
    name: 'Mystical Unforging',
    kind: 'spell',
    bsdata: true,
    castingValue: 6,
    unlimited: true,
    target: {
      side: 'enemy',
      range: 12,
    },
    resolve: ({ ctx, unit, target }) => {
      if (!target) return;
      addEffect(ctx.s, {
        id: 'e0c2-6f59-3b19-9e51',
        name: 'Mystical Unforging',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
    },
    effectModifiers: (eff, sit) => {
      if (eff.targetUnit !== sit.attacker.id) return [];
      return [{ stat: 'rend', value: -1, source: 'Mystical Unforging' }];
    },
  },
  {
    id: '6086-ce9b-38be-28b2',
    name: 'Speed of Huanchi',
    kind: 'spell',
    bsdata: true,
    castingValue: 6,
    target: {
      side: 'friendly',
      range: 12,
      whollyWithin: true,
      keywords: ['SERAPHON'],
    },
    resolve: ({ ctx, unit, target }) => {
      if (!target) return;
      addEffect(ctx.s, {
        id: '6086-ce9b-38be-28b2',
        name: 'Speed of Huanchi',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'startOfNextTurn',
      });
    },
    effectGrants: () => ({ runAndShoot: true, runAndCharge: true }),
  },

  // ─── Aetherwrought Machineries (Manifestation Summons) ──────────────────────
  {
    id: '678b-96e1-66bb-1de8',
    name: 'Summon Aethervoid Pendulum',
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    summonWarscrollId: 'fcb6-ae80-2e58-aadb',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },
  {
    id: 'c402-d205-c59f-e84b',
    name: 'Summon Chronomantic Cogs',
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    summonWarscrollId: '1aba-bc38-e988-d79f',
    summonRange: 12,
    summonMinEnemyGap: 0,
  },
  {
    id: 'd4da-e543-192d-84ae',
    name: 'Summon Quicksilver Swords',
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    summonWarscrollId: '8cde-fafe-2b2a-ced5',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },

  // ─── Primal Energy and Krondspine Incarnate (Manifestation Summons, DK16) ─────
  {
    id: 'be33-a164-e7f7-918c',
    name: 'Summon Burning Head',
    kind: 'summon',
    bsdata: true,
    castingValue: 5,
    summonWarscrollId: 'e1cc-64dc-f765-b9cc',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },
  {
    id: '3287-7355-d3c6-3f71',
    name: 'Summon Emerald Lifeswarm',
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    summonWarscrollId: '3071-fc11-4eb8-bbcc',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },
  {
    id: '5c89-2809-149c-7e83',
    name: "Summon Ravenak's Gnashing Jaws",
    kind: 'summon',
    bsdata: true,
    castingValue: 7,
    summonWarscrollId: '41c4-2f6a-0d3c-a23e',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },
  {
    id: 'c684-4dbe-dd58-981c',
    name: 'Summon Krondspine Incarnate of Ghur',
    kind: 'summon',
    bsdata: true,
    castingValue: 8,
    summonWarscrollId: '4ba0-e87-36e0-db58',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },

  // ─── Twilit Sorceries (Manifestation Summons, DK16b) ─────────────────────────
  {
    id: '477a-4ba9-95b1-5921',
    name: 'Summon Geminids of Uhl-Gysh',
    kind: 'summon',
    bsdata: true,
    castingValue: 7,
    summonWarscrollId: 'd420-1699-5ad9-1956',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },
  {
    id: 'c32f-88f8-b295-6f92',
    name: 'Summon Prismatic Palisade',
    kind: 'summon',
    bsdata: true,
    castingValue: 7,
    summonWarscrollId: '015a-4e4f-322f-ccff',
    summonRange: 18,
    summonMinEnemyGap: 0,
  },
  {
    id: '9a62-87d2-eda2-388b',
    name: 'Summon Umbral Spellportal',
    kind: 'summon',
    bsdata: true,
    castingValue: 7,
    summonWarscrollId: '0552-183c-1b2a-d117',
    summonRange: 18,
    summonMinEnemyGap: 0,
  },
  // Forbidden Power (DK16c).
  {
    id: 'fa9f-9111-a3e2-cdcd',
    name: 'Summon Horrorghast',
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    summonWarscrollId: 'f935-2383-94ba-3be2',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },
  {
    id: 'eba-b6d2-203a-8ba3',
    name: 'Summon Lauchon the Soulseeker',
    kind: 'summon',
    bsdata: true,
    castingValue: 7,
    summonWarscrollId: 'a26b-cd08-8f9d-90b0',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },
  {
    id: 'da-661d-5e6c-46dc',
    name: 'Summon Shards of Valagharr',
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    summonWarscrollId: '94f6-4321-fd80-f20e',
    summonRange: 18,
    summonMinEnemyGap: 0,
  },
  {
    id: 'c400-fd73-7e04-eade',
    name: 'Summon Soulscream Bridge',
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    summonWarscrollId: '523f-bd78-e418-9922',
    summonRange: 18,
    summonMinEnemyGap: 0,
  },

  // ─── Morbid Conjuration (Manifestation Summons) ─────────────────────────────
  {
    id: '1b29-60f4-48d2-a6bb',
    name: 'Summon Purple Sun of Shyish',
    kind: 'summon',
    bsdata: true,
    castingValue: 8,
    summonWarscrollId: 'e7a5-e611-4c13-22d0',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },
  {
    id: '1f2c-ca29-2c5b-24ba',
    name: 'Summon Malevolent Maelstrom',
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    summonWarscrollId: 'e699-49b7-d2b8-d5fc',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },
  {
    id: 'ee70-f212-c079-a752',
    name: 'Summon Soulsnare Shackles',
    kind: 'summon',
    bsdata: true,
    castingValue: 6,
    summonWarscrollId: 'dee3-92a0-27e7-252a',
    summonRange: 18,
    summonMinEnemyGap: 0,
  },
  {
    id: '36e0-4b94-aeb-67ac',
    name: 'Summon Suffocating Gravetide',
    kind: 'summon',
    bsdata: true,
    castingValue: 8,
    summonWarscrollId: '1885-a1aa-bf5d-6d0d',
    summonRange: 12,
    summonMinEnemyGap: 9,
  },

  // ─── Warscroll Spells (Sylvaneth & Seraphon Wizards) ────────────────────────
  {
    id: 'b4bf-ef71-9dfe-e837',
    name: 'Metamorphosis',
    kind: 'spell',
    bsdata: true,
    castingValue: 7,
    target: {
      side: 'enemy',
      range: 12,
    },
    resolve: ({ ctx, unit, target }) => {
      if (!target) return;
      // "before removing any models": measure from the target as it stands now.
      const targetFps = unitFootprints(ctx.scenario, target);
      const nearbyEnemies = unitsOf(ctx.s, target.owner).filter(
        (e) => e.id !== target.id && unitsWithin(ctx.scenario, target, e, 6),
      );
      const raw = d6s(ctx, 2);
      const dice = [Math.ceil(raw[0]! / 2), Math.ceil(raw[1]! / 2)];
      const dmg = dice[0]! + dice[1]!;
      ctx.events.push({
        t: 'roll',
        player: unit.owner,
        label: 'Metamorphosis damage',
        dice,
      });
      // Fight Through the Pain applies to the main hit (owner, 2026-11-18); the follow-up runs
      // once the damage has been allocated and the target is known to be destroyed.
      applyMortalDamage(ctx, target, dmg, 'Metamorphosis', {
        followUp: {
          kind: 'metamorphosis',
          caster: unit.owner,
          anchor: targetFps,
          nearby: nearbyEnemies.map((e) => e.id),
        },
      });
    },
  },
  {
    id: 'a924-fd6e-9278-4d4c',
    name: 'Enrage The Spites',
    kind: 'spell',
    bsdata: true,
    castingValue: 7,
    target: {
      side: 'enemy',
      range: 12,
      allowCreepingOvergrowth: true,
    },
    // "Pick up to 3 enemy units" (owner, 2026-11-12): the caster picks 1 to 3 (`targets`);
    // without a list, the target and the nearest legal units up to 3.
    maxTargets: 3,
    resolve: ({ ctx, unit, target, secondTarget, targets: picked }) => {
      const targets =
        picked ??
        pickUpToThreeTargets(
          ctx.scenario,
          ctx.s,
          unit,
          { side: 'enemy', range: 12, allowCreepingOvergrowth: true },
          target,
          secondTarget,
        );
      for (const tgt of targets) {
        if (tgt.status !== 'battlefield') continue;
        const dmg = rollD3(ctx, unit.owner, 'Enrage The Spites damage');
        applyMortalDamage(ctx, tgt, dmg, 'Enrage The Spites');
      }
    },
  },
  {
    id: 'f7bf-5a9-2828-a74',
    name: 'Celestial Deliverance',
    kind: 'spell',
    bsdata: true,
    castingValue: 7,
    repeatSameUnit: true,
    target: {
      side: 'enemy',
      range: 18,
    },
    resolve: ({ ctx, unit, target, secondTarget }) => {
      const targets = pickUpToThreeTargets(
        ctx.scenario,
        ctx.s,
        unit,
        { side: 'enemy', range: 18 },
        target,
        secondTarget,
      );
      for (const tgt of targets) {
        if (tgt.status !== 'battlefield') continue;
        const dmg = rollD3(ctx, unit.owner, 'Celestial Deliverance damage');
        applyMortalDamage(ctx, tgt, dmg, 'Celestial Deliverance');
      }
    },
  },
  {
    id: '2209-9b15-d3f-15ed',
    name: 'Celestial Doom',
    kind: 'spell',
    bsdata: true,
    castingValue: 7,
    target: {
      side: 'enemy',
      range: 18,
    },
    resolve: ({ ctx, unit, target }) => {
      if (!target) return;
      addEffect(ctx.s, {
        id: '2209-9b15-d3f-15ed',
        name: 'Celestial Doom',
        sourceUnit: unit.id,
        targetUnit: target.id,
        owner: unit.owner,
        expires: 'turn',
      });
    },
    effectGrants: () => ({ disableWard: true }),
  },
];

for (const def of LORE_ABILITIES) {
  registerAbility(def);
}
