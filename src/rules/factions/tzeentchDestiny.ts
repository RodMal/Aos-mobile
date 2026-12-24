/**
 * Disciples of Tzeentch: Kairos Fateweaver's Master of Destiny and the Changeling's Arch-Deceiver
 * (DT6g), from data/factions/disciples-of-tzeentch.json. Readings are I1050 onward (docs/rulings).
 *
 * - Master of Destiny (632c-3ca6-184a-3150, Kairos Fateweaver), Passive, once per battle round:
 *   instead of a casting, unbinding, banishment, hit, wound or save roll for a visible friendly
 *   Disciples of Tzeentch unit wholly within 12", a 6 (a 9 for a 2D6 roll) that cannot be modified.
 *   The 2D6 rolls are roll reactions with a set value; the others are offered before the attacks are
 *   rolled (`SetRoll`), and count as used only once the roll is made.
 * - Arch-Deceiver (1c6b-97d0-ebea-f49c, the Changeling), Your Hero Phase: masked by illusion, it
 *   casts a spell measured from a model in a friendly Disciples of Tzeentch unit, which is treated
 *   as the caster by other abilities. Offered on that unit, one option for each spell.
 */
import { diceMean } from '../../data/profile.js';
import {
  abilitiesOf,
  addEffect,
  castPoint,
  effectiveWard,
  getAbility,
  registerAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { declareAbility, magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { weaponMods } from '../../engine/combat.js';
import { illegal, type Ctx } from '../../engine/ctx.js';
import {
  chooseCrit,
  expectedAttacks,
  pHit,
  pSave,
  pWardFail,
  pWound,
} from '../../engine/expected.js';
import type { EngineExtension } from '../../engine/extensions.js';
import {
  aliveCount,
  aliveIndices,
  isFactionTerrainUnit,
  profileOf,
  unitsOf,
  unitWhollyWithin,
} from '../../engine/query.js';
import type {
  Action,
  ActiveEffect,
  Allocation,
  AttackMode,
  Decision,
  Engine,
  GameState,
  PlayerId,
  ReactionOption,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import {
  ARCH_DECEIVER_ID,
  BOLT_OF_TZEENTCH_ID,
  DISCIPLES_OF_TZEENTCH_EXTENSION,
  DISCIPLES_OF_TZEENTCH_NPC,
  fatePoints,
  GATEWAY_DICE,
  INFERNAL_GATEWAY_ID,
  isArmyUnit,
  isTzeentch,
  markPhaseUsed,
  maskedUnits,
  MASTER_OF_DESTINY_ID,
  note,
  npcPoints,
  npcTakes,
  onWarscroll,
  ownMain,
  readState,
  seenBy,
  SHIELD_OF_FATE_ID,
  splitId,
  stateOf,
  TRANSFORMED_TO_SPAWN_ID,
  usedThisPhase,
  WHISPERS_OF_TREACHERY_ID,
} from './disciplesOfTzeentch.js';

export { ARCH_DECEIVER_ID, MASTER_OF_DESTINY_ID };

type RollKind = 'hit' | 'wound' | 'save';

// ─── Master of Destiny ────────────────────────────────────────────────────────────

/** "Wholly within 12\"", "a value of 9" for a 2D6 roll. */
export const DESTINY_RANGE = 12;
export const DESTINY_2D6 = 9;

/** Whether Kairos (`holder`) can engineer the outcome of a roll for `unit` now. */
export const canEngineer = (
  scenario: Scenario,
  state: GameState,
  holder: UnitState,
  unit: UnitState,
): boolean =>
  holder.status === 'battlefield' &&
  unit.status === 'battlefield' &&
  unit.owner === holder.owner &&
  readState(state, holder.owner).engineered?.[holder.id] !== state.round &&
  isTzeentch(scenario, unit) &&
  isArmyUnit(scenario, unit) &&
  (unit.id === holder.id || unitWhollyWithin(scenario, holder, unit, DESTINY_RANGE)) &&
  seenBy(scenario, state, holder, unit);

function engineer(ctx: Ctx, holder: UnitState, what: string): void {
  const st = stateOf(ctx.s, holder.owner);
  st.engineered = { ...st.engineered, [holder.id]: ctx.s.round };
  note(ctx, `Master of Destiny: ${holder.name} engineers the outcome, ${what}.`);
}

/** An effect that already replaces `caster`'s next casting roll (Scrolls of Sorcery). */
const rollReplaced = (state: GameState, caster: UnitState, abilityId: string): boolean =>
  (state.effects ?? []).some((e) => {
    if (e.targetUnit !== caster.id) return false;
    const def = getAbility(e.id);
    return (
      def?.effectFixedCast !== undefined ||
      (def?.effectDiceCast !== undefined && getAbility(abilityId)?.kind === 'spell')
    );
  });

registerAbility({
  id: MASTER_OF_DESTINY_ID,
  name: 'Master of Destiny',
  kind: 'passive',
  bsdata: true,
  rollReaction: {
    kinds: ['cast', 'unbind', 'banish'],
    offer: (scenario, state, holder, actor, abilityId) =>
      canEngineer(scenario, state, holder, actor) &&
      !(abilityId && rollReplaced(state, actor, abilityId)),
    fixedRoll: DESTINY_2D6,
    use: (ctx, holder, actor) => {
      engineer(ctx, holder, `a ${DESTINY_2D6} for ${actor.name}'s roll`);
      return 0;
    },
  },
  onSetRoll: (ctx, holder, kind) => engineer(ctx, holder, `a 6 for 1 ${kind} roll`),
});

/** The player's units with Master of Destiny on the battlefield. */
const fateweavers = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player).filter((u) => onWarscroll(scenario, u, MASTER_OF_DESTINY_ID));

/** One option for each roll of these attacks that can be engineered (`ability#kind:allocation`). */
function attackOptions(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  allocations: readonly Allocation[],
  kinds: readonly RollKind[],
): ReactionOption[] {
  const out: ReactionOption[] = [];
  const saving = kinds.includes('save');
  allocations.forEach((a, at) => {
    const target = state.units[a.target]!;
    const unit = saving ? target : attacker;
    if (saving && (isFactionTerrainUnit(scenario, target) || profileOf(scenario, target).save >= 7))
      return;
    const holder = fateweavers(scenario, state, unit.owner).find((k) =>
      canEngineer(scenario, state, k, unit),
    );
    const weapon = profileOf(scenario, attacker).weapons.find((w) => w.id === a.weaponId);
    if (!holder || !weapon) return;
    const split = allocations.some((b, i) => i !== at && b.weaponId === a.weaponId);
    for (const kind of kinds) {
      const what = { hit: 'to hit with', wound: 'to wound with', save: 'to save against' }[kind];
      out.push({
        ability: 'pack',
        abilityId: `${MASTER_OF_DESTINY_ID}#${kind}:${at}`,
        name: `Master of Destiny: a 6 ${what} ${weapon.name.trim()}${split ? ` (${target.name})` : ''}`,
        unit: holder.id,
        cost: 0,
      });
    }
  });
  return out;
}

const ownAttack = (
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  allocations: readonly Allocation[],
) => attackOptions(scenario, state, attacker, allocations, ['hit', 'wound']);
const enemyAttack = (
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  allocations: readonly Allocation[],
) => attackOptions(scenario, state, attacker, allocations, ['save']);

/** Sets a roll of the attacks waiting under the question. */
function useOnAttack(ctx: Ctx, action: Extract<Action, { t: 'ability' }>, way: string): void {
  const { scenario, s } = ctx;
  const i = s.stack.length - 2;
  const frame = s.stack[i];
  if (frame?.t !== 'resolve') illegal('Master of Destiny: there are no attacks to roll.');
  const attacker = s.units[frame.unit]!;
  const options = [
    ...ownAttack(scenario, s, attacker, frame.allocations),
    ...enemyAttack(scenario, s, attacker, frame.allocations),
  ];
  if (!options.some((o) => o.abilityId === action.abilityId && o.unit === action.unit)) {
    illegal('Master of Destiny cannot be used on that roll.');
  }
  const [kind, at] = way.split(':') as [RollKind, string];
  s.stack[i] = {
    ...frame,
    setRolls: [
      ...(frame.setRolls ?? []),
      { ability: MASTER_OF_DESTINY_ID, unit: action.unit, kind, at: Number(at) },
    ],
  };
}

/**
 * How much damage a 6 for that roll adds (hit, wound) or stops (save) on average, over rolling it:
 * what the computer goes by, and what decides whether the question is worth asking.
 */
export function engineerGain(
  scenario: Scenario,
  state: GameState,
  attackerId: string,
  mode: AttackMode,
  allocation: Allocation,
  kind: RollKind,
  extra: { allOutAttack?: boolean; allOutDefence?: boolean; coveringFire?: boolean } = {},
): number {
  const attacker = state.units[attackerId]!;
  const target = state.units[allocation.target]!;
  const weapon = profileOf(scenario, attacker).weapons.find((w) => w.id === allocation.weaponId);
  if (!weapon || target.status !== 'battlefield') return 0;
  const mods = weaponMods(scenario, state, attacker, target, weapon, mode, extra);
  const ward = effectiveWard(scenario, state, target) ?? null;
  const save = profileOf(scenario, target).save;
  const dmg = Math.max(0, diceMean(weapon.damage) + mods.damage) * pWardFail(ward);
  const pw = pWound(weapon.wound, mods.wound);
  const unsaved = 1 - pSave(save, Math.max(0, weapon.rend + mods.rend), mods.save);
  const wounded = unsaved * dmg;
  const crit = chooseCrit(weapon, mods, { save, ward });
  const critical = {
    none: pw * wounded,
    crit2Hits: 2 * pw * wounded,
    critAutoWound: wounded,
    critMortal: dmg,
  }[crit ?? 'none'];
  const pc = crit !== null || 6 + mods.hit >= weapon.hit ? 1 / 6 : 0;
  const ph = pHit(weapon.hit, mods.hit);
  const attacks = expectedAttacks(weapon, aliveCount(attacker), 0);
  if (kind === 'hit') return critical - (ph * pw * wounded + pc * critical);
  const hits = attacks * (ph + pc);
  if (kind === 'wound') return Math.min(1, hits) * (1 - pw) * wounded;
  return Math.min(1, hits * pw) * unsaved * dmg;
}

/** `engineerGain` of a Master of Destiny option for the attacks waiting under it, else null. */
export function destinyGain(
  scenario: Scenario,
  state: GameState,
  option: ReactionOption,
): number | null {
  const [id, way] = splitId(option.abilityId ?? '');
  const frame = state.stack[state.stack.length - 2];
  if (id !== MASTER_OF_DESTINY_ID || !way || frame?.t !== 'resolve') return null;
  const [kind, at] = way.split(':') as [RollKind, string];
  const allocation = frame.allocations[Number(at)];
  if (!allocation) return null;
  return engineerGain(scenario, state, frame.unit, frame.mode, allocation, kind, {
    allOutAttack: frame.allOutAttack,
    allOutDefence: frame.defended.includes(allocation.target),
    ...(frame.coveringFire ? { coveringFire: true } : {}),
  });
}

// ─── Arch-Deceiver ────────────────────────────────────────────────────────────────

registerAbility({
  id: ARCH_DECEIVER_ID,
  name: 'Arch-Deceiver',
  kind: 'activated',
  bsdata: true,
  effectCastsFromReserve: true,
});

/** The masked Changeling that can use Arch-Deceiver now, if any. */
function deceiver(scenario: Scenario, state: GameState, player: PlayerId): UnitState | undefined {
  return maskedUnits(state, player).find(
    (u) =>
      abilitiesOf(scenario, u).some((a) => a.id === ARCH_DECEIVER_ID) &&
      !usedThisPhase(state, u, ARCH_DECEIVER_ID) &&
      !u.miscast,
  );
}

const castingFrom = (caster: UnitState, from: UnitState, model: number): ActiveEffect => ({
  id: ARCH_DECEIVER_ID,
  name: 'Arch-Deceiver',
  sourceUnit: from.id,
  targetUnit: caster.id,
  owner: caster.owner,
  expires: 'phase',
  data: { model, ready: true },
});

type AbilityOption = Extract<UnitOption, { t: 'ability' }>;

/** The spells `caster` could cast from model `model` of `from` (-1: from any of them, roughly). */
function spellsFrom(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  from: UnitState,
  model: number,
  skipSummons: boolean,
): AbilityOption[] {
  const view: GameState = {
    ...state,
    effects: [...(state.effects ?? []), castingFrom(caster, from, model)],
  };
  return magicOptionsForUnit(scenario, view, caster, skipSummons).filter(
    (o): o is AbilityOption => o.t === 'ability',
  );
}

/** The spells the Changeling could cast from `from`: each target is one a single model reaches. */
export function deceiverSpells(
  scenario: Scenario,
  state: GameState,
  caster: UnitState,
  from: UnitState,
): AbilityOption[] {
  const models = aliveIndices(from);
  const reach = spellsFrom(scenario, state, caster, from, -1, true);
  const out = reach.map((o) => ({ ...o, targets: [] as string[] }));
  for (const model of models) {
    if (out.every((o, i) => o.targets.length === reach[i]!.targets.length)) break;
    for (const o of spellsFrom(scenario, state, caster, from, model, true)) {
      const all = out.find((x) => x.abilityId === o.abilityId);
      if (all) all.targets = [...new Set([...all.targets, ...o.targets])];
    }
  }
  const spells = out.filter((o, i) => reach[i]!.targets.length === 0 || o.targets.length > 0);
  // A summon needs room by one model: the first and the last are tried.
  for (const model of new Set([models[0]!, models[models.length - 1]!])) {
    for (const o of spellsFrom(scenario, state, caster, from, model, false)) {
      if (o.kind === 'summon' && !spells.some((x) => x.abilityId === o.abilityId)) spells.push(o);
    }
  }
  return spells;
}

function deceiverOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (!ownMain(state, unit.owner, decision, 'hero')) return [];
  if (unit.status !== 'battlefield' || !isTzeentch(scenario, unit) || !isArmyUnit(scenario, unit))
    return [];
  const caster = deceiver(scenario, state, unit.owner);
  if (!caster) return [];
  return deceiverSpells(scenario, state, caster, unit).map((o) => ({
    ...o,
    abilityId: `${ARCH_DECEIVER_ID}#${o.abilityId}`,
    name: `Arch-Deceiver: ${o.name}`,
    kind: 'activated' as const,
  }));
}

/** The Changeling casts `spell` from the model of `from` that can: one that reaches every target. */
function useDeceiver(
  ctx: Ctx,
  action: Extract<Action, { t: 'ability' }>,
  spell: string | undefined,
): void {
  const { scenario, s } = ctx;
  const from = s.units[action.unit];
  const caster = from && deceiver(scenario, s, from.owner);
  const decision: Decision = { kind: 'main', player: s.active, phase: s.phase };
  if (!from || !caster || !spell || !ownMain(s, from.owner, decision, 'hero')) {
    illegal('Arch-Deceiver cannot be used now.');
  }
  if (from.status !== 'battlefield' || !isTzeentch(scenario, from) || !isArmyUnit(scenario, from)) {
    illegal('Arch-Deceiver: pick a friendly Disciples of Tzeentch unit.');
  }
  const wanted = action.targets ?? (action.target ? [action.target] : []);
  const summon = getAbility(spell)?.kind === 'summon';
  const model = aliveIndices(from).find((i) =>
    spellsFrom(scenario, s, caster, from, i, !summon).some(
      (o) => o.abilityId === spell && wanted.every((t) => o.targets.includes(t)),
    ),
  );
  if (model === undefined) illegal('Arch-Deceiver: that spell cannot be cast from that unit.');
  markPhaseUsed(s, caster, ARCH_DECEIVER_ID);
  addEffect(s, castingFrom(caster, from, model));
  note(ctx, `Arch-Deceiver: ${caster.name} casts from ${from.name}.`);
  declareAbility(ctx, { ...action, unit: caster.id, abilityId: spell });
}

// ─── The hooks ────────────────────────────────────────────────────────────────────

const ext: EngineExtension = DISCIPLES_OF_TZEENTCH_EXTENSION;
const { unitOptions, useAbility } = ext;
ext.unitOptions = (scenario, state, unit, decision) => [
  ...(unitOptions?.(scenario, state, unit, decision) ?? []),
  ...deceiverOptions(scenario, state, unit, decision),
];
ext.ownAttackOptions = (scenario, state, attacker, _mode, allocations) =>
  ownAttack(scenario, state, attacker, allocations);
ext.enemyAttackOptions = (scenario, state, attacker, _mode, allocations = []) =>
  enemyAttack(scenario, state, attacker, allocations);
ext.useAbility = (ctx, action) => {
  const [id, way] = splitId(action.abilityId);
  if (id === MASTER_OF_DESTINY_ID && way) {
    useOnAttack(ctx, action, way);
    return true;
  }
  if (id === ARCH_DECEIVER_ID) {
    useDeceiver(ctx, action, way);
    return true;
  }
  return useAbility?.(ctx, action) ?? false;
};

// ─── The computer ─────────────────────────────────────────────────────────────────

/** What the computer does with these abilities (`docs/NPC-HISTORY.md`, DT6g). */
export const NPC_DESTINY = {
  /** Master of Destiny on attacks: the least damage a 6 must add or stop on average. */
  gain: 1,
  /** Mask the Changeling at deployment and cast with Arch-Deceiver. */
  deceiver: true,
};

/** The chance that 2D6 are `need` or more. */
const chance2D6 = (need: number): number => {
  let n = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= need) n++;
  return n / 36;
};
/** Master of Destiny on a casting, unbinding or banishment roll likelier to fail than this. */
const NPC_DESTINY_CHANCE = 0.6;

