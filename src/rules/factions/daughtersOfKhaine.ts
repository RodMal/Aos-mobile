/**
 * Daughters of Khaine battle traits (task DK4), from data/factions/daughters-of-khaine.json:
 *
 * - Blood Rites (b2e7-4a1d-66ea-7f25): a blood rite is performed when a unit is destroyed in one
 *   of five ways (see `riteReason`); one per unit destroyed.
 * - Anointed Ritualist (948c-50c9-18a0-6cff), Start of First Battle Round: if no friendly
 *   anointed unit is on the battlefield, a friendly non-Unique DAUGHTERS OF KHAINE Hero becomes
 *   anointed for the rest of the battle. The Exalted part waits for the first Exalted ability
 *   (DK5): `destroyedAnointed` lists the anointed units that have been destroyed.
 * - Bloody Succession (da12-e0a7-269e-adb3): when a friendly anointed unit is destroyed, Anointed
 *   Ritualist may be used again.
 * - Blessings of Khaine (d9a6-6eaf-8458-401b), Once Per Turn (Army), End of Any Turn: after any
 *   blood rite this turn, one blessing that is not active becomes active; active blessings help
 *   every friendly DAUGHTERS OF KHAINE unit for the rest of the battle.
 * - Call to Murder (f446-3f19-4fb8-cc45, Shrine of Dark Tribute), Your Hero Phase: one active
 *   blessing ends and one that is not active becomes active.
 *
 * The faction is a core `EngineExtension` (pack id `daughters-of-khaine`): its state lives in
 * `PlayerState.ext` and its questions use `pushPackChoice`, so the UI shows them with the
 * generic prompt. Readings are I151 to I154 in docs/RULES-DECISIONS.md.
 */
import { registerAbility } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { illegal } from '../../engine/ctx.js';
import {
  armyPackState,
  pushPackChoice,
  registerExtension,
  type EngineExtension,
  type PackState,
} from '../../engine/extensions.js';
import { hasKeyword, opponent, profileOf, unitsOf } from '../../engine/query.js';
import { PLACE_OF_POWER_RANGE, unitWithinTerrain } from '../../engine/terrain.js';
import type {
  Decision,
  GameState,
  PlayerId,
  Scenario,
  UnitOption,
  UnitState,
} from '../../engine/types.js';
import type { Modifier } from '../core/modifiers.js';
import { contestedObjective } from '../core/objectives.js';

export const DOK_PACK_ID = 'daughters-of-khaine';
export const DOK_FACTION = 'daughters-of-khaine';
export const BLOOD_RITES_ID = 'b2e7-4a1d-66ea-7f25';
export const ANOINTED_RITUALIST_ID = '948c-50c9-18a0-6cff';
export const BLOODY_SUCCESSION_ID = 'da12-e0a7-269e-adb3';
export const BLESSINGS_OF_KHAINE_ID = 'd9a6-6eaf-8458-401b';
export const CALL_TO_MURDER_ID = 'f446-3f19-4fb8-cc45';

const DOK = 'DAUGHTERS OF KHAINE';

export type Blessing =
  'ruthlessness' | 'hatred' | 'haste' | 'zeal' | 'shadow' | 'cruelty' | 'clarity';

/** The blessings, in the NPC's order of preference (Hatred, Ruthlessness, Zeal, Haste first). */
export const BLESSINGS: readonly { id: Blessing; label: string; detail: string }[] = [
  { id: 'hatred', label: 'Blessing of Hatred', detail: '+1 to wound for combat attacks.' },
  {
    id: 'ruthlessness',
    label: 'Blessing of Ruthlessness',
    detail: '+1 to hit for combat attacks.',
  },
  { id: 'zeal', label: 'Blessing of Zeal', detail: 'Ward (5+) for the turn after charging.' },
  { id: 'haste', label: 'Blessing of Haste', detail: '+3" Move.' },
  {
    id: 'shadow',
    label: 'Blessing of Shadow',
    detail: '-1 to hit for shooting attacks against them.',
  },
  { id: 'clarity', label: 'Blessing of Clarity', detail: '+1 to casting and chanting rolls.' },
  {
    id: 'cruelty',
    label: 'Blessing of Cruelty',
    detail: 'May charge and shoot after retreating.',
  },
];

