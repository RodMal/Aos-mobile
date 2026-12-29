/**
 * Plays NPC configurations against each other, each seed twice with the sides swapped:
 *
 *   pnpm selfplay A=champion B=baseline N=40
 *   pnpm selfplay A=champion B=baseline N=40 FROM=41   # seeds 41..80
 *   pnpm selfplay A=baseline B=baseline LISTS=dok,seraphon   # other armies (default sylvaneth,seraphon)
 *
 * Armies: `sylvaneth`, `seraphon`, `sunclaw`, `dok`, `cos`, `ogor` (Maw-Cult Fanatics, OM8),
 * `khorne` (Khornate Legion, BK8), `khazalite` (Boats and Hoes, KH8), `nighthaunt` (Quicksilver Gheists, NH8),
 * `lumineth` (Aelementor Guardians, LR8), `idoneth` (Akhelian Beastmasters, ID8), `fec` (Flesh-eater
 * Courts, The Royal Hunt, FE8), `ij` (Ironjawz Brawl, IJ8), `kruleboyz` (Trophy Finga, KB8),
 * `tzeentch` (Malevolent Schemers, DT8).
 *
 * `seraphon` is the owner's Raptadon Hunters list (`SIM_LISTS`, D1h); `sunclaw` is the earlier
 * Sunclaw Starhost list (`SERAPHON_SUNCLAW_STARHOST`).
 *
 * `A` and `B` are `baseline`, `champion`, or a path to an NpcConfig JSON file. Prints A's
 * win/draw/loss, mean VP margin and the time per decision and per NPC turn (Node, this machine;
 * see HANDOVER for the Node-to-phone factor). Results are deterministic; only timings vary.
 */
import { readFileSync } from 'node:fs';
import { loadChampion, NpcConfigSchema } from '../src/ai/index.js';
import { playMatch, type NpcSpec } from '../src/ai/selfplay.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  FLESH_EATER_COURTS_ROYAL_HUNT,
  IRONJAWZ_BRAWL,
  KRULEBOYZ_TROPHY_FINGA,
  IDONETH_AKHELIAN_BEASTMASTERS,
  KHAZALITE_HOLDS_BOATS_AND_HOES,
  LUMINETH_AELEMENTOR_GUARDIANS,
  NIGHTHAUNT_QUICKSILVER_GHEISTS,
  OGOR_MAWTRIBES_LVO_2026,
  SERAPHON_RAPTADON_HUNTERS,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../src/data/lists.js';
import { refuseHeldOut } from '../src/ai/seeds.js';
import { createEngine, createScenario } from '../src/engine/index.js';
import { startGame } from '../src/engine/test-helpers.js';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf('=');
    return i < 0 ? [a, ''] : [a.slice(0, i), a.slice(i + 1)];
  }),
);

function spec(name: string | undefined): NpcSpec {
  if (!name || name === 'baseline') return 'baseline';
  if (name === 'champion') return loadChampion();
  return NpcConfigSchema.parse(JSON.parse(readFileSync(name, 'utf8')));
}