/** The computer's use of Master of Destiny in a reaction window, or null. */
function npcDestiny(
  scenario: Scenario,
  state: GameState,
  options: readonly ReactionOption[],
): Action | null {
  const mine = options.filter(
    (o) => o.abilityId !== undefined && splitId(o.abilityId)[0] === MASTER_OF_DESTINY_ID,
  );
  const under = state.stack[state.stack.length - 2];
  if (mine.length === 0 || !under) return null;
  const use = (o: ReactionOption): Action => ({
    t: 'ability',
    unit: o.unit,
    abilityId: o.abilityId!,
  });
  const worth = (need: number): boolean =>
    need <= DESTINY_2D6 && chance2D6(need) < NPC_DESTINY_CHANCE;
  if (under.t === 'castReact') {
    const { abilityId, unit, target } = under.action;
    const caster = castPoint(state, state.units[unit]!);
    const need =
      abilityId === 'banish'
        ? (profileOf(scenario, state.units[target ?? '']!).banishment ?? 7)
        : (getAbility(abilityId)?.castingValue ?? 6);
    const grants = unitGrants(scenario, state, caster);
    const bonus = (abilityId === 'banish' ? grants.banishBonus : grants.castingRollBonus) ?? 0;
    return need <= DESTINY_2D6 && worth(need - bonus) ? use(mine[0]!) : null;
  }
  if (under.t === 'spell') {
    // The unbinding roll must beat the casting roll.
    const bonus = unitGrants(scenario, state, state.units[mine[0]!.unit]!).unbindBonus ?? 0;
    return under.roll < DESTINY_2D6 && worth(under.roll + 1 - bonus) ? use(mine[0]!) : null;
  }
  const best = mine
    .map((o) => ({ o, gain: destinyGain(scenario, state, o) ?? 0 }))
    .sort((a, b) => b.gain - a.gain)[0]!;
  return best.gain >= NPC_DESTINY.gain ? use(best.o) : null;
}

