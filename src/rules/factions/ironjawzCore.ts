/**
 * The core of the Ironjawz rules: the state of the army, who is near whom, charge rolls, momentum
 * and Waaagh! tokens. The shared machinery is `factionCore.ts`, and what Ironjawz share with
 * Kruleboyz (Kragnos, the manifestations, the Shouty Boss) is `warclans.ts`; the abilities are in
 * `ironjawz.ts` (battle traits, Bossrokk Tower, formations and enhancements), `ironjawzHeroes.ts`,
 * `ironjawzUnits.ts` and `ironjawzLores.ts`. Readings are I1150 onward
 * (`docs/rulings/I1150-I1199.md`).
 */
import type { Weapon } from '../../data/profile.js';
import type { Ctx } from '../../engine/ctx.js';
import { profileOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { carriers, createFactionCore } from './factionCore.js';
import { has, isGeneral, note, turnEventsFrom, turnKey } from './khazaliteCore.js';
import { IRONJAWZ, pushRampage, type WarclanState } from './warclans.js';

export { IRONJAWZ } from './warclans.js';
export const IRONJAWZ_PACK_ID = 'ironjawz';
export const IRONJAWZ_FACTION = 'ironjawz';
export const BRUTE = 'BRUTE';
export const HERO = 'HERO';
export const INFANTRY = 'INFANTRY';
export const MONSTER = 'MONSTER';
export const MAW_GRUNTA = 'MAW-GRUNTA';

export interface IronjawzState extends WarclanState {
  /** The Heroes picked for an Ironjawz Waaagh! this battle. */
  waaaghed?: string[];
  /** The unmodified charge roll of each unit that made one in `turn`. */
  charges?: { turn: string; rolls: Record<string, number> };
  /** 'Ere We Come: the enemy units destroyed this battle, and those now destroyed. */
  kills?: { count: number; gone: string[] };
  /** Smashin' and Bashin': the turn of the last kill by a Fight ability, and whether it is used. */
  bash?: { turn: string; used?: true };
  /** The Deployment Phase abilities have been asked about. */
  deployed?: boolean;
  /** The Waaagh! tokens of each Megaboss. */
  tokens?: Record<string, number>;
  /** The momentum points of each Maw-grunta. */
  momentum?: Record<string, number>;
  /** The Zoggroks whose Klonk has been removed. */
  klonkLost?: string[];
  /** The battle round in which Get In There And Wallop 'Em! was last used. */
  walloped?: number;
  /** A unit that fights straight after another has. */
  follow?: { after: string; next: string };
  /** A unit on its Destructive Bulk move, the D3 rolled and whom it had passed across before. */
  bulk?: { unit: string; roll: number; before: string[] };
  /** A Maw-grunta carving a path. */
  carving?: string;
  /** The units whose combat attacks slew enemy models in `turn`. */
  slayers?: { turn: string; units: string[] };
  /** The Weirdnob Shamans whose power level Brutal Power has raised. */
  brutal?: string[];
}

export const IRONJAWZ_CORE = createFactionCore<IronjawzState>({
  packId: IRONJAWZ_PACK_ID,
  faction: IRONJAWZ_FACTION,
  keyword: IRONJAWZ,
});

export const {
  stateOf,
  readState,
  isOurs: isIronjawz,
  ourUnits: jawzUnits,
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
  extension: IRONJAWZ_EXTENSION,
} = IRONJAWZ_CORE;

/** A RAMPAGE ability of an Ironjawz unit (see `pushRampage`). */
export function rampage(
  def: Parameters<typeof pushRampage<IronjawzState>>[1],
  extra: Parameters<typeof passive>[2] = {},
): void {
  passive(def.id, def.name, { kind: 'activated', ...extra });
  pushRampage(IRONJAWZ_CORE, def);
}

// ─── Who is who ───────────────────────────────────────────────────────────────────

/** Friendly Ironjawz units with all of `keywords` on the battlefield. */
export const jawzWith = (
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  ...keywords: string[]
): UnitState[] => jawzUnits(scenario, state, player).filter((u) => has(scenario, u, ...keywords));

/** The first of `units` to use an ability of the army itself: its general when it is one of them. */
export const spokesman = (scenario: Scenario, units: readonly UnitState[]): UnitState[] => {
  const one = units.find((u) => isGeneral(scenario, u)) ?? units[0];
  return one ? [one] : [];
};

/** Whether `unit` carries ability `id` now (its enhancements can be lost). */
export const carries = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  id: string,
): boolean => carriers(scenario, state, unit.owner, id).some((u) => u.id === unit.id);

export const isPriest = (scenario: Scenario, unit: UnitState): boolean =>
  profileOf(scenario, unit).priest > 0;

/** `weapon` with `n` more Rend. */
export const plusRend = (weapon: Weapon, n: number): Weapon =>
  n === 0 ? weapon : { ...weapon, rend: weapon.rend + n };

// ─── Charge rolls ─────────────────────────────────────────────────────────────────

/** Keeps the unmodified charge rolls of the turn: every dice of the roll, after re-rolls. */
HOOKS.afterAction.push((ctx, player) => {
  const { s } = ctx;
  for (const ev of ctx.events.slice(turnEventsFrom(ctx))) {
    const roll =
      ev.t === 'chargeRoll'
        ? ev.dice[0] + ev.dice[1]
        : ev.t === 'moved' && ev.kind === 'charge'
          ? ev.dice.reduce((a, b) => a + b, 0)
          : undefined;
    if (roll === undefined) continue;
    const id = (ev as { unit: string }).unit;
    if (s.units[id]?.owner !== player) continue;
    const st = stateOf(s, player);
    const turn = turnKey(s);
    if (st.charges?.turn !== turn) st.charges = { turn, rolls: {} };
    st.charges.rolls[id] = roll;
  }
});

/** The unmodified charge roll `unit` made this turn, 0 when it made none. */
export const chargeRollOf = (state: GameState, unit: UnitState): number => {
  const now = readState(state, unit.owner).charges;
  return now?.turn === turnKey(state) ? (now.rolls[unit.id] ?? 0) : 0;
};

// ─── Momentum points and Waaagh! tokens ───────────────────────────────────────────

export const MOST_MOMENTUM = 3;
export const MOST_TOKENS = 3;

export const momentumOf = (state: GameState, unit: UnitState): number =>
  readState(state, unit.owner).momentum?.[unit.id] ?? 0;

/** Gives `unit` `n` momentum points (takes them when `n` is negative), between 0 and 3 in all. */
export function addMomentum(ctx: Ctx, unit: UnitState, n: number, source: string): void {
  const was = momentumOf(ctx.s, unit);
  const now = Math.max(0, Math.min(MOST_MOMENTUM, was + n));
  if (now === was) return;
  const st = stateOf(ctx.s, unit.owner);
  st.momentum = { ...st.momentum, [unit.id]: now };
  note(ctx, `${source}: ${unit.name} has ${now} momentum point(s).`);
}

export const tokensOf = (state: GameState, unit: UnitState): number =>
  readState(state, unit.owner).tokens?.[unit.id] ?? 0;

/** What `unit` holds, for its panel: "Momentum 2", "Waaagh! tokens 1". */
export const jawzMarks = (state: GameState, unit: UnitState): string[] => {
  const momentum = momentumOf(state, unit);
  const tokens = tokensOf(state, unit);
  return [
    ...(momentum > 0 ? [`Momentum ${momentum}`] : []),
    ...(tokens > 0 ? [`Waaagh! tokens ${tokens}`] : []),
  ];
};