const A = spec(args.A);
const B = spec(args.B);
const N = Number(args.N ?? 40);
const FROM = Number(args.FROM ?? 1);
const deploy = args.deploy === '1' || args.deploy === 'true';
for (let seed = FROM; seed < FROM + N; seed++) refuseHeldOut(seed, 'pnpm selfplay');
const LIST_KEYS: Record<string, [string, ArmyList]> = {
  sylvaneth: ['Sylvaneth', SYLVANETH_LORDS_OF_THE_CLAN],
  seraphon: ['Seraphon', SERAPHON_RAPTADON_HUNTERS],
  sunclaw: ['Seraphon (Sunclaw Starhost)', SERAPHON_SUNCLAW_STARHOST],
  dok: ['Daughters of Khaine', DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  cos: ['Cities of Sigmar', CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS],
  ogor: ['Ogor Mawtribes', OGOR_MAWTRIBES_LVO_2026],
  khorne: ['Blades of Khorne', BLADES_OF_KHORNE_KHORNATE_LEGION],
  khazalite: ['Khazalite Holds', KHAZALITE_HOLDS_BOATS_AND_HOES],
  tzeentch: ['Disciples of Tzeentch', DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS],
  nighthaunt: ['Nighthaunt', NIGHTHAUNT_QUICKSILVER_GHEISTS],
  lumineth: ['Lumineth Realm-lords', LUMINETH_AELEMENTOR_GUARDIANS],
  idoneth: ['Idoneth Deepkin', IDONETH_AKHELIAN_BEASTMASTERS],
  fec: ['Flesh-eater Courts', FLESH_EATER_COURTS_ROYAL_HUNT],
  ij: ['Ironjawz', IRONJAWZ_BRAWL],
  kruleboyz: ['Kruleboyz', KRULEBOYZ_TROPHY_FINGA],
};
const lists = (args.LISTS ?? 'sylvaneth,seraphon').split(',').map((k) => {
  const l = LIST_KEYS[k];
  if (!l) throw new Error(`LISTS: unknown army ${k} (${Object.keys(LIST_KEYS).join(', ')})`);
  return l;
});
if (lists.length !== 2) throw new Error('LISTS takes two armies, player 0 first.');
const [P0, P1] = [lists[0]![0], lists[1]![0]];
const engine = createEngine(createScenario([lists[0]![1], lists[1]![1]]));
startGame(engine, 0); // warm-up: set-up is computed once per engine

let win = 0;
let draw = 0;
let loss = 0;
let margin = 0;
let games = 0;
// By army (player 0 is always LISTS' first army), and by A's seat.
const army = { p0: 0, p1: 0, draw: 0 };
const asSeat = [
  { games: 0, wins: 0 },
  { games: 0, wins: 0 },
];
let gameMs = 0;
const decisionMs: number[] = [];
const turnMs: number[] = [];
for (let seed = FROM; seed < FROM + N; seed++) {
  for (const swapped of [false, true]) {
    const t0 = performance.now();
    const r = playMatch(engine, seed, swapped ? [B, A] : [A, B], {
      now: () => performance.now(),
      ...(deploy ? { deploy: true } : {}),
    });
    gameMs += performance.now() - t0;
    const a = swapped ? 1 : 0;
    games++;
    if (r.winner === 'draw') army.draw++;
    else if (r.winner === 0) army.p0++;
    else army.p1++;
    asSeat[a]!.games++;
    if (r.winner === a) asSeat[a]!.wins++;
    if (r.winner === 'draw') draw++;
    else if (r.winner === a) win++;
    else loss++;
    margin += r.sides[a]!.vp - r.sides[1 - a]!.vp;
    for (const s of r.sides) {
      decisionMs.push(...s.decisionMs);
      turnMs.push(...s.turnMs);
    }
  }
}

const sorted = (xs: number[]) => [...xs].sort((x, y) => x - y);
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
const p95 = (xs: number[]) => sorted(xs)[Math.floor(0.95 * (xs.length - 1))] ?? 0;
const max = (xs: number[]) => xs.reduce((m, x) => Math.max(m, x), 0);
const f = (x: number) => x.toFixed(3);

console.log(
  `A=${args.A ?? 'baseline'} B=${args.B ?? 'baseline'} games=${games} (seeds ${FROM}..${FROM + N - 1}, swapped${deploy ? ', deploy' : ''})`,
);
console.log(
  `A wins ${win}  draws ${draw}  losses ${loss}  (${((100 * win) / games).toFixed(1)}% wins)`,
);
console.log(
  `by army (each game counted once per side order): ${P0} (player 0) ${army.p0}  ${P1} (player 1) ${army.p1}  draws ${army.draw}  (${P0} ${((100 * army.p0) / games).toFixed(1)}%)`,
);
console.log(
  `A as player 0 (${P0}): ${asSeat[0]!.wins}/${asSeat[0]!.games} wins  A as player 1 (${P1}): ${asSeat[1]!.wins}/${asSeat[1]!.games} wins`,
);
console.log(`mean VP margin (A - B) ${(margin / games).toFixed(2)}`);
console.log(
  `ms per decision: mean ${f(mean(decisionMs))}  p95 ${f(p95(decisionMs))}  max ${f(max(decisionMs))}`,
);
console.log(`max ms per NPC turn ${f(max(turnMs))}`);
console.log(`ms per game: mean ${(gameMs / games).toFixed(0)}`);