/** The average damage of a spell cast with Arch-Deceiver at `target`, or what it is worth. */
function spellWorth(
  state: GameState,
  player: PlayerId,
  option: AbilityOption,
  target: UnitState,
): number {
  switch (option.abilityId) {
    case WHISPERS_OF_TREACHERY_ID:
      return aliveCount(target) / 3;
    case INFERNAL_GATEWAY_ID:
      return Math.max(GATEWAY_DICE, fatePoints(state, player)) / 2;
    case BOLT_OF_TZEENTCH_ID:
      return 2.5;
    case TRANSFORMED_TO_SPAWN_ID:
      return 2;
    case SHIELD_OF_FATE_ID:
      return 1.5;
    default:
      return 0;
  }
}

/** A manifestation cast with Arch-Deceiver is worth this much average damage to the computer. */
const NPC_SUMMON_WORTH = 3;

/** The computer's use of Arch-Deceiver: the spell worth the most, with its chance to be cast. */
function npcDeceiver(engine: Engine, state: GameState, player: PlayerId): Action | null {
  const { scenario } = engine;
  const caster = NPC_DESTINY.deceiver ? deceiver(scenario, state, player) : undefined;
  if (!caster) return null;
  const found: { action: Extract<Action, { t: 'ability' }>; worth: number }[] = [];
  for (const from of unitsOf(state, player)) {
    if (!isTzeentch(scenario, from) || !isArmyUnit(scenario, from)) continue;
    const bonus = unitGrants(scenario, state, from).castingRollBonus ?? 0;
    for (const o of deceiverSpells(scenario, state, caster, from)) {
      const chance = chance2D6((o.targetValue ?? 6) - bonus);
      const action = {
        t: 'ability' as const,
        unit: from.id,
        abilityId: `${ARCH_DECEIVER_ID}#${o.abilityId}`,
      };
      if (o.kind === 'summon') found.push({ action, worth: chance * NPC_SUMMON_WORTH });
      for (const id of o.targets) {
        const target = state.units[id]!;
        // A costlier target wins a tie.
        const worth =
          chance * spellWorth(state, player, o, target) + npcPoints(scenario, target) / 1e5;
        if (worth >= 0.5) found.push({ action: { ...action, target: id }, worth });
      }
    }
  }
  found.sort((a, b) => b.worth - a.worth);
  return found.slice(0, 3).find((f) => npcTakes(engine, state, f.action))?.action ?? null;
}

const npc = DISCIPLES_OF_TZEENTCH_NPC;
const chooseAction = npc.chooseAction.bind(npc);
npc.chooseAction = (engine, state, player) => {
  const d = engine.decision(state);
  if (d?.player === player && d.kind === 'reaction') {
    const action = npcDestiny(engine.scenario, state, d.options);
    if (action) return action;
  }
  if (d?.player === player && d.kind === 'main' && d.phase === 'hero' && state.stack.length === 0) {
    const action = npcDeceiver(engine, state, player);
    if (action) return action;
  }
  return chooseAction(engine, state, player);
};
