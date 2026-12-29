# Learning from real players' games

**Owner (2026-12-21):** "give a way to feed game data into the npc improvement cycle. I want it to learn from real players playing and learn how to counter what works for them." Hosting, same day: "Use Vercel and Neon". This replaces the Cloudflare plan (M5o). Tasks: RG in `docs/BACKLOG.md`. Step 1 (collect) is merged since 2026-12-22, lost positions (RG7) are in training and in the gate, and games of every rules version replay (RG5); the rest is to be built.

## In short

1. **Collect.** A player who agrees sends each finished game to a small service on Vercel, which keeps it in a Neon Postgres database. The app stays on GitHub Pages.
2. **Find what beats the NPC.** Replay the games, group them by army, list and battleplan, and find where the NPC loses and when.
3. **Train against that.** The positions it lost from and the lists and habits that beat it become sparring partners in training.
4. **Ship only what wins.** A new champion passes today's gate, and does better from lost positions it never trained on.

Refitting the evaluation's five weights on more games is the last step, not the first: see the evidence below.

## What exists today

- **The app keeps finished games on the device** (`src/ui/game/upload.ts`, since M5p, 2026-11-29), up to 200 games or about 2 MB: at 40 to 60 KB a game, the last 35 to 50. The menu saves them to a file that training reads.
- **Players who agree send theirs** to the game store (RG3, RG4). Nobody is asked, and nothing is sent, in a build without the store's address.
- **Each player's NPC learns on their device** (`src/ai/memory.ts`, M5m). It never leaves the device and is unchanged by this plan.
- **Training reads games from any faction** since RG2.

## What is stored, and when

At the end of a finished game, only for a player who agreed:

| Stored                                                                 | Why                                              |
| ---------------------------------------------------------------------- | ------------------------------------------------ |
| The game: seed, side, battleplan, both lists, every action             | Replays the whole game exactly, dice included    |
| Rules version, champion version, hash of the NPC memory it played with | Which rules to replay with, which NPC was beaten |
| A random device id                                                     | Limits one device's weight; lets a player delete |
| The time it arrived                                                    | Fetching what is new                             |