const blessingLabel = (id: string): string => BLESSINGS.find((b) => b.id === id)?.label ?? id;

/** The army's Daughters of Khaine state (`player.ext['daughters-of-khaine']`). */
interface DokState extends PackState {
  /** Anointed unit ids, in order, destroyed ones included. */
  anointed: string[];
  /** Active blessings. */
  blessings: string[];
  /** Blood rites performed this turn. */
  rites: number;
  /** Blood rites performed this battle. */
  ritesTotal: number;
  /** Units whose destruction gave a blood rite this turn (one rite per unit destroyed). */
  rited: string[];
  /** Enemy units that took damage from a friendly anointed unit's combat attacks this turn. */
  anointedHit: string[];
  /** Friendly units contesting an objective this army controls, as of the last action. */
  mineContest: string[];
  /** Enemy units that contested an objective this army does not control during this phase. */
  enemyContest: string[];
  /** Units (either army) within 3" of a Place of Power at the start of this phase. */
  nearPlace: string[];
  /** Bloody Succession is waiting to be asked. */
  succession: boolean;
}

function dok(s: GameState, player: PlayerId): DokState | undefined {
  return armyPackState(s, player, DOK_PACK_ID) as DokState | undefined;
}

/** The blessings active for `player`'s army (none for other factions). */
export function activeBlessings(state: GameState, player: PlayerId): string[] {
  return dok(state, player)?.blessings ?? [];
}

/** Whether `unit` is anointed. */
export function isAnointed(state: GameState, unit: UnitState): boolean {
  return dok(state, unit.owner)?.anointed.includes(unit.id) ?? false;
}

/** The friendly anointed units that have been destroyed (for Exalted abilities, DK5). */
export function destroyedAnointed(state: GameState, player: PlayerId): UnitState[] {
  return (dok(state, player)?.anointed ?? [])
    .map((id) => state.units[id])
    .filter((u): u is UnitState => u !== undefined && u.status === 'destroyed');
}

/** Blood rites `player`'s army has performed this turn. */
export function bloodRitesThisTurn(state: GameState, player: PlayerId): number {
  return dok(state, player)?.rites ?? 0;
}

const isBlessed = (state: GameState, unit: UnitState, b: Blessing): boolean =>
  activeBlessings(state, unit.owner).includes(b);

// ─── Anointed Ritualist and Bloody Succession ───────────────────────────────────

/** Friendly non-Unique DAUGHTERS OF KHAINE heroes on the battlefield that may be anointed. */
export function anointCandidates(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] {
  return unitsOf(state, player).filter((u) => {
    const p = profileOf(scenario, u);
    return (
      !u.isManifestation &&
      !p.isFactionTerrain &&
      hasKeyword(scenario, u, DOK) &&
      hasKeyword(scenario, u, 'HERO') &&
      !hasKeyword(scenario, u, 'UNIQUE')
    );
  });
}

/** The NPC's pick: the candidate worth the most points (the first on a tie). */
export function npcAnointPick(scenario: Scenario, candidates: readonly UnitState[]): UnitState {
  let best = candidates[0]!;
  for (const u of candidates) {
    if (profileOf(scenario, u).points > profileOf(scenario, best).points) best = u;
  }
  return best;
}

function askAnointed(ctx: Ctx, player: PlayerId, why: string): void {
  const st = dok(ctx.s, player);
  if (!st) return;
  const onField = st.anointed.some((id) => ctx.s.units[id]?.status === 'battlefield');
  if (onField) return;
  const candidates = anointCandidates(ctx.scenario, ctx.s, player);
  if (candidates.length === 0) return;
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'anointed',
    title: 'Anointed Ritualist',
    prompt: `${why}: pick a Hero to be anointed for the rest of the battle.`,
    options: candidates.map((u) => ({ id: u.id, label: u.name })),
    min: 0,
    max: 1,
    units: true,
    defaults: [npcAnointPick(ctx.scenario, candidates).id],
  });
}

// ─── Blood Rites ────────────────────────────────────────────────────────────────

