/** A Sylvaneth list with every warscroll outside the built-in list, and a setup, for the SY tests. */
import type { ArmyList } from '../../data/lists.js';
import { SERAPHON_PLACEHOLDER } from '../../data/lists.js';
import { setUpManifestation } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { formPlacement } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, PlayerId, UnitId, UnitState } from '../../engine/types.js';

const UNITS = [
  'Treelord Ancient',
  'Kurnoth Hunters with Kurnoth Scythes',
  'Kurnoth Hunters with Kurnoth Greatswords',
  'Kurnoth Hunters with Kurnoth Greatbows',
  'Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy)',
  "Ylthari's Guardians",
  "Kurnoth's Heralds",
  'The Twistweald',
  'Treelord Ancient (Scourge of Aqshy)',
  'The Lady of Vines',
  'Gossamid Archers',
  'Revenant Seekers',
  'Spiterider Lancers',
  'Treelord',
  "Skaeth's Wild Hunt",
  'Arch-Revenant',
  'Tree-Revenants',
  'Branchwych',
  'Grove Guardian',
  'Warsong Revenant',
  'Dryads',
] as const;
export type SylvanethName = (typeof UNITS)[number];

/** The test list; `enhancements` by unit name. Far over any points limit: tests only. */
export function sylvanethTest(
  options: {
    formation?: string;
    enhancements?: Partial<Record<SylvanethName, string[]>>;
    manifestationLore?: string;
  } = {},
): ArmyList {
  return {
    id: 'test-sylvaneth-all',
    title: 'Sylvaneth: every warscroll (test)',
    faction: 'sylvaneth',
    formation: options.formation ?? 'Lords of the Clan',
    spellLore: 'Lore of the Deepwood',
    prayerLore: 'Lore of the Spirit-Song',
    manifestationLore: options.manifestationLore ?? 'Manifestations of the Deepwood',
    tacticCards: ['Flanking Firestorm', 'Burning for Vengeance'],
    units: UNITS.map((name, i) => ({
      name,
      regiment: 0,
      ...(i === 0 ? { general: true } : {}),
      ...(options.enhancements?.[name] ? { enhancements: options.enhancements[name] } : {}),
    })),
    factionTerrain: 'Awakened Wyldwood',
  };
}

export const WYLDWOOD = '0:terrain';
/** Every terrain feature of the test table: with the Wyldwood, 9 tokens, so the whole battlefield. */
const FEATURES = [
  'ruin-nw',
  'ruin-n',
  'spire-e',
  'outcrop-w',
  'spire-w',
  'outcrop-e',
  'ruin-s',
  'ruin-se',
];

export type Spot = [unit: SylvanethName | UnitId, x: number, y: number];

/** A setup against Seraphon: Lord Kroak `1:0`, Saurus Guard `1:1`, Kroxigor `1:2`, Skinks `1:7`. */
export function sylvanethSetup(options: Parameters<typeof sylvanethTest>[0] = {}) {
  const scenario = createScenario([sylvanethTest(options), SERAPHON_PLACEHOLDER]);
  const engine = createEngine(scenario);
  const idOf = (name: SylvanethName | UnitId): UnitId => {
    const i = (UNITS as readonly string[]).indexOf(name);
    return i >= 0 ? `0:${i}` : name;
  };
  /**
   * Only the units in `spots`, placed there: round 2, no command points. With `overgrown`, the
   * creeping overgrowth is the whole battlefield; otherwise there is no token at all.
   */
  const arena = (
    spots: Spot[],
    phase: GameState['phase'],
    at: { active?: PlayerId; overgrown?: boolean } = {},
  ): GameState => {
    const s = editable(startGame(engine, 1));
    const ids = spots.map(([name]) => idOf(name));
    if (at.overgrown) ids.push(WYLDWOOD);
    keepOnly(s, ids);
    for (const [name, x, y] of spots) placeUnit(scenario, s, idOf(name), x, y);
    if (at.overgrown) placeUnit(scenario, s, WYLDWOOD, 6, 38);
    s.overgrown = [at.overgrown ? [...FEATURES] : [], []];
    s.phase = phase;
    s.active = at.active ?? 0;
    s.stack = [];
    s.round = 2;
    for (const p of [0, 1] as const) {
      s.players[p].cp = 0;
      s.players[p].usedOncePerTurn = [];
      s.players[p].usedOncePerBattle = [];
    }
    return s;
  };
  const unit = (s: GameState, name: SylvanethName | UnitId): UnitState => s.units[idOf(name)]!;
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  /** Sets one of player 0's manifestations up at (x, y), as if summoned on an earlier turn. */
  const summon = (s: GameState, warscroll: string, x: number, y: number): UnitState => {
    const ctx = ctxOf(s);
    const caster = Object.values(s.units).find((u) => u.owner === 0 && u.status === 'battlefield')!;
    if (!setUpManifestation(ctx, caster, warscroll, 40, 0)) throw new Error('no room to summon');
    s.stack.pop();
    const u = s.units[`m:0:${warscroll}`]!;
    u.setUpThisTurn = false;
    for (const m of formPlacement(scenario, u, { x, y }, 0).models) {
      Object.assign(u.models[m.i]!, { x: m.x, y: m.y, rot: m.rot });
    }
    return u;
  };
  return { scenario, engine, idOf, arena, unit, ctxOf, summon };
}

/** Everything the events' notes say, joined. */
export const notesOf = (events: readonly GameEvent[]): string =>
  events.flatMap((e) => (e.t === 'note' ? [e.text] : [])).join(' | ');