Not stored: a name, an email, a location, an account, or the title a player typed for a list (it is replaced by the faction's name before sending). Games with a private pack never leave the device. The service counts uploads per internet address to stop floods: it keeps a keyed hash, never the address, and drops it within two days. Vercel keeps its own request logs, for an hour on the Hobby plan.

## Asking players (RG4)

- Sharing is **off** until a player turns it on. The question comes once, after their first finished game: "Share finished games to make the computer opponent stronger? Each game's moves, dice and army lists are sent with a random id, never your name." Buttons: **Share my games**, **Not now**.
- The menu has the same switch, with a link to what is sent, and **Delete my shared games**, which removes everything sent from that device.
- Games finished before a player agreed stay on the device. They are sent only if the player also ticks "Include the games already on this device".

## How a game stays useful after a rules change

`RULES_VERSION` went from 38 to 93 between 12 and 22 December 2026, more than five steps a day. A game replays only under its own version, so training on "current" games alone would drop nearly every real game within a day.

- **Keep the raw game, and replay it with the code it was played on.** The version is raised in the same PR as any change that alters a replay, so the last commit on `main` with version N replays every game of version N. No old build needs to be kept: `pnpm games:digest` (RG5) checks that commit out in its own folder and replays there.
- **Write down what does not depend on the rules.** The replay gives a digest: for each main decision, the evaluation features from both sides; for each choice, what kinds of option there were and which was taken; VP by round; which units died when; the result. Digests from different versions can be added up.
  Built (`src/ai/train/digest.ts`, `scripts/games-digest.ts`): the digest code is copied into the old commit and runs there, so it imports only what the first stored games' version had. The first 12 games, from rules 38 to 102, all replay, in about 15 seconds.
- **Carry positions forward where they still fit.** A state saved from an old version is used as a starting position only if today's engine accepts it and today's lists are legal; otherwise only its digest counts. `pnpm lost A=<config> DIGESTS=games/digests.json` plays on from them (`src/ai/train/carry.ts`): every turn of the NPC in the first three rounds, with `HELD_OUT=1` for the held-out third.

Replaying at training time, not in the service, also means the service never has to be deployed again when the rules change.

## Forged, broken and repeated games

- **At the service:** the shape and size of the record, a limit per device, per internet address and for the whole service each day, and one copy of each game (a hash of what was played).
- **At the replay:** an illegal action, an unfinished game or an illegal list drops the game. A forged game therefore has to be a legal game with its real dice.
- **A legal game played by a script** cannot be told from a person's. So no device counts for more than a quarter of the weight once four devices or more have sent games, and whatever is learned must still pass the gate. The worst a forger can do is waste training time.

## From games to a stronger opponent

1. **The report (RG6).** The NPC's results by its army, the player's army and list, battleplan, side and champion version, with the uncertainty of each; the round and phase where its evaluation fell most in the games it lost; what the winners did there more often than the losers. It is written for the owner to read, and it picks what to train on. Built: `pnpm games:fetch`, `pnpm games:digest games/players.json`, then `pnpm games:report games/digests.json` (`src/ai/train/report.ts`). What it said of the first 14 games is in `docs/NPC-HISTORY.md`.
2. **The lost positions (RG7).** From each lost game, the NPC's own decisions just before the evaluation fell. Each position is played on many times with new dice, with the old and the new champion making the NPC's choices, so one lost game gives dozens of comparisons. Games are split once, by hash: two thirds to train on, one third only for the gate.
   Built (`src/ai/train/lost.ts`), with self-play losses until real ones exist:
   - A lost position is the start of one of the loser's own turns, before anything in it was decided. The two turns after which its evaluation fell most (by 1 VP or more) are kept.
   - Each is played on twice by each champion, on the same dice, against main's champion. The result is the VP and wins gained, averaged over games, with a standard error over games. The searches' own look-ahead dice are new too: with the old ones the champion repeats the very choice that lost, and any other config looks better for it.
   - Whole games with the same armies are the control, because a config can mend lost positions and still play worse from the start.
   - `pnpm lost A=<config>` prints both for any configs; `pnpm train --lost N` adds training games that start from lost positions.
   - The gate plays both for a new champion: every built-in army against every other from both seats, once in quick start and once with deployment, on seeds only the gate may use. So it now sees every army, not only Sylvaneth against Seraphon. From lost positions the new champion must gain VP over main's (under `noWorse`: not be clearly worse), and in whole games it must not be clearly worse (two standard errors).
   - Players' games are never committed, so CI cannot play them: `pnpm lost ... GAMES=<file> HELD_OUT=1` checks the held-out third by hand before a champion ships.
3. **Sparring partners (RG8).** Real lists join the lists training rotates over. Real habits become policies for the other side: `modelPolicy` (`src/ai/opponent.ts`) already turns counts of charges, targets and commands into a player. Group the winners by habit and army, and train against each group and against older champions, so the NPC does not trade one weakness for another. Built so far: one partner with the habits of all winners, `pnpm spar games/digests.json A=<config>`. It is no stronger than the champion; `docs/NPC-HISTORY.md` (RG8) says why.
4. **The gate.** Everything it checks today, plus: over the held-out lost positions the new champion does better than the old one, and against no sparring partner does it do worse by more than the ladder's 5 points.
5. **New behaviour, not only new numbers.** The report will show plays the search never tries. Those need a new candidate or a plan in `src/ai`, written by hand and switched on only through the gate, as the Seraphon plan was.
6. **Weights last.** Refit them once the digests hold several hundred games over several armies.

## How many games

There is no count of players yet, so this says what each number of games can support, not when it will arrive.

| Games                                | What they support                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------- |
| 10 lost games                        | A start on lost positions: each is played on many times                                 |
| 20 in one matchup                    | A win rate give or take 22 points: only a glaring weakness shows                        |
| 100 in one matchup                   | Give or take 10 points                                                                  |
| About 390 with each of two champions | Showing that one does 10 points better against people (95% confidence, 80% of the time) |
| About 1,570 with each                | The same for 5 points                                                                   |

These are the ordinary sums for a win rate near 50%, with games that do not depend on each other; games from one player do, so the real need is higher. With seven armies there are 49 matchups, so per-matchup numbers will stay thin for a long time and the report pools them by army first.

What this repository has measured points the same way:

- Weights refitted on 200 self-play games did not beat the hand-set ones (M5h).
- The NPC that learned a scripted opponent from 20 games predicted it almost perfectly and still won no more: 134 against 137 of 200 (I284).
- An opponent model learned from 50 games came out as the baseline with one habit changed (M5l2).

So a few hundred games fed into the weights would very likely change nothing a player can feel. Lost positions and real lists use each game far better. That they make the NPC stronger is the bet of this plan, not something measured yet: RG7 is built first with self-play losses, so it is tested before many real games exist.

## The service (RG3)

`services/games/`: one Vercel function in front of one Neon table, both on free plans. Limits as published on 2026-12-22: Neon Free holds 1 GB for a project, about 16,000 games at 60 KB each; Vercel Hobby includes 1,000,000 function calls a month. When a free limit is reached uploads fail and the app keeps its queue; nothing is charged.

- `POST /api/games` stores one game. `GET /api/games?after=<id>` returns stored games to whoever holds the read secret. `DELETE /api/games` removes everything sent with a device id.
- Settings live in Vercel, never in the repository: `DATABASE_URL` (set by the Neon integration), `GAMES_READ_SECRET`, `RATE_SALT`.
- `pnpm games:fetch` downloads the games into a file for training. The file is never committed.

It is live since 2026-12-22 (project `aos-games`): a test game was sent, read back and deleted. `services/games/README.md` says how it is set up and deployed.