/** Each battlefield unit's contested objective id, if any. */
function contesting(scenario: Scenario, state: GameState): Map<string, string> {
  const out = new Map<string, string>();
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (u.status !== 'battlefield' || u.isManifestation) continue;
    if (profileOf(scenario, u).isFactionTerrain) continue;
    for (let i = 0; i < u.models.length; i++) {
      if (!u.models[i]!.alive) continue;
      const o = contestedObjective(scenario, u, i, state);
      if (o) {
        out.set(u.id, o.id);
        break;
      }
    }
  }
  return out;
}

function controllerOf(state: GameState, objectiveId: string): PlayerId | null {
  return state.objectives.find((o) => o.id === objectiveId)?.controller ?? null;
}

/** Updates the contest snapshots; `freshPhase` starts the phase's enemy list over. */
function snapshot(ctx: Ctx, player: PlayerId, freshPhase: boolean): void {
  const st = dok(ctx.s, player);
  if (!st) return;
  const { s, scenario } = ctx;
  const contest = contesting(scenario, s);
  const mine: string[] = [];
  const enemy = new Set(freshPhase ? [] : st.enemyContest);
  for (const [unitId, objectiveId] of contest) {
    const u = s.units[unitId]!;
    const ctrl = controllerOf(s, objectiveId);
    if (u.owner === player && ctrl === player) mine.push(unitId);
    if (u.owner !== player && ctrl !== player) enemy.add(unitId);
  }
  st.mineContest = mine;
  st.enemyContest = [...enemy];
}

function snapshotPlaces(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st) return;
  const places = ctx.scenario.battlefield.terrain.filter((t) => t.traits.includes('placeOfPower'));
  st.nearPlace =
    places.length === 0
      ? []
      : ctx.s.unitOrder.filter((id) => {
          const u = ctx.s.units[id]!;
          return (
            u.status === 'battlefield' &&
            places.some((t) => unitWithinTerrain(ctx.scenario, u, t, PLACE_OF_POWER_RANGE))
          );
        });
}

/** Why `unit`'s destruction is a blood rite for `player`, or null. */
function riteReason(
  st: DokState,
  player: PlayerId,
  unit: UnitState,
  attackedByDok: ReadonlySet<string>,
): string | null {
  const enemy = unit.owner !== player;
  if (enemy && st.anointedHit.includes(unit.id)) return 'struck by an anointed unit';
  if (!enemy && st.anointed.includes(unit.id)) return 'an anointed unit fell';
  if (!enemy && st.mineContest.includes(unit.id)) return 'it held an objective';
  if (enemy && attackedByDok.has(unit.id) && st.enemyContest.includes(unit.id)) {
    return 'slain on an objective';
  }
  if (st.nearPlace.includes(unit.id)) return 'slain at a Place of Power';
  return null;
}

function countRites(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st) return;
  const { s, scenario } = ctx;
  const attackedByDok = new Set<string>();
  for (const e of ctx.events) {
    if (e.t !== 'attacks') continue;
    const attacker = s.units[e.attacker];
    if (!attacker || attacker.owner !== player) continue;
    if (hasKeyword(scenario, attacker, DOK)) attackedByDok.add(e.target);
    if (e.mode === 'fight' && e.damage > 0 && st.anointed.includes(attacker.id)) {
      if (!st.anointedHit.includes(e.target)) st.anointedHit.push(e.target);
    }
  }
  for (const e of ctx.events) {
    if (e.t !== 'damage' || !e.destroyed) continue;
    const unit = s.units[e.unit];
    if (!unit || st.rited.includes(unit.id)) continue;
    const why = riteReason(st, player, unit, attackedByDok);
    if (unit.owner === player && st.anointed.includes(unit.id)) st.succession = true;
    if (!why) continue;
    st.rited.push(unit.id);
    st.rites += 1;
    st.ritesTotal += 1;
    ctx.events.push({
      t: 'note',
      text: `Blood Rites: ${unit.name} is destroyed (${why}), a blood rite (${st.rites} this turn).`,
    });
  }
}

// ─── Blessings of Khaine and Call to Murder ─────────────────────────────────────

const inactive = (st: DokState): Blessing[] =>
  BLESSINGS.map((b) => b.id).filter((b) => !st.blessings.includes(b));

