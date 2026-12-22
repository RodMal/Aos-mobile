# The game store

One Vercel function in front of a Neon Postgres database that keeps finished games for training the computer opponent. Why and how the games are used: `docs/NPC-LEARNING.md`.

- `src/handler.ts`: the service. `src/record.ts`: what it accepts. `api/games.ts`: the Vercel entry point.
- `schema.sql`: the tables; safe to run again.
- `games.test.ts`: runs with `pnpm test`, against a local Postgres.

The versions in `package.json` here are what Vercel installs; keep them equal to the ones in the root `package.json`, which the tests use.

## Settings (in Vercel, never in the repository)

| Name                | What it is                                                                    |
| ------------------- | ----------------------------------------------------------------------------- |
| `DATABASE_URL`      | Set by the Neon integration                                                   |
| `GAMES_READ_SECRET` | A long random text; whoever holds it can download the games                   |
| `RATE_SALT`         | A long random text; keys the hash of internet addresses                       |
| `ALLOWED_ORIGINS`   | Optional; sites that may send games, by commas (default the GitHub Pages app) |

## Going live

1. The owner adds Neon to the Vercel account and accepts its terms.
2. A Vercel project with the root directory `services/games`, connected to the Neon database, with the two secrets above.
3. `schema.sql` run once in the Neon SQL editor.
4. A test game sent, read back with `pnpm games:fetch` and deleted.
5. `VITE_GAMES_URL` set to `https://<project>.vercel.app/api/games` for the GitHub Pages build, only once players are asked before anything is sent (RG4).
