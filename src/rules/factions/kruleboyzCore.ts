/**
 * The core of the Kruleboyz rules: the state of the army, who is who, the Dirty Tricks and the
 * token grots. The shared machinery (questions, activated abilities, fights followed, standing
 * effects) is `factionCore.ts`; the abilities are in `kruleboyz.ts` (battle traits, Skaregob Totem,
 * formations and enhancements), `kruleboyzHeroes.ts`, `kruleboyzUnits.ts` and `kruleboyzLores.ts`.
 * What the army shares with the Ironjawz is in `warclans.ts`. Readings are I1200 onward
 * (`docs/rulings/I1200-I1249.md`).
 */
import type { Ctx } from '../../engine/ctx.js';
import { unitsWithin, unitWhollyWithin } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { createFactionCore, isWarscroll, type Activated } from './factionCore.js';
import { has, isGeneral, note, turnKey } from './khazaliteCore.js';
import { abilityRoll, part } from './khazaliteWarscrolls.js';
import { KRULEBOYZ, type WarclanState } from './warclans.js';

export const KRULEBOYZ_PACK_ID = 'kruleboyz';
export const KRULEBOYZ_FACTION = 'kruleboyz';
export { KRULEBOYZ } from './warclans.js';
export const HERO = 'HERO';
export const INFANTRY = 'INFANTRY';
export const MONSTER = 'MONSTER';
export const TOTEM_WARSCROLL = '8346-0ba5-9740-dc49';
export const SLITTAZ_WARSCROLL = '82f1-fd-499c-a2db';
export const GUTRIPPAZ_WARSCROLL = '23f9-c4ec-3e40-1a31';
export const BOLTBOYZ_WARSCROLL = 'c8ad-9335-2f70-f86a';
export const KILLBOW_WARSCROLL = 'f4bd-5870-3b31-97e4';

export interface KruleboyzState extends WarclanState {
  /** How many Dirty Trick abilities the army has used in `round`. */
  tricks?: { round: number; used: number };
  /** The friendly units that have been the target of a Dirty Trick in `turn`. */
  tricked?: { turn: string; units: string[] };
  /** The units whose token grot has been removed from the battlefield. */
  grotless?: string[];
  /** The deployment phase abilities have been asked about. */
  deployed?: boolean;
  /** A unit that fights straight after another has, and the effect it gets for it. */
  follow?: { after: string; next: string; effect: string; name: string };
  /** The unmodified charge roll of each unit that charged in `turn`. */
  charges?: { turn: string; rolls: Record<string, number> };
  /** Egomaniak: damage points waiting to be passed on, by the unit that made the ward rolls. */
  ego?: Record<string, number>;
  /** A target of Drag 'Em Out, waiting for the end of the Killaboss' move. */
  dragged?: { by: string; target: string };
}

export const KRULEBOYZ_CORE = createFactionCore<KruleboyzState>({
  packId: KRULEBOYZ_PACK_ID,
  faction: KRULEBOYZ_FACTION,
  keyword: KRULEBOYZ,
});

export const {
  stateOf,
  readState,
  isOurs: isKruleboy,
  ourUnits: krewUnits,
  inAura,
  auraUnits,
  ANSWERS,
  ask,
  askUnits,
  activated,
  passive,
  usableNow,
  useActivated,
  damagedBy,
  FIGHT_DONE,
  FIGHT_DECLARED,
  standing,
  layStanding,
  HOOKS,
  extension: KRULEBOYZ_EXTENSION,
} = KRULEBOYZ_CORE;

// ─── Who is who ───────────────────────────────────────────────────────────────────

/** Friendly Kruleboyz units with all of `keywords` on the battlefield. */
export const krewWith = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  ...keywords: string[]
): UnitState[] => krewUnits(scenario, state, player).filter((u) => has(scenario, u, ...keywords));

/** The unit that uses an ability of the army itself: its general when it can. */
export const spokesman = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] => {
  const units = krewUnits(scenario, state, player);
  const one = units.find((u) => isGeneral(scenario, u)) ?? units[0];
  return one ? [one] : [];
};

export const isKrewInfantry = (scenario: Scenario, unit: UnitState): boolean =>
  isKruleboy(scenario, unit) && has(scenario, unit, INFANTRY);

/** The turns of the battle, counted from 1. */
export const turnNumber = (state: GameState): number => (state.round - 1) * 2 + state.turnIndex + 1;

/** Strike-last, laid on a unit by one of the army's abilities. */
export const STRIKES_LAST = part(KRULEBOYZ_PACK_ID, 'last', 'Strike-last', {
  effectGrants: () => ({ keywords: ['STRIKE-LAST'] }),
});

const unitKey = (unit: UnitState, id: string): string => `${unit.id}:${id}`;

/** Registers an ability each unit can use once per battle. */
export function oncePerBattle(
  def: Omit<Activated, 'limit'>,
  extra: Parameters<typeof activated>[1] = {},
): void {
  activated(
    {
      ...def,
      limit: 'unitTurn',
      can: (scenario, state, unit) =>
        !(state.players[unit.owner].usedOncePerBattle ?? []).includes(unitKey(unit, def.id)) &&
        (def.can?.(scenario, state, unit) ?? true),
      use: (ctx, unit, target) => {
        const p = ctx.s.players[unit.owner];
        p.usedOncePerBattle = [...(p.usedOncePerBattle ?? []), unitKey(unit, def.id)];
        def.use(ctx, unit, target);
      },
    },
    extra,
  );
}