/** The NPC's order of preference among `ids`. */
const byPreference = (ids: readonly string[]): string[] =>
  BLESSINGS.map((b) => b.id).filter((b) => ids.includes(b));

function blessingOptions(ids: readonly string[]) {
  return byPreference(ids).map((id) => {
    const b = BLESSINGS.find((x) => x.id === id)!;
    return { id: b.id, label: b.label, detail: b.detail };
  });
}

function askBlessing(ctx: Ctx, player: PlayerId): void {
  const st = dok(ctx.s, player);
  if (!st || st.rites <= 0) return;
  const open = inactive(st);
  if (open.length === 0) return;
  pushPackChoice(ctx, {
    packId: DOK_PACK_ID,
    player,
    key: 'blessing',
    title: 'Blessings of Khaine',
    prompt: `You performed ${st.rites} blood rite${st.rites === 1 ? '' : 's'} this turn: pick a blessing to make active for the rest of the battle.`,
    options: blessingOptions(open),
    min: 0,
    max: 1,
    defaults: [byPreference(open)[0]!],
  });
}

function activate(ctx: Ctx, player: PlayerId, id: string, source: string): void {
  const st = dok(ctx.s, player)!;
  if (st.blessings.includes(id)) illegal(`${blessingLabel(id)} is already active.`);
  st.blessings.push(id);
  ctx.events.push({ t: 'note', text: `${source}: ${blessingLabel(id)} is now active.` });
}

/** The army's Shrine of Dark Tribute when it may use Call to Murder now. */
function callToMurderOption(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  decision: Decision,
): UnitOption[] {
  if (decision.kind !== 'main' || decision.phase !== 'hero') return [];
  if (state.active !== unit.owner || unit.status !== 'battlefield') return [];
  if (!profileOf(scenario, unit).abilities.some((a) => a.id === CALL_TO_MURDER_ID)) return [];
  if ((unit.abilitiesUsed ?? []).includes(CALL_TO_MURDER_ID)) return [];
  const st = dok(state, unit.owner);
  if (!st || st.blessings.length === 0 || inactive(st).length === 0) return [];
  return [
    {
      t: 'ability',
      abilityId: CALL_TO_MURDER_ID,
      name: 'Call to Murder',
      kind: 'activated',
      targets: [],
    },
  ];
}

// ─── The extension ──────────────────────────────────────────────────────────────