// ─── Token grots ──────────────────────────────────────────────────────────────────

/** Whether `unit` still has its Stab-grot, Klutcha-grot or Pot-grot. */
export const hasGrot = (state: GameState, unit: UnitState): boolean =>
  !(readState(state, unit.owner).grotless ?? []).includes(unit.id);

export function loseGrot(ctx: Ctx, unit: UnitState, grot: string): void {
  if (!hasGrot(ctx.s, unit)) return;
  const st = stateOf(ctx.s, unit.owner);
  st.grotless = [...(st.grotless ?? []), unit.id];
  note(ctx, `${unit.name}'s ${grot} is removed from the battlefield.`);
}

// ─── Dirty Tricks ─────────────────────────────────────────────────────────────────

const STARE_RANGE = 12;
const BOSS_STARE_RANGE = 18;

/** The army's Skaregob Totem on the battlefield. */
export const totemOf = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | undefined =>
  Object.values(state.units).find(
    (u) =>
      u.owner === player && u.status === 'battlefield' && isWarscroll(scenario, u, TOTEM_WARSCROLL),
  );

/** Whether a Shouty Boss stands on `totem`. */
const hasShoutyBoss = (state: GameState, totem: UnitState): boolean =>
  Object.values(state.units).some((u) => u.status === 'battlefield' && u.aboard?.on === totem.id);

/** Sinister Stare: `target` of a trick is near enough to the Totem for +1 to the roll. */
export const staredAt = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  target: UnitState,
): boolean => {
  const totem = totemOf(scenario, state, player);
  if (!totem) return false;
  const range = hasShoutyBoss(state, totem) ? BOSS_STARE_RANGE : STARE_RANGE;
  return target.owner === player
    ? isKruleboy(scenario, target) && unitWhollyWithin(scenario, totem, target, range)
    : unitsWithin(scenario, totem, target, range);
};

/** What the army's next dirty trick roll needs, before Sinister Stare: 2+, then 3+, 4+ and 5+. */
export const trickNeeds = (state: GameState, player: PlayerId): number => {
  const now = readState(state, player).tricks;
  return 2 + Math.min(3, now?.round === state.round ? now.used : 0);
};

/** Whether a friendly unit has been the target of a Dirty Trick this turn. */
export const isTricked = (state: GameState, unit: UnitState): boolean => {
  const now = readState(state, unit.owner).tricked;
  return now?.turn === turnKey(state) && now.units.includes(unit.id);
};

/** Makes the dirty trick roll of `name` on `target`: whether the trick works. */
export function trickRoll(ctx: Ctx, player: PlayerId, name: string, target: UnitState): boolean {
  const { scenario, s } = ctx;
  const needs = trickNeeds(s, player);
  const bonus = staredAt(scenario, s, player, target) ? 1 : 0;
  const st = stateOf(s, player);
  st.tricks = {
    round: s.round,
    used: (st.tricks?.round === s.round ? st.tricks.used : 0) + 1,
  };
  if (target.owner === player) {
    const turn = turnKey(s);
    const before = st.tricked?.turn === turn ? st.tricked.units : [];
    st.tricked = { turn, units: [...before, target.id] };
  }
  const roll = abilityRoll(ctx, player, `${name} (${needs}+${bonus ? ', +1 Sinister Stare' : ''})`);
  // An unmodified dirty trick roll has no roll that always fails.
  const works = roll + bonus >= needs;
  if (!works) note(ctx, `${name}: the dirty trick on ${target.name} does not work.`);
  return works;
}

/** What the unit panel shows: what the army's next trick needs, and a grot that is gone. */
export const krewMarks = (scenario: Scenario, state: GameState, unit: UnitState): string[] => [
  ...(scenario.armies[unit.owner].faction === KRULEBOYZ_FACTION &&
  spokesman(scenario, state, unit.owner)[0] === unit
    ? [`Next dirty trick: ${trickNeeds(state, unit.owner)}+`]
    : []),
  ...(hasGrot(state, unit) ? [] : ['Grot gone']),
];

// ─── What happened this turn ──────────────────────────────────────────────────────

/** The dice of a charge roll are on the charge move that waits to be made, every one of them. */
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  for (const f of s.stack) {
    if (f.t !== 'place' || f.reason !== 'charge' || s.units[f.unit]?.owner !== player) continue;
    const st = stateOf(s, player);
    const turn = turnKey(s);
    if (st.charges?.turn !== turn) st.charges = { turn, rolls: {} };
    st.charges.rolls[f.unit] = f.dice.reduce((n, d) => n + d, 0);
  }
});

/** The unmodified charge roll `unit` charged with this turn, 0 when it has not charged. */
export const chargeRollOf = (state: GameState, unit: UnitState): number => {
  const now = readState(state, unit.owner).charges;
  return unit.charged && now?.turn === turnKey(state) ? (now.rolls[unit.id] ?? 0) : 0;
};

/** The Deployment Phase abilities, asked once the armies are set up as round 1 starts. */
export const DEPLOYMENT: ((ctx: Ctx, player: PlayerId) => void)[] = [];

HOOKS.startOfRound.push((ctx, player) => {
  if (ctx.s.round !== 1 || readState(ctx.s, player).deployed) return;
  stateOf(ctx.s, player).deployed = true;
  for (const fn of DEPLOYMENT) fn(ctx, player);
});