export const DAUGHTERS_OF_KHAINE_EXTENSION: EngineExtension = {
  packId: DOK_PACK_ID,
  factions: [DOK_FACTION],
  initArmy(): DokState {
    return {
      anointed: [],
      blessings: [],
      rites: 0,
      ritesTotal: 0,
      rited: [],
      anointedHit: [],
      mineContest: [],
      enemyContest: [],
      nearPlace: [],
      succession: false,
    };
  },
  startOfRound(ctx, player) {
    if (ctx.s.round === 1) askAnointed(ctx, player, 'The first battle round begins');
  },
  startOfTurn(ctx, player) {
    const st = dok(ctx.s, player);
    if (!st) return;
    st.rites = 0;
    st.rited = [];
    st.anointedHit = [];
  },
  startOfPhase(ctx, player) {
    snapshot(ctx, player, true);
    snapshotPlaces(ctx, player);
    const st = dok(ctx.s, player);
    if (st?.succession) {
      st.succession = false;
      askAnointed(ctx, player, 'Bloody Succession');
    }
  },
  afterAction(ctx, player) {
    countRites(ctx, player);
    snapshot(ctx, player, false);
  },
  turnEndChoices(ctx, player) {
    askBlessing(ctx, player);
    const st = dok(ctx.s, player);
    if (st?.succession) {
      st.succession = false;
      askAnointed(ctx, player, 'Bloody Succession');
    }
  },
  unitOptions(scenario, state, unit, decision) {
    return callToMurderOption(scenario, state, unit, decision);
  },
  useAbility(ctx, action) {
    if (action.abilityId !== CALL_TO_MURDER_ID) return false;
    const unit = ctx.s.units[action.unit];
    if (!unit) illegal('No such unit.');
    const decision: Decision = { kind: 'main', player: ctx.s.active, phase: ctx.s.phase };
    if (callToMurderOption(ctx.scenario, ctx.s, unit, decision).length === 0) {
      illegal('Call to Murder cannot be used now.');
    }
    unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), CALL_TO_MURDER_ID];
    const st = dok(ctx.s, unit.owner)!;
    const active = byPreference(st.blessings);
    pushPackChoice(ctx, {
      packId: DOK_PACK_ID,
      player: unit.owner,
      key: 'murderEnd',
      title: 'Call to Murder',
      prompt: 'Pick an active blessing to end.',
      options: blessingOptions(active),
      min: 1,
      max: 1,
      defaults: [active[active.length - 1]!],
    });
    return true;
  },
  onChoice(ctx, frame, ids) {
    const player = frame.player;
    const st = dok(ctx.s, player);
    if (!st) return;
    const id = ids[0];
    switch (frame.key) {
      case 'anointed': {
        if (!id) return;
        st.anointed.push(id);
        ctx.events.push({
          t: 'note',
          text: `Anointed Ritualist: ${ctx.s.units[id]?.name ?? id} is anointed.`,
        });
        return;
      }
      case 'blessing':
        if (id) activate(ctx, player, id, 'Blessings of Khaine');
        return;
      case 'murderEnd': {
        if (!id) return;
        st.blessings = st.blessings.filter((b) => b !== id);
        ctx.events.push({ t: 'note', text: `Call to Murder: ${blessingLabel(id)} ends.` });
        const open = inactive(st);
        const preferred = byPreference(open.filter((b) => b !== id));
        pushPackChoice(ctx, {
          packId: DOK_PACK_ID,
          player,
          key: 'murderStart',
          title: 'Call to Murder',
          prompt: 'Pick a blessing that is not active to make it active.',
          options: blessingOptions(open),
          min: 1,
          max: 1,
          defaults: [preferred[0] ?? id],
        });
        return;
      }
      case 'murderStart':
        if (id) activate(ctx, player, id, 'Call to Murder');
        return;
    }
  },
};

registerExtension(DAUGHTERS_OF_KHAINE_EXTENSION);

// ─── Blessing effects ───────────────────────────────────────────────────────────

/**
 * Blessings of Khaine's effects, for friendly DAUGHTERS OF KHAINE units of an army with the
 * battle trait: grants (Haste, Zeal, Cruelty, Clarity) and attack modifiers (Ruthlessness,
 * Hatred, Shadow).
 */
registerAbility({
  id: BLESSINGS_OF_KHAINE_ID,
  name: 'Blessings of Khaine',
  kind: 'activated',
  bsdata: true,
  battleTraitGrants: (unit, scenario, state) => {
    if (activeBlessings(state, unit.owner).length === 0 || !hasKeyword(scenario, unit, DOK)) {
      return {};
    }
    return {
      ...(isBlessed(state, unit, 'haste') ? { moveBonus: 3 } : {}),
      ...(isBlessed(state, unit, 'zeal') && unit.charged ? { ward: 5 } : {}),
      ...(isBlessed(state, unit, 'cruelty')
        ? { retreatAndShoot: true, retreatAndCharge: true }
        : {}),
      ...(isBlessed(state, unit, 'clarity') ? { castingBonus: 1 } : {}),
    };
  },
  battleTraitModifiers: (sit, scenario, state) => {
    const out: Modifier[] = [];
    const { attacker, target } = sit;
    if (sit.mode === 'fight' && hasKeyword(scenario, attacker, DOK)) {
      if (isBlessed(state, attacker, 'ruthlessness')) {
        out.push({ stat: 'hit', value: 1, source: 'Blessing of Ruthlessness' });
      }
      if (isBlessed(state, attacker, 'hatred')) {
        out.push({ stat: 'wound', value: 1, source: 'Blessing of Hatred' });
      }
    }
    if (
      sit.mode === 'shoot' &&
      target.owner === opponent(attacker.owner) &&
      hasKeyword(scenario, target, DOK) &&
      isBlessed(state, target, 'shadow')
    ) {
      out.push({ stat: 'hit', value: -1, source: 'Blessing of Shadow' });
    }
    return out;
  },
});
